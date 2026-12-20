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
// This part: install, the current switch, a crash and the hub tree (I1 to I8).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { FIXTURES, NAME } from './lib/fake-registry.mjs';
import { setup } from './lib/kit-1204-package-install.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { kids, g, integrityOf, folderOf, L1, L2, F1, F2, REPO, UP, instance, current, listing, record, seed, seedCurrent, verifiedInstall } = await setup();

test('I1 package install installs main\'s pin through npmRun into .kit/<version>-<12 hex>/ under withLock, verified.json written last', async () => {
  const t = await instance('i1');
  const r = t.dt(['package', 'install']);
  assert.equal(r.status, 0, `I1 install: exit 0 (${r.stderr})`);
  const dir = path.join(t.kitTree, F1);
  assert.equal(current(t.kitTree), F1, 'I1 current names the new folder');
  const rec = record(dir);
  assert.deepEqual(Object.keys(rec), ['v', 'name', 'version', 'layout', 'integrity', 'integrity_ok', 'provenance_ok', 'provenance', 'at'], 'I1 verified.json holds its fields in order');
  assert.deepEqual({ ...rec, at: null }, { v: 1, name: NAME, version: L1, layout: 1, integrity: integrityOf(L1), integrity_ok: true, provenance_ok: true, provenance: { repo: REPO, workflow: '.github/workflows/release.yml', ref: `refs/tags/v${L1}`, commit: UP.commits[L1] }, at: null }, 'I1 verified.json says both checks passed, with the provenance');
  assert.equal(JSON.parse(cliRead(fs.readFileSync, fs, path.join(dir, 'node_modules', ...NAME.split('/'), 'package.json'), 'utf8')).version, L1, 'I1 the package is installed');
  // through npmRun: ci and audit, each in the step's own folder beside the destination, each kept the rules
  const calls = t.reg.calls().filter((c) => c.argv[0] === 'ci' || c.argv[0] === 'audit');
  assert.deepEqual(calls.map((c) => [c.argv[0], c.status]), [['ci', 0], ['audit', 0]], 'I1 npm ci then npm audit signatures, each once, each passing the fake npm\'s calling rules');
  for (const c of calls) assert.match(path.basename(c.cwd), new RegExp(`^\\.new-${F1.replace(/\./g, '\\.')}-`), 'I1 npm runs in the step\'s own folder');
  // under withLock(.kit/.lock); verified.json the last write before the folder goes into place
  const ops = r.fs.map((o) => [o.op, ...o.a.map((x) => (x ? path.relative(t.kitTree, x) : x))]);
  const lockAt = ops.findIndex(([op, a]) => op === 'mkdirSync' && a === '.lock');
  const unlockAt = ops.findIndex(([op, a]) => op === 'rmSync' && a === '.lock');
  const stageAt = ops.findIndex(([op, a]) => op === 'mkdirSync' && /^\.new-/.test(a));
  const placed = ops.findIndex(([op, a, b]) => op === 'renameSync' && /^\.new-/.test(a) && b === F1);
  const rec1 = ops.findIndex(([op, a, b]) => op === 'renameSync' && /verified\.json\..*\.tmp$/.test(a) && b?.endsWith('/verified.json'));
  assert.ok(lockAt >= 0 && lockAt < stageAt && placed < unlockAt, 'I1 the folder is made under .kit/.lock');
  assert.ok(rec1 > stageAt && rec1 === placed - 1, 'I1 verified.json is written last, by a rename, then the folder is put in place');
});

test('I2 integrity, npm audit signatures (failing, or verifying no attestation), npm older than 9.5 and a provenance refusal each leave no verified.json, current as it was, exit 1 naming it', async () => {
  const t = await instance('i2');
  assert.equal(t.dt(['package', 'install']).status, 0, 'I2 the first install');
  t.pinTo(L2);
  for (const [fail, cause] of [['integrity', 'integrity'], ['attestation-gone', 'audit'], ['no-attestation', 'audit'], ['old-npm', 'old-npm'], ['repo', 'provenance:repo']]) {
    await t.reg.fail(fail);
    const r = t.dt(['package', 'install']);
    assert.equal(r.status, 1, `I2 ${fail}: exit 1 (${r.stdout}${r.stderr})`);
    assert.match(r.stderr, new RegExp(`refused \\(${cause.replace(/[.:]/g, '\\$&')}\\)`), `I2 ${fail}: the failure is named ${cause} (${r.stderr})`);
    assert.equal(current(t.kitTree), F1, `I2 ${fail}: current as it was`);
    assert.deepEqual(listing(t.kitTree), [F1, 'current'].sort(), `I2 ${fail}: no new folder, nothing left of the step`);
    assert.equal(fs.existsSync(t.hubTree), false, `I2 ${fail}: the hub untouched`);
  }
});

test('I3 current switches by an atomic rename: a new link renamed over it, never written in place', async () => {
  const t = await instance('i3');
  for (const v of [L1, L2]) {
    if (v === L2) t.pinTo(L2);
    const r = t.dt(['package', 'install']);
    assert.equal(r.status, 0, `I3 install ${v}: ${r.stderr}`);
    const cur = path.join(t.kitTree, 'current');
    const touching = r.fs.filter((o) => o.a.includes(cur));
    assert.equal(touching.length, 1, `I3 ${v}: one operation names .kit/current (${JSON.stringify(touching)})`);
    assert.equal(touching[0].op, 'renameSync', `I3 ${v}: it is a rename`);
    assert.equal(touching[0].a[1], cur, `I3 ${v}: onto current`);
    const made = r.fs.find((o) => o.op === 'symlinkSync' && o.a[1] === touching[0].a[0]);
    assert.ok(made, `I3 ${v}: what is renamed is a new symlink`);
    assert.equal(current(t.kitTree), folderOf(v), `I3 ${v}: current names it`);
  }
});

test('I4 two installs started at once leave one consistent current', async () => {
  const t = await instance('i4');
  const run = () => new Promise((resolve) => {
    const c = spawn(process.execPath, [t.f, 'package', 'install'], { cwd: t.root, env: t.env, stdio: ['ignore', 'pipe', 'pipe'] });
    kids.push(c);
    let said = '';
    c.stdout.on('data', (b) => { said += b; });
    c.stderr.on('data', (b) => { said += b; });
    c.on('exit', (code) => resolve({ code, said }));
  });
  const [a, b] = await Promise.all([run(), run()]);
  assert.deepEqual([a.code, b.code], [0, 0], `I4 both exit 0 (${a.said} | ${b.said})`);
  assert.equal(current(t.kitTree), F1, 'I4 current names the pin\'s folder');
  assert.deepEqual(listing(t.kitTree), [F1, 'current'].sort(), 'I4 one folder, no second copy, nothing left of either step');
  assert.equal(record(path.join(t.kitTree, F1)).provenance_ok, true, 'I4 that folder is verified');
});

test('I5 a crash between the extract and the rename leaves current as it was; the next run finishes', async () => {
  const t = await instance('i5');
  assert.equal(t.dt(['package', 'install']).status, 0, 'I5 the first install');
  t.pinTo(L2);
  const r = t.dt(['package', 'install'], { DT_CRASH_AFTER_PLACE: '1' });
  assert.equal(r.signal, 'SIGKILL', `I5 the install was killed after the extract (${r.status} ${r.stderr})`);
  assert.equal(current(t.kitTree), F1, 'I5 current as it was');
  assert.ok(r.fs.some((o) => o.op === 'renameSync' && o.a[1] === path.join(t.kitTree, F2)), 'I5 the crash came after the new folder was extracted and put in place');
  // the crashed holder's lock, once stale (30 minutes), is taken by the next run
  const old = new Date(Date.now() - 40 * 60000);
  fs.utimesSync(path.join(t.kitTree, '.lock'), old, old);
  const again = t.dt(['package', 'install']);
  assert.equal(again.status, 0, `I5 the next install: ${again.stderr}`);
  assert.equal(current(t.kitTree), F2, 'I5 the next run switches current');
  assert.equal(t.reg.calls().filter((c) => c.argv[0] === 'ci' && fs.realpathSync(path.dirname(c.cwd)) === fs.realpathSync(t.kitTree)).length, 2, 'I5 to the verified folder the crash left, without installing it again in .kit');
});

test('I6 a verified layout-2 install newer than the hub\'s current also installs into ~/.devteam/hub/ under its lock, with its own verified.json', async () => {
  const t = await instance('i6', { pin: L2 });
  const r = t.dt(['package', 'install']);
  assert.equal(r.status, 0, `I6 install: ${r.stderr}`);
  assert.equal(current(t.kitTree), F2, 'I6 .kit current');
  assert.equal(current(t.hubTree), F2, 'I6 the hub\'s current switched');
  const rec = record(path.join(t.hubTree, F2));
  assert.equal(rec.integrity_ok && rec.provenance_ok && rec.version === L2 && rec.layout === 2, true, 'I6 the hub folder has its own verified.json');
  assert.notEqual(fs.statSync(path.join(t.hubTree, F2, 'verified.json')).ino, fs.statSync(path.join(t.kitTree, F2, 'verified.json')).ino, 'I6 its own file, not .kit\'s');
  const cis = t.reg.calls().filter((c) => c.argv[0] === 'ci');
  assert.equal(cis.length, 2, 'I6 the same step ran twice: .kit, then the hub');
  assert.ok(fs.realpathSync(path.dirname(cis[1].cwd)) === fs.realpathSync(t.hubTree), `I6 the second in the hub tree (${cis[1].cwd})`);
  assert.ok(r.fs.some((o) => o.op === 'mkdirSync' && o.a[0] === path.join(t.hubTree, '.lock')), 'I6 under ~/.devteam/hub/.lock');
});

test('I7 a layout-1 install never touches the hub tree', async () => {
  const t = await instance('i7');
  const r = t.dt(['package', 'install']);
  assert.equal(r.status, 0, `I7 install: ${r.stderr}`);
  assert.equal(fs.existsSync(path.join(t.reg.home, '.devteam')), false, 'I7 no ~/.devteam made');
  assert.equal(r.fs.some((o) => o.a.some((x) => x?.startsWith(t.reg.home))), false, 'I7 nothing written under HOME');
});

test('I8 an older layout-2 install never moves the hub back; another package\'s current holds it, an unverified one does not', async () => {
  const t = await instance('i8', { pin: L2 });
  const newer = verifiedInstall(t.hubTree, '2.0.0');
  seedCurrent(t.hubTree, newer);
  const r = t.dt(['package', 'install']);
  assert.equal(r.status, 0, `I8 install: ${r.stderr}`);
  assert.equal(current(t.kitTree), F2, 'I8 .kit switched');
  assert.equal(current(t.hubTree), newer, 'I8 the hub\'s current as it was');
  assert.deepEqual(listing(t.hubTree), [newer, 'current'].sort(), 'I8 nothing installed in the hub');
  // a verified current of another package, older: left as it is
  fs.rmSync(t.hubTree, { recursive: true, force: true });
  const other = verifiedInstall(t.hubTree, '0.1.0', { name: '@someone/devteam' });
  seedCurrent(t.hubTree, other);
  fs.rmSync(path.join(t.kitTree, 'current'));
  const o = t.dt(['package', 'install']);
  assert.equal(o.status, 0, `I8 install over another package: ${o.stderr}`);
  assert.equal(current(t.hubTree), other, 'I8 another package\'s current holds the hub');
  // an unverified current that names a newer version holds nothing
  fs.rmSync(t.hubTree, { recursive: true, force: true });
  seed(t.hubTree, path.join(FIXTURES, 'hub', F2), '2.0.0-aaaaaaaaaaaa');
  seedCurrent(t.hubTree, '2.0.0-aaaaaaaaaaaa');
  fs.rmSync(path.join(t.kitTree, 'current'));
  const u = t.dt(['package', 'install']);
  assert.equal(u.status, 0, `I8 install over an unverified current: ${u.stderr}`);
  assert.equal(current(t.hubTree), F2, 'I8 an unverified current holds nothing: the hub switched');
});
