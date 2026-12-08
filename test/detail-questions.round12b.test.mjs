// Detail questions (ask --detail), PR #961 round 12 (finals W and X), the half about the owner taking a
// dropped choice up again and about stale work:
// - X F1 (W4's MUT-a): Store, then "Never mind, keep Save", the follow-up held; then Store again, by a
//   card pick, or a recorded re-answer of it the owner confirms (round 14: the supervisor's label is a
//   proposal, and free words never change the pick): Store is no longer dropped, so the follow-up,
//   released and named again, is pending, not stale. Round 14: the owner drops Store by picking Save
//   (their words beside a correction pick nothing).
// - W minors: naming stale work again re-scopes it only with evidence (a send to its worker, or a change
//   to its ticket or plan, since the owner's latest word); detail refuses it otherwise, and a hand act
//   naming it again changes nothing. A ticket that replaces stale work carries what it carried until it
//   is itself stopped or re-scoped. A new answer recorded from chat is marked so on the card's data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { line as logLine, multiFixture } from './lib/kit.mjs';
import { kit, ready } from './lib/detail-round11.mjs';
import { stamp } from './lib/wait-trace.mjs';

test('detail questions, round 12 (X F1): the owner takes a dropped choice up again, by a pick or in words, and its follow-up is pending, not stale', () => {
  const F = multiFixture('detail-round12-repick', { home: true });
  try {
    const k = kit(F);
    const { owner, sup, outcome } = k;
    const TM = 'console-02-merged';
    ready(F, TM);
    const qPick = k.saveStore(TM);
    const qWords = k.saveStore(TM);
    sup(['merge', TM]);
    // round 14: in words, the supervisor's record of "Store after all" with the label Store is its
    // proposal; the owner's Confirm (their own pick of Store) takes Store back
    for (const [q, FU, again] of [[qPick, 'console-11-pick-fu', () => owner(['answer', qPick, '--choice', 'Store'])], [qWords, 'console-12-words-fu', () => { sup(['answer', qWords, 'Store', '--from-chat', '--said', 'Store after all']); assert.equal(outcome(qWords).proposed?.pick, 'Store', 'a proposal'); assert.equal(outcome(qWords).pick, 'Save', 'until confirmed'); owner(['answer', qWords, '--choice', 'Store']); }]]) {
      owner(['answer', q, '--choice', 'Store']);
      F.ticket(FU);
      const a = sup(['detail', q, '--follow-up', FU]).trim();
      owner(['correct', a, '--reason', 'Never mind, keep Save']);
      owner(['answer', q, 'keep Save, but call it Keep', '--choice', 'Save']);
      assert.equal(outcome(q).state, 'stale', `${q}: FU carries the Store they dropped`);
      k.hold(FU);
      assert.equal(outcome(q).state, 'follow-up', `${q}: held`);
      // Store again: taken up, no longer dropped
      again();
      sup(['ticket', 'release', FU]);
      assert.deepEqual(outcome(q).stale, [], `${q}: released, it carries their answer now`);
      // named again, with nothing re-scoped: it already carries Store
      sup(['detail', q, '--follow-up', FU]);
      const o = outcome(q);
      assert.equal(o.state, 'pending', `${q}: pending, not stale (${JSON.stringify(o)})`);
      assert.equal(o.target, FU);
      assert.deepEqual(o.stale, []);
    }
  } finally { F.done(); }
});

test('detail questions, round 12 (W minors): re-scoping stale work needs evidence, a replacement inherits staleness, and a chat re-answer is marked', () => {
  const F = multiFixture('detail-round12-rescope', { home: true });
  const { old } = F;
  try {
    const k = kit(F);
    const { owner, sup, dq, refused, outcome } = k;
    const TM = 'console-02-merged';
    ready(F, TM);
    const qSet = k.saveStore(TM);
    const qHand = k.saveStore(TM);
    const qRep = k.saveStore(TM);
    const qChat = k.saveStore(TM);
    sup(['merge', TM]);
    const stale = (q, FU) => {
      owner(['answer', q, '--choice', 'Store']);
      F.ticket(FU);
      const a = sup(['detail', q, '--follow-up', FU]).trim();
      owner(['correct', a, '--reason', 'Actually call it Keep']);
      owner(['answer', q, 'keep Save, but call it Keep', '--choice', 'Save']);
      assert.deepEqual(outcome(q).stale, [{ name: FU, pick: 'Store' }], `${q}: stale`);
      return a;
    };

    // ---- naming it again alone is refused; a change to its ticket since the owner's word is evidence
    const FS = 'console-13-set-fu';
    stale(qSet, FS);
    refused(dq(qSet, ['--follow-up', FS]), new RegExp(`${FS} still carries their earlier "Store", which they dropped since: naming it again doesn't change what it builds`), 'naming alone');
    sup(['ticket', 'set', FS, '--json', JSON.stringify({ title: 'call it Keep' })]);
    sup(['detail', qSet, '--follow-up', FS]);
    assert.equal(outcome(qSet).state, 'pending', 're-scoped by its ticket change');
    assert.deepEqual(outcome(qSet).stale, []);

    // ---- a hand act naming it again, with no evidence, changes nothing
    const FH = 'console-14-hand-fu';
    stale(qHand, FH);
    const v = k.view(qHand);
    const d = new Date();
    fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), logLine({ op: 'new', type: 'act', class: 'carry-answer', what: `will apply it in follow-up ticket ${FH}`, refs: [qHand, TM, FH], reversible: true, detail: { q: qHand, answered_at: v.answered_at, reading: 'applies' }, id: `a-${stamp(d)}-supervisor`, at: d.toISOString(), by: 'supervisor' }));
    const oh = outcome(qHand);
    assert.equal(oh.state, 'stale', 'still carries Store');
    assert.deepEqual(oh.stale, [{ name: FH, pick: 'Store' }]);

    // ---- a new answer recorded from chat is marked for the card, so the owner can check it (round 14:
    // read as another option than their pick, it is a proposal they confirm; read as no option, their words)
    owner(['answer', qChat, '--choice', 'Store']);
    sup(['answer', qChat, 'Save', '--from-chat', '--said', 'never mind, Save is fine']);
    const oc = outcome(qChat);
    assert.deepEqual(oc.proposed, { pick: 'Save', words: 'never mind, Save is fine', from: 'chat' });
    assert.equal(oc.pick, 'Store', 'until they confirm');
    sup(['answer', qChat, 'Store, in bold', '--from-chat', '--said', 'and make it bold']);
    const oc2 = outcome(qChat);
    assert.equal(oc2.proposed?.pick, 'Save', 'still waiting for their click');
    assert.equal(oc2.fresh, 'and make it bold');
    assert.equal(oc2.fresh_via, 'question');
    assert.equal(oc2.fresh_from, 'chat');

    // ---- superseded by a replacement, the replacement carries Store until it is stopped or re-scoped
    const FR = 'console-15-rep-fu';
    stale(qRep, FR);
    const RR = 'console-16-rep-new';
    F.ticket(RR);
    sup(['ticket', 'set', FR, '--json', JSON.stringify({ superseded_by: RR })]);
    assert.deepEqual(outcome(qRep).stale, [{ name: RR, pick: 'Store' }], 'the replacement inherits it');
    assert.equal(outcome(qRep).state, 'stale');
    refused(dq(qRep, ['--follow-up', RR]), new RegExp(`${RR} still carries their earlier "Store"`), 'the replacement, named alone');
    // and a hand act naming it alone is no re-scope either: it replaced work named before
    const vr = k.view(qRep);
    const dr = new Date();
    fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `supervisor-${dr.toISOString().slice(0, 7)}.jsonl`), logLine({ op: 'new', type: 'act', class: 'carry-answer', what: `will apply it in follow-up ticket ${RR}`, refs: [qRep, TM, RR], reversible: true, detail: { q: qRep, answered_at: vr.answered_at, reading: 'applies' }, id: `a-${stamp(dr)}-supervisor`, at: dr.toISOString(), by: 'supervisor' }));
    assert.deepEqual(outcome(qRep).stale, [{ name: RR, pick: 'Store' }], 'a hand act naming the replacement alone');
    sup(['send', RR, 'the owner now wants it called Keep']);
    sup(['detail', qRep, '--follow-up', RR]);
    const or = outcome(qRep);
    assert.equal(or.state, 'pending', 're-scoped');
    assert.deepEqual(or.stale, []);

  } finally { F.done(); }
});
