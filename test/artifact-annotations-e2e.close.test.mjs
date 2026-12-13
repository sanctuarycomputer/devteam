// kit-146: the artifact-annotations design's §End to end, run against the real kit in headless Chrome.
// One top-level test, a subtest per step, each reading what the last left (a failed step fails the rest).
// kit-1209: split from test/artifact-annotations-e2e.test.mjs (step 4 closers, step 5's first close)
import test from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J } from './fixtures/artifact-viewer/harness.mjs';
import { storyWorld, replayNotes, WIN, stepAt } from './lib/kit-1209-artifact-annotations-e2e.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await storyWorld(t); Object.assign(w1, await replayNotes(t, w1)); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('artifact annotations, end to end: step 4 closers', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { visit, step, openDraft, askThenLater } = await WORLD(t);
  // step 4: every close closes; each case from a fresh visit, so one failing closer leaves nothing for the next.
  // The draft's four notes aren't handed over, so each closer asks first and I'll come back closes (kit-937).
  for (const kind of ['x', 'escape-dash', 'escape-frame', 'scrim']) {
    await step(`step 4: ${kind} after an in-frame move closes the viewer`, async () => {
      const V = await visit('#library', WIN);
      await openDraft(V);
      await V.frameClick('to-a', 'pricing/a.html');
      await V.close(kind);
      await askThenLater(V, `step 4 ${kind}`);
      await V.closedOn('#library', `${kind} after an in-frame move`);
    });
  }
});

test('artifact annotations, end to end: step 5\'s first close', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { visit, ran, step, openDraft, ASK, askThenLater, staysHidden } = await WORLD(t);
  await step("step 5: the first close asks first; I'll come back closes and the next close asks nothing", async () => {
    const V = await visit('#library', WIN);
    await openDraft(V);
    await V.soon(`document.getElementById('av-handover').textContent === 'Hand over (4)'`, 'setup: the bar reads Hand over (4) before the close');
    await V.close('x');
    // the ask's words for 4 notes (kit-937): the title the Library's, plan-pricing the draft's session
    const sentence = "4 notes on Pricing mock aren't handed over yet. plan-pricing, the session drawing it, won't start on them until you do.";
    assert.ok(await V.settle(ASK, 3000), 'C4a: the first close of pricing asks first (#av-ask)');
    assert.equal(await V.p.ev("document.getElementById('av-ask-tx').textContent"), sentence, "C4a: the ask's sentence");
    await askThenLater(V, 'step 5 first close');
    await V.closedOn('#library', 'step 5 first close');
    await staysHidden(V, "C4b: I'll come back closes with no reminder");
    await openDraft(V);
    await V.soon(`document.getElementById('av-handover').textContent === 'Hand over (4)'`, 'setup: the draft opened again with its four notes');
    await V.close('x');
    await V.closedOn('#library', 'step 5 second close');
    assert.equal(await V.settle(ASK, 1500), false, "C4b: after I'll come back the next close asks nothing");
    await staysHidden(V, "C4b: after I'll come back the next close shows no reminder");
  });

  await step('the design steps ran in order', async () => {
    const order = ran.map((name) => [name, stepAt(name)]).filter(([, at]) => at !== null);
    assert.equal(new Set(order.map(([, at]) => at)).size, 2, `the order: ten design steps, 1 to 8 with 6b and 7b (${J(order)})`);
    order.forEach(([name, at], i) => assert.ok(i === 0 || order[i - 1][1] <= at, `the order: "${name}" ran after "${order[i - 1]?.[0]}"`));
  });
});
