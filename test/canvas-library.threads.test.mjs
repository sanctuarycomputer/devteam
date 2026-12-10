// kit-665: every open of a canvas goes to the canvas page. showArtifact, which every frame-viewer open
// reaches (the dashboard's #artifact/… heads: an Inbox row, a #talk/ link, a cold link; a viewer tab), sends a
// canvas to /view/canvas/<slug> (on its branch while open for editing, else ?at=main) at the opening thread's
// node (#node=<id>), by location.replace; a plain artifact opens the frame viewer as before; the thread card
// of a canvas subject says no "changed since". Headless Chrome against a real dashboard over a scratch
// project: one project, one dashboard and one Chrome for the file, each test putting the state it needs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fleetFixture, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive } from './lib/chrome.mjs';
import { FILE, fileChrome, devtoolsOf, tabsOf, closeTabs, tabOn } from './lib/dashboard-library-fixture.mjs';
import { staticPage } from '../docs/devteam/scripts/canvas.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const ART = 'docs/devteam/project/artifacts';
const BR = 'chore-canvas-demo';
const STALE = '0123456789ab';

// ---- the project (copied from test/canvas-library.page.test.mjs, kept small) ----
function project(name) {
  const F = fleetFixture(name);
  const run = (args, role = SUP) => { const r = F.run(F.old, args, role); return { ...r, text: `${r.out}\n${r.err}` }; };
  const ok = (args, role = SUP) => { const r = run(args, role); assert.equal(r.status, 0, `${args.join(' ')}\n${r.text}`); return r.out; };
  const wt = path.join(F.old, '.worktrees', BR);
  const file = path.join(wt, ART, 'demo', 'canvas.json');
  const landedMark = path.join(F.old, 'docs/devteam/run/canvas/demo.landed');
  return { ...F, runIn: F.run, run, ok, wt, file, landedMark };
}
// canvas new with n-card on its one page, and a plain artifact beside it, committed and pushed on the branch
function seed(P) {
  P.ok(['canvas', 'new', 'demo', '--title', 'Demo canvas', '--summary', 'A canvas to test with']);
  const doc = { canvas: 1, rev: 1, tokens: {}, pages: [{ id: 'p-main', name: 'Main', children: ['n-card'] }], nodes: { 'n-card': { type: 'rect', parent: 'p-main', name: 'Card', x: 0, y: 0, size: { w: 120, h: 80 }, fill: '#e5e7eb' } } };
  fs.writeFileSync(P.file, `${JSON.stringify(doc, null, 2)}\n`);
  fs.writeFileSync(path.join(path.dirname(P.file), 'index.html'), staticPage(doc).html);
  const made = P.runIn(P.wt, ['artifact', 'new', 'plain', '--title', 'Plain page', '--summary', 'A page that is not a canvas'], SUP);
  assert.equal(made.status, 0, `artifact new plain\n${made.out}\n${made.err}`);
  P.g(['add', '-A'], P.wt);
  P.g(['commit', '-qam', 'canvas demo: rev 1'], P.wt);
  P.g(['push', '-q', 'origin', BR], P.wt);
}
function landOnMain(P) {
  P.g(['fetch', '-q', 'origin'], P.old);
  P.g(['merge', '-q', '--no-ff', '-m', `Merge ${BR}`, `origin/${BR}`], P.old);
  P.g(['push', '-q', 'origin', 'main'], P.old);
  P.g(['worktree', 'remove', '--force', P.wt], P.old);
}
function onlyOnMain(P) {
  fs.rmSync(P.landedMark, { force: true });
  if (fs.existsSync(P.wt)) P.g(['worktree', 'remove', '--force', P.wt], P.old);
  if (execFileSync('git', ['branch', '--list', BR], { cwd: P.old, encoding: 'utf8' }).trim()) P.g(['branch', '-q', '-D', BR], P.old);
}
function openClean(P) {
  fs.rmSync(P.landedMark, { force: true });
  if (!fs.existsSync(P.wt)) P.ok(['canvas', 'edit', 'demo']);
  else P.g(['checkout', '-q', '--', `${ART}/demo`], P.wt);
}
// a thread on subject (the owner's), resolved after the test; its id
function thread(t, title, subject) {
  const id = P.ok(['thread', 'new', title, '--subject', JSON.stringify(subject), '--owner'], {}).split('\n')[0].trim();
  assert.match(id, /^t-/, `a thread made: ${id}`);
  t.after(() => P.run(['thread', 'resolve', id, '--outcome', 'the test is done'], {}));
  return id;
}
const pin = (t, extra = {}) => thread(t, 'On the card', { kind: 'artifact', slug: 'demo', at: BR, anchor: { node: 'n-card' }, ...extra });

let P;
let d;
let base;
before(async () => {
  if (!canDrive) return;
  P = project('k665-threads');
  seed(P);
  landOnMain(P);
  // each read builds afresh (no 20 s reuse, never the last build at once): a test's state is files, not the log
  d = await dashboardOnFreePort(P.old, P.env({ DEVTEAM_DATA_REUSE_MS: '0', DEVTEAM_DATA_QUICK_MS: '600000' }));
  base = `http://127.0.0.1:${d.port}`;
});
after(async () => { await FILE.chrome?.close(); await d?.dash.stop(); P?.done(); });

// ---- the tab ----
const ERRS = "window.__errs = []; addEventListener('error', (e) => window.__errs.push(String(e.message))); addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason)));";
// a frame in the hub sees window.parent (and window.top) as the hub's window, not its own
const FRAMED = "(() => { const hub = { postMessage() {} }; for (const k of ['parent', 'top']) { try { Object.defineProperty(window, k, { value: hub, configurable: true }); } catch {} } })();";
// A tab of the file's Chrome at `at` (a path with its query and hash), closed after the test; errors the page
// throws are kept in window.__errs (the dashboard's and the canvas page's alike); framed: FRAMED on each document.
// headers: sent on each of the tab's requests (a person, as the box's gateway would put it)
async function tab(t, at, { framed = false, headers = null } = {}) {
  const chrome = await fileChrome();
  const dt = await devtoolsOf(chrome);
  const had = new Set(await tabsOf(dt));
  t.after(() => closeTabs(dt, had));
  const { p } = await tabOn(chrome, d.port);
  if (headers) { await p.send('Network.enable'); await p.send('Network.setExtraHTTPHeaders', { headers }); }
  await p.send('Page.enable');
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: framed ? `${ERRS}\n${FRAMED}` : ERRS });
  await p.send('Page.navigate', { url: `${base}${at}` });
  const soon = async (expr, what, ms = 20000) => {
    for (const end = Date.now() + ms; ;) {
      let v = null;
      try { v = await p.ev(expr); } catch { v = null; }
      if (v) return v;
      if (Date.now() > end) {
        const seen = await p.ev("JSON.stringify({ href: location.href, state: document.body && document.body.dataset.state, card: document.getElementById('pinCard') && [document.getElementById('pinCard').hidden, document.getElementById('pinCard').dataset.thread], errs: window.__errs })").catch((e) => e.message);
        assert.fail(`timed out: ${what}; the page: ${seen}`);
      }
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  return { p, soon };
}
// the dashboard's positive controls: its data loaded (the demo canvas's rows in DATA) and the thread listed in TL.threads
async function dashReady(soon, id) {
  await soon("typeof DATA !== 'undefined' && !!DATA && (DATA.library?.artifacts ?? []).some((a) => a.slug === 'demo')", 'the dashboard\'s data loaded, the demo canvas listed (positive control)');
  if (id) await soon(`TL.threads.some((x) => x.id === ${JSON.stringify(id)})`, 'the thread in TL.threads (positive control)');
}
// the canvas page: at path (with its query), its hash, ready with its layers listed
const canvasAt = (search, hash) => `location.pathname === '/view/canvas/demo' && location.search === ${JSON.stringify(search)} && location.hash === ${JSON.stringify(hash)} && document.body.dataset.state === 'ready' && document.querySelectorAll('#layers [role=treeitem]').length > 0`;
const selected = "[...document.querySelectorAll('#layers [role=treeitem][aria-selected=true]')].map((r) => r.dataset.node).join(',')";
const cardOf = (id) => `(() => { const c = document.getElementById('pinCard'); return !!c && !c.hidden && c.dataset.thread === ${JSON.stringify(id)}; })()`;
// at the canvas page on its branch at n-card: n-card selected and the pin's card open
async function atPin(p, soon, id, tag) {
  await soon(canvasAt('', '#node=n-card'), `${tag} the canvas page on its branch at #node=n-card`);
  await soon(`${selected} === 'n-card'`, `${tag} n-card selected`);
  await soon(cardOf(id), `${tag} the pin's card open`);
  assert.deepEqual(await p.ev('window.__errs'), [], `${tag} no error`);
}

test('T1: a pin thread on n-card opened from its row in the threads panel arrives at /view/canvas/demo#node=n-card, n-card selected, its card open', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  openClean(P);
  const id = pin(t);
  const { p, soon } = await tab(t, '/#overview?th=threads');
  await dashReady(soon, id);
  const row = `document.querySelector('#tl-list button.th-row[data-tl-open=${JSON.stringify(id)}]')`;
  await soon(`!!${row}`, 'T1 the thread\'s row listed under Threads');
  await p.ev(`${row}.click()`);
  await atPin(p, soon, id, 'T1');
});

test('T2: the same thread opened from its #talk/<id> link does the same', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  openClean(P);
  const id = pin(t);
  const { p, soon } = await tab(t, '/#overview');
  await dashReady(soon, id);
  await p.ev(`location.hash = ${JSON.stringify(`#talk/${id}`)}`);
  await atPin(p, soon, id, 'T2');
});

test('T3: with the worktree gone (only main has the canvas), the pin thread opens /view/canvas/demo?at=main#node=n-card, n-card selected', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  onlyOnMain(P);
  const id = pin(t);
  const { p, soon } = await tab(t, '/#overview');
  await dashReady(soon, id);
  await p.ev(`location.hash = ${JSON.stringify(`#talk/${id}`)}`);
  await soon(canvasAt('?at=main', '#node=n-card'), 'T3 the canvas page at main at #node=n-card');
  await soon(`${selected} === 'n-card'`, 'T3 n-card selected');
  assert.deepEqual(await p.ev('window.__errs'), [], 'T3 no error');
});

test('T4: the thread card of a canvas subject with a stale fp, drawn in place, says no "changed since"; a plain artifact\'s does (control)', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  openClean(P);
  const canvas = thread(t, 'Canvas card stale', { kind: 'artifact', slug: 'demo', at: BR, fp: STALE, anchor: { node: 'n-card' } });
  const plain = thread(t, 'Plain card stale', { kind: 'artifact', slug: 'plain', at: 'main', fp: STALE });
  const { p, soon } = await tab(t, '/#overview');
  await dashReady(soon, canvas);
  await soon(`TL.threads.some((x) => x.id === ${JSON.stringify(plain)})`, 'T4 the plain thread in TL.threads (positive control)');
  await soon(`(DATA.library?.artifacts ?? []).some((a) => a.slug === 'demo' && a.at === ${JSON.stringify(BR)} && typeof a.fp === 'string' && a.fp !== ${JSON.stringify(STALE)})`, 'T4 the canvas draft\'s row has an fp, not the subject\'s (positive control)');
  const card = async (id, title) => {
    await p.ev(`tlOpen(${JSON.stringify(id)}, false); void 0`);
    await soon(`document.getElementById('tl-c-title')?.textContent === ${JSON.stringify(title)} && document.getElementById('tl-c-ctx')?.textContent.trim() !== ''`, `T4 the card of "${title}" drawn (positive control)`);
    assert.equal(await p.ev("location.pathname + location.hash"), '/#overview', `T4 "${title}": no navigation`);
    return p.ev("document.getElementById('tl-c-ctx').textContent");
  };
  assert.match(await card(plain, 'Plain card stale'), /changed since/, 'T4 control: a plain artifact\'s stale fp says "changed since"');
  assert.doesNotMatch(await card(canvas, 'Canvas card stale'), /changed since/, 'T4 a canvas subject: no "changed since"');
  assert.deepEqual(await p.ev('window.__errs'), [], 'T4 no error');
});

// the ruling (m-20261209-182658196 (3)): a canvas marked landed opens at main though its worktree is there,
// by the Library's rows (a pin thread) and by the doc reads (a viewer tab, which has no rows) (task-5 F1)
test('T9: a canvas marked landed, its worktree there: its pin thread and its viewer tab at the branch open /view/canvas/demo?at=main', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  openClean(P);
  fs.mkdirSync(path.dirname(P.landedMark), { recursive: true });
  fs.writeFileSync(P.landedMark, '');
  t.after(() => fs.rmSync(P.landedMark, { force: true }));
  assert.ok(fs.existsSync(P.wt), 'T9 control: the worktree is there');
  const id = pin(t);
  const dash = await tab(t, '/#overview');
  await dashReady(dash.soon, id);
  await dash.soon("(DATA.library?.artifacts ?? []).some((a) => a.slug === 'demo' && a.canvas_open === false)", 'T9 control: the draft row says not open');
  await dash.p.ev(`location.hash = ${JSON.stringify(`#talk/${id}`)}`);
  await dash.soon(canvasAt('?at=main', '#node=n-card'), 'T9 the pin thread: the canvas page at main at #node=n-card');
  const viewer = await tab(t, `/view/artifact/demo?at=${BR}`);
  await viewer.soon(canvasAt('?at=main', ''), 'T9 the viewer tab: the canvas page at main');
  assert.deepEqual(await viewer.p.ev('window.__errs'), [], 'T9 no error');
});

test('V1: the viewer tab /view/artifact/demo, and ?at=chore-canvas-demo, arrive at the canvas page', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  openClean(P);
  for (const at of ['/view/artifact/demo', `/view/artifact/demo?at=${BR}`]) {
    const { p, soon } = await tab(t, at);
    await soon(canvasAt('', ''), `V1 ${at}: the canvas page on its branch`);
    assert.deepEqual(await p.ev('window.__errs'), [], `V1 ${at}: no error`);
  }
});

test('T5: a cold load of #artifact/wt/chore-canvas-demo/demo arrives at the canvas page', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  openClean(P);
  const { p, soon } = await tab(t, `/#artifact/wt/${BR}/demo`);
  await soon(canvasAt('', ''), 'T5 the canvas page on its branch');
  assert.deepEqual(await p.ev('window.__errs'), [], 'T5 no error');
});

test('T6: Back from the canvas page lands on the dashboard head it came from, and stays there', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  openClean(P);
  const { p, soon } = await tab(t, '/#overview');
  await dashReady(soon, null);
  const from = await p.ev('location.href');
  await p.ev(`location.hash = ${JSON.stringify(`#artifact/wt/${BR}/demo`)}`);
  await soon(canvasAt('', ''), 'T6 the canvas page');
  await p.ev('history.back()');
  await soon(`location.href === ${JSON.stringify(from)}`, 'T6 Back: the head before');
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(await p.ev('location.href'), from, 'T6 still on the head before (no bounce into the canvas)');
});

test('T7: a plain artifact\'s thread still opens the frame viewer, and its viewer tab still frames it', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  openClean(P);
  const id = thread(t, 'On the plain page', { kind: 'artifact', slug: 'plain', at: 'main' });
  const framing = "!document.getElementById('artifact-view').hidden && (document.getElementById('av-frame').getAttribute('src') ?? '').startsWith('/artifact/main/plain/')";
  {
    const { p, soon } = await tab(t, '/#overview');
    await dashReady(soon, id);
    await p.ev(`location.hash = ${JSON.stringify(`#talk/${id}`)}`);
    await soon(`location.pathname === '/' && ${framing}`, 'T7 the frame viewer on plain');
    await new Promise((r) => setTimeout(r, 1000));
    assert.equal(await p.ev(`location.pathname === '/' && ${framing}`), true, 'T7 still the frame viewer');
  }
  {
    const { p, soon } = await tab(t, '/view/artifact/plain');
    await soon(`location.pathname === '/view/artifact/plain' && ${framing}`, 'T7 the viewer tab frames plain');
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(await p.ev(`location.pathname === '/view/artifact/plain' && ${framing}`), true, 'T7 the viewer tab still frames plain');
    assert.deepEqual(await p.ev('window.__errs'), [], 'T7 no error');
  }
});

// kit-1444: a pin card names the person who wrote each owner-channel turn (the turn's person, kit-252);
// an owner turn with no person (the owner on a laptop, an older line) stays "Owner"
const ANN = { id: 'p-annannannann', name: 'Ann Member' };
const ANN_SAYS = 'Ann says: make it blue';
// a pin thread begun by the owner (no person), then Ann's turn on it; its id, both turns checked in /api/threads
async function annsPin(t, tag) {
  openClean(P);
  const id = pin(t);
  P.ok(['thread', 'say', id, ANN_SAYS], { DEVTEAM_PERSON: JSON.stringify(ANN) });
  const turns = await (await fetch(`${base}/api/threads`)).json().then((j) => j.threads.find((x) => x.id === id)?.turns ?? []);
  assert.deepEqual(turns.map((u) => [u.by, u.person?.name ?? null]), [['owner', null], ['owner', ANN.name]], `${tag} /api/threads: the owner's turn has no person, Ann's names her (positive control)`);
  return id;
}
// the pin card's turns, each [label, words], once both are drawn
async function cardTurns(p, soon, tag) {
  await soon("document.querySelectorAll('#pinCard .turn').length === 2", `${tag} both turns on the card`);
  return JSON.parse(await p.ev("JSON.stringify([...document.querySelectorAll('#pinCard .turn')].map((u) => [u.querySelector('.who').textContent, u.querySelector('.text').textContent]))"));
}

test('W1: on the owner\'s page a pin card labels a member\'s turn with their name and the owner\'s turn as Owner', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  const id = await annsPin(t, 'W1');
  const { p, soon } = await tab(t, '/view/canvas/demo#node=n-card');
  await atPin(p, soon, id, 'W1');
  const [owner, ann] = await cardTurns(p, soon, 'W1');
  assert.equal(owner[0], 'Owner', 'W1 the owner\'s turn (no person) labelled Owner');
  assert.deepEqual(ann, [ANN.name, ANN_SAYS], 'W1 Ann\'s turn labelled with her name, not Owner');
  assert.deepEqual(await p.ev('window.__errs'), [], 'W1 no error');
});

test('W2: on a member\'s own page her turn on a pin card is under her name, never Owner', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  const id = await annsPin(t, 'W2');
  // Ann's page: her person on every request, as the box's gateway sends it
  const { p, soon } = await tab(t, '/view/canvas/demo#node=n-card', { headers: { 'x-devteam-person': `${ANN.id};name=${encodeURIComponent(ANN.name)}`, 'x-devteam-level': 'full' } });
  await atPin(p, soon, id, 'W2');
  const welcome = await p.ev("new Promise((res) => { const ws = new WebSocket(`ws://${location.host}/presence`); ws.onmessage = (e) => { res(e.data); ws.close(); }; ws.onerror = () => res('error'); setTimeout(() => res('none'), 5000); })");
  assert.equal(JSON.parse(welcome)?.you?.id, ANN.id, 'W2 the page is Ann\'s: presence welcomes her (positive control)');
  const [, ann] = await cardTurns(p, soon, 'W2');
  assert.deepEqual(ann, [ANN.name, ANN_SAYS], 'W2 Ann sees her own turn under her name, never as Owner');
  assert.deepEqual(await p.ev('window.__errs'), [], 'W2 no error');
});

test('T8: the dashboard framed in the hub (window.parent another window) still sends T2\'s thread to the canvas page', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  openClean(P);
  const id = pin(t);
  const { p, soon } = await tab(t, '/#overview', { framed: true });
  await dashReady(soon, id);
  assert.equal(await p.ev('window.parent !== window'), true, 'T8 window.parent is another window (positive control)');
  await p.ev(`location.hash = ${JSON.stringify(`#talk/${id}`)}`);
  await soon(canvasAt('', '#node=n-card'), 'T8 the canvas page on its branch at #node=n-card');
  assert.equal(await p.ev('window.parent !== window'), true, 'T8 the canvas page framed too (positive control)');
});
