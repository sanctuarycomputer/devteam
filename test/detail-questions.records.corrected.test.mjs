// Detail questions (ask --detail), PR #961 round 25: what a follow-up may name, and a record the owner corrects.
// Its fleet is in ./lib/detail-records-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ready } from './lib/detail-round11.mjs';
import { owedState, records } from './lib/detail-records-fixture.mjs';

test('detail questions, round 25: a follow-up names one of the options and unmerged work; a corrected record is void, and newer words are heard first', () => {
  records('corrected', 1, ({ F, qs: [q], k, owner, sup, dq, refused, outcome }) => {
    // Store shipped, and their pick is Save now
    owner(['answer', q, '--choice', 'Store']);
    k.ship(q, 'console-62-c');
    owner(['answer', q, '--choice', 'Save']);

    // --pick is one of the options
    ready(F, 'console-63-d');
    refused(dq(q, ['--follow-up', 'console-63-d', '--pick', 'Blue']), /--pick "Blue" is not one of/, 'not an option');
    refused(dq(q, ['--follow-up', 'console-62-c']), /has already merged/, 'merged work carries nothing new');
    sup(['detail', q, '--follow-up', 'console-63-d']);
    assert.equal(outcome(q).state, 'pending');
    // a wrong record is corrected: the owner's correction voids it (and their words are their answer now)
    const act = outcome(q).act;
    owner(['correct', act, '--reason', 'Save, but in bold']);
    assert.ok(owedState(outcome(q)), JSON.stringify(outcome(q)));
    assert.equal(outcome(q).fresh, 'Save, but in bold');
    // their words are a newer answer: work added before them hears them first
    refused(dq(q, ['--follow-up', 'console-63-d']), /was added before this answer/, 'told the newer answer first');
    sup(['send', 'console-63-d', 'the owner wants Save, in bold']);
    sup(['detail', q, '--follow-up', 'console-63-d']);
    sup(['merge', 'console-63-d']);
    assert.equal(outcome(q).state, 'logged', 'named after their words, it carries them');
  });
});
