import fs from 'node:fs';
import * as lib from './kit.mjs';
import { cliRead } from './cli-source.mjs';

// The measure check (dashboard-shell@1, test/contracts/shell.md): one function run in a page
// in headless Chrome, returning what breaks the layout rules, each failure named by its check. The
// owner's mock carries the same check (artifacts/dashboard-cleanup, measureCheck); this is it with the
// selectors as options and three checks added (head-h, header-pad, tab-motion).
//
// Checks: prose (running text wider than --measure), overflow (a box sticking out of its parent),
// uneven (cards side by side of different heights), head-end (a card head's last item short of its
// right edge), page-top (the first content not --page-top below the bar), head-h (a card head not
// --head-h tall), header-pad (the bar's title or Inbox button not --header-pad from its ends),
// tab-motion (a tab or its underline with a transition).

export const CHECKS = ['prose', 'overflow', 'uneven', 'head-end', 'page-top', 'head-h', 'header-pad', 'tab-motion'];
export const SIZES = [[1440, 900], [720, 800], [390, 844]];
export const DEFAULTS = {
  view: '.page',
  bar: '.pagebar',
  title: '.pagebar h1',
  inbox: '.pagebar .tt',
  prose: 'p, .ctx, .goal-next, .doc li',
  // overlays and on-purpose exceptions (pins, popovers, toasts), and regions not yet on the shell (.no-shell)
  ignore: 'script, style, svg, pre, code, textarea, [hidden], .toast, .pin, .menu-pop, .no-shell',
};

// The in-page function. It is serialised, so it uses nothing from this module.
export function measureInPage(o) {
  const out = [];
  const fail = (check, what) => out.push(`${check}: ${what}`);
  const px = (v) => parseFloat(v) || 0;
  const root = getComputedStyle(document.documentElement);
  const token = (name) => {
    // a token's value in px, resolved by the browser (calc() included)
    const probe = document.createElement('div');
    probe.style.cssText = `position:absolute;visibility:hidden;width:var(${name})`;
    document.body.append(probe);
    const w = probe.getBoundingClientRect().width;
    probe.remove();
    return w;
  };
  const measure = token('--measure'), pageTop = px(root.getPropertyValue('--page-top')), headH = token('--head-h'), headerPad = token('--header-pad');
  const name = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.classList.length ? `.${[...el.classList].join('.')}` : ''}`;
  const shown = (el) => { const cs = getComputedStyle(el); return !!(el.offsetParent || cs.position === 'fixed') && cs.visibility !== 'hidden' && el.getBoundingClientRect().width > 0; };
  const skip = (el) => !!el.closest(o.ignore);
  const all = [...document.querySelectorAll('body *')].filter((el) => !skip(el) && shown(el));

  for (const el of all) {
    if (!el.matches(o.prose)) continue;
    const cs = getComputedStyle(el);
    const w = el.getBoundingClientRect().width - px(cs.paddingLeft) - px(cs.paddingRight);
    if (w > measure + 1) fail('prose', `${name(el)} is ${Math.round(w)}px, wider than --measure ${Math.round(measure)}px: "${el.textContent.trim().slice(0, 40)}"`);
  }
  const clips = (n) => { for (let x = n; x && x !== document.body; x = x.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(x).overflowX)) return true; return false; };
  for (const el of all) {
    const p = el.parentElement;
    if (!p || p === document.body || p === document.documentElement) continue;
    // an overlay (absolute or fixed) is placed on purpose, and a container that scrolls or clips holds what it holds
    if (/absolute|fixed/.test(getComputedStyle(el).position) || clips(p)) continue;
    const r = el.getBoundingClientRect(), pr = p.getBoundingClientRect();
    if (r.right > pr.right + 1 || r.left < pr.left - 1) fail('overflow', `${name(el)} sticks out of ${name(p)} by ${Math.round(Math.max(r.right - pr.right, pr.left - r.left))}px`);
  }
  const cards = all.filter((c) => c.matches('.card') && !c.closest('.drawer, .threads, .fcard'));
  for (const c of cards) for (const d of cards) {
    if (c === d || c.parentElement !== d.parentElement) continue;
    const a = c.getBoundingClientRect(), b = d.getBoundingClientRect();
    if (Math.abs(a.top - b.top) < 2 && a.left < b.left && Math.abs(a.height - b.height) > 1) fail('uneven', `${name(c)} is ${Math.round(a.height)}px beside ${name(d)} at ${Math.round(b.height)}px`);
  }
  for (const hd of all.filter((h) => h.matches('.card-head'))) {
    const r = hd.getBoundingClientRect();
    if (Math.abs(r.height - headH) > 0.5) fail('head-h', `${name(hd)} "${hd.textContent.trim().slice(0, 30)}" is ${Math.round(r.height * 10) / 10}px tall, not --head-h ${headH}px`);
    const last = [...hd.children].filter(shown).pop();
    if (!last) continue;
    const gap = r.right - px(getComputedStyle(hd).paddingRight) - px(getComputedStyle(hd).borderRightWidth) - last.getBoundingClientRect().right;
    if (gap > 2) fail('head-end', `${name(hd)} "${hd.textContent.trim().slice(0, 30)}": its last item ends ${Math.round(gap)}px short of the right edge`);
  }
  const bar = document.querySelector(o.bar);
  const view = document.querySelector(o.view);
  if (bar) {
    const br = bar.getBoundingClientRect();
    const t = document.querySelector(o.title), b = document.querySelector(o.inbox);
    if (t && shown(t)) { const d = t.getBoundingClientRect().left - br.left; if (Math.abs(d - headerPad) > 0.5) fail('header-pad', `the title starts ${Math.round(d * 10) / 10}px from the bar's left, not --header-pad ${headerPad}px`); }
    if (b && shown(b)) { const d = br.right - b.getBoundingClientRect().right; if (Math.abs(d - headerPad) > 0.5) fail('header-pad', `the Inbox button ends ${Math.round(d * 10) / 10}px from the bar's right, not --header-pad ${headerPad}px`); }
  }
  if (bar && view && window.scrollY === 0) {
    const first = [...view.children].find((c) => shown(c) && c.getBoundingClientRect().height);
    // the visual top: a tab's text, the first top border, or the first line of text
    const textTop = (n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect().top; };
    const visualTop = (el) => {
      const tab = el.matches('.tabbar') ? el.querySelector('[role=tab]') : null;
      if (tab) return textTop(tab);
      const w = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      for (let n = el; n; n = w.nextNode()) {
        if (n.nodeType === 3) { if (n.textContent.trim()) return textTop(n); continue; }
        if (n !== el && !shown(n)) continue;
        const cs = getComputedStyle(n);
        if (px(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') return n.getBoundingClientRect().top;
      }
      return el.getBoundingClientRect().top;
    };
    // the flash zone under the bar (flash@1) pushes the page down by its height: the page starts below it (kit-733)
    const zone = document.getElementById('flashes');
    const under = Math.max(bar.getBoundingClientRect().bottom, zone && shown(zone) ? zone.getBoundingClientRect().bottom : -Infinity);
    if (first) { const gap = visualTop(first) - under; if (Math.abs(gap - pageTop) > 1) fail('page-top', `${name(first)} starts ${Math.round(gap)}px below the bar, not --page-top ${pageTop}px`); }
  }
  for (const tab of all.filter((t) => t.matches('[role="tab"]'))) {
    for (const [cs, part] of [[getComputedStyle(tab), 'the tab'], [getComputedStyle(tab, '::after'), 'its underline']]) {
      const durs = cs.transitionDuration.split(',').map(px), delays = cs.transitionDelay.split(',').map(px);
      if (cs.transitionProperty !== 'none' && durs.some((d, i) => d + (delays[i] || 0) > 0)) fail('tab-motion', `${part} of tab "${tab.textContent.trim().slice(0, 20)}" has a transition (${cs.transitionProperty} ${cs.transitionDuration})`);
    }
  }
  return out;
}

// a page's prose and ignore add to the defaults; its view, bar, title and inbox replace them
const opts = (o = {}) => ({ ...DEFAULTS, ...o, prose: [DEFAULTS.prose, o.prose].filter(Boolean).join(', '), ignore: [DEFAULTS.ignore, o.ignore].filter(Boolean).join(', ') });

// What breaks in the page as it is now. p is a page from test/lib/chrome.mjs's newPage().
export async function measure(p, o = {}) {
  return p.ev(`(${measureInPage.toString()})(${JSON.stringify(opts(o))})`);
}

// Load url at each size (1440x900, 720x800, 390x844 by default) and measure: { '1440x900': [...], … }.
// ready, when given, is an expression the page must make true before it is measured.
export async function measureAt(p, url, { sizes = SIZES, ready = 'true', ...o } = {}) {
  const res = {};
  for (const [width, height] of sizes) {
    await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await p.send('Page.navigate', { url });
    const end = Date.now() + 15000;
    for (;;) {
      const ok = await p.ev(`document.readyState === 'complete' && !!(${ready})`).catch(() => false);
      if (ok) break;
      if (Date.now() > end) throw new Error(`${url} at ${width}x${height}: not ready (${ready})`);
      await new Promise((r) => setTimeout(r, 50));
    }
    await p.ev('document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))');
    res[`${width}x${height}`] = await measure(p, o);
  }
  return res;
}

// { hash, ready?, opts?, init? }: the page's head, what must be true before it is measured, measure
// options, and a script run in each load before the page's own (Page.addScriptToEvaluateOnNewDocument),
// so a page is measured with the data it draws, not its empty state
export const READY = "!document.querySelector('main.waiting')";

// kit-90: Overview, the three Goals tabs, a goal's peek over Goals and Upkeep's. A peek's top-right
// button moves left of the peek on purpose (dashboard-peek.test.mjs owns its place), so inbox matches
// nothing there; the page under the peek is on the shell and judged whole. page-top runs at 1440x900
// only (narrow: its view a selector no element has), as for the Inbox entry below: on a load at scrollY 0
// at 720x800 and 390x844 every shell page starts 104px below the bar (kit-87's nav row,
// o-20261116-110914358); every other check runs at all three sizes.
// Overview waits for /api/hello too (the status pill and Commit history's mosaic draw when it lands), so its
// entry is judged whole wherever it sits in the list
export const OV_READY = "!!document.querySelector('#overview .ov-head h2') && !!document.querySelector('#overview .sec') && !!document.querySelector('#overview .mosaic > i')";

export const GOALS_READY = (tab) => `document.querySelector('#goals .tabbar [aria-selected="true"]')?.dataset.tab === '${tab}' && !!document.querySelector('#goals .card${tab === 'active' ? '.goal' : ''}, #goals .empty')`;

// a peek waits for its record: no loading marker and its key row (a goal's Opened, from the record; Upkeep's
// What it covers), the wait dashboard-overview-goals.test.mjs uses, so its stored rows and History are judged
export const PEEK_DTS = "[...(document.querySelector('#drawer-body section.attrs > dl.props')?.children ?? [])].filter((x) => x.tagName === 'DT').map((x) => x.textContent.trim())";

export const GOAL_PEEK_READY = (title, key) => `!document.getElementById('drawer').hidden && !!document.querySelector('#drawer-body section.attrs') && document.body.classList.contains('peek-open') && getComputedStyle(document.getElementById('drawer')).transform === 'none' && document.querySelector('#drawer-bar-title .dtitle')?.textContent === ${JSON.stringify(title)} && !document.querySelector('#drawer-body .loading') && ${PEEK_DTS}.includes(${JSON.stringify(key)})`;

export const OVERVIEW_GOALS = [
  { hash: '#overview', ready: OV_READY },
  { hash: '#goals', ready: GOALS_READY('active') },
  { hash: '#goals?gt=met', ready: GOALS_READY('met') },
  { hash: '#goals?gt=letgo', ready: GOALS_READY('letgo') },
  { hash: '#goal/<seeded>', ready: GOAL_PEEK_READY('Self-serve billing', 'Opened'), opts: { inbox: '#no-such-inbox' } },
  { hash: '#goal/upkeep', ready: GOAL_PEEK_READY('Upkeep', 'What it covers'), opts: { inbox: '#no-such-inbox' } },
].map((pg) => ({ ...pg, narrow: { view: '#no-such-view' } }));

// kit-92: the Library
export const LIBRARY_PAGES = [
  // on the shell, whole, with test/lib/kit.mjs's libraryFixture (every kind, state and publish record exists only
  // with it); page-top at 1440x900 only, as kit-90's and kit-91's entries
  { hash: '#library', narrow: { view: '#no-such-view' }, init: lib.dataPatchInit(lib.libraryFixture().patch), ready: "!!document.querySelector('#lib-grid .lib-card')" },
  // one item's peek over it (the public mock: the most rows), with the peeks' options (PEEK_OPTS, below); its wait
  // is PEEK_READY's (defined after this list) and the item's own ID in the first row, so not-found never passes
  { hash: `#lib/${encodeURIComponent(`artifact:${lib.libraryFixture().ids.public}`)}`, init: lib.dataPatchInit(lib.libraryFixture().patch), ready: `!document.getElementById('drawer').hidden && !!document.querySelector('#drawer-body section.attrs') && document.body.classList.contains('peek-open') && getComputedStyle(document.getElementById('drawer')).transform === 'none' && document.querySelector('#drawer-body section.attrs dd')?.textContent.trim() === ${JSON.stringify(`artifact:${lib.libraryFixture().ids.public}`)}`, opts: { view: '#no-such-view', inbox: '#no-such-inbox' } },
  // a fresh, unpatched document (an init entry loads one; !window.__fx checks it), and it must stay before the goal
  // pages: those load by a hash change alone (measureAt) and the fixture's data has no seeded goal. The empty Library
  { hash: '#library', narrow: { view: '#no-such-view' }, init: '/* no patch: a new document */', ready: "!window.__fx && document.querySelector('#lib-grid > .empty')?.textContent.trim() === 'None'" },
];

// kit-93: the autonomy pages
// On the shell, whole, with test/lib/kit.mjs's autonomyFixture (its scores, rules, sensors, incidents and retros exist
// only with it; some of its names are long on purpose). As kit-90's, kit-91's and kit-92's entries (spec M1): page-top
// at 1440x900 only (narrow: its view a selector no element has); prose, head-h, head-end, header-pad and tab-motion
// everywhere. The three peeks use the peeks' options (PEEK_OPTS, below: the page under them and the moved Inbox button
// are judged elsewhere), and overflow and uneven leave the drawer out by design (it scrolls); their waits are
// PEEK_READY's (defined after this list) and each peek's own content drawn. #health redirects to Fleet (#sensors?st=fleet).
// The file peek reads main (/api/file is git show), and this test's project has no commit: its init also answers
// /api/file for quality.md with the kit's own copy, so the peek is measured on the real governance text.
export const AUTONOMY_PAGES = ((init = lib.autonomyFixture().init, peek = (extra) => `!document.getElementById('drawer').hidden && !!document.querySelector('#drawer-body section.attrs') && document.body.classList.contains('peek-open') && getComputedStyle(document.getElementById('drawer')).transform === 'none' && ${extra}`, quality = cliRead(fs.readFileSync, fs, new URL('../../docs/devteam/governance/quality.md', import.meta.url), 'utf8'), fileInit = `${init}
(() => {
  const f = window.fetch, md = ${JSON.stringify(quality)};
  window.fetch = (u, o) => {
    const at = new URL(String(u && u.url ? u.url : u), location.href);
    return at.origin === location.origin && at.pathname === '/api/file' && at.searchParams.get('path') === 'docs/devteam/governance/quality.md' ? Promise.resolve(new Response(md, { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } })) : f(u, o);
  };
})();`) => [
  ...[
    ['#trust', "!!document.querySelector('#trust .fit svg')"],
    ['#awareness', "!!document.querySelector('#awareness .fit svg')"],
    ['#governance', "!!document.querySelector('#governance .db-t tr[data-row]')"],
    ['#sensors', "!!document.querySelector('#monitoring .sensor-card')"],
    ['#sensors?st=fleet', "document.querySelector('#monitoring .tabbar [aria-selected=\"true\"]')?.dataset.tab === 'fleet' && !!document.querySelector('#monitoring [data-tbl] .db-t')"],
    ['#retros', "!!document.querySelector('#retros .cards .card')"],
  ].map(([hash, ready]) => ({ hash, init, narrow: { view: '#no-such-view' }, ready })),
  ...[
    ['#file?path=docs%2Fdevteam%2Fgovernance%2Fquality.md', peek("!!document.querySelector('#drawer-body .md p')"), fileInit],
    ['#class/new-feature', peek("!!document.querySelector('#drawer-body .lvls .lvl.now') && !document.querySelector('#drawer-body .loading')")],
    ['#sensor/errors', peek("[...document.querySelectorAll('#drawer-body .psect > .card-head')].some((h) => h.textContent.trim() === 'Fingerprints')")],
  ].map(([hash, ready, own]) => ({ hash, init: own ?? init, ready, opts: { view: '#no-such-view', inbox: '#no-such-inbox' } })),
  // a fresh, unpatched document (!window.__fx checks it), last: the entries after it (the Loop's, Overview's and the
  // goal pages) load by a hash change alone (measureAt) in the last document, so they are measured on the server's own
  // data, as LIBRARY_PAGES ends. Retros with no retros
  { hash: '#retros', narrow: { view: '#no-such-view' }, init: '/* no patch: a new document */', ready: "!window.__fx && !document.querySelector('main.waiting')" },
])();

// kit-96: the Loop
// On the shell, whole: its four tabs with a record of every kind in each table (some names long on purpose), patched
// into /api/data, and a lesson's peek with its Evidence and Given to, /api/peek answered by the same fixture. page-top
// at 1440x900 only, as every shell page's entry (narrow: its view a selector no element has); the peek takes the
// peeks' options (PEEK_OPTS' values: the page under it is judged by the tab entries; the drawer scrolls).
export const LOOP_PAGES = ((now = Date.now(), ago = (h) => new Date(now - h * 3600000).toISOString(), LONG = 'the checkout end-to-end test takes forty seconds on the runner and times out under load when two suites share it') => {
  const K = 'k-20261120-010000000-supervisor', O = ['o-20261120-010000000-supervisor', 'o-20261120-020000000-supervisor'], A = 'a-20261120-030000000-supervisor', D = 'd-20261120-040000000-supervisor', P = 'p-20261120-050000000-supervisor';
  const ooda = {
    observations: [
      { id: O[0], type: 'observation', created_at: ago(2), created_by: 'supervisor', source: 'metrics', kind: 'slow-test', subject: 'app', detail: LONG, severity: 3, valence: -2 },
      { id: O[1], type: 'observation', created_at: ago(3), created_by: 'owner', source: 'owner', kind: 'went-well', subject: 'docs', detail: 'the review caught the bug', severity: 0, valence: 1 },
    ],
    clusters: [{ key: 'metrics:flaky-gate:web/e2e', count: 3, valence: -1, ids: O, latest: 'web/e2e failed, then passed' }],
    debt: { signals: [{ key: 'metrics:flaky-gate:web/e2e', count: 3, latest: 'web/e2e failed, then passed', first_at: ago(30), hours: 30 }], incidents: [{ id: 'p-20261118-010000000-supervisor', title: 'Hub refused connections for 6 minutes', resolved_at: ago(48), outcome: O[1], decision: null, days: 2 }] },
    knowledge: [
      { id: K, type: 'knowledge', kind: 'lesson', statement: `payments time out under load, so ${LONG}`, scope: 'project', status: 'accepted', created_by: 'supervisor', created_at: ago(5), evidence: O, valence: -1 },
      { id: 'k-20261120-011000000-supervisor', type: 'knowledge', kind: 'fact', statement: 'the box runs no SSH server', scope: 'project', status: 'accepted', created_by: 'supervisor', created_at: ago(6), evidence: [] },
    ],
    problems: [{ id: P, type: 'problem', title: 'A typed answer sat unsubmitted in the pane', realized: true, severity: 2, status: 'open', created_at: ago(5), created_by: 'supervisor', threatens: [] }],
    decisions: [
      { id: D, at: ago(1), who: 'supervisor', kind: 'decision', class: 'rename-column', class_name: 'Renaming a column', what: `renamed the Owner column to Who: ${LONG}`, rationale: null, options: [], confidence: 0.6, refs: [], reversible: true, under: { authority: 'rung', rung: 2 }, acts: [], correction: null },
      { id: 'k-20261120-012000000-owner', at: ago(2), who: 'owner', kind: 'rule', class: null, class_name: null, what: 'running text stays within half the grid', refs: [], under: { status: 'accepted' }, acts: [], correction: null },
    ],
    acts: [{ id: A, type: 'act', created_at: ago(1), created_by: 'supervisor', class: 'release-scope', class_name: 'Scoping a release', what: `tagged release v1.0.0 with ${LONG}`, refs: [], reversible: true }],
  };
  const peek = { kind: 'lesson', id: K, record: { id: K, type: 'knowledge', created_at: ago(5), created_by: 'supervisor', fields: { kind: 'lesson', statement: ooda.knowledge[0].statement, scope: 'project', status: 'accepted', evidence: O } }, stage: 'orient', history: [],
    cited: { [O[0]]: { type: 'observation', created_at: ago(2), created_by: 'supervisor', kind: 'slow-test', status: null, text: LONG }, [O[1]]: { type: 'observation', created_at: ago(3), created_by: 'owner', kind: 'went-well', status: null, text: 'the review caught the bug' } },
    related: [], given_to: [{ act: A, session: 'kit-01-a-worker-on-a-ticket-with-a-long-name-for-the-measure', role: 'worker', at: ago(1), since: 2 }] };
  const init = `${lib.dataPatchInit({ ooda })}
(() => {
  const f = window.fetch, pk = ${JSON.stringify(peek)};
  window.fetch = (u, o) => {
    const at = new URL(String(u && u.url ? u.url : u), location.href);
    return at.origin === location.origin && at.pathname === '/api/peek' && at.searchParams.get('id') === pk.id ? Promise.resolve(new Response(JSON.stringify(pk), { status: 200, headers: { 'content-type': 'application/json' } })) : f(u, o);
  };
})();`;
  const rows = (box) => `!!document.querySelector('${box} table.db-t tbody tr[data-row]')`;
  return [
    ...[['#loop', '#observations'], ['#loop?lt=orient', '#knowledge'], ['#loop?lt=decide', '#decisions-feed'], ['#loop?lt=act', '#acts-feed']].map(([hash, box]) => ({ hash, init, narrow: { view: '#no-such-view' }, ready: rows(box) })),
    { hash: `#lesson/${K}`, init, ready: `!document.getElementById('drawer').hidden && !!document.querySelector('#drawer-body section.attrs') && document.body.classList.contains('peek-open') && getComputedStyle(document.getElementById('drawer')).transform === 'none' && [...document.querySelectorAll('#drawer-body .psect > .card-head')].some((h) => h.textContent.trim() === 'Given to')`, opts: { view: '#no-such-view', inbox: '#no-such-inbox' } },
    // a fresh, unpatched document, last, as AUTONOMY_PAGES ends: the entries after it (Overview's and the goal pages)
    // load by a hash change alone in the last document, on the server's own data. The Loop on that data: its tables
    // with what the test's project holds (None where nothing)
    { hash: '#loop', init: '/* no patch: a new document */', narrow: { view: '#no-such-view' }, ready: "!window.__fx && !!document.querySelector('#observations table.db-t')" },
  ];
})();

// kit-97: one thread per subject (not THREADS_PAGES, the Threads panel's list below)
// a thread's card reopened by a Shift+click on Upkeep's card (its open thread, not a new one), floating on
// Goals; page-top at 1440x900 only, as the Goals entries above (o-20261116-110914358)
export const THREAD_PAGES = [lib.reopenFixture()].map(({ hash, init, ready }) => ({ hash, init, ready, narrow: { view: '#no-such-view' } }));

// kit-99: the Trust Score's suggestions
export const TRUST_SUGG_PAGES = [{ hash: '#trust', init: lib.suggestionsFixture().init, ready: "(() => { const s = [...document.querySelectorAll('#trust .trust-card .sec')].pop(); return s?.querySelector('.lbl')?.textContent.trim() === 'Suggestions' && s.querySelectorAll('.sugg-i').length === 5 && [...document.querySelectorAll('#trust .fit[data-fit]')].every((f) => +f.dataset.w > 0); })()", narrow: { view: '#no-such-view' } }];

// kit-171: attachments
export const ATTACH_PAGES = (() => {
  const at = new Date(Date.now() - 3600000).toISOString();
  // an open question in /api/data's shape (test/lib/kit.mjs's boardFixture `question`)
  const qid = 'q-20261120-000000001-supervisor';
  const q = {
    id: qid, kind: 'owner-decision', class: null, scope: null, ticket: null, re: null, sensor: null, thread: null,
    asked_at: at, question: 'Which of these should the next build look like?', context: '', options: [], choices: [{ label: 'Yes' }, { label: 'No' }], links: [],
    goal: null, change: null, met: null, rule_scope: null, recommendation: '', confidence: null, default: null, deadline: null, blocks: [],
    stake: 2, urgency: 2, settles: [], settles_if: null, settles_label: null,
    rating_history: [{ at, by: 'supervisor', stake: 2, urgency: 2, asked: true }], approves: [], evidence: [], note: null, new_because: null,
    why_asked: { reasons: [] }, secrets: [], secrets_posted: [], status: 'open', answer: null, answered_by: null, answered_at: null, matched: null,
    hash: '0123456789abcde1', rewritten: false, autonomy: null, standing_rule: null, channel: null, said: null, turn: null, review: null, result: null,
    declined: null, allow_partial: null, result_status: null, links_moved: null, goal_hold: null, files: [],
    rank: {
      score: 9, own: 9, position: 1, of: 1, top: true, floor: null, chips: [], reason: null, sum: 'score 9',
      parts: { goal: null, goal_title: null, goal_impact: 2, judged: false, impact_by: null, stake: 2, urgency: 2, urgency_given: 2, rated: true, held_up: 0, on_path: 0, behind: 0, unblock: 0, default: false, default_soon: false, parked: false, floor: null, age_days: 1, settles: [], settled_by: [] },
    },
    class_name: null,
  };
  const OK_NAME = `${'a-sixty-character-file-name-'.repeat(3).slice(0, 56)}.png`;
  const WHY = `The upload was refused: ${'this file is far too large for the machine to take '.repeat(4)}`.slice(0, 160);
  const key = `q:${qid}`, box = `.dropbox[data-drop="${key}"]`;
  // the two pills set into the box once its card is drawn; then, as INBOX_READY (below) does, #th-body is made to
  // overflow visible at its own width so the box is judged at its real width, and the panel must be at rest
  const noteReady = `(() => {
  if (!(document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none') || !document.querySelector('#questions [data-qcard="${qid}"] ${box}')) return false;
  getComputedStyle(document.querySelector('.main')).marginRight;
  if (document.getAnimations().some((a) => a.transitionProperty === 'margin-right')) return false;
  if (!window.__attached) {
    window.__attached = true;
    ATTACH.set(${JSON.stringify(key)}, [
      { id: 'att-m1', name: ${JSON.stringify(OK_NAME)}, sendName: ${JSON.stringify(OK_NAME)}, size: 48213, type: 'image/png', state: 'ok', why: '', path: 'docs/devteam/uploads/a.png', bytes: 48213 },
      { id: 'att-m2', name: 'huge.bin', sendName: 'huge.bin', size: 9437184, type: 'application/octet-stream', state: 'refused', why: ${JSON.stringify(WHY)}, path: '', bytes: 0 },
    ]);
    drawPills(${JSON.stringify(key)});
  }
  if (document.querySelectorAll('${box} .att-pill').length !== 2 || !document.querySelector('${box} .att-pill.refused .pill-why')) return false;
  const b = document.getElementById('th-body');
  b.style.width = ''; b.style.overflowY = '';
  b.style.width = getComputedStyle(b).width; b.style.overflowY = 'visible';
  return true;
})()`;
  // a thread on Upkeep's card, floating on Goals, whose owner turn has three files
  const tid = 't-20261120-000000002-owner';
  const files = [{ name: 'Shot 1.png', path: 'docs/devteam/uploads/1.png', bytes: 48213 }, { name: 'Spec.pdf', path: 'docs/devteam/uploads/2.pdf', bytes: 2411000 }, { name: `${'a-long-file-name-without-spaces-'.repeat(3).slice(0, 76)}.txt`, path: 'docs/devteam/uploads/3.txt', bytes: 912 }];
  const thread = { ...lib.effThread({ id: tid, subject: { kind: 'item', ref: 'goal:upkeep' }, title: 'About upkeep', turns: [{ id: 'u-20261120-000000002-owner', by: 'owner', writer: 'owner', at, text: 'Look at these three before we go on', refs: [], question: null, files }] }), waiting: 'supervisor' };
  const threadInit = `(() => {
  const si = window.setInterval;
  window.setInterval = (f, ms, ...a) => si(f, ms === 10000 ? 300 : ms, ...a);
  const json = (r, body) => new Response(JSON.stringify(body), { status: r.status, statusText: r.statusText, headers: r.headers });
  const real = window.fetch;
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    const r = await real(u, o);
    if (String(o?.method || 'GET').toUpperCase() === 'GET' && r.ok && url.startsWith('/api/threads')) {
      const j = await r.json();
      return json(r, { ...j, threads: [...(j.threads || []), ${JSON.stringify(thread)}] });
    }
    return r;
  };
})();`;
  const turnReady = `(() => {
  const c = document.getElementById('tl-card');
  if (!(TL.open === ${JSON.stringify(tid)} && !c.hidden && c.parentElement.id === 'tl' && document.querySelectorAll('#tl-c-turns .file-chip').length === 3)) return false;
  // #tl-c-turns scrolls (overflow-y: auto) and measure.mjs skips what a scrolling container holds: as INBOX_READY does
  // for #th-body, its width is fixed at its own and it overflows visible, so the turn and its chips are judged
  // and #tl (the floating cards' layer) is .no-shell, which measure.mjs's ignore skips whole: the class is taken
  // off it for the measure, so the card's turns are in the judged set
  document.getElementById('tl').classList.remove('no-shell');
  const t = document.getElementById('tl-c-turns');
  t.style.width = ''; t.style.overflowY = '';
  t.style.width = getComputedStyle(t).width; t.style.overflowY = 'visible';
  return true;
})()`;
  return [
    { hash: '#questions', init: lib.dataPatchInit({ questions: [q] }), ready: noteReady, narrow: { view: '#no-such-view' } },
    { hash: `#goals?t=${tid}`, init: threadInit, ready: turnReady, narrow: { view: '#no-such-view' } },
  ];
})();

// kit-166: Upkeep's peek with its Jobs, Built in and Proposed jobs sections, two jobs' peeks (a check with what the
// loop noticed and its runs, a worker chore with its instructions) and a built-in's, on the jobs fixtures
// (test/fixtures/recurring/dashboard.json in /api/data's upkeep.recurring, peek.json for /api/peek?kind=recurring).
// Each its own document at the three sizes; view and inbox match nothing, as for the other peeks (the page under
// the peek is judged elsewhere; the drawer scrolls, so overflow and uneven leave it out by design). kit-169 adds the
// Jobs page itself, on the same fixtures, judged whole like any shell page (its entry is marked 'page': no peek options).
export const JOBS_PAGES = ((
  DASH_FX = cliRead(fs.readFileSync, fs, new URL('../fixtures/recurring/dashboard.json', import.meta.url), 'utf8'),
  PEEK_FX = cliRead(fs.readFileSync, fs, new URL('../fixtures/recurring/peek.json', import.meta.url), 'utf8'),
  init = `(() => {
  const rec = ${DASH_FX}, peeks = ${PEEK_FX}, real = window.fetch;
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    if (String(o?.method || 'GET').toUpperCase() === 'GET' && url.startsWith('/api/peek?')) {
      const q = new URLSearchParams(url.slice(10));
      if (q.get('kind') === 'recurring') return peeks[q.get('id')] ? json(peeks[q.get('id')]) : json({ error: 'no such job' }, 404);
    }
    const r = await real(u, o);
    if (!r.ok || !url.startsWith('/api/data')) return r;
    const d = await r.json();
    d.upkeep = { ...(d.upkeep || {}), recurring: rec };
    return json(d);
  };
})();`,
  rest = "!document.getElementById('drawer').hidden && document.body.classList.contains('peek-open') && getComputedStyle(document.getElementById('drawer')).transform === 'none' && !document.querySelector('#drawer-body .loading')",
  sect = (head) => `[...document.querySelectorAll('#drawer-body > .card.psect > .card-head')].some((h) => h.textContent.trim() === ${JSON.stringify(head)})`,
) => [
  ['#goal/upkeep', `${rest} && !!document.querySelector('#drawer-body [data-gp="jobs"] table.db-t') && !!document.querySelector('#drawer-body [data-gp="proposals"] table.db-t')`],
  ['#recurring/ci-main', `${rest} && ${sect('What the loop noticed')} && ${sect('Recent runs')} && !!document.querySelector('#drawer-body [data-tbl="job:runs"]')`],
  ['#recurring/deps-bump', `${rest} && ${sect('Recent runs')} && !!document.querySelector('#drawer-body .measure')`],
  ['#builtin/retro', `${rest} && DRAWER.kind === 'builtin' && !!document.querySelector('#drawer-body section.attrs dl.props')`],
  // kit-169: the Jobs page under Autonomy, with rows in its Jobs and What the loop noticed tables. A page, not a peek:
  // it takes no peek options, so every check judges it, page-top at 1440x900 only (narrow), as every shell page
  ['#jobs', "!!document.querySelector('main.page > section#jobs.on') && !!document.querySelector('#jobs [data-jp=\"jobs\"] table.db-t tbody tr[data-row]') && !!document.querySelector('#jobs [data-jp=\"noticed\"] table.db-t tbody tr[data-row]')", 'page'],
].map(([hash, ready, page]) => ({ hash, init, ready, narrow: { view: '#no-such-view' }, ...(page ? {} : { opts: { view: '#no-such-view', inbox: '#no-such-inbox' } }) })))();

export const PAGES = [
  // kit-87: Settings, on the shell, whole
  { hash: '#settings', ready: READY },
  // kit-87: every other page's frame (the sidebar, the page bar). Its old section is .no-shell, which the
  // other checks ignore; with the default view it would be taken for the page's first content, whose
  // page-top is its page ticket's, so the view is a selector no element has. (kit-100 moved the interim
  // Inbox page into the Threads panel: its entry is the panel's, below.)
  ...LIBRARY_PAGES, ...AUTONOMY_PAGES, ...LOOP_PAGES,
  // kit-90: Overview and Goals, on the shell, whole, with the goal the test seeds (goalArgs, below)
  ...OVERVIEW_GOALS,
  // kit-91: Board (plain and Needs attention) and Progress, on the shell, with test/lib/kit.mjs's boardFixture
  // (every column, the held items, the burn-up and its forecast exist only with it). page-top is judged at
  // 1440x900 only (narrow: its view a selector no element has, as kit-90's entries above; a load at 720x800
  // and 390x844 starts 104px below the bar, o-20261116-110914358); every other check runs at all three sizes.
  ...['#board', '#board?att=1'].map((hash) => ({ hash, narrow: { view: '#no-such-view' }, init: lib.dataPatchInit(lib.boardFixture().patch), ready: "!!document.querySelector('#board [data-ticket]')" })),
  { hash: '#progress', narrow: { view: '#no-such-view' }, init: lib.dataPatchInit(lib.boardFixture().patch), ready: "!!document.querySelector('#burnup svg') && !!document.querySelector('#w-features .row') && !!document.getElementById('forecast').textContent" },
  // kit-174: Efficiency, on the shell, with test/lib/kit.mjs's fixture (the phase bars and the waste
  // line exist only with it)
  { hash: '#efficiency', init: lib.dataRewriteInit(lib.efficiencyFixture()), ready: "!!document.querySelector('#efficiency [data-fit] svg rect') && /kit-87/.test(document.querySelector('#efficiency').textContent)" },
  // kit-97, kit-99, kit-171: their pages, peeks and threads (empty until each adds its own)
  ...THREAD_PAGES, ...TRUST_SUGG_PAGES, ...ATTACH_PAGES,
  // kit-166: Upkeep's jobs and a job's peek (each an init entry: a document of its own)
  ...JOBS_PAGES,
];

// kit-88: one peek of each kind (spec §2.6), on a second project seeded with test/lib/kit.mjs's
// peekFixture, so the pages above keep their own data. Each opens over its kind's home page: header-pad
// judges the page bar's title; inbox matches nothing, since the top-right button moves left of the peek
// on purpose (dashboard-peek.test.mjs owns its place); prose, head-h and head-end judge the peek's own
// text and card heads; overflow and uneven skip the drawer by design (it scrolls; uneven leaves out
// .drawer cards).
export const PEEK_READY = "!document.getElementById('drawer').hidden && !!document.querySelector('#drawer-body section.attrs') && document.body.classList.contains('peek-open') && getComputedStyle(document.getElementById('drawer')).transform === 'none'";

// view matches nothing: the pages under the peek are unconverted until their own tickets, the same as the page entries above
export const PEEK_OPTS = { view: '#no-such-view', inbox: '#no-such-inbox' };

export const PEEKS_MEASURED = (ids) => {
  const e = encodeURIComponent;
  return [
    ['ticket', ids.ticket], ['goal', ids.goal], ['feature', ids.feature], ['story', ids.story], ['release', ids.release], ['wave', ids.wave], ['milestone', ids.milestone],
    ['act', ids.act], ['decision', ids.decision], ['lesson', ids.lesson], ['problem', ids.problem], ['signal', ids.signal], ['observation', ids.observation], ['learning', ids.learning],
    ['retro', ids.retro], ['thread', ids.thread], ['planner', ids.planner], ['q', ids.qAnswered], ['sensor', ids.sensorHttp],
  ].map(([kind, id]) => ({ hash: `#${kind}/${e(id)}`, ready: PEEK_READY, opts: PEEK_OPTS }))
    .concat([{ hash: `#file?path=${e(ids.file)}`, ready: PEEK_READY, opts: PEEK_OPTS }]);
};

// kit-89: the Threads panel and a floating card (spec AC8), on a third project with a few threads
// (threadsFixture, as dashboard-threads-sidebar.test.mjs seeds it), so the pages above keep their own
// data. The panel and the card are overlays the measure leaves out by design (the panel is fixed to the
// window and scrolls; the card floats at its pin), and the top-right button hides while the panel is
// open: inbox matches nothing; view matches nothing, as for the pages above. What is judged is the page
// under them and the panel's own text, in each of the three sizes. localStorage is cleared by a script
// every load runs first, so no entry inherits another's open panel.
export const goalArgs = (title, priority, from) => ['goal', 'add', '--title', title, '--outcome', 'admins pay alone', '--measure', 'self-serve share', '--target', '80', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'enterprise invoicing', '--preconditions', 'cards work', 'prices defined', '--priority', String(priority), '--from', from];

export const idOf = (out) => out.split('\n')[0].trim();
