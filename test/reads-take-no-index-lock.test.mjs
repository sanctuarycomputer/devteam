// Nothing the kit only reads takes git's index lock (kit-1825). A plain `git status` refreshes the
// index and writes it back under index.lock; a session's own `git add` at that moment fails. Every git
// status the kit runs has optional locks off: the shared helpers set GIT_OPTIONAL_LOCKS=0 (git's
// arguments stay as they were, for the stand-in gits that read them), the few runners of their own
// pass --no-optional-locks at the call. The kit's writes still take the locks they need.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fleetFixture, hasTmux, kit } from './lib/kit.mjs';
import { fixture as recoveryFixture, UNDER } from './lib/recovery-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

// cold children only: a warm slot is a node started before the test set NODE_OPTIONS
process.env.DEVTEAM_TEST_COLD = '1';
const DT_REL = 'docs/devteam/scripts/devteam.mjs';
const NOWHERE = { DEVTEAM_CGROUP: '/nonexistent/devteam-cgroup', DEVTEAM_MEMINFO: '/nonexistent/devteam-meminfo' };
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// A preload that writes one line for every git status the kit spawns: its folder, and whether optional
// locks are off (the flag before the subcommand, or GIT_OPTIONAL_LOCKS=0 in the env it runs with).
const TRACE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-reads-lock-'));
process.on('exit', () => fs.rmSync(TRACE_DIR, { recursive: true, force: true }));
const PRELOAD = path.join(TRACE_DIR, 'status-trace.cjs');
fs.writeFileSync(PRELOAD, `const cp = require('node:child_process'), fs = require('node:fs'), util = require('node:util');
for (const n of ['execFileSync', 'spawnSync', 'execFile', 'spawn']) {
  const real = cp[n];
  const w = function (f, a, ...rest) {
    if (f === 'git' && Array.isArray(a)) {
      const i = a.indexOf('status');
      if (i >= 0) {
        const o = rest[0] && typeof rest[0] === 'object' && !Array.isArray(rest[0]) ? rest[0] : {};
        const env = o.env ?? process.env;
        const cIdx = a.indexOf('-C');
        const at = cIdx >= 0 && cIdx < i ? a[cIdx + 1] : (o.cwd ?? process.cwd());
        const off = a.slice(0, i).includes('--no-optional-locks') || env.GIT_OPTIONAL_LOCKS === '0';
        fs.appendFileSync(process.env.STATUS_TRACE, JSON.stringify({ at: String(at), off, args: a.join(' ') }) + '\\n');
      }
    }
    return real.call(this, f, a, ...rest);
  };
  if (real[util.promisify.custom]) Object.defineProperty(w, util.promisify.custom, { value: real[util.promisify.custom] });
  cp[n] = w;
}
require('node:module').syncBuiltinESMExports();
`);
const traced = (trace) => ({ NODE_OPTIONS: `--require ${PRELOAD}`, STATUS_TRACE: trace });
const traceLines = (trace) => (fs.existsSync(trace) ? cliRead(fs.readFileSync, fs, trace, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

// ---- the source: every git status call has optional locks off ----

// The shared helpers: each runs git with GIT_OPTIONAL_LOCKS=0, or hands its args to one that
// does. Each is read in its own body (a function from its line to the next line that is "}").
const HELPERS = {
  git: [/^function git\(args/m, /execFileSync\('git', args, \{ cwd, env: \{ \.\.\.process\.env, GIT_OPTIONAL_LOCKS: '0' \},/],
  gitOrDie: [/^function gitOrDie\(args/m, /execFileSync\('git', args, \{ cwd, env: \{ \.\.\.process\.env, GIT_OPTIONAL_LOCKS: '0' \},/],
  gitRun: [/^function gitRun\(args/m, /spawnSync\('git', args, \{ cwd, env: \{ \.\.\.process\.env, GIT_OPTIONAL_LOCKS: '0' \},/],
  responderGit: [/^const responderGit = \(args/m, /spawnSync\('git', \[\.\.\.RESPONDER_GIT, \.\.\.args\], \{.* env: \{ \.\.\.process\.env, \.\.\.env, GIT_OPTIONAL_LOCKS: '0' \} \}\);$/],
  cwdGit: [/^const cwdGit = \(args\)/m, /^const cwdGit = \(args\) => git\(args, process\.cwd\(\)\);$/],
  cwdGitOrDie: [/^const cwdGitOrDie = \(args\)/m, /^const cwdGitOrDie = \(args\) => gitOrDie\(args, process\.cwd\(\)\);$/],
};
function bodyOf(src, start) {
  const m = start.exec(src);
  if (!m) return null;
  const rest = src.slice(m.index);
  if (!rest.startsWith('function')) return rest.split('\n')[0];
  const end = rest.search(/\n\}\n/);
  return end < 0 ? rest : rest.slice(0, end + 2);
}
const helperOk = (src, name) => { const b = bodyOf(src, HELPERS[name][0]); return !!b && HELPERS[name][1].test(b); };
// Runners of their own whose status calls are lock-free by their environment, each named by the
// line that calls it and the line that proves it: canvas land's worktree reads (wtEnv), and
// pruneWorktreesRead's other-checkout read (its git's env).
const OWN_RUNNERS = [
  { call: "...listed(rd(['status', '--porcelain', '-z', '--untracked-files=all', '--no-renames', '--ignore-submodules=all'])).map((l) => l.slice(3)),", proof: "GIT_NO_LAZY_FETCH: '1', GIT_OPTIONAL_LOCKS: '0' });" },
  { call: "const since = again(['status', '--porcelain', '-z', '--untracked-files=all', '--no-renames', '--ignore-submodules=all']);", proof: "GIT_NO_LAZY_FETCH: '1', GIT_OPTIONAL_LOCKS: '0' });" },
  { call: "if (git('status', '--porcelain=v1', '--untracked-files=all', '--ignore-submodules=none')) return 'uncommitted or untracked files';", proof: "env: { ...env, GIT_OPTIONAL_LOCKS: '0' }, stdio: ['ignore', 'pipe', 'pipe'] }); if (r.status !== 0) throw new Error(`git ${a[0]} failed`); return r.stdout.trim(); };" },
];
// Lists that hold the word status first and run no git: the kit's own status command in another
// project (projectKit), lists of command names (KIT_VIEWS, a Set's words), and netlify's own login
// check in CLI_LOGIN (netlify status).
const NOT_GIT = new Set(['projectKit', 'Set', 'KIT_VIEWS', 'netlify:']);
const RAW = new Set(['spawnSync', 'execFileSync', 'execFile', 'spawn', 'execSync']);
// git's global options that take the next word as their value; any other quoted word starting with
// "-" counts as an option itself
const VALUE_OPTS = new Set(["'-C'", "'-c'", "'--git-dir'", "'--work-tree'", "'--namespace'", "'--super-prefix'", "'--exec-path'", "'--config-env'"]);

// From i back to the bracket that holds it: its index and kind, skipping quoted strings and
// templates. -1 when none within 2000 characters.
function opener(src, i) {
  let depth = 0;
  for (let j = i - 1; j >= Math.max(0, i - 2000); j--) {
    const ch = src[j];
    if (ch === "'" || ch === '`' || ch === '"') { const k = src.lastIndexOf(ch, j - 1); if (k < 0) return { at: -1 }; j = k; continue; }
    if (ch === ')' || ch === ']' || ch === '}') depth++;
    else if (ch === '(' || ch === '[' || ch === '{') { if (depth === 0) return { at: j, kind: ch }; depth--; }
  }
  return { at: -1 };
}
// the elements of src[from, to) at depth 0, split on commas
function elements(text) {
  const out = []; let depth = 0; let cur = ''; let q = null;
  for (const ch of text) {
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if (ch === "'" || ch === '`' || ch === '"') { q = ch; cur += ch; continue; }
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
// What takes the list or the argument at `at`: a call (its callee, and whether its first argument
// is the literal 'git'), an assignment (the name), or nothing known.
function taker(src, at) {
  const before = src.slice(Math.max(0, at - 200), at).replace(/\s+$/, '');
  if (before.endsWith('(')) { const m = /([\w.$]+)\s*\($/.exec(before); return { callee: m ? m[1] : null, raw: false }; }
  if (before.endsWith(',')) {
    const o = opener(src, at);
    if (o.kind !== '(') return { callee: null };
    const m = /([\w.$]+)\s*$/.exec(src.slice(Math.max(0, o.at - 100), o.at));
    const first = elements(src.slice(o.at + 1, at))[0];
    return { callee: m ? m[1] : null, raw: first === "'git'", call: src.slice(o.at, src.indexOf('\n', at)) };
  }
  const k = /(?:^|[{,]\s*)'?([\w$-]+)'?\s*:$/.exec(before);
  if (k) return { callee: `${k[1]}:` };
  const a = /(?:const|let|var)\s+([\w$]+)\s*=\s*(?:new\s+Set\(\s*)?$/.exec(before);
  if (a) return { callee: /new\s+Set\(\s*$/.test(before) ? 'Set' : a[1] };
  return { callee: null };
}
// a local runner of this name defined in the top-level declaration that holds line n
function shadowed(lines, n, name) {
  let top = n - 1;
  while (top > 0 && !/^[^\s}/]/.test(lines[top])) top--;
  const def = new RegExp(String.raw`^\s+(?:(?:const|let|var)\s+${name}\s*=|(?:async\s+)?function\s+${name}\s*\()`);
  return lines.slice(top + 1, n - 1).some((l) => def.test(l));
}
// the source with each line comment blanked to spaces (same length), so a quote in one can't pair up
function mask(src) {
  return src.split('\n').map((l) => {
    let q = null;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (q) { if (ch === '\\') i++; else if (ch === q) q = null; continue; }
      if (ch === "'" || ch === '"' || ch === '`') { q = ch; continue; }
      if (ch === '/' && l[i + 1] === '/') return l.slice(0, i) + ' '.repeat(l.length - i);
    }
    return l;
  }).join('\n');
}
// Every place the word status is git's subcommand: a list whose words before it are only git's
// global options (and their values), or a runner's first argument. Each with what takes it.
function statusCalls(original) {
  const src = mask(original);
  const lines = original.split('\n');
  const lineAt = (i) => src.slice(0, i).split('\n').length;
  const calls = [];
  for (const m of src.matchAll(/'status'/g)) {
    const n = lineAt(m.index);
    if (/^\s*\/\//.test(lines[n - 1])) continue; // a comment
    const o = opener(src, m.index);
    if (o.at < 0 || o.kind === '{') continue;
    const before = elements(src.slice(o.at + 1, m.index));
    if (o.kind === '(') {
      // a runner's first argument: git('status', …), as a local varargs git takes it
      if (before.length) continue;
      const t = taker(src, o.at + 1);
      if (!/git/i.test(t.callee ?? '')) continue;
      calls.push({ line: n, text: lines[n - 1].trim(), callee: t.callee, raw: false, flag: false, stringForm: true });
      continue;
    }
    // a list: every word before status is a git option, an option's value, a spread or an expression
    let word = false;
    for (let k = 0; k < before.length; k++) {
      const e = before[k];
      const quoted = /^'[^']*'$/.test(e);
      const optValue = k > 0 && VALUE_OPTS.has(before[k - 1]);
      if (quoted && !/^'-/.test(e) && !optValue) { word = true; break; }
    }
    if (word) continue; // another command (fleet status) or a list of words
    const t = taker(src, o.at);
    calls.push({ line: n, text: lines[n - 1].trim(), callee: t.callee, raw: RAW.has(t.callee) && t.raw, rawEnvOff: /GIT_OPTIONAL_LOCKS: '0'/.test(t.call ?? ''), flag: before.includes("'--no-optional-locks'"), shadow: t.callee in HELPERS && shadowed(lines, n, t.callee) });
  }
  return calls;
}
function offenders(src) {
  return statusCalls(src).filter((c) => {
    if (c.flag) return false;
    const own = OWN_RUNNERS.find((r) => c.text === r.call);
    if (own) return !src.includes(own.proof);
    if (c.stringForm) return true; // a git('status', …) not listed above
    if (c.raw) return !c.rawEnvOff;
    if (NOT_GIT.has(c.callee)) return false;
    return !(c.callee in HELPERS) || c.shadow;
  });
}

test('every git status the kit runs has optional locks off', async (t) => {
  const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts/devteam.mjs'), 'utf8');
  await t.test('the shared helpers run git with GIT_OPTIONAL_LOCKS=0', () => {
    const missing = Object.keys(HELPERS).filter((name) => !helperOk(src, name));
    assert.deepEqual(missing, [], 'helpers that don\'t set GIT_OPTIONAL_LOCKS=0');
  });
  await t.test('a caller\'s own env is kept, with optional locks off', () => {
    // responderGit is the one shared helper that takes an env: its own line, run with a spawnSync that records
    const line = bodyOf(src, HELPERS.responderGit[0]);
    const seen = [];
    const responderGit = new Function('spawnSync', 'RESPONDER_GIT', 'mainRoot', `${line}\nreturn responderGit;`)((...a) => { seen.push(a); return {}; }, [], '/nowhere');
    responderGit(['status'], '/nowhere', { GIT_INDEX_FILE: '/nowhere/index', GIT_OPTIONAL_LOCKS: '1' });
    responderGit(['status']);
    const env = seen.map(([, , o]) => o.env ?? {});
    assert.deepEqual(env.map((e) => [e.GIT_INDEX_FILE, e.GIT_OPTIONAL_LOCKS, e.PATH]), [['/nowhere/index', '0', process.env.PATH], [process.env.GIT_INDEX_FILE, '0', process.env.PATH]], 'the env git gets, with a caller\'s own env and without');
  });
  await t.test('every other git status call carries it', () => {
    const calls = statusCalls(src);
    assert.ok(calls.length >= 20, `the scan finds the kit's status calls (found ${calls.length})`);
    assert.deepEqual(offenders(src).map((c) => `${c.line}: ${c.text.slice(0, 120)}`), [], 'a git status with optional locks on (give it --no-optional-locks; a list here that runs no git goes in NOT_GIT, by what takes it, with why)');
  });
  await t.test('the scan catches a new call that misses it', () => {
    const was = offenders(src).length;
    const added = (text) => offenders(`${src}\n${text}\n`).length - was;
    assert.equal(added("const r = spawnSync('git', ['status', '--porcelain'], { cwd: wt });"), 1, 'a new raw spawnSync git status');
    assert.equal(added("const x = run(['status', '--porcelain']);"), 1, 'a new status through a runner of its own');
    assert.equal(added("const y = gitStatus(['-C', wt, 'status']);"), 1, 'a new status through a git runner that is not a helper');
    assert.equal(added("const r2 = spawnSync('git', ['-C', path.join(a, b), 'status'], { cwd: wt });"), 1, 'a new status whose -C takes a call');
    assert.equal(added("const r3 = run(['-C', `${a}/b`, 'status']);"), 1, 'a new status whose -C takes a template');
    assert.equal(added("function probeShadow() {\n  const git = (args) => execFileSync('git', args);\n  return git(['status', '--porcelain']);\n}"), 1, 'a new status through a local runner named like a helper');
    assert.equal(added("const v = git('status', '--porcelain');"), 1, 'a new git(\'status\', …) through a varargs runner');
    assert.equal(added("const r4 = spawnSync('git', ['--git-dir', gd, '--work-tree=x', 'status'], { cwd: wt });"), 1, 'a new status after other global options');
    assert.equal(added("function probeTop() {\n  return git(['status', '--porcelain'], wt);\n}"), 0, 'one through the shared git helper is not');
    assert.equal(added("const z = run(['--no-optional-locks', 'status']);"), 0, 'one that carries the flag is not');
    assert.equal(added("const w = run(['fleet', 'status']);"), 0, 'a list where status is not git\'s subcommand is not');
  });
});

// ---- the reads, run: a stale index stays as it was, and a session's git add goes through ----

// A fleet with a worker's worktree, a planner's and a stray one, each with an index git wants to refresh.
function fleet(t) {
  const F = fleetFixture('reads-lock', { home: true });
  t.after(() => F.done());
  const { old, ok, g } = F;
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const ID = 'ch-01-tidy';
  ok(old, ['ticket', 'add', ID, '--json', JSON.stringify({ title: 'tidy up', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['tidy/**'], done_when: ['the tidy check passes'], notes: '' })], SUP);
  const wts = { worker: path.join(old, '.worktrees', ID), planner: path.join(old, '.worktrees', 'plan-beta'), stray: path.join(old, '.worktrees', 'stray-x') };
  g(['worktree', 'add', '-q', '-b', `ticket/${ID}`, wts.worker, 'origin/main'], old);
  ok(wts.worker, ['phase', 'build', '--task', 'T1'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: ID });
  g(['worktree', 'add', '-q', '-b', 'plan/beta', wts.planner, 'origin/main'], old);
  ok(wts.planner, ['phase', 'parked', '--note', 'parked'], { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'beta' });
  g(['worktree', 'add', '-q', '-b', 'stray', wts.stray, 'origin/main'], old);
  return { F, SUP, ID, wts, root: old, base: F.base, dt: path.join(old, DT_REL), env: (role) => ({ ...F.env(role), ...NOWHERE }) };
}
const indexOf = (root, wt) => path.join(root, '.git/worktrees', path.basename(wt), 'index');
const stamp = (file) => { const s = fs.statSync(file, { bigint: true }); return `${s.mtimeNs}:${s.ino}`; };
const same = (a, b) => fs.realpathSync(a) === fs.realpathSync(b);
// a tracked file's mtime moved on, its bytes the same: git status refreshes that entry and writes the index
function staleIndex(wt) {
  const tracked = execFileSync('git', ['ls-files'], { cwd: wt, encoding: 'utf8' }).split('\n')[0];
  sleep(1100);
  const now = new Date();
  fs.utimesSync(path.join(wt, tracked), now, now);
}

// One read with every worktree's index stale: what each index was before and after, any lock left,
// and every git status it ran (traced). run(trace) runs it and returns its exit and stderr.
function staleRead(X, name, run) {
  const trace = path.join(X.base, `trace-${name.replace(/\W+/g, '-')}-${Date.now()}.jsonl`);
  for (const wt of Object.values(X.wts)) staleIndex(wt);
  const before = Object.fromEntries(Object.entries(X.wts).map(([k, wt]) => [k, stamp(indexOf(X.root, wt))]));
  const r = run(traced(trace));
  const after = Object.fromEntries(Object.entries(X.wts).map(([k, wt]) => [k, stamp(indexOf(X.root, wt))]));
  const locks = Object.keys(X.wts).filter((k) => fs.existsSync(`${indexOf(X.root, X.wts[k])}.lock`));
  return { name, r, before, after, locks, lines: traceLines(trace) };
}
const kitRead = (X, args, role) => staleRead(X, args.join(' '), (extra) => spawnSync(process.execPath, [X.dt, ...args], { cwd: X.root, env: { ...X.env(role), ...extra }, encoding: 'utf8' }));
function readsIn(s, X, which) {
  assert.equal(s.r.status, 0, `${s.name}: ${s.r.stderr}`);
  for (const k of which) assert.ok(s.lines.some((l) => same(l.at, X.wts[k])), `${s.name} runs a git status in the ${k}'s worktree`);
}
function leavesIndex(s, X, which) {
  readsIn(s, X, which);
  assert.deepEqual(Object.keys(X.wts).filter((k) => s.after[k] !== s.before[k]), [], `${s.name}: worktrees whose index it rewrote`);
  assert.deepEqual(s.locks, [], `${s.name}: worktrees with an index.lock left`);
}
function locksOff(s, X, which) {
  readsIn(s, X, which);
  assert.deepEqual(s.lines.filter((l) => !l.off).map((l) => `${l.args} in ${path.basename(l.at)}`), [], `${s.name}: git status with optional locks on`);
}

// A read held inside its git status in one worktree: an untracked folder whose .gitignore is a fifo,
// which status opens in its untracked scan, where it waits for a writer (Linux shows that wait as
// wchan wait_for_partner). While it waits: is there an index.lock, and does a git add there go through?
// Then the fifo is opened and closed, and the read finishes.
function waitingGit(wt) {
  for (const p of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(p)) continue;
    try {
      const cmd = cliRead(fs.readFileSync, fs, `/proc/${p}/cmdline`, 'utf8').split('\0');
      if (path.basename(cmd[0]) !== 'git' || !cmd.includes('status')) continue;
      const c = cmd.indexOf('-C');
      if (!same(c >= 0 ? cmd[c + 1] : fs.readlinkSync(`/proc/${p}/cwd`), wt)) continue;
      if (cliRead(fs.readFileSync, fs, `/proc/${p}/wchan`, 'utf8').trim() === 'wait_for_partner') return p;
    } catch {}
  }
  return null;
}
const release = (fifo) => { try { fs.closeSync(fs.openSync(fifo, fs.constants.O_RDWR | fs.constants.O_NONBLOCK)); } catch {} };
// Whether the hold works here: a plain git status in a scratch repo waits on the fifo, and /proc shows
// it, within 10 s. Found once, before the tests that hold a read, so a kernel that hides the wait fails
// the test below by name rather than each hold running to its bound.
async function holdWorks() {
  const dir = fs.mkdtempSync(path.join(TRACE_DIR, 'hold-'));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  fs.mkdirSync(path.join(dir, 'scratch'));
  fs.writeFileSync(path.join(dir, 'scratch/a.txt'), 'x\n');
  const fifo = path.join(dir, 'scratch/.gitignore');
  execFileSync('mkfifo', [fifo]);
  const child = spawn('git', ['status', '--porcelain'], { cwd: dir, stdio: 'ignore' });
  const exited = new Promise((resolve) => child.on('exit', resolve));
  const by = Date.now() + 10000;
  let seen = null;
  while (!(seen = waitingGit(dir)) && child.exitCode === null && Date.now() < by) await new Promise((r) => setTimeout(r, 50));
  const letGo = setInterval(() => release(fifo), 100);
  release(fifo);
  await exited;
  clearInterval(letGo);
  return !!seen;
}
const HOLD = process.platform === 'linux' ? await holdWorks() : false;
const HOLD_SKIP = HOLD ? false : 'the fifo hold is not seen on this kernel (on Linux its own test says so)';
async function heldRead(X, name, which, start) {
  const wt = X.wts[which];
  staleIndex(wt);
  fs.mkdirSync(path.join(wt, 'scratch'), { recursive: true });
  fs.writeFileSync(path.join(wt, 'scratch/a.txt'), 'x\n');
  const fifo = path.join(wt, 'scratch/.gitignore');
  execFileSync('mkfifo', [fifo]);
  const lock = `${indexOf(X.root, wt)}.lock`;
  const child = start();
  let err = '';
  child.stderr?.on('data', (d) => { err += d; });
  const exited = new Promise((resolve) => child.on('exit', (code) => resolve(code)));
  const seen = {};
  try {
    const by = Date.now() + 45000;
    while (!waitingGit(wt) && child.exitCode === null && Date.now() < by) await new Promise((r) => setTimeout(r, 50));
    assert.ok(waitingGit(wt), child.exitCode === null ? `${name} never reached the ${which}'s git status in 45 s: ${err}` : `${name} exited before reading the ${which}'s worktree: ${err}`);
    seen.lock = fs.existsSync(lock);
    fs.writeFileSync(path.join(wt, 'person.md'), 'a person at work\n');
    seen.add = spawnSync('git', ['add', 'person.md'], { cwd: wt, encoding: 'utf8', timeout: 20000 });
  } finally {
    // every status that opens it gets a partner, until the read is done
    const letGo = setInterval(() => release(fifo), 100);
    release(fifo);
    seen.code = await exited;
    clearInterval(letGo);
    seen.err = err;
    fs.rmSync(path.join(wt, 'scratch'), { recursive: true, force: true });
    spawnSync('git', ['reset', '-q', '--', 'person.md'], { cwd: wt });
    fs.rmSync(path.join(wt, 'person.md'), { force: true });
  }
  assert.equal(seen.code, 0, `${name} finishes once the fifo lets go: ${err}`);
  return seen;
}
const kitHeld = (X, args, role, which) => heldRead(X, args.join(' '), which, () => spawn(process.execPath, [X.dt, ...args], { cwd: X.root, env: X.env(role), stdio: ['ignore', 'ignore', 'pipe'] }));
const noLock = (h, name, which) => assert.equal(h.lock, false, `an index.lock in the ${which}'s worktree while ${name} reads it`);
const addGoes = (h, name, which) => assert.equal(h.add.status, 0, `git add in the ${which}'s worktree during ${name}: ${h.add.stderr}`);

test('the hold the tests below use works here: Linux shows a git status waiting on the fifo', { skip: process.platform === 'linux' ? false : 'needs Linux\'s /proc' }, () => {
  assert.ok(HOLD, 'a git status waiting to open a fifo .gitignore is not seen with wchan wait_for_partner on this kernel');
});

test('the dashboard\'s data read, status and fleet status: a stale index left as it was, optional locks off, no index.lock, and a git add meanwhile succeeds', { skip: process.platform === 'win32' ? 'no mkfifo' : false }, async (t) => {
  const X = fleet(t);
  for (const [args, which, held] of [[['dashboard-data'], ['planner'], ['planner']], [['status'], ['planner'], ['planner']], [['fleet', 'status', '--json'], ['worker', 'planner', 'stray'], ['worker', 'stray']]]) {
    const name = args.join(' ');
    await t.test(name, async (t) => {
      const s = kitRead(X, args, X.SUP);
      const hs = [];
      if (HOLD) for (const w of held) hs.push([w, await kitHeld(X, args, X.SUP, w)]);
      await t.test('leaves every stale index as it was, no lock left', () => leavesIndex(s, X, which));
      await t.test('every git status it runs has optional locks off', () => locksOff(s, X, which));
      await t.test('takes no index.lock while it reads', { skip: HOLD_SKIP }, () => { for (const [w, h] of hs) noLock(h, name, w); });
      await t.test('a git add there meanwhile succeeds', { skip: HOLD_SKIP }, () => { for (const [w, h] of hs) addGoes(h, name, w); });
    });
  }
});

// The recovery after a restart: accounts-tick relaunching a gone worker first reads its worktree
// (relaunchTier) to order the relaunches.
test('recover (accounts-tick\'s relaunch of gone sessions, the read a recovery waits on): a gone worker\'s worktree is read with its stale index left as it was, no lock taken, and a git add meanwhile succeeds', { skip: hasTmux ? false : 'no tmux' }, async (t) => {
  const F = recoveryFixture('reads-lock-tick');
  t.after(() => F.done());
  const gone = (id) => {
    const wt = path.join(F.root, '.worktrees', id);
    execFileSync('git', ['worktree', 'add', '-q', '-b', `ticket/${id}`, wt, 'main'], { cwd: F.root });
    F.worker(id);
    return wt;
  };
  const tick = (extra = {}) => spawnSync(process.execPath, [path.join(F.root, DT_REL), 'accounts-tick'], { cwd: F.root, env: F.env({ ...UNDER(F), ...extra }), encoding: 'utf8' });
  const X1 = { root: F.root, base: F.base, wts: { worker: gone('demo-01-a') } };
  const s = staleRead(X1, 'accounts-tick', (extra) => tick(extra));
  const X2 = { root: F.root, base: F.base, wts: { worker: gone('demo-02-b') } };
  const h = HOLD && await heldRead(X2, 'accounts-tick', 'worker', () => spawn(process.execPath, [path.join(F.root, DT_REL), 'accounts-tick'], { cwd: F.root, env: F.env(UNDER(F)), stdio: ['ignore', 'ignore', 'pipe'] }));
  await t.test('leaves the stale index as it was, no lock left', () => { assert.match(s.r.stdout, /relaunched demo-01-a/); leavesIndex(s, X1, ['worker']); });
  await t.test('every git status it runs has optional locks off', () => locksOff(s, X1, ['worker']));
  await t.test('takes no index.lock while it reads', { skip: HOLD_SKIP }, () => noLock(h, 'accounts-tick', 'worker'));
  await t.test('a git add there meanwhile succeeds', { skip: HOLD_SKIP }, () => addGoes(h, 'accounts-tick', 'worker'));
});

// ---- the writes still lock ----

test('the kit\'s own writes still take the index lock: a handoff\'s commit with index.lock held is refused and leaves the lock alone', (t) => {
  const X = fleet(t);
  const wt = X.wts.worker;
  const lock = `${indexOf(X.root, wt)}.lock`;
  fs.writeFileSync(lock, 'held by a person\n');
  try {
    const r = spawnSync(process.execPath, [X.dt, 'handoff'], { cwd: wt, env: X.env({ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: X.ID }), input: 'what is done: nothing yet\n', encoding: 'utf8' });
    assert.notEqual(r.status, 0, `handoff should be refused: ${r.stdout}`);
    assert.match(r.stderr, /index\.lock': File exists/);
    assert.equal(cliRead(fs.readFileSync, fs, lock, 'utf8'), 'held by a person\n', 'the lock is the holder\'s, untouched');
  } finally { fs.rmSync(lock, { force: true }); }
});
