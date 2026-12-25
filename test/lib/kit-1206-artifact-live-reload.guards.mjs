// kit-1206: test/artifact-live-reload.guards.test.mjs's world, shared by its files (test/artifact-live-reload.guards.test.mjs, test/artifact-live-reload.guards.answers.test.mjs, test/artifact-live-reload.guards.outline.test.mjs). Moved from that file byte for byte
// but for the edits tools/layout.json lists: its prelude (exported), the setup its parts share (one function per block),
// and each setup let a part reassigns, hoisted here so the parts read it live.
import { draftStage } from './artifact-live.mjs';

export async function world(t, opts = {}, H) {
  const { F, edit, p, soon, VIEW, DASH_DRAFT, DASH_MAIN, open, asks, titles, NEW_FP } = await draftStage(t, 'live-reload-guards');
  return { F, edit, p, soon, VIEW, DASH_DRAFT, DASH_MAIN, open, asks, titles, NEW_FP };
}
