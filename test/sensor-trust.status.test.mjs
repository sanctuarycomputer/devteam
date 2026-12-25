// Sensors you can trust (kit-1305), part 3: trust and what shows it. A production_sensors mark pins the
// hash of the sensor's whole entry but every_minutes (plus a probe's blob sha); a change makes it stale,
// no mark is unmarked, and sensor status --json and /api/data carry trust, confirmed and degraded.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratch, STALL, SALIENCE, server, checkOf, fixture } from './lib/sensor-trust-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

scratch('dt-sensor-trust.status-');

// The tests wait far more than they work (timeouts, a stall that holds no CPU, fixtures), so they run
// at once: the file stays well inside the 300 s a test file gets in CI on every Node major.
describe('sensor-trust.status', { concurrency: 4 }, () => {
  test('salience T3: a mark that matches the entry\'s hash is production, every_minutes aside', async () => {
    const S = await server('mark');
    S.set('fail');
    const s = { sensors: { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 }, other: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 } }, salience: SALIENCE };
    s.production_sensors = { web: { check: checkOf(s, 'web') } };
    const F = fixture('mark', s);
    let st = await F.status();
    assert.equal(st.web.trust, 'production', 'marked with its own hash: production');
    assert.equal(st.web.check, checkOf(s, 'web'), 'status names the hash it pins');
    assert.equal(st.other.trust, 'unmarked', 'a sensor with no mark is unmarked');
    await F.poll('web');
    await F.poll('other');
    assert.equal(F.kinds('web', 'down')[0]?.trust, 'production', 'its down says production');
    assert.equal(F.kinds('other', 'down')[0]?.trust, 'unmarked', 'the other\'s says unmarked');
    F.set({ ...s, sensors: { ...s.sensors, web: { ...s.sensors.web, every_minutes: 5 } } });
    st = await F.status();
    assert.equal(st.web.trust, 'production', 'a new schedule is not a new check');
  });
  test('salience T3: a change to url, expect, follow_redirects, timeout_s, down_after or params makes the mark stale', async () => {
    const S = await server('stale');
    const web = { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 };
    const base = { sensors: { web }, salience: SALIENCE };
    base.production_sensors = { web: { check: checkOf(base, 'web') } };
    const F = fixture('stale', base);
    assert.equal((await F.status()).web.trust, 'production', 'the control: web as marked');
    for (const [field, v] of [['url', `${S.url}x`], ['expect', { status: 200 }], ['follow_redirects', true], ['timeout_s', 2], ['down_after', 3], ['params', { a: 1 }]]) {
      F.set({ ...base, sensors: { web: { ...web, [field]: v } } });
      assert.equal((await F.status()).web.trust, 'stale', `a new ${field}: stale`);
    }
  });
  test('salience T3: a new probe file on main makes the mark stale', async () => {
    const probe = 'docs/devteam/project/sensors/pr.mjs';
    const text = 'console.log(JSON.stringify({ cursor: "c" }));\n';
    const base = { sensors: { pr: { kind: 'probe', probe: 'sensors/pr.mjs' } }, salience: SALIENCE };
    base.production_sensors = { pr: { check: checkOf(base, 'pr', text) } };
    const F = fixture('stale-probe', base, { [probe]: text });
    assert.equal((await F.status()).pr.trust, 'production', 'the control: the probe as marked, its blob pinned');
    F.set(base, { [probe]: 'console.log(JSON.stringify({ cursor: "d" }));\n' });
    assert.equal((await F.status()).pr.trust, 'stale', 'a new probe file on main: stale');
  });
  test('salience T3: with production_sensors empty, no line or status says production', async () => {
    const S = await server('none');
    const F = fixture('none', { sensors: { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 }, b: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 } }, salience: SALIENCE });
    S.set('fail');
    await F.poll(null);
    S.set('ok');
    await F.poll(null);
    const ls = F.lines();
    assert.ok(ls.filter((o) => o.kind === 'down').length === 2 && ls.filter((o) => o.kind === 'up').length === 2, `a down and an up each (${ls.map((o) => o.kind)})`);
    for (const o of ls) assert.equal(o.trust, 'unmarked', `${o.kind} on ${o.subject}: unmarked`);
    for (const x of Object.values((await F.status()))) assert.equal(x.trust, 'unmarked', `${x.name}: unmarked`);
  });
  test('salience T4: sensor status --json and /api/data carry trust, confirmed and degraded per sensor', async () => {
    const B = await server('show-502');
    const H = await server('show-hang');
    B.set('fail');
    H.set('hang');
    const text = 'console.log(JSON.stringify({ cursor: "c" }));\n';
    const s = { sensors: { web: { kind: 'http', url: B.url, timeout_s: 1, down_after: 1 }, starved: { kind: 'http', url: H.url, timeout_s: 1, down_after: 1 }, pr: { kind: 'probe', probe: 'sensors/pr.mjs' } }, salience: SALIENCE };
    s.production_sensors = { web: { check: checkOf(s, 'web') } };
    const F = fixture('show', s, { 'docs/devteam/project/sensors/pr.mjs': text });
    await F.poll('web');
    await F.poll('starved', { stall: STALL });
    const want = { web: { trust: 'production', confirmed: true, degraded: false }, starved: { trust: 'unmarked', confirmed: null, degraded: true }, pr: { trust: 'unmarked', confirmed: null, degraded: false } };
    const st = await F.status();
    for (const [n, w] of Object.entries(want)) assert.deepEqual({ trust: st[n]?.trust, confirmed: st[n]?.confirmed, degraded: st[n]?.degraded }, w, `sensor status --json: ${n}`);
    const d = await F.dt(['dashboard-data']);
    assert.equal(d.status, 0, `dashboard-data: ${d.stderr}`);
    const api = Object.fromEntries(JSON.parse(d.stdout).sensors.map((x) => [x.name, x]));
    for (const [n, w] of Object.entries(want)) assert.deepEqual({ trust: api[n]?.trust, confirmed: api[n]?.confirmed, degraded: api[n]?.degraded }, w, `/api/data sensors: ${n}`);
  });
  test('salience T3: a stand-in line (an incident\'s verify-paused) carries no trust, though it names a marked sensor', async () => {
    const S = await server('standin');
    const s = { sensors: { web: { kind: 'http', url: S.url, timeout_s: 2, down_after: 1 } } };
    s.production_sensors = { web: { check: checkOf(s, 'web') } };
    const F = fixture('standin', s);
    // an incident on web whose status the owner set: the poll's verification writes verify-paused for it
    // under a { name } stand-in, whose sensor may not be the one the line is about
    const logDir = path.join(F.root, 'docs/devteam/run/log');
    fs.mkdirSync(logDir, { recursive: true });
    const d = new Date(Date.now() - 60000);
    const stamp = `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
    const id = `p-${stamp}-supervisor`;
    const month = d.toISOString().slice(0, 7);
    fs.appendFileSync(path.join(logDir, `supervisor-${month}.jsonl`), `${JSON.stringify({ v: 1, op: 'new', type: 'problem', title: 'web errors', severity: 2, realized: true, status: 'open', fingerprints: ['web:boom'], sensor: 'web', id, at: d.toISOString(), by: 'supervisor' })}\n`);
    fs.appendFileSync(path.join(logDir, `owner-${month}.jsonl`), `${JSON.stringify({ v: 1, op: 'set', channel: 'cli', type: 'problem', id, status: 'mitigated', at: new Date(d.getTime() + 1000).toISOString(), by: 'owner' })}\n`);
    await F.poll('web');
    // its subject is the incident, not sensor:web: read the log for it
    const all = fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl')).flatMap((x) => cliRead(fs.readFileSync, fs, path.join(logDir, x), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
    const paused = all.find((o) => o.type === 'observation' && o.kind === 'verify-paused' && o.subject === id);
    assert.ok(paused, `the poll wrote verify-paused for the incident (${JSON.stringify(all.filter((o) => o.type === 'observation').map((o) => o.kind))})`);
    assert.equal(paused.source, 'web', 'under the sensor the incident names');
    assert.equal(paused.trust, undefined, `a stand-in's line carries no trust (${JSON.stringify(paused)})`);
    assert.equal(F.samples('web').at(-1).ok, true, 'web itself answered');
  });
});
