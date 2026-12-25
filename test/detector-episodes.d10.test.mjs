// A sensor's watch rules and the clock (kit-1335, after finals 2 and 2b): every time the detector pass keeps,
// taken with the clock ahead and then put right, moved back, or behind, holds back no close, no alert and
// no question to the Revenue gate. Split from test/detector-episodes.test.mjs for its run time
// (d-20261214-180849503-supervisor).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { H, DAY, iso, midnight, HIGH, detectorFixture, fleetFixture } from './fixtures/detector/fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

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
      const from = fs.readdirSync(logs).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(logs, f)).find((f) => cliRead(fs.readFileSync, fs, f, 'utf8').includes(`"${open.id}"`));
      const rows = cliRead(fs.readFileSync, fs, from, 'utf8').split('\n'), row = rows.find((l) => l.includes(`"id":"${open.id}"`));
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
