// main's viewer reloads by itself on a new fingerprint and keeps the owner's place (kit-750, kit-753).
// Split from artifact-live-reload.test.mjs by kit-757 for CI's per-file watchdog. Headless Chrome
// against a real dashboard; skipped where Chrome can't be driven.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
// kit-1206: split from test/artifact-live-reload.main-place.test.mjs (M3, M4)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { SLUG } from './lib/artifact-live.mjs';
import { world, n } from './lib/kit-1206-artifact-live-reload.main-place.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

process.env.DEVTEAM_DATA_REUSE_MS = '3000';
const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

// main's viewer reloads by itself on a new fingerprint (kit-750, ruling A1); it keeps the owner's
// place exactly as a draft's does (kit-142, kit-753): the page of the artifact they moved to, and the
// #hash they moved to unless the address carried an anchor of its own, which stays. Each version's
// pages carry its title, so a reload is told from the page it lands on: a link at the top left goes
// to page2.html, one beside it to #tab2.
test('main reload keeps place: a viewer on main reloads by itself on the page and #hash the owner moved to, its own anchor kept (part 3 of 4: M3)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { p, VIEW, open, follow, landAndSee } = await WORLD(t);
  await t.test("M3: a viewer tab opened at #section (showArtifact's anchor): the reload keeps it; moved to page2.html, it stays there", async () => {
    await open(`${VIEW}#section`, `m${n}#section`);
    assert.match(await p.ev(`document.getElementById('av-frame').getAttribute('src')`), /#section$/, "the frame's src carries the anchor");
    await landAndSee((v) => `${v}#section`);
    await follow(20, `TS.path === 'page2.html'`);
    await landAndSee((v) => `${v}-page2`);
  });
});

test('main reload keeps place: a viewer on main reloads by itself on the page and #hash the owner moved to, its own anchor kept (part 4 of 4: M4)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { B, open, follow, landAndSee } = await WORLD(t);
  await t.test("M4: the dashboard's stage on main: the owner went to page2.html; main's reload (seen in /api/data) stays on it", async () => {
    await open(`${B}/#artifact/main/${SLUG}`, `m${n}`);
    await follow(20, `TS.path === 'page2.html'`);
    await landAndSee((v) => `${v}-page2`);
  });
});
