// salience-settings@1 (kit-1303): the supervisor's settings production_sensors, salience and
// telemetry_kinds. Their kit defaults and ranges (SALIENCE_BOUNDS), the merge readers get
// (salienceSettings), what validate refuses (salienceSettingsProblems, from sensorProblems), and their
// rows on the Settings page (SETTINGS_WORDS, SETTING_SHAPES). The binding of a change to a
// signal-tuning decision is kit-1304's; telemetry_kinds' refusal of the kit's own kinds is kit-1307's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { kit, fleetFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
const SETTINGS = 'docs/devteam/project/settings.md';
// a const's object literal in the source, from its opening line to the next `};` or `});` at the margin
const sourceBlock = (start) => { const i = SRC.indexOf(start); assert.ok(i >= 0, `${start} in the kit`); const rest = SRC.slice(i); return rest.slice(0, rest.search(/^}\)?;/m) + 2); };
// the kit's defaults, evaluated from their block as the dashboard-data test does
const DEFAULTS = new Function('KIT_UPSTREAM', `return ${sourceBlock('const SETTINGS_DEFAULTS = {').replace(/^const SETTINGS_DEFAULTS = /, '').replace(/;$/, '')}`)('x');
// SALIENCE_BOUNDS, salienceSettings and salienceSettingsProblems, loaded by themselves: the block from
// SALIENCE_BOUNDS' declaration to sensorProblems', over the kit's defaults, isObj and SENSOR_NAME
const fns = () => {
  const i = SRC.indexOf('const SALIENCE_BOUNDS = '), j = SRC.indexOf('\nfunction sensorProblems(');
  assert.ok(i >= 0 && j > i, 'SALIENCE_BOUNDS … sensorProblems in devteam.mjs');
  const name = SRC.match(/^const SENSOR_NAME = (\/.*\/);$/m);
  assert.ok(name, 'SENSOR_NAME in devteam.mjs');
  const ctx = vm.createContext({ SETTINGS_DEFAULTS: DEFAULTS, isObj: (x) => !!x && typeof x === 'object' && !Array.isArray(x), loadSettings: () => ctx.__settings ?? { salience: DEFAULTS.salience } });
  const out = vm.runInContext(`const SENSOR_NAME = ${name[1]};\n${SRC.slice(i, j)}\n;({ SALIENCE_BOUNDS, salienceSettings, salienceSettingsProblems })`, ctx);
  // what loadSettings() returns to a call with no argument
  out.settings = (s) => { ctx.__settings = s; };
  return out;
};
const plain = (x) => JSON.parse(JSON.stringify(x));

// The design's defaults (Contract salience-settings@1), written out
const DESIGN = {
  authority: { relayed: 0.75, teammate: 0.75, agent: 0.5, inference: 0.3, sensor: { 4: 0.9, 3: 0.75, 2: 0.5, 1: 0.3, 0: 0.15 }, unmarked_factor: 0.5 },
  orient: 0.3, act: 0.45, half_life_days: 7, degraded_lag_ms: 1000,
  throttle: { window_minutes: 15, acts_per_window: 3, acts_per_class_day: 10, questions_per_day: 5, rewake_hours: 4, wakes_per_hour: 6, react_hours: 24 },
  answer_minutes: 60,
};
// what a reader gets: the defaults, with the owner's authority, 1.0, from code
const READ = { ...DESIGN, authority: { owner: 1, ...DESIGN.authority } };
// The design's ranges (Approaches, 'Who sets the numbers'): [least, most, whole numbers only]
const RANGES = {
  'authority.relayed': [0, 0.75], 'authority.teammate': [0, 1], 'authority.agent': [0, 0.75], 'authority.inference': [0, 0.75],
  'authority.sensor.4': [0, 1], 'authority.sensor.3': [0, 1], 'authority.sensor.2': [0, 1], 'authority.sensor.1': [0, 1], 'authority.sensor.0': [0, 1], 'authority.unmarked_factor': [0, 1],
  orient: [0.15, 0.45], act: [0.35, 0.5], half_life_days: [1, 30], degraded_lag_ms: [250, 5000],
  'throttle.window_minutes': [5, 120], 'throttle.acts_per_window': [1, 10, true], 'throttle.acts_per_class_day': [1, 40, true], 'throttle.questions_per_day': [1, 20, true],
  'throttle.rewake_hours': [1, 24], 'throttle.wakes_per_hour': [1, 20, true], 'throttle.react_hours': [1, 72],
  answer_minutes: [15, 1440],
};
// { 'a.b': leaf } of a tree whose leaves are numbers (or [lo, hi, int?] arrays)
const leaves = (o, at = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? leaves(v, `${at}${k}.`) : [[`${at}${k}`, v]]));
// a salience value with one leaf set
const withLeaf = (p, v) => { const o = {}; const ks = p.split('.'); ks.slice(0, -1).reduce((x, k) => (x[k] = {}), o); ks.slice(0, -1).reduce((x, k) => x[k], o)[ks.at(-1)] = v; return o; };

test('salience S1: production_sensors, salience and telemetry_kinds are supervisor settings, each with a words row on the Settings page', { timeout: 300000 }, (t) => {
  // none is the owner's
  const owner = sourceBlock('const OWNER_SETTINGS = {');
  for (const k of ['production_sensors', 'salience', 'telemetry_kinds']) {
    assert.doesNotMatch(owner, new RegExp(`\\b${k}:`), `${k} is not in OWNER_SETTINGS`);
    assert.ok(Object.hasOwn(DEFAULTS, k), `${k} has a kit default in SETTINGS_DEFAULTS`);
  }
  assert.deepEqual([DEFAULTS.production_sensors, DEFAULTS.telemetry_kinds], [{}, []], 'nothing marked, nothing demoted');
  // their rows, from dashboard-data, as the page gets them
  const F = fleetFixture('salience-s1');
  t.after(() => F.done());
  const row = (all, k) => { const e = all.find((x) => x.key === k); assert.ok(e, `settings_all lists ${k}`); return e; };
  const pick = (e) => ({ group: e.group, shown: e.shown, owner_only: e.owner_only, value: e.value, withheld: e.withheld ?? false, default: e.default, set: e.set });
  let all = JSON.parse(F.ok(F.old, ['dashboard-data'])).settings_all;
  assert.deepEqual(pick(row(all, 'production_sensors')), { group: 'Production', shown: 'names', owner_only: null, value: [], withheld: false, default: [], set: false }, 'production_sensors: a Production row of names, the supervisor\'s');
  assert.deepEqual(pick(row(all, 'salience')), { group: 'Attention', shown: 'value', owner_only: null, value: DESIGN, withheld: false, default: DESIGN, set: false }, 'salience unset shows the kit default, not withheld');
  assert.deepEqual(pick(row(all, 'telemetry_kinds')), { group: 'Attention', shown: 'count', owner_only: null, value: 0, withheld: false, default: 0, set: false }, 'telemetry_kinds: an Attention row of a count, the supervisor\'s');
  for (const k of ['production_sensors', 'salience', 'telemetry_kinds']) {
    const e = row(all, k);
    assert.ok(e.name && !e.name.startsWith('Unnamed setting') && e.description && e.description.length <= 140, `${k} is named in words`);
  }
  // set on main: the marked names, the value as written (a partial one; shown, not withheld), the count
  const f = path.join(F.old, SETTINGS);
  const txt = cliRead(fs.readFileSync, fs, f, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const j = { ...JSON.parse(m[1]), production_sensors: { web: { check: 'abc123' }, api: { check: 'def456', confirm_with: ['web'] } }, salience: { act: 0.4, throttle: { acts_per_window: 5 } }, telemetry_kinds: ['pane-reflex', 'ack'] };
  fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
  F.g(['commit', '-qam', 'salience settings on main'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  all = JSON.parse(F.ok(F.old, ['dashboard-data'])).settings_all;
  assert.deepEqual([row(all, 'production_sensors').value, row(all, 'production_sensors').set], [['web', 'api'], true]);
  assert.deepEqual(pick(row(all, 'salience')), { group: 'Attention', shown: 'value', owner_only: null, value: { act: 0.4, throttle: { acts_per_window: 5 } }, withheld: false, default: DESIGN, set: true }, 'a set salience is shown, not withheld');
  assert.deepEqual([row(all, 'telemetry_kinds').value, row(all, 'telemetry_kinds').set], [2, true]);
});

test('salience S2: salienceSettings() is the design\'s defaults, with a partial value merged over them; the owner\'s authority is 1.0 in code, no key', () => {
  const S = fns();
  assert.deepEqual(plain(S.salienceSettings()), READ, 'unset: the design\'s defaults');
  assert.deepEqual(plain(DEFAULTS.salience), DESIGN, 'SETTINGS_DEFAULTS.salience is the design\'s defaults');
  assert.deepEqual(plain(S.salienceSettings({})), READ, '{}: the defaults');
  const part = { act: 0.4, orient: 0.2, authority: { agent: 0.6, sensor: { 4: 0.8 } }, throttle: { acts_per_window: 5 } };
  const want = plain(READ);
  want.act = 0.4; want.orient = 0.2; want.authority.agent = 0.6; want.authority.sensor['4'] = 0.8; want.throttle.acts_per_window = 5;
  assert.deepEqual(plain(S.salienceSettings(part)), want, 'a partial value merged over the defaults, leaf by leaf');
  assert.deepEqual(plain(S.salienceSettings()), READ, 'merging changed no default');
  // no argument: settings.md's salience, as loadSettings() has it
  S.settings({ salience: { act: 0.4 } });
  assert.equal(S.salienceSettings().act, 0.4, 'no argument: loadSettings().salience');
  S.settings(undefined);
  assert.deepEqual(plain(DEFAULTS.salience), DESIGN, 'merging wrote nothing into SETTINGS_DEFAULTS');
  // the owner's authority is 1.0 in code: in what a reader gets, never a key of the setting
  assert.ok(!Object.hasOwn(DEFAULTS.salience.authority, 'owner'), 'no owner key in the defaults');
  assert.equal(S.salienceSettings().authority.owner, 1, 'the owner\'s authority is 1.0');
  assert.equal(S.salienceSettings({ authority: { owner: 0.2 } }).authority.owner, 1, 'an owner key set is not read: the owner is 1.0 in code');
  assert.ok(!leaves(S.SALIENCE_BOUNDS).some(([p]) => /owner/.test(p)), 'no owner key in SALIENCE_BOUNDS');
  // what a reader never sees: a leaf off its range or shape, an unknown key, an orient over act - 0.05
  for (const [v, why] of [[{ act: 0.9 }, 'act over its range'], [{ act: 0.1 }, 'act under its range'], [{ orient: 0.05 }, 'orient under its range'], [{ authority: { agent: -1 } }, 'a weight under its range'], [{ throttle: { acts_per_window: 0 } }, 'a count under its range'], [{ act: '0.4' }, 'act a string'], [{ throttle: { acts_per_window: 2.5 } }, 'a count not whole'], [{ bogus: 1 }, 'an unknown key'], [{ throttle: 3 }, 'a group not an object'], [null, 'null'], [[], 'a list'], ['x', 'text']]) {
    assert.deepEqual(plain(S.salienceSettings(v)), READ, `${why}: read as the defaults`);
  }
  // every leaf just under and just over its range reads as its default
  for (const [p, [lo, hi]] of Object.entries(RANGES)) {
    for (const v of [lo - 0.01, hi + 0.01]) assert.deepEqual(plain(S.salienceSettings(withLeaf(p, v))), READ, `${p} at ${v}, off its range: read as the defaults`);
  }
  assert.equal(S.salienceSettings({ act: 0.45, orient: 0.42 }).orient, 0.3, 'orient over act - 0.05 reads as its default, not clamped to 0.4');
  assert.equal(S.salienceSettings({ act: 0.45, orient: 0.4 }).orient, 0.4, 'orient at act - 0.05 is kept');
  assert.equal(S.salienceSettings({ act: 0.4, orient: 0.3500000001 }).orient, 0.3500000001, 'orient within 1e-9 over act - 0.05 is kept (the tolerance)');
  assert.equal(S.salienceSettings({ act: 0.4, orient: 0.351 }).orient, 0.3, 'orient 0.001 over act - 0.05 reads as its default');
  assert.equal(S.salienceSettings({ act: 0.5 }).act, 0.5, 'act at the top of its range is kept');
  assert.equal(S.salienceSettings({ throttle: { wakes_per_hour: 20 } }).throttle.wakes_per_hour, 20, 'a whole-number limit at its top is kept');
  for (const o of [S.SALIENCE_BOUNDS, S.SALIENCE_BOUNDS.authority, S.SALIENCE_BOUNDS.authority.sensor, S.SALIENCE_BOUNDS.throttle, S.SALIENCE_BOUNDS.act, S.SALIENCE_BOUNDS.throttle.wakes_per_hour]) assert.ok(Object.isFrozen(o), 'SALIENCE_BOUNDS is frozen, all the way down');
  // SETTINGS_DEFAULTS reads as literal data (ownerSettingsChanged, kit-978): every key a name or a quoted string
  assert.doesNotMatch(sourceBlock('const SETTINGS_DEFAULTS = {'), /[{,]\s*\d+\s*:/, 'no bare number as a key in SETTINGS_DEFAULTS');
});

test('salience S3: validate reports a salience or production_sensors value the kit refuses; a valid one reports nothing', { timeout: 300000 }, (t) => {
  const S = fns();
  const P = (s) => plain(S.salienceSettingsProblems(s));
  // the owner's turn and ask clear act at its most: 1.0 x C x (stake + urgency) / 6
  const turn = 1.0 * 0.8 * (2 + 2) / 6, ask = 1.0 * 1.0 * (2 + 2) / 6;
  assert.ok(S.SALIENCE_BOUNDS.act[1] < turn && turn < ask, `act's most (${S.SALIENCE_BOUNDS.act[1]}) is under an owner turn (${turn.toFixed(2)})`);
  // SALIENCE_BOUNDS is the design's ranges, leaf for leaf
  assert.deepEqual(Object.fromEntries(leaves(S.SALIENCE_BOUNDS).map(([p, [lo, hi, int]]) => [p, int === 'int' ? [lo, hi, true] : [lo, hi]])), RANGES, 'SALIENCE_BOUNDS is the design\'s ranges');
  assert.deepEqual(leaves(S.SALIENCE_BOUNDS).map(([p]) => p).sort(), leaves(DESIGN).map(([p]) => p).sort(), 'a range for every default, and no other');
  // valid: the defaults, nothing, each range's ends, act and orient at their ends together
  assert.deepEqual(P({ salience: DEFAULTS.salience, production_sensors: {} }), []);
  assert.deepEqual(P({}), [], 'neither key: nothing');
  for (const [p, [lo, hi]] of Object.entries(RANGES)) {
    if (p === 'orient' || p === 'act') continue;
    for (const v of [lo, hi]) assert.deepEqual(P({ salience: withLeaf(p, v) }), [], `${p} at ${v} is valid`);
  }
  assert.deepEqual(P({ salience: { act: 0.35, orient: 0.3 } }), [], 'act at its least, orient at act - 0.05');
  assert.deepEqual(P({ salience: { act: 0.5, orient: 0.45 } }), [], 'act at its most, orient at act - 0.05');
  assert.deepEqual(P({ salience: { act: 0.35, orient: 0.15 } }), [], 'orient at its least');
  assert.deepEqual(P({ salience: { act: 0.4, orient: 0.3500000001 } }), [], 'orient within 1e-9 over act - 0.05 (the tolerance)');
  assert.match(P({ salience: { act: 0.4, orient: 0.351 } }).join('\n'), /salience\.orient is 0\.351: at most act − 0\.05/, 'orient 0.001 over act - 0.05');
  // every leaf just outside its range, and a count not whole: one error, naming the leaf
  for (const [p, [lo, hi, int]] of Object.entries(RANGES)) {
    const step = hi - lo >= 10 ? 1 : 0.01;
    const outs = [lo - step, hi + step, ...(int ? [lo + 0.5] : [])];
    for (const v of outs) {
      const e = P({ salience: { act: 0.5, ...withLeaf(p, v) } });
      assert.equal(e.filter((x) => x.includes(`settings salience.${p} is ${v}: ${int ? 'a whole number' : 'a number'} from ${lo} to ${hi}, the kit's range`)).length, 1, `${p} at ${v} is refused: ${JSON.stringify(e)}`);
    }
  }
  assert.match(P({ salience: { act: 0.4, orient: 0.36 } }).join('\n'), /settings salience\.orient is 0\.36: at most act − 0\.05 \(act is 0\.4\)/, 'orient over act - 0.05');
  assert.match(P({ salience: { orient: 0.41 } }).join('\n'), /salience\.orient is 0\.41: at most act − 0\.05 \(act is 0\.45\)/, 'orient over the default act - 0.05');
  // shape: the owner's key, an unknown key, a number that isn't, a group that isn't, salience that isn't an object
  for (const v of [{ owner: 1 }, { throttle: { owner: 1 } }, { authority: { sensor: { owner: 1 } } }]) assert.deepEqual(P({ salience: v }).map((e) => /not a key of salience/.test(e)), [true], `${JSON.stringify(v)}: an owner key anywhere but authority is not a key`);
  assert.match(P({ salience: { authority: { owner: 0.9 } } }).join('\n'), /settings salience\.authority\.owner: the owner's authority is 1\.0 in the kit's code, not a setting/);
  assert.match(P({ salience: { bogus: 1 } }).join('\n'), /settings salience\.bogus: not a key of salience/);
  assert.match(P({ salience: { authority: { sensor: { 5: 0.5 } } } }).join('\n'), /settings salience\.authority\.sensor\.5: not a key of salience/);
  assert.match(P({ salience: { act: '0.4' } }).join('\n'), /settings salience\.act is "0\.4": a number from 0\.35 to 0\.5/);
  assert.match(P({ salience: { throttle: 3 } }).join('\n'), /settings salience\.throttle is 3: an object/);
  assert.match(P({ salience: [] }).join('\n'), /settings salience is \[\]: an object/);
  assert.match(P({ salience: JSON.parse('{"__proto__": 1}') }).join('\n'), /settings salience\.__proto__: not a key of salience/, '__proto__ is no key');
  // an echoed value is cut to 60 characters
  const long = P({ salience: { act: 'x'.repeat(100) } })[0];
  assert.ok(long.includes('x'.repeat(50)) && !long.includes('x'.repeat(61)), `the value cut: ${long}`);
  // the Settings page's shape (SETTING_SHAPES.salience): known keys and numbers shown; anything else withheld
  const shape = new Function('salienceSettingsProblems', 'isObj', `return (${SRC.match(/^ {2}salience: (\(v\) => .*),$/m)?.[1]})`)(S.salienceSettingsProblems, (x) => !!x && typeof x === 'object' && !Array.isArray(x));
  assert.equal(shape(DEFAULTS.salience), true, 'the default fits the shape');
  assert.equal(shape({ act: 0.9 }), true, 'out of range is still shown (validate reports it)');
  for (const bad of [null, [], 'x', { act: 'high' }, { bogus: 1 }, { authority: { owner: 1 } }, { throttle: 3 }]) assert.equal(shape(bad), false, `${JSON.stringify(bad)} is withheld`);
  // production_sensors
  const SENSORS = { web: { kind: 'http', url: 'https://web.test' }, api: { kind: 'http', url: 'https://api.test' } };
  const ps = (v) => P({ production_sensors: v, sensors: SENSORS }).join('\n');
  assert.deepEqual(P({ production_sensors: { web: { check: 'sha256:ab12' }, api: { check: 'c0ffee', confirm_with: ['web'] } }, sensors: SENSORS }), [], 'a valid value');
  assert.deepEqual(P({ sensors: SENSORS, sensor_defaults: {} }), [], 'what sensorEntries passes for one sensor: no salience, nothing to report');
  for (const v of [[], 'web', null, 3]) assert.match(ps(v), /settings production_sensors is .*: an object keyed by sensor name/, `${JSON.stringify(v)} is no object`);
  assert.match(ps({ 'not a name': { check: 'x' } }), /settings production_sensors\."not a name": keyed by a sensor's name/);
  assert.equal(P({ production_sensors: { 'not a name': { bogus: 1, confirm_with: 'x' } }, sensors: SENSORS }).length, 1, 'a key that fails the name rule: that one error, nothing more about its entry');
  assert.match(ps({ web: true }), /settings production_sensors\.web is true: an object \{ check, confirm_with\? \}/);
  assert.match(ps({ web: {} }), /settings production_sensors\.web: check is the hash of what the sensor checks/, 'an entry without check');
  assert.match(ps({ web: { check: 'has space' } }), /production_sensors\.web: check is the hash/);
  assert.match(ps({ web: { check: 'x', sensor: 'web' } }), /production_sensors\.web: no "sensor" field/);
  assert.match(ps({ web: { check: 'x', confirm_with: 'api' } }), /production_sensors\.web: confirm_with is a list of sensor names/);
  assert.match(ps({ web: { check: 'x', confirm_with: ['api'] } }), /production_sensors\.web: confirm_with names "api", which is not itself a key of production_sensors/);
  assert.match(ps({ web: { check: 'x', confirm_with: ['web'] } }), /production_sensors\.web: confirm_with names the sensor itself/);
  assert.match(ps({ web: { check: 'x' }, gone: { check: 'y' } }), /settings production_sensors\.gone: names no sensor in settings\.sensors/, 'a mark for a sensor not configured');
  assert.doesNotMatch(ps({ web: { check: 'a'.repeat(200) } }), /check is/, 'a check of 200 characters');
  assert.match(ps({ web: { check: 'a'.repeat(201) } }), /production_sensors\.web: check is the hash/, 'a check over 200 characters');
  assert.match(ps({ web: { check: 'x', confirm_with: [1] } }), /production_sensors\.web: confirm_with is a list of sensor names/, 'confirm_with holding a number');

  // validate, end to end: sensorProblems reports them as errors on main's settings
  const F = fleetFixture('salience-s3');
  t.after(() => F.done());
  const f = path.join(F.old, SETTINGS);
  const txt = cliRead(fs.readFileSync, fs, f, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const put = (o) => fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify({ ...JSON.parse(m[1]), ...o }, null, 2)));
  put({ salience: { act: 0.6, authority: { owner: 0.9 } }, production_sensors: { web: { confirm_with: ['api'] } } });
  const bad = F.run(F.old, ['validate']);
  assert.equal(bad.status, 1, `validate fails: ${bad.out}`);
  for (const re of [/^error: settings salience\.act is 0\.6: a number from 0\.35 to 0\.5/m, /^error: settings salience\.authority\.owner: /m, /^error: settings production_sensors\.web: check is /m, /^error: settings production_sensors\.web: confirm_with names "api"/m]) assert.match(bad.out, re);
  // sensors not an object: the salience errors are still reported
  put({ sensors: 'none', salience: { act: 0.6 } });
  const both = F.run(F.old, ['validate']);
  assert.equal(both.status, 1, `validate fails: ${both.out}`);
  for (const re of [/^error: settings salience\.act is 0\.6: /m, /^error: settings sensors: an object/m]) assert.match(both.out, re);
  put({ sensors: SENSORS, salience: { act: 0.5, orient: 0.45, throttle: { acts_per_window: 10 } }, production_sensors: { web: { check: 'ab12' }, api: { check: 'cd34', confirm_with: ['web'] } }, telemetry_kinds: ['pane-reflex'] });
  const good = F.run(F.old, ['validate']);
  assert.doesNotMatch(good.out, /^error: .*(salience|production_sensors)/m, 'a valid value: no error about either');
  // the checkout's own values, checked as written there: not in force until they land (kit-1707)
  assert.match(good.out, /^warning: settings\.md here changes production_sensors, salience: checked as written here, but not in force until it lands on main/m);
  assert.equal(good.status, 0, `validate passes: ${good.out}`);
});
