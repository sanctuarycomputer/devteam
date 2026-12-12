// kit-1209: test/artifact-notes-viewer.cards.test.mjs's world and shared code, for its files (test/artifact-notes-viewer.cards.test.mjs, test/artifact-notes-viewer.cards.armed.test.mjs, test/artifact-notes-viewer.cards.a23.test.mjs, test/artifact-notes-viewer.cards.showme.test.mjs, test/artifact-notes-viewer.cards.picture.test.mjs).
// Moved from that file byte for byte but for the edits tools/build-layout.json lists: the module code a block or two files name (exported), the setup its parts share (one function per block), and each setup let a block assigns and a part reads, hoisted.
import assert from 'node:assert/strict';
import { J } from '../fixtures/artifact-viewer/harness.mjs';
import { notes } from '../fixtures/artifact-notes-viewer/kit.mjs';

export async function cardsWorld(t) {
  const X = await notes(t, 'artifact-notes-viewer');
  const { sub } = X;
  const { N, AV_WT, plant, openAt, shown, text, has, tabOf, cardOf, holdPoll, ARMED, LIVE, at, press, settled, spot, AV_MAIN } = X;
  // kit-1375: a Resolve press that must count, made once Resolve is live, and again only if its second began again
  // meanwhile (frames that stall on a busy runner restart it, and the page holds the press); a live Resolve's press that
  // doesn't count is red. As the press tests' counts (test/lib/kit-1206-artifact-notes-press.mjs).
  const counts = async (V, sel, done, what) => {
    const el = `document.querySelector(${J(sel)})`, since = `([...avStep.press.seen.values()].find((r) => r.el === ${el})?.since ?? null)`;
    for (let k = 0; k < 6; k++) {
      if (k && await V.p.ev(done)) return;
      // (read in one go: a second begun again between two reads would look like none)
      let was = null;
      const end = Date.now() + 8000;
      while (was === null && Date.now() < end) { was = await V.p.ev(`${LIVE(el)} ? ${since} : null`); if (was === null) await new Promise((r) => setTimeout(r, 40)); }
      assert.notEqual(was, null, `${what}: it is live`);
      await press(V, sel);
      if (await V.settle(done, 1500)) return;
      assert.notEqual(await V.p.ev(since), was, `${what}: a live control's press counts`);
    }
    assert.fail(what);
  };
  // kit-1388: the card beside its pin, where the lens says the note's element is. Until that answer the card stands in the
  // dock, then moves: a press aimed at it there lands on nothing.
  const beside = (V, id) => V.soon(`(() => { const t = TL.threads.find((x) => x.id === ${J(id)}); return !!TS.rects.get(TS.keyOf.get(tKey(t.subject)))?.rect && !document.getElementById('tl-card').matches('.in-dock, .sheet'); })()`, 'setup: the card beside its pin');
  return { X, sub, N, AV_WT, plant, openAt, shown, text, has, tabOf, cardOf, holdPoll, ARMED, LIVE, at, press, settled, spot, AV_MAIN, counts, beside };
}

