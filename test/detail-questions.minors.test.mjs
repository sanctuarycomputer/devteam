// Detail questions after PR #961 (its finals' minors): detail offers --no-change only where it is taken, each
// refusal names a way out that exists, a done-elsewhere close of named work and a revert on main leave the
// answer owed through a follow-up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { multiFixture } from './lib/kit.mjs';
import { kit, ready } from './lib/detail-round11.mjs';
import { seenIn } from './lib/detail-seen.mjs';

test('detail questions: --no-change offered only where taken, true refusals, done-elsewhere and revert exits', () => {
  const F = seenIn(multiFixture('detail-minors', { home: true }));
  try {
    const k = kit(F);
    const { owner, sup, dq, refused } = k;
    const OTHER = 'console-80-other';
    ready(F, OTHER);
    sup(['merge', OTHER]);
    const sha = F.g(['rev-parse', 'origin/trunk'], F.console);

    // the own ticket merged with Save, then the owner picks Store: --no-change is refused over the dropped pick,
    // so detail doesn't offer it
    const A = 'console-81-own';
    ready(F, A);
    const qA = k.saveStore(A);
    sup(['merge', A]);
    owner(['answer', qA, '--choice', 'Store']);
    refused(dq(qA, ['--no-change', '--reason', 'fine as it is']), /shipped "Save", and the owner's pick is "Store"/, 'nothing changed over the dropped pick');
    assert.doesNotMatch(dq(qA).out, /--no-change/, 'not offered where refused');
    // control: words beside no pick ("thanks!") after the merge: offered, and taken
    const qT = k.saveStore(A);
    owner(['answer', qT, 'thanks!']);
    assert.match(dq(qT).out, /--no-change --reason/, 'offered where taken');
    sup(['detail', qT, '--no-change', '--reason', 'a thank-you']);

    // each unsettled ticket names its own way out: the own ticket on its way merges; superseded with no record of
    // the supervisor's, there is nothing to correct
    const B = 'console-82-own';
    F.ticket(B);
    const qB = k.saveStore(B);
    owner(['answer', qB, 'thanks!']);
    const onWay = dq(qB, ['--no-change', '--reason', 'a thank-you']);
    refused(onWay, new RegExp(`what ships isn't settled: ${B} is on its way \\(once it merges, run detail ${qB} again\\)`), 'on its way');
    assert.doesNotMatch(onWay.err, /correct/, 'no record to correct');
    sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: OTHER })]);
    const gone = dq(qB, ['--no-change', '--reason', 'a thank-you']);
    refused(gone, new RegExp(`${B} was superseded, and a ticket set could bring it back\\. Nothing waits on it\\. Or name the ticket that applies their answer now \\(--follow-up <ticket-id>\\)`), 'superseded, no record');
    assert.doesNotMatch(gone.err, /correct|once it merges/, 'no exit that does not exist');
    // superseded with the supervisor's live record: correcting that record is named
    const C = 'console-83-own';
    F.ticket(C);
    const qC = k.saveStore(C);
    owner(['answer', qC, '--choice', 'Store']);
    const aC = sup(['detail', qC, '--applied-in', C]).trim();
    sup(['ticket', 'set', C, '--json', JSON.stringify({ superseded_by: OTHER })]);
    refused(dq(qC, ['--no-change', '--reason', 'fine']), new RegExp(`${C} was superseded, and a ticket set could bring it back with ${aC} saying it carries "Store" \\(correct ${aC} --retro`), 'superseded with a record');

    // done elsewhere on named work: refused, naming the follow-up that comes after; once the record is corrected
    // the close is taken, the answer is owed, --no-change isn't offered and "record it again" isn't said of
    // merged work; a follow-up is taken
    const D = 'console-84-own';
    ready(F, D);
    const qD = k.saveStore(D);
    owner(['answer', qD, '--choice', 'Store']);
    const aD = sup(['detail', qD, '--applied-in', D]).trim();
    refused(k.at(0, ['ticket', 'done-elsewhere', D, '--commit', sha, '--reason', 'done in other work'], { DEVTEAM_ROLE: 'supervisor' }), new RegExp(`correct the record first: correct ${aD} --retro --reason "…", and then ${qD}'s answer is owed until a follow-up ticket carries it \\(detail ${qD} --follow-up <ticket-id>\\)$`), 'done elsewhere on named work');
    sup(['correct', aD, '--retro', '--reason', 'built elsewhere']);
    sup(['ticket', 'done-elsewhere', D, '--commit', sha, '--reason', 'done in other work']);
    const dD = dq(qD).out;
    assert.match(dD, new RegExp(`${D} carries nothing \\(${aD} was corrected\\): merged`), dD);
    assert.doesNotMatch(dD, /record it again|--no-change/, dD);
    const FD = 'console-85-fu';
    F.ticket(FD);
    sup(['send', FD, 'the owner picked Store']);
    sup(['detail', qD, '--follow-up', FD]);
    assert.equal(k.outcome(qD).state, 'pending');

    // final F1: words with no pick: the done-elsewhere refusal names --no-change too, and it is taken after the close
    const W = 'console-88-own';
    ready(F, W);
    const qW = k.saveStore(W);
    owner(['answer', qW, 'thanks, looks good']);
    const aW = sup(['detail', qW, '--applied-in', W, '--pick', 'Save']).trim();
    refused(k.at(0, ['ticket', 'done-elsewhere', W, '--commit', sha, '--reason', 'done in other work'], { DEVTEAM_ROLE: 'supervisor' }), new RegExp(`correct ${aW} --retro --reason "…", and then ${qW}'s answer is owed until a follow-up ticket carries it \\(detail ${qW} --follow-up <ticket-id>\\), or, since the owner never picked an option, detail ${qW} --no-change --reason "…" \\(refused while another ticket named for it is on its way\\)$`), 'words: --no-change named');
    sup(['correct', aW, '--retro', '--reason', 'built elsewhere']);
    sup(['ticket', 'done-elsewhere', W, '--commit', sha, '--reason', 'done in other work']);
    assert.match(dq(qW).out, /--no-change --reason/, 'offered: it is taken');
    sup(['detail', qW, '--no-change', '--reason', 'a thank-you']);
    assert.equal(k.outcome(qW).state, 'logged');

    // round 3, F1: another record still carries the answer after the close: merged (nothing owed), or on its way
    const L = 'console-94-own';
    ready(F, L);
    const qL = k.saveStore(L);
    owner(['answer', qL, '--choice', 'Store']);
    const aL = sup(['detail', qL, '--applied-in', L]).trim();
    const L2 = 'console-95-fu';
    ready(F, L2);
    sup(['send', L2, 'the owner picked Store']);
    sup(['detail', qL, '--follow-up', L2]);
    sup(['merge', L2]);
    assert.equal(k.outcome(qL).state, 'logged');
    const deL = k.at(0, ['ticket', 'done-elsewhere', L, '--commit', sha, '--reason', 'done in other work'], { DEVTEAM_ROLE: 'supervisor' });
    refused(deL, new RegExp(`correct ${aL} --retro --reason "…", and then ${L2} already carries ${qL}'s answer, so nothing more is owed for it$`), 'merged elsewhere: nothing owed');
    assert.doesNotMatch(deL.err, /--follow-up|--no-change/, deL.err);
    sup(['correct', aL, '--retro', '--reason', 'built elsewhere']);
    sup(['ticket', 'done-elsewhere', L, '--commit', sha, '--reason', 'done in other work']);
    assert.equal(k.outcome(qL).state, 'logged', 'what the refusal said holds after the close');
    const P = 'console-96-own';
    ready(F, P);
    const qP2 = k.saveStore(P);
    owner(['answer', qP2, '--choice', 'Store']);
    const aP2 = sup(['detail', qP2, '--applied-in', P]).trim();
    const P2 = 'console-97-fu';
    F.ticket(P2);
    sup(['send', P2, 'the owner picked Store']);
    sup(['detail', qP2, '--follow-up', P2]);
    const deP = k.at(0, ['ticket', 'done-elsewhere', P, '--commit', sha, '--reason', 'done in other work'], { DEVTEAM_ROLE: 'supervisor' });
    refused(deP, new RegExp(`correct ${aP2} --retro --reason "…", and then ${P2}, on its way, carries ${qP2}'s answer, so nothing more is owed for it once that merges$`), 'on its way elsewhere');
    sup(['correct', aP2, '--retro', '--reason', 'built elsewhere']);
    sup(['ticket', 'done-elsewhere', P, '--commit', sha, '--reason', 'done in other work']);
    assert.equal(k.outcome(qP2).state, 'pending', 'what the refusal said holds after the close');

    // final F2 (the reviewer's case): pick, follow-up, its record corrected, then applied in the own ticket and
    // merged: nothing is owed, so "record it again" isn't said of the corrected follow-up; while the answer was
    // owed, it was
    const R = 'console-89-own';
    ready(F, R);
    const qR = k.saveStore(R);
    owner(['answer', qR, '--choice', 'Store']);
    const FR = 'console-90-fu';
    F.ticket(FR);
    sup(['send', FR, 'the owner picked Store']);
    const aR = sup(['detail', qR, '--follow-up', FR]).trim();
    sup(['correct', aR, '--retro', '--reason', 'the wrong ticket']);
    assert.match(dq(qR).out, new RegExp(`${FR} carries nothing \\(${aR} was corrected; record it again\\): on its way`), 'owed: a record is taken');
    sup(['detail', qR, '--applied-in', R]);
    sup(['merge', R]);
    assert.equal(k.outcome(qR).state, 'logged');
    const dR = dq(qR).out;
    assert.match(dR, new RegExp(`${FR} carries nothing \\(${aR} was corrected\\): on its way`), dR);
    assert.doesNotMatch(dR, /record it again/, dR);
    // a corrected follow-up on a parked goal: no record is taken, so none is suggested; the own ticket on a parked
    // goal "may not merge while the goal stays parked"
    const PF = 'console-91-parked-fu';
    const G = k.parkable('Later', 'later', PF);
    const PO = 'console-92-parked-own';
    sup(['ticket', 'add', PO, '--json', JSON.stringify({ title: PO, feature: 'later', component: 'console', kind: 'build', size: 'S', risk: 'normal', serves: ['LATER-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
    const T = 'console-93-own';
    F.ticket(T);
    const qP = k.saveStore(T);
    owner(['answer', qP, '--choice', 'Store']);
    sup(['send', PF, 'the owner picked Store']);
    const aP = sup(['detail', qP, '--follow-up', PF]).trim();
    sup(['correct', aP, '--retro', '--reason', 'the wrong ticket']);
    const qO = k.saveStore(PO);
    owner(['answer', qO, 'thanks!']);
    owner(['goal', 'hold', G, 'park', '--owner']);
    const dP = dq(qP).out;
    assert.match(dP, new RegExp(`${PF} carries nothing \\(${aP} was corrected\\): on its way \\(its goal is parked\\)`), dP);
    refused(dq(qO, ['--no-change', '--reason', 'a thank-you']), new RegExp(`${PO} is on its way, but its goal is parked, so it may not merge while the goal stays parked`), 'parked own ticket');

    // a revert on main isn't seen: the answer stays settled; correcting the reverted work's record makes it owed,
    // and a follow-up is taken (supervisor.md §6)
    const E = 'console-86-own';
    ready(F, E);
    const qE = k.saveStore(E);
    owner(['answer', qE, '--choice', 'Store']);
    const aE = sup(['detail', qE, '--applied-in', E]).trim();
    sup(['merge', E]);
    F.g(['pull', '-q', 'origin', 'trunk'], F.console);
    F.g(['revert', '--no-edit', '-m', '1', 'HEAD'], F.console);
    F.g(['push', '-q', 'origin', 'HEAD:trunk'], F.console);
    assert.equal(k.outcome(qE).state, 'logged', 'a revert is not seen');
    sup(['correct', aE, '--retro', '--reason', 'reverted on main']);
    assert.equal(k.outcome(qE).state, 'follow-up');
    const FE = 'console-87-fu';
    F.ticket(FE);
    sup(['send', FE, 'the owner picked Store']);
    sup(['detail', qE, '--follow-up', FE]);
  } finally { F.done(); }
});
