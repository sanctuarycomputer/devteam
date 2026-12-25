// package install and package status (kit-956; kit-install@1's install step, the hub tree and pruning).
// Checks are numbered as in the ticket's spec (I1 to I12). Every run is the real CLI in a fixture
// instance (or, for --into, a copy of the kit outside any repo, as the box has it) against
// test/lib/fake-registry.mjs: a loopback registry, a fake npm first on PATH, and statements signed by
// the fake's own test CA, whose commits name an upstream repo of this file's (git reaches it through
// the registry HOME's url.insteadOf). The fixture's kit copy gains a probe at cmdPackage's start: with
// DT_FS_LOG set it logs every fs write it makes (mkdirSync, writeFileSync, renameSync, symlinkSync,
// unlinkSync, rmSync, rmdirSync) as JSON lines, each with the path (or the two) it names, and with DT_CRASH_AFTER_PLACE set it kills itself
// (SIGKILL) as soon as a step's new folder is renamed into place: a crash between the extract and the
// rename of current.
// This part: the GitHub form (kit-install@2) with the fake npm (G1 to G4, G6 to G8, G14).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { kit } from './lib/kit.mjs';
import { NAME, packName } from './lib/fake-registry.mjs';
import { setup } from './lib/kit-1204-package-install.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { scratch, g, integrityOf, L1, L2, F1, F2, REPO, upstream, UP, registry, instance, current, listing, record, seedCurrent, packagePinPair, verifiedInstall, asked, ghPair, pinPair, ciCalls } = await setup();

test('G1 a GitHub-form pin: the kit fetches the pack once, npm ci installs that file through a scratch file: pair beside the staged folder, no npm audit, the committed pair kept, verified.json of the same v1 fields', async () => {
  const t = await instance('g1', { source: 'github' });
  const main = Object.fromEntries(['package.json', 'package-lock.json'].map((f) => [f, g(['show', `main:docs/devteam/${f}`], t.root) + '\n']));
  assert.deepEqual(main, ghPair(L1, 1), 'G1 main holds the GitHub-form pin');
  const before = asked(t.reg).packs.length;
  const r = t.dt(['package', 'install']);
  const ran = ciCalls(t).at(-1);
  const lock = r.fs.find((o) => o.op === 'writeFileSync' && ran && o.a[0] === path.join(ran.cwd, 'package-lock.json'));
  assert.equal(JSON.parse(lock?.text ?? '{}').packages?.[`node_modules/${NAME}`]?.resolved, `file:${packName(NAME, L1)}`, 'G1 npm ci ran on a lock of the scratch folder\'s own, naming the local file, never the committed pair');
  assert.equal(r.status, 0, `G1 exit 0 (${r.stdout}${r.stderr})`);
  const dir = path.join(t.kitTree, F1);
  assert.equal(current(t.kitTree), F1, 'G1 current names the folder');
  assert.equal(JSON.parse(cliRead(fs.readFileSync, fs, path.join(dir, 'node_modules', ...NAME.split('/'), 'package.json'), 'utf8')).version, L1, 'G1 node_modules/<name>/ installed');
  for (const f of ['package.json', 'package-lock.json']) assert.equal(cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8'), main[f], `G1 the folder keeps the committed ${f}`);
  const rec = record(dir);
  assert.deepEqual(Object.keys(rec), ['v', 'name', 'version', 'layout', 'integrity', 'integrity_ok', 'provenance_ok', 'provenance', 'at'], 'G1 verified.json: the same v1 fields');
  assert.deepEqual({ ...rec, at: null }, { v: 1, name: NAME, version: L1, layout: 1, integrity: integrityOf(L1), integrity_ok: true, provenance_ok: true, provenance: { repo: REPO, workflow: '.github/workflows/release.yml', ref: `refs/tags/v${L1}`, commit: UP.commits[L1] }, at: null }, 'G1 verified.json says both checks passed');
  const cis = ciCalls(t);
  assert.equal(cis.length, 1, 'G1 npm ci once');
  assert.equal(cis[0].status, 0, 'G1 npm ci passed the fake npm\'s calling rules');
  assert.ok(cis[0].argv.includes('--offline'), 'G1 npm ci is told it is offline');
  assert.match(path.basename(cis[0].cwd), new RegExp(`^\\.new-${F1.replace(/\./g, '\\.')}-.*\\.npm$`), `G1 npm ci ran in the scratch folder, not the staged one (${cis[0].cwd})`);
  assert.equal(fs.realpathSync(path.dirname(cis[0].cwd)), fs.realpathSync(t.kitTree), 'G1 the scratch folder sits beside the staged one, in .kit');
  const wrote = (n) => r.fs.find((o) => o.op === 'writeFileSync' && o.a[0] === path.join(cis[0].cwd, n));
  assert.ok(wrote('package.json') && wrote('package-lock.json') && wrote(packName(NAME, L1)), 'G1 the scratch folder got a pair and the pack of its own');
  assert.equal(t.reg.calls().filter((c) => c.argv[0] === 'audit').length, 0, 'G1 npm audit signatures is not run');
  const q = asked(t.reg);
  assert.equal(q.packs.length - before, 1, 'G1 the pack is fetched once (no second download by npm)');
  assert.deepEqual(q.tarballs, [], 'G1 no tarball is asked of the registry');
  assert.deepEqual(listing(t.kitTree), [F1, 'current'].sort(), 'G1 nothing left of the step');
});

test('G2 a pack whose sha512 isn\'t the pin\'s is refused (integrity) before provenance or npm', async () => {
  const t = await instance('g2', { source: 'github' });
  await t.reg.githubFail('replaced');
  const b = asked(t.reg).bundles.length;
  const r = t.dt(['package', 'install']);
  assert.equal(r.status, 1, `G2 exit 1 (${r.stderr})`);
  assert.match(r.stderr, /refused \(integrity\)/, `G2 named integrity (${r.stderr})`);
  assert.equal(asked(t.reg).bundles.length, b, 'G2 its bundle is never fetched');
  assert.equal(ciCalls(t).length, 0, 'G2 npm ci never runs');
  assert.deepEqual(listing(t.kitTree), [], 'G2 nothing installed');
});

test('G3 the pack\'s provenance is checked (packageProvenance, GitHub form): a refusal leaves nothing', async () => {
  const t = await instance('g3', { source: 'github' });
  for (const [fail, cause] of [['digest', 'provenance:digest'], ['repo', 'provenance:repo'], ['no-bundle', 'unpublished']]) {
    await t.reg.githubFail(fail);
    const r = t.dt(['package', 'install']);
    assert.equal(r.status, 1, `G3 ${fail}: exit 1 (${r.stderr})`);
    assert.match(r.stderr, new RegExp(`refused \\(${cause.replace(/[.:]/g, '\\$&')}\\)`), `G3 ${fail}: named ${cause} (${r.stderr})`);
    assert.equal(ciCalls(t).length, 0, `G3 ${fail}: npm ci never runs`);
    assert.deepEqual(listing(t.kitTree), [], `G3 ${fail}: nothing installed`);
  }
});

test('G4 a GitHub-form pin of another repository than main\'s upstream_repo, or of another tag, is refused before anything is fetched', async () => {
  const t = await instance('g4', { source: 'github', pin: null });
  const other = ghPair(L1, 1, 'someone/devteam');
  const tag = ghPair(L1, 1);
  tag['package-lock.json'] = tag['package-lock.json'].replace(`/v${L1}/`, `/v${L2}/`);
  for (const [what, pair] of [['another repository', other], ['another tag', tag]]) {
    pinPair(t, pair);
    const n0 = t.reg.requests().length, c0 = t.reg.calls().length;
    const r = t.dt(['package', 'install']);
    assert.equal(r.status, 1, `G4 ${what}: exit 1 (${r.stderr})`);
    assert.match(r.stderr, /refused \(pin\)/, `G4 ${what}: refused as a pin (${r.stderr})`);
    assert.equal(t.reg.requests().length, n0, `G4 ${what}: nothing fetched`);
    assert.equal(t.reg.calls().length, c0, `G4 ${what}: npm never runs`);
  }
});

test('G6 a layout-2 GitHub-form install also goes into the hub tree, from the same fetched pack, with its own verified.json', async () => {
  const t = await instance('g6', { source: 'github', pin: L2 });
  const before = asked(t.reg).packs.length;
  const r = t.dt(['package', 'install']);
  assert.equal(r.status, 0, `G6 exit 0 (${r.stderr})`);
  assert.equal(current(t.hubTree), F2, 'G6 the hub\'s current switched');
  const rec = record(path.join(t.hubTree, F2));
  assert.equal(rec.integrity_ok && rec.provenance_ok && rec.version === L2, true, 'G6 the hub folder verified');
  assert.equal(cliRead(fs.readFileSync, fs, path.join(t.hubTree, F2, 'package-lock.json'), 'utf8'), ghPair(L2, 2)['package-lock.json'], 'G6 the hub folder keeps the GitHub-form pair');
  assert.equal(ciCalls(t).length, 2, 'G6 npm ci in .kit and in the hub');
  assert.equal(asked(t.reg).packs.length - before, 1, 'G6 the pack fetched once for both');
});

test('G7 an install folder made from either form fits a pin of the other: verified, kept as it is, nothing fetched or run', async () => {
  // npm-form folders under a GitHub-form pin
  const t = await instance('g7', { source: 'github' });
  const npmFolder = verifiedInstall(t.kitTree, L1, { integrity: integrityOf(L1), layout: 1 });
  seedCurrent(t.kitTree, npmFolder);
  const n0 = t.reg.requests().length;
  const r = t.dt(['package', 'install']);
  assert.equal(r.status, 0, `G7 exit 0 (${r.stderr})`);
  assert.match(r.stdout, /installed, verified and current already/, 'G7 an npm-form folder fits a GitHub-form pin');
  assert.equal(t.reg.requests().length, n0, 'G7 nothing fetched');
  // and a GitHub-form folder under an npm-form pin
  const u = await instance('g7b', { source: 'github' });
  assert.equal(u.dt(['package', 'install']).status, 0, 'G7 a GitHub-form install');
  const n1 = u.reg.calls().length;
  pinPair(u, packagePinPair({ name: NAME, version: L1, integrity: integrityOf(L1), resolved: `https://registry.npmjs.org/${NAME}/-/devteam-${L1}.tgz`, layout: 1 }));
  const v = u.dt(['package', 'install']);
  assert.equal(v.status, 0, `G7 npm pin: exit 0 (${v.stderr})`);
  assert.match(v.stdout, /installed, verified and current already/, 'G7 a GitHub-form folder fits an npm-form pin');
  assert.equal(u.reg.calls().length, n1 + 1, 'G7 only npm --version ran');
});

test('G8 package status names the pin\'s and each install\'s source; a folder whose GitHub pair names another repository than its provenance is unverified', async () => {
  const t = await instance('g8', { source: 'github' });
  assert.equal(t.dt(['package', 'install']).status, 0, 'G8 install');
  const npmFolder = verifiedInstall(t.kitTree, '0.100.0', { layout: 1 });
  const s = JSON.parse(t.dt(['package', 'status', '--json']).stdout);
  assert.deepEqual(s.pin_source, { source: 'github', repo: REPO }, 'G8 the pin\'s source');
  assert.deepEqual(s.kit.installs.map((i) => [i.folder, i.verified, i.source]), [[npmFolder, true, { source: 'npm' }], [F1, true, { source: 'github', repo: REPO }]], 'G8 each install\'s source');
  const text = t.dt(['package', 'status']).stdout;
  assert.match(text, new RegExp(`^pin: .*, from GitHub's release of ${REPO}$`, 'm'), `G8 the text names the pin's source (${text})`);
  assert.match(text, new RegExp(`^  ${F1.replace(/\./g, '\\.')}: verified .*, from GitHub's release of ${REPO}$`, 'm'), 'G8 and the GitHub install\'s');
  assert.match(text, new RegExp(`^  ${npmFolder.replace(/\./g, '\\.')}: verified .*, from npm$`, 'm'), 'G8 and the npm install\'s');
  // the same folder, its lock naming another repository than its record's provenance
  const lock = path.join(t.kitTree, F1, 'package-lock.json');
  fs.writeFileSync(lock, ghPair(L1, 1, 'someone/devteam')['package-lock.json']);
  const s2 = JSON.parse(t.dt(['package', 'status', '--json']).stdout);
  assert.deepEqual(s2.kit.installs.find((i) => i.folder === F1)?.verified, false, 'G8 another repository\'s pair is unverified');
  // a sibling repository whose name starts with the provenance repo's is another repository too
  fs.writeFileSync(lock, ghPair(L1, 1, `${REPO}-x`)['package-lock.json']);
  const s3 = JSON.parse(t.dt(['package', 'status', '--json']).stdout);
  assert.deepEqual(s3.kit.installs.find((i) => i.folder === F1)?.verified, false, 'G8 a sibling repository\'s pair is unverified');
  // an npm-form pin names npm, in the report and the text
  const n = await instance('g8-npm');
  const ns = JSON.parse(n.dt(['package', 'status', '--json']).stdout);
  assert.deepEqual(ns.pin_source, { source: 'npm' }, 'G8 an npm-form pin\'s source');
  assert.match(n.dt(['package', 'status']).stdout, /^pin: .*, from npm$/m, 'G8 the text names npm for an npm-form pin');
});

test('G14 in a project, --into --source github installs from main\'s upstream_repo; a bad upstream_repo is refused before anything is fetched; --source takes --into', async () => {
  const t = await instance('g14');
  const into = path.join(t.root, '..', 'alpha');
  const before = asked(t.reg).packs.length;
  const r = t.dt(['package', 'install', '--version', L1, '--into', into, '--source', 'github']);
  assert.equal(r.status, 0, `G14 main's upstream_repo: exit 0 (${r.stdout}${r.stderr})`);
  assert.equal(record(into).provenance.repo, REPO, 'G14 installed from main\'s upstream_repo, verified');
  assert.equal(asked(t.reg).packs.length - before, 1, 'G14 the release asset fetched once');
  const no = t.dt(['package', 'install', '--source', 'github']);
  assert.equal(no.status, 1, `G14 --source with no --into: exit 1 (${no.stderr})`);
  assert.match(no.stderr, /--source goes with --version v --into <dir>/, 'G14 --source with no --into: named');
  for (const up of ['a/b/c', '../x', 'https://evil.example/x']) {
    const b = await instance(`g14-${up.replace(/\W/g, '')}`, { source: 'npm', settings: { upstream_repo: up } });
    const n = asked(b.reg).packs.length;
    const dir = path.join(b.root, '..', 'alpha');
    const x = b.dt(['package', 'install', '--version', L1, '--into', dir, '--source', 'github']);
    assert.equal(x.status, 1, `G14 upstream_repo ${up}: exit 1 (${x.stdout}${x.stderr})`);
    assert.match(x.stderr, /refused \(upstream\)/, `G14 upstream_repo ${up}: refused (upstream) (${x.stderr})`);
    assert.equal(asked(b.reg).packs.length, n, `G14 upstream_repo ${up}: nothing fetched`);
    assert.equal(fs.existsSync(dir), false, `G14 upstream_repo ${up}: nothing made`);
  }
});
