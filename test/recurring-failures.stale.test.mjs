// Recurring failures (kit-168): lines by others than the supervisor's detector, recurring-stale and
// recurring-invalid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { check, group, HOUR, iso, RUN, setup } from './lib/kit-1202-recurring-failures.mjs';
import { write } from './lib/kit.mjs';

// ===== A4: whose lines count =====

const A4 = group(() => {
  const F = setup('a4', { cx: check({ every: '1d' }) });
  F.addRun('cx', { slot: F.dueOf('cx').slot, at: Date.now() - 60000, status: 'fail' });
  // the failure pass marks the stretch (on main nothing does), so a recovery could follow it
  F.dt(['recurring', 'run', '--due']);
  const n = F.dueOf('cx');
  F.addRun('cx', { slot: n.slot, at: Date.now() - 30000, status: 'pass', by: 'ops-09-x' });
  F.addRun('cx', { slot: n.slot, at: Date.now() - 20000, status: 'pass', detector: null });
  F.hand('ops-09-x', { type: 'observation', source: 'recurring', kind: 'recurring-recovered', subject: 'recurring:cx', detector: 'recurring', detail: 'cx: passing', severity: 0, valence: 1 }, Date.now() - 10000);
  return F;
});

// ===== A6: recurring-stale and recurring-invalid =====

const A6 = group(() => {
  const F = setup('a6', { ca: check({ every: '1h' }), cb: check({ every: '1h' }) });
  write(path.join(F.old, RUN, 'sensors', '.wait-alive'), `${iso(Date.now())}\n`);
  F.addRun('ca', { slot: F.dueOf('ca').slot, at: Date.now() - 4 * HOUR, status: 'pass' });
  F.addRun('cb', { slot: F.dueOf('cb').slot, at: Date.now() - 2 * HOUR, status: 'pass' });
  return F;
});

const A6B = group(() => {
  const F = setup('a6b', { bad: check({ every: '1h', run: 'exit 1' }), oops: { kind: 'check', title: 'Oops', every: '1h' } });
  F.addRun('bad', { slot: iso(Date.now() - HOUR), at: Date.now() - HOUR, status: 'fail' });
  return F;
});
test("A4m: a pass line by a ticket session, or by the supervisor without detector, doesn't clear recurring-failing", () => {
  assert.equal(A4().finding('recurring-failing', 'recurring:cx').length, 1, 'still failing in metrics');
});

test('A4n: nor does the failure pass log a recurring-recovered for them', () => {
  const F = A4();
  F.ok(['recurring', 'run', '--due']);
  assert.equal(F.obs('recurring-recovered', 'cx').filter((l) => l.by === 'supervisor').length, 0, 'no recovered line from the failure pass');
});

test('A4d: nor does the dashboard read them: still failing, one in a row', () => {
  const e = A4().data().upkeep?.recurring?.entries?.find((x) => x.name === 'cx');
  assert.deepEqual([e?.state, e?.fails_in_a_row], ['failing', 1]);
});

test('A6a: recurring-stale (medium) for a check not run in three intervals while wait runs', () => {
  assert.deepEqual(A6().finding('recurring-stale', 'recurring:ca').map((f) => f.severity), ['medium'], 'stale after three intervals');
});

test('A6s: none for a check run two intervals ago', () => {
  assert.equal(A6().finding('recurring-stale', 'recurring:cb').length, 0, 'not yet at two');
});

test('A6w: none while wait is not running (its heartbeat 30 min old)', () => {
  const F = A6();
  const alive = path.join(F.old, RUN, 'sensors', '.wait-alive');
  const old = (Date.now() - 30 * 60000) / 1000;
  fs.utimesSync(alive, old, old);
  assert.equal(F.finding('recurring-stale').length, 0, 'not while wait is not running');
});

test('A6i: a registry on main that breaks the shape raises recurring-invalid (high)', () => {
  assert.deepEqual(A6B().finding('recurring-invalid').map((f) => f.severity), ['high'], 'a broken registry raises recurring-invalid');
});

test('A6n: and nothing runs, and no failure is logged', () => {
  const F = A6B();
  F.dt(['recurring', 'run', '--due']);
  assert.deepEqual([F.obs('recurring-run').length, F.obs('recurring-failed').length], [1, 0], 'nothing runs, and nothing is marked');
});
