// merge's pin check for a GitHub-form pin (kit-1055; kit-install@2's checks, kit-sync@2's). Checks are
// numbered as in kit-1055's spec (H1 to H6), apart from test/merge-pin-check.test.mjs's M1 to M9 so
// each file stays under CI's 300 s watchdog. Each test is a fixture instance (the kit copied in, init,
// main pushed to a bare origin, forge "git", upstream_base v0.100.0, main pinned to 0.100.0, its
// package_source as the test sets it) merging chore PRs as the supervisor, --dry-run only, against
// test/lib/fake-registry.mjs (a loopback registry and the fake GitHub on the same port, a fake npm first
// on PATH, and statements signed by the fake's own test CA) and a fake upstream of this file's: the kit
// at v0.100.0, v0.101.0 (one governance file changed) and v1.0.0 (the launcher's marker as
// devteam.mjs's second line), all on its main, reached through url.insteadOf in the registry's HOME.
// The fixture's helpers are test/merge-pin-check.test.mjs's, with a source option, a pair as mainPin
// and dtAsync.
// This part: four more refusals, and a bad download origin; a pin whose form isn't main's package_source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './lib/kit-1204-merge-pin-check-github.mjs';

const { ghPairOf, editSettings, instance, sync, ghMain, ghDiffers } = await setup();

test("H1 with main's package_source github, a changed GitHub-form pin is checked against its release, whatever the approval: fetched once, its provenance from the bundle, npm view never asked (four more refusals, and a bad download origin)", async () => {
  const { I, S } = await ghMain();
  const q = I.answered();
  const C = I.pr('pin-gh', { pin: ghPairOf('0.101.0'), set: 'v0.101.0' });
  // this part: four more refusals, and a bad download origin
  const PART = ['inclusion-proof', 'two-subjects', 'forbidden', 'redirect-elsewhere'];
  for (const [gf, why] of [['replaced', /its sha512 is sha512-.*, not the pin's sha512-/], ['digest', /its provenance is refused \(digest\)/], ['repo', /its provenance is refused \(repo\)/], ['commit', /its provenance is refused \(commit\)/], ['inclusion-proof', /its provenance is refused \(inclusion\)/], ['two-subjects', /its provenance is refused \(digest\)/], ['forbidden', /the fetch was refused \(status\)/], ['redirect-elsewhere', /the fetch was refused \(redirect\)/]]) {
    if (!PART.includes(gf)) continue;
    await I.reg.githubFail(gf);
    const s = I.dt([...S.args, '--dry-run']);
    assert.notEqual(s.status, 0, `H1 ${gf}: the sync is refused (${s.out})`);
    assert.match(s.out, ghDiffers, `H1 ${gf}: refused as differing from the release`);
    assert.match(s.out, why, `H1 ${gf}: refused naming why`);
    if (gf === 'replaced' || gf === 'digest') {
      const c = I.dt([...C.args, '--approved', q, '--dry-run']);
      assert.notEqual(c.status, 0, `H1 ${gf}: a chore with the owner's answer is refused too`);
      assert.match(c.out, why, `H1 ${gf}: --approved skips nothing`);
    }
  }
  await I.reg.githubFail(null);
  // a DEVTEAM_GITHUB_DOWNLOAD githubAsset refuses: the merge is refused, never a layout-1 skip
  const x = I.dt([...S.args, '--dry-run'], { DEVTEAM_GITHUB_DOWNLOAD: 'http://localhost:1/' });
  assert.notEqual(x.status, 0, `H1 a bad DEVTEAM_GITHUB_DOWNLOAD: refused (${x.out})`);
  assert.match(x.out, /can't check the pin @sanctuarycomputer\/devteam@0\.101\.0: .*DEVTEAM_GITHUB_DOWNLOAD/, 'H1 a bad DEVTEAM_GITHUB_DOWNLOAD: named');
  assert.doesNotMatch(x.out, /pin: can't verify/, 'H1 a bad DEVTEAM_GITHUB_DOWNLOAD: not a skip');
});

test("H4 a changed pin whose form isn't main's package_source is refused naming the setting, whatever the PR sets", async () => {
  // main github, an npm-form pin
  const I = await instance('h4-github', { source: 'github' });
  const A = sync(I, 'v0.101.0');
  const a = I.dt([...A.args, '--dry-run']);
  assert.notEqual(a.status, 0, `H4 npm form, main github: refused (${a.out})`);
  assert.match(a.out, /pins @sanctuarycomputer\/devteam@0\.101\.0 from npm, but main's package_source is "github": a changed pin comes from main's package_source/, 'H4 npm form, main github: named');
  // main npm (unset, the default), a GitHub-form pin; and with the PR setting github itself
  const J = await instance('h4-npm');
  const q = J.answered();
  for (const [slug, edit] of [['gh-pin', null], ['gh-pin-set', (w) => editSettings(w, (s) => ({ ...s, package_source: 'github' }))]]) {
    const B = J.pr(slug, { pin: ghPairOf('0.101.0'), set: 'v0.101.0', edit });
    const b = J.dt([...B.args, '--approved', q, '--dry-run']);
    assert.notEqual(b.status, 0, `H4 ${slug}, main npm: refused (${b.out})`);
    assert.match(b.out, /pins @sanctuarycomputer\/devteam@0\.101\.0 from GitHub, but main's package_source is "npm": a changed pin comes from main's package_source/, `H4 ${slug}, main npm: named`);
  }
  // main's package_source neither: a changed pin can't be checked
  const K = await instance('h4-gitlab', { source: 'gitlab' });
  const C = sync(K, 'v0.101.0');
  const c = K.dt([...C.args, '--dry-run']);
  assert.notEqual(c.status, 0, `H4 main gitlab: refused (${c.out})`);
  assert.match(c.out, /main's package_source is "gitlab", not github or npm, so the changed pin @sanctuarycomputer\/devteam@0\.101\.0 can't be checked/, 'H4 main gitlab: named');
});
