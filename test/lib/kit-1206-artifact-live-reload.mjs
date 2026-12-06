// kit-1206: test/artifact-live-reload.test.mjs's world, shared by its files (test/artifact-live-reload.test.mjs, test/artifact-live-reload.hidden.test.mjs, test/artifact-live-reload.anchor.test.mjs). Moved from that file byte for byte
// but for the edits tools/layout.json lists: its prelude (exported), the setup its parts share (one function per block),
// and each setup let a part reassigns, hoisted here so the parts read it live.
import { draftStage } from './artifact-live.mjs';

export async function world(t, opts = {}, H) {
  const { tree, draft, p, soon, VIEW, DRAFT_HEAD, DASH_MAIN, open, openOverLibrary, asks, titles, change, reloadedSince, NEW_FP } = await draftStage(t, 'live-reload');
  // kit-758 (kit-757 final-1 F3): a reload that asks for the owner's page first (a page other than the
  // opened src) is held (__artStatus { hold }) while the owner moves in the frame, then let go. Here the
  // draft's page2 links to #tab2 (a move in the same document: the reload starts again from there, so the
  // change still loads, at #tab2) and to page3 (a new load: the reload is dropped, page3 stays). The
  // reload gives its ask up at 5 s, so each move must land well inside that.
  return { tree, draft, p, soon, VIEW, DRAFT_HEAD, DASH_MAIN, open, openOverLibrary, asks, titles, change, reloadedSince, NEW_FP };
}
