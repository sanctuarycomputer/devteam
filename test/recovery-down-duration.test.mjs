// kit-1082: the restart observation recovery writes (session-relaunched, when a session's window is
// gone after the machine stopped) carries how long the fleet was down: from the last log line before
// the machine started to the first after, with how it was computed; unknown when it can't be told.
// DEVTEAM_MACHINE_STARTED is a test's stand-in for when the machine started, as DEVTEAM_MACHINE_EPOCH
// is for which boot this is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hasTmux, json, until } from './lib/kit.mjs';
import { fixture, OFF, UNDER } from './lib/recovery-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const iso = (ms) => new Date(ms).toISOString();
const note = (F, what, at) => F.logLine('supervisor', { type: 'act', class: 'worker-slots', what, refs: [], reversible: true }, at);
const relaunchedLines = (F) => json(F.run(['log', '--type', 'observation', '--json']).stdout).filter((o) => o.kind === 'session-relaunched');

// A machine that restarted (no tmux server: the session is missing), the worker launched before it,
// the log as each test sets it; one tick relaunches the worker and writes the observation.
async function afterRestart(name, { launchAt, lines = [], started, reads }) {
  const F = fixture(name);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-tmux-down-'));
  try {
    F.worker(`demo-11-${name}`, { at: iso(launchAt) });
    for (const [what, at] of lines) note(F, what, iso(at));
    const env = { ...OFF, TMUX_TMPDIR: dir, ...(started === undefined ? {} : { DEVTEAM_MACHINE_STARTED: started }), ...(reads === undefined ? {} : { DEVTEAM_MACHINE_START_READS: JSON.stringify(reads) }) };
    assert.match(F.tick(env), new RegExp(`relaunched demo-11-${name}`));
    await until(() => F.relaunched().length === 1, 'resumed');
    const obs = relaunchedLines(F);
    assert.equal(obs.length, 1, JSON.stringify(obs));
    return obs[0];
  } finally {
    spawnSync('tmux', ['kill-server'], { env: { ...process.env, TMUX_TMPDIR: dir } });
    fs.rmSync(dir, { recursive: true, force: true });
    F.done();
  }
}

const H = 3600000;

test('C1: a fake gap of 90 minutes around the restart is the down time, in seconds, with how it was computed', { skip: !hasTmux }, async () => {
  const t0 = Date.now();
  const last = t0 - 2 * H;
  const started = t0 - H;
  const first = t0 - H / 2;
  const o = await afterRestart('gap', { launchAt: t0 - 3 * H, lines: [['the last line before the restart', last], ['the first line after it', first]], started: iso(started) });
  assert.deepEqual(o.measure, { value: 5400, unit: 's' }, `the down time: ${JSON.stringify(o)}`);
  assert.ok(o.detail.includes(`down 5400 s: from the last log line before this machine started (${iso(last)}) to the first after it (${iso(first)}); the machine started at ${iso(started)}, by DEVTEAM_MACHINE_STARTED`), o.detail);
});

test('C2: a machine start that cannot be read is written as unknown, with no measure', { skip: !hasTmux }, async () => {
  const t0 = Date.now();
  const o = await afterRestart('unread', { launchAt: t0 - 3 * H, lines: [['before', t0 - 2 * H], ['after', t0 - H / 2]], started: 'not a time' });
  assert.equal(o.measure, undefined, `no guess: ${JSON.stringify(o)}`);
  assert.ok(o.detail.includes("the fleet's down time is unknown: this machine's start time is unreadable"), o.detail);
});

test('C3: a machine that did not restart since the session was launched gives unknown, never a guess', { skip: !hasTmux }, async () => {
  const t0 = Date.now();
  // a line before that old start too, so a build without the guard would write a number, not unknown
  const o = await afterRestart('norestart', { launchAt: t0 - 3 * H, lines: [['older still', t0 - 5 * H], ['before', t0 - 2 * H], ['after', t0 - H / 2]], started: iso(t0 - 4 * H) });
  assert.equal(o.measure, undefined, `no guess: ${JSON.stringify(o)}`);
  assert.ok(o.detail.includes(`the fleet's down time is unknown: this machine started at ${iso(t0 - 4 * H)}, before the session's launch (${iso(t0 - 3 * H)}), so no restart since took its window`), o.detail);
});

test('C4: a machine start dated in the future gives unknown', { skip: !hasTmux }, async () => {
  const t0 = Date.now();
  const o = await afterRestart('future', { launchAt: t0 - 3 * H, lines: [['before', t0 - 2 * H]], started: iso(t0 + 24 * H) });
  assert.equal(o.measure, undefined, `no guess: ${JSON.stringify(o)}`);
  assert.ok(o.detail.includes("the fleet's down time is unknown: this machine's start is dated in the future"), o.detail);
});

test('C5: one restart whose relaunches take two ticks (a planner among them), with no line after the start before the first, gets one reading on every line', { skip: !hasTmux }, async () => {
  const F = fixture('twoticks');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-tmux-down-'));
  try {
    const t0 = Date.now();
    // launched in this order, so the first tick brings back a, b and the planner (third, after two relaunch lines)
    F.worker('demo-21-a', { at: iso(t0 - 3 * H) });
    F.worker('demo-22-b', { at: iso(t0 - 3 * H) });
    F.planner('p5', { at: iso(t0 - 3 * H) });
    F.worker('demo-24-d', { at: iso(t0 - 3 * H) });
    // the machine starts after every line the fixture wrote (its ticket and phase lines are dated now),
    // over a second later so the gap rounds to a second or more: the first line after it is one the relaunch writes
    const setUp = Date.now();
    await until(() => Date.now() > setUp + 1100, 'over a second past the fixture\'s lines');
    const started = iso(Date.now());
    await until(() => Date.now() > Date.parse(started) + 5, 'past the start');
    const env = { ...UNDER(F), TMUX_TMPDIR: dir, DEVTEAM_MACHINE_STARTED: started };
    F.tick(env);
    assert.equal(relaunchedLines(F).length, 3, 'three a tick');
    F.tick(env);
    const obs = relaunchedLines(F);
    assert.equal(obs.length, 4, JSON.stringify(obs.map((o) => o.subject)));
    const values = new Set(obs.map((o) => JSON.stringify(o.measure)));
    const clauses = new Set(obs.map((o) => o.detail.slice(o.detail.indexOf('; down '))));
    assert.ok(obs.every((o) => o.measure && o.measure.unit === 's' && o.measure.value > 0), `each has a down time: ${obs.map((o) => `${o.subject} ${o.detail.slice(o.detail.indexOf(';'))}`).join(' | ')}`);
    assert.equal(values.size, 1, `one reading for the one restart, across both ticks: ${[...values]}`);
    assert.equal(clauses.size, 1, `one clause: ${[...clauses].join(' | ')}`);
  } finally {
    spawnSync('tmux', ['kill-server'], { env: { ...process.env, TMUX_TMPDIR: dir } });
    fs.rmSync(dir, { recursive: true, force: true });
    F.done();
  }
});

test('C7: with no stand-in, the start is read from the OS and named, and a launch long before it gives a down time', { skip: !hasTmux }, async () => {
  const t0 = Date.now();
  // launched 400 days ago: any machine or container now running started after that
  const o = await afterRestart('realstart', { launchAt: t0 - 400 * 24 * H, lines: [['long before', t0 - 399 * 24 * H]] });
  assert.match(o.detail, /; down \d+ s: from the last log line before this machine started \(.+\) to the first after it \(.+\); the machine started at .+, by (the kernel's boot time and init's start|ps, of init)$/, o.detail);
  assert.equal(o.measure?.unit, 's', JSON.stringify(o));
  const started = Date.parse(/the machine started at (\S+),/.exec(o.detail)[1]);
  assert.ok(started > t0 - 400 * 24 * H && started <= Date.now(), `a start between the launch and now: ${o.detail}`);
});

// kit-1089: on Linux the start is the kernel's boot time plus init's start ticks over getconf CLK_TCK.
// DEVTEAM_MACHINE_START_READS stands in for those two reads ({"init": ticks, "hz": CLK_TCK}, null for a
// read that failed), so a test can make one fail: a failed read is unknown, never 0 (a guess: the host's boot).
const linux = process.platform === 'linux';
const btimeMs = () => Number(/^btime (\d+)$/m.exec(cliRead(fs.readFileSync, fs, '/proc/stat', 'utf8'))[1]) * 1000;
// the start a line names by the Linux reads, or null when it names none
const namedStart = (detail) => { const m = /; the machine started at (\S+), by the kernel's boot time and init's start$/.exec(detail); return m ? Date.parse(m[1]) : null; };
// the test and the tick each read btime, and a clock step between the two moves it by whole seconds
const near = (at, want) => at !== null && Math.abs(at - want) <= 1000;

test('C8: init\'s start that cannot be read gives unknown, never the boot time alone', { skip: !hasTmux || !linux }, async () => {
  const t0 = Date.now();
  const o = await afterRestart('noinit', { launchAt: t0 - 3 * H, lines: [['before', t0 - 2 * H], ['after', t0 - H / 2]], reads: { init: null } });
  assert.ok(o.detail.includes("the fleet's down time is unknown: this machine's start time is unreadable"), `unknown, not guessed: ${o.detail}`);
  assert.equal(o.measure, undefined, `no guess: ${JSON.stringify(o)}`);
});

test('C9: a CLK_TCK that cannot be read gives unknown, never a guessed rate', { skip: !hasTmux || !linux }, async () => {
  const t0 = Date.now();
  const o = await afterRestart('nohz', { launchAt: t0 - 3 * H, lines: [['before', t0 - 2 * H], ['after', t0 - H / 2]], reads: { hz: null } });
  assert.ok(o.detail.includes("the fleet's down time is unknown: this machine's start time is unreadable"), `unknown, not guessed: ${o.detail}`);
  assert.equal(o.measure, undefined, `no guess: ${JSON.stringify(o)}`);
});

test('C10: the two reads stood in place the start at boot time plus ticks over the rate', { skip: !hasTmux || !linux }, async () => {
  const t0 = Date.now();
  const boot = btimeMs();
  // ticks at 100 Hz that put the start halfway from the host's boot to now: a CI runner booted
  // minutes ago, so a start an hour back would be before its boot (negative ticks, unreadable)
  const ticks = Math.round((t0 - boot) / 2 / 10);
  const started = boot + ticks * 10;
  // the launch, then a line before the start and one after it (before now), each D apart
  const D = Math.floor((t0 - started) / 2);
  const before = started - D;
  const after = started + D;
  const o = await afterRestart('stood', { launchAt: started - 2 * D, lines: [['before', before], ['after', after]], reads: { init: String(ticks), hz: '100' } });
  assert.ok(near(namedStart(o.detail), started), `the stood-in reads, a start within 1 s of ${iso(started)}: ${o.detail}`);
  assert.equal(o.measure?.value, Math.round((after - before) / 1000), JSON.stringify(o));
});

test('C11: with nothing stood in, the start is the boot time plus init\'s own start ticks over this machine\'s rate', { skip: !hasTmux || !linux }, async () => {
  const t0 = Date.now();
  const stat = cliRead(fs.readFileSync, fs, '/proc/1/stat', 'utf8');
  const ticks = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]);
  const hz = Number(spawnSync('getconf', ['CLK_TCK'], { encoding: 'utf8' }).stdout.trim());
  const started = Math.round(btimeMs() + (ticks / hz) * 1000);
  const o = await afterRestart('ownreads', { launchAt: t0 - 400 * 24 * H, lines: [['long before', t0 - 399 * 24 * H]] });
  assert.ok(near(namedStart(o.detail), started), `this machine's own reads, a start within 1 s of ${iso(started)}: ${o.detail}`);
});

// kit-1091: a negative init start tick count is a garbled read, not a start before the host's boot.
test('C12: a negative init start tick count gives unknown, never a start before the boot', { skip: !hasTmux || !linux }, async () => {
  const t0 = Date.now();
  const boot = btimeMs();
  // -100 ticks at 100 Hz would put the start 1 s before the host's boot. The launch and the line
  // before are earlier still, and the line after is since the boot, so a build that took those ticks
  // would write a down time: the guard alone keeps this unknown.
  const o = await afterRestart('negticks', { launchAt: boot - 2 * H, lines: [['before', boot - H], ['after', t0 - 1000]], reads: { init: '-100', hz: '100' } });
  assert.ok(o.detail.includes("the fleet's down time is unknown: this machine's start time is unreadable"), `unknown, not guessed: ${o.detail}`);
  assert.equal(o.measure, undefined, `no guess: ${JSON.stringify(o)}`);
});
