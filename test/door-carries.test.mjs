// A one-way door the owner answered with another branch than the recommendation: the plan built on
// their answer is approved by carrying it out (act --carries "<their words>"), never by asking again
// (constitution.md §4). Only the owner's own answer, their latest on that door, for the ticket's door
// (or a goal's), their own words quoted verbatim (never a choice label), the same quote in the plan and
// the main-track approving review of the plan as committed now. A bare decline rescopes the ticket.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { firstId, RATE, SUP } from './lib/answer-words-fixture.mjs';
import { line, monoFixture, write } from './lib/kit.mjs';

const YN = JSON.stringify([{ label: 'Yes: only my marked sensors count' }, { label: 'No' }]);
const WORDS = "Don't make it so only my marked sensors count. You should aim to detect this, and I'll tweak if necessary via a shift click; be as intelligent and autonomous as possible";
const QUOTE = 'You should aim to detect this';
// distinct words for each door, so ask's re-ask check never takes one for another
const ASKS = ['Should only you decide which sensors watch production, marking each one?', 'Do checkout alerts page the owner before the on-call engineer?', 'Is the billing database moved to the new region in one cutover?', 'Must exported invoices drop the legacy tax column for good?', 'Will archived workspaces be deleted after the retention window?', 'Can the mobile client stop reading the old session cookie?', 'Does the public API remove the deprecated v1 search endpoint?', 'Should customer uploads move to the cold storage bucket permanently?', 'Is the shared login domain retired once the new one is live?', 'Are nightly report emails stopped for accounts with no logins this year?', 'Does the webhook signer switch to the new key with no overlap?', 'Will guest checkout be removed from the storefront for good?'];

// a fixture project, with the hands each test below works with
function doorFixture(name) {
  const F = monoFixture(name);
  const { old, g } = F;
  let n = 0;
  const ticket = (id, feature = 'chores', doors = ['which sensors watch production']) => {
    F.ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature, component: 'api', kind: feature === 'chores' ? 'chore' : 'build', size: 'S', risk: 'high', serves: feature === 'chores' ? [] : [`${feature.toUpperCase()}-S1`], depends_on: [], touches: [`api/${id}/**`], done_when: ['its suite passes in CI'], notes: 'n', one_way_doors: doors })], SUP);
    const w = path.join(old, '.worktrees', id);
    g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/main'], old);
    const tdir = path.join(w, 'docs/devteam/project/tickets', id);
    write(path.join(tdir, 'spec.md'), '# spec\n');
    write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- detect the production sensors and let the owner tweak them\n\n## T1\n\n- a step\n');
    g(['add', '-A'], w);
    g(['commit', '-qm', `${id}: plan`], w);
    g(['push', '-q', 'origin', `ticket/${id}`], w);
    F.ok(old, ['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'spec ok'], SUP);
    return id;
  };
  const ask = (id) => firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', id, '--question', ASKS[n++], '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
  const no = (q) => F.ok(old, ['answer', q, WORDS, '--choice', 'No']);
  // the plan (and its approving plan review) as committed on the ticket branch: a carries line each, or none
  const bind = (id, { tldr = 'detect the production sensors and let the owner tweak them', plan: pq, review: rq, goal, pick, notIn, file = 'plan-1.md', verdict = 'APPROVE' } = {}) => {
    const w = path.join(old, '.worktrees', id);
    const tdir = path.join(w, 'docs/devteam/project/tickets', id);
    const carry = (qq) => (qq ? `- One-way door ${qq[0]}: carries "${qq[1]}"\n` : '');
    const picked = pick ? `- One-way door ${pick[0]}: ${pick[1]}\n` : '';
    write(path.join(tdir, 'plan.md'), `# plan\n\n## TL;DR\n\n- ${tldr}\n\n## Doors\n\n${carry(pq)}${picked}\n## T1\n\n- a step\n`);
    g(['add', '-A'], w);
    g(['commit', '-q', '--allow-empty', '-m', `${id}: plan`], w);
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: w, encoding: 'utf8' }).trim();
    write(path.join(tdir, 'reviews', file), `# plan review\n\n- Reviewer: reviewer-a\n${carry(rq)}${picked}${notIn ? `- One-way door ${notIn[0]}: not in this plan — ${notIn[1]}\n` : ''}${goal ? `- Goal-level door: ${goal} covers this plan\n` : ''}\nVerdict: ${verdict} ${sha}\n`);
    g(['add', '-A'], w);
    g(['commit', '-q', '--allow-empty', '-m', `${id}: plan review`], w);
  };
  // the plan changed after its review: the review approves an earlier plan
  const touch = (id) => {
    const w = path.join(old, '.worktrees', id);
    fs.appendFileSync(path.join(w, 'docs/devteam/project/tickets', id, 'plan.md'), '\n- one more step, added after the review\n');
    g(['commit', '-qam', `${id}: plan changed`], w);
  };
  const plan = (id, q, ...more) => F.run(old, ['act', '--class', 'approve-plan', '--approved', q, '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', ...more, '--', 'plan ok'], SUP);
  // a line as the kit would have written it agoMs ago (as threadsFixture's hand)
  const logDir = path.join(old, 'docs/devteam/run/log');
  const hand = (by, o, agoMs) => {
    const d = new Date(Date.now() - agoMs);
    const id = o.id ?? `q-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}-${by}`;
    fs.appendFileSync(path.join(logDir, `${by}-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: d.toISOString(), by }));
    return id;
  };
  const refused = (r, re, why) => { assert.notEqual(r.status, 0, `${why}: ${r.out}`); assert.match(r.err, re, why); };
  // the question ask() asked last
  const lastAsk = () => ASKS[n - 1];
  return { F, old, g, ticket, ask, lastAsk, no, bind, touch, plan, logDir, hand, refused };
}

test('a door answer that took another branch is carried out once, with the owner\'s own words; nothing else widens', () => {
  const { F, old, g, ticket, ask, lastAsk, no, bind, touch, plan, logDir, hand, refused } = doorFixture('door-carries');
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
    refused(plan(A, QA, '--carries', 'No'), /--carries "No" is the label they picked; only the owner's own words are carried/, 'the label beside their words is never carried');
    refused(plan(A, QA, '--carries', 'You should aim'), /is part of the owner's words: quote all of them .*or 20 characters or more/, 'a short part of their words');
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
    assert.match(F.ok(old, ['log', '--id', aid]), new RegExp(`carried out the owner's answer: "${QUOTE}" \\(their whole answer then: "No — Don't make it so`), 'log shows the quote, and the whole answer beside it');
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
    const REPLAN = (q, t) => new RegExp(`${q} was answered "[^"]*", not its recommendation .*Its ways on: \\(b\\) re-plan ${t} without the door \\(ticket set ${t} --json '\\{"one_way_doors": \\[\\]\\}', then a new plan whose approving review on its main track says "- One-way door ${q}: not in this plan — <one line why>"\\), or drop it`);
    const NEUTRAL = (r) => assert.doesNotMatch(r.err, /declin|no words|\(a\) carry|\(c\)/, 'neutral, and only the re-plan');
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
    refused(planX(), new RegExp(`${X} no longer lists ${QX}'s one-way door, which the owner answered "No": plan-1\\.md approves the plan without it only by saying why, on the line - One-way door ${QX}: not in this plan — <one line why>`), '(b) without the line');
    bind(X, { tldr: 'detect production sensors from the deploy config, no door', notIn: [QA, 'the sensor list is out of scope'] });
    refused(planX(), new RegExp(`plan-1\\.md says ${QA} is not in this plan, but ${QA} is not a one-way door ${X} dropped`), 'a line naming another question');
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
    refused(plan(Z, QZ), REPLAN(QZ, Z), 'an approves: false pick is offered only the re-plan');
    NEUTRAL(plan(Z, QZ));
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
    // F2: a label with words beside it is never carried as a label; the words are what is carried
    const KD = ticket('api-15-sensors');
    const KDQ = 'How long are raw sensor readings kept?';
    const QKD = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', KD, '--question', KDQ, '--choices', JSON.stringify([{ label: 'Keep it 7 days' }, { label: 'Keep it 30 days', approves: true }]), '--recommendation', 'Keep it 7 days', ...RATE], SUP));
    F.ok(old, ['answer', QKD, 'actually no, do not do this at all', '--choice', 'Keep it 30 days']);
    bind(KD, { plan: [QKD, 'Keep it 30 days'], review: [QKD, 'Keep it 30 days'], pick: [QKD, 'Keep it 30 days'] });
    refused(plan(KD, QKD, '--carries', 'Keep it 30 days'), /is the label they picked; only the owner's own words are carried \("actually no, do not do this at all"\)/, 'F2 keyed: the label beside words that take it back');
    refused(plan(KD, QKD), WAYS(QKD, KD), 'F2: a marked pick with words beside it is read as words');
    const KF = ticket('api-16-sensors');
    const QKF = hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: KF, question: KDQ, recommendation: 'Keep it 7 days', choices: [{ label: 'Keep it 7 days' }, { label: 'Keep it 30 days', approves: true }] }, 40000);
    hand('owner', { type: 'question', op: 'set', id: QKF, answer: 'Keep it 30 days — actually no, do not do this at all' }, 30000);
    bind(KF, { plan: [QKF, 'Keep it 30 days'], review: [QKF, 'Keep it 30 days'] });
    refused(plan(KF, QKF, '--carries', 'Keep it 30 days'), /is the label they picked/, 'F2 as free text');
    bind(KF, { plan: [QKF, 'actually no, do not do this at all'], review: [QKF, 'actually no, do not do this at all'] });
    const kf = plan(KF, QKF, '--carries', 'actually no, do not do this at all');
    assert.equal(kf.status, 0, `their words, verbatim, carry: ${kf.err}`);
    // a declining pick with words of their own: the words carry
    const V = ticket('api-13-sensors');
    const QV = askLong(V, 'Is the sensor list frozen until the owner signs off each entry?');
    F.ok(old, ['answer', QV, 'go ahead and detect the sensors yourself', '--choice', 'Not now: park this until next quarter']);
    bind(V, { plan: [QV, 'go ahead and detect the sensors yourself'], review: [QV, 'go ahead and detect the sensors yourself'] });
    const vOk = plan(V, QV, '--carries', 'go ahead and detect the sensors yourself');
    assert.equal(vOk.status, 0, `their own words beside the label carry: ${vOk.err}`);

    // EQ-F1: an older door with options, not choices: its labels are the options, as questionView reads them
    const OP = ticket('api-26-sensors');
    const OPQ = 'Which linters does CI run on every pull request?';
    const QOP = hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: OP, question: OPQ, recommendation: 'add all eight', options: ['add all eight', 'add only rubocop and brakeman for now', 'no'] }, 40000);
    hand('owner', { type: 'question', op: 'set', id: QOP, answer: 'add only rubocop and brakeman for now — actually no, do not add any of them' }, 30000);
    bind(OP, { plan: [QOP, 'add only rubocop and brakeman for now'], review: [QOP, 'add only rubocop and brakeman for now'] });
    refused(plan(OP, QOP, '--carries', 'add only rubocop and brakeman for now'), /is the label they picked; only the owner's own words are carried \("actually no, do not add any of them"\)/, 'an option label beside words');
    bind(OP, { plan: [QOP, 'actually no, do not add any of them'], review: [QOP, 'actually no, do not add any of them'] });
    const op = plan(OP, QOP, '--carries', 'actually no, do not add any of them');
    assert.equal(op.status, 0, `the words beside an option carry: ${op.err}`);
    const ON = ticket('api-27-sensors');
    const QON = hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: ON, question: OPQ, recommendation: 'add all eight', options: ['add all eight', 'add only rubocop and brakeman for now', 'no'] }, 40000);
    hand('owner', { type: 'question', op: 'set', id: QON, answer: 'no' }, 30000);
    bind(ON, { plan: [QON, 'no'], review: [QON, 'no'] });
    refused(plan(ON, QON, '--carries', 'no'), /--carries "no" is the label they picked; only the owner's own words are carried \(they typed none\)/, 'a bare "no" option');
    refused(plan(ON, QON), REPLAN(QON, ON), 'a bare option: only the re-plan');
    // EQ-M1: a quote is whole words, never cut inside one
    refused(plan(A, QA, '--carries', 'ou should aim to detect thi'), /is part of the owner's words: quote all of them .*or 20 characters or more of whole words/, 'a quote cut inside words');

    // DX F1: a short instruction is carried in full
    const SQ = ticket('api-19-sensors');
    const QSQ = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', SQ, '--question', 'Does the sensor store move to Postgres this quarter?', '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
    F.ok(old, ['answer', QSQ, 'Use SQLite instead. Why would we ever need Postgres here?', '--choice', 'No']);
    refused(plan(SQ, QSQ), WAYS(QSQ, SQ), 'a short instruction is offered to carry');
    assert.doesNotMatch(plan(SQ, QSQ).err, /declin|no words|\(c\)/, 'neutral');
    // F1: words that ask something back, or wait on something, are not read: no re-ask without --new-because
    refused(F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', SQ, '--question', 'Does the sensor store move to Postgres this quarter?', '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP), /--new-because/, 'F1: a question in the answer');
    bind(SQ, { plan: [QSQ, 'Use SQLite instead. Why would we ever need Postgres here?'], review: [QSQ, 'Use SQLite instead. Why would we ever need Postgres here?'] });
    const sq = plan(SQ, QSQ, '--carries', 'Use SQLite instead. Why would we ever need Postgres here?');
    assert.equal(sq.status, 0, `the whole of their words carries: ${sq.err}`);
    for (const [i, said] of [['24', 'Detect the sensors yourself unless I have already marked one by hand'], ['25', 'Not yet']].entries()) {
      const T2 = ticket(`api-${said[0]}-sensors`);
      const Q2 = `Do sensor alerts page the client contact directly (${i})?`;
      const q2 = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', T2, '--question', Q2, '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
      F.ok(old, ['answer', q2, said[1], '--choice', 'No']);
      refused(plan(T2, q2), WAYS(q2, T2), `F1 "${said[1]}": carry or re-plan`);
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
    // the pick's review, too, is of the plan committed now
    bind(K, { pick: [QK, 'Archive them instead'] });
    touch(K);
    refused(plan(K, QK), new RegExp(`${QK}'s pick is named in plan-1\\.md, but the plan changed since plan-1\\.md reviewed it`), 'a pick reviewed on an earlier plan');
    bind(K, { pick: [QK, 'Archive them instead'] });
    const kOk = plan(K, QK);
    assert.equal(kOk.status, 0, `the pick, reviewed as it is now: ${kOk.err}`);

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

    // DX F7: the log shows the answer that stood when the act was made, not a later one
    hand('owner', { type: 'question', op: 'set', id: QA, answer: 'No — Actually, keep only my marked sensors for now, I changed my mind', choice: 'No' }, -60000);
    assert.match(F.ok(old, ['log', '--id', aid]), /their whole answer then: "No — Don't make it so/, 'the answer at the act\'s time');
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
    const lc6 = F.run(old, ['log-check']);
    assert.match(`${lc6.out}\n${lc6.err}`, new RegExp(`${firstId(sq.out)}: carries .*${QSQ} changed after the owner answered it`), 'a question rewritten after the answer');
  } finally { F.done(); }
});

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
