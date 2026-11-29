// kit-1000 notes stub: viewer-notes
// The viewer's notes (index.html 7233-7914 at 38e0ef29: the notes, Hand over, the stepper, the guard and the reminder)
// are kit-1086-dashboard-viewer-notes's to port, and it replaces this file. Until then it is the interface the spec
// names (kit-1000's spec, The notes stub): the 6 names other views call throw, as viewer's stub did; the 3 the stage
// calls, and the members it reads, are inert, so the stage opens and closes as index.html's does with no notes. Each
// is a hoisted function declaration, so a binding of it is set before any module body runs.
import { viewerNotesState } from './state';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export function avNotes(..._args: unknown[]): never {
  throw new Error('not ported: viewer-notes');
}

export function avRecipient(..._args: unknown[]): never {
  throw new Error('not ported: viewer-notes');
}

export function avShowMe(..._args: unknown[]): never {
  throw new Error('not ported: viewer-notes');
}

export function avStep(..._args: unknown[]): never {
  throw new Error('not ported: viewer-notes');
}

export function tNoteState(..._args: unknown[]): never {
  throw new Error('not ported: viewer-notes');
}

export function tShot(..._args: unknown[]): never {
  throw new Error('not ported: viewer-notes');
}

export function avRemindHide(..._args: unknown[]): void {}

export function avRemindShow(..._args: unknown[]): void {}

export function avRemindTake(..._args: unknown[]): Loose { return null; }

// the members the stage reads (showArtifact, showPreview, openArtifact, closeArtifact, leaveArtifact)
(avNotes as Loose).draw = () => {};
(tShot as Loose).close = () => {};
(tShot as Loose).missing = new Map();
(avStep as Loose).where = () => null;
(avStep as Loose).to = () => {};
(avRemindShow as Loose).said = () => {};
(avRemindShow as Loose).held = () => false;
(viewerNotesState as Loose).AV_REMIND.askHide = () => {};
(viewerNotesState as Loose).AV_REMIND.askShow = () => {};
