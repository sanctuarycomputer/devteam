// kit-1564: a page's subpage is a path in the address (dashboard-shell@11), end to end through a real laptop hub
// framing the dashboard (test/lib/permalinks-e2e-fixture.mjs). F0 the records this file adds to the fixture; P each
// subpage: its tab pressed writes #<page>/<subpage>, a reload keeps it, and its address opened cold shows it, the hub's
// and the dashboard's own; H Back through the tabs, and a peek and the Threads panel over the Changelog; O each @10 head
// rewritten in place, its other keys kept; U the hub's address at the Changelog, opened cold where beta was last shown.
// Ports: the fixture's, +0 the hub, +1 alpha's dashboard, +2 beta's.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { canDrive } from './lib/chrome.mjs';
import { J, LOADED, e2eFixture, enc, pressIn, soon } from './lib/permalinks-e2e-fixture.mjs';

const nap = (ms) => new Promise((r) => setTimeout(r, ms));
// the records this file adds: the merged ticket's id, and the met and the let-go goal's titles
const MERGED = 'pay-00-schema';
const MET = 'Take the first card';
const GONE = 'Take cheques';

let fx = null;
let done = null;
before(async () => {
  if (!canDrive) return;
  fx = await e2eFixture({ after: (f) => { done = f; } });
  await records();
}, { timeout: 600000 });
after(async () => { await done?.(); });

// What the fixture lacks: a ticket merged by its PR (a row in the Changelog), a met goal and a let-go one.
async function records() {
  const { ids, dt } = fx;
  const { instances } = await (await fetch(`${fx.hub}/instances.json`)).json();
  const { root } = instances.find((i) => i.name === 'alpha');
  const git = (...a) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: root, encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.error ? r.error.message : r.stderr}`);
    return r.stdout.trim();
  };
  dt(['ticket', 'add', MERGED, '--json', J({ title: 'card schema', feature: ids.feature, component: 'pay', kind: 'build', size: 'S', risk: 'normal', serves: [ids.story], depends_on: [], touches: ['pay/schema/**'], done_when: ['the schema test passes'] })]);
  // the merge, made without a checkout: alpha's dashboard is reading the working tree
  const base = git('rev-parse', 'HEAD');
  const tip = git('commit-tree', 'HEAD^{tree}', '-p', base, '-m', 'the card schema');
  git('update-ref', 'refs/heads/main', git('commit-tree', 'HEAD^{tree}', '-p', base, '-p', tip, '-m', `Merge pull request #1 from o/ticket/${MERGED}`), base);
  ids.met = dt(['goal', 'add', '--title', MET, '--outcome', 'one card taken', '--from', ids.obs]);
  ids.gone = dt(['goal', 'add', '--title', GONE, '--outcome', 'cheques are taken', '--from', ids.obs]);
  dt(['goal', 'status', ids.met, 'met', '--force'], null);
  dt(['goal', 'status', ids.gone, 'abandoned', '--force'], null);
}

// each page's section, its tabs' pane, and what each subpage alone draws there: an expression over pane (the pane)
// and vis (whether an element can be seen, as SHOWN reads it)
const goalShown = (title) => `[...pane.querySelectorAll('.goal h4')].some((h) => vis(h) && h.textContent.includes(${J(title)}))`;
const PAGES = {
  progress: { pane: 'pg-pane', dflt: 'overview', own: { overview: "vis(pane.querySelector('#burnup'))", changelog: `vis(pane.querySelector('#cl-feed > li[data-key="t:${MERGED}"]'))` } },
  goals: { pane: 'goals-pane', dflt: 'active', own: { active: goalShown('Launch checkout'), met: goalShown(MET), letgo: goalShown(GONE) } },
  sensors: { pane: 'sensors-pane', dflt: 'production', own: { production: "vis(pane.querySelector('#incidents'))", fleet: "[...pane.querySelectorAll('.card-head')].some((h) => vis(h) && h.textContent.includes('Checks before merge'))" } },
  loop: { pane: 'loop-pane', dflt: 'observe', own: Object.fromEntries([['observe', 'observations'], ['orient', 'knowledge'], ['decide', 'decisions-feed'], ['act', 'acts-feed']].map(([t, id]) => [t, `vis(pane.querySelector('#${id} tbody tr, #${id} .card, #${id} li'))`])) },
};
const SUBS = [['progress', 'changelog'], ['goals', 'met'], ['goals', 'letgo'], ['sensors', 'fleet'], ['loop', 'orient'], ['loop', 'decide'], ['loop', 'act']];
// the subpage on screen, from what is drawn alone (never the address or the page's state): <page>/<tab chosen>/<the tabs
// whose own content the pane shows>
const SHOWN = `(() => {
  const PANES = ${J(PAGES)};
  // seen: rendered, its box wider and taller than nothing, and neither it nor a box around it hidden or transparent.
  // Out of reach: a box moved off the screen, clipped away (clip-path) or covered by another; a hit test would catch
  // those, and would flake on the panels and peeks that slide over the page
  const vis = (e) => { const r = e?.getBoundingClientRect(); return !!r && r.width > 0 && r.height > 0 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }); };
  const secs = [...document.querySelectorAll('main section[data-page]')].filter(vis);
  if (secs.length !== 1) return secs.length + ' pages shown';
  const page = secs[0].dataset.page, P = PANES[page];
  if (!P) return page;
  const on = [...secs[0].querySelectorAll('[role=tab][aria-selected=true]')].filter((t) => t.getAttribute('aria-controls') === P.pane).map((t) => t.dataset.tab);
  const pane = document.getElementById(P.pane);
  const own = vis(pane) ? Object.keys(P.own).filter((k) => new Function('pane', 'vis', 'return ' + P.own[k])(pane, vis)) : [];
  return [page, on.join('+'), own.join('+')].join('/');
})()`;
const at = (page, tab) => `${page}/${tab}/${tab}`;
const tabOf = (page, tab) => `document.querySelector('section[data-page="${page}"] [role=tab][aria-controls="${PAGES[page].pane}"][data-tab="${tab}"]')`;
const navTo = (page) => `document.querySelector('nav a[href="#${page}"]')`;

// What p shows: the top page's address, the dashboard's own, the subpage, the peek's ID row and the panel.
async function look(p) {
  return {
    top: await p.ev('location.hash'),
    head: await p.in('location.hash'),
    ...(await p.in(`({ shown: ${SHOWN}, peek: document.getElementById('drawer').hidden ? null : [...document.querySelectorAll('#drawer dl.props dt')].find((d) => d.textContent.trim() === 'ID')?.nextElementSibling?.textContent.trim() ?? null, panel: document.body.classList.contains('threads-open') })`)),
  };
}
// p comes to show want (its unnamed fields at rest) within ms, 20 s, and still does half a second later
async function shows(p, want, what, { hub = true, ms } = {}) {
  const w = { top: hub ? `#alpha/${want.head.slice(1)}` : want.head, peek: null, panel: false, ...want };
  let s = null;
  try { await soon(async () => { s = await look(p); return Object.keys(w).every((k) => s[k] === w[k]); }, what, ms); } catch {}
  assert.deepEqual(s, w, what);
  await nap(500);
  assert.deepEqual(await look(p), w, `${what}, once settled`);
}
// the dashboard draws its page again from the address every 10 s: a step held to this is the step's own drawing
const BEFORE_REFRESH = 5000;
// a fresh context (no storage, no history but about:blank) at url, once alpha's data is in
async function cold(url, what) {
  const p = await fx.fresh();
  await p.send('Page.navigate', { url });
  await p.soon(LOADED, `${what}: alpha loaded`);
  return p;
}
// f on each [url, hub] at once, both ended before either's failure is told
async function both(list, f) {
  const r = await Promise.allSettled(list.map((x) => f(...x)));
  const bad = r.find((x) => x.status === 'rejected');
  if (bad) throw bad.reason;
}
// a reload of the top page, seen through: a mark set in alpha's page before it, gone after
async function reload(p, what) {
  await p.in('window.__before = true');
  await p.send('Page.reload');
  await soon(() => p.in(`!window.__before && (${LOADED})`).catch(() => false), `${what}: reloaded`);
}
// history.length is the tab's whole history, the frame's entries in it, read in the top page
const entries = (p) => p.ev('history.length');

test('F0 the records: a merged ticket, a met goal and a let-go one', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 60000 }, async () => {
  const p = await cold(`${fx.A}/`, 'alpha');
  try {
    await p.soon(`!!DATA.progress.tickets.find((t) => t.id === ${J(MERGED)})?.merged_at`, `${MERGED} merged`);
    assert.deepEqual(await p.in(`DATA.ooda.goals.filter((g) => ['met', 'abandoned'].includes(g.status)).map((g) => g.title).sort()`), [GONE, MET].sort());
  } finally { await p.dispose(); }
});

for (const [page, tab] of SUBS) {
  test(`P ${page}/${tab}: its tab writes #${page}/${tab}, a reload keeps it, and the address opened cold shows it`, { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 90000 }, async () => {
    const head = `#${page}/${tab}`;
    const p = await cold(`${fx.hub}/#alpha`, 'the hub');
    try {
      await pressIn(p, navTo(page), `${page} in the nav`);
      await shows(p, { head: `#${page}`, shown: at(page, PAGES[page].dflt) }, `${page} from the nav`);
      const n = await entries(p);
      await pressIn(p, tabOf(page, tab), `the ${tab} tab`);
      await shows(p, { head, shown: at(page, tab) }, `the ${tab} tab pressed`);
      assert.equal(await entries(p), n + 1, 'the press is one history entry');
      await reload(p, head);
      await shows(p, { head, shown: at(page, tab) }, `${head} reloaded`);
    } finally { await p.dispose(); }
    // the hub's address and the dashboard's own, each in a browser that has never seen the project
    await both([[`${fx.hub}/#alpha/${head.slice(1)}`, true], [`${fx.A}/${head}`, false]], async (url, hub) => {
      const c = await cold(url, url);
      try {
        await shows(c, { head, shown: at(page, tab) }, `${url} opened cold`, { hub });
        if (hub) return;
        // and the dashboard's own page reloaded, where the browser keeps the address, not the hub
        await reload(c, url);
        await shows(c, { head, shown: at(page, tab) }, `${url} reloaded`, { hub });
      } finally { await c.dispose(); }
    });
  });
}

test('H1 Overview, Changelog, Overview: Back restores each tab and its address in order', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 60000 }, async () => {
  const p = await cold(`${fx.hub}/#alpha/board`, 'the hub');
  const OVER = { head: '#progress', shown: at('progress', 'overview') };
  const LOG = { head: '#progress/changelog', shown: at('progress', 'changelog') };
  try {
    await pressIn(p, navTo('progress'), 'Progress in the nav');
    await shows(p, OVER, 'the Overview');
    await pressIn(p, tabOf('progress', 'changelog'), 'the Changelog tab');
    await shows(p, LOG, 'the Changelog');
    await pressIn(p, tabOf('progress', 'overview'), 'the Overview tab');
    await shows(p, OVER, 'the Overview again');
    for (const [want, what] of [[LOG, 'Back: the Changelog'], [OVER, 'Back again: the Overview'], [{ head: '#board', shown: 'board' }, 'Back once more: Board, where the visit began']]) {
      await p.ev('history.back()');
      await shows(p, want, what, { ms: BEFORE_REFRESH });
    }
  } finally { await p.dispose(); }
});

test('H2 a peek opened over the Changelog, and the Threads panel, keep its path; closing the peek returns to it', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 60000 }, async () => {
  const p = await cold(`${fx.hub}/#alpha/progress`, 'the hub');
  const shown = at('progress', 'changelog');
  try {
    await pressIn(p, tabOf('progress', 'changelog'), 'the Changelog tab');
    await shows(p, { head: '#progress/changelog', shown }, 'the Changelog');
    await pressIn(p, `document.querySelector('#cl-feed > li[data-key="t:${MERGED}"] a.cl-link')`, "the merged ticket's row");
    await shows(p, { head: `#progress/changelog?p=${enc(`ticket/${MERGED}`)}`, shown, peek: MERGED }, "the ticket's peek over the Changelog");
    const n = await entries(p);
    await pressIn(p, "document.getElementById('drawer-close')", 'x');
    await shows(p, { head: '#progress/changelog', shown }, 'the peek closed');
    assert.equal(await entries(p), n, 'the close goes back to the Changelog, adding no entry');
    await pressIn(p, "document.getElementById('inbox-btn')", 'the Inbox button');
    await shows(p, { head: '#progress/changelog?th=inbox', shown, panel: true }, 'the Inbox over the Changelog');
    await pressIn(p, `document.querySelector('#th-pane .seg [data-thf="threads"]')`, 'the Threads filter');
    await shows(p, { head: '#progress/changelog?th=threads', shown, panel: true }, 'the Threads panel over the Changelog');
  } finally { await p.dispose(); }
});

// the @10 heads: what each is opened as, its path form, and the page's filter that shows the key kept
const OLD = () => [
  [`#progress?pt=changelog&goal=${enc(fx.ids.goal)}`, `#progress/changelog?goal=${enc(fx.ids.goal)}`, 'progress', 'changelog', { goal: fx.ids.goal }],
  ['#goals?gt=met', '#goals/met', 'goals', 'met', {}],
  ['#sensors?st=fleet', '#sensors/fleet', 'sensors', 'fleet', {}],
  ['#loop?lt=orient&kind=lesson', '#loop/orient?kind=lesson', 'loop', 'orient', { kind: 'lesson' }],
];
for (const [i, name] of ['#progress?pt=changelog&goal=<g>', '#goals?gt=met', '#sensors?st=fleet', '#loop?lt=orient&kind=lesson'].entries()) {
  test(`O ${name}: opens its tab, rewritten in place to its path, the other keys kept`, { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 60000 }, async () => {
    const [old, head, page, tab, filters] = OLD()[i];
    const want = { head, shown: at(page, tab) };
    const kept = async (p) => { for (const [k, v] of Object.entries(filters)) assert.equal(await p.in(`document.querySelector('.pagebar .extra [data-f="${k}"]')?.value ?? null`), v, `the page's ${k} filter`); };
    // opened cold, the dashboard's own address then the hub's: one entry over about:blank, which Back reaches
    await both([[`${fx.A}/${old}`, false], [`${fx.hub}/#alpha/${old.slice(1)}`, true]], async (url, hub) => {
      const c = await cold(url, url);
      try {
        await shows(c, want, `${url} opened cold`, { hub });
        await kept(c);
        assert.equal(await entries(c), 2, `${url}: about:blank and this one, no entry for the rewrite`);
        await c.ev('history.back()');
        await soon(async () => (await c.ev('location.href')) === 'about:blank', `${url}: Back leaves the visit`);
      } finally { await c.dispose(); }
    });
    // followed inside a page at rest (while a page loads, Chrome replaces an entry a script would add): one entry, the link's
    const p = await cold(`${fx.hub}/#alpha/board`, 'the hub');
    try {
      await shows(p, { head: '#board', shown: 'board' }, 'Board');
      const n = await entries(p);
      await p.in(`location.hash = ${J(old)}; void 0`);
      await shows(p, want, `${old} followed`);
      await kept(p);
      assert.equal(await entries(p), n + 1, `${old} followed: its own entry, none for the rewrite`);
      await p.ev('history.back()');
      await shows(p, { head: '#board', shown: 'board' }, 'Back: Board');
    } finally { await p.dispose(); }
  });
}

test("U the hub's address follows to #alpha/progress/changelog, and opened cold shows alpha at the Changelog, with beta the project last shown", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 60000 }, async () => {
  const on = "document.querySelector('#tabs [role=tab][aria-selected=true]')?.textContent.trim() ?? null";
  const want = { head: '#progress/changelog', shown: at('progress', 'changelog') };
  const p = await cold(`${fx.hub}/#alpha/progress`, 'the hub');
  let url;
  try {
    await pressIn(p, tabOf('progress', 'changelog'), 'the Changelog tab');
    await shows(p, want, 'the Changelog');
    url = await p.ev('location.href');
    assert.equal(url, `${fx.hub}/#alpha/progress/changelog`, "the hub's whole address");
  } finally { await p.dispose(); }
  const c = await fx.fresh();
  try {
    await c.send('Page.navigate', { url: `${fx.hub}/#beta` });
    await soon(async () => /^beta/.test(await c.ev(on)), 'the hub on beta');
    await c.send('Page.navigate', { url: 'about:blank' });
    await soon(async () => (await c.ev('location.href')) === 'about:blank', 'away from the hub');
    await c.send('Page.navigate', { url });
    await c.soon(LOADED, 'the pasted address: alpha loaded');
    await shows(c, want, 'the pasted address');
    assert.match(await c.ev(on), /^alpha/, "alpha's tab is the one selected");
  } finally { await c.dispose(); }
});
