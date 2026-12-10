// The plan-ahead tickets the findings that offer work name (planAheadStarts): ready --plan-ahead's
// rows whose line can reach a build. One behind a goal that isn't running (blocked-by-goal-hold's), a
// superseded dependency (fix-dependency's) or a cycle (break-cycle's) is left out, and so is a build
// row that only overlaps a running ticket. Those whose dependencies a worker has begun come first.
// idle-capacity names them after the workers to start: on a fleet with free slots it speaks first,
// so fleet-idle (fleet-idle.test.mjs) would never name them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { threadsFixture, liveWindow } from './lib/kit.mjs';

test('idle-capacity names the plan-ahead tickets worth a worker, begun lines first', () => {
  const F = threadsFixture('plan-ahead-starts');
  try {
    const goal = (title, p) => F.sup(['goal', 'add', '--title', title, '--outcome', 'it ships', '--measure', 'share', '--target', '80', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'none', '--preconditions', 'a', '--priority', '2', '--from', F.goal]).trim().split(/\s/)[0];
    const held = goal('Held', 2);
    F.sup(['feature', 'add', 'pa-work', '--json', JSON.stringify({ title: 'PA', goals: [F.goal], stories: [{ id: 'PA-S1', text: 'it works', release: 'v1.0.0' }] })]);
    F.sup(['feature', 'add', 'pa-held', '--json', JSON.stringify({ title: 'PH', goals: [held], stories: [{ id: 'PH-S1', text: 'it works', release: 'v1.0.0' }] })]);
    const ticket = (id, deps = [], o = {}) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'pa-work', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['PA-S1'], depends_on: deps, touches: [`src/${id}/**`], done_when: ['its test passes in CI'], ...o })]);
    const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
    const phase = (id, to, agoMs) => F.hand(id, { id: `h-${stamp(new Date(Date.now() - agoMs))}-${id}`, type: 'phase', from: null, to }, agoMs, `${id}.jsonl`);
    const idle = () => JSON.parse(F.sup(['metrics', '--json'])).findings.find((x) => x.kind === 'idle-capacity' && /ready$/.test(x.subject))?.suggestion;

    ticket('pa-01-base');
    ticket('pa-02-next', ['pa-01-base']);
    // a worker on pa-04-running's build since two hours ago, its window open and silent since:
    // pa-03-begun waits on a begun line, and the worker holds its parts
    ticket('pa-04-running');
    ticket('pa-03-begun', ['pa-04-running']);
    phase('pa-04-running', 'build', 2 * 3600000);
    liveWindow(F.old, F.env(F.SUP), 'pa-04-running');
    // a launch on pa-13-stopped stopped before its agent ran (no worktree, no window): not begun.
    // Held, so it isn't ready to build either.
    ticket('pa-13-stopped');
    ticket('pa-14-behind-stopped', ['pa-13-stopped']);
    phase('pa-13-stopped', 'starting', 3 * 3600000);
    F.sup(['ticket', 'hold', 'pa-13-stopped', '--for', 'external:later', '--until', new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), '--reason', 'later']);
    // no line a build can reach: behind a goal the owner parked, a superseded ticket, a cycle
    F.sup(['ticket', 'add', 'pa-06-heldgoal', '--json', JSON.stringify({ title: 'pa-06-heldgoal', feature: 'pa-held', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['PH-S1'], depends_on: [], touches: ['src/pa-06-heldgoal/**'], done_when: ['its test passes in CI'] })]);
    ticket('pa-05-behind-held', ['pa-06-heldgoal']);
    ticket('pa-08-old');
    ticket('pa-07-behind-old', ['pa-08-old']);
    F.sup(['ticket', 'set', 'pa-08-old', '--json', JSON.stringify({ superseded_by: 'pa-01-base' })]);
    ticket('pa-09-loop');
    ticket('pa-10-loop', ['pa-09-loop']);
    F.sup(['ticket', 'set', 'pa-09-loop', '--json', JSON.stringify({ depends_on: ['pa-10-loop'] })]);
    ticket('pa-11-behind-loop', ['pa-09-loop']);
    // ready to build, but its touches overlap the running pa-04-running: a build row, never plan-ahead
    ticket('pa-12-overlap', [], { touches: ['src/pa-04-running/**'] });
    F.owner(['goal', 'hold', held, 'park', '--owner']);

    const rows = JSON.parse(F.sup(['ready', '--plan-ahead', '--json'])).ready;
    const of = (mode) => rows.filter((r) => r.mode === mode).map((r) => r.id).sort();
    // ready --plan-ahead lists them all: the finding narrows them
    assert.deepEqual(of('plan-ahead'), ['pa-02-next', 'pa-03-begun', 'pa-14-behind-stopped', 'pa-05-behind-held', 'pa-07-behind-old', 'pa-09-loop', 'pa-10-loop', 'pa-11-behind-loop'].sort());
    assert.ok(rows.some((r) => r.id === 'pa-12-overlap' && r.mode === 'build' && r.overlaps_active), JSON.stringify(rows));
    // ready's own order puts pa-02-next first; the begun line goes ahead of it
    const at = (id) => rows.findIndex((r) => r.id === id);
    assert.ok(at('pa-02-next') < at('pa-03-begun') && at('pa-02-next') < at('pa-14-behind-stopped'), `ready orders pa-02-next first: ${rows.map((r) => r.id)}`);
    assert.equal(idle(), 'make workers for: pa-01-base; then for plan-ahead tickets, whose spec and plan can start now: pa-03-begun, pa-02-next, pa-14-behind-stopped');

    // pa-01-base held: nothing can start (pa-12-overlap waits on pa-04-running's touches), and
    // pa-04-running's worker is silent past stale_after_minutes, so fleet-idle speaks. The ready chore it
    // names stays first, then the same plan-ahead tickets, before a chore made up.
    F.sup(['ticket', 'hold', 'pa-01-base', '--for', 'external:copy', '--until', new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), '--reason', 'waits on the copy answer']);
    const fs1 = JSON.parse(F.sup(['metrics', '--json'])).findings;
    assert.ok(!fs1.some((x) => x.kind === 'idle-capacity'), JSON.stringify(fs1.map((x) => x.kind)));
    const fi = fs1.find((x) => x.kind === 'fleet-idle');
    assert.ok(fi, JSON.stringify(fs1.map((x) => x.kind)));
    assert.match(fi.detail, /\(3 can plan ahead\)$/);
    assert.match(fi.suggestion, /^in order: 1\. start a ready chore \(worker pa-12-overlap\); 2\. start a plan-ahead ticket, so its spec and plan are done when its dependencies merge \(pa-03-begun, pa-02-next, pa-14-behind-stopped\); 3\. split /);
    assert.doesNotMatch(fi.suggestion, /add a chore/);
    F.sup(['ticket', 'release', 'pa-01-base']);

    // nothing to plan ahead: the suggestion is the workers alone
    F.sup(['ticket', 'set', 'pa-02-next', '--json', JSON.stringify({ superseded_by: 'pa-01-base' })]);
    F.sup(['ticket', 'set', 'pa-03-begun', '--json', JSON.stringify({ superseded_by: 'pa-01-base' })]);
    F.sup(['ticket', 'set', 'pa-14-behind-stopped', '--json', JSON.stringify({ superseded_by: 'pa-01-base' })]);
    assert.equal(idle(), 'make workers for: pa-01-base');
  } finally { F.done(); }
});
