// kit-1209: test/artifact-notes-viewer.test.mjs's world and shared code, for its files (test/artifact-notes-viewer.test.mjs, test/artifact-notes-viewer.gone.test.mjs, test/artifact-notes-viewer.filter.test.mjs, test/artifact-notes-viewer.arrows.test.mjs).
// Moved from that file byte for byte but for the edits tools/build-layout.json lists: the module code a block or two files name (exported), the setup its parts share (one function per block), and each setup let a block assigns and a part reads, hoisted.
import assert from 'node:assert/strict';
import { J } from '../fixtures/artifact-viewer/harness.mjs';
import { notes } from '../fixtures/artifact-notes-viewer/kit.mjs';

export async function viewerWorld(t) {
  const X = await notes(t, 'artifact-notes-viewer');
  const { sub } = X;
  const { N, AV_WT, plant, openAt, shown, text, has, tabOf, cardOf, holdPoll, ARMED, at, press, settled, spot, AV_MAIN, AV_WT_P } = X;
  // the stepper on All, the list in pin order; the step to id, by › presses
  async function stepTo(V, id) {
    await V.p.ev(`(() => { const s = document.getElementById('av-filter'); s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    for (let i = 0; i < 12; i++) {
      if (await V.p.ev(`TL.open === ${J(id)}`)) return;
      const was = await V.p.ev('TL.open');
      await V.p.click('#av-next');
      await V.settle(`TL.open !== ${J(was)}`, 6000);
    }
    assert.fail(`setup: never stepped to ${id}`);
  }
  return { X, sub, N, AV_WT, plant, openAt, shown, text, has, tabOf, cardOf, holdPoll, ARMED, at, press, settled, spot, AV_MAIN, AV_WT_P, stepTo };
}

