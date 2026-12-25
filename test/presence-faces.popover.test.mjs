// Who else is here (kit-635, dashboard-shell@6): the faces the shell block draws in the dashboard's page
// bar, and the popover a face opens. The page runs in headless Chrome behind a front of the test's own,
// as test/presence-pages.test.mjs's: every request goes to the real dashboard, and the /presence upgrade
// to the contract's fake relay (test/lib/presence-fake.mjs), beside fake people (openPresence clients
// with a person header) at spots of the test's choosing; or, in the front's `own` mode, the front
// answers /presence itself and sends frames the test writes, the only way to put a person with no
// connections, or markup in an `at`, in front of the page (the fake rebuilds `at`). The page is at
// #board, no peek open (an open peek covers the bar's faces, design change 4). A18 is the faces: ringed on your spot and first, dimmed elsewhere, never your
// own, four then +n (two at phone width), an eye for View, a bad entry skipped. A19 is the popover:
// who, their level, where in words, Go there through the shell's parseHead and headFor, everything
// escaped, redrawn or closed as the people change, opened and closed by keys and a click outside. A40 is
// the measure check (test/lib/measure.mjs) with the faces live, the popover an overlay inside the
// viewport at each size.
//
// Ports: +16 the fleet's hub, +17..41 its instance base (the dashboard is pinned on a free port, the
// hub's list scans the base). Every test file claims a block of its own (lib/ports.mjs), so no other
// file's offsets can collide; +16/17 are also used by no other test file (presence-faces.test.mjs takes
// +14/15, the frame file +18/19).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { openPresence, startPresenceFake } from './lib/presence-fake.mjs';
import { dashboardOnFreePort, PORTS, threadsFixture } from './lib/kit.mjs';
import { DEFAULTS, OV_READY, SIZES, measureAt } from './lib/measure.mjs';

const HUB = PORTS + 16;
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

// ---- one fleet, its dashboard and the dashboard's hub, on a HOME of the test's own ----
let fixture = null;
function fleet() {
  fixture ??= (async () => {
    const F = threadsFixture('presence-faces-popover');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'presence-faces-popover-home-'));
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
// Every request and upgrade to `target`, but /presence: piped to the fake on `fakePort`; or, with `own`
// set (a list of server messages), answered by the front itself: the RFC 6455 handshake, then each
// message as an unmasked text frame (FIN, opcode 1, a 7- or 16-bit length); what the page sends it is
// read and dropped.
// RFC 6455 §1.3's GUID (test/lib/presence-fake.mjs's); its sample key dGhlIHNhbXBsZSBub25jZQ== gives s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const wsFrame = (obj) => {
  const p = Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj));
  const head = p.length < 126 ? Buffer.from([0x81, p.length]) : Buffer.from([0x81, 126, p.length >> 8, p.length & 255]);
  return Buffer.concat([head, p]);
};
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
  const f = { own: null, upgrades: [], heard: [] };
  const server = http.createServer((req, res) => {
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
      if (f.own) {
        row.status = 'own';
        const accept = crypto.createHash('sha1').update(`${req.headers['sec-websocket-key']}${WS_GUID}`).digest('base64');
        socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
        for (const m of f.own) socket.write(wsFrame(m));
        // the page's text frames (masked, as a client's are), kept in heard: its here says it took the handshake
        let buf = Buffer.alloc(0);
        socket.on('data', (d) => {
          buf = Buffer.concat([buf, d]);
          for (;;) {
            if (buf.length < 2) return;
            const len7 = buf[1] & 0x7f;
            const off = len7 === 126 ? 4 : len7 === 127 ? 10 : 2;
            if (buf.length < off + 4) return;
            const len = len7 === 126 ? buf.readUInt16BE(2) : len7 === 127 ? Number(buf.readBigUInt64BE(2)) : len7;
            if (buf.length < off + 4 + len) return;
            const mask = buf.subarray(off, off + 4);
            const body = Buffer.from(buf.subarray(off + 4, off + 4 + len)).map((x, i) => x ^ mask[i & 3]);
            if ((buf[0] & 0x0f) === 1) { try { f.heard.push(JSON.parse(body.toString('utf8'))); } catch {} }
            buf = buf.subarray(off + 4 + len);
          }
        });
        socket.on('end', () => socket.end());
        return;
      }
      if (!fakePort) { row.status = 'refused 403'; return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); }
      row.status = 'piped';
    }
    const port = isPresence ? fakePort : target;
    const lines = [`${req.method} ${req.url} HTTP/1.1`, ...headersFor(req.rawHeaders, port).map(([k, v]) => `${k}: ${v}`), '', ''];
    const up = net.connect({ host: '127.0.0.1', port }, () => { up.write(lines.join('\r\n')); if (head.length) up.write(head); up.pipe(socket); socket.pipe(up); });
    up.on('error', () => socket.destroy());
    socket.on('close', () => up.destroy());
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  f.port = server.address().port;
  f.close = () => { for (const s of sockets) s.destroy(); server.close(); };
  fronts.add(f);
  return f;
}

// ---- a page, and the people beside it ----
async function page(chrome, url, { width = 1200, height = 800 } = {}) {
  const p = await chrome.newPage();
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.navigate', { url });
  return p;
}
async function shut(p) {
  try { await p.send('Page.navigate', { url: 'about:blank' }); } catch {}
  p.send('Page.close').catch(() => {});
  await sleep(50);
  p.close();
}
const NONE = { page: null, tab: null, peek: null, art: null, thread: null };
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

const HEAD = '#board';
const SPOT = { page: 'board' };
const ELSEWHERE = { page: 'board', peek: 'ticket/kit-2' };
// the people, opened in order (the fake lists them in the order they first said here), each closed after the test
async function people(t, fake, list) {
  const out = {};
  for (const x of list) { out[x.id] = await person(fake, x); t.after(() => out[x.id].close()); }
  return out;
}
const ANN = { id: 'ann', name: 'Ann Lee', at: SPOT };
const BO = { id: 'bo', name: 'Bo Park', level: 'view', at: ELSEWHERE };
const FIVE = [BO, { id: 'cy', name: 'Cy Diaz', at: { page: 'goals' } }, { id: 'di', name: 'Di Egan', at: { page: 'loop' } }, { id: 'ed', name: 'Ed Fox', at: { page: 'library' } }, { id: 'flo', name: 'Flo Gray', at: { page: 'overview' } }];
// a page at HEAD behind a fresh fake and front, with these people there
async function setup(t, list, opts = {}) {
  const { port } = await fleet();
  const fake = await startPresenceFake();
  t.after(() => fake.close());
  const fr = await front(port, fake.port);
  const ps = await people(t, fake, list);
  const p = await page(await browser(), `http://127.0.0.1:${fr.port}/${HEAD}`, opts);
  t.after(() => shut(p));
  await until(() => fake.stats().some((s) => s.id === 'owner' && s.here), 'the page here on the fake', 15000);
  return { fake, fr, ps, p, url: `http://127.0.0.1:${fr.port}/${HEAD}` };
}

const FACES = '[data-presence-faces] .pres-face[data-face]';
const faceIds = (p) => p.ev(`[...document.querySelectorAll(${JSON.stringify(FACES)})].map((e) => e.dataset.face)`);
const POP_OPEN = "(() => { const e = document.querySelector('.pres-pop'); return !!e && !e.hidden && e.getClientRects().length > 0; })()";
const popText = (p) => p.ev("document.querySelector('.pres-pop')?.innerText ?? ''");
// a click in the middle of the first element of `sel` whose text has `text`
async function clickText(p, sel, text) {
  const at = await p.ev(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.includes(${JSON.stringify(text)})); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  assert.ok(at, `${JSON.stringify(text)} in ${sel}`);
  await p.clickAt(at.x, at.y);
}
const GO = '.pres-pop button';

// ---- A18: the faces ----

test('presence A18a: Ann on your spot ringed and first, Bo elsewhere dimmed, never your own face, the label "1 here with you"', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { p } = await setup(t, [ANN, BO]);
  await until(() => p.ev(`document.querySelectorAll(${JSON.stringify(FACES)}).length === 2`), 'two faces in the page bar', 15000);
  assert.ok(await p.ev("!!document.querySelector('header.pagebar .pres-here[data-presence-faces]')"), 'the faces are in header.pagebar');
  assert.deepEqual(await faceIds(p), ['ann', 'bo'], 'Ann (on your spot) first');
  assert.ok(await p.ev(`document.querySelector('${FACES}[data-face="ann"]').classList.contains('pres-ring')`), "Ann's face ringed");
  assert.ok(await p.ev(`document.querySelector('${FACES}[data-face="bo"]').classList.contains('pres-away')`), "Bo's face dimmed");
  const [a, b] = await p.ev(`['ann', 'bo'].map((id) => Number(getComputedStyle(document.querySelector('${FACES}[data-face="' + id + '"]')).opacity))`);
  assert.ok(b < a, `Bo's opacity ${b} below Ann's ${a}`);
  assert.equal(await p.ev("document.querySelectorAll('[data-face=\"owner\"]').length"), 0, 'never your own face');
  assert.equal(await p.ev("document.querySelector('[data-presence-faces] .pres-lbl')?.textContent.trim()"), '1 here with you');
});

test('presence A18b: six people: four faces and +2, +2 lists the two not shown; at 390 wide, two faces and +4', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { p } = await setup(t, [ANN, ...FIVE]);
  await until(() => p.ev(`document.querySelectorAll(${JSON.stringify(FACES)}).length === 4`), 'four faces in the page bar', 15000);
  assert.deepEqual(await faceIds(p), ['ann', 'bo', 'cy', 'di'], 'the ringed first, then the server order, four');
  assert.equal(await p.ev("document.querySelector('[data-presence-faces] .pres-more')?.textContent.trim()"), '+2');
  assert.equal(await p.ev("document.querySelector('[data-presence-faces] .pres-more')?.getAttribute('aria-label')"), '2 more people', '+2 is named');
  assert.equal(await p.ev("document.querySelector('[data-presence-faces] .pres-more')?.getAttribute('aria-haspopup')"), 'dialog', '+2 says it opens a dialog');
  await p.click('[data-presence-faces] .pres-more');
  await until(() => p.ev(POP_OPEN), 'the popover open from +2', 5000);
  assert.equal(await p.ev("document.querySelector('.pres-pop')?.getAttribute('aria-label')"), 'Others here', "+2's dialog is named");
  assert.equal(await p.ev("document.querySelector('[data-presence-faces] .pres-more')?.getAttribute('aria-expanded')"), 'true', '+2 expanded while its popover is open');
  const words = await popText(p);
  for (const n of ['Ed Fox', 'Flo Gray']) assert.ok(words.includes(n), `+2 lists ${n}: ${JSON.stringify(words)}`);
  for (const n of ['Ann Lee', 'Bo Park']) assert.ok(!words.includes(n), `+2 does not list ${n}, shown already`);
  await p.key('Escape');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  await until(() => p.ev(`document.querySelectorAll(${JSON.stringify(FACES)}).length === 2`), 'two faces at 390 wide', 5000);
  assert.equal(await p.ev("document.querySelector('[data-presence-faces] .pres-more')?.textContent.trim()"), '+4');
  assert.equal(await p.ev("document.querySelector('[data-presence-faces] .pres-more')?.getAttribute('aria-label')"), '4 more people', '+4 is named');
});

test('presence A18c: a View person carries the eye, a Full one none', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { p } = await setup(t, [ANN, BO]);
  await until(() => p.ev(`document.querySelectorAll(${JSON.stringify(FACES)}).length === 2`), 'two faces in the page bar', 15000);
  assert.ok(await p.ev(`!!document.querySelector('${FACES}[data-face="bo"] .pres-lvl .icon-eye')`), "Bo's face has the eye");
  assert.ok(await p.ev(`!document.querySelector('${FACES}[data-face="ann"] .pres-lvl, ${FACES}[data-face="ann"] .icon-eye')`), "Ann's face has none");
});

test('presence A18d: a person with no conns, and one whose only conn is hidden, are not drawn; the rest are', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { port } = await fleet();
  const fr = await front(port, null);
  fr.own = [
    { t: 'welcome', presence: 1, you: { id: 'owner', conn: 'c0' } },
    { t: 'people', people: [
      { id: 'nil', name: 'No Conns', level: 'full' },
      { id: 'hid', name: 'Hidden Hal', level: 'full', conns: [{ conn: 'c1', at: { ...NONE, page: 'goals' }, visible: false }] },
      { id: 'ann', name: 'Ann Lee', level: 'full', conns: [{ conn: 'c2', at: { ...NONE, ...SPOT }, visible: true }] },
    ] },
  ];
  const p = await page(await browser(), `http://127.0.0.1:${fr.port}/${HEAD}`);
  t.after(() => shut(p));
  await until(() => fr.heard.some((m) => m.t === 'here'), "the page took the front's own /presence and said here", 15000);
  await until(() => p.ev(`document.querySelectorAll(${JSON.stringify(FACES)}).length >= 1`), 'a face drawn from the own people', 15000);
  await sleep(500);
  assert.deepEqual(await faceIds(p), ['ann'], 'only Ann drawn');
});

// ---- A19: the popover ----

test('presence A19a: a click on Bo opens the popover: his name, View only, where in words, and you last; Ann\'s says Here with you, no Go there', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { p } = await setup(t, [ANN, BO]);
  await until(() => p.ev(`document.querySelectorAll(${JSON.stringify(FACES)}).length === 2`), 'two faces in the page bar', 15000);
  await p.click(`${FACES}[data-face="bo"]`);
  await until(() => p.ev(POP_OPEN), "Bo's popover open", 5000);
  const words = await popText(p);
  for (const w of ['Bo Park', 'View only', 'on Board · ticket/kit-2']) assert.ok(words.includes(w), `the popover says ${w}: ${JSON.stringify(words)}`);
  assert.equal(words.trim().split('\n').map((x) => x.trim()).filter(Boolean).at(-1), 'You: on Board', 'its last line is you');
  await p.key('Escape');
  await until(() => p.ev(`!${POP_OPEN}`), 'closed', 5000);
  await p.click(`${FACES}[data-face="ann"]`);
  await until(() => p.ev(POP_OPEN), "Ann's popover open", 5000);
  const hers = await popText(p);
  assert.ok(hers.includes('Here with you'), `Ann's line says Here with you: ${JSON.stringify(hers)}`);
  assert.ok(!hers.includes('Go there'), `no Go there for someone on your spot, in any element: ${JSON.stringify(hers)}`);
});

test('presence A19b: Go there sets the hash to the shell\'s own head for Bo\'s spot', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { p } = await setup(t, [ANN, BO]);
  await until(() => p.ev(`document.querySelectorAll(${JSON.stringify(FACES)}).length === 2`), 'two faces in the page bar', 15000);
  await p.click(`${FACES}[data-face="bo"]`);
  await until(() => p.ev(POP_OPEN), "Bo's popover open", 5000);
  await clickText(p, GO, 'Go there');
  const want = await p.ev("headFor(parseHead('#board?p=ticket/kit-2', SHELL_ROUTES))");
  await until(() => p.ev(`location.hash === ${JSON.stringify(want)}`), `location.hash ${want}`, 5000);
  assert.equal(await p.ev(POP_OPEN), false, 'Go there closes the popover');
});

test('presence A19c: a name, an id and an at with markup are drawn as text, run nothing, the id round-trips, and Go there with that at goes to #overview', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { port } = await fleet();
  const fr = await front(port, null);
  const NAME = '<img src=x onerror=window.__pwn=1>';
  const PART = '<img src=x onerror=window.__pwn=2>';
  // the id too, with both quotes and markup: it goes into data-face and Go there's data-go (final-1 F4)
  const ID = 'e"v\'e><img src=x onerror=window.__pwn=3>';
  fr.own = [
    { t: 'welcome', presence: 1, you: { id: 'owner', conn: 'c0' } },
    { t: 'people', people: [{ id: ID, name: NAME, level: 'full', conns: [{ conn: 'c1', at: { page: PART, tab: PART, peek: PART, art: PART, thread: null }, visible: true }] }] },
  ];
  const p = await page(await browser(), `http://127.0.0.1:${fr.port}/${HEAD}`);
  t.after(() => shut(p));
  await until(() => fr.heard.some((m) => m.t === 'here'), "the page took the front's own /presence and said here", 15000);
  await until(() => p.ev(`document.querySelectorAll(${JSON.stringify(FACES)}).length === 1`), 'the face drawn', 15000);
  assert.equal(await p.ev(`document.querySelector(${JSON.stringify(FACES)}).getAttribute('data-face')`), ID, 'data-face is the raw id, round-tripped');
  assert.equal(await p.ev(`document.querySelectorAll('[data-presence-faces] > *').length`), 2, 'the bar holds the face and the label, nothing more');
  const label = await p.ev(`document.querySelector(${JSON.stringify(FACES)}).getAttribute('aria-label') ?? ''`);
  assert.ok(label.includes(NAME), `the face's label has the name as text: ${JSON.stringify(label)}`);
  await p.click(FACES);
  await until(() => p.ev(POP_OPEN), 'the popover open', 5000);
  const words = await popText(p);
  for (const w of [NAME, PART]) assert.ok(words.includes(w), `the popover shows ${w} as text: ${JSON.stringify(words)}`);
  assert.equal(await p.ev("document.querySelector('.pres-here img, .pres-pop img')"), null, 'no img in the bar or the popover');
  assert.equal(await p.ev('typeof window.__pwn'), 'undefined', 'nothing ran');
  assert.equal(await p.ev("document.querySelector('.pres-pop button[data-go]')?.getAttribute('data-go')"), ID, "Go there's data-go is the raw id");
  await clickText(p, GO, 'Go there');
  await until(() => p.ev("location.hash === '#overview'"), 'Go there with a crafted at: #overview', 5000);
});

test('presence A19d: the popover open, Bo moving redraws its words, and Bo leaving closes it', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { p, ps } = await setup(t, [ANN, BO]);
  await until(() => p.ev(`document.querySelectorAll(${JSON.stringify(FACES)}).length === 2`), 'two faces in the page bar', 15000);
  await p.click(`${FACES}[data-face="bo"]`);
  await until(() => p.ev(POP_OPEN), "Bo's popover open", 5000);
  ps.bo.say({ page: 'goals' });
  await until(async () => (await popText(p)).includes('on Goals'), 'the popover redrawn: on Goals', 5000);
  ps.bo.close();
  await until(() => p.ev(`!${POP_OPEN}`), 'the popover closed once Bo left', 5000);
});

test('presence A19e: Enter on a focused face opens the popover with focus inside it (Go there, else the dialog), Escape closes it and focuses the face, focus leaving closes it, and so does a click outside; Enter on Go there goes', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { p } = await setup(t, [ANN, BO]);
  await until(() => p.ev(`document.querySelectorAll(${JSON.stringify(FACES)}).length === 2`), 'two faces in the page bar', 15000);
  const focus = (id) => `(() => { const e = document.querySelector('${FACES}[data-face="${id}"]'); e.focus(); return document.activeElement === e; })()`;
  const focused = (id) => p.ev(`document.activeElement === document.querySelector('${FACES}[data-face="${id}"]')`);
  const expanded = (id) => p.ev(`document.querySelector('${FACES}[data-face="${id}"]').getAttribute('aria-expanded')`);
  // a whole Enter, its keyDown with the text a real one has (p.key sends none): a button acts on it, so Enter on a
  // face must not also press the Go there it focused, and Enter on Go there must
  const enter = async () => {
    for (const type of ['keyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
  };
  const inPop = "(() => { const a = document.activeElement, e = document.querySelector('.pres-pop'); return !!e && !!a && e.contains(a); })()";
  const onGo = "(() => { const a = document.activeElement; return !!a && a.matches('.pres-pop button[data-go]') && a.textContent.trim() === 'Go there'; })()";
  for (const id of ['ann', 'bo']) assert.equal(await p.ev(`document.querySelector('${FACES}[data-face="${id}"]').getAttribute('aria-haspopup')`), 'dialog', `${id}'s face says it opens a dialog`);
  assert.equal(await expanded('bo'), 'false', "Bo's face not expanded while closed");
  assert.ok(await p.ev(focus('bo')), "Bo's face takes focus");
  await enter();
  await until(() => p.ev(POP_OPEN), 'Enter opens the popover', 5000);
  await until(() => p.ev(inPop), 'focus moved into the popover', 5000);
  assert.ok(await p.ev(onGo), "focus on Bo's Go there");
  await sleep(200);
  assert.equal(await p.ev('location.hash'), HEAD, 'the Enter that opened it did not press Go there');
  assert.equal(await expanded('bo'), 'true', "Bo's face expanded while its popover is open");
  await p.key('Escape');
  await until(() => p.ev(`!${POP_OPEN}`), 'Escape closes it', 5000);
  assert.ok(await focused('bo'), "Escape gives focus back to Bo's face");
  assert.equal(await expanded('bo'), 'false', "Bo's face not expanded after Escape");
  // focus leaving the popover closes it
  await enter();
  await until(() => p.ev(inPop), 'open again, focus inside', 5000);
  assert.ok(await p.ev(focus('ann')), "Ann's face takes focus");
  await until(() => p.ev(`!${POP_OPEN}`), 'focus leaving the popover closes it', 5000);
  assert.equal(await expanded('bo'), 'false', "Bo's face not expanded once focus left");
  // Ann's popover has no Go there: the dialog itself takes focus
  await enter();
  await until(() => p.ev(POP_OPEN), "Enter opens Ann's popover", 5000);
  await until(() => p.ev("document.activeElement === document.querySelector('.pres-pop')"), "the dialog itself focused (Ann's has no Go there)", 5000);
  assert.equal(await p.ev("document.querySelector('.pres-pop').getAttribute('tabindex')"), '-1', 'the dialog focusable but not in the tab order');
  await p.key('Escape');
  await until(() => p.ev(`!${POP_OPEN}`), "Escape closes Ann's", 5000);
  assert.ok(await focused('ann'), "Escape gives focus back to Ann's face");
  // Space opens it too, and its keyup does not press the Go there it focused; a click outside closes it
  assert.ok(await p.ev(focus('bo')), "Bo's face takes focus again");
  await p.key(' ');
  await until(() => p.ev(inPop), 'Space opens it, focus inside', 5000);
  await sleep(200);
  assert.ok(await p.ev(POP_OPEN), 'still open after the Space');
  assert.equal(await p.ev('location.hash'), HEAD, 'Space did not press Go there');
  const at = await p.ev("(() => { const r = document.querySelector('main.page').getBoundingClientRect(); return { x: r.left + 6, y: r.top + 6 }; })()");
  await p.clickAt(at.x, at.y);
  await until(() => p.ev(`!${POP_OPEN}`), 'a click on main.page closes it', 5000);
  // by keys alone: Enter on the face, then Enter on the Go there it focused
  assert.ok(await p.ev(focus('bo')), "Bo's face takes focus once more");
  await enter();
  await until(() => p.ev(onGo), "focus on Bo's Go there", 5000);
  await enter();
  const want = await p.ev("headFor(parseHead('#board?p=ticket/kit-2', SHELL_ROUTES))");
  await until(() => p.ev(`location.hash === ${JSON.stringify(want)}`), `Enter on Go there: location.hash ${want}`, 5000);
  assert.equal(await p.ev(POP_OPEN), false, 'Go there closes the popover');
});

// ---- A40: the measure, with the faces live ----

test('presence A40: the measure check passes with four faces, +n and the label live at 1440, 720 and 390, and the popover lies inside the viewport', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 }, async (t) => {
  const { p, url: head } = await setup(t, [ANN, ...FIVE]);
  // measured on Overview: Board fails page-top at 720 and 390 on main with no faces (the measure tests
  // judge Board's narrow sizes without a view, test/lib/measure.mjs PAGES), which no face could fix
  const url = head.replace(HEAD, '#overview');
  // Overview drawn (measure.mjs's own ready for it: on a slow runner the faces came before the data, and
  // the measure saw #loading) and the faces with +n
  const ready = `${OV_READY} && document.querySelectorAll('.pres-face[data-face]').length >= 2 && !!document.querySelector('.pres-more')`;
  await until(() => p.ev(ready), 'faces and +n drawn', 15000);
  const res = await measureAt(p, url, { ready, ignore: `${DEFAULTS.ignore}, .pres-pop` });
  for (const [size, fails] of Object.entries(res)) assert.deepEqual(fails, [], `${size}: the measure`);
  for (const [width, height] of SIZES) {
    await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await p.send('Page.navigate', { url });
    await until(() => p.ev(`document.readyState === 'complete' && ${ready}`), `${width}x${height}: faces and +n`, 15000);
    await p.click('[data-presence-faces] .pres-more');
    await until(() => p.ev(POP_OPEN), `${width}x${height}: the popover open`, 5000);
    const r = await p.ev("(() => { const r = document.querySelector('.pres-pop').getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: innerWidth, h: innerHeight }; })()");
    assert.ok(r.left >= -0.5 && r.right <= r.w + 0.5 && r.top >= -0.5 && r.bottom <= r.h + 0.5, `${width}x${height}: the popover inside the viewport: ${JSON.stringify(r)}`);
  }
});
