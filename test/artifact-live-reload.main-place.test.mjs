// main's viewer reloads by itself on a new fingerprint and keeps the owner's place (kit-750, kit-753).
// Split from artifact-live-reload.test.mjs by kit-757 for CI's per-file watchdog. Headless Chrome
// against a real dashboard; skipped where Chrome can't be driven.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
// kit-1206: split from test/artifact-live-reload.main-place.test.mjs (M1, M2)
import { test } from 'node:test';
import { canDrive } from './lib/chrome.mjs';
import { world, n } from './lib/kit-1206-artifact-live-reload.main-place.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

// main's viewer reloads by itself on a new fingerprint (kit-750, ruling A1); it keeps the owner's
// place exactly as a draft's does (kit-142, kit-753): the page of the artifact they moved to, and the
// #hash they moved to unless the address carried an anchor of its own, which stays. Each version's
// pages carry its title, so a reload is told from the page it lands on: a link at the top left goes
// to page2.html, one beside it to #tab2.
test('main reload keeps place: a viewer on main reloads by itself on the page and #hash the owner moved to, its own anchor kept (part 1 of 4: M1)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { VIEW, open, follow, landAndSee } = await WORLD(t);
  await t.test("M1: a viewer tab on main: the owner went to page2.html; main's reload stays on it", async () => {
    await open(VIEW, `m${n}`);
    await follow(20, `TS.path === 'page2.html'`);
    await landAndSee((v) => `${v}-page2`);
  });
});

test('main reload keeps place: a viewer on main reloads by itself on the page and #hash the owner moved to, its own anchor kept (part 2 of 4: M2)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { VIEW, open, follow, landAndSee } = await WORLD(t);
  await t.test("M2: a viewer tab on main: the owner went to #tab2; main's reload stays at it", async () => {
    await open(VIEW, `m${n}`);
    await follow(140, `TS.path === 'index.html' && TS.hash === '#tab2'`);
    await landAndSee((v) => `${v}#tab2`);
  });
});
