// next-moves (kit-288): the trigger case: a goal all merged asked whether it is met, on the owner's word
// and on a repo's measure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goalMove, project } from './lib/kit-1202-next-moves-goal-rows.mjs';

test('next-moves A6: the trigger case: an owner-read goal all merged is asked whether it is met, and a No is re-planned', async (t) => {
  const P = project('a6');
  const G = P.ready('Owner reads it');
  P.feature('ownerread', G);
  P.ticket('ch-61-one', 'ownerread');
  const merged = P.merge('ch-61-one');
  let Q;
  await t.test('all merged, no goal-met question: the supervisor asks (G13), since the last merge', () => {
    const m = goalMove(P, G);
    assert.equal(m.move, 'ask-goal-met');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.words, 'Ask you whether it is met');
    assert.equal(m.since, merged);
    assert.equal(m.command, `ask --class goal-met --goal ${G} --recommendation yes`);
    assert.deepEqual(m.covered_by, [{ kind: 'goal-work-merged', subject: G }]);
  });
  await t.test('a goal-met question withdrawn since the merge asked nothing: asked again (G13)', () => {
    const W = P.ask(['--class', 'goal-met', '--goal', G, '--recommendation', 'yes']);
    P.sup(['withdraw', W, '--reason', 'asked too soon']);
    assert.equal(goalMove(P, G).move, 'ask-goal-met');
  });
  await t.test('once asked: the owner (G4)', () => {
    Q = P.ask(['--class', 'goal-met', '--goal', G, '--recommendation', 'yes']);
    const m = goalMove(P, G);
    assert.equal(m.move, 'answer-goal-met');
    assert.equal(m.holder, 'owner');
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
    assert.equal(m.since, P.question(Q).asked_at);
    assert.deepEqual(m.covered_by, [{ kind: 'owner-question-waiting', subject: Q }]);
  });
  await t.test('after a No with the work all merged: the supervisor re-plans (G18), never G20', () => {
    P.owner(['answer', Q, 'No — not on phones yet']);
    const m = goalMove(P, G);
    assert.equal(m.move, 're-plan-after-no');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.words, "Re-plan: you said it isn't met yet (not on phones yet)");
    assert.equal(m.since, P.question(Q).answered_at);
  });
  await t.test('another open question tagged with the goal, a priority-only goal-change, leaves the re-plan in place', () => {
    const C = P.ask(['--class', 'goal-change', '--goal', G, '--change', '{"priority": 9}', '--question', 'Lower its priority?', '--recommendation', 'Yes']);
    assert.equal(goalMove(P, G).move, 're-plan-after-no');
    P.sup(['withdraw', C, '--reason', 'not needed']);
  });
  await t.test('once a ticket is added for the re-plan: the lead ticket\'s move (G16)', () => {
    P.ticket('ch-62-replan', 'ownerread');
    P.sup(['ticket', 'set', 'ch-62-replan', '--json', JSON.stringify({ notes: `The fix for ${Q}` })]);
    const m = goalMove(P, G);
    assert.equal(m.via, 'ticket:ch-62-replan');
  });
  await t.test('once that merges: asked again (G13), since the new merge', () => {
    const again = P.merge('ch-62-replan');
    const m = goalMove(P, G);
    assert.equal(m.move, 'ask-goal-met');
    assert.equal(m.since, again);
  });
  await t.test('a No answered while tickets are in flight: the lead ticket\'s move (G16), not the re-plan', () => {
    const H = P.ready('Mid build');
    P.feature('midbuild', H);
    P.ticket('ch-63-done', 'midbuild');
    P.merge('ch-63-done');
    P.ticket('ch-64-open', 'midbuild');
    const N = P.ask(['--class', 'goal-met', '--goal', H, '--recommendation', 'yes']);
    P.owner(['answer', N, 'No — wait for the rest']);
    const m = goalMove(P, H);
    assert.equal(m.via, 'ticket:ch-64-open');
  });
  await t.test('the last ticket merging while the goal-met question is open, then a No: the re-plan (G18), not asked again', () => {
    const J = P.ready('Merged while asked');
    P.feature('mergedasked', J);
    P.ticket('ch-65-last', 'mergedasked');
    const N = P.ask(['--class', 'goal-met', '--goal', J, '--recommendation', 'yes']);
    P.merge('ch-65-last');
    assert.equal(goalMove(P, J).move, 'answer-goal-met', 'open: the owner (G4)');
    P.owner(['answer', N, 'No — needs more']);
    const m = goalMove(P, J);
    assert.notEqual(m.move, 'ask-goal-met', 'the owner judged the merged work: not asked again');
    assert.equal(m.move, 're-plan-after-no');
    assert.equal(m.since, P.question(N).answered_at);
  });
  await t.test('a goal with no tickets at all is not asked (not G13)', () => {
    const E = P.ready('No tickets');
    P.feature('notickets', E);
    const m = goalMove(P, E);
    assert.notEqual(m.move, 'ask-goal-met');
    assert.equal(m.move, 'plan-tickets');
  });
});

test('next-moves A6: the trigger case on a repo goal: a No that stands, a measure change asked, and readings first', async (t) => {
  const P = project('a6-repo');
  P.onMain('gaps.txt', '0\n');
  const G = P.ready('Repo reads it', { source: 'repo' });
  P.feature('reporeads', G);
  P.ticket('ch-65-one', 'reporeads');
  P.merge('ch-65-one');
  P.sup(['goal', 'reading', G, '--run']);
  const Q = P.ask(['--class', 'goal-met', '--goal', G, '--recommendation', 'yes']);
  P.owner(['answer', Q, 'No — the docs still lag']);
  await t.test('at target, with its No and no work since: the re-plan (G18)', () => {
    assert.equal(goalMove(P, G).move, 're-plan-after-no');
  });
  await t.test('its re-plan merged and no reading since: take a reading (G17), not G18b', () => {
    P.ticket('ch-66-replan', 'reporeads');
    const merged = P.merge('ch-66-replan');
    const m = goalMove(P, G);
    assert.equal(m.move, 'take-reading');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.since, merged);
    assert.equal(m.command, `goal reading ${G} --run`);
  });
  await t.test('work merged since its No and a new reading at the same value: re-plan or change the measure (G18b), never G20', () => {
    P.sup(['goal', 'reading', G, '--run']);
    const m = goalMove(P, G);
    assert.notEqual(m.move, 'ask-goal-met', 'a reading taken after its No, at the same value and basis: not asked again (not G12)');
    assert.equal(m.move, 're-plan-or-change-measure');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.words, "Work merged since your No and the measure hasn't moved: re-plan, or propose a change to the measure");
  });
  let C;
  await t.test('once a goal-change to its measure is asked: the owner (G17b)', () => {
    C = P.ask(['--class', 'goal-change', '--goal', G, '--change', JSON.stringify({ measure: { ...JSON.parse(P.sup(['goal', 'show', G, '--json'])).measure, description: 'gaps in the docs too' } }), '--question', 'Count the docs gaps too?', '--recommendation', 'Yes']);
    const m = goalMove(P, G);
    assert.equal(m.move, 'answer-question');
    assert.equal(m.holder, 'owner');
    assert.deepEqual(m.ref, { kind: 'q', id: C });
  });
  await t.test('re-plan tickets merging while that question is open: take a reading (G17) first, then G17b', () => {
    P.ticket('ch-67-more', 'reporeads');
    P.merge('ch-67-more');
    assert.equal(goalMove(P, G).move, 'take-reading');
    P.sup(['goal', 'reading', G, '--run']);
    const m = goalMove(P, G);
    assert.equal(m.move, 'answer-question');
    assert.deepEqual(m.ref, { kind: 'q', id: C });
  });
});
