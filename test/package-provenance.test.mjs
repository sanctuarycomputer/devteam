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
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { bareProject } from './lib/kit.mjs';
import { startFakeRegistry, FIXTURES, NAME, FORGERIES, GITHUB_REPO, packName, releaseUrl } from './lib/fake-registry.mjs';
import { cliRead } from './lib/cli-source.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-package-provenance-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
const g = (args, cwd) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const REC = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'npm-attestation', 'bundle.json');
// dev-951's recorded bundle: @sigstore/protobuf-specs@0.5.2, its manifest's integrity, and the five
// facts its findings table gives (docs/devteam/project/tickets/dev-951-npm-first-publish-spike/findings.md)
const RECORDED = {
  name: '@sigstore/protobuf-specs',
  version: '0.5.2',
  integrity: 'sha512-SQqvFMt4V78fdjcDdYX6HbiVSOR4QK3ZgwCa2KOsopAgPIHy1rU5UDUmzLl02r5oyyaYcYHR1hpwDRk/yUe+Mw==',
  read: {
    digest: '490aaf14cb7857bf1f7637037585fa1db89548e47840add983009ad8a3aca290203c81f2d6b539503526ccb974dabe68cb26987181d1d61a700d193fc947be33',
    repo: 'sigstore/protobuf-specs',
    workflow: '.github/workflows/typescript-publish.yml',
    ref: 'refs/tags/release/typescript/v0.5.2',
    commit: '0342fe5797edd558c58098033220fb27a2542a28',
  },
};
const integrityOf = (version) => `sha512-${crypto.createHash('sha512').update(cliRead(fs.readFileSync, fs, path.join(FIXTURES, 'registry', `devteam-${version}.tgz`))).digest('base64')}`;

// upstream: a repo whose main holds v0.101.0's commit and whose side branch holds v0.100.0's; v1.0.0 is
// not tagged. The registry's statements name these commits (its { commits } option).
function upstream() {
  const u = path.join(scratch('upstream'), 'devteam');
  fs.mkdirSync(u);
  g(['init', '-q', '-b', 'main'], u);
  g(['commit', '-q', '--allow-empty', '-m', 'one'], u);
  g(['tag', '-a', 'v0.101.0', '-m', 'v0.101.0'], u);
  g(['checkout', '-q', '-b', 'side'], u);
  g(['commit', '-q', '--allow-empty', '-m', 'side'], u);
  g(['tag', 'v0.100.0'], u);
  g(['checkout', '-q', 'main'], u);
  g(['commit', '-q', '--allow-empty', '-m', 'two'], u);
  const sha = (r) => g(['rev-parse', `${r}^{commit}`], u);
  return { dir: u, commits: { '0.101.0': sha('v0.101.0'), '0.100.0': sha('v0.100.0') } };
}
// A fixture instance: the kit copied in with the probe subcommand, init run, main pushed to an origin.
function instance(name) {
  const base = scratch(name);
  const origin = path.join(base, 'origin.git');
  const root = bareProject(base, 'pkg');
  const f = path.join(root, 'docs', 'devteam', 'scripts', 'devteam.mjs');
  const src = cliRead(fs.readFileSync, fs, f, 'utf8');
  const at = 'function cmdPackage() {\n';
  assert.equal(src.split(at).length, 2, 'the kit declares cmdPackage once');
  assert.equal(src.split('\nfunction packageProvenance(').length, 2, 'the kit declares packageProvenance once');
  fs.writeFileSync(f, src.replace(at, () => `${at}  if (positional[0] === '__provenance') { let r; try { const a = JSON.parse(positional[1]); if (a.packFile !== undefined) { a.pack = fs.readFileSync(a.packFile); delete a.packFile; } r = packageProvenance(a); } catch (e) { r = { thrown: e.code ?? null, message: e.message }; } return out(JSON.stringify(r)); }\n`));
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  g(['remote', 'add', 'origin', origin], root);
  g(['add', '-A'], root);
  g(['commit', '-qm', 'init'], root);
  g(['push', '-q', 'origin', 'main'], root);
  // no DEVTEAM_* of the machine's, a hub port of its own, a HOME of its own
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && !/^GIT_/.test(k)));
  clean.HOME = path.join(base, 'home');
  fs.mkdirSync(clean.HOME);
  clean.DEVTEAM_HUB_PORT = '4999';
  // settings.md's upstream_repo, committed (and pushed to main unless { push: false })
  const upstreamRepo = (value, { push = true } = {}) => {
    const sf = path.join(root, 'docs/devteam/project/settings.md');
    const txt = cliRead(fs.readFileSync, fs, sf, 'utf8');
    const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
    const j = JSON.parse(m[1]);
    j.upstream_repo = value;
    fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
    g(['commit', '-qam', `upstream_repo ${value}`], root);
    if (push) g(['push', '-q', 'origin', 'HEAD:main'], root);
  };
  const prov = (args, env) => {
    const r = spawnSync(process.execPath, [f, 'package', '__provenance', JSON.stringify(args)], { cwd: root, env, encoding: 'utf8', timeout: 300000 });
    assert.equal(r.status, 0, `the probe ran: ${r.stderr}`);
    return JSON.parse(r.stdout);
  };
  return { root, clean, prov, upstreamRepo };
}
// git, in the registry's HOME, fetches https://github.com/<repo>.git from a local folder
function gitconfig(home, map) {
  fs.writeFileSync(path.join(home, '.gitconfig'), Object.entries(map).map(([url, dir]) => `[url "${dir}"]\n\tinsteadOf = ${url}\n`).join(''));
}
// a loopback registry of this file's that serves one bundle at the attestations path and logs each ask;
// in a process of its own, since the test blocks on spawnSync while the kit asks it
async function bundleServer(body, want = `/-/npm/v1/attestations/${RECORDED.name.replace('/', '%2f')}@${RECORDED.version}`) {
  const d = scratch('bundle-server');
  fs.writeFileSync(path.join(d, 'body'), body);
  const code = `const http = require('node:http'); const fs = require('node:fs'); const [body, log, want] = process.argv.slice(1);
const server = http.createServer((req, res) => { fs.appendFileSync(log, req.url + '\\n');
  if (req.url === want) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(fs.readFileSync(body)); }
  res.writeHead(404); res.end('{"error":"Not found"}'); });
server.listen(0, '127.0.0.1', () => process.stdout.write(server.address().port + '\\n'));
process.stdin.on('end', () => process.exit(0)); process.stdin.resume();`;
  const log = path.join(d, 'asked');
  fs.writeFileSync(log, '');
  const child = spawn(process.execPath, ['-e', code, path.join(d, 'body'), log, want], { stdio: ['pipe', 'pipe', 'inherit'] });
  const port = await new Promise((resolve, reject) => { child.stdout.once('data', (b) => resolve(String(b).trim())); child.once('exit', (c) => reject(new Error(`bundle server exited ${c}`))); });
  return {
    url: `http://127.0.0.1:${port}/`,
    asked: () => cliRead(fs.readFileSync, fs, log, 'utf8').split('\n').filter(Boolean),
    close: () => new Promise((resolve) => { child.once('exit', resolve); child.stdin.end(); }),
  };
}
// one fixture, one upstream and one fake registry, shared by the registry checks
async function setup(name, opts = {}) {
  const U = upstream();
  const I = instance(name);
  const reg = await startFakeRegistry({ commits: U.commits, ...opts });
  gitconfig(reg.home, { 'https://github.com/sanctuarycomputer/devteam.git': U.dir });
  const env = reg.env(I.clean);
  return { U, I, reg, env, good: (version = '0.101.0', extra = {}) => I.prov({ name: NAME, version, integrity: integrityOf(version), ...extra }, env) };
}

test('P1 the recorded bundle: packageProvenance reads the five facts from its signed statement', async () => {
  assert.equal(crypto.createHash('sha256').update(cliRead(fs.readFileSync, fs, REC)).digest('hex'), 'bd1bf0dfe108dcd57f21c28217aceaa63e041f9cc2023d1ba1deb283ca1c63d4', "P1 the fixture is dev-951's bundle.json, byte for byte");
  const I = instance('p1');
  I.upstreamRepo('sigstore/protobuf-specs');
  const s = await bundleServer(cliRead(fs.readFileSync, fs, REC));
  try {
    const r = I.prov(RECORDED, { ...I.clean, DEVTEAM_NPM_REGISTRY: s.url });
    assert.deepEqual(r.read, RECORDED.read, "P1 read: the subject digest, repository, workflow path, ref and commit, as dev-951's table gives them");
    // Sigstore's chain, the signature, the log's entry, the digest and the repository all pass; release.yml is ours, not sigstore's
    assert.equal(r.refused, 'workflow', `P1 every guard before the workflow passes on the real bundle (${r.why})`);
    // registry paths only: a process on the machine may knock on any loopback port (GET /)
    assert.equal(s.asked().filter((u) => u !== '/').length, 1, `P1 fetched once (${s.asked().join(' ')})`);
  } finally { await s.close(); }
});

test('P2 a forged copy of the recorded bundle (a changed predicate) is refused: the signature', async () => {
  const I = instance('p2');
  I.upstreamRepo('sigstore/protobuf-specs');
  const b = JSON.parse(cliRead(fs.readFileSync, fs, REC, 'utf8'));
  const a = b.attestations.find((x) => x.predicateType === 'https://slsa.dev/provenance/v1');
  const st = JSON.parse(Buffer.from(a.bundle.dsseEnvelope.payload, 'base64'));
  st.predicate.buildDefinition.externalParameters.workflow.path = '.github/workflows/release.yml';
  a.bundle.dsseEnvelope.payload = Buffer.from(JSON.stringify(st)).toString('base64');
  const s = await bundleServer(JSON.stringify(b));
  try {
    const r = I.prov(RECORDED, { ...I.clean, DEVTEAM_NPM_REGISTRY: s.url });
    assert.equal(r.read?.workflow, '.github/workflows/release.yml', 'P2 the forged statement names release.yml');
    assert.equal(r.refused, 'signature', `P2 refused for its signature (${JSON.stringify(r)})`);
    assert.match(r.why, /signature does not verify/, 'P2 and says so');
  } finally { await s.close(); }
});

test('P3 to P13: against the fake registry, a release.yml release passes and each difference is refused, named', async () => {
  const { U, reg, env, good, I } = await setup('p3');
  try {
    // P3 the pass: every guard
    const ok = good();
    assert.equal(ok.ok, true, `P3 0.101.0 passes (${JSON.stringify(ok)})`);
    assert.deepEqual(ok.provenance, { repo: 'sanctuarycomputer/devteam', workflow: '.github/workflows/release.yml', ref: 'refs/tags/v0.101.0', commit: U.commits['0.101.0'] }, 'P3 the provenance verified.json records');
    const refused = async (label, guard, run, why) => {
      const r = await run();
      assert.equal(r.ok, false, `${label}: not ok`);
      assert.equal(r.unreachable, false, `${label}: a refusal, not unreachable`);
      assert.equal(r.refused, guard, `${label}: refused by ${guard} (${JSON.stringify(r)})`);
      if (why) assert.match(r.why, why, `${label}: the reason named`);
    };
    // P4 no attestation; P5 no SLSA provenance among them
    await reg.fail('no-attestation');
    await refused('P4 no attestation', 'no-attestation', () => good(), /no attestations .*\(404\)/);
    await reg.fail(null);
    await reg.forge('no-slsa');
    await refused('P5 no SLSA provenance', 'slsa', () => good(), /0 SLSA provenance entries/);
    await reg.forge(null);
    // P6 a subject digest that differs from the lockfile's integrity
    await reg.fail('digest');
    await refused('P6 the statement names another digest', 'digest', () => good(), /not exactly one digest equal to the integrity/);
    await reg.fail(null);
    await refused('P6 the lockfile names another integrity', 'digest', () => good('0.101.0', { integrity: integrityOf('1.0.0') }));
    // P7 a repository other than upstream_repo
    await reg.fail('repo');
    await refused('P7 another repository', 'repo', () => good(), /someone-else\/devteam.*not https:\/\/github\.com\/sanctuarycomputer\/devteam/);
    await reg.fail(null);
    // P9 another workflow; P10 another ref
    await reg.fail('workflow');
    await refused('P9 another workflow', 'workflow', () => good(), /other\.yml.*not \.github\/workflows\/release\.yml/);
    await reg.fail('ref');
    await refused('P10 another ref', 'ref', () => good(), /refs\/heads\/main.*not refs\/tags\/v0\.101\.0/);
    // P11 a commit other than the tag's on upstream, and a tag upstream doesn't have
    await reg.fail('commit');
    await refused("P11 not the tag's commit", 'commit', () => good(), /is not the tag v0\.101\.0's at upstream/);
    await reg.fail(null);
    await refused('P11 no such tag upstream', 'tag', () => good('1.0.0'), /has no tag v1\.0\.0/);
    // P12 the tag's commit is not on upstream's default branch
    await refused('P12 off the default branch', 'default-branch', () => good('0.100.0'), /not on upstream's default branch/);
    // P13 what a forger can serve: changed after signing, another CA or one with the trusted names and another
    // key, a leaf that is a CA, a log time outside the leaf's, the log's entry or one naming something else, another identity
    // (another workflow, another repository, another ref, a ref the tag's is a prefix of)
    const forgeries = { forged: ['signature', /does not verify/], 'other-ca': ['certificate', /not issued by the test trust root/], expired: ['certificate-time', /not valid at the log's time/], 'bad-set': ['tlog', /signed entry timestamp does not verify/], 'no-tlog': ['tlog', /0 entries/], san: ['identity', /other\.yml.*not https:\/\/github\.com\/sanctuarycomputer\/devteam\/\.github\/workflows\/release\.yml@refs\/tags\/v0\.101\.0/], 'impostor-ca': ['certificate', /not issued by the test trust root/], 'leaf-ca': ['certificate', /not issued by the test trust root/], early: ['certificate-time', /not valid at the log's time/], 'entry-payload': ['tlog', /not for this statement, signature and certificate/], 'entry-sig': ['tlog', /not for this statement, signature and certificate/], 'entry-cert': ['tlog', /not for this statement, signature and certificate/], 'san-repo': ['identity', /devteam-fork\/\.github\/workflows\/release\.yml@refs\/tags\/v0\.101\.0"?, not https:\/\/github\.com\/sanctuarycomputer\/devteam\//], 'san-ref': ['identity', /release\.yml@refs\/pull\/1\/merge"?, not /], 'san-ref-prefix': ['identity', /@refs\/tags\/v0\.101\.0-x"?, not /] };
    for (const [forge, [guard, why]] of Object.entries(forgeries)) {
      await reg.forge(forge);
      await refused(`P13 ${forge}`, guard, () => good(), why);
    }
    await reg.forge(null);
    assert.equal(good().ok, true, 'P13 and the honest bundle passes again');
    // P8 upstream_repo is main's committed one: a PR's own change is ignored
    I.upstreamRepo('someone-else/devteam', { push: false });
    gitconfig(reg.home, { 'https://github.com/sanctuarycomputer/devteam.git': U.dir, 'https://github.com/someone-else/devteam.git': U.dir });
    assert.equal(good().ok, true, "P8 a branch's own upstream_repo changes nothing: main's is read");
    await refused("P8 the PR's repository is still refused", 'repo', () => good('0.99.0', { integrity: integrityOf('0.99.0') }), /not https:\/\/github\.com\/sanctuarycomputer\/devteam/);
    g(['push', '-q', 'origin', 'HEAD:main'], I.root);
    await refused("P8 once main's says someone-else, sanctuarycomputer's is refused", 'repo', () => good(), /not https:\/\/github\.com\/someone-else\/devteam/);
  } finally { await reg.close(); }
});

test('P14 the bundle is fetched once, from the registry the kit names, never through a redirect or npm config', async () => {
  const { reg, env, good, I } = await setup('p14', { fail: 'hostile-env' });
  try {
    const before = reg.requests().length;
    const r = good();
    assert.equal(r.ok, true, `P14 npm_config_registry and its kin in the environment change nothing (${JSON.stringify(r)})`);
    // registry paths only: a process on the machine may knock on any loopback port (GET /)
    const asked = reg.requests().slice(before).map((q) => q.url).filter((u) => u !== '/');
    assert.deepEqual(asked, [`/-/npm/v1/attestations/${NAME.replace('/', '%2f')}@0.101.0`], 'P14 one request: the bundle, once');
    assert.deepEqual(reg.calls(), [], 'P14 and no npm call');
    await reg.fail('redirect');
    const b2 = reg.requests().length;
    const red = good();
    assert.equal(red.unreachable, true, `P14 a redirect is unreachable (${JSON.stringify(red)})`);
    assert.equal(red.ok, false, 'P14 never a pass');
    assert.ok(!reg.requests().slice(b2).some((q) => q.url.startsWith('/-/moved/')), 'P14 the redirect is not followed');
    for (const bad of ['http://localhost:1/', 'https://registry.npmjs.org/', 'http://127.0.0.1:0/']) {
      const t = I.prov({ name: NAME, version: '0.101.0', integrity: integrityOf('0.101.0') }, { ...env, DEVTEAM_NPM_REGISTRY: bad });
      assert.equal(t.thrown, 'EDEVTEAMREGISTRY', `P14 DEVTEAM_NPM_REGISTRY=${bad} throws as npmRun's rule says`);
    }
  } finally { await reg.close(); }
});

test('P15 an unreachable registry or upstream is reported unreachable, never a pass', async () => {
  const { reg, env, good, I } = await setup('p15');
  try {
    for (const f of ['unreachable', 'server-error']) {
      await reg.fail(f);
      const r = good();
      assert.equal(r.unreachable, true, `P15 ${f}: unreachable (${JSON.stringify(r)})`);
      assert.equal(r.ok, false, `P15 ${f}: never a pass`);
      assert.match(r.why, /can't be reached|answered 503/, `P15 ${f}: says so`);
    }
    await reg.fail(null);
    gitconfig(reg.home, { 'https://github.com/sanctuarycomputer/devteam.git': 'http://127.0.0.1:9/devteam.git' });
    const u = good();
    assert.equal(u.unreachable, true, `P15 upstream unreachable: unreachable (${JSON.stringify(u)})`);
    assert.equal(u.ok, false, 'P15 upstream unreachable: never a pass');
    assert.match(u.why, /upstream .* can't be reached/, 'P15 upstream: says so');
  } finally { await reg.close(); }
});

test('P16 the test CA: only beside a loopback registry, else every call is refused; it replaces the public root', async () => {
  const { reg, env, I } = await setup('p16');
  try {
    const args = { name: NAME, version: '0.101.0', integrity: integrityOf('0.101.0') };
    for (const unset of [{ DEVTEAM_NPM_REGISTRY: '' }, { DEVTEAM_NPM_REGISTRY: undefined }]) {
      const e = { ...env, ...unset };
      if (unset.DEVTEAM_NPM_REGISTRY === undefined) delete e.DEVTEAM_NPM_REGISTRY;
      const r = I.prov(args, e);
      assert.equal(r.refused, 'test-ca', `P16 DEVTEAM_SIGSTORE_TEST_CA with the public registry (${JSON.stringify(unset)}): refused whole (${JSON.stringify(r)})`);
    }
    const bad = path.join(reg.dir, 'not-a-root.json');
    fs.writeFileSync(bad, '{"v":1}');
    assert.equal(I.prov(args, { ...env, DEVTEAM_SIGSTORE_TEST_CA: bad }).refused, 'test-ca', 'P16 an unreadable trust root: refused whole');
  } finally { await reg.close(); }
  // the recorded bundle, signed by Sigstore, under the fake's test CA: its certificate is not trusted
  const P = instance('p16b');
  P.upstreamRepo('sigstore/protobuf-specs');
  const reg2 = await startFakeRegistry();
  const s = await bundleServer(cliRead(fs.readFileSync, fs, REC));
  try {
    const r = P.prov(RECORDED, { ...P.clean, DEVTEAM_NPM_REGISTRY: s.url, DEVTEAM_SIGSTORE_TEST_CA: reg2.caFile });
    assert.equal(r.refused, 'certificate', `P16 the test CA replaces Sigstore's root (${JSON.stringify(r)})`);
  } finally { await s.close(); await reg2.close(); }
});

test('P17 the temp folder: no repository around it is read, and none is left behind', async () => {
  const { reg, env, I } = await setup('p17');
  try {
    // a temp folder inside a repository whose own config forbids the local upstream: read, it would fail the call
    const around = scratch('p17-around');
    execFileSync('git', ['init', '-q', around]);
    execFileSync('git', ['config', 'protocol.file.allow', 'never'], { cwd: around });
    const tmp = path.join(around, 'tmp');
    fs.mkdirSync(tmp);
    const r = I.prov({ name: NAME, version: '0.101.0', integrity: integrityOf('0.101.0') }, { ...env, TMPDIR: tmp });
    assert.equal(r.ok, true, `P17 a repository around the temp folder changes nothing (${JSON.stringify(r)})`);
    assert.deepEqual(fs.readdirSync(tmp).filter((n) => n.startsWith('devteam-provenance-')), [], 'P17 no devteam-provenance-* folder is left');
  } finally { await reg.close(); }
});

// ---- the GitHub form (kit-install@2; kit-1052): resolved is the pin's release URL, the bundle the
// <pack>.sigstore.json asset beside it, fetched through githubAsset from the fake GitHub, and the inclusion
// guard. Checks G1 to G5, as in the ticket's spec.
const ghUrl = (version) => releaseUrl(GITHUB_REPO, version, packName(NAME, version));
const tgzPath = (version) => path.join(FIXTURES, 'registry', `devteam-${version}.tgz`);
const ghArgs = (version = '0.101.0', extra = {}) => ({ name: NAME, version, integrity: integrityOf(version), resolved: ghUrl(version), ...extra });
// what the kit asked the fake, registry paths only (a process on the machine may knock with GET /)
const askedSince = (reg, n) => reg.requests().slice(n).map((q) => q.url).filter((u) => u !== '/');
const refusedBy = (r, label, guard, why) => {
  assert.equal(r.ok, false, `${label}: not ok (${JSON.stringify(r)})`);
  assert.equal(r.unreachable, false, `${label}: a refusal, not unreachable`);
  assert.equal(r.unpublished, false, `${label}: a refusal, not unpublished`);
  assert.equal(r.refused, guard, `${label}: refused by ${guard} (${JSON.stringify(r)})`);
  if (why) assert.match(r.why, why, `${label}: the reason named`);
};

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
