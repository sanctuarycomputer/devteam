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
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { kit, bareProject } from './lib/kit.mjs';
import { startFakeRegistry, FIXTURES, NAME, GITHUB_REPO, packName, releaseUrl } from './lib/fake-registry.mjs';
import { cliRead } from './lib/cli-source.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-package-install-'));
const regs = [];
const kids = [];
after(async () => {
  for (const k of kids) { try { k.kill('SIGKILL'); } catch {} }
  for (const r of regs) await r.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});
let n = 0;
const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
const g = (args, cwd) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const integrityOf = (version) => `sha512-${crypto.createHash('sha512').update(cliRead(fs.readFileSync, fs, path.join(FIXTURES, 'registry', `devteam-${version}.tgz`))).digest('base64')}`;
const folderOf = (version) => `${version}-${Buffer.from(integrityOf(version).slice(7), 'base64').toString('hex').slice(0, 12)}`;
const L1 = '0.101.0', L2 = '1.0.0';
const F1 = folderOf(L1), F2 = folderOf(L2);
const REPO = 'sanctuarycomputer/devteam';
const PROBE = `  if (process.env.DT_FS_LOG) {
    const log = fs.openSync(process.env.DT_FS_LOG, 'a');
    for (const op of ['mkdirSync', 'writeFileSync', 'renameSync', 'symlinkSync', 'unlinkSync', 'rmSync', 'rmdirSync']) {
      const was = fs[op];
      fs[op] = (...a) => {
        const r = was.apply(fs, a);
        fs.writeSync(log, JSON.stringify({ op, a: a.slice(0, op === 'renameSync' || op === 'symlinkSync' ? 2 : 1).map((x) => (typeof x === 'string' ? x : null)), ...(op === 'writeFileSync' && String(a[0]).endsWith('package-lock.json') ? { text: String(a[1]) } : {}) }) + '\\n');
        if (op === 'renameSync' && process.env.DT_CRASH_AFTER_PLACE && path.basename(String(a[0])).startsWith('.new-')) process.kill(process.pid, 'SIGKILL');
        if (op === 'writeFileSync' && process.env.DT_TAMPER === 'nopack' && String(a[0]).endsWith('.npm/package-lock.json')) for (const n of fs.readdirSync(path.dirname(String(a[0])))) if (n.endsWith('.tgz')) fs.unlinkSync(path.join(path.dirname(String(a[0])), n));
        // DT_TAMPER: what npm installed is changed as it moves out of the GitHub form's scratch folder
        if (op === 'renameSync' && process.env.DT_TAMPER && path.basename(String(a[0])) === 'node_modules' && String(a[0]).endsWith('.npm/node_modules')) {
          const pkg = path.join(String(a[1]), '@sanctuarycomputer', 'devteam');
          const t = process.env.DT_TAMPER;
          if (t === 'add') fs.writeFileSync(path.join(pkg, 'extra.mjs'), 'x\\n');
          else if (t === 'drop') fs.unlinkSync(path.join(pkg, 'docs', 'devteam', 'scripts', 'devteam.mjs'));
          else if (t === 'change') fs.appendFileSync(path.join(pkg, 'docs', 'devteam', 'scripts', 'devteam.mjs'), '// x\\n');
          else if (t === 'manifest') fs.appendFileSync(path.join(pkg, 'package.json'), ' ');
          else if (t === 'link') fs.symlinkSync('/etc/passwd', path.join(pkg, 'docs', 'link'));
          else if (t === 'beside') fs.mkdirSync(path.join(String(a[1]), 'left-pad'));
          else if (t === 'dir') fs.mkdirSync(path.join(pkg, 'docs', 'empty'));
          else if (t === 'bin') { fs.mkdirSync(path.join(String(a[1]), '.bin')); fs.symlinkSync('../left-pad/x.js', path.join(String(a[1]), '.bin', 'devteam')); }
          else if (t === 'scope') fs.mkdirSync(path.join(String(a[1]), '@sanctuarycomputer', 'other'));
          else if (t === 'lockdir') { fs.rmSync(path.join(String(a[1]), '.package-lock.json'), { force: true }); fs.mkdirSync(path.join(String(a[1]), '.package-lock.json')); }
          else if (t === 'binfile') fs.writeFileSync(path.join(String(a[1]), '.bin'), 'x\\n');
          else if (t === 'nmlink') { fs.renameSync(String(a[1]), String(a[1]) + '.real'); fs.symlinkSync(String(a[1]) + '.real', String(a[1])); }
          else if (t === 'name') fs.writeFileSync(Buffer.concat([Buffer.from(pkg + '/'), Buffer.from([0x78, 0xff])]), 'x\\n');
          else if (t === 'bin-ok') { fs.mkdirSync(path.join(String(a[1]), '.bin')); fs.symlinkSync('../@sanctuarycomputer/devteam/docs/devteam/scripts/cli.mjs', path.join(String(a[1]), '.bin', 'devteam')); }
        }
        return r;
      };
    }
  }
`;

// upstream: v0.101.0 and v1.0.0 tagged on its main; the registry's statements name their commits
function upstream() {
  const u = path.join(scratch('upstream'), 'devteam');
  fs.mkdirSync(u);
  g(['init', '-q', '-b', 'main'], u);
  g(['commit', '-q', '--allow-empty', '-m', 'one'], u);
  g(['tag', '-a', `v${L1}`, '-m', L1], u);
  g(['commit', '-q', '--allow-empty', '-m', 'two'], u);
  g(['tag', '-a', `v${L2}`, '-m', L2], u);
  g(['commit', '-q', '--allow-empty', '-m', 'three'], u);
  const sha = (r) => g(['rev-parse', `${r}^{commit}`], u);
  return { dir: u, commits: { [L1]: sha(`v${L1}`), [L2]: sha(`v${L2}`) } };
}
const UP = upstream();
// a registry of its own per instance, whose HOME's git reaches upstream
async function registry() {
  const reg = await startFakeRegistry({ commits: UP.commits });
  regs.push(reg);
  fs.writeFileSync(path.join(reg.home, '.gitconfig'), `[url "${UP.dir}"]\n\tinsteadOf = https://github.com/${REPO}.git\n`);
  return reg;
}
const clean = () => {
  const e = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && !/^GIT_/.test(k) && !/^npm_config_/i.test(k)));
  e.DEVTEAM_HUB_PORT = '4999';
  return e;
};
// A fixture instance: the kit copied in with the probe, init run, main pushed to a bare origin, and
// main pinned to { pin } (package pin, committed and pushed).
async function instance(name, { pin = L1, source = null, settings = null } = {}) {
  const base = scratch(name);
  const origin = path.join(base, 'origin.git');
  const root = bareProject(base, 'pkg');
  const f = path.join(root, 'docs', 'devteam', 'scripts', 'devteam.mjs');
  const src = cliRead(fs.readFileSync, fs, f, 'utf8');
  const at = 'function cmdPackage() {\n';
  assert.equal(src.split(at).length, 2, 'the kit declares cmdPackage once');
  fs.writeFileSync(f, src.replace(at, () => `${at}${PROBE}`));
  if (source || settings) {
    const sf = path.join(root, 'docs', 'devteam', 'project', 'settings.md');
    const txt = cliRead(fs.readFileSync, fs, sf, 'utf8');
    const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
    const j = JSON.parse(m[1]);
    if (source) j.package_source = source;
    Object.assign(j, settings ?? {});
    fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
  }
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  g(['remote', 'add', 'origin', origin], root);
  g(['add', '-A'], root);
  g(['commit', '-qm', 'init'], root);
  g(['push', '-q', 'origin', 'main'], root);
  const reg = await registry();
  const env = reg.env(clean());
  const fsLog = path.join(base, 'fs.jsonl');
  const dt = (args, extra = {}) => {
    fs.writeFileSync(fsLog, '');
    const r = spawnSync(process.execPath, [f, ...args], { cwd: root, env: { ...env, DT_FS_LOG: fsLog, ...extra }, encoding: 'utf8', timeout: 300000 });
    return { status: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '', fs: cliRead(fs.readFileSync, fs, fsLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
  };
  const pinTo = (version) => {
    const r = dt(['package', 'pin', `v${version}`]);
    assert.equal(r.status, 0, `package pin v${version}: ${r.stderr}`);
    g(['add', 'docs/devteam/package.json', 'docs/devteam/package-lock.json'], root);
    g(['commit', '-qm', `pin ${version}`], root);
    g(['push', '-q', 'origin', 'HEAD:main'], root);
  };
  if (pin) pinTo(pin);
  const kitTree = path.join(root, 'docs', 'devteam', '.kit');
  const hubTree = path.join(reg.home, '.devteam', 'hub');
  return { root, f, reg, env, dt, pinTo, kitTree, hubTree };
}
const current = (tree) => { try { return fs.readlinkSync(path.join(tree, 'current')); } catch { return null; } };
const listing = (tree) => (fs.existsSync(tree) ? fs.readdirSync(tree).sort() : []);
const record = (dir) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(dir, 'verified.json'), 'utf8'));
// a fixture folder copied into a tree under a name of the test's
const seed = (tree, from, as = path.basename(from)) => { fs.mkdirSync(tree, { recursive: true }); fs.cpSync(from, path.join(tree, as), { recursive: true }); };
const seedCurrent = (tree, name) => fs.symlinkSync(name, path.join(tree, 'current'));
// packagePinPair, loaded alone (as test/package-pin.test.mjs loads it)
const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
const packagePinPair = (() => {
  const a = SRC.indexOf('\nfunction packagePinPair(');
  return vm.runInContext(`${SRC.slice(a, SRC.indexOf('\n}\n', a) + 2)}\npackagePinPair`, vm.createContext({}));
})();
// a verified install made by the test: version (and name) with an integrity of its own, or { integrity }
// given; its folder is <version>-<that integrity's 12 hex>, its pair packagePinPair's, its record whole
function verifiedInstall(tree, version, { name = NAME, integrity = `sha512-${crypto.randomBytes(64).toString('base64')}`, layout = 2 } = {}) {
  const folder = `${version}-${Buffer.from(integrity.slice(7), 'base64').toString('hex').slice(0, 12)}`;
  const dir = path.join(tree, folder);
  fs.mkdirSync(dir, { recursive: true });
  const pair = packagePinPair({ name, version, integrity, resolved: `https://registry.npmjs.org/${name}/-/${name.slice(name.indexOf('/') + 1)}-${version}.tgz`, layout });
  for (const f of Object.keys(pair)) fs.writeFileSync(path.join(dir, f), pair[f]);
  fs.writeFileSync(path.join(dir, 'verified.json'), `${JSON.stringify({ v: 1, name, version, layout, integrity, integrity_ok: true, provenance_ok: true, provenance: { repo: REPO, workflow: '.github/workflows/release.yml', ref: `refs/tags/v${version}`, commit: '0'.repeat(40) }, at: '2026-11-27T00:00:00.000Z' }, null, 2)}\n`);
  return folder;
}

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

// ---- kit-1054: the GitHub form (kit-install@2) ----------------------------------------------------
// A GitHub-form pin (main's package_source github, pinned by package pin from the fake GitHub): the step
// fetches the pack itself through githubAsset, holds it to the pin's integrity and packageProvenance's
// GitHub form, and has npm ci install that file through a scratch file: pair beside the staged folder;
// then the installed tree is held to packManifest's files. Checks are numbered as in the ticket's spec
// (G1 to G14).
// the fake's requests: each pack download (at the stand-in, after the redirect), each bundle, and any
// tarball asked of the registry
const asked = (reg) => {
  const q = reg.requests().map((x) => x.url.replace(/[?#].*$/, ''));
  return { packs: q.filter((u) => u.startsWith('/-/githubusercontent/') && u.endsWith('.tgz')), bundles: q.filter((u) => u.endsWith('.sigstore.json') && u.startsWith('/-/githubusercontent/')), github: q.filter((u) => u.includes('/releases/download/') || u.startsWith('/-/githubusercontent/')), tarballs: q.filter((u) => /\/-\/devteam-[^/]*\.tgz$/.test(u)) };
};
const ghPair = (version, layout, repo = GITHUB_REPO) => ({ ...packagePinPair({ name: NAME, version, integrity: integrityOf(version), resolved: releaseUrl(repo, version, packName(NAME, version)), layout }) });
// main's pair replaced by these bytes, committed and pushed
const pinPair = (t, pair) => {
  for (const [f, b] of Object.entries(pair)) fs.writeFileSync(path.join(t.root, 'docs', 'devteam', f), b);
  g(['add', 'docs/devteam/package.json', 'docs/devteam/package-lock.json'], t.root);
  g(['commit', '-qm', 'hand pin'], t.root);
  g(['push', '-q', 'origin', 'HEAD:main'], t.root);
};
const ciCalls = (t) => t.reg.calls().filter((c) => c.argv[0] === 'ci');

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

// --into's --source (the box's case): a copy of the kit outside any repo, as the box has it
async function box(name, { githubFail = null, fail = null } = {}) {
  const base = scratch(name);
  const opt = path.join(base, 'opt', 'kit');
  fs.cpSync(kit, opt, { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
  const kf = path.join(opt, 'scripts', 'devteam.mjs');
  fs.writeFileSync(kf, cliRead(fs.readFileSync, fs, kf, 'utf8').replace('function cmdPackage() {\n', () => `function cmdPackage() {\n${PROBE}`));
  const cwd = path.join(base, 'cwd');
  fs.mkdirSync(cwd);
  const reg = await registry();
  if (githubFail) await reg.githubFail(githubFail);
  if (fail) await reg.fail(fail);
  const fsLog = path.join(base, 'fs.jsonl');
  const run = (args, env = reg.env(clean())) => {
    fs.writeFileSync(fsLog, '');
    const r = spawnSync(process.execPath, [kf, 'package', 'install', ...args], { cwd, env: { ...env, DT_FS_LOG: fsLog }, encoding: 'utf8', timeout: 300000 });
    return { status: r.status, out: `${r.stdout}${r.stderr}`, fs: cliRead(fs.readFileSync, fs, fsLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
  };
  return { base, reg, run, into: path.join(base, 'alpha') };
}

test('G9 package install --into takes --source github|npm (default npm, any other value refused); github installs the release asset with no npm view and no registry tarball', async () => {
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
  assert.ok(b.reg.calls().some((c) => c.argv[0] === 'view'), 'G9 the default is npm (npm view ran)');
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
  const e = b.run(['--version', L1, '--into', b.into], env);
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

// real npm, when PATH has one of 9.5 or newer (the fake's bin left off PATH). It never reaches the network:
// its registry is a closed loopback port and every proxy a dead one
const DEAD = { HTTP_PROXY: 'http://127.0.0.1:9/', HTTPS_PROXY: 'http://127.0.0.1:9/', http_proxy: 'http://127.0.0.1:9/', https_proxy: 'http://127.0.0.1:9/', NO_PROXY: '', no_proxy: '' };
const realNpm = (() => {
  const r = spawnSync('npm', ['--version'], { encoding: 'utf8', env: { ...clean(), npm_config_update_notifier: 'false' } });
  const m = /^(\d+)\.(\d+)\./.exec(r.stdout?.trim() ?? '');
  if (r.error || !m) return { skip: 'no npm on PATH' };
  if (Number(m[1]) < 9 || (Number(m[1]) === 9 && Number(m[2]) < 5)) return { skip: `npm ${r.stdout.trim()} is older than 9.5` };
  return { version: r.stdout.trim() };
})();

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

// A pack packManifest reads one way and npm's own reader unpacks another, built as npm pack writes its
// headers: only real npm shows it, so this runs real npm as G12 does, against the fake alone
const tarHeader = (name, size, type = '0') => {
  const h = Buffer.alloc(512);
  h.write(name, 0, 100, 'utf8');
  h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
  h.write(`${size.toString(8).padStart(11, '0')}\0`, 124);
  h.write('00000000000\0', 136);
  h.write(type, 156, 1, 'latin1');
  h.write('ustar\u000000', 257, 8, 'latin1');
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
  h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'latin1');
  return h;
};
const tarEntry = (name, body, type = '0') => Buffer.concat([tarHeader(name, body.length, type), body, Buffer.alloc((512 - (body.length % 512)) % 512)]);
const paxRecord = (k, v) => { const r = ` ${k}=${v}\n`; let n = Buffer.byteLength(r); n += String(n + String(n).length).length; return `${n}${r}`; };
function unpackedOtherwise() {
  const pj = Buffer.from(JSON.stringify({ name: NAME, version: L1, devteam: { layout: 1 } }));
  const named = `package/d/${'a'.repeat(240)}/${'b'.repeat(240)}/${'é'.repeat(100)}`;
  return zlib.gzipSync(Buffer.concat([
    tarEntry('package/package.json', pj),
    tarEntry('package/x.js', Buffer.alloc(15360 - 1024 - 512, 120)),
    tarEntry('PaxHeader/x', Buffer.from(paxRecord('path', named)), 'x'),
    tarEntry('package/other.txt', Buffer.from('other\n')),
    Buffer.alloc(1024),
  ]));
}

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
    const b = await instance(`g14-${up.replace(/\W/g, '')}`, { settings: { upstream_repo: up } });
    const n = asked(b.reg).packs.length;
    const dir = path.join(b.root, '..', 'alpha');
    const x = b.dt(['package', 'install', '--version', L1, '--into', dir, '--source', 'github']);
    assert.equal(x.status, 1, `G14 upstream_repo ${up}: exit 1 (${x.stdout}${x.stderr})`);
    assert.match(x.stderr, /refused \(upstream\)/, `G14 upstream_repo ${up}: refused (upstream) (${x.stderr})`);
    assert.equal(asked(b.reg).packs.length, n, `G14 upstream_repo ${up}: nothing fetched`);
    assert.equal(fs.existsSync(dir), false, `G14 upstream_repo ${up}: nothing made`);
  }
});
