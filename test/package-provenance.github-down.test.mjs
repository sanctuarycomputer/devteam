// packageProvenance (kit-974; kit-install@1's Provenance): the signed statement of the very tarball pinned
// must name the kit's repo, release.yml, the tag and its commit on upstream's main. Checks are numbered
// as in the ticket's spec (P1 to P16). The function has no command of its own (kit-956's install and
// kit-957's merge call it), so each fixture instance's kit copy gains a probe subcommand,
// `package __provenance '<json>'`, that prints its result: the real function, in a real instance, run
// by the real CLI. The registry is test/lib/fake-registry.mjs (its bundles signed by its own test CA),
// or, for dev-951's recorded bundle (test/fixtures/npm-attestation/), a loopback server of this file's.
// G1 to G5 (kit-1052) check the GitHub form (kit-install@2): resolved is the pin's release URL, the bundle
// the <pack>.sigstore.json asset from the fake GitHub, and the inclusion guard, also on cli/cli's recorded
// real bundle (test/fixtures/github-attestation/) under the production Rekor key.
// This part: the GitHub form refused or unreachable, and the recorded real bundle (G3 to G5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NAME, packName, releaseUrl } from './lib/fake-registry.mjs';
import { setup as libSetup } from './lib/kit-1204-package-provenance.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { integrityOf, instance, bundleServer, tgzPath, ghArgs, askedSince, refusedBy, setupRegistry: setup } = await libSetup();

test('G3 no asset or bundle is unpublished, and an unreachable GitHub unreachable: never a pass', async () => {
  const { reg, env, I } = await setup('g3');
  try {
    for (const [f, guard] of [['no-asset', 'no-asset'], ['no-bundle', 'no-bundle']]) {
      await reg.githubFail(f);
      const r = I.prov(ghArgs(), env);
      assert.equal(r.unpublished, true, `G3 ${f}: unpublished (${JSON.stringify(r)})`);
      assert.equal(r.ok, false, `G3 ${f}: never a pass`);
      assert.equal(r.unreachable, false, `G3 ${f}: not unreachable`);
      assert.equal(r.refused, guard, `G3 ${f}: names what is missing`);
    }
    for (const f of ['rate-limited', 'no-answer']) {
      await reg.githubFail(f);
      const r = I.prov(ghArgs(), env);
      assert.equal(r.unreachable, true, `G3 ${f}: unreachable (${JSON.stringify(r)})`);
      assert.equal(r.ok, false, `G3 ${f}: never a pass`);
      assert.equal(r.unpublished, false, `G3 ${f}: not unpublished`);
    }
    await reg.githubFail(null);
    for (const f of ['unreachable', 'server-error']) {
      await reg.fail(f);
      const r = I.prov(ghArgs(), env);
      assert.equal(r.unreachable, true, `G3 ${f}: unreachable (${JSON.stringify(r)})`);
      assert.equal(r.ok, false, `G3 ${f}: never a pass`);
      assert.equal(r.unpublished, false, `G3 ${f}: not unpublished`);
    }
    await reg.fail(null);
    await reg.githubFail('forbidden');
    refusedBy(I.prov(ghArgs(), env), 'G3 forbidden (a 403)', 'download', /status/);
    await reg.githubFail('big-bundle');
    refusedBy(I.prov(ghArgs(), env), 'G3 big-bundle', 'too-big');
    await reg.githubFail(null);
    const back = I.prov(ghArgs(), env);
    assert.equal(back.ok, true, 'G3 and GitHub back, it passes');
    assert.equal(back.unpublished, false, 'G3 and the pass is not unpublished');
    const npm = I.prov({ name: NAME, version: '0.101.0', integrity: integrityOf('0.101.0') }, env);
    assert.equal(npm.unpublished, false, 'G3 an npm-form result is not unpublished');
  } finally { await reg.close(); }
});

test('G4 the test CA in the GitHub form: only beside a loopback DEVTEAM_GITHUB_DOWNLOAD, else every GitHub-form call is refused', async () => {
  const { reg, env, I } = await setup('g4');
  try {
    // DEVTEAM_NPM_REGISTRY stays the loopback fake: the npm form's test registry is not the GitHub form's
    for (const unset of ['', undefined]) {
      const e = { ...env, DEVTEAM_GITHUB_DOWNLOAD: unset };
      if (unset === undefined) delete e.DEVTEAM_GITHUB_DOWNLOAD;
      const n = reg.requests().length;
      refusedBy(I.prov(ghArgs(), e), `G4 DEVTEAM_SIGSTORE_TEST_CA without a test GitHub (${JSON.stringify(unset)})`, 'test-ca', /without a test GitHub/);
      assert.deepEqual(askedSince(reg, n), [], 'G4 nothing is fetched');
      assert.equal(I.prov({ name: NAME, version: '0.101.0', integrity: integrityOf('0.101.0') }, e).ok, true, `G4 the npm form beside its loopback registry still takes it (${JSON.stringify(unset)})`);
    }
    // neither test source: the public registry and github.com
    const none = { ...env };
    delete none.DEVTEAM_GITHUB_DOWNLOAD;
    delete none.DEVTEAM_NPM_REGISTRY;
    const n0 = reg.requests().length;
    refusedBy(I.prov(ghArgs(), none), 'G4 DEVTEAM_SIGSTORE_TEST_CA with neither test source', 'test-ca', /without a test GitHub/);
    assert.deepEqual(askedSince(reg, n0), [], 'G4 with neither, nothing is fetched');
    for (const bad of ['http://localhost:1/', 'https://github.com/', 'http://127.0.0.1:0/']) {
      const t = I.prov(ghArgs(), { ...env, DEVTEAM_GITHUB_DOWNLOAD: bad });
      assert.equal(t.thrown, 'EDEVTEAMGITHUB', `G4 DEVTEAM_GITHUB_DOWNLOAD=${bad} throws as githubAsset's rule says`);
    }
    // the bad value throws before the trust root is read: an unreadable test root is not what it reports
    const unread = path.join(reg.dir, 'not-a-root.json');
    fs.writeFileSync(unread, '{"v":1}');
    assert.equal(I.prov(ghArgs(), { ...env, DEVTEAM_GITHUB_DOWNLOAD: 'http://localhost:1/', DEVTEAM_SIGSTORE_TEST_CA: unread }).thrown, 'EDEVTEAMGITHUB', 'G4 a bad DEVTEAM_GITHUB_DOWNLOAD throws before the test root is read');
    refusedBy(I.prov(ghArgs(), { ...env, DEVTEAM_SIGSTORE_TEST_CA: unread }), 'G4 an unreadable test root beside the loopback GitHub', 'test-ca', /can't be read as a trust root/);
  } finally { await reg.close(); }
});

test('G5 the recorded real bundle: the inclusion guard passes with the production Rekor key, and fails once its proof is altered by one hash', async () => {
  const line = cliRead(fs.readFileSync, fs, path.resolve(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'github-attestation', 'bundle.jsonl'), 'utf8').split('\n').filter(Boolean);
  assert.equal(line.length, 1, 'G5 the fixture is one bundle');
  const real = JSON.parse(line[0]);
  const e = real.verificationMaterial.tlogEntries[0];
  assert.notEqual(String(e.inclusionProof.logIndex), String(e.logIndex), 'G5 its inclusionProof.logIndex (shard-local) differs from its logIndex');
  const I = instance('g5');
  I.upstreamRepo('cli/cli');
  const version = '0.101.0';
  const resolved = releaseUrl('cli/cli', version, packName(NAME, version));
  const args = { name: NAME, version, integrity: integrityOf(version), resolved, packFile: tgzPath(version) };
  const run = async (bundle) => {
    const s = await bundleServer(bundle, new URL(`${resolved}.sigstore.json`).pathname);
    try {
      // the production trust root: no test CA, and GitHub's downloads carried to the loopback server
      const r = I.prov(args, { ...I.clean, DEVTEAM_GITHUB_DOWNLOAD: s.url });
      return { r, asked: s.asked().filter((u) => u !== '/') };
    } finally { await s.close(); }
  };
  const { r, asked } = await run(line[0]);
  assert.equal(asked.length, 1, `G5 the bundle is fetched once (${asked.join(' ')})`);
  // every guard through inclusion passes on cli/cli's bundle; its 21 subjects are not this pack
  refusedBy(r, 'G5 the real bundle passes the inclusion guard with the production key', 'digest', /subject is not exactly one sha256/);
  const altered = structuredClone(real);
  const h = Buffer.from(altered.verificationMaterial.tlogEntries[0].inclusionProof.hashes[0], 'base64');
  h[0] ^= 1;
  altered.verificationMaterial.tlogEntries[0].inclusionProof.hashes[0] = h.toString('base64');
  refusedBy((await run(JSON.stringify(altered))).r, 'G5 the real bundle with one proof hash altered', 'inclusion', /does not lead from the log's entry to its root hash/);
});
