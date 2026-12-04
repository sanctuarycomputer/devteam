// Recurring failures (kit-166): a failing stretch, its recurring-failed and recurring-recovered lines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, group, setup } from './lib/kit-1202-recurring-failures.mjs';

// ===== A2: recurring-failed once per stretch, recurring-recovered on the first pass after =====

const A2 = group(() => {
  const F = setup('a2', { cx: check({ every: '1h', run: 'exit 1', fail_after: 3, severity: 3 }), cy: check({ every: '1h', run: 'exit 1' }) });
  // two failing results by hand, as the supervisor's runner would have logged them, then a real run of `exit 1`
  for (let i = 0; i < 2; i++) { const d = F.dueOf('cx'); F.addRun('cx', { slot: d.slot, at: Date.parse(d.slot) + 1000, status: 'fail' }); }
  F.ok(['recurring', 'run', '--due']);
  return F;
});

// final-1b F1: once the pass ends the stretch, the check is passing with none in a row, and the finding is gone
// its own copy of A2's fixture: A2d adds a pass to the shared one
const A2R = group(() => {
  const F = setup('a2r', { cx: check({ every: '1h', run: 'exit 1', fail_after: 3, severity: 3 }) });
  for (let i = 0; i < 2; i++) { const d = F.dueOf('cx'); F.addRun('cx', { slot: d.slot, at: Date.parse(d.slot) + 1000, status: 'fail' }); }
  F.ok(['recurring', 'run', '--due']);
  return F;
});

// final-1b F1: only the trailing run of fails and errors is in a row
const A2S = group(() => {
  const F = setup('a2s', { cw: check({ every: '1h' }) });
  for (const status of ['fail', 'pass', 'fail']) { const d = F.dueOf('cw'); F.addRun('cw', { slot: d.slot, at: Date.parse(d.slot) + 1000, status }); }
  return F;
});
test('A2a: with fail_after 3, the third consecutive failure logs one recurring-failed (source_key, severity from the entry, refs the runs)', () => {
  const F = A2();
  assert.equal(F.obs('recurring-run', 'cx').length, 3, 'three runs');
  const failed = F.obs('recurring-failed', 'cx');
  assert.equal(failed.length, 1, 'the third consecutive failure logs one recurring-failed');
  const [f] = failed;
  assert.deepEqual([f.by, f.detector, f.source, f.source_key, f.severity, f.valence], ['supervisor', 'recurring', 'recurring', 'recurring:cx', 3, -1]);
  assert.deepEqual(f.refs, F.obs('recurring-run', 'cx').map((l) => l.id), 'refs the three runs');
});

test('A2b: fail_after defaults to 1: one failing run logs recurring-failed', () => {
  assert.equal(A2().obs('recurring-failed', 'cy').length, 1, 'fail_after defaults to 1');
});

test('A2c: the fourth consecutive failure logs no second recurring-failed', () => {
  const F = A2();
  F.addRun('cx', { slot: F.dueOf('cx').slot, at: Date.now(), status: 'fail' });
  F.ok(['recurring', 'run', '--due']);
  assert.equal(F.obs('recurring-failed', 'cx').length, 1, 'the fourth logs none');
});

test('A2d: the next pass logs one recurring-recovered', () => {
  const F = A2();
  F.addRun('cx', { slot: F.dueOf('cx').slot, at: Date.now() + 10, status: 'pass' });
  F.ok(['recurring', 'run', '--due']);
  const rec = F.obs('recurring-recovered', 'cx');
  assert.equal(rec.length, 1, 'the next pass logs one recurring-recovered');
  assert.deepEqual([rec[0].by, rec[0].detector, rec[0].valence], ['supervisor', 'recurring', 1]);
});

test('A2r: after the pass that ends an alerting stretch, recurring-failing is gone and the entry is passing with 0 in a row', () => {
  const F = A2R();
  assert.equal(F.finding('recurring-failing', 'recurring:cx').length, 1, 'raised while failing');
  F.addRun('cx', { slot: F.dueOf('cx').slot, at: Date.now() + 10, status: 'pass' });
  F.ok(['recurring', 'run', '--due']);
  assert.equal(F.finding('recurring-failing', 'recurring:cx').length, 0, 'gone after the pass');
  const e = F.data().upkeep.recurring.entries.find((x) => x.name === 'cx');
  assert.deepEqual([e.state, e.fails_in_a_row], ['passing', 0]);
});

test('A2s: fail, pass, fail is 1 in a row: the fail before the pass is not counted', () => {
  const e = A2S().data().upkeep.recurring.entries.find((x) => x.name === 'cw');
  assert.deepEqual([e.state, e.fails_in_a_row, e.last.status], ['failing', 1, 'fail']);
});

test('A2e: another failure pass after the recovery logs no second recurring-recovered', () => {
  const F = A2();
  F.ok(['recurring', 'run', '--due']);
  assert.equal(F.obs('recurring-recovered', 'cx').length, 1, 'still one recovered');
});

test('A2f: a failing check whose fail_after is raised past its stretch is no longer failing, and gets no recovered line', () => {
  const F = A2();
  F.onMain((j) => { j.cy.fail_after = 5; });
  F.ok(['recurring', 'run', '--due']);
  assert.deepEqual([F.finding('recurring-failing', 'recurring:cy').length, F.obs('recurring-recovered', 'cy').length], [0, 0], 'not failing, nothing logged');
});
