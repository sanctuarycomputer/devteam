// The Efficiency Score's data (kit-173): /api/data's `efficiency`, derived on read from the log,
// the review records and the git facts, over kit-98's 12 calendar weeks (Monday 00:00 UTC), oldest
// first, ending with this week. Fixtures write phase, spend and observation lines by hand at chosen
// times and date each ticket's merge commit into the week a case needs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY, effFixture, HOUR, tooEarly, weekMoved } from './lib/kit-1202-efficiency-data.mjs';
import { dashboardOnFreePort } from './lib/kit.mjs';

// three S tickets merged in week k, each with `usd` of spend and a cycle of `hours`
const threeIn = (E, k, tag, { usd, hours, from = 0 }) => [0, 1, 2].map((j) => { const id = `eff-${String(k).padStart(2, '0')}-${tag}${j}`; E.shipped(id, k, from + j, { hours, spends: [{ usd }] }); return id; });

const defectIn = (E, k) => E.hand('supervisor', { type: 'observation', source: 'supervisor', subject: 'eff', kind: 'escaped-defect', detail: 'found after merge', severity: 3, valence: -1 }, E.mergeAt(k, 9));
test('weeks: twelve calendar weeks, oldest first, ending this week', (t) => {
  const E = effFixture('eff-weeks');
  try {
    const eff = E.data().efficiency;
    if (weekMoved(E, eff)) return t.skip('the run crossed Monday 00:00 UTC');
    assert.equal(eff.weeks.length, 12);
    eff.weeks.forEach((w, i) => assert.equal(w.starts_at, new Date(E.weekStart(i)).toISOString(), `week ${i}`));
    for (const w of eff.weeks) assert.deepEqual([w.tickets, w.points, w.usd_per_point, w.hours_per_point, w.first_pass, w.cache_read_share, w.score], [0, 0, null, null, 1, null, null]);
  } finally { E.done(); }
});

test('per-week measures from known logs', (t) => {
  const E = effFixture('eff-measures');
  try {
    if (tooEarly(E)) return t.skip('fewer than 10 minutes into this week');
    // week 9: A S $3 10h, B M $8 20h, C S $1 2h; D merged that week with no spend; E in week 8
    E.shipped('eff-10-a', 9, 0, { hours: 10, spends: [{ phase: 'build', usd: 2, input: 100, output: 50, cache_read: 300, cache_write: 100 }, { role: 'reviewer', phase: 'final-review', usd: 1, input: 10, output: 5, cache_read: 0, cache_write: 90 }] });
    E.shipped('eff-10-b', 9, 1, { size: 'M', hours: 20, spends: [{ phase: 'build', usd: 8, input: 200, output: 80, cache_read: 1200, cache_write: 0 }] });
    E.shipped('eff-10-c', 9, 2, { hours: 2, spends: [{ phase: 'spec', usd: 1, input: 50, output: 20, cache_read: 0, cache_write: 50 }] });
    E.shipped('eff-10-d', 9, 3, { hours: 3 });
    E.shipped('eff-10-e', 8, 0, { hours: 4, spends: [{ phase: 'build', usd: 5, input: 10 }] });
    E.hand('supervisor', { type: 'observation', source: 'supervisor', subject: 'eff-10-a', kind: 'escaped-defect', detail: 'found after merge', severity: 3, valence: -1 }, E.mergeAt(9, 5));
    // this week F ($2); last week G ($10) just before Monday: the rolling 7 days hold both, this
    // calendar week only F
    E.shipped('eff-10-f', 11, 0, { hours: 1, spends: [{ phase: 'build', usd: 2 }] });
    E.addTicket('eff-10-g'); E.phase('eff-10-g', 'build', E.thisMonday - 3 * HOUR); E.spend('eff-10-g', { usd: 10, atMs: E.thisMonday - 2 * HOUR }); E.merge('eff-10-g', E.thisMonday - HOUR);
    E.land();
    const d = E.data();
    const eff = d.efficiency;
    if (weekMoved(E, eff)) return t.skip('the run crossed Monday 00:00 UTC');
    const w9 = eff.weeks[9];
    assert.deepEqual([w9.tickets, w9.points, w9.usd_per_point, w9.hours_per_point], [3, 4, 3, 8], 'week 9: D has no spend, so it is not counted');
    assert.deepEqual(w9.usd_by_phase, { build: 10, 'final-review': 1, spec: 1 });
    assert.deepEqual(w9.tokens_by_phase, { build: { input: 300, output: 130, cache_read: 1500, cache_write: 100 }, 'final-review': { input: 10, output: 5, cache_read: 0, cache_write: 90 }, spec: { input: 50, output: 20, cache_read: 0, cache_write: 50 } });
    assert.equal(w9.cache_read_share, +(1500 / (360 + 1500 + 240)).toFixed(2));
    assert.equal(w9.escaped_defects, 1);
    assert.deepEqual([eff.weeks[8].tickets, eff.weeks[8].usd_per_point, eff.weeks[8].hours_per_point, eff.weeks[8].escaped_defects], [1, 5, 4, 0]);
    assert.equal(eff.weeks[7].cache_read_share, null, 'no spend items that week');
    assert.equal(eff.weeks[11].usd_per_point, 2, 'this calendar week: F only');
    const rolling = d.metrics.cost.per_point_this_week;
    if (Date.now() - (E.thisMonday - HOUR) < 7 * DAY) assert.equal(rolling.usd_per_point, 6, 'the rolling 7 days: F and G');
  } finally { E.done(); }
});

test('first_pass: ticket stages only, first passes, verdicts only', (t) => {
  const E = effFixture('eff-firstpass');
  try {
    E.shipped('eff-10-h', 7, 0, { spends: [{ usd: 1 }] });
    for (const [f, v] of [['spec-1.md', 'APPROVE'], ['plan-1.md', 'CHANGES'], ['plan-2.md', 'APPROVE'], ['spec-1b.md', 'CHANGES'], ['task-1.md', 'APPROVE'], ['task-2.md', 'CHANGES'], ['task-2-2.md', 'APPROVE'], ['final-1.md', null], ['design-1.md', 'CHANGES'], ['contract-1.md', 'CHANGES']]) E.reviewFile('eff-10-h', f, v);
    // task first passes count each task review (ruling m-20261115-204118085-supervisor)
    E.shipped('eff-10-i', 6, 0, { spends: [{ usd: 1 }] });
    for (const [f, v] of [['task-1.md', 'APPROVE'], ['task-2.md', 'CHANGES'], ['task-2-2.md', 'APPROVE']]) E.reviewFile('eff-10-i', f, v);
    E.land();
    const eff = E.data().efficiency;
    if (weekMoved(E, eff)) return t.skip('the run crossed Monday 00:00 UTC');
    assert.deepEqual([eff.weeks[7].first_passes, eff.weeks[7].first_pass], [4, 0.5]);
    assert.deepEqual([eff.weeks[6].first_passes, eff.weeks[6].first_pass], [2, 0.5], 'task-1.md and task-2.md; task-2-2.md is a later pass');
    assert.equal(eff.weeks[5].first_pass, 1, 'none: 1');
  } finally { E.done(); }
});

test('review folders are read once per request', () => {
  const E = effFixture('eff-reads');
  try {
    for (const [id, k] of [['eff-10-r1', 3], ['eff-10-r2', 4]]) { E.shipped(id, k, 0, { spends: [{ usd: 1 }] }); E.reviewFile(id, 'spec-1.md', 'APPROVE'); }
    E.addTicket('eff-10-r3');
    E.land();
    const r = E.run(E.old, ['dashboard-data'], { DEVTEAM_TEST_REVIEW_READS: '1' });
    assert.equal(r.status, 0, r.err);
    assert.match(r.err, /^review reads: 3$/m, 'each of the three tickets once');
  } finally { E.done(); }
});

test('/api/data carries the same efficiency, read fresh on each request', async (t) => {
  const E = effFixture('eff-api');
  let dash;
  try {
    E.shipped('eff-10-p', 9, 0, { spends: [{ usd: 4 }] });
    E.land();
    const cli = E.data().efficiency;
    const started = await dashboardOnFreePort(E.old, E.env({}));
    dash = started.dash;
    const get = async () => (await (await fetch(`http://127.0.0.1:${started.port}/api/data`)).json()).efficiency;
    const first = await get();
    if (weekMoved(E, first)) return t.skip('the run crossed Monday 00:00 UTC');
    assert.deepEqual(first.weeks, cli.weeks);
    E.spend('eff-10-p', { phase: 'verify', usd: 3, atMs: E.mergeAt(9, 0) - 120000 });
    const second = await get();
    assert.deepEqual(second.weeks[9].usd_by_phase, { build: 4, verify: 3 });
  } finally { dash?.stop(); E.done(); }
});

test('score against hand-computed answers', (t) => {
  const E = effFixture('eff-score');
  try {
    if (tooEarly(E)) return t.skip('fewer than 10 minutes into this week');
    threeIn(E, 3, 'a', { usd: 4, hours: 10 });
    const [w5] = threeIn(E, 5, 'b', { usd: 2, hours: 20 });
    E.reviewFile(w5, 'spec-1.md', 'APPROVE'); E.reviewFile(w5, 'plan-1.md', 'CHANGES');
    const [w7] = threeIn(E, 7, 'c', { usd: 5, hours: 5 });
    for (const [f, v] of [['spec-1.md', 'APPROVE'], ['plan-1.md', 'APPROVE'], ['task-1.md', 'APPROVE'], ['task-2.md', 'CHANGES']]) E.reviewFile(w7, f, v);
    threeIn(E, 11, 'd', { usd: 2.5, hours: 8 });
    defectIn(E, 11);
    E.shipped('eff-09-e0', 9, 0, { spends: [{ usd: 1 }] }); E.shipped('eff-09-e1', 9, 1, { spends: [{ usd: 1 }] });
    E.land();
    const eff = E.data().efficiency;
    if (weekMoved(E, eff)) return t.skip('the run crossed Monday 00:00 UTC');
    const w = eff.weeks;
    assert.deepEqual([w[3].usd_per_point, w[3].hours_per_point, w[5].first_pass, w[7].first_pass, w[11].usd_per_point, w[11].escaped_defects], [4, 10, 0.5, 0.75, 2.5, 1]);
    assert.deepEqual(eff.best, { usd_per_point: 2, hours_per_point: 5 });
    assert.deepEqual([w[3].score, w[3].parts], [67, { spend: 0.5, time: 0.5, rework: 1 }]);
    assert.deepEqual([w[5].score, w[5].parts], [58, { spend: 1, time: 0.25, rework: 0.5 }]);
    assert.deepEqual([w[7].score, w[7].parts], [72, { spend: 0.4, time: 1, rework: 0.75 }]);
    assert.deepEqual([w[11].score, w[11].parts], [55, { spend: 0.4, time: 0.25, rework: 1 }], 'a defect week takes the lowest raw spend and time of the other scored weeks');
    assert.deepEqual([w[9].tickets, w[9].usd_per_point, w[9].score, w[9].parts], [2, 1, null, null], 'under 3 tickets: counts, no score');
    assert.deepEqual(eff.score, { this_week: 55, last_week: null });
    assert.deepEqual(eff.parts, { spend: 0.4, time: 0.25, rework: 1 });
  } finally { E.done(); }
});

test('a defect week with the lowest dollars still sets best', (t) => {
  const E = effFixture('eff-best');
  try {
    threeIn(E, 2, 'a', { usd: 1, hours: 1 });
    defectIn(E, 2);
    threeIn(E, 4, 'b', { usd: 2, hours: 1 });
    E.land();
    const eff = E.data().efficiency;
    if (weekMoved(E, eff)) return t.skip('the run crossed Monday 00:00 UTC');
    assert.equal(eff.best.usd_per_point, 1);
    assert.deepEqual(eff.weeks[4].parts, { spend: 0.5, time: 1, rework: 1 });
    assert.deepEqual(eff.weeks[2].parts, { spend: 0.5, time: 1, rework: 1 }, "w2 takes w4's spend");
    assert.deepEqual([eff.weeks[2].score, eff.weeks[4].score], [83, 83]);
  } finally { E.done(); }
});

test('one scored week with a defect scores rework only', (t) => {
  const E = effFixture('eff-one');
  try {
    const [a] = threeIn(E, 6, 'a', { usd: 3, hours: 2 });
    for (const [f, v] of [['spec-1.md', 'APPROVE'], ['plan-1.md', 'APPROVE'], ['task-1.md', 'APPROVE'], ['final-1.md', 'CHANGES']]) E.reviewFile(a, f, v);
    defectIn(E, 6);
    E.land();
    const eff = E.data().efficiency;
    if (weekMoved(E, eff)) return t.skip('the run crossed Monday 00:00 UTC');
    assert.deepEqual([eff.weeks[6].score, eff.weeks[6].parts], [25, { spend: 0, time: 0, rework: 0.75 }]);
  } finally { E.done(); }
});

test('usd_per_point 0 scores spend 1', (t) => {
  const E = effFixture('eff-zero');
  try {
    threeIn(E, 5, 'a', { usd: 0, hours: 2 });
    E.land();
    const eff = E.data().efficiency;
    if (weekMoved(E, eff)) return t.skip('the run crossed Monday 00:00 UTC');
    assert.equal(eff.weeks[5].usd_per_point, 0);
    assert.deepEqual([eff.weeks[5].score, eff.weeks[5].parts], [100, { spend: 1, time: 1, rework: 1 }]);
  } finally { E.done(); }
});

test('observe is the window\'s metrics plus tokens_by_phase', () => {
  const E = effFixture('eff-observe');
  try {
    E.shipped('eff-10-a', 8, 0, { hours: 3, spends: [{ phase: 'build', usd: 2, input: 10, output: 20, cache_read: 30, cache_write: 40 }, { role: 'reviewer', phase: 'final-review', usd: 1, input: 1, output: 2, cache_read: 3, cache_write: 4 }] });
    E.shipped('eff-10-b', 9, 0, { hours: 2, spends: [{ phase: 'build', usd: 3, input: 100, output: 200, cache_read: 300, cache_write: 400, model: 'claude-sonnet-5-5' }] });
    E.land();
    const d = E.data();
    const o = d.efficiency.observe;
    assert.deepEqual(o.phase_hours, d.metrics.phase_hours);
    assert.deepEqual(o.phase_usd, d.metrics.phase_usd);
    assert.deepEqual(o.by_model, d.metrics.cost.by_model);
    assert.deepEqual(o.tokens, d.metrics.cost.tokens);
    assert.deepEqual(o.tokens_by_phase, { build: { input: 110, output: 220, cache_read: 330, cache_write: 440 }, 'final-review': { input: 1, output: 2, cache_read: 3, cache_write: 4 } });
  } finally { E.done(); }
});
