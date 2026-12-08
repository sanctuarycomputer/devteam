// Detail questions (ask --detail), PR #961 round 12 (finals W and X), inside round 11's model: the
// owner's latest word is the answer, with what they dropped, stale carriers, re-answers and the parked
// clock.
// - W1/W2: merged work still carrying an option the owner dropped is live, and no reading settles their
//   answer while it is: not --agrees, not --no-change, whatever they say, and not when their answer now
//   is the bare pick of the recommendation. Only a follow-up made for their answer now clears it (or
//   their own word taking the option up again). detail, the reader and validate refuse the same, and
//   validate judges what had merged by the act's time, so an act it took once it never fails later.
// - W3: a correction recorded from a thread turn (correct --from-turn) is dated at the turn, and a turn
//   said before the owner's answer now is refused, by correct and answer alike (W4's MUT-d).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { line as logLine, multiFixture } from './lib/kit.mjs';
import { DAY, MIN, SUP, kit, ready } from './lib/detail-round11.mjs';
import { stamp } from './lib/wait-trace.mjs';

// A carry-answer act written by hand (the supervisor's own line, as `act` would write one with a
// detail field), a minute ahead: validate and the reader must judge it as detail would.
let forged = 0;
function forge(F, k, q, reading, more, also = []) {
  const v = k.view(q);
  // now, not ahead: the kit writes each line after the newest in its file, so a line ahead of the
  // clock would push the supervisor's later lines past the owner's
  const d = new Date(Date.now() + forged++);
  const id = `a-${stamp(d)}-supervisor`;
  fs.appendFileSync(path.join(F.old, 'docs/devteam/run/log', `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), logLine({ op: 'new', type: 'act', class: 'carry-answer', what: `a hand ${reading}`, refs: [q, v.ticket, ...also], reversible: true, detail: { q, answered_at: v.answered_at, reading, ...more }, id, at: d.toISOString(), by: 'supervisor' }));
  return id;
}

test('detail questions, round 12 (W1, W2): merged work carrying what the owner dropped is settled by no reading, in detail, the reader and validate alike', () => {
  const F = multiFixture('detail-round12-live', { home: true });
  const { old, runIn } = F;
  try {
    const k = kit(F);
    const { owner, sup, dq, refused, fu, outcome } = k;
    const TM = 'console-02-merged';
    ready(F, TM);
    const q1 = k.saveStore(TM);
    const q2 = k.saveStore(TM);
    const q3 = k.saveStore(TM);
    sup(['merge', TM]);

    // ---- W's probe P1: Store, its follow-up merged, then the owner picks the recommendation itself on
    // the card: no words at all, and Store is live. Nothing the supervisor reads settles it
    owner(['answer', q1, '--choice', 'Store']);
    const FU1 = 'console-16-a2-fu';
    ready(F, FU1);
    sup(['detail', q1, '--follow-up', FU1]);
    sup(['merge', FU1]);
    owner(['answer', q1, '--choice', 'Save']);
    const o1 = outcome(q1);
    assert.equal(o1.matched, false);
    assert.equal(o1.state, 'follow-up');
    assert.deepEqual(o1.stale_merged, [{ name: FU1, pick: 'Store' }]);
    const live1 = new RegExp(`${FU1} merged their earlier "Store", which the owner has since dropped, so it is live now: no reading settles their answer while it is; only a follow-up made for their answer now puts it back`);
    refused(dq(q1, ['--agrees', '--read', `the owner dropped Store; ${FU1} is acceptable as it is`]), new RegExp(`--agrees: ${live1.source}`), 'P1: --agrees');
    refused(dq(q1, ['--no-change', `the owner dropped Store; ${FU1} is fine as it is`]), new RegExp(`--no-change: ${live1.source}`), 'P1: --no-change');
    refused(dq(q1), new RegExp(`It can't be agreement \\(${live1.source}`), 'P1: detail alone says why');
    refused(dq(q1, ['--follow-up', FU1]), new RegExp(`${FU1} merged their earlier "Store", which the owner has since dropped, so it can't put their answer now back`), 'P1: the merged work again');
    const f1 = fu(q1);
    assert.equal(f1?.severity, 'medium', 'P1: owed');
    assert.doesNotMatch(f1.suggestion, /--agrees|--no-change/, 'P1: no reading offered');
    // nor does the merged work named again by hand, its worker told or not: what merged can't change
    sup(['send', FU1, 'the owner now wants Save']);
    forge(F, k, q1, 'applies', {}, [FU1]);
    const o1h = k.outcomeIn(k.dataAt(2 * MIN), q1);
    assert.equal(o1h.state, 'follow-up', `a hand act naming ${FU1} again applies nothing`);
    assert.deepEqual(o1h.stale_merged, [{ name: FU1, pick: 'Store' }], 'and Store is still live');

    // ---- W's probe P2: the same with words ("never mind, keep Save"), closed with no change
    owner(['answer', q2, '--choice', 'Store']);
    const FU2 = 'console-17-n-fu';
    ready(F, FU2);
    sup(['detail', q2, '--follow-up', FU2]);
    sup(['merge', FU2]);
    owner(['answer', q2, 'Never mind, keep Save as it shipped']);
    // round 14: free words never change the pick: Store stands, and nothing is live yet; the supervisor
    // reads the words as Save and proposes it, and the owner's Confirm (their pick of Save) drops Store
    refused(dq(q2, ['--no-change', 'they keep what shipped']), /picks "Store", another option than "Save"/, 'P2: the pick Store stands');
    sup(['detail', q2, '--proposes', 'Save']);
    assert.equal(outcome(q2).proposed?.pick, 'Save');
    owner(['answer', q2, '--choice', 'Save']);
    refused(dq(q2, ['--no-change', `the owner dropped Store; ${FU2} is fine as it is`]), /--no-change: console-17-n-fu merged their earlier "Store", which the owner has since dropped, so it is live now/, 'P2: --no-change');
    refused(dq(q2, ['--agrees', '--read', `the owner dropped Store; ${FU2} is fine`]), /--agrees: console-17-n-fu merged their earlier "Store"/, 'P2: --agrees');

    // ---- the round's time-stable half: a reading taken while the stale work was held, before it
    // merged, stays good in validate after it merges; the reader owes the answer again from the merge
    owner(['answer', q3, '--choice', 'Store']);
    const FU3 = 'console-19-h-fu';
    ready(F, FU3);
    const a3 = sup(['detail', q3, '--follow-up', FU3]).trim();
    owner(['correct', a3, '--reason', 'Never mind, keep Save']);
    owner(['answer', q3, 'keep it as it shipped', '--choice', 'Save']);
    k.hold(FU3);
    const r3 = sup(['detail', q3, '--agrees', '--read', 'the owner dropped Store and keeps Save']).trim();
    assert.equal(outcome(q3).state, 'logged');
    sup(['ticket', 'release', FU3]);
    sup(['merge', FU3]);
    assert.deepEqual(outcome(q3).stale_merged, [{ name: FU3, pick: 'Store' }]);
    assert.equal(outcome(q3).state, 'follow-up', 'merged since: the reading settles nothing now');

    // ---- W2: validate agrees with detail. detail wrote nothing validate fails, and a hand act written
    // where detail refuses fails validate with detail's own words, and reads nothing
    const vOk = runIn(old, ['validate'], SUP);
    for (const q of [q1, q2, q3]) assert.doesNotMatch(`${vOk.out}\n${vOk.err}`, new RegExp(`(reads|closes) ${q}'s answer`), `validate takes what detail wrote on ${q}`);
    assert.doesNotMatch(`${vOk.out}\n${vOk.err}`, new RegExp(r3), 'the reading taken before the merge stays good');
    const h1 = forge(F, k, q1, 'agrees', { read: `the owner dropped Store; ${FU1} is acceptable as it is` });
    const h2 = forge(F, k, q2, 'no-change', { why: `the owner dropped Store; ${FU2} is fine as it is` });
    const vBad = k.at(2 * MIN, ['validate'], SUP);
    const said = `${vBad.out}\n${vBad.err}`;
    assert.match(said, new RegExp(`${h1}: reads ${q1}'s answer as agreeing \\(detail.reading agrees\\), which detail --agrees refuses: ${live1.source}`), said);
    assert.match(said, new RegExp(`${h2}: closes ${q2}'s answer with no change \\(detail.reading no-change\\), which detail --no-change refuses: console-17-n-fu merged their earlier "Store"`), said);
    assert.equal(k.fu(q1, k.findingsAt(2 * MIN))?.severity, 'medium', 'the reader reads the hand act as nothing');
    assert.equal(k.fu(q2, k.findingsAt(2 * MIN))?.severity, 'medium');

    // ---- the honest exit: a follow-up made for their answer now
    const FR = 'console-20-restore';
    ready(F, FR);
    k.okAt(3 * MIN, ['detail', q1, '--follow-up', FR]);
    assert.equal(k.outcomeIn(k.dataAt(3 * MIN + 1000), q1).state, 'pending');
    k.okAt(4 * MIN, ['merge', FR]);
    assert.equal(k.outcomeIn(k.dataAt(5 * MIN), q1).state, 'logged', 'Save is back');
  } finally { F.done(); }
});

test('detail questions, round 12 (W3): a thread turn is the owner\'s word at its own time; one older than the answer now is refused, by correct and answer alike', () => {
  const F = multiFixture('detail-round12-turns', { home: true });
  const { old, runIn } = F;
  try {
    const k = kit(F);
    const { owner, sup, refused, outcome } = k;
    const TM = 'console-02-merged';
    ready(F, TM);
    const q1 = k.saveStore(TM);
    const q2 = k.saveStore(TM);
    sup(['merge', TM]);

    // ---- W's probe P3: Store, its follow-up named; "Store please" in a thread on the question; then
    // the owner picks Save on the card. The older turn, recorded late, overrides nothing
    owner(['answer', q1, '--choice', 'Store']);
    const FU = 'console-18-o-fu';
    F.ticket(FU);
    const a1 = sup(['detail', q1, '--follow-up', FU]).trim();
    const T1 = k.thread(q1, 'The save button');
    const u1 = k.say(T1, 'Store please');
    owner(['answer', q1, '--choice', 'Save']);
    assert.equal(outcome(q1).state, 'stale', 'Save is the answer now; FU carries Store');
    const older = /the turn is no newer than the owner's answer now \(.*\); words said before it don't change it/;
    refused(runIn(old, ['correct', a1, '--from-turn', u1, '--said', 'Store please'], SUP), older, 'P3: correct --from-turn');
    // P3c (W4's MUT-d): the same turn as a new answer
    refused(runIn(old, ['answer', q1, 'Store', '--from-turn', u1], SUP), older, 'P3c: answer --from-turn');
    const o1 = outcome(q1);
    assert.equal(o1.state, 'stale', 'still stale');
    assert.equal(o1.fresh, 'Save', 'the card pick stays the answer now');

    // ---- a correction recorded from a turn is the owner's word when they said it: recorded four days
    // late, the answer now is four days old, and the finding is high
    owner(['answer', q2, '--choice', 'Store']);
    const FU2 = 'console-21-t-fu';
    F.ticket(FU2);
    const a2 = sup(['detail', q2, '--follow-up', FU2]).trim();
    const T2 = k.thread(q2, 'The save button again');
    const u2 = k.say(T2, 'Never mind, keep Save');
    k.okAt(4 * DAY, ['correct', a2, '--from-turn', u2, '--said', 'Never mind, keep Save'], SUP);
    const o2 = k.outcomeIn(k.dataAt(4 * DAY + MIN), q2);
    // round 14: their words pick nothing: the pick Store stands, and the corrected act names nothing
    assert.equal(o2.state, 'follow-up');
    assert.equal(o2.pick, 'Store');
    assert.equal(o2.fresh, 'Never mind, keep Save');
    assert.equal(k.fu(q2, k.findingsAt(4 * DAY + MIN))?.severity, 'high', 'aged from the turn, not from when it was recorded');
  } finally { F.done(); }
});
