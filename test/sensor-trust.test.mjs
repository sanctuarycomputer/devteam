// Sensors you can trust (kit-1305, salience SAL-S1), part 1: degraded rounds. A URL check measures how
// late the prober's own timer ran (lag_ms: a 200 ms timer re-armed from the first try's start to the
// result); a timeout, or a slow answer, while it ran later than salience.degraded_lag_ms is a neutral
// round (fail_kind degraded), and an error answer counts on every round. No real-clock window is
// asserted: the lag comes from a test-only stall (DEVTEAM_TEST_SENSOR_STALL_MS, Atomics.wait, no CPU),
// asserted only from below, and the bar sits at 2500 ms so a punctual round on a throttled runner stays
// under it. Part 2 (confirmed) is sensor-trust.confirm.test.mjs, part 3 (trust, status) sensor-trust.status.test.mjs.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { scratch, STALL, BAR, SALIENCE, closedPort, server, checkOf, fixture } from './lib/sensor-trust-fixture.mjs';

scratch('dt-sensor-trust-');

// The tests wait far more than they work (timeouts, a stall that holds no CPU, fixtures), so they run
// at once: the file stays well inside the 300 s a test file gets in CI on every Node major.
describe('sensor-trust', { concurrency: 4 }, () => {
  test('salience T1: lag_ms is the worst lateness of a re-armed timer across both tries, on the sample', async () => {
    const S = await server('lag');
    // timeout_s over the stall: the second try's own abort timer can't run out while the thread is held,
    // which would race the held answer (both wait for the thread; a loaded box ran the abort first)
    const F = fixture('lag', { sensors: { web: { kind: 'http', url: S.url, timeout_s: 5, down_after: 1 } }, salience: SALIENCE });
    await F.poll('web');
    const plain = F.samples('web').at(-1);
    assert.ok(Number.isInteger(plain.lag_ms) && plain.lag_ms >= 0, `a punctual check records lag_ms, whole ms (${JSON.stringify(plain)})`);
    // the first try hangs, the second answers; the stall is on the second try: a meter that stopped after
    // the first try, or never ran, reads far under it
    S.set('hang-once');
    await F.poll('web', { stall: STALL, on: 2 });
    const s = F.samples('web').at(-1);
    assert.ok(s.retried, `the check was retried (${JSON.stringify(s)})`);
    assert.equal(s.ok, true, 'the second try answered');
    assert.ok(s.lag_ms >= STALL - 500, `a ${STALL} ms stall on the second try reads as lag (${s.lag_ms} ms)`);
  });
  test('salience T1: a timeout while the timer ran late is degraded and neutral: it neither counts nor resets the count', async () => {
    const S = await server('neutral');
    const F = fixture('neutral', { sensors: { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 } }, salience: SALIENCE });
    S.set('hang');
    await F.poll('web', { stall: STALL });
    const s = F.samples('web').at(-1);
    assert.equal(s.fail_kind, 'degraded', `a starved timeout is degraded (${JSON.stringify(s)})`);
    assert.equal(s.degraded, true, 'and the sample says so');
    assert.equal(F.state('web').fails ?? 0, 0, 'it does not count toward down_after');
    assert.equal(F.kinds('web', 'down').length, 0, 'down_after 1: still no down');
    // one real failure, then a degraded round: the count stays where it was
    F.set({ sensors: { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 3 } }, salience: SALIENCE });
    S.set('fail');
    await F.poll('web');
    const before = F.state('web');
    assert.equal(before.fails, 1, 'a 502 counts');
    S.set('hang');
    await F.poll('web', { stall: STALL });
    const st = F.state('web');
    assert.equal(st.fails, 1, 'a degraded round does not reset the count');
    assert.equal(st.failing_since, before.failing_since, 'nor the streak\'s start');
    assert.equal(st.degraded, true, 'the state says the last round was degraded');
    assert.equal(F.kinds('web', 'up').length, 0, 'and writes no up');
  });
  test('salience T1: a 5xx, refused, DNS or TLS failure counts on a degraded round', async () => {
    const S = await server('errs');
    const O = await server('errs-ok');
    const closed = await closedPort();
    S.set('fail');
    const F = fixture('errs', { sensors: {
      // timeout_s over the stall, as in C1a: each answers at once, so a held answer never races its abort
      five: { kind: 'http', url: S.url, timeout_s: 5, down_after: 1 },
      gone: { kind: 'http', url: `http://127.0.0.1:${closed}/up`, timeout_s: 5, down_after: 1 },
      nx: { kind: 'http', url: `http://dt-nohost-${crypto.randomBytes(4).toString('hex')}.invalid/up`, timeout_s: 5, down_after: 1 },
      tls: { kind: 'http', url: `https://127.0.0.1:${O.port}/up`, timeout_s: 5, down_after: 1 },
    }, salience: SALIENCE });
    await F.poll(null, { stall: STALL });
    for (const [n, kind] of [['five', 'http-5xx'], ['gone', 'refused'], ['nx', 'dns'], ['tls', 'tls']]) {
      const s = F.samples(n).at(-1);
      assert.ok(s.lag_ms > BAR, `${n}: the round was starved (${s.lag_ms} ms)`);
      assert.equal(s.fail_kind, kind, `${n}: ${kind} (${JSON.stringify(s)})`);
      assert.equal(F.kinds(n, 'down').length, 1, `${n}: it counts on that round: down_after 1 writes a down`);
    }
  });
  test('salience T1: a wrong status or a missing text counts on a degraded round', async () => {
    const N = await server('mm-404');
    const O = await server('mm-ok');
    N.set('notfound');
    const F = fixture('mismatch', { sensors: {
      // timeout_s over the stall, as in C1a
      nf: { kind: 'http', url: N.url, timeout_s: 5, down_after: 1 },
      text: { kind: 'http', url: O.url, timeout_s: 5, down_after: 1, expect: { contains: 'not on the page' } },
    }, salience: SALIENCE });
    await F.poll(null, { stall: STALL });
    for (const n of ['nf', 'text']) {
      const s = F.samples(n).at(-1);
      assert.ok(s.lag_ms > BAR, `${n}: the round was starved (${s.lag_ms} ms)`);
      assert.equal(s.fail_kind, 'mismatch', `${n}: a mismatch, not degraded (${JSON.stringify(s)})`);
      assert.equal(F.kinds(n, 'down').length, 1, `${n}: it counts on that round: down_after 1 writes a down`);
    }
  });
  test('salience T1: a probe\'s ingest in the same poll as a hung check still yields down', async () => {
    const H = await server('ingest-hang');
    H.set('hang');
    const probe = 'docs/devteam/project/sensors/pr.mjs';
    // a handful of new error fingerprints: each one a log write at ingest
    const text = `for (let i = 0; i < 8; i++) console.log(JSON.stringify({ kind: 'log', fingerprint: 'F' + i, level: 'error', template: 'boom ' + i, count: 1 }));\n`;
    const F = fixture('ingest', { sensors: {
      hang: { kind: 'http', url: H.url, timeout_s: 4, down_after: 1 },
      pr: { kind: 'probe', probe: 'sensors/pr.mjs' },
    }, salience: SALIENCE }, { [probe]: text });
    // the ingest blocks the thread 3 s (a test-only stall), past the 2.5 s bar: inside the open check it
    // would read as the hang's own lag
    const r = await F.dt(['sensor', 'poll', '--json'], { DEVTEAM_TEST_SENSOR_INGEST_STALL_MS: String(STALL) });
    assert.equal(r.status, 0, `sensor poll: ${r.stderr}`);
    assert.ok(F.state('pr').last?.events > 0, `the probe ran and its events were ingested (${JSON.stringify(F.state('pr').last)})`);
    const s = F.samples('hang').at(-1);
    assert.ok(s.lag_ms < BAR, `the ingest waited for the open check: the hang's lag stays low (${JSON.stringify(s)})`);
    assert.equal(s.fail_kind, 'timeout', 'a real hang, not degraded');
    assert.equal(F.kinds('hang', 'down').length, 1, 'it counts: down_after 1 writes a down');
  });
  test('salience T1: a probe that fails before it runs (its CLI missing), listed before or after a hung check, does its work before the check opens: still down', async () => {
    const H = await server('probefail-hang');
    H.set('hang');
    // a probe whose CLI is missing fails in the poll's first turn; its state save, rollup and ingest-stall
    // spot must still land before the URL checks open a turn later (task-8 F1)
    const probe = { kind: 'probe', probe: 'sensors/pf.mjs', uses: ['nosuchcli-kit1305'] };
    const F = fixture('probefail', { sensors: {
      pf1: { ...probe },
      hang: { kind: 'http', url: H.url, timeout_s: 4, down_after: 1 },
      pf2: { ...probe },
    }, salience: SALIENCE }, { 'docs/devteam/project/sensors/pf.mjs': 'console.log("{}")\n' });
    const r = await F.dt(['sensor', 'poll', '--json'], { DEVTEAM_TEST_SENSOR_INGEST_STALL_MS: String(STALL) });
    assert.equal(r.status, 0, `sensor poll: ${r.stderr}`);
    for (const n of ['pf1', 'pf2']) {
      const last = F.state(n).last;
      assert.equal(last?.ok, false, `${n} failed before it ran (${JSON.stringify(last)})`);
      assert.match(String(last?.error), /not installed/, `${n}: its CLI is missing`);
    }
    const s = F.samples('hang').at(-1);
    assert.ok(s.lag_ms < BAR, `the failed probes' work stayed out of the open check (${JSON.stringify(s)})`);
    assert.equal(s.fail_kind, 'timeout', 'a real hang, not degraded');
    assert.equal(F.kinds('hang', 'down').length, 1, 'down_after 1 writes its down');
  });
  test('salience T1: a probe\'s synchronous start (its source read and spawn), listed after a hung check, runs before the check opens: still down', async () => {
    const H = await server('probestart-hang');
    H.set('hang');
    // the probe's start runs in the poll's first turn, before any await; a URL check listed before it
    // opens only a turn later, so the start (held here by a test-only stall) lands inside no check
    const F = fixture('probestart', { sensors: {
      hang: { kind: 'http', url: H.url, timeout_s: 4, down_after: 1 },
      ps: { kind: 'probe', probe: 'sensors/ps.mjs' },
    }, salience: SALIENCE }, { 'docs/devteam/project/sensors/ps.mjs': 'console.log("{}")\n' });
    const r = await F.dt(['sensor', 'poll', '--json'], { DEVTEAM_TEST_SENSOR_START_STALL_MS: String(STALL) });
    assert.equal(r.status, 0, `sensor poll: ${r.stderr}`);
    assert.ok(F.state('ps').last, `the probe ran (${JSON.stringify(F.state('ps'))})`);
    const s = F.samples('hang').at(-1);
    assert.ok(s.lag_ms < BAR, `the probe's start stayed out of the open check (${JSON.stringify(s)})`);
    assert.equal(s.fail_kind, 'timeout', 'a real hang, not degraded');
    assert.equal(F.kinds('hang', 'down').length, 1, 'down_after 1 writes its down');
  });
  test('salience T1: a stream listed before or after a hung check drains and ingests before the check opens: still down', async () => {
    const H = await server('stream-hang');
    H.set('hang');
    const probe = 'docs/devteam/project/sensors/st.mjs';
    // one stream before the URL sensor and one after it, in the same Promise.all: neither's work may land
    // inside the open check, whatever the order
    const F = fixture('stream', { sensors: {
      st1: { kind: 'stream', probe: 'sensors/st.mjs' },
      hang: { kind: 'http', url: H.url, timeout_s: 4, down_after: 1 },
      st2: { kind: 'stream', probe: 'sensors/st.mjs' },
    }, salience: SALIENCE }, { [probe]: 'setInterval(() => {}, 1000);\n' });
    // spooled events, as a collector leaves them, so each drain has something to ingest
    for (const n of ['st1', 'st2']) {
      fs.mkdirSync(F.dir(n), { recursive: true });
      fs.writeFileSync(path.join(F.dir(n), 'stream.jsonl'), Array.from({ length: 8 }, (_, i) => `${JSON.stringify({ event: { kind: 'log', fingerprint: `${n}-${i}`, level: 'error', template: `${n} ${i}`, count: 1 } })}\n`).join(''));
    }
    // a live collector for each (a sleeping child stands in for it), so each drain counts listening time
    const sleeper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    try {
      for (const n of ['st1', 'st2']) for (const f of ['stream.pid', 'stream.alive']) fs.writeFileSync(path.join(F.dir(n), f), f === 'stream.pid' ? String(sleeper.pid) : '');
      // each ingest blocks the thread 3 s (a test-only stall), past the 2.5 s bar
      const r = await F.dt(['sensor', 'poll', '--json'], { DEVTEAM_TEST_SENSOR_INGEST_STALL_MS: String(STALL) });
      assert.equal(r.status, 0, `sensor poll: ${r.stderr}`);
      for (const n of ['st1', 'st2']) assert.ok(F.state(n).last?.events > 0, `${n} drained its spool (${JSON.stringify(F.state(n).last)})`);
      const s = F.samples('hang').at(-1);
      assert.ok(s.lag_ms < BAR, `the streams' work ran before the check opened: the hang's lag stays low (${JSON.stringify(s)})`);
      assert.equal(s.fail_kind, 'timeout', 'a real hang, not degraded');
      assert.equal(F.kinds('hang', 'down').length, 1, 'it counts: down_after 1 writes a down');
      // a second poll credits each stream the time from its last poll's start to this one's, and no more:
      // the wait for the checks is not listening counted twice (task-8-2 F2)
      const before = Object.fromEntries(['st1', 'st2'].map((n) => [n, F.state(n).last_at]));
      for (const n of ['st1', 'st2']) fs.writeFileSync(path.join(F.dir(n), 'stream.alive'), '');
      const r2 = await F.dt(['sensor', 'poll', '--json']);
      assert.equal(r2.status, 0, `sensor poll: ${r2.stderr}`);
      for (const n of ['st1', 'st2']) {
        const st = F.state(n);
        const got = st.days?.[st.last_at.slice(0, 10)]?.listen_ms;
        assert.equal(got, Date.parse(st.last_at) - Date.parse(before[n]), `${n}: listening from one poll's start to the next (${JSON.stringify({ before: before[n], last_at: st.last_at, days: st.days })})`);
      }
    } finally {
      sleeper.kill();
    }
  });
  test('salience T1: a probe printing about 2 MB beside a hung check is parsed after the check ends: still down', async () => {
    const H = await server('parse-hang');
    H.set('hang');
    const probe = 'docs/devteam/project/sensors/big.mjs';
    // 4,900 lines of about 390 bytes, about 1.9 MB, under the 2 MB and 5,000-event caps; one fingerprint,
    // so the ingest stays small and the parse is the work
    const text = "const pad = 'x'.repeat(300); for (let i = 0; i < 4900; i++) console.log(JSON.stringify({ kind: 'log', fingerprint: 'BIG', level: 'info', template: 'line ' + i + ' ' + pad, count: 1 }));\n";
    const F = fixture('parse', { sensors: {
      hang: { kind: 'http', url: H.url, timeout_s: 4, down_after: 1 },
      big: { kind: 'probe', probe: 'sensors/big.mjs' },
    }, salience: SALIENCE }, { [probe]: text });
    // the parse holds the thread 3 s (a test-only stall at the parse), past the 2.5 s bar: inside the open
    // check it would read as the hang's own lag
    const r = await F.dt(['sensor', 'poll', '--json'], { DEVTEAM_TEST_SENSOR_PARSE_STALL_MS: String(STALL) });
    assert.equal(r.status, 0, `sensor poll: ${r.stderr}`);
    assert.ok(F.state('big').last?.events > 0, `the probe ran and its output was parsed (${JSON.stringify(F.state('big').last)})`);
    const s = F.samples('hang').at(-1);
    assert.ok(s.lag_ms < BAR, `the parse waited for the open check: the hang's lag stays low (${JSON.stringify(s)})`);
    assert.equal(s.fail_kind, 'timeout', 'a real hang, not degraded');
    assert.equal(F.kinds('hang', 'down').length, 1, 'it counts: down_after 1 writes a down');
  });
  test('salience T1: degraded rounds that have gone on 30 minutes count a timeout again, as an unconfirmed down', async () => {
    const S = await server('bound');
    S.set('hang');
    // web is marked with a marked corroborator, b, that is down: even so the bound's down is unconfirmed;
    // w2, marked with web as its corroborator, shows that the bound's down confirms nothing either
    const s = { sensors: { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1, slo: { p95_ms: 100 } }, b: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 }, w2: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 } }, salience: SALIENCE };
    s.production_sensors = { web: { check: checkOf(s, 'web'), confirm_with: ['b'] }, b: { check: checkOf(s, 'b') }, w2: { check: checkOf(s, 'w2'), confirm_with: ['web'] } };
    const F = fixture('bound', s);
    fs.mkdirSync(F.dir('b'), { recursive: true });
    fs.writeFileSync(path.join(F.dir('b'), 'state.json'), JSON.stringify({ state: 'down', since: new Date(Date.now() - 60000).toISOString(), fails: 1, confirmed: true }));
    await F.poll('web', { stall: STALL });
    assert.equal(F.samples('web').at(-1).fail_kind, 'degraded', 'a starved timeout is degraded');
    assert.equal(F.kinds('web', 'down').length, 0, 'under 30 minutes of degraded rounds: neutral, no down');
    const since = F.state('web').degraded_since;
    assert.ok(since && !Number.isNaN(Date.parse(since)), `the state keeps when the degraded rounds began (${JSON.stringify(F.state('web'))})`);
    // the rounds began 31 minutes ago (the state's own clock, rewritten: no real wait)
    const file = path.join(F.dir('web'), 'state.json');
    const rewritten = new Date(Date.now() - 31 * 60000).toISOString();
    fs.writeFileSync(file, JSON.stringify({ ...F.state('web'), degraded_since: rewritten }));
    // a degraded slow answer first: neutral, and it keeps the streak (final-2b F2)
    S.set('slow');
    await F.poll('web', { stall: STALL });
    assert.equal(F.samples('web').at(-1).fail_kind, 'degraded', 'a starved slow answer is degraded');
    assert.equal(F.state('web').degraded_since, rewritten, 'a degraded slow answer keeps degraded_since');
    assert.equal(F.kinds('web', 'down').length, 0, 'and writes no down');
    S.set('hang');
    await F.poll('web', { stall: STALL });
    const downs = F.kinds('web', 'down');
    assert.equal(downs.length, 1, `30 minutes of degraded rounds: the timeout counts, down_after 1 writes a down (${JSON.stringify(F.state('web'))})`);
    assert.equal(downs[0].confirmed, false, `an unconfirmed down, though its marked corroborator is down: a starved prober can't confirm its own timeout (${JSON.stringify(downs[0])})`);
    // its only failures are degraded: a punctual hang on w2 that names web as corroborator stays unconfirmed
    await F.poll('w2');
    const w2 = F.kinds('w2', 'down');
    assert.equal(w2.length, 1, 'w2\'s punctual timeout writes a down');
    assert.equal(w2[0].confirmed, false, `the bound's down corroborates nothing: web's failures are all degraded (${JSON.stringify(w2[0])})`);
    // past the bound, a degraded slow answer stays neutral: it ends no down
    S.set('slow');
    await F.poll('web', { stall: STALL });
    assert.equal(F.samples('web').at(-1).fail_kind, 'degraded', 'a starved slow answer is degraded');
    assert.equal(F.state('web').state, 'down', `a degraded slow answer past the bound keeps the down (${JSON.stringify(F.state('web'))})`);
    assert.equal(F.kinds('web', 'up').length, 0, 'it writes no up');
    // a punctual round ends the degraded streak
    S.set('ok');
    await F.poll('web');
    assert.equal(F.state('web').degraded_since ?? null, null, 'a punctual round clears degraded_since');
    // a gap in polling over three intervals (wait stopped, the box asleep) restarts the streak (final-2 F2):
    // a new streak, then its start and the last round both 31 minutes back, as if no round ran since
    S.set('hang');
    await F.poll('web', { stall: STALL });
    assert.ok(F.state('web').degraded_since, 'a new degraded streak');
    const back = new Date(Date.now() - 31 * 60000).toISOString();
    fs.writeFileSync(file, JSON.stringify({ ...F.state('web'), degraded_since: back, last_at: back, last: { ...F.state('web').last, at: back } }));
    await F.poll('web', { stall: STALL });
    assert.equal(F.kinds('web', 'down').length, 1, `after a gap no down: the streak restarted (${JSON.stringify(F.state('web'))})`);
    assert.ok(Date.parse(F.state('web').degraded_since) > Date.parse(back), 'degraded_since starts again at this round');
  });
  test('salience T1: a sensor with a long timeout_s still reaches the bound: rounds spaced by its own worst-case poll are no gap', async () => {
    const closed = await closedPort();
    // every_minutes 1 and timeout_s 90: a hung check takes two tries of 90 s, so its rounds come about 227 s apart,
    // over three intervals; the gap allows the poll's worst case (3-M1, ruling d-20261212-195144739)
    const F = fixture('longto', { sensors: { web: { kind: 'http', url: `http://127.0.0.1:${closed}/up`, every_minutes: 1, timeout_s: 90, down_after: 1 } }, salience: SALIENCE });
    // a connect timeout (a test-only error code, no real 90 s wait) on a starved prober: degraded
    const env = { DEVTEAM_TEST_SENSOR_ERROR_CODE: 'UND_ERR_CONNECT_TIMEOUT', DEVTEAM_TEST_SENSOR_STALL_MS: String(STALL), DEVTEAM_TEST_SENSOR_STALL_TRY: '1' };
    const poll = async () => { const r = await F.dt(['sensor', 'poll', '--name', 'web', '--json'], env); assert.equal(r.status, 0, `sensor poll: ${r.stderr}`); };
    await poll();
    assert.equal(F.samples('web').at(-1).fail_kind, 'degraded', `a starved timeout is degraded (${JSON.stringify(F.samples('web').at(-1))})`);
    const file = path.join(F.dir('web'), 'state.json');
    // the streak began 31 minutes ago and the last round ran 350 s ago: rounds of this sensor come about 227 s
    // apart, and a wait cycle can stretch one; 350 s is past three intervals plus one try (task-9 F2)
    const at = (s) => new Date(Date.now() - s * 1000).toISOString();
    const set = (since, last) => fs.writeFileSync(file, JSON.stringify({ ...F.state('web'), degraded_since: since, last_at: last, last: { ...F.state('web').last, at: last } }));
    set(at(31 * 60), at(350));
    await poll();
    assert.equal(F.kinds('web', 'down').length, 1, `rounds 350 s apart are no gap for it: the streak reaches the bound and the timeout counts (${JSON.stringify(F.state('web'))})`);
    // a real gap, past three intervals and a poll's budget (180 s + 182 s + 60 s), still restarts the streak
    fs.writeFileSync(file, JSON.stringify({ state: 'up', fails: 0 }));
    await poll();
    set(at(31 * 60), at(500));
    await poll();
    assert.equal(F.kinds('web', 'down').length, 1, `after a 500 s gap no new down: the streak restarted (${JSON.stringify(F.state('web'))})`);
    assert.ok(Date.parse(F.state('web').degraded_since) > Date.now() - 120000, 'degraded_since starts again at this round');
  });
  test('salience T1: a sensor polled beside a slower one still reaches the bound: its rounds are spaced by the slowest check of the poll', async () => {
    const closed = await closedPort();
    // web has the default timeout_s; slow's 90 s checks hold every poll they share (each waits for all the
    // checks), so web's rounds come about 227 s apart too (task-9 F1)
    const url = `http://127.0.0.1:${closed}/up`;
    const F = fixture('beside', { sensors: { web: { kind: 'http', url, every_minutes: 1, down_after: 1 }, slow: { kind: 'http', url, every_minutes: 1, timeout_s: 90, down_after: 1 } }, salience: SALIENCE });
    const env = { DEVTEAM_TEST_SENSOR_ERROR_CODE: 'UND_ERR_CONNECT_TIMEOUT', DEVTEAM_TEST_SENSOR_STALL_MS: String(STALL), DEVTEAM_TEST_SENSOR_STALL_TRY: '1' };
    const r = await F.dt(['sensor', 'poll', '--name', 'web', '--json'], env);
    assert.equal(r.status, 0, `sensor poll: ${r.stderr}`);
    assert.equal(F.samples('web').at(-1).fail_kind, 'degraded', `a starved timeout is degraded (${JSON.stringify(F.samples('web').at(-1))})`);
    const file = path.join(F.dir('web'), 'state.json');
    const at = (s) => new Date(Date.now() - s * 1000).toISOString();
    fs.writeFileSync(file, JSON.stringify({ ...F.state('web'), degraded_since: at(31 * 60), last_at: at(300), last: { ...F.state('web').last, at: at(300) } }));
    const r2 = await F.dt(['sensor', 'poll', '--name', 'web', '--json'], env);
    assert.equal(r2.status, 0, `sensor poll: ${r2.stderr}`);
    assert.equal(F.kinds('web', 'down').length, 1, `rounds 300 s apart, as slow's checks space them, are no gap for web: the timeout counts (${JSON.stringify(F.state('web'))})`);
  });
  test('salience T1: a quick check that ends beside a hung one works out its streak after the hung check ends: still down', async () => {
    const O = await server('streak-ok');
    const H = await server('streak-hang');
    H.set('hang');
    const F = fixture('streak', { sensors: { quick: { kind: 'http', url: O.url, timeout_s: 4 }, hang: { kind: 'http', url: H.url, timeout_s: 4, down_after: 1 } }, salience: SALIENCE });
    // quick has an earlier round, so its gap is worked out, which reads the sensor list and so, after a
    // stream's ingest, may parse the whole log again: 3 s here, past the 2.5 s bar (task-9-2 F1)
    await F.poll('quick');
    assert.ok(F.state('quick').last_at, 'quick has an earlier round');
    const r = await F.dt(['sensor', 'poll', '--json'], { DEVTEAM_TEST_SENSOR_LIST_STALL_MS: String(STALL) });
    assert.equal(r.status, 0, `sensor poll: ${r.stderr}`);
    const s = F.samples('hang').at(-1);
    assert.ok(s.lag_ms < BAR, `quick's streak stayed out of the open check (${JSON.stringify(s)})`);
    assert.equal(s.fail_kind, 'timeout', 'a real hang, not degraded');
    assert.equal(F.kinds('hang', 'down').length, 1, 'it counts: down_after 1 writes a down');
  });
  test('salience T1: 502, degraded, 502 with down_after 2 is a down, and a degraded round inside a down does not end it', async () => {
    const S = await server('seq');
    const F = fixture('seq', { sensors: { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 2 } }, salience: SALIENCE });
    S.set('fail');
    await F.poll('web');
    S.set('hang');
    await F.poll('web', { stall: STALL });
    assert.equal(F.kinds('web', 'down').length, 0, 'one 502 and a degraded round: not down yet');
    S.set('fail');
    await F.poll('web');
    const downs = F.kinds('web', 'down');
    assert.equal(downs.length, 1, 'the second 502 makes two failures: down');
    assert.equal(F.state('web').state, 'down');
    S.set('hang');
    await F.poll('web', { stall: STALL });
    assert.equal(F.state('web').state, 'down', 'a degraded round inside the down keeps it');
    assert.equal(F.state('web').down_id, downs[0].id, 'the same down');
    assert.equal(F.kinds('web', 'up').length, 0, 'no up');
    // the control: a punctual answer does end it
    S.set('ok');
    await F.poll('web');
    assert.equal(F.kinds('web', 'up').length, 1, 'an answer ends the down');
  });
  test('salience T1: a slow answer while the timer ran late is degraded and neutral, inside a down too; a punctual one is judged', async () => {
    const S = await server('slow');
    const F = fixture('slow', { sensors: { web: { kind: 'http', url: S.url, timeout_s: 10, slo: { p95_ms: 100 }, slow_after: 1, down_after: 1 } }, salience: SALIENCE });
    // an hour of slow answers, so the p95 is over the target from the first poll
    fs.mkdirSync(F.dir('web'), { recursive: true });
    const at = (m) => new Date(Date.now() - m * 60000).toISOString();
    fs.writeFileSync(path.join(F.dir('web'), 'samples.jsonl'), Array.from({ length: 25 }, (_, i) => `${JSON.stringify({ at: at(40 - i), ok: true, status: 200, ms: 900, error: null })}\n`).join(''));
    // down first, so a round that counted as an answer would end it
    S.set('fail');
    await F.poll('web');
    const down = F.state('web');
    assert.equal(down.state, 'down', 'a 502 at down_after 1: down');
    S.set('ok');
    await F.poll('web', { stall: STALL });
    const s = F.samples('web').at(-1);
    assert.equal(s.ok, true, 'it answered');
    assert.equal(s.degraded, true, `a slow answer on a starved round is degraded (${JSON.stringify(s)})`);
    assert.equal(s.fail_kind, 'degraded', 'fail_kind degraded, as a slow check during which the timer ran late is');
    assert.equal(F.kinds('web', 'up').length, 0, 'it writes no up');
    const st = F.state('web');
    assert.equal(st.state, 'down', 'the down goes on');
    assert.equal(st.fails, down.fails, 'the count is not reset');
    assert.equal(F.kinds('web', 'slow').length, 0, 'and it writes no slow');
    await F.poll('web');
    assert.equal(F.kinds('web', 'up').length, 1, 'a punctual answer ends the down');
    const slow = F.kinds('web', 'slow');
    assert.equal(slow.length, 1, 'a punctual round is judged: slow');
    assert.equal(slow[0].confirmed, false, 'a slow line with no corroborator is unconfirmed');
    assert.equal(slow[0].trust, 'unmarked', 'and says its trust');
    // a punctual answer that is really slow (the server waits 300 ms, over the 100 ms target) is an
    // answer, not degraded: only a late timer makes a slow answer degraded
    S.set('slow');
    await F.poll('web');
    const late = F.samples('web').at(-1);
    assert.ok(late.ok && late.ms >= 300, `the server took its 300 ms (${JSON.stringify(late)})`);
    assert.notEqual(late.degraded, true, `a slow answer on a punctual round is not degraded (${JSON.stringify(late)})`);
    assert.equal(late.fail_kind, undefined, 'and has no fail_kind');
  });

  test('salience T1: a degraded answer is left out of the p95, and a punctual round clears degraded', async () => {
    const S = await server('p95');
    const F = fixture('p95', { sensors: { web: { kind: 'http', url: S.url, timeout_s: 10, slo: { p95_ms: 100 }, slow_after: 1 } }, salience: SALIENCE });
    // 25 fast answers: two starved ones (3 s or more) would put the p95 over the target if they counted
    fs.mkdirSync(F.dir('web'), { recursive: true });
    const at = (m) => new Date(Date.now() - m * 60000).toISOString();
    fs.writeFileSync(path.join(F.dir('web'), 'samples.jsonl'), Array.from({ length: 25 }, (_, i) => `${JSON.stringify({ at: at(40 - i), ok: true, status: 200, ms: 20, error: null })}\n`).join(''));
    await F.poll('web', { stall: STALL });
    await F.poll('web', { stall: STALL });
    assert.equal(F.samples('web').filter((x) => x.degraded).length, 2, 'two degraded answers');
    assert.equal(F.state('web').degraded, true, 'the state says the last round was degraded');
    await F.poll('web');
    assert.equal(F.kinds('web', 'slow').length, 0, 'the punctual round\'s p95 leaves the degraded answers out: not slow');
    assert.equal(F.state('web').degraded, false, 'and it clears degraded');
  });
});
