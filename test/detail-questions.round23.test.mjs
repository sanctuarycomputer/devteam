// Detail questions (ask --detail), PR #961 round 23 (finals AQ and AR): a ticket that replaces stale work carries
// what it carried; detail --pick-now records that stale work now carries the owner's pick, even with nothing owed;
// a card says work shipped what they dropped only while it is so; and the question's own ticket keeps its pick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { json, multiFixture } from './lib/kit.mjs';
import { ready } from './lib/detail-round11.mjs';
import { TM, asked } from './lib/detail-round15.mjs';
import { seenIn } from './lib/detail-seen.mjs';

test('detail questions, round 23 (AQ1, AR): lineage, --pick-now, and the card while true', () => {
  const F = seenIn(multiFixture('detail-round23', { home: true }));
  try {
    const { k, qs: [qRep, qUn, qDrop, qNow, qCard] } = asked(F, 5);
    const { owner, sup, dq, refused, outcome } = k;
    const name = (q, t) => { ready(F, t); return sup(['detail', q, '--follow-up', t]).trim(); };
    const logged = (a) => json(F.okIn(F.old, ['log', '--id', a, '--json']))[0];
    const supersede = (t, by) => sup(['ticket', 'set', t, '--json', JSON.stringify({ superseded_by: by })]);
    const medium = (q, t, what) => {
      const f = k.fu(q);
      assert.equal(f?.severity, 'medium', `${what}: a finding`);
      assert.match(f.detail, new RegExp(`${t} is still on its way with "Store", which they dropped`), what);
    };
    const stale = (q) => outcome(q).stale.map((x) => `${x.name} ${x.pick}`);
    // Store in its ticket, then Save closed with nothing changed: that ticket is stale
    const storeThenSave = (q, t) => {
      owner(['answer', q, '--choice', 'Store']);
      name(q, t);
      owner(['answer', q, '--choice', 'Save']);
      sup(['detail', q, '--no-change', '--reason', 'it still says Save']);
    };

    // AQ1: superseded by a replacement that is then named for a later remark: it carries Store, and its merge reopens
    storeThenSave(qRep, 'console-80-store');
    ready(F, 'console-81-again');
    supersede('console-80-store', 'console-81-again');
    assert.deepEqual(stale(qRep), ['console-81-again Store'], 'the replacement carries Store');
    medium(qRep, 'console-81-again', 'replaced');
    assert.match(sup(['detail', qRep]), /console-81-again is still on its way with "Store" \(it replaced console-80-store, and carries what that carried\)/);
    owner(['answer', qRep, 'thanks!']);
    sup(['send', 'console-81-again', 'the owner said thanks']);
    assert.equal(logged(sup(['detail', qRep, '--follow-up', 'console-81-again']).trim()).detail.pick, undefined);
    medium(qRep, 'console-81-again', 'named for the thanks');
    sup(['merge', 'console-81-again']);
    k.owed(qRep, 'the replacement merged with Store');
    assert.match(sup(['detail', qRep]), /owed w-\S+: "Save"\n/);

    // a replacement nobody named: the same
    storeThenSave(qUn, 'console-82-store');
    ready(F, 'console-83-again');
    supersede('console-82-store', 'console-83-again');
    medium(qUn, 'console-83-again', 'an unnamed replacement');
    sup(['merge', 'console-83-again']);
    k.owed(qUn, 'the unnamed replacement merged');

    // superseded by work that had already merged: dropped, nothing handed on
    storeThenSave(qDrop, 'console-84-store');
    supersede('console-84-store', TM);
    assert.deepEqual(stale(qDrop), []);
    k.settled(qDrop, 'dropped');

    // AR F1, F2: after a nothing-changed, stale work can't be named for anything, but --pick-now records that it now
    // carries Save, once its worker was told; the finding and the card clear, and its merge reopens nothing
    storeThenSave(qNow, 'console-85-store');
    medium(qNow, 'console-85-store', 'stale');
    assert.match(sup(['detail', qNow]), /tell its worker their pick now \(send console-85-store "…"\), then record it: detail \S+ --follow-up console-85-store --pick-now/);
    refused(dq(qNow, ['--follow-up', 'console-85-store']), /nothing is owed.*detail \S+ --follow-up console-85-store --pick-now/, 'nothing owed');
    refused(dq(qNow, ['--follow-up', 'console-85-store', '--pick-now']), /tell its worker the owner's answer first/, 'its worker not told');
    // (round 24: a tell that names the option is itself what the work carries; this one names none, so --pick-now records it)
    sup(['send', 'console-85-store', 'the owner went back: build what they picked now']);
    const now = logged(sup(['detail', qNow, '--follow-up', 'console-85-store', '--pick-now']).trim());
    assert.equal(now.detail.pick, 'Save');
    assert.deepEqual(stale(qNow), []);
    assert.equal(k.fu(qNow)?.severity ?? 'low', 'low', 'no longer a finding above low');
    sup(['merge', 'console-85-store']);
    k.settled(qNow, 'it merged with Save');
    assert.deepEqual(outcome(qNow).stale_merged, []);

    // the card: stale work that merged "shipped what you dropped" only until the supervisor says Save is there again
    storeThenSave(qCard, 'console-86-store');
    sup(['merge', 'console-86-store']);
    k.owed(qCard, 'Store merged over Save');
    assert.deepEqual(outcome(qCard).stale_merged.map((x) => x.name), ['console-86-store']);
    // (round 24, AS5: "nothing changed" now needs work that merged with Save since, as --evidence)
    refused(dq(qCard, ['--no-change', '--reason', 'its worker built Save after all: it says Save']), /console-86-store merged with "Store" after the owner picked "Save".*--evidence/, 'no evidence');
    ready(F, 'console-79-back');
    sup(['merge', 'console-79-back']);
    sup(['detail', qCard, '--no-change', '--reason', 'console-79-back put Save back', '--evidence', 'console-79-back']);
    k.settled(qCard, 'looked at');
    assert.deepEqual(outcome(qCard).stale_merged, [], 'no longer said to have shipped what they dropped');
    sup(['validate']);
  } finally { F.done(); }
});

test('detail questions, round 23 (AR N1): the question\'s own ticket named again for words keeps the pick it was given', () => {
  const F = seenIn(multiFixture('detail-round23-own', { home: true }));
  try {
    const { k } = asked(F, 0);
    const T = 'console-87-own';
    ready(F, T);
    const q = k.saveStore(T);
    k.owner(['answer', q, '--choice', 'Store']);
    k.sup(['detail', q, '--applied-in', T]);
    k.owner(['answer', q, 'and bold']);
    k.sup(['detail', q, '--applied-in', T]);
    k.owner(['answer', q, '--choice', 'Save']);
    assert.deepEqual(k.outcome(q).stale.map((x) => `${x.name} ${x.pick}`), [`${T} Store`], 'it still carries Store');
  } finally { F.done(); }
});
