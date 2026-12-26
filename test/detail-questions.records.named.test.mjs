// Detail questions (ask --detail), PR #961 round 25: a pick that differs from what shipped is owed until a record is made.
// Its fleet is in ./lib/detail-records-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ready } from './lib/detail-round11.mjs';
import { owedState, records } from './lib/detail-records-fixture.mjs';

test('detail questions, round 25: a pick that differs from what shipped is owed, and no message is read as a record of it', () => {
  records('named', 2, ({ F, qs: [q, q2], k, owner, sup, dq, outcome, shipped }) => {
    // asked on a merged ticket, unanswered: nothing owed, no finding
    assert.equal(outcome(q), undefined);
    assert.equal(k.fu(q), undefined);

    // their pick differs from what shipped (Save): owed, medium, and detail says so
    owner(['answer', q, '--choice', 'Store']);
    assert.ok(owedState(outcome(q)), JSON.stringify(outcome(q)));
    assert.equal(shipped(q), 'console-02-merged Save', 'the card names what shipped: the merged ticket and the recommendation');
    assert.equal(k.fu(q)?.severity, 'medium');
    assert.match(dq(q).out, /console-02-merged shipped "Save"[\s\S]*their pick "Store"[\s\S]*Owed: tell the worker/);
    // a message to a worker that names an option is no record (AV F1, AU1): nothing changes
    ready(F, 'console-60-a');
    sup(['send', 'console-60-a', 'save your changes, then Store it']);
    assert.ok(owedState(outcome(q)) && outcome(q2) === undefined, 'no message is read as a pick');
  });
});
