// kit-109: a thread about a live session's work goes straight to that session, which replies in it.
// This part of its session-bound threads test (kit-1208's split of test/session-threads.test.mjs) holds
// done-when 6 (session-overdue and thread-turn-unbound: S6a2-S6i2 but S6h and S6j) and S2f, which
// reads S6b's finding. M's merge and its thread tm (S2c) and tg (before S3d) are replayed first.
// The world every part builds is test/lib/kit-1208-session-threads.mjs's world(F). Run with TMUX unset
// (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { W, X, M, Y, A, FEAT, P, PLANNER, NO_TMUX, MIN, item, month, fixture, world, mergeM } from './lib/kit-1208-session-threads.mjs';

test("kit-109 session-bound threads: session-overdue and thread-turn-unbound (S6*, S2f)", { skip: NO_TMUX, timeout: 600000 }, async (t) => {
  const F = fixture('session-threads-overdue');
  t.after(() => F.done());
  const { tw } = world(F);
  // S1h (the routing part) closes A's asking window before every later case
  F.kill(A);
  // made before S1c in the whole test
  const tp = F.newThread(item(`planner:${FEAT}`));
  // made before S3d in the whole test
  const tg = F.newThread(item(`goal:${F.goal}`));
  // S2c's merge of M, its merge act, and M's ticket thread (S6k, S6g read it)
  mergeM(F);

  // ---- done-when 6: session-overdue and thread-turn-unbound
  // Y's ticket thread is S6h's; this one binds to Y through a preview it offered
  const overdue = (w) => F.findings('session-overdue').filter((x) => x.subject === w);
  F.preview('slow-heron', Y);
  const ty = F.newThread(JSON.stringify({ kind: 'preview', name: 'slow-heron' }), 'y, the slow one');
  await t.test('S6a2: an owner turn routed to Y and owed 4 min raises no session-overdue', () => {
    F.hand('owner', { type: 'turn', thread: ty.T, text: 'four minutes ago', routed_to: 'session', routed_session: Y }, 4 * MIN);
    assert.deepEqual(overdue(Y), []);
  });
  let u6 = null;
  await t.test('S6a: session-overdue (high), one per session, subject Y, naming the turn owed past 5 min', () => {
    u6 = F.hand('owner', { type: 'turn', thread: ty.T, text: 'still there?', routed_to: 'session', routed_session: Y }, 6 * MIN);
    const f = overdue(Y);
    assert.ok(f.length === 1 && f[0].severity === 'high' && JSON.stringify(f[0]).includes(u6), JSON.stringify(f));
  });
  await t.test('S6k: a merged session with a turn routed to it owed 6 min: the finding still names the turn (liveness not required)', () => {
    const tm = JSON.parse(F.sup(['thread', 'list', '--json'])).find((x) => x.subject?.ref === `ticket:${M}`);
    const u = F.hand('owner', { type: 'turn', thread: tm.id, text: 'did it land?', routed_to: 'session', routed_session: M }, 6 * MIN);
    assert.ok(overdue(M).some((x) => JSON.stringify(x).includes(u)), JSON.stringify(overdue(M)));
  });
  let tpend = null;
  let pend6 = null;
  await t.test("S6b: the planner's pending turn, the last in its thread, with nothing after it for 10 min", () => {
    F.preview('calm-finch', P);
    tpend = F.hand('owner', { type: 'thread', title: 'pricing page', subject: { kind: 'preview', name: 'calm-finch' } }, 13 * MIN);
    // its owner turn answered by the planner's own pending reply, so only the pending rule can fire
    F.hand('owner', { type: 'turn', thread: tpend, text: 'the pricing page?', routed_to: 'session', routed_session: P }, 12 * MIN);
    const pend = pend6 = F.hand(P, { type: 'turn', thread: tpend, text: 'on it', pending: true }, 11 * MIN, `${P}-${month()}.jsonl`);
    const turns = JSON.parse(F.sup(['thread', 'show', tpend, '--json'])).turns;
    assert.equal(turns[turns.length - 1]?.id, pend, 'the pending turn is the last in its thread');
    assert.ok(overdue(P).some((x) => JSON.stringify(x).includes(pend)), `session-overdue names the pending turn: ${JSON.stringify(overdue(P))}`);
  });
  await t.test("S2f: while the planner's session-overdue is open, its planner thread goes to the responder", () => {
    const o = F.lineOf(F.say(tp.T, 'and the tiers?'));
    assert.deepEqual([o.routed_to, o.routed_session], ['responder', undefined]);
  });
  await t.test("S6c: while Y's is open, Y's threads go to the responder", () => {
    assert.equal(F.lineOf(F.say(ty.T, 'any news?')).routed_to, 'responder');
  });
  await t.test("S6d: while open, another session's threads still go to it", () => {
    assert.equal(F.lineOf(F.say(tw.T, 'and W?')).routed_session, W);
  });
  await t.test("S6e: the supervisor's reply clears Y's, and Y's next owner turn routes to Y again", () => {
    F.sup(['thread', 'reply', ty.T, 'The worker is busy; it ships today']);
    assert.deepEqual(overdue(Y), []);
    assert.equal(F.lineOf(F.say(ty.T, 'thanks, Y?')).routed_session, Y);
  });
  await t.test("S6f: the planner's own reply clears its finding", () => {
    const r = F.run(F.old, ['thread', 'reply', tpend, 'Two tiers, done', '--re', pend6], PLANNER());
    assert.match(r.out, /^u-/, r.err);
    assert.deepEqual(overdue(P), []);
  });
  await t.test("S6g: resolving the thread clears it", () => {
    const tm = JSON.parse(F.sup(['thread', 'list', '--json'])).find((x) => x.subject?.ref === `ticket:${M}`);
    F.owner(['thread', 'resolve', tm.id], F.OWN);
    assert.deepEqual(overdue(M), []);
  });
  await t.test('S6i: thread-turn-unbound (medium) flags a hand-written session turn in an unbound thread', () => {
    assert.deepEqual(F.findings('thread-turn-unbound'), [], 'none before');
    const u = F.freshHand(W, { type: 'turn', thread: tg.T, text: 'hand-written' }, MIN, `${W}.jsonl`);
    const f = F.findings('thread-turn-unbound');
    assert.ok(f.length === 1 && f[0].severity === 'medium' && JSON.stringify(f[0]).includes(u), JSON.stringify(f));
  });
  await t.test("S6i2: a hand-written session turn in another session's thread answers nothing there: the owner's turn routed to X stays X's", () => {
    F.preview('dark-otter', X);
    const T = F.freshHand('owner', { type: 'thread', title: 'dark mock', subject: { kind: 'preview', name: 'dark-otter' } }, 3 * MIN);
    const ux = F.freshHand('owner', { type: 'turn', thread: T, text: 'make it darker', routed_to: 'session', routed_session: X }, 2 * MIN);
    const u = F.freshHand(W, { type: 'turn', thread: T, text: 'done, darker' }, MIN, `${W}.jsonl`);
    assert.ok(F.findings('thread-turn-unbound').some((x) => JSON.stringify(x).includes(u)), 'flagged');
    const v = JSON.parse(F.sup(['thread', 'show', T, '--json']));
    assert.ok(v.waiting === 'session' && v.with === X, `still X's: ${v.waiting} ${v.with}`);
    assert.match(F.sup(['thread', 'list', '--waiting']), new RegExp(`${T} \\[open, the agent on ${X} has it`), `${ux} still owed to X`);
  });
});
