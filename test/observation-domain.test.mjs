// Observations get a domain (kit-1307, observation-signal@1 and salience-settings@1): the kit's table
// (DOMAIN_OF_KIND) classes a line written without one when it is read (domainOf, isTelemetry), so no
// writer changes and history is never rewritten; observe takes --domain, --clarity, --stake and
// --urgency; and telemetry_kinds, the supervisor's demotions, can't name a kind the kit writes.
// Each test is named by its check in the spec; no tmux, no Chrome, no dashboard.
// Run: env -u TMUX node --test --test-concurrency=2 test/observation-domain.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { kit, fleetFixture, testDir } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
const SCHEMA = JSON.parse(cliRead(fs.readFileSync, fs, path.join(kit, 'schema', 'log.schema.json'), 'utf8'));
const DOMAINS = SCHEMA.$defs.types.observation.properties.domain.enum;
const SUP = { DEVTEAM_ROLE: 'supervisor' };

// DOMAIN_OF_KIND, domainOf and isTelemetry, loaded by themselves: the block from DOMAIN_OF_KIND's
// declaration to cmdObserve's, over the kit's schema and a loadSettings() that returns settings
const fns = (settings = {}) => {
  const i = SRC.indexOf('\nconst DOMAIN_OF_KIND = '), j = SRC.indexOf('\nfunction cmdObserve(');
  assert.ok(i >= 0 && j > i, 'DOMAIN_OF_KIND … cmdObserve in devteam.mjs');
  const ctx = vm.createContext({ SCHEMA, loadSettings: () => settings });
  return vm.runInContext(`${SRC.slice(i, j)}\n;({ DOMAIN_OF_KIND, domainOf, isTelemetry })`, ctx);
};
// the kinds the table names: a row's kind, with a detector's prefix taken off, and no detector default
const tableKinds = (T) => [...new Set(Object.keys(T).map((k) => k.replace(/^(sensor|metrics|pane):/, '')).filter((k) => k !== '*'))];

// one fleet for the file's CLI checks
const F = fleetFixture('observation-domain');
after(() => F.done());
const logDir = path.join(F.old, 'docs/devteam/run/log');
const lines = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
const lineOf = (id) => lines().find((l) => l.id === id);
const SETTINGS = path.join(F.old, 'docs/devteam/project/settings.md');
const settingsText = cliRead(fs.readFileSync, fs, SETTINGS, 'utf8');
const block = settingsText.match(/```json devteam\s*\n([\s\S]*?)\n```/);
// settings.md's block with these keys over it (the rest as init wrote it)
const put = (o) => fs.writeFileSync(SETTINGS, settingsText.replace(block[1], () => JSON.stringify({ ...JSON.parse(block[1]), ...o }, null, 2)));
// a line as the kit's writer (the supervisor's process) or a worker would have written it, now (after
// every line init wrote); a worker's file is its own, as the salience fake's is, and the owner's lines carry their channel
let handN = 0;
const hand = (o, by = 'supervisor') => {
  handN += 1;
  const d = new Date(Date.now() + handN);
  const id = `o-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}-${by}`;
  const file = ['supervisor', 'owner'].includes(by) ? `${by}-${d.toISOString().slice(0, 7)}.jsonl` : `${by}.jsonl`;
  fs.appendFileSync(path.join(logDir, file), `${JSON.stringify({ v: 1, id, type: 'observation', op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, at: d.toISOString(), by })}\n`);
  return id;
};

test('salience D1: domainOf() classes a line without a domain from the kit\'s table: telemetry, production, process; a written domain wins', () => {
  const { domainOf, isTelemetry } = fns();
  // a line as the fold gives it: the kit's own lines are the supervisor's (a sensor's may be the owner's)
  const SUPV = { created_by: 'supervisor' };
  const cases = [
    // the pane check's reflexes, set-asides, resolutions and the sensors' daily readings
    [{ ...SUPV, detector: 'pane', source: 'pane', kind: 'resent-enter' }, 'telemetry'],
    [{ ...SUPV, detector: 'pane', source: 'pane', kind: 'session-relaunched' }, 'telemetry'],
    [{ ...SUPV, detector: 'pane', source: 'pane', kind: 'held-dropped' }, 'telemetry'],
    [{ ...SUPV, detector: 'pane', source: 'pane', kind: 'login-continued' }, 'telemetry'],
    [{ ...SUPV, detector: 'pane', source: 'pane', kind: 'limit-restarted' }, 'telemetry'],
    [{ source: 'ack', kind: 'finding-ack' }, 'telemetry'],
    [{ source: 'question', kind: 'finding-ack' }, 'telemetry'],
    [{ source: 'owner', kind: 'thread-resolved' }, 'telemetry'],
    [{ ...SUPV, detector: 'sensor', source: 'web', kind: 'reading' }, 'telemetry'],
    // what the sensors saw
    ...['down', 'up', 'slow', 'exception', 'spike', 'deploy'].map((kind) => [{ ...SUPV, detector: 'sensor', source: 'web', kind }, 'production']),
    // metrics findings, one the table names no row for among them
    [{ ...SUPV, detector: 'metrics', source: 'metrics', kind: 'stale-worker' }, 'process'],
    [{ ...SUPV, detector: 'metrics', source: 'metrics', kind: 'agent-exited' }, 'process'],
    [{ ...SUPV, detector: 'metrics', source: 'metrics', kind: 'a-finding-added-later' }, 'process'],
    // a goal's reading is no sensor's: not telemetry
    [{ source: 'repo', kind: 'reading' }, 'process'],
    // a sensor's line the owner's process wrote (fromSensor takes it)
    [{ created_by: 'owner', detector: 'sensor', source: 'web', kind: 'reading' }, 'telemetry'],
    // a detector named on a hand line (a worker's, or one older than observe's refusal) picks no row: its kind alone
    [{ created_by: 'kit-99-probe', detector: 'pane', source: 'worker', kind: 'a-reflex-of-its-own' }, null],
    [{ created_by: 'kit-99-probe', detector: 'metrics', source: 'worker', kind: 'a-finding-added-later' }, null],
    [{ created_by: 'kit-99-probe', detector: 'sensor', source: 'worker', kind: 'reading' }, 'process'],
    [{ created_by: 'owner', detector: 'metrics', source: 'owner', kind: 'a-finding-added-later' }, null],
  ];
  for (const [o, want] of cases) {
    assert.equal(domainOf(o, []), want, `${o.created_by ?? 'no writer'} ${o.detector ?? 'no detector'} ${o.kind}: ${want}`);
    assert.equal(isTelemetry(o, []), want === 'telemetry', `isTelemetry(${o.kind}) is ${want === 'telemetry'}`);
    // a written domain wins over the table, every one of them
    for (const d of DOMAINS) assert.equal(domainOf({ ...o, domain: d }, []), d, `${o.created_by ?? 'no writer'} ${o.kind} written ${d}: ${d}`);
  }
  assert.equal(isTelemetry({ detector: 'pane', kind: 'resent-enter', domain: 'engineering' }, []), false, 'a reflex written engineering is not telemetry');
  // a domain the kit doesn't know (a newer kit's) is read as none
  assert.equal(domainOf({ detector: 'pane', kind: 'resent-enter', domain: 'weather' }, []), 'telemetry', 'an unknown written domain: the table');
  // a hand-written kind the table doesn't know has no domain, and is not telemetry
  assert.equal(domainOf({ source: 'supervisor', kind: 'standup' }, []), null, 'an unknown kind: no domain');
  assert.equal(isTelemetry({ source: 'supervisor', kind: 'standup' }, []), false);
  for (const o of [null, undefined, {}, { kind: 3 }]) assert.equal(domainOf(o, []), null, `${JSON.stringify(o)}: no domain`);
});

test('salience D2: observe --domain d --clarity c --stake s --urgency u writes them; an unknown domain, clarity outside 0..1 or stake/urgency outside 1..3 is refused', () => {
  const base = ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'checkout is slow for new admins'];
  const id = F.ok(F.old, [...base, '--domain', 'business', '--clarity', '0.6', '--stake', '3', '--urgency', '2'], SUP).split('\n')[0].trim();
  const o = lineOf(id);
  assert.ok(o, `${id} is in the log`);
  assert.deepEqual([o.domain, o.clarity, o.stake, o.urgency], ['business', 0.6, 3, 2], 'observe writes the four as given');
  // each end of each range, and every domain, is taken
  for (const [flag, v, want] of [['--clarity', '0', 0], ['--clarity', '1', 1], ['--stake', '1', 1], ['--urgency', '3', 3], ['--clarity', ' 0.5 ', 0.5], ['--stake', ' 2', 2], ...DOMAINS.map((d) => ['--domain', d, d])]) {
    const k = F.ok(F.old, [...base, flag, v], SUP).split('\n')[0].trim();
    assert.equal(lineOf(k)[flag.slice(2)], want, `${flag} ${v} is written`);
  }
  // none given: none written
  const none = lineOf(F.ok(F.old, base, SUP).split('\n')[0].trim());
  for (const k of ['domain', 'clarity', 'stake', 'urgency']) assert.ok(!Object.hasOwn(none, k), `no --${k}: no ${k}`);
  // refused, naming the flag, and nothing written
  const refusals = [
    ['--domain', 'weather', /observe --domain weather: one of production, business, users, security, engineering, process, telemetry/],
    ['--domain', '', /observe --domain/],
    ['--domain', null, /observe --domain/],
    ['--clarity', '1.5', /observe --clarity 1\.5: a number from 0 to 1/],
    ['--clarity', '-0.1', /observe --clarity -0\.1: a number from 0 to 1/],
    ['--clarity', 'high', /observe --clarity high: a number from 0 to 1/],
    ['--clarity', '', /observe --clarity/],
    ['--stake', '0', /observe --stake 0: a whole number from 1 to 3/],
    ['--stake', '4', /observe --stake 4: a whole number from 1 to 3/],
    ['--stake', '2.5', /observe --stake 2\.5: a whole number from 1 to 3/],
    ['--urgency', '0', /observe --urgency 0: a whole number from 1 to 3/],
    ['--urgency', '4', /observe --urgency 4: a whole number from 1 to 3/],
    ['--urgency', null, /observe --urgency/],
    // a long word is echoed cut to 60 characters
    ['--domain', 'x'.repeat(5000), /observe --domain x{60}…: one of /],
    ['--clarity', '9'.repeat(5000), /observe --clarity 9{60}…: a number from 0 to 1/],
  ];
  for (const [flag, v, re] of refusals) {
    const before = lines().length;
    const r = F.run(F.old, [...base, flag, ...(v === null ? [] : [v])], SUP);
    assert.equal(r.status, 1, `${flag} ${String(v).slice(0, 80)} is refused: ${r.out}`);
    assert.match(r.err, re, `${flag} ${String(v).slice(0, 80)}: ${r.err.slice(0, 300)}`);
    assert.ok(r.err.length < 400, `${flag}: the refusal is short (${r.err.length})`);
    assert.equal(lines().length, before, `${flag} ${String(v).slice(0, 80)}: nothing written`);
  }
});

test('salience D3: telemetry_kinds can\'t name a kind the kit writes; a hand-written kind in it makes domainOf() return telemetry', () => {
  const { DOMAIN_OF_KIND } = fns();
  // every kind in the table, the pane's and the sensors', and a metrics kind the log shows: each refused
  const metricsKind = 'a-finding-in-the-log', paneKind = 'a-reflex-in-the-log', sensorKind = 'a-sensor-kind-in-the-log', ownerSensorKind = 'an-owner-sensor-kind';
  hand({ source: 'metrics', detector: 'metrics', subject: 'project', kind: metricsKind, detail: 'a finding', severity: 2 });
  hand({ source: 'pane', detector: 'pane', subject: 'kit-1', kind: paneKind, detail: 'a reflex' });
  hand({ source: 'web', detector: 'sensor', subject: 'sensor:web', kind: sensorKind, detail: 'a sensor line' });
  hand({ source: 'web', detector: 'sensor', subject: 'sensor:web', kind: ownerSensorKind, detail: 'a sensor line, by the owner\'s process' }, 'owner');
  // a worker's line that borrows a kit detector names no kit kind
  hand({ source: 'worker', detector: 'metrics', subject: 'project', kind: 'standup-findings', detail: 'a hand line' }, 'kit-99-probe');
  const kitKinds = [...tableKinds(DOMAIN_OF_KIND), metricsKind, paneKind, sensorKind, ownerSensorKind];
  // today's metrics findings are refused on any log: the table names them
  for (const k of ['stale-worker', 'agent-exited', 'cost-hotspot', 'unpriced-model', 'log-unsynced', 'observe-metrics-overdue', 'flaky-gate', 'upkeep-moves-cycled']) assert.ok(tableKinds(DOMAIN_OF_KIND).includes(k), `the table names the metrics finding ${k}`);
  for (const k of ['resent-enter', 'session-relaunched', 'held-dropped', 'login-continued', 'limit-restarted', 'finding-ack', 'thread-resolved', 'reading', 'down', 'up', 'slow', 'exception', 'spike', 'deploy', 'ask', 'relayed-ask', 'escaped-defect']) assert.ok(kitKinds.includes(k), `the table names ${k}`);
  put({ telemetry_kinds: [...kitKinds, 'standup', 'standup-findings', 'k'.repeat(100), 'k'.repeat(101)] });
  const bad = F.run(F.old, ['validate']);
  assert.equal(bad.status, 1, `validate fails: ${bad.out}`);
  for (const k of kitKinds) assert.match(bad.out, new RegExp(`^error: settings telemetry_kinds: ${JSON.stringify(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} is a kind the kit writes`, 'm'), `${k} is refused`);
  for (const k of ['standup', 'standup-findings', 'k'.repeat(100)]) assert.doesNotMatch(bad.out, new RegExp(`telemetry_kinds: "${k}"`), `a hand-written kind is not refused: ${k.slice(0, 20)}`);
  assert.match(bad.out, new RegExp(`^error: settings telemetry_kinds: "${'k'.repeat(59)}.? is not a kind \\(a kind is a word of at most 100 characters\\)`, 'm'), 'a kind over 100 characters is refused');
  // its shape: a list of kinds
  put({ telemetry_kinds: 'standup' });
  assert.match(F.run(F.old, ['validate']).out, /^error: settings telemetry_kinds is "standup": a list of observation kinds/m);
  put({ telemetry_kinds: [3, ''] });
  const shape = F.run(F.old, ['validate']).out;
  assert.match(shape, /^error: settings telemetry_kinds: 3 is not a kind/m);
  assert.match(shape, /^error: settings telemetry_kinds: "" is not a kind/m);
  // hand-written kinds only, and a metrics kind the log has never shown: valid
  put({ telemetry_kinds: ['standup', 'a-finding-never-seen'] });
  const good = F.run(F.old, ['validate']);
  assert.doesNotMatch(good.out, /telemetry_kinds/, `no error about telemetry_kinds: ${good.out}`);
  assert.equal(good.status, 0, `validate passes: ${good.out}`);
  fs.writeFileSync(SETTINGS, settingsText);
  // the demotion, read from settings (loadSettings().telemetry_kinds) or given
  const S = fns({ telemetry_kinds: ['standup', 'down', 'stale-worker', 'a-finding-never-seen', 'ask', 'resent-enter'] });
  assert.equal(S.domainOf({ source: 'supervisor', kind: 'standup' }), 'telemetry', 'a demoted hand-written kind is telemetry');
  assert.equal(S.isTelemetry({ source: 'supervisor', kind: 'standup' }), true);
  assert.equal(fns().domainOf({ source: 'supervisor', kind: 'standup' }), null, 'not demoted: no domain');
  assert.equal(S.domainOf({ source: 'supervisor', kind: 'standup' }, []), null, 'a demotion list given wins over the settings');
  // a kit kind is never demoted, even when settings that validate refuses name it
  assert.equal(S.domainOf({ created_by: 'supervisor', detector: 'sensor', source: 'web', kind: 'down' }), 'production', 'a sensor down stays production');
  assert.equal(S.domainOf({ created_by: 'supervisor', detector: 'metrics', source: 'metrics', kind: 'stale-worker' }), 'process', 'a metrics finding stays process');
  assert.equal(S.domainOf({ created_by: 'kit-99-probe', source: 'worker', kind: 'stale-worker' }), null, 'a hand line of a metrics kind is not demoted');
  assert.equal(S.domainOf({ created_by: 'supervisor', detector: 'metrics', source: 'metrics', kind: 'a-finding-never-seen' }), 'process', 'a metrics kind no row names stays process');
  assert.equal(S.domainOf({ source: 'owner', kind: 'ask' }), null, 'an ask is never demoted');
  // a written domain wins over a demotion
  assert.equal(S.domainOf({ source: 'supervisor', kind: 'standup', domain: 'business' }), 'business');
});

test('salience D4: the kit\'s writers write no domain but the detector pass\'s, and every kind they write gets one from the table when read', () => {
  const { domainOf } = fns();
  // history: the salience fake's lines keep a written domain; with it taken off, the kit's lines get it from the table
  const fake = path.join(testDir, 'fixtures', 'salience', 'log');
  const obs = fs.readdirSync(fake).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(fake, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.type === 'observation').map((l) => ({ ...l, created_by: l.by }));
  for (const o of obs.filter((x) => x.domain)) assert.equal(domainOf(o, []), o.domain, `${o.id} keeps its written domain`);
  const bare = (o) => { const { domain, ...rest } = o; return rest; };
  const byKind = Object.fromEntries(obs.filter((o) => ['sensor', 'metrics', 'pane'].includes(o.detector)).map((o) => [`${o.detector} ${o.kind}`, domainOf(bare(o), [])]));
  assert.deepEqual(byKind, { 'sensor down': 'production', 'metrics stale-worker': 'process', 'pane resent-enter': 'telemetry' }, 'old kit lines get their domain from the table');
  // every observation the kit writes: an appendLog of type observation, or a sensor's (sensorObserve,
  // sensorObserveOnce) and recurring's (line) helpers; their literal kinds, with their detector
  const calls = SRC.split('\n').filter((l) => /type: 'observation'|sensorObserve(Once)?\(\{? ?[a-z{]|^\s*line\(\{ kind:/.test(l) && !/^\s*\/\//.test(l));
  assert.ok(calls.length >= 40, `the kit's observation writers are found (${calls.length})`);
  // browserCookieParam sets a browser cookie's, cmdObserve the one its caller names (--domain).
  // who sets a domain, anywhere in the source, so one merged into a writer's line (a spread, an assignment)
  // is seen too: a property of an object literal or an assignment, by the top-level declaration it is in.
  // It can't tell a reader's own literal or destructuring ({ domain }) from a writer's: such a reader takes
  // o.domain instead, or is named below with why
  const setters = {};
  let at = '';
  for (const l of SRC.split('\n')) {
    at = /^(?:export )?(?:async )?(?:function\*? |const |let )(\w+)/.exec(l)?.[1] ?? at;
    if (/^\s*\/\//.test(l)) continue;
    if (/(?:^|(?<!\$)\{|,)\s*['"]?domain['"]?\s*(?:[:,}]|$)|(?:\.domain|\[['"]domain['"]\])\s*(?:\?\?|\|\||&&)?=(?!=)|\[['"]domain['"]\]\s*:/.test(l)) (setters[at] ??= []).push(l.trim());
  }
  assert.deepEqual(Object.keys(setters).sort(), ['browserCookieParam', 'cmdObserve', 'detectorPass'].sort(), `W1: no other writer sets a domain: ${JSON.stringify(setters).slice(0, 600)}`);
  // the one writer that may (kit-1335, d-20261214-043550256-supervisor): a sensor with business figures
  assert.deepEqual(setters.detectorPass, ["const business = m.revenue === false ? {} : { domain: 'business' };"], 'W2: the detector pass says business, for a revenue sensor only');
  const seen = [];
  for (const l of calls) {
    const det = /detector: '([a-z]+)'/.exec(l)?.[1] ?? (/sensorObserve/.test(l) ? 'sensor' : /^\s*line\(/.test(l) ? 'recurring' : undefined);
    const at = l.search(/\bkind: /);
    if (at < 0) continue;
    // the kind's expression, to the next field; a slug compared to (=== 'x') is no kind written
    const expr = l.slice(at + 6).split(/, (?:detail|subject|source|severity|valence|detector|week):/)[0];
    for (const kind of [...expr.matchAll(/(?<!=== )'([a-z-]+)'/g)].map((x) => x[1])) {
      seen.push(kind);
      assert.ok(domainOf({ kind, created_by: 'supervisor', ...(det ? { detector: det } : {}) }, []) !== null, `${det ?? 'no detector'} ${kind} has a domain from the table`);
    }
  }
  for (const k of ['resent-enter', 'thread-resolved', 'finding-ack', 'reading', 'down', 'deploy', 'spike', 'learning', 'recurring-failed']) assert.ok(seen.includes(k), `the writers found include ${k}`);
});

test('salience D5: help\'s observe section lists observe\'s --domain, --clarity, --stake and --urgency', () => {
  const help = F.ok(F.old, ['help']);
  const line = help.split('\n').find((l) => /^\s+observe --subject/.test(l));
  assert.ok(line, 'help has the observe line');
  for (const f of ['--domain', '--clarity', '--stake', '--urgency']) assert.ok(line.includes(f), `observe's help line lists ${f}: ${line}`);
});
