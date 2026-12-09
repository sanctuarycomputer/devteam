// Recurring checks (kit-163): a check's process group killed at its timeout, on a takeover and on SIGTERM,
// and its leftovers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { alive, check, groupAlive, iso, RUN, setup, status } from './lib/kit-1202-recurring-checks.mjs';
import { until } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const sleepMs = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
test('A14: a check past timeout_s is killed with its process group and logged error; the next check still runs', async () => {
  // the check's cwd is its checkout, .worktrees/<name>/ under the main checkout: run/ is two up
  const T2 = setup('timeout', { aa: check({ run: 'echo $$ > ../../docs/devteam/run/pg.txt; sleep 300 & sleep 300', timeout_s: 2 }), zz: check({ run: 'echo next' }) });
  const pgFile = path.join(T2.old, RUN, 'pg.txt');
  try {
    const r = await T2.runner().done;
    assert.equal(r.code, 0, `${r.out}${r.err}`);
    assert.deepEqual(T2.runs('aa').map(status), ['error']);
    assert.ok(T2.runs('aa')[0].run.seconds < 30, 'killed at its limit');
    const pgid = Number(cliRead(fs.readFileSync, fs, pgFile, 'utf8'));
    assert.ok(pgid > 0);
    await until(() => !groupAlive(pgid), 'the check group gone');
    assert.deepEqual(T2.runs('zz').map(status), ['pass'], 'the next due check ran');
  } finally { T2.done(); }
});

test('A6: a takeover kills the old runner and its check group only when its pid is a recurring run, and removes its checkout', async () => {
  const T = setup('kill-real', { slow: check({ run: 'sleep 60' }) });
  try {
    const R1 = T.runner();
    await until(() => T.readLock()?.current?.pgid, 'the first runner mid-check');
    const held = T.readLock();
    assert.equal(T.checkouts().length, 1);
    T.putLock({ ...held, budget_s: 1 });
    sleepMs(1500);
    const sig = new Promise((res) => R1.child.on('exit', (code, signal) => res(signal)));
    const r = await T.runner().done;
    assert.equal(r.code, 0, `${r.out}${r.err}`);
    assert.equal(await sig, 'SIGKILL', 'the old runner was killed, not left to end by itself');
    await until(() => !alive(held.pid) && !groupAlive(held.current.pgid), 'the old runner and its check group gone');
    assert.deepEqual(T.checkouts(), [], 'its checkout removed');
    const errs = T.runs('slow').filter((l) => status(l) === 'error');
    assert.equal(errs.length, 1);
    assert.match(errs[0].run.excerpt, /taken over/);
  } finally { T.done(); }
});

test("A7: a takeover kills the recorded group by the old runner's marker even when that runner is gone and the check exec'd, and never an unmarked group", async () => {
  const T = setup('marker', { execd: check({ run: 'exec sleep 60' }) });
  try {
    const R1 = T.runner();
    await until(() => T.readLock()?.current?.pgid, 'the runner mid-check');
    const held = T.readLock();
    R1.child.kill('SIGKILL');
    await R1.done;
    assert.ok(groupAlive(held.current.pgid), 'the check outlives its runner');
    const r = await T.runner().done;
    assert.equal(r.code, 0, `${r.out}${r.err}`);
    await until(() => !groupAlive(held.current.pgid), "the exec'd check killed by its marker");
    // an unmarked group the lock names: left alone
    const lone = T.sleeper({ detached: true });
    T.putLock({ pid: T.deadPid(), start: iso(Date.now() - 60000), budget_s: 600, checks: ['execd'], current: { name: 'execd', slot: iso(Date.now()), pgid: lone } });
    const r2 = await T.runner().done;
    assert.equal(r2.code, 0, `${r2.out}${r2.err}`);
    assert.ok(groupAlive(lone) && alive(lone), 'a group with no marked process is never killed');
  } finally { T.done(); }
});

test('A14b: a check that leaves a background process and exits 0 finishes, and its leftover is killed', async () => {
  const T = setup('leftover', { bg: check({ run: 'echo $$ > ../../docs/devteam/run/pg.txt; sleep 300 & echo started', timeout_s: 60 }) });
  try {
    const t0 = Date.now();
    const r = await T.runner().done;
    assert.equal(r.code, 0, `${r.out}${r.err}`);
    assert.ok(Date.now() - t0 < 20000, 'the runner did not wait on the leftover');
    assert.deepEqual(T.runs('bg').map(status), ['pass']);
    const pgid = Number(cliRead(fs.readFileSync, fs, path.join(T.old, RUN, 'pg.txt'), 'utf8'));
    await until(() => !groupAlive(pgid), 'the leftover killed');
  } finally { T.done(); }
});

test('A14c: a check whose leftover left its group and holds its output open still ends: the runner exits and releases its lock (task-2 T2-1)', async () => {
  // setsid puts the leftover in a session of its own, out of reach of the group kill; it keeps the pipes
  const T = setup('escaped', { esc: check({ run: "setsid sh -c 'echo $$ > ../../docs/devteam/run/esc.txt; exec sleep 60' & sleep 1; echo started", timeout_s: 60 }) });
  const escFile = path.join(T.old, RUN, 'esc.txt');
  try {
    const t0 = Date.now();
    const r = await T.runner().done;
    assert.equal(r.code, 0, `${r.out}${r.err}`);
    assert.ok(Date.now() - t0 < 30000, `the runner did not wait on the escaped leftover (${Date.now() - t0} ms)`);
    assert.deepEqual(T.runs('esc').map(status), ['pass']);
    assert.equal(T.readLock(), null, 'the lock is released');
    assert.deepEqual(T.checkouts(), [], 'the checkout is removed');
  } finally {
    try { const pid = Number(cliRead(fs.readFileSync, fs, escFile, 'utf8')); if (pid > 0) process.kill(pid, 'SIGKILL'); } catch {}
    T.done();
  }
});

test('A6b: a runner sent SIGTERM mid-check kills its check group, removes its checkout and releases its lock', async () => {
  const T = setup('term', { slow: check({ run: 'sleep 60' }) });
  try {
    const R1 = T.runner();
    await until(() => T.readLock()?.current?.pgid, 'the runner mid-check');
    const held = T.readLock();
    R1.child.kill('SIGTERM');
    const r = await R1.done;
    assert.equal(r.code, 143, `${r.out}${r.err}`);
    await until(() => !groupAlive(held.current.pgid), 'its check group gone');
    assert.deepEqual(T.checkouts(), []);
    assert.equal(T.readLock(), null);
  } finally { T.done(); }
});
