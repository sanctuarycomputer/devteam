// check-ticket fails a ticket whose plan has a build task (a "### Task N" whose Files name a path
// the ticket touches, as a "- Files:" bullet or a bare "**Files:**" line and its list) and no approving task review for it (reviews/task-<n>.md, a later pass
// task-<n>-<pass>.md), unless the supervisor marked the ticket a lighter one in a review-depth trial
// the owner said yes to (quality.md §3). kit-1214 and kit-1539 reached their final reviews with
// check-ticket ok and no task reviews (kit-1606). On a forge's check (check-pr) the line is a warning:
// a lighter ticket's mark is in the live log, which the forge reads only once it lands.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, line } from './lib/kit.mjs';

const F = fleetFixture('ctr');
after(() => F.done());
const { old, ok, run, g } = F;
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const SHA = 'a'.repeat(40);

const folder = (id) => path.join(old, 'docs/devteam/project/tickets', id);
const put = (id, rel, text) => { const p = path.join(folder(id), rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const commit = (msg) => { g(['add', '-A', 'docs/devteam/project/tickets'], old); g(['commit', '-qm', msg], old); return g(['rev-parse', 'HEAD'], old); };
const review = ({ reviewer = 'task-reviewer', verdict = 'APPROVE' } = {}) => `# Task review\n\n${reviewer ? `- Reviewer: ${reviewer}\n` : ''}- Date: 2026-12-12\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n\nVerdict: ${verdict} ${SHA}\n`;
// a plan of tasks: [title, files lines]
const plan = (tasks) => `# Plan\n\n## TL;DR\n\n- the work (Task 1)\n\n${tasks.map(([title, files], i) => `## Task ${i + 1}: ${title}\n\n${files}\n- Model: strong\n- Steps: build it\n`).join('\n')}`;

// a ticket on its own branch from main, with a spec, the plan, verification and a final review
function ticket(id, touches, tasks) {
  g(['checkout', '-q', 'main'], old);
  ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'kit', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches, done_when: ['the ticket works as asked'], notes: 'n' })], SUP);
  g(['checkout', '-q', '-B', `ticket/${id}`, 'main'], old);
  put(id, 'spec.md', '# Spec\n');
  put(id, 'plan.md', plan(tasks));
  put(id, 'verification.md', '| done-when | command | result |\n|---|---|---|\n| the ticket works as asked | x | ok |\n');
  put(id, 'reviews/final-1.md', review({ reviewer: 'final-reviewer' }));
  return commit(`${id}: records`);
}
const checkTicket = (id) => { g(['checkout', '-q', `ticket/${id}`], old); return run(old, ['check-ticket', id], SUP); };
// the lines about plan tasks' reviews, by task number
const taskLines = (r) => (r.out + '\n' + r.err).split('\n').filter((l) => /plan Task \d+ has no approving task review/.test(l));
const failedTasks = (r) => taskLines(r).filter((l) => l.startsWith('fail:')).map((l) => Number(l.match(/plan Task (\d+)/)[1])).sort((a, b) => a - b);

test('C1: a build task with no task review fails, naming the task; a task with no touched file does not; a directory over a touched file counts', () => {
  ticket('kit-01-tasks', ['a.js', 'lib/**', 'src/x.js'], [
    ['a', '- Files: `a.js`'],
    ['b', '- Files:\n  - `lib/b.js` (new)'],
    ['verify', '- Files: `verification.md`, `pr-body.md` (records only)'],
    ['the module', '- Files: `src/` (a directory over the touched file)'],
  ]);
  const r = checkTicket('kit-01-tasks');
  assert.notEqual(r.status, 0);
  assert.deepEqual(failedTasks(r), [1, 2, 4], `Tasks 1, 2 and 4 (a directory over a touched file) named, Task 3 not: ${r.out}`);
  const line = taskLines(r).find((l) => /plan Task 1 /.test(l));
  assert.match(line, /reviews\/task-1\.md/, 'the line names the record it wants');
  assert.match(line, /quality\.md §3/, 'and the lighter-ticket exception');
});

test('C2: an approving task-<n>.md clears its task; the latest pass of a task counts; an unnamed one does not', () => {
  put('kit-01-tasks', 'reviews/task-1.md', review());
  put('kit-01-tasks', 'reviews/task-4.md', review());
  put('kit-01-tasks', 'reviews/task-2.md', review({ verdict: 'CHANGES' }));
  commit('task reviews, Task 2 CHANGES');
  let r = checkTicket('kit-01-tasks');
  assert.deepEqual(failedTasks(r), [2], `Task 1 is reviewed: ${r.out}`);
  assert.match(taskLines(r)[0], /task-2\.md, says CHANGES/, 'the CHANGES is named');
  put('kit-01-tasks', 'reviews/task-2-2.md', review({ reviewer: null }));
  commit('an unnamed second pass');
  r = checkTicket('kit-01-tasks');
  assert.deepEqual(failedTasks(r), [2], `an unnamed approval counts for nothing: ${r.out}`);
  put('kit-01-tasks', 'reviews/task-2-3.md', review());
  commit('a named third pass');
  r = checkTicket('kit-01-tasks');
  assert.deepEqual(failedTasks(r), [], `every build task reviewed: ${r.out}`);
  put('kit-01-tasks', 'reviews/task-2-4.md', review({ verdict: 'CHANGES' }));
  commit('a later CHANGES');
  r = checkTicket('kit-01-tasks');
  assert.deepEqual(failedTasks(r), [2], `the latest pass says CHANGES: ${r.out}`);
});

test('C3: kit-1214 and kit-1539, as their plans and touches were, fail until their task reviews exist', () => {
  // kit-1214-inbox-panel-review-close: plan.md's Files lines and the ticket's touches
  ticket('kit-03-1214', ['test/dashboard-inbox-panel.test.mjs', 'test/dashboard-inbox-panel.*.test.mjs', 'test/lib/dashboard-inbox-panel-fixture.mjs', 'test/split/overlay/apps-tests/files/test/dashboard-inbox-panel.test.mjs', 'test/split/ledger/tests/dashboard-inbox-panel.test.mjs.json', 'test/flaky.json', 'test/split/ledger/tests/dashboard-inbox-panel.controls.test.mjs.json', 'docs/devteam/dashboard/index.html#openReview'], [
    ['the test, red, then the page', '- Files:\n  - `test/dashboard-inbox-panel.controls.test.mjs` (part 9\'s review steps only)\n  - `docs/devteam/dashboard/index.html#openReview` (the loading head\'s line only)'],
    ['the ledger entry and the flaky entry', '- Files:\n  - `test/split/ledger/tests/dashboard-inbox-panel.controls.test.mjs.json`\n  - `test/flaky.json`'],
    ['mutations and the 50 runs at the head', '- Files: none changed (the mutations run in the scratch worktree `$S/wt2`, at the Task 2 head)'],
    ['verification and finish', '- Files: `verification.md`, `pr-body.md` (records only); kit and home PRs'],
  ]);
  let r = checkTicket('kit-03-1214');
  assert.deepEqual(failedTasks(r), [1, 2], `kit-1214: ${r.out}`);
  // kit-1539-apps-port-review-flashes
  ticket('kit-04-1539', ['apps/dashboard/src/views/review', 'apps/dashboard/src/lib/review-page.ts', 'apps/dashboard/src/views/data/boot.ts', 'apps/dashboard/src/views/shell/shell.css', 'apps/dashboard/src/shared/ui/banner.tsx', 'apps/dashboard/src/shared/ui/banner.specimens.tsx', 'test/apps-ui.test.mjs', 'test/split/overlay/apps-tests/files/test/flash-dashboard-load.test.mjs', 'test/split/overlay/apps-tests/files/test/flash-review-threads.test.mjs', 'test/split/ledger/tests/flash-dashboard-load.test.mjs.json', 'test/split/ledger/tests/flash-review-threads.test.mjs.json', 'apps/dashboard/APPS.md'], [
    ['the tests, red', '- Files: `test/split/overlay/apps-tests/files/test/flash-review-threads.test.mjs` (new), `test/split/overlay/apps-tests/files/test/flash-dashboard-load.test.mjs`, `test/split/ledger/tests/flash-review-threads.test.mjs.json` (new), `test/split/ledger/tests/flash-dashboard-load.test.mjs.json`, `test/apps-ui.test.mjs`'],
    ['the review lib', '- Files: `apps/dashboard/src/lib/review-page.ts`'],
    ['the view, data, shell CSS, the banner component, APPS.md', '- Files: `apps/dashboard/src/views/review/{index.tsx,review.css,wire.ts,client.tsx}`, `apps/dashboard/src/views/data/boot.ts`, `apps/dashboard/src/views/shell/shell.css`, `apps/dashboard/src/shared/ui/banner.tsx` and `banner.specimens.tsx` (deleted), `apps/dashboard/APPS.md`'],
    ['verify, push, PRs, final review', '- Files: none in the kit; records in `$R` (verification.md, probe logs, pr-body.md)'],
  ]);
  r = checkTicket('kit-04-1539');
  assert.deepEqual(failedTasks(r), [1, 2, 3], `kit-1539: ${r.out}`);
  // once their task reviews exist (as both tickets' reviews/ now hold task-1 to task-3)
  for (const [id, n] of [['kit-03-1214', 3], ['kit-04-1539', 3]]) {
    g(['checkout', '-q', `ticket/${id}`], old);
    for (let i = 1; i <= n; i++) put(id, `reviews/task-${i}.md`, review());
    commit(`${id}: task reviews`);
    r = checkTicket(id);
    assert.deepEqual(failedTasks(r), [], `${id} with its task reviews: ${r.out}`);
  }
});

test('C4: a lighter ticket in a review-depth trial the owner said yes to needs no task review; a corrected trial does', () => {
  const head = ticket('kit-02-light', ['a.js'], [['a', '- Files: `a.js`']]);
  assert.deepEqual(failedTasks(checkTicket('kit-02-light')), [1], 'unmarked, it needs its task review');
  g(['checkout', '-q', 'main'], old); // the supervisor's commands run on main
  const asked = run(old, ['ask', '--stake', '1', '--urgency', '1', '--class', 'improvement-trial', '--reasons', 'owner-only', '--question', 'Try a lighter review depth on the next two small tickets?', '--recommendation', 'yes'], SUP);
  assert.equal(asked.status, 0, asked.err);
  const qid = asked.out.trim();
  ok(old, ['answer', qid, 'yes']);
  const trial = ok(old, ['act', '--class', 'improvement-trial', '--approved', qid, '--', 'trial a lighter review depth on the next two small tickets'], SUP);
  // marks the kit refuses to write (reviewDepthNeedsYes), written by hand: one naming two tickets, one widening the trial
  const hand = (n, refs, what) => {
    const at = new Date(Date.now() + n).toISOString();
    const id = `a-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `supervisor-${at.slice(0, 7)}.jsonl`), line({ op: 'new', type: 'act', class: 'improvement-trial', what, refs, reversible: true, id, at, by: 'supervisor' }));
  };
  hand(1, ['kit-02-light', 'kit-01-tasks', trial], 'kit-02-light and kit-01-tasks run as lighter tickets');
  hand(2, ['kit-02-light', trial], 'keep the lighter review depth standing from kit-02-light on');
  assert.deepEqual(failedTasks(checkTicket('kit-02-light')), [1], 'a mark naming two tickets, or widening the trial, covers nothing');
  g(['checkout', '-q', 'main'], old);
  ok(old, ['act', '--class', 'improvement-trial', '--refs', 'kit-02-light', trial, '--', 'kit-02-light runs as a lighter ticket'], SUP);
  let r = checkTicket('kit-02-light');
  assert.deepEqual(taskLines(r), [], `a lighter ticket: ${r.out}`);
  assert.deepEqual(failedTasks(checkTicket('kit-01-tasks')), [2], 'another ticket is not covered by the mark');
  g(['checkout', '-q', 'main'], old);
  ok(old, ['correct', trial, '--reason', 'stop the lighter trial']);
  r = checkTicket('kit-02-light');
  assert.deepEqual(failedTasks(r), [1], `the trial corrected, the ticket is full depth again: ${r.out}`);
  assert.equal(json(ok(old, ['log', '--id', trial, '--json']))[0].class, 'improvement-trial');
  assert.ok(head);
});

test("C5: on a forge's check (check-pr) a missing task review is a warning, not a failure", () => {
  g(['checkout', '-q', 'ticket/kit-01-tasks'], old);
  const r = run(old, ['check-pr', '--head-ref', 'ticket/kit-01-tasks', '--sha', g(['rev-parse', 'HEAD'], old)], SUP);
  const lines = taskLines(r);
  assert.equal(lines.length, 1, `one line, for Task 2: ${r.out}\n${r.err}`);
  assert.match(lines[0], /^devteam: warning: .*plan Task 2 /, 'a warning');
  assert.ok(!lines.some((l) => l.startsWith('fail:')), 'never a failure');
});

test('C7: a bare **Files:** line with its Create/Modify list, a parenthetical before the colon, and a file named without its folder, are build tasks; a bare list ends at its blank line; task-<n>b.md comes after task-<n>.md', () => {
  ticket('kit-05-layouts', ['docs/devteam/scripts/devteam.mjs#checkTicket', 'src/a.mjs'], [
    ['the module (writing-plans layout)', '**Files:**\n- Create: `src/a.mjs`\n- Test: `test/a.test.mjs`\n'],
    ['the check (a name without its folder)', '- Files: `devteam.mjs#checkTicket` (the check)'],
    ['records (writing-plans layout)', '**Files:**\n- Modify: `verification.md`\n\n- [ ] Step 1: read `src/a.mjs` and write the row\n'],
    ['the module again (a parenthetical before the colon)', '- Files (all in touches): `src/a.mjs`'],
  ]);
  let r = checkTicket('kit-05-layouts');
  assert.deepEqual(failedTasks(r), [1, 2, 4], `Tasks 1, 2 and 4 named, Task 3 not: ${r.out}`);
  put('kit-05-layouts', 'reviews/task-1.md', review());
  put('kit-05-layouts', 'reviews/task-1b.md', review({ verdict: 'CHANGES' }));
  put('kit-05-layouts', 'reviews/task-2.md', review());
  put('kit-05-layouts', 'reviews/task-4.md', review());
  commit('kit-05-layouts: task reviews, task-1b CHANGES');
  r = checkTicket('kit-05-layouts');
  assert.deepEqual(failedTasks(r), [1], `task-1b.md is the latest of task 1: ${r.out}`);
  assert.match(taskLines(r)[0], /task-1b\.md, says CHANGES/);
});
