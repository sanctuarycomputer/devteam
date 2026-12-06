// What is the supervisor's own call is decided and logged, never asked (constitution.md §2, Three
// kinds of decision; supervisor.md §6): on an owner-decision or clarification, ask refuses owner-only
// in a constitutional class or a ladder class on rung 2 or 3, and a question in a constitutional class
// or one on rung 3 that names nothing making it the owner's. A rung-2 class still needs its default.
// The kinds whose job is to ask, a classless question, and what a process doc has the owner rule on
// (a worker's hold on an incident fix, a review-depth trial) are still asked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, line } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RATE = ['--stake', '1', '--urgency', '1'];

test('ask: within the supervisor\'s own authority it is decided, not asked', () => {
  const F = fleetFixture('ask-authority');
  const { old, ok, run } = F;
  try {
    const ask = (args) => run(old, ['ask', ...RATE, ...args], SUP);
    const refused = (args, re, why) => { const r = ask(args); assert.notEqual(r.status, 0, why); assert.match(r.err, re, why); };
    const asked = (args, why) => { const r = ask(args); assert.equal(r.status, 0, `${why}: ${r.err}`); return json(ok(old, ['log', '--id', r.out.trim(), '--json']))[0]; };

    // owner-only is the constitution's word for its owner_only list, never a way past a default or
    // past deciding: refused on an owner-decision or clarification in a listed class on rung 2 or 3
    refused(['--class', 'release-scope', '--reasons', 'owner-only', '--question', 'Move the reports story to the next release?', '--recommendation', 'yes'], /owner-only means the constitution reserves the call to the owner.*release-scope isn't one, it is on rung 2.*below-rung with its --default/, 'owner-only on a rung-2 ladder class');
    refused(['--class', 'add-ticket', '--reasons', 'owner-only', '--question', 'Add a ticket for the export button?', '--recommendation', 'yes'], /add-ticket isn't one, it is constitutional/, 'owner-only on a constitutional class');
    refused(['--class', 'release-scope', '--reasons', 'owner-only', 'missing-info', '--question', 'Which release is the reports story in?', '--recommendation', 'the next'], /Drop owner-only: your other reasons say why/, 'owner-only beside an owner reason');
    refused(['--kind', 'clarification', '--class', 'release-scope', '--reasons', 'owner-only', '--question', 'Is the reports story in this release?', '--recommendation', 'yes'], /release-scope isn't one/, 'owner-only on a clarification in a rung-2 class');
    const oo = asked(['--class', 'gate-change', '--reasons', 'owner-only', '--question', 'Drop the lint check on generated files?', '--recommendation', 'yes'], 'owner-only on an owner_only class');
    assert.deepEqual(oo.why_asked.reasons, ['owner-only']);
    // untouched: rung 1, a classless question (operator.md's governance question, exactly), a class
    // nothing lists, and the kinds whose job is to ask
    asked(['--class', 'release-production', '--reasons', 'owner-only', '--question', 'Ship version 2 to production?', '--recommendation', 'yes'], 'owner-only on a rung-1 class');
    asked(['--kind', 'owner-decision', '--reasons', 'owner-only', '--question', "Should the rule you gave web, 'flags first', become the default for every project on devteam?", '--recommendation', 'yes'], "operator.md's classless governance question");
    asked(['--kind', 'clarification', '--reasons', 'owner-only', '--question', 'Do you want card refunds at all?', '--recommendation', 'yes'], 'a classless clarification');
    asked(['--class', 'chore-start', '--reasons', 'owner-only', '--question', 'Delete the test record?', '--recommendation', 'yes'], 'a kit class the ladder does not list');
    asked(['--kind', 'owner-action', '--reasons', 'owner-only', '--question', 'Please renew the certificate', '--recommendation', 'renew it'], 'an owner-action');
    asked(['--kind', 'proposal', '--reasons', 'owner-only', '--question', 'Add a goal for faster exports?', '--recommendation', 'yes'], 'a proposal');
    asked(['--kind', 'goal-definition', '--reasons', 'owner-only', '--question', 'What does done mean for exports?', '--recommendation', 'under a second'], 'a goal-definition');
    // a review-depth trial is the owner's each time (quality.md §3): asked as supervisor.md §9 says,
    // and with the reason quality.md gives
    const trialQ = asked(['--class', 'improvement-trial', '--no-default', 'a lighter review needs the owner\'s yes', '--question', 'Try a lighter review depth on the next five small tickets?', '--recommendation', 'yes'], 'a review-depth trial as supervisor.md §9 asks it');
    const trialQ2 = asked(['--class', 'improvement-trial', '--reasons', 'owner-only', '--question', 'Try a lighter review on the next ten small tickets?', '--recommendation', 'yes'], 'a review-depth trial with owner-only');
    // and its decide or act needs that yes; any other trial is the supervisor's own
    const act = (args) => run(old, ['act', '--class', 'improvement-trial', ...args], SUP);
    const decide = (args) => run(old, ['decide', '--class', 'improvement-trial', ...args], SUP);
    const noYes = act(['--', 'trial a lighter review depth on the next five small tickets']);
    assert.notEqual(noYes.status, 0, 'a review-depth trial with no owner answer');
    assert.match(noYes.err, /lowers review depth.*--approved <qid>/);
    assert.match(act(['--', 'skip the separate spec and plan reviews on small tickets']).err, /lowers review depth/, 'in other words');
    assert.match(decide(['--', 'trial a lighter review depth on the next ten small tickets']).err, /lowers review depth.*--approved <qid>/, 'a review-depth trial decided with no owner answer');
    const probeTrial = ok(old, ['act', '--class', 'improvement-trial', '--', 'revise the errors probe thresholds, ignore rate from 62% to under 20%'], SUP);
    // lighter tickets to mark (written by hand: their planning is not what this tests)
    const logDir = path.join(old, 'docs/devteam/run/log');
    for (const [i, t] of ['bill-02-a', 'bill-03-b', 'bill-04-c', 'bill-05-d'].entries()) {
      const at = new Date(Date.now() - (10 - i) * 1000).toISOString();
      fs.appendFileSync(path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`), line({ op: 'new', type: 'ticket', id: t, title: t, feature: 'chores', component: 'bill', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`bill/${t}/**`], done_when: ['the lighter ticket merges'], at, by: 'supervisor' }));
    }
    // the owner's yes, cited: an act approved itself, and its lighter tickets marked under it
    ok(old, ['answer', trialQ.id, 'yes']);
    const trial = ok(old, ['act', '--class', 'improvement-trial', '--approved', trialQ.id, '--', 'trial a lighter review depth on the next five small tickets'], SUP);
    ok(old, ['act', '--class', 'improvement-trial', '--refs', 'bill-02-a', trial, '--', 'bill-02-a runs as a lighter ticket'], SUP);
    assert.match(act(['--refs', trial, '--', 'trial a lighter review depth on every ticket of billing']).err, /lowers review depth/, 'a wider new trial citing an old one');
    assert.match(decide(['--refs', 'bill-03-b', trial, '--', 'bill-03-b runs as a lighter ticket']).err, /lowers review depth/, 'a mark is an act, never a decision');
    // decided first, then carried out in other words: the mark reads the decision's trial
    ok(old, ['answer', trialQ2.id, 'yes']);
    const d = ok(old, ['decide', '--class', 'improvement-trial', '--approved', trialQ2.id, '--', 'trial a lighter review depth on the next ten small tickets'], SUP);
    const started = ok(old, ['act', '--decision', d, '--', 'started on the next ten small tickets'], SUP);
    ok(old, ['act', '--class', 'improvement-trial', '--refs', 'bill-03-b', started, '--', 'bill-03-b runs as a lighter ticket'], SUP);
    ok(old, ['act', '--class', 'improvement-trial', '--refs', 'bill-04-c', d, '--', 'bill-04-c runs as a lighter ticket'], SUP);
    // the owner's no, or a yes to another trial, approves no review-depth trial
    const noQ = asked(['--class', 'improvement-trial', '--reasons', 'owner-only', '--question', 'Try a lighter review depth on the reports feature?', '--recommendation', 'yes'], 'a third trial');
    ok(old, ['answer', noQ.id, 'no']);
    assert.match(act(['--approved', noQ.id, '--', 'trial a lighter review depth on the reports feature']).err, /is not the owner's yes to a review-depth trial/, "the owner's no");
    const other = asked(['--class', 'improvement-trial', '--reasons', 'owner-only', '--question', 'Cache the test builds for a week?', '--recommendation', 'yes'], 'another trial');
    ok(old, ['answer', other.id, 'yes']);
    const cache = ok(old, ['decide', '--class', 'improvement-trial', '--approved', other.id, '--', 'cache the test builds for a week'], SUP);
    assert.match(run(old, ['act', '--decision', cache, '--', 'small tickets skip the spec and plan reviews: lighter review depth'], SUP).err, /is not the owner's yes to a review-depth trial/, 'a decision approved for another trial');
    assert.match(act(['--refs', 'bill-05-d', cache, '--', 'bill-05-d runs as a lighter ticket']).err, /lowers review depth/, 'a mark citing an approved trial of something else');
    assert.match(act(['--refs', 'bill-05-d', probeTrial, '--', 'bill-05-d runs as a lighter ticket']).err, /lowers review depth/, 'a mark citing an unapproved trial');
    assert.match(act(['--refs', trial, '--', 'bill-05-d runs as a lighter ticket']).err, /lowers review depth/, 'a mark names its ticket');
    assert.match(act(['--refs', 'bill-05-d', d, '--', 'keep the lighter review depth standing from bill-05-d on']).err, /lowers review depth/, 'a mark that keeps or widens the trial is a new question');
    assert.match(act(['--refs', 'bill-04-c', 'bill-05-d', d, '--', 'bill-04-c and bill-05-d run as lighter tickets']).err, /lowers review depth/, 'a mark names one ticket');
    // never on the owner's silence
    refused(['--class', 'improvement-trial', '--question', 'Try a lighter review depth on the docs tickets?', '--recommendation', 'yes', '--default', 'yes'], /review-depth trial is tried only with the owner's yes.*no --default/, 'a review-depth trial with a default');
    // a trial the owner corrected covers no more marks
    ok(old, ['correct', trial, '--reason', 'stop the lighter trial']);
    assert.match(act(['--refs', 'bill-05-d', trial, '--', 'bill-05-d runs as a lighter ticket']).err, /lowers review depth/, 'a corrected trial');

    // a constitutional class is the supervisor's own call
    refused(['--class', 'add-ticket', '--question', 'Add a ticket for the export button?', '--recommendation', 'yes'], /add-ticket is constitutional.*this is yours to decide: log it as a decision or act \(devteam\.mjs decide --class add-ticket … or act --class add-ticket …\) and report it; the owner corrects it if wrong/, 'a constitutional class');
    refused(['--class', 'add-ticket', '--reasons', 'low-confidence', '--question', 'Add a ticket for the export button?', '--recommendation', 'yes'], /this is yours to decide.*low-confidence alone/, 'low-confidence alone');
    // a single goal is parked only by asking the owner (planning.md §1): never refused as yours
    asked(['--class', 'goal-hold', '--question', 'Park the exports goal while the API is rebuilt?', '--recommendation', 'yes'], 'parking a single goal');
    // the owner's own words asking for it pass, and are kept on the question
    refused(['--class', 'add-ticket', '--owner-said', 'ok', '--question', 'Add a ticket for the import link?', '--recommendation', 'yes'], /at least three words/, 'a bare acknowledgement');
    const said = asked(['--class', 'add-ticket', '--owner-said', 'ask me before adding tickets', '--question', 'Add a ticket for the import button?', '--recommendation', 'yes'], '--owner-said');
    assert.equal(said.owner_said, 'ask me before adding tickets');

    // a ladder class on rung 3: the owner moved it there, so it is decided and reported
    const q = ok(old, ['ask', ...RATE, '--class', 'new-feature', '--question', 'Start the export feature?', '--recommendation', 'yes', '--no-default', 'the test waits for the owner'], SUP);
    ok(old, ['answer', q, 'yes', '--autonomy', '3']);
    refused(['--class', 'new-feature', '--question', 'Start the reports feature?', '--recommendation', 'yes'], /new-feature is on rung 3 \(act and report\).*yours to decide/, 'a rung-3 class with no reason');
    refused(['--class', 'new-feature', '--reasons', 'below-rung', '--question', 'Start the reports feature?', '--recommendation', 'yes'], /yours to decide/, 'below-rung on rung 3');
    // planning.md's stake-3 question for work that serves no goal is asked whatever the rung
    const whether = run(old, ['ask', '--stake', '3', '--urgency', '1', '--class', 'new-feature', '--reasons', 'serves-no-goal', '--question', 'Should we build the reports feature at all?', '--recommendation', 'no'], SUP);
    assert.equal(whether.status, 0, `should we build this at all: ${whether.err}`);
    refused(['--class', 'add-ticket', '--reasons', 'serves-no-goal', '--question', 'Add a ticket for the audit log?', '--recommendation', 'no'], /serves-no-goal is the stake-3/, 'serves-no-goal on a class it is not about');
    refused(['--class', 'new-feature', '--reasons', 'serves-no-goal', '--question', 'Build the audit feature at all?', '--recommendation', 'no'], /serves-no-goal is the stake-3.*--stake 3/, 'serves-no-goal at stake 1');
    assert.match(run(old, ['ask', '--stake', '3', '--urgency', '1', '--class', 'new-feature', '--reasons', 'serves-no-goal', '--question', 'Build the audit feature at all?', '--recommendation', 'no', '--default', 'no'], SUP).err, /serves-no-goal is the stake-3.*no --default/, 'serves-no-goal with a default');
    refused(['--class', 'new-feature', '--question', 'Should we build the audit feature at all?', '--recommendation', 'no'], /--reasons serves-no-goal \(planning\.md/, 'the refusal names that route');
    // the kinds whose job is to ask stay untouched on rung 3
    asked(['--kind', 'one-way-door', '--class', 'new-feature', '--reasons', 'owner-only', '--question', 'Make the reports public?', '--recommendation', 'no'], 'a one-way door with owner-only');
    asked(['--kind', 'owner-action', '--class', 'new-feature', '--question', 'Please invite the reports reviewer', '--recommendation', 'invite them'], 'an owner-action on a rung-3 class');
    const door = asked(['--class', 'new-feature', '--reasons', 'one-way-door', '--question', 'Start the public reports feature?', '--recommendation', 'yes'], 'a rung-3 class with one-way-door');
    assert.equal(door.default, undefined);
    asked(['--class', 'new-feature', '--reasons', 'missing-info', '--question', 'Which customers is the audit feature for?', '--recommendation', 'yes', '--default', 'yes'], 'a rung-3 class with missing-info');

    // escalated is a worker's question: it names the worker's message
    refused(['--class', 'new-feature', '--reasons', 'escalated', '--question', 'Start the billing feature?', '--recommendation', 'yes'], /reason escalated .*--re <m-id>/, 'escalated with no message');
    const note = run(old, ['send', 'supervisor', 'note to self: the billing feature'], SUP);
    if (note.status === 0) refused(['--class', 'new-feature', '--reasons', 'escalated', '--re', /m-\S+/.exec(note.out)?.[0] ?? note.out, '--question', 'Start the billing feature?', '--recommendation', 'yes'], /reason escalated .*worker's \(or planner's\) message/, "escalated on the supervisor's own message");
    const m = ok(old, ['send', 'supervisor', 'is the billing feature ours to start?'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'bill-01-fix' });
    const mid = /m-\S+/.exec(m)?.[0] ?? m;
    asked(['--class', 'new-feature', '--reasons', 'escalated', '--re', mid, '--question', 'Start the billing feature?', '--recommendation', 'yes', '--default', 'yes'], 'escalated with the worker\'s message');

    // rung 2 as before: a default, or --no-default with why
    refused(['--class', 'release-scope', '--reasons', 'below-rung', '--question', 'Move the reports story to the next release?', '--recommendation', 'yes'], /release-scope is on rung 2 \(ask with a default\), so this question needs --default/, 'a rung-2 class');
    asked(['--class', 'release-scope', '--reasons', 'below-rung', '--question', 'Move the reports story to the next release?', '--recommendation', 'yes', '--default', 'yes'], 'a rung-2 class with its default');
    const lc = run(old, ['log-check']);
    assert.equal(lc.status, 0, `the lines it wrote pass log-check: ${lc.out} ${lc.err}`);
  } finally { F.done(); }
});

// supervisor.md §2: a worker holding its incident fix for a person is asked whatever the rung,
// as escalated, naming its blocked message
test('ask: a worker\'s hold on an incident fix is asked on rung 3', () => {
  const F = fleetFixture('ask-authority-hold');
  const { old, ok, run } = F;
  try {
    const at = new Date().toISOString();
    const pid = `p-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    const logDir = path.join(old, 'docs/devteam/run/log');
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`), line({ op: 'new', type: 'problem', title: 'payment errors', severity: 1, realized: true, status: 'open', threatens: [], refs: [], fingerprints: ['web:log:L1'], sensor: 'web', id: pid, at, by: 'supervisor' }));
    const q = ok(old, ['ask', ...RATE, '--class', 'incident-fix', '--blocks', pid, '--question', 'Fix the payment errors?', '--recommendation', 'fix it', '--no-default', 'the test waits for the owner'], SUP);
    ok(old, ['answer', q, 'fix it', '--autonomy', '3', '--scope', 'sev:low']);
    const hold = ['ask', ...RATE, '--class', 'incident-fix', '--blocks', pid, '--question', 'The fix worker is holding: run the migration?', '--recommendation', 'wait for a person', '--no-default', 'the worker is holding for a person'];
    const bare = run(old, hold, SUP);
    assert.notEqual(bare.status, 0, 'with nothing naming the hold it is the supervisor\'s call');
    assert.match(bare.err, /incident-fix \(sev:low\) is on rung 3.*--reasons escalated --re <its blocked message>.*supervisor\.md §2/);
    const m = ok(old, ['send', 'supervisor', 'not confident in the migration: holding for a person', '--kind', 'blocked'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'bill-01-fix' });
    const mid = /m-\S+/.exec(m)?.[0] ?? m;
    const r = run(old, [...hold, '--reasons', 'escalated', '--re', mid], SUP);
    assert.equal(r.status, 0, r.err);
    // a review-depth trial on the log with no owner answer (written by hand: the kit refuses to log one)
    // never covers a lighter ticket's mark
    const aid = `a-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    fs.appendFileSync(path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`), line({ op: 'new', type: 'act', class: 'improvement-trial', what: 'trial a lighter review depth on every ticket', refs: [], reversible: true, id: aid, at, by: 'supervisor' }));
    const mark = run(old, ['act', '--class', 'improvement-trial', '--refs', aid, '--', 'bill-06 runs as a lighter ticket'], SUP);
    assert.notEqual(mark.status, 0, 'a mark citing an unapproved review-depth trial');
    assert.match(mark.err, /lowers review depth/);
  } finally { F.done(); }
});

// --class is the change the owner's answer approves, and the gates look an answer up by it: a question
// kind given as the class approves nothing they check, so the owner would be asked again (supervisor.md §6).
test('ask: a question kind given as --class is refused; an unknown class is refused; --dry-run writes nothing', () => {
  const F = fleetFixture('ask-class-kind');
  const { old, ok, run } = F;
  try {
    const ask = (args) => run(old, ['ask', ...RATE, ...args], SUP);
    for (const k of ['owner-decision', 'owner-action', 'goal-definition', 'goal-approval', 'clarification', 'proposal', 'trust', 'review', 'Owner-Decision']) {
      const r = ask(['--class', k, '--question', 'Land the new strategy?', '--recommendation', 'yes']);
      assert.notEqual(r.status, 0, `--class ${k} is a kind: ${r.out}`);
      assert.match(r.err, new RegExp(`--class ${k} is a question kind, not a class: ask it with --kind ${k.toLowerCase()} instead`), k);
      assert.match(r.err, /strategy-change/, 'the refusal names the owner-only classes');
      assert.match(r.err, /otherwise no --class/);
    }
    assert.equal(json(ok(old, ['log', '--type', 'question', '--json'])).length, 0, 'a refused question is never written');
    // one-way-door is a kind and an owner_only class at once: it passes, with no warning
    const door = ask(['--kind', 'one-way-door', '--class', 'one-way-door', '--question', 'Move the data to the new store for good?', '--recommendation', 'yes']);
    assert.equal(door.status, 0, door.err);
    assert.doesNotMatch(door.err, /question kind|no class the constitution/);
    // the right owner-only class: no warning
    const right = ask(['--class', 'gate-change', '--reasons', 'owner-only', '--question', 'Drop the lint check on generated files?', '--recommendation', 'yes']);
    assert.equal(right.status, 0, right.err);
    assert.doesNotMatch(right.err, /no class the constitution/);
    // a kit class (not in the constitution) and no class: no warning
    for (const args of [['--class', 'improvement-trial', '--reasons', 'owner-only', '--question', 'Try a lighter review on the next ten small tickets?'], ['--question', 'Rename the export button?']]) {
      const r = ask([...args, '--recommendation', 'yes']);
      assert.equal(r.status, 0, r.err);
      assert.doesNotMatch(r.err, /no class the constitution/, args.join(' '));
    }
    // a class nobody knows is refused, the valid ones listed, and nothing is written (the 12-04 probe: "nonsense-x")
    const nOpen = () => json(ok(old, ['log', '--type', 'question', '--json'])).length;
    const before = nOpen();
    const odd = ask(['--class', 'nonsense-x', '--question', 'x', '--recommendation', 'yes']);
    assert.notEqual(odd.status, 0, odd.out);
    assert.match(odd.err, /--class nonsense-x is no class the constitution or the kit knows\. Valid: .*improvement-trial.*strategy-change/);
    assert.match(odd.err, /--dry-run/);
    assert.equal(nOpen(), before, 'a refused question is never written');
    // --dry-run: every check runs (a refusal still refuses), it says what it would ask, and writes nothing
    const dry = ask(['--dry-run', '--class', 'gate-change', '--reasons', 'owner-only', '--question', 'Drop the lint check on generated files?', '--recommendation', 'yes']);
    assert.equal(dry.status, 0, dry.err);
    assert.match(dry.out, /dry run: nothing asked or written/);
    assert.match(dry.out, /kind: owner-decision/);
    assert.match(dry.out, /class: gate-change/);
    assert.match(dry.out, /rung: /);
    assert.match(dry.out, /default: /);
    assert.equal(nOpen(), before, 'a dry run writes nothing');
    const dryBad = ask(['--dry-run', '--class', 'nonsense-x', '--question', 'x', '--recommendation', 'yes']);
    assert.notEqual(dryBad.status, 0);
    assert.match(dryBad.err, /no class the constitution or the kit knows/);
    const dryKind = ask(['--dry-run', '--class', 'owner-decision', '--question', 'x', '--recommendation', 'yes']);
    assert.notEqual(dryKind.status, 0);
    assert.equal(nOpen(), before);
  } finally { F.done(); }
});
