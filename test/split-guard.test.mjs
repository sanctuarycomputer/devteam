// The guard and the kit watch in the tree (kit-892; cutover-tree@1, kit-package@1 "The guard"). The kit's
// tree is generated once at this checkout's HEAD with the real overlay, then copied into fixture repos:
//   PROJ  a project (the tree's init, committed), its docs/devteam/scripts/devteam.mjs a test launcher that
//         stands in for kit-966's: it notes each run in $GUARD_TRACE and runs the sibling cli.mjs with the
//         marker. After C0, main's lib/state.mjs prints "devteam-MAIN" in help (C1), so main's code shows in help.
//   KITF  no project/: the kit's own checkout, or a fixture.
// G1-G3 the guard runs main's kit for an older module, an unreadable file of main's, and retries a load error
// once; G4-G5 today's two conditions; G6-G8 the marker; G9-G11 the kit watch; G12-G16 sibling mode, the entry
// and the pin. Every command runs with a scratch HOME, its own ports and every other DEVTEAM_* unset. About
// 60-90 s; CI runs it.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tool = path.join(root, 'test', 'split', 'split.mjs');
const AREA = path.join(root, 'test', 'split', 'overlay', 'load-time');
const { rules, LIB, GUARD_PIN } = await import(pathToFileURL(path.join(AREA, 'rules.mjs')).href);
const env0 = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|TMUX)/.test(k)));
// bounds (kit-892, after the 2026-11-27 runaway): every spawnSync has a timeout; every dashboard stays in this
// process's group (never detached) and is killed when its test ends or this process exits; the test launcher
// refuses to nest (GUARD_DEPTH), so no guard bug can make the launcher and cli.mjs run each other.
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', env: env0, maxBuffer: 1 << 28, timeout: 300000, ...o });
const dashboards = new Set();
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'split-guard-')));
process.on('exit', () => { for (const p of dashboards) try { p.kill('SIGKILL'); } catch {} try { fs.chmodSync(path.join(tmp, 'proj', SCRIPTS, 'canvas.mjs'), 0o644); } catch {} fs.rmSync(tmp, { recursive: true, force: true }); });
const SCRIPTS = 'docs/devteam/scripts';
const sha = run('git', ['-C', root, 'rev-parse', 'HEAD']).stdout.trim();
const HOME = path.join(tmp, 'home');
fs.mkdirSync(HOME);
// a depth stop no code bug can pass (kit-966's bounds): every command's node processes load this first, through
// NODE_OPTIONS, which the launcher and the guard pass on; past 8 node processes deep it exits 97
const DEPTH = path.join(tmp, 'depth.cjs');
fs.writeFileSync(DEPTH, "const n = Number(process.env.K966_DEPTH || 0) + 1; process.env.K966_DEPTH = String(n); if (n > 8) { process.stderr.write(`depth stop: ${n} node processes deep\\n`); process.exit(97); }\n");
const NODE_OPTIONS = `--require ${DEPTH}`;
const gitq = (cwd, ...a) => run('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { env: { ...env0, HOME } });
const git = (cwd, ...a) => { const r = run('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { env: { ...env0, HOME } }); assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`); return r.stdout; };

// the test launcher (main's devteam.mjs in each fixture)
const LAUNCHER = `#!/usr/bin/env node
// a test launcher standing in for kit-966's: notes the run, refuses a target carrying the marker, runs cli.mjs
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, 'cli.mjs');
const trace = process.env.GUARD_TRACE;
const runs = trace && fs.existsSync(trace) ? fs.readFileSync(trace, 'utf8').split('\\n').filter((l) => l.startsWith('launcher')).length : 0;
if (trace) fs.appendFileSync(trace, \`launcher \${process.env.DEVTEAM_LAUNCHED ? 'marker-inherited' : 'clean'}\\n\`);
if (process.env.DEVTEAM_LAUNCHED) { process.stderr.write('launcher: a target carrying the marker\\n'); process.exit(99); }
const depth = Number(process.env.GUARD_DEPTH ?? 0);
if (depth >= 2) { process.stderr.write(\`launcher: nested \${depth} deep\\n\`); process.exit(98); }
// GUARD_HIDE: a module moved away for the first GUARD_HIDE_RUNS runs, as a pull caught halfway
// GUARD_STRAY: a process main's kit started (under a main that keeps DEVTEAM_LOAD_RETRY) failed to load and
// made the retry file; the command itself finished, exit 0
if (process.env.GUARD_STRAY && process.env.DEVTEAM_LOAD_RETRY) { fs.writeFileSync(process.env.DEVTEAM_LOAD_RETRY, ''); process.exit(0); }
const hide = process.env.GUARD_HIDE && runs < Number(process.env.GUARD_HIDE_RUNS ?? 1) ? path.join(here, process.env.GUARD_HIDE) : null;
if (hide) fs.renameSync(hide, hide + '.away');
const r = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], { stdio: 'inherit', timeout: 60000, env: { ...process.env, DEVTEAM_LAUNCHED: cli, GUARD_DEPTH: String(depth + 1) } });
if (hide) fs.renameSync(hide + '.away', hide);
process.exit(r.status ?? 1);
`;

// ---- the tree, and the fixtures ----
const TREE = path.join(tmp, 'tree');
const made = run(process.execPath, [tool, '--at', sha, '--out', TREE, '--json'], { cwd: tmp });
let J = {};
try { J = JSON.parse(made.stdout); } catch { /* G11 names it */ }
const PROJ = path.join(tmp, 'proj'), KITF = path.join(tmp, 'kitf');
const WT_OLD = path.join(tmp, 'wt-old'), WT_SAME = path.join(tmp, 'wt-same'), WT_EXTRA = path.join(tmp, 'wt-extra'), WTK = path.join(tmp, 'wt-kit');
const HELP = `${SCRIPTS}/lib/state.mjs`; // where the help text is
const WATCHED = `${SCRIPTS}/lib/help.mjs`; // a module the kit watch tests change
const mark = (dir, word) => { const f = path.join(dir, HELP); const t = fs.readFileSync(f, 'utf8'); assert.ok(t.includes('devteam <command>'), 'state.mjs holds "devteam <command>"'); fs.writeFileSync(f, t.replace('devteam <command>', `devteam-${word} <command>`)); };
const ports = { hub: 0, base: 0 };
const freePort = () => new Promise((resolve, reject) => { const v = net.createServer(); v.on('error', reject); v.listen(0, '127.0.0.1', () => { const { port } = v.address(); v.close(() => resolve(port)); }); });
let ready = false;
if (made.status === 0) {
  ports.hub = await freePort(); ports.base = await freePort();
  for (const d of [PROJ, KITF]) {
    fs.cpSync(TREE, d, { recursive: true });
    fs.writeFileSync(path.join(d, SCRIPTS, 'devteam.mjs'), LAUNCHER);
    git(d, 'init', '-q', '-b', 'main');
  }
  const i = run(process.execPath, [path.join(PROJ, SCRIPTS, 'cli.mjs'), 'init', '--name', 'guardp'], { cwd: PROJ, env: { PATH: process.env.PATH, HOME, DEVTEAM_HUB_PORT: String(ports.hub) } });
  assert.equal(i.status, 0, `the tree's init makes a project: ${i.stderr}`);
  for (const d of [PROJ, KITF]) { git(d, 'add', '-A'); git(d, 'commit', '-qm', 'C0'); }
  git(PROJ, 'worktree', 'add', '-q', WT_OLD, '-b', 'old');
  mark(PROJ, 'MAIN');
  git(PROJ, 'commit', '-qam', 'C1');
  git(PROJ, 'worktree', 'add', '-q', WT_SAME, '-b', 'same');
  git(PROJ, 'worktree', 'add', '-q', WT_EXTRA, '-b', 'extra');
  fs.writeFileSync(path.join(WT_EXTRA, SCRIPTS, 'lib', 'zz-extra.mjs'), 'export const zzExtra = 1;\n');
  git(KITF, 'worktree', 'add', '-q', WTK, '-b', 'k');
  mark(WTK, 'WT');
  ready = true;
}
const skip = ready ? false : `the tree was not made: ${made.stderr.slice(0, 300)}`;
// in the split tree, which holds what the package ships, the tool hands the checkout back (split.mjs): there
// is no split and no report to judge. The tests of the tool alone skip there, and are retired by name
// (test/split/ledger/retired/); every other test runs on the tree itself.
const SPLIT_TREE = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))?.devteam?.layout === 2; } catch { return false; } })() ? "the split tool's own test: it judges the split's report or an overlay rule on the single file's text, and a split tree (package.json devteam.layout 2), like the package, has nothing left to split" : false;
// a command: node <checkout>/docs/devteam/scripts/<script> args, in that checkout; the launcher's runs as lines
let n = 0;
function cli(checkout, args, extra = {}, script = 'cli.mjs') {
  const trace = path.join(tmp, `trace-${++n}`);
  const r = spawnSync(process.execPath, [path.join(checkout, SCRIPTS, script), ...args], { cwd: checkout, encoding: 'utf8', timeout: 60000, env: { PATH: process.env.PATH, HOME, NODE_OPTIONS, DEVTEAM_HUB_PORT: String(ports.hub), GUARD_TRACE: trace, ...extra } });
  let lines = [];
  try { lines = fs.readFileSync(trace, 'utf8').split('\n').filter(Boolean); } catch {}
  return { out: r.stdout ?? '', err: r.stderr ?? '', status: r.status, trace: lines };
}
const help = (checkout, extra) => cli(checkout, ['help'], extra);

test('G1: a worktree whose entry equals main\'s but one lib module is older runs main\'s code, through main\'s devteam.mjs', { skip }, () => {
  assert.ok(fs.readFileSync(path.join(WT_OLD, SCRIPTS, 'cli.mjs')).equals(fs.readFileSync(path.join(PROJ, SCRIPTS, 'cli.mjs'))), 'the entries are equal');
  const r = help(WT_OLD);
  assert.equal(r.status, 0, r.err);
  assert.deepEqual(r.trace, ['launcher clean'], 'main\'s devteam.mjs ran, once, with no marker inherited');
  assert.match(r.out, /devteam-MAIN <command>/, 'main\'s help text printed');
});

test('G2: a worktree equal to main, where one of main\'s files can\'t be read, runs main\'s kit (fail closed)', { skip: skip || (process.getuid?.() === 0 && 'root reads a 000 file') }, () => {
  const f = path.join(PROJ, SCRIPTS, 'canvas.mjs');
  fs.chmodSync(f, 0);
  try {
    const r = help(WT_SAME);
    assert.equal(r.status, 0, r.err);
    assert.deepEqual(r.trace, ['launcher clean'], 'main\'s devteam.mjs ran');
  } finally { fs.chmodSync(f, 0o644); }
});

test('G3: a load error on main\'s entry is retried once: a module missing on the first run, back on the second, prints main\'s help', { skip }, () => {
  const r = help(WT_OLD, { GUARD_HIDE: 'lib/base.mjs', GUARD_HIDE_RUNS: '1' });
  assert.deepEqual(r.trace, ['launcher clean', 'launcher clean'], 'main\'s kit ran twice');
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /devteam-MAIN <command>/);
  assert.doesNotMatch(r.err, /Cannot find module|ERR_MODULE_NOT_FOUND/, 'the first run\'s load error is not printed');
});

test('G3b: a load error that stays is retried once only, then printed, and the command fails', { skip }, () => {
  const r = help(WT_OLD, { GUARD_HIDE: 'lib/base.mjs', GUARD_HIDE_RUNS: '9' });
  assert.deepEqual(r.trace, ['launcher clean', 'launcher clean'], 'main\'s kit ran twice, no more');
  assert.notEqual(r.status, 0);
  assert.equal((r.err.match(/Cannot find module/g) ?? []).length, 1, `the load error printed once: ${r.err}`);
  assert.doesNotMatch(r.out, /devteam-(MAIN|WT)? ?<command>|devteam <command>/, 'no copy printed help');
});

test('G3c: the retry file alone, made by a process main\'s kit started, never re-runs a command that finished (exit 87 is needed too)', { skip }, () => {
  const r = help(WT_OLD, { GUARD_STRAY: '1' });
  assert.equal(r.status, 0, r.err);
  assert.deepEqual(r.trace, ['launcher clean'], 'main\'s kit ran once');
});

test('G4: in a checkout with no project/ (the kit\'s own, a fixture), a worktree runs its own code', { skip }, () => {
  const r = help(WTK);
  assert.equal(r.status, 0, r.err);
  assert.deepEqual(r.trace, [], 'main\'s devteam.mjs never ran');
  assert.match(r.out, /devteam-WT <command>/, 'the worktree\'s help text printed');
});

test('G5: with DEVTEAM_OWN_KIT set, a project\'s worktree with an older module runs its own code', { skip }, () => {
  const r = help(WT_OLD, { DEVTEAM_OWN_KIT: '1' });
  assert.equal(r.status, 0, r.err);
  assert.deepEqual(r.trace, []);
  assert.match(r.out, /devteam <command>/);
  assert.doesNotMatch(r.out, /devteam-MAIN/);
});

test('G6: main\'s cli.mjs itself never re-runs the launcher, even where main pins a package', { skip }, () => {
  const pin = path.join(PROJ, 'docs/devteam/package.json');
  for (const pinned of [false, true]) {
    if (pinned) fs.writeFileSync(pin, '{}\n');
    try {
      const r = help(PROJ);
      assert.equal(r.status, 0, r.err);
      assert.deepEqual(r.trace, [], pinned ? 'with main pinning a package' : 'in sibling mode');
      assert.match(r.out, /devteam-MAIN <command>/);
    } finally { fs.rmSync(pin, { force: true }); }
  }
});

// an install's shape (kit-install@1): docs/devteam/.kit/<version>-<hash>/node_modules/<name>/docs/devteam/, the
// package's name the one main's pin names; the kit as a package holds docs/devteam without project/ or .kit/
const NAME = '@sanctuarycomputer/devteam';
const PIN = JSON.stringify({ name: 'devteam-instance', private: true, dependencies: { [NAME]: '9.9.9' }, devteam: { layout: 2 } }, null, 2) + '\n';
const copyKit = (dir) => { const src = path.join(WT_OLD, 'docs/devteam'); fs.cpSync(src, path.join(dir, 'docs/devteam'), { recursive: true, filter: (f) => !['project', '.kit'].includes(path.relative(src, f).split(path.sep)[0]) }); };
// committed on main: the guard reads main's committed pin, as the install step does (d-20261201-132658439)
const pinned = (f) => {
  const pin = 'docs/devteam/package.json';
  fs.writeFileSync(path.join(PROJ, pin), PIN);
  git(PROJ, 'add', '--', pin);
  git(PROJ, 'commit', '-qm', 'pin');
  try { return f(); } finally { git(PROJ, 'rm', '-q', '--', pin); git(PROJ, 'commit', '-qm', 'unpin'); }
};

test('G7: main\'s install, at its exact real path in main\'s .kit/, runs its own code for every command; a worktree whose marker names main\'s cli.mjs does not', { skip }, () => {
  const kit = path.join(PROJ, 'docs/devteam/.kit');
  const inst = path.join(kit, '9.9.9-0123456789ab', 'node_modules', ...NAME.split('/'));
  copyKit(inst);
  mark(inst, 'INSTALL');
  try {
    pinned(() => {
      const marker = { DEVTEAM_LAUNCHED: path.join(inst, SCRIPTS, 'cli.mjs') };
      const r = help(inst, marker);
      assert.equal(r.status, 0, r.err);
      assert.deepEqual(r.trace, [], 'an install started by main\'s launcher: the launcher never re-ran');
      assert.match(r.out, /devteam-INSTALL <command>/);
      // a command that isn't help: the install is main's kit, not a copy inside main's checkout
      const w = cli(inst, ['whoami'], marker);
      assert.equal(w.status, 0, w.err);
      assert.doesNotMatch(w.err, /not its checkout's own/);
      assert.deepEqual(w.trace, [], 'whoami from the install: the launcher never re-ran');
    });
  } finally { fs.rmSync(kit, { recursive: true, force: true }); }
  // a worktree whose marker names main's cli.mjs: not that file, so ignored (fail closed)
  const w = help(WT_OLD, { DEVTEAM_LAUNCHED: path.join(PROJ, SCRIPTS, 'cli.mjs') });
  assert.equal(w.status, 0, w.err);
  assert.deepEqual(w.trace, ['launcher clean'], 'a worktree carrying main\'s cli.mjs as the marker: main\'s launcher ran');
  assert.match(w.out, /devteam-MAIN <command>/);
});

test('G7b: an install is matched by its exact real path: a copy one folder too deep, one under another package\'s name, or one reached through a symlink out of .kit/, is refused', { skip }, () => {
  const kit = path.join(PROJ, 'docs/devteam/.kit');
  const deep = path.join(kit, '9.9.9-0123456789ab', 'extra', 'node_modules', ...NAME.split('/'));
  const other = path.join(kit, '9.9.9-0123456789ab', 'node_modules', '@someone', 'devteam');
  copyKit(deep);
  copyKit(other);
  const esc = path.join(kit, '9.9.9-esc', 'node_modules', ...NAME.split('/'));
  fs.mkdirSync(path.dirname(esc), { recursive: true });
  fs.symlinkSync(WT_OLD, esc);
  try {
    pinned(() => {
      for (const [dir, what] of [[deep, 'a copy one folder too deep in .kit/'], [other, 'a copy under a package main doesn\'t pin']]) {
        const d = cli(dir, ['whoami'], { DEVTEAM_LAUNCHED: path.join(dir, SCRIPTS, 'cli.mjs') });
        assert.match(d.err, /not its checkout's own/, `${what}: not main's install, so a copy`);
        const h = help(dir, { DEVTEAM_LAUNCHED: path.join(dir, SCRIPTS, 'cli.mjs') });
        assert.equal(h.status, 0, h.err);
        assert.deepEqual(h.trace, ['launcher clean'], `${what}: main's launcher ran`);
      }
      // run through the symlink: the path as invoked is inside .kit/ at the install's shape, its real path is WT_OLD's
      const e = help(esc);
      assert.equal(e.status, 0, e.err);
      assert.deepEqual(e.trace, ['launcher clean'], 'a worktree reached through a symlink in .kit/: main\'s launcher ran');
      assert.match(e.out, /devteam-MAIN <command>/);
    });
  } finally { fs.rmSync(kit, { recursive: true, force: true }); }
});

test("G7o: main's pin is read at origin/<main_branch> first: an install whose name only origin/main's pin names (local main one commit behind) is main's install", { skip }, () => {
  const kit = path.join(PROJ, 'docs/devteam/.kit');
  const inst = path.join(kit, '9.9.9-0123456789ab', 'node_modules', ...NAME.split('/'));
  copyKit(inst);
  mark(inst, 'INSTALL');
  assert.equal(git(PROJ, 'symbolic-ref', '--short', 'HEAD').trim(), 'main', 'the fixture is on main');
  try {
    pinned(() => {
      git(PROJ, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
      git(PROJ, 'update-ref', 'refs/heads/main', 'HEAD~1');
      try {
        const w = cli(inst, ['whoami']);
        assert.doesNotMatch(w.err, /not its checkout's own/, "named by origin/main's pin: main's install");
        assert.equal(w.status, 0, w.err);
        assert.deepEqual(w.trace, [], 'the install alone');
      } finally { git(PROJ, 'update-ref', 'refs/heads/main', 'refs/remotes/origin/main'); git(PROJ, 'update-ref', '-d', 'refs/remotes/origin/main'); }
    });
  } finally { fs.rmSync(kit, { recursive: true, force: true }); }
});

test("G7r: main's pin unreadable (neither ref resolves): a file in main's .kit/ is refused with the launcher's fix, never the copy rule's git init", { skip }, () => {
  const kit = path.join(PROJ, 'docs/devteam/.kit');
  const inst = path.join(kit, '9.9.9-0123456789ab', 'node_modules', ...NAME.split('/'));
  copyKit(inst);
  mark(inst, 'INSTALL');
  const f = path.join(PROJ, 'docs/devteam/project/settings.md');
  const was = fs.readFileSync(f, 'utf8');
  assert.match(was, /^```json devteam\n\{\n/m, 'settings has its block');
  try {
    pinned(() => {
      fs.writeFileSync(f, was.replace(/^```json devteam\n\{\n/m, (m) => `${m}  "main_branch": "nope",\n`));
      const w = cli(inst, ['whoami']);
      assert.match(w.err, /can't read main's pin: neither origin\/nope nor nope resolves/, "the launcher's refusal");
      assert.doesNotMatch(w.err, /git init/, "not the copy rule's fix");
      assert.equal(w.status, 1);
      assert.deepEqual(w.trace, [], 'nothing ran');
    });
  } finally { fs.writeFileSync(f, was); fs.rmSync(kit, { recursive: true, force: true }); }
});

test("G7s: main's pin unreadable for a bad setting (a working main_branch \"a b\" with no origin/HEAD, or a working block that isn't JSON): a file in main's .kit/ is refused with the launcher's fix, never the copy rule's git init", { skip }, () => {
  const kit = path.join(PROJ, 'docs/devteam/.kit');
  const inst = path.join(kit, '9.9.9-0123456789ab', 'node_modules', ...NAME.split('/'));
  const f = path.join(PROJ, 'docs/devteam/project/settings.md');
  const was = fs.readFileSync(f, 'utf8');
  assert.match(was, /^```json devteam\n\{\n/m, 'settings has its block');
  try {
    copyKit(inst);
    mark(inst, 'INSTALL');
    pinned(() => {
      for (const [what, line, why] of [
        ['main_branch "a b"', '  "main_branch": "a b",\n', /can't read main's pin: main_branch in .*settings\.md is "a b", not a branch name/],
        ["a block that isn't JSON", '  nope,\n', /can't read main's pin: .*settings\.md's json devteam block is not valid JSON/],
      ]) {
        fs.writeFileSync(f, was.replace(/^```json devteam\n\{\n/m, (m) => `${m}${line}`));
        const w = cli(inst, ['whoami']);
        assert.match(w.err, why, `${what}: the launcher's refusal`);
        assert.doesNotMatch(w.err, /git init/, `${what}: not the copy rule's fix`);
        assert.equal(w.status, 1, `${what}: ${w.err}`);
        assert.deepEqual(w.trace, [], `${what}: nothing ran`);
      }
    });
  } finally { fs.writeFileSync(f, was); fs.rmSync(kit, { recursive: true, force: true }); }
});

test("G7p: an install is honoured only under the one package main's pin names by npm's rule: a pin with two dependencies, or one whose name breaks the rule, honours none, so the copy is refused", { skip }, () => {
  const kit = path.join(PROJ, 'docs/devteam/.kit');
  const pinFile = path.join(PROJ, 'docs/devteam/package.json');
  try {
    for (const [what, deps, name] of [
      ['two dependencies', { [NAME]: '9.9.9', 'left-pad': '1.3.0' }, NAME],
      ["a name npm's rule refuses", { '@SanctuaryComputer/devteam': '9.9.9' }, '@SanctuaryComputer/devteam'],
    ]) {
      const inst = path.join(kit, '9.9.9-0123456789ab', 'node_modules', ...name.split('/'));
      copyKit(inst);
      try {
        fs.writeFileSync(pinFile, JSON.stringify({ name: 'devteam-instance', private: true, dependencies: deps, devteam: { layout: 2 } }, null, 2) + '\n');
        git(PROJ, 'add', '--', 'docs/devteam/package.json');
        git(PROJ, 'commit', '-qm', `pin: ${what}`);
        const w = cli(inst, ['whoami'], { DEVTEAM_LAUNCHED: path.join(inst, SCRIPTS, 'cli.mjs') });
        assert.match(w.err, /not its checkout's own/, `${what}: no install is honoured, so a copy`);
        assert.equal(w.status, 1, `${what}: ${w.err}`);
      } finally {
        if (gitq(PROJ, 'ls-files', '--', 'docs/devteam/package.json').stdout.trim()) { git(PROJ, 'rm', '-qf', '--', 'docs/devteam/package.json'); if (gitq(PROJ, 'diff', '--cached', '--quiet').status === 1) git(PROJ, 'commit', '-qm', 'unpin'); }
        fs.rmSync(pinFile, { force: true });
        fs.rmSync(kit, { recursive: true, force: true });
      }
    }
  } finally { fs.rmSync(kit, { recursive: true, force: true }); }
});

test('G7c: a copy beside .kit/ whose path from .kit/ starts with .. (docs/devteam/node_modules/<name>/), its marker naming itself, is refused', { skip }, () => {
  const beside = path.join(PROJ, 'docs/devteam', 'node_modules', ...NAME.split('/'));
  copyKit(beside);
  fs.mkdirSync(path.join(PROJ, 'docs/devteam/.kit'), { recursive: true });
  try {
    pinned(() => {
      assert.equal(path.relative(path.join(PROJ, 'docs/devteam/.kit'), path.join(beside, SCRIPTS, 'cli.mjs')).split(path.sep)[0], '..', 'the shape: .. then the install\'s tail');
      const h = help(beside, { DEVTEAM_LAUNCHED: path.join(beside, SCRIPTS, 'cli.mjs') });
      assert.equal(h.status, 0, h.err);
      assert.deepEqual(h.trace, ['launcher clean'], 'main\'s launcher ran');
    });
  } finally { fs.rmSync(path.join(PROJ, 'docs/devteam/node_modules'), { recursive: true, force: true }); fs.rmSync(path.join(PROJ, 'docs/devteam/.kit'), { recursive: true, force: true }); }
});

// ---- kit-1972: npm's copy of the package, in a project's node_modules ----
const COPY_RULE = (dir, top) => `devteam: this kit (${path.join(dir, SCRIPTS, 'cli.mjs')}) is not its checkout's own (${path.join(top, 'docs/devteam')}): a copy inside another repo can't run against that repo's home; give the copy a repo of its own (git init)\n`;
const scratchRepo = (name) => { const d = path.join(tmp, name); fs.mkdirSync(d); git(d, 'init', '-q', '-b', 'main'); return d; };

test("G7n: the package's bin in a repo's node_modules (npm i, npx) refuses every command but help, and names the project's own devteam.mjs, never git init", { skip }, () => {
  const repo = scratchRepo('npm-repo');
  const homes = [
    [repo, path.join(repo, 'node_modules', ...NAME.split('/')), 'a repo with no project'],
    [repo, path.join(repo, 'node_modules', 'devteam'), 'a package with no scope'],
    [repo, path.join(repo, 'node_modules', '.pnpm', '@sanctuarycomputer+devteam@9.9.9', 'node_modules', ...NAME.split('/')), "pnpm's store"],
    [repo, path.join(repo, 'packages', 'app', 'node_modules', ...NAME.split('/')), "a workspace's node_modules"],
    [PROJ, path.join(PROJ, 'node_modules', ...NAME.split('/')), 'a project'],
    [PROJ, path.join(PROJ, 'docs/devteam/node_modules', ...NAME.split('/')), "beside a project's pin (npm i in docs/devteam)"],
  ];
  try {
    for (const [top, dir, what] of homes) {
      copyKit(dir);
      for (const args of [['whoami'], ['package', 'install'], ['nosuch-command']]) {
        const r = cli(dir, args);
        const said = `${what}, ${args.join(' ')}: ${r.err}`;
        assert.equal(r.status, 1, said);
        assert.equal(r.out, '', said);
        assert.deepEqual(r.trace, [], `${said}: nothing ran`);
        assert.ok(r.err.includes(`The kit is installed by the project's own ${path.join(top, SCRIPTS, 'devteam.mjs')} (a sync of the kit, or its package install command): run that file instead`), said);
        assert.doesNotMatch(r.err, /git init/, said);
      }
    }
    const link = path.join(repo, 'node_modules', '.bin', 'devteam');
    fs.mkdirSync(path.dirname(link), { recursive: true });
    fs.symlinkSync(path.join('..', ...NAME.split('/'), SCRIPTS, 'cli.mjs'), link);
    const b = spawnSync(process.execPath, [link, 'whoami'], { cwd: repo, encoding: 'utf8', timeout: 60000, env: { PATH: process.env.PATH, HOME, NODE_OPTIONS, DEVTEAM_HUB_PORT: String(ports.hub) } });
    assert.equal(b.status, 1, b.stderr);
    assert.match(b.stderr, /The kit is installed by the project's own /, 'through node_modules/.bin/devteam');
    const h = help(homes[0][1]);
    assert.equal(h.status, 0, h.err);
    assert.match(h.out, /devteam <command>/, 'help still prints');
  } finally { for (const d of ['node_modules', 'docs/devteam/node_modules']) fs.rmSync(path.join(PROJ, d), { recursive: true, force: true }); }
});

test("G7u: any other copy in a repo, and one in .kit/ that is not main's install, keep the copy rule's message, byte for byte", { skip }, () => {
  const repo = scratchRepo('copy-repo');
  const kit = path.join(PROJ, 'docs/devteam/.kit');
  const homes = [
    [repo, path.join(repo, 'vendor', 'devteam'), 'a vendored copy'],
    [repo, path.join(repo, 'node_modules', 'some-package', 'fixtures', 'kit'), "a copy deeper in someone's package"],
    [repo, path.join(repo, 'my_node_modules', 'devteam'), 'a folder whose name only ends in node_modules'],
    [PROJ, path.join(kit, '9.9.9-0123456789ab', 'node_modules', '@someone', 'devteam'), "a package main doesn't pin, in .kit/"],
  ];
  try {
    pinned(() => {
      for (const [top, dir, what] of homes) {
        copyKit(dir);
        const r = cli(dir, ['whoami']);
        assert.equal(r.err, COPY_RULE(dir, top), what);
        assert.equal(r.status, 1, what);
      }
    });
  } finally { fs.rmSync(kit, { recursive: true, force: true }); }
});

test('G8: a marker naming any other path is ignored, and dropped: main\'s launcher runs, without it', { skip }, () => {
  for (const other of [path.join(WT_OLD, SCRIPTS, 'cli.mjs'), '/nowhere/cli.mjs']) {
    const r = help(WT_OLD, { DEVTEAM_LAUNCHED: other });
    assert.equal(r.status, 0, r.err);
    assert.deepEqual(r.trace, ['launcher clean'], `with ${other}: main's launcher ran, the marker not inherited`);
    assert.match(r.out, /devteam-MAIN <command>/);
  }
});

// ---- the kit watch, on a dashboard in PROJ's main checkout ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 30000) { const end = Date.now() + ms; for (;;) { if (await f()) return; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await sleep(100); } }
const dashLog = () => { try { return fs.readFileSync(path.join(PROJ, 'docs/devteam/run/dashboard.log'), 'utf8'); } catch { return ''; } };
// the dashboards' tmux calls (previewTick) go to a socket folder of their own, never the box's server
const tmuxDir = path.join(tmp, 'tmux');
async function dashboard(t) {
  fs.mkdirSync(tmuxDir, { recursive: true });
  const port = await freePort();
  const from = dashLog().length;
  const p = spawn(process.execPath, [path.join(PROJ, SCRIPTS, 'cli.mjs'), 'dashboard', '--port', String(port)], { cwd: PROJ, stdio: 'ignore', env: { PATH: process.env.PATH, HOME, DEVTEAM_HUB_PORT: String(ports.hub), DEVTEAM_PORT_BASE: String(ports.base), DEVTEAM_KIT_WATCH_MS: '200', DEVTEAM_DASHBOARD_RESTART: 'exit', TMUX_TMPDIR: tmuxDir, DEVTEAM_MEMORY_RECORD: 'off' } });
  let exited = false;
  p.on('exit', () => { exited = true; });
  dashboards.add(p);
  p.on('exit', () => dashboards.delete(p));
  t.after(async () => { try { p.kill('SIGKILL'); } catch {} await sleep(200); });
  const log = () => dashLog().slice(from);
  await until(() => / started on http/.test(log()), 'the dashboard started');
  await sleep(1000); // a few polls with the start's print
  return { log, exited: () => exited };
}
const restore = (f, text) => fs.writeFileSync(f, text);

test('G9: a change to one lib module restarts a running dashboard, naming the module', { skip, timeout: 90000 }, async (t) => {
  const f = path.join(PROJ, WATCHED), was = fs.readFileSync(f, 'utf8');
  t.after(() => restore(f, was));
  const d = await dashboard(t);
  fs.appendFileSync(f, '// a change\n');
  await until(() => /restarting: kit files changed \(scripts\/lib\/help\.mjs\)/.test(d.log()), 'the restarting line');
  await until(() => d.exited(), 'the dashboard exited to hand over');
});

test('G9b: a change to a module two folders deep (lib/dashboard/server.mjs) restarts a running dashboard, naming it', { skip, timeout: 90000 }, async (t) => {
  const f = path.join(PROJ, SCRIPTS, 'lib', 'dashboard', 'server.mjs'), was = fs.readFileSync(f, 'utf8');
  t.after(() => restore(f, was));
  const d = await dashboard(t);
  fs.appendFileSync(f, '// a change\n');
  await until(() => /restarting: kit files changed \(scripts\/lib\/dashboard\/server\.mjs\)/.test(d.log()), 'the restarting line');
  await until(() => d.exited(), 'the dashboard exited to hand over');
});

test('G10: a lib module that parses but can\'t load blocks the restart, saying which; fixed, the restart goes ahead', { skip, timeout: 90000 }, async (t) => {
  const f = path.join(PROJ, WATCHED), was = fs.readFileSync(f, 'utf8');
  t.after(() => restore(f, was));
  const d = await dashboard(t);
  assert.ok(was.includes('/* imports start */\n'));
  fs.writeFileSync(f, was.replace('/* imports start */\n', "/* imports start */\nimport { noSuchExport } from './base.mjs';\n"));
  assert.equal(run(process.execPath, ['--check', f]).status, 0, 'node --check passes it');
  await until(() => /kit files changed but the kit does not load: scripts\/lib\/help\.mjs: .*noSuchExport/.test(d.log()), 'the does-not-load line');
  await sleep(1500);
  assert.doesNotMatch(d.log(), /restarting:/, 'no restart');
  assert.equal(d.exited(), false, 'the dashboard stays');
  fs.writeFileSync(f, `${was}// fixed\n`);
  await until(() => /restarting: kit files changed \(scripts\/lib\/help\.mjs\)/.test(d.log()), 'the restarting line once it loads');
});

test('G10b: a top-level file that doesn\'t parse blocks the restart with today\'s words, "does not parse", naming it', { skip, timeout: 90000 }, async (t) => {
  const f = path.join(PROJ, SCRIPTS, 'devteam.mjs'), was = fs.readFileSync(f, 'utf8');
  t.after(() => restore(f, was));
  const d = await dashboard(t);
  fs.writeFileSync(f, `${was}\n}}}\n`);
  await until(() => /kit files changed but scripts\/devteam\.mjs does not parse: /.test(d.log()), 'the does-not-parse line');
  await sleep(1500);
  assert.doesNotMatch(d.log(), /restarting:|does not load/, 'no restart, and not called a load error');
  assert.equal(d.exited(), false, 'the dashboard stays');
});

test('G11: the tree is written with the guard and kit-watch items applied and nothing stale', { skip: SPLIT_TREE || (made.status === 0 ? false : made.stderr) }, () => {
  assert.deepEqual(J.stale, []);
  const applied = (J.overlay?.applied ?? []).map((a) => `${a.area} ${a.kind} ${a.name}`);
  for (const x of ['guard override kitPrint', 'load-time rule guard', 'load-time rule restart-check', `load-time file ${SCRIPTS}/cli.mjs`]) assert.ok(applied.includes(x), `applied: ${x}`);
  const site = (n) => J.overlay.applied.find((a) => a.area === 'load-time' && a.name === n).sites;
  assert.deepEqual(site('guard'), [`${LIB}/base.mjs (head) the Node check -> the entry (files/cli.mjs)`, `${LIB}/base.mjs (head) the re-exec guard -> the entry (files/cli.mjs)`]);
  assert.deepEqual(site('restart-check'), [`${LIB}/dashboard/server.mjs cmdDashboard the restart check loads every module in a child process (node --check of the entry alone before)`]);
});

test('G12: in sibling mode, a worktree with a module main lacks runs main\'s devteam.mjs, never its own copy', { skip }, () => {
  const r = help(WT_EXTRA);
  assert.equal(r.status, 0, r.err);
  assert.deepEqual(r.trace, ['launcher clean']);
});

test('G12b: a worktree equal to main but for a module two folders deep (lib/dashboard/) runs main\'s devteam.mjs', { skip }, () => {
  const f = path.join(WT_SAME, SCRIPTS, 'lib', 'dashboard', 'zz-nested.mjs');
  assert.ok(fs.existsSync(path.dirname(f)), 'the tree has lib/dashboard/');
  assert.deepEqual(help(WT_SAME).trace, [], 'without it, the worktree runs its own (equal) code');
  fs.writeFileSync(f, 'export const zzNested = 1;\n');
  try {
    const r = help(WT_SAME);
    assert.equal(r.status, 0, r.err);
    assert.deepEqual(r.trace, ['launcher clean']);
  } finally { fs.rmSync(f, { force: true }); }
});

test('G13: with main\'s devteam.mjs gone, a worktree fails, and never runs its own copy or main\'s cli.mjs', { skip }, () => {
  const f = path.join(PROJ, SCRIPTS, 'devteam.mjs');
  fs.renameSync(f, `${f}.away`);
  try {
    const r = help(WT_OLD);
    assert.notEqual(r.status, 0);
    assert.doesNotMatch(r.out, /<command>/, 'no copy printed help');
  } finally { fs.renameSync(`${f}.away`, f); }
});

test('G14: where main pins a package (docs/devteam/package.json), a worktree equal to main still runs main\'s devteam.mjs', { skip }, () => {
  const f = path.join(PROJ, 'docs/devteam/package.json');
  fs.writeFileSync(f, '{}\n');
  try {
    const r = help(WT_SAME);
    assert.equal(r.status, 0, r.err);
    assert.deepEqual(r.trace, ['launcher clean']);
  } finally { fs.rmSync(f); }
  assert.deepEqual(help(WT_SAME).trace, [], 'without it, the same worktree runs its own (equal) code');
});

test('G15: the tree\'s entry is the overlay\'s files/cli.mjs: the Node check, the guard, then the modules, init() and the dispatch; no module keeps either', { skip: made.status === 0 ? false : made.stderr }, () => {
  const entry = fs.readFileSync(path.join(TREE, SCRIPTS, 'cli.mjs'), 'utf8');
  assert.equal(entry, fs.readFileSync(path.join(AREA, 'files', SCRIPTS, 'cli.mjs'), 'utf8'));
  const at = (s) => { const i = entry.indexOf(s); assert.ok(i >= 0, `the entry has ${s}`); return i; };
  const order = ['Number(process.versions.node', "if (process.argv[2] !== 'bash-ok') guard();", "await import('./lib/state.mjs')", "await import('./lib/dispatch.mjs')", '\nawait init();\ndispatch();\n'].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'in that order');
  const lib = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else lib.push(p); } };
  walk(path.join(TREE, SCRIPTS, 'lib'));
  assert.deepEqual(lib.filter((p) => /DEVTEAM_OWN_KIT=1 runs this copy anyway|needs Node 18 or newer; this is/.test(fs.readFileSync(p, 'utf8'))).map((p) => path.relative(TREE, p)), []);
});

// the guard rule on its own: a module whose head is the source's, as the split makes it
const view = (mods) => ({ modules: () => Object.keys(mods).map((file) => ({ file, source: 'x' })), read: (f) => mods[f] ?? null, write: (f, text) => { mods[f] = text; } });
const srcHead = () => {
  const src = run('git', ['-C', root, 'show', `${sha}:${SCRIPTS}/devteam.mjs`]).stdout.split('\n');
  const a = src.indexOf('// ===== 1. helpers ====='), b = src.findIndex((l) => l.startsWith('const groupBy = '));
  return `/* imports start */\n/* imports end */\n${src.slice(a, b + 1).join('\n')}\n`;
};
// the entry rule first, as the overlay runs them (it needs a state module)
const STATE_STUB = '/* imports start */\n/* imports end */\nexport const stateStub = 1;\n';
const afterEntry = (head) => { const mods = { [`${LIB}/base.mjs`]: head, [`${LIB}/state.mjs`]: STATE_STUB }; assert.deepEqual(rules.find((r) => r.name === 'entry').apply(view(mods)).refused, []); return mods; };
test('G16: the guard rule takes both statements out when the source\'s match the pin, and refuses, changing nothing, when they don\'t', { skip: SPLIT_TREE }, () => {
  const guard = rules.find((r) => r.name === 'guard').apply;
  const mods = afterEntry(srcHead());
  const ok = guard(view(mods));
  assert.deepEqual(ok.refused, []);
  assert.equal(ok.changed.length, 2);
  assert.doesNotMatch(mods[`${LIB}/base.mjs`], /Node 18 or newer|kitMain/);
  assert.match(mods[`${LIB}/base.mjs`], /process\.argv\[2\] === 'bash-ok'/, 'bash-ok stays for init()');
  const changedSrc = srcHead().replace('DEVTEAM_OWN_KIT=1 runs this copy anyway', 'DEVTEAM_OWN_KIT=1 runs this copy');
  const before = afterEntry(changedSrc);
  const text = before[`${LIB}/base.mjs`];
  const bad = guard(view(before));
  assert.deepEqual(bad.changed, []);
  assert.match(bad.refused[0]?.why ?? '', new RegExp(`the original changed: it is now sha256:[0-9a-f]{64}, files/cli\\.mjs was written against sha256:${GUARD_PIN}`));
  assert.equal(before[`${LIB}/base.mjs`], text, 'nothing written');
});

// ---- kit-1124: a dashboard running main's install follows main's scripts/devteam.mjs (the file that picks what
// runs), so a revert of R's sync, pulled, restarts it into main's single file ----
test('G17: a dashboard running main\'s install restarts when main\'s devteam.mjs changes (a pulled revert of R\'s sync: main pins layout 1 and its devteam.mjs is the single file again)', { skip, timeout: 180000 }, async (t) => {
  const kit = path.join(PROJ, 'docs/devteam/.kit');
  const inst = path.join(kit, '9.9.9-0123456789ab', 'node_modules', ...NAME.split('/'));
  copyKit(inst);
  const main = path.join(PROJ, SCRIPTS, 'devteam.mjs'), was = fs.readFileSync(main, 'utf8');
  const pin = 'docs/devteam/package.json';
  fs.writeFileSync(path.join(PROJ, pin), PIN);
  git(PROJ, 'add', '--', pin);
  git(PROJ, 'commit', '-qm', 'pin 9.9.9 (layout 2)');
  // the dashboard is ended first, then main's files are put back
  let p = null;
  t.after(async () => {
    if (p) { try { p.kill('SIGKILL'); } catch {} await sleep(200); }
    fs.writeFileSync(main, was);
    fs.rmSync(kit, { recursive: true, force: true });
    git(PROJ, 'rm', '-q', '-f', '--', pin);
    git(PROJ, 'commit', '-qam', 'unpin');
  });
  fs.mkdirSync(tmuxDir, { recursive: true });
  const port = await freePort();
  const from = dashLog().length;
  p = spawn(process.execPath, [path.join(inst, SCRIPTS, 'cli.mjs'), 'dashboard', '--port', String(port)], { cwd: PROJ, stdio: 'ignore', env: { PATH: process.env.PATH, HOME, DEVTEAM_HUB_PORT: String(ports.hub), DEVTEAM_PORT_BASE: String(ports.base), DEVTEAM_KIT_WATCH_MS: '200', DEVTEAM_DASHBOARD_RESTART: 'exit', TMUX_TMPDIR: tmuxDir, DEVTEAM_LAUNCHED: path.join(inst, SCRIPTS, 'cli.mjs'), DEVTEAM_MEMORY_RECORD: 'off' } });
  let gone = false;
  p.on('exit', () => { gone = true; });
  dashboards.add(p);
  p.on('exit', () => dashboards.delete(p));
  const log = () => dashLog().slice(from);
  await until(() => / started on http/.test(log()), "the install's dashboard started", 60000);
  await sleep(1000);
  // the revert, pulled: main pins layout 1 and its devteam.mjs is the single file
  fs.writeFileSync(path.join(PROJ, pin), PIN.replace('"layout": 2', '"layout": 1'));
  fs.writeFileSync(main, '#!/usr/bin/env node\n// the single file, as a revert of R\'s sync brings it back\nconsole.log(\'devteam-SINGLE <command>\');\n');
  git(PROJ, 'commit', '-qam', 'revert the sync: layout 1, the single file');
  await until(() => /restarting: kit files changed \([^)]*scripts\/devteam\.mjs\)/.test(log()), "the restarting line naming main's devteam.mjs", 30000);
  await until(() => gone, 'the dashboard exited to hand over');
});

test('G17b: kitPrint prints main\'s devteam.mjs beside an install in main\'s .kit/ only: for any other self (main\'s cli.mjs, a worktree\'s, a copy in a worktree\'s .kit/, one in a .kit-x/ beside main\'s) its print is the one before kit-1124', { skip }, async () => {
  const { findDecl } = await import(pathToFileURL(path.join(root, 'test', 'split', 'lib', 'overlay.mjs')).href);
  const d = findDecl(fs.readFileSync(path.join(TREE, SCRIPTS, 'lib', 'hub', 'image.mjs'), 'utf8'), 'kitPrint');
  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  const kitPrint = new Function('fs', 'path', 'kitWatched', 'sha256', 'mainRoot', `${d.text.replace(/^export /, '')}\nreturn kitPrint;`)(fs, path, (s) => [s], sha, PROJ);
  // the print before kit-1124: self, then every .mjs under self's scripts folder (no dot folders, no node_modules)
  const before = (self) => {
    const out = [];
    const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) { if (!e.name.startsWith('.') && e.name !== 'node_modules') walk(f); } else if (e.name.endsWith('.mjs')) out.push(f); } };
    walk(path.dirname(self));
    return [...new Set([self, ...out.sort()])];
  };
  const inMain = path.join(PROJ, 'docs/devteam/.kit', '9.9.9-0123456789ab', 'node_modules', ...NAME.split('/'));
  const inWt = path.join(WT_SAME, 'docs/devteam/.kit', '9.9.9-0123456789ab', 'node_modules', ...NAME.split('/'));
  // a folder beside main's .kit/ whose name only starts with .kit: not inside it
  const beside = path.join(PROJ, 'docs/devteam/.kit-x', '9.9.9-0123456789ab', 'node_modules', ...NAME.split('/'));
  copyKit(inMain);
  copyKit(inWt);
  copyKit(beside);
  try {
    for (const self of [path.join(PROJ, SCRIPTS, 'cli.mjs'), path.join(WT_OLD, SCRIPTS, 'cli.mjs'), path.join(inWt, SCRIPTS, 'cli.mjs'), path.join(beside, SCRIPTS, 'cli.mjs')]) {
      assert.deepEqual([...kitPrint(self).keys()], before(self), `${path.relative(tmp, self)}: the print is unchanged`);
    }
    const self = path.join(inMain, SCRIPTS, 'cli.mjs');
    assert.deepEqual([...kitPrint(self).keys()], [...before(self), path.join(PROJ, SCRIPTS, 'devteam.mjs')], "main's install: main's devteam.mjs is printed too");
  } finally {
    fs.rmSync(path.join(PROJ, 'docs/devteam/.kit'), { recursive: true, force: true });
    fs.rmSync(path.join(WT_SAME, 'docs/devteam/.kit'), { recursive: true, force: true });
    fs.rmSync(path.join(PROJ, 'docs/devteam/.kit-x'), { recursive: true, force: true });
  }
});
