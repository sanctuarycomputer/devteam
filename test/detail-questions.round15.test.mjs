// Detail questions (ask --detail), PR #961 round 15 (finals AC and AD): the kit never decides by itself
// that a newer answer of the owner's is already applied. Every answer after the first is its own
// obligation, open until the supervisor acts on it: a follow-up, a reading, or "nothing to change"
// with the merged work that shows it. One answer alone settles itself: the owner's own pick in force,
// picked again bare, with nothing else open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { multiFixture } from './lib/kit.mjs';
import { ready } from './lib/detail-round11.mjs';
import { TM, asked } from './lib/detail-round15.mjs';

test('detail questions, round 15 (AC1, AD1): going back to an option is owed again, whatever was built for it before', () => {
  const F = multiFixture('detail-round15-back', { home: true });
  try {
    const { k, qs: [qA, qB, qC] } = asked(F, 3);
    const { owner, sup, dq, refused, outcome } = k;
    // Store merged, Save put back, Store again: main has Save
    owner(['answer', qA, '--choice', 'Store']);
    k.ship(qA, 'console-20-store');
    owner(['answer', qA, '--choice', 'Save']);
    k.ship(qA, 'console-21-back');
    let o = k.settled(qA, 'Save put back');
    assert.deepEqual([o.stale_merged, o.undone], [[], [{ name: 'console-20-store', pick: 'Store' }]], 'Store is no longer live');
    owner(['answer', qA, '--choice', 'Store']);
    o = k.owed(qA, 'Store after Save was put back');
    assert.deepEqual(o.stale_merged, [{ name: 'console-21-back', pick: 'Save' }], 'Save is what is live');
    refused(dq(qA, ['--no-change', 'Save was dropped; Store shipped before', '--evidence', 'console-20-store']), /console-21-back merged their earlier "Save"/, 'the undone follow-up shows nothing');
    k.ship(qA, 'console-22-again');
    o = k.settled(qA, 'a new follow-up');
    assert.equal(o.target, 'console-22-again');
    // and thanks after it all has an honest exit: nothing dropped is live
    owner(['answer', qA, 'thanks, looks right']);
    k.owed(qA, 'words after it');
    sup(['detail', qA, '--no-change', 'they thank us: Store is on main, Save was dropped', '--evidence', 'console-22-again']);
    assert.equal(k.settled(qA, 'nothing to change').shown_by, 'console-22-again');
    sup(['validate']);

    // nothing merged in between: still the supervisor's to say, naming what shows it
    owner(['answer', qB, '--choice', 'Store']);
    k.ship(qB, 'console-23-store');
    owner(['answer', qB, '--choice', 'Save']);
    owner(['answer', qB, '--choice', 'Store']);
    k.owed(qB, 'Store, Save, Store with one merge');
    assert.match(k.fu(qB).suggestion, /--no-change "<why>" --evidence console-23-store/, 'the finding names the exit');
    refused(dq(qB, ['--no-change', 'Save was dropped; Store is live']), /unless merged work that carries it is named/, 'no evidence');
    refused(dq(qB, ['--no-change', 'Save was dropped; Store is live', '--evidence', TM]), new RegExp(`${TM} is not merged work named for an answer to .* that carries "Store"`), 'evidence for another option');
    sup(['detail', qB, '--no-change', 'Save was dropped; Store is live', '--evidence', 'console-23-store']);
    o = k.settled(qB, 'the supervisor said so');
    assert.deepEqual([o.no_change, o.shown_by], ['Save was dropped; Store is live', 'console-23-store'], 'shown to the owner');
    sup(['validate']);
    // and the owner can say no
    owner(['correct', o.act, '--reason', 'no, it still says Save on my screen']);
    k.owed(qB, 'the owner says no');

    // back to the recommendation with nothing built for the other option: owed too
    owner(['answer', qC, '--choice', 'Save']);
    k.settled(qC, 'the first answer, bare');
    owner(['answer', qC, '--choice', 'Store']);
    owner(['answer', qC, '--choice', 'Save']);
    k.owed(qC, 'Save, Store, Save');
    sup(['detail', qC, '--agrees', '--read', 'they dropped Store before anything was built']);
    k.settled(qC, 'read');
    assert.equal(outcome(qC).pick, 'Save');
  } finally { F.done(); }
});

test('detail questions, round 15 (AC1): the same for a chore, and a late merge of dropped work is never hidden by an earlier one', () => {
  const F = multiFixture('detail-round15-chore', { home: true });
  const { old } = F;
  try {
    const { k, qs: [q, qRace, qLate] } = asked(F, 3);
    const { owner, sup } = k;
    const chore = (slug, qid) => {
      F.g(['branch', `chore-${slug}`, 'HEAD'], old);
      sup(['chore', 'adopt', slug, '--for', qid]);
      sup(['detail', qid, '--chore', slug]);
      sup(['act', '--class', 'merge-chore', '--refs', `chore-${slug}`, '--', `merged chore-${slug} at ${F.g(['rev-parse', 'HEAD'], old)}`]);
    };
    owner(['answer', q, '--choice', 'Store']);
    chore('store', q);
    k.settled(q, 'Store by a chore');
    owner(['answer', q, '--choice', 'Save']);
    owner(['answer', q, '--choice', 'Store']);
    k.owed(q, 'Store again, one chore merged');
    sup(['detail', q, '--no-change', 'Save was dropped; Store is live', '--evidence', 'store']);
    assert.equal(k.settled(q, 'shown by the chore').shown_by, 'chore-store');
    owner(['answer', q, '--choice', 'Save']);
    chore('back', q);
    k.settled(q, 'Save put back by a chore');
    owner(['answer', q, '--choice', 'Store']);
    assert.deepEqual(k.owed(q, 'Store again after Save was put back').stale_merged, [{ name: 'chore-back', pick: 'Save' }]);
    sup(['validate']);

    // Store's follow-up is held while Save's merges, then released and merged last: Store is live
    owner(['answer', qRace, '--choice', 'Store']);
    ready(F, 'console-24-late');
    sup(['detail', qRace, '--follow-up', 'console-24-late']);
    owner(['answer', qRace, 'please', '--choice', 'Save']);
    k.hold('console-24-late');
    k.ship(qRace, 'console-25-save');
    k.settled(qRace, 'Save, the other held');
    sup(['ticket', 'release', 'console-24-late']);
    sup(['merge', 'console-24-late']);
    assert.deepEqual(k.owed(qRace, 'dropped work merged last').stale_merged, [{ name: 'console-24-late', pick: 'Store' }]);

    // words said before a follow-up was named and recorded after it merged: no act read them
    owner(['answer', qLate, '--choice', 'Store']);
    const u = k.say(k.thread(qLate, 'the save button'), 'in capitals please');
    k.ship(qLate, 'console-26-plain');
    k.settled(qLate, 'Store, before the turn is recorded');
    sup(['answer', qLate, 'Store', '--from-turn', u]);
    k.owed(qLate, 'a turn recorded late');
    sup(['validate']);
  } finally { F.done(); }
});
