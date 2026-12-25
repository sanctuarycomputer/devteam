// Progress's Changelog tab in real headless Chrome, over a real dashboard on a bare project whose /api/data is
// patched in the page (boardFixture, with each merged ticket's PR and a changelog): the tabs and the address (pt),
// Show maintenance (maint) as a pressed page-bar button, Unreleased above the releases, a merge that lands popping
// into the feed with no reload, its age ticking and its fresh tint. Skipped where Chrome can't run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PORTS, bareProject, boardFixture, dashboardOnFreePort, dataPatchInit } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';

const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' };

const soonIn = (p, ms = 20000, server = null) => async (expr, what) => {
  const end = Date.now() + ms;
  for (;;) {
    let v, err = null;
    try { v = await p.ev(expr); } catch (e) { err = e; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out: ${what}${err ? `; last: ${err.message}` : ''}${server ? `; the server said, last: ${JSON.stringify(String(server()).slice(-600))}` : ''}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

// the board fixture, with a PR on each merged ticket and the changelog: v0.1.0 holds the released ticket and a kit
// update; a secret posting is unreleased
function changelogFixture(now = Date.now()) {
  const { patch, ids } = boardFixture({ now });
  const iso = (minAgo) => new Date(now - minAgo * 60000).toISOString();
  const prs = { [ids.tReleased]: 7, [ids.tMerged]: 9, [ids.tMergedReceipts]: 10, [ids.tMergedKit]: 31 };
  patch.progress.tickets = patch.progress.tickets.map((t) => ({ ...t, pr: prs[t.id] ?? null }));
  patch.progress.changelog = {
    releases: [{ repo: 'home', tag: 'v0.1.0', at: iso(15 * 1440) }],
    chores: [
      { id: 'chore-secret-20261205', kind: 'secret posting', pr: 11, repo: 'home', merged_at: iso(4 * 1440), released_in: null },
      { id: 'chore-devteam-sync-v0.9.0', kind: 'kit update', pr: 8, repo: 'home', merged_at: iso(18 * 1440), released_in: 'v0.1.0' },
    ],
    pr_base: { home: 'https://github.com/o/r', 'devteam-kit': 'https://github.com/o/kit' },
  };
  return { patch, ids };
}

async function openOn(t, patch, { width = 1440, height = 900 } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-changelog-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const root = bareProject(base, 'changelog');
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 52), DEVTEAM_PORT_BASE: String(PORTS + 53), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: dataPatchInit(patch) });
  const soon = soonIn(p, 20000, () => dash.out());
  const loaded = "document.readyState === 'complete' && !document.querySelector('main.waiting') && typeof DATA !== 'undefined' && !!DATA && !!DATA.progress.changelog";
  const go = async (hash) => {
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon("location.href === 'about:blank'", 'about:blank');
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/${hash}` });
    await soon(loaded, 'the page with its data');
    // the page's web fonts are in: one swapped in later moves every row under it. The layout first: a font is asked for
    // only once something drawn uses it
    await soon("(document.body.offsetHeight, document.fonts.status === 'loaded')", "the page's fonts");
  };
  return { p, soon, go };
}

const HEAD = "(() => { const h = location.hash, i = h.indexOf('?'); return { page: h.slice(1, i < 0 ? h.length : i), q: Object.fromEntries(new URLSearchParams(i < 0 ? '' : h.slice(i + 1))) }; })()";
const TABS = "[...document.querySelectorAll('#pg-tabs [role=tab]')].map((b) => [b.dataset.tab, b.getAttribute('aria-selected')])";
const SHOWN = "[...document.querySelectorAll('#progress .pg-panel')].filter((x) => !x.hidden).map((x) => x.dataset.panel)";
const FEED = "[...document.querySelectorAll('#cl-feed > li')].map((li) => li.querySelector('.cl-id, .cl-branch').textContent)";
const RELS = "[...document.querySelectorAll('#cl-releases .cl-rel')].map((c) => [c.querySelector('.card-head .tag').textContent, [...c.querySelectorAll('tbody tr')].map((tr) => (tr.querySelector('.cl-id, .cl-branch') || {}).textContent)])";

test('the tabs: Overview as today, Changelog in the address (pt), a history entry each', { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch, ids } = changelogFixture();
  const { p, soon, go } = await openOn(t, patch);
  await go('#progress');
  await soon(`JSON.stringify(${TABS}) === '[["overview","true"],["changelog","false"]]'`, 'Overview selected by default');
  assert.deepEqual(await p.ev(SHOWN), ['overview']);
  assert.ok(await p.ev("!!document.querySelector('#burnup svg')"), 'the Overview draws the burn-up as before');
  assert.ok(await p.ev("!!document.querySelector('.pagebar .extra [data-f=\"narrow\"]')"), 'and its Narrow filter');
  assert.equal(await p.ev("document.getElementById('pg-pane').getAttribute('aria-labelledby')"), 'tab-pg-pane-overview');
  // a click on Changelog: the address says so, the panel shows, the page bar holds the goal and Show maintenance
  await p.click('#pg-tabs [data-tab="changelog"]');
  await soon(`location.hash === '#progress/changelog'`, 'the Changelog in the address');
  await soon(`JSON.stringify(${SHOWN}) === '["changelog"]'`, 'the Changelog panel');
  assert.deepEqual(await p.ev(TABS), [['overview', 'false'], ['changelog', 'true']]);
  assert.equal(await p.ev("document.querySelector('#pg-tabs [role=tablist]').getAttribute('aria-label')"), 'Progress views');
  assert.equal(await p.ev('document.activeElement.dataset.tab'), 'changelog', 'focus on the tab picked');
  assert.deepEqual(await p.ev("[...document.querySelectorAll('.pagebar .extra [data-f]')].map((c) => [c.dataset.f, c.getAttribute('aria-pressed')])"), [['goal', null], ['maint', 'false']]);
  // Unreleased: the merged, unreleased tickets, newest first, each with its PR beside it and its age; no chore
  assert.deepEqual(await p.ev(FEED), [ids.tMergedKit, ids.tMergedReceipts, ids.tMerged].map((x) => /^[a-z]+-\d+/.exec(x)[0]));
  const first = await p.ev("(() => { const li = document.querySelector('#cl-feed > li'); const a = li.querySelector('a.cl-pr'); return { href: li.querySelector('a.cl-link').getAttribute('href'), pr: a.textContent, prHref: a.href, age: li.querySelector('time.cl-age').textContent }; })()");
  assert.deepEqual(first, { href: `#ticket/${ids.tMergedKit}`, pr: '#31', prHref: 'https://github.com/o/kit/pull/31', age: 'merged 3 days ago' }, "a ticket's line: its peek, its repo's PR, how long ago");
  assert.match(await p.ev("document.getElementById('cl-un-n').textContent"), /^3 tickets merged, not in a release yet$/);
  // the releases below: v0.1.0 with its ticket
  assert.deepEqual(await p.ev(RELS), [['v0.1.0', [/^[a-z]+-\d+/.exec(ids.tReleased)[0]]]]);
  assert.match(await p.ev("document.querySelector('.cl-rel .card-head').textContent"), /v0\.1\.0 · released 15 days ago · 1 ticket/);
  // the tag opens that release's page in its repo on GitHub, not the planned-release peek
  assert.deepEqual(await p.ev("(() => { const a = document.querySelector('.cl-rel .card-head a.tag'); return [a.href, a.target]; })()"), ['https://github.com/o/r/releases/tag/v0.1.0', '_blank']);
  // Back: the Overview again; Forward: the Changelog
  await p.ev('history.back()');
  await soon(`location.hash === '#progress' && JSON.stringify(${SHOWN}) === '["overview"]'`, 'Back to the Overview');
  await p.ev('history.forward()');
  await soon(`location.hash === '#progress/changelog' && JSON.stringify(${SHOWN}) === '["changelog"]'`, 'Forward to the Changelog');
  // a link opens the Changelog; arrows move along the bar
  await go('#progress?pt=changelog');
  await soon(`location.hash === '#progress/changelog'`, 'an @10 link rewritten in place');
  assert.deepEqual(await p.ev(SHOWN), ['changelog'], 'a pasted link opens the Changelog tab');
  // and, as a fresh head, takes the remembered goal (filterHead)
  await p.ev(`localStorage.setItem('devteam.board.filters', JSON.stringify({ goal: ${JSON.stringify(ids.goal1)} })); void 0`);
  await go('#progress?pt=changelog');
  await soon(`location.hash === ${JSON.stringify(`#progress/changelog?goal=${ids.goal1}`)}`, 'an @10 link keeps the remembered goal');
  await p.ev("localStorage.removeItem('devteam.board.filters'); void 0");
  await go('#progress/changelog');
  await p.ev("document.querySelector('#pg-tabs [data-tab=\"changelog\"]').focus()");
  await p.key('ArrowLeft');
  await soon(`location.hash === '#progress' && JSON.stringify(${SHOWN}) === '["overview"]'`, 'ArrowLeft picks the Overview');
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

test('Show maintenance: a pressed toggle in the address (maint=1), the chores with their kinds', { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch } = changelogFixture();
  const { p, soon, go } = await openOn(t, patch);
  await go('#progress?pt=changelog');
  await soon(`document.querySelectorAll('#cl-feed > li').length === 3`, 'three tickets');
  assert.equal(await p.ev("document.querySelectorAll('#cl-feed [data-kind=chore]').length"), 0, 'off by default: no chore');
  await p.click('.pagebar .extra [data-f="maint"]');
  await soon(`location.hash === '#progress/changelog?maint=1'`, 'maint=1 in the address');
  await soon("document.querySelector('.pagebar .extra [data-f=\"maint\"]').getAttribute('aria-pressed') === 'true'", 'the toggle pressed');
  await soon(`document.querySelectorAll('#cl-feed [data-kind=chore]').length === 1`, 'the unreleased chore in the feed');
  assert.deepEqual(await p.ev("[...document.querySelectorAll('#cl-feed [data-kind=chore]')].map((li) => [li.querySelector('.badge').textContent, li.querySelector('.cl-branch').textContent, li.querySelector('.cl-pr').textContent])"), [['secret posting', 'chore-secret-20261205', '#11']]);
  assert.match(await p.ev("document.getElementById('cl-un-n').textContent"), /^3 tickets merged, not in a release yet · 1 maintenance$/);
  // the chore's PR link is its row's only link: its name says what the row is
  assert.equal(await p.ev("document.querySelector('#cl-feed [data-kind=chore] a.cl-pr').getAttribute('aria-label')"), 'PR #11, secret posting, chore-secret-20261205');
  assert.equal(await p.ev("document.querySelector('#cl-feed [data-kind=ticket] a.cl-pr').hasAttribute('aria-label')"), false, "a ticket's row names itself by its title link");
  assert.deepEqual((await p.ev(RELS))[0][1].slice(0, 1), ['chore-devteam-sync-v0.9.0'], 'the kit update in its release, newest first');
  assert.equal(await p.ev("document.querySelector('.cl-rel [data-kind], .cl-rel .badge:not(.good)').textContent"), 'kit update');
  // a release's head counts its maintenance too, as Unreleased's does
  assert.match(await p.ev("document.querySelector('.cl-rel .card-head .grow').textContent"), /v0\.1\.0 · released 15 days ago · 1 ticket · 1 maintenance$/);
  // a ticket's row opens its peek on a click, but is no tab stop: its title link opens the same peek, so its stops are
  // that link and its PR link, as in the feed; a maintenance row has only its PR link
  assert.deepEqual(await p.ev("[...document.querySelectorAll('.cl-rel tbody tr[data-row]')].map((tr) => [tr.querySelector('.cl-id') ? 'ticket' : 'chore', tr.getAttribute('tabindex'), tr.classList.contains('click'), getComputedStyle(tr).cursor])"), [['chore', null, false, 'auto'], ['ticket', null, true, 'pointer']]);
  assert.deepEqual(await p.ev("[...document.querySelectorAll('.cl-rel tbody tr[data-row]')].map((tr) => [tr, ...tr.querySelectorAll('*')].filter((e) => e.tabIndex >= 0 && (e.matches('a[href], button') || e.hasAttribute('tabindex'))).map((e) => e.className))"), [['cl-pr'], ['cl-link', 'cl-pr']], 'tab stops: a ticket row its title and PR links, a maintenance row its PR link');
  // a click on the ticket row (not its links) still opens its peek
  await p.ev("document.querySelector('.cl-rel tr.click td:last-child').click()");
  await soon("new URLSearchParams(location.hash.split('?')[1]).get('p') === 'ticket/' + document.querySelector('.cl-rel tr.click a.cl-link').getAttribute('href').slice('#ticket/'.length)", 'the row opened its peek');
  await go('#progress?pt=changelog&maint=1');
  await soon(`document.querySelectorAll('#cl-feed [data-kind=chore]').length === 1`, 'back on the Changelog');
  // the toggle's words on a desk; its name whole
  assert.deepEqual(await p.ev("(() => { const b = document.querySelector('.pagebar .extra [data-f=\"maint\"]'); return [b.innerText.trim(), b.getAttribute('aria-label')]; })()"), ['Show maintenance', 'Show maintenance']);
  // a tag with a slash and a plus: its GitHub page's address encodes them
  await p.ev("(() => { const c = window.__fx.progress.changelog; c.releases.push({ repo: 'home', tag: 'web/v2.0+1', at: new Date(Date.now() - 86400000).toISOString() }); c.chores.push({ id: 'chore-web', kind: 'chore', pr: 12, repo: 'home', merged_at: new Date(Date.now() - 2 * 86400000).toISOString(), released_in: 'web/v2.0+1' }); })()");
  await soon("[...document.querySelectorAll('#cl-releases .cl-rel .card-head .tag')].some((a) => a.textContent === 'web/v2.0+1')", 'the release with a slash');
  assert.equal(await p.ev("[...document.querySelectorAll('#cl-releases .cl-rel .card-head a.tag')].find((a) => a.textContent === 'web/v2.0+1').getAttribute('href')"), 'https://github.com/o/r/releases/tag/web%2Fv2.0%2B1');
  // the Overview tab keeps maint in the address but shows no toggle
  await p.click('#pg-tabs [data-tab="overview"]');
  await soon(`JSON.stringify(${HEAD}) === JSON.stringify({ page: 'progress', q: { maint: '1' } })`, 'the Overview, maint kept');
  assert.equal(await p.ev("document.querySelectorAll('.pagebar .extra [data-f=\"maint\"]').length"), 0);
  // pressed again: off, and out of the address
  await go('#progress?pt=changelog&maint=1');
  await p.click('.pagebar .extra [data-f="maint"]');
  await soon(`location.hash === '#progress/changelog' && document.querySelectorAll('#cl-feed [data-kind=chore]').length === 0`, 'off again');
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

test('live: a merge pops into Unreleased with no reload, its age ticks, fresh for ten minutes; a project with no release', { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch, ids } = changelogFixture();
  const { p, soon, go } = await openOn(t, patch);
  await go('#progress?pt=changelog');
  await soon(`document.querySelectorAll('#cl-feed > li').length === 3`, 'three tickets');
  // the rows already drawn are kept as they are: mark one, and see the mark survive the merge
  await p.ev("document.querySelector('#cl-feed > li').__kept = true; window.__loads = performance.getEntriesByType('navigation').length");
  // a ticket merges: the next read of /api/data (300 ms here) has it, merged 3 seconds ago, PR #40
  await p.ev(`(() => { const t = window.__fx.progress.tickets.find((x) => x.id === ${JSON.stringify(ids.tBuilding)}); t.stage = 'merged'; t.merged_at = new Date(Date.now() - 3000).toISOString(); t.pr = 40; })()`);
  await soon(`document.querySelectorAll('#cl-feed > li').length === 4`, 'the new merge in the feed');
  const top = await p.ev("(() => { const li = document.querySelector('#cl-feed > li'); return { id: li.querySelector('.cl-id').textContent, pr: li.querySelector('.cl-pr').textContent, age: li.querySelector('time').textContent, fresh: li.classList.contains('fresh') }; })()");
  assert.deepEqual(top, { id: /^[a-z]+-\d+/.exec(ids.tBuilding)[0], pr: '#40', age: 'merged just now', fresh: true }, 'on top, fresh, merged just now');
  assert.equal(await p.ev("document.querySelectorAll('#cl-feed > li')[1].__kept === true"), true, 'the row that was there is the same element, moved down');
  assert.equal(await p.ev('location.hash'), '#progress/changelog', 'no navigation');
  assert.match(await p.ev("document.getElementById('cl-un-n').textContent"), /^4 tickets merged/);
  // the age ticks on the client, each second, by the page's own timer: every data read fails here, so none draws it
  await p.ev("(() => { const f = window.fetch; window.__realFetch = f; window.fetch = (u, o) => (String(u && u.url ? u.url : u).startsWith('/api/data') ? Promise.reject(new TypeError('Failed to fetch')) : f(u, o)); })()");
  await soon('READ_OK === false', 'the data reads fail');
  await soon("/^merged \\d+ seconds ago$/.test(document.querySelector('#cl-feed > li time').textContent)", 'the age ticked past just now');
  const a1 = await p.ev("document.querySelector('#cl-feed > li time').textContent");
  await soon(`document.querySelector('#cl-feed > li time').textContent !== ${JSON.stringify(a1)}`, 'and on, a second later');
  await p.ev('window.fetch = window.__realFetch');
  await soon('READ_OK === true', 'the data reads work again');
  // the older rows are not fresh; one that turns eleven minutes old loses its tint at the next tick
  assert.deepEqual(await p.ev("[...document.querySelectorAll('#cl-feed > li')].map((li) => li.classList.contains('fresh'))"), [true, false, false, false]);
  await p.ev("(() => { const el = document.querySelector('#cl-feed > li time'); el.dataset.at = String(Date.now() - 11 * 60000); })()");
  await soon("!document.querySelector('#cl-feed > li').classList.contains('fresh') && document.querySelector('#cl-feed > li time').textContent === 'merged 11 minutes ago'", 'no longer fresh');
  // the release table's sort: by PR
  await p.click('.cl-rel button.sort[data-col="1"]');
  await soon("document.querySelector('.cl-rel th:nth-child(2)').getAttribute('aria-sort') !== 'none'", 'sorted by PR');
  // a project with no release: everything under Unreleased, no release card
  await p.ev("window.__fx.progress.changelog.releases = []; window.__fx.progress.tickets.forEach((t) => { t.released_in = null; })");
  await soon("document.querySelectorAll('#cl-releases .cl-rel').length === 0 && document.querySelectorAll('#cl-feed > li').length === 5", 'all five under Unreleased');
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

test('at 390 px: the line wraps, its PR and age under the title; no overflow', { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch } = changelogFixture();
  const { p, soon, go } = await openOn(t, patch, { width: 390, height: 844 });
  await go('#progress?pt=changelog');
  await soon(`document.querySelectorAll('#cl-feed > li').length === 3`, 'three tickets');
  const m = await p.ev("(() => { const li = document.querySelector('#cl-feed > li'); const t = li.querySelector('.cl-t').getBoundingClientRect(), a = li.querySelector('time').getBoundingClientRect(); return { below: a.top >= t.bottom - 1, over: document.documentElement.scrollWidth - document.documentElement.clientWidth }; })()");
  assert.deepEqual(m, { below: true, over: 0 });
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

// At a phone's width, a tablet's and a desk's every row keeps its PR, linked, its whole number inside its cell and its
// card: the feed's and each release table's, a ticket's and a maintenance merge's, 4 and 5 digits. On a phone Show
// maintenance reads "Maintenance", whole in the page bar, its name still whole, and each release's head wraps to show
// its whole count. CL_SHOTS=<dir> keeps a screenshot of the feed and of the releases at 390 px.
const PR_IN = `(() => [...document.querySelectorAll('#cl-feed > li, .cl-rel tbody tr[data-row]')].map((row) => {
  const card = row.closest('.card').getBoundingClientRect(), a = row.querySelector('a.cl-pr');
  if (!a) return { row: row.dataset.key || row.dataset.row, link: false };
  const r = a.getBoundingClientRect(), box = a.closest('.cell') || a;
  const shown = r.width > 0 && r.height > 0 && getComputedStyle(a).visibility !== 'hidden' && getComputedStyle(a.closest('td, li')).display !== 'none';
  const cell = box.getBoundingClientRect();
  return { row: row.dataset.key || row.dataset.row, link: true, shown, inside: r.left >= card.left - 0.5 && r.right <= card.right + 0.5 && r.right <= cell.right + 0.5, whole: box.scrollWidth <= box.clientWidth + 1, text: a.textContent === '#' + a.href.split('/').pop() && !a.textContent.includes('…') ? a.textContent : null, href: /^https:\\/\\/github\\.com\\/o\\/(r|kit)\\/pull\\/\\d+$/.test(a.href) };
}))()`;
// every ticket's and maintenance merge's PR made 4 or 5 digits, #99999 among them
function bigPrs(patch) {
  let i = 0;
  for (const x of [...patch.progress.tickets, ...patch.progress.changelog.chores]) if (x.pr) { x.pr = i % 2 ? 99990 + (i % 10) : 1490 + (i % 10); i++; }
  const last = patch.progress.tickets.filter((x) => x.pr && x.released_in).at(-1);
  last.pr = 99999;
}
// nothing in a release's head cut: the tag, its age and its whole count, maintenance too
const REL_HEAD_CUT = "[...document.querySelectorAll('.cl-rel .card-head')].map((h) => { const r = h.getBoundingClientRect(), g = h.querySelector('.grow'), x = g.getBoundingClientRect(); return { text: g.textContent, cut: g.scrollWidth > g.clientWidth + 1 || x.right > r.right + 1 || x.bottom > r.bottom + 1, lines: Math.round(x.height / (parseFloat(getComputedStyle(g).lineHeight) || 16)) }; })";

for (const [width, height] of [[390, 844], [768, 1024], [1440, 900]]) {
  test(`at ${width} px: every row of the feed and of each release links its whole PR, 4 and 5 digits, inside its card${width === 390 ? '; Show maintenance reads Maintenance; release heads wrap whole' : ''}`, { ...CHROME, timeout: 120000 }, async (t) => {
    const { patch } = longFixture();
    bigPrs(patch);
    const { p, soon, go } = await openOn(t, patch, { width, height });
    await go('#progress?pt=changelog&maint=1');
    await soon("document.querySelectorAll('#cl-releases .cl-rel').length === 4 && document.querySelectorAll('#cl-feed [data-kind=chore]').length === 1", 'the feed and four releases, maintenance shown');
    const rows = await p.ev(PR_IN);
    assert.ok(rows.length >= 40, `every row measured (${rows.length})`);
    assert.ok(await p.ev("document.querySelectorAll('.cl-rel tbody tr[data-row]').length >= 30"), 'the release tables among them');
    assert.ok(await p.ev("[...document.querySelectorAll('.cl-rel tbody tr[data-row]')].some((tr) => !tr.querySelector('.cl-id'))"), 'a maintenance row in a release among them');
    const rel = await p.ev("[...document.querySelectorAll('.cl-rel a.cl-pr')].map((a) => a.textContent)");
    assert.ok(rel.includes('#99999') && rel.some((x) => /^#\d{4}$/.test(x)) && rel.some((x) => /^#\d{5}$/.test(x)), `4- and 5-digit PRs and #99999 in the release tables (${rel.slice(0, 6)})`);
    assert.deepEqual(rows.filter((r) => !(r.link && r.shown && r.inside && r.whole && r.text && r.href)), [], 'no row without its whole PR number shown, linked, inside its cell and card');
    assert.deepEqual(await p.ev("[...document.querySelectorAll('.cl-rel th')].map((th) => getComputedStyle(th).display !== 'none' && th.getBoundingClientRect().width > 0)"), Array(12).fill(true), 'each release table keeps its three columns');
    assert.equal(await p.ev('document.documentElement.scrollWidth - document.documentElement.clientWidth'), 0, 'no overflow');
    if (width === 390) {
      // the toggle: its short words, whole in the page bar; its name whole
      const b = await p.ev("(() => { const b = document.querySelector('.pagebar .extra [data-f=\"maint\"]'), x = b.closest('.extra').getBoundingClientRect(), r = b.getBoundingClientRect(); return { text: b.innerText.trim(), name: b.getAttribute('aria-label'), whole: r.left >= x.left - 0.5 && r.right <= x.right + 0.5 }; })()");
      assert.deepEqual(b, { text: 'Maintenance', name: 'Show maintenance', whole: true });
      // each release's head: on two lines, its whole count with maintenance, nothing cut
      const heads = await p.ev(REL_HEAD_CUT);
      assert.equal(heads.length, 4);
      assert.deepEqual(heads.filter((h) => h.cut || !/ · \d+ maintenance$/.test(h.text)), [], 'no release head cut');
      assert.ok(heads.some((h) => h.lines >= 2), `a head wrapped to two lines (${JSON.stringify(heads)})`);
    }
    if (process.env.CL_SHOTS && width === 390) {
      for (const [sel, name] of [['#cl-unreleased', 'feed'], ['#cl-releases', 'releases']]) {
        await p.ev(`document.querySelector('${sel}').scrollIntoView()`);
        const { data } = await p.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(process.env.CL_SHOTS, `changelog-390-${name}.png`), Buffer.from(data, 'base64'));
      }
    }
    assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
  });
}

// nothing in Unreleased's head cut: the whole count, and Live or the late state with the data's age
const HEAD_CUT = "(() => { const h = document.querySelector('#cl-unreleased .card-head'), r = h.getBoundingClientRect(); const cut = [...h.querySelectorAll('.grow, #cl-un-n, #cl-live, #cl-live-t, #cl-live-age')].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > r.right + 1 || e.getBoundingClientRect().bottom > r.bottom + 1).map((e) => e.id || e.className); return { cut, count: document.getElementById('cl-un-n').textContent, live: document.getElementById('cl-live').textContent }; })()";

test('at 390 px: the head shows the whole count with maintenance, and the age, live or late', { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch } = manyFixture();
  for (let i = 1; i <= 300; i++) patch.progress.changelog.chores.push({ id: `chore-devteam-sync-v0.${i}.0`, kind: 'kit update', pr: 1000 + i, repo: 'home', merged_at: new Date(Date.now() - (200 + i) * 60000).toISOString(), released_in: null });
  patch.generated_at = new Date(Date.now() - 3.5 * 60000).toISOString();
  const { p, soon, go } = await openOn(t, patch, { width: 390, height: 844 });
  await go('#progress?pt=changelog&maint=1');
  await p.ev(HEADERS);
  await soon("document.getElementById('cl-un-n').textContent.endsWith('· 371 maintenance') && !document.getElementById('cl-live').hidden", 'the count with maintenance');
  assert.deepEqual(await p.ev(HEAD_CUT), { cut: [], count: '3 tickets merged, not in a release yet · 371 maintenance', live: 'Live · data from 3 minutes ago' });
  await p.ev("window.__hdr['x-devteam-stale'] = 'true'");
  await soon("document.getElementById('cl-live').classList.contains('behind')", 'late');
  assert.deepEqual(await p.ev(HEAD_CUT), { cut: [], count: '3 tickets merged, not in a release yet · 371 maintenance', live: 'Running late · data from 3 minutes ago' });
  assert.equal(await p.ev('document.documentElement.scrollWidth - document.documentElement.clientWidth'), 0, 'no overflow');
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

// many merges and releases: 70 maintenance merges unreleased, and six more releases holding one each
function manyFixture(now = Date.now()) {
  const { patch, ids } = changelogFixture(now);
  const iso = (minAgo) => new Date(now - minAgo * 60000).toISOString();
  for (let i = 1; i <= 70; i++) patch.progress.changelog.chores.push({ id: `chore-bulk-${i}`, kind: 'chore', pr: 100 + i, repo: 'home', merged_at: iso(60 + i), released_in: null });
  for (let i = 2; i <= 7; i++) {
    patch.progress.changelog.releases.push({ repo: 'home', tag: `v0.${i}.0`, at: iso((20 - i) * 1440) });
    patch.progress.changelog.chores.push({ id: `chore-rel-${i}`, kind: 'chore', pr: 200 + i, repo: 'home', merged_at: iso((20 - i) * 1440 + 60), released_in: `v0.${i}.0` });
  }
  return { patch, ids };
}

test('Show more: focus moves to the first row or release it showed, not to the top of the page', { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch } = manyFixture();
  const { p, soon, go } = await openOn(t, patch);
  await go('#progress?pt=changelog&maint=1');
  await soon("document.querySelectorAll('#cl-feed > li').length === 60", 'sixty rows');
  assert.match(await p.ev("document.getElementById('cl-un-n').textContent"), /^3 tickets merged, not in a release yet · 71 maintenance$/, 'the count is every merge, not the rows shown');
  // the feed's Show more: focus on the 61st row's link
  await p.click('[data-cl-more="feed"]');
  await soon("document.querySelectorAll('#cl-feed > li').length === 74", 'all 74 rows');
  assert.deepEqual(await p.ev("(() => { const a = document.activeElement; return [a.tagName, a.closest('#cl-feed > li') === document.querySelectorAll('#cl-feed > li')[60]]; })()"), ['A', true], 'focus on the first row shown');
  assert.equal(await p.ev("document.querySelectorAll('[data-cl-more=\"feed\"]').length"), 0, 'no more to show');
  // the releases' Show more: focus on the fifth card's tag
  await soon("document.querySelectorAll('#cl-releases .cl-rel').length === 4", 'four releases');
  // Show more adds its cards under the four: those four are kept as they are, not drawn again
  await p.ev("document.querySelectorAll('#cl-releases .cl-rel').forEach((c, i) => { c.__kept = i; })");
  await p.click('[data-cl-more="releases"]');
  await soon("document.querySelectorAll('#cl-releases .cl-rel').length === 7", 'all seven');
  assert.deepEqual(await p.ev("[...document.querySelectorAll('#cl-releases .cl-rel')].map((c) => c.__kept ?? null)"), [0, 1, 2, 3, null, null, null], 'the four kept, three added');
  assert.deepEqual(await p.ev("(() => { const a = document.activeElement; return [a.tagName, a.closest('.cl-rel') === document.querySelectorAll('#cl-releases .cl-rel')[4], a.classList.contains('tag')]; })()"), ['A', true, true], "focus on the first release shown, its tag");
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

// /api/data's headers as a test sets them: x-devteam-stale, and the server's clock (Date) window.__skew ms ahead
const HEADERS = `(() => {
  window.__hdr = {}; window.__skew = 0;
  const f0 = window.fetch;
  window.fetch = async (u, o) => {
    const r = await f0(u, o);
    if (!String(u && u.url ? u.url : u).startsWith('/api/data')) return r;
    const h = new Headers(r.headers);
    for (const [k, v] of Object.entries(window.__hdr)) h.set(k, v);
    if (window.__skew) h.set('date', new Date(Date.now() + window.__skew).toUTCString());
    return new Response(await r.text(), { status: r.status, statusText: r.statusText, headers: h });
  };
})()`;
const LIVE = "(() => { const el = document.getElementById('cl-live'); return el.hidden ? null : [document.getElementById('cl-live-t').textContent, document.getElementById('cl-live-age').textContent, el.classList.contains('behind')]; })()";

test("Live by the server's stale mark, not the data's age; the age beside it as plain words, by the server's clock", { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch } = changelogFixture();
  const { p, soon, go } = await openOn(t, patch);
  await go('#progress?pt=changelog');
  await p.ev(HEADERS);
  const is = (v) => `JSON.stringify(${LIVE}) === ${JSON.stringify(JSON.stringify(v))}`;
  await soon(`(${LIVE}) && (${LIVE})[0] === 'Live' && /^ · data from (just now|\\d+ seconds ago)$/.test((${LIVE})[1]) && !(${LIVE})[2]`, 'Live, fresh data, its age beside it');
  // data five minutes old that the server doesn't mark late (a slow project between builds): still Live, green
  await p.ev("window.__fx.generated_at = new Date(Date.now() - 5.5 * 60000).toISOString()");
  await soon(is(['Live', ' · data from 5 minutes ago', false]), 'Live, data from 5 minutes ago, not amber');
  assert.equal(await p.ev("getComputedStyle(document.getElementById('cl-live-t')).color === getComputedStyle(document.getElementById('cl-live')).color"), true);
  // the server marks it late: amber, and it says so
  await p.ev("window.__hdr['x-devteam-stale'] = 'true'");
  await soon(is(['Running late', ' · data from 5 minutes ago', true]), 'marked stale: Running late, amber');
  assert.match(await p.ev("document.getElementById('cl-live').title"), /taking longer than this project's builds take/);
  // young data the server marks late is still late
  await p.ev("window.__fx.generated_at = new Date(Date.now() - 20000).toISOString()");
  await soon(`(${LIVE})[0] === 'Running late' && (${LIVE})[2] === true && /seconds ago$/.test((${LIVE})[1])`, 'young but stale: Running late');
  // not marked: Live again
  await p.ev("delete window.__hdr['x-devteam-stale']");
  await soon(`(${LIVE})[0] === 'Live' && (${LIVE})[2] === false`, 'Live again');
  // the server's clock ten minutes ahead of this one, its data made 90 s ago by it: 1 minute, not just now
  await p.ev("window.__skew = 10 * 60000; window.__fx.generated_at = new Date(Date.now() + 10 * 60000 - 90000).toISOString()");
  await soon(is(['Live', ' · data from 1 minute ago', false]), "the age by the server's clock");
  // and behind it: data it made 90 s ago is 1 minute old, not 11
  await p.ev("window.__skew = -10 * 60000; window.__fx.generated_at = new Date(Date.now() - 10 * 60000 - 90000).toISOString()");
  await soon(is(['Live', ' · data from 1 minute ago', false]), "behind this clock too");
  await p.ev("window.__skew = 0; window.__fx.generated_at = new Date(Date.now() - 40000).toISOString()");
  await soon(`(${LIVE})[0] === 'Live' && /^ · data from \\d+ seconds ago$/.test((${LIVE})[1])`, 'data 40 seconds old drawn');
  // reads fail: amber, and it says the dashboard can't be reached, with the age of what is drawn
  await p.ev("(() => { const f = window.fetch; window.__realFetch = f; window.fetch = (u, o) => (String(u && u.url ? u.url : u).startsWith('/api/data') ? Promise.reject(new TypeError('Failed to fetch')) : f(u, o)); })()");
  await soon(`(${LIVE})[0] === "Can't reach the dashboard" && (${LIVE})[2] === true && /^ · data from \\d+ seconds ago$/.test((${LIVE})[1])`, "reads failing: Can't reach the dashboard");
  assert.match(await p.ev("document.getElementById('cl-live').title"), /failing/);
  await p.ev('window.fetch = window.__realFetch');
  await soon(`(${LIVE})[0] === 'Live' && (${LIVE})[2] === false`, 'reads work again: Live');
  // data with no time of making: no Live (nothing says it is), and no age
  await p.ev("window.__fx.generated_at = null");
  await soon(`(${LIVE}) === null`, 'no generated_at: no label');
  // and marked late with none: late, its age unknown
  await p.ev("window.__hdr['x-devteam-stale'] = 'true'");
  await soon(is(['Running late', ' · data age unknown', true]), 'late, age unknown');
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

test('empty states, a goal with maintenance on, and a release row tinted as it is drawn', { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch, ids } = changelogFixture();
  const { p, soon, go } = await openOn(t, patch);
  // a goal picked with Show maintenance on: no maintenance rows, and a note says why
  await go(`#progress?pt=changelog&maint=1&goal=${ids.goal1}`);
  await soon("!document.getElementById('cl-note').hidden", 'the note');
  assert.equal(await p.ev("document.getElementById('cl-note').textContent"), 'Maintenance is hidden while a goal is picked: a merge with no ticket belongs to no goal.');
  assert.equal(await p.ev("Math.abs(document.getElementById('cl-note').getBoundingClientRect().width - document.getElementById('cl-unreleased').clientWidth) <= 1"), true, 'the note and its rule as wide as the card, not a paragraph\'s measure');
  assert.equal(await p.ev("document.querySelectorAll('#cl-changelog [data-kind=chore], #cl-feed [data-kind=chore], .cl-rel .badge:not(.good)').length"), 0, 'no maintenance row');
  assert.doesNotMatch(await p.ev("document.getElementById('cl-un-n').textContent"), /maintenance/);
  // every merge released: Unreleased reads None (the dashboard's empty state)
  await go('#progress?pt=changelog');
  await p.ev("window.__fx.progress.tickets.forEach((t) => { if (t.merged_at) t.released_in = 'v0.1.0'; })");
  await soon("!document.getElementById('cl-empty').hidden && document.querySelectorAll('#cl-feed > li').length === 0", 'an empty Unreleased');
  assert.equal(await p.ev("document.getElementById('cl-empty').textContent"), 'None');
  assert.match(await p.ev("document.getElementById('cl-un-n').textContent"), /^0 tickets merged, not in a release yet$/);
  // a merge into a release a minute ago: its row is tinted as the card is drawn, not at the next tick
  await p.ev("window.__drawn = []; new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.querySelectorAll) for (const tr of n.querySelectorAll('tr[data-at]')) window.__drawn.push(tr.classList.contains('fresh')); }).observe(document.getElementById('cl-releases'), { childList: true, subtree: true })");
  await p.ev(`(() => { const t = window.__fx.progress.tickets.find((x) => x.id === ${JSON.stringify(ids.tBuilding)}); t.stage = 'merged'; t.merged_at = new Date(Date.now() - 60000).toISOString(); t.released_in = 'v0.1.0'; t.pr = 41; })()`);
  await soon("window.__drawn.length > 0", 'the release card drawn again');
  assert.equal(await p.ev("window.__drawn.filter(Boolean).length"), 1, 'the fresh row, tinted when drawn');
  // nothing merged at all: None still, and no release card
  await p.ev("window.__fx.progress.tickets.forEach((t) => { t.merged_at = null; t.released_in = null; }); window.__fx.progress.changelog.releases = []; window.__fx.progress.changelog.chores = []");
  await soon("document.querySelectorAll('#cl-releases .cl-rel').length === 0 && !document.getElementById('cl-empty').hidden", 'None, no release');
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

// Real titles, 30 to 200 characters, in Unreleased and in releases: each row's Merged sits inside its card, at a
// phone's width and a desk's. A long title shortens (an ellipsis, the whole of it in the link's title) on a desk and
// wraps on a phone; it never pushes Merged out of the card. CL_SHOTS=<dir> keeps a screenshot of each width.
const WORDS = 'Show each merge with how long ago it landed so the owner sees the work happen as it does in the feed and every release table without a reload'.split(' ');
const titleOf = (n) => { let s = ''; for (let i = 0; s.length < n; i++) s += `${s ? ' ' : ''}${WORDS[i % WORDS.length]}`; return s.slice(0, n); };
function longFixture(now = Date.now()) {
  const { patch, ids } = changelogFixture(now);
  const iso = (minAgo) => new Date(now - minAgo * 60000).toISOString();
  const lens = [30, 45, 60, 90, 120, 160, 200];
  const base = patch.progress.tickets.find((x) => x.id === ids.tReleased);
  for (const x of patch.progress.tickets) if (x.merged_at) x.title = titleOf(lens[x.id.length % lens.length]);
  for (let r = 2; r <= 4; r++) patch.progress.changelog.releases.push({ repo: 'home', tag: `v0.${r}.0`, at: iso((20 - r * 4) * 1440) });
  let n = 0;
  for (const rel of [null, 'v0.4.0', 'v0.3.0', 'v0.2.0', 'v0.1.0']) for (const len of lens) {
    n++;
    patch.progress.tickets.push({ ...base, id: `web-app-${String(n + 10).padStart(2, '0')}-long`, title: titleOf(len), merged_at: iso(n * 97), released_in: rel, pr: 500 + n, stage: rel ? 'released' : 'merged' });
  }
  return { patch, ids, longest: titleOf(200) };
}
// each row's Merged against its card: inside, and its words whole
const MERGED_IN = `(() => [...document.querySelectorAll('#cl-feed > li, .cl-rel tbody tr[data-row]')].map((row) => {
  const card = row.closest('.card').getBoundingClientRect(), t = row.querySelector('time.cl-age'), r = t.getBoundingClientRect();
  const cell = t.closest('td, li').getBoundingClientRect();
  const box = t.closest('.cell') || t;
  return { inside: r.width > 0 && r.left >= card.left - 0.5 && r.right <= card.right + 0.5 && r.right <= cell.right + 0.5, whole: box.scrollWidth <= box.clientWidth + 1, title: row.querySelector('.cl-title, .cl-branch').textContent.length };
}))()`;

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`long titles at ${width} px: every row's Merged sits inside its card, in Unreleased and each release`, { ...CHROME, timeout: 120000 }, async (t) => {
    const { patch, longest } = longFixture();
    const { p, soon, go } = await openOn(t, patch, { width, height });
    await go('#progress?pt=changelog');
    await soon("document.querySelectorAll('#cl-releases .cl-rel').length === 4 && document.querySelectorAll('#cl-feed > li').length >= 10", 'the feed and four releases');
    const rows = await p.ev(MERGED_IN);
    assert.ok(rows.length >= 38, `every row measured (${rows.length})`);
    assert.ok(rows.some((r) => r.title === 200), 'a 200-character title among them');
    assert.deepEqual(rows.filter((r) => !r.inside || !r.whole), [], "no row's Merged cut or out of its card");
    assert.equal(await p.ev('document.documentElement.scrollWidth - document.documentElement.clientWidth'), 0, 'no overflow');
    // the longest title: whole in its link's title; shortened on a desk, wrapped whole on a phone
    const L = await p.ev(`(() => { const a = [...document.querySelectorAll('.cl-rel a.cl-link')].find((x) => x.querySelector('.cl-title').textContent === ${JSON.stringify(longest)}); const c = a.closest('.cl-t'); return { title: a.title, cut: c.scrollWidth > c.clientWidth + 1, lines: Math.round(c.getBoundingClientRect().height / (parseFloat(getComputedStyle(c).lineHeight) || 18)) }; })()`);
    assert.ok(L.title.endsWith(longest), 'the whole title in the link\'s title');
    if (width > 560) assert.equal(L.cut, true, 'on a desk, shortened with an ellipsis');
    else assert.deepEqual([L.cut, L.lines > 1], [false, true], 'on a phone, wrapped whole');
    if (process.env.CL_SHOTS) {
      await p.ev("document.querySelector('#cl-releases').scrollIntoView()");
      const { data } = await p.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(process.env.CL_SHOTS, `changelog-long-${width}.png`), Buffer.from(data, 'base64'));
    }
    assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
  });
}

// The server's clock from its Date, stamped as the response starts: measured as the headers arrive, so a body that
// takes seconds to come in doesn't make the data look younger than it is.
test("the data's age by the server's clock, measured as the headers arrive, not after a slow body", { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch } = changelogFixture();
  patch.generated_at = new Date(Date.now() - 30000).toISOString();
  const { p, soon, go } = await openOn(t, patch);
  await go('#progress?pt=changelog');
  await soon("!document.getElementById('cl-live').hidden", 'the Live label');
  await p.ev(`(() => {
    const f0 = window.fetch;
    window.__bodies = 0;
    window.fetch = async (u, o) => {
      const r = await f0(u, o);
      if (!String(u && u.url ? u.url : u).startsWith('/api/data')) return r;
      const text = await r.text(), h = new Headers(r.headers);
      h.set('date', new Date().toUTCString());
      const body = new ReadableStream({ start(c) { setTimeout(() => { c.enqueue(new TextEncoder().encode(text)); c.close(); window.__bodies++; }, 6000); } });
      return new Response(body, { status: r.status, statusText: r.statusText, headers: h });
    };
  })()`);
  // after a read whose body took 6 s: the age shown is the data's true age (this page's clock is the server's), to
  // the Date header's second; measured after the body, it would be about 6 s young
  const AGE = "(() => { const m = /^ · data from (\\d+) seconds ago$/.exec(document.getElementById('cl-live-age').textContent); return m ? [Number(m[1]), Math.floor((Date.now() - Date.parse(DATA.generated_at)) / 1000)] : null; })()";
  await soon(`window.__bodies >= 1 && (() => { const a = ${AGE}; return a && a[1] - a[0] <= 2; })()`, "after a slow body, the data's true age");
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

// A row leaving Unreleased (released, or out of the goal) takes only itself out: the rows kept are not taken out and
// put back, so a link focused in one keeps the focus (WCAG 2.4.3), whether a ticket above it moves into a new release
// or a maintenance merge above it is released.
test('live: a row released above a focused link leaves the focus where it was', { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch, ids } = manyFixture();
  const { p, soon, go } = await openOn(t, patch);
  // (a) a ticket above moves into a new release; focus on the bottom row's PR link
  await go('#progress?pt=changelog');
  await soon("document.querySelectorAll('#cl-feed > li').length === 3", 'three tickets');
  await p.ev("(() => { const rows = document.querySelectorAll('#cl-feed > li'); rows.forEach((li, i) => { li.__kept = i; }); const a = rows[2].querySelector('a.cl-pr'); a.focus(); window.__f = a; })()");
  assert.equal(await p.ev('document.activeElement === window.__f'), true, 'focused');
  await p.ev(`(() => { const fx = window.__fx; fx.progress.changelog.releases.push({ repo: 'devteam-kit', tag: 'v0.9.0', at: new Date(Date.now() - 60000).toISOString() }); fx.progress.tickets.find((x) => x.id === ${JSON.stringify(ids.tMergedKit)}).released_in = 'v0.9.0'; })()`);
  await soon("document.querySelectorAll('#cl-feed > li').length === 2 && [...document.querySelectorAll('#cl-releases .cl-rel .tag')].some((x) => x.textContent === 'v0.9.0')", 'the ticket in its new release');
  assert.deepEqual(await p.ev("[...document.querySelectorAll('#cl-feed > li')].map((li) => li.__kept ?? null)"), [1, 2], 'the rows kept are the same elements');
  assert.equal(await p.ev('document.activeElement === window.__f && window.__f.isConnected'), true, 'the focus is still on that link');
  // (b) Show maintenance's feed: focus on row 40's PR link, then the merge on row 5 is released
  await go('#progress?pt=changelog&maint=1');
  await soon("document.querySelectorAll('#cl-feed > li').length === 60", 'sixty rows');
  await p.ev("(() => { const a = document.querySelectorAll('#cl-feed > li')[39].querySelector('a.cl-pr'); a.focus(); window.__f = a; })()");
  assert.equal(await p.ev("document.querySelectorAll('#cl-feed > li')[4].querySelector('.cl-branch').textContent"), 'chore-bulk-5');
  await p.ev("window.__fx.progress.changelog.chores.find((c) => c.id === 'chore-bulk-5').released_in = 'v0.7.0'");
  await soon("![...document.querySelectorAll('#cl-feed .cl-branch')].some((x) => x.textContent === 'chore-bulk-5')", 'the merge gone from the feed');
  assert.equal(await p.ev('document.activeElement === window.__f && window.__f.isConnected'), true, 'the focus is still on row 40\'s link');
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

// A merge that lands while the reader is scrolled below the feed's top pops in above what they read: the page scrolls
// by its height, so the rows on screen stay where they were. At the top, the page stays at the top (the merge shows).
test('live: a merge landing above the reader keeps the rows on screen where they were', { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch } = manyFixture();
  const { p, soon, go } = await openOn(t, patch, { width: 1440, height: 700 });
  await go('#progress?pt=changelog&maint=1');
  await soon("document.querySelectorAll('#cl-feed > li').length === 60", 'sixty rows');
  const land = (id, pr) => p.ev(`window.__fx.progress.changelog.chores.push({ id: '${id}', kind: 'chore', pr: ${pr}, repo: 'home', merged_at: new Date(Date.now() - 2000).toISOString(), released_in: null })`);
  // scrolled so row 31 is at the top
  await p.ev("(() => { const li = document.querySelectorAll('#cl-feed > li')[30]; window.__r = li; window.scrollTo(0, li.getBoundingClientRect().top + window.scrollY); })()");
  await soon('Math.abs(window.__r.getBoundingClientRect().top) <= 1', 'row 31 at the top');
  const before = await p.ev('window.__r.getBoundingClientRect().top');
  await land('chore-new-1', 900);
  await soon("document.querySelector('#cl-feed > li .cl-branch').textContent === 'chore-new-1'", 'the merge on top');
  assert.ok(Math.abs(await p.ev('window.__r.getBoundingClientRect().top') - before) <= 1, 'row 31 where it was');
  // at the page's top: it stays there, the new merge in view
  await p.ev('window.scrollTo(0, 0)');
  await soon('window.scrollY === 0', 'at the top');
  await land('chore-new-2', 901);
  await soon("document.querySelector('#cl-feed > li .cl-branch').textContent === 'chore-new-2'", 'the next merge on top');
  assert.equal(await p.ev('window.scrollY'), 0, 'still at the top');
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

// A feed row whose title, PR, kind or PR link changed is drawn again; a release with no maintenance says "0
// maintenance" in its head once Show maintenance is on.
test("live: a feed row that changed is drawn again; Show maintenance redraws a release head with none", { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch, ids } = changelogFixture();
  const { p, soon, go } = await openOn(t, patch);
  await go('#progress?pt=changelog&maint=1');
  const ROW = (sel) => `[...document.querySelectorAll('#cl-feed > li')].find((li) => li.dataset.key === ${JSON.stringify(sel)})`;
  const tk = ROW(`t:${ids.tMerged}`), ch = ROW('c:home:11:chore-secret-20261205');
  await soon(`!!${tk} && !!${ch}`, 'the ticket and the chore in the feed');
  const fx = (js) => p.ev(`(() => { const fx = window.__fx; const t = fx.progress.tickets.find((x) => x.id === ${JSON.stringify(ids.tMerged)}); const c = fx.progress.changelog.chores.find((x) => x.id === 'chore-secret-20261205'); ${js} })()`);
  await fx("t.title = 'Card capture, retitled'");
  await soon(`${tk}.querySelector('.cl-title').textContent === 'Card capture, retitled'`, 'the new title');
  await fx('t.pr = 99');
  await soon(`${tk}.querySelector('.cl-pr').textContent === '#99'`, 'the new PR');
  await fx("c.kind = 'chore'");
  await soon(`${ch}.querySelector('.badge').textContent === 'chore'`, 'the new kind');
  await fx("fx.progress.changelog.pr_base.home = 'https://github.com/o/moved'");
  await soon(`${tk}.querySelector('a.cl-pr').href === 'https://github.com/o/moved/pull/99'`, "the PR link to the repo's new place");
  // a release with only a ticket: no maintenance; off, its head doesn't count any, on, it says 0
  await go('#progress?pt=changelog');
  await p.ev(`(() => { const fx = window.__fx; fx.progress.changelog.releases.push({ repo: 'home', tag: 'v0.2.0', at: new Date(Date.now() - 86400000).toISOString() }); fx.progress.tickets.find((x) => x.id === ${JSON.stringify(ids.tMerged)}).released_in = 'v0.2.0'; })()`);
  const HEAD2 = "(() => { const c = [...document.querySelectorAll('#cl-releases .cl-rel')].find((x) => x.dataset.rel === 'home v0.2.0'); return c ? c.querySelector('.card-head .grow').textContent : null; })()";
  await soon(`/· 1 ticket$/.test(${HEAD2} || '')`, 'v0.2.0, one ticket');
  await p.click('.pagebar .extra [data-f="maint"]');
  await soon(`location.hash === '#progress/changelog?maint=1'`, 'maint=1');
  await soon(`/· 1 ticket · 0 maintenance$/.test(${HEAD2} || '')`, 'its head: 0 maintenance');
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

// manyFixture's like, short enough that a merge above changes the page's height: 16 more unreleased tickets, home and
// devteam-kit in turn; four releases newer than v0.1.0 (v0.2.0 to v0.5.0), three tickets and a chore each; 20
// unreleased chores. Off, Show maintenance shows 19 rows and five releases, four of them until Show more.
function anchorFixture(now = Date.now()) {
  const { patch, ids } = changelogFixture(now);
  const iso = (minAgo) => new Date(now - minAgo * 60000).toISOString();
  const base = patch.progress.tickets.find((x) => x.id === ids.tMerged);
  const tk = (id, repo, minAgo, pr, rel) => ({ ...base, id, title: `Anchor ${id}`, repo, merged_at: iso(minAgo), pr, stage: rel ? 'released' : 'merged', released_in: rel });
  for (let i = 1; i <= 16; i++) patch.progress.tickets.push(tk(`anc-${String(i).padStart(2, '0')}-row`, i % 2 ? 'home' : 'devteam-kit', 60 + i * 10, 300 + i, null));
  for (let v = 2; v <= 5; v++) {
    patch.progress.changelog.releases.push({ repo: 'home', tag: `v0.${v}.0`, at: iso((15 - v) * 1440) });
    for (let j = 1; j <= 3; j++) patch.progress.tickets.push(tk(`rel-${v}${j}-row`, 'home', (15 - v) * 1440 + 60 * j, 400 + v * 10 + j, `v0.${v}.0`));
    patch.progress.changelog.chores.push({ id: `chore-rel-${v}`, kind: 'chore', pr: 500 + v, repo: 'home', merged_at: iso((15 - v) * 1440 + 300), released_in: `v0.${v}.0` });
  }
  for (let i = 1; i <= 20; i++) patch.progress.changelog.chores.push({ id: `chore-bulk-${i}`, kind: 'chore', pr: 600 + i, repo: 'home', merged_at: iso(65 + i * 10), released_in: null });
  return { patch, ids };
}
// where a feed row (by its key) or a release card (by its tag) is on screen, found afresh each time
const ROW_TOP = (key) => `([...document.querySelectorAll('#cl-feed > li')].find((x) => x.dataset.key === ${JSON.stringify(key)})?.getBoundingClientRect().top ?? null)`;
const CARD_TOP = (rel) => `([...document.querySelectorAll('#cl-releases > .cl-rel')].find((x) => x.dataset.rel === ${JSON.stringify(rel)})?.getBoundingClientRect().top ?? null)`;
const scrollTo = (p, soon, top, at = 0) => p.ev(`window.scrollTo(0, ${top} + window.scrollY - ${at})`).then(() => soon(`Math.abs(${top} - ${at}) <= 1`, 'scrolled there'));
const near = async (p, top, before, what) => { const now = await p.ev(top); assert.ok(now !== null && Math.abs(now - before) <= 1, `${what}: ${before} → ${now}`); };

// The anchor is every row and card on screen, not one: the first still on the page after the draw, or the one drawn
// again in its place, keeps what is being read where it was (within 1 px).
test('live: the rows on screen stay put when the top one is drawn again, a release card is the top, or a linked repo releases the top row', { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch, ids } = anchorFixture();
  const { p, soon, go } = await openOn(t, patch, { width: 1440, height: 500 });
  await go('#progress?pt=changelog');
  await soon("document.querySelectorAll('#cl-feed > li').length === 19 && document.querySelectorAll('#cl-releases > .cl-rel').length === 4", '19 rows, four releases');
  const merge = (id, pr) => `(() => { const t = window.__fx.progress.tickets.find((x) => x.id === ${JSON.stringify(id)}); t.stage = 'merged'; t.merged_at = new Date(Date.now() - 3000).toISOString(); t.pr = ${pr}; })();`;
  const retitle = (id, title) => `window.__fx.progress.tickets.find((x) => x.id === ${JSON.stringify(id)}).title = ${JSON.stringify(title)};`;
  // Q1: the top row's title changes in the read where a merge lands above it (its top 10 px above the screen, so it is
  // the top one)
  const k1 = 't:anc-08-row';
  await scrollTo(p, soon, ROW_TOP(k1), -10);
  const before1 = await p.ev(ROW_TOP(k1));
  await p.ev(merge(ids.tBuilding, 40) + retitle('anc-08-row', 'Anchor, retitled'));
  await soon(`document.querySelectorAll('#cl-feed > li').length === 20 && [...document.querySelectorAll('#cl-feed .cl-title')].some((x) => x.textContent === 'Anchor, retitled')`, 'the merge and the new title');
  await near(p, ROW_TOP(k1), before1, 'Q1: the top row, drawn again, where it was');
  // Q2: a release card the top, every card on screen drawn again (a title in each), as a merge lands above
  await scrollTo(p, soon, CARD_TOP('home v0.4.0'), -20);
  assert.ok(await p.ev(`(() => { const t = document.querySelector('#cl-releases > .cl-more').getBoundingClientRect().top; return t > window.innerHeight; })()`), 'Show more releases is below the screen: only cards drawn again are on it');
  const before2 = await p.ev(CARD_TOP('home v0.4.0'));
  const all = [2, 3, 4, 5].flatMap((v) => [1, 2, 3].map((j) => retitle(`rel-${v}${j}-row`, `Released ${v}${j}, retitled`))).join('');
  await p.ev(merge(ids.tPrompt, 41) + all);
  await soon(`document.querySelectorAll('#cl-feed > li').length === 21 && [...document.querySelectorAll('.cl-rel .cl-title')].some((x) => x.textContent === 'Released 41, retitled')`, 'the merge and the cards drawn again');
  await near(p, CARD_TOP('home v0.4.0'), before2, 'Q2: the release card read, drawn again, where it was');
  // Q3: devteam-kit cuts a release while the top row is one of its tickets: its rows leave the feed, the home rows stay
  // (anc-10's top 10 px above the screen, so the home row above it is off it)
  await scrollTo(p, soon, ROW_TOP('t:anc-10-row'), -10);
  const before3 = await p.ev(ROW_TOP('t:anc-11-row'));
  assert.ok(before3 > 0 && before3 < 500, 'the home row under it on screen');
  await p.ev(`(() => { const fx = window.__fx; fx.progress.changelog.releases.push({ repo: 'devteam-kit', tag: 'v1.0.0', at: new Date(Date.now() - 60000).toISOString() }); fx.progress.tickets.filter((x) => x.repo === 'devteam-kit' && x.merged_at && !x.released_in).forEach((x) => { x.released_in = 'v1.0.0'; }); })()`);
  await soon(`![...document.querySelectorAll('#cl-feed > li')].some((x) => x.dataset.key === 't:anc-10-row') && [...document.querySelectorAll('#cl-releases > .cl-rel')].some((x) => x.dataset.rel === 'devteam-kit v1.0.0')`, 'the kit rows released');
  await near(p, ROW_TOP('t:anc-11-row'), before3, 'Q3: the home row on screen where it was');
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

// A release cut while the reader is on the last card shown would push that card out: it stays, one more card shown,
// where it was. A reader who hasn't reached it sees the count unchanged.
test('live: a new release keeps the last card shown when the reader has reached it', { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch } = anchorFixture();
  const { p, soon, go } = await openOn(t, patch, { width: 1440, height: 700 });
  await go('#progress?pt=changelog');
  await soon("document.querySelectorAll('#cl-releases > .cl-rel').length === 4", 'four releases');
  const RELS4 = "[...document.querySelectorAll('#cl-releases > .cl-rel')].map((x) => x.dataset.rel)";
  assert.deepEqual(await p.ev(RELS4), ['home v0.5.0', 'home v0.4.0', 'home v0.3.0', 'home v0.2.0']);
  await p.ev(`window.scrollTo(0, ${CARD_TOP('home v0.2.0')} + window.scrollY)`);
  await soon(`${CARD_TOP('home v0.2.0')} < window.innerHeight`, 'the last card on screen');
  const before = await p.ev(CARD_TOP('home v0.2.0'));
  const cut = (tag, id, ago) => p.ev(`(() => { const fx = window.__fx; fx.progress.changelog.releases.push({ repo: 'home', tag: '${tag}', at: new Date(Date.now() - ${ago}).toISOString() }); fx.progress.tickets.find((x) => x.id === '${id}').released_in = '${tag}'; })()`);
  await cut('v0.6.0', 'anc-01-row', 60000);
  await soon(`[...document.querySelectorAll('#cl-releases > .cl-rel')].some((x) => x.dataset.rel === 'home v0.6.0')`, 'the new release');
  assert.deepEqual(await p.ev(RELS4), ['home v0.6.0', 'home v0.5.0', 'home v0.4.0', 'home v0.3.0', 'home v0.2.0'], 'the card read stays, one more shown');
  await near(p, CARD_TOP('home v0.2.0'), before, 'and where it was');
  // at the top, the last card below the screen: the next release takes the last card out, five shown still
  await p.ev('window.scrollTo(0, 0)');
  await soon(`window.scrollY === 0 && ${CARD_TOP('home v0.2.0')} > window.innerHeight`, 'at the top, the last card below');
  await cut('v0.7.0', 'anc-03-row', 30000);
  await soon(`[...document.querySelectorAll('#cl-releases > .cl-rel')].some((x) => x.dataset.rel === 'home v0.7.0')`, 'the next release');
  assert.deepEqual(await p.ev(RELS4), ['home v0.7.0', 'home v0.6.0', 'home v0.5.0', 'home v0.4.0', 'home v0.3.0'], 'five shown, the oldest under Show more');
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

// Show maintenance pressed in the sticky bar mid-page: every card is drawn again and chores land above, yet the card
// read stays where it was. Another filter (the goal) puts the scroll back as before.
test('Show maintenance pressed mid-page keeps the card read where it was; the goal filter puts the scroll back as before', { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch } = anchorFixture();
  const { p, soon, go } = await openOn(t, patch, { width: 1440, height: 500 });
  await go('#progress?pt=changelog');
  await soon("document.querySelectorAll('#cl-releases > .cl-rel').length === 4", 'four releases');
  await scrollTo(p, soon, CARD_TOP('home v0.5.0'), -20);
  // pressed where it is in the sticky bar (p.click would scroll it into view first)
  const press = async () => { const { x, y } = await p.ev("(() => { const r = document.querySelector('.pagebar .extra [data-f=maint]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()"); await p.clickAt(x, y); };
  const before = await p.ev(CARD_TOP('home v0.5.0'));
  await press();
  await soon(`location.hash === '#progress/changelog?maint=1' && document.querySelectorAll('#cl-feed [data-kind=chore]').length === 21`, 'the chores in');
  await near(p, CARD_TOP('home v0.5.0'), before, 'on: the card read where it was');
  const before2 = await p.ev(CARD_TOP('home v0.5.0'));
  await press();
  await soon(`location.hash === '#progress/changelog' && document.querySelectorAll('#cl-feed [data-kind=chore]').length === 0`, 'the chores out');
  await near(p, CARD_TOP('home v0.5.0'), before2, 'off: the card read where it was');
  // the goal, with maintenance on (a goal hides it: the chores above go): the scroll put back where it was (or as far
  // as the shorter page goes), not anchored
  await press();
  await soon(`location.hash === '#progress/changelog?maint=1' && document.querySelectorAll('#cl-feed [data-kind=chore]').length === 21`, 'the chores in again');
  await p.ev('window.scrollTo(0, 600)');
  await soon('window.scrollY === 600', 'scrolled');
  // no data read drawn from here: one landing between the pick (the address) and its draw (hashchange) would draw the
  // goal first, as a read, holding the row read instead (about 1 pick in 60 here)
  // kit-1770: the app's reads call render by its import, not window's, so the read itself is held: one read runs at a
  // time, so once the next one is held the one before it has drawn
  await p.ev("(() => { const f = window.fetch; window.fetch = (u, o) => { if (!String(u && u.url ? u.url : u).startsWith('/api/data')) return f(u, o); window.__held = true; return new Promise(() => {}); }; })()");
  await soon('window.__held === true', 'the data reads held');
  const goal = await p.ev("[...document.querySelectorAll('.pagebar .extra [data-f=\"goal\"] option')].map((o) => o.value).find(Boolean)");
  await p.ev(`(() => { const s = document.querySelector('.pagebar .extra [data-f="goal"]'); s.value = ${JSON.stringify(goal)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await soon(`location.hash.includes('goal=')`, 'the goal picked');
  await soon('window.scrollY === Math.min(600, document.documentElement.scrollHeight - window.innerHeight)', 'the scroll as it was');
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

// The draw measures where the reader is before it writes anything above the rows: the count, the note above the feed
// (Show maintenance on a project with no release tags) and Unreleased's None (the first merge after a release, and
// that merge released again) all move the page, and the card read stays where it was (within 1 px).
test('the card read holds through what the head writes: the untagged note, and None going and coming back', { ...CHROME, timeout: 120000 }, async (t) => {
  const { patch, ids } = anchorFixture();
  patch.progress.changelog.untagged = ['home'];
  const { p, soon, go } = await openOn(t, patch, { width: 1440, height: 500 });
  await go('#progress?pt=changelog');
  await soon("document.querySelectorAll('#cl-releases > .cl-rel').length === 4", 'four releases');
  await scrollTo(p, soon, CARD_TOP('home v0.5.0'), -20);
  const press = async () => { const { x, y } = await p.ev("(() => { const r = document.querySelector('.pagebar .extra [data-f=maint]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()"); await p.clickAt(x, y); };
  // (a) Show maintenance on and off, the note above the feed coming and going
  const before = await p.ev(CARD_TOP('home v0.5.0'));
  await press();
  await soon(`location.hash === '#progress/changelog?maint=1' && !document.getElementById('cl-note').hidden`, 'the chores in, and the note');
  assert.match(await p.ev("document.getElementById('cl-note').textContent"), /^This project has no release tags/);
  await near(p, CARD_TOP('home v0.5.0'), before, 'on: the card read where it was, the note above');
  const before2 = await p.ev(CARD_TOP('home v0.5.0'));
  await press();
  await soon(`location.hash === '#progress/changelog' && document.getElementById('cl-note').hidden`, 'the chores and the note out');
  await near(p, CARD_TOP('home v0.5.0'), before2, 'off: the card read where it was');
  // (b) every merge released: Unreleased reads None; the reader on v0.4.0 as the first merge lands, then is released
  await p.ev("window.__fx.progress.tickets.forEach((t) => { if (t.merged_at && !t.released_in) t.released_in = 'v0.5.0'; })");
  await soon("!document.getElementById('cl-empty').hidden && document.querySelectorAll('#cl-feed > li').length === 0", 'None');
  await scrollTo(p, soon, CARD_TOP('home v0.4.0'), -20);
  const before3 = await p.ev(CARD_TOP('home v0.4.0'));
  await p.ev(`(() => { const t = window.__fx.progress.tickets.find((x) => x.id === ${JSON.stringify(ids.tBuilding)}); t.stage = 'merged'; t.merged_at = new Date(Date.now() - 3000).toISOString(); t.pr = 40; })()`);
  await soon("document.getElementById('cl-empty').hidden && document.querySelectorAll('#cl-feed > li').length === 1", 'the first merge, None gone');
  await near(p, CARD_TOP('home v0.4.0'), before3, 'the first merge after a release: the card read where it was');
  const before4 = await p.ev(CARD_TOP('home v0.4.0'));
  await p.ev(`window.__fx.progress.tickets.find((x) => x.id === ${JSON.stringify(ids.tBuilding)}).released_in = 'v0.5.0'`);
  await soon("!document.getElementById('cl-empty').hidden && document.querySelectorAll('#cl-feed > li').length === 0", 'None again');
  await near(p, CARD_TOP('home v0.4.0'), before4, 'that merge released, None back: the card read where it was');
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

// A release card taller than the screen: Show maintenance puts its maintenance rows between its tickets, and the row
// being read (the first whose top is on screen; the one above it, cut by the screen's top, is read) stays where it
// was, not only the card's top, far above the screen.
test('Show maintenance in a release card taller than the screen keeps the row read where it was', { ...CHROME, timeout: 120000 }, async (t) => {
  const now = Date.now();
  const { patch } = anchorFixture(now);
  const iso = (minAgo) => new Date(now - minAgo * 60000).toISOString();
  const base = patch.progress.tickets.find((x) => x.released_in === 'v0.5.0');
  patch.progress.changelog.releases.push({ repo: 'home', tag: 'v0.6.0', at: iso(1440) });
  for (let j = 1; j <= 60; j++) {
    patch.progress.tickets.push({ ...base, id: `big-${String(j).padStart(2, '0')}-row`, title: `Big ${j}`, merged_at: iso(2 * 1440 + j * 20), pr: 1000 + j, released_in: 'v0.6.0' });
    patch.progress.changelog.chores.push({ id: `chore-big-${j}`, kind: 'chore', pr: 2000 + j, repo: 'home', merged_at: iso(2 * 1440 + j * 20 + 10), released_in: 'v0.6.0' });
  }
  const { p, soon, go } = await openOn(t, patch, { width: 1440, height: 500 });
  await go('#progress?pt=changelog');
  const ROW = "(document.querySelector('.cl-rel[data-rel=\"home v0.6.0\"] tr[data-key=\"t:big-40-row\"]')?.getBoundingClientRect().top ?? null)";
  await soon(`${ROW} !== null`, 'the tall card');
  await scrollTo(p, soon, ROW, 3);
  assert.ok(await p.ev(`${CARD_TOP('home v0.6.0')} < -500`), "the card's top far above the screen");
  const press = async () => { const { x, y } = await p.ev("(() => { const r = document.querySelector('.pagebar .extra [data-f=maint]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()"); await p.clickAt(x, y); };
  const before = await p.ev(ROW);
  await press();
  await soon("document.querySelectorAll('.cl-rel[data-rel=\"home v0.6.0\"] tbody tr').length === 120", "the card's maintenance rows in");
  await near(p, ROW, before, 'on: the row read where it was');
  const before2 = await p.ev(ROW);
  await press();
  await soon("document.querySelectorAll('.cl-rel[data-rel=\"home v0.6.0\"] tbody tr').length === 60", "the card's maintenance rows out");
  await near(p, ROW, before2, 'off: the row read where it was');
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

// The data lists maintenance merges for its last releases only; an older release a ticket is in comes marked maint:
// false (with when it was tagged), and one it doesn't list at all has no time. With Show maintenance on, neither card
// says "0 maintenance": each says its maintenance isn't listed.
test('Show maintenance: an older release says its maintenance is not listed, not "0 maintenance"', { ...CHROME, timeout: 120000 }, async (t) => {
  const now = Date.now();
  const { patch, ids } = changelogFixture(now);
  const base = patch.progress.tickets.find((x) => x.id === ids.tReleased);
  patch.progress.changelog.releases.push({ repo: 'home', tag: 'v0.0.5', at: new Date(now - 40 * 86400000).toISOString(), maint: false });
  patch.progress.tickets.push({ ...base, id: 'old-01-row', title: 'Old one', merged_at: new Date(now - 41 * 86400000).toISOString(), pr: 3, released_in: 'v0.0.5' });
  patch.progress.tickets.push({ ...base, id: 'old-02-row', title: 'Older one', merged_at: new Date(now - 60 * 86400000).toISOString(), pr: 2, released_in: 'v0.0.1' });
  const { p, soon, go } = await openOn(t, patch);
  const HEADS = "[...document.querySelectorAll('#cl-releases .cl-rel .card-head .grow')].map((g) => g.textContent)";
  await go('#progress?pt=changelog');
  await soon(`${HEADS}.length === 3`, 'three releases');
  assert.deepEqual(await p.ev(HEADS), ['v0.1.0 · released 15 days ago · 1 ticket', 'v0.0.5 · released 40 days ago · 1 ticket', 'v0.0.1 · 1 ticket'], 'off: no maintenance said; the older release with when it was tagged');
  await go('#progress?pt=changelog&maint=1');
  await soon(`/maintenance/.test(${HEADS}[0] || '')`, 'Show maintenance on');
  assert.deepEqual(await p.ev(HEADS), [
    'v0.1.0 · released 15 days ago · 1 ticket · 1 maintenance',
    'v0.0.5 · released 40 days ago · 1 ticket · maintenance not listed for older releases',
    'v0.0.1 · 1 ticket · maintenance not listed for older releases',
  ]);
  assert.deepEqual(await p.ev(RELS), [['v0.1.0', ['chore-devteam-sync-v0.9.0', 'pay-01']], ['v0.0.5', ['old-01']], ['v0.0.1', ['old-02']]]);
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});

// Markup in every field the tab draws (a ticket's title, a squash's title, a chore's kind and branch, a repo, a tag,
// an untagged repo) shows as text: nothing it holds becomes an element, in text or in an attribute, in the feed or a
// release card.
test('markup in every changelog field shows as text, in the feed and the release cards', { ...CHROME, timeout: 120000 }, async (t) => {
  const now = Date.now();
  const { patch, ids } = changelogFixture(now);
  const X = `"'><b class="xss">X</b><img class="xss" src="x" onerror="window.__xss=1">`;
  const iso = (minAgo) => new Date(now - minAgo * 60000).toISOString();
  const R = `repo${X}`, R2 = `linked${X}`;
  const cl = patch.progress.changelog;
  const tk = (id) => patch.progress.tickets.find((x) => x.id === id);
  tk(ids.tMerged).title = `Feed ${X}`;
  tk(ids.tReleased).title = `Card ${X}`;
  const base = tk(ids.tReleased);
  // a repo with markup in its name, no GitHub link (its tag and PR are plain text with a title), and a ticket in its
  // release whose tag holds markup; a release of home's with markup in its tag (a link)
  patch.progress.tickets.push({ ...base, id: 'odd-01-row', title: `Odd ${X}`, repo: R, merged_at: iso(3000), pr: 70, released_in: `v1${X}` });
  patch.progress.tickets.push({ ...base, id: 'odd-02-row', title: `Odder ${X}`, repo: 'home', merged_at: iso(2000), pr: 71, released_in: `v2${X}` });
  cl.releases.push({ repo: R, tag: `v1${X}`, at: iso(2900) }, { repo: 'home', tag: `v2${X}`, at: iso(1900) });
  cl.chores.push(
    { id: `branch${X}`, kind: `kind${X}`, pr: 72, repo: 'home', merged_at: iso(100), released_in: null },
    { id: `Squash ${X}`, kind: 'other', squash: true, pr: 73, repo: 'home', merged_at: iso(110), released_in: null },
    { id: `Squashed ${X}`, kind: `skind${X}`, squash: true, pr: 74, repo: 'home', merged_at: iso(1950), released_in: `v2${X}` },
    { id: `obranch${X}`, kind: `okind${X}`, pr: 75, repo: R, merged_at: iso(120), released_in: null },
    // a repo with markup in its name and a GitHub link: its PR link's title names it
    { id: 'plain-branch', kind: 'chore', pr: 76, repo: R2, merged_at: iso(130), released_in: null },
  );
  cl.pr_base[R2] = 'https://github.com/o/odd';
  cl.untagged = [R];
  const { p, soon, go } = await openOn(t, patch);
  await go('#progress?pt=changelog&maint=1');
  await soon("document.querySelectorAll('#cl-feed [data-kind=chore]').length === 5 && document.querySelectorAll('#cl-releases .cl-rel').length === 3", 'the feed and the releases');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await p.ev("document.querySelectorAll('#progress .xss, #progress img[src=\"x\"]').length"), 0, 'no element from any field');
  assert.equal(await p.ev('window.__xss'), undefined, 'nothing ran');
  const txt = (sel) => p.ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent)`);
  const attr = (sel, a) => p.ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.getAttribute(${JSON.stringify(a)}))`);
  // each field's text, as the data has it
  assert.ok((await txt('#cl-feed .cl-title')).includes(`Feed ${X}`), "a ticket's title in the feed");
  assert.ok((await txt('.cl-rel .cl-title')).includes(`Card ${X}`), "a ticket's title in a card");
  assert.ok((await attr('#cl-feed a.cl-link', 'title')).includes(`${ids.tMerged}: Feed ${X}`), "and in its link's title");
  assert.deepEqual((await txt('#cl-feed [data-kind=chore] .badge')).sort(), ['chore', 'other', `kind${X}`, `okind${X}`, 'secret posting'].sort(), "each chore's kind");
  assert.ok((await txt('#cl-feed code.cl-branch')).includes(`branch${X}`), "a merge's branch");
  assert.ok((await attr('#cl-feed code.cl-branch', 'title')).includes(`branch${X}`), "and its title");
  assert.ok((await txt('#cl-feed span.cl-branch')).includes(`Squash ${X}`), "a squash's title in the feed");
  assert.ok((await txt('.cl-rel span.cl-branch')).includes(`Squashed ${X}`), "a squash's title in a card");
  assert.ok((await txt('.cl-rel .badge')).includes(`skind${X}`), "a kind in a card");
  assert.ok((await attr('#cl-feed a.cl-pr', 'aria-label')).includes(`PR #72, kind${X}, branch${X}`), "a chore's PR link's name");
  assert.ok((await attr('#cl-feed span.cl-pr', 'title')).includes(R), "a PR off GitHub: its repo in its title");
  assert.ok((await attr('#cl-feed a.cl-pr', 'title')).includes(`${R2} #76`), "a PR link: its repo and number in its title");
  assert.deepEqual((await txt('.cl-rel .card-head .tag')).sort(), ['v0.1.0', `v1${X}`, `v2${X}`].sort(), 'each tag, linked and not');
  assert.ok((await attr('.cl-rel .card-head a.tag', 'title')).includes(`v2${X} in home on GitHub`), "a tag's link's title");
  assert.ok((await txt('.cl-rel .card-head .grow')).some((s) => s.includes(` · ${R} · released`)), "a repo's name in its release's head");
  assert.ok((await p.ev("document.getElementById('cl-note').textContent")).includes(`${R} has no release tags`), 'an untagged repo in the note');
  assert.deepEqual(await p.ev('window.__errors'), [], 'no error');
});
