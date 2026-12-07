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
export type PendingTurn = { id: string; thread?: string; thread_title?: string | null; at?: string; text?: string };
export function qPendingTurn(q: { status?: string; pending_turn?: unknown } | null | undefined): PendingTurn | null {
  const p = q && q.status === 'open' ? (q.pending_turn as PendingTurn | undefined) : undefined;
  return p && typeof p === 'object' && typeof p.id === 'string' ? p : null;
}
