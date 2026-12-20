// kit-1081: ending a worker or planner writes one worker-slots act whose what begins "ended " and
// whose refs name the ticket (a planner's, plan/<feature>), whatever happens to its worktree.
// worker|planner <id> --end ends it (the line first, then its own window on the kit's own tmux,
// nothing else); worker --remove ends it the same way; a session already ended gets no second
// line; accounts-tick brings back no ended session until it is started again; a restart give-up
// is a pause and writes no ended line. Stand-in agents and a throwaway tmux server throughout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, json, until, write } from './lib/kit.mjs';
import { findings, fixture, OFF, tmuxShim } from './lib/recovery-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const acts = (F) => json(F.run(['log', '--type', 'act', '--json']).stdout).filter((a) => a.class === 'worker-slots');
const ended = (F) => acts(F).filter((a) => String(a.what).startsWith('ended '));
const AS_WORKER = { DEVTEAM_ROLE: 'worker' };
const git = (args, cwd) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
// the fixture's worktree is a plain folder: make it a real worktree of the project on ticket/<id>
const realWorktree = (F, id) => {
  const wt = path.join(F.root, '.worktrees', id);
  fs.rmSync(wt, { recursive: true, force: true });
  git(['worktree', 'add', '-q', '-b', `ticket/${id}`, wt], F.root);
  return wt;
};

test('worker --end: one ended line naming the ticket, then its own window closes; the worktree and other windows stay; a second --end writes nothing', { skip: !hasTmux }, () => {
  const F = fixture('end-worker');
  try {
    F.worker('demo-01-a');
    F.agent('demo-01-a', ['working']);
    F.agent('demo-02-b', ['working']);
    const r = F.run(['worker', 'demo-01-a', '--end', '--reason', 'told to stop']);
    const lines = ended(F);
    assert.equal(lines.length, 1, `one ended line: ${JSON.stringify(lines)}`);
    assert.equal(lines[0].what, 'ended worker demo-01-a: told to stop');
    assert.deepEqual(lines[0].refs, ['demo-01-a']);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!F.windows().includes('demo-01-a'), 'its window closed');
    assert.ok(F.windows().includes('demo-02-b'), 'another session\'s window stays');
    assert.ok(fs.existsSync(path.join(F.root, '.worktrees', 'demo-01-a')), 'its worktree stays');
    const again = F.run(['worker', 'demo-01-a', '--end']);
    assert.equal(ended(F).length, 1, 'no second line for a session already ended');
    assert.equal(again.status, 0, again.stderr);
    assert.match(again.stdout, /demo-01-a is already ended/);
  } finally { F.done(); }
});

test('planner --end: the line names plan/<feature>', { skip: !hasTmux }, () => {
  const F = fixture('end-planner');
  try {
    F.planner('pl1');
    F.agent('plan-pl1', ['planning']);
    const r = F.run(['planner', 'pl1', '--end']);
    const lines = ended(F);
    assert.equal(lines.length, 1, `one ended line: ${JSON.stringify(lines)}`);
    assert.equal(lines[0].what, 'ended planner plan-pl1');
    assert.deepEqual(lines[0].refs, ['plan/pl1']);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!F.windows().includes('plan-pl1'), 'its window closed');
  } finally { F.done(); }
});

test('--end of a launched session with no window and no worktree still writes its line; one never launched has nothing to end', { skip: !hasTmux }, () => {
  const F = fixture('end-gone');
  try {
    F.worker('demo-03-c');
    fs.rmSync(path.join(F.root, '.worktrees', 'demo-03-c'), { recursive: true, force: true });
    const r = F.run(['worker', 'demo-03-c', '--end', '--reason', 'told to stop on 23 Nov']);
    assert.deepEqual(ended(F).map((a) => a.what), ['ended worker demo-03-c: told to stop on 23 Nov']);
    assert.equal(r.status, 0, r.stderr);
    F.worker('demo-04-d', { launched: false });
    const never = F.run(['worker', 'demo-04-d', '--end']);
    assert.match(never.stderr, /demo-04-d was never launched: there is no session to end/);
    assert.notEqual(never.status, 0);
    assert.equal(ended(F).length, 1);
  } finally { F.done(); }
});

test('worker --remove ends the session through the same line: one line, its window closed, its worktree gone; --end after it adds nothing', { skip: !hasTmux }, () => {
  const F = fixture('end-remove');
  try {
    F.worker('demo-05-e');
    const wt = realWorktree(F, 'demo-05-e');
    F.agent('demo-05-e', ['working'], wt);
    const r = F.run(['worker', 'demo-05-e', '--remove', '--force']);
    assert.deepEqual(ended(F).map((a) => [a.what, a.refs]), [['ended worker demo-05-e: its worktree removed', ['demo-05-e']]]);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!fs.existsSync(wt), 'its worktree is gone');
    assert.ok(!F.windows().includes('demo-05-e'), 'its window closed');
    F.run(['worker', 'demo-05-e', '--end']);
    assert.equal(ended(F).length, 1, 'no second line when --end follows --remove');
  } finally { F.done(); }
});

test('the line is written before the window closes, and the only tmux kill is that one window', { skip: !hasTmux }, () => {
  const F = fixture('end-order');
  try {
    F.worker('demo-06-f');
    F.agent('demo-06-f', ['working']);
    const calls = path.join(F.base, 'tmux-calls');
    const log = path.join(F.root, 'docs/devteam/run/log');
    const shim = tmuxShim(F, `echo "$1 $3" >> ${JSON.stringify(calls)}\nif [ "$1" = kill-window ]; then cat ${JSON.stringify(log)}/*.jsonl | grep -c '"what":"ended worker demo-06-f' >> ${JSON.stringify(calls)}; fi`);
    const r = F.run(['worker', 'demo-06-f', '--end'], shim);
    const seen = fs.existsSync(calls) ? cliRead(fs.readFileSync, fs, calls, 'utf8').trim().split('\n') : [];
    const kills = seen.filter((l) => /^kill-/.test(l));
    assert.deepEqual(kills, [`kill-window =${F.session}:demo-06-f`], 'one kill, of its own window only');
    assert.equal(seen[seen.indexOf(kills[0]) + 1], '1', 'its ended line was in the log when the window closed');
    assert.equal(r.status, 0, r.stderr);
  } finally { F.done(); }
});

test('--end is the supervisor\'s; a worktree with commits not on origin is refused unless --reason says why', { skip: !hasTmux }, () => {
  const F = fixture('end-guards');
  try {
    F.worker('demo-07-g');
    F.agent('demo-07-g', ['working']);
    const w = F.run(['worker', 'demo-07-g', '--end'], AS_WORKER);
    assert.notEqual(w.status, 0);
    assert.equal(ended(F).length, 0, 'a worker writes no ended line');
    assert.ok(F.windows().includes('demo-07-g'));

    F.worker('demo-08-h');
    const wt = realWorktree(F, 'demo-08-h');
    write(path.join(wt, 'work.txt'), 'half done\n');
    git(['add', 'work.txt'], wt);
    git(['commit', '-qm', 'wip'], wt);
    F.agent('demo-08-h', ['working'], wt);
    const refused = F.run(['worker', 'demo-08-h', '--end']);
    assert.match(refused.stderr, /\.worktrees\/demo-08-h has 1 commit not on origin: push it, or say why with --reason/);
    assert.equal(ended(F).length, 0, 'refused: no line');
    assert.notEqual(refused.status, 0);
    assert.ok(F.windows().includes('demo-08-h'), 'refused: its window stays');
    const r = F.run(['worker', 'demo-08-h', '--end', '--reason', 'its work is dropped']);
    assert.deepEqual(ended(F).map((a) => a.what), ['ended worker demo-08-h: its work is dropped']);
    assert.equal(r.status, 0, r.stderr);
  } finally { F.done(); }
});

test('accounts-tick brings back no ended session after tmux dies, until it is started again', { skip: !hasTmux }, async () => {
  const F = fixture('end-relaunch');
  try {
    F.worker('demo-09-i');
    F.agent('demo-09-i', ['working']);
    const end = F.run(['worker', 'demo-09-i', '--end']);
    F.killSession();
    const out = F.tick(OFF);
    assert.doesNotMatch(out, /relaunched demo-09-i/, 'an ended session stays down');
    assert.deepEqual(F.relaunched(), []);
    // skipped when the tick picks, so no restart attempt is spent on it (the --if-gone refusal alone would spend one)
    const spent = fs.existsSync(F.restartsFile) ? JSON.parse(cliRead(fs.readFileSync, fs, F.restartsFile, 'utf8')) : {};
    assert.equal(spent['demo-09-i'], undefined, 'no restart attempt spent on an ended session');
    assert.equal(end.status, 0, end.stderr);
    // started again by hand: from then on it is relaunched as any session is
    const back = F.run(['worker', 'demo-09-i', '--resume']);
    assert.equal(back.status, 0, back.stderr);
    await until(() => F.relaunched().length === 1, 'resumed by hand');
    // only the supervisor's ended line counts: one a worker writes by hand doesn't keep it down
    // (final-1 F2). The log refuses it ("ticket may not create act lines", as it refuses the
    // owner's worker-slots acts), so no reader sees it; sessionEndedAt's created_by filter is the
    // same rule again, as in lastLaunches
    F.logLine('demo-09-i', { type: 'act', class: 'worker-slots', what: 'ended worker demo-09-i', refs: ['demo-09-i'], reversible: true });
    F.killSession();
    assert.match(F.tick(OFF), /relaunched demo-09-i/);
    await until(() => F.relaunched().length === 2, 'relaunched by the tick');
  } finally { F.done(); }
});

test('a restart give-up is a pause: it writes no ended line', { skip: !hasTmux }, () => {
  const F = fixture('end-gave-up');
  try {
    F.worker('demo-10-j');
    write(F.restartsFile, JSON.stringify({ 'demo-10-j': [1, 2, 3].map((i) => Date.now() - (60 + i) * 60000) }));
    F.tick(OFF);
    assert.deepEqual(F.state().restart_gave_up, ['demo-10-j']);
    assert.ok(findings(F).some((f) => f.kind === 'restart-gave-up' && f.subject === 'demo-10-j'));
    assert.equal(ended(F).length, 0, 'no ended line for a give-up');
  } finally { F.done(); }
});

test('a relaunch already on its way (--resume --if-gone, as the tick runs it) leaves an ended session down', { skip: !hasTmux }, () => {
  const F = fixture('end-if-gone');
  try {
    F.worker('demo-11-k');
    F.agent('demo-11-k', ['working']);
    F.run(['worker', 'demo-11-k', '--end']);
    F.killSession();
    const r = F.run(['worker', 'demo-11-k', '--resume', '--if-gone']);
    assert.ok(!acts(F).some((a) => /^resumed worker demo-11-k /.test(a.what)), 'no resumed act for an ended session');
    assert.match(r.stderr, /--if-gone: demo-11-k was ended; left as it is/);
    assert.equal(r.status, 3, 'IF_GONE_LEFT');
    assert.deepEqual(F.relaunched(), [], 'no agent started');
  } finally { F.done(); }
});

test('--end refuses --remove, --resume and an empty --reason before writing; a reason is cut at its first newline', { skip: !hasTmux }, () => {
  const F = fixture('end-flags');
  try {
    F.worker('demo-12-l');
    for (const [args, words] of [
      [['--end', '--remove'], /--end and --remove don't go together/],
      [['--end', '--resume'], /--end and --resume don't go together/],
      [['--end', '--reason', ''], /--reason needs words/],
      [['--end', '--reason', '\nwhy'], /--reason needs words/],
    ]) {
      const r = F.run(['worker', 'demo-12-l', ...args]);
      assert.match(r.stderr, words, args.join(' '));
      assert.equal(ended(F).length, 0, `${args.join(' ')} writes no line`);
      assert.notEqual(r.status, 0);
    }
    fs.rmSync(path.join(F.root, '.worktrees', 'demo-12-l'), { recursive: true, force: true });
    F.run(['worker', 'demo-12-l', '--end', '--reason', 'first line\nsecond line']);
    assert.deepEqual(ended(F).map((a) => a.what), ['ended worker demo-12-l: first line']);
  } finally { F.done(); }
});

test('worker --remove ends the session only once its worktree is gone: a failed removal writes no line and keeps the window; a retry ends it once', { skip: !hasTmux }, () => {
  const F = fixture('end-remove-fails');
  try {
    F.worker('demo-13-m');
    const wt = realWorktree(F, 'demo-13-m');
    F.agent('demo-13-m', ['working'], wt);
    git(['worktree', 'lock', wt], F.root);
    const r = F.run(['worker', 'demo-13-m', '--remove', '--force']);
    assert.notEqual(r.status, 0, 'a locked worktree is not removed by one --force');
    assert.ok(fs.existsSync(wt), 'its worktree stays');
    assert.equal(ended(F).length, 0, 'a failed removal writes no ended line');
    assert.ok(F.windows().includes('demo-13-m'), 'a failed removal leaves its window');
    git(['worktree', 'unlock', wt], F.root);
    const again = F.run(['worker', 'demo-13-m', '--remove', '--force']);
    assert.equal(again.status, 0, again.stderr);
    assert.deepEqual(ended(F).map((a) => a.what), ['ended worker demo-13-m: its worktree removed'], 'the retry writes one line');
    assert.ok(!F.windows().includes('demo-13-m'), 'and closes its window');
  } finally { F.done(); }
});
