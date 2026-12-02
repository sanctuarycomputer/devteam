// An instance syncs a layout-2 candidate and runs from the package, end to end (kit-971; DIST-S4, design
// kit-package-dist D7; kit-package@1's launcher, hub and watcher as kit-956 to kit-968 built them, in the tree
// cutover-tree@1 generates). The tree is generated once at this checkout's HEAD with the real overlay, and is the
// candidate: its docs/devteam is upstream's v1.1.0 and the package @sanctuarycomputer/devteam@1.1.0 (layout 2). Two
// instances live through the whole file, so its tests run in order and each starts where the one before left it
// (a red one leaves the rest red too; read the first). Checks are numbered as in the ticket's spec (S1 to S6).
//   upstream   the kit at v1.0.0 (this checkout's, the single file), v1.1.0 (the tree's docs/devteam), v1.1.1 and
//              v1.1.2 (the tree with the dashboard's start line saying "(kit 1.1.1)", "(kit 1.1.2)"), each tag on its
//              main, reached through url.insteadOf in the registry's HOME
//   registry   test/lib/fake-registry.mjs, copied with a fixture folder of this file's own beside it: 1.0.0 (layout 1,
//              a package whose scripts only say they ran) and 1.1.0 to 1.1.2 (layout 2, upstream's docs/devteam at the
//              tag and the tree's root package.json at that version), each statement naming upstream's commit
//   A          bareProject "switched", forge "git", upstream_base v1.0.0, pinning 1.0.0 (layout 1) with its install;
//              WT a worktree of it branched before the switch, P a second checkout of its origin, pulled later
//   B          bareProject "nopin", the same but no pin; Q a second checkout of its origin
// Every command runs the instance's own docs/devteam/scripts/devteam.mjs as the supervisor (its launcher once a sync
// lands it). A traced command loads trace.cjs first (NODE_OPTIONS): each node process notes its script in the
// command's trace, so the test sees which file ran, and stops past 8 deep, so no launcher/guard bug bounces without
// bound. Commands run with the registry's HOME and env, ports of this file's block, and no DEVTEAM_*, GIT_*,
// npm_config_*, NODE_OPTIONS or TMUX from the shell.
// Ports: +41/42 the hub and base (the dashboards, one at a time: P's in S1 to S2, Q's in S5)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PORTS, kit, bareProject, freePort } from './lib/kit.mjs';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dt-switch-e2e-')));
let reg = null;
// each fake npm appends its PID here (below, after the registry starts), so after() can end it by PID
const NPM_PIDS = path.join(tmp, 'npm-pids');
const ends = [];
after(async () => {
  for (const e of ends) await e();
  // an install a watcher, a launcher or merge left running is ended, found by its cwd under this file's folder
  // (Linux; elsewhere there is none to find)
  try {
    for (const pid of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
      try { if (fs.readlinkSync(`/proc/${pid}/cwd`).startsWith(tmp) && fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('package\0install')) process.kill(Number(pid), 'SIGKILL'); } catch {}
    }
  } catch {}
  // every fake npm this file's commands started, by the PID it wrote, if it is still that npm: a command killed at
  // its timeout leaves its npm behind, its cwd outside this folder (final-1 F1)
  if (reg) {
    let pids = [];
    try { pids = fs.readFileSync(NPM_PIDS, 'utf8').split('\n').filter(Boolean); } catch {}
    for (const pid of pids) {
      try { if (fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes(path.join(reg.bin, 'npm'))) process.kill(Number(pid), 'SIGKILL'); } catch {}
    }
  }
  if (reg) await reg.close();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
let n = 0;
const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const g = (args, cwd) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 }).trim();
async function within(f, what, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await f(); if (v) return v; await sleep(200); }
  assert.fail(`timed out waiting for ${what}`);
}
const MARK = '// devteam-launcher: kit-package@1';
const REPO = 'sanctuarycomputer/devteam';
const NAME = '@sanctuarycomputer/devteam';
const VERSIONS = ['1.0.0', '1.1.0', '1.1.1', '1.1.2'];
const LAYOUT = Object.fromEntries(VERSIONS.map((v) => [v, v === '1.0.0' ? 1 : 2]));
const SCRIPTS = 'docs/devteam/scripts';
const SERVER = `${SCRIPTS}/lib/dashboard/server.mjs`;
const kitRoot = path.dirname(path.dirname(kit));
const SRC = fs.readFileSync(path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
// packagePinPair, loaded alone (as test/package-pin.test.mjs loads it)
const packagePinPair = (() => {
  const a = SRC.indexOf('\nfunction packagePinPair(');
  return vm.runInContext(`${SRC.slice(a, SRC.indexOf('\n}\n', a) + 2)}\npackagePinPair`, vm.createContext({}));
})();
const notKitOwn = (rel) => !/^(project|run|\.kit)([\\/]|$)/.test(rel);

// ---- the candidate: the tree at this checkout's HEAD, with the real overlay ----------------------------------
const TREE = path.join(scratch('tree'), 'kit');
const made = spawnSync(process.execPath, [path.join(kitRoot, 'test', 'split', 'split.mjs'), '--at', g(['rev-parse', 'HEAD'], kitRoot), '--out', TREE, '--json'], { cwd: tmp, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 240000 });
assert.equal(made.status, 0, `the tree is made: ${made.stderr.slice(0, 2000)}`);
assert.deepEqual(JSON.parse(made.stdout).stale, [], 'the tree has no stale overlay item');
assert.equal(fs.readFileSync(path.join(TREE, SCRIPTS, 'devteam.mjs'), 'utf8').split('\n')[1], MARK, "the tree's devteam.mjs is the launcher");
const TREE_PKG = JSON.parse(fs.readFileSync(path.join(TREE, 'package.json'), 'utf8'));
assert.equal(TREE_PKG.devteam?.layout, 2, "the tree's package.json is layout 2");

// upstream: the kit at v1.0.0, then the candidate and two bumps of it, a tag each on its main
function upstream() {
  const u = path.join(scratch('upstream'), 'devteam');
  fs.mkdirSync(u);
  g(['init', '-q', '-b', 'main'], u);
  fs.cpSync(kit, path.join(u, 'docs/devteam'), { recursive: true, filter: (p) => notKitOwn(path.relative(kit, p)) });
  g(['add', '-A'], u);
  g(['commit', '-qm', 'v1.0.0'], u);
  g(['tag', '-a', 'v1.0.0', '-m', '1.0.0'], u);
  g(['rm', '-r', '-q', 'docs/devteam'], u);
  const src = path.join(TREE, 'docs/devteam');
  fs.cpSync(src, path.join(u, 'docs/devteam'), { recursive: true, filter: (p) => notKitOwn(path.relative(src, p)) });
  g(['add', '-A'], u);
  g(['commit', '-qm', 'v1.1.0'], u);
  g(['tag', '-a', 'v1.1.0', '-m', '1.1.0'], u);
  const server = path.join(u, SERVER);
  for (const [v, from] of [['1.1.1', 'started on http://'], ['1.1.2', 'started (kit 1.1.1) on http://']]) {
    const s = fs.readFileSync(server, 'utf8');
    const t = s.replace(from, `started (kit ${v}) on http://`);
    assert.notEqual(t, s, `upstream: the dashboard's start line is in the tree's ${SERVER}`);
    fs.writeFileSync(server, t);
    g(['commit', '-qam', `v${v}`], u);
    g(['tag', '-a', `v${v}`, '-m', v], u);
  }
  return { dir: u, commits: Object.fromEntries(VERSIONS.map((v) => [v, g(['rev-parse', `v${v}^{commit}`], u)])) };
}
const UP = upstream();

// anything run from the layout-1 install appends its argv here: nothing may
const RAN = path.join(tmp, 'ran-an-install');
const ranInstall = () => { try { return fs.readFileSync(RAN, 'utf8'); } catch { return null; } };
// the registry: test/lib/fake-registry.mjs copied beside a fixture folder of this file's own, which it reads as its
// own (FIXTURES is resolved from the module's path)
const regRoot = scratch('registry');
fs.mkdirSync(path.join(regRoot, 'test', 'lib'), { recursive: true });
fs.copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'lib', 'fake-registry.mjs'), path.join(regRoot, 'test', 'lib', 'fake-registry.mjs'));
const regDir = path.join(regRoot, 'test', 'fixtures', 'kit-install', 'registry');
fs.mkdirSync(regDir, { recursive: true });
for (const v of VERSIONS) {
  const stage = scratch(`package-${v}`);
  const p = path.join(stage, 'package');
  fs.mkdirSync(p);
  if (LAYOUT[v] === 1) {
    fs.mkdirSync(path.join(p, SCRIPTS), { recursive: true });
    fs.writeFileSync(path.join(p, 'package.json'), `${JSON.stringify({ name: NAME, version: v, description: 'devteam (a package of test/split-switch-e2e.test.mjs)', license: 'MIT', devteam: { layout: 1 } }, null, 2)}\n`);
    fs.writeFileSync(path.join(p, SCRIPTS, 'devteam.mjs'), `#!/usr/bin/env node\n// devteam ${v}, a package of this test's own: it only says it ran\nimport fs from 'node:fs';\nfs.appendFileSync(${JSON.stringify(RAN)}, \`${v} devteam.mjs \${process.argv.slice(2).join(' ')}\\n\`);\nprocess.exit(3);\n`);
  } else {
    // npm pack's shape: package.json and the files it names (docs/devteam/ without project/ and run/), from the tag
    const tar = path.join(stage, 'kit.tar');
    g(['archive', '--output', tar, `v${v}`, 'docs/devteam'], UP.dir);
    execFileSync('tar', ['-xf', tar, '-C', p]);
    fs.rmSync(tar);
    fs.writeFileSync(path.join(p, 'package.json'), `${JSON.stringify({ ...TREE_PKG, version: v }, null, 2)}\n`);
  }
  execFileSync('tar', ['--format=ustar', '-czf', path.join(regDir, `devteam-${v}.tgz`), 'package'], { cwd: stage });
}
fs.writeFileSync(path.join(regDir, 'provenance.json'), `${JSON.stringify(Object.fromEntries(VERSIONS.map((v) => [v, { repo: REPO, workflow: '.github/workflows/release.yml', ref: `refs/tags/v${v}`, commit: UP.commits[v] }])), null, 2)}\n`);
const { startFakeRegistry } = await import(pathToFileURL(path.join(regRoot, 'test', 'lib', 'fake-registry.mjs')).href);
const integrityOf = (v) => `sha512-${crypto.createHash('sha512').update(fs.readFileSync(path.join(regDir, `devteam-${v}.tgz`))).digest('base64')}`;
const folderOf = (v) => `${v}-${Buffer.from(integrityOf(v).slice(7), 'base64').toString('hex').slice(0, 12)}`;
// (spread: an object made in the vm's context has another prototype, which deepEqual tells apart)
const pairOf = (v) => ({ ...packagePinPair({ name: NAME, version: v, integrity: integrityOf(v), resolved: `https://registry.npmjs.org/${NAME}/-/devteam-${v}.tgz`, layout: LAYOUT[v] }) });
reg = await startFakeRegistry();
{
  // the fake npm's own first line after its #!: write its PID, so after() ends any a timed-out command left behind
  const npm = path.join(reg.bin, 'npm');
  const [bang, ...rest] = fs.readFileSync(npm, 'utf8').split('\n');
  fs.writeFileSync(npm, [bang, `require('node:fs').appendFileSync(${JSON.stringify(NPM_PIDS)}, process.pid + '\\n');`, ...rest].join('\n'), { mode: 0o755 });
}
fs.writeFileSync(path.join(reg.home, '.gitconfig'), `[user]\n\temail = t@t\n\tname = t\n[commit]\n\tgpgsign = false\n[url "${UP.dir}"]\n\tinsteadOf = https://github.com/${REPO}.git\n`);
const hubCurrent = () => { try { return fs.readlinkSync(path.join(reg.home, '.devteam', 'hub', 'current')); } catch { return null; } };

// the trace: each node process a traced command starts notes its script (argv[1]); past 8 deep it stops (exit 97)
const TRACE_CJS = path.join(tmp, 'trace.cjs');
fs.writeFileSync(TRACE_CJS, `const fs = require('fs');
const n = Number(process.env.K971_DEPTH || 0) + 1;
process.env.K971_DEPTH = String(n);
if (process.env.K971_TRACE && process.argv[1]) fs.appendFileSync(process.env.K971_TRACE, process.argv[1] + '\\n');
if (n > 8) { process.stderr.write('depth stop: ' + n + ' node processes deep\\n'); process.exit(97); }
`);

// ---- the instances -------------------------------------------------------------------------------------------
const clean = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && !/^GIT_/.test(k) && !/^npm_config_/i.test(k) && !/^TMUX(_PANE)?$/.test(k) && k !== 'NODE_OPTIONS'));
const settingsFile = (root) => path.join(root, 'docs/devteam/project/settings.md');
const editSettings = (root, fn) => {
  const f = settingsFile(root);
  const t = fs.readFileSync(f, 'utf8');
  const m = /```json devteam\n([\s\S]*?)\n```/.exec(t);
  fs.writeFileSync(f, t.replace(m[1], JSON.stringify(fn(JSON.parse(m[1])), null, 2)));
};
const ENV = { ...reg.env(clean()), DEVTEAM_HUB_PORT: String(PORTS + 41), DEVTEAM_PORT_BASE: String(PORTS + 42) };
const body = path.join(tmp, 'body.md');
fs.writeFileSync(body, 'A kit sync.\n\n## One-way doors\n\nNone.\n');
let traces = 0;
// one checkout of an instance: its commands, its main, its .kit
function checkout(root, base) {
  const env = { ...ENV, CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  const script = path.join(root, SCRIPTS, 'devteam.mjs');
  const dt = (args, { cwd = root, extra = {} } = {}) => {
    const r = spawnSync(process.execPath, [script, ...args], { cwd, env: { ...env, DEVTEAM_ROLE: 'supervisor', ...extra }, encoding: 'utf8', timeout: 120000 });
    return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
  };
  const ok = (args, o) => { const r = dt(args, o); assert.equal(r.status, 0, `${args.join(' ')}: ${r.out}`); return r; };
  const kitTree = path.join(root, 'docs/devteam/.kit');
  // a command with its trace: the real path of each script a node process ran, in order
  const traced = (args, { cwd = root, run = dt } = {}) => {
    const file = path.join(tmp, `trace-${++traces}`);
    const r = run(args, { cwd, extra: { NODE_OPTIONS: `--require ${TRACE_CJS}`, K971_TRACE: file } });
    let lines = [];
    try { lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return fs.realpathSync(l); } catch { return l; } }); } catch {}
    return { ...r, trace: lines };
  };
  return {
    root, base, env, script, dt, ok, traced, kitTree,
    tip: () => { g(['fetch', '-q', 'origin'], root); return g(['rev-parse', 'origin/main'], root); },
    // the checkout brought up to main after a landing (merge lands on origin and leaves its files as they were),
    // as the supervisor's checkout follows main
    catchUp: () => { g(['fetch', '-q', 'origin'], root); g(['merge', '-q', '--ff-only', 'origin/main'], root); },
    atMain: (f) => { g(['fetch', '-q', 'origin'], root); try { return g(['show', `origin/main:docs/devteam/${f}`], root); } catch { return null; } },
    current: () => { try { return fs.readlinkSync(path.join(kitTree, 'current')); } catch { return null; } },
    record: (folder) => JSON.parse(fs.readFileSync(path.join(kitTree, folder, 'verified.json'), 'utf8')),
    // the installed CLI of a version, by its real path, as the launcher runs it
    installed: (v) => path.join(fs.realpathSync(kitTree), folderOf(v), 'node_modules', ...NAME.split('/'), SCRIPTS, 'cli.mjs'),
    answered: () => {
      const q = ok(['ask', '--question', `Land it? ${crypto.randomBytes(3).toString('hex')}`, '--class', 'governance-edit', '--reasons', 'owner-only', '--recommendation', 'yes']).stdout.trim();
      ok(['answer', q, 'yes', '--from-chat', '--said', 'yes, land it']);
      return q;
    },
    mergeArgs: (tag) => ['merge', '--chore', `devteam-sync-${tag}`, '--title', `chore-devteam-sync-${tag}: sync the kit to ${tag}`, '--body-file', body],
  };
}
function instance(name, { pin = null } = {}) {
  const base = scratch(name);
  const origin = path.join(base, 'origin.git');
  const root = bareProject(base, name);
  editSettings(root, (s) => ({ ...s, forge: 'git', upstream_base: 'v1.0.0' }));
  if (pin) for (const [f, text] of Object.entries(pairOf(pin))) fs.writeFileSync(path.join(root, 'docs/devteam', f), text);
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  g(['remote', 'add', 'origin', origin], root);
  g(['add', '-A'], root);
  g(['commit', '-qm', `init at v1.0.0, ${pin ? `pinning ${pin}` : 'no pin'}`], root);
  g(['push', '-q', '-u', 'origin', 'main'], root);
  return { ...checkout(root, base), origin };
}
// a second checkout of an instance's origin (another machine's, or the owner's laptop): it follows main by pulling
function secondCheckout(I, name) {
  const root = path.join(I.base, name);
  g(['clone', '-q', I.origin, root], I.base);
  return checkout(root, I.base);
}
const strip = (t) => t.replace(/\n$/, '');
const kitFile = (p) => p.startsWith('docs/devteam/') && notKitOwn(p.slice('docs/devteam/'.length));
// The copy: every kit file upstream changed since the checkout's upstream_base, byte for byte from the tag, and
// every kit file it deleted deleted; then upstream_base set to the tag
function copyKit(w, tag) {
  const baseTag = JSON.parse(/```json devteam\n([\s\S]*?)\n```/.exec(fs.readFileSync(settingsFile(w), 'utf8'))[1]).upstream_base;
  for (const line of g(['diff', '--name-status', '--no-renames', baseTag, tag, '--', 'docs/devteam'], UP.dir).split('\n').filter(Boolean)) {
    const [st, f] = line.split('\t');
    if (!kitFile(f)) continue;
    if (st === 'D') { g(['rm', '-q', '-f', f], w); continue; }
    fs.mkdirSync(path.dirname(path.join(w, f)), { recursive: true });
    fs.writeFileSync(path.join(w, f), execFileSync('git', ['show', `${tag}:${f}`], { cwd: UP.dir, maxBuffer: 256 * 1024 * 1024 }));
  }
  editSettings(w, (s) => ({ ...s, upstream_base: tag }));
}
// a sync as the supervisor runs it: chore start (which pins), the copy, chore pr, merge --chore
function sync(I, tag) {
  const s = I.ok(['chore', 'start', `devteam-sync-${tag}`]);
  const w = s.stdout.trim().split('\n').at(-1);
  assert.ok(fs.existsSync(path.join(w, 'docs/devteam')), `chore start made its worktree (${s.out})`);
  copyKit(w, tag);
  I.ok(['chore', 'pr', `devteam-sync-${tag}`, '--title', `sync the kit to ${tag}`]);
  const m = I.dt(I.mergeArgs(tag));
  return { said: s.stderr, w, m };
}
// a merge's stdout: its before-merge install's own line (--into its folder, no "pin: " before it) comes before
// "merged"
const installedBefore = (m, v) => {
  const at = m.stdout.search(new RegExp(`^package install: installed @sanctuarycomputer/devteam@${v.replace(/\./g, '\\.')} into \\S*/\\.kit/${v.replace(/\./g, '\\.')}-[0-9a-f]{12} \\(layout 2\\), verified`, 'm'));
  return at >= 0 && at < m.stdout.search(/^merged /m);
};
// the install finished before the landing: its verified.json was written (at) before the instance's origin took the
// merge (the bare origin's refs/heads/main, which only the landing's push writes)
const verifiedBeforeLanding = (I, v) => {
  const at = Date.parse(I.record(folderOf(v)).at);
  const landed = fs.statSync(path.join(I.origin, 'refs', 'heads', 'main')).mtimeMs;
  return { ok: at < landed, at: new Date(at).toISOString(), landed: new Date(landed).toISOString() };
};

// ---- a dashboard: under a while loop, as the box runs it (kitHandOver: exit), in a process group of its own that
// a watcher ends when this test process goes
const KILLER = `const g = Number(process.argv[1]); const end = () => { try { process.kill(-g, 'SIGKILL'); } catch {} process.exit(0); };
process.stdin.on('end', end); process.stdin.on('close', end); process.stdin.on('error', end); process.stdin.resume();`;
const hello = async (port, ms = 5000) => { try { const r = await fetch(`http://127.0.0.1:${port}/api/hello`, { signal: AbortSignal.timeout(ms) }); return r.ok ? await r.json() : null; } catch { return null; } };
async function dashboard(C) {
  const port = await freePort();
  // the watcher's clock (DEVTEAM_TEST_KIT_WATCH_CLOCK): ms added to it, so its ten-minute back-off can pass
  const clock = path.join(C.base, `clock-${port}`);
  fs.writeFileSync(clock, '0\n');
  const loop = `while kill -0 ${process.pid} 2>/dev/null && [ -d '${C.root}' ]; do '${process.execPath}' '${C.script}' dashboard --port ${port}; sleep 1; done`;
  const env = { ...C.env, DEVTEAM_KIT_WATCH_MS: '500', DEVTEAM_TEST: '1', DEVTEAM_TEST_KIT_WATCH_CLOCK: clock };
  const p = spawn('sh', ['-c', loop], { cwd: C.root, env, stdio: 'ignore', detached: true });
  p.on('error', () => {});
  const w = spawn(process.execPath, ['-e', KILLER, String(p.pid)], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] });
  w.on('error', () => {});
  w.stdin.on('error', () => {});
  w.unref();
  w.stdin.unref();
  p.unref();
  const end = async () => {
    try { w.kill('SIGKILL'); } catch {}
    w.stdin.destroy();
    for (let i = 0; i < 200; i++) { try { process.kill(-p.pid, 'SIGKILL'); } catch { break; } await sleep(50); }
  };
  ends.push(end);
  const log = () => { try { return fs.readFileSync(path.join(C.root, 'docs/devteam/run/dashboard.log'), 'utf8'); } catch { return ''; } };
  const starts = () => log().split('\n').filter((l) => / started (\(kit [\w.]+\) )?on http/.test(l)).map((l) => ({ pid: Number(l.match(/\[(\d+)\]/)?.[1]), line: l }));
  // a crash (the loop would start it again) or an install's script run is said at once, not left to a timeout
  const up = async (what, ms) => within(async () => {
    const r = ranInstall();
    if (r) assert.fail(`${what}: a process ran the layout-1 install's script (${r.trim()})`);
    const c = /^.*crashed.*$/m.exec(log());
    if (c) assert.fail(`${what}: the dashboard crashed (${c[0].slice(0, 300)})`);
    return hello(port);
  }, what, ms);
  // what each process the loop started runs: its script, read while it lives
  const seen = new Map();
  const look = () => { for (const s of starts()) if (!seen.has(s.pid)) { try { seen.set(s.pid, { argv: fs.readFileSync(`/proc/${s.pid}/cmdline`, 'utf8').split('\0').filter(Boolean), line: s.line }); } catch {} } };
  const timer = setInterval(look, 100);
  timer.unref();
  await up('the looped dashboard', 120000);
  look();
  const script = (pid) => { const a = seen.get(pid)?.argv?.[1]; try { return a && fs.realpathSync(a); } catch { return a; } };
  return { port, clock, log, starts, seen, look, up, script, end: async () => { clearInterval(timer); await end(); } };
}
const tail = (D) => `; its log ends:\n${D.log().slice(-2500)}`;

const A = instance('switched', { pin: '1.0.0' });
const B = instance('nopin');
let WT, P, DP, Q, DQ;

test('S1 the candidate: A, pinning layout 1, syncs v1.1.0: merge installs it before merging and switches current; the hub follows; devteam.mjs whoami then runs the installed CLI', { timeout: 280000 }, async () => {
  // A's layout-1 pin, installed (unused) as a sync would have: what a revert switches back to
  A.ok(['package', 'install']);
  assert.equal(A.current(), folderOf('1.0.0'), "A's .kit/current names its layout-1 pin");
  // before the switch: a worktree branched from main, a second checkout of the origin, and a dashboard there
  WT = path.join(A.base, 'wt-before');
  g(['worktree', 'add', '-q', '-b', 'before-the-switch', WT, 'main'], A.root);
  P = secondCheckout(A, 'pulled');
  DP = await dashboard(P);
  assert.equal(DP.script(DP.starts()[0]?.pid), fs.realpathSync(P.script), `P's dashboard runs P's single file (${DP.starts().map((s) => s.line).join(' | ')})`);
  const before = A.tip();
  const s = sync(A, 'v1.1.0');
  assert.match(s.said, /package pin v1\.1\.0: pinned @sanctuarycomputer\/devteam@1\.1\.0 \(layout 2, sha512-/, 'S1 chore start pinned the candidate');
  assert.equal(s.m.status, 0, `S1 the sync merges: ${s.m.out}`);
  assert.notEqual(A.tip(), before, 'S1 main moved');
  assert.match(s.m.stdout, /pin: @sanctuarycomputer\/devteam@1\.1\.0 \(layout 2\) is the registry's, with its provenance; it installs before the merge/, 'S1 merge checked the pin strict');
  assert.ok(installedBefore(s.m, '1.1.0'), `S1 merge installed the candidate before merging (${s.m.stdout})`);
  const vb = verifiedBeforeLanding(A, '1.1.0');
  assert.ok(vb.ok, `S1 the candidate was verified (${vb.at}) before main took the merge (${vb.landed})`);
  assert.equal(A.atMain('package-lock.json'), strip(pairOf('1.1.0')['package-lock.json']), "S1 main pins the candidate");
  assert.equal(A.current(), folderOf('1.1.0'), 'S1 .kit/current switched to the candidate');
  const rec = A.record(folderOf('1.1.0'));
  assert.deepEqual([rec.version, rec.layout, rec.integrity, rec.integrity_ok, rec.provenance_ok, rec.provenance.commit], ['1.1.0', 2, integrityOf('1.1.0'), true, true, UP.commits['1.1.0']], "S1 the candidate's verified.json");
  assert.equal(hubCurrent(), folderOf('1.1.0'), "S1 the hub's current moved to the candidate");
  A.catchUp();
  assert.equal(fs.readFileSync(A.script, 'utf8').split('\n')[1], MARK, "S1 A's devteam.mjs is now the launcher");
  const w = A.traced(['whoami']);
  assert.equal(w.status, 0, `S1 whoami runs: ${w.out}`);
  assert.deepEqual(w.trace, [fs.realpathSync(A.script), A.installed('1.1.0')], `S1 whoami ran A's launcher, then the installed CLI (${w.trace.join(' | ')})`);
  assert.match(w.stdout, new RegExp(`home=${A.root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} `), `S1 the installed CLI takes A as its home (${w.stdout})`);
  assert.equal(ranInstall(), null, "S1 nothing ran the layout-1 install");
});

test('S2 after the switch: the worktree branched before it runs main\'s install; P, pulled to the candidate without merge, holds its single-file dashboard and its launcher installs first; the dashboard restarts only once current is the candidate', { timeout: 280000 }, async () => {
  // WT's own script, as a worker there runs it
  const wt = spawnSync(process.execPath, [path.join(WT, SCRIPTS, 'devteam.mjs'), 'whoami'], { cwd: WT, env: { ...A.env, DEVTEAM_ROLE: 'supervisor', NODE_OPTIONS: `--require ${TRACE_CJS}`, K971_TRACE: path.join(tmp, 'trace-wt') }, encoding: 'utf8', timeout: 120000 });
  const wtTrace = fs.readFileSync(path.join(tmp, 'trace-wt'), 'utf8').split('\n').filter(Boolean).map((l) => fs.realpathSync(l));
  assert.equal(wt.status, 0, `S2 whoami in the worktree runs: ${wt.stdout}${wt.stderr}`);
  assert.equal(fs.readFileSync(path.join(WT, SCRIPTS, 'devteam.mjs'), 'utf8').split('\n')[1] === MARK, false, "S2 the worktree's devteam.mjs is the single file it branched with");
  assert.deepEqual(wtTrace, [fs.realpathSync(path.join(WT, SCRIPTS, 'devteam.mjs')), fs.realpathSync(A.script), A.installed('1.1.0')], `S2 the worktree's single file ran main's launcher, which ran main's install (${wtTrace.join(' | ')})`);
  // P pulls main (now the candidate) while the registry is down: its dashboard sees the kit change and holds
  const first = DP.starts().at(-1);
  await reg.fail('unreachable');
  try {
    g(['pull', '-q', '--ff-only'], P.root);
    assert.equal(fs.readFileSync(P.script, 'utf8').split('\n')[1], MARK, "S2 P's devteam.mjs is now the launcher");
    await within(() => /kit watch: kit files changed [^\n]*: waiting for docs\/devteam\/\.kit\/current to name main's pin 1\.1\.0-[0-9a-f]{12} \(it names nothing\) before restarting/.test(DP.log()), "S2 P's dashboard holds its restart until current names main's pin", 60000).catch((e) => { throw new Error(`${e.message}${tail(DP)}`); });
    await within(() => /kit watch: package install failed for @sanctuarycomputer\/devteam@1\.1\.0 /.test(DP.log()), "S2 the watcher's install failed (the registry is down)", 60000).catch((e) => { throw new Error(`${e.message}${tail(DP)}`); });
    await sleep(3000);
    assert.doesNotMatch(DP.log(), /restarting: /, `S2 no restart while current isn't main's pin${tail(DP)}`);
    assert.equal(DP.starts().at(-1)?.pid, first?.pid, 'S2 the same process serves on');
    await DP.up('S2 the held dashboard answers', 30000);
    // the launcher can't install with the registry down: it runs nothing and says so
    const down = P.traced(['whoami']);
    assert.notEqual(down.status, 0, `S2 whoami refuses with no install: ${down.out}`);
    assert.match(down.stderr, /can't run @sanctuarycomputer\/devteam@1\.1\.0, which main pins \(layout 2\); nothing ran/, 'S2 the launcher says nothing ran, and why');
    assert.ok(!down.trace.some((t) => t.includes(`${path.sep}.kit${path.sep}`)), `S2 nothing from .kit ran (${down.trace.join(' | ')})`);
  } finally { await reg.fail(null); }
  assert.equal(P.current(), null, 'S2 P has no install yet');
  // the registry back: P's launcher installs main's pin first, then runs it
  const r = P.traced(['whoami']);
  assert.equal(r.status, 0, `S2 whoami in P runs: ${r.out}`);
  assert.match(r.stderr, /main pins @sanctuarycomputer\/devteam@1\.1\.0 \(layout 2\), but [^\n]*: installing it first/, 'S2 the launcher installs first');
  assert.equal(P.current(), folderOf('1.1.0'), "S2 P's current names the candidate");
  assert.equal(r.trace.at(-1), P.installed('1.1.0'), `S2 then it ran P's install (${r.trace.join(' | ')})`);
  assert.equal(r.trace[0], fs.realpathSync(P.script), 'S2 from P\'s launcher');
  // the dashboard, held until now, restarts into the install
  await within(() => DP.starts().length > 1, "S2 P's dashboard restarted once current named the candidate", 60000).catch((e) => { throw new Error(`${e.message}${tail(DP)}`); });
  assert.match(DP.log(), /restarting: [^\n]*docs\/devteam\/\.kit\/current switched to 1\.1\.0-/, `S2 the restart names current's switch${tail(DP)}`);
  await DP.up("S2 P's restarted dashboard answers", 60000);
  DP.look();
  const live = DP.starts().at(-1);
  assert.equal(DP.script(live.pid), P.installed('1.1.0'), `S2 the restarted dashboard runs P's install (${JSON.stringify(DP.seen.get(live.pid))})`);
  assert.equal(DP.starts().length, 2, `S2 it restarted once (${DP.starts().map((s) => s.line).join(' | ')})`);
  await DP.end();
});

test("S3 a revert of the candidate's sync, merged with an owner's answer, switches A's current back and main's single file runs", { timeout: 280000 }, async () => {
  const synced = A.tip();
  // a worktree branched after the switch: its devteam.mjs is the launcher
  const WT2 = path.join(A.base, 'wt-after');
  g(['worktree', 'add', '-q', '-b', 'after-the-switch', WT2, 'main'], A.root);
  assert.equal(fs.readFileSync(path.join(WT2, SCRIPTS, 'devteam.mjs'), 'utf8').split('\n')[1], MARK, "S3 the worktree branched after the switch holds the launcher");
  const parents = g(['rev-list', '--parents', '-n', '1', synced], A.root).split(' ').length - 1;
  const s = A.ok(['chore', 'start', 'revert-the-switch']);
  const w = s.stdout.trim().split('\n').at(-1);
  g(['revert', '--no-edit', ...(parents > 1 ? ['-m', '1'] : []), synced], w);
  A.ok(['chore', 'pr', 'revert-the-switch', '--title', 'revert the sync to v1.1.0']);
  const q = A.answered();
  const m = A.dt(['merge', '--chore', 'revert-the-switch', '--title', 'chore-revert-the-switch: revert the sync to v1.1.0', '--body-file', body, '--approved', q]);
  assert.equal(m.status, 0, `S3 the revert merges: ${m.out}`);
  assert.equal(A.atMain('package-lock.json'), strip(pairOf('1.0.0')['package-lock.json']), 'S3 main pins 1.0.0 again');
  await within(() => A.current() === folderOf('1.0.0'), "S3 A's current switched back to 1.0.0", 30000);
  assert.equal(hubCurrent(), folderOf('1.1.0'), "S3 the hub's current stays (it only moves to a newer layout 2)");
  A.catchUp();
  assert.notEqual(fs.readFileSync(A.script, 'utf8').split('\n')[1], MARK, "S3 A's devteam.mjs is the single file again");
  const r = A.traced(['whoami']);
  assert.equal(r.status, 0, `S3 whoami runs: ${r.out}`);
  assert.deepEqual(r.trace, [fs.realpathSync(A.script)], `S3 main's single file ran, nothing else (${r.trace.join(' | ')})`);
  // the worktree branched after the switch: its launcher sees main's layout-1 pin and runs main's single file
  const t2 = path.join(tmp, 'trace-wt-after');
  const w2 = spawnSync(process.execPath, [path.join(WT2, SCRIPTS, 'devteam.mjs'), 'whoami'], { cwd: WT2, env: { ...A.env, DEVTEAM_ROLE: 'supervisor', NODE_OPTIONS: `--require ${TRACE_CJS}`, K971_TRACE: t2 }, encoding: 'utf8', timeout: 120000 });
  const w2Trace = fs.readFileSync(t2, 'utf8').split('\n').filter(Boolean).map((l) => fs.realpathSync(l));
  assert.equal(w2.status, 0, `S3 whoami in the worktree branched after the switch runs: ${w2.stdout}${w2.stderr}`);
  assert.deepEqual(w2Trace, [fs.realpathSync(path.join(WT2, SCRIPTS, 'devteam.mjs')), fs.realpathSync(A.script)], `S3 its launcher ran main's single file (${w2Trace.join(' | ')})`);
  assert.equal(ranInstall(), null, 'S3 nothing ran the layout-1 install');
});

// the commands B runs with no pin, each through its launcher and main's sibling cli.mjs
const COMMANDS = [['whoami'], ['hello', '--json'], ['status'], ['help'], ['log', '--json'], ['metrics', '--json'], ['package', 'status', '--json'], ['settings', '--get', 'forge'], ['questions'], ['ready'], ['validate']];
test('S4 B, with no pin, takes the candidate as an older kit landed it: main pins nothing, and every command runs main\'s cli.mjs', { timeout: 280000 }, async () => {
  copyKit(B.root, 'v1.1.0');
  g(['add', '-A'], B.root);
  g(['commit', '-qm', 'sync the kit to v1.1.0 (as an older kit merged it: no pin)'], B.root);
  g(['push', '-q', 'origin', 'main'], B.root);
  assert.equal(B.atMain('package.json'), null, 'S4 main pins nothing');
  assert.equal(fs.readFileSync(B.script, 'utf8').split('\n')[1], MARK, "S4 B's devteam.mjs is the launcher");
  const cli = fs.realpathSync(path.join(B.root, SCRIPTS, 'cli.mjs'));
  for (const c of COMMANDS) {
    const r = B.traced(c);
    assert.equal(r.status, 0, `S4 ${c.join(' ')} works: ${r.out.slice(0, 2000)}`);
    assert.deepEqual(r.trace.slice(0, 2), [fs.realpathSync(B.script), cli], `S4 ${c.join(' ')} ran B's launcher, then main's cli.mjs (${r.trace.join(' | ')})`);
    assert.ok(!r.trace.some((t) => t.includes(`${path.sep}.kit${path.sep}`)), `S4 ${c.join(' ')}: nothing from .kit ran`);
  }
  // arguments, stdout, stderr and the exit status pass through: a failing command fails the same through the launcher
  const bad = ['ticket', 'show', 'no-such-ticket'];
  const via = B.dt(bad);
  const direct = spawnSync(process.execPath, [cli, ...bad], { cwd: B.root, env: { ...B.env, DEVTEAM_ROLE: 'supervisor' }, encoding: 'utf8', timeout: 120000 });
  assert.notEqual(via.status, 0, `S4 a failing command fails through the launcher: ${via.out}`);
  assert.deepEqual([via.status, via.stdout, via.stderr], [direct.status, direct.stdout, direct.stderr], 'S4 its status, stdout and stderr are main cli.mjs\'s own');
  assert.equal(B.current(), null, 'S4 B has no install');
});

test('S5 B\'s next sync (v1.1.1) writes the pin, installs before merging and switches; Q, pulled to it without merge, holds its dashboard (the tree\'s code) until current names the pin', { timeout: 280000 }, async () => {
  Q = secondCheckout(B, 'pulled');
  DQ = await dashboard(Q);
  assert.equal(DQ.script(DQ.starts()[0]?.pid), fs.realpathSync(path.join(Q.root, SCRIPTS, 'cli.mjs')), `S5 Q's dashboard runs Q's cli.mjs, the tree's code (${DQ.starts().map((x) => x.line).join(' | ')})`);
  const s = sync(B, 'v1.1.1');
  assert.match(s.said, /package pin v1\.1\.1: pinned @sanctuarycomputer\/devteam@1\.1\.1 \(layout 2, sha512-/, "S5 B's next sync writes the pin");
  assert.equal(s.m.status, 0, `S5 it merges: ${s.m.out}`);
  assert.ok(installedBefore(s.m, '1.1.1'), `S5 installed before the merge (${s.m.stdout})`);
  const vb = verifiedBeforeLanding(B, '1.1.1');
  assert.ok(vb.ok, `S5 1.1.1 was verified (${vb.at}) before main took the merge (${vb.landed})`);
  assert.equal(B.atMain('package-lock.json'), strip(pairOf('1.1.1')['package-lock.json']), 'S5 main pins 1.1.1');
  assert.equal(B.current(), folderOf('1.1.1'), "S5 B's current switched to 1.1.1");
  assert.equal(hubCurrent(), folderOf('1.1.1'), "S5 the hub's current moved to 1.1.1");
  B.catchUp();
  const w = B.traced(['whoami']);
  assert.equal(w.status, 0, `S5 whoami runs: ${w.out}`);
  assert.deepEqual(w.trace, [fs.realpathSync(B.script), B.installed('1.1.1')], `S5 whoami ran B's launcher, then the install (${w.trace.join(' | ')})`);
  // Q pulls main while the registry is down: its dashboard, the tree's watcher, holds
  const first = DQ.starts().at(-1);
  await reg.fail('unreachable');
  try {
    g(['pull', '-q', '--ff-only'], Q.root);
    await within(() => /kit watch: kit files changed [^\n]*: waiting for docs\/devteam\/\.kit\/current to name main's pin 1\.1\.1-[0-9a-f]{12} \(it names nothing\) before restarting/.test(DQ.log()), "S5 Q's dashboard holds until current names main's pin", 60000).catch((e) => { throw new Error(`${e.message}${tail(DQ)}`); });
    await within(() => /kit watch: package install failed for @sanctuarycomputer\/devteam@1\.1\.1 /.test(DQ.log()), "S5 the watcher's install failed (the registry is down)", 60000).catch((e) => { throw new Error(`${e.message}${tail(DQ)}`); });
    await sleep(3000);
    assert.doesNotMatch(DQ.log(), /restarting: /, `S5 no restart while current isn't main's pin${tail(DQ)}`);
    assert.equal(DQ.starts().at(-1)?.pid, first?.pid, 'S5 the same process serves on');
    await DQ.up('S5 the held dashboard answers', 30000);
  } finally { await reg.fail(null); }
  assert.equal(Q.current(), null, 'S5 Q has no install yet');
  // the registry back and ten minutes passed on the watcher's clock: it installs, current switches, it restarts
  fs.writeFileSync(DQ.clock, `${11 * 60000}\n`);
  await within(() => Q.current() === folderOf('1.1.1'), "S5 Q's watcher installed main's pin", 60000).catch((e) => { throw new Error(`${e.message}${tail(DQ)}`); });
  await within(() => DQ.starts().length > 1, "S5 Q's dashboard restarted once current named the pin", 60000).catch((e) => { throw new Error(`${e.message}${tail(DQ)}`); });
  assert.match(DQ.log(), /restarting: [^\n]*docs\/devteam\/\.kit\/current switched to 1\.1\.1-/, `S5 the restart names current's switch${tail(DQ)}`);
  await DQ.up("S5 Q's restarted dashboard answers", 60000);
  DQ.look();
  const live = DQ.starts().at(-1);
  assert.match(live.line, /started \(kit 1\.1\.1\) on http/, `S5 it runs 1.1.1 (${live.line})`);
  assert.equal(DQ.script(live.pid), Q.installed('1.1.1'), `S5 the restarted dashboard runs Q's install (${JSON.stringify(DQ.seen.get(live.pid))})`);
  await DQ.end();
});

test('S6 a later bump (v1.1.2), run by the installed CLI, installs before merging and switches; the hub follows', { timeout: 280000 }, async () => {
  const s = sync(B, 'v1.1.2');
  assert.match(s.said, /package pin v1\.1\.2: pinned @sanctuarycomputer\/devteam@1\.1\.2 \(layout 2, sha512-/, 'S6 chore start pinned the bump');
  assert.equal(s.m.status, 0, `S6 the bump merges: ${s.m.out}`);
  assert.ok(installedBefore(s.m, '1.1.2'), `S6 installed before the merge (${s.m.stdout})`);
  const vb = verifiedBeforeLanding(B, '1.1.2');
  assert.ok(vb.ok, `S6 1.1.2 was verified (${vb.at}) before main took the merge (${vb.landed})`);
  assert.equal(B.current(), folderOf('1.1.2'), "S6 B's current switched to 1.1.2");
  assert.equal(hubCurrent(), folderOf('1.1.2'), "S6 the hub's current moved to 1.1.2");
  B.catchUp();
  const w = B.traced(['whoami']);
  assert.equal(w.status, 0, `S6 whoami runs: ${w.out}`);
  assert.deepEqual(w.trace, [fs.realpathSync(B.script), B.installed('1.1.2')], `S6 whoami ran the 1.1.2 install (${w.trace.join(' | ')})`);
});
