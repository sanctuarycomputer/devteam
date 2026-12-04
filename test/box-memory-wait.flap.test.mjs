import { test } from 'node:test';
import assert from 'node:assert/strict';
import { until } from './lib/kit.mjs';
import { fixture, startWait } from './lib/wait-trace.mjs';
import { returned } from './lib/kit-1205-box-memory-wait.mjs';

test('a metrics run that flips between failing and working wakes once a tick, and the tick says so', async (t) => {
  const X = fixture('mw-metrics-flap');
  t.after(() => X.F.done());
  const first = await returned(startWait(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '1' }), 1);
  assert.match(first.out, /^metrics failed \(exit 1: /);
  const t0 = Date.now();
  // a tick of 0.2 minutes (12 s), not 1: the wait still has to wait it out, and the test stays under CI's 30 s (kit-1205)
  const w = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '1' }, 0.2);
  try {
    await until(() => w.child.exitCode !== null, 'the second wait to return');
    const { out } = await w.done;
    assert.ok(Date.now() - t0 >= 10000, `the second wait returned after ${Date.now() - t0} ms, not at the tick`);
    assert.match(out, /^metrics failed 1 time\(s\) in this wait, last \(exit 1: .*\), and its last run worked: the tick is due/);
  } finally { w.kill(); }
});

test('a different kind of metrics failure in the same tick wakes again', async (t) => {
  const X = fixture('mw-metrics-kind');
  t.after(() => X.F.done());
  const first = await returned(startWait(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '0' }), 0);
  assert.match(first.out, /^metrics failed \(exit 1: /);
  const second = await returned(startWait(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '0:hang', DEVTEAM_TEST_WAIT_CHILD_TIMEOUT_MS: '3000' }), 0);
  assert.match(second.out, /^metrics failed \(timed out after 3s\)/);
});
