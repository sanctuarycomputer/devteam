// An owner's answer to a goal's one-way door, carried out (act --carries) by each ticket of that goal, on
// its own plan and review, and by no other goal's ticket (constitution.md §4). See door-carries.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstId, RATE, SUP } from './lib/answer-words-fixture.mjs';
import { doorFixture, OWN, QUOTE, WORDS, YN } from './lib/door-fixture.mjs';

test('a goal\'s door answer carries out every ticket of that goal that lists it, each on its own plan and review, and no other door or goal', () => {
  const { F, old, ticket, bind, touch, plan, hand, refused } = doorFixture('door-carries-goal');
  try {
    const GOAL = 'g-20261201-120000000-owner';
    F.ok(old, ['feature', 'add', 'gdoor', '--json', JSON.stringify({ title: 'Doors', goals: [GOAL], stories: [{ id: 'GDOOR-S1', text: 'it works', release: 'v1.0.0' }] })], SUP);
    const GQ = hand('supervisor', { type: 'question', kind: 'one-way-door', goal: GOAL, question: 'Must every production sensor be hand-marked by the owner before it pages?', recommendation: 'Yes: only my marked sensors count', choices: JSON.parse(YN) }, 60000);
    hand('owner', { type: 'question', op: 'set', id: GQ, answer: `${OWN} — ${WORDS}`, choice: OWN }, 30000);
    const ND = `${GQ} (the goal's door): the supervisor marks the sensors`;
    const bare = (id) => F.run(old, ['act', '--class', 'approve-plan', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP);
    // each ticket that lists the goal's door carries out the same answer, on its own plan and review
    for (const id of ['gdoor-01-a', 'gdoor-02-b']) {
      ticket(id, 'gdoor', [ND]);
      bind(id, { plan: [GQ, QUOTE], review: [GQ, QUOTE], goal: GQ });
      const ok = plan(id, GQ, '--carries', QUOTE);
      assert.equal(ok.status, 0, `${id} carries out the goal-level answer: ${ok.err}`);
    }
    // a review that says the plan carries the answer out, and that the door is not in it, says neither
    bind('gdoor-01-a', { plan: [GQ, QUOTE], review: [GQ, QUOTE], goal: GQ, notIn: [GQ, 'the plan marks no sensor'] });
    refused(plan('gdoor-01-a', GQ, '--carries', QUOTE), /plan-1\.md says \S+ is not in this plan, but/, 'the cited door is in the plan');
    // the next ticket of the goal: shown the way, not a new question; it rests on its own plan and review
    const N = ticket('gdoor-04-d', 'gdoor', [ND]);
    const next = () => plan(N, GQ, '--carries', QUOTE);
    const GOALWAY = new RegExp(`--refs ${N} --approved ${GQ} --carries .* and the review says "- Goal-level door: ${GQ} covers this plan" too \\(a ticket of ${GOAL} whose door is this question, listing ${GQ} in its one_way_doors, needs no new question`);
    refused(plan(N, GQ), GOALWAY, 'the next ticket, without --carries');
    refused(bare(N), GOALWAY, 'nor without --approved, when its record names the goal\'s door');
    assert.match(plan(N, GQ).err, /as possible from the jump" \(whole: questions --id \S+ --json\)/, 'the refusal gives the owner\'s whole words, and where to read them');
    refused(next(), new RegExp(`plan does not say it carries out ${GQ}`), 'the plan before it lends it nothing');
    bind(N, { plan: [GQ, QUOTE], goal: GQ });
    refused(next(), /does not say the plan carries out/, 'nor the review before it');
    bind(N, { plan: [GQ, QUOTE], review: [GQ, QUOTE] });
    refused(next(), new RegExp(`${GQ} is a goal-level answer: plan-1\\.md, the review that says the plan carries it out, also says "- Goal-level door: ${GQ} covers this plan"`), 'its review says the goal\'s answer covers it');
    bind(N, { plan: [GQ, QUOTE], review: [GQ, QUOTE], goal: GQ });
    const nOk = next();
    assert.equal(nOk.status, 0, `the next ticket carries out the same answer: ${nOk.err}`);
    // devteam-dev review 1, F2: a ticket whose door is another question, or whose own door is still open
    const PD = ticket('gdoor-11-k', 'gdoor', ['the tax column is dropped from invoices for good']);
    bind(PD, { plan: [GQ, QUOTE], review: [GQ, QUOTE], goal: GQ });
    refused(plan(PD, GQ, '--carries', QUOTE), new RegExp(`${PD}'s one-way doors .* don't name ${GQ}: a goal's answer is carried out only for a ticket whose door is that question`), 'F2: another door');
    const PO = ticket('gdoor-12-l', 'gdoor', [ND, 'the invoice export']);
    const own = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', PO, '--question', 'Does the invoice export drop the legacy tax column?', '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
    bind(PO, { plan: [GQ, QUOTE], review: [GQ, QUOTE], goal: GQ });
    refused(plan(PO, GQ, '--carries', QUOTE), new RegExp(`${PO}'s own one-way door ${own} is still open`), 'F2: its own door open');
    // another goal's ticket, and an answer given for one ticket of the same goal, are never widened to
    F.ok(old, ['feature', 'add', 'odoor', '--json', JSON.stringify({ title: 'Other doors', goals: ['g-20261201-130000000-owner'], stories: [{ id: 'ODOOR-S1', text: 'it works', release: 'v1.0.0' }] })], SUP);
    const O = ticket('odoor-01-a', 'odoor', [ND]);
    bind(O, { plan: [GQ, QUOTE], review: [GQ, QUOTE], goal: GQ });
    refused(plan(O, GQ, '--carries', QUOTE), /an answer for another goal never covers this plan/, 'a ticket of another goal');
    const TQ = hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: N, question: 'Does the pager rota move into the sensor settings file?', recommendation: 'Yes: only my marked sensors count', choices: JSON.parse(YN) }, 45000);
    hand('owner', { type: 'question', op: 'set', id: TQ, answer: `${OWN} — ${WORDS}`, choice: OWN }, 15000);
    const N2 = ticket('gdoor-05-e', 'gdoor', [`${TQ}: the pager rota`]);
    bind(N2, { plan: [TQ, QUOTE], review: [TQ, QUOTE], goal: TQ });
    refused(plan(N2, TQ, '--carries', QUOTE), new RegExp(`${TQ} was asked for ${N}, not ${N2}`), 'one ticket\'s answer, for another of the same goal');
    // a goal's door the ticket listed, then dropped: accounted for like its own door
    const DG = ticket('gdoor-06-f', 'gdoor', [ND]);
    F.ok(old, ['ticket', 'set', DG, '--json', JSON.stringify({ one_way_doors: [] })], SUP);
    bind(DG, { tldr: 'only the owner-marked sensors count, as recommended' });
    refused(bare(DG), new RegExp(`${DG} must account for ${GQ}`), 'the goal\'s door dropped without a word');
    bind(DG, { tldr: 'sensor names only', notIn: [GQ, 'the plan marks no sensor'] });
    const dgOk = bare(DG);
    assert.equal(dgOk.status, 0, `the line the refusal asks for is taken: ${dgOk.err}`);
    assert.deepEqual(JSON.parse(F.ok(old, ['log', '--id', firstId(dgOk.out), '--json']))[0].not_in_plan, [{ id: GQ, why: 'the plan marks no sensor' }], 'and recorded');
    // a ticket that never listed a door owes nothing
    const NV = ticket('gdoor-07-g', 'gdoor', []);
    bind(NV, { tldr: 'rename a page' });
    const nvOk = bare(NV);
    assert.equal(nvOk.status, 0, `the goal's ticket with no door is left alone: ${nvOk.err}`);
    // authority final R1/R4: a ticket approved on another goal door (agreed) accounts for the goal's door
    // the owner answered another way, listed or not, named by id or only in prose
    const GQ2 = hand('supervisor', { type: 'question', kind: 'one-way-door', goal: GOAL, question: 'Do paging rules move from the old alert router to the new one in one go?', recommendation: 'Yes: move them in one go', choices: [{ label: 'Yes: move them in one go' }, { label: 'No' }] }, 50000);
    hand('owner', { type: 'question', op: 'set', id: GQ2, answer: 'Yes: move them in one go', choice: 'Yes: move them in one go' }, 20000);
    for (const [id, doors] of [['gdoor-08-h', [`${GQ2}: the paging rules move`]], ['gdoor-09-i', [`${GQ2}: the paging rules move`, 'the sensor marks (the goal\'s first door)']]]) {
      ticket(id, 'gdoor', doors);
      bind(id, { goal: GQ2 });
      refused(plan(id, GQ2), new RegExp(`${id} must account for ${GQ}`), `${id}: the goal's other door, passed over`);
      bind(id, { goal: GQ2, notIn: [GQ, 'the plan marks no sensor'] });
      const ok = plan(id, GQ2);
      assert.equal(ok.status, 0, `${id}, with the line: ${ok.err}`);
    }
    // works final F3: a goal-level line is read as main reads it where no other door is answered another way
    const GOAL2 = 'g-20261201-140000000-owner';
    F.ok(old, ['feature', 'add', 'hdoor', '--json', JSON.stringify({ title: 'Agreed doors', goals: [GOAL2], stories: [{ id: 'HDOOR-S1', text: 'it works', release: 'v1.0.0' }] })], SUP);
    const HQ = hand('supervisor', { type: 'question', kind: 'one-way-door', goal: GOAL2, question: 'Do invoices move to the new numbering scheme in one go?', recommendation: 'Yes: renumber in one go', choices: [{ label: 'Yes: renumber in one go' }, { label: 'No' }] }, 50000);
    hand('owner', { type: 'question', op: 'set', id: HQ, answer: 'Yes: renumber in one go', choice: 'Yes: renumber in one go' }, 20000);
    const H1 = ticket('hdoor-01-a', 'hdoor', [`${HQ}: renumbering`]);
    bind(H1, { goal: HQ });
    touch(H1);
    const hOk = plan(H1, HQ);
    assert.equal(hOk.status, 0, `F3: an agreed goal-level answer, as main reads it: ${hOk.err}`);
    // the way shown keeps a ticket's other doors
    ticket('gdoor-10-j', 'gdoor', [ND, `${GQ2}: the paging rules move`]);
    refused(plan('gdoor-10-j', GQ), /"one_way_doors": \[<its other doors, as they are>\]/, 'its other doors are kept');
    // works final F1: a door that names the answered one by id, in other words, is asking again
    const askDoor = (t, q, ...more) => F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', t, '--question', q, '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'No' }]), '--recommendation', 'Yes', ...RATE, ...more], SUP);
    const T5 = ticket('gdoor-13-m', 'gdoor', [ND]);
    const reworded = askDoor(T5, 'May the whole plan be built on your earlier answer, I mark them and you change any mark?', '--context', `You already said this (${GQ}).`);
    refused(reworded, new RegExp(`this one-way door names ${GQ} .*--new-because .*ask it with --follows ${GQ} and say in --context what it decides that ${GQ} didn't`), 'F1: a re-ask that names the answered door; M3: both ways explained');
    // works M1: the ways on name the real ticket, and keep its other doors as they are
    assert.match(reworded.err, new RegExp(`Its ways on: \\(a\\) carry out their words: act --class approve-plan --refs ${T5} .*\\(b\\) re-plan ${T5} without the door \\(ticket set ${T5} --json '\\{"one_way_doors": \\[<its other doors, as they are>\\]\\}'`), 'M1: the real --ticket');
    // (ask refuses a kit id in the question itself; the context is where one is named)
    const OT = ticket('odoor-02-b', 'odoor', ['the export']);
    const other = askDoor(OT, 'May the export carry the sensor marks too, each changeable by a click?', '--context', `As for the sensors (${GQ}).`);
    assert.equal(other.status, 0, `F1: a door of another goal naming it is not a re-ask of it: ${other.err}`);
    const nb = askDoor(T5, 'May the whole plan be built on your earlier answer, I mark them and you change any mark?', '--context', `You already said this (${GQ}).`, '--new-because', 'the kit could not carry the answer for this ticket');
    assert.equal(nb.status, 0, `F1: asking again with --new-because: ${nb.err}`);
    const NB = firstId(nb.out);
    assert.equal(JSON.parse(F.ok(old, ['questions', '--id', NB, '--json']))[0].new_because, 'the kit could not carry the answer for this ticket', 'the owner reads why it is asked again');
    // authority final round 3, R1: that ticket's own door, naming the goal's, is the goal door asked again
    // for this ticket: while open the goal's answer is not carried out here, and once answered it counts
    bind(T5, { plan: [GQ, QUOTE], review: [GQ, QUOTE], goal: GQ });
    refused(plan(T5, GQ, '--carries', QUOTE), new RegExp(`the same door was asked again after ${GQ}`), 'R1: an open re-ask for this ticket');
    F.ok(old, ['answer', NB, '--choice', 'Yes']);
    refused(plan(T5, GQ, '--carries', QUOTE), new RegExp(`the same door was asked again after ${GQ}`), 'R1: answered yes, the older answer is not carried');
    bind(T5, {});
    const t5 = plan(T5, NB);
    assert.equal(t5.status, 0, `R1: the newest answer, followed as main does, accounts for no older one: ${t5.err}`);
    // the goal's answer still stands for the goal's other tickets
    // round 4, 1: a carry accounts for every door of the ticket's goals answered after the cited one, agreed too
    refused(plan('gdoor-02-b', GQ, '--carries', QUOTE), new RegExp(`accounts for ${GQ2}, which the owner answered after it .*"- One-way door ${GQ2}: agreed"`), 'a later agreed goal door, passed over');
    bind('gdoor-02-b', { plan: [GQ, QUOTE], review: [GQ, QUOTE], goal: GQ, reviewLines: [`- One-way door ${GQ2}: agreed`] });
    const nAgain = plan('gdoor-02-b', GQ, '--carries', QUOTE);
    assert.equal(nAgain.status, 0, `another ticket of the goal still carries the goal's answer: ${nAgain.err}`);
    // R1-G: a goal's door that names a ticket's door by id is that door asked again, for that ticket (T6),
    // holding its carry while open, and once answered the one that counts there (T6b)
    const T6 = ticket('gdoor-14-n', 'gdoor', ['the sensor marks for this page']);
    const Q6 = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', T6, '--question', 'Does this page show only the sensors you marked by hand?', '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
    F.ok(old, ['answer', Q6, WORDS, '--choice', OWN]);
    const G6 = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--goal', GOAL, '--question', 'May every page of the goal show detected sensors, with your shift-click to correct them?', '--context', `This widens ${Q6} to the goal.`, '--new-because', 'the other pages need the same answer', '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'No' }]), '--recommendation', 'Yes', ...RATE], SUP));
    bind(T6, { plan: [Q6, QUOTE], review: [Q6, QUOTE] });
    refused(plan(T6, Q6, '--carries', QUOTE), new RegExp(`the same door was asked again after ${Q6}: ${G6} is still open`), 'T6: the goal\'s re-ask, open');
    F.ok(old, ['answer', G6, '--choice', 'Yes']);
    refused(plan(T6, Q6, '--carries', QUOTE), new RegExp(`the same door was asked again after ${Q6}: ${G6}, which the owner answered "Yes".*cite ${G6}, never ${Q6}`), 'T6b: the goal\'s re-ask answered');
    assert.doesNotMatch(plan(T6, Q6, '--carries', QUOTE).err, /\(a\) carry/, 'works M1: no carry of the older answer offered');
    bind(T6, { goal: G6, notIn: [GQ, 'the page marks no sensor'] });
    const t6 = plan(T6, G6);
    assert.equal(t6.status, 0, `T6b: the goal's newer answer cited: ${t6.err}`);
    // works I1 (round 5): a door naming one whose newest answer agreed is refused, pointing at that answer;
    // another door it led to says so with --follows
    refused(askDoor(T5, 'Does the invoice archive keep scans for ten years?', '--context', `Unlike ${GQ2}, this one keeps them.`), new RegExp(`names a door the owner already decided: ${GQ2} .*The owner already decided this: act --class approve-plan --refs ${T5} --approved ${GQ2}, with "- Goal-level door: ${GQ2} covers this plan" in the plan review`), 'I1: an agreed door is cited, never pointed at');
    const fresh = askDoor(T5, 'Does the invoice archive keep scans for ten years?', '--context', `Unlike ${GQ2}, this one keeps them.`, '--follows', GQ2);
    assert.equal(fresh.status, 0, `F1: another door it led to, with --follows: ${fresh.err}`);
    const lc = F.run(old, ['log-check']);
    assert.doesNotMatch(`${lc.out}\n${lc.err}`, /carries|not_in_plan/, 'every act here passes log-check');
  } finally { F.done(); }
});
