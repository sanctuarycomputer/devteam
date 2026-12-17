// The launcher in the tree (kit-966; kit-package@1's shim, kit-install@1's tree and marker). The kit's tree is
// generated once at this checkout's HEAD with the real overlay (L1), then copied into fixture repos:
//   PROJ  a project (the tree's init, committed); main's help says devteam-MAIN. WT is its worktree (devteam-WT).
//   KITF  no project/: the kit's own checkout, or a fixture (devteam-KITF); WTK its worktree (devteam-WTK).
//   LOOSE the tree in no repo (a box image's kit), devteam-LOOSE.
// An install is PROJ's docs/devteam/.kit/<version>-<12 hex>/ with its pair, verified.json and node_modules/<name>/
// holding the tree's docs/devteam (help says devteam-INSTALL-<version>). For the install cases, main's cli.mjs is
// a stub that records its arguments and, for `package install`, switches .kit/current as told (L_STUB).
// Every node process a command starts loads depth.cjs first (NODE_OPTIONS, passed on by the launcher and the
// guard; test/lib/entry-trace.mjs): it notes each kit entry that loads, "<script> <DEVTEAM_LAUNCHED>", and its pid in
// the command's trace, and stops (exit 97) past 8 deep, so no launcher/guard bug can bounce without bound (kit-966's
// bounds). The launcher runs the kit in its own process (kit-1748), so the two are two lines of one pid. Every command runs with a scratch HOME, its own
// hub port and every other DEVTEAM_* unset. CI runs it.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { entryTrace, readTrace, runningEntry } from './lib/entry-trace.mjs';
import { findDecl } from './split/lib/overlay.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tool = path.join(root, 'test', 'split', 'split.mjs');
const SCRIPTS = 'docs/devteam/scripts';
const AREA = path.join(root, 'test', 'split', 'overlay', 'package-launcher');
const LAUNCHER = (() => { try { return fs.readFileSync(path.join(AREA, 'files', SCRIPTS, 'devteam.mjs'), 'utf8'); } catch { return null; } })();
const MARK = '// devteam-launcher: kit-package@1';
const NAME = '@sanctuarycomputer/devteam';
const env0 = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|TMUX|NODE_OPTIONS)/.test(k)));
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', env: env0, maxBuffer: 1 << 28, timeout: 300000, ...o });
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'split-launcher-')));
process.on('exit', () => { fs.rmSync(tmp, { recursive: true, force: true }); });
const sha = run('git', ['-C', root, 'rev-parse', 'HEAD']).stdout.trim();
const HOME = path.join(tmp, 'home');
fs.mkdirSync(HOME);
const gitq = (cwd, ...a) => run('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { env: { ...env0, HOME } });
const git = (cwd, ...a) => { const r = run('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { env: { ...env0, HOME } }); assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`); return r.stdout; };
const DEPTH = path.join(tmp, 'depth.cjs');
fs.writeFileSync(DEPTH, entryTrace({ file: 'L_TRACE', depth: 'K966_DEPTH' }));

// ---- the tree, and the fixtures ----
const TREE = path.join(tmp, 'tree');
const made = run(process.execPath, [tool, '--at', sha, '--out', TREE, '--json'], { cwd: tmp });
let J = {};
try { J = JSON.parse(made.stdout); } catch { /* L1 names it */ }
const PROJ = path.join(tmp, 'proj'), WT = path.join(tmp, 'wt'), KITF = path.join(tmp, 'kitf'), WTK = path.join(tmp, 'wtk'), LOOSE = path.join(tmp, 'loose');
const PKG = path.join(tmp, 'pkg'); // the package's docs/devteam, as an install holds it
const mark = (dir, word) => { const f = path.join(dir, SCRIPTS, 'lib', 'state.mjs'); const t = fs.readFileSync(f, 'utf8'); assert.ok(t.includes('devteam <command>'), 'state.mjs holds "devteam <command>"'); fs.writeFileSync(f, t.replace('devteam <command>', `devteam-${word} <command>`)); };
let hubPort = 0;
const freePort = () => new Promise((resolve, reject) => { const v = net.createServer(); v.on('error', reject); v.listen(0, '127.0.0.1', () => { const { port } = v.address(); v.close(() => resolve(port)); }); });
let ready = false, setupError = null;
if (made.status === 0) try {
  hubPort = await freePort();
  for (const d of [PROJ, KITF, LOOSE]) fs.cpSync(TREE, d, { recursive: true });
  const src = path.join(TREE, 'docs/devteam');
  fs.cpSync(src, path.join(PKG, 'docs/devteam'), { recursive: true, filter: (f) => !['project', '.kit', 'run'].includes(path.relative(src, f).split(path.sep)[0]) });
  for (const d of [PROJ, KITF]) git(d, 'init', '-q', '-b', 'main');
  const i = run(process.execPath, [path.join(PROJ, SCRIPTS, 'cli.mjs'), 'init', '--name', 'launchp'], { cwd: PROJ, env: { PATH: process.env.PATH, HOME, DEVTEAM_HUB_PORT: String(hubPort) } });
  assert.equal(i.status, 0, `the tree's init makes a project: ${i.stderr}`);
  for (const d of [PROJ, KITF]) { git(d, 'add', '-A'); git(d, 'commit', '-qm', 'C0'); }
  git(PROJ, 'worktree', 'add', '-q', WT, '-b', 'wt');
  mark(PROJ, 'MAIN');
  git(PROJ, 'commit', '-qam', 'C1');
  mark(WT, 'WT');
  git(KITF, 'worktree', 'add', '-q', WTK, '-b', 'k');
  mark(KITF, 'KITF');
  git(KITF, 'commit', '-qam', 'C1');
  mark(WTK, 'WTK');
  mark(LOOSE, 'LOOSE');
  ready = true;
} catch (e) { setupError = e; }
const skip = ready ? false : setupError ? `the fixtures were not made: ${setupError.message.slice(0, 300)}` : `the tree was not made: ${made.stderr.slice(0, 300)}`;
test('L0: the tree and the fixtures are made', () => { assert.equal(made.status, 0, made.stderr.slice(0, 2000)); assert.equal(setupError, null, setupError?.stack); });

// a command: node <script> args, in the checkout that holds it; trace: "<script> <marker>", tmp-relative
// an npm first on PATH that only fails, so a real `package install` a broken launcher might reach never touches
// a registry
let n = 0;
const NOBIN = path.join(tmp, 'nobin');
fs.mkdirSync(NOBIN);
fs.writeFileSync(path.join(NOBIN, 'npm'), '#!/bin/sh\necho "npm: not in this test" >&2\nexit 1\n', { mode: 0o755 });
const rel = (p) => (p === '-' ? '-' : path.relative(tmp, p));
function cli(script, args, extra = {}, input = undefined, cwd = path.resolve(path.dirname(script), '../../..')) {
  const trace = path.join(tmp, `trace-${++n}`);
  const r = spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8', timeout: 60000, input, env: { PATH: `${NOBIN}${path.delimiter}${process.env.PATH}`, HOME, NODE_OPTIONS: `--require ${DEPTH}`, L_TRACE: trace, DEVTEAM_HUB_PORT: String(hubPort), ...extra } });
  const ran = readTrace(trace).filter((l) => /(devteam|cli)\.mjs$/.test(l.script));
  return { out: r.stdout ?? '', err: r.stderr ?? '', status: r.status, pid: r.pid, pids: ran.map((l) => l.pid), trace: ran.map((l) => `${rel(l.script)} ${rel(l.launched)}`) };
}
const launcher = (checkout) => path.join(checkout, SCRIPTS, 'devteam.mjs');
const help = (checkout, extra) => cli(launcher(checkout), ['help'], extra);
const S = (checkout, file = 'cli.mjs') => `${path.relative(tmp, checkout)}/${SCRIPTS}/${file}`;

// ---- main's pin, its installs and its stub ----
const DT = (checkout) => path.join(checkout, 'docs/devteam');
const kitOf = (checkout) => path.join(DT(checkout), '.kit');
const integrityOf = (v) => `sha512-${crypto.createHash('sha512').update(`kit-966 ${v}`).digest('base64')}`;
const folderOf = (v) => `${v}-${Buffer.from(integrityOf(v).slice(7), 'base64').toString('hex').slice(0, 12)}`;
// main's pair for version v (layout 1 or 2), as packagePinPair writes it, committed on the checkout's branch: the
// launcher reads main's committed pin, as the install step does (d-20261201-132658439)
const PAIR = ['docs/devteam/package.json', 'docs/devteam/package-lock.json'];
function pin(checkout, v, layout = 2) {
  pinFiles(checkout, v, layout);
  git(checkout, 'add', '--', ...PAIR);
  git(checkout, 'commit', '-qm', `pin ${v}`);
}
function pinFiles(checkout, v, layout = 2) {
  const dependencies = { [NAME]: v };
  fs.writeFileSync(path.join(DT(checkout), 'package.json'), `${JSON.stringify({ name: 'devteam-instance', private: true, dependencies, devteam: { layout } }, null, 2)}\n`);
  fs.writeFileSync(path.join(DT(checkout), 'package-lock.json'), `${JSON.stringify({ name: 'devteam-instance', lockfileVersion: 3, requires: true, packages: { '': { name: 'devteam-instance', dependencies }, [`node_modules/${NAME}`]: { version: v, resolved: `https://registry.npmjs.org/${NAME}/-/devteam-${v}.tgz`, integrity: integrityOf(v) } } }, null, 2)}\n`);
}
// an install of v in checkout's .kit/ (verified unless told), its package's help saying devteam-INSTALL-<v>
function install(checkout, v, { verified = true } = {}) {
  const dir = path.join(kitOf(checkout), folderOf(v));
  const pkg = path.join(dir, 'node_modules', ...NAME.split('/'));
  fs.cpSync(PKG, pkg, { recursive: true });
  mark(pkg, `INSTALL-${v}`);
  fs.writeFileSync(path.join(pkg, 'package.json'), `${JSON.stringify({ name: NAME, version: v, devteam: { layout: 2 } })}\n`);
  fs.writeFileSync(path.join(dir, 'verified.json'), `${JSON.stringify({ v: 1, name: NAME, version: v, layout: 2, integrity: integrityOf(v), integrity_ok: true, provenance_ok: verified, provenance: { repo: 'sanctuarycomputer/devteam', workflow: '.github/workflows/release.yml', ref: `refs/tags/v${v}`, commit: '0'.repeat(40) }, at: '2026-12-01T00:00:00.000Z' }, null, 2)}\n`);
  return path.join(pkg, SCRIPTS, 'cli.mjs');
}
const current = (checkout, folder) => { const c = path.join(kitOf(checkout), 'current'); fs.rmSync(c, { force: true }); if (folder) fs.symlinkSync(folder, c); };
const unpin = (checkout) => {
  // tolerant of a pin that stopped halfway (the pair added, not committed): commit only what rm staged
  if (gitq(checkout, 'ls-files', '--', ...PAIR).stdout.trim()) {
    git(checkout, 'rm', '-qf', '--ignore-unmatch', '--', ...PAIR);
    if (gitq(checkout, 'diff', '--cached', '--quiet').status === 1) git(checkout, 'commit', '-qm', 'unpin');
  }
  for (const f of ['package.json', 'package-lock.json', '.kit']) fs.rmSync(path.join(DT(checkout), f), { recursive: true, force: true });
};
// main's cli.mjs as a stub: records each call; `package install` exits as L_STUB says (ok: current -> L_STUB_TO;
// switch2: the same, then exit 2, as kit-install's step does when .kit switched and the hub refused)
const STUB = `#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
fs.appendFileSync(process.env.L_STUB_LOG, JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd() }) + '\\n');
if (process.argv[2] === 'package' && process.argv[3] === 'install') {
  if (process.env.L_STUB === 'fail') { process.stderr.write('devteam: package install ${NAME}@1.0.0: refused (unreachable): the registry can\\'t be reached\\n'); process.exit(1); }
  if (['ok', 'switch2'].includes(process.env.L_STUB)) { const c = path.join(process.env.L_STUB_KIT, 'current'); fs.rmSync(c, { force: true }); fs.symlinkSync(process.env.L_STUB_TO, c); }
  process.exit(process.env.L_STUB === 'switch2' ? 2 : 0);
}
console.log('devteam-STUB <command>');
`;
function withStub(mode, to, f) {
  const cliFile = path.join(PROJ, SCRIPTS, 'cli.mjs'), was = fs.readFileSync(cliFile);
  const log = path.join(tmp, `stub-${++n}.log`);
  try { fs.writeFileSync(cliFile, STUB); return f({ L_STUB: mode, L_STUB_TO: to ?? '', L_STUB_KIT: kitOf(PROJ), L_STUB_LOG: log }, () => { try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } }); } finally { fs.writeFileSync(cliFile, was); }
}
const inst = (v) => `proj/docs/devteam/.kit/${folderOf(v)}/node_modules/${NAME}/${SCRIPTS}/cli.mjs`;

const madeOk = made.status === 0 ? false : made.stderr;
// in the split tree, which holds what the package ships, the tool hands the checkout back (split.mjs): there
// is no split and no report to judge. The tests of the tool alone skip there, and are retired by name
// (test/split/ledger/retired/); every other test runs on the tree itself.
const SPLIT_TREE = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))?.devteam?.layout === 2; } catch { return false; } })() ? "the split tool's own test: it judges the split's report, and a split tree (package.json devteam.layout 2), like the package, has nothing left to split" : false;
test('L1a: the tree is made with nothing stale and kit-899\'s conflict check clean', { skip: SPLIT_TREE || madeOk }, () => {
  assert.deepEqual(J.overlay?.conflicts, [], 'kit-899\'s conflict check is clean');
  assert.deepEqual(J.stale, [], 'nothing stale');
});

test('L1b: the tree\'s docs/devteam/scripts/devteam.mjs is package-launcher\'s files/ launcher, applied as that area\'s file', { skip: madeOk }, () => {
  const tree = fs.readFileSync(path.join(TREE, SCRIPTS, 'devteam.mjs'), 'utf8');
  assert.equal(tree, LAUNCHER, 'the tree\'s devteam.mjs is the area\'s file, byte for byte');
  if (SPLIT_TREE) return; // no overlay was applied there: the bytes are what ships
  const applied = (J.overlay?.applied ?? []).map((a) => `${a.area} ${a.kind} ${a.name}`);
  assert.ok(applied.includes(`package-launcher file ${SCRIPTS}/devteam.mjs`), `applied: ${applied.filter((a) => a.startsWith('package-')).join(', ')}`);
  // and nothing else: the launcher runs the kit in its own process, so the hand-over is the source's (kit-1748)
  assert.deepEqual(fs.readdirSync(AREA).sort(), ['README.md', 'files'], 'the area holds its files/ and README.md only');
});

test('L1c: the launcher\'s line 2 is kit-install@1\'s marker', { skip: madeOk }, () => {
  assert.equal(fs.readFileSync(path.join(TREE, SCRIPTS, 'devteam.mjs'), 'utf8').split('\n')[1], MARK, 'line 2 is the marker');
});

// ---- a checkout that is already split (kit-1775) ----
const splitOf = (repo, name, at, ...a) => run(process.execPath, [tool, '--repo', repo, '--at', at, '--out', path.join(tmp, name), ...a], { cwd: tmp });
// KITF: the tree committed, and main's mark after it (C1)
const splitKitf = (name, at, ...a) => splitOf(KITF, name, at, ...a);
// KITF's objects, an index and a work tree of the case's own
const gitIn = (index, dir, ...a) => { const r = run('git', ['--git-dir', path.join(KITF, '.git'), '--work-tree', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, env: { ...env0, HOME, GIT_INDEX_FILE: path.join(tmp, index) } }); assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
// the git tree of a folder: every path, mode and byte in it, ignored files too
const treeOf = (dir, index) => { gitIn(index, dir, 'add', '-A', '-f', '.'); return gitIn(index, dir, 'write-tree'); };

// a split commit made in git's index alone: HEAD's own tree, its paths, modes and blob ids never written out by the
// tool, at layout 2 and with the modules and the entry added. In a split tree it is HEAD's tree itself.
function gitSplit() {
  const repo = path.join(tmp, 'git-split');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  const objects = run('git', ['-C', root, 'rev-parse', '--git-path', 'objects']).stdout.trim();
  fs.writeFileSync(path.join(repo, '.git/objects/info/alternates'), `${path.resolve(root, objects)}\n`);
  git(repo, 'read-tree', sha);
  const put = (file, from) => git(repo, 'update-index', '--add', '--cacheinfo', `100644,${git(repo, 'hash-object', '-w', '--no-filters', from).trim()},${file}`);
  const pkg = path.join(tmp, 'git-split.json');
  fs.writeFileSync(pkg, git(repo, 'show', `${sha}:package.json`).replace('"layout": 1', '"layout": 2'));
  put('package.json', pkg);
  for (const m of ['manifest.json', 'manifest-gateway.json']) {
    const M = JSON.parse(fs.readFileSync(path.join(root, 'test/split', m), 'utf8'));
    for (const file of [...M.modules.map((x) => `${M.dir}/${x.name}.mjs`), ...(M.entry ? [M.entry] : [])]) put(file, path.join(TREE, file));
  }
  const tree = git(repo, 'write-tree').trim();
  return { repo, tree, at: git(repo, 'commit-tree', '-m', 'split', tree).trim() };
}

test('L1d: at a commit that is already split, split.mjs --out writes that checkout unchanged, every path, mode and byte, and says so', { skip }, () => {
  const { repo, tree: want, at } = gitSplit();
  if (SPLIT_TREE) assert.equal(want, git(repo, 'rev-parse', `${sha}^{tree}`).trim(), "in a split tree, the commit's tree is HEAD's");
  const j = splitOf(repo, 'again', at, '--json');
  assert.equal(j.status, 0, j.stderr);
  assert.equal(treeOf(path.join(tmp, 'again'), 'again.index'), want, "--json: the folder is the commit's tree");
  const r = JSON.parse(j.stdout);
  assert.equal(r.already_split, true, '--json says so');
  assert.deepEqual([r.summary, r.stale, r.overlay.applied], [[], [], []], 'nothing split, no overlay applied');
  const w = splitOf(repo, 'again-words', at);
  assert.equal(w.status, 0, w.stderr);
  assert.match(w.stdout, /^[0-9a-f]{8} is already split: its checkout is written unchanged, and no overlay applied; tree at .*again-words\n$/);
});

test('L1f: only a whole split is handed back: one with a module or the entry gone, or of layout 1, is not, and --out\'s own refusals hold', { skip }, () => {
  // main's commit with one file changed (text) or gone (null)
  const commit = (name, file, text) => {
    const i = `${name}.index`;
    gitIn(i, KITF, 'read-tree', 'main');
    if (text === null) gitIn(i, KITF, 'update-index', '--force-remove', file);
    else { const s = path.join(tmp, `${name}.txt`); fs.writeFileSync(s, text); gitIn(i, KITF, 'update-index', '--cacheinfo', `100644,${gitIn(i, KITF, 'hash-object', '-w', s)},${file}`); }
    return gitIn(i, KITF, 'commit-tree', '-p', 'main', '-m', name, gitIn(i, KITF, 'write-tree'));
  };
  const pkg = git(KITF, 'show', 'main:package.json');
  assert.match(pkg, /"layout": 2/);
  for (const [name, file, text] of [['no-module', `${SCRIPTS}/lib/help.mjs`, null], ['no-gateway-module', 'cloud/gateway/base.mjs', null], ['no-entry', `${SCRIPTS}/cli.mjs`, null], ['layout-1', 'package.json', pkg.replace('"layout": 2', '"layout": 1')]]) {
    const r = splitKitf(name, commit(name, file, text), '--json');
    assert.notEqual(r.status, 0, `${name}: not handed back: ${r.stdout}`);
    assert.equal(fs.existsSync(path.join(tmp, name)), false, `${name}: nothing written`);
  }
  fs.mkdirSync(path.join(tmp, 'full'));
  fs.writeFileSync(path.join(tmp, 'full', 'x'), 'x\n');
  const full = splitKitf('full', 'main');
  assert.equal(full.status, 2, full.stdout);
  assert.match(full.stderr, /full exists and is not an empty folder/);
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'full')), ['x'], 'nothing written beside it');
  const inside = splitKitf('kitf/out', 'main');
  assert.equal(inside.status, 2, inside.stdout);
  assert.match(inside.stderr, /is inside the git repository/);
  assert.equal(fs.existsSync(path.join(KITF, 'out')), false);
});

test("L1e: the launcher's committedPin and pinUnreadable are the guard's, line for line (one reading of main's pin)", () => {
  const part = (t, what) => {
    const L = (t ?? '').split('\n').map((l) => l.trim());
    const i = L.findIndex((l) => l.startsWith("// main's pin as the install step reads it"));
    const j = L.findIndex((l, k) => k > i && l.startsWith('const pinUnreadable = '));
    const k = L.findIndex((l, x) => x > j && l === '};');
    assert.ok(i >= 0 && j > i && k > j, `${what}: both helpers found`);
    return L.slice(i, k + 1).join('\n');
  };
  const guard = fs.readFileSync(path.join(root, 'test/split/overlay/load-time/files', SCRIPTS, 'cli.mjs'), 'utf8');
  assert.equal(part(guard, 'the guard'), part(LAUNCHER, 'the launcher'), "the guard reads main's pin as the launcher does");
});

test('L2a: a worktree\'s own pin, install and current are never read: main pinning nothing, main\'s cli.mjs runs', { skip }, () => {
  try {
    pin(WT, '1.0.0');
    install(WT, '1.0.0');
    current(WT, folderOf('1.0.0'));
    const a = help(WT);
    assert.match(a.out, /devteam-MAIN <command>/, 'main pins nothing: main\'s code, not the worktree\'s install');
    assert.deepEqual(a.trace, [`${S(WT, 'devteam.mjs')} -`, `${S(PROJ)} ${S(PROJ)}`]);
    assert.equal(a.status, 0, a.err);
  } finally { unpin(WT); }
});

test('L2b: main\'s layout-2 install runs from a worktree whose own .kit/current names another', { skip }, () => {
  try {
    pin(PROJ, '1.0.0');
    install(PROJ, '1.0.0');
    current(PROJ, folderOf('1.0.0'));
    fs.mkdirSync(kitOf(WT), { recursive: true });
    current(WT, folderOf('0.9.0'));
    withStub('noop', null, (env) => {
      const b = help(WT, env);
      assert.match(b.out, /devteam-INSTALL-1\.0\.0 <command>/, 'main\'s install ran');
      assert.deepEqual(b.trace, [`${S(WT, 'devteam.mjs')} -`, `${inst('1.0.0')} ${inst('1.0.0')}`]);
      assert.equal(b.status, 0, b.err);
    });
  } finally { unpin(PROJ); unpin(WT); }
});

test('L2c: main\'s cli.mjs carrying the marker is refused, and nothing runs', { skip }, () => {
  const cliFile = path.join(PROJ, SCRIPTS, 'cli.mjs'), was = fs.readFileSync(cliFile);
  try {
    assert.ok(LAUNCHER, "the launcher's area is in the tree");
    fs.writeFileSync(cliFile, LAUNCHER);
    const a = help(WT);
    assert.equal(a.status, 1, `exit 1: ${a.err}`);
    assert.match(a.err, /refused to run .*proj\/docs\/devteam\/scripts\/cli\.mjs: it carries the launcher's marker/);
    assert.deepEqual(a.trace, [`${S(WT, 'devteam.mjs')} -`], 'only the launcher ran');
    assert.equal(a.out, '');
  } finally { fs.writeFileSync(cliFile, was); }
});

test('L2d: an install\'s cli.mjs carrying the marker is refused, and no install is tried', { skip }, () => {
  try {
    assert.ok(LAUNCHER, "the launcher's area is in the tree");
    pin(PROJ, '1.0.0');
    const target = install(PROJ, '1.0.0');
    current(PROJ, folderOf('1.0.0'));
    fs.writeFileSync(target, LAUNCHER);
    withStub('ok', folderOf('1.0.0'), (env, calls) => {
      const b = help(WT, env);
      assert.equal(b.status, 1, `exit 1: ${b.err}`);
      assert.match(b.err, /refused to run .*node_modules\/@sanctuarycomputer\/devteam\/docs\/devteam\/scripts\/cli\.mjs: it carries the launcher's marker/);
      assert.deepEqual(b.trace, [`${S(WT, 'devteam.mjs')} -`], 'only the launcher ran');
      assert.deepEqual(calls(), [], 'no install was tried');
    });
  } finally { unpin(PROJ); }
});

test('L3a: the kit\'s own checkout, its worktree and a kit in no repo each run the cli.mjs beside the launcher', { skip }, () => {
  for (const [c, word] of [[KITF, 'KITF'], [WTK, 'WTK'], [LOOSE, 'LOOSE']]) {
    const r = help(c);
    assert.match(r.out, new RegExp(`devteam-${word} <command>`), `${word}: its own code`);
    assert.deepEqual(r.trace, [`${S(c, 'devteam.mjs')} -`, `${S(c)} -`], `${word}: its own cli.mjs, with no marker`);
    assert.equal(r.status, 0, r.err);
  }
});

// main pinning 1.0.0, its install current: what DEVTEAM_OWN_KIT and bash-ok must not reach
const withMainInstall = (f) => { try { pin(PROJ, '1.0.0'); install(PROJ, '1.0.0'); current(PROJ, folderOf('1.0.0')); return withStub('noop', null, f); } finally { unpin(PROJ); } };

test('L3b: DEVTEAM_OWN_KIT set: a project\'s worktree runs its own cli.mjs, though main pins layout 2', { skip }, () => {
  withMainInstall((env) => {
    const o = help(WT, { ...env, DEVTEAM_OWN_KIT: '1' });
    assert.match(o.out, /devteam-WT <command>/, 'the worktree\'s own code');
    assert.deepEqual(o.trace, [`${S(WT, 'devteam.mjs')} -`, `${S(WT)} -`]);
    assert.equal(o.status, 0, o.err);
  });
});

test('L3c: bash-ok runs the cli.mjs beside the launcher, as the guard lets a worktree\'s copy answer it today', { skip }, () => {
  withMainInstall((env) => {
    const b = cli(launcher(WT), ['bash-ok'], env, JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'ls' } }));
    assert.deepEqual(b.trace, [`${S(WT, 'devteam.mjs')} -`, `${S(WT)} -`], 'the worktree\'s own cli.mjs answered');
  });
});

test("L3d: a launcher copy inside another checkout (not that checkout's own docs/devteam) runs the cli.mjs beside it, whose guard refuses the copy; main's kit never runs", { skip }, () => {
  const v = path.join(PROJ, 'vendor', 'kit');
  withMainInstall((env) => {
    try {
      const src = path.join(WT, 'docs/devteam');
      fs.cpSync(src, path.join(v, 'docs/devteam'), { recursive: true, filter: (f) => !['project', '.kit', 'run'].includes(path.relative(src, f).split(path.sep)[0]) });
      const r = cli(launcher(v), ['whoami'], env);
      assert.deepEqual(r.trace, [`${S(v, 'devteam.mjs')} -`, `${S(v)} -`], "the copy's own cli.mjs, with no marker; never main's install");
      assert.match(r.err, /not its checkout's own/, "the copy's own guard refuses it");
      assert.equal(r.status, 1, r.err);
    } finally { fs.rmSync(path.join(PROJ, 'vendor'), { recursive: true, force: true }); }
  });
});

test('L4a: main pinning layout 2, current its verified install: it runs, from main or a worktree, with the marker naming it, and the launcher never runs again', { skip }, () => {
  withMainInstall((env) => {
    for (const c of [PROJ, WT]) {
      const r = help(c, env);
      assert.deepEqual(r.trace, [`${S(c, 'devteam.mjs')} -`, `${inst('1.0.0')} ${inst('1.0.0')}`], `from ${path.basename(c)}: the install, its marker naming it, once`);
      assert.match(r.out, /devteam-INSTALL-1\.0\.0 <command>/);
      assert.equal(r.status, 0, r.err);
    }
  });
});

test('L4b: a command other than help runs from the install too', { skip }, () => {
  withMainInstall((env) => {
    const w = cli(launcher(PROJ), ['whoami'], env);
    assert.doesNotMatch(w.err, /not its checkout's own/, 'the install is main\'s kit, not a copy');
    assert.equal(w.status, 0, w.err);
    assert.deepEqual(w.trace, [`${S(PROJ, 'devteam.mjs')} -`, `${inst('1.0.0')} ${inst('1.0.0')}`]);
  });
});

test("L4i: what main's install starts again (node <its cli.mjs> <command>, from main's root, no marker) runs the install, by its path alone", { skip }, () => {
  withMainInstall((env) => {
    const w = cli(path.join(tmp, inst('1.0.0')), ['whoami'], env, undefined, PROJ);
    assert.doesNotMatch(w.err, /not its checkout's own/, "the install's own child is main's kit, not a copy");
    assert.equal(w.status, 0, w.err);
    assert.deepEqual(w.trace, [`${inst('1.0.0')} -`], 'the install alone, never the launcher');
  });
});

test("L4j: main's committed pin is the pin: a working package.json that differs (main not yet pulled after a merge) is never read", { skip }, () => {
  withMainInstall((env, calls) => {
    try {
      pinFiles(PROJ, '0.9.0');
      const h = cli(launcher(PROJ), ['help'], env);
      assert.equal(h.status, 0, h.err);
      assert.deepEqual(h.trace, [`${S(PROJ, 'devteam.mjs')} -`, `${inst('1.0.0')} ${inst('1.0.0')}`], 'the committed pin\'s install, with no install run');
      assert.deepEqual(calls(), []);
    } finally { gitq(PROJ, 'checkout', '--', ...PAIR); }
  });
});

test('L4k: with a pin there, neither origin/<main_branch> nor <main_branch> resolves: exit 1, nothing runs, and the fix names the refs', { skip }, () => {
  const f = path.join(DT(PROJ), 'project', 'settings.md');
  const was = fs.readFileSync(f, 'utf8');
  assert.match(was, /^```json devteam\n\{\n/m, 'settings has its block');
  try {
    pin(PROJ, '1.0.0');
    fs.writeFileSync(f, was.replace(/^```json devteam\n\{\n/m, (m) => `${m}  "main_branch": "nope",\n`));
    const h = help(PROJ);
    assert.deepEqual(h.trace, [`${S(PROJ, 'devteam.mjs')} -`], 'the launcher alone');
    assert.equal(h.status, 1);
    assert.match(h.err, /neither origin\/nope nor nope resolves/);
    assert.match(h.err, /Fix: fetch main \(git -C .* fetch origin nope\)/);
  } finally { fs.writeFileSync(f, was); unpin(PROJ); }
});

test("L4l: origin/<main_branch> is read first: origin/main pinning 1.0.0 while local main and its checkout pin 0.9.0 (a merge fetched, main not pulled): the 1.0.0 install runs, with no install step", { skip }, () => {
  withMainInstall((env, calls) => {
    try {
      git(PROJ, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
      pin(PROJ, '0.9.0');
      const h = cli(launcher(PROJ), ['help'], env);
      assert.equal(h.status, 0, h.err);
      assert.deepEqual(h.trace, [`${S(PROJ, 'devteam.mjs')} -`, `${inst('1.0.0')} ${inst('1.0.0')}`], "origin/main's pin: its install, with no install run");
      assert.deepEqual(calls(), []);
    } finally { if (gitq(PROJ, 'rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main').status === 0) { git(PROJ, 'reset', '-q', '--keep', 'refs/remotes/origin/main'); gitq(PROJ, 'update-ref', '-d', 'refs/remotes/origin/main'); } }
  });
});

test('L4m: an install step that exits 2 (.kit switched, the hub refused) is checked again: current is now main\'s pin, so the install runs', { skip }, () => {
  try {
    pin(PROJ, '1.0.0');
    install(PROJ, '1.0.0');
    withStub('switch2', folderOf('1.0.0'), (env, calls) => {
      const r = help(PROJ, env);
      assert.deepEqual(calls().map((c) => c.argv), [['package', 'install']]);
      assert.deepEqual(r.trace, [`${S(PROJ, 'devteam.mjs')} -`, `${S(PROJ)} -`, `${inst('1.0.0')} ${inst('1.0.0')}`], 'the install step, then the install');
      assert.equal(r.status, 0, r.err);
      assert.match(r.out, /devteam-INSTALL-1\.0\.0 <command>/);
    });
  } finally { unpin(PROJ); }
});

test("L4n: a committed pin git can't read as a file (docs/devteam/package.json a folder at main) is refused, never taken for no pin", { skip }, () => {
  const p = path.join(DT(PROJ), 'package.json');
  try {
    fs.mkdirSync(p);
    fs.writeFileSync(path.join(p, 'x'), 'x\n');
    git(PROJ, 'add', '--', 'docs/devteam/package.json');
    git(PROJ, 'commit', '-qm', 'a folder for the pin');
    const h = help(PROJ);
    assert.deepEqual(h.trace, [`${S(PROJ, 'devteam.mjs')} -`], 'the launcher alone');
    assert.equal(h.status, 1, h.err);
    assert.match(h.err, /can't read main's pin: main:docs\/devteam\/package\.json is not a file/);
  } finally { if (gitq(PROJ, 'ls-files', '--', 'docs/devteam/package.json').stdout.trim()) { git(PROJ, 'rm', '-rq', '--', 'docs/devteam/package.json'); git(PROJ, 'commit', '-qm', 'no folder'); } fs.rmSync(p, { recursive: true, force: true }); }
});

// a copy of main's checkout (its files, not its history, no pin and no .kit) in a new repo: a fresh init on main,
// or one commit on another branch
const newRepo = (name, commitOn) => {
  const d = path.join(tmp, name);
  fs.cpSync(PROJ, d, { recursive: true, filter: (f) => { const r = path.relative(PROJ, f).split(path.sep); return r[0] !== '.git' && !(r[0] === 'docs' && r[1] === 'devteam' && ['.kit', 'package.json', 'package-lock.json'].includes(r[2])); } });
  git(d, 'init', '-q', '-b', commitOn ?? 'main');
  if (commitOn) { git(d, 'add', '-A'); git(d, 'commit', '-qm', 'C0'); }
  return d;
};

test('L4o: with a pin there, main_branch is read as the kit reads settings.md (a fence with trailing spaces), and a main_branch that is not a branch name is refused, never taken for main', { skip }, () => {
  const f = path.join(DT(PROJ), 'project', 'settings.md');
  const was = fs.readFileSync(f, 'utf8');
  assert.match(was, /^```json devteam\n\{\n/m, 'settings has its block');
  try {
    pin(PROJ, '1.0.0');
    fs.writeFileSync(f, was.replace(/^```json devteam\n\{\n/m, '```json devteam  \n{\n  "main_branch": "nope",\n'));
    let h = help(PROJ);
    assert.equal(h.status, 1, `the block read as the kit reads it, so main_branch nope: ${h.err}`);
    assert.match(h.err, /neither origin\/nope nor nope resolves/, 'the block read as the kit reads it');
    // no origin/HEAD: the kit looks for committed settings under "a b", which no ref has, and would use it
    fs.writeFileSync(f, was.replace(/^```json devteam\n\{\n/m, (m) => `${m}  "main_branch": "a b",\n`));
    h = help(PROJ);
    assert.deepEqual(h.trace, [`${S(PROJ, 'devteam.mjs')} -`], 'working: the launcher alone');
    assert.equal(h.status, 1, h.err);
    assert.match(h.err, /main_branch in .*proj\/docs\/devteam\/project\/settings\.md is "a b", not a branch name/, 'working: refused, not taken for main');
  } finally { fs.writeFileSync(f, was); unpin(PROJ); }
  const d = newRepo('badname', null);
  try {
    const sf = path.join(DT(d), 'project', 'settings.md');
    fs.writeFileSync(sf, was.replace(/^```json devteam\n\{\n/m, (m) => `${m}  "main_branch": "a b",\n`));
    pinFiles(d, '1.0.0');
    git(d, 'add', '-A'); git(d, 'commit', '-qm', 'C0');
    // origin/HEAD names the branch whose settings.md the kit reads as committed
    git(d, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    git(d, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
    const h = help(d);
    assert.deepEqual(h.trace, [`${S(d, 'devteam.mjs')} -`], 'the launcher alone');
    assert.equal(h.status, 1, h.err);
    assert.match(h.err, /main_branch in origin\/main:docs\/devteam\/project\/settings\.md is "a b", not a branch name/, 'refused, not taken for main');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("L4p: main_branch is read from settings.md as committed (origin/HEAD's branch first), as the kit reads it: a working edit naming nope doesn't move main", { skip }, () => {
  const f = path.join(DT(PROJ), 'project', 'settings.md');
  const was = fs.readFileSync(f, 'utf8');
  assert.match(was, /^```json devteam\n\{\n/m, 'settings has its block');
  try {
    git(PROJ, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    git(PROJ, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
    fs.writeFileSync(f, was.replace(/^```json devteam\n\{\n/m, (m) => `${m}  "main_branch": "nope",\n`));
    const h = help(PROJ);
    assert.doesNotMatch(h.err, /can't read main's pin/, 'the committed settings name main, so origin/main is read');
    assert.equal(h.status, 0, h.err);
    assert.deepEqual(h.trace, [`${S(PROJ, 'devteam.mjs')} -`, `${S(PROJ)} ${S(PROJ)}`], "main pins nothing there: main's cli.mjs");
  } finally { fs.writeFileSync(f, was); gitq(PROJ, 'symbolic-ref', '--delete', 'refs/remotes/origin/HEAD'); gitq(PROJ, 'update-ref', '-d', 'refs/remotes/origin/main'); }
});

test("L4q: a repo with no commit at all (a fresh init) has no pin: help runs main's cli.mjs, the layout-1 rule (d-20261201-163500836)", { skip }, () => {
  const d = newRepo('fresh', null);
  try {
    const h = help(d);
    assert.doesNotMatch(h.err, /can't read main's pin/, 'no commit: no pin, not a refusal');
    assert.equal(h.status, 0, h.err);
    assert.deepEqual(h.trace, [`${S(d, 'devteam.mjs')} -`, `${S(d)} ${S(d)}`], "the launcher, then main's cli.mjs");
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("L4r: a repo with a pin and a commit but no main ref (one commit on another branch) keeps R5's refusal, naming the refs", { skip }, () => {
  const d = newRepo('other', 'other');
  try {
    pin(d, '1.0.0');
    const h = help(d);
    assert.deepEqual(h.trace, [`${S(d, 'devteam.mjs')} -`], 'the launcher alone');
    assert.equal(h.status, 1, h.err);
    assert.match(h.err, /can't read main's pin: neither origin\/main nor main resolves/, 'the refusal names the refs');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("L4s: a working main_branch the kit can't use (\"a b\") waits for the committed one, as the kit's: settings.md at origin/HEAD's branch names none, so main is read", { skip }, () => {
  const f = path.join(DT(PROJ), 'project', 'settings.md');
  const was = fs.readFileSync(f, 'utf8');
  assert.match(was, /^```json devteam\n\{\n/m, 'settings has its block');
  try {
    git(PROJ, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    git(PROJ, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
    fs.writeFileSync(f, was.replace(/^```json devteam\n\{\n/m, (m) => `${m}  "main_branch": "a b",\n`));
    const h = help(PROJ);
    assert.doesNotMatch(h.err, /can't read main's pin/, 'the committed settings decide, as the kit');
    assert.equal(h.status, 0, h.err);
    assert.deepEqual(h.trace, [`${S(PROJ, 'devteam.mjs')} -`, `${S(PROJ)} ${S(PROJ)}`], "main pins nothing there: main's cli.mjs");
  } finally { fs.writeFileSync(f, was); gitq(PROJ, 'symbolic-ref', '--delete', 'refs/remotes/origin/HEAD'); gitq(PROJ, 'update-ref', '-d', 'refs/remotes/origin/main'); }
});

test("L4t: a git that fails reading HEAD (exit 128, not git's own exit 1 for no commit) is refused, never taken for no commit", { skip }, () => {
  const d = newRepo('gitfail', 'other');
  const bin = path.join(tmp, 'failbin');
  const real = run('sh', ['-c', 'command -v git']).stdout.trim();
  assert.ok(real, 'git is on PATH');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\n[ "$*" = "rev-parse --verify --quiet HEAD^{commit}" ] && exit 128\nexec ${real} "$@"\n`, { mode: 0o755 });
  try {
    const h = help(d, { PATH: `${bin}${path.delimiter}${NOBIN}${path.delimiter}${process.env.PATH}` });
    assert.deepEqual(h.trace, [`${S(d, 'devteam.mjs')} -`], 'the launcher alone');
    assert.equal(h.status, 1, h.err);
    assert.match(h.err, /can't read main's pin: git rev-parse HEAD exited 128; nothing ran/, 'refused, not taken for no commit');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

// ---- kit-1749: no pin to read runs main's kit; any main_branch git takes ----
// main's settings with a main_branch line added to its block (the working file), and back after
const withBranch = (checkout, value, f) => {
  const sf = path.join(DT(checkout), 'project', 'settings.md');
  const was = fs.readFileSync(sf, 'utf8');
  assert.match(was, /^```json devteam\n\{\n/m, 'settings has its block');
  try { fs.writeFileSync(sf, was.replace(/^```json devteam\n\{\n/m, (m) => `${m}  "main_branch": ${JSON.stringify(value)},\n`)); return f(sf); } finally { fs.writeFileSync(sf, was); }
};
// a git first on PATH that writes each call's arguments, one JSON line each, then runs the real git
const gitLog = () => {
  const bin = path.join(tmp, `gitlog-${++n}`), log = path.join(bin, 'calls');
  const real = run('sh', ['-c', 'command -v git']).stdout.trim();
  assert.ok(real, 'git is on PATH');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'git'), `#!/usr/bin/env node\nconst a = process.argv.slice(2);\nrequire('fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify(a) + '\\n');\nconst r = require('child_process').spawnSync(${JSON.stringify(real)}, a, { stdio: 'inherit' });\nprocess.exit(r.status ?? 1);\n`, { mode: 0o755 });
  return { PATH: `${bin}${path.delimiter}${NOBIN}${path.delimiter}${process.env.PATH}`, calls: () => { try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } } };
};
const ranMain = (h, c, what) => {
  assert.doesNotMatch(h.err, /can't read main's pin/, `${what}: no refusal of the launcher's`);
  assert.deepEqual(h.trace, [`${S(c, 'devteam.mjs')} -`, `${S(c)} ${S(c)}`], `${what}: the launcher, then main's cli.mjs`);
};

test("L10a: main's pin can't be read and none is there (no pin file in main's checkout or at its HEAD): main's kit runs, and what it says is what is seen", { skip }, () => {
  // a main_branch no ref has, one git refuses, and a commit on another branch only: the kit's help
  for (const value of ['nope', 'a b']) {
    withBranch(PROJ, value, () => {
      const h = help(PROJ);
      ranMain(h, PROJ, `main_branch ${value}`);
      assert.match(h.out, /devteam-MAIN <command>/, `main_branch ${value}: main's kit answered`);
      assert.equal(h.status, 0, h.err);
    });
  }
  const d = newRepo('l10a-other', 'other');
  try {
    const h = help(d);
    ranMain(h, d, 'a commit on another branch only');
    assert.equal(h.status, 0, h.err);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
  // a settings block that isn't JSON: the kit's own words, as the source says them
  const sf = path.join(DT(PROJ), 'project', 'settings.md');
  const was = fs.readFileSync(sf, 'utf8');
  try {
    fs.writeFileSync(sf, was.replace(/^```json devteam\n\{\n/m, '```json devteam\n{ not json\n'));
    const h = cli(launcher(PROJ), ['whoami']);
    ranMain(h, PROJ, 'a block that is not JSON');
    assert.match(h.err, /settings\.md: the json devteam block is not valid JSON/, "the kit's own message");
    assert.notEqual(h.status, 0);
  } finally { fs.writeFileSync(sf, was); }
});

test("L10b: a pin file that is there is refused when main's pin can't be read, naming it, and so is a pin that can't be read; nothing runs in its place", { skip }, () => {
  const alone = (h, what) => { assert.deepEqual(h.trace, [`${S(PROJ, 'devteam.mjs')} -`], `${what}: the launcher alone`); assert.equal(h.status, 1, `${what}: ${h.err}`); };
  const cases = [
    ['committed at HEAD', () => pin(PROJ, '1.0.0'), /docs\/devteam\/package\.json/],
    ['in the working tree only', () => pinFiles(PROJ, '1.0.0'), /docs\/devteam\/package\.json/],
    ['its lockfile alone, in the working tree', () => { pinFiles(PROJ, '1.0.0'); fs.rmSync(path.join(DT(PROJ), 'package.json')); }, /docs\/devteam\/package-lock\.json/],
    ['at HEAD, deleted in the working tree', () => { pin(PROJ, '1.0.0'); for (const f of PAIR) fs.rmSync(path.join(PROJ, f)); }, /HEAD:docs\/devteam\/package\.json/],
    // a link to nothing is there by lstat, never taken for no file (final-1 F1)
    ['a dangling link in the working tree', () => fs.symlinkSync(path.join(DT(PROJ), 'nowhere.json'), path.join(DT(PROJ), 'package.json')), /docs\/devteam\/package\.json is there/],
  ];
  for (const [what, make, names] of cases) {
    try {
      make();
      for (const value of ['nope', 'a b']) {
        withBranch(PROJ, value, () => {
          const h = help(PROJ);
          alone(h, `${what}, main_branch ${value}`);
          assert.match(h.err, /can't read main's pin/, `${what}, main_branch ${value}: refused`);
          assert.match(h.err, names, `${what}, main_branch ${value}: names the pin file`);
        });
      }
    } finally { unpin(PROJ); }
  }
  // a pin merged and fetched (origin/HEAD), main's checkout not pulled: origin's settings name "a b", so main can't be
  // read, and the older kit in the checkout never runs in its place
  {
    const sf = path.join(DT(PROJ), 'project', 'settings.md');
    const was = fs.readFileSync(sf, 'utf8');
    const at = git(PROJ, 'rev-parse', 'HEAD').trim();
    try {
      pin(PROJ, '1.0.0');
      fs.writeFileSync(sf, was.replace(/^```json devteam\n\{\n/m, (m) => `${m}  "main_branch": "a b",\n`));
      git(PROJ, 'commit', '-qam', 'origin: a b');
      git(PROJ, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
      git(PROJ, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
      git(PROJ, 'reset', '-q', '--hard', at);
      const h = help(PROJ);
      alone(h, 'a pin at origin/HEAD only');
      assert.match(h.err, /can't read main's pin: main_branch in origin\/main:docs\/devteam\/project\/settings\.md is "a b"/, 'a pin at origin/HEAD only: refused');
      assert.match(h.err, /refs\/remotes\/origin\/HEAD:docs\/devteam\/package\.json is there/, 'a pin at origin/HEAD only: names it');
    } finally { gitq(PROJ, 'symbolic-ref', '--delete', 'refs/remotes/origin/HEAD'); gitq(PROJ, 'update-ref', '-d', 'refs/remotes/origin/main'); git(PROJ, 'reset', '-q', '--hard', at); fs.writeFileSync(sf, was); }
  }
  // the same with no origin/HEAD (a remote added and fetched, not cloned): origin/main holds the pin and settings
  // naming trunk, which no ref has, so main can't be read; the pin at origin/main is still seen
  {
    const sf = path.join(DT(PROJ), 'project', 'settings.md');
    const was = fs.readFileSync(sf, 'utf8');
    const at = git(PROJ, 'rev-parse', 'HEAD').trim();
    try {
      pin(PROJ, '1.0.0');
      fs.writeFileSync(sf, was.replace(/^```json devteam\n\{\n/m, (m) => `${m}  "main_branch": "trunk",\n`));
      git(PROJ, 'commit', '-qam', 'origin: trunk');
      git(PROJ, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
      git(PROJ, 'reset', '-q', '--hard', at);
      // the working file names trunk too, as a pulled-behind checkout's edit would
      fs.writeFileSync(sf, was.replace(/^```json devteam\n\{\n/m, (m) => `${m}  "main_branch": "trunk",\n`));
      const h = help(PROJ);
      alone(h, 'a pin at origin/main only, no origin/HEAD');
      assert.match(h.err, /can't read main's pin: neither origin\/trunk nor trunk resolves/, 'a pin at origin/main only, no origin/HEAD: refused');
      assert.match(h.err, /origin\/main:docs\/devteam\/package\.json is there/, 'a pin at origin/main only, no origin/HEAD: names it');
    } finally { gitq(PROJ, 'update-ref', '-d', 'refs/remotes/origin/main'); git(PROJ, 'reset', '-q', '--hard', at); fs.writeFileSync(sf, was); }
  }
  // the same on a main not named main: the working file names dev, origin/dev holds the pin and settings naming trunk
  {
    const sf = path.join(DT(PROJ), 'project', 'settings.md');
    const was = fs.readFileSync(sf, 'utf8');
    const at = git(PROJ, 'rev-parse', 'HEAD').trim();
    const named = (b) => was.replace(/^```json devteam\n\{\n/m, (m) => `${m}  "main_branch": "${b}",\n`);
    try {
      pin(PROJ, '1.0.0');
      fs.writeFileSync(sf, named('trunk'));
      git(PROJ, 'commit', '-qam', 'origin: trunk');
      git(PROJ, 'update-ref', 'refs/remotes/origin/dev', 'HEAD');
      git(PROJ, 'reset', '-q', '--hard', at);
      fs.writeFileSync(sf, named('dev'));
      const h = help(PROJ);
      alone(h, 'a pin at origin/dev only, main_branch dev, no origin/HEAD');
      assert.match(h.err, /origin\/dev:docs\/devteam\/package\.json is there/, 'a pin at origin/dev only, main_branch dev, no origin/HEAD: names it');
    } finally { gitq(PROJ, 'update-ref', '-d', 'refs/remotes/origin/dev'); git(PROJ, 'reset', '-q', '--hard', at); fs.writeFileSync(sf, was); }
  }
  // readable, but not a pin: refused naming the file, never main's kit in its place
  try {
    pinFiles(PROJ, '1.0.0', 3);
    git(PROJ, 'add', '--', ...PAIR);
    git(PROJ, 'commit', '-qm', 'a pin of layout 3');
    const h = help(PROJ);
    alone(h, 'layout 3');
    assert.match(h.err, /main's pin \(main:docs\/devteam\/package\.json\) can't be read: it must name one package/, 'layout 3: names the file');
  } finally { unpin(PROJ); }
});

// names git check-ref-format --branch is asked about, outside any repo
const NAMES = ['main', 'rel+1', 'a b', '-x', '--upload-pack=x', 'x-', 'a..b', 'a.lock', 'a/b.lock', 'x.lock/y', 'a/.b', '.a', 'a.', 'a./b', 'a/', '/a', 'a//b', 'a@{b', '@{-1}', '@', 'a@b', '@/x', 'x/@', 'HEAD', 'head', 'HEAD/x', 'a/HEAD', 'FETCH_HEAD', 'a~b', 'a^b', 'a:b', 'a?b', 'a*b', 'a[b', 'a]b', 'a\\b', 'a\tb', 'a\nb', 'a\u007fb', 'a\u0001b', '\u00fc', 'caf\u00e9/\u65e5\u672c', 'a\u0085b', 'a/b/c', 'a.b', 'a,b', 'a#b', 'a!b', 'a$b', "a'b", 'a"b', 'a;b', 'a|b', 'a&b', 'a=b', 'a%b', 'a{b', 'a}b', 'a(b', 'a)b', 'a<b', 'a>b', 'refs/heads/x', 'a/-b', '-', '.', '..', 'a/..', 'x'.repeat(300), `a;touch\${IFS}PWNED`];
test("L10c: the launcher takes a main_branch exactly where git check-ref-format --branch does (the guard's is the same text, L1e)", () => {
  const decl = findDecl(LAUNCHER ?? '', 'branchName');
  assert.ok(decl, 'the launcher has branchName');
  const branchName = vm.runInNewContext(`${decl.text}\nbranchName`);
  const outside = fs.mkdtempSync(path.join(tmp, 'nogit-'));
  for (const name of NAMES) {
    const g = run('git', ['check-ref-format', '--branch', name], { cwd: outside, env: { ...env0, HOME, GIT_CEILING_DIRECTORIES: tmp } });
    assert.equal(branchName(name), g.status === 0, `${JSON.stringify(name).slice(0, 60)}: git says ${g.status === 0 ? 'a branch' : 'not a branch'}`);
  }
  for (const v of [null, 7, '', ['main'], { b: 'main' }]) assert.equal(branchName(v), false, `${JSON.stringify(v)}: not a name`);
});

test("L10d: with a pin, a main_branch git takes that the launcher refused before (rel+1) runs every command, by the launcher and by the guard, origin's refs or local ones", { skip }, () => {
  const sf = path.join(DT(PROJ), 'project', 'settings.md');
  const was = fs.readFileSync(sf, 'utf8');
  try {
    // rel+1 is main: committed in settings, the branch made, main pinning layout 2 with its install current
    pin(PROJ, '1.0.0');
    install(PROJ, '1.0.0');
    current(PROJ, folderOf('1.0.0'));
    fs.writeFileSync(sf, was.replace(/^```json devteam\n\{\n/m, (m) => `${m}  "main_branch": "rel+1",\n`));
    git(PROJ, 'commit', '-qam', 'main is rel+1');
    git(PROJ, 'branch', 'rel+1');
    withStub('noop', null, (env) => {
      for (const origin of [false, true]) {
        if (origin) { git(PROJ, 'update-ref', 'refs/remotes/origin/rel+1', 'rel+1'); git(PROJ, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/rel+1'); }
        const where = origin ? "origin's refs" : 'local refs';
        // the guard: the install's own cli.mjs, started again by itself
        const g = cli(path.join(tmp, inst('1.0.0')), ['whoami'], env, undefined, PROJ);
        assert.doesNotMatch(g.err, /not a branch name/, `${where}, the guard: rel+1 taken`);
        assert.equal(g.status, 0, `${where}, the guard: ${g.err}`);
        assert.deepEqual(g.trace, [`${inst('1.0.0')} -`], `${where}, the guard: the install alone`);
        for (const c of [PROJ, WT]) for (const args of [['help'], ['whoami']]) {
          const r = cli(launcher(c), args, env);
          assert.doesNotMatch(r.err, /not a branch name/, `${where}, ${path.basename(c)} ${args[0]}: rel+1 taken`);
          assert.equal(r.status, 0, `${where}, ${path.basename(c)} ${args[0]}: ${r.err}`);
          assert.deepEqual(r.trace, [`${S(c, 'devteam.mjs')} -`, `${inst('1.0.0')} ${inst('1.0.0')}`], `${where}, ${path.basename(c)} ${args[0]}: main's install`);
        }
      }
    });
  } finally {
    gitq(PROJ, 'symbolic-ref', '--delete', 'refs/remotes/origin/HEAD');
    gitq(PROJ, 'update-ref', '-d', 'refs/remotes/origin/rel+1');
    if (gitq(PROJ, 'rev-parse', '--verify', '--quiet', 'refs/heads/rel+1').status === 0) git(PROJ, 'branch', '-q', '-D', 'rel+1');
    fs.writeFileSync(sf, was);
    if (gitq(PROJ, 'diff', '--quiet', '--', sf).status === 1 || gitq(PROJ, 'log', '-1', '--format=%s').stdout.trim() === 'main is rel+1') { git(PROJ, 'add', '--', sf); gitq(PROJ, 'commit', '-qm', 'main is main'); }
    unpin(PROJ);
  }
});

test("L10e: with a pin, a main_branch git refuses is refused and never reaches git as an option; one git takes is only ever an argument, never a shell's", { skip }, () => {
  try {
    pin(PROJ, '1.0.0');
    for (const value of ['-x', '--upload-pack=touch', 'HEAD', 'a..b', 'a b']) {
      withBranch(PROJ, value, () => {
        const L = gitLog();
        const h = help(PROJ, { PATH: L.PATH });
        assert.deepEqual(h.trace, [`${S(PROJ, 'devteam.mjs')} -`], `${value}: the launcher alone`);
        assert.equal(h.status, 1, `${value}: ${h.err}`);
        assert.match(h.err, /not a branch name/, `${value}: refused as no branch name`);
        assert.ok(L.calls().length > 0, `${value}: the log saw git`);
        for (const a of L.calls()) assert.ok(!a.some((x) => [value, `origin/${value}`].some((v) => x === v || x.startsWith(`${v}^`) || x.startsWith(`${v}:`))), `${value}: never given to git (${JSON.stringify(a)})`);
      });
    }
    const value = 'a;touch${IFS}PWNED';
    withBranch(PROJ, value, () => {
      const L = gitLog();
      const h = help(PROJ, { PATH: L.PATH });
      assert.deepEqual(h.trace, [`${S(PROJ, 'devteam.mjs')} -`], 'a name with a shell word: the launcher alone (a pin is there, no ref resolves)');
      assert.equal(h.status, 1, h.err);
      assert.match(h.err, /neither origin\/a;touch\$\{IFS\}PWNED nor a;touch\$\{IFS\}PWNED resolves/, 'read as a name');
      assert.ok(!fs.existsSync(path.join(PROJ, 'PWNED')) && !fs.existsSync(path.join(DT(PROJ), 'PWNED')), 'no shell ran it');
      for (const a of L.calls()) for (const x of a.filter((y) => y.includes(value))) assert.ok(!x.startsWith('-'), `only as an argument: ${x}`);
    });
  } finally { unpin(PROJ); }
});

test("L10f: where main's pin can't be read, a git that can't say whether a pin is there is refused, never taken for none", { skip }, () => {
  // no pin anywhere, so with git answering main's kit runs (L10a); git fails only the one question pinThere asks
  const bin = path.join(tmp, 'catfail');
  const real = run('sh', ['-c', 'command -v git']).stdout.trim();
  assert.ok(real, 'git is on PATH');
  fs.mkdirSync(bin, { recursive: true });
  // it reads its stdin first, so the launcher sees the exit code and never a write to a closed pipe (EPIPE)
  fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\n[ "$*" = "cat-file --batch-check" ] && { cat > /dev/null; exit 128; }\nexec ${real} "$@"\n`, { mode: 0o755 });
  withBranch(PROJ, 'nope', () => {
    const h = help(PROJ, { PATH: `${bin}${path.delimiter}${NOBIN}${path.delimiter}${process.env.PATH}` });
    assert.deepEqual(h.trace, [`${S(PROJ, 'devteam.mjs')} -`], 'cat-file exits 128: the launcher alone');
    assert.equal(h.status, 1, h.err);
    assert.match(h.err, /neither origin\/nope nor nope resolves/, 'cat-file exits 128: the refusal');
    assert.match(h.err, /git couldn't say whether it is: it exited 128/, "cat-file exits 128: says git couldn't say");
  });
});

test('L4c: current missing, older or another version: main\'s cli.mjs package install runs for main\'s pin, once, in main\'s checkout, then the install runs', { skip }, () => {
  const cases = [
    ['missing', () => {}],
    ['older', () => { install(PROJ, '0.9.0'); current(PROJ, folderOf('0.9.0')); }],
    ['another version', () => { install(PROJ, '2.0.0'); current(PROJ, folderOf('2.0.0')); }],
  ];
  for (const [what, set] of cases) {
    try {
      pin(PROJ, '1.0.0');
      install(PROJ, '1.0.0');
      set();
      withStub('ok', folderOf('1.0.0'), (env, calls) => {
        const r = help(PROJ, env);
        assert.deepEqual(calls(), [{ argv: ['package', 'install'], cwd: PROJ }], `${what}: main's cli.mjs package install, once, in main's checkout`);
        assert.match(r.err, /main pins @sanctuarycomputer\/devteam@1\.0\.0 \(layout 2\), but .*: installing it first/, `${what}: says why`);
        assert.match(r.out, /devteam-INSTALL-1\.0\.0 <command>/, `${what}: then the install ran`);
        assert.deepEqual(r.trace, [`${S(PROJ, 'devteam.mjs')} -`, `${S(PROJ)} -`, `${inst('1.0.0')} ${inst('1.0.0')}`]);
        assert.equal(r.status, 0, `${what}: ${r.err}`);
      });
    } finally { unpin(PROJ); }
  }
});

test('L4e: current naming main\'s pin but unverified is never run: the install is tried, and still unverified, nothing runs', { skip }, () => {
  try {
    pin(PROJ, '1.0.0');
    install(PROJ, '1.0.0', { verified: false });
    current(PROJ, folderOf('1.0.0'));
    withStub('ok', folderOf('1.0.0'), (env, calls) => {
      const r = help(PROJ, env);
      assert.equal(r.status, 1, `exit 1: ${r.err}`);
      assert.match(r.err, /After the install, \.kit\/1\.0\.0-[0-9a-f]{12} is not verified/);
      assert.deepEqual(calls().map((c) => c.argv), [['package', 'install']], 'the install was tried once');
      assert.deepEqual(r.trace, [`${S(PROJ, 'devteam.mjs')} -`, `${S(PROJ)} -`], 'nothing ran but the install');
    });
  } finally { unpin(PROJ); }
});

test('L4f: a failed install exits non-zero, runs nothing, and names the version, the failure and the fix', { skip }, () => {
  try {
    pin(PROJ, '1.0.0');
    withStub('fail', null, (env, calls) => {
      const r = help(WT, env);
      assert.equal(r.status, 1, `exit 1: ${r.err}`);
      assert.equal(r.out, '', 'nothing printed help');
      assert.deepEqual(r.trace, [`${S(WT, 'devteam.mjs')} -`, `${S(PROJ)} -`], 'nothing ran but the install');
      assert.deepEqual(calls().map((c) => c.argv), [['package', 'install']]);
      assert.match(r.err, /can't run @sanctuarycomputer\/devteam@1\.0\.0, which main pins \(layout 2\); nothing ran/, 'the version');
      assert.match(r.err, /The install failed: it exited 1: devteam: package install .*refused \(unreachable\)/, 'the failure');
      assert.match(r.err, /run the command again \(it installs first\)/, 'the fix: retry');
    });
  } finally { unpin(PROJ); }
});

test('L4g: the failed install\'s message names the break-glass fix, a git revert of R\'s sync', { skip }, () => {
  try {
    pin(PROJ, '1.0.0');
    withStub('fail', null, (env) => {
      const r = help(PROJ, env);
      assert.match(r.err, /as break-glass, when the CLI can't run at all, revert R's sync on main with git/, 'the fix: break-glass');
    });
  } finally { unpin(PROJ); }
});

test('L4h: an install that exits 0 but leaves no runnable current: exit 1, nothing runs', { skip }, () => {
  try {
    pin(PROJ, '1.0.0');
    withStub('noop', null, (env) => {
      const r = help(PROJ, env);
      assert.match(r.err, /After the install, there is no install/, 'checked again after the install');
      assert.equal(r.status, 1, r.err);
      assert.equal(r.out, '');
    });
  } finally { unpin(PROJ); }
});

// main pinning 1.0.0, its install current, then one thing about it changed: the install step (a stub that changes
// nothing) is tried once, the install still isn't runnable, and nothing else runs
let moved = 0;
const notReady = (what, change, why) => {
  try {
    pin(PROJ, '1.0.0');
    install(PROJ, '1.0.0');
    current(PROJ, folderOf('1.0.0'));
    change(path.join(kitOf(PROJ), folderOf('1.0.0')));
    withStub('noop', null, (env, calls) => {
      const r = help(PROJ, env);
      assert.equal(r.status, 1, `${what}: exit 1, nothing ran: ${r.err}`);
      assert.match(r.err, why, `${what}: says why`);
      assert.deepEqual(calls().map((c) => c.argv), [['package', 'install']], `${what}: the install step was tried once`);
      assert.deepEqual(r.trace, [`${S(PROJ, 'devteam.mjs')} -`, `${S(PROJ)} -`], `${what}: nothing ran but the install step`);
      assert.equal(r.out, '', `${what}: nothing printed help`);
    });
  } finally { unpin(PROJ); }
};
const record = (dir, change) => { const f = path.join(dir, 'verified.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), ...change })); };
const pkgOf = (dir) => path.join(dir, 'node_modules', ...NAME.split('/'));
const pkgJson = (dir, change) => { const f = path.join(pkgOf(dir), 'package.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), ...change })); };
const NOT_VERIFIED = /After the install, \.kit\/1\.0\.0-[0-9a-f]{12} is not verified/;
const NOT_PKG = /After the install, \.kit\/1\.0\.0-[0-9a-f]{12}'s package isn't @sanctuarycomputer\/devteam@1\.0\.0 of layout 2/;
const A_LINK = /After the install, \.kit\/1\.0\.0-[0-9a-f]{12}'s cli\.mjs is a link or under one/;

test("L4u: an install whose verified.json doesn't record its integrity check passing for main's pin is never run: integrity_ok false, or another integrity", { skip }, () => {
  notReady('integrity_ok false', (dir) => record(dir, { integrity_ok: false }), NOT_VERIFIED);
  notReady('another integrity', (dir) => record(dir, { integrity: integrityOf('9.9.9') }), NOT_VERIFIED);
});

test("L4v: an install whose package.json isn't main's pin (another version, another name, layout 1) is never run", { skip }, () => {
  notReady('another version', (dir) => pkgJson(dir, { version: '1.0.1' }), NOT_PKG);
  notReady('another name', (dir) => pkgJson(dir, { name: '@someone/devteam' }), NOT_PKG);
  notReady('layout 1', (dir) => pkgJson(dir, { devteam: { layout: 1 } }), NOT_PKG);
});

test("L4w: an install whose cli.mjs is a link, or sits under one (its package folder a link to a worktree's copy), is never run", { skip }, () => {
  notReady('cli.mjs a link', (dir) => { const c = path.join(pkgOf(dir), SCRIPTS, 'cli.mjs'); fs.rmSync(c); fs.symlinkSync(path.join(WT, SCRIPTS, 'cli.mjs'), c); }, A_LINK);
  notReady('its package folder a link', (dir) => { const to = path.join(tmp, `linked-${++moved}`); fs.renameSync(pkgOf(dir), to); fs.symlinkSync(to, pkgOf(dir)); }, A_LINK);
});

test("L4x: a .kit that is a symlink to a real folder holding a verified install is never run (kit-install@1: .kit is a real folder)", { skip }, () => {
  notReady('.kit a link', () => { const k = kitOf(PROJ), to = path.join(tmp, `realkit-${++moved}`); fs.renameSync(k, to); fs.symlinkSync(to, k); }, /After the install, \.kit is not a real folder/);
});

test('L5a: main pinning layout 1 or nothing, its devteam.mjs not a launcher (today\'s single file): that runs, with no marker', { skip }, () => {
  const f = path.join(PROJ, SCRIPTS, 'devteam.mjs'), was = fs.readFileSync(f);
  try {
    fs.writeFileSync(f, '#!/usr/bin/env node\nconsole.log(\'devteam-SINGLE <command>\');\n');
    for (const layout of [null, 1]) {
      try {
        if (layout) pin(PROJ, '0.101.0', 1);
        const r = help(WT);
        assert.match(r.out, /devteam-SINGLE <command>/, `layout ${layout}: main's single file`);
        assert.deepEqual(r.trace, [`${S(WT, 'devteam.mjs')} -`, `${S(PROJ, 'devteam.mjs')} -`]);
        assert.equal(r.status, 0, r.err);
      } finally { unpin(PROJ); }
    }
  } finally { fs.writeFileSync(f, was); }
});

test('L5b: main pinning layout 1 or nothing, its devteam.mjs a launcher: main\'s cli.mjs runs, its marker naming it', { skip }, () => {
  for (const layout of [null, 1]) {
    try {
      if (layout) pin(PROJ, '0.101.0', 1);
      for (const c of [WT, PROJ]) {
        const r = help(c);
        assert.match(r.trace[1] ?? '', new RegExp(`^${S(PROJ).replace(/[.]/g, '\\.')} `), `layout ${layout}, from ${path.basename(c)}: main's cli.mjs ran second`);
        assert.equal(r.trace[1], `${S(PROJ)} ${S(PROJ)}`, `layout ${layout}, from ${path.basename(c)}: with the marker naming it`);
        assert.match(r.out, /devteam-MAIN <command>/);
        assert.equal(r.status, 0, r.err);
      }
    } finally { unpin(PROJ); }
  }
});

test('L5c: the cli.mjs main\'s launcher started never re-runs the launcher, where main pins layout 1', { skip }, () => {
  try {
    pin(PROJ, '0.101.0', 1);
    const r = help(WT);
    assert.deepEqual(r.trace, [`${S(WT, 'devteam.mjs')} -`, `${S(PROJ)} ${S(PROJ)}`], 'the launcher, then main\'s cli.mjs, and nothing after');
    assert.equal(r.status, 0, r.err);
  } finally { unpin(PROJ); }
});

// ---- one process (kit-1748): the launcher runs the kit in its own process. ONE stands in for the kit's entry: it
// writes what it was started with, then does as L_ONE says.
const ONE = `#!/usr/bin/env node
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
fs.writeFileSync(process.env.L_ONE_OUT + '.part', JSON.stringify({ pid: process.pid, ppid: process.ppid, flags: process.execArgv, script: process.argv[1], args: process.argv.slice(2), launched: process.env.DEVTEAM_LAUNCHED ?? null }));
fs.renameSync(process.env.L_ONE_OUT + '.part', process.env.L_ONE_OUT);
if (process.env.L_ONE === 'throw') throw new Error('the kit\\'s own error');
if (process.env.L_ONE === 'stay') setInterval(() => {}, 1000);
else process.exitCode = 7;
`;
// each way the launcher runs a kit: [name, the checkout whose launcher starts, the entry file, its setup, argv[1]]
let held = null;
const WAYS = () => [
  ['the cli.mjs beside it', KITF, path.join(KITF, SCRIPTS, 'cli.mjs'), () => {}, launcher(KITF)],
  ["main's cli.mjs", WT, path.join(PROJ, SCRIPTS, 'cli.mjs'), () => {}, launcher(PROJ)],
  ["main's single file", WT, launcher(PROJ), () => {}, launcher(PROJ)],
  ["main's install", WT, path.join(tmp, inst('1.0.0')), () => { pin(PROJ, '1.0.0'); install(PROJ, '1.0.0'); current(PROJ, folderOf('1.0.0')); }, launcher(PROJ)],
  // a layout-2 pin fetched while main's checkout still holds the single file: the restarts keep the launcher called
  ["main's install, main's devteam.mjs still the single file", WT, path.join(tmp, inst('1.0.0')), () => { pin(PROJ, '1.0.0'); install(PROJ, '1.0.0'); current(PROJ, folderOf('1.0.0')); held = fs.readFileSync(launcher(PROJ)); fs.writeFileSync(launcher(PROJ), '#!/usr/bin/env node\n// the single file\n'); }, launcher(WT), () => fs.writeFileSync(launcher(PROJ), held)],
];
let ones = 0;
async function eachWay(f) {
  for (const [what, from, file, setup, script, undo] of WAYS()) {
    let was = null;
    try {
      setup();
      was = fs.readFileSync(file);
      fs.writeFileSync(file, ONE);
      const out = path.join(tmp, `one-${++ones}.json`);
      const env = { PATH: `${NOBIN}${path.delimiter}${process.env.PATH}`, HOME, DEVTEAM_HUB_PORT: String(hubPort), L_ONE_OUT: out };
      await f({ what, from, file, script, env, said: () => { try { return JSON.parse(fs.readFileSync(out, 'utf8')); } catch { return null; } } });
    } finally { if (was) fs.writeFileSync(file, was); if (undo) undo(); unpin(PROJ); }
  }
}

test("L9a: node flags given to the launcher, its process id, its arguments and its exit status are the kit's own, with no second node process, whichever kit it runs", { skip, timeout: 120000 }, async () => {
  await eachWay(({ what, from, script, env, said }) => {
    const trace = path.join(tmp, `trace-${++n}`);
    const r = spawnSync(process.execPath, ['--max-old-space-size=321', '--no-deprecation', launcher(from), 'a', '--b', 'c d'], { cwd: from, env: { ...env, NODE_OPTIONS: `--require ${DEPTH}`, L_TRACE: trace }, encoding: 'utf8', timeout: 30000 });
    const s = said();
    assert.ok(s, `${what}: the kit ran: ${r.stderr}`);
    assert.equal(s.pid, r.pid, `${what}: the kit is the launcher's process`);
    assert.equal(s.ppid, process.pid, `${what}: its parent is who started the launcher`);
    assert.deepEqual(s.flags, ['--max-old-space-size=321', '--no-deprecation'], `${what}: node's flags reach the kit`);
    assert.deepEqual(s.args, ['a', '--b', 'c d'], `${what}: the arguments`);
    assert.equal(s.script, script, `${what}: argv[1] names the launcher the kit's restarts go through`);
    assert.equal(r.status, 7, `${what}: the kit's exit status: ${r.stderr}`);
    assert.deepEqual([...new Set(readTrace(trace).map((l) => l.pid))], [r.pid], `${what}: one node process in all`);
  });
});

// a live process that is this run's kit: its environment names this run's own output file, so a pid the system has
// since given to another process is never taken for it (and never signalled)
const ours = (pid, out) => { try { return fs.readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').includes(`L_ONE_OUT=${out}`); } catch { return false; } };

test('L9b: a signal sent to the launcher\'s pid ends the kit as it ends a node process, and an error the kit throws is shown as its own, exit 1', { skip, timeout: 120000 }, async () => {
  await eachWay(async ({ what, from, env, said }) => {
    for (const sig of ['SIGTERM', 'SIGHUP', 'SIGINT', 'SIGKILL']) {
      fs.rmSync(env.L_ONE_OUT, { force: true });
      const p = spawn(process.execPath, [launcher(from), 'x'], { cwd: from, env: { ...env, L_ONE: 'stay' }, stdio: 'ignore' });
      const ended = new Promise((resolve) => p.on('exit', (code, signal) => resolve([code, signal])));
      const k = setTimeout(() => p.kill('SIGKILL'), 25000);
      try {
        await until(said, `${what}: the kit up`, 20000);
        assert.ok(ours(said().pid, env.L_ONE_OUT), `${what}: the running kit is known by its own output file`);
        p.kill(sig);
        assert.deepEqual(await ended, [null, sig], `${what}: ${sig} ends it`);
        assert.ok(!ours(said().pid, env.L_ONE_OUT), `${what}: ${sig}: the kit is gone`);
      } finally {
        clearTimeout(k);
        if (p.exitCode === null && p.signalCode === null) p.kill('SIGKILL');
        const kid = said()?.pid;
        if (kid && ours(kid, env.L_ONE_OUT)) try { process.kill(kid, 'SIGKILL'); } catch {}
      }
    }
    const r = spawnSync(process.execPath, [launcher(from), 'x'], { cwd: from, env: { ...env, L_ONE: 'throw' }, encoding: 'utf8', timeout: 30000 });
    assert.equal(r.status, 1, `${what}: a throw exits 1`);
    assert.match(r.stderr, /Error: the kit's own error/, `${what}: the kit's own error`);
    assert.doesNotMatch(r.stderr, /^devteam: can't/m, `${what}: nothing of the launcher's over it`);
  });
});

test("L9c: an install the launcher runs is held by an open file, so packagePrune keeps it while it runs (its command line no longer names it), and removes it after", { skip: skip || (process.platform !== 'linux' && 'reads /proc'), timeout: 60000 }, async () => {
  const d = findDecl(fs.readFileSync(path.join(TREE, SCRIPTS, 'lib', 'package.mjs'), 'utf8'), 'packagePrune');
  const prune = new Function('fs', 'path', 'crypto', `${d.text.replace(/^export /, '')}\nreturn packagePrune;`)(fs, path, crypto);
  try {
    pin(PROJ, '1.0.0');
    const file = install(PROJ, '1.0.0');
    fs.writeFileSync(file, ONE);
    current(PROJ, folderOf('1.0.0'));
    const out = path.join(tmp, `one-${++ones}.json`);
    const p = spawn(process.execPath, [launcher(WT), 'dashboard'], { cwd: PROJ, env: { PATH: process.env.PATH, HOME, DEVTEAM_MEMORY_RECORD: 'off', DEVTEAM_HUB_PORT: String(hubPort), L_ONE_OUT: out, L_ONE: 'stay' }, stdio: 'ignore' });
    try {
      await until(() => fs.existsSync(out), 'the install up', 20000);
      assert.deepEqual(prune(kitOf(PROJ), []), [], 'kept while it runs');
      assert.ok(fs.existsSync(file), 'the install is there');
    } finally { p.kill('SIGKILL'); await exited(p); }
    assert.deepEqual(prune(kitOf(PROJ), []), [folderOf('1.0.0')], 'removed once nothing runs it');
  } finally { unpin(PROJ); }
});

// the launcher's own plainPin and committedPin, each with the git calls it makes noted
const pinReaders = () => {
  const calls = [];
  const spy = (cmd, a, o) => { calls.push(a.join(' ')); return spawnSync(cmd, a, o); };
  const take = (name) => findDecl(LAUNCHER, name).text;
  const f = new Function('spawnSync', 'fs', 'path', `${take('branchName')}\n${take('committedPin')}\n${take('plainPin')}\nreturn { committedPin, plainPin };`)(spy, fs, path);
  return { ...f, calls };
};

test('L9d: plainPin answers as committedPin does or not at all: one git call where main is plain, null wherever committedPin has something to decide or refuse', { skip }, () => {
  const { committedPin, plainPin, calls } = pinReaders();
  const env = { ...env0, HOME };
  const d = newRepo('plain', 'main');
  const sf = path.join(DT(d), 'project', 'settings.md');
  const plain = fs.readFileSync(sf, 'utf8');
  assert.match(plain, /^```json devteam\n\{\n/m, 'settings has its block');
  const withBranch = (b) => plain.replace(/^```json devteam\n\{\n/m, (m) => `${m}  "main_branch": ${JSON.stringify(b)},\n`);
  const commit = (text) => { fs.writeFileSync(sf, text); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'c', '--allow-empty'); };
  const origin = (b, at = 'HEAD') => git(d, 'update-ref', `refs/remotes/origin/${b}`, at);
  const originHead = (b) => git(d, 'symbolic-ref', 'refs/remotes/origin/HEAD', `refs/remotes/origin/${b}`);
  const judge = (what, quick, e = env) => {
    calls.length = 0;
    const p = plainPin(DT(d), e);
    const made = calls.length;
    assert.ok(made <= 1, `${what}: at most one git call, made ${made}`);
    assert.equal(p !== null, quick, `${what}: ${quick ? 'answered at once' : 'left to committedPin'}`);
    if (p) assert.deepEqual(p, committedPin(DT(d), e), `${what}: committedPin's own answer`);
  };
  try {
    judge('no origin', false);
    origin('main');
    judge('origin/main, no origin/HEAD, no pin', true);
    originHead('main');
    judge('origin/HEAD too, no pin', true);
    pin(d, '1.0.0');
    origin('main');
    judge('a pin', true);
    pinFiles(d, '0.9.0');
    judge('a working pin that differs', true);
    git(d, 'checkout', '-q', '--', ...PAIR);
    fs.writeFileSync(sf, withBranch('other'));
    judge('a working main_branch that differs from the committed one', false);
    origin('other');
    judge('a working main_branch that differs from the committed one, origin/other there too', false);
    git(d, 'update-ref', '-d', 'refs/remotes/origin/other');
    fs.writeFileSync(sf, withBranch('a b'));
    judge('a working main_branch that is no branch name', false);
    fs.writeFileSync(sf, plain.replace(/^```json devteam\n\{\n/m, '```json devteam\n{,\n'));
    judge('a working block that is not JSON', false);
    commit(withBranch('rel'));
    origin('main'); origin('rel');
    judge('main_branch rel, its settings at origin/main and origin/rel alike', true);
    commit(`${withBranch('rel')}\nmore\n`);
    origin('rel');
    judge('settings.md differing between origin/HEAD and origin/rel', false);
    commit(plain);
    origin('main');
    fs.mkdirSync(path.join(DT(d), 'x'));
    git(d, 'rm', '-q', '--', 'docs/devteam/package.json');
    fs.mkdirSync(path.join(DT(d), 'package.json'));
    fs.writeFileSync(path.join(DT(d), 'package.json', 'x'), 'x\n');
    commit(plain);
    origin('main');
    judge('a folder for the pin', false);
    judge('a git that fails', false, { ...env, PATH: tmp });
    // origin/main without settings.md, origin/HEAD a plain ref to a commit with them: committedPin reads the branch its
    // own way, so plainPin never answers from origin/HEAD's text alone
    git(d, 'rm', '-rq', '--', 'docs/devteam/package.json');
    commit(plain);
    origin('keep');
    git(d, 'rm', '-q', '--', 'docs/devteam/project/settings.md');
    git(d, 'commit', '-qm', 'no settings');
    origin('main');
    git(d, 'symbolic-ref', '-d', 'refs/remotes/origin/HEAD');
    git(d, 'update-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/keep');
    fs.writeFileSync(sf, plain);
    judge('origin/main with no settings.md, a plain origin/HEAD with them', false);
    git(d, 'update-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
    judge('settings.md committed at neither origin/HEAD nor origin/main', false);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("L9e: a takeover knows a stuck scheduled-checks run by either script name, in any of this repo's checkouts or installs, and no process that isn't one", { skip: skip || (process.platform !== 'linux' && 'reads /proc'), timeout: 60000 }, async () => {
  const d = findDecl(fs.readFileSync(path.join(TREE, SCRIPTS, 'lib', 'chores.mjs'), 'utf8'), 'recurringLock');
  const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
  const processInfo = (pid) => { try { return { args: fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean) }; } catch { return null; } };
  const recurringRegistry = { git: (a, o) => { const r = spawnSync('git', a, { ...o, env: { ...env0, HOME }, encoding: 'utf8' }); return { ok: r.status === 0, out: r.stdout }; } };
  // a repo, its worktree, an install in its .kit, and another repo: each entry a script that only stays up
  const base = path.join(tmp, 'runner'), M = path.join(base, 'main'), W = path.join(base, 'wt'), O = path.join(base, 'other');
  const put = (f) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'setInterval(() => {}, 1000);\n'); return f; };
  for (const r of [M, O]) { for (const s of ['devteam.mjs', 'cli.mjs', 'x.mjs']) put(path.join(r, SCRIPTS, s)); git(r, 'init', '-q', '-b', 'main'); git(r, 'add', '-A'); git(r, 'commit', '-qm', 'c'); }
  git(M, 'worktree', 'add', '-q', W, '-b', 'w');
  const inKit = (v) => put(path.join(M, 'docs/devteam/.kit', folderOf(v), 'node_modules', ...NAME.split('/'), SCRIPTS, 'cli.mjs'));
  const [k1, k2] = [inKit('1.0.0'), inKit('1.0.1')];
  const loose = put(path.join(base, 'loose', 'devteam.mjs'));
  const RUN = ['recurring', 'run', '--due'];
  const at = (r, s) => path.join(r, SCRIPTS, s);
  const cases = [
    ...['devteam.mjs', 'cli.mjs'].flatMap((s) => [
      [true, `main's ${s}`, M, [at(M, s), ...RUN]],
      [true, `main's ${s} by a relative path`, M, [`${SCRIPTS}/${s}`, ...RUN]],
      [true, `main's ${s} with node flags`, M, ['--no-deprecation', at(M, s), ...RUN]],
      [true, `a worktree's ${s}`, W, [at(W, s), ...RUN]],
      [false, `another project's ${s}`, O, [at(O, s), ...RUN]],
      [false, `another project's ${s} by a relative path`, O, [`${SCRIPTS}/${s}`, ...RUN]],
      [false, `main's ${s} running a draft`, M, [at(M, s), 'recurring', 'run', '--draft', 'x']],
      [false, `main's ${s} running a draft after --due`, M, [at(M, s), ...RUN, '--draft', 'x']],
      [false, `main's ${s} running another command`, M, [at(M, s), 'dashboard']],
      [false, `another script handed main's ${s} as an argument`, M, [at(M, 'x.mjs'), 'say', at(M, s), 'recurring', 'due']],
    ]),
    [true, "main's install of another version", M, [k1, ...RUN]],
    [false, 'another script of main\'s', M, [at(M, 'x.mjs'), ...RUN]],
    [false, 'a devteam.mjs in no checkout', M, [loose, ...RUN]],
    [false, "a cli.mjs in a folder beside main's .kit", M, [put(path.join(M, 'docs/devteam/.kit-old', SCRIPTS, 'cli.mjs')), ...RUN]],
  ];
  // an install outside the repo (the hub's, an image's) knows its own runner by itself alone, and no other version
  const hubAt = (v) => put(path.join(base, 'hub', v, 'node_modules', ...NAME.split('/'), SCRIPTS, 'cli.mjs'));
  const [h1, h2] = [hubAt('1.0.0'), hubAt('1.0.1')];
  const selves = [[true, "the asking install itself, outside the repo", M, [h1, ...RUN]], [false, "another version of that install", M, [h2, ...RUN]]];
  const kids = [];
  try {
    for (const [entry, list] of [[at(M, 'cli.mjs'), cases], [k2, cases], [h1, selves]]) {
      const lock = new Function('processInfo', 'realPath', 'mainRoot', 'ENTRY', 'recurringRegistry', 'fs', 'path', `${d.text.replace(/^export /, '')}\nreturn recurringLock;`)(processInfo, real, M, entry, recurringRegistry, fs, path);
      for (const [want, what, cwd, args] of list) {
        const p = spawn(process.execPath, args, { cwd, stdio: 'ignore', env: { PATH: process.env.PATH, HOME } });
        kids.push(p);
        await until(() => (processInfo(p.pid)?.args ?? []).length === args.length + 1, `${what} up`, 20000);
        assert.equal(lock.isRunner(p.pid), want, `${what}, asked by ${rel(entry)}: ${want ? 'the runner' : 'not the runner'}`);
        p.kill('SIGKILL');
        await exited(p);
      }
    }
  } finally { for (const p of kids) p.kill('SIGKILL'); fs.rmSync(base, { recursive: true, force: true }); }
});

test("L9f: the machine operator's DEVTEAM_KIT names main's launcher for an install (main's .kit, the hub's, an image's) run in a project, else the devteam.mjs beside the kit that runs, never a cli.mjs", { skip }, () => {
  const d = findDecl(fs.readFileSync(path.join(TREE, SCRIPTS, 'lib', 'hub', 'operator.mjs'), 'utf8'), 'operatorStart');
  const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
  const started = (entry, mainRoot) => {
    let line = null;
    const deps = {
      ENTRY: entry, mainRoot, fs, path, os, realOrSelf: real, kitAt: launcher, kitDir: path.resolve(path.dirname(entry), '..'),
      onBox: () => false, operatorDir: () => path.join(tmp, 'operator'), operatorSession: () => 'op', sessionMarkerPrefix: () => '', withLock: (_f, g) => g(), operatorSeat: () => ({ pane: null }),
      sh: (_c, a) => (a[0] === 'new-session' ? '%1' : 'tmux 3'), tmux: () => true, tmuxAsk: () => ({ ok: false, none: true }), tmuxServerEnv: () => ({}), tmuxServerPid: () => '1', writeJson: () => {}, operatorStartFile: () => path.join(tmp, 'operator-start.json'),
      readText: () => '', shq: (s) => `'${s}'`, typeLine: (_p, l) => { line = l; return true; }, loadSettings: () => ({ agent_command: 'agent' }), OPERATOR_WINDOW: 'operator', OPERATOR_MARK: '@m', OPERATOR_OPENING: 'go',
    };
    const r = new Function(...Object.keys(deps), `${d.text.replace(/^export /, '')}\nreturn operatorStart;`)(...Object.values(deps))();
    assert.equal(r.started, true, r.say);
    return /DEVTEAM_KIT='([^']*)'/.exec(line)?.[1];
  };
  assert.equal(started(path.join(tmp, inst('1.0.0')), PROJ), launcher(PROJ), "main's install: main's launcher, which follows main's pin");
  assert.equal(started(path.join(PROJ, SCRIPTS, 'cli.mjs'), PROJ), launcher(PROJ), "main's cli.mjs: the launcher beside it");
  // an install reached through a link (an image's /opt/devteam to its node_modules): known by where it really is
  const pkg = path.join(tmp, inst('1.0.0'), '..', '..', '..', '..');
  fs.mkdirSync(path.join(pkg, SCRIPTS), { recursive: true });
  if (!fs.existsSync(path.join(pkg, SCRIPTS, 'cli.mjs'))) fs.writeFileSync(path.join(pkg, SCRIPTS, 'cli.mjs'), '');
  const link = path.join(tmp, 'kitlink');
  fs.rmSync(link, { force: true });
  fs.symlinkSync(pkg, link);
  assert.ok(!link.split(path.sep).includes('node_modules') && real(link).split(path.sep).includes('node_modules'), 'the link hides the install');
  assert.equal(started(path.join(link, SCRIPTS, 'cli.mjs'), PROJ), launcher(PROJ), "main's install by a link: main's launcher");
  assert.equal(started(path.join(LOOSE, SCRIPTS, 'cli.mjs'), LOOSE), launcher(LOOSE), 'a kit in no repo: the launcher beside it');
  const hub = path.join(tmp, 'hubhome', '.devteam', 'hub', '1.0.1', 'node_modules', NAME, SCRIPTS, 'cli.mjs');
  assert.equal(started(hub, PROJ), launcher(PROJ), "the hub's install, run in a project: main's launcher");
  assert.equal(started(hub, LOOSE), path.join(path.dirname(hub), 'devteam.mjs'), "the hub's install, run where there is no project: the launcher beside it");
  const bare = path.join(tmp, 'noscript');
  fs.mkdirSync(path.join(DT(bare), 'project'), { recursive: true });
  assert.equal(started(hub, bare), path.join(path.dirname(hub), 'devteam.mjs'), "the hub's install, run in a project with no devteam.mjs: the launcher beside it");
  assert.equal(started(path.join(WT, SCRIPTS, 'cli.mjs'), PROJ), launcher(WT), "a worktree's cli.mjs: the launcher beside it, not main's");
});

test('L9g: the recorder notes every kit entry a process starts or loads, one that is missing or fails to parse included', () => {
  const k = path.join(tmp, 'rec', SCRIPTS);
  fs.mkdirSync(k, { recursive: true });
  fs.writeFileSync(path.join(k, 'cli.mjs'), 'export const x = ;\n');
  fs.writeFileSync(path.join(k, 'devteam.mjs'), "await import(new URL('./cli.mjs', import.meta.url).href);\n");
  const traced = (script) => {
    const file = path.join(tmp, `trace-${++n}`);
    const r = spawnSync(process.execPath, [script], { env: { PATH: process.env.PATH, HOME, NODE_OPTIONS: `--require ${DEPTH}`, L_TRACE: file }, encoding: 'utf8', timeout: 30000 });
    return { r, lines: readTrace(file) };
  };
  const gone = path.join(tmp, 'rec', 'gone', SCRIPTS, 'cli.mjs');
  let { r, lines } = traced(gone);
  assert.notEqual(r.status, 0, 'a missing entry fails');
  assert.deepEqual(lines.map((l) => l.script), [gone], 'a missing entry that was started is noted');
  ({ r, lines } = traced(path.join(k, 'devteam.mjs')));
  assert.match(r.stderr, /SyntaxError/, 'the kit fails to parse');
  assert.deepEqual(lines.map((l) => l.script), [path.join(k, 'devteam.mjs'), path.join(k, 'cli.mjs')], 'the launcher and the kit it failed to load are both noted');
  assert.equal(new Set(lines.map((l) => l.pid)).size, 1, 'in one process');
});

test("L9h: a kit the launcher can't read is refused in its own words, exit 1, and nothing runs", { skip: skip || (process.getuid?.() === 0 ? 'root reads any file' : false) }, () => {
  const cli = path.join(KITF, SCRIPTS, 'cli.mjs');
  const mode = fs.statSync(cli).mode;
  try {
    fs.chmodSync(cli, 0o000);
    const r = spawnSync(process.execPath, [launcher(KITF), 'help'], { cwd: KITF, env: { PATH: `${NOBIN}${path.delimiter}${process.env.PATH}`, HOME, DEVTEAM_HUB_PORT: String(hubPort) }, encoding: 'utf8', timeout: 30000 });
    assert.equal(r.status, 1, `exit 1: ${r.stderr}`);
    assert.match(r.stderr, new RegExp(`can't read ${cli.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: EACCES`), `the launcher's own words: ${r.stderr}`);
  } finally { fs.chmodSync(cli, mode); }
});

// ---- the hand-over under the launcher (kit-1124, kit-1748): kitHandOver as the tree has it, judged in the process
// main's launcher runs `dashboard` in, whose parent is the loop's or the pane's own. The install's cli.mjs is a harness: it takes the tree's kitHandOver out of
// lib/hub/image.mjs (findDecl, the split's own reading), runs it with mainRoot = PROJ, and writes what it says.
// A stand-in tmux (first on PATH) answers display-message with the pid the test gave it, and respawn-pane by
// hanging that pid up and starting the pane's command again; every call is noted. Never the box's tmux.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function until(f, what, ms = 60000) { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await sleep(100); } }
const TMUXBIN = path.join(tmp, 'tmuxbin');
fs.mkdirSync(TMUXBIN);
fs.writeFileSync(path.join(TMUXBIN, 'tmux'), `#!/usr/bin/env node
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const dir = process.env.L_TMUX_DIR, a = process.argv.slice(2);
if (!dir) { process.stderr.write('no server running\\n'); process.exit(1); }
fs.appendFileSync(path.join(dir, 'calls'), JSON.stringify(a) + '\\n');
const pidFile = path.join(dir, 'pane.pid');
const end = Date.now() + 5000;
const pid = () => { for (;;) { try { const t = fs.readFileSync(pidFile, 'utf8').trim(); if (t) return Number(t); } catch {} if (Date.now() > end) return 0; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); } };
if (a[0] === 'display-message' && a.includes('#{pane_pid}')) { process.stdout.write(pid() + '\\n'); process.exit(0); }
if (a[0] === 'respawn-pane' && a.includes('-k')) {
  const old = pid();
  try { process.kill(old, 'SIGHUP'); } catch {}
  const c = JSON.parse(fs.readFileSync(path.join(dir, 'pane.json'), 'utf8'));
  const p = spawn(c.argv[0], c.argv.slice(1), { cwd: c.cwd, env: { ...c.env, DEVTEAM_MEMORY_RECORD: 'off' }, detached: true, stdio: 'ignore' });
  fs.writeFileSync(pidFile, String(p.pid));
  fs.appendFileSync(path.join(dir, 'panes'), p.pid + '\\n');
  p.unref();
  process.exit(0);
}
process.stderr.write('no server running\\n');
process.exit(1);
`, { mode: 0o755 });
const OVERLAY_LIB = path.join(root, 'test', 'split', 'lib', 'overlay.mjs');
const HARNESS = `#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const { findDecl } = await import(pathToFileURL(process.env.L_HO_OVERLAY).href);
const d = findDecl(fs.readFileSync(process.env.L_HO_IMAGE, 'utf8'), 'kitHandOver');
const kitHandOver = new Function('execFileSync', 'fs', 'path', 'mainRoot', d.text.replace(/^export /, '') + '\\nreturn kitHandOver;')(execFileSync, fs, path, process.env.L_HO_MAIN);
fs.writeFileSync(process.env.L_HO_OUT, JSON.stringify({ answer: { argv: process.argv.slice(2), said: kitHandOver() }, pid: process.pid, ppid: process.ppid }));
`;
// main pins 1.0.0, its verified install current, the install's cli.mjs the harness
async function withHarness(f) {
  try {
    pin(PROJ, '1.0.0');
    const cliFile = install(PROJ, '1.0.0');
    current(PROJ, folderOf('1.0.0'));
    fs.writeFileSync(cliFile, HARNESS);
    return await f();
  } finally { unpin(PROJ); }
}
let ho = 0;
// the env a hand-over case runs in; out: the harness's answer
function hoEnv(extra = {}) {
  const out = path.join(tmp, `handover-${++ho}.json`);
  const dir = path.join(tmp, `tmux-${ho}`);
  fs.mkdirSync(dir);
  const env = { PATH: `${TMUXBIN}${path.delimiter}${NOBIN}${path.delimiter}${process.env.PATH}`, HOME, DEVTEAM_HUB_PORT: String(hubPort), L_TMUX_DIR: dir, L_HO_OVERLAY: OVERLAY_LIB, L_HO_IMAGE: path.join(TREE, SCRIPTS, 'lib', 'hub', 'image.mjs'), L_HO_MAIN: PROJ, L_HO_OUT: out, ...extra };
  const who = () => { try { return JSON.parse(fs.readFileSync(out, 'utf8')); } catch { return null; } };
  const said = () => who()?.answer ?? null;
  const calls = () => { try { return fs.readFileSync(path.join(dir, 'calls'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  return { env, dir, who, said, calls };
}
// a process's exit status, or null (and the process killed) past ms
const exited = (p, ms = 30000) => new Promise((resolve) => { if (p.exitCode !== null || p.signalCode !== null) return resolve(p.exitCode); const k = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} resolve(null); }, ms); p.on('exit', (c) => { clearTimeout(k); resolve(c); }); });
const PANE = { TMUX: '/nonexistent/kit-1124,1,0', TMUX_PANE: '%42' };

test('L6a: the box\'s loop around main\'s launcher, as the box\'s image runs it (node docs/devteam/scripts/devteam.mjs dashboard, relative, from main): the dashboard\'s parent is the loop, so it exits to hand over', { skip, timeout: 60000 }, async () => {
  await withHarness(() => {
    const h = hoEnv();
    const stop = path.join(h.dir, 'stop');
    // the box's loop (cloud/Dockerfile): the launcher by its path relative to main's root, its cwd
    const r = spawnSync('sh', ['-c', `while [ ! -e '${stop}' ]; do '${process.execPath}' ${SCRIPTS}/devteam.mjs dashboard --port 1; touch '${stop}'; done`], { cwd: PROJ, env: { ...h.env, DEVTEAM_MEMORY_RECORD: 'off' }, encoding: 'utf8', timeout: 30000 });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(h.said(), { argv: ['dashboard', '--port', '1'], said: { how: 'exit' } }, 'under the loop: exit, for the loop to start the launcher again');
    assert.equal(h.who().ppid, r.pid, "the dashboard's real parent is the loop's shell, with no process between");
  });
});

test('L6b: main\'s launcher as its own tmux pane\'s process: the dashboard it runs respawns that pane', { skip, timeout: 60000 }, async () => {
  await withHarness(async () => {
    const h = hoEnv(PANE);
    const p = spawn(process.execPath, [launcher(PROJ), 'dashboard'], { cwd: PROJ, env: { ...h.env, DEVTEAM_MEMORY_RECORD: 'off' }, stdio: 'ignore' });
    fs.writeFileSync(path.join(h.dir, 'pane.pid'), String(p.pid));
    assert.equal(await exited(p), 0);
    assert.deepEqual(h.said()?.said, { how: 'respawn', pane: '%42' }, 'the pane whose process is the launcher is respawned');
    assert.equal(h.who().pid, p.pid, 'the dashboard is the pane\'s own process');
    assert.ok(h.calls().some((c) => c[0] === 'display-message' && c.includes('%42')), 'it asked the stand-in tmux for the pane\'s pid');
  });
});

test('L6c: a shell running main\'s launcher as a tmux pane\'s process (sh -c \'… dashboard; …\'): the dashboard respawns that pane', { skip, timeout: 60000 }, async () => {
  await withHarness(async () => {
    const h = hoEnv(PANE);
    const p = spawn('sh', ['-c', `'${process.execPath}' '${launcher(PROJ)}' dashboard; true`], { cwd: PROJ, env: { ...h.env, DEVTEAM_MEMORY_RECORD: 'off' }, stdio: 'ignore' });
    fs.writeFileSync(path.join(h.dir, 'pane.pid'), String(p.pid));
    assert.equal(await exited(p), 0);
    assert.deepEqual(h.said()?.said, { how: 'respawn', pane: '%42' }, 'the pane whose process is the shell running the launcher is respawned');
    assert.equal(h.who().ppid, p.pid, "the dashboard's real parent is the pane's shell");
  });
});

test('L6d: main\'s launcher with neither a loop nor its own pane around it: the dashboard stays; a pane whose process is another is never respawned', { skip, timeout: 60000 }, async () => {
  await withHarness(async () => {
    for (const extra of [{}, PANE]) {
      const h = hoEnv(extra);
      // a pane whose process is this test, not the launcher
      fs.writeFileSync(path.join(h.dir, 'pane.pid'), String(process.pid));
      const r = spawnSync(process.execPath, [launcher(PROJ), 'dashboard'], { cwd: PROJ, env: { ...h.env, DEVTEAM_MEMORY_RECORD: 'off' }, encoding: 'utf8', timeout: 30000 });
      assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(h.said()?.said, { how: 'stay', why: 'no while loop runs it and it is not its own tmux pane' }, `${extra.TMUX ? 'in another\'s pane' : 'no pane'}: stay, in the source's words`);
      assert.ok(!h.calls().some((c) => c[0] === 'respawn-pane'), 'no pane respawned');
    }
  });
});

test('L6e: a dashboard is judged the same whichever way it was started: by main\'s install itself under a loop, or by a worktree\'s launcher under a loop and under neither', { skip, timeout: 60000 }, async () => {
  await withHarness(async () => {
    const cliFile = path.join(kitOf(PROJ), folderOf('1.0.0'), 'node_modules', ...NAME.split('/'), SCRIPTS, 'cli.mjs');
    for (const [what, script, cwd] of [["main's install", cliFile, PROJ], ["a worktree's launcher", launcher(WT), WT]]) {
      const h = hoEnv();
      const stop = path.join(h.dir, 'stop');
      const r = spawnSync('sh', ['-c', `while [ ! -e '${stop}' ]; do '${process.execPath}' '${script}' dashboard; touch '${stop}'; done`], { cwd, env: { ...h.env, DEVTEAM_MEMORY_RECORD: 'off' }, encoding: 'utf8', timeout: 30000 });
      assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(h.said()?.said, { how: 'exit' }, `${what} under the loop: exit`);
    }
    const h2 = hoEnv();
    const r2 = spawnSync(process.execPath, [launcher(WT), 'dashboard'], { cwd: WT, env: { ...h2.env, DEVTEAM_MEMORY_RECORD: 'off' }, encoding: 'utf8', timeout: 30000 });
    assert.equal(r2.status, 0, r2.stderr);
    assert.deepEqual(h2.said()?.said, { how: 'stay', why: 'no while loop runs it and it is not its own tmux pane' }, "a worktree's launcher under neither: stay");
  });
});

test('L6f: HUP and TERM sent to the launcher\'s pid reach the kit it runs, whose exit status is the launcher\'s', { skip, timeout: 60000 }, async () => {
  await withHarness(async () => {
    const cliFile = path.join(kitOf(PROJ), folderOf('1.0.0'), 'node_modules', ...NAME.split('/'), SCRIPTS, 'cli.mjs');
    const got = path.join(tmp, 'signals');
    fs.writeFileSync(cliFile, `#!/usr/bin/env node
import fs from 'node:fs';
const f = process.env.L_SIG;
const seen = [];
for (const s of ['SIGHUP', 'SIGTERM']) process.on(s, () => { seen.push(s); fs.appendFileSync(f, s + '\\n'); if (seen.length === 2) process.exit(7); });
fs.appendFileSync(f, 'ready ' + process.pid + '\\n');
setInterval(() => {}, 1000);
`);
    // its own process group, ended whole at the end: the kit too, even one that started late
    const p = spawn(process.execPath, [launcher(PROJ), 'dashboard'], { cwd: PROJ, env: { ...hoEnv().env, L_SIG: got, DEVTEAM_MEMORY_RECORD: 'off' }, stdio: 'ignore', detached: true });
    const lines = () => { try { return fs.readFileSync(got, 'utf8').split('\n').filter(Boolean).map((l) => l.replace(/^ready \d+$/, 'ready')); } catch { return []; } };
    const kitPid = () => { try { return Number(/^ready (\d+)$/m.exec(fs.readFileSync(got, 'utf8'))?.[1]) || 0; } catch { return 0; } };
    try {
      await until(() => lines().includes('ready'), 'the kit started', 20000);
      assert.equal(kitPid(), p.pid, 'the kit is the launcher\'s own process');
      p.kill('SIGHUP');
      await until(() => lines().includes('SIGHUP'), 'HUP reached the kit', 10000);
      p.kill('SIGTERM');
      assert.equal(await exited(p), 7, 'the launcher exits with the kit\'s status');
      assert.deepEqual(lines(), ['ready', 'SIGHUP', 'SIGTERM']);
    } finally { try { process.kill(-p.pid, 'SIGKILL'); } catch {} if (kitPid()) try { process.kill(kitPid(), 'SIGKILL'); } catch {} }
  });
});

// ---- end to end (done-when 2): a real dashboard, main's install, started through main's launcher as a stand-in
// tmux pane's process; main's pin moves to 1.0.1 and current switches to its install: the dashboard restarts by
// respawning its pane, and the launcher the pane runs again starts the 1.0.1 install.
// read from the tree's lib/package.mjs when first used, so a moved declaration fails only the cases that need it
let pinPairOf = null;
const packagePinPair = (pin) => (pinPairOf ??= (() => { const d = findDecl(fs.readFileSync(path.join(TREE, SCRIPTS, 'lib', 'package.mjs'), 'utf8'), 'packagePinPair'); return vm.runInContext(`${d.text.replace(/^export /, '')}\npackagePinPair`, vm.createContext({})); })())(pin);
// an install packageStatus counts verified: its folder holds the pair main's pin would be
function realInstall(v) {
  const cliFile = install(PROJ, v);
  const pair = packagePinPair({ name: NAME, version: v, integrity: integrityOf(v), resolved: `https://registry.npmjs.org/${NAME}/-/devteam-${v}.tgz`, layout: 2 });
  for (const [f, t] of Object.entries(pair)) fs.writeFileSync(path.join(kitOf(PROJ), folderOf(v), f), t);
  return cliFile;
}
const dashLog = () => { try { return fs.readFileSync(path.join(PROJ, 'docs/devteam/run/dashboard.log'), 'utf8'); } catch { return ''; } };
const childrenOf = (pid) => { try { return fs.readFileSync(`/proc/${pid}/task/${pid}/children`, 'utf8').trim().split(/\s+/).filter(Boolean).map(Number); } catch { return []; } };

test('L7: end to end: a dashboard started through main\'s launcher in a tmux pane restarts once current switches to main\'s new pin, into that install', { skip: skip || (process.platform !== 'linux' && 'reads /proc'), timeout: 180000 }, async (t) => {
  const h = hoEnv(PANE);
  const port = await freePort();
  const base = await freePort();
  const env = { ...h.env, DEVTEAM_PORT_BASE: String(base), DEVTEAM_KIT_WATCH_MS: '300', TMUX_TMPDIR: h.dir };
  const pane = { argv: [process.execPath, launcher(PROJ), 'dashboard', '--port', String(port)], cwd: PROJ, env };
  fs.writeFileSync(path.join(h.dir, 'pane.json'), JSON.stringify(pane));
  const from = dashLog().length;
  const log = () => dashLog().slice(from);
  const panes = () => { try { return fs.readFileSync(path.join(h.dir, 'panes'), 'utf8').split('\n').filter(Boolean).map(Number); } catch { return []; } };
  let first = null;
  t.after(async () => { for (const pid of [first?.pid, ...panes()].filter(Boolean)) { try { process.kill(-pid, 'SIGKILL'); } catch {} } await sleep(300); unpin(PROJ); });
  pin(PROJ, '1.0.0');
  realInstall('1.0.0');
  current(PROJ, folderOf('1.0.0'));
  first = spawn(pane.argv[0], pane.argv.slice(1), { cwd: pane.cwd, env: { ...pane.env, DEVTEAM_MEMORY_RECORD: 'off' }, detached: true, stdio: 'ignore' });
  fs.writeFileSync(path.join(h.dir, 'pane.pid'), String(first.pid));
  await until(() => / started on http/.test(log()), 'the dashboard started', 45000);
  assert.equal(runningEntry(first.pid), path.join(fs.realpathSync(kitOf(PROJ)), folderOf('1.0.0'), 'node_modules', ...NAME.split('/'), SCRIPTS, 'cli.mjs'), 'the pane\'s launcher runs the 1.0.0 install');
  await sleep(1500);
  // main moves to 1.0.1 (the watcher's own install fails: npm is not in this test), then its install lands and current switches
  pin(PROJ, '1.0.1');
  realInstall('1.0.1');
  current(PROJ, folderOf('1.0.1'));
  await until(() => /restarting: |restart it to run them/.test(log()), 'the watch acting on the switch', 30000);
  assert.doesNotMatch(log(), /restart it to run them/, `it never says it stays; its log:\n${log().slice(-1500)}`);
  await until(() => /restarting: [^\n]*docs\/devteam\/\.kit\/current switched to 1\.0\.1-/.test(log()), 'the restarting line naming the switch', 15000);
  await until(() => panes().length >= 1, 'the pane was respawned', 15000);
  const again = panes()[0];
  await until(() => runningEntry(again)?.includes(folderOf('1.0.1')), "the respawned pane's launcher runs the 1.0.1 install", 30000);
  await until(() => (log().match(/ started on http/g) ?? []).length >= 2, 'the restarted dashboard started', 30000);
  assert.ok(h.calls().some((c) => c[0] === 'respawn-pane' && c.includes('%42')), 'it respawned its own pane');
});

// ---- end to end (done-when 3): a revert of R's sync, pulled, under the box's loop. A real dashboard on main's
// 1.0.0 install, started by main's launcher under `sh -c 'while …'` (no DEVTEAM_DASHBOARD_RESTART); main then
// pins layout 1 and its devteam.mjs is the single file again (a stand-in that notes its run and stays up). The
// dashboard sees main's devteam.mjs change (guard's kitPrint), judges the launcher under the loop (kitHandOver)
// and exits; the loop starts main's devteam.mjs, now the single file.
test('L8: end to end: a pulled revert of R\'s sync restarts a dashboard on main\'s install, run by main\'s launcher under the box\'s loop, into main\'s single file', { skip: skip || (process.platform !== 'linux' && 'reads /proc'), timeout: 180000 }, async (t) => {
  const h = hoEnv();
  const port = await freePort();
  const base = await freePort();
  const single = path.join(h.dir, 'single');
  const env = { ...h.env, DEVTEAM_PORT_BASE: String(base), DEVTEAM_KIT_WATCH_MS: '300', TMUX_TMPDIR: h.dir, L_SINGLE: single };
  const main = launcher(PROJ), was = fs.readFileSync(main);
  const from = dashLog().length;
  const log = () => dashLog().slice(from);
  const stop = path.join(h.dir, 'stop');
  let loop = null;
  t.after(async () => {
    fs.writeFileSync(stop, '');
    if (loop) { try { process.kill(-loop.pid, 'SIGKILL'); } catch {} }
    await sleep(300);
    fs.writeFileSync(main, was);
    if (gitq(PROJ, 'diff', '--quiet', '--', `${SCRIPTS}/devteam.mjs`).status === 1) git(PROJ, 'commit', '-qm', 'the launcher again', '--', `${SCRIPTS}/devteam.mjs`);
    unpin(PROJ);
  });
  pin(PROJ, '1.0.0');
  realInstall('1.0.0');
  current(PROJ, folderOf('1.0.0'));
  loop = spawn('sh', ['-c', `while [ ! -e '${stop}' ] && kill -0 ${process.pid} 2>/dev/null; do '${process.execPath}' '${main}' dashboard --port ${port}; sleep 1; done`], { cwd: PROJ, env: { ...env, DEVTEAM_MEMORY_RECORD: 'off' }, detached: true, stdio: 'ignore' });
  await until(() => / started on http/.test(log()), 'the dashboard started', 45000);
  assert.equal(runningEntry(childrenOf(loop.pid)[0]), path.join(fs.realpathSync(kitOf(PROJ)), folderOf('1.0.0'), 'node_modules', ...NAME.split('/'), SCRIPTS, 'cli.mjs'), 'under the loop, main\'s launcher runs the 1.0.0 install');
  await sleep(1500);
  // the revert, pulled: main pins layout 1, and its devteam.mjs is the single file
  pinFiles(PROJ, '1.0.0', 1);
  fs.writeFileSync(main, `#!/usr/bin/env node
// the single file, as a revert of R's sync brings it back: it notes its run and serves on
import fs from 'node:fs';
fs.appendFileSync(process.env.L_SINGLE, process.argv.slice(2).join(' ') + '\\n');
setInterval(() => {}, 1000);
`);
  git(PROJ, 'add', '--', ...PAIR, `${SCRIPTS}/devteam.mjs`);
  git(PROJ, 'commit', '-qm', 'revert the sync: layout 1, the single file');
  await until(() => /restarting: |restart it to run them/.test(log()), 'the watch acting on the revert', 30000);
  assert.doesNotMatch(log(), /restart it to run them/, `it never says it stays; its log:\n${log().slice(-1500)}`);
  assert.match(log(), /restarting: kit files changed \([^)]*scripts\/devteam\.mjs\)/, 'the restart names main\'s devteam.mjs');
  await until(() => { try { return fs.readFileSync(single, 'utf8').includes(`dashboard --port ${port}`); } catch { return false; } }, 'the loop started main\'s single file', 30000);
});
