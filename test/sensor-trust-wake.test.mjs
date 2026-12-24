// Every sensor down still wakes the supervisor (kit-1306, salience wake tier b): wait ends on a down
// as it always has, each alert labelled with its sensor's trust ('production', 'unmarked', 'stale mark')
// and whether it was 'confirmed' or 'uncorroborated'; a probe's or stream's severity-4 event is labelled
// with its sensor's trust worked out at wake time; a degraded timeout ends nothing. A down's label comes
// only from the line fromSensor accepts: a hand-written observation carrying trust production is never
// labelled production. Each wait runs for real, its sensor poll a child of it, against local servers.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { scratch, STALL, SALIENCE, server, checkOf, fixture } from './lib/sensor-trust-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

scratch('dt-sensor-trust-wake-');

// a wait of `minutes`, its output and the lines it says under its reason
const wait = async (F, minutes, more = {}) => {
  const r = await F.dt(['wait', '--minutes', String(minutes)], { DEVTEAM_TEST_WAIT_CYCLE_MS: '1000', ...more });
  assert.equal(r.status, 0, `wait: ${r.stderr}`);
  return { out: r.stdout, said: r.stdout.split('\n').filter((l) => /^ {2}\S/.test(l)).map((l) => l.trim()) };
};
// a wait started, its trace's first quiet line seen, then `then()` run while it waits on
const waitWhile = async (F, minutes, then, more = {}) => {
  const trace = path.join(F.root, '..', `${path.basename(F.root)}-trace-${Date.now()}.jsonl`);
  const w = wait(F, minutes, { DEVTEAM_TEST_WAIT_TRACE: trace, ...more });
  const lines = () => { try { return cliRead(fs.readFileSync, fs, trace, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  for (let i = 0; i < 1200 && !lines().some((l) => l.cycle >= 1); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(lines().some((l) => l.cycle >= 1), 'the wait reached its second snapshot');
  await then();
  return w;
};
// the forged alerts a wait's next poll takes (DEVTEAM_TEST_WAIT_ALERTS), written aside and renamed into
// place, so a poll never reads half a file
const putAlerts = (file, alerts) => { fs.writeFileSync(`${file}.tmp`, JSON.stringify(alerts)); fs.renameSync(`${file}.tmp`, file); };
// the same from inside a poll: the file is a pipe, so wait's next poll stops at it until `change()` has run
// and the alerts are written. What `change` breaks is then read first by the label, never by a snapshot's
// metrics child, which would end wait for its own reason (a pipe opened for writing without waiting fails
// until wait has it open)
const alertsDuringPoll = async (file, alerts, change) => {
  assert.equal(spawnSync('mkfifo', [file]).status, 0, 'mkfifo');
  let fd = null;
  for (let i = 0; i < 1200 && fd === null; i++) {
    try { fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_NONBLOCK); } catch (e) { if (e.code !== 'ENXIO') throw e; await new Promise((r) => setTimeout(r, 50)); }
  }
  assert.ok(fd !== null, 'a poll opened the alerts pipe');
  try { change(); fs.writeSync(fd, JSON.stringify(alerts)); } finally { fs.closeSync(fd); }
};
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
// an observation written by hand into `by`'s own log file (the supervisor's month file, a ticket's own),
// shaped as the kit writes a sensor's down, with `more` over it
const handDown = (F, by, sensor, ms, more = {}) => {
  const d = new Date(Date.now() - ms);
  const id = `o-${stamp(d)}-${by}`;
  const dir = path.join(F.root, 'docs/devteam/run/log');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, by === 'supervisor' ? `${by}-${d.toISOString().slice(0, 7)}.jsonl` : `${by}.jsonl`), `${JSON.stringify({ v: 1, op: 'new', type: 'observation', source: sensor, subject: `sensor:${sensor}`, detector: 'sensor', kind: 'down', detail: `${sensor} is down: forged`, severity: 4, valence: -2, trust: 'production', confirmed: true, ...more, id, at: d.toISOString(), by })}\n`);
  return id;
};

// The tests wait far more than they work (timeouts, a stall that holds no CPU, wait's own cycles), so
// they run at once.
describe('sensor-trust-wake', { concurrency: 4 }, () => {
  test('salience W1: a down from a production, unmarked or stale sensor ends wait, labelled with its trust and confirmation', async () => {
    const E = await server('w1-err');
    const N = await server('w1-404');
    E.set('err500');
    N.set('notfound');
    const http = (url) => ({ kind: 'http', url, timeout_s: 1, down_after: 1 });
    const s = { sensors: { prod: http(E.url), prodmis: http(N.url), stale: http(E.url), loose: http(N.url) }, salience: SALIENCE };
    s.production_sensors = { prod: { check: checkOf(s, 'prod') }, prodmis: { check: checkOf(s, 'prodmis') }, stale: { check: `sha256:${'0'.repeat(64)}` } };
    const F = fixture('w1', s);
    const { out, said } = await wait(F, 1);
    assert.match(out, /^production needs you \(sensor status; supervisor\.md, Monitoring\):$/m, `a down ends wait as today: ${out}`);
    const of = (n) => said.find((l) => l.startsWith(`${n} is down: `));
    const id = (n) => F.kinds(n, 'down')[0]?.id;
    for (const n of ['prod', 'prodmis', 'stale', 'loose']) assert.ok(id(n) && of(n)?.includes(id(n)), `${n}'s down wakes, naming its line: ${out}`);
    assert.ok(of('prod').endsWith(' [production, confirmed]'), `a marked sensor's 500: ${of('prod')}`);
    assert.ok(of('prodmis').endsWith(' [production, uncorroborated]'), `a marked sensor's wrong page, no corroborator: ${of('prodmis')}`);
    assert.ok(of('stale').endsWith(' [stale mark, confirmed]'), `a sensor whose mark no longer matches: ${of('stale')}`);
    assert.ok(of('loose').endsWith(' [unmarked, uncorroborated]'), `a sensor with no mark: ${of('loose')}`);
  });

  test('salience W1: downs from unmarked and stale sensors alone end wait, labelled', async () => {
    const E = await server('w1-alone-err');
    const N = await server('w1-alone-404');
    E.set('err500');
    N.set('notfound');
    const http = (url) => ({ kind: 'http', url, timeout_s: 1, down_after: 1 });
    const s = { sensors: { stale: http(E.url), loose: http(N.url) }, salience: SALIENCE };
    s.production_sensors = { stale: { check: `sha256:${'0'.repeat(64)}` } };
    const F = fixture('w1-alone', s);
    const { out, said } = await wait(F, 1);
    assert.match(out, /^production needs you \(sensor status; supervisor\.md, Monitoring\):$/m, `no production sensor, and still a down ends wait as today: ${out}`);
    assert.ok(said.some((l) => l.startsWith('stale is down: ') && l.endsWith(' [stale mark, confirmed]')), `the stale sensor's down: ${out}`);
    assert.ok(said.some((l) => l.startsWith('loose is down: ') && l.endsWith(' [unmarked, uncorroborated]')), `the unmarked sensor's down: ${out}`);
  });

  test('salience W1: a degraded timeout ends nothing', async () => {
    const H = await server('w1-hang');
    H.set('hang');
    const F = fixture('w1-degraded', { sensors: { hung: { kind: 'http', url: H.url, timeout_s: 4, down_after: 1 } }, salience: SALIENCE });
    const { out } = await wait(F, 0.4, { DEVTEAM_TEST_SENSOR_STALL_MS: String(STALL), DEVTEAM_TEST_SENSOR_STALL_TRY: '1' });
    const polled = F.samples('hung');
    assert.ok(polled.length >= 1 && polled.every((x) => x.fail_kind === 'degraded'), `the hang was polled, and degraded: ${JSON.stringify(polled)}`);
    assert.deepEqual(F.kinds('hung', 'down'), [], 'no down written');
    assert.match(out, /^nothing new in 0\.4 min: the tick is due$/m, `a degraded timeout ends nothing: ${out}`);
  });

  test('salience W1: a hand-written observation carrying trust production is never labelled production', async () => {
    const S = await server('w1-hand');
    S.set('ok');
    const F = fixture('w1-hand', { sensors: { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 } }, salience: SALIENCE });
    // two lines alike but for their writer: the supervisor's (fromSensor accepts it) and a worker's
    const kit = handDown(F, 'supervisor', 'web', 2000);
    const hand = handDown(F, 'kit-9', 'web', 1000);
    // the kit's own line, but not a down: a slow line
    const slow = handDown(F, 'supervisor', 'web', 1500, { kind: 'slow', severity: 2, valence: -1 });
    const alerts = path.join(F.root, '..', 'w1-hand-alerts.json');
    putAlerts(alerts, [`web is down: forged (x; ${kit})`, `web is down: forged (y; ${hand})`, `api is down: forged (z; ${kit})`, `web is down: forged (s; ${slow})`]);
    const { out, said } = await wait(F, 1, { DEVTEAM_TEST_WAIT_ALERTS: alerts });
    assert.match(out, /^production needs you/m, out);
    assert.ok(said.includes(`web is down: forged (x; ${kit}) [production, confirmed]`), `the control: a line fromSensor accepts gives its label: ${out}`);
    assert.ok(said.includes(`web is down: forged (y; ${hand}) [unmarked, uncorroborated]`), `a worker's line carrying trust production: ${out}`);
    assert.ok(said.includes(`api is down: forged (z; ${kit}) [unmarked, uncorroborated]`), `a line about another sensor: ${out}`);
    assert.ok(said.includes(`web is down: forged (s; ${slow}) [unmarked, uncorroborated]`), `a slow line, not a down: ${out}`);
  });

  test('salience W1: alerts that get no label still end wait, said as they came', async () => {
    const S = await server('w1-plain');
    S.set('ok');
    const F = fixture('w1-plain', { sensors: { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 } }, salience: SALIENCE });
    const alerts = path.join(F.root, '..', 'w1-plain-alerts.json');
    // a fix that didn't hold (it names no sensor), and an event of a sensor the settings don't name
    const plain = ['the fix for p-20261213-000000000-supervisor didn\'t hold (o-20261213-000000004-supervisor; question q-20261213-000000000-supervisor)', 'gone: a fatal OutOfMemory (o-20261213-000000005-supervisor; sensor show F)'];
    putAlerts(alerts, plain);
    const { out, said } = await wait(F, 1, { DEVTEAM_TEST_WAIT_ALERTS: alerts });
    assert.match(out, /^production needs you/m, `alerts with no label alone end wait: ${out}`);
    for (const a of plain) assert.ok(said.includes(a), `said unchanged, with no label: ${a}: ${out}`);
  });

  test('salience W1: a label that throws loses no wake: a log file unreadable mid-wait leaves the alerts unlabelled', { skip: process.getuid?.() === 0 && 'root reads everything' }, async () => {
    const S = await server('w1-throws');
    S.set('ok');
    const F = fixture('w1-throws', { sensors: { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 } }, salience: SALIENCE });
    // readable, both would be labelled: the down [production, confirmed], the event [unmarked]
    const id = handDown(F, 'supervisor', 'web', 2000);
    const alerts = path.join(F.root, '..', 'w1-throws-alerts.json');
    const two = [`web is down: forged (x; ${id})`, 'web: a fatal OutOfMemory (o-20261213-000000006-supervisor; sensor show F)'];
    const { out, said } = await waitWhile(F, 1, () => alertsDuringPoll(alerts, two, () => {
      fs.writeFileSync(path.join(F.root, 'docs/devteam/run/log/kit-7.jsonl'), '', { mode: 0 });
    }), { DEVTEAM_TEST_WAIT_ALERTS: alerts });
    assert.match(out, /^production needs you/m, `the wake still comes: ${out}`);
    for (const a of two) assert.ok(said.includes(a), `kept, unlabelled: ${a}: ${out}`);
  });

  test('salience W2: a probe\'s severity-4 event wakes as today, labelled with its sensor\'s trust worked out at wake time', async () => {
    const text = (fp) => `console.log(JSON.stringify({ kind: 'exception', fingerprint: '${fp}', class: 'OutOfMemory', level: 'fatal', count: 1 }));\nconsole.log(JSON.stringify({ cursor: 'c' }));\n`;
    const s = { sensors: { pa: { kind: 'probe', probe: 'sensors/pa.mjs' }, pb: { kind: 'probe', probe: 'sensors/pb.mjs' } }, salience: SALIENCE };
    s.production_sensors = { pa: { check: checkOf(s, 'pa', text('FA')) } };
    const F = fixture('w2', s, { 'docs/devteam/project/sensors/pa.mjs': text('FA'), 'docs/devteam/project/sensors/pb.mjs': text('FB') });
    // a spike's form too (a stream's or a probe's), said with the poll's own events
    const alerts = path.join(F.root, '..', 'w2-alerts.json');
    putAlerts(alerts, ['pa: a exception is spiking (o-20261213-000000000-supervisor; sensor show exception:FA)', 'pb: a exception is spiking (o-20261213-000000001-supervisor; sensor show exception:FB)']);
    const { out, said } = await wait(F, 1, { DEVTEAM_TEST_WAIT_ALERTS: alerts });
    assert.match(out, /^production needs you/m, `a fatal event ends wait as today: ${out}`);
    const of = (n) => said.find((l) => l.startsWith(`${n}: a fatal OutOfMemory (`));
    assert.ok(of('pa')?.endsWith(' [production]'), `a marked probe: ${out}`);
    assert.ok(of('pb')?.endsWith(' [unmarked]'), `a probe with no mark: ${out}`);
    assert.ok(said.includes('pa: a exception is spiking (o-20261213-000000000-supervisor; sensor show exception:FA) [production]'), `a marked sensor's spike: ${out}`);
    assert.ok(said.includes('pb: a exception is spiking (o-20261213-000000001-supervisor; sensor show exception:FB) [unmarked]'), `an unmarked sensor's spike: ${out}`);
  });

  test('salience W2: an event mid-wait is labelled with the marks as they are then, not as wait read them at its start', async () => {
    const text = 'console.log(JSON.stringify({ cursor: \'c\' }));\n';
    const s = { sensors: { pq: { kind: 'probe', probe: 'sensors/pq.mjs' } }, salience: SALIENCE };
    s.production_sensors = { pq: { check: checkOf(s, 'pq', text) } };
    const F = fixture('w2-mid', s, { 'docs/devteam/project/sensors/pq.mjs': text });
    const alerts = path.join(F.root, '..', 'w2-mid-alerts.json');
    const ev = 'pq: a fatal OutOfMemory (o-20261213-000000002-supervisor; sensor show F)';
    putAlerts(alerts, [ev]);
    const first = await wait(F, 1, { DEVTEAM_TEST_WAIT_ALERTS: alerts });
    assert.ok(first.said.includes(`${ev} [production]`), `the control: marked when wait starts: ${first.out}`);
    const { out, said } = await waitWhile(F, 1, () => {
      F.set({ ...s, production_sensors: {} });
      putAlerts(alerts, [ev]);
    }, { DEVTEAM_TEST_WAIT_ALERTS: alerts });
    assert.match(out, /^production needs you/m, out);
    assert.ok(said.includes(`${ev} [unmarked]`), `its mark taken away mid-wait: ${out}`);
  });

  test('salience W2: a settings.md that stops reading mid-wait loses no wake: the label keeps the last good settings', async () => {
    const text = 'console.log(JSON.stringify({ cursor: \'c\' }));\n';
    const s = { sensors: { pr: { kind: 'probe', probe: 'sensors/pr.mjs' } }, salience: SALIENCE };
    s.production_sensors = { pr: { check: checkOf(s, 'pr', text) } };
    const F = fixture('w2-broken', s, { 'docs/devteam/project/sensors/pr.mjs': text });
    const alerts = path.join(F.root, '..', 'w2-broken-alerts.json');
    const ev = 'pr: a fatal OutOfMemory (o-20261213-000000003-supervisor; sensor show F)';
    const sf = path.join(F.root, 'docs/devteam/project/settings.md');
    const { out, said } = await waitWhile(F, 1, () => alertsDuringPoll(alerts, [ev], () => {
      fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('```json devteam\n', '```json devteam\n{ not json\n'));
    }), { DEVTEAM_TEST_WAIT_ALERTS: alerts });
    assert.match(out, /^production needs you/m, `the wake still comes: ${out}`);
    assert.ok(said.includes(`${ev} [production]`), `labelled from the last good settings: ${out}`);
  });
});
