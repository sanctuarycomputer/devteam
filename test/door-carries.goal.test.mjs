// An owner's answer to a goal's one-way door, carried out (act --carries) by each ticket of that goal, on
// its own plan and review, and by no other goal's ticket (constitution.md §4). See door-carries.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstId, SUP } from './lib/answer-words-fixture.mjs';
import { doorFixture, QUOTE, WORDS, YN } from './lib/door-fixture.mjs';

test('a goal\'s door answer carries out every ticket of that goal, each on its own plan and review, and no other goal\'s', () => {
  const { F, old, ticket, bind, touch, plan, hand, refused } = doorFixture('door-carries-goal');
  try {
    // a goal-level door's answer carries out for every ticket whose plan review covers it
    const GOAL = 'g-20261201-120000000-owner';
    F.ok(old, ['feature', 'add', 'gdoor', '--json', JSON.stringify({ title: 'Doors', goals: [GOAL], stories: [{ id: 'GDOOR-S1', text: 'it works', release: 'v1.0.0' }] })], SUP);
    const GQ = hand('supervisor', { type: 'question', kind: 'one-way-door', goal: GOAL, question: 'Must every production sensor be hand-marked by the owner before it pages?', recommendation: 'Yes: only my marked sensors count', choices: JSON.parse(YN) }, 60000);
    hand('owner', { type: 'question', op: 'set', id: GQ, answer: `No — ${WORDS}`, choice: 'No' }, 30000);
    for (const id of ['gdoor-01-a', 'gdoor-02-b']) {
      ticket(id, 'gdoor');
      bind(id, { plan: [GQ, QUOTE], review: [GQ, QUOTE], goal: GQ });
      const ok = plan(id, GQ, '--carries', QUOTE);
      assert.equal(ok.status, 0, `${id} carries out the goal-level answer: ${ok.err}`);
    }
    // a review that says the plan carries the answer out, and that the door is not in it, says neither
    bind('gdoor-01-a', { plan: [GQ, QUOTE], review: [GQ, QUOTE], goal: GQ, notIn: [GQ, 'the plan marks no sensor'] });
    refused(plan('gdoor-01-a', GQ, '--carries', QUOTE), /plan-1\.md says \S+ is not in this plan, but/, 'the cited door is in the plan');
    // the next ticket of the goal rests on its own plan and review, never on the one before it
    const ND = `${GQ} (the goal's door): the supervisor marks the sensors`;
    const N = ticket('gdoor-04-d', 'gdoor', [ND]);
    const next = () => plan(N, GQ, '--carries', QUOTE);
    const bare = () => F.run(old, ['act', '--class', 'approve-plan', '--refs', N, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP);
    const GOALWAY = new RegExp(`--refs ${N} --approved ${GQ} --carries .* and the review says "- Goal-level door: ${GQ} covers this plan" too \\(so for each ticket of ${GOAL}: never ask again for the next one\\)`);
    refused(plan(N, GQ), GOALWAY, 'the next ticket, without --carries, is shown the way, not a new question');
    refused(bare(), GOALWAY, 'nor without --approved, when its record names the goal\'s door');
    refused(next(), new RegExp(`plan does not say it carries out ${GQ}`), 'the plan before it lends it nothing');
    bind(N, { plan: [GQ, QUOTE], goal: GQ });
    refused(next(), /does not say the plan carries out/, 'nor the review before it');
    bind(N, { plan: [GQ, QUOTE], review: [GQ, QUOTE] });
    refused(next(), new RegExp(`must say "- Goal-level door: ${GQ} covers this plan"`), 'its review says the goal\'s answer covers it');
    bind(N, { plan: [GQ, QUOTE], review: [GQ, QUOTE], goal: GQ });
    const nOk = next();
    assert.equal(nOk.status, 0, `the next ticket carries out the same answer: ${nOk.err}`);
    // another goal's ticket, and an answer given for one ticket of the same goal, are never widened to
    F.ok(old, ['feature', 'add', 'odoor', '--json', JSON.stringify({ title: 'Other doors', goals: ['g-20261201-130000000-owner'], stories: [{ id: 'ODOOR-S1', text: 'it works', release: 'v1.0.0' }] })], SUP);
    const O = ticket('odoor-01-a', 'odoor');
    bind(O, { plan: [GQ, QUOTE], review: [GQ, QUOTE], goal: GQ });
    refused(plan(O, GQ, '--carries', QUOTE), /an answer for another goal never covers this plan/, 'a ticket of another goal');
    const TQ = hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: N, question: 'Does the pager rota move into the sensor settings file?', recommendation: 'Yes: only my marked sensors count', choices: JSON.parse(YN) }, 45000);
    hand('owner', { type: 'question', op: 'set', id: TQ, answer: `No — ${WORDS}`, choice: 'No' }, 15000);
    const N2 = ticket('gdoor-05-e', 'gdoor');
    bind(N2, { plan: [TQ, QUOTE], review: [TQ, QUOTE], goal: TQ });
    refused(plan(N2, TQ, '--carries', QUOTE), new RegExp(`${TQ} was asked for ${N}, not ${N2}`), 'one ticket\'s answer, for another of the same goal');
    // a goal's door the ticket's record named, then dropped: the same checked line as its own door's
    const DG = ticket('gdoor-06-f', 'gdoor', [ND]);
    const planDG = () => F.run(old, ['act', '--class', 'approve-plan', '--refs', DG, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP);
    F.ok(old, ['ticket', 'set', DG, '--json', JSON.stringify({ one_way_doors: [] })], SUP);
    bind(DG, { tldr: 'only the owner-marked sensors count, as recommended' });
    refused(planDG(), new RegExp(`${DG} no longer lists ${GQ}'s one-way door`), 'the goal\'s door dropped without a word');
    bind(DG, { tldr: 'sensor names only', notIn: [GQ, 'the plan marks no sensor'] });
    const dgOk = planDG();
    assert.equal(dgOk.status, 0, `the line the refusal asks for is taken: ${dgOk.err}`);
    assert.deepEqual(JSON.parse(F.ok(old, ['log', '--id', firstId(dgOk.out), '--json']))[0].not_in_plan, [{ id: GQ, why: 'the plan marks no sensor' }], 'and recorded');
    // a ticket whose record never named it needs no line
    const NV = ticket('gdoor-07-g', 'gdoor', []);
    bind(NV, { tldr: 'rename a page' });
    const nvOk = F.run(old, ['act', '--class', 'approve-plan', '--refs', NV, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP);
    assert.equal(nvOk.status, 0, `the goal's other tickets are left alone: ${nvOk.err}`);
    // the goal-level line, too, is in a review of the plan committed now (a door answered as recommended)
    const GQ2 = hand('supervisor', { type: 'question', kind: 'one-way-door', goal: GOAL, question: 'Do paging rules move from the old alert router to the new one in one go?', recommendation: 'Yes: move them in one go', choices: [{ label: 'Yes: move them in one go' }, { label: 'No' }] }, 50000);
    hand('owner', { type: 'question', op: 'set', id: GQ2, answer: 'Yes: move them in one go', choice: 'Yes: move them in one go' }, 20000);
    ticket('gdoor-03-c', 'gdoor');
    bind('gdoor-03-c', { goal: GQ2 });
    touch('gdoor-03-c');
    refused(plan('gdoor-03-c', GQ2), new RegExp(`${GQ2} is a goal-level answer, and plan-1\\.md says it covers the plan, but the plan changed since plan-1\\.md reviewed it`), 'a goal-level line on an earlier plan');
    bind('gdoor-03-c', { goal: GQ2 });
    const gOk = plan('gdoor-03-c', GQ2);
    assert.equal(gOk.status, 0, `the goal-level line, reviewed as the plan is now: ${gOk.err}`);
    // a ticket that still lists another door: that door's answer is the gate, the line for the dropped one is taken, not owed
    for (const [id, notIn] of [['gdoor-08-h', undefined], ['gdoor-09-i', [GQ, 'the plan marks no sensor']]]) {
      ticket(id, 'gdoor', [ND, `${GQ2}: the paging rules move`]);
      F.ok(old, ['ticket', 'set', id, '--json', JSON.stringify({ one_way_doors: [`${GQ2}: the paging rules move`] })], SUP);
      bind(id, { goal: GQ2, notIn });
      const r = plan(id, GQ2);
      assert.equal(r.status, 0, `${id}, ${notIn ? 'with' : 'without'} the line: ${r.err}`);
    }
    // the way shown keeps a ticket's other doors
    ticket('gdoor-10-j', 'gdoor', [ND, `${GQ2}: the paging rules move`]);
    refused(plan('gdoor-10-j', GQ), /"one_way_doors": \[<its other doors, as they are>\]/, 'its other doors are kept');
    const lc = F.run(old, ['log-check']);
    assert.doesNotMatch(`${lc.out}\n${lc.err}`, /carries|not_in_plan/, 'every act here passes log-check');
  } finally { F.done(); }
});
