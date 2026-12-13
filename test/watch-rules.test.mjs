// kit-1333: the arithmetic of watch rules (watch-rule@1) and the series reader (series@1):
// seriesSamples, seriesCoverage and watchEval, from devteam.mjs. They run in a copy of the kit whose
// dispatch calls them (a probe), in a folder of the test's own with no project and no tmux: the calls
// and their samples go in a file, the results come back as one JSON list. Each test names its checks
// (W1…) in kit-1333's acceptance table.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'devteam');
const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'watch');
const M = 60000, H = 3600000, D = 86400000;
const iso = (t) => new Date(t).toISOString();

let base, PROBE, RUN, n = 0;
before(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-watch-rules-'));
  const root = path.join(base, 'p');
  fs.mkdirSync(path.join(root, 'docs/devteam/scripts'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: root });
  fs.cpSync(path.join(KIT, 'schema'), path.join(root, 'docs/devteam/schema'), { recursive: true });
  const src = fs.readFileSync(path.join(KIT, 'scripts/devteam.mjs'), 'utf8');
  const a = src.indexOf('/* dispatch start */');
  const b = src.indexOf('/* dispatch end */');
  assert.ok(a > 0 && b > a, 'the dispatch region in devteam.mjs');
  // WATCH_PROBE: a file { shared, calls }, calls a list of [fn, ...args] (an arg { $shared: name } is
  // shared[name], sent once); the probe prints their results, in order, as one JSON list.
  // timed judges each [rule, samples, now, coverage] and says how long they took together, by its own
  // clock; judged, timed and sealed take the coverage of every sample given, every 5 minutes unless said;
  // sealed judges one with every file read and the clock made to throw; tried catches a throw.
  const probe = [
    '{',
    '  const { shared, calls } = JSON.parse(fs.readFileSync(process.env.WATCH_PROBE, "utf8"));',
    '  const arg = (a) => (a && typeof a === "object" && typeof a.$shared === "string" ? shared[a.$shared] : a);',
    '  const cover = (samples, now, every) => seriesCoverage(Array.isArray(samples) ? samples : Object.values(samples).flat(), { every_minutes: every, now });',
    '  const fns = {',
    '    seriesSamples: (...x) => seriesSamples(...x), seriesCoverage: (...x) => seriesCoverage(...x), watchEval: (...x) => watchEval(...x),',
    '    tried: (fn, ...x) => { try { return { ok: fns[fn](...x) }; } catch (e) { return { threw: e.message }; } },',
    '    judged: (rule, samples, now, every = 5) => watchEval(rule, samples, now, cover(samples, now, every)),',
    '    timed: (rules, samples, now, every = 5) => { const t0 = performance.now(); const cov = cover(samples, now, every); const states = rules.map((r) => watchEval(r, samples, now, cov).state); return { ms: performance.now() - t0, states }; },',
    '    sealed: (rule, samples, now, every = 5) => {',
    '      const cov = cover(samples, now, every);',
    '      const RealDate = Date, saved = {};',
    '      for (const k of ["readFileSync", "openSync", "readSync", "existsSync", "statSync", "readdirSync"]) { saved[k] = fs[k]; fs[k] = () => { throw new Error(`read a file (fs.${k})`); }; }',
    '      globalThis.Date = class extends RealDate { constructor(...a) { if (!a.length) throw new Error("read the clock (new Date())"); super(...a); } static now() { throw new Error("read the clock (Date.now)"); } };',
    '      try { return { ok: watchEval(rule, samples, now, cov) }; } catch (e) { return { threw: e.message }; } finally { globalThis.Date = RealDate; Object.assign(fs, saved); }',
    '    },',
    '  };',
    '  out(JSON.stringify(calls.map(([fn, ...args]) => fns[fn](...args.map(arg)))));',
    '}',
  ].join('\n');
  PROBE = path.join(root, 'docs/devteam/scripts/watch-probe.mjs');
  fs.writeFileSync(PROBE, `${src.slice(0, a)}/* dispatch start */\n${probe}\n${src.slice(b)}`);
  RUN = path.join(root, 'run');
  fs.mkdirSync(RUN);
});
after(() => { if (base) fs.rmSync(base, { recursive: true, force: true }); });

// one probe process over calls: their results, in order
const probe = (calls, shared = {}) => {
  const file = path.join(base, `calls-${++n}.json`);
  fs.writeFileSync(file, JSON.stringify({ shared, calls }));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && k !== 'TMUX'));
  const r = spawnSync(process.execPath, [PROBE], { cwd: path.dirname(PROBE), env: { ...env, HOME: base, DEVTEAM_RUN: RUN, WATCH_PROBE: file }, encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL' });
  assert.equal(r.status, 0, `the probe ran: ${r.stderr}`);
  return JSON.parse(r.stdout);
};
const evals = (...calls) => probe(calls.map((c) => ['watchEval', ...c]));
// each [rule, samples, now, every_minutes?] judged over the coverage of its samples
const judge = (...calls) => probe(calls.map((c) => ['judged', ...c]));

// samples every `step` from `from` to `to` (both in), value f(t), as seriesSamples gives them
const ticks = (from, to, f, step = 5 * M) => { const out = []; for (let t = from; t <= to; t += step) out.push({ t, value: f(t), unit: null }); return out; };

test('W1 seriesSamples: one metric of a samples file, oldest first; [] for a metric never printed or a sensor with none', () => {
  fs.mkdirSync(path.join(RUN, 'sensors/shop'), { recursive: true });
  fs.copyFileSync(path.join(FIXTURES, 'samples.jsonl'), path.join(RUN, 'sensors/shop/samples.jsonl'));
  const at = (s) => Date.parse(s);
  const [orders, since, never, none, record] = probe([
    ['seriesSamples', 'sensor:shop/orders'], ['seriesSamples', 'sensor:shop/orders', { since: at('2026-11-10T00:05:00Z') }],
    ['seriesSamples', 'sensor:shop/refunds'], ['seriesSamples', 'sensor:nosuch/orders'], ['tried', 'seriesSamples', 'record:lead/count'],
  ]);
  assert.deepEqual(orders, [
    { t: at('2026-11-10T00:00:00Z'), value: 1, unit: 'orders' },
    { t: at('2026-11-10T00:10:00Z'), value: 2, unit: 'orders' },
    { t: at('2026-11-10T00:20:00Z'), value: 0, unit: null },
  ], 'W1: only orders rows with a number value and a time, oldest first');
  assert.deepEqual(since.map((s) => s.value), [2, 0], 'W1: since leaves out the earlier samples');
  assert.deepEqual(never, [], 'W1: a metric never printed gives []');
  assert.deepEqual(none, [], 'W1: a sensor with no samples gives []');
  assert.match(record.threw, /record series come with typed records/, 'W1: a record: ref throws');
});

test('W2 seriesCoverage: a gap longer than 2 x every_minutes, and the time since a sample that old, are not covered', () => {
  const t0 = Date.parse('2026-11-10T00:00:00Z');
  // every 5 minutes to 00:30, then a 10-minute gap (covered), then an 11-minute gap (not), then on to 01:00
  const s = [...ticks(t0, t0 + 30 * M, () => 1), { t: t0 + 40 * M, value: 1 }, ...ticks(t0 + 51 * M, t0 + 60 * M, () => 1, 3 * M)];
  const [near, far] = probe([['seriesCoverage', s, { every_minutes: 5, now: t0 + 70 * M }], ['seriesCoverage', s, { every_minutes: 5, now: t0 + 71 * M }]]);
  assert.deepEqual(near.spans, [[t0, t0 + 40 * M], [t0 + 51 * M, t0 + 70 * M]], 'W2: the 11-minute gap is not covered; 10 minutes since the last sample is');
  assert.deepEqual(far.spans, [[t0, t0 + 40 * M], [t0 + 51 * M, t0 + 60 * M]], 'W2: 11 minutes since the last sample is not covered');
  assert.equal(near.last, t0 + 60 * M);
  // an element that isn't a sample (null) is left out, as one with no finite t is
  const [holed] = probe([['tried', 'seriesCoverage', [null, ...s], { every_minutes: 5, now: t0 + 70 * M }]]);
  assert.deepEqual(holed.ok?.spans, near.spans, `W2: a null element is left out: ${holed.threw}`);
});

// stale: one order about every 9.2 h (2.6 a day) on a 5-minute grid for 30 days up to 48 h before NOW,
// then none; never on the tick at 00:00, so a running total that resets then loses none (W4)
const NOW = Date.parse('2026-11-16T12:00:00Z');
const orderTimes = (() => {
  const out = [];
  for (let t = NOW - 48 * H; t > NOW - 30 * D; t -= Math.round((24 / 2.6) * 12) * 5 * M) out.unshift(t % D === 0 ? t + 5 * M : t);
  return out;
})();
const ordersDelta = (now, { gapFrom } = {}) => ticks(NOW - 30 * D, now, (t) => (orderTimes.includes(t) ? 1 : 0)).filter((s) => !(gapFrom && s.t > gapFrom));
const ordersTotal = (now) => ticks(NOW - 30 * D, now, (t) => orderTimes.filter((o) => o <= t && Math.floor(o / D) === Math.floor(t / D) && o % D !== 0).length);
const STALE = { metric: 'orders', rule: 'stale', counting: 'delta' };

test('W3 stale: 48 quiet hours fire with the usual interval; 36 clear; 2 events or 40 unheard hours wait', () => {
  const at48 = ordersDelta(NOW), at36 = ordersDelta(NOW - 12 * H);
  const two = ordersDelta(NOW).map((s) => ({ ...s, value: s.t > NOW - 28 * D && orderTimes.slice(-2).includes(s.t) ? 1 : 0 }));
  const unheard = ordersDelta(NOW, { gapFrom: NOW - 40 * H });
  const [fire, clear, few, gap] = judge(
    [STALE, at48, NOW], [STALE, at36, NOW - 12 * H],
    [STALE, two, NOW], [STALE, unheard, NOW],
  );
  const events = orderTimes.filter((t) => t > NOW - 28 * D).length;
  const usual = (28 * 24) / events;
  assert.equal(fire.state, 'fire', `W3: 48 quiet hours fire: ${fire.reason}`);
  assert.equal(fire.projection.text, `usually about 1 every ${Math.round(usual * 10) / 10} h; none for 48 h`, 'W3: the projection names the usual interval');
  assert.ok(Math.abs(fire.expected.value - usual) < 1e-9, 'W3: expected is the usual interval in hours');
  assert.equal(fire.value, 48);
  assert.equal(clear.state, 'clear', `W3: 36 quiet hours clear: ${clear.reason}`);
  assert.equal(few.state, 'insufficient', `W3: 2 events wait: ${few.reason}`);
  assert.match(few.reason, /2 event\(s\) in the window, 3 needed/);
  assert.equal(gap.state, 'insufficient', `W3: 40 unheard hours wait, never fire: ${gap.reason}`);
  assert.match(gap.reason, /not heard for 40 h/);
});

test('W4 stale, counting total: a running total resetting at 00:00 UTC judges as its delta series does', () => {
  const STALE_T = { ...STALE, counting: 'total' };
  const [d48, t48, d36, t36] = judge(
    [STALE, ordersDelta(NOW), NOW], [STALE_T, ordersTotal(NOW), NOW],
    [STALE, ordersDelta(NOW - 12 * H), NOW - 12 * H], [STALE_T, ordersTotal(NOW - 12 * H), NOW - 12 * H],
  );
  assert.ok(ordersTotal(NOW).some((s) => s.value > 1), 'the fixture is a running total');
  assert.equal(t48.state, 'fire');
  assert.deepEqual(t48, d48, 'W4: 48 quiet hours, the same result from a running total');
  assert.equal(t36.state, 'clear');
  assert.deepEqual(t36, d36, 'W4: 36 quiet hours, the same result from a running total');
  // a new UTC day resets the total even when its first sample is not below the day before's last:
  // 1 by 23:50, then 3 by 00:10 (events after midnight), spent per sample, a day's budget
  const reset = [{ t: Date.parse('2026-11-15T23:40:00Z'), value: 0 }, { t: Date.parse('2026-11-15T23:50:00Z'), value: 1 }, { t: Date.parse('2026-11-16T00:10:00Z'), value: 3 }];
  const [day] = evals([{ metric: 'spend_usd', rule: 'budget', cap: 400, period: 'day', cumulative: false, counting: 'total' }, reset, Date.parse('2026-11-16T00:20:00Z'), null]);
  assert.equal(day.value, 3, 'W4: the first total of a UTC day counts from 00:00, though it is not a fall');
});

// hourly values as the rule reads them, for the oracles below
const median = (xs) => { const s = [...xs].sort((a, b) => a - b), k = s.length; return k % 2 ? s[(k - 1) / 2] : (s[k / 2 - 1] + s[k / 2]) / 2; };
const q7 = (s, q) => { const h = (s.length - 1) * q, lo = Math.floor(h); return s[lo] + (h - lo) * (s[Math.min(lo + 1, s.length - 1)] - s[lo]); };
const TOP = NOW - H; // the latest complete hour judged at NOW
// a level every 5 minutes: the hour's value on all 12 samples, from `days` back to NOW
const levels = (days, f) => ticks(NOW - days * D, NOW, (t) => f(Math.floor(t / H) * H));
let seed = 7;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

test('W5 baseline: a count reduces each hour to the sum of its deltas; a level to the median of its samples', () => {
  // 10 days of 5-minute order deltas: hour h's count c(h) as 1s on its first c(h) samples; the last hour 40
  const count = (h) => (h === TOP ? 40 : 3 + (Math.floor(h / H) % 24) % 5);
  const delta = (t) => { const h = Math.floor(t / H) * H, i = (t - h) / (5 * M), c = count(h); return Math.floor(c / 12) + (i < c % 12 ? 1 : 0); };
  const deltas = ticks(NOW - 10 * D, NOW, delta);
  // a level: the hour's 12 samples 1..12 plus an hour's offset, in a shuffled order; median offset + 6.5
  const lv = ticks(NOW - 10 * D, NOW, (t) => { const h = Math.floor(t / H) * H; return (Math.floor(h / H) % 7) + 1 + (((t - h) / (5 * M)) * 5) % 12; });
  const [c, l] = judge(
    [{ metric: 'orders', rule: 'baseline', counting: 'delta' }, deltas, NOW],
    [{ metric: 'depth', rule: 'baseline' }, lv, NOW],
  );
  assert.equal(c.value, 40, 'W5: the last hour of a count is the sum of its 5-minute deltas');
  // the hours before: their deltas summed, the first sample of the series aside (no sample before it)
  const hours = []; for (let h = TOP - 14 * D; h < TOP; h += H) if (h >= NOW - 10 * D) hours.push(h === NOW - 10 * D ? count(h) - delta(h) : count(h));
  assert.equal(c.expected.value, median(hours), 'W5: the normal is the median of the hourly counts');
  assert.equal(l.value, (Math.floor(TOP / H) % 7) + 6.5, 'W5: the last hour of a level is the median of its samples');
});

test('W6 baseline: 5 sigma below an hour-of-week normal fires with expected and range; 10 days use the rolling normal; a constant series waits', () => {
  // 29 days of hourly levels on a weekly wave, with noise; TOP's slot at the wave's top
  const noise = new Map();
  const wave = (h) => { if (!noise.has(h)) noise.set(h, Math.round(rand() * 60) / 10 - 3); return 100 + 50 * Math.sin((2 * Math.PI * ((Math.floor(h / H) - Math.floor(TOP / H) + 42) % 168)) / 168) + noise.get(h); };
  const slot = []; for (let w = 1; w <= 4; w++) for (const d of [-1, 0, 1]) slot.push(wave(TOP - w * 168 * H + d * H));
  const m = median(slot), sigma = 1.4826 * median(slot.map((x) => Math.abs(x - m)));
  const weeks = levels(29, (h) => (h === TOP ? m - 5 * sigma : wave(h)));
  // 10 days: the rolling normal over the hours of the last 14 days it has
  const roll = []; for (let h = NOW - 10 * D; h < TOP; h += H) roll.push(wave(h));
  const s = [...roll].sort((a, b) => a - b), rm = median(roll), rs = (q7(s, 0.75) - q7(s, 0.25)) / 1.349;
  const ten = levels(10, (h) => (h === TOP ? rm - 5 * rs : wave(h)));
  const flat = levels(29, () => 50), dip = levels(29, (h) => (h === TOP ? 10 : 50));
  const B = { metric: 'depth', rule: 'baseline' };
  const [seasonal, rolling, constant, constantDip] = judge([B, weeks, NOW], [B, ten, NOW], [B, flat, NOW], [B, dip, NOW]);
  const close = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} against ${b}`);
  assert.equal(seasonal.state, 'fire', `W6: 5 sigma below its slot fires: ${seasonal.reason}`);
  close(seasonal.expected.value, m, 'W6: expected is the slot median');
  close(seasonal.expected.low, m - 3 * sigma, 'W6: the range is 3 sigma (1.4826 MAD) below');
  close(seasonal.expected.high, m + 3 * sigma, 'W6: and above');
  assert.ok(Math.abs(m - median(roll)) > 10, 'the slot normal is not the rolling one');
  assert.equal(rolling.state, 'fire', `W6: 10 days, 5 sigma below the rolling normal fires: ${rolling.reason}`);
  close(rolling.expected.value, rm, 'W6: 10 days: expected is the rolling median');
  close(rolling.expected.high - rolling.expected.value, 3 * rs, 'W6: 10 days: sigma is IQR / 1.349');
  assert.equal(constant.state, 'insufficient', `W6: a constant series waits: ${constant.reason}`);
  assert.equal(constantDip.state, 'insufficient', `W6: a constant series never fires, even on a drop: ${constantDip.reason}`);
});

test('W7 runway: 36 on hand selling 4 a day fires with about 9 days and the date; a zero rate or under 3 covered days waits', () => {
  const R = { metric: 'units_on_hand', rule: 'runway', rate_metric: 'units_sold', counting: 'delta', below_days: 14 };
  // 15 days every 5 minutes; a unit sold every 6 hours of the last 14 days (56, 4 a day)
  const sold = (zero) => ticks(NOW - 15 * D, NOW, (t) => (!zero && t > NOW - 14 * D && (t - NOW) % (6 * H) === 0 ? 1 : 0));
  const onHand = ticks(NOW - 15 * D, NOW, (t) => (t === NOW ? 36 : 60));
  const both = (zero) => ({ units_on_hand: onHand, units_sold: sold(zero) });
  // 2.5 days heard of a 4-day window: over half heard, under the 3 covered days a rate needs
  const short = { units_on_hand: onHand.filter((s) => s.t > NOW - 2.5 * D), units_sold: sold().filter((s) => s.t > NOW - 2.5 * D) };
  const [fire, clear, zero, young] = judge([R, both(), NOW], [{ ...R, below_days: 5 }, both(), NOW], [R, both(true), NOW], [{ ...R, window_days: 4 }, short, NOW]);
  assert.equal(fire.state, 'fire', `W7: 9 days left, under 14: ${fire.reason}`);
  assert.equal(fire.projection.text, 'runs out in about 9 days (around 2026-11-25)', 'W7: the words and the date');
  assert.equal(fire.projection.at, '2026-11-25T12:00:00.000Z');
  assert.equal(fire.value, 36);
  assert.equal(clear.state, 'clear', 'W7: 9 days left is not under 5');
  assert.equal(zero.state, 'insufficient', `W7: nothing sold waits: ${zero.reason}`);
  assert.equal(young.state, 'insufficient', `W7: under 3 covered days waits: ${young.reason}`);
  assert.match(young.reason, /covered day\(s\), 3 needed/);
  // far off: 4e12 on hand at 4 a day names no date (none past year 9999 can be written) and doesn't throw
  const [far] = probe([['tried', 'judged', R, { units_on_hand: onHand.map((s) => ({ ...s, value: s.t === NOW ? 4e12 : 60 })), units_sold: sold() }, NOW]]);
  assert.equal(far.threw, undefined, `W7: a far runway doesn't throw: ${far.threw}`);
  assert.equal(far.ok.state, 'clear');
  assert.deepEqual(far.ok.projection, { text: 'lasts over 10 years at this rate' }, 'W7: past 10 years, no date');
  // no rate_metric: the on-hand series' own falls per heard day (a restock, a rise, counts for nothing):
  // 42 falling 4 a day, restocked by 50 a week ago, 36 now
  const own = ticks(NOW - 15 * D, NOW, (t) => (t < NOW - 7 * D ? 42 : 92) - (4 * (t - (NOW - 14 * D))) / D);
  const [decline] = judge([{ metric: 'units_on_hand', rule: 'runway', below_days: 14 }, own, NOW]);
  assert.equal(decline.state, 'fire', `W7: its own falls, 4 a day, fire with 36 left: ${decline.reason}`);
  assert.equal(decline.projection.text, 'runs out in about 9 days (around 2026-11-25)', 'W7: the falls make the rate, the restock doesn\'t');
});

test('W8 budget: a month capped at 400 fires on 330 by mid-month, clears 100, clears 1 in its first hour, fires on 320 at any time', () => {
  const B = { metric: 'spend_usd', rule: 'budget', cap: 400 };
  // a running total in the month: samples every 6 hours from the 1st, rising evenly to `end` at MID (16 Nov
  // 00:00, half of November gone)
  const MID = Date.parse('2026-11-16T00:00:00Z'), first5 = Date.parse('2026-11-01T00:05:00Z');
  const month = (end) => [...ticks(first5, MID - 1, (t) => Math.floor((end * (t - first5)) / (MID - first5)), D / 4), { t: MID, value: end }];
  const early = (v) => [10, 20, 30].map((mm, i) => ({ t: Date.parse('2026-11-01T00:00:00Z') + mm * M, value: i === 2 ? v : 0 }));
  const first = Date.parse('2026-11-01T00:40:00Z');
  const [mid330, mid100, mid250, hour1, any320, mid320] = evals(
    [B, month(330), MID, null], [B, month(100), MID, null], [B, month(250), MID, null],
    [B, early(1), first, null], [B, early(320), first, null], [B, month(320), MID, null],
  );
  assert.equal(mid330.state, 'fire', `W8: 330 by mid-month fires: ${mid330.reason}`);
  assert.equal(mid330.projection.value, 660, 'W8: projected 660');
  assert.equal(mid330.projection.text, 'on course for 660 by 2026-12-01 against a cap of 400');
  assert.equal(mid100.state, 'clear', `W8: 100 by mid-month clears: ${mid100.reason}`);
  assert.equal(mid250.state, 'fire', `W8: 250 by mid-month projects 500, past the cap: ${mid250.reason}`);
  assert.equal(hour1.state, 'clear', `W8: 1 in the first hour clears, too early to project: ${hour1.reason}`);
  assert.equal(any320.state, 'fire', `W8: 320 in the first hour fires (warn_at 0.8): ${any320.reason}`);
  assert.equal(mid320.state, 'fire', 'W8: 320 by mid-month fires');
});

test('W9 threshold for 3 fires on the third sample past the bound; change up fires on 3 then 4, holds on 4, clears on 3', () => {
  const t0 = Date.parse('2026-11-10T00:00:00Z');
  const seq = (...vs) => vs.map((value, i) => ({ t: t0 + i * 5 * M, value }));
  const T = { metric: 'q', rule: 'threshold', above: 10, for: 3 };
  const C = { metric: 'q', rule: 'change', direction: 'up' };
  const now = t0 + H;
  const run = [5, 11, 11, 11];
  const states = evals(...run.map((_, i) => [T, seq(...run.slice(0, i + 1)), now, null]), [T, seq(11, 11, 5, 11, 11), now, null]).map((r) => r.state);
  assert.deepEqual(states.slice(0, 4), ['clear', 'clear', 'clear', 'fire'], 'W9: threshold fires only on the third consecutive sample past the bound');
  assert.equal(states[4], 'clear', 'W9: a sample back within the bound restarts the count');
  const [up, held, back, still] = evals([C, seq(3, 4), now, null], [C, seq(3, 4, 4), now, null], [C, seq(3, 4, 3), now, null], [C, seq(3, 3), now, null]);
  assert.equal(up.state, 'fire', 'W9: change up fires on 3 then 4');
  assert.deepEqual(up.expected, { value: 3 });
  assert.equal(held.state, 'fire', 'W9: and stays fire on 4 then 4');
  assert.equal(back.state, 'clear', 'W9: and clears on 4 then 3');
  assert.equal(still.state, 'clear', 'W9: no move clears');
  assert.equal(back.reason, '3: no move up that still holds', 'W9: the clear reason');
  const TO = { metric: 'q', rule: 'change', to: 5 };
  const [reached, left] = evals([TO, seq(3, 5), now, null], [TO, seq(3, 5, 4), now, null]);
  assert.equal(reached.state, 'fire', 'W9: change to 5 fires on reaching 5');
  assert.deepEqual(reached.expected, { value: 3 });
  assert.equal(left.state, 'clear', 'W9: and clears on leaving it');
  // a band: above 10 and below 2; one sample, so a window of no length carries no share heard
  const BAND = { metric: 'q', rule: 'threshold', above: 10, below: 2 };
  const [inside, over] = evals([BAND, seq(5), now, null], [BAND, seq(12), now, null]);
  assert.deepEqual([inside.state, inside.expected], ['clear', { value: 2, low: 2, high: 10 }], 'W9: inside the band: expected names the band, value below');
  assert.deepEqual([over.state, over.expected, over.window.covered], ['fire', { value: 10, low: 2, high: 10 }, undefined], 'W9: past above: expected value above; a one-sample window has no share heard');
});

test('W10 watchEval reads no file and no clock: the same now gives the same result twice; six rules over 8,640 samples in under 500 ms', () => {
  // 30 days every 5 minutes (8,640 samples) of a level, a count and a running spend
  const start = NOW - 30 * D + 5 * M;
  const level = ticks(start, NOW, (t) => 100 + 20 * Math.sin(t / D));
  const count = ticks(start, NOW, (t) => ((t / (5 * M)) % 37 === 0 ? 1 : 0));
  const stock = ticks(start, NOW, (t) => 5000 - Math.floor((t - start) / H));
  assert.equal(level.length, 8640);
  const samples = { $shared: 'samples' };
  const rules = [
    { metric: 'level', rule: 'threshold', above: 115, for: 3 }, { metric: 'level', rule: 'change', direction: 'any' },
    { metric: 'orders', rule: 'stale', counting: 'delta' }, { metric: 'level', rule: 'baseline' },
    { metric: 'stock', rule: 'runway', rate_metric: 'sold', counting: 'delta', below_days: 14 }, { metric: 'level', rule: 'budget', cap: 400 },
  ];
  const [timed, ...rest] = probe([['timed', rules, samples, NOW], ...rules.map((r) => ['sealed', r, samples, NOW]), ...rules.map((r) => ['judged', r, samples, NOW])], { samples: { level, orders: count, stock, sold: count } });
  const sealed = rest.slice(0, 6), plain = rest.slice(6);
  for (const [i, s] of sealed.entries()) {
    assert.equal(s.threw, undefined, `W10: ${rules[i].rule} read no file and no clock`);
    assert.deepEqual(s.ok, plain[i], `W10: ${rules[i].rule}: the same now, the same result`);
  }
  assert.ok(timed.ms < 500, `W10: six rules over 8,640 samples took ${timed.ms} ms`);
  assert.deepEqual(timed.states, plain.map((p) => p.state));
});

test('W11 the gates on heard time and thin data: no rule fires on time not heard, or on too little', () => {
  const R = { metric: 'units_on_hand', rule: 'runway', rate_metric: 'units_sold', counting: 'delta', below_days: 14 };
  const sold = ticks(NOW - 15 * D, NOW, (t) => (t > NOW - 14 * D && (t - NOW) % (6 * H) === 0 ? 1 : 0));
  const onHand = ticks(NOW - 15 * D, NOW, (t) => (t === NOW ? 36 : 60));
  const keep = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.filter(f)]));
  // a) a count after a day not heard is not counted: 100 on hand, 1 sold a day, and 200 on the sample after the gap
  const gap = (s) => !(s.t > NOW - 5 * D && s.t < NOW - 4 * D);
  const afterGap = { units_on_hand: ticks(NOW - 15 * D, NOW, () => 100).filter(gap), units_sold: ticks(NOW - 15 * D, NOW, (t) => (t === NOW - 4 * D ? 200 : t > NOW - 14 * D && (t - NOW) % D === 0 ? 1 : 0)).filter(gap) };
  // b) stale with 13 of its 28 days heard; c) runway with 5 of 14; d) runway not heard for 40 h
  const thin = ordersDelta(NOW).filter((s) => s.t > NOW - 13 * D);
  const level = (h) => 100 + ((Math.floor(h / H) * 7919) % 61) / 2;
  // e) a baseline with 6 days heard of its 14; f) 10 days, with min_samples 300; the last hour far below in both
  const six = levels(6, (h) => (h === TOP ? 0 : level(h))), ten = levels(10, (h) => (h === TOP ? 0 : level(h)));
  const B = { metric: 'depth', rule: 'baseline' };
  const [counted, staleThin, runwayThin, runwayQuiet, rollingThin, fewHours] = judge(
    [{ ...R, below_days: 14 }, afterGap, NOW], [STALE, thin, NOW], [R, keep({ units_on_hand: onHand, units_sold: sold }, (s) => s.t > NOW - 5 * D), NOW],
    [R, keep({ units_on_hand: onHand, units_sold: sold }, (s) => s.t <= NOW - 40 * H), NOW], [B, six, NOW], [{ ...B, min_samples: 300 }, ten, NOW],
  );
  assert.equal(counted.state, 'clear', `W11: the 200 after a gap is not counted (1 a day: 100 days left): ${counted.reason}`);
  assert.equal(staleThin.state, 'insufficient', `W11: stale with 13 of 28 days heard waits: ${staleThin.reason}`);
  assert.match(staleThin.reason, /of the 28-day window heard, 50% needed/);
  assert.equal(runwayThin.state, 'insufficient', `W11: runway with 5 of 14 days heard waits: ${runwayThin.reason}`);
  assert.match(runwayThin.reason, /of the 14-day window heard, 50% needed/);
  assert.equal(runwayQuiet.state, 'insufficient', `W11: runway not heard for 40 h waits: ${runwayQuiet.reason}`);
  assert.match(runwayQuiet.reason, /not heard for 40 h/);
  assert.equal(rollingThin.state, 'insufficient', `W11: a baseline with 6 of 14 days heard waits: ${rollingThin.reason}`);
  assert.match(rollingThin.reason, /under half of the last 14 days heard/);
  assert.equal(fewHours.state, 'insufficient', `W11: a baseline under min_samples waits: ${fewHours.reason}`);
  assert.match(fewHours.reason, /hourly values in the last 14 days, 300 needed/);
  // heard now is the last sample within 2 x every_minutes of now: stale 48 h quiet, the last sample 10 min
  // before now is heard (it fires), 15 min before is not (it waits)
  const [tenAgo, fifteenAgo] = judge([STALE, ordersDelta(NOW).filter((s) => s.t <= NOW - 10 * M), NOW], [STALE, ordersDelta(NOW).filter((s) => s.t <= NOW - 15 * M), NOW]);
  assert.equal(tenAgo.state, 'fire', `W11: the last sample 10 minutes ago (every 5) is heard now: ${tenAgo.reason}`);
  assert.equal(fifteenAgo.state, 'insufficient', `W11: the last sample 15 minutes ago (every 5) is not heard now: ${fifteenAgo.reason}`);
  assert.match(fifteenAgo.reason, /not heard for 0\.\d h/);
  // g) a budget with 2 samples in the period projects nothing, though 250 by mid-month would project 500
  const MID = Date.parse('2026-11-16T00:00:00Z');
  const [two] = evals([{ metric: 'spend_usd', rule: 'budget', cap: 400 }, [{ t: Date.parse('2026-11-01T00:05:00Z'), value: 0 }, { t: MID, value: 250 }], MID, null]);
  assert.equal(two.state, 'clear', `W11: a budget with 2 samples in the period doesn't project: ${two.reason}`);
  assert.equal(two.projection, null);
  // h) under 3 weeks heard takes the rolling normal, though 12 hours of this hour of the week are there:
  // the last 12 days whole, and 7 hours around this hour 2, 3 and 4 weeks back
  const wave = (h) => 100 + 50 * Math.sin((2 * Math.PI * ((Math.floor(h / H) - Math.floor(TOP / H) + 42) % 168)) / 168) + ((Math.floor(h / H) * 7919) % 61) / 10 - 3;
  const hours = new Set();
  for (let h = NOW - 12 * D; h <= NOW; h += H) hours.add(h);
  for (const w of [2, 3, 4]) for (let d = -3; d <= 3; d++) hours.add(TOP - w * 168 * H + d * H);
  const islands = [...hours].sort((a, b) => a - b).flatMap((h) => ticks(h, Math.min(h + H - 5 * M, NOW), () => wave(h)));
  const slot = []; for (let w = 1; w <= 4; w++) for (const d of [-1, 0, 1]) slot.push(wave(TOP - w * 168 * H + d * H));
  const roll = [...hours].filter((h) => h >= TOP - 14 * D && h < TOP).map(wave);
  const [young] = judge([B, islands, NOW]);
  assert.ok(Math.abs(young.expected.value - median(roll)) < 1e-6, `W11: under 3 weeks heard, the rolling median: ${young.expected.value} against ${median(roll)}`);
  assert.ok(Math.abs(median(slot) - median(roll)) > 10, 'the slot normal is not the rolling one');
});
