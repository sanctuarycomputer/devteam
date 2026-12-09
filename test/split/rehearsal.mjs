#!/usr/bin/env node
// The cutover rehearsal (kit-897; kit-package@1, kit-sync@2 "The rehearsal tries", kit-install@2's GitHub source).
// Against a scratch copy, in a work folder of its own: the tree at <sha> (split, verify clean), a real release
// candidate packed from it by the tree's own package-check.mjs, served with two (here four) earlier layout-1 releases
// as GitHub release assets by the kit's fake GitHub, and two scratch instances with package_source github driven
// through every case below. npm is never the source: after each install the fake's request log is read, and an
// install that asked npm's registry fails its case.
//   node test/split/rehearsal.mjs --at <sha> [--repo <dir>] [--work <dir>] [--cases <id,...>] [--apps <dir>]
//                                 [--json]
//   node test/split/rehearsal.mjs --at <sha> --tree-branch <name>   (the tree stage only: no pack, no case)
//   node test/split/rehearsal.mjs --list                             (CASES and TRIES as JSON; nothing run)
// Logs `case <id> <name>: ok` or `case <id> <name>: FAIL <why>`, then `rehearsal: <n> cases, <f> failed at <sha12>`.
// Exit 0 every case ran and passed, 1 any failed, 2 refused (nothing run). Node 24 (the apps build), git, tar, npm.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const CASES = [
  ['K1', 'layout1-syncs'], ['K2', 'unreachable'], ['K3', 'approved-pin-checked'], ['K4', 'r-install-fails'],
  ['K5', 'r-sync'], ['K6', 'pre-branched-worktree'], ['K7', 'pulled-without-merge'], ['K8', 'dashboard-across'],
  ['K9', 'stale-lib-module'], ['K10', 'revert'], ['K11', 'no-pin'], ['K12', 'no-pin-next-sync'],
  ['K13', 'bump-after-r'], ['K14', 'branch-in-flight'], ['K15', 'github-only'],
];
// kit-sync@2's "The rehearsal tries" (the spine design), each item and the cases that try it
export const TRIES = [
  ['several syncs pinning layout-1 versions unused, one with the registry unreachable (the sync merges, a finding is raised)', ['K1', 'K2']],
  ['an --approved sync, whose pin is still checked', ['K3']],
  ["R's sync from its worktree before the merge, from main after it, and with an install that fails before the merge (refused)", ['K5', 'K4']],
  ['main pulled to R without merge (the launcher installs first)', ['K7']],
  ["a dashboard running the single file across R's merge (it restarts only once current is R)", ['K8']],
  ['an instance without the pin syncing R, then its next sync', ['K11', 'K12']],
  ["the revert of R's sync", ['K10']],
  ['a later version-bump sync after R', ['K13']],
  ["the hub pointer's first switch", ['K5']],
];
// cases run only when --cases names them: the env probe (the test file's isolation check)
export const EXTRA = [['E0', 'env-probe']];
const NAMES = Object.fromEntries([...CASES, ...EXTRA]);
// what a case needs run before it (it runs them, and logs them); K5 assumes main still pins layout 1 (K1)
const DEPS = { K5: ['K1'], K6: ['K5'], K7: ['K5', 'K8'], K8: ['K5', 'K7'], K9: ['K5'], K10: ['K1', 'K5'], K12: ['K11'], K13: ['K12'] };
// the cases that need the candidate, the fake GitHub and an instance (K15 audits the fake's request log)
const INSTANCE = new Set(['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'K8', 'K9', 'K10', 'K11', 'K12', 'K13', 'K15']);

// ---- arguments and refusals (exit 2, nothing run) -----------------------------------------------------------
const argv = process.argv.slice(2);
const refuse = (s) => { process.stderr.write(`rehearsal: refusing: ${s}\n`); process.exit(2); };
const KNOWN_OPTS = ['at', 'repo', 'work', 'cases', 'apps', 'tree-branch'];
const opts = {}; let json = false, list = false;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--json') { json = true; continue; }
  if (a === '--list') { list = true; continue; }
  if (!a.startsWith('--') || !KNOWN_OPTS.includes(a.slice(2))) refuse(`unknown argument ${JSON.stringify(a)} (usage: rehearsal.mjs --at <sha> [--repo <dir>] [--work <dir>] [--cases <id,...>] [--apps <dir>] [--tree-branch <name>] [--json])`);
  const v = argv[i + 1];
  if (v === undefined || v.startsWith('--')) refuse(`${a} needs a value`);
  opts[a.slice(2)] = v; i++;
}
// the test-only switch: one case fails on purpose, honoured only under DEVTEAM_TEST (read before the scrub)
const BREAK = process.env.DEVTEAM_TEST ? (process.env.DEVTEAM_TEST_REHEARSAL_BREAK ?? null) : null;
// test-only: the tree's docs/devteam/.npmignore written as kit-1427 is expected to write it (a stand-in, so the
// stages after pack can be seen before kit-1427 lands); the runner never sets it
const OVERLAY_FIX = process.env.DEVTEAM_TEST ? (process.env.DEVTEAM_TEST_REHEARSAL_OVERLAY_FIX ?? null) : null;
// test-only: a tree an earlier run made at the same sha, copied instead of split again (the box is slow)
const REUSE_TREE = process.env.DEVTEAM_TEST ? (process.env.DEVTEAM_TEST_REHEARSAL_TREE ?? null) : null;
// nothing of the caller's session reaches a child: DEVTEAM_*, GIT_*, npm_config_*, NODE_OPTIONS, TMUX*
for (const k of Object.keys(process.env)) if (/^DEVTEAM_/.test(k) || /^GIT_/.test(k) || /^npm_config_/i.test(k) || k === 'NODE_OPTIONS' || /^TMUX/.test(k)) delete process.env[k];
const plainGit = (args, o = {}) => spawnSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 30, ...o });
if (list) {
  if (Object.keys(opts).length || json) refuse('--list takes no other argument');
  process.stdout.write(`${JSON.stringify({ cases: CASES.map(([id, name]) => ({ id, name })), tries: TRIES.map(([item, cases]) => ({ item, cases })) }, null, 2)}\n`);
  process.exit(0);
}
if (!opts.at) refuse('--at <sha> is required');
const repo = (() => {
  const r = plainGit(['-C', path.resolve(opts.repo ?? here), 'rev-parse', '--show-toplevel']);
  if (r.status !== 0) refuse(`--repo ${opts.repo ?? here} is not a git checkout`);
  return fs.realpathSync(r.stdout.trim());
})();
const shaR = plainGit(['-C', repo, 'rev-parse', '--verify', '--quiet', `${opts.at}^{commit}`]);
if (shaR.status !== 0) refuse(`--at ${opts.at} is not a commit in ${repo}`);
const SHA = shaR.stdout.trim();
let selected;
if (opts.cases) {
  selected = opts.cases.split(',').map((s) => s.trim()).filter(Boolean);
  const bad = selected.filter((c) => !NAMES[c]);
  if (bad.length || !selected.length) refuse(`--cases names no case ${bad.join(', ') || '(empty)'} (cases: ${[...CASES, ...EXTRA].map(([id]) => id).join(', ')})`);
} else selected = opts['tree-branch'] ? [] : CASES.map(([id]) => id);
if (opts['tree-branch'] && (opts.cases || opts.apps)) refuse('--tree-branch runs the tree stage only: it takes no --cases or --apps');
// the closure, in the cases' order
const want = new Set();
const add = (c) => { if (want.has(c)) return; want.add(c); for (const d of DEPS[c] ?? []) add(d); };
selected.forEach(add);
const ORDER = [...EXTRA, ...CASES].map(([id]) => id).filter((c) => want.has(c));
if (opts['tree-branch'] && plainGit(['-C', repo, 'check-ref-format', '--branch', opts['tree-branch']]).status !== 0) refuse(`--tree-branch ${opts['tree-branch']} is not a branch name`);
if (opts['tree-branch'] && plainGit(['-C', repo, 'rev-parse', '--verify', '--quiet', `refs/heads/${opts['tree-branch']}`]).status === 0) refuse(`the branch ${opts['tree-branch']} exists in ${repo}`);
if (opts.apps && !(fs.existsSync(opts.apps) && fs.statSync(opts.apps).isDirectory())) refuse(`--apps ${opts.apps} is not a folder`);
// --work: new or empty, outside the repo (and the script's own checkout) and the real ~/.devteam (by its path
// alone: it is never read)
const inside = (p, dir) => p === dir || p.startsWith(dir + path.sep);
const realish = (p) => { let q = path.resolve(p); const rest = []; while (!fs.existsSync(q)) { rest.unshift(path.basename(q)); q = path.dirname(q); } return path.join(fs.realpathSync(q), ...rest); };
const WORK = opts.work ? realish(opts.work) : null;
if (WORK) {
  const own = plainGit(['-C', here, 'rev-parse', '--show-toplevel']).stdout?.trim();
  for (const r of [repo, own && fs.realpathSync(own)].filter(Boolean)) if (inside(WORK, r)) refuse(`--work ${WORK} is inside the repo ${r}`);
  const dt = path.join(os.homedir(), '.devteam');
  if (inside(WORK, dt) || inside(WORK, realish(dt))) refuse(`--work ${WORK} is under the real ~/.devteam`);
  if (plainGit(['-C', path.dirname(WORK), 'rev-parse', '--show-toplevel']).status === 0 && fs.existsSync(path.dirname(WORK))) refuse(`--work ${WORK} is inside a git repo (split.mjs refuses --out there)`);
  if (fs.existsSync(WORK) && (!fs.statSync(WORK).isDirectory() || fs.readdirSync(WORK).length)) refuse(`--work ${WORK} is not a new or empty folder`);
}
const work = WORK ?? fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-rehearsal-')));
fs.mkdirSync(work, { recursive: true });

// ---- the log ------------------------------------------------------------------------------------------------
const LOG = path.join(work, 'rehearsal.log');
const say = (s) => { fs.appendFileSync(LOG, `${s}\n`); (json ? process.stderr : process.stdout).write(`${s}\n`); };
const oneLine = (s, n = 1500) => String(s).replace(/\s*\n\s*/g, ' | ').slice(0, n);
say(`rehearsal: at ${SHA} in ${repo}, work ${work}, ${opts['tree-branch'] ? `tree only, onto a new branch ${opts['tree-branch']}` : `cases ${ORDER.join(',')}`}`);
// the script itself, by its blob (the runner's branch carries it beside the tree)
const SELF = fileURLToPath(import.meta.url);
say(`rehearsal: script ${SELF} blob ${plainGit(['hash-object', SELF]).stdout.trim() || '(git hash-object failed)'}`);

// ---- isolation: the env every child gets ----------------------------------------------------------------------
const TMP = path.join(work, 'tmp'), HOME = path.join(work, 'home'), BIN = path.join(work, 'bin'), TMUXD = path.join(work, 'tmux');
for (const d of [TMP, HOME, BIN, TMUXD]) fs.mkdirSync(d, { recursive: true });
process.env.TMPDIR = TMP; // the fake registry and every tool's mkdtemp land under --work
// tmux, if anything runs it: only ever this run's own socket
const realTmux = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, 'tmux')).find((f) => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } });
fs.writeFileSync(path.join(BIN, 'tmux'), realTmux ? `#!/bin/sh\nexec ${JSON.stringify(realTmux)} -S ${JSON.stringify(path.join(work, 'tmux.sock'))} "$@"\n` : '#!/bin/sh\necho "tmux: not installed" >&2\nexit 1\n', { mode: 0o755 });
const portFree = (p) => new Promise((resolve) => { const s = net.createServer(); s.once('error', () => resolve(false)); s.listen(p, '127.0.0.1', () => s.close(() => resolve(true))); });
// a block of 32 ports in 20000-32000, away from 4320: the hub, the instances' base (25 scanned), four dashboards,
// K11's own hub
async function portBlock() {
  for (let k = 0; k < 60; k++) {
    const p = 20000 + 32 * crypto.randomInt(0, 374);
    let ok = true;
    for (let i = 0; i < 32 && ok; i++) ok = await portFree(p + i);
    if (ok) return p;
  }
  throw new Error('no free block of 32 ports in 20000-32000');
}
const PORT = await portBlock();
const dashPorts = [PORT + 26, PORT + 27, PORT + 28, PORT + 29];
const BASE = { ...process.env, HOME, TMPDIR: TMP, TMUX_TMPDIR: TMUXD, PATH: `${BIN}${path.delimiter}${process.env.PATH}`, DEVTEAM_HUB_PORT: String(PORT), DEVTEAM_PORT_BASE: String(PORT + 1) };
let reg = null;
// the env of every kit command: BASE, and the fake's registry, GitHub and CA once it runs (its HOME kept ours)
const kitEnv = () => (reg ? { ...reg.env(BASE), HOME } : { ...BASE });
fs.writeFileSync(path.join(HOME, '.gitconfig'), '[user]\n\temail = t@t\n\tname = t\n[commit]\n\tgpgsign = false\n[tag]\n\tgpgsign = false\n');

// ---- cleanup: dashboards' groups, the fake registry, on exit and on a signal --------------------------------
const groups = new Set();
let closing = false;
async function cleanup() {
  if (closing) return; closing = true;
  for (const g of groups) { try { process.kill(-g, 'SIGKILL'); } catch {} }
  if (reg) { try { await reg.close(); } catch {} }
}
process.on('exit', () => { for (const g of groups) { try { process.kill(-g, 'SIGKILL'); } catch {} } });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { cleanup().finally(() => process.exit(s === 'SIGINT' ? 130 : 143)); });

// ---- helpers ------------------------------------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Stop extends Error {}
class Stop8 extends Error {} // K8 already failed: the rest of its checks would only repeat it
const must = (c, why) => { if (!c) throw new Stop(why); return c; };
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 30, env: BASE, timeout: 600000, ...o });
const g = (args, cwd, o = {}) => {
  const r = run('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'], ...o });
  if (r.status !== 0) throw new Stop(`git ${args.join(' ').slice(0, 200)} failed: ${oneLine(r.stderr, 400)}`);
  return (r.stdout ?? '').trim();
};
async function within(f, what, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await f(); if (v) return v; await sleep(200); }
  throw new Stop(`timed out waiting for ${what}`);
}
const MARK = '// devteam-launcher: kit-package@1';
const REPO = 'sanctuarycomputer/devteam';
const NAME = '@sanctuarycomputer/devteam';
const SCRIPTS = 'docs/devteam/scripts';
const SERVER = `${SCRIPTS}/lib/dashboard/server.mjs`;
const L1 = ['1.0.1', '1.0.2', '1.0.3', '1.0.4'];
const L2 = ['1.1.0', '1.1.1', '1.1.2'];
const VERSIONS = [...L1, ...L2];
const LAYOUT = Object.fromEntries(VERSIONS.map((v) => [v, L2.includes(v) ? 2 : 1]));
const notKitOwn = (rel) => !/^(project|run|\.kit)([\\/]|$)/.test(rel);
const NOTICE = "This kit's pages aren't installed. They return at its next sync.";

// ---- isolation, read back: a child's env (E0 checks it; the log's third line names it in every run) --------------
const PROBE_SRC = "process.stdout.write(JSON.stringify({ home: process.env.HOME, hub: process.env.DEVTEAM_HUB_PORT, base: process.env.DEVTEAM_PORT_BASE, devteam: Object.keys(process.env).filter((k) => k.startsWith('DEVTEAM_')).sort(), git: Object.keys(process.env).filter((k) => k.startsWith('GIT_')), npm: Object.keys(process.env).filter((k) => /^npm_config_/i.test(k)), node_options: process.env.NODE_OPTIONS ?? null, tmux: Object.keys(process.env).filter((k) => /^TMUX($|_PANE)/.test(k)) }))";
function envProbe() {
  const r = run(process.execPath, ['-e', PROBE_SRC], { env: kitEnv(), timeout: 30000 });
  must(r.status === 0, `the probe child failed: ${oneLine(r.stderr)}`);
  return JSON.parse(r.stdout);
}
// the script's own DEVTEAM_*: the ports, and the fake's registry, GitHub and CA once it runs
const OWN_DEVTEAM = new Set(['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_NPM_REGISTRY', 'DEVTEAM_GITHUB_DOWNLOAD', 'DEVTEAM_SIGSTORE_TEST_CA']);
{
  let e = null, why = '';
  try { e = envProbe(); } catch (x) { why = x.message; }
  const leak = e ? e.devteam.filter((k) => !OWN_DEVTEAM.has(k)) : null;
  say(`rehearsal: isolation HOME ${e?.home ?? '?'} hub port ${e?.hub ?? '?'} DEVTEAM_* ${!e ? `unknown (${why})` : leak.length ? `leaked ${leak.join(',')}` : 'none'}`);
}

// ---- the cases' bookkeeping ---------------------------------------------------------------------------------
const results = [];
const done = new Set(); // cases that reached their end state (dependents may run)
// K15's windows: before and after every kit command, git step and failure switch, the request count and a label
let curCase = 'stage';
const marks = [];
const mark = (label) => { if (reg) marks.push({ at: reg.requests().length, label: `${curCase} ${label}` }); };
async function runCase(id, fn) {
  curCase = id;
  mark('(case start)');
  const fails = [];
  const need = (c, why) => { if (!c) fails.push(why); return !!c; };
  const missing = (DEPS[id] ?? []).filter((d) => !done.has(d) && !(DEPS[d] ?? []).includes(id) && ORDER.indexOf(d) < ORDER.indexOf(id));
  let reached = false;
  if (missing.length) fails.push(`prerequisite ${missing.join(', ')} did not finish`);
  else {
    try { await fn(need); reached = true; } catch (e) { fails.push(e instanceof Stop ? e.message : `threw: ${oneLine(e?.stack ?? e, 600)}`); }
  }
  if (BREAK === id) fails.push(`broken on purpose (DEVTEAM_TEST_REHEARSAL_BREAK=${id})`);
  if (reached) done.add(id);
  const ok = !fails.length;
  results.push({ id, name: NAMES[id], ok, why: fails });
  say(`case ${id} ${NAMES[id]}: ${ok ? 'ok' : `FAIL ${oneLine(fails.join('; '), 4000)}`}`);
}

// ---- E0: the env probe ----------------------------------------------------------------------------------------
async function caseE0(need) {
  const e = envProbe();
  say(`env-probe: ${JSON.stringify(e)}`);
  need(inside(e.home, work), `HOME ${e.home} is not inside --work ${work}`);
  need(e.hub !== '4320' && Number(e.hub) >= 20000 && Number(e.hub) < 32000, `the hub port ${e.hub} is 4320 or outside 20000-32000`);
  const leak = e.devteam.filter((k) => !OWN_DEVTEAM.has(k));
  need(!leak.length, `DEVTEAM_* from the caller reached the child: ${leak.join(', ')}`);
  need(!e.git.length && !e.npm.length && e.node_options === null && !e.tmux.length, `GIT_*/npm_config_*/NODE_OPTIONS/TMUX reached the child: ${JSON.stringify(e)}`);
}


// ---- the setup chain, in one helper: the tree, the pack, the upstream, the fake GitHub, the instances ---------
const needTree = ORDER.some((c) => c !== 'E0') || !!opts['tree-branch'];
const needPack = ORDER.some((c) => INSTANCE.has(c));
let stageFail = null;
let A = null, B = null;
const notBuilt = (what) => { throw new Stop(`${what} is not built yet`); };
const SRC = path.join(work, 'src'); // <sha>'s test/: the split tools, package-check, parity, the fake registry
const TREE = path.join(work, 'tree');
function stageTree() {
  fs.mkdirSync(SRC);
  const ar = run('sh', ['-c', `git -C "$1" archive "$2" test | tar -x -C "$3"`, 'sh', repo, SHA, SRC]);
  must(ar.status === 0, `git archive of ${SHA.slice(0, 12)}'s test/ failed: ${oneLine(ar.stderr)}`);
  const split = path.join(SRC, 'test', 'split', 'split.mjs');
  if (REUSE_TREE) { fs.cpSync(REUSE_TREE, TREE, { recursive: true }); say(`stage tree: reused ${REUSE_TREE} (test-only switch; no split, no verify)`); return; }
  const made = run(process.execPath, [split, '--repo', repo, '--split-dir', path.dirname(split), '--at', SHA, '--out', TREE, '--json'], { cwd: work, timeout: 900000 });
  must(made.status === 0, `split.mjs exited ${made.status}: ${oneLine(made.stderr)}`);
  const rep = JSON.parse(made.stdout);
  say(`stage tree: split stale: ${JSON.stringify(rep.stale)}`);
  must(Array.isArray(rep.stale) && !rep.stale.length, 'the tree has stale overlay items');
  const ver = run(process.execPath, [split, '--repo', repo, '--split-dir', path.dirname(split), '--verify', '--at', SHA, '--tree', TREE, '--json'], { cwd: work, timeout: 900000 });
  let v = null; try { v = JSON.parse(ver.stdout); } catch {}
  must(ver.status === 0 && v?.clean === true, `verify not clean (exit ${ver.status}): ${oneLine(JSON.stringify(v?.report ?? ver.stderr), 800)}`);
  say('stage tree: verify clean');
  must(fs.readFileSync(path.join(TREE, SCRIPTS, 'devteam.mjs'), 'utf8').split('\n')[1] === MARK, "the tree's devteam.mjs is not the launcher");
  must(JSON.parse(fs.readFileSync(path.join(TREE, 'package.json'), 'utf8')).devteam?.layout === 2, "the tree's package.json is not layout 2");
}
// the tree as one commit on a parent, in a git dir, with git plumbing and a temporary index (no work tree touched)
function treeCommit(gitDir, parent, msg) {
  const idx = path.join(TMP, `index-${crypto.randomBytes(4).toString('hex')}`);
  const env = { ...BASE, GIT_INDEX_FILE: idx };
  g(['--git-dir', gitDir, '--work-tree', TREE, 'add', '-A', '.'], TREE, { env });
  const tree = g(['--git-dir', gitDir, 'write-tree'], TREE, { env });
  fs.rmSync(idx, { force: true });
  return g(['--git-dir', gitDir, 'commit-tree', tree, '-p', parent, '-m', msg], TREE);
}

// ---- stage pack: the candidate, its bumps, and the layout-1 releases ------------------------------------------
const PACKS = path.join(work, 'packs');
let APPS = null;
let L1DIR = null; // a checkout of <sha>: main's single file, main's package-check
function stageApps() {
  if (opts.apps) { APPS = path.resolve(opts.apps); say(`stage pack: apps from --apps ${APPS}`); return; }
  // buildApps on a copy of the tree (it writes out/ and docs/devteam/apps/ into the tree it is given)
  const copy = path.join(work, 'apps-build');
  fs.cpSync(TREE, copy, { recursive: true });
  return import(pathToFileURL(path.join(SRC, 'test', 'split', 'parity.mjs')).href).then(({ buildApps }) => {
    const built = buildApps({ tree: copy, home: HOME });
    must(Array.isArray(built) && built.every((a) => a.ok), `buildApps: ${oneLine(JSON.stringify(built), 1200)}`);
    APPS = path.join(work, 'apps');
    for (const a of built) fs.cpSync(path.join(copy, 'apps', a.app, 'out'), path.join(APPS, a.app), { recursive: true });
    say(`stage pack: apps built (${built.map((a) => a.app).join(', ')})`);
  });
}
function packCheck(checkout, tool, v, extra) {
  const out = path.join(PACKS, v);
  const r = run(process.execPath, [tool, '--tag', `v${v}`, '--tree', 'HEAD', '--out', out, ...extra], { cwd: checkout, timeout: 900000 });
  const okLine = /^ok: .*$/m.exec(r.stdout ?? '')?.[0];
  must(r.status === 0 && okLine, `package-check v${v} exited ${r.status}: ${oneLine(r.stderr || r.stdout, 800)}`);
  say(`stage pack: ${okLine}`);
  return path.join(out, 'package.tgz');
}
const quality = (dir, v) => fs.appendFileSync(path.join(dir, 'docs/devteam/governance/quality.md'), `\nA rule of v${v}.\n`);
const bumpServer = (dir, v, prev) => {
  const f = path.join(dir, SERVER);
  const s = fs.readFileSync(f, 'utf8');
  const from = prev ? `started (kit ${prev}) on http://` : 'started on http://';
  const t = s.replace(from, `started (kit ${v}) on http://`);
  must(t !== s, `the dashboard's start line is not in ${SERVER}`);
  fs.writeFileSync(f, t);
};
const TGZ = {};
async function stagePack() {
  fs.mkdirSync(PACKS);
  if (OVERLAY_FIX) {
    // NOT the rehearsal: kit-1427's expected fix, stood in for under DEVTEAM_TEST so the stages after pack can be
    // seen at main. apps-serve's gitignore.patch puts apps/ in docs/devteam/.gitignore, and npm pack honours a
    // nested .gitignore unless an .npmignore sits beside it: the tree's docs/devteam/.npmignore, its .gitignore
    // without apps/
    const gi = fs.readFileSync(path.join(TREE, 'docs/devteam/.gitignore'), 'utf8');
    fs.writeFileSync(path.join(TREE, 'docs/devteam/.npmignore'), gi.split('\n').filter((l) => l.trim() !== 'apps/').join('\n'));
    say('stage pack: TEST-ONLY stand-in for kit-1427 (DEVTEAM_TEST_REHEARSAL_OVERLAY_FIX): wrote the tree\'s docs/devteam/.npmignore (its .gitignore without apps/); the runner never sets this');
  }
  await stageApps();
  // the candidate and its bumps: the tree as a checkout of its own, packed by the tree's package-check.mjs
  const cand = path.join(work, 'cand');
  fs.cpSync(TREE, cand, { recursive: true });
  g(['init', '-q', '-b', 'main'], cand);
  g(['add', '-A'], cand);
  g(['commit', '-qm', 'the tree'], cand);
  const tool2 = path.join(cand, 'test', 'release', 'package-check.mjs');
  L2.forEach((v, i) => {
    if (i) { g(['reset', '-q', '--hard'], cand); g(['clean', '-qfdx'], cand); bumpServer(cand, v, i > 1 ? L2[i - 1] : null); g(['commit', '-qam', `bump ${v}`], cand); }
    TGZ[v] = packCheck(cand, tool2, v, ['--alpha', APPS, '--apps', APPS]);
  });
  // the layout-1 releases: <sha> with one line changed each, packed by main's own package-check.mjs
  L1DIR = path.join(work, 'main-at-sha');
  g(['clone', '-q', '--shared', '--no-checkout', repo, L1DIR], work);
  g(['checkout', '-q', '--detach', SHA], L1DIR);
  const tool1 = path.join(L1DIR, 'test', 'release', 'package-check.mjs');
  for (const v of L1) {
    g(['reset', '-q', '--hard'], L1DIR); g(['clean', '-qfdx'], L1DIR);
    quality(L1DIR, v);
    g(['commit', '-qam', `v${v}`], L1DIR);
    TGZ[v] = packCheck(L1DIR, tool1, v, ['--alpha', APPS]);
  }
  g(['reset', '-q', '--hard'], L1DIR); g(['clean', '-qfdx'], L1DIR);
  g(['checkout', '-q', '--detach', SHA], L1DIR);
}

// ---- the upstream and the fake GitHub -------------------------------------------------------------------------
let UP = null;
function upstream() {
  const u = path.join(work, 'upstream', 'devteam');
  fs.mkdirSync(u, { recursive: true });
  g(['init', '-q', '-b', 'main'], u);
  const kit = path.join(L1DIR, 'docs', 'devteam');
  fs.cpSync(kit, path.join(u, 'docs/devteam'), { recursive: true, filter: (p) => notKitOwn(path.relative(kit, p)) });
  g(['add', '-A'], u); g(['commit', '-qm', 'v1.0.0'], u); g(['tag', '-a', 'v1.0.0', '-m', '1.0.0'], u);
  for (const v of L1) { quality(u, v); g(['commit', '-qam', `v${v}`], u); g(['tag', '-a', `v${v}`, '-m', v], u); }
  g(['rm', '-r', '-q', 'docs/devteam'], u);
  const src = path.join(TREE, 'docs/devteam');
  fs.cpSync(src, path.join(u, 'docs/devteam'), { recursive: true, filter: (p) => notKitOwn(path.relative(src, p)) });
  g(['add', '-A'], u); g(['commit', '-qm', 'v1.1.0'], u); g(['tag', '-a', 'v1.1.0', '-m', '1.1.0'], u);
  L2.slice(1).forEach((v, i) => { bumpServer(u, v, i ? L2[i] : null); g(['commit', '-qam', `v${v}`], u); g(['tag', '-a', `v${v}`, '-m', v], u); });
  UP = { dir: u, commits: Object.fromEntries(['1.0.0', ...VERSIONS].map((v) => [v, g(['rev-parse', `v${v}^{commit}`], u)])) };
  fs.appendFileSync(path.join(HOME, '.gitconfig'), `[url "${u}"]\n\tinsteadOf = https://github.com/${REPO}.git\n`);
}
let integrityOf, folderOf, pairOf;
const NPM_PIDS = path.join(work, 'npm-pids');
async function registry() {
  const root = path.join(work, 'registry');
  fs.mkdirSync(path.join(root, 'test', 'lib'), { recursive: true });
  fs.copyFileSync(path.join(SRC, 'test', 'lib', 'fake-registry.mjs'), path.join(root, 'test', 'lib', 'fake-registry.mjs'));
  const dir = path.join(root, 'test', 'fixtures', 'kit-install', 'registry');
  fs.mkdirSync(dir, { recursive: true });
  for (const v of VERSIONS) fs.copyFileSync(TGZ[v], path.join(dir, `devteam-${v}.tgz`));
  fs.writeFileSync(path.join(dir, 'provenance.json'), `${JSON.stringify(Object.fromEntries(VERSIONS.map((v) => [v, { repo: REPO, workflow: '.github/workflows/release.yml', ref: `refs/tags/v${v}`, commit: UP.commits[v] }])), null, 2)}\n`);
  const { startFakeRegistry } = await import(pathToFileURL(path.join(root, 'test', 'lib', 'fake-registry.mjs')).href);
  reg = await startFakeRegistry();
  const npm = path.join(reg.bin, 'npm');
  const [bang, ...rest] = fs.readFileSync(npm, 'utf8').split('\n');
  fs.writeFileSync(npm, [bang, `require('node:fs').appendFileSync(${JSON.stringify(NPM_PIDS)}, process.pid + '\\n');`, ...rest].join('\n'), { mode: 0o755 });
  integrityOf = (v) => `sha512-${crypto.createHash('sha512').update(fs.readFileSync(path.join(dir, `devteam-${v}.tgz`))).digest('base64')}`;
  folderOf = (v) => `${v}-${Buffer.from(integrityOf(v).slice(7), 'base64').toString('hex').slice(0, 12)}`;
  const SRCJS = fs.readFileSync(path.join(L1DIR, SCRIPTS, 'devteam.mjs'), 'utf8');
  const a = SRCJS.indexOf('\nfunction packagePinPair(');
  const packagePinPair = vm.runInContext(`${SRCJS.slice(a, SRCJS.indexOf('\n}\n', a) + 2)}\npackagePinPair`, vm.createContext({}));
  pairOf = (v) => ({ ...packagePinPair({ name: NAME, version: v, integrity: integrityOf(v), resolved: `https://github.com/${REPO}/releases/download/v${v}/sanctuarycomputer-devteam-${v}.tgz`, layout: LAYOUT[v] }) });
  say(`stage pack: the fake GitHub serves ${VERSIONS.map((v) => `v${v}`).join(', ')} on ${reg.url}`);
}

// one stage: its failure is logged once and every case that needs it fails with the same line
async function stage(name, fn) {
  if (stageFail) return;
  try { await fn(); } catch (e) { const why = e instanceof Stop ? e.message : oneLine(e?.stack ?? e, 600); stageFail = `stage ${name}: ${why}`; say(`stage ${name}: FAIL ${why}`); }
}
async function setup() {
  if (needTree) await stage('tree', stageTree);
  if (opts['tree-branch'] || !needPack) return;
  await stage('pack', async () => { await stagePack(); upstream(); await registry(); });
}

// ---- the cases, one named function each -----------------------------------------------------------------------
async function caseK1() { notBuilt('case K1'); }
async function caseK2() { notBuilt('case K2'); }
async function caseK3() { notBuilt('case K3'); }
async function caseK4() { notBuilt('case K4'); }
async function caseK5() { notBuilt('case K5'); }
async function caseK6() { notBuilt('case K6'); }
async function caseK7() { notBuilt('case K7'); }
async function caseK8() { notBuilt('case K8'); }
async function caseK9() { notBuilt('case K9'); }
async function caseK10() { notBuilt('case K10'); }
async function caseK11() { notBuilt('case K11'); }
async function caseK12() { notBuilt('case K12'); }
async function caseK13() { notBuilt('case K13'); }
async function caseK14() { notBuilt('case K14'); }
async function caseK15() { notBuilt('case K15'); }
const FNS = { E0: caseE0, K1: caseK1, K2: caseK2, K3: caseK3, K4: caseK4, K5: caseK5, K6: caseK6, K7: caseK7, K8: caseK8, K9: caseK9, K10: caseK10, K11: caseK11, K12: caseK12, K13: caseK13, K14: caseK14, K15: caseK15 };

// ---- the run ------------------------------------------------------------------------------------------------------
const t0 = Date.now();
try {
  await setup();
  if (opts['tree-branch']) {
    // the tree stage only: the tree as one commit on <sha>, on a new local branch (nothing pushed), and no case
    let c = null;
    if (!stageFail) {
      await stage('tree', () => {
        c = treeCommit(g(['-C', repo, 'rev-parse', '--absolute-git-dir'], work), SHA, `the cutover tree at ${SHA} (split.mjs, kit-897 rehearsal)`);
        g(['-C', repo, 'update-ref', `refs/heads/${opts['tree-branch']}`, c, ''], work);
      });
    }
    if (c && !stageFail) say(`stage tree: committed onto ${SHA.slice(0, 12)} as branch ${opts['tree-branch']}, commit ${c}`);
    const made = c && !stageFail;
    say(`rehearsal: took ${Math.round((Date.now() - t0) / 1000)} s`);
    say(`rehearsal: tree only, ${made ? `branch ${opts['tree-branch']} at ${c}` : 'FAILED'} at ${SHA.slice(0, 12)}`);
    await cleanup();
    if (json) process.stdout.write(`${JSON.stringify({ sha: SHA, work, branch: made ? opts['tree-branch'] : null, commit: made ? c : null })}\n`);
    process.exit(made ? 0 : 1);
  }
  for (const id of ORDER) {
    const blocked = stageFail && (INSTANCE.has(id) || (id === 'K14' && stageFail.startsWith('stage tree')));
    if (blocked) { await runCase(id, () => { throw new Stop(stageFail); }); continue; }
    await runCase(id, FNS[id]);
  }
} finally { await cleanup(); }
const failed = results.filter((r) => !r.ok).length;
say(`rehearsal: took ${Math.round((Date.now() - t0) / 1000)} s`);
// a full run (no --cases) runs every case of CASES, or it fails whatever each case said
const short = !opts.cases && results.length !== CASES.length;
if (short) say(`rehearsal: FAIL a full run ran ${results.length} cases, not CASES' ${CASES.length}`);
say(`rehearsal: ${results.length} cases, ${failed} failed at ${SHA.slice(0, 12)}`);
if (json) process.stdout.write(`${JSON.stringify({ sha: SHA, work, cases: results, failed })}\n`);
process.exit(failed || short || results.length !== ORDER.length ? 1 : 0);
