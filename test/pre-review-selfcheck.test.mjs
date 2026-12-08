// The pre-review self-check (worker.md §4): `selfcheck <spec|plan>` reads the committed draft,
// checks what can be read mechanically, lists the rules this fleet's reviewers block on most (the
// kit-wide ones when it has none), records a pass once every rule is ticked with evidence; a
// spec or plan is approved (act --class approve-spec|approve-plan) only as the draft a pass read; and metrics splits first-pass rejection
// by whether the reviewed draft was self-checked. One assertion per behaviour, each with its mutant
// named in the PR.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture, write, json, line } from './lib/kit.mjs';

const SPEC = `# Spec

## Today (sources)

| claim | source |
|---|---|
| send logs a message | scripts/devteam.mjs:100 |

## Acceptance

| check | done-when | fails when | red seen |
|---|---|---|---|
| C1 | it works | the call is removed | node test/x.mjs → AssertionError: expected 1 |
| C2 | it lasts | the write is dropped | deferred: plan task 2 |

## Refusals and edges

- interrupted halfway: n/a, because it writes one line
`;
const PLAN = `# Plan

## TL;DR

- Add the check to send (Task 1)
- Test it with a fixture (Task 2)
- Nothing else changes (no task: context)

## Tasks

### Task 1: the check

**Files:** src/a.mjs
Model: fast

### Task 2: the test

**Files:** test/a.test.mjs
- Model: \`strong\`
`;

function setup(name) {
  const F = threadsFixture(name);
  F.sup(['feature', 'add', 'selfc', '--json', JSON.stringify({ title: 'Sc', goals: [F.goal], stories: [{ id: 'SC-S1', text: 'checked', release: 'v1.0.0' }] })]);
  const add = (id) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'selfc', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SC-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
  // commit files onto ticket/<id> in the main checkout, as a worker's branch has them; returns the head
  const commit = (id, files) => {
    const branches = F.g(['branch', '--list', `ticket/${id}`], F.old);
    F.g(branches ? ['checkout', '-q', `ticket/${id}`] : ['checkout', '-q', '-b', `ticket/${id}`, 'main'], F.old);
    for (const [f, t] of Object.entries(files)) write(path.join(F.old, `docs/devteam/project/tickets/${id}/${f}`), t);
    F.g(['add', '-A', `docs/devteam/project/tickets/${id}`], F.old);
    F.g(['commit', '-qm', `${id} records`], F.old);
    const sha = F.g(['rev-parse', 'HEAD'], F.old);
    F.g(['checkout', '-q', 'main'], F.old);
    return sha;
  };
  const W = (id) => ({ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
  const sc = (id, args) => { const r = F.run(F.old, ['selfcheck', ...args, '--json'], W(id)); return { status: r.status, out: r.out ? json(r.out) : null, err: r.err }; };
  const failed = (o) => o.checks.filter((c) => !c.ok).map((c) => c.check);
  return { F, add, commit, W, sc, failed };
}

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
    commit('sc-01-spec', { 'spec.md': SPEC.replace('| C1 | it works | the call is removed | node test/x.mjs → AssertionError: expected 1 |', '| C1 | it matches `a\\|b` | the regex is dropped | rg -n "file\\|share" src → src/a.mjs:3: no match |') });
    assert.deepEqual(failed(sc('sc-01-spec', ['spec']).out), [], 'escaped pipes in a check and a red seen cell keep the columns');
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
    commit('sc-17-door', { 'plan.md': PLAN });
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
    assert.match(F.run(F.old, ['send', 'supervisor', 'spec and plan ready for approve-spec and approve-plan', '--kind', 'review-request'], W('sc-12-both')).err, /review-request refused: sc-12-both's plan has no passing self-check/);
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

test('A8: metrics counts approvals checked and skipped, and raises a worker\'s draft approved with --no-selfcheck', () => {
  const { F, add, commit, W, sc } = setup('selfcheck-skips');
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const SKIP = ['--no-selfcheck', 'approved as written, no self-check run on it'];
  const approve = (id, ...extra) => F.run(F.old, ['act', '--class', 'approve-spec', '--refs', id, ...extra, '--', 'spec ok'], SUP);
  const findings = () => json(F.sup(['metrics', '--json'])).findings.filter((f) => f.kind === 'approval-unchecked');
  try {
    // a worker's draft, approved with no check
    add('sc-16-worker');
    commit('sc-16-worker', { 'spec.md': SPEC });
    F.ok(F.old, ['phase', 'spec'], W('sc-16-worker'));
    assert.match(approve('sc-16-worker', ...SKIP).out, /^a-/);
    // a draft no worker touched (the owner's), approved with no check
    add('sc-17-owner');
    commit('sc-17-owner', { 'spec.md': SPEC });
    assert.match(approve('sc-17-owner', ...SKIP).out, /^a-/);
    // a checked draft
    add('sc-18-checked');
    commit('sc-18-checked', { 'spec.md': SPEC });
    assert.equal(sc('sc-18-checked', ['spec', '--tick', '1: ran C1 against main; its red line is in the table']).status, 0);
    assert.match(approve('sc-18-checked').out, /^a-/);
    // a draft a passing check read, re-approved with --no-selfcheck: it was checked, so no finding
    add('sc-19-rechk');
    commit('sc-19-rechk', { 'spec.md': SPEC });
    F.ok(F.old, ['phase', 'spec'], W('sc-19-rechk'));
    assert.equal(sc('sc-19-rechk', ['spec', '--tick', '1: ran C1 against main; its red line is in the table']).status, 0);
    assert.match(approve('sc-19-rechk').out, /^a-/);
    assert.match(approve('sc-19-rechk', ...SKIP).out, /^a-/);
    const m = json(F.sup(['metrics', '--json']));
    assert.deepEqual(m.approvals.by_stage.spec, { checked: 2, skipped: 3, unrecorded: 0, last_7d: { checked: 2, skipped: 3, unrecorded: 0 } });
    assert.deepEqual(m.approvals.by_stage.plan, { checked: 0, skipped: 0, unrecorded: 0, last_7d: { checked: 0, skipped: 0, unrecorded: 0 } });
    assert.match(F.sup(['metrics']), /approvals \(checked \/ --no-selfcheck \/ before the check\): spec 2\/3\/0 \(last 7 days 2\/3\), plan 0\/0\/0/);
    const got = findings();
    assert.deepEqual(got.map((f) => [f.subject, f.severity]), [['sc-16-worker spec', 'medium']], 'the worker\'s skipped draft is a finding; the owner\'s, and a checked one re-approved, are not');
    assert.match(got[0].detail, /its spec approved with --no-selfcheck \("approved as written, no self-check run on it"\)/);
    // one finding per stage: setting the spec's aside leaves the plan's
    commit('sc-16-worker', { 'plan.md': PLAN });
    assert.match(F.run(F.old, ['act', '--class', 'approve-plan', '--refs', 'sc-16-worker', ...SKIP, '--', 'plan ok'], SUP).out, /^a-/);
    assert.deepEqual(findings().map((f) => f.subject).sort(), ['sc-16-worker plan', 'sc-16-worker spec']);
    F.sup(['ack', 'approval-unchecked', 'sc-16-worker', 'spec', '--reason', 'the owner wrote this spec']);
    assert.deepEqual(findings().map((f) => f.subject), ['sc-16-worker plan'], 'an ack of the spec\'s leaves the plan\'s');
    // the worker checks the plan and it is approved again, checked: the finding clears
    assert.equal(sc('sc-16-worker', ['plan', '--tick', '1: every task has Files, a test first and its command', 'quality.md §6: opened Task 1 and 2 for each bullet; they do it']).status, 0);
    assert.match(F.run(F.old, ['act', '--class', 'approve-plan', '--refs', 'sc-16-worker', '--', 'plan ok'], SUP).out, /^a-/);
    assert.deepEqual(findings(), [], 'a checked approval since clears it');
    assert.equal(json(F.sup(['metrics', '--json'])).approvals.by_stage.plan.checked, 1);
    // a draft changed after its approval, skipped (the owner's) or checked, is raised until a check reads it
    commit('sc-17-owner', { 'spec.md': SPEC.replace('it works', 'it works, rewritten by the worker') });
    commit('sc-18-checked', { 'spec.md': SPEC.replace('it works', 'it works, rewritten after its approval') });
    const changed = findings();
    assert.deepEqual(changed.map((f) => f.subject).sort(), ['sc-17-owner spec', 'sc-18-checked spec'], 'a draft rewritten after its approval is raised');
    assert.match(changed.find((f) => f.subject === 'sc-17-owner spec').detail, /its spec changed after its approval \(with --no-selfcheck, "approved as written, no self-check run on it"\), and no passing self-check read the draft committed now/);
    for (const id of ['sc-17-owner', 'sc-18-checked']) assert.equal(sc(id, ['spec', '--tick', '1: ran C1 against main; its red line is in the table']).status, 0);
    assert.deepEqual(findings(), [], 'a passing check of the draft committed now ends it');
    // rulings added under ## Rulings change nothing approved: a new section at the end, then a ruling
    // added under it (a line with backticks in it is only text)
    const RULING = (n, t) => `- m-20261205-1${n}0000000 (supervisor): ${t}\n`;
    const tick = ['spec', '--tick', '1: ran C1 against main; its red line is in the table'];
    add('sc-22-rulings');
    commit('sc-22-rulings', { 'spec.md': SPEC });
    F.ok(F.old, ['phase', 'spec'], W('sc-22-rulings'));
    assert.equal(sc('sc-22-rulings', tick).status, 0);
    assert.match(approve('sc-22-rulings').out, /^a-/);
    commit('sc-22-rulings', { 'spec.md': `${SPEC}\n## Rulings\n\n${RULING(2, 'keep the cache')}` });
    assert.deepEqual(findings(), [], 'a new trailing ## Rulings after a checked approval raises nothing');
    commit('sc-22-rulings', { 'spec.md': `${SPEC}\n## Rulings\n\n${RULING(2, 'keep the cache')}${RULING(3, '```npm test``` is the gate')}` });
    assert.deepEqual(findings(), [], 'a ruling added under a trailing ## Rulings raises nothing');
    assert.match(approve('sc-22-rulings').out, /^a-/, 'and the draft with them is still the checked one at the act');
    // a plan whose Rulings section sits near the top, before its tasks (one ruling a fenced-looking line):
    // a ruling inserted under it is no change; a task edit is
    const RULED_PLAN = PLAN.replace('### Task 1', `## Rulings\n\n${RULING(4, 'one file only')}${RULING(5, '```npm test``` is the gate')}\n### Task 1`);
    add('sc-23-taskrul');
    commit('sc-23-taskrul', { 'spec.md': SPEC, 'plan.md': RULED_PLAN });
    F.ok(F.old, ['phase', 'plan'], W('sc-23-taskrul'));
    assert.equal(sc('sc-23-taskrul', tick).status, 0);
    assert.match(approve('sc-23-taskrul').out, /^a-/);
    const planTicks = ['--tick', '1: every task has Files, a test first and its command', 'quality.md §6: opened Task 1 and 2 for each bullet; they do it'];
    assert.equal(sc('sc-23-taskrul', ['plan', ...planTicks]).status, 0);
    const approvePlan = () => F.run(F.old, ['act', '--class', 'approve-plan', '--refs', 'sc-23-taskrul', '--', 'plan ok'], SUP);
    assert.match(approvePlan().out, /^a-/);
    const MORE_RULED = RULED_PLAN.replace(RULING(4, 'one file only'), `${RULING(4, 'one file only')}${RULING(8, 'and keep it small')}`);
    commit('sc-23-taskrul', { 'plan.md': MORE_RULED });
    assert.deepEqual(findings(), [], 'a ruling inserted under a ## Rulings before the tasks raises nothing');
    assert.match(approvePlan().out, /^a-/, 'and the plan with it is still the checked one at the act');
    commit('sc-23-taskrul', { 'plan.md': MORE_RULED.replace('**Files:** src/a.mjs', '**Files:** src/a.mjs, src/b.mjs, src/c.mjs') });
    assert.deepEqual(findings().map((f) => f.subject), ['sc-23-taskrul plan'], 'a task edited after its approval, under a Rulings section before the tasks, is raised');
    const again = approvePlan();
    assert.notEqual(again.status, 0, 'and the edited plan is refused at the act');
    assert.match(again.err, /not the draft its last passing self-check read/);
    // anything but lines put in, taken out or changed inside a Rulings region, none heading-like, is a change; a CRLF copy is not
    const SPEC_R = SPEC.replace('## Acceptance', `## Rulings\n\n${RULING(6, 'keep the cache')}\n## Acceptance`);
    add('sc-24-elsewhere');
    commit('sc-24-elsewhere', { 'spec.md': SPEC_R });
    F.ok(F.old, ['phase', 'spec'], W('sc-24-elsewhere'));
    assert.equal(sc('sc-24-elsewhere', tick).status, 0);
    assert.match(approve('sc-24-elsewhere').out, /^a-/);
    const raised = () => findings().map((f) => f.subject).filter((x) => x !== 'sc-23-taskrul plan');
    const under = (t) => SPEC_R.replace(RULING(6, 'keep the cache'), `${RULING(6, 'keep the cache')}${t}`);
    for (const [what, text, hit] of [
      ['a ruling inserted under the Rulings section', under(RULING(7, 'and log it')), false],
      ['the draft in CRLF', SPEC_R.replace(/\n/g, '\r\n'), false],
      ['trailing spaces on a line outside the Rulings region', SPEC_R.replace('AssertionError: expected 1 |', 'AssertionError: expected 1 |   '), false],
      ['a line inserted outside the Rulings section', SPEC_R.replace('- interrupted halfway', '- interrupted twice: n/a\n- interrupted halfway'), true],
      ['a line appended at the end, under no ## Rulings', `${SPEC_R}- interrupted twice: n/a\n`, true],
      ['a ruling line extended', SPEC_R.replace('keep the cache', 'keep the cache warm, and log it'), false],
      ['the line just after the Rulings region edited', SPEC_R.replace('## Acceptance', '## Acceptance (all of it)'), true],
      ['a line taken out outside the Rulings region', SPEC_R.replace('| C2 | it lasts | the write is dropped | deferred: plan task 2 |\n', ''), true],
      ['the last line of the draft extended', SPEC_R.replace('because it writes one line', 'because it writes one line, or two'), true],
      ['a new ## Rulings mid-document', SPEC.replace('## Refusals and edges', `## Rulings\n\n${RULING(9, 'keep the cache')}\n## Refusals and edges`), true],
      ['a ### Task 9 under Rulings', under('### Task 9: more\n'), true],
      ['an indented ### Task 9 under Rulings', under('    ### Task 9: more\n'), true],
      ['a ### Task 9 in a list item under Rulings', under('- more\n\n    ### Task 9: more\n'), true],
      ['a quoted ### Task 9 under Rulings', under('> ### Task 9: more\n'), true],
      ['an HTML heading under Rulings', under('<h3>Task 9</h3>\n'), true],
      ['a fullwidth heading under Rulings', under('＃＃＃ Task 9\n'), true],
      ['a setext heading under Rulings', under('Task 9\n------\n'), true],
    ]) {
      commit('sc-24-elsewhere', { 'spec.md': text });
      assert.deepEqual(raised(), hit ? ['sc-24-elsewhere spec'] : [], `${what} ${hit ? 'is' : 'is not'} raised`);
    }
    commit('sc-24-elsewhere', { 'spec.md': SPEC_R });
    assert.deepEqual(raised(), [], 'the draft as approved again ends it');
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
    const raw = (re) => { for (const f of fs.readdirSync(dir)) for (const l of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) if (re.test(l)) return { file: path.join(dir, f), o: JSON.parse(l) }; return null; };
    const act = raw(/"class":"approve-spec".*"selfcheck"/);
    const phase = raw(/"selfcheck":\{"stage":"spec"/);
    assert.ok(act && phase, 'the act and the check line are in the log');
    // a copy of a line under a fresh id (its milliseconds moved), changed by edit; log-check's verdict on it
    let n = 0;
    const tried = ({ file, o }, edit) => {
      const before = fs.readFileSync(file, 'utf8');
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

test('A10: approval-unchecked spares a draft reviewed before the self-check, follows the ack budget, and ends with the ticket', () => {
  const { F, add, commit, W } = setup('selfcheck-rollout');
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const SKIP = ['--no-selfcheck', 'reviewed before the self-check'];
  const approve = (id) => F.run(F.old, ['act', '--class', 'approve-spec', '--refs', id, ...SKIP, '--', 'spec ok'], SUP);
  const subjects = () => json(F.sup(['metrics', '--json'])).findings.filter((f) => f.kind === 'approval-unchecked').map((f) => f.subject).sort();
  // a review of the draft at a commit (its Verdict sha)
  const review = (date) => (sha) => `- Reviewer: sub\n- Date: ${date}\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n\nVerdict: APPROVE ${sha}\n`;
  const RULED = `${SPEC}\n## Rulings\n\n- m-20261205-120000000 (supervisor): keep the cache\n`;
  try {
    // the ack budget at 0: every set-aside is the owner's (as ack-budget.zero has it)
    const sf = path.join(F.old, 'docs/devteam/project/settings.md');
    const was = fs.readFileSync(sf, 'utf8');
    const now = was.replace(/("forge":\s*"[^"]*")/, '$1, "ack_budget": 0');
    assert.notEqual(now, was, 'the settings carry a forge to set the budget beside');
    fs.writeFileSync(sf, now);
    F.g(['add', '-A', sf], F.old); F.g(['commit', '-qm', 'ack budget 0'], F.old);
    const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
    const undated = (f) => (sha) => f(sha).replace(/- Date: [^\n]*\n/, '');
    const head = (id) => F.g(['rev-parse', `ticket/${id}`], F.old);
    // the spec committed, then its review of that commit
    const draft = (id, rec) => { add(id); F.ok(F.old, ['phase', 'spec'], W(id)); commit(id, { 'reviews/spec-1.md': rec(commit(id, { 'spec.md': SPEC })) }); };
    // in flight at release: a spec reviewed (Date yesterday) and committed before the fleet's first self-check line
    draft('sc-30-pre', review(day(-1)));
    // two more reviewed before it, approved after it: one re-reviewed (spec-2) after the release, one
    // whose review record is deleted and added again after the release
    draft('sc-38-round', review(day(-1)));
    draft('sc-39-readd', review(day(-1)));
    // two more reviewed before it: one rewritten after the release with no new review, one given a ruling
    draft('sc-40-rewrite', review(day(-1)));
    draft('sc-41-rulings', review(day(-1)));
    assert.match(approve('sc-30-pre').out, /^a-/);
    // the release: that act is the fleet's first self-check line; commits from here are a second on
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100);
    // after it, reviews committed on the ticket branch after the release: dated today (a day-only Date on
    // release day), undated, back-dated, and dated in the future (a Date the kit doesn't take)
    for (const [id, rec] of [['sc-31-post', review(day(0))], ['sc-32-merged', review(day(0))], ['sc-33-gone', review(day(0))], ['sc-34-undated', undated(review(day(0)))], ['sc-35-back', review(day(-3))], ['sc-36-future', review(day(2))]]) {
      draft(id, rec);
      assert.match(approve(id).out, /^a-/);
    }
    // the round approved is the newest review before the approval: spec-2, committed after the release
    commit('sc-38-round', { 'reviews/spec-2.md': review(day(-1))(head('sc-38-round')) });
    assert.match(approve('sc-38-round').out, /^a-/);
    // a record deleted and added again after the release reads as after it (its newest add)
    F.g(['checkout', '-q', 'ticket/sc-39-readd'], F.old);
    F.g(['rm', '-q', 'docs/devteam/project/tickets/sc-39-readd/reviews/spec-1.md'], F.old);
    F.g(['commit', '-qm', 'sc-39-readd: review out'], F.old);
    F.g(['checkout', '-q', 'main'], F.old);
    commit('sc-39-readd', { 'reviews/spec-1.md': review(day(-1))(head('sc-39-readd')) });
    assert.match(approve('sc-39-readd').out, /^a-/);
    // the round must have reviewed the draft approved: a rewrite after it isn't exempt; a Rulings copy is no rewrite
    commit('sc-40-rewrite', { 'spec.md': SPEC.replace('it works', 'it deletes the cache') });
    assert.match(approve('sc-40-rewrite').out, /^a-/);
    commit('sc-41-rulings', { 'spec.md': RULED });
    assert.match(approve('sc-41-rulings').out, /^a-/);
    // a review whose record has no add commit to read (its branch gone; the record only on disk here) is after the release
    add('sc-37-nocommit');
    F.ok(F.old, ['phase', 'spec'], W('sc-37-nocommit'));
    commit('sc-37-nocommit', { 'spec.md': SPEC });
    assert.match(approve('sc-37-nocommit').out, /^a-/);
    F.g(['branch', '-q', '-D', 'ticket/sc-37-nocommit'], F.old);
    write(path.join(F.old, 'docs/devteam/project/tickets/sc-37-nocommit/reviews/spec-1.md'), review(day(-1))('a'.repeat(40)));
    const m = json(F.sup(['metrics', '--json']));
    assert.equal(m.approvals.by_stage.spec.skipped, 12, 'every skip is counted');
    const all = ['sc-31-post spec', 'sc-32-merged spec', 'sc-33-gone spec', 'sc-34-undated spec', 'sc-35-back spec', 'sc-36-future spec', 'sc-37-nocommit spec', 'sc-38-round spec', 'sc-39-readd spec', 'sc-40-rewrite spec'];
    assert.deepEqual(subjects(), all, 'only the draft reviewed and committed before the self-check, as reviewed, raises nothing');
    // an exempt approval stays exempt through a Rulings copy; a change to its body raises it
    commit('sc-30-pre', { 'spec.md': RULED });
    assert.deepEqual(subjects(), all, 'a Rulings copy into an exempt spec raises nothing');
    // a ruling appended under the Rulings section the approved draft ended with raises nothing
    commit('sc-41-rulings', { 'spec.md': `${RULED}- m-20261205-150000000 (supervisor): and log it\n` });
    assert.deepEqual(subjects(), all, 'a ruling appended under an approved trailing ## Rulings raises nothing');
    commit('sc-30-pre', { 'spec.md': RULED.replace('it works', 'it works, and more') });
    assert.deepEqual(subjects(), [...all, 'sc-30-pre spec'].sort(), 'a body change after an exempt approval raises it');
    commit('sc-30-pre', { 'spec.md': RULED });
    // the budget as for any finding: the supervisor's ack is refused at 0
    const ack = F.run(F.old, ['ack', 'approval-unchecked', 'sc-31-post', 'spec', '--reason', 'reviewed before'], SUP);
    assert.notEqual(ack.status, 0, 'past the budget the supervisor can\'t set it aside');
    assert.match(`${ack.err}${ack.out}`, /ack_budget/);
    // a merged ticket, and a superseded one, end it
    F.g(['commit', '-q', '--allow-empty', '-m', 'sc-32-merged: landed'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    F.sup(['ticket', 'set', 'sc-33-gone', '--json', JSON.stringify({ superseded_by: 'sc-31-post' })]);
    assert.deepEqual(subjects(), ['sc-31-post spec', 'sc-34-undated spec', 'sc-35-back spec', 'sc-36-future spec', 'sc-37-nocommit spec', 'sc-38-round spec', 'sc-39-readd spec', 'sc-40-rewrite spec'], 'merged and superseded tickets raise nothing');
  } finally { F.done(); }
});

test('A7: worker.md §4, quality.md §6 and supervisor.md step 8 name the self-check', () => {
  const md = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'docs/devteam/process/worker.md'), 'utf8');
  assert.match(md, /Then run the self-check on the committed draft, before its review starts: `devteam\.mjs selfcheck <spec\|plan>`/);
  assert.match(md, /`selfcheck spec` passes on the committed draft; review `reviews\/spec-1\.md`/);
  assert.match(md, /`selfcheck plan` passes on the committed draft; review `reviews\/plan-1\.md`/);
  const doc = (rel) => fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'docs/devteam', rel), 'utf8');
  // quality.md §6: the citation rule's review severity, and the approval's stricter wait beside the TL;DR refusal
  const q = doc('governance/quality.md');
  assert.match(q, /`act --class approve-plan` also waits for a passing `selfcheck plan` on the committed plan \(`worker\.md` §4\), which fails a top-level TL;DR bullet \(at most one space before its marker; two spaces or a tab nest it\) with no `\(Task N…\)` or `\(no task: …\)` citation \(so `\(T3\)` fails it\)/);
  assert.match(q, /at the approval, a plan drafted before the self-check is reshaped until `selfcheck plan` passes, or approved with `act … --no-selfcheck "<why>"`, which the act logs and `metrics` counts/);
  // supervisor.md step 8: the finding's window, and drafts reviewed before the self-check shipped
  const sup = doc('process/supervisor.md');
  assert.match(sup, /raises `approval-unchecked <ticket> <stage>` for an approval in the last 7 days, until the ticket merges or is superseded/);
  assert.match(sup, /A draft approved on a review round committed before the self-check reached this fleet .* can be approved with `--no-selfcheck "reviewed before the self-check"`: it is counted `skipped` and raises nothing while the draft stays as approved, rulings added under its `## Rulings` aside; a round reviewed after it is not exempt, and reshaping the draft instead means a reshaped draft/);
  assert.match(sup, /`--no-selfcheck "<why>"` approves a committed draft no worker checked .*: it refuses while no `<stage>\.md` is committed on `ticket\/<id>`, and the act records why and which draft/);
  assert.match(sup, /A rewritten history \(a rebase or squash of the ticket branch\) can date a review made before the release after it, and raise the finding falsely; so can a records-in-home ticket's review with no `- Records:` line, or a Verdict sha a rebase dropped \(the reviewed commit isn't found, so the round isn't exempt\): set it aside with `ack approval-unchecked <ticket> <stage>/);
  assert.match(q, /A rewritten history \(a rebase or squash\) can date such a plan's review after the release, so `metrics` raises `approval-unchecked` on it falsely; the supervisor sets that one aside by the ack path/);
  assert.match(sup, /and which reviewed the draft approved \(the draft at the round's `- Records:` commit, else its Verdict sha, is the approved one, or it with rulings added under its `## Rulings` section; a draft rewritten after its review, or a round whose reviewed commit isn't found, is not exempt\)/);
  assert.match(sup, /rulings added under the draft's `## Rulings` section \(the draft as approved with lines added, edited or removed under that heading, wherever it sits, or a new `## Rulings` at the end, and no heading among them\) are no change, so the ruling copy worker\.md asks for after an approval raises nothing; a ruling anywhere else, or any other edit, reads as a change/);
  assert.match(md, /add each under the draft's `## Rulings` section, wherever it sits \(start one at the end of the draft if there is none\), and change nothing else with it, since any other edit to an approved draft reads as a change to it/);
  assert.match(sup, /A ticket whose records are in a repo this machine can't read is skipped: `link-unreachable` says why/);
  assert.match(q, /Rulings added under the approved plan's `## Rulings` section \(or a new one at its end\) are no change to it \(any other edit, a ruling placed elsewhere included, reads as a change\), and `metrics` skips a ticket whose records are in a repo this machine can't read \(`link-unreachable` says why\)/);
  assert.match(sup, /`approve-plan` also refuses while a one-way door on the ticket is unanswered/);
});
