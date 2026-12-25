// kit-665: the canvas page as the Library and a thread open it. `?at=main` reads main's copy read-only
// (no worktree needed); `#node=<id>` shows the page holding that node, selects it, and on the branch copy
// opens its pin's card once the pin is listed; an unknown id selects nothing. Headless Chrome against a
// real dashboard over a scratch project: one project, one dashboard and one Chrome for the file, each test
// putting the state it needs (the canvas only on main, or open for editing) and opening its own tab.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fleetFixture, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive } from './lib/chrome.mjs';
import { FILE, fileChrome, devtoolsOf, tabsOf, closeTabs, tabOn } from './lib/dashboard-library-fixture.mjs';
import { staticPage } from '../docs/devteam/scripts/canvas.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const ART = 'docs/devteam/project/artifacts';
const BR = 'chore-canvas-demo';
const NOT_OPEN = "This canvas isn't open for editing.";

// ---- the project (copied from test/canvas-library.test.mjs, kept small) ----
function project(name) {
  const F = fleetFixture(name);
  const run = (args, role = SUP) => { const r = F.run(F.old, args, role); return { ...r, text: `${r.out}\n${r.err}` }; };
  const ok = (args, role = SUP) => { const r = run(args, role); assert.equal(r.status, 0, `${args.join(' ')}\n${r.text}`); return r.out; };
  const wt = path.join(F.old, '.worktrees', BR);
  const file = path.join(wt, ART, 'demo', 'canvas.json');
  const landedMark = path.join(F.old, 'docs/devteam/run/canvas/demo.landed');
  return { ...F, runIn: F.run, run, ok, wt, file, landedMark };
}
// canvas new, then two pages (n-card on p-main; n-side and the frame n-frame holding n-deep on p-two),
// committed and pushed on the branch
function seed(P) {
  P.ok(['canvas', 'new', 'demo', '--title', 'Demo canvas', '--summary', 'A canvas to test with']);
  const node = (parent, name, x) => ({ type: 'rect', parent, name, x, y: 0, size: { w: 120, h: 80 }, fill: '#e5e7eb' });
  const frame = { type: 'frame', parent: 'p-two', name: 'Frame', x: 200, y: 0, size: { w: 200, h: 120 }, fill: '#ffffff', children: ['n-deep'] };
  const doc = { canvas: 1, rev: 1, tokens: {}, pages: [{ id: 'p-main', name: 'Main', children: ['n-card'] }, { id: 'p-two', name: 'Two', children: ['n-side', 'n-frame'] }], nodes: { 'n-card': node('p-main', 'Card', 0), 'n-side': node('p-two', 'Side', 40), 'n-frame': frame, 'n-deep': node('n-frame', 'Deep', 10) } };
  fs.writeFileSync(P.file, `${JSON.stringify(doc, null, 2)}\n`);
  fs.writeFileSync(path.join(path.dirname(P.file), 'index.html'), staticPage(doc).html);
  // and a plain artifact beside it (L6), landed with it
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
// open for editing and marked landed (its worktree still there, its session closed)
function markedLanded(P) {
  openClean(P);
  fs.mkdirSync(path.dirname(P.landedMark), { recursive: true });
  fs.writeFileSync(P.landedMark, '');
}

let P;
let d;
let base;
before(async () => {
  if (!canDrive) return;
  P = project('k665-page');
  seed(P);
  landOnMain(P);
  // each read builds afresh (no 20 s reuse, never the last build at once): a test's state is files, not the log
  d = await dashboardOnFreePort(P.old, P.env({ DEVTEAM_DATA_REUSE_MS: '0', DEVTEAM_DATA_QUICK_MS: '600000' }));
  base = `http://127.0.0.1:${d.port}`;
});
after(async () => { await FILE.chrome?.close(); await d?.dash.stop(); P?.done(); });

// ---- the page ----
// A tab of the file's Chrome on the canvas page at `at` (a path with its query and hash), closed after the
// test; errors the page throws are kept in window.__errs. Positive control: the layers list has rows.
async function canvasPage(t, at) {
  const chrome = await fileChrome();
  const dt = await devtoolsOf(chrome);
  const had = new Set(await tabsOf(dt));
  t.after(() => closeTabs(dt, had));
  const { p } = await tabOn(chrome, d.port);
  await p.send('Page.enable');
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__errs = []; addEventListener('error', (e) => window.__errs.push(String(e.message))); addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason)));" });
  await p.send('Page.navigate', { url: `${base}${at}` });
  const soon = async (expr, what, ms = 20000) => {
    for (const end = Date.now() + ms; ;) {
      let v = null;
      try { v = await p.ev(expr); } catch { v = null; }
      if (v) return v;
      if (Date.now() > end) {
        const seen = await p.ev("JSON.stringify({ href: location.href, state: document.body && document.body.dataset.state, msg: document.getElementById('msg') && document.getElementById('msg').textContent, errs: window.__errs })").catch((e) => e.message);
        assert.fail(`timed out: ${what}; the page: ${seen}`);
      }
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  await soon("document.body.dataset.state === 'ready' && document.querySelectorAll('#layers [role=treeitem]').length > 0", 'the canvas page ready, its layers listed (positive control)');
  return { p, soon };
}
const shownPage = "document.getElementById('pageSel').value";
const selected = "[...document.querySelectorAll('#layers [role=treeitem][aria-selected=true]')].map((r) => r.dataset.node).join(',')";
const marked = "[...document.querySelectorAll('#surface .sel[data-id]')].map((e) => e.dataset.id).join(',')";

test('K1: /view/canvas/demo?at=main with no worktree shows main\'s copy read-only: n-card drawn, no tools, not "isn\'t open for editing"', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  onlyOnMain(P);
  const { p } = await canvasPage(t, '/view/canvas/demo?at=main');
  assert.equal(await p.ev("!!document.querySelector('#surface [data-id=\"n-card\"]')"), true, 'K1 n-card drawn');
  assert.equal(await p.ev("document.getElementById('tools').hidden"), true, 'K1 no tools on main\'s copy');
  assert.notEqual(await p.ev("document.getElementById('msg').textContent"), NOT_OPEN, 'K1 not "isn\'t open for editing"');
  assert.deepEqual(await p.ev('window.__errs'), [], 'K1 no error');
});

test('K2: ?at=main#node=n-side shows page p-two with n-side selected; a hash change to #node=n-card shows p-main with n-card selected', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  onlyOnMain(P);
  const { p, soon } = await canvasPage(t, '/view/canvas/demo?at=main#node=n-side');
  assert.equal(await p.ev(shownPage), 'p-two', 'K2 the node\'s page shown');
  await soon(`${selected} === 'n-side' && ${marked} === 'n-side'`, 'K2 n-side selected (its layer row and its drawn node)');
  await p.ev("location.hash = '#node=n-card'");
  await soon(`${shownPage} === 'p-main' && ${selected} === 'n-card' && ${marked} === 'n-card'`, 'K2 a hash change to #node=n-card: p-main shown, n-card selected');
  assert.deepEqual(await p.ev('window.__errs'), [], 'K2 no error');
});

test('K3: #node=nope selects nothing and throws nothing', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  onlyOnMain(P);
  const { p } = await canvasPage(t, '/view/canvas/demo?at=main#node=nope');
  assert.equal(await p.ev(shownPage), 'p-main', 'K3 the first page shown');
  assert.equal(await p.ev(selected), '', 'K3 no layer row selected');
  assert.equal(await p.ev(marked), '', 'K3 no drawn node selected');
  assert.equal(await p.ev("document.body.dataset.state"), 'ready', 'K3 the page is not in error');
  assert.deepEqual(await p.ev('window.__errs'), [], 'K3 no error');
});

test('K5: ?at=main#node=n-deep (inside the frame n-frame on p-two) shows p-two with n-deep selected', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  onlyOnMain(P);
  const { p, soon } = await canvasPage(t, '/view/canvas/demo?at=main#node=n-deep');
  assert.equal(await p.ev(shownPage), 'p-two', 'K5 the page holding n-deep\'s frame shown');
  await soon(`${selected} === 'n-deep' && ${marked} === 'n-deep'`, 'K5 n-deep selected (its layer row and its drawn node)');
  assert.deepEqual(await p.ev('window.__errs'), [], 'K5 no error');
});

test('K4: on the open canvas, #node=n-card opens the card of n-card\'s pin once the pins are read', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  openClean(P);
  const subject = JSON.stringify({ kind: 'artifact', slug: 'demo', at: BR, anchor: { node: 'n-card' } });
  const id = P.ok(['thread', 'new', 'On the card', '--subject', subject, '--owner'], {}).split('\n')[0].trim();
  assert.match(id, /^t-/, `a thread made: ${id}`);
  t.after(() => P.run(['thread', 'resolve', id, '--outcome', 'the test is done'], {}));
  const { p, soon } = await canvasPage(t, '/view/canvas/demo#node=n-card');
  await soon(`!!document.querySelector('#pins .pin[data-thread=${JSON.stringify(id)}]')`, 'K4 the pin on n-card listed');
  await soon(`(() => { const c = document.getElementById('pinCard'); return !c.hidden && c.dataset.thread === ${JSON.stringify(id)}; })()`, 'K4 the pin\'s card open');
  assert.equal(await p.ev(selected), 'n-card', 'K4 n-card selected');
  assert.deepEqual(await p.ev('window.__errs'), [], 'K4 no error');
});

test('K6: #node=n-side with no pin on it: once the first pins read lists none there, a pin made on n-side later opens no card', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  openClean(P);
  const thread = (title, node) => {
    const id = P.ok(['thread', 'new', title, '--subject', JSON.stringify({ kind: 'artifact', slug: 'demo', at: BR, anchor: { node } }), '--owner'], {}).split('\n')[0].trim();
    assert.match(id, /^t-/, `a thread made: ${id}`);
    t.after(() => P.run(['thread', 'resolve', id, '--outcome', 'the test is done'], {}));
    return id;
  };
  const first = thread('On the frame first', 'n-frame');
  const { p, soon } = await canvasPage(t, '/view/canvas/demo#node=n-side');
  await soon(`!!document.querySelector('#pins .pin[data-thread=${JSON.stringify(first)}]')`, 'K6 the first pins read done (n-frame\'s pin listed, none on n-side)');
  assert.equal(await p.ev(selected), 'n-side', 'K6 n-side selected');
  const later = thread('On the side later', 'n-side');
  await soon(`!!document.querySelector('#pins .pin[data-thread=${JSON.stringify(later)}]')`, 'K6 the later pin on n-side listed');
  assert.equal(await p.ev("document.getElementById('pinCard').hidden"), true, 'K6 no card opened by the later pin');
  assert.deepEqual(await p.ev('window.__errs'), [], 'K6 no error');
});

// ---- the Library (Task 4) ----
// A tab of the file's Chrome on the dashboard's Library, closed after the test; Full by default, View with
// the gateway's headers (view: true). Positive controls: the demo canvas's card drawn, and for View the
// "View only" badge shown.
const CARD = (slug) => `document.querySelector('#lib-grid .lib-card[data-lib-id="artifact:${slug}"]')`;
const hrefs = (slug) => `(() => { const c = ${CARD(slug)}; return c ? JSON.stringify([c.querySelector('.lib-title')?.getAttribute('href'), c.querySelector('.lib-thumb')?.getAttribute('href'), c.querySelector('.lib-tab')?.getAttribute('href')]) : null; })()`;
const editOn = (slug) => `!!${CARD(slug)}?.querySelector('[data-canvas-edit]')`;
async function libraryPage(t, { view = false } = {}) {
  const chrome = await fileChrome();
  const dt = await devtoolsOf(chrome);
  const had = new Set(await tabsOf(dt));
  t.after(() => closeTabs(dt, had));
  const { p } = await tabOn(chrome, d.port);
  await p.send('Page.enable');
  if (view) {
    await p.send('Network.enable');
    await p.send('Network.setExtraHTTPHeaders', { headers: { 'x-devteam-level': 'view', 'x-devteam-person': 'vic;name=Vic' } });
  }
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__errs = []; addEventListener('error', (e) => window.__errs.push(String(e.message))); addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason)));" });
  await p.send('Page.navigate', { url: `${base}/#library` });
  const soon = async (expr, what, ms = 20000) => {
    for (const end = Date.now() + ms; ;) {
      let v = null;
      try { v = await p.ev(expr); } catch { v = null; }
      if (v) return v;
      if (Date.now() > end) {
        const seen = await p.ev(`JSON.stringify({ href: location.href, demo: ${hrefs('demo')}, rows: (DATA?.library?.artifacts ?? []).filter((a) => a.slug === 'demo').map((a) => ({ at: a.at, canvas: a.canvas, canvas_open: a.canvas_open, remote: a.remote })), errs: window.__errs })`).catch((e) => e.message);
        assert.fail(`timed out: ${what}; the page: ${seen}`);
      }
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  await soon(`!!${CARD('demo')}`, 'the demo canvas\'s card drawn (positive control)');
  if (view) await soon("(() => { const b = document.getElementById('view-only'); return !!b && !b.hidden; })()", 'the "View only" badge shown (positive control)');
  return { p, soon };
}
// the canvas page reached from a card: ready, its layers listed
const canvasReady = "location.pathname === '/view/canvas/demo' && document.body.dataset.state === 'ready' && document.querySelectorAll('#layers [role=treeitem]').length > 0";
const MAIN_LINK = '/view/canvas/demo?at=main';
const BRANCH_LINK = '/view/canvas/demo';

test('L1: a canvas only on main: its card links /view/canvas/demo?at=main (title, thumbnail, new tab); clicked, the page shows main\'s copy with no tools', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  onlyOnMain(P);
  const { p, soon } = await libraryPage(t);
  await soon(`${hrefs('demo')} === ${JSON.stringify(JSON.stringify([MAIN_LINK, MAIN_LINK, MAIN_LINK]))}`, 'L1 the card\'s title, thumbnail and new-tab links at main\'s copy');
  await p.ev(`${CARD('demo')}.querySelector('.lib-title').click()`);
  await soon(`${canvasReady} && location.search === '?at=main'`, 'L1 the canvas page at main, ready');
  assert.equal(await p.ev("!!document.querySelector('#surface [data-id=\"n-card\"]')"), true, 'L1 n-card drawn');
  assert.equal(await p.ev("document.getElementById('tools').hidden"), true, 'L1 no tools');
  assert.notEqual(await p.ev("document.getElementById('msg').textContent"), NOT_OPEN, 'L1 not "isn\'t open for editing"');
  assert.deepEqual(await p.ev('window.__errs'), [], 'L1 no error');
});

test('L2: the canvas open for editing (unchanged from main): its card links /view/canvas/demo; clicked, the page shows its tools', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  openClean(P);
  const { p, soon } = await libraryPage(t);
  await soon(`${hrefs('demo')} === ${JSON.stringify(JSON.stringify([BRANCH_LINK, BRANCH_LINK, BRANCH_LINK]))}`, 'L2 the card\'s links at the branch\'s copy');
  await p.ev(`${CARD('demo')}.querySelector('.lib-title').click()`);
  await soon(`${canvasReady} && location.search === '' && !document.getElementById('tools').hidden`, 'L2 the canvas page on its branch, its tools shown');
  assert.deepEqual(await p.ev('window.__errs'), [], 'L2 no error');
});

test('L3: Edit shows on a main-only canvas for a Full person, not for a View person, and not on a canvas open for editing', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  onlyOnMain(P);
  const full = await libraryPage(t);
  await full.soon(`${hrefs('demo')} === ${JSON.stringify(JSON.stringify([MAIN_LINK, MAIN_LINK, MAIN_LINK]))}`, 'L3 Full: the card at main');
  await full.soon(editOn('demo'), 'L3 Full: Edit on the main-only canvas');
  assert.equal(await full.p.ev(`${CARD('demo')}.querySelector('[data-canvas-edit]').textContent`), 'Edit', 'L3 the button says Edit');
  const vic = await libraryPage(t, { view: true });
  await vic.soon(`${hrefs('demo')} === ${JSON.stringify(JSON.stringify([MAIN_LINK, MAIN_LINK, MAIN_LINK]))}`, 'L3 View: the card at main');
  assert.equal(await vic.p.ev(editOn('demo')), false, 'L3 View: no Edit');
  openClean(P);
  const open = await libraryPage(t);
  await open.soon(`${hrefs('demo')} === ${JSON.stringify(JSON.stringify([BRANCH_LINK, BRANCH_LINK, BRANCH_LINK]))}`, 'L3 Full: the card at the branch');
  assert.equal(await open.p.ev(editOn('demo')), false, 'L3 Full: no Edit on a canvas open for editing');
});

test('L4: Full: pressing Edit makes the canvas worktree and arrives at /view/canvas/demo with its tools', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  onlyOnMain(P);
  const { p, soon } = await libraryPage(t);
  await soon(editOn('demo'), 'L4 Edit on the main-only canvas');
  await p.ev(`${CARD('demo')}.querySelector('[data-canvas-edit]').click()`);
  await soon(`${canvasReady} && location.search === '' && !document.getElementById('tools').hidden`, 'L4 the canvas page on its branch, its tools shown', 40000);
  assert.equal(fs.existsSync(P.wt), true, 'L4 .worktrees/chore-canvas-demo made');
  assert.equal(fs.existsSync(P.landedMark), false, 'L4 not marked landed');
  assert.deepEqual(await p.ev('window.__errs'), [], 'L4 no error');
});

test('L5: a canvas marked landed, its worktree there: its card links /view/canvas/demo?at=main and shows no Edit', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  markedLanded(P);
  t.after(() => fs.rmSync(P.landedMark, { force: true }));
  const { p, soon } = await libraryPage(t);
  await soon(`${hrefs('demo')} === ${JSON.stringify(JSON.stringify([MAIN_LINK, MAIN_LINK, MAIN_LINK]))}`, 'L5 the card at main');
  assert.equal(await p.ev(editOn('demo')), false, `L5 no Edit; rows ${await p.ev("JSON.stringify((DATA?.library?.artifacts ?? []).filter((a) => a.slug === 'demo'))")}`);
});

// a canvas edited in a worktree that isn't its own (task-1 F4, task-4 F2, ci-1 F1): its draft row there is no
// canvas draft row, so the card opens the canvas page at main and still offers Edit to a Full person
test('L7: a canvas whose newest row is a draft in another worktree: its card links /view/canvas/demo?at=main, Edit offered', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  onlyOnMain(P);
  const other = path.join(P.old, '.worktrees', 'other-work');
  P.g(['worktree', 'add', '-q', '-b', 'other-work', other, 'main'], P.old);
  t.after(() => { P.g(['worktree', 'remove', '--force', other], P.old); P.g(['branch', '-q', '-D', 'other-work'], P.old); });
  const f = path.join(other, ART, 'demo', 'canvas.json');
  const doc = JSON.parse(cliRead(fs.readFileSync, fs, f, 'utf8'));
  doc.nodes['n-card'].name = 'Card, edited elsewhere';
  fs.writeFileSync(f, `${JSON.stringify(doc, null, 2)}\n`);
  const { p, soon } = await libraryPage(t);
  await soon("(DATA?.library?.artifacts ?? []).some((a) => a.slug === 'demo' && a.at === 'other-work' && a.canvas_open === undefined)", 'L7 control: a draft row of demo at other-work, not a canvas worktree\'s');
  await soon(`${hrefs('demo')} === ${JSON.stringify(JSON.stringify([MAIN_LINK, MAIN_LINK, MAIN_LINK]))}`, 'L7 the card at main\'s canvas page');
  assert.equal(await p.ev(editOn('demo')), true, 'L7 Edit offered: a draft elsewhere is not the canvas open for editing');
});

test('L6: a plain artifact\'s card still links #artifact/main/plain, its new tab the frame viewer, with no Edit', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 60000 }, async (t) => {
  onlyOnMain(P);
  const { p, soon } = await libraryPage(t);
  await soon(`${hrefs('plain')} === ${JSON.stringify(JSON.stringify(['#artifact/main/plain', '#artifact/main/plain', '/view/artifact/plain']))}`, 'L6 the plain card\'s links as today');
  assert.equal(await p.ev(editOn('plain')), false, 'L6 no Edit on the plain artifact');
});
