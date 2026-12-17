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

// thread-parts@1 (kit-1758): the Answering chip over the reply box, and what an owner's turn answered, filled by kit-1762
// too (index.html's tlChip to tAnswering, tlChipDraw, tlAnswersHtml). THREAD_UNFILLED lists them as UNFILLED does above.
//   tlChip(t)              unfilled: null   the chip the Send carries
//   tAnswering(c)          unfilled: {}     its part of the Send's body
//   tlAnswersHtml(u)       unfilled: ''
//   tlChipDraw(t), tlChipMove(from, to), tlChipHeld(t, c), tlChipBack(key), tlChipSent(key, c), bootAnswerChip()
//                          unfilled: nothing
// A port reads its imports inside its functions, never at load: the seam tests load a part with its imports faked
// (test/lib/load-part.mjs), and a fake read at load fails its case.
export const THREAD_UNFILLED: readonly string[] = ['tlChip', 'tAnswering', 'tlAnswersHtml', 'tlChipDraw', 'tlChipMove', 'tlChipHeld', 'tlChipBack', 'tlChipSent', 'bootAnswerChip'];

export function tlChip(_t?: Loose): Loose { return null; }
export function tAnswering(_c?: Loose): Loose { return {}; }
export function tlAnswersHtml(_u?: Loose): string { return ''; }
export function tlChipDraw(_t?: Loose): void {}
export function tlChipMove(_from?: Loose, _to?: Loose): void {}
export function tlChipHeld(_t?: Loose, _c?: Loose): void {}
export function tlChipBack(_key?: Loose): void {}
export function tlChipSent(_key?: Loose, _c?: Loose): void {}
export function bootAnswerChip(): void {}
