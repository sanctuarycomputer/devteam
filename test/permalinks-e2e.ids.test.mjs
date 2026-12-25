// kit-272, done-when 1: on Overview, Board, Awareness and Settings (and C2b, the seed's positive control), every id
// shown (each Copy ID, each peek a card, link or table row opens and its ID row, each Inbox card) has a Copy link,
// and each link, opened in a fresh browser context whose localStorage holds another goal and an open Threads panel, shows the hub on alpha at the copied head with that id. The walk is
// test/lib/permalinks-e2e-fixture.mjs's idsFile; the 14 pages are split over five files by measured cost.
// Ports: +0 the hub (started by alpha's dashboard), +1 alpha's dashboard, +2 beta's (test/lib/permalinks-e2e-fixture.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canDrive } from './lib/chrome.mjs';
import { IDS_SPLIT, idsFile } from './lib/permalinks-e2e-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

// the five files' pages are the dashboard's own, each once: a page added to the dashboard, or dropped from a file, fails
test('the five ids files walk every page of index.html\'s SHELL_ROUTES_PAGES, each once', () => {
  const html = cliRead(fs.readFileSync, fs, new URL('../apps/dashboard/src/lib/shell-routes.ts', import.meta.url), 'utf8'); // kit-1773: in the tree the table is the app's
  const m = html.match(/const SHELL_ROUTES_PAGES: string\[\] = (\[[^\]]*\]);/);
  assert.ok(m, 'SHELL_ROUTES_PAGES in index.html');
  const shell = JSON.parse(m[1].replace(/'/g, '"'));
  const walked = Object.values(IDS_SPLIT).flat();
  assert.deepEqual(walked.filter((p, i) => walked.indexOf(p) !== i), [], 'a page in two files');
  assert.deepEqual([...walked].sort(), [...shell].sort(), 'the pages walked are the dashboard\'s pages');
  // each file walks its own list (its idsFile call names its key)
  for (const f of Object.keys(IDS_SPLIT)) {
    const src = cliRead(fs.readFileSync, fs, new URL(`./permalinks-e2e.${f}.test.mjs`, import.meta.url), 'utf8');
    assert.match(src, new RegExp(`\\bidsFile\\([^;]*\\}, '${f}'[,)]`), `test/permalinks-e2e.${f}.test.mjs walks ${f}`);
  }
});

idsFile({ test, before, after, skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, 'ids', { control: true });
