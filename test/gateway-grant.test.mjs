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
test('C1: devteam with PKCE S256 and both resources gets a code at a loopback redirect on any port, with iss (the authorize half: the trade is task 3\'s)', async () => {
  const gw = await box('kit');
  try {
    for (const redirect of ['http://127.0.0.1:1/cb', 'http://127.0.0.1:53682/cb', 'http://127.0.0.1:65535/cb?x=1', 'http://localhost:4242/']) {
      const a = await signIn(gw, 'p-owner', kitPairs(gw, { redirect_uri: redirect }));
      assert.equal(a.status, 302, a.page);
      assert.equal(`${a.location.origin}${a.location.pathname}`, redirect.split('?')[0], 'to the redirect');
      assert.match(a.location.searchParams.get('code') ?? '', /^[A-Za-z0-9_-]{43}$/);
      assert.equal(a.location.searchParams.get('state'), 's1');
      assert.equal(a.location.searchParams.get('iss'), gw.publicUrl, 'iss (RFC 9207)');
    }
  } finally { await gw.close(); }
});

// --- C3: signed out ---------------------------------------------------------------------------------
test('C3: signed out, authorize sends the person to sign in and back only to this authorize path, before reading anything', async () => {
  const gw = await box('out');
  try {
    const q = form(kitPairs(gw));
    const r = await gw.raw('GET', `/auth/grant/authorize?${q}`);
    assert.equal(r.status, 302);
    const to = new URL(r.headers.location);
    assert.equal(`${to.origin}${to.pathname}`, `${gw.publicUrl}/auth/login`);
    assert.equal(to.searchParams.get('next'), `${gw.publicUrl}/auth/grant/authorize?${q}`);
    // a metadata-document client signed out: still sign-in first, and nothing fetched
    const app = await gw.raw('GET', `/auth/grant/authorize?${form([['client_id', 'https://app.example.com/client.json'], ['redirect_uri', 'https://app.example.com/cb']])}`);
    assert.equal(app.status, 302);
    assert.ok(app.headers.location.startsWith(`${gw.publicUrl}/auth/login?next=`));
    assert.deepEqual(gw.asked, [], 'no client metadata asked for, signed out');
  } finally { await gw.close(); }
});

// --- C4: Allow needs a fresh assertion, the person's own, in the same session ------------------------
test('C4: Allow without a fresh passkey assertion of this consent, by its person, in its session, is refused and redirects nowhere', async () => {
  const gw = await box('fresh');
  try {
    const refused = async (d, what) => {
      assert.equal(d.status, 400, `${what}: ${d.body}`);
      assert.equal(d.json?.redirect, undefined, `${what}: no redirect`);
      assert.equal(typeof d.json?.error, 'string', `${what}: words`);
    };
    const consent = async () => (await authorize(gw, 'p-owner', kitPairs(gw))).consent;
    // the cookie alone: no assertion
    let c = await consent();
    await refused(await gw.raw('POST', '/auth/grant/consent', { cookie: gw.people['p-owner'].cookie, body: { consent: c, decision: 'allow' } }), 'no assertion');
    const spent = await gw.raw('POST', '/auth/grant/consent/options', { cookie: gw.people['p-owner'].cookie, body: { consent: c } });
    await refused(spent, 'the record is spent after a refusal');
    // an assertion of another challenge
    c = await consent();
    const other = await consent();
    const o2 = await gw.raw('POST', '/auth/grant/consent/options', { cookie: gw.people['p-owner'].cookie, body: { consent: other } });
    await gw.raw('POST', '/auth/grant/consent/options', { cookie: gw.people['p-owner'].cookie, body: { consent: c } });
    await refused(await decide(gw, 'p-owner', c, 'allow', { assertion: gw.people['p-owner'].key.get(o2.json, gw.publicUrl) }), 'another challenge');
    // older than 2 minutes
    c = await consent();
    const o3 = await gw.raw('POST', '/auth/grant/consent/options', { cookie: gw.people['p-owner'].cookie, body: { consent: c } });
    gw.clock.t += 2 * MIN + 1;
    await refused(await decide(gw, 'p-owner', c, 'allow', { assertion: gw.people['p-owner'].key.get(o3.json, gw.publicUrl) }), 'a stale assertion');
    // another person's passkey (Sam's, though Sam is on the box)
    c = await consent();
    const o4 = await gw.raw('POST', '/auth/grant/consent/options', { cookie: gw.people['p-owner'].cookie, body: { consent: c } });
    await refused(await decide(gw, 'p-owner', c, 'allow', { assertion: gw.people['p-sam'].key.get(o4.json, gw.publicUrl) }), 'another person\'s passkey');
    // another session (Sam's cookie on the owner's consent)
    c = await consent();
    const o5 = await gw.raw('POST', '/auth/grant/consent/options', { cookie: gw.people['p-owner'].cookie, body: { consent: c } });
    await refused(await decide(gw, 'p-owner', c, 'allow', { cookie: gw.people['p-sam'].cookie, assertion: gw.people['p-owner'].key.get(o5.json, gw.publicUrl) }), 'another session');
    // Origin not the box's own
    c = await consent();
    const x = await gw.raw('POST', '/auth/grant/consent', { cookie: gw.people['p-owner'].cookie, body: { consent: c, decision: 'deny' }, headers: { origin: 'https://evil.example' } });
    assert.equal(x.status, 403);
    // and a good Allow still works, once
    c = await consent();
    const ok = await decide(gw, 'p-owner', c);
    assert.equal(ok.status, 200, ok.body);
    assert.match(new URL(ok.json.redirect).searchParams.get('code'), /^[A-Za-z0-9_-]{43}$/);
    await refused(await gw.raw('POST', '/auth/grant/consent', { cookie: gw.people['p-owner'].cookie, body: { consent: c, decision: 'deny' } }), 'a consent works once');
    // Deny: access_denied at the redirect
    c = await consent();
    const no = await decide(gw, 'p-owner', c, 'deny');
    assert.equal(new URL(no.json.redirect).searchParams.get('error'), 'access_denied');
    assert.equal(grantsIn(gw).length, 0, 'nothing granted without a trade');
  } finally { await gw.close(); }
});

// --- C5: clients and redirects ------------------------------------------------------------------------
test('C5: a bad client_id or redirect_uri gets the error page and no redirect; redirects.json at authorize', async (t) => {
  const gw = await box('redirects');
  try {
    const page = async (pairs, what) => {
      const a = await authorize(gw, 'p-owner', pairs);
      assert.equal(a.status, 400, `${what}: an error page (${a.status})`);
      assert.equal(a.location, null, `${what}: never a redirect`);
      assert.match(a.r.headers['content-type'], /^text\/html/);
      assert.match(a.r.headers['content-security-policy'] ?? '', /default-src 'none'/, `${what}: the page's CSP`);
      assert.match(a.r.headers['content-security-policy'] ?? '', /frame-ancestors 'none'/);
      assert.equal(a.r.headers['x-frame-options'], 'DENY');
      return a.page;
    };
    assert.ok((await page(kitPairs(gw, { client_id: 'not-a-client' }), 'unknown name')).length);
    assert.ok((await page(kitPairs(gw, { client_id: 'http://app.example.com/c.json' }), 'http URL')).length);
    assert.ok((await page(kitPairs(gw, { client_id: 'https://app.example.com/c.json' }), 'no metadata')).includes('couldn&#39;t read this app&#39;s details'));
    await page(kitPairs(gw, { redirect_uri: null }), 'no redirect_uri');
    await page(kitPairs(gw, { redirect_uri: [REDIRECT, REDIRECT] }), 'a repeated redirect_uri');
    // nothing the request sent is echoed: a client_id, redirect and label of markup show nowhere
    const mark = '<b id=x>';
    assert.ok(!(await page(kitPairs(gw, { client_id: `https://app.example.com/${mark}` }), 'markup in client_id')).includes('<b id'));
    assert.ok(!(await page(kitPairs(gw, { redirect_uri: `http://127.0.0.1:9/${mark}#f` }), 'markup in redirect_uri')).includes('<b id'));
    assert.ok(!(await page(kitPairs(gw, { label: `${mark}%` }), 'markup in a bad label')).includes('<b id'));
    for (const c of fx('redirects.json').cases) {
      await t.test(c.name, async () => {
        let clientId = 'devteam';
        if (c.client !== 'devteam') {
          const doc = JSON.parse(fs.readFileSync(path.join(FX, c.client), 'utf8'));
          clientId = doc.client_id;
          gw.metadata.set(clientId, doc);
        }
        const pairs = [['response_type', 'code'], ['client_id', clientId], ['redirect_uri', c.uri], ['code_challenge', CHALLENGE], ['code_challenge_method', 'S256'], ['resource', gw.mcp], ...(clientId === 'devteam' ? [['label', 'laptop']] : [])];
        const a = await authorize(gw, 'p-owner', pairs);
        if (c.ok) assert.equal(a.status, 200, `the consent page: ${a.page.slice(0, 300)}`);
        else { assert.equal(a.status, 400, 'the error page'); assert.equal(a.location, null, 'never a redirect'); }
      });
    }
  } finally { await gw.close(); }
});

// --- C6: PKCE and resources ---------------------------------------------------------------------------
test('C6: no code_challenge, a plain or missing method, no resource: invalid_request at the redirect, with iss and no code', async () => {
  const gw = await box('pkce');
  try {
    for (const [over, what] of [[{ code_challenge: null }, 'no challenge'], [{ code_challenge_method: 'plain' }, 'plain'], [{ code_challenge_method: null }, 'no method'], [{ resource: null }, 'no resource']]) {
      const a = await authorize(gw, 'p-owner', kitPairs(gw, over));
      assert.equal(a.status, 302, `${what}: ${a.page.slice(0, 200)}`);
      assert.equal(a.location.searchParams.get('error'), 'invalid_request', what);
      assert.equal(a.location.searchParams.get('iss'), gw.publicUrl, `${what}: iss`);
      assert.equal(a.location.searchParams.get('code'), null, `${what}: no code`);
    }
  } finally { await gw.close(); }
});

// --- C8: who may hold what ----------------------------------------------------------------------------
test('C8: owner:act and bridge only for the owner; threads:write alone refused for View (the authorize half: the grants and the cap are task 3\'s)', async () => {
  const gw = await box('who');
  try {
    const redir = async (who, over) => (await authorize(gw, who, kitPairs(gw, over))).location?.searchParams.get('error') ?? null;
    assert.equal(await redir('p-sam', { scope: 'hub:read owner:act' }), 'access_denied', 'owner:act by a member');
    assert.equal(await redir('p-sam', { scope: 'hub:read bridge' }), 'access_denied', 'bridge by a member');
    assert.equal(await redir('p-vee', { scope: 'threads:write', resource: gw.root }), 'access_denied', 'nothing left for View');
    assert.equal((await authorize(gw, 'p-owner', kitPairs(gw, { scope: 'hub:read owner:act' }))).status, 200, 'the owner, by name: the consent page');
  } finally { await gw.close(); }
});

// --- C18: the consent page's words ------------------------------------------------------------------------
test('C18: the consent page names the client, the computer, the redirect host and each scope in plain words; bridge and owner:act only when asked', async () => {
  const gw = await box('words');
  try {
    const text = async (over) => (await authorize(gw, 'p-owner', kitPairs(gw, over))).page;
    const all = await text({ scope: 'hub:read threads:write mcp owner:act' });
    for (const w of ['devteam', 'Alex&#39;s MacBook', '127.0.0.1:53682', 'Any program on', 'Read everything you can read on this hub', 'Post to threads as you, with files', 'Connect MCP clients as you, at your level', 'Answer your questions and press owner buttons, as you']) assert.ok(all.includes(w), w);
    assert.ok(!all.includes('bridge'), 'bridge only when asked');
    const plain = await text({});
    assert.ok(!plain.includes('Answer your questions'), 'owner:act only when asked');
    assert.ok((await text({ scope: 'hub:read bridge' })).includes('bridge'), 'bridge when asked');
    assert.ok((await text({ label: '<b>x</b>' })).includes('&#60;b&#62;x&#60;/b&#62;'), 'escaped');
    // a metadata-document client: its host in ASCII beside its name, never drawn as the kit's
    const id = 'https://xn--bcher-kva.example/oauth/client.json';
    gw.metadata.set(id, { client_id: id, client_name: 'devteam', redirect_uris: ['https://xn--bcher-kva.example/cb'] });
    const app = (await authorize(gw, 'p-owner', [['response_type', 'code'], ['client_id', id], ['redirect_uri', 'https://xn--bcher-kva.example/cb'], ['code_challenge', CHALLENGE], ['code_challenge_method', 'S256'], ['resource', gw.mcp]])).page;
    assert.ok(app.includes('xn--bcher-kva.example'), 'the host, in ASCII');
    assert.ok(!app.includes('devteam&#39;s own app'), 'never the kit\'s own client');
    // Vee: posting is left out, and the page says so
    assert.ok((await authorize(gw, 'p-vee', kitPairs(gw))).page.includes('Posting to threads isn'));
  } finally { await gw.close(); }
});

// --- C20: labels.json --------------------------------------------------------------------------------------
test('C20: labels.json at authorize: a bad label refused with words and no redirect; a good one and a client_name shown (the authorize half: storing is task 3\'s)', async (t) => {
  const gw = await box('labels');
  try {
    for (const c of fx('labels.json').cases) {
      await t.test(c.name, async () => {
        if (c.label !== null) {
          const a = await authorize(gw, 'p-owner', kitPairs(gw, { label: c.label }));
          if (!c.ok) {
            assert.equal(a.status, 400, 'the error page');
            assert.equal(a.location, null, 'no redirect');
            assert.match(a.page, /label can&#39;t be used: the label/, 'words naming the rule');
            if (/[<>&"']/.test(c.label)) assert.ok(!a.page.includes(c.label), 'the label itself is never echoed');
            return;
          }
          assert.equal(a.status, 200, a.page.slice(0, 300));
          assert.ok(a.page.includes(c.label.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)), 'shown on the consent page');
          return;
        }
        const id = `https://app.example.com/${crypto.randomBytes(4).toString('hex')}/client.json`;
        gw.metadata.set(id, { client_id: id, ...(c.client_name === null ? {} : { client_name: c.client_name }), redirect_uris: ['http://127.0.0.1/cb'] });
        const a = await authorize(gw, 'p-owner', [['response_type', 'code'], ['client_id', id], ['redirect_uri', 'http://127.0.0.1:9/cb'], ['code_challenge', CHALLENGE], ['code_challenge_method', 'S256'], ['resource', gw.mcp]]);
        assert.equal(a.status, 200, a.page.slice(0, 300));
        assert.ok(a.page.includes(c.expect.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)), 'shown');
      });
    }
  } finally { await gw.close(); }
});
