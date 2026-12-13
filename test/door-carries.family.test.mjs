// A door's family across scopes (authority finals, round 5, A1 and A2), and a door whose newest answer
// agreed, cited and never pointed at again (works I1, M2): replayed on the devteam-dev log. See
// door-carries.test.mjs and door-carries.reask.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstId, RATE, SUP } from './lib/answer-words-fixture.mjs';
import { doorFixture, OWN, QUOTE, WORDS, YN } from './lib/door-fixture.mjs';

test('a door\'s family is followed by id across goals and tickets, by sameness within one ticket; a door decided Yes is cited', () => {
  const { F, old, ticket, bind, plan, hand, refused, pasteD } = doorFixture('door-carries-family');
  const REC = 'Yes: only my marked sensors count';
  const goal = (title) => F.ok(old, ['goal', 'add', '--title', title, '--from', F.ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', `${title}: the goal`], SUP).split('\n')[0].trim()], SUP).trim();
  const feature = (name, goals) => F.ok(old, ['feature', 'add', name, '--json', JSON.stringify({ title: name, goals, stories: [{ id: `${name.toUpperCase()}-S1`, text: 'it works', release: 'v1.0.0' }] })], SUP);
  const door = (o, ago) => hand('supervisor', { type: 'question', kind: 'one-way-door', class: 'one-way-door', recommendation: REC, choices: JSON.parse(YN), ...o }, ago);
  const answer = (id, o, ago) => hand('owner', { type: 'question', op: 'set', id, ...o }, ago);
  const theirs = { answer: `${OWN} — ${WORDS}`, choice: OWN };
  const yes = { answer: REC, choice: REC };
  try {
    const G1 = goal('Sensor marks');
    const G2 = goal('Pager rota');
    feature('fam', [G1]);
    feature('rota', [G2]);

    // A1: a door asked --ticket T --goal G, and its re-ask --ticket T alone (as (d) printed it): one door
    const T = ticket('fam-01-a', 'fam', ['which sensors watch production']);
    const Q1 = door({ ticket: T, goal: G1, question: 'Should only you decide which sensors watch production, marking each one?' }, 90000);
    answer(Q1, theirs, 89000);
    bind(T, { plan: [Q1, QUOTE], review: [Q1, QUOTE] });
    const R1 = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', T, '--question', 'Should only you decide which sensors watch production, marking each of them?', '--new-because', 'the detector exists now', '--choices', YN, '--recommendation', REC, ...RATE], SUP));
    refused(plan(T, Q1, '--carries', QUOTE), new RegExp(`the same door was asked again after ${Q1}: ${R1} is still open`), 'A1: the re-ask without the goal, open');
    F.ok(old, ['answer', R1, '--choice', REC]);
    refused(plan(T, Q1, '--carries', QUOTE), new RegExp(`the same door was asked again after ${Q1}: ${R1}, which the owner answered`), 'A1: the re-ask without the goal, answered');
    // A1: (d) keeps the door's --goal beside its --ticket
    const TD = ticket('fam-02-b', 'fam', ['the pager rota']);
    const QD = door({ ticket: TD, goal: G1, question: 'Does the pager rota move into the sensor settings file?' }, 80000);
    answer(QD, { answer: OWN, choice: OWN }, 79000);
    const dr = plan(TD, QD);
    assert.match(dr.err, new RegExp(`ask --kind one-way-door --ticket ${TD} --goal ${G1} --question`), 'A1: (d) asks with the door\'s goal too');
    const dv = JSON.parse(F.ok(old, ['questions', '--id', pasteD(dr, 'A1: (d) with --goal').id, '--json']))[0];
    assert.deepEqual([dv.ticket, dv.goal], [TD, G1], 'A1: asked as the original was');

    // A2 (i): a goal's door asked again for another goal, by id: one door, open and answered
    const GA = door({ goal: G1, question: 'Must every production sensor be hand-marked before it pages?' }, 70000);
    answer(GA, theirs, 69000);
    const TA = ticket('fam-03-c', 'fam', [`${GA}: the sensor marks`]);
    bind(TA, { plan: [GA, QUOTE], review: [GA, QUOTE], goal: GA });
    const GA2 = door({ goal: G2, question: 'May the pager rota follow the sensors you detect, with my shift-click to correct them?', context: `Asked again for the rota after ${GA}.`, new_because: 'the rota reads the same marks' }, 60000);
    refused(plan(TA, GA, '--carries', QUOTE), new RegExp(`the same door was asked again after ${GA}: ${GA2} is still open`), 'A2 (i): another goal\'s re-ask, open');
    answer(GA2, { answer: 'Yes', choice: 'Yes' }, 59000);
    refused(plan(TA, GA, '--carries', QUOTE), new RegExp(`the same door was asked again after ${GA}: ${GA2}, which the owner answered "Yes"`), 'A2 (i): another goal\'s re-ask, answered');
    // works M2: a superseded answer is never offered (a) or (d): the warning names the newer one
    const m2 = F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', TA, '--question', 'Must every production sensor be hand-marked before it ever pages?', '--new-because', 'a test of the warning', '--choices', YN, '--recommendation', REC, ...RATE], SUP);
    assert.match(m2.err, new RegExp(`the same door was asked again after ${GA}: ${GA2}`), 'M2: the ways on name the newer member');
    assert.doesNotMatch(m2.err, new RegExp(`--approved ${GA} --carries`), 'M2: no carry of the superseded answer');

    // A2 (ii): a goal's door asked again on a sibling ticket, then for the whole goal naming only the sibling's
    const GB = door({ goal: G1, question: 'Do sensor alerts page the client contact directly?' }, 50000);
    answer(GB, theirs, 49000);
    const T3a = ticket('fam-04-d', 'fam', [`${GB}: client pages`]);
    const T3b = ticket('fam-05-e', 'fam', [`${GB}: client pages`]);
    const S3a = door({ ticket: T3a, question: 'May this page reach the client contact through the detector?', context: `Asked again for this page after ${GB}.`, new_because: 'the page has its own contact' }, 40000);
    answer(S3a, { answer: 'Yes', choice: 'Yes' }, 39000);
    const GC = door({ goal: G1, question: 'May every page reach client contacts through the detector, as one page now does?', context: `Widens ${S3a} to the whole goal.`, new_because: 'the other pages need it too' }, 30000);
    bind(T3b, { plan: [GB, QUOTE], review: [GB, QUOTE], goal: GB });
    refused(plan(T3b, GB, '--carries', QUOTE), new RegExp(`the same door was asked again after ${GB}: ${GC} is still open`), 'A2 (ii): the goal\'s re-ask through a sibling\'s, open');
    answer(GC, { answer: 'Yes', choice: 'Yes' }, 29000);
    refused(plan(T3b, GB, '--carries', QUOTE), new RegExp(`the same door was asked again after ${GB}: ${GC}, which the owner answered "Yes"`), 'A2 (ii): answered');

    // A2: never "agreed" for a door nearly the same as a family member asked elsewhere (judged without scope)
    const L = ticket('fam-06-f', 'fam', ['the alert digest']);
    const QL = door({ ticket: L, question: 'Are sensor alerts batched into one digest per hour?' }, 20000);
    answer(QL, theirs, 19000);
    const SL = ticket('fam-07-g', 'fam', ['the alert digest']);
    const QSL = door({ ticket: SL, question: 'Does the weekly report email go out on Mondays instead of Fridays?', context: `Follows ${QL} for this page.`, new_because: 'x' }, 15000);
    answer(QSL, { answer: 'Yes', choice: 'Yes' }, 14000);
    const QGL = door({ goal: G1, question: 'Does the weekly report email go out on Mondays rather than Fridays?' }, 10000);
    answer(QGL, yes, 9000);
    bind(L, { plan: [QL, QUOTE], review: [QL, QUOTE], reviewLines: [`- One-way door ${QGL}: agreed`] });
    refused(plan(L, QL, '--carries', QUOTE), new RegExp(`${QGL} is the same door as ${QL}`), 'A2: an agreed line for a kin door asked elsewhere');

    // works I1: the devteam-dev log cut at 2026-12-13T14:58:30Z (its goal and tickets this fixture's own)
    const GS = goal('Salience');
    feature('salience', [GS]);
    ticket('kit-1303-salience-settings', 'salience', ['the sensor settings']);
    ticket('kit-1304-settings-binding', 'salience', ['the settings binding']);
    const K18 = ticket('kit-1318-signal-tune', 'salience', ['q-20261206-205506955-supervisor: signal tuning']);
    hand('supervisor', { id: 'q-20261206-205506955-supervisor', type: 'question', kind: 'one-way-door', class: 'one-way-door', goal: GS, question: 'Should only you decide which sensors watch production, marking each one, so that only a marked sensor can ever open break glass?', context: 'Only you decide which sensors watch production. Agree?', options: ['Yes: only my marked sensors count as production', 'No'], recommendation: 'Yes: only my marked sensors count as production' }, 7 * 864e5);
    answer('q-20261206-205506955-supervisor', { answer: `No — ${WORDS}`, choice: 'No' }, 7 * 864e5 - 3e6);
    hand('supervisor', { id: 'q-20261210-063538831-supervisor', type: 'question', kind: 'one-way-door', ticket: 'kit-1303-salience-settings', question: 'kit-1303 builds your No on q-20261206-205506955: I mark which sensors watch production myself, from evidence; each mark is a logged decision shown on Settings that you can change by shift-click. May it go ahead built that way?', context: 'Your answer to q-20261206-205506955 set the direction; the kit\'s plan gate counts only an answer that matches the recommendation, so it can\'t approve kit-1303\'s plan from a No. Spec approved; plan-2 APPROVE.', options: [], recommendation: 'Yes' }, 3 * 864e5);
    answer('q-20261210-063538831-supervisor', { answer: 'Yes', choice: 'Yes' }, 3 * 864e5 - 3e7);
    hand('supervisor', { id: 'q-20261213-050531458-supervisor', type: 'question', kind: 'one-way-door', class: 'one-way-door', goal: GS, question: 'May the whole sensor-marking plan be built on your earlier answer: I work out which sensors watch production and mark them myself, and you change any mark with a shift-click?', context: 'You already said this (q-20261206-205506955-supervisor: "You should aim to detect this, and I\'ll tweak if necessary"), and said Yes to the settings part being built that way. A Yes here covers every ticket of this goal built that way, so you won\'t be asked again.', options: ['Yes', 'No'], recommendation: 'Yes' }, 864e5);
    answer('q-20261213-050531458-supervisor', { answer: 'Yes', choice: 'Yes' }, 864e5 - 2e6);
    const FIFTH = 'q-20261213-050531458-supervisor';
    const replay = F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', 'kit-1304-settings-binding', '--question', 'kit-1304 enforces your No on q-20261206-205506955 at merge: a change to which sensors watch production, or to the signal numbers, lands only with my logged decision naming it, a small step at a time, and never over a value you set by shift-click. May it go ahead built that way?', '--context', 'Same door you said Yes to for kit-1303 (q-20261210-063538831). The kit\'s gate counts a door answer only for its own ticket, so kit-1304 needs its own. Spec approved; plan-7 APPROVE. It waits on this and builds nothing first.', '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'No' }]), '--recommendation', 'Yes', ...RATE], SUP);
    refused(replay, new RegExp(`names a door the owner already decided: ${FIFTH} .*The owner already decided this: act --class approve-plan --refs kit-1304-settings-binding --approved ${FIFTH}, with "- Goal-level door: ${FIFTH} covers this plan" in the plan review`), 'I1: the fifth ask, replayed, points at the fourth\'s Yes');
    // a kit-1318-style ticket listing the first door is told to cite the newest Yes
    const bare = () => F.run(old, ['act', '--class', 'approve-plan', '--refs', K18, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP);
    const told = new RegExp(`${K18} lists one-way doors: the same door was asked again after q-20261206-205506955-supervisor: ${FIFTH}, which the owner answered "Yes".*The owner already decided this: act --class approve-plan --refs ${K18} --approved ${FIFTH}, with "- Goal-level door: ${FIFTH} covers this plan"`);
    refused(bare(), told, 'I1: kit-1318 told to cite the newest Yes');
    // after the cut: kit-1304's own Yes is that ticket's, and kit-1318 is still told the goal's
    hand('supervisor', { id: 'q-20261213-145848131-supervisor', type: 'question', kind: 'one-way-door', ticket: 'kit-1304-settings-binding', question: 'kit-1304 enforces your No on q-20261206-205506955 at merge. May it go ahead built that way?', context: 'Same door you said Yes to for kit-1303 (q-20261210-063538831).', options: [], recommendation: 'Yes' }, 6e5);
    answer('q-20261213-145848131-supervisor', { answer: 'Yes', choice: 'Yes' }, 3e5);
    refused(bare(), told, 'I1: a sibling ticket\'s Yes answers nothing for kit-1318');
    bind(K18, { goal: FIFTH });
    const k18 = plan(K18, FIFTH);
    assert.equal(k18.status, 0, `I1: kit-1318 cites the newest Yes: ${k18.err}`);
  } finally { F.done(); }
});
