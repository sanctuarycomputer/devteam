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
      { id: 'chore-secret-20261205', kind: 'secret', pr: 11, repo: 'home', merged_at: iso(4 * 1440), released_in: null },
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
  await soon(`location.hash === '#progress?pt=changelog'`, 'pt=changelog in the address');
  await soon(`JSON.stringify(${SHOWN}) === '["changelog"]'`, 'the Changelog panel');
  assert.deepEqual(await p.ev(TABS), [['overview', 'false'], ['changelog', 'true']]);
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
  // Back: the Overview again; Forward: the Changelog
  await p.ev('history.back()');
  await soon(`location.hash === '#progress' && JSON.stringify(${SHOWN}) === '["overview"]'`, 'Back to the Overview');
  await p.ev('history.forward()');
  await soon(`location.hash === '#progress?pt=changelog' && JSON.stringify(${SHOWN}) === '["changelog"]'`, 'Forward to the Changelog');
  // a link opens the Changelog; arrows move along the bar
  await go('#progress?pt=changelog');
  assert.deepEqual(await p.ev(SHOWN), ['changelog'], 'a pasted link opens the Changelog tab');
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
  await soon(`location.hash === '#progress?pt=changelog&maint=1'`, 'maint=1 in the address');
  await soon("document.querySelector('.pagebar .extra [data-f=\"maint\"]').getAttribute('aria-pressed') === 'true'", 'the toggle pressed');
  await soon(`document.querySelectorAll('#cl-feed [data-kind=chore]').length === 1`, 'the unreleased chore in the feed');
  assert.deepEqual(await p.ev("[...document.querySelectorAll('#cl-feed [data-kind=chore]')].map((li) => [li.querySelector('.badge').textContent, li.querySelector('.cl-branch').textContent, li.querySelector('.cl-pr').textContent])"), [['secret', 'chore-secret-20261205', '#11']]);
  assert.match(await p.ev("document.getElementById('cl-un-n').textContent"), /^3 tickets merged, not in a release yet · 1 maintenance$/);
  assert.deepEqual((await p.ev(RELS))[0][1].slice(0, 1), ['chore-devteam-sync-v0.9.0'], 'the kit update in its release, newest first');
  assert.equal(await p.ev("document.querySelector('.cl-rel [data-kind], .cl-rel .badge:not(.good)').textContent"), 'kit update');
  // the Overview tab keeps maint in the address but shows no toggle
  await p.click('#pg-tabs [data-tab="overview"]');
  await soon(`JSON.stringify(${HEAD}) === JSON.stringify({ page: 'progress', q: { maint: '1' } })`, 'the Overview, maint kept');
  assert.equal(await p.ev("document.querySelectorAll('.pagebar .extra [data-f=\"maint\"]').length"), 0);
  // pressed again: off, and out of the address
  await go('#progress?pt=changelog&maint=1');
  await p.click('.pagebar .extra [data-f="maint"]');
  await soon(`location.hash === '#progress?pt=changelog' && document.querySelectorAll('#cl-feed [data-kind=chore]').length === 0`, 'off again');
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
  assert.equal(await p.ev('location.hash'), '#progress?pt=changelog', 'no navigation');
  assert.match(await p.ev("document.getElementById('cl-un-n').textContent"), /^4 tickets merged/);
  // the age ticks on the client, each second
  await soon("/^merged \\d+ seconds ago$/.test(document.querySelector('#cl-feed > li time').textContent)", 'the age ticked past just now');
  const a1 = await p.ev("document.querySelector('#cl-feed > li time').textContent");
  await soon(`document.querySelector('#cl-feed > li time').textContent !== ${JSON.stringify(a1)}`, 'and on, a second later');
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
