// Recurring chores (kit-164): what recurring start and done refuse, a held Upkeep, and lines not the
// supervisor's detector's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chore, closed, DAY, group, HOUR, iso, ISO, JOBS, NOW, PROJ, REGISTERED, schemaErrors, setup, str, time, ymd } from './lib/kit-1202-recurring-chores.mjs';
import { write } from './lib/kit.mjs';

// The kit names a supervisor chore's run by its own clock's UTC day when recurring start runs. A UTC midnight
// can fall between that command and a read of the clock here (kit-1258, as kit-1252 found for its file), so
// take the ref the kit logged, and check its day is the day just before or just after the command.
const startRef = (T, name) => {
  const before = Date.now();
  const out = T.ok(['recurring', 'start', name]);
  const after = Date.now();
  const ref = T.runLines(name).at(-1)?.run.ref;
  const want = [...new Set([before, after].map((t) => `chore-recurring-${name}-${ymd(t)}`))];
  assert.ok(want.includes(ref), `${name}: ref ${ref}, expected one of ${want.join(', ')}`);
  return { out, ref };
};

const ENTRY_SHAPE = closed({
  name: str, title: str, what: str, kind: { enum: ['check', 'chore'] }, by: { enum: ['supervisor', 'worker', null] },
  every: str, on: { type: ['string', 'integer', 'null'] }, at: { type: ['string', 'null'] },
  state: { enum: ['passing', 'failing', 'due', 'started', 'overdue', 'held', 'never'] }, fails_in_a_row: { type: 'integer', minimum: 0 },
  last: { type: ['object', 'null'], properties: { status: { enum: ['pass', 'fail', 'error', 'started', 'done', 'nothing', 'abandoned'] }, at: time, seconds: { type: ['number', 'null'], minimum: 0 }, excerpt: { type: ['string', 'null'], maxLength: 200 } }, required: ['status', 'at', 'seconds', 'excerpt'], additionalProperties: false },
  next_at: { type: ['string', 'null'], pattern: ISO }, ticket: { type: ['string', 'null'] }, registered: REGISTERED,
  signals: { type: 'array', items: closed({ kind: { enum: ['flapping', 'erroring', 'slow', 'failing-long', 'idle', 'overdue', 'quiet'] }, since: time, text: str, may: str, evidence: { type: 'array', minItems: 1, items: { type: 'string', pattern: '^o-' } } }) },
});

// ===== refusals the done-whens imply =====
const refuse = group(() => {
  const jobs = { kept: chore({ every: '1d' }), ahead: chore({ every: '1d' }), hide: chore({ every: '1d' }), lnk: chore({ every: '1d' }), other: chore({ every: '1d' }), chk: { kind: 'check', title: 'A check', what: 'runs', every: '1d', run: 'true' } };
  const T = setup('refuse', jobs);
  // a job put on main by a plain commit, with no answer
  const file = path.join(T.old, JOBS);
  write(file, `${JSON.stringify({ ...jobs, loose: chore({ every: '1d' }) }, null, 2)}\n`);
  T.g(['commit', '-qam', 'main: a job with no answer']);
  T.g(['push', '-q', 'origin', 'main']);
  T.g(['fetch', '-q', 'origin']);
  return T;
});

// ===== DW9, DW11: holds, and the dashboard's states =====
const held = group(() => {
  const jobs = { ca: chore({ every: '1d' }), cb: chore({ every: '1d' }), cc: chore({ every: '7d' }), cd: chore({ every: '7d' }) };
  const T = setup('held', jobs, { reg: NOW - 30 * DAY });
  // ca: due (its last run a day back); cb: started; cc: overdue; cd: due, then held
  T.addLine('ca', { slot: iso(NOW - 30 * DAY), ref: `chore-recurring-ca-${ymd(NOW - DAY - HOUR)}`, at: NOW - DAY - HOUR });
  T.mergeChore(`chore-recurring-ca-${ymd(NOW - DAY - HOUR)}`, NOW - DAY);
  T.addLine('cb', { slot: iso(NOW - 30 * DAY), ref: `chore-recurring-cb-${ymd(NOW - HOUR)}`, at: NOW - HOUR });
  T.addLine('cc', { slot: iso(NOW - 30 * DAY), ref: `chore-recurring-cc-${ymd(NOW - 9 * DAY)}`, at: NOW - 9 * DAY });
  T.mergeChore(`chore-recurring-cc-${ymd(NOW - 9 * DAY)}`, NOW - 9 * DAY + HOUR);
  T.addLine('cd', { slot: iso(NOW - 30 * DAY), ref: `chore-recurring-cd-${ymd(NOW - 7 * DAY - HOUR)}`, at: NOW - 7 * DAY - HOUR });
  T.mergeChore(`chore-recurring-cd-${ymd(NOW - 7 * DAY - HOUR)}`, NOW - 7 * DAY);
  return T;
});

// ===== DW10: lines that don't count =====
const forged = group(() => {
  const jobs = { solo: chore({ every: '1d' }), live: chore({ every: '1d' }) };
  const T = setup('forged', jobs, { reg: NOW - 6 * HOUR });
  T.liveRef = `chore-recurring-live-${ymd(NOW - HOUR)}`;
  T.addLine('live', { slot: iso(NOW - 6 * HOUR), ref: T.liveRef, at: NOW - HOUR });
  return T;
});
test('C25a: recurring start refuses a job the owner never approved through an answer', () => {
  const T = refuse();
  const r = T.dt(['recurring', 'start', 'loose']);
  assert.equal(r.status, 1);
  assert.match(r.err, /was not registered through an answered recurring-edit question/);
  assert.equal(T.runLines('loose').length, 0);
});

test('C25b: recurring start and done refuse a check', () => {
  const T = refuse();
  for (const args of [['start', 'chk'], ['done', 'chk', '--nothing', 'x']]) {
    const r = T.dt(['recurring', ...args]);
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.err, /chk is a check job; only a chore starts and finishes here/);
  }
});

test('C25c: recurring done --nothing refuses a chore worktree that holds work, logs nothing and keeps it', () => {
  const T = refuse();
  const { ref } = startRef(T, 'kept');
  write(path.join(T.old, '.worktrees', ref, PROJ, 'notes', 'work.md'), 'work\n');
  const n = T.runLines('kept').length;
  const r = T.dt(['recurring', 'done', 'kept', '--nothing', 'nothing']);
  assert.equal(r.status, 1);
  assert.match(r.err, /holds work \(uncommitted changes\)/);
  assert.equal(T.runLines('kept').length, n, 'no line');
  assert.ok(fs.existsSync(path.join(T.old, '.worktrees', ref, PROJ, 'notes', 'work.md')), 'the work is kept');
  // a clean worktree whose branch holds a commit main lacks (committed, never pushed) is work too (kit-785)
  const { ref: aref } = startRef(T, 'ahead');
  const awt = path.join(T.old, '.worktrees', aref);
  write(path.join(awt, PROJ, 'notes', 'done.md'), 'work\n');
  T.g(['add', '-A'], awt);
  T.g(['commit', '-qm', 'the chore, committed and not pushed'], awt);
  const an = T.runLines('ahead').length;
  const ra = T.dt(['recurring', 'done', 'ahead', '--nothing', 'nothing']);
  assert.match(ra.err, /holds work \(1 commit\(s\) main lacks\)/, ra.text);
  assert.equal(ra.status, 1);
  assert.equal(T.runLines('ahead').length, an, 'no line for the unpushed commit');
  assert.ok(fs.existsSync(path.join(awt, PROJ, 'notes', 'done.md')), 'the worktree with the commit is kept');
});

test('C25d: recurring done --nothing sees an untracked file even when git config hides untracked files, and keeps it', () => {
  const T = refuse();
  const { ref } = startRef(T, 'hide');
  const file = path.join(T.old, '.worktrees', ref, PROJ, 'notes', 'hidden.md');
  write(file, 'work\n');
  const n = T.runLines('hide').length;
  const r = T.dt(['recurring', 'done', 'hide', '--nothing', 'nothing'], { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'status.showUntrackedFiles', GIT_CONFIG_VALUE_0: 'no' });
  assert.equal(r.status, 1, r.text);
  assert.match(r.err, /holds work \(uncommitted changes\)/);
  assert.equal(T.runLines('hide').length, n, 'no line');
  assert.ok(fs.existsSync(file), 'the untracked file is kept');
});

test('C25e: recurring done --nothing refuses a chore worktree path that is a symlink, and removes nothing', () => {
  const T = refuse();
  // each run's own ref: a midnight between the two starts gives them different days
  const mine = path.join(T.old, '.worktrees', startRef(T, 'lnk').ref);
  const theirs = path.join(T.old, '.worktrees', startRef(T, 'other').ref);
  T.g(['worktree', 'remove', mine]);
  fs.symlinkSync(theirs, mine);
  const n = T.runLines('lnk').length;
  const r = T.dt(['recurring', 'done', 'lnk', '--nothing', 'nothing']);
  assert.equal(r.status, 1, r.text);
  assert.match(r.err, /is a symlink/);
  assert.equal(T.runLines('lnk').length, n, 'no line');
  assert.ok(fs.existsSync(path.join(theirs, '.git')), "the other chore's worktree is kept");
});

test('C19: dashboard-data upkeep.recurring lists chore entries with states due, started and overdue, in the fixture shape', () => {
  const T = held();
  const es = T.data().upkeep.recurring.entries;
  const by = Object.fromEntries(es.map((e) => [e.name, e]));
  assert.deepEqual(['ca', 'cb', 'cc'].map((n) => by[n]?.state), ['due', 'started', 'overdue']);
  for (const n of ['ca', 'cb', 'cc', 'cd']) assert.deepEqual(schemaErrors(ENTRY_SHAPE, by[n], n), [], `${n} meets the entry shape`);
  assert.deepEqual([by.cb.kind, by.cb.by, by.cb.last.status, by.cb.ticket], ['chore', 'supervisor', 'started', null]);
});

test('C17: recurring start is refused while Upkeep is drained or parked, and the chore shows held in dashboard-data (and no due finding)', () => {
  const T = held();
  for (const mode of ['drain', 'park']) {
    T.hold(mode);
    const r = T.dt(['recurring', 'start', 'cd']);
    assert.equal(r.status, 1, `refused while ${mode}`);
    assert.match(r.err, /Upkeep is (draining|parked): recurring chores wait/);
    const e = T.entryOf('cd');
    assert.equal(e.state, 'held', `held while ${mode}`);
    assert.deepEqual(schemaErrors(ENTRY_SHAPE, e, 'cd'), []);
    assert.equal(T.finding('recurring-due', 'cd').length, 0, `no recurring-due while ${mode}`);
  }
  assert.equal(T.runLines('cd').filter((l) => l.run?.status === 'started').length, 1, 'no start was logged');
  T.hold('run');
  assert.equal(T.entryOf('cd').state, 'due', 'due again once Upkeep runs');
});

test('C18: a started line written by a ticket session, or by the supervisor without detector recurring, starts nothing', () => {
  const T = forged();
  T.addLine('solo', { slot: iso(NOW - 6 * HOUR), ref: `chore-recurring-solo-${ymd(NOW)}`, at: NOW - 60000, by: 'ops-01-x' });
  T.addLine('solo', { slot: iso(NOW - 6 * HOUR), ref: `chore-recurring-solo-${ymd(NOW)}`, at: NOW - 50000, detector: null });
  T.ok(['observe', '--subject', 'recurring:solo', '--kind', 'recurring-run', '--detector', 'recurring', '--detail', 'started by hand']);
  assert.equal(T.entryOf('solo').state, 'due', 'still due');
  assert.equal(T.finding('recurring-due', 'solo').length, 1);
});

test('C18b: a nothing or abandoned line written by a ticket session, or without detector recurring, closes nothing', () => {
  const T = forged();
  T.addLine('live', { status: 'nothing', slot: iso(NOW - 6 * HOUR), ref: T.liveRef, at: NOW - 30000, by: 'ops-01-x' });
  T.addLine('live', { status: 'abandoned', slot: iso(NOW - 6 * HOUR), ref: T.liveRef, at: NOW - 20000, detector: null });
  T.ok(['observe', '--subject', 'recurring:live', '--kind', 'recurring-run', '--detector', 'recurring', '--detail', 'nothing to do']);
  assert.equal(T.entryOf('live').state, 'started', 'still started');
  assert.equal(T.peek('live').runs[0].status, 'started');
});
