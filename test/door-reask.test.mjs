// What ask and a refused approve-plan say about a one-way door the owner already answered: nearly the same
// question is refused, as ever; one that names an answered door by id (or whose ticket does) stops with both
// ways on, to cite the answer or to ask a different decision with --follows; with no id, the goal's agreed
// doors are listed. What they say to cite, approve-plan takes per door: each door its plan touches by its own latest word.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doorFixture, WORDS } from './lib/door-fixture.mjs';

const X = 'q-20261206-205506955-supervisor';
const FIFTH = ['--ticket', 'kit-1304-settings-binding'];
const FIFTH_Q = 'kit-1304 enforces your No on q-20261206-205506955 at merge: a change to which sensors watch production, or to the signal numbers, lands only with my logged decision naming it, a small step at a time, and never over a value you set by shift-click. May it go ahead built that way?';
const FIFTH_C = "Same door you said Yes to for kit-1303 (q-20261210-063538831). The kit's gate counts a door answer only for its own ticket, so kit-1304 needs its own. Spec approved; plan-7 APPROVE. It waits on this and builds nothing first.";

// per door (constitution.md §4 rule B): each door the plan touches is decided by its own latest word; a door
// asked for the ticket and answered No stands, whatever another door says
const STANDS = (answer) => new RegExp(`is the owner's latest word on .*; it was answered "${answer}.*a plain no stands`);
test('approve-plan takes the owner\'s own answer and no other, whatever later doors mention or follow it', () => {
  const { goal, feature, ticket, bind, plan, door, refused, ok, F } = doorFixture('door-accepts');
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
    refused(plan(T3), STANDS('No — '), 'A5: nor bare: its No stands');

    // F1 (A), stacks-149: the ticket's own Yes, then related doors, open and answered No
    const T4 = ticket('acc-04-d', 'acc', ['Optix contacts reach Apollo']);
    // (the recommendation marked "approves": a picked recommendation is a yes only so, constitution.md §4 rule B)
    const own = door({ ticket: T4, goal: G, question: 'Create Contacts for Optix members who have none, so they sync to Apollo like any source?', recommendation: 'Yes, like any source', choices: [{ label: 'Yes, like any source', approves: true }, { label: 'Keep Optix-only Contacts out of Apollo' }] }, 60, 'Yes, like any source');
    door({ ticket: T4, question: 'Does the nightly job also delete stale lists?', context: `Beside ${own}.` }, 55, 'No');
    door({ ticket: T4, question: 'Is the old export file removed from the bucket?', context: `After ${own}.`, follows: own }, 54);
    // the ticket's other door, answered No, is a door its plan touches: the No stands (it was approved on main)
    refused(plan(T4, own), STANDS('No'), 'F1 A: the owner\'s Yes, cited, beside the ticket\'s other door answered No');
    refused(plan(T4), STANDS('No'), 'F1 A: and bare');

    // F1 (B), kit-1318: the goal's Yes, then related doors, open and answered No, for the goal and the ticket
    const P = door({ goal: G, question: 'May the whole sensor-marking plan be built on your earlier answer?', context: `You already said this (${A4}).` }, 50, 'Yes');
    const T5 = ticket('acc-05-e', 'acc', [`${A4}: signal tuning`]);
    // (six seconds apart: two lines written in the same millisecond would share an id)
    for (const [i, o] of [{ goal: G }, { ticket: T5 }].entries()) {
      door({ ...o, question: 'Are old signal numbers deleted for good?', context: `Beside ${P}.` }, 45 - i / 10, 'No');
      door({ ...o, question: 'Does the settings page show who changed a mark?', context: `After ${P}.`, follows: P }, 44 - i / 10);
    }
    refused(plan(T5), STANDS('No'), 'F1 B: bare: the ticket\'s own door answered No stands');
    bind(T5, { goal: P });
    // the ticket's own door "Are old signal numbers deleted for good?" answered No stands (approved on main)
    refused(plan(T5, P), STANDS('No'), 'F1 B: the goal\'s Yes, cited, beside the ticket\'s own door answered No');
  } finally { F.done(); }
});

const NEUTRAL = (id) => new RegExp(`The owner answered ${id}: ".*" ".*"\\. If that covers this, cite it: act --class approve-plan .*If this is a different decision, ask it with --follows ${id}`);
// the pointer rule: the answer ask or approve-plan names is the one expected, and approve-plan then takes it
const citing = ({ pointsAt, bind, plan, ok }) => (r, T, want, why) => {
  assert.equal(pointsAt(r), want, `${why}: the answer named\n${r.err}`);
  const pick = /"- One-way door (q-\S+): ([^"]+)" in the plan and its review/.exec(r.err);
  bind(T, { goal: /"- Goal-level door: (q-\S+) covers this plan"/.exec(r.err)?.[1], pick: pick ? [pick[1], pick[2]] : undefined });
  ok(plan(T, want), `${why}: approve-plan takes it`);
};

test('the devteam-dev log, cut at 2026-12-13T14:58:30Z: each ask for what was said Yes to stops, and names that Yes', () => {
  const D = doorFixture('door-replay');
  const { goal, feature, ticket, bind, plan, door, ask, refused, ok, pointsAt, F } = D;
  const citable = citing(D);
  try {
    const GS = goal('Salience');
    feature('salience', [GS]);
    const doors = [`${X}: only the owner marks which sensors count as production`];
    const K03 = ticket('kit-1303-salience-settings', 'salience', doors);
    const K04 = ticket('kit-1304-settings-binding', 'salience', doors);
    const K18 = ticket('kit-1318-signal-tune', 'salience', doors);
    const day = 1440;
    door({ id: X, class: 'one-way-door', goal: GS, question: 'Should only you decide which sensors watch production, marking each one, so that only a marked sensor can ever open break glass?', context: 'Only you decide which sensors watch production. Agree?', options: ['Yes: only my marked sensors count as production', 'No'], recommendation: 'Yes: only my marked sensors count as production' }, 7 * day, { answer: `No — ${WORDS}`, choice: 'No' });
    const own03 = door({ id: 'q-20261210-063538831-supervisor', ticket: K03, question: 'kit-1303 builds your No on q-20261206-205506955: I mark which sensors watch production myself, from evidence; each mark is a logged decision shown on Settings that you can change by shift-click. May it go ahead built that way?', context: "Your answer to q-20261206-205506955 set the direction; the kit's plan gate counts only an answer that matches the recommendation, so it can't approve kit-1303's plan from a No. Spec approved; plan-2 APPROVE." }, 3 * day, 'Yes');
    // before the goal's Yes: nothing to cite, so the ask goes ahead, told what the owner said
    const early = ask(FIFTH, FIFTH_Q, '--context', FIFTH_C, '--dry-run');
    assert.equal(pointsAt(early), null, 'no answer covers kit-1304 yet');
    assert.doesNotMatch(early.err, /already decided this|--follows/, 'so the ask is not stopped');
    assert.match(early.err, new RegExp(`The owner answered ${X} .*another way`), 'it is told the owner\'s answer');
    const P = door({ id: 'q-20261213-050531458-supervisor', class: 'one-way-door', goal: GS, question: 'May the whole sensor-marking plan be built on your earlier answer: I work out which sensors watch production and mark them myself, and you change any mark with a shift-click?', context: 'You already said this (q-20261206-205506955: "You should aim to detect this, and I\'ll tweak if necessary"), and said Yes to the settings part being built that way. A Yes here covers every ticket of this goal built that way, so you won\'t be asked again.', options: ['Yes', 'No'] }, day, 'Yes');
    const fifth = ask(FIFTH, FIFTH_Q, '--context', FIFTH_C);
    refused(fifth, NEUTRAL(P), 'the fifth ask');
    assert.doesNotMatch(fifth.err, /already decided|covers this\)/, 'it claims nothing');
    citable(fifth, K04, P, 'the fifth ask');
    // W1: the same asks with no id in them are stopped through the ticket's own door text
    const reworded = ask(FIFTH, 'This enforces your earlier No when a change lands: which sensors watch production changes only with my logged decision. May it go ahead built that way?');
    refused(reworded, NEUTRAL(P), 'kit-1304 with no id');
    const tune = ask(['--ticket', K18], 'May the signal numbers tune themselves a small step at a time, each step logged?');
    refused(tune, NEUTRAL(P), 'kit-1318 with no id');
    citable(tune, K18, P, 'kit-1318 with no id');
    // a sibling's own Yes is that ticket's alone; the goal's, older than it, still comes through the ticket's door text
    const own04 = door({ id: 'q-20261213-145848131-supervisor', ticket: K04, question: FIFTH_Q, context: FIFTH_C }, 60, 'Yes');
    const sixth = ask(['--ticket', K18], 'May the signal numbers tune themselves, each step logged?', '--context', `Same door you said Yes to for kit-1304 (${own04}).`);
    refused(sixth, NEUTRAL(P), 'naming a sibling\'s');
    bind(K18);
    citable(plan(K18), K18, P, 'the bare refusal');
    bind(K18);
    refused(plan(K18, own04), /was asked for kit-1304-settings-binding, not kit-1318-signal-tune/, 'citing a sibling\'s');
    citable(plan(K18, own04), K18, P, 'the refusal of a sibling\'s');
    citable(plan(K18, X), K18, P, 'the refusal of the first answer');
    ok(plan(K03, own03), 'kit-1303\'s own');
    // F5: a door named directly is never answered for by an older answer tied to it through a third door
    const K20 = ticket('kit-1320-other', 'salience', ['something else']);
    const third = ask(['--ticket', K20], 'May the alerts page say why a signal moved?', '--context', `As with ${own04}.`, '--dry-run');
    assert.equal(third.status, 0, third.err);
    assert.equal(pointsAt(third), null, `F5: the goal's older Yes is not named\n${third.err}`);
  } finally { F.done(); }
});

test('ask refuses nearly the same door, stops neutrally on a named one, lists the goal\'s when none is named', () => {
  const D = doorFixture('door-reask');
  const { goal, feature, ticket, bind, plan, door, ask, refused, ok, pointsAt, pasteable, view, F } = D;
  const citable = citing(D);
  try {
    // a marked pick is the owner's yes too: named with the line the plan and its review carry
    feature('reask', [goal('Retention')]);
    const T1 = ticket('reask-01-a', 'reask', ['the old gate']);
    const pick = door({ ticket: T1, question: 'Retire the old gate and its logs now?', choices: [{ label: 'Yes' }, { label: 'Keep it 30 days', approves: true }, { label: 'No' }] }, 50, 'Keep it 30 days');
    const again = ask(['--ticket', T1], 'Retire the old gate and its logs today?');
    refused(again, /the owner already decided this: .*cite the answer instead, and only if it allows this plan \(--approved /, 'a marked pick');
    citable(again, T1, pick, 'a marked pick');

    // nearly the same question is refused as on main, also on an answer that is another ticket's: never told to cite that one
    const G2 = goal('Invoices');
    feature('inv', [G2]);
    const T2 = ticket('inv-01-a', 'inv', ['the tax column']);
    const T3 = ticket('inv-02-b', 'inv', ['the tax column']);
    const only2 = door({ ticket: T2, goal: G2, question: 'Must exported invoices drop the legacy tax column for good?' }, 48, 'Yes');
    const WIDE = 'Must all exported invoices drop the legacy tax column for good?';
    const wide = ask(['--goal', G2], WIDE);
    refused(wide, new RegExp(`the owner already decided this: ${only2} .*that answer is for ${T2}, so approve-plan takes it for no other plan`), 'the goal\'s, after one ticket\'s');
    assert.equal(pointsAt(wide), null, `and that Yes is not named to cite\n${wide.err}`);
    const Q2 = ok(ask(['--goal', G2], WIDE, '--new-because', 'every ticket needs it'), 'asked for the goal');
    // R6-3 P3: while that re-ask is open, a third is refused, and no command is offered
    const third = ask(['--goal', G2], 'Must all exported invoices drop the legacy tax column for good now?');
    refused(third, new RegExp(`the owner already decided this.*${Q2} asks this one-way door again and is still open: wait`), 'P3: a third while the re-ask is open');
    F.ok(F.old, ['answer', Q2, 'Yes']);

    // R6-1 P1: a different door that mentions the earlier one stops, in neutral words, and --follows gets through
    const del = [['--ticket', T3], 'Are the stored copies in the bucket deleted for good too?', '--context', `After the column (${Q2}), the files themselves.`];
    refused(ask(...del), NEUTRAL(Q2), 'P1');
    const F1 = ok(ask(...del, '--follows', Q2), 'P1: --follows');
    assert.equal(view(F1).follows ?? null, Q2, 'P1: kept on the question');
    // P2: for the goal, and with no --context
    refused(ask(['--goal', G2], `Is the audit table emptied as well?`, '--context', `See ${Q2}.`), NEUTRAL(Q2), 'P2');
    ok(ask(['--goal', G2], 'Is the audit table emptied as well?', '--follows', Q2), 'P2: --follows, no context');
    refused(ask(['--ticket', T3], WIDE, '--context', 'x', '--follows', Q2), /this asks .* again: --new-because/, '--follows is never the same door');
    F.ok(F.old, ['answer', F1, 'No']);
    const still = ask(...[['--ticket', T3], 'May this ticket drop the column as you said?', '--context', `You said Yes (${Q2}).`]);
    refused(still, NEUTRAL(Q2), 'the doors that follow it cancel nothing');
    assert.equal(pointsAt(still), Q2, `ask still names it\n${still.err}`);
    // but F1 is a door asked for T3 itself, answered No: a door its plan touches, so the No stands
    // (on main approve-plan took Q2; per door, Q2 approves only its own door, constitution.md §4 rule B)
    bind(T3, { goal: Q2 });
    refused(plan(T3, Q2), new RegExp(`${F1} .* is the owner's latest word on its one-way door, which ${T3}'s plan touches \\(asked for ${T3}\\); it was answered "No"`), 'the ticket\'s own door answered No stands');

    // the door named directly is preferred to a newer one that only mentions it
    const beside = door({ goal: G2, question: 'Does the importer stop reading old files?', context: `Beside ${Q2}.` }, -2, 'Yes');
    door({ goal: G2, question: 'Are old import runs purged for good?', context: `Beside ${Q2}.` }, -3, 'No');
    assert.equal(pointsAt(ask(['--ticket', T3], 'May this ticket drop the column as you said?', '--context', `You said Yes (${Q2}).`)), Q2, 'F5: the one named');
    assert.equal(view(beside).status, 'answered');

    // a door asked --follows one answered another way is a different decision: its Yes is never offered for that one
    const other = door({ goal: G2, question: 'Do refunds go out by themselves at night?' }, 40, { answer: 'Only small ones, under fifty', choice: null });
    const led = door({ goal: G2, question: 'Is the refund mail sent by the bank?', context: `What ${other} led to.`, follows: other }, 39, 'Yes');
    const refund = ask(['--ticket', T3], 'May this ticket send refunds at night?', '--context', `See ${other}.`, '--dry-run');
    assert.equal(refund.status, 0, refund.err);
    assert.doesNotMatch(refund.err, new RegExp(`--approved ${led}`), 'a door that follows it is not its answer');
    assert.match(refund.err, new RegExp(`The owner answered ${other} .*another way`));

    // F5: with a door named that the owner said Yes to, never one tied to another door beside it
    door({ goal: G2, question: 'May refunds under fifty go out without you?', context: `You said so (${other}).` }, -4, 'Yes');
    const both = ask(['--ticket', T3], 'May this ticket run at night?', '--context', `See ${other} and ${Q2}.`);
    refused(both, NEUTRAL(Q2), 'F5: the one named');
    assert.match(both.err, new RegExp(`This also names ${other}: .* "Only small ones, under fifty", answered another way`), 'the answer given another way is said beside it');
    assert.equal(pointsAt(both), Q2, `F5: the one named\n${both.err}`);
    // F5: nor an answer older than the named door's own
    const older = door({ goal: G2, question: 'Are the paper copies of receipts shredded after a year?' }, 38, 'Yes');
    const sib = door({ ticket: T2, question: 'Are the paper copies of receipts shredded after one year?' }, 37, 'No');
    const shred = ask(['--ticket', T3], 'Does this ticket book the shredding van?', '--context', `See ${sib}.`, '--dry-run');
    assert.equal(shred.status, 0, `F5: an answer older than the named one stops nothing\n${shred.err}`);
    assert.doesNotMatch(shred.err, new RegExp(`If that covers this, cite it: .*${older}`));

    // a door answered another way, asked again and still open: stopped, with --follows as the way on; a long answer is marked cut
    const lone = door({ goal: G2, question: 'Is the archive moved to cold storage by itself?' }, 36, { answer: 'Only in May, after the books are closed. '.repeat(9).trim(), choice: null });
    const anew = door({ goal: G2, question: 'Is the archive moved to cold storage by itself each May?' }, 35);
    const label = [['--ticket', T3], 'Does this ticket print the box labels?', '--context', `See ${lone}.`];
    refused(ask(...label), new RegExp(`The owner is being asked ${anew}: .*wait for their answer\\. This also names ${lone}: ".*" ".*"… \\(cut; questions --id ${lone}\\), answered another way\\. If this is a different decision, ask it with --follows ${lone}`), 'its re-ask is open');
    ok(ask(...label, '--follows', lone), 'its re-ask is open: --follows');

    // asked again and answered No: the older Yes is never named; what the owner said since is
    const named = (...more) => ask(['--ticket', T3], 'Can this ticket remove that column?', '--context', `See ${Q2}.`, ...more);
    const R = ok(ask(['--ticket', T3], 'May this ticket drop the column as you said?', '--context', `You said Yes (${Q2}).`, '--new-because', 'the importer still reads it'), 'asked again with a reason');
    assert.equal(view(R).new_because, 'the importer still reads it');
    refused(named(), new RegExp(`The owner is being asked ${R}: .*wait for their answer\\. If this is a different decision, ask it with --follows ${Q2}`), 'while it is open');
    F.ok(F.old, ['answer', R, 'No']);
    const after = named('--dry-run');
    assert.equal(after.status, 0, after.err);
    assert.equal(pointsAt(after), null, `the older Yes is not named\n${after.err}`);
    assert.match(after.err, new RegExp(`The owner answered ${R} .*another way \\("No"\\): the no stands`), 'the newer answer is said');
    assert.equal(pasteable(after), null, 'a plain no is not asked again');
    bind(T3, { goal: Q2 });
    // R asks Q2's door again (--new-because, naming it) and was answered No: the latest word on that door
    refused(plan(T3, Q2), new RegExp(`no longer the owner's latest word on its one-way door: ${R} `), 'and approve-plan no longer takes the older Yes (it did on main)');

    // W2, website xxix-460 and stacks-426: the ticket's door is text with no id. The goal's agreed doors are listed, never refused on
    const G3 = goal('Lead API');
    feature('lead', [G3]);
    const T4 = ticket('lead-460-enquiry', 'lead', ["OD1 (design §7): each lead's full answers are sent to the other system, kept with no scheduled deletion"]);
    const od1 = door({ goal: G3, question: "Send each lead's full answers to the other system, where every message is kept with no scheduled deletion?", choices: [{ label: 'Yes' }, { label: 'No' }] }, 30, 'Yes');
    const od2 = door({ goal: G3, question: 'Is the old intake sheet frozen on move day?' }, 29, 'No');
    // the owner agreed with a recommendation not to, and with ones to go ahead that open as a no would: all
    // listed, as answers to read, none called a yes
    const kept = door({ goal: G3, question: 'Delete the old lead exports?', recommendation: 'No, keep them' }, 28, 'No, keep them');
    const gone = ['Stop it for good', 'Cancel the contract', 'Revert to the old schema', 'Delay it to the next release'].map((a, i) => [door({ goal: G3, question: `What becomes of old system ${i}?`, recommendation: a }, 27.9 - i / 10, a), a]);
    // a picked recommendation that is not Yes, nor marked "approves", is no yes (constitution.md §4 rule B):
    // the owner's no is said as one that stands, never offered to cite (on main it was offered)
    const keep = ask(['--ticket', T4], 'Does this ticket empty the export folder?', '--context', `See ${kept}.`);
    ok(keep, 'the ask is only warned');
    assert.match(keep.err, new RegExp(`The owner answered ${kept} "Delete the old lead exports\\?" another way \\("No, keep them"\\)`), 'the warning quotes the no');
    refused(ask(['--goal', G3], 'Delete the old lead exports now?'), new RegExp(`the owner already decided this: ${kept} .*"No, keep them".*another way`), 'the near-same no');
    const listed = new RegExp(`the owner answered these one-way doors of the same work; read each answer, and cite one only if it allows this plan \\(act --class approve-plan --refs ${T4} .*\\):\\n(  - q-.*\\n)*  - ${od1}: `);
    const bare = plan(T4);
    refused(bare, /lists one-way doors; /, 'W2: the bare refusal');
    assert.match(bare.err, listed, 'W2: the goal\'s Yes is listed');
    const fresh = ask(['--ticket', T4], 'May this ticket post the brief and its links as the visitor sends it?');
    ok(fresh, 'W2: ask is only warned');
    assert.match(fresh.err, listed, 'W2: with the same list');
    // a picked recommendation is a yes only when it is Yes or marked "approves": these are never listed (on main they were)
    for (const [id, a] of [[kept, 'No, keep them'], ...gone]) for (const r of [bare, fresh]) assert.doesNotMatch(r.err, new RegExp(`\\n  - ${id}: `), `W2: a picked recommendation is no yes: ${a}`);
    assert.doesNotMatch(`${bare.err}${fresh.err}`, new RegExp(`${od2}|said yes`, 'i'), 'W2: never one answered another way, and none is called a yes');
    // a door asked with no recommendation, which approve-plan takes: read it, then cite it
    const open = door({ goal: G3, question: 'Where do the lead files live after the move?', recommendation: undefined }, 27, { answer: 'In the shared drive', choice: null });
    const moved = ask(['--goal', G3], 'Where do the lead files live after the big move?');
    refused(moved, new RegExp(`the owner already decided this: ${open} `), 'no recommendation');
    bind(T4, { goal: open });
    // words alone are no yes, recommendation or not (constitution.md §4 rule B; on main approve-plan took it)
    refused(plan(T4, open), /nor a plain Yes/, 'no recommendation: words alone approve nothing');
    bind(T4, { goal: od1 });
    ok(plan(T4, od1), 'W2: and it is accepted');
  } finally { F.done(); }
});

test('a goal with more agreed doors than the list shows: every one is still named, the ones like the question first', () => {
  const D = doorFixture('door-many');
  const { goal, feature, ticket, plan, door, ask, refused, F } = D;
  try {
    const G = goal('Billing move');
    feature('bill', [G]);
    const T = ticket('bill-01-sync', 'bill', ['the lead answers reach the billing system']);
    // the go-ahead, then eight newer agreed answers (a picked "No, keep them" is no yes now, constitution.md §4 rule B: a bare Yes is)
    const yes = door({ goal: G, question: "Send each lead's full answers to the billing system, where every message is kept with no scheduled deletion?" }, 40, 'Yes');
    const nos = ['invoice', 'receipt', 'refund', 'coupon', 'payout', 'tax', 'ledger', 'audit'].map((w, i) => door({ goal: G, question: `Keep the old ${w} exports?` }, 30 - i, 'Yes'));
    const rows = (err) => [...err.matchAll(/\n {2}- (q-\S+): /g)].map((m) => m[1]);
    const more = (err) => /\n {2}- and (\d+) more, each one's question and answer in questions --id <id>: (.+)$/m.exec(err);
    // approve-plan: the newest in full, the rest by id
    const bare = plan(T);
    refused(bare, /lists one-way doors; /, 'the bare refusal');
    assert.deepEqual(rows(bare.err), [...nos].reverse(), `the eight newest in full\n${bare.err}`);
    assert.deepEqual(more(bare.err)?.slice(1), ['1', yes], `and the go-ahead by id\n${bare.err}`);
    // ask: the door like the question first, in full
    const asked = ask(['--ticket', T], "May this ticket send each lead's full answers to the billing system as they arrive?", '--dry-run');
    assert.equal(asked.status, 0, asked.err);
    const listed = rows(asked.err);
    assert.equal(listed[0], yes, `the door like the question comes first\n${asked.err}`);
    assert.deepEqual([...listed.slice(1)].sort(), [...nos].reverse().slice(0, 7).sort(), 'then the newest');
    assert.deepEqual(more(asked.err)?.slice(1), ['1', nos[0]], 'and the oldest by id');
    for (const id of [yes, ...nos]) assert.equal(asked.err.split(id).length - 1, 1, `${id} is named once: ${asked.err}`);
  } finally { F.done(); }
});
