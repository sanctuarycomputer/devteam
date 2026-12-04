// Recurring failures (kit-166): a job stopped while failing and added again; and how orient groups the lines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, DAY, group, HOUR, iso, setup } from './lib/kit-1202-recurring-failures.mjs';

const mondayOf = (ms) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - ((d.getUTCDay() + 6) % 7) * DAY; };

const isoWeek = (ms) => { const m = mondayOf(ms); const y = new Date(m + 3 * DAY).getUTCFullYear(); return `${y}-W${String(1 + Math.round((m - mondayOf(Date.UTC(y, 0, 4))) / (7 * DAY))).padStart(2, '0')}`; };

// spec-1 F8, spec-2 F1: a job stopped while failing and re-added, each through an answered landing, starts with no stretch
const A2H = group(() => {
  const CH = check({ every: '1d' });
  const F = setup('a2h', { other: check({ every: '1d' }) });
  F.registerYes('ch', CH, Date.now() - 3 * DAY + 60000);
  F.onMain((j) => { j.ch = CH; }, Date.now() - 3 * DAY + 60000);
  F.addRun('ch', { slot: F.dueOf('ch').slot, at: Date.now() - 3 * HOUR, status: 'fail' });
  F.ok(['recurring', 'run', '--due']);
  F.registerYes('ch', null, Date.now() - 2 * HOUR);
  F.onMain((j) => { delete j.ch; }, Date.now() - 2 * HOUR);
  F.registerYes('ch', CH, Date.now() - HOUR);
  F.onMain((j) => { j.ch = CH; }, Date.now() - HOUR);
  return F;
});

// ===== A3: what Orient groups =====

const A3 = group(() => {
  const F = setup('a3', { cz: check() });
  const last = mondayOf(Date.now()) - 7 * DAY;
  // run lines with no source_key, so all share one key (recurring-run:recurring:cz), three days apart
  const run = (day) => F.addRun('cz', { slot: iso(last + day * DAY), at: last + day * DAY + 12 * HOUR, status: 'fail', key: false });
  const runs = [run(0), run(1), run(2)];
  for (let d = 0; d < 3; d++) F.hand('supervisor', { type: 'observation', source: 'recurring', kind: 'recurring-recovered', subject: 'recurring:cz', detector: 'recurring', detail: 'cz: passing again', severity: 0, valence: 1 }, last + d * DAY + 13 * HOUR);
  for (let d = 0; d < 3; d++) F.hand('supervisor', { type: 'observation', source: 'recurring', kind: 'recurring-failed', subject: 'recurring:cw', detector: 'recurring', source_key: 'recurring:cw', detail: 'cw: failing', severity: 2, valence: -1 }, last + d * DAY + 14 * HOUR);
  // a lesson given on Thursday whose evidence is a run line, and two more run lines after it
  const k = F.hand('owner', { type: 'knowledge', kind: 'lesson', statement: 'Watch cz', scope: 'project', status: 'accepted', evidence: [runs[0]] }, last + 3 * DAY);
  F.hand('supervisor', { type: 'act', class: 'worker-slots', what: 'made worker ops-01-a in .worktrees/ops-01-a', refs: ['ops-01-a'], knowledge: [k] }, last + 3 * DAY + HOUR);
  run(3.5);
  run(4);
  const week = isoWeek(last);
  const lr = F.hand('supervisor', { type: 'observation', source: 'metrics', detector: 'metrics', subject: 'project', kind: 'learning', week, source_key: `learning:${week}`, detail: 'week' }, Date.now() - 1000);
  const keys = JSON.parse(F.ok(['orient', '--json'])).map((c) => c);
  const learning = JSON.parse(F.ok(['peek', 'observation', lr, '--json'])).learning;
  const lesson = JSON.parse(F.ok(['peek', 'lesson', k, '--json']));
  return Object.assign(F, { clusters: keys, learning, lesson, k });
});
test('A2h: a job stopped while failing and added again has no failing stretch until it runs', () => {
  const F = A2H();
  const e = F.data().upkeep?.recurring?.entries?.find((x) => x.name === 'ch');
  assert.deepEqual([e?.state, e?.fails_in_a_row, F.finding('recurring-failing', 'recurring:ch').length], ['never', 0, 0]);
});

test('A3a: recurring-run lines are never grouped by orient as a signal', () => {
  const keys = A3().clusters.map((c) => c.key);
  assert.ok(!keys.includes('recurring-run:recurring:cz'), `run lines are never a signal: ${keys}`);
});

test('A3r: recurring-recovered lines are never grouped by orient as a signal', () => {
  const keys = A3().clusters.map((c) => c.key);
  assert.ok(!keys.includes('recurring-recovered:recurring:cz'), `recovered lines are never a signal: ${keys}`);
});

test('A3b: three recurring-failed on one name over three days are one signal', () => {
  const w = A3().clusters.filter((c) => c.key === 'recurring:cw');
  assert.deepEqual(w.map((c) => c.count), [3], 'one signal of three');
});

test("A3c: the week's learning record (recurringGroups) forms no run or recovered signal", () => {
  const sig = A3().learning.lists.signals.map((s) => s.key);
  assert.ok(!sig.some((s) => s.startsWith('recurring-run:') || s.startsWith('recurring-recovered:')), `the learning record forms no run or recovered signal: ${sig}`);
});

test("A3d: a lesson's efficacy (lessonEfficacy) counts no run line", () => {
  const F = A3();
  const e = F.learning.efficacy.find((x) => x.id === F.k);
  assert.equal(e.before.count, 0, 'lessonEfficacy counts no run line');
});

test("A3e: a lesson's peek (given_to) counts no run line since", () => {
  const g = A3().lesson.given_to;
  assert.deepEqual(g.map((x) => x.since), [0], "a lesson peek's given_to counts no run line");
});
