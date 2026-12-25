// The gateway's bearer routes (kit-73, hub-grant@1 §7, §8, §11, §13): a computer's token opens exactly
// §7's routes, by exact method and raw path, on its audience's host, as its person is at that
// request; what it forwards carries the grant mark and no Authorization; /mcp answers before the MCP
// goal. An in-process gateway is claimed by a software passkey and signed into through the real
// consent page and token endpoint (test/gateway-grant.test.mjs's helpers), with two more people seeded
// (Sam, Full; Vee, View). A fake hub on the hub's port lists a project `alpha` (a recording stand-in
// dashboard), a name `twin` two projects share, and a preview `cool-tiger` (a recording stand-in dev
// server). Run: node --test test/gateway-bearer.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ecKeys } from './lib/jwk.mjs';
import { PORTS, freePort, startDashboard, threadsFixture, until } from './lib/kit.mjs';
import { parseGrantMark } from './lib/hub-grant-fake.mjs';
import { gatewaySource } from './lib/gateway-source.mjs';
import { cliRead } from './lib/cli-source.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FX = path.join(repo, 'test', 'fixtures', 'hub-grant');
const fx = (f) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(FX, f), 'utf8'));
// the hub's port and the instance block, set before the gateway reads them at import
const HUB = PORTS;
process.env.DEVTEAM_HUB_PORT = String(HUB);
process.env.DEVTEAM_PORT_BASE = String(HUB + 1);
delete process.env.DEVTEAM_CLAIM_TOKEN;
for (const k of ['DEVTEAM_IMAGE_HUB', 'DEVTEAM_KIT_RELEASE', 'DEVTEAM_BOX_TOOLS']) delete process.env[k];
const G = await import(pathToFileURL(path.join(repo, 'cloud', 'gateway.mjs')).href);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-bearer-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

const sha = (b) => crypto.createHash('sha256').update(b).digest();
const u = (b) => Buffer.from(b).toString('base64url');
const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
const rid = (prefix) => prefix + Array.from(crypto.randomBytes(12), (x) => B32[x & 31]).join('');
const TR = fx('token-requests.json');
const form = (pairs) => pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');

// --- a software authenticator (test/gateway-grant.test.mjs's) ---------------------------------------
function cbor(v) {
  const head = (mt, n) => (n < 24 ? Buffer.from([(mt << 5) | n]) : n < 256 ? Buffer.from([(mt << 5) | 24, n]) : Buffer.from([(mt << 5) | 25, n >> 8, n & 255]));
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  throw new Error(`cbor: ${typeof v}`);
}
function authenticator() {
  const { privateKey, jwk } = ecKeys();
  const cose = new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]);
  const id = crypto.randomBytes(16);
  let count = 0;
  return {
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

// --- what stands behind the gateway: a hub's list, a dashboard and a preview, each recording -------
const P1 = HUB + 1; // alpha's stand-in dashboard
const DEV = HUB + 40; // cool-tiger's stand-in dev server (off the instance block)
const listen = (srv, port) => new Promise((ok, no) => { srv.once('error', no); srv.listen(port, '127.0.0.1', ok); });
// Every request this file sends carries RUN, which the gateway passes on: a stand-in records only those,
// so another process on the box knocking on its port (a dashboard's port scan, HEAD /) is never counted.
// The hub's stand-in gets requests the gateway makes itself (no RUN): it records all but HEAD, which the
// gateway never sends it.
const RUN = crypto.randomBytes(8).toString('hex');
const ours = (req, hubSide) => (hubSide ? req.method !== 'HEAD' : req.headers['x-bearer-test-run'] === RUN);
const recorder = (answer = (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); }, hubSide = false) => {
  const seen = [];
  const srv = http.createServer((req, res) => { const parts = []; req.on('data', (c) => parts.push(c)); req.on('end', () => { if (ours(req, hubSide)) seen.push({ method: req.method, url: req.url, headers: req.headers, rawHeaders: req.rawHeaders, body: Buffer.concat(parts).toString('utf8') }); answer(req, res); }); });
  // a socket: recorded, answered 101, closed
  srv.on('upgrade', (req, sock) => { if (ours(req, hubSide)) seen.push({ upgrade: true, url: req.url, headers: req.headers }); sock.end('HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\n\r\n'); });
  return { srv, seen };
};
const ROWS = () => [
  { devteam: 1, name: 'alpha', root: '/srv/alpha', port: P1, grant_mark: 1, previews: [{ name: 'cool-tiger', port: DEV, label: 'web' }] },
  // a project whose kit predates kit-74: its hello says nothing of the mark (nothing listens on its port)
  { devteam: 1, name: 'older', root: '/srv/older', port: HUB + 4, viewer: 1 },
  // a capability only as the number 1: true or "1" is not a dashboard that says so
  { devteam: 1, name: 'truthy', root: '/srv/truthy', port: HUB + 6, grant_mark: true },
  { devteam: 1, name: 'stringy', root: '/srv/stringy', port: HUB + 7, grant_mark: '1' },
  { devteam: 1, name: 'twin', root: '/srv/twin-a', port: HUB + 2 },
  { devteam: 1, name: 'twin', root: '/srv/twin-b', port: HUB + 3 },
];
const hubList = { rows: ROWS() };
const hub = recorder((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(req.url.startsWith('/instances.json') ? { hub: 1, instances: hubList.rows } : { ok: true })); }, true);
const dash = recorder();
const dev = recorder();
await listen(hub.srv, HUB);
await listen(dash.srv, P1);
await listen(dev.srv, DEV);
after(() => { for (const s of [hub.srv, dash.srv, dev.srv]) { s.closeAllConnections?.(); s.close(); } });
const clear = () => { for (const r of [hub, dash, dev]) r.seen.length = 0; };

// --- a gateway, and requests a CLI or a browser would send ------------------------------------------
let made = 0;
async function gateway(name, extra = {}) {
  const tag = `${name}-${++made}`;
  const port = await freePort();
  const publicUrl = `http://box.localhost:${port}`;
  const host = new URL(publicUrl).host;
  const ttydPage = path.join(tmp, `${tag}-ttyd.html`);
  fs.writeFileSync(ttydPage, 'ttyd');
  const uploadsDir = path.join(tmp, `${tag}-uploads`);
  fs.mkdirSync(uploadsDir, { recursive: true, mode: 0o750 });
  const logs = [];
  const dir = path.join(tmp, tag);
  const opts = { publicUrl, dir, ttydPort: await freePort(), ttydPage, uploadsDir, log: (m) => logs.push(m), ...extra };
  const g = G.createGateway(opts);
  await new Promise((r) => g.server.listen(port, '127.0.0.1', r));
  const token = /claim#([\w-]+)/.exec(logs.join('\n'))?.[1];
  const file = path.join(dir, 'state.json');
  const state = () => JSON.parse(cliRead(fs.readFileSync, fs, file, 'utf8'));
  const write = (s) => { const t = `${file}.test.tmp`; fs.writeFileSync(t, JSON.stringify(s, null, 2), { mode: 0o600 }); fs.renameSync(t, file); };
  const hostOf = (on) => (on === 'box' ? host : on === 'term' ? `term.${host}` : `${on}.${host}`);
  const originOf = (on) => `http://${hostOf(on)}`;
  // on: 'box', 'term' or a label; token: a Bearer value; headers: given ones win, undefined drops one;
  // an array value is sent as that many headers
  const call = (method, target, { on = 'box', token, cookie = '', headers = {}, body, type = 'application/json' } = {}) => new Promise((resolve, reject) => {
    const h = { host: hostOf(on), 'x-bearer-test-run': RUN, ...(body !== undefined ? { 'content-type': type } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(cookie ? { cookie } : {}), ...headers };
    for (const k of Object.keys(h)) if (h[k] === undefined) delete h[k];
    const r = http.request({ host: '127.0.0.1', port, method, path: target, headers: h }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} resolve({ status: res.statusCode, headers: res.headers, cookies: res.headers['set-cookie'] ?? [], body: b, json: j }); });
    });
    r.on('error', reject);
    r.end(body === undefined ? undefined : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  });
  // a browser's write on the box's own name: its Origin
  const raw = (method, route, o = {}) => call(method, route, { ...o, headers: { ...(method !== 'GET' ? { origin: publicUrl } : {}), ...(o.headers ?? {}) } });
  // a WebSocket handshake's status line
  const upgrade = (route, { on = 'box', headers = {} } = {}) => new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1');
    let b = '';
    s.on('data', (c) => { b += c; if (b.includes('\r\n')) { s.destroy(); resolve(Number(/^HTTP\/1\.1 (\d{3})/.exec(b)?.[1] ?? 0)); } });
    s.on('error', () => resolve(0));
    s.on('close', () => resolve(Number(/^HTTP\/1\.1 (\d{3})/.exec(b)?.[1] ?? 0)));
    const lines = [`GET ${route} HTTP/1.1`, `host: ${hostOf(on)}`, 'upgrade: websocket', 'connection: Upgrade', 'sec-websocket-version: 13', `sec-websocket-key: ${u(crypto.randomBytes(16))}`, `origin: ${originOf(on)}`, `x-bearer-test-run: ${RUN}`];
    for (const [k, v] of Object.entries(headers)) for (const x of [].concat(v)) lines.push(`${k}: ${x}`);
    s.write(`${lines.join('\r\n')}\r\n\r\n`);
  });
  const close = () => new Promise((r) => { g.server.closeAllConnections?.(); g.server.close(r); });
  return { g, opts, port, publicUrl, host, hostOf, originOf, logs, token, dir, file, state, write, call, raw, upgrade, close, uploadsDir, root: `${publicUrl}/`, mcp: `${publicUrl}/mcp` };
}
const flowOf = (r) => r.cookies.find((c) => /^devteam_flow=/.test(c) && !/Max-Age=0/i.test(c))?.split(';')[0] ?? '';
const cookieOf = (r) => r.cookies.find((c) => c.startsWith('devteam_session=') && !/Max-Age=0/i.test(c))?.split(';')[0] ?? null;
function mintSession(gw, personId, methodId) {
  const tok = crypto.randomBytes(32);
  const s = gw.state();
  const at = Date.now();
  gw.write({ ...s, peopleSessions: [...(s.peopleSessions ?? []), { hash: u(sha(tok)), person: personId, method: methodId, at, expires: at + 3600e3 }] });
  return `devteam_session=${u(tok)}`;
}
// A claimed box with three people: the owner (Alex, `p-owner`), Sam (Full) and Vee (View), each with
// a passkey and a session.
async function box(name, extra = {}) {
  const gw = await gateway(name, extra);
  try {
    const ownerKey = authenticator();
    const o = await gw.raw('POST', '/auth/claim/options', { body: { token: gw.token } });
    assert.equal(o.status, 200, o.body);
    const v = await gw.raw('POST', '/auth/claim/verify', { cookie: flowOf(o), body: { token: gw.token, ...ownerKey.create(o.json, gw.publicUrl) } });
    assert.equal(v.status, 200, v.body);
    const samKey = authenticator();
    const veeKey = authenticator();
    const s = gw.state();
    const row = (id, n, level, key) => ({ id, name: n, role: 'member', level, methods: [key.method()], pushSubs: [], added_at: new Date().toISOString(), last_seen: null, notices: [], rev: 1 });
    const sam = row('p-sam', 'Sam Lee', 'full', samKey);
    const vee = row('p-vee', 'Vee Park', 'view', veeKey);
    gw.write({ ...s, people: [...s.people.map((p) => (p.role === 'owner' ? { ...p, id: 'p-owner', name: 'Alex Rivera' } : p)), sam, vee] });
    gw.people = {
      'p-owner': { cookie: cookieOf(v), key: ownerKey },
      'p-sam': { cookie: mintSession(gw, 'p-sam', sam.methods[0].id), key: samKey },
      'p-vee': { cookie: mintSession(gw, 'p-vee', vee.methods[0].id), key: veeKey },
    };
    clear();
    return gw;
  } catch (e) { await gw.close(); throw e; }
}
// a sign-in by the kit's client through the consent page and the person's passkey, then the trade
const CONSENT_ID = /const consent = "([A-Za-z0-9_-]{43})";/;
const post = (gw, route, pairs) => gw.call('POST', route, { body: form(pairs), type: 'application/x-www-form-urlencoded' });
async function signIn(gw, who = 'p-owner', { scope = 'hub:read threads:write mcp', label = 'Alex\'s MacBook' } = {}) {
  const pairs = [['response_type', 'code'], ['client_id', 'devteam'], ['redirect_uri', TR.redirect], ['code_challenge', TR.challenge], ['code_challenge_method', 'S256'], ['state', 's1'], ['resource', gw.root], ['resource', gw.mcp], ['scope', scope], ['label', label]];
  const { cookie, key } = gw.people[who];
  const a = await gw.call('GET', `/auth/grant/authorize?${form(pairs)}`, { cookie });
  assert.equal(a.status, 200, a.body);
  const consent = CONSENT_ID.exec(a.body)?.[1];
  const o = await gw.raw('POST', '/auth/grant/consent/options', { cookie, body: { consent } });
  assert.equal(o.status, 200, o.body);
  const d = await gw.raw('POST', '/auth/grant/consent', { cookie, body: { consent, decision: 'allow', assertion: key.get(o.json, gw.publicUrl) } });
  assert.equal(d.status, 200, d.body);
  const code = new URL(d.json.redirect).searchParams.get('code');
  const t = await post(gw, '/auth/grant/token', [['grant_type', 'authorization_code'], ['code', code], ['code_verifier', TR.verifier], ['client_id', 'devteam'], ['redirect_uri', TR.redirect], ['resource', gw.root]]);
  assert.equal(t.status, 200, t.body);
  return { root: t.json.access_token, refresh: t.json.refresh_token, scope: t.json.scope, id: gw.state().grants.at(-1).id };
}
// a refresh for a resource, optionally narrowed: { access, refresh }
async function refresh(gw, rt, resource, scope) {
  const r = await post(gw, '/auth/grant/token', [['grant_type', 'refresh_token'], ['refresh_token', rt], ['client_id', 'devteam'], ['resource', resource], ...(scope ? [['scope', scope]] : [])]);
  assert.equal(r.status, 200, r.body);
  return { access: r.json.access_token, refresh: r.json.refresh_token, scope: r.json.scope };
}
// the owner's sign-in with every scope: a / token, an /mcp token, and / tokens narrowed to one scope each
// (each only when the sign-in holds that scope)
async function owner(gw, scope = 'hub:read threads:write mcp owner:act bridge', label) {
  const s = await signIn(gw, 'p-owner', { scope, ...(label ? { label } : {}) });
  const has = scope.split(' ');
  let rt = s.refresh;
  const next = async (resource, narrow) => { const r = await refresh(gw, rt, resource, narrow); rt = r.refresh; return r.access; };
  const mcp = has.includes('mcp') ? await next(gw.mcp) : null;
  const read = await next(gw.root, 'hub:read');
  const write = has.includes('threads:write') ? await next(gw.root, 'threads:write') : null;
  return { ...s, mcp, read, write, refresh: rt };
}
const authOf = (r) => r.headers['www-authenticate'];
// The two thread posts, open to a threads:write token since each dashboard records which computer
// posted (kit-74; kit-1238 lifted ruling d-20261204-010038885's hold)
const POSTS = ['/api/thread-new', '/api/thread-say'];
// what the gateway sends a dashboard on a grant's thread post (§8): its own page's Origin, same-origin
const asPage = (h, port = P1) => [h.origin, h['sec-fetch-site']].join(' ') === `http://127.0.0.1:${port} same-origin`;
// a gateway signature header: never on a grant's request, the owner's own included (§7: no signed press)
const signed = (h) => Object.keys(h).filter((k) => k.startsWith('x-devteam-gateway-'));
const BODY = { '/api/thread-new': { title: 'From my laptop', text: 'hello from my laptop' }, '/api/thread-say': { id: 't-20261204-000000000-owner', text: 'more' }, '/mcp': { jsonrpc: '2.0', id: 1, method: 'ping' } };
const send = (gw, method, route, on, token, o = {}) => gw.call(method, route.split('?')[0] === '/upload' ? `${route}?name=note.txt` : route, { on, token, ...(method === 'POST' ? { body: route.split('?')[0] === '/upload' ? 'a note' : BODY[route] ?? {} } : {}), ...o });

// --- B1: §7's routes, every routes.json case, against the real gateway --------------------------------
test('B1: a token opens exactly the routes its scopes name (routes.json); every other route with a token and no cookie is refused', async () => {
  const gw = await box('routes');
  try {
    const t = await owner(gw);
    for (const c of fx('routes.json').cases) {
      const on = c.host === 'box' ? 'box' : c.host === 'project' ? 'alpha' : c.host === 'term' ? 'term' : 'cool-tiger';
      const tok = c.expect?.audience === 'mcp' ? t.mcp : t.root;
      clear();
      const r = await send(gw, c.method, c.path, on, tok);
      if (c.expect === 'refused') {
        assert.equal(r.status, 400, `${c.name}: ${r.status} ${r.body}`);
      } else if (c.expect) {
        assert.ok(r.status === 200, `${c.name}: reached (${r.status} ${r.body})`);
        if (c.host === 'project' && !c.path.startsWith('/upload')) assert.equal(dash.seen.length, 1, `${c.name}: the dashboard got it`);
        if (POSTS.includes(c.path)) assert.ok(asPage(dash.seen[0].headers), `${c.name}: as the dashboard's own page`);
      } else if (c.host === 'term' || c.host === 'preview') {
        assert.ok(r.status >= 400 && r.status !== 403, `${c.name}: the token opens nothing there (${r.status})`);
      } else if (c.host === 'box' && c.path === '/mcp') {
        // /mcp's own: a / token is refused there for its audience before the method is read (§13)
        assert.equal(r.status, 403, `${c.name}: refused (${r.status} ${r.body})`);
        assert.equal(authOf(r), 'Bearer error="insufficient_scope", scope="mcp"', c.name);
      } else {
        assert.equal(r.status, 403, `${c.name}: refused (${r.status} ${r.body})`);
        assert.equal(authOf(r), 'Bearer error="insufficient_scope"', `${c.name}: the same 403 for every route no scope opens`);
      }
      if (!c.expect) assert.equal(dash.seen.length + dev.seen.length, 0, `${c.name}: nothing behind the gateway got it`);
    }
    // /healthz with a token is a bearer request like any other (spec D1): 403 for a good one, 401 for a bad one
    for (const on of ['box', 'alpha']) {
      clear();
      assert.equal((await send(gw, 'GET', '/healthz', on, t.root)).status, 403, `/healthz on ${on} with a good token: no route`);
      assert.equal((await send(gw, 'GET', '/healthz', on, u(crypto.randomBytes(32)))).status, 401, `/healthz on ${on} with a bad token`);
      assert.equal(dash.seen.length + dev.seen.length, 0, `/healthz on ${on}: nothing behind`);
    }
    assert.equal((await gw.call('GET', '/healthz', {})).body, 'ok', '/healthz without one: as today');
    // a cookie and a token: refused on each host, /mcp included; the cookie alone answers as today
    const cookie = gw.people['p-owner'].cookie;
    clear();
    for (const [m, route, on, tok] of [['GET', '/box.json', 'box', t.root], ['GET', '/api/data', 'alpha', t.root], ['POST', '/api/thread-say', 'alpha', t.root], ['POST', '/mcp', 'box', t.mcp]]) {
      const r = await send(gw, m, route, on, tok, { cookie });
      assert.equal(r.status, 400, `${route} on ${on} with a cookie and a token`);
    }
    assert.equal(dash.seen.length, 0, 'none reached the dashboard');
    assert.equal((await gw.call('GET', '/box.json', { cookie })).status, 200, 'the cookie alone');
  } finally { await gw.close(); }
});

// --- B2: each token only for its audience, and only with the scope a route needs ---------------------
test('B2: an /mcp token is refused on the hub\'s reads and the turn post; a / token at /mcp; a token without a route\'s scope', async () => {
  const gw = await box('audience');
  try {
    const t = await owner(gw);
    clear();
    for (const [m, route, on, scope] of [['GET', '/box.json', 'box', 'hub:read'], ['GET', '/instances.json', 'box', 'hub:read'], ['GET', '/memory.json', 'box', 'hub:read'], ['GET', '/api/data', 'alpha', 'hub:read'], ['GET', '/api/threads', 'alpha', 'hub:read'], ['POST', '/api/thread-new', 'alpha', 'threads:write'], ['POST', '/api/thread-say', 'alpha', 'threads:write'], ['POST', '/upload', 'alpha', 'threads:write']]) {
      const r = await send(gw, m, route, on, t.mcp);
      assert.equal(r.status, 403, `the /mcp token at ${m} ${route}`);
      assert.equal(authOf(r), `Bearer error="insufficient_scope", scope="${scope}"`, `${route}: names the scope it needs`);
      // a / token narrowed to the other scope
      const other = await send(gw, m, route, on, scope === 'hub:read' ? t.write : t.read);
      assert.equal(other.status, 403, `a / token without ${scope} at ${route}`);
      assert.equal(authOf(other), `Bearer error="insufficient_scope", scope="${scope}"`);
    }
    const r = await send(gw, 'POST', '/mcp', 'box', t.root);
    assert.equal(r.status, 403, 'the / token at /mcp');
    assert.equal(authOf(r), 'Bearer error="insufficient_scope", scope="mcp"');
    assert.equal(dash.seen.length + hub.seen.filter((x) => !x.url.startsWith('/instances.json')).length, 0, 'nothing went on');
    // /mcp's scope half: an /mcp token narrowed past mcp (to owner:act alone) is refused there too
    const s2 = await signIn(gw, 'p-owner', { scope: 'hub:read threads:write mcp owner:act bridge' });
    const narrowed = await refresh(gw, s2.refresh, gw.mcp, 'owner:act');
    assert.equal(narrowed.scope, 'owner:act', 'the /mcp token holds owner:act alone');
    clear();
    const nr = await send(gw, 'POST', '/mcp', 'box', narrowed.access);
    assert.equal(nr.status, 403, `an /mcp token without mcp at /mcp (${nr.status} ${nr.body.slice(0, 80)})`);
    assert.equal(authOf(nr), 'Bearer error="insufficient_scope", scope="mcp"');
  } finally { await gw.close(); }
});

// --- B3: /mcp before the MCP goal, every mcp.json case -----------------------------------------------
test('B3: /mcp answers mcp.json: 401 naming the metadata and the scope without a token; initialize as devteam; the tools come later', async () => {
  const gw = await box('mcp', { env: {} }); // off an image: no release
  try {
    const t = await owner(gw, 'hub:read mcp');
    const tokens = { none: null, bad: u(crypto.randomBytes(32)), short: 'abcdefghijklmnopqrst', root: t.root, mcp: t.mcp };
    for (const c of fx('mcp.json').cases) {
      const tok = tokens[c.token];
      const headers = { authorization: tok === null ? undefined : c.twice ? [`Bearer ${tok}`, `Bearer ${tok}`] : `${c.scheme ?? 'Bearer'} ${tok}` };
      const route = `/mcp${(c.query ?? '').replace('$mcp_token', t.mcp)}`;
      const body = c.method === 'GET' ? undefined : c.raw ?? (c.pad ? JSON.stringify({ ...c.body, pad: 'x'.repeat(c.pad) }) : JSON.stringify(c.body));
      const r = await gw.call(c.method ?? 'POST', route, { headers, body, cookie: c.cookie ?? '' });
      assert.equal(r.status, c.expect.status, `${c.name}: ${r.body}`);
      for (const want of c.expect.authenticate ?? []) assert.ok((authOf(r) ?? '').includes(want.replace('$origin', gw.publicUrl)), `${c.name}: WWW-Authenticate holds ${want}: ${authOf(r)}`);
      for (const not of c.expect.authenticate_not ?? []) assert.ok(!(authOf(r) ?? '').includes(not), `${c.name}: no ${not}`);
      if (c.expect.empty) assert.equal(r.body, '', `${c.name}: no body`);
      const deep = (got, want, at) => { for (const [k, v] of Object.entries(want)) { if (v && typeof v === 'object') deep(got?.[k], v, `${at}.${k}`); else assert.deepEqual(got?.[k], v, `${c.name}: ${at}.${k}`); } };
      if (c.expect.json) deep(r.json, c.expect.json, 'json');
      if (c.expect.serverName) assert.equal(r.json.result.serverInfo.name, c.expect.serverName, `${c.name}: serverInfo.name`);
    }
    // a cookie alone is no token: the same 401
    const r = await gw.call('POST', '/mcp', { cookie: gw.people['p-owner'].cookie, body: BODY['/mcp'] });
    assert.equal(r.status, 401);
    assert.equal(authOf(r), `Bearer resource_metadata="${gw.publicUrl}/.well-known/oauth-protected-resource/mcp", scope="mcp"`);
    // a token in the query with no header is 400, before the no-token 401 (the fake's order, §8)
    const q = await gw.call('POST', `/mcp?access_token=${t.mcp}`, { headers: {}, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }), cookie: '' });
    assert.equal(q.status, 400, 'a token in the query, no header: 400');
    assert.equal(authOf(q), undefined, 'a token in the query, no header: no challenge');
    // an Origin: absent or the box's own, never another (§3)
    const init = (o = {}) => gw.call('POST', '/mcp', { token: t.mcp, body: { jsonrpc: '2.0', id: 7, method: 'initialize', params: { protocolVersion: '2024-11-05' } }, ...o });
    assert.equal((await init({ headers: { origin: 'https://evil.example' } })).status, 403, 'another Origin: refused');
    assert.equal((await init({ headers: { origin: gw.publicUrl } })).status, 200, 'the box\'s own Origin: answered');
    // every version §13 names is answered as itself
    for (const v of ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25', '2026-07-28']) {
      const r2 = await gw.call('POST', '/mcp', { token: t.mcp, body: { jsonrpc: '2.0', id: 8, method: 'initialize', params: { protocolVersion: v } } });
      assert.equal(r2.json?.result?.protocolVersion, v, `initialize at ${v}`);
    }
    // the kit's version: 0.0.0 off an image (D5)
    assert.equal((await init()).json.result.serverInfo.version, '0.0.0', 'off an image: 0.0.0');
  } finally { await gw.close(); }
  // on an image, the image's release without its v (D5)
  const imaged = await box('mcp-image', { env: { DEVTEAM_KIT_RELEASE: 'v9.8.7' } });
  try {
    const t = await owner(imaged, 'hub:read mcp');
    const r = await imaged.call('POST', '/mcp', { token: t.mcp, body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} } });
    assert.equal(r.json?.result?.serverInfo?.version, '9.8.7', 'the image\'s release');
  } finally { await imaged.close(); }
});

// --- B4: what a dashboard is told: the person, the mark, and on a thread post the dashboard's origin --
test('B4: a grant\'s request reaches the dashboard with x-devteam-person and the mark the gateway set; a client\'s own mark is stripped', async () => {
  const gw = await box('mark');
  try {
    const t = await owner(gw, 'hub:read threads:write mcp');
    const forged = { 'x-devteam-grant': ['g-evil;owner-act=1;label=x', 'g-evil2;owner-act=1;label=y'], 'x-devteam-person': 'p-evil;name=Eve' };
    const want = `${t.id};owner-act=0;label=Alex's%20MacBook`;
    for (const [m, route] of [['GET', '/api/data'], ['GET', '/api/threads']]) {
      clear();
      const r = await send(gw, m, route, 'alpha', t.read, { headers: forged });
      assert.equal(r.status, 200, `${route}: ${r.body}`);
      const h = dash.seen[0];
      assert.equal(h.headers['x-devteam-person'], 'p-owner;name=Alex%20Rivera', `${route}: the grant's person`);
      assert.equal(h.headers['x-devteam-level'], 'full');
      const marks = h.rawHeaders.filter((x, i) => i % 2 === 0 && x.toLowerCase() === 'x-devteam-grant');
      assert.equal(marks.length, 1, `${route}: one mark, the gateway's`);
      assert.equal(h.headers['x-devteam-grant'], want, `${route}: the mark`);
      assert.deepEqual(parseGrantMark(h.rawHeaders), { id: t.id, ownerAct: false, label: 'Alex\'s MacBook' }, `${route}: the contract's reader takes it`);
      assert.equal(h.headers.origin, undefined, `${route}: no origin added`);
      assert.equal(h.headers['sec-fetch-site'], undefined, `${route}: no sec-fetch-site added`);
    }
    // owner-act=1 only with owner:act in the token; a label beyond ASCII, percent-encoded
    const label = 'Café ☕ laptop';
    const o = await owner(gw, undefined, label);
    clear();
    await send(gw, 'GET', '/api/data', 'alpha', o.root);
    assert.equal(dash.seen[0].headers['x-devteam-grant'], `${o.id};owner-act=1;label=Caf%C3%A9%20%E2%98%95%20laptop`, 'owner-act=1 for the owner\'s owner:act token');
    assert.deepEqual(parseGrantMark(dash.seen[0].rawHeaders), { id: o.id, ownerAct: true, label });
    clear();
    await send(gw, 'GET', '/api/data', 'alpha', o.read);
    assert.equal(dash.seen[0].headers['x-devteam-grant'], `${o.id};owner-act=0;label=Caf%C3%A9%20%E2%98%95%20laptop`, 'a token narrowed past owner:act carries 0');
    // a thread post too: one mark, the gateway's, and the grant's person, whatever the client sent
    for (const route of POSTS) {
      clear();
      const r = await send(gw, 'POST', route, 'alpha', t.write, { headers: forged });
      assert.equal(r.status, 200, `${route}: ${r.body}`);
      const h = dash.seen[0];
      assert.equal(h.rawHeaders.filter((x, i) => i % 2 === 0 && x.toLowerCase() === 'x-devteam-grant').length, 1, `${route}: one mark, the gateway's`);
      assert.equal(h.headers['x-devteam-grant'], want, `${route}: the mark`);
      assert.equal(h.headers['x-devteam-person'], 'p-owner;name=Alex%20Rivera', `${route}: the grant's person`);
    }
    // a session's request: a client's mark is stripped on a project's host and a preview's
    clear();
    const cookie = gw.people['p-owner'].cookie;
    assert.equal((await gw.call('GET', '/api/data', { on: 'alpha', cookie, headers: forged })).status, 200);
    assert.equal(dash.seen[0].headers['x-devteam-grant'], undefined, 'no mark on a session\'s request');
    assert.equal((await gw.call('GET', '/', { on: 'cool-tiger', cookie, headers: forged })).status, 200);
    assert.equal(dev.seen[0].headers['x-devteam-grant'], undefined, 'nor to a preview');
  } finally { await gw.close(); }
});

// --- B5: a threads:write token's thread posts go on as hub-grant@1 §8 says (kit-1238) -----------------
test('B5: thread-new and thread-say with a threads:write token reach the dashboard as its own page\'s, with the person and the mark, never signed; a token without threads:write is refused in words that say why', async () => {
  const gw = await box('posts');
  try {
    const o = await owner(gw); // every scope, owner:act included
    const sam = await signIn(gw, 'p-sam');
    const label = 'Alex\'s%20MacBook';
    const cases = [['the owner\'s owner:act token', o.root, `${o.id};owner-act=1;label=${label}`, 'p-owner;name=Alex%20Rivera'], ['the owner\'s threads:write token', o.write, `${o.id};owner-act=0;label=${label}`, 'p-owner;name=Alex%20Rivera'], ['a Full member\'s token', sam.root, `${sam.id};owner-act=0;label=${label}`, 'p-sam;name=Sam%20Lee']];
    for (const [who, tok, mark, person] of cases) {
      for (const route of POSTS) {
        // the client's Origin absent or the host's own; a client's own sec-fetch-site is replaced
        for (const headers of [{}, { origin: gw.originOf('alpha') }, { 'sec-fetch-site': 'none' }]) {
          clear();
          const r = await send(gw, 'POST', route, 'alpha', tok, { headers });
          const what = `${route} by ${who} with ${JSON.stringify(headers)}`;
          assert.equal(r.status, 200, `${what}: forwarded (${r.status} ${r.body})`);
          assert.equal(dash.seen.length, 1, `${what}: the dashboard got it`);
          const h = dash.seen[0].headers;
          assert.deepEqual(signed(h), [], `${what}: not signed as the owner's own press`);
          assert.equal(h['x-devteam-grant'], mark, `${what}: the mark`);
          assert.ok(asPage(h), `${what}: as the dashboard's own page (${h.origin} ${h['sec-fetch-site']})`);
          assert.equal(h['x-devteam-person'], person, `${what}: the person`);
          assert.equal(h['x-devteam-level'], 'full', `${what}: the level`);
          assert.equal(h.authorization, undefined, `${what}: no Authorization`);
          assert.equal(dash.seen[0].body, JSON.stringify(BODY[route]), `${what}: the body as sent`);
        }
      }
    }
    // without threads:write: refused, naming the scope, and nothing forwarded
    for (const [which, tok] of [['a hub:read token', o.read], ['an /mcp token', o.mcp]]) {
      for (const route of POSTS) {
        clear();
        const r = await send(gw, 'POST', route, 'alpha', tok);
        assert.equal(r.status, 403, `${route} with ${which}: refused (${r.status} ${r.body})`);
        assert.match(r.body, /this needs threads:write/, `${route} with ${which}: in words that say why`);
        assert.equal(authOf(r), 'Bearer error="insufficient_scope", scope="threads:write"', `${route} with ${which}: the challenge names it`);
        assert.equal(dash.seen.length, 0, `${route} with ${which}: the dashboard got nothing`);
      }
    }
    // fail closed (ruling d-20261210-233127641): a project whose dashboard doesn't say it records the mark
    clear();
    for (const route of POSTS) for (const on of ['older', 'truthy', 'stringy']) {
      const r = await send(gw, 'POST', route, on, o.write);
      assert.equal(r.status, 403, `${route} to ${on}, which doesn't say grant_mark: 1: refused (${r.status} ${r.body})`);
      assert.equal(r.body, 'this project\'s devteam can\'t record which computer posted yet: update its kit, then post again', `${route}: in words that say why`);
      assert.equal(authOf(r), undefined, `${route}: no scope's refusal, so no challenge`);
    }
    // another site's Origin, or a browser saying another site sent it: refused as before, never made same-origin
    clear();
    for (const route of POSTS) for (const headers of [{ origin: 'https://evil.example' }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }]) assert.equal((await send(gw, 'POST', route, 'alpha', o.write, { headers })).status, 403, `${route} with ${JSON.stringify(headers)}`);
    assert.equal(dash.seen.length, 0, 'nothing forwarded from another site');
  } finally { await gw.close(); }
});

// --- B6: no token passes the gateway ----------------------------------------------------------------
test('B6: Authorization is stripped from what reaches the hub and a dashboard; a preview keeps its own; a gateway token at a preview or the terminal is refused, never forwarded', async () => {
  const gw = await box('strip');
  try {
    const t = await owner(gw, 'hub:read threads:write mcp');
    const cookie = gw.people['p-owner'].cookie;
    clear();
    for (const [m, route, on] of [['GET', '/api/data', 'alpha'], ['GET', '/api/threads', 'alpha'], ['GET', '/instances.json', 'box'], ['GET', '/memory.json', 'box']]) assert.equal((await send(gw, m, route, on, t.root)).status, 200, `${route} by the token`);
    assert.equal((await gw.call('GET', '/api/data', { on: 'alpha', cookie })).status, 200, 'by the cookie');
    assert.ok(dash.seen.length === 3 && hub.seen.length >= 2, `all forwarded (${dash.seen.length}, ${hub.seen.length})`);
    for (const x of [...dash.seen, ...hub.seen]) assert.equal(x.headers.authorization, undefined, `no Authorization at ${x.url}`);
    // a preview's own Authorization reaches it, with a session
    clear();
    assert.equal((await gw.call('GET', '/', { on: 'cool-tiger', cookie, headers: { authorization: 'Basic dXNlcjpwYXNz' } })).status, 200);
    assert.equal(dev.seen[0]?.headers.authorization, 'Basic dXNlcjpwYXNz', 'the preview\'s own sign-in passes');
    assert.equal(await gw.upgrade('/ws', { on: 'cool-tiger', headers: { authorization: 'Basic dXNlcjpwYXNz', cookie } }), 101, 'the preview\'s own sign-in opens its socket');
    assert.equal(dev.seen.at(-1)?.headers.authorization, 'Basic dXNlcjpwYXNz', 'and reaches it');
    dev.seen.length = 0;
    // a gateway token, live or ended, access or refresh, in any case of the scheme: never forwarded
    const ended = await owner(gw, 'hub:read');
    assert.equal((await post(gw, '/auth/grant/revoke', [['token', ended.refresh]])).status, 200);
    clear();
    for (const v of [`Bearer ${t.root}`, `bearer ${t.mcp}`, `BEARER ${t.refresh}`, `Bearer ${ended.root}`, `Bearer ${ended.refresh}`]) {
      const r = await gw.call('GET', '/', { on: 'cool-tiger', cookie, headers: { authorization: v } });
      assert.equal(r.status, 400, `with a session, ${v.split(' ')[0]} …: refused`);
      assert.match(r.body, /never sent to a preview/);
      const term = await gw.call('GET', '/', { on: 'term', cookie, headers: { authorization: v } });
      assert.equal(term.status, 400, 'on the terminal\'s host too');
    }
    // without a session a preview's host is read as any label's: 401 for a bad or ended token, 404 for a good one
    assert.equal((await gw.call('GET', '/', { on: 'cool-tiger', token: t.root })).status, 404, 'a good token: 404, never the preview');
    assert.equal((await gw.call('GET', '/', { on: 'cool-tiger', token: ended.root })).status, 401, 'an ended one: 401');
    for (const on of ['cool-tiger', 'alpha', 'nosuchname', 'twin']) assert.equal((await gw.call('GET', '/api/data', { on, token: u(crypto.randomBytes(32)) })).status, 401, `a bad token on ${on}: 401 alike`);
    assert.equal((await gw.call('GET', '/api/data', { on: 'nosuchname', token: t.root })).status, 404, 'a good token on a name nothing lists: 404');
    // a good token on a name two projects share: the shared-name answer, as a session gets, and nothing forwarded
    clear();
    const shared = await gw.call('GET', '/api/data', { on: 'twin', token: t.root });
    const bySession = await gw.call('GET', '/api/data', { on: 'twin', cookie: gw.people['p-owner'].cookie });
    assert.equal(shared.status, 503, `a good token on a shared name: the shared-name answer (${shared.status} ${shared.body})`);
    assert.deepEqual([shared.status, shared.body], [bySession.status, bySession.body], 'the same as a session gets');
    assert.equal(dash.seen.length, 0, 'neither twin got it');
    assert.equal(dev.seen.length, 0, 'the preview got none of them');
    // a gateway token in any other form (kit-73 final-1b F1): every word of each Authorization value is
    // looked up, and every access_token in the query; refused on a preview's host with a session, the
    // terminal's, their sockets, and (the query) every host, and forwarded nowhere
    const hide = (v) => v.split(t.root).join('<token>');
    const forms = [t.root, `Basic ${t.root}`, `Token ${t.root}`, `Bearer ${t.root} x`, `Bearer ${t.root},`, `Bearer x, Bearer ${t.root}`, `Digest token="${t.root}"`];
    clear();
    for (const v of forms) {
      for (const on of ['cool-tiger', 'term']) {
        const r = await gw.call('GET', '/', { on, cookie, headers: { authorization: v } });
        assert.equal(r.status, 400, `${on}, Authorization ${hide(v)}: refused (${r.status} ${r.body.slice(0, 80)})`);
        assert.equal(await gw.upgrade('/ws', { on, headers: { authorization: v, cookie } }), 400, `${on}'s socket, Authorization ${hide(v)}: refused`);
      }
    }
    for (const q of [`?access_token=${t.root}`, `?x=1&access_token=${ended.refresh}`, `?access_token=a&access_token=${t.mcp}`, `?x=1#&access_token=${t.root}`]) {
      const what = q.replace(/[\w-]{43}/g, '<token>');
      for (const on of ['cool-tiger', 'term', 'alpha', 'box']) assert.equal((await gw.call('GET', `/${q}`, { on, cookie })).status, 400, `${on}, ${what}: refused`);
      assert.equal((await gw.call('GET', `/api/data${q}`, { on: 'alpha', cookie })).status, 400, `alpha's /api/data, ${what}: refused`);
      for (const on of ['cool-tiger', 'term']) assert.equal(await gw.upgrade(`/ws${q}`, { on, headers: { cookie } }), 400, `${on}'s socket, ${what}: refused`);
      assert.equal(await gw.upgrade(`/presence${q}`, { on: 'alpha', headers: { cookie } }), 400, `alpha's presence socket, ${what}: refused`);
    }
    assert.equal(dev.seen.length + dash.seen.length, 0, `no other form reached the preview or the dashboard (${[...dev.seen, ...dash.seen].map((x) => x.url).join(' ')})`);
    // a preview's own query and Bearer, not this gateway's, still reach it
    const theirs = u(crypto.randomBytes(32));
    assert.equal((await gw.call('GET', `/?access_token=${theirs}`, { on: 'cool-tiger', cookie, headers: { authorization: `Bearer ${theirs}` } })).status, 200, 'a preview\'s own token');
    assert.deepEqual([dev.seen[0]?.url, dev.seen[0]?.headers.authorization], [`/?access_token=${theirs}`, `Bearer ${theirs}`], 'reaches the preview as sent');
  } finally { await gw.close(); }
});

// --- B7: revoked, refused at the next request; no socket takes a token --------------------------------
test('B7: a revoked grant\'s access token is refused at its next request; no WebSocket takes a token', async () => {
  const gw = await box('revoke');
  try {
    const t = await owner(gw, 'hub:read threads:write mcp');
    clear();
    assert.equal((await send(gw, 'GET', '/api/data', 'alpha', t.root)).status, 200, 'live');
    assert.equal((await post(gw, '/auth/grant/revoke', [['token', t.refresh]])).status, 200, 'revoked (RFC 7009)');
    const r = await send(gw, 'GET', '/api/data', 'alpha', t.root);
    assert.equal(r.status, 401, 'refused at the next request');
    assert.equal(authOf(r), 'Bearer error="invalid_token"');
    assert.equal((await send(gw, 'POST', '/mcp', 'box', t.mcp)).status, 401, 'its /mcp token too');
    assert.equal(dash.seen.length, 1, 'only the request before the revoke went on');
    // sockets: Authorization on the box's host or a project's is 400; a gateway token anywhere is 400
    const live = await owner(gw, 'hub:read threads:write mcp');
    const cookie = gw.people['p-owner'].cookie;
    assert.equal(await gw.upgrade('/presence', { on: 'alpha', headers: { authorization: `Bearer ${live.root}` } }), 400, 'a project\'s presence socket with a token');
    assert.equal(await gw.upgrade('/presence', { on: 'box', headers: { authorization: `Bearer ${live.root}`, cookie } }), 400, 'the box\'s, with a cookie too');
    assert.equal(await gw.upgrade('/canvas', { on: 'alpha', headers: { authorization: 'Basic dXNlcjpwYXNz', cookie } }), 400, 'any Authorization on a project\'s host');
    assert.equal(await gw.upgrade('/ws', { on: 'cool-tiger', headers: { authorization: `Bearer ${live.root}`, cookie } }), 400, 'a gateway token to a preview\'s socket');
    assert.equal(await gw.upgrade('/ws', { on: 'term', headers: { authorization: `Bearer ${live.root}`, cookie } }), 400, 'or the terminal\'s');
    assert.equal(await gw.upgrade('/presence', { on: 'box', headers: { authorization: 'Basic dXNlcjpwYXNz', cookie } }), 400, 'any Authorization on the box\'s socket, with a session');
    // an unreadable state.json in the gate: 503 in words, on a request and a socket, never a stack (spec Refusals)
    fs.writeFileSync(gw.file, '{not json');
    clear();
    for (const [route, on] of [['/api/data', 'alpha'], ['/box.json', 'box']]) {
      const r = await gw.call('GET', route, { on, token: live.root });
      assert.equal(r.status, 503, `${route} with state.json unreadable: 503 (${r.status} ${r.body.slice(0, 200)})`);
      assert.doesNotMatch(r.body, /at .*\.mjs/, 'no stack');
    }
    assert.equal(await gw.upgrade('/presence', { on: 'alpha', headers: { authorization: `Bearer ${live.root}` } }), 503, 'a socket with state.json unreadable: 503');
    assert.equal(dash.seen.length, 0, 'nothing forwarded');
  } finally { await gw.close(); }
});

// --- B8, B9: no signed press with a token; the signatures' domains as they are -------------------------
test('B8: with a token and no cookie the signed presses and the hub\'s /operator/ routes are refused, for an owner:act grant too', async () => {
  const gw = await box('presses');
  try {
    const t = await owner(gw);
    clear();
    for (const [m, route, on] of [['POST', '/api/pane-answer', 'alpha'], ['POST', '/api/owner-setting', 'alpha'], ['POST', '/api/term/shell/open', 'alpha'], ['POST', '/api/term/supervisor/keys', 'alpha'], ['POST', '/api/term/shell/keys', 'alpha'], ['GET', '/operator/threads', 'box'], ['POST', '/operator/thread-new', 'box'], ['POST', '/operator/thread-say', 'box'], ['POST', '/operator/start', 'box'], ['POST', '/upload', 'box']]) {
      const r = await send(gw, m, route, on, t.root, { headers: { origin: gw.originOf(on) } });
      assert.equal(r.status, 403, `${m} ${route} on ${on} with an owner:act token`);
    }
    assert.equal(dash.seen.length, 0, 'the dashboard got none');
    assert.equal(hub.seen.filter((x) => !x.url.startsWith('/instances.json')).length, 0, 'the hub got none');
  } finally { await gw.close(); }
});
test('B9: no signature\'s domain string changes', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const body = Buffer.from('{"x":1}');
  const hash = crypto.createHash('sha256').update(body).digest('hex');
  const ok = (h, msg) => crypto.verify(null, Buffer.from(msg), publicKey, Buffer.from(h['x-devteam-gateway-sig'], 'base64url'));
  assert.ok(ok(G.hubSignature(pem, '/operator/thread-say', body, 5, 'n'), `devteam-operator-post-v1\n/operator/thread-say\n5\nn\n${hash}`), 'operator posts');
  assert.ok(ok(G.paneSignature(pem, 4321, body, 5, 'n'), `devteam-pane-answer-v1\n4321\n5\nn\n${hash}`), 'pane answers');
  assert.ok(ok(G.ownerSettingSignature(pem, 4321, body, 5, 'n'), `devteam-owner-setting-v1\n4321\n5\nn\n${hash}`), 'owner settings');
  assert.ok(ok(G.termSignature(pem, 'devteam-term-keys-v1', 4321, 'shell', body, 5, 'n'), `devteam-term-keys-v1\n4321\nshell\n5\nn\n${hash}`), 'terminal keys');
  const src = gatewaySource();
  for (const d of ['devteam-term-keys-v1', 'devteam-term-open-v1']) assert.ok(src.includes(`'${d}'`), `${d} as the terminal's posts sign`);
});

// --- B10, B11: the MCP server's metadata; the person read at each request ----------------------------
test('B10: /.well-known/oauth-protected-resource/mcp is prm-mcp.json for this box, public', async () => {
  const gw = await box('prm');
  try {
    const want = JSON.parse(JSON.stringify(fx('prm-mcp.json')).split('https://box.example.dev').join(gw.publicUrl));
    for (const o of [{}, { token: u(crypto.randomBytes(32)) }, { cookie: gw.people['p-vee'].cookie }]) {
      const r = await gw.call('GET', '/.well-known/oauth-protected-resource/mcp', o);
      assert.equal(r.status, 200, r.body);
      assert.match(r.headers['content-type'], /^application\/json/);
      assert.deepEqual(r.json, want, 'prm-mcp.json, field for field');
    }
    const p = await gw.call('POST', '/.well-known/oauth-protected-resource/mcp', { body: {} });
    assert.equal(p.status, 405);
    assert.equal(p.headers.allow, 'GET', 'a 405 names what is allowed (RFC 9110 §15.5.6)');
  } finally { await gw.close(); }
});
test('B11: the role is read at each request: a person now View is refused on thread posts; owner-act is 0 once the person is no longer the owner', async () => {
  const gw = await box('standing');
  try {
    const sam = await signIn(gw, 'p-sam');
    clear();
    assert.equal((await send(gw, 'POST', '/upload', 'alpha', sam.root)).status, 200, 'Sam at Full uploads');
    let s = gw.state();
    gw.write({ ...s, people: s.people.map((p) => (p.id === 'p-sam' ? { ...p, level: 'view' } : p)) });
    const u = await send(gw, 'POST', '/upload', 'alpha', sam.root);
    assert.equal(u.status, 403, 'moved to View: refused at the next upload');
    assert.equal(authOf(u), 'Bearer error="insufficient_scope", scope="threads:write"');
    const r = await send(gw, 'POST', '/api/thread-say', 'alpha', sam.root);
    assert.equal(r.status, 403, 'and on a thread post, for its scope');
    assert.equal(authOf(r), 'Bearer error="insufficient_scope", scope="threads:write"', 'the post: refused as View');
    assert.equal((await send(gw, 'GET', '/api/data', 'alpha', sam.root)).status, 200, 'still reads');
    assert.equal(dash.seen.at(-1).headers['x-devteam-level'], 'view', 'at its level now');
    assert.equal(dash.seen.filter((x) => x.method === 'POST').length, 0, 'no post reached the dashboard');
    // the owner hands the box to Sam (moved back to Full): the old owner's owner:act token marks 0
    s = gw.state();
    gw.write({ ...s, people: s.people.map((p) => (p.id === 'p-sam' ? { ...p, level: 'full' } : p)) });
    const o = await owner(gw);
    clear();
    await send(gw, 'GET', '/api/data', 'alpha', o.root);
    assert.equal(dash.seen[0].headers['x-devteam-grant'], `${o.id};owner-act=1;label=Alex's%20MacBook`, 'the owner\'s mark');
    const row = gw.state().people.find((p) => p.id === 'p-sam');
    const tr = await gw.raw('POST', '/auth/people/transfer', { cookie: gw.people['p-owner'].cookie, body: { id: 'p-sam', rev: row.rev } });
    assert.equal(tr.status, 200, tr.body);
    clear();
    assert.equal((await send(gw, 'GET', '/api/data', 'alpha', o.root)).status, 200, 'the same token, after the transfer');
    assert.equal(dash.seen[0].headers['x-devteam-grant'], `${o.id};owner-act=0;label=Alex's%20MacBook`, 'owner-act 0 once no longer the owner');
  } finally { await gw.close(); }
});

// --- B12: routes match by exact method and raw path -------------------------------------------------
test('B12: with a threads:write token, a path that could reach another route is refused and the dashboard gets none', async () => {
  const gw = await box('paths');
  try {
    const t = await owner(gw, 'hub:read threads:write mcp');
    clear();
    const listed = ['/api/thread-say/../answer', '/api/%2e%2e/answer', '/api/%2E%2E/answer', '/api/thread-say%2F..%2Fanswer', '/api/thread-say%2f..%2fanswer', '//api/thread-say'];
    const more = fx('paths.json').cases.filter((c) => !c.ok).map((c) => c.path);
    for (const p of [...new Set([...listed, ...more])]) {
      const r = await gw.call('POST', p, { on: 'alpha', token: t.root, body: { id: 't-1', text: 'x' } });
      assert.equal(r.status, 400, `${p}: ${r.status} ${r.body}`);
    }
    const r = await gw.call('POST', '/api/answer', { on: 'alpha', token: t.root, body: { id: 'q-1', answer: 'yes' } });
    assert.equal(r.status, 403, '/api/answer: no scope opens it');
    assert.equal(dash.seen.length, 0, 'the dashboard received none of them');
  } finally { await gw.close(); }
});

// --- B13: the gateway's own /upload on a project's host ------------------------------------------------
test('B13: a threads:write token\'s upload to a project\'s /upload passes its Origin rule and is stored; the token on any other route with an Origin rule is refused', async () => {
  const gw = await box('upload');
  try {
    const t = await owner(gw, 'hub:read threads:write mcp');
    for (const origin of [undefined, gw.originOf('alpha')]) {
      const r = await gw.call('POST', '/upload?name=note.txt', { on: 'alpha', token: t.root, body: 'a note', type: 'text/plain', headers: { origin } });
      assert.equal(r.status, 200, `Origin ${origin ?? 'absent'}: ${r.body}`);
      assert.equal(cliRead(fs.readFileSync, fs, r.json.path, 'utf8'), 'a note', 'stored');
      assert.ok(r.json.path.startsWith(gw.uploadsDir), 'in the box\'s dropped files');
    }
    assert.equal((await gw.call('POST', '/upload?name=x.txt', { on: 'alpha', token: t.root, body: 'x', headers: { origin: 'https://evil.example' } })).status, 403, 'another Origin');
    assert.equal((await gw.call('POST', '/upload?name=x.txt', { on: 'alpha', token: t.read, body: 'x' })).status, 403, 'a token without threads:write');
    const before = fs.readdirSync(gw.uploadsDir).length;
    clear();
    for (const [route, on] of [['/upload?name=y.txt', 'box'], ['/push/subscribe', 'box'], ['/public/publish', 'box'], ['/public/unpublish', 'box'], ['/auth/logout', 'box'], ['/operator/thread-say', 'box'], ['/api/answer', 'alpha'], ['/api/thread-resolve', 'alpha']]) {
      for (const origin of [undefined, gw.originOf(on)]) {
        const r = await gw.call('POST', route, { on, token: t.root, body: {}, headers: { origin } });
        assert.equal(r.status, 403, `${route} on ${on}, Origin ${origin ?? 'absent'}`);
      }
    }
    assert.equal(fs.readdirSync(gw.uploadsDir).length, before, 'nothing more stored');
    assert.equal(dash.seen.length, 0, 'nothing forwarded');
  } finally { await gw.close(); }
});

// --- B15: `Bearer`, exactly one space, one token (§8; kit-73 final-1 F1) --------------------------------
test('B15: Bearer followed by two spaces, a tab, or a trailing word is 400 and nothing is forwarded; one space goes on', async () => {
  const gw = await box('one-space');
  try {
    const t = await owner(gw, 'hub:read threads:write mcp');
    clear();
    for (const v of [`Bearer  ${t.root}`, `Bearer ${t.root} x`, `Bearer\t${t.root}`]) {
      for (const [m, route, on] of [['GET', '/api/data', 'alpha'], ['POST', '/api/thread-say', 'alpha'], ['GET', '/box.json', 'box']]) {
        const r = await send(gw, m, route, on, null, { headers: { authorization: v } });
        const what = `${m} ${route}, ${JSON.stringify(v.split(t.root).join('<token>'))}`;
        assert.equal(r.status, 400, `${what}: refused (${r.status} ${r.body})`);
        assert.equal(r.body, 'Authorization: Bearer <token>', `${what}: in words that say the form`);
      }
    }
    assert.equal(dash.seen.length, 0, 'the dashboard got none');
    assert.equal(hub.seen.filter((x) => !x.url.startsWith('/instances.json')).length, 0, 'nor the hub');
    assert.equal((await send(gw, 'POST', '/api/thread-say', 'alpha', t.root)).status, 200, 'one space: forwarded');
  } finally { await gw.close(); }
});

// --- B16: end to end, a real dashboard writes the computer's post marked, never as the owner's ruling --
test('B16: a grant\'s thread-new and thread-say through the gateway are written by a real dashboard with via, via_label and owner_act false, unsigned, and answer --from-turn refuses the turn', { timeout: 240000 }, async (t) => {
  const F = threadsFixture('bearer-e2e');
  const BETA = HUB + 5; // in the gateway's instance block (DEVTEAM_PORT_BASE .. +24)
  const d = startDashboard(F.old, F.env({}), ['--port', String(BETA)]);
  t.after(async () => { hubList.rows = ROWS(); await d.stop(); F.done(); });
  await until(() => /dashboard on http/.test(d.out()) || d.p.exitCode !== null, 'the dashboard');
  assert.match(d.out(), /dashboard on http/, `the dashboard on ${BETA}: ${d.out().slice(-800)}`);
  // the row as the hub makes it: the dashboard's own hello, and its port (devteam.mjs probeAll)
  const hello = await new Promise((ok, no) => http.get({ host: '127.0.0.1', port: BETA, path: '/api/hello', headers: { host: `127.0.0.1:${BETA}` } }, (res) => { let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => { try { ok(JSON.parse(b)); } catch (e) { no(e); } }); }).on('error', no));
  assert.equal(hello.grant_mark, 1, 'the dashboard says it records the mark');
  const { grant_mark: _, ...unsaid } = hello;
  const lines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  // the same dashboard listed without grant_mark: refused at the gateway, and nothing written
  hubList.rows = [...ROWS(), { ...unsaid, name: 'beta', port: BETA }];
  const before = lines().length;
  const held = await box('e2e-unsaid');
  try {
    const no = await send(held, 'POST', '/api/thread-new', 'beta', (await owner(held)).write, { body: { title: 'Not yet', text: 'held' } });
    assert.equal(no.status, 403, `a dashboard not saying grant_mark: refused (${no.status} ${no.body})`);
    assert.equal(lines().length, before, 'nothing written');
  } finally { await held.close(); }
  hubList.rows = [...ROWS(), { ...hello, name: 'beta', port: BETA }];
  const gw = await box('e2e');
  try {
    const o = await owner(gw); // o.write: threads:write alone, so owner-act=0; o.root holds owner:act
    const marked = (l, ownerAct) => assert.deepEqual([l.by, l.via, l.via_label, l.owner_act, l.proof ?? null], ['owner', `grant:${o.id}`, 'Alex\'s MacBook', ownerAct, null], `${l.type} ${l.id}: the computer's mark`);
    const post = async (route, tok, body) => { const r = await send(gw, 'POST', route, 'beta', tok, { body }); assert.equal(r.status, 200, `${route}: ${r.body}`); return r.json.out.split('\n')[0].trim(); };
    // thread-new: the thread and its first turn carry the mark
    const T = await post('/api/thread-new', o.write, { title: 'From the laptop', text: 'Look at the pricing page' });
    assert.match(T, /^t-/, 'a thread id');
    marked(lines().find((l) => l.type === 'thread' && l.id === T && l.op === 'new'), false);
    marked(lines().find((l) => l.type === 'turn' && l.thread === T && l.op === 'new'), false);
    // thread-say on a thread about a question: the turn is marked, and answer --from-turn refuses it
    const q = F.sup(['ask', '--question', 'Ship the pricing page this week?', '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'No' }]), '--recommendation', 'Yes', '--stake', '1', '--urgency', '1']).match(/q-\d{8}-\d{9}-[a-z0-9-]+/)[0];
    const Tq = F.owner(['thread', 'new', 'Tell me more about this', '--subject', JSON.stringify({ kind: 'item', ref: `question:${q}` })]).split('\n')[0].trim();
    const ua = await post('/api/thread-say', o.write, { id: Tq, text: 'Yes, ship it' });
    const turn = lines().find((l) => l.type === 'turn' && l.id === ua);
    assert.ok(turn, `the turn ${ua} is written`);
    marked(turn, false);
    assert.match(F.fails(['answer', q, 'Yes', '--from-turn', ua], F.SUP), /a post from a computer is not the owner's ruling/, 'never taken as the owner\'s ruling');
    assert.equal(JSON.parse(F.owner(['questions', '--id', q, '--json']))[0].status, 'open', 'nothing recorded');
    // the owner's owner:act token: the mark says so, owner_act true
    const ub = await post('/api/thread-say', o.root, { id: T, text: 'Ship it' });
    marked(lines().find((l) => l.type === 'turn' && l.id === ub), true);
  } finally { await gw.close(); }
});
