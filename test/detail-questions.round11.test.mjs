// Detail questions (ask --detail), PR #961 round 11 (finals U and V). Rounds 9 to 11 kept finding
// change-of-mind paths the patched rules missed, so round 11 reads the answer through one model:
// - The owner's latest word on the question is the current answer, whichever path it came by: their
//   answer, a correction of an act on it, or a re-answer of the question itself (answer on an answered
//   detail question: the card's box, their terminal, or answer --from-turn|--from-chat), with or
//   without an act in between (U1).
// - The current answer has an origin and the options the owner dropped along the way, kept through
//   any later word that doesn't take them up again (U2), free words read as differing included (V4).
//   Every settling reading (--agrees, --no-change) names each, and gets the second look.
// - Work named to carry an option the owner since dropped is stale: still on its way, nothing settles
//   the answer until it is stopped (held, superseded) or re-scoped (send, then named again); merged,
//   a reading names it and why it is acceptable, or a follow-up puts the answer now back (V1, V3).
// - Nothing ages while the question's goal is parked or let go; its clock starts again when the goal
//   runs (V2). The parked close says it is set aside, not gone ahead (N2), counted from the newest hold
//   (U's minor).
// The second test is the property the design rests on: every finding state these rounds reach has an
// accepted, honest command that clears it (no detail finding above low is left on the question).
// Round 12 (X F6): split, so no file runs near the 600 s timeout: the parked clock and the honest-exit
// property are in detail-questions.round11-exits, and the helpers in lib/detail-round11.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { line as logLine, multiFixture } from './lib/kit.mjs';
import { SUP, kit, ready } from './lib/detail-round11.mjs';

test('detail questions, round 11: the owner\'s latest word is the answer, what they dropped stays dropped, stale work is stopped or re-scoped, and a parked goal holds the clock', () => {
  const F = multiFixture('detail-round11', { home: true });
  const { old, okIn, runIn } = F;
  try {
    const k = kit(F);
    const { owner, sup, dq, refused, fu, look, outcome } = k;
    const TM = 'console-02-merged';
    ready(F, TM);
    const qU1 = k.saveStore(TM);
    const qU1b = k.saveStore(TM);
    const qP1 = k.saveStore(TM);
    const qP2 = k.saveStore(TM);
    const qA = k.saveStore(TM);
    const qA2 = k.saveStore(TM);
    const qB = k.saveStore(TM);
    const qV4 = k.saved(TM);
    const qN = k.saved(TM);
    sup(['merge', TM]);

    // ---- U1 (probe 2): Store picked on the card, then "never mind, keep Save" in a thread on the
    // question, before any act. The supervisor records it as their new answer (answer --from-turn)
    owner(['answer', qU1, '--choice', 'Store']);
    assert.equal(outcome(qU1).state, 'follow-up');
    const TU = k.thread(qU1, 'The save button');
    const uU = k.say(TU, 'Never mind, keep Save as it shipped');
    sup(['answer', qU1, 'Save', '--from-turn', uU]);
    const oU = outcome(qU1);
    assert.equal(oU.fresh, 'Never mind, keep Save as it shipped', 'their latest word is the answer now');
    assert.equal(oU.fresh_via, 'question', 'a new answer, with no act to correct');
    assert.equal(oU.state, 'follow-up');
    assert.doesNotMatch(fu(qU1).suggestion, /can't be agreement/, 'Store is no longer demanded');
    assert.match(fu(qU1).detail, /the owner answered again \("Never mind, keep Save as it shipped"\): that is their answer now/);
    refused(dq(qU1, ['--agrees', '--read', 'they keep Save']), /the owner answered again since their earlier answer "Store": --read must say why "Store" no longer stands, naming it/, 'U1: the drop is named');
    sup(['detail', qU1, '--agrees', '--read', 'the owner dropped Store and keeps Save']);
    assert.equal(fu(qU1), undefined, 'U1: cleared honestly');
    assert.match(look(qU1)?.detail ?? '', /they answered again since their earlier "Store"/, 'U1: and given the second look');
    // the same turn can't be recorded twice
    refused(runIn(old, ['answer', qU1, 'Save', '--from-turn', uU], SUP), /already corrected|already settled|one span settles one thing/, 'U1: one turn, one binding');
    // and the owner's own new answer, from their terminal, works the same with no act
    owner(['answer', qU1b, '--choice', 'Store']);
    owner(['answer', qU1b, 'Actually keep Save']);
    assert.equal(outcome(qU1b).fresh, 'Actually keep Save');
    refused(dq(qU1b, ['--no-change', 'what shipped is fine']), /naming it/, 'U1 terminal: the drop is named');
    sup(['detail', qU1b, '--no-change', 'the owner dropped Store: Save as shipped']);
    assert.equal(outcome(qU1b).state, 'logged');

    // ---- U2, P1: Store, then its follow-up FU1 named; "never mind" corrects FU1's act; that reading is
    // corrected in turn ("No, I did not drop it"). Store stays dropped through the second correction
    owner(['answer', qP1, '--choice', 'Store']);
    const FU1 = 'console-11-p1-fu';
    F.ticket(FU1);
    const aP1 = sup(['detail', qP1, '--follow-up', FU1]).trim();
    owner(['correct', aP1, '--reason', 'Never mind, keep Save']);
    assert.equal(outcome(qP1).state, 'stale', 'FU1 still carries Store');
    k.hold(FU1);
    assert.equal(outcome(qP1).state, 'follow-up', 'held: stopped');
    const rP1 = sup(['detail', qP1, '--agrees', '--read', 'the owner dropped Store and keeps Save']).trim();
    owner(['correct', rP1, '--reason', 'No, I did not drop it. Go ahead as I first said.']);
    const oP1 = outcome(qP1);
    assert.equal(oP1.fresh, 'No, I did not drop it. Go ahead as I first said.');
    assert.equal(oP1.state, 'follow-up');
    refused(dq(qP1, ['--agrees', '--read', 'they are happy with what shipped']), new RegExp(`the owner corrected ${aP1}, which applied their earlier answer "Store": --read must say why "Store" no longer stands, naming it`), 'U2 P1: the guard holds through a second correction');
    assert.match(fu(qP1).suggestion, /they dropped their earlier "Store"/, 'U2 P1: and the finding says so');
    // honest: they want Store after all; FU1 is released, its worker told, and named again for their
    // answer now (round 12: naming it again alone re-scopes nothing, and is refused)
    sup(['ticket', 'release', FU1]);
    refused(dq(qP1, ['--follow-up', FU1]), new RegExp(`${FU1} still carries their earlier "Store", which they dropped since: naming it again doesn't change what it builds\\. Re-scope it first \\(tell its worker their answer now: send ${FU1}`), 'U2 P1: naming alone');
    sup(['send', FU1, 'the owner wants what they first chose: build it as their answer now says']);
    sup(['detail', qP1, '--follow-up', FU1]);
    assert.equal(outcome(qP1).state, 'pending', 'U2 P1: re-scoped, FU1 carries their answer now');
    // U2, P2: the same with --no-change
    owner(['answer', qP2, '--choice', 'Store']);
    owner(['answer', qP2, 'never mind, keep Save']);
    const nP2 = sup(['detail', qP2, '--no-change', 'the owner dropped Store']).trim();
    owner(['correct', nP2, '--reason', 'That is wrong, I want what I first chose']);
    refused(dq(qP2, ['--no-change', 'Save is what shipped']), /--no-change must say why "Store" no longer stands, naming it/, 'U2 P2');

    // ---- V1, probe A: Store's follow-up merged, then "never mind, keep Save". Store is live; closing it
    // must name the merged work, or a follow-up puts Save back
    owner(['answer', qA, '--choice', 'Store']);
    const FUA = 'console-12-a-fu';
    ready(F, FUA);
    const aA = sup(['detail', qA, '--follow-up', FUA]).trim();
    sup(['merge', FUA]);
    owner(['correct', aA, '--reason', 'Never mind, keep Save as it shipped']);
    const oA = outcome(qA);
    assert.deepEqual(oA.stale_merged, [{ name: FUA, pick: 'Store' }], 'Store is live');
    assert.equal(oA.state, 'follow-up');
    // round 12 (W1): no reading settles it, however it is worded, naming the merged work or not
    refused(dq(qA, ['--no-change', 'the owner dropped Store: Save as shipped']), new RegExp(`--no-change: ${FUA} merged their earlier "Store", which the owner has since dropped, so it is live now: no reading settles their answer while it is`), 'V1 A');
    refused(dq(qA, ['--no-change', `the owner dropped Store; ${FUA} is acceptable as it is`]), /so it is live now: no reading settles/, 'V1 A: naming the merged work');
    refused(dq(qA, ['--agrees', '--read', `the owner dropped Store; ${FUA} is acceptable as it is`]), /--agrees: .*so it is live now: no reading settles/, 'V1 A: --agrees');
    assert.match(fu(qA).suggestion, new RegExp(`it can't be agreement \\(${FUA} merged their earlier "Store", which the owner has since dropped, so it is live now`), 'V1 A: the finding says Store is live');
    assert.doesNotMatch(fu(qA).suggestion, /--no-change|--agrees/, 'V1 A: and offers no reading');
    // and naming the merged work again can't put Save back
    refused(dq(qA, ['--follow-up', FUA]), new RegExp(`${FUA} merged their earlier "Store", which the owner has since dropped, so it can't put their answer now back`), 'V1 A: the merged work again');
    // the honest exit: a follow-up made for their answer now, which puts Save back
    const FUR = 'console-13-a-restore';
    ready(F, FUR);
    sup(['detail', qA, '--follow-up', FUR]);
    assert.equal(outcome(qA).state, 'pending');
    sup(['merge', FUR]);
    assert.equal(outcome(qA).state, 'logged', 'V1 A: Save is back');
    assert.equal(outcome(qA).target, FUR);

    // V1 A, by a pick: the owner picks the recommendation itself after Store went out. What is live is
    // Store, so the bare pick no longer settles itself: it is read (naming the merged work) or followed up
    owner(['answer', qA2, '--choice', 'Store']);
    const FUA2 = 'console-16-a2-fu';
    ready(F, FUA2);
    sup(['detail', qA2, '--follow-up', FUA2]);
    sup(['merge', FUA2]);
    owner(['answer', qA2, '--choice', 'Save']);
    const oA2 = outcome(qA2);
    assert.equal(oA2.matched, false, 'V1 A by a pick: not the kit\'s to settle while Store is live');
    assert.equal(oA2.state, 'follow-up');
    assert.deepEqual(oA2.stale_merged, [{ name: FUA2, pick: 'Store' }]);

    // ---- V1, probe B: Store's follow-up still on its way. Nothing settles until it is stopped or re-scoped
    owner(['answer', qB, '--choice', 'Store']);
    const FUB = 'console-14-b-fu';
    F.ticket(FUB);
    const aB = sup(['detail', qB, '--follow-up', FUB]).trim();
    owner(['correct', aB, '--reason', 'Never mind, keep Save as it shipped']);
    assert.equal(outcome(qB).state, 'stale');
    assert.deepEqual(outcome(qB).stale, [{ name: FUB, pick: 'Store' }]);
    const fB = fu(qB);
    assert.match(fB.detail, new RegExp(`${FUB} still carries their earlier "Store", which they dropped since, and can still merge`));
    assert.match(fB.suggestion, new RegExp(`stop ${FUB} \\(ticket hold ${FUB} .*or re-scope it: tell its worker their answer now \\(send ${FUB} "…"\\), then name it again for their answer now \\(detail ${qB} --follow-up ${FUB}\\)`), fB.suggestion);
    refused(dq(qB, ['--no-change', 'the owner dropped Store: Save as shipped']), new RegExp(`--no-change: ${FUB} still carries their earlier "Store"`), 'V1 B: --no-change');
    refused(dq(qB, ['--agrees', '--read', 'the owner dropped Store']), new RegExp(`--agrees: ${FUB} still carries`), 'V1 B: --agrees');
    k.hold(FUB);
    const nB = sup(['detail', qB, '--no-change', 'the owner dropped Store: Save as shipped']).trim();
    assert.equal(outcome(qB).state, 'logged');
    assert.equal(outcome(qB).act, nB);
    // released, FUB could merge Store again: stale again, whatever was read
    sup(['ticket', 'release', FUB]);
    assert.equal(outcome(qB).state, 'stale', 'V1 B: released, it carries Store again');
    k.hold(FUB);

    // ---- V4: no other options. "Make it Done" is read as differing (FUV named); then back to the
    // recommendation. The reading names what was dropped, or the work that carried it
    owner(['answer', qV4, 'Make it Done']);
    const FUV = 'console-15-v4-fu';
    F.ticket(FUV);
    const aV = sup(['detail', qV4, '--follow-up', FUV]).trim();
    owner(['correct', aV, '--reason', 'never mind, Saved is fine']);
    assert.equal(outcome(qV4).state, 'stale', 'V4: FUV carries what they dropped');
    k.hold(FUV);
    refused(dq(qV4, ['--agrees', '--read', 'fine']), /must say why "Make it Done" no longer stands, naming it.*or naming console-15-v4-fu/, 'V4');
    sup(['detail', qV4, '--agrees', '--read', 'the owner dropped Make it Done']);
    assert.ok(look(qV4), 'V4: the second look');

    // ---- validate takes the new-answer lines, and refuses one on a question it can't be on
    const vOk = runIn(old, ['validate'], SUP);
    for (const q of [qU1, qU1b, qP2]) assert.doesNotMatch(`${vOk.out}\n${vOk.err}`, new RegExp(`${q}: a new answer`), `validate takes ${q}'s new answer`);
    const at = new Date();
    fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `owner-${at.toISOString().slice(0, 7)}.jsonl`), logLine({ op: 'set', type: 'question', id: qN, corrected: { reason: 'Store' }, channel: 'terminal', at: at.toISOString(), by: 'owner' }));
    const vBad = runIn(old, ['validate'], SUP);
    assert.match(`${vBad.out}\n${vBad.err}`, new RegExp(`${qN}: a new answer \\(corrected, .*\\) is only for an answered detail question, after its answer`), 'validate refuses a new answer on an open question');
  } finally { F.done(); }
});

