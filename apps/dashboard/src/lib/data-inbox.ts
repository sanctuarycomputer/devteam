// kit-989: which lessons wait on the owner (index.html:12389-12391), as index.html has it, with types. No imports
// and no DOM at import: compiled to lib-dist/lib/data-inbox.js.

// A lesson waits on you only when the supervisor sent it to you: it would change something you set.
// The rest are about how the agents work, and the supervisor's to keep (supervisor.md §4).
export function ownerLesson(k: { status?: string; for_owner?: unknown }): boolean { return k.status === 'candidate' && k.for_owner === true; }

// planner-asks-1 (#830), index.html's lines as they are, with types (kit-1762): a planner's open question the owner
// wrote to in a thread with its answering chip (the server's pending_turn: their newest such turn, not yet recorded).
// The chip stays on for a question back or an aside too, so it stays the owner's question (counted, with its countdown)
// until the supervisor records it or marks it read (round 21, round 22).
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;
export const qPendingTurn = (q: Loose): Loose => (q && q.status === 'open' && q.pending_turn && typeof q.pending_turn.id === 'string' ? q.pending_turn : null);
// round 23 (finals U and V, F1 and N2): every turn pending on it (the server's pending_turns, oldest first; an older
// server's pending_turn alone), each saying where it was written: the planner's thread or this question's own
export const qPendingTurns = (q: Loose): Loose[] => (qPendingTurn(q) ? (Array.isArray(q.pending_turns) && q.pending_turns.length ? q.pending_turns : [q.pending_turn]).filter((p: Loose) => p && typeof p.id === 'string') : []);
// round 24 (final X N1): a chip turn in another of the planner's questions' card threads names that question's thread;
// round 25 (final Z N1): by that question's words (in_question_words), else the thread's title, never its id. Its words
// escaped by e where it goes into HTML; plain in the feed row, which escapes its line
const pendingWords = (s: Loose) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const pendingPlace = (p: Loose, e: Loose = String): string => (p.own_thread ? "this question's thread" : typeof p.in_question !== 'string' ? "the planner's thread" : pendingWords(p.in_question_words) ? `the thread on “${e(pendingWords(p.in_question_words))}”` : pendingWords(p.thread_title) ? `the thread “${e(pendingWords(p.thread_title))}”` : "another question's thread");
// round 24 (final X N2): the feed row's last line, the newest pending turn and where it was written (feed.ts's feedRows)
// (round 28, final AF N1: a turn there recorded for another question says so, as the card does)
// (one adaptation: `.slice(-1)[0]` for index.html's `.at(-1)`, as lib-dist is ES2020, which has no Array.prototype.at)
export const pendingLast = (q: Loose): string | null => { const p = qPendingTurn(q); return p ? `You wrote in ${pendingPlace(qPendingTurns(q).slice(-1)[0] ?? p)}: “${String(p.text ?? '').replace(/\s+/g, ' ').trim()}”${typeof p.spent_on === 'string' ? ` (recorded for “${pendingWords(p.spent_on_words) || 'another question'}”)` : ''}` : null; };
