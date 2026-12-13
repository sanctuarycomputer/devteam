// kit-146: the artifact-annotations design's §End to end, run against the real kit in headless Chrome.
// One top-level test, a subtest per step, each reading what the last left (a failed step fails the rest).
// kit-1209: split from test/artifact-annotations-e2e.test.mjs (7 (e), 7 (f))
import test from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J } from './fixtures/artifact-viewer/harness.mjs';
import { storyWorld, replayNotes, replayHandoff, replayMarks, replayPanel, WIN, stepAt } from './lib/kit-1209-artifact-annotations-e2e.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await storyWorld(t); Object.assign(w1, await replayNotes(t, w1)); Object.assign(w1, await replayHandoff(t, w1)); Object.assign(w1, await replayMarks(t, w1)); Object.assign(w1, await replayPanel(t, w1)); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('artifact annotations, end to end: 7 (e), 7 (f)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { visit, ran, step, openDraft, TOCHECK, stepBy, landsOn, showMeOnRow, openDraftWithPanel } = await WORLD(t);
  await step('step 7 (e): from N4\'s card on b.html, ‹ lands on a.html#tab2 with N2\'s pin and card', async () => {
    const V = await visit('#library', WIN);
    await openDraft(V);
    for (const key of TOCHECK) await stepBy(V, 'av-next', key, `C6e (i) (e) stepping to ${key}`);
    await V.soon(`TS.path === 'b.html'`, 'C6e (i) (e): N4\'s card is open on b.html');
    await stepBy(V, 'av-prev', 'N2', 'C6e (i) (e)');
    await landsOn(V, 'N2', 'a.html', '#tab2', 'C6e (i) (e)');
  }, { timeout: 180000 });

  await step('step 7 (f): from b.html, Show me on N2\'s Threads row lands on a.html#tab2 with N2\'s pin and card', async () => {
    const V = await openDraftWithPanel();
    await V.frameClick('to-b', 'pricing/b.html');
    await V.soon(`TS.path === 'b.html' && TL.open === null`, 'C6e (ii) (f): the viewer is up on b.html with no card open');
    await showMeOnRow(V, 'N2');
    await landsOn(V, 'N2', 'a.html', '#tab2', 'C6e (ii) (f)');
  }, { timeout: 180000 });

  await step('the design steps ran in order', async () => {
    const order = ran.map((name) => [name, stepAt(name)]).filter(([, at]) => at !== null);
    assert.equal(new Set(order.map(([, at]) => at)).size, 1, `the order: ten design steps, 1 to 8 with 6b and 7b (${J(order)})`);
    order.forEach(([name, at], i) => assert.ok(i === 0 || order[i - 1][1] <= at, `the order: "${name}" ran after "${order[i - 1]?.[0]}"`));
  });
});
