// page-parts@1 (kit-1759): a planner's question on its card, filled by kit-1762 (index.html's plannerAsked,
// plannerOfQ and talkPlanner).
//   plannerAsked(q)       unfilled: ''
//   plannerOfQ(q)         unfilled: null
//   talkPlanner(pl, qid)  unfilled: ''
// The port replaces the bodies and takes the names out of UNFILLED; the signatures stay.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = ['plannerAsked', 'plannerOfQ', 'talkPlanner'];

export function plannerAsked(_q?: Loose): string { return ''; }
export function plannerOfQ(_q?: Loose): Loose { return null; }
export function talkPlanner(_pl?: Loose, _qid: Loose = null): string { return ''; }
