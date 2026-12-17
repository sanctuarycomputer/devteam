// thread-parts@1 (kit-1758): links to a question or a turn, filled by kit-1773 (index.html's thread-links region).
//   headU()      unfilled: null      the turn the address names
//   uDrop()      unfilled: nothing
//   tlMarkU()    unfilled: nothing
//   inboxMark()  unfilled: nothing
//   MARK         the turn marked: none until the port sets it
//   bootLinks()  unfilled: nothing; the listeners, run once by thread's client
// A port reads its imports inside its functions, never at load: the seam tests load a part with its imports faked
// (test/lib/load-part.mjs), and a fake read at load fails its case.
// The port replaces the bodies and takes the names out of UNFILLED; the signatures stay.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = ['headU', 'uDrop', 'tlMarkU', 'inboxMark', 'MARK', 'bootLinks'];

export const MARK: Loose = { id: null, el: null, seen: false, scrolled: null };
export function headU(): Loose { return null; }
export function uDrop(): void {}
export function tlMarkU(): void {}
export function inboxMark(): void {}
export function bootLinks(): void {}
