// kit-install@2 (kit-1050): the GitHub source's contract. githubAsset (the release asset fetcher),
// packManifest (the pack's own package.json), the fake GitHub in test/lib/fake-registry.mjs and its
// signed bundles, and the shape of a real actions/attest-build-provenance bundle
// (test/fixtures/github-attestation/). The contract is the comment above packagePinPair in
// docs/devteam/scripts/devteam.mjs. Checks are numbered as in the ticket's spec.
// This part: the recorded real bundle (H1), the fake GitHub (F1 to F3) and githubAsset (A1, A2, A4 to A9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { startFakeRegistry, GITHUB_FAILURES, FIXTURES, NAME, LOG_NAME, packName, releaseUrl } from './lib/fake-registry.mjs';
import { setup } from './lib/kit-1204-package-github-contract.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { REPO, VERSIONS, tgzOf, sha256, download, REC, SLSA, pinnedRoot, tlogProof, setVerifies, bundleProblem, atmp, ghEnv, probe, asset, ghAsked, V, PACK, PACK_URL, BUNDLE_URL } = await setup();

test('H1 test/fixtures/github-attestation/ holds a real attest-build-provenance bundle, and its shape is the one kit-install@2 reads', () => {
  const src = JSON.parse(cliRead(fs.readFileSync, fs, path.join(REC, 'source.json'), 'utf8'));
  assert.match(src.commands.join('\n'), /gh attestation download .* --repo cli\/cli --predicate-type https:\/\/slsa\.dev\/provenance\/v1/, 'H1 read with gh attestation download');
  const lines = cliRead(fs.readFileSync, fs, path.join(REC, 'bundle.jsonl'), 'utf8').split('\n').filter(Boolean);
  assert.equal(lines.length, 1, 'H1 one bundle');
  const b = JSON.parse(lines[0]);
  assert.equal(b.mediaType, 'application/vnd.dev.sigstore.bundle.v0.3+json', 'H1 a v0.3 bundle');
  const root = pinnedRoot();
  // the leaf: public-good Fulcio's, issued by the pinned intermediate, its SAN the workflow at its ref
  const leaf = new crypto.X509Certificate(Buffer.from(b.verificationMaterial.certificate.rawBytes, 'base64'));
  const int = new crypto.X509Certificate(Buffer.from(root.fulcio[0], 'base64'));
  assert.match(leaf.issuer, /O=sigstore\.dev[\s\S]*CN=sigstore-intermediate/, 'H1 the leaf is from O=sigstore.dev, CN=sigstore-intermediate');
  assert.ok(!leaf.ca && leaf.checkIssued(int) && leaf.verify(int.publicKey), 'H1 the leaf is issued by the pinned Fulcio intermediate');
  // the statement: SLSA v1, the workflow buildType, the workflow's ref, repository and path
  const env = b.dsseEnvelope;
  assert.equal(env.payloadType, 'application/vnd.in-toto+json', 'H1 an in-toto payload');
  assert.equal(env.signatures.length, 1, 'H1 one signature');
  const st = JSON.parse(Buffer.from(env.payload, 'base64').toString('utf8'));
  assert.equal(st._type, 'https://in-toto.io/Statement/v1', 'H1 an in-toto statement v1');
  assert.equal(st.predicateType, SLSA, 'H1 SLSA v1');
  const bd = st.predicate.buildDefinition;
  assert.equal(bd.buildType, 'https://actions.github.io/buildtypes/workflow/v1', 'H1 the workflow buildType');
  const w = bd.externalParameters.workflow;
  assert.deepEqual(Object.keys(w).sort(), ['path', 'ref', 'repository'], 'H1 externalParameters.workflow is { ref, repository, path }');
  assert.equal(leaf.subjectAltName, `URI:${w.repository}/${w.path}@${w.ref}`, 'H1 the SAN is the URI <repository>/<path>@<ref>');
  assert.match(bd.resolvedDependencies[0].digest.gitCommit, /^[0-9a-f]{40}$/, 'H1 resolvedDependencies[0].digest.gitCommit');
  // the subject: sha256 digests, the recorded asset's among them
  assert.ok(st.subject.length >= 1 && st.subject.every((s) => typeof s.name === 'string' && /^[0-9a-f]{64}$/.test(s.digest?.sha256 ?? '') && Object.keys(s.digest).length === 1), 'H1 every subject is a name and one sha256 digest');
  assert.ok(st.subject.some((s) => s.name === src.asset && s.digest.sha256 === src.asset_sha256), 'H1 the asset\'s sha256 is a subject');
  // the tlog entry: dsse, an inclusion promise, an inclusion proof whose index is shard-local
  const tl = b.verificationMaterial.tlogEntries;
  assert.equal(tl.length, 1, 'H1 one tlog entry');
  const e = tl[0];
  assert.deepEqual(e.kindVersion, { kind: 'dsse', version: '0.0.1' }, 'H1 a dsse 0.0.1 entry');
  assert.equal(Buffer.from(e.logId.keyId, 'base64').toString('hex'), root.rekor.keyId, 'H1 from the pinned Rekor log');
  assert.ok(e.inclusionPromise?.signedEntryTimestamp, 'H1 an inclusion promise');
  assert.ok(e.inclusionProof?.checkpoint?.envelope, 'H1 an inclusion proof with a checkpoint');
  assert.notEqual(String(e.inclusionProof.logIndex), String(e.logIndex), 'H1 inclusionProof.logIndex (shard-local) differs from the global logIndex');
  // and they hold: the proof, the checkpoint and the SET, with the pinned key
  const log = { name: 'rekor.sigstore.dev', keyId: root.rekor.keyId, spki: root.rekor.spki };
  assert.equal(tlogProof(e, log), null, 'H1 the inclusion proof and the checkpoint verify with the pinned key');
  assert.ok(setVerifies(e, log), 'H1 the signed entry timestamp verifies over the global logIndex');
  // the reference check is no rubber stamp: a flipped proof hash and another key are refused
  const flipped = structuredClone(e);
  const h0 = Buffer.from(flipped.inclusionProof.hashes[0], 'base64'); h0[0] ^= 1; flipped.inclusionProof.hashes[0] = h0.toString('base64');
  assert.equal(tlogProof(flipped, log), 'the proof does not lead to its root hash', 'H1 a broken proof is refused');
  const other = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey.export({ type: 'spki', format: 'der' });
  assert.equal(tlogProof(e, { ...log, spki: other.toString('base64') }), 'the checkpoint is not signed by the log\'s key', 'H1 another key is refused');
  assert.equal(tlogProof({ ...e, inclusionProof: { ...e.inclusionProof, logIndex: e.logIndex } }, log), 'the proof\'s index is outside its tree', 'H1 the global index in the proof is refused');
});

test('F1 the fake GitHub serves each version\'s pack and <pack>.sigstore.json through a stand-in redirect; the pack is the registry\'s tarball', async () => {
  const reg = await startFakeRegistry();
  try {
    assert.equal(reg.env({}).DEVTEAM_GITHUB_DOWNLOAD, reg.url, 'F1 env() names the fake as DEVTEAM_GITHUB_DOWNLOAD');
    for (const v of VERSIONS) {
      const pack = packName(NAME, v);
      assert.equal(pack, `sanctuarycomputer-devteam-${v}.tgz`, 'F1 npm pack\'s file name');
      const r = await download(reg, releaseUrl(REPO, v, pack));
      assert.equal(r.status, 200, `F1 the pack is served (${v})`);
      assert.deepEqual(r.hops.map((h) => new URL(h).hostname), ['release-assets.githubusercontent.com'], `F1 through one redirect to the stand-in (${v})`);
      assert.equal(sha256(r.body), sha256(tgzOf(v)), `F1 the pack is the registry's tarball, byte for byte (${v})`);
      const b = await download(reg, releaseUrl(REPO, v, `${pack}.sigstore.json`));
      assert.equal(b.status, 200, `F1 the bundle is served (${v})`);
      assert.equal(JSON.parse(b.body).mediaType, 'application/vnd.dev.sigstore.bundle.v0.3+json', `F1 a v0.3 bundle (${v})`);
    }
    assert.equal((await download(reg, releaseUrl('someone/else', '0.101.0', packName(NAME, '0.101.0')))).status, 404, 'F1 another repository has no release');
    assert.equal((await download(reg, releaseUrl(REPO, '9.9.9', packName(NAME, '9.9.9')))).status, 404, 'F1 another version has none');
  } finally { await reg.close(); }
});

test('F2 the fake\'s bundle is signed by the test CA, with a dsse entry, a SET over the global index, and an inclusion proof at a shard-local index with a signed checkpoint', async () => {
  const reg = await startFakeRegistry();
  try {
    const root = JSON.parse(cliRead(fs.readFileSync, fs, reg.caFile, 'utf8'));
    assert.equal(root.rekor.name, LOG_NAME, 'F2 the trust root names the log');
    for (const v of VERSIONS) {
      const b = JSON.parse((await download(reg, releaseUrl(REPO, v, `${packName(NAME, v)}.sigstore.json`))).body);
      // 0.99.0's provenance is the fixture's bad one (another repository), as on the registry
      assert.equal(bundleProblem(b, root, { version: v, bytes: tgzOf(v) }), v === '0.99.0' ? 'the statement is not release.yml at the tag' : null, `F2 the bundle holds (${v})`);
      const e = b.verificationMaterial.tlogEntries[0];
      assert.ok(Number(e.logIndex) > Number(e.inclusionProof.treeSize), `F2 the global logIndex is past the shard's tree (${v})`);
      const inner = (BigInt(e.inclusionProof.logIndex) ^ (BigInt(e.inclusionProof.treeSize) - 1n)).toString(2).length;
      assert.ok(inner > 0 && e.inclusionProof.hashes.length > inner, `F2 the proof has inner and border hashes (${v})`);
      assert.equal(typeof e.inclusionProof?.checkpoint?.envelope, 'string', `F2 the proof has a checkpoint (${v})`);
      assert.match(e.inclusionProof.checkpoint.envelope, new RegExp(`^${LOG_NAME.replace(/\./g, '\\.')} - \\d+\\n${e.inclusionProof.treeSize}\\n`), `F2 the checkpoint names the log and its size (${v})`);
    }
  } finally { await reg.close(); }
});

test('F3 each GitHub failure, driven once, serves what it says', async () => {
  const reg = await startFakeRegistry();
  const v = '0.101.0', pack = packName(NAME, v);
  const packUrl = releaseUrl(REPO, v, pack), bundleUrl = releaseUrl(REPO, v, `${pack}.sigstore.json`);
  const root = JSON.parse(cliRead(fs.readFileSync, fs, reg.caFile, 'utf8'));
  const statementOf = (b) => JSON.parse(Buffer.from(b.dsseEnvelope.payload, 'base64').toString('utf8'));
  const bundle = async () => JSON.parse((await download(reg, bundleUrl)).body);
  const asked = (n) => reg.requests().slice(n);
  try {
    const seen = new Set();
    const drive = async (name, fn) => { seen.add(name); await reg.githubFail(name); try { await fn(); } finally { await reg.githubFail(null); } };
    await drive('no-asset', async () => { assert.equal((await download(reg, packUrl)).status, 404, 'F3 no-asset: the pack is a 404'); assert.equal((await download(reg, bundleUrl)).status, 200, 'F3 no-asset: the bundle is still there'); });
    await drive('no-bundle', async () => { assert.equal((await download(reg, bundleUrl)).status, 404, 'F3 no-bundle: the bundle is a 404'); assert.equal((await download(reg, packUrl)).status, 200, 'F3 no-bundle: the pack is still there'); });
    await drive('digest', async () => { const b = await bundle(); assert.notEqual(statementOf(b).subject[0].digest.sha256, sha256(tgzOf(v)), 'F3 digest: another sha256'); assert.equal(bundleProblem(b, root, { version: v, bytes: tgzOf(v) }), 'the subject is not the pack', 'F3 digest: refused there'); });
    for (const [name, field, want] of [['repo', (w) => w.repository, 'https://github.com/someone-else/devteam'], ['workflow', (w) => w.path, '.github/workflows/other.yml'], ['ref', (w) => w.ref, 'refs/heads/main']]) {
      await drive(name, async () => {
        const b = await bundle();
        const w = statementOf(b).predicate.buildDefinition.externalParameters.workflow;
        assert.equal(field(w), want, `F3 ${name}: the statement names ${want}`);
        const leaf = new crypto.X509Certificate(Buffer.from(b.verificationMaterial.certificate.rawBytes, 'base64'));
        assert.equal(leaf.subjectAltName, `URI:${w.repository}/${w.path}@${w.ref}`, `F3 ${name}: the SAN follows the statement`);
      });
    }
    await drive('commit', async () => { const c = statementOf(await bundle()).predicate.buildDefinition.resolvedDependencies[0].digest.gitCommit; const want = JSON.parse(cliRead(fs.readFileSync, fs, path.join(FIXTURES, 'registry', 'provenance.json'), 'utf8'))[v].commit; assert.ok(/^[0-9a-f]{40}$/.test(c) && c !== want, 'F3 commit: another commit'); });
    await drive('inclusion-proof', async () => assert.equal(bundleProblem(await bundle(), root, { version: v, bytes: tgzOf(v) }), 'the proof does not lead to its root hash', 'F3 inclusion-proof: the proof is broken'));
    await drive('checkpoint-key', async () => assert.equal(bundleProblem(await bundle(), root, { version: v, bytes: tgzOf(v) }), 'the checkpoint is not signed by the log\'s key', 'F3 checkpoint-key: another key'));
    await drive('checkpoint-root', async () => assert.equal(bundleProblem(await bundle(), root, { version: v, bytes: tgzOf(v) }), 'the checkpoint\'s root is not the proof\'s', 'F3 checkpoint-root: another root'));
    await drive('checkpoint-size', async () => assert.equal(bundleProblem(await bundle(), root, { version: v, bytes: tgzOf(v) }), 'the checkpoint\'s size is not the proof\'s', 'F3 checkpoint-size: another size'));
    await drive('checkpoint-origin', async () => assert.equal(bundleProblem(await bundle(), root, { version: v, bytes: tgzOf(v) }), 'the checkpoint names another log', 'F3 checkpoint-origin: another log'));
    await drive('no-inclusion-proof', async () => { const b = await bundle(); assert.equal(b.verificationMaterial.tlogEntries[0].inclusionProof, undefined, 'F3 no-inclusion-proof: none'); assert.equal(bundleProblem(b, root, { version: v, bytes: tgzOf(v) }), 'no inclusion proof with a checkpoint', 'F3 no-inclusion-proof: refused there'); });
    await drive('two-subjects', async () => { const b = await bundle(); assert.equal(statementOf(b).subject.length, 2, 'F3 two-subjects: two'); assert.equal(statementOf(b).subject[0].digest.sha256, sha256(tgzOf(v)), 'F3 two-subjects: the first is the pack'); assert.equal(bundleProblem(b, root, { version: v, bytes: tgzOf(v) }), 'the subject is not the pack', 'F3 two-subjects: refused there'); });
    await drive('replaced', async () => {
      const p = await download(reg, packUrl);
      assert.notEqual(sha256(p.body), sha256(tgzOf(v)), 'F3 replaced: other bytes');
      assert.equal(bundleProblem(await bundle(), root, { version: v, bytes: p.body }), null, 'F3 replaced: a bundle that holds for those bytes');
    });
    await drive('rate-limited', async () => { assert.equal((await download(reg, packUrl)).status, 429, 'F3 rate-limited: a 429'); });
    await drive('forbidden', async () => { const r = await download(reg, packUrl); assert.deepEqual([r.status, r.hops.length], [403, 1], 'F3 forbidden: the stand-in answers 403'); });
    await drive('no-answer', async () => { await assert.rejects(fetch(`${reg.url}-/githubusercontent/release-assets.githubusercontent.com/github-production-release-asset/${v}/${pack}`, { signal: AbortSignal.timeout(1500) }), /abort|timeout/i, 'F3 no-answer: never answered'); });
    await drive('drip', async () => {
      const ac = new AbortController();
      const r = await fetch(`${reg.url}-/githubusercontent/release-assets.githubusercontent.com/github-production-release-asset/${v}/${pack}`, { signal: ac.signal });
      assert.equal(r.status, 200, 'F3 drip: 200 at once');
      const rd = r.body.getReader();
      const t0 = Date.now(); let n = 0;
      while (n < 2) n += (await rd.read()).value.length;
      ac.abort();
      assert.ok(Date.now() - t0 >= 900, 'F3 drip: a byte a second');
    });
    for (const [name, hops] of [['hops-5', 5], ['hops-6', 6]]) await drive(name, async () => { const r = await download(reg, packUrl); assert.deepEqual([r.status, r.hops.length], [200, hops], `F3 ${name}: ${hops} redirects`); assert.ok(r.hops.every((h) => new URL(h).hostname.endsWith('.githubusercontent.com')), `F3 ${name}: each to a stand-in host`); });
    for (const [name, to] of [['redirect-elsewhere', /^https:\/\/evil\.example\//], ['redirect-http', /^http:\/\/release-assets\.githubusercontent\.com\//], ['redirect-lookalike', /^https:\/\/githubusercontent\.com\.evil\.example\//], ['redirect-loopback', /^http:\/\/127\.0\.0\.1:\d+\//], ['redirect-suffix', /^https:\/\/evilgithubusercontent\.com\//]]) {
      await drive(name, async () => { const r = await fetch(`${reg.url}${REPO}/releases/download/v${v}/${pack}`, { redirect: 'manual' }); assert.match(r.headers.get('location') ?? '', to, `F3 ${name}: the redirect's target`); });
    }
    const stand = `${reg.url}-/githubusercontent/release-assets.githubusercontent.com/github-production-release-asset/${v}/`;
    await drive('big-pack', async () => {
      const r = await fetch(`${stand}${pack}`);
      assert.equal(r.headers.get('content-length'), null, 'F3 big-pack: no content-length');
      let n = 0; for await (const c of r.body) n += c.length;
      assert.equal(n, 64 * 1024 * 1024 + 1, 'F3 big-pack: 64 MiB and one byte');
    });
    await drive('big-bundle', async () => { const ac = new AbortController(); const r = await fetch(`${stand}${pack}.sigstore.json`, { signal: ac.signal }); assert.equal(r.headers.get('content-length'), String(1024 * 1024 + 1), 'F3 big-bundle: 1 MiB and one byte declared'); ac.abort(); });
    await drive('bundle-at-cap', async () => { const b = await download(reg, bundleUrl); assert.equal(b.body.length, 1024 * 1024, 'F3 bundle-at-cap: exactly 1 MiB'); assert.equal(bundleProblem(JSON.parse(b.body), root, { version: v, bytes: tgzOf(v) }), null, 'F3 bundle-at-cap: still a good bundle'); });
    await drive('pack-at-cap', async () => {
      const r = await fetch(`${stand}${pack}`);
      assert.equal(r.headers.get('content-length'), String(64 * 1024 * 1024), 'F3 pack-at-cap: 64 MiB declared');
      let n = 0; for await (const c of r.body) n += c.length;
      assert.equal(n, 64 * 1024 * 1024, 'F3 pack-at-cap: exactly 64 MiB');
    });
    await drive('short-body', async () => {
      const r = await fetch(`${stand}${pack}`);
      assert.equal(r.headers.get('content-length'), String(tgzOf(v).length), 'F3 short-body: the whole length declared');
      await assert.rejects((async () => { for await (const c of r.body) void c; })(), 'F3 short-body: the connection closes mid-body');
    });
    assert.deepEqual([...seen].sort(), [...GITHUB_FAILURES].sort(), 'F3 every GitHub failure is driven');
    // FORGERIES apply to the GitHub bundle too; no-slsa serves npm's publish attestation as the asset
    await reg.forge('no-slsa');
    assert.notEqual(statementOf(await bundle()).predicateType, SLSA, 'F3 no-slsa: the asset is not SLSA provenance');
    await reg.forge(null);
    assert.equal(statementOf(await bundle()).predicateType, SLSA, 'F3 no-slsa: undone, the bundle is SLSA again');
    // FAILURES' outages stop GitHub's routes too
    await reg.fail('server-error');
    assert.equal((await download(reg, packUrl)).status, 503, 'F3 server-error: GitHub\'s routes are 503 too');
    await reg.fail(null);
    await assert.rejects(reg.githubFail('nope'), /no GitHub failure called nope/, 'F3 an unknown failure throws');
    assert.ok(asked(0).every((q) => 'authorization' in q && 'user-agent' in q), 'F3 each request logs its authorization and user-agent');
  } finally { await reg.close(); }
});

test('A1 githubAsset follows the release download\'s redirect to its stand-in host, and returns the asset\'s bytes', async () => {
  const reg = await startFakeRegistry();
  try {
    const before = ghAsked(reg).length;
    const [a, b] = probe([asset(PACK_URL), asset(BUNDLE_URL, 'bundle')], ghEnv(reg)).res;
    assert.equal(a.ok, true, `A1 ok (${JSON.stringify(a).slice(0, 300)})`);
    assert.deepEqual(a.bytes, { length: tgzOf(V).length, sha256: sha256(tgzOf(V)) }, 'A1 the registry fixture\'s bytes');
    assert.equal(a.redirects, 1, 'A1 one redirect');
    assert.match(a.url, /^https:\/\/release-assets\.githubusercontent\.com\/[^?#]*$/, 'A1 url is the last URL asked, in its https form, without its query');
    for (const k of ['ok', 'unreachable', 'unpublished', 'refused', 'why', 'bytes', 'url', 'redirects']) assert.ok(k in a, `A1 the answer has ${k}`);
    assert.equal(b.ok, true, 'A1 the bundle too');
    const seen = ghAsked(reg).slice(before).map((q) => q.url);
    assert.equal(seen[0], `/${REPO}/releases/download/v${V}/${PACK}`, 'A1 the fake saw the release download first');
    assert.match(seen[1], /^\/-\/githubusercontent\/release-assets\.githubusercontent\.com\//, 'A1 then the stand-in');
  } finally { await reg.close(); }
});

test('A2 githubAsset follows at most 5 redirects', async () => {
  const reg = await startFakeRegistry();
  try {
    await reg.githubFail('hops-5');
    const [five] = probe([asset(PACK_URL)], ghEnv(reg)).res;
    assert.deepEqual([five.ok, five.redirects], [true, 5], 'A2 five hops are followed');
    await reg.githubFail('hops-6');
    const [six] = probe([asset(PACK_URL)], ghEnv(reg)).res;
    assert.equal(six.refused, 'redirects', 'A2 a sixth is refused');
  } finally { await reg.close(); }
});

test('A4 a redirect anywhere but https to github.com or a githubusercontent.com host is refused, and not followed', async () => {
  const reg = await startFakeRegistry();
  try {
    for (const name of ['redirect-elsewhere', 'redirect-http', 'redirect-lookalike', 'redirect-loopback', 'redirect-suffix']) {
      await reg.githubFail(name);
      const before = ghAsked(reg).length;
      const [r] = probe([asset(PACK_URL)], ghEnv(reg)).res;
      assert.equal(r.refused, 'redirect', `A4 ${name} is refused`);
      assert.equal(ghAsked(reg).length - before, 1, `A4 ${name}: no request past the first`);
    }
  } finally { await reg.close(); }
});

test('A5 a URL that isn\'t exactly https on github.com is refused before any request, in test mode too', async () => {
  const reg = await startFakeRegistry();
  try {
    const bad = [
      `http://github.com/${REPO}/releases/download/v${V}/${PACK}`, `https://evil.example/${REPO}/releases/download/v${V}/${PACK}`,
      `https://github.com:8443/${REPO}/releases/download/v${V}/${PACK}`, `https://x@github.com/${REPO}/releases/download/v${V}/${PACK}`,
      `https://GITHUB.com/${REPO}/releases/download/v${V}/${PACK}`, `ftp://github.com/${REPO}/releases/download/v${V}/${PACK}`,
      `https://github.com/${'a'.repeat(2048)}`, 42,
    ];
    const before = ghAsked(reg).length;
    const res = probe(bad.map((u) => asset(u)), ghEnv(reg)).res;
    bad.forEach((u, i) => assert.equal(res[i].refused, 'url', `A5 ${String(u).slice(0, 60)} is refused url`));
    assert.equal(ghAsked(reg).length, before, 'A5 no request for any of them');
    // url and why name a URL without its userinfo or query
    const [who, asked, missing] = probe([asset(`https://u:pw-secret@github.com/${REPO}/releases/download/v${V}/${PACK}`), asset(`https://GITHUB.com/${REPO}/releases/download/v${V}/${PACK}?sig=q-secret`), asset(`https://github.com/${REPO}/releases/download/v0.0.1/${PACK}?sig=q-secret`)], ghEnv(reg)).res;
    assert.equal(who.refused, 'url', 'A5 a URL with a user is refused url');
    assert.ok(!/secret/.test(who.why ?? ''), `A5 a why carries no userinfo (${who.why})`);
    assert.equal(asked.refused, 'url', 'A5 a URL not its own href is refused url');
    assert.ok(!/secret/.test(asked.why ?? ''), `A5 a refused URL's why carries no query (${asked.why})`);
    assert.ok(missing.why && !/secret/.test(missing.why), `A5 a why carries no query (${JSON.stringify(missing).slice(0, 200)})`);
    assert.equal(missing.url, `https://github.com/${REPO}/releases/download/v0.0.1/${PACK}`, 'A5 url is the last URL asked, without its query');
    // a kind is one of the two words, never a name another object answers to
    const kinds = ['tarball', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 'Pack'];
    probe(kinds.map((kind) => ({ asset: [PACK_URL, kind] })), ghEnv(reg)).res.forEach((r, i) => assert.equal(r.refused, 'input', `A5 a kind that is not pack or bundle is refused input: ${kinds[i]}`));
    // the URL's bound is 2048 characters
    const long = (n) => `https://github.com/${REPO}/releases/download/v${V}/${'a'.repeat(n - `https://github.com/${REPO}/releases/download/v${V}/`.length)}`;
    const [at, past] = probe([asset(long(2048)), asset(long(2049))], ghEnv(reg)).res;
    assert.notEqual(at.refused, 'url', 'A5 a URL of 2048 characters is not refused url');
    assert.equal(past.refused, 'url', 'A5 a URL of 2049 characters is refused url');
  } finally { await reg.close(); }
});

test('A6 no answer, a 5xx or a 429 is unreachable; a 404 is unpublished; any other status is refused', async () => {
  const reg = await startFakeRegistry();
  try {
    const one = () => probe([asset(PACK_URL)], ghEnv(reg)).res[0];
    await reg.fail('unreachable');
    assert.equal(one().unreachable, true, 'A6 reset connections are unreachable');
    await reg.fail('server-error');
    assert.equal(one().unreachable, true, 'A6 a 503 is unreachable');
    await reg.fail(null);
    await reg.githubFail('rate-limited');
    assert.equal(one().unreachable, true, 'A6 rate-limited is unreachable');
    await reg.githubFail('no-asset');
    assert.equal(one().unpublished, true, 'A6 no-asset is unpublished');
    await reg.githubFail('forbidden');
    assert.equal(one().refused, 'status', 'A6 a 403 is refused status');
  } finally { await reg.close(); }
});

test('A7 a pack is at most 64 MiB and a bundle at most 1 MiB; a body cut short is never ok', async () => {
  const reg = await startFakeRegistry();
  try {
    const one = (kind, u = kind === 'pack' ? PACK_URL : BUNDLE_URL) => probe([asset(u, kind)], ghEnv(reg));
    const base = one('pack');
    await reg.githubFail('big-pack');
    const big = one('pack');
    assert.equal(big.res[0].refused, 'too-big', 'A7 a pack over 64 MiB is refused too-big');
    assert.ok(big.rss < base.rss + 32 * 1024, `A7 the probe never holds the body (${big.rss} KiB against ${base.rss})`);
    await reg.githubFail('pack-at-cap');
    const cap = one('pack').res[0];
    assert.deepEqual([cap.ok, cap.bytes?.length, cap.bytes?.sha256], [true, 64 * 1024 * 1024, sha256(Buffer.alloc(64 * 1024 * 1024))], 'A7 a pack of exactly 64 MiB is ok');
    await reg.githubFail('big-bundle');
    const bb = one('bundle').res[0];
    assert.equal(bb.refused, 'too-big', 'A7 a bundle declared over 1 MiB is refused too-big');
    assert.match(bb.why, /declares/, 'A7 refused by its declared length, before reading');
    await reg.githubFail('bundle-at-cap');
    assert.deepEqual([one('bundle').res[0].ok, one('bundle').res[0].bytes.length], [true, 1024 * 1024], 'A7 a bundle of exactly 1 MiB is ok');
    await reg.githubFail('short-body');
    const short = one('pack').res[0];
    assert.deepEqual([short.ok, short.unreachable], [false, true], 'A7 a body cut short is unreachable');
  } finally { await reg.close(); }
});

test('A8 no request carries an Authorization header, every one says user-agent devteam, and the fetch\'s child gets an empty environment', async () => {
  const reg = await startFakeRegistry();
  try {
    const marks = path.join(atmp, 'marks.jsonl');
    const marker = path.join(atmp, 'marker.cjs');
    fs.writeFileSync(marker, `require('node:fs').appendFileSync(${JSON.stringify(marks)}, JSON.stringify({ argv: process.argv.slice(1, 2), exec: process.execArgv.slice(0, 1) }) + '\\n');\n`);
    probe([asset(PACK_URL), asset(BUNDLE_URL, 'bundle')], ghEnv(reg));
    for (const name of ['hops-5', 'redirect-loopback', 'rate-limited', 'forbidden', 'short-body']) { await reg.githubFail(name); probe([asset(PACK_URL)], ghEnv(reg)); }
    await reg.githubFail(null);
    const asked = ghAsked(reg);
    assert.ok(asked.length >= 12, `A8 the fake saw the probes (${asked.length})`);
    assert.ok(asked.every((q) => q.authorization === null), 'A8 no request carried an Authorization header');
    assert.ok(asked.every((q) => q['user-agent'] === 'devteam'), 'A8 every request says user-agent devteam');
    const [r] = probe([asset(PACK_URL)], ghEnv(reg, { NODE_OPTIONS: `--require ${marker}` })).res;
    assert.equal(r.ok, true, 'A8 the marked run fetched');
    const seen = cliRead(fs.readFileSync, fs, marks, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    assert.ok(seen.some((m) => /devteam\.mjs$/.test(m.argv[0] ?? '')), 'A8 the marker saw the CLI\'s process');
    assert.ok(!seen.some((m) => m.exec[0] === '-e' || m.argv.length === 0), 'A8 the child\'s environment is empty');
  } finally { await reg.close(); }
});

test('A9 DEVTEAM_GITHUB_DOWNLOAD must be exactly a loopback http origin, or githubAsset throws before any request', async () => {
  const reg = await startFakeRegistry();
  try {
    const p = reg.port;
    const before = ghAsked(reg).length;
    for (const v of [`http://localhost:${p}/`, `http://[::1]:${p}/`, `https://127.0.0.1:${p}/`, `http://127.0.0.1:${p}`, `http://127.0.0.1:${p}/x/`, 'http://127.0.0.1:0/', 'http://127.0.0.1:65536/', 'http://127.0.0.1:080/']) {
      const [r] = probe([asset(PACK_URL)], ghEnv(reg, { DEVTEAM_GITHUB_DOWNLOAD: v })).res;
      assert.equal(r.thrown, 'EDEVTEAMGITHUB', `A9 ${v} throws`);
    }
    assert.equal(ghAsked(reg).length, before, 'A9 before any request');
    // empty is the same as unset: github.com itself; a URL refused before any request keeps it off the network
    const [e] = probe([asset('https://evil.example/x')], ghEnv(reg, { DEVTEAM_GITHUB_DOWNLOAD: '' })).res;
    assert.deepEqual([e.thrown, e.refused], [undefined, 'url'], 'A9 empty is the same as unset');
  } finally { await reg.close(); }
});
