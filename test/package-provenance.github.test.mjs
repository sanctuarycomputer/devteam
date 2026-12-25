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
// This part: the GitHub form with a bundle that verifies (G1 and G2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { NAME, FORGERIES, GITHUB_REPO, packName, releaseUrl } from './lib/fake-registry.mjs';
import { setup as libSetup } from './lib/kit-1204-package-provenance.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { scratch, integrityOf, upstream, bundleServer, ghUrl, tgzPath, ghArgs, askedSince, refusedBy, setupRegistry: setup } = await libSetup();

test('G1 the GitHub form: the bundle is the .sigstore.json asset, fetched through githubAsset; the pack\'s sha256 is the subject and its sha512 the integrity', async () => {
  const { U, I, reg, env } = await setup('g1');
  try {
    const gh = (version, extra) => I.prov(ghArgs(version, extra), env);
    // G1a the pass: the pack, then its bundle, from the release; never GitHub's attestations API or npm's
    let n = reg.requests().length;
    const ok = gh();
    assert.equal(ok.ok, true, `G1 0.101.0 from GitHub passes (${JSON.stringify(ok)})`);
    assert.equal(ok.unpublished, false, 'G1 a pass is not unpublished');
    assert.deepEqual(ok.provenance, { repo: 'sanctuarycomputer/devteam', workflow: '.github/workflows/release.yml', ref: 'refs/tags/v0.101.0', commit: U.commits['0.101.0'] }, 'G1 the provenance verified.json records');
    assert.equal(ok.read.digest, crypto.createHash('sha256').update(cliRead(fs.readFileSync, fs, tgzPath('0.101.0'))).digest('hex'), "G1 read.digest is the subject's sha256");
    const asked = askedSince(reg, n);
    const pack = packName(NAME, '0.101.0');
    assert.deepEqual(asked.map((u) => u.replace(/\?.*$/, '')), [`/${GITHUB_REPO}/releases/download/v0.101.0/${pack}`, `/-/githubusercontent/release-assets.githubusercontent.com/github-production-release-asset/0.101.0/${pack}`, `/${GITHUB_REPO}/releases/download/v0.101.0/${pack}.sigstore.json`, `/-/githubusercontent/release-assets.githubusercontent.com/github-production-release-asset/0.101.0/${pack}.sigstore.json`], 'G1 the pack and its .sigstore.json, each through its redirect, and nothing else: no attestations API, no registry');
    assert.deepEqual(reg.calls(), [], 'G1 and no npm call');
    // G1b the pack given by its caller: only the bundle is fetched
    n = reg.requests().length;
    assert.equal(gh('0.101.0', { packFile: tgzPath('0.101.0') }).ok, true, 'G1 a pack its caller fetched passes');
    assert.deepEqual(askedSince(reg, n).map((u) => u.replace(/\?.*$/, '')).filter((u) => !u.endsWith('.sigstore.json')), [], 'G1 with the pack given, only the bundle is fetched');
    // G1c the digest: the pin's integrity, the pack's sha512, the subject's sha256, exactly one subject
    refusedBy(gh('0.101.0', { integrity: integrityOf('1.0.0') }), 'G1 a pin whose integrity is another pack\'s', 'digest', /sha512 is not the pin's integrity/);
    refusedBy(gh('0.101.0', { packFile: tgzPath('1.0.0') }), 'G1 a given pack that is not the pin\'s', 'digest', /sha512 is not the pin's integrity/);
    for (const [f, why] of [['digest', /subject is not exactly one sha256 equal to the pack's/], ['two-subjects', /subject is not exactly one sha256/], ['replaced', /sha512 is not the pin's integrity/]]) {
      await reg.githubFail(f);
      refusedBy(gh(), `G1 ${f}`, 'digest', why);
    }
    // G1d kit-974's claims, on the GitHub statement
    for (const [f, guard, why] of [['repo', 'repo', /someone-else\/devteam/], ['workflow', 'workflow', /other\.yml/], ['ref', 'ref', /refs\/heads\/main/], ['commit', 'commit', /is not the tag v0\.101\.0's at upstream/]]) {
      await reg.githubFail(f);
      refusedBy(gh(), `G1 ${f}`, guard, why);
    }
    await reg.githubFail(null);
    refusedBy(gh('0.100.0'), 'G1 off the default branch', 'default-branch');
    // G1e kit-974's signature, chain, log and identity guards, on the GitHub bundle
    const want = { 'no-slsa': 'slsa', forged: 'signature', 'other-ca': 'certificate', expired: 'certificate-time', 'bad-set': 'tlog', 'no-tlog': 'tlog', san: 'identity', 'impostor-ca': 'certificate', 'leaf-ca': 'certificate', early: 'certificate-time', 'entry-payload': 'tlog', 'entry-sig': 'tlog', 'entry-cert': 'tlog', 'san-repo': 'identity', 'san-ref': 'identity', 'san-ref-prefix': 'identity' };
    assert.deepEqual(Object.keys(want).sort(), [...FORGERIES].sort(), 'G1 every forgery the fake serves is checked');
    for (const [forge, guard] of Object.entries(want)) {
      await reg.forge(forge);
      refusedBy(gh(), `G1 ${forge}`, guard);
    }
    await reg.forge(null);
    // G1f resolved: another repository than main's upstream_repo, or not the asset of name@version
    n = reg.requests().length;
    refusedBy(gh('0.101.0', { resolved: releaseUrl('someone-else/devteam', '0.101.0', pack) }), 'G1 another repository\'s release', 'upstream', /not a release asset of sanctuarycomputer\/devteam/);
    for (const bad of [releaseUrl(GITHUB_REPO, '0.100.0', pack), releaseUrl(GITHUB_REPO, '0.101.0', `${pack}.sigstore.json`), `${ghUrl('0.101.0')}?x=1`, 'https://github.com/sanctuarycomputer/devteam/archive/v0.101.0.tar.gz']) refusedBy(gh('0.101.0', { resolved: bad }), `G1 resolved ${bad}`, 'input');
    refusedBy(I.prov({ name: NAME, version: '0.101.0', integrity: integrityOf('0.101.0'), packFile: tgzPath('0.101.0') }, env), 'G1 a pack with the npm form', 'input');
    for (const bad of ['http://registry.npmjs.org/@sanctuarycomputer/devteam/-/devteam-0.101.0.tgz', 'https://registry.npmjs.org/@sanctuarycomputer/devteam/-/devteam-0.100.0.tgz', 42, null, '']) refusedBy(I.prov({ name: NAME, version: '0.101.0', integrity: integrityOf('0.101.0'), resolved: bad }, env), `G1 the npm form's resolved ${JSON.stringify(bad)}`, 'input');
    const empty = path.join(scratch('g1-packs'), 'empty.tgz');
    fs.writeFileSync(empty, '');
    const big = path.join(path.dirname(empty), 'big.tgz');
    fs.writeFileSync(big, '');
    fs.truncateSync(big, 64 * 1024 * 1024 + 1);
    for (const [label, file] of [['empty', empty], ['over 64 MiB', big]]) refusedBy(gh('0.101.0', { packFile: file }), `G1 a given pack ${label}`, 'input', /pack is not 1 byte to 64 MiB/);
    fs.rmSync(big);
    assert.deepEqual(askedSince(reg, n), [], 'G1 a refused resolved fetches nothing');
    assert.equal(gh().ok, true, 'G1 and the honest release passes again');
    assert.equal(I.prov({ name: NAME, version: '0.101.0', integrity: integrityOf('0.101.0'), resolved: `https://registry.npmjs.org/${NAME}/-/devteam-0.101.0.tgz` }, env).ok, true, "G1 the npm form with the registry's own tarball URL passes");
  } finally { await reg.close(); }
});

test('G2 the inclusion guard: the proof must hash to its root, and the checkpoint must be the log\'s, signed, with that root and size', async () => {
  const { reg, env, I } = await setup('g2');
  try {
    const cases = { 'inclusion-proof': /does not lead from the log's entry to its root hash/, 'checkpoint-key': /checkpoint is not signed by the test trust root's log's key/, 'checkpoint-root': /checkpoint's root hash is not the proof's/, 'checkpoint-size': /checkpoint's tree size "12" is not the proof's, 11/, 'checkpoint-origin': /checkpoint names the log "rekor\.other\.test - 1", not rekor\.devteam\.test/, 'no-inclusion-proof': /has no inclusion proof/ };
    for (const [f, why] of Object.entries(cases)) {
      await reg.githubFail(f);
      refusedBy(I.prov(ghArgs(), env), `G2 ${f}`, 'inclusion', why);
    }
    await reg.githubFail(null);
    assert.equal(I.prov(ghArgs(), env).ok, true, 'G2 and the honest bundle passes again');
    // a checkpoint whose signature is right but whose signer line names another log: the fake's honest
    // bundle, its signer's name changed, served alone (the pack given), beside its unchanged copy
    const pack = packName(NAME, '0.101.0');
    const honest = await (await fetch(`${reg.url}-/githubusercontent/release-assets.githubusercontent.com/github-production-release-asset/0.101.0/${pack}.sigstore.json`)).text();
    const b = JSON.parse(honest);
    const cp = b.verificationMaterial.tlogEntries[0].inclusionProof.checkpoint;
    assert.match(cp.envelope, /\n\n\u2014 rekor\.devteam\.test \S+\n$/, "G2 the fake's checkpoint is signed under the test log's name");
    cp.envelope = cp.envelope.replace('\u2014 rekor.devteam.test ', '\u2014 rekor.other.test ');
    // the signer's key hint changed, its signature unchanged; and one hash more than the index and size need
    const hinted = JSON.parse(honest);
    const hcp = hinted.verificationMaterial.tlogEntries[0].inclusionProof.checkpoint;
    hcp.envelope = hcp.envelope.replace(/(\u2014 rekor\.devteam\.test )(\S+)\n$/, (m, a, sig) => { const raw = Buffer.from(sig, 'base64'); raw[0] ^= 1; return `${a}${raw.toString('base64')}\n`; });
    const counted = JSON.parse(honest);
    const cpr = counted.verificationMaterial.tlogEntries[0].inclusionProof;
    cpr.hashes = [...cpr.hashes, cpr.rootHash];
    for (const [label, body, guard, why] of [["G2 the fake's bundle served alone passes", honest, null], ['G2 a checkpoint signed under another log\'s name', JSON.stringify(b), 'inclusion', /checkpoint is not signed by the test trust root's log's key/], ['G2 a checkpoint signature under another key hint', JSON.stringify(hinted), 'inclusion', /checkpoint is not signed by the test trust root's log's key/], ['G2 a proof with one hash too many', JSON.stringify(counted), 'inclusion', /has 4 hashes, not the 3 its index and tree size need/]]) {
      const s = await bundleServer(body, new URL(`${ghUrl('0.101.0')}.sigstore.json`).pathname);
      try {
        const r = I.prov(ghArgs('0.101.0', { packFile: tgzPath('0.101.0') }), { ...env, DEVTEAM_GITHUB_DOWNLOAD: s.url });
        if (guard === null) assert.equal(r.ok, true, `${label} (${JSON.stringify(r)})`);
        else refusedBy(r, label, guard, why);
      } finally { await s.close(); }
    }
    // the npm form reads no inclusion proof: its fake bundle has none, and passes
    assert.equal(I.prov({ name: NAME, version: '0.101.0', integrity: integrityOf('0.101.0') }, env).ok, true, 'G2 the npm form is not held to the inclusion guard');
  } finally { await reg.close(); }
});
