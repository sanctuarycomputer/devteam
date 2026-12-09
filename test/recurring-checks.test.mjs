// Recurring checks run (kit-163; design recurring-checks-and-chores-under-upkeep, C1, C2, "Running
// checks", the lock, P5): wait starts `recurring run --due` detached when a check is due; the runner
// takes run/recurring/.lock with an exclusive create, runs each due check in an unseeded detached
// checkout of main in its own process group with a time limit, judges it by its fail rule, scrubs
// what it printed, and logs one recurring-run line per run, as the supervisor with detector
// recurring. Due times come from the log alone (only those lines count, one result per slot). A
// stale lock is taken over by one runner, which kills only a real runner and only a check group
// carrying the old runner's marker, removes only that runner's checkouts and logs an error run.
// Each test is a monoFixture whose main holds docs/devteam/project/recurring.json (a plain commit:
// the schedule starts at that commit), driven through the kit's commands as real processes.
// Run with TMUX unset: no fixture here starts a tmux server. Every child has a timeout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { setup as registrySetup } from './fixtures/recurring-registry/shared.mjs';
import { check, iso, JOBS, RUN, setup, status, SUP } from './lib/kit-1202-recurring-checks.mjs';
import { kit, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SLOTS = JSON.parse(cliRead(fs.readFileSync, fs, path.join(kit, '..', '..', 'test', 'fixtures', 'recurring', 'slots.json'), 'utf8'));

// recurringNextSlot, loaded from the script by itself (top-level function through its closing brace)
function nextSlotFn() {
  const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  const i = src.indexOf('\nfunction recurringNextSlot(');
  assert.ok(i >= 0, 'devteam.mjs has a top-level function recurringNextSlot');
  const j = src.indexOf('\n}\n', i);
  return vm.runInContext(`${src.slice(i, j + 3)}\n;recurringNextSlot`, vm.createContext({}));
}
test('A15: every case in test/fixtures/recurring/slots.json gives its expected due and next slot', () => {
  const next = nextSlotFn();
  for (const c of SLOTS.cases) {
    const landings = [{ at: c.land, entry: c.entry }, ...(c.edits ?? [])];
    const r = next(landings, c.runs.map((x) => ({ slot: x.slot, at: x.at })), c.now);
    assert.equal(r.due, c.due, `${c.case}: due`);
    assert.equal(Date.parse(r.next), Date.parse(c.next), `${c.case}: next ${r.next}, expected ${c.next}`);
  }
});

test('A16: due times follow C1 for each example the design names, and a slot recorded twice counts once', () => {
  const next = nextSlotFn();
  const chore = (e) => ({ kind: 'chore', title: 'c', what: 'w', by: 'supervisor', prompt: 'p', ...e });
  const cases = [
    // [what, land, entry, runs, now, due, next]
    ['1d at 09:00 runs daily at 09:00 UTC', '2026-11-10T08:00:00Z', check({ every: '1d', at: '09:00' }), [{ slot: '2026-11-10T09:00:00Z', at: '2026-11-10T09:00:01Z' }], '2026-11-10T20:00:00Z', false, '2026-11-11T09:00:00Z'],
    ['1d at 09:00 is due once 09:00 comes', '2026-11-10T08:00:00Z', check({ every: '1d', at: '09:00' }), [{ slot: '2026-11-10T09:00:00Z', at: '2026-11-10T09:00:01Z' }], '2026-11-11T09:00:00Z', true, '2026-11-11T09:00:00Z'],
    ['1w on mon at 00:00 UTC', '2026-11-04T12:00:00Z', check({ every: '1w', on: 'mon' }), [], '2026-11-08T23:59:59Z', false, '2026-11-09T00:00:00Z'],
    ['2w on mon every other Monday', '2026-11-04T12:00:00Z', check({ every: '2w', on: 'mon' }), [{ slot: '2026-11-09T00:00:00Z', at: '2026-11-09T00:00:01Z' }], '2026-11-16T12:00:00Z', false, '2026-11-23T00:00:00Z'],
    ['1mo on 1 on the 1st', '2026-01-10T00:00:00Z', check({ every: '1mo', on: 1 }), [], '2026-01-31T00:00:00Z', false, '2026-02-01T00:00:00Z'],
    ['3mo on 15 every third 15th', '2026-01-20T00:00:00Z', check({ every: '3mo', on: 15 }), [{ slot: '2026-02-15T00:00:00Z', at: '2026-02-15T00:00:01Z' }], '2026-04-15T12:00:00Z', false, '2026-05-15T00:00:00Z'],
    ['6h six hours after the last run starts', '2026-11-18T00:00:00Z', check({ every: '6h' }), [{ slot: '2026-11-18T00:00:00Z', at: '2026-11-18T01:30:00Z' }], '2026-11-18T07:00:00Z', false, '2026-11-18T07:30:00Z'],
    ['an unanchored entry is first due when it lands', '2026-11-18T00:00:00Z', check({ every: '6h' }), [], '2026-11-18T00:00:00Z', true, '2026-11-18T00:00:00Z'],
    ['1w on mon run late on a Wednesday next runs the coming Monday', '2026-11-02T10:00:00Z', chore({ every: '1w', on: 'mon' }), [{ slot: '2026-11-09T00:00:00Z', at: '2026-11-11T20:00:00Z' }], '2026-11-12T00:00:00Z', false, '2026-11-16T00:00:00Z'],
    ['1mo on 1 started on the 3rd next runs on the 1st', '2026-01-10T00:00:00Z', check({ every: '1mo', on: 1 }), [{ slot: '2026-03-01T00:00:00Z', at: '2026-03-03T10:00:00Z' }], '2026-03-04T00:00:00Z', false, '2026-04-01T00:00:00Z'],
    ['three missed daily slots run once, for the latest', '2026-11-10T08:00:00Z', check({ every: '1d', at: '09:00' }), [{ slot: '2026-11-11T09:00:00Z', at: '2026-11-11T09:00:02Z' }], '2026-11-14T12:00:00Z', true, '2026-11-14T09:00:00Z'],
    ['after the latest missed slot runs, the next is the following one', '2026-11-10T08:00:00Z', check({ every: '1d', at: '09:00' }), [{ slot: '2026-11-11T09:00:00Z', at: '2026-11-11T09:00:02Z' }, { slot: '2026-11-14T09:00:00Z', at: '2026-11-14T12:00:02Z' }], '2026-11-14T13:00:00Z', false, '2026-11-15T09:00:00Z'],
    ['an unanchored 1mo from the 31st next runs on the last day of the next month', '2026-01-31T10:00:00Z', check({ every: '1mo' }), [{ slot: '2026-01-31T10:00:00Z', at: '2026-01-31T10:00:00Z' }], '2026-02-01T00:00:00Z', false, '2026-02-28T10:00:00Z'],
    ['a slot recorded twice counts once (the first result)', '2026-11-18T00:00:00Z', check({ every: '1h' }), [{ slot: '2026-11-18T00:00:00Z', at: '2026-11-18T00:00:00Z' }, { slot: '2026-11-18T00:00:00Z', at: '2026-11-18T00:50:00Z' }], '2026-11-18T01:10:00Z', true, '2026-11-18T01:00:00Z'],
  ];
  for (const [what, land, entry, runs, now, d, nx] of cases) {
    const r = next([{ at: land, entry }], runs, now);
    assert.equal(r.due, d, `${what}: due`);
    assert.equal(Date.parse(r.next), Date.parse(nx), `${what}: next ${r.next}, expected ${nx}`);
    if (d) assert.equal(Date.parse(r.slot), Date.parse(nx), `${what}: the slot a run now records`);
  }
  // entries the shape refuses (a hand edit on main) never hang or throw here: no schedule (task-1 T1-1)
  for (const e of [check({ every: '1w', on: 'Monday' }), check({ every: '2w', on: 7 }), check({ every: '1mo', on: 'mon' }), check({ every: '1d', at: '9am' }), check({ every: '1w', at: '9am' })]) {
    assert.equal(next([{ at: '2026-11-10T08:00:00Z', entry: e }], [], '2026-11-20T00:00:00Z'), null, JSON.stringify(e));
  }
  // a null on and at are absent: unanchored, first due at its landing (task-1 T1-2)
  const bare = next([{ at: '2026-11-10T08:00:00Z', entry: check({ every: '1d', on: null, at: null }) }], [], '2026-11-10T08:00:00Z');
  assert.equal(bare.due, true);
  assert.equal(Date.parse(bare.next), Date.parse('2026-11-10T08:00:00Z'));
});

test('A12: a check printing credentials logs an excerpt with none, and stores a tail with none', async () => {
  const ghp = `ghp_${'aB3dE5fG7hJ9kL1mN2pQ4rS6tU8vW0xY2zA4'}`;
  const akia = 'AKIAIOSFODNN7EXAMPLE';
  const aws = 'wJalrXUtnFEMIKMDENGbPxRfiCYEXAMPLEKEYzzz';
  const mysqlPw = 'S3cretPw1';
  const pw = 'hunter2xyz';
  const owner = 'ACME-123456';
  const leak = `echo "token ${ghp}"\necho "id ${akia}"\necho "AWS_SECRET_ACCESS_KEY=${aws}"\necho "mysql -u root -p${mysqlPw} app"\necho "deploy --password ${pw}"\necho "order ${owner}"\n`;
  const T = setup('scrub', { leak: check({ run: 'sh scripts/leak.sh' }) }, { files: { 'scripts/leak.sh': leak }, settings: (j) => { j.sensor_scrub = ['ACME-[0-9]{6}']; } });
  try {
    const r = await T.runner().done;
    assert.equal(r.code, 0, `${r.out}${r.err}`);
    const [l] = T.runs('leak');
    assert.equal(status(l), 'pass');
    const dir = path.join(T.old, RUN, 'recurring', 'leak');
    const tails = fs.readdirSync(dir).map((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8'));
    assert.equal(tails.length, 1);
    assert.match(tails[0], /order/, 'the tail is stored');
    for (const secret of [ghp, akia, aws, mysqlPw, pw, owner]) {
      assert.ok(!l.run.excerpt.includes(secret), `excerpt holds ${secret}: ${l.run.excerpt}`);
      assert.ok(!tails[0].includes(secret), `tail holds ${secret}: ${tails[0]}`);
      assert.ok(!JSON.stringify(l).includes(secret), `the line holds ${secret}`);
    }
  } finally { T.done(); }
});

test('A13: a recurring-run line by a ticket session, or by the supervisor without detector recurring, changes no due time', () => {
  const T = setup('lines', { ci: check({ every: '1h' }) });
  try {
    T.ok(T.old, ['ticket', 'add', 'api-01-a', '--json', JSON.stringify({ title: 'a', feature: 'chores', component: 'api', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['api/**'], done_when: ["its suite passes in CI"], notes: 'n' })], SUP);
    T.addRun('ci', { slot: iso(Date.now() - 2 * 3600000), at: iso(Date.now() - 61 * 60000) });
    const d = T.dueOf('ci');
    assert.equal(d.due, true);
    T.addRun('ci', { slot: d.slot, at: iso(Date.now() - 60000), by: 'api-01-a' });
    T.addRun('ci', { slot: d.slot, at: iso(Date.now() - 30000), detector: null });
    T.addRun('ci', { slot: iso(Date.now() + 3600000), at: iso(Date.now() - 20000), by: 'api-01-a' });
    const after = T.dueOf('ci');
    assert.equal(after.due, true, JSON.stringify(after));
    assert.equal(Date.parse(after.slot), Date.parse(d.slot));
    // the supervisor's own detector line for that slot does count
    T.addRun('ci', { slot: d.slot, at: iso(Date.now() - 10000) });
    assert.equal(T.dueOf('ci').due, false, 'the counted line records the slot');
  } finally { T.done(); }
});

test('A9: a slot recorded twice counts once: the next slot follows the first result', () => {
  const T = setup('twice', { ci: check({ every: '1h' }) });
  try {
    const first = Date.now() - 61 * 60000;
    T.addRun('ci', { slot: iso(first - 3600000), at: iso(first) });
    T.addRun('ci', { slot: iso(first - 3600000), at: iso(Date.now() - 10 * 60000), status: 'fail' });
    const d = T.dueOf('ci');
    assert.equal(d.due, true, JSON.stringify(d));
    assert.equal(Math.round(Date.parse(d.next) / 1000), Math.round((first + 3600000) / 1000));
  } finally { T.done(); }
});

test("A19: recurring run <name> --draft runs the entry from this checkout's file, not main's, and logs nothing", () => {
  const T = setup('draft', { dr: check({ run: 'echo from-main' }) });
  try {
    write(path.join(T.old, JOBS), `${JSON.stringify({ dr: check({ run: 'echo from-draft' }) }, null, 2)}\n`);
    const before = T.allLines().length;
    const r = T.dt(['recurring', 'run', 'dr', '--draft']);
    assert.equal(r.status, 0, r.text);
    assert.match(r.out, /from-draft/);
    assert.doesNotMatch(r.out, /from-main/);
    assert.match(r.out, /pass/);
    assert.equal(T.allLines().length, before, 'a draft logs nothing');
    assert.equal(T.runs('dr').length, 0);
    assert.notEqual(T.dt(['recurring', 'run', 'nope', '--draft']).status, 0);
  } finally { T.done(); }
});

test('A20: due times come from the log alone; checks run while Upkeep is drained or parked; fleet status knows run/recurring/ and a live lock', async () => {
  const T = setup('portable', { ci: check({ every: '1h', run: 'echo ok' }), dd: check({ every: '1d' }) });
  try {
    // (i) run once, then delete run/recurring/: the schedule is unchanged
    T.addRun('dd', { slot: iso(Date.now() - 1000), at: iso(Date.now() - 1000) });
    assert.equal((await T.runner().done).code, 0);
    assert.equal(T.runs('ci').length, 1);
    const before = T.due().checks;
    fs.rmSync(path.join(T.old, RUN, 'recurring'), { recursive: true, force: true });
    assert.deepEqual(T.due().checks, before);
    // (iii) run/recurring/ present (with a tail in it): a fresh fleet status names no loose file for it
    fs.mkdirSync(path.join(T.old, RUN, 'recurring', 'ci'), { recursive: true });
    fs.writeFileSync(path.join(T.old, RUN, 'recurring', 'ci', 'x.txt'), 'tail\n');
    const fsj = () => { const r = T.dt(['fleet', 'status', '--json', '--no-fetch']); return JSON.parse(r.out); };
    const blockers = () => fsj().blockers.join('\n');
    assert.doesNotMatch(blockers(), /didn't make[^\n]*recurring/);
    const holder = T.sleeper();
    T.putLock({ pid: holder, start: iso(Date.now()), budget_s: 600, checks: ['ci'], current: { name: 'ci', slot: iso(Date.now()) } });
    assert.match(blockers(), /recurring check is running/);
    assert.doesNotMatch(blockers(), /didn't make[^\n]*recurring/);
    fs.rmSync(T.lockFile);
    assert.doesNotMatch(blockers(), /recurring check is running/);
    // (ii) Upkeep drained, then parked: a due check still runs
    for (const [mode, extra] of [['drain', []], ['park', ['--reason', 'a test']]]) {
      // only a fleet move holds Upkeep (it is never paused, the owner's 2026-11-30 ruling)
      T.ok(T.old, ['fleet', mode, '--move', '--owner', ...extra], {});
      const n = T.runs('ci').length;
      // a slot above every earlier one, started two hours back: the next slot is an hour ago, so due
      T.addRun('ci', { slot: iso(Date.now()), at: iso(Date.now() - 2 * 3600000) });
      const d = T.dueOf('ci');
      assert.equal(d.due, true, JSON.stringify(d));
      assert.equal((await T.runner().done).code, 0);
      assert.equal(T.runs('ci').length, n + 2, `a check ran while Upkeep is ${mode}ed`);
      T.ok(T.old, ['fleet', 'resume', '--owner'], {});
    }
  } finally { T.done(); }
});

test('A21: supervisor.md documents checks: what runs, when and where, the lock, and where output goes', () => {
  const md = cliRead(fs.readFileSync, fs, path.join(kit, 'process', 'supervisor.md'), 'utf8');
  const i = md.indexOf('\n## Recurring jobs');
  assert.ok(i >= 0);
  const j = md.indexOf('\n## ', i + 5);
  const sec = md.slice(i, j < 0 ? undefined : j);
  for (const phrase of ['recurring run --due', 'run/recurring/.lock', 'unseeded', 'detached checkout of main', 'timeout_s', 'run/recurring/<name>/', "whatever Upkeep's hold", 'recurring run <name> --draft', 'recurring due', 'only looking', 'OD1']) assert.ok(sec.includes(phrase), `Recurring jobs names ${phrase}`);
});

test('A9b: a run starts seconds before its line: the next unanchored slot follows the start', () => {
  const T = setup('start', { ci: check({ every: '1h' }) });
  try {
    const at = Date.now() - 50 * 60000;
    T.addRun('ci', { slot: iso(at - 2 * 3600000), at: iso(at), seconds: 600 });
    const d = T.dueOf('ci');
    assert.equal(Math.round(Date.parse(d.next) / 1000), Math.round((at - 600000 + 3600000) / 1000), JSON.stringify(d));
    assert.equal(d.due, true, 'started 60 min ago, so due');
  } finally { T.done(); }
});

test('A13b: a broken jobs file on main runs nothing, and recurring due says why', async () => {
  const T = setup('broken', { ci: check(), bad: { kind: 'check', title: 'Bad', what: 'no command', every: '1d' } });
  try {
    const d = T.dt(['recurring', 'due', '--json']);
    assert.equal(d.status, 1, d.text);
    assert.match(d.text, /recurring\.json/);
    const r = await T.runner().done;
    assert.equal(r.code, 0, `${r.out}${r.err}`);
    assert.match(r.err, /recurring\.json/);
    assert.equal(T.runs().length, 0);
  } finally { T.done(); }
});

test('A16b: a job landed and then edited to another every through answered questions starts its schedule at the edit', () => {
  const R = registrySetup('rc-landed');
  try {
    const first = check({ every: '1d', run: 'echo one' });
    const edited = check({ every: '6h', run: 'echo one' });
    R.jobsChore('recurring', () => ({ ci: first }));
    const q1 = R.yes({ recurring: { ci: first } });
    assert.equal(R.merge('recurring', ['--approved', q1]).status, 0);
    try { R.g(['worktree', 'remove', '--force', path.join(R.old, '.worktrees', 'chore-recurring')]); } catch {}
    try { R.g(['branch', '-D', 'chore-recurring']); } catch {}
    R.jobsChore('recurring', () => ({ ci: edited }));
    const q2 = R.yes({ recurring: { ci: edited } });
    const m = R.merge('recurring', ['--approved', q2]);
    assert.equal(m.status, 0, m.text);
    const act = R.acts().find((a) => a.class === 'merge-chore' && a.approved_by === q2);
    const d = JSON.parse(R.ok(['recurring', 'due', '--json'])).checks.find((c) => c.name === 'ci');
    assert.equal(Math.round(Date.parse(d.start) / 1000), Math.round(Date.parse(act.created_at) / 1000), JSON.stringify(d));
  } finally { R.done(); }
});

test('A12b: output over 16 KB whose cut falls inside a secret keeps no part of it: the tail starts at a line break', async () => {
  const aws = 'wJalrXUtnFEMIKMDENGbPxRfiCYEXAMPLEKEYzzz';
  const tailLines = Array.from({ length: 160 }, (_, i) => `${`tail line ${i} `.padEnd(99, '.')}\n`).join('');
  assert.equal(tailLines.length, 16000);
  const secret = `AWS_SECRET_ACCESS_KEY=${aws}\n`;
  // the last 16384 bytes start 384 bytes before the tail: 30 bytes before the pad, inside the secret's value
  const pad = `${'p'.repeat(353)}\n`;
  const text = `${'head line\n'.repeat(50)}${secret}${pad}${tailLines}`;
  const cut = text.length - 16384;
  const at = text.indexOf(secret);
  assert.ok(cut > at + 22 && cut < at + secret.length - 1, 'the cut falls inside the value');
  const T = setup('cut', { big: check({ run: 'cat scripts/out.txt' }) }, { files: { 'scripts/out.txt': text } });
  try {
    const r = await T.runner().done;
    assert.equal(r.code, 0, `${r.out}${r.err}`);
    const dir = path.join(T.old, RUN, 'recurring', 'big');
    const [tail] = fs.readdirSync(dir).map((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8'));
    assert.ok(!tail.includes(aws.slice(-20)), `no part of the value: ${tail.slice(0, 120)}`);
    assert.ok(tail.startsWith('p') || tail.startsWith('tail line'), `the tail starts at a line: ${tail.slice(0, 60)}`);
    assert.ok(tail.includes('tail line 159'), "the output's end is kept");
  } finally { T.done(); }
});
