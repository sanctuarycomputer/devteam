// Answers carried out (kit-577; design every-wait-names-its-cause-and-every-put, "Answers carried
// out"): an owner's answer that approves an act (it matches the question's recommendation, and that
// recommendation is not a decline) in a class on the trust ladder is the supervisor's move, subject
// answer:<q-id>, R1, until lines cite it, every part of it. Answers given before answer_carry_since
// are not read; one given after it stays R1 however old.
// On next-moves-ticket-rows' git fixture (its own HOME, no DEVTEAM_* from the caller).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { project, readyGoal, sleep } from './lib/kit-1202-next-moves-ticket-rows.mjs';
import { json, kit, line, testDir } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const iso = (ms) => new Date(ms).toISOString();
const stamp = (at) => `${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`;
const first = (s) => s.split('\n')[0].trim();

// A question line and the owner's answer to it, in the kit's line shapes, at the times given (a few
// ms apart so no two lines share an id): the class sweep and the cut-off write their questions this
// way, so any class can be asked without its own command's checks. The answer carries no
// question_hash, so it is read as an answer from before hashes (what R1 reads is the same).
function hand(P, q, answer, atMs) {
  sleep(3);
  const at = iso(atMs);
  const id = `q-${stamp(at)}-supervisor`;
  const dir = path.join(P.F.old, 'docs/devteam/run/log');
  fs.mkdirSync(dir, { recursive: true });
  const file = (by) => path.join(dir, `${by}-${at.slice(0, 7)}.jsonl`);
  fs.appendFileSync(file('supervisor'), line({ op: 'new', type: 'question', kind: 'owner-decision', recommendation: 'Yes', options: ['Yes', 'No'], ...q, id, at, by: 'supervisor' }));
  if (answer !== null) fs.appendFileSync(file('owner'), line({ op: 'set', type: 'question', id, answer, choice: answer, channel: 'cli', at: iso(atMs + 1000), by: 'owner' }));
  return id;
}
// a question by hand that the owner never answered, whose default the supervisor applied at atMs
function defaulted(P, q, atMs) {
  const id = hand(P, { default: 'Yes', ...q }, null, atMs - 2000);
  const at = iso(atMs);
  fs.appendFileSync(path.join(P.F.old, 'docs/devteam/run/log', `supervisor-${at.slice(0, 7)}.jsonl`), line({ op: 'set', type: 'question', id, status: 'defaulted', at, by: 'supervisor' }));
  return id;
}
// a read with the wall clock pinned ms ahead (test/lib/freeze-clock.mjs), in a cold process
const FREEZE = pathToFileURL(path.join(testDir, 'lib', 'freeze-clock.mjs')).href;
function at(P, ms, args) {
  const r = spawnSync(process.execPath, ['--import', FREEZE, path.join(P.F.old, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: P.F.old, env: P.F.env({ ...SUP, DEVTEAM_TEST_FREEZE_AT: iso(ms) }), encoding: 'utf8', input: '' });
  assert.equal(r.status, 0, `${args.join(' ')} at ${iso(ms)}: ${r.stderr}`);
  return r.stdout;
}
const answerMove = (P, q) => P.moves().find((m) => m.subject === `answer:${q}`) ?? null;
const answerSubjects = (P) => P.moves().filter((m) => m.subject.startsWith('answer:')).map((m) => m.subject.slice('answer:'.length));
// the owner's answer, by the CLI, as the dashboard's pick would send it
const answer = (P, q, label) => P.owner(['answer', q, label]);
const ask = (P, cls, question, extra = []) => first(P.sup(['ask', '--class', cls, '--reasons', 'owner-only', '--question', question, '--recommendation', 'Yes', '--options', 'Yes', 'No', ...extra]));
const act = (P, cls, q, extra = []) => P.sup(['act', '--class', cls, '--approved', q, ...extra, '--', 'carried it out']);

test('waits A18: an owner\'s answer that approves an act is the supervisor\'s move until lines cite it, every part of it', async (t) => {
  const P = project('answers-a18');
  readyGoal(P, 'Answers carried', 'anc');

  await t.test('a process-edit answered Yes, its recommendation, cited by no line is R1 on answer:<q-id>, the supervisor\'s, with its class\'s command; an act citing it ends it', () => {
    const q = ask(P, 'process-edit', 'May I say in worker.md to record a deferral as a follow-up?');
    assert.equal(answerMove(P, q), null, 'an open question is no answer to carry out');
    answer(P, q, 'Yes');
    const v = P.question(q);
    const m = answerMove(P, q);
    assert.ok(m, `answer:${q} has a move: ${JSON.stringify(answerSubjects(P))}`);
    assert.equal(m.move, 'carry-out-answer');
    assert.equal(m.words, `Carry out your answer: ${v.question}`);
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.since, v.answered_at, 'since the answer');
    assert.deepEqual(m.ref, { kind: 'q', id: q });
    assert.equal(m.title, v.question);
    assert.equal(m.command, `merge <ticket-id> --approved ${q}, or merge --chore <slug> --approved ${q}`, 'a process-edit is carried by the merge that lands it');
    assert.equal(m.via, null);
    assert.deepEqual(m.covered_by, [], 'it covers nothing');
    assert.equal(m.quiet, null, 'nothing quiets it');
    act(P, 'process-edit', q);
    assert.equal(answerMove(P, q), null, 'an act citing it with --approved ends it');
  });

  await t.test('a question with two approves parts stays R1 ("1 of 2 parts left") after one act and ends after the second', () => {
    const q = ask(P, 'process-edit', 'May I make both wording edits?', ['--approves', 'chore-one,chore-two']);
    answer(P, q, 'Yes');
    assert.match(answerMove(P, q)?.words ?? '', / \(2 of 2 parts left\)$/, 'both parts left');
    assert.equal(answerMove(P, q).command, `merge --chore one --approved ${q}`, 'the command merges the first part left');
    act(P, 'process-edit', q, ['--refs', 'chore-one']);
    const m = answerMove(P, q);
    assert.ok(m, 'still the supervisor\'s move after one part');
    assert.match(m.words, /^Carry out your answer: .* \(1 of 2 parts left\)$/);
    assert.equal(m.command, `merge --chore two --approved ${q}`);
    act(P, 'process-edit', q, ['--refs', 'chore-two']);
    assert.equal(answerMove(P, q), null, 'every part cited: carried out');
  });

  await t.test('an answer other than the recommendation, a recommended No answered No (even with an effect on No), a goal-change answer and an answer before answer_carry_since raise none', () => {
    const other = ask(P, 'process-edit', 'May I shorten the spec template?');
    answer(P, other, 'No');
    const no = first(P.sup(['ask', '--class', 'governance-edit', '--reasons', 'owner-only', '--question', 'Should the gate stay off for now?', '--recommendation', 'No', '--choices', JSON.stringify([{ label: 'Yes', detail: 'turn it on' }, { label: 'No', detail: 'leave it off', effect: 'the gate stays off for users' }])]));
    answer(P, no, 'No');
    const G = readyGoal(P, 'Changed goal', 'chg');
    const change = first(P.sup(['ask', '--class', 'goal-change', '--reasons', 'owner-only', '--goal', G, '--change', JSON.stringify({ title: 'Changed goal, renamed' }), '--question', 'May I rename the goal?', '--recommendation', 'Yes', '--options', 'Yes', 'No']));
    answer(P, change, 'Yes');
    assert.ok(P.move(`goal:${G}`)?.move === 'apply-answer', 'the goal-change answer is G4b\'s, on its goal');
    const old = hand(P, { class: 'process-edit', question: 'An answer from before the cut-off?' }, 'Yes', Date.parse('2026-12-08T12:00:00Z'));
    const subjects = answerSubjects(P);
    for (const [q, why] of [[other, 'differs from its recommendation'], [no, 'a recommended No answered No'], [change, 'a goal-change answer (G4b)'], [old, 'given before answer_carry_since']]) assert.ok(!subjects.includes(q), `${why}: no move (${q})`);
  });

  await t.test('answer_carry_since later than the kit\'s day hides no answer, an earlier one reads older answers; an answer after it never carried out is still R1 thirty days later', () => {
    const q = ask(P, 'process-edit', 'May I say in supervisor.md to record a withheld done-when?');
    answer(P, q, 'Yes');
    const later = project('answers-a18-since', { answer_carry_since: iso(Date.now() + 2 * DAY).slice(0, 10) });
    readyGoal(later, 'Answers later', 'anl');
    const q2 = ask(later, 'process-edit', 'May I say it the same way here?');
    answer(later, q2, 'Yes');
    // read three days on, when the project's day is past: a day later than the kit's counts as the kit's (kit-1535)
    assert.ok(json(at(later, Date.now() + 3 * DAY, ['moves', '--json'])).moves.some((x) => x.subject === `answer:${q2}`), 'a cut-off later than the kit\'s day counts as the kit\'s: the answer is still R1');
    const earlier = project('answers-a18-earlier', { answer_carry_since: '2026-12-01' });
    readyGoal(earlier, 'Answers earlier', 'ane');
    const older = hand(earlier, { class: 'process-edit', question: 'An answer from before the kit\'s day?' }, 'Yes', Date.parse('2026-12-05T12:00:00Z'));
    assert.ok(answerMove(earlier, older), 'a cut-off earlier than the kit\'s day reads an answer from before the kit\'s day');
    const m = json(at(P, Date.now() + 30 * DAY, ['moves', '--json'])).moves.find((x) => x.subject === `answer:${q}`);
    assert.ok(m, 'still R1 thirty days later');
    assert.equal(m.move, 'carry-out-answer');
    assert.equal(m.flag, 'stalled', 'stalled, as any move unchanged past next_move_stall_hours');
  });

  await t.test('a default is an answer only where authorise takes one: a ladder class at rung 2 or more, past its deadline; never an owner-only class or rung 1', () => {
    const now = Date.now() - HOUR;
    const owner = defaulted(P, { class: 'process-edit', question: 'Defaulted in an owner-only class?' }, now);
    const rung1 = defaulted(P, { class: 'release-production', question: 'Defaulted at rung 1?' }, now + 10);
    const early = defaulted(P, { class: 'new-feature', question: 'Defaulted before its deadline?', deadline: iso(now + DAY) }, now + 20);
    const rung2 = defaulted(P, { class: 'new-feature', question: 'Defaulted at rung 2?' }, now + 30);
    const got = new Set(answerSubjects(P));
    assert.ok(!got.has(owner), 'an owner-only class\'s default raises none');
    assert.ok(!got.has(rung1), 'a default at rung 1 raises none');
    assert.ok(!got.has(early), 'a default applied before its deadline raises none');
    assert.ok(got.has(rung2), 'a default at rung 2, past its deadline, is the owner\'s answer: R1');
    assert.equal(answerMove(P, rung2).command, `act --class new-feature --approved ${rung2} -- "<what you did>"`);
  });

  await t.test('a later answer that approves, of the same class on the same ticket and parts, replaces an earlier one; a goal update or a decision citing an answer ends it', () => {
    const now = Date.now() - HOUR;
    // with no parts, nothing says two questions on one ticket are about the same thing (kit-1535)
    const first = hand(P, { class: 'new-feature', ticket: 'anc-01-first', question: 'Add the export in the first ticket?' }, 'Yes', now);
    const second = hand(P, { class: 'new-feature', ticket: 'anc-01-first', question: 'Add the import in the first ticket too?' }, 'Yes', now + 10);
    const otherClass = hand(P, { class: 'upstream-pr', ticket: 'anc-01-first', question: 'Send the export upstream from the first ticket?' }, 'Yes', now + 15);
    const other = hand(P, { class: 'new-feature', ticket: 'anc-02-other', question: 'Add the import in the other ticket?' }, 'Yes', now + 20);
    // on the same parts: a later answer that approves replaces it; one that approves nothing withdraws none
    const parts = { class: 'new-feature', ticket: 'anc-01-first', approves: ['chore-export'] };
    const kept = hand(P, { ...parts, question: 'Add the export in its chore?' }, 'Yes', now + 21);
    const refused = hand(P, { ...parts, question: 'Add the export in its chore, with the CSV too?' }, 'No', now + 22);
    const declined = hand(P, { ...parts, question: 'Hold the export in its chore?', recommendation: 'Not now', options: ['Not now', 'Yes'] }, 'Not now', now + 23);
    const old = hand(P, { ...parts, approves: ['chore-import'], question: 'Add the import in its chore?' }, 'Yes', now + 24);
    const redo = hand(P, { ...parts, approves: ['chore-import'], question: 'Add the import in its chore, smaller?' }, 'Yes', now + 25);
    let got = new Set(answerSubjects(P));
    assert.ok(got.has(first) && got.has(second), 'a later answer of its class on its ticket, with no parts, replaces nothing: both are read');
    assert.ok(got.has(other), 'one on another ticket is read');
    assert.ok(got.has(otherClass), 'a later answer of another class on the same ticket replaces nothing: both are read');
    assert.ok(got.has(kept), 'a later answer on its parts that is not the recommendation, or a decline, replaces nothing');
    assert.ok(!got.has(refused) && !got.has(declined), 'and is not read itself');
    assert.ok(!got.has(old) && got.has(redo), 'a later answer on its parts that approves replaces it');
    // a draft goal: the supervisor edits a draft freely; a non-draft takes only a goal-change answer, left out here
    const G = P.defined('Goal updated by an answer');
    const byGoal = hand(P, { class: 'priority-change', goal: G, question: 'Move this goal ahead of the others?' }, 'Yes', now + 30);
    assert.ok(new Set(answerSubjects(P)).has(byGoal), 'read before the goal update');
    fs.appendFileSync(path.join(P.F.old, 'docs/devteam/run/log', `supervisor-${iso(now).slice(0, 7)}.jsonl`), line({ op: 'set', type: 'goal', id: G, approved: byGoal, priority: 1, at: iso(Date.now()), by: 'supervisor' }));
    assert.equal(answerMove(P, byGoal), null, 'a goal update citing it (approved) ends it');
    const decided = hand(P, { class: 'upstream-pr', ticket: 'anc-03-fix', question: 'May I open the upstream PR for the fix?' }, 'Yes', now + 40);
    assert.ok(answerMove(P, decided), 'read before the decision');
    P.sup(['decide', '--class', 'upstream-pr', '--approved', decided, '--', 'open the upstream PR']);
    assert.equal(answerMove(P, decided), null, 'a decision citing it ends it');
  });

  await t.test('a decided class\'s decision is not its carrying out: R1 stays, with the decision\'s own command, until an act carries the decision; a remediation whose answer lapsed ends', () => {
    const now = Date.now() - 10 * MIN;
    // a decision or act line by hand, in the kit's line shape (decide and remediate check what this fixture has no remediation for)
    const put = (o, atMs) => {
      sleep(3);
      const at = iso(atMs);
      const id = `${o.type[0]}-${stamp(at)}-supervisor`;
      fs.appendFileSync(path.join(P.F.old, 'docs/devteam/run/log', `supervisor-${at.slice(0, 7)}.jsonl`), line({ op: 'new', what: 'by hand', ...o, id, at, by: 'supervisor' }));
      return id;
    };
    // release-production, by the kit's own commands
    const ship = hand(P, { class: 'release-production', ticket: 'anc-04-ship', question: 'Ship the fourth ticket to production?' }, 'Yes', now);
    const d = first(P.sup(['decide', '--class', 'release-production', '--approved', ship, '--refs', 'anc-04-ship', '--', 'ship the fourth ticket']));
    const m = answerMove(P, ship);
    assert.ok(m, `still R1 after the decision ${d}: nothing has shipped`);
    assert.equal(m.command, `merge anc-04-ship --decision ${d}`, 'the decision\'s own command');
    assert.match(m.words, new RegExp(` \\(decided in ${d}\\)$`));
    P.sup(['act', '--decision', d, '--', 'nothing to do: shipped by hand']);
    assert.equal(answerMove(P, ship), null, 'an act carrying the decision ends it');
    // a decision the kit refuses to carry out (the owner corrected it) can't end any other way: it ends the move
    const fixed = hand(P, { class: 'release-production', ticket: 'anc-06-ship', question: 'Ship the sixth ticket to production?' }, 'Yes', now + 5);
    const dc = first(P.sup(['decide', '--class', 'release-production', '--approved', fixed, '--refs', 'anc-06-ship', '--', 'ship the sixth ticket']));
    assert.ok(answerMove(P, fixed), `R1 after the decision ${dc}`);
    P.owner(['correct', dc, '--reason', 'not this week']);
    assert.equal(answerMove(P, fixed), null, 'a corrected decision can no longer be carried out: no move');
    // an act in a decided class citing the answer itself, with no decision, ends it as in any class
    const direct = hand(P, { class: 'release-production', ticket: 'anc-07-ship', question: 'Ship the seventh ticket to production?' }, 'Yes', now + 7);
    P.sup(['act', '--class', 'release-production', '--approved', direct, '--refs', 'anc-07-ship', '--', 'nothing to do: shipped with the sixth']);
    assert.equal(answerMove(P, direct), null, 'an act citing the answer with --approved ends it');
    // incident-fix and production-remediation, by hand
    const inc = hand(P, { class: 'incident-fix', question: 'Fix the login incident?', blocks: ['p-20261209-140000000-supervisor'] }, 'Yes', now + 10);
    const di = put({ type: 'decision', class: 'incident-fix', approved_by: inc, authority: 'answer', refs: ['p-20261209-140000000-supervisor', 'anc-05-fix'] }, now + 2000);
    const rem = hand(P, { class: 'production-remediation', question: 'Restart the API dynos?', blocks: ['remediation:restart'] }, 'Yes', now + 20);
    const dr = put({ type: 'decision', class: 'production-remediation', approved_by: rem, authority: 'answer', refs: ['remediation:restart'] }, now + 2010);
    const back = hand(P, { class: 'production-remediation', question: 'Roll back to v1.3.0?', blocks: ['remediation:rollback', 'release:v1.3.0'] }, 'Yes', now + 30);
    const db = put({ type: 'decision', class: 'production-remediation', approved_by: back, authority: 'answer', refs: ['remediation:rollback', 'release:v1.3.0'] }, now + 2020);
    const stale = hand(P, { class: 'production-remediation', question: 'Restart the worker dynos?', blocks: ['remediation:restart'] }, 'Yes', Date.now() - 2 * HOUR);
    put({ type: 'decision', class: 'production-remediation', approved_by: stale, authority: 'answer', refs: ['remediation:restart'] }, now + 2030);
    const moves = P.moves();
    const cmd = (q) => moves.find((x) => x.subject === `answer:${q}`)?.command ?? null;
    assert.equal(cmd(inc), `act --decision ${di}`, 'an incident fix decided: act --decision');
    assert.equal(cmd(rem), `remediate restart --decision ${dr}`, 'a remediation decided: remediate it');
    assert.equal(cmd(back), `remediate rollback --to v1.3.0 --decision ${db}`, 'a rollback decided: remediate it to its release');
    assert.equal(cmd(stale), null, 'a remediation decided on an answer older than valid_minutes can no longer run: no move');
    put({ type: 'act', class: 'production-remediation', decision: dr, refs: ['remediation:restart'] }, Date.now());
    assert.equal(answerMove(P, rem), null, 'remediate\'s act, carrying the decision, ends it');
    // with parts, the decision read is one on the first part left: one on the second waits its turn
    const two = hand(P, { class: 'release-production', question: 'Ship both release tickets?', approves: ['anc-08-one', 'anc-08-two'] }, 'Yes', now + 40);
    const d2 = put({ type: 'decision', class: 'release-production', approved_by: two, authority: 'answer', refs: ['anc-08-two'] }, now + 2040);
    const m2 = answerMove(P, two);
    assert.equal(m2?.command, `decide --class release-production --approved ${two} --refs anc-08-one -- "<what you decided>", then merge anc-08-one --decision <d-id>`, 'a decision on the second part leaves the first part\'s own decide');
    assert.match(m2.words, /^Carry out your answer: Ship both release tickets\? \(2 of 2 parts left\)$/, 'no decision on the first part: not "decided in"');
    put({ type: 'act', class: 'release-production', approved_by: two, refs: ['anc-08-one'] }, Date.now() + 1);
    const m3 = answerMove(P, two);
    assert.equal(m3?.command, `merge anc-08-two --decision ${d2}`, 'the first part carried: the second part\'s decision\'s own command');
    assert.match(m3.words, new RegExp(` \\(decided in ${d2}\\) \\(1 of 2 parts left\\)$`));
  });
});

// The classes an answer is carried out in: the ladder's classes and owner_only, less the left-out
// constant. A class added to the ladder later is read unless it is added to that constant: READ lists
// them, so a new one shows in this test's diff.
const READ = ['new-feature', 'priority-change', 'release-scope', 'upstream-pr', 'release-production', 'production-migration', 'incident-fix', 'production-remediation',
  'check-override', 'governance-edit', 'process-edit', 'gate-change', 'strategy-change', 'self-change', 'exterior-change', 'new-dependency', 'artifact-publish', 'recurring-edit'];
// what carries an answer of each class read, with no parts and nothing named: R1's command. A decided
// class's decision names what decide requires in --refs (devteam.mjs's cmdDecide, merge --decision)
const DECIDED = {
  'production-remediation': '--refs remediation:<action> -- "<what you decided>", then remediate <action> --decision <d-id>',
  'incident-fix': '--refs <incident-id> <ticket-id> -- "<what you decided>", then act --decision <d-id>',
  'release-production': '--refs <ticket-id> -- "<what you decided>", then merge <ticket-id> --decision <d-id>',
};
const MERGED = ['strategy-change', 'self-change', 'exterior-change', 'governance-edit', 'process-edit', 'gate-change'];
const commandOf = (c, q) => (c === 'recurring-edit' ? `recurring apply ${q}, then merge --chore recurring --approved ${q}`
  : DECIDED[c] ? `decide --class ${c} --approved ${q} ${DECIDED[c]}`
    : MERGED.includes(c) ? `merge <ticket-id> --approved ${q}, or merge --chore <slug> --approved ${q}`
      : `act --class ${c} --approved ${q} -- "<what you did>"`);
const LEFT_OUT = {
  'goal-change': 'G4b, the goal row, carries a goal-change answer not applied (kit-298)',
  'goal-met': 'G4 and G4c carry the goal-met question and a yes whose check failed',
  'chore-idle': 'C1b, the chore row, carries an idle chore\'s "Drop it"',
  'one-way-door': 'cited by a ticket\'s approve-plan when it plans, maybe weeks later; the ticket\'s own rows cover it',
  'registry-attest': 'the answer is the record: nothing to carry out',
};
const LEFT_OUT_KINDS = {
  'goal-definition': 'applied by goal set',
  'goal-approval': 'recorded by goal decide',
  review: 'the result is itself the answer',
  'owner-action': 'the owner\'s own act',
  trust: 'the owner\'s --autonomy moves the rung; the answer is the record',
  'one-way-door': 'a door in any class: cited by approve-plan when its ticket plans',
};
const DECLINES = {
  No: 'says no', 'Not now': 'puts it off', 'Not yet': 'puts it off', 'Let go': 'drops it', Decline: 'says no', 'Leave it': 'keeps things as they are',
};

test('waits A19: the classes read are the ladder\'s and owner_only less the left-out constant; the decline labels are a constant', async (t) => {
  const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  // a frozen list in devteam.mjs: a top-level const, or a field of a frozen object (ANSWER_CARRY_LEFT_OUT.classes)
  const constant = (name) => {
    const [top, field] = name.split('.');
    const list = (s) => [...s.matchAll(/'([^']+)'/g)].map((x) => x[1]);
    if (!field) {
      const m = src.match(new RegExp(`^const ${top} = Object\\.freeze\\(\\[([^\\]]*)\\]\\);`, 'm'));
      assert.ok(m, `${name} is a frozen list in devteam.mjs`);
      return list(m[1]);
    }
    const start = src.search(new RegExp(`^const ${top} = Object\\.freeze\\(\\{$`, 'm'));
    assert.ok(start >= 0, `${top} is a frozen object in devteam.mjs`);
    const body = src.slice(start, src.indexOf('\n});', start));
    const m = body.match(new RegExp(`^  ${field}: Object\\.freeze\\(\\[([^\\]]*)\\]\\),$`, 'm'));
    assert.ok(m, `${name} is a frozen list in devteam.mjs`);
    return list(m[1]);
  };

  await t.test('the left-out classes and kinds and the decline labels are constants, each named here with its reason', () => {
    assert.deepEqual(constant('ANSWER_CARRY_LEFT_OUT.classes'), Object.keys(LEFT_OUT));
    assert.deepEqual(constant('ANSWER_CARRY_LEFT_OUT.kinds'), Object.keys(LEFT_OUT_KINDS));
    assert.deepEqual(constant('DECLINE_LABELS'), Object.keys(DECLINES));
  });

  const P = project('answers-a19');
  const now = Date.now() - HOUR;
  const L = JSON.parse(cliRead(fs.readFileSync, fs, path.join(P.F.old, 'docs/devteam/governance/constitution.md'), 'utf8').match(/```json devteam\s*\n([\s\S]*?)\n```/)[1]);
  const ladderClasses = [...Object.keys(L.classes), ...L.owner_only];

  await t.test('each ladder or owner-only class answered as recommended is read, but the left-out ones; no class and the left-out kinds are not', () => {
    const byClass = Object.fromEntries(ladderClasses.map((c, i) => [c, hand(P, { class: c, question: `Asked in ${c}?` }, 'Yes', now + i * 10)]));
    const bare = hand(P, { question: 'Asked in no class?' }, 'Yes', now + 500);
    // a job change a later question naming the same job supersedes: recurring apply takes only the later one
    const job = (n, i) => hand(P, { class: 'recurring-edit', question: `Change the nightly job (${n})?`, change: { recurring: { nightly: { every: n } } } }, 'Yes', now + 520 + i * 10);
    const [jobOld, jobNew] = [job('1d', 0), job('2d', 1)];
    // a part in a class no merge carries is an act's; a remediation that names its action decides and runs it
    const scoped = hand(P, { class: 'release-scope', question: 'Move the story to v2 in the chore?', approves: ['chore-scope'] }, 'Yes', now + 560);
    const restart = hand(P, { class: 'production-remediation', question: 'Restart the web dynos?', blocks: ['remediation:restart'] }, 'Yes', now + 570);
    const rollback = hand(P, { class: 'production-remediation', question: 'Roll back to v1.2.0?', blocks: ['remediation:rollback', 'release:v1.2.0'] }, 'Yes', now + 575);
    // an incident fix blocks its incident (ask's rule) and names its fix ticket in the decision; a release names its target
    const incident = hand(P, { class: 'incident-fix', question: 'Fix the checkout incident?', blocks: ['p-20261209-120000000-supervisor'] }, 'Yes', now + 580);
    const release = hand(P, { class: 'release-production', question: 'Ship it to production?', blocks: ['chore-other'], ticket: 'anr-01-ship' }, 'Yes', now + 585);
    const session = hand(P, { class: 'release-production', question: 'Ship the session\'s PR?', ticket: 'session-t-20261209-120000000-owner' }, 'Yes', now + 590);
    const fixPart = hand(P, { class: 'incident-fix', question: 'Fix it in the hotfix ticket?', blocks: ['p-20261209-120000000-supervisor'], approves: ['anr-02-hotfix'] }, 'Yes', now + 595);
    const incPart = hand(P, { class: 'incident-fix', question: 'Fix the incident it approves?', blocks: ['p-20261209-130000000-supervisor'], approves: ['p-20261209-130000000-supervisor'] }, 'Yes', now + 599);
    const remPart = hand(P, { class: 'production-remediation', question: 'Restart it for the fix ticket?', blocks: ['remediation:restart'], approves: ['anr-03-fix'] }, 'Yes', now + 598);
    const byKind = Object.fromEntries(Object.keys(LEFT_OUT_KINDS).map((k, i) => [k, hand(P, { kind: k, class: 'process-edit', question: `Asked as ${k}?` }, 'Yes', now + 600 + i * 10)]));
    const clarified = hand(P, { kind: 'clarification', class: 'process-edit', question: 'Asked as a clarification in a class?' }, 'Yes', now + 690);
    const got = new Set(answerSubjects(P));
    assert.deepEqual(ladderClasses.filter((c) => got.has(byClass[c])), READ, 'the classes read');
    assert.deepEqual(ladderClasses.filter((c) => !got.has(byClass[c])).sort(), Object.keys(LEFT_OUT).sort(), 'the classes left out');
    assert.ok(!got.has(bare), 'a question with no class raises none');
    const moves = P.moves();
    for (const c of READ) assert.equal(moves.find((m) => m.subject === `answer:${byClass[c]}`)?.command, commandOf(c, byClass[c]), `${c}: the command that carries it`);
    assert.equal(moves.find((m) => m.subject === `answer:${scoped}`)?.command, `act --class release-scope --approved ${scoped} --refs chore-scope -- "<what you did>"`, 'a chore part of a class no merge carries: an act for it');
    assert.equal(moves.find((m) => m.subject === `answer:${restart}`)?.command, `decide --class production-remediation --approved ${restart} --refs remediation:restart -- "<what you decided>", then remediate restart --decision <d-id>`, 'a remediation the question names');
    assert.equal(moves.find((m) => m.subject === `answer:${rollback}`)?.command, `decide --class production-remediation --approved ${rollback} --refs remediation:rollback release:v1.2.0 -- "<what you decided>", then remediate rollback --to <release> --decision <d-id>`, 'a rollback names its release, and remediate takes --to');
    assert.equal(moves.find((m) => m.subject === `answer:${incident}`)?.command, `decide --class incident-fix --approved ${incident} --refs p-20261209-120000000-supervisor <ticket-id> -- "<what you decided>", then act --decision <d-id>`, 'an incident fix names its incident and its fix ticket');
    assert.equal(moves.find((m) => m.subject === `answer:${release}`)?.command, `decide --class release-production --approved ${release} --refs anr-01-ship -- "<what you decided>", then merge anr-01-ship --decision <d-id>`, 'a release names its ticket before what it blocks');
    assert.equal(moves.find((m) => m.subject === `answer:${session}`)?.command, `decide --class release-production --approved ${session} --refs session-t-20261209-120000000-owner -- "<what you decided>", then merge --session t-20261209-120000000-owner --decision <d-id>`, 'a session release merges by --session');
    assert.equal(moves.find((m) => m.subject === `answer:${fixPart}`)?.command, `decide --class incident-fix --approved ${fixPart} --refs p-20261209-120000000-supervisor anr-02-hotfix -- "<what you decided>", then act --decision <d-id>`, 'a decided question with parts names the part in --refs');
    assert.equal(moves.find((m) => m.subject === `answer:${remPart}`)?.command, `decide --class production-remediation --approved ${remPart} --refs remediation:restart anr-03-fix -- "<what you decided>", then remediate restart --decision <d-id>`, 'a remediation with a part names it beside its action');
    assert.equal(moves.find((m) => m.subject === `answer:${incPart}`)?.command, `decide --class incident-fix --approved ${incPart} --refs p-20261209-130000000-supervisor <ticket-id> -- "<what you decided>", then act --decision <d-id>`, 'a part that is the incident is not its fix ticket');
    assert.ok(!got.has(jobOld) && got.has(jobNew), 'a job change superseded by a later one naming its job raises none; the later one does');
    for (const [k, why] of Object.entries(LEFT_OUT_KINDS)) assert.ok(!got.has(byKind[k]), `kind ${k} raises none: ${why}`);
    assert.ok(got.has(clarified), 'a clarification in a ladder class, answered as recommended, is read: authorise takes it');
  });

  await t.test('a recommendation that is a decline label, answered as recommended, raises none', () => {
    const ids = Object.keys(DECLINES).map((label, i) => [label, hand(P, { class: 'process-edit', question: `Declined as ${label}?`, recommendation: label, options: ['Yes', label] }, label, now + 900 + i * 10)]);
    const yes = hand(P, { class: 'process-edit', question: 'Recommended Go ahead?', recommendation: 'Go ahead', options: ['Go ahead', 'Hold'] }, 'Go ahead', now + 990);
    // a label in another case or with spaces around it is the same label
    const loose = [' no ', 'NOT NOW', 'leave it'].map((label, i) => [label, hand(P, { class: 'process-edit', question: `Declined as "${label}"?`, recommendation: label, options: ['Yes', label] }, label, now + 995 + i)]);
    const got = new Set(answerSubjects(P));
    for (const [label, q] of ids) assert.ok(!got.has(q), `"${label}" ${DECLINES[label]}: no move`);
    for (const [label, q] of loose) assert.ok(!got.has(q), `"${label}" is a decline label in another case or with spaces: no move`);
    assert.ok(got.has(yes), 'a recommendation that is no decline label is read');
  });
  await t.test('answer_carry_since is on the Settings page with the finding settings; its default is the kit\'s constant date', () => {
    const since = src.match(/^const ANSWER_CARRY_SINCE = '(\d{4}-\d{2}-\d{2})';/m)?.[1];
    assert.ok(since, 'ANSWER_CARRY_SINCE is a date in devteam.mjs');
    const all = json(P.F.ok(P.F.old, ['dashboard-data'])).settings_all;
    const e = all.find((x) => x.key === 'answer_carry_since');
    assert.ok(e, 'the Settings page lists answer_carry_since');
    assert.equal(e.group, 'Questions and findings', 'with the finding settings');
    assert.equal(e.shown, 'value');
    assert.equal(e.default, since, 'its default is ANSWER_CARRY_SINCE');
    assert.equal(e.value, since, 'unset, it reads the default');
  });

  await t.test('an answer_carry_since that is no real YYYY-MM-DD day, or a day after today, counts as the default; it is read as main has it', () => {
    // a value that would silence R1: today's answer is read all the same
    for (const [bad, slug] of [['soon', 'soon'], ['2999-12-31', 'future']]) {
      const B = project(`answers-a19-${slug}`, { answer_carry_since: bad });
      readyGoal(B, `Bad cut-off ${slug}`, `b${slug.slice(0, 2)}`);
      const q = ask(B, 'process-edit', `Read with the cut-off set to "${bad}"?`);
      answer(B, q, 'Yes');
      assert.ok(answerMove(B, q), `answer_carry_since "${bad}" counts as the default: the answer given today is R1`);
    }
    // a value that would widen R1 past the default day: an answer from the day before raises none
    for (const [bad, slug] of [['2026-1-1', 'short'], ['2026-02-30', 'feb30']]) {
      const B = project(`answers-a19-${slug}`, { answer_carry_since: bad });
      readyGoal(B, `Bad cut-off ${slug}`, `b${slug.slice(0, 2)}`);
      const old = hand(B, { class: 'process-edit', question: `Answered the day before, with the cut-off "${bad}"?` }, 'Yes', Date.parse('2026-12-08T12:00:00Z'));
      assert.equal(answerMove(B, old), null, `answer_carry_since "${bad}" counts as the default: an answer from 2026-12-08 raises none`);
    }
    // a day set only in the working tree's settings.md, not on main: an earlier day, the only kind
    // that changes what is read (kit-1535)
    const W = project('answers-a19-worktree');
    readyGoal(W, 'Cut-off in the working tree', 'cwt');
    const q = hand(W, { class: 'process-edit', question: 'Read with the cut-off only in the working tree?' }, 'Yes', Date.parse('2026-12-05T12:00:00Z'));
    const sf = path.join(W.F.old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "git"', '"forge": "git", "answer_carry_since": "2026-12-01"'));
    assert.equal(answerMove(W, q), null, 'a day set only in the working tree is not read: main has the default, so an answer from 2026-12-05 raises none');
  });
});
