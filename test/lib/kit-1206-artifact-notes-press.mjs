// kit-1206: test/artifact-notes-press.test.mjs's world, shared by its files (test/artifact-notes-press.test.mjs, test/artifact-notes-press.bared.test.mjs, test/artifact-notes-press.held.test.mjs, test/artifact-notes-press.fit.test.mjs). Moved from that file byte for byte
// but for the edits tools/layout.json lists: its prelude (exported), the setup its parts share (one function per block),
// and each setup let a part reassigns, hoisted here so the parts read it live.
import assert from 'node:assert/strict';
import { J } from '../fixtures/artifact-viewer/harness.mjs';
import { notes } from '../fixtures/artifact-notes-viewer/kit.mjs';

export async function world(t, opts = {}, H) {
  const X = await notes(t, 'artifact-notes-press');
  const { sub } = X;
  const { N, AV_WT, AV_MAIN, plant, openAt, shown, text, has, tabOf, cardOf, holdPoll, LIVE, ARMED, at, press, settled, enter, forge, spot, SETTLE, acts, heldShown, byArrow, tapOn } = X;
  // a press that must count, on a control that is live: made again only if its second began again meanwhile, as frames that
  // stall on a busy box make it; a live control's press that doesn't count is red
  const counts = async (V, sel, done, what, how = press) => {
    const el = `document.querySelector(${J(sel)})`, since = `([...avStep.press.seen.values()].find((r) => r.el === ${el})?.since ?? null)`;
    for (let k = 0; k < 6; k++) {
      // (read in one go: a second begun again between two reads would look like none)
      let was = null;
      const end = Date.now() + 8000;
      while (was === null && Date.now() < end) { was = await V.p.ev(`${LIVE(el)} ? ${since} : null`); if (was === null) await new Promise((r) => setTimeout(r, 40)); }
      assert.notEqual(was, null, `${what}: it is live`);
      await how(V, sel);
      if (await V.settle(done, 1500)) return;
      assert.notEqual(await V.p.ev(since), was, `${what}: a live control's press counts`);
    }
    assert.fail(what);
  };

  // what VIEW_WRITES names, by whether the card or the viewer's bar draws it
  const DRAWN = ['[data-answer]', '[data-cant]', '[data-reply]', '[data-dontuse]', '[data-decline]', '[data-oa-know]', '[data-oa-goal]', '[data-tl-accept]', '[data-tl-notyet]', '[data-tl-resolve-go]', '[data-tl-reopen]', '[data-tl-unrebind]', '[data-ask-option]', '[data-ask-esc]'];
  const BAR = ['#av-handover', '[data-preview-start]', '[data-preview-stop]'];
  const NOT_DRAWN = ['[data-post-secrets]', '[data-copy-secrets]', '[data-overrule-send]', '[data-dq-confirm]', '[data-dq-ok]', '[data-dq-no]', '[data-correct-send]', '[data-rv-answer]', '[data-rv-decline]', '[data-know]', '[data-hold-id]', '[data-met-id]', '[data-goal-move]', '[data-forget]', '[data-limit-save]', '[data-limit-none]', '[data-limit-step]', '.fleet-switch [data-fleet]', '[data-checknow]', '[data-goal-grip]'];
  const FREE = ['[data-tl-send]', 'a[href*="/public/"]', '.dropbox[data-drop] textarea', '.dropbox[data-drop] input', '#tl-c-text'];
  return { X, sub, N, AV_WT, AV_MAIN, plant, openAt, shown, text, has, tabOf, cardOf, holdPoll, LIVE, ARMED, at, press, settled, enter, forge, spot, SETTLE, acts, heldShown, byArrow, tapOn, counts, DRAWN, BAR, NOT_DRAWN, FREE };
}
