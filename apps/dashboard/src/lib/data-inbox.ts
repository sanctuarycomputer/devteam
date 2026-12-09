// kit-989: which lessons wait on the owner (index.html:12389-12391), as index.html has it, with types. No imports
// and no DOM at import: compiled to lib-dist/lib/data-inbox.js.

// A lesson waits on you only when the supervisor sent it to you: it would change something you set.
// The rest are about how the agents work, and the supervisor's to keep (supervisor.md §4).
export function ownerLesson(k: { status?: string; for_owner?: unknown }): boolean { return k.status === 'candidate' && k.for_owner === true; }

// planner-asks-1 round 21, round 22 (index.html's qPendingTurn): a planner's open question the owner wrote to in a
// thread with its answering chip (the server's pending_turn: their newest such turn, not yet recorded). The chip stays
// on for a question back or an aside too, so it stays the owner's question (counted, with its countdown) until the
// supervisor records it or marks it read. This app sends no answering chip (lib/thread-send.ts), so its own sends never
// bind one; it only shows what the server says.
export type PendingTurn = { id: string; thread?: string; thread_title?: string | null; at?: string; text?: string; own_thread?: boolean; in_question?: string; in_question_words?: string; spent_on?: string; spent_on_words?: string | null };
export function qPendingTurn(q: { status?: string; pending_turn?: unknown } | null | undefined): PendingTurn | null {
  const p = q && q.status === 'open' ? (q.pending_turn as PendingTurn | undefined) : undefined;
  return p && typeof p === 'object' && typeof p.id === 'string' ? p : null;
}
// round 23 (finals U and V, F1 and N2; index.html's pendingPlace): where a pending turn was written, for the owner
// round 24 (final X N1): a chip turn in another of the planner's questions' card threads names that question's thread
// round 25 (final Z N1): by that question's words (in_question_words), else the thread's title, never its id; plain text
const pendingWords = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim();
export const pendingPlace = (p: { own_thread?: boolean; in_question?: unknown; in_question_words?: unknown; thread_title?: unknown }): string => (p.own_thread ? "this question's thread" : typeof p.in_question !== 'string' ? "the planner's thread" : pendingWords(p.in_question_words) ? `the thread on “${pendingWords(p.in_question_words)}”` : pendingWords(p.thread_title) ? `the thread “${pendingWords(p.thread_title)}”` : "another question's thread");
// every turn pending on it (the server's pending_turns, oldest first; an older server's pending_turn alone)
export function qPendingTurns(q: { status?: string; pending_turn?: unknown; pending_turns?: unknown } | null | undefined): PendingTurn[] {
  const p = qPendingTurn(q);
  if (!p) return [];
  const xs: unknown = q?.pending_turns;
  const all = Array.isArray(xs) && xs.length ? (xs as PendingTurn[]) : [p];
  return all.filter((x) => x && typeof x === 'object' && typeof x.id === 'string');
}
// round 24 (final X N2; index.html's pendingLast): the feed row's last line, the newest pending turn and where it was written
export function pendingLast(q: { status?: string; pending_turn?: unknown; pending_turns?: unknown } | null | undefined): string | null {
  const p = qPendingTurn(q);
  const all = qPendingTurns(q);
  // (all[all.length - 1]: lib-dist is ES2020, which has no Array.prototype.at)
  // (round 28, final AF N1: a turn there recorded for another question says so, as the card does)
  return p ? `You wrote in ${pendingPlace(all[all.length - 1] ?? p)}: “${String(p.text ?? '').replace(/\s+/g, ' ').trim()}”${typeof p.spent_on === 'string' ? ` (recorded for “${pendingWords(p.spent_on_words) || 'another question'}”)` : ''}` : null;
}
