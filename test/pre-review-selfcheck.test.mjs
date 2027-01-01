// The pre-review self-check (worker.md §4): `selfcheck <spec|plan>` reads the committed draft,
// checks what can be read mechanically, lists the rules this fleet's reviewers block on most (the
// kit-wide ones when it has none), records a pass once every rule is ticked with evidence; a
// spec or plan is approved (act --class approve-spec|approve-plan) only as the draft a pass read; and metrics splits first-pass rejection
// by whether the reviewed draft was self-checked. One assertion per behaviour, each with its mutant
// named in the PR. A8 and A10, the approval counts and approval-unchecked, are in
// test/pre-review-selfcheck.approvals.test.mjs (split for time, kit PR #1087).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, line } from './lib/kit.mjs';
import { SPEC, PLAN, RED_1, setup } from './lib/pre-review-selfcheck.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('A1: a spec draft fails the check its mutant breaks, and passes whole', () => {
  const { F, add, commit, sc, failed } = setup('selfcheck-spec');
  try {
    add('sc-01-spec');
    commit('sc-01-spec', { 'spec.md': SPEC });
    assert.deepEqual(failed(sc('sc-01-spec', ['spec']).out), [], 'the whole spec passes every check');
    commit('sc-01-spec', { 'spec.md': SPEC.replace('node test/x.mjs → AssertionError: expected 1', '') });
    assert.deepEqual(failed(sc('sc-01-spec', ['spec']).out), ['red-seen'], 'an empty red seen cell fails red-seen');
    commit('sc-01-spec', { 'spec.md': SPEC.replace('## Today (sources)', '## Background') });
    assert.deepEqual(failed(sc('sc-01-spec', ['spec']).out), ['today-sources'], 'no Today (sources) fails today-sources');
    commit('sc-01-spec', { 'spec.md': SPEC.replace('## Refusals and edges', '## Notes') });
    assert.deepEqual(failed(sc('sc-01-spec', ['spec']).out), ['refusals-and-edges'], 'no Refusals and edges fails refusals-and-edges');
    // an escaped pipe is a pipe inside a cell (GFM, tableCells), not a border: the columns hold
    const piped = SPEC.replace('| C1 | it works | the call is removed | node test/x.mjs → AssertionError: expected 1 (evidence/red-1.txt) |', '| C1 | it matches `a\\|b` | the regex is dropped | rg -n "file\\|share" src → src/a.mjs:3: no match (evidence/red-1.txt) |');
    assert.notEqual(piped, SPEC, 'the row is replaced');
    commit('sc-01-spec', { 'spec.md': piped, 'evidence/red-1.txt': RED_1.replace('  AssertionError: expected 1', '  src/a.mjs:3: no match') });
    const out = sc('sc-01-spec', ['spec']).out;
    assert.deepEqual(failed(out), [], 'escaped pipes in a check and a red seen cell keep the columns');
    assert.equal(out.checks.find((c) => c.check === 'red-evidence').warn, undefined, 'the quoted line after the escaped pipes is read whole');
  } finally { F.done(); }
});

test('A2: a plan draft fails the check its mutant breaks, and passes whole', () => {
  const { F, add, commit, sc, failed } = setup('selfcheck-plan');
  try {
    add('sc-02-plan');
    commit('sc-02-plan', { 'plan.md': PLAN });
    assert.deepEqual(failed(sc('sc-02-plan', ['plan']).out), [], 'the whole plan passes every check');
    commit('sc-02-plan', { 'plan.md': PLAN.replace('- Test it with a fixture (Task 2)', '- Test it with a fixture') });
    assert.deepEqual(failed(sc('sc-02-plan', ['plan']).out), ['tldr-cites-tasks'], 'a bullet citing no task fails');
    commit('sc-02-plan', { 'plan.md': PLAN.replace('(Task 2)', '(Task 9)') });
    const o = sc('sc-02-plan', ['plan']).out;
    assert.deepEqual(failed(o), ['tldr-cites-tasks'], 'a citation of a task the plan lacks fails');
    assert.match(o.checks.find((c) => c.check === 'tldr-cites-tasks').why, /Task 9/);
    commit('sc-02-plan', { 'plan.md': PLAN.replace('**Files:** src/a.mjs\n', '') });
    assert.deepEqual(failed(sc('sc-02-plan', ['plan']).out), ['tasks-buildable'], 'a task with no Files line fails');
    commit('sc-02-plan', { 'plan.md': PLAN.replace('Model: fast', '') });
    assert.deepEqual(failed(sc('sc-02-plan', ['plan']).out), ['tasks-buildable'], 'a task with no Model line fails');
    commit('sc-02-plan', { 'plan.md': PLAN.replace('## TL;DR', '## Summary') });
    assert.ok(failed(sc('sc-02-plan', ['plan']).out).includes('tldr-shape'), 'no TL;DR fails its shape');
    // a bullet nested by a tab is nested (an uncited one is Minor, not this gate's); a no-task reason may hold parentheses
    commit('sc-02-plan', { 'plan.md': PLAN.replace('- Test it with a fixture (Task 2)\n', '- Test it with a fixture (Task 2)\n\t- one fixture, no network\n').replace('(no task: context)', '(no task: context (what the reader knows))') });
    assert.deepEqual(failed(sc('sc-02-plan', ['plan']).out), [], 'a tab-nested bullet needs no citation, and a reason with parentheses cites');
  } finally { F.done(); }
});

test('A2b: a bare fast task on a ticket rated high fails; a reason or a ruling on its Model line passes; a ticket rated neither is unaffected', () => {
  const { F, add, commit, sc, failed } = setup('selfcheck-fast-high');
  const why = (o) => o.checks.find((c) => c.check === 'fast-on-high')?.why;
  try {
    // risk: high, Task 1 a bare fast: fails, naming the task and worker.md §3
    add('sc-31-risk', { risk: 'high', uncertainty: 'low' });
    commit('sc-31-risk', { 'plan.md': PLAN });
    const r = sc('sc-31-risk', ['plan']).out;
    assert.deepEqual(failed(r), ['fast-on-high'], 'a bare fast task on a risk: high ticket fails');
    assert.match(why(r), /^Task 1 is Model: fast with no reason and no ruling on a ticket with risk: high: worker\.md §3/);
    // uncertainty: high: fails the same way
    add('sc-32-unc', { risk: 'normal', uncertainty: 'high' });
    commit('sc-32-unc', { 'plan.md': PLAN });
    const u = sc('sc-32-unc', ['plan']).out;
    assert.deepEqual(failed(u), ['fast-on-high'], 'a bare fast task on an uncertainty: high ticket fails');
    assert.match(why(u), /^Task 1 .*uncertainty: high.*worker\.md §3/);
    // a reason after fast on its Model line passes (worker.md §3)
    commit('sc-31-risk', { 'plan.md': PLAN.replace('Model: fast\n', 'Model: fast (running commands and recording results)\n') });
    assert.deepEqual(failed(sc('sc-31-risk', ['plan']).out), [], 'a reason in parentheses passes');
    // a ruling on the Model line, copied under ## Rulings (worker.md §7), passes; the bare id and its -supervisor form are one ruling
    const ID = 'm-20261201-101500123';
    const rulings = `\n## Rulings\n\n- ${ID} (supervisor): Task 1 may be fast\n`;
    commit('sc-31-risk', { 'plan.md': PLAN.replace('Model: fast\n', `Model: fast (${ID}-supervisor)\n`) + rulings });
    assert.deepEqual(failed(sc('sc-31-risk', ['plan']).out), [], 'a suffixed id on the Model line matches the bare id under ## Rulings');
    // an id the plan's ## Rulings doesn't carry is no ruling, and no reason either
    commit('sc-31-risk', { 'plan.md': PLAN.replace('Model: fast\n', `Model: fast (ruling ${ID})\n`) });
    assert.deepEqual(failed(sc('sc-31-risk', ['plan']).out), ['fast-on-high'], 'a ruling id not under ## Rulings does not count');
    // a ruling id elsewhere in the task, off its Model line, doesn't pass a bare fast
    commit('sc-31-risk', { 'plan.md': PLAN.replace('Model: fast\n', `Model: fast\nSee ruling ${ID} for the scope.\n`) + rulings });
    assert.deepEqual(failed(sc('sc-31-risk', ['plan']).out), ['fast-on-high'], 'a ruling id off the Model line does not pass');
    // several bare fast tasks are named in one failure
    commit('sc-31-risk', { 'plan.md': PLAN.replace('- Model: `strong`', '- Model: `fast`') });
    const two = sc('sc-31-risk', ['plan']).out;
    assert.deepEqual(failed(two), ['fast-on-high']);
    assert.match(why(two), /^Task 1, 2 are Model: fast with no reason/, 'both tasks are named in one failure');
    // a fenced block and inline code are not the task's Model line, and a Task heading in a fence is no task
    const mentions = PLAN.replace('Model: fast\n', 'A mechanical task says `Model: fast`.\n```md\n### Task 3: example\nModel: fast\n```\nModel: strong\n');
    commit('sc-31-risk', { 'plan.md': mentions });
    assert.deepEqual(failed(sc('sc-31-risk', ['plan']).out), [], 'fenced and inline mentions of fast are ignored, and the fenced Task 3 is no task');
    // every task strong on a high ticket passes
    commit('sc-32-unc', { 'plan.md': PLAN.replace('Model: fast', 'Model: strong') });
    assert.deepEqual(failed(sc('sc-32-unc', ['plan']).out), [], 'all strong on a high ticket passes');
    // a ticket rated risk: normal, uncertainty: low: the bare fast task is not this check's, and the check isn't listed
    add('sc-33-low', { risk: 'normal', uncertainty: 'low' });
    commit('sc-33-low', { 'plan.md': PLAN });
    const l = sc('sc-33-low', ['plan']).out;
    assert.deepEqual(failed(l), [], 'a fast task on a ticket rated neither high passes');
    assert.equal(l.checks.some((c) => c.check === 'fast-on-high'), false, 'and the check is not run');
  } finally { F.done(); }
});

test('A2c: fast-on-high reads fences as CommonMark does, every Model line form, and no placeholder as a reason', () => {
  const { F, add, commit, sc, failed } = setup('selfcheck-fast-forms');
  const why = (o) => o.checks.find((c) => c.check === 'fast-on-high')?.why;
  // a plan whose task N carries tasks[N-1] (its Files line included unless the entry has one)
  const planOf = (tasks, tail = '') => `# Plan\n\n## TL;DR\n\n- Build it (Task 1)\n\n## Tasks\n\n${tasks.map((t, i) => `### Task ${i + 1}: t\n\n${/Files:/.test(t) ? '' : '**Files:** src/a.mjs\n'}${t}\n`).join('\n')}${tail}`;
  const named = (plan) => { commit('sc-34-forms', { 'plan.md': plan }); const o = sc('sc-34-forms', ['plan']).out; return failed(o).includes('fast-on-high') ? why(o).match(/^Task ([\d, ]+) (?:is|are)/)[1] : ''; };
  try {
    add('sc-34-forms', { risk: 'high', uncertainty: 'low' });
    // a task-list item, a numbered item, a field after another field, a line indented four spaces: each read
    assert.equal(named(planOf(['- [ ] Model: fast', '1. Model: fast', '- Files: src/a.mjs; Model: fast', '    Model: fast', 'Model: strong'])), '1, 2, 3, 4', 'every Model line form is read');
    assert.equal(named(planOf(['- [ ] Model: fast (moves a file)', '1. Model: fast (moves a file)', '- Files: src/a.mjs; Model: fast (moves a file)', '    Model: fast (moves a file)', '1) Model: fast (moves a file)'])), '', 'and each form with a reason passes');
    // a fast declaration that isn't a task's own field (prose) fails rather than passing unread
    assert.equal(named(planOf(['Every task here is Model: fast by default.', 'Model: strong'])), '1', 'an unparsed fast declaration fails');
    // none of these is a reason
    assert.equal(named(planOf(['Model: fast (<why>)', 'Model: fast <!-- say why later -->', 'Model: fast | Files: src/a.mjs', 'Model: fast (TBD)', 'Model: fast or strong', 'Model: fast. Files: src/a.mjs', 'Model: fast (a port by fixed rules)'])), '1, 2, 3, 4, 5, 6', 'a placeholder, a comment, another field, TBD and "or strong" are no reason; a real one is');
    // an opener whose info string holds a backtick is inline code, not a fence: the task after it is read
    assert.equal(named(planOf(['Model: strong\n  ```sh run `npm test` here', 'Model: fast'], '\n```\ncode\n```\n')), '2', 'a backtick in the info string opens no fence');
    // a closer with text after it closes nothing, and a fence never closed is no fence: the task after it is read
    assert.equal(named(planOf(['Model: strong\n```js\nx()\n``` not a closer', 'Model: fast'])), '2', 'an unclosed fence hides no task');
    // a fence that does close hides its Task heading and its Model line
    assert.equal(named(planOf(['```md\n### Task 9: example\nModel: fast\n```\nModel: strong'])), '', 'a closed fence is skipped');
    // a ruling inside a fenced example under ## Rulings is no ruling
    const ID = 'm-20261201-101500123';
    assert.equal(named(planOf([`Model: fast (${ID})`], `\n## Rulings\n\n\`\`\`\n- ${ID}: an example\n\`\`\`\n`)), '1', 'a ruling in a fenced block does not count');
    assert.equal(named(planOf([`Model: fast (${ID})`], `\n## Rulings\n\n- ${ID}: Task 1 may be fast\n`)), '', 'the same ruling outside the fence does');
    // a CRLF draft: its fences are fences all the same, so a fenced task is no task and a fenced ruling no ruling
    const crlf = (t) => t.replace(/\n/g, '\r\n');
    commit('sc-34-forms', { 'plan.md': crlf(planOf(['```md\n### Task 9: example\nModel: fast\n```\nModel: strong'])) });
    const c = sc('sc-34-forms', ['plan']).out;
    assert.deepEqual(failed(c), [], 'a CRLF fenced Task heading is no task (no Files line asked of it) and its fast is not read');
    assert.equal(named(crlf(planOf([`Model: fast (${ID})`], `\n## Rulings\n\n\`\`\`\n- ${ID}: an example\n\`\`\`\n`))), '1', 'a CRLF fenced ruling does not count');
  } finally { F.done(); }
});

test('A3: the rules come from this fleet\'s top blocking rules, else the kit-wide ones', () => {
  const { F, add, commit, sc } = setup('selfcheck-rules');
  try {
    add('sc-03-rules');
    commit('sc-03-rules', { 'spec.md': SPEC });
    const before = sc('sc-03-rules', ['spec']).out;
    assert.equal(before.rules_from, 'kit-wide');
    assert.deepEqual(before.rules.map((r) => r.rule), ['worker.md §4']);
    // another ticket's first spec pass, rejected today on a rule of this project's own
    add('sc-04-other');
    const today = new Date().toISOString().slice(0, 10);
    commit('sc-04-other', { 'reviews/spec-1.md': `- Reviewer: sub\n- Date: ${today}\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n| F1 | Important | code-style.md §2 | spec | weak-check: x | fixed |\n\nVerdict: CHANGES ${'a'.repeat(40)}\n` });
    const after = sc('sc-03-rules', ['spec']).out;
    assert.equal(after.rules_from, 'this fleet, last 7 days');
    assert.deepEqual(after.rules.map((r) => r.rule), ['code-style.md §2']);
  } finally { F.done(); }
});

test('A3b: a rule written many ways is one rule, by its document and section, and gets its plan hint', () => {
  const { F, add, commit, sc } = setup('selfcheck-rule-keys');
  try {
    add('sc-31-rules');
    commit('sc-31-rules', { 'plan.md': PLAN });
    // first plan passes rejected today, citing worker.md §4 and quality.md §6 as reviewers write them
    const today = new Date().toISOString().slice(0, 10);
    const rec = (rows) => `- Reviewer: sub\n- Date: ${today}\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n${rows.map((r, i) => `| F${i + 1} | Important | ${r} | plan | defect: x | fixed |\n`).join('')}\nVerdict: CHANGES ${'a'.repeat(40)}\n`;
    add('sc-32-other');
    // an id is the key even when the rule also cites a document's section
    commit('sc-32-other', { 'reviews/plan-1.md': rec(['worker.md §4 (buildable as written)', '`process/worker.md` §4 (the plan is buildable as written: the command)', 'quality.md §6; worker.md §4 (TL;DR)', 'L-TEST-1 (a test per behaviour, worker.md §4)']) });
    add('sc-33-other');
    // a kit document named bare is that document; a name that is no document keeps its text
    commit('sc-33-other', { 'reviews/plan-1.md': rec(['worker §4 (plan buildable as written)', 'Worker §4 (the commands run)', '`governance/quality.md` §6 (a TL;DR that says something)', 'quality §6 (the TL;DR)', 'L-TEST-1', 'design §7 (the layout)', "the spec's §3 (its check)"]) });
    const o = sc('sc-31-rules', ['plan']).out;
    assert.deepEqual(o.rules.map((r) => [r.rule, r.count]), [['worker.md §4', 4], ['quality.md §6', 3], ['L-TEST-1', 2]], 'each spelling counts toward one rule, and the three slots hold three rules');
    const top = JSON.parse(F.sup(['metrics', '--json'])).reviews.by_stage.plan.last_7d.top_blocking_rules;
    assert.deepEqual(top.slice(3).map((r) => r.rule).sort(), ['design §7 (the layout)', "the spec's §3 (its check)"], 'a section of what is no document keeps its text');
    const hint = (rule) => o.rules.find((r) => r.rule === rule).hint;
    assert.match(hint('worker.md §4'), /run each step's command as written/, 'buildable as written asks for the steps run in order, not their shape');
    assert.match(hint('worker.md §4'), /each check fails when the behaviour breaks, and its red run is its own assertion, seen failing/, 'and for each check seen red on its own assertion');
    assert.match(hint('quality.md §6'), /"every", "all", "each" or "full"/, 'the TL;DR rule names the overclaim and the finishing steps');
    assert.match(hint('L-TEST-1'), /^re-read L-TEST-1/, 'a rule with no hint of its own is re-read');
  } finally { F.done(); }
});

test('A4: a pass needs every rule ticked with evidence, and only a run with ticks is recorded', () => {
  const { F, add, commit, sc } = setup('selfcheck-ticks');
  try {
    add('sc-05-ticks');
    const sha = commit('sc-05-ticks', { 'plan.md': PLAN });
    const lines = () => json(F.sup(['log', '--type', 'phase', '--by', 'sc-05-ticks', '--json'])).filter((p) => p.selfcheck);
    const bare = sc('sc-05-ticks', ['plan']);
    assert.equal(bare.status, 1, 'unticked is not a pass');
    assert.equal(lines().length, 0, 'a run with no ticks records nothing');
    const thin = sc('sc-05-ticks', ['plan', '--tick', '1: ok', '2: checked every bullet against its task']);
    assert.equal(thin.out.ok, false, 'evidence of "ok" is no tick');
    assert.ok(thin.out.problems.some((p) => /worker\.md §4/.test(p)));
    const good = sc('sc-05-ticks', ['plan', '--tick', '1: every task has Files, a test first and its command', 'quality.md §6: opened Task 1 and 2 for each bullet; they do it']);
    assert.equal(good.status, 0, good.err);
    assert.equal(good.out.ok, true);
    const got = lines();
    assert.equal(got.length, 2, 'both ticked runs are recorded');
    assert.deepEqual([got[0].selfcheck.ok, got[1].selfcheck.ok], [false, true]);
    assert.equal(got[1].sha, sha, 'the line names the commit it checked');
    assert.equal(got[1].selfcheck.draft, F.g(['rev-parse', `${sha}:docs/devteam/project/tickets/sc-05-ticks/plan.md`], F.old), 'and the draft it read, by its blob');
    assert.deepEqual(got[1].selfcheck.ticks.map((t) => t.rule), ['worker.md §4', 'quality.md §6']);
    assert.equal(F.run(F.old, ['log-check']).status, 0, 'the line passes log-check');
  } finally { F.done(); }
});

test('A5: approve-spec and approve-plan approve only the draft a passing self-check read', () => {
  const { F, add, commit, W, sc } = setup('selfcheck-approve');
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const approve = (id, stage, ...extra) => F.run(F.old, ['act', '--class', `approve-${stage}`, '--refs', id, ...extra, '--', `${stage} ok`], SUP);
  const SPEC_TICK = ['spec', '--tick', '1: ran C1 against main; its red line is in the table'];
  const PLAN_TICK = ['plan', '--tick', '1: every task has Files, a test first and its command', 'quality.md §6: opened Task 1 and 2 for each bullet; they do it'];
  const acts = (id) => json(F.sup(['log', '--type', 'act', '--json'])).filter((a) => a.refs?.[0] === id);
  try {
    // no check: refused, naming the command; after one, approved, and the act names the draft
    add('sc-06-send');
    commit('sc-06-send', { 'spec.md': SPEC });
    F.ok(F.old, ['phase', 'spec'], W('sc-06-send'));
    const none = approve('sc-06-send', 'spec');
    assert.notEqual(none.status, 0, 'refused before a self-check');
    assert.match(none.err, /approve-spec refused: sc-06-send's spec has no passing self-check: the worker runs `devteam\.mjs selfcheck spec`/);
    // the request is refused too, naming the command (test/selfcheck-before-review.test.mjs holds it to its mutants)
    const ask = F.run(F.old, ['send', 'supervisor', 'spec reviewed; approve please', '--kind', 'review-request'], W('sc-06-send'));
    assert.notEqual(ask.status, 0, 'a review request of an unchecked spec is refused');
    assert.match(ask.err, /review-request refused: .*selfcheck spec/);
    assert.equal(sc('sc-06-send', SPEC_TICK).status, 0);
    assert.match(approve('sc-06-send', 'spec').out, /^a-/);
    const blob = F.g(['rev-parse', 'ticket/sc-06-send:docs/devteam/project/tickets/sc-06-send/spec.md'], F.old);
    assert.deepEqual(acts('sc-06-send').pop().selfcheck, { draft: blob }, 'the approval names the draft it approved');
    // a spec re-scoped after its approval is another draft: approving it again waits for a fresh check
    commit('sc-06-send', { 'spec.md': SPEC.replace('it lasts', 'it lasts a restart') });
    const again = approve('sc-06-send', 'spec');
    assert.notEqual(again.status, 0, 're-approval of a changed spec refused');
    assert.match(again.err, /not the draft its last passing self-check read.*selfcheck spec/);
    assert.equal(sc('sc-06-send', ['spec', '--tick', '1: ran C1 against main again; the red line is unchanged']).status, 0);
    assert.match(approve('sc-06-send', 'spec').out, /^a-/);
    // one ticket per approval act: approvalOf counts an act for every ref, and the act's checks read the first
    add('sc-14-two');
    commit('sc-14-two', { 'spec.md': SPEC.replace('it works', 'it works twice') });
    assert.equal(sc('sc-14-two', SPEC_TICK).status, 0);
    const both = F.run(F.old, ['act', '--class', 'approve-spec', '--refs', 'sc-06-send', 'sc-14-two', '--', 'specs ok'], SUP);
    assert.notEqual(both.status, 0, 'a second ticket in refs is refused, checked or not');
    assert.match(both.err, /approve-spec approves one ticket per act: sc-06-send first, and sc-14-two is a ticket too; log an act for each/);
    // and through a decision that names both
    const d = F.ok(F.old, ['decide', '--class', 'approve-spec', '--refs', 'sc-06-send', 'sc-14-two', '--', 'approve both specs'], SUP).trim();
    assert.match(d, /^d-/);
    const viaD = F.run(F.old, ['act', '--decision', d, '--', 'specs ok'], SUP);
    assert.notEqual(viaD.status, 0, 'a decision naming two tickets is refused at its act');
    assert.match(viaD.err, /approves one ticket per act: .*decide again for each ticket/);
    assert.ok(!json(F.sup(['log', '--type', 'act', '--json'])).some((a) => /^approve-/.test(a.class) && (a.refs ?? []).includes('sc-14-two')), 'nothing approved sc-14-two');
    // an act approves its first ref only: an id that becomes a ticket after the act was logged isn't approved by it
    const specCounts = () => json(F.sup(['metrics', '--json'])).approvals.by_stage.spec;
    assert.match(F.ok(F.old, ['act', '--class', 'approve-spec', '--refs', 'sc-06-send', 'sc-21-later', '--', 'spec ok'], SUP), /^a-/, 'not a ticket yet: the act takes it');
    const counted = specCounts();
    add('sc-21-later');
    commit('sc-21-later', { 'spec.md': 'garbage spec\n' });
    const later = json(F.sup(['status', '--json'])).tickets.find((t) => t.id === 'sc-21-later');
    assert.notEqual(later.stage, "spec'd", 'the ticket added later reads as not approved');
    assert.deepEqual(specCounts(), counted, 'and metrics counts no approval for it');
    // a plan whose ticket has an unanswered one-way door doesn't ride in second behind a plan that may be approved
    add('sc-16-plan');
    commit('sc-16-plan', { 'plan.md': PLAN });
    assert.equal(sc('sc-16-plan', PLAN_TICK).status, 0);
    F.sup(['ticket', 'add', 'sc-17-door', '--json', JSON.stringify({ title: 'sc-17-door', feature: 'selfc', component: 'web', kind: 'build', size: 'S', risk: 'high', serves: ['SC-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'], one_way_doors: ['move the data'] })]);
    // risk: high, so every task is strong (worker.md §3; selfcheck's fast-on-high)
    commit('sc-17-door', { 'plan.md': PLAN.replace('Model: fast', 'Model: strong') });
    assert.equal(sc('sc-17-door', PLAN_TICK).status, 0);
    assert.match(approve('sc-17-door', 'plan').err, /lists one-way doors/, 'alone, the door refuses it');
    const door = F.run(F.old, ['act', '--class', 'approve-plan', '--refs', 'sc-16-plan', 'sc-17-door', '--', 'plans ok'], SUP);
    assert.notEqual(door.status, 0, 'a door ticket second is refused');
    assert.match(door.err, /approve-plan approves one ticket per act: sc-16-plan first, and sc-17-door is a ticket too/);
    // refs that are no ticket (a sha, a message) still ride along
    const head = F.g(['rev-parse', 'ticket/sc-16-plan'], F.old);
    assert.match(F.ok(F.old, ['act', '--class', 'approve-plan', '--refs', 'sc-16-plan', head, '--', 'plan ok'], SUP), /^a-/);
    assert.deepEqual(Object.keys(acts('sc-16-plan').pop().selfcheck), ['draft'], 'the act records its one draft');
    // a combined spec and plan ask with a broken plan: the spec approves, the plan does not
    add('sc-12-both');
    commit('sc-12-both', { 'spec.md': SPEC, 'plan.md': PLAN.replace(/ \(Task 1\)/g, '') });
    F.ok(F.old, ['phase', 'plan'], W('sc-12-both'));
    assert.equal(sc('sc-12-both', SPEC_TICK).status, 0);
    assert.equal(sc('sc-12-both', PLAN_TICK).status, 1, 'the plan fails its own check');
    assert.match(F.run(F.old, ['send', 'supervisor', 'spec and plan ready for approve-spec and approve-plan', '--kind', 'review-request'], W('sc-12-both')).err, /review-request refused: your plan has no passing self-check/);
    F.ok(F.old, ['send', 'supervisor', 'spec and plan ready for approve-spec and approve-plan', '--kind', 'review-request', '--no-selfcheck', 'the plan check fails on purpose here'], W('sc-12-both'));
    assert.match(approve('sc-12-both', 'spec').out, /^a-/);
    const plan = approve('sc-12-both', 'plan');
    assert.notEqual(plan.status, 0, 'the unchecked plan is not approved');
    assert.match(plan.err, /approve-plan refused: sc-12-both's plan has no passing self-check: the worker runs `devteam\.mjs selfcheck plan`/);
    // at any phase: a ticket that logged build before its plan's approval is still asked
    F.ok(F.old, ['phase', 'build'], W('sc-12-both'));
    assert.notEqual(approve('sc-12-both', 'plan').status, 0, 'the phase is not read');
    // a draft not committed: refused, saying so
    add('sc-13-none');
    assert.match(approve('sc-13-none', 'spec').err, /no spec\.md for sc-13-none on ticket\/sc-13-none/);
    // no worker draft checked: --no-selfcheck says why, and the act records it; a short or bare reason is refused
    assert.match(approve('sc-13-none', 'spec', '--no-selfcheck').err, /--no-selfcheck "<why>"/);
    assert.match(approve('sc-13-none', 'spec', '--no-selfcheck', 'trust me').err, /20 characters or more/);
    // a skip approves a committed draft, and records which: none committed, it is refused
    const early = approve('sc-13-none', 'spec', '--no-selfcheck', 'the owner wrote this spec in the goal design');
    assert.notEqual(early.status, 0, 'a skip with no committed draft is refused');
    assert.match(early.err, /approve-spec refused: no spec\.md for sc-13-none on ticket\/sc-13-none: --no-selfcheck approves a committed draft/);
    commit('sc-13-none', { 'spec.md': 'the owner\'s spec, in their words\n' });
    assert.match(approve('sc-13-none', 'spec', '--no-selfcheck', 'the owner wrote this spec in the goal design').out, /^a-/);
    const ownBlob = F.g(['rev-parse', 'ticket/sc-13-none:docs/devteam/project/tickets/sc-13-none/spec.md'], F.old);
    assert.deepEqual(acts('sc-13-none').pop().selfcheck, { skipped: 'the owner wrote this spec in the goal design', draft: ownBlob });
    assert.match(F.run(F.old, ['act', '--class', 'merge-word', '--refs', 'sc-13-none', '--no-selfcheck', 'not an approval of a draft at all', '--', 'x'], SUP).err, /--no-selfcheck goes with approve-spec and approve-plan only/);
    // a ticket approved before (a line from an older kit, no selfcheck field) is untouched: nothing re-asks it
    add('sc-11-past');
    commit('sc-11-past', { 'spec.md': 'no longer the shape\n' });
    const at = new Date(Date.now() - 60000);
    const stamp = `${at.toISOString().slice(0, 10).replace(/-/g, '')}-${at.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
    const logFile = path.join(F.old, `docs/devteam/run/log/supervisor-${at.toISOString().slice(0, 7)}.jsonl`);
    ['approve-spec', 'approve-plan'].forEach((cls, k) => fs.appendFileSync(logFile, line({ id: `a-${stamp.slice(0, -1)}${k}-supervisor`, op: 'new', at: at.toISOString(), by: 'supervisor', type: 'act', class: cls, what: 'ok', refs: ['sc-11-past'], reversible: true })));
    F.ok(F.old, ['phase', 'build'], W('sc-11-past'));
    F.ok(F.old, ['send', 'supervisor', 'the contract word, please', '--kind', 'review-request'], W('sc-11-past'));
    assert.equal(F.run(F.old, ['log-check']).status, 0, 'every line passes log-check, the new act field included');
  } finally { F.done(); }
});

test('A6: metrics splits first-pass rejection by whether the reviewed draft was self-checked', () => {
  const { F, add, commit, sc } = setup('selfcheck-metrics');
  try {
    const today = new Date().toISOString().slice(0, 10);
    const rec = (verdict, sha) => `- Reviewer: sub\n- Date: ${today}\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n\nVerdict: ${verdict} ${sha}\n`;
    add('sc-08-checked');
    const checked = commit('sc-08-checked', { 'spec.md': SPEC });
    assert.equal(sc('sc-08-checked', ['spec', '--tick', '1: ran C1 against main; its red line is in the table']).status, 0);
    // the reviewed draft descends from the checked one
    const reviewed = commit('sc-08-checked', { 'notes.md': 'a later commit\n' });
    assert.notEqual(reviewed, checked);
    commit('sc-08-checked', { 'reviews/spec-1.md': rec('APPROVE', reviewed) });
    add('sc-09-unchecked');
    const plain = commit('sc-09-unchecked', { 'spec.md': SPEC });
    commit('sc-09-unchecked', { 'reviews/spec-1.md': rec('CHANGES', plain) });
    // a records-in-home review: its Verdict names a code commit this repo doesn't have, and - Records: the
    // records commit it read; the draft is read there
    add('sc-10-home');
    const homeRec = commit('sc-10-home', { 'spec.md': SPEC });
    assert.equal(sc('sc-10-home', ['spec', '--tick', '1: ran C1 against main; its red line is in the table']).status, 0);
    commit('sc-10-home', { 'reviews/spec-1.md': rec('APPROVE', 'b'.repeat(40)).replace(`- Date: ${today}`, `- Date: ${today}\n- Records: ${homeRec}`) });
    // a check logged after a review with a time (re-run after its rejection) doesn't count for that review
    add('sc-15-late');
    const late = commit('sc-15-late', { 'spec.md': SPEC });
    const reviewedAt = new Date(Date.now() - 120000).toISOString().slice(0, 16) + 'Z';
    commit('sc-15-late', { 'reviews/spec-1.md': rec('CHANGES', late).replace(`- Date: ${today}`, `- Date: ${reviewedAt}`) });
    assert.equal(sc('sc-15-late', ['spec', '--tick', '1: ran C1 against main; its red line is in the table']).status, 0);
    const st = json(F.sup(['metrics', '--json'])).reviews.by_stage.spec;
    assert.deepEqual(st.self_checked, { first_passes: 2, rejected: 0, rejection_rate: 0 });
    assert.deepEqual(st.unchecked, { first_passes: 2, rejected: 2, rejection_rate: 1 }, 'the late check left its review unchecked');
    assert.deepEqual(st.last_7d.self_checked, { first_passes: 2, rejected: 0, rejection_rate: 0 });
    assert.deepEqual(st.last_7d.unchecked, { first_passes: 2, rejected: 2, rejection_rate: 1 });
  } finally { F.done(); }
});

test('A9: log-check holds the selfcheck fields to their shape', () => {
  const { F, add, commit, sc } = setup('selfcheck-schema');
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  try {
    add('sc-20-shape');
    commit('sc-20-shape', { 'spec.md': SPEC });
    assert.equal(sc('sc-20-shape', ['spec', '--tick', '1: ran C1 against main; its red line is in the table']).status, 0);
    F.ok(F.old, ['act', '--class', 'approve-spec', '--refs', 'sc-20-shape', '--', 'spec ok'], SUP);
    const dir = path.join(F.old, 'docs/devteam/run/log');
    const raw = (re) => { for (const f of fs.readdirSync(dir)) for (const l of cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8').split('\n')) if (re.test(l)) return { file: path.join(dir, f), o: JSON.parse(l) }; return null; };
    const act = raw(/"class":"approve-spec".*"selfcheck"/);
    const phase = raw(/"selfcheck":\{"stage":"spec"/);
    assert.ok(act && phase, 'the act and the check line are in the log');
    // a copy of a line under a fresh id (its milliseconds moved), changed by edit; log-check's verdict on it
    let n = 0;
    const tried = ({ file, o }, edit) => {
      const before = cliRead(fs.readFileSync, fs, file, 'utf8');
      n++;
      const id = o.id.replace(/^(\w-\d{8}-\d{6})(\d{3})/, (_, h, ms) => `${h}${String((Number(ms) + 500 + n) % 1000).padStart(3, '0')}`);
      try { fs.appendFileSync(file, line(edit({ ...o, id }))); const r = F.run(F.old, ['log-check']); return { status: r.status, said: `${r.out}\n${r.err}` }; } finally { fs.writeFileSync(file, before); }
    };
    assert.equal(tried(act, (o) => o).status, 0, 'a well-formed copy passes');
    const none = tried(act, (o) => ({ ...o, selfcheck: {} }));
    assert.notEqual(none.status, 0, 'an empty selfcheck is refused');
    assert.match(none.said, /selfcheck\.draft is required/);
    const bare = tried(act, (o) => ({ ...o, selfcheck: { skipped: 'skipped, naming no draft at all' } }));
    assert.notEqual(bare.status, 0, 'a skip naming no draft is refused');
    assert.match(bare.said, /selfcheck\.draft is required/);
    assert.equal(tried(act, (o) => ({ ...o, selfcheck: { ...o.selfcheck, skipped: 'skipped, and the draft it approved' } })).status, 0, 'a skip with its draft passes');
    const mid = tried(phase, (o) => ({ ...o, selfcheck: { ...o.selfcheck, draft: 'a'.repeat(50) } }));
    assert.notEqual(mid.status, 0, 'a 50-character draft id is refused');
    assert.match(mid.said, /selfcheck\.draft "a{40}" does not match/);
    assert.equal(F.run(F.old, ['log-check']).status, 0, 'the log is as it was');
  } finally { F.done(); }
});

test('A7: worker.md §4, quality.md §6 and supervisor.md step 8 name the self-check', () => {
  const md = cliRead(fs.readFileSync, fs, path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'docs/devteam/process/worker.md'), 'utf8');
  assert.match(md, /Then run the self-check on the committed draft, before its review starts: `devteam\.mjs selfcheck <spec\|plan>`/);
  assert.match(md, /`selfcheck spec` passes on the committed draft; review `reviews\/spec-1\.md`/);
  assert.match(md, /`selfcheck plan` passes on the committed draft; review `reviews\/plan-1\.md`/);
  const doc = (rel) => cliRead(fs.readFileSync, fs, path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'docs/devteam', rel), 'utf8');
  // quality.md §6: the citation rule's review severity, and the approval's stricter wait beside the TL;DR refusal
  const q = doc('governance/quality.md');
  assert.match(q, /`act --class approve-plan` also waits for a passing `selfcheck plan` on the committed plan \(`worker\.md` §4\)\. `selfcheck plan` fails:\n\n- a top-level TL;DR bullet with no `\(Task N…\)` or `\(no task: …\)` citation, so `\(T3\)` fails it \(top-level means at most one space before its marker; two spaces or a tab nest it\)/);
  assert.match(q, /\*\*At the approval,\*\* a plan drafted before the self-check is reshaped until `selfcheck plan` passes, or approved with `act … --no-selfcheck "<why>"`, which the act logs and `metrics` counts/);
  // supervisor.md step 8: the finding's window, and drafts reviewed before the self-check shipped
  const sup = doc('process/supervisor.md');
  assert.match(sup, /raises `approval-unchecked <ticket> <stage>` for an approval in the last 7 days, until the ticket merges or is superseded/);
  assert.match(sup, /A draft approved on a review round committed before the self-check reached this fleet .* can be approved with `--no-selfcheck "reviewed before the self-check"`: it is counted `skipped` and raises nothing while the draft stays as approved, rulings added under its `## Rulings` aside; a round reviewed after it is not exempt, and reshaping the draft instead means a reshaped draft/);
  assert.match(sup, /`--no-selfcheck "<why>"` approves a committed draft no worker checked .*: it refuses while no `<stage>\.md` is committed on `ticket\/<id>`, and the act records why and which draft/);
  assert.match(sup, /A rewritten history \(a rebase or squash of the ticket branch\) can date a review made before the release after it, and raise the finding falsely; so can a records-in-home ticket's review with no `- Records:` line, or a Verdict sha a rebase dropped \(the reviewed commit isn't found, so the round isn't exempt\): set it aside with `ack approval-unchecked <ticket> <stage>/);
  assert.match(q, /\*\*After a rebase or squash,\*\* the rewritten history can date such a plan's review after the release, so `metrics` raises `approval-unchecked` on it falsely\. The supervisor sets that one aside by the ack path/);
  assert.match(sup, /and which reviewed the draft approved \(the draft at the round's `- Records:` commit, else its Verdict sha, is the approved one, or it with rulings added under its `## Rulings` section; a draft rewritten after its review, or a round whose reviewed commit isn't found, is not exempt\)/);
  assert.match(sup, /rulings added under the draft's `## Rulings` section \(the draft as approved with lines added, edited or removed under that heading, wherever it sits, or a new `## Rulings` at the end, and no heading among them\) are no change, so the ruling copy worker\.md asks for after an approval raises nothing; a ruling anywhere else, or any other edit, reads as a change/);
  assert.match(md, /add each under the draft's `## Rulings` section, wherever it sits \(start one at the end of the draft if there is none\), and change nothing else with it, since any other edit to an approved draft reads as a change to it/);
  assert.match(sup, /A ticket whose records are in a repo this machine can't read is skipped: `link-unreachable` says why/);
  assert.match(q, /Rulings added under the approved plan's `## Rulings` section \(or a new one at its end\) are no change to it\. Any other edit, a ruling placed elsewhere included, reads as a change\. For `approval-unchecked`, `metrics` skips a ticket whose records are in a repo this machine can't read \(`link-unreachable` says why\)/);
  assert.match(sup, /`approve-plan` also refuses while a one-way door on the ticket is unanswered/);
});
