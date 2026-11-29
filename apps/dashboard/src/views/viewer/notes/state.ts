// kit-1000: the notes' state that the stage reads and writes too (spec, The notes stub). index.html's two values as it
// has them: SHOW_NOTE (index.html:7605) and AV_REMIND (index.html:7724). kit-1086 keeps this object and its two names,
// and assigns AV_REMIND's methods onto it as index.html does. This file imports no view.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const viewerNotesState = {
  SHOW_NOTE: null as Loose,
  AV_REMIND: { held: new Map(), busy: false, timer: 0, taken: null } as Loose,
};
