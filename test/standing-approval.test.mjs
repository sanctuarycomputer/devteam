// The supervisor's standing approval (constitution.md §1, quality.md §3): on a risk normal ticket
// with no one-way door and no contract, the kit logs approve-spec and approve-plan itself, from the
// supervisor's wait, once the worker asks and the latest review of that stage approves at the head
// with every blocking finding dispositioned. Supervisors were spending a turn on each of about 570
// such requests a week, approving from the same verdict the kit can read. Anything else (high risk,
// a door, a contract, an unanswered finding, a verdict that no longer holds) stays the supervisor's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture, write, review, until } from './lib/kit.mjs';
import { startWait } from './lib/wait-trace.mjs';

const TDIR = (wt, id) => path.join(wt, 'docs/devteam/project/tickets', id);
const PLAN = '# plan\n\n## TL;DR\n\n- add the page and its test\n\n## Tasks\n\n- T1 page\n';
const finding = (sev, disp) => `| F1 | ${sev} | spec §2 | spec.md | defect: the edge is missing | ${disp} |\n`;

function setup(name) {
  const F = threadsFixture(name);
  F.sup(['feature', 'add', 'stand', '--json', JSON.stringify({ title: 'Stand', goals: [F.goal], stories: [{ id: 'ST-S1', text: 'approvals stand', release: 'v1.0.0' }] })]);
  const add = (id, extra = {}) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'stand', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['ST-S1'], depends_on: [], touches: [`src/${id}/**`], done_when: ['its test passes in CI'], ...extra })]);
  // a ticket's branch in its own worktree, and a commit there
  const branch = (id) => { const wt = path.join(F.base, `wt-${id}`); F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, wt, 'origin/main'], F.old); return wt; };
  const commit = (wt, msg) => { F.g(['add', '-A'], wt); F.g(['commit', '-qm', msg], wt); return F.g(['rev-parse', 'HEAD'], wt); };
  // the spec (or plan) written and committed, then its review at that commit
  const reviewed = (id, wt, stage, { body = '', text = stage === 'plan' ? PLAN : `# spec\n\n${id}\n`, reviewer = 'reviewer-a' } = {}) => {
    write(path.join(TDIR(wt, id), `${stage}.md`), text);
    const at = commit(wt, `${id}: ${stage}`);
    write(path.join(TDIR(wt, id), `reviews/${stage}-1.md`), review(reviewer, at).replace('|---|---|---|---|---|---|\n', `|---|---|---|---|---|---|\n${body}`));
    commit(wt, `${id}: ${stage} review`);
    return at;
  };
  const ask = (id) => F.ok(F.old, ['send', 'supervisor', `${id}: reviewed, please approve`, '--kind', 'review-request'], { DEVTEAM_TICKET: id });
  const sweep = () => JSON.parse(F.sup(['standing-approvals', '--json']));
  const acts = (id, cls) => JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((a) => a.class === cls && (a.refs ?? [])[0] === id);
  const open = () => JSON.parse(F.sup(['messages', '--open', '--to', 'supervisor', '--json']));
  return { F, add, branch, commit, reviewed, ask, sweep, acts, open };
}

test('a risk normal ticket: the kit logs approve-spec, then approve-plan, as the standing approval, once each', () => {
  const S = setup('standing-normal');
  try {
    const id = 'web-01-page';
    S.add(id);
    const wt = S.branch(id);
    S.reviewed(id, wt, 'spec', { body: finding('Important', 'fixed in the next commit') });
    const req = S.ask(id);
    const r = S.sweep();
    assert.deepEqual(r.approved.map((a) => `${a.ticket} ${a.class} ${a.message}`), [`${id} approve-spec ${req}`], JSON.stringify(r));
    const [a] = S.acts(id, 'approve-spec');
    assert.equal(a.standing, true, 'the act says it is the standing approval');
    assert.equal(a.created_by, 'supervisor', "it is the supervisor's approval");
    assert.ok(!S.open().some((m) => m.id === req), 'the request is answered');
    const told = JSON.parse(S.F.sup(['messages', '--to', id, '--json'])).find((m) => m.re === req);
    assert.match(told?.text ?? '', /standing approval/, 'the worker is told, citing its request');
    // idempotent: nothing more on a second sweep, and approve-plan waits for its own request and review
    assert.deepEqual(S.sweep().approved, []);
    assert.equal(S.acts(id, 'approve-spec').length, 1);
    assert.equal(S.acts(id, 'approve-plan').length, 0);
    S.reviewed(id, wt, 'plan');
    S.ask(id);
    assert.deepEqual(S.sweep().approved.map((x) => x.class), ['approve-plan']);
    assert.equal(S.acts(id, 'approve-plan')[0].standing, true);
    assert.deepEqual(S.sweep().approved, [], 'once');
    // check-ticket counts the standing approvals as approvals
    const fails = S.F.run(S.F.old, ['check-ticket', id, '--sha', S.F.g(['rev-parse', 'HEAD'], wt)], S.F.SUP);
    assert.doesNotMatch(`${fails.out}\n${fails.err}`, /spec not approved|plan not approved/);
    // log-check takes the lines; a standing mark on another class is refused
    S.F.ok(S.F.old, ['log-check']);
    const at = new Date(Date.now() - 60000).toISOString();
    const bad = S.F.checkWith(['supervisor', { type: 'act', class: 'merge-word', what: 'x', refs: [id], standing: true, id: `a-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor` }, null]);
    assert.notEqual(bad.status, 0);
    assert.match(bad.said, /standing is on the supervisor's approve-spec and approve-plan/);
  } finally { S.F.done(); }
});

test('high risk, a door, a contract, an unanswered finding and a stale verdict are each left for the supervisor', () => {
  const S = setup('standing-left');
  try {
    const cases = [
      ['web-11-high', { risk: 'high' }, {}, /risk high/],
      ['web-12-door', { one_way_doors: ['drops the old table'] }, {}, /one-way doors/],
      ['web-13-contract', { contracts: { provides: ['page-api'] } }, {}, /contract/],
      ['web-14-finding', {}, { body: finding('Important', '') }, /F1 has no disposition/],
      ['web-15-stale', {}, { stale: true }, /does not hold/],
      ['web-16-unsure', { size: 'M' }, {}, /uncertainty high/],
    ];
    for (const [id, extra, how] of cases) {
      S.add(id, extra);
      const wt = S.branch(id);
      S.reviewed(id, wt, 'spec', how);
      // the spec changed after its review: the verdict is no longer at this head
      if (how.stale) { write(path.join(TDIR(wt, id), 'spec.md'), '# spec\n\nchanged after the review\n'); S.commit(wt, `${id}: spec edit`); }
      S.ask(id);
    }
    const r = S.sweep();
    assert.deepEqual(r.approved, [], JSON.stringify(r.approved));
    for (const [id, , , why] of cases) {
      assert.match(r.left.find((l) => l.ticket === id)?.why ?? '(not judged)', why, id);
      assert.equal(S.acts(id, 'approve-spec').length, 0, `${id}: no approval`);
      assert.ok(S.open().some((m) => m.created_by === id), `${id}: its request stays open for the supervisor`);
    }
    // the supervisor's own approval is unchanged
    S.F.sup(['act', '--class', 'approve-spec', '--refs', 'web-11-high', '--', 'read the whole spec']);
    assert.equal(S.acts('web-11-high', 'approve-spec')[0].standing, undefined, "the supervisor's own approval carries no standing mark");
  } finally { S.F.done(); }
});

test("the supervisor's wait answers a request it can approve before it reads its messages", async (t) => {
  const S = setup('standing-wait');
  t.after(() => S.F.done());
  const id = 'web-21-wait';
  S.add(id);
  const wt = S.branch(id);
  S.reviewed(id, wt, 'spec');
  // a worker at work and no high finding open, so nothing else wakes the wait
  S.F.ok(S.F.old, ['phase', 'spec'], { DEVTEAM_TICKET: id });
  const highs = () => JSON.parse(S.F.sup(['metrics', '--json'])).findings.filter((f) => f.severity === 'high');
  for (const f of highs()) S.F.sup(['ack', f.kind, f.subject, '--reason', 'test']);
  const w = startWait({ F: S.F, DT: path.join(S.F.old, 'docs/devteam/scripts/devteam.mjs') }, { DEVTEAM_SUPERVISOR: 'no-such-session:0' }, 1);
  try {
    await until(() => w.lines().length > 0 || w.child.exitCode !== null, 'a first snapshot');
    const req = S.ask(id);
    await until(() => S.acts(id, 'approve-spec').length > 0 || w.child.exitCode !== null, 'the standing approval');
    assert.equal(S.acts(id, 'approve-spec')[0]?.standing, true, `${w.out()}${w.err()}`);
    // and the request never reaches the supervisor: a few cycles on, wait has not reported it
    const n = w.lines().length;
    await until(() => w.lines().length >= n + 3 || w.child.exitCode !== null, 'three more cycles');
    if (w.child.exitCode !== null) await w.done;
    assert.doesNotMatch(w.out(), new RegExp(req), 'the answered request is not reported');
    assert.ok(!S.open().some((m) => m.id === req), 'and is not open');
  } finally { w.kill(); }
});
