// log-unsynced: run/log is gitignored and log-sync (supervisor.md §3 step 12) is all that carries it
// to origin, so a supervisor whose ticks stop running it leaves the log on one machine's disk (one
// box went 7 and 9 days that way, unseen). metrics raises it (medium, subject log-sync) when run/log's
// newest line is over 24 h past what origin holds: origin/chore-log's tip stamp, else the last merged
// chore-log act, else (never synced) the log's first line. It clears once log-sync pushes, and wait
// says it on every report. Fixture fleet, real CLI; time moves by runs whose clock (Date.now and
// new Date()) is shifted forward, never by sleeping.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture, json, line } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const H = 3600000;
const F = fleetFixture('log-unsynced');
after(() => F.done());
const { old } = F;
const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
// every clock the kit reads, `hours` ahead
const shifted = (hours) => `const R = Date; const off = ${hours * H}; class D extends R { constructor(...a) { super(...(a.length ? a : [R.now() + off])); } static now() { return R.now() + off; } } globalThis.Date = D;`;
const env = (hours) => ({ ...F.env(SUP), NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(shifted(hours))}` });
const raw = (args, hours) => {
  const r = spawnSync(process.execPath, [DT, ...args], { cwd: old, env: env(hours), encoding: 'utf8' });
  assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
};
const unsynced = (hours) => json(raw(['metrics', '--json'], hours)).findings.filter((f) => f.kind === 'log-unsynced');
let n = 0;
// a line in run/log, written by the kit `hours` ahead
const logAt = (hours) => raw(['problem', 'add', '--title', `line ${++n}`, '--severity', '1'], hours);
const waitAt = (hours) => raw(['wait', '--minutes', '0.05'], hours);
const startedAt = Date.now();

test('log-unsynced: raised a day past what origin holds, cleared by log-sync, said by wait', async (t) => {
  await t.test('a young repo that never synced: quiet for its first 24 h of lines', () => {
    logAt(0);
    logAt(20);
    assert.deepEqual(unsynced(20), [], 'the log began 20 h before its newest line');
  });

  await t.test('never synced, past 24 h of lines: raised', () => {
    logAt(26);
    const fs_ = unsynced(26);
    assert.equal(fs_.length, 1, 'one finding');
    const [f] = fs_;
    assert.equal(f.severity, 'medium');
    assert.equal(f.subject, 'log-sync', 'a subject that stays put, so an ack holds while the hours tick');
    assert.match(f.detail, /^run\/log's newest line is (25|26) h past the log's first line \(\S+\), and it has never been synced: those lines are on this machine's disk alone$/);
    assert.match(f.suggestion, /^run devteam\.mjs log-sync now/);
  });

  await t.test('wait says it on its report, though it is medium and wakes nothing', () => {
    const out = waitAt(26);
    assert.match(out, /^ {2}finding log-unsynced log-sync: run\/log's newest line is \d+ h past .*; run devteam\.mjs log-sync now/m, out);
    assert.match(out, /then: the tick/);
  });

  let stamp;
  await t.test('log-sync pushes: cleared at once, and wait no longer says it', () => {
    assert.match(raw(['log-sync'], 27), /synced \d+ file\(s\) to chore-log/);
    stamp = Date.parse(/^chore-log: log through (\S+)$/.exec(F.g(['log', '-1', '--format=%s', 'refs/remotes/origin/chore-log'], old))[1]);
    assert.ok(Math.abs(stamp - (startedAt + 27 * H)) < H, 'the sync is stamped with the kit clock');
    assert.deepEqual(unsynced(27), []);
    assert.doesNotMatch(waitAt(27), /log-unsynced/);
  });

  await t.test('nothing new to send: quiet however long ago the sync was', () => {
    // 60 h on, the sync is 33 h old, but every line in run/log is older than it
    assert.deepEqual(unsynced(60), []);
  });

  await t.test('the comparison: run/log\'s newest line against origin/chore-log\'s stamp, over 24 h', () => {
    logAt(27 + 23.5);
    assert.deepEqual(unsynced(27 + 23.5), [], 'a line 23.5 h past the sync');
    assert.deepEqual(unsynced(80), [], 'and still quiet later: the newest line counts, not the clock');
    logAt(27 + 24.5);
    const [f] = unsynced(27 + 24.5);
    assert.ok(f, 'a line 24.5 h past the sync');
    assert.equal(f.detail, `run/log's newest line is 24 h past origin's chore-log (log through ${new Date(stamp).toISOString()}): those lines are on this machine's disk alone`);
  });

  await t.test('no origin/chore-log ref: the last merged chore-log act counts', () => {
    F.g(['update-ref', '-d', 'refs/remotes/origin/chore-log'], old);
    const at = new Date(startedAt + 52 * H);
    const file = path.join(old, 'docs/devteam/run/log', `supervisor-${at.toISOString().slice(0, 7)}.jsonl`);
    fs.appendFileSync(file, line({ id: `a-${at.toISOString().slice(0, 10).replace(/-/g, '')}-${at.toISOString().slice(11, 23).replace(/[:.]/g, '')}-supervisor`, type: 'act', op: 'new', at: at.toISOString(), by: 'supervisor', class: 'merge-chore', what: 'merged chore-log at 0123456789ab', refs: ['chore-log'], reversible: false }));
    assert.deepEqual(unsynced(52), [], 'merged an hour before the newest line');
    logAt(77);
    const [f] = unsynced(77);
    assert.ok(f, 'a line 25 h past that merge');
    assert.match(f.detail, /^run\/log's newest line is (24|25) h past the last merged chore-log \(merged \S+\): those lines/);
  });

  await t.test('log-sync again: cleared', () => {
    assert.match(raw(['log-sync'], 78), /synced \d+ file\(s\) to chore-log/);
    assert.deepEqual(unsynced(78), []);
  });
});
