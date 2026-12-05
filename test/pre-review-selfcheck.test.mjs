// The pre-review self-check (worker.md §4): `selfcheck <spec|plan>` reads the committed draft,
// checks what can be read mechanically, lists the rules this fleet's reviewers block on most (the
// kit-wide ones when it has none), records a pass once every rule is ticked with evidence; a
// worker's review request at spec or plan waits for a pass; and metrics splits first-pass rejection
// by whether the reviewed draft was self-checked. One assertion per behaviour, each with its mutant
// named in the PR.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture, write, json } from './lib/kit.mjs';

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

test('A5: a worker\'s review request at spec or plan waits for a passing self-check', () => {
  const { F, add, commit, W, sc } = setup('selfcheck-send');
  try {
    add('sc-06-send');
    commit('sc-06-send', { 'spec.md': SPEC });
    F.ok(F.old, ['phase', 'spec'], W('sc-06-send'));
    const refused = F.run(F.old, ['send', 'supervisor', 'spec reviewed; approve please', '--kind', 'review-request'], W('sc-06-send'));
    assert.notEqual(refused.status, 0, 'refused before a self-check');
    assert.match(refused.err, /selfcheck spec/);
    assert.equal(sc('sc-06-send', ['spec', '--tick', '1: ran C1 against main; its red line is in the table']).status, 0);
    F.ok(F.old, ['send', 'supervisor', 'spec reviewed; approve please', '--kind', 'review-request'], W('sc-06-send'));
    // the pass is bound to the draft it read: an edit after it needs a fresh check
    commit('sc-06-send', { 'spec.md': SPEC.replace('it lasts', 'it lasts a restart') });
    const stale = F.run(F.old, ['send', 'supervisor', 'spec changed; approve please', '--kind', 'review-request'], W('sc-06-send'));
    assert.notEqual(stale.status, 0, 'refused after the draft changed');
    assert.match(stale.err, /not the draft its last passing self-check read/);
    assert.equal(sc('sc-06-send', ['spec', '--tick', '1: ran C1 against main again; the red line is unchanged']).status, 0);
    F.ok(F.old, ['send', 'supervisor', 'spec changed; approve please', '--kind', 'review-request'], W('sc-06-send'));
    // the stage comes from the approvals, not the phase, which lags them (review g, F1)
    // (a) at phase plan with approve-plan logged: approved, so the build word is not gated
    add('sc-12-approved');
    commit('sc-12-approved', { 'spec.md': 'no longer the shape\n', 'plan.md': PLAN }); // approve-plan reads a plan; no self-check is ever run here
    F.ok(F.old, ['phase', 'plan'], W('sc-12-approved'));
    F.sup(['act', '--class', 'approve-spec', '--refs', 'sc-12-approved', '--', 'spec ok']);
    F.sup(['act', '--class', 'approve-plan', '--refs', 'sc-12-approved', '--', 'plan ok']);
    F.ok(F.old, ['send', 'supervisor', 'spec and plan approved; the build word, please', '--kind', 'review-request'], W('sc-12-approved'));
    // (b) at phase spec with approve-spec logged: the request is for the plan, gated on the plan's check
    add('sc-13-plan');
    commit('sc-13-plan', { 'spec.md': 'no longer the shape\n', 'plan.md': PLAN });
    F.ok(F.old, ['phase', 'spec'], W('sc-13-plan'));
    F.sup(['act', '--class', 'approve-spec', '--refs', 'sc-13-plan', '--', 'spec ok']);
    const planAsk = F.run(F.old, ['send', 'supervisor', 'plan ready for approve-plan', '--kind', 'review-request'], W('sc-13-plan'));
    assert.notEqual(planAsk.status, 0, 'a plan asked for at phase spec waits for the plan check');
    assert.match(planAsk.err, /selfcheck plan/);
    // an owner review page is a decision, not the draft: never gated, even with no plan check yet
    F.ok(F.old, ['send', 'supervisor', 'review ready: design/rows.html at ticket/sc-13-plan; which rows ship first', '--kind', 'review-request'], W('sc-13-plan'));
    assert.equal(sc('sc-13-plan', ['plan', '--tick', '1: every task has Files, a test first and its command', 'quality.md §6: opened Task 1 and 2 for each bullet; they do it']).status, 0);
    F.ok(F.old, ['send', 'supervisor', 'plan ready for approve-plan', '--kind', 'review-request'], W('sc-13-plan'));
    // a ticket past its spec and plan reviews (contract, build) is never asked: no check, and the request goes through
    add('sc-11-past');
    commit('sc-11-past', { 'spec.md': 'no longer the shape\n' });
    F.ok(F.old, ['phase', 'contract'], W('sc-11-past'));
    F.ok(F.old, ['send', 'supervisor', 'the contract word, please', '--kind', 'review-request'], W('sc-11-past'));
    // at build, nothing to self-check: a request for a stage word goes through
    add('sc-07-build');
    F.ok(F.old, ['phase', 'build'], W('sc-07-build'));
    F.ok(F.old, ['send', 'supervisor', 'the contract word, please', '--kind', 'review-request'], W('sc-07-build'));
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
    const st = json(F.sup(['metrics', '--json'])).reviews.by_stage.spec;
    assert.deepEqual(st.self_checked, { first_passes: 2, rejected: 0, rejection_rate: 0 });
    assert.deepEqual(st.unchecked, { first_passes: 1, rejected: 1, rejection_rate: 1 });
    assert.deepEqual(st.last_7d.self_checked, { first_passes: 2, rejected: 0, rejection_rate: 0 });
    assert.deepEqual(st.last_7d.unchecked, { first_passes: 1, rejected: 1, rejection_rate: 1 });
  } finally { F.done(); }
});

test('A7: worker.md §4 and the spec and plan rows name the self-check', () => {
  const md = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'docs/devteam/process/worker.md'), 'utf8');
  assert.match(md, /Then run the self-check on the committed draft, before its review starts: `devteam\.mjs selfcheck <spec\|plan>`/);
  assert.match(md, /`selfcheck spec` passes on the committed draft; review `reviews\/spec-1\.md`/);
  assert.match(md, /`selfcheck plan` passes on the committed draft; review `reviews\/plan-1\.md`/);
});
