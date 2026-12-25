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
// This part: the installed tree held to the pack, and real npm (G5, G12, G13).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { FIXTURES, NAME } from './lib/fake-registry.mjs';
import { setup } from './lib/kit-1204-package-install.mjs';

const { scratch, g, integrityOf, L1, L2, registry, clean, instance, listing, record, box, DEAD, realNpm, unpackedOtherwise } = await setup();

test('G5 what npm installed is held to the pack\'s files: any file added, missing or different, a changed package.json, a link or anything beside it removes the install and refuses it, naming the difference', async () => {
  const t = await instance('g5', { source: 'github' });
  const cases = [['add', /extra\.mjs.*which the pack does not hold/], ['drop', /devteam\.mjs.*in the pack, not installed/], ['change', /devteam\.mjs.*other bytes/], ['manifest', /package\.json differs/], ['link', /link.*neither a file nor a folder/], ['beside', /left-pad.*node_modules/], ['dir', /docs\/empty.*holds no file of the pack/], ['scope', /@sanctuarycomputer\/other.*node_modules/], ['lockdir', /\.package-lock\.json is not a file/], ['binfile', /\.bin is not a folder/], ['nmlink', /node_modules is not a folder/], ['name', /not UTF-8/], ['bin', /\.bin holds \["devteam"\], not the pack's bins \[\]/]];
  for (const [tamper, says] of cases) {
    const r = t.dt(['package', 'install'], { DT_TAMPER: tamper });
    assert.equal(r.status, 1, `G5 ${tamper}: exit 1 (${r.stdout}${r.stderr})`);
    assert.match(r.stderr, /refused \(installed\)/, `G5 ${tamper}: refused (installed) (${r.stderr})`);
    assert.match(r.stderr, says, `G5 ${tamper}: the difference named (${r.stderr})`);
    assert.deepEqual(listing(t.kitTree), [], `G5 ${tamper}: the install removed, no folder left`);
  }
  // npm ci failing once the scratch folder exists: both it and the staged folder are removed
  const nf = t.dt(['package', 'install'], { DT_TAMPER: 'nopack' });
  assert.match(nf.stderr, /refused \(npm-failed\)/, `G5 nopack: npm ci's failure named (${nf.stderr})`);
  assert.deepEqual(listing(t.kitTree), [], 'G5 nopack: neither the staged folder nor the scratch folder is left');
  assert.equal(t.dt(['package', 'install']).status, 0, 'G5 untampered, the same pin installs');
  // a pack with a bin: a .bin link to its own file is taken, one elsewhere is not
  const b = await instance('g5-bin', { source: 'github', pin: L2 });
  const wrong = b.dt(['package', 'install'], { DT_TAMPER: 'bin' });
  assert.match(wrong.stderr, /refused \(installed\).*\.bin\/devteam is not a link to the pack's docs\/devteam\/scripts\/cli\.mjs/, `G5 a bin linked elsewhere is refused (${wrong.stderr})`);
  const right = b.dt(['package', 'install'], { DT_TAMPER: 'bin-ok' });
  assert.equal(right.status, 0, `G5 a bin linked to the pack's own file is taken (${right.stderr})`);
});

test('G12 real npm: a GitHub-form install with no network (the registry a closed port), and EINTEGRITY for a file: tarball whose bytes aren\'t the lock\'s', { skip: realNpm.skip ?? false }, async () => {
  const b = await box('g12');
  // the fake's npm off PATH; DEVTEAM_NPM_REGISTRY a loopback port nothing listens on, so any npm request fails
  const env = b.reg.env(clean());
  env.PATH = env.PATH.split(path.delimiter).filter((p) => p !== b.reg.bin).join(path.delimiter);
  env.DEVTEAM_NPM_REGISTRY = 'http://127.0.0.1:9/';
  Object.assign(env, DEAD);
  const r = b.run(['--version', L2, '--into', b.into, '--source', 'github'], env);
  assert.equal(r.status, 0, `G12 real npm ${realNpm.version}: the GitHub-form install passes with no network (${r.out})`);
  const rec = record(b.into);
  assert.deepEqual([rec.version, rec.integrity, rec.integrity_ok, rec.provenance_ok], [L2, integrityOf(L2), true, true], 'G12 verified');
  assert.equal(b.reg.calls().length, 0, 'G12 the fake npm never ran');
  const made = r.fs.filter((o) => o.op === 'mkdirSync' && /\.npm$/.test(String(o.a[0])));
  assert.equal(made.length, 1, 'G12 one scratch folder');
  assert.equal(path.dirname(made[0].a[0]), b.base, 'G12 npm ran in a scratch folder beside the staged one');
  assert.match(path.basename(made[0].a[0]), /^\.new-alpha-[0-9]+-[0-9a-f]{8}\.npm$/, 'G12 named after the staged folder');
  // npm itself, on a cold cache of its own: a file: tarball of other bytes than the lock's integrity
  const d = scratch('g12-eintegrity');
  const home = scratch('g12-home');
  for (const f of ['u', 'g']) fs.writeFileSync(path.join(home, f), '');
  fs.copyFileSync(path.join(FIXTURES, 'registry', `devteam-${L1}.tgz`), path.join(d, 'p.tgz'));
  const dependencies = { [NAME]: 'file:p.tgz' };
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name: 'devteam-instance', private: true, dependencies }));
  fs.writeFileSync(path.join(d, 'package-lock.json'), JSON.stringify({ name: 'devteam-instance', lockfileVersion: 3, requires: true, packages: { '': { name: 'devteam-instance', dependencies }, [`node_modules/${NAME}`]: { version: L1, resolved: 'file:p.tgz', integrity: integrityOf(L2) } } }));
  const e = spawnSync('npm', ['ci', '--offline', '--registry=http://127.0.0.1:9/', '--ignore-scripts', `--prefix=${d}`, '--workspaces=false'], { cwd: d, env: { ...clean(), ...DEAD, HOME: home, npm_config_userconfig: path.join(home, 'u'), npm_config_globalconfig: path.join(home, 'g') }, encoding: 'utf8', timeout: 120000 });
  assert.equal(e.status, 1, `G12 other bytes: exit 1 (${e.stderr})`);
  assert.match(e.stderr, /npm (?:error|ERR!) code EINTEGRITY/, `G12 real npm refuses other bytes (${e.stderr.split('\n').slice(0, 3).join(' | ')})`);
});

test('G13 real npm: a pack npm itself unpacks other than packManifest read is refused (installed), naming the difference, and nothing is left', { skip: realNpm.skip ?? false }, async () => {
  const b = await box('g13');
  await b.reg.githubPack(L1, unpackedOtherwise());
  const env = b.reg.env(clean());
  env.PATH = env.PATH.split(path.delimiter).filter((p) => p !== b.reg.bin).join(path.delimiter);
  env.DEVTEAM_NPM_REGISTRY = 'http://127.0.0.1:9/';
  Object.assign(env, DEAD);
  const r = b.run(['--version', L1, '--into', b.into, '--source', 'github'], env);
  assert.equal(r.status, 1, `G13 exit 1 (${r.out})`);
  assert.match(r.out, /refused \(installed\): what npm installed is not the pack: .*(which the pack does not hold|in the pack, not installed)/, `G13 refused (installed), the difference named (${r.out})`);
  assert.equal(fs.existsSync(b.into), false, 'G13 no folder');
  assert.deepEqual(fs.readdirSync(b.base).filter((n) => n.startsWith('.new-')), [], 'G13 nothing left beside it');
});
