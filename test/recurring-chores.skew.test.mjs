// Recurring chores (kit-164): the peek's shape, a clock that skews, and lines whose ref names another job.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chore, closed, DAY, group, HOUR, iso, NOW, REGISTERED, schemaErrors, setup, str, time, wchore, ymd } from './lib/kit-1202-recurring-chores.mjs';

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

const PEEK_SHAPE = closed({
  name: str,
  entry: { type: 'object', properties: { kind: { enum: ['check', 'chore'] }, title: str, what: str, every: str, registered: REGISTERED }, required: ['kind', 'title', 'what', 'every', 'registered'] },
  runs: { type: 'array', maxItems: 20, items: closed({ status: { enum: ['pass', 'fail', 'error', 'started', 'done', 'nothing', 'abandoned'] }, at: time, slot: time, seconds: { type: ['number', 'null'], minimum: 0 }, excerpt: { type: ['string', 'null'], maxLength: 200 }, ref: { type: ['string', 'null'], minLength: 1 } }) },
});

// ===== DW13: peek recurring for chores =====
const pk = group(() => {
  const jobs = { sv: chore({ every: '1d' }), wk: wchore({ every: '1d' }) };
  const T = setup('peek', jobs);
  const r1 = `chore-recurring-sv-${ymd(NOW - 3 * DAY)}`;
  T.addLine('sv', { slot: iso(NOW - 10 * DAY), ref: r1, at: NOW - 3 * DAY });
  T.addLine('sv', { status: 'nothing', slot: iso(NOW - 10 * DAY), ref: r1, at: NOW - 3 * DAY + HOUR, detail: 'nothing to tidy' });
  T.addLine('sv', { slot: iso(NOW - 2 * DAY), ref: `chore-recurring-sv-${ymd(NOW - 2 * DAY)}`, at: NOW - 2 * DAY + HOUR });
  T.ok(['recurring', 'start', 'wk']);
  return T;
});

// ===== kit-785: a start dated in the future, and a ref that names another job =====
const skew = group(() => {
  const jobs = { fmerge: chore({ every: '1d' }), fpast: chore({ every: '1d' }), fstuck: chore({ every: '1d' }), fsoon: chore({ every: '1d' }), f11: chore({ every: '1d' }), fdrop: chore({ every: '1d' }), xa: chore({ every: '1d' }), xb: chore({ every: '1d' }), xc: chore({ every: '1d' }) };
  const T = setup('skew', jobs);
  // started lines dated two days ahead (a clock that ran fast), and fsoon's a minute ahead
  for (const n of ['fmerge', 'fstuck', 'fdrop']) T.addLine(n, { slot: iso(NOW - DAY), ref: `chore-recurring-${n}-${ymd(NOW + 2 * DAY)}`, at: NOW + 2 * DAY });
  T.addLine('fsoon', { slot: iso(NOW - DAY), ref: `chore-recurring-fsoon-${ymd(NOW + 60000)}`, at: NOW + 60000 });
  // fmerge's chore branch merged an hour ago, by the right clock: the newest line in its file, so a
  // later write isn't stamped after the future lines
  // fpast: the clock was an hour fast when it started and has since passed that date; its merge, by the
  // right clock, is dated before its start
  T.addLine('fpast', { slot: iso(NOW - DAY), ref: `chore-recurring-fpast-${ymd(NOW - HOUR)}`, at: NOW - HOUR });
  T.mergeChore(`chore-recurring-fpast-${ymd(NOW - HOUR)}`, NOW - 2 * HOUR);
  T.mergeChore(`chore-recurring-fmerge-${ymd(NOW + 2 * DAY)}`, NOW - HOUR);
  return T;
});

// ===== DW14: supervisor.md =====

test('C21: peek recurring <name> --json for a supervisor chore and a worker chore matches peek.json\'s shape: prompt, by, runs with started, nothing and ref', () => {
  const T = pk();
  const s = T.peek('sv');
  assert.deepEqual(schemaErrors(PEEK_SHAPE, s, 'sv'), []);
  assert.deepEqual([s.entry.by, s.entry.prompt], ['supervisor', 'Tidy the branches.\nSay what you removed.']);
  assert.deepEqual(s.runs.map((r) => [r.status, r.ref]), [['started', `chore-recurring-sv-${ymd(NOW - 2 * DAY)}`], ['nothing', `chore-recurring-sv-${ymd(NOW - 3 * DAY)}`]], 'one row per run, newest first, each as it finished');
  const w = T.peek('wk');
  assert.deepEqual(schemaErrors(PEEK_SHAPE, w, 'wk'), []);
  assert.deepEqual([w.entry.by, w.entry.prompt, w.runs[0].status, w.runs[0].ref], ['worker', 'Bump the pins in ops/.', 'started', 'ops-01-recurring-wk']);
});

test('C26a: a started line dated in the future still finishes on its chore\'s merge', () => {
  const T = skew();
  assert.equal(T.peek('fmerge').runs[0].status, 'done');
  assert.notEqual(T.entryOf('fmerge').state, 'started');
});

test('C26d: a run whose start the clock has since passed still reads done by a merge dated before that start', () => {
  const T = skew();
  assert.equal(T.peek('fpast').runs[0].status, 'done');
  assert.equal(T.finding('recurring-stuck', 'fpast').length, 0);
});

test('C26b: a started line dated more than ten minutes ahead is recurring-stuck now; one a minute ahead is not', () => {
  const T = skew();
  const f = T.finding('recurring-stuck', 'fstuck');
  assert.equal(f.length, 1, 'recurring-stuck for fstuck');
  assert.match(f[0].detail, new RegExp(`chore-recurring-fstuck-${ymd(NOW + 2 * DAY)}`));
  assert.equal(T.finding('recurring-stuck', 'fsoon').length, 0, 'a minute of skew is not stuck');
  // eleven minutes ahead, written just before metrics reads it: past the ten-minute allowance, so stuck now
  T.addLine('f11', { slot: iso(NOW - DAY), ref: `chore-recurring-f11-${ymd(Date.now() + 11 * 60000)}`, at: Date.now() + 11 * 60000 });
  assert.equal(T.finding('recurring-stuck', 'f11').length, 1, 'eleven minutes of skew is stuck');
  // a right-clock line after it, so the file's newest line isn't in the future: a later write in this
  // file would otherwise be stamped after it (appendLog keeps a file's lines in order)
  T.mergeChore('chore-recurring-none-00000000', Date.now());
});

test('C26e: a run that finished before its own start takes its next slot from when it finished, not from the start', () => {
  const T = skew();
  // fmerge: started two days ahead, merged an hour ago, every 1d: next slot a day after the merge
  const next = Date.parse(T.entryOf('fmerge').next_at);
  assert.ok(next < NOW + 2 * DAY, `next_at ${T.entryOf('fmerge').next_at} is a day after the merge, before the future start`);
});

test('C26c: recurring done --abandoned ends a run whose started line is dated in the future', () => {
  const T = skew();
  T.ok(['recurring', 'done', 'fdrop', '--abandoned', 'the clock ran fast']);
  assert.equal(T.peek('fdrop').runs[0].status, 'abandoned');
  // peek prints a run's start as its at; dashboard-data's last.at is when it finished
  const e = T.entryOf('fdrop');
  assert.ok(Date.parse(e.last.at) <= Date.now(), `finished when the line was written, not at the future start (${e.last.at})`);
  assert.notEqual(e.state, 'started');
  assert.equal(T.finding('recurring-stuck', 'fdrop').length, 0, 'not stuck once ended');
});

test('C27a: a supervisor line for xa whose ref is xb\'s chore branch is ignored: recurring done xa --nothing is refused and xb\'s worktree stays', () => {
  const T = skew();
  const { ref } = startRef(T, 'xb');
  T.addLine('xa', { slot: iso(NOW - DAY), ref, at: Date.now() });
  const r = T.dt(['recurring', 'done', 'xa', '--nothing', 'nothing']);
  assert.match(r.err, /xa has no started run to finish/, r.text);
  assert.equal(r.status, 1);
  assert.ok(fs.existsSync(path.join(T.old, '.worktrees', ref, '.git')), "xb's worktree is kept");
  assert.deepEqual(T.peek('xa').runs, [], 'xa has no run');
  assert.equal(T.peek('xb').runs[0].status, 'started', "xb's run is untouched");
});

test('C27b: a supervisor line for xc whose ref is another job\'s chores ticket is ignored', () => {
  const T = skew();
  T.addLine('xc', { slot: iso(NOW - DAY), ref: 'ops-01-recurring-xd', at: NOW - HOUR });
  assert.deepEqual(T.peek('xc').runs, [], 'xc has no run');
});
