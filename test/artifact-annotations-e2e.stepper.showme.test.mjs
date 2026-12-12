// kit-146: the artifact-annotations design's §End to end, run against the real kit in headless Chrome.
// One top-level test, a subtest per step, each reading what the last left (a failed step fails the rest).
// kit-1209: split from test/artifact-annotations-e2e.test.mjs (7 (d), 7 (e), 7 (f))
import test from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J } from './fixtures/artifact-viewer/harness.mjs';
import { SLUG, PLAN } from './fixtures/artifact-annotations-e2e/stack.mjs';
import { storyWorld, replayNotes, replayHandoff, replayMarks, replayPanel, WIN, stepAt } from './lib/kit-1209-artifact-annotations-e2e.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await storyWorld(t); Object.assign(w1, await replayNotes(t, w1)); Object.assign(w1, await replayHandoff(t, w1)); Object.assign(w1, await replayMarks(t, w1)); Object.assign(w1, await replayPanel(t, w1)); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('artifact annotations, end to end: 7 (d)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { visit, step, idOfKey, pressSel, landsOn } = await WORLD(t);
  await step('step 7 (d): Show me on N2\'s Threads row, the viewer closed, lands on a.html#tab2', async () => {
    const V = await visit('#library?th=open', WIN);
    await pressSel(V, `#tl-list [data-tl-show="${idOfKey('N2')}"]`, 'BUTTON');
    // the draft's p over #library with the panel open (kit-273), on N2's page
    const head = `#library?th=open&p=${encodeURIComponent(`artifact/wt/${PLAN}/${SLUG}?path=a.html`)}`;
    assert.ok(await V.settle(`location.hash === ${J(head)}`, 8000), `C6c (d): Show me on N2 opens ${head}, not ${await V.p.ev('location.hash')}`);
    await landsOn(V, 'N2', 'a.html', '#tab2', 'C6c (d)');
  }, { timeout: 180000 });

});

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
