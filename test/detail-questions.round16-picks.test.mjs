// Detail questions (ask --detail), PR #961 round 16: what rounds 11 and 12 asked of a change of mind, under
// the rule by answer ids. Work carries the pick recorded when it was named; only a word to its worker
// changes that; what replaced it counts as it did; and a thread turn is the owner's word at its own time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { multiFixture } from './lib/kit.mjs';
import { DAY, MIN } from './lib/detail-round11.mjs';
import { TM, asked } from './lib/detail-round15.mjs';
import { SEEN, owedIds, seenIn } from './lib/detail-seen.mjs';

test('detail questions, round 16: a dropped option taken up again, work that replaced other work, and turns recorded late', () => {
  const F = seenIn(multiFixture('detail-round16-picks', { home: true }));
  try {
    const { k, qs: [qAgain, qRep, qTurn, qOld] } = asked(F, 4);
    const { owner, sup, dq, refused, outcome } = k;
    const stale = (q, t) => {
      owner(['answer', q, '--choice', 'Store']);
      F.ticket(t);
      sup(['detail', q, '--follow-up', t]);
      owner(['answer', q, '--choice', 'Save']);
      assert.deepEqual(outcome(q).stale, [{ name: t, pick: 'Store' }], `${q}: ${t} carries what they dropped`);
    };
    // Store, Save, Store again: the follow-up carries their pick, with no word to its worker
    stale(qAgain, 'console-70-again');
    owner(['answer', qAgain, '--choice', 'Store']);
    sup(['detail', qAgain, '--follow-up', 'console-70-again']);
    assert.deepEqual([outcome(qAgain).state, outcome(qAgain).stale, outcome(qAgain).dropped], ['pending', [], ['Save']]);

    // superseded, its replacement can land what it carried, until its worker is told
    stale(qRep, 'console-71-rep');
    F.ticket('console-72-new');
    sup(['ticket', 'set', 'console-71-rep', '--json', JSON.stringify({ superseded_by: 'console-72-new' })]);
    refused(dq(qRep, ['--no-change', 'Store was dropped', '--evidence', TM]), /console-72-new can still merge and change it/, 'the replacement');
    sup(['send', 'console-72-new', 'the owner now wants Save']);
    sup(['detail', qRep, '--follow-up', 'console-72-new']);
    assert.deepEqual([outcome(qRep).state, outcome(qRep).target], ['pending', 'console-72-new']);

    // a turn said before their pick and recorded after it: owed, and it changes no pick; one turn, once
    owner(['answer', qTurn, '--choice', 'Store']);
    const u = k.say(k.thread(qTurn, 'the save button'), 'Store please');
    owner(['answer', qTurn, '--choice', 'Save']);
    const seen = SEEN.exec(sup(['detail', qTurn]))[1];
    sup(['answer', qTurn, 'Store', '--from-turn', u]);
    const o = outcome(qTurn);
    assert.deepEqual([o.pick, o.proposed], ['Save', []], 'their newer pick answers it');
    assert.equal(owedIds(sup(['detail', qTurn])).length, 3, 'and it is still read');
    refused(dq(qTurn, ['--agrees', '--read', 'they keep Save, not Store', '--seen', seen]), /answered since/, 'recorded after what was shown');
    refused(F.runIn(F.old, ['answer', qTurn, 'Store', '--from-turn', u], { DEVTEAM_ROLE: 'supervisor' }), /one span settles one thing/, 'one turn, one answer');
    sup(['detail', qTurn, '--agrees', '--read', 'they keep Save, not Store']);
    k.settled(qTurn, 'read');

    // recorded four days late, it is four days old
    const late = k.say(k.thread(qOld, 'the other button'), 'make it bold');
    k.okAt(4 * DAY, ['answer', qOld, 'bold', '--from-turn', late]);
    assert.equal(k.fu(qOld, k.findingsAt(4 * DAY + MIN))?.severity, 'high', 'aged from the turn');
  } finally { F.done(); }
});
