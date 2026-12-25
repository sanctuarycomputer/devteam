// package pin (kit-955, kit-install@1, decision 2 of kit-package-dist): the pin pair written from the
// registry's manifest, npmRun's calling rules, the best-effort skips and their finding, chore start's
// call for a kit sync, and the .kit ignore line. Checks are numbered as in the ticket's spec (C1 to C10).
// Every run is against test/lib/fake-registry.mjs: a loopback registry and a fake npm first on PATH.
// This part: chore start's pin and the .kit ignore line (C7 to C10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { kit } from './lib/kit.mjs';
import { startFakeRegistry } from './lib/fake-registry.mjs';
import { setup } from './lib/kit-1204-package-pin.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { SRC, scratch, GIT, instance, expected, onMain } = await setup();

test('C7 chore start devteam-sync-<tag> pins in the new worktree and prints the line; another slug pins nothing', async () => {
  const I = instance('c7', { syncOn: true });
  const reg = await startFakeRegistry();
  try {
    const env = { ...reg.env(I.clean), DEVTEAM_ROLE: 'supervisor' };
    const want = await expected(reg, '0.101.0');
    let r = I.dt(['chore', 'start', 'devteam-sync-v0.101.0'], env);
    assert.equal(r.status, 0, `C7 the chore starts: ${r.stderr}`);
    const wt = path.join(I.root, '.worktrees', 'chore-devteam-sync-v0.101.0');
    assert.equal(fs.realpathSync(r.stdout.trim()), fs.realpathSync(wt), 'C7 stdout is the worktree, as before');
    assert.match(r.stderr, /package pin v0\.101\.0: pinned @sanctuarycomputer\/devteam@0\.101\.0/, 'C7 the pin\'s line is printed');
    assert.deepEqual(I.pair(path.join(wt, 'docs', 'devteam')), want.pair, 'C7 the worktree holds the pair');
    assert.deepEqual(I.pair(), { 'package.json': null, 'package-lock.json': null }, 'C7 the main checkout is untouched');
    let calls = reg.calls().length;
    // started again, the worktree isn't new: no pin
    r = I.dt(['chore', 'start', 'devteam-sync-v0.101.0'], env);
    assert.equal(r.status, 0, `C7 the same chore again: ${r.stderr}`);
    assert.doesNotMatch(r.stderr, /package pin/, 'C7 a worktree not new prints no pin line');
    assert.equal(reg.calls().length, calls, 'C7 a worktree not new calls no npm');
    calls = reg.calls().length;
    r = I.dt(['chore', 'start', 'notes-pin'], env);
    assert.equal(r.status, 0, `C7 another chore starts: ${r.stderr}`);
    assert.doesNotMatch(r.stderr, /package pin/, 'C7 another slug prints no pin line');
    assert.equal(reg.calls().length, calls, 'C7 another slug calls no npm');
    assert.deepEqual(I.pair(path.join(I.root, '.worktrees', 'chore-notes-pin', 'docs', 'devteam')), { 'package.json': null, 'package-lock.json': null }, 'C7 another slug writes no pin');
  } finally { await reg.close(); }
});

test('C8 a pin that fails never stops the chore from starting', async () => {
  const I = instance('c8', { syncOn: true });
  onMain(I, { package_source: 'npm' });
  const reg = await startFakeRegistry({ fail: 'unreachable' });
  try {
    const env = { ...reg.env(I.clean), DEVTEAM_ROLE: 'supervisor' };
    // fails: the pin command exits 1, and the line says the chore goes on
    for (const [slug, e, says, fails] of [
      ['devteam-sync-v0.100.0', env, /package pin v0\.100\.0: skipped \(unreachable\)/, false],
      ['devteam-sync-v0.99.0', { ...env, DEVTEAM_NPM_REGISTRY: 'http://localhost:1/' }, /DEVTEAM_NPM_REGISTRY/, true],
      ['devteam-sync-v1.0.0', { ...env }, null, false],
      ['devteam-sync-nightly', env, /is not a release tag vX\.Y\.Z/, true],
    ]) {
      if (says === null) {
        // npm missing: a PATH holding git alone
        const bin = scratch('git-only');
        fs.symlinkSync(GIT, path.join(bin, 'git'));
        e.PATH = bin;
      }
      const r = I.dt(['chore', 'start', slug], e);
      assert.equal(r.status, 0, `C8 ${slug}: the chore starts (${r.stderr})`);
      assert.ok(fs.existsSync(path.join(I.root, '.worktrees', `chore-${slug}`, 'docs', 'devteam', 'scripts', 'devteam.mjs')), `C8 ${slug}: its worktree is there`);
      assert.match(r.stderr, says ?? /skipped \(no-npm\)/, `C8 ${slug}: the pin's line says why`);
      assert.equal(/; the chore goes on\n/.test(r.stderr), fails, `C8 ${slug}: the line says the chore goes on only when the pin failed`);
      assert.deepEqual(I.pair(path.join(I.root, '.worktrees', `chore-${slug}`, 'docs', 'devteam')), { 'package.json': null, 'package-lock.json': null }, `C8 ${slug}: no pair written`);
    }
  } finally { await reg.close(); }
});

test('C9 the kit as shipped (SYNC_PINS true since kit-957): chore start devteam-sync-<tag> pins in the new worktree', async () => {
  assert.equal(SRC.split('const SYNC_PINS = true;').length, 2, 'C9 the kit ships SYNC_PINS true, once');
  assert.equal(SRC.split('const SYNC_PINS = false;').length, 1, 'C9 and never false');
  const I = instance('c8b');
  const reg = await startFakeRegistry();
  try {
    const r = I.dt(['chore', 'start', 'devteam-sync-v0.101.0'], { ...reg.env(I.clean), DEVTEAM_ROLE: 'supervisor' });
    assert.equal(r.status, 0, `C9 the chore starts: ${r.stderr}`);
    assert.match(r.stderr, /package pin v0\.101\.0: pinned/, "C9 the pin's line");
    assert.notDeepEqual(I.pair(path.join(I.root, '.worktrees', 'chore-devteam-sync-v0.101.0', 'docs', 'devteam')), { 'package.json': null, 'package-lock.json': null }, "C9 a pair in the sync's worktree");
  } finally { await reg.close(); }
});

test('C10 docs/devteam/.gitignore holds .kit beside run/: a file under .kit and a symlink named .kit are ignored', () => {
  const I = instance('c9');
  fs.mkdirSync(path.join(I.kitDir, '.kit', '0.101.0-abc'), { recursive: true });
  fs.writeFileSync(path.join(I.kitDir, '.kit', '0.101.0-abc', 'verified.json'), '{}\n');
  const ignored = (p) => spawnSync('git', ['check-ignore', '-q', '--no-index', p], { cwd: I.root }).status === 0;
  assert.ok(ignored('docs/devteam/.kit/0.101.0-abc/verified.json'), 'C10 a file under docs/devteam/.kit is ignored');
  assert.equal(I.g(['status', '--porcelain', '--untracked-files=all']), '', 'C10 git status shows nothing under .kit');
  fs.rmSync(path.join(I.kitDir, '.kit'), { recursive: true });
  fs.symlinkSync(scratch('elsewhere'), path.join(I.kitDir, '.kit'));
  assert.ok(ignored('docs/devteam/.kit'), 'C10 a symlink named .kit is ignored too');
  // and the kit's own file says it in those words
  const lines = cliRead(fs.readFileSync, fs, path.join(kit, '.gitignore'), 'utf8').split('\n');
  assert.ok(lines.includes('run/'), 'C10 run/ is still there');
  assert.ok(lines.includes('.kit'), 'C10 the line is .kit, with no slash');
});
