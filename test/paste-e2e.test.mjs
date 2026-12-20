// An image pasted end to end (kit-693; design paste-images-from-the-clipboard-into-ter.md, The paste rules): into the
// box's Terminal page, the side panel's Supervisor and Shell tabs, and a thread reply, through a real gateway
// (cloud/gateway.mjs: a scratch dir, ports of this file's own, an owner who claimed it and a View person), a real
// dashboard behind it, and tmux on the test lib's own server (lib/kit.mjs: TMUX unset, a socket in a private
// TMUX_TMPDIR, never the machine's), in headless Chrome. The Terminal page is the gateway's real page and scripts
// around a stand-in ttyd page that loads the real xterm.js of ttyd 1.7.7 and a fake socket (CI has no ttyd), as
// test/gateway-paste.test.mjs has it; the Supervisor tab's pane is a prompt loop, as test/terminal-e2e.test.mjs has
// it. Each surface's own test (kit-690, kit-691, kit-692) holds its own rules; this file runs one list of cases
// through all three and checks they agree with the design's table. Skipped where Chrome can't be driven.
// Ports: +2 the gateway's stand-in hub, +50 the box's dashboard, +51 a stand-in instance (beta), both in the gateway's instance block (PORTS is this process's own block).
// Run: node --test --test-concurrency=1 test/paste-e2e.test.mjs (Node 22 or later, and Chrome), a throwaway HOME.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ecKeys } from './lib/jwk.mjs';
import { PORTS, freePort, startDashboard, until, write } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { termFixture } from './lib/terminal-server-fixture.mjs';
import { gatewaySource } from './lib/gateway-source.mjs';
import { cliRead } from './lib/cli-source.mjs';

const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 };
const J = JSON.stringify;
const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The gateway reads its hub port and instance block once, as it loads (test/terminal-e2e.test.mjs): set for the
// import, then put back so the fixture's own commands keep lib/kit.mjs's values.
const GW_HUB = PORTS + 2;
const BOX_DASH = PORTS + 50;
const saved = { hub: process.env.DEVTEAM_HUB_PORT, base: process.env.DEVTEAM_PORT_BASE };
process.env.DEVTEAM_HUB_PORT = String(GW_HUB);
process.env.DEVTEAM_PORT_BASE = String(BOX_DASH);
delete process.env.DEVTEAM_CLAIM_TOKEN;
const G = await import('../cloud/gateway.mjs');
process.env.DEVTEAM_HUB_PORT = saved.hub;
process.env.DEVTEAM_PORT_BASE = saved.base;
// its real path: the kit records a turn's file by its real path (attachedFiles), so a TMPDIR behind a link still compares
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dt-paste-e2e-')));
after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

// ---- what is pasted ----
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const PNG = Buffer.from(PNG_B64, 'base64');
const PNG_HEAD = '89504e470d0a1a0a';
// two pixels, red then blue (a 24-bit BMP)
const BMP_B64 = (() => {
  const b = Buffer.alloc(62);
  b.write('BM');
  b.writeUInt32LE(62, 2); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14); b.writeInt32LE(2, 18); b.writeInt32LE(1, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28); b.writeUInt32LE(8, 34);
  b.set([0, 0, 255, 255, 0, 0], 54);
  return b.toString('base64');
})();
const ONLY = 'Only images paste here. Drop other files instead.';
const READ = "That image can't be read here. Save it and drop the file.";
const STAMPED = /^pasted-\d{8}-\d{6}\.png$/;
const SHOT = ['image.png', 'image/png', 'png'];
const URL1 = 'https://x.test/cat';
const IMG = `<img src="${URL1}" alt="a cat">`;
// A synthetic paste at the focused element (or the one a selector names), carrying exactly the files, text and HTML
// given; whether the page took it from the browser. A file is [name, type, 'png' | 'bmp' | literal text].
const PASTE = (spec, sel = null) => `(() => {
  const bytes = { png: '${PNG_B64}', bmp: '${BMP_B64}' };
  const s = ${J(spec)};
  const d = new DataTransfer();
  for (const [name, type, what] of s.files ?? []) d.items.add(new File([bytes[what] ? Uint8Array.from(atob(bytes[what]), (c) => c.charCodeAt(0)) : what], name, { type }));
  if (s.text !== undefined) d.setData('text/plain', s.text);
  if (s.html !== undefined) d.setData('text/html', s.html);
  const el = ${sel ? `document.querySelector(${J(sel)})` : 'document.activeElement'};
  const e = new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true, composed: true });
  el.dispatchEvent(e);
  return e.defaultPrevented;
})()`;

// The design's paste rules, as one list of cases (each row, the BMP and the undecodable image; the ticket's note: an
// address with words after it is text, a line wholly an address names its image). take: image (uploaded, its path
// handed on), text (left as text), none (nothing uploaded or typed); names: what each upload is called; note: the
// words the surface must show (ONLY, READ) or none of them.
const CASES = [
  { row: 'P2', what: 'a screenshot (one PNG, no text)', c: { files: [SHOT] }, take: 'image', names: [STAMPED], note: '' },
  { row: 'P2', what: "Chrome's Copy Image (a PNG and HTML of a lone img)", c: { files: [SHOT], html: `<meta charset='utf-8'>${IMG}` }, take: 'image', names: [STAMPED], note: '' },
  { row: 'P2', what: "Firefox's Copy Image (the image, a line wholly its address, one img in the wrappers)", c: { files: [SHOT], text: `${URL1}\r\n`, html: `<html>\r\n<body>\r\n<!--StartFragment--><meta charset='utf-8'>${IMG}<!--EndFragment-->\r\n</body>\r\n</html>` }, take: 'image', names: [STAMPED], note: '' },
  { row: 'P2', what: 'a Finder copy of shot.jpg (the file and its name as text)', c: { files: [['shot.jpg', 'image/jpeg', 'png']], text: 'shot.jpg' }, take: 'image', names: [/^shot\.jpg$/], note: '' },
  { row: 'P2', what: "one word ending in an image extension ('IMG_0001.JPG' beside a screenshot)", c: { files: [SHOT], text: 'IMG_0001.JPG' }, take: 'image', names: [STAMPED], note: '' },
  { row: 'P2', what: "a path ending in the file's own name ('/Users/me/logo' beside an image named logo)", c: { files: [['logo', 'image/png', 'png']], text: '/Users/me/logo' }, take: 'image', names: [/^logo$/], note: '' },
  { row: 'P2', what: 'two images in one paste (no text)', c: { files: [SHOT, ['b.png', 'image/png', 'png']] }, take: 'image', names: [STAMPED, /^b\.png$/], note: '' },
  { row: 'P1', what: "a spreadsheet's cells (an image, tab-separated text, HTML of a table)", c: { files: [SHOT], text: 'a\tb\n1\t2', html: '<table><tr><td>a</td><td>b</td></tr><tr><td>1</td><td>2</td></tr></table>' }, take: 'text', names: [], note: '' },
  { row: 'P1', what: 'one cell holding an address (an image, the address and \\r\\n, HTML of a table)', c: { files: [SHOT], text: `${URL1}\r\n`, html: `<table><tr><td>${URL1}</td></tr></table>` }, take: 'text', names: [], note: '' },
  { row: 'P1', what: 'one word with an image', c: { files: [SHOT], text: 'hello' }, take: 'text', names: [], note: '' },
  { row: 'P1', what: "an address with words after it ('https://x.test/a is down') with an image", c: { files: [SHOT], text: 'https://x.test/a is down' }, take: 'text', names: [], note: '' },
  { row: 'P1', what: "words ending in the image's name ('see the logo', an image named logo)", c: { files: [['logo', 'image/png', 'png']], text: 'see the logo' }, take: 'text', names: [], note: '' },
  { row: 'P2b', what: 'a PNG with a PDF', c: { files: [SHOT, ['a.pdf', 'application/pdf', '%PDF-1.4']] }, take: 'image', names: [STAMPED], note: ONLY },
  { row: 'P3', what: 'a PDF alone', c: { files: [['a.pdf', 'application/pdf', '%PDF-1.4']] }, take: 'none', names: [], note: ONLY },
  { row: 'P4', what: 'an empty paste', c: {}, take: 'none', names: [], note: '', empty: true },
  { row: 'BMP', what: 'a clipboard BMP (redrawn as PNG)', c: { files: [['image.bmp', 'image/bmp', 'bmp']] }, take: 'image', names: [STAMPED], note: '', png: true },
  { row: 'undecodable', what: "an image the browser can't decode", c: { files: [['image.tiff', 'image/tiff', 'not a picture']] }, take: 'none', names: [], note: READ },
];

// ---- the supervisor's pane: a prompt loop (as test/terminal-e2e.test.mjs has it) ----
// node on the pane's own terminal in its usual (cooked) mode: the terminal echoes each key, and each line an Enter
// ends is kept in <dir>/lines. So what a paste typed stays on the pane's line, unsent, until an Enter.
const LOOP = `const fs = require('fs'), path = require('path'), readline = require('readline');
const dir = process.argv[2];
process.stdout.write('> ');
readline.createInterface({ input: process.stdin, terminal: false }).on('line', (l) => {
  fs.appendFileSync(path.join(dir, 'lines'), JSON.stringify(l) + '\\n');
  process.stdout.write('answer: ' + l + '\\n> ');
});
fs.writeFileSync(path.join(dir, 'up'), '');
`;
const tm = (T, args) => spawnSync('tmux', args, { env: T.env, encoding: 'utf8' });
function promptLoop(T) {
  const dir = fs.mkdtempSync(path.join(T.F.base, 'loop-'));
  write(path.join(dir, 'loop.cjs'), LOOP);
  const made = tm(T, ['new-window', '-d', '-P', '-F', '#{pane_id}', '-t', `=${T.session}:`, '-n', 'sup', '-c', T.root, process.execPath, path.join(dir, 'loop.cjs'), dir]);
  assert.equal(made.status, 0, made.stderr);
  const pane = made.stdout.trim();
  for (let i = 0; i < 300 && !fs.existsSync(path.join(dir, 'up')); i++) spawnSync('sleep', ['0.1']);
  assert.ok(fs.existsSync(path.join(dir, 'up')), 'the prompt loop started');
  const run = path.join(T.root, 'docs/devteam/run');
  write(path.join(run, 'supervisor-pane'), `${pane}\n`);
  write(path.join(run, 'supervisor-pane-role'), `${pane}\n`);
  const lines = () => { try { return cliRead(fs.readFileSync, fs, path.join(dir, 'lines'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  return { pane, dir, lines };
}
// a pane's screen, wrapped lines joined, trailing spaces cut
const screenOf = (T, pane) => (tm(T, ['capture-pane', '-p', '-J', '-t', pane]).stdout ?? '').split('\n').map((l) => l.replace(/\s+$/, ''));
// the test's own Enter on its own server (never the kit's): what the pane's line held becomes the loop's next line
const enter = (T, pane) => assert.equal(tm(T, ['send-keys', '-t', pane, 'Enter']).status, 0, 'Enter sent');

// ---- the Terminal page's stand-in for ttyd (as test/gateway-paste.test.mjs has it) ----
const XTERM = 'https://cdn.jsdelivr.net/npm/@xterm/xterm@5.4.0/lib/xterm.js';
const XTERM_SHA256 = '32900c1a490da904f7042f1257c54c259d05c21d220624854c87829fb018e106';
async function xterm() {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(XTERM, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`${XTERM}: ${r.status}`);
      const js = Buffer.from(await r.arrayBuffer());
      assert.equal(crypto.createHash('sha256').update(js).digest('hex'), XTERM_SHA256, 'the pinned xterm.js');
      return js.toString('utf8');
    } catch (e) { if (i === 2) throw e; await sleep(1000 * (i + 1)); }
  }
}
// before any of the page's scripts: a socket that records what is sent, open from the start
const FAKE_SOCKET = `window.sent = [];
window.WebSocket = class extends EventTarget {
  constructor() { super(); this.readyState = 0; window.sock = this; setTimeout(() => { this.readyState = 1; this.dispatchEvent(new Event('open')); }, 0); }
  send(d) { window.sent.push(d); }
  close() {}
};`;
const TTYD = (lib) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>.xterm-helper-textarea{position:absolute;left:-9999em;top:0;opacity:0}</style></head><body><div id="t" style="width:640px;height:300px"></div>
<script class="stand-in">${lib}</script><script class="stand-in">
const sock = new WebSocket('ws://x');
const t = new Terminal();
t.open(document.getElementById('t'));
window.data = []; window.pasted = [];
t.onData((d) => { window.data.push(d); if (sock.readyState === 1) sock.send(d); });
const paste = t.paste.bind(t);
t.paste = (d) => { window.pasted.push(d); paste(d); };
window.term = t;
t.focus();
</script></body></html>`;

// ---- the box: the gateway, a stand-in hub listing the real dashboard, a claimed owner and a View person ----
const sha = (b) => crypto.createHash('sha256').update(b).digest();
const u64 = (b) => Buffer.from(b).toString('base64url');
function cbor(v) {
  const head = (mt, n) => (n < 24 ? Buffer.from([(mt << 5) | n]) : n < 256 ? Buffer.from([(mt << 5) | 24, n]) : n < 65536 ? Buffer.from([(mt << 5) | 25, n >> 8, n & 255]) : (() => { const b = Buffer.alloc(5); b[0] = (mt << 5) | 26; b.writeUInt32BE(n, 1); return b; })());
  if (v === false || v === true || v === null) return Buffer.from([v === false ? 0xf4 : v === true ? 0xf5 : 0xf6]);
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (Array.isArray(v)) return Buffer.concat([head(4, v.length), ...v.map(cbor)]);
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  throw new Error(`cbor: ${typeof v}`);
}
// a software authenticator's registration (as test/gateway-terminal.test.mjs has it)
function register(opts, origin) {
  const { jwk } = ecKeys();
  const cose = new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]);
  const id = crypto.randomBytes(16);
  const cd = Buffer.from(J({ type: 'webauthn.create', challenge: opts.challenge, origin }));
  const len = Buffer.alloc(2); len.writeUInt16BE(id.length);
  const ad = Buffer.concat([sha(opts.rp.id), Buffer.from([0x45]), Buffer.alloc(4), Buffer.alloc(16), len, id, cbor(cose)]);
  return { rawId: u64(id), clientDataJSON: u64(cd), attestationObject: u64(cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]]))) };
}
// every socket a server has, kept, so closing it ends them all (a browser's keep-alive ones too)
const sockets = new WeakMap();
const listen = (srv, port) => new Promise((resolve, reject) => {
  const all = new Set();
  sockets.set(srv, all);
  srv.on('connection', (c) => { all.add(c); c.on('close', () => all.delete(c)); });
  srv.once('error', reject);
  srv.listen(port, '127.0.0.1', () => resolve(srv.address().port));
});
const closeAll = (srv) => new Promise((r) => { srv.close(() => r()); for (const c of sockets.get(srv) ?? []) c.destroy(); });
// what is stored under an uploads folder: every file, by its path
// (a file still arriving, its .part, is not yet stored)
const stored = (root) => { const out = []; const walk = (d) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) if (e.isDirectory()) walk(path.join(d, e.name)); else if (e.name !== '.part') out.push(path.join(d, e.name)); }; walk(root); return out.sort(); };
// the one file stored since before, once it is there
const newFile = async (root, before, what) => { await until(() => stored(root).some((f) => !before.includes(f)), `${what}: a file stored`); const added = stored(root).filter((f) => !before.includes(f)); assert.equal(added.length, 1, `${what}: one file stored: ${J(added)}`); return added[0]; };

// One box for the whole file, made at its first use: the fleet and its tmux session, the supervisor's prompt loop,
// the gateway (its uploads in the scratch dir, its Terminal page the stand-in), the dashboard behind it (it reads
// the gateway's uploads: DEVTEAM_GATEWAY, DEVTEAM_UPLOADS_DIR), an owner and a View person, a thread, and Chrome.
const cleanups = [];
after(async () => { for (const f of cleanups.reverse()) { try { await f(); } catch {} } });
let shared = null;
const theBox = () => (shared ??= (async () => {
  const lib = await xterm();
  const T = termFixture('paste-e2e');
  cleanups.push(() => T.done());
  const s = promptLoop(T);
  // beta: a stand-in instance whose requests the test answers by hand (the page-gone test), each kept as it comes
  const late = { asked: [] };
  late.server = http.createServer((q, r) => { q.resume(); late.asked.push({ q, r }); });
  const latePort = await listen(late.server, BOX_DASH + 1);
  cleanups.push(() => closeAll(late.server));
  const betaRoot = path.join(scratch, 'beta');
  fs.mkdirSync(betaRoot, { recursive: true });
  // each row says turn_route: 1, as this kit's hello does: the gateway binds the owner turn's route for it
  const hub = http.createServer((q, r) => { q.resume(); r.writeHead(200, { 'content-type': 'application/json' }); r.end(J({ hub: 1, instances: [{ devteam: 1, name: 'alpha', root: T.root, port: BOX_DASH, turn_route: 1 }, { devteam: 1, name: 'beta', root: betaRoot, port: latePort, turn_route: 1 }] })); });
  await listen(hub, GW_HUB);
  cleanups.push(() => closeAll(hub));
  const port = await freePort();
  const publicUrl = `http://box.localhost:${port}`;
  const ttydPage = path.join(scratch, 'ttyd.html');
  fs.writeFileSync(ttydPage, TTYD(lib));
  const uploads = path.join(scratch, 'uploads');
  fs.mkdirSync(uploads, { recursive: true, mode: 0o750 });
  const logs = [];
  const dir = path.join(scratch, 'gateway');
  const g = G.createGateway({ publicUrl, dir, ttydPort: await freePort(), ttydPage, uploadsDir: uploads, log: (m) => logs.push(m) });
  await listen(g.server, port);
  cleanups.push(() => closeAll(g.server));
  const host = `box.localhost:${port}`;
  const at = (h, method, route, { body, cookie = '', headers = {} } = {}) => new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : J(body));
    const hd = { host: h, ...(method === 'POST' ? { origin: `http://${h}`, 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers };
    const r = http.request({ host: '127.0.0.1', port, method, path: route, headers: hd, setHost: false }, (res) => {
      const parts = [];
      res.on('data', (c) => parts.push(c));
      res.on('end', () => { const raw = Buffer.concat(parts); const text = raw.toString('utf8'); let json = null; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, headers: res.headers, raw, text, json }); });
    });
    r.on('error', reject);
    r.end(data ?? undefined);
  });
  // the owner claims the box through its claim routes
  const token = /claim#([A-Za-z0-9_-]+)/.exec(logs.join('\n'))?.[1];
  const o = await at(host, 'POST', '/auth/claim/options', { body: { token } });
  assert.equal(o.status, 200, o.text);
  const v = await at(host, 'POST', '/auth/claim/verify', { body: { token, ...register(o.json, publicUrl) }, cookie: (o.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]).join('; '), headers: { origin: publicUrl } });
  assert.equal(v.status, 200, `the claim: ${v.text}`);
  const owner = v.headers['set-cookie'].find((c) => c.startsWith('devteam_session=')).split(';')[0].slice('devteam_session='.length);
  // a View person and a session of theirs, written as the gateway writes them (people@1)
  const file = path.join(dir, 'state.json');
  const st = JSON.parse(cliRead(fs.readFileSync, fs, file, 'utf8'));
  const pid = `p-${'a'.repeat(12)}`;
  const tok = crypto.randomBytes(32);
  const next = { ...st, people: [...(st.people ?? []), { id: pid, name: 'Ana', role: 'member', level: 'view', methods: [], pushSubs: [], added_at: new Date().toISOString(), last_seen: null, notices: [], rev: 1 }], peopleSessions: [...(st.peopleSessions ?? []), { hash: u64(sha(tok)), person: pid, method: null, at: Date.now(), expires: Date.now() + 3600e3 }] };
  fs.writeFileSync(`${file}.tmp`, J(next, null, 2), { mode: 0o600 });
  fs.renameSync(`${file}.tmp`, file);
  // the dashboard behind it: the gateway's signing key, and the gateway's uploads as its own
  const pubFile = path.join(T.F.base, 'thread-key.pub');
  fs.writeFileSync(pubFile, g.threadPublicKey());
  const d = startDashboard(T.root, T.dashEnv({ DEVTEAM_PUBLIC_URL: 'https://box.example.com', DEVTEAM_GATEWAY_THREAD_KEY: pubFile, DEVTEAM_GATEWAY: '1', DEVTEAM_UPLOADS_DIR: uploads }), ['--port', String(BOX_DASH)]);
  cleanups.push(() => d.stop());
  await until(() => /dashboard on http/.test(d.out()) || d.p.exitCode !== null, 'the dashboard');
  assert.match(d.out(), /dashboard on http/, d.out().slice(-600));
  const alpha = `alpha.${host}`;
  await until(async () => (await at(alpha, 'GET', '/api/term/supervisor/screen', { cookie: `devteam_session=${owner}`, headers: { 'sec-fetch-site': 'same-origin' } })).json?.state === 'live', 'the supervisor live through the gateway');
  // a thread to reply in, started by the owner
  const made = T.run(['thread', 'new', 'A thread to paste a picture into'], {});
  assert.equal(made.status, 0, `${made.err}\n${made.out}`);
  const thread = /\bt-\d{8}-\d+-[a-z0-9-]+/.exec(made.out)?.[0];
  assert.ok(thread, `the thread's id: ${made.out}`);
  const chrome = await openChrome();
  cleanups.push(() => chrome.close());
  return { T, s, g, port, host, alpha, term: `term.${host}`, at, owner, view: u64(tok), uploads, thread, chrome, late, dashOut: () => d.out() };
})());

// ---- pages ----
const LINUX = { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36', platform: 'Linux x86_64' };
// before the page's own script: every POST /upload it makes (XHR or fetch), by name, and every terminal key post
// with its body and answer; and every clipboard read (none may be made)
const WATCH = `(() => {
  window.__ups = []; window.__keys = []; window.__reads = 0;
  const o = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { if (m === 'POST' && String(u).startsWith('/upload')) window.__ups.push(new URL(String(u), location.href).searchParams.get('name')); return o.apply(this, arguments); };
  const f0 = window.fetch;
  window.fetch = (u, opt) => {
    const p = new URL(String(u), location.href).pathname, m = (opt && opt.method) || 'GET';
    if (m === 'POST' && p === '/upload') window.__ups.push(new URL(String(u), location.href).searchParams.get('name'));
    const k = m === 'POST' && /^\\/api\\/term\\/[a-z]+\\/keys$/.test(p) ? { path: p, body: JSON.parse(String(opt.body)), status: null } : null;
    if (k) window.__keys.push(k);
    const r = f0(u, opt);
    if (k) r.then((res) => { k.status = res.status; }, () => { k.status = 0; });
    return r;
  };
  const c = navigator.clipboard;
  if (c) for (const n of ['read', 'readText']) { const f = c[n]?.bind(c); if (f) c[n] = (...a) => { window.__reads++; return f(...a); }; }
})();`;
async function open(t, B, url, { cookieHost, watch = WATCH } = {}) {
  const p = await B.chrome.newPage();
  t.after(() => p.close());
  for (const d of ['Page', 'Runtime', 'Network']) await p.send(`${d}.enable`);
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Emulation.setUserAgentOverride', LINUX);
  await p.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  if (cookieHost) assert.equal((await p.send('Network.setCookie', { name: 'devteam_session', value: B.owner, url: `http://${cookieHost}/`, httpOnly: true })).success, true, 'the session cookie set');
  if (watch) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: watch });
  p.soon = async (expr, what, ms = 30000) => {
    const end = Date.now() + ms;
    let err = null;
    for (;;) {
      let v;
      try { v = await p.ev(expr); err = null; } catch (e) { err = e; }
      if (v) return v;
      if (Date.now() > end) assert.fail(`timed out: ${what}${err ? `; last: ${err.message}` : ''}`);
      await sleep(50);
    }
  };
  // a wait that never throws: what follows it says what was wrong
  p.waitFor = async (expr, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await p.ev(expr).catch(() => false)) return true; return false; };
  await p.send('Page.navigate', { url });
  return p;
}
// The box's Terminal page, as the owner opens it: the gateway's page around the stand-in, the socket open and settled
async function termPage(t, B) {
  const p = await open(t, B, `http://${B.term}/`, { cookieHost: B.term, watch: `${FAKE_SOCKET}\n${WATCH}` });
  await p.soon(`!!window.term && !!window.devteamTermSocket && window.devteamTermSocket.at > 0 && Date.now() - window.devteamTermSocket.at > 1600`, 'the Terminal page, its socket settled');
  await p.ev("document.querySelector('.xterm-helper-textarea').focus(), true");
  return p;
}
const DRAWN = "document.readyState === 'complete' && typeof DATA === 'object' && DATA !== null";
const BOX = (w) => `.term-box[data-term="${w}"]`;
// The dashboard's tab w (supervisor or shell), its screen live and focused
async function tabPage(t, B, base, w, cookieHost) {
  const p = await open(t, B, `${base}/#overview?th=${w}`, { cookieHost });
  await p.soon(DRAWN, 'the dashboard drawn');
  await p.soon(`!!document.querySelector('${BOX(w)} .xterm-helper-textarea') && TERM.tabs[${J(w)}]?.screen?.state === 'live'`, `${w}: xterm drawn, live`);
  await p.click(`${BOX(w)} .term-screen`);
  await p.soon(`document.activeElement?.closest?.('${BOX(w)}') && document.activeElement.classList.contains('xterm-helper-textarea')`, `${w}: the screen focused`);
  return p;
}
// The thread's card, its reply box drawn
async function replyPage(t, B) {
  const p = await open(t, B, `http://${B.alpha}/#talk/${B.thread}`, { cookieHost: B.alpha });
  await p.soon(`${DRAWN} && !!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(B.thread)} && !document.getElementById('tl-card').hidden`, "the thread's card, its reply box drawn");
  // kit-1481: the panel slides in (transform over --dur) from the moment the card is drawn; a press read mid-slide
  // lands where Send no longer is (CI run 48855752501: x 1476, past the page's edge). Wait for it to come to rest.
  await p.soon("getComputedStyle(document.getElementById('threads')).transform === 'none'", 'the panel at rest');
  return p;
}
// how long a case is watched after its outcome, for anything more that must not come (a late upload, a second post)
const QUIET = 250;
const noteKind = (text) => (text.includes(ONLY) ? ONLY : text.includes(READ) ? READ : '');

// ---- one case on each surface: what happened, as the table says it ----
// Each returns { prevented, names: the uploads' names, files: what is stored for them, typed, note } where typed is
// { kind: 'path' } (the stored paths and nothing else), { kind: 'text', text }, { kind: 'ask', n } ('Paste N lines?'),
// { kind: 'browser' } (left to the browser: nothing taken or attached), { kind: 'none' } or { kind: 'other', raw }.
const SURFACES = {
  // the Terminal page: what the fake socket was sent is what ttyd would type into the pane
  'the Terminal page': {
    async run(B, p, k) {
      await p.ev(`(() => { const n = document.getElementById('devteam-drop-note'); if (n) { n.textContent = ''; n.style.display = 'none'; } window.__n0 = { sent: window.sent.length, ups: window.__ups.length }; })()`);
      const prevented = await p.ev(PASTE(k.c, '.xterm-helper-textarea'));
      if (k.take === 'image') await p.waitFor(`window.sent.length > window.__n0.sent && !window.devteamDropBusy()`);
      else if (k.note) await p.waitFor(`(document.getElementById('devteam-drop-note')?.textContent ?? '').includes(${J(k.note)})`);
      await sleep(QUIET);
      const r = await p.ev(`({ sent: window.sent.slice(window.__n0.sent), ups: window.__ups.slice(window.__n0.ups), note: document.getElementById('devteam-drop-note')?.textContent ?? '' })`);
      const raw = r.sent.join('');
      const paths = raw.split(' ').filter(Boolean);
      const files = r.ups.length && paths.length === r.ups.length && paths.every((x, i) => x.startsWith(`${B.uploads}/`) && path.basename(x) === r.ups[i] && fs.existsSync(x)) ? paths : [];
      // the paths as the drop types them: dropPaste's quoting, and its space after a file that isn't an image by name (dropSpace)
      const typed = raw === '' ? { kind: 'none' } : files.length && raw === G.dropPaste(files) + (G.dropSpace(files) ? ' ' : '') ? { kind: 'path' } : !r.ups.length ? { kind: 'text', text: raw } : { kind: 'other', raw };
      return { prevented, names: r.ups, files, typed, note: noteKind(r.note) };
    },
    expect: (k) => (k.take === 'image' ? { kind: 'path' } : k.take === 'text' ? { kind: 'text', text: k.c.text.replace(/\r?\n/g, '\r') } : { kind: 'none' }),
  },
  // the Supervisor tab through the gateway: what the pane's line holds, made the loop's next line by the test's Enter
  'the Supervisor tab': {
    async run(B, p, k) {
      const n0 = B.s.lines().length;
      await p.ev(`(tpasteNote('supervisor', '', ''), window.__n0 = { ups: window.__ups.length, keys: window.__keys.length }, true)`);
      const prevented = await p.ev(PASTE(k.c));
      const lines = k.take === 'text' ? k.c.text.split(/\r\n|\r|\n/).length : 0;
      if (k.take === 'image') await p.waitFor(`window.__keys.slice(window.__n0.keys).some((x) => x.body.paste !== undefined && x.status !== null)`);
      else if (lines > 1) await p.waitFor(`!!document.querySelector('${BOX('supervisor')} .term-ask:not([hidden])')`);
      else if (k.take === 'text') await p.waitFor(`window.__keys.slice(window.__n0.keys).some((x) => x.status !== null)`);
      else if (k.note) await p.waitFor(`(document.querySelector('${BOX('supervisor')} > .term-paste-note span')?.textContent ?? '').includes(${J(k.note)})`);
      await sleep(QUIET);
      const r = await p.ev(`({ ups: window.__ups.slice(window.__n0.ups), keys: window.__keys.slice(window.__n0.keys).map((x) => x.body.paste), ask: document.querySelector('${BOX('supervisor')} .term-ask:not([hidden])')?.textContent ?? '', note: (() => { const n = document.querySelector('${BOX('supervisor')} > .term-paste-note'); return n && !n.hidden ? n.querySelector('span').textContent : ''; })() })`);
      let typed;
      if (r.ask) {
        typed = { kind: 'ask', n: Number(/Paste (\d+) lines\?/.exec(r.ask)?.[1]) };
        await p.ev(`document.querySelector('${BOX('supervisor')} [data-term-paste="no"]').click(), true`);
        await p.soon(`!document.querySelector('${BOX('supervisor')} .term-ask:not([hidden])')`, 'the question answered No');
      }
      // nothing the kit typed was ended by an Enter: the loop has no new line until the test's own
      assert.equal(B.s.lines().length, n0, `${k.what}: no Enter was sent`);
      enter(B.T, B.s.pane);
      await until(() => B.s.lines().length > n0, "the pane's line, ended by the test's Enter");
      const line = B.s.lines()[n0];
      const files = r.ups.map((n) => stored(B.uploads).find((f) => path.basename(f) === n && line.split(' ').includes(f))).filter(Boolean);
      typed ??= line === '' ? { kind: 'none' } : files.length === r.ups.length && files.length && line === files.join(' ') ? { kind: 'path' } : !r.ups.length ? { kind: 'text', text: line } : { kind: 'other', raw: line };
      await p.click(`${BOX('supervisor')} .term-screen`);
      return { prevented, names: r.ups, files, typed, note: noteKind(r.note) };
    },
    expect: (k) => {
      if (k.take === 'image') return { kind: 'path' };
      if (k.take !== 'text') return { kind: 'none' };
      const n = k.c.text.split(/\r\n|\r|\n/).length;
      return n > 1 ? { kind: 'ask', n } : { kind: 'text', text: k.c.text };
    },
  },
  // a thread reply through the gateway: the pills the box holds (kit-171's attachments, each with its stored path)
  'a thread reply': {
    async run(B, p, k) {
      await p.ev(`(() => { const f = document.getElementById('tl-c-text'); const b = f.closest('.cbox'); const key = b?.dataset.drop; if (key !== undefined) { ATTACH.delete(key); drawPills(key); } f.value = ''; const n = b?.querySelector('[data-paste-note]'); if (n) { n.hidden = true; n.textContent = ''; } window.__n0 = { ups: window.__ups.length }; f.focus(); })()`);
      const prevented = await p.ev(PASTE(k.c, '#tl-c-text'));
      const att = `(ATTACH.get(document.getElementById('tl-c-text').closest('.cbox').dataset.drop) ?? [])`;
      if (k.take === 'image') await p.waitFor(`${att}.length > 0 && ${att}.every((x) => x.state !== 'up')`);
      else if (k.note) await p.waitFor(`(document.getElementById('tl-c-text').closest('.cbox').querySelector('[data-paste-note]:not([hidden])')?.textContent ?? '').includes(${J(k.note)})`);
      await sleep(QUIET);
      const r = await p.ev(`({ ups: window.__ups.slice(window.__n0.ups), pills: ${att}.map((x) => ({ name: x.sendName, path: x.path, state: x.state })), value: document.getElementById('tl-c-text').value, note: document.getElementById('tl-c-text').closest('.cbox').querySelector('[data-paste-note]:not([hidden])')?.textContent ?? '' })`);
      const files = r.pills.filter((x) => x.state === 'ok' && typeof x.path === 'string' && x.path.startsWith(`${B.uploads}/`) && path.basename(x.path) === x.name && fs.existsSync(x.path)).map((x) => x.path);
      const typed = r.pills.length ? (files.length === r.pills.length && r.value === '' && J(r.pills.map((x) => x.name)) === J(r.ups) ? { kind: 'path' } : { kind: 'other', raw: J(r) }) : !prevented ? { kind: 'browser' } : r.value === '' ? { kind: 'none' } : { kind: 'other', raw: r.value };
      return { prevented, names: r.ups, files, typed, note: noteKind(r.note) };
    },
    expect: (k) => (k.take === 'image' ? { kind: 'path' } : k.take === 'text' || k.empty ? { kind: 'browser' } : { kind: 'none' }),
  },
};
// what the table says a case gives on a surface, and what it gave, side by side: the names as their patterns match
function judge(name, k, o) {
  // taken from the browser: an image or other files; text goes as each surface pastes text today, which its typed says
  const want = { taken: k.empty || k.take === 'text' ? 'any' : true, names: k.names.map(String), typed: SURFACES[name].expect(k), note: k.note, png: !!k.png };
  const got = {
    taken: k.empty || k.take === 'text' ? 'any' : o.prevented,
    names: o.names.length === k.names.length && o.names.every((n, i) => k.names[i].test(n)) ? k.names.map(String) : o.names,
    typed: o.typed,
    note: o.note,
    png: !!k.png && o.files.length === 1 && cliRead(fs.readFileSync, fs, o.files[0]).subarray(0, 8).toString('hex') === PNG_HEAD,
  };
  return J(got) === J(want) ? null : `${name}, ${k.row} ${k.what}: got ${J(got)}, the table says ${J(want)}`;
}

// --- done-when 1: the three surfaces agree with the table -------------------------------------------------------------
test('paste e2e agree: each case of the design\'s paste rules (each row, the BMP, the undecodable image), pasted into the Terminal page, the Supervisor tab and a thread reply, gives the table\'s outcome on each: uploaded or not, the stored name, what is typed or attached, the note', CHROME, async (t) => {
  const B = await theBox();
  const pages = {
    'the Terminal page': await termPage(t, B),
    'the Supervisor tab': await tabPage(t, B, `http://${B.alpha}`, 'supervisor', B.alpha),
    'a thread reply': await replyPage(t, B),
  };
  const wrong = [];
  for (const k of CASES) for (const [name, s] of Object.entries(SURFACES)) {
    const o = await s.run(B, pages[name], k);
    const bad = judge(name, k, o);
    if (bad) wrong.push(bad);
  }
  assert.deepEqual(wrong, [], `every surface gives the table's outcome:\n${wrong.join('\n')}`);
  for (const [name, p] of Object.entries(pages)) assert.equal(await p.ev('window.__reads'), 0, `${name}: no clipboard read was made`);
});

// --- done-when 2: the Terminal page ----------------------------------------------------------------------------------
test('paste e2e terminal page: on the gateway\'s real Terminal page, as a signed-in owner, a pasted PNG is stored under the uploads dir as pasted-*.png with the pasted bytes, and the socket is sent exactly its path, with no Enter', CHROME, async (t) => {
  const B = await theBox();
  const p = await termPage(t, B);
  const before = stored(B.uploads);
  assert.equal(await p.ev(PASTE({ files: [SHOT] }, '.xterm-helper-textarea')), true, 'the browser\'s own paste is prevented');
  await p.soon('window.sent.length > 0 && !window.devteamDropBusy()', 'the path sent');
  await sleep(500);
  const sent = await p.ev('window.sent');
  const added = stored(B.uploads).filter((f) => !before.includes(f));
  assert.equal(added.length, 1, `one file stored: ${J(added)}`);
  assert.match(path.basename(added[0]), STAMPED, 'named pasted-<YYYYMMDD>-<HHMMSS>.png');
  assert.deepEqual(cliRead(fs.readFileSync, fs, added[0]), PNG, 'the bytes pasted are the bytes stored');
  assert.deepEqual(sent, [added[0]], 'the socket was sent exactly the stored path: no space, no Enter');
  assert.ok(!sent.join('').includes('\r'), 'no Enter');
});

// --- done-when 3: the Supervisor and Shell tabs, through the gateway and on a laptop ---------------------------------
test('paste e2e supervisor tab: through the gateway a PNG pasted into the Supervisor tab puts its stored path in the supervisor\'s pane, and one pasted into the Shell tab in the shell\'s pane, with no Enter; on a laptop (no gateway) it is stored under the laptop uploads dir and its path is in the pane too', CHROME, async (t) => {
  const B = await theBox();
  const atPrompt = (T, pane, file) => screenOf(T, pane).some((l) => l.endsWith(file));
  // the Supervisor tab, as the owner signed in to the box
  let p = await tabPage(t, B, `http://${B.alpha}`, 'supervisor', B.alpha);
  let before = stored(B.uploads);
  const n0 = B.s.lines().length;
  assert.equal(await p.ev(PASTE({ files: [SHOT] })), true, 'Supervisor: taken from the browser');
  let file = await newFile(B.uploads, before, 'Supervisor');
  assert.match(path.basename(file), STAMPED);
  assert.deepEqual(cliRead(fs.readFileSync, fs, file), PNG, 'Supervisor: the bytes pasted are the bytes stored');
  await until(() => atPrompt(B.T, B.s.pane, `> ${file}`), "Supervisor: the stored path at the loop's prompt").catch(() => {});
  assert.ok(atPrompt(B.T, B.s.pane, `> ${file}`), `Supervisor: the path at the loop's prompt: ${J(screenOf(B.T, B.s.pane).filter(Boolean).slice(-3))}`);
  await sleep(1500);
  assert.equal(B.s.lines().length, n0, 'Supervisor: no Enter: the loop got no line');
  enter(B.T, B.s.pane);
  await until(() => B.s.lines().length > n0, 'the line, ended by the test');
  assert.equal(B.s.lines()[n0], file, 'Supervisor: the line is the stored path alone');
  // the Shell tab: its own window, its own pane
  p = await tabPage(t, B, `http://${B.alpha}`, 'shell', B.alpha);
  const shell = await p.ev('TERM.tabs.shell.screen.pane');
  assert.notEqual(shell, B.s.pane, 'the shell is not the supervisor');
  before = stored(B.uploads);
  const sup0 = screenOf(B.T, B.s.pane).join('\n');
  assert.equal(await p.ev(PASTE({ files: [SHOT] })), true, 'Shell: taken from the browser');
  file = await newFile(B.uploads, before, 'Shell');
  await until(() => atPrompt(B.T, shell, file), "Shell: the stored path at the shell's prompt").catch(() => {});
  assert.ok(atPrompt(B.T, shell, file), `Shell: the path at the shell's prompt: ${J(screenOf(B.T, shell).filter(Boolean).slice(-3))}`);
  await sleep(1000);
  assert.equal(screenOf(B.T, shell).filter((l) => l.includes(file)).length, 1, 'Shell: no Enter: the path is on the prompt line alone, never run');
  assert.equal(screenOf(B.T, B.s.pane).join('\n'), sup0, "Shell: the supervisor's pane is untouched");
  // a laptop: a project of its own, its dashboard with no gateway and a HOME of its own, the page at its own origin
  const L = termFixture('paste-e2e-laptop');
  t.after(() => L.done());
  const ls = promptLoop(L);
  const home = fs.mkdtempSync(path.join(scratch, 'home-'));
  const { port } = await L.dashboard([], { HOME: home });
  const real = fs.realpathSync(L.root);
  const laptopDir = path.join(home, '.devteam', 'uploads', `${path.basename(real).replace(/[^A-Za-z0-9-]+/g, '-').slice(0, 40)}-${crypto.createHash('sha256').update(real).digest('hex').slice(0, 8)}`);
  p = await tabPage(t, B, `http://127.0.0.1:${port}`, 'supervisor', null);
  const gw = stored(B.uploads);
  assert.equal(await p.ev(PASTE({ files: [SHOT] })), true, 'laptop: taken from the browser');
  const lap = await newFile(laptopDir, [], 'laptop');
  assert.deepEqual(cliRead(fs.readFileSync, fs, lap), PNG, 'laptop: the bytes pasted are the bytes stored');
  await until(() => atPrompt(L, ls.pane, `> ${lap}`), "laptop: the stored path at the loop's prompt").catch(() => {});
  assert.ok(atPrompt(L, ls.pane, `> ${lap}`), `laptop: the path at the loop's prompt: ${J(screenOf(L, ls.pane).filter(Boolean).slice(-3))}`);
  await sleep(1000);
  assert.deepEqual(ls.lines(), [], 'laptop: no Enter');
  assert.deepEqual(stored(B.uploads), gw, 'laptop: nothing stored in the box\'s uploads');
});

// --- done-when 4: a thread reply -------------------------------------------------------------------------------------
// kit-1474: this test failed twice in CI with nothing but "timed out waiting for the turn recorded" after 120 s, and
// never in 40 runs here. So from the paste on, the page keeps what was pressed and posted, the wait after Send is
// 30 s, and a miss fails saying what the page and the box saw (kit-1481 names the cause from it). Send goes once: a
// retry would hide a reply path that drops the owner's turn.
const SEND_WAIT_MS = 30000;
// Each press (its target, its point, and Send's box at that moment: a flash entering above can move Send under the
// pointer) and each POST to /api/ with its status and the start of its answer. fetch is wrapped in place, around
// WATCH's; the page's press() calls the global fetch when it sends, so this wrapper sees the Send.
const SEND_WATCH = `(() => {
  window.__presses = []; window.__posts = [];
  const box = (e) => { const r = e?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height].map(Math.round) : null; };
  const who = (el) => el?.tagName ? el.tagName + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).join('.') : '') : String(el);
  for (const type of ['mousedown', 'mouseup', 'click']) document.addEventListener(type, (e) => {
    window.__presses.push({ type, at: Math.round(performance.now()), target: who(e.target), onSend: !!e.target?.closest?.('[data-tl-send]'), x: e.clientX, y: e.clientY, send: box(document.querySelector('[data-tl-send]')) });
  }, true);
  const f0 = window.fetch;
  window.fetch = (u, opt) => {
    const r = f0(u, opt);
    const p = new URL(String(u), location.href).pathname;
    if (((opt && opt.method) || 'GET') === 'POST' && p.startsWith('/api/')) {
      const rec = { path: p, at: Math.round(performance.now()), status: null, answer: null };
      window.__posts.push(rec);
      r.then(async (res) => { rec.status = res.status; try { rec.answer = (await res.clone().text()).slice(0, 400); } catch (e) { rec.answer = 'unreadable: ' + e.message; } }, (e) => { rec.status = 'ERR ' + (e?.message ?? e); });
    }
    return r;
  };
  return true;
})()`;
// What a miss saw, one labelled line each. A page that can't be read says so on each of its lines; the thread's log
// lines and the dashboard's output (its first 600 and last 2400 characters) are read here, so they still print.
async function sendMissed(B, p, waited, lines) {
  // each field is read on its own, so one that throws says why and the rest still print; a page reloaded since the
  // watch has no __posts or __presses, and says so rather than read as none
  const page = await p.ev(`(() => {
    const one = (f) => { try { return f(); } catch (e) { return 'unreadable: ' + e.message; } };
    const ta = document.getElementById('tl-c-text');
    return { posts: one(() => window.__posts ?? 'watch gone (page reloaded?)'), presses: one(() => window.__presses ?? 'watch gone (page reloaded?)'),
      send: one(() => { const r = document.querySelector('[data-tl-send]')?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height].map(Math.round) : null; }),
      error: one(() => document.getElementById('e-tl')?.textContent ?? null), flashes: one(() => [...document.querySelectorAll('.flash')].map((f) => f.textContent.trim())),
      pills: one(() => (ATTACH.get(ta?.closest('.cbox')?.dataset.drop) ?? []).map((x) => ({ name: x.sendName, path: x.path, state: x.state }))), words: one(() => ta?.value ?? null) };
  })()`).catch((e) => ({ unreadable: `page unreadable: ${String(e.message).split('\n')[0].slice(0, 200)}` }));
  // a page that can't be read at all says why once, on the first line
  const say = (k) => (page.unreadable ? (k === 'posts' ? page.unreadable : 'page unreadable (as above)') : J(page[k]));
  const out = B.dashOut();
  return [
    `no turn of the owner's recorded within 30 s of Send (waited ${waited} ms)`,
    `posts: ${say('posts')}`, `presses: ${say('presses')}`, `send box: ${say('send')}`, `error line: ${say('error')}`, `flashes: ${say('flashes')}`, `pills: ${say('pills')}`, `words: ${say('words')}`,
    `thread log: ${J(lines)}`,
    `dashboard output: ${out.length <= 3000 ? out : `${out.slice(0, 600)}\n…\n${out.slice(-2400)}`}`,
  ].join('\n');
}
test('paste e2e reply: a PNG pasted into a thread reply and sent with Reply records a turn whose files[0].path is the stored file, and GET /upload/<folder>/<name> serves it as image/png', CHROME, async (t) => {
  const B = await theBox();
  const p = await replyPage(t, B);
  await p.ev(SEND_WATCH);
  const before = stored(B.uploads);
  assert.equal(await p.ev(PASTE({ files: [SHOT] }, '#tl-c-text')), true, 'taken from the browser');
  await p.soon(`(() => { const x = ATTACH.get(document.getElementById('tl-c-text').closest('.cbox').dataset.drop) ?? []; return x.length === 1 && x[0].state === 'ok'; })()`, 'one pill, uploaded');
  const words = 'here is the picture';
  await p.ev(`(() => { const f = document.getElementById('tl-c-text'); f.value = ${J(words)}; f.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await p.click('[data-tl-send]');
  const t0 = Date.now();
  const lines = () => fs.readdirSync(path.join(B.T.root, 'docs/devteam/run/log')).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(B.T.root, 'docs/devteam/run/log', f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.thread === B.thread);
  const turns = () => lines().filter((l) => l.type === 'turn' && l.text === words);
  while (turns().length !== 1 && Date.now() - t0 < SEND_WAIT_MS) await sleep(100);
  const waited = Date.now() - t0;
  // kit-1474: no retry: one Send, and a miss says what the page and the box saw
  if (turns().length !== 1) assert.fail(await sendMissed(B, p, waited, lines().map((l) => ({ type: l.type, by: l.by, text: l.text, files: l.files, at: l.at }))));
  const [turn] = turns();
  assert.equal(turn.by, 'owner', "the owner's turn");
  const added = stored(B.uploads).filter((f) => !before.includes(f));
  assert.equal(added.length, 1, `one file stored: ${J(added)}`);
  assert.equal(turn.files?.[0]?.path, added[0], `the turn's files[0].path is the stored file: ${J(turn.files)}`);
  assert.match(turn.files[0].name, STAMPED);
  assert.deepEqual(cliRead(fs.readFileSync, fs, added[0]), PNG, 'the bytes pasted are the bytes stored');
  const [folder, name] = path.relative(B.uploads, added[0]).split(path.sep);
  const r = await B.at(B.alpha, 'GET', `/upload/${folder}/${name}`, { cookie: `devteam_session=${B.owner}`, headers: { 'sec-fetch-site': 'same-origin' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.headers['content-type'], 'image/png', 'served as image/png');
  assert.deepEqual(r.raw, PNG, 'the stored bytes');
});

// --- done-when 5: View -----------------------------------------------------------------------------------------------
test('paste e2e view: a View session\'s POST /upload is refused, on the project\'s name and on the Terminal page\'s, and nothing is stored', CHROME, async (t) => {
  const B = await theBox();
  const before = stored(B.uploads);
  for (const h of [B.alpha, B.term]) {
    const r = await B.at(h, 'POST', '/upload?name=view.png', { body: PNG, cookie: `devteam_session=${B.view}`, headers: { 'content-type': 'image/png', 'sec-fetch-site': 'same-origin' } });
    assert.equal(r.status, 403, `${h}: ${r.status} ${r.text}`);
  }
  // the owner's same post is taken, so the refusal is the View level's
  const own = await B.at(B.alpha, 'POST', '/upload?name=owner.png', { body: PNG, cookie: `devteam_session=${B.owner}`, headers: { 'content-type': 'image/png', 'sec-fetch-site': 'same-origin' } });
  assert.equal(own.status, 200, `the owner's upload: ${own.text}`);
  const added = stored(B.uploads).filter((f) => !before.includes(f));
  assert.deepEqual(added.map((f) => path.basename(f)), ['owner.png'], 'nothing of View\'s stored');
});

// --- the gateway's pipelines (ruling d-20261210-091722981): a page gone before its answer --------------------------
// Node 24 throws, uncaught (ERR_STREAM_UNABLE_TO_PIPE), when a pipeline starts into a stream already destroyed; Node 22
// only calls back. The owner's post is signed and relayed (signedPost); the instance answers only once the browser's
// connection has closed at the gateway, so the gateway's answer goes to a response already gone.
test('paste e2e page gone: an owner\'s post whose page has gone before the box answers ends quietly at the gateway (its upstream let go, no uncaught error on Node 24), and the gateway still answers', CHROME, async () => {
  const B = await theBox();
  const beta = `beta.${B.host}`;
  const n = B.late.asked.length;
  // the browser's connection, as the gateway's server holds it: found by its port, since Chrome's pages from the
  // tests before may open connections of their own at any time
  const all = sockets.get(B.g.server);
  const c = http.request({ host: '127.0.0.1', port: B.port, agent: false, method: 'POST', path: '/api/thread-say', setHost: false, headers: { host: beta, origin: `http://${beta}`, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', cookie: `devteam_session=${B.owner}` } });
  c.on('error', () => {});
  let localPort = null;
  c.on('socket', (x) => x.once('connect', () => { localPort = x.localPort; }));
  // an answer before the relay is a refusal: kept, for the failure's words
  let early = null;
  c.on('response', (x) => { const b = []; x.on('data', (d) => b.push(d)); x.on('end', () => { early = `${x.statusCode} ${Buffer.concat(b)}`; }); });
  c.end(J({ thread: 't-1', text: 'hello' }));
  await until(() => B.late.asked.length > n || early !== null, 'beta asked: the gateway relayed the post');
  assert.equal(early, null, 'the gateway relayed the post, not answered it');
  const { q, r } = B.late.asked[n];
  assert.ok(q.headers['x-devteam-gateway-sig'], `the owner's turn, signed by the gateway: ${J(Object.keys(q.headers))}`);
  await until(() => localPort !== null && [...all].some((x) => x.remotePort === localPort), 'the browser\'s connection, at the gateway');
  const mine = [...all].filter((x) => x.remotePort === localPort);
  assert.equal(mine.length, 1, 'the browser\'s one connection');
  c.destroy();
  await until(() => mine[0].destroyed && !all.has(mine[0]), 'the gateway saw the browser go');
  // now the box answers, to a response already gone
  r.writeHead(200, { 'content-type': 'application/json' });
  r.write('{"ok":');
  // the gateway lets go of it: the relay's upstream closed, not left open
  await until(() => r.socket === null || r.socket.destroyed || r.destroyed, 'the gateway let go of the upstream answer');
  // and the gateway answers the next request
  const next = await B.at(B.alpha, 'GET', '/api/term/supervisor/screen', { cookie: `devteam_session=${B.owner}`, headers: { 'sec-fetch-site': 'same-origin' } });
  assert.equal(next.status, 200, next.text);
});

test('paste e2e page gone: every pipeline in the gateway goes through its guard (pipeQuiet), none on its own', () => {
  const src = gatewaySource();
  const calls = src.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /\bpipeline\(/.test(l) && !/^\s*\/\//.test(l));
  assert.equal(calls.length, 1, `one pipeline call, in pipeQuiet: ${J(calls)}`);
  const body = src.slice(src.indexOf('function pipeQuiet(src, dest) {'), src.indexOf('\n}\n', src.indexOf('function pipeQuiet(src, dest) {')));
  assert.ok(body.includes('if (dest.destroyed) { src.destroy(); return; }'), `pipeQuiet starts no pipeline into a destroyed stream: ${body}`);
  // each of the eleven sites, its source and destination as they were (spec S30), and no other use
  const SITES = { 'pipeQuiet(ur, res);': 3, 'pipeQuiet(req, up);': 2, 'pipeQuiet(fs.createReadStream(file), res);': 1, 'pipeQuiet(fh.createReadStream(), res);': 1, 'pipeQuiet(up, socket);': 2, 'pipeQuiet(socket, up);': 2 };
  const uses = src.split('\n').map((l) => l.trim()).filter((l) => !l.startsWith('//') && !l.startsWith('function pipeQuiet(')).flatMap((l) => l.match(/\bpipeQuiet\(.*?\);/g) ?? []);
  const counted = {};
  for (const u of uses) counted[u] = (counted[u] ?? 0) + 1;
  assert.deepEqual(counted, SITES, 'pipeQuiet at each of the eleven sites, each (source, destination) as the site had it');
});
