// Every tab set on the dashboard is the shell's tab bar (kit-615, dashboard-shell@3 §5 and §7): Self
// Improvement (lt), Sensors (st), Goals (gt), the side panel (th), Terminal's Supervisor and Shell (a sub bar; kit-712) and
// a file peek's Rendered and Raw (a sub bar). Each is tabBar's output with its one tab panel, each choice is a
// history entry Back undoes, and with a peek open a tab change replaces the entry, so Back closes the peek.
// Headless Chrome against a real dashboard on a project of its own (threadsFixture).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { threadsFixture, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const INDEX = path.join(here, '..', 'docs', 'devteam', 'dashboard', 'index.html');
const J = JSON.stringify;
const FILE = 'docs/devteam/governance/quality.md';
const FILE_HEAD = `#file?path=${encodeURIComponent(FILE)}`;
// a page head with a peek (kit-268, dashboard-shell@2 §6): the page's canonical head plus p, written last
const withP = (head, p) => `${head}${head.includes('?') ? '&' : '?'}p=${encodeURIComponent(p)}`;
// a file's peek over Governance (its home, by its path), with its view when given
const fileP = (file, view) => withP('#governance', `file?path=${encodeURIComponent(file)}${view ? `&view=${view}` : ''}`);

// One project, its dashboard and a Chrome tab, for every test in the file.
let X = null;
const done = [];
before(async () => {
  if (!canDrive) return;
  const F = threadsFixture('tab-bars');
  done.push(() => F.done());
  const idOf = (out) => out.split('\n')[0].trim();
  // two open threads and one resolved: Open and Resolved each have a row
  for (const w of ['Where do we start?', 'Is the build green?']) F.owner(['thread', 'new', w]);
  F.owner(['thread', 'resolve', idOf(F.owner(['thread', 'new', 'Done thing'])), '--outcome', 'ok']);
  // two observations: Self Improvement's Observe tab has a count
  for (const d of ['the checkout test is slow', 'payments timed out']) F.sup(['observe', '--subject', 'app', '--kind', 'slow-test', '--detail', d]);
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  done.push(() => dash.stop());
  const chrome = await openChrome();
  done.push(() => chrome.close());
  // a tab of its own for each test: Chrome counts history.length only up to 50
  let p = null;
  done.push(() => p?.close());
  const fresh = async () => {
    if (p) await p.close();
    p = await chrome.newPage();
    await p.send('Page.enable');
    await p.send('Runtime.enable');
    await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  };
  const url = (hash) => `http://127.0.0.1:${port}/${hash}`;
  const evNav = (expr) => p.ev(expr).catch((e) => { if (/navigated or closed|Cannot find context|context was destroyed|Execution context/i.test(e.message)) return false; throw e; });
  // a wait in the page, 20 s, that says what it waited for and where the tab is
  const soon = async (expr, what) => {
    const end = Date.now() + 20000;
    for (;;) {
      const v = await evNav(expr).catch(() => false);
      if (v) return v;
      if (Date.now() > end) assert.fail(`timed out: ${what}; the tab is at ${J(await evNav('location.hash').catch(() => '?'))}`);
      await new Promise((r) => setTimeout(r, 100));
    }
  };
  const blank = async () => { await p.send('Page.navigate', { url: 'about:blank' }); await soon("location.href === 'about:blank'", 'about:blank'); };
  // a fresh visit of hash, with the browser's storage set to store first (on a page of the origin with no script)
  const load = async (hash, store = {}) => {
    await fresh();
    await blank();
    await p.send('Page.navigate', { url: url('api/threads') });
    await soon("location.pathname === '/api/threads' && document.readyState === 'complete'", 'a page of the origin');
    await p.ev(`localStorage.clear(); for (const [k, v] of Object.entries(${J(store)})) localStorage.setItem(k, v); void 0`);
    await blank();
    await p.send('Page.navigate', { url: url(hash) });
    // and loaded (kit-784): until the load event a script's hash change replaces the entry
    await soon("document.readyState === 'complete' && typeof DATA === 'object' && DATA !== null && TL.have > 0", `${hash} drawn`);
  };
  X = { get p() { return p; }, soon, load, port };
});
after(async () => { for (const f of done.reverse()) { try { await f(); } catch {} } });

const SKIP = (t) => ({ skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000, ...t });
// The tab bar whose tabs control #panel, under root: 'ok', or the first thing wrong with it
const BAR = (root, panel, sub = false) => `(() => {
  const root = document.querySelector(${J(root)});
  if (!root) return 'no ' + ${J(root)};
  const bar = [...root.querySelectorAll('[role="tablist"]')].find((b) => [...b.querySelectorAll('[role="tab"]')].some((t) => t.getAttribute('aria-controls') === ${J(panel)}));
  if (!bar) return 'no tab under ${root} controls #${panel}';
  if (bar.className !== ${J(sub ? 'tabbar sub' : 'tabbar')}) return 'the bar is class ' + J(bar.className);
  const tabs = [...bar.querySelectorAll('[role="tab"]')];
  for (const t of tabs) {
    if (t.id !== 'tab-${panel}-' + t.dataset.tab) return 'tab ' + t.dataset.tab + ' has id ' + J(t.id);
    if (t.getAttribute('aria-controls') !== ${J(panel)}) return 'tab ' + t.dataset.tab + ' controls ' + J(t.getAttribute('aria-controls'));
  }
  const on = tabs.filter((t) => t.getAttribute('aria-selected') === 'true');
  if (on.length !== 1) return on.length + ' tabs selected';
  const pane = document.getElementById(${J(panel)});
  if (!pane) return 'no #${panel}';
  if (pane.getAttribute('role') !== 'tabpanel') return '#${panel} is role ' + J(pane.getAttribute('role'));
  if (pane.getAttribute('aria-labelledby') !== on[0].id) return '#${panel} is labelled by ' + J(pane.getAttribute('aria-labelledby')) + ', not ' + J(on[0].id);
  return 'ok';
  function J(v) { return JSON.stringify(v); }
})()`;
const len = () => X.p.ev('history.length');
// A set's tab and its chosen one. Found by the hook each set keeps whatever draws it (data-tab; Terminal's Supervisor
// and Shell data-thf (kit-712), a file's Rendered and Raw data-mdview), and chosen by aria-selected, or aria-pressed on a
// toggle: the history checks (A16) hold for the behaviour, the bar checks (A15, A17) for the markup.
const hook = (s) => s.hook || 'data-tab';
const tabIn = (s, id) => `${s.root} [${hook(s)}="${id}"]`;
const chosen = (s) => `(() => { const e = document.querySelector(${J(`${s.root} [${hook(s)}][aria-selected="true"], ${s.root} [${hook(s)}][aria-pressed="true"]`)}); return e ? e.getAttribute(${J(hook(s))}) : null; })()`;
// True once an element's box reads the same twice running: the panel slides in, and a click at a box read a moment
// before lands beside the tab
const STEADY = (q) => `(() => { const e = document.querySelector(${J(q)}); if (!e) return false; const r = e.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const was = (window.__steady ||= {})[${J(q)}]; window.__steady[${J(q)}] = k; return was === k; })()`;
const press = async (q) => { await X.soon(STEADY(q), `${q} at rest`); await X.soon(STEADY(q), `${q} at rest`); await X.p.click(q); };
// The sets: where the bar is, its panel, the head it's on, two of its tabs and the head each gives; inPanel: the
// side panel's, beside a peek's scrim (the page's are under it)
const SETS = {
  lt: { name: 'Self Improvement (lt)', root: '#loop', panel: 'loop-pane', page: '#loop', a: ['observe', '#loop'], b: ['orient', '#loop/orient'] },
  st: { name: 'Sensors (st)', root: '#monitoring', panel: 'sensors-pane', page: '#sensors', a: ['production', '#sensors'], b: ['fleet', '#sensors/fleet'] },
  gt: { name: 'Goals (gt)', root: '#goals', panel: 'goals-pane', page: '#goals', a: ['active', '#goals'], b: ['met', '#goals/met'] },
  // kit-712 (dashboard-shell@4): the panel's tabs are Inbox | Terminal, Terminal giving th=supervisor; its sub tab
  // bar is now Terminal's Supervisor | Shell (Threads' Open and Resolved became the Inbox filter, a segmented
  // control, not a tab bar)
  th: { name: 'the panel (th)', root: '#th-tabs', panel: 'th-body', page: '#overview?th=inbox', a: ['inbox', '#overview?th=inbox'], b: ['terminal', '#overview?th=supervisor'], inPanel: true },
  thf: { name: "Terminal's Supervisor and Shell", root: '#th-pane', hook: 'data-thf', panel: 'th-term', sub: true, page: '#overview?th=supervisor', a: ['supervisor', '#overview?th=supervisor'], b: ['shell', '#overview?th=shell'], inPanel: true },
};

test('terminal A15: no role=tablist is hand-written in index.html outside the shell block', () => {
  // kit-1772: in the tree the page is the dashboard app: its sources, but tabBar's own (shared/shell/shell.ts), the
  // TabBar component that writes the same markup (shared/ui/tab-bar.tsx) and the specimens
  const root = path.join(here, '..', 'apps', 'dashboard', 'src');
  const files = fs.readdirSync(root, { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f) && !/\.specimens\.tsx$/.test(f) && !['shared/shell/shell.ts', 'shared/ui/tab-bar.tsx'].includes(f)).sort();
  assert.ok(files.includes('views/loop/index.tsx') && files.includes('views/goals/order.ts'), "the app's views are read");
  // markup, not a selector: role="tablist" or role="tab" not inside [ ]
  const hits = files.flatMap((f) => cliRead(fs.readFileSync, fs, path.join(root, f), 'utf8').split('\n').map((l, i) => [`${f}:${i + 1}`, l])).filter(([, l]) => /(^|[^[])role=\\?["']tab(list)?\\?["']/.test(l));
  assert.deepEqual(hits.map(([n, l]) => `${n}: ${l.trim().slice(0, 100)}`), [], 'a tab or tablist written by hand');
});

for (const s of Object.values(SETS)) {
  test(`terminal A15: ${s.name} is tabBar output with its tab panel`, SKIP(), async () => {
    await X.load(s.page);
    await X.soon(`${chosen(s)} === ${J(s.a[0])}`, `${s.name} drawn, on ${s.a[0]}`);
    assert.equal(await X.p.ev(BAR(s.root, s.panel, s.sub)), 'ok');
    // and after a choice, the panel labelled by the new tab
    await press(tabIn(s, s.b[0]));
    await X.soon(`${chosen(s)} === ${J(s.b[0])}`, `${s.b[0]} chosen`);
    assert.equal(await X.p.ev(BAR(s.root, s.panel, s.sub)), 'ok', `after choosing ${s.b[0]}`);
  });
}

for (const s of Object.values(SETS)) {
  test(`terminal A16: choosing a tab on ${s.name} adds a history entry and Back returns to the previous choice`, SKIP(), async () => {
    await X.load(s.page);
    await X.soon(`location.hash === ${J(s.a[1])} && ${chosen(s)} === ${J(s.a[0])}`, `on ${s.a[0]}`);
    const n = await len();
    await press(tabIn(s, s.b[0]));
    await X.soon(`location.hash === ${J(s.b[1])} && ${chosen(s)} === ${J(s.b[0])}`, `${s.b[0]}, in the address`);
    assert.equal(await len(), n + 1, 'a new entry');
    await X.p.ev('history.back()');
    await X.soon(`location.hash === ${J(s.a[1])} && ${chosen(s)} === ${J(s.a[0])}`, `Back: ${s.a[0]}`);
  });
}

// kit-1563: a segment the page doesn't have opens the page, rewritten in place, one that doesn't decode too
for (const [h, page] of [['#sensors/%', 'sensors'], ['#trust/100%', 'trust'], ['#goals/%zz', 'goals'], ['#board/x', 'board']]) {
  test(`subpages: ${h} opens ${page}, rewritten in place`, SKIP(), async () => {
    await X.load(h);
    const shown = "[...document.querySelectorAll('main > section[data-page]')].filter((s) => getComputedStyle(s).display !== 'none').map((s) => s.dataset.page).join()";
    await X.soon(`location.hash === ${J(`#${page}`)} && ${shown} === ${J(page)}`, `${page} shown, at its own address`);
    assert.equal(await X.p.ev('history.state.page'), `#${page}`, "the entry's page head");
  });
}

// and an entry an @10 page left, reloaded: its address and its stamp's page head, which a peek's close goes back to
test('subpages: an entry stamped with the old form, reloaded, is rewritten with its stamp', SKIP(), async () => {
  await X.load('#goals');
  await X.p.ev("history.replaceState({ page: '#goals?gt=met', depth: 0, openedHere: false }, '', '#goals?gt=met'); window.__before = 1; location.reload(); void 0");
  await X.soon(`!window.__before && location.hash === '#goals/met' && ${chosen(SETS.gt)} === 'met'`, 'reloaded on Met, at its own address');
  // kit-1772: at load Next keeps the state it finds and adds these two fields of its own to it; the rest is the page's stamp
  const { __NA, __PRIVATE_NEXTJS_INTERNALS_TREE, ...stamp } = JSON.parse(await X.p.ev('JSON.stringify(history.state)'));
  assert.deepEqual(stamp, { page: '#goals/met', depth: 0, openedHere: false });
});

// Self Improvement's counts: each tab's .n is its table's row count, none for 0 (S5)
test("terminal A15: Self Improvement's tabs carry their tables' row counts", SKIP(), async () => {
  const s = SETS.lt;
  await X.load(s.page);
  await X.soon(`${chosen(s)} === 'observe'`, 'Self Improvement drawn');
  const counts = "(() => Object.fromEntries(['observe', 'orient', 'decide', 'act'].map((t) => [t, [document.querySelector(`#loop [data-tab=\"${t}\"] .n`)?.textContent.trim() ?? '', String(LOOP_ROWS[t](DATA.ooda).length || '')]])))()";
  await X.soon(`(() => { const c = ${counts}; return c.observe[1] !== ''; })()`, 'the observations read');
  const c = await X.p.ev(counts);
  assert.ok(c.observe[1] !== '', 'the fixture has observations');
  for (const [t, [shown, rows]] of Object.entries(c)) assert.equal(shown, rows, `${t}'s count`);
});

// A count change rewrites the bar: a tab that had the focus keeps it (the bar is drawn by script now)
test('terminal A15: a focused Self Improvement tab keeps the focus when a count changes', SKIP(), async () => {
  const s = SETS.lt;
  await X.load(s.page);
  await X.soon(`${chosen(s)} === 'observe'`, 'Self Improvement drawn');
  await X.p.ev(`document.querySelector(${J(tabIn(s, 'observe'))}).focus(); void 0`);
  await X.p.ev('LOOP_N.observe = 99; loopBar(); void 0');
  assert.equal(await X.p.ev(`document.querySelector(${J(tabIn(s, 'observe'))} + ' .n')?.textContent.trim() ?? null`), '99', 'the new count drawn');
  assert.equal(await X.p.ev("document.activeElement?.getAttribute('data-tab') ?? null"), 'observe', 'the focus kept on Observe');
});

// The keyboard: an arrow on a page's bar chooses the next tab and the focus is on it, once the choice is drawn
for (const s of [SETS.lt, SETS.st, SETS.gt]) {
  test(`terminal A16: an arrow on ${s.name} chooses the next tab and the focus follows it`, SKIP(), async () => {
    await X.load(s.page);
    await X.soon(`${chosen(s)} === ${J(s.a[0])}`, `on ${s.a[0]}`);
    await X.p.ev(`document.querySelector(${J(tabIn(s, s.a[0]))}).focus(); void 0`);
    await X.p.key('ArrowRight');
    await X.soon(`location.hash === ${J(s.b[1])} && ${chosen(s)} === ${J(s.b[0])}`, `${s.b[0]} chosen`);
    // the route after the hash change has run: two frames
    await X.p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
    assert.equal(await X.p.ev(`document.activeElement?.closest('[role="tab"], button')?.getAttribute(${J(hook(s))}) ?? null`), s.b[0], `the focus on ${s.b[0]}`);
  });
}

// a goal's peek over the set's page, opened by a hash assigned after the load (a new entry over the page). The
// page's own bars are under the peek's scrim: a keyboard reaches them, and Enter on a tab is its click(); the
// panel's are beside it and take the pointer.
for (const s of Object.values(SETS)) {
  test(`terminal A16: with a peek open, a tab change on ${s.name} replaces the entry and Back closes the peek`, SKIP(), async () => {
    await X.load(s.page);
    await X.soon(`${chosen(s)} === ${J(s.a[0])}`, `on ${s.a[0]}`);
    const goal = await X.p.ev('DATA.ooda.goals[0].id');
    const peek = withP(s.a[1], `goal/${goal}`);
    await X.p.ev(`location.hash = ${J(peek)}; void 0`);
    await X.soon(`location.hash === ${J(peek)} && peekIsOpen()`, 'the goal peek open');
    const n = await len();
    if (s.inPanel) await press(tabIn(s, s.b[0]));
    else await X.p.ev(`document.querySelector(${J(tabIn(s, s.b[0]))}).click(); void 0`);
    await X.soon(`${chosen(s)} === ${J(s.b[0])}`, `${s.b[0]} chosen`);
    assert.equal(await len(), n, 'replaced: history.length unchanged');
    assert.deepEqual(await X.p.ev('[location.hash, peekIsOpen(), history.state?.page]'), [withP(s.b[1], `goal/${goal}`), true, s.b[1]], 'the peek still open, p kept, over the new choice');
    assert.equal(await X.p.ev('HERE === history.state'), true, 'HERE is the entry on screen');
    // Orient's own controls under the peek at once: the page bar's Kind select, drawn from the new head
    if (s === SETS.lt) assert.equal(await X.p.ev(`!!document.querySelector('.pagebar .extra select[data-f="kind"]')`), true, "Orient's Kind select drawn under the peek");
    await X.p.ev('history.back()');
    await X.soon(`location.hash === ${J(s.a[1])} && !peekIsOpen()`, 'Back: the peek closed');
  });
}

// ---- A17: a file peek's Rendered and Raw ----
const FILE_SET = { root: '#drawer-body', hook: 'data-mdview' };
const VIEW = "(() => { const b = document.getElementById('drawer-body'); const raw = b?.querySelector('pre[data-md=\"raw\"]'), md = b?.querySelector('.md[data-md=\"rendered\"]'); return raw && md ? (raw.hidden ? '' : 'raw') + (md.hidden ? '' : 'rendered') : 'not drawn'; })()";
// the file peek in the address is its p (kit-268): the page's head carries it, a legacy #file? head is rewritten to it
const FILE_P = "(() => { const p = parseHead(location.hash, SHELL_ROUTES).state?.p ?? ''; return p.startsWith('file?') ? new URLSearchParams(p.slice(5)) : null; })()";
const viewParam = `(${FILE_P}?.get('view') ?? null)`;
const FILE_OPEN = `${FILE_P} !== null && peekIsOpen() && ${VIEW} !== 'not drawn'`;

// a legacy head: a cold #file? head is rewritten to the file's peek over Governance
test("terminal A17: a file peek's Rendered/Raw is a sub tab bar with its tab panel", SKIP(), async () => {
  await X.load(FILE_HEAD);
  await X.soon(`${FILE_OPEN} && location.hash === ${J(fileP(FILE))}`, 'the file peek drawn, at its p head');
  assert.equal(await X.p.ev(BAR('#drawer-body', 'peek-pane', true)), 'ok');
});

test('terminal A16: choosing Raw in a file peek adds a history entry; Back returns to Rendered, then closes the peek', SKIP(), async () => {
  await X.load('#governance', { 'devteam.mdview': 'rendered' });
  await X.p.ev(`location.hash = ${J(fileP(FILE))}; void 0`);
  await X.soon(`location.hash === ${J(fileP(FILE))} && ${FILE_OPEN} && ${VIEW} === 'rendered'`, 'the peek on Rendered');
  const n = await len();
  // the tab's own click: the peek may still be drawing its history, and a pointer press across a redraw lands on
  // what replaced the tab (final-1 #1, final-2 F1)
  await X.p.ev(`document.querySelector(${J(tabIn(FILE_SET, 'raw'))}).click(); void 0`);
  await X.soon(`${VIEW} === 'raw' && ${chosen(FILE_SET)} === 'raw'`, 'Raw shown');
  assert.equal(await len(), n + 1, 'a new entry');
  assert.deepEqual(await X.p.ev('[location.hash, history.state?.page, history.state?.depth]'), [fileP(FILE, 'raw'), '#governance', 2], 'a new p over the same page, a peek over a peek');
  await X.p.ev('history.back()');
  await X.soon(`${VIEW} === 'rendered' && ${chosen(FILE_SET)} === 'rendered' && peekIsOpen()`, 'Back: Rendered, the peek still open');
  assert.equal(await X.p.ev('location.hash'), fileP(FILE, 'rendered'), 'the entry left names the view it showed');
  await X.p.ev('history.back()');
  await X.soon("location.hash === '#governance' && !peekIsOpen()", 'Back again: the peek closed');
});

// A file opened over another head (a review page opens it with openFile while the address stays #review/<q>):
// Raw and Rendered still switch the view, in place, and remember it (task-4-2 F4b-1)
test('terminal A17: a file peek opened over another head still switches Rendered and Raw, in place', SKIP(), async () => {
  await X.load('#governance', { 'devteam.mdview': 'rendered' });
  await X.p.ev(`openFile(new URLSearchParams({ path: ${J(FILE)}, title: ${J(FILE)} })); void 0`);
  await X.soon(`peekIsOpen() && ${VIEW} === 'rendered'`, 'the file peek over #governance, on Rendered');
  const n = await len();
  // the tab's own click: the peek may still be drawing its history, and a pointer press across a redraw lands on
  // what replaced the tab (final-1 #1, final-2 F1)
  await X.p.ev(`document.querySelector(${J(tabIn(FILE_SET, 'raw'))}).click(); void 0`);
  await X.soon(`${VIEW} === 'raw' && ${chosen(FILE_SET)} === 'raw'`, 'Raw shown');
  assert.deepEqual(await X.p.ev("[location.hash, history.length, localStorage.getItem('devteam.mdview')]"), ['#governance', n, 'raw'], 'in place: the address and history unchanged, the choice remembered');
});

// Two choices before the first one's entry is routed: one entry, and Back still returns to Rendered (task-4-2 F4b-2)
test('terminal A16: two quick choices in a file peek make one entry', SKIP(), async () => {
  await X.load('#governance', { 'devteam.mdview': 'rendered' });
  await X.p.ev(`location.hash = ${J(fileP(FILE))}; void 0`);
  await X.soon(`location.hash === ${J(fileP(FILE))} && ${FILE_OPEN} && ${VIEW} === 'rendered'`, 'the peek on Rendered');
  const n = await len();
  await X.p.ev(`(() => { const r = document.querySelector(${J(tabIn(FILE_SET, 'raw'))}); r.click(); r.click(); })(); void 0`);
  await X.soon(`${VIEW} === 'raw' && ${viewParam} === 'raw'`, 'Raw shown');
  assert.equal(await len(), n + 1, 'one new entry');
  await X.p.ev('history.back()');
  await X.soon(`${VIEW} === 'rendered' && peekIsOpen()`, 'Back: Rendered, the peek still open');
});

// A link to another file followed from inside a file peek, and a choice on the old bar before that link routes:
// no entry for the old file's choice; the new file opens in its own view (final-1 #3). The link is a legacy head
// (#file?path=…, as a file's own links are written), rewritten to the page under the peek plus its p
test("terminal A16: a choice on a file peek's bar after a link to another file is followed makes no entry", SKIP(), async () => {
  const OTHER = 'docs/devteam/governance/constitution.md';
  await X.load('#governance', { 'devteam.mdview': 'rendered' });
  await X.p.ev(`location.hash = ${J(fileP(FILE))}; void 0`);
  await X.soon(`location.hash === ${J(fileP(FILE))} && ${FILE_OPEN} && ${VIEW} === 'rendered'`, 'the peek on Rendered');
  const n = await len();
  await X.p.ev(`(() => { location.hash = ${J(`#file?path=${encodeURIComponent(OTHER)}`)}; document.querySelector(${J(tabIn(FILE_SET, 'raw'))}).click(); })(); void 0`);
  await X.soon(`DRAWER.id === ${J(OTHER)} && ${VIEW} !== 'not drawn' && location.hash === ${J(fileP(OTHER))}`, 'the other file drawn, at its p head');
  assert.deepEqual(await X.p.ev(`[history.length, ${VIEW}, ${viewParam}]`), [n + 1, 'rendered', null], 'one entry, the link\'s; the other file in its own view');
});

test("terminal A17: Raw writes view=raw into the peek's p head", SKIP(), async () => {
  await X.load(FILE_HEAD);
  await X.soon(FILE_OPEN, 'the file peek drawn');
  // the tab's own click: the peek may still be drawing its history (final-1 #1), and a pointer press across a
  // redraw lands on what replaced the tab
  await X.p.ev(`document.querySelector(${J(tabIn(FILE_SET, 'raw'))}).click(); void 0`);
  await X.soon(`${VIEW} === 'raw'`, 'Raw shown');
  assert.equal(await X.p.ev(viewParam), 'raw', 'view=raw in the head');
  assert.equal(await X.p.ev(`${FILE_P}?.get('path') ?? null`), FILE, 'the same file');
  assert.equal(await X.p.ev('location.hash'), fileP(FILE, 'raw'), 'the peek over Governance');
  // the peek's p: the view written last
  assert.match(await X.p.ev('parseHead(location.hash, SHELL_ROUTES).state?.p ?? ""'), /^file\?.*&view=raw$/, "view=raw last in the peek's p");
});

test('terminal A17: a bad view in the head falls back to the remembered one', SKIP(), async () => {
  for (const bad of ['wide', 'Raw']) {
    for (const kept of ['raw', 'rendered']) {
      await X.load(`${FILE_HEAD}&view=${bad}`, { 'devteam.mdview': kept });
      await X.soon(FILE_OPEN, 'the file peek drawn');
      assert.equal(await X.p.ev(VIEW), kept, `view=${bad} with ${kept} remembered`);
    }
  }
});

test('terminal A17: an arrow in a file peek chooses Raw and the focus follows it', SKIP(), async () => {
  await X.load(FILE_HEAD, { 'devteam.mdview': 'rendered' });
  await X.soon(`${FILE_OPEN} && ${VIEW} === 'rendered'`, 'the peek on Rendered');
  await X.p.ev(`document.querySelector(${J(tabIn(FILE_SET, 'rendered'))}).focus(); void 0`);
  await X.p.key('ArrowRight');
  await X.soon(`${VIEW} === 'raw' && ${viewParam} === 'raw'`, 'Raw chosen, in the head');
  await X.p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
  assert.equal(await X.p.ev("document.activeElement?.getAttribute('data-mdview') ?? null"), 'raw', 'the focus on Raw');
});

test('terminal A17: a pasted address with view=raw opens Raw', SKIP(), async () => {
  await X.load(`${FILE_HEAD}&view=raw`, { 'devteam.mdview': 'rendered' });
  await X.soon(FILE_OPEN, 'the file peek drawn');
  assert.equal(await X.p.ev(VIEW), 'raw');
  assert.equal(await X.p.ev(chosen(FILE_SET)), 'raw', 'the Raw tab chosen');
});

test('terminal A17: a head with view=rendered opens Rendered whatever devteam.mdview remembers', SKIP(), async () => {
  await X.load(`${FILE_HEAD}&view=rendered`, { 'devteam.mdview': 'raw' });
  await X.soon(FILE_OPEN, 'the file peek drawn');
  assert.equal(await X.p.ev(VIEW), 'rendered');
});

test('terminal A17: devteam.mdview still sets the default when the head has none', SKIP(), async () => {
  await X.load(FILE_HEAD, { 'devteam.mdview': 'raw' });
  await X.soon(FILE_OPEN, 'the file peek drawn');
  assert.equal(await X.p.ev(VIEW), 'raw', 'Raw, as remembered');
  assert.equal(await X.p.ev(viewParam), null, 'no view written into the head by opening it');
});
