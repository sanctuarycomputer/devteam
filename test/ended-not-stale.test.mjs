// kit-1087: a session ended since its last launch (sessionEndedAt, kit-1081) is down on purpose. The
// tick's stale-worker (collectMetrics) and planner-gone (plannerDown) skip it; one launched again
// after its end is judged as before. Lines are written as the kit writes them, at times the test
// picks; no tmux session is up for the fixture's fleet, so every window reads as gone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findings, fixture } from './lib/recovery-fixture.mjs';

const MIN = 60000;
const ago = (min) => new Date(Date.now() - min * MIN).toISOString();
const act = (what, refs) => ({ type: 'act', class: 'worker-slots', what, refs, reversible: true });
const raised = (F, kind, subject) => findings(F).some((f) => f.kind === kind && f.subject === subject);

test('stale-worker: a worker ended since its last launch raises none; launched again, it is stale as before', () => {
  const F = fixture('ended-worker');
  try {
    const id = 'demo-01-a';
    // launched 3 h ago, last heard from 2 h ago in build: past stale_after_minutes (30)
    F.worker(id, { started: false, at: ago(180) });
    F.logLine(id, { type: 'phase', from: null, to: 'starting' }, ago(170));
    F.logLine(id, { type: 'phase', from: 'starting', to: 'build' }, ago(120));
    assert.ok(raised(F, 'stale-worker', id), 'launched and silent: stale-worker (the control)');
    F.logLine('supervisor', act(`ended worker ${id}: told to stop`, [id]), ago(60));
    assert.ok(!raised(F, 'stale-worker', id), 'ended since its last launch: no stale-worker');
    // started again after the end: the end no longer holds, and the silence counts as today
    F.logLine('supervisor', act(`resumed worker ${id} in ${F.session}:${id}`, [id]), ago(40));
    assert.ok(raised(F, 'stale-worker', id), 'launched again after its end: stale-worker again');
  } finally { F.done(); }
});

test('planner-gone: a planner ended since its last launch raises none; launched again, it is gone as before', () => {
  const F = fixture('ended-planner');
  try {
    const who = 'plan-pl1';
    F.planner('pl1', { at: ago(180) });
    assert.ok(raised(F, 'planner-gone', who), 'launched, its window gone: planner-gone (the control)');
    F.logLine('supervisor', act(`ended planner ${who}: told to stop`, ['plan/pl1']), ago(60));
    assert.ok(!raised(F, 'planner-gone', who), 'ended since its last launch: no planner-gone');
    F.logLine('supervisor', act(`resumed planner ${who} in ${F.session}:${who}`, []), ago(40));
    assert.ok(raised(F, 'planner-gone', who), 'launched again after its end: planner-gone again');
  } finally { F.done(); }
});

// final-1 Minor 1: an end in the same millisecond as the launch is an end (sessionEndedAt >= launch,
// the rule sessionsToRelaunch, suspendable and --if-gone share), for both skips
test('an end in the same millisecond as the launch counts as ended: neither stale-worker nor planner-gone', () => {
  const F = fixture('ended-same-ms');
  try {
    const at = ago(180);
    const id = 'demo-02-b';
    F.worker(id, { started: false, at });
    F.logLine(id, { type: 'phase', from: null, to: 'starting' }, ago(170));
    F.logLine(id, { type: 'phase', from: 'starting', to: 'build' }, ago(120));
    F.planner('pl2', { at });
    assert.ok(raised(F, 'stale-worker', id) && raised(F, 'planner-gone', 'plan-pl2'), 'launched, not ended: both raised (the control)');
    F.logLine('supervisor', act(`ended worker ${id}: told to stop`, [id]), at);
    F.logLine('supervisor', act('ended planner plan-pl2: told to stop', ['plan/pl2']), at);
    assert.ok(!raised(F, 'stale-worker', id), 'ended at its launch\'s own millisecond: no stale-worker');
    assert.ok(!raised(F, 'planner-gone', 'plan-pl2'), 'ended at its launch\'s own millisecond: no planner-gone');
  } finally { F.done(); }
});
