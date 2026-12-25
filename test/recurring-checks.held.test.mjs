// Recurring checks (kit-163): wait starts no runner for a check not due, or one a live runner holds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { check, iso, setup, startWait } from './lib/kit-1202-recurring-checks.mjs';
import { until } from './lib/kit.mjs';

test('A3: wait starts no runner when the check ran 30 minutes ago, or while a live runner holds the lock', async () => {
  const T = setup('wait-none', { ci: check({ every: '1h' }), dd: check({ every: '1d' }) });
  let W = { async stop() {} };
  try {
    // dd is due (never run since it landed), but a live runner holds the lock
    T.addRun('ci', { slot: iso(Date.now() - 31 * 60000), at: iso(Date.now() - 30 * 60000) });
    const holder = T.sleeper();
    T.putLock({ pid: holder, start: iso(Date.now()), budget_s: 600, checks: ['dd'], current: null });
    W = startWait(T);
    await until(() => W.lines().length >= 6 || W.child.exitCode !== null, 'six snapshots');
    assert.equal(W.starts().length, 0, 'no runner while the lock is live');
    await W.stop();
    // without the lock, and dd stopped from main by running it: only ci 30 min ago, so nothing is due
    fs.rmSync(T.lockFile);
    T.addRun('dd', { slot: T.dueOf('dd').slot, at: iso(Date.now() - 1000) });
    assert.equal(T.due().checks.some((c) => c.due), false);
    W = startWait(T);
    await until(() => W.lines().length >= 6 || W.child.exitCode !== null, 'six snapshots');
    assert.equal(W.starts().length, 0, 'no runner when nothing is due');
  } finally { await W.stop(); T.done(); }
});
