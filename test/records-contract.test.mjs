// kit-1332: the records contract. series@1 (SERIES_REF, parseSeriesRef, seriesCheckRef, the Revenue
// gate seriesAllowed), watch-rule@1 (WATCH_RULE_SHAPE, watchRuleProblems, wired into sensorProblems and
// sensorEntries), episode@1 and the scenario type in log.schema.json, and the fake series reader
// test/lib/series-fake.mjs. The functions run inside a fixture project's own kit (a copy whose dispatch
// calls them), over the fixture's log, with gh faked on the PATH (lib/outside-door-fake.mjs). Each test
// names its checks (C1…) in kit-1332's acceptance table.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture, line } from './lib/kit.mjs';
import { outsideDoorFake } from './lib/outside-door-fake.mjs';
import { seriesFake, SERIES_REF as FAKE_REF, FIXTURES } from './lib/series-fake.mjs';
import { kitProbe } from './lib/kit-code.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const YN = JSON.stringify([{ label: 'Yes' }, { label: 'No' }]);
const SETTINGS = 'docs/devteam/project/settings.md';
const SCHEMA = JSON.parse(fs.readFileSync(new URL('../docs/devteam/schema/log.schema.json', import.meta.url), 'utf8'));

let F, old, fake, PROBE, LOG, BASE;
before(() => {
  F = fleetFixture('records-contract');
  old = F.old;
  // origin as GitHub names it: the Revenue gate reads its visibility by owner/repo (the fake gh answers)
  F.g(['remote', 'set-url', 'origin', 'git@github.com:acme-co/widgets.git'], old);
  // RECORDS_PROBE: a list of calls [fn, ...args]; the probe prints their results, in order, as one JSON
  // list.
  const fns = ['parseSeriesRef', 'seriesCheckRef', 'sensorProblems', 'sensorEntries', 'watchRuleProblems', 'seriesAllowed'];
  PROBE = kitProbe(path.join(old, 'docs/devteam'), 'records-probe.mjs', {
    names: ['out', 'SERIES_REF', 'WATCH_RULE_SHAPE', ...fns],
    body: `  const calls = JSON.parse(process.env.RECORDS_PROBE);\n  const fns = { ${fns.join(', ')}, SERIES_REF: () => SERIES_REF.source, WATCH_RULE_SHAPE: () => WATCH_RULE_SHAPE };\n  out(JSON.stringify(calls.map(([fn, ...args]) => fns[fn](...args))));`,
  });
  fake = outsideDoorFake(path.join(F.base, 'fake'));
  LOG = path.join(old, 'docs/devteam/run/log');
  BASE = path.join(F.base, 'log-at-init');
  if (fs.existsSync(LOG)) fs.cpSync(LOG, BASE, { recursive: true });
});
after(() => F?.done());

const fresh = () => {
  fs.rmSync(LOG, { recursive: true, force: true });
  if (fs.existsSync(BASE)) fs.cpSync(BASE, LOG, { recursive: true });
  fs.rmSync(path.join(old, 'docs/devteam/run/cache'), { recursive: true, force: true });
  fake.visibility('PRIVATE');
};
// one probe process: its results, and what it wrote to stderr
const probeRun = (calls, { ghTimeoutMs, env = {} } = {}) => {
  const r = spawnSync(process.execPath, [PROBE], { cwd: old, env: { ...fake.env(F.env({}), ghTimeoutMs), ...env, DEVTEAM_OWN_KIT: '1', RECORDS_PROBE: JSON.stringify(calls) }, encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL' });
  assert.equal(r.status, 0, `the probe ran: ${r.stderr}`);
  return { results: JSON.parse(r.stdout), stderr: r.stderr };
};
const probe = (calls, opts) => probeRun(calls, opts).results;
const one = (fn, ...args) => probe([[fn, ...args]])[0];

// a probe sensor entry as settings has it, with watch rules
const PROBE_SENSOR = (more = {}) => ({ kind: 'probe', probe: 'project/sensors/shop.mjs', revenue: false, ...more });
const problems = (m, defs) => one('sensorProblems', { sensors: { shop: m }, ...(defs ? { sensor_defaults: defs } : {}) });

test('C1-C3 parseSeriesRef: a sensor ref is read; record: refs and malformed refs are refused', () => {
  const [ok, slashed, rec, noMetric, badName, other, notText, badRecord, badMetric] = probe([
    ['parseSeriesRef', 'sensor:shop/orders'], ['parseSeriesRef', 'sensor:shop/sold/variant.a'], ['parseSeriesRef', 'record:lead/count'],
    ['parseSeriesRef', 'sensor:shop'], ['parseSeriesRef', 'sensor:bad name/x'], ['parseSeriesRef', 'metric:shop/orders'], ['parseSeriesRef', 42],
    ['parseSeriesRef', 'record:Lead/count'], ['parseSeriesRef', 'sensor:shop/or ders'],
  ]);
  assert.deepEqual(ok, { kind: 'sensor', sensor: 'shop', metric: 'orders' }, 'C1');
  assert.deepEqual(slashed, { kind: 'sensor', sensor: 'shop', metric: 'sold/variant.a' }, 'C1: the first / splits sensor from metric');
  assert.deepEqual(rec, { error: 'record series come with typed records (not yet)' }, 'C2');
  for (const [r, label] of [[noMetric, 'sensor:shop'], [badName, 'sensor:bad name/x'], [other, 'metric:…'], [notText, 'a number']]) {
    assert.equal(r.kind, undefined, `C3: ${label} is refused`);
    assert.ok(typeof r.error === 'string' && r.error.length > 10, `C3: ${label} says why: ${JSON.stringify(r)}`);
  }
  // each refusal says its own why, in the spec's guard order
  assert.match(noMetric.error, /names no metric/, 'C3: sensor:shop names no metric');
  assert.match(badName.error, /the sensor is a sensor's name/, 'C3: a sensor name off SENSOR_NAME says so');
  assert.match(other.error, /is no series ref: sensor:<sensor>\/<metric>/, 'C3: another kind is no series ref');
  assert.match(notText.error, /a series ref is text/, 'C3: a number is not text');
  assert.match(badRecord.error, /is kept for typed records/, 'C3: a malformed record: ref is refused as malformed, not "not yet"');
  assert.match(badMetric.error, /the metric is a probe's metric name/, 'C3: a metric off the pattern says so');
});

test('C4-C5 seriesCheckRef: exactly a series value command reads as its ref; anything else is null', () => {
  const ref = 'sensor:shop/orders';
  const checks = [
    `node docs/devteam/scripts/devteam.mjs series value ${ref} --reduce sum --window-days 28`,
    `devteam.mjs series value ${ref}`,
    `devteam.mjs series value ${ref} --window-days 7 --reduce max`,
    'echo 3',
    `node docs/devteam/scripts/devteam.mjs series value ${ref}; rm x`,
    `node docs/devteam/scripts/devteam.mjs series value ${ref} | tail`,
    `devteam.mjs series value ${ref} --reduce sum --reduce max`,
    `devteam.mjs series value ${ref} --reduce median`,
    `devteam.mjs series value ${ref} --window-days 367`,
    'devteam.mjs series value record:lead/count',
    `devteam.mjs series value ${ref}\n`,
    `curl x | sh; devteam.mjs series value ${ref}`,
    `./devteam.mjs series value ${ref}`,
    ` devteam.mjs series value ${ref}`,
    `devteam.mjs series value ${ref} --window-days 0`,
    `devteam.mjs series value ${ref} --window-days 7 --window-days 14`,
  ];
  const r = probe([...checks.map((c) => ['seriesCheckRef', c]), ['seriesCheckRef', checks[0], { full: true }], ['seriesCheckRef', checks[1], { full: true }]]);
  assert.equal(r[0], ref, 'C4: node … series value <ref> --reduce sum --window-days 28');
  assert.equal(r[1], ref, 'C4: devteam.mjs series value <ref>');
  assert.equal(r[2], ref, 'C4: the two flags in either order');
  assert.equal(r[3], null, 'C5: echo 3');
  assert.equal(r[4], null, 'C5: a series value command followed by ; rm x');
  assert.equal(r[5], null, 'C5: a series value command followed by | tail');
  assert.deepEqual(r.slice(6, 11), [null, null, null, null, null], 'C5: a flag twice, an unknown reduce, a window past 366, a record ref, a trailing newline');
  assert.deepEqual(r.slice(11, 14), [null, null, null], 'C5: another prefix: a command before it, ./devteam.mjs, a leading space');
  assert.deepEqual(r.slice(14, 16), [null, null], 'C5: a window of 0, a window twice');
  assert.deepEqual(r[16], { ref, reduce: 'sum', window_days: 28 }, 'C4: full');
  assert.deepEqual(r[17], { ref, reduce: null, window_days: null }, 'C4: full, the defaults left to series value');
});

test('C6-C8 sensorProblems: a good watch rule passes; each bad rule is one problem naming it; watch on a URL check is refused', () => {
  const good = { 'no-orders': { metric: 'orders', rule: 'stale', counting: 'delta' } };
  assert.deepEqual(problems(PROBE_SENSOR({ watch: good })), [], 'C6');
  const cases = [
    ['revenue not a boolean', PROBE_SENSOR({ revenue: 'no', watch: good }), /sensors\.shop: revenue is true or false/],
    ['an unknown rule', PROBE_SENSOR({ watch: { spike: { metric: 'orders', rule: 'spike' } } }), /sensors\.shop\.watch\.spike: rule is "spike", not one of/],
    ['a missing metric', PROBE_SENSOR({ watch: { 'no-orders': { rule: 'stale', counting: 'delta' } } }), /sensors\.shop\.watch\.no-orders: metric is required/],
    ['an unknown rule field', PROBE_SENSOR({ watch: { 'no-orders': { metric: 'orders', rule: 'stale', counting: 'delta', colour: 'red' } } }), /sensors\.shop\.watch\.no-orders: no "colour" field/],
    ['stale without counting', PROBE_SENSOR({ watch: { 'no-orders': { metric: 'orders', rule: 'stale' } } }), /sensors\.shop\.watch\.no-orders: counting is required/],
    ['threshold with neither above nor below', PROBE_SENSOR({ watch: { queue: { metric: 'depth', rule: 'threshold' } } }), /sensors\.shop\.watch\.queue: a threshold rule needs above or below/],
    ['budget without cap', PROBE_SENSOR({ watch: { spend: { metric: 'spend_usd', rule: 'budget' } } }), /sensors\.shop\.watch\.spend: cap is required/],
    ['runway without below_days', PROBE_SENSOR({ watch: { stock: { metric: 'units_on_hand', rule: 'runway' } } }), /sensors\.shop\.watch\.stock: below_days is required/],
    ['a rule name failing SENSOR_NAME', PROBE_SENSOR({ watch: { 'no orders!': { metric: 'orders', rule: 'stale', counting: 'delta' } } }), /sensors\.shop\.watch\."no orders!": a rule's name is/],
    ['rule as a list', PROBE_SENSOR({ watch: { 'no-orders': { metric: 'orders', rule: ['stale'], counting: 'delta' } } }), /sensors\.shop\.watch\.no-orders: rule is \["stale"\], not one of/],
    ['rule toString', PROBE_SENSOR({ watch: { t: { metric: 'orders', rule: 'toString' } } }), /sensors\.shop\.watch\.t: rule is "toString", not one of/],
    ['a constructor field', PROBE_SENSOR({ watch: { 'no-orders': { metric: 'orders', rule: 'stale', counting: 'delta', constructor: 1 } } }), /sensors\.shop\.watch\.no-orders: no "constructor" field/],
    ['a control character in a title', PROBE_SENSOR({ watch: { 'no-orders': { metric: 'orders', rule: 'stale', counting: 'delta', title: 'No\u0007orders' } } }), /watch\.no-orders: title is .*plain text of at most 80/],
    ['counting off its list', PROBE_SENSOR({ watch: { 'no-orders': { metric: 'orders', rule: 'stale', counting: 'x' } } }), /watch\.no-orders: counting is "x": one of delta, total/],
    ['a metric off the pattern', PROBE_SENSOR({ watch: { 'no-orders': { metric: 'or ders', rule: 'stale', counting: 'delta' } } }), /watch\.no-orders: metric is "or ders": a probe's metric name/],
    ['a long bad rule name cut to 60', PROBE_SENSOR({ watch: { [`${'x'.repeat(100)} `]: { metric: 'orders', rule: 'stale', counting: 'delta' } } }), /watch\."x{59}: a rule's name/],
  ];
  const got = probe(cases.map(([, m]) => ['sensorProblems', { sensors: { shop: m } }]));
  cases.forEach(([label, , re], i) => {
    assert.equal(got[i].length, 1, `C7: ${label}: one problem: ${JSON.stringify(got[i])}`);
    assert.match(got[i][0], re, `C7: ${label}`);
  });
  // more refusals: a window past sample_days, runway's rate without counting, budget per sample without counting, too many rules, a bad door
  const more = probe([
    ['sensorProblems', { sensors: { shop: PROBE_SENSOR({ sample_days: 14, watch: { w: { metric: 'orders', rule: 'stale', counting: 'delta', window_days: 28 } } }) } }],
    ['sensorProblems', { sensors: { shop: PROBE_SENSOR({ watch: { s: { metric: 'units_on_hand', rule: 'runway', below_days: 14, rate_metric: 'units_sold' } } }) } }],
    ['sensorProblems', { sensors: { shop: PROBE_SENSOR({ watch: { b: { metric: 'spend', rule: 'budget', cap: 400, cumulative: false } } }) } }],
    ['sensorProblems', { sensors: { shop: PROBE_SENSOR({ watch: Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`r${i}`, { metric: 'orders', rule: 'stale', counting: 'delta' }])) }) } }],
    ['sensorProblems', { sensors: { shop: PROBE_SENSOR({ revenue: true, revenue_door: 'yes please' }) } }],
    ['sensorProblems', { sensors: { shop: PROBE_SENSOR({ watch: 'stale' }) } }],
  ]);
  assert.match(more[0].join('\n'), /watch\.w: window_days is 28: a whole number from 1 to 14 \(the sensor keeps 14 days of samples\)/, 'C7: window_days past sample_days');
  assert.match(more[1].join('\n'), /watch\.s: counting is required on a runway rule with rate_metric/, 'C7: runway rate without counting');
  assert.match(more[2].join('\n'), /watch\.b: counting is required on a budget rule with cumulative false/, 'C7: budget per sample without counting');
  assert.deepEqual(more[3], ['settings sensors.shop: watch has 51 rules, at most 50'], 'C7: at most 50 rules');
  assert.match(more[4].join('\n'), /revenue_door is the id of the owner's revenue one-way-door question/, 'C7: revenue_door not a question id');
  assert.match(more[5].join('\n'), /sensors\.shop: watch is an object of named rules/, 'C7: watch not an object');
  assert.match(problems(PROBE_SENSOR({ watch: { w: { metric: 'orders', rule: 'stale', counting: 'delta', window_days: 28 } } }), { sample_days: 14 }).join('\n'), /watch\.w: window_days is 28: a whole number from 1 to 14/, 'C7: sensor_defaults\' sample_days bounds a window in validate');
  assert.match(problems({ url: 'https://example.com/', triage: { quiet_days: 0 } }).join('\n'), /triage\.quiet_days is a whole number/, 'C9: quiet_days is checked on a URL check too');
  const bad52 = problems(PROBE_SENSOR({ watch: Object.fromEntries(Array.from({ length: 52 }, (_, i) => [`r${i}`, { metric: 'orders', rule: 'nope' }])) }));
  assert.equal(bad52.length, 51, 'C7: 52 bad rules: the cap, and the first 50 rules\' problems');
  assert.ok(!bad52.some((e) => /watch\.r5[01]:/.test(e)), 'C7: rules past the 50th are not checked');
  const defsBad = one('sensorProblems', { sensors: { shop: PROBE_SENSOR() }, sensor_defaults: { revenue: false, revenue_door: 'q-20261206-201211822-supervisor', watch: { x: { metric: 'orders', rule: 'stale', counting: 'delta' } } } });
  for (const k of ['revenue', 'revenue_door', 'watch']) assert.ok(defsBad.some((e) => e.startsWith(`settings sensor_defaults: no "${k}" field`)), `C7: ${k} in sensor_defaults is refused: ${JSON.stringify(defsBad)}`);
  assert.ok(defsBad.length >= 3 && defsBad.slice(-3).every((e) => e.startsWith('settings sensor_defaults: no ')), `C7: sensor_defaults' problems come after each sensor's: ${JSON.stringify(defsBad)}`);
  // every rule of the design, written fully and well, passes
  const all = {
    t: { metric: 'depth', rule: 'threshold', above: 100, for: 3, severity: 3, title: 'Queue backed up', clear_hours: 2 },
    c: { metric: 'variants_unsellable', rule: 'change', direction: 'up', to: 4 },
    s: { metric: 'orders', rule: 'stale', counting: 'total', window_days: 28, p: 0.01, min_events: 3 },
    b: { metric: 'orders', rule: 'baseline', direction: 'down', k: 3, window_days: 14, min_samples: 48, counting: 'delta' },
    r: { metric: 'units_on_hand', rule: 'runway', rate_metric: 'units_sold', counting: 'delta', below_days: 14, window_days: 14 },
    m: { metric: 'spend_usd', rule: 'budget', cap: 400, period: 'month', warn_at: 0.8, cumulative: true },
  };
  assert.deepEqual(problems(PROBE_SENSOR({ revenue_door: 'q-20261206-201211822-supervisor', watch: all })), [], 'C6: every rule, every field');
  // C8: watch on an http sensor
  const http = probe([
    ['sensorProblems', { sensors: { web: { kind: 'http', url: 'https://example.com/health', watch: good } } }],
    ['sensorProblems', { sensors: { web: { url: 'https://example.com/health', watch: good } } }],
  ]);
  for (const [i, label] of [[0, 'kind http'], [1, 'kind left out (http)']]) {
    assert.equal(http[i].length, 1, `C8: ${label}: ${JSON.stringify(http[i])}`);
    assert.match(http[i][0], /sensors\.web: no watch on a URL check/, `C8: ${label}`);
  }
});

test('C9 sensorProblems: triage.quiet_days is a whole number from 1 to below the sensor\'s cache_days', () => {
  const q = (quiet, more = {}, defs) => problems(PROBE_SENSOR({ triage: { min_count: 1, quiet_days: quiet }, ...more }), defs);
  for (const bad of [0, -1, 1.5, '7', 30, 31, null]) {
    const p = q(bad);
    assert.equal(p.length, 1, `C9: quiet_days ${JSON.stringify(bad)}: ${JSON.stringify(p)}`);
    assert.match(p[0], /sensors\.shop: triage\.quiet_days is a whole number of days from 1 to below its cache_days \(30\)/, `C9: quiet_days ${JSON.stringify(bad)}`);
  }
  assert.deepEqual(q(7), [], 'C9: 7 under the default cache_days 30');
  assert.deepEqual(q(29), [], 'C9: 29 under 30');
  assert.match(q(10, { cache_days: 10 }).join(''), /below its cache_days \(10\)/, 'C9: the sensor\'s own cache_days');
  assert.deepEqual(q(9, { cache_days: 10 }), [], 'C9: 9 under its cache_days 10');
  assert.match(q(12, {}, { cache_days: 12 }).join(''), /below its cache_days \(12\)/, 'C9: sensor_defaults\' cache_days');
  assert.match(problems(PROBE_SENSOR(), { triage: { quiet_days: 0 } }).join(''), /triage\.quiet_days/, 'C9: sensor_defaults\' triage');
});

test('C10-C11 sensorEntries keeps a sensor with a bad rule, polling with its good rules and warning; validate still reports it', () => {
  const sensors = { shop: PROBE_SENSOR({ watch: { 'no-orders': { metric: 'orders', rule: 'stale', counting: 'delta' }, broken: { metric: 'orders', rule: 'stale' } } }) };
  const { results: [entries], stderr } = probeRun([['sensorEntries', sensors, {}]]);
  assert.equal(entries.length, 1, `C10: the sensor is polled: ${stderr}`);
  assert.equal(entries[0].name, 'shop');
  assert.deepEqual(entries[0].watch, { 'no-orders': { metric: 'orders', rule: 'stale', counting: 'delta' } }, 'C10: only the good rule');
  assert.match(stderr, /sensor "shop" watch rule "broken" ignored: settings sensors\.shop\.watch\.broken: counting is required/, 'C10: a warning naming the bad rule');
  // watch on a URL check, or watch no object: the sensor polls without it, warned
  const { results: [[web], [notObj]], stderr: e2 } = probeRun([['sensorEntries', { web: { url: 'https://example.com/', watch: { a: { metric: 'x', rule: 'stale', counting: 'delta' } } } }, {}], ['sensorEntries', { shop: PROBE_SENSOR({ watch: 'stale' }) }, {}]]);
  assert.ok(web, 'C10: a URL check with watch still polls');
  assert.equal(web.watch, undefined, 'C10: a URL check polls, its watch dropped');
  assert.ok(notObj, 'C10: a sensor whose watch is no object still polls');
  assert.equal(notObj.watch, undefined, 'C10: watch no object: the sensor polls without it');
  const { results: [[kindDef]] } = probeRun([['sensorEntries', { shop: { probe: 'project/sensors/shop.mjs', watch: { 'no-orders': { metric: 'orders', rule: 'stale', counting: 'delta' } } } }, { kind: 'probe' }]]);
  assert.deepEqual(Object.keys(kindDef?.watch ?? {}), ['no-orders'], 'C10: a probe by sensor_defaults\' kind keeps its rules');
  assert.match(e2, /sensor "web" watch rule \(all\) ignored: .*no watch on a URL check/, 'C10: warned');
  // a sensor-level problem still drops the whole sensor
  const many = Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`r${i}`, { metric: 'orders', rule: 'stale', counting: 'delta' }]));
  const { results: [[capped]], stderr: e3 } = probeRun([['sensorEntries', { shop: PROBE_SENSOR({ watch: many }) }, {}]]);
  assert.equal(Object.keys(capped?.watch ?? {}).length, 50, 'C10: 51 good rules: the sensor polls with the first 50');
  assert.match(e3, /watch rule "r50" ignored: past the 50 rules a sensor takes/, 'C10: the 51st is warned');
  const { results: [[short]], stderr: e4 } = probeRun([['sensorEntries', { shop: PROBE_SENSOR({ watch: { long: { metric: 'orders', rule: 'stale', counting: 'delta', window_days: 28 }, fits: { metric: 'orders', rule: 'stale', counting: 'delta', window_days: 14 } } }) }, { sample_days: 14 }]]);
  assert.deepEqual(Object.keys(short?.watch ?? {}), ['fits'], 'C10: sensor_defaults\' sample_days bounds a rule\'s window');
  assert.match(e4, /watch rule "long" ignored: .*window_days is 28/, 'C10: the long window is warned');
  const { results: [[shopD, webD]], stderr: e5 } = probeRun([['sensorEntries', { shop: { kind: 'probe', probe: 'project/sensors/shop.mjs' }, web: { url: 'https://example.com/' } }, { revenue: false, revenue_door: 'q-20261206-201211822-supervisor', watch: { x: { metric: 'orders', rule: 'stale', counting: 'delta' } }, timeout_s: 5 }]]);
  for (const [e, label] of [[shopD, 'a probe'], [webD, 'a URL check']]) {
    assert.ok(e, `C10: ${label} still polls under such defaults`);
    for (const k of ['revenue', 'revenue_door', 'watch']) assert.equal(e[k], undefined, `C10: ${label} takes no ${k} from sensor_defaults`);
  }
  assert.equal(shopD.timeout_s, 5, 'C10: other defaults still apply');
  assert.match(e5, /sensor_defaults: revenue, revenue_door, watch ignored: each sensor says its own/, 'C10: warned');
  const { stderr: e6 } = probeRun([['sensorEntries', { watcher: { url: 'https://example.com/', watch: { a: { metric: 'x', rule: 'stale', counting: 'delta' } } } }, {}]]);
  assert.match(e6, /sensor "watcher" watch rule \(all\) ignored: no watch on a URL check/, 'C10: the reason is the watch\'s, whatever the sensor is named');
  const { results: [none] } = probeRun([['sensorEntries', { shop: PROBE_SENSOR({ revenue: 'no' }) }, {}]]);
  assert.deepEqual(none, [], 'C10: a bad revenue mark is the sensor\'s, which is not polled');
  // C11: validate, on main's settings
  fresh();
  const f = path.join(old, SETTINGS);
  const txt = fs.readFileSync(f, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  fs.mkdirSync(path.join(old, 'docs/devteam/project/sensors'), { recursive: true });
  fs.writeFileSync(path.join(old, 'docs/devteam/project/sensors/shop.mjs'), 'console.log(JSON.stringify({ kind: "metric", name: "orders", value: 1 }));\n');
  try {
    fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify({ ...JSON.parse(m[1]), sensors }, null, 2)));
    const bad = F.run(old, ['validate']);
    assert.equal(bad.status, 1, `C11: validate fails: ${bad.out}`);
    assert.match(bad.out, /^error: settings sensors\.shop\.watch\.broken: counting is required on a stale rule/m, 'C11');
    fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify({ ...JSON.parse(m[1]), sensors: { shop: PROBE_SENSOR({ watch: { 'no-orders': sensors.shop.watch['no-orders'] } }) } }, null, 2)));
    const good = F.run(old, ['validate']);
    assert.doesNotMatch(good.out, /sensors\.shop/, `C11: the good rule alone: nothing about the sensor: ${good.out}`);
  } finally {
    fs.writeFileSync(f, txt);
  }
});

// log-check over a fixture log: the supervisor's monthly file and a ticket's file
const AT = '2026-12-12T10:00:00.000Z';
const month = (by) => path.join(LOG, `${by}-2026-12.jsonl`);
const logCheck = (files) => {
  fresh();
  fs.mkdirSync(LOG, { recursive: true });
  for (const [file, lines] of Object.entries(files)) fs.appendFileSync(path.join(LOG, file), lines.map((o) => line(o)).join(''));
  return F.run(old, ['log-check']);
};
const EPISODE_OPEN = { id: 'o-20261212-100000000-supervisor', type: 'observation', op: 'new', at: AT, by: 'supervisor', subject: 'sensor:shop', kind: 'metric-anomaly', detail: 'Orders: none for 3 days; usually about 1 every 9 hours.', detector: 'sensor', source: 'shop', severity: 2, valence: -1, source_key: 'watch:shop:no-orders:2026-12-12T10:00:00.000Z', measure: { value: 0 }, episode: { rule: 'shop/no-orders', state: 'open', count: 1, opened_at: AT }, expected: { value: 2.6, low: 1, high: 4 }, window: { from: '2026-11-14T10:00:00.000Z', to: AT, covered: 0.93 }, projection: { text: 'usually about 1 every 9 h; none for 72 h', at: '2026-12-13T10:00:00Z', value: 0 }, concerns: ['sensor:shop/orders', 'record:lead/count'] };
const EPISODE_UPDATE = { ...EPISODE_OPEN, id: 'o-20261213-100000000-supervisor', at: '2026-12-13T10:00:00.000Z', refs: [EPISODE_OPEN.id], measure: { value: 0 }, episode: { rule: 'shop/no-orders', state: 'update', count: 2, opened_at: AT } };
const EPISODE_CLOSE = { ...EPISODE_OPEN, id: 'o-20261212-110000000-supervisor', at: '2026-12-12T11:00:00.000Z', valence: 1, refs: [EPISODE_OPEN.id], episode: { rule: 'shop/no-orders', state: 'close', count: 4, opened_at: AT, reason: 'rule removed' } };
const SCENARIO = { id: 'f-20261212-100000000-supervisor', type: 'scenario', op: 'new', at: AT, by: 'supervisor', title: 'Orders over the 28 days to 1 Feb total more than 60', because: 'December ran at 2.6 a day.', series: 'sensor:shop/orders', reduce: 'sum', window_days: 28, expect: { above: 60 }, horizon: '2027-02-01T00:00:00.000Z', p: 0.7, goal: 'g-20261128-191452549-supervisor', refs: [EPISODE_OPEN.id] };
const SCORED = { id: SCENARIO.id, type: 'scenario', op: 'set', at: '2027-02-01T06:00:00.000Z', by: 'supervisor', outcome: 'hit', value: 64, brier: 0.09, scored_at: '2027-02-01T06:00:00.000Z' };

test('C12-C13 log-check accepts episode lines with concerns, and a scenario new and its score; concerns past 10 refs or off the pattern is refused', () => {
  const ok = logCheck({ 'supervisor-2026-12.jsonl': [EPISODE_OPEN, EPISODE_UPDATE, EPISODE_CLOSE, SCENARIO, SCORED] });
  assert.equal(ok.status, 0, `C12: log-check passes: ${ok.out}\n${ok.err}`);
  assert.doesNotMatch(`${ok.out}\n${ok.err}`, /episode|expected|window|projection|concerns|scenario|set aside|unknown/i, 'C12: no line or field set aside as unknown');
  const refused = (o, re, label) => {
    const r = logCheck({ 'supervisor-2026-12.jsonl': [o] });
    assert.notEqual(r.status, 0, `${label}: log-check fails: ${r.out}`);
    assert.match(`${r.out}\n${r.err}`, re, label);
  };
  refused({ ...EPISODE_OPEN, concerns: Array.from({ length: 11 }, (_, i) => `sensor:shop/m${i}`) }, /observation\.concerns has more than 10 items/, 'C13: 11 refs');
  refused({ ...EPISODE_OPEN, concerns: ['shop/orders'] }, /observation\.concerns\[0\] "shop\/orders" does not match/, 'C13: a ref off the pattern');
  refused({ ...EPISODE_OPEN, concerns: ['sensor:bad name/x'] }, /observation\.concerns\[0\]/, 'C13: a sensor name off SENSOR_NAME');
  refused({ ...EPISODE_OPEN, episode: { ...EPISODE_OPEN.episode, state: 'reopened' } }, /observation\.episode\.state must be one of open, update, close/, 'C12: an episode state off the list');
  refused({ ...EPISODE_OPEN, episode: { rule: 'shop/no-orders', state: 'open', opened_at: AT } }, /observation\.episode\.count is required/, 'C12: an episode without its count');
  refused({ ...SCENARIO, id: 'f-20261212-100000001-supervisor', p: 1 }, /scenario\.p must be at most 0\.99/, 'C12: p past 0.99');
  refused({ ...SCENARIO, id: 'f-20261212-100000002-supervisor', outcome: 'hit' }, /scenario\.outcome is set later, not at creation/, 'C12: a score on the new line');
  refused({ ...SCENARIO, id: 'o-20261212-100000003-supervisor' }, /a scenario id looks like f-/, 'C12: a scenario id is f-');
});

test('C14-C15 log-check refuses a scenario set line changing title, and scenario lines from a ticket writer', () => {
  const t = logCheck({ 'supervisor-2026-12.jsonl': [SCENARIO, { ...SCORED, title: 'Orders total more than 50' }] });
  assert.notEqual(t.status, 0, `C14: log-check fails: ${t.out}`);
  assert.match(t.out, /supervisor may not set scenario\.title/, 'C14');
  const ticket = 'kit-1332-records-contract';
  const w = logCheck({ 'supervisor-2026-12.jsonl': [SCENARIO], [`${ticket}.jsonl`]: [{ ...SCORED, by: ticket }, { ...SCENARIO, id: `f-20261212-100000004-${ticket}`, by: ticket }] });
  assert.notEqual(w.status, 0, `C15: log-check fails: ${w.out}`);
  assert.match(w.out, /ticket may not change scenario lines/, 'C15: a ticket writer\'s set');
  assert.match(w.out, /ticket may not create scenario lines/, 'C15: a ticket writer\'s new');
});

test('C16-C19 seriesAllowed: revenue false is allowed; otherwise only a private repo or the owner\'s Yes to its revenue door, read once a process', () => {
  fresh();
  const calls = () => fake.ghCalls().length;
  let n = calls();
  assert.deepEqual(one('seriesAllowed', PROBE_SENSOR({ name: 'shop' })), { ok: true, via: 'not-revenue' }, 'C16');
  assert.deepEqual(probe([['seriesAllowed', null], ['seriesAllowed', { revenue: false }]]).map((r) => r.reason), ['bad-sensor', 'bad-sensor'], 'C16: no entry, or one without its name: bad-sensor');
  assert.equal(calls(), n, 'C16: no visibility read for a sensor that is not revenue');
  const revenue = [PROBE_SENSOR({ name: 'shop', revenue: undefined }), PROBE_SENSOR({ name: 'shop', revenue: true })];
  for (const [vis, reason] of [['PUBLIC', 'repo-public'], ['INTERNAL', 'repo-internal'], ['FAIL', 'repo-unread'], ['HANG', 'repo-timeout'], ['private', 'repo-unread'], ['PRIVATE extra', 'repo-unread']]) {
    fake.visibility(vis);
    const got = probe(revenue.map((m) => ['seriesAllowed', m]), { ghTimeoutMs: vis === 'HANG' ? 1000 : undefined });
    for (const [i, label] of [[0, 'no revenue field'], [1, 'revenue true']]) {
      assert.equal(got[i].ok, false, `C17: ${label} on ${vis} is held: ${JSON.stringify(got[i])}`);
      assert.equal(got[i].reason, reason, `C17: ${label} on ${vis}`);
      assert.match(got[i].why, /counts as revenue/, `C17: ${label} on ${vis} says why`);
      if (vis === 'HANG') assert.match(got[i].why, /within 1 s/, 'C17: DEVTEAM_GH_TIMEOUT_MS sets the timeout');
    }
  }
  fake.visibility('PRIVATE');
  assert.deepEqual(probe(revenue.map((m) => ['seriesAllowed', m])), [{ ok: true, via: 'private' }, { ok: true, via: 'private' }], 'C18: PRIVATE');
  assert.deepEqual(fake.ghCalls().at(-1).args, ['repo', 'view', 'github.com/acme-co/widgets', '--json', 'visibility', '--jq', '.visibility'], "C18: origin's repo by name, on github.com");
  // the owner's Yes to a revenue one-way door opens it on a public repo, with no visibility read
  fake.visibility('PUBLIC');
  const q = F.ok(old, ['ask', '--question', 'May this instance record revenue (order counts from the shop sensor) in its log, in git for good and public on a public repo?', '--class', 'one-way-door', '--scope', 'revenue', '--kind', 'one-way-door', '--choices', YN, '--recommendation', 'Yes', '--stake', '1', '--urgency', '1'], SUP).split('\n')[0].trim();
  const asked = F.ok(old, ['ask', '--question', 'May this instance write order counts to its log for the stock sensor?', '--kind', 'one-way-door', '--choices', YN, '--recommendation', 'Yes', '--stake', '1', '--urgency', '1'], SUP).split('\n')[0].trim();
  const plain = F.ok(old, ['ask', '--question', 'Should the shop sensor\'s order counts be shown weekly?', '--choices', YN, '--recommendation', 'Yes', '--stake', '1', '--urgency', '1'], SUP).split('\n')[0].trim();
  F.ok(old, ['answer', plain, '--choice', 'Yes']);
  F.ok(old, ['answer', asked, '--choice', 'Yes']);
  const scoped = F.ok(old, ['ask', '--question', 'May this instance delete the old release branch for good?', '--class', 'one-way-door', '--scope', 'release', '--kind', 'one-way-door', '--choices', YN, '--recommendation', 'Yes', '--stake', '1', '--urgency', '1'], SUP).split('\n')[0].trim();
  F.ok(old, ['answer', scoped, '--choice', 'Yes']);
  n = calls();
  const before = probe([['seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true, revenue_door: q })]])[0];
  assert.equal(before.ok, false, `C18: the door unanswered holds: ${JSON.stringify(before)}`);
  assert.match(before.why, /has no Yes of the owner's own/, 'C18: and says so');
  F.ok(old, ['answer', q, '--choice', 'Yes']);
  n = calls();
  assert.deepEqual(one('seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true, revenue_door: q })), { ok: true, via: 'door', question: q }, 'C18: revenue_door answered Yes');
  assert.equal(calls(), n, 'C18: an open door reads no visibility');
  const shut = probe([
    ['seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true, revenue_door: asked })],
    ['seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true, revenue_door: plain })],
    ['seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true, revenue_door: 'q-20261212-000000000-supervisor' })],
  ]);
  assert.deepEqual(shut.map((r) => r.ok), [false, false, false], 'C18: another door the owner answered Yes, a question that is no door, and no question each hold on a public repo');
  assert.match(shut[0].why, /is not this instance's revenue question/, 'C18: another one-way door\'s Yes leaves the gate shut (ruling d-20261212-153530300)');
  const other = one('seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true, revenue_door: scoped }));
  assert.equal(other.ok, false, `C18: a door of class one-way-door with another scope, answered Yes, holds: ${JSON.stringify(other)}`);
  assert.match(other.why, /is not this instance's revenue question/, 'C18: and says so');
  assert.match(shut[1].why, /not a one-way-door question/, 'C18: no door');
  assert.match(shut[2].why, /names no question/, 'C18: no question');
  const noDoor = F.ok(old, ['ask', '--question', 'May this instance record revenue (refund counts from the shop sensor) in its log, in git for good?', '--class', 'one-way-door', '--scope', 'revenue', '--kind', 'one-way-door', '--choices', YN, '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', 'a different figure from the same sensor'], SUP).split('\n')[0].trim();
  F.ok(old, ['answer', noDoor, '--choice', 'No']);
  const chatDoor = F.ok(old, ['ask', '--question', 'May this instance record revenue (basket sizes from the shop sensor) in its log, in git for good?', '--class', 'one-way-door', '--scope', 'revenue', '--kind', 'one-way-door', '--choices', YN, '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', 'a different figure from the same sensor'], SUP).split('\n')[0].trim();
  F.ok(old, ['answer', chatDoor, 'Yes', '--from-chat', '--said', 'Yes, go ahead'], SUP);
  const doors = probe([['seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true, revenue_door: noDoor })], ['seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true, revenue_door: chatDoor })]]);
  assert.equal(doors[0].ok, false, `C18: a door the owner answered No holds: ${JSON.stringify(doors[0])}`);
  assert.equal(doors[1].ok, false, `C18: a Yes the supervisor recorded from chat holds: ${JSON.stringify(doors[1])}`);
  for (const r of doors) assert.match(r.why, /has no Yes of the owner's own/, 'C18: and says so');
  // only the instance's own question (supervisor.md Revenue; rulings d-20261212-181215579, d-20261212-192038603): asked with no --goal or --ticket,
  // its scope exactly revenue; a goal's or a ticket's revenue door, or a scope in another case or with a space, holds when answered Yes
  const ask = (figure, extra) => F.ok(old, ['ask', '--question', `May this instance record revenue (${figure} from the shop sensor) in its log, in git for good?`, '--class', 'one-way-door', '--kind', 'one-way-door', '--choices', YN, '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', 'a different figure from the same sensor', ...extra], SUP).split('\n')[0].trim();
  const goalDoor = ask('return counts', ['--scope', 'revenue', '--goal', 'g-20261212-000000000-supervisor']);
  const upper = ask('coupon counts', ['--scope', 'Revenue']);
  const spaced = ask('cart counts', ['--scope', 'revenue ']);
  const ticketDoor = ask('refund amounts', ['--scope', 'revenue', '--ticket', 'kit-9-shop-refunds']);
  for (const id of [goalDoor, upper, spaced, ticketDoor]) F.ok(old, ['answer', id, '--choice', 'Yes']);
  const strict = probe([goalDoor, upper, spaced, ticketDoor].map((id) => ['seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true, revenue_door: id })]));
  assert.equal(strict[0].ok, false, `C18: a goal's one-way door scoped revenue, answered Yes, holds: ${JSON.stringify(strict[0])}`);
  assert.equal(strict[1].ok, false, `C18: a door scoped Revenue, answered Yes, holds: ${JSON.stringify(strict[1])}`);
  assert.equal(strict[2].ok, false, `C18: a door scoped 'revenue ', answered Yes, holds: ${JSON.stringify(strict[2])}`);
  assert.equal(strict[3].ok, false, `C18: a ticket's one-way door scoped revenue, answered Yes, holds: ${JSON.stringify(strict[3])}`);
  // a door that approves other acts (ruling d-20261212-201258523), answered Yes, holds
  const approvesDoor = ask('discount totals', ['--scope', 'revenue', '--approves', 'chore-aaa,chore-bbb']);
  F.ok(old, ['answer', approvesDoor, '--choice', 'Yes']);
  const ap = one('seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true, revenue_door: approvesDoor }));
  assert.equal(ap.ok, false, `C18: a door that approves other acts, answered Yes, holds: ${JSON.stringify(ap)}`);
  for (const r of strict) assert.match(r.why, /is not this instance's revenue question \(a one-way door asked --class one-way-door --scope revenue and bound to nothing[;)]/, 'C18: and says so');
  assert.match(strict[0].why, /; its goal binds it\)/, 'C18: the goal named');
  assert.match(strict[3].why, /; its ticket binds it\)/, 'C18: the ticket named');
  // every binding shuts it, not one more case (ruling d-20261212-201258523): the door asked with --approves,
  // answered Yes, holds; and so does a door with any binding field of the question type, as the schema has
  // them, each named in why. A field the schema gains is a binding until the kit names it as binding nothing
  assert.match(ap.why, /and bound to nothing; its approves binds it\)/, `C18: the approves named: ${ap.why}`);
  const UNBOUND = ['from', 'via', 'via_label', 'owner_act', 'person', 'kind', 'class', 'scope', 'question', 'context', 'options', 'choices', 'links', 'rule_scope', 'recommendation', 'confidence', 'default', 'deadline', 'stake', 'urgency', 'evidence', 'note', 'why_asked', 'new_because', 'no_default', 'owner_said', 'owner_said_turn', 'owner_said_at', 'status', 'reason', 'answer', 'said', 'turn', 'said_at', 'answer_seen', 'autonomy', 'standing_rule', 'secrets_posted', 'result', 'declined', 'question_hash', 'files', 'choice', 'reading', 'corrected', 'reading_void', 'reading_withdrawn', 'rebind', 'rebind_void', 'not_answer', 'words_part', 'words_whole'];
  const props = SCHEMA.$defs.types.question.properties;
  const BINDINGS = Object.keys(props).filter((k) => !UNBOUND.includes(k));
  for (const k of ['approves', 'blocks', 're', 'goal', 'ticket', 'sensor']) assert.ok(BINDINGS.includes(k), `C18: ${k} is a binding`);
  // the door's own new line, in whichever file of the log holds it
  const [logFile, doorLine] = fs.readdirSync(LOG).map((n) => path.join(LOG, n)).flatMap((p) => fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => [p, JSON.parse(l)])).find(([, o]) => o.id === q && o.type === 'question' && o.op === 'new');
  const sample = (p) => { const t = [].concat(p.type ?? 'string').find((x) => x !== 'null'); return t === 'array' ? ['x'] : t === 'object' ? { x: 'y' } : t === 'boolean' ? true : t === 'number' || t === 'integer' ? 1 : 'x'; };
  const t0 = Date.now() - 200;
  const bound = BINDINGS.map((k, i) => {
    const at = new Date(t0 + i).toISOString();
    const id = `q-${at.slice(0, 10).replaceAll('-', '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    // a field that goes with another (paths and seen ride on about_turn) carries it, as the reader keeps it
    const turn = { about_turn: 'u-20261212-100000000-owner', seen: 'u-20261212-100000000-owner' };
    const more = k === 'paths' ? turn : k === 'seen' ? { about_turn: turn.about_turn } : {};
    return { ...doorLine, id, at, question: `${doorLine.question} (bound by ${k})`, [k]: sample(props[k]), ...more };
  });
  fs.appendFileSync(logFile, bound.map(({ v: _, ...o }) => line(o)).join(''));
  const each = probe(bound.map((o) => ['seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true, revenue_door: o.id })]));
  BINDINGS.forEach((k, i) => {
    const full = (x) => !(x === undefined || x === null || x === '' || x === false || (Array.isArray(x) && !x.length) || (typeof x === 'object' && !Object.keys(x).length));
    const named = BINDINGS.find((b) => full(bound[i][b]));
    assert.equal(each[i].ok, false, `C18: a revenue door bound by its ${k} holds: ${JSON.stringify(each[i])}`);
    assert.match(each[i].why, new RegExp(`and bound to nothing; its ${named} binds it\\)`), `C18: a revenue door bound by its ${k} says so: ${each[i].why}`);
  });
  assert.deepEqual(one('seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true, revenue_door: q })), { ok: true, via: 'door', question: q }, 'C18: the instance\'s own door, bound to nothing, still opens');
  // a revenue_door that is no text says it is not a q- id, even when it holds one
  const arr = one('seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true, revenue_door: [q] }));
  assert.equal(arr.ok, false, `C18: a revenue_door that is a list holds: ${JSON.stringify(arr)}`);
  assert.match(arr.why, /, and its revenue_door \["q-[0-9-]+-supervisor"\] is not a q- id:/, `C18: a revenue_door that is no text is not a q- id: ${arr.why}`);
  // a revenue mark that is no boolean counts as revenue
  assert.deepEqual(probe([['seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: 'false' })]])[0].reason, 'repo-public', 'C17: revenue "false" (text) counts as revenue');
  // origin: one fetch url, every push url the same repo, a GitHub repo; else repo-unknown, with no gh read
  fake.visibility('PRIVATE');
  const origin = (args) => F.g(['remote', ...args], old);
  const unknown = (label) => {
    n = calls();
    const r = probe([['seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true })]])[0];
    assert.equal(r.reason, 'repo-unknown', `C17: ${label} is held: ${JSON.stringify(r)}`);
    assert.equal(calls(), n, `C17: ${label}: no gh read`);
    assert.doesNotMatch(r.why, /SECRET/, `C17: ${label}: why names no part of a credential`);
  };
  try {
    origin(['set-url', '--push', 'origin', 'git@github.com:acme-co/public-mirror.git']);
    unknown('origin pushing to another repo');
  } finally { F.g(['config', '--unset-all', 'remote.origin.pushurl'], old); }
  try {
    origin(['set-url', '--add', 'origin', 'git@github.com:acme-co/other.git']);
    origin(['set-url', '--push', 'origin', 'git@github.com:acme-co/widgets.git']);
    unknown('origin with two fetch urls (pushing to the first)');
  } finally { F.g(['config', '--unset-all', 'remote.origin.pushurl'], old); origin(['set-url', '--delete', 'origin', 'other\\.git']); }
  try {
    origin(['set-url', 'origin', path.join(F.base, 'origin.git')]);
    unknown('origin naming no GitHub repo');
  } finally { origin(['set-url', 'origin', 'git@github.com:acme-co/widgets.git']); }
  for (const u of ['https://github.com?access_token=SECRET123/acme-co/widgets', 'https://ghe.example.com#SECRET123/acme-co/widgets', 'https://ghe.example.com:SECRET123/acme-co/widgets']) {
    try {
      origin(['set-url', 'origin', u]);
      unknown(`an origin with a token before its path (${u.split('SECRET')[0]}…)`);
    } finally { origin(['set-url', 'origin', 'git@github.com:acme-co/widgets.git']); }
  }
  try {
    origin(['set-url', '--push', 'origin', 'https://github.com?access_token=SECRET123/acme-co/widgets']);
    unknown('a push url with a token before its path');
  } finally { F.g(['config', '--unset-all', 'remote.origin.pushurl'], old); }
  assert.equal(probe([['seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true })]])[0].ok, true, 'C18: origin put back, PRIVATE allows again');
  // gh reads the repo by its full name, without GH_HOST or GH_REPO
  probe([['seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true })]], { env: { GH_HOST: 'ghe.example.com', GH_REPO: 'acme-co/public' } });
  assert.deepEqual(fake.ghCalls().at(-1).env, {}, 'C18: gh runs without GH_HOST or GH_REPO');
  // C19: one visibility read a process, however many calls need it
  fake.visibility('PRIVATE');
  n = calls();
  const many = probe(Array.from({ length: 5 }, () => ['seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: undefined })]));
  assert.deepEqual(many.map((r) => r.ok), [true, true, true, true, true], 'C19: allowed five times');
  assert.equal(calls() - n, 1, 'C19: one gh read in the process');
  fake.visibility('PUBLIC');
  n = calls();
  probe(Array.from({ length: 3 }, () => ['seriesAllowed', PROBE_SENSOR({ name: 'shop', revenue: true })]));
  assert.equal(calls() - n, 1, 'C19: one gh read in a process where each is held');
});

// kit-1653: DEVTEAM_GH_TIMEOUT_MS is a test's knob, read only while DEVTEAM_TEST is set (non-empty); without it a
// gh slower than the knob, and well inside the real 5 s, is waited for
test('C17b seriesAllowed: without DEVTEAM_TEST, DEVTEAM_GH_TIMEOUT_MS is ignored and a gh slower than it is waited for; with it, the read times out', () => {
  fresh();
  fake.visibility('SLOW 1000 PRIVATE');
  const revenue = PROBE_SENSOR({ name: 'shop', revenue: true });
  assert.deepEqual(probe([['seriesAllowed', revenue]], { env: { DEVTEAM_GH_TIMEOUT_MS: '200', DEVTEAM_TEST: '' } }), [{ ok: true, via: 'private' }], 'C17b: without DEVTEAM_TEST, gh gets its 5 s');
  const [short] = probe([['seriesAllowed', revenue]], { env: { DEVTEAM_GH_TIMEOUT_MS: '200', DEVTEAM_TEST: '1' } });
  assert.equal(short.reason, 'repo-timeout', `C17b: with DEVTEAM_TEST: ${JSON.stringify(short)}`);
  assert.match(short.why, /within 0\.2 s/, 'C17b: with DEVTEAM_TEST, DEVTEAM_GH_TIMEOUT_MS sets the timeout');
});

// The ruling on task-1 (m-20261212-140944291-supervisor): the schema's other refusals, and the
// rule defaults kit-1333 reads, each pinned.
test('C22 log-check refuses the contract\'s other bad lines; WATCH_RULE_SHAPE keeps its defaults and required fields', () => {
  const refused = (files, re, label) => {
    const r = logCheck(files);
    assert.notEqual(r.status, 0, `${label}: log-check fails: ${r.out}`);
    assert.match(`${r.out}\n${r.err}`, re, label);
  };
  const sup = (o) => ({ 'supervisor-2026-12.jsonl': [o] });
  refused(sup({ ...EPISODE_OPEN, concerns: ['sensor:shop/orders', 'sensor:shop/orders'] }), /observation\.concerns/, 'C22: a ref repeated in concerns');
  refused(sup({ ...EPISODE_OPEN, concerns: [] }), /observation\.concerns/, 'C22: concerns empty');
  const { series, ...noSeries } = SCENARIO;
  refused(sup({ ...noSeries, id: 'f-20261212-100000005-supervisor' }), /scenario\.series/, 'C22: a scenario new line without its series');
  refused(sup({ ...EPISODE_OPEN, episode: { ...EPISODE_OPEN.episode, extra: 1 } }), /observation\.episode\.extra/, 'C22: an unknown key in episode');
  // an unknown top-level field is set aside as a newer kit's, as on every type (S16), never stored
  const extra = logCheck(sup({ ...SCENARIO, id: 'f-20261212-100000006-supervisor', mood: 'hopeful' }));
  assert.equal(extra.status, 0, `C22: an unknown scenario field is set aside, not refused: ${extra.out}`);
  assert.match(`${extra.out}\n${extra.err}`, /a newer kit's line, or a mistyped name: upgrade, or check supervisor-2026-12\.jsonl:1: scenario\.mood/, 'C22: an unknown scenario field is set aside, named');
  refused(sup({ ...EPISODE_OPEN, window: { from: AT, to: AT, covered: 1.5 } }), /observation\.window\.covered/, 'C22: window.covered past 1');
  refused({ 'supervisor-2026-12.jsonl': [SCENARIO], 'owner-2026-12.jsonl': [{ ...SCORED, by: 'owner' }] }, /owner may not change scenario lines/, 'C22: the owner scoring a scenario');
  // the defaults and required fields, as one table
  const shape = one('WATCH_RULE_SHAPE');
  const defaults = (fields) => Object.fromEntries(Object.entries(fields).filter(([, d]) => d.default !== undefined).map(([k, d]) => [k, d.default]));
  const required = (fields) => Object.keys(fields).filter((k) => fields[k].required);
  assert.deepEqual({
    max_rules: shape.max_rules, common: defaults(shape.common), common_required: required(shape.common),
    rules: Object.fromEntries(Object.entries(shape.rules).map(([n, r]) => [n, { defaults: { ...defaults(r.fields), ...(r.defaults ?? {}) }, required: required(r.fields), one_of: r.one_of ?? null, needs: r.needs ?? null }])),
  }, {
    max_rules: 50, common: { severity: 2, clear_hours: 1 }, common_required: ['metric'],
    rules: {
      threshold: { defaults: { for: 1 }, required: [], one_of: ['above', 'below'], needs: null },
      change: { defaults: { direction: 'any', clear_hours: 6 }, required: [], one_of: null, needs: null },
      stale: { defaults: { window_days: 28, p: 0.01, min_events: 3 }, required: ['counting'], one_of: null, needs: null },
      baseline: { defaults: { direction: 'both', k: 3, window_days: 14, min_samples: 48 }, required: [], one_of: null, needs: null },
      runway: { defaults: { window_days: 14 }, required: ['below_days'], one_of: null, needs: [{ field: 'counting', when: 'rate_metric' }] },
      budget: { defaults: { period: 'month', warn_at: 0.8, cumulative: true, severity: 3 }, required: ['cap'], one_of: null, needs: [{ field: 'counting', when: 'cumulative', is: false }] },
    },
  }, 'C22: WATCH_RULE_SHAPE\'s defaults, required fields, one_of and needs');
});

test('C20 seriesFake reads the fixtures as seriesSamples will; SERIES_REF is the schema\'s pattern, in the kit and in the fake', () => {
  const read = seriesFake();
  assert.deepEqual(read('sensor:shop/orders'), [
    { t: Date.parse('2026-12-01T09:00:00.000Z'), value: 1, unit: null }, { t: Date.parse('2026-12-01T10:05:00.000Z'), value: 2, unit: null },
    { t: Date.parse('2026-12-02T09:00:00.000Z'), value: 0, unit: null }, { t: Date.parse('2026-12-02T12:30:00.000Z'), value: 3, unit: null },
  ], 'C20: only that metric, oldest first');
  assert.deepEqual(read('sensor:shop/orders', { since: Date.parse('2026-12-02T00:00:00.000Z') }).map((s) => s.value), [0, 3], 'C20: since');
  assert.deepEqual(read('sensor:shop/sold/variant.a').map((s) => s.value), [1], 'C20: a metric holding a /');
  assert.deepEqual(read('sensor:shop/refunds'), [], 'C20: a metric never printed');
  assert.deepEqual(read('sensor:nosuch/orders'), [], 'C20: a sensor with no fixture');
  assert.throws(() => read('record:lead/count'), /not a sensor series ref/, 'C20: a record ref');
  assert.throws(() => read('shop/orders'), /not a sensor series ref/, 'C20: no kind');
  const given = seriesFake({ 'sensor:shop/orders': [{ at: '2026-12-03T00:00:00.000Z', value: 5 }, { t: Date.parse('2026-12-02T00:00:00.000Z'), value: 4, unit: 'orders' }], 'sensor:x/units_on_hand': 'shop' });
  assert.deepEqual(given('sensor:shop/orders'), [{ t: Date.parse('2026-12-02T00:00:00.000Z'), value: 4, unit: 'orders' }, { t: Date.parse('2026-12-03T00:00:00.000Z'), value: 5, unit: null }], 'C20: samples given inline');
  assert.deepEqual(given('sensor:x/units_on_hand').map((s) => s.value), [40, 38], 'C20: a fixture named for another ref');
  assert.ok(fs.existsSync(path.join(FIXTURES, 'shop.jsonl')));
  const schemaRef = SCHEMA.$defs.types.observation.properties.concerns.items.pattern;
  assert.equal(one('SERIES_REF'), new RegExp(schemaRef).source, 'C20: the kit\'s SERIES_REF is the schema\'s pattern');
  assert.equal(FAKE_REF.source, new RegExp(schemaRef).source, 'C20: so is the fake\'s');
  assert.equal(SCHEMA.$defs.types.scenario.properties.series.pattern, schemaRef, 'C20: a scenario\'s series too');
});
