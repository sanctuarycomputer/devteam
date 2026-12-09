// devteam.mjs browser (kit-316 F3): the restart-heavy checks split from test/browser.test.mjs so each
// browser test file stays well inside CI's 300 s per-file watchdog: the start-lock, leftover-Chrome and
// stale-lock checks on project q, and K1's run.env round trip. The CLI runs async, never through a
// blocking call: the fixture site lives in this process and must keep answering Chrome.
// This file: L3 to K1, split from test/browser-profiles.test.mjs (kit-1207), its setup in
// test/lib/kit-1207-browser-profiles.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { until } from './lib/kit.mjs';
import { canDrive } from './lib/chrome.mjs';
import { tmp, site, k, q, cli, newHome, alive, sessionName, readState, previewRec, cmdline, startCli, started, statusJson, stopped, deadPid, plantState, carries, leftoverOn, startLock, plantStartLock, plantLock, clearStartLocks, profilesFile } from './lib/kit-1207-browser-profiles.mjs';
import { cliRead } from './lib/cli-source.mjs';

// CI's Node 22 and 24 jobs have Chrome: there the file must run, never skip.
const mustRun = !!process.env.CI && Number(process.versions.node.split('.')[0]) >= 22;
const skip = canDrive ? false : 'needs Chrome and Node 22+';
const opts = { skip, timeout: 120000 };
if (mustRun && !canDrive) test('Chrome is needed on CI\'s Node 22+', () => assert.fail('Chrome is needed on CI\'s Node 22+: this file must run there, not skip'));
profilesFile({ sweep: true });

test('L3 a dead owner\'s lock that can\'t be taken still times out; one that can\'t be removed is no crash', opts, async () => {
  await stopped(q);
  const token = `${deadPid()}-0123456789abcdef`;
  try {
    // the take fails (the hook refuses the rename): the wait still ends, never spins (T5-2)
    plantStartLock(q, token);
    const r = await startCli(q, { DEVTEAM_TEST_BROWSER_LOCK_WAIT_MS: '2000', DEVTEAM_TEST_BROWSER_LOCK_TAKE_FAIL: '1' });
    assert.equal(r.status, 1, `start exited ${r.status}`);
    assert.match(r.err, /timed out waiting/);
    assert.ok(r.ms < 20000, `the refusal took ${r.ms} ms`);
    assert.equal(cliRead(fs.readFileSync, fs, path.join(startLock(q), 'owner'), 'utf8'), token, 'the planted token is still in place');
    clearStartLocks(q);
    // a read-only lock folder: the rename takes it off its path, the removal fails, and the start goes
    // on rather than throwing (as root the removal works, and this half proves only the start)
    plantStartLock(q, token);
    fs.chmodSync(startLock(q), 0o555);
    const s = await startCli(q);
    assert.equal(s.status, 0, `start: ${s.err || s.out}`);
  } finally { clearStartLocks(q); }
  await stopped(q);
});

// Both refusals that name a foreign lock's host print it cleaned and cut (T5-4): one with a same-uid
// process holding the profile, one where the processes can't be listed (the hook).
test('I5 a refused start names the lock\'s host cleaned and cut', opts, async () => {
  await stopped(q);
  fs.rmSync(q.state, { force: true });
  const words = `evil?host${'h'.repeat(91)}…`;
  const holder = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', '--', `--user-data-dir=${q.profile}`], { stdio: 'ignore' });
  try {
    await until(() => carries(holder.pid, q), 'the holder');
    plantLock(q, `evil\nhost${'h'.repeat(400)}-1234`);
    const held = await startCli(q);
    assert.equal(held.status, 1, held.out);
    assert.ok(held.err.includes(`locked by host ${words} and a process here (pid ${holder.pid})`), 'the held refusal names the host cleaned and cut');
    assert.ok(!held.err.includes('evil\nhost'), 'no raw newline from the host');
  } finally { holder.kill('SIGKILL'); }
  await new Promise((r) => (holder.exitCode !== null || holder.signalCode !== null ? r() : holder.once('exit', r)));
  try {
    plantLock(q, `evil\nhost${'h'.repeat(400)}-1234`);
    const unlisted = await startCli(q, { DEVTEAM_TEST_BROWSER_PROCS_UNLISTED: '1' });
    assert.equal(unlisted.status, 1, unlisted.out);
    assert.ok(unlisted.err.includes(`locked by host ${words}, and this machine's processes couldn't be listed`), 'the unlisted refusal names the host cleaned and cut');
    assert.ok(!unlisted.err.includes('evil\nhost'), 'no raw newline from the host');
  } finally { fs.rmSync(path.join(q.profile, 'SingletonLock'), { force: true }); }
  await stopped(q);
});

test('I4 a lock\'s host is cleaned and cut in what is printed', opts, async () => {
  await stopped(q);
  fs.rmSync(q.state, { force: true });
  const NOTE = 'Cleared a stale SingletonLock left by host ';
  plantLock(q, `evil\nhost${'h'.repeat(400)}-1234`);
  await started(q);
  const note = (await statusJson(q)).notes.find((n) => n.startsWith(NOTE));
  assert.ok(note, 'the stale-lock note is there');
  assert.ok(note.length <= 300, `the note is ${note.length} characters`);
  assert.doesNotMatch(note, /[\x00-\x1f\x7f]/, 'no control character');
  const cut = `evil?host${'h'.repeat(91)}`;
  assert.equal(cut.length, 100);
  assert.ok(note.includes(`${cut}…`), 'the host is cleaned and cut to 100 characters, then …');
  await stopped(q);
  plantLock(q, `${'a'.repeat(100)}-1234`);
  await started(q);
  const whole = (await statusJson(q)).notes.find((n) => n.startsWith(NOTE));
  assert.ok(whole?.includes(`left by host ${'a'.repeat(100)}.`), 'a 100-character host is printed whole');
  await stopped(q);
});

// final-1b S1: a start whose first daemon fails its view-port bind (another preview took the port) is
// relaunched; the daemon that comes up still reports what the start did. The hook makes the first
// daemon's bind fail once (T4-1).
test('G1b-relaunch a leftover killed by a start that relaunched still says restarted', opts, async () => {
  await stopped(q);
  fs.rmSync(q.state, { force: true });
  const marker = path.join(tmp, 'bind-failed-g1b');
  const { c, own, ownTemp, end } = leftoverOn(q);
  let left;
  try {
    await until(() => carries(c.pid, q), 'the leftover Chrome up');
    await ownTemp();
    plantState(q, c.pid);
    await started(q, { DEVTEAM_TEST_BROWSER_BIND_FAIL: marker });
    assert.ok(fs.existsSync(marker), 'the first daemon failed its bind: the start relaunched');
    assert.equal(alive(c.pid), false, 'the leftover Chrome is gone');
    assert.equal((await statusJson(q)).restarted, true);
    await stopped(q);
  } finally { left = await end(); }
  assert.deepEqual(left, [], 'the killed leftover left nothing loose in the temp folder');
  assert.equal(fs.existsSync(own), false, "the leftover's own folder is removed with it");
});

test('I4-relaunch a stale lock cleared by a start that relaunched is still noted', opts, async () => {
  await stopped(q);
  fs.rmSync(q.state, { force: true });
  const marker = path.join(tmp, 'bind-failed-i4');
  plantLock(q, 'a-b-c-1234');
  await started(q, { DEVTEAM_TEST_BROWSER_BIND_FAIL: marker });
  assert.ok(fs.existsSync(marker), 'the first daemon failed its bind: the start relaunched');
  const s = await statusJson(q);
  assert.ok(s.notes.includes('Cleared a stale SingletonLock left by host a-b-c.'), JSON.stringify(s.notes));
  await stopped(q);
});

test('K1 run.env reaches the daemon', opts, async () => {
  const other = newHome();
  const env = { ...k.env, HOME: other };
  delete env.DEVTEAM_TEST;
  delete env.DEVTEAM_TEST_BROWSER_ALLOW;
  env.DEVTEAM_CLAIM_TOKEN = 'zq-claim'; // T2-4: in the tmux server's own environment, so every window inherits it
  const made = spawnSync('tmux', ['new-session', '-d', '-s', sessionName(k)], { env, encoding: 'utf8', cwd: k.old });
  assert.equal(made.status, 0, made.stderr);
  await started(k, { DEVTEAM_CLAIM_TOKEN: 'zq-claim' });
  const s = readState(k);
  const rec = previewRec(k, s.preview);
  assert.ok(rec.run.env.DEVTEAM_TEST_BROWSER_ALLOW, JSON.stringify(Object.keys(rec.run.env)));
  assert.equal(rec.run.env.DEVTEAM_CLAIM_TOKEN, undefined);
  assert.ok(!JSON.stringify(rec).includes('zq-claim'));
  assert.ok(cmdline(s.chrome_pid).includes(`--user-data-dir=${k.profile}`), 'the daemon took the test HOME from run.env');
  assert.equal(fs.existsSync(path.join(other, '.devteam')), false, 'nothing under the session\'s HOME');
  assert.equal((await statusJson(k)).tabs, 1);
  // T2-4: the daemon keeps only the allow-list, so neither it nor Chrome holds the token. Names only:
  // the environment's values are never printed.
  const names = (pid) => cliRead(fs.readFileSync, fs, `/proc/${pid}/environ`, 'utf8').split('\0').filter(Boolean).map((x) => x.slice(0, x.indexOf('=')));
  for (const [who, pid] of [['the daemon', s.daemon_pid], ['Chrome', s.chrome_pid]]) {
    const n = names(pid);
    assert.ok(n.includes('DEVTEAM_TEST_BROWSER_ALLOW'), `${who} has the allow-list's names`);
    assert.ok(!n.includes('DEVTEAM_CLAIM_TOKEN'), `${who} holds no DEVTEAM_CLAIM_TOKEN`);
  }
  // K1's second half: the guard lets the fixture port through, which the daemon knows only from run.env
  const o = await cli(k, ['open', `${site.origin}/`]);
  assert.equal(o.status, 0, o.err || o.out);
});
