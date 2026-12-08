// Detail questions (ask --detail), PR #961 round 14 (finals AA and AB): one rule replaces the guessing.
// - The owner's pick is the owner's alone: their card pick (answer --choice, the card's chips), or words
//   that are exactly an option's label. Free words never change it. An option is dropped when the
//   owner's pick now is another option and an earlier pick of theirs was it.
// - Words the supervisor records from a thread or chat may carry its proposal (the label it recorded),
//   and words with no pick of their own its reading as one (detail --proposes): shown on the card to
//   Confirm or Change in one click. Until the owner confirms, their earlier pick stands: a proposal never
//   takes back a dropped option, even one whose work merged (AA2), and is no correction of anyone.
// - Restating the pick in force drops nothing and makes nothing stale (AB F1), in chips or in words.
//   Round 15: only a bare re-pick settles itself; words beside it, and going back to an option, are the
//   supervisor's to act on (detail-questions.round15).
// - AA1: a chore's merges count from when the answer it carried was given; a restart never hides
//   merged dropped work.
// - AA3: words naming a dropped option beside another pick leave the pick; the supervisor's exits are
//   honest (apply the pick, or propose its reading for the owner to confirm).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, line as logLine, multiFixture } from './lib/kit.mjs';
import { stamp } from './lib/wait-trace.mjs';
import { DAY, MIN, SUP, kit, ready } from './lib/detail-round11.mjs';

// Store picked, its follow-up named and merged: Store is on main
function shipStore(F, k, q, FU) {
  k.owner(['answer', q, '--choice', 'Store']);
  ready(F, FU);
  const a = k.sup(['detail', q, '--follow-up', FU]).trim();
  k.sup(['merge', FU]);
  return a;
}

test('detail questions, round 14 (AA2): a supervisor label never takes back a dropped option; only the owner\'s confirm does', () => {
  const F = multiFixture('detail-round14-label', { home: true });
  const { old } = F;
  try {
    const k = kit(F);
    const { owner, sup, dq, refused, outcome } = k;
    const TM = 'console-02-merged';
    ready(F, TM);
    const qs = Array.from({ length: 4 }, () => k.saveStore(TM));
    sup(['merge', TM]);
    const corrections = () => ({
      total: ((d) => (d.ooda ?? d).learning_totals.corrections)(k.dataAt(0)),
      rows: json(F.okIn(old, ['decisions', '--json'], SUP)).filter((r) => r.kind === 'correction').length,
      misread: json(F.okIn(old, ['metrics', '--json'], SUP)).efficiency?.detail_readings?.corrected ?? 0,
    });
    const said = ['never Store', 'Store was a mistake', 'no', 'Store after all'];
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
      assert.deepEqual(o.proposed, { pick: 'Store', words: said[i], from: 'chat' }, `${said[i]}: shown to confirm`);
      assert.deepEqual(o.dropped, ['Store'], `${said[i]}: Store still dropped`);
      assert.deepEqual(o.stale_merged, [{ name: FU, pick: 'Store' }], `${said[i]}: still live: the label took nothing back`);
      refused(dq(q, ['--agrees', '--read', 'Store was dropped; the owner keeps Save']), new RegExp(`${FU} merged their earlier "Store"`), `${said[i]}: no reading settles it`);
      // the finding names the waiting proposal and the exit
      const f = k.fu(q);
      assert.match(f.detail, /which you read as "Store", wait for their Confirm on the card/, `${said[i]}: ${f.detail}`);
    });
    assert.deepEqual(corrections(), before, 'proposing is no correction anywhere');
    // the owner's confirm takes Store back (the card's Confirm posts their own pick of it)
    const [q1, q2] = qs;
    owner(['answer', q1, '--choice', 'Store']);
    const c1 = outcome(q1);
    assert.equal(c1.pick, 'Store');
    assert.equal(c1.proposed, null, 'confirmed');
    assert.deepEqual(c1.stale_merged, [], 'Store taken back by the owner\'s confirm');
    assert.deepEqual(c1.dropped, ['Save'], 'and Save is the one dropped now');
    // Change: the owner re-picks Save; the proposal goes, nothing else changes
    owner(['answer', q2, '--choice', 'Save']);
    const c2 = outcome(q2);
    assert.equal(c2.proposed, null, 'rejected');
    assert.equal(c2.pick, 'Save');
    assert.deepEqual(c2.stale_merged, [{ name: 'console-31-fu', pick: 'Store' }], 'still live: only a follow-up for Save puts it back');
    assert.deepEqual(corrections(), before, 'confirming or changing is no correction either');
  } finally { F.done(); }
});

test('detail questions, round 14 (AB F1, AA3): restating the pick changes nothing, and words beside another pick never deadlock', () => {
  const F = multiFixture('detail-round14-restate', { home: true });
  try {
    const k = kit(F);
    const { owner, sup, dq, refused, outcome } = k;
    const TM = 'console-02-merged';
    ready(F, TM);
    const [qChip, qWords, qTerm, qAA3, qNo, qRe] = Array.from({ length: 6 }, () => k.saveStore(TM));
    sup(['merge', TM]);

    // AB F1 in chips: Store picked, its follow-up named; the owner picks Store again, bare
    owner(['answer', qChip, '--choice', 'Store']);
    ready(F, 'console-41-chip-fu');
    sup(['detail', qChip, '--follow-up', 'console-41-chip-fu']);
    owner(['answer', qChip, '--choice', 'Store']);
    let o = outcome(qChip);
    assert.equal(o.state, 'pending', `no change: the follow-up still applies it (${JSON.stringify(o)})`);
    assert.deepEqual([o.stale, o.dropped], [[], []], 'nothing stale, nothing dropped');
    // AB F1 in chips with words: "Store, definitely" beside the pick Store
    owner(['answer', qWords, '--choice', 'Store']);
    ready(F, 'console-42-words-fu');
    sup(['detail', qWords, '--follow-up', 'console-42-words-fu']);
    owner(['answer', qWords, 'definitely', '--choice', 'Store']);
    o = outcome(qWords);
    assert.equal(o.state, 'follow-up', `restated with words: they are read (${JSON.stringify(o)})`);
    assert.deepEqual([o.stale, o.dropped], [[], []]);
    sup(['detail', qWords, '--follow-up', 'console-42-words-fu']);
    sup(['merge', 'console-42-words-fu']);
    assert.equal(outcome(qWords).state, 'logged', 'and lands');
    // AB F1 in free words from the terminal: the pick stands; the words are read; the honest exit is
    // naming the same follow-up again (it carries the pick), and nothing is stale on the way
    owner(['answer', qTerm, '--choice', 'Store']);
    ready(F, 'console-43-term-fu');
    sup(['detail', qTerm, '--follow-up', 'console-43-term-fu']);
    owner(['answer', qTerm, 'Store, definitely']);
    o = outcome(qTerm);
    assert.equal(o.pick, 'Store', 'free words never change the pick');
    assert.deepEqual([o.stale, o.dropped], [[], []], 'nothing stale, nothing dropped');
    assert.equal(o.state, 'follow-up', 'their words are read');
    sup(['detail', qTerm, '--follow-up', 'console-43-term-fu']);
    assert.equal(outcome(qTerm).state, 'pending', 'the same follow-up, named again: accepted');
    sup(['merge', 'console-43-term-fu']);
    o = outcome(qTerm);
    assert.equal(o.state, 'logged', `merged: settled (${JSON.stringify(o)})`);
    assert.deepEqual([o.stale, o.stale_merged], [[], []]);

    // free words, then the bare pick again: the words are still the supervisor's to act on (round 15)
    owner(['answer', qRe, '--choice', 'Store']);
    F.ticket('console-48-re-fu');
    sup(['detail', qRe, '--follow-up', 'console-48-re-fu']);
    owner(['answer', qRe, 'hmm, maybe']);
    assert.equal(outcome(qRe).state, 'follow-up', 'their words are read');
    refused(dq(qRe, ['--proposes', 'Store']), /"Store" is their pick in force already; apply it/, 'proposing the pick in force');
    owner(['answer', qRe, '--choice', 'Store']);
    o = outcome(qRe);
    assert.equal(o.state, 'follow-up', `the bare pick closes nothing (${JSON.stringify(o)})`);
    refused(dq(qRe, ['--proposes', 'Save']), /picked "Store" again after those words: that is their choice, nothing to propose/, 'proposing over the owner\'s own pick');

    // AA3: Store merged, the owner picks Save, then writes "Store, definitely" with no pick
    shipStore(F, k, qAA3, 'console-44-aa3-fu');
    owner(['answer', qAA3, '--choice', 'Save']);
    owner(['answer', qAA3, 'Store, definitely']);
    o = outcome(qAA3);
    assert.equal(o.pick, 'Save', 'their pick stands');
    assert.deepEqual(o.stale_merged, [{ name: 'console-44-aa3-fu', pick: 'Store' }]);
    // exit 1: the supervisor reads the words as Store and proposes it: the owner's one click
    sup(['detail', qAA3, '--proposes', 'Store']);
    o = outcome(qAA3);
    assert.deepEqual(o.proposed, { pick: 'Store', words: 'Store, definitely', from: 'cli' }, 'shown to confirm');
    refused(dq(qAA3, ['--proposes', 'Save']), /already waits for their Confirm/, 'one proposal at a time');
    owner(['answer', qAA3, '--choice', 'Store']);
    o = outcome(qAA3);
    assert.deepEqual([o.pick, o.stale_merged, o.proposed], ['Store', [], null], `confirmed: Store taken back (${JSON.stringify(o)})`);
    // Store's merged follow-up is the supervisor's to name: no new ticket, and no guess of the kit's
    assert.equal(o.state, 'follow-up', 'the kit settles nothing by itself');
    sup(['detail', qAA3, '--no-change', 'Store is live; Save was dropped', '--evidence', 'console-44-aa3-fu']);
    assert.equal(outcome(qAA3).state, 'logged', 'the merged work for Store shows it');
    assert.deepEqual(k.above(qAA3), [], 'nothing left above low');
    // exit 2 (the same state, read as Save): a follow-up for their pick carries it, never stale on merge
    shipStore(F, k, qNo, 'console-45-no-fu');
    owner(['answer', qNo, '--choice', 'Save']);
    owner(['answer', qNo, 'Store, definitely']);
    ready(F, 'console-46-no-fu2');
    sup(['detail', qNo, '--follow-up', 'console-46-no-fu2']);
    o = outcome(qNo);
    assert.deepEqual(o.stale, [], 'the follow-up for Save carries Save');
    sup(['merge', 'console-46-no-fu2']);
    o = outcome(qNo);
    assert.equal(o.state, 'logged', `its merge puts the answer now back (${JSON.stringify(o)})`);
    assert.deepEqual(k.above(qNo, k.findingsAt(4 * DAY)), [], 'nothing left, days on');
  } finally { F.done(); }
});

test('detail questions, round 14 (AA1): a chore restart never hides merged dropped work', () => {
  const F = multiFixture('detail-round14-chore', { home: true });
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
    refused(dq(q, ['--chore', 'relabel']), /chore-relabel merged their earlier "Store", which the owner has since dropped/, 're-scoping merged work');
    // nor does a hand act naming it again after the send: what merged can't be re-scoped
    const v = k.view(q);
    const d = new Date();
    fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), logLine({ op: 'new', type: 'act', class: 'carry-answer', what: 'will apply it in chore-relabel', refs: [q, TM, 'chore-relabel'], reversible: true, detail: { q, answered_at: v.answered_at, reading: 'applies' }, id: `a-${stamp(d)}-supervisor`, at: d.toISOString(), by: 'supervisor' }));
    assert.deepEqual(outcome(q).stale_merged, live, 'a hand act re-scopes nothing that merged');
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
