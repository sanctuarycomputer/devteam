// Recurring chores (kit-164): a worker chore's ticket, and a supervisor chore's PR, read without gh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chore, DAY, group, HOUR, iso, J, NOW, setup, wchore, ymd } from './lib/kit-1202-recurring-chores.mjs';

// ===== DW4: worker chores end only through their ticket =====
const worker = group(() => {
  const jobs = { pins: wchore({ every: '1d' }), bump: wchore({ every: '1d' }), lint: wchore({ every: '1d' }) };
  const T = setup('worker', jobs, { gh: true });
  return T;
});

// ===== DW5: supervisor chores that end without a merge, and recurring-stuck =====
const sup = group(() => {
  const jobs = { tidy: chore({ every: '1d' }), drop: chore({ every: '1d' }), slow: chore({ every: '1d' }) };
  const T = setup('sup', jobs, { gh: true });
  T.addLine('tidy', { slot: iso(NOW - 10 * DAY), ref: `chore-recurring-tidy-${ymd(NOW - 2 * DAY)}`, at: NOW - 2 * DAY });
  T.addLine('drop', { slot: iso(NOW - 10 * DAY), ref: `chore-recurring-drop-${ymd(NOW - 2 * DAY)}`, at: NOW - 2 * DAY });
  T.addLine('slow', { slot: iso(NOW - 10 * DAY), ref: `chore-recurring-slow-${ymd(NOW - 2 * DAY)}`, at: NOW - 2 * DAY });
  return T;
});
test('C6: a worker chore whose ticket is superseded reads as abandoned, and is due again by its slots', () => {
  const T = worker();
  // as recurring start writes them, two days back, so the run's next slot has passed
  const id = 'ops-01-recurring-pins';
  const tk = (tid, title) => ({ type: 'ticket', feature: 'chores', id: tid, title, component: 'ops', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ops/**'], done_when: ['the chore is done'] });
  T.hand('supervisor', tk(id, 'Recurring: A worker chore'), NOW - 2 * DAY);
  T.hand('supervisor', { type: 'act', class: 'add-ticket', what: `added chore ticket ${id}`, refs: [id, 'recurring:pins'], reversible: true }, NOW - 2 * DAY);
  T.addLine('pins', { slot: iso(NOW - 10 * DAY), ref: id, at: NOW - 2 * DAY });
  T.hand('supervisor', tk('ops-02-other', 'Another way'), NOW - DAY);
  assert.equal(T.peek('pins').runs[0].status, 'started', 'live before');
  T.ok(['ticket', 'set', id, '--json', J({ superseded_by: 'ops-02-other' })]);
  assert.equal(T.peek('pins').runs[0].status, 'abandoned', 'its run reads as abandoned');
  assert.ok(['due', 'overdue'].includes(T.entryOf('pins').state), 'due again');
});

test('C7: a worker chore ticket written but not started is live: no second start, no second ticket', () => {
  const T = worker();
  T.ok(['recurring', 'start', 'bump']);
  const r = T.dt(['recurring', 'start', 'bump']);
  assert.equal(r.status, 1, 'a second start is refused');
  assert.match(r.err, /already started \(ops-\d+-recurring-bump/);
  assert.equal(T.ticketsOf('bump').length, 1, 'one ticket');
  assert.equal(T.entryOf('bump').state, 'started');
});

test('C8: a worker chore ticket whose PR was closed is still live, and gh is never asked about it', () => {
  const T = worker();
  T.ok(['recurring', 'start', 'lint']);
  const id = T.ticketsOf('lint')[0].id;
  T.prs({ [id]: [{ number: 4, closedAt: iso(NOW - HOUR), mergedAt: null }], [`ticket/${id}`]: [{ number: 4, closedAt: iso(NOW - HOUR), mergedAt: null }] });
  assert.equal(T.dt(['recurring', 'start', 'lint']).status, 1, 'still started');
  T.metrics();
  assert.equal(T.peek('lint').runs[0].status, 'started');
  assert.equal(T.ticketsOf('lint').length, 1);
  assert.ok(!T.ghCalls().some((c) => c.includes(id)), 'no gh call names the ticket');
});

test('C9b: dashboard-data, metrics and peek never ask gh, even with a supervisor chore open', () => {
  const T = sup();
  T.data();
  assert.deepEqual(T.ghCalls(), [], 'no gh call from dashboard-data');
  T.metrics();
  assert.deepEqual(T.ghCalls(), [], 'no gh call from metrics');
  T.peek('tidy');
  assert.deepEqual(T.ghCalls(), [], 'no gh call from peek');
});

test('C9: a supervisor chore whose chore-recurring-<name>-<date> PR is closed unmerged is read as abandoned by recurring start, and is due again by its slots: it starts again', () => {
  const T = sup();
  const old = `chore-recurring-tidy-${ymd(NOW - 2 * DAY)}`;
  T.prs({ [old]: [{ number: 9, closedAt: iso(NOW - DAY), mergedAt: null }], [`chore-recurring-drop-${ymd(NOW - 2 * DAY)}`]: [{ number: 10, closedAt: iso(NOW - DAY), mergedAt: '2026-01-01T00:00:00Z' }] });
  // the kit names the new run by its own clock's UTC day: a midnight can fall between the command and a
  // read of the clock here (kit-1258), so its ref is checked against the day just before or just after it
  const before = Date.now();
  T.ok(['recurring', 'start', 'tidy']);
  const after = Date.now();
  assert.ok(T.ghCalls().some((c) => c.includes(`--head ${old}`) && c.includes('--state closed')), 'gh asked about its branch');
  const runs = T.peek('tidy').runs;
  const want = [...new Set([before, after].map((t) => `chore-recurring-tidy-${ymd(t)}`))];
  assert.ok(want.includes(runs[0]?.ref), `the new run's ref ${runs[0]?.ref}, expected one of ${want.join(', ')}`);
  assert.deepEqual(runs.map((r) => [r.status, r.ref]), [['started', runs[0].ref], ['abandoned', old]], 'the old run abandoned, a new one started');
  const r = T.dt(['recurring', 'start', 'drop']);
  assert.match(r.err, /already started/, 'a PR closed by its merge is not abandoned');
});

test('C10: recurring done <name> --abandoned "<why>" logs status abandoned with that reason (not nothing), and the chore is due again', () => {
  const T = sup();
  T.ok(['recurring', 'done', 'drop', '--abandoned', 'the branch was already tidy']);
  const l = T.runLines('drop').at(-1);
  assert.equal(l.run.status, 'abandoned');
  assert.equal(l.detail, 'the branch was already tidy');
  assert.equal(l.by, 'supervisor');
  assert.equal(l.detector, 'recurring');
  assert.equal(l.run.ref, `chore-recurring-drop-${ymd(NOW - 2 * DAY)}`);
  assert.ok(['due', 'overdue'].includes(T.entryOf('drop').state), 'due again');
});

test('C11: recurring-stuck (medium) for a started run not finished grace_days after its start', () => {
  const T = sup();
  const f = T.finding('recurring-stuck', 'slow');
  assert.equal(f.length, 1, 'recurring-stuck for slow');
  assert.equal(f[0].severity, 'medium');
  assert.match(f[0].detail, new RegExp(`chore-recurring-slow-${ymd(NOW - 2 * DAY)}`));
});
