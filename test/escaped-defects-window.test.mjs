// The escaped-defects finding counts a window, not all time: defects since the last retro, or in the
// last 14 days when that is shorter or there is no retro, and its detail names the window. The
// escaped_defects metric is not windowed: it stays all time. Observation lines are written by hand
// at chosen ages, so each case is a fixed distance from now.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, line } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const DAY = 864e5;
const stamp = (ms) => { const s = new Date(ms).toISOString(); return `${s.slice(0, 10).replace(/-/g, '')}-${s.slice(11, 23).replace(/[:.]/g, '')}`; };

test('escaped-defects: the finding counts since the last retro or 14 days; the metric stays all time', () => {
  const F = fleetFixture('escaped-window');
  const logDir = path.join(F.old, 'docs/devteam/run/log');
  let n = 0;
  const obs = (kind, agoDays, extra = {}) => {
    const at = Date.now() - agoDays * DAY + n++;
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, `supervisor-${new Date(at).toISOString().slice(0, 7)}.jsonl`),
      line({ op: 'new', type: 'observation', source: 'supervisor', subject: 'esc', kind, detail: kind === 'retro' ? 'a retro' : 'found after merge', severity: 3, valence: -1, ...extra, id: `o-${stamp(at)}-supervisor`, at: new Date(at).toISOString(), by: 'supervisor' }));
    return new Date(at).toISOString();
  };
  const metrics = () => json(F.ok(F.old, ['metrics', '--json'], SUP));
  const finding = (m) => m.findings.filter((f) => f.kind === 'escaped-defects');
  try {
    // two old defects, no retro: the metric counts them, the finding is quiet (outside 14 days)
    obs('escaped-defect', 20); obs('escaped-defect', 19);
    let m = metrics();
    assert.equal(m.escaped_defects, 2, 'the metric counts all time');
    assert.deepEqual(finding(m), [], 'defects older than 14 days, with no retro, raise nothing');

    // a new defect raises it the same day, counting only the window, and says which window
    obs('escaped-defect', 3);
    m = metrics();
    assert.equal(m.escaped_defects, 3);
    let f = finding(m);
    assert.equal(f.length, 1);
    assert.equal(f[0].severity, 'high');
    assert.equal(f[0].subject, '1', 'only the defect in the window is counted');
    assert.equal(f[0].detail, '1 defect found after merge in the last 14 days (no retro yet); 3 all time');

    // a retro older than 14 days: the 14 days are shorter, so they are the window
    obs('retro', 30);
    m = metrics();
    f = finding(m);
    assert.equal(f[0]?.subject, '1');
    assert.equal(f[0].detail, '1 defect found after merge in the last 14 days; 3 all time');

    // a retro after the last defect: it worked them through, so the finding goes quiet; the metric does not
    const retroAt = obs('retro', 2);
    m = metrics();
    assert.equal(m.escaped_defects, 3, 'a retro does not reset the metric');
    assert.deepEqual(finding(m), [], 'nothing since the last retro');

    // a defect after that retro: counted since the retro, which is shorter than 14 days
    obs('escaped-defect', 1); obs('escaped-defect', 0.5);
    m = metrics();
    assert.equal(m.escaped_defects, 5);
    f = finding(m);
    assert.equal(f[0]?.subject, '2');
    assert.equal(f[0].detail, `2 defects found after merge since the last retro (${retroAt.slice(0, 10)}); 5 all time`);

    // metrics --since windows the metric as it always did, and the finding still counts its own window
    const since = new Date(Date.now() - 10 * DAY).toISOString().slice(0, 10);
    const ms = json(F.ok(F.old, ['metrics', '--json', '--since', since], SUP));
    assert.equal(ms.escaped_defects, 3, 'the metric follows --since');
    assert.equal(finding(ms)[0]?.subject, '2', 'the finding keeps the retro window');
  } finally { F.done(); }
});
