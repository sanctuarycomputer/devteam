/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { CONTROL_CHARS } from './probes.mjs';
import { CREDENTIALS_REFUSED } from './links.mjs';
import { CREDENTIAL_PARAM } from './links.mjs';
import { DOMAIN_OF_KIND } from './questions.mjs';
import { LEVELS } from './probes.mjs';
import { SCHEMA } from './state.mjs';
import { SETTINGS_DEFAULTS } from './settings-defaults.mjs';
import { appendLog } from './log-sync.mjs';
import { byTime } from './log-sync.mjs';
import { collectorAlive } from './probes.mjs';
import { coverage } from './graph.mjs';
import { covered } from './observe.mjs';
import { dateOnly } from './base.mjs';
import { dayStats } from './probes.mjs';
import { declinedSensors } from './probes.mjs';
import { die } from './base.mjs';
import { drainStream } from './probes.mjs';
import { dropLogCache } from './log-sync.mjs';
import { fold } from './log.mjs';
import { ghSpec } from './repos.mjs';
import { git } from './base.mjs';
import { hasCredentials } from './links.mjs';
import { hours } from './base.mjs';
import { ingestEvents } from './probes.mjs';
import { isDoorQuestion } from './log-sync.mjs';
import { isObj } from './canvas-command.mjs';
import { jsonOr } from './probes.mjs';
import { listenedFile } from './probes.mjs';
import { loadSettings } from './settings.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { markListened } from './probes.mjs';
import { median } from './base.mjs';
import { memo } from './graph.mjs';
import { newDay } from './probes.mjs';
import { nowIso } from './base.mjs';
import { out } from './base.mjs';
import { ownerSaysYes } from './acks.mjs';
import { previewBox } from './previews.mjs';
import { probeRel } from './probes.mjs';
import { probeSource } from './probes.mjs';
import { projectDir } from './state.mjs';
import { projectInRepo } from './state.mjs';
import { projectRel } from './state.mjs';
import { questionView } from './log-sync.mjs';
import { readLog } from './log-sync.mjs';
import { readText } from './base.mjs';
import { redactUrl } from './links.mjs';
import { rest } from './state.mjs';
import { runDir } from './state.mjs';
import { runSensorProbe } from './probes.mjs';
import { sensorKeys } from './probes.mjs';
import { sensorObserveOnce } from './probes.mjs';
import { setFP_OBS } from './probes.mjs';
import { spawnSync } from 'node:child_process';
import { timedOut } from './box-pins.mjs';
import { untrusted } from './probes.mjs';
import { warn } from './base.mjs';
import { writeJsonAtomic } from './probes.mjs';
import { writerClass } from './log.mjs';
/* imports end */
// ===== sensors: production signals into the loop =====
// A sensor takes samples; samples stay local in run/sensors/<name>/ (gitignored, not the record).
// A meaningful change becomes an observation in the log on subject sensor:<name>, and the
// supervisor's OODA loop and the Health section act on those. A sensor is the supervisor's own
// (settings `sensors`, no owner answer): it only reads. A URL check (kind http) runs on every
// `wait` cycle when due: status, an optional body substring, latency, and TLS expiry; down and up
// on the transition, slow once per breach, and a daily rollup (kind reading) reach the log. `wait`
// returns once on a new down, never on a standing finding.
export const SENSOR_DEFAULTS = { every_minutes: 1, timeout_s: 10, down_after: 2, slow_after: 3, tls_warn_days: 14, sample_days: 30, cache_days: 30, probe_timeout_s: 60 };
// A probe reads an API every 5 minutes by default; a stream's spool is drained every minute.
export const SENSOR_KIND_DEFAULTS = { probe: { every_minutes: 5 }, stream: { every_minutes: 1 } };
export const SENSOR_KINDS = ['http', 'probe', 'stream'];
// A sensor's name is a folder under run/sensors: letters, digits, dot, dash, underscore only.
export const SENSOR_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
// What is wrong with the sensors in settings, worded for validate and merge. A sensor's name is
// its key and only its key (a name field could point its folder outside run/); a URL check's url is
// http(s) and carries no credentials (settings.md and the log are shared and permanent); a probe
// names its file, its credentials by environment name and its CLIs by command name.
// Credential names that would change how the probe starts, not hand it a value.
export const CREDENTIAL_NAME_DANGEROUS = /^(NODE_OPTIONS|NODE_PATH|NODE_REPL_EXTERNAL_MODULE|LD_.*|DYLD_.*|PATH|HOME|SHELL|BASH_ENV|ENV|IFS|PYTHONPATH|PYTHONHOME|PYTHONSTARTUP|RUBYOPT|RUBYLIB|PERL5OPT|PERL5LIB|GIT_.*|SSH_AUTH_SOCK|TMPDIR)$/;
// The sensor a sink's token was posted for, if a credential question asked for it.
export const credentialSinkOwner = (sink) => (typeof sink === 'string' ? logObjects('question').find((q) => q.sensor && (q.secrets ?? []).some((x) => x.sink === sink))?.sensor ?? null : null);
// salience-settings@1's ranges, the design's, in code and never a setting: [least, most] for each
// leaf of settings.salience, in the tree of its default, with 'int' where only a whole number fits.
// act stays at or under 0.5, so the owner's turn (1.0 × 0.8 × 4/6 = 0.53) and ask (0.67) cross it
// alone; orient also sits at least 0.05 under act (salienceSettingsProblems). The owner's authority
// is 1.0 in code and no key here, so no setting can lower it.
export const SALIENCE_BOUNDS = (function freeze(o) { for (const v of Object.values(o)) if (typeof v === 'object') freeze(v); return Object.freeze(o); })({
  authority: { relayed: [0, 0.75], teammate: [0, 1], agent: [0, 0.75], inference: [0, 0.75], sensor: { '4': [0, 1], '3': [0, 1], '2': [0, 1], '1': [0, 1], '0': [0, 1] }, unmarked_factor: [0, 1] },
  orient: [0.15, 0.45], act: [0.35, 0.5], half_life_days: [1, 30], degraded_lag_ms: [250, 5000],
  throttle: { window_minutes: [5, 120], acts_per_window: [1, 10, 'int'], acts_per_class_day: [1, 40, 'int'], questions_per_day: [1, 20, 'int'], rewake_hours: [1, 24], wakes_per_hour: [1, 20, 'int'], react_hours: [1, 72] },
  answer_minutes: [15, 1440],
});
// settings.salience merged over the kit's defaults, leaf by leaf, as a new object. A leaf off its
// range or not a number (validate reports it) reads as its default, a key the kit doesn't know is
// dropped, and an orient past act − 0.05 reads as its default, so a reader never sees a value
// outside SALIENCE_BOUNDS. authority.owner is always 1.0, from code: no setting reaches it.
export function salienceSettings(v = loadSettings().salience) {
  const fits = (n, [lo, hi, int]) => Number.isFinite(n) && n >= lo && n <= hi && (int !== 'int' || Number.isInteger(n));
  const merge = (d, b, x) => Object.fromEntries(Object.entries(d).map(([k, dv]) => {
    const xv = isObj(x) && Object.hasOwn(x, k) ? x[k] : undefined;
    return [k, isObj(dv) ? merge(dv, b[k], xv) : fits(xv, b[k]) ? xv : dv];
  }));
  const out = merge(SETTINGS_DEFAULTS.salience, SALIENCE_BOUNDS, v);
  if (out.orient > out.act - 0.05 + 1e-9) out.orient = SETTINGS_DEFAULTS.salience.orient;
  out.authority = { owner: 1.0, ...out.authority };
  return out;
}
// What validate refuses in settings.salience and settings.production_sensors (salience-settings@1),
// as error lines. ranges: false checks only the shape (known keys, numbers), as the Settings page's
// SETTING_SHAPES does; a key left out is the default and never a problem.
export function salienceSettingsProblems(s, { ranges = true } = {}) {
  const errors = [];
  const shown = (x) => (JSON.stringify(x) ?? String(x)).slice(0, 60);
  const sal = s.salience, ps = s.production_sensors, sensors = isObj(s.sensors) ? s.sensors : {};
  if (sal !== undefined && !isObj(sal)) errors.push(`settings salience is ${shown(sal)}: an object of the kit's weights, bars and limits, each key optional`);
  else if (sal !== undefined) {
    const walk = (x, b, at) => {
      for (const [k, xv] of Object.entries(x)) {
        const p = `${at}.${shown(k).slice(1, -1)}`;
        if (at === 'salience.authority' && k === 'owner') { errors.push(`settings ${p}: the owner's authority is 1.0 in the kit's code, not a setting`); continue; }
        if (!Object.hasOwn(b, k)) { errors.push(`settings ${p}: not a key of salience (salience-settings@1)`); continue; }
        if (!Array.isArray(b[k])) { if (isObj(xv)) walk(xv, b[k], p); else errors.push(`settings ${p} is ${shown(xv)}: an object`); continue; }
        const [lo, hi, int] = b[k];
        if (typeof xv !== 'number' || !Number.isFinite(xv)) errors.push(`settings ${p} is ${shown(xv)}: a number from ${lo} to ${hi}`);
        else if (ranges && (xv < lo || xv > hi || (int === 'int' && !Number.isInteger(xv)))) errors.push(`settings ${p} is ${xv}: ${int === 'int' ? 'a whole number' : 'a number'} from ${lo} to ${hi}, the kit's range`);
      }
    };
    walk(sal, SALIENCE_BOUNDS, 'salience');
    const act = Number.isFinite(sal.act) ? sal.act : SETTINGS_DEFAULTS.salience.act, orient = Number.isFinite(sal.orient) ? sal.orient : SETTINGS_DEFAULTS.salience.orient;
    if (ranges && orient > act - 0.05 + 1e-9) errors.push(`settings salience.orient is ${orient}: at most act − 0.05 (act is ${act})`);
  }
  if (ps !== undefined && !isObj(ps)) errors.push(`settings production_sensors is ${shown(ps)}: an object keyed by sensor name, { "<sensor>": { check, confirm_with? } }`);
  else if (ps !== undefined) {
    for (const [name, e] of Object.entries(ps)) {
      if (!SENSOR_NAME.test(name)) { errors.push(`settings production_sensors.${shown(name)}: keyed by a sensor's name, letters, digits, dot, dash or underscore (at most 64)`); continue; }
      const at = `settings production_sensors.${name}`;
      if (!Object.hasOwn(sensors, name)) errors.push(`${at}: names no sensor in settings.sensors (a mark is for a sensor the kit polls)`);
      if (!isObj(e)) { errors.push(`${at} is ${shown(e)}: an object { check, confirm_with? }`); continue; }
      for (const k of Object.keys(e)) if (k !== 'check' && k !== 'confirm_with') errors.push(`${at}: no ${shown(k)} field (an entry is { check, confirm_with? })`);
      if (typeof e.check !== 'string' || !/^[A-Za-z0-9:._+-]{1,200}$/.test(e.check)) errors.push(`${at}: check is the hash of what the sensor checks (letters, digits and : . _ + -, at most 200), and every entry has one`);
      if (e.confirm_with === undefined) continue;
      if (!Array.isArray(e.confirm_with) || !e.confirm_with.every((c) => typeof c === 'string')) { errors.push(`${at}: confirm_with is a list of sensor names`); continue; }
      for (const c of e.confirm_with) {
        if (c === name) errors.push(`${at}: confirm_with names the sensor itself; a corroborator is another marked sensor`);
        else if (!Object.hasOwn(ps, c)) errors.push(`${at}: confirm_with names ${shown(c)}, which is not itself a key of production_sensors (a corroborator is a marked sensor)`);
      }
    }
  }
  // telemetry_kinds (kit-1307): the supervisor's demotions, hand-written kinds only. A kind the kit
  // writes is in DOMAIN_OF_KIND, or on a line of the kit's own detectors (sensor, metrics, pane) in the
  // log, from the kit's own writer (domainOf's rule): a finding added after the table is refused once seen
  const tk = s.telemetry_kinds;
  if (tk !== undefined && !Array.isArray(tk)) errors.push(`settings telemetry_kinds is ${shown(tk)}: a list of observation kinds, each written by hand`);
  else if (tk !== undefined) {
    const bad = tk.filter((k) => typeof k !== 'string' || !k.trim() || k.length > 100);
    for (const k of bad) errors.push(`settings telemetry_kinds: ${shown(k)} is not a kind (a kind is a word of at most 100 characters)`);
    const asked = tk.filter((k) => !bad.includes(k));
    if (ranges && asked.length) {
      const kit = new Set(Object.keys(DOMAIN_OF_KIND).map((k) => k.replace(/^(sensor|metrics|pane):/, '')).filter((k) => k !== '*'));
      const kitWrote = (o) => ['sensor', 'metrics', 'pane'].includes(o.detector) && (o.created_by === 'supervisor' || (o.detector === 'sensor' && o.created_by === 'owner'));
      for (const o of logObjects('observation')) if (kitWrote(o)) kit.add(o.kind);
      for (const k of asked) if (kit.has(k)) errors.push(`settings telemetry_kinds: ${shown(k)} is a kind the kit writes; only a hand-written kind can be demoted to telemetry`);
    }
  }
  return errors;
}
export function sensorProblems(s) {
  const errors = salienceSettingsProblems(s);
  const ms = s.sensors ?? {};
  const defs = s.sensor_defaults ?? {};
  if (!isObj(ms)) return [...errors, 'settings sensors: an object of { "<name>": { kind: "http", url, … } }'];
  if (!isObj(defs)) errors.push('settings sensor_defaults: an object');
  else {
    if (Object.hasOwn(defs, 'name')) errors.push('settings sensor_defaults: no "name" field (a sensor\'s name is its key)');
    if (Object.hasOwn(defs, 'url')) errors.push('settings sensor_defaults: no "url" field (each sensor names its own)');
  }
  const declined = declinedSensors();
  for (const [name, m] of Object.entries(ms)) {
    const at = `settings sensors.${name}`;
    if (declined.has(name)) errors.push(`${at}: the owner said not to use this sensor (sensor reconsider ${name} to lift it)`);
    if (!SENSOR_NAME.test(name)) { errors.push(`${at}: a name is letters, digits, dot, dash or underscore (at most 64)`); continue; }
    if (!isObj(m)) { errors.push(`${at}: an object { kind: "http", url, … }`); continue; }
    if (Object.hasOwn(m, 'name')) errors.push(`${at}: no "name" field (its name is its key)`);
    const kind = m.kind ?? (isObj(defs) ? defs.kind : undefined) ?? 'http';
    if (!SENSOR_KINDS.includes(kind)) { errors.push(`${at}: kind is one of ${SENSOR_KINDS.join(', ')}`); continue; }
    if (kind === 'http' && (typeof m.url !== 'string' || !/^https?:\/\/[^\s]+$/i.test(m.url))) errors.push(`${at}: url is an http(s) URL`);
    if (m.url !== undefined && typeof m.url === 'string' && (hasCredentials(m.url) || /^https?:\/\/[^/?#\s]*@/i.test(m.url))) errors.push(`${at}: its url ${sensorShown(m.url)} carries credentials; ${CREDENTIALS_REFUSED}`);
    if (kind !== 'http') {
      try { probeRel(m); } catch (e) { errors.push(`${at}: ${e.message}`); }
      if (m.credentials !== undefined && !isObj(m.credentials)) errors.push(`${at}: credentials is an object { "ENV_NAME": "<source>" }`);
      for (const [k, src] of Object.entries(isObj(m.credentials) ? m.credentials : {})) {
        if (!/^[A-Z_][A-Z0-9_]*$/.test(k) || /^DEVTEAM_/.test(k) || CREDENTIAL_NAME_DANGEROUS.test(k)) errors.push(`${at}: credential ${k}: the name is an environment variable (SENTRY_TOKEN), not DEVTEAM_* and not one that changes how a program starts`);
        const owner = credentialSinkOwner(src);
        if (owner && owner !== name) errors.push(`${at}: credential ${k}: that token was posted for the sensor ${owner}, and a posted token reaches only its own sensor`);
      }
      if (m.uses !== undefined && (!Array.isArray(m.uses) || m.uses.some((c) => !/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(String(c))))) errors.push(`${at}: uses is a list of command names`);
    }
    if (m.params !== undefined && (!isObj(m.params) || Object.entries(m.params).some(([k, v]) => CREDENTIAL_PARAM.test(k) || (typeof v === 'string' && hasCredentials(v))))) errors.push(`${at}: params is an object of plain values, with no credentials (a probe reads those from credentials)`);
    // watch-rule@1 (kit-1332): the revenue mark, its door, the watch rules and a fingerprint's quiet spell
    if (kind === 'http') {
      for (const k of ['revenue', 'revenue_door', 'watch']) if (m[k] !== undefined) errors.push(`${at}: no ${k} on a URL check (kind http): ${k === 'watch' ? 'watch rules go on a probe or stream sensor\'s metrics; a URL check\'s samples are its own checks' : 'the revenue mark is for a probe or stream sensor\'s metrics'}`);
    } else {
      if (m.revenue !== undefined && typeof m.revenue !== 'boolean') errors.push(`${at}: revenue is true or false (false: its metrics are no sales, payments or income; left out, they count as revenue)`);
      if (m.revenue_door !== undefined && !(typeof m.revenue_door === 'string' && /^q-\d{8}-\d{9}-[a-z0-9]+(-[a-z0-9]+)*$/.test(m.revenue_door))) errors.push(`${at}: revenue_door is the id of the owner's revenue one-way-door question (q-…)`);
      if (m.watch !== undefined && !isObj(m.watch)) errors.push(`${at}: watch is an object of named rules, { "<rule>": { "metric": "…", "rule": "${Object.keys(WATCH_RULE_SHAPE.rules).join('|')}", … } }`);
      else if (m.watch !== undefined) {
        const names = Object.keys(m.watch);
        if (names.length > WATCH_RULE_SHAPE.max_rules) errors.push(`${at}: watch has ${names.length} rules, at most ${WATCH_RULE_SHAPE.max_rules}`);
        const sampleDays = m.sample_days ?? (isObj(defs) ? defs.sample_days : undefined) ?? SENSOR_DEFAULTS.sample_days;
        for (const rn of names.slice(0, WATCH_RULE_SHAPE.max_rules)) errors.push(...watchRuleProblems(name, rn, m.watch[rn], { sample_days: sampleDays }));
      }
    }
    const tri = m.triage ?? (isObj(defs) ? defs.triage : undefined);
    if (isObj(tri) && tri.quiet_days !== undefined) {
      const cache = m.cache_days ?? (isObj(defs) ? defs.cache_days : undefined) ?? SENSOR_DEFAULTS.cache_days;
      if (!(Number.isInteger(tri.quiet_days) && tri.quiet_days >= 1 && tri.quiet_days < cache)) errors.push(`${at}: triage.quiet_days is a whole number of days from 1 to below its cache_days (${JSON.stringify(cache)}): how long a fingerprint is quiet before its return is reported again`);
    }
  }
  // watch-rule@1 (kit-1332): the revenue mark, its door and the rules are each sensor's own, never a default
  if (isObj(defs)) for (const k of ['revenue', 'revenue_door', 'watch']) if (Object.hasOwn(defs, k)) errors.push(`settings sensor_defaults: no "${k}" field (each sensor says its own${k === 'revenue' ? '; one without it counts as revenue' : ''})`);
  return errors;
}
// series@1 (kit-1332). A series ref names one series of numbers the loop can read: sensor:<sensor>/<metric>
// (the metric samples a probe or stream wrote: <sensor> a sensor's name, which holds no '/', <metric> a
// probe's metric name; the first '/' splits them), or record:<type>/<aggregate>, kept for typed records
// and refused until they come. The pattern is the schema's (an observation's concerns items), so the
// kit and log-check never read a ref differently. At most 7 + 64 + 1 + 100 characters. It is compiled on
// first use: an initializer reading SCHEMA as the kit loads would move into the split tree's init
// (cli-modules@1), so SERIES_REF is { test, source } over the one RegExp made when first asked.
export const SERIES_REF = (() => {
  let rx = null;
  const re = () => (rx ??= new RegExp(SCHEMA.$defs.types.observation.properties.concerns.items.pattern));
  return Object.freeze({ test: (s) => re().test(s), get source() { return re().source; } });
})();
// A series ref read: { kind: 'sensor', sensor, metric }, or { error } (one plain sentence) for anything
// else, a record: ref included. Pure: it reads no settings, so a sensor it names need not exist.
export function parseSeriesRef(ref) {
  if (typeof ref !== 'string') return { error: 'a series ref is text: sensor:<sensor>/<metric>' };
  const shown = JSON.stringify(ref.slice(0, 80));
  if (ref.startsWith('record:')) return { error: SERIES_REF.test(ref) ? 'record series come with typed records (not yet)' : `${shown} is no series ref: record:<type>/<aggregate> is kept for typed records, which come later` };
  if (!ref.startsWith('sensor:')) return { error: `${shown} is no series ref: sensor:<sensor>/<metric>` };
  const cut = ref.indexOf('/');
  if (cut < 0) return { error: `${shown} names no metric: sensor:<sensor>/<metric>` };
  const sensor = ref.slice(7, cut), metric = ref.slice(cut + 1);
  if (!SENSOR_NAME.test(sensor)) return { error: `${shown}: the sensor is a sensor's name, letters, digits, dot, dash or underscore (at most 64)` };
  if (!SERIES_REF.test(ref)) return { error: `${shown}: the metric is a probe's metric name, letters, digits and _ . : / - (at most 100)` };
  return { kind: 'sensor', sensor, metric };
}
// A goal's check that reads a series (series@1): exactly `node docs/devteam/scripts/devteam.mjs series
// value <ref>` (or `devteam.mjs series value <ref>`, the kit on the PATH), then at most one --reduce
// <last|sum|mean|max|min> and one --window-days <1-366>, in either order, single spaces, nothing else (no
// pipe, no second command, no quotes): the ref, a sensor series parseSeriesRef reads, or null. With
// { full: true }: { ref, reduce, window_days } (null for a flag left out, series value's default).
export function seriesCheckRef(check, { full = false } = {}) {
  if (typeof check !== 'string') return null;
  const m = /^(?:node docs\/devteam\/scripts\/devteam\.mjs|devteam\.mjs) series value (\S+)((?: --[a-z-]+ \S+)*)$/.exec(check);
  if (!m || parseSeriesRef(m[1]).kind !== 'sensor') return null;
  const got = { ref: m[1], reduce: null, window_days: null };
  const words = m[2].split(' ').slice(1);
  for (let i = 0; i < words.length; i += 2) {
    const [k, v] = [words[i], words[i + 1]];
    if (k === '--reduce' && got.reduce === null && ['last', 'sum', 'mean', 'max', 'min'].includes(v)) got.reduce = v;
    else if (k === '--window-days' && got.window_days === null && /^[1-9]\d{0,2}$/.test(v) && Number(v) <= 366) got.window_days = Number(v);
    else return null;
  }
  return full ? got : got.ref;
}
// watch-rule@1 (kit-1332): the rules a project declares on a probe or stream sensor's metrics
// (settings.sensors.<name>.watch, { "<rule name>": { metric, rule, … } }), as data. common: the fields
// every rule takes; rules: each rule's own, with its defaults (a field left out is its default; a
// rule's defaults change a common one's: severity 3 for budget, clear_hours 6 for change). A field is
// { type, required?, default?, min?, max?, gt? (above, not at), values? (an enum) }; one_of: fields of
// which at least one is given; needs: a field required when another is given (or has a value). A
// counting rule (stale, runway's rate, budget per sample) says how its samples count: delta (each the
// count since the run before) or total (a running total that resets at each UTC day). The kit holds
// only these shapes and the arithmetic (watchEval, kit-1333); names, bounds and caps are the project's.
export const WATCH_RULE_SHAPE = (function freeze(o) { for (const v of Object.values(o)) if (typeof v === 'object' && v) freeze(v); return Object.freeze(o); })({
  max_rules: 50,
  common: {
    metric: { type: 'metric', required: true },
    severity: { type: 'int', min: 0, max: 4, default: 2 },
    title: { type: 'text', max: 80 },
    clear_hours: { type: 'number', min: 0, max: 168, default: 1 },
  },
  rules: {
    threshold: { fields: { above: { type: 'number' }, below: { type: 'number' }, for: { type: 'int', min: 1, max: 1000, default: 1 } }, one_of: ['above', 'below'] },
    change: { fields: { direction: { type: 'enum', values: ['up', 'down', 'any'], default: 'any' }, to: { type: 'number' } }, defaults: { clear_hours: 6 } },
    stale: { fields: { counting: { type: 'enum', values: ['delta', 'total'], required: true }, window_days: { type: 'int', min: 1, max: 366, default: 28 }, p: { type: 'number', gt: 0, max: 0.5, default: 0.01 }, min_events: { type: 'int', min: 1, max: 100000, default: 3 } } },
    baseline: { fields: { direction: { type: 'enum', values: ['up', 'down', 'both'], default: 'both' }, k: { type: 'number', gt: 0, max: 20, default: 3 }, window_days: { type: 'int', min: 1, max: 366, default: 14 }, min_samples: { type: 'int', min: 1, max: 100000, default: 48 }, counting: { type: 'enum', values: ['delta', 'total'] } } },
    runway: { fields: { below_days: { type: 'number', gt: 0, max: 366, required: true }, rate_metric: { type: 'metric' }, counting: { type: 'enum', values: ['delta', 'total'] }, window_days: { type: 'int', min: 1, max: 366, default: 14 } }, needs: [{ field: 'counting', when: 'rate_metric' }] },
    budget: { fields: { cap: { type: 'number', gt: 0, required: true }, period: { type: 'enum', values: ['day', 'week', 'month'], default: 'month' }, warn_at: { type: 'number', gt: 0, max: 1, default: 0.8 }, cumulative: { type: 'bool', default: true }, counting: { type: 'enum', values: ['delta', 'total'] } }, needs: [{ field: 'counting', when: 'cumulative', is: false }], defaults: { severity: 3 } },
  },
});
// What is wrong with one watch rule (watch-rule@1), as validate words it: each line names the rule
// (settings sensors.<sensor>.watch.<rule>). Guards in order, the first three stopping the rest: the
// name (SENSOR_NAME, as it keys a state and an episode); an object; a known rule; then each field it
// doesn't know; metric; each field's type and range (a window_days at most the sensor's sample_days,
// as the samples go no further back); one_of; needs. [] when it is good.
export function watchRuleProblems(sensor, name, rule, { sample_days = SENSOR_DEFAULTS.sample_days } = {}) {
  const shown = (x) => (typeof x === 'number' ? String(x) : JSON.stringify(x) ?? String(x)).slice(0, 60);
  if (!SENSOR_NAME.test(name)) return [`settings sensors.${sensor}.watch.${shown(name)}: a rule's name is letters, digits, dot, dash or underscore (at most 64)`];
  const at = `settings sensors.${sensor}.watch.${name}`;
  if (!isObj(rule)) return [`${at}: an object { "metric": "…", "rule": "${Object.keys(WATCH_RULE_SHAPE.rules).join('|')}", … }`];
  const shape = typeof rule.rule === 'string' && Object.hasOwn(WATCH_RULE_SHAPE.rules, rule.rule) ? WATCH_RULE_SHAPE.rules[rule.rule] : null;
  if (!shape) return [`${at}: rule is ${shown(rule.rule)}, not one of ${Object.keys(WATCH_RULE_SHAPE.rules).join(', ')}`];
  const fields = { ...WATCH_RULE_SHAPE.common, ...shape.fields };
  const errors = [];
  for (const k of Object.keys(rule)) if (k !== 'rule' && !Object.hasOwn(fields, k)) errors.push(`${at}: no ${shown(k)} field on a ${rule.rule} rule (it takes ${Object.keys(fields).join(', ')})`);
  for (const [k, f] of Object.entries(fields)) {
    const v = rule[k];
    if (v === undefined) { if (f.required) errors.push(`${at}: ${k} is required on a ${rule.rule} rule`); continue; }
    const max = k === 'window_days' ? Math.min(f.max, sample_days) : f.max;
    const range = f.gt !== undefined ? ` above ${f.gt}${max !== undefined ? ` and at most ${max}` : ''}` : f.min !== undefined ? ` from ${f.min} to ${max}` : '';
    const bad = f.type === 'metric' ? !(typeof v === 'string' && /^[\w.:/-]{1,100}$/.test(v)) && 'a probe\'s metric name (letters, digits and _ . : / -, at most 100)'
      : f.type === 'text' ? !(typeof v === 'string' && v.trim() && v.length <= f.max && !CONTROL_CHARS.test(v)) && `plain text of at most ${f.max} characters`
      : f.type === 'enum' ? !f.values.includes(v) && `one of ${f.values.join(', ')}`
      : f.type === 'bool' ? typeof v !== 'boolean' && 'true or false'
      : f.type === 'int' ? !(Number.isInteger(v) && v >= f.min && v <= max) && `a whole number${range}`
      : !(typeof v === 'number' && Number.isFinite(v) && (f.gt !== undefined ? v > f.gt : f.min === undefined || v >= f.min) && (max === undefined || v <= max)) && `a number${range}`;
    if (bad) errors.push(`${at}: ${k} is ${shown(v)}: ${bad}${k === 'window_days' && Number.isInteger(v) && v > max && v <= f.max ? ` (the sensor keeps ${sample_days} days of samples)` : ''}`);
  }
  if (shape.one_of && !shape.one_of.some((k) => rule[k] !== undefined)) errors.push(`${at}: a ${rule.rule} rule needs ${shape.one_of.join(' or ')}`);
  for (const n of shape.needs ?? []) if (rule[n.field] === undefined && rule[n.when] !== undefined && (n.is === undefined || rule[n.when] === n.is)) errors.push(`${at}: ${n.field} is required on a ${rule.rule} rule with ${n.when}${n.is === undefined ? '' : ` ${JSON.stringify(n.is)}`} (how its samples count: delta or total)`);
  return errors;
}
// The Revenue gate (series@1, kit-1332): may anything the kit computes from sensor m's series (an
// episode, a reading, a series' figures, a scenario or its score) reach the log? Yes when m says
// revenue: false (its metrics are no sales, payments or income); otherwise (no revenue field, true, or
// anything else: the mark fails closed) only when its revenue_door names a one-way-door question the
// owner answered Yes themselves to this instance's revenue question (class one-way-door, scope revenue;
// ruling d-20261212-153530300-supervisor) (ownerSaysYes: their own pick, never an answer recorded from chat or a
// thread, nor one rewritten since), or when origin is one GitHub repo (one fetch url, every push url
// the same repo) that gh repo view says is exactly PRIVATE. That read is gh's own (never
// repoVisibility's, which counts INTERNAL as private), host-qualified and without GH_HOST or GH_REPO,
// within 5 s (DEVTEAM_GH_TIMEOUT_MS, a positive whole number, for tests), and made at most once per
// process (the first call that gets that far), its answer kept for the process's life: a poll or a
// command is a short process. INTERNAL, PUBLIC, any other answer, a failed read and a timeout all hold.
// Returns { ok: true, via: 'not-revenue' | 'door' | 'private', question? } or { ok: false, reason, why }:
// reason bad-sensor, repo-unknown, repo-timeout, repo-unread, repo-public or repo-internal; why one plain
// sentence, which names no figure.
export const seriesAllowed = (() => {
  let read = null;
  const visibility = () => (read ??= (() => {
    const urls = (push) => String(git(['remote', 'get-url', ...(push ? ['--push'] : []), '--all', 'origin']) ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
    const fetches = urls(false);
    if (fetches.length !== 1) return { reason: 'repo-unknown', why: `origin has ${fetches.length} fetch urls, not one, so no one repo can be read as private` };
    // a repo is named only by a name of strict shape, [host[:port]/]owner/repo, as outsideAllowed names it:
    // ghSpec's host is anything but '/' and '@', so a token in a query, fragment or port before the path
    // would be named, in gh's arguments and in why
    const repoOf = (u) => { const s = ghSpec(u); return s && /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*(?::\d+)?\/)?(?!\.+\/)[\w.-]+\/(?!\.+$)[\w.-]+$/i.test(s) ? s : null; };
    const spec = repoOf(fetches[0]);
    if (!spec) return { reason: 'repo-unknown', why: "origin names no GitHub owner/repo, so GitHub can't say this repo is private" };
    if (urls(true).some((u) => repoOf(u) !== spec)) return { reason: 'repo-unknown', why: `origin pushes somewhere other than ${spec}, the repo whose visibility would be read` };
    const ghRepo = spec.split('/').length === 2 ? `github.com/${spec}` : spec;
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'GH_HOST' && k !== 'GH_REPO'));
    const t = Number(process.env.DEVTEAM_GH_TIMEOUT_MS);
    const ms = Number.isInteger(t) && t > 0 ? t : 5000;
    const r = spawnSync('gh', ['repo', 'view', ghRepo, '--json', 'visibility', '--jq', '.visibility'], { cwd: mainRoot, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: ms, killSignal: 'SIGKILL' });
    if (r.error?.code === 'ETIMEDOUT') return { reason: 'repo-timeout', why: `gh repo view ${spec} didn't answer within ${ms / 1000} s, so ${spec} isn't known to be private` };
    if (r.error || r.status !== 0) return { reason: 'repo-unread', why: `gh repo view ${spec} failed (${r.error?.code === 'ENOENT' ? 'gh is not on the path' : r.error?.code ?? (r.signal ? `killed by ${r.signal}` : `exit ${r.status}`)}), so ${spec} isn't known to be private` };
    const said = String(r.stdout ?? '').trim();
    if (said === 'PRIVATE') return { said };
    if (said === 'PUBLIC') return { reason: 'repo-public', why: `${spec} is public` };
    if (said === 'INTERNAL') return { reason: 'repo-internal', why: `${spec} is internal (every member of its enterprise can read it)` };
    return { reason: 'repo-unread', why: `gh says ${spec}'s visibility is ${JSON.stringify(said.slice(0, 40))}, not PRIVATE` };
  })());
  // A question's fields that bind it to nothing: who posted it, what it asks and how it is rated, and its
  // answer. Every other field of the question type binds it to something else (approves, blocks, re, goal,
  // ticket, sensor, thread, settles, …), so its Yes is also that thing's; a field the schema gains is a
  // binding until it is named here, and the revenue door fails closed (ruling d-20261212-201258523-supervisor).
  // The bindings are read from the schema on first use, so nothing reads it as the kit loads
  const UNBOUND = new Set(['from', 'via', 'via_label', 'owner_act', 'person', 'kind', 'class', 'scope', 'question', 'context', 'options', 'choices', 'links', 'rule_scope', 'recommendation', 'confidence', 'default', 'deadline', 'stake', 'urgency', 'evidence', 'note', 'why_asked', 'new_because', 'no_default', 'owner_said', 'owner_said_turn', 'owner_said_at', 'status', 'reason', 'answer', 'said', 'turn', 'said_at', 'answer_seen', 'autonomy', 'standing_rule', 'secrets_posted', 'result', 'declined', 'question_hash', 'files', 'choice', 'reading', 'corrected', 'reading_void', 'reading_withdrawn', 'rebind', 'rebind_void', 'not_answer', 'words_part', 'words_whole']);
  let bindings = null;
  const empty = (x) => x === undefined || x === null || x === '' || x === false || (Array.isArray(x) && !x.length) || (isObj(x) && !Object.keys(x).length);
  const boundBy = (q) => (bindings ??= Object.keys(SCHEMA.$defs.types.question.properties).filter((k) => !UNBOUND.has(k))).find((k) => !empty(q[k])) ?? null;
  return function seriesAllowed(m) {
    if (!isObj(m) || typeof m.name !== 'string') return { ok: false, reason: 'bad-sensor', why: 'the Revenue gate reads a sensor entry from settings' };
    if (m.revenue === false) return { ok: true, via: 'not-revenue' };
    let door = '';
    if (m.revenue_door !== undefined) {
      // the one question, read without questions()' side notes (the gate only reads)
      const q = typeof m.revenue_door === 'string' ? logGet(m.revenue_door) : null;
      const v = q?.type === 'question' ? questionView(q) : null;
      // only this instance's revenue question (supervisor.md Revenue; ruling d-20261212-153530300-supervisor):
      // a one-way door asked --class one-way-door --scope revenue and bound to nothing (a design's, a ticket's or
      // other acts' door on money is not it; rulings d-20261212-181215579, d-20261212-192038603 and
      // d-20261212-201258523, supervisor). Another door's Yes never opens it
      const bound = v ? boundBy(q) : null;
      const revenueDoor = v && isDoorQuestion(v) && v.class === 'one-way-door' && v.scope === 'revenue' && bound === null;
      if (revenueDoor && ownerSaysYes(v)) return { ok: true, via: 'door', question: v.id };
      door = typeof m.revenue_door !== 'string' ? `, and its revenue_door ${String(JSON.stringify(m.revenue_door)).slice(0, 60)} is not a q- id` : `, and its revenue_door ${JSON.stringify(m.revenue_door.slice(0, 60))} ${!v ? 'names no question' : !isDoorQuestion(v) ? 'is not a one-way-door question' : !revenueDoor ? `is not this instance's revenue question (a one-way door asked --class one-way-door --scope revenue and bound to nothing${bound ? `; its ${bound} binds it` : ''})` : 'has no Yes of the owner\'s own'}`;
    }
    const vis = visibility();
    if (vis.said === 'PRIVATE') return { ok: true, via: 'private' };
    return { ok: false, reason: vis.reason, why: `sensor ${m.name} counts as revenue (no revenue: false), ${vis.why}${door}: its figures reach the log only on a private repo, or with the owner's Yes to its revenue door` };
  };
})();
// A sensor URL, or text that may hold one (a fetch error), as it may be shown or logged: no
// userinfo and no query or fragment, whose values may be secrets whatever they are named.
export const sensorShown = (text) => redactUrl(text).replace(/\b(https?:\/\/[^\s?#]*)[?#][^\s'"<>)]*/gi, '$1?…');
// Defaults, then sensor_defaults, then the kind's own (a probe every 5 minutes even where URL
// checks run every minute), then the entry, then its name from its key, last, so neither the entry
// nor the defaults can rename its folder. An entry validate refuses is never polled, but for its
// watch rules (watch-rule@1, kit-1332): a rule validate refuses drops only itself, warned, and the
// sensor polls with the rest (all of them, when watch is no object or the sensor a URL check). No
// sensor takes revenue, revenue_door or watch from sensor_defaults: they are left out of the defaults,
// warned, so a default can't mark every sensor not revenue (validate refuses them there).
export const sensorEntries = (sensors, defaults) => {
  const OWN = ['revenue', 'revenue_door', 'watch'];
  const defs = isObj(defaults) ? Object.fromEntries(Object.entries(defaults).filter(([k]) => !OWN.includes(k))) : {};
  if (isObj(defaults) && OWN.some((k) => Object.hasOwn(defaults, k))) warn(`sensor_defaults: ${OWN.filter((k) => Object.hasOwn(defaults, k)).join(', ')} ignored: each sensor says its own`);
  return Object.entries(isObj(sensors) ? sensors : {}).map(([name, m]) => {
    if (!SENSOR_NAME.test(name) || !isObj(m) || m.watch === undefined) return [name, m];
    const kind = m.kind ?? defs.kind ?? 'http';
    const drop = (rule, why) => warn(`sensor "${sensorShown(name)}" watch rule ${rule} ignored: ${why}`);
    if (kind === 'http' || !isObj(m.watch)) {
      drop('(all)', kind === 'http' ? 'no watch on a URL check (kind http): watch rules go on a probe or stream sensor\'s metrics' : 'watch is an object of named rules');
      const { watch, ...rest } = m;
      return [name, rest];
    }
    const sampleDays = m.sample_days ?? defs.sample_days ?? SENSOR_DEFAULTS.sample_days;
    const kept = {};
    for (const [rn, r] of Object.entries(m.watch)) {
      const why = Object.keys(kept).length >= WATCH_RULE_SHAPE.max_rules ? `past the ${WATCH_RULE_SHAPE.max_rules} rules a sensor takes` : watchRuleProblems(name, rn, r, { sample_days: sampleDays })[0];
      if (why) drop(JSON.stringify(rn).slice(0, 66), why);
      else kept[rn] = r;
    }
    return [name, { ...m, watch: kept }];
  }).filter(([name, m]) => {
    const why = sensorProblems({ sensors: { [name]: m }, sensor_defaults: defs })[0];
    return !why || (warn(`sensor "${sensorShown(name)}" ignored: ${why}`), false);
  }).map(([name, m]) => {
    const kind = m.kind ?? defs.kind ?? 'http';
    return { ...SENSOR_DEFAULTS, ...defs, ...(SENSOR_KIND_DEFAULTS[kind] ?? {}), ...m, kind, name, shown_url: typeof m.url === 'string' ? sensorShown(m.url) : null };
  });
};
export const sensorList = () => { const s = loadSettings(); return sensorEntries(s.sensors, s.sensor_defaults); };
export const sensorOf = (name) => sensorList().find((m) => m.name === name) ?? die(`no sensor ${name} in settings (sensors)`);
export const sensorDir = (name) => path.join(runDir, 'sensors', name);
// The state the last poll saved. A file that holds no object (null, a list, a number, a string, cut-off
// JSON) reads as no state, so every reader goes on and the next poll writes it anew (kit-1716).
export const sensorState = (name) => { try { const st = JSON.parse(fs.readFileSync(path.join(sensorDir(name), 'state.json'), 'utf8')); if (isObj(st)) return st; } catch {} return { state: 'unknown', fails: 0 }; };
// What is wrong with a sensor's state file, in words that follow its name; null when it reads, or there is none yet.
export function sensorStateProblem(name) {
  let text;
  try { text = fs.readFileSync(path.join(sensorDir(name), 'state.json'), 'utf8'); } catch (e) { return e?.code === 'ENOENT' ? null : `can't be read (${e?.code ?? 'an error'})`; }
  let st;
  try { st = JSON.parse(text); } catch { return 'is not JSON'; }
  return isObj(st) ? null : `holds ${st === null ? 'null' : Array.isArray(st) ? 'a list' : `a ${typeof st}`}, not an object`;
}
// written aside and renamed over: the dashboard, wait and a manual poll read it while it's written
export const saveSensorState = (name, st) => writeJsonAtomic(path.join(sensorDir(name), 'state.json'), st);
// Samples are read once per process (the dashboard and metrics ask several times a refresh).
export const SAMPLES = new Map();
export function sensorSamples(name, sinceMs = 0) {
  if (!SAMPLES.has(name)) {
    const all = [];
    for (const l of (readText(path.join(sensorDir(name), 'samples.jsonl')) ?? '').split('\n')) {
      if (!l) continue;
      try { const s = JSON.parse(l); s.t = Date.parse(s.at); all.push(s); } catch {}
    }
    SAMPLES.set(name, all);
  }
  return SAMPLES.get(name).filter((s) => s.t >= sinceMs);
}
// series@1's reader (kit-1333): the samples of one sensor series, [{ t, value, unit }] (t in ms, unit a
// string or null), oldest first, only t >= since. They are the rows of the sensor's samples file
// (run/sensors/<sensor>/samples.jsonl, read once per process through sensorSamples) whose metric is the
// ref's and whose value is a finite number. A metric never written, or a sensor with no samples file,
// gives []. A ref parseSeriesRef refuses (a record: ref among them) throws: a caller reads a ref it
// parsed. A rule, a reading or a scenario sees only this, so a record: reader added later changes none.
export function seriesSamples(ref, { since = 0 } = {}) {
  const p = parseSeriesRef(ref);
  if (p.error) throw new Error(`seriesSamples: ${p.error}`);
  return sensorSamples(p.sensor, since)
    .filter((s) => s.metric === p.metric && typeof s.value === 'number' && Number.isFinite(s.value) && Number.isFinite(s.t))
    .map((s) => ({ t: s.t, value: s.value, unit: typeof s.unit === 'string' ? s.unit : null }))
    .sort((a, b) => a.t - b.t);
}
// watch-rule@1's coverage (kit-1333): when the sensor was heard, from its samples' times (any metric's:
// a poll writes its metrics at one time), up to now. Two samples at most 2 x every_minutes apart cover
// the time between them. A longer gap is not covered, nor the time before the first sample, nor the time
// since the last one once now is more than 2 x every_minutes past it: time the sensor didn't hear is not
// "nothing happened". Samples after now are left out. Pure. → { every_ms, now, last (the newest sample's
// time, or null), spans: [[from, to], …] } in ms, oldest first, each from < to, none touching.
export function seriesCoverage(samples, { every_minutes, now }) {
  if (!(every_minutes > 0) || !Number.isFinite(now)) throw new TypeError('seriesCoverage: every_minutes above 0 and a finite now (ms)');
  const every = every_minutes * 60000;
  const ts = samples.map((s) => s?.t).filter((t) => Number.isFinite(t) && t <= now).sort((a, b) => a - b);
  const spans = [];
  const add = (a, b) => { const last = spans[spans.length - 1]; if (last && last[1] === a) last[1] = b; else spans.push([a, b]); };
  for (let i = 1; i < ts.length; i++) if (ts[i] > ts[i - 1] && ts[i] - ts[i - 1] <= 2 * every) add(ts[i - 1], ts[i]);
  const last = ts.length ? ts[ts.length - 1] : null;
  if (last !== null && now > last && now - last <= 2 * every) add(last, now);
  return { every_ms: every, now, last, spans };
}
// watch-rule@1's arithmetic (kit-1333): one rule judged at now over its samples. Pure: it reads no file
// and no clock, and changes none of its inputs. rule is one watchRuleProblems accepts (its defaults from
// WATCH_RULE_SHAPE); samples are the rule metric's [{ t, value }], oldest first (seriesSamples), or
// { <metric>: [...] } holding the rule's metric and a runway's rate_metric; coverage is seriesCoverage's
// over the sensor's samples at the same now. → { state: 'fire'|'clear'|'insufficient', value (what it
// judged), expected ({ value, low?, high? }: the normal, its range), window ({ from, to, covered }: the
// span it read, ISO, and the share heard, 0-1), projection ({ text, at?, value? }), reason (one plain
// sentence) }, each but state and reason null when it has none. insufficient is "waiting for history":
// too little heard to judge, and never fires. An unknown rule, or a now that is no finite number, throws.
export const watchEval = (() => {
  const H = 3600000, D = 86400000;
  const iso = (ms) => new Date(ms).toISOString();
  const day = (ms) => iso(ms).slice(0, 10);
  // a time in words: the hour and the day, UTC
  const when = (ms) => `${iso(ms).slice(11, 16)} UTC on ${day(ms)}`;
  const num = (x) => String(Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 10) / 10);
  const sum = (xs) => xs.reduce((a, b) => a + b, 0);
  const median = (xs) => { const s = [...xs].sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  // a quantile of sorted values, interpolated between ranks (q 0.25 of 1,2,3,4 is 1.75)
  const quantile7 = (s, q) => { const h = (s.length - 1) * q, lo = Math.floor(h); return s[lo] + (h - lo) * (s[Math.min(lo + 1, s.length - 1)] - s[lo]); };
  // the time in [a, b) the spans cover
  const covered = (spans, a, b) => { let c = 0; for (const [x, y] of spans) { if (x >= b) break; if (y > a) c += Math.min(b, y) - Math.max(a, x); } return c; };
  // whether the time from a to b (a < b) lies wholly inside one span; asked with b never falling, as it
  // walks the spans once
  const wholly = (spans) => { let k = 0; return (a, b) => { while (k < spans.length && spans[k][1] < b) k++; return a < b && k < spans.length && spans[k][0] <= a; }; };
  // a span of no length (one sample) has no share heard, so it carries none
  const windowOf = (cov, from, to) => (to > from ? { from: iso(from), to: iso(to), covered: Math.round((covered(cov.spans, from, to) / (to - from)) * 1000) / 1000 } : { from: iso(from), to: iso(to) });
  const result = (state, reason, more = {}) => ({ state, value: null, expected: null, window: null, projection: null, ...more, reason });
  const waiting = (reason, more) => result('insufficient', `waiting for history: ${reason}`, more);
  const heardNow = (cov, now) => cov.last !== null && now - cov.last <= 2 * cov.every_ms;
  const silence = (cov, now) => (cov.last === null ? 'nothing heard yet' : `not heard for ${num((now - cov.last) / H)} h`);
  // a counting series as what each sample adds: delta, its value; total (a running total that resets at
  // each UTC day), its rise since the sample before on the same UTC day, or its value after a new day or a
  // fall. counted: the time since the sample before is wholly covered, so the count belongs to heard time.
  const countsOf = (xs, counting, spans) => {
    const heard = wholly(spans);
    return xs.map((s, i) => {
      const p = xs[i - 1];
      const n = counting === 'total' && p && Math.floor(p.t / D) === Math.floor(s.t / D) && s.value >= p.value ? s.value - p.value : s.value;
      return { t: s.t, n, counted: !!p && heard(p.t, s.t) };
    });
  };
  const rules = {
    threshold(r, xs, cov) {
      if (!xs.length) return waiting('no samples yet');
      const last = xs[xs.length - 1];
      const past = (v) => (r.above !== undefined && v > r.above) || (r.below !== undefined && v < r.below);
      const run = xs.slice(-r.for);
      const bound = r.above !== undefined && (r.below === undefined || last.value > r.above) ? r.above : r.below;
      const expected = r.above !== undefined && r.below !== undefined ? { value: bound, low: r.below, high: r.above } : { value: bound };
      const more = { value: last.value, expected, window: windowOf(cov, run[0].t, last.t) };
      const side = r.above !== undefined && last.value > r.above ? `above ${num(r.above)}` : `below ${num(r.below)}`;
      if (run.length === r.for && run.every((s) => past(s.value))) return result('fire', `${num(last.value)} is ${side}${r.for > 1 ? ` for ${r.for} samples in a row` : ''}`, more);
      const n = [...xs].reverse().findIndex((s) => !past(s.value));
      return result('clear', past(last.value) ? `${num(last.value)} is ${side}, ${n === -1 ? xs.length : n} of the ${r.for} samples in a row it takes` : `${num(last.value)} is within its bound`, more);
    },
    change(r, xs, cov) {
      if (!xs.length) return waiting('no samples yet');
      const last = xs[xs.length - 1];
      if (r.to !== undefined) {
        const was = [...xs].reverse().find((s) => s.value !== r.to);
        const more = { value: last.value, expected: was ? { value: was.value } : null, window: windowOf(cov, xs[0].t, last.t) };
        return last.value === r.to ? result('fire', `${num(last.value)} has reached ${num(r.to)}`, more) : result('clear', `${num(last.value)} is not ${num(r.to)}`, more);
      }
      // an episode opens on a move in direction from the value before (any: either way), and holds while the
      // value stays at or past the level it moved to; a move back closes it (and opens none)
      let open = null;
      for (let i = 1; i < xs.length; i++) {
        const [a, b] = [xs[i - 1].value, xs[i].value];
        if (a === b) continue;
        if (open) { if (open.dir > 0 ? b < open.level : b > open.level) open = null; continue; }
        const dir = Math.sign(b - a);
        if (r.direction === 'any' || (r.direction === 'up' ? dir > 0 : dir < 0)) open = { dir, from: a, level: b, at: xs[i].t };
      }
      if (!open) return result('clear', `${num(last.value)}: no move ${r.direction === 'any' ? '' : `${r.direction} `}that still holds`, { value: last.value, window: windowOf(cov, xs[0].t, last.t) });
      return result('fire', `${num(last.value)}, ${open.dir > 0 ? 'up' : 'down'} from ${num(open.from)} since ${when(open.at)}`, { value: last.value, expected: { value: open.from }, window: windowOf(cov, open.at, last.t) });
    },
    stale(r, xs, cov, now) {
      const from = now - r.window_days * D;
      const window = windowOf(cov, from, now);
      if (!heardNow(cov, now)) return waiting(silence(cov, now), { window });
      const heard = covered(cov.spans, from, now);
      if (heard < 0.5 * (now - from)) return waiting(`${Math.round(window.covered * 100)}% of the ${r.window_days}-day window heard, 50% needed`, { window });
      const counts = countsOf(xs, r.counting, cov.spans);
      const events = sum(counts.filter((c) => c.counted && c.t > from).map((c) => Math.max(0, c.n)));
      if (events < r.min_events) return waiting(`${num(events)} event(s) in the window, ${r.min_events} needed`, { window });
      const lastAt = counts.findLast((c) => c.n > 0).t;
      const quiet = covered(cov.spans, lastAt, now);
      const rate = events / heard;
      const projection = { text: `usually about 1 every ${num(1 / rate / H)} h; none for ${num(quiet / H)} h` };
      const more = { value: quiet / H, expected: { value: 1 / rate / H }, window, projection };
      const p = Math.exp(-rate * quiet);
      return p < r.p ? result('fire', `none for ${num(quiet / H)} h heard, against about 1 every ${num(1 / rate / H)} h: that long a silence has a chance of ${p.toPrecision(2)}, under ${r.p}`, more)
        : result('clear', `none for ${num(quiet / H)} h heard: that long a silence has a chance of ${p.toPrecision(2)}, not under ${r.p}`, more);
    },
    baseline(r, xs, cov, now) {
      const top = Math.floor(now / H) * H - H;
      const buckets = new Map();
      const counts = r.counting ? countsOf(xs, r.counting, cov.spans) : xs.map((s) => ({ t: s.t, n: s.value, counted: true }));
      for (const c of counts) { const h = Math.floor(c.t / H) * H; if (h <= top) { if (!buckets.has(h)) buckets.set(h, []); buckets.get(h).push(c); } }
      // an hour's value: the sum of its counted deltas (a count), or the median of its samples (a level);
      // none for an hour under half heard
      const hourly = (h) => {
        if (covered(cov.spans, h, h + H) < H / 2) return undefined;
        const cs = buckets.get(h) ?? [];
        if (r.counting) return sum(cs.filter((c) => c.counted).map((c) => c.n));
        return cs.length ? median(cs.map((c) => c.n)) : undefined;
      };
      const v = hourly(top);
      if (v === undefined) return waiting(`the hour from ${when(top)} was under half heard`, { window: windowOf(cov, top, top + H) });
      let normal = null, why = '';
      if (covered(cov.spans, now - 28 * D, now) >= 21 * D) {
        const pts = [];
        for (let w = 1; w <= 4; w++) for (const d of [-1, 0, 1]) { const x = hourly(top - w * 168 * H + d * H); if (x !== undefined) pts.push(x); }
        const m = pts.length ? median(pts) : 0;
        const mad = pts.length ? median(pts.map((x) => Math.abs(x - m))) : 0;
        if (pts.length >= 9 && mad > 0) normal = { m, sigma: 1.4826 * mad, how: `this hour of the week over ${pts.length} past hours`, from: now - 28 * D };
        else why = pts.length < 9 ? `${pts.length} past hours of this hour of the week, 9 needed` : 'this hour of the week never varies';
      } else why = 'under 3 weeks heard for an hour-of-week normal';
      if (!normal) {
        const from = top - r.window_days * D;
        const vals = [];
        for (let h = from; h < top; h += H) { const x = hourly(h); if (x !== undefined) vals.push(x); }
        const s = [...vals].sort((a, b) => a - b);
        const iqr = s.length ? quantile7(s, 0.75) - quantile7(s, 0.25) : 0;
        if (covered(cov.spans, from, top) < 0.5 * (top - from)) why += `; under half of the last ${r.window_days} days heard`;
        else if (vals.length < r.min_samples) why += `; ${vals.length} hourly values in the last ${r.window_days} days, ${r.min_samples} needed`;
        else if (!(iqr > 0)) why += `; the last ${r.window_days} days never vary`;
        else normal = { m: median(vals), sigma: iqr / 1.349, how: `the last ${r.window_days} days' ${vals.length} hourly values`, from };
      }
      if (!normal) return waiting(why, { value: v, window: windowOf(cov, top, top + H) });
      const { m, sigma } = normal;
      const z = (v - m) / sigma;
      const [low, high] = [m - r.k * sigma, m + r.k * sigma];
      const more = { value: v, expected: { value: m, low, high }, window: windowOf(cov, normal.from, top + H), projection: { text: `expected about ${num(m)} (usual range ${num(low)}-${num(high)})`, value: m } };
      const fires = r.direction === 'up' ? z > r.k : r.direction === 'down' ? z < -r.k : Math.abs(z) > r.k;
      return result(fires ? 'fire' : 'clear', `${num(v)} in the hour from ${when(top)}, ${num(Math.abs(z))} times the usual spread ${z < 0 ? 'below' : 'above'} ${num(m)}, the normal of ${normal.how}`, more);
    },
    runway(r, xs, cov, now, rateXs) {
      const from = now - r.window_days * D;
      const window = windowOf(cov, from, now);
      if (!xs.length) return waiting('no samples yet', { window });
      if (!heardNow(cov, now)) return waiting(silence(cov, now), { window });
      const heard = covered(cov.spans, from, now);
      if (heard < 3 * D) return waiting(`${num(heard / D)} covered day(s), 3 needed`, { window });
      if (heard < 0.5 * (now - from)) return waiting(`${Math.round(window.covered * 100)}% of the ${r.window_days}-day window heard, 50% needed`, { window });
      const onHand = xs[xs.length - 1].value;
      const used = r.rate_metric
        ? sum(countsOf(rateXs, r.counting, cov.spans).filter((c) => c.counted && c.t > from).map((c) => Math.max(0, c.n)))
        : ((heardBetween) => sum(xs.map((s, i) => (i && heardBetween(xs[i - 1].t, s.t) && s.t > from ? Math.max(0, xs[i - 1].value - s.value) : 0))))(wholly(cov.spans));
      const rate = used / (heard / D);
      if (!(rate > 0)) return waiting(`no ${r.rate_metric ? r.rate_metric : 'fall'} in the ${num(heard / D)} days heard, so no rate to project`, { value: onHand, window });
      const left = Math.max(0, onHand) / rate;
      // past 10 years no date is named: a far one isn't news, and past year 9999 none can be written
      const at = left <= 3653 ? now + left * D : null;
      const text = onHand <= 0 ? `has run out (${num(onHand)} on hand)` : at === null ? 'lasts over 10 years at this rate' : left < 0.5 ? `runs out within a day (around ${day(at)})` : `runs out in about ${Math.round(left)} day${Math.round(left) === 1 ? '' : 's'} (around ${day(at)})`;
      const more = { value: onHand, window, projection: at === null ? { text } : { text, at: iso(at) } };
      return result(left < r.below_days ? 'fire' : 'clear', `${num(onHand)} on hand at about ${num(rate)} a day over ${num(heard / D)} days heard: ${num(left)} days left, ${left < r.below_days ? 'under' : 'not under'} ${num(r.below_days)}`, more);
    },
    budget(r, xs, cov, now) {
      const d = new Date(now);
      const today = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      const start = r.period === 'day' ? today : r.period === 'week' ? today - ((d.getUTCDay() + 6) % 7) * D : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
      const end = r.period === 'day' ? start + D : r.period === 'week' ? start + 7 * D : Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
      const window = windowOf(cov, start, now);
      const inPeriod = xs.filter((s) => s.t >= start);
      if (!inPeriod.length) return waiting(`nothing recorded this ${r.period} yet`, { window });
      const spend = r.cumulative ? inPeriod[inPeriod.length - 1].value : sum(countsOf(xs, r.counting, cov.spans).filter((c) => c.t >= start).map((c) => c.n));
      const elapsed = (now - start) / (end - start);
      const projected = inPeriod.length >= 3 && elapsed >= 0.2 ? spend / elapsed : null;
      const more = { value: spend, expected: { value: r.cap }, window, projection: projected === null ? null : { text: `on course for ${num(projected)} by ${day(end)} against a cap of ${num(r.cap)}`, at: iso(end), value: projected } };
      if (spend >= r.warn_at * r.cap) return result('fire', `${num(spend)} spent this ${r.period}, at or past ${Math.round(r.warn_at * 100)}% of the cap of ${num(r.cap)}`, more);
      if (projected !== null && projected > r.cap) return result('fire', `${num(spend)} spent with ${Math.round(elapsed * 100)}% of the ${r.period} gone: on course for ${num(projected)}, past the cap of ${num(r.cap)}`, more);
      return result('clear', projected === null ? `${num(spend)} spent this ${r.period}, under ${Math.round(r.warn_at * 100)}% of the cap of ${num(r.cap)}, and too early to project (${Math.round(elapsed * 100)}% gone, ${inPeriod.length} sample(s))` : `${num(spend)} spent: on course for ${num(projected)}, within the cap of ${num(r.cap)}`, more);
    },
  };
  return function watchEval(rule, samples, now, coverage) {
    const shape = isObj(rule) && typeof rule.rule === 'string' && Object.hasOwn(rules, rule.rule) ? WATCH_RULE_SHAPE.rules[rule.rule] : null;
    if (!shape) throw new TypeError(`watchEval: no rule ${JSON.stringify(rule?.rule)}`);
    if (!Number.isFinite(now)) throw new TypeError('watchEval: now is a time in ms');
    const defaults = {};
    for (const [k, f] of Object.entries({ ...WATCH_RULE_SHAPE.common, ...shape.fields })) if (f.default !== undefined) defaults[k] = f.default;
    const r = { ...defaults, ...shape.defaults, ...rule };
    // a metric's samples as judged: a finite time up to now and a finite value, oldest first (copied only
    // when they are not so already, as seriesSamples gives them)
    const of = (metric) => {
      const xs = Array.isArray(samples) ? (metric === r.metric ? samples : []) : isObj(samples) && Array.isArray(samples[metric]) ? samples[metric] : [];
      const good = (s) => isObj(s) && Number.isFinite(s.t) && typeof s.value === 'number' && Number.isFinite(s.value) && s.t <= now;
      let ready = true;
      for (let i = 0; i < xs.length && ready; i++) ready = good(xs[i]) && (i === 0 || xs[i - 1].t <= xs[i].t);
      return ready ? xs : xs.filter(good).sort((a, b) => a.t - b.t);
    };
    const cov = isObj(coverage) && Array.isArray(coverage.spans) ? coverage : { every_ms: 0, now, last: null, spans: [] };
    return rules[r.rule](r, of(r.metric), cov, now, r.rate_metric ? of(r.rate_metric) : []);
  };
})();
// Nearest-rank quantile: the value at rank ceil(q n).
export const quantile = (xs, q) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.max(0, Math.ceil(q * s.length) - 1)]; };
export const fmtMs = (ms) => (ms == null ? '-' : ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`);
// One URL check. Never throws: a failure is a sample like any other. No answer in timeout_s (the
// abort timer, or the connect's own timeout), or a connect that timed out on every address of the host
// (httpFamilyTimedOut), is tried once more after HTTP_RETRY_PAUSE_MS before it
// counts: on a loaded box the timer can fire before an answer that came is handled (daily review
// 2026-12-05, load 60-130: one fleet's sites 99.6-100% up while two others' read 80-89% from the same
// box). The sample is the second try's (its ms the second try's alone), with retried: { error, ms } of
// the first, so metrics can tell a confirmed timeout, and an answer on the second try, from a
// first-try answer. Any other failure (an HTTP status, a refused connection, a bad certificate) is the
// sample at once, tried once. So a check can take sensorPollWorstS: wait's poll limit counts it.
export const HTTP_RETRY_PAUSE_MS = 2000;
// No answer in time: the abort timer (TimeoutError) or undici's own connect timeout.
export const httpTimedOut = (e) => e?.name === 'TimeoutError' || e?.cause?.code === 'UND_ERR_CONNECT_TIMEOUT';
// A connect that timed out on one address after another (happy eyeballs, autoSelectFamily): Node gives each
// address of a host but 250 ms before it tries the next. With a reachable address first and one the box
// can't reach after it (often IPv6), a starved prober gave the first up at 250 ms, the second failed, and an
// up site read 'connection timed out' (ETIMEDOUT) in about a second, well inside timeout_s. Such a try is
// tried again like a timeout, and the second try gives each address HTTP_FAMILY_ATTEMPT_MS, at most half of
// timeout_s so the next address still has the other half, never less than the process's own default.
// The first try keeps Node's default: a host whose first address is dead still answers in well under a second.
// Node 26's undici (8) reports the same failure as its own connect timeout (UND_ERR_CONNECT_TIMEOUT, naming the
// addresses it tried), in about the same time: inside timeout_s it is this case too.
export const httpFamilyTimedOut = (e, ms, m) => e?.name !== 'TimeoutError' && ['ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT'].includes(e?.cause?.code) && ms < m.timeout_s * 1000;
export const HTTP_FAMILY_ATTEMPT_MS = 2500;
export const httpFamilyAttemptMs = (m, floor) => Math.max(floor, Math.min(HTTP_FAMILY_ATTEMPT_MS, Math.floor((m.timeout_s * 1000) / 2)));
// The longest one poll of a sensor can take, in seconds: a probe's probe_timeout_s; a URL check's two
// tries of timeout_s and the pause between them.
export const sensorPollWorstS = (m) => (m.kind === 'http' ? 2 * m.timeout_s + HTTP_RETRY_PAUSE_MS / 1000 : m.probe_timeout_s);
// wait's limit on one poll, in whole ms (spawnSync throws on a fraction): a minute past the slowest sensor's worst case, as they run in parallel
export const sensorPollBudgetMs = (ms) => Math.ceil((Math.max(0, ...ms.filter((m) => m.kind === 'probe' || m.kind === 'http').map(sensorPollWorstS)) + 60) * 1000);
// How late this process's own timer runs: a timer of `every` ms, re-armed each time it fires, and the
// worst lateness seen, the one still pending at stop() included. A starved prober (a loaded box) reads
// late; that is what turns a slow answer into a timeout here and not at the site (salience, kit-1305).
export function timerLag(every = 200) {
  let worst = 0, due = performance.now() + every, h = null;
  const tick = () => { const now = performance.now(); worst = Math.max(worst, now - due); due = now + every; h = setTimeout(tick, every); h.unref?.(); };
  h = setTimeout(tick, every);
  h.unref?.();
  return { stop: () => { clearTimeout(h); return Math.max(0, Math.round(Math.max(worst, performance.now() - due))); } };
}
// Waits a turn (setImmediate), then until no URL check of this process is running. The turn comes first:
// every poll whose check ended in the same turn has written its sample before any judges (final-2b F3),
// and work that reaches here in a poll's first turn (a probe that failed before it ran) waits for the
// checks that open in the next one instead of running inside them (task-8 F1). A poll writes only after
// it: its log and git work then lands inside no open check, where a check's timer would read it as load
// and its real timeout as degraded. A stream's drain reaches it in the first turn: listed before every
// URL sensor it runs before any check opens, listed after one it runs once the checks have ended.
export async function httpChecksDone() {
  await new Promise((go) => setImmediate(go));
  while (httpCheck.running) await new Promise((go) => (httpCheck.waiting ??= []).push(go));
}
// lag_ms covers the whole check, from the first try's start to the result: both tries and the pause.
export async function httpCheck(m) {
  // the checks of this process still running: a poll judges only once none is, so its work (the log,
  // git) never blocks a check another sensor is timing (httpCheck.waiting: the polls waiting for that)
  httpCheck.running = (httpCheck.running ?? 0) + 1;
  // through a proxy, counted on the safe side: Node's fetch may take one when proxy use is on
  // (NODE_USE_ENV_PROXY, which wait sets, or --use-env-proxy in NODE_OPTIONS or on node's own command
  // line) and any proxy variable is set. Which one it takes (an https URL falls back to HTTP_PROXY),
  // NO_PROXY and a redirect's host differ between Node versions; a check counted proxied that went
  // direct only needs a corroborator, the reverse would let a proxy's own failure confirm itself.
  // Node 18 ignores the variables and counts as proxied too.
  const env = process.env;
  const proxyOn = !['', '0', undefined].includes(env.NODE_USE_ENV_PROXY) || /--use-env-proxy\b/.test(env.NODE_OPTIONS ?? '') || process.execArgv.includes('--use-env-proxy');
  const proxied = proxyOn && ['http_proxy', 'HTTP_PROXY', 'https_proxy', 'HTTPS_PROXY'].some((k) => env[k]);
  const via = proxied ? { proxied: true } : {};
  try {
    const lag = timerLag();
    const first = await httpCheckOnce(m, 1);
    if (!first.timedOut) { delete first.timedOut; delete first.familyTimedOut; return { ...first, ...via, lag_ms: lag.stop() }; }
    await new Promise((r) => setTimeout(r, HTTP_RETRY_PAUSE_MS));
    const second = await httpCheckOnce(m, 2, { patient: first.familyTimedOut });
    delete second.timedOut;
    delete second.familyTimedOut;
    return { ...second, ...via, retried: { error: first.error, ms: first.ms }, lag_ms: lag.stop() };
  } finally {
    // woken on the next turn, not now: the poll whose check this was appends its sample first
    if (--httpCheck.running === 0) for (const go of (httpCheck.waiting ?? []).splice(0)) setImmediate(go);
  }
}
// fail_kind on a failed try: an error answer (http-5xx, refused, dns, tls), a hang (timeout), or an
// answer that isn't the expected page (mismatch); none for an error it can't place (EHOSTUNREACH).
export async function httpCheckOnce(m, attempt = 1, { patient = false } = {}) {
  const t0 = performance.now();
  try {
    // A redirect is an answer, not up: a health URL that 302s to a login or maintenance page fails
    // unless the sensor expects that status (or sets follow_redirects).
    // tests only: the fetch fails with this error code, as getaddrinfo or a socket would (no resolver asked)
    const fake = process.env.DEVTEAM_TEST ? process.env.DEVTEAM_TEST_SENSOR_ERROR_CODE : '';
    // a second try after httpFamilyTimedOut: each address gets longer. fetch reads net's default as it
    // starts, so it is set for this call alone and put back at once (both sensor poll and sensor test
    // run URL checks; other checks of the same poll keep the default)
    const floor = net.getDefaultAutoSelectFamilyAttemptTimeout?.();
    const raise = !fake && patient && floor != null;
    if (raise) net.setDefaultAutoSelectFamilyAttemptTimeout(httpFamilyAttemptMs(m, floor));
    let pending;
    try {
      pending = fake ? Promise.reject(Object.assign(new Error(`fetch failed: ${fake}`), { cause: { code: fake } })) : fetch(m.url, { signal: AbortSignal.timeout(m.timeout_s * 1000), redirect: m.follow_redirects ? 'follow' : 'manual', headers: { 'user-agent': 'devteam-sensor' } });
    } finally {
      if (raise) net.setDefaultAutoSelectFamilyAttemptTimeout(floor);
    }
    // tests only: a starved prober, its thread held without CPU while the request is out
    const stall = process.env.DEVTEAM_TEST ? Number(process.env.DEVTEAM_TEST_SENSOR_STALL_MS) || 0 : 0;
    if (stall > 0 && attempt === (Number(process.env.DEVTEAM_TEST_SENSOR_STALL_TRY) || 1)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, stall);
    const r = await pending;
    let body = '';
    if (m.expect?.contains) {
      // read at most 1 MB of the body, enough for a health page
      const reader = r.body?.getReader();
      const dec = new TextDecoder();
      while (reader && body.length < 1048576) { const { done, value } = await reader.read(); if (done) break; body += dec.decode(value, { stream: true }); }
      reader?.cancel().catch(() => {});
    } else await r.body?.cancel().catch(() => {});
    const ms = Math.round(performance.now() - t0);
    const want = m.expect?.status;
    // up is a 2xx (a 3xx is a redirect, not up, unless expected or followed to a 2xx)
    const statusOk = want ? r.status === want : r.status >= 200 && r.status < 300;
    const bodyOk = !m.expect?.contains || body.includes(m.expect.contains);
    const ok = statusOk && bodyOk;
    return { ok, status: r.status, ms, error: statusOk ? (bodyOk ? null : `the body has no "${m.expect.contains}"`) : `HTTP ${r.status}`, ...(ok ? {} : { fail_kind: !statusOk && r.status >= 500 ? 'http-5xx' : 'mismatch' }) };
  } catch (e) {
    const code = e?.cause?.code;
    const words = { ECONNREFUSED: 'connection refused', ENOTFOUND: 'no such host', EAI_AGAIN: 'DNS lookup failed', ECONNRESET: 'connection reset', ETIMEDOUT: 'connection timed out', UND_ERR_CONNECT_TIMEOUT: 'connection timed out', EHOSTUNREACH: 'host unreachable', CERT_HAS_EXPIRED: 'certificate expired', DEPTH_ZERO_SELF_SIGNED_CERT: 'self-signed certificate', ERR_TLS_CERT_ALTNAME_INVALID: 'certificate does not match the host' };
    // an error's text may quote the URL: never its userinfo or query
    const err = e?.name === 'TimeoutError' ? `no answer in ${m.timeout_s}s` : words[code] ?? sensorShown(String(code ?? e?.cause?.message ?? e?.message ?? e).split(m.url).join(sensorShown(m.url))).slice(0, 160);
    const c = String(code ?? '');
    // a reset may come from the prober's own side (a proxy, a full socket table): no kind, so it needs a
    // corroborator; so does EAI_AGAIN, a resolver that didn't answer, which a starved or offline box
    // causes (ENOTFOUND, a name that doesn't exist, is the target's own: dns); a TLS handshake that ran
    // out of time is a hang, not a certificate's answer (ruling d-20261212-131755195)
    const kind = httpTimedOut(e) || ['ETIMEDOUT', 'ERR_TLS_HANDSHAKE_TIMEOUT'].includes(c) ? 'timeout' : c === 'ECONNREFUSED' ? 'refused' : c === 'ENOTFOUND' ? 'dns' : /CERT|TLS|SSL|SIGNATURE/.test(c) || c === 'EPROTO' ? 'tls' : null;
    const ms = Math.round(performance.now() - t0);
    const familyTimedOut = httpFamilyTimedOut(e, ms, m);
    return { ok: false, status: null, ms, error: err, ...(kind ? { fail_kind: kind } : {}), timedOut: httpTimedOut(e) || familyTimedOut, familyTimedOut };
  }
}
// Days until the certificate of an https URL expires (null when it isn't https or can't be read).
export async function tlsDaysLeft(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const tls = await import('node:tls');
  return new Promise((resolve) => {
    const host = u.hostname.replace(/^\[|\]$/g, '');
    // SNI names a host, never an IP address
    const sock = tls.connect({ host, port: Number(u.port || 443), ...(net.isIP(host) ? {} : { servername: host }), timeout: 10000 }, () => {
      const c = sock.getPeerCertificate();
      sock.end();
      resolve(c?.valid_to ? Math.floor((Date.parse(c.valid_to) - Date.now()) / 86400000) : null);
    });
    sock.on('error', () => resolve(null));
    sock.on('timeout', () => { sock.destroy(); resolve(null); });
  });
}
export const sensorSubject = (name) => `sensor:${name}`;
// Whether a sensor is trusted to watch production (salience-settings@1, observation-signal@1): its
// production_sensors mark pins a hash of what it checks, its settings entry over sensor_defaults with
// its kind and without every_minutes (a schedule is not a check), plus a probe's or stream's git blob on
// main. production when the mark's check is that hash, stale when it isn't, unmarked with no mark. The
// kit's own SENSOR_DEFAULTS stay out, so a kit release doesn't stale every mark. Per process, by name.
export function sensorTrust(m, s) {
  const memo = s === undefined ? (sensorTrust.memo ??= new Map()) : null;
  if (memo?.has(m.name)) return memo.get(m.name);
  s ??= loadSettings();
  // the probe's blob on main, else (before it lands) the file here
  let mainBlob = null, blob = null;
  if (m.kind !== 'http') {
    try {
      const rel = `${projectRel}/${probeRel(m)}`;
      const main = projectInRepo ? mainRef() : null;
      mainBlob = (main && git(['rev-parse', `${main}:${rel}`], mainRoot)) || null;
      blob = mainBlob;
      if (!blob) { const b = fs.readFileSync(path.join(projectDir, probeRel(m))); blob = crypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${b.length}\0`), b])).digest('hex'); }
    } catch {}
  }
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
  // the hash of an entry in settings st: its kind m's here, main's own (as sensorEntries resolves it) there
  const hash = (st, kind, b) => {
    const defs = isObj(st.sensor_defaults) ? st.sensor_defaults : {};
    const { every_minutes: _, ...e } = { ...defs, ...(isObj(st.sensors?.[m.name]) ? st.sensors[m.name] : {}) };
    e.kind = kind ?? e.kind ?? 'http';
    if (e.kind !== 'http') e.probe_blob = b;
    return `sha256:${crypto.createHash('sha256').update(JSON.stringify(sorted(e))).digest('hex')}`;
  };
  const check = hash(s, m.kind, blob);
  // kit-1707: with main's entries beside these (loadSettings' pin), the mark holds only when main's entry,
  // and main's probe blob, give the same hash: an entry or probe not landed can't make a sensor production.
  // Main's settings unreadable (final-1 F1): no mark holds. No mainSensors at all is judged as before
  // this ticket, by the entry s has: that is right for kit-1304's settingsAt objects, which are a
  // commit's own settings, but mainSensors is not enumerable, so a copy of loadSettings() ({ ...s },
  // loadSettings({ origin: true })) drops it and would be judged by the checkout alone: pass
  // loadSettings() itself, never a copy (final-1b F2).
  const main = s.mainSensors;
  const landed = !main || (!main.unreadable && hash(main, null, mainBlob) === check);
  const mark = isObj(s.production_sensors) ? s.production_sensors[m.name] : undefined;
  const r = { trust: mark === undefined ? 'unmarked' : isObj(mark) && mark.check === check && landed ? 'production' : 'stale', check, mark: isObj(mark) ? mark : null };
  memo?.set(m.name, r);
  return r;
}
// trust goes on a sensor's own lines (m a polled entry, with its kind), never on a stand-in's ({ name }:
// a remediation's or an incident's line), whose sensor may not be the one the line is about
export function sensorObserve(m, fields) {
  const o = appendLog({ type: 'observation', source: m.name, subject: sensorSubject(m.name), detector: 'sensor', ...(m.kind ? { trust: sensorTrust(m).trust } : {}), ...fields }, 'supervisor');
  if (fields.source_key) sensorKeys().add(fields.source_key);
  setFP_OBS((null));
  return o;
}
// A day's rollup from its samples: uptime, latency, outages.
export function sensorRollup(m, day, st) {
  if (m.kind !== 'http') return probeRollup(m, day, st);
  const from = Date.parse(`${day}T00:00:00.000Z`);
  const xs = sensorSamples(m.name, from).filter((s) => s.t < from + 86400000 && s.metric == null);
  if (!xs.length) return null;
  const ok = xs.filter((s) => s.ok);
  const uptime = +((100 * ok.length) / xs.length).toFixed(3);
  const p50 = quantile(ok.map((s) => s.ms), 0.5), p95 = quantile(ok.map((s) => s.ms), 0.95);
  const downs = logObjects('observation').filter((o) => o.subject === sensorSubject(m.name) && o.kind === 'down' && dateOnly(o.created_at) === day).length;
  return sensorObserve(m, { kind: 'reading', detail: `${day} (UTC): up ${uptime}% of ${xs.length} checks, p50 ${fmtMs(p50)}, p95 ${fmtMs(p95)}${downs ? `, ${downs} outage${downs > 1 ? 's' : ''}` : ''}`, severity: 0, valence: 0, measure: { value: uptime, unit: '%' }, source_key: `sensor:${m.name}:rollup:${day}` });
}
// A probe's day: what it read, by level, with the warnings as templates and counts (so nothing is
// lost without a line each), and how the probe itself did: runs, failures, invalid lines, run time,
// and for a stream how much of the day it was listening (a quiet day is not a day nobody listened).
export function probeRollup(m, day, st) {
  const d = st.days?.[day] ?? (m.kind === 'stream' && st.started && st.started.slice(0, 10) < day ? newDay() : null);
  if (!d) return null;
  const lv = [...LEVELS].reverse().filter((l) => d.by_level[l]).map((l) => `${l} ${d.by_level[l]}`).join(', ');
  const warns = Object.entries(d.warnings ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, n]) => `${t.slice(0, 120)} ×${n}`).join('; ');
  const listened = m.kind === 'stream' ? `, listening ${Math.min(100, +((100 * d.listen_ms) / 86400000).toFixed(1))}% of the day` : '';
  return sensorObserve(m, { kind: 'reading', detail: `${day} (UTC): ${d.events} event(s)${lv ? ` (${lv})` : ''}, ${d.qualified} new for triage; ${d.runs} run(s), ${d.fails} failed, ${d.invalid} invalid line(s)${d.runs ? `, mean run ${fmtMs(d.ms_sum / d.runs)}` : ''}${listened}${warns ? `\n${untrusted('its warnings', warns)}` : ''}`, severity: 0, valence: 0, measure: { value: d.events, unit: 'events' }, source_key: `sensor:${m.name}:rollup:${day}` });
}
// Poll one sensor: check, record the sample, append observations on change. Returns alert lines
// (a new outage, a severity-4 event) for wait.
export async function pollSensor(m, opts = {}) {
  // one poll of a sensor at a time (wait's and a manual one): the other skips it this round
  fs.mkdirSync(sensorDir(m.name), { recursive: true });
  const lock = path.join(sensorDir(m.name), 'poll.lock');
  try { fs.writeFileSync(lock, `${process.pid}\n`, { flag: 'wx' }); } catch {
    let age = Infinity;
    try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch {}
    // a lock whose poll is gone (wait kills one at its budget) is stale at once; a live one after the whole poll's budget, at least 2 min: a URL check holds its lock until its poll's slowest check ends (kit-1655)
    let alive = false;
    try { const pid = Number(fs.readFileSync(lock, 'utf8')); alive = pid > 0 && (process.kill(pid, 0), true); } catch (e) { alive = e?.code === 'EPERM'; }
    if (alive && age < Math.max(120000, sensorPollBudgetMs([m, ...sensorList()]))) return { skipped: 'another poll of it is running' };
    fs.writeFileSync(lock, `${process.pid}\n`);
  }
  try { return await pollSensorLocked(m, opts); } finally { fs.rmSync(lock, { force: true }); }
}
// What the log says a sensor's state was: its latest down or up (a fresh host, or lost run/).
// A sensor's own line: written by the sensors (the supervisor's process) or an owner's ignore, never
// a worker's or planner's observe with --detector sensor.
export const fromSensor = (o) => o.detector === 'sensor' && ['supervisor', 'owner'].includes(writerClass(o.created_by));
export function sensorStateFromLog(name) {
  const last = logObjects('observation').filter((o) => fromSensor(o) && o.subject === sensorSubject(name) && ['down', 'up'].includes(o.kind)).sort(byTime).pop();
  return last?.kind === 'down' ? { state: 'down', since: last.created_at, down_id: last.id, fails: 0 } : { state: last ? 'up' : 'unknown', fails: 0 };
}
// The open episode of a sensor's watch rule as the log has it (episode@1, kit-1335): the kit's own lines
// (fromSensor, kind metric-anomaly) whose source_key starts watch:<sensor>:<rule>:. → { open (the open line
// of the latest episode with no close that no later one replaced), last (that episode's latest line), opened
// (how many episodes opened on day, a UTC yyyy-mm-dd, by episode.opened_at) }. An episode's lines are not
// told apart by their times: the log has a file a month, so after a clock ahead past a month's end its later
// lines can be dated before its open. A close ends it whatever its date, and its latest line is the one with
// the most days fired. So a poll killed between a line and its state's save, a lost state file or a new
// machine never opens an episode twice (finding F1-5).
// An episode with no close is replaced once another episode's open was written after it (kit-1805): the kit
// opens one only while the log holds none open, so the earlier one was left behind (two overlapping polls, a
// hand edit). It stays closed; otherwise it would come back once the later one closed, and the next incident
// would write no open and no alert. After is the order the lines were written, never their times: a line
// comes after those before it in its own log file (appendLog only appends), and every line of an episode
// after its open. So an open is after the episode when it is written later in a file that holds one of the
// episode's lines. Where nothing orders two episodes with no close, the later dated is taken, as before.
export function episodeOpenInLog(sensor, rule, day) {
  const pre = `watch:${sensor}:${rule}:`;
  const lines = logObjects('observation').filter((o) => fromSensor(o) && o.kind === 'metric-anomaly' && typeof o.source_key === 'string' && o.source_key.startsWith(pre) && isObj(o.episode)).sort(byTime);
  const ended = new Set(lines.filter((o) => o.episode.state === 'close').map((o) => o.source_key));
  // where each observation was written: its log file, and its line there
  const pos = memo('observation-pos', () => { const m = new Map(); for (const l of readLog().lines) if (l.type === 'observation' && !m.has(l.id)) m.set(l.id, l); return m; });
  const replaced = (key) => {
    // the first line of the episode in each file it was written to
    const first = new Map();
    for (const o of lines) { const p = pos.get(o.id); if (o.source_key === key && p && !(first.get(p.__file) <= p.__line)) first.set(p.__file, p.__line); }
    return lines.some((o) => { const p = pos.get(o.id); return o.source_key !== key && o.episode.state === 'open' && !!p && first.get(p.__file) < p.__line; });
  };
  const left = new Set([...new Set(lines.map((o) => o.source_key))].filter((k) => !ended.has(k) && replaced(k)));
  const key = lines.filter((o) => !ended.has(o.source_key) && !left.has(o.source_key)).at(-1)?.source_key;
  const live = lines.filter((o) => o.source_key === key);
  const open = live.find((o) => o.episode.state === 'open') ?? null;
  const last = live.reduce((a, o) => (a && a.episode.count > o.episode.count ? a : o), null);
  const opened = lines.filter((o) => o.episode.state === 'open' && String(o.episode.opened_at).slice(0, 10) === day).length;
  return { open, last: open ? last : null, opened };
}
// The detector pass (watch-rule@1, episode@1, kit-1335): after each poll of a probe or stream sensor, its
// watch rules judged over its samples, and each firing kept as an episode: metric-anomaly lines under one
// source_key (watch:<sensor>:<rule>:<opened-at>), concerning the series.
// - fire: an open line (the rule's severity, valence -1, count 1), unless the log holds the rule's episode
//   open (episodeOpenInLog: carried on, nothing written) or 3 opens of today (the cap). A severity-4 open is
//   an alert line for wait. Then at most one update a UTC day (refs the open; count: the UTC days it fired;
//   a clock moved back makes no new day).
// - clear for clear_hours since the first clear evaluation, and at least 2 of them: a close (valence 1,
//   severity 0). The day's third episode stays open until the next UTC day. A rule gone from settings,
//   or on another metric now, closes with reason "rule removed"; one insufficient or throwing for 7 days
//   with "no data". A clear or no-data time dated after now (the clock was put right, or moved back)
//   starts over, so it can't hold a close back.
// - a rule whose evaluation throws: one watch-error line (severity 1) a UTC day, and the rest still run; on
//   a revenue sensor it names the error's type, never its text.
// Every line passes the Revenue gate (seriesAllowed), asked only when a line is due and, once it refused,
// at most once an hour. A refused line is kept in the state, never written or alerted: an episode's in
// held, a rule's latest watch-error in held_errors, written once allowed, dropped with its rule. An
// episode whose open was refused (open_id null) writes nothing: it opens anew, then, once allowed, and is
// dropped when it ends. One whose open is in the log keeps its place until its update or close is written.
// The log wins over the state: each pass first takes every rule's open episode, its
// count and its last line's day from the log, so a poll killed before its save, or a state older than the
// log, repeats no line, adds none to a closed episode and leaves none open. A close is saved
// as the state's intent (closing) first.
// The state (run/sensors/<name>/state.json, a cache: with no episodes key they are taken from the log) holds
// episodes, held, held_errors, watch (each rule's state for sensor status), watch_left_over and metrics_seen ({ <metric>:
// <its latest sample's time> }, with or without rules). A revenue sensor's lines say domain business, which
// domainOf's table can't tell from the line; another sensor's say none (the table reads production).
// The evaluations share a 2 s budget per process (reads of the log and gh not counted); a sensor always
// judges one rule, and those the budget doesn't reach wait, first, for the next poll. Tests only
// (DEVTEAM_TEST): DEVTEAM_TEST_WATCH_NOW (ISO) is the pass's clock, DEVTEAM_TEST_WATCH_EVAL_MS what each
// evaluation costs (then the only cost counted), DEVTEAM_TEST_WATCH_THROW the rule whose evaluation throws,
// DEVTEAM_TEST_WATCH_KILL=close ends the process after a close line, its state unsaved. → the alert lines.
export function detectorPass(m, st) {
  const alerts = [];
  if (m.kind === 'http') return alerts;
  const test = process.env.DEVTEAM_TEST ? process.env : {};
  const testNow = Date.parse(test.DEVTEAM_TEST_WATCH_NOW ?? '');
  const now = Number.isFinite(testNow) ? testNow : Date.now();
  const at = new Date(now).toISOString(), today = at.slice(0, 10);
  // the test clock's lead on the machine's, taken once: none without one
  const shift = Number.isFinite(testNow) ? testNow - Date.now() : 0;
  const cap = 3, budget = 2000, cost = Number(test.DEVTEAM_TEST_WATCH_EVAL_MS) || 0;
  detectorPass.spent ??= 0;
  let judged = 0;
  const rules = isObj(m.watch) ? m.watch : {};
  const names = Object.keys(rules);
  const all = sensorSamples(m.name);
  const seen = {};
  for (const s of all) if (typeof s.metric === 'string' && Number.isFinite(s.t) && s.t <= now && !(seen[s.metric] >= s.t)) seen[s.metric] = s.t;
  st.metrics_seen = Object.fromEntries(Object.entries(seen).map(([k, t]) => [k, new Date(t).toISOString()]));
  // keyed by a rule's name, which may be one an object inherits (constructor)
  for (const k of ['episodes', 'held', 'held_errors', 'watch']) st[k] = Object.assign(Object.create(null), isObj(st[k]) ? st[k] : {});
  let gate = null;
  // whether a line of this episode may be written now: a gate that refused it is asked again after an hour
  const may = (ep) => {
    if (!gate && ep.gate_at && Math.abs(now - Date.parse(ep.gate_at)) < 3600000) return false;
    gate ??= seriesAllowed(m);
    ep.gate_at = gate.ok ? null : ep.gate_at && Math.abs(now - Date.parse(ep.gate_at)) < 3600000 ? ep.gate_at : at;
    return gate.ok;
  };
  const business = m.revenue === false ? {} : { domain: 'business' };
  const save = () => saveSensorState(m.name, st);
  const drop = (rn) => { delete st.episodes[rn]; delete st.held[rn]; save(); };
  // a line through the Revenue gate: written, or held in the state (null)
  const write = (rn, ep, fields) => {
    const line = { kind: 'metric-anomaly', source_key: ep.key, concerns: [`sensor:${m.name}/${ep.metric}`], ...fields, ...business };
    if (!may(ep)) { st.held[rn] = { ...line, at }; return null; }
    delete st.held[rn];
    return sensorObserve(m, line);
  };
  // the day of a log line, by the pass's clock
  const dayOf = (o) => new Date(Date.parse(o.created_at) + shift).toISOString().slice(0, 10);
  // the log wins over the state, for every rule either knows: an episode the log holds open is carried on
  // from its last line, one it has no open for is dropped, and one it tells more of takes its count and day,
  // and starts its clear and no-data times over: the rule fired since they began
  const inLog = Object.create(null);
  // a log read before another process's poll saved this state is older than it
  try { if (fs.statSync(path.join(sensorDir(m.name), 'state.json')).mtimeMs > performance.timeOrigin - 50) dropLogCache(); } catch {}
  const pre = `watch:${m.name}:`;
  const told = logObjects('observation').filter((o) => fromSensor(o) && o.kind === 'metric-anomaly' && String(o.source_key).startsWith(pre)).map((o) => o.source_key.slice(pre.length).split(':')[0]);
  for (const rn of new Set([...names, ...Object.keys(st.episodes), ...told])) {
    const found = inLog[rn] = episodeOpenInLog(m.name, rn, today);
    const { open, last } = found, ep = st.episodes[rn];
    if (open && ep?.open_id !== open.id) {
      delete st.held[rn];
      st.episodes[rn] = { key: open.source_key, open_id: open.id, opened_at: open.episode.opened_at, count: last.episode.count, firings: 0, nth: found.opened, day: dayOf(last), line_day: dayOf(last), last_id: last.id, metric: String(open.concerns?.[0] ?? '').replace(/^[^/]*\//, ''), title: rules[rn]?.title ?? `${m.name}/${rn}` };
    } else if (ep?.open_id && !open) drop(rn);
    else if (ep?.open_id && last.id !== ep.last_id) {
      delete st.held[rn];
      Object.assign(ep, { count: Math.max(ep.count, last.episode.count), day: ep.day > dayOf(last) ? ep.day : dayOf(last), line_day: dayOf(last), last_id: last.id, clear_since: null, clear_evals: 0, insufficient_since: null, closing: null });
    }
  }
  // the close an episode is due (ep.closing), written if it may be → whether it was
  const settle = (rn, ep) => {
    const line = write(rn, ep, ep.closing);
    if (line && test.DEVTEAM_TEST_WATCH_KILL === 'close') process.exit(9);
    if (line) drop(rn); else save();
    return !!line;
  };
  const close = (rn, ep, { reason = null, why = reason, measure = null }) => {
    if (!ep.open_id) return drop(rn);
    const hours = Math.max(0, Math.round(((now - Date.parse(ep.opened_at)) / 3600000) * 10) / 10);
    const detail = reason ? `${ep.title}: closed after ${hours} h, ${why}` : `${ep.title}: clear again after ${hours} h (${why})`;
    ep.closing = { detail: detail.slice(0, 600), severity: 0, valence: 1, refs: [ep.open_id], episode: { rule: `${m.name}/${rn}`, state: 'close', count: ep.count, opened_at: ep.opened_at, ...(reason ? { reason } : {}) }, ...(measure ? { measure } : {}) };
    save();
    settle(rn, ep);
  };
  // episodes whose rule left settings, or watches another metric now
  for (const [rn, ep] of Object.entries(st.episodes)) {
    const there = Object.hasOwn(rules, rn);
    if (there && rules[rn].metric === ep.metric) continue;
    if (ep.closing) settle(rn, ep); else close(rn, ep, { reason: 'rule removed', why: there ? 'its rule watches another metric now' : 'its rule was removed from settings' });
  }
  for (const rn of Object.keys(st.watch)) if (!Object.hasOwn(rules, rn)) delete st.watch[rn];
  for (const rn of Object.keys(st.held)) if (!Object.hasOwn(rules, rn) && !st.episodes[rn]) delete st.held[rn];
  // watch-errors the gate refused (a revenue sensor's, one a rule: the latest), written once it allows them;
  // a rule gone from settings takes its held error with it
  for (const [rn, h] of Object.entries(st.held_errors)) {
    if (!Object.hasOwn(rules, rn)) delete st.held_errors[rn];
    else if (may(h)) { sensorObserveOnce(m, h.line); delete st.held_errors[rn]; }
  }
  const before = Array.isArray(st.watch_left_over) ? st.watch_left_over.filter((n) => names.includes(n)) : [];
  const order = [...before, ...names.filter((n) => !before.includes(n))];
  const left = [];
  const cov = seriesCoverage(all, { every_minutes: m.every_minutes, now });
  const series = (metric) => seriesSamples(`sensor:${m.name}/${metric}`).filter((s) => s.t <= now);
  for (const rn of order) {
    if (judged > 0 && detectorPass.spent >= budget) { left.push(rn); continue; }
    judged++;
    const rule = rules[rn];
    const shape = WATCH_RULE_SHAPE.rules[rule.rule];
    const full = { ...Object.fromEntries(Object.entries({ ...WATCH_RULE_SHAPE.common, ...shape.fields }).filter(([, f]) => f.default !== undefined).map(([k, f]) => [k, f.default])), ...shape.defaults, ...rule };
    // a close not written yet goes first; while the gate refuses it, the rule opens nothing new
    let ep = st.episodes[rn] ?? null;
    if (ep?.closing && settle(rn, ep)) ep = null;
    // an open episode whose rule can't be judged: closed after 7 days of it
    const unjudged = (why) => {
      if (!ep || ep.closing) return;
      if (!(Date.parse(ep.insufficient_since) <= now)) ep.insufficient_since = at;
      if (now - Date.parse(ep.insufficient_since) >= 7 * 86400000) close(rn, ep, { reason: 'no data', why });
    };
    let res;
    const t0 = performance.now();
    try {
      if (test.DEVTEAM_TEST_WATCH_THROW === rn) throw new Error('a test rule that throws');
      const xs = series(rule.metric);
      res = watchEval(rule, rule.rate_metric ? { [rule.metric]: xs, [rule.rate_metric]: series(rule.rate_metric) } : xs, now, cov);
      res.unit = xs.at(-1)?.unit ?? null;
    } catch (e) {
      // through the gate like every other line: a revenue sensor's is held while it refuses
      const line = { kind: 'watch-error', detail: `${m.name}/${rn}: the watch rule could not be judged (${m.revenue === false ? String(e?.message ?? e).slice(0, 200) : e?.name ?? 'an error'}); the sensor's other rules still ran`, severity: 1, valence: -1, source_key: `watch-error:${m.name}:${rn}:${today}`, ...business };
      if (!sensorKeys().has(line.source_key)) {
        const h = st.held_errors[rn] ?? {};
        if (may(h)) { sensorObserveOnce(m, line); delete st.held_errors[rn]; } else st.held_errors[rn] = Object.assign(h, { line });
      }
      st.watch[rn] = { state: 'error', reason: `its evaluation failed: ${m.revenue === false ? String(e?.message ?? e).slice(0, 200) : e?.name ?? 'an error'}`, at };
      unjudged('its rule failed for 7 days');
      continue;
    } finally { detectorPass.spent += cost > 0 ? cost : performance.now() - t0; }
    const title = rule.title ?? `${m.name}/${rn}`;
    const measure = typeof res.value === 'number' && Number.isFinite(res.value) ? { value: res.value, ...(rule.rule === 'stale' ? { unit: 'h' } : res.unit ? { unit: res.unit } : {}) } : null;
    const figures = { ...(measure ? { measure } : {}), ...(res.expected ? { expected: res.expected } : {}), ...(res.window ? { window: res.window } : {}), ...(res.projection ? { projection: { ...res.projection, text: res.projection.text.slice(0, 200) } } : {}) };
    const detail = `${title}: ${res.reason}${res.projection?.text ? `; ${res.projection.text}` : ''}`.slice(0, 600);
    const held = { state: 'held', reason: 'held: its figures reach the log only on a private repo, or with the owner\'s Yes to its revenue door', at };
    if (res.state === 'insufficient') {
      // n of m: the hours heard of those the rule looks back over, or (a rule with no window) samples of the one it needs
      const days = full.window_days, from = now - days * 86400000;
      const heard = days ? cov.spans.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, now) - Math.max(a, from)), 0) / 3600000 : 0;
      st.watch[rn] = { state: 'waiting', reason: res.reason, at, history: days ? { n: Math.round(heard), m: days * 24, unit: 'h' } : { n: 0, m: 1, unit: 'samples' } };
      unjudged('no data to judge it for 7 days');
      continue;
    }
    if (ep) ep.insufficient_since = null;
    if (res.state === 'clear') {
      st.watch[rn] = { state: 'clear', reason: res.reason, at };
      if (!ep || ep.closing) continue;
      if (!(Date.parse(ep.clear_since) <= now)) Object.assign(ep, { clear_since: at, clear_evals: 0 });
      ep.clear_evals = (ep.clear_evals ?? 0) + 1;
      const capDay = ep.nth >= cap && ep.opened_at.slice(0, 10) === today;
      if (now - Date.parse(ep.clear_since) >= full.clear_hours * 3600000 && ep.clear_evals >= 2 && !capDay) close(rn, ep, { why: res.reason, measure });
      continue;
    }
    st.watch[rn] = { state: 'firing', reason: res.reason, at };
    if (ep?.closing) { st.watch[rn] = held; continue; }
    if (ep) Object.assign(ep, { firings: (ep.firings ?? 0) + 1, clear_since: null, clear_evals: 0 });
    if (!ep?.open_id) {
      // no open line of this rule's episode yet: the gate, then the cap, by the log's opens of today
      if (ep && !may(ep)) { st.watch[rn] = held; continue; }
      if (inLog[rn].opened >= cap) {
        drop(rn);
        st.watch[rn] = { state: 'firing', reason: `${res.reason} (${cap} episodes opened today, the most a rule opens a UTC day)`, at, capped: true };
        continue;
      }
      ep = st.episodes[rn] = { key: `watch:${m.name}:${rn}:${at}`, open_id: null, opened_at: at, count: 1, firings: 1, nth: inLog[rn].opened + 1, day: today, line_day: today, last_id: null, metric: rule.metric, title };
      const line = write(rn, ep, { detail, severity: full.severity, valence: -1, episode: { rule: `${m.name}/${rn}`, state: 'open', count: 1, opened_at: at }, ...figures });
      if (line) {
        ep.open_id = ep.last_id = line.id;
        if (full.severity >= 4) alerts.push(`${m.name}: ${title} (${line.id}; series show sensor:${m.name}/${rule.metric})`.slice(0, 300));
      } else st.watch[rn] = held;
      save();
      continue;
    }
    // forwards only: a clock moved back across midnight makes no new day
    if (today > ep.day) { ep.count += 1; ep.day = today; }
    if (today > ep.line_day) {
      const line = write(rn, ep, { detail, severity: full.severity, valence: -1, refs: [ep.open_id], episode: { rule: `${m.name}/${rn}`, state: 'update', count: ep.count, opened_at: ep.opened_at }, ...figures });
      if (line) Object.assign(ep, { line_day: today, last_id: line.id });
      else st.watch[rn] = held;
      save();
    }
  }
  st.watch_left_over = left;
  save();
  return alerts;
}
export async function pollSensorLocked(m, { rollupDay = null } = {}) {
  // seeded from the log only when there is no state (a fresh host, a lost run/): while a new
  // sensor is still unknown its failed checks keep counting toward down_after
  const fresh = !fs.existsSync(path.join(sensorDir(m.name), 'state.json'));
  let st = sensorState(m.name);
  if (m.kind === 'http' && fresh) st = { ...st, ...sensorStateFromLog(m.name) };
  const r = m.kind === 'http' ? await pollHttp(m, st) : await pollProbe(m, st);
  // a check that ran is an hour the sensor heard, events or not (a quiet hour counts toward a median)
  if (r.sample?.ok) markListened(m.name);
  // a rollup for each finished UTC day not rolled up yet (up to a week back), or the day asked for
  const yesterday = dateOnly(new Date(Date.now() - 86400000).toISOString());
  if (rollupDay || st.rollup_day !== yesterday) {
    // a rollup_day after yesterday was saved by a clock that ran ahead and was put right (kit-1928): it is
    // none, and the days from today on it rolled up, not over yet, are kept in rollup_again, each to be
    // rolled up once more when it is over (the log keeps both lines; the later one has the whole day)
    const key = `sensor:${m.name}:rollup:`;
    const ahead = st.rollup_day > yesterday;
    if (ahead) st.rollup_again = [...new Set([...(st.rollup_again ?? []), ...[...sensorKeys()].filter((k) => k.startsWith(key)).map((k) => k.slice(key.length)).filter((d) => d > yesterday)])];
    const again = (d) => d <= yesterday && !!st.rollup_again?.includes(d);
    const days = rollupDay ? [rollupDay] : [6, 5, 4, 3, 2, 1].map((n) => dateOnly(new Date(Date.now() - n * 86400000).toISOString())).filter((d) => ahead || !st.rollup_day || d > st.rollup_day);
    for (const day of days) {
      if (sensorKeys().has(`${key}${day}`) && !again(day)) continue;
      sensorRollup(m, day, st);
      if (again(day)) st.rollup_again = st.rollup_again.filter((d) => d !== day);
    }
    if (!rollupDay) st.rollup_day = yesterday;
  }
  // once a day: samples past sample_days (written aside, then renamed over), cached events past
  // cache_days, hourly counts past 14 days, a probe's days past a week
  if (st.pruned !== dateOnly(nowIso())) {
    const keep = sensorSamples(m.name, Date.now() - m.sample_days * 86400000).map(({ t: _, ...s }) => `${JSON.stringify(s)}\n`).join('');
    const file = path.join(sensorDir(m.name), 'samples.jsonl');
    fs.writeFileSync(`${file}.tmp`, keep);
    fs.renameSync(`${file}.tmp`, file);
    SAMPLES.delete(m.name);
    const evDir = path.join(sensorDir(m.name), 'events');
    for (const f of fs.existsSync(evDir) ? fs.readdirSync(evDir) : []) { try { if (Date.now() - fs.statSync(path.join(evDir, f)).mtimeMs > m.cache_days * 86400000) fs.rmSync(path.join(evDir, f)); } catch {} }
    // fingerprints not seen for cache_days, and past 20,000 the oldest
    const fpsPath = path.join(sensorDir(m.name), 'fingerprints.json');
    const fps = jsonOr(fpsPath, null);
    if (fps) {
      const seen = (f) => Date.parse(f.ingested_at ?? f.last_seen) || 0;
      const live = Object.entries(fps).filter(([, f]) => Date.now() - seen(f) <= m.cache_days * 86400000).sort((a, b) => seen(b[1]) - seen(a[1])).slice(0, 20000);
      if (live.length !== Object.keys(fps).length) writeJsonAtomic(fpsPath, Object.fromEntries(live));
    }
    const counts = jsonOr(path.join(sensorDir(m.name), 'counts.json'), null);
    const cut = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 13);
    if (counts) {
      for (const fp of Object.keys(counts)) { for (const h of Object.keys(counts[fp])) if (h < cut) delete counts[fp][h]; if (!Object.keys(counts[fp]).length) delete counts[fp]; }
      writeJsonAtomic(path.join(sensorDir(m.name), 'counts.json'), counts);
    }
    // the hours it heard, with the counts they are a median of
    const heard = jsonOr(listenedFile(m.name), null);
    if (heard) writeJsonAtomic(listenedFile(m.name), Object.fromEntries(Object.entries(heard).filter(([h]) => h >= cut)));
    if (st.days) for (const d of Object.keys(st.days)) if (d < dateOnly(new Date(Date.now() - 8 * 86400000).toISOString())) delete st.days[d];
    st.pruned = dateOnly(nowIso());
  }
  // the watch rules, once the samples are written (kit-1335); a severity-4 open is an alert for wait
  // (one that throws, on a state it can't read say, is warned: the poll's own state is still saved)
  if (m.kind !== 'http') { try { r.alerts = [...(r.alerts ?? []), ...detectorPass(m, st)]; } catch (e) { warn(`sensor ${m.name}: its watch rules stopped: ${e?.name ?? 'an error'}`); } }
  saveSensorState(m.name, st);
  r.done?.();
  delete r.done;
  return r;
}
// A round is degraded when the prober's own timer ran later than salience.degraded_lag_ms and the check
// timed out, or answered slower than the sensor's p95 target: a starved prober, not a slow site. It is
// neutral: it neither counts toward down_after nor resets the count, writes no line, and leaves the slow
// streak be. An error answer (5xx, refused, DNS, TLS) counts on every round and confirms itself, but
// through a proxy a 502, 503, 504, refused, DNS or TLS failure doesn't; a hang or a wrong page is
// confirmed only when a marked corroborator (the mark's confirm_with, each itself marked and not stale)
// has a failure that confirms itself in the same window: a confirmed down, such a failed sample, a
// confirmed down line or a probe's severity-3 line (ruling d-20261212-154925281).
export async function pollHttp(m, st) {
  // the check starts a turn later: every sensor of the poll has run its synchronous start by then (a
  // stream's drain and ingest, a probe's spawn), so none of it lands inside an open check
  await new Promise((go) => setImmediate(go));
  const sample = { at: nowIso(), ...(await httpCheck(m)) };
  const bar = salienceSettings().degraded_lag_ms;
  const timedOut = sample.fail_kind === 'timeout';
  const degraded = sample.lag_ms > bar && (timedOut || (sample.ok && m.slo?.p95_ms > 0 && sample.ms > m.slo.p95_ms));
  if (degraded) Object.assign(sample, { degraded: true, fail_kind: 'degraded' });
  fs.appendFileSync(path.join(sensorDir(m.name), 'samples.jsonl'), `${JSON.stringify(sample)}\n`);
  SAMPLES.delete(m.name);
  const alerts = [];
  const prevAt = st.last_at;
  st.last = sample;
  st.last_at = sample.at;
  st.degraded = degraded;
  // judged once every check of this poll is done: the work below (the streak's gap reads the sensor list,
  // which may parse the whole log) never stalls another sensor's check, and a corroborator's failure in
  // this same poll is on disk by then
  await httpChecksDone();
  // a stopgap bound (ruling d-20261212-131755195): degraded rounds that have gone on 30 minutes, with
  // no round between them that wasn't degraded, stop swallowing a hang. A timeout counts again, and its down is unconfirmed,
  // since a prober whose own timer runs late can't confirm its own timeout
  // a gap in polling over three intervals (wait stopped, the box asleep) starts the streak again: it
  // counts rounds that ran (final-2 F2, ruling d-20261212-154925281). A poll waits for every check in it,
  // so on a starved box rounds come the slowest sensor's worst case apart on top of the interval: a poll's
  // budget (sensorPollBudgetMs, over every sensor, as wait gives it) is allowed too (final-3 M1, ruling
  // d-20261212-195144739; task-9 F1). Once that reaches 30 minutes, no shorter stop restarts the streak.
  const gapMs = () => {
    // tests only: the sensor list read slowly (it may parse the whole log again), its thread held
    const stall = process.env.DEVTEAM_TEST ? Number(process.env.DEVTEAM_TEST_SENSOR_LIST_STALL_MS) || 0 : 0;
    if (stall > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, stall);
    return 3 * m.every_minutes * 60000 + sensorPollBudgetMs([m, ...sensorList()]);
  };
  const gap = prevAt && Date.parse(sample.at) - Date.parse(prevAt) > gapMs();
  if (degraded) st.degraded_since = gap || !st.degraded_since ? sample.at : st.degraded_since;
  else st.degraded_since = null;
  const starved = degraded && timedOut && Date.parse(sample.at) - Date.parse(st.degraded_since) >= 30 * 60000;
  const trust = sensorTrust(m);
  // a failure confirms itself when it is an error answer (5xx, refused, DNS, TLS) the target gave: through
  // a proxy a 502, 503 or 504, a refused connection, a DNS or a TLS failure may be the proxy's own
  // (rulings d-20261212-094505376, d-20261212-131755195, d-20261212-154925281)
  const proxyOwn = (x) => x.proxied && (['refused', 'dns', 'tls'].includes(x.fail_kind) || [502, 503, 504].includes(x.status));
  const selfConfirms = (x) => ['http-5xx', 'refused', 'dns', 'tls'].includes(x.fail_kind) && !proxyOwn(x);
  // a corroborator agrees from `fromMs` on only through a failure that confirms itself: a confirmed down,
  // a failed sample of such a kind, or a confirmed down line. An unconfirmed down, a timeout, a mismatch,
  // a failure with no kind or a proxied one never agrees, so two sensors failing for one box-side cause
  // (a resolver, a proxy, a starved timer) never confirm each other (final-2b F1, ruling d-20261212-154925281)
  const corroborated = (fromMs) => {
    const s = loadSettings();
    const names = Array.isArray(trust.mark?.confirm_with) ? trust.mark.confirm_with : [];
    return names.some((c) => {
      const cm = sensorList().find((x) => x.name === c);
      if (!cm || c === m.name || sensorTrust(cm, s).trust !== 'production') return false;
      const from = fromMs - cm.every_minutes * 60000 - 60000;
      const cs = sensorState(c);
      if (cs.state === 'down' && cs.confirmed === true) return true;
      SAMPLES.delete(c);
      if (sensorSamples(c, from).some((x) => x.ok === false && !x.degraded && selfConfirms(x))) return true;
      return logObjects('observation').some((o) => fromSensor(o) && o.subject === sensorSubject(c) && (o.kind === 'down' ? o.confirmed === true : o.severity >= 3) && Date.parse(o.created_at) >= from);
    });
  };
  if (degraded && !starved) {
    // neutral: nothing counted, nothing reset, nothing written
  } else if (!sample.ok) {
    st.fails = (st.fails ?? 0) + 1;
    st.failing_since ??= sample.at;
    if (st.fails >= m.down_after && st.state !== 'down') {
      // a down the degraded-streak bound wrote is unconfirmed: a prober whose timer runs late can't confirm its own timeout
      const confirmed = !starved && (selfConfirms(sample) || corroborated(Date.parse(st.failing_since)));
      const o = sensorObserve(m, { kind: 'down', detail: `${m.name} is down: ${sample.error} (${st.fails} failed check${st.fails === 1 ? '' : 's'} in a row)`, severity: 4, valence: -2, measure: { value: st.fails, unit: 'checks' }, source_key: `sensor:${m.name}:down:${st.failing_since}`, confirmed, ...(sample.fail_kind ? { fail_kind: sample.fail_kind } : {}), lag_ms: sample.lag_ms });
      Object.assign(st, { state: 'down', since: st.failing_since, down_id: o.id, confirmed });
      alerts.push(`${m.name} is down: ${sample.error} (${sensorShown(m.url)}; ${o.id})`);
    }
  } else {
    if (st.state === 'down') {
      const mins = Math.max(1, Math.round((Date.parse(sample.at) - Date.parse(st.since)) / 60000));
      sensorObserve(m, { kind: 'up', detail: `${m.name} is up again after ${mins} min down`, severity: 0, valence: 1, measure: { value: mins, unit: 'min' }, refs: st.down_id ? [st.down_id] : [], source_key: `sensor:${m.name}:up:${st.since}` });
    }
    if (st.state !== 'up') st.since = sample.at;
    Object.assign(st, { state: 'up', fails: 0, failing_since: null, down_id: null, confirmed: null });
    // slow: the p95 of the last hour's good checks (at least 20 of them, degraded ones left out) over
    // the target for slow_after checks in a row, once per breach; one slow answer among fast ones is not slow
    // (a check dated more than a minute after now, by a clock put right since, is not the last hour's: kit-1928)
    if (m.slo?.p95_ms) {
      const recent = sensorSamples(m.name, Date.now() - 3600000).filter((s) => s.ok && !s.degraded && s.t <= Date.now() + 60000).map((s) => s.ms);
      const p95 = recent.length >= 20 ? quantile(recent, 0.95) : null;
      st.slow_streak = p95 != null && p95 > m.slo.p95_ms ? (st.slow_streak ?? 0) + 1 : 0;
      if (st.slow_streak >= m.slow_after && !st.slow) {
        const confirmed = corroborated(Date.now() - st.slow_streak * m.every_minutes * 60000);
        sensorObserve(m, { kind: 'slow', detail: `${m.name} is slow: p95 ${fmtMs(p95)} over the ${fmtMs(m.slo.p95_ms)} target for ${st.slow_streak} checks`, severity: 2, valence: -1, measure: { value: p95, unit: 'ms' }, source_key: `sensor:${m.name}:slow:${sample.at}`, confirmed, lag_ms: sample.lag_ms });
        st.slow = true;
      } else if (!st.slow_streak) st.slow = false;
    }
  }
  // TLS, hourly, and when the last check is dated more than a minute after now or can't be read, as
  // sensorDue takes last_at (kit-1928)
  const tlsAge = Date.now() - Date.parse(st.tls_at ?? '');
  if (/^https:/i.test(m.url) && !(tlsAge >= -60000 && tlsAge <= 3600000)) { st.tls_days = await tlsDaysLeft(m.url); st.tls_at = nowIso(); }
  return { sample, alerts };
}
// A probe run (or a stream's spool drained): its events become counts and observations; a failure
// backs the probe off, doubling up to an hour, and three in a row is the sensor-failing finding.
export async function pollProbe(m, st) {
  const at = nowIso();
  st.started ??= at;
  const day = dayStats(st, at.slice(0, 10));
  let res;
  if (m.kind === 'stream') {
    // the drain reads its spool at once: never inside an open URL check
    await httpChecksDone();
    res = drainStream(m);
    // listening time since the last poll, from its start to this one's (capped, so a long gap between
    // polls isn't counted): the wait for the checks above is in the next interval, not counted twice
    // (never below 0: a last poll dated ahead, by a clock put right since, counts none: kit-1801)
    if (res.listening && st.last_at) day.listen_ms += Math.max(0, Math.min(Date.parse(at) - Date.parse(st.last_at), 10 * 60000)) || 0;
  } else {
    // a cursor dated more than a minute after now (an ISO time saved while the clock ran ahead, the kit's
    // own or the probe's) would skip every event until the clock reaches it: the window a sensor with no
    // cursor reads instead. Any other cursor (an id, a page token) has no time to read, and goes back as
    // the probe printed it (kit-1801)
    const ahead = typeof st.cursor === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(st.cursor) && Date.parse(st.cursor) > Date.now() + 60000;
    const since = (ahead ? null : st.cursor) ?? new Date(Date.now() - m.every_minutes * 60000).toISOString();
    res = await runSensorProbe(m, { since });
    // the run itself goes on beside the URL checks; its ingest (log writes) waits for them
    await httpChecksDone();
  }
  // tests only: an ingest that holds the thread, as a large one does
  const stall = process.env.DEVTEAM_TEST ? Number(process.env.DEVTEAM_TEST_SENSOR_INGEST_STALL_MS ?? 0) : 0;
  if (stall > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, stall);
  day.runs++;
  day.ms_sum += res.ms ?? 0;
  st.last_at = at;
  st.last = { ok: res.ok, error: res.error ?? null, ms: res.ms ?? null, events: res.events.length, invalid: res.invalid.length };
  st.last_tail = res.tail ?? null;
  if (res.costly) st.costly = { at, why: res.costly };
  try { st.probe_sha = crypto.createHash('sha1').update(probeSource(m).text).digest('hex').slice(0, 12); } catch {}
  // a stream's spooled events are real whatever the collector is doing now
  const alerts = res.ok || m.kind === 'stream' ? ingestEvents(m, res.events, st, at) : [];
  day.invalid += res.invalid.length;
  if (!res.ok) {
    day.fails++;
    st.fails = (st.fails ?? 0) + 1;
    st.last_error = res.error;
    if (m.kind !== 'stream') {
      st.backoff_minutes = Math.min(60, m.every_minutes * 2 ** st.fails);
      st.next_at = new Date(Date.now() + st.backoff_minutes * 60000).toISOString();
    }
    if (st.fails >= 3) st.state = 'failing';
    return { sample: { ok: false, error: res.error, ms: res.ms, events: res.events.length }, alerts, done: res.done };
  }
  Object.assign(st, { state: 'ok', fails: 0, next_at: null, backoff_minutes: null, last_error: null });
  if (m.kind !== 'stream') st.cursor = res.cursor ?? at;
  // drift: a probe that ran clean before and now prints lines that don't validate
  if (res.invalid.length) st.invalid = { at, lines: res.invalid.slice(0, 3), clean_before: !!st.clean_at };
  else if (res.events.length || res.cursor != null) { st.clean_at = at; st.invalid = null; }
  return { sample: { ok: true, ms: res.ms, events: res.events.length, invalid: res.invalid.length }, alerts, done: res.done };
}
// Due when never polled, when its last poll is dated more than a minute after now or can't be read (a
// clock that ran ahead and was put right: kit-1801), or when its wait is over: a failing source's retry
// wait (next_at, set by that same poll, so a right clock's), else its interval. A minute's slack keeps a
// retry wait through an NTP step back of a few seconds.
export const sensorDue = (m, st) => {
  const now = Date.now(), last = Date.parse(st.last_at ?? '');
  if (!(last <= now + 60000)) return true;
  const next = Date.parse(st.next_at ?? '');
  return now >= (Number.isFinite(next) ? next : last + m.every_minutes * 60000 - 5000);
};
// Evidence that a sensor watches production (salience-settings@1), for the supervisor to mark it from
// (production_sensors): deterministic, read-only, and never trust by itself. 'public link <id>' when an
// http sensor's url host is a url link's host, or this project's own name on the box's gateway
// (<project>.<box>, id gateway:<project>, only a name the gateway binds: one host label, not reserved);
// 'saw release <act id>' for each release act of the last 30 days and not dated after now (release-production;
// only the supervisor and the owner write acts), oldest first, that this sensor wrote a deploy line within 2
// hours after (the line's own time, never the time the probe's output gives): the newest 20, after
// 'saw release (<n> older not listed: cap 20)' when there are more. [] when none. The release acts and
// each sensor's deploy times are sorted once per fold (kit-1669), so a status call walks the log once,
// not once per sensor, and each call reads only the window's part of them.
export function productionEvidence(m, s = loadSettings()) {
  const ev = [];
  const hostOf = (u) => { try { return new URL(u).host.toLowerCase(); } catch { return null; } };
  const host = m.kind === 'http' && typeof m.url === 'string' ? hostOf(m.url) : null;
  if (host) {
    for (const [id, l] of Object.entries(isObj(s.links) ? s.links : {})) if (isObj(l) && l.kind === 'url' && typeof l.url === 'string' && hostOf(l.url) === host) ev.push(`public link ${id}`);
    const box = previewBox();
    // the gateway binds a project's name only as one host label, not reserved (cloud/gateway.mjs HOST_LABEL, RESERVED_LABELS)
    const bound = typeof s.project === 'string' && /^(?!\d+$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s.project) && !['term', 'public', 'www'].includes(s.project);
    if (box && bound && `${s.project}.${box.host}`.toLowerCase() === host) ev.push(`public link gateway:${s.project}`);
  }
  // the fold's release acts (time order, a time that doesn't parse left out) and each sensor's deploy
  // times, sorted, kept with the fold it came from (a write drops the fold, and with it these)
  const fold = readLog();
  const memo = (productionEvidence.byFold ??= new WeakMap());
  let ix = memo.get(fold);
  if (!ix) {
    const releases = logObjects('act').filter((a) => a.class === 'release-production').map((a) => ({ at: Date.parse(a.created_at), id: a.id })).filter((r) => !Number.isNaN(r.at)).sort((a, b) => a.at - b.at);
    const deploys = new Map();
    for (const o of fold.byType.get('observation') ?? []) {
      if (o.kind !== 'deploy' || typeof o.source !== 'string' || o.subject !== sensorSubject(o.source) || !fromSensor(o)) continue;
      const t = Date.parse(o.created_at);
      if (Number.isNaN(t)) continue;
      if (!deploys.has(o.source)) deploys.set(o.source, []);
      deploys.get(o.source).push(t);
    }
    for (const ts of deploys.values()) ts.sort((a, b) => a - b);
    memo.set(fold, (ix = { releases, deploys }));
  }
  // where t would go in xs, sorted by key: the first at or after it
  const first = (xs, t, key = (x) => x) => { let lo = 0, hi = xs.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (key(xs[mid]) < t) lo = mid + 1; else hi = mid; } return lo; };
  const now = Date.now(), since = now - 30 * 86400000;
  // the window's releases only (none older than 30 days, none dated after now: a clock ahead, a hand-written act) and the deploys from its start
  const releases = ix.releases.slice(first(ix.releases, since, (r) => r.at)).filter((r) => r.at <= now);
  const all = ix.deploys.get(m.name) ?? [];
  const deploys = all.slice(first(all, since));
  const saw = [];
  for (const { at, id } of releases) { const i = first(deploys, at); if (i < deploys.length && deploys[i] <= at + 2 * 3600000) saw.push(id); }
  const CAP = 20;
  if (saw.length > CAP) ev.push(`saw release (${saw.length - CAP} older not listed: cap ${CAP})`);
  for (const id of saw.slice(-CAP)) ev.push(`saw release ${id}`);
  return ev;
}
// What the dashboard and `sensor status` show: state, last check, uptime and latency over 24h and 7d.
export let STATUS_MEMO = null;
export function setSTATUS_MEMO(v) { return (STATUS_MEMO = v); }
export function sensorStatus() {
  if (STATUS_MEMO) return STATUS_MEMO;
  return (STATUS_MEMO = sensorList().map((m) => {
    const st = sensorState(m.name);
    // whether it is trusted (and the hash a mark pins), a down's confirmation, a starved last round
    const { trust, check } = sensorTrust(m);
    const signal = { trust, check, evidence: productionEvidence(m), confirmed: st.state === 'down' && typeof st.confirmed === 'boolean' ? st.confirmed : null, degraded: !!st.degraded };
    if (m.kind !== 'http') {
      const today = st.days?.[dateOnly(nowIso())] ?? newDay();
      const metrics = {};
      for (const s of sensorSamples(m.name, Date.now() - 86400000)) if (s.metric != null) metrics[s.metric] = { value: s.value, unit: s.unit, at: s.at };
      const fps = jsonOr(path.join(sensorDir(m.name), 'fingerprints.json'), {});
      return {
        name: m.name, kind: m.kind, probe: m.probe ?? null, uses: m.uses ?? [], credentials: Object.keys(m.credentials ?? {}), params: m.params ?? {}, every_minutes: m.every_minutes, triage: m.triage ?? null, spike: m.spike ?? null, component: m.component ?? null, url: null,
        state: st.state ?? 'unknown', last_at: st.last_at ?? null, last: st.last ?? null, fails: st.fails ?? 0, last_error: st.last_error ?? null, last_tail: st.last_tail ?? null, backoff_minutes: st.backoff_minutes ?? null, next_at: st.next_at ?? null, cursor: st.cursor ?? null,
        listening: m.kind === 'stream' ? collectorAlive(m.name) : null,
        invalid: st.invalid ?? null, costly: st.costly ?? null, clean_at: st.clean_at ?? null,
        today: { events: today.events, qualified: today.qualified, runs: today.runs, fails: today.fails, invalid: today.invalid, mean_ms: today.runs ? Math.round(today.ms_sum / today.runs) : null, by_level: today.by_level },
        fingerprints: Object.keys(fps).length, metrics, ...signal,
        // the watch rules as the last detector pass left them (kit-1335): firing, clear, waiting (its history,
        // n of the m hours it looks back over heard), held or error; waiting with no history, not judged yet, before its first pass
        watch: Object.entries(isObj(m.watch) ? m.watch : {}).map(([rule, w]) => ({ rule, metric: w.metric, kind: w.rule, ...(isObj(st.watch?.[rule]) ? st.watch[rule] : { state: 'waiting', reason: 'not judged yet' }), episode: isObj(st.episodes?.[rule]) ? { key: st.episodes[rule].key, opened_at: st.episodes[rule].opened_at, count: st.episodes[rule].count, held: !st.episodes[rule].open_id } : null })),
        watch_left_over: Array.isArray(st.watch_left_over) ? st.watch_left_over.length : 0,
        metrics_seen: isObj(st.metrics_seen) ? st.metrics_seen : {},
      };
    }
    const week = sensorSamples(m.name, Date.now() - 7 * 86400000).filter((s) => s.metric == null);
    const day = week.filter((s) => s.t >= Date.now() - 86400000);
    const up = (xs) => (xs.length ? +((100 * xs.filter((s) => s.ok).length) / xs.length).toFixed(2) : null);
    const lat = (xs, q) => quantile(xs.filter((s) => s.ok).map((s) => s.ms), q);
    return {
      name: m.name, kind: m.kind, url: m.shown_url, every_minutes: m.every_minutes, slo: m.slo ?? null, expect: m.expect ?? null, down_after: m.down_after, component: m.component ?? null,
      state: st.state ?? 'unknown', since: st.since ?? null, last_at: st.last_at ?? null, last: st.last ?? null, fails: st.fails ?? 0, slow: !!st.slow, tls_days: st.tls_days ?? null, tls_warn_days: m.tls_warn_days,
      uptime_24h: up(day), uptime_7d: up(week), p50_24h: lat(day, 0.5), p95_24h: lat(day, 0.95), p95_7d: lat(week, 0.95), checks_24h: day.length, ...signal,
    };
  }));
}
// A sensor's latency and uptime in buckets, for a chart: 24h in 5-minute buckets, 7d in hours.
export function sensorSeries(name, range) {
  sensorOf(name);
  const span = range === '7d' ? 7 * 86400000 : 86400000;
  const step = range === '7d' ? 3600000 : 300000;
  const from = Date.now() - span;
  const buckets = new Map();
  for (const s of sensorSamples(name, from).filter((x) => x.metric == null)) {
    const b = Math.floor(s.t / step) * step;
    (buckets.get(b) ?? buckets.set(b, []).get(b)).push(s);
  }
  return { name, range: range === '7d' ? '7d' : '24h', step_ms: step, buckets: [...buckets].sort((a, b) => a[0] - b[0]).map(([t, xs]) => ({ t, n: xs.length, ok: xs.filter((s) => s.ok).length, p50: quantile(xs.filter((s) => s.ok).map((s) => s.ms), 0.5), p95: quantile(xs.filter((s) => s.ok).map((s) => s.ms), 0.95) })) };
}
