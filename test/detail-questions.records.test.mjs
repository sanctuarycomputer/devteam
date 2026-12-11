// Detail questions (ask --detail), PR #961 round 25: what an answer came to is the supervisor's explicit record
// (detail <qid> --applied-in | --follow-up | --chore [--pick], or --no-change), never a reading of a message's
// words. One finding: medium while the newest record that landed doesn't carry the owner's answer now, low while
// named work that carries it is on its way. The card, detail and the finding say the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { multiFixture } from './lib/kit.mjs';
import { ready } from './lib/detail-round11.mjs';
import { asked } from './lib/detail-round15.mjs';
import { seenIn } from './lib/detail-seen.mjs';

const owedState = (o) => ['follow-up', 'apply-in-ticket'].includes(o.state);

test('detail questions, round 25: a record names the work and its pick; merged work decides what shipped', () => {
  const F = seenIn(multiFixture('detail-round25-records', { home: true }));
  try {
    const { k, qs: [q, q2, qW, qE] } = asked(F, 4);
    const { owner, sup, dq, refused } = k;
    // every read of an outcome checks that the card's data, detail and the finding say the same: the state,
    // what shipped, and the one finding (low on its way, medium owed, none once logged)
    const outcome = (x) => {
      const o = k.outcome(x);
      if (!o) return o;
      assert.equal(k.fu(x)?.severity, o.state === 'logged' || o.carried ? undefined : o.state === 'pending' ? 'low' : 'medium', `the finding agrees: ${JSON.stringify(o)}`);
      const d = dq(x).out;
      assert.match(d, new RegExp(`^\\S+ {2}\\[${o.state}\\] {2}${o.shipped ? `${o.shipped.name} shipped "${o.shipped.pick}"` : ''}`), `detail agrees: ${d}`);
      if (o.state !== 'logged' && !o.carried) assert.match(k.fu(x).detail, new RegExp(o.shipped ? `${o.shipped.name} shipped "${o.shipped.pick}"` : 'is being built with'), 'the finding names what shipped');
      return o;
    };
    const shipped = (x) => outcome(x).shipped && `${outcome(x).shipped.name} ${outcome(x).shipped.pick}`;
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

    // they change their mind: what shipped (Store) isn't their pick (Save): owed again
    owner(['answer', q, '--choice', 'Save']);
    assert.ok(owedState(outcome(q)));
    assert.equal(k.fu(q)?.severity, 'medium');
    // "nothing changed" can't stand for an option they dropped
    refused(dq(q, ['--no-change', '--reason', 'fine as it is']), /console-60-a shipped "Store", and the owner's pick is "Save"/, 'no-change over a dropped pick');
    // stale work: one named for Store before they moved, one for Save; Save ships, then the stale one merges after
    ready(F, 'console-61-b');
    sup(['detail', q, '--follow-up', 'console-61-b', '--pick', 'Save']);
    sup(['merge', 'console-61-b']);
    assert.equal(outcome(q).state, 'logged');
    owner(['answer', q, '--choice', 'Store']);
    ready(F, 'console-62-c');
    sup(['detail', q, '--follow-up', 'console-62-c']);
    owner(['answer', q, '--choice', 'Save']);
    assert.equal(outcome(q).state, 'logged', 'Save shipped last in console-61-b: their pick is there');
    assert.deepEqual(outcome(q).works.map((w) => `${w.name} ${w.pick} ${w.state}`), ['console-60-a Store landed', 'console-61-b Save landed', 'console-62-c Store pending'], 'the card lists each record');
    sup(['merge', 'console-62-c']);
    assert.ok(owedState(outcome(q)), 'Store merged after Save: owed again');
    assert.equal(shipped(q), 'console-62-c Store');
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

    // work begun before the answer hears it first: naming it is refused until its worker is sent a message
    // a message sent before the answer is no tell of it (AU2): only one after it counts
    ready(F, 'console-65-e');
    sup(['send', 'console-65-e', 'a label question is with the owner']);
    owner(['answer', qE, '--choice', 'Store']);
    refused(dq(qE, ['--follow-up', 'console-65-e']), /was added before this answer[\s\S]*send console-65-e/, 'told first');
    sup(['send', 'console-65-e', 'the owner picked Store']);
    sup(['detail', qE, '--follow-up', 'console-65-e']);
    assert.equal(outcome(qE).state, 'pending');
    sup(['validate']);
  } finally { F.done(); }
});
