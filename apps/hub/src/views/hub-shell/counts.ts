// page-parts@1 (kit-1759): what a project's tab and Inbox stat count, filled by kit-1768 (hub.html's countsOf, which
// takes the project's own frame's counts while they hold).
//   countsOf(it)  unfilled: its list's counts, it.x, as the hub counts today
// The port replaces the body and takes the name out of UNFILLED; the signature stays.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = ['countsOf'];

export function countsOf(it?: Loose): Loose { return it?.x; }
