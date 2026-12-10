// lesson-unkept: a candidate lesson is the supervisor's to accept or retire (supervisor.md §4), and
// only orient lists it, so one nobody judged never reaches a prompt: a fleet on the box found ten
// that had sat as candidates for weeks. metrics raises it (medium, one per candidate, its id the
// subject) once a candidate is over 24 h old; accepting or retiring it clears it, and one sent to the
// owner (--for-owner) waits on them and raises nothing. Time moves by runs whose Date.now is shifted
// forward, never by sleeping.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture, json } from './lib/kit.mjs';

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

test('lesson-unkept: a candidate over 24 h old is owed a call, until accepted or retired; one sent to the owner raises nothing', async (t) => {
  const a = raw(['knowledge', 'add', '--kind', 'fact', '--statement', 'the staging database resets nightly']);
  const b = raw(['knowledge', 'add', '--kind', 'fact', '--statement', 'workers rebase before the final review']);
  raw(['knowledge', 'add', '--kind', 'fact', '--statement', 'releases wait for the owner on Fridays', '--for-owner', '--plain', 'Releases would wait for you on Fridays, so a weekend break never ships']);
  raw(['knowledge', 'add', '--kind', 'fact', '--statement', 'the owner keeps the release notes', '--owner'], 0, {});

  await t.test('a day old or less: nothing yet', () => {
    assert.deepEqual(unkept(), []);
    assert.deepEqual(unkept(23), []);
  });

  await t.test('past 24 h: one medium finding per candidate the supervisor owes, never the owner\'s', () => {
    const fs_ = unkept(25);
    assert.deepEqual(fs_.map((f) => f.subject).sort(), [a, b].sort(), 'the two candidates, not the one sent to the owner or the owner\'s own');
    for (const f of fs_) {
      assert.equal(f.severity, 'medium');
      assert.match(f.detail, /^a fact candidate for 2[45] h: no prompt carries it until it is accepted$/);
      assert.equal(f.suggestion, `judge it: knowledge set ${f.subject} --status accepted if its evidence holds, else --status retired (supervisor.md §4)`);
    }
  });

  await t.test('accepted or retired: cleared', () => {
    raw(['knowledge', 'set', a, '--status', 'accepted']);
    assert.deepEqual(unkept(25).map((f) => f.subject), [b]);
    raw(['knowledge', 'set', b, '--status', 'retired']);
    assert.deepEqual(unkept(25), []);
  });
});
