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

const SRC = fs.readFileSync(path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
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
  for (const [v, why] of [[{ act: 0.9 }, 'act over its range'], [{ act: '0.4' }, 'act a string'], [{ throttle: { acts_per_window: 2.5 } }, 'a count not whole'], [{ bogus: 1 }, 'an unknown key'], [{ throttle: 3 }, 'a group not an object'], [null, 'null'], [[], 'a list'], ['x', 'text']]) {
    assert.deepEqual(plain(S.salienceSettings(v)), READ, `${why}: read as the defaults`);
  }
  assert.equal(S.salienceSettings({ act: 0.35, orient: 0.31 }).orient, 0.3, 'orient over act - 0.05 reads as its default');
  assert.equal(S.salienceSettings({ act: 0.35, orient: 0.3 }).orient, 0.3, 'orient at act - 0.05 is kept');
  // SETTINGS_DEFAULTS reads as literal data (ownerSettingsChanged, kit-978): every key a name or a quoted string
  assert.doesNotMatch(sourceBlock('const SETTINGS_DEFAULTS = {'), /[{,]\s*\d+\s*:/, 'no bare number as a key in SETTINGS_DEFAULTS');
});
