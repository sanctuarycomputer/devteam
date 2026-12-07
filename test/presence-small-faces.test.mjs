// Small faces of who else is here (kit-641, dashboard-shell@8): on the sidebar's page links, the page's own tab,
// the side peek's header, the artifact viewer's bar and each thread row, each opening kit-635's popover at that
// face. A27 to A29 run the shell block in vm: presenceFaces.where picks the people with a shown connection a test
// passes, never you; presenceFaces.small draws at most three faces then +n, every one a role=button span, never a
// button (a face sits inside tabs, links and thread rows), tabindex -1 inside one; and the block still runs in an
// empty context and adds no top-level name.
//
// Ports: +20 the fleet's hub, +21..45 its instance base (the dashboard is pinned on a free port, the hub's list
// scans the base). Every test file claims a block of its own (lib/ports.mjs), so no other file's offsets can collide.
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
import { openPresence, startPresenceFake } from './lib/presence-fake.mjs';
import { dashboardOnFreePort, PORTS, threadsFixture } from './lib/kit.mjs';
import { landArtifact } from './lib/dashboard-page.mjs';

// ---- the shell block in vm ----
const DASH = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'devteam', 'dashboard');
const INDEX = fs.readFileSync(path.join(DASH, 'index.html'), 'utf8');
const block = (src, name) => {
  const a = src.indexOf(`/* ${name} start */`), b = src.indexOf(`/* ${name} end */`);
  assert.ok(a >= 0 && b > a, `the ${name} block is in the page`);
  return src.slice(a, b + `/* ${name} end */`.length);
};
const JS = block(INDEX, 'devteam-shell-js');
const plain = (x) => JSON.parse(JSON.stringify(x ?? null));
const load = (ctx = {}) => {
  const c = vm.createContext({ URLSearchParams, ...ctx });
  vm.runInContext(`${JS}\n;globalThis.S = { presenceFaces: typeof presenceFaces !== 'undefined' ? presenceFaces : undefined };`, c);
  return c.S;
};

const at = (o) => ({ page: null, tab: null, peek: null, art: null, thread: null, ...o });
const ANN_BOARD = { id: 'ann', name: 'Ann Lee', level: 'full', conns: [{ conn: 'a1', at: at({ page: 'board' }), visible: true }] };
const BO_TWO = { id: 'bo', name: 'Bo Park', level: 'view', conns: [{ conn: 'b1', at: at({ page: 'goals' }), visible: false }, { conn: 'b2', at: at({ page: 'board' }), visible: true }] };

test('presence A27: where picks the shown connections that pass the test, never you', () => {
  const { presenceFaces: F } = load();
  assert.equal(typeof F.where, 'function', 'presenceFaces.where exists');
  const people = [
    { id: 'owner', name: 'Owner', conns: [{ conn: 'o1', at: at({ page: 'board' }), visible: true }] },
    ANN_BOARD,
    { id: 'hid', name: 'Hid Den', conns: [{ conn: 'h1', at: at({ page: 'board' }), visible: false }] },
    { id: 'cy', name: 'Cy Diaz' },
    { id: 'di', name: 'Di Egan', conns: [{ conn: 'd1', at: null, visible: true }] },
    null,
    { name: 'No Id', conns: [{ conn: 'n1', at: at({ page: 'board' }), visible: true }] },
  ];
  const onBoard = (a) => a.page === 'board';
  assert.deepEqual(plain(F.where(people, { you: 'owner', test: onBoard }).map((x) => x.person.id)), ['ann'], 'only Ann: not you, a hidden one, one with no conns, a bad at, a null, one with no id');
  assert.deepEqual(plain(F.where(people, { you: { id: 'owner' }, test: onBoard }).map((x) => x.person.id)), ['ann'], 'you as { id } too');
  // a person shows where a shown connection is, never where only a hidden one is; conn is the first that passes
  assert.deepEqual(plain(F.where([BO_TWO], { you: 'owner', test: (a) => a.page === 'goals' })), [], "Bo's hidden connection on Goals counts for nothing");
  assert.equal(F.where([BO_TWO], { you: 'owner', test: onBoard })[0].conn.conn, 'b2', "Bo's shown connection on Board");
  assert.deepEqual(plain(F.where(people, { you: 'owner', test: () => { throw new Error('x'); } })), [], 'a test that throws picks nobody');
  assert.deepEqual(plain(F.where('nope', { you: 'owner', test: onBoard })), [], 'people not a list: nobody');
  assert.deepEqual(plain(F.where(people, { you: 'owner' })), [], 'no test: nobody');
});

test('presence A28: small draws three faces then +n as role=button spans, tabindex -1 inside', () => {
  const { presenceFaces: F } = load();
  assert.equal(typeof F.small, 'function', 'presenceFaces.small exists');
  const mk = (id, name, level = 'full') => ({ person: { id, name, level, conns: [] }, conn: { conn: `${id}1`, at: at({ page: 'goals' }), visible: true } });
  const five = [mk('ann', 'Ann Lee'), mk('bo', 'Bo Park', 'view'), mk('cy', 'Cy Diaz'), mk('di', 'Di Egan'), mk('ed', 'Ed Fox')];
  const html = F.small(five, { inside: true });
  const faces = [...html.matchAll(/<span class="pres-face"[^>]*>/g)].map((m) => m[0]);
  assert.equal(faces.length, 3, `three faces: ${html}`);
  assert.deepEqual(faces.map((f) => /data-face="([^"]*)"/.exec(f)[1]), ['ann', 'bo', 'cy'], 'the first three, in order');
  for (const f of faces) {
    assert.match(f, / role="button"/, 'a face is a button by role');
    assert.match(f, / tabindex="-1"/, 'inside a tab, link or row: no tab stop');
    assert.match(f, / aria-haspopup="dialog"/);
    assert.match(f, / aria-expanded="false"/);
  }
  const more = /<span class="pres-more"[^>]*>([^<]*)<\/span>/.exec(html);
  assert.ok(more, `a +n: ${html}`);
  assert.equal(more[1], '+2');
  assert.match(more[0], / data-more="di ed"/, 'the people not shown');
  assert.match(more[0], / aria-label="2 more people"/);
  assert.match(more[0], / role="button"/);
  assert.match(more[0], / tabindex="-1"/);
  assert.match(F.small(five.slice(0, 4), { inside: true }), /aria-label="1 more person"/, 'one more: singular');
  assert.ok(!/<button|<a[ >]/.test(html), 'never a button or link inside a tab, link or row');
  // outside a tab, link or row, a tab stop
  const out = F.small(five.slice(0, 2));
  assert.equal([...out.matchAll(/ tabindex="0"/g)].length, 2, `tabindex 0 outside: ${out}`);
  assert.ok(!out.includes('pres-more'), 'two people: no +n');
  // View: no eye on a small face; its title says so
  const bo = /<span class="pres-face"[^>]*data-face="bo"[^>]*>.*?<\/span>/.exec(html)[0];
  assert.match(bo, / title="Bo Park · View only"/);
  assert.match(bo, / aria-label="Bo Park · View only"/);
  assert.ok(!bo.includes('pres-lvl'), 'no eye on a small face');
  assert.match(html, / title="Ann Lee"/, 'a Full person: the name alone');
  // escaped everywhere
  const bad = F.small([mk('x"><img src=x>', '<img src=x onerror=1>')], {});
  assert.ok(!bad.includes('<img'), `escaped: ${bad}`);
  assert.match(bad, /&lt;img src=x onerror=1&gt;/);
  assert.equal(F.small([], {}), '', 'nobody: nothing');
  assert.equal(F.small('nope', {}), '', 'not a list: nothing');
});

// the block's top-level names at main (e10f06164), by the regex below; the block adds none (dashboard-shell@8 hangs
// what it adds off presenceFaces and presence)
const NAMES = ['escHtml', 'shellText', 'TAB_PANEL', 'TAB_ID', 'goodPanel', 'goodTabId', 'tabSelected', 'tabBar', 'tabPanel', 'tabStep', 'bindTabBar', 'shellCols', 'shellCells', 'shellKey', 'shellNum', 'shellText2', 'sortRows', 'nextSort', 'dbTable', 'bindDbTable', 'props', 'GOAL_STEP_WORDS', 'goalSteps', 'heartbeat', 'PULSE_STATES', 'statusPill', 'FLEET_MODES', 'fleetSwitch', 'bindFleetSwitch', 'SHELL_PAGES', 'registerPage', 'shellPages', 'threadsTabs', 'STATE_KEYS', 'stateKeys', 'peekHead', 'parseHead', 'headFor', 'stampFor', 'withPage', 'closeTarget', 'REMEMBERED', 'FILTERS_KEY', 'storedFilters', 'rememberedFilters', 'saveFilters', 'PRESENCE_TABS', 'presenceHash', 'presenceAt', 'presenceWords', 'presenceGo', 'presenceFaces', 'presence'];

test("presence A29: the block runs in an empty vm and declares no top-level name beyond @6's", () => {
  assert.doesNotThrow(() => vm.runInContext(JS, vm.createContext({})), 'the block runs in an empty context');
  const names = [...JS.matchAll(/^(?:const|let|function|class) ([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  assert.deepEqual(names, NAMES, 'the same top-level names as at main');
});

// ---- A40: the small faces in Chrome, against the fake relay ----
const HUB = PORTS + 20;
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

// one fleet, its dashboard and the dashboard's hub, on a HOME of the test's own; two threads and an artifact
let fixture = null;
function fleet() {
  fixture ??= (async () => {
    const F = threadsFixture('presence-small-faces');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'presence-small-faces-home-'));
    const t1 = F.owner(['thread', 'new', 'Small faces', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${F.goal}` })]).split('\n')[0].trim();
    const t2 = F.owner(['thread', 'new', 'Another', '--subject', JSON.stringify({ kind: 'item', ref: 'ticket:kit-9' })]).split('\n')[0].trim();
    landArtifact(F, 'pricing', {
      'artifact.json': JSON.stringify({ v: 1, title: 'Pricing', summary: 'A page', by: 'supervisor', for: [] }),
      'index.html': '<!doctype html><html><head><meta charset="utf-8"><title>Pricing</title></head><body><p>the prices</p></body></html>\n',
    });
    const env = { ...F.env({}), HOME: home, DEVTEAM_BOX: 'off', DEVTEAM_HUB_PORT: String(HUB), DEVTEAM_PORT_BASE: String(HUB + 1), DEVTEAM_HUB_RETRY_MS: '500' };
    for (const k of ['DEVTEAM_SUPERVISOR', 'DEVTEAM_PUBLIC_URL', 'TMUX', 'TMUX_PANE']) delete env[k];
    const { dash, port } = await dashboardOnFreePort(F.old, env);
    await until(async () => (await fetch(`http://127.0.0.1:${HUB}/instances.json`)).ok, 'the hub listening', 60000);
    return { F, dash, port, home, t1, t2 };
  })();
  return fixture;
}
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
// /presence socket, both ends.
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
  const f = { refuse: false, upgrades: [], piped: new Set() };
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
async function page(chrome, url, { width = 1200, height = 800, init = [] } = {}) {
  const p = await chrome.newPage();
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  for (const source of init) await p.send('Page.addScriptToEvaluateOnNewDocument', { source });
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
// the people, opened in order, each closed after the test; a person with `also` opens a second connection there
async function people(t, fake, list) {
  const out = {};
  for (const x of list) {
    out[x.id] = await person(fake, x);
    t.after(() => out[x.id].close());
    if (x.also) { const c = await person(fake, { ...x, ...x.also }); t.after(() => c.close()); }
  }
  return out;
}
// a page at `head` behind a fresh fake and front, with these people there
async function setup(t, head, list, opts = {}) {
  const { port } = await fleet();
  const fake = await startPresenceFake();
  t.after(() => fake.close());
  const fr = await front(port, fake.port);
  const ps = await people(t, fake, list);
  const p = await page(await browser(), `http://127.0.0.1:${fr.port}/${head}`, opts);
  t.after(() => shut(p));
  await until(() => fake.stats().some((s) => s.id === 'owner' && s.here), 'the page here on the fake', 15000);
  return { fake, fr, ps, p };
}
// the small faces' ids under `sel`
const smIds = (p, sel) => p.ev(`[...document.querySelectorAll(${JSON.stringify(`${sel} .pres-sm [data-face]`)})].map((e) => e.dataset.face)`);
const rectOf = (p, sel) => p.ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
async function clickOn(p, sel) {
  const r = await rectOf(p, sel);
  assert.ok(r, `${sel} is on the page`);
  await p.clickAt(r.x, r.y);
}
const POP_OPEN = "(() => { const e = document.querySelector('.pres-pop'); return !!e && !e.hidden && e.getClientRects().length > 0; })()";
const popText = (p) => p.ev("document.querySelector('.pres-pop')?.innerText ?? ''");
const ANN = { id: 'ann', name: 'Ann Lee' };
const BO = { id: 'bo', name: 'Bo Park', level: 'view' };
const CY = { id: 'cy', name: 'Cy Diaz' };
const DI = { id: 'di', name: 'Di Egan' };
const ED = { id: 'ed', name: 'Ed Fox' };
const GOALS_TAB = (id) => `#tab-goals-pane-${id}`;

test('presence A40: (a) the sidebar', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { ps, p } = await setup(t, '#board', [{ ...ANN, at: { page: 'goals' } }, { ...BO, at: { page: 'board' }, also: { at: { page: 'overview' }, visible: false } }]);
  await untilEq(() => smIds(p, '.side a[href="#goals"]'), ['ann'], "Goals' link: Ann");
  assert.deepEqual(await smIds(p, '.side a[href="#board"]'), ['bo'], "Board's link: Bo");
  assert.deepEqual(await smIds(p, '.side a[href="#overview"]'), [], "Overview's link: none (Bo's connection there is hidden)");
  assert.equal(await p.ev("document.querySelectorAll('.pres-sm [data-face=\"owner\"]').length"), 0, 'never your own face');
  assert.ok(await p.ev("(() => { const s = document.querySelector('.side a[href=\"#goals\"] .pres-sm'); return !!s && s.nextElementSibling === document.getElementById('n-goals'); })()"), "Goals' stack is right before its count");
  const sm = await rectOf(p, '.side a[href="#goals"] .pres-sm'), count = await rectOf(p, '#n-goals');
  assert.ok(count.left - sm.right >= 0 && count.left - sm.right <= 8, `the stack's right edge ${sm.right} within 8 px of the count's left ${count.left}`);
  // a popover open from Ann's face there, and the stack changes: the face it came from stays marked (task-3 F1)
  await clickOn(p, '.side a[href="#goals"] .pres-sm [data-face="ann"]');
  await until(() => p.ev(POP_OPEN), "the popover open from Ann's face", 5000);
  ps.bo.say({ page: 'goals' });
  await untilEq(() => smIds(p, '.side a[href="#goals"]'), ['ann', 'bo'], "Goals' link: Ann, then Bo");
  await sleep(200);
  assert.equal(await p.ev("document.querySelector('.side a[href=\"#goals\"] .pres-sm [data-face=\"ann\"]').getAttribute('aria-expanded')"), 'true', "Ann's face still marked after the stack changed");
});

test("presence A40: (b) the page's own tab", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { p } = await setup(t, '#goals?gt=met&th=threads', [{ ...ANN, at: { page: 'goals' } }, { ...BO, at: { page: 'goals', tab: 'met' } }, { ...CY, at: { page: 'goals', tab: 'inbox' } }]);
  await untilEq(() => smIds(p, GOALS_TAB('active')), ['ann'], "Active's tab: Ann (no tab: the first)");
  assert.deepEqual(await smIds(p, GOALS_TAB('met')), ['bo'], "Met's tab: Bo");
  assert.deepEqual(await smIds(p, GOALS_TAB('letgo')), [], "Let go's tab: none");
  assert.ok(await p.ev("!!document.querySelector('#th-tabs [role=\"tab\"]')"), 'the side panel is open on its tabs');
  assert.equal(await p.ev("[...document.querySelectorAll('[role=\"tab\"]')].filter((e) => !e.closest('main.page') && e.querySelector('.pres-sm [data-face]')).length"), 0, 'no tab outside main.page holds a face');
  assert.equal(await p.ev("[...document.querySelectorAll('[role=\"tab\"] .pres-sm [data-face=\"cy\"]')].length"), 0, 'Cy (on a side-panel tab) is on no tab');
});

test('presence A40: (c) three then +n', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { ps, p } = await setup(t, '#board', [ANN, BO, CY, DI, ED].map((x) => ({ ...x, at: { page: 'goals' } })));
  const LINK = '.side a[href="#goals"]';
  await untilEq(() => smIds(p, LINK), ['ann', 'bo', 'cy'], "Goals' link: the first three");
  assert.equal(await p.ev(`document.querySelector('${LINK} .pres-sm .pres-more')?.textContent`), '+2');
  await clickOn(p, `${LINK} .pres-sm .pres-more`);
  await until(() => p.ev(POP_OPEN), 'the popover open from +2', 5000);
  const text = await popText(p);
  for (const n of ['Di Egan', 'Ed Fox']) assert.ok(text.includes(n), `${n} in the +2 popover: ${text}`);
  for (const n of ['Ann Lee', 'Bo Park', 'Cy Diaz']) assert.ok(!text.includes(n), `${n} not in the +2 popover: ${text}`);
  // its stack taken out and drawn again: the popover stays open where it was (task-2 F1)
  const was = await rectOf(p, '.pres-pop');
  await p.ev(`document.querySelector('${LINK} .pres-sm').remove()`);
  ps.ann.say({ page: 'goals', peek: 'ticket/kit-3' });
  await until(() => p.ev(`!!document.querySelector('${LINK} .pres-sm .pres-more')`), "Goals' stack drawn again", 5000);
  await sleep(200);
  assert.ok(await p.ev(POP_OPEN), 'the popover still open');
  assert.deepEqual(await rectOf(p, '.pres-pop'), was, 'the popover where it was');
  // the page bar's +n: the bar's own list, under the bar
  await clickOn(p, '[data-presence-faces] .pres-more');
  await until(async () => (await popText(p)).includes('Ed Fox') && !(await popText(p)).includes('Di Egan'), "the bar's +1 popover: Ed only", 5000);
  const bar = await rectOf(p, 'header.pagebar'), pop = await rectOf(p, '.pres-pop');
  assert.ok(Math.abs(pop.top - (bar.bottom + 6)) <= 1, `the bar's popover under the bar: top ${pop.top}, bar bottom ${bar.bottom}`);
});

test('presence A40: (d) the peek header', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { p } = await setup(t, '#board?p=ticket/kit-1', [{ ...ANN, at: { page: 'board', peek: 'ticket/kit-1' } }, { ...BO, at: { page: 'board', peek: 'ticket/kit-2' } }]);
  await untilEq(() => smIds(p, '.drawer-head'), ['ann'], 'the peek header: Ann, not Bo');
  assert.ok(await p.ev("document.querySelector('.drawer-head .end').firstElementChild?.matches('.pres-sm')"), 'first in .end');
  assert.equal(await p.ev("document.querySelector('.drawer-head .pres-sm [data-face]').getAttribute('tabindex')"), '0', 'a tab stop in the peek header');
});

test('presence A40: (e) the viewer bar', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { p } = await setup(t, '#library?p=artifact/main/pricing', [{ ...ANN, at: { page: 'library', art: 'pricing@main' } }, { ...BO, at: { page: 'library', art: 'pricing@wt/x' } }]);
  await untilEq(() => smIds(p, '.av-bar'), ['ann'], 'the viewer bar: Ann, not Bo');
  assert.ok(await p.ev("document.querySelector('.av-bar > .av-head').nextElementSibling?.matches('.pres-sm')"), 'right after .av-head');
  const st = await p.ev("(() => { const s = getComputedStyle(document.querySelector('.av-bar .pres-sm [data-face=\"ann\"]')); return { height: s.height, bg: s.backgroundColor }; })()");
  assert.equal(st.height, '16px', 'styled inside .no-shell: 16 px');
  assert.notEqual(st.bg, 'rgba(0, 0, 0, 0)', 'styled inside .no-shell: a background');
  assert.equal(await p.ev("document.querySelector('.av-bar .pres-sm [data-face]').getAttribute('tabindex')"), '0', 'a tab stop in the viewer bar');
});

test('presence A40: (f) a thread row', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { t1, t2 } = await fleet();
  // on the dashboard the Threads list is the Inbox feed's Threads filter, in #th-inbox (#th-pane's list is the /view/ tab's)
  const { p } = await setup(t, '#board?th=threads', [{ ...ANN, at: { page: 'board', thread: t1 } }]);
  await untilEq(() => smIds(p, `#th-inbox [data-tl-open="${t1}"]`), ['ann'], "the thread's row: Ann");
  assert.ok(await p.ev(`!!document.querySelector('#th-inbox [data-tl-open="${t2}"]')`), 'the other row is there');
  assert.deepEqual(await smIds(p, `#th-inbox [data-tl-open="${t2}"]`), [], 'the other row: none');
  assert.ok(await p.ev(`document.querySelector('#th-inbox [data-tl-open="${t1}"]').lastElementChild?.matches('.pres-sm')`), 'last in the row');
});

test('presence A40: (g) spans, never buttons; one stop per bar', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { p } = await setup(t, '#goals?gt=met&th=threads', [{ ...ANN, at: { page: 'goals' } }, { ...BO, at: { page: 'goals', tab: 'met' } }]);
  await untilEq(() => smIds(p, GOALS_TAB('met')), ['bo'], "Met's tab: Bo");
  const faces = await p.ev("[...document.querySelectorAll('.pres-sm [data-face], .pres-sm .pres-more')].map((e) => ({ tag: e.tagName, role: e.getAttribute('role'), tabindex: e.getAttribute('tabindex'), inside: !!e.parentElement.closest('[role=\"tab\"], a, button'), nested: e.closest('.pres-sm').querySelectorAll('button, a').length }))");
  assert.ok(faces.length >= 3, `faces on the tabs and the links: ${JSON.stringify(faces)}`);
  for (const f of faces) {
    assert.equal(f.tag, 'SPAN', 'a span');
    assert.equal(f.role, 'button', 'role=button');
    assert.equal(f.nested, 0, 'no button or link in a stack');
    if (f.inside) assert.equal(f.tabindex, '-1', 'inside a tab, link or row: tabindex -1');
  }
  assert.equal(await p.ev("document.querySelector('section[data-page=\"goals\"] [role=\"tablist\"]').querySelectorAll('[tabindex=\"0\"]').length"), 1, "Goals' tab bar: one tab stop");
});
