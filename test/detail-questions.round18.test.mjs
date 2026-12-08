// Detail questions (ask --detail), PR #961 round 18 (finals AI and AJ): closing a remark leaves an earlier answer
// with the work that is still on its way, --evidence is only a link, answer --read is refused, and an OK is not
// an unread owner line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { json, multiFixture } from './lib/kit.mjs';
import { DAY, HOUR, SUP, ready } from './lib/detail-round11.mjs';
import { asked } from './lib/detail-round15.mjs';
import { owedIds, seenIn } from './lib/detail-seen.mjs';

test('detail questions, round 18 (AI1): a nothing-changed closes no answer whose work is still on its way, and the owner sees which it closes', () => {
  const F = seenIn(multiFixture('detail-round18-open', { home: true }));
  try {
    const { k, qs: [qThanks, qMoved, qSame, qWords] } = asked(F, 4);
    const { owner, sup, dq, refused, outcome } = k;
    const named = (q) => outcome(q).closed.map((c) => c.answers);
    const drop = (slug) => sup(['chore', 'drop', slug, '--reason', 'not now']);
    const chore = (q, slug) => { sup(['chore', 'start', slug, '--for', q]); sup(['detail', q, '--chore', slug]); };
    const high = (q) => k.fu(q, k.findingsAt(4 * DAY + HOUR))?.severity;

    // AI's sequence: Store, a chore for it, "thanks!", closed and OK'd, the chore dropped
    owner(['answer', qThanks, '--choice', 'Store']);
    chore(qThanks, 'store-a');
    refused(dq(qThanks, ['--no-change', '--reason', 'x']), /chore-store-a is on its way with every answer owed, so there is nothing to close/, 'nothing to close');
    assert.doesNotMatch(sup(['detail', qThanks]), /--no-change/);
    owner(['answer', qThanks, 'thanks!']);
    const shown = sup(['detail', qThanks]);
    assert.match(shown, /"Store"; chore-store-a is on its way with it\n/);
    assert.match(shown, /\(closes only: w-[0-9a-f]{12} "thanks!"; the owner sees/);
    const a = sup(['detail', qThanks, '--no-change', '--reason', 'they said thank you']).trim();
    assert.deepEqual(named(qThanks), [['thanks!']]);
    assert.match(owner(['questions']), /nothing changed\] "thanks!": they said thank you/);
    owner(['correct', a, '--ok']);
    assert.equal(outcome(qThanks).state, 'pending');
    assert.equal(high(qThanks), 'high', 'its clock still runs');
    drop('store-a');
    assert.equal(outcome(qThanks).state, 'lost');
    assert.equal(owedIds(sup(['detail', qThanks])).length, 1, 'Store is owed again, the thanks is not');
    assert.equal(high(qThanks), 'high');

    // another pick since: the close covers both, says so, and dropping the old work owes nothing
    owner(['answer', qMoved, '--choice', 'Store']);
    chore(qMoved, 'store-b');
    owner(['answer', qMoved, '--choice', 'Save']);
    assert.match(sup(['detail', qMoved]), /\(closes all of them: w-\S+ "Store", w-\S+ "Save";/);
    sup(['detail', qMoved, '--no-change', '--reason', 'it still says Save']);
    assert.deepEqual(named(qMoved), [['Store', 'Save']]);
    drop('store-b');
    k.settled(qMoved, 'they went back');

    // the same pick again is no other pick; nor is a first pick after words alone
    for (const [q, first, slug] of [[qSame, ['--choice', 'Store'], 'store-c'], [qWords, ['the other one please'], 'store-d']]) {
      owner(['answer', q, ...first]);
      chore(q, slug);
      owner(['answer', q, '--choice', 'Store']);
      sup(['detail', q, '--no-change', '--reason', 'it is being built']);
      assert.deepEqual(named(q), [['Store']]);
      drop(slug);
      assert.equal(outcome(q).state, 'lost', slug);
    }
    sup(['validate']);
  } finally { F.done(); }
});

test('detail questions, round 18 (AI2, AI3, minors): evidence is a link, --read is refused, an OK is not unread, and what its own ticket shipped', () => {
  const F = seenIn(multiFixture('detail-round18-link', { home: true }));
  try {
    const { k, qs: [qLink, qRead, qLeave] } = asked(F, 3);
    const { owner, sup, refused, outcome } = k;
    const [T, U] = ['console-71-own', 'console-72-own'];
    ready(F, T);
    ready(F, U);
    const [qOwn, qShip] = [k.saveStore(T), k.saveStore(U)];

    // AI2: back to Save, closed with a link to the Store work, OK'd; then that work merges
    for (const [q, t, how] of [[qLink, 'console-70-store', '--follow-up'], [qOwn, T, '--applied-in']]) {
      owner(['answer', q, '--choice', 'Store']);
      if (t !== T) ready(F, t);
      sup(['detail', q, how, t]);
      owner(['answer', q, '--choice', 'Save']);
      const c = sup(['detail', q, '--no-change', '--reason', 'it has not merged, so it still says Save', '--evidence', t]).trim();
      owner(['correct', c, '--ok']);
      assert.equal(outcome(q).state, 'logged');
      // AJ: the OK asks nothing of the supervisor
      const unread = () => json(F.okIn(F.old, ['unread', '--json'], SUP));
      assert.ok(!JSON.stringify(unread()).includes(c), 'an OK is not unread');
      sup(['merge', t]);
      k.owed(q, `${t} merged with Store`);
      if (q === qOwn) { owner(['correct', c, '--reason', 'Not right']); assert.ok(JSON.stringify(unread()).includes(c), 'Not right is'); }
    }

    // work for their pick that merges after later words were closed with nothing changed: those are owed again
    owner(['answer', qLeave, '--choice', 'Store']);
    ready(F, 'console-74-store');
    sup(['detail', qLeave, '--follow-up', 'console-74-store']);
    owner(['answer', qLeave, 'leave it as it is']);
    owner(['correct', sup(['detail', qLeave, '--no-change', '--reason', 'leaving it as it is']).trim(), '--ok']);
    sup(['merge', 'console-74-store']);
    k.owed(qLeave, 'it changed after all');
    assert.equal(owedIds(sup(['detail', qLeave])).length, 1, 'their words, not the pick that landed');

    // AI3
    owner(['answer', qRead, 'the other one']);
    refused(F.runIn(F.old, ['answer', qRead, '--read', 'Store', '--cite', 'the other one', '--class', 'owner-decision'], SUP), /is a detail question: run detail .*--proposes/, '--read');
    const p = sup(['detail', qRead, '--proposes', 'Store']).trim();
    k.ship(qRead, 'console-73-read');
    k.settled(qRead, 'applied');
    owner(['correct', p, '--reason', 'No: I meant Keep']);
    k.owed(qRead, 'their correction of the reading');
    assert.match(sup(['detail', qRead]), /owed w-\S+: "No: I meant Keep"/);

    // AI minor: named in time for Store, and again too late: it shipped Store, not the recommendation
    owner(['answer', qShip, '--choice', 'Store']);
    const first = sup(['detail', qShip, '--applied-in', U]).trim();
    const at = Date.parse(json(F.okIn(F.old, ['log', '--id', first, '--json']))[0].created_at);
    k.okAt(40000, ['answer', qShip, 'thanks'], {});
    k.okAt(41000, ['send', U, 'they said thanks']);
    k.okAt(50000, ['detail', qShip, '--applied-in', U]);
    const env = F.env;
    const iso = new Date(at + 75000).toISOString();
    F.env = (role) => ({ ...env(role), GIT_COMMITTER_DATE: iso, GIT_AUTHOR_DATE: iso });
    k.okAt(80000, ['merge', U]);
    F.env = env;
    const o = k.outcomeIn(k.dataAt(90000), qShip);
    assert.equal(o.state, 'lost', 'the second naming was too late');
    assert.deepEqual(o.stale_merged, [], 'the card doesn\'t say it shipped Save');
    k.okAt(95000, ['validate']);
  } finally { F.done(); }
});
