// Detail questions (ask --detail), PR #961 round 25: the question's own ticket, and work begun before the answer.
// Its fleet is in ./lib/detail-records-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ready } from './lib/detail-round11.mjs';
import { records } from './lib/detail-records-fixture.mjs';

test("detail questions, round 25: the question's own ticket, on its way, carries the recommendation", () => {
  records('own', 1, ({ F, k, owner, sup, dq, refused, outcome, shipped }) => {
    // the question's own ticket, on its way, carries the recommendation from the ask: their pick of it is on its way,
    // already carried, so nothing is the supervisor's to apply and there is no finding (round 27)
    ready(F, 'console-64-own');
    const qo = k.saveStore('console-64-own');
    owner(['answer', qo, '--choice', 'Save']);
    assert.equal(outcome(qo).state, 'pending');
    assert.equal(outcome(qo).target, 'console-64-own');
    assert.equal(outcome(qo).carried, true);
    assert.equal(k.fu(qo), undefined);
    owner(['answer', qo, '--choice', 'Store']);
    assert.equal(outcome(qo).state, 'apply-in-ticket');
    refused(dq(qo, ['--follow-up', 'console-64-own']), /that is --applied-in/, 'its own ticket');
    sup(['detail', qo, '--applied-in', 'console-64-own']);
    assert.equal(outcome(qo).state, 'pending');
    sup(['merge', 'console-64-own']);
    assert.equal(outcome(qo).state, 'logged');
    assert.equal(shipped(qo), 'console-64-own Store');
  });
});

test('detail questions, round 25: work begun before the answer hears it first', () => {
  records('begun', 1, ({ F, qs: [qE], owner, sup, dq, refused, outcome }) => {
    // work begun before the answer hears it first: naming it is refused until its worker is sent a message
    // a message sent before the answer is no tell of it (AU2): only one after it counts
    ready(F, 'console-65-e');
    sup(['send', 'console-65-e', 'a label question is with the owner']);
    owner(['answer', qE, '--choice', 'Store']);
    refused(dq(qE, ['--follow-up', 'console-65-e']), /was added before this answer[\s\S]*send console-65-e/, 'told first');
    sup(['send', 'console-65-e', 'the owner picked Store']);
    sup(['detail', qE, '--follow-up', 'console-65-e']);
    assert.equal(outcome(qE).state, 'pending');
  });
});
