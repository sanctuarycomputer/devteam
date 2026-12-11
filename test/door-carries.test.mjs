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

test('a door answer that took another branch is carried out once, with the owner\'s own words; nothing else widens', () => {
  const F = monoFixture('door-carries');
  const { old, g } = F;
  let n = 0;
  try {
    const ticket = (id, feature = 'chores') => {
      F.ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature, component: 'api', kind: feature === 'chores' ? 'chore' : 'build', size: 'S', risk: 'high', serves: feature === 'chores' ? [] : [`${feature.toUpperCase()}-S1`], depends_on: [], touches: [`api/${id}/**`], done_when: ['its suite passes in CI'], notes: 'n', one_way_doors: ['which sensors watch production'] })], SUP);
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
    const bind = (id, { tldr = 'detect the production sensors and let the owner tweak them', plan: pq, review: rq, goal, pick, file = 'plan-1.md', verdict = 'APPROVE' } = {}) => {
      const w = path.join(old, '.worktrees', id);
      const tdir = path.join(w, 'docs/devteam/project/tickets', id);
      const carry = (qq) => (qq ? `- One-way door ${qq[0]}: carries "${qq[1]}"\n` : '');
      const picked = pick ? `- One-way door ${pick[0]}: ${pick[1]}\n` : '';
      write(path.join(tdir, 'plan.md'), `# plan\n\n## TL;DR\n\n- ${tldr}\n\n## Doors\n\n${carry(pq)}${picked}\n## T1\n\n- a step\n`);
      g(['add', '-A'], w);
      g(['commit', '-q', '--allow-empty', '-m', `${id}: plan`], w);
      const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: w, encoding: 'utf8' }).trim();
      write(path.join(tdir, 'reviews', file), `# plan review\n\n- Reviewer: reviewer-a\n${carry(rq)}${picked}${goal ? `- Goal-level door: ${goal} covers this plan\n` : ''}\nVerdict: ${verdict} ${sha}\n`);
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

    // the real case: the owner said No in their own words; the plan built on it, through its decision
    const A = ticket('api-01-sensors');
    const QA = ask(A);
    no(QA);
    // every refusal offers the honest ways on: (a) carry it out, with the exact form, (b) rescope; never "declined"
    const WAYS = (q, t) => new RegExp(`Its ways on: \\(a\\) carry out what they asked for: act --class approve-plan --refs ${t} --approved ${q} --carries .*\\(b\\) rescope the ticket without the door, or drop it: ticket set ${t} .*- One-way door ${q}: rescoped without it`);
    refused(plan(A, QA), WAYS(QA, A), 'without --carries, the refusal names the ways on');
    assert.doesNotMatch(plan(A, QA).err, /declined|no words of their own/, 'the owner typed words: never "declined"');
    // DS-5: without --approved, the refusal names the answered door and the exact form
    refused(F.run(old, ['act', '--class', 'approve-plan', '--refs', A, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP), new RegExp(`${A} lists one-way doors, and ${QA} was answered .*${WAYS(QA, A).source}`), 'no --approved names the answer and the form, with --refs');
    refused(plan(A, QA, '--carries', 'You should aim to guess this'), /is not the owner's own words .*nor a choice they picked that carries/, 'a quote not in the answer');
    refused(plan(A, QA, '--carries', 'No'), /is the choice they picked, which declines: it carries nothing out/, 'a lone No carries nothing');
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

    // DS-1: a bare decline has nothing to carry out; the way on is to rescope the ticket without the door
    const X = ticket('api-12-sensors');
    const QX = ask(X);
    F.ok(old, ['answer', QX, '--choice', 'No']);
    // a bare No: nothing to carry out, so only the rescope is offered, and it is never asked again
    const RESCOPE = (q, t) => new RegExp(`Its ways on: \\(b\\) rescope the ticket without the door, or drop it: ticket set ${t} .*- One-way door ${q}: rescoped without it`);
    refused(plan(X, QX), RESCOPE(QX, X), 'no --carries: the honest exit');
    assert.doesNotMatch(plan(X, QX).err, /\(a\) carry|\(c\) ask/, 'no carry, no re-ask offered for a bare No');
    refused(plan(X, QX, '--carries', 'No, not this time around at all'), RESCOPE(QX, X), 'with --carries');
    refused(F.run(old, ['act', '--class', 'approve-plan', '--refs', X, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP), RESCOPE(QX, X), 'without --approved');
    refused(F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', X, '--question', ASKS[n - 1], '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP), RESCOPE(QX, X), 'a re-ask');
    F.ok(old, ['ticket', 'set', X, '--json', JSON.stringify({ one_way_doors: [] })], SUP);
    bind(X, { tldr: 'detect production sensors from the deploy config, no door' });
    const xOk = F.run(old, ['act', '--class', 'approve-plan', '--refs', X, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP);
    assert.equal(xOk.status, 0, `the rescoped plan, with no door, approves normally: ${xOk.err}`);

    // DR-F2 / DS-2: a choice label is never carried, a declining one or one not marked "approves"
    const LONG = JSON.stringify([{ label: 'Yes: only my marked sensors count' }, { label: 'Not now: park this until next quarter' }, { label: 'Detect them from the deploy config instead', approves: false }]);
    const askLong = (id, i) => firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', id, '--question', ['Should the pager wait for the owner to mark each production sensor?', 'Does alert routing wait for a hand-kept sensor list?'][i], '--choices', LONG, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
    const Y = ticket('api-13-sensors');
    const QY = askLong(Y, 0);
    F.ok(old, ['answer', QY, '--choice', 'Not now: park this until next quarter']);
    bind(Y, { plan: [QY, 'Not now: park this until next'], review: [QY, 'Not now: park this until next'] });
    refused(plan(Y, QY, '--carries', 'Not now: park this until next'), RESCOPE(QY, Y), 'part of a declining label');
    refused(plan(Y, QY, '--carries', 'Not now: park this until next quarter'), /is the choice they picked, which declines: it carries nothing out/, 'a declining label');
    const Z = ticket('api-14-sensors');
    const QZ = askLong(Z, 1);
    F.ok(old, ['answer', QZ, '--choice', 'Detect them from the deploy config instead']);
    bind(Z, { plan: [QZ, 'Detect them from the deploy config'], review: [QZ, 'Detect them from the deploy config'] });
    refused(plan(Z, QZ, '--carries', 'Detect them from the deploy config instead'), /is the choice they picked, which the question marked "approves": false: it carries nothing out/, 'a label marked approves: false');
    // DY F2 / DX F2: an "approves": false pick that isn't a no leaves more to settle: asking again is offered, and ask takes it
    refused(plan(Z, QZ), new RegExp(`\\(b\\) rescope .*\\(c\\) ask again: their answer asks something back or leaves more to settle`), 'act offers the re-ask');
    const reZ = F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', Z, '--question', 'Does alert routing wait for a hand-kept sensor list?', '--choices', LONG, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP);
    assert.equal(reZ.status, 0, `the door is asked again: ${reZ.err}`);
    // a declining pick with words of their own: the words carry, the label beside them never does
    const V = ticket('api-15-sensors');
    const QV = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', V, '--question', 'Is the sensor list frozen until the owner signs off each entry?', '--choices', LONG, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
    F.ok(old, ['answer', QV, 'go ahead and detect the sensors yourself', '--choice', 'Not now: park this until next quarter']);
    bind(V, { plan: [QV, 'Not now: park this until next'], review: [QV, 'Not now: park this until next'] });
    refused(plan(V, QV, '--carries', 'Not now: park this until next'), /is not the owner's own words \("go ahead and detect the sensors yourself"\)/, 'part of the label beside their words');
    bind(V, { plan: [QV, 'go ahead and detect the sensors yourself'], review: [QV, 'go ahead and detect the sensors yourself'] });
    const vOk = plan(V, QV, '--carries', 'go ahead and detect the sensors yourself');
    assert.equal(vOk.status, 0, `their own words beside the label carry: ${vOk.err}`);
    // an older answer line with no choice key: a label alone is no words of theirs
    const U = ticket('api-16-sensors');
    const QU = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', U, '--question', 'Will the on-call rota be paged only for sensors the owner listed?', '--choices', LONG, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
    hand('owner', { type: 'question', op: 'set', id: QU, answer: 'Detect them from the deploy config instead' }, 0);
    bind(U, { plan: [QU, 'Detect them from the deploy config'], review: [QU, 'Detect them from the deploy config'] });
    refused(plan(U, QU, '--carries', 'Detect them from the deploy config instead'), /marked "approves": false: it carries nothing out/, 'an approves: false label on an older answer line');

    // DY F2: a picked label that is a concrete choice carries ("No editor" is not a no), keyed or on an older line
    const NE = ticket('api-17-sensors');
    const QNE = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', NE, '--question', 'Which editor do members get for the sensor notes page?', '--choices', JSON.stringify([{ label: 'The rich editor' }, { label: 'No editor' }]), '--recommendation', 'The rich editor', ...RATE], SUP));
    F.ok(old, ['answer', QNE, '--choice', 'No editor']);
    refused(plan(NE, QNE), new RegExp(`\\(a\\) carry out what they asked for: .*the choice they picked, "No editor"`), 'the picked label is offered');
    bind(NE, { plan: [QNE, 'No editor'], review: [QNE, 'No editor'] });
    const ne = plan(NE, QNE, '--carries', 'No editor');
    assert.equal(ne.status, 0, `a picked concrete label carries: ${ne.err}`);
    assert.match(F.ok(old, ['log', '--id', firstId(ne.out)]), /carries the choice they picked: No editor/, 'the log says it is the picked choice');
    const OY = ticket('api-18-sensors');
    // (asked before ask made a door mark its choices, so the unmarked label is no "approves": false)
    const QOY = hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: OY, question: 'Who may invite members to the sensor workspace?', recommendation: 'Any member invites', choices: [{ label: 'Any member invites' }, { label: 'Only you invite' }] }, Date.now() - Date.parse('2026-11-16T21:07:01Z'));
    hand('owner', { type: 'question', op: 'set', id: QOY, answer: 'Only you invite' }, Date.now() - Date.parse('2026-11-16T22:00:00Z'));
    bind(OY, { plan: [QOY, 'Only you invite'], review: [QOY, 'Only you invite'] });
    const oy = plan(OY, QOY, '--carries', 'Only you invite');
    assert.equal(oy.status, 0, `a label on an older answer line carries: ${oy.err}`);

    // DX F1: a short instruction is carried in full, never called a decline
    const SQ = ticket('api-19-sensors');
    const QSQ = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', SQ, '--question', 'Does the sensor store move to Postgres this quarter?', '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
    F.ok(old, ['answer', QSQ, 'Use SQLite instead', '--choice', 'No']);
    refused(plan(SQ, QSQ), WAYS(QSQ, SQ), 'a short instruction is offered to carry');
    bind(SQ, { plan: [QSQ, 'Use SQLite instead'], review: [QSQ, 'Use SQLite instead'] });
    const sq = plan(SQ, QSQ, '--carries', 'Use SQLite instead');
    assert.equal(sq.status, 0, `the whole of a short instruction carries: ${sq.err}`);
    // an answer that asks something back is asked again; act offers that beside the carry
    const AB = ticket('api-20-sensors');
    const ABQ = 'Do sensor alerts go to the shared channel before the on-call engineer?';
    const QAB = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', AB, '--question', ABQ, '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
    F.ok(old, ['answer', QAB, 'Why do I need to? Explain what the shared channel adds first', '--choice', 'No']);
    refused(plan(AB, QAB), new RegExp(`${WAYS(QAB, AB).source}.*\\(c\\) ask again`), 'all three ways on');
    const reAB = F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', AB, '--question', ABQ, '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP);
    assert.equal(reAB.status, 0, `an answer that asked back is asked again: ${reAB.err}`);
    // words that only decline ("Nope.") are no instruction: nothing is offered to carry
    const BD = ticket('api-22-sensors');
    const QBD = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', BD, '--question', 'Are sensor readings kept past ninety days?', '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
    F.ok(old, ['answer', QBD, 'Nope.', '--choice', 'No']);
    refused(plan(BD, QBD), RESCOPE(QBD, BD), 'a bare word of decline: rescope');
    assert.doesNotMatch(plan(BD, QBD).err, /\(a\) carry/, 'nothing to carry in "Nope."');
    // a no that waits on something ("not until …") is asked again once it has happened
    const WT = ticket('api-21-sensors');
    const QWT = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', WT, '--question', 'Do sensor alerts page the client contact directly?', '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
    F.ok(old, ['answer', QWT, 'not until the new billing ships', '--choice', 'No']);
    refused(plan(WT, QWT), /\(c\) ask again/, 'a no that waits offers the re-ask');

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

    // unchanged: an answer that took the recommendation approves with no --carries, and refuses one
    const R = ticket('api-09-sensors');
    const QR = ask(R);
    F.ok(old, ['answer', QR, 'go', '--choice', 'Yes: only my marked sensors count']);
    refused(plan(R, QR, '--carries', QUOTE), /answered as recommended .*leave out --carries/, 'carries on an agreed door');
    const r = plan(R, QR);
    assert.equal(r.status, 0, r.err);
    assert.equal(JSON.parse(F.ok(old, ['log', '--id', firstId(r.out), '--json']))[0].carries, undefined, 'nothing carried');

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
    assert.match(lc4s, /a-20261211-000000003-supervisor: carries "No" on q-\S+: --carries "No" is the choice they picked, which declines/, 'a declining label fails log-check');
    assert.match(lc4s, new RegExp(`${A4}: carries "the supervisor typed these words for the owner" on q-\\S+: the owner gave no answer it could quote`), 'words only the supervisor wrote fail log-check');
    // DX F7: the log shows the answer that stood when the act was made, not a later one
    hand('owner', { type: 'question', op: 'set', id: QA, answer: 'No — Actually, keep only my marked sensors for now, I changed my mind', choice: 'No' }, -60000);
    assert.match(F.ok(old, ['log', '--id', aid]), /their whole answer then: "No — Don't make it so/, 'the answer at the act\'s time');
  } finally { F.done(); }
});
