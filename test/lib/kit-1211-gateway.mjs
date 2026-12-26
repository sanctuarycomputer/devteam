// The shared setup of the gateway test files: the port range and env, the gateway, the authenticator and the helpers.
import { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { ecKeys, ed25519Keys } from './jwk.mjs';
import { PORTS } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const kit = path.resolve(here, '..', '..', 'docs', 'devteam');
// The gateway reads the hub's port and the instance block once, at import, so the whole file shares one
// range: the hub's port and the 25 after it. They are +50 to +75 of the block of 100 this process holds by
// a lock (ports.mjs), so no other test file that runs beside it can be given them, and +0 to +25 stay
// lib/kit.mjs's own. Set after its import, so these win.
export const bindable = (port) => new Promise((ok) => { const v = net.createServer(); v.once('error', () => ok(false)); v.listen(port, '127.0.0.1', () => v.close(() => ok(true))); });
export const HUB = PORTS + 50;
export const P = HUB + 1;
// Two temp dirs keep two sets of locks, and any program can hold a port: a port of the range that is
// taken is said by name, at import or at the listen that lost it.
const taken = (port) => new Error(`${path.basename(process.argv[1] ?? 'a gateway test')}: port ${port} (${port === HUB ? "the hub's" : `P + ${port - P}`}) of its range ${HUB}..${HUB + 25} is taken: by a test run with another temp dir, another program, or a test of this file that failed before it`);
for (let p = HUB; p <= HUB + 25; p++) if (!(await bindable(p))) throw taken(p);
// server, listening on a port of the range; a port that is taken rejects, so the test fails there and then.
export const listenOn = (server, port) => new Promise((ok, no) => {
  const lost = (e) => { portLost = true; no(e.code === 'EADDRINUSE' ? taken(port) : e); };
  server.once('error', lost);
  server.listen(port, '127.0.0.1', () => { server.off('error', lost); ok(server); });
});
// A test that loses a port before its try leaves up what it had started, and a file with a server up never
// ends: 5 s after its last test, such a file exits, red.
let portLost = false;
after(() => { if (portLost) setTimeout(() => process.exit(1), 5000).unref(); });
// The same for a port an earlier test may still be letting go of: tried for up to 30 s.
export async function listenSoon(server, port) {
  for (let i = 0; ; i++) {
    try { return await listenOn(server, port); } catch (e) { if (i >= 300) throw e; await new Promise((r) => setTimeout(r, 100)); }
  }
}
process.env.DEVTEAM_HUB_PORT = String(HUB);
process.env.DEVTEAM_PORT_BASE = String(P);
process.env.DEVTEAM_HUB_RETRY_MS = '500';
delete process.env.DEVTEAM_CLAIM_TOKEN;
const G = await import('../../cloud/gateway.mjs');
export const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-gw-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

// --- a software authenticator ------------------------------------------------------------------
export function cbor(v) {
  const head = (mt, n) => (n < 24 ? Buffer.from([(mt << 5) | n]) : n < 256 ? Buffer.from([(mt << 5) | 24, n]) : n < 65536 ? Buffer.from([(mt << 5) | 25, n >> 8, n & 255]) : (() => { const b = Buffer.alloc(5); b[0] = (mt << 5) | 26; b.writeUInt32BE(n, 1); return b; })());
  if (v === false || v === true || v === null) return Buffer.from([v === false ? 0xf4 : v === true ? 0xf5 : 0xf6]);
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (Array.isArray(v)) return Buffer.concat([head(4, v.length), ...v.map(cbor)]);
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  throw new Error(`cbor: ${typeof v}`);
}
export const sha = (b) => crypto.createHash('sha256').update(b).digest();
export const u = (b) => Buffer.from(b).toString('base64url');
export function authenticator(kind = 'es256') {
  const { publicKey, privateKey, jwk } = kind === 'ed25519' ? ed25519Keys() : ecKeys();
  const cose = kind === 'ed25519' ? new Map([[1, 1], [3, -8], [-1, 6], [-2, Buffer.from(jwk.x, 'base64url')]]) : new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]);
  const id = crypto.randomBytes(16);
  let count = 0;
  return {
    id,
    create(opts, origin, { flags = 0x45, rpId = opts.rp.id } = {}) {
      this.userHandle = opts.user.id;
      const cd = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: opts.challenge, origin }));
      const len = Buffer.alloc(2); len.writeUInt16BE(id.length);
      const ad = Buffer.concat([sha(rpId), Buffer.from([flags]), Buffer.alloc(4), Buffer.alloc(16), len, id, cbor(cose)]);
      return { rawId: u(id), clientDataJSON: u(cd), attestationObject: u(cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]]))) };
    },
    get(opts, origin, { flags = 0x05, counter = 0, type = 'webauthn.get', key = privateKey, userHandle } = {}) {
      const cd = Buffer.from(JSON.stringify({ type, challenge: opts.challenge, origin }));
      const c = Buffer.alloc(4); c.writeUInt32BE(counter ?? ++count);
      const ad = Buffer.concat([sha(opts.rpId), Buffer.from([flags]), c]);
      const sig = crypto.sign(kind === 'ed25519' ? null : 'sha256', Buffer.concat([ad, sha(cd)]), key);
      return { rawId: u(id), clientDataJSON: u(cd), authenticatorData: u(ad), signature: u(sig), userHandle: userHandle ?? this.userHandle ?? null };
    },
  };
}

// --- a gateway on a localhost URL, and requests with the headers a browser would send ----------
// A port freePort gave is closed again, so the OS may give it once more: a dev port that was the
// gateway's terminal port too lost its preview's row (kit-2019). So no port is given twice in one file.
const given = new Set();
const osPort = () => new Promise((resolve, reject) => { const v = net.createServer(); v.on('error', reject); v.listen(0, '127.0.0.1', () => { const { port } = v.address(); v.close(() => resolve(port)); }); });
export async function freePort() {
  let port = await osPort();
  while (given.has(port)) port = await osPort();
  given.add(port);
  return port;
}
// The box's ENV reaches every process on it, these tests included: a gateway or child that reads
// the image's variables gets them only where a test means it to.
const BOX_VARS = ['DEVTEAM_IMAGE_HUB', 'DEVTEAM_KIT_RELEASE', 'DEVTEAM_BOX_TOOLS'];
export const cleared = (extra = {}) => { const e = { ...process.env }; for (const k of BOX_VARS) delete e[k]; return Object.assign(e, extra); };
// A port freePort found is anyone's until the gateway binds it (another file's listen(0), a
// connection's own end): a gateway that lost it (EADDRINUSE) is made again, afresh, on another.
export async function gateway(name, extra = {}) {
  for (let i = 0; ; i++) {
    try { return await gatewayOn(await freePort(), name, extra); } catch (e) {
      if (e.code !== 'EADDRINUSE' || i >= 4) throw e;
      for (const d of [name, `${name}-uploads`]) fs.rmSync(path.join(tmp, d), { recursive: true, force: true });
    }
  }
}
async function gatewayOn(port, name, extra) {
  const publicUrl = `http://box.localhost:${port}`;
  const inst = (p) => `http://${p}.box.localhost:${port}`;
  const auth = publicUrl;
  const term = `http://term.box.localhost:${port}`;
  const site = `http://public.box.localhost:${port}`;
  const ttydPage = path.join(tmp, `${name}-ttyd.html`);
  fs.writeFileSync(ttydPage, 'the gateway\'s copy of ttyd');
  const logs = [];
  const dir = path.join(tmp, name);
  const ttydPort = await freePort();
  const uploadsDir = path.join(tmp, `${name}-uploads`);
  fs.mkdirSync(uploadsDir, { recursive: true, mode: 0o750 });
  const g = G.createGateway({ publicUrl, dir, ttydPort, ttydPage, uploadsDir, log: (m) => logs.push(m), ...extra });
  await new Promise((resolve, reject) => { g.server.once('error', reject); g.server.listen(port, '127.0.0.1', () => { g.server.off('error', reject); resolve(); }); });
  const token = /claim#([A-Za-z0-9_-]+)/.exec(logs.join('\n'))?.[1];
  let jar = '';
  let flowJar = ''; // the flow cookie of a passkey ceremony, sent to the box's own name beside the session
  // on: an instance's port, for its subdomain; else the box's own name. flow: '' sends and stores no flow cookie
  // signal: ends the request, which then rejects
  const req = (method, route, { body, headers = {}, cookie = jar, flow, signal, on = route.startsWith('/auth/') ? 'auth' : undefined } = {}) => new Promise((resolve, reject) => {
    const self = on === 'auth' ? auth : on === 'term' ? term : on === 'public' ? site : on ? inst(on) : publicUrl;
    const sent = [cookie, self === publicUrl ? (flow ?? flowJar) : ''].filter(Boolean).join('; ');
    const h = { host: new URL(self).host, ...(method !== 'GET' ? { origin: self, 'content-type': 'application/json' } : {}), ...(sent ? { cookie: sent } : {}), ...headers };
    for (const k of Object.keys(h)) if (h[k] === undefined) delete h[k];
    const r = http.request({ host: '127.0.0.1', port, method, path: route, headers: h, signal }, (res) => {
      let b = '';
      res.on('error', reject);
      res.on('data', (c) => { b += c; });
      res.on('end', () => {
        const sc = res.headers['set-cookie']?.find((c) => c.startsWith('devteam_session='));
        if (sc) jar = sc.split(';')[0];
        if (flow !== '') for (const c of res.headers['set-cookie'] ?? []) { const m = /^(?:__Host-)?devteam_flow=([^;]*)/.exec(c); if (m) flowJar = /;\s*Max-Age=0\b/i.test(c) ? '' : c.split(';')[0]; }
        let j = null;
        try { j = JSON.parse(b); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, body: b, json: j });
      });
    });
    r.on('error', reject);
    r.end(body === undefined ? undefined : JSON.stringify(body));
  });
  const claim = async (a, extraBody = {}) => {
    const o = await req('POST', '/auth/claim/options', { on: 'auth', body: { token } });
    assert.equal(o.status, 200, o.body);
    return req('POST', '/auth/claim/verify', { on: 'auth', body: { token, ...a.create(o.json, auth), ...extraBody } });
  };
  const login = async (a, how) => {
    const o = await req('POST', '/auth/login/options', { on: 'auth', body: {}, cookie: '' });
    return req('POST', '/auth/login/verify', { on: 'auth', body: a.get(o.json, auth, how), cookie: '' });
  };
  return { g, port, publicUrl, inst, auth, term, site, ttydPort, logs, token, req, claim, login, jar: () => jar, setJar: (v) => { jar = v; }, dir, uploadsDir, close: () => new Promise((r) => g.server.close(r)) };
}

// Where the signed-out page of a project's host sends a browser that is at href: it runs the page's own script.
export const signedOutTo = (r, href) => {
  const code = [...r.body.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)?.[1] ?? '';
  const { origin, pathname } = new URL(href);
  let to = null;
  vm.runInNewContext(code, { location: { href, pathname, origin, replace: (x) => { to = x; } }, encodeURIComponent });
  return to;
};

export function bareProject(base, name) {
  const r = path.join(base, name);
  fs.mkdirSync(r);
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: r });
  fs.cpSync(kit, path.join(r, 'docs', 'devteam'), { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
  const i = spawnSync(process.execPath, [path.join(r, 'docs/devteam/scripts/devteam.mjs'), 'init', '--name', name], { cwd: r, encoding: 'utf8' });
  assert.equal(i.status, 0, i.stderr);
  return r;
}
export async function until(f, what) {
  for (let i = 0; i < 300; i++) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 100)); }
  assert.fail(`timed out waiting for ${what}`);
}

// A published artifact as the gateway keeps it: its blobs, and its entry in state.json.
export function seedPublic(dir, project, slug, files, { root = '/srv/x', port = P } = {}) {
  const blobs = path.join(dir, 'public', 'blobs');
  fs.mkdirSync(blobs, { recursive: true });
  const f = path.join(dir, 'state.json');
  const s = JSON.parse(cliRead(fs.readFileSync, fs, f, 'utf8'));
  const entry = {};
  for (const [rel, text] of Object.entries(files)) {
    const b = Buffer.from(text);
    const h = crypto.createHash('sha256').update(b).digest('hex');
    fs.writeFileSync(path.join(blobs, h), b);
    entry[rel] = { sha256: h, size: b.length };
  }
  const pub = s.public ?? {};
  pub[project] = { root, port, artifacts: { ...(pub[project]?.artifacts ?? {}), [slug]: { tree: 'a'.repeat(40), title: slug, at: new Date().toISOString(), files: entry } } };
  fs.writeFileSync(f, JSON.stringify({ ...s, public: pub }));
}
