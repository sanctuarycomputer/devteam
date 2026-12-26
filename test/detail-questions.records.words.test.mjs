// Detail questions (ask --detail), PR #961 round 25: an answer in words alone.
// Its fleet is in ./lib/detail-records-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ready } from './lib/detail-round11.mjs';
import { owedState, records } from './lib/detail-records-fixture.mjs';

test('detail questions, round 25: words alone are owed until a record made after them', () => {
  records('words', 1, ({ F, qs: [qW], owner, sup, dq, refused, outcome, shipped }) => {
    // words alone: owed until a record made after them; "nothing changed" closes them, and the card says why
    owner(['answer', qW, 'thanks!']);
    assert.ok(owedState(outcome(qW)));
    refused(dq(qW, ['--no-change']), /--reason/, 'a reason');
    sup(['detail', qW, '--no-change', '--reason', 'a thank-you: nothing to build']);
    assert.equal(outcome(qW).state, 'logged');
    assert.deepEqual(outcome(qW).nothing, { why: 'a thank-you: nothing to build', evidence: null });
    assert.equal(shipped(qW), 'console-02-merged Save', 'what shipped is still the merged work');
    refused(dq(qW, ['--no-change', '--reason', 'again']), /nothing is owed/, 'nothing owed');
    // the supervisor's own retro voids its record too
    const nc = outcome(qW).act;
    sup(['correct', nc, '--retro', '--reason', 'they meant more than thanks']);
    assert.ok(owedState(outcome(qW)), 'a corrected record counts for nothing');
    // never a pick: work named for their words carries their words, not the recommendation
    ready(F, 'console-66-w');
    sup(['detail', qW, '--follow-up', 'console-66-w']);
    assert.deepEqual(outcome(qW).works.map((w) => `${w.name} ${w.pick} ${w.state}`), ['console-66-w thanks! pending']);
    sup(['merge', 'console-66-w']);
    assert.equal(outcome(qW).state, 'logged');
    assert.equal(shipped(qW), 'console-66-w thanks!');
  });
});
