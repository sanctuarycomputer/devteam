// The merge line: a ticket approved with a fix to make, fixed and answered, waits in it for its confirm.
// Its fleet and helpers are in ./lib/merge-line-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIN, gd, W, message, tell, on, put, work, main, ticket, world, movesNow, move, said, statusOf, fixWorld, H } from './lib/merge-line-fixture.mjs';

test('approved with a Minor to fix, fixed, and the supervisor answered "queued": in line however silent, and what depends on it waits; a stopped line is stalled', () => {
  const X = 'ch-01-a', D = 'ch-50-next';
  const setup = fixWorld(X, D);
  let { x, d } = setup();
  const behind = 'Waiting to merge: 2 of 2 approved in merge-line; its fixes since its finals approved it need a confirm first';
  assert.deepEqual([x.flag, x.words], ['waiting', behind]);
  assert.deepEqual([d.flag, d.rung, d.words], ['waiting', 0, `Waiting behind ${X} (w${behind.slice(1)}): 1 ticket ahead`]);
  assert.deepEqual(said(), []);
  assert.match(statusOf(X), /WAITING TO CONFIRM AND MERGE: 2 of 2/);
  assert.equal(x.command ?? null, null, 'behind others: nothing to run yet');
  // the ruling copied into the spec's Rulings, before the answer or after it: still in line
  // the Minor disposed after the fix or with it, or a test proof or verification.md after it: still in line
  for (const minor of ['after', 'with', 'proof', 'verification']) {
    const s = setup({ minor });
    assert.deepEqual([s.x.flag, s.x.words, s.d.flag], ['waiting', behind, 'waiting'], minor);
  }
  for (const specEdit of ['ruling', 'late']) {
    const s = setup({ specEdit });
    assert.deepEqual([s.x.flag, s.x.words, s.d.flag], ['waiting', behind, 'waiting'], specEdit);
  }
  assert.equal(move(D).flag, 'waiting', 'the same from the kept answer');
  // main merged into its branch after the answer (an update-branch): still in line
  main([{ files: { 'other.txt': 'main moved\n' }, ago: 20 * MIN }]);
  on(X);
  gd(['merge', '-q', '--no-ff', '-m', 'merge main', 'refs/remotes/origin/main'], W, 10 * MIN);
  put(X);
  assert.equal(move(X).words, behind, 'a merge of main is not a new fix');

  // its turn, first in a line of two: confirm and merge, owed after 60 min as one alone is
  ({ x, d } = setup({ landed: 30 * MIN, others: [{ id: 'ch-02-b', ago: 2 * H }] }));
  assert.deepEqual([x.move, x.flag, d.flag], ['merge-it', null, 'waiting']);
  assert.match(x.words, /^Confirm its fixes since its final reviews approved it: have its worker cold-confirm them in a new final pass, then merge it/);
  assert.match(x.command, new RegExp(`^send ${X} "Cold-confirm your fixes.*" --kind ruling$`));
  assert.match(statusOf(X), /WAITING ON SUPERVISOR TO CONFIRM AND MERGE\]/);
  assert.equal(move('ch-02-b').words, 'Waiting to merge: 2 of 2 approved in merge-line');
  assert.deepEqual(said(), []);
  ({ x, d } = setup({ landed: 2 * H, others: [{ id: 'ch-02-b', ago: 2 * H }] }));
  assert.deepEqual([x.move, x.flag, d.flag], ['merge-it', 'owed', 'waiting']);
  assert.deepEqual(said(), [`move-owed ticket:${X} merge-it:`]);

  ({ x, d } = setup({ others: [] }));
  assert.deepEqual([x.move, d.flag], ['merge-it', 'waiting']);
  assert.match(x.words, /^Confirm its fixes since its final reviews approved it: have its worker/);
  // two reviewers on a high-risk ticket, then the fix: in line as well
  ({ x, d } = setup({ others: [], high: true }));
  assert.deepEqual([x.move, d.flag], ['merge-it', 'waiting'], 'high risk, two reviewers');
  assert.match(x.words, /cold-confirm them in a new final pass on both tracks, then merge it$/);
  assert.match(x.command, /in a new final pass on both tracks, then send a merge-request" --kind ruling$/);

  // the line stopped: it has waited behind ch-02-b, approved 5 h back, with no landing for 4 h
  ({ x, d } = setup({ landed: 4 * H }));
  assert.deepEqual([x.flag, d.flag, d.rung], ['stalled', 'stalled', 2]);
  assert.ok(x.words.endsWith('; its fixes since its finals approved it need a confirm first'), x.words);
  assert.match(d.words, new RegExp(`^Stalled behind ${X} \\(2 approved tickets wait to merge in merge-line and none has landed for 4 h`));
  assert.deepEqual(said(), ['move-stalled ticket:ch-02-b merge-line:']);

  // the line stopped with the fixed ticket first: stalled, saying its confirm, not its turn
  world([{ id: X, ago: 8 * H, phase: 'final-review' }, { id: 'ch-02-b', ago: 5 * H }], 5 * H);
  ticket(D, { depends_on: [X] });
  tell(X, 'ruling', 7 * H);
  work(X, { [`${X}/a.txt`]: 'two\n' }, 410 * MIN);
  tell(X, 'info', 400 * MIN, message(X, { kind: 'info' }, 405 * MIN));
  ({ x, d } = (() => { const ms = movesNow(); return { x: move(X, ms), d: move(D, ms) }; })());
  assert.deepEqual([x.move, x.flag, d.flag], ['merge-line', 'stalled', 'stalled']);
  assert.match(x.words, /none has landed for 5 h; its fixes since its finals approved it need a confirm first$/);
  assert.match(x.command, /^send ch-01-a "Cold-confirm your fixes since your finals in a new final pass, then send a merge-request" --kind ruling$/);
  assert.match(statusOf(X), /WAITING TO CONFIRM AND MERGE: 1 of 2, last landing 5 h ago, STALLED\]/);
  // its confirm asked for in the stopped line: its worker's, a valid wait; the other ticket, mergeable, speaks for the line
  tell(X, 'ruling', 10 * MIN);
  assert.match(statusOf(X), /CONFIRMING ITS FIXES: 1 of 2\]/);
  const ms = movesNow();
  assert.deepEqual([move(X, ms).holder, move(X, ms).flag, move(X, ms).command ?? null], ['worker', 'waiting', null]);
  assert.doesNotMatch(move(X, ms).words, /need a confirm first/);
  assert.deepEqual([move('ch-02-b', ms).command, move('ch-02-b', ms).flag], ['merge ch-02-b', 'stalled']);
  const stalls = said().filter((x) => x.startsWith('move-stalled'));
  assert.equal(stalls.length, 1, stalls.join());
  assert.match(stalls[0], /ch-02-b/);

  // past 24 h from its first approval it is out, however fast the line moves
  world([{ id: X, ago: 25 * H, phase: 'final-review' }], 10 * MIN);
  ticket(D, { depends_on: [X] });
  work(X, { [`${X}/a.txt`]: 'two\n' }, 3 * H);
  tell(X, 'info', 2 * H, message(X, { kind: 'info' }, 150 * MIN));
  assert.equal(move(D).flag, 'stalled', 'past 24 h');
});
