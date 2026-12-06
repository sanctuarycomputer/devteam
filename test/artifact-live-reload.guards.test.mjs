// The draft test's later subtests (kit-106): the poll's guards (C9), a framed viewer tab (C10) and
// kit-206's outline, which a draft never shows (C6). Split from artifact-live-reload.test.mjs by kit-757
// so neither file nears CI's 300 s per-file watchdog; the top-level test keeps its name, and this file
// sets up a stage of its own (lib/artifact-live.mjs's draftStage). Headless Chrome against a real
// dashboard, the fingerprint route faked in the page; skipped where Chrome can't be driven.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
// kit-1206: split from test/artifact-live-reload.guards.test.mjs (C9 (a), C10)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, WT, sleep, soonIn } from './lib/artifact-live.mjs';
import { world } from './lib/kit-1206-artifact-live-reload.guards.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('a viewer on a draft reloads by itself when its fingerprint changes (part 1 of 6: C9 (a))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { p, soon, VIEW, open, titles, NEW_FP } = await WORLD(t);
    await open(`${VIEW}?at=${WT}`, WT, 'v1');
    await soon('__fpAsks.length >= 1 && __fpAsks.every((x) => x.done)', 'the first ask answered');
    // (a) a new fp held 12 s: no second ask while it is out; the 5 s give-up lets the next tick ask
    // again well before the 12 s (within 5 s + one 2 s tick + slack); the held answer, given up, reloads nothing
    await p.ev(`(window.__fake.delay = 12000, window.__fake.fp = ${J(NEW_FP)}, true)`);
    const held = await soonIn(p, 5000)('__fpAsks.find((x) => !x.done)?.t', 'a held ask');
    await p.ev(`(window.__fake.delay = 0, window.__fake.fp = null, true)`);
    await sleep(Math.max(0, held + 4500 - await p.ev('Date.now()')));
    assert.equal(await p.ev(`__fpAsks.filter((x) => x.t > ${held}).length`), 0, 'no second ask while one is out');
    const again = await soonIn(p, 6000)(`__fpAsks.find((x) => x.t > ${held})?.t`, 'asked again after the 5 s give-up');
    assert.ok(again - held >= 5000 && again - held <= 8000, `asked again ${again - held} ms after the held ask (the give-up at 5 s, the hold 12 s)`);
    await sleep(Math.max(0, held + 12500 - await p.ev('Date.now()')));
    assert.equal((await titles()).length, 1, 'the given-up answer reloaded nothing');
});

test('a viewer on a draft reloads by itself when its fingerprint changes (part 4 of 6: C10)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { p, VIEW, open, asks } = await WORLD(t);
  await t.test('C10: a framed viewer tab (the owner wrapper) on a draft makes no /api/artifact-fp ask', async () => {
    // the wrapper's parent is another origin, which no test here can serve within the viewer's
    // frame-ancestors; the tab stands in for it with window.parent another window (PAGE, kit106-framed)
    await open(`${VIEW}?at=${WT}&kit106-framed=1`, WT, 'v1');
    assert.equal(await p.ev('window.parent !== window && window.frameElement === null'), true, 'setup: the tab reads as framed by another origin');
    await sleep(8000);
    assert.equal(await asks(), 0, 'the framed viewer tab: no ask');
  });
});
