// devteam.mjs browser (kit-316 F3): the restart-heavy checks split from test/browser.test.mjs so each
// browser test file stays well inside CI's 300 s per-file watchdog: the restart checks on project q (a
// leftover Chrome, an unusable state.json, the start lock). The CLI runs async, never through a blocking
// call: the fixture site lives in this process and must keep answering Chrome.
// This file: G1b to L2; test/browser-profiles.locks.test.mjs L3 to K1 and
// test/browser-profiles.credentials.test.mjs the p chain and J2 (kit-1207). Their setup is
// test/lib/kit-1207-browser-profiles.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { until } from './lib/kit.mjs';
import { canDrive } from './lib/chrome.mjs';
import { validate } from './fixtures/browser/check.mjs';
import { site, q, cli, ok, alive, readState, startCli, started, statusJson, stopped, deadPid, plantState, carries, leftoverOn, startLock, plantStartLock, profilesFile } from './lib/kit-1207-browser-profiles.mjs';
import { cliRead } from './lib/cli-source.mjs';

// CI's Node 22 and 24 jobs have Chrome: there the file must run, never skip.
const mustRun = !!process.env.CI && Number(process.versions.node.split('.')[0]) >= 22;
const skip = canDrive ? false : 'needs Chrome and Node 22+';
const opts = { skip, timeout: 120000 };
if (mustRun && !canDrive) test('Chrome is needed on CI\'s Node 22+', () => assert.fail('Chrome is needed on CI\'s Node 22+: this file must run there, not skip'));
profilesFile({ sweep: true });

test('G1b a leftover Chrome is killed by the next start', opts, async () => {
  await stopped(q);
  fs.rmSync(q.state, { force: true });
  const { c, own, ownTemp, end } = leftoverOn(q);
  let left;
  try {
    await until(() => carries(c.pid, q), 'the leftover Chrome up');
    await ownTemp();
    // only the planted chrome_pid can find it: no SingletonLock names it (T3-3). Chrome writes its lock
    // a moment after it starts, so wait for it first, or the removal races the write.
    const lock = path.join(q.profile, 'SingletonLock');
    await until(() => { try { return fs.readlinkSync(lock) === `${os.hostname()}-${c.pid}`; } catch { return false; } }, 'the leftover holds its SingletonLock');
    fs.rmSync(lock, { force: true });
    plantState(q, c.pid);
    await started(q);
    assert.equal(alive(c.pid), false, 'the leftover Chrome is gone');
    assert.equal((await statusJson(q)).restarted, true);
    await stopped(q);
  } finally { left = await end(); }
  assert.deepEqual(left, [], 'the killed leftover left nothing loose in the temp folder');
  assert.equal(fs.existsSync(own), false, "the leftover's own folder is removed with it");
});

// The supervisor's ruling (m-20261119-112945313): an older devteam.mjs reads a new state.json as one
// missing a field it requires. A state.json without control_port stands in for that here.
test('R1 a state.json the reader can\'t use restarts, never crashes', opts, async () => {
  await stopped(q);
  await started(q);
  const s1 = readState(q);
  // the old form, with cdp_port, reaches the same daemon: status sees it running, and a verb that
  // needs the daemon starts none (T3-1)
  fs.writeFileSync(q.state, JSON.stringify({ ...s1, cdp_port: 1 }));
  assert.equal((await statusJson(q)).running, true, 'status reads the old form as running');
  await ok(q, ['open', `${site.origin}/`]);
  assert.equal(readState(q).daemon_pid, s1.daemon_pid, 'the old form is accepted with no restart');
  // a state.json the reader can't use: a fresh daemon, no crash
  const unusable = { ...s1 };
  delete unusable.control_port;
  fs.writeFileSync(q.state, JSON.stringify(unusable));
  const r = await cli(q, ['open', `${site.origin}/`]);
  assert.equal(r.status, 0, `open exited ${r.status}`);
  assert.ok(!(r.out + r.err).includes('    at '), 'no stack line');
  assert.ok(!(r.out + r.err).includes('TypeError'), 'no TypeError');
  const s2 = readState(q);
  assert.notEqual(s2.daemon_pid, s1.daemon_pid, 'a fresh daemon');
  assert.deepEqual(validate('state', s2), []);
  assert.equal('cdp_port' in s2, false, 'no cdp_port');
  await until(() => !alive(s1.daemon_pid) && !alive(s1.chrome_pid), 'the old daemon and its Chrome gone');
  assert.equal((await statusJson(q)).tabs, 1);
  // a cdp_port that is present must be a port: 0 is unusable, so a fresh daemon, no crash (T3-2)
  fs.writeFileSync(q.state, JSON.stringify({ ...s2, cdp_port: 0 }));
  const z = await cli(q, ['open', `${site.origin}/`]);
  assert.equal(z.status, 0, `open exited ${z.status}`);
  assert.ok(!(z.out + z.err).includes('    at '), 'no stack line');
  assert.ok(!(z.out + z.err).includes('TypeError'), 'no TypeError');
  const s3 = readState(q);
  assert.notEqual(s3.daemon_pid, s2.daemon_pid, 'cdp_port 0: a fresh daemon');
  assert.deepEqual(validate('state', s3), []);
  await until(() => !alive(s2.daemon_pid) && !alive(s2.chrome_pid), 'the cdp_port 0 daemon and its Chrome gone');
  assert.equal((await statusJson(q)).tabs, 1);
  await stopped(q);
});

test('L1 a dead owner\'s start lock is taken at once', opts, async () => {
  await stopped(q);
  plantStartLock(q, `${deadPid()}-0123456789abcdef`);
  try {
    const r = await startCli(q);
    assert.equal(r.status, 0, `start: ${r.err || r.out}`);
    assert.ok(r.ms < 30000, `start took ${r.ms} ms`);
    assert.equal(fs.existsSync(startLock(q)), false, 'the start lock is gone');
  } finally { fs.rmSync(startLock(q), { recursive: true, force: true }); }
  await stopped(q);
});

test('L2 a live owner\'s lock, or a garbage token, is not taken', opts, async () => {
  await stopped(q);
  const sleep = spawn('sleep', ['600'], { detached: true, stdio: 'ignore' });
  try {
    // a live owner, a garbage token, and pid 0 (not a positive integer, so not a dead owner: T5-1)
    for (const token of [`${sleep.pid}-0123456789abcdef`, 'abc', '0-0123456789abcdef']) {
      plantStartLock(q, token);
      const r = await startCli(q, { DEVTEAM_TEST_BROWSER_LOCK_WAIT_MS: '2000' });
      assert.equal(r.status, 1, `start with owner ${token} exited ${r.status}`);
      assert.match(r.err, /timed out waiting/);
      assert.equal(cliRead(fs.readFileSync, fs, path.join(startLock(q), 'owner'), 'utf8'), token, 'the planted token is still in place');
      fs.rmSync(startLock(q), { recursive: true, force: true });
    }
  } finally {
    try { sleep.kill('SIGKILL'); } catch {}
    fs.rmSync(startLock(q), { recursive: true, force: true });
  }
  await stopped(q);
});
