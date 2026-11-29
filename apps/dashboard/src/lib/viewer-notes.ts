// kit-1086: the viewer notes' one pure statement, index.html's tNoteState (I:7234-7239 at 9ade9955), moved as it is
// with its comments, `export `, two parameter types and a rest overload (a type) added. It reads only its argument and imports nothing, so a
// node test reads it here (dashboard.viewer-notes.test.mjs, and kit-1005's artifact-notes-viewer G4a, which slices
// this module's compiled text). views/viewer/notes re-exports it.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

// a type only (tsc drops it): threads-core's wire passes its arguments on as a spread, as it did to the stub
export function tNoteState(...a: Loose[]): Loose;
// One note's state, from what the threads read says of it (kit-143's fields) and nothing else: to check,
// with a session, or open; a resolved thread is no note.
export function tNoteState(t: Loose) {
  // a reply of the owner's on its way has reopened a note to check, as the server will say
  return t.status !== 'open' ? 'resolved' : t.check && !t.turns?.some((u: Loose) => u.pending && u.by === 'owner') ? 'check' : t.handed && t.with === t.handed.to ? 'with' : 'open';
}
