// A one-way door the owner already decided is cited, never asked again: ask names the newest answer that
// approve-plan accepts for the ticket or goal, and a bare approve-plan refusal names the same one. What
// approve-plan accepts is not touched by a door that mentions, follows or re-asks another.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doorFixture, WORDS } from './lib/door-fixture.mjs';

const X = 'q-20261206-205506955-supervisor';
const FIFTH = ['--ticket', 'kit-1304-settings-binding'];
const FIFTH_Q = 'kit-1304 enforces your No on q-20261206-205506955 at merge: a change to which sensors watch production, or to the signal numbers, lands only with my logged decision naming it, a small step at a time, and never over a value you set by shift-click. May it go ahead built that way?';
const FIFTH_C = "Same door you said Yes to for kit-1303 (q-20261210-063538831). The kit's gate counts a door answer only for its own ticket, so kit-1304 needs its own. Spec approved; plan-7 APPROVE. It waits on this and builds nothing first.";

test('approve-plan takes the owner\'s own answer and no other, whatever later doors mention or follow it', () => {
  const { goal, feature, ticket, bind, plan, door, refused, ok, pointsAt, F } = doorFixture('door-accepts');
  try {
    const G = goal('Sensor marks');
    feature('acc', [G]);
    const another = { answer: `No — ${WORDS}`, choice: 'No' };
    const notYes = /not its recommendation \("Yes"\) nor a choice it marked "approves"/;

    // A4: a goal's door answered another way; a sibling ticket's re-ask answered No
    const A4 = door({ goal: G, question: 'Should only you mark the sensors that watch production?' }, 90, another);
    const T1 = ticket('acc-01-a', 'acc', [`${A4}: the sensor marks`]);
    const T2 = ticket('acc-02-b', 'acc', [`${A4}: the sensor marks`]);
    door({ ticket: T2, question: 'May this ticket mark its own sensors?', context: `Asked again after ${A4}.`, new_because: 'the detector exists' }, 80, 'No');
    bind(T1, { goal: A4 });
    refused(plan(T1, A4), notYes, 'A4: an answer given another way approves nothing');
    refused(plan(T1), /lists one-way doors; /, 'A4: nor bare');

    // A5: a ticket's door answered another way, and a door its answer led to
    const T3 = ticket('acc-03-c', 'acc', ['the client pages']);
    const A5 = door({ ticket: T3, question: 'Do alerts page the client contact directly?' }, 70, another);
    door({ goal: G, question: 'Is the weekly report sent on Mondays?', context: `What ${A5} led to.`, follows: A5 }, 65, 'Yes');
    bind(T3);
    refused(plan(T3, A5), notYes, 'A5: a door that follows it releases nothing');
    refused(plan(T3), /lists one-way doors; /, 'A5: nor bare');

    // F1 (A), stacks-149: the ticket's own Yes, then related doors, open and answered No
    const T4 = ticket('acc-04-d', 'acc', ['Optix contacts reach Apollo']);
    const own = door({ ticket: T4, goal: G, question: 'Create Contacts for Optix members who have none, so they sync to Apollo like any source?', recommendation: 'Yes, like any source', choices: [{ label: 'Yes, like any source' }, { label: 'Keep Optix-only Contacts out of Apollo' }] }, 60, 'Yes, like any source');
    door({ ticket: T4, question: 'Does the nightly job also delete stale lists?', context: `Beside ${own}.` }, 55, 'No');
    door({ ticket: T4, question: 'Is the old export file removed from the bucket?', context: `After ${own}.`, follows: own }, 54);
    ok(plan(T4, own), 'F1 A: the owner\'s Yes, cited');
    ok(plan(T4), 'F1 A: and bare');

    // F1 (B), kit-1318: the goal's Yes, then related doors, open and answered No, for the goal and the ticket
    const P = door({ goal: G, question: 'May the whole sensor-marking plan be built on your earlier answer?', context: `You already said this (${A4}).` }, 50, 'Yes');
    const T5 = ticket('acc-05-e', 'acc', [`${A4}: signal tuning`]);
    for (const o of [{ goal: G }, { ticket: T5 }]) {
      door({ ...o, question: 'Are old signal numbers deleted for good?', context: `Beside ${P}.` }, 45, 'No');
      door({ ...o, question: 'Does the settings page show who changed a mark?', context: `After ${P}.`, follows: P }, 44);
    }
    const bare = plan(T5);
    refused(bare, /lists one-way doors; /, 'F1 B: bare, the goal\'s answer must be cited');
    assert.equal(pointsAt(bare), P, `F1 B: and it is still the one named\n${bare.err}`);
    bind(T5, { goal: P });
    ok(plan(T5, P), 'F1 B: the goal\'s Yes, cited');
  } finally { F.done(); }
});

test('ask refuses a door the owner decided Yes and names the answer approve-plan accepts; never another', () => {
  const { goal, feature, ticket, bind, plan, door, ask, refused, ok, pointsAt, pasteable, view, F } = doorFixture('door-reask');
  // the pointer rule: whatever ask or approve-plan says to cite, approve-plan then takes
  const citable = (r, T, want, why) => {
    assert.equal(pointsAt(r), want, `${why}: the answer named\n${r.err}`);
    const pick = /"- One-way door (q-\S+): ([^"]+)" in the plan and its review/.exec(r.err);
    bind(T, { goal: /"- Goal-level door: (q-\S+) covers this plan"/.exec(r.err)?.[1], pick: pick ? [pick[1], pick[2]] : undefined });
    ok(plan(T, want), `${why}: approve-plan takes it`);
  };
  try {
    // the devteam-dev log, cut at 2026-12-13T14:58:30Z (the goal and tickets are this fixture's own)
    const GS = goal('Salience');
    feature('salience', [GS]);
    const doors = [`${X}: only the owner marks which sensors count as production`];
    const K03 = ticket('kit-1303-salience-settings', 'salience', doors);
    const K04 = ticket('kit-1304-settings-binding', 'salience', doors);
    const K18 = ticket('kit-1318-signal-tune', 'salience', doors);
    const day = 1440;
    door({ id: X, class: 'one-way-door', goal: GS, question: 'Should only you decide which sensors watch production, marking each one, so that only a marked sensor can ever open break glass?', context: 'Only you decide which sensors watch production. Agree?', options: ['Yes: only my marked sensors count as production', 'No'], recommendation: 'Yes: only my marked sensors count as production' }, 7 * day, { answer: `No — ${WORDS}`, choice: 'No' });
    const own03 = door({ id: 'q-20261210-063538831-supervisor', ticket: K03, question: 'kit-1303 builds your No on q-20261206-205506955: I mark which sensors watch production myself, from evidence; each mark is a logged decision shown on Settings that you can change by shift-click. May it go ahead built that way?', context: "Your answer to q-20261206-205506955 set the direction; the kit's plan gate counts only an answer that matches the recommendation, so it can't approve kit-1303's plan from a No. Spec approved; plan-2 APPROVE." }, 3 * day, 'Yes');
    // before the goal's Yes: nothing to cite, so the ask is never refused, and says what the owner said
    const early = ask(FIFTH, FIFTH_Q, '--context', FIFTH_C, '--dry-run');
    assert.equal(pointsAt(early), null, 'no answer covers kit-1304 yet');
    assert.doesNotMatch(early.err, /already decided this/, 'so the ask is not refused');
    assert.match(early.err, new RegExp(`The owner answered ${X} .*another way`), 'it is told the owner\'s answer');
    const P = door({ id: 'q-20261213-050531458-supervisor', class: 'one-way-door', goal: GS, question: 'May the whole sensor-marking plan be built on your earlier answer: I work out which sensors watch production and mark them myself, and you change any mark with a shift-click?', context: 'You already said this (q-20261206-205506955: "You should aim to detect this, and I\'ll tweak if necessary"), and said Yes to the settings part being built that way. A Yes here covers every ticket of this goal built that way, so you won\'t be asked again.', options: ['Yes', 'No'] }, day, 'Yes');
    const fifth = ask(FIFTH, FIFTH_Q, '--context', FIFTH_C);
    refused(fifth, /the owner already decided this: q-20261213-050531458/, 'the fifth ask');
    citable(fifth, K04, P, 'the fifth ask');
    // the sixth, after kit-1304's own Yes: F2, that one is kit-1304's alone
    const own04 = door({ id: 'q-20261213-145848131-supervisor', ticket: K04, question: FIFTH_Q, context: FIFTH_C }, 60, 'Yes');
    const sixth = ask(['--ticket', K18], 'kit-1318 tunes the signal numbers itself, each step logged. May it go ahead?', '--context', `Same door you said Yes to for kit-1304 (${own04}).`);
    refused(sixth, /the owner already decided this: q-20261213-050531458/, 'F2');
    citable(sixth, K18, P, 'F2');
    bind(K18);
    citable(plan(K18), K18, P, 'the bare refusal');
    bind(K18);
    refused(plan(K18, own04), /was asked for kit-1304-settings-binding, not kit-1318-signal-tune/, 'citing a sibling\'s');
    citable(plan(K18, own04), K18, P, 'the refusal of a sibling\'s');
    citable(plan(K18, X), K18, P, 'the refusal of the first answer');
    ok(plan(K03, own03), 'kit-1303\'s own');

    // a marked pick is the owner's yes too: named with the line the plan and its review carry
    feature('reask', [goal('Retention')]);
    const T1 = ticket('reask-01-a', 'reask', ['the old gate']);
    const pick = door({ ticket: T1, question: 'Retire the old gate and its logs now?', choices: [{ label: 'Yes' }, { label: 'Keep it 30 days', approves: true }, { label: 'No' }] }, 50, 'Keep it 30 days');
    const again = ask(['--ticket', T1], 'Retire the old gate and its logs today?');
    refused(again, /the owner already decided this/, 'a marked pick');
    citable(again, T1, pick, 'a marked pick');

    // an answer approve-plan would refuse never refuses an ask: another ticket's Yes, then the goal's question
    const G2 = goal('Invoices');
    feature('inv', [G2]);
    const T2 = ticket('inv-01-a', 'inv', ['the tax column']);
    const T3 = ticket('inv-02-b', 'inv', ['the tax column']);
    const only2 = door({ ticket: T2, goal: G2, question: 'Must exported invoices drop the legacy tax column for good?' }, 48, 'Yes');
    const wide = ask(['--goal', G2], 'Must all exported invoices drop the legacy tax column for good?');
    const Q2 = ok(wide, 'the goal\'s question is not answered by one ticket\'s Yes');
    assert.equal(pointsAt(wide), null, `nor is that Yes named to cite\n${wide.err}`);
    F.ok(F.old, ['answer', Q2, 'Yes']);

    // a related door, or one that follows it, open or answered No, leaves the Yes the one to cite
    const naming = (q, ...more) => ask(['--ticket', T3], q, ...more);
    const rel = door({ goal: G2, question: 'Are the stored copies in the bucket deleted too?', context: `Beside ${Q2}.` }, -1, 'No');
    ok(ask(['--ticket', T3], 'Is the audit table emptied afterwards?', '--context', `Not the column of ${Q2}: the audit rows.`, '--follows', Q2), 'a door that follows it is asked');
    const still = naming('May this ticket drop the column as you said?', '--context', `You said Yes (${Q2}).`);
    assert.equal(view(rel).status, 'answered');
    refused(still, new RegExp(`already decided this: ${Q2}`), 'related doors cancel nothing');
    citable(still, T3, Q2, 'related doors cancel nothing');
    refused(ask(['--ticket', T3], 'Must all exported invoices drop the legacy tax column for good now?', '--context', 'x', '--follows', Q2), /this asks .* again: --new-because/, '--follows is never the same door');

    // the same door asked again and answered No: the older Yes is never named; what the owner said since is
    const R = ok(naming('May this ticket drop the column as you said?', '--context', `You said Yes (${Q2}).`, '--new-because', 'the importer still reads it'), 'asked again with a reason');
    assert.equal(view(R).new_because, 'the importer still reads it');
    refused(naming('Can this ticket remove that column?', '--context', `See ${Q2}.`), new RegExp(`${R} asks this one-way door again and is still open`), 'never asked twice while open');
    F.ok(F.old, ['answer', R, 'No']);
    const after = naming('Can this ticket remove that column?', '--context', `See ${Q2}.`);
    assert.equal(after.status, 0, after.err);
    assert.equal(pointsAt(after), null, `the older Yes is not named\n${after.err}`);
    assert.match(after.err, new RegExp(`The owner answered ${R} .*another way \\("No"\\): that is a no`), 'the newer answer is said');
    assert.equal(pasteable(after), null, 'a plain no is not asked again');
    bind(T3, { goal: Q2 });
    ok(plan(T3, Q2), 'and approve-plan takes what it took before');
    void only2;
  } finally { F.done(); }
});
