// A sensor's watch rules run after each poll and write anomaly episodes (kit-1335, RECORDS-S1): the
// detector pass (detectorPass) judges every rule of a probe or stream sensor over its samples, opens one
// metric-anomaly observation when a rule fires, updates it at most once a UTC day, closes it on recovery,
// when the rule leaves settings or after 7 days without data, never opens one twice (the log is read
// before an open), holds a revenue sensor's lines out of the log, and shares a 2 s budget. The pass's clock
// and an evaluation's cost are the test's (DEVTEAM_TEST_WATCH_NOW, DEVTEAM_TEST_WATCH_EVAL_MS).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { kit, fleetFixture, json, testDir } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor', DEVTEAM_TEST: '1' };
const H = 3600000, DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString();
// the UTC midnight n days before today
const midnight = (n) => Math.floor(Date.now() / DAY) * DAY - n * DAY;
const STALE = { metric: 'orders', rule: 'stale', counting: 'delta', window_days: 7 };
const HIGH = { metric: 'queue', rule: 'threshold', above: 10 };

// Probe sensors on main: each prints what its mode file holds (test/fixtures/detector/probe.mjs), every 60
// minutes. entries: { <name>: { revenue?, watch? } }.
function detectorFixture(F, entries) {
  const sensors = path.join(F.old, 'docs/devteam/project/sensors');
  fs.mkdirSync(sensors, { recursive: true });
  fs.copyFileSync(path.join(testDir, 'fixtures', 'detector', 'probe.mjs'), path.join(sensors, 'detector-probe.mjs'));
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const base = fs.readFileSync(sf, 'utf8');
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
  const state = (name) => json(fs.readFileSync(path.join(dir(name), 'state.json'), 'utf8'));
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
  const observations = () => (fs.existsSync(logDir) ? fs.readdirSync(logDir) : []).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((o) => o.type === 'observation');
  // a rule's episode lines, oldest first
  const lines = (name, rule) => observations().filter((o) => o.kind === 'metric-anomaly' && String(o.source_key).startsWith(`watch:${name}:${rule}:`)).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  // every observation line written this long ago, as the days of a real log would have it
  const age = (ms) => {
    for (const f of fs.readdirSync(logDir).filter((n) => n.endsWith('.jsonl'))) {
      const file = path.join(logDir, f);
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').split('\n').map((l) => { if (!l) return l; const o = JSON.parse(l); return o.type === 'observation' ? JSON.stringify({ ...o, at: iso(Date.parse(o.at) - ms) }) : l; }).join('\n'));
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
    say.asked = () => fs.readFileSync(calls, 'utf8').split('\n').filter(Boolean).length;
    return say;
  })();
  const status = (name) => json(F.ok(F.old, ['sensor', 'status', '--json'], SUP)).find((r) => r.name === name);
  const rule = (name, r) => status(name).watch?.find((w) => w.rule === r);
  return { dir, state, settings, hourly, poll, observations, lines, states, told, ghSays, age, status, rule, statePath: (name) => path.join(dir(name), 'state.json') };
}
// four days of hourly orders, two an hour for the first six hours and none since, up to t0: a stale rule
// over 7 days fires at t0 (no orders for over three days, against about two a day)
const quietOrders = (s, name, t0) => s.hourly(name, 'orders', t0 - 4 * DAY, t0, (t) => (t < t0 - 4 * DAY + 6 * H ? 2 : 0));

test('D1 a firing rule opens one metric-anomaly episode, a second firing that day writes nothing, the next day one update', () => {
  const F = fleetFixture('detector-open');
  try {
    const s = detectorFixture(F, { shop: { revenue: false, watch: { 'no-orders': STALE } }, back: { revenue: false, watch: { hot: HIGH } }, back2: { revenue: false, watch: { hot: HIGH } } });
    const t0 = midnight(5) + 10 * H;
    quietOrders(s, 'shop', t0);
    s.poll('shop', t0, { orders: 0 });
    const [open] = s.lines('shop', 'no-orders');
    assert.equal(s.lines('shop', 'no-orders').length, 1, 'D1a: the firing poll writes one metric-anomaly line');
    assert.deepEqual({ kind: open.kind, detector: open.detector, source: open.source, subject: open.subject, severity: open.severity, valence: open.valence, domain: open.domain, source_key: open.source_key, episode: open.episode, concerns: open.concerns },
      { kind: 'metric-anomaly', detector: 'sensor', source: 'shop', subject: 'sensor:shop', severity: 2, valence: -1, domain: undefined, source_key: `watch:shop:no-orders:${iso(t0)}`, episode: { rule: 'shop/no-orders', state: 'open', count: 1, opened_at: iso(t0) }, concerns: ['sensor:shop/orders'] }, 'D1b: the open line: detector sensor, episode open, count 1, its series and its key');
    assert.ok(open.measure?.unit === 'h' && open.measure.value > 72 && open.expected?.value > 0 && open.window?.covered > 0.5 && /usually about 1 every/.test(open.projection?.text) && /none for/.test(open.detail), `D1b2: the value, what was expected, the window and the projection: ${JSON.stringify({ m: open.measure, e: open.expected, w: open.window, p: open.projection, d: open.detail })}`);
    s.hourly('shop', 'orders', t0 + H, t0 + 2 * H, () => 0);
    s.poll('shop', t0 + 2 * H, { orders: 0 });
    assert.equal(s.lines('shop', 'no-orders').length, 1, 'D1c: a firing poll later the same UTC day writes nothing');
    assert.equal(s.rule('shop', 'no-orders').state, 'firing', 'D1c2: and the rule still shows as firing');
    s.hourly('shop', 'orders', t0 + 3 * H, t0 + DAY, () => 0);
    const was = fs.readFileSync(s.statePath('shop'), 'utf8');
    s.poll('shop', t0 + DAY, { orders: 0 });
    const all = s.lines('shop', 'no-orders');
    assert.equal(all.length, 2, 'D1d: the next UTC day writes one line');
    const up = all[1];
    assert.deepEqual({ state: up.episode.state, count: up.episode.count, opened_at: up.episode.opened_at, key: up.source_key, refs: up.refs }, { state: 'update', count: 2, opened_at: iso(t0), key: open.source_key, refs: [open.id] }, 'D1e: an update under the same key, refs the open line, count 2');
    // a poll killed between the update and the state's save: the state as it was before that poll
    fs.writeFileSync(s.statePath('shop'), was);
    s.poll('shop', t0 + DAY + H, { orders: 0 });
    assert.equal(s.lines('shop', 'no-orders').length, 2, 'D1f: the update in the log and the state saved without it: no second update that day');
    assert.equal(s.state('shop').episodes['no-orders'].count, 2, 'D1l: and that day is not counted again');
    // the same state, the next poll on the next UTC day
    fs.writeFileSync(s.statePath('shop'), was);
    s.age(DAY);
    s.hourly('shop', 'orders', t0 + DAY + 2 * H, t0 + 2 * DAY, () => 0);
    s.poll('shop', t0 + 2 * DAY, { orders: 0 });
    assert.deepEqual(s.lines('shop', 'no-orders').map((o) => o.episode.count), [1, 2, 3], 'D1g: the next poll a UTC day later: that day has its update, counted from the log');
    // no state at all, and a new UTC day
    fs.rmSync(s.statePath('shop'));
    s.age(DAY);
    s.hourly('shop', 'orders', t0 + 2 * DAY + H, t0 + 3 * DAY, () => 0);
    s.poll('shop', t0 + 3 * DAY, { orders: 0 });
    assert.deepEqual(s.lines('shop', 'no-orders').map((o) => o.episode.count), [1, 2, 3, 4], 'D1h: state.json lost before a new UTC day\'s first poll: the day has its update');
    const schema = json(fs.readFileSync(path.join(kit, 'schema', 'log.schema.json'), 'utf8'));
    assert.equal(schema.$defs.types.observation.properties.episode.properties.count.description, 'UTC days fired so far, 1 on the open line.', 'D1i: the schema says what count counts');
    // the clock moves back across a UTC midnight (an NTP step, a restored VM, a slower machine): no new day.
    // The two finals' sequences: d 23:00, d+1 00:30, d 23:42, d+1 00:48 (final-1b); d 22:00, d+1 00:06,
    // d 23:57, d+1 00:12 (final-1); then each fires on d+2
    const d = midnight(4);
    const back = { back: [23, 24.5, 23.7, 24.8], back2: [22, 24.1, 23.95, 24.2] };
    for (const [name, hours] of Object.entries(back)) for (const h of hours) s.poll(name, d + h * H, { queue: 20 });
    assert.deepEqual(Object.keys(back).map((name) => s.states(name, 'hot')), [['open', 'update'], ['open', 'update']], 'D1j: a clock back across midnight writes no second update on a day');
    for (const name of Object.keys(back)) s.poll(name, d + 48.5 * H, { queue: 20 });
    assert.deepEqual(Object.keys(back).map((name) => s.lines(name, 'hot').map((o) => o.episode.count)), [[1, 2, 3], [1, 2, 3]], 'D1k: nor counts a day fired twice: the next day\'s update says 3');
  } finally { F.done(); }
});

test('D2 an episode closes once clear for clear_hours and 2 evaluations, flapping stays one, a fourth open in a day is never written', () => {
  const F = fleetFixture('detector-close');
  try {
    const s = detectorFixture(F, { shop: { revenue: false, watch: { 'no-orders': STALE, flap: HIGH, cap: { ...HIGH, metric: 'cap', clear_hours: 0 } } }, third: { revenue: false, watch: { hot: { ...HIGH, clear_hours: 0 } } }, hour: { revenue: false, watch: { hot: HIGH } }, zero: { revenue: false, watch: { hot: { ...HIGH, clear_hours: 0 } } }, twin: { revenue: false, watch: { hot: { ...HIGH, clear_hours: 0 }, 'hot-errors': { ...HIGH, metric: 'errors', clear_hours: 0 } } } });
    const t0 = midnight(3) + 10 * H;
    quietOrders(s, 'shop', t0);
    s.poll('shop', t0, { orders: 0, queue: 5, cap: 5 });
    const [open] = s.lines('shop', 'no-orders');
    assert.ok(open, 'D2: the episode opens');
    s.poll('shop', t0 + 0.5 * H, { orders: 1, queue: 5, cap: 5 });
    s.poll('shop', t0 + 1 * H, { orders: 1, queue: 5, cap: 5 });
    assert.equal(s.lines('shop', 'no-orders').length, 1, 'D2a: clear twice, for half of clear_hours: no close');
    s.poll('shop', t0 + 1.5 * H, { orders: 1, queue: 5, cap: 5 });
    const closes = s.lines('shop', 'no-orders').filter((o) => o.episode.state === 'close');
    assert.equal(closes.length, 1, 'D2b: clear for clear_hours and at least 2 evaluations: one close');
    assert.deepEqual({ valence: closes[0].valence, key: closes[0].source_key, refs: closes[0].refs, concerns: closes[0].concerns, reason: closes[0].episode.reason }, { valence: 1, key: open.source_key, refs: [open.id], concerns: ['sensor:shop/orders'], reason: undefined }, 'D2c: the close: valence 1, the same key, refs the open line');
    s.poll('shop', t0 + 2 * H, { orders: 1, queue: 5, cap: 5 });
    assert.equal(s.lines('shop', 'no-orders').length, 2, 'D2d: a closed episode writes nothing more');
    // flapping above and below the bound every 10 minutes, inside clear_hours (1): one episode
    for (let i = 0; i < 9; i++) s.poll('shop', t0 + (3 + i / 6) * H, { queue: i % 2 ? 5 : 20 });
    assert.deepEqual(s.lines('shop', 'flap').map((o) => o.episode.state), ['open'], 'D2e: flapping fire and clear inside clear_hours is one open episode, nothing closed');
    // clear from here: the hour runs from the first clear evaluation, not from the last firing
    s.poll('shop', t0 + 7.5 * H, { queue: 5 });
    s.poll('shop', t0 + 8.5 * H, { queue: 5 });
    assert.deepEqual(s.lines('shop', 'flap').map((o) => o.episode.state), ['open', 'close'], 'D2f: the second clear evaluation, an hour after the first, closes it');
    // clear_hours 0: fire, clear, clear closes one; three times, then a fourth firing
    const c = (i, v) => s.poll('shop', t0 + 9 * H + i * 60000, { cap: v });
    let i = 0;
    c(i++, 20); c(i++, 5);
    assert.deepEqual(s.lines('shop', 'cap').map((o) => o.episode.state), ['open'], 'D2g: clear_hours 0: one clear evaluation is not enough, it takes 2');
    c(i++, 5);
    for (let n = 1; n < 3; n++) { c(i++, 20); c(i++, 5); c(i++, 5); }
    c(i++, 20);
    const cap = s.lines('shop', 'cap').map((o) => o.episode.state);
    assert.equal(cap.filter((x) => x === 'open').length, 3, `D2h: a fourth firing in one UTC day opens no fourth episode: ${JSON.stringify(cap)}`);
    assert.equal(cap.at(-1), 'open', 'D2i: the third episode stays open for the day, through clear polls too');
    // a firing starts both over: the hour of clear_hours, and the count of clear evaluations
    for (const [h, v] of [[0, 20], [0.5, 5], [2.5, 20], [3, 5], [19 / 6, 5]]) s.poll('hour', t0 + h * H, { queue: v });
    assert.deepEqual(s.states('hour', 'hot'), ['open'], 'D2l: a clear poll before a firing counts nothing toward clear_hours');
    [20, 5, 20, 5].forEach((v, k) => s.poll('zero', t0 + k * 60000, { queue: v }));
    assert.deepEqual(s.states('zero', 'hot'), ['open'], 'D2m: nor toward the 2 clear evaluations');
    // two rules of one sensor, one's name the start of the other's: hot clears while hot-errors fires on
    [20, 5, 5, 5].forEach((v, k) => s.poll('twin', t0 + k * 60000, { queue: v, errors: 20 }));
    assert.deepEqual([s.states('twin', 'hot'), s.states('twin', 'hot-errors')], [['open', 'close'], ['open']], 'D2o: a rule takes no other\'s episode for its own, its name the start of the other\'s');
    // a day's third episode, clear from that day on, closes once the day has ended
    [20, 5, 5, 20, 5, 5, 20, 5, 5].forEach((v, k) => s.poll('third', t0 + k * 60000, { queue: v }));
    const day = s.states('third', 'hot');
    s.poll('third', t0 + DAY, { queue: 5 });
    s.poll('third', t0 + DAY + H, { queue: 5 });
    assert.deepEqual([day, s.states('third', 'hot')], [['open', 'close', 'open', 'close', 'open'], ['open', 'close', 'open', 'close', 'open', 'close']], 'D2k: the third episode of a day closes on the next UTC day, once clear');
    s.poll('third', t0 + DAY + 2 * H, { queue: 20 });
    assert.equal(s.states('third', 'hot').at(-1), 'open', 'D2n: the 3 of the day before count nothing toward this day\'s');
    // its rule removed, which closes it, and put back the same day
    const others = { 'no-orders': STALE, flap: HIGH };
    s.settings({ shop: { revenue: false, watch: others } });
    c(20, 5);
    s.settings({ shop: { revenue: false, watch: { ...others, cap: { ...HIGH, metric: 'cap', clear_hours: 0 } } } });
    c(21, 20);
    assert.deepEqual([s.states('shop', 'cap').at(-1), s.states('shop', 'cap').filter((x) => x === 'open').length, s.rule('shop', 'cap').state], ['close', 3, 'firing'], 'D2j: the third closed by its rule removed and put back: still no fourth that day');
  } finally { F.done(); }
});

test('D3 a lost state or a killed poll never opens an episode twice: the log is read before an open', () => {
  const F = fleetFixture('detector-restore');
  try {
    const s = detectorFixture(F, { a: { revenue: false, watch: { hot: HIGH } }, b: { revenue: false, watch: { hot: HIGH } }, old: { revenue: false, watch: { hot: HIGH } }, calm: { revenue: false, watch: { hot: HIGH } }, gone: { revenue: false, watch: { hot: HIGH } }, away: { revenue: false, watch: { hot: HIGH } }, bare: { revenue: false, watch: { hot: HIGH } }, zero: { revenue: false, watch: { hot: { ...HIGH, clear_hours: 0 } } }, third: { revenue: false, watch: { hot: { ...HIGH, clear_hours: 0, title: 'The queue' } } } });
    const t0 = midnight(3) + 10 * H;
    s.poll('a', t0, { queue: 20 });
    const [open] = s.lines('a', 'hot');
    assert.ok(open, 'D3: the episode opens');
    fs.rmSync(s.statePath('a'));
    s.poll('a', t0 + H, { queue: 20 });
    assert.deepEqual(s.lines('a', 'hot').map((o) => o.id), [open.id], 'D3a: state.json deleted, a firing poll writes no second open');
    assert.deepEqual({ key: s.state('a').episodes.hot?.key, open_id: s.state('a').episodes.hot?.open_id }, { key: open.source_key, open_id: open.id }, 'D3b: the state carries on the log\'s episode');
    // a poll killed between the open line and the state's save: the state as it was before that poll
    s.poll('b', t0, { queue: 5 });
    const was = fs.readFileSync(s.statePath('b'), 'utf8');
    s.poll('b', t0 + H, { queue: 20 });
    assert.equal(s.lines('b', 'hot').length, 1, 'D3: b opens');
    fs.writeFileSync(s.statePath('b'), was);
    s.poll('b', t0 + 2 * H, { queue: 20 });
    assert.equal(s.lines('b', 'hot').length, 1, 'D3c: the open line in the log and the state saved without it: no second open');
    // the episode carried on still closes
    s.poll('a', t0 + 3 * H, { queue: 5 });
    s.poll('a', t0 + 4 * H, { queue: 5 });
    assert.deepEqual(s.lines('a', 'hot').map((o) => o.episode.state), ['open', 'close'], 'D3d: the episode found in the log closes under its key');
    // a poll killed after the close line, its state unsaved: the close is found in the log, and a firing is new
    s.poll('a', t0 + 5 * H, { queue: 20 });
    s.poll('a', t0 + 6 * H, { queue: 5 });
    fs.writeFileSync(path.join(F.base, 'a-mode'), JSON.stringify({ kind: 'metric', name: 'queue', value: 5, at: iso(t0 + 7 * H) }));
    assert.equal(F.run(F.old, ['sensor', 'poll', '--name', 'a'], { ...SUP, DEVTEAM_TEST_WATCH_NOW: iso(t0 + 7 * H), DEVTEAM_TEST_WATCH_KILL: 'close' }).status, 9, 'D3: the poll is killed');
    // its lock goes too: the box may not have reaped the killed poll yet, and a pid that exists reads as running
    fs.rmSync(path.join(path.dirname(s.statePath('a')), 'poll.lock'), { force: true });
    s.poll('a', t0 + 8 * H, { queue: 20 });
    assert.deepEqual(s.states('a', 'hot'), ['open', 'close', 'open', 'close', 'open'], 'D3f: killed after the close line, then firing: a new episode opens, and nothing follows the close');
    // the fleet away while the state's rule had begun to clear: it fired there since, so clearing starts over
    for (const n of ['away', 'zero']) { s.poll(n, t0, { queue: 20 }); s.poll(n, t0 + H, { queue: 5 }); }
    const clearing = fs.readFileSync(s.statePath('away'), 'utf8'), clearing0 = fs.readFileSync(s.statePath('zero'), 'utf8');
    s.age(DAY);
    s.poll('away', t0 + DAY, { queue: 20 });
    assert.deepEqual(s.states('away', 'hot'), ['open', 'update'], 'D3: it fires again elsewhere');
    fs.writeFileSync(s.statePath('away'), clearing);
    s.poll('away', t0 + DAY + H, { queue: 5 });
    assert.deepEqual(s.states('away', 'hot'), ['open', 'update'], 'D3k: one clear poll after a firing the state missed does not close the episode');
    s.poll('away', t0 + DAY + 1.2 * H, { queue: 5 });
    assert.deepEqual(s.states('away', 'hot'), ['open', 'update'], 'D3o: nor a second within clear_hours: the clear time starts over');
    s.poll('zero', t0 + DAY, { queue: 20 });
    fs.writeFileSync(s.statePath('zero'), clearing0);
    s.poll('zero', t0 + DAY + H, { queue: 5 });
    assert.deepEqual(s.states('zero', 'hot'), ['open', 'update'], 'D3p: and so does the count of clear evaluations');
    // the state lost in a day's third episode, its rule clear from then on
    [20, 5, 5, 20, 5, 5, 20].forEach((v, k) => s.poll('third', t0 + k * 60000, { queue: v }));
    fs.rmSync(s.statePath('third'));
    for (const k of [7, 8]) s.poll('third', t0 + k * 60000, { queue: 5 });
    assert.deepEqual(s.states('third', 'hot'), ['open', 'close', 'open', 'close', 'open'], 'D3q: taken from the log, a day\'s third episode still stays open for the day');
    for (const k of [0, 1]) s.poll('third', t0 + DAY + k * H, { queue: 5 });
    assert.match(s.lines('third', 'hot').at(-1).detail, /^The queue: clear again/, 'D3r: and its close has its rule\'s title');
    // a quiet rule's state, then a poll killed after its open line; the rule clears, or leaves settings
    for (const n of ['calm', 'gone', 'bare']) {
      s.poll(n, t0, { queue: 5 });
      // bare's as from before it had any rule
      const quiet = n === 'bare' ? JSON.stringify({ ...s.state(n), watch: {} }) : fs.readFileSync(s.statePath(n), 'utf8');
      s.poll(n, t0 + H, { queue: 20 });
      fs.writeFileSync(s.statePath(n), quiet);
    }
    s.poll('calm', t0 + 2 * H, { queue: 5 });
    s.poll('calm', t0 + 3 * H, { queue: 5 });
    assert.deepEqual(s.states('calm', 'hot'), ['open', 'close'], 'D3i: an open line the state missed, and the rule clear from then on: it closes');
    s.settings({ old: { revenue: false, watch: { hot: HIGH } }, b: { revenue: false, watch: { hot: HIGH } }, gone: { revenue: false }, bare: { revenue: false } });
    s.poll('gone', t0 + 2 * H, { queue: 20 });
    assert.deepEqual(s.lines('gone', 'hot').map((o) => o.episode.reason ?? o.episode.state), ['open', 'rule removed'], 'D3j: an open line the state missed, and its rule removed: it closes');
    s.poll('bare', t0 + 2 * H, { queue: 20 });
    assert.deepEqual(s.lines('bare', 'hot').map((o) => o.episode.reason ?? o.episode.state), ['open', 'rule removed'], 'D3l: the same for a state that never knew a rule');
    // a state older than the log, as on a machine the fleet left and came back to
    s.poll('old', t0, { queue: 20 });
    const left = fs.readFileSync(s.statePath('old'), 'utf8');
    s.poll('old', t0 + H, { queue: 5 });
    s.poll('old', t0 + 2 * H, { queue: 5 });
    s.poll('old', t0 + 3 * H, { queue: 20 });
    assert.deepEqual(s.states('old', 'hot'), ['open', 'close', 'open'], 'D3: one episode closed, the next open');
    const second = s.lines('old', 'hot').at(-1).source_key;
    fs.writeFileSync(s.statePath('old'), left);
    s.age(DAY);
    s.poll('old', t0 + DAY, { queue: 20 });
    assert.deepEqual([s.states('old', 'hot').slice(3), s.lines('old', 'hot').at(-1).source_key === second], [['update'], true], 'D3g: a firing updates the episode the log holds open, not the one it closed');
    fs.writeFileSync(s.statePath('old'), left);
    for (const h of [1, 2, 3, 4]) s.poll('old', t0 + DAY + h * H, { queue: 5 });
    assert.deepEqual([s.states('old', 'hot').slice(4), s.lines('old', 'hot').at(-1).source_key === second], [['close'], true], 'D3g: clear again closes the episode the log holds open, and only that one');
    const shut = s.lines('old', 'hot').at(-1);
    assert.deepEqual([shut.episode.count, shut.measure], [2, { value: 5, unit: 'queue' }], 'D3s: the close has the days it fired, and the value it recovered to');
    // the state lost and the rule gone from settings: nothing but the log knows the episode
    fs.rmSync(s.statePath('b'));
    s.settings({ b: { revenue: false }, skew: { revenue: false, watch: { hot: HIGH } }, undo: { revenue: false, watch: { hot: HIGH } } });
    s.poll('b', t0 + 9 * H, { queue: 20 });
    assert.deepEqual(s.lines('b', 'hot').map((o) => o.episode.reason ?? o.episode.state), ['open', 'rule removed'], 'D3e: state.json deleted and the rule removed: the log\'s episode closes');
    // the state ahead of the log (a day counted, its update lost), and a clock moved back across midnight
    const n0 = midnight(6);
    s.poll('skew', n0 + 23 * H, { queue: 20 });
    const ahead = s.state('skew');
    Object.assign(ahead.episodes.hot, { count: 2, day: iso(n0 + DAY).slice(0, 10), last_id: 'o-none' });
    fs.writeFileSync(s.statePath('skew'), JSON.stringify(ahead));
    s.poll('skew', n0 + 23.8 * H, { queue: 20 });
    s.poll('skew', n0 + 25 * H, { queue: 20 });
    assert.deepEqual(s.lines('skew', 'hot').map((o) => o.episode.count), [1, 2], 'D3m: a day the state counted is not counted again when the log is taken');
    // the log ahead of the state (an update written, its state not saved), and the clock moved back across
    // midnight; age keeps the update's line at d+1 00:30 as each pass's clock reads it
    s.poll('undo', n0 + 23 * H, { queue: 20 });
    const before = fs.readFileSync(s.statePath('undo'), 'utf8');
    s.poll('undo', n0 + 24.5 * H, { queue: 20 });
    fs.writeFileSync(s.statePath('undo'), before);
    s.age(-0.8 * H);
    s.poll('undo', n0 + 23.7 * H, { queue: 20 });
    s.age(0.8 * H);
    s.poll('undo', n0 + 24.8 * H, { queue: 20 });
    s.poll('undo', n0 + 48.5 * H, { queue: 20 });
    assert.deepEqual(s.lines('undo', 'hot').map((o) => o.episode.count), [1, 2, 3], 'D3n: a day the log counted, ahead of the clock, is not counted again');
  } finally { F.done(); }
});

test('D4 an episode whose rule left settings closes with "rule removed", one 7 days without data with "no data"', () => {
  const F = fleetFixture('detector-ends');
  try {
    const watch = { hot: HIGH, 'no-orders': STALE };
    const s = detectorFixture(F, { shop: { revenue: false, watch } });
    const t0 = midnight(12) + 10 * H;
    quietOrders(s, 'shop', t0);
    s.poll('shop', t0, { queue: 20, orders: 0 });
    assert.deepEqual([s.lines('shop', 'hot').length, s.lines('shop', 'no-orders').length], [1, 1], 'D4: both rules open');
    s.settings({ shop: { revenue: false, watch: { 'no-orders': STALE } } });
    // nothing heard from here: the stale rule waits for history
    s.poll('shop', t0 + DAY, {});
    const hot = s.lines('shop', 'hot');
    assert.deepEqual(hot.map((o) => [o.episode.state, o.episode.reason ?? null]), [['open', null], ['close', 'rule removed']], 'D4a: the removed rule\'s episode closes, reason "rule removed"');
    assert.equal(hot[1]?.valence, 1, 'D4a2: the close is valence 1');
    assert.equal(s.rule('shop', 'hot'), undefined, 'D4a3: status no longer lists the removed rule');
    assert.equal(s.state('shop').watch.hot, undefined, 'D4i: nor does the state keep how it last stood');
    s.poll('shop', t0 + 7 * DAY, {});
    assert.deepEqual(s.lines('shop', 'no-orders').map((o) => o.episode.state), ['open'], 'D4b: 6 days without data: still open');
    s.poll('shop', t0 + 8 * DAY, {});
    assert.deepEqual(s.lines('shop', 'no-orders').map((o) => [o.episode.state, o.episode.reason ?? null]), [['open', null], ['close', 'no data']], 'D4c: 7 days without data: closes, reason "no data"');
    // a rule that only fails, and one pointed at another metric
    s.settings({ odd: { revenue: false, watch: { bad: HIGH, hot: HIGH } } });
    s.poll('odd', t0, { queue: 20 });
    s.poll('odd', t0 + H, { queue: 20 }, { env: { DEVTEAM_TEST_WATCH_THROW: 'bad' } });
    s.settings({ odd: { revenue: false, watch: { bad: HIGH, hot: { ...HIGH, metric: 'errors' } } } });
    s.poll('odd', t0 + 2 * H, { queue: 20, errors: 77 }, { env: { DEVTEAM_TEST_WATCH_THROW: 'bad' } });
    assert.deepEqual(s.lines('odd', 'hot').map((o) => [o.episode.reason ?? o.episode.state, o.concerns[0]]), [['open', 'sensor:odd/queue'], ['rule removed', 'sensor:odd/queue'], ['open', 'sensor:odd/errors']], 'D4d: a rule on another metric now ends its episode, and opens one of that series');
    // the same when the state missed the open
    s.settings({ odd: { revenue: false, watch: { bad: HIGH } }, late: { revenue: false, watch: { hot: HIGH } } });
    s.poll('late', t0, { queue: 5 });
    const quiet = fs.readFileSync(s.statePath('late'), 'utf8');
    s.poll('late', t0 + H, { queue: 20 });
    fs.writeFileSync(s.statePath('late'), quiet);
    s.settings({ odd: { revenue: false, watch: { bad: HIGH } }, late: { revenue: false, watch: { hot: { ...HIGH, metric: 'errors' } } } });
    s.poll('late', t0 + 2 * H, { queue: 3, errors: 77 });
    assert.deepEqual(s.lines('late', 'hot').map((o) => [o.episode.reason ?? o.episode.state, o.concerns[0]]), [['open', 'sensor:late/queue'], ['rule removed', 'sensor:late/queue'], ['open', 'sensor:late/errors']], 'D4f: an episode taken from the log ends too when its rule watches another metric now');
    s.poll('odd', t0 + 7 * DAY + H, { queue: 20 }, { env: { DEVTEAM_TEST_WATCH_THROW: 'bad' } });
    assert.deepEqual(s.lines('odd', 'bad').map((o) => o.episode.reason ?? o.episode.state), ['open', 'no data'], 'D4e: a rule that fails for 7 days ends its episode, reason "no data"');
    // failing here for an hour, while it fired on another machine 8 days later: the 7 days start over
    s.settings({ away: { revenue: false, watch: { hot: HIGH } } });
    s.poll('away', t0, { queue: 20 });
    const open = fs.readFileSync(s.statePath('away'), 'utf8');
    s.poll('away', t0 + H, { queue: 20 }, { env: { DEVTEAM_TEST_WATCH_THROW: 'hot' } });
    const failing = fs.readFileSync(s.statePath('away'), 'utf8');
    fs.writeFileSync(s.statePath('away'), open);
    s.age(8 * DAY);
    s.poll('away', t0 + 8 * DAY, { queue: 20 });
    fs.writeFileSync(s.statePath('away'), failing);
    s.poll('away', t0 + 8 * DAY + H, { queue: 20 }, { env: { DEVTEAM_TEST_WATCH_THROW: 'hot' } });
    assert.deepEqual(s.states('away', 'hot'), ['open', 'update'], 'D4g: one failing poll after a firing the state missed does not close the episode');
    // two single failures 8 days apart, judged in between: not 7 days of them
    s.settings({ brief: { revenue: false, watch: { hot: HIGH } } });
    for (const [h, fails] of [[0, false], [1, true], [2, false], [8 * 24, true]]) s.poll('brief', t0 + h * H, { queue: 20 }, { env: fails ? { DEVTEAM_TEST_WATCH_THROW: 'hot' } : {} });
    assert.deepEqual(s.states('brief', 'hot'), ['open'], 'D4h: a poll that judged the rule starts its 7 days over');
  } finally { F.done(); }
});

test('D5 a revenue sensor in a repo not known private writes nothing to the log, its line held in the state, until the repo is private', () => {
  const F = fleetFixture('detector-held');
  try {
    // no revenue field: it counts as revenue; origin is a local path, so no repo is known private
    const s = detectorFixture(F, { till: { watch: { hot: { ...HIGH, severity: 4 } } } });
    const t0 = midnight(3) + 10 * H;
    const r = s.poll('till', t0, { queue: 20 });
    s.poll('till', t0 + H, { queue: 20 });
    assert.deepEqual(s.told('till'), [], 'D5a: nothing in the log when its rule fires');
    assert.deepEqual(r.alerts, [], 'D5a2: and no alert line, which would carry it');
    assert.equal(s.rule('till', 'hot')?.state, 'held', 'D5b: sensor status --json shows the rule as held');
    assert.ok(!/\b20\b/.test(s.rule('till', 'hot').reason), 'D5b2: its reason carries no figure');
    const held = s.state('till').held?.hot;
    assert.ok(held && held.episode?.state === 'open' && held.measure?.value === 20 && held.concerns?.[0] === 'sensor:till/queue', `D5c: state.json keeps the held line: ${JSON.stringify(held)}`);
    const gh = s.ghSays;
    s.poll('till', t0 + 2 * H, { queue: 20 }, gh('PUBLIC'));
    s.poll('till', t0 + 2.5 * H, { queue: 20 }, gh('PUBLIC'));
    assert.deepEqual([s.lines('till', 'hot').length, gh.asked()], [0, 1], 'D5d: a public repo holds it too, and two polls in an hour ask gh once');
    const now = t0 + 4 * H;
    const p = s.poll('till', now, { queue: 20 }, gh('PRIVATE'));
    const [open] = s.lines('till', 'hot');
    assert.deepEqual([open?.episode, open?.domain, p.alerts.length], [{ rule: 'till/hot', state: 'open', count: 1, opened_at: iso(now) }, 'business', 1], 'D5e: the repo private, the episode opens then, its domain business, with its alert');
    assert.deepEqual([s.rule('till', 'hot').state, s.state('till').held], ['firing', {}], 'D5f: and nothing is held any more');
  } finally { F.done(); }
});

test('D6 a severity-4 open alerts, a rule that throws writes one watch-error a day and the rest run, status lists every rule', () => {
  const F = fleetFixture('detector-alerts');
  try {
    const s = detectorFixture(F, { shop: { revenue: false, watch: { broken: { ...HIGH, metric: 'calm' }, hot: { ...HIGH, severity: 4 }, calm: { ...HIGH, metric: 'calm' }, 'no-orders': STALE, base: { metric: 'calm', rule: 'baseline' } } } });
    const t0 = midnight(3) + 10 * H;
    const r = s.poll('shop', t0, { queue: 20, calm: 5, orders: 0 }, { args: ['--due'], env: { DEVTEAM_TEST_WATCH_THROW: 'broken' } });
    const [open] = s.lines('shop', 'hot');
    assert.ok(open, 'D6c: the first rule throws, and the ones after it still run: the firing one opened');
    assert.ok(r.alerts.some((a) => open && a.includes(open.id) && a.startsWith('shop: ')), `D6a: a severity-4 rule's open is an alert of sensor poll --due: ${JSON.stringify(r.alerts)}`);
    s.poll('shop', t0 + H, { queue: 20, calm: 5, orders: 0 }, { env: { DEVTEAM_TEST_WATCH_THROW: 'broken' } });
    const errors = s.observations().filter((o) => o.kind === 'watch-error');
    assert.deepEqual(errors.map((o) => [o.severity, /shop\/broken/.test(o.detail)]), [[1, true]], 'D6b: one watch-error (severity 1) for two polls of one day');
    const st = Object.fromEntries((s.status('shop').watch ?? []).map((w) => [w.rule, w]));
    assert.deepEqual([st.hot?.state, st.calm?.state, st['no-orders']?.state, st.broken?.state], ['firing', 'clear', 'waiting', 'error'], 'D6d: status lists each rule: firing, clear, waiting for history, error');
    assert.ok(Number.isInteger(st['no-orders'].history?.n) && st['no-orders'].history.m === 7 * 24 && /waiting for history/.test(st['no-orders'].reason), `D6e: waiting for history, n of m hours: ${JSON.stringify(st['no-orders'])}`);
    assert.deepEqual([st.base?.state, st.base?.history], ['waiting', { n: 1, m: 14 * 24, unit: 'h' }], 'D6h: a baseline waits too, 1 hour heard of its 14 days');
    assert.deepEqual(Object.keys(s.state('shop').metrics_seen ?? {}).sort(), ['calm', 'orders', 'queue'], 'D6f: state.json holds metrics_seen');
    assert.equal(s.state('shop').metrics_seen.queue, iso(t0 + H), 'D6g: each metric at its latest sample');
    s.settings({ odd: { revenue: false, watch: { constructor: HIGH } }, ahead: { revenue: false, watch: { hot: HIGH } }, tail: { kind: 'stream', revenue: false, watch: { hot: HIGH } }, posed: { revenue: false, watch: { hot: HIGH, none: { ...HIGH, metric: 'nothing' } } }, shelf: { revenue: false, watch: { spent: { metric: 'spend', rule: 'budget', cap: 10 }, out: { metric: 'stock', rule: 'runway', rate_metric: 'sold', counting: 'delta', below_days: 14, window_days: 7 }, back: { ...STALE, metric: 'returns', window_days: 1 } } } });
    let said = null;
    try { s.poll('odd', t0, { queue: 20 }); } catch (e) { said = e.message; }
    assert.deepEqual([said, s.lines('odd', 'constructor').length], [null, 1], 'D6i: a rule named as something every object inherits opens like any other');
    s.poll('ahead', t0, { queue: 5 });
    s.hourly('ahead', 'queue', t0 + 2 * H, t0 + 4 * H, () => 20);
    s.poll('ahead', t0 + H, { calm: 5 });
    assert.equal(s.state('ahead').metrics_seen.queue, iso(t0), 'D6j: a sample dated after now is not the metric\'s latest');
    assert.deepEqual(s.lines('ahead', 'hot'), [], 'D6k: a sample dated after now is not judged');
    // a state the pass can't read: an episode that is nothing
    fs.writeFileSync(s.statePath('ahead'), JSON.stringify({ ...s.state('ahead'), last_at: iso(t0), episodes: { hot: null } }));
    let threw = null;
    try { s.poll('ahead', t0 + 2 * H, { queue: 5 }); } catch (e) { threw = e.message; }
    assert.deepEqual([threw, s.state('ahead').last_at > iso(t0)], [null, true], 'D6l: a pass that throws as a whole fails no poll, whose own state is saved');
    fs.writeFileSync(s.statePath('ahead'), JSON.stringify({ ...s.state('ahead'), episodes: { hot: null } }));
    assert.match(F.run(F.old, ['sensor', 'poll', '--name', 'ahead'], { ...SUP, DEVTEAM_TEST_WATCH_NOW: iso(t0 + 2 * H) }).err, /its watch rules stopped: TypeError$/m, 'D6t: its warning names the error\'s type only');
    s.hourly('tail', 'queue', t0 - 2 * H, t0, () => 20);
    s.poll('tail', t0);
    assert.deepEqual(s.states('tail', 'hot'), ['open'], 'D6m: a stream\'s rules are judged too');
    // the shop's open line by hand: another id and sensor, and not the sensor's own
    const log = path.join(F.old, 'docs/devteam/run/log');
    const [file, raw] = fs.readdirSync(log).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(log, f), 'utf8').split('\n').filter((l) => l.includes(`"${open.id}"`) && l.includes('"metric-anomaly"')).map((l) => [f, l]))[0];
    const { detector, ...hand } = JSON.parse(raw);
    assert.equal(detector, 'sensor', 'D6: the line copied is the sensor\'s own');
    fs.appendFileSync(path.join(log, file), `${JSON.stringify({ ...hand, id: open.id.replace(/\d{9}(?=-)/, '000000001'), source: 'posed', source_key: `watch:posed:hot:${iso(t0)}`, concerns: ['sensor:posed/queue'] })}\n`);
    assert.equal(s.lines('posed', 'hot').length, 1, 'D6: the hand-written line is in the log');
    s.poll('posed', t0 + H, { queue: 20 });
    assert.deepEqual(s.lines('posed', 'hot').filter((o) => o.detector === 'sensor').map((o) => o.episode.state), ['open'], 'D6n: a hand-written line is no episode: the rule opens its own');
    assert.deepEqual(s.rule('posed', 'none').history, { n: 0, m: 1, unit: 'samples' }, 'D6o: a rule with no look-back waits for its first sample');
    // 100 in stock, 24 sold a day for four days
    s.hourly('shelf', 'stock', t0 - 4 * DAY, t0, () => 100);
    s.hourly('shelf', 'sold', t0 - 4 * DAY, t0, () => 1);
    s.poll('shelf', t0, { spend: 20, stock: 100, sold: 1 });
    assert.deepEqual(s.lines('shelf', 'spent').map((o) => [o.episode.state, o.severity]), [['open', 3]], 'D6p: a rule with no severity of its own takes its kind\'s: a budget 3');
    assert.deepEqual(s.states('shelf', 'out'), ['open'], 'D6q: a runway is judged with its rate metric\'s samples too');
    assert.deepEqual(s.rule('shelf', 'back').history, { n: 24, m: 24, unit: 'h' }, 'D6r: hours heard before the window a rule looks back over are not counted');
    s.poll('shelf', t0 + DAY, { spend: 20 });
    assert.deepEqual(s.lines('shelf', 'spent').map((o) => [o.episode.state, o.severity]), [['open', 3], ['update', 3]], 'D6s: and a budget\'s update is severity 3 too');
  } finally { F.done(); }
});

test('D7 the rules past the 2 s budget wait, are judged first at the next poll, and status counts them', () => {
  const F = fleetFixture('detector-budget');
  try {
    const names = ['r1', 'r2', 'r3', 'r4'];
    const s = detectorFixture(F, { shop: { revenue: false, watch: Object.fromEntries(names.map((n) => [n, { ...HIGH, metric: n }])) }, two: { revenue: false, watch: { r1: { ...HIGH, metric: 'r1' }, r2: { ...HIGH, metric: 'r2' } } }, timed: { revenue: false, watch: Object.fromEntries(names.map((n) => [n, { ...HIGH, metric: n }])) } });
    const t0 = midnight(3) + 10 * H;
    const opened = () => names.filter((n) => s.lines('shop', n).length > 0);
    const slow = { env: { DEVTEAM_TEST_WATCH_EVAL_MS: '800' } };
    const all = Object.fromEntries(names.map((n) => [n, 20]));
    s.poll('shop', t0, all, slow);
    assert.deepEqual(opened(), ['r1', 'r2', 'r3'], 'D7a: three evaluations of 800 ms pass 2 s: the fourth rule is not judged');
    assert.equal(s.status('shop').watch_left_over, 1, 'D7b: status says one was left over');
    assert.equal(s.rule('shop', 'r4').reason, 'not judged yet', 'D7c: and the left over rule has not been judged');
    assert.ok(!('history' in s.rule('shop', 'r4')), 'D7g: so it has no n of m yet');
    s.poll('shop', t0 + H, all, slow);
    assert.deepEqual(opened(), names, 'D7d: the next poll judges it');
    assert.deepEqual(s.state('shop').watch_left_over, ['r3'], 'D7e: first: the last in settings order is left over instead');
    // both sensors in one process, one evaluation past the whole budget
    s.poll('two', t0 + 2 * H, { r1: 20, r2: 20 }, { args: [], env: { DEVTEAM_TEST_WATCH_EVAL_MS: '2500' } });
    assert.deepEqual([s.state('shop').watch_left_over.length, s.state('two').watch_left_over.length], [3, 1], 'D7f: each sensor of a poll judges at least one rule');
    // no cost given: what the clock measures, here one that moves 800 ms on at every reading. A process of
    // its own: the fixture's is already started, so it reads no NODE_OPTIONS
    fs.writeFileSync(path.join(F.base, 'timed-mode'), names.map((name) => JSON.stringify({ kind: 'metric', name, value: 20, at: iso(t0) })).join('\n'));
    const clock = "const now = performance.now.bind(performance); let ahead = 0; Object.defineProperty(performance, 'now', { configurable: true, value: () => now() + (ahead += 800) });";
    const p = spawnSync(process.execPath, [path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'sensor', 'poll', '--name', 'timed'], { cwd: F.old, env: { ...F.env({ ...SUP, DEVTEAM_TEST_WATCH_NOW: iso(t0) }), NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(clock)}` }, encoding: 'utf8' });
    assert.equal(p.status, 0, `D7: the timed poll: ${p.stderr}`);
    assert.equal(s.state('timed').watch_left_over.length, 1, 'D7h: the time an evaluation takes is what it costs');
    // a rule left over, then gone from settings
    assert.ok(s.state('shop').watch_left_over.includes('r4'), 'D7: r4 is left over');
    s.settings({ shop: { revenue: false, watch: { r1: { ...HIGH, metric: 'r1' } } } });
    s.poll('shop', t0 + 3 * H, { r1: 5 });
    assert.deepEqual([s.state('shop').watch_left_over, s.rule('shop', 'r1').state], [[], 'clear'], 'D7i: a left over rule gone from settings stops no other');
  } finally { F.done(); }
});

test('D8 what a revenue sensor holds never reaches the log: not the next day, not at its close, not in an error', () => {
  const F = fleetFixture('detector-held-life');
  try {
    const watch = { hot: HIGH, gone: HIGH, 'no-orders': STALE };
    const s = detectorFixture(F, { till: { watch } });
    const t0 = midnight(12) + 10 * H;
    quietOrders(s, 'till', t0);
    s.poll('till', t0, { queue: 4343, orders: 0 });
    assert.deepEqual(Object.keys(s.state('till').held).sort(), ['gone', 'hot', 'no-orders'], 'D8: three rules held');
    s.hourly('till', 'orders', t0 + H, t0 + DAY, () => 0);
    s.poll('till', t0 + DAY, { queue: 4343, orders: 0 }, { env: { DEVTEAM_TEST_WATCH_THROW: 'gone' } });
    assert.deepEqual(s.told('till').filter((o) => o.episode), [], 'D8a: firing on the next UTC day writes nothing');
    const heldError = s.state('till').held_errors?.gone;
    assert.deepEqual([s.observations().filter((o) => o.kind === 'watch-error'), !!heldError?.line && !/a test rule that throws/.test(JSON.stringify(heldError))], [[], true], `D8b: its watch-error is held, not written, and carries no error text: ${JSON.stringify(heldError)}`);
    assert.equal(s.rule('till', 'gone').reason, 'its evaluation failed: Error', 'D8h: nor does its status');
    s.settings({ till: { watch: { hot: HIGH, 'no-orders': STALE } } });
    s.poll('till', t0 + DAY + H, { queue: 5 });
    assert.deepEqual([s.told('till').filter((o) => o.episode), s.state('till').held.gone], [[], undefined], 'D8c: its rule removed: nothing written, nothing held any more');
    assert.equal(s.state('till').held_errors?.gone, undefined, 'D8g: its held watch-error goes with its rule');
    s.poll('till', t0 + DAY + 2 * H, { queue: 5 });
    assert.deepEqual([s.told('till').filter((o) => o.episode), s.state('till').held.hot], [[], undefined], 'D8d: clear again: nothing written, nothing held any more');
    s.poll('till', t0 + 2 * DAY, {});
    s.poll('till', t0 + 9 * DAY, {});
    assert.deepEqual([s.told('till').filter((o) => o.episode), s.state('till').held], [[], {}], 'D8e: 7 days without data: nothing written, nothing held any more');
  } finally { F.done(); }
});

test('D9 a gate that refuses for a while loses no line: the update and the close are written later, a held open opens then', () => {
  const F = fleetFixture('detector-gate');
  try {
    const hot = { ...HIGH, severity: 4 };
    const s = detectorFixture(F, { till: { watch: { hot } }, late: { watch: { hot } }, err: { watch: { hot } }, away: { watch: { hot } }, gone: { watch: { hot } }, oops: { watch: { hot } }, many: { watch: { hot: { ...hot, clear_hours: 0 } } }, well: { watch: { hot } }, stuck: { watch: { hot } }, set: { watch: { hot } }, pair: { watch: { slow: { ...HIGH, metric: 'load' }, hot } } });
    const gh = s.ghSays;
    const t0 = midnight(8) + 10 * H, d1 = t0 + DAY;
    s.poll('till', t0, { queue: 20 }, gh('PRIVATE'));
    assert.deepEqual(s.states('till', 'hot'), ['open'], 'D9: the repo private, the episode opens');
    // gh fails at the daily update, then at the close
    s.poll('till', d1, { queue: 20 }, gh(null));
    assert.deepEqual([s.states('till', 'hot'), s.rule('till', 'hot').state], [['open'], 'held'], 'D9a: the gate refuses the update: not written, the rule held');
    s.poll('till', d1 + 2 * H, { queue: 20 }, gh('PRIVATE'));
    assert.deepEqual(s.states('till', 'hot'), ['open', 'update'], 'D9b: written once the gate allows it, the same day');
    s.poll('till', d1 + 3 * H, { queue: 5 }, gh('PRIVATE'));
    s.poll('till', d1 + 4 * H, { queue: 5 }, gh(null));
    assert.deepEqual(s.states('till', 'hot'), ['open', 'update'], 'D9c: the gate refuses the close: not written');
    s.poll('till', d1 + 5 * H, { queue: 20 }, gh(null));
    assert.deepEqual([s.states('till', 'hot'), s.rule('till', 'hot').state, s.state('till').held.hot?.episode?.state], [['open', 'update'], 'held', 'close'], 'D9l: a firing while its close is held shows held, writes nothing and keeps the close');
    s.poll('till', d1 + 6 * H, { queue: 5 }, gh('PRIVATE'));
    assert.deepEqual(s.states('till', 'hot'), ['open', 'update', 'close'], 'D9d: the close is written once the gate allows it');
    const r = s.poll('till', d1 + 3 * DAY, { queue: 20 }, gh('PRIVATE'));
    assert.deepEqual([s.states('till', 'hot').at(-1), r.alerts.length], ['open', 1], 'D9e: a later firing is a new episode, with its alert');
    // held half an hour before midnight, the gate open just after it
    const night = midnight(6);
    s.poll('late', night - 0.5 * H, { queue: 20 }, gh(null));
    s.poll('late', night + 0.1 * H, { queue: 20 }, gh('PRIVATE'));
    assert.deepEqual(s.states('late', 'hot'), [], 'D9f: an episode with no open line writes no update on the new day');
    const l = s.poll('late', night + H, { queue: 20 }, gh('PRIVATE'));
    const [open] = s.lines('late', 'hot');
    assert.deepEqual([s.states('late', 'hot'), open?.episode.count, open?.episode.opened_at, l.alerts.length], [['open'], 1, iso(night + H), 1], 'D9g: it opens when the gate, asked an hour on, allows it');
    // three held episodes in one day, then the repo is private
    const m0 = midnight(5) + 8 * H;
    for (let i = 0; i < 9; i++) s.poll('many', m0 + i * H, { queue: i % 3 ? 5 : 20 }, gh(null));
    s.poll('many', m0 + 10 * H, { queue: 20 }, gh('PRIVATE'));
    assert.deepEqual(s.states('many', 'hot'), ['open'], 'D9h: held opens, never written, do not use up the day\'s 3');
    // the close refused, and then its rule fails
    const e0 = midnight(4) + 8 * H;
    s.poll('err', e0, { queue: 20 }, gh('PRIVATE'));
    s.poll('err', e0 + H, { queue: 5 }, gh('PRIVATE'));
    s.poll('err', e0 + 2 * H, { queue: 5 }, gh(null));
    const bad = gh('PRIVATE');
    s.poll('err', e0 + 4 * H, { queue: 5 }, { env: { ...bad.env, DEVTEAM_TEST_WATCH_THROW: 'hot' } });
    assert.deepEqual(s.states('err', 'hot'), ['open', 'close'], 'D9i: a close that is due is written though its rule now fails');
    // a refused close held here, while the episode fired again on another machine
    s.poll('away', e0, { queue: 20 }, gh('PRIVATE'));
    const opened = fs.readFileSync(s.statePath('away'), 'utf8');
    s.poll('away', e0 + H, { queue: 5 }, gh('PRIVATE'));
    s.poll('away', e0 + 2 * H, { queue: 5 }, gh(null));
    const due = fs.readFileSync(s.statePath('away'), 'utf8');
    assert.ok(json(due).episodes.hot.closing, 'D9: the close is held');
    fs.writeFileSync(s.statePath('away'), opened);
    s.age(DAY);
    s.poll('away', e0 + DAY, { queue: 20 }, gh('PRIVATE'));
    fs.writeFileSync(s.statePath('away'), due);
    s.poll('away', e0 + DAY + H, { queue: 20 }, gh('PRIVATE'));
    assert.deepEqual(s.states('away', 'hot'), ['open', 'update'], 'D9j: a close held from before a firing the state missed is not written');
    assert.equal(s.state('away').held.hot, undefined, 'D9q: nor kept as held');
    // the rule leaves settings while the gate refuses: written to the file, since settings() pushes
    s.poll('gone', e0, { queue: 20 }, gh('PRIVATE'));
    const sf = path.join(F.old, 'docs/devteam/project/settings.md');
    const unwatch = (name) => {
      const text = fs.readFileSync(sf, 'utf8');
      const at = text.indexOf(`"${name}":`), was = `"watch":{"hot":${JSON.stringify(hot)}}`, i = text.indexOf(was, at);
      assert.ok(at > 0 && i > at, `D9: the ${name} sensor's rule is in the settings file`);
      fs.writeFileSync(sf, text.slice(0, i) + '"watch":{}' + text.slice(i + was.length));
    };
    unwatch('gone');
    s.poll('gone', e0 + H, { queue: 20 }, gh(null));
    assert.deepEqual([s.states('gone', 'hot'), !!s.state('gone').episodes.hot?.closing], [['open'], true], 'D9k: a rule removed while the gate refuses: its close is held, not written');
    assert.equal(s.state('gone').held.hot?.episode?.state, 'close', 'D9r: and the held line stays in the state');
    s.poll('gone', e0 + 3 * H, { queue: 20 }, gh('PRIVATE'));
    assert.deepEqual(s.lines('gone', 'hot').map((o) => o.episode.reason ?? o.episode.state), ['open', 'rule removed'], 'D9k: written once the gate allows it');
    // clear again, its close refused; then the rule leaves settings, or fails for 7 days: the close still says clear
    for (const n of ['well', 'stuck']) {
      s.poll(n, t0, { queue: 20 }, gh('PRIVATE'));
      s.poll(n, t0 + H, { queue: 5 }, gh('PRIVATE'));
      s.poll(n, t0 + 2 * H, { queue: 5 }, gh(null));
    }
    unwatch('well');
    s.poll('well', t0 + 3.5 * H, { queue: 5 }, gh(null));
    assert.deepEqual(s.states('well', 'hot'), ['open'], 'D9z: a held close whose rule was removed is not written while the gate refuses');
    s.poll('well', t0 + 5 * H, { queue: 5 }, gh('PRIVATE'));
    const ends = (n) => s.lines(n, 'hot').map((o) => o.episode.reason ?? o.episode.state);
    assert.deepEqual(ends('well'), ['open', 'close'], 'D9s: a recovery\'s held close is written as it was, its rule removed since');
    for (const h of [4, 7 * 24 + 4]) s.poll('stuck', t0 + h * H, { queue: 5 }, { env: { ...gh(null).env, DEVTEAM_TEST_WATCH_THROW: 'hot' } });
    s.poll('stuck', t0 + (7 * 24 + 6) * H, { queue: 5 }, gh('PRIVATE'));
    assert.deepEqual(ends('stuck'), ['open', 'close'], 'D9t: and as it was when its rule failed for 7 days since');
    // refused with the clock two days ahead, then the clock put right
    s.poll('set', t0 + 2 * DAY, { queue: 20 }, gh(null));
    const before = gh.asked();
    s.poll('set', t0, { queue: 20 }, gh(null));
    assert.equal(gh.asked(), before + 1, 'D9u: a refusal dated ahead of the clock does not keep the gate from being asked');
    s.poll('set', t0 + 0.5 * H, { queue: 20 }, gh(null));
    assert.equal(gh.asked(), before + 1, 'D9v: and the hour runs from that asking');
    // two rules of one sensor: each one's hour runs from its own refusal, and ends once the gate allows its line
    const p0 = midnight(5) + 10 * H, n0 = midnight(3);
    s.poll('pair', p0, { load: 5, queue: 20 }, gh(null));
    s.poll('pair', p0 + 0.5 * H, { load: 20, queue: 20 }, gh(null));
    const first = s.poll('pair', p0 + H, { load: 5, queue: 20 }, gh('PRIVATE'));
    assert.deepEqual([s.states('pair', 'hot'), first.alerts.length], [['open'], 1], 'D9w: a refusal of another rule\'s line does not move this one\'s hour: it opens, with its alert');
    s.poll('pair', n0 - 0.5 * H, { load: 5, queue: 20 }, gh(null));
    s.poll('pair', n0 - 0.25 * H, { load: 20, queue: 20 }, gh('PRIVATE'));
    s.poll('pair', n0 + H / 6, { load: 5, queue: 20 }, gh('PRIVATE'));
    assert.deepEqual(s.lines('pair', 'hot').map((o) => o.episode.count), [1, 2, 3], 'D9x: a refusal from before the gate allowed a line holds back no later one');
    // a revenue sensor's rule throws while the gate refuses
    const o0 = midnight(3) + 8 * H, refused = gh(null);
    s.poll('oops', o0, { queue: 5 }, { env: { ...refused.env, DEVTEAM_TEST_WATCH_THROW: 'hot' } });
    const errorsOf = () => s.observations().filter((o) => o.kind === 'watch-error' && o.source === 'oops');
    assert.deepEqual([errorsOf(), !!s.state('oops').held_errors?.hot], [[], true], 'D9m: a watch-error the gate refuses is held, not written');
    const asked = gh.asked();
    s.poll('oops', o0 + 0.5 * H, { queue: 5 }, gh('PRIVATE'));
    assert.deepEqual([errorsOf(), !!s.state('oops').held_errors?.hot, gh.asked()], [[], true, asked], 'D9p: within the hour the gate is not asked again for a held watch-error');
    s.poll('oops', o0 + 1 * H, { queue: 5 }, gh(null));
    assert.deepEqual([errorsOf(), !!s.state('oops').held_errors?.hot], [[], true], 'D9o: an hour on, the gate still refusing: held, not written');
    s.poll('oops', o0 + 2 * H, { queue: 5 }, gh('PRIVATE'));
    assert.deepEqual([errorsOf().length, s.state('oops').held_errors?.hot], [1, undefined], 'D9m: written once the gate allows it');
    assert.deepEqual([errorsOf()[0].domain, /\(Error\)/.test(errorsOf()[0].detail)], ['business', true], 'D9n: a revenue sensor\'s watch-error says business and names the error\'s type only');
  } finally { F.done(); }
});

test('D10 a time kept from a clock that was ahead, or has moved back, holds back no close, no alert and no question to the gate', () => {
  const F = fleetFixture('detector-clock');
  try {
    const hot = { ...HIGH, severity: 4 }, quick = { ...hot, clear_hours: 0 };
    const one = (w) => ({ revenue: false, watch: { hot: w } });
    const s = detectorFixture(F, { clear: one(hot), evals: one(quick), back: one(hot), fails: one(hot), failsback: one(hot), opened: one(quick), days: one(hot), cap: one(quick), behind: one(hot), month: one(quick), monthup: one(quick), err: { watch: { hot } }, often: { watch: { hot } } });
    const t0 = midnight(14) + 10 * H, ahead = 3 * DAY;
    const bad = { env: { DEVTEAM_TEST_WATCH_THROW: 'hot' } };
    // each poll [at, value], or [at, null] for one whose rule fails
    const polls = (name, list) => list.map(([at, v]) => s.poll(name, at, { queue: v ?? 20 }, v === null ? bad : {}).alerts.length).reduce((a, b) => a + b, 0);
    const ends = (name) => s.lines(name, 'hot').map((o) => o.episode.reason ?? o.episode.state);
    // clear_since: one clear poll three days ahead (final-2b F1), then the clock put right
    let alerts = polls('clear', [[t0, 20], [t0 + ahead, 5], [t0 + H, 5], [t0 + 2 * H, 5]]);
    assert.deepEqual(ends('clear'), ['open', 'close'], 'D10a: a clear time dated ahead starts over: the episode closes an hour after the clock is right');
    alerts += polls('clear', [[t0 + DAY, 20]]);
    assert.deepEqual([ends('clear'), alerts], [['open', 'close', 'open'], 2], 'D10b: and the next incident opens, with its alert');
    polls('evals', [[t0, 20], [t0 + ahead, 5], [t0 + H, 5]]);
    assert.deepEqual(ends('evals'), ['open'], 'D10c: the count of clear evaluations starts over with it');
    // the same by half an hour, as a clock step back
    polls('back', [[t0, 20], [t0 + H, 5], [t0 + 0.5 * H, 5], [t0 + 1.5 * H, 5]]);
    assert.deepEqual(ends('back'), ['open', 'close'], 'D10d: a clock moved back half an hour holds no close back');
    // insufficient_since: one failing poll ten days ahead, or half an hour
    polls('fails', [[t0, 20], [t0 + 10 * DAY, null], [t0 + H, null], [t0 + 7 * DAY + H, null]]);
    assert.deepEqual(ends('fails'), ['open', 'no data'], 'D10e: a no-data time dated ahead starts over: 7 days on the right clock close the episode');
    polls('failsback', [[t0, 20], [t0 + H, null], [t0 + 0.5 * H, null], [t0 + 7 * DAY + 0.5 * H, null]]);
    assert.deepEqual(ends('failsback'), ['open', 'no data'], 'D10f: and so after a clock moved back half an hour');
    // opened_at: opened ahead, closed on the right clock
    alerts = polls('opened', [[t0 + ahead, 20], [t0, 5], [t0 + H, 5], [t0 + 2 * H, 20]]);
    assert.deepEqual([ends('opened'), alerts], [['open', 'close', 'open'], 2], 'D10g: an episode opened ahead closes, and the next one alerts');
    assert.match(s.lines('opened', 'hot')[1].detail, /: clear again after 0 h \(/, 'D10h: its close says 0 h, not fewer');
    // day and line_day: an update three days ahead
    polls('days', [[t0, 20], [t0 + ahead, 20], [t0 + DAY, 20], [t0 + ahead + H, 20], [t0 + ahead + DAY, 20]]);
    assert.deepEqual(s.lines('days', 'hot').map((o) => o.episode.count), [1, 2, 3], 'D10i: an update dated ahead is that day\'s one: the next comes the day after it');
    // the cap: three episodes three days ahead, the third still open when the clock is put right
    const m = (n) => n * 60000;
    alerts = polls('cap', [...[20, 5, 5, 20, 5, 5, 20].map((v, k) => [t0 + ahead + m(k), v]), [t0, 5], [t0 + m(1), 5]]);
    assert.deepEqual([ends('cap').slice(4), alerts], [['open', 'close'], 3], 'D10j: the third episode of a day ahead closes on the right clock');
    assert.deepEqual([polls('cap', [[t0 + m(2), 20]]), ends('cap').length], [1, 7], 'D10k: and uses up none of today\'s 3: the next incident opens, with its alert');
    // the clock three days behind, then put right
    alerts = polls('behind', [[t0 - ahead, 20], [t0 - ahead + m(1), 5], [t0, 5], [t0 + H, 20]]);
    assert.deepEqual([ends('behind'), alerts], [['open', 'close', 'open'], 2], 'D10l: a time from a clock behind closes the episode early, and the next incident still alerts');
    // the clock ahead past a month's end: the open goes to the next month's log file, dated there, and what
    // follows it on the right clock to this month's, dated before it
    const nextMonth = (name) => {
      const [open] = s.lines(name, 'hot'), logs = path.join(F.old, 'docs/devteam/run/log');
      const from = fs.readdirSync(logs).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(logs, f)).find((f) => fs.readFileSync(f, 'utf8').includes(`"${open.id}"`));
      const rows = fs.readFileSync(from, 'utf8').split('\n'), row = rows.find((l) => l.includes(`"id":"${open.id}"`));
      const at = iso(Date.now() + 40 * DAY);
      fs.writeFileSync(from, rows.filter((l) => l !== row).join('\n'));
      fs.appendFileSync(path.join(logs, `supervisor-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ ...JSON.parse(row), at })}\n`);
    };
    const tally = (name) => ['open', 'update', 'close'].map((x) => s.states(name, 'hot').filter((y) => y === x).length);
    polls('month', [[t0, 20]]);
    nextMonth('month');
    polls('month', [1, 2, 3, 4].map((k) => [t0 + m(k), 5]));
    assert.deepEqual(tally('month'), [1, 0, 1], 'D10o: a close dated before its open in the log ends the episode, once');
    assert.deepEqual([polls('month', [[t0 + m(5), 20], [t0 + m(6), 20]]), tally('month')], [1, [2, 0, 1]], 'D10p: the next incident opens once, with its alert');
    polls('monthup', [[t0, 20]]);
    nextMonth('monthup');
    polls('monthup', [[t0 + DAY, 20], [t0 + DAY + m(1), 20], [t0 + 2 * DAY, 20], [t0 + 2 * DAY + m(1), 5], [t0 + 2 * DAY + m(2), 5]]);
    assert.deepEqual(tally('monthup'), [1, 2, 1], 'D10q: after an update dated before its open, the next day still has its own, and the episode closes');
    // a held watch-error, its day and the gate's time from two days ahead
    const gh = s.ghSays, lost = gh(null).env, fail = (env) => ({ env: { ...env, DEVTEAM_TEST_WATCH_THROW: 'hot' } });
    s.poll('err', t0 + 2 * DAY, { queue: 5 }, fail(lost));
    s.poll('err', t0, { queue: 5 }, fail(lost));
    s.poll('err', t0 + 2 * H, { queue: 5 }, fail(gh('PRIVATE').env));
    const keys = s.observations().filter((o) => o.kind === 'watch-error' && o.source === 'err').map((o) => o.source_key);
    assert.deepEqual(keys, [`watch-error:err:hot:${iso(t0).slice(0, 10)}`], 'D10m: a held watch-error takes the latest failure\'s day, and is written once');
    const before = gh.asked();
    for (const k of [0, 10, 20, 30]) s.poll('often', t0 + m(k), { queue: 5 }, fail(gh(null).env));
    assert.equal(gh.asked(), before + 1, 'D10n: a rule that fails at every poll asks a refusing gate once an hour');
  } finally { F.done(); }
});
