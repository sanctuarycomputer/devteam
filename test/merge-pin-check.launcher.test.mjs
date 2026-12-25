// merge's pin check (kit-957; kit-sync@2's checks, kit-install@1). Checks are numbered as in the
// ticket's spec (M1 to M9). Each test is a fixture instance (the kit copied in, init, main pushed to a
// bare origin, forge "git", upstream_base v0.100.0, main pinned to 0.100.0) merging chore PRs as the
// supervisor, against test/lib/fake-registry.mjs (a loopback registry, a fake npm first on PATH, and
// statements signed by the fake's own test CA) and a fake upstream of this file's: the kit at v0.100.0,
// v0.101.0 (one governance file changed) and v1.0.0 (the launcher's marker as devteam.mjs's second
// line), all on its main, reached through url.insteadOf in the registry's HOME.
// This part: the launcher's pin installed before the merge, and a layout-1 sync.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './lib/kit-1204-merge-pin-check.mjs';

const { g, integrityOf, folderOf, instance, sync, NAME } = await setup();

test('M5 a sync to a tag that carries the launcher needs its pin, verified, installed before the merge; current switches right after (the launcher\'s pin, installed before the merge)', async () => {
  const I = await instance('m5');
  const before = I.tip();
  // no pin bump: refused
  const A = sync(I, 'v1.0.0', { pin: undefined });
  const a = I.dt(A.args);
  assert.notEqual(a.status, 0, 'M5 no pin: refused');
  assert.match(a.out, /v1\.0\.0 carries the launcher \(layout 2\), so its sync must pin it: run devteam\.mjs package pin v1\.0\.0/, 'M5 no pin: named, with the fix');
  g(['worktree', 'remove', '--force', A.w], I.root);
  g(['branch', '-q', '-D', 'chore-devteam-sync-v1.0.0'], I.root);
  // pinned, but the install before the merge fails (.kit can't be made): refused, nothing lands
  const B = sync(I, 'v1.0.0');
  fs.writeFileSync(I.kitTree, 'not a folder\n');
  const b = I.dt(B.args);
  assert.notEqual(b.status, 0, `M5 a failed install before: refused (${b.out})`);
  assert.match(b.out, /the install of @sanctuarycomputer\/devteam@1\.0\.0 \(layout 2\) before the merge failed, so nothing merged/, 'M5 a failed install before: named');
  assert.equal(I.tip(), before, 'M5 a failed install before: nothing landed');
  fs.rmSync(I.kitTree);
  // pinned and verified: installed into its own folder before the merge, current switched after
  const r = I.dt(B.args);
  assert.equal(r.status, 0, `M5 merges: ${r.out}`);
  const into = r.stdout.indexOf(`package install: installed ${NAME}@1.0.0 into ${path.join(I.kitTree, folderOf('1.0.0'))} (layout 2), verified`);
  assert.ok(into >= 0, `M5 installed into its folder before the merge (${r.stdout})`);
  const merged = r.stdout.indexOf('merged chore-devteam-sync-v1.0.0');
  const landed = r.stdout.indexOf(`pin: package install: installed ${NAME}@1.0.0 (layout 2) in docs/devteam/.kit/${folderOf('1.0.0')}`);
  assert.ok(into < landed && landed < merged, 'M5 the install ran before the landing and current switched after it');
  assert.equal(I.current(), folderOf('1.0.0'), 'M5 current names the new folder');
});

test('M1 a layout-1 sync carrying its pin: checked, adopted without an answer, the act records the pin, installed after the merge', async () => {
  const I = await instance('m1');
  const P = sync(I, 'v0.101.0');
  const r = I.dt(P.args);
  assert.equal(r.status, 0, `M1 merges: ${r.out}`);
  assert.match(r.stdout, /approved by settings\.upstream_sync "adopt"/, 'M1 adopted under "adopt", no answer');
  assert.match(r.stdout, /pin: @sanctuarycomputer\/devteam@0\.101\.0 \(layout 1\) is the registry's, with its provenance; it installs after the merge/, 'M1 the pin is checked');
  const calls = I.reg.calls().map((c) => c.argv.join(' '));
  assert.ok(calls.some((c) => c.startsWith(`view ${NAME}@0.101.0 --json`)), 'M1 npm view asked for the pinned version');
  const act = I.acts().at(-1);
  assert.ok(act?.what.includes(`; pin ${NAME}@0.101.0 ${integrityOf('0.101.0')}`), `M1 the act records the version and integrity (${act?.what})`);
  assert.match(r.stdout, /pin: package install: installed @sanctuarycomputer\/devteam@0\.101\.0 \(layout 1\) in docs\/devteam\/\.kit\//, 'M1 installed after the merge');
  assert.ok(r.stdout.indexOf('pin: package install') < r.stdout.indexOf('merged chore-devteam-sync-v0.101.0'), 'M1 the merge is reported last');
  assert.equal(I.current(), folderOf('0.101.0'), "M1 current is the new pin's folder");
});
