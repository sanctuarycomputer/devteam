// kit-146: the artifact-annotations design's §End to end, run against the real kit in headless Chrome.
// One top-level test, a subtest per step, each reading what the last left (a failed step fails the rest).
// kit-1209: split from test/artifact-annotations-e2e.test.mjs (7 (a)-(d), 7 (e), 7 (f))
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canDrive } from './lib/chrome.mjs';
import { J, VIEWER_UP } from './fixtures/artifact-viewer/harness.mjs';
import { png, SLUG, PLAN } from './fixtures/artifact-annotations-e2e/stack.mjs';
import { storyWorld, replayNotes, replayHandoff, replayMarks, replayPanel, WIN, stepAt } from './lib/kit-1209-artifact-annotations-e2e.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await storyWorld(t); Object.assign(w1, await replayNotes(t, w1)); Object.assign(w1, await replayHandoff(t, w1)); Object.assign(w1, await replayMarks(t, w1)); Object.assign(w1, await replayPanel(t, w1)); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('artifact annotations, end to end: 7 (a)-(d)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { visit, step, openDraft, shots, TOCHECK, idOfKey, pressSel, stepBy, landsOn } = await WORLD(t);
  await step('step 7 (a): the stepper on To check reads "- / 3"', async () => {
    const V = await visit('#library', WIN);
    await openDraft(V);
    await V.soon(`document.getElementById('av-stepn').textContent === '– / 3'`, 'C5b (a): #av-stepn reads – / 3');
    assert.equal(await V.p.ev("document.getElementById('av-filter').value"), 'check', 'C5b (a): #av-filter is To check');
    assert.equal(await V.p.ev("document.getElementById('av-stepn').textContent"), '– / 3', 'C5b (a): the stepper reads – / 3');
  }, { timeout: 180000 });

  await step('step 7 (b): each to-check card shows its picture beside Show me', async () => {
    const V = await visit('#library', WIN);
    await openDraft(V);
    for (const key of TOCHECK) {
      await stepBy(V, 'av-next', key, `C7a (b) ${key}`);
      const img = `#tl-card .tl-shot img`;
      assert.ok(await V.settle(`(() => { const i = document.querySelector(${J(img)}); return !!i && i.complete && i.naturalWidth > 0; })()`, 10000), `C7a (b) ${key}: the card shows a loaded .tl-shot img (${J(await V.p.ev(`(() => { const i = document.querySelector(${J(img)}); return i ? [i.complete, i.naturalWidth] : null; })()`))})`);
      assert.equal(await V.p.ev(`!!document.querySelector('#tl-card .tl-addr [data-tl-show="${idOfKey(key)}"]') && document.querySelector('#tl-card .tl-shot').closest('.tl-addr') === document.querySelector('#tl-card [data-tl-show]').closest('.tl-addr')`), true, `C7a (b) ${key}: the picture is beside [data-tl-show]`);
    }
  }, { timeout: 180000 });

  await step('step 7 (c): a click on each picture opens #av-shot at the PNG\'s width; Escape closes it', async () => {
    const V = await visit('#library', WIN);
    await openDraft(V);
    for (const key of TOCHECK) {
      await stepBy(V, 'av-next', key, `C7b (c) ${key}`);
      await V.soon(`(() => { const i = document.querySelector('#tl-card .tl-shot img'); return !!i && i.complete && i.naturalWidth > 0; })()`, `C7b (c) ${key}: the card's picture loaded`);
      await pressSel(V, '#tl-card .tl-shot img', 'IMG', { until: `!!document.getElementById('av-shot')`, check: `C7b (c) ${key}: a click on the picture opens #av-shot` });
      await V.soon(`!!document.getElementById('av-shot')`, `C7b (c) ${key}: a click on the picture opens #av-shot`);
      const want = png(fs.readFileSync(shots[key].file)).w;
      assert.ok(await V.settle(`(() => { const i = document.querySelector('#av-shot img'); return !!i && i.complete && i.naturalWidth === ${want}; })()`, 10000), `C7b (c) ${key}: #av-shot's image is ${want}px wide, the PNG's (it is ${await V.p.ev("document.querySelector('#av-shot img')?.naturalWidth")})`);
      await V.p.key('Escape');
      assert.ok(await V.settle(`!document.getElementById('av-shot')`, 3000), `C7b (c) ${key}: Escape closes #av-shot`);
      assert.equal(await V.p.ev(`${VIEWER_UP}`), true, `C7b (c) ${key}: the viewer is still up after the picture closes`);
    }
  }, { timeout: 180000 });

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
