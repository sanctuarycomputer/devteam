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
// test-only: E0 leaves a detached process group running, as a kit watcher's package install does, for cleanup to end
const LEFTOVER = process.env.DEVTEAM_TEST ? (process.env.DEVTEAM_TEST_REHEARSAL_LEFTOVER ?? null) : null;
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
if (opts['tree-branch'] && REUSE_TREE) refuse('--tree-branch splits the tree itself: it takes no DEVTEAM_TEST_REHEARSAL_TREE');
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
  // the deepest folder of --work's path that exists: one that doesn't exist yet would be made inside a repo
  let up = path.dirname(WORK); while (!fs.existsSync(up)) up = path.dirname(up);
  if (plainGit(['-C', up, 'rev-parse', '--show-toplevel']).status === 0) refuse(`--work ${WORK} is inside a git repo (split.mjs refuses --out there)`);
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
// an allowlist: of the caller's env only these reach a child (no XDG_*, tokens, ssh agent or anything else); the
// rest is the run's own, its folders inside --work, and git reads no system config. process.env becomes the same,
// so what the script runs without BASE (buildApps, the fake registry's server) gets it too
const ALLOW = /^(PATH|LANG|LANGUAGE|LC_[A-Z]+|TZ|TERM|COLORTERM|SHELL|USER|LOGNAME|CI)$/;
const XDG = { XDG_CONFIG_HOME: path.join(work, 'xdg', 'config'), XDG_DATA_HOME: path.join(work, 'xdg', 'data'), XDG_CACHE_HOME: path.join(work, 'xdg', 'cache'), XDG_STATE_HOME: path.join(work, 'xdg', 'state') };
const AGENTS = { CLAUDE_CONFIG_DIR: path.join(work, 'claude'), CODEX_HOME: path.join(work, 'codex') };
for (const d of [...Object.values(XDG), ...Object.values(AGENTS)]) fs.mkdirSync(d, { recursive: true });
const OWN_ENV = { HOME, TMPDIR: TMP, TMUX_TMPDIR: TMUXD, PATH: `${BIN}${path.delimiter}${process.env.PATH}`, ...XDG, ...AGENTS, GIT_CONFIG_NOSYSTEM: '1', DEVTEAM_HUB_PORT: String(PORT), DEVTEAM_PORT_BASE: String(PORT + 1) };
for (const k of Object.keys(process.env)) if (!ALLOW.test(k)) delete process.env[k];
Object.assign(process.env, OWN_ENV);
const BASE = { ...process.env };
let reg = null;
// the env of every kit command: BASE, and the fake's registry, GitHub and CA once it runs (its HOME kept ours)
const kitEnv = () => (reg ? { ...reg.env(BASE), HOME } : { ...BASE });
fs.writeFileSync(path.join(HOME, '.gitconfig'), '[user]\n\temail = t@t\n\tname = t\n[commit]\n\tgpgsign = false\n[tag]\n\tgpgsign = false\n');

// ---- cleanup: dashboards' groups, the fake registry, on exit and on a signal --------------------------------
const groups = new Set();
let closing = false;
// what the run left running outside those groups: a kit watcher's package install runs in a detached group of its
// own, which outlives its dashboard's. Found by its env, HOME inside this run's own --work (no other process has it),
// read again just before the signal; Linux's /proc only
const ownLeft = () => {
  let pids = [];
  try { pids = fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d)).map(Number).filter((p) => p !== process.pid); } catch { return []; }
  return pids.filter((p) => {
    try { const h = /(?:^|\0)HOME=([^\0]*)/.exec(fs.readFileSync(`/proc/${p}/environ`, 'latin1'))?.[1]; return !!h && inside(h, work); } catch { return false; }
  });
};
const pgidOf = (p) => { try { return Number(fs.readFileSync(`/proc/${p}/stat`, 'latin1').replace(/^.*\) /s, '').split(' ')[2]); } catch { return null; } };
function sweep() {
  const mine = pgidOf(process.pid);
  for (const p of ownLeft()) {
    if (!ownLeft().includes(p)) continue;
    const g = pgidOf(p);
    try { if (g && g === p && g !== mine) process.kill(-g, 'SIGKILL'); else process.kill(p, 'SIGKILL'); } catch {}
  }
}
async function cleanup() {
  if (closing) return; closing = true;
  for (const g of groups) { try { process.kill(-g, 'SIGKILL'); } catch {} }
  if (reg) { try { await reg.close(); } catch {} }
  sweep();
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
const PROBE_SRC = "process.stdout.write(JSON.stringify({ home: process.env.HOME, hub: process.env.DEVTEAM_HUB_PORT, base: process.env.DEVTEAM_PORT_BASE, devteam: Object.keys(process.env).filter((k) => k.startsWith('DEVTEAM_')).sort(), git: Object.keys(process.env).filter((k) => k.startsWith('GIT_')), npm: Object.keys(process.env).filter((k) => /^npm_config_/i.test(k)), node_options: process.env.NODE_OPTIONS ?? null, tmux: Object.keys(process.env).filter((k) => /^TMUX($|_PANE)/.test(k)), keys: Object.keys(process.env).sort(), dirs: Object.fromEntries(['XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_STATE_HOME', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME'].map((k) => [k, process.env[k] ?? null])), git_nosystem: process.env.GIT_CONFIG_NOSYSTEM ?? null }))";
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
// K15's windows: at each case's start and before and after every kit command, the request count and a label (a
// request between marks takes the label before it)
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
  const git = e.git.filter((k) => k !== 'GIT_CONFIG_NOSYSTEM');
  need(!git.length && !e.npm.length && e.node_options === null && !e.tmux.length, `GIT_*/npm_config_*/NODE_OPTIONS/TMUX reached the child: ${JSON.stringify(e)}`);
  // the allowlist: every key the child sees is allowed or the run's own (the fake's three once it runs)
  const extra = e.keys.filter((k) => !ALLOW.test(k) && !(k in OWN_ENV) && !OWN_DEVTEAM.has(k));
  need(!extra.length, `the caller's env reached the child past the allowlist: ${extra.join(', ')}`);
  for (const [k, v] of Object.entries(e.dirs)) need(v !== null && inside(v, work), `${k} ${v} is not inside --work`);
  need(e.git_nosystem === '1', `GIT_CONFIG_NOSYSTEM is ${e.git_nosystem}, not 1`);
  if (LEFTOVER) {
    // a detached group of the run's own, left running for cleanup to end (the test-only switch)
    const c = spawn('sleep', ['300'], { env: kitEnv(), detached: true, stdio: 'ignore' });
    c.unref();
    say(`env-probe: left running ${c.pid}`);
  }
}


// ---- the setup chain, in one helper: the tree, the pack, the upstream, the fake GitHub, the instances ---------
const needTree = ORDER.some((c) => c !== 'E0') || !!opts['tree-branch'];
const needPack = ORDER.some((c) => INSTANCE.has(c));
let stageFail = null;
let A = null, B = null;
const SRC = path.join(work, 'src'); // <sha>'s test/: the split tools, package-check, parity, the fake registry
const TREE = path.join(work, 'tree');
function stageTree() {
  fs.mkdirSync(SRC);
  const ar = run('sh', ['-c', `git -C "$1" archive "$2" test | tar -x -C "$3"`, 'sh', repo, SHA, SRC]);
  must(ar.status === 0, `git archive of ${SHA.slice(0, 12)}'s test/ failed: ${oneLine(ar.stderr)}`);
  const split = path.join(SRC, 'test', 'split', 'split.mjs');
  if (REUSE_TREE) { fs.cpSync(REUSE_TREE, TREE, { recursive: true, verbatimSymlinks: true }); say(`stage tree: reused ${REUSE_TREE} (test-only switch; no split, no verify)`); return; }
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
  fs.cpSync(TREE, copy, { recursive: true, verbatimSymlinks: true });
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
  fs.cpSync(TREE, cand, { recursive: true, verbatimSymlinks: true });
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
  fs.cpSync(kit, path.join(u, 'docs/devteam'), { recursive: true, verbatimSymlinks: true, filter: (p) => notKitOwn(path.relative(kit, p)) });
  g(['add', '-A'], u); g(['commit', '-qm', 'v1.0.0'], u); g(['tag', '-a', 'v1.0.0', '-m', '1.0.0'], u);
  for (const v of L1) { quality(u, v); g(['commit', '-qam', `v${v}`], u); g(['tag', '-a', `v${v}`, '-m', v], u); }
  g(['rm', '-r', '-q', 'docs/devteam'], u);
  const src = path.join(TREE, 'docs/devteam');
  fs.cpSync(src, path.join(u, 'docs/devteam'), { recursive: true, verbatimSymlinks: true, filter: (p) => notKitOwn(path.relative(src, p)) });
  g(['add', '-A'], u); g(['commit', '-qm', 'v1.1.0'], u); g(['tag', '-a', 'v1.1.0', '-m', '1.1.0'], u);
  L2.slice(1).forEach((v, i) => { bumpServer(u, v, i ? L2[i] : null); g(['commit', '-qam', `v${v}`], u); g(['tag', '-a', `v${v}`, '-m', v], u); });
  UP = { dir: u, commits: Object.fromEntries(['1.0.0', ...VERSIONS].map((v) => [v, g(['rev-parse', `v${v}^{commit}`], u)])) };
  fs.appendFileSync(path.join(HOME, '.gitconfig'), `[url "${u}"]\n\tinsteadOf = https://github.com/${REPO}.git\n`);
}
let integrityOf, folderOf, pairOf;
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
  integrityOf = (v) => `sha512-${crypto.createHash('sha512').update(fs.readFileSync(path.join(dir, `devteam-${v}.tgz`))).digest('base64')}`;
  folderOf = (v) => `${v}-${Buffer.from(integrityOf(v).slice(7), 'base64').toString('hex').slice(0, 12)}`;
  const SRCJS = fs.readFileSync(path.join(L1DIR, SCRIPTS, 'devteam.mjs'), 'utf8');
  const a = SRCJS.indexOf('\nfunction packagePinPair(');
  const packagePinPair = vm.runInContext(`${SRCJS.slice(a, SRCJS.indexOf('\n}\n', a) + 2)}\npackagePinPair`, vm.createContext({}));
  pairOf = (v) => ({ ...packagePinPair({ name: NAME, version: v, integrity: integrityOf(v), resolved: `https://github.com/${REPO}/releases/download/v${v}/sanctuarycomputer-devteam-${v}.tgz`, layout: LAYOUT[v] }) });
  say(`stage pack: the fake GitHub serves ${VERSIONS.map((v) => `v${v}`).join(', ')} on ${reg.url}`);
}

const hubCurrent = () => { try { return fs.readlinkSync(path.join(HOME, '.devteam', 'hub', 'current')); } catch { return null; } };
// requests the fake server took since a count that weren't GitHub's (release downloads and the stand-in): npm's
const npmAsked = (from) => reg.requests().slice(from).map((q) => `${q.method} ${q.url}`).filter((u) => !/^\w+ \/(sanctuarycomputer\/devteam\/releases\/download\/|-\/githubusercontent\/)/.test(u));
const npmRan = (from) => reg.calls().slice(from).map((c) => `npm ${c.argv.filter((x) => !x.startsWith('--')).slice(0, 3).join(' ')}`);

// ---- instances --------------------------------------------------------------------------------------------------
const TRACE_CJS = path.join(work, 'trace.cjs');
fs.writeFileSync(TRACE_CJS, `const fs = require('fs');
const n = Number(process.env.K897_DEPTH || 0) + 1;
process.env.K897_DEPTH = String(n);
if (process.env.K897_TRACE && process.argv[1]) fs.appendFileSync(process.env.K897_TRACE, process.argv[1] + '\\n');
if (n > 8) { process.stderr.write('depth stop: ' + n + ' node processes deep\\n'); process.exit(97); }
`);
const settingsFile = (root) => path.join(root, 'docs/devteam/project/settings.md');
const editSettings = (root, fn) => {
  const f = settingsFile(root);
  const t = fs.readFileSync(f, 'utf8');
  const m = /```json devteam\n([\s\S]*?)\n```/.exec(t);
  fs.writeFileSync(f, t.replace(m[1], JSON.stringify(fn(JSON.parse(m[1])), null, 2)));
};
const body = path.join(work, 'body.md');
fs.writeFileSync(body, 'A kit sync.\n\n## One-way doors\n\nNone.\n');
let traces = 0;
const realOr = (l) => { try { return fs.realpathSync(l); } catch { return l; } };
function checkout(root, base) {
  const env = () => ({ ...kitEnv(), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') });
  const script = path.join(root, SCRIPTS, 'devteam.mjs');
  const dt = (args, { cwd = root, extra = {}, file = script } = {}) => {
    const label = `${path.basename(root)}${cwd !== root ? `(${path.basename(cwd)})` : ''}: ${args.slice(0, 3).join(' ')}`;
    mark(label);
    const r = spawnSync(process.execPath, [file, ...args], { cwd, env: { ...env(), DEVTEAM_ROLE: 'supervisor', ...extra }, encoding: 'utf8', timeout: 240000, maxBuffer: 1 << 28 });
    mark(`after ${label}`);
    return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
  };
  const ok = (args, o) => { const r = dt(args, o); must(r.status === 0, `${args.join(' ')} exited ${r.status}: ${oneLine(r.out, 800)}`); return r; };
  const kitTree = path.join(root, 'docs/devteam/.kit');
  const traced = (args, o = {}) => {
    const file = path.join(work, `trace-${++traces}`);
    const r = dt(args, { ...o, extra: { NODE_OPTIONS: `--require ${TRACE_CJS}`, K897_TRACE: file } });
    let lines = [];
    try { lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(realOr); } catch {}
    return { ...r, trace: lines };
  };
  return {
    root, base, env, script, dt, ok, traced, kitTree,
    tip: () => { g(['fetch', '-q', 'origin'], root); return g(['rev-parse', 'origin/main'], root); },
    catchUp: () => { g(['fetch', '-q', 'origin'], root); g(['merge', '-q', '--ff-only', 'origin/main'], root); },
    atMain: (f) => { g(['fetch', '-q', 'origin'], root); try { return g(['show', `origin/main:docs/devteam/${f}`], root); } catch { return null; } },
    current: () => { try { return fs.readlinkSync(path.join(kitTree, 'current')); } catch { return null; } },
    record: (folder) => JSON.parse(fs.readFileSync(path.join(kitTree, folder, 'verified.json'), 'utf8')),
    installed: (v) => path.join(fs.realpathSync(kitTree), folderOf(v), 'node_modules', ...NAME.split('/'), SCRIPTS, 'cli.mjs'),
    answered: () => {
      const q = ok(['ask', '--question', `Land it? ${crypto.randomBytes(3).toString('hex')}`, '--class', 'governance-edit', '--reasons', 'owner-only', '--recommendation', 'yes']).stdout.trim();
      ok(['answer', q, 'yes', '--from-chat', '--said', 'yes, land it']);
      return q;
    },
    mergeArgs: (tag, extra = []) => ['merge', '--chore', `devteam-sync-${tag}`, '--title', `chore-devteam-sync-${tag}: sync the kit to ${tag}`, '--body-file', body, ...extra],
    findings: () => JSON.parse(ok(['metrics', '--json']).stdout).findings.filter((x) => x.kind === 'package-pin-skipped'),
  };
}
function instance(name) {
  const base = path.join(work, 'instances', name);
  fs.mkdirSync(base, { recursive: true });
  const root = path.join(base, name);
  fs.mkdirSync(root);
  g(['init', '-q', '-b', 'main'], root);
  const kit = path.join(L1DIR, 'docs', 'devteam');
  fs.cpSync(kit, path.join(root, 'docs', 'devteam'), { recursive: true, verbatimSymlinks: true, filter: (p) => notKitOwn(path.relative(kit, p)) });
  const C = checkout(root, base);
  C.ok(['init', '--name', name]);
  const sf = settingsFile(root);
  const s = fs.readFileSync(sf, 'utf8');
  if (!s.includes('"owner_sessions"')) fs.writeFileSync(sf, s.replace('"gates": {}', '"owner_sessions": false, "gates": {}'));
  editSettings(root, (x) => ({ ...x, forge: 'git', upstream_base: 'v1.0.0', package_source: 'github', upstream_repo: REPO }));
  const origin = path.join(base, 'origin.git');
  g(['init', '-q', '--bare', '-b', 'main', origin], base);
  g(['remote', 'add', 'origin', origin], root);
  g(['add', '-A'], root);
  g(['commit', '-qm', 'init at v1.0.0, package_source github, no pin'], root);
  g(['push', '-q', '-u', 'origin', 'main'], root);
  return { ...C, origin };
}
function secondCheckout(I, name) {
  const root = path.join(I.base, name);
  g(['clone', '-q', I.origin, root], I.base);
  return checkout(root, I.base);
}
const strip = (t) => t.replace(/\n$/, '');
const kitFile = (p) => p.startsWith('docs/devteam/') && notKitOwn(p.slice('docs/devteam/'.length));
function copyKit(w, tag) {
  const baseTag = JSON.parse(/```json devteam\n([\s\S]*?)\n```/.exec(fs.readFileSync(settingsFile(w), 'utf8'))[1]).upstream_base;
  for (const line of g(['diff', '--name-status', '--no-renames', baseTag, tag, '--', 'docs/devteam'], UP.dir).split('\n').filter(Boolean)) {
    const [st, f] = line.split('\t');
    if (!kitFile(f)) continue;
    if (st === 'D') { g(['rm', '-q', '-f', f], w); continue; }
    fs.mkdirSync(path.dirname(path.join(w, f)), { recursive: true });
    fs.writeFileSync(path.join(w, f), spawnSync('git', ['show', `${tag}:${f}`], { cwd: UP.dir, maxBuffer: 1 << 30, env: BASE }).stdout);
  }
  editSettings(w, (s) => ({ ...s, upstream_base: tag }));
}
// a sync up to its PR: chore start (which pins from GitHub), the copy, chore pr
function startSync(I, tag) {
  const s = I.ok(['chore', 'start', `devteam-sync-${tag}`]);
  const w = s.stdout.trim().split('\n').at(-1);
  must(fs.existsSync(path.join(w, 'docs/devteam')), `chore start made no worktree (${oneLine(s.out)})`);
  copyKit(w, tag);
  I.ok(['chore', 'pr', `devteam-sync-${tag}`, '--title', `sync the kit to ${tag}`]);
  return { said: s.stderr, w };
}
// merge, with what it asked the fake server and which npm commands ran while it did
function merge(I, tag, extra = []) {
  const asked = reg.requests().length, calls = reg.calls().length;
  const m = I.dt(I.mergeArgs(tag, extra));
  return { ...m, npm: npmAsked(asked), ran: npmRan(calls), gh: reg.requests().slice(asked).map((q) => q.url).filter((u) => u.startsWith(`/${REPO}/releases/download/`)) };
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const installedBefore = (m, v) => {
  const at = m.stdout.search(new RegExp(`^package install: installed @sanctuarycomputer/devteam@${esc(v)} into \\S*/\\.kit/${esc(v)}-[0-9a-f]{12} \\(layout 2\\), verified`, 'm'));
  return at >= 0 && at < m.stdout.search(/^merged /m);
};
const verifiedBeforeLanding = (I, v) => {
  const at = Date.parse(I.record(folderOf(v)).at);
  const landed = fs.statSync(path.join(I.origin, 'refs', 'heads', 'main')).mtimeMs;
  return at < landed;
};
// the install checks every layout-2 sync makes (K5, K12, K13)
function layout2Merged(need, I, tag, m, s) {
  const v = tag.slice(1);
  if (s) need(new RegExp(`package pin ${esc(tag)}: pinned @sanctuarycomputer/devteam@${esc(v)} \\(layout 2, sha512-[^\\n]* from https://github\\.com/`).test(s.said), `chore start did not pin ${v} from its GitHub release (${oneLine(s.said, 300)})`);
  must(m.status === 0, `the sync did not merge (exit ${m.status}): ${oneLine(m.out, 1200)}`);
  need(new RegExp(`pin: @sanctuarycomputer/devteam@${esc(v)} \\(layout 2\\) is the registry's, with its provenance; it installs before the merge`).test(m.stdout), `merge did not check the pin strict (${oneLine(m.stdout, 400)})`);
  need(installedBefore(m, v), `merge did not install ${v} before merging (${oneLine(m.stdout, 600)})`);
  need(verifiedBeforeLanding(I, v), `${v} was not verified before main took the merge`);
  // npm is never the source (owner q-20261208-153429540): the install before the merge asked GitHub only
  need(!m.npm.length, `merge's before-merge install asked npm's registry (F1): ${m.npm.slice(0, 8).join(', ')}${m.npm.length > 8 ? ` (+${m.npm.length - 8})` : ''}; npm ran: ${m.ran.join(', ') || 'nothing'}; GitHub asked: ${m.gh.map((u) => path.posix.basename(u)).join(', ') || 'nothing'}`);
  need(I.atMain('package-lock.json') === strip(pairOf(v)['package-lock.json']), `main does not pin ${v} in GitHub's form`);
  need(I.current() === folderOf(v), `.kit/current is ${I.current()}, not ${folderOf(v)}`);
  const rec = (() => { try { return I.record(folderOf(v)); } catch { return {}; } })();
  need(rec.version === v && rec.layout === 2 && rec.integrity_ok === true && rec.provenance_ok === true && rec.provenance?.commit === UP.commits[v], `${v}'s verified.json is not upstream's verified release (${oneLine(JSON.stringify(rec), 300)})`);
  need(hubCurrent() === folderOf(v), `the hub's current is ${hubCurrent()}, not ${folderOf(v)}`);
}

// ---- a dashboard under a while loop (kitHandOver: exit), in a process group of its own ------------------------
const hello = async (port, ms = 5000) => { try { const r = await fetch(`http://127.0.0.1:${port}/api/hello`, { signal: AbortSignal.timeout(ms) }); return r.ok ? await r.json() : null; } catch { return null; } };
async function dashboard(C, port, { loop = true, extra = {} } = {}) {
  const clock = path.join(C.base, `clock-${port}`);
  fs.writeFileSync(clock, '0\n');
  const env = { ...C.env(), ...extra, DEVTEAM_KIT_WATCH_MS: '500', DEVTEAM_TEST: '1', DEVTEAM_TEST_KIT_WATCH_CLOCK: clock };
  const cmd = loop
    ? `while kill -0 ${process.pid} 2>/dev/null && [ -d '${C.root}' ]; do '${process.execPath}' '${C.script}' dashboard --port ${port}; sleep 1; done`
    : `exec '${process.execPath}' '${C.script}' dashboard --port ${port}`;
  const p = spawn('sh', ['-c', cmd], { cwd: C.root, env, stdio: 'ignore', detached: true });
  p.on('error', () => {});
  p.unref();
  groups.add(p.pid);
  const end = async () => { for (let i = 0; i < 200; i++) { try { process.kill(-p.pid, 'SIGKILL'); } catch { break; } await sleep(50); } groups.delete(p.pid); };
  const log = () => { try { return fs.readFileSync(path.join(C.root, 'docs/devteam/run/dashboard.log'), 'utf8'); } catch { return ''; } };
  const starts = () => log().split('\n').filter((l) => / started (\(kit [\w.]+\) )?on http/.test(l)).map((l) => ({ pid: Number(l.match(/\[(\d+)\]/)?.[1]), line: l }));
  const up = async (what, ms) => within(async () => {
    const c = /^.*crashed.*$/m.exec(log());
    if (c) throw new Stop(`${what}: the dashboard crashed (${c[0].slice(0, 300)})`);
    return hello(port);
  }, what, ms);
  const seen = new Map();
  const look = () => { for (const s of starts()) if (!seen.has(s.pid)) { try { seen.set(s.pid, { argv: fs.readFileSync(`/proc/${s.pid}/cmdline`, 'utf8').split('\0').filter(Boolean), line: s.line }); } catch {} } };
  const timer = setInterval(look, 100);
  timer.unref();
  await up('the dashboard', 120000);
  look();
  const script = (pid) => { const a = seen.get(pid)?.argv?.[1]; return a && realOr(a); };
  return { port, clock, log, starts, seen, look, up, script, end: async () => { clearInterval(timer); await end(); } };
}
const tail = (D) => ` (its log ends: ${oneLine(D.log().slice(-1200), 1200)})`;


// one stage: its failure is logged once and every case that needs it fails with the same line
async function stage(name, fn) {
  if (stageFail) return;
  try { await fn(); } catch (e) { const why = e instanceof Stop ? e.message : oneLine(e?.stack ?? e, 600); stageFail = `stage ${name}: ${why}`; say(`stage ${name}: FAIL ${why}`); }
}
async function setup() {
  if (needTree) await stage('tree', stageTree);
  if (opts['tree-branch'] || !needPack) return;
  await stage('pack', async () => {
    await stagePack(); upstream(); await registry();
    // A: layout 1 to R and on (K1-K10); B: no pin until R (K11-K13)
    A = [...want].some((c) => /^K([1-9]|10)$/.test(c)) ? instance('switched') : null;
    B = [...want].some((c) => ['K11', 'K12', 'K13'].includes(c)) ? instance('nopin') : null;
  });
}

// ---- the cases, one named function each -----------------------------------------------------------------------
let WT, P, DP, DA, P78, viewsBefore, rSync = null, pinBeforeR = null;
const VIEWS = [['whoami'], ['validate'], ['ready']];
const views = (C) => VIEWS.map((c) => { const r = C.dt(c); return { c: c.join(' '), status: r.status, lines: r.stdout.split('\n') }; });
const norm = (C, l) => l.split(realOr(C.root)).join('<root>').split(C.root).join('<root>').replace(/\/\S*\/\.kit\/[^/\s]+\/node_modules\/@sanctuarycomputer\/devteam/g, '<install>').replace(/\b\d{4}-\d\d-\d\dT[\d:.]+Z\b/g, '<time>');

async function caseK1(need) {
  for (const tag of ['v1.0.1', 'v1.0.2']) {
    const v = tag.slice(1);
    const s = startSync(A, tag);
    need(new RegExp(`package pin ${esc(tag)}: pinned @sanctuarycomputer/devteam@${esc(v)} \\(layout 1, sha512-[^\\n]* from https://github\\.com/`).test(s.said), `${tag}: chore start did not pin from GitHub (${oneLine(s.said, 300)})`);
    const m = merge(A, tag);
    must(m.status === 0, `${tag} did not merge (exit ${m.status}): ${oneLine(m.out, 1000)}`);
    say(`K1 ${tag}: merged (${oneLine(/^merged .*$/m.exec(m.stdout)?.[0] ?? '', 200)})`);
    need(new RegExp(`pin: @sanctuarycomputer/devteam@${esc(v)} \\(layout 1\\) is the registry's, with its provenance; it installs after the merge`).test(m.stdout), `${tag}: merge did not verify the pin, installing after (${oneLine(m.out, 400)})`);
    need(A.atMain('package-lock.json') === strip(pairOf(v)['package-lock.json']), `${tag}: main does not pin ${v} in GitHub's form`);
    need(m.gh.length > 0, `${tag}: merge downloaded no release asset`);
    need(!m.npm.length, `${tag}: merge asked npm's registry: ${m.npm.join(', ')}`);
    need(A.current() === folderOf(v), `${tag}: the install after the merge left current ${A.current()}`);
    A.catchUp();
    // nothing runs the layout-1 install: main's single file runs, alone
    const w = A.traced(['whoami']);
    need(w.status === 0 && w.trace.length === 1 && w.trace[0] === realOr(A.script), `${tag}: whoami ran ${w.trace.join(' | ')}`);
  }
}
async function caseK2(need) {
  const pin = A.atMain('package-lock.json');
  const before = A.findings().length;
  await reg.fail('unreachable');
  let s, m;
  try { s = startSync(A, 'v1.0.3'); m = merge(A, 'v1.0.3'); } finally { await reg.fail(null); }
  need(/package pin v1\.0\.3: skipped \(unreachable\)/.test(s.said), `chore start did not skip the pin as unreachable (${oneLine(s.said, 300)})`);
  must(m.status === 0, `the sync did not merge with GitHub unreachable (exit ${m.status}): ${oneLine(m.out, 800)}`);
  const f = A.findings();
  need(f.length > before && f.some((x) => JSON.stringify(x).includes('v1.0.3')), `no package-pin-skipped finding names v1.0.3 (${oneLine(JSON.stringify(f.slice(-2)), 300)})`);
  need(A.atMain('package-lock.json') === pin, 'the pin changed');
  A.catchUp();
}
async function caseK3(need) {
  const tip = A.tip();
  startSync(A, 'v1.0.4');
  const q = A.answered();
  await reg.githubFail('replaced');
  let m;
  try { m = merge(A, 'v1.0.4', ['--approved', q]); } finally { await reg.githubFail(null); }
  need(m.status !== 0, `merge --approved landed a replaced asset: ${oneLine(m.out, 400)}`);
  need(/differs from its GitHub release \([^)]*\): its sha512 is sha512-\S+, not the pin's sha512-\S+; it is never merged/.test(m.out), `the refusal does not name the sha512 (${oneLine(m.out, 500)})`);
  need(A.tip() === tip, 'something landed');
  const m2 = merge(A, 'v1.0.4', ['--approved', q]);
  must(m2.status === 0, `the good asset did not merge (exit ${m2.status}): ${oneLine(m2.out, 800)}`);
  need(A.atMain('package-lock.json') === strip(pairOf('1.0.4')['package-lock.json']), 'main does not pin 1.0.4');
  need(!m2.npm.length, `merge asked npm's registry: ${m2.npm.join(', ')}`);
  A.catchUp();
}
// what K5 needs in place before R's sync: the worktree, the second checkout and its dashboard
async function beforeR() {
  if (viewsBefore) return;
  A.catchUp();
  // K8: a single-file dashboard on A's main checkout, across R's merge itself
  if (want.has('K8')) DA = await dashboard(A, dashPorts[2]);
  viewsBefore = views(A);
  pinBeforeR = { lock: A.atMain('package-lock.json'), current: A.current() };
  if (want.has('K6')) { WT = path.join(A.base, 'wt-before'); g(['worktree', 'add', '-q', '-b', 'before-the-switch', WT, 'main'], A.root); }
  if (want.has('K7') || want.has('K8')) {
    P = secondCheckout(A, 'pulled');
    DP = await dashboard(P, dashPorts[0]);
  }
}
async function caseK4(need) {
  await beforeR();
  const tip = A.tip(), current = A.current(), hub = hubCurrent();
  rSync = startSync(A, 'v1.1.0');
  // the install fails whatever its source, and only the install: main's .kit can't be written (it can't stage
  // there), while merge's pin check (GitHub's asset and bundle, npm's version) reads nothing of it
  fs.mkdirSync(A.kitTree, { recursive: true });
  const mode = fs.statSync(A.kitTree).mode & 0o777;
  fs.chmodSync(A.kitTree, 0o555);
  // the switch must hold: a user who writes anywhere (root) would let the install through for another reason
  const probeFile = path.join(A.kitTree, '.k897-write-probe');
  let writable = false;
  try { fs.writeFileSync(probeFile, ''); writable = true; fs.rmSync(probeFile, { force: true }); } catch {}
  if (writable) { fs.chmodSync(A.kitTree, mode); throw new Stop(`main's .kit stays writable at mode 555 (running as root?), so K4 can't make the install fail`); }
  let m;
  try { m = merge(A, 'v1.1.0'); } finally { fs.chmodSync(A.kitTree, mode); }
  need(m.status !== 0, `merge went on: ${oneLine(m.out, 400)}`);
  need(/the install of @sanctuarycomputer\/devteam@1\.1\.0 \(layout 2\) before the merge failed, so nothing merged/.test(m.out), `merge did not die naming the install before the merge (${oneLine(m.out, 600)})`);
  need(/EACCES|permission denied|read-only|EROFS|not writable/i.test(m.out), `the install failed for some other reason than the read-only .kit (${oneLine(m.out, 600)})`);
  need(A.tip() === tip, 'main moved');
  need(A.current() === current, `current moved to ${A.current()}`);
  need(hubCurrent() === hub, `the hub's current moved to ${hubCurrent()}`);
}
async function caseK5(need) {
  await beforeR();
  const s = rSync ?? startSync(A, 'v1.1.0');
  // from its worktree before the merge: R's launcher there, main still pinning layout 1, runs main's single file
  const wl = path.join(s.w, SCRIPTS, 'devteam.mjs');
  need(fs.readFileSync(wl, 'utf8').split('\n')[1] === MARK, "R's sync worktree's devteam.mjs is not the launcher");
  const fromWt = A.traced(['whoami'], { cwd: s.w, file: wl });
  say(`K5 whoami from R's sync worktree before the merge: exit ${fromWt.status}, trace ${fromWt.trace.join(' | ')}`);
  need(fromWt.status === 0 && JSON.stringify(fromWt.trace) === JSON.stringify([realOr(wl), realOr(A.script)]), `whoami from R's sync worktree before the merge did not run its launcher, then main's single file (exit ${fromWt.status}, ${fromWt.trace.join(' | ')}): ${oneLine(fromWt.out, 300)}`);
  const m = merge(A, 'v1.1.0');
  say(`K5 merge: exit ${m.status}; npm asked during merge: ${m.npm.length ? m.npm.join(', ') : 'nothing'}; npm ran: ${m.ran.join(', ') || 'nothing'}; GitHub asked: ${m.gh.map((u) => u.split('/').slice(-2).join('/')).join(', ') || 'nothing'}`);
  layout2Merged(need, A, 'v1.1.0', m, s);
  // K8: A's dashboard restarts on current's switch; A's checkout takes R's files only once that restart answers,
  // so the next one (kit files changed) is a change it sees. A pull landing while a dashboard loads (before its
  // first print) leaves it on the old code for good (F11), a race the rehearsal doesn't stage (kit-1432).
  if (DA) await within(async () => DA.starts().length > 1 && (await hello(DA.port)), "A's dashboard's restart on current's switch", 90000).catch(() => {});
  A.catchUp();
  must(fs.readFileSync(A.script, 'utf8').split('\n')[1] === MARK, "A's devteam.mjs is not the launcher after the sync");
  const w = A.traced(['whoami']);
  need(w.status === 0 && w.trace.length === 2 && w.trace[0] === realOr(A.script) && w.trace[1] === A.installed('1.1.0'), `whoami did not run A's launcher then the installed CLI (${w.trace.join(' | ')}): ${oneLine(w.out, 300)}`);
  const after = views(A);
  for (let i = 0; i < VIEWS.length; i++) {
    const b = viewsBefore[i], a = after[i];
    need(a.status === b.status, `${a.c}: exit ${a.status} after, ${b.status} before`);
    const n = Math.max(a.lines.length, b.lines.length);
    for (let k = 0; k < n; k++) {
      const x = norm(A, b.lines[k] ?? '<none>'), y = norm(A, a.lines[k] ?? '<none>');
      if (x !== y) { need(false, `${a.c} line ${k + 1} differs: before ${JSON.stringify(x.slice(0, 200))}, after ${JSON.stringify(y.slice(0, 200))}`); break; }
    }
  }
}
async function caseK6(need) {
  const r = A.traced(['whoami'], { cwd: WT, file: path.join(WT, SCRIPTS, 'devteam.mjs') });
  need(r.status === 0, `whoami in the worktree failed: ${oneLine(r.out, 400)}`);
  need(fs.readFileSync(path.join(WT, SCRIPTS, 'devteam.mjs'), 'utf8').split('\n')[1] !== MARK, "the worktree's devteam.mjs is not the single file it branched with");
  const want6 = [realOr(path.join(WT, SCRIPTS, 'devteam.mjs')), realOr(A.script), A.installed('1.1.0')];
  need(JSON.stringify(r.trace) === JSON.stringify(want6), `the worktree did not run main's install through main's launcher (${r.trace.join(' | ')})`);
}
// K7 and K8: one sequence on P (pulled to R by plain git, GitHub down first, then up)
async function stepP() {
  if (P78) return P78;
  const k7 = [], k8 = [];
  const need7 = (c, w) => { if (!c) k7.push(w); }, need8 = (c, w) => { if (!c) k8.push(w); };
  try {
    need8(DP.script(DP.starts()[0]?.pid) === realOr(P.script), `before R, P's dashboard did not run P's single file (${DP.starts().map((x) => x.line).join(' | ')})`);
    const first = DP.starts().at(-1);
    await reg.fail('unreachable');
    try {
      g(['pull', '-q', '--ff-only'], P.root);
      need7(fs.readFileSync(P.script, 'utf8').split('\n')[1] === MARK, "P's devteam.mjs is not the launcher after the pull");
      // the dashboard's part is K8's alone: a missing hold fails K8 and the launcher's part (K7) goes on
      const held = await within(() => /kit watch: kit files changed [^\n]*: waiting for docs\/devteam\/\.kit\/current to name main's pin 1\.1\.0-[0-9a-f]{12} \(it names nothing\) before restarting/.test(DP.log()), "P's dashboard's hold message", 60000).catch((e) => { need8(false, `${e.message}${tail(DP)}`); return false; });
      if (held) await within(() => /kit watch: package install failed for @sanctuarycomputer\/devteam@1\.1\.0 /.test(DP.log()), "the watcher's failed install (GitHub down)", 60000).catch((e) => need8(false, `${e.message}${tail(DP)}`));
      await sleep(3000);
      need8(!/restarting: /.test(DP.log()), `the dashboard restarted while current wasn't main's pin${tail(DP)}`);
      need8(DP.starts().at(-1)?.pid === first?.pid, 'another process serves while held');
      if (held) await DP.up('the held dashboard', 30000).catch((e) => need8(false, e.message));
      const down = P.traced(['whoami']);
      need7(down.status !== 0, `whoami ran with GitHub down: ${oneLine(down.out, 300)}`);
      need7(/can't run @sanctuarycomputer\/devteam@1\.1\.0, which main pins \(layout 2\); nothing ran/.test(down.stderr), `the launcher did not say nothing ran (${oneLine(down.stderr, 300)})`);
      need7(!down.trace.some((t) => t.includes(`${path.sep}.kit${path.sep}`)), `something from .kit ran (${down.trace.join(' | ')})`);
    } finally { await reg.fail(null); }
    need7(P.current() === null, `P has an install before GitHub is back (${P.current()})`);
    const asked = reg.requests().length;
    const r = P.traced(['whoami']);
    need7(r.status === 0, `whoami in P failed with GitHub up: ${oneLine(r.out, 400)}`);
    need7(/main pins @sanctuarycomputer\/devteam@1\.1\.0 \(layout 2\), but [^\n]*: installing it first/.test(r.stderr), `the launcher did not install first (${oneLine(r.stderr, 300)})`);
    need7(P.current() === folderOf('1.1.0'), `P's current is ${P.current()}`);
    need7(r.trace[0] === realOr(P.script) && r.trace.at(-1) === P.installed('1.1.0'), `P's launcher did not then run P's install (${r.trace.join(' | ')})`);
    const n = npmAsked(asked);
    need7(!n.length, `P's launcher's install asked npm's registry: ${n.join(', ')}`);
    if (!k8.length) await within(() => DP.starts().length > 1, "P's dashboard's restart once current named the candidate", 60000).catch((e) => { throw new Stop(`${e.message}${tail(DP)}`); });
    if (k8.length) throw new Stop8();
    need8(/restarting: [^\n]*docs\/devteam\/\.kit\/current switched to 1\.1\.0-/.test(DP.log()), `the restart does not name current's switch${tail(DP)}`);
    await DP.up("P's restarted dashboard", 60000);
    DP.look();
    await sleep(3000);
    const live = DP.starts().at(-1);
    need8(DP.script(live.pid) === P.installed('1.1.0'), `the restarted dashboard does not run P's install (${JSON.stringify(DP.seen.get(live.pid))})`);
    need8(DP.starts().length === 2, `it restarted ${DP.starts().length - 1} times (${DP.starts().map((x) => x.line).join(' | ')})`);
  } catch (e) {
    if (!(e instanceof Stop8)) {
      const why = e instanceof Stop ? e.message : `threw: ${oneLine(e?.stack ?? e, 600)}`;
      if (P.current() === folderOf('1.1.0') && !k7.length) k8.push(why); else { k7.push(why); k8.push(why); }
    }
  } finally { await DP.end(); }
  P78 = { k7, k8 };
  return P78;
}
async function caseK7(need) { const { k7 } = await stepP(); for (const w of k7) need(false, w); }
async function caseK8(need) {
  const { k8 } = await stepP();
  for (const w of k8) need(false, 'P: ' + w);
  // A's dashboard, running the single file when R's merge began (the design: "it restarts only once current is
  // R"). Its first restart names current's switch to the pin, no earlier than that switch; A's checkout still holds
  // the single file then, so it may restart once more when R's files land there (`kit files changed`, F10), and
  // it ends running A's install through the launcher.
  try {
    need(DA.script(DA.starts()[0]?.pid) === realOr(A.script) && DA.starts().length >= 1, `before R, A's dashboard did not run A's single file (${DA.starts().map((x) => x.line).join(' | ')})`);
    const held = /waiting for docs\/devteam\/\.kit\/current to name main's pin/.test(DA.log());
    await within(() => DA.starts().length > 1, "A's dashboard's restart after R's merge", 90000).catch((e) => { throw new Stop(`${e.message}${tail(DA)}`); });
    // the end state: its latest start runs A's install and answers
    const runsInstall = async () => { DA.look(); const live = DA.starts().at(-1); return live && DA.script(live.pid) === A.installed('1.1.0') && (await hello(DA.port)) ? live : null; };
    const ended = await within(runsInstall, "A's dashboard running A's install", 120000).catch(() => null);
    need(ended, `A's dashboard does not end running A's install (its latest start ${JSON.stringify(DA.seen.get(DA.starts().at(-1)?.pid) ?? null)})${tail(DA)}`);
    await sleep(3000);
    const restarts = [...DA.log().matchAll(/^(\S+) \[\d+\] restarting: .*$/gm)];
    must(restarts.length, `A's dashboard started again with no restart line${tail(DA)}`);
    const [first, second] = restarts;
    const switched = fs.lstatSync(path.join(A.kitTree, 'current')).mtimeMs;
    const landed = fs.statSync(A.script).mtimeMs; // K5's catch-up wrote R's launcher into A's checkout
    say(`K8 A's dashboard: ${held ? 'held, then ' : 'no hold seen (current switched within a poll of the files landing), '}${restarts.length} restart(s): ${restarts.map((r) => oneLine(r[0], 300)).join(' / ')}; current switched at ${new Date(switched).toISOString()}, A's files landed at ${new Date(landed).toISOString()}`);
    need(new RegExp(`restarting: [^\\n]*docs/devteam/\\.kit/current switched to ${esc(folderOf('1.1.0'))}`).test(first[0]), `A's dashboard's first restart does not name current's switch to ${folderOf('1.1.0')} (${oneLine(first[0], 400)})`);
    need(Date.parse(first[1]) >= Math.floor(switched), `A's dashboard restarted at ${first[1]}, before current switched (${new Date(switched).toISOString()})`);
    need(restarts.length <= 2, `A's dashboard restarted ${restarts.length} times: ${restarts.map((r) => oneLine(r[0], 260)).join(' | ')}`);
    if (second) {
      need(/restarting: [^\n]*kit files changed/.test(second[0]), `A's dashboard's second restart is not for R's files landing (${oneLine(second[0], 400)})`);
      need(Date.parse(second[1]) >= Math.floor(landed), `A's dashboard's second restart at ${second[1]} came before R's files landed in A's checkout (${new Date(landed).toISOString()})`);
    }
  } catch (e) { need(false, `A: ${e instanceof Stop ? e.message : `threw: ${oneLine(e?.stack ?? e, 600)}`}`); }
  finally { await DA.end(); }
}
async function caseK9(need) {
  const wt = path.join(A.base, 'wt-stale');
  g(['worktree', 'add', '-q', '-b', 'stale-module', wt, 'main'], A.root);
  const lib = path.join(wt, SCRIPTS, 'lib');
  const mod = fs.readdirSync(lib).filter((f) => f.endsWith('.mjs')).sort()[0];
  must(mod, `the tree has no ${SCRIPTS}/lib/*.mjs`);
  fs.appendFileSync(path.join(lib, mod), "\nprocess.stderr.write('k897: the worktree\\'s own module ran\\n');\n");
  const r = A.traced(['whoami'], { cwd: wt, file: path.join(wt, SCRIPTS, 'devteam.mjs') });
  say(`K9 trace (lib/${mod} changed): ${r.trace.join(' | ')}`);
  need(r.status === 0, `whoami in the worktree failed: ${oneLine(r.out, 400)}`);
  need(!/k897: the worktree's own module ran/.test(r.stderr), `the worktree's own lib/${mod} ran`);
  need(JSON.stringify(r.trace) === JSON.stringify([realOr(path.join(wt, SCRIPTS, 'devteam.mjs')), A.installed('1.1.0')]), `A's worktree launcher did not run main's install, and only it (${r.trace.join(' | ')})`);
  // the guard itself: on a pinned instance the launcher goes straight to main's install, so the tree's guard runs
  // only where main pins nothing. G takes the candidate by plain git (no pin); its worktree's stale module
  const G = instance('guarded');
  copyKit(G.root, 'v1.1.0');
  g(['add', '-A'], G.root); g(['commit', '-qm', 'the candidate by plain git, no pin'], G.root);
  const gw = path.join(G.base, 'wt-stale');
  g(['worktree', 'add', '-q', '-b', 'stale-module', gw, 'main'], G.root);
  fs.appendFileSync(path.join(gw, SCRIPTS, 'lib', mod), "\nprocess.stderr.write('k897: the worktree\\'s own module ran\\n');\n");
  const gcli = realOr(path.join(G.root, SCRIPTS, 'cli.mjs'));
  // through the worktree's launcher: it sends a worktree to main's kit itself (main's cli.mjs)
  const l = G.traced(['whoami'], { cwd: gw, file: path.join(gw, SCRIPTS, 'devteam.mjs') });
  say(`K9 no-pin launcher trace: ${l.trace.join(' | ')}`);
  need(l.status === 0 && !/k897: the worktree's own module ran/.test(l.stderr) && JSON.stringify(l.trace) === JSON.stringify([realOr(path.join(gw, SCRIPTS, 'devteam.mjs')), gcli]), `G's worktree launcher did not run main's cli.mjs, and only it (${l.trace.join(' | ')}): ${oneLine(l.stderr, 200)}`);
  // the guard: the worktree's own cli.mjs (the package's bin, what a launcher-less caller runs) re-runs main's
  // devteam.mjs, which runs main's cli.mjs (kit-892 G1's path)
  const q = G.traced(['whoami'], { cwd: gw, file: path.join(gw, SCRIPTS, 'cli.mjs') });
  say(`K9 guard trace (worktree cli.mjs, no pin): ${q.trace.join(' | ')}`);
  need(q.status === 0, `whoami by G's worktree cli.mjs failed: ${oneLine(q.out, 400)}`);
  need(!/k897: the worktree's own module ran/.test(q.stderr), `the guard let G's worktree run its own lib/${mod}`);
  need(JSON.stringify(q.trace) === JSON.stringify([realOr(path.join(gw, SCRIPTS, 'cli.mjs')), realOr(G.script), gcli]), `the guard did not run main's devteam.mjs, then main's cli.mjs (${q.trace.join(' | ')})`);
}
async function caseK10(need) {
  const synced = A.tip();
  const parents = g(['rev-list', '--parents', '-n', '1', synced], A.root).split(' ').length - 1;
  const s = A.ok(['chore', 'start', 'revert-the-switch']);
  const w = s.stdout.trim().split('\n').at(-1);
  // the merge of R's sync: main's tip after K5 (K9 adds nothing to main)
  g(['revert', '--no-edit', ...(parents > 1 ? ['-m', '1'] : []), synced], w);
  A.ok(['chore', 'pr', 'revert-the-switch', '--title', 'revert the sync to v1.1.0']);
  const q = A.answered();
  const m = A.dt(['merge', '--chore', 'revert-the-switch', '--title', 'chore-revert-the-switch: revert the sync to v1.1.0', '--body-file', body, '--approved', q]);
  must(m.status === 0, `the revert did not merge (exit ${m.status}): ${oneLine(m.out, 800)}`);
  need(A.atMain('package-lock.json') === pinBeforeR.lock, "main's pin is not the one before R");
  await within(() => A.current() === pinBeforeR.current, `current back to ${pinBeforeR.current}`, 30000).catch((e) => need(false, `${e.message} (it is ${A.current()})`));
  A.catchUp();
  need(fs.readFileSync(A.script, 'utf8').split('\n')[1] !== MARK, "A's devteam.mjs is still the launcher");
  const r = A.traced(['whoami']);
  need(r.status === 0 && JSON.stringify(r.trace) === JSON.stringify([realOr(A.script)]), `main's single file did not run alone (${r.trace.join(' | ')}): ${oneLine(r.out, 300)}`);
}
// kit-971's commands (test/split-switch-e2e.test.mjs S4), each through B's launcher and main's cli.mjs
const COMMANDS = [['whoami'], ['hello', '--json'], ['status'], ['help'], ['log', '--json'], ['metrics', '--json'], ['package', 'status', '--json'], ['settings', '--get', 'forge'], ['questions'], ['ready'], ['validate']];
// the tree's browserViewServer in a child (as test/split-apps-serve.test.mjs does), listening on a port
const VIEW_CHILD = `const [lib, port] = process.argv.slice(2);
const st = await import(lib + '/state.mjs');
await st.init();
const { browserViewServer } = await import(lib + '/browser-view.mjs');
browserViewServer({}).listen(Number(port), '127.0.0.1', () => console.log('ready'));
`;
async function caseK11(need) {
  copyKit(B.root, 'v1.1.0');
  g(['add', '-A'], B.root);
  g(['commit', '-qm', 'sync the kit to v1.1.0 (as an older kit merged it: no pin)'], B.root);
  g(['push', '-q', 'origin', 'main'], B.root);
  need(B.atMain('package.json') === null, 'main pins something');
  must(fs.readFileSync(B.script, 'utf8').split('\n')[1] === MARK, "B's devteam.mjs is not the launcher");
  const cli = realOr(path.join(B.root, SCRIPTS, 'cli.mjs'));
  for (const c of COMMANDS) {
    const r = B.traced(c);
    need(r.status === 0, `${c.join(' ')} exited ${r.status}: ${oneLine(r.out, 300)}`);
    need(r.trace[0] === realOr(B.script) && r.trace[1] === cli, `${c.join(' ')} did not run B's launcher then main's cli.mjs (${r.trace.join(' | ')})`);
    need(!r.trace.some((t) => t.includes(`${path.sep}.kit${path.sep}`)), `${c.join(' ')}: something from .kit ran`);
  }
  // every page route test/split-apps-serve.test.mjs N1 checks: the dashboard's four, its hub's /, the view's /
  // its own HOME and hub port: with the run's HOME, the hub runs ~/.devteam/hub/current (R's install since K5),
  // not B's kit; N1 checks the hub of a kit with no pages
  const PREVIEW = 'apps-serve';
  const HOMEB = path.join(work, 'home-b'), HUBB = PORT + 30;
  fs.mkdirSync(HOMEB, { recursive: true });
  fs.copyFileSync(path.join(HOME, '.gitconfig'), path.join(HOMEB, '.gitconfig'));
  const envB = { HOME: HOMEB, DEVTEAM_HUB_PORT: String(HUBB) };
  const pd = path.join(B.root, 'docs/devteam/run/previews');
  fs.mkdirSync(pd, { recursive: true });
  fs.writeFileSync(path.join(pd, `${PREVIEW}.json`), `${JSON.stringify({ name: PREVIEW, port: 39999, project: 'p', session: 's', label: 'x', cwd: B.root, at: new Date().toISOString(), expires: new Date(Date.now() + 86400000).toISOString() }, null, 2)}\n`);
  const D = await dashboard(B, dashPorts[1], { loop: false, extra: envB });
  const vf = path.join(work, 'view-child.mjs');
  fs.writeFileSync(vf, VIEW_CHILD);
  const vp = spawn(process.execPath, [vf, path.join(B.root, SCRIPTS, 'lib'), String(dashPorts[3])], { cwd: B.root, env: { ...B.env(), ...envB }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  groups.add(vp.pid);
  let vout = '';
  vp.stdout.on('data', (d) => { vout += d; });
  vp.stderr.on('data', (d) => { vout += d; });
  try {
    await within(() => /ready/.test(vout) || vp.exitCode !== null, 'the browser view', 30000);
    need(/ready/.test(vout), `B's browser view did not start: ${oneLine(vout, 300)}`);
    const hubUp = await within(async () => { try { return (await fetch(`http://127.0.0.1:${HUBB}/instances.json`, { signal: AbortSignal.timeout(5000) })).status === 200; } catch { return false; } }, "B's hub", 30000).catch((e) => need(false, e.message));
    const routes = [...['/', '/index.html', '/view/artifact/kit-984-probe', `/view/preview/${PREVIEW}`].map((p) => ['dashboard', D.port, p]), ['hub', HUBB, '/'], ['view', dashPorts[3], '/']];
    const got = [];
    for (const [server, port, p] of routes) {
      if (server === 'hub' && !hubUp) continue;
      let res = null, text = '';
      try { res = await fetch(`http://127.0.0.1:${port}${p}`, { signal: AbortSignal.timeout(10000) }); text = await res.text(); } catch (e) { text = `no answer: ${e.message}`; }
      got.push(`${server} ${p} ${res?.status ?? '-'}`);
      need(res?.status === 503 && text.includes(NOTICE), `${server} ${p} answered ${res?.status ?? 'nothing'}: ${oneLine(text, 200)}`);
    }
    say(`K11 page routes: ${got.join(', ')}`);
  } finally { await D.end(); try { process.kill(-vp.pid, 'SIGKILL'); } catch {} groups.delete(vp.pid); }
}
async function caseK12(need) {
  const s = startSync(B, 'v1.1.1');
  const m = merge(B, 'v1.1.1');
  say(`K12 merge: exit ${m.status}; npm asked during merge: ${m.npm.length ? m.npm.join(', ') : 'nothing'}`);
  layout2Merged(need, B, 'v1.1.1', m, s);
  B.catchUp();
  const w = B.traced(['whoami']);
  need(w.status === 0 && w.trace[0] === realOr(B.script) && w.trace.at(-1) === B.installed('1.1.1'), `whoami did not run B's install (${w.trace.join(' | ')})`);
}
async function caseK13(need) {
  // run by the installed CLI: B's launcher runs 1.1.1's install for every command of the sync
  const s = startSync(B, 'v1.1.2');
  const m = merge(B, 'v1.1.2');
  say(`K13 merge: exit ${m.status}; npm asked during merge: ${m.npm.length ? m.npm.join(', ') : 'nothing'}`);
  layout2Merged(need, B, 'v1.1.2', m, s);
  B.catchUp();
  const w = B.traced(['whoami']);
  need(w.status === 0 && w.trace[0] === realOr(B.script) && w.trace.at(-1) === B.installed('1.1.2'), `whoami did not run the 1.1.2 install (${w.trace.join(' | ')})`);
}
async function caseK14(need) {
  // a scratch clone of the repo (its own refs and objects; the repo's shared read-only): the branches live here
  const kc = path.join(work, 'k14');
  g(['clone', '-q', '--shared', '--no-checkout', repo, kc], work);
  const k = path.join(kc, '.git');
  // main is <sha> here: a clone copies only local branches, and a CI checkout has no local main
  g(['--git-dir', k, 'update-ref', 'refs/remotes/origin/main', SHA], work);
  const treeC = treeCommit(k, SHA, `the tree at ${SHA}`);
  g(['--git-dir', k, 'update-ref', 'refs/heads/rehearsal-tree', treeC, ''], work);
  // the branch in flight: one function of devteam.mjs (cmdWhoami) and one old page changed, on <sha>
  const idx = path.join(TMP, 'index-k14');
  const env = { ...BASE, GIT_INDEX_FILE: idx };
  g(['--git-dir', k, 'read-tree', SHA], work, { env });
  const src = g(['--git-dir', k, 'show', `${SHA}:${SCRIPTS}/devteam.mjs`], work);
  const LINE = "  out('# k897: carried by split --rebase');";
  const changed = src.replace(/(\nfunction cmdWhoami\(\) \{\n[\s\S]*?\n  const id = currentTicketId\(\);\n)/, `$1${LINE}\n`);
  must(changed !== src, 'cmdWhoami is not where the case expects it');
  const page = `${g(['--git-dir', k, 'show', `${SHA}:docs/devteam/dashboard/index.html`], work)}\n<!-- k897: a page change -->\n`;
  for (const [f, text] of [[`${SCRIPTS}/devteam.mjs`, `${changed}\n`], ['docs/devteam/dashboard/index.html', page]]) {
    const blob = run('git', ['--git-dir', k, 'hash-object', '-w', '--stdin'], { input: text }).stdout.trim();
    g(['--git-dir', k, 'update-index', '--cacheinfo', `100644,${blob},${f}`], work, { env });
  }
  const t = g(['--git-dir', k, 'write-tree'], work, { env });
  const c = g(['--git-dir', k, 'commit-tree', t, '-p', SHA, '-m', 'in flight: whoami says it is carried; a page change'], work);
  g(['--git-dir', k, 'update-ref', 'refs/heads/in-flight', c, ''], work);
  const rb = run(process.execPath, [path.join(SRC, 'test', 'split', 'rebase.mjs'), 'in-flight', '--onto', 'rehearsal-tree', '--repo', k, '--split-dir', path.join(SRC, 'test', 'split'), '--json'], { cwd: work, timeout: 600000 });
  let rep = null; try { rep = JSON.parse(rb.stdout); } catch {}
  must(rb.status === 0 && rep, `rebase.mjs exited ${rb.status}: ${oneLine(rb.stderr || rb.stdout, 800)}`);
  const carried = rep.carried.find((x) => x.declaration === 'cmdWhoami');
  need(carried && carried.module, `cmdWhoami was not carried (${oneLine(JSON.stringify(rep.carried), 300)})`);
  need(rep.pages.includes('docs/devteam/dashboard/index.html'), `the page was not listed as page work (${JSON.stringify(rep.pages)})`);
  if (carried?.module) need(g(['--git-dir', k, 'show', `in-flight-modules:${carried.module}`], work).includes(LINE.trim()), `the new branch's ${carried.module} does not hold the change`);
  const wt = kc;
  g(['checkout', '-q', 'in-flight-modules'], kc);
  need(!fs.existsSync(path.join(wt, 'docs/devteam/dashboard/index.html')) || !fs.readFileSync(path.join(wt, 'docs/devteam/dashboard/index.html'), 'utf8').includes('k897: a page change'), 'the page change was applied');
  // a project there (init), so whoami runs: the tree's launcher, no pin, its cli.mjs and the carried module
  const ini = run(process.execPath, [path.join(wt, SCRIPTS, 'devteam.mjs'), 'init', '--name', 'k14'], { cwd: wt, env: kitEnv(), timeout: 120000 });
  must(ini.status === 0, `init in the new branch failed: ${oneLine(`${ini.stdout}${ini.stderr}`, 400)}`);
  const r = run(process.execPath, [path.join(wt, SCRIPTS, 'devteam.mjs'), 'whoami'], { cwd: wt, env: kitEnv(), timeout: 120000 });
  need(r.status === 0 && r.stdout.includes('# k897: carried by split --rebase'), `whoami in the new branch does not show the change (exit ${r.status}): ${oneLine(`${r.stdout}${r.stderr}`, 400)}`);
}
// K15: the fake's whole request log for the run, by window: no npm-registry request (manifest, tarball,
// attestations), but kit-1057's best-effort npm view made by chore start's package pin (S24): one manifest GET of
// the very version the sync pins (GET /@sanctuarycomputer%2fdevteam/<v>, as npm view asks it) in the window of
// chore start devteam-sync-v<v>
async function caseK15(need) {
  const all = reg.requests();
  const labelAt = (i) => { let l = 'stage (before any case)'; for (const m of marks) { if (m.at <= i) l = m.label; else break; } return l; };
  const allowed = [], bad = [];
  all.forEach((q, i) => {
    const u = `${q.method} ${q.url}`;
    if (/^\w+ \/(sanctuarycomputer\/devteam\/releases\/download\/|-\/githubusercontent\/)/.test(u)) return;
    const w = labelAt(i);
    const sync = /^K\d+ (?!after )\S+: chore start devteam-sync-v(\d+\.\d+\.\d+)$/.exec(w); // the command's own window, not its closing mark's
    if (sync && u === `GET /@sanctuarycomputer%2fdevteam/${sync[1]}`) allowed.push(`[${w}] ${u}`);
    else bad.push(`[${w}] ${u}`);
  });
  // an audit of nothing proves nothing: the run must hold an install, a release asset downloaded from the fake
  const installs = all.filter((q) => q.url.startsWith(`/${REPO}/releases/download/`)).length;
  must(installs > 0, `nothing to audit: the run held no install window (no release asset was downloaded, ${all.length} requests in all)`);
  say(`K15 the fake took ${all.length} requests in the run; allowed npm requests (kit-1057's npm view in chore start): ${allowed.length ? allowed.join(', ') : 'none'}`);
  need(!bad.length, `npm's registry was asked outside chore start's npm view (${bad.length}): ${bad.slice(0, 24).join(', ')}${bad.length > 24 ? ` (+${bad.length - 24})` : ''}`);
}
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
const ok = !failed && !short && results.length === ORDER.length;
if (json) process.stdout.write(`${JSON.stringify({ sha: SHA, work, ok, ran: results.length, expected: ORDER.length, cases: results, failed })}\n`);
process.exit(ok ? 0 : 1);
