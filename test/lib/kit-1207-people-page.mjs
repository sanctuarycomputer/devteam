// org-access.people-page's family (kit-1207): the code test/org-access.people-page.test.mjs,
// test/org-access.people-page.owner.test.mjs and test/org-access.people-page.owner-changes.test.mjs share, moved
// from the first unchanged: the software authenticator, the box's neighbours (started by peopleFile, which each
// file awaits at its top, as the original's top-level code started them), a claimed box (on the file's own
// gateway, which keeps HUB_PAGE, so the apps tree patches it in each file), and the hub in Chrome with the page
// helpers more than one file uses. TTYD and previewPort are exported live (export let).
import { after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { ecKeys } from './jwk.mjs';
// the suite's shared env scrub and this process's ports: the hub's is PORTS, the instances' PORTS + 1 …
import { PORTS } from './kit.mjs';
import { openChrome } from './chrome.mjs';

const HUB = PORTS;
const ECHO = PORTS + 6;

const sha = (b) => crypto.createHash('sha256').update(b).digest();
const u = (b) => Buffer.from(b).toString('base64url');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
const rid = (prefix) => prefix + Array.from(crypto.randomBytes(12), (x) => B32[x & 31]).join('');
const STALE = 'This changed since you opened it; reload';

// --- limits: no request, listen or close waits for the runner's kill; one that passes its limit says which (kit-911)
// Past the gateway's own longest wait for the hub on a read (hubDeadlineMs, 15 s), so a slow answer is the gateway's to
// give, and far past a slow correct step. A blocked main thread stops these timers too: no limit here can name one.
const LIMIT_MS = 20000;
const TAB_LIMIT_MS = 45000; // a new tab in Chrome: past the 30 s chrome.mjs gives each call in it, whose failure says what Chrome was doing
let late = null; // the first wait of this file that passed its limit
// `from`: a wait the test itself holds back; its limit starts once that resolves, or it could pass first and be named for another's hang
const within = (what, p, stop, { ms = LIMIT_MS, from = null } = {}) => new Promise((resolve, reject) => {
  let t = null; let settled = false;
  const start = () => { if (!settled) t = setTimeout(() => {
    const e = new Error(`${what}: still waiting after ${ms / 1000} s`);
    late ??= e.message;
    fs.writeSync(2, `${e.message}\n`); // now: an error after this one (a close's, in a finally) can replace it
    reject(e);
    stop();
  }, ms); };
  if (from) from.then(start); else start();
  p.then((v) => { settled = true; clearTimeout(t); resolve(v); }, (e) => { settled = true; clearTimeout(t); if (e instanceof Error) e.message = `${what}: ${e.message}`; reject(e); });
});
// a listen: its error is the test's, and it has a limit; resolves with the port
const listening = (what, srv, port) => within(`listen of ${what}`, new Promise((resolve, reject) => { srv.once('error', reject); srv.listen(port, '127.0.0.1', () => { srv.off('error', reject); resolve(srv.address().port); }); }), () => srv.unref());
// a server's open connections, upgraded ones too (closeAllConnections leaves those)
const connectionsOf = (srv) => { const all = new Set(); srv.on('connection', (c) => { all.add(c); c.once('close', () => all.delete(c)); }); return all; };
// a server's close; past its limit its connections are cut and it is unref'd, so the process can end
const closing = (what, srv, conns) => within(`close of ${what}`, new Promise((r) => { srv.closeAllConnections?.(); srv.close(() => r()); }), () => { for (const c of conns) c.destroy(); srv.unref(); });
const freePort = async () => { const v = net.createServer((c) => c.destroy()); const conns = connectionsOf(v); const port = await listening('a free port\'s probe', v, 0); await closing('a free port\'s probe', v, conns); return port; };

// --- a software authenticator, as test/org-access.methods.test.mjs's ---------------------------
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

// --- the box's neighbours: the hub on its port, an instance (echo) and ttyd, as stand-ins ---------
// One of each for the whole file, recording what reaches them. The hub lists echo, with one preview.
const seen = { hub: [], echo: [], ttyd: [] };
export let previewPort = null;
const hubSrv = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    seen.hub.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString('utf8') });
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.url.startsWith('/operator/')) return res.end(JSON.stringify(req.method === 'GET' ? { operator: { state: 'ready' }, threads: [] } : { ok: true, out: 'ot-1' }));
    res.end(JSON.stringify({ hub: 1, kit: 'v0.0.0', instances: [{ devteam: 1, name: 'echo', root: '/srv/echo', port: ECHO, previews: previewPort ? [{ name: 'cool-tiger', port: previewPort, project: 'echo', session: 'kit-1', label: 'app', at: '2026-11-20', up: true, run: false }] : [] }] }));
  });
});
const echoSrv = http.createServer((req, res) => {
  if (req.url === '/api/hello') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ devteam: 1, name: 'echo', root: '/srv/echo', port: ECHO })); }
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => { seen.echo.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString('utf8') }); res.writeHead(200, { 'content-type': 'text/plain' }); res.end('ok'); });
});
// a socket server that answers any upgrade with 101 and then echoes: ttyd, and a preview's dev server
const echoSockets = () => net.createServer((s) => {
  let buf = '';
  s.on('error', () => {});
  s.on('data', function first(c) {
    buf += c;
    if (!buf.includes('\r\n\r\n')) return;
    s.off('data', first);
    seen.ttyd.push(buf.split('\r\n\r\n')[0]);
    if (/^GET \/ HTTP/.test(buf) && !/upgrade:/i.test(buf)) { s.end('HTTP/1.1 200 OK\r\ncontent-type: text/html\r\ncontent-length: 2\r\nconnection: close\r\n\r\nok'); return; }
    s.write('HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\n\r\n');
    s.on('data', (x) => s.write(x));
  });
});
const ttydSrv = echoSockets();
const devSrv = echoSockets();
export let TTYD = null;
// the file's gateway (each file keeps its own, with HUB_PAGE), which box() starts: set by peopleFile
let gateway = null;
// at the top of each file: the stand-ins listen, as they did at the original's top, before any test
async function peopleFile(fileGateway) {
  gateway = fileGateway;
  const standIns = [['the hub stand-in', hubSrv], ['the echo stand-in', echoSrv], ['the ttyd stand-in', ttydSrv], ['the preview stand-in', devSrv]].map(([what, srv]) => [what, srv, connectionsOf(srv)]);
  await listening('the hub stand-in', hubSrv, HUB);
  await listening('the echo stand-in', echoSrv, ECHO);
  TTYD = await listening('the ttyd stand-in', ttydSrv, 0);
  previewPort = await listening('the preview stand-in', devSrv, 0);
  // the stand-ins hold the process open until the file's last test is done
  after(async () => { const bad = (await Promise.allSettled(standIns.map((x) => closing(...x)))).find((r) => r.status === 'rejected'); if (bad) throw bad.reason; });
}

// The owner claims the box through today's claim routes; their session cookie pair.
async function claim(gw) {
  const key = authenticator();
  const o = await gw.req('POST', '/auth/claim/options', { body: { token: gw.token } });
  assert.equal(o.status, 200, o.body);
  const flow = o.cookies.map((c) => c.split(';')[0]).join('; ');
  const v = await gw.req('POST', '/auth/claim/verify', { body: { token: gw.token, ...key.create(o.json, gw.publicUrl) }, cookie: flow });
  assert.equal(v.status, 200, v.body);
  return { owner: v.cookies.find((c) => c.startsWith('devteam_session=')).split(';')[0], ownerKey: key };
}
const row = (name, { role = 'member', level = 'full', methods = [], pushSubs = [], notices = [] } = {}) => ({ id: rid('p-'), name, role, level, methods, pushSubs, added_at: new Date().toISOString(), last_seen: null, notices, rev: 1 });
// a session for anyone, minted as the gateway mints one; `at` sets when they signed in
function mint(gw, person, { at = Date.now() } = {}) {
  const tok = crypto.randomBytes(32);
  const s = gw.state();
  const entry = { hash: u(sha(tok)), method: person.methods?.[0]?.id ?? null, at, expires: at + 3600e3 };
  gw.write(person.role === 'owner' ? { ...s, sessions: [...s.sessions, entry] } : { ...s, peopleSessions: [...(s.peopleSessions ?? []), { ...entry, person: person.id }] });
  return `devteam_session=${u(tok)}`;
}
function seedInvite(gw, personId, { expires = Date.now() + 864e5 } = {}) {
  const token = u(crypto.randomBytes(32));
  const s = gw.state();
  gw.write({ ...s, invites: [...(s.invites ?? []), { hash: u(sha(token)), person: personId, expires }] });
  return token;
}
const pushSub = (n) => ({ endpoint: `https://web.push.apple.com/${n}`, p256dh: u(Buffer.alloc(65, 4)), auth: u(Buffer.alloc(16, 1)), at: new Date().toISOString() });
const ownerOf = (gw) => gw.state().people.find((p) => p.role === 'owner');
const rowOf = (gw, id) => gw.state().people.find((p) => p.id === id) ?? null;
const STALE_AT = () => Date.now() - 10 * 60e3;

// A claimed box: the owner (a fresh and a stale session), Sam the admin, Ana a Full member with a
// passkey and a phone, Lee invited and not yet joined; each with a fresh session but Lee.
async function box(name) {
  // after one wait has passed its limit the file has failed: the rest end at once, not a limit each, up to the runner's kill
  if (late) throw new Error(`${name}: not started, since an earlier wait passed its limit (${late})`);
  const gw = await gateway(name);
  try {
    const { owner, ownerKey } = await claim(gw);
    const anaKey = authenticator();
    const sam = row('Sam Rivera', { role: 'admin', methods: [authenticator().method()] });
    const ana = row('Ana Costa', { methods: [anaKey.method()], pushSubs: [pushSub('ana')] });
    const lee = row('Lee Park');
    const s = gw.state();
    gw.write({ ...s, people: [...s.people, sam, ana, lee] });
    const leeToken = seedInvite(gw, lee.id);
    const o = ownerOf(gw);
    return {
      gw, owner, ownerKey, ownerRow: o, ownerStale: mint(gw, o, { at: STALE_AT() }),
      sam, samC: mint(gw, sam), ana, anaKey, anaC: mint(gw, ana), lee, leeToken,
    };
  } catch (e) { await gw.close(); throw e; }
}

// --- the hub's Settings, in Chrome, on a real gateway ---------------------------------------------
async function hubAs(t, B, cookie, { width = 1280, height = 900 } = {}) {
  // Chrome's own limits (60 s to start, 30 s a call) end a wait too: the first to pass is the file's one hang
  const watched = (f) => (...a) => { const r = f(...a); r?.catch?.((e) => { if (/^chrome said nothing|no answer from Chrome/.test(e.message)) late ??= e.message.split(';')[0]; }); return r; };
  const chrome = await watched(openChrome)();
  t.after(() => chrome.close());
  const p = Object.fromEntries(Object.entries(await within('a new tab in Chrome', watched(chrome.newPage)(), () => {}, { ms: TAB_LIMIT_MS })).map(([k, f]) => [k, watched(f)]));
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  const [name, value] = cookie.split('=');
  await p.send('Network.enable');
  await p.send('Network.setCookie', { name, value, domain: 'box.localhost', path: '/', httpOnly: true });
  await p.send('Page.navigate', { url: `${B.gw.publicUrl}/#settings` });
  let loaded = false; let failed = null;
  for (const end = Date.now() + LIMIT_MS; !loaded && Date.now() < end;) { failed = null; loaded = (await p.ev('document.title').catch((e) => { failed = e; })) === 'devteam'; if (!loaded) await sleep(100); }
  if (failed) throw new Error(`the hub's page in Chrome, not loaded: ${failed.message}`);
  if (!loaded) return null;
  const until = async (what, expr, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await p.ev(expr).catch(() => false)) return; await sleep(100); } assert.fail(`waited for ${what}: ${expr}`); };
  return { ...p, until };
}
const toast = `(document.querySelector('.oa-toast.on')?.textContent ?? '')`;
// how many requests this page made to a path (Resource Timing records every fetch)
const sent = (route) => `performance.getEntriesByType('resource').filter((e) => new URL(e.name).pathname.endsWith(${JSON.stringify(`/${route}`)})).length`;
const personSel = (id) => `#hub-settings .person[data-id=${JSON.stringify(id)}]`;
const menuOf = async (p, id) => {
  await p.ev(`document.querySelector(${JSON.stringify(`${personSel(id)} .menu-btn`)}).click()`);
  await p.until('its menu', `Boolean(document.querySelector('.oa-menu'))`);
  return p.ev(`[...document.querySelectorAll('.oa-menu button')].map((b) => b.textContent)`);
};
const pick = (p, words) => p.ev(`[...document.querySelectorAll('.oa-menu button')].find((b) => b.textContent === ${JSON.stringify(words)}).click()`);
const clickText = (sel, words) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((b) => b.textContent === ${JSON.stringify(words)}).click()`;
const textOf = (sel) => `(document.querySelector(${JSON.stringify(sel)})?.textContent ?? null)`;

export { within, listening, freePort, connectionsOf, closing, sha, u, sleep, STALE, ECHO, seen, peopleFile, row, mint, seedInvite, ownerOf, rowOf, STALE_AT, box, hubAs, toast, sent, personSel, menuOf, pick, clickText, textOf };
