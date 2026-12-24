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
// This part: --into, pruning, status and the --source of --into (I9 to I14, G9 to G11).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { kit } from './lib/kit.mjs';
import { FIXTURES, NAME } from './lib/fake-registry.mjs';
import { setup } from './lib/kit-1204-package-install.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { kids, scratch, g, integrityOf, L1, L2, F1, F2, REPO, upstream, UP, registry, clean, instance, current, listing, record, seed, seedCurrent, verifiedInstall, asked, ghPair, box } = await setup();

test('I9 package install --version v --into <dir> works with no project (the box\'s case), into an empty folder, clearing a stopped run\'s leftover', async () => {
  const base = scratch('i9');
  const opt = path.join(base, 'opt', 'kit');
  fs.cpSync(kit, opt, { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
  const cwd = path.join(base, 'cwd');
  fs.mkdirSync(cwd);
  assert.notEqual(spawnSync('git', ['rev-parse', '--git-dir'], { cwd, encoding: 'utf8' }).status, 0, 'I9 the folder is in no repo');
  const reg = await registry();
  const into = path.join(base, 'alpha');
  // the folder made empty beforehand, and what a stopped run left beside it
  fs.mkdirSync(into);
  fs.mkdirSync(path.join(base, '.new-alpha-1-deadbeef'));
  const r = spawnSync(process.execPath, [path.join(opt, 'scripts', 'devteam.mjs'), 'package', 'install', '--version', L1, '--into', into], { cwd, env: reg.env(clean()), encoding: 'utf8', timeout: 300000 });
  assert.equal(r.status, 0, `I9 exit 0 (${r.stdout}${r.stderr})`);
  const rec = record(into);
  assert.deepEqual([rec.version, rec.integrity, rec.integrity_ok, rec.provenance_ok, rec.provenance.repo, rec.provenance.commit], [L1, integrityOf(L1), true, true, REPO, UP.commits[L1]], 'I9 verified, its provenance the kit\'s own upstream');
  assert.equal(JSON.parse(cliRead(fs.readFileSync, fs, path.join(into, 'node_modules', ...NAME.split('/'), 'package.json'), 'utf8')).version, L1, 'I9 installed in the folder itself');
  assert.equal(fs.existsSync(path.join(opt, '.kit')), false, 'I9 no .kit made');
  assert.equal(fs.existsSync(path.join(base, '.new-alpha-1-deadbeef')), false, 'I9 a stopped run\'s folder beside it removed');
});

test('I10 pruning keeps current and the previous folder in .kit, and a folder a live process holds', async () => {
  const t = await instance('i10');
  for (const v of ['0.99.0-d12588c848a5', '0.100.0-2adfe5123521', F2]) seed(t.kitTree, path.join(FIXTURES, 'kit-link', v));
  seedCurrent(t.kitTree, '0.99.0-d12588c848a5');
  // a process whose cwd is in 0.100.0's folder holds it; one running a script from 1.0.0's folder by
  // its own name (its cwd elsewhere) holds that one
  const holder = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { cwd: path.join(t.kitTree, '0.100.0-2adfe5123521'), stdio: 'ignore' });
  kids.push(holder);
  const script = path.join(t.kitTree, F2, 'hold.js');
  fs.writeFileSync(script, 'setInterval(() => {}, 1000);\n');
  const runner = spawn(process.execPath, [script], { cwd: os.tmpdir(), stdio: 'ignore' });
  kids.push(runner);
  await new Promise((r) => setTimeout(r, 300));
  const r = t.dt(['package', 'install']);
  assert.equal(r.status, 0, `I10 install: ${r.stderr}`);
  assert.deepEqual(listing(t.kitTree), ['0.100.0-2adfe5123521', '0.99.0-d12588c848a5', F1, F2, 'current'].sort(), 'I10 current and the previous kept, and the folders a cwd and a command line hold');
  for (const k of [holder, runner]) { k.kill('SIGKILL'); await new Promise((r) => k.once('exit', r)); }
  t.pinTo(L2);
  const r2 = t.dt(['package', 'install']);
  assert.equal(r2.status, 0, `I10 second install: ${r2.stderr}`);
  assert.deepEqual(listing(t.kitTree), [F1, F2, 'current'].sort(), 'I10 once nothing holds it, the next switch removes it with the older folder');
});

test('I11 pruning keeps current and the previous folder in the hub tree', async () => {
  const t = await instance('i11', { pin: L2 });
  seed(t.hubTree, path.join(FIXTURES, 'hub', F2), '0.5.0-aaaaaaaaaaaa');
  seed(t.hubTree, path.join(FIXTURES, 'hub', F2), '0.4.0-bbbbbbbbbbbb');
  seedCurrent(t.hubTree, '0.5.0-aaaaaaaaaaaa');
  const r = t.dt(['package', 'install']);
  assert.equal(r.status, 0, `I11 install: ${r.stderr}`);
  assert.equal(current(t.hubTree), F2, 'I11 the hub switched');
  assert.deepEqual(listing(t.hubTree), ['0.5.0-aaaaaaaaaaaa', F2, 'current'].sort(), 'I11 current and the previous kept, the older removed');
  // removed by moving it out of its name first: no removal ever names the folder itself
  const old = path.join(t.hubTree, '0.4.0-bbbbbbbbbbbb');
  const named = r.fs.filter((o) => o.a.includes(old));
  assert.equal(named.length, 1, `I11 one operation names the pruned folder (${JSON.stringify(named)})`);
  assert.equal(named[0].op, 'renameSync', 'I11 it is a rename');
  assert.match(path.basename(named[0].a[1]), /^\.gone-0\.4\.0-bbbbbbbbbbbb-/, 'I11 out of its name, to .gone-*');
});

test('I12 package status --json prints the pin, current, each install\'s record and the hub pointer', async () => {
  const t = await instance('i12', { pin: L2 });
  assert.equal(t.dt(['package', 'install']).status, 0, 'I12 install');
  // an unverified folder beside it (no verified.json)
  seed(t.kitTree, path.join(FIXTURES, 'kit-link', '0.100.0-2adfe5123521'));
  const r = t.dt(['package', 'status', '--json']);
  assert.equal(r.status, 0, `I12 status: ${r.stderr}`);
  const s = JSON.parse(r.stdout);
  assert.equal(s.registry, t.reg.url, 'I12 the registry');
  assert.deepEqual(s.pin, { name: NAME, version: L2, layout: 2, integrity: integrityOf(L2) }, 'I12 the pin');
  assert.equal(s.kit.current, F2, 'I12 .kit\'s current');
  assert.deepEqual(s.kit.installs.map((i) => [i.folder, i.verified]), [['0.100.0-2adfe5123521', false], [F2, true]], 'I12 each install, verified or not');
  assert.deepEqual(s.kit.installs[1].record, record(path.join(t.kitTree, F2)), 'I12 each install\'s record');
  assert.equal(s.kit.installs[0].record, null, 'I12 no record where there is none');
  assert.equal(s.hub.current, F2, 'I12 the hub pointer');
  assert.equal(fs.realpathSync(s.hub.path), fs.realpathSync(t.hubTree), 'I12 the hub tree\'s path');
});

test('I13 a folder under the pin\'s name is used only when its record names this pin in full; anything else there is moved aside and installed again', async () => {
  const t = await instance('i13');
  // verified, the pin's folder name, but another integrity with the same first 12 hex
  const real = Buffer.from(integrityOf(L1).slice(7), 'base64');
  const twin = Buffer.concat([real.subarray(0, 6), crypto.randomBytes(58)]);
  const folder = verifiedInstall(t.kitTree, L1, { integrity: `sha512-${twin.toString('base64')}`, layout: 1 });
  assert.equal(folder, F1, 'I13 the twin sits under the pin\'s folder name');
  const r = t.dt(['package', 'install']);
  assert.equal(r.status, 0, `I13 install: ${r.stderr}`);
  assert.equal(record(path.join(t.kitTree, F1)).integrity, integrityOf(L1), 'I13 the folder was installed again for the pin');
  const dir = path.join(t.kitTree, F1);
  const first = r.fs.find((o) => o.a.includes(dir));
  assert.equal(first.op, 'renameSync', 'I13 the twin was first moved out of the name');
  assert.match(path.basename(first.a[1]), new RegExp(`^\\.gone-${F1.replace(/\./g, '\\.')}-`), 'I13 to .gone-*');
  assert.deepEqual(listing(t.kitTree), [F1, 'current'].sort(), 'I13 nothing left aside');
});

test('I14 a hub refusal after .kit switched exits 2 and names the hub', async () => {
  const t = await instance('i14', { pin: L2 });
  fs.mkdirSync(path.dirname(t.hubTree), { recursive: true });
  fs.writeFileSync(t.hubTree, 'not a folder\n');
  const r = t.dt(['package', 'install']);
  assert.equal(r.status, 2, `I14 exit 2 (${r.stdout}${r.stderr})`);
  assert.match(r.stderr, /hub: refused \(tree\)/, 'I14 the hub refusal named');
  assert.equal(current(t.kitTree), F2, 'I14 .kit switched');
});

test('G9 package install --into takes --source github|npm (without it, npm once npm has the GitHub release; any other value refused); github installs the release asset with no npm view and no registry tarball', async () => {
  const b = await box('g9');
  // a stopped run's leftover beside it is removed; another destination's (alpha-2's) is not
  for (const n of ['.new-alpha-1-deadbeef', '.new-alpha-1-deadbeef.npm', '.new-alpha-2-1-deadbeef']) fs.mkdirSync(path.join(b.base, n));
  const r = b.run(['--version', L1, '--into', b.into, '--source', 'github']);
  assert.equal(r.status, 0, `G9 github: exit 0 (${r.out})`);
  const rec = record(b.into);
  assert.deepEqual([rec.version, rec.integrity, rec.integrity_ok, rec.provenance_ok, rec.provenance.repo], [L1, integrityOf(L1), true, true, REPO], 'G9 github: verified');
  assert.equal(cliRead(fs.readFileSync, fs, path.join(b.into, 'package-lock.json'), 'utf8'), ghPair(L1, 1)['package-lock.json'], 'G9 github: the folder\'s pair is the GitHub form');
  assert.deepEqual(b.reg.calls().map((c) => c.argv[0]).filter((a) => a !== '--version'), ['ci'], 'G9 github: npm ci only, no npm view, no audit');
  assert.deepEqual(asked(b.reg).tarballs, [], 'G9 github: nothing asked of the registry');
  assert.deepEqual(fs.readdirSync(b.base).filter((n) => n.startsWith('.new-')), ['.new-alpha-2-1-deadbeef'], 'G9 its own leftovers removed, another destination\'s kept');
  const d = b.run(['--version', L1, '--into', path.join(b.base, 'default')]);
  assert.equal(d.status, 0, `G9 the default: exit 0 (${d.out})`);
  assert.ok(b.reg.calls().some((c) => c.argv[0] === 'view'), 'G9 without --source, npm is asked for the release (npm view ran)');
  for (const bad of ['gitlab', 'GitHub', '']) {
    const x = b.run(['--version', L1, '--into', path.join(b.base, `bad-${bad}`), '--source', bad]);
    assert.equal(x.status, 1, `G9 --source ${JSON.stringify(bad)}: exit 1 (${x.out})`);
    assert.match(x.out, /is not github or npm/, `G9 --source ${JSON.stringify(bad)}: refused`);
    assert.equal(fs.existsSync(path.join(b.base, `bad-${bad}`)), false, `G9 --source ${JSON.stringify(bad)}: nothing made`);
  }
  const bare = b.run(['--version', L1, '--into', path.join(b.base, 'bare'), '--source']);
  assert.equal(bare.status, 1, `G9 a bare --source: exit 1 (${bare.out})`);
});

test('G10 no fallback between sources: npm\'s E404 or an empty npm view is unpublished with nothing asked of GitHub, and GitHub\'s 404 is unpublished with no npm view', async () => {
  const b = await box('g10');
  const r = b.run(['--version', '0.102.0', '--into', b.into, '--source', 'npm']);
  assert.equal(r.status, 1, `G10 npm E404: exit 1 (${r.out})`);
  assert.match(r.out, /refused \(unpublished\)/, 'G10 npm E404: unpublished');
  assert.deepEqual(asked(b.reg).github, [], 'G10 npm E404: nothing asked of GitHub');
  // an npm whose view answers nothing, exit 0 (a version an existing package doesn't list)
  const shim = path.join(b.base, 'shim');
  fs.mkdirSync(shim);
  fs.writeFileSync(path.join(shim, 'npm'), `#!${process.execPath}\nconst a = process.argv.slice(2);\nif (a[0] === '--version') console.log('10.9.0');\nprocess.exit(0);\n`, { mode: 0o755 });
  const env = b.reg.env(clean());
  env.PATH = `${shim}${path.delimiter}${env.PATH}`;
  const e = b.run(['--version', L1, '--into', b.into, '--source', 'npm'], env);
  assert.equal(e.status, 1, `G10 an empty npm view: exit 1 (${e.out})`);
  assert.match(e.out, /refused \(unpublished\).*answered nothing/, 'G10 an empty npm view: unpublished');
  assert.deepEqual(asked(b.reg).github, [], 'G10 an empty view: nothing asked of GitHub');
  await b.reg.githubFail('no-asset');
  const v0 = b.reg.calls().length;
  const gh = b.run(['--version', L1, '--into', b.into, '--source', 'github']);
  assert.equal(gh.status, 1, `G10 GitHub 404: exit 1 (${gh.out})`);
  assert.match(gh.out, /refused \(unpublished\)/, 'G10 GitHub 404: unpublished');
  assert.deepEqual(b.reg.calls().slice(v0).map((c) => c.argv[0]), ['--version'], 'G10 GitHub 404: no npm view');
  assert.equal(fs.existsSync(b.into), false, 'G10 nothing made');
});

test('G11 the fake npm\'s ci takes a file: tarball in its folder: the integrity\'s bytes install, offline too, other bytes are EINTEGRITY; offline, a registry tarball is ENOTCACHED', async () => {
  const reg = await registry();
  const env = reg.env(clean());
  const conf = scratch('g11-conf');
  for (const f of ['u', 'g']) fs.writeFileSync(path.join(conf, f), '');
  const run = (bytes, { offline = false, registry = false } = {}) => {
    const d = scratch('g11');
    if (bytes) fs.writeFileSync(path.join(d, 'p.tgz'), bytes);
    const dependencies = { [NAME]: registry ? L1 : 'file:p.tgz' };
    fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name: 'devteam-instance', private: true, dependencies }));
    fs.writeFileSync(path.join(d, 'package-lock.json'), JSON.stringify({ name: 'devteam-instance', lockfileVersion: 3, requires: true, packages: { '': { name: 'devteam-instance', dependencies }, [`node_modules/${NAME}`]: { version: L1, resolved: registry ? `https://registry.npmjs.org/${NAME}/-/devteam-${L1}.tgz` : 'file:p.tgz', integrity: integrityOf(L1) } } }));
    const r = spawnSync(path.join(reg.bin, 'npm'), ['ci', ...(offline ? ['--offline'] : []), `--registry=${reg.url}`, '--ignore-scripts', `--prefix=${d}`, '--workspaces=false'], { cwd: d, env: { ...Object.fromEntries(Object.entries(env).filter(([k]) => !/^npm_config_/i.test(k))), npm_config_userconfig: path.join(conf, 'u'), npm_config_globalconfig: path.join(conf, 'g') }, encoding: 'utf8' });
    return { ...r, d };
  };
  const n0 = reg.requests().length;
  const ok = run(cliRead(fs.readFileSync, fs, path.join(FIXTURES, 'registry', `devteam-${L1}.tgz`)));
  assert.equal(ok.status, 0, `G11 the integrity's bytes: exit 0 (${ok.stderr})`);
  assert.equal(JSON.parse(cliRead(fs.readFileSync, fs, path.join(ok.d, 'node_modules', ...NAME.split('/'), 'package.json'), 'utf8')).version, L1, 'G11 installed');
  assert.equal(reg.requests().length, n0, 'G11 nothing asked of the registry');
  const bad = run(cliRead(fs.readFileSync, fs, path.join(FIXTURES, 'registry', `devteam-${L2}.tgz`)));
  assert.equal(bad.status, 1, 'G11 other bytes: exit 1');
  assert.match(bad.stderr, /npm error code EINTEGRITY/, `G11 other bytes: EINTEGRITY (${bad.stderr})`);
  assert.equal(fs.existsSync(path.join(bad.d, 'node_modules')), false, 'G11 other bytes: nothing installed');
  const off = run(cliRead(fs.readFileSync, fs, path.join(FIXTURES, 'registry', `devteam-${L1}.tgz`)), { offline: true });
  assert.equal(off.status, 0, `G11 offline, the file installs (${off.stderr})`);
  const n1 = reg.requests().length;
  const cold = run(null, { offline: true, registry: true });
  assert.match(cold.stderr, /npm error code ENOTCACHED/, `G11 offline, a registry tarball is not fetched: ENOTCACHED (${cold.stderr})`);
  assert.equal(reg.requests().length, n1, 'G11 offline: nothing asked of the registry');
});
