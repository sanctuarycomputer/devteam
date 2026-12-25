// Cursors on the hub's own pages (kit-1405; dashboard-shell@10 §11, presence@1): two people on the hub's Overview,
// or both on its Settings, see each other's named cursor on the same project card or settings row, at 1440 and at
// 900 px; one on the other hub page, or inside a project's frame, has none there; and kit-636's rules hold on the
// hub: at most 15 moves a second, hidden when its anchor is, none at 390 px or with a coarse pointer.
// The hub page is the real hub.html, in Chrome, served by a front of each person's own (an origin each), which
// passes the page's /presence upgrade on to one presence fake (test/lib/presence-fake.mjs, hub: true) with that
// person's header, as the gateway would; so both pages are real hub pages, each a person of its own. Each project
// is test/fixtures/dashboard-frame-fake.html on a loopback origin of its own (as test/presence-hub.test.mjs).
// Every server takes a free port (port 0): this file claims no block of lib/ports.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { kit, testDir } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { startPresenceFake } from './lib/presence-fake.mjs';
import { cliRead } from './lib/cli-source.mjs';

const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 };
// kit-1765: the hub's page is the built hub (docs/devteam/apps/hub/), in place of hub.html, which the tree doesn't
// have: its index.html at /, and its other files as kit-1021's serveBuild serves the export (the hub-overview copy's
// lines): a regular file under dir, no '..' or NUL, by a type from its extension; else false, and the caller answers.
const HUB_APP = path.join(kit, 'apps', 'hub');
const BUILD_TYPES = Object.assign(Object.create(null), { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', webp: 'image/webp', woff2: 'font/woff2' });
function serveBuild(s, dir, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return false; }
  const type = BUILD_TYPES[path.extname(rel).slice(1)];
  if (!type || rel.includes('\0') || rel.split('/').includes('..')) return false;
  const file = path.join(dir, rel);
  try { if (!fs.lstatSync(file).isFile()) return false; } catch { return false; }
  s.writeHead(200, { 'content-type': type });
  s.end(fs.readFileSync(file));
  return true;
}
const hubHtml = () => fs.readFileSync(path.join(HUB_APP, 'index.html'), 'utf8');
const FAKE = cliRead(fs.readFileSync, fs, path.join(testDir, 'fixtures', 'dashboard-frame-fake.html'), 'utf8');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what = 'the condition', ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    let v;
    try { v = await f(); } catch { v = false; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out after ${ms} ms: ${what}`);
    await pause(50);
  }
}
// A test's cleanup: the last step added runs first, every step runs, each bounded; the first error is thrown.
const cleanups = new WeakMap();
function defer(t, fn) {
  let steps = cleanups.get(t);
  if (!steps) {
    steps = [];
    cleanups.set(t, steps);
    t.after(async () => {
      let first = null;
      for (const step of [...steps].reverse()) {
        let timer;
        const limit = new Promise((_, no) => { timer = setTimeout(() => no(new Error('cleanup step did not settle in 30 s')), 30000); });
        try { await Promise.race([Promise.resolve().then(step), limit]); } catch (e) { first ??= e; } finally { clearTimeout(timer); }
      }
      if (first) throw first;
    });
  }
  steps.push(fn);
}
const hello = (name, port) => ({ devteam: 1, name, root: `/srv/${name}`, port, kit: 'v0.70.0', viewer: 1, inbox: 0, threads: { you: 0, waiting: 0, ready: 0 }, fleet: { mode: 'run', workers: 1 }, pulse: null });
async function listenOn(t, srv) {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  defer(t, () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(() => r()); }));
  return srv.address().port;
}
const ANN = { id: 'ann', name: 'Ann Lee' };
const BO = { id: 'bo', name: 'Bo Park' };
// One presence fake (hub: true), a hub front per person (F.origin[id]) whose /presence goes on to the fake with that
// person's header, and two projects, alpha and beta, each a frame fake on a loopback origin of its own.
async function fixture(t, { box = false } = {}) {
  const F = { origin: {} };
  const relay = await startPresenceFake({ hub: true });
  defer(t, () => relay.close());
  F.relay = relay;
  const pipes = new Set();
  defer(t, () => { for (const s of pipes) s.destroy(); });
  const frame = (q, s) => {
    if (new URL(q.url, 'http://x').pathname === '/favicon.ico') { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' });
    s.end(FAKE);
  };
  const ports = [await listenOn(t, http.createServer(frame)), await listenOn(t, http.createServer(frame))];
  F.list = [hello('alpha', ports[0]), hello('beta', ports[1])];
  for (const who of [ANN, BO]) {
    const front = http.createServer((q, s) => {
      const u = new URL(q.url, 'http://x');
      const json = (o) => { s.writeHead(200, { 'content-type': 'application/json' }); s.end(JSON.stringify(o)); };
      if (u.pathname === '/') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end(hubHtml()); }
      if (q.method === 'GET' && serveBuild(s, HUB_APP, u.pathname)) return;
      if (u.pathname === '/instances.json') return json({ hub: 1, kit: 'v0.70.0', instances: F.list });
      if (u.pathname === '/alpha.json') return json({ on: false, verified: false });
      if (u.pathname === '/operator/threads') return json({ threads: [], operator: { state: 'running', can_start: false, box: false } });
      // a box's hub (box: 2 on *.localhost, the person a member): each person's own sign-in methods, two each
      if (box && u.pathname === '/box.json') return json({ box: 2, project: 'http://{project}.localhost:9/', terminal: 'http://term.localhost:9/', role: 'member', level: 'full' });
      if (box && u.pathname === '/auth/method/list') return json({ methods: ['laptop', 'phone'].map((d, i) => ({ id: `${who.id}-${i}`, type: 'passkey', label: `${who.name}'s ${d}`, added_at: '2026-12-01T10:00:00.000Z', last_used: null })), notices: [] });
      s.writeHead(404, { 'content-type': 'application/json' });
      return s.end('{}');
    });
    front.on('upgrade', (q, sock, head) => {
      sock.on('error', () => {});
      pipes.add(sock);
      const up = net.connect({ host: '127.0.0.1', port: relay.port });
      pipes.add(up);
      up.on('error', () => sock.destroy());
      const host = `127.0.0.1:${relay.port}`;
      const lines = [`${q.method} ${q.url} HTTP/1.1`];
      for (let i = 0; i < q.rawHeaders.length; i += 2) {
        const k = q.rawHeaders[i].toLowerCase();
        if (k.startsWith('x-devteam-')) continue;
        lines.push(`${q.rawHeaders[i]}: ${k === 'host' ? host : k === 'origin' ? `http://${host}` : q.rawHeaders[i + 1]}`);
      }
      lines.push(`x-devteam-person: ${who.id};name=${encodeURIComponent(who.name)}`);
      up.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (head?.length) up.write(head);
      up.pipe(sock);
      sock.pipe(up);
      sock.on('close', () => up.destroy());
      up.on('close', () => sock.destroy());
    });
    F.origin[who.id] = `http://127.0.0.1:${await listenOn(t, front)}`;
  }
  return F;
}
// a Chrome per page (a second tab in one Chrome hides the first); a hub page in it as `who`, at `hash`, `width` wide, live on the relay as that person
async function browser(t) {
  const chrome = await openChrome();
  defer(t, () => chrome.close());
  return chrome;
}
async function hubPage(t, F, who, hash = '#overview', width = 1440) {
  const chrome = await browser(t);
  const p = await chrome.newPage();
  defer(t, () => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await size(p, width);
  // every server move this page hears, kept for the test (a move heard and not drawn is the point of some checks)
  // kit-1765: the built hub's presence comes after the window's load (its threads view's chunk), not before it as
  // hub.html's inline script had it: the hook waits for it
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__heard = []; addEventListener('load', function hook() { if (typeof presence === 'undefined') return void setTimeout(hook, 20); presence.onMove((m) => window.__heard.push(m)); });" });
  p.until = (what, expr, ms) => until(() => p.ev(expr), what, ms);
  await p.send('Page.navigate', { url: `${F.origin[who.id]}/${hash}` });
  await p.until(`${who.id}'s hub, live as ${who.id}`, `document.readyState === 'complete' && typeof select === 'function' && presence.live() && presence.you()?.id === ${JSON.stringify(who.id)}`);
  return p;
}
const size = (p, width, height = 900) => p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
// by the hub's own markup, never by the marks under test: a project's card; Settings' first row (Hub served by kit)
// and its row with the notification control
const CARD = (name) => `#ov-body .ov-card[data-root=${JSON.stringify(`/srv/${name}`)}]`;
const HUB_ROW = '#hub-settings .set-row';
const NOTIFY_ROW = '#hub-settings .set-row:has(#notify)';
const has = (sel) => `!!document.querySelector(${JSON.stringify(sel)})?.getClientRects().length`;
// both pages hear each other on the same spot (people, each with the other's connection visible)
const together = (p, other) => p.until(`${other.id} beside this page`, `presence.people().some((x) => x.id === ${JSON.stringify(other.id)} && x.conns.some((c) => c.visible))`);
// the cursors drawn in the page's own layer: each one's name and where its tip is
const cursors = (p) => p.ev("[...document.querySelectorAll('.pres-layer [data-cursor]')].map((e) => { const m = new DOMMatrix(e.style.transform); return { name: e.textContent.trim(), x: m.e, y: m.f }; })");
const box = (p, sel) => p.ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
// the mouse to x, y across sel (brought into view first)
const point = async (p, sel, x, y) => { const r = await box(p, sel); await p.move(r.x + x * r.w, r.y + y * r.h); return r; };
// the one cursor, named `name`, its tip within 1.5 px of the fraction x, y across sel
const onAnchor = (p, sel, name, x, y, what) => until(async () => {
  const [c, ...more] = await cursors(p), r = await p.ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  return c && !more.length && c.name === name && Math.abs(c.x - (r.x + x * r.w)) <= 1.5 && Math.abs(c.y - (r.y + y * r.h)) <= 1.5;
}, what, 8000);
// the moves this page has heard from `id`'s connection, from index `from`
const heard = (p, id, from = 0) => p.ev(`window.__heard.slice(${from}).filter((m) => m.id === ${JSON.stringify(id)})`);
// how many cursors are drawn four frames after `act` (page code) runs, once the page is still for 300 ms
const after = (p, act) => p.ev(`new Promise((done) => {
  const frames = (n, then) => requestAnimationFrame(() => (n > 1 ? frames(n - 1, then) : then()));
  setTimeout(() => frames(2, () => { ${act}; frames(4, () => done(document.querySelectorAll('.pres-layer [data-cursor]').length)); }), 300);
})`);
// Ann's hub and Bo's, each hearing the other, at these views and widths
async function two(t, { ann = '#overview', bo = '#overview', annWidth = 1440, boWidth = 1440, box = false } = {}) {
  const F = await fixture(t, { box });
  const a = await hubPage(t, F, ANN, ann, annWidth);
  const b = await hubPage(t, F, BO, bo, boWidth);
  await together(a, BO);
  await together(b, ANN);
  return { a, b };
}
const go = async (p, hash) => {
  await p.ev(`location.hash = ${JSON.stringify(hash)}`);
  await p.until(`${hash} drawn`, has(hash === '#settings' ? NOTIFY_ROW : CARD('beta')));
};

test("presence H1: two people on the hub's Overview, or both on its Settings, see each other's named cursor on the same card or row, one at 1440 px, the other at 900", CHROME, async (t) => {
  const { a, b } = await two(t, { boWidth: 900 });
  await t.test('H1a: on the Overview, on a project card, and still there once the page is redrawn', async () => {
    for (const p of [a, b]) await go(p, '#overview');
    await point(a, CARD('alpha'), 0.25, 0.5);
    await onAnchor(b, CARD('alpha'), 'Ann', 0.25, 0.5, "Bo, at 900 px, sees Ann a quarter across alpha's card");
    // the hub's main holds the project frames: it is never itself an anchor, so a mouse on it is never drawn over a frame
    for (const [p, who] of [[a, 'Ann'], [b, 'Bo']]) assert.equal(await p.ev("document.querySelector('main#frames').getAttribute('data-presence')"), null, `${who}'s hub: main#frames carries no name`);
    await point(b, CARD('beta'), 0.7, 0.3);
    await onAnchor(a, CARD('beta'), 'Bo', 0.7, 0.3, "Ann, at 1440 px, sees Bo on beta's card");
    // every card replaced, as the 10 s poll does
    assert.equal(await after(b, 'paintOverview()'), 1, "Bo's Overview redrawn: Ann's cursor still drawn");
    await onAnchor(b, CARD('alpha'), 'Ann', 0.25, 0.5, "on alpha's new card");
  });
  await t.test('H1b: on Settings, on a row', async () => {
    for (const p of [a, b]) await go(p, '#settings');
    await point(a, NOTIFY_ROW, 0.4, 0.5);
    await onAnchor(b, NOTIFY_ROW, 'Ann', 0.4, 0.5, 'Bo, at 900 px, sees Ann on the Settings row');
    await point(b, NOTIFY_ROW, 0.8, 0.5);
    await onAnchor(a, NOTIFY_ROW, 'Bo', 0.8, 0.5, 'Ann, at 1440 px, sees Bo on the Settings row');
  });
});

test("presence H1c: on a box's Settings, a sign-in method row (each person's own) is never named: a mouse there is on the Settings view, never on the other's method", CHROME, async (t) => {
  const { a, b } = await two(t, { ann: '#settings', bo: '#settings', boWidth: 900, box: true });
  const METHOD = '#hub-settings .set-row.method';
  for (const p of [a, b]) await p.until('the sign-in rows drawn', `document.querySelectorAll(${JSON.stringify(METHOD)}).length === 2 && ${has(NOTIFY_ROW)}`);
  assert.deepEqual(await a.ev(`[...document.querySelectorAll(${JSON.stringify(METHOD)})].map((e) => e.getAttribute('data-presence'))`), [null, null], 'no method row carries a name');
  const from = await b.ev('window.__heard.length');
  await point(a, METHOD, 0.5, 0.5);
  const m = await until(async () => (await heard(b, 'ann', from)).find((x) => x.a), "Bo hears Ann's move on her method row", 8000);
  assert.equal(m.a.k, 'settings', 'Ann on her own method row: on the Settings view, never on a row of Bo\'s');
  // a row with a key still works on a box
  await point(a, NOTIFY_ROW, 0.4, 0.5);
  await onAnchor(b, NOTIFY_ROW, 'Ann', 0.4, 0.5, 'Bo sees Ann on the notifications row on a box');
});

test("presence H2: someone on the other hub page, or inside a project's frame, has no cursor on this one", CHROME, async (t) => {
  const { a, b } = await two(t);
  for (const [id, sel, what] of [['H2a', NOTIFY_ROW, 'a Settings row'], ['H2b', '#hub-settings .ov-head h2', "Settings' head"]]) {
    await t.test(`${id}: Ann on ${what}: Bo's Overview hears her move and draws nothing`, async () => {
      await go(a, '#settings');
      await go(b, '#overview');
      const from = await b.ev('window.__heard.length');
      await point(a, sel, 0.5, 0.5);
      await until(async () => (await heard(b, 'ann', from)).some((m) => m.a), `Bo hears Ann's move on ${what}`, 8000);
      assert.equal(await after(b, ''), 0, `Ann on ${what}: no cursor on Bo's Overview`);
    });
  }
  // the tab chosen with the mouse left where it was, as from the keyboard: the mouse is now over the frame
  const intoFrame = async () => {
    await a.ev("select('/srv/alpha')");
    await a.until("alpha's frame shown", "[...document.querySelectorAll('#frames iframe')].some((f) => !f.hidden && f.getClientRects().length)");
  };
  await t.test("H2c: Ann goes from alpha's card into alpha's frame: her cursor leaves Bo's Overview", async () => {
    await go(a, '#overview');
    await go(b, '#overview');
    await point(a, CARD('alpha'), 0.5, 0.5);
    await onAnchor(b, CARD('alpha'), 'Ann', 0.5, 0.5, "Bo sees Ann on alpha's card");
    await intoFrame();
    await until(async () => !(await cursors(b)).length, "Ann inside alpha's frame: her cursor gone from Bo's Overview", 8000);
    assert.equal(await after(b, ''), 0, 'and it stays gone');
  });
  await t.test("H2d: Bo on alpha's card: nothing is drawn over the frame Ann is in", async () => {
    await go(b, '#overview');
    await intoFrame();
    const from = await a.ev('window.__heard.length');
    await point(b, CARD('alpha'), 0.3, 0.5);
    await until(async () => (await heard(a, 'bo', from)).some((m) => m.a), "Ann hears Bo's move", 8000);
    assert.equal(await after(a, ''), 0, "Bo's cursor drawn nowhere over Ann's frame");
  });
});

test('presence H3: the cursor rules hold on the hub: at most 15 moves a second, hidden with its anchor, none at 390 px or with a coarse pointer', CHROME, async (t) => {
  const { a, b } = await two(t);
  await t.test('H3a: at most 15 moves in any second', async () => {
    await go(a, '#overview');
    const r = await box(a, CARD('alpha'));
    // a mouse event every few ms for 1.5 s, made in the page; the page's own send times counted
    const told = await a.ev(`new Promise((done) => {
      const at = [], send = WebSocket.prototype.send;
      WebSocket.prototype.send = function (d) { if (String(d).includes('"move"')) at.push(performance.now()); return send.call(this, d); };
      const t0 = performance.now(); let n = 0;
      const f = () => {
        const x = ${r.x} + 4 + (n % 97) * (${r.w} - 8) / 97;
        document.elementFromPoint(x, ${r.y + r.h / 2}).dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: x, clientY: ${r.y + r.h / 2} }));
        n++;
        if (performance.now() - t0 < 1500) return void setTimeout(f, 4);
        setTimeout(() => { WebSocket.prototype.send = send; done({ at, n }); }, 300);
      };
      f();
    })`);
    const most = Math.max(0, ...told.at.map((x) => told.at.filter((y) => y >= x && y < x + 1000).length));
    assert.ok(told.at.length >= 3, `the mouse is sent: ${told.at.length} of ${told.n} moves`);
    assert.ok(most <= 15, `at most 15 in any second: ${most} (${told.at.length} sent of ${told.n} moves)`);
  });
  const seen = async (what) => {
    await go(b, '#overview');
    await point(a, CARD('alpha'), 0.4, 0.5);
    await point(a, CARD('alpha'), 0.5, 0.5);
    await onAnchor(b, CARD('alpha'), 'Ann', 0.5, 0.5, what);
  };
  await t.test('H3b: covered, the cursor hides; uncovered, it is back', async () => {
    await seen("Bo sees Ann's cursor");
    assert.equal(await after(b, "(() => { const s = document.createElement('div'); s.id = 'over'; s.style.cssText = 'position: fixed; inset: 0; z-index: 25'; document.body.append(s); })()"), 0, 'covered: hidden within four frames');
    assert.equal(await after(b, "document.getElementById('over').remove()"), 1, 'uncovered: shown within four frames');
  });
  await t.test('H3c: Bo leaves the Overview for Settings: the cursor hides; back, it shows', async () => {
    await b.ev("document.getElementById('over')?.remove()");
    await seen("Bo sees Ann's cursor");
    assert.equal(await after(b, 'selectSettings()'), 0, 'Bo on Settings: hidden within four frames');
    await go(b, '#overview');
    await onAnchor(b, CARD('alpha'), 'Ann', 0.5, 0.5, 'Bo back on the Overview: shown again');
  });
  // none drawn on Bo's page while Ann moves (his page heard her), and his own mouse not sent
  const none = async (what) => {
    const before = await b.ev('window.__heard.length');
    await point(a, CARD('alpha'), 0.3, 0.5);
    await until(async () => (await heard(b, 'ann', before)).some((m) => m.a), `${what}: Bo hears Ann's move`, 8000);
    assert.equal(await after(b, ''), 0, `${what}: none drawn`);
    assert.ok(await b.ev("document.querySelector('[data-presence-faces] [data-face=\"ann\"]')?.getClientRects().length > 0"), `${what}: Ann's face still shows`);
    const from = await a.ev('window.__heard.length');
    await b.ev(`(() => { const e = document.querySelector(${JSON.stringify(CARD('alpha'))}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); })()`);
    await pause(400);
    assert.deepEqual((await heard(a, 'bo', from)).filter((m) => m.a), [], `${what}: Bo's mouse not sent`);
  };
  await t.test('H3d: none at 390 px', async () => {
    await seen('at 1440 px with a mouse: drawn');
    await size(b, 390, 844);
    await none('at 390 px');
  });
  await t.test('H3e: none with a coarse pointer', async () => {
    await size(b, 1440);
    await seen('wide, with a mouse: drawn');
    await b.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: true });
    await b.until('a coarse pointer', "matchMedia('(pointer: coarse)').matches", 5000);
    await none('with a coarse pointer');
  });
});
