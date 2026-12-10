// lesson-unkept: a candidate lesson is the supervisor's to accept or retire (supervisor.md §4), and
// only orient lists it, so one nobody judged never reaches a prompt: a fleet on the box found ten
// that had sat as candidates for weeks. metrics raises it (medium, one finding for the fleet, subject
// knowledge) once a candidate is over 24 h old, naming the count, the oldest's age and the oldest
// ids; accepting or retiring them clears it, and one sent to the owner (--for-owner) waits on them
// and counts for nothing, as does one about a call only the owner makes (the fold ignores it unless it
// was sent to them). Time moves by runs whose Date.now is shifted forward, never by sleeping.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture, json, line } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const H = 3600000;
const F = fleetFixture('lesson-unkept');
after(() => F.done());
const { old } = F;
const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
// a run of its own, its Date.now `hours` ahead
const raw = (args, hours = 0, role = SUP) => {
  const env = { ...F.env(role), ...(hours ? { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(`const now = Date.now; Date.now = () => now() + ${hours * H};`)}` } : {}) };
  const r = spawnSync(process.execPath, [DT, ...args], { cwd: old, env, encoding: 'utf8' });
  assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};
const unkept = (hours = 0) => json(raw(['metrics', '--json'], hours)).findings.filter((f) => f.kind === 'lesson-unkept');
// a supervisor's candidate written as the kit writes a line, dated an hour ago
const handCandidate = (statement, scope) => {
  const at = new Date(Date.now() - H).toISOString();
  const id = `k-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
  const dir = path.join(old, 'docs/devteam/run/log');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, `supervisor-${at.slice(0, 7)}.jsonl`), line({ op: 'new', type: 'knowledge', kind: 'fact', statement, scope, status: 'candidate', id, at, by: 'supervisor' }));
  return id;
};

test('lesson-unkept: one finding for the fleet\'s candidates over 24 h old, until each is judged; one sent to the owner counts for nothing', async (t) => {
  // about a call only the owner makes, not sent to them (knowledge add refuses that; the class could
  // have turned owner-only since): never the supervisor's candidate, so never counted
  handCandidate('one-way doors wait a day', 'class:one-way-door');
  const ids = [handCandidate('the staging database is shared', 'project')];
  for (let i = 0; i < 6; i++) ids.push(raw(['knowledge', 'add', '--kind', 'fact', '--statement', `the staging database resets nightly, case ${i}`]));
  raw(['knowledge', 'add', '--kind', 'fact', '--statement', 'releases wait for the owner on Fridays', '--for-owner', '--plain', 'Releases would wait for you on Fridays, so a weekend break never ships']);
  raw(['knowledge', 'add', '--kind', 'fact', '--statement', 'the owner keeps the release notes', '--owner'], 0, {});

  await t.test('a day old or less: nothing yet', () => {
    assert.deepEqual(unkept(), []);
    assert.deepEqual(unkept(22), [], 'the oldest is 23 h old');
  });

  await t.test('past 24 h: one medium finding for all seven the supervisor owes, the oldest named first, at most five', () => {
    const fs_ = unkept(25);
    assert.equal(fs_.length, 1, 'one finding, however many candidates');
    const [f] = fs_;
    assert.equal(f.severity, 'medium');
    assert.equal(f.subject, 'knowledge', 'a subject that stays put, so one ack covers it');
    assert.equal(f.detail, `7 candidates unjudged, the oldest for 26 h: ${ids.slice(0, 5).join(', ')}, …; no prompt carries one until it is accepted`);
    assert.equal(f.suggestion, 'judge each (knowledge --status candidate): knowledge set <id> --status accepted if its evidence holds, else --status retired (supervisor.md §4)');
  });

  await t.test('set aside: one ack covers it for its window only, so later stale lessons come back', () => {
    raw(['ack', 'lesson-unkept', 'knowledge', '--reason', 'judging them at the retro'], 25);
    assert.deepEqual(unkept(25), [], 'acked');
    assert.equal(json(raw(['metrics', '--json'], 25)).acknowledged.filter((f) => f.kind === 'lesson-unkept').length, 1, 'acknowledged, never hidden');
    assert.equal(unkept(50).length, 1, 'the ack\'s window (finding_ack_hours) is up');
  });

  await t.test('the oldest sent to the owner, five accepted: the last one alone, still one finding', () => {
    raw(['knowledge', 'set', ids[0], '--for-owner', '--plain', 'The staging database would stay shared between the teams']);
    for (const id of ids.slice(1, 6)) raw(['knowledge', 'set', id, '--status', 'accepted']);
    const fs_ = unkept(50);
    assert.equal(fs_.length, 1);
    assert.equal(fs_[0].detail, `1 candidate unjudged, the oldest for 50 h: ${ids[6]}; no prompt carries one until it is accepted`);
  });

  await t.test('the last one retired: cleared', () => {
    raw(['knowledge', 'set', ids[6], '--status', 'retired']);
    assert.deepEqual(unkept(50), []);
  });
});
