// Recurring checks (kit-163): wait starts the runner for a due check, and for one committed while it runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { check, iso, JOBS, RUN, setup, startWait } from './lib/kit-1202-recurring-checks.mjs';
import { until, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('A2: with a 1h check last run 61 minutes ago, wait starts one detached recurring run --due and keeps cycling', async () => {
  // the check runs until the test releases it, once wait has cycled three times while it ran: a fixed 15 s holds
  // too few of wait's snapshots on a loaded runner (kit-1594). Its checkout is <main>/.worktrees/<x>; bounded at 110 s
  const T = setup('wait', { ci: check({ every: '1h', run: 'i=0; while [ ! -e ../../.git/a2-release ] && [ $i -lt 1100 ]; do sleep 0.1; i=$((i+1)); done; echo done' }) });
  const W = { async stop() {} };
  try {
    T.addRun('ci', { slot: iso(Date.now() - 2 * 3600000), at: iso(Date.now() - 61 * 60000) });
    // what earlier runners said, past 64 KB: kept to its last 64 KB when a runner is started (final-1b F3)
    const said = path.join(T.old, RUN, 'recurring', 'runner.log');
    write(said, `${'an earlier line\n'.repeat(8000)}the last earlier line\n`);
    Object.assign(W, startWait(T));
    // three snapshots after the one that traced the start, each over a second old, so all fall before the run line by 1 s
    const cycled = () => { const s = W.starts()[0]; return s ? W.lines().filter((l) => l.at > s.at && l.at < Date.now() - 1000).length : 0; };
    await until(() => cycled() >= 3 || W.child.exitCode !== null, 'three snapshots while the check runs');
    write(path.join(T.old, '.git', 'a2-release'), '');
    await until(() => T.runs('ci').length === 2 || W.child.exitCode !== null, 'the run line');
    const kept = cliRead(fs.readFileSync, fs, said, 'utf8');
    assert.ok(kept.length <= 65536 && kept.includes('the last earlier line\n') && kept.startsWith('an earlier line\n'), `runner.log kept to its last 64 KB (${kept.length})`);
    assert.equal(W.child.exitCode, null, `wait kept running: ${W.out()}`);
    const starts = W.starts();
    assert.equal(starts.length, 1, JSON.stringify(W.lines().map((l) => l.children)));
    const ran = Date.parse(T.runs('ci')[1].at);
    const during = W.lines().filter((l) => l.at > starts[0].at && l.at < ran - 1000);
    assert.ok(during.length >= 3, `wait cycled while the check ran (${during.length} snapshots)`);
    // the runner logs, then writes its tail and releases the lock: let it finish before the fixture goes
    await until(() => T.readLock() === null, 'the runner finished');
  } finally { await W.stop(); T.done(); }
});

test('A2b: a check committed to main while wait runs is started', async () => {
  const T = setup('wait-new', {});
  const W = { async stop() {} };
  try {
    Object.assign(W, startWait(T));
    await until(() => W.lines().length >= 3 || W.child.exitCode !== null, 'three snapshots');
    write(path.join(T.old, JOBS), `${JSON.stringify({ late: check({ run: 'echo late' }) }, null, 2)}\n`);
    T.g(['commit', '-qam', 'main: a job']);
    T.g(['push', '-q', 'origin', 'main']);
    T.g(['fetch', '-q', 'origin']);
    await until(() => T.runs('late').length === 1 || W.child.exitCode !== null, 'the new job run');
    // wait traces the start with its next snapshot, after a cycle's messages and metrics children: on a loaded
    // runner the run's own line can come first, so the starts are counted once the trace has it (kit-1594)
    await until(() => W.starts().length >= 1 || W.child.exitCode !== null, 'the start in the trace');
    assert.equal(W.starts().length, 1, JSON.stringify(W.lines().map((l) => l.children)));
    await until(() => T.readLock() === null, 'the runner finished');
  } finally { await W.stop(); T.done(); }
});
