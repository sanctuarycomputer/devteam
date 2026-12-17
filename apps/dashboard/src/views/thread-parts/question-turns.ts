// thread-parts@1 (kit-1758): a thread's question in its card's bar and its answers among the turns, filled by kit-1761
// (index.html's qt-asks region).
//   qaOf(t)              unfilled: null   the question the bar asks
//   qaTurn(t, u)         unfilled: null   an asking turn drawn as its own; null: tlTurns draws it
//   qaHead(t, q)         unfilled: ''     "Question 1 of 2"
//   qaBar(t, q)          unfilled: ''     the bar's question
//   bootQuestionTurns()  unfilled: nothing; the region's listeners, run once by bootThread's client
// A port reads its imports inside its functions, never at load: the seam tests load a part with its imports faked
// (test/lib/load-part.mjs), and a fake read at load fails its case.
// The port replaces the bodies and takes the names out of UNFILLED; the signatures stay.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = ['qaOf', 'qaTurn', 'qaHead', 'qaBar', 'bootQuestionTurns'];

export function qaOf(_t?: Loose): Loose { return null; }
export function qaTurn(_t?: Loose, _u?: Loose): Loose { return null; }
export function qaHead(_t?: Loose, _q?: Loose): string { return ''; }
export function qaBar(_t?: Loose, _q?: Loose): string { return ''; }
export function bootQuestionTurns(): void {}
