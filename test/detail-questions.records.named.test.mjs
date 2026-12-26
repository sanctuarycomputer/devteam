// Detail questions (ask --detail), PR #961 round 25: a record names the work and its pick, for its own question only.
// Its fleet is in ./lib/detail-records-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ready } from './lib/detail-round11.mjs';
import { owedState, records } from './lib/detail-records-fixture.mjs';

test('detail questions, round 25: a record names the work and its pick, for its own question only; merged work decides what shipped', () => {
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

    // named, it carries their latest pick by default: on its way, low; merged, settled, and the card says it shipped Store
    sup(['detail', q, '--follow-up', 'console-60-a']);
    assert.equal(outcome(q).state, 'pending');
    assert.equal(outcome(q).target, 'console-60-a');
    assert.equal(k.fu(q)?.severity, 'low');
    sup(['merge', 'console-60-a']);
    assert.equal(outcome(q).state, 'logged');
    assert.equal(shipped(q), 'console-60-a Store');
    assert.equal(k.fu(q), undefined);
    assert.match(dq(q).out, /console-60-a shipped "Store"[\s\S]*console-60-a carries "Store": merged[\s\S]*Nothing owed\./);
    // a record on one question is nothing to another with the same options (AU1)
    owner(['answer', q2, '--choice', 'Store']);
    assert.ok(owedState(outcome(q2)), 'q2 has its own records');
    // a pick with words beside it is carried only by a record made for it, even where that option shipped
    owner(['answer', q2, 'and make it bold', '--choice', 'Save']);
    assert.ok(owedState(outcome(q2)), 'Save shipped, but their words are unread');
    sup(['detail', q2, '--no-change', '--reason', 'bold is the default style already']);
    assert.equal(outcome(q2).state, 'logged');
    owner(['answer', q2, '--choice', 'Save']);
    assert.equal(outcome(q2).state, 'logged', 'a bare pick of what shipped');
  });
});
