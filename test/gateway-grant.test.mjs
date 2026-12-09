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
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PORTS, freePort } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FX = path.join(repo, 'test', 'fixtures', 'hub-grant');
const fx = (f) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(FX, f), 'utf8'));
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

// --- every wait is bounded, and a stall names its step (kit-1260) -----------------------------------
// Run 47516355250 (Node 18) hit this file's 120 s watchdog in C18 with nothing said: some wait on a
// server or a socket never settled. Every such wait in this file goes through bounded() (or, for the
// one child, spawnSync's own timeout), so a stall fails its test within STEP_MS, saying which gateway,
// which step and which request. A step here takes milliseconds; STEP_MS is far past that on a loaded
// runner and well inside the watchdog. C25 shows each bound fires; C26 that no wait goes around them.
const STEP_MS = 20e3;
// The stall is also written to stderr as it fires (run.mjs keeps a file's stderr), so a later error,
// such as a failing close in the test's finally, can't hide which step stopped first.
function bounded(step, promise, ms = STEP_MS, say = (line) => process.stderr.write(`${line}\n`)) {
  let timer;
  const stall = new Promise((resolve, reject) => { timer = setTimeout(() => { const line = `stalled: ${step} did not settle in ${ms / 1000} s`; say(line); reject(new Error(line)); }, ms); }); // bounded: its own timer
  return Promise.race([promise, stall]).finally(() => clearTimeout(timer));
}
// listen, its error (EADDRINUSE) a rejection naming the step rather than an uncaught throw
const listenOn = (server, port, step) => bounded(step, new Promise((resolve, reject) => { // bounded: this line
  const failed = (e) => reject(new Error(`${step}: ${e.message}`));
  server.once('error', failed);
  server.listen(port, '127.0.0.1', () => { server.off('error', failed); resolve(); });
}));
// One request as a browser or a CLI sends it, to `at` ({ port, host, publicUrl, tag }). It settles on
// the answer's end, fails naming its step on a socket error or an answer cut off before its end, and
// within `ms` either way (`say`: where its stall line goes, as bounded()'s); a request left waiting is
// destroyed. Headers: given ones win; `origin: undefined` drops the Origin a browser's write would send.
function send(at, method, route, { body, cookie = '', headers = {}, type = 'application/json', ms = STEP_MS, say } = {}) {
  const step = `${at.tag}: ${method} ${route.split('?')[0]}`;
  let r;
  const answer = new Promise((resolve, reject) => { // bounded: send's return
    const h = { host: at.host, ...(method !== 'GET' ? { origin: at.publicUrl, 'content-type': type } : {}), ...(cookie ? { cookie } : {}), ...headers };
    for (const k of Object.keys(h)) if (h[k] === undefined) delete h[k];
    r = http.request({ host: '127.0.0.1', port: at.port, method, path: route, headers: h }, (res) => { // bounded: send's return
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} resolve({ status: res.statusCode, headers: res.headers, cookies: res.headers['set-cookie'] ?? [], body: b, json: j }); });
      res.on('close', () => { if (!res.complete) reject(new Error(`cut off: ${step}: its answer ended before its body did`)); });
    });
    r.on('error', (e) => reject(new Error(`${step}: ${e.message}`)));
    r.end(body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body));
  });
  return bounded(step, answer, ms, say).catch((e) => { r?.destroy(); throw e; });
}

// --- a gateway, its clock, its state file, and requests a browser or a CLI would send ---------------
let made = 0;
async function gateway(name, { dir: givenDir, clock = { t: Date.UTC(2026, 10, 26) }, metadata = new Map(), extra = {} } = {}) {
  const tag = `${name}-${++made}`;
  const port = await bounded(`${tag}: freePort for the gateway`, freePort());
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
  const opts = { publicUrl, dir, ttydPort: await bounded(`${tag}: freePort for ttyd`, freePort()), ttydPage, uploadsDir, log: (m) => logs.push(m), grantNow: () => clock.t, clientMetadata, ...extra };
  const g = G.createGateway(opts);
  await listenOn(g.server, port, `${tag}: listen on ${port}`);
  const token = /claim#([\w-]+)/.exec(logs.join('\n'))?.[1];
  const file = path.join(dir, 'state.json');
  const state = () => JSON.parse(cliRead(fs.readFileSync, fs, file, 'utf8'));
  const write = (s) => { const t = `${file}.test.tmp`; fs.writeFileSync(t, JSON.stringify(s, null, 2), { mode: 0o600 }); fs.renameSync(t, file); };
  const raw = (method, route, o) => send({ port, host, publicUrl, tag }, method, route, o);
  const close = () => bounded(`${tag}: close`, new Promise((r) => { g.server.closeAllConnections?.(); g.server.close(r); }));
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
test('C1: devteam with PKCE S256 and both resources gets a code at a loopback redirect on any port, with iss, and one token per audience', async () => {
  const gw = await box('kit');
  try {
    for (const redirect of ['http://127.0.0.1:1/cb', 'http://127.0.0.1:53682/cb', 'http://127.0.0.1:65535/cb?x=1', 'http://localhost:4242/']) {
      const a = await signIn(gw, 'p-owner', kitPairs(gw, { redirect_uri: redirect }));
      assert.equal(a.status, 302, a.page);
      assert.equal(`${a.location.origin}${a.location.pathname}`, redirect.split('?')[0], 'to the redirect');
      assert.match(a.location.searchParams.get('code') ?? '', /^[A-Za-z0-9_-]{43}$/);
      assert.equal(a.location.searchParams.get('state'), 's1');
      assert.equal(a.location.searchParams.get('iss'), gw.publicUrl, 'iss (RFC 9207)');
      const t = await trade(gw, a.location.searchParams.get('code'), { redirect_uri: redirect });
      assert.equal(t.status, 200, t.body);
      assert.equal(t.headers['cache-control'], 'no-store');
      assert.equal(t.json.token_type, 'Bearer');
      assert.equal(t.json.expires_in, 3600);
      assert.equal(t.json.scope, 'hub:read threads:write');
      assert.deepEqual(t.json.person, { id: 'p-owner', name: 'Alex Rivera' });
      const m = await refresh(gw, t.json.refresh_token, { resource: gw.mcp });
      assert.equal(m.status, 200, m.body);
      assert.equal(m.json.scope, 'mcp');
      assert.notEqual(m.json.refresh_token, t.json.refresh_token, 'a new refresh token');
      assert.equal(lookup(gw, t.json.access_token).resource, gw.root);
      assert.equal(lookup(gw, m.json.access_token).resource, gw.mcp);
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
    // the same person in another session of their own (a second top-level session of the owner's), with their own fresh assertion
    const tok = crypto.randomBytes(32);
    const s0 = gw.state();
    gw.write({ ...s0, sessions: [...s0.sessions, { hash: u(sha(tok)), method: null, at: Date.now(), expires: Date.now() + 3600e3 }] });
    const second = `devteam_session=${u(tok)}`;
    c = await consent();
    await refused(await gw.raw('POST', '/auth/grant/consent/options', { cookie: second, body: { consent: c } }), 'options from the person\'s other session');
    c = await consent();
    const o6 = await gw.raw('POST', '/auth/grant/consent/options', { cookie: gw.people['p-owner'].cookie, body: { consent: c } });
    await refused(await decide(gw, 'p-owner', c, 'allow', { cookie: second, assertion: gw.people['p-owner'].key.get(o6.json, gw.publicUrl) }), 'Allow from the person\'s other session');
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
          const doc = JSON.parse(cliRead(fs.readFileSync, fs, path.join(FX, c.client), 'utf8'));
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

// --- C7: codes and refresh ----------------------------------------------------------------------------
test('C7: a code works once and for 60 s; the verifier must match; refresh rotates, never widens; reuse ends the grant; 90 days from the grant', async () => {
  const gw = await box('codes');
  try {
    // once, and the replay ends the grant it made
    const a = await signIn(gw, 'p-owner', kitPairs(gw));
    const code = a.location.searchParams.get('code');
    const t1 = await trade(gw, code);
    assert.equal(t1.status, 200, t1.body);
    const again = await trade(gw, code);
    assert.equal(again.status, 400);
    assert.equal(again.json.error, 'invalid_grant');
    assert.equal(lookup(gw, t1.json.access_token), null, 'a replayed code ends the grant it made');
    assert.equal(grantsIn(gw)[0].ended.reason, 'code reused');
    // 60 s
    const b = await signIn(gw, 'p-owner', kitPairs(gw));
    gw.clock.t += 60e3;
    assert.equal((await trade(gw, b.location.searchParams.get('code'))).json.error, 'invalid_grant', 'a code at 60 s');
    // the verifier
    const c = await signIn(gw, 'p-owner', kitPairs(gw));
    assert.equal((await trade(gw, c.location.searchParams.get('code'), { verifier: `${VERIFIER.slice(0, -1)}A` })).json.error, 'invalid_grant', 'a wrong verifier');
    // rotation, no widening
    const g = await grant(gw, 'p-owner', { scope: 'hub:read mcp' });
    const r2 = await refresh(gw, g.refresh);
    assert.equal(r2.status, 200, r2.body);
    assert.equal(r2.json.scope, 'hub:read');
    const wide = await refresh(gw, r2.json.refresh_token, { scope: 'hub:read threads:write' });
    assert.equal(wide.json.error, 'invalid_scope', 'never widens');
    // reuse of the spent first refresh ends the grant: the newest refresh and access go too
    const reuse = await refresh(gw, g.refresh);
    assert.equal(reuse.json.error, 'invalid_grant');
    assert.equal((await refresh(gw, r2.json.refresh_token)).json.error, 'invalid_grant', 'the newest refresh is refused');
    assert.equal(lookup(gw, r2.json.access_token), null, 'the newest access token is refused');
    const row = grantsIn(gw).find((x) => x.scopes.join(' ') === 'hub:read mcp');
    assert.equal(row.ended.reason, 'refresh reused');
    // 90 days from the grant, though used every 20 days
    const h = await grant(gw);
    let rt = h.refresh;
    for (let i = 0; i < 4; i++) { gw.clock.t += 20 * DAY; const x = await refresh(gw, rt); assert.equal(x.status, 200, `day ${20 * (i + 1)}: ${x.body}`); rt = x.json.refresh_token; }
    gw.clock.t += 10 * DAY;
    assert.equal((await refresh(gw, rt)).json.error, 'invalid_grant', 'refused 90 days after the grant');
  } finally { await gw.close(); }
});

// --- C8: who may hold what ----------------------------------------------------------------------------
test('C8: owner:act only for the owner and only by name; bridge only the owner; threads:write left out for View; the 21st live grant', async () => {
  const gw = await box('who');
  try {
    const redir = async (who, over) => (await authorize(gw, who, kitPairs(gw, over))).location?.searchParams.get('error') ?? null;
    assert.equal(await redir('p-sam', { scope: 'hub:read owner:act' }), 'access_denied', 'owner:act by a member');
    assert.equal(await redir('p-sam', { scope: 'hub:read bridge' }), 'access_denied', 'bridge by a member');
    const named = await grant(gw, 'p-owner', { scope: 'hub:read owner:act' });
    assert.equal(named.json.scope, 'hub:read owner:act', 'the owner, by name');
    assert.equal(lookup(gw, named.access).ownerAct, true);
    const plain = await grant(gw, 'p-owner', { scope: null });
    assert.equal(plain.json.scope, 'hub:read', 'no scope asked: never owner:act');
    assert.equal(lookup(gw, plain.access).ownerAct, false);
    const vee = await grant(gw, 'p-vee');
    assert.equal(vee.json.scope, 'hub:read', 'threads:write left out for View');
    assert.equal(await redir('p-vee', { scope: 'threads:write', resource: gw.root }), 'access_denied', 'nothing left for View');
    // Sam's 19, then two consent pages open at once: the first traded is the 20th, the second is refused at the trade
    for (let i = 0; i < 19; i++) await grant(gw, 'p-sam');
    const two = [await authorize(gw, 'p-sam', kitPairs(gw)), await authorize(gw, 'p-sam', kitPairs(gw))];
    const codes = [];
    for (const a of two) { const d = await decide(gw, 'p-sam', a.consent); codes.push(new URL(d.json.redirect).searchParams.get('code')); }
    assert.equal((await trade(gw, codes[0])).status, 200, 'the 20th grant');
    const at = await trade(gw, codes[1]);
    assert.equal(at.json.error, 'invalid_grant', 'the cap again at the trade');
    assert.match(at.json.error_description, /revoke one on your People page/);
    const p = await authorize(gw, 'p-sam', kitPairs(gw));
    assert.equal(p.status, 400, 'the 21st at authorize: the error page');
    assert.ok(p.page.includes('revoke one on your People page'));
  } finally { await gw.close(); }
});

// --- C9: only hashes ------------------------------------------------------------------------------------
test('C9: state.json keeps grants with only hashes, in §14\'s shape', async () => {
  const gw = await box('hashes');
  try {
    const g = await grant(gw);
    const r = await refresh(gw, g.refresh, { resource: gw.mcp });
    const text = cliRead(fs.readFileSync, fs, gw.file, 'utf8');
    for (const v of [g.code, g.access, g.refresh, r.json.access_token, r.json.refresh_token, VERIFIER]) assert.ok(!text.includes(v), 'no token, code or verifier in the file');
    const [row] = grantsIn(gw);
    for (const k of ['id', 'person', 'client_id', 'client_name', 'label', 'scopes', 'resources', 'stamp', 'refresh_hash', 'refresh_expires', 'refresh_spent', 'access', 'created_at', 'last_used', 'ended']) assert.ok(k in row, k);
    assert.equal(row.stamp, gw.state().peopleStamp);
    assert.equal(row.refresh_hash, u(sha(r.json.refresh_token)));
    assert.deepEqual(row.refresh_spent, [u(sha(g.refresh))]);
  } finally { await gw.close(); }
});

// --- C10, C11, C12: the stamp -----------------------------------------------------------------------------
test('C10: a grant whose stamp is not the current peopleStamp is dead', async () => {
  const gw = await box('stamp');
  try {
    const g = await grant(gw);
    const s = gw.state();
    gw.write({ ...s, grants: s.grants.map((x) => ({ ...x, stamp: 'an older stamp' })) });
    assert.equal(lookup(gw, g.access), null);
    assert.equal((await refresh(gw, g.refresh)).json.error, 'invalid_grant');
    assert.equal((await list(gw, 'p-owner')).json.grants[0].ended.reason, 'passkeys changed');
  } finally { await gw.close(); }
});
test('C11: the owner\'s passkey add and remove each end every grant in the same write; a member\'s add ends none', async () => {
  const gw = await box('writes');
  try {
    const cookie = gw.people['p-owner'].cookie;
    const owner = await grant(gw);
    const sam = await grant(gw, 'p-sam');
    // a member adds a passkey of his own: nothing ends
    const sa = await addPasskey(gw, gw.people['p-sam'].cookie, authenticator());
    assert.equal(sa.status, 200, sa.body);
    assert.ok(grantsIn(gw).every((x) => x.ended === null), 'a member\'s passkey: nothing ends');
    // the owner adds one: in that write, every grant ends
    const second = authenticator();
    const oa = await addPasskey(gw, cookie, second);
    assert.equal(oa.status, 200, oa.body);
    const after = gw.state();
    assert.ok(after.grants.length === 2 && after.grants.every((x) => x.ended?.reason === 'passkeys changed'), 'every grant ended in the add\'s write');
    assert.equal(lookup(gw, owner.access), null);
    assert.equal(lookup(gw, sam.access), null);
    // the owner removes one: the grants made since end in that write
    const again = await grant(gw);
    const pkId = gw.state().passkeys.find((x) => x.id === u(second.id)).id;
    const methods = (await gw.raw('GET', '/auth/method/list', { cookie })).json.methods;
    const mid = methods.find((m) => m.key === pkId)?.id ?? pkId;
    const rm = await gw.raw('POST', '/auth/passkeys/remove', { cookie, body: { id: mid } });
    assert.equal(rm.status, 200, rm.body);
    assert.equal(gw.state().grants.find((x) => x.refresh_hash === u(sha(again.refresh))).ended?.reason, 'passkeys changed', 'ended in the remove\'s write');
  } finally { await gw.close(); }
});
test('C12: grants, then an older gateway\'s reclaim on the folder, then this gateway and a claim: every earlier grant is refused', async () => {
  const gw = await box('rollback');
  const dir = gw.dir;
  const g = await grant(gw);
  await gw.close();
  // the reclaim an older gateway runs is this file's reclaim, unchanged by kit-71
  const env = { ...process.env, DEVTEAM_GATEWAY_DIR: dir, DEVTEAM_PUBLIC_URL: gw.publicUrl };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_GATEWAY_DIR', 'DEVTEAM_PUBLIC_URL', 'DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'].includes(k)) delete env[k];
  const r = spawnSync(process.execPath, [GATEWAY, 'reclaim'], { env, encoding: 'utf8', timeout: 60e3 });
  assert.equal(r.status, 0, `rollback: gateway reclaim (60 s bound): ${r.error ? `${r.error.code ?? r.error.message}, ` : ''}${r.signal ? `${r.signal}, ` : ''}${r.stderr}`);
  const claimToken = /claim#([\w-]+)/.exec(r.stdout)?.[1];
  assert.ok(claimToken, `reclaim printed a claim link: ${r.stdout}`);
  assert.equal(JSON.parse(cliRead(fs.readFileSync, fs, path.join(dir, 'state.json'), 'utf8')).grants.length, 1, 'the older code kept grants unread');
  const gw2 = await gateway('rollback-2', { dir });
  try {
    // before any new claim: the reclaim's stamp alone refuses them (the file still has them unended)
    assert.equal(gw2.state().grants[0].ended, null, 'nothing of this gateway has written them yet');
    assert.equal(gw2.g.hubGrant.lookup(g.access), null, 'the access token, by the stamp');
    assert.equal((await post(gw2, '/auth/grant/token', [['grant_type', 'refresh_token'], ['refresh_token', g.refresh], ['client_id', 'devteam'], ['resource', gw2.root]])).json.error, 'invalid_grant', 'the refresh, by the stamp');
    await claimed({ ...gw2, token: claimToken }, authenticator());
    assert.equal(gw2.state().grants[0].ended?.reason, 'passkeys changed', 'ended in the claim\'s write');
    assert.equal(gw2.g.hubGrant.lookup(g.access), null);
    const rr = await post(gw2, '/auth/grant/token', [['grant_type', 'refresh_token'], ['refresh_token', g.refresh], ['client_id', 'devteam'], ['resource', gw2.root]]);
    assert.equal(rr.json.error, 'invalid_grant');
  } finally { await gw2.close(); }
});

// --- C13, C14, C15: list, revoke, last used --------------------------------------------------------------
test('C13: the list shows a person their own grants and the owner everyone\'s, newest first, in §14\'s fields', async () => {
  const gw = await box('list');
  try {
    await grant(gw, 'p-owner');
    gw.clock.t += MIN;
    await grant(gw, 'p-sam');
    const mine = (await list(gw, 'p-sam')).json.grants;
    assert.deepEqual(mine.map((x) => x.person.id), ['p-sam']);
    const all = (await list(gw, 'p-owner')).json.grants;
    assert.deepEqual(all.map((x) => x.person.id), ['p-sam', 'p-owner'], 'everyone\'s, newest first');
    for (const row of all) assert.deepEqual(Object.keys(row).sort(), ['client_id', 'client_name', 'created_at', 'ended', 'id', 'label', 'last_used', 'person', 'resources', 'scopes'].sort());
    assert.deepEqual(all[1].person, { id: 'p-owner', name: 'Alex Rivera' });
    assert.equal(all[1].label, 'Alex\'s MacBook');
    assert.equal((await gw.raw('GET', '/auth/grant/list')).status, 401, 'a session only');
  } finally { await gw.close(); }
});
test('C14: the hub\'s revoke (session, same origin) and RFC 7009 revoke end a grant; its tokens are refused after', async () => {
  const gw = await box('revoke');
  try {
    const owner = await grant(gw, 'p-owner');
    const sam = await grant(gw, 'p-sam');
    const ids = Object.fromEntries((await list(gw, 'p-owner')).json.grants.map((x) => [x.person.id, x.id]));
    const json = (who, id, headers = {}) => gw.raw('POST', '/auth/grant/revoke', { cookie: gw.people[who].cookie, body: { id }, headers });
    assert.equal((await json('p-sam', ids['p-owner'])).status, 404, 'not Sam\'s to revoke');
    assert.notEqual(lookup(gw, owner.access), null, 'and it stays live');
    assert.equal((await json('p-owner', ids['p-sam'], { origin: 'https://evil.example' })).status, 403, 'same origin only');
    assert.equal((await json('p-owner', ids['p-sam'], { origin: undefined })).status, 403, 'no Origin at all: refused too');
    assert.notEqual(lookup(gw, sam.access), null, 'and Sam\'s stays live');
    assert.equal((await json('p-owner', ids['p-sam'])).status, 200, 'the owner revokes Sam\'s');
    assert.equal(lookup(gw, sam.access), null);
    assert.equal((await refresh(gw, sam.refresh)).json.error, 'invalid_grant');
    const r = await post(gw, '/auth/grant/revoke', [['token', owner.refresh]]);
    assert.equal(r.status, 200);
    assert.equal(lookup(gw, owner.access), null, 'RFC 7009 by the refresh token');
    assert.equal((await refresh(gw, owner.refresh)).json.error, 'invalid_grant');
    // RFC 7009 by an access token ends its grant too
    const third = await grant(gw, 'p-owner');
    assert.equal((await post(gw, '/auth/grant/revoke', [['token', third.access]])).status, 200);
    assert.equal(lookup(gw, third.access), null, 'RFC 7009 by the access token');
    assert.equal((await refresh(gw, third.refresh)).json.error, 'invalid_grant', 'and its refresh with it');
    assert.equal((await post(gw, '/auth/grant/revoke', [['token', 'x'.repeat(43)]])).status, 200, 'an unknown token: 200 all the same');
    assert.equal((await gw.raw('POST', '/auth/grant/revoke', { body: 'token=x', type: 'text/plain', headers: { origin: undefined } })).status, 415);
  } finally { await gw.close(); }
});
test('C15: last_used is written at most once a minute', async () => {
  const gw = await box('used');
  try {
    const g = await grant(gw);
    const used = () => grantsIn(gw)[0].last_used;
    const first = used();
    gw.clock.t += 30e3;
    assert.ok(lookup(gw, g.access));
    assert.equal(used(), first, 'not written at 30 s');
    gw.clock.t += 31e3;
    assert.ok(lookup(gw, g.access));
    assert.equal(used(), gw.clock.t, 'written at 61 s');
  } finally { await gw.close(); }
});

// --- C17: the clock moved ---------------------------------------------------------------------------------
test('C17: an access token is refused after 1 h; a refresh token unused 30 days is refused; an ended grant is dropped 90 days after it ended', async () => {
  const gw = await box('clock');
  try {
    const g = await grant(gw);
    gw.clock.t += HOUR - 1;
    assert.ok(lookup(gw, g.access), 'live just before the hour');
    gw.clock.t += 1;
    assert.equal(lookup(gw, g.access), null, 'refused at 1 h');
    const r = await refresh(gw, g.refresh);
    assert.equal(r.status, 200, r.body);
    gw.clock.t += 30 * DAY;
    assert.equal((await refresh(gw, r.json.refresh_token)).json.error, 'invalid_grant', 'idle 30 days');
    const ended = grantsIn(gw).find((x) => x.id === grantsIn(gw)[0].id);
    assert.equal(ended.ended?.reason, 'expired', 'ended at that refresh');
    gw.clock.t += 90 * DAY - 1;
    await grant(gw);
    assert.ok(grantsIn(gw).some((x) => x.id === ended.id), 'kept until 90 days after it ended');
    gw.clock.t += 1;
    await grant(gw);
    assert.ok(!grantsIn(gw).some((x) => x.id === ended.id), 'dropped at the first write 90 days after it ended');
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

// --- C19: standing at each use ------------------------------------------------------------------------------
test('C19: standing is read at each use: View loses threads:write; removed ends; after a transfer the old owner keeps the rest', async () => {
  const gw = await box('standing');
  try {
    const sam = await grant(gw, 'p-sam');
    assert.equal(sam.json.scope, 'hub:read threads:write');
    let s = gw.state();
    gw.write({ ...s, people: s.people.map((p) => (p.id === 'p-sam' ? { ...p, level: 'view' } : p)) });
    assert.deepEqual(lookup(gw, sam.access).scopes, ['hub:read'], 'the lookup cuts it at once');
    const r = await refresh(gw, sam.refresh);
    assert.equal(r.json.scope, 'hub:read', 'View loses threads:write at the next refresh');
    s = gw.state();
    gw.write({ ...s, people: s.people.filter((p) => p.id !== 'p-sam'), peopleSessions: s.peopleSessions.filter((x) => x.person !== 'p-sam') });
    assert.equal((await refresh(gw, r.json.refresh_token)).json.error, 'invalid_grant', 'a removed person\'s grant ends');
    assert.equal(lookup(gw, r.json.access_token), null);
    assert.equal((await list(gw, 'p-owner')).json.grants.find((x) => x.person.id === 'p-sam').ended.reason, 'person removed');
  } finally { await gw.close(); }
  // the real transfer: the owner hands the box to Sam
  const gw2 = await box('transfer');
  try {
    const old = await grant(gw2, 'p-owner', { scope: 'hub:read threads:write mcp owner:act bridge' });
    const sam = await grant(gw2, 'p-sam');
    const row = gw2.state().people.find((p) => p.id === 'p-sam');
    const t = await gw2.raw('POST', '/auth/people/transfer', { cookie: gw2.people['p-owner'].cookie, body: { id: 'p-sam', rev: row.rev } });
    assert.equal(t.status, 200, t.body);
    const r = await refresh(gw2, old.refresh);
    assert.equal(r.status, 200, `the old owner's grant lives on: ${r.body}`);
    assert.equal(r.json.scope, 'hub:read threads:write', 'without owner:act and bridge');
    const l = lookup(gw2, r.json.access_token);
    assert.equal(l.ownerAct, false);
    assert.ok(!l.scopes.includes('bridge') && !l.scopes.includes('owner:act'), 'the carried grant reaches neither');
    assert.equal((await refresh(gw2, r.json.refresh_token, { scope: 'owner:act' })).json.error, 'invalid_scope', 'nor by asking for owner:act alone');
    assert.equal(gw2.state().grants.find((x) => x.person === 'p-owner').scopes.includes('owner:act'), true, 'the grant itself is not rewritten: standing cuts it at each use');
    const rs = await refresh(gw2, sam.refresh);
    assert.equal(rs.json.scope, 'hub:read threads:write', 'the new owner\'s old grant gains nothing');
  } finally { await gw2.close(); }
});

// --- C20: labels.json --------------------------------------------------------------------------------------
test('C20: labels.json at authorize: a bad label refused with words and no redirect; a good one shown and stored; client_name cut', async (t) => {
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
          const esc = c.label.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
          assert.ok(a.page.includes(esc), 'shown on the consent page');
          const d = await decide(gw, 'p-owner', a.consent);
          const tr = await trade(gw, new URL(d.json.redirect).searchParams.get('code'));
          assert.equal(tr.status, 200, tr.body);
          assert.equal(grantsIn(gw).at(-1).label, c.label, 'stored');
          return;
        }
        const id = `https://app.example.com/${crypto.randomBytes(4).toString('hex')}/client.json`;
        gw.metadata.set(id, { client_id: id, ...(c.client_name === null ? {} : { client_name: c.client_name }), redirect_uris: ['http://127.0.0.1/cb'] });
        const a = await authorize(gw, 'p-owner', [['response_type', 'code'], ['client_id', id], ['redirect_uri', 'http://127.0.0.1:9/cb'], ['code_challenge', CHALLENGE], ['code_challenge_method', 'S256'], ['resource', gw.mcp]]);
        assert.equal(a.status, 200, a.page.slice(0, 300));
        assert.ok(a.page.includes(c.expect.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)), 'shown');
        const d = await decide(gw, 'p-owner', a.consent);
        const tr = await trade(gw, new URL(d.json.redirect).searchParams.get('code'), { client_id: id, redirect_uri: 'http://127.0.0.1:9/cb', resource: gw.mcp });
        assert.equal(tr.status, 200, tr.body);
        assert.equal(grantsIn(gw).at(-1).label, c.expect, 'stored');
      });
    }
    assert.equal((await authorize(gw, 'p-owner', kitPairs(gw, { label: ['a', 'b'] }))).status, 400, 'a repeated label');
    assert.equal((await authorize(gw, 'p-owner', kitPairs(gw, { label: null }))).status, 400, 'devteam with no label');
  } finally { await gw.close(); }
});

// --- C2: token-requests.json against the gateway --------------------------------------------------------------
const sub = (v, vars) => (typeof v === 'string' && v.startsWith('$') ? vars[v.slice(1)] : v);
const subPairs = (pairs, vars) => pairs.map(([k, v]) => [k, sub(v, vars)]);
// test/hub-grant-contract.test.mjs's query(), as it builds a step's authorize query
function queryOf(spec, vars) {
  let pairs = spec.use === 'kit' ? TR.kit.map((x) => [...x]) : [];
  for (const k of spec.drop ?? []) pairs = pairs.filter(([n]) => n !== k);
  for (const [k, v] of Object.entries(spec.set ?? {})) pairs = pairs.some(([n]) => n === k) ? pairs.map(([n, x]) => [n, n === k ? v : x]) : [...pairs, [k, v]];
  pairs.push(...(spec.add ?? []));
  return form(pairs.map(([k, v]) => [k, sub(v, vars)]));
}
// a subset match, as test/hub-grant-contract.test.mjs's like()
function like(got, want, where) {
  if (want === null || typeof want !== 'object' || Array.isArray(want)) return assert.deepEqual(got, want, where);
  assert.ok(got && typeof got === 'object', `${where}: an object`);
  for (const [k, v] of Object.entries(want)) like(got[k], v, `${where}.${k}`);
}
async function runSteps(gw, steps, vars, as) {
  for (const [i, step] of steps.entries()) {
    const at = `step ${i}`;
    if (step.repeat) { for (let n = 0; n < step.repeat; n++) as = await runSteps(gw, step.steps, vars, as); continue; }
    if ('advance' in step) { gw.clock.t += step.advance; continue; }
    if (step.as) { as = step.as; continue; }
    if (step.people) {
      const s = gw.state();
      const keep = new Map(s.people.map((p) => [p.id, p]));
      gw.writeAsGateway({ ...s, people: step.people.map((p) => ({ ...(keep.get(p.id) ?? { methods: [], pushSubs: [], added_at: new Date().toISOString(), last_seen: null, notices: [], rev: 1 }), ...p })) });
      continue;
    }
    if (step.stamp) { const s = gw.state(); gw.write({ ...s, peopleStamp: `stamp ${step.stamp}` }); continue; }
    if (step.metadata) { const doc = JSON.parse(cliRead(fs.readFileSync, fs, path.join(FX, step.metadata), 'utf8')); gw.metadata.set(doc.client_id, doc); continue; }
    if (step.grants) {
      const g = grantsIn(gw);
      assert.equal(g.length, step.grants.count, `${at}: grants`);
      const text = JSON.stringify(g);
      for (const v of Object.values(vars)) if (typeof v === 'string' && v.length === 43) assert.ok(!text.includes(v), `${at}: only hashes`);
      continue;
    }
    if (step.list) {
      const r = await list(gw, step.list);
      assert.equal(r.status, 200);
      assert.deepEqual(r.json.grants.map((g) => g.ended?.reason ?? null).filter(Boolean), step.expect.ended, `${at}: ended reasons`);
      continue;
    }
    if (step.authorize) {
      const r = await signIn(gw, as, queryOf(step.authorize, vars));
      const e = step.expect;
      if (e.page) {
        assert.equal(r.status, 400, `${at}: an error page`);
        assert.equal(r.location, null, `${at}: never a redirect`);
        if (typeof e.page === 'string') assert.ok(r.page.includes(e.page.replace(/'/g, '&#39;')), `${at}: the page says ${e.page}`);
      } else {
        assert.equal(r.status, 302, `${at}: a redirect (${r.page?.slice(0, 300)})`);
        const sp = r.location.searchParams;
        assert.equal(`${r.location.origin}${r.location.pathname}`, sub('$redirect', vars).split('?')[0], `${at}: to the redirect`);
        const w = e.redirect;
        if (w.code) assert.match(sp.get('code') ?? '', /^[A-Za-z0-9_-]{43}$/, `${at}: a code`);
        if (w.error) assert.equal(sp.get('error'), w.error, `${at}: ${sp.get('error_description')}`);
        if (w.error) assert.equal(sp.get('code'), null, `${at}: no code with an error`);
        if (w.state) assert.equal(sp.get('state'), w.state);
        if (w.no_state) assert.equal(sp.get('state'), null, `${at}: a bad state is not sent back`);
        if (w.iss || w.code) assert.equal(sp.get('iss'), gw.publicUrl, `${at}: iss`);
        if (step.save) vars[step.save] = sp.get('code');
      }
      continue;
    }
    if (step.token || step.revoke) {
      const p = step.token ? '/auth/grant/token' : '/auth/grant/revoke';
      const r = await post(gw, p, subPairs(step.token ?? step.revoke, vars));
      assert.equal(r.status, step.expect.status, `${at}: ${r.body}`);
      if (step.revoke) continue;
      assert.equal(r.headers['cache-control'], 'no-store');
      like(r.json, Object.fromEntries(Object.entries(step.expect).filter(([k]) => k !== 'status')), at);
      for (const [k, name] of Object.entries(step.save ?? {})) vars[name] = r.json[k];
      continue;
    }
    if (step.mark) {
      const l = lookup(gw, sub(step.mark, vars));
      assert.equal(l?.ownerAct ?? null, step.expect.ownerAct, `${at}: owner-act`);
      continue;
    }
    if (step.mcp) {
      // /mcp itself is kit-73's; here, what the lookup says that route would answer
      const l = lookup(gw, sub(step.mcp.token, vars));
      const status = !l ? 401 : l.resource === gw.mcp && l.scopes.includes('mcp') ? 200 : 403;
      assert.equal(status, step.expect.status, `${at}: /mcp by the lookup`);
      continue;
    }
    assert.fail(`${at}: an unknown step ${JSON.stringify(step)}`);
  }
  return as;
}
test('C2: token-requests.json, each case run against the gateway', async (t) => {
  for (const c of TR.cases) {
    await t.test(c.name, async () => {
      const gw = await box('tr');
      try {
        const vars = { verifier: VERIFIER, challenge: CHALLENGE, redirect: c.redirect ?? REDIRECT, root: gw.root, mcp: gw.mcp, origin: gw.publicUrl };
        await runSteps(gw, c.steps, vars, 'p-owner');
      } finally { await gw.close(); }
    });
  }
});

// --- C22: the start-up reset, after an older gateway changed the owner's passkeys -------------------------
test('C22: a gateway started on a folder whose passkeys an older gateway changed ends every grant in the reset\'s write', async () => {
  const gw = await box('reset');
  const g = await grant(gw);
  await gw.close();
  // an older gateway adds a passkey and writes no stamp (people@1: only this gateway writes it)
  const s = JSON.parse(cliRead(fs.readFileSync, fs, gw.file, 'utf8'));
  const p = s.passkeys[0];
  fs.writeFileSync(gw.file, JSON.stringify({ ...s, passkeys: [...s.passkeys, { ...p, id: u(crypto.randomBytes(16)) }] }, null, 2));
  const gw2 = await gateway('reset-2', { dir: gw.dir });
  try {
    const after = gw2.state();
    assert.notEqual(after.peopleStamp, s.peopleStamp, 'the reset wrote a new stamp');
    assert.equal(after.grants[0].ended?.reason, 'passkeys changed', 'ended in the reset\'s write');
    assert.equal(gw2.g.hubGrant.lookup(g.access), null);
  } finally { await gw2.close(); }
});

// --- C23: a throw inside the grant server is answered in words, and the gateway goes on --------------------
test('C23: a save that fails answers 500 in words, never a stack, and the next request is served', { skip: process.getuid?.() === 0 ? 'root writes through a read-only folder' : false }, async () => {
  const gw = await box('save-fails');
  try {
    const a = await authorize(gw, 'p-owner', kitPairs(gw));
    const d = await decide(gw, 'p-owner', a.consent);
    const code = new URL(d.json.redirect).searchParams.get('code');
    fs.chmodSync(gw.dir, 0o500);
    let r;
    try { r = await trade(gw, code); } finally { fs.chmodSync(gw.dir, 0o700); }
    assert.equal(r.status, 500, r.body);
    assert.ok(!/at |Error:|EACCES/.test(r.body), `words, not a stack: ${r.body}`);
    assert.equal((await gw.raw('GET', '/.well-known/oauth-authorization-server')).status, 200, 'still serving');
    assert.equal((await trade(gw, (await signIn(gw, 'p-owner', kitPairs(gw))).location.searchParams.get('code'))).status, 200, 'and granting');
  } finally { await gw.close(); }
});

// --- C24: the transfer's carry, alone: only grants of people still on the hub, scopes untouched -------------
test('C24: hubGrantCarry moves only live grants of the old stamp whose person has a row, and copies no scope', () => {
  const row = (id, stamp, extra = {}) => ({ id, person: id.slice(2), stamp, scopes: ['hub:read', 'owner:act'], ended: null, ...extra });
  const s = {
    peopleStamp: 'new',
    people: [{ id: 'p-owner' }, { id: 'p-sam' }],
    grants: [row('g-p-owner', 'old'), row('g-p-sam', 'old'), row('g-p-gone', 'old'), row('g-p-sam2', 'older'), row('g-p-owner2', 'old', { ended: { at: 1, reason: 'revoked' } })],
  };
  s.grants[3].person = 'p-sam';
  s.grants[4].person = 'p-owner';
  const out = G.hubGrantCarry('old', s).grants;
  assert.deepEqual(out.map((g) => g.stamp), ['new', 'new', 'old', 'older', 'old'], 'a member\'s live grant of the old stamp only');
  for (const [i, g] of out.entries()) assert.deepEqual(g.scopes, s.grants[i].scopes, 'scopes never rewritten');
});

// --- C25: each bound fires, and says its step (kit-1260) -------------------------------------------------
// what a wait settled with (its error's message), or that it did not settle in `ms`: C25's own bound
function within(p, ms = 5e3) {
  let timer;
  const none = new Promise((resolve) => { timer = setTimeout(() => resolve(`nothing in ${ms / 1000} s`), ms); }); // bounded: its own timer
  return Promise.race([p.then(() => 'it settled', (e) => e.message), none]).finally(() => clearTimeout(timer));
}
// C25's stalls are meant: their lines go nowhere, so a passing run says no `stalled:`
const quiet = () => {};
const local = (s, tag) => ({ port: s.address().port, host: 'box.localhost', publicUrl: 'http://box.localhost', tag });
test('C25: a wait that never settles fails within its bound, naming its step', async (t) => {
  await t.test('bounded(): a promise that never settles', async () => {
    assert.equal(await within(bounded('a step', new Promise(() => {}), 100, quiet)), 'stalled: a step did not settle in 0.1 s');
  });
  await t.test('bounded(): its stall line is said as it fires, so a later error can\'t hide it', async () => {
    const said = [];
    const got = await within(bounded('a step', new Promise(() => {}), 100, (line) => said.push(line)).finally(() => { throw new Error('a later error'); }));
    assert.equal(got, 'a later error', 'the later error is what the test sees');
    assert.deepEqual(said, ['stalled: a step did not settle in 0.1 s'], 'the stall was said first');
  });
  await t.test('send(): a server that takes the request and never answers', async () => {
    const held = new Set();
    const s = net.createServer((c) => held.add(c));
    await listenOn(s, 0, 'silent: listen');
    try {
      assert.equal(await within(send(local(s, 'silent'), 'GET', '/never?x=1', { ms: 200, say: quiet })), 'stalled: silent: GET /never did not settle in 0.2 s');
    } finally { for (const c of held) c.destroy(); await bounded('silent: close', new Promise((r) => s.close(r))); }
  });
  await t.test('send(): an answer cut off after its head', async () => {
    const s = http.createServer((req, res) => { res.writeHead(200, { 'content-length': '100' }); res.write('part', () => req.socket.destroy()); });
    await listenOn(s, 0, 'cut: listen');
    try {
      assert.equal(await within(send(local(s, 'cut'), 'GET', '/half')), 'cut off: cut: GET /half: its answer ended before its body did');
    } finally { s.closeAllConnections?.(); await bounded('cut: close', new Promise((r) => s.close(r))); }
  });
  await t.test('listenOn(): a port already taken', async () => {
    const a = http.createServer();
    await listenOn(a, 0, 'first: listen');
    try {
      assert.match(await within(listenOn(http.createServer(), a.address().port, 'second: listen')), /^second: listen: listen EADDRINUSE/);
    } finally { await bounded('first: close', new Promise((r) => a.close(r))); }
  });
});

// --- C26: no wait goes around its bound (kit-1260) -------------------------------------------------------
// Every wait on a server, a socket, a child or a timer in this file is made by one of these: a line
// holding one is bounded on that line, or says where its bound is (`// bounded: …`).
test('C26: every wait in this file is bounded on its line', () => {
  const kinds = [['new ' + 'Promise(', /\bbounded\(|\/\/ bounded: /], ['free' + 'Port(', /\bbounded\(/], ['http' + '.request(', /\/\/ bounded: /], ['spawn' + 'Sync(process', /\btimeout: \d/]];
  const lines = cliRead(fs.readFileSync, fs, fileURLToPath(import.meta.url), 'utf8').split('\n');
  const loose = [];
  for (const [i, l] of lines.entries()) for (const [what, ok] of kinds) if (l.includes(what) && !/^\s*(\/\/|import )/.test(l) && !ok.test(l)) loose.push(`test/gateway-grant.test.mjs:${i + 1} waits unbounded (${what}): ${l.trim().slice(0, 120)}`);
  assert.deepEqual(loose, []);
});
