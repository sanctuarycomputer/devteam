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

const iso = (ms) => new Date(ms).toISOString();
const note = (F, what, at) => F.logLine('supervisor', { type: 'act', class: 'worker-slots', what, refs: [], reversible: true }, at);
const relaunchedLines = (F) => json(F.run(['log', '--type', 'observation', '--json']).stdout).filter((o) => o.kind === 'session-relaunched');

// A machine that restarted (no tmux server: the session is missing), the worker launched before it,
// the log as each test sets it; one tick relaunches the worker and writes the observation.
async function afterRestart(name, { launchAt, lines = [], started }) {
  const F = fixture(name);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-tmux-down-'));
  try {
    F.worker(`demo-11-${name}`, { at: iso(launchAt) });
    for (const [what, at] of lines) note(F, what, iso(at));
    const env = { ...OFF, TMUX_TMPDIR: dir, ...(started === undefined ? {} : { DEVTEAM_MACHINE_STARTED: started }) };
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
