// The hub's live presence (kit-639; presence@1 §9 and §11, dashboard-shell@3 §10): faces of the people on the
// hub's own pages in its top bar, faces on each project's Overview card from that dashboard's hello (present,
// present_more), and hub-visible to the shown project frame when the hub's own browser tab is hidden or shown,
// again on every load of a frame, at that frame's origin alone.
// The hub page is the real hub.html, served by the contract's fake relay (test/lib/presence-fake.mjs, hub: true),
// which also takes its /presence socket; the test's fake people connect to the same fake. Each project is
// test/fixtures/dashboard-frame-fake.html on a loopback origin of its own (as test/hub-tab-bar.test.mjs), with a
// recorder in front that reports each load and each hub-visible the frame receives, with the time it came.
// The hub's own tab is hidden and shown by the test (document.visibilityState is the test's, window.__setVis).
// Every server takes a free port (port 0): this file claims no block of lib/ports.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { kit, testDir } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { openPresence, startPresenceFake } from './lib/presence-fake.mjs';
import { cliRead } from './lib/cli-source.mjs';

const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 };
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
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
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
const hello = (name, port, more = {}) => ({ devteam: 1, name, root: `/srv/${name}`, port, kit: 'v0.70.0', viewer: 1, inbox: 0, threads: { you: 0, waiting: 0, ready: 0 }, fleet: { mode: 'run', workers: 1 }, pulse: null, ...more });
// before the fake's own script: each load, and each hub-visible the frame receives, stamped by the server
const RECORDER = `<script>(() => {
  const tell = (what, o) => fetch('/' + what + '?' + new URLSearchParams({ host: location.host, ...o }), { cache: 'no-store' }).catch(() => {});
  tell('seen', { hash: location.hash });
  addEventListener('message', (e) => {
    const m = e.data;
    if (m && m.devteam === 'hub-visible') tell('vis', { visible: JSON.stringify(m.visible), origin: e.origin });
  });
})()</script>`;
// the hub's own tab, hidden and shown by the test
const HIDDEN = "(() => { Object.defineProperty(document, 'visibilityState', { get: () => window.__vis ?? 'visible', configurable: true }); window.__setVis = (v) => { window.__vis = v; document.dispatchEvent(new Event('visibilitychange')); }; })();";

async function listenOn(t, srv) {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  defer(t, () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(() => r()); }));
  return srv.address().port;
}
// The hub's page and list are served by a front of the test's own (F.hubOrigin), which passes the page's
// /presence upgrade on to the fake relay after wsDelay ms (Host and Origin rewritten to the fake's, which its
// guard requires), so a test can have the hub paint before its welcome. ports more loopback servers are the
// projects' origins. F.list is the instances list; F.seen and F.vis what the frames said, each with at (ms).
async function fixture(t, { ports = 0, wsDelay = 0 } = {}) {
  const F = { list: [], seen: [], vis: [] };
  const relay = await startPresenceFake({ hub: true });
  defer(t, () => relay.close());
  F.relay = relay;
  const front = http.createServer((q, s) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end(hubHtml()); }
    if (q.method === 'GET' && serveBuild(s, HUB_APP, u.pathname)) return;
    if (u.pathname === '/instances.json') { s.writeHead(200, { 'content-type': 'application/json' }); return s.end(JSON.stringify({ hub: 1, kit: 'v0.70.0', instances: F.list })); }
    if (u.pathname === '/alpha.json') { s.writeHead(200, { 'content-type': 'application/json' }); return s.end(JSON.stringify({ on: true, verified: true })); }
    if (u.pathname === '/operator/threads') { s.writeHead(200, { 'content-type': 'application/json' }); return s.end(JSON.stringify({ threads: [], operator: { state: 'running', can_start: false, box: false } })); }
    s.writeHead(404, { 'content-type': 'application/json' });
    return s.end('{}');
  });
  const pipes = new Set();
  front.on('upgrade', (q, sock, head) => {
    sock.on('error', () => {});
    pipes.add(sock);
    setTimeout(() => {
      if (sock.destroyed) return;
      const up = net.connect({ host: '127.0.0.1', port: relay.port });
      pipes.add(up);
      up.on('error', () => sock.destroy());
      const host = `127.0.0.1:${relay.port}`;
      const lines = [`${q.method} ${q.url} HTTP/1.1`];
      for (let i = 0; i < q.rawHeaders.length; i += 2) {
        const k = q.rawHeaders[i].toLowerCase();
        lines.push(`${q.rawHeaders[i]}: ${k === 'host' ? host : k === 'origin' ? `http://${host}` : q.rawHeaders[i + 1]}`);
      }
      up.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (head?.length) up.write(head);
      up.pipe(sock);
      sock.pipe(up);
      sock.on('close', () => up.destroy());
      up.on('close', () => sock.destroy());
    }, wsDelay);
  });
  defer(t, () => { for (const s of pipes) s.destroy(); });
  F.hubOrigin = `http://127.0.0.1:${await listenOn(t, front)}`;
  const frame = (q, s) => {
    const u = new URL(q.url, 'http://x');
    const said = { ...Object.fromEntries(u.searchParams), at: Date.now() };
    if (u.pathname === '/seen') { F.seen.push(said); return s.end('{}'); }
    if (u.pathname === '/vis') { F.vis.push(said); return s.end('{}'); }
    if (u.pathname === '/favicon.ico') { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' });
    s.end(FAKE.includes('<head>') ? FAKE.replace('<head>', () => `<head>\n${RECORDER}`) : `${RECORDER}\n${FAKE}`);
  };
  F.ports = [];
  for (let i = 0; i < ports; i++) F.ports.push(await listenOn(t, http.createServer(frame)));
  F.host = (port) => `127.0.0.1:${port}`;
  F.visAt = (host) => F.vis.filter((x) => x.host === host);
  F.loadsAt = (host) => F.seen.filter((x) => x.host === host);
  return F;
}
async function hubPage(t, F, hash = '#overview', { width = 1440, init = '' } = {}) {
  const chrome = await openChrome();
  defer(t, () => chrome.close());
  const p = await chrome.newPage();
  defer(t, () => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: HIDDEN + init });
  p.until = (what, expr, ms) => until(() => p.ev(expr), what, ms);
  await p.send('Page.navigate', { url: `${F.hubOrigin}/${hash}` });
  await p.until('the hub, loaded', `document.readyState === 'complete' && document.title === 'devteam' && typeof select === 'function'`);
  return p;
}
// a fake person on the hub's relay, on the hub's page
async function person(t, F, id, name, { level = 'full', visible = true } = {}) {
  const c = await openPresence(F.relay.url, { headers: { 'x-devteam-person': `${id};name=${encodeURIComponent(name)}`, 'x-devteam-level': level } });
  assert.equal(c.status, 101, `${id} connects`);
  defer(t, () => c.destroy());
  c.send({ t: 'here', at: { page: 'hub', tab: null, peek: null, art: null, thread: null }, visible });
  return c;
}
const rootOf = (name) => `/srv/${name}`;
const tabSel = (name) => `[...document.querySelectorAll('#tabs [role=tab]')].find((x) => x.textContent.startsWith(${JSON.stringify(name)}))`;
const clickTab = async (p, name) => p.click(`#${await p.ev(`${tabSel(name)}.id`)}`);

// the top bar's faces (the shell's page-bar stack, in the hub's header): { ids, more, label, eyes, w }
const TOP = `(() => {
  const box = document.querySelector('body > header > header.pagebar [data-presence-faces]');
  if (!box) return null;
  const faces = [...box.querySelectorAll('.pres-face[data-face]')];
  return { ids: faces.map((e) => e.getAttribute('data-face')), more: box.querySelector('.pres-more')?.textContent ?? null, label: box.querySelector('.pres-lbl')?.textContent ?? null, eyes: faces.filter((e) => e.querySelector('.pres-lvl')).map((e) => e.getAttribute('data-face')), w: faces[0] ? Math.round(faces[0].getBoundingClientRect().width) : null };
})()`;

// a card's faces: { ids, titles, texts, tags (elements inside a face), attrs (each face's attribute names), more, w, buttons } or null when it has none
const CARD = (name) => `(() => {
  const card = document.querySelector('.ov-card[data-root=${JSON.stringify(rootOf(name))}]');
  if (!card) return 'no card';
  const box = card.querySelector('[data-card-faces]');
  if (!box || !box.children.length) return null;
  const faces = [...box.querySelectorAll('[data-card-face]')];
  return { ids: faces.map((e) => e.getAttribute('data-card-face')), titles: faces.map((e) => e.getAttribute('title')), texts: faces.map((e) => e.textContent), tags: faces.flatMap((e) => [...e.querySelectorAll('*')].map((x) => x.localName)), attrs: faces.map((e) => e.getAttributeNames().sort().join(' ')), more: box.querySelector('[data-card-more]')?.textContent ?? null, w: faces[0] ? Math.round(faces[0].getBoundingClientRect().width) : null, buttons: box.querySelectorAll('[role=button], [tabindex], [data-face], .pres-more').length };
})()`;
const cardIs = (name) => `!!document.querySelector('.ov-card[data-root=${JSON.stringify(rootOf(name))}]')`;
const tabOn = (name) => `${tabSel(name)}?.getAttribute('aria-selected') === 'true'`;

test("presence A28a: the hub's top bar shows the shell's faces of the people on the hub's own pages: full size, the eye, four at most then +n (two at phone width), never your own or a hidden one, gone when they leave; its popover opens and closes; the header keeps its look", CHROME, async (t) => {
  const F = await fixture(t);
  const p = await hubPage(t, F);
  await p.until('the hub is live on its relay', `presence.live() && presence.you()?.id === 'owner'`);
  const ps = [];
  for (const [id, name, level] of [['sam', 'Sam Rivera'], ['jo', 'Jo Park', 'view'], ['kim', 'Kim Lee'], ['ana', 'Ana Ruiz'], ['bo', 'Bo Chen']]) ps.push(await person(t, F, id, name, { level }));
  await person(t, F, 'hid', 'Hid Den', { visible: false });
  const five = await p.until('five people in the top bar', `(() => { const x = ${TOP}; return x && x.label === '5 here with you' ? x : false; })()`);
  assert.equal(five.ids.length, 4, 'four faces at most at desktop width');
  assert.equal(five.more, '+1', 'then +n');
  assert.equal(five.w, 24, 'full-size faces');
  for (const id of five.ids) assert.ok(['sam', 'jo', 'kim', 'ana', 'bo'].includes(id), `${id} is one of the five on the hub: never the page's own, never a hidden one`);
  assert.deepEqual(five.eyes, five.ids.filter((id) => id === 'jo'), 'a View person carries the eye');
  // the popover: opened by a face, closed by Escape, and by a click outside it
  await p.click('header.pagebar [data-presence-faces] .pres-face[data-face="sam"]');
  await p.until('the popover, open on sam', `document.querySelector('.pres-pop')?.textContent.includes('Sam Rivera') === true`, 4000);
  await p.ev(`document.querySelector('.pres-pop').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await p.until('Escape closes it', `!document.querySelector('.pres-pop')`, 4000);
  await p.click('header.pagebar [data-presence-faces] .pres-face[data-face="sam"]');
  await p.until('open again', `!!document.querySelector('.pres-pop')`, 4000);
  await p.click('#ov-body .ov-head h2');
  await p.until('a click outside closes it', `!document.querySelector('.pres-pop')`, 4000);
  ps[4].close();
  ps[3].close();
  const three = await p.until('two left', `(() => { const x = ${TOP}; return x && x.label === '3 here with you' ? x : false; })()`);
  assert.deepEqual([three.ids.sort(), three.more], [['jo', 'kim', 'sam'], null], 'the three still there, no +n');
  // the faces' page bar is its own, inside the hub's header: the header keeps its look and no class; the bar is first in
  // its DOM (before the alpha link) and drawn after the tabs, the alpha link still drawn last
  const look = await p.ev(`(() => { const h = document.querySelector('body > header'); const bar = h.querySelector(':scope > header.pagebar'); const c = getComputedStyle(h); const fresh = document.createElement('header'); document.body.append(fresh); const fc = getComputedStyle(fresh); const same = ['position', 'padding', 'alignItems', 'backgroundColor', 'borderBottom', 'display'].filter((k) => c[k] !== fc[k]); fresh.remove(); const a = document.getElementById('alpha-link'); const nav = document.getElementById('tabs'); const box = bar?.querySelector('[data-presence-faces]'); return { headClass: h.className, unlike: same, first: h.firstElementChild === bar, alphaShown: !!a && !a.hidden, afterTabs: !!box && box.getBoundingClientRect().left >= nav.getBoundingClientRect().right - 1, alphaLast: !!a && [...h.children].every((x) => x === a || !x.getClientRects().length || x.getBoundingClientRect().right <= a.getBoundingClientRect().left + 1), barPos: bar ? getComputedStyle(bar).position : null, barBlur: bar ? getComputedStyle(bar).backdropFilter : null }; })()`);
  assert.deepEqual(look, { headClass: '', unlike: [], first: true, alphaShown: true, afterTabs: true, alphaLast: true, barPos: 'static', barBlur: 'none' }, "the faces' bar sits in the hub's header, which keeps its look; Try the alpha is still drawn last");
  await p.send('Emulation.setDeviceMetricsOverride', { width: 600, height: 900, deviceScaleFactor: 1, mobile: false });
  const phone = await p.until('two faces at phone width', `(() => { const x = ${TOP}; return x && x.ids.length === 2 ? x : false; })()`, 4000);
  assert.equal(phone.more, '+1', 'then +1 at phone width');
});

test("presence A28b: each project's Overview card shows small faces from its hello's present once the hub knows who you are: names as text, View only said, never your own, an entry not shaped as a person skipped, none for a hello with no or an empty present, none on a project that has stopped; a click on them opens the project", CHROME, async (t) => {
  const F = await fixture(t, { ports: 4, wsDelay: 2500 });
  const [PA, PB, PC, PD] = F.ports;
  const alpha = { present: [{ id: 'owner', name: 'Owner', level: 'full' }, { id: 'sam', name: 'Sam "R" <b>x</b>', level: 'full' }, null, { id: 5, name: 'x', level: 'full' }, { id: 'bad', name: 'B', level: 'admin' }, { id: 'jo', name: 'Jo Park', level: 'view' }], present_more: 0 };
  F.list = [hello('alpha', PA, alpha), hello('gamma', PB), hello('eta', PC, { present: [], present_more: 0 }), hello('zeta', PD, alpha)];
  const p = await hubPage(t, F);
  // painted before the welcome: no faces, since the hub doesn't yet know which face is its own
  await p.until("alpha's card, painted", cardIs('alpha'), 8000);
  assert.deepEqual([await p.ev('presence.live()'), await p.ev(CARD('alpha'))], [false, null], 'before the welcome: no card faces');
  // the welcome repaints the Overview: faces before the next 10 s list poll
  await p.until('the hub is live on its relay', `presence.live() && presence.you()?.id === 'owner'`, 8000);
  const a = await p.until("alpha's card faces, on the welcome", `(() => { const x = ${CARD('alpha')}; return x && x !== 'no card' ? x : false; })()`, 4000);
  assert.deepEqual(a.ids, ['sam', 'jo'], "sam and jo, in the hello's order: never the page's own face, never an entry that is no person");
  assert.deepEqual(a.titles, ['Sam "R" <b>x</b>', 'Jo Park · View only'], 'each named, a View person said so; a quote in a name stays in its title');
  assert.equal(a.attrs[0], a.attrs[1], 'a quote or markup in a name adds no attribute to its face');
  assert.deepEqual([a.texts, a.tags, a.more], [['S"', 'JP'], [], null], 'initials as text (the shell\'s: the first character of the first two words), no markup from a name or eye, no +n');
  assert.deepEqual([a.w, a.buttons], [16, 0], 'small faces, and nothing in the stack is a control');
  assert.equal(await p.ev(CARD('gamma')), null, 'a hello with no present: no faces');
  assert.equal(await p.ev(CARD('eta')), null, 'an empty present: no faces');
  // a project that stopped: its card stays a while, with no faces
  F.list = [hello('alpha', PA, alpha), hello('gamma', PB), hello('eta', PC, { present: [], present_more: 0 })];
  await p.ev('draw()');
    await p.until("zeta's card, gone", `items.get(${JSON.stringify(rootOf('zeta'))})?.goneAt > 0`, 4000);
  assert.equal(await p.ev(CARD('zeta')), null, 'a stopped project shows no one in it');
  await p.click(`.ov-card[data-root=${JSON.stringify(rootOf('alpha'))}] [data-card-face="sam"]`);
  await p.until('a click on a card face opens alpha', tabOn('alpha'), 4000);
});

test("presence A28c: a card whose hello has present_more counts it in its +n: three faces at most, then +(the rest + present_more); 50 entries read at most; a present_more that isn't a whole number counts as 0; a click on +n opens the project", CHROME, async (t) => {
  const F = await fixture(t, { ports: 4 });
  const [PA, PB, PC, PD] = F.ports;
  const ppl = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Person ${i}`, level: 'full' }));
  F.list = [
    hello('beta', PA, { present: ppl(4), present_more: 2 }),
    hello('delta', PB, { present: ppl(1), present_more: 5 }),
    hello('omega', PC, { present: ppl(2), present_more: -1.5 }),
    hello('sigma', PD, { present: ppl(60), present_more: 0 }),
  ];
  const p = await hubPage(t, F);
  await p.until('the hub is live on its relay', `presence.live() && presence.you()?.id === 'owner'`);
  const b = await p.until("beta's card faces", `(() => { const x = ${CARD('beta')}; return x && x !== 'no card' ? x : false; })()`);
  assert.deepEqual([b.ids.length, b.more], [3, '+3'], 'beta: three faces, then +3 (one left out, two more)');
  const d = await p.ev(CARD('delta'));
  assert.deepEqual([d?.ids.length, d?.more], [1, '+5'], 'delta: one face, then +5 from present_more alone');
  const o = await p.ev(CARD('omega'));
  assert.deepEqual([o?.ids.length, o?.more], [2, null], 'omega: a present_more that is no whole number adds nothing');
  const s = await p.ev(CARD('sigma'));
  assert.deepEqual([s?.ids.length, s?.more], [3, '+47'], 'sigma: 50 entries read at most, three drawn, +47');
  await p.click(`.ov-card[data-root=${JSON.stringify(rootOf('beta'))}] [data-card-more]`);
  await p.until('a click on +n opens beta', tabOn('beta'), 4000);
});

test('presence A28d: with no socket the hub never learns who you are, so no card shows faces and the top bar shows none', CHROME, async (t) => {
  const F = await fixture(t, { ports: 1 });
  F.list = [hello('alpha', F.ports[0], { present: [{ id: 'owner', name: 'Owner', level: 'full' }, { id: 'sam', name: 'Sam Rivera', level: 'full' }], present_more: 0 })];
  const p = await hubPage(t, F, '#overview', { init: "Object.defineProperty(window, 'WebSocket', { value: undefined, configurable: true });" });
  await p.until("alpha's card, painted", cardIs('alpha'), 8000);
  await p.ev('draw()');
  await pause(1000);
  assert.deepEqual([await p.ev('presence.live()'), await p.ev(CARD('alpha')), await p.ev(`document.querySelectorAll('header .pres-face').length`)], [false, null, 0], 'no socket: no card faces (one of them would be your own), no top-bar faces');
});

test("presence A29a: the shown project's frame hears hub-visible false when the hub's own tab is hidden and true when it is shown again, at its origin; a project frame not shown hears nothing", CHROME, async (t) => {
  const F = await fixture(t, { ports: 2 });
  const [PA, PB] = F.ports;
  const hA = F.host(PA), hB = F.host(PB);
  F.list = [hello('alpha', PA), hello('beta', PB)];
  const p = await hubPage(t, F);
  await p.until('three tabs', `document.querySelectorAll('#tabs [role=tab]').length === 3`);
  await clickTab(p, 'alpha');
  await until(() => F.visAt(hA).some((x) => x.visible === 'true'), 'alpha told true');
  await clickTab(p, 'beta');
  await until(() => F.visAt(hB).some((x) => x.visible === 'true') && F.visAt(hA).at(-1)?.visible === 'false', 'beta told true, alpha false');
  await pause(500);
  const a0 = F.visAt(hA).length, b0 = F.visAt(hB).length;
  await p.ev(`window.__setVis('hidden')`);
  await until(() => F.visAt(hB).length > b0, 'beta told something when the hub was hidden', 4000);
  assert.deepEqual(F.visAt(hB).slice(b0).map((x) => [x.visible, x.origin]), [['false', F.hubOrigin]], 'hidden: beta hears false, from the hub\'s origin');
  await p.ev(`window.__setVis('visible')`);
  await until(() => F.visAt(hB).length > b0 + 1, 'beta told something when the hub was shown', 4000);
  assert.deepEqual(F.visAt(hB).slice(b0 + 1).map((x) => x.visible), ['true'], 'shown again: beta hears true');
  await pause(500);
  assert.equal(F.visAt(hA).length, a0, 'alpha, kept but not shown, heard nothing of the hub\'s hiding');
});

test('presence A29b: a project reached by Back or Forward hears true as a click does, and the one left that way hears false', CHROME, async (t) => {
  const F = await fixture(t, { ports: 2 });
  const [PA, PB] = F.ports;
  const hA = F.host(PA), hB = F.host(PB);
  F.list = [hello('alpha', PA), hello('beta', PB)];
  const p = await hubPage(t, F);
  await p.until('three tabs', `document.querySelectorAll('#tabs [role=tab]').length === 3`);
  await clickTab(p, 'alpha');
  await until(() => F.visAt(hA).at(-1)?.visible === 'true', 'alpha told true');
  await clickTab(p, 'beta');
  await until(() => F.visAt(hB).at(-1)?.visible === 'true', 'beta true');
  await p.ev('history.back()');
  await until(() => F.visAt(hA).at(-1)?.visible === 'true' && F.visAt(hB).at(-1)?.visible === 'false', 'Back: alpha true, beta false', 5000);
  await p.ev('history.forward()');
  await until(() => F.visAt(hB).at(-1)?.visible === 'true' && F.visAt(hA).at(-1)?.visible === 'false', 'Forward: beta true, alpha false', 5000);
});

test("presence A29c: every load of a frame hears that frame's hub-visible again, within 2 s: one made when its tab is first chosen, the shown one reloaded, one pointed at a moved port, and one reloaded while the hub's tab is hidden hears false", CHROME, async (t) => {
  const F = await fixture(t, { ports: 3 });
  const [PA, PB, PC] = F.ports;
  const hA = F.host(PA), hC = F.host(PC);
  F.list = [hello('alpha', PA), hello('beta', PB)];
  const p = await hubPage(t, F);
  await p.until('three tabs', `document.querySelectorAll('#tabs [role=tab]').length === 3`);
  // the vis heard after a frame's latest load at host, within 2 s of it
  const afterLoad = async (host, what, n) => {
    await until(() => F.loadsAt(host).length >= n, `${what}: load ${n}`, 8000);
    const load = F.loadsAt(host)[n - 1];
    const v = await until(() => F.visAt(host).find((x) => x.at >= load.at), `${what}: a hub-visible after the load`, 4000);
    assert.ok(v.at - load.at <= 2000, `${what}: heard within 2 s of its load (${v.at - load.at} ms)`);
    return v.visible;
  };
  await clickTab(p, 'alpha');
  assert.equal(await afterLoad(hA, 'made when first chosen', 1), 'true');
  const frame = `items.get(${JSON.stringify(rootOf('alpha'))}).frame`;
  await p.ev(`${frame}.contentWindow.location.href = 'http://${hA}/?again=1'`);
  assert.equal(await afterLoad(hA, 'the shown frame reloaded', 2), 'true');
  F.list = [hello('alpha', PC), hello('beta', PB)];
  await p.ev('draw()');
  assert.equal(await afterLoad(hC, 'pointed at a moved port', 1), 'true');
  await p.ev(`window.__setVis('hidden')`);
  await pause(300);
  await p.ev(`${frame}.contentWindow.location.href = 'http://${hC}/?hidden=1'`);
  await until(() => F.loadsAt(hC).length >= 2, 'reloaded while hidden: its load', 8000);
  await pause(1500);
  const load = F.loadsAt(hC)[1];
  // told on its load and again on its first hub-route (each a hubBase): every one false, never true
  const heard = F.visAt(hC).filter((x) => x.at >= load.at).map((x) => x.visible);
  assert.ok(heard.length > 0 && heard.every((v) => v === 'false'), `a load while the hub's tab is hidden hears false alone: ${JSON.stringify(heard)}`);
});

test("presence A29d: hub-visible goes to the frame's own origin only: the shown frame navigated to another origin hears nothing, on its load or the hub's hiding", CHROME, async (t) => {
  const F = await fixture(t, { ports: 2 });
  const [PA, PD] = F.ports;
  const hA = F.host(PA), hD = F.host(PD);
  F.list = [hello('alpha', PA)];
  const p = await hubPage(t, F);
  await p.until('two tabs', `document.querySelectorAll('#tabs [role=tab]').length === 2`);
  await clickTab(p, 'alpha');
  await until(() => F.visAt(hA).at(-1)?.visible === 'true', 'alpha told true');
  await p.ev(`items.get(${JSON.stringify(rootOf('alpha'))}).frame.contentWindow.location.href = 'http://${hD}/elsewhere'`);
  await until(() => F.loadsAt(hD).length >= 1, 'the frame, on another origin', 8000);
  await pause(800);
  await p.ev(`window.__setVis('hidden')`);
  await pause(800);
  await p.ev(`window.__setVis('visible')`);
  await pause(800);
  assert.deepEqual(F.visAt(hD), [], 'the frame on another origin heard no hub-visible');
});
