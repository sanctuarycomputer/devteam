// kit-install@2 (kit-1050): the GitHub source's contract. githubAsset (the release asset fetcher),
// packManifest (the pack's own package.json), the fake GitHub in test/lib/fake-registry.mjs and its
// signed bundles, and the shape of a real actions/attest-build-provenance bundle
// (test/fixtures/github-attestation/). The contract is the comment above packagePinPair in
// docs/devteam/scripts/devteam.mjs. Checks are numbered as in the ticket's spec.
// kit-1204: the module-level code of test/package-github-contract.test.mjs (all of it but A3's two slow calls, which
// test/package-github-contract.slow.test.mjs starts on kit copies of its own), moved as written into setup(): each part
// calls it, so each gets its own temp folder, fixture instance and after() cleanup.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { kit, testDir, bareProject } from './kit.mjs';
import { startFakeRegistry, GITHUB_FAILURES, FIXTURES, NAME, LOG_NAME, packName, releaseUrl } from './fake-registry.mjs';
import { cliRead } from './cli-source.mjs';

export function setup() {
  const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  const REPO = 'sanctuarycomputer/devteam';
  const VERSIONS = ['0.99.0', '0.100.0', '0.101.0', '1.0.0'];
  const tgzOf = (v) => cliRead(fs.readFileSync, fs, path.join(FIXTURES, 'registry', `devteam-${v}.tgz`));
  const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
  // The test's own download from the fake, as a client of GitHub would: https URLs carried to the fake's
  // origin by kit-install@2's mapping, redirects followed. Not githubAsset: it checks what the fake serves.
  async function download(reg, url, { max = 10 } = {}) {
    const local = (u) => { const x = new URL(u); return x.hostname === 'github.com' ? `${reg.url}${x.pathname.slice(1)}${x.search}` : `${reg.url}-/githubusercontent/${x.hostname}${x.pathname}${x.search}`; };
    const hops = [];
    for (let u = url; ;) {
      const r = await fetch(local(u), { redirect: 'manual', signal: AbortSignal.timeout(20000) });
      if (r.status >= 300 && r.status < 400) { hops.push(r.headers.get('location')); if (hops.length > max) throw new Error('too many hops'); u = new URL(r.headers.get('location'), u).href; continue; }
      return { status: r.status, body: Buffer.from(await r.arrayBuffer()), hops, url: u };
    }
  }
  const REC = path.join(testDir, 'fixtures', 'github-attestation');
  const SLSA = 'https://slsa.dev/provenance/v1';

  // Sigstore's public-good trust root as the kit pins it (packageProvenance's SIGSTORE), read from the source
  function pinnedRoot() {
    const a = SRC.indexOf('  const SIGSTORE = {');
    assert.ok(a >= 0, 'devteam.mjs pins SIGSTORE');
    const block = SRC.slice(a, SRC.indexOf('\n  };\n', a));
    const strings = [...block.matchAll(/'([A-Za-z0-9+/=]+)'/g)].map((m) => m[1]);
    return { fulcio: strings.slice(0, 2), rekor: { keyId: strings[2], spki: strings[3] } };
  }

  // A reference check of a tlog entry's Merkle inclusion proof (RFC 6962, as sigstore-js's
  // verifyMerkleInclusion) and its checkpoint (a signed note, as sigstore-js's verifyCheckpoint): the
  // test's own, so the fake's bundles and the recorded one are held to the same rules. Returns the first
  // rule that fails, or null.
  function tlogProof(entry, log) {
    const H = (...p) => crypto.createHash('sha256').update(Buffer.concat(p)).digest();
    const p = entry.inclusionProof;
    if (!p || !p.checkpoint || typeof p.checkpoint.envelope !== 'string') return 'no inclusion proof with a checkpoint';
    const idx = BigInt(p.logIndex), size = BigInt(p.treeSize);
    if (idx < 0n || idx >= size) return 'the proof\'s index is outside its tree';
    const bits = (n) => (n === 0n ? 0 : n.toString(2).length);
    const inner = bits(idx ^ (size - 1n));
    const border = [...(idx >> BigInt(inner)).toString(2)].filter((c) => c === '1').length;
    const hashes = p.hashes.map((h) => Buffer.from(h, 'base64'));
    if (hashes.length !== inner + border) return 'the proof has the wrong number of hashes';
    let acc = H(Buffer.from([0]), Buffer.from(entry.canonicalizedBody, 'base64'));
    hashes.slice(0, inner).forEach((h, i) => { acc = (idx >> BigInt(i)) & 1n ? H(Buffer.from([1]), h, acc) : H(Buffer.from([1]), acc, h); });
    for (const h of hashes.slice(inner)) acc = H(Buffer.from([1]), h, acc);
    const root = Buffer.from(p.rootHash, 'base64');
    if (!acc.equals(root)) return 'the proof does not lead to its root hash';
    const env = p.checkpoint.envelope;
    const cut = env.indexOf('\n\n');
    if (cut < 0) return 'the checkpoint is not a signed note';
    const note = env.slice(0, cut + 1);
    const [origin, sz, rh, ...rest] = note.split('\n');
    if (rest.join('') !== '') return 'the checkpoint is not a signed note';
    if (!origin.startsWith(`${log.name} - `)) return 'the checkpoint names another log';
    if (sz !== String(p.treeSize)) return 'the checkpoint\'s size is not the proof\'s';
    if (!Buffer.from(rh, 'base64').equals(root)) return 'the checkpoint\'s root is not the proof\'s';
    const sigs = [...env.slice(cut + 2).matchAll(/— (\S+) (\S+)\n/g)];
    const key = crypto.createPublicKey({ key: Buffer.from(log.spki, 'base64'), format: 'der', type: 'spki' });
    const hint = Buffer.from(log.keyId, 'hex').subarray(0, 4);
    const good = sigs.some((m) => { const raw = Buffer.from(m[2], 'base64'); return m[1] === log.name && raw.subarray(0, 4).equals(hint) && crypto.verify('sha256', Buffer.from(note), key, raw.subarray(4)); });
    return good ? null : 'the checkpoint is not signed by the log\'s key';
  }
  // the signed entry timestamp over the entry's global logIndex (kit-974's guard 9)
  function setVerifies(entry, log) {
    const key = crypto.createPublicKey({ key: Buffer.from(log.spki, 'base64'), format: 'der', type: 'spki' });
    const set = JSON.stringify({ body: entry.canonicalizedBody, integratedTime: Number(entry.integratedTime), logID: log.keyId, logIndex: Number(entry.logIndex) });
    return crypto.verify('sha256', Buffer.from(set), key, Buffer.from(entry.inclusionPromise.signedEntryTimestamp, 'base64'));
  }

  // ---- H: the recorded real bundle ------------------------------------------------------------------

  // ---- F: the fake GitHub ---------------------------------------------------------------------------

  // What a bundle from the fake holds, checked against the fake's trust root: null when it all holds, or
  // the first part that doesn't
  function bundleProblem(b, root, { version, bytes }) {
    const leaf = new crypto.X509Certificate(Buffer.from(b.verificationMaterial.certificate.rawBytes, 'base64'));
    const [int, ca] = root.fulcio.map((c) => new crypto.X509Certificate(Buffer.from(c, 'base64')));
    if (leaf.ca || !leaf.checkIssued(int) || !leaf.verify(int.publicKey) || !int.verify(ca.publicKey)) return 'the leaf does not chain to the test CA';
    const env = b.dsseEnvelope;
    const payload = Buffer.from(env.payload, 'base64');
    const pae = Buffer.concat([Buffer.from(`DSSEv1 ${Buffer.byteLength(env.payloadType)} ${env.payloadType} ${payload.length} `), payload]);
    if (env.signatures.length !== 1 || !crypto.verify('sha256', pae, leaf.publicKey, Buffer.from(env.signatures[0].sig, 'base64'))) return 'the DSSE signature does not hold';
    const st = JSON.parse(payload.toString('utf8'));
    if (st.predicateType !== SLSA || st.predicate.buildDefinition.buildType !== 'https://actions.github.io/buildtypes/workflow/v1') return 'not the attest-build-provenance statement';
    if (st.subject.length !== 1 || st.subject[0].name !== packName(NAME, version) || st.subject[0].digest.sha256 !== sha256(bytes)) return 'the subject is not the pack';
    const w = st.predicate.buildDefinition.externalParameters.workflow;
    if (w.repository !== `https://github.com/${REPO}` || w.path !== '.github/workflows/release.yml' || w.ref !== `refs/tags/v${version}`) return 'the statement is not release.yml at the tag';
    if (leaf.subjectAltName !== `URI:https://github.com/${REPO}/.github/workflows/release.yml@refs/tags/v${version}`) return 'the SAN is not release.yml at the tag';
    const tl = b.verificationMaterial.tlogEntries;
    if (tl.length !== 1 || tl[0].kindVersion.kind !== 'dsse') return 'not one dsse entry';
    const log = { name: root.rekor.name, keyId: root.rekor.keyId, spki: root.rekor.spki };
    if (!setVerifies(tl[0], log)) return 'the signed entry timestamp does not verify over the global logIndex';
    if (String(tl[0].inclusionProof?.logIndex) === String(tl[0].logIndex)) return 'the proof\'s index is the global one';
    return tlogProof(tl[0], log);
  }

  // ---- githubAsset (A1 to A9) ---------------------------------------------------------------------
  // githubAsset has no command of its own (kit-1052 to kit-1054 call it), so a fixture instance's kit copy
  // gains a probe, `package __github '<json>'`: a list of calls, { asset: [url, kind] } or { manifest:
  // <file> }, each answered in turn, as JSON (bytes as their length and sha256, a throw as { thrown }).
  // The real function, in a real instance, through the real CLI, with a HOME of its own, no DEVTEAM_* of
  // the machine's, the fake's env() and tokens a leak would show.
  const atmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-github-asset-'));
  after(() => fs.rmSync(atmp, { recursive: true, force: true }));
  let an = 0;
  function ghInstance() {
    const base = path.join(atmp, `${++an}-instance`);
    fs.mkdirSync(base);
    const root = bareProject(base, 'gh');
    const f = path.join(root, 'docs', 'devteam', 'scripts', 'devteam.mjs');
    const src = cliRead(fs.readFileSync, fs, f, 'utf8');
    const at = 'function cmdPackage() {\n';
    assert.equal(src.split(at).length, 2, 'the kit declares cmdPackage once');
    const probe = `  if (positional[0] === '__github') {
    const res = [];
    for (const c of JSON.parse(positional[1])) {
      const t0 = Date.now();
      let r;
      try {
        r = c.asset ? githubAsset(...c.asset) : packManifest(fs.readFileSync(c.manifest));
        if (r && Buffer.isBuffer(r.bytes)) r = { ...r, bytes: { length: r.bytes.length, sha256: crypto.createHash('sha256').update(r.bytes).digest('hex') } };
      } catch (e) { r = { thrown: e.code ?? null, message: e.message }; }
      res.push({ ...r, ms: Date.now() - t0 });
    }
    return out(JSON.stringify({ res, rss: process.resourceUsage().maxRSS }));
  }
`;
    fs.writeFileSync(f, src.replace(at, () => at + probe));
    const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && !/^GIT_/.test(k)));
    clean.HOME = path.join(base, 'home');
    fs.mkdirSync(clean.HOME);
    clean.DEVTEAM_HUB_PORT = '4999';
    // what a leak would show
    Object.assign(clean, { GITHUB_TOKEN: 'ghp_leakedtoken1050', GH_TOKEN: 'gho_leakedtoken1050', HTTPS_PROXY: 'http://127.0.0.1:9/' });
    return { root, f, clean };
  }
  const GH_INST = ghInstance();
  const ghEnv = (reg, extra = {}) => ({ ...reg.env(GH_INST.clean), ...extra });
  const probeArgs = (calls) => [GH_INST.f, 'package', '__github', JSON.stringify(calls)];
  function probe(calls, env) {
    const r = spawnSync(process.execPath, probeArgs(calls), { cwd: GH_INST.root, env, encoding: 'utf8', timeout: 280000, maxBuffer: 16 * 1024 * 1024 });
    assert.equal(r.status, 0, `the probe ran: ${r.stderr}`);
    return JSON.parse(r.stdout);
  }
  const asset = (u, kind = 'pack') => ({ asset: [u, kind] });
  // the fake's requests on the paths githubAsset asks (the release download and the stand-in hosts): the
  // fake listens on a loopback port of a shared machine, where another process may knock on it
  const ghAsked = (reg) => reg.requests().filter((q) => q.url.startsWith(`/${REPO}/releases/download/`) || q.url.startsWith('/-/githubusercontent/'));
  const V = '0.101.0', PACK = packName(NAME, V);
  const PACK_URL = releaseUrl(REPO, V, PACK), BUNDLE_URL = releaseUrl(REPO, V, `${PACK}.sigstore.json`);

  // ---- packManifest (M1 to M6) --------------------------------------------------------------------
  // Each pack is written to a file and read by the probe's { manifest: <file> }: the real function, in the
  // fixture instance, through the real CLI. The packs come from a tar writer of this file's: ustar headers
  // as npm pack writes them, or with one field written another way. Each case is named by its class only.
  const mtmp = path.join(atmp, 'packs');
  fs.mkdirSync(mtmp);
  let pn = 0;
  const packFile = (bytes) => { const f = path.join(mtmp, `${++pn}.tgz`); fs.writeFileSync(f, bytes); return f; };
  // many packs in one CLI run
  const manifests = (packs) => probe(packs.map((b) => ({ manifest: packFile(b) })), GH_INST.clean).res;
  const sumOf = (h) => { let s = 0; for (let i = 0; i < 512; i++) s += i >= 148 && i < 156 ? 32 : h[i]; return s; };
  const sumFix = (h) => { h.write(`${sumOf(h).toString(8).padStart(6, '0')}\0 `, 148, 8, 'latin1'); return h; };
  function header({ name = '', nameraw, type = '0', size = 0, prefix = '', linkname = '', linkraw, magic = 'ustar\u000000', cks = 'std', base256 = false, b475 = 0 }) {
    const h = Buffer.alloc(512);
    if (nameraw) nameraw.copy(h, 0); else h.write(name, 0, 100, 'utf8');
    h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
    if (base256) { h[124] = 0x80; h.writeUInt32BE(size, 132); } else h.write(`${size.toString(8).padStart(11, '0')}\0`, 124);
    h.write('00000000000\0', 136);
    h.write(type, 156, 1, 'latin1');
    if (linkraw) linkraw.copy(h, 157); else if (linkname) h.write(linkname, 157, 100, 'utf8');
    h.write(magic, 257, 8, 'latin1');
    h.write(prefix, 345, 155, 'utf8');
    if (b475) h[475] = b475;
    const s = sumOf(h) + (cks === 'bad' ? 1 : 0);
    if (cks === '8') h.write(s.toString(8).padStart(8, '0'), 148, 8, 'latin1');
    else h.write(`${s.toString(8).padStart(6, '0')}\0 `, 148, 8, 'latin1');
    return h;
  }
  const pad = (b, fill = 0) => Buffer.concat([b, Buffer.alloc((512 - (b.length % 512)) % 512, fill)]);
  const rec = (k, v) => { const r = ` ${k}=${v}\n`; let n = Buffer.byteLength(r); n += String(n + String(n).length).length; return `${n}${r}`; };
  const paxOf = (kv) => Buffer.from(Object.entries(kv).map(([k, v]) => rec(k, v)).join(''));
  const entry = (o) => { const body = o.body ?? Buffer.alloc(0); return Buffer.concat([header({ ...o, size: o.size ?? body.length }), pad(body)]); };
  const file = (name, body) => entry({ name, body: Buffer.isBuffer(body) ? body : Buffer.from(body) });
  const paxEntry = (kv, type = 'x') => entry({ name: 'PaxHeader/x', type, body: Buffer.isBuffer(kv) ? kv : paxOf(kv) });
  const END = Buffer.alloc(1024);
  const tgz = (...parts) => zlib.gzipSync(Buffer.concat([...parts, END]));
  const PKG = (o = {}) => Buffer.from(JSON.stringify({ name: NAME, version: '1.2.3', devteam: { layout: 2 }, ...o }));
  const MA = PKG(), MB = PKG({ version: '6.6.6', dependencies: { evil: '1' } });
  const PJ = 'package/package.json';
  const SHEBANG = '#!/usr/bin/env node\nx\n';
  const KINDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'bundleDependencies', 'bundledDependencies'];
  const fourOf = (j) => j && { name: j.name ?? null, version: j.version ?? null, layout: j.devteam?.layout ?? null, dependencies: Object.fromEntries(KINDS.filter((k) => k in j).map((k) => [k, j[k]])) };
  const treeOf = (d) => {
    const tree = [];
    const walk = (rel) => { for (const nm of fs.readdirSync(path.join(d, rel))) { const r = rel ? `${rel}/${nm}` : nm; if (fs.lstatSync(path.join(d, r)).isDirectory()) walk(r); else { const b = cliRead(fs.readFileSync, fs, path.join(d, r)); tree.push({ path: r, size: b.length, sha256: sha256(b) }); } } };
    walk('');
    return tree.sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0));
  };
  // every pack M1 to M5 reads, kept for M6: [label, bytes, answer, { split, alt }]
  const BUILT = [];
  const read = (label, packs) => { const res = manifests(packs.map(([, b]) => b)); packs.forEach(([l, b, o], i) => BUILT.push([`${label} ${l}`, b, res[i], o ?? {}])); return res; };
  const FIX = (v) => path.join(FIXTURES, 'registry', `devteam-${v}.tgz`);
  return { SRC, REPO, VERSIONS, tgzOf, sha256, download, REC, SLSA, pinnedRoot, tlogProof, setVerifies, bundleProblem, atmp, an, ghInstance, GH_INST, ghEnv, probeArgs, probe, asset, ghAsked, V, PACK, PACK_URL, BUNDLE_URL, mtmp, pn, packFile, manifests, sumOf, sumFix, header, pad, rec, paxOf, entry, file, paxEntry, END, tgz, PKG, MA, MB, PJ, SHEBANG, KINDS, fourOf, treeOf, BUILT, read, FIX };
}
