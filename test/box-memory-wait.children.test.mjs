import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MESSAGES, fixture, startWait, untilLine } from './lib/wait-trace.mjs';
import { count, git, isQuiet, keyChange, returned } from './lib/kit-1205-box-memory-wait.mjs';

test('main moving changes the key with nothing in the checkout changed', async (t) => {
  const X = fixture('mw-main');
  t.after(() => X.F.done());
  assert.equal(git(X, ['status', '--porcelain']), '', 'a clean checkout');
  const w = startWait(X);
  let moved = null;
  try {
    const hit = await keyChange(X, w, () => {
      moved = git(X, ['commit-tree', 'origin/main^{tree}', '-p', 'origin/main', '-m', 'main moves']);
      git(X, ['update-ref', 'refs/remotes/origin/main', moved]);
    });
    const [m0, ...rest0] = w.lines()[0].key.split('\n');
    const [m1, ...rest1] = hit.key.split('\n');
    assert.notEqual(m1, m0);
    assert.equal(m1, `main ${moved}`, "the key names main's new sha");
    assert.deepEqual(rest1, rest0, 'no log file changed');
    assert.equal(count(hit, MESSAGES), 1, 'read again at the new sha, by the messages child');
    assert.equal(hit.log_reads, 0, 'no fold in the wait (kit-600)');
  } finally { w.kill(); }
  assert.equal(git(X, ['status', '--porcelain']), '', 'still clean');
});

test('a failed messages child is retried on the next cycle, not kept under the key', async (t) => {
  const X = fixture('mw-fail');
  t.after(() => X.F.done());
  // three fail in a row: each cycle starts one, never a second for its signals (kit-600)
  const w = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_MESSAGES: '3' });
  try {
    await untilLine(w, (l) => l.cycle >= 4, 'five snapshots');
    const L = w.lines();
    for (const l of L.slice(0, 3)) {
      assert.equal(count(l, MESSAGES), 1, `cycle ${l.cycle} starts messages`);
      assert.equal(l.log_reads, 0, `cycle ${l.cycle} folds nothing in the wait (kit-600)`);
    }
    assert.equal(count(L[3], MESSAGES), 1, 'cycle 3 starts the one that works');
    assert.ok(isQuiet(L[4]), `cycle 4 is quiet once messages answered: ${JSON.stringify(L[4])}`);
  } finally { w.kill(); }
});

// wait fails closed: a metrics child that crashes or hangs wakes the supervisor with why, at
// startup or mid-wait, and never reads as "no high findings"
test('a metrics child that fails at startup wakes the wait at once with "metrics failed"', async (t) => {
  const X = fixture('mw-metrics-start');
  t.after(() => X.F.done());
  const w = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '0' });
  try {
    const { code, out } = await returned(w, 0);
    assert.equal(code, 0);
    assert.match(out, /^metrics failed \(exit 1: .*metrics failed \(test, pid \d+\)\): the tick is due; look at why \(devteam\.mjs metrics --json\)/);
    assert.doesNotMatch(out, /nothing new/);
    assert.equal(w.lines().length, 1, 'returned after the startup snapshot');
  } finally { w.kill(); }
});

test('a metrics child that fails mid-wait wakes the wait on that cycle', async (t) => {
  const X = fixture('mw-metrics-mid');
  t.after(() => X.F.done());
  const w = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '2' });
  try {
    const { out } = await returned(w, 2);
    assert.match(out, /^metrics failed \(exit 1: /);
    assert.equal(w.lines().at(-1).cycle, 2, 'woke on the cycle whose metrics failed');
  } finally { w.kill(); }
});

test('a metrics child that hangs is killed at the child timeout and wakes the wait', async (t) => {
  const X = fixture('mw-metrics-hang');
  t.after(() => X.F.done());
  const w = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '1:hang', DEVTEAM_TEST_WAIT_CHILD_TIMEOUT_MS: '3000' });
  try {
    const { out } = await returned(w, 1);
    assert.match(out, /^metrics failed \(timed out after 3s\): the tick is due/);
  } finally { w.kill(); }
});
