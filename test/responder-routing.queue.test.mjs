// Responder routing (kit-104; fast-threads.md §Routing, the spine's Routing): an owner's turn is
// routed once, when it is written, and routed_to is stored on the turn. The supervisor takes its own
// questions' threads and threads on an open question or an uncorrected decision or act; it takes
// every turn while the responder is off, gone, at a shell, stuck or overdue; the responder takes
// the rest. A turn routed to the responder is typed into its pane only when it is idle, else queued.
// wait, thread list --waiting, threadView.waiting, the findings and the accounts tick's nudge all
// read routed_to; nothing recomputes it.
// Run: node --test test/responder-routing.test.mjs (tmux, on a private TMUX_TMPDIR). wait's cases are
// test/responder-routing.wait.test.mjs; the fixture both use is test/lib/responder-routing.mjs.
// kit-1208: R7 (responder-overdue) and D1–D2 (busy: queued); the parts' start is test/lib/kit-1208-responder-routing.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIN, NO_TMUX } from './lib/responder-routing.mjs';
import { start } from './lib/kit-1208-responder-routing.mjs';

test('responder routing (kit-104): R7, D1–D2', { skip: NO_TMUX, timeout: 280000 }, async (t) => {
  const { F, only, it, setResponder, call, ask, inboxAsk, routed, queue, oldThread, after } = start(t);
  // ---- done-when 1, 2, 3, 10, 11 (continued): an open responder-overdue, and busy ----
  await it('R7d an open responder-overdue (its pending turn with nothing after it for 10 minutes): supervisor', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    F.writerTurn('responder', T, 11 * MIN, { pending: true });
    const { U } = F.thread('After a stalled pending');
    assert.equal(routed(U), 'supervisor');
  });
  await it('R7a an open responder-overdue (a responder turn owed past 3 minutes): supervisor', () => {
    const { T } = F.thread('Overdue');
    F.ownerTurn(T, 4 * MIN);
    const { U } = F.thread('After an overdue');
    assert.equal(routed(U), 'supervisor');
  });
  await it('R7b a turn the supervisor answered never keeps it open: responder', () => {
    const { T } = F.thread('Overdue, then answered');
    F.ownerTurn(T, 4 * MIN);
    F.sup(['thread', 'reply', T, '--', 'I have it']);
    const { U } = F.thread('After the supervisor answered');
    assert.equal(routed(U), 'responder');
  });
  await it('R7c a turn in a thread resolved after it never keeps it open, even after a reopen: responder', () => {
    const { T } = F.thread('Resolved after');
    F.ownerTurn(T, 4 * MIN);
    F.owner(['thread', 'resolve', T]);
    F.owner(['thread', 'reopen', T]);
    const { U } = F.thread('After the resolve and reopen');
    assert.equal(routed(U), 'responder');
  });

  await it('D1a busy (a typed turn still owed): delivered queued, "the responder is busy; it takes this next"', () => {
    const { T } = F.thread('Busy');
    F.ownerTurn(T, 20000, 'responder', 'typed');
    const q = F.say(T, 'queued words');
    assert.deepEqual([q.line.routed_to, q.line.delivered], ['responder', 'queued']);
  });
  await it('D1w a queued turn prints "the responder is busy; it takes this next"', () => {
    const { T } = F.thread('Busy, words');
    assert.equal(F.say(T, 'queued, its words').said, 'the responder is busy; it takes this next');
  });
  await it('D1b a queued turn is typed into neither pane', () => {
    const { T } = F.thread('Busy, untyped');
    F.ownerTurn(T, 20000, 'responder', 'typed');
    F.say(T, 'queued, untyped');
    assert.ok(F.stays(F.typed, /queued, untyped/), 'not into the responder');
    assert.ok(!/queued, untyped/.test(F.P.typed()), 'nor into the supervisor');
  });
  await it('D1c a queued turn is listed by thread list --waiting --responder', () => {
    const { T } = F.thread('Busy, listed');
    F.ownerTurn(T, 20000, 'responder', 'typed');
    const q = F.say(T, 'queued, listed');
    assert.match(queue(), new RegExp(`^${q.U} in ${T} `, 'm'));
  });
  await it('D2a busy (its own newest turn pending, 2 minutes old): queued', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    F.writerTurn('responder', T, 2 * MIN, { pending: true });
    assert.equal(F.say(T, 'while pending').line.delivered, 'queued');
  });
  await it('D2b queued turns never make it busy: typed', () => {
    const T = oldThread(30 * MIN);
    F.writerTurn('responder', T, 20 * MIN);
    F.ownerTurn(T, 30000, 'responder', 'queued');
    const s = F.say(T, 'idle again');
    assert.deepEqual([s.line.routed_to, s.line.delivered, s.said], ['responder', 'typed', 'sent to the responder']);
  });
});
