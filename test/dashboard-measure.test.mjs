// The dashboard's pages under the measure check (dashboard-shell@1, test/contracts/shell.md §9):
// each page in PAGES must measure clean at 1440x900, 720x800 and 390x844. The list is added to only
// by the index.html tickets, each with its own pages, peeks and threads; until the first adds one, a
// smoke run proves the plumbing on today's Overview without judging it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as lib from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { cliRead } from './lib/cli-source.mjs';
import { PAGES, READY, SIZES, goalArgs, idOf, measureAt } from './lib/measure.mjs';

// A page that is only kit-87's frame until its own ticket converts it: its hash, with the view a
// selector no element has (see PAGES). A page ticket replaces its entries here with its own.
const frameOnly = (ids) => ids.map((id) => ({ hash: `#${id}`, ready: READY, opts: { view: '#no-such-view' } }));
// kit-95: every page the dashboard has (a data-page section) is on the list, but Self Improvement (the Loop),
// whose entries are kit-96's; a page added without an entry fails here, with no browser needed
test('the dashboard measure: every page but the Loop is listed', () => {
  // kit-987: in the tree the page is the dashboard app (kit-package-apps), whose pages are its registry's, PAGES in
  // src/lib/shell-page.ts (each a data-page section, drawn in the nav)
  const src = cliRead(fs.readFileSync, fs, new URL('../apps/dashboard/src/lib/shell-page.ts', import.meta.url), 'utf8');
  const at = src.indexOf('export const PAGES'), list = at < 0 ? '' : src.slice(at, src.indexOf('\n];', at));
  const pages = [...new Set([...list.matchAll(/\{ id: '([a-z-]+)'/g)].map((m) => m[1]))].filter((id) => id !== 'loop');
  assert.ok(pages.length >= 12, `the page sections are found: ${pages.join(' ')}`);
  const listed = (id) => PAGES.some((pg) => pg.hash === `#${id}` || pg.hash.startsWith(`#${id}?`));
  assert.deepEqual(pages.filter((id) => !listed(id)), []);
});

test('the dashboard measure: every listed page at three sizes (part 1 of 2: the first half of PAGES)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-dash-measure-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(lib.PORTS + 2), DEVTEAM_PORT_BASE: String(lib.PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'DEVTEAM_HOME', 'TMUX', 'TMUX_PANE']) delete env[k];
  const root = lib.bareProject(base, 'measure');
  // kit-90: one goal, so Goals' Active tab has a goal's card beside Upkeep's and its peek has a goal to open
  const o = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), 'observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from'], { cwd: root, env: { ...env, DEVTEAM_ROLE: 'supervisor' }, encoding: 'utf8' });
  assert.equal(o.status, 0, o.stderr);
  const g = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...goalArgs('Self-serve billing', 1, idOf(o.stdout))], { cwd: root, env: { ...env, DEVTEAM_ROLE: 'supervisor' }, encoding: 'utf8' });
  assert.equal(g.status, 0, g.stderr);
  const goalId = idOf(g.stdout);
  const { dash, port } = await lib.dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  const url = (hash) => `http://127.0.0.1:${port}/${hash}`;
  if (!PAGES.length) {
    // the plumbing, on today's Overview, which isn't on the shell yet: a result for each size, not a judgement
    const res = await measureAt(p, url('#overview'), { ready: "!document.querySelector('main.waiting')" });
    assert.deepEqual(Object.keys(res), SIZES.map(([w, h]) => `${w}x${h}`));
    for (const r of Object.values(res)) assert.ok(Array.isArray(r));
    return;
  }
  for (const pg of PAGES.slice(0, PAGES.length / 2)) {
    if (!pg.init) {
      const at = url(pg.hash.replace('<seeded>', encodeURIComponent(goalId))), o = { ready: pg.ready ?? 'true', ...(pg.opts || {}) };
      const res = pg.narrow ? { ...(await measureAt(p, at, { ...o, sizes: SIZES.slice(0, 1) })), ...(await measureAt(p, at, { ...o, ...pg.narrow, sizes: SIZES.slice(1) })) } : await measureAt(p, at, o);
      assert.deepEqual(Object.keys(res), SIZES.map(([w, h]) => `${w}x${h}`));
      for (const [size, fails] of Object.entries(res)) assert.deepEqual(fails, [], `${pg.hash} at ${size}`);
      continue;
    }
    // with an init script: one new document (from about:blank; the dashboard serves only / and
    // /index.html, so no query is added to force one), measured at the three sizes as a listed page
    // is. Not a fresh document per size: on a fresh load at 720x800 every shell page fails page-top
    // (kit-87's nav row sits between the bar and the page below 900px; o-20261116-110914358). In one
    // document the narrow sizes are reached scrolled down, and measure.mjs skips page-top there, as
    // it does for Settings. The script is removed after.
    const { identifier } = await p.send('Page.addScriptToEvaluateOnNewDocument', { source: pg.init });
    try {
      await p.send('Page.navigate', { url: 'about:blank' });
      for (let i = 0; i < 200 && (await p.ev('location.href').catch(() => '')) !== 'about:blank'; i++) await new Promise((r) => setTimeout(r, 50));
      const o = { ready: pg.ready ?? 'true', ...(pg.opts || {}) };
      const res = pg.narrow ? { ...(await measureAt(p, url(pg.hash), { ...o, sizes: SIZES.slice(0, 1) })), ...(await measureAt(p, url(pg.hash), { ...o, ...pg.narrow, sizes: SIZES.slice(1) })) } : await measureAt(p, url(pg.hash), o);
      assert.deepEqual(Object.keys(res), SIZES.map(([w, h]) => `${w}x${h}`));
      for (const [at, fails] of Object.entries(res)) assert.deepEqual(fails, [], `${pg.hash} at ${at}`);
    } finally {
      await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    }
  }
});
