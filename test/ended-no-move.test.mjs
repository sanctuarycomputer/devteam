// kit-1448: a worker or planner ended since its last launch (sessionEndedAt, kit-1081) stays down until
// it is started again. Its move is the quiet "ended" row (T8e, P3e), never resume-worker (T8b), its phase (T8) or
// planning (P4), so it is never owed or stalled; started again after its end, it has its moves as
// before. Lines are written as the kit writes them, at times the test picks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, json } from './lib/kit.mjs';
import { findings, fixture } from './lib/recovery-fixture.mjs';

const HOUR = 3600000;
const ago = (h) => new Date(Date.now() - h * HOUR).toISOString();
const act = (what, refs) => ({ type: 'act', class: 'worker-slots', what, refs, reversible: true });
const moveOf = (F, subject) => { const r = F.run(['moves', '--json']); assert.equal(r.status, 0, r.stderr); return json(r.stdout).moves.find((m) => m.subject === subject); };
const stalled = (F) => findings(F).filter((f) => f.kind === 'move-stalled').map((f) => f.subject.split(' ')[0]).sort();
const end = (F, role, name, at) => F.logLine('supervisor', act(`ended ${role} ${name}: told to stop`, [name]), at);
const again = (F, role, name, at) => F.logLine('supervisor', act(`resumed ${role} ${name} in ${F.session}:${name}`, [name]), at);
// launched 60 h ago, in build and silent for 55: past next_move_stall_hours
const building = (F, id, at = ago(60)) => {
  F.worker(id, { started: false, at });
  F.logLine(id, { type: 'phase', from: null, to: 'starting' }, ago(56));
  F.logLine(id, { type: 'phase', from: 'starting', to: 'build' }, ago(55));
};
const isEnded = (m, at, what) => {
  assert.equal(m?.move, 'ended', `${what}: the ended row`);
  assert.deepEqual([m.quiet, m.flag, m.rung, m.since], ['hold', null, 0, at], `${what}: quiet, never owed or stalled, since its end`);
};

test('worker, its tmux session missing: ended, no phase move (T8); launched again, it is back', () => {
  const F = fixture('enm-worker-reboot');
  try {
    const id = 'demo-01-a';
    building(F, id);
    assert.equal(moveOf(F, `ticket:${id}`).move, 'build', 'not ended: its phase (the control)');
    const at = ago(50);
    end(F, 'worker', id, at);
    isEnded(moveOf(F, `ticket:${id}`), at, 'ended since its last launch');
    again(F, 'worker', id, ago(40));
    assert.equal(moveOf(F, `ticket:${id}`).move, 'build', 'launched again after its end: its phase again');
  } finally { F.done(); }
});

test('worker, its window gone from a live tmux session: ended, no resume-worker (T8b); launched again, it is back', { skip: !hasTmux && 'no tmux' }, () => {
  const F = fixture('enm-worker-window');
  try {
    const id = 'demo-01-a';
    building(F, id);
    F.ensureSession();
    assert.equal(moveOf(F, `ticket:${id}`).move, 'resume-worker', 'not ended: resume-worker (the control)');
    const at = ago(50);
    end(F, 'worker', id, at);
    isEnded(moveOf(F, `ticket:${id}`), at, 'ended since its last launch');
    again(F, 'worker', id, ago(40));
    assert.equal(moveOf(F, `ticket:${id}`).move, 'resume-worker', 'launched again after its end: resume-worker again');
  } finally { F.done(); }
});

test('planner: ended, no planning move (P4), its tmux session missing or up; launched again, its moves are back', { skip: !hasTmux && 'no tmux' }, () => {
  const F = fixture('enm-planner');
  try {
    const who = 'plan-pl1';
    F.planner('pl1', { at: ago(60) });
    assert.equal(moveOf(F, 'planner:pl1').move, 'planning', 'not ended, no tmux session: planning (the control)');
    const at = ago(50);
    end(F, 'planner', who, at);
    isEnded(moveOf(F, 'planner:pl1'), at, 'ended, no tmux session');
    F.ensureSession();
    isEnded(moveOf(F, 'planner:pl1'), at, 'ended, its window gone');
    again(F, 'planner', who, ago(40));
    assert.equal(moveOf(F, 'planner:pl1').move, 'resume-planner', 'launched again after its end, its window gone: resume-planner');
    F.killSession();
    assert.equal(moveOf(F, 'planner:pl1').move, 'planning', 'launched again after its end, no tmux session: planning');
  } finally { F.done(); }
});

// stale-worker covers a T8 move, and an ended worker raises none (kit-1087): without the ended row the
// move goes past next_move_stall_hours uncovered
test('an ended worker or planner never reaches move-stalled, its tmux session missing or up', { skip: !hasTmux && 'no tmux' }, () => {
  const F = fixture('enm-stalled');
  try {
    building(F, 'demo-01-a');
    F.planner('pl1', { at: ago(60) });
    // a planner's last sign of life counts its branch's last commit: one of 55 h ago
    const git = (args, env = {}) => execFileSync('git', args, { cwd: F.root, encoding: 'utf8', env: { ...process.env, ...env } }).trim();
    git(['branch', '-f', 'plan/pl1', git(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'plan'], { GIT_COMMITTER_DATE: ago(55), GIT_AUTHOR_DATE: ago(55) })]);
    F.ensureSession();
    assert.deepEqual(stalled(F), ['planner:pl1', 'ticket:demo-01-a'], 'not ended: both stalled (the control)');
    end(F, 'worker', 'demo-01-a', ago(50));
    end(F, 'planner', 'plan-pl1', ago(50));
    assert.deepEqual(stalled(F), [], 'ended, their windows gone: none stalled');
    F.killSession();
    assert.deepEqual(stalled(F), [], 'ended, no tmux session: none stalled');
  } finally { F.done(); }
});

test('a ticket behind an ended worker waits, not stalled', () => {
  const F = fixture('enm-behind');
  try {
    building(F, 'demo-01-a');
    F.logLine('supervisor', { type: 'ticket', id: 'demo-02-b', title: 'after it', feature: 'demo', depends_on: ['demo-01-a'] });
    const behind = () => { const m = moveOf(F, 'ticket:demo-02-b'); return [m.move, m.flag, m.via]; };
    assert.deepEqual(behind(), ['waits-for-ticket', 'stalled', 'ticket:demo-01-a'], 'not ended: stalled behind it (the control)');
    end(F, 'worker', 'demo-01-a', ago(50));
    assert.deepEqual(behind(), ['waits-for-ticket', 'waiting', 'ticket:demo-01-a'], 'ended: waiting behind it');
  } finally { F.done(); }
});

test('an end in the same millisecond as the launch counts, for a worker and a planner', () => {
  const F = fixture('enm-same-ms');
  try {
    const at = ago(60);
    building(F, 'demo-01-a', at);
    F.planner('pl1', { at });
    end(F, 'worker', 'demo-01-a', at);
    end(F, 'planner', 'plan-pl1', at);
    isEnded(moveOf(F, 'ticket:demo-01-a'), at, 'worker, same millisecond');
    isEnded(moveOf(F, 'planner:pl1'), at, 'planner, same millisecond');
  } finally { F.done(); }
});

test('ended with its window still open: judged by its window as before, worker and planner', { skip: !hasTmux && 'no tmux' }, () => {
  const F = fixture('enm-window-open');
  try {
    building(F, 'demo-01-a');
    F.planner('pl1', { at: ago(60) });
    F.agent('demo-01-a', ['working']);
    F.agent('plan-pl1', ['working']);
    end(F, 'worker', 'demo-01-a', ago(50));
    end(F, 'planner', 'plan-pl1', ago(50));
    assert.equal(moveOf(F, 'ticket:demo-01-a').move, 'build', 'worker, window open: its phase');
    assert.notEqual(moveOf(F, 'planner:pl1').move, 'ended', 'planner, window open: not ended');
  } finally { F.done(); }
});

// the rows the ended one leaves alone: a word owed, an unanswered message, a wait on a dependency
// (blocked is no working phase), and a launch stopped before its agent ran (stoppedLaunch: starting,
// its worktree gone), which is started, never left as ended
test('ended, but something is still owed: the word, the answer, the wait and the start keep their moves', () => {
  const F = fixture('enm-owed');
  try {
    building(F, 'demo-01-a');
    F.logLine('demo-01-a', { type: 'phase', from: 'build', to: 'awaiting-word' }, ago(54));
    F.worker('demo-02-b', { started: false, at: ago(60) });
    F.logLine('demo-02-b', { type: 'phase', from: null, to: 'starting' }, ago(56));
    fs.rmSync(path.join(F.root, '.worktrees', 'demo-02-b'), { recursive: true });
    building(F, 'demo-03-c');
    F.logLine('demo-03-c', { type: 'phase', from: 'build', to: 'blocked' }, ago(54));
    F.logLine('supervisor', { op: 'set', id: 'demo-03-c', type: 'ticket', depends_on: ['demo-01-a'] }, ago(54));
    F.planner('pl1', { at: ago(60) });
    // a planner's own lines are in its monthly file: plan-pl1.jsonl is its plan
    F.logLine('plan-pl1-2026-11', { by: 'plan-pl1', id: 'm-20261101-000000001-plan-pl1', type: 'message', kind: 'blocked', to: 'supervisor', text: 'which way?' }, ago(54));
    end(F, 'worker', 'demo-01-a', ago(50));
    end(F, 'worker', 'demo-02-b', ago(50));
    end(F, 'worker', 'demo-03-c', ago(50));
    end(F, 'planner', 'plan-pl1', ago(50));
    const moves = json(F.run(['moves', '--json']).stdout).moves;
    const move = (subject) => moves.find((m) => m.subject === subject)?.move;
    assert.equal(move('ticket:demo-01-a'), 'give-word', 'worker, a word owed: give-word');
    assert.equal(move('ticket:demo-02-b'), 'start-worker', 'worker, stopped before its agent ran: start-worker');
    assert.equal(move('ticket:demo-03-c'), 'waits-for-ticket', 'worker, blocked on a dependency: waits-for-ticket');
    assert.equal(move('planner:pl1'), 'answer-planner', 'planner, a message unanswered: answer-planner');
  } finally { F.done(); }
});
