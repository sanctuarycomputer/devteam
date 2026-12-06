// Responder routing (kit-104; fast-threads.md §Routing, the spine's Routing): an owner's turn is
// routed once, when it is written, and routed_to is stored on the turn. The supervisor takes its own
// questions' threads and threads on an open question or an uncorrected decision or act; it takes
// every turn while the responder is off, gone, at a shell, stuck or overdue; the responder takes
// the rest. A turn routed to the responder is typed into its pane only when it is idle, else queued.
// wait, thread list --waiting, threadView.waiting, the findings and the accounts tick's nudge all
// read routed_to; nothing recomputes it.
// Run: node --test test/responder-routing.test.mjs (tmux, on a private TMUX_TMPDIR). wait's cases are
// test/responder-routing.wait.test.mjs; the fixture both use is test/lib/responder-routing.mjs.
// kit-1208: a reply's answering line (Y, Z); the parts' start is test/lib/kit-1208-responder-routing.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIN, SUP, RESPONDER, NO_TMUX } from './lib/responder-routing.mjs';
import { findings } from './lib/kit-1208-responder-routing.mjs';
import { start } from './lib/kit-1208-responder-routing.mjs';

test('responder routing (kit-104): Y, Z', { skip: NO_TMUX, timeout: 280000 }, async (t) => {
  const { F, only, it, setResponder, call, ask, inboxAsk, routed, queue, oldThread, after } = start(t);
  // the findings section's helpers (shared: test/lib/kit-1208-responder-routing.mjs)
  const { inboxQuestion, overdueIn } = findings(F);
  // ---- done-when 3, 6: a reply's answering line names only the turns its writer answers (task-1 review F2) ----
  await it('Y1 thread reply prints answering only for the turns its writer answers: the responder\'s never names a turn routed to the supervisor', () => {
    const T = oldThread(30 * MIN);
    const U = F.ownerTurn(T, MIN, 'supervisor');
    const r = F.run(['thread', 'reply', T, '--', 'the responder adds a note'], RESPONDER);
    assert.equal(r.status, 0, r.err);
    assert.ok(!r.err.includes(`answering ${U}`), `the responder's reply: ${r.err}`);
    const s = after(() => F.run(['thread', 'reply', T, '--', 'the supervisor answers'], SUP));
    assert.equal(s.status, 0, s.err);
    assert.match(s.err, new RegExp(`answering ${U}`), 'the supervisor\'s reply answers it');
  });
  await it('Z1 thread ask prints answering for each owed turn its question answers, as thread reply does (final-1b F1)', () => {
    const T = oldThread(30 * MIN);
    const U = F.ownerTurn(T, 4 * MIN, 'responder', 'queued');
    const r = after(() => F.run(['thread', 'ask', T, '--question', 'Which one?', '--goal', F.goal, '--stake', '1', '--urgency', '1'], SUP));
    assert.equal(r.status, 0, r.err);
    assert.match(r.err, new RegExp(`^answering ${U}: "an earlier turn`, 'm'), `the question answers the responder's owed turn, and says so: ${r.err}`);
  });
  await it('Z2 the responder\'s pending promise outlives the supervisor\'s own question and its answer inside 10 minutes: its follow-up is taken (final-1 F2)', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    const P = F.writerTurn('responder', T, 5 * MIN, { pending: true });
    after(() => ask(T));
    const a = after(() => F.say(T, 'Teal'));
    assert.equal(a.line.routed_to, 'supervisor', 'the answer to its question is the supervisor\'s');
    after(() => F.sup(['thread', 'reply', T, '--', 'Teal it is']));
    assert.equal(F.show(T).waiting, 'owner');
    const r = after(() => F.run(['thread', 'reply', T, '--', 'the follow-up I promised'], RESPONDER));
    assert.equal(r.status, 0, `the promise ${P} is still the responder's to keep: ${r.err}`);
  });
  await it('Z5 a supervisor reply after the promise went overdue settles it, even in its own question\'s exchange: the overdue clears and the responder\'s follow-up is refused (final-2b F1, F2)', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    F.writerTurn('responder', T, 15 * MIN, { pending: true });
    assert.equal(overdueIn(T)?.severity, 'high', 'overdue before the supervisor takes it');
    after(() => ask(T));
    after(() => F.say(T, 'Teal'));
    after(() => F.sup(['thread', 'reply', T, '--', 'Teal it is, and the promised work is done']));
    assert.equal(overdueIn(T), undefined, 'the supervisor took it');
    const r = after(() => F.run(['thread', 'reply', T, '--', 'a late follow-up'], RESPONDER));
    assert.notEqual(r.status, 0, 'refused: one reply to the promise');
    assert.match(r.err, /the supervisor has answered this/);
  });
  await it('Z3 a pending promise the supervisor answers directly, inside 10 minutes, is settled: no responder-overdue, and the responder\'s follow-up is refused', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    F.writerTurn('responder', T, 5 * MIN, { pending: true });
    after(() => F.sup(['thread', 'reply', T, '--', 'I have it']));
    assert.equal(overdueIn(T), undefined);
    const r = after(() => F.run(['thread', 'reply', T, '--', 'a late follow-up'], RESPONDER));
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /the supervisor has answered this/);
  });
  await it('Z6 after the supervisor\'s thread ask answered the responder\'s turn, the owner\'s answer to the question doesn\'t lift the responder\'s guard; owner words routed to it do (final-3b F2, final-3 F3)', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, MIN, 'responder', 'typed');
    after(() => ask(T));
    const a = after(() => F.say(T, 'Teal'));
    assert.equal(a.line.routed_to, 'supervisor');
    const r = after(() => F.run(['thread', 'reply', T, '--', 'a second reply to the first turn'], RESPONDER));
    assert.notEqual(r.status, 0, `refused: the supervisor's question answered that turn: ${r.out}`);
    assert.match(r.err, /the supervisor has answered this/);
    after(() => F.ownerTurn(T, 0, 'responder', 'typed'));
    const ok = after(() => F.run(['thread', 'reply', T, '--', 'on the new words'], RESPONDER));
    assert.equal(ok.status, 0, ok.err);
  });
  await it('Z7 a supervisor reply that closes the responder\'s open promise says so: taking over <u-id>; a reply with none open says nothing (final-3 F2, final-3b F1)', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    const P = F.writerTurn('responder', T, 5 * MIN, { pending: true });
    const s = after(() => F.run(['thread', 'reply', T, '--', 'I have it from here'], SUP));
    assert.equal(s.status, 0, s.err);
    assert.match(s.err, new RegExp(`^taking over ${P}: "responder's turn"`, 'm'), s.err);
    const again = after(() => F.run(['thread', 'reply', T, '--', 'and done'], SUP));
    assert.doesNotMatch(again.err, /taking over/);
  });
  // kit-794: the owner's answer to the supervisor's thread ask through the Inbox (no turn)
  await it('Z8a the responder\'s pending promise outlives the supervisor\'s own question answered from the Inbox, as in the thread (Z2): its follow-up is taken (kit-794)', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    const P = F.writerTurn('responder', T, 5 * MIN, { pending: true });
    const Q = after(() => ask(T));
    after(() => F.owner(['answer', Q, 'Teal']));
    after(() => F.sup(['thread', 'reply', T, '--', 'Teal it is']));
    const r = after(() => F.run(['thread', 'reply', T, '--', 'the follow-up I promised'], RESPONDER));
    assert.equal(r.status, 0, `the promise ${P} is still the responder's to keep: ${r.err}`);
  });
  await it('Z8b the supervisor\'s reply to an Inbox answer says nothing of taking over the promise (kit-794)', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    F.writerTurn('responder', T, 5 * MIN, { pending: true });
    const Q = after(() => ask(T));
    after(() => F.owner(['answer', Q, 'Teal']));
    const s = after(() => F.run(['thread', 'reply', T, '--', 'Teal it is'], SUP));
    assert.equal(s.status, 0, s.err);
    assert.doesNotMatch(s.err, /taking over/, 'its reply answers the Inbox answer, not the promise');
  });
  await it('Z9 a promise left open by an Inbox-answered question raises responder-overdue past 10 minutes (kit-794)', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    const P = F.writerTurn('responder', T, 15 * MIN, { pending: true });
    const Q = inboxQuestion(T, 14 * MIN);
    F.hand('owner', { type: 'question', op: 'set', id: Q, answer: 'Teal' }, 13 * MIN);
    F.writerTurn('supervisor', T, 12 * MIN);
    const late = overdueIn(T);
    assert.equal(late?.severity, 'high', 'unkept past 10 minutes');
    assert.match(late.detail, new RegExp(P));
  });
  await it('Z10 only the reply to the Inbox answer is in its exchange: the supervisor\'s next one, answering nothing owed, takes the promise over (kit-794)', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    const P = F.writerTurn('responder', T, 5 * MIN, { pending: true });
    const Q = after(() => ask(T));
    after(() => F.owner(['answer', Q, 'Teal']));
    after(() => F.sup(['thread', 'reply', T, '--', 'Teal it is']));
    const s = after(() => F.run(['thread', 'reply', T, '--', 'and the promised work is done'], SUP));
    assert.equal(s.status, 0, s.err);
    assert.match(s.err, new RegExp(`^taking over ${P}:`, 'm'));
    const r = after(() => F.run(['thread', 'reply', T, '--', 'a late follow-up'], RESPONDER));
    assert.notEqual(r.status, 0, 'refused: one reply to the promise');
    assert.match(r.err, /the supervisor has answered this/);
  });
  await it('Z11 a supervisor reply while its question is still unanswered takes the promise over, and the Inbox answer after it doesn\'t give it back (kit-794)', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    const P = F.writerTurn('responder', T, 5 * MIN, { pending: true });
    const Q = after(() => ask(T));
    const s = after(() => F.run(['thread', 'reply', T, '--', 'I have it meanwhile'], SUP));
    assert.match(s.err, new RegExp(`^taking over ${P}:`, 'm'));
    after(() => F.owner(['answer', Q, 'Teal']));
    const r = after(() => F.run(['thread', 'reply', T, '--', 'a late follow-up'], RESPONDER));
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /the supervisor has answered this/);
  });
  await it('Z12 an answer recorded from an owner\'s turn (--from-turn) counts once: the reply that turn got closes the exchange, and the next one takes the promise over (kit-794)', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    const P = F.writerTurn('responder', T, 5 * MIN, { pending: true });
    const Q = after(() => ask(T));
    const a = after(() => F.say(T, 'Teal'));
    after(() => F.sup(['thread', 'reply', T, '--', 'Teal it is']));
    after(() => F.sup(['answer', Q, 'Teal', '--from-turn', a.U]));
    const s = after(() => F.run(['thread', 'reply', T, '--', 'and the promised work is done'], SUP));
    assert.match(s.err, new RegExp(`^taking over ${P}:`, 'm'), s.err);
  });
  await it('Z13 an answer recorded from the supervisor\'s chat (--from-chat) keeps the promise open as an Inbox one does (kit-794)', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    F.writerTurn('responder', T, 15 * MIN, { pending: true });
    const Q = inboxQuestion(T, 14 * MIN);
    F.hand('owner', { type: 'question', op: 'set', id: Q, answer: 'Teal', channel: 'chat', said: 'Teal' }, 13 * MIN);
    F.writerTurn('supervisor', T, 12 * MIN);
    assert.equal(overdueIn(T)?.severity, 'high');
  });
  await it('Z14 only the owner\'s answer counts: a question the supervisor withdrew leaves its next reply answering nothing owed, and that takes the promise over (kit-794)', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    const P = F.writerTurn('responder', T, 5 * MIN, { pending: true });
    const Q = after(() => ask(T));
    after(() => F.sup(['withdraw', Q, '--reason', 'no longer needed']));
    const s = after(() => F.run(['thread', 'reply', T, '--', 'I have it from here'], SUP));
    assert.match(s.err, new RegExp(`^taking over ${P}:`, 'm'), s.err);
  });
  await it('Z4 a pending promise before a resolve raises no responder-overdue after a reopen with no words (final-1b F2)', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 20 * MIN);
    F.writerTurn('responder', T, 11 * MIN, { pending: true });
    F.owner(['thread', 'resolve', T]);
    after(() => F.owner(['thread', 'reopen', T]));
    assert.equal(overdueIn(T), undefined);
  });
});
