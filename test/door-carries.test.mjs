// A one-way door the owner answered with another branch than the recommendation: the plan built on
// their answer is approved by carrying it out (act --carries "<their words>"), never by asking again
// (constitution.md §4). Only the owner's own answer, their latest on that door, for the ticket's door
// (or a goal's), their own words quoted verbatim (never a choice label), the same quote in the plan and
// the main-track approving review of the plan as committed now. A bare decline rescopes the ticket.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { firstId, RATE, SUP } from './lib/answer-words-fixture.mjs';
import { ASKS, doorFixture, OWN, PART, QUOTE, WORDS, YN } from './lib/door-fixture.mjs';

test('a door answer that took another branch is carried out once, with the owner\'s own words; nothing else widens', () => {
  const { F, old, g, ticket, ask, lastAsk, no, bind, touch, plan, logDir, hand, refused, pasteD } = doorFixture('door-carries');
  try {
    // the real case: the owner said No in their own words; the plan built on it, through its decision
    const A = ticket('api-01-sensors');
    const QA = ask(A);
    no(QA);
    // every refusal offers the honest ways on: (a) carry it out, with the exact form, (b) rescope; never "declined"
    const WAYS = (q, t) => new RegExp(`Its ways on: \\(a\\) carry out their words: act --class approve-plan --refs ${t} --approved ${q} --carries .*\\(b\\) re-plan ${t} without the door \\(ticket set ${t} .*\\), or drop it`);
    refused(plan(A, QA), WAYS(QA, A), 'without --carries, the refusal names the ways on');
    assert.doesNotMatch(plan(A, QA).err, /declined|no words of their own/, 'the owner typed words: never "declined"');
    // DS-5: without --approved, the refusal names the answered door and the exact form
    refused(F.run(old, ['act', '--class', 'approve-plan', '--refs', A, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP), new RegExp(`${A} lists one-way doors, and ${QA} was answered .*${WAYS(QA, A).source}`), 'no --approved names the answer and the form, with --refs');
    refused(plan(A, QA, '--carries', 'You should aim to guess this'), /is not the owner's own words .*quote what they wrote, verbatim/, 'a quote not in the answer');
    refused(plan(A, QA, '--carries', OWN), new RegExp(`--carries "${OWN}" is the label they picked; only the owner's own words are carried`), 'the label beside their words is never carried');
    refused(plan(A, QA, '--carries', 'You should aim'), /is part of the owner's words: quote all of them/, 'a short part of their words');
    // authority final round 4, F-2: a whole sentence is a part too: all of their words, or nothing
    refused(plan(A, QA, '--carries', PART), /is part of the owner's words: quote all of them/, 'F-2: a whole sentence of theirs');
    // asking the same door again is refused, and names the way to carry the answer out
    refused(F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', A, '--question', ASKS[0], '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP), WAYS(QA, A), 'a re-ask of a settled answer is refused, naming the same ways on as act');
    // a choice label is never the owner's words: "No" is the label they picked, beside their words
    refused(plan(A, QA, '--carries', 'Yes: only my marked sensors count'), /is not the owner's own words/, 'the recommendation\'s label');
    // P1: a plan still on the recommendation the owner said no to, approved by quoting any of their words
    bind(A, { tldr: "only the owner's hand-marked sensors count" });
    refused(plan(A, QA, '--carries', QUOTE), new RegExp(`plan does not say it carries out ${QA}`), 'P1: the plan names no carried answer');
    // the plan says it, the review doesn't; the review says other words; the plan says other words
    bind(A, { plan: [QA, QUOTE] });
    refused(plan(A, QA, '--carries', QUOTE), new RegExp(`latest approving plan review .*does not say the plan carries out ${QA}`), 'the review line missing');
    bind(A, { plan: [QA, QUOTE], review: [QA, 'be as intelligent and autonomous as possible'] });
    refused(plan(A, QA, '--carries', QUOTE), /latest approving plan review carries out .* quoting "be as intelligent and autonomous as possible", not the --carries words/, 'the review quotes other words');
    bind(A, { plan: [QA, 'be as intelligent and autonomous as possible'], review: [QA, QUOTE] });
    refused(plan(A, QA, '--carries', QUOTE), /plan carries out .* quoting "be as intelligent and autonomous as possible", not the --carries words/, 'the plan quotes other words');
    bind(A, { plan: [QA, QUOTE], review: [QA, QUOTE] });
    const d = firstId(F.ok(old, ['decide', '--class', 'approve-plan', '--approved', QA, '--refs', A, '--', 'approve the plan built on the owner\'s No'], SUP));
    const act = F.run(old, ['act', '--class', 'approve-plan', '--decision', d, '--no-selfcheck', 'a test fixture: no worker draft to check', '--carries', `  ${QUOTE}  `, '--', 'plan ok'], SUP);
    assert.equal(act.status, 0, act.err);
    const aid = firstId(act.out);
    assert.match(F.ok(old, ['log', '--id', aid]), new RegExp(`carried out the owner's answer: "${QUOTE.slice(0, 80)}.* \\(their whole answer then: "${OWN} — You should aim`), 'log shows the quote, and the whole answer beside it');
    assert.equal(JSON.parse(F.ok(old, ['log', '--id', aid, '--json']))[0].carries, QUOTE, 'the act records the quote, trimmed');
    const lc = F.run(old, ['log-check']);
    assert.equal(lc.status, 0, `log-check passes with the carried act: ${lc.out}\n${lc.err}`);
    // a revised plan for the same ticket cites it again, never re-asks
    const again = plan(A, QA, '--carries', QUOTE);
    assert.equal(again.status, 0, `a re-approval on the same ticket: ${again.err}`);
    // --carries on a door that took the recommendation is refused, not dropped (below, R)

    // (c) through a decision as well: a quote not in the answer
    const B = ticket('api-02-sensors');
    const QB = ask(B);
    no(QB);
    const db = firstId(F.ok(old, ['decide', '--class', 'approve-plan', '--approved', QB, '--refs', B, '--', 'approve'], SUP));
    refused(F.run(old, ['act', '--decision', db, '--no-selfcheck', 'a test fixture: no worker draft to check', '--carries', 'only the hand-marked sensors count', '--', 'ok'], SUP), /is not the owner's own words/, 'a decision\'s act quotes the answer too');

    // (b) an answer for another ticket's door never covers this one, carried out or not: a split re-plans its parent
    const C = ticket('api-03-sensors');
    bind(C, { plan: [QB, QUOTE], review: [QB, QUOTE] });
    refused(plan(C, QB, '--carries', QUOTE), new RegExp(`${QB} was asked for ${B}, not ${C}`), 'an answer to another ticket');
    bind(C, { plan: [QA, QUOTE], review: [QA, QUOTE] });
    refused(plan(C, QA, '--carries', QUOTE), new RegExp(`${QA} was asked for ${A}, not ${C}.*re-plan ${A}, never ask the owner again`), 'another ticket on a carried answer');

    // DR-F1: the review is of the plan committed now, on the main plan track
    const S = ticket('api-11-sensors');
    const QS = ask(S);
    no(QS);
    bind(S, { plan: [QS, QUOTE], review: [QS, QUOTE] });
    touch(S);
    refused(plan(S, QS, '--carries', QUOTE), /the plan changed since plan-1\.md reviewed it/, 'a review of an earlier plan');
    bind(S, { plan: [QS, QUOTE], review: [QS, QUOTE], file: 'plan-1a.md' });
    bind(S, { plan: [QS, QUOTE], review: [QS, QUOTE], file: 'plan-2.md', verdict: 'CHANGES' });
    refused(plan(S, QS, '--carries', QUOTE), /latest plan review on api-11-sensors's main track .* is plan-2\.md, CHANGES/, 'a side track\'s APPROVE under a newer main-track CHANGES');
    bind(S, { plan: [QS, QUOTE], review: [QS, QUOTE], file: 'plan-3.md' });
    const sOk = plan(S, QS, '--carries', QUOTE);
    assert.equal(sOk.status, 0, `the main track's latest pass approves the plan as it is now: ${sOk.err}`);
    // DY F1: a ruling added under ## Rulings is the same plan; any other change is not
    const sw = path.join(old, '.worktrees', S);
    fs.appendFileSync(path.join(sw, 'docs/devteam/project/tickets', S, 'plan.md'), '\n## Rulings\n\n- R1: the supervisor ruled the sensor list lives in settings.md\n');
    g(['commit', '-qam', `${S}: a ruling`], sw);
    const sRul = plan(S, QS, '--carries', QUOTE);
    assert.equal(sRul.status, 0, `a ruling under ## Rulings is the same plan: ${sRul.err}`);
    // DX F3: plan-4.md and plan-04.md are one pass, and its CHANGES stands
    bind(S, { plan: [QS, QUOTE], review: [QS, QUOTE], file: 'plan-4.md' });
    bind(S, { plan: [QS, QUOTE], review: [QS, QUOTE], file: 'plan-04.md', verdict: 'CHANGES' });
    refused(plan(S, QS, '--carries', QUOTE), /main track .* is plan-04\.md, CHANGES/, 'a CHANGES file for the same pass stands');
    bind(S, { plan: [QS, QUOTE], review: [QS, QUOTE], file: 'plan-05.md' });
    bind(S, { plan: [QS, QUOTE], review: [QS, QUOTE], file: 'plan-5.md', verdict: 'CHANGES' });
    refused(plan(S, QS, '--carries', QUOTE), /main track .* is plan-5\.md, CHANGES/, 'in either file order');

    // a label picked alone, whatever it says: no words to carry, so only the re-plan is offered, in neutral words
    const X = ticket('api-12-sensors');
    const QX = ask(X);
    F.ok(old, ['answer', QX, '--choice', 'No']);
    const REPLAN = (q, t) => new RegExp(`${q} was answered "[^"]*" \\(whole: questions --id ${q} --json\\), not its recommendation .*Its ways on: \\(b\\) re-plan ${t} without the door \\(ticket set ${t} --json '\\{"one_way_doors": \\[<its other doors, as they are>\\]\\}', then a new plan whose approving review on its main track says "- One-way door ${q}: not in this plan — <one line why>"\\), or drop it`);
    const NEUTRAL = (r) => assert.doesNotMatch(r.err, /declin|no words|\(a\) carry|\(d\)/, 'neutral, and only the re-plan');
    refused(plan(X, QX), REPLAN(QX, X), 'no --carries');
    NEUTRAL(plan(X, QX));
    refused(plan(X, QX, '--carries', 'No'), /--carries "No" is the label they picked; only the owner's own words are carried \(they typed none\)/, 'the label');
    refused(F.run(old, ['act', '--class', 'approve-plan', '--refs', X, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP), new RegExp(`${X} lists one-way doors, and ${REPLAN(QX, X).source}`), 'without --approved');
    // F1: asking an answered door again always needs --new-because
    refused(F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', X, '--question', lastAsk(), '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP), /--new-because/, 'a re-ask');
    // EQ-F2: (b) is checked: the door dropped, the plan's approving review says why it is not in this plan
    F.ok(old, ['ticket', 'set', X, '--json', JSON.stringify({ one_way_doors: [] })], SUP);
    const planX = () => F.run(old, ['act', '--class', 'approve-plan', '--refs', X, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP);
    bind(X, { tldr: 'only the owner-marked sensors count, as recommended' });
    refused(planX(), new RegExp(`${X} must account for ${QX}, which the owner answered "No" .*: plan-1\\.md approves the plan only by saying .*"- One-way door ${QX}: not in this plan — <one line why>"`), '(b) without the line');
    bind(X, { tldr: 'detect production sensors from the deploy config, no door', notIn: [QA, 'the sensor list is out of scope'] });
    refused(planX(), new RegExp(`plan-1\\.md says ${QA} is not in this plan, but ${QA} is not a one-way door of ${X} \\(or of its goals\\) the owner answered another way`), 'a line naming another question');
    bind(X, { tldr: 'detect production sensors from the deploy config, no door', notIn: [QX, 'the sensor list is out of scope'] });
    touch(X);
    refused(planX(), /the plan changed since plan-1\.md reviewed it/, 'the line on an earlier plan');
    bind(X, { tldr: 'detect production sensors from the deploy config, no door', notIn: [QX, 'the sensor list is out of scope'], verdict: 'CHANGES' });
    refused(planX(), new RegExp(`the latest plan review on its main track \\(reviews/plan-<n>\\.md on ticket/${X}\\) is plan-1\\.md, CHANGES`), 'the line on a CHANGES review');
    bind(X, { tldr: 'detect production sensors from the deploy config, no door', notIn: [QX, 'the sensor list is out of scope'] });
    const xOk = planX();
    assert.equal(xOk.status, 0, `the re-planned ticket, its review saying why: ${xOk.err}`);
    const xAct = JSON.parse(F.ok(old, ['log', '--id', firstId(xOk.out), '--json']))[0];
    assert.deepEqual(xAct.not_in_plan, [{ id: QX, why: 'the sensor list is out of scope' }], 'the act records it');
    // a door answered as recommended, or by a marked pick, then dropped: no line needed
    const dropOk = (id, q, label, why) => {
      F.ok(old, ['answer', q, '--choice', label]);
      F.ok(old, ['ticket', 'set', id, '--json', JSON.stringify({ one_way_doors: [] })], SUP);
      bind(id, { tldr: 'batch the sensor alerts' });
      const r = F.run(old, ['act', '--class', 'approve-plan', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP);
      assert.equal(r.status, 0, `${why}: ${r.err}`);
    };
    const BCH = JSON.stringify([{ label: 'Yes: batch them' }, { label: 'Digest them daily', approves: true }, { label: 'No' }]);
    const AG = ticket('api-28-sensors');
    const QAG = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', AG, '--question', 'Are sensor alerts batched into one page per hour?', '--choices', BCH, '--recommendation', 'Yes: batch them', ...RATE], SUP));
    dropOk(AG, QAG, 'Yes: batch them', 'an agreed door dropped needs no line');
    const PK = ticket('api-29-sensors');
    const QPK = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', PK, '--question', 'Are sensor alerts digested once per day instead?', '--choices', BCH, '--recommendation', 'Yes: batch them', ...RATE], SUP));
    dropOk(PK, QPK, 'Digest them daily', 'a marked pick dropped needs no line');

    // F3: a label is carried only as a pick of the recommendation or of a choice marked "approves": true,
    // with no words; any other label, marked false, unmarked or declining, is never carried nor offered
    const LONG = JSON.stringify([{ label: 'Yes: only my marked sensors count' }, { label: 'Not now: park this until next quarter' }, { label: 'Detect them from the deploy config instead', approves: false }]);
    const askLong = (id, q) => firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', id, '--question', q, '--choices', LONG, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
    const Z = ticket('api-14-sensors');
    const QZ = askLong(Z, 'Does alert routing wait for a hand-kept sensor list?');
    F.ok(old, ['answer', QZ, '--choice', 'Detect them from the deploy config instead']);
    bind(Z, { plan: [QZ, 'Detect them from the deploy config instead'], review: [QZ, 'Detect them from the deploy config instead'] });
    refused(plan(Z, QZ, '--carries', 'Detect them from the deploy config instead'), /is the label they picked; only the owner's own words are carried/, 'a label marked approves: false');
    refused(plan(Z, QZ), REPLAN(QZ, Z), 'an approves: false pick is offered the re-plan');
    // (approves: false is not kept, so it reads as unmarked: (d) is offered, never (a))
    assert.doesNotMatch(plan(Z, QZ).err, /declin|no words|\(a\) carry/, 'neutral, and no carry');
    assert.match(plan(Z, QZ).err, /\(d\) the kit can't read a way to build in their answer, and it isn't a plain no: ask once more/, 'their pick may be asked once more, as the recommendation');
    assert.doesNotMatch(plan(Z, QZ).err, /carries "<?Detect/, 'the label is never offered to carry');
    refused(F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', Z, '--question', 'Does alert routing wait for a hand-kept sensor list?', '--choices', LONG, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP), /--new-because/, 'and is not asked again without --new-because');
    // an unmarked concrete label ("No editor"), keyed or on an older line, is not carried either
    const NE = ticket('api-17-sensors');
    const QNE = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', NE, '--question', 'Which editor do members get for the sensor notes page?', '--choices', JSON.stringify([{ label: 'The rich editor' }, { label: 'No editor', approves: false }]), '--recommendation', 'The rich editor', ...RATE], SUP));
    F.ok(old, ['answer', QNE, '--choice', 'No editor']);
    bind(NE, { plan: [QNE, 'No editor'], review: [QNE, 'No editor'] });
    refused(plan(NE, QNE, '--carries', 'No editor'), /is the label they picked/, 'F3: "No editor", marked false');
    NEUTRAL(plan(NE, QNE));
    const OY = ticket('api-18-sensors');
    const QOY = hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: OY, question: 'Who may invite members to the sensor workspace?', recommendation: 'Any member invites', choices: [{ label: 'Any member invites' }, { label: 'Only you invite' }] }, 40000);
    hand('owner', { type: 'question', op: 'set', id: QOY, answer: 'Only you invite' }, 30000);
    bind(OY, { plan: [QOY, 'Only you invite'], review: [QOY, 'Only you invite'] });
    refused(plan(OY, QOY, '--carries', 'Only you invite'), /is the label they picked/, 'an unmarked label on an older answer line');
    // works final F2: their unmarked pick, not a no: asked once more with --new-because, it can approve
    // works I1 (round 4): their unmarked pick, not a no: (d), pasted exactly as printed, asks once more
    const oyD = pasteD(plan(OY, QOY), '(d) for an unmarked pick');
    const oyQ = JSON.parse(F.ok(old, ['questions', '--id', oyD.id, '--json']))[0];
    assert.equal(oyQ.recommendation, 'Only you invite', 'their pick, as the recommendation');
    assert.equal(oyQ.new_because, 'the kit could not read a way to build in your words', 'the owner reads why');
    // works I1: asked as (c) says, ask marks no other choice for the supervisor: each is marked, true or false
    const askOY = (choices) => F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', OY, '--question', 'Who may invite members to the sensor workspace?', '--new-because', 'their pick was not marked approves', '--choices', JSON.stringify(choices), '--recommendation', 'Only you invite', ...RATE], SUP);
    refused(askOY([{ label: 'Only you invite' }, { label: 'Any member invites' }]), /"Any member invites".*"approves":true.*"approves":false/s, 'I1: an alternative left unmarked is refused');
    const oyOk = askOY([{ label: 'Only you invite' }, { label: 'Any member invites', approves: false }]);
    assert.equal(oyOk.status, 0, `I1: (c) as printed, each other choice marked: ${oyOk.err}`);
    // F2: a label with words beside it is never carried as a label; the words are what is carried
    const KD = ticket('api-15-sensors');
    const KDQ = 'How long are raw sensor readings kept?';
    const QKD = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', KD, '--question', KDQ, '--choices', JSON.stringify([{ label: 'Keep it 7 days' }, { label: 'Keep it 30 days', approves: true }]), '--recommendation', 'Keep it 7 days', ...RATE], SUP));
    F.ok(old, ['answer', QKD, 'actually, keep raw readings for 3 days only', '--choice', 'Keep it 30 days']);
    bind(KD, { plan: [QKD, 'Keep it 30 days'], review: [QKD, 'Keep it 30 days'], pick: [QKD, 'Keep it 30 days'] });
    refused(plan(KD, QKD, '--carries', 'Keep it 30 days'), /is the label they picked; only the owner's own words are carried \("actually, keep raw readings for 3 days only"\)/, 'F2 keyed: the label beside words that take it back');
    refused(plan(KD, QKD), WAYS(QKD, KD), 'F2: a marked pick with words beside it is read as words');
    const KF = ticket('api-16-sensors');
    const QKF = hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: KF, question: KDQ, recommendation: 'Keep it 7 days', choices: [{ label: 'Keep it 7 days' }, { label: 'Keep it 30 days', approves: true }] }, 40000);
    hand('owner', { type: 'question', op: 'set', id: QKF, answer: 'Keep it 30 days — actually, keep raw readings for 3 days only' }, 30000);
    bind(KF, { plan: [QKF, 'Keep it 30 days'], review: [QKF, 'Keep it 30 days'] });
    refused(plan(KF, QKF, '--carries', 'Keep it 30 days'), /is the label they picked/, 'F2 as free text');
    bind(KF, { plan: [QKF, 'actually, keep raw readings for 3 days only'], review: [QKF, 'actually, keep raw readings for 3 days only'] });
    const kf = plan(KF, QKF, '--carries', 'actually, keep raw readings for 3 days only');
    assert.equal(kf.status, 0, `their words, verbatim, carry: ${kf.err}`);
    // authority A3 (round 5): a declining pick is never carried, whatever words are beside it: (d) asks once
    // more, their words shown and their way recommended; their later Yes is the authority
    const V = ticket('api-13-sensors');
    const QV = askLong(V, 'Is the sensor list frozen until the owner signs off each entry?');
    F.ok(old, ['answer', QV, 'go ahead and detect the sensors yourself', '--choice', 'Not now: park this until next quarter']);
    bind(V, { plan: [QV, 'go ahead and detect the sensors yourself'], review: [QV, 'go ahead and detect the sensors yourself'] });
    refused(plan(V, QV, '--carries', 'go ahead and detect the sensors yourself'), new RegExp(`${QV}'s answer is their pick of "Not now: park this until next quarter", a choice that declines: a declining pick is never carried`), 'A3: words beside a declining pick');
    assert.doesNotMatch(plan(V, QV).err, /\(a\) carry/, 'A3: no carry offered');
    const vD = pasteD(plan(V, QV), 'A3: (d) for a declining pick with words');
    const vQ = JSON.parse(F.ok(old, ['questions', '--id', vD.id, '--json']))[0];
    assert.equal(vQ.recommendation, 'Go ahead as you said', 'A3: their way, recommended');
    assert.ok(vQ.choices.find((c) => c.label === 'Go ahead as you said').detail.includes('go ahead and detect the sensors yourself'), 'A3: their words beside it');

    // EQ-F1: an older door with options, not choices: its labels are the options, as questionView reads them
    const OP = ticket('api-26-sensors');
    const OPQ = 'Which linters does CI run on every pull request?';
    const QOP = hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: OP, question: OPQ, recommendation: 'add all eight', options: ['add all eight', 'add only rubocop and brakeman for now', 'no'] }, 40000);
    hand('owner', { type: 'question', op: 'set', id: QOP, answer: 'add only rubocop and brakeman for now — actually, run all eight from January onwards' }, 30000);
    bind(OP, { plan: [QOP, 'add only rubocop and brakeman for now'], review: [QOP, 'add only rubocop and brakeman for now'] });
    refused(plan(OP, QOP, '--carries', 'add only rubocop and brakeman for now'), /is the label they picked; only the owner's own words are carried \("actually, run all eight from January onwards"\)/, 'an option label beside words');
    bind(OP, { plan: [QOP, 'actually, run all eight from January onwards'], review: [QOP, 'actually, run all eight from January onwards'] });
    const op = plan(OP, QOP, '--carries', 'actually, run all eight from January onwards');
    assert.equal(op.status, 0, `the words beside an option carry: ${op.err}`);
    const ON = ticket('api-27-sensors');
    const QON = hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: ON, question: OPQ, recommendation: 'add all eight', options: ['add all eight', 'add only rubocop and brakeman for now', 'no'] }, 40000);
    hand('owner', { type: 'question', op: 'set', id: QON, answer: 'no' }, 30000);
    bind(ON, { plan: [QON, 'no'], review: [QON, 'no'] });
    refused(plan(ON, QON, '--carries', 'no'), /--carries "no" is the label they picked; only the owner's own words are carried \(they typed none\)/, 'a bare "no" option');
    refused(plan(ON, QON), REPLAN(QON, ON), 'a bare option: only the re-plan');
    // EQ-M1: a quote is whole words, never cut inside one
    refused(plan(A, QA, '--carries', 'ou should aim to detect thi'), /is part of the owner's words: quote all of them/, 'a quote cut inside words');

    // DX F1: a short instruction is carried in full
    const SQ = ticket('api-19-sensors');
    const QSQ = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', SQ, '--question', 'Does the sensor store move to Postgres this quarter?', '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
    F.ok(old, ['answer', QSQ, 'Use SQLite instead. Why would we ever need Postgres here?', '--choice', OWN]);
    refused(plan(SQ, QSQ), WAYS(QSQ, SQ), 'a short instruction is offered to carry');
    assert.doesNotMatch(plan(SQ, QSQ).err, /declin|no words|\(d\)/, 'neutral');
    // F1: words that ask something back, or wait on something, are not read: no re-ask without --new-because
    refused(F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', SQ, '--question', 'Does the sensor store move to Postgres this quarter?', '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP), /--new-because/, 'F1: a question in the answer');
    bind(SQ, { plan: [QSQ, 'Use SQLite instead. Why would we ever need Postgres here?'], review: [QSQ, 'Use SQLite instead. Why would we ever need Postgres here?'] });
    const sq = plan(SQ, QSQ, '--carries', 'Use SQLite instead. Why would we ever need Postgres here?');
    assert.equal(sq.status, 0, `the whole of their words carries: ${sq.err}`);
    for (const [i, said] of [['24', 'Detect the sensors yourself unless I have already marked one by hand'], ['25', 'Not yet']].entries()) {
      const T2 = ticket(`api-${said[0]}-sensors`);
      const Q2 = `Do sensor alerts page the client contact directly (${i})?`;
      const q2 = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', T2, '--question', Q2, '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
      F.ok(old, ['answer', q2, said[1], '--choice', OWN]);
      // devteam-dev review 1, F1: "Not yet" says no way to build: only the re-plan
      refused(plan(T2, q2), said[1] === 'Not yet' ? REPLAN(q2, T2) : WAYS(q2, T2), `F1 "${said[1]}": carry or re-plan`);
      if (said[1] === 'Not yet') {
        NEUTRAL(plan(T2, q2));
        bind(T2, { plan: [q2, 'Not yet'], review: [q2, 'Not yet'] });
        refused(plan(T2, q2, '--carries', 'Not yet'), /--carries "Not yet": the kit can't read a way to build in it/, 'a deferral is never carried');
      }
      refused(F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', T2, '--question', Q2, '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP), /--new-because/, `F1 "${said[1]}": no re-ask`);
    }

    // (a) only the owner's own answer: one recorded from chat, one to an older wording, a default
    const D = ticket('api-04-sensors');
    const chat = ask(D);
    hand('owner', { type: 'question', op: 'set', id: chat, answer: `No — ${WORDS}`, choice: 'No', channel: 'chat', said: WORDS }, 0);
    refused(plan(D, chat, '--carries', QUOTE), /is not the owner's own answer/, 'an answer recorded from chat');
    assert.doesNotMatch(plan(D, chat).err, /\(a\) carry/, 'an answer from chat is not offered to carry');
    const E = ticket('api-05-sensors');
    const old2 = ask(E);
    hand('owner', { type: 'question', op: 'set', id: old2, answer: `No — ${WORDS}`, choice: 'No', question_hash: '0'.repeat(64) }, 0);
    refused(plan(E, old2, '--carries', QUOTE), /not an answered question|not answered by the owner/, 'an answer to an older wording');
    const G = ticket('api-06-sensors');
    const dq = ask(G);
    hand('supervisor', { type: 'question', op: 'set', id: dq, status: 'defaulted' }, 0);
    refused(plan(G, dq, '--carries', QUOTE), /not an answered question|never a default/, 'a default');
    const W = ticket('api-07-sensors');
    const wq = ask(W);
    F.ok(old, ['withdraw', wq, '--reason', 'asked in error, the test withdraws it'], SUP);
    refused(plan(W, wq, '--carries', QUOTE), /not an answered question/, 'a withdrawn question');

    // the owner's latest word on the door counts: a door asked again after the answer
    const H = ticket('api-08-sensors');
    const h1 = ask(H);
    no(h1);
    const qtext = JSON.parse(F.ok(old, ['questions', '--id', h1, '--json']))[0].question;
    hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: H, question: `${qtext} `, recommendation: 'Yes: only my marked sensors count', choices: JSON.parse(YN) }, -1000);
    refused(plan(H, h1, '--carries', QUOTE), /asked again after/, 'a re-asked door');

    // --carries is only for an approve-plan citing a door answer
    refused(F.run(old, ['act', '--class', 'approve-spec', '--refs', H, '--no-selfcheck', 'a test fixture: no worker draft to check', '--carries', QUOTE, '--', 'ok'], SUP), /--carries goes with an approve-plan act/, 'carries on another class');

    // the recommendation picked alone approves with no --carries, and refuses one
    const R = ticket('api-09-sensors');
    const QR = ask(R);
    F.ok(old, ['answer', QR, '--choice', 'Yes: only my marked sensors count']);
    refused(plan(R, QR, '--carries', QUOTE), /answered as recommended .*approves the plan built on the recommendation as it is; leave out --carries/, 'carries on an agreed door');
    const r = plan(R, QR);
    assert.equal(r.status, 0, r.err);
    assert.equal(JSON.parse(F.ok(old, ['log', '--id', firstId(r.out), '--json']))[0].carries, undefined, 'nothing carried');
    // "Yes, but use X": the words beside the recommendation are read as an instruction, and carried
    const RB = ticket('api-23-sensors');
    const QRB = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', RB, '--question', 'Do production sensors come from a list the owner keeps?', '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
    F.ok(old, ['answer', QRB, 'but use the deploy config as the list', '--choice', 'Yes: only my marked sensors count']);
    refused(plan(RB, QRB, '--carries', QUOTE), /answered as recommended, and the words beside it \("but use the deploy config as the list"\) are read as an instruction: --carries quotes them/, 'the words beside the recommendation');
    bind(RB, { plan: [QRB, 'but use the deploy config as the list'], review: [QRB, 'but use the deploy config as the list'] });
    const rb = plan(RB, QRB, '--carries', 'but use the deploy config as the list');
    assert.equal(rb.status, 0, `the instruction beside the recommendation carries: ${rb.err}`);

    // a marked pick names its choice; --carries on it is refused, not dropped
    const K = ticket('api-10-sensors');
    const QK = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', K, '--question', 'Should stale dashboards be removed from the sidebar for every member?', '--choices', JSON.stringify([{ label: 'Yes: remove them' }, { label: 'Archive them instead', approves: true }, { label: 'No' }]), '--recommendation', 'Yes: remove them', ...RATE], SUP));
    F.ok(old, ['answer', QK, '--choice', 'Archive them instead']);
    refused(plan(K, QK, '--carries', 'Archive them instead please'), /a choice it marked "approves".*leave out --carries/, 'carries on a marked pick');
    // works final F3: a pick's review is read as main reads it (any track's latest APPROVE naming it);
    // only the carries and the accounting lines must be a review of the plan as committed now
    bind(K, { pick: [QK, 'Archive them instead'] });
    touch(K);
    const kOk = plan(K, QK);
    assert.equal(kOk.status, 0, `the pick, as main reads it: ${kOk.err}`);

    // devteam-dev review 1, F1: words alone that say no way to build ("Nope."), and words that are a label
    // (authority final R2: a bare "No" typed as words) carry nothing
    for (const [id, said] of [['api-30-sensors', 'Nope.'], ['api-31-sensors', 'No'], ['api-36-sensors', 'Too risky.'], ['api-37-sensors', 'Not right now.']]) {
      const T3 = ticket(id);
      const q3 = ask(T3);
      hand('owner', { type: 'question', op: 'set', id: q3, answer: said, choice: null }, 0);
      bind(T3, { plan: [q3, said], review: [q3, said] });
      refused(plan(T3, q3, '--carries', said), said === 'No' ? /--carries "No" is the label they picked/ : new RegExp(`--carries "${said.replace('.', '\\.')}": the kit can't read a way to build in it`), `"${said}" in their own words`);
      assert.doesNotMatch(plan(T3, q3).err, /\(a\) carry/, `"${said}": no carry offered`);
    }
    // authority final note: a quote is whole sentences, never a cut that drops what qualifies it
    const NG = ticket('api-32-sensors');
    const qNG = ask(NG);
    F.ok(old, ['answer', qNG, "I don't want you to mark the production sensors yourself without asking me first. Ask me for each one.", '--choice', OWN]);
    bind(NG, { plan: [qNG, 'mark the production sensors yourself without asking me first'], review: [qNG, 'mark the production sensors yourself without asking me first'] });
    refused(plan(NG, qNG, '--carries', 'mark the production sensors yourself without asking me first'), /is part of the owner's words/, 'a fragment that drops the negation');
    bind(NG, { plan: [qNG, 'Ask me for each one.'], review: [qNG, 'Ask me for each one.'] });
    refused(plan(NG, qNG, '--carries', 'Ask me for each one.'), /is part of the owner's words/, 'F-2: a whole sentence that leaves out the declining one');
    const NGW = "I don't want you to mark the production sensors yourself without asking me first. Ask me for each one.";
    bind(NG, { plan: [qNG, NGW], review: [qNG, NGW] });
    const ngOk = plan(NG, qNG, '--carries', NGW);
    assert.equal(ngOk.status, 0, `all their words carry: ${ngOk.err}`);

    // authority final R1: a ticket with two doors, one carried out: the other, answered a bare No, is
    // accounted for in the same review, never passed over
    const TW = ticket('api-33-sensors', 'chores', ['the sensor list', 'the pager rota']);
    const qT1 = ask(TW);
    no(qT1);
    const qT2 = ask(TW);
    F.ok(old, ['answer', qT2, '--choice', 'No']);
    bind(TW, { plan: [qT1, QUOTE], review: [qT1, QUOTE] });
    refused(plan(TW, qT1, '--carries', QUOTE), new RegExp(`${TW} must account for ${qT2}, which the owner answered "No"`), 'R1: the other door, answered a bare No');
    bind(TW, { plan: [qT1, QUOTE], review: [qT1, QUOTE], reviewLines: [`- One-way door ${qT2}: carries "No"`], planLines: [`- One-way door ${qT2}: carries "No"`] });
    refused(plan(TW, qT1, '--carries', QUOTE), /--carries "No" is the label they picked/, 'R1: a bare No is never carried');
    bind(TW, { plan: [qT1, QUOTE], review: [qT1, QUOTE], notIn: [qT2, 'the rota stays as it is'] });
    const twOk = plan(TW, qT1, '--carries', QUOTE);
    assert.equal(twOk.status, 0, `R1: the other door, left out with a why: ${twOk.err}`);
    assert.deepEqual(JSON.parse(F.ok(old, ['log', '--id', firstId(twOk.out), '--json']))[0].not_in_plan, [{ id: qT2, why: 'the rota stays as it is' }], 'and recorded');
    // works final F5: the same with an agreed door cited, and the other door carried out on its own line
    const TA = ticket('api-34-sensors', 'chores', ['the alert router', 'the sensor marks']);
    const qA1 = ask(TA);
    F.ok(old, ['answer', qA1, '--choice', 'Yes: only my marked sensors count']);
    const qA2 = ask(TA);
    no(qA2);
    bind(TA, {});
    refused(plan(TA, qA1), new RegExp(`${TA} must account for ${qA2}`), 'F5: an agreed door cited, the other passed over');
    refused(F.run(old, ['act', '--class', 'approve-plan', '--refs', TA, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP), new RegExp(`${TA} must account for ${qA2}`), 'F5: no --approved');
    bind(TA, { planLines: [`- One-way door ${qA2}: carries "${QUOTE}"`], reviewLines: [`- One-way door ${qA2}: carries "${QUOTE}"`] });
    const taOk = plan(TA, qA1);
    assert.equal(taOk.status, 0, `F5: the other door carried out: ${taOk.err}`);
    assert.deepEqual(JSON.parse(F.ok(old, ['log', '--id', firstId(taOk.out), '--json']))[0].also_carries, [{ id: qA2, quote: QUOTE }], 'recorded as also_carries');
    bind(TA, { planLines: [`- One-way door ${qA2}: carries "${QUOTE}"`], reviewLines: [`- One-way door ${qA2}: carries "be as intelligent and autonomous as possible"`] });
    refused(plan(TA, qA1), /but the plan does not say so with the same words/, 'F5: the plan and review quote the same words');
    // authority final R3: while a re-ask is open, the answer still stands: a re-plan without the door needs its line
    const RQ = ticket('api-35-sensors');
    const qRQ = ask(RQ);
    F.ok(old, ['answer', qRQ, '--choice', 'No']);
    hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: RQ, question: `${lastAsk()} `, recommendation: 'Yes: only my marked sensors count', choices: JSON.parse(YN) }, -1000);
    F.ok(old, ['ticket', 'set', RQ, '--json', JSON.stringify({ one_way_doors: [] })], SUP);
    bind(RQ, { tldr: 'only the owner-marked sensors count' });
    refused(F.run(old, ['act', '--class', 'approve-plan', '--refs', RQ, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP), new RegExp(`${RQ} must account for ${qRQ}`), 'R3: an open re-ask leaves the answer standing');

    // (the hand-written lines above fail log-check on their own; none of the carried acts does)
    const lc2 = F.run(old, ['log-check']);
    assert.doesNotMatch(`${lc2.out}\n${lc2.err}`, /carries/, 'every carried act passes log-check');
    // log-check fails a carries that isn't in its door's answer (a hand-edited act)
    hand('supervisor', { id: 'a-20261211-000000001-supervisor', type: 'act', class: 'approve-plan', what: 'plan ok', rung: 3, refs: [R], reversible: true, approved_by: QR, carries: 'words the owner never wrote here' }, 0);
    hand('supervisor', { id: 'a-20261211-000000002-supervisor', type: 'act', class: 'approve-spec', what: 'spec ok', rung: 3, refs: [R], reversible: true, carries: 'You should aim to detect this' }, 0);
    const lc3 = F.run(old, ['log-check']);
    assert.notEqual(lc3.status, 0, 'a carries not in the answer fails log-check');
    assert.match(`${lc3.out}\n${lc3.err}`, /carries "words the owner never wrote here" on q-\S+: --carries "words the owner never wrote here" is not the owner's own words/);
    assert.match(`${lc3.out}\n${lc3.err}`, /carries is on an approve-plan act only/, 'and one on another class');
    // DX F4: log-check applies act's rule: a declining label carries nothing; only the owner's lines count
    hand('supervisor', { id: 'a-20261211-000000003-supervisor', type: 'act', class: 'approve-plan', what: 'plan ok', rung: 3, refs: [X], reversible: true, approved_by: QX, carries: 'No' }, 0);
    // (a door the owner never answered: an answer line the supervisor wrote never stands behind a carries)
    const QSV = hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: R, question: 'Should the sensor list be mirrored to the staging fleet?', recommendation: 'Yes', choices: [{ label: 'Yes' }, { label: 'No' }] }, 2000);
    hand('supervisor', { type: 'question', op: 'set', id: QSV, answer: 'the supervisor typed these words for the owner', channel: 'chat', said: 'the supervisor typed these words for the owner' }, 1000);
    const later = new Date(Date.now() + 5000).toISOString();
    const A4 = `a-${later.slice(0, 10).replace(/-/g, '')}-${later.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    hand('supervisor', { id: A4, type: 'act', class: 'approve-plan', what: 'plan ok', rung: 3, refs: [R], reversible: true, approved_by: QSV, carries: 'the supervisor typed these words for the owner' }, -5000);
    const lc4 = F.run(old, ['log-check']);
    const lc4s = `${lc4.out}\n${lc4.err}`;
    assert.match(lc4s, /a-20261211-000000003-supervisor: carries "No" on q-\S+: --carries "No" is the label they picked/, 'a label fails log-check');
    assert.match(lc4s, new RegExp(`${A4}: carries "the supervisor typed these words for the owner" on q-\\S+: the owner gave no answer it could quote`), 'words only the supervisor wrote fail log-check');
    // EQ-M3: log-check reads the answer as act does: one recorded from chat, a door asked again before the act
    const later2 = new Date(Date.now() + 6000).toISOString();
    const A5 = `a-${later2.slice(0, 10).replace(/-/g, '')}-${later2.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    hand('supervisor', { id: A5, type: 'act', class: 'approve-plan', what: 'plan ok', rung: 3, refs: [D], reversible: true, approved_by: chat, carries: QUOTE }, -6000);
    const later3 = new Date(Date.now() + 7000).toISOString();
    const A6 = `a-${later3.slice(0, 10).replace(/-/g, '')}-${later3.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    hand('supervisor', { id: A6, type: 'act', class: 'approve-plan', what: 'plan ok', rung: 3, refs: [H], reversible: true, approved_by: h1, carries: QUOTE }, -7000);
    // EQ-F2: not_in_plan naming a question that is not a dropped door of the act's ticket
    const later4 = new Date(Date.now() + 8000).toISOString();
    const A7 = `a-${later4.slice(0, 10).replace(/-/g, '')}-${later4.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    hand('supervisor', { id: A7, type: 'act', class: 'approve-plan', what: 'plan ok', rung: 3, refs: [X], reversible: true, not_in_plan: [{ id: QR, why: 'out of scope' }] }, -8000);
    const L9 = new Date(Date.now() + 9000).toISOString();
    const A8 = `a-${L9.slice(0, 10).replace(/-/g, '')}-${L9.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    hand('supervisor', { id: A8, type: 'act', class: 'approve-plan', what: 'plan ok', rung: 3, refs: [AG], reversible: true, not_in_plan: [{ id: QAG, why: 'out of scope' }] }, -9000);
    const L10 = new Date(Date.now() + 10000).toISOString();
    const A9 = `a-${L10.slice(0, 10).replace(/-/g, '')}-${L10.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    hand('supervisor', { id: A9, type: 'act', class: 'approve-plan', what: 'plan ok', rung: 3, refs: [X], reversible: true, not_in_plan: [{ id: QX, why: '  ' }] }, -10000);
    const L11 = new Date(Date.now() + 11000).toISOString();
    const A10 = `a-${L11.slice(0, 10).replace(/-/g, '')}-${L11.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    hand('supervisor', { id: A10, type: 'act', class: 'approve-spec', what: 'spec ok', rung: 3, refs: [X], reversible: true, not_in_plan: [{ id: QX, why: 'out of scope' }] }, -11000);
    const lc5 = F.run(old, ['log-check']);
    const lc5s = `${lc5.out}\n${lc5.err}`;
    assert.match(lc5s, new RegExp(`${A5}: carries .*is not the owner's own answer on the card or the terminal`), 'log-check: a chat-recorded answer');
    assert.match(lc5s, new RegExp(`${A6}: carries .*the same door was asked again after ${h1}`), 'log-check: a door asked again before the act');
    assert.match(lc5s, new RegExp(`${A7}: not_in_plan names ${QR}, which is not a one-way door of ${X}`), 'log-check: not_in_plan on another ticket\'s door');
    assert.doesNotMatch(lc5s, new RegExp(`${firstId(xOk.out)}:`), 'log-check: the act act wrote for the re-planned ticket passes');
    assert.match(lc5s, new RegExp(`${A8}: not_in_plan names ${QAG}, which the owner had not answered other than as recommended`), 'log-check: an agreed door');
    assert.match(lc5s, new RegExp(`${A9}: not_in_plan on ${QX} gives no why`), 'log-check: no why');
    assert.match(lc5s, /not_in_plan is on an approve-plan act only/, 'log-check: not_in_plan on another class');
    // also_carries: each quote checked against its door's answer at the act's time, and only on approve-plan
    const L12 = new Date(Date.now() + 12000).toISOString();
    const A11 = `a-${L12.slice(0, 10).replace(/-/g, '')}-${L12.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    hand('supervisor', { id: A11, type: 'act', class: 'approve-plan', what: 'plan ok', rung: 3, refs: [TA], reversible: true, approved_by: qA1, also_carries: [{ id: qA2, quote: 'words the owner never wrote here' }] }, -12000);
    const L13 = new Date(Date.now() + 13000).toISOString();
    const A12 = `a-${L13.slice(0, 10).replace(/-/g, '')}-${L13.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    hand('supervisor', { id: A12, type: 'act', class: 'approve-spec', what: 'spec ok', rung: 3, refs: [TA], reversible: true, also_carries: [{ id: qA2, quote: QUOTE }] }, -13000);
    const lc7 = (() => { const r = F.run(old, ['log-check']); return `${r.out}\n${r.err}`; })();
    assert.match(lc7, new RegExp(`${A11}: carries "words the owner never wrote here" on ${qA2}: --carries "words the owner never wrote here" is not the owner's own words`), 'log-check: an also_carries quote not in the answer');
    assert.match(lc7, /also_carries is on an approve-plan act only/, 'log-check: also_carries on another class');
    assert.doesNotMatch(lc7, new RegExp(`${firstId(taOk.out)}:`), 'log-check: the also_carries act wrote passes');

    // DX F7: the log shows the answer that stood when the act was made, not a later one
    hand('owner', { type: 'question', op: 'set', id: QA, answer: 'No — Actually, keep only my marked sensors for now, I changed my mind', choice: 'No' }, -60000);
    assert.match(F.ok(old, ['log', '--id', aid]), new RegExp(`their whole answer then: "${OWN} — You should aim`), 'the answer at the act\'s time');
    // and a door left out stays rightly left out when the owner later takes the recommendation
    hand('owner', { type: 'question', op: 'set', id: QX, answer: 'Yes: only my marked sensors count', choice: 'Yes: only my marked sensors count' }, -60000);
    assert.doesNotMatch((() => { const r = F.run(old, ['log-check']); return `${r.out}\n${r.err}`; })(), new RegExp(`${firstId(xOk.out)}: not_in_plan`), 'a later answer leaves the re-planned act standing');
    // EQ-M3: a door asked again after the act leaves the act standing; a question rewritten after the answer fails it
    const qaText = JSON.parse(F.ok(old, ['questions', '--id', QA, '--json']))[0].question;
    hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: A, question: `${qaText} `, recommendation: 'Yes: only my marked sensors count', choices: JSON.parse(YN) }, -120000);
    assert.doesNotMatch((() => { const r = F.run(old, ['log-check']); return `${r.out}\n${r.err}`; })(), new RegExp(`${aid}: carries`), 'a re-ask after the act leaves it standing');
    for (const f of fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl'))) {
      const file = path.join(logDir, f);
      const lines = fs.readFileSync(file, 'utf8').split('\n').map((l) => { try { const o = JSON.parse(l); return o.id === QSQ && (o.op ?? 'new') === 'new' ? JSON.stringify({ ...o, question: 'Does the sensor store move to Postgres next quarter?' }) : l; } catch { return l; } });
      fs.writeFileSync(file, lines.join('\n'));
    }
    hand('supervisor', { type: 'question', op: 'set', id: QOP, question: 'Which linters does CI run on each pull request?' }, -130000);
    assert.doesNotMatch((() => { const r = F.run(old, ['log-check']); return `${r.out}\n${r.err}`; })(), new RegExp(`${firstId(op.out)}: carries`), 'F6: a question re-worded after the act leaves it standing');
    const lc6 = F.run(old, ['log-check']);
    assert.match(`${lc6.out}\n${lc6.err}`, new RegExp(`${firstId(sq.out)}: carries .*${QSQ} changed after the owner answered it`), 'a question rewritten after the answer');
  } finally { F.done(); }
});
