// kit-146: the artifact-annotations design's §End to end, run against the real kit in headless Chrome.
// One top-level test, a subtest per step, each reading what the last left (a failed step fails the rest).
// kit-1209: split from test/artifact-annotations-e2e.test.mjs (7 (g): the replies)
import test from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { storyWorld, replayNotes, replayHandoff, replayMarks, replayC5f, replayPanel, replayResolve, WIN } from './lib/kit-1209-artifact-annotations-e2e.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await storyWorld(t); Object.assign(w1, await replayNotes(t, w1)); Object.assign(w1, await replayHandoff(t, w1)); Object.assign(w1, await replayMarks(t, w1)); Object.assign(w1, await replayC5f(t, w1)); Object.assign(w1, await replayPanel(t, w1)); Object.assign(w1, await replayResolve(t, w1)); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('artifact annotations, end to end: 7 (g): the replies', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { visit, step, openDraft, noteStates, idOfKey, cardUp, pressSel, stepBy, landsOn, poll, reply } = await WORLD(t);
  await step('the replies of step 7 (g): a reply on N1 and one on N3', async () => {
    const V = await visit('#library', WIN);
    await openDraft(V);
    // N1 (to check, its card by ›) then N3 (open, its pin on a.html#tab2)
    await stepBy(V, 'av-next', 'N1', 'C6b N1');
    await reply(V, 'N1', 'not yet');
    assert.ok(await poll(() => noteStates()[idOfKey('N1')] === 'open', 20000), `C6b: after the reply on N1 its state is open (${noteStates()[idOfKey('N1')]})`);
    await stepBy(V, 'av-next', 'N2', 'C6b stepping to N2 for N3\'s pin');
    await landsOn(V, 'N2', 'a.html', '#tab2', 'C6b setup N2');
    await pressSel(V, `#av-pins [data-tl-pin="${idOfKey('N3')}"]`, 'tl-pin', { until: cardUp('N3') });
    await V.soon(cardUp('N3'), "C6b: N3's pin opens its card");
    await reply(V, 'N3', 'Still the empty half; look again');
    assert.ok(await poll(() => noteStates()[idOfKey('N3')] === 'open', 20000), `C6b: after the reply on N3 its state is open (${noteStates()[idOfKey('N3')]})`);
    assert.equal(noteStates()[idOfKey('N1')], 'open', 'C6b: N1 is still open');
  }, { timeout: 240000 });

});
