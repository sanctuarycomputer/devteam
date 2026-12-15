// page-parts@1 (kit-1759): what an answer holds. The limits and their words are index.html's (#967), real;
// kit-1763 fills the rest and builds its count on them.
//   Q_WORDS_MAX, Q_RULE_MAX, qNum(n), qTooLong(what, n, max)  as the page has them
//   qSentWords(qv, note, picked, goalId)  unfilled: '', so no answer is refused for its length yet
//   qCountPaint(id)                       unfilled: does nothing
//   qApart(qv)                            unfilled: the test the app made inline before, so what an answer sends
//                                         stays as it was; false until wireQuestionDetail gives it choicesOf
// The port replaces the stubs' bodies and takes their names out of UNFILLED; the signatures stay. A lib module: it
// imports no code, and touches no DOM at import.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = ['qSentWords', 'qCountPaint', 'qApart'];

// The server keeps an answer whole up to Q_WORDS_MAX characters (devteam.mjs OWNER_WORDS_CHARS), and says the same
// in the same words if a longer one reaches it.
export const Q_WORDS_MAX = 50000, Q_RULE_MAX = 600;
export const qNum = (n: number) => n.toLocaleString('en-US');
// What the owner reads when an answer or a note is past what it holds: how much to cut, and that it is still in the box.
export const qTooLong = (what: string, n: number, max: number) => `${what} is ${qNum(n)} characters, and the most it holds is ${qNum(max)}: shorten it by ${qNum(n - max)} character${n - max === 1 ? '' : 's'}. Your text is still in the box; nothing was sent.`;

let choicesOf: ((q: Loose) => Loose[]) | null = null;
export function wireQuestionDetail(o: { choicesOf: (q: Loose) => Loose[] }) { choicesOf = o.choicesOf; }

export function qApart(qv?: Loose): boolean {
  return !!qv && !!choicesOf && choicesOf(qv).length > 0 && !['goal-approval', 'owner-action', 'review'].includes(qv.kind) && !(qv.secrets || []).length;
}
export function qSentWords(_qv?: Loose, _note?: Loose, _picked?: Loose, _goalId?: Loose): string { return ''; }
export function qCountPaint(_id?: Loose): void {}
