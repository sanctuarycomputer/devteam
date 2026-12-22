// Recurring chores (kit-164; design recurring-checks-and-chores-under-upkeep, Chores, C1, C2, C5, P5). A
// chore is due by its slots as a check is; `recurring start` begins it (the supervisor's in a chore
// worktree, a worker's as a chores ticket) and logs a started run; it finishes when its ref merges, with
// `recurring done --nothing | --abandoned` (a supervisor chore's only), when a supervisor chore's PR is
// closed unmerged, or when a worker chore's ticket is superseded. metrics raises recurring-due,
// recurring-overdue and recurring-stuck; dashboard-data's upkeep.recurring and `peek recurring` carry
// chores. Only the supervisor's detector recurring lines count. Each fixture is a monoFixture whose main
// holds project/recurring.json. Run with TMUX unset: no fixture here starts a tmux server. Every child
// has a timeout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chore, DAY, group, HOUR, iso, JOBS, NOW, setup, SRC, wchore, ymd } from './lib/kit-1202-recurring-chores.mjs';
import { kit, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const FX = path.join(kit, '..', '..', 'test', 'fixtures', 'recurring');

const SLOTS = JSON.parse(cliRead(fs.readFileSync, fs, path.join(FX, 'slots.json'), 'utf8'));

const SUPERVISOR_MD = cliRead(fs.readFileSync, fs, path.join(kit, 'process', 'supervisor.md'), 'utf8');

const isoSec = (ms) => `${iso(ms).slice(0, 19)}Z`;

const midnight = (ms) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };

// NOW is fixed when the lib loads; the kit reads its own clock when each command runs. A file that starts
// before a UTC midnight runs its commands after it (CI run 47450240159), so what turns on the kit's day is
// worked out from the clock read just before and just after the command: [its result, before, after].
const kitAt = (fn) => { const before = Date.now(); const v = fn(); return [v, before, Date.now()]; };

// The kit's recurringNextSlot and recurringChores, cut from its source: schedule names nothing else.
function choresFn() {
  const next = /\nfunction recurringNextSlot\([\s\S]*?\n\}\n/.exec(SRC);
  const rc = /\nconst recurringChores = Object\.freeze\(\{[\s\S]*?\n\}\);\n/.exec(SRC);
  assert.ok(next && rc, 'devteam.mjs defines recurringNextSlot and recurringChores');
  return new Function(`${next[0]}${rc[0]}; return recurringChores;`)();
}

// ===== DW2: due, overdue, and the slots =====
const due = group(() => {
  const jobs = { weekly: chore({ every: '7d' }), late: chore({ every: '7d' }) };
  const T = setup('due', jobs, { reg: NOW - 30 * DAY });
  // weekly: its last run started 7 days ago and merged; late: 9 days ago and merged (2 days past its slot)
  T.addLine('weekly', { slot: iso(NOW - 30 * DAY), ref: `chore-recurring-weekly-${ymd(NOW - 7 * DAY)}`, at: NOW - 7 * DAY - 60000 });
  T.mergeChore(`chore-recurring-weekly-${ymd(NOW - 7 * DAY)}`, NOW - 7 * DAY + HOUR);
  T.addLine('late', { slot: iso(NOW - 30 * DAY), ref: `chore-recurring-late-${ymd(NOW - 9 * DAY)}`, at: NOW - 9 * DAY });
  T.mergeChore(`chore-recurring-late-${ymd(NOW - 9 * DAY)}`, NOW - 9 * DAY + HOUR);
  return T;
});

// ===== DW2b: teeth: high past twice its grace, and a due chore of the supervisor's is a duty move =====
const teeth = group(() => {
  const jobs = { daily: chore({ every: '1d', at: '00:00' }), fresh: chore({ every: '1d', at: '00:00' }), wdaily: wchore({ every: '1d', at: '00:00' }) };
  const T = setup('teeth', jobs, { reg: NOW - 30 * DAY });
  // daily: its last run, for the slot three midnights back, merged that day; so it has missed the last
  // two midnights and more, and its latest slot is today's (missed slots are one, due for the latest)
  const ref = `chore-recurring-daily-${ymd(NOW - 3 * DAY)}`;
  T.addLine('daily', { slot: iso(midnight(NOW - 3 * DAY)), ref, at: midnight(NOW - 3 * DAY) + 60000 });
  T.mergeChore(ref, midnight(NOW - 3 * DAY) + HOUR);
  // fresh: its run for yesterday's midnight merged yesterday, so only today's slot is missed
  const fref = `chore-recurring-fresh-${ymd(NOW - DAY)}`;
  T.addLine('fresh', { slot: iso(midnight(NOW - DAY)), ref: fref, at: midnight(NOW - DAY) + 60000 });
  T.mergeChore(fref, midnight(NOW - DAY) + HOUR);
  return T;
});

// a job main holds that no answered recurring-edit shows as it is (here its title changed on main)
const unreg = group(() => {
  const jobs = { odd: chore({ every: '1d', at: '00:00' }), wodd: wchore({ every: '1d', at: '00:00' }) };
  const T = setup('unreg', jobs, { reg: NOW - 30 * DAY });
  write(path.join(T.old, JOBS), `${JSON.stringify({ odd: { ...jobs.odd, title: 'A chore, retitled' }, wodd: { ...jobs.wodd, title: 'A worker chore, retitled' } }, null, 2)}\n`);
  T.g(['commit', '-qam', 'main: retitled without an answer']);
  T.g(['push', '-q', 'origin', 'main']);
  T.g(['fetch', '-q', 'origin']);
  return T;
});

// ===== DW3: started and not merged, then merged =====
const merging = group(() => {
  const jobs = { daily: chore({ every: '1d', at: '00:00' }) };
  const T = setup('merging', jobs);
  T.ref = `chore-recurring-daily-${ymd(NOW - 3 * DAY)}`;
  T.addLine('daily', { slot: iso(midnight(NOW - 3 * DAY)), ref: T.ref, at: midnight(NOW - 3 * DAY) + HOUR });
  return T;
});
test('C1: a chore every 7d whose last run started 7 days ago raises recurring-due (medium), not recurring-overdue', () => {
  const T = due();
  const f = T.finding('recurring-due', 'weekly');
  assert.equal(f.length, 1, 'recurring-due for weekly');
  assert.equal(f[0].severity, 'medium');
  assert.match(f[0].suggestion, /recurring start weekly/);
  assert.equal(T.finding('recurring-overdue', 'weekly').length, 0, 'not overdue inside its grace day');
});

test('C2: past grace_days after its slot it raises recurring-overdue instead of recurring-due', () => {
  const T = due();
  assert.equal(T.finding('recurring-overdue', 'late').length, 1, 'recurring-overdue for late');
  assert.equal(T.finding('recurring-due', 'late').length, 0, 'not recurring-due as well');
});

test("C2b: a worker's daily chore past twice its grace raises recurring-overdue high; one of yours two days late stays medium, from the first slot it missed", () => {
  const T = teeth();
  const w = T.finding('recurring-overdue', 'wdaily');
  assert.equal(w.length, 1, 'recurring-overdue for wdaily');
  assert.equal(w[0].severity, 'high');
  const f = T.finding('recurring-overdue', 'daily');
  assert.equal(f.length, 1, 'recurring-overdue for daily');
  assert.equal(f[0].severity, 'medium', 'yours wakes wait through its duty move, not a second high');
  assert.match(f[0].detail, new RegExp(`due since ${isoSec(midnight(NOW - 2 * DAY))}`), 'due since the first midnight it missed');
  assert.equal(f[0].suggestion, 'recurring start daily');
  // fresh is due on NOW's day and overdue after the next midnight: its findings come from one metrics
  // call, one kit clock, so a midnight between two calls can't count it twice (kit-1252 final-1)
  const fr = T.metrics().findings.filter((x) => x.subject === 'recurring:fresh' && /^recurring-(due|overdue)$/.test(x.kind));
  assert.ok(fr.length === 1 && fr[0].severity === 'medium', `fresh: one finding, not high (${JSON.stringify(fr.map((x) => [x.kind, x.severity]))})`);
});

test("C2c: a due chore of the supervisor's is its move duty:recurring:<name>, since the first slot it missed, never owed: its one high finding is move-stalled; a worker's has none", () => {
  const T = teeth();
  const [out, before, after] = kitAt(() => T.ok(['moves', '--json']));
  const moves = JSON.parse(out).moves.filter((m) => m.subject.startsWith('duty:recurring:'));
  const m = moves.find((x) => x.subject === 'duty:recurring:daily');
  assert.ok(m, JSON.stringify(moves));
  assert.deepEqual([m.move, m.holder, m.command, m.since, m.flag], ['start-recurring', 'supervisor', 'recurring start daily', new Date(midnight(NOW - 2 * DAY)).toISOString(), 'stalled']);
  const fr = moves.find((x) => x.subject === 'duty:recurring:fresh');
  assert.ok(fr, 'fresh has its move');
  // fresh's first missed slot is midnight(NOW). On NOW's day the move is under a day old: never owed, so no
  // flag. Once a midnight passes it has missed two slots, and a move over next_move_stall_hours (24) is stalled
  const want = [...new Set([before, after].map((t) => (t - midnight(NOW) > 24 * HOUR ? 'stalled' : null)))];
  assert.ok(want.includes(fr.flag), `fresh: flag ${fr.flag}, expected ${want.map(String).join(' or ')}: a duty move is never owed`);
  assert.ok(!moves.some((x) => x.subject === 'duty:recurring:wdaily'), "a worker's chore has no duty move");
  const high = T.metrics().findings.filter((x) => x.severity === 'high' && /(^|:)daily( |$)/.test(String(x.subject)));
  assert.deepEqual(high.map((x) => x.kind), ['move-stalled'], 'one high finding for the late chore of yours');
  T.hold('drain');
  assert.equal(JSON.parse(T.ok(['moves', '--json'])).moves.find((x) => x.subject === 'duty:recurring:daily')?.quiet, 'drain', 'quiet while Upkeep is held');
  T.hold('run');
  T.ok(['recurring', 'start', 'daily']);
  assert.ok(!JSON.parse(T.ok(['moves', '--json'])).moves.some((x) => x.subject === 'duty:recurring:daily'), 'gone once started');
});

test("C2d: a due chore not registered through an answer gets no duty move and is never high: recurring start refuses it, so its finding names registering it", () => {
  const T = unreg();
  assert.match(T.dt(['recurring', 'start', 'odd']).text, /not registered through an answered recurring-edit question/, 'recurring start refuses it');
  const moves = JSON.parse(T.ok(['moves', '--json'])).moves.filter((m) => m.subject.startsWith('duty:'));
  assert.deepEqual(moves.map((m) => m.subject), [], 'no duty move it could not carry out');
  const fs_ = T.metrics().findings;
  for (const name of ['odd', 'wodd']) {
    const f = fs_.filter((x) => x.subject === `recurring:${name}`);
    assert.deepEqual(f.map((x) => [x.kind, x.severity]), [['recurring-overdue', 'medium']], `${name}: one medium finding, not high`);
    assert.match(f[0].suggestion, /register it first: ask a recurring-edit/);
  }
  assert.equal(fs_.filter((x) => /^duty:recurring:/.test(String(x.subject))).length, 0, 'no move finding');
});

test("C3: a chore's schedule follows each chore case of test/fixtures/recurring/slots.json, its runs read from their starts", () => {
  const RC = choresFn();
  const cases = SLOTS.cases.filter((c) => c.entry.kind === 'chore');
  assert.ok(cases.length >= 4);
  for (const c of cases) {
    const landings = [{ at: c.land, entry: c.entry }, ...(c.edits ?? [])];
    const r = RC.schedule(landings, c.runs.map((x) => ({ slot: x.slot, start: x.at, status: x.status })), Date.parse(c.now));
    assert.equal(r.due, c.due, `${c.case}: due`);
    assert.equal(Date.parse(r.next), Date.parse(c.next), `${c.case}: next ${r.next}, expected ${c.next}`);
  }
});

test('C3b: a started run not finished keeps a chore from coming due when its slots pass; once it finishes, it is due for the latest slot', () => {
  const RC = choresFn();
  const land = [{ at: '2026-11-02T10:00:00Z', entry: chore({ every: '1w', on: 'mon' }) }];
  const open = [{ slot: '2026-11-09T00:00:00Z', start: '2026-11-09T08:00:00Z', status: 'started' }];
  const a = RC.schedule(land, open, Date.parse('2026-11-25T12:00:00Z'));
  assert.equal(a.due, false, 'not due while its run is open, two Mondays later');
  const b = RC.schedule(land, [{ ...open[0], status: 'done' }], Date.parse('2026-11-25T12:00:00Z'));
  assert.equal(b.due, true, 'due once it finished');
  assert.equal(b.slot, '2026-11-23T00:00:00Z', 'for the latest Monday that passed');
});

test('C4: a chore started and not merged is not due again when its next slots pass', () => {
  const T = merging();
  assert.equal(T.entryOf('daily')?.state, 'started', 'its state is started');
  assert.equal(T.finding('recurring-due', 'daily').length + T.finding('recurring-overdue', 'daily').length, 0, 'no recurring-due or -overdue while it is started');
});

test('C5: once it merges, it is due once, for the latest slot that passed', () => {
  const T = merging();
  T.mergeChore(T.ref, NOW - 60000);
  const [e, before, after] = kitAt(() => T.entryOf('daily'));
  assert.ok(['due', 'overdue'].includes(e?.state), `due again (${e?.state})`);
  const want = [...new Set([before, after].map((t) => isoSec(midnight(t))))];
  assert.ok(want.includes(e.next_at), `for today's slot, the latest: next_at ${e.next_at}, expected ${want.join(' or ')}`);
  // due on NOW's day, overdue after the next midnight: one metrics call, so a midnight can't count it twice
  const fd = T.metrics().findings.filter((x) => x.subject === 'recurring:daily' && /^recurring-(due|overdue)$/.test(x.kind));
  assert.equal(fd.length, 1, `one finding, for one slot (${fd.map((x) => x.kind).join(', ')})`);
});

test('C22: supervisor.md documents chores: when they come due, recurring start, done with --nothing and --abandoned, and holds', () => {
  const sec = /\n## Recurring jobs\n[\s\S]*?\n## /.exec(SUPERVISOR_MD)?.[0] ?? '';
  const chores = /\n### Chores\n[\s\S]*?(?=\n### |\n## )/.exec(sec)?.[0] ?? '';
  assert.ok(chores, 'a Chores part under Recurring jobs');
  for (const w of ['recurring-due', 'recurring-overdue', 'recurring-stuck', 'grace_days', 'recurring start', 'chore-recurring-<name>-<yyyymmdd>', '<component>-<NN>-recurring-<name>', 'recurring done <name> --nothing', '--abandoned', 'superseded', 'drained or parked']) assert.ok(chores.includes(w), `names ${w}`);
});

test('C22b: supervisor.md says --nothing removes ignored files with the worktree, and that the owner superseding a worker chore\'s ticket ends it as abandoned', () => {
  const sec = /\n## Recurring jobs\n[\s\S]*?\n## /.exec(SUPERVISOR_MD)?.[0] ?? '';
  const chores = /\n### Chores\n[\s\S]*?(?=\n### |\n## )/.exec(sec)?.[0] ?? '';
  const finishing = /\n- \*\*Finishing\.\*\*[^\n]*/.exec(chores)?.[0] ?? '';
  assert.match(finishing, /ignored files[^.]*go with it/i, 'Finishing: ignored files go with the worktree');
  assert.match(finishing, /only uncommitted changes or a commit main lacks/, 'Finishing: only uncommitted or unpushed work is refused');
  const counts = /\n- \*\*Only what you record counts\.\*\*[^\n]*/.exec(chores)?.[0] ?? '';
  assert.match(counts, /owner[^.]*supersed[^.]*abandoned/, 'Only what you record counts: the owner superseding the ticket ends the run as abandoned');
});
