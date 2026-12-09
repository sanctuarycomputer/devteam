// The escaped-defects finding counts a window, not all time: defects since the last retro, or in the
// last 14 days when that is shorter or there is no retro. Its detail names the window and the count
// in it; its subject is the all-time total. The escaped_defects metric is not windowed: it stays all time. Observation lines are written by hand
// at chosen ages, so each case is a fixed distance from now.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, line } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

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
    assert.equal(f[0].subject, '3', 'the subject is the all-time total, so it only goes up');
    assert.equal(f[0].detail, '1 defect found after merge in the last 14 days (no retro yet); 3 all time');

    // a retro older than 14 days: the 14 days are shorter, so they are the window
    obs('retro', 30);
    m = metrics();
    f = finding(m);
    assert.equal(f[0]?.subject, '3');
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
    assert.equal(f[0]?.subject, '5');
    assert.equal(f[0].detail, `2 defects found after merge since the last retro (${retroAt.slice(0, 10)}); 5 all time`);

    // metrics --since windows the metric as it always did, and the finding still counts its own window
    const since = new Date(Date.now() - 10 * DAY).toISOString().slice(0, 10);
    const ms = json(F.ok(F.old, ['metrics', '--json', '--since', since], SUP));
    assert.equal(ms.escaped_defects, 3, 'the metric follows --since');
    assert.equal(finding(ms)[0]?.subject, '5', 'the subject is all time, not --since');
  } finally { F.done(); }
});

// Review F1: the windowed count goes down (a retro, or defects ageing past 14 days), so as the subject
// a new defect could repeat a subject the supervisor already acked and stay hidden for
// finding_ack_hours. The subject is the all-time total, which only goes up, so a new defect always
// shows.
test('escaped-defects: a new defect after an ack and a retro or age-out still raises the finding', () => {
  const F = fleetFixture('escaped-ack');
  const logDir = path.join(F.old, 'docs/devteam/run/log');
  let n = 0;
  const obs = (kind, agoDays) => {
    const at = Date.now() - agoDays * DAY + n++;
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, `supervisor-${new Date(at).toISOString().slice(0, 7)}.jsonl`),
      line({ op: 'new', type: 'observation', source: 'supervisor', subject: 'esc', kind, detail: kind === 'retro' ? 'a retro' : 'found after merge', severity: 3, valence: -1, id: `o-${stamp(at)}-supervisor`, at: new Date(at).toISOString(), by: 'supervisor' }));
  };
  const finding = () => json(F.ok(F.old, ['metrics', '--json'], SUP)).findings.filter((f) => f.kind === 'escaped-defects');
  const ack = (subject) => F.ok(F.old, ['ack', 'escaped-defects', subject, '--reason', 'looked at'], SUP);
  try {
    // ack one defect, a retro works it through, then a new defect
    obs('escaped-defect', 0.5);
    let f = finding();
    assert.equal(f.length, 1);
    ack(f[0].subject);
    assert.deepEqual(finding(), [], 'the ack sets it aside');
    obs('retro', 0.3);
    assert.deepEqual(finding(), [], 'nothing since the retro');
    obs('escaped-defect', 0.1);
    f = finding();
    assert.equal(f.length, 1, 'a new defect after a retro is not hidden by the old ack');
    assert.match(f[0].detail, /^1 defect found after merge since the last retro/);
  } finally { F.done(); }

  const G = fleetFixture('escaped-age');
  const gDir = path.join(G.old, 'docs/devteam/run/log');
  const gobs = (agoDays, extra = {}) => {
    const at = Date.now() - agoDays * DAY + n++;
    fs.mkdirSync(gDir, { recursive: true });
    fs.appendFileSync(path.join(gDir, `supervisor-${new Date(at).toISOString().slice(0, 7)}.jsonl`),
      line({ op: 'new', type: 'observation', source: 'supervisor', subject: 'esc', kind: 'escaped-defect', detail: 'found after merge', severity: 3, valence: -1, ...extra, id: `o-${stamp(at)}-supervisor`, at: new Date(at).toISOString(), by: 'supervisor' }));
  };
  const gfinding = () => json(G.ok(G.old, ['metrics', '--json'], SUP)).findings.filter((f) => f.kind === 'escaped-defects');
  try {
    // a defect 14.2 days old, acked 0.3 days ago while it was still inside the 14 days, so the ack is
    // live; the line is the one `ack` writes, with the subject the finding showed then: 1 either way
    gobs(14.2);
    gobs(0.3, { source: 'ack', kind: 'finding-ack', subject: 'escaped-defects 1', detail: 'looked at', source_ref: 'metrics:escaped-defects:1' });
    assert.deepEqual(gfinding(), [], 'the defect has aged out');
    // a new defect: the window holds 1 again, a different defect from the one acked
    gobs(0.1);
    const f = gfinding();
    assert.equal(f.length, 1, 'a new defect after an age-out is not hidden by the old ack');
    assert.equal(f[0].subject, '2');
    assert.match(f[0].detail, /^1 defect found after merge in the last 14 days/);
  } finally { G.done(); }
});

// Review F2: the owner's Inbox Yes (ask --acks) holds while the finding reads as it did when asked
// (ackFacts). The detail's window count and retro date change with time alone, so they must not end
// the Yes: only a new defect (a new subject) does. Time passing is a defect line moved back in the log.
test('escaped-defects: the owner\'s Yes outlives an age-out and a retro; a new defect raises it again', () => {
  const F = fleetFixture('escaped-owner');
  const logDir = path.join(F.old, 'docs/devteam/run/log');
  let n = 0;
  const obs = (kind, agoDays) => {
    const at = Date.now() - agoDays * DAY + n++;
    const file = path.join(logDir, `supervisor-${new Date(at).toISOString().slice(0, 7)}.jsonl`);
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(file, line({ op: 'new', type: 'observation', source: 'supervisor', subject: 'esc', kind, detail: kind === 'retro' ? 'a retro' : 'found after merge', severity: 3, valence: -1, id: `o-${stamp(at)}-supervisor`, at: new Date(at).toISOString(), by: 'supervisor' }));
    return { at, file };
  };
  // the defect ages: its line moves to agoDays ago (every log file is read, whatever its month)
  const age = (o, agoDays) => {
    const to = new Date(Date.now() - agoDays * DAY).toISOString();
    const text = cliRead(fs.readFileSync, fs, o.file, 'utf8');
    const from = `"at":"${new Date(o.at).toISOString()}"`;
    assert.ok(text.includes(from), 'the defect line is found');
    fs.writeFileSync(o.file, text.replace(from, `"at":"${to}"`));
  };
  const all = () => json(F.ok(F.old, ['metrics', '--json'], SUP));
  const finding = (m = all()) => m.findings.filter((f) => f.kind === 'escaped-defects');
  try {
    const early = obs('escaped-defect', 13);
    obs('escaped-defect', 0.2);
    let f = finding();
    assert.equal(f.length, 1);
    assert.equal(f[0].subject, '2');
    const q = F.ok(F.old, ['ask', '--acks', 'escaped-defects 2', '--question', 'Leave these two for the next retro?', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1'], SUP).split('\n').pop().trim();
    assert.match(F.ok(F.old, ['answer', q, '--choice', 'Yes']), /set aside for 30 day\(s\)/);
    assert.deepEqual(finding(), [], 'the owner\'s Yes sets it aside');

    // the early defect ages out: the window holds 1, nothing new, so the Yes still holds
    age(early, 15);
    let m = all();
    assert.deepEqual(finding(m), [], 'an age-out alone does not end the owner\'s Yes');
    assert.match(m.acknowledged.find((x) => x.kind === 'escaped-defects')?.detail ?? '', /^1 defect found after merge in the last 14 days/);

    // a retro before the later defect: the window now names the retro, still 1, nothing new
    obs('retro', 0.5);
    m = all();
    assert.deepEqual(finding(m), [], 'a retro alone does not end the owner\'s Yes');
    assert.match(m.acknowledged.find((x) => x.kind === 'escaped-defects')?.detail ?? '', /^1 defect found after merge since the last retro/);

    // a new defect is a new subject: the Yes was for 2, so it shows
    obs('escaped-defect', 0.1);
    f = finding();
    assert.equal(f.length, 1, 'a new defect raises it again');
    assert.equal(f[0].subject, '3');
  } finally { F.done(); }
});
