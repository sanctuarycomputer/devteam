// The pre-review self-check's approvals (worker.md §4), split from test/pre-review-selfcheck.test.mjs
// for time (kit PR #1087): metrics counts approvals checked and skipped and raises a worker's draft
// approved with --no-selfcheck (A8), and approval-unchecked spares a draft reviewed before the
// self-check, follows the ack budget and ends with the ticket (A10). Same fixture, test/lib/pre-review-selfcheck.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write, json } from './lib/kit.mjs';
import { SPEC, PLAN, setup } from './lib/pre-review-selfcheck.mjs';
import { cliRead } from './lib/cli-source.mjs';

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
    const was = cliRead(fs.readFileSync, fs, sf, 'utf8');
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
