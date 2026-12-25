import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as lib from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { SIZES, goalArgs, idOf, measureAt } from './lib/measure.mjs';

const THREADS_OPTS = { view: '#no-such-view', inbox: '#no-such-inbox' };
// The page under the panel sliding. The three sizes are one document, so a resize from 1440 slides .main's
// margin-right (the panel's room) from 380px to 0, and a box read mid-slide is narrower than its page lays it
// out (kit-1720: Overview's "Goal added" rows at 720x800). Reading marginRight first makes the browser start a
// slide the resize owes, so getAnimations() sees it.
const PAGE_SLIDING = "(getComputedStyle(document.querySelector('.main')).marginRight, document.getAnimations().some((a) => a.transitionProperty === 'margin-right'))";
// The panel open and still, and the page under it still.
const PANEL_AT_REST = `document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none' && !${PAGE_SLIDING}`;
// measureAt, saying so when what kept the page from being ready in measureAt's 15 s is a slide that never ended.
const measureAtRest = async (p, url, o) => {
  try {
    return await measureAt(p, url, o);
  } catch (e) {
    if (await p.ev(PAGE_SLIDING).catch(() => false)) throw new Error(`.main's margin-right slide never ended, so nothing was measured: ${e.message}`);
    throw e;
  }
};
const THREADS_PAGES = (A, G) => [
  { hash: '#overview?th=open', ready: `${PANEL_AT_REST} && !!document.querySelector('#tl-list .th-row')` },
  { hash: `#overview?th=open&t=${A}`, ready: `${PANEL_AT_REST} && !!document.querySelector('#th-card-slot > #tl-card.in-panel') && !document.getElementById('tl-card').hidden` },
  { hash: `#goals?t=${G}`, ready: `!document.getElementById('tl-card').hidden && document.getElementById('tl-card').parentElement.id === 'tl' && !document.body.classList.contains('threads-open')` },
].map((pg) => ({ ...pg, opts: THREADS_OPTS }));

test('the dashboard measure: the Threads panel and a card at three sizes', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 600000 }, async (t) => {
  const F = lib.threadsFixture('measure-threads');
  const later = cleanup(t);
  later(() => F.done());
  F.sup(goalArgs('Self-serve billing', 2, F.goal));
  const A = idOf(F.owner(['thread', 'new', 'Where do we start?']));
  F.sup(['thread', 'reply', A, 'Here, I think.']);
  F.owner(['thread', 'new', 'Is the build green?']);
  const G = idOf(F.owner(['thread', 'new', 'About this goal', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${F.goal}` })]));
  F.sup(['thread', 'reply', G, 'On it.']);
  const { dash, port } = await lib.dashboardOnFreePort(F.old, F.env({}));
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.removeItem('devteam.threads.open'); } catch {}" });
  const url = (hash) => `http://127.0.0.1:${port}/${hash}`;
  const failed = {};
  for (const pg of THREADS_PAGES(A, G)) {
    await p.send('Page.navigate', { url: 'about:blank' });
    for (let i = 0; i < 200 && (await p.ev('location.href').catch(() => '')) !== 'about:blank'; i++) await new Promise((r) => setTimeout(r, 50));
    const res = await measureAtRest(p, url(pg.hash), { ready: pg.ready, ...pg.opts });
    for (const [at, fails] of Object.entries(res)) if (fails.length) failed[`${pg.hash} at ${at}`] = fails;
  }
  assert.deepEqual(failed, {});
});

// kit-100: the Inbox in the panel (spec AC6), on a fourth project seeded with test/lib/kit.mjs's
// inboxFixture (as dashboard-inbox-panel.test.mjs seeds it), so the pages above keep their own data, plus
// one question whose choice's detail is a 120-character unbroken link (a long string at 390 wide, Review
// Focus 5). Over Settings, which is on the shell, so page-top and header-pad judge the page under the
// panel; the Inbox button hides while the panel is open, so inbox matches nothing. #th-body scrolls, and
// measure.mjs skips what a scrolling container holds, so ready fixes #th-body's width at its own (the
// scrollbar's loss included) and makes it overflow visible: the Inbox's boxes are then judged at their real
// width (prose, overflow, head-h, head-end; tab-motion the panel's tab bar). The width is reset before it is
// read, since the three sizes are one document. The feed is judged under each filter, in both colour schemes, and with the long link's card and an answered card open. The
// page under the panel is measured at rest (PANEL_AT_REST).
// page-top runs at 1440x900 only. At 720x800 and 390x844 every shell page starts 104px below the bar on a
// load at scrollY 0 (kit-87's nav row sits between the bar and the page at 900px and below:
// o-20261116-110914358), and #settings?th=inbox names no element, so nothing scrolls it past the check as
// #settings's own fragment does for the Settings entry above. There the view is a selector no element has,
// as for the other entries facing that gap; every other check runs at all three sizes.
const LONG_LINK = `https://example.com/${'a'.repeat(100)}`;
// One pass's ready: the panel at rest, this pass's filter (TH.th and its pressed button, since a hash change
// does not reload the page and the last pass's rows must not be taken for this one) and the feed's rows. A
// card pass also presses the row `press` names, with that element's .click() in the ready expression (this is
// a measure, not a press test), until the card its row opens is shown (the pane then holds Back, not the filter's buttons).
const INBOX_READY = (filter, press = null) => `(() => {
  if (!(${PANEL_AT_REST}) || document.getElementById('th-inbox').hidden) return false;
  const shown = FEED.open && document.getElementById(FEED.open);
  const cardOpen = ${press ? 'shown && !shown.hidden' : 'false'};
  if (TH.th !== ${JSON.stringify(filter)}) return false;
  if (!cardOpen && (document.querySelector('#th-pane .seg [data-thf="${filter}"]')?.getAttribute('aria-pressed') !== 'true' || !document.querySelector('#tl-list .th-row'))) return false;
  if (!document.getElementById('th-inbox').textContent.includes(${JSON.stringify(LONG_LINK)})) return false;
  ${press ? `if (!cardOpen) { const row = document.querySelector(${JSON.stringify(press)}); if (row) row.click(); return false; }` : ''}
  const b = document.getElementById('th-body');
  b.style.width = ''; b.style.overflowY = '';
  b.style.width = getComputedStyle(b).width; b.style.overflowY = 'visible';
  return true;
})()`;

test('the dashboard measure: the Inbox in the panel at three sizes', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-dash-measure-inbox-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(lib.PORTS + 2), DEVTEAM_PORT_BASE: String(lib.PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'DEVTEAM_HOME', 'TMUX', 'TMUX_PANE']) delete env[k];
  const root = lib.bareProject(base, 'measure-inbox');
  lib.inboxFixture(root, env);
  const choices = [{ label: 'Keep the link', detail: LONG_LINK }, { label: 'Drop it' }];
  const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), 'ask', '--question', 'Keep the long link?', '--choices', JSON.stringify(choices), '--stake', '1', '--urgency', '1'], { cwd: root, env: { ...env, DEVTEAM_ROLE: 'supervisor' }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const { dash, port } = await lib.dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.removeItem('devteam.threads.open'); } catch {}" });
  await p.send('Page.navigate', { url: 'about:blank' });
  for (let i = 0; i < 200 && (await p.ev('location.href').catch(() => '')) !== 'about:blank'; i++) await new Promise((r) => setTimeout(r, 50));
  const qid = (r.stdout.match(/q-[\w-]+/) || [])[0];
  assert.ok(qid, r.stdout);
  const passes = [
    ...['inbox', 'questions', 'threads', 'resolved'].map((f) => ({ name: f, filter: f, ready: INBOX_READY(f) })),
    { name: 'the long link card', filter: 'questions', ready: INBOX_READY('questions', `#tl-list [data-feed="q:${qid}"]`) },
    { name: 'an answered card', filter: 'resolved', ready: INBOX_READY('resolved', '#tl-list [data-feed^="answered:"]') },
  ];
  const failed = {};
  for (const scheme of ['light', 'dark']) {
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
    for (const pass of passes) {
      const url = `http://127.0.0.1:${port}/#settings?th=${pass.filter}`;
      const res = {
        ...(await measureAtRest(p, url, { sizes: SIZES.slice(0, 1), ready: pass.ready, inbox: '#no-such-button' })),
        ...(await measureAtRest(p, url, { sizes: SIZES.slice(1), ready: pass.ready, inbox: '#no-such-button', view: '#no-such-view' })),
      };
      assert.deepEqual(Object.keys(res), SIZES.map(([w, h]) => `${w}x${h}`));
      for (const [at, fails] of Object.entries(res)) if (fails.length) failed[`${scheme}: #settings?th=${pass.filter} (${pass.name}) at ${at}`] = fails;
    }
  }
  await p.send('Emulation.setEmulatedMedia', { features: [] });
  assert.deepEqual(failed, {});
});
