// Detail questions (ask --detail), PR #961 round 25: the owner changes their mind, and stale work merges after.
// Its fleet is in ./lib/detail-records-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ready } from './lib/detail-round11.mjs';
import { owedState, records } from './lib/detail-records-fixture.mjs';

test('detail questions, round 25: an owner who changes their mind is owed again, and what merged last is what shipped', () => {
  records('changed', 1, ({ F, qs: [q], k, owner, sup, dq, refused, outcome, shipped }) => {
    // shipped as they picked it: Store
    owner(['answer', q, '--choice', 'Store']);
    k.ship(q, 'console-60-a');

    // they change their mind: what shipped (Store) isn't their pick (Save): owed again
    owner(['answer', q, '--choice', 'Save']);
    assert.ok(owedState(outcome(q)));
    assert.equal(k.fu(q)?.severity, 'medium');
    // "nothing changed" can't stand for an option they dropped
    refused(dq(q, ['--no-change', '--reason', 'fine as it is']), /console-60-a shipped "Store", and the owner's pick is "Save"/, 'no-change over a dropped pick');
    // stale work: one named for Store before they moved, one for Save; Save ships, then the stale one merges after
    ready(F, 'console-61-b');
    sup(['detail', q, '--follow-up', 'console-61-b', '--pick', 'Save']);
    sup(['merge', 'console-61-b']);
    assert.equal(outcome(q).state, 'logged');
    owner(['answer', q, '--choice', 'Store']);
    ready(F, 'console-62-c');
    sup(['detail', q, '--follow-up', 'console-62-c']);
    owner(['answer', q, '--choice', 'Save']);
    assert.equal(outcome(q).state, 'logged', 'Save shipped last in console-61-b: their pick is there');
    assert.deepEqual(outcome(q).works.map((w) => `${w.name} ${w.pick} ${w.state}`), ['console-60-a Store landed', 'console-61-b Save landed', 'console-62-c Store pending'], 'the card lists each record');
    sup(['merge', 'console-62-c']);
    assert.ok(owedState(outcome(q)), 'Store merged after Save: owed again');
    assert.equal(shipped(q), 'console-62-c Store');
  });
});
