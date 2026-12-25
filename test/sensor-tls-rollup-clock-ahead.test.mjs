// What a sensor saved while the clock ran ahead doesn't hold it back once the clock is right (kit-1928,
// after kit-1801's due time and cursor): the TLS check's time, the day rolled up last and the rollups
// written early, a fingerprint's last_seen, seen_at and returned, and the samples the slow p95 reads. Each counts
// only when it is not more than a minute after now, the slack kit-1801 gives a small step of the clock.
// The CLI's clock is moved by a preload (NODE_OPTIONS); a probe's own process keeps the real clock. No
// real-clock window is asserted: every wait compared is most of a minute or more.
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratch, server, closedPort, fixture } from './lib/sensor-trust-fixture.mjs';

scratch('dt-sensor-tls-rollup-');
// this file's own folder, for what the probes print
const mine = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-sensor-tls-rollup-probes-'));
after(() => fs.rmSync(mine, { recursive: true, force: true }));
const HOUR = 3600000, DAY = 24 * HOUR;
const iso = (ms) => new Date(ms).toISOString();
const dayOf = (ms) => iso(ms).slice(0, 10);
// the CLI's clock moved by ms: Date.now() and new Date() with no argument; a parsed date is left as given
const shifted = (ms) => ({ NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(`const D = Date, o = ${ms}; globalThis.Date = new Proxy(D, { construct: (t, a, nt) => Reflect.construct(t, a.length ? a : [D.now() + o], nt), get: (t, k, r) => (k === 'now' ? () => D.now() + o : Reflect.get(t, k, r)) });`)}` });
const polled = async (F, name, ms = 0) => {
  const r = await F.dt(['sensor', 'poll', '--name', name, '--json'], ms ? shifted(ms) : {});
  assert.equal(r.status, 0, `sensor poll ${name}: ${r.stderr}`);
};
const edit = (F, name, fields) => { fs.mkdirSync(F.dir(name), { recursive: true }); const f = path.join(F.dir(name), 'state.json'); fs.writeFileSync(f, JSON.stringify({ ...(fs.existsSync(f) ? F.state(name) : {}), ...fields })); };
const put = (F, name, file, text) => { fs.mkdirSync(F.dir(name), { recursive: true }); fs.writeFileSync(path.join(F.dir(name), file), text); };
// the shift that puts the CLI's clock at a time, asked at each poll: the rollup tests run from noon UTC, so
// none crosses midnight on its own
const at = (ms) => ms - Date.now();
const NOON = Date.parse(`${dayOf(Date.now())}T12:00:00.000Z`);
const rollups = (F, name) => F.kinds(name, 'reading').map((o) => ({ day: o.source_key.split(':').at(-1), detail: o.detail }));
// a probe that prints what its own file says now
const said = (name) => path.join(mine, `${name}.jsonl`);
const say = (name, ...events) => fs.writeFileSync(said(name), events.map((e) => `${JSON.stringify(e)}\n`).join(''));
const printer = (name) => `import fs from 'node:fs';\nprocess.stdout.write(fs.readFileSync(${JSON.stringify(said(name))}, 'utf8'));\n`;
const boom = (count = 1) => ({ kind: 'exception', fingerprint: 'boom', class: 'Boom', level: 'error', count });
const fingerprint = (F, name) => JSON.parse(fs.readFileSync(path.join(F.dir(name), 'fingerprints.json'), 'utf8'))['exception:boom'];
// every hour heard from 30 days back to 30 on, so a return's or a spike's quiet hours are heard ones
const heard = () => JSON.stringify(Object.fromEntries([...Array(60 * 24)].map((_, i) => [iso(Date.now() + (i - 30 * 24) * HOUR).slice(0, 13), true])));

// each test has its own project and waits on its own CLI runs, so a few run at once
describe('sensor-tls-rollup-clock-ahead', { concurrency: 4 }, () => {
  test('T1 a tls_at dated a day ahead: the TLS check runs on the next poll with the clock right', async () => {
    // nothing listens there: a check that runs gets no certificate, so it clears the tls_days set by hand
    const F = fixture('t1', { sensors: { w: { kind: 'http', url: `https://127.0.0.1:${await closedPort()}/` } } });
    await polled(F, 'w', DAY);
    assert.ok(Date.parse(F.state('w').tls_at) > Date.now() + DAY / 2, `T1 control: tls_at is dated ahead: ${F.state('w').tls_at}`);
    edit(F, 'w', { tls_days: 5 });
    await polled(F, 'w');
    assert.equal(F.state('w').tls_days, null, 'T1a: with the clock right, the TLS check runs');
    assert.ok(Date.parse(F.state('w').tls_at) <= Date.now(), `T1b: and tls_at is the right clock's now: ${F.state('w').tls_at}`);
  });

  test('T2 a tls_at that is not ahead keeps the hourly check; one under a minute ahead does too; an unreadable one is checked', async () => {
    const F = fixture('t2', { sensors: { w: { kind: 'http', url: `https://127.0.0.1:${await closedPort()}/` } } });
    const after = async (tls_at) => { edit(F, 'w', { tls_days: 5, tls_at }); await polled(F, 'w'); return F.state('w').tls_days; };
    assert.equal(await after(iso(Date.now() - 10 * 60000)), 5, 'T2a: checked 10 minutes ago: not checked again');
    assert.equal(await after(iso(Date.now() + 55000)), 5, 'T2b: checked by a clock 55 s ahead: not checked again');
    assert.equal(await after(iso(Date.now() - 1.5 * HOUR)), null, 'T2c: checked 90 minutes ago: checked again');
    assert.equal(await after('not a time'), null, 'T2d: a tls_at that cannot be read: checked again');
  });

  test('T3 a tls_at 5 minutes ahead is checked again', async () => {
    const F = fixture('t3', { sensors: { w: { kind: 'http', url: `https://127.0.0.1:${await closedPort()}/` } } });
    edit(F, 'w', { tls_days: 5, tls_at: iso(Date.now() + 5 * 60000) });
    await polled(F, 'w');
    assert.equal(F.state('w').tls_days, null, 'T3a: checked by a clock 5 minutes ahead: checked again');
  });

  test('R1 a rollup_day dated ahead: the next poll rolls up the real days not rolled up, in order, and no later one', async () => {
    const H = await server('r1');
    const F = fixture('r1', { sensors: { h: { kind: 'http', url: H.url } } });
    // two finished days with a check each and no rollup; a clock a day ahead saved today as rolled up
    put(F, 'h', 'samples.jsonl', [2, 1].map((n) => `${JSON.stringify({ at: iso(NOON - n * DAY), ok: true, ms: 5 })}\n`).join(''));
    edit(F, 'h', { state: 'up', rollup_day: dayOf(NOON) });
    await polled(F, 'h', at(NOON));
    assert.deepEqual(rollups(F, 'h').map((x) => x.day), [dayOf(NOON - 2 * DAY), dayOf(NOON - DAY)], 'R1a: the real days are rolled up, in order, and today is not');
    assert.equal(F.state('h').rollup_day, dayOf(NOON - DAY), 'R1b: and rollup_day is yesterday');
    edit(F, 'h', { rollup_day: dayOf(NOON) });
    await polled(F, 'h', at(NOON));
    assert.equal(rollups(F, 'h').length, 2, 'R1c: a day a right clock rolled up is not rolled up again');
  });

  test('R2 a day rolled up early by a clock two days ahead is rolled up again once it is over', async () => {
    const H = await server('r2');
    const F = fixture('r2', { sensors: { h: { kind: 'http', url: H.url }, s: { kind: 'stream', probe: 'sensors/s.mjs' } } }, { 'docs/devteam/project/sensors/s.mjs': '' });
    const today = dayOf(NOON), tomorrow = dayOf(NOON + DAY), midnight = NOON + DAY / 2;
    const both = async (ms) => { for (const n of ['h', 's']) await polled(F, n, at(ms)); };
    await both(NOON);
    await both(NOON + 2 * DAY);
    assert.deepEqual(rollups(F, 'h').map((x) => x.day), [today], 'R2 control: the poll ahead rolled up today, not over yet');
    assert.deepEqual(rollups(F, 's').map((x) => x.day), [today, tomorrow], "R2 control: and a stream's tomorrow too");
    await both(NOON);
    assert.equal(rollups(F, 'h').length + rollups(F, 's').length, 3, 'R2a: the clock right the same day, none is rolled up: today is not over');
    await both(midnight + 5 * 60000);
    assert.match(rollups(F, 'h')[1]?.detail ?? 'no second rollup', new RegExp(`^${today} \\(UTC\\): up 100% of 2 checks`), 'R2b: today is rolled up again once it is over, with all its checks');
    await polled(F, 's', at(midnight + DAY + 5 * 60000));
    assert.deepEqual(rollups(F, 's').slice(2).map((x) => x.day), [today, tomorrow], "R2c: and a stream's today and tomorrow, each once it is over, in order");
  });

  test('R3 a clock an hour ahead that passes its own midnight: the day it rolled up early is rolled up again once it is over', async () => {
    const H = await server('r3');
    const F = fixture('r3', { sensors: { h: { kind: 'http', url: H.url } } });
    const today = dayOf(NOON), midnight = NOON + DAY / 2;
    await polled(F, 'h', at(NOON));
    await polled(F, 'h', at(midnight + 2 * 60000));
    assert.deepEqual(rollups(F, 'h').map((x) => x.day), [today], 'R3 control: the clock ahead rolls up today, two minutes into its tomorrow');
    await polled(F, 'h', at(midnight - 30 * 60000));
    await polled(F, 'h', at(midnight + 4 * 60000));
    assert.match(rollups(F, 'h')[1]?.detail ?? 'no second rollup', new RegExp(`^${today} \\(UTC\\): up 100% of 2 checks`), 'R3a: rolled up again by a right clock past the early line\'s own time');
  });

  test('R4 sensor poll --rollup-day rolls up a day a clock ahead rolled up early once more, after it is over', async () => {
    const H = await server('r4');
    const F = fixture('r4', { sensors: { h: { kind: 'http', url: H.url } } });
    const today = dayOf(NOON), midnight = NOON + DAY / 2;
    const asked = async (ms) => { const r = await F.dt(['sensor', 'poll', '--name', 'h', '--rollup-day', today, '--json'], shifted(at(ms))); assert.equal(r.status, 0, r.stderr); return rollups(F, 'h').length; };
    await polled(F, 'h', at(NOON));
    await polled(F, 'h', at(NOON + 2 * DAY));
    await polled(F, 'h', at(NOON));
    assert.equal(await asked(NOON), 1, 'R4a: asked before the day is over: no second rollup');
    assert.equal(await asked(midnight + 5 * 60000), 2, 'R4b: asked once it is over: rolled up again');
    assert.equal(await asked(midnight + 5 * 60000), 2, 'R4c: asked once more: not a third time');
  });

  test('P1 the slow p95 leaves out checks dated ahead, and keeps those under a minute ahead', async () => {
    const H = await server('p1');
    const slow = { kind: 'http', url: H.url, slo: { p95_ms: 60000 }, slow_after: 1 };
    const F = fixture('p1', { sensors: { a: slow, b: slow } });
    const checks = (ms) => [...Array(500)].map(() => `${JSON.stringify({ at: iso(ms), ok: true, ms: 90000 })}\n`).join('');
    put(F, 'a', 'samples.jsonl', checks(Date.now() + DAY));
    await polled(F, 'a');
    assert.deepEqual(F.kinds('a', 'slow').map((o) => o.detail), [], 'P1a: checks dated a day ahead are not the last hour\'s: no slow line');
    put(F, 'b', 'samples.jsonl', checks(Date.now() + 55000));
    await polled(F, 'b');
    assert.equal(F.kinds('b', 'slow').length, 1, 'P1b: checks dated 55 s ahead still count: a slow line');
  });

  test('S1 a fingerprint seen by a clock 3 days ahead: the next event moves last_seen, and a return is seen from there', async () => {
    const F = fixture('s1', { sensors: { p: { kind: 'probe', probe: 'sensors/p.mjs' } } }, { 'docs/devteam/project/sensors/p.mjs': printer('s1') });
    put(F, 'p', 'listened.json', heard());
    say('s1', boom());
    await polled(F, 'p', 3 * DAY);
    assert.ok(Date.parse(fingerprint(F, 'p').last_seen) > Date.now() + 2 * DAY, `S1 control: last_seen is dated ahead: ${fingerprint(F, 'p').last_seen}`);
    await polled(F, 'p');
    assert.ok(Date.parse(fingerprint(F, 'p').last_seen) <= Date.now(), `S1a: the next event, on the right clock, moves last_seen: ${fingerprint(F, 'p').last_seen}`);
    assert.equal(F.kinds('p', 'exception').length, 1, 'S1b: and is no return');
    await polled(F, 'p', 8 * DAY);
    assert.equal(F.kinds('p', 'exception').length, 2, 'S1c: back after 8 quiet days: a new episode');
  });

  test('S2 a fingerprint first counted by a clock 3 days ahead spikes from a day after the clock is right', async () => {
    const F = fixture('s2', { sensors: { p: { kind: 'probe', probe: 'sensors/p.mjs' } } }, { 'docs/devteam/project/sensors/p.mjs': printer('s2') });
    put(F, 'p', 'listened.json', heard());
    say('s2', boom());
    await polled(F, 'p', 3 * DAY);
    await polled(F, 'p');
    say('s2', boom(50));
    await polled(F, 'p', 2 * DAY);
    assert.equal(F.kinds('p', 'spike').length, 1, 'S2a: 50 events in an hour two days on: a spike');
  });

  test('S3 a last_seen and a seen_at under a minute ahead stay; a seen_at that cannot be read is set again', async () => {
    const F = fixture('s3', { sensors: { p: { kind: 'probe', probe: 'sensors/p.mjs' } } }, { 'docs/devteam/project/sensors/p.mjs': printer('s3') });
    say('s3', boom());
    await polled(F, 'p', 55000);
    const was = fingerprint(F, 'p');
    await polled(F, 'p');
    assert.equal(fingerprint(F, 'p').last_seen, was.last_seen, 'S3a: last_seen stays');
    assert.equal(fingerprint(F, 'p').seen_at, was.seen_at, 'S3b: seen_at stays');
    put(F, 'p', 'fingerprints.json', JSON.stringify({ 'exception:boom': { ...fingerprint(F, 'p'), seen_at: 'not a time' } }));
    await polled(F, 'p');
    assert.ok(Date.parse(fingerprint(F, 'p').seen_at) <= Date.now(), `S3c: a seen_at that cannot be read becomes this poll's time: ${fingerprint(F, 'p').seen_at}`);
  });

  test('S4 a return dated 3 days ahead: the events on the right clock count toward it', async () => {
    const F = fixture('s4', { sensors: { p: { kind: 'probe', probe: 'sensors/p.mjs', triage: { min_count: 2, quiet_days: 1 } } } }, { 'docs/devteam/project/sensors/p.mjs': printer('s4') });
    put(F, 'p', 'listened.json', heard());
    say('s4', boom(2));
    await polled(F, 'p');
    say('s4', boom());
    await polled(F, 'p', 3 * DAY);
    assert.ok(Date.parse(fingerprint(F, 'p').returned) > Date.now() + 2 * DAY, 'S4 control: a return dated ahead, one event short of its report');
    // a minute old when it is read: the return starts at the event's own time, not the poll's
    say('s4', { ...boom(), at: iso(Date.now() - 60000) });
    await polled(F, 'p');
    assert.equal(F.kinds('p', 'exception').length, 2, 'S4a: the next event, on the right clock, makes two: reported');
  });

  test('S5 a return dated under a minute ahead stays', async () => {
    const F = fixture('s5', { sensors: { p: { kind: 'probe', probe: 'sensors/p.mjs', triage: { min_count: 2, quiet_days: 1 } } } }, { 'docs/devteam/project/sensors/p.mjs': printer('s5') });
    put(F, 'p', 'listened.json', heard());
    say('s5', boom(2));
    await polled(F, 'p', -2 * DAY);
    say('s5', boom());
    await polled(F, 'p', 55000);
    const was = fingerprint(F, 'p').returned;
    assert.ok(Date.parse(was) > Date.now(), `S5 control: a return dated under a minute ahead: ${was}`);
    await polled(F, 'p');
    assert.equal(fingerprint(F, 'p').returned, was, 'S5a: returned stays');
  });

  test("S6 a last_seen 5 minutes ahead is replaced by the next event's time", async () => {
    const F = fixture('s6', { sensors: { p: { kind: 'probe', probe: 'sensors/p.mjs' } } }, { 'docs/devteam/project/sensors/p.mjs': printer('s6') });
    say('s6', boom());
    await polled(F, 'p', 5 * 60000);
    const was = fingerprint(F, 'p').last_seen;
    assert.ok(Date.parse(was) > Date.now() + 60000, `S6 control: last_seen is dated more than a minute ahead: ${was}`);
    await polled(F, 'p');
    assert.ok(Date.parse(fingerprint(F, 'p').last_seen) <= Date.now(), `S6a: the next event, on the right clock, moves last_seen: ${fingerprint(F, 'p').last_seen}`);
  });

  test('D1 an event the poll ahead read is read once more when the clock is put right within an interval, and never a third time', async () => {
    const file = JSON.stringify(said('d1'));
    const F = fixture('d1', { sensors: { p: { kind: 'probe', probe: 'sensors/p.mjs', every_minutes: 10 } } },
      { 'docs/devteam/project/sensors/p.mjs': `import fs from 'node:fs';\nfor (const l of fs.readFileSync(${file}, 'utf8').split('\\n').filter(Boolean)) if (JSON.parse(l).at > process.env.DEVTEAM_SINCE) console.log(l);\n` });
    say('d1');
    await polled(F, 'p');
    say('d1', { ...boom(), at: iso(Date.now()) });
    await polled(F, 'p', 3 * DAY);
    assert.equal(fingerprint(F, 'p').total, 1, 'D1 control: the poll ahead reads the event');
    await polled(F, 'p');
    assert.equal(fingerprint(F, 'p').total, 2, 'D1a: the first poll on the right clock asks from one interval back, and counts it once more');
    await polled(F, 'p');
    assert.equal(fingerprint(F, 'p').total, 2, 'D1b: the next asks from its own time: not a third time');
    assert.equal(F.kinds('p', 'exception').length, 1, 'D1c: one observation, not two');
  });
});
