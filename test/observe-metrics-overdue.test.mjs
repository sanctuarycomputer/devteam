// observe-metrics-overdue: only observe-metrics writes spend lines and metrics observations, so a
// supervisor whose ticks stop running it (supervisor.md §3 step 2) leaves spend trends, findings and
// the weekly learning record stale while its fleet logs on; three fleets on one box went 3 to 9 days
// that way unseen. metrics raises it (medium) when neither line has landed for over 36 h, or the log
// began over 36 h ago with none, while the log has a line from the last 6 h; it clears as soon as
// either lands, and wait says it on every report, since a tick that skips step 2 never runs metrics
// to see it. Fixture projects drive the real CLI; time moves by hand-dated log lines and by runs
// whose Date.now is shifted forward, never by sleeping.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture, json, line } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const H = 3600000;
const stamp = (ms) => { const s = new Date(ms).toISOString(); return `${s.slice(0, 10).replace(/-/g, '')}-${s.slice(11, 23).replace(/[:.]/g, '')}`; };
const F = fleetFixture('omo');
after(() => F.done());
const { old } = F;
const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
const logDir = path.join(old, 'docs/devteam/run/log');
let n = 0;
const PREFIX = { phase: 'h', spend: 's', observation: 'o' };
// a line as the kit writes it, dated atMs (past or ahead), in its writer's file
const hand = (by, o, atMs) => {
  const id = `${PREFIX[o.type]}-${stamp(atMs + n++)}-${by}`;
  const file = ['owner', 'supervisor'].includes(by) ? `${by}-${new Date(atMs).toISOString().slice(0, 7)}.jsonl` : `${by}.jsonl`;
  fs.mkdirSync(logDir, { recursive: true });
  fs.appendFileSync(path.join(logDir, file), line({ op: 'new', ...o, id, at: new Date(atMs).toISOString(), by }));
  return id;
};
const spend = (atMs) => hand('supervisor', { type: 'spend', who: 'supervisor', role: 'supervisor', phase: 'supervise', through: new Date(atMs).toISOString(), usd: 0.5, input_tokens: 10, output_tokens: 10, cache_read_tokens: 0, cache_write_tokens: 0, by_model: { 'claude-opus-5-5': { usd: 0.5, output_tokens: 10 } } }, atMs);
const metricsObs = (atMs) => hand('supervisor', { type: 'observation', source: 'metrics', detector: 'metrics', subject: 'build', kind: 'slow-gate', detail: 'median 9 min', severity: 2, valence: -1, source_key: 'metrics:slow-gate:build' }, atMs);
// a run of its own, its Date.now `hours` ahead
const raw = (args, hours = 0) => {
  const env = { ...F.env(SUP), ...(hours ? { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(`const now = Date.now; Date.now = () => now() + ${hours * H};`)}` } : {}) };
  const r = spawnSync(process.execPath, [DT, ...args], { cwd: old, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
const overdue = (hours = 0) => json(raw(['metrics', '--json'], hours)).findings.filter((f) => f.kind === 'observe-metrics-overdue');

test('observe-metrics-overdue: raised past 36 h with the log busy, cleared by a spend line or a metrics observation, said by wait', async (t) => {
  await t.test('a young project with no spend line ever: not yet', () => {
    hand('ch-02-new', { type: 'phase', from: null, to: 'build' }, Date.now() - 30 * H);
    hand('ch-02-new', { type: 'phase', from: 'build', to: 'review' }, Date.now() - H);
    assert.deepEqual(overdue(), [], 'the log began 30 h ago, and is busy');
  });

  await t.test('a log begun three days ago, busy now, with no spend line or metrics observation ever', () => {
    hand('ch-01-old', { type: 'phase', from: null, to: 'build' }, Date.now() - 72 * H);
    const fs_ = overdue();
    assert.equal(fs_.length, 1, 'one finding');
    const [f] = fs_;
    assert.equal(f.severity, 'medium');
    assert.equal(f.subject, 'observe-metrics', 'a subject that stays put, so an ack holds while the age ticks');
    assert.match(f.detail, /^no spend line and no metrics observation in the (71|72) h since the log began, while the log has lines from the last 6 h: observe-metrics hasn't run$/);
    assert.match(f.suggestion, /^run devteam\.mjs observe-metrics now/);
  });

  await t.test('an old spend line: still overdue, its age named', () => {
    spend(Date.now() - 50 * H);
    const [f] = overdue();
    assert.ok(f, 'a spend line 50 h old');
    assert.match(f.detail, /^no spend line and no metrics observation for (49|50) h \(the last at \S+\)/);
  });

  await t.test('a fresh observation of another detector, or an ack line, does not clear it: only observe-metrics writes what does', () => {
    // wait's sensor poll writes these as the supervisor every cycle, on exactly the fleets this is for
    hand('supervisor', { type: 'observation', source: 'sensor', detector: 'sensor', subject: 'sensor:web', kind: 'down', detail: 'down', severity: 3, valence: -1, source_key: 'sensor:web:down' }, Date.now() - 60000);
    assert.equal(overdue().length, 1, 'a sensor observation a minute old');
    // an ack is a supervisor line too: ack some other finding open now
    const other = json(raw(['metrics', '--json'])).findings.find((f) => f.kind !== 'observe-metrics-overdue');
    assert.ok(other, 'another finding to ack');
    raw(['ack', other.kind, String(other.subject), '--reason', 'seen; the test acks it']);
    assert.equal(overdue().length, 1, 'an ack line a moment old');
  });

  await t.test('wait says it on its report, though it is medium and wakes nothing', () => {
    const r = spawnSync(process.execPath, [DT, 'wait', '--minutes', '0.05'], { cwd: old, env: F.env(SUP), encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^ {2}finding observe-metrics-overdue observe-metrics: no spend line and no metrics observation for \d+ h .*; run devteam\.mjs observe-metrics now/m, r.stdout);
    assert.match(r.stdout, /then: the tick/);
  });

  await t.test('a metrics observation lands: cleared at once, and wait no longer says it', () => {
    metricsObs(Date.now() - H);
    assert.deepEqual(overdue(), []);
    const r = spawnSync(process.execPath, [DT, 'wait', '--minutes', '0.05'], { cwd: old, env: F.env(SUP), encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stdout, /observe-metrics-overdue/, r.stdout);
  });

  await t.test('a quiet log (nothing in the last 6 h): not raised, however old the last spend', () => {
    // 40 h on, the newest line (the metrics observation) is 41 h old: the fleet is idle too
    assert.deepEqual(overdue(40), []);
  });

  await t.test('40 h on with the fleet at work: raised again; a spend line clears it', () => {
    hand('ch-01-old', { type: 'phase', from: 'build', to: 'review' }, Date.now() + 39 * H);
    const [f] = overdue(40);
    assert.ok(f, 'the last metrics observation is 41 h old and the log moved an hour ago');
    assert.match(f.detail, /for (40|41) h/);
    spend(Date.now() + 38 * H);
    assert.deepEqual(overdue(40), [], 'a spend line two hours old');
  });

  await t.test('a parked fleet: not raised, though its log stays busy', () => {
    hand('ch-01-old', { type: 'phase', from: 'review', to: 'build' }, Date.now() + 79 * H);
    assert.equal(overdue(80).length, 1, 'the last spend is 42 h old and the log moved an hour ago');
    raw(['fleet', 'park', '--reason', 'owner away']);
    assert.deepEqual(overdue(80), [], 'parked on purpose: no tick owes spend');
  });
});
