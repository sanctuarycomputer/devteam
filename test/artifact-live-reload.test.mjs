// The viewer reloads a draft by itself when its files change (kit-106): every 2 s while the page is seen,
// a viewer on a draft asks /api/artifact-fp, and on a new fingerprint loads its frame again in a fresh
// frame (no history entry: kit-141's close rule), at the anchor its address carried or the page the lens
// last named. A 404 says the draft was landed or removed, links main's version (shown in place) and stops
// the asking; main and a published tree are never asked about, and keep kit-206's outline on Reload, which
// a draft never shows. Headless Chrome against a real dashboard; the fingerprint route is faked in the
// page (a fetch wrapper), so the test says when the draft "changed" and how the route answers.
// Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
// Since kit-757 the draft test's later subtests (C9, C10, C6) are in artifact-live-reload.guards.test.mjs
// and main's place-keeping test in artifact-live-reload.main-place.test.mjs, each file with a stage of
// its own (lib/artifact-live.mjs's draftStage), so none nears CI's 300 s per-file watchdog.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
// kit-1206: split from test/artifact-live-reload.test.mjs (C1, C1b)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { WT, sleep } from './lib/artifact-live.mjs';
import { world } from './lib/kit-1206-artifact-live-reload.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('a viewer on a draft reloads by itself when its fingerprint changes (part 1 of 9: C1)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { p, VIEW, open, asks, titles, change, reloadedSince, NEW_FP } = await WORLD(t);
  await t.test('C1: a viewer tab on a draft: fp unchanged for 20 s, no reload; fp changed, reloaded within 3 s, in a fresh frame', async () => {
    await open(`${VIEW}?at=${WT}`, WT, 'v1');
    assert.match(await p.ev('TS.fp ?? ""'), /^[0-9a-f]{64}$/, 'opened with its fingerprint');
    const h0 = await p.ev('history.length');
    const viewAsks0 = await p.ev(`__reads.filter((x) => x.u.includes('/api/view?')).length`);
    await sleep(20000);
    assert.ok(await asks() >= 8, `asked every 2 s for 20 s (asked ${await asks()}x)`);
    assert.deepEqual(await titles(), ['v1'], 'fp unchanged for 20 s: never reloaded');
    assert.equal(await p.ev(`__reads.filter((x) => x.u.includes('/api/view?')).length`), viewAsks0, "the tab's 10 s /api/view ask is not made for a draft");
    const t0 = await change(NEW_FP);
    const got = await reloadedSince(t0, 'a reload after fp changed');
    assert.ok(got.t - t0 <= 3000, `reloaded ${got.t - t0} ms after fp changed (at most 3000)`);
    assert.equal(await p.ev('TS.fp'), NEW_FP, 'the stage now names the fingerprint it loaded');
    assert.equal(await p.ev('history.length'), h0, 'no history entry: a fresh frame');
    await sleep(4500);
    assert.equal((await titles()).length, 2, 'once: the same fp again reloads nothing');
  });
});

test('a viewer on a draft reloads by itself when its fingerprint changes (part 2 of 9: C1b)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { p, openOverLibrary, titles, change, reloadedSince, NEW_FP } = await WORLD(t);
  await t.test("C1: the dashboard's stage on a draft reloads within 3 s too, and the close still counts no move", async () => {
    await openOverLibrary();
    await sleep(2500);
    assert.equal((await titles()).length, 1, 'no reload while fp is unchanged');
    const h0 = await p.ev('[history.length, AV_NAVS]');
    const t0 = await change(NEW_FP);
    const got = await reloadedSince(t0, 'a reload after fp changed');
    assert.ok(got.t - t0 <= 3000, `reloaded ${got.t - t0} ms after fp changed (at most 3000)`);
    assert.deepEqual(await p.ev('[history.length, AV_NAVS]'), h0, 'no history entry and no frame move counted: a fresh frame');
  });
});
