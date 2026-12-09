// An instance syncs layout-1 releases with the pin, end to end (kit-959; DIST-S2, design kit-package-dist
// D7; kit-sync@2 and kit-install@1 as kit-955 to kit-958 built them). One fixture home lives through the
// whole file, so its tests run in order and each starts where the one before left it (a red one leaves
// the rest red too; read the first). Checks are numbered as in the ticket's spec (E1 to E5).
//   the home   bareProject, pushed to a bare origin, forge "git", upstream_base v1.0.0, no pin yet;
//              every command runs its own kit as the supervisor, as the supervisor runs a sync:
//              chore start devteam-sync-<tag> (which pins), the copy, chore pr, merge --chore
//   upstream   the kit at v1.0.0 to v1.0.5, each tag on its main, reached through url.insteadOf in the
//              registry's HOME: v1.0.1 to v1.0.4 change governance/quality.md, v1.0.2 also the
//              dashboard's start line (so a running dashboard restarts into the copied kit), and v1.0.5
//              carries the launcher's marker as devteam.mjs's second line
//   registry   test/lib/fake-registry.mjs, copied with a fixture folder of this file's own beside it
//              (its registry/ holds 1.0.0 to 1.0.5, 1.0.5 layout 2, each statement naming upstream's
//              commit for its tag), so the fake serves these versions unchanged: a loopback registry,
//              a fake npm first on PATH and statements signed by its own test CA
// Ports: +41/42 the dashboard's hub and base (one dashboard, E2 to E4)
// This part: E4 and E5. Its before() replays E1's sync and E2's v1.0.2 merge on its own home, with their
// commands, waits and registry failures and no assertions (ruling d-20261204-073718870-supervisor); a
// replayed step whose exit isn't the one E1 or E2 asserts fails the part.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './lib/kit-1204-package-sync-e2e.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { reg, sleep, within, MARK, NAME, ranInstall, integrityOf, folderOf, pairOf, H, strip, pairAt, copyKit, start, pr, hello, dashboard } = await setup();
let D = null;

before(async () => {
  const S1 = start('v1.0.1');
  copyKit(S1.w, 'v1.0.1');
  pr('v1.0.1');
  const r1 = H.dt(H.mergeArgs('v1.0.1'));
  if (r1.status !== 0) throw new Error(`replay: E1's merge exited ${r1.status}, E1 asserts 0: ${r1.out}`);
  H.catchUp();
  D = await dashboard();
  await reg.fail('unreachable');
  let S2;
  try { S2 = start('v1.0.2'); } finally { await reg.fail(null); }
  copyKit(S2.w, 'v1.0.2');
  pr('v1.0.2');
  await reg.fail('unreachable');
  let r2;
  try { r2 = H.dt(H.mergeArgs('v1.0.2')); } finally { await reg.fail(null); }
  if (r2.status !== 0) throw new Error(`replay: E2's merge exited ${r2.status}, E2 asserts 0: ${r2.out}`);
  H.catchUp();
  await within(() => D.starts().some((s) => s.line.includes('started (kit 1.0.2)')), 'replay: the dashboard restarted into the copied kit', 60000);
  await D.up('replay: the restarted dashboard answers with its kit', 60000);
  // kit-1204 (ruling a-20261204-144554830): the restarted dashboard's warm dashboard-data build, started as
  // it listens, is waited for here, as E3 gave it time in the whole file: a read of /api/data shares that
  // build; no assertion
  try { await (await fetch(`http://127.0.0.1:${D.port}/api/data`, { signal: AbortSignal.timeout(120000) })).arrayBuffer(); } catch {}
}, { timeout: 240000 });

test('E4 v1.0.4 whose copy deleted the pair is refused with the fix, then merges after package pin; the dashboard ran throughout and never restarted into an install', { timeout: 240000 }, async () => {
  const before = H.tip();
  const S = start('v1.0.4');
  assert.match(S.said, /package pin v1\.0\.4: pinned/, 'E4 chore start pinned it');
  copyKit(S.w, 'v1.0.4', 'whole');
  assert.deepEqual(pairAt(S.w), { 'package.json': null, 'package-lock.json': null }, 'E4 the copy deleted the pair');
  pr('v1.0.4');
  const r = H.dt(H.mergeArgs('v1.0.4'));
  assert.notEqual(r.status, 0, `E4 refused: ${r.out}`);
  assert.match(r.out, /deletes the pin pair \(docs\/devteam\/package\.json, docs\/devteam\/package-lock\.json missing at its head\): restore main's pair \(git checkout origin\/main -- docs\/devteam\/package\.json docs\/devteam\/package-lock\.json, which needs no registry\) or run devteam\.mjs package pin v1\.0\.4/, 'E4 refused with the fix');
  assert.equal(H.tip(), before, 'E4 nothing landed');
  // the fix the refusal names: package pin in the sync's worktree
  H.ok(['package', 'pin', 'v1.0.4'], { cwd: S.w });
  pr('v1.0.4');
  const m = H.dt(H.mergeArgs('v1.0.4'));
  assert.equal(m.status, 0, `E4 merges after package pin: ${m.out}`);
  H.catchUp();
  assert.equal(H.atMain('package-lock.json'), strip(pairOf('1.0.4')['package-lock.json']), 'E4 main pins 1.0.4');
  await within(() => H.current() === folderOf('1.0.4'), 'E4 .kit/current names 1.0.4', 30000);
  // the dashboard: it answered after every merge, its watcher installed main's new pin unused, and every
  // process the loop started ran the home's own script, never an install's
  await D.up('E4 the dashboard answers after the merge', 30000);
  await within(() => /kit watch: installing main's pin @sanctuarycomputer\/devteam@1\.0\.4/.test(D.log()), "E4 the watcher saw main's new pin", 30000);
  await sleep(3000);
  const h = await within(() => hello(D.port), 'E4 the dashboard answers');
  assert.equal(fs.realpathSync(h.root), fs.realpathSync(H.root), 'E4 the dashboard serves the home');
  D.look();
  assert.doesNotMatch(D.log(), /restarting: [^\n]*\.kit\/current/, 'E4 no restart for a switch of .kit/current under layout 1');
  // kept running: never crashed, and every start but the first followed a restart it chose
  assert.doesNotMatch(D.log(), /crashed/, 'E4 the dashboard never crashed');
  assert.equal(D.starts().length, 1 + (D.log().match(/restarting: /g) ?? []).length, `E4 one start, then one per restart it chose (${D.starts().map((s) => s.line).join(' | ')})`);
  assert.equal(ranInstall(), null, "E4 nothing ran an install's script");
  assert.ok(D.seen.size >= 2, `E4 the first process and the one v1.0.2 started were read (${[...D.seen.keys()].join(', ')})`);
  const live = D.starts().at(-1);
  assert.ok(live && D.seen.has(live.pid), `E4 the live dashboard's process was read (${D.starts().map((s) => s.line).join(' | ')})`);
  const script = fs.realpathSync(path.join(H.root, 'docs/devteam/scripts/devteam.mjs'));
  for (const [pid, s] of D.seen) {
    assert.ok(!s.argv.some((a) => a.includes(`${path.sep}.kit${path.sep}`) || a.includes('node_modules')), `E4 process ${pid} runs no install (${s.argv.join(' ')})`);
    assert.equal(fs.realpathSync(s.argv[1]), script, `E4 process ${pid} runs the home's own script`);
  }
  await D.end();
});

test('E5 v1.0.5, a tag carrying the launcher, is refused without its pin, and merges with it, installed before the merge', { timeout: 240000 }, async () => {
  const before = H.tip();
  // the registry down while it starts: the pin is skipped, so the sync holds main's 1.0.4
  await reg.fail('unreachable');
  let S;
  try { S = start('v1.0.5'); } finally { await reg.fail(null); }
  assert.match(S.said, /package pin v1\.0\.5: skipped \(unreachable\)/, 'E5 the pin skipped at start');
  copyKit(S.w, 'v1.0.5');
  assert.equal(cliRead(fs.readFileSync, fs, path.join(S.w, 'docs/devteam/scripts/devteam.mjs'), 'utf8').split('\n')[1], MARK, "E5 the copy carries the launcher's marker");
  pr('v1.0.5');
  const r = H.dt(H.mergeArgs('v1.0.5'));
  assert.notEqual(r.status, 0, `E5 refused without its pin: ${r.out}`);
  assert.match(r.out, /v1\.0\.5 carries the launcher \(layout 2\), so its sync must pin it: run devteam\.mjs package pin v1\.0\.5/, 'E5 refused naming the launcher and the fix');
  assert.equal(H.tip(), before, 'E5 nothing landed');
  H.ok(['package', 'pin', 'v1.0.5'], { cwd: S.w });
  assert.deepEqual(pairAt(S.w), pairOf('1.0.5'), 'E5 package pin wrote the layout-2 pair');
  pr('v1.0.5');
  const m = H.dt(H.mergeArgs('v1.0.5'));
  assert.equal(m.status, 0, `E5 merges with its pin: ${m.out}`);
  H.catchUp();
  assert.match(m.stdout, /pin: @sanctuarycomputer\/devteam@1\.0\.5 \(layout 2\) is the registry's, with its provenance; it installs before the merge/, 'E5 checked strict');
  // the before-merge install's own line (--into its folder, no "pin: " before it), not the
  // "pin: package install: …" line the install after a landing prints
  const installedAt = m.stdout.search(/^package install: installed @sanctuarycomputer\/devteam@1\.0\.5 into \S*\/\.kit\/1\.0\.5-[0-9a-f]{12} \(layout 2\), verified$/m);
  assert.ok(installedAt >= 0 && installedAt < m.stdout.indexOf('merged chore-devteam-sync-v1.0.5'), `E5 installed before the merge (${m.stdout})`);
  const act = H.acts().at(-1);
  const rec = H.record(folderOf('1.0.5'));
  assert.ok(rec.integrity_ok && rec.provenance_ok && rec.layout === 2, 'E5 its verified.json');
  assert.ok(rec.at < act.created_at, `E5 verified (${rec.at}) before the merge's act (${act.created_at})`);
  assert.equal(H.current(), folderOf('1.0.5'), 'E5 .kit/current switched to 1.0.5 after the merge');
  assert.equal(fs.readlinkSync(path.join(reg.home, '.devteam', 'hub', 'current')), folderOf('1.0.5'), "E5 the hub's current switched to 1.0.5 (layout 2)");
  assert.ok(act.what.includes(`; pin ${NAME}@1.0.5 ${integrityOf('1.0.5')}`), `E5 the act holds the version and integrity (${act.what})`);
  assert.equal(ranInstall(), null, "E5 nothing ran an install's script");
});
