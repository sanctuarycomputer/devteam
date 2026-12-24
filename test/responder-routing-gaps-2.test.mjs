// kit-1604: the rest of the responder and routing leftovers (kit-1527 did gaps 2, 6 and 7).
// R1 threadAnswersUnbound names who really wrote a turn that isn't the owner's. R3 the supervisor's
// thread show doesn't mark a turn the responder or a session has as picked up. R5 an open handoff
// sends the owner's next turn there to the supervisor. R8 a note handed to the supervisor waits on it
// until its own reply. R9 (G13) a goal-met No is asked again only once a ticket naming it
// has merged. R2 a prompt line under the last input box is a dialog, whatever prompt words stand above it.
// Run: node --test test/responder-routing-gaps-2.test.mjs (tmux, on the fixtures' own sockets).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MIN, RESPONDER, NO_TMUX } from './lib/responder-routing.mjs';
import { start } from './lib/kit-1208-responder-routing.mjs';
import { goalMove, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { X, WORKER, item, fixture as sessionFixture } from './lib/kit-1208-session-threads.mjs';

const RULE = '─'.repeat(40);

test('responder routing gaps 2 (kit-1604)', { skip: NO_TMUX, timeout: 280000 }, async (t) => {
  const { F, it, routed, oldThread, after, call } = start(t);
  const working = (T) => {
    const f = path.join(F.old, 'docs/devteam/run/thread-working.json');
    return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8'))[T] : undefined;
  };

  await it('R1 a line citing a turn that is not the owner\'s: the finding names who wrote it', () => {
    const T = oldThread(30 * MIN);
    for (const [by, words] of [['supervisor', "the supervisor's"], ['responder', "the responder's"], ['x-01-y', "x-01-y's"]]) {
      const U = F.hand(by, { type: 'turn', thread: T, text: 'Not the owner' }, 20 * MIN, by === 'supervisor' ? null : `${by}.jsonl`);
      const A = call('act');
      F.hand('supervisor', { type: 'act', op: 'set', id: A, channel: 'thread', corrected: { turn: U, by: 'owner', why: 'hand-written' } }, 10 * MIN);
      assert.equal(F.finding('thread-answer-unbound', A)?.detail, `recorded from a thread as the owner's words, but it cites a turn that is ${words}, not the owner's`);
    }
  });

  await it('R2 a prompt under the input box, other prompt words above it: stuck, the supervisor takes it', () => {
    try {
      F.up({ banner: `Do you want to proceed with the darker one?\n${RULE}\n❯\n${RULE}\nDo you want to create notes.md?` });
      const { U } = F.thread('A second prompt');
      assert.equal(routed(U), 'supervisor', 'the prompt under the last input box holds the pane');
    } finally { F.up(); }
  });
  await it('R2b two prompt lines above the input box: up, the responder takes it', () => {
    try {
      F.up({ banner: `Do you want to create notes.md?\nDo you want to proceed with the darker one?\n${RULE}\n❯\n${RULE}` });
      const { U } = F.thread('Two prompts in a turn');
      assert.equal(routed(U), 'responder', 'the input box is under both');
    } finally { F.up(); }
  });
  await it('R2c a folder-trust dialog, no input box: stuck, the supervisor takes it', () => {
    try {
      F.up({ banner: 'Quick safety check: is this a project you trust?' });
      const { U } = F.thread('A trust dialog');
      assert.equal(routed(U), 'supervisor', 'a trust dialog holds the pane');
    } finally { F.up(); }
  });

  await it('R3a a turn the responder has: the supervisor\'s show marks nothing, the responder\'s does', () => {
    const { T, U } = F.thread('Shown by both');
    assert.equal(routed(U), 'responder', 'setup');
    F.sup(['thread', 'show', T]);
    assert.equal(working(T), undefined, "the supervisor's show doesn't pick up the responder's turn");
    assert.equal(F.run(['thread', 'show', T], RESPONDER).status, 0);
    assert.deepEqual([working(T)?.by, working(T)?.stage, working(T)?.turn], ['responder', 'picked-up', U]);
  });
  await it('R3b once that turn is overdue it is the supervisor\'s to take: its show marks it', () => {
    const T = oldThread(10 * MIN);
    const U = F.ownerTurn(T, 4 * MIN);
    F.sup(['thread', 'show', T]);
    assert.deepEqual([working(T)?.by, working(T)?.turn], ['supervisor', U]);
  });
  await it('R3c a turn a session has: not marked by the supervisor\'s show, until it is overdue', () => {
    const turn = (T, ago) => F.hand('owner', { type: 'turn', thread: T, text: 'for the worker', routed_to: 'session', routed_session: 'x-01-y' }, ago);
    const T = oldThread(10 * MIN);
    turn(T, 1 * MIN);
    F.sup(['thread', 'show', T]);
    assert.equal(working(T), undefined, "the session's turn");
    const T2 = oldThread(20 * MIN);
    const U2 = turn(T2, 12 * MIN);
    F.sup(['thread', 'show', T2]);
    assert.equal(working(T2)?.turn, U2, 'overdue: its to take');
  });

  await it('R3d a turn the responder has just handed over: the supervisor\'s show marks it', () => {
    const { T, U } = F.thread('Handed over');
    assert.equal(after(() => F.run(['send', 'supervisor', 'Yours: the merge.', '--kind', 'handoff', '--thread', T], RESPONDER)).status, 0);
    F.sup(['thread', 'show', T]);
    assert.deepEqual([working(T)?.by, working(T)?.turn], ['supervisor', U]);
    const T2 = oldThread(10 * MIN);
    F.hand('x-01-y', { type: 'message', id: 'm-20261118-000000101-x-01-y', to: 'supervisor', kind: 'handoff', thread: T2, text: 'Yours: the merge.', re: null, sha: null, ticket: null }, 5 * MIN, 'x-01-y.jsonl');
    F.hand('owner', { type: 'turn', thread: T2, text: 'for the worker', routed_to: 'session', routed_session: 'x-01-y' }, 1 * MIN);
    F.sup(['thread', 'show', T2]);
    assert.equal(working(T2), undefined, "a later turn is still the session's");
  });

  await it('R5a the responder handed a thread over: the owner\'s next turn is the supervisor\'s, until it answers', () => {
    const { T, U } = F.thread('Merge it');
    const other = after(() => F.thread('Another matter')).T;
    assert.equal(after(() => F.run(['thread', 'reply', other, 'Answered.'], RESPONDER)).status, 0);
    assert.equal(routed(U), 'responder', 'no handoff yet');
    const h = after(() => F.run(['send', 'supervisor', 'the owner wants it merged', '--kind', 'handoff', '--thread', T], RESPONDER));
    assert.equal(h.status, 0, h.err);
    const p = after(() => F.run(['thread', 'reply', T, 'Passed to the supervisor: the merge.'], RESPONDER));
    assert.equal(p.status, 0, p.err);
    assert.equal(after(() => F.say(T, 'And do it today')).line.routed_to, 'supervisor', 'the handoff is open');
    assert.equal(after(() => F.say(other, 'One more thing')).line.routed_to, 'responder', 'only in its own thread');
    after(() => F.sup(['thread', 'reply', T, 'Merged.']));
    assert.equal(after(() => F.say(T, 'Thanks. What is next?')).line.routed_to, 'responder', 'the supervisor answered: the handoff is settled');
  });

  // a note handed over ago minutes back, its lines written by hand
  let n = 0;
  const note = (to, at = 'main', o = {}) => {
    const T = F.hand('owner', { type: 'thread', title: 'A note', subject: { kind: 'artifact', slug: 'pricing', at, path: 'index.html', point: { x: ++n, y: 1 } }, ...o }, 30 * MIN - n * 1000);
    F.hand('owner', { type: 'turn', thread: T, text: 'Make it primary' }, 29 * MIN - n * 1000);
    F.hand('owner', { id: T, type: 'thread', op: 'set', handed: { to, at: new Date(Date.now() - 20 * MIN).toISOString(), ...(o.notes ? { pins: [1] } : {}) } }, 20 * MIN);
    return T;
  };
  for (const [name, args] of [['R8a a note handed to the supervisor', ['supervisor']], ['R8b a note whose session\'s worktree is gone', ['plan-gone', 'plan-gone']], ['R8c a notes thread whose session\'s worktree is gone', ['plan-gone', 'plan-gone', { notes: true }]]]) {
    await it(`${name}: the responder's turn leaves it waiting on the supervisor, whose own reply ends that`, () => {
      const T = note(...args);
      F.writerTurn('responder', T, 10 * MIN);
      assert.deepEqual([F.show(T).with ?? 'supervisor', F.show(T).waiting], ['supervisor', 'supervisor'], 'the supervisor never replied');
      F.hand('x-01-y', { type: 'turn', thread: T, text: 'Seen' }, 8 * MIN, 'x-01-y.jsonl');
      assert.equal(F.show(T).waiting, 'supervisor', "nor does a session's turn end it");
      F.writerTurn('supervisor', T, 5 * MIN);
      assert.deepEqual([F.show(T).with, F.show(T).waiting], ['supervisor', 'session']);
    });
  }
});

test('R5b a ticket session handed its thread over: its own turns still go to it', { skip: NO_TMUX, timeout: 120000 }, (t) => {
  const S = sessionFixture('k1604-r5-session');
  t.after(() => S.done());
  S.ticket(X); S.phase(X, 'build'); S.pane(X);
  const { T, U } = S.newThread(item(`ticket:${X}`));
  assert.equal(S.lineOf(U).routed_session, X, 'setup');
  const h = S.run(S.old, ['send', 'supervisor', 'the owner wants it merged', '--kind', 'handoff', '--thread', T], WORKER(X));
  assert.equal(h.status, 0, h.err);
  assert.equal(S.lineOf(S.say(T, 'And the footer?')).routed_session, X, 'the thread is about its work');
});

test('R9 (G13) after a No, asked again only once a ticket naming that No has merged', { timeout: 200000 }, async (t) => {
  const P = project('k1604-r9');
  const G = P.ready('Owner reads it');
  P.feature('ownerread', G);
  P.feature('elsewhere', P.ready('Another goal'));
  P.ticket('ch-01-early', 'ownerread');
  const met = () => P.ask(['--class', 'goal-met', '--goal', G, '--recommendation', 'yes']);
  const names = (id, q) => P.sup(['ticket', 'set', id, '--json', JSON.stringify({ notes: `The fix for ${q}` })]);
  const Q = met();
  const stem = Q.split('-').slice(0, 3).join('-');
  P.owner(['answer', Q, 'No — not on phones yet']);
  await t.test('R9a work in flight when they said No, and an unrelated ticket made since, merge: the re-plan (G18), not asked again', () => {
    P.merge('ch-01-early');
    assert.equal(goalMove(P, G).move, 're-plan-after-no', 'work in flight at the No');
    P.ticket('ch-02-typo', 'ownerread');
    P.merge('ch-02-typo');
    const m = goalMove(P, G);
    assert.equal(m.move, 're-plan-after-no', 'a ticket that does not name the No');
    assert.equal(m.since, P.question(Q).answered_at);
    assert.ok(m.command.includes(`The fix for ${Q}`), 'how a ticket is made its fix');
  });
  await t.test('R9b the fix, in another feature, is in flight: its own move (G16)', () => {
    P.ticket('ch-03-fix', 'elsewhere');
    names('ch-03-fix', stem);
    P.sup(['ticket', 'set', 'ch-03-fix', '--json', JSON.stringify({ title: 'Fix "it" for $HOME `now` \\\\ then' })]);
    assert.equal(goalMove(P, G).via, 'ticket:ch-03-fix');
  });
  let again;
  await t.test('R9c the fix merges: asked again, naming the No and what merged, by a command that runs', () => {
    P.ticket('ch-03-more', 'elsewhere');
    names('ch-03-more', Q);
    P.merge('ch-03-fix');
    assert.equal(goalMove(P, G).via, 'ticket:ch-03-more', 'every fix, not the first');
    const merged = P.merge('ch-03-more');
    const m = goalMove(P, G);
    assert.equal(m.move, 'ask-goal-met');
    assert.equal(m.since, merged);
    assert.equal(m.words, 'Ask you again whether it is met: the fix for your No has merged');
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
    const said = `Asked again after your No on ${Q}. Merged since: Fix it for HOME now  then (ch-03-fix); Ticket ch-03-more (ch-03-more).`;
    assert.equal(m.command, `ask --class goal-met --goal ${G} --recommendation yes --context "${said}"`);
    P.sup(['goal', 'hand-check', G, '--what', 'the phone layout', '--steps', '1. Open it.']);
    again = P.ask(['--class', 'goal-met', '--goal', G, '--recommendation', 'yes', '--context', said]);
    assert.ok(P.question(again).context.includes(said), 'the question the owner reads cites it');
  });
  await t.test('R9d a failed hand check waits for its own fix, in any feature, and one merged before it is none', () => {
    P.owner(['answer', again, 'A hand check failed — the layout stays portrait']);
    assert.equal(goalMove(P, G).move, 'fix-hand-check');
    names('ch-03-fix', again);
    assert.equal(goalMove(P, G).move, 'fix-hand-check', 'merged before that answer');
    P.ticket('ch-04-old', 'elsewhere');
    P.ticket('ch-05-layout', 'elsewhere');
    P.sup(['ticket', 'set', 'ch-04-old', '--json', JSON.stringify({ title: `Fix what ${again} found` })]);
    assert.equal(goalMove(P, G).via, 'ticket:ch-04-old', 'named in its title');
    P.sup(['ticket', 'set', 'ch-04-old', '--json', JSON.stringify({ superseded_by: 'ch-05-layout' })]);
    assert.equal(goalMove(P, G).move, 'fix-hand-check', 'a superseded fix is none');
    P.sup(['ticket', 'set', 'ch-05-layout', '--json', JSON.stringify({ done_when: [`what ${again} found is right`] })]);
    P.merge('ch-05-layout');
    const m = goalMove(P, G);
    assert.equal(m.move, 'ask-goal-met', 'its fix merged');
    assert.deepEqual(m.ref, { kind: 'q', id: again });
    assert.equal(m.words, 'Ask you again whether it is met: the fix for the hand check that failed has merged');
    assert.ok(m.command.includes(`Asked again after you said a hand check failed, on ${again}. `));
  });
});
