// kit-1335's detector tests' shared fixture: probe sensors on a fleet fixture, the pass's clock and its
// log lines (test/detector-episodes.test.mjs, test/detector-episodes.d10.test.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, testDir } from '../../lib/kit.mjs';
import { cliRead } from '../../lib/cli-source.mjs';

export const SUP = { DEVTEAM_ROLE: 'supervisor', DEVTEAM_TEST: '1' };
export const H = 3600000, DAY = 86400000;
export const iso = (ms) => new Date(ms).toISOString();
// the UTC midnight n days before today
export const midnight = (n) => Math.floor(Date.now() / DAY) * DAY - n * DAY;
export const STALE = { metric: 'orders', rule: 'stale', counting: 'delta', window_days: 7 };
export const HIGH = { metric: 'queue', rule: 'threshold', above: 10 };

// Probe sensors on main: each prints what its mode file holds (test/fixtures/detector/probe.mjs), every 60
// minutes. entries: { <name>: { revenue?, watch? } }.
export function detectorFixture(F, entries) {
  const sensors = path.join(F.old, 'docs/devteam/project/sensors');
  fs.mkdirSync(sensors, { recursive: true });
  fs.copyFileSync(path.join(testDir, 'fixtures', 'detector', 'probe.mjs'), path.join(sensors, 'detector-probe.mjs'));
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const base = cliRead(fs.readFileSync, fs, sf, 'utf8');
  const settings = (es) => {
    // ghSays points origin at a GitHub address: a push then would leave the box
    if (fs.existsSync(path.join(F.base, 'bin'))) throw new Error('settings() after ghSays would push to the GitHub origin it set: write the settings file instead');
    const all = Object.fromEntries(Object.entries(es).map(([name, e]) => [name, { kind: 'probe', probe: 'project/sensors/detector-probe.mjs', every_minutes: 60, params: { mode: path.join(F.base, `${name}-mode`) }, ...e }]));
    fs.writeFileSync(sf, base.replace('"gates": {}', `"sensors": ${JSON.stringify(all)}, "gates": {}`));
    F.g(['add', '-A'], F.old);
    F.g(['commit', '-qm', 'sensors'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
  };
  settings(entries);
  const dir = (name) => path.join(F.old, 'docs/devteam/run/sensors', name);
  const state = (name) => json(cliRead(fs.readFileSync, fs, path.join(dir(name), 'state.json'), 'utf8'));
  // samples of metric, one an hour from `from` to before `to`, appended as a poll's ingest writes them
  const hourly = (name, metric, from, to, value) => {
    fs.mkdirSync(dir(name), { recursive: true });
    const rows = [];
    for (let t = from; t < to; t += H) rows.push(`${JSON.stringify({ at: iso(t), metric, value: value(t), unit: metric })}\n`);
    fs.appendFileSync(path.join(dir(name), 'samples.jsonl'), rows.join(''));
  };
  // one poll at `now` (the pass's clock), the probe printing these metric values at that time
  const poll = (name, now, values = {}, { args = ['--name', name], env = {} } = {}) => {
    fs.writeFileSync(path.join(F.base, `${name}-mode`), Object.entries(values).map(([metric, value]) => JSON.stringify({ kind: 'metric', name: metric, value, unit: metric, at: iso(now) })).join('\n'));
    return json(F.ok(F.old, ['sensor', 'poll', ...args, '--json'], { ...SUP, DEVTEAM_TEST_WATCH_NOW: iso(now), ...env }));
  };
  // the log's observation lines as written, in file order
  const logDir = path.join(F.old, 'docs/devteam/run/log');
  const observations = () => (fs.existsSync(logDir) ? fs.readdirSync(logDir) : []).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((o) => o.type === 'observation');
  // a rule's episode lines, oldest first
  const lines = (name, rule) => observations().filter((o) => o.kind === 'metric-anomaly' && String(o.source_key).startsWith(`watch:${name}:${rule}:`)).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  // every observation line written this long ago, as the days of a real log would have it
  const age = (ms) => {
    for (const f of fs.readdirSync(logDir).filter((n) => n.endsWith('.jsonl'))) {
      const file = path.join(logDir, f);
      fs.writeFileSync(file, cliRead(fs.readFileSync, fs, file, 'utf8').split('\n').map((l) => { if (!l) return l; const o = JSON.parse(l); return o.type === 'observation' ? JSON.stringify({ ...o, at: iso(Date.parse(o.at) - ms) }) : l; }).join('\n'));
    }
  };
  const states = (name, rule) => lines(name, rule).map((o) => o.episode.state);
  // everything in the log that a rule's firing could have put there
  const told = (name) => observations().filter((o) => (o.kind === 'metric-anomaly' || o.concerns || String(o.source_key).startsWith('watch:')) && o.source === name);
  // origin a GitHub repo, and a gh that says this word of its visibility (null: it fails); asked() counts its calls
  const ghSays = (() => {
    const bin = path.join(F.base, 'bin'), says = path.join(F.base, 'gh-says'), calls = path.join(F.base, 'gh-calls');
    const say = (word) => {
      if (!fs.existsSync(bin)) {
        fs.mkdirSync(bin);
        fs.writeFileSync(calls, '');
        fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\necho x >> '${calls}'\ncat '${says}'\n`, { mode: 0o755 });
        F.g(['remote', 'set-url', 'origin', 'https://github.com/acme/shop.git'], F.old);
      }
      if (word === null) fs.rmSync(says, { force: true }); else fs.writeFileSync(says, `${word}\n`);
      return { env: { PATH: `${bin}${path.delimiter}${process.env.PATH}` } };
    };
    say.asked = () => cliRead(fs.readFileSync, fs, calls, 'utf8').split('\n').filter(Boolean).length;
    return say;
  })();
  const status = (name) => json(F.ok(F.old, ['sensor', 'status', '--json'], SUP)).find((r) => r.name === name);
  const rule = (name, r) => status(name).watch?.find((w) => w.rule === r);
  return { dir, state, settings, hourly, poll, observations, lines, states, told, ghSays, age, status, rule, statePath: (name) => path.join(dir(name), 'state.json') };
}
// four days of hourly orders, two an hour for the first six hours and none since, up to t0: a stale rule
// over 7 days fires at t0 (no orders for over three days, against about two a day)
export const quietOrders = (s, name, t0) => s.hourly(name, 'orders', t0 - 4 * DAY, t0, (t) => (t < t0 - 4 * DAY + 6 * H ? 2 : 0));
export { fleetFixture, json };
