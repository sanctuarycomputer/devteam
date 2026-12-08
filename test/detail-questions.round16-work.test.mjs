// Detail questions (ask --detail), PR #961 round 16 (AE2): once work was named for a question, by whoever,
// only merged work that carries what the owner asks now closes it with nothing to change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { multiFixture } from './lib/kit.mjs';
import { ready } from './lib/detail-round11.mjs';
import { TM, asked } from './lib/detail-round15.mjs';
import { seenIn } from './lib/detail-seen.mjs';

test('detail questions, round 16 (AE2): once work was named, nothing to change needs merged work that carries it', () => {
  const F = seenIn(multiFixture('detail-round16-evidence', { home: true }));
  try {
    const { k, qs: [qHand, qLast] } = asked(F, 2);
    const { owner, sup, dq, refused } = k;
    // free words, no options: "go back" is never read as agreeing with the recommendation
    const q = k.saved(TM);
    owner(['answer', q, 'make it say Stored']);
    k.ship(q, 'console-50-stored');
    k.settled(q, 'Stored merged');
    owner(['answer', q, 'hmm, go back to what you had please']);
    k.owed(q, 'go back');
    assert.doesNotMatch(sup(['detail', q]), /--agrees --read/, 'not offered');
    refused(dq(q, ['--agrees', '--read', 'they agree']), /console-50-stored was named for an earlier answer/, 'agrees');
    refused(dq(q, ['--no-change', 'it is there']), /name the merged work/, 'no evidence');
    refused(dq(q, ['--no-change', 'it is there', '--evidence', TM]), /console-50-stored merged after/, 'what it replaced');
    k.ship(q, 'console-51-back');
    k.settled(q, 'put back');
    owner(['answer', q, 'thanks']);
    sup(['detail', q, '--no-change', 'they thank us', '--evidence', 'console-51-back']);
    k.settled(q, 'shown');

    // work a hand-written act named counts as work, and shows no pick of theirs
    owner(['answer', qHand, '--choice', 'Store']);
    ready(F, 'console-52-hand');
    sup(['act', '--class', 'carry-answer', '--refs', qHand, 'console-52-hand', '--', 'follow-up by hand']);
    sup(['merge', 'console-52-hand']);
    k.owed(qHand, 'a hand act settles nothing');
    owner(['answer', qHand, '--choice', 'Save']);
    refused(dq(qHand, ['--no-change', 'Store was dropped', '--evidence', TM]), /console-52-hand merged after/, 'the recommendation is not what is there');
    refused(dq(qHand, ['--no-change', 'Store was dropped', '--evidence', 'console-52-hand']), /hand-written/, 'nor does it show Save');

    // work that merges last with another pick reopens it; stopped, it doesn't
    owner(['answer', qLast, '--choice', 'Store']);
    ready(F, 'console-53-late');
    sup(['detail', qLast, '--follow-up', 'console-53-late']);
    owner(['answer', qLast, '--choice', 'Save']);
    k.refused(dq(qLast, ['--follow-up', 'console-53-late']), /tell its worker/, 'naming it again does not change what it builds');
    k.ship(qLast, 'console-54-save');
    assert.equal(k.outcome(qLast).state, 'stale', 'the other can still merge');
    k.hold('console-53-late');
    k.settled(qLast, 'held');
    sup(['ticket', 'release', 'console-53-late']);
    sup(['merge', 'console-53-late']);
    k.owed(qLast, 'dropped work merged last');
    sup(['validate']);
  } finally { F.done(); }
});
