// page-parts@1 (kit-1759): what an answer holds, and the room it has left (kit-1763: index.html's #967 lines, its
// compound-box region's count, as the page has them).
//   Q_WORDS_MAX, Q_RULE_MAX, qNum(n), qTooLong(what, n, max)  the limits and their words
//   qApart(qv)                            a card whose words and pick are sent apart
//   qSentWords(qv, note, picked, goalId)  the words a card's press sends, as its length check counts them
//   qPicked(id), qCount(id)               the pick a press would send; the count under the box
//   qCountHtml(id), qCountPaint(id)       the count drawn in compoundBox's bar, and painted again as the owner types
// A lib module: it imports no code, and touches no DOM at import (it reads the document inside its functions). What
// it reads from the page comes through wireQuestionDetail, which views/words/wire.ts calls once: choicesOf, the shell
// (DATA and drafts) and wordsState (picks); each starts as nothing, so unwired qApart is false and qCount counts
// nothing. Its lines are index.html's as written, but for the bindings' names and the parameters' types. esc is
// index.html's own line (shell-page's esc), pure, so it is copied here rather than wired.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = [];

// The server keeps an answer whole up to Q_WORDS_MAX characters (devteam.mjs OWNER_WORDS_CHARS), and says the same
// in the same words if a longer one reaches it.
export const Q_WORDS_MAX = 50000, Q_RULE_MAX = 600;
export const qNum = (n: number) => n.toLocaleString('en-US');
// What the owner reads when an answer or a note is past what it holds: how much to cut, and that it is still in the box.
export const qTooLong = (what: string, n: number, max: number) => `${what} is ${qNum(n)} characters, and the most it holds is ${qNum(max)}: shorten it by ${qNum(n - max)} character${n - max === 1 ? '' : 's'}. Your text is still in the box; nothing was sent.`;

export type QuestionDetailWire = {
  choicesOf: (q: Loose) => Loose[];
  shell: { DATA: Loose; drafts: Record<string, string> };
  wordsState: { picks: Record<string, Loose> };
};
// what index.html's lines read, each nothing until wired: no choices, no data, no drafts, no picks
let choicesOf: QuestionDetailWire['choicesOf'] = () => [];
let shell: QuestionDetailWire['shell'] = { DATA: null, drafts: {} };
let wordsState: QuestionDetailWire['wordsState'] = { picks: {} };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
// Each key given replaces that one binding; a key left out keeps what it had (as wireWords does).
export function wireQuestionDetail(o: Partial<QuestionDetailWire>) {
  if (o.choicesOf) choicesOf = o.choicesOf;
  if (o.shell) shell = o.shell;
  if (o.wordsState) wordsState = o.wordsState;
}

// A card with choices sends the owner's words and their pick apart (the pick null for words alone), so the kit never
// reads words as a choice; a goal approval, an owner-action, a review and a secrets card keep their own answers.
export const qApart = (qv?: Loose) => !!qv && choicesOf(qv).length > 0 && !['goal-approval', 'owner-action', 'review'].includes(qv.kind) && !(qv.secrets || []).length;
// The words a card's press sends, as its length check counts them (note: the box's words, trimmed; picked: the pick,
// '' for none): a secrets card's Can't right now, its longest ("Can’t right now: <note>"); a review's reason, a goal's
// notes and words apart from their pick, the note alone; else "<pick> — <note>", as Answer and Send post it.
export function qSentWords(qv?: Loose, note?: Loose, picked?: Loose, goalId?: Loose) {
  if ((qv?.secrets || []).length) return note ? `Can’t right now: ${note}` : '';
  if (qv?.kind === 'review' || goalId || qApart(qv)) return note;
  return picked ? (note ? `${picked} — ${note}` : picked) : note;
}
// The pick a card's press would send for question id: its checked radio (every copy shows the same), none when none
// is checked; a card with no radios, the page's memory of the pick. "Something else" is no pick.
export function qPicked(id: Loose) {
  const radios = [...document.querySelectorAll(`input[data-pick="${CSS.escape(id)}"]`)] as Loose[];
  const shown = radios.length ? (radios.find((r: Loose) => r.checked)?.value ?? '') : (wordsState.picks[id] ?? '');
  return shown && shown !== '__other' ? shown : '';
}
export function qCount(id: Loose) {
  const note = String(shell.drafts[id] ?? '').trim();
  const ruled = [...document.querySelectorAll(`input[data-rulebox="${CSS.escape(id)}"]`)].some((x: Loose) => x.checked);
  const qv = shell.DATA?.questions?.find((x: Loose) => x.id === id);
  // a standing rule is the note alone; an answer, what the press sends (a goal approval's Send carries its goal)
  const n = ruled ? note.length : qSentWords(qv, note, qPicked(id), qv?.kind === 'goal-approval' ? qv.goal : '').length;
  const max = ruled ? Q_RULE_MAX : Q_WORDS_MAX;
  return { text: n > max * 0.8 ? `${qNum(n)} / ${qNum(max)} characters${ruled ? ' (a standing rule)' : ''}` : '', over: n > max };
}
export function qCountHtml(id: Loose) {
  const c = qCount(id);
  return `<span class="cb-count${c.over ? ' over' : ''}" data-q-count="${esc(id)}" aria-live="polite">${esc(c.text)}</span>`;
}
export function qCountPaint(id?: Loose) {
  const c = qCount(id);
  for (const el of document.querySelectorAll(`[data-q-count="${CSS.escape(id)}"]`)) { if (el.textContent !== c.text) el.textContent = c.text; el.classList.toggle('over', c.over); }
}
