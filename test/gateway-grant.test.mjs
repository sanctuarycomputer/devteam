// The gateway's authorization server (kit-71, hub-grant@1 §3, §4, §5, §9, §10, §14): an in-process
// gateway claimed by a software passkey, as test/gateway.test.mjs does, with two more people seeded
// with their own passkeys (Sam, Full; Vee, View). A computer signs in through the consent page and a
// fresh assertion, trades its code, refreshes, is listed and revoked; the contract's fixtures run
// against it (token-requests.json through a driver, labels.json, redirects.json, as-metadata.json).
// The grant server's clock is the gateway's `grantNow` hook; client metadata comes from its
// `clientMetadata` hook (the fetch itself is kit-72's). Run: node --test test/gateway-grant.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PORTS, freePort } from './lib/kit.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FX = path.join(repo, 'test', 'fixtures', 'hub-grant');
const fx = (f) => JSON.parse(fs.readFileSync(path.join(FX, f), 'utf8'));
// the hub's port and the instance block, set before the gateway reads them at import
process.env.DEVTEAM_HUB_PORT = String(PORTS);
process.env.DEVTEAM_PORT_BASE = String(PORTS + 1);
delete process.env.DEVTEAM_CLAIM_TOKEN;
for (const k of ['DEVTEAM_IMAGE_HUB', 'DEVTEAM_KIT_RELEASE', 'DEVTEAM_BOX_TOOLS']) delete process.env[k];
const GATEWAY = path.join(repo, 'cloud', 'gateway.mjs');
const G = await import(pathToFileURL(GATEWAY).href);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-grant-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
const sha = (b) => crypto.createHash('sha256').update(b).digest();
const u = (b) => Buffer.from(b).toString('base64url');
const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
const rid = (prefix) => prefix + Array.from(crypto.randomBytes(12), (x) => B32[x & 31]).join('');
const TR = fx('token-requests.json');
const VERIFIER = TR.verifier;
const CHALLENGE = TR.challenge;
const REDIRECT = TR.redirect;
const form = (pairs) => pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');

// --- a software authenticator (test/org-access.invites.test.mjs's, with method()) ------------------
function cbor(v) {
  const head = (mt, n) => (n < 24 ? Buffer.from([(mt << 5) | n]) : n < 256 ? Buffer.from([(mt << 5) | 24, n]) : Buffer.from([(mt << 5) | 25, n >> 8, n & 255]));
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  throw new Error(`cbor: ${typeof v}`);
}
function authenticator() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const cose = new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]);
  const id = crypto.randomBytes(16);
  let count = 0;
  return {
    id,
    create(opts, origin) {
      this.userHandle = opts.user.id;
      const cd = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: opts.challenge, origin }));
      const len = Buffer.alloc(2); len.writeUInt16BE(id.length);
      const ad = Buffer.concat([sha(opts.rp.id), Buffer.from([0x45]), Buffer.alloc(4), Buffer.alloc(16), len, id, cbor(cose)]);
      return { rawId: u(id), clientDataJSON: u(cd), attestationObject: u(cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]]))) };
    },
    get(opts, origin) {
      const cd = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: opts.challenge, origin }));
      const c = Buffer.alloc(4); c.writeUInt32BE(++count);
      const ad = Buffer.concat([sha(opts.rpId), Buffer.from([0x05]), c]);
      const sig = crypto.sign('sha256', Buffer.concat([ad, sha(cd)]), privateKey);
      return { rawId: u(id), clientDataJSON: u(cd), authenticatorData: u(ad), signature: u(sig), userHandle: this.userHandle ?? null };
    },
    method(label = 'passkey 1') {
      this.userHandle ??= u(crypto.randomBytes(16));
      return { id: rid('m-'), type: 'passkey', key: u(id), label, added_at: new Date().toISOString(), last_used: null, data: { userId: this.userHandle, jwk, alg: -7, signCount: 0, rp: 'box.localhost' } };
    },
  };
}

// --- a gateway, its clock, its state file, and requests a browser or a CLI would send ---------------
let made = 0;
async function gateway(name, { dir: givenDir, clock = { t: Date.UTC(2026, 10, 26) }, metadata = new Map(), extra = {} } = {}) {
  const tag = `${name}-${++made}`;
  const port = await freePort();
  const publicUrl = `http://box.localhost:${port}`;
  const host = new URL(publicUrl).host;
  const ttydPage = path.join(tmp, `${tag}-ttyd.html`);
  fs.writeFileSync(ttydPage, 'ttyd');
  const uploadsDir = path.join(tmp, `${tag}-uploads`);
  fs.mkdirSync(uploadsDir, { recursive: true, mode: 0o750 });
  const logs = [];
  const dir = givenDir ?? path.join(tmp, tag);
  const asked = [];
  const clientMetadata = async (url) => { asked.push(url); return metadata.get(url) ?? null; };
  const opts = { publicUrl, dir, ttydPort: await freePort(), ttydPage, uploadsDir, log: (m) => logs.push(m), grantNow: () => clock.t, clientMetadata, ...extra };
  const g = G.createGateway(opts);
  await new Promise((r) => g.server.listen(port, '127.0.0.1', r));
  const token = /claim#([\w-]+)/.exec(logs.join('\n'))?.[1];
  const file = path.join(dir, 'state.json');
  const state = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const write = (s) => { const t = `${file}.test.tmp`; fs.writeFileSync(t, JSON.stringify(s, null, 2), { mode: 0o600 }); fs.renameSync(t, file); };
  // headers: given ones win; `origin: undefined` drops the Origin a browser's write would send
  const raw = (method, route, { body, cookie = '', headers = {}, type = 'application/json' } = {}) => new Promise((resolve, reject) => {
    const h = { host, ...(method !== 'GET' ? { origin: publicUrl, 'content-type': type } : {}), ...(cookie ? { cookie } : {}), ...headers };
    for (const k of Object.keys(h)) if (h[k] === undefined) delete h[k];
    const r = http.request({ host: '127.0.0.1', port, method, path: route, headers: h }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} resolve({ status: res.statusCode, headers: res.headers, cookies: res.headers['set-cookie'] ?? [], body: b, json: j }); });
    });
    r.on('error', reject);
    r.end(body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body));
  });
  const close = () => new Promise((r) => { g.server.closeAllConnections?.(); g.server.close(r); });
  // a people change as the gateway writes it: through its save, which ends grants and codes in the same write
  const writeAsGateway = (s) => write(G.hubGrantSave(opts, s));
  return { g, opts, writeAsGateway, port, publicUrl, host, logs, token, dir, file, state, write, raw, close, clock, metadata, asked, root: `${publicUrl}/`, mcp: `${publicUrl}/mcp` };
}
// a passkey ceremony's flow cookie (devteam_flow on http), sent from its options to its verify
const flowOf = (r) => r.cookies.find((c) => /^devteam_flow=/.test(c) && !/Max-Age=0/i.test(c))?.split(';')[0] ?? '';
const cookieOf = (r) => r.cookies.find((c) => c.startsWith('devteam_session=') && !/Max-Age=0/i.test(c))?.split(';')[0] ?? null;
function mintSession(gw, personId, methodId) {
  const tok = crypto.randomBytes(32);
  const s = gw.state();
  const at = Date.now();
  gw.write({ ...s, peopleSessions: [...(s.peopleSessions ?? []), { hash: u(sha(tok)), person: personId, method: methodId, at, expires: at + 3600e3 }] });
  return `devteam_session=${u(tok)}`;
}
// A claimed box with the fixture's three people: the owner (Alex, `p-owner`), Sam (Full) and Vee
// (View), each with a passkey and a session. Returns the gateway and each person's { cookie, key }.
async function claimed(gw, key) {
  const o = await gw.raw('POST', '/auth/claim/options', { body: { token: gw.token } });
  assert.equal(o.status, 200, o.body);
  const v = await gw.raw('POST', '/auth/claim/verify', { cookie: flowOf(o), body: { token: gw.token, ...key.create(o.json, gw.publicUrl) } });
  assert.equal(v.status, 200, v.body);
  return cookieOf(v);
}
// the owner's or a person's passkey add, as the passkeys page runs it
async function addPasskey(gw, cookie, key) {
  const o = await gw.raw('POST', '/auth/passkeys/options', { cookie });
  assert.equal(o.status, 200, o.body);
  return gw.raw('POST', '/auth/passkeys/verify', { cookie: [cookie, flowOf(o)].filter(Boolean).join('; '), body: key.create(o.json, gw.publicUrl) });
}
async function box(name, opts) {
  const gw = await gateway(name, opts);
  try { return await seeded(gw); } catch (e) { await gw.close(); throw e; }
}
async function seeded(gw) {
  const ownerKey = authenticator();
  const ownerCookie = await claimed(gw, ownerKey);
  const samKey = authenticator();
  const veeKey = authenticator();
  const s = gw.state();
  const row = (id, name2, level, key) => ({ id, name: name2, role: 'member', level, methods: [key.method()], pushSubs: [], added_at: new Date().toISOString(), last_seen: null, notices: [], rev: 1 });
  const sam = row('p-sam', 'Sam Lee', 'full', samKey);
  const vee = row('p-vee', 'Vee Park', 'view', veeKey);
  gw.write({ ...s, people: [...s.people.map((p) => (p.role === 'owner' ? { ...p, id: 'p-owner', name: 'Alex Rivera' } : p)), sam, vee] });
  const people = {
    'p-owner': { cookie: ownerCookie, key: ownerKey },
    'p-sam': { cookie: mintSession(gw, 'p-sam', sam.methods[0].id), key: samKey },
    'p-vee': { cookie: mintSession(gw, 'p-vee', vee.methods[0].id), key: veeKey },
  };
  return { ...gw, people };
}

const kitPairs = (gw, over = {}) => {
  const base = [['response_type', 'code'], ['client_id', 'devteam'], ['redirect_uri', REDIRECT], ['code_challenge', CHALLENGE], ['code_challenge_method', 'S256'], ['state', 's1'], ['resource', gw.root], ['resource', gw.mcp], ['scope', 'hub:read threads:write mcp'], ['label', 'Alex\'s MacBook']];
  const out = base.filter(([k]) => !(k in over));
  for (const [k, v] of Object.entries(over)) if (v !== null) for (const x of [].concat(v)) out.push([k, x]);
  return out;
};
const CONSENT_ID = /const consent = "([A-Za-z0-9_-]{43})";/;
// GET authorize as a person; { status, location (a URL or null), page, consent }
async function authorize(gw, who, pairs) {
  const r = await gw.raw('GET', `/auth/grant/authorize?${typeof pairs === 'string' ? pairs : form(pairs)}`, { cookie: who ? gw.people[who].cookie : '' });
  return { status: r.status, location: r.headers.location ? new URL(r.headers.location) : null, page: r.body, consent: CONSENT_ID.exec(r.body)?.[1] ?? null, r };
}
// the consent page's script, as a browser runs it: options, the person's passkey, Allow or Deny
async function decide(gw, who, consent, decision = 'allow', { key = gw.people[who].key, cookie = gw.people[who].cookie, assertion } = {}) {
  let a = assertion;
  if (decision === 'allow' && a === undefined) {
    const o = await gw.raw('POST', '/auth/grant/consent/options', { cookie, body: { consent } });
    assert.equal(o.status, 200, `consent options: ${o.body}`);
    a = key.get(o.json, gw.publicUrl);
  }
  return gw.raw('POST', '/auth/grant/consent', { cookie, body: { consent, decision, ...(a === undefined ? {} : { assertion: a }) } });
}
// authorize, then Allow on the consent page: the URL the browser goes to next (a code or an error)
async function signIn(gw, who, pairs) {
  const a = await authorize(gw, who, pairs);
  if (a.status !== 200) return a;
  const d = await decide(gw, who, a.consent);
  assert.equal(d.status, 200, `consent: ${d.body}`);
  return { ...a, status: 302, location: new URL(d.json.redirect) };
}
// a token or revoke request as a CLI sends it: a form, no Origin, no cookie
const post = (gw, route, pairs, headers = {}) => gw.raw('POST', route, { body: typeof pairs === 'string' ? pairs : form(pairs), type: 'application/x-www-form-urlencoded', headers: { origin: undefined, ...headers } });
const trade = (gw, code, over = {}) => post(gw, '/auth/grant/token', [['grant_type', 'authorization_code'], ['code', code], ['code_verifier', over.verifier ?? VERIFIER], ['client_id', over.client_id ?? 'devteam'], ['redirect_uri', over.redirect_uri ?? REDIRECT], ...(over.resource === null ? [] : [['resource', over.resource ?? gw.root]])]);
const refresh = (gw, rt, over = {}) => post(gw, '/auth/grant/token', [['grant_type', 'refresh_token'], ['refresh_token', rt], ['client_id', over.client_id ?? 'devteam'], ...(over.resource === null ? [] : [['resource', over.resource ?? gw.root]]), ...(over.scope ? [['scope', over.scope]] : [])]);
// a whole sign-in by the kit's client: { code, access, refresh, json }
async function grant(gw, who = 'p-owner', over = {}, resource) {
  const a = await signIn(gw, who, kitPairs(gw, over));
  assert.equal(a.status, 302, a.page);
  const code = a.location.searchParams.get('code');
  assert.ok(code, `a code: ${a.location}`);
  const t = await trade(gw, code, { resource: resource ?? gw.root });
  assert.equal(t.status, 200, t.body);
  return { code, access: t.json.access_token, refresh: t.json.refresh_token, json: t.json };
}
const list = (gw, who) => gw.raw('GET', '/auth/grant/list', { cookie: gw.people[who].cookie });
const grantsIn = (gw) => gw.state().grants ?? [];
const lookup = (gw, tok) => gw.g.hubGrant.lookup(tok);

// --- C16: the metadata, field by field --------------------------------------------------------------
test('C16: /.well-known/oauth-authorization-server is as-metadata.json for this box, field by field', async () => {
  const gw = await box('meta');
  try {
    const r = await gw.raw('GET', '/.well-known/oauth-authorization-server');
    assert.equal(r.status, 200);
    assert.match(r.headers['content-type'], /^application\/json/);
    const want = JSON.parse(JSON.stringify(fx('as-metadata.json')).split('https://box.example.dev').join(gw.publicUrl));
    assert.deepEqual(Object.keys(r.json).sort(), Object.keys(want).sort(), 'the same fields, and no registration_endpoint');
    for (const k of Object.keys(want)) assert.deepEqual(r.json[k], want[k], k);
    // signed out too, and nothing else under /auth/grant/ answers
    assert.equal((await gw.raw('GET', '/auth/grant/nope', { cookie: gw.people['p-owner'].cookie })).status, 404);
  } finally { await gw.close(); }
});

// --- C1: the kit's client signs in ------------------------------------------------------------------
