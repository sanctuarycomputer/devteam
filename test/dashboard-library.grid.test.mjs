import { after, test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataPatchInit, libraryFixture } from './lib/kit.mjs';
import './lib/chrome.mjs';
import { CHROME, EXTRA, FILE, HEAD, IDS, backTo, card, ctl, idsAre, itemsOf, libraryOn, oneChrome, pick, soonIn } from './lib/dashboard-library-fixture.mjs';

// The Library's code is the app's now (apps/dashboard), not one page (apps-tests, kit-1002). Its four blocks
// (preview-cards, public-states, library-items, peek-artifacts) are lib-dist/lib/library-items.js, built from
// src/lib/library-items.ts, and LIB_KINDS is libraryState's (lib-dist/views/library/state.js). Each load is a fresh
// import of both (?n=<k>), as each vm context was fresh, taken from a pool imported as the file loads, so a load
// stays synchronous; it is wired with the page state the blocks read and only the page helpers the context had.
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIB = path.join(ROOT, 'apps', 'dashboard', 'lib-dist');
// with no lib-dist/, every test skips locally; under CI the file fails
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT ? { ...o, skip: UNBUILT } : o, fn); };
// the file's one Chrome closes when the file ends
after(() => FILE.chrome?.close());

test('the Library is one grid in kind order with no headers', { ...CHROME, timeout: 300000 }, async (t) => {
  const { patch, ids } = libraryFixture();
  // one title far longer than a card is wide
  const LONG = `The pay flow, ${'every screen the checkout shows and every state it can be in, '.repeat(4)}end`;
  patch.library.artifacts.find((a) => a.slug === ids.noKind).title = LONG;
  const { items } = itemsOf(patch);
  const { p, soon, go } = await libraryOn(t, { init: dataPatchInit(patch) });
  await go('#library');
  await p.ev('localStorage.clear()');
  await go('#library');
  await soon(idsAre(items.map((x) => x.id)), 'a card per item, in the items\' order');
  const kinds = await p.ev("[...document.querySelectorAll('#lib-grid > .lib-card')].map((c) => c.dataset.kind)");
  const order = ['mock', 'diagram', 'docs', 'review', 'preview', 'link'];
  assert.deepEqual(kinds, items.map((x) => x.kind), 'each card its item\'s kind');
  assert.deepEqual(kinds, [...kinds].sort((a, b) => order.indexOf(a) - order.indexOf(b)), 'kind order');
  assert.deepEqual([...new Set(kinds)], order, 'every kind, in order');
  assert.deepEqual(await p.ev(`(() => { const L = document.getElementById('library'); return { headers: L.querySelectorAll('h1, h2, h3, h4, hr').length, noShell: L.classList.contains('no-shell') || !!L.querySelector('.no-shell'), grid: document.getElementById('lib-grid').classList.contains('cards'), grids: L.querySelectorAll('.cards').length, top: !!document.getElementById('lib-top'), old: !!L.querySelector('#artifacts, #previews, #lib-links') }; })()`),
    { headers: 0, noShell: false, grid: true, grids: 1, top: true, old: false }, 'one .cards grid on the shell, no section header');
  // each card's head: the kind's icon and the title first, ↗ (none on a review) and ⋯ last
  const heads = await p.ev(`[...document.querySelectorAll('#lib-grid > .lib-card')].map((c) => { const h = c.firstElementChild; const k = [...h.children]; return { id: c.dataset.libId, head: h.classList.contains('card-head'), icon: k[0].className, title: k[1].classList.contains('lib-title') ? k[1].textContent : null, last: k.at(-1).matches('details.menu'), tab: !!h.querySelector(':scope > a.lib-tab.av-open > i.icon-external-link'), beforeMenu: k.at(-2).matches('a.lib-tab.av-open') && !!k.at(-2).querySelector(':scope > i.icon-external-link'), href: h.querySelector(':scope > a.lib-tab')?.getAttribute('href') ?? null, thumb: !!c.querySelector(':scope > .lib-thumb[data-thumb-src]'), body: !!c.querySelector(':scope > .lib-body') }; })`);
  // each ↗'s target, written out per kind: an artifact's viewer (a broken one too), a preview's, a url link's url,
  // a path link's file peek, a remote-only link's web page
  const tabOf = {};
  for (const x of items) {
    if (x.art) tabOf[x.id] = `/view/artifact/${x.art.slug}${x.art.at === 'main' ? '' : `?at=${x.art.at}`}`;
    if (x.preview) tabOf[x.id] = `/view/preview/${x.preview.name}`;
  }
  tabOf[`link:${ids.linkUrl}`] = 'https://www.figma.com/file/pay-flow';
  tabOf[`link:${ids.linkPath}`] = `#file?${new URLSearchParams({ path: 'docs/devteam/project/designs/pay.md', title: 'The pay design' })}`;
  tabOf[`link:${ids.linkRemote}`] = 'https://github.com/sanctuarycomputer/devteam';
  assert.ok(tabOf[`artifact:${ids.broken}`] && tabOf[`artifact:${ids.drafted}`].includes('?at='), 'a broken and a drafted artifact among them');
  const icons = { mock: 'layout-dashboard', diagram: 'workflow', docs: 'book-open', review: 'list-checks', preview: 'monitor-play', link: 'link' };
  for (const [i, x] of items.entries()) {
    const h = heads[i];
    assert.equal(h.head, true, `${x.id}: a .card-head first`);
    assert.equal(h.icon, `icon-${icons[x.kind]}`, `${x.id}: the kind's icon`);
    assert.equal(h.title, x.title, `${x.id}: the title in the head`);
    assert.equal(h.last, true, `${x.id}: ⋯ last`);
    assert.equal(h.thumb && h.body, true, `${x.id}: a thumbnail box and a body`);
    if (x.kind === 'review') { assert.equal(h.tab, false, `${x.id}: a review has no ↗`); continue; }
    assert.equal(h.beforeMenu, true, `${x.id}: ↗ (icon-external-link) just before ⋯`);
    assert.equal(h.href, tabOf[x.id], `${x.id}: ↗'s target`);
  }
  // the title one line, truncated
  assert.deepEqual(await p.ev("(() => { const s = getComputedStyle(document.querySelector('#lib-grid .lib-title')); return [s.overflow, s.textOverflow, s.whiteSpace, s.minWidth]; })()"), ['hidden', 'ellipsis', 'nowrap', '0px']);
  // the long title is cut short, its ↗ and ⋯ still inside the card
  assert.deepEqual(await p.ev(`(() => { const c = ${card(`artifact:${ids.noKind}`)}, t = c.querySelector('.lib-title'), r = c.getBoundingClientRect().right; return { title: t.textContent.length, cut: t.scrollWidth > t.clientWidth, tab: c.querySelector('.card-head > .lib-tab').getBoundingClientRect().right <= r, menu: c.querySelector('.card-head > details.menu').getBoundingClientRect().right <= r, oneLine: t.getBoundingClientRect().height < 30 }; })()`),
    { title: LONG.length, cut: true, tab: true, menu: true, oneLine: true }, 'a long title truncated on one line');
  // a frame source for a working artifact and a live preview, none for a review, a broken one or a link
  const srcs = await p.ev("Object.fromEntries([...document.querySelectorAll('#lib-grid > .lib-card')].map((c) => [c.dataset.libId, c.querySelector('.lib-thumb').dataset.thumbSrc]))");
  for (const x of items) {
    const want = x.kind === 'review' || x.kind === 'link' || x.error || (x.kind === 'preview' && x.pstate.state !== 'live') ? '' : null;
    if (want === '') assert.equal(srcs[x.id], '', `${x.id}: no frame source`);
    else assert.ok(srcs[x.id], `${x.id}: a frame source`);
  }
  assert.equal(await p.ev("document.getElementById('n-library').textContent"), String(items.filter((x) => ['mock', 'diagram', 'docs', 'preview'].includes(x.kind)).length), 'the nav count: one per artifact and preview card');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('a wait that runs out says where the page is; Back first wants the history it expects (kit-775)', { ...CHROME, timeout: 300000 }, async (t) => {
  const { patch } = libraryFixture();
  const { p, go } = await libraryOn(t, { init: dataPatchInit(patch) });
  await go('#library');
  const short = soonIn(p, 300);
  await assert.rejects(short('false', 'never'), (e) => {
    assert.match(e.message, /^timed out: never; the page at "#library", the tab's history \[.*"#library"\] at \d+$/);
    return true;
  });
  await assert.rejects(backTo(p, short, '#library', '#nowhere', 'a Back', undefined, 300), (e) => {
    assert.match(e.message, /^a Back: the tab's history doesn't end \["#nowhere","#library"\]: \[.*"#library"\] at \d+$/);
    return true;
  });
  assert.equal(await p.ev('location.hash'), '#library', 'a Back refused for its history goes nowhere');
});

test('Kind and Goal ride in the hash', { ...CHROME, timeout: 300000 }, async (t) => {
  const { patch, ids } = libraryFixture();
  const { items, keep } = itemsOf(patch);
  const { p, soon, go } = await libraryOn(t, { init: dataPatchInit(patch) });
  await go('#library');
  await p.ev('localStorage.clear()');
  await go('#library');
  await soon(idsAre(items.map((x) => x.id)), 'every card');
  assert.deepEqual(await p.ev(EXTRA), ['goal', 'kind'], 'Goal, then Kind');
  assert.deepEqual(await p.ev(`[...${ctl('kind')}.options].map((o) => [o.value, o.textContent])`), [['', 'All kinds'], ['mock', 'Mock'], ['diagram', 'Diagram'], ['docs', 'Docs'], ['review', 'Review page'], ['preview', 'Preview'], ['link', 'Link'], ['archived', 'Archived']]);
  assert.equal(await p.ev(`${ctl('kind')}.getAttribute('aria-label')`), 'Kind');
  assert.deepEqual(await p.ev(`[...${ctl('goal')}.options].map((o) => o.value)`), ['', ids.goal1, ids.goal2]);

  await pick(p, 'kind', 'diagram');
  await soon("location.hash === '#library?kind=diagram'", 'the kind in the hash');
  const diagrams = keep({ kind: 'diagram' });
  assert.ok(diagrams.length >= 2 && diagrams.length < items.length);
  await soon(idsAre(diagrams), 'only Diagram cards');
  // a goal that narrows the diagrams to some of them
  const g = [ids.goal1, ids.goal2].find((x) => { const k = keep({ kind: 'diagram', goal: x }); return k.length && k.length < diagrams.length; });
  assert.ok(g, 'a goal holding some of the diagrams');
  await pick(p, 'goal', g);
  await soon(`location.hash.includes(${JSON.stringify(`goal=${g}`)})`, 'the goal in the hash');
  assert.deepEqual(await p.ev(HEAD), { page: 'library', q: { kind: 'diagram', goal: g } });
  await soon(idsAre(keep({ kind: 'diagram', goal: g })), "only the goal's diagrams");
  assert.deepEqual(await p.ev(`[${ctl('goal')}.value, ${ctl('kind')}.value]`), [g, 'diagram'], 'the selects show the filters');
  // Back restores the Diagram-only set
  await backTo(p, soon, await p.ev('location.hash'), '#library?kind=diagram', 'back: the kind alone');
  await soon(idsAre(diagrams), 'back: the Diagram cards');
  assert.equal(await p.ev(`${ctl('goal')}.value`), '', 'back: All goals');
  // the goal alone
  await pick(p, 'kind', '');
  await soon("location.hash === '#library'", 'All kinds: no kind key');
  await pick(p, 'goal', ids.goal2);
  await soon(idsAre(keep({ goal: ids.goal2 })), "goal2's items, of every kind");
  assert.ok(keep({ goal: ids.goal2 }).length < items.length);

  // a kind or a goal naming nothing: every card, the select at All
  await go('#library?kind=zzz');
  await soon(idsAre(items.map((x) => x.id)), 'an unknown kind: every card');
  assert.equal(await p.ev(`${ctl('kind')}.value`), '', 'All kinds');
  await go('#library?goal=g-20200101-000000009-supervisor');
  await soon(idsAre(items.map((x) => x.id)), 'an unknown goal: every card');
  assert.equal(await p.ev(`${ctl('goal')}.value`), '', 'All goals');
  // filters that keep nothing: None
  const kinds = ['mock', 'diagram', 'docs', 'review', 'preview', 'link'];
  const nothing = kinds.flatMap((k) => [ids.goal1, ids.goal2].map((x) => [k, x])).find(([k, x]) => !keep({ kind: k, goal: x }).length);
  assert.ok(nothing, 'a kind and goal that keep nothing');
  await go(`#library?kind=${nothing[0]}&goal=${nothing[1]}`);
  await soon("document.getElementById('lib-grid').textContent.trim() === 'None'", 'None');
  assert.equal(await p.ev(IDS + '.length'), 0);
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('the goal is shared and Board\'s keys never reach Library', { ...CHROME, timeout: 300000 }, async (t) => {
  const { patch, ids } = libraryFixture();
  const { keep } = itemsOf(patch);
  const { p, soon, go } = await libraryOn(t, { init: dataPatchInit(patch) });
  await go('#overview');
  await p.ev('localStorage.clear()');
  await go('#board');
  await soon(`!!${ctl('goal')}`, 'the Board filters');
  await pick(p, 'goal', ids.goal2);
  await soon(`location.hash === ${JSON.stringify(`#board?goal=${ids.goal2}`)}`, 'goal2 on the Board');
  // the Board's goal on Library
  await p.click('.side a[href="#library"]');
  await soon(`location.hash === ${JSON.stringify(`#library?goal=${ids.goal2}`)}`, "the Board's goal on Library");
  await soon(idsAre(keep({ goal: ids.goal2 })), "goal2's items");
  assert.deepEqual(await p.ev(EXTRA), ['goal', 'kind'], 'no Feature, Repo or Needs attention on Library');
  assert.equal(await p.ev(`document.querySelectorAll('.pagebar .extra select[data-f="feat"], .pagebar .extra select[data-f="repo"], .pagebar .extra [data-f="att"]').length`), 0);
  // a goal picked on Library shows on Progress
  await pick(p, 'goal', ids.goal1);
  await soon(`location.hash === ${JSON.stringify(`#library?goal=${ids.goal1}`)}`, 'goal1 on Library');
  await p.click('.side a[href="#progress"]');
  await soon(`location.hash === ${JSON.stringify(`#progress?goal=${ids.goal1}`)}`, "Library's goal on Progress");
  // a feature picked on the Board, then the goal changed on Library: the Board has the new goal and no feature
  await p.click('.side a[href="#board"]');
  await soon(`location.hash === ${JSON.stringify(`#board?goal=${ids.goal1}`)}`, 'goal1 on the Board');
  await soon(`[...${ctl('feat')}.options].some((o) => o.value === 'pay')`, "goal1's feature offered");
  await pick(p, 'feat', 'pay');
  await soon(`location.hash === ${JSON.stringify(`#board?goal=${ids.goal1}&feat=pay`)}`, 'the feature on the Board');
  await p.click('.side a[href="#library"]');
  await soon(`location.hash === ${JSON.stringify(`#library?goal=${ids.goal1}`)}`, 'Library: the goal, no feature');
  await pick(p, 'goal', ids.goal2);
  await soon(`location.hash === ${JSON.stringify(`#library?goal=${ids.goal2}`)}`, 'goal2 on Library');
  await p.click('.side a[href="#board"]');
  await soon("location.hash.startsWith('#board')", 'the Board');
  await soon(`(${HEAD}).q.goal === ${JSON.stringify(ids.goal2)}`, "Library's goal on the Board");
  assert.deepEqual(await p.ev(HEAD), { page: 'board', q: { goal: ids.goal2 } }, "no feature: the old goal's is dropped");
  // Library's hash never has Board's keys
  await p.ev('localStorage.clear()');
  await go('#library?feat=x&att=1');
  await soon("location.hash === '#library'", "Board's keys dropped, in place");
  assert.equal(await p.ev('history.state.page'), '#library', 'the stamp names the canonical head');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

// Last in the file (kit-925): every test before this one ran in the file's one Chrome and left none of its
// tabs open; and an origin an earlier page used starts with nothing in its storage. Run alone (a name
// pattern), no test ran before it, and the first two hold trivially.
test('one Chrome for the file: no tab left behind, and an origin used before starts empty (kit-925)', { ...CHROME, timeout: 300000 }, oneChrome);
