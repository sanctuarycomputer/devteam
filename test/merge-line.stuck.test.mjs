// The merge line: a fix not made, not answered or not approved leaves its ticket out of the line, stalled.
// Its fleet and helpers are in ./lib/merge-line-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIN, said, statusOf, fixWorld } from './lib/merge-line-fixture.mjs';

test('approved with a Minor to fix: a fix not made, not answered, or whose approval no longer holds is stalled, and so is what depends on it', () => {
  const X = 'ch-01-a', D = 'ch-50-next';
  const setup = fixWorld(X, D);
  for (const [why, o] of Object.entries({ 'the fix not made': { fix: false }, 'fixed before the ruling': { fix: 200 * MIN }, 'its report not answered': { answer: null }, 'answered with another ruling': { answer: 'ruling' }, 'a commit since the answer': { late: 100 * MIN }, 'answered by another session': { by: 'ch-02-b' }, 'broken, nothing moved, no ruling': { broken: true, fix: false, rule: false }, 'broken, and fixed': { broken: true }, 'rebased, its verdict not on the branch': { rebase: true }, 'amended after the ruling': { fix: 170 * MIN, fixAuthor: 200 * MIN }, 'one reviewer on high risk, nothing moved': { high: true, reapprove: true, fix: false, rule: false }, 'one reviewer on high risk, fixed': { high: true, reapprove: true }, 'a malformed test proof line, fixed': { badProof: true }, 'an undisposed Important added to final-1 after the fix': { editAfter: 'finding' }, 'a malformed proof line added to final-1 after the fix': { editAfter: 'proof' }, 'amended after the answer': { fix: 150 * MIN, fixAuthor: 170 * MIN }, 'a ruling after the fix, before the answer': { ruleAgain: true }, 'the spec changed outside its Rulings': { specEdit: 'other' } })) {
    const { x, d } = setup(o);
    assert.deepEqual([x.move, d.flag, d.rung], ['final-review', 'stalled', 2], why);
    assert.equal(d.words, `Stalled behind ${X} (in final review): 1 ticket ahead`, why);
    assert.ok(said().includes(`stale-worker ${X}`), why);
    assert.match(statusOf(X), /STALE\]/, why);
  }
});
