// The gateway's bearer routes (kit-73, hub-grant@1 §7, §8, §11, §13): a computer's token opens exactly
// §7's routes, by exact method and raw path, on its audience's host, as its person is at that
// request; what it forwards carries the grant mark and no Authorization; /mcp answers before the MCP
// goal. An in-process gateway is claimed by a software passkey and signed into through the real
// consent page and token endpoint (test/gateway-grant.test.mjs's helpers), with two more people seeded
// (Sam, Full; Vee, View). A fake hub on the hub's port lists a project `alpha` (a recording stand-in
// dashboard), a name `twin` two projects share, and a preview `cool-tiger` (a recording stand-in dev
// server); B5 runs a real dashboard behind it. Run: node --test test/gateway-bearer.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PORTS, freePort } from './lib/kit.mjs';
import { parseGrantMark } from './lib/hub-grant-fake.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FX = path.join(repo, 'test', 'fixtures', 'hub-grant');
const fx = (f) => JSON.parse(fs.readFileSync(path.join(FX, f), 'utf8'));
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
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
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
const recorder = (answer = (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); }) => {
  const seen = [];
  const srv = http.createServer((req, res) => { const parts = []; req.on('data', (c) => parts.push(c)); req.on('end', () => { seen.push({ method: req.method, url: req.url, headers: req.headers, rawHeaders: req.rawHeaders, body: Buffer.concat(parts).toString('utf8') }); answer(req, res); }); });
  // a socket: recorded, answered 101, closed
  srv.on('upgrade', (req, sock) => { seen.push({ upgrade: true, url: req.url, headers: req.headers }); sock.end('HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\n\r\n'); });
  return { srv, seen };
};
const ROWS = () => [
  { devteam: 1, name: 'alpha', root: '/srv/alpha', port: P1, previews: [{ name: 'cool-tiger', port: DEV, label: 'web' }] },
  { devteam: 1, name: 'twin', root: '/srv/twin-a', port: HUB + 2 },
  { devteam: 1, name: 'twin', root: '/srv/twin-b', port: HUB + 3 },
];
const hubList = { rows: ROWS() };
const hub = recorder((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(req.url.startsWith('/instances.json') ? { hub: 1, instances: hubList.rows } : { ok: true })); });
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
  const state = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const write = (s) => { const t = `${file}.test.tmp`; fs.writeFileSync(t, JSON.stringify(s, null, 2), { mode: 0o600 }); fs.renameSync(t, file); };
  const hostOf = (on) => (on === 'box' ? host : on === 'term' ? `term.${host}` : `${on}.${host}`);
  const originOf = (on) => `http://${hostOf(on)}`;
  // on: 'box', 'term' or a label; token: a Bearer value; headers: given ones win, undefined drops one;
  // an array value is sent as that many headers
  const call = (method, target, { on = 'box', token, cookie = '', headers = {}, body, type = 'application/json' } = {}) => new Promise((resolve, reject) => {
    const h = { host: hostOf(on), ...(body !== undefined ? { 'content-type': type } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(cookie ? { cookie } : {}), ...headers };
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
    const lines = [`GET ${route} HTTP/1.1`, `host: ${hostOf(on)}`, 'upgrade: websocket', 'connection: Upgrade', 'sec-websocket-version: 13', `sec-websocket-key: ${u(crypto.randomBytes(16))}`, `origin: ${originOf(on)}`];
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
// Ruling d-20261204-010038885: the two thread posts are held for every token until kit-74.
const HELD = ['/api/thread-new', '/api/thread-say'];
const HELD_WORDS = /can't post to a thread yet: that opens once each dashboard records which computer posted/;
const BODY = { '/api/thread-new': { title: 'From my laptop', text: 'hello from my laptop' }, '/api/thread-say': { id: 't-20261204-000000000-owner', text: 'more' }, '/mcp': { jsonrpc: '2.0', id: 1, method: 'ping' } };
const send = (gw, method, route, on, token, o = {}) => gw.call(method, route.split('?')[0] === '/upload' ? `${route}?name=note.txt` : route, { on, token, ...(method === 'POST' ? { body: route.split('?')[0] === '/upload' ? 'a note' : BODY[route] ?? {} } : {}), ...o });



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





// --- B8, B9: no signed press with a token; the signatures' domains as they are -------------------------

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


