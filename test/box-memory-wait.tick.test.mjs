import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { until, write } from './lib/kit.mjs';
import { fixture, startWait } from './lib/wait-trace.mjs';
import { returned } from './lib/kit-1205-box-memory-wait.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('the same metrics failure wakes once: the next wait waits out the tick and says "still failing", whatever its text; a tick on, it wakes again', async (t) => {
  const X = fixture('mw-metrics-repeat');
  t.after(() => X.F.done());
  const first = await returned(startWait(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '0' }), 0);
  assert.match(first.out, /^metrics failed \(exit 1: /);
  const t0 = Date.now();
  // a tick of 0.2 minutes (12 s), not 1: the wait still has to wait it out, and the test stays under CI's 30 s (kit-1205)
  const w = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '0+' }, 0.2);
  try {
    await until(() => w.child.exitCode !== null, 'the second wait to return');
    const { out } = await w.done;
    assert.ok(Date.now() - t0 >= 10000, `the second wait returned after ${Date.now() - t0} ms, not at the tick`);
    assert.ok(w.lines().length >= 3, 'it kept cycling meanwhile');
    assert.match(out, /^metrics still failing \(exit 1: .*\): the tick is due; look at why/);
    assert.doesNotMatch(out, /nothing new/);
  } finally { w.kill(); }
  // the test's metrics error names its pid, so the text differed on every run: the kind is what matched
  const record = path.join(X.F.old, 'docs/devteam/run/wait-metrics-failed');
  assert.equal(JSON.parse(cliRead(fs.readFileSync, fs, record, 'utf8')).kind, 'exit 1');
  write(record, `${JSON.stringify({ kind: 'exit 1', at: Date.now() - 11 * 60000 })}\n`); // reported over a tick (10 min) ago
  const third = await returned(startWait(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '0' }), 0);
  assert.match(third.out, /^metrics failed \(exit 1: /, 'reported over a tick ago, so it wakes again');
});

test('a "metrics failed" report still lists the owner lines that arrived since the last wait', async (t) => {
  const X = fixture('mw-metrics-late');
  t.after(() => X.F.done());
  write(path.join(X.F.old, 'docs/devteam/run/wait-since'), `${Date.now() - 60000}\n`);
  const id = X.F.hand('owner', { type: 'observation', subject: 'web', kind: 'note', detail: 'a late owner line', severity: 1, valence: 0 }, 1000);
  const { out } = await returned(startWait(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '0' }), 0);
  assert.match(out, /^metrics failed \(exit 1: /);
  assert.match(out, new RegExp(`^  1 new line\\(s\\) from the owner: ${id} `, 'm'));
});
