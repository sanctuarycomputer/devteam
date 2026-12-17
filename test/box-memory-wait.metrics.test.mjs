// kit-601: a supervisor's wait starts its metrics child at most every WAIT_METRICS_MS (3 minutes), on
// its first snapshot, and on the snapshot after one that failed. A test sets the beat with
// DEVTEAM_TEST_WAIT_METRICS_MS; a beat is measured from the start of the snapshot that ran the last
// metrics child (the trace's `at`). Messages still end the wait on the next cycle, through the
// messages child.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { until } from './lib/kit.mjs';
import { QUIET, TICKET, fixture, phaseLine, startWait, untilLine } from './lib/wait-trace.mjs';
import { afterChange, count, returned } from './lib/kit-1205-box-memory-wait.mjs';

const BEAT = 4000;
const METRICS = QUIET[0];
const ran = (l) => count(l, METRICS) > 0;

// The gaps of a trace cut at its last metrics run: the lines between two that ran it, each line read
// against the beat (one that starts BEAT or more after the last run's line is where a run is due)
function gapsOf(L) {
  const gaps = [[]];
  let last = L[0]?.at;
  for (const l of L.slice(1)) {
    if (l.at - last >= BEAT) { last = l.at; gaps.push([]); } else gaps.at(-1).push(l);
  }
  return gaps;
}
// Each line after the first against the beat: one that starts BEAT or more after the last line that ran
// metrics runs it, and one that starts sooner doesn't
function beats(L) {
  assert.ok(ran(L[0]), `the first snapshot runs metrics: ${JSON.stringify(L[0])}`);
  let last = L[0].at;
  for (const l of L.slice(1)) {
    if (l.at - last >= BEAT) {
      assert.ok(ran(l), `cycle ${l.cycle} starts ${l.at - last} ms after the last metrics run, and runs none: ${JSON.stringify(l)}`);
      last = l.at;
    } else assert.ok(!ran(l), `cycle ${l.cycle} starts ${l.at - last} ms after the last metrics run, and runs one`);
  }
  return gapsOf(L);
}
// the trace up to its last line that ran metrics
const toLastRun = (L) => { const r = L.filter(ran).at(-1); return r ? L.filter((l) => l.cycle <= r.cycle) : []; };
// how many runs M1 waits for at most: a loaded runner whose cycles outlast the beat leaves its gaps empty
const MAX_RUNS = 8;

test('M1: with a 4 s beat and 200 ms cycles, metrics runs on the first snapshot, then on the first cycle 4 s on, whether or not the log changed', async (t) => {
  const X = fixture('mw-beat');
  t.after(() => X.F.done());
  const w = startWait(X, { DEVTEAM_TEST_WAIT_METRICS_MS: String(BEAT) });
  try {
    // gap 1 follows the first snapshot, which also runs the startup messages child (seconds on a loaded
    // runner); a worker's phase line is written once the second run is traced, so the log key changes
    // before the third. The wait runs on until a gap after a run holds two cycles with no run (four
    // runs at least, MAX_RUNS at most): on a runner whose cycles outlast the beat, the gaps are empty.
    const L0 = await untilLine(w, (l) => l.cycle === 0, 'the first snapshot');
    const M1 = await untilLine(w, (l) => l.cycle > 0 && ran(l), 'the second metrics run');
    phaseLine(X.F, 'build', 'build');
    const roomy = (L) => gapsOf(toLastRun(L)).slice(1).some((g) => g.length >= 2);
    await until(() => { const L = w.lines(); const n = L.filter(ran).length; return (n >= 4 && roomy(L)) || n >= MAX_RUNS || w.child.exitCode !== null; }, 'a gap after a metrics run with two cycles and no run');
    const L = toLastRun(w.lines());
    // each line: its cycle, its start in ms after the first's, and the children it started
    const seen = JSON.stringify(w.lines().map((l) => [l.cycle, l.at - L0.at, l.children.map((c) => c[0]).join('+')]));
    t.diagnostic(seen);
    const gaps = beats(L);
    assert.ok(gaps.length >= 4, `four metrics runs or more: ${seen}`);
    const R = L.filter(ran);
    assert.notEqual(R[2].key, M1.key, `the log changed between the second run and the third, which still came on the first cycle past the beat: ${seen}`);
    assert.ok(gaps.slice(1).some((g) => g.length >= 2), `no gap after a metrics run holds two cycles with no run, in ${R.length} runs (each gap's cycles: ${JSON.stringify(gaps.map((g) => g.length))}): ${seen}`);
  } finally { w.kill(); }
});

test('M2: a metrics run that fails is followed by one on the next cycle, the beat then counted from that one', async (t) => {
  const X = fixture('mw-beat-fail');
  t.after(() => X.F.done());
  // the failure's kind was reported this tick, so the failed run wakes no one and the wait carries on
  fs.mkdirSync(path.join(X.F.old, 'docs/devteam/run'), { recursive: true });
  fs.writeFileSync(path.join(X.F.old, 'docs/devteam/run/wait-metrics-failed'), `${JSON.stringify({ kind: 'exit 1', at: Date.now() })}\n`);
  // the second metrics child (1: the first after the startup one) fails
  const w = startWait(X, { DEVTEAM_TEST_WAIT_METRICS_MS: String(BEAT), DEVTEAM_TEST_WAIT_FAIL_METRICS: '1' });
  try {
    const L0 = await untilLine(w, (l) => l.cycle === 0, 'the first snapshot');
    const failed = await untilLine(w, (l) => l.cycle > 0 && ran(l), 'the run that fails');
    assert.ok(failed.at - L0.at >= BEAT, `the second run comes a beat on (${failed.at - L0.at} ms)`);
    await untilLine(w, (l) => l.cycle === failed.cycle + 2, 'two cycles after it');
    const L = w.lines();
    const next = L.find((l) => l.cycle === failed.cycle + 1);
    assert.equal(w.child.exitCode, null, `the quiet failure woke no one: ${w.out()}`);
    assert.ok(ran(next), `the cycle after the failed run runs metrics: ${JSON.stringify(next)}`);
    const after = L.find((l) => l.cycle === failed.cycle + 2);
    assert.ok(after.at - next.at < BEAT && !ran(after), `the run after it worked, so the next cycle waits out the beat: ${JSON.stringify(after)}`);
  } finally { w.kill(); }
});

test('M3: a worker\'s message written between metrics runs ends the wait on the next cycle', async (t) => {
  const X = fixture('mw-beat-msg');
  t.after(() => X.F.done());
  // a beat longer than the test: only the first snapshot runs metrics
  const w = startWait(X, { DEVTEAM_TEST_WAIT_METRICS_MS: '600000' });
  try {
    await untilLine(w, (l) => l.cycle >= 2, 'three snapshots');
    const id = X.F.run(X.F.old, ['send', 'supervisor', 'a message between metrics runs', '--kind', 'blocked'], { DEVTEAM_TICKET: TICKET, DEVTEAM_ROLE: 'worker' }).out;
    const N = await afterChange(w, Date.now());
    const { out } = await returned(w, N);
    assert.match(out, new RegExp(`^something needs you:\\n  message ${id} \\[blocked\\] from ${TICKET}: a message between metrics runs\\n`));
    const L = w.lines();
    assert.ok(L.at(-1).cycle <= N, `it ended on cycle ${L.at(-1).cycle}, after the first snapshot after the message (${N})`);
    assert.deepEqual(L.slice(1).filter(ran).map((l) => l.cycle), [], 'no metrics run after the first snapshot');
  } finally { w.kill(); }
});
