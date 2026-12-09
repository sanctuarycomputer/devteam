// The supervisor's terminal end to end (kit-617; terminal@1, dashboard-shell@3): a real dashboard on a project of its
// own, its supervisor's pane a prompt loop in the test lib's own tmux server (lib/kit.mjs: a private TMUX_TMPDIR, never
// the machine's), and headless Chrome typing into the side panel's Supervisor and Shell tabs: on a laptop, through the
// box's gateway as a signed-in owner and as a View person, and in the hub's frame. Then Back through every tab set,
// the hub's Terminal tab included. Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
// Ports: +0 the hub the dashboards' frame-ancestors name (kit.mjs), +2 the gateway's stand-in hub, +50 the box's dashboard.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PORTS, freePort, kit, startDashboard, until, write } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { termFixture } from './lib/terminal-server-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 };
const J = JSON.stringify;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HUB_HTML = () => cliRead(fs.readFileSync, fs, path.join(kit, 'apps', 'hub', 'index.html'), 'utf8');
// The built hub's other files, as the gateway's asset hook serves the export (kit-1021): a regular
// file under dir, no '..' or NUL, by a type from its extension; else false, and the caller answers.
const BUILD_TYPES = Object.assign(Object.create(null), { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', webp: 'image/webp', woff2: 'font/woff2' });
function serveBuild(s, dir, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return false; }
  const type = BUILD_TYPES[path.extname(rel).slice(1)];
  if (!type || rel.includes('\0') || rel.split('/').includes('..')) return false;
  const file = path.join(dir, rel);
  try { if (!fs.lstatSync(file).isFile()) return false; } catch { return false; }
  s.writeHead(200, { 'content-type': type });
  s.end(cliRead(fs.readFileSync, fs, file));
  return true;
}

// A test's cleanup: one hook, the last step added first (Chrome, then the servers, then the dashboards, then the
// fixture), every step run, each bounded; the first error thrown.
const steps = new WeakMap();
function defer(t, fn) {
  let list = steps.get(t);
  if (!list) {
    list = [];
    steps.set(t, list);
    t.after(async () => {
      let first = null;
      for (const step of [...list].reverse()) {
        let timer;
        const limit = new Promise((_, no) => { timer = setTimeout(() => no(new Error('a cleanup step did not settle in 30 s')), 30000); });
        try { await Promise.race([Promise.resolve().then(step), limit]); } catch (e) { first ??= e; } finally { clearTimeout(timer); }
      }
      if (first) throw first;
    });
  }
  list.push(fn);
}

// The gateway reads its hub port and instance block once, as it loads (as test/gateway-terminal.test.mjs has it):
// set for the import, then put back so the fixture's own commands keep lib/kit.mjs's values.
const GW_HUB = PORTS + 2;
const BOX_DASH = PORTS + 50;
const saved = { hub: process.env.DEVTEAM_HUB_PORT, base: process.env.DEVTEAM_PORT_BASE };
process.env.DEVTEAM_HUB_PORT = String(GW_HUB);
process.env.DEVTEAM_PORT_BASE = String(BOX_DASH);
const G = await import('../cloud/gateway.mjs');
process.env.DEVTEAM_HUB_PORT = saved.hub;
process.env.DEVTEAM_PORT_BASE = saved.base;
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-term-e2e-'));
after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

// ---- the supervisor's pane: a prompt loop ----
// A prompt loop in node, on the pane's own terminal in its usual (cooked) mode: the terminal echoes each key, and each
// line Enter ends is kept in <dir>/lines and answered. Not a shell: the kit never types into a pane at a shell prompt
// (resolvePane), so the loop runs as node, as the terminal tests' stand-ins do. Its prompt is a bare '> ': the kit
// reads it as an empty prompt a held line may go into (paneDraftIn), but not as an agent's input box (paneState reads
// unknown), so the owner's floor is the one for a prompt the kit can't read.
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
  // the pane's whole history, wrapped lines joined
  const history = () => tm(T, ['capture-pane', '-p', '-J', '-S', '-', '-t', pane]).stdout ?? '';
  return { pane, dir, lines, history };
}

// ---- one origin in front of the dashboard, and the hubs that frame it ----
// By Host: 127.0.0.1:<port> and i<n>.localhost:<port> are the dashboard; localhost:<port> is a laptop's hub (hub.html)
// listing the dashboard at 127.0.0.1:<port>; hub.localhost:<port> a box's hub listing it at i<dash>.localhost:<port>,
// with a Terminal page at term.localhost:<port>. Host and Origin are rewritten to the dashboard's, so its guards see
// the same origin the browser does, and its frame-ancestors gain the hubs'. log: every /api/term/* request, its
// start and end; hold.screen: while true, every screen read is held, and answered once it is false again.
async function front(t, dashPort) {
  const log = [];
  const hits = [];
  const hold = { screen: false, waiting: [] };
  let port = 0;
  const hubAnswer = (q, s, box) => {
    const u = new URL(q.url, 'http://x');
    const send = (status, type, body) => { s.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' }); s.end(body); };
    if (u.pathname === '/') return send(200, 'text/html', HUB_HTML());
    if (u.pathname === '/instances.json') return send(200, 'application/json', J({ hub: 1, kit: 'v0.70.0', instances: [{ devteam: 1, name: 'alpha', root: '/srv/alpha', port: box ? dashPort : port, kit: 'v0.70.0', viewer: 1, inbox: 0, threads: { you: 0, waiting: 0, ready: 0 }, fleet: { mode: 'run', workers: 1 }, pulse: null }] }));
    if (u.pathname === '/operator/threads') return send(200, 'application/json', J({ threads: [], operator: { state: 'running', can_start: false, box: false } }));
    if (u.pathname === '/box.json' && box) return send(200, 'application/json', J({ box: 1, terminal: `http://term.localhost:${port}/`, instance: `http://i{port}.localhost:${port}/` }));
    if (q.method === 'GET' && serveBuild(s, path.join(kit, 'apps', 'hub'), u.pathname)) return;
    return send(404, 'application/json', '{}');
  };
  const server = http.createServer((q, s) => {
    const host = String(q.headers.host);
    if (host === `localhost:${port}`) return hubAnswer(q, s, false);
    if (host === `hub.localhost:${port}`) return hubAnswer(q, s, true);
    if (host === `term.localhost:${port}`) { s.writeHead(200, { 'content-type': 'text/html' }); return s.end('<!doctype html><title>Terminal</title><p>the box terminal'); }
    if (host !== `127.0.0.1:${port}` && host !== `i${dashPort}.localhost:${port}`) { s.writeHead(421); return s.end(); }
    const u = new URL(q.url, 'http://x');
    hits.push({ host, method: q.method, path: u.pathname });
    const term = u.pathname.startsWith('/api/term/');
    const headers = { ...q.headers, host: `127.0.0.1:${dashPort}` };
    if (headers.origin === `http://${host}`) headers.origin = `http://127.0.0.1:${dashPort}`;
    const entry = term ? { method: q.method, path: u.pathname, start: Date.now(), end: null, status: null } : null;
    if (entry) log.push(entry);
    const go = () => {
      const up = http.request({ host: '127.0.0.1', port: dashPort, path: q.url, method: q.method, headers }, (r) => {
        const h = { ...r.headers };
        if (h['content-security-policy']) h['content-security-policy'] = String(h['content-security-policy']).replace(/frame-ancestors([^;]*)/, `frame-ancestors$1 http://localhost:${port} http://hub.localhost:${port}`);
        const done = () => { if (entry) { entry.end = Date.now(); entry.status = r.statusCode; } };
        if (term && /\/screen$/.test(u.pathname) && hold.screen) {
          // held whole: the answer is read, then sent once the hold is let go
          const got = [];
          r.on('data', (c) => got.push(c));
          r.on('end', () => hold.waiting.push(() => { done(); s.writeHead(r.statusCode, h); s.end(Buffer.concat(got)); }));
          return;
        }
        s.writeHead(r.statusCode, h);
        r.pipe(s);
        r.on('end', done);
      });
      up.on('error', () => { if (!s.headersSent) { s.writeHead(502); s.end(); } });
      q.pipe(up);
    };
    go();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  defer(t, () => new Promise((r) => { for (const f of hold.waiting.splice(0)) f(); server.closeAllConnections?.(); server.close(() => r()); }));
  const release = () => { hold.screen = false; for (const f of hold.waiting.splice(0)) f(); };
  return { port, lo: `http://127.0.0.1:${port}`, hub: `http://localhost:${port}`, boxHub: `http://hub.localhost:${port}`, inst: `http://i${dashPort}.localhost:${port}`, instHost: `i${dashPort}.localhost:${port}`, log, hits, hold, release };
}

// ---- Chrome ----
async function page(t, chrome, url, size = [1440, 900]) {
  const later = (f) => defer(t, f);
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
  p.soon = async (expr, what, ms = 30000) => {
    const end = Date.now() + ms;
    let err = null;
    for (;;) {
      let v;
      try { v = await p.ev(expr); err = null; } catch (e) { err = e; }
      if (v) return v;
      if (Date.now() > end) assert.fail(`timed out: ${what}${err ? `; last: ${err.message}` : ''}; at ${await p.ev('location.href').catch(() => '?')}`);
      await sleep(50);
    }
  };
  if (url) await p.send('Page.navigate', { url });
  return p;
}
const openBrowser = async (t) => { const c = await openChrome(); defer(t, () => c.close()); return c; };
const DRAWN = "document.readyState === 'complete' && typeof DATA === 'object' && DATA !== null";
// a tab's screen as xterm holds it: its logical lines (a wrapped row joined to the one before), trailing spaces cut
const LINES = (w) => `(() => { const x = TERM.tabs[${J(w)}]?.term; if (!x) return null; const b = x.buffer.active, out = []; for (let i = 0; i < b.length; i++) { const l = b.getLine(i); if (!l) continue; const s = l.translateToString(true); if (l.isWrapped && out.length) out[out.length - 1] += s; else out.push(s); } return out.map((s) => s.replace(/\\s+$/, '')); })()`;
async function focusScreen(p, w) {
  await p.soon(`!!document.querySelector('.term-box[data-term="${w}"] .xterm-helper-textarea') && TERM.tabs[${J(w)}]?.screen?.state === 'live'`, `${w}: xterm drawn, live`);
  await p.click(`.term-box[data-term="${w}"] .term-screen`);
  await p.soon(`document.activeElement?.classList.contains('xterm-helper-textarea')`, `${w}: the screen focused`);
}
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// The page's own fetches (when each started and was answered, and its JSON body), and when each key's echo was first
// drawn: fetch wrapped (the page calls the global at each request), and a watch on xterm's rows that stamps the first
// moment they hold __want.
const WATCH = (w) => `(() => {
  if (window.__f) return true;
  window.__f = [];
  const f0 = window.fetch;
  window.fetch = (u, o) => { const e = { path: new URL(String(u), location.href).pathname, method: (o && o.method) || 'GET', t0: performance.now(), t1: null }; __f.push(e); const r = f0(u, o); r.then((res) => { e.t1 = performance.now(); res.clone().json().then((j) => { e.body = j; }, () => { e.body = null; }); }, () => { e.t1 = performance.now(); e.body = null; }); return r; };
  window.__want = null; window.__seenAt = null;
  const rows = document.querySelector('.term-box[data-term="${w}"] .xterm-rows');
  const look = () => { if (__want !== null && __seenAt === null && rows.textContent.includes(__want)) __seenAt = performance.now(); };
  new MutationObserver(look).observe(rows, { subtree: true, childList: true, characterData: true });
  return true;
})()`;

test("terminal A19: th=supervisor on a real dashboard types into the supervisor's prompt loop; each key's echo comes back in its own key post's answer, with no screen read between; the loop answers the line", CHROME, async (t) => {
  const T = termFixture('e2e-a19');
  defer(t, () => T.done());
  const s = promptLoop(T);
  const { port } = await T.dashboard();
  const fr = await front(t, port);
  const chrome = await openBrowser(t);
  const p = await page(t, chrome, `${fr.lo}/#overview?th=supervisor`);
  await p.soon(DRAWN, 'the dashboard drawn');
  await p.soon(`${LINES('supervisor')}?.includes('>')`, "the loop's prompt on the screen");
  await focusScreen(p, 'supervisor');
  await p.ev(WATCH('supervisor'));
  // every screen read held from here (the front answers none until it is let go): an echo drawn while they are held
  // can only have come in its key post's own answer (the ruling on A19, m-20261130-011203645). The route reads the
  // screen for at most 50 ms after a send (terminal@1; devteam.mjs TERM.SETTLE_MS): an echo the pane draws later
  // isn't in that answer, so for that key alone the reads are let go and the echo waited for by a read, and counted.
  fr.hold.screen = true;
  const keys = 'abcdefghijklmnopqrst';
  const took = [];
  let late = 0;
  for (let i = 0; i < keys.length; i++) {
    const want = `> ${keys.slice(0, i + 1)}`;
    const n0 = await p.ev(`(window.__want = ${J(want)}, window.__seenAt = null, __f.length)`);
    await p.key(keys[i]);
    const POST = `__f.slice(${n0}).filter((e) => e.path === '/api/term/supervisor/keys' && e.method === 'POST')`;
    await p.soon(`${POST}.some((e) => e.body !== undefined)`, `key ${i + 1} (${keys[i]}): its key post answered`, 20000);
    const carried = await p.ev(`(() => { const b = ${POST}[0].body; return !!b && b.taken === true && Array.isArray(b.lines) && b.lines.some((l) => String(l).replace(/\x1b\[[0-9;:]*m/g, '').includes(${J(want)})); })()`);
    if (!carried) {
      late++;
      fr.release();
      await p.soon('window.__seenAt !== null', `key ${i + 1} (${keys[i]}): its echo drawn by a read`, 20000);
      // no read of the page's left out before the hold is set again
      await p.soon(`__f.every((e) => e.path !== '/api/term/supervisor/screen' || e.t1 !== null)`, 'the reads in flight answered');
      fr.hold.screen = true;
      continue;
    }
    await p.soon('window.__seenAt !== null', `key ${i + 1} (${keys[i]}): its echo drawn from its key post's answer`, 20000);
    const r = await p.ev(`(() => { const since = __f.slice(${n0}); return { seenAt: __seenAt, keys: ${POST}, screens: since.filter((e) => e.path === '/api/term/supervisor/screen' && e.t1 !== null && e.t1 <= __seenAt) }; })()`);
    assert.equal(r.keys.length, 1, `key ${i + 1}: one key post`);
    const [k] = r.keys;
    assert.ok(k.t1 !== null && k.t1 <= r.seenAt, `key ${i + 1}: the echo was drawn after its key post was answered`);
    assert.equal(r.screens.length, 0, `key ${i + 1}: no screen read answered between the key and its echo`);
    took.push(r.seenAt - k.t0);
  }
  assert.ok(took.length >= 1, `at least one key's echo came in its own key post's answer (all ${late} came after the route's settle, by a read)`);
  const m = median(took);
  t.diagnostic(`terminal A19: median key post to visible echo ${m.toFixed(1)} ms over ${took.length} keys (target under 300 ms); ${late} of ${keys.length} came after the route's settle, by a read; each: ${took.map((x) => Math.round(x)).join(' ')}`);
  console.log(`terminal A19: median key post to visible echo ${m.toFixed(1)} ms over ${took.length} keys; ${late} late`);
  fr.release();
  await p.key('Enter');
  await p.soon(`${LINES('supervisor')}?.includes(${J(`answer: ${keys}`)})`, "the loop's answer on the screen");
  assert.deepEqual(s.lines(), [keys], 'the loop got the line, once, as typed');
});

test("terminal A20: th=shell opens a window named shell at the project's root; pwd there prints the root; the supervisor's pane never sees it", CHROME, async (t) => {
  const T = termFixture('e2e-a20');
  defer(t, () => T.done());
  const s = promptLoop(T);
  const { port } = await T.dashboard();
  const fr = await front(t, port);
  const chrome = await openBrowser(t);
  const p = await page(t, chrome, `${fr.lo}/#overview?th=shell`);
  await p.soon(DRAWN, 'the dashboard drawn');
  await focusScreen(p, 'shell');
  const shells = () => (tm(T, ['list-panes', '-s', '-t', `=${T.session}`, '-F', '#{window_name}\t#{pane_id}\t#{pane_start_path}']).stdout ?? '').split('\n').filter((l) => l.startsWith('shell\t')).map((l) => l.split('\t'));
  const sh = shells();
  assert.equal(sh.length, 1, 'one window named shell');
  const [, pane, start] = sh[0];
  assert.equal(start, T.root, "the shell's window starts at the project's root");
  assert.notEqual(pane, s.pane, 'the shell is not the supervisor');
  assert.equal(await p.ev("TERM.tabs.shell.screen.pane"), pane, "the tab shows the shell's pane");
  await p.type('pwd');
  await p.key('Enter');
  // the root printed on the shell's pane, or pwd reached the supervisor's
  const shellOut = () => (tm(T, ['capture-pane', '-p', '-J', '-S', '-', '-t', pane]).stdout ?? '').split('\n').map((l) => l.replace(/\s+$/, ''));
  await until(() => shellOut().includes(T.root) || s.lines().length > 0 || s.history().includes('pwd'), 'pwd answered somewhere');
  assert.ok(!s.history().includes('pwd'), "the supervisor's pane never shows pwd");
  assert.deepEqual(s.lines(), [], 'the supervisor got no line');
  assert.ok(shellOut().includes(T.root), `the shell's pane has a line exactly the root: ${J(shellOut().slice(-6))}`);
  // the screen's rows end to end (the tab draws the pane's rows; a long line wraps over two): pwd, then the root
  await p.soon(`${LINES('shell')}?.join('').includes(${J(`pwd${T.root}`)})`, 'pwd printed the root, on the tab');
  assert.equal(shells().length, 1, 'still one shell window');
});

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
  const { publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const cose = new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]);
  const id = crypto.randomBytes(16);
  const cd = Buffer.from(J({ type: 'webauthn.create', challenge: opts.challenge, origin }));
  const len = Buffer.alloc(2); len.writeUInt16BE(id.length);
  const ad = Buffer.concat([sha(opts.rp.id), Buffer.from([0x45]), Buffer.alloc(4), Buffer.alloc(16), len, id, cbor(cose)]);
  return { rawId: u64(id), clientDataJSON: u64(cd), attestationObject: u64(cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]]))) };
}
// every socket a server has, kept, so closing it ends them all (a browser's keep-alive and upgraded ones too)
const sockets = new WeakMap();
const listen = (srv, port) => new Promise((resolve, reject) => {
  const all = new Set();
  sockets.set(srv, all);
  srv.on('connection', (c) => { all.add(c); c.on('close', () => all.delete(c)); });
  srv.once('error', reject);
  srv.listen(port, '127.0.0.1', () => resolve(srv.address().port));
});
const closeAll = (srv) => new Promise((r) => { srv.close(() => r()); for (const c of sockets.get(srv) ?? []) c.destroy(); });
async function box(t, T) {
  const hub = http.createServer((q, s) => { q.resume(); s.writeHead(200, { 'content-type': 'application/json' }); s.end(J({ hub: 1, instances: [{ devteam: 1, name: 'alpha', root: T.root, port: BOX_DASH }] })); });
  await listen(hub, GW_HUB);
  defer(t, () => closeAll(hub));
  const port = await freePort();
  const publicUrl = `http://box.localhost:${port}`;
  const ttydPage = path.join(scratch, `${T.session}-ttyd.html`);
  fs.writeFileSync(ttydPage, "the gateway's copy of ttyd");
  const uploadsDir = path.join(scratch, `${T.session}-uploads`);
  fs.mkdirSync(uploadsDir, { recursive: true, mode: 0o750 });
  const logs = [];
  const dir = path.join(scratch, T.session);
  const g = G.createGateway({ publicUrl, dir, ttydPort: await freePort(), ttydPage, uploadsDir, log: (m) => logs.push(m) });
  await listen(g.server, port);
  defer(t, () => closeAll(g.server));
  const host = `box.localhost:${port}`;
  const at = (h, method, route, { body, cookie = '', headers = {} } = {}) => new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : J(body));
    const hd = { host: h, ...(method === 'POST' ? { origin: `http://${h}`, 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers };
    const r = http.request({ host: '127.0.0.1', port, method, path: route, headers: hd, setHost: false }, (res) => {
      const parts = [];
      res.on('data', (c) => parts.push(c));
      res.on('end', () => { const text = Buffer.concat(parts).toString('utf8'); let json = null; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, headers: res.headers, text, json }); });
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
  return { g, port, host, alpha: `alpha.${host}`, at, owner, view: u64(tok) };
}
// A Chrome with this session's cookie on the instance's name, at its dashboard
async function boxBrowser(t, B, session, hash) {
  const chrome = await openBrowser(t);
  const p = await page(t, chrome, null);
  await p.send('Network.enable');
  const ok = await p.send('Network.setCookie', { name: 'devteam_session', value: session, url: `http://${B.alpha}/`, httpOnly: true });
  assert.equal(ok.success, true, 'the session cookie set');
  return { chrome, p, go: () => p.send('Page.navigate', { url: `http://${B.alpha}/${hash}` }) };
}

test('terminal A21: through the gateway a signed-in owner types into the Supervisor tab and sees the echo; a View person sees neither tab and every /api/term/* request is refused', CHROME, async (t) => {
  const T = termFixture('e2e-a21');
  defer(t, () => T.done());
  const s = promptLoop(T);
  const B = await box(t, T);
  const pubFile = path.join(T.F.base, 'thread-key.pub');
  fs.writeFileSync(pubFile, B.g.threadPublicKey());
  const d = startDashboard(T.root, T.dashEnv({ DEVTEAM_PUBLIC_URL: 'https://box.example.com', DEVTEAM_GATEWAY_THREAD_KEY: pubFile }), ['--port', String(BOX_DASH)]);
  defer(t, () => d.stop());
  await until(() => /dashboard on http/.test(d.out()) || d.p.exitCode !== null, 'the dashboard');
  assert.match(d.out(), /dashboard on http/, d.out().slice(-600));
  await until(async () => (await B.at(B.alpha, 'GET', '/api/term/supervisor/screen', { cookie: `devteam_session=${B.owner}`, headers: { 'sec-fetch-site': 'same-origin' } })).json?.state === 'live', 'the supervisor live through the gateway');

  // the owner: the tab through the gateway, typed into, the echo and the loop's answer drawn
  const O = await boxBrowser(t, B, B.owner, '#overview?th=supervisor');
  await O.go();
  await O.p.soon(DRAWN, "the owner's dashboard drawn");
  await focusScreen(O.p, 'supervisor');
  await O.p.type('hi');
  await O.p.soon(`${LINES('supervisor')}?.includes('> hi')`, "the owner's keys echoed");
  await O.p.key('Enter');
  await O.p.soon(`${LINES('supervisor')}?.includes('answer: hi')`, "the loop's answer, through the gateway");
  assert.deepEqual(s.lines(), ['hi'], 'the owner typed hi');

  // the View person: every route, as their browser would send it, refused by the gateway with why view, and nothing typed
  const tok = (await B.at(B.alpha, 'GET', '/api/term/token', { cookie: `devteam_session=${B.owner}`, headers: { 'sec-fetch-site': 'same-origin' } })).json?.token;
  assert.match(String(tok), /^[0-9a-f]{64}$/, "the owner's token");
  const before = { lines: J(s.lines()), shells: tm(T, ['list-windows', '-t', `=${T.session}`, '-F', '#{window_name}']).stdout };
  for (const [method, route, body] of [
    ['GET', '/api/term/token'], ['GET', '/api/term/supervisor/screen'], ['GET', '/api/term/shell/screen'], ['GET', '/api/term/supervisor/history?before=10&count=5'], ['GET', '/api/term/shell/history?before=10&count=5'],
    ['POST', '/api/term/supervisor/keys', { which: 'supervisor', pane: s.pane, page: 'page-0123456789abcdef', seq: 1, data: '78780d', token: tok }],
    ['POST', '/api/term/shell/open', { which: 'shell', page: 'page-0123456789abcdef', cols: 80, rows: 24, token: tok }],
    ['POST', '/api/term/shell/keys', { which: 'shell', pane: '%1', page: 'page-0123456789abcdef', seq: 1, data: '78780d', token: tok }],
  ]) {
    const r = await B.at(B.alpha, method, route, { cookie: `devteam_session=${B.view}`, body, headers: { 'sec-fetch-site': 'same-origin' } });
    assert.equal(r.status, 403, `View ${method} ${route}: ${r.status} ${r.text}`);
    assert.deepEqual(r.json, { why: 'view' }, `View ${method} ${route}`);
  }
  await sleep(300);
  assert.deepEqual({ lines: J(s.lines()), shells: tm(T, ['list-windows', '-t', `=${T.session}`, '-F', '#{window_name}']).stdout }, before, "nothing the View person sent was typed, and no shell was made");
  // and their page: neither tab, and every /api/term/* request it made refused
  const V = await boxBrowser(t, B, B.view, '#overview?th=inbox');
  await V.go();
  await V.p.soon(DRAWN, "the View person's dashboard drawn");
  await V.p.soon('TERM.pending === false', 'the token asked');
  assert.equal(await V.p.ev('TERM.why'), 'view', 'the page was told why: view');
  // kit-712: the bar is Inbox | Terminal; with the terminal refused it holds Inbox alone (Terminal hidden, as Supervisor and Shell were)
  assert.deepEqual(await V.p.ev(`[...document.querySelectorAll('#th-tabs [role=tab]')].map((b) => b.dataset.tab)`), ['inbox'], 'neither terminal tab');
  const asked = await V.p.ev(`performance.getEntriesByType('resource').filter((e) => new URL(e.name).pathname.startsWith('/api/term/')).map((e) => [new URL(e.name).pathname, e.responseStatus])`);
  assert.ok(asked.length >= 1, 'the page asked for a token');
  for (const [route, status] of asked) assert.equal(status, 403, `${route}: refused`);
});

test("terminal A21b: while the owner's line is half typed, a thread turn for the supervisor is held and joins nothing; after Enter it goes in; a terminal tab in a hidden hub frame stops polling", CHROME, async (t) => {
  const T = termFixture('e2e-a21b');
  defer(t, () => T.done());
  const s = promptLoop(T);
  const { port } = await T.dashboard();
  const fr = await front(t, port);
  const chrome = await openBrowser(t);
  const p = await page(t, chrome, `${fr.lo}/#overview?th=supervisor`);
  await p.soon(DRAWN, 'the dashboard drawn');
  await focusScreen(p, 'supervisor');
  await p.type('half a l');
  await p.soon(`${LINES('supervisor')}?.includes('> half a l')`, "the owner's half line on the screen");
  await until(() => /^\d+ open$/.test((tm(T, ['display', '-p', '-t', s.pane, '#{@devteam-owner-floor}']).stdout ?? '').trim()), "the owner's floor open on the pane");
  // a thread turn for the supervisor, from the owner's own command line
  const r = T.run(['thread', 'new', 'A turn for the supervisor'], {});
  assert.equal(r.status, 0, `${r.err}\n${r.out}`);
  const heldDir = path.join(T.root, 'docs/devteam/run/held');
  const heldNow = () => { const out = []; const walk = (dd) => { let es = []; try { es = fs.readdirSync(dd, { withFileTypes: true }); } catch { return; } for (const e of es) if (e.isDirectory()) walk(path.join(dd, e.name)); else if (e.name.endsWith('.json')) out.push(path.join(dd, e.name)); }; walk(heldDir); return out; };
  await until(() => heldNow().length === 1, 'the turn held in run/held/');
  // the supervisor's tick runs while the line is open: it flushes nothing
  const tick = () => { const x = T.run(['accounts-tick'], { DEVTEAM_ROLE: 'supervisor', DEVTEAM_CSWAP: 'off' }); assert.equal(x.status, 0, x.err); };
  tick();
  await sleep(500);
  assert.deepEqual(s.lines(), [], 'nothing reached the loop');
  assert.ok((await p.ev(LINES('supervisor'))).includes('> half a l'), "the owner's line is as they typed it");
  assert.ok(!s.history().replace('> half a l', '').includes('half a l') && s.history().split('\n').filter((l) => l.startsWith('> half a l')).every((l) => l.trimEnd() === '> half a l'), 'nothing joined the owner\'s line on the pane');
  await p.key('Enter');
  await until(() => s.lines().length >= 1, "the owner's line sent");
  assert.equal(s.lines()[0], 'half a l', "the owner's line, as typed, alone");
  // once the floor is let go, the next tick puts the held turn in
  // each tick a second apart, for at most a minute (the floor goes 3 s after the Enter, S7)
  for (const end = Date.now() + 60000; s.lines().length < 2; await sleep(1000)) {
    if (Date.now() > end) assert.fail(`the held turn typed after the owner pressed Enter: the loop has ${J(s.lines())}`);
    tick();
  }
  assert.equal(s.lines().length, 2, 'one more line');
  assert.match(s.lines()[1], /^\[devteam /, "the kit's line, after the owner's");
  assert.deepEqual(heldNow(), [], 'nothing left held');

  // the hub's frame: the tab polls while its project is shown, and stops once the hub says it is hidden
  const h = await page(t, chrome, `${fr.hub}/#alpha/overview?th=supervisor`);
  await h.soon(`document.readyState === 'complete' && typeof select === 'function' && document.querySelectorAll('#tabs [role=tab]').length === 2`, 'the hub drawn');
  const reads = () => fr.log.filter((e) => e.path === '/api/term/supervisor/screen').length;
  await p.close();
  const tabSel = (name) => `[...document.querySelectorAll('#tabs [role=tab]')].find((x) => x.textContent.startsWith(${J(name)}))`;
  await h.soon(`${tabSel('alpha')}?.getAttribute('aria-selected') === 'true'`, "alpha's tab selected");
  const r0 = reads();
  await until(() => reads() - r0 >= 3, 'the framed tab polls');
  await h.click(`#${await h.ev(`${tabSel('Overview')}.id`)}`);
  await h.soon(`${tabSel('Overview')}.getAttribute('aria-selected') === 'true'`, 'the Overview chosen');
  // the read in flight as the hub hid it answered first; then 5 s, over twice the slowest poll (2 s)
  await sleep(600);
  const r1 = reads();
  await sleep(5000);
  assert.equal(reads() - r1, 0, 'no screen reads while the frame is hidden');
  await h.click(`#${await h.ev(`${tabSel('alpha')}.id`)}`);
  await until(() => reads() - r1 >= 3, 'polling again once alpha is shown');
});

test("terminal A22: from a cold load Back walks a page's tab, the panel's tab, Supervisor and Shell, a file peek and its Raw tab in reverse; on a box the hub's Terminal tab Backs to its project", CHROME, async (t) => {
  const T = termFixture('e2e-a22');
  defer(t, () => T.done());
  promptLoop(T);
  const { port } = await T.dashboard();
  const fr = await front(t, port);
  const chrome = await openBrowser(t);
  const p = await page(t, chrome, `${fr.lo}/#loop?th=inbox`);
  await p.soon(`${DRAWN} && document.body.classList.contains('threads-open')`, 'Self Improvement, the panel on its Inbox');
  const FILE = 'docs/devteam/governance/quality.md';
  const sel = (root, hook = 'data-tab') => `(document.querySelector(${J(`${root} [${hook}][aria-selected="true"]`)})?.getAttribute(${J(hook)}) ?? null)`;
  const VIEW = "(() => { const b = document.getElementById('drawer-body'); const raw = b?.querySelector('pre[data-md=\"raw\"]'), md = b?.querySelector('.md[data-md=\"rendered\"]'); return raw && md ? (raw.hidden ? '' : 'raw') + (md.hidden ? '' : 'rendered') : 'none'; })()";
  const now = () => p.ev(`({ lt: ${sel('#loop')}, th: ${sel('#th-tabs')}, thf: ${sel('#th-pane', 'data-thf')}, peek: peekIsOpen(), view: peekIsOpen() ? ${VIEW} : 'closed' })`);
  const click = (q) => p.ev(`document.querySelector(${J(q)}).click(), true`);
  const states = [await now()];
  const len0 = await p.ev('history.length');
  // each choice, as the owner makes it: a click on the tab (a peek by its address, as a link to the file opens it)
  const steps = [
    ['the page tab: Orient', () => click('#loop [data-tab="orient"]'), (x) => x.lt === 'orient'],
    // kit-712: the panel's tab set is Inbox | Terminal and its sub tab bar Terminal's Supervisor | Shell (Open and
    // Resolved became the Inbox filter, a segmented control); thf is read from that sub bar. Terminal is drawn once
    // the terminal token is answered, so its click waits for it.
    ['the panel tab: Terminal', () => p.soon(`!!document.querySelector('#th-tabs [data-tab="terminal"]')`, 'the Terminal tab drawn').then(() => click('#th-tabs [data-tab="terminal"]')), (x) => x.th === 'terminal' && x.thf === 'supervisor'],
    ['Shell', () => click('#th-pane [data-thf="shell"]'), (x) => x.thf === 'shell'],
    ['a file peek', () => p.ev(`location.hash = ${J(`#file?path=${encodeURIComponent(FILE)}`)}, true`), (x) => x.peek && x.view === 'rendered'],
    ['its Raw tab', () => click('#drawer-body [data-mdview="raw"]'), (x) => x.view === 'raw'],
  ];
  for (const [what, act, done] of steps) {
    await act();
    const end = Date.now() + 20000;
    let x;
    for (;;) { x = await now(); if (done(x)) break; if (Date.now() > end) assert.fail(`${what}: ${J(x)}`); await sleep(100); }
    states.push(x);
  }
  assert.equal(await p.ev('history.length'), len0 + steps.length, 'each choice one history entry');
  for (let i = steps.length - 1; i >= 0; i--) {
    await p.ev('history.back()');
    const want = states[i];
    const end = Date.now() + 20000;
    let x;
    for (;;) { x = await now(); if (J(x) === J(want)) break; if (Date.now() > end) assert.fail(`Back from ${steps[i][0]}: ${J(x)}, not ${J(want)}`); await sleep(100); }
  }
  assert.equal(await p.ev('location.hash'), '#loop?th=inbox', 'Back to the cold load');

  // the box's hub: a project's tab, then the Terminal tab; Back returns to the project, its frame as it was
  const h = await page(t, chrome, `${fr.boxHub}/#overview`);
  await h.soon(`document.readyState === 'complete' && typeof select === 'function' && document.querySelectorAll('#tabs [role=tab]').length === 3`, "the box's hub drawn");
  const tabSel = (name) => `[...document.querySelectorAll('#tabs [role=tab]')].find((x) => x.textContent.startsWith(${J(name)}))`;
  const isOn = (name) => `${tabSel(name)}?.getAttribute('aria-selected') === 'true'`;
  const press = async (name) => h.click(`#${await h.ev(`${tabSel(name)}.id`)}`);
  await press('alpha');
  await h.soon(isOn('alpha'), "alpha's tab");
  // the frame is another site's, in a process of its own: what it does is read from what reaches the front
  const at = (f) => fr.hits.filter((x) => x.host === fr.instHost && f(x)).length;
  await until(() => at((x) => x.path === '/api/term/token') > 0, "alpha's dashboard running in its frame (it asks for its terminal token)");
  const loads = at((x) => x.method === 'GET' && x.path === '/');
  assert.equal(loads, 1, "alpha's page loaded once");
  const len1 = await h.ev('history.length');
  await press('Terminal');
  await h.soon(`${isOn('Terminal')} && location.hash === '#terminal'`, 'the Terminal tab');
  assert.equal(await h.ev('history.length'), len1 + 1, 'the Terminal chosen: one entry');
  await h.ev('history.back()');
  await h.soon(isOn('alpha'), "Back: alpha's tab again");
  const back = await h.ev('[location.hash, JSON.stringify(history.state)]');
  assert.deepEqual(JSON.parse(back[1]), { hub: 1, key: 'alpha' }, `Back: alpha's marked entry (${back[0]})`);
  await sleep(500);
  assert.equal(at((x) => x.method === 'GET' && x.path === '/'), loads, "alpha's frame as it was, not loaded again");
  assert.equal(await h.ev(`document.querySelectorAll('#frames iframe').length`), 2, "one frame for alpha, one for the Terminal");
});
