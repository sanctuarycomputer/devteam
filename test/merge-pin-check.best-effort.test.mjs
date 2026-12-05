// merge's pin check (kit-957; kit-sync@2's checks, kit-install@1). Checks are numbered as in the
// ticket's spec (M1 to M9). Each test is a fixture instance (the kit copied in, init, main pushed to a
// bare origin, forge "git", upstream_base v0.100.0, main pinned to 0.100.0) merging chore PRs as the
// supervisor, against test/lib/fake-registry.mjs (a loopback registry, a fake npm first on PATH, and
// statements signed by the fake's own test CA) and a fake upstream of this file's: the kit at v0.100.0,
// v0.101.0 (one governance file changed) and v1.0.0 (the launcher's marker as devteam.mjs's second
// line), all on its main, reached through url.insteadOf in the registry's HOME.
// This part: a layout-1 pin checked best effort.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { setup } from './lib/kit-1204-merge-pin-check.mjs';

const { scratch, packagePinPair, instance, sync, NAME } = await setup();

test("M6 a layout-1 pin: an unreachable registry, or a missing or old npm, is a finding and the merge goes on; the install after is best effort", async () => {
  const bin = scratch('nonpm');
  for (const t of ['git']) fs.symlinkSync(execFileSync('sh', ['-c', `command -v ${t}`], { encoding: 'utf8' }).trim(), path.join(bin, t));
  for (const [fail, cause, extra] of [['unreachable', 'unreachable', {}], ['server-error', 'unreachable', {}], ['old-npm', 'old-npm', {}], [null, 'no-npm', { PATH: bin }]]) {
    const I = await instance(`m6-${fail ?? cause}`, { fail });
    const S = sync(I, 'v0.101.0');
    const r = I.dt(S.args, extra);
    assert.equal(r.status, 0, `M6 ${cause}: the merge goes on (${r.out})`);
    assert.match(r.stderr, new RegExp(`pin: can't verify @sanctuarycomputer/devteam@0\\.101\\.0 \\(${cause}\\)`), `M6 ${cause}: said`);
    assert.match(r.stderr, /merged, but the install of @sanctuarycomputer\/devteam@0\.101\.0 after the merge did not finish/, `M6 ${cause}: the install after failed, said`);
    assert.match(r.stdout, /merged chore-devteam-sync-v0\.101\.0/, `M6 ${cause}: the merge is reported done`);
    assert.equal(I.current(), null, `M6 ${cause}: current as it was`);
    const f = I.findings().find((x) => x.subject === 'v0.101.0');
    assert.ok(f && f.severity === 'medium' && f.detail.includes(`(${cause})`), `M6 ${cause}: a finding names the cause (${JSON.stringify(I.findings())})`);
  }
  // a version the registry doesn't publish (0.102.0, a pair of the test's own): a finding, merged
  const U = await instance('m6-unpublished');
  const unpub = packagePinPair({ name: NAME, version: '0.102.0', integrity: `sha512-${crypto.createHash('sha512').update('0.102.0').digest('base64')}`, resolved: `https://registry.npmjs.org/${NAME}/-/devteam-0.102.0.tgz`, layout: 1 });
  const C = U.pr('pin-unpublished', { pin: unpub, set: 'v0.102.0' });
  const c = U.dt([...C.args, '--approved', U.answered()]);
  assert.equal(c.status, 0, `M6 unpublished: the merge goes on (${c.out})`);
  assert.match(c.stderr, /pin: can't verify @sanctuarycomputer\/devteam@0\.102\.0 \(unpublished\)/, 'M6 unpublished: said');
  assert.ok(U.findings().some((x) => x.subject === 'v0.102.0' && x.detail.includes('(unpublished)')), 'M6 unpublished: a finding');
  // the check passes and the install after fails (.kit can't be made): a finding, the merge done
  const I = await instance('m6-install');
  const S = sync(I, 'v0.101.0');
  fs.writeFileSync(I.kitTree, 'not a folder\n');
  const r = I.dt(S.args);
  assert.equal(r.status, 0, `M6 install: the merge is done (${r.out})`);
  assert.match(r.stderr, /after the merge did not finish: .*refused \(tree\)/, 'M6 install: said');
  const f = I.findings().find((x) => x.subject === 'v0.101.0');
  assert.ok(f?.detail.includes('(install)'), 'M6 install: a finding');
});
