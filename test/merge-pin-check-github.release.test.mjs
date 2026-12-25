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
// This part: the release, and its first four refusals; a GitHub-form pin names main's upstream_repo and the tag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './lib/kit-1204-merge-pin-check-github.mjs';

const { ghPairOf, editSettings, asked, mark, ghMain, ghDiffers } = await setup();

test("H1 with main's package_source github, a changed GitHub-form pin is checked against its release, whatever the approval: fetched once, its provenance from the bundle, npm view never asked (the release, and its first four refusals)", async () => {
  const { I, S } = await ghMain();
  const q = I.answered();
  let at = mark(I);
  const r = I.dt([...S.args, '--dry-run']);
  assert.equal(r.status, 0, `H1 a GitHub-form sync is checked and would merge (${r.out})`);
  assert.match(r.stdout, /pin: @sanctuarycomputer\/devteam@0\.101\.0 \(layout 1\) is the registry's, with its provenance; it installs after the merge/, 'H1 verified');
  const a = asked(I, at);
  assert.equal(a.pack('0.101.0'), 1, 'H1 the pack is fetched from the release once');
  assert.equal(a.bundle('0.101.0'), 1, 'H1 the bundle is fetched from the release once');
  assert.equal(a.views, 0, 'H1 npm view is never asked for a GitHub-form pin');
  // any difference refuses, with and without the owner's answer, sync or not
  const C = I.pr('pin-gh', { pin: ghPairOf('0.101.0'), set: 'v0.101.0' });
  // this part: the release, and its first four refusals
  const PART = ['replaced', 'digest', 'repo', 'commit'];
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
});

test("H3 a GitHub-form pin names main's upstream_repo and the tag, whatever the PR sets, or it is refused before anything is fetched", async () => {
  const { I } = await ghMain();
  const q = I.answered();
  for (const [slug, edit] of [['other-repo', null], ['other-repo-set', (w) => editSettings(w, (s) => ({ ...s, upstream_repo: 'someone-else/devteam' }))]]) {
    const A = I.pr(slug, { pin: ghPairOf('0.101.0', { repo: 'someone-else/devteam' }), set: 'v0.101.0', edit });
    const at = mark(I);
    const a = I.dt([...A.args, '--approved', q, '--dry-run']);
    assert.notEqual(a.status, 0, `H3 ${slug}: refused (${a.out})`);
    assert.match(a.out, /its pin names the release of someone-else\/devteam, not main's upstream_repo sanctuarycomputer\/devteam/, `H3 ${slug}: named`);
    assert.equal(asked(I, at).github, 0, `H3 ${slug}: nothing fetched from GitHub`);
  }
  // the URL's tag is the pin's version's, as packagePinPair compares the whole string
  const pair = ghPairOf('0.101.0');
  const other = { ...pair, 'package-lock.json': pair['package-lock.json'].replace('/download/v0.101.0/', '/download/v0.100.0/') };
  const T = I.pr('other-tag', { pin: other, set: 'v0.101.0' });
  const t = I.dt([...T.args, '--approved', q, '--dry-run']);
  assert.notEqual(t.status, 0, `H3 another tag: refused (${t.out})`);
  assert.match(t.out, /its pin isn't a pin of @sanctuarycomputer\/devteam, main's package_name \(packagePinPair: resolved is not/, 'H3 another tag: named');
});
