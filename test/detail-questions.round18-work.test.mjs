// Detail questions (ask --detail), PR #961 round 18: work named for a later answer leaves an earlier one with its
// own work, and an act records the owner's pick only when it covers a pick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { multiFixture } from './lib/kit.mjs';
import { DAY, HOUR, ready } from './lib/detail-round11.mjs';
import { asked } from './lib/detail-round15.mjs';
import { owedIds, seenIn } from './lib/detail-seen.mjs';

test('detail questions, round 18: Store in one ticket, "also blue" in another; neither carries the other\'s answer', () => {
  const F = seenIn(multiFixture('detail-round18-work', { home: true }));
  try {
    const { k, qs: [qBlue, qBack, qWrong, qLay, qElse] } = asked(F, 5);
    const { owner, sup, dq, refused, outcome } = k;
    const name = (q, t) => { ready(F, t); sup(['detail', q, '--follow-up', t]); };
    const both = (q, slug, g) => {
      owner(['answer', q, '--choice', 'Store']);
      sup(['chore', 'start', slug, '--for', q]);
      sup(['detail', q, '--chore', slug]);
      owner(['answer', q, 'also blue']);
      assert.match(sup(['detail', q]), /\(work you name covers only: w-\S+ "also blue"\)/);
      name(q, g);
    };
    const drop = (slug) => sup(['chore', 'drop', slug, '--reason', 'not now']);

    // Store's work dropped: Store alone is owed, and blue's ticket can't take it until its worker is told
    both(qBlue, 'store-e', 'console-80-blue');
    drop('store-e');
    assert.equal(outcome(qBlue).state, 'lost');
    assert.match(sup(['detail', qBlue]), /owed w-\S+: "Store"\n {2}owed w-\S+: "also blue"; console-80-blue is on its way with it\n/);
    refused(dq(qBlue, ['--follow-up', 'console-80-blue']), /tell its worker the owner's answer first/, 'never told of Store');
    sup(['merge', 'console-80-blue']);
    assert.equal(outcome(qBlue).state, 'lost', 'blue merged, Store is still owed');
    assert.equal(owedIds(sup(['detail', qBlue])).length, 1);
    assert.equal(k.fu(qBlue, k.findingsAt(4 * DAY + HOUR))?.severity, 'high');

    // back to Save: the blue ticket is not said to carry, or to have shipped, Store
    both(qBack, 'store-f', 'console-81-blue');
    owner(['answer', qBack, '--choice', 'Save']);
    assert.deepEqual(outcome(qBack).stale.map((x) => x.name), ['chore-store-f']);
    drop('store-f');
    sup(['merge', 'console-81-blue']);
    assert.deepEqual(outcome(qBack).stale_merged, []);

    // all of them on their way: naming other work moves them all, so a wrong ticket can be corrected
    both(qWrong, 'store-g', 'console-82-wrong');
    assert.match(sup(['detail', qWrong]), /\(work you name covers all of them: w-\S+ "Store", w-\S+ "also blue"\)/);
    name(qWrong, 'console-83-right');
    drop('store-g');
    sup(['merge', 'console-83-right']);
    k.settled(qWrong, 'both in the right one');

    // words on top of a pick that landed: settled by their own work; a second remark's work that merges first
    // is owed again when the first one's lands, and the supervisor is told why
    owner(['answer', qLay, '--choice', 'Store']);
    k.ship(qLay, 'console-84-store');
    owner(['answer', qLay, 'the blue one, but on Store\'s layout']);
    name(qLay, 'console-85-layout');
    owner(['answer', qLay, 'and bold']);
    name(qLay, 'console-86-bold');
    sup(['merge', 'console-86-bold']);
    assert.equal(outcome(qLay).state, 'pending');
    sup(['merge', 'console-85-layout']);
    k.owed(qLay, 'the layout landed after the bold');
    const why = /console-85-layout merged after an answer was settled, so what is there may have changed/;
    assert.match(sup(['detail', qLay]), why);
    assert.match(k.fu(qLay).detail, why);
    assert.equal(owedIds(sup(['detail', qLay])).length, 1);
    sup(['detail', qLay, '--no-change', '--reason', 'it is blue, bold and on that layout']);
    k.settled(qLay, 'looked at');
    owner(['answer', qLay, 'the red one, but on Store\'s layout']);
    k.ship(qLay, 'console-87-red');
    k.settled(qLay, 'one remark, one ticket');

    // its follow-up closed done elsewhere, at a commit that landed since: landed, as a merge is
    owner(['answer', qElse, '--choice', 'Store']);
    name(qElse, 'console-88-store');
    ready(F, 'console-89-other');
    sup(['merge', 'console-89-other']);
    F.g(['fetch', '-q', 'origin'], F.console);
    assert.equal(outcome(qElse).state, 'pending');
    sup(['ticket', 'done-elsewhere', 'console-88-store', '--commit', F.g(['rev-parse', 'origin/trunk'], F.console), '--reason', 'console-89-other did its work']);
    k.settled(qElse, 'done elsewhere');
    sup(['validate']);
  } finally { F.done(); }
});
