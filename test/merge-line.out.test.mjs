// The merge line: what takes a ticket out of it, and the confirm that keeps one in.
// Its fleet and helpers are in ./lib/merge-line-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIN, sup, sv, add, phase, message, ask, tell, work, final, ticket, world, movesNow, move, said, statusOf, SEVEN, inLine, H } from './lib/merge-line-fixture.mjs';

test('out of line, reading as today: each thing that takes a ticket out', () => {
  const two = SEVEN.slice(0, 2);
  const X = 'ch-01-a';
  const cases = {
    'CHANGES in one track': () => final(X, '1b', 2 * H, { verdict: 'CHANGES' }),
    'a blocking finding with no disposition': () => final(X, '2', 2 * H, { finding: '| F1 | Important | x | |\n' }),
    'code pushed since, local only': () => work(X, { [`${X}/a.txt`]: 'two\n' }, H, ['heads']),
    'code pushed since, origin only': () => work(X, { [`${X}/a.txt`]: 'two\n' }, H, ['remotes/origin']),
    'a ruling since the approval': () => tell(X, 'ruling', 2 * H),
    'a ruling since the merge request': () => { const m = ask(X, 3 * H); tell(X, 'ruling', 2 * H, m); },
    'another open ask': () => { ask(X, 3 * H); ask(X, 2 * H, 'design-change'); },
    'phase verify': () => phase(X, 'verify', MIN),
  };
  for (const [why, fn] of Object.entries(cases)) {
    world(two);
    assert.ok(inLine(X), `${why}: in line before it`);
    fn();
    const ms = movesNow();
    assert.ok(!inLine(X, ms), why);
    assert.equal(move('ch-02-b', ms).move, 'merge-it', `${why}: the other is alone in line`);
  }
  world([{ ...two[0], ticket: { risk: 'high' } }, two[1]]);
  assert.equal(move(X).move, 'give-word', 'one final on a high-risk ticket');
  final(X, '1b', 2 * H);
  assert.equal(move(X).move, 'merge-line', 'two different reviewers');
  world(two);
  sup(['ask', '--question', 'Which colour?', '--recommendation', 'Blue', '--blocks', X]);
  let ms = movesNow();
  assert.deepEqual([move(X, ms).move, move('ch-02-b', ms).move], ['answer-question', 'merge-it'], 'an owner question');
  world(two);
  add(sv, { id: X, type: 'ticket', op: 'set', by: 'supervisor', held: 'waits on the vendor' }, H);
  ms = movesNow();
  assert.deepEqual([move(X, ms).move, move('ch-02-b', ms).move], ['held', 'merge-it'], 'a hold');
});

test('the confirm: its ruling keeps it in line, confirming, for stale_after_minutes; a new final approving it makes it an approved ticket; silent past that, it is stuck', () => {
  const X = 'ch-01-a', D = 'ch-50-next';
  const asked = (ago, phase = 'final-review') => {
    world([{ id: X, ago: 4 * H, phase }], H);
    ticket(D, { depends_on: [X] });
    tell(X, 'ruling', 3 * H);
    work(X, { [`${X}/a.txt`]: 'two\n' }, 170 * MIN);
    tell(X, 'info', 160 * MIN, message(X, { kind: 'info' }, 165 * MIN));
    assert.match(move(X).words, /^Confirm its fixes since its final reviews approved it/);
    tell(X, 'ruling', ago);
  };
  asked(20 * MIN);
  let ms = movesNow();
  assert.deepEqual([move(X, ms).holder, move(X, ms).flag, move(D, ms).flag, move(D, ms).rung], ['worker', 'waiting', 'waiting', 0]);
  assert.match(move(X, ms).words, /^Confirming its fixes since its final reviews approved it: its worker runs a new final pass \(1 of 1 in merge-line\)/);
  assert.deepEqual(said(), []);
  assert.match(statusOf(X), /CONFIRMING ITS FIXES: 1 of 1\]/);
  // the confirm approves the fixed head: an approved ticket, its place the confirm
  final(X, '2', 10 * MIN);
  ms = movesNow();
  assert.deepEqual([move(X, ms).move, move(X, ms).words, move(D, ms).flag], ['merge-it', 'Merge it: its final reviews approve it', 'waiting']);
  assert.deepEqual(said(), []);
  // no new final, and the worker silent past stale_after_minutes since the confirm's ruling: stuck
  asked(40 * MIN);
  ms = movesNow();
  assert.deepEqual([move(X, ms).move, move(D, ms).flag], ['final-review', 'stalled']);
  assert.ok(said().includes(`stale-worker ${X}`));
  // it answered after the confirm's ruling, then hung: once both are past stale_after_minutes, stuck
  asked(50 * MIN);
  message(X, { kind: 'info' }, 35 * MIN);
  ms = movesNow();
  assert.deepEqual([move(X, ms).move, move(D, ms).flag], ['final-review', 'stalled'], 'logged since the ruling, then silent');
  assert.ok(said().includes(`stale-worker ${X}`));
  assert.match(statusOf(X), /STALE\]/);
  // logged within stale_after_minutes: still confirming
  asked(50 * MIN);
  message(X, { kind: 'info' }, 10 * MIN);
  assert.deepEqual([move(X).holder, move(X).flag, move(D).flag], ['worker', 'waiting', 'waiting']);
  assert.deepEqual(said(), []);
  // fixed, its merge-request unanswered: the move's command is the info answer, and following it puts it in line
  world([{ id: X, ago: 4 * H, phase: 'awaiting-word' }], H);
  ticket(D, { depends_on: [X] });
  tell(X, 'ruling', 3 * H);
  // not fixed yet, a question of its open: the answer is a ruling; answered so
  const early = message(X, { kind: 'question' }, 175 * MIN);
  assert.equal(move(X).command, `send ${X} "…" --kind ruling --re ${early}`);
  tell(X, 'ruling', 172 * MIN, early);
  work(X, { [`${X}/a.txt`]: 'two\n' }, 170 * MIN);
  // fixed, nothing of its open: no message to answer with info
  assert.equal(move(X).command, `send ${X} "…" --kind ruling`);
  const asks = message(X, { kind: 'merge-request' }, 165 * MIN);
  assert.deepEqual([move(X).move, move(X).command], ['give-word', `send ${X} "…" --kind info --re ${asks}`]);
  tell(X, 'info', 160 * MIN, asks);
  assert.match(move(X).words, /^Confirm its fixes since its final reviews approved it/);
  // awaiting the word: a merge-request after the confirm's ruling with no new final, then silent: its request is owed again
  asked(50 * MIN, 'awaiting-word');
  const mr = message(X, { kind: 'merge-request' }, 45 * MIN);
  assert.doesNotMatch(statusOf(X), /CONFIRMING/);
  assert.notEqual(move(X).holder, 'worker');
  assert.ok(said().includes(`unanswered-message ${mr}`), said().join());
  // the same within stale_after_minutes of the request: confirming, nothing raised
  asked(50 * MIN, 'awaiting-word');
  message(X, { kind: 'merge-request' }, 20 * MIN);
  assert.match(statusOf(X), /CONFIRMING ITS FIXES: 1 of 1\]/);
  assert.deepEqual(said(), []);
  // awaiting the word with no request, silent past it since the ruling: out of line, waiting on the supervisor
  asked(50 * MIN, 'awaiting-word');
  assert.doesNotMatch(statusOf(X), /CONFIRMING/);
  assert.ok(said().includes(`waiting-on-supervisor ${X}`), said().join());
});
