// kit-272, done-when 1: on Overview, Board, Awareness and Settings (and C2b, the seed's positive control), every id
// shown (each Copy ID, each peek a card, link or table row opens and its ID row, each Inbox card) has a Copy link,
// and each link, opened in a fresh browser context whose localStorage holds another goal and an open Threads panel, shows the hub on alpha at the copied head with that id. The walk is
// test/lib/permalinks-e2e-fixture.mjs's idsFile; the 14 pages are split over five files by measured cost.
// Ports: +0 the hub (started by alpha's dashboard), +1 alpha's dashboard, +2 beta's (test/lib/permalinks-e2e-fixture.mjs).
import { test, before, after } from 'node:test';
import { canDrive } from './lib/chrome.mjs';
import { idsFile } from './lib/permalinks-e2e-fixture.mjs';

idsFile({ test, before, after, skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, ['overview', 'board', 'awareness', 'settings'], { control: true });
