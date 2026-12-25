// Who else is here (kit-635, dashboard-shell@6): the shell block's one presence client, which both the
// dashboard page and the hub page start. A37 runs the object in vm against a fake socket class, with
// its timers, location, window and document the test's own: one socket to /presence, here after
// welcome, every callback called inside the socket's message handler, bad messages ignored, send only
// while live, and the backoff 1, 2, 4, 8, 16, 30, 30 s, back to 1 s after a welcome. The rest run the
// real pages in headless Chrome behind a front of the test's own, as test/presence-pages.test.mjs's:
// every request goes to the real dashboard (or its hub), and the /presence upgrade to the contract's fake
// relay (test/lib/presence-fake.mjs), which the front can drop, or refuse with a 403. A fake person
// (an openPresence client with a person header) reads the page's `at` from the people it is sent:
// built from the head (A17a), sent again on a hash change (A17b), the hub's (A17d), a viewer's (A17e).
// A17c is the reconnect and its backoff as the front sees the attempts; A20 the page off the socket:
// faces greyed with "Reconnecting" while the polls go on (A20a), closed after 60 s hidden (shortened to
// 300 ms by an init script) and back when shown (A20b), and nothing drawn when refused from the start
// (A20c).
//
// Ports: +14 the fleet's hub, +15..39 its instance base (the dashboard is pinned on a free port, the
// hub's list scans the base). Every test file claims a block of its own (lib/ports.mjs), so no other
// file's offsets can collide; +14/15 are also used by no other test file, and the popover and frame
// files take +16/17 and +18/19.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { hashPart, openPresence, startPresenceFake } from './lib/presence-fake.mjs';
import { dashboardOnFreePort, PORTS, threadsFixture } from './lib/kit.mjs';
import { landArtifact, POLL_FAST, VIEWER_MOCK } from './lib/dashboard-page.mjs';
import { cliRead } from './lib/cli-source.mjs';

const HUB = PORTS + 14;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 30000) {
  const end = Date.now() + ms;
  for (;;) {
    let v;
    try { v = await fn(); } catch { v = false; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out after ${ms} ms: ${what}`);
    await sleep(20);
  }
}
// A value read until it equals `want`; past `ms`, the last value read is asserted equal, so the failure is its diff.
async function untilEq(read, want, what, ms = 8000) {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    try { last = await read(); } catch (e) { last = `unreadable: ${e.message}`; }
    if (JSON.stringify(last) === JSON.stringify(want)) return last;
    if (Date.now() > end) assert.deepEqual(last, want, what);
    await sleep(50);
  }
}

// ---- one fleet, its dashboard and the dashboard's hub, on a HOME of the test's own ----
let fixture = null;
function fleet() {
  fixture ??= (async () => {
    const F = threadsFixture('presence-faces');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'presence-faces-home-'));
    // DEVTEAM_BOX=off with a HOME of its own: the hub keeps its threads with the operator under this HOME
    const env = { ...F.env({}), HOME: home, DEVTEAM_BOX: 'off', DEVTEAM_HUB_PORT: String(HUB), DEVTEAM_PORT_BASE: String(HUB + 1), DEVTEAM_HUB_RETRY_MS: '500' };
    for (const k of ['DEVTEAM_SUPERVISOR', 'DEVTEAM_PUBLIC_URL', 'TMUX', 'TMUX_PANE']) delete env[k];
    const { dash, port } = await dashboardOnFreePort(F.old, env);
    await until(async () => (await fetch(`http://127.0.0.1:${HUB}/instances.json`)).ok, 'the hub listening', 60000);
    return { F, dash, port, home };
  })();
  return fixture;
}
// the fleet starts before the first test and under its own bound, as presence-pages gives its first
// test 240 s: a dashboard's start (up to 2 min) and the hub's (up to 60 s) on a loaded runner
before(() => (canDrive ? fleet() : null), { timeout: 240000 });
const fronts = new Set();
let chromeP = null;
const browser = () => (chromeP ??= openChrome());
after(async () => {
  for (const f of fronts) f.close();
  if (chromeP) await (await chromeP).close();
  if (!fixture) return;
  const { F, dash, home } = await fixture;
  await dash.stop();
  F.done();
  fs.rmSync(home, { recursive: true, force: true });
});

// ---- the front ----
// Every request and upgrade to `target`, but /presence, which is piped to the fake on `fakePort`; with
// none, or while `refuse` is true, it is answered 403 before any upgrade. drop() destroys every piped
// /presence socket, both ends. upgrades: each /presence attempt, with when it came (ms) and what it got.
// dataReads: how many /api/data requests went through.
async function front(target, fakePort = null) {
  const headersFor = (raw, port) => {
    const out = [];
    for (let i = 0; i < raw.length; i += 2) {
      const k = raw[i].toLowerCase();
      if (k === 'host') continue;
      out.push([raw[i], k === 'origin' ? `http://127.0.0.1:${port}` : raw[i + 1]]);
    }
    return [['Host', `127.0.0.1:${port}`], ...out];
  };
  const sockets = new Set();
  const f = { refuse: false, upgrades: [], dataReads: 0, piped: new Set() };
  const server = http.createServer((req, res) => {
    if (req.url.split('?')[0] === '/api/data') f.dataReads += 1;
    const headers = {};
    for (const [k, v] of headersFor(req.rawHeaders, target)) headers[k] = v;
    const up = http.request({ host: '127.0.0.1', port: target, method: req.method, path: req.url, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => { try { res.writeHead(502); res.end(); } catch {} });
    req.pipe(up);
  });
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    const isPresence = req.url.split('?')[0] === '/presence';
    if (isPresence) {
      const row = { at: Date.now(), status: null };
      f.upgrades.push(row);
      if (f.refuse || !fakePort) { row.status = 'refused 403'; return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); }
      row.status = 'piped';
    }
    const port = isPresence ? fakePort : target;
    const lines = [`${req.method} ${req.url} HTTP/1.1`, ...headersFor(req.rawHeaders, port).map(([k, v]) => `${k}: ${v}`), '', ''];
    const up = net.connect({ host: '127.0.0.1', port }, () => { up.write(lines.join('\r\n')); if (head.length) up.write(head); up.pipe(socket); socket.pipe(up); });
    up.on('error', () => socket.destroy());
    socket.on('close', () => up.destroy());
    if (isPresence) {
      const cut = () => { socket.destroy(); up.destroy(); };
      f.piped.add(cut);
      socket.on('close', () => f.piped.delete(cut));
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  f.port = server.address().port;
  f.drop = () => { for (const cut of [...f.piped]) cut(); };
  f.close = () => { for (const s of sockets) s.destroy(); server.close(); };
  fronts.add(f);
  return f;
}

// ---- a page, and the people beside it ----
// hidden: document.visibilityState is the test's (window.__setVis); shortHide: a setTimeout of exactly
// 60000 ms (the 60 s hidden close) waits 300 ms.
const HIDDEN = "(() => { Object.defineProperty(document, 'visibilityState', { get: () => window.__vis ?? 'visible', configurable: true }); window.__setVis = (v) => { window.__vis = v; document.dispatchEvent(new Event('visibilitychange')); }; })();";
const SHORT_HIDE = '(() => { const st = window.setTimeout; window.setTimeout = function (f, ms, ...a) { return st.call(this, f, ms === 60000 ? 300 : ms, ...a); }; })();';
async function page(chrome, url, { width = 1200, height = 800, hidden = false, shortHide = false, init = [] } = {}) {
  const p = await chrome.newPage();
  // kit-1764: an artifact lets the dashboard behind the front frame it, not the front, so Chrome refuses it here, as it
  // does on the old page; the tree's harness fails a test on any refusal, so this one is taken, and A17e's
  // preview's: its lens, on the first free port of the relays' default range
  p.spare((v) => v.directive === 'frame-ancestors' && (v.blocked === `${new URL(url).origin}/` || (url.includes('/view/preview/') && /^http:\/\/127\.0\.0\.1:48\d\d\/$/.test(v.blocked))));
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  for (const source of [hidden && HIDDEN, shortHide && SHORT_HIDE, ...init].filter(Boolean)) await p.send('Page.addScriptToEvaluateOnNewDocument', { source });
  await p.send('Page.navigate', { url });
  return p;
}
// the tab closed, so its socket goes with it
async function shut(p) {
  try { await p.send('Page.navigate', { url: 'about:blank' }); } catch {}
  p.send('Page.close').catch(() => {});
  await sleep(50);
  p.close();
}
const NONE = { page: null, tab: null, peek: null, art: null, thread: null };
// A fake person: an openPresence client with a person header, here at `at`, answering every ping.
async function person(fake, { id, name, level = 'full', at = {}, visible = true }) {
  const headers = { 'x-devteam-person': `${id};name=${encodeURIComponent(name)}` };
  if (level === 'view') headers['x-devteam-level'] = 'view';
  const c = await openPresence(fake.url, { headers });
  assert.equal(c.status, 101, `${name} connected to the fake`);
  c.say = (a, v = visible) => c.send({ t: 'here', at: { ...NONE, ...a }, visible: v });
  c.say(at);
  let answered = 0;
  const pong = setInterval(() => { const n = c.messages.filter((m) => m.t === 'ping').length; for (; answered < n; answered++) c.send({ t: 'pong' }); }, 250);
  pong.unref();
  c.closed.then(() => clearInterval(pong));
  await c.next((m) => m.t === 'people', 5000);
  return c;
}
// the latest people a client was sent, and the page's (owner's) connections in it
const peopleOf = (c) => [...c.messages].reverse().find((m) => m.t === 'people')?.people ?? [];
const ownerConns = (c) => peopleOf(c).find((x) => x.id === 'owner')?.conns ?? [];
const ownerAt = (c) => ownerConns(c).map((x) => x.at);
const ownerLive = (fake) => fake.stats().filter((s) => s.id === 'owner' && s.here);

// ---- A37: the object in vm ----
// kit-1764: the page is the apps' now. Its devteam-shell-js block is the app's shell (lib-dist/shared/shell/shell.js)
// and its presence client (lib-dist/shared/presence/index.js), wired as the app's views wire it: APP_BLOCK
// joins them into one script whose top level declares the block's presence names, so it runs in vm as the block did
const LIB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'dashboard', 'lib-dist');
const lib = (...p) => fs.readFileSync(path.join(LIB, ...p), 'utf8').replace(/^export /gm, '');
const PRES_NAMES = ['PRESENCE_TABS', 'presenceHash', 'presenceAt', 'presenceWords', 'presenceGo', 'presenceFaces', 'presence'];
const APP_BLOCK = () => `${lib('shared', 'shell', 'shell.js')}\nconst SHELL_WIRED = { escHtml, parseHead, headFor, shellPages };\nconst { ${PRES_NAMES.join(', ')} } = (() => {\n${lib('shared', 'presence', 'index.js')}\nwirePresence(SHELL_WIRED);\nreturn { ${PRES_NAMES.join(', ')} };\n})();`;
const plain = (x) => JSON.parse(JSON.stringify(x ?? null));

test('presence A37: in vm, the presence object opens one socket, says here after welcome, calls back inside the handler, ignores bad messages, and backs off 1 to 30 s', () => {
  const JS = APP_BLOCK();
  const ROUTES_SRC = lib('lib', 'shell-routes.js');
  // the fake socket: what it was opened on and sent; emit() calls its listeners with inHandler true
  let inHandler = false;
  const sockets = [];
  class FakeSocket {
    constructor(url) { this.url = String(url); this.sent = []; this.on = {}; this.readyState = 0; sockets.push(this); }
    addEventListener(type, fn) { (this.on[type] ??= []).push(fn); }
    removeEventListener(type, fn) { this.on[type] = (this.on[type] ?? []).filter((x) => x !== fn); }
    send(s) { this.sent.push(String(s)); }
    close() { this.closedByPage = true; this.readyState = 2; }
    emit(type, extra = {}) {
      if (type === 'open') this.readyState = 1;
      if (type === 'close') this.readyState = 3;
      const ev = { type, target: this, ...extra };
      inHandler = true;
      try { for (const fn of this.on[type] ?? []) fn.call(this, ev); } finally { inHandler = false; }
    }
  }
  Object.assign(FakeSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  // timers kept, fired by hand
  const timers = [];
  let tid = 0;
  const setT = (fn, ms = 0) => { timers.push({ id: ++tid, fn, ms: Number(ms) || 0, done: false }); return tid; };
  const clearT = (id) => { const t = timers.find((x) => x.id === id); if (t) t.done = true; };
  const doc = { visibilityState: 'visible', hidden: false, addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null };
  const ctx = {
    URLSearchParams, document: doc, console,
    location: { hash: '#board', protocol: 'http:', host: 'h', hostname: 'h', origin: 'http://h', pathname: '/', search: '', href: 'http://h/#board' },
    setTimeout: setT, clearTimeout: clearT, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: (fn) => { fn(0); return 0; }, cancelAnimationFrame() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} }),
    addEventListener() {}, removeEventListener() {},
  };
  // the window is the context itself, its own parent: not framed
  Object.assign(ctx, { window: ctx, parent: ctx, top: ctx, self: ctx });
  const c = vm.createContext(ctx);
  vm.runInContext(`${JS}\n${ROUTES_SRC}\n;globalThis.S = { presence: typeof presence !== 'undefined' ? presence : undefined, presenceFaces: typeof presenceFaces !== 'undefined' ? presenceFaces : undefined, SHELL_ROUTES };`, c);
  const { presence: P, SHELL_ROUTES } = c.S;
  assert.equal(typeof P, 'object', 'the shell block declares a presence object');

  const got = { changed: [], live: [], drop: 0, people: [], move: [] };
  P.onChanged(() => got.changed.push({ inHandler }));
  P.onLive((x) => got.live.push(plain(x)));
  P.onDrop(() => { got.drop += 1; });
  P.onPeople((l) => got.people.push(plain(l)));
  P.onMove((m) => got.move.push(plain(m)));
  P.start({ routes: SHELL_ROUTES, socket: FakeSocket });
  assert.equal(sockets.length, 1, 'start opens one socket');
  let ws = sockets[0];
  assert.equal(ws.url, 'ws://h/presence');
  const sent = (w = ws) => w.sent.map((s) => JSON.parse(s));
  const say = (w, m) => w.emit('message', { data: typeof m === 'string' ? m : JSON.stringify(m) });

  ws.emit('open');
  say(ws, { t: 'welcome', presence: 1, you: { id: 'owner', conn: 'c1' } });
  assert.deepEqual(got.live, [{ again: false }], 'welcome calls onLive({ again: false })');
  const heres = () => sent().filter((m) => m.t === 'here');
  assert.ok(heres().length >= 1, 'a here after welcome');
  assert.equal(heres().at(-1).at.page, 'board', 'its at from the head');

  say(ws, { t: 'changed' });
  assert.deepEqual(got.changed, [{ inHandler: true }], 'changed calls onChanged inside the message handler');
  const mv = { t: 'move', id: 'ann', conn: 'c2', a: { k: 'page', x: 0.5, y: 0.25 } };
  say(ws, mv);
  assert.deepEqual(got.move, [mv], 'a server move calls onMove with it');
  const list = [{ id: 'ann', name: 'Ann Lee', level: 'full', conns: [{ conn: 'c2', at: { ...NONE, page: 'board' }, visible: true }] }];
  say(ws, { t: 'people', people: list });
  assert.deepEqual(got.people, [list], 'people calls onPeople with the list');
  say(ws, { t: 'ping' });
  assert.deepEqual(sent().at(-1), { t: 'pong' }, 'ping is answered with pong');

  const calls = () => JSON.stringify([got.changed.length, got.live.length, got.drop, got.people.length, got.move.length]);
  const before = calls();
  for (const bad of ['not json', '{}', JSON.stringify({ t: 'people', people: 5 })]) assert.doesNotThrow(() => say(ws, bad), `${bad} throws nothing`);
  assert.equal(calls(), before, 'non-JSON, no t, and a people that is no list call nothing');

  assert.equal(P.send({ t: 'move', a: null }), true, 'send while live');
  assert.deepEqual(sent().at(-1), { t: 'move', a: null }, 'the move written as given');
  P.setAt({ thread: 'q-1' });
  assert.equal(heres().at(-1).at.thread, 'q-1', 'setAt sends a here with the thread');

  ws.emit('close', { code: 1006 });
  assert.equal(got.drop, 1, 'a close calls onDrop');
  assert.equal(P.send({ t: 'move', a: null }), false, 'send after the close: false');

  // the reconnect: each timer fired in turn until one opens a new socket; its delay is the backoff
  const delays = [];
  const next = () => {
    const n = sockets.length;
    for (const t of timers.filter((x) => !x.done)) {
      t.done = true;
      t.fn();
      if (sockets.length > n) { delays.push(t.ms); return sockets.at(-1); }
    }
    return assert.fail(`no timer opened a new socket after ${delays.length} reconnects`);
  };
  ws = next();
  for (let i = 0; i < 6; i++) { ws.emit('close', { code: 1006 }); ws = next(); }
  assert.deepEqual(delays, [1000, 2000, 4000, 8000, 16000, 30000, 30000], 'seven closes with no welcome between: 1, 2, 4, 8, 16, 30, 30 s');
  ws.emit('open');
  say(ws, { t: 'welcome', presence: 1, you: { id: 'owner', conn: 'c9' } });
  assert.deepEqual(got.live.at(-1), { again: true }, 'a welcome after a drop calls onLive({ again: true })');
  ws.emit('close', { code: 1006 });
  ws = next();
  assert.equal(delays.at(-1), 1000, 'after a welcome the backoff is back to 1 s');

  // the faces' attributes (final-1 F1, F2, F4): each face and +n opens a dialog, closed when drawn; +n named by
  // its count; a hostile id and name escaped in every attribute
  const PF = c.S.presenceFaces;
  assert.equal(typeof PF, 'function', 'the shell block declares presenceFaces');
  const AT = { page: 'goals', tab: null, peek: null, art: null, thread: null };
  const one = (id, name) => ({ id, name, level: 'full', conns: [{ conn: `c-${id}`, at: AT, visible: true }] });
  const five = ['a', 'b', 'c', 'd', 'e'].map((x) => one(x, x.toUpperCase()));
  const plus1 = PF(five, { max: 4 });
  assert.match(plus1, /<span class="pres-more"[^>]* aria-haspopup="dialog" aria-expanded="false"[^>]*>\+1<\/span>/, '+n opens a dialog, closed when drawn');
  assert.match(plus1, /<span class="pres-more"[^>]* aria-label="1 more person"[^>]*>\+1<\/span>/, '+1 is named "1 more person"');
  assert.match(PF([...five, one('f', 'F')], { max: 4 }), /<span class="pres-more"[^>]* aria-label="2 more people"[^>]*>\+2<\/span>/, '+2 is named "2 more people"');
  const faceTags = plus1.match(/<span class="pres-face[^>]*>/g) ?? [];
  assert.equal(faceTags.length, 4, 'four faces');
  for (const f of faceTags) assert.ok(f.includes(' aria-haspopup="dialog"') && f.includes(' aria-expanded="false"'), `a face opens a dialog, closed when drawn: ${f}`);
  const BAD = 'x"\'><img src=x onerror=1>';
  const hostile = PF([one(BAD, BAD)], {});
  assert.ok(!hostile.includes('<img'), `no raw markup from a hostile id and name: ${hostile}`);
  const esc = 'x&quot;&#39;&gt;&lt;img src=x onerror=1&gt;';
  for (const a of ['data-face', 'aria-label', 'title']) assert.ok(hostile.includes(` ${a}="${esc}"`), `${a} escaped: ${hostile}`);
});

// ---- A17: the page's `at`, from the head, as a fake person sees it ----
let tn = 0;
const newThread = (F, words) => F.owner(['thread', 'new', '--title', `Faces ${++tn}`, '--', words]).split('\n')[0];

test('presence A17a: the page says here with at from the head: page, tab, a file peek without its view, an artifact as art, the thread open; one connection', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 }, async (t) => {
  const { F, port } = await fleet();
  const fake = await startPresenceFake();
  t.after(() => fake.close());
  const fr = await front(port, fake.port);
  const ann = await person(fake, { id: 'ann', name: 'Ann Lee', at: { page: 'overview' } });
  t.after(() => ann.close());
  const T = newThread(F, 'which spot is this?');
  const chrome = await browser();
  const file = encodeURIComponent('file?path=project/notes/a+file.md&view=raw');
  const cases = [
    ['#board?p=ticket/kit-1', { ...NONE, page: 'board', peek: 'ticket/kit-1' }],
    ['#goals/met', { ...NONE, page: 'goals', tab: 'met' }],
    // URLSearchParams reads the head's + as a space and writes it back as +: the head without view
    [`#library?p=${file}`, { ...NONE, page: 'library', peek: hashPart('file?path=project%2Fnotes%2Fa+file.md') }],
    ['#library?p=artifact/main/example', { ...NONE, page: 'library', art: 'example@main' }],
    [`#board?t=${T}`, { ...NONE, page: 'board', thread: T }],
  ];
  const p = await page(chrome, `http://127.0.0.1:${fr.port}/${cases[0][0]}`);
  t.after(() => shut(p));
  for (const [i, [head, want]] of cases.entries()) {
    if (i) await p.ev(`location.hash = ${JSON.stringify(head)}`);
    await untilEq(() => ownerAt(ann), [want], `${head}: one owner connection, its at`);
  }
});

test('presence A17b: a hash change sends a new here', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { port } = await fleet();
  const fake = await startPresenceFake();
  t.after(() => fake.close());
  const fr = await front(port, fake.port);
  const ann = await person(fake, { id: 'ann', name: 'Ann Lee', at: { page: 'overview' } });
  t.after(() => ann.close());
  const p = await page(await browser(), `http://127.0.0.1:${fr.port}/#board`);
  t.after(() => shut(p));
  await untilEq(() => ownerAt(ann).map((a) => a.page), ['board'], 'the page here on board');
  await p.ev("location.hash = '#goals'");
  await untilEq(() => ownerAt(ann).map((a) => a.page), ['goals'], 'a new here after the hash change, on goals', 5000);
});

test('presence A17c: after a drop the page reconnects within 3 s, and while refused backs off 1, 2, 4 s', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { port } = await fleet();
  const fake = await startPresenceFake();
  t.after(() => fake.close());
  const fr = await front(port, fake.port);
  const p = await page(await browser(), `http://127.0.0.1:${fr.port}/#board`);
  t.after(() => shut(p));
  await until(() => ownerLive(fake).length === 1, 'the page here');
  const first = ownerLive(fake)[0].conn;
  fr.drop();
  await until(() => ownerLive(fake).some((s) => s.conn !== first), 'a new connection within 3 s of the drop', 3000);
  fr.refuse = true;
  const mark = fr.upgrades.length;
  fr.drop();
  await until(() => fr.upgrades.length - mark >= 3, 'three attempts after the drop, each refused', 15000);
  const at = fr.upgrades.slice(mark).map((u) => u.at);
  assert.ok(at[1] - at[0] >= 1500, `the second attempt ${at[1] - at[0]} ms after the first (at least 1.5 s; the backoff's 2 s)`);
  assert.ok(at[2] - at[1] >= 3000, `the third attempt ${at[2] - at[1]} ms after the second (at least 3 s; the backoff's 4 s)`);
});

test('presence A17d: the hub page says here with page hub and the other parts null', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  await fleet();
  const fake = await startPresenceFake();
  t.after(() => fake.close());
  const fr = await front(HUB, fake.port);
  const ann = await person(fake, { id: 'ann', name: 'Ann Lee', at: { page: 'overview' } });
  t.after(() => ann.close());
  const p = await page(await browser(), `http://127.0.0.1:${fr.port}/`);
  t.after(() => shut(p));
  await untilEq(() => ownerAt(ann), [{ ...NONE, page: 'hub' }], "the hub page's at", 15000);
});

test('presence A17e: a viewer tab says page view with art <slug>@<version> in a peek\'s spelling in its first here; a preview, art null', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 }, async (t) => {
  const { F, port } = await fleet();
  const slug = 'faces-mock';
  const tree = landArtifact(F, slug, VIEWER_MOCK);
  // a preview record as test/alpha-dashboard-route.test.mjs writes one (its port neither the hub's nor in the base's block)
  const prev = path.join(F.old, 'docs', 'devteam', 'run', 'previews');
  fs.mkdirSync(prev, { recursive: true });
  fs.writeFileSync(path.join(prev, 'quiet-otter.json'), JSON.stringify({ v: 1, name: 'quiet-otter', project: 'alpha', session: 'supervisor', label: 'alpha', port: PORTS + 99, cwd: F.old, at: new Date().toISOString(), expires: new Date(Date.now() + 86400000).toISOString() }));
  const fake = await startPresenceFake();
  t.after(() => fake.close());
  const fr = await front(port, fake.port);
  const ann = await person(fake, { id: 'ann', name: 'Ann Lee', at: { page: 'overview' } });
  t.after(() => ann.close());
  const chrome = await browser();
  const cases = [
    [`/view/artifact/${slug}?at=main`, `${slug}@main`],
    [`/view/artifact/${slug}?at=tree:${tree}`, `${slug}@tree/${tree}`],
    ['/view/preview/quiet-otter', null],
  ];
  for (const [url, art] of cases) {
    await until(() => ownerConns(ann).length === 0, 'no page connected before the next viewer', 10000);
    const mark = ann.messages.length;
    const p = await page(chrome, `http://127.0.0.1:${fr.port}${url}`);
    try {
      // the first people that has the page in it: its first here
      const firstAt = () => ann.messages.slice(mark).find((m) => m.t === 'people' && m.people.some((x) => x.id === 'owner'))?.people.find((x) => x.id === 'owner').conns.map((x) => x.at);
      await until(() => firstAt(), `${url}: the viewer's first here`, 15000);
      assert.deepEqual(firstAt(), [{ ...NONE, page: 'view', art }], `${url}: its first here`);
    } finally { await shut(p); }
  }
});

// ---- A20: off the socket ----
const FACES = "document.querySelectorAll('[data-presence-faces] .pres-face[data-face]').length";

test('presence A20a: after a drop while refused, the faces grey out with Reconnecting, and the page still polls /api/data', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { port } = await fleet();
  const fake = await startPresenceFake();
  t.after(() => fake.close());
  const fr = await front(port, fake.port);
  const ann = await person(fake, { id: 'ann', name: 'Ann Lee', at: { page: 'board' } });
  t.after(() => ann.close());
  const bo = await person(fake, { id: 'bo', name: 'Bo Park', at: { page: 'goals' } });
  t.after(() => bo.close());
  const p = await page(await browser(), `http://127.0.0.1:${fr.port}/#board`, { init: [POLL_FAST] });
  t.after(() => shut(p));
  await until(() => ownerLive(fake).length === 1, 'the page here on the fake', 15000);
  await until(() => p.ev(`${FACES} === 2`), 'two faces drawn', 15000);
  fr.refuse = true;
  const reads = fr.dataReads;
  fr.drop();
  await until(() => p.ev("!!document.querySelector('.pres-here.pres-stale')"), 'the faces marked stale (.pres-here.pres-stale)', 5000);
  assert.ok(await p.ev("document.querySelector('[data-presence-faces]').textContent.includes('Reconnecting')"), 'Reconnecting shows');
  const filter = await p.ev("getComputedStyle(document.querySelector('[data-presence-faces] .pres-face[data-face]')).filter");
  assert.match(filter, /grayscale/, `a stale face is greyed (filter ${filter})`);
  // the page reads /api/data one at a time (index.html's load): a read in flight at the drop, with its draw, holds
  // the next poll back until it lands, seconds on a loaded runner when it is the page's first. So the 3 s are counted
  // from when no read is in flight (kit-1587)
  // the name is load()'s read in flight, never the #loading element a renamed let would leave it reading (never null)
  assert.equal(await p.ev('loading === null || loading instanceof Promise'), true, "loading is index.html's read in flight, not the #loading element");
  await until(async () => fr.dataReads > reads || await p.ev('loading === null'), 'the read in flight at the drop landed', 30000);
  await until(() => fr.dataReads > reads, '/api/data asked again after the drop', 3000);
});

test('presence A20b: a hidden page closes its socket after the (shortened) 60 s, and shown again comes back', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { port } = await fleet();
  const fake = await startPresenceFake();
  t.after(() => fake.close());
  const fr = await front(port, fake.port);
  const p = await page(await browser(), `http://127.0.0.1:${fr.port}/#board`, { hidden: true, shortHide: true });
  t.after(() => shut(p));
  await until(() => ownerLive(fake).length === 1, 'the page here');
  await p.ev("window.__setVis('hidden')");
  await until(() => fake.stats().every((s) => s.id !== 'owner'), 'the connection closed after the hidden wait', 3000);
  await p.ev("window.__setVis('visible')");
  await until(() => ownerLive(fake).length === 1, 'connected and here again once shown', 3000);
});

test('presence A20c: refused from the first try, the page draws no faces and no Reconnecting', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { port } = await fleet();
  const fr = await front(port, null);
  fr.refuse = true;
  const p = await page(await browser(), `http://127.0.0.1:${fr.port}/#board`);
  t.after(() => shut(p));
  await until(() => fr.upgrades.length >= 1, 'the page asked for /presence', 15000);
  await sleep(3000);
  assert.equal(await p.ev("document.querySelectorAll('[data-presence-faces] .pres-face').length"), 0, 'no face drawn');
  assert.equal(await p.ev("(document.querySelector('header.pagebar')?.textContent ?? '').includes('Reconnecting')"), false, 'no Reconnecting in the page bar');
});
