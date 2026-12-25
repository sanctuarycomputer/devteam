// Recurring failures (kit-168): a missed recovery caught up, and a check's stretch across its entry changing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, group, HOUR, setup } from './lib/kit-1202-recurring-failures.mjs';

// spec-1 F7: a pass whose failure pass was missed, then a new failure: one pass catches up both, in order
const A2G = group(() => {
  const F = setup('a2g', { cg: check({ every: '1d' }) });
  const f1 = F.addRun('cg', { slot: F.dueOf('cg').slot, at: Date.now() - 3 * HOUR, status: 'fail' });
  F.ok(['recurring', 'run', '--due']);
  const p2 = F.addRun('cg', { slot: F.dueOf('cg').slot, at: Date.now() - 2 * HOUR, status: 'pass' });
  const f3 = F.addRun('cg', { slot: F.dueOf('cg').slot, at: Date.now() - HOUR, status: 'fail' });
  F.ok(['recurring', 'run', '--due']);
  return Object.assign(F, { f1, p2, f3 });
});

// spec-2 F1: a job on main with no answered landing keeps its failing stretch when another job's entry changes
const A2I = group(() => {
  const F = setup('a2i', { ci: check({ every: '1d', run: 'exit 1' }), cj: check({ every: '1d' }) });
  F.addRun('ci', { slot: F.dueOf('ci').slot, at: Date.now() - 2 * HOUR, status: 'fail' });
  F.ok(['recurring', 'run', '--due']);
  F.onMain((j) => { j.cj.title = 'CJ renamed'; }, Date.now() - HOUR);
  F.ok(['recurring', 'run', '--due']);
  return F;
});
test('A2g: a missed recovery is caught up, and the new stretch still gets its recurring-failed (marks matched by refs)', () => {
  const F = A2G();
  const failed = F.obs('recurring-failed', 'cg');
  const rec = F.obs('recurring-recovered', 'cg');
  assert.deepEqual(failed.map((l) => l.refs[0]), [F.f1, F.f3], 'one failed per stretch, each naming its first run');
  assert.deepEqual(rec.map((l) => l.refs), [[failed[0].id, F.p2]], 'one recovered, naming the pass');
  assert.ok(rec[0].at <= failed[1].at, 'the recovered line before the new failed one');
});

test("A2i: a hand-registered failing check keeps its stretch when another job's entry changes, and is not marked again", () => {
  const F = A2I();
  const e = F.data().upkeep?.recurring?.entries?.find((x) => x.name === 'ci');
  assert.deepEqual([e?.state, e?.fails_in_a_row, F.finding('recurring-failing', 'recurring:ci').length, F.obs('recurring-failed', 'ci').length], ['failing', 2, 1, 1]);
});
