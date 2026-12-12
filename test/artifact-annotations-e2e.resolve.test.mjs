// kit-146: the artifact-annotations design's §End to end, run against the real kit in headless Chrome.
// One top-level test, a subtest per step, each reading what the last left (a failed step fails the rest).
// kit-1209: split from test/artifact-annotations-e2e.test.mjs (7 (g), step 8, the order check)
import test from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J } from './fixtures/artifact-viewer/harness.mjs';
import { ok } from './fixtures/artifact-annotations-e2e/stack.mjs';
import { storyWorld, replayNotes, replayHandoff, replayMarks, replayC5f, replayPanel, WIN, stepAt } from './lib/kit-1209-artifact-annotations-e2e.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await storyWorld(t); Object.assign(w1, await replayNotes(t, w1)); Object.assign(w1, await replayHandoff(t, w1)); Object.assign(w1, await replayMarks(t, w1)); Object.assign(w1, await replayC5f(t, w1)); Object.assign(w1, await replayPanel(t, w1)); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('artifact annotations, end to end: 7 (g)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { F, visit, step, openDraft, noteStates, TOCHECK, idOfKey, cardUp, pressSel, stepBy, landsOn, NOTE_N4, poll, reply } = await WORLD(t);
  await step('step 7 (g): Resolve N4; a reply on N1 and one on N3', async () => {
    const V = await visit('#library', WIN);
    await openDraft(V);
    for (const key of TOCHECK) await stepBy(V, 'av-next', key, `C6a stepping to ${key}`);
    // Resolve: the control found again with TL.open and the guard read in one look, then pressed
    const resolveSel = '#tl-card .tl-addr [data-tl-accept]';
    await pressSel(V, resolveSel, 'BUTTON', { guard: `${cardUp('N4')} && (() => { const e = document.querySelector(${J(resolveSel)}); return !!e && avStep.ready(e) !== null && !e.classList.contains('waiting'); })()` });
    const resolved = await poll(() => { const th = JSON.parse(ok(F, 'owner', ['thread', 'show', idOfKey('N4'), '--json'])); return th.status === 'resolved' ? th : null; }, 20000);
    assert.ok(resolved, 'C6a: Resolve on N4 leaves thread show N4 resolved');
    assert.equal(resolved.status, 'resolved', 'C6a: N4 is resolved');
    assert.equal(resolved.outcome, NOTE_N4, "C6a: N4's outcome is its addressed note");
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

test('artifact annotations, end to end: step 8, the order check', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { visit, ran, step, openDraft, noteStates, idOfKey } = await WORLD(t);
  await step('step 8: Hand over (2); the version\'s open notes are N1 and N3', async () => {
    const V = await visit('#library', WIN);
    await openDraft(V);
    await V.soon(`document.getElementById('av-handover').textContent === 'Hand over (2)'`, 'C6d: #av-handover reads Hand over (2)');
    assert.equal(await V.p.ev("document.getElementById('av-handover').textContent"), 'Hand over (2)', 'C6d: the bar reads Hand over (2)');
    const open = Object.entries(noteStates()).filter(([, s]) => s === 'open').map(([id]) => id).sort();
    assert.deepEqual(open, [idOfKey('N1'), idOfKey('N3')].sort(), "C6d: the version's open notes are exactly N1 and N3");
  }, { timeout: 180000 });

  await step('the design steps ran in order', async () => {
    const order = ran.map((name) => [name, stepAt(name)]).filter(([, at]) => at !== null);
    assert.equal(new Set(order.map(([, at]) => at)).size, 2, `the order: ten design steps, 1 to 8 with 6b and 7b (${J(order)})`);
    order.forEach(([name, at], i) => assert.ok(i === 0 || order[i - 1][1] <= at, `the order: "${name}" ran after "${order[i - 1]?.[0]}"`));
  });
});
