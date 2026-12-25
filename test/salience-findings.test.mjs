// The salience findings (kit-1311): what collectMetrics raises once signals are owed (salient-unanswered,
// salient-unexplained), the monthly kind-unused proposal, and the sensor findings production-candidate,
// production-mark-stale and prober-degraded. Each test is named by its done-when (salience F1:, F2:, F3:)
// and its check in the spec. Every run reads the kit's own output (metrics --json) with the clock frozen
// at a time the test names (lib/freeze-clock.mjs), over a log written here with fixed times: nothing
// sleeps or races a clock. Each test has a project of its own in this file's temp folder (scratch());
// HOME is its own, DEVTEAM_HUB_PORT names no hub anyone runs, and no tmux, Chrome or dashboard starts.
// Run: env -u TMUX node --test --test-concurrency=2 test/salience-findings.test.mjs
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { kit, testDir } from './lib/kit.mjs';
import { scratch, checkOf, fixture } from './lib/sensor-trust-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

scratch('dt-salience-findings-');

const MIN = 60000, H = 60 * MIN, D = 24 * H;
const T = Date.parse('2026-03-02T12:00:00.000Z'); // noon: an hour either way is the same UTC day
const iso = (ms) => new Date(ms).toISOString();
const FREEZE = `--import=${pathToFileURL(path.join(testDir, 'lib', 'freeze-clock.mjs'))}`;
const at = (ms) => ({ NODE_OPTIONS: FREEZE, DEVTEAM_TEST_FREEZE_AT: iso(ms) });
const OWN = ['salient-unanswered', 'salient-unexplained', 'kind-unused', 'production-candidate', 'production-mark-stale', 'prober-degraded'];

// one line in its writer's file, as the kit writes it: supervisor and owner by month, anyone else by name
let nth = 0;
function append(F, by, type, ms, body) {
  nth += 1;
  const d = iso(ms);
  const letter = { observation: 'o', act: 'a', decision: 'd', knowledge: 'k', problem: 'p' }[type];
  const l = { v: 1, id: `${letter}-${d.slice(0, 10).replace(/-/g, '')}-${String(nth).padStart(9, '0')}-${by}`, type, op: 'new', at: d, by, ...(by === 'owner' ? { channel: 'cli' } : {}), ...body };
  const dir = path.join(F.root, 'docs/devteam/run/log');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, ['supervisor', 'owner'].includes(by) ? `${by}-${d.slice(0, 7)}.jsonl` : `${by}.jsonl`), `${JSON.stringify(l)}\n`);
  return l.id;
}
// the owner's own ask: 1.0 x 1.0 x 0.67, over the act bar alone (an answer and an explanation owed)
const ask = (F, key, ms) => append(F, 'owner', 'observation', ms, { source: 'owner', subject: 'app', kind: 'ask', detail: 'please look at the checkout', source_key: key });
// a confirmed down from a marked sensor: 0.9 x 0.8 x 0.5 = 0.36, over the orient bar only (an explanation owed)
const down = (F, key, ms) => append(F, 'supervisor', 'observation', ms, { source: 'web', subject: 'sensor:web', kind: 'down', detector: 'sensor', detail: 'web is down', severity: 4, valence: -2, source_key: key, trust: 'production', confirmed: true });
// a metrics finding as observe-metrics writes it (observeFindings)
const finding = (F, kind, subject, ms, severity = 3) => append(F, 'supervisor', 'observation', ms, { source: 'metrics', subject, kind, detector: 'metrics', detail: `${kind} on ${subject}`, severity, valence: -1, source_key: `metrics:${kind}:${subject}` });

const run = async (F, args, ms) => F.dt(args, at(ms));
const ok = async (F, args, ms) => { const r = await run(F, args, ms); assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr || r.stdout}`); return r.stdout; };
// the findings of these kinds metrics raises at ms
const found = async (F, ms, kinds = OWN) => JSON.parse(await ok(F, ['metrics', '--json'], ms)).findings.filter((x) => kinds.includes(x.kind));
const one = async (F, ms, kind) => { const xs = await found(F, ms, [kind]); assert.ok(xs.length <= 1, `one ${kind} at most: ${JSON.stringify(xs)}`); return xs[0] ?? null; };

// DOMAIN_OF_KIND by itself, as test/observation-domain.test.mjs loads it: the block from its declaration to domainOf's
const domainTable = () => {
  const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  const i = SRC.indexOf('\nconst DOMAIN_OF_KIND = '), j = SRC.indexOf('\nfunction domainOf(');
  assert.ok(i >= 0 && j > i, 'DOMAIN_OF_KIND … domainOf in devteam.mjs');
  return vm.runInContext(`${SRC.slice(i, j)}\n;DOMAIN_OF_KIND`, vm.createContext({}));
};

test('salience C13: DOMAIN_OF_KIND names each of the six kinds as a metrics finding of the process domain', () => {
  const T = domainTable();
  for (const k of OWN) assert.equal(T[`metrics:${k}`], 'process', `metrics:${k} is process`);
});

describe('salience findings', { concurrency: 3 }, () => {
  // ---- F1: owed signals ----
  test('salience F1: a key owed an answer past answer_minutes raises one high salient-unanswered, and not before', async () => {
    const F = fixture('f1-answer', {});
    ask(F, 'shop:checkout', T);
    assert.equal(await one(F, T + 60 * MIN, 'salient-unanswered'), null, 'at answer_minutes (60) exactly: not yet past');
    const f = await one(F, T + 61 * MIN, 'salient-unanswered');
    assert.ok(f, 'a minute past answer_minutes: raised');
    assert.equal(f.severity, 'high');
    assert.match(f.detail, /^1 signal key owes an answer past answer_minutes \(60\)/);
    assert.match(f.detail, /"shop:checkout" 0\.\d\d/, 'names the key and its S');
  });
  test('salience F1: a key owed an explanation over 24 h raises one medium salient-unexplained, and not before', async () => {
    const F = fixture('f1-explain', {});
    down(F, 'sensor:web:down:1', T);
    assert.equal(await one(F, T + D, 'salient-unexplained'), null, 'at 24 h exactly: not yet over');
    const f = await one(F, T + D + MIN, 'salient-unexplained');
    assert.ok(f, 'a minute over 24 h: raised');
    assert.equal(f.severity, 'medium');
    assert.match(f.detail, /^1 signal key owes an explanation over 24 h/);
    assert.match(f.detail, /"sensor:web:down:1"/);
    assert.equal(await one(F, T + D + MIN, 'salient-unanswered'), null, 'under the act bar: no answer owed');
  });
  test('salience F1: one finding a kind carries the count and the top keys; this ticket\'s own finding kinds are not counted', async () => {
    const F = fixture('f1-count', {});
    for (const [n, k] of ['a', 'b', 'c', 'd'].entries()) ask(F, `shop:${k}`, T + n * MIN);
    // two days of a high check finding on one key cross the act bar: one of another kind counts, one of this ticket's kinds doesn't
    for (const kind of ['slow-gate', ...OWN]) { finding(F, kind, 'x', T - D); finding(F, kind, 'x', T); }
    finding(F, 'prober-degraded', 'y', T); // one high line of this ticket's kinds: an explanation owed, and nothing else on its key
    const f = await one(F, T + 2 * H, 'salient-unanswered');
    assert.ok(f, 'raised');
    assert.match(f.detail, /^5 signal keys owe an answer past answer_minutes \(60\), the oldest since 2026-03-02T12:00:00\.000Z: /, 'four asks and the slow-gate key, no key of the six kinds counted');
    assert.match(f.detail, /: "shop:d" 0\.\d\d, "shop:c" 0\.\d\d, "shop:b" 0\.\d\d, and 2 more$/, 'the top three by S (the newest asks, faded least), then how many more');
    assert.equal(await one(F, T + 2 * D, 'salient-unexplained'), null, 'an explanation owed only on a key of the six kinds: not counted');
  });
  test('salience F1: both clear when a record names the key', async () => {
    const F = fixture('f1-clear', {});
    ask(F, 'shop:checkout', T);
    down(F, 'sensor:web:down:1', T);
    assert.ok(await one(F, T + 25 * H, 'salient-unanswered'), 'owed an answer');
    assert.ok(await one(F, T + 25 * H, 'salient-unexplained'), 'owed an explanation');
    await ok(F, ['problem', 'add', '--title', 'checkout broken', '--severity', '2', '--signal', 'shop:checkout'], T + 26 * H);
    assert.equal(await one(F, T + 27 * H, 'salient-unanswered'), null, 'a problem naming the key answers it');
    await ok(F, ['signal', 'explain', 'sensor:web:down:1', '--reason', 'a deploy restart'], T + 26 * H);
    assert.equal(await one(F, T + 27 * H, 'salient-unexplained'), null, 'signal explain --reason names the key: explained');
  });

  // ---- F2: kind-unused ----
  test('salience F2: a hand-written kind with 10 or more lines and no citation in 30 days raises a low kind-unused proposing telemetry_kinds', async () => {
    const F = fixture('f2-raise', { telemetry_kinds: ['housework'] });
    const lines = (kind, n, from = T - 20 * D, by = 'kit-7-worker') => Array.from({ length: n }, (_, i) => append(F, by, 'observation', from + i * H, { source: 'worker', subject: 'app', kind, detail: `${kind} ${i}` }));
    lines('standup', 10);
    lines('tally', 9); // under 10
    const cited = lines('noted', 12);
    append(F, 'supervisor', 'knowledge', T - 2 * D, { kind: 'lesson', scope: 'project', statement: 'notes matter', status: 'candidate', evidence: [cited[3]] });
    lines('old-kind', 12, T - 45 * D); // out of the 30 days
    lines('mixed', 10);
    append(F, 'owner', 'observation', T - 3 * D, { source: 'owner', subject: 'app', kind: 'mixed', detail: 'the owner wrote one too' }); // a demotion would hide the owner's line
    lines('housework', 10); // telemetry_kinds has it: demoted already
    lines('k'.repeat(101), 10); // over 100 characters: no kind telemetry_kinds could hold
    for (let i = 0; i < 10; i++) append(F, 'kit-7-worker', 'observation', T - 20 * D + i * H, { source: 'worker', subject: 'app', kind: 'keyed', detail: `keyed ${i}`, source_key: 'keyed:app' });
    append(F, 'supervisor', 'act', T - 2 * D, { class: 'note', what: 'looked at the keyed lines', signals: ['keyed:app'], reversible: true }); // cites the lines by their signal key, not by an id
    const xs = await found(F, T, ['kind-unused']);
    assert.deepEqual(xs.map((x) => [x.subject, x.severity]), [['kind:standup', 'low']], 'standup only');
    assert.match(xs[0].detail, /^10 observations of the hand-written kind "standup" in the last 30 days, none cited/);
    assert.match(xs[0].suggestion, /telemetry_kinds/);
  });
  test('salience F2: a kit kind never raises kind-unused', async () => {
    const F = fixture('f2-kit', {});
    finding(F, 'a-finding-the-log-shows', 'x', T - 25 * D, 2); // a kind the kit wrote, first seen in the log
    for (const kind of ['idea', 'follow-up', 'a-finding-the-log-shows']) for (let i = 0; i < 12; i++) append(F, 'kit-7-worker', 'observation', T - 20 * D + i * H, { source: 'worker', subject: 'app', kind, detail: `${kind} ${i}` });
    assert.deepEqual(await found(F, T, ['kind-unused']), [], 'none for a kind the kit writes');
  });
  test('salience F2: nothing is demoted by the finding; once recorded it waits 30 days', async () => {
    const F = fixture('f2-nothing', {});
    for (let i = 0; i < 10; i++) append(F, 'kit-7-worker', 'observation', T - 20 * D + i * H, { source: 'worker', subject: 'app', kind: 'standup', detail: `standup ${i}`, source_key: 'standup:app' });
    const settings = cliRead(fs.readFileSync, fs, path.join(F.root, 'docs/devteam/project/settings.md'), 'utf8');
    assert.equal((await found(F, T, ['kind-unused'])).length, 1, 'raised');
    assert.equal(cliRead(fs.readFileSync, fs, path.join(F.root, 'docs/devteam/project/settings.md'), 'utf8'), settings, 'settings unchanged: telemetry_kinds is the supervisor\'s to change');
    const sig = JSON.parse(await ok(F, ['signals', '--json', '--all'], T));
    assert.ok(sig.signals.some((k) => k.key === 'standup:app'), 'its lines are still signals, not telemetry');
    finding(F, 'kind-unused', 'kind:standup', T + H, 1); // observe-metrics recorded it
    assert.deepEqual(await found(F, T + 2 * H, ['kind-unused']), [], 'recorded within 30 days: not proposed again');
    for (let i = 0; i < 10; i++) append(F, 'kit-7-worker', 'observation', T + 25 * D + i * H, { source: 'worker', subject: 'app', kind: 'standup', detail: `standup again ${i}` });
    assert.equal((await found(F, T + 30 * D + 2 * H, ['kind-unused'])).length, 1, '30 days on, still unused: proposed again');
  });

  // ---- F3: sensors ----
  test('salience F3: production-candidate names each sensor with evidence and no mark, with the evidence', async () => {
    const F = fixture('f3-candidate', {
      links: { shop: { kind: 'url', title: 'The shop', url: 'https://shop.example.test/', check: false } },
      sensors: { web: { kind: 'http', url: 'https://shop.example.test/health' }, api: { kind: 'http', url: 'https://api.example.test/up' } },
    });
    const xs = await found(F, T, ['production-candidate']);
    assert.deepEqual(xs.map((x) => [x.subject, x.severity]), [['sensor:web', 'medium']], 'web has evidence; api none');
    assert.match(xs[0].detail, /public link shop/, 'names the evidence');
  });
  test('salience F3: a sensor that writes a deploy line on most polls is no candidate by the releases it saw', async () => {
    const PROBE = 'console.log(JSON.stringify({ cursor: "c" }));\n';
    const F = fixture('f3-volume', { sensors: { saw: { kind: 'probe', probe: 'sensors/saw.mjs' }, chatty: { kind: 'probe', probe: 'sensors/chatty.mjs' }, many: { kind: 'probe', probe: 'sensors/many.mjs' } } }, { 'docs/devteam/project/sensors/saw.mjs': PROBE, 'docs/devteam/project/sensors/chatty.mjs': PROBE, 'docs/devteam/project/sensors/many.mjs': PROBE });
    const release = (ms) => append(F, 'supervisor', 'act', ms, { class: 'release-production', what: 'released app-1 to production', refs: ['app-1'], reversible: false });
    const rel = release(T - 3 * D);
    const dep = (name, ms, v) => append(F, 'supervisor', 'observation', ms, { source: name, subject: `sensor:${name}`, detector: 'sensor', kind: 'deploy', detail: `${name}: release ${v}`, severity: 0, valence: 0, source_key: `sensor:${name}:deploy:${v}` });
    dep('saw', T - 3 * D + H, 'v1');
    for (let i = 0; i < 40; i++) dep('chatty', T - 10 * D + i * 5 * H, `n${i}`);
    dep('chatty', T - 3 * D + H, 'v1');
    const seen = [25, 24, 23, 22, 21].map((d) => { dep('many', T - d * D + H, `m${d}`); return release(T - d * D); });
    const xs = await found(F, T, ['production-candidate']);
    assert.deepEqual(xs.map((x) => x.subject), ['sensor:saw', 'sensor:many'], 'saw follows the release; chatty deploys on most polls');
    assert.match(xs[0].detail, new RegExp(`\\(saw release ${rel}\\)`), 'one release: named, and no more');
    assert.match(xs[1].detail, new RegExp(`\\(${seen.slice(0, 3).map((id) => `saw release ${id}`).join('; ')}; and 2 more\\)`), 'five releases: the first three, then how many more');
  });
  test('salience F3: production-candidate clears when the sensor is marked, or a signal explain names its key', async () => {
    const S = { links: { shop: { kind: 'url', title: 'The shop', url: 'https://shop.example.test/', check: false } }, sensors: { web: { kind: 'http', url: 'https://shop.example.test/health' }, www: { kind: 'http', url: 'https://shop.example.test/' } } };
    const F = fixture('f3-clear', S);
    assert.deepEqual((await found(F, T, ['production-candidate'])).map((x) => x.subject).sort(), ['sensor:web', 'sensor:www']);
    F.set({ ...S, production_sensors: { web: { check: checkOf(S, 'web') } } });
    assert.deepEqual((await found(F, T, ['production-candidate'])).map((x) => x.subject), ['sensor:www'], 'marked: web clears');
    finding(F, 'production-candidate', 'sensor:www', T, 2); // observe-metrics recorded it, so its key is a signal
    // a hand-written explain whose approved_by isn't a word: liveDecision throws on it; it is no explain, and metrics still runs
    append(F, 'supervisor', 'decision', T, { class: 'signal-explain', scope: 'no-action', what: 'no action on it', authority: 'answer', approved_by: 5, reversible: true, signals: ['metrics:production-candidate:sensor:www'] });
    assert.deepEqual((await found(F, T + MIN, ['production-candidate'])).map((x) => x.subject), ['sensor:www'], 'a decision liveDecision cannot read covers nothing');
    await ok(F, ['signal', 'explain', 'metrics:production-candidate:sensor:www', '--deferred', 'after the launch'], T + MIN);
    assert.deepEqual((await found(F, T + 2 * MIN, ['production-candidate'])).map((x) => x.subject), ['sensor:www'], 'a deferred look covers nothing');
    await ok(F, ['signal', 'explain', 'metrics:production-candidate:sensor:www', '--no-action', 'the marketing page, not the shop'], T + MIN);
    assert.deepEqual(await found(F, T + 2 * MIN, ['production-candidate']), [], 'a signal explain names its key: www clears');
    F.set(S); // web's mark taken out again
    assert.deepEqual((await found(F, T + 2 * MIN, ['production-candidate'])).map((x) => x.subject), ['sensor:web'], 'an explain covers its own sensor only');
  });
  test('salience F3: production-mark-stale names a marked sensor whose check changed, until a new mark pins it again', async () => {
    const S = { sensors: { web: { kind: 'http', url: 'https://shop.example.test/health' } } };
    const F = fixture('f3-stale', { ...S, production_sensors: { web: { check: checkOf(S, 'web') } } });
    assert.deepEqual(await found(F, T, ['production-mark-stale']), [], 'the mark pins the check as it is');
    const S2 = { sensors: { web: { kind: 'http', url: 'https://shop.example.test/healthz' } } };
    F.set({ ...S2, production_sensors: { web: { check: checkOf(S, 'web') } } });
    const xs = await found(F, T, ['production-mark-stale']);
    assert.deepEqual(xs.map((x) => [x.subject, x.severity]), [['sensor:web', 'high']], 'the url changed: stale');
    assert.match(xs[0].detail, /the mark pins sha256:[0-9a-f]{12}…, the check is now sha256:[0-9a-f]{12}…/, 'names both checks');
    F.set({ ...S2, production_sensors: { web: { check: checkOf(S2, 'web') } } });
    assert.deepEqual(await found(F, T, ['production-mark-stale']), [], 'marked again: cleared');
    F.set({ ...S2, production_sensors: { web: true } }); // a hand-written mark that isn't an entry: stale, and no check to show
    assert.match((await one(F, T, 'production-mark-stale'))?.detail ?? '', /the mark pins no check, the check is now sha256:/, 'a mark with no check reads so, and metrics still runs');
  });
  test('salience F3: prober-degraded is raised after 30 min of degraded rounds and names the sensors that couldn\'t see', async () => {
    const F = fixture('f3-degraded', { sensors: { ...Object.fromEntries(['web', 'api', 'old', 'ahead', 'fine'].map((n) => [n, { kind: 'http', url: `https://${n}.example.test/`, every_minutes: 5 }])), hourly: { kind: 'http', url: 'https://hourly.example.test/', every_minutes: 60 } } });
    const state = (n, o) => { fs.mkdirSync(F.dir(n), { recursive: true }); fs.writeFileSync(path.join(F.dir(n), 'state.json'), JSON.stringify({ state: 'up', fails: 0, ...o })); };
    state('web', { degraded: true, degraded_since: iso(T - 31 * MIN), last_at: iso(T - MIN) }); // 30 min of rounds
    state('api', { degraded: true, degraded_since: iso(T - 30 * MIN), last_at: iso(T - MIN) }); // 29 min of rounds
    state('hourly', { degraded: true, degraded_since: iso(T - 40 * MIN), last_at: iso(T - 40 * MIN) }); // one degraded round, 40 min ago, on an hourly sensor
    state('old', { degraded: true, degraded_since: iso(T - 5 * H), last_at: iso(T - 4 * H) }); // no round for hours: its state says nothing now
    state('ahead', { degraded: true, degraded_since: iso(T - 40 * MIN), last_at: iso(T + 2 * MIN) }); // a round dated past the minute of skew allowed (the clock moved back): nothing about now
    state('fine', { degraded: false, degraded_since: iso(T - 2 * H), last_at: iso(T - MIN) }); // not degraded, an old since left behind
    const f = await one(F, T, 'prober-degraded');
    assert.ok(f, '30 min of degraded rounds: raised');
    assert.equal(f.severity, 'high');
    assert.match(f.detail, /\bweb\b/);
    for (const n of ['api', 'hourly', 'old', 'ahead', 'fine']) assert.doesNotMatch(f.detail, new RegExp(`\\b${n}\\b`), `${n} is not named`);
    state('api', { degraded: true, degraded_since: iso(T - 30 * MIN), last_at: iso(T) }); // its next round: 30 min of them
    state('web', { degraded: true, degraded_since: iso(T - 31 * MIN), last_at: iso(T + 2 * MIN) }); // a minute ahead of the next read: skew, still read
    state('ahead', { degraded: false, degraded_since: null, last_at: iso(T) });
    const both = await one(F, T + MIN, 'prober-degraded');
    assert.match(both?.detail ?? '', /couldn't see/, 'still one finding');
    assert.match(both.detail, /so api, web couldn't see \(degraded since /, 'api reaches 30 min of rounds too: both named, sorted, in one finding');
    for (const n of ['web', 'api']) state(n, { degraded: false, degraded_since: null, last_at: iso(T + 2 * MIN) });
    assert.equal(await one(F, T + 3 * MIN, 'prober-degraded'), null, 'a round that is not degraded ends it');
  });
});
