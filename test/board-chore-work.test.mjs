// The Board's Chore work column (kit-294; the mock next-moves-mock's Board tab): open chore work beside the
// tickets, one card per chore move of /api/data next_moves (next-move@1, subject chore:<slug>, fixtures in
// test/fixtures/next-moves/), each opening a drawer. The page's own parts run under node:vm, read with the
// kit's parts reader (fileParts), the rest of the page stubbed, as test/next-moves-card.test.mjs does; then the
// real page, in Chrome, on a dashboard whose /api/data is patched (dataPatchInit).
// Ports: +48 hub, +49 instance base (boardProject below).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import module from 'node:module';
import { PORTS, bareProject, boardFixture, dashboardOnFreePort, dataPatchInit } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { cliRead } from './lib/cli-source.mjs';
// kit-1958: a case that reads the app's .ts through node:module's stripTypeScriptTypes skips on Node 18 and 20,
// which lack it, as test/apps-data-later.test.mjs does; on 22 and later a missing one fails the case
const NO_STRIP = Number(process.versions.node.split('.')[0]) < 22 ? 'Node 18 and 20 have no node:module stripTypeScriptTypes to read the app\'s .ts with' : false;

const read = (rel) => cliRead(fs.readFileSync, fs, new URL(`../${rel}`, import.meta.url), 'utf8');
const MOVES = JSON.parse(read('test/fixtures/next-moves/moves.json')).moves;
const move = (subject) => { const m = MOVES.find((x) => x.subject === subject); assert.ok(m, `the fixture has ${subject}`); return structuredClone(m); };
const NOW = Date.parse('2026-11-19T12:00:00.000Z');
const PARTS = ['esc', 'empty', 'next-move-line', 'board-filter', 'chore-work'];

function page() {
  const src = read('docs/devteam/scripts/devteam.mjs');
  const a = src.indexOf('/* parts start */'), b = src.indexOf('/* parts end */');
  const fileParts = vm.runInContext(`${src.slice(a, b)}\n;({ fileParts })`, vm.createContext({})).fileParts;
  // kit-1772: in the tree the page is the dashboard app: each part is read where the app keeps it, its types and
  // exports taken off (esc and empty are shell-page.ts's functions); index.html's DATA is the app's shell.DATA
  const app = (f) => module.stripTypeScriptTypes(cliRead(fs.readFileSync, fs, new URL(`../apps/dashboard/src/${f}`, import.meta.url), 'utf8')).replace(/^export /gm, '');
  const SHELL_PAGE = app('lib/shell-page.ts');
  const WHERE = { 'next-move-line': 'lib/next-move-line.ts', 'board-filter': 'lib/board-filter.ts', 'chore-work': 'views/board/chore-work.ts' };
  const code = PARTS.map((name) => {
    const P = fileParts(WHERE[name] ? app(WHERE[name]) : SHELL_PAGE, `${name}.js`);
    const places = P.places.get(name);
    assert.ok(places?.length, `the app has the part ${name}`);
    return places.map(({ from, to }) => P.lines.slice(from - 1, to).join('\n')).join('\n');
  }).join('\n');
  const shown = { html: null, drawer: null };
  const DATA = { next_moves: [] };
  const ctx = vm.createContext({ DATA, shell: { DATA }, shown });
  vm.runInContext(`Date.now = () => ${NOW};
const drawerFor = (kind, id) => { shown.drawer = [kind, id]; };
const showDrawer = (html) => { shown.html = html; };
${code}
;globalThis.api = { choreMovesOf, choreColumnHtml, choreCardHtml, choreDrawerHtml, openChore, boardKeep, nextMoveLine };`, ctx);
  return { ...ctx.api, ctx, shown };
}
// the HTML as a tiny DOM-less reader: each card's outer HTML, by its data-chore
const cardsOf = (html) => [...html.matchAll(/<div class="tcard chcard"[^>]*data-chore="([^"]*)"[\s\S]*?(?=<div class="tcard chcard"|<\/div>$)/g)].map((m) => ({ slug: m[1], html: m[0] }));

test('next-moves A19: the Board\'s Chore work column draws each open chore move from next_moves, with its next line, and opens its drawer', { skip: NO_STRIP }, async (t) => {
  const api = page();
  const settings = move('chore:settings'), docs = move('chore:docs-site-redesign');
  await t.test('one card per chore move, in the kit\'s order, and nothing for any other move', () => {
    const col = api.choreColumnHtml(MOVES, NOW);
    assert.match(col, /^<div class="col chores"><h3><span>Chore work<\/span><span>2<\/span><\/h3>/, 'its head and its count');
    assert.deepEqual(cardsOf(col).map((c) => c.slug), ['settings', 'docs-site-redesign'], 'the two chore moves of the fixture, in its order');
    assert.ok(MOVES.some((m) => !m.subject.startsWith('chore:') && m.chore === undefined), 'the fixture has other moves');
    assert.ok(!/goal:|ticket:|planner:/.test(col), 'no other move is drawn');
  });
  await t.test('a card: its branch, its title, its PR link or no PR, and the goal card\'s next line', () => {
    const s = api.choreCardHtml(settings, NOW);
    assert.match(s, /<div class="tc-head"><b>chore-settings<\/b><span class="chpr"><a class="linkish" href="https:\/\/github.com\/example-org\/example-repo\/pull\/412" target="_blank" rel="noopener noreferrer">PR #412<\/a><\/span><\/div>/, 'the branch, then the PR\'s link');
    assert.match(s, /<div class="t">max_active_tickets 4<\/div>/, 'its title');
    assert.ok(s.includes(api.nextMoveLine(settings, NOW)), 'the next line, as nextMoveLine draws it for a goal card');
    const d = api.choreCardHtml(docs, NOW);
    assert.match(d, /<b>chore-docs-site-redesign<\/b><span class="chpr">no PR<\/span>/, 'no PR');
    assert.match(d, /data-open="chore\/docs-site-redesign"/, 'it opens its drawer');
  });
  await t.test('the next line is red when the kit flagged it, and only then', () => {
    assert.match(api.choreCardHtml(settings, NOW), /<span class="next-move flag" data-flag="owed"[^>]*>.*<span class="age">owed for 12 h<\/span>/, 'owed: red');
    assert.match(api.choreCardHtml(docs, NOW), /<span class="next-move flag" data-flag="stalled"[^>]*>.*<span class="age">stalled for 3 days<\/span>/, 'stalled: red');
  });
  await t.test('the flag as the kit set it: never worked out from the holder, the PR or the age', () => {
    const old = { ...docs, flag: null, since: '2026-10-01T00:00:00.000Z' };
    assert.match(api.choreCardHtml(old, NOW), /<span class="next-move" data-flag=""/, 'no PR for weeks, flag null: not red');
    assert.doesNotMatch(api.choreDrawerHtml(old, NOW), /Why it/, 'and no why in its drawer');
    const fresh = { ...settings, flag: 'stalled', since: '2026-11-19T11:59:00.000Z' };
    assert.match(api.choreCardHtml(fresh, NOW), /<span class="next-move flag" data-flag="stalled".*stalled for 1 min/, 'a minute old, flag stalled: red');
  });
  await t.test('the drawer: commits ahead, the PR, who holds the move, since when, and why it\'s red', () => {
    const s = api.choreDrawerHtml(settings, NOW);
    assert.match(s, /^<h2 id="drawer-title">chore-settings<\/h2>/, 'the branch as its title');
    assert.match(s, /<dt>Ahead of main<\/dt><dd>1 commit<\/dd>/, 'commits ahead');
    assert.match(s, /<dt>PR<\/dt><dd><a class="linkish" href="https:\/\/github.com\/example-org\/example-repo\/pull\/412"[^>]*>PR #412<\/a><\/dd>/, 'the PR');
    assert.match(s, /<dt>Held by<\/dt><dd>Supervisor<\/dd>/, 'its holder');
    assert.match(s, /<dt>Since<\/dt><dd>12 h ago<\/dd>/, 'since when');
    assert.match(s, /<dt>Why it’s red<\/dt><dd>The supervisor holds this move and has let it sit past the time it is owed in\.<\/dd>/, 'why: owed');
    const d = api.choreDrawerHtml(docs, NOW);
    assert.match(d, /<dt>Ahead of main<\/dt><dd>7 commits<\/dd><dt>PR<\/dt><dd>none open<\/dd>/, 'no PR open');
    assert.match(d, /<dt>Why it’s red<\/dt><dd>Its branch has commits that aren’t on main, and no PR has been open for it for over a day\.<\/dd>/, 'why: stalled with no PR');
    assert.match(api.choreDrawerHtml({ ...settings, flag: 'stalled' }, NOW), /<dd>The same move has sat unchanged for over a day\.<\/dd>/, 'why: stalled with a PR');
    assert.match(api.choreDrawerHtml({ ...settings, holder: 'owner', flag: null }, NOW), /<dt>Held by<\/dt><dd>You<\/dd>(?!.*Why)/, 'the owner is You, and no why when not red');
  });
  await t.test('openChore draws the chore\'s drawer from next_moves, or None for a chore with no move', () => {
    api.ctx.DATA.next_moves = MOVES;
    api.openChore('docs-site-redesign');
    assert.deepEqual([...api.shown.drawer], ['chore', 'docs-site-redesign'], 'the chore peek kind');
    assert.equal(api.shown.html, api.choreDrawerHtml(docs, NOW), 'its drawer');
    api.openChore('gone');
    assert.equal(api.shown.html, '<h2 id="drawer-title">chore-gone</h2><p class="empty">None</p>', 'merged or dropped: None');
    api.openChore('setting');
    assert.equal(api.shown.html, '<h2 id="drawer-title">chore-setting</h2><p class="empty">None</p>', 'a slug matches whole: setting never opens settings');
  });
  await t.test('on the unfiltered view, and under a goal it was started --for; under no other filter', () => {
    const keep = (m, f) => api.boardKeep(m, f, { goalFeatures: f.goal ? new Set() : null });
    assert.ok(keep(docs, {}) && keep(settings, {}), 'unfiltered: both');
    assert.ok(keep(docs, { goal: 'g-20261116-080000000-supervisor' }), 'its goal (a bare id in --for)');
    assert.ok(keep({ ...docs, chore: { ...docs.chore, for: ['goal:g-1'] } }, { goal: 'g-1' }), 'its goal (goal:<id> in --for)');
    assert.ok(!keep(settings, { goal: 'g-20261116-080000000-supervisor' }), 'another goal: not shown');
    for (const f of [{ feat: 'pay' }, { repo: 'home' }, { att: '1' }]) assert.ok(!keep(docs, f), `${JSON.stringify(f)}: not shown`);
  });
  await t.test('off the contract: escaped, and a move with no chore facts isn\'t a chore card', () => {
    const bad = { ...settings, title: '<img src=x onerror=alert(1)>', chore: { ...settings.chore, branch: '<b>x</b>', pr: { number: 9, url: 'javascript:alert(1)' } } };
    const h = api.choreCardHtml(bad, NOW);
    assert.ok(!h.includes('<img') && !h.includes('<b>x</b>'), 'the title and the branch as text');
    const dr = api.choreDrawerHtml({ ...bad, holder: '<i>h</i>' }, NOW);
    assert.ok(dr.includes('<h2 id="drawer-title">&lt;b&gt;x&lt;/b&gt;</h2>') && dr.includes('<p>&lt;img src=x onerror=alert(1)&gt;</p>') && dr.includes('<dd>&lt;i&gt;h&lt;/i&gt;</dd>'), `the drawer's branch, title and holder as text: ${dr}`);
    api.ctx.DATA.next_moves = [];
    api.openChore('<img src=x onerror=alert(2)>');
    assert.equal(api.shown.html, '<h2 id="drawer-title">chore-&lt;img src=x onerror=alert(2)&gt;</h2><p class="empty">None</p>', 'a slug from the URL as text');
    assert.match(h, /<span class="chpr">PR #9<\/span>/, 'a PR URL that isn\'t https: its number, no link');
    // final-1 F1: an http: PR is no link, on the card or in the drawer; F2: the slug in its attribute and the PR number, escaped
    const plain = { ...settings, chore: { ...settings.chore, pr: { number: 9, url: 'http://example.com/pull/9' } } };
    assert.match(api.choreCardHtml(plain, NOW), /<span class="chpr">PR #9<\/span>/, 'an http: PR on the card: its number, no link');
    assert.match(api.choreDrawerHtml(plain, NOW), /<dt>PR<\/dt><dd>PR #9<\/dd>/, 'an http: PR in the drawer: its number, no link');
    const odd = { ...settings, subject: 'chore:a"b<i>', chore: { ...settings.chore, pr: { number: '<i>9</i>', url: 'https://example.com/pull/9' } } };
    const oh = api.choreCardHtml(odd, NOW), od = api.choreDrawerHtml(odd, NOW);
    assert.ok(oh.includes('data-chore="a&quot;b&lt;i&gt;"') && oh.includes('data-open="chore/a%22b%3Ci%3E"'), `the slug escaped in its attributes: ${oh}`);
    assert.ok(!oh.includes('<i>') && !od.includes('<i>') && oh.includes('PR #&lt;i&gt;9&lt;/i&gt;'), 'the PR number as text, on the card and in the drawer');
    // F3: a pr that isn't an object is no PR, in the why as in the PR row
    const notPr = { ...docs, chore: { ...docs.chore, pr: 'x' } };
    assert.match(api.choreDrawerHtml(notPr, NOW), /<dt>PR<\/dt><dd>none open<\/dd>.*<dd>Its branch has commits that aren’t on main, and no PR has been open for it for over a day\.<\/dd>/s, 'a pr that isn\'t an object: none open, and the no-PR why');
    assert.deepEqual([...api.choreMovesOf([{ ...settings, chore: undefined }, null, 'x', { subject: 'chore:', chore: {} }])], [], 'no chore facts, no slug: none');
    assert.deepEqual([...api.choreMovesOf(undefined)], [], 'no next_moves (an older server): none');
    assert.match(api.choreColumnHtml(undefined, NOW), /^<div class="col chores none"><h3><span>Chore work<\/span><span>0<\/span><\/h3><\/div>$/, 'the column, empty');
  });
});

// A bare project (no goals, no tickets: every Board record comes from the patch), its env with its own HOME and every
// DEVTEAM_* but the ports unset.
function boardProject(base) {
  const root = bareProject(base, 'board-chore-work');
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 48), DEVTEAM_PORT_BASE: String(PORTS + 49), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  return { root, env };
}

test('the Board in Chrome: Chore work after the last column, its card opens its drawer, and it fits at phone width', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-board-chore-work-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const { root, env } = boardProject(base);
  const { patch, ids } = boardFixture();
  // the two chore moves, the docs one started --for the fixture's first goal, with a branch too long for a phone
  const long = 'chore-' + 'a-very-long-branch-name-that-has-no-room-'.repeat(3) + 'end';
  const docs = { ...move('chore:docs-site-redesign'), title: `The ${'unbroken'.repeat(8)} redesign`, words: `Open ${'its-pr'.repeat(10)}`, chore: { ...move('chore:docs-site-redesign').chore, branch: long, for: [`goal:${ids.goal1}`] } };
  patch.next_moves = [...MOVES.filter((m) => !m.subject.startsWith('chore:')), move('chore:settings'), docs];
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: dataPatchInit(patch) });
  const soon = async (expr, what, ms = 20000) => {
    const end = Date.now() + ms;
    for (;;) {
      if (await p.ev(expr)) return;
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}; errors: ${JSON.stringify(await p.ev('window.__errors'))}\n${dash.out()}`);
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  const go = async (hash) => {
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon("location.href === 'about:blank'", 'about:blank');
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/${hash}` });
    await soon("document.readyState === 'complete' && typeof DATA !== 'undefined' && !!DATA && !!document.querySelector('#board-cols .col')", 'the Board with its data');
  };
  const heads = "[...document.querySelectorAll('#board-cols > .col > h3 > span:first-child')].map((s) => s.textContent)";
  const chores = "[...document.querySelectorAll('#board-cols .col.chores .chcard')].map((c) => c.dataset.chore)";

  await t.test('the columns kept, Chore work after the last, on the same row', async () => {
    await go('#board');
    assert.deepEqual(await p.ev(heads), ['Backlog', 'Ready', 'Planning', 'Building', 'Review', 'Merged', 'Released', 'Chore work']);
    const row = await p.ev("[...document.querySelectorAll('#board-cols > .col')].map((c) => [Math.round(c.getBoundingClientRect().top), Math.round(c.getBoundingClientRect().left)])");
    assert.ok(row.every(([top]) => top === row[0][0]), `one row: ${JSON.stringify(row)}`);
    assert.ok(row[7][1] > row[6][1], 'Chore work right of Released');
    assert.deepEqual(await p.ev(chores), ['settings', 'docs-site-redesign']);
    assert.ok(await p.ev("document.querySelector('[data-chore=\"docs-site-redesign\"] .next-move.flag') !== null"), 'the stalled one is red');
  });
  await t.test('a goal filter keeps the chore started --for it; a feature filter keeps none', async () => {
    await go(`#board?goal=${ids.goal1}`);
    assert.deepEqual(await p.ev(chores), ['docs-site-redesign']);
    await go(`#board?feat=${ids.featPay}`);
    assert.deepEqual(await p.ev(chores), []);
  });
  await t.test('a click opens its drawer, a chore peek over the Board', async () => {
    await go('#board');
    await p.ev("document.querySelector('[data-chore=\"settings\"] .t').click()");
    await soon("!document.getElementById('drawer').hidden && DRAWER.kind === 'chore'", 'the chore drawer');
    assert.equal(await p.ev('location.hash'), '#board?p=chore%2Fsettings');
    assert.equal(await p.ev("document.querySelector('#drawer-bar-title .dtype .badge')?.textContent"), 'Chore');
    const body = await p.ev("document.getElementById('drawer-body').textContent.replace(/\\s+/g, ' ')");
    for (const w of ['Ahead of main', '1 commit', 'PR #412', 'Held by', 'Supervisor', 'Since', 'Why it’s red']) assert.ok(body.includes(w), `${w} in: ${body}`);
    assert.deepEqual(await p.ev('window.__errors'), []);
  });
  await t.test('at phone width the Board stacks: Chore work is in view with no sideways scroll, and its cards fit', async () => {
    await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    await go('#board');
    // measured as the page lands, nothing scrolled sideways: the column's own box must lie inside the screen
    const m = await p.ev(`(() => {
      const board = document.getElementById('board-cols'), col = board.querySelector('.col.chores');
      const r = col.getBoundingClientRect(), last = [...board.children].at(-2).getBoundingClientRect();
      const over = (el) => el.scrollWidth > el.clientWidth + 0.5;
      return { page: document.scrollingElement.scrollWidth <= innerWidth, board: over(board), left: r.left, right: r.right, below: r.top >= last.bottom,
        col: over(col), cards: [...col.querySelectorAll('.chcard, .chcard *')].filter(over).map((e) => e.className || e.tagName) };
    })()`);
    assert.deepEqual(m.cards, [], 'nothing in a card overflows it (the long branch wraps)');
    assert.equal(m.col, false, 'the column doesn\'t scroll sideways');
    assert.ok(m.page, 'the page doesn\'t scroll sideways');
    assert.equal(m.board, false, 'the Board doesn\'t scroll sideways');
    assert.ok(m.left >= 0 && m.right <= 390, `the column lies inside the screen: ${m.left}..${m.right}`);
    assert.ok(m.below, 'under the last ticket column');
    await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  });
});
