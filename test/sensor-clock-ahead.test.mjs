// A sensor polled while the clock ran ahead is polled again as soon as the clock is right (kit-1801).
// One poll with the clock 3 days ahead saves last_at, and a probe's own cursor, dated 3 days on; with the
// clock put right, sensorDue counts a last_at more than a minute after now as due, and pollProbe passes
// no ISO cursor dated more than a minute after now to the probe (the window a sensor with no cursor
// reads instead), so an event from the gap is read. A retry wait (next_at) set by a right clock, or by
// one a few seconds ahead (an NTP step back), still holds. A stream's listening time never goes below 0.
// The CLI's clock is moved by a preload (NODE_OPTIONS); a probe's own process keeps the real clock, as a
// production source does. No real-clock window is asserted: every wait compared is minutes long.
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratch, server, fixture } from './lib/sensor-trust-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

scratch('dt-sensor-clock-ahead-');
// this file's own folder, for what the probes record
const mine = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-sensor-clock-ahead-probes-'));
after(() => fs.rmSync(mine, { recursive: true, force: true }));
const DAY = 86400000;
// the CLI's clock moved by ms: Date.now() and new Date() with no argument; a parsed date is left as given
const shifted = (ms) => ({ NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(`const D = Date, o = ${ms}; globalThis.Date = new Proxy(D, { construct: (t, a, nt) => Reflect.construct(t, a.length ? a : [D.now() + o], nt), get: (t, k, r) => (k === 'now' ? () => D.now() + o : Reflect.get(t, k, r)) });`)}` });
const AHEAD = shifted(3 * DAY);
const polled = async (F, args, env = {}) => {
  const r = await F.dt(['sensor', 'poll', ...args, '--json'], env);
  assert.equal(r.status, 0, `sensor poll ${args.join(' ')}: ${r.stderr}`);
  return JSON.parse(r.stdout).polled.sort();
};
// a probe that prints nothing but what the test asks of it; `body` runs with since = DEVTEAM_SINCE
const probe = (body) => `import fs from 'node:fs';\nconst since = process.env.DEVTEAM_SINCE;\n${body}\n`;
const sinceLog = (name) => path.join(mine, `${name}-since.log`);
const record = (name) => `fs.appendFileSync(${JSON.stringify(sinceLog(name))}, since + '\\n');`;
const seen = (name) => cliRead(fs.readFileSync, fs, sinceLog(name), 'utf8').split('\n').filter(Boolean);

describe('sensor-clock-ahead', () => {
  test('C1 after one poll with the clock 3 days ahead, then the right clock, poll --due polls each kind again', async () => {
    const H = await server('c1');
    const F = fixture('c1', { sensors: { h: { kind: 'http', url: H.url, every_minutes: 10 }, p: { kind: 'probe', probe: 'sensors/p.mjs', every_minutes: 10 }, s: { kind: 'stream', probe: 'sensors/s.mjs', every_minutes: 10 } } },
      { 'docs/devteam/project/sensors/p.mjs': probe(''), 'docs/devteam/project/sensors/s.mjs': probe('') });
    assert.deepEqual(await polled(F, [], AHEAD), ['h', 'p', 's'], 'C1 control: the ahead poll polls all three');
    for (const n of ['h', 'p', 's']) assert.ok(Date.parse(F.state(n).last_at) > Date.now() + 2 * DAY, `C1 control: ${n}'s last_at is dated ahead: ${F.state(n).last_at}`);
    assert.deepEqual(await polled(F, ['--due']), ['h', 'p', 's'], 'C1a: with the clock right, poll --due polls the http, probe and stream sensors again');
    for (const n of ['h', 'p', 's']) assert.ok(Date.parse(F.state(n).last_at) <= Date.now(), `C1b: ${n}'s last_at is the right clock's now: ${F.state(n).last_at}`);
    assert.deepEqual(await polled(F, ['--due']), [], 'C1c: polled on the right clock, none is due again at once');
  });

  test('C1d a probe that failed on the poll ahead is due once the clock is right; an unreadable last_at is due', async () => {
    const F = fixture('c1d', { sensors: { x: { kind: 'probe', probe: 'sensors/x.mjs', every_minutes: 10 }, u: { kind: 'probe', probe: 'sensors/u.mjs', every_minutes: 10 } } },
      { 'docs/devteam/project/sensors/x.mjs': probe('process.exit(1);'), 'docs/devteam/project/sensors/u.mjs': probe('') });
    assert.deepEqual(await polled(F, ['--name', 'x'], AHEAD), ['x'], 'C1d control: x fails with the clock 3 days ahead');
    assert.ok(Date.parse(F.state('x').next_at) > Date.now() + 2 * DAY, `C1d control: its retry wait is dated ahead too: ${F.state('x').next_at}`);
    assert.deepEqual(await polled(F, ['--due', '--name', 'x']), ['x'], 'C1d: with the clock right, a probe whose retry wait was set ahead is polled again');
    assert.deepEqual(await polled(F, ['--name', 'u']), ['u'], 'C1e control: u polled on the right clock');
    const file = path.join(F.dir('u'), 'state.json');
    fs.writeFileSync(file, JSON.stringify({ ...F.state('u'), last_at: 'not a time' }));
    assert.deepEqual(await polled(F, ['--due', '--name', 'u']), ['u'], 'C1e: a last_at that cannot be read is due');
  });

  test('C2 an event from the gap is read: a cursor dated ahead is not passed to the probe; an opaque cursor is', async () => {
    // k: the kit's own cursor (the probe prints none); q: the probe's own ISO cursor, from its own clock
    // file, ahead for the first poll; o: an opaque cursor, which has no date to read
    const qClock = path.join(mine, 'q-clock');
    fs.writeFileSync(qClock, new Date(Date.now() + 3 * DAY).toISOString());
    const gap = (fp) => `const e = new Date(Date.now() - 1000).toISOString();\nif (!since || e > since) console.log(JSON.stringify({ kind: 'exception', fingerprint: '${fp}', class: 'Gap', level: 'error', count: 1, at: e }));`;
    const F = fixture('c2', { sensors: { k: { kind: 'probe', probe: 'sensors/k.mjs' }, q: { kind: 'probe', probe: 'sensors/q.mjs' }, o: { kind: 'probe', probe: 'sensors/o.mjs' } } }, {
      'docs/devteam/project/sensors/k.mjs': probe(`${record('k')}\nif (fs.existsSync(${JSON.stringify(`${sinceLog('k')}.go`)})) { ${gap('gap-k')} }`),
      'docs/devteam/project/sensors/q.mjs': probe(`${record('q')}\nif (fs.existsSync(${JSON.stringify(`${sinceLog('q')}.go`)})) { ${gap('gap-q')} }\nconsole.log(JSON.stringify({ cursor: fs.readFileSync(${JSON.stringify(qClock)}, 'utf8') }));`),
      'docs/devteam/project/sensors/o.mjs': probe(`${record('o')}\nconsole.log(JSON.stringify({ cursor: 'page-42' }));`),
    });
    assert.deepEqual(await polled(F, [], AHEAD), ['k', 'o', 'q'], 'C2 control: the ahead poll');
    assert.ok(Date.parse(F.state('k').cursor) > Date.now() + 2 * DAY && Date.parse(F.state('q').cursor) > Date.now() + 2 * DAY, `C2 control: both cursors dated ahead: ${F.state('k').cursor} ${F.state('q').cursor}`);
    // the clock is right; an event happens now, between the right time and the cursor's
    fs.writeFileSync(qClock, new Date().toISOString());
    fs.writeFileSync(`${sinceLog('k')}.go`, '');
    fs.writeFileSync(`${sinceLog('q')}.go`, '');
    await polled(F, ['--name', 'k']);
    await polled(F, ['--name', 'q']);
    await polled(F, ['--name', 'o']);
    assert.equal(F.state('k').last.events, 1, `C2a: the kit's own cursor dated ahead: the gap's event is read (since ${seen('k').at(-1)})`);
    assert.ok(Date.parse(seen('k').at(-1)) <= Date.now(), `C2b: and the probe was asked from a time not after now: ${seen('k').at(-1)}`);
    assert.equal(F.state('q').last.events, 1, `C2c: a probe's own ISO cursor dated ahead: the gap's event is read (since ${seen('q').at(-1)})`);
    assert.equal(seen('o').at(-1), 'page-42', 'C2d: an opaque cursor is passed back as the probe printed it');
  });

  test('C3a a retry wait (next_at) set by a right clock still holds', async () => {
    const F = fixture('c3a', { sensors: { f: { kind: 'probe', probe: 'sensors/f.mjs' } } }, { 'docs/devteam/project/sensors/f.mjs': probe('process.exit(1);') });
    assert.deepEqual(await polled(F, ['--name', 'f']), ['f'], 'C3a control: f fails on the right clock');
    assert.ok(Date.parse(F.state('f').next_at) > Date.now(), `C3a control: f waits to retry: ${F.state('f').next_at}`);
    assert.deepEqual(await polled(F, ['--due', '--name', 'f']), [], 'C3a: a retry wait set by a right clock holds: f is not polled before it ends');
  });

  test('C3b a retry wait set by a clock under a minute ahead (an NTP step back) still holds', async () => {
    const F = fixture('c3b', { sensors: { g: { kind: 'probe', probe: 'sensors/g.mjs' } } }, { 'docs/devteam/project/sensors/g.mjs': probe('process.exit(1);') });
    assert.deepEqual(await polled(F, ['--name', 'g'], shifted(55000)), ['g'], 'C3b control: g fails with the clock 55 s ahead');
    // right after its poll: on the no-slack mutation its last_at is still ahead (55 s less one CLI run)
    assert.deepEqual(await polled(F, ['--due', '--name', 'g']), [], 'C3b: a retry wait set by a clock 55 s ahead holds too: g is not polled before it ends');
  });

  test('C4 a stream polled on the right clock after one polled ahead counts no negative listening time', async () => {
    const F = fixture('c4', { sensors: { s: { kind: 'stream', probe: 'sensors/s.mjs' } } }, { 'docs/devteam/project/sensors/s.mjs': probe('') });
    await polled(F, [], AHEAD);
    // a collector that is alive: this process's pid, its beat fresh
    fs.mkdirSync(F.dir('s'), { recursive: true });
    fs.writeFileSync(path.join(F.dir('s'), 'stream.pid'), `${process.pid}\n`);
    fs.writeFileSync(path.join(F.dir('s'), 'stream.alive'), `${new Date().toISOString()}\n`);
    await polled(F, ['--name', 's']);
    const day = F.state('s').days[new Date().toISOString().slice(0, 10)];
    assert.ok(day.runs === 1 && day.listen_ms >= 0, `C4a: the right clock's day counts no negative listening time: ${JSON.stringify(day)}`);
  });
});
