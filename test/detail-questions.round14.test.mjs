// Detail questions (ask --detail), PR #961 round 14 (finals AA and AB): one rule replaces the guessing.
// - The owner's pick is the owner's alone: their card pick (answer --choice, the card's chips), or words
//   that are exactly an option's label. Free words never change it. An option is dropped when the
//   owner's pick now is another option and an earlier pick of theirs was it.
// - Words the supervisor records from a thread or chat may carry its proposal (the label it recorded),
//   and words with no pick of their own its reading as one (detail --proposes): shown on the card to
//   Confirm or Change in one click. Until the owner confirms, their earlier pick stands: a proposal never
//   takes back a dropped option, even one whose work merged (AA2), and is no correction of anyone.
// - AA1: a chore's merges count from when it was first named; a restart never hides merged dropped work.
// Round 16: every answer is owed until an act names it, so restating a pick is too (round15-words).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { json, multiFixture } from './lib/kit.mjs';
import { DAY, MIN, SUP, kit, ready } from './lib/detail-round11.mjs';
import { seenIn } from './lib/detail-seen.mjs';

// Store picked, its follow-up named and merged: Store is on main
function shipStore(F, k, q, FU) {
  k.owner(['answer', q, '--choice', 'Store']);
  ready(F, FU);
  const a = k.sup(['detail', q, '--follow-up', FU]).trim();
  k.sup(['merge', FU]);
  return a;
}

test('detail questions, round 14 (AA2): a supervisor label never takes back a dropped option; only the owner\'s confirm does', () => {
  const F = seenIn(multiFixture('detail-round14-label', { home: true }));
  const { old } = F;
  try {
    const k = kit(F);
    const { owner, sup, dq, refused, outcome } = k;
    const TM = 'console-02-merged';
    ready(F, TM);
    const qs = Array.from({ length: 2 }, () => k.saveStore(TM));
    sup(['merge', TM]);
    const corrections = () => ({
      total: ((d) => (d.ooda ?? d).learning_totals.corrections)(k.dataAt(0)),
      rows: json(F.okIn(old, ['decisions', '--json'], SUP)).filter((r) => r.kind === 'correction').length,
      misread: json(F.okIn(old, ['metrics', '--json'], SUP)).efficiency?.detail_readings?.corrected ?? 0,
    });
    const said = ['never Store', 'Store after all'];
    const before = corrections();
    qs.forEach((q, i) => {
      const FU = `console-3${i}-fu`;
      shipStore(F, k, q, FU);
      owner(['answer', q, '--choice', 'Save']);
      assert.deepEqual(outcome(q).stale_merged, [{ name: FU, pick: 'Store' }], `${said[i]}: Store live once Save is picked`);
      const r = sup(['answer', q, 'Store', '--from-chat', '--said', said[i]]);
      assert.match(r, /is a proposal: it waits for their Confirm on the card, and until then their pick stays "Save"/, `${said[i]}: told it waits`);
      const o = outcome(q);
      assert.equal(o.pick, 'Save', `${said[i]}: the owner's pick stands (${JSON.stringify(o)})`);
      assert.equal(o.pick_owner, true);
      assert.deepEqual(o.proposed, [{ pick: 'Store', words: said[i], from: 'chat' }], `${said[i]}: shown to confirm`);
      assert.deepEqual(o.dropped, ['Store'], `${said[i]}: Store still dropped`);
      assert.deepEqual(o.stale_merged, [{ name: FU, pick: 'Store' }], `${said[i]}: still live: the label took nothing back`);
      refused(dq(q, ['--agrees', '--read', 'Store was dropped; the owner keeps Save']), new RegExp(`${FU} was named for an earlier answer`), `${said[i]}: no reading settles it`);
      // the finding names the waiting proposal and the exit
      const f = k.fu(q);
      assert.match(f.detail, /which you read as "Store", waits for their Confirm/, `${said[i]}: ${f.detail}`);
    });
    assert.deepEqual(corrections(), before, 'proposing is no correction anywhere');
    // the owner's confirm takes Store back (the card's Confirm posts their own pick of it)
    const [q1, q2] = qs;
    owner(['answer', q1, '--choice', 'Store']);
    const c1 = outcome(q1);
    assert.equal(c1.pick, 'Store');
    assert.deepEqual(c1.proposed, [], 'confirmed');
    assert.deepEqual(c1.stale_merged, [], 'Store taken back by the owner\'s confirm');
    assert.deepEqual(c1.dropped, ['Save'], 'and Save is the one dropped now');
    // Change: the owner re-picks Save; the proposal goes, nothing else changes
    owner(['answer', q2, '--choice', 'Save']);
    const c2 = outcome(q2);
    assert.deepEqual(c2.proposed, [], 'rejected');
    assert.equal(c2.pick, 'Save');
    assert.deepEqual(c2.stale_merged, [{ name: 'console-31-fu', pick: 'Store' }], 'still live: only a follow-up for Save puts it back');
    assert.deepEqual(corrections(), before, 'confirming or changing is no correction either');
  } finally { F.done(); }
});

test('detail questions, round 14 (AA1): a chore restart never hides merged dropped work', () => {
  const F = seenIn(multiFixture('detail-round14-chore', { home: true }));
  const { old } = F;
  try {
    const k = kit(F);
    const { owner, sup, dq, refused, outcome } = k;
    const TM = 'console-02-merged';
    ready(F, TM);
    const q = k.saveStore(TM);
    sup(['merge', TM]);
    F.g(['branch', 'chore-relabel', 'HEAD'], old);
    owner(['answer', q, '--choice', 'Store']);
    sup(['chore', 'adopt', 'relabel', '--for', q]);
    sup(['detail', q, '--chore', 'relabel']);
    sup(['act', '--class', 'merge-chore', '--refs', 'chore-relabel', '--', `merged chore-relabel at ${F.g(['rev-parse', 'HEAD'], old)}`]);
    // the bare pick of the recommendation: Store is live
    owner(['answer', q, '--choice', 'Save']);
    const live = [{ name: 'chore-relabel', pick: 'Store' }];
    assert.deepEqual(outcome(q).stale_merged, live, 'merged with Store');
    // restarted for the answer: the earlier merge still shipped Store
    sup(['chore', 'adopt', 'relabel', '--for', q]);
    let o = outcome(q);
    assert.deepEqual([o.stale_merged, o.stale], [live, []], `a restart hides nothing (${JSON.stringify(o)})`);
    sup(['send', 'chore-relabel', 'the owner now wants Save']);
    refused(dq(q, ['--chore', 'relabel']), /chore-relabel has already merged/, 're-scoping merged work');
    // nor does a hand act naming it again after the send
    sup(['act', '--class', 'carry-answer', '--refs', q, 'chore-relabel', '--', 'will apply it in chore-relabel']);
    assert.notEqual(outcome(q).state, 'logged', 'a hand act settles nothing');
    // dropping it hides nothing either
    sup(['chore', 'drop', 'relabel', '--reason', 'the owner dropped Store']);
    o = outcome(q);
    assert.deepEqual(o.stale_merged, live, 'dropped: still live');
    assert.notEqual(o.state, 'logged');
    assert.equal(k.fu(q, k.findingsAt(4 * DAY))?.severity, 'high', 'and it ages');
    // the honest exit: a follow-up made for Save
    ready(F, 'console-47-chore-fu');
    sup(['detail', q, '--follow-up', 'console-47-chore-fu']);
    sup(['merge', 'console-47-chore-fu']);
    assert.equal(outcome(q).state, 'logged', 'Save put back');
    assert.deepEqual(k.above(q, k.findingsAt(4 * DAY + MIN)), [], 'cleared');
  } finally { F.done(); }
});
