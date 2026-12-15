// kit-1719: the annotations fixture's commit (fixtures/artifact-annotations-e2e/stack.mjs) when another git holds the
// worktree's index.lock. The holder is a real `git status`, held still in its untracked scan by a .gitignore that is a
// fifo, as the dashboard's own status was seen to hold it (kit-1719 research.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import './lib/chrome.mjs'; // stack.mjs starts a Chrome as it loads: this import puts the file in test/run.mjs's chrome group
import { commit } from './fixtures/artifact-annotations-e2e/stack.mjs';

const g = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const stop = (pid) => { try { process.kill(pid); } catch {} };

// A repo with a worktree and a change to commit under its docs. hold(ms): a git status takes the worktree's index.lock
// now; its pid. P.g is the fixture's git: its second refusal starts the ms after which that git is let go on, so on
// however slow a machine the commit meets the lock, and has said who held it, before it goes. orphan: that git is no
// child of this process; deep: it is a child's child, as the dashboard's gits are. All of it synchronous, so a test can
// call it from inside the commit.
function project(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ann-lock-')));
  const pids = [];
  t.after(() => { pids.forEach(stop); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  const old = path.join(base, 'old'), wt = path.join(old, '.worktrees/plan-pricing'), fifo = path.join(wt, 'scratch/.gitignore');
  const lock = path.join(old, '.git/worktrees/plan-pricing/index.lock');
  fs.mkdirSync(path.join(old, 'docs'), { recursive: true });
  g(['init', '-q', '-b', 'main'], old);
  for (const [k, v] of [['user.email', 't@t'], ['user.name', 't']]) g(['config', k, v], old);
  fs.writeFileSync(path.join(old, 'docs/a.md'), 'a\n');
  g(['add', '-A'], old);
  g(['commit', '-qm', 'init'], old);
  g(['worktree', 'add', '-q', '-b', 'plan/pricing', wt, 'main'], old);
  fs.mkdirSync(path.dirname(fifo));
  fs.writeFileSync(path.join(wt, 'scratch/x'), 'x\n');
  execFileSync('mkfifo', [fifo]);
  fs.writeFileSync(path.join(wt, 'docs/b.md'), 'b\n');
  let letGo = null, refused = 0;
  const hold = (ms, { orphan = false, deep = false } = {}) => {
    // deep: the shell stays (`; :`) as the git's parent, in a group of its own that the end of the test stops; its pid, negative
    const pid = deep ? -spawn('sh', ['-c', 'git status --porcelain; :'], { cwd: wt, stdio: 'ignore', detached: true }).pid : orphan
      ? Number(execFileSync('sh', ['-c', 'git status --porcelain >/dev/null 2>&1 & echo $!'], { cwd: wt, encoding: 'utf8' }))
      : spawn('git', ['status', '--porcelain'], { cwd: wt, stdio: 'ignore' }).pid;
    pids.push(pid);
    for (let i = 0; i < 300 && !fs.existsSync(lock); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    assert.ok(fs.existsSync(lock), 'setup: the git status holds index.lock');
    // a writer that opens the fifo and closes it: the blocked git reads an empty .gitignore and finishes
    letGo = () => { pids.push(-spawn('sh', ['-c', `sleep ${ms / 1000}; : > '${fifo}'`], { stdio: 'ignore', detached: true }).pid); };
    return pid;
  };
  const own = (args, cwd) => { try { return g(args, cwd); } catch (e) { if (++refused === 2) letGo?.(); throw e; } };
  return { wt, lock, hold, g: own };
}
const landed = (wt) => {
  assert.equal(g(['log', '-1', '--format=%s'], wt), 'pricing: draft');
  assert.equal(g(['show', '--name-only', '--format=', 'HEAD'], wt), 'docs/b.md');
};

test("another git's index.lock, let go in a while: the commit waits, lands, and prints who held it", { timeout: 60000 }, (t) => {
  const P = project(t);
  const pid = P.hold(1500);
  const log = t.mock.method(console, 'log', () => {});
  const columns = process.env.COLUMNS;
  process.env.COLUMNS = '30'; // a narrow terminal: ps would cut each command to it
  t.after(() => { if (columns === undefined) delete process.env.COLUMNS; else process.env.COLUMNS = columns; });
  commit(P, P.wt, 'pricing: draft');
  const said = log.mock.calls.map((c) => String(c.arguments[0]));
  log.mock.restore();
  landed(P.wt);
  assert.equal(said.length, 1, 'the clash is printed once');
  assert.ok(said[0].includes(P.lock), `it names the lock: ${said[0]}`);
  assert.match(said[0], new RegExp(`\\b${pid} git status --porcelain`), 'and the git that was running');
});

test('a lock taken between the add and the commit: the commit waits for it too', { timeout: 60000 }, (t) => {
  const P = project(t);
  let pid = null;
  const said = [];
  const F = { g: (args, cwd) => { if (args[0] === 'commit') pid ??= P.hold(1500, { deep: true }); return P.g(args, cwd); } };
  commit(F, P.wt, 'pricing: draft', { say: (s) => said.push(s) });
  landed(P.wt);
  assert.equal(said.length, 1, 'the clash is said once');
  assert.match(said[0], /git commit found /);
  assert.match(said[0], /gits then: \d+ git status --porcelain/, "a git that is a child's child is named too");
});

test("another git's index.lock, held past the wait: the commit fails, names it and leaves it", { timeout: 60000 }, (t) => {
  const P = project(t);
  const pid = P.hold(15000); // let go long after the wait: a commit that never gave up would land then, and fail here
  let err = null;
  try { commit(P, P.wt, 'pricing: draft', { waitMs: 1000, say: () => {} }); } catch (e) { err = e; }
  assert.ok(err, 'the commit gives up');
  assert.ok(err.message.includes(P.lock), `it names the lock: ${err.message}`);
  assert.match(err.message, /still held after \d+ s/);
  assert.match(err.message, /the lock is \d+ s old/);
  assert.match(err.message, new RegExp(`\\b${pid} git status --porcelain`));
  assert.ok(fs.existsSync(P.lock), 'the lock is left where it was');
  // with no wait given it is 30 s: a clock that each try moves 5 s on
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const busy = () => { now += 5000; throw new Error("fatal: Unable to create '/gone/index.lock': File exists."); };
  assert.throws(() => commit({ g: busy }, P.wt, 'x', { say: () => {} }), /still held after 30 s \(the lock is gone now\)/);
});

test("a holder this test didn't start: its lock is named, its process isn't", { timeout: 60000 }, (t) => {
  const P = project(t);
  P.hold(1500, { orphan: true });
  const said = [];
  commit(P, P.wt, 'pricing: draft', { say: (s) => said.push(s) });
  landed(P.wt);
  assert.ok(said[0]?.includes(P.lock), `it names the lock: ${said[0]}`);
  assert.match(said[0], /gits then: none \(it had finished, or is not a child of this test\)$/);
});

test('a git that fails for another reason fails at once, in its own words', { timeout: 60000 }, () => {
  for (const words of ["fatal: pathspec 'docs' did not match any files", "fatal: Unable to create '/x/.git/HEAD.lock': File exists."]) {
    let calls = 0;
    const F = { g: () => { calls++; throw new Error(words); } };
    assert.throws(() => commit(F, os.tmpdir(), 'x', { waitMs: 1000, say: () => {} }), { message: words });
    assert.equal(calls, 1, `one try: ${words}`);
  }
});
