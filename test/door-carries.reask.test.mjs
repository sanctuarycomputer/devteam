// The owner's newest word on a one-way door is the one that counts (authority final, round 3, R1): a
// door asked again in other words, naming the answered one by id, is its re-ask; while it is open the
// older answer is not carried out, and once answered it is the one cited. A different door their answer
// led to is asked with --follows (works M3) and is no re-ask. See door-carries.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstId, RATE, SUP } from './lib/answer-words-fixture.mjs';
import { doorFixture, QUOTE, YN } from './lib/door-fixture.mjs';

test('a door asked again in other words is its re-ask; a door that follows an answer is not', () => {
  const { F, old, ticket, ask, no, bind, plan, hand, refused } = doorFixture('door-carries-reask');
  const REC = 'Yes: only my marked sensors count';
  const askQ = (t, question, ...more) => F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', t, '--question', question, '--choices', YN, '--recommendation', REC, ...RATE, ...more], SUP);
  const view = (id) => JSON.parse(F.ok(old, ['questions', '--id', id, '--json']))[0];
  try {
    // P1: a reworded re-ask naming the answered door by id, open: the older answer is not carried out
    const A = ticket('api-01-reask');
    const QA = ask(A);
    no(QA);
    bind(A, { plan: [QA, QUOTE], review: [QA, QUOTE] });
    refused(askQ(A, 'Can the alert router learn which sensors matter on its own, with your tweaks after?', '--context', `This follows up ${QA}.`), new RegExp(`this one-way door names ${QA} .*--new-because`), 'a reworded re-ask needs --new-because');
    const RA = askQ(A, 'Can the alert router learn which sensors matter on its own, with your tweaks after?', '--context', `This follows up ${QA}.`, '--new-because', 'the detector can now read the deploy config');
    assert.equal(RA.status, 0, RA.err);
    const qRA = firstId(RA.out);
    assert.equal(view(qRA).new_because, 'the detector can now read the deploy config', 'a door asked again by id keeps its --new-because, for the owner to read');
    refused(plan(A, QA, '--carries', QUOTE), new RegExp(`the same door was asked again after ${QA}`), 'P1: the re-ask is open');
    // P1b: the re-ask answered yes: the older answer is not carried; the newest one is followed as main does
    F.ok(old, ['answer', qRA, '--choice', REC]);
    refused(plan(A, QA, '--carries', QUOTE), new RegExp(`the same door was asked again after ${QA}`), 'P1b: the re-ask answered yes');
    bind(A, {});
    const aOk = plan(A, qRA);
    assert.equal(aOk.status, 0, `P1b: the newest answer cited: ${aOk.err}`);
    // the family is read both ways: the older answer, named by the newer one, is never "not in this plan" beside it
    bind(A, { notIn: [QA, 'superseded'] });
    refused(plan(A, qRA), new RegExp(`plan-1\\.md says ${QA} is not in this plan, but ${QA} is the same door as ${qRA}`), 'an older member, left out beside the newest');

    // P1c: the re-ask answered with another no, left out as "superseded" beside the older one carried
    const B = ticket('api-02-reask');
    const QB = ask(B);
    no(QB);
    const qRB = firstId(askQ(B, 'Would a detector that guesses the paging sensors be acceptable to you now?', '--context', `Asked again after ${QB}.`, '--new-because', 'the detector exists now').out);
    F.ok(old, ['answer', qRB, 'Keep marking them by hand for now.', '--choice', 'No']);
    bind(B, { plan: [QB, QUOTE], review: [QB, QUOTE], notIn: [qRB, 'superseded'] });
    refused(plan(B, QB, '--carries', QUOTE), new RegExp(`the same door was asked again after ${QB}`), 'P1c: the re-ask answered with another no');

    // an agreed door asked again and answered another way: the older yes is never cited
    const C = ticket('api-03-reask');
    const QC = ask(C);
    F.ok(old, ['answer', QC, '--choice', REC]);
    const qRC = firstId(askQ(C, 'Should the on-call engineer keep paging rights over every production sensor?', '--context', `Asked again after ${QC}.`, '--new-because', 'the on-call team changed').out);
    F.ok(old, ['answer', qRC, '--choice', 'No']);
    bind(C, { notIn: [qRC, 'superseded'] });
    refused(plan(C, QC), new RegExp(`the same door was asked again after ${QC}: ${qRC}, which the owner answered "No" .*Only the newest answer on a door counts: cite ${qRC}, never ${QC}`), 'an agreed answer asked again since');
    // F-3: the same on the bare agreed path: the older yes approves nothing; the newer answer's ways are named
    refused(F.run(old, ['act', '--class', 'approve-plan', '--refs', C, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP), new RegExp(`${C} lists one-way doors, and ${qRC} was answered`), 'F-3: the bare agreed path');

    // R1-T: a re-ask of a re-ask: the family is followed on, and the newest answer named
    const RT = ticket('api-06-reask');
    const QT = ask(RT);
    no(QT);
    const qT1 = firstId(askQ(RT, 'Would you rather pick the production sensors from a list we draft?', '--context', `Asked again after ${QT}.`, '--new-because', 'a draft list exists').out);
    F.ok(old, ['answer', qT1, '--choice', 'No']);
    const qT2 = firstId(askQ(RT, 'Could the drafted sensor list go live once you skim it?', '--context', `Asked again after ${qT1}.`, '--new-because', 'the list is short now').out);
    F.ok(old, ['answer', qT2, '--choice', REC]);
    bind(RT, { plan: [QT, QUOTE], review: [QT, QUOTE] });
    refused(plan(RT, QT, '--carries', QUOTE), new RegExp(`the same door was asked again after ${QT}: ${qT2}, which the owner answered`), 'R1-T: the re-ask of the re-ask is the newest');
    assert.doesNotMatch(plan(RT, QT, '--carries', QUOTE).err, /\(a\) carry/, 'works M1: no carry of the older answer offered');
    refused(plan(RT, qT1), new RegExp(`after ${qT1}: ${qT2}`), 'R1-T: the middle one neither');
    bind(RT, {});
    const rtOk = plan(RT, qT2);
    assert.equal(rtOk.status, 0, `R1-T: the newest cited: ${rtOk.err}`);

    // a "not in this plan" line for the cited door's re-ask (one withdrawn since) is refused by name
    const D = ticket('api-04-reask');
    const QD = ask(D);
    no(QD);
    const qRD = firstId(askQ(D, 'Could the sensor detector run in shadow mode before it pages anyone?', '--context', `Asked again after ${QD}.`, '--new-because', 'shadow mode exists now').out);
    F.ok(old, ['withdraw', qRD, '--reason', 'asked in error, the test withdraws it'], SUP);
    bind(D, { plan: [QD, QUOTE], review: [QD, QUOTE], notIn: [qRD, 'superseded'] });
    refused(plan(D, QD, '--carries', QUOTE), new RegExp(`plan-1\\.md says ${qRD} is not in this plan, but ${qRD} is the same door as ${QD}`), 'a re-ask of the cited door is never left out');

    // works M3: a different door their answer led to: --follows, its context saying what is new
    const E = ticket('api-05-reask', 'chores', ['which sensors watch production', 'the detector\'s pager rota']);
    const QE = ask(E);
    no(QE);
    const FQ = 'Does the sensor detector page the on-call engineer directly, skipping the rota?';
    refused(askQ(E, FQ, '--context', `After ${QE} the detector pages someone.`), new RegExp(`this one-way door names ${QE} .*ask it with --follows ${QE}`), 'M3: a new door naming the answer is shown --follows');
    refused(askQ(E, FQ, '--follows', QE), new RegExp(`--follows ${QE}: say in --context what this door decides that ${QE} didn't`), '--follows needs the context');
    refused(askQ(E, FQ, '--follows', QE, '--context', 'x', '--new-because', 'y'), /one or the other/, '--follows is not --new-because');
    refused(askQ(E, FQ, '--follows', A, '--context', 'x'), /--follows names a one-way door the owner answered/, '--follows names an answered door');
    refused(askQ(E, view(QE).question, '--follows', QE, '--context', 'x'), new RegExp(`--follows ${QE}: this shares most of its words with ${QE}, so it asks that door again`), 'nearly the same question is asked again, never followed');
    // works M3 (round 4): half the words shared, or a context saying it asks again or that the condition is met
    refused(askQ(E, `${view(QE).question.replace(/\?$/, '')}, for the staging fleet as well as production pages?`, '--follows', QE, '--context', 'x'), /shares most of its words/, 'M3: half the words');
    for (const ctx of [`Asking ${QE} again for the detector.`, `Now that the detector exists (${QE}), who does it page?`, `A re-ask of ${QE}.`]) refused(askQ(E, FQ, '--follows', QE, '--context', ctx), /says it asks again, or that what \S+ waited on is now so/, `M3: "${ctx}"`);
    // (its context names no id: it is tied to QE by --follows alone)
    const fe = askQ(E, FQ, '--follows', QE, '--context', 'After your answer the detector pages someone: this decides who.');
    assert.equal(fe.status, 0, fe.err);
    const qFE = firstId(fe.out);
    assert.equal(view(qFE).follows, QE, 'recorded');
    assert.equal(view(qFE).new_because, null, 'not counted as asked again');
    assert.equal(view(QE).follows, undefined, 'a question asked without --follows shows none');
    // works M6: any other question naming an answered door is warned, and still asked
    const od = F.run(old, ['ask', '--kind', 'owner-decision', '--ticket', E, '--question', 'Which dashboard shows the detected sensors first?', '--context', `After ${QE}.`, '--choices', JSON.stringify([{ label: 'The alerts page' }, { label: 'The sensors page' }]), '--recommendation', 'The alerts page', ...RATE], SUP);
    assert.equal(od.status, 0, od.err);
    assert.match(od.err, new RegExp(`this question names ${QE} .*a one-way door the owner answered other than your recommendation`), 'M6: warned');
    // F-1: a --follows door is of the same family: open, it holds the carry; answered, it is the one cited
    bind(E, { plan: [QE, QUOTE], review: [QE, QUOTE] });
    refused(plan(E, QE, '--carries', QUOTE), new RegExp(`the same door was asked again after ${QE}: ${qFE} is still open`), 'F-1: the --follows door, open');
    F.ok(old, ['answer', qFE, '--choice', REC]);
    refused(plan(E, QE, '--carries', QUOTE), new RegExp(`the same door was asked again after ${QE}: ${qFE}`), 'F-1: the --follows door, answered, is the newest');
    bind(E, {});
    const eOk = plan(E, qFE);
    assert.equal(eOk.status, 0, `F-1: the newest cited: ${eOk.err}`);

    // R1: a carry waits on any other door of the ticket asked after it and still open, and once that is
    // answered (agreed too), accounts for it in its review
    const L = ticket('api-07-reask', 'chores', ['which sensors watch production', 'the alert digest']);
    const QL = ask(L);
    no(QL);
    const QL2 = ask(L);
    bind(L, { plan: [QL, QUOTE], review: [QL, QUOTE] });
    refused(plan(L, QL, '--carries', QUOTE), new RegExp(`${QL2}, a one-way door of ${L} asked after ${QL}, is still open`), 'R1: a later door of the ticket open');
    F.ok(old, ['answer', QL2, '--choice', REC]);
    refused(plan(L, QL, '--carries', QUOTE), new RegExp(`${L} carries out ${QL}, so plan-1\\.md accounts for ${QL2}, which the owner answered after it .*"- One-way door ${QL2}: agreed"`), 'R1: a later agreed door, passed over');
    bind(L, { plan: [QL, QUOTE], review: [QL, QUOTE], reviewLines: [`- One-way door ${QL2}: agreed`] });
    const lOk = plan(L, QL, '--carries', QUOTE);
    assert.equal(lOk.status, 0, `R1: the later agreed door accounted for: ${lOk.err}`);

    // log-check: an act leaving out the re-ask of the door it carries out (a hand-edited act)
    const at = new Date(Date.now() + 5000).toISOString();
    const AX = `a-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    hand('supervisor', { id: AX, type: 'act', class: 'approve-plan', what: 'plan ok', rung: 3, refs: [B], reversible: true, approved_by: QB, not_in_plan: [{ id: qRB, why: 'superseded' }] }, -5000);
    const lc = F.run(old, ['log-check']);
    assert.match(`${lc.out}\n${lc.err}`, new RegExp(`${AX}: not_in_plan names ${qRB}, which is the same door as ${QB}, the door the act cites`), 'log-check: the re-ask left out');
    assert.doesNotMatch(`${lc.out}\n${lc.err}`, new RegExp(`${firstId(eOk.out)}:|${firstId(aOk.out)}:`), 'the acts act wrote pass log-check');
  } finally { F.done(); }
});
