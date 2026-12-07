// The standing approval's tests share this fixture (test/standing-approval*.test.mjs): a fleet with a
// feature, risk normal tickets on their own branches, review records, and the worker's send.
import assert from 'node:assert/strict';
import path from 'node:path';
import { threadsFixture, write } from './kit.mjs';

export const TDIR = (wt, id) => path.join(wt, 'docs/devteam/project/tickets', id);
// a plan and a spec the pre-review self-check passes (worker.md §4, test/pre-review-selfcheck.test.mjs)
export const PLAN = '# plan\n\n## TL;DR\n\n- Add the page (Task 1)\n- Test it with a fixture (Task 2)\n\n## Tasks\n\n### Task 1: the page\n\n**Files:** src/page.mjs\nModel: fast\n\n### Task 2: the test\n\n**Files:** test/page.test.mjs\nModel: fast\n';
export const SPEC = (id, more = '') => `# spec ${id}\n\n## Today (sources)\n\n| claim | source |\n|---|---|\n| send logs a message | scripts/devteam.mjs:100 |\n\n## Acceptance\n\n| check | done-when | fails when | red seen |\n|---|---|---|---|\n| C1 | its test passes in CI | the call is removed | node test/x.mjs → AssertionError: expected 1 |\n\n## Refusals and edges\n\n- interrupted halfway: n/a, because it writes one line\n${more}`;
export const finding = (sev, disp) => `| F1 | ${sev} | spec §2 | spec.md | defect: the edge is missing | ${disp} |\n`;
export const NO_PANE = 'no-such-session:0';
// the spec and plan reviewer's word that it found no one-way door the ticket doesn't list (quality.md §3)
export const DOORS = "- One-way doors: none beyond the ticket's\n";
// the Blocking line a reviewer writes for these rows: the ids of the Critical and Important ones, or none
export const blockingOf = (body) => `Blocking: ${[...String(body).matchAll(/^\| ([^|]+?) \| (?:Critical|Important) \|/gm)].map((m) => m[1]).join(', ') || 'none'}`;
// a review record in the kit's format (quality.md §3): its title, Reviewer and Date lines, the door
// line, any more lines there (meta), the findings table with its rows (body), the Blocking line
// (blocking: by default the body's own; '' for none at all), notes, the verdict
export const recordText = ({ title = '# Spec review, pass 1', reviewer = 'reviewer-a', doors = DOORS, meta = '', body = '', blocking = blockingOf(body), notes = '', verdict = 'APPROVE', at }) => `${title}\n\n- Reviewer: ${reviewer}\n- Date: 2026-12-01\n${doors}${meta}\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n${body}\n${blocking ? `${blocking}\n\n` : ''}${notes ? `## Notes\n\n${notes}\n` : ''}Verdict: ${verdict} ${at}\n`;

export function setup(name) {
  const F = threadsFixture(name);
  F.sup(['feature', 'add', 'stand', '--json', JSON.stringify({ title: 'Stand', goals: [F.goal], stories: [{ id: 'ST-S1', text: 'approvals stand', release: 'v1.0.0' }] })]);
  const add = (id, extra = {}) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'stand', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['ST-S1'], depends_on: [], touches: [`src/${id}/**`], done_when: ['its test passes in CI'], ...extra })]);
  // a ticket's branch in its own worktree, and a commit there
  const branch = (id) => { const wt = path.join(F.base, `wt-${id}`); F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, wt, 'origin/main'], F.old); return wt; };
  const commit = (wt, msg) => { F.g(['add', '-A'], wt); F.g(['commit', '-qm', msg], wt); return F.g(['rev-parse', 'HEAD'], wt); };
  // a review record of a stage at a commit: its findings (body), its verdict, its notes (extra), lines under the door line (meta), its Blocking line
  const record = (id, wt, stage, at, { pass = 1, body = '', reviewer = 'reviewer-a', verdict = 'APPROVE', extra = '', meta = '', doors = DOORS, blocking = blockingOf(body) } = {}) => {
    const text = recordText({ title: `# ${stage[0].toUpperCase()}${stage.slice(1)} review, pass ${pass}`, reviewer, doors, meta, body, blocking, notes: extra, verdict, at });
    write(path.join(TDIR(wt, id), `reviews/${stage}-${pass}.md`), text);
    commit(wt, `${id}: ${stage} review ${pass}`);
  };
  // the worker's selfcheck of the committed draft (worker.md §4), every rule it lists ticked: true when
  // it passed. One run ticking the kit-wide rules by name; only if this fleet's own rules differ (its
  // recent CHANGES records), a second run ticking what the first one listed.
  const checked = (id, stage) => {
    const W = { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id, DEVTEAM_SUPERVISOR: NO_PANE };
    const tick = (rules) => F.run(F.old, ['selfcheck', stage, '--json', '--tick', ...rules.map((r) => `${r}: read the whole draft against this rule, row by row`)], W);
    const first = tick(stage === 'plan' ? ['worker.md §4', 'quality.md §6'] : ['worker.md §4']);
    if (first.status === 0) return true;
    const rules = JSON.parse(first.out || '{"rules":[]}').rules ?? [];
    return rules.length > 0 && tick(rules.map((r) => r.rule)).status === 0;
  };
  // the spec (or plan) written and committed, self-checked (unchecked: not), then its review at that commit (none: no review)
  const reviewed = (id, wt, stage, { text = stage === 'plan' ? PLAN : SPEC(id), none = false, unchecked = false, ...how } = {}) => {
    write(path.join(TDIR(wt, id), `${stage}.md`), text);
    const at = commit(wt, `${id}: ${stage}`);
    if (!unchecked) checked(id, stage);
    if (!none) record(id, wt, stage, at, how);
    return at;
  };
  // a wait is running (it marks run/standing-wait with its live pid each cycle; this test's own pid
  // stands in), so send may leave a request to it
  const waitRan = () => write(path.join(F.old, 'docs/devteam/run/standing-wait'), `${process.pid}\n`);
  // the worker's send, as its own process makes it: what it printed, and the message id
  const send = (id, text, kind = 'review-request', pane = NO_PANE, { wait = true } = {}) => { if (wait) waitRan(); const r = F.run(F.old, ['send', 'supervisor', text, '--kind', kind], { DEVTEAM_TICKET: id, DEVTEAM_SUPERVISOR: pane }); assert.equal(r.status, 0, r.err); return { id: r.out.trim(), err: r.err, why: r.err.match(/not the standing approval's: (.*)$/m)?.[1] ?? null }; };
  const ask = (id, pane = NO_PANE) => send(id, `${id}: reviewed, please approve`, 'review-request', pane).id;
  const sweep = (env = {}) => JSON.parse(F.sup(['standing-approvals', '--json'], env));
  const acts = (id, cls) => JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((a) => a.class === cls && (a.refs ?? [])[0] === id);
  const open = () => JSON.parse(F.sup(['messages', '--open', '--to', 'supervisor', '--json', '--tail', '1000']));
  const stamp = () => { const at = new Date(Date.now() - 60000).toISOString(); return `${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`; };
  return { F, add, branch, commit, checked, record, reviewed, send, ask, sweep, acts, open, stamp, waitRan };
}
// every case's outcome as a list of what went wrong ([] when each [ticket, why] is as expected: why
// null for approved once as cls, else a regex of why it is left, its request open for the supervisor),
// so a broken rule names its case (and a mutation check names each one)
export const outcomes = (S, cases, sent, r, cls) => {
  const opened = S.open();
  const wrong = [];
  for (const [id, why] of cases) {
    const said = sent.get(id)?.why ?? r.left.find((l) => l.ticket === id)?.why ?? '(not judged)';
    const approved = S.acts(id, cls).length;
    if (!why) { if (approved !== 1) wrong.push(`${id}: not approved (${said})`); continue; }
    if (!why.test(said)) wrong.push(`${id}: left for "${said}", expected ${why}`);
    if (approved) wrong.push(`${id}: approved`);
    if (!opened.some((m) => m.created_by === id && m.kind === 'review-request')) wrong.push(`${id}: its request is not open for the supervisor`);
  }
  return wrong;
};
