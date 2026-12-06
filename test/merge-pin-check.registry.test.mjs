// merge's pin check (kit-957; kit-sync@2's checks, kit-install@1). Checks are numbered as in the
// ticket's spec (M1 to M9). Each test is a fixture instance (the kit copied in, init, main pushed to a
// bare origin, forge "git", upstream_base v0.100.0, main pinned to 0.100.0) merging chore PRs as the
// supervisor, against test/lib/fake-registry.mjs (a loopback registry, a fake npm first on PATH, and
// statements signed by the fake's own test CA) and a fake upstream of this file's: the kit at v0.100.0,
// v0.101.0 (one governance file changed) and v1.0.0 (the launcher's marker as devteam.mjs's second
// line), all on its main, reached through url.insteadOf in the registry's HOME.
// This part: the registry's answers, and what main's package is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './lib/kit-1204-merge-pin-check.mjs';

const { editSettings, instance, sync } = await setup();

test('M2 a pin the registry answers differently is refused, with and without --approved, sync or not (the registry\'s answers)', async () => {
  for (const [fail, why] of [['integrity', /differs from the registry: its integrity is/], ['no-attestation', /differs from the registry: its provenance is refused \(no-attestation\)/], ['repo', /differs from the registry: its provenance is refused \(repo\)/], ['digest', /differs from the registry: its provenance is refused \(digest\)/]]) {
    const I = await instance(`m2-${fail}`, { fail });
    const before = I.tip();
    const S = sync(I, 'v0.101.0');
    const r = I.dt(S.args);
    assert.notEqual(r.status, 0, `M2 ${fail}: the sync is refused (${r.out})`);
    assert.match(r.out, why, `M2 ${fail}: the sync is refused naming why`);
    const q = I.answered();
    assert.match(I.dt([...S.args, '--approved', q, '--dry-run']).out, why, `M2 ${fail}: --approved skips nothing`);
    const C = I.pr(`pin-fix-${fail}`, { pin: '0.101.0', set: 'v0.101.0' });
    const c = I.dt([...C.args, '--approved', q]);
    assert.notEqual(c.status, 0, `M2 ${fail}: a chore that isn't a sync is refused too`);
    assert.match(c.out, why, `M2 ${fail}: a chore that isn't a sync is checked too`);
    assert.equal(I.tip(), before, `M2 ${fail}: nothing landed`);
  }
  // the registry's answer to npm view, rewritten by an npm of the test's own (DT_VIEW names how; every
  // other call is the fake's): a dependency, another name, no layout, a layout the tag's marker
  // contradicts, an E401
});

test("M3 package_name and upstream_repo are main's, whatever the PR sets", async () => {
  // the PR names another package: its pin of main's package is checked as main's (a head read would refuse it)
  const I = await instance('m3');
  const q = I.answered();
  const A = I.pr('rename', { pin: '0.101.0', set: 'v0.101.0', edit: (w) => editSettings(w, (s) => ({ ...s, package_name: '@acme/devteam' })) });
  const a = I.dt([...A.args, '--approved', q, '--dry-run']);
  assert.match(a.out, /pin: @sanctuarycomputer\/devteam@0\.101\.0 \(layout 1\) is the registry's/, "M3 the pin is read with main's package_name");
  // the statement names someone-else/devteam; a PR setting that as upstream_repo is still checked against main's
  const J = await instance('m3-repo', { fail: 'repo' });
  const B = J.pr('upstream', { pin: '0.101.0', set: 'v0.101.0', edit: (w) => editSettings(w, (s) => ({ ...s, upstream_repo: 'someone-else/devteam' })) });
  const b = J.dt([...B.args, '--approved', J.answered(), '--dry-run']);
  assert.match(b.out, /its provenance is refused \(repo\)/, "M3 the provenance is checked against main's upstream_repo");
});
