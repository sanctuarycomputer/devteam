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
// This part: E1 to E3 on one home; its dashboard starts in E2 and ends with E3 (E3 then checks it never
// crashed and started once per restart it chose, as E4 does over the whole file).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { setup } from './lib/kit-1204-package-sync-e2e.mjs';

const { reg, within, NAME, UP, integrityOf, folderOf, pairOf, H, strip, pairAt, copyKit, start, pr, dashboard } = await setup();
let D = null;

test('E1 v1.0.1: chore start pins it, the copy, merge --chore lands the pin, installs it verified in .kit, package status says so, and the act holds the version and integrity', { timeout: 240000 }, async () => {
  const S = start('v1.0.1');
  assert.match(S.said, /package pin v1\.0\.1: pinned @sanctuarycomputer\/devteam@1\.0\.1 \(layout 1, sha512-/, 'E1 chore start pinned the release it syncs');
  assert.deepEqual(pairAt(S.w), pairOf('1.0.1'), "E1 the worktree's pair is packagePinPair's for 1.0.1, the registry's integrity");
  copyKit(S.w, 'v1.0.1');
  pr('v1.0.1');
  const r = H.dt(H.mergeArgs('v1.0.1'));
  assert.equal(r.status, 0, `E1 the sync merges: ${r.out}`);
  H.catchUp();
  assert.match(r.stdout, /pin: @sanctuarycomputer\/devteam@1\.0\.1 \(layout 1\) is the registry's, with its provenance; it installs after the merge/, 'E1 merge checked the pin');
  assert.equal(H.atMain('package.json'), strip(pairOf('1.0.1')['package.json']), "E1 the pin landed: main's package.json");
  assert.equal(H.atMain('package-lock.json'), strip(pairOf('1.0.1')['package-lock.json']), "E1 the pin landed: main's package-lock.json");
  assert.equal(H.current(), folderOf('1.0.1'), 'E1 .kit/current names 1.0.1');
  const rec = H.record(folderOf('1.0.1'));
  assert.deepEqual([rec.version, rec.layout, rec.integrity, rec.integrity_ok, rec.provenance_ok, rec.provenance.commit], ['1.0.1', 1, integrityOf('1.0.1'), true, true, UP.commits['1.0.1']], 'E1 its verified.json');
  const st = JSON.parse(H.ok(['package', 'status', '--json']).stdout);
  assert.equal(st.pin?.version, '1.0.1', 'E1 package status: the pin');
  assert.equal(st.kit.current, folderOf('1.0.1'), 'E1 package status: current');
  assert.ok(st.kit.installs.some((i) => i.folder === folderOf('1.0.1') && i.verified), 'E1 package status: verified');
  const act = H.acts().at(-1);
  assert.ok(act?.what.includes(`; pin ${NAME}@1.0.1 ${integrityOf('1.0.1')}`), `E1 the merge act holds the version and integrity (${act?.what})`);
});

test('E2 v1.0.2 with the registry unreachable: chore start goes on unpinned, the sync merges with a finding, the old pin stays; a dashboard restarts into the copied kit', { timeout: 240000 }, async () => {
  D = await dashboard();
  await reg.fail('unreachable');
  let S;
  try { S = start('v1.0.2'); } finally { await reg.fail(null); }
  assert.match(S.said, /package pin v1\.0\.2: skipped \(unreachable\): [^\n]*left as they were/, 'E2 chore start: the pin skipped, the chore started');
  assert.deepEqual(pairAt(S.w), pairOf('1.0.1'), "E2 the worktree keeps main's pin");
  copyKit(S.w, 'v1.0.2');
  pr('v1.0.2');
  // the registry down again for the merge, as it may well be
  await reg.fail('unreachable');
  let r;
  try { r = H.dt(H.mergeArgs('v1.0.2')); } finally { await reg.fail(null); }
  assert.equal(r.status, 0, `E2 an unreachable registry never blocks a layout-1 sync: ${r.out}`);
  assert.match(r.stdout, /merged chore-devteam-sync-v1\.0\.2/, 'E2 merged');
  H.catchUp();
  assert.equal(H.atMain('package-lock.json'), strip(pairOf('1.0.1')['package-lock.json']), 'E2 main keeps the old pin');
  assert.equal(H.atMain('package.json'), strip(pairOf('1.0.1')['package.json']), 'E2 main keeps the old pin (package.json)');
  const f = H.findings().find((x) => JSON.stringify(x).includes('v1.0.2'));
  assert.ok(f && /unreachable/.test(JSON.stringify(f)), `E2 a finding names the skipped pin and why (${JSON.stringify(H.findings())})`);
  assert.equal(H.current(), folderOf('1.0.1'), 'E2 .kit/current still names 1.0.1');
  await within(() => D.starts().some((s) => s.line.includes('started (kit 1.0.2)')), 'E2 the dashboard restarted into the copied kit', 60000).catch((e) => { throw new Error(`${e.message}; its log ends:\n${D.log().slice(-2000)}`); });
  await D.up('E2 the restarted dashboard answers with its kit', 60000);
});

test('E3 v1.0.3 with a tampered integrity is refused, with and without --approved; nothing lands', { timeout: 240000 }, async () => {
  const before = H.tip();
  const S = start('v1.0.3');
  assert.match(S.said, /package pin v1\.0\.3: pinned/, 'E3 chore start pinned it');
  copyKit(S.w, 'v1.0.3');
  // the pin's integrity tampered: another tarball's, the pair otherwise packagePinPair's
  const forged = `sha512-${crypto.createHash('sha512').update('another tarball').digest('base64')}`;
  for (const [f, text] of Object.entries(pairOf('1.0.3', forged))) fs.writeFileSync(path.join(S.w, 'docs/devteam', f), text);
  pr('v1.0.3');
  const why = /the pin @sanctuarycomputer\/devteam@1\.0\.3 differs from the registry: its integrity is [^\n]*it is never merged \(a tampering signal\)/;
  const r = H.dt(H.mergeArgs('v1.0.3'));
  assert.notEqual(r.status, 0, `E3 refused: ${r.out}`);
  assert.match(r.out, why, 'E3 refused, naming the integrity');
  const q = H.answered();
  const a = H.dt([...H.mergeArgs('v1.0.3'), '--approved', q]);
  assert.notEqual(a.status, 0, `E3 refused even with --approved: ${a.out}`);
  assert.match(a.out, why, 'E3 --approved skips nothing');
  // the registry tampered instead: it serves other bytes and a manifest that says so, so the pin
  // package pin writes from it agrees with the manifest, and the signed statement refuses it
  await reg.fail('integrity');
  let t, ta;
  try {
    H.ok(['package', 'pin', 'v1.0.3'], { cwd: S.w });
    assert.notEqual(pairAt(S.w)['package-lock.json'], pairOf('1.0.3')['package-lock.json'], "E3 the pin now holds the tampered registry's integrity");
    pr('v1.0.3');
    t = H.dt(H.mergeArgs('v1.0.3'));
    ta = H.dt([...H.mergeArgs('v1.0.3'), '--approved', q]);
  } finally { await reg.fail(null); }
  const why2 = /the pin @sanctuarycomputer\/devteam@1\.0\.3 differs from the registry: its provenance is refused \(digest\)[^\n]*it is never merged \(a tampering signal\)/;
  assert.notEqual(t.status, 0, `E3 a tampered tarball is refused: ${t.out}`);
  assert.match(t.out, why2, "E3 refused by the statement's digest");
  assert.notEqual(ta.status, 0, `E3 a tampered tarball is refused with --approved: ${ta.out}`);
  assert.match(ta.out, why2, 'E3 --approved skips nothing (the tampered tarball)');
  assert.equal(H.tip(), before, 'E3 nothing landed');
  assert.equal(H.current(), folderOf('1.0.1'), 'E3 .kit/current still names 1.0.1');
  await D.up('E3 the dashboard answers', 30000);
  assert.doesNotMatch(D.log(), /crashed/, 'E3 the dashboard never crashed');
  assert.equal(D.starts().length, 1 + (D.log().match(/restarting: /g) ?? []).length, `E3 one start, then one per restart it chose (${D.starts().map((s) => s.line).join(' | ')})`);
  await D.end();
});
