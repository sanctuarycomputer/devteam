// kit-109: a thread about a live session's work goes straight to that session, which replies in it.
// This part of its session-bound threads test (kit-1208's split of test/session-threads.test.mjs) holds
// done-when 4's S3j, S3k, S6j and S7a: what a session's reply answers, and who a thread waits on.
// S4a-S4f are the replies part's.
// The world every part builds is test/lib/kit-1208-session-threads.mjs's world(F). Run with TMUX unset
// (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { W, A, WORKER, NO_TMUX, fixture, world } from './lib/kit-1208-session-threads.mjs';

test("kit-109 session-bound threads: authority stays with the supervisor: what a session's reply answers (S3j, S3k, S6j, S7a)", { skip: NO_TMUX, timeout: 600000 }, async (t) => {
  const F = fixture('session-threads-answers');
  t.after(() => F.done());
  const { tw } = world(F);
  // S1h (the routing part) closes A's asking window before every later case
  F.kill(A);

  // a message id as the kit writes one, for a hand-written line
  const mid = (by, ago) => `m-${new Date(Date.now() - ago).toISOString().replace(/[-:.Z]/g, '').replace('T', '-')}-${by}`;
  await t.test("S3j: two owner turns routed to W, then W's one reply answers both (printed) and the owner moves next", () => {
    F.preview('calm-otter', W);
    const { T, U } = F.newThread(JSON.stringify({ kind: 'preview', name: 'calm-otter' }), 'first ask');
    const U2 = F.say(T, 'and a second');
    assert.deepEqual([F.lineOf(U).routed_session, F.lineOf(U2).routed_session], [W, W]);
    const r = F.run(F.old, ['thread', 'reply', T, 'Both done'], WORKER(W));
    const v = JSON.parse(F.owner(['thread', 'show', T, '--json']));
    assert.ok(r.err.includes(`answering ${U}:`) && r.err.includes(`answering ${U2}:`) && v.waiting === 'owner', `${r.err} / waiting ${v.waiting}`);
    F.owner(['thread', 'resolve', T], F.OWN);
  });
  await t.test("S3k: W's turn never answers an owner turn with no route (an older kit's), and with nothing routed to W it needs a ref (contract-1 F3)", () => {
    F.preview('bold-otter', W);
    const { T } = F.newThread(JSON.stringify({ kind: 'preview', name: 'bold-otter' }), 'routed');
    F.run(F.old, ['thread', 'reply', T, 'On it'], WORKER(W));
    const old = F.hand('owner', { type: 'turn', thread: T, text: 'from an older kit' }, 0);
    const before = F.logSizes();
    const r = F.run(F.old, ['thread', 'reply', T, 'mine?'], WORKER(W));
    assert.match(`${r.err}${r.out}`, /nothing in t-\S+ is waiting on you/);
    assert.equal(F.logSizes(), before, 'nothing written');
    F.hand(W, { type: 'turn', thread: T, text: 'by hand' }, 0, `${W}.jsonl`);
    const v = JSON.parse(F.owner(['thread', 'show', T, '--json']));
    assert.ok(v.waiting === 'supervisor' && F.sup(['thread', 'list', '--waiting']).includes(`${T} [open, waiting on the supervisor`), `${old} still the supervisor's: ${v.waiting}`);
    F.owner(['thread', 'resolve', T], F.OWN);
  });
  await t.test("S6j: W's turn with no refs is refused while its own handoff is open (a handoff never solicits a session's turn)", () => {
    F.preview('swift-otter', W);
    const { T } = F.newThread(JSON.stringify({ kind: 'preview', name: 'swift-otter' }), 'can you merge it?');
    F.run(F.old, ['thread', 'reply', T, 'Passed to the supervisor'], WORKER(W));
    F.hand(W, { type: 'message', id: mid(W, 200), to: 'supervisor', kind: 'handoff', text: 'The owner asks to merge it', re: null, sha: null, ticket: null, thread: T }, 200, `${W}.jsonl`);
    const before = F.logSizes();
    const r = F.run(F.old, ['thread', 'reply', T, 'any news?'], WORKER(W));
    assert.match(`${r.err}${r.out}`, /nothing in t-\S+ is waiting on you/);
    assert.equal(F.logSizes(), before, 'nothing written');
    F.owner(['thread', 'resolve', T], F.OWN);
  });
  await t.test('S7a: thread list --waiting marks a session-routed turn "<session> has it"', () => {
    // its own thread: the oldest owed turn decides, and tw still holds turns the responder has (S2)
    F.preview('quick-otter', W);
    const { T } = F.newThread(JSON.stringify({ kind: 'preview', name: 'quick-otter' }), 'one more');
    const v = JSON.parse(F.owner(['thread', 'show', T, '--json']));
    assert.deepEqual([v.waiting, v.with], ['session', W]);
    assert.match(F.sup(['thread', 'list', '--waiting']), new RegExp(`${T} \\[open, the agent on ${W} has it`));
  });

});
