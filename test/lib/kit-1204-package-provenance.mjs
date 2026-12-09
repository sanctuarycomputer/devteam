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
// kit-1204: the module-level code of test/package-provenance.test.mjs, moved as written into setup(): each part
// calls it, so each gets its own temp folder, upstream and instances, and its own after() cleanup. The base's own
// setup (the registry helper) is returned as setupRegistry.
import { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { bareProject } from './kit.mjs';
import { startFakeRegistry, FIXTURES, NAME, FORGERIES, GITHUB_REPO, packName, releaseUrl } from './fake-registry.mjs';
import { cliRead } from './cli-source.mjs';

export function setup() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-package-provenance-'));
  after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  let n = 0;
  const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
  const g = (args, cwd) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

  const REC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'fixtures', 'npm-attestation', 'bundle.json');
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
  return { tmp, scratch, g, REC, RECORDED, integrityOf, upstream, instance, gitconfig, bundleServer, setupRegistry: setup, ghUrl, tgzPath, ghArgs, askedSince, refusedBy };
}
