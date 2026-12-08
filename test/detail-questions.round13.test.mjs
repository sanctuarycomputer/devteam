// Detail questions (ask --detail), PR #961 round 13 (finals Y and Z), inside round 11's model:
// - Z1: a change of mind is a new answer ("Change my answer"), never a correction of anyone's call: it
//   adds no correction to the decisions, the learning totals or the misread count.
// - Z3: a let-go goal is let go on the card's data.
// Round 16 replaced what Y1, Y2 and the Y minors tested (detail-questions.round16 and round16-picks).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { json, multiFixture } from './lib/kit.mjs';
import { DAY, SUP, kit, ready } from './lib/detail-round11.mjs';
import { seenIn } from './lib/detail-seen.mjs';

test('detail questions, round 13 (Z1): a change of mind is a new answer, never a correction of anyone\'s call', () => {
  const F = seenIn(multiFixture('detail-round13-mind', { home: true }));
  const { old } = F;
  try {
    const k = kit(F);
    const { owner, sup, outcome } = k;
    const TM = 'console-02-merged';
    ready(F, TM);
    const q1 = k.saveStore(TM);
    const q2 = k.saveStore(TM);
    sup(['merge', TM]);
    const corrections = () => ({
      total: ((d) => (d.ooda ?? d).learning_totals.corrections)(k.dataAt(0)),
      rows: json(F.okIn(old, ['decisions', '--json'], SUP)).filter((r) => r.kind === 'correction').length,
      misread: json(F.okIn(old, ['metrics', '--json'], SUP)).efficiency?.detail_readings?.corrected ?? 0,
    });
    // the bare pick: the kit records it; then the owner changes their mind from the card's box
    owner(['answer', q1, '--choice', 'Save']);
    sup(['observe-metrics']);
    const m1 = outcome(q1);
    assert.equal(m1.matched, true);
    assert.ok(m1.act, 'the kit wrote its act');
    // the supervisor's reading of words; then the owner changes their mind
    owner(['answer', q2, 'Save works for me']);
    const r2 = sup(['detail', q2, '--no-change', '--reason', 'they agree with Save']).trim();
    const before = corrections();
    owner(['answer', q1, 'Store, I changed my mind']);
    owner(['answer', q2, 'Store, I changed my mind']);
    assert.deepEqual(corrections(), before, 'no correction anywhere');
    for (const [q, act] of [[q1, m1.act], [q2, r2]]) {
      const o = outcome(q);
      assert.equal(o.fresh, 'Store, I changed my mind', `${q}: the answer now`);
      assert.equal(o.fresh_via, 'question', `${q}: a new answer, not a correction of ${act}`);
      assert.equal(o.state, 'follow-up', `${q}: owed`);
    }
    // a misreading is still the owner's to correct, and counts as one
    const q3 = k.saveStore(TM);
    owner(['answer', q3, 'Save? hmm']);
    const r3 = sup(['detail', q3, '--no-change', '--reason', 'they agree with Save']).trim();
    const was = corrections();
    owner(['correct', r3, '--reason', 'That was a doubt, not a yes']);
    const now = corrections();
    assert.equal(now.total, was.total + 1, 'a misread reading corrected counts');
    assert.equal(now.misread, was.misread + 1);
  } finally { F.done(); }
});

test('detail questions, round 13 (Z3): a let-go goal is let go on the card\'s data, not parked', () => {
  const F = seenIn(multiFixture('detail-round13-letgo', { home: true }));
  try {
    const k = kit(F);
    const TL = 'console-50-letgo';
    const G = k.parkable('Dropped', 'dropped', TL);
    const qA = k.saveStore(TL);
    const qU = k.saveStore(TL);
    k.owner(['answer', qA, '--choice', 'Store']);
    k.owner(['goal', 'decide', G, 'let-go', '--owner']);
    const d = k.dataAt(2 * DAY);
    const a = d.ooda.answered.find((x) => x.id === qA)?.detail_outcome;
    assert.equal(a?.parked, true, `held, as parked is (${JSON.stringify(a)})`);
    assert.equal(a.let_go, true, 'and said to be let go');
    const u = d.ooda.answered.find((x) => x.id === qU);
    assert.equal(u?.detail_closed?.from, 'parked', `closed while let go (${JSON.stringify(u?.detail_closed)})`);
    assert.equal(u.detail_closed.let_go, true);
  } finally { F.done(); }
});
