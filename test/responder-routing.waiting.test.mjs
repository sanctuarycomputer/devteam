// Responder routing (kit-104; fast-threads.md §Routing, the spine's Routing): an owner's turn is
// routed once, when it is written, and routed_to is stored on the turn. The supervisor takes its own
// questions' threads and threads on an open question or an uncorrected decision or act; it takes
// every turn while the responder is off, gone, at a shell, stuck or overdue; the responder takes
// the rest. A turn routed to the responder is typed into its pane only when it is idle, else queued.
// wait, thread list --waiting, threadView.waiting, the findings and the accounts tick's nudge all
// read routed_to; nothing recomputes it.
// Run: node --test test/responder-routing.test.mjs (tmux, on a private TMUX_TMPDIR). wait's cases are
// test/responder-routing.wait.test.mjs; the fixture both use is test/lib/responder-routing.mjs.
// kit-1208: thread list --waiting, threadView.waiting, thread-waiting (W, U) and the findings (M); the parts' start is test/lib/kit-1208-responder-routing.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIN, RESPONDER, NO_TMUX } from './lib/responder-routing.mjs';
import { findings } from './lib/kit-1208-responder-routing.mjs';
import { start } from './lib/kit-1208-responder-routing.mjs';

test('responder routing (kit-104): W, U, M', { skip: NO_TMUX, timeout: 280000 }, async (t) => {
  const { F, only, it, setResponder, call, ask, inboxAsk, routed, queue, oldThread, after } = start(t);
  // ---- done-when 3, 12, 13: thread list --waiting, threadView.waiting, thread-waiting ----
  await it('W1a thread list --waiting lists owed turns routed to the supervisor and open handoffs', () => {
    const { T: TS } = F.thread('The supervisor has this');
    F.handAfter('owner', { type: 'turn', thread: TS, text: 'and a second turn', routed_to: 'supervisor' });
    const { T: TH } = F.thread('Handed over');
    after(() => F.writerTurn('responder', TH, 0));
    F.run(['send', 'supervisor', 'needs a ticket', '--kind', 'handoff', '--thread', TH], RESPONDER);
    const w = F.sup(['thread', 'list', '--waiting']);
    assert.match(w, new RegExp(`^${TS} \\[open, waiting on the supervisor\\]`, 'm'));
    assert.match(w, new RegExp(`^${TH} \\[open, waiting on the supervisor`, 'm'), 'an open handoff names it');
  });
  await it('W1b thread list --waiting marks the threads the responder has "the responder has it"', () => {
    const { T } = F.thread('The responder has this');
    assert.match(F.sup(['thread', 'list', '--waiting']), new RegExp(`^${T} \\[open, the responder has it\\]`, 'm'));
  });
  await it('W1c the supervisor\'s rows and --json leave out a thread the responder has, and one whose turn the responder answered', () => {
    const { T } = F.thread('The responder has this, alone');
    const { T: TA } = F.thread('The responder answered this');
    after(() => F.writerTurn('responder', TA, 0));
    const rows = F.sup(['thread', 'list', '--waiting']).split('\n');
    assert.ok(!rows.some((l) => l.startsWith(T) && /waiting on the supervisor/.test(l)), 'not as the supervisor\'s');
    assert.ok(!rows.some((l) => l.startsWith(TA)), 'answered: not listed at all');
    const ids = JSON.parse(F.sup(['thread', 'list', '--waiting', '--json'])).map((x) => x.id);
    assert.ok(!ids.includes(T) && !ids.includes(TA), '--json: the supervisor\'s only');
  });
  await it('W2a threadView.waiting follows routed_to: a responder turn does not answer a turn routed to the supervisor', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 2 * MIN, 'supervisor');
    F.writerTurn('responder', T, MIN);
    assert.equal(F.show(T).waiting, 'supervisor');
  });
  await it('W2b threadView.waiting: an owed turn routed to the responder waits on it, and its answer gives the owner the move', () => {
    const { T } = F.thread('Responder owed');
    assert.equal(F.show(T).waiting, 'responder');
    after(() => F.writerTurn('responder', T, 0));
    assert.equal(F.show(T).waiting, 'owner');
  });
  await it('W2c thread-waiting fires for an owed turn routed to the supervisor (10 min)', () => {
    const TS = oldThread(30 * MIN);
    F.ownerTurn(TS, 11 * MIN, 'supervisor');
    F.writerTurn('responder', TS, 2 * MIN);
    const TR = oldThread(30 * MIN);
    F.writerTurn('responder', TR, 20 * MIN);
    F.ownerTurn(TR, 11 * MIN, 'responder');
    assert.ok(F.metrics().some((f) => f.kind === 'thread-waiting' && f.subject === TS), 'the supervisor\'s owed turn');
    void TR;
  });
  const unrouted = (T, agoMs) => F.hand('owner', { type: 'turn', thread: T, text: `an unrouted turn (${agoMs / MIN} min)` }, agoMs);
  await it('U1 an owed turn with no route (an older kit\'s) is listed as waiting on the supervisor', () => {
    const T = oldThread(30 * MIN);
    unrouted(T, 11 * MIN);
    assert.match(F.sup(['thread', 'list', '--waiting']), new RegExp(`^${T} \\[open, waiting on the supervisor\\]`, 'm'));
  });
  await it('U2 an owed turn with no route raises thread-waiting at 10 minutes', () => {
    const T = oldThread(30 * MIN);
    unrouted(T, 11 * MIN);
    assert.ok(F.metrics().some((f) => f.kind === 'thread-waiting' && f.subject === T));
  });
  await it('W1d an overdue thread the responder has is marked "· overdue" in the supervisor\'s list', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 4 * MIN);
    assert.match(F.sup(['thread', 'list', '--waiting']), new RegExp(`^${T} \\[open, the responder has it · overdue\\]`, 'm'));
  });
  await it('W2d thread-waiting never fires for an owed turn routed to the responder', () => {
    const TR = oldThread(30 * MIN);
    F.writerTurn('responder', TR, 20 * MIN);
    F.ownerTurn(TR, 11 * MIN, 'responder');
    assert.ok(!F.metrics().some((f) => f.kind === 'thread-waiting' && f.subject === TR));
  });

  // ---- done-when 5: the findings ----
  // the supervisor's thread ask as the kit would have written it, and the open responder-overdue (shared: test/lib/kit-1208-responder-routing.mjs)
  const { overdueIn } = findings(F);
  const owedLong = () => { const T = oldThread(30 * MIN); F.ownerTurn(T, 4 * MIN); return T; };
  await it('M1a responder-overdue (high): a turn routed to the responder owed past 3 minutes', () => {
    assert.equal(overdueIn(owedLong())?.severity, 'high');
  });
  await it('M1b responder-overdue clears once the responder answers', () => {
    const T = owedLong();
    after(() => F.writerTurn('responder', T, 0));
    assert.equal(overdueIn(T), undefined);
  });
  await it('M1c responder-overdue clears once the supervisor answers', () => {
    const T = owedLong();
    F.sup(['thread', 'reply', T, '--', 'on it']);
    assert.equal(overdueIn(T), undefined);
  });
  await it('M1d responder-overdue clears once its thread is resolved', () => {
    const T = owedLong();
    F.owner(['thread', 'resolve', T]);
    assert.equal(overdueIn(T), undefined);
  });
  await it('M1e responder-overdue (high): a pending responder turn in an open thread with nothing after it for 10 minutes', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    F.writerTurn('responder', T, 11 * MIN, { pending: true });
    assert.equal(overdueIn(T)?.severity, 'high');
  });
  await it('M1f a pending turn with something after it raises none', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    F.writerTurn('responder', T, 11 * MIN, { pending: true });
    F.writerTurn('responder', T, 1000);
    assert.equal(overdueIn(T), undefined);
  });
  await it('M2a responder-down (medium): settings.responder on and its window missing', () => {
    try { F.down(); assert.equal(F.finding('responder-down')?.severity, 'medium'); } finally { F.up(); }
  });
  await it('M2b responder-down (medium): its pane runs only a shell', () => {
    try { F.shell(); assert.equal(F.finding('responder-down')?.severity, 'medium'); } finally { F.up(); }
  });
  await it('M2c no responder-down while settings.responder is off', () => {
    try { setResponder(false); F.down(); assert.equal(F.finding('responder-down'), undefined); } finally { setResponder(true); F.up(); }
  });
  await it('M2d responder-stuck (medium) names the line; no responder-down then', () => {
    try {
      F.up({ banner: 'Do you want to proceed?' });
      const s = F.finding('responder-stuck');
      assert.equal(s?.severity, 'medium');
      assert.match(s.detail, /Do you want to proceed\?/, 'names the line');
      assert.equal(F.finding('responder-down'), undefined);
    } finally { F.up(); }
  });

  await it('M2e responder-stuck (medium) for a dialog the kit reads that PANE_WAITS doesn\'t, naming its line', () => {
    try {
      F.up({ banner: 'Enter to confirm · Esc to cancel' });
      const s = F.finding('responder-stuck');
      assert.equal(s?.severity, 'medium');
      assert.match(s.detail, /Enter to confirm/);
    } finally { F.up(); }
  });
});
