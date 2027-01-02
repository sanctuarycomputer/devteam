/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HUB_PORT } from './dashboard/data.mjs';
import { PRUNE_CACHE_MIN } from './machine-prune.mjs';
import { PRUNE_DAY_MS } from './machine-prune.mjs';
import { PRUNE_QUIET_DAYS } from './state.mjs';
import { PRUNE_SCRATCH_DAYS } from './machine-prune.mjs';
import { PRUNE_SHORT } from './machine-prune-scratch.mjs';
import { PRUNE_TEMP_DAYS } from './machine-prune.mjs';
import { PRUNE_TEMP_MAX } from './machine-prune.mjs';
import { PRUNE_TOKEN_BUDGET } from './machine-prune.mjs';
import { RESPONDER_NAME } from './responder.mjs';
import { TMUX_TIMEOUT_MS } from './base.mjs';
import { UPKEEP_MOVE_STALE_HOURS } from './log.mjs';
import { busyIn } from './fleet.mjs';
import { claudeScratchKey } from './fleet.mjs';
import { firstLine } from './reviews.mjs';
import { git } from './base.mjs';
import { hours } from './base.mjs';
import { isObj } from './canvas-command.mjs';
import { memoryKitScript } from './hub/memory.mjs';
import { nowIso } from './base.mjs';
import { out } from './base.mjs';
import { pruneAge } from './machine-prune.mjs';
import { pruneBy } from './machine-prune-run.mjs';
import { pruneFinding } from './machine-prune.mjs';
import { pruneFinished } from './machine-prune.mjs';
import { pruneGb } from './machine-prune.mjs';
import { pruneKnob } from './machine-prune.mjs';
import { pruneNewest } from './machine-prune.mjs';
import { pruneOnly } from './machine-prune.mjs';
import { pruneProcFindings } from './machine-prune.mjs';
import { pruneProcRead } from './machine-prune.mjs';
import { pruneProjectsDir } from './machine-prune.mjs';
import { pruneRestored } from './machine-prune-run.mjs';
import { pruneRule } from './machine-prune.mjs';
import { pruneScratchFindings } from './machine-prune-scratch.mjs';
import { pruneShort } from './machine-prune.mjs';
import { pruneShortHeld } from './machine-prune-scratch.mjs';
import { pruneShortIndex } from './machine-prune-scratch.mjs';
import { pruneShortNamed } from './machine-prune-scratch.mjs';
import { pruneShortSaid } from './machine-prune-scratch.mjs';
import { pruneSubDirs } from './machine-prune.mjs';
import { pruneThere } from './machine-prune-run.mjs';
import { pruneTokenCache } from './machine-prune.mjs';
import { pruneTokenWords } from './machine-prune.mjs';
import { pruneTokens } from './machine-prune.mjs';
import { pruneTranscriptOf } from './machine-prune.mjs';
import { pruneUnsized } from './machine-prune.mjs';
import { pruneWorktrees } from './machine-prune.mjs';
import { readText } from './base.mjs';
import { realPath } from './state.mjs';
import { repo } from './repos.mjs';
import { safe } from './box-pins.mjs';
import { sessionBounds } from './hub/bounds.mjs';
import { spawnSync } from 'node:child_process';
import { tempDirs } from './recover.mjs';
import { within } from './recover.mjs';
/* imports end */
// ---- the classes from the box survey (2026-12-12): what the live box showed running away ----
// A knob for a threshold, by name (DEVTEAM_PRUNE_<name>), read only under DEVTEAM_TEST.
export const pruneK = (name, dflt) => pruneKnob(`DEVTEAM_PRUNE_${name}`, dflt);
// many findings of one kind in one folder are one line, its items each acted on alone
export const PRUNE_GROUP_MIN = 5;
// processes that are the machine's own, whatever they look like: never a finding of the process classes
export const PRUNE_KEEP_COMMS = new Set(['tini', 'init', 'systemd', 'postgres', 'ttyd', 'sshd', 'dockerd', 'containerd']);
// a test run, by its command
export const PRUNE_TEST_RE = /(^|[\s/])(rails test|rake test|rspec|jest|vitest|mocha|playwright test)\b|\bnode (--test\b|[^\s]*test\/run\.mjs)/;
// the window names the kit and the box give their panes; an agent in any other is one nobody launched by the book
export const PRUNE_WINDOWS = /^(operator|hub|shell|supervisor|sup-.+|supervisor-shell|dashboard|responder|planner|session-t-\d{8}-\d{9}-[a-z0-9]+(-[a-z0-9]+)*|[a-z][a-z0-9]*(-[a-z][a-z0-9]*)*-\d+(-[a-z0-9-]+)?|(chore|plan|review|records|tmp)-[\w-]+)$/;
// temp entries the box keeps (caches it reads, watchman's state, the operator's files)
export const PRUNE_TEMP_KEEP = /^(\.devteam-prune-quarantine-\d+|claude-\d+|tmux-\d+|tsx-\d+|node-compile-cache|devteam-kit-compile-cache|jest_rs|metro-cache|playwright-transform-cache-.*|v\d[\w.]*-compile-cache.*|[\w.-]+-state|devteam-kit-ports|checkin-.*\.txt|event-log-.*)$/;
export const PRUNE_TEMP_CACHES = /^(node-compile-cache|devteam-kit-compile-cache|jest_rs|tsx-\d+|metro-cache|playwright-transform-cache-.*|v\d[\w.]*-compile-cache.*)$/;
export const PRUNE_TEMP_EPHEMERAL = /^yarn--\d{13}-0\.\d+$/;
export const PRUNE_BROWSER_PROFILE = /^(\.?org\.chromium\.Chromium\.|\.?com\.google\.Chrome\.|puppeteer_dev_chrome_profile-|playwright-artifacts-|playwright_chromiumdev_profile-)[A-Za-z0-9]{6}$/;
export const PRUNE_BUILD_DIRS = new Set(['node_modules', '.next', 'dist', 'build', 'coverage', 'tmp', '.turbo', 'storybook-static', 'playwright-report', 'test-results']);
// A sorted index of paths, and whether one of them is p or under it.
export const pruneIndex = (paths) => [...new Set(paths.filter((p) => typeof p === 'string' && p.startsWith('/')))].sort();
export function pruneHasUnder(idx, p) {
  const lower = (k) => { let lo = 0, hi = idx.length; while (lo < hi) { const m = (lo + hi) >> 1; if (idx[m] < k) lo = m + 1; else hi = m; } return lo; };
  const dir = p.replace(/\/+$/, '') || '/';
  if (idx[lower(dir)] === dir) return true;
  const i = lower(`${dir}/`);
  return i < idx.length && idx[i].startsWith(`${dir}/`);
}
// The listening unix sockets: Map inode -> path.
export function pruneUnixListen() {
  const m = new Map();
  for (const l of (readText('/proc/net/unix') ?? '').split('\n').slice(1)) {
    const c = l.trim().split(/\s+/);
    if (c.length >= 8 && c[3] === '00010000' && c[7].startsWith('/')) m.set(c[6], c[7]);
  }
  return m;
}
// Every file this user's processes hold open: an index (pruneIndex), read once a context.
export function pruneOpen(x) {
  if (x.memo?.open) return x.memo.open;
  // a file opened by a name it has no more, but that still has another (one put back, prunePutBack): by its inode
  const held = [], other = new Set();
  for (const p of x.all?.values() ?? []) {
    let fds = [];
    try { fds = fs.readdirSync(`/proc/${p.pid}/fd`); } catch { continue; }
    for (const fd of fds) { try { const to = fs.readlinkSync(`/proc/${p.pid}/fd/${fd}`); if (!to.startsWith('/')) continue; held.push(to.replace(/ \(deleted\)$/, '')); if (!to.endsWith(' (deleted)')) continue; const st = fs.statSync(`/proc/${p.pid}/fd/${fd}`); if (st.nlink) other.add(`${st.dev}:${st.ino}`); } catch {} }
  }
  (x.memo ??= {}).openElsewhere = other;
  x.memo.open = pruneIndex(held);
  return x.memo.open;
}
// Is anything using this path: a pane or process in it, a command naming it, an executable or socket in it, a file open in it?
export const pruneLive = (x, p) => [p, realPath(p)].some((q) => pruneHasUnder(x.live, q) || pruneHasUnder(pruneOpen(x), q)) || pruneOpenElsewhere(x, p);
export function pruneOpenElsewhere(x, p) {
  if (!x.memo?.openElsewhere?.size) return false;
  try { const st = fs.lstatSync(p); return x.memo.openElsewhere.has(`${st.dev}:${st.ino}`); } catch { return false; }
}
// Is there a git checkout (a .git) in this folder, depth levels down? Unknown (too big to look) is yes.
export function pruneHasGit(p, depth = 4) {
  let seen = 0;
  const walk = (q, d) => {
    let names = [];
    try { names = fs.readdirSync(q, { withFileTypes: true }); } catch { return false; }
    if ((seen += names.length) > 50000) return true;
    for (const e of names) {
      if (e.name === '.git') return true;
      if (d > 0 && e.isDirectory() && e.name !== 'node_modules' && walk(path.join(q, e.name), d - 1)) return true;
    }
    return false;
  };
  return walk(p, depth);
}
// Every entry under p, read whole, never following a link: { git } a git checkout or bare repository at
// any depth, { kept } a name that is the operator's or stacksbot's, { mount } something on another
// device, { fresh } a file or folder written or created within quietMs, { unread } what can't be read or
// is too big to finish (never taken for clean); with stamp, one value for everything read (names, sizes,
// times), so a second read says whether anything changed, and bytes.
// (created: a copy that kept its old times is new all the same; a test can't set that, so it opts in)
export const PRUNE_WALK_MAX = 3000000;
export const pruneWalkBudget = { until: 0 };
// the device a path is on (a test names a path that counts as another one's mount)
export const pruneDev = (p, st) => (process.env.DEVTEAM_TEST && process.env.DEVTEAM_PRUNE_OTHER_DEV === p ? -1 : st.dev);
// .git (a folder, or a linked worktree's file), or a bare repository
export const pruneGitIn = (names) => (names.includes('.git') ? '.git' : names.includes('HEAD') && names.includes('objects') && names.includes('refs') ? 'HEAD' : null);
export function pruneWalk(p, quietMs, now = Date.now()) {
  const born = !process.env.DEVTEAM_TEST || process.env.DEVTEAM_PRUNE_BIRTH === '1';
  const stack = [p], h = crypto.createHash('sha1');
  let n = 0, young = null, bytes = 0, dev = null;
  const linked = new Map();
  while (stack.length) {
    const q = stack.pop();
    if (++n > pruneK('WALK_MAX', PRUNE_WALK_MAX)) return { unread: `too big to read whole (over ${pruneK('WALK_MAX', PRUNE_WALK_MAX)} entries): look at it by hand` };
    if (n % 1000 === 0 && Date.now() > pruneWalkBudget.until) return { unread: 'too big to read whole in a run by hand: the daily run reads it' };
    let st;
    try { st = fs.lstatSync(q); } catch { return { unread: `${q} went or can't be read` }; }
    dev ??= st.dev;
    if (pruneDev(q, st) !== dev) return { mount: q };
    if (q !== p && pruneProtected(path.basename(q))) return { kept: q };
    // a file with more links frees its space only when all of them are in here, and then once
    if (st.isDirectory() || st.nlink < 2) bytes += (st.blocks ?? 0) * 512;
    else { const l = linked.get(st.ino) ?? { left: st.nlink }; if (--l.left === 0) bytes += (st.blocks ?? 0) * 512; linked.set(st.ino, l); }
    h.update(`${path.relative(p, q)}\0${st.ino}\0${st.size}\0${st.mtimeMs}\0${st.mode}\n`);
    // a checkout outranks a fresh file: the walk goes on for one
    if (!young && now - Math.max(st.mtimeMs, born ? st.birthtimeMs || 0 : 0) < quietMs) young = q;
    if (!st.isDirectory()) continue;
    let names;
    try { names = fs.readdirSync(q).sort(); } catch { return { unread: `${q} can't be read` }; }
    const git = pruneGitIn(names);
    if (git && pruneRepoKept(q)) return { kept: q };
    if (git) return { git: path.join(q, git) };
    for (const m of names) stack.push(path.join(q, m));
  }
  return { ...(young ? { fresh: young } : {}), stamp: h.digest('hex'), bytes };
}
// git's own answer for a clone: null when it is clean (nothing uncommitted or untracked), has
// no stash, is its repository's only worktree, and every commit is on a remote branch; else why not
export function pruneGitPushed(dir) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/.test(k)));
  const git = (...a) => { const r = spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8', timeout: 60000, env: { ...env, GIT_OPTIONAL_LOCKS: '0' }, stdio: ['ignore', 'pipe', 'pipe'] }); if (r.status !== 0) throw new Error(`git ${a[0]} failed`); return r.stdout.trim(); };
  try {
    const st = fs.lstatSync(path.join(dir, '.git'), { throwIfNoEntry: false });
    if (!st?.isDirectory() || st.isSymbolicLink()) return 'its .git is no folder of its own';
    if (git('rev-parse', '--is-bare-repository') !== 'false' || git('rev-parse', '--absolute-git-dir') !== fs.realpathSync(path.join(dir, '.git'))) return 'not a plain clone';
    if (git('worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree ')).length !== 1) return 'its repository has other worktrees';
    if (git('status', '--porcelain=v1', '--untracked-files=all', '--ignore-submodules=none')) return 'uncommitted or untracked files';
    if (git('stash', 'list')) return 'a stash';
    if (!git('for-each-ref', '--count=1', 'refs/remotes')) return 'no remote branch';
    if (git('rev-list', '--max-count=1', '--all', '--not', '--remotes')) return 'commits on no remote branch';
    return null;
  } catch (e) { return `git can't say (${e.message})`; }
}
// Clones that look done with (reported, never acted on): in Claude Code's scratch (not a live session's) and in each repo's run/scratchkit-*,
// looked for a few levels down, never below a clone; each asked of git
export function pruneCheckoutFindings(x) {
  if (x.memo?.clones) return x.memo.clones;
  const found = [];
  let budget = pruneK('CLONE_SCAN_MAX', 200000);
  const look = (start, depth, out) => {
    const st = fs.lstatSync(start, { throwIfNoEntry: false });
    if (!st?.isDirectory() || st.isSymbolicLink() || --budget < 0) return;
    const names = pruneLs(start);
    if (names.includes('.git')) { if (fs.lstatSync(path.join(start, '.git'), { throwIfNoEntry: false })?.isDirectory()) out.push(start); return; }
    if (depth > 0) for (const n of names) if (n !== 'node_modules') look(path.join(start, n), depth - 1, out);
  };
  const cands = [];
  const root = x.scratchRoot;
  if (root && fs.lstatSync(root, { throwIfNoEntry: false })?.isDirectory()) for (const n of pruneLs(root)) { const o = []; look(path.join(root, n), 6, o); cands.push(...o.map((d) => ({ where: d, parent: path.join(root, n), kind: 'scratch' }))); }
  for (const r of x.roots) {
    const run = path.join(r, 'docs', 'devteam', 'run');
    for (const n of pruneLs(run).filter((m) => /^scratchkit-[\w.-]+$/.test(m))) { const o = []; look(path.join(run, n), 3, o); cands.push(...o.map((d) => ({ where: d, parent: run, kind: path.basename(r) }))); }
  }
  for (const c of cands) {
    if (pruneProtected(c.where) || pruneRepoKept(c.where) || pruneSessionLive(x, c.where, 'checkout-pushed') || pruneLive(x, c.where)) continue;
    c.age_s = pruneAgeOf(x, c.where, 2);
    if (c.age_s < PRUNE_SCRATCH_DAYS * 86400 || pruneGitPushed(c.where)) continue;
    found.push(c);
  }
  const sizes = x.du(found.map((c) => c.where));
  for (const c of found) c.bytes = sizes.get(c.where) ?? null;
  (x.memo ??= {}).clones = pruneGrouped(pruneRule('checkout-pushed'), found, (c) => c.kind,
    (c) => ({ what: `clone ${path.basename(c.where)}`, where: c.where, parent: c.parent, age_s: c.age_s, bytes: c.bytes, why: `a git clone, clean, no stash, every commit on a remote branch; untouched ${pruneAge(c.age_s)}, nobody in it: look for ignored files (.env) and fetch first, then remove it by hand` }),
    (k, es) => ({ what: `${es.length} clones`, where: es[0].parent, parent: es[0].parent, why: `${es.length} git clones ${k === 'scratch' ? 'in Claude Code\'s scratch' : `in ${k}'s run/scratchkit-*`}, each clean, no stash, every commit on a remote branch, untouched ${PRUNE_SCRATCH_DAYS} days or more, nobody in them: look for ignored files (.env) and fetch first, then remove them by hand` }));
  return x.memo.clones;
}
// a tool's cache entries untouched for a week: jest's (jest_rs) and tsx's (tsx-<uid>) in temp, entry by entry
export function pruneToolCacheFindings(x) {
  if (x.memo?.toolCache) return x.memo.toolCache;
  const uid = typeof process.getuid === 'function' ? process.getuid() : -1;
  const es = [];
  for (const t of pruneTemps()) for (const n of ['jest_rs', `tsx-${uid}`]) {
    const d = path.join(t, n), ds = fs.lstatSync(d, { throwIfNoEntry: false });
    if (!ds?.isDirectory() || ds.isSymbolicLink() || ds.uid !== uid) continue;
    for (const m of pruneLs(d)) {
      const p = path.join(d, m), st = fs.lstatSync(p, { throwIfNoEntry: false });
      if (!st || st.uid !== uid || !(st.isFile() || st.isDirectory()) || x.now - st.mtimeMs < 7 * 86400000) continue;
      const age = st.isFile() ? Math.round((x.now - st.mtimeMs) / 1000) : pruneAgeOf(x, p, 2);
      if (age >= 7 * 86400) es.push({ where: p, parent: d, age_s: age, bytes: st.isFile() ? st.blocks * 512 : null });
    }
  }
  (x.memo ??= {}).toolCache = pruneGrouped(pruneRule('cache-tool-old'), es, (e) => e.parent,
    (e) => ({ what: `cache entry ${path.basename(e.parent)}/${path.basename(e.where)}`, where: e.where, parent: e.parent, bytes: e.bytes, age_s: e.age_s, why: `untouched ${pruneAge(e.age_s)}; ${path.basename(e.parent).startsWith('jest') ? 'jest' : 'tsx'} makes it again when it needs it` }),
    (k, g) => ({ what: `${g.length} entries of ${path.basename(k)}`, where: k, parent: k, why: `each untouched 7 days or more; the tool makes each again when it needs it, and the cache itself stays` }));
  return x.memo.toolCache;
}
// a temp entry's pattern: its name up to its first part with a digit, its last part always dropped
export function pruneTempPattern(name) {
  const parts = name.split(/([-_.]+)/);
  let outp = '';
  for (let i = 0; i < parts.length - 1; i += 2) { if (/\d/.test(parts[i]) || parts[i].length > 24) break; outp += parts[i] + parts[i + 1]; }
  return `${outp || name.slice(0, 1)}*`;
}
// entries [{ where, parent, bytes, age_s }] as findings: one each, or one a group when a group has PRUNE_GROUP_MIN or more
export function pruneGrouped(rule, entries, keyOf, each, group) {
  const found = [];
  for (const [k, es] of pruneBy(entries, keyOf)) {
    if (es.length < PRUNE_GROUP_MIN) { for (const e of es) found.push(pruneFinding(rule, each(e))); continue; }
    const sized = es.filter((e) => Number.isFinite(e.bytes));
    found.push(pruneFinding(rule, { ...group(k, es), items: es.map((e) => ({ where: e.where, parent: e.parent })), bytes: sized.length ? sized.reduce((n, e) => n + e.bytes, 0) : null, ...(sized.length && sized.length < es.length ? { unsized: es.length - sized.length } : {}), age_s: es.reduce((n, e) => (Number.isFinite(e.age_s) && (n === null || e.age_s < n) ? e.age_s : n), null) }));
  }
  return found;
}
// a group's biggest three by name, for its line (--json lists every one)
export const pruneBiggest = (es, from) => `the biggest: ${[...es].sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0)).slice(0, 3).map((e) => path.relative(from, e.where)).join(', ')} (all in --json)`;
export const pruneAgeOf = (x, p, depth = 2) => Math.round((x.now - pruneNewest(p, depth)) / 1000);
export const pruneDirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.isSymbolicLink()).map((e) => path.join(d, e.name)); } catch { return []; } };
export const pruneLs = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
// the numbers in the names of every .worktrees/ entry here: a live ticket's id names its databases and review folders
export const pruneLiveNumbers = (x) => ((x.memo ??= {}).nums ??= new Set(x.roots.flatMap((r) => pruneLs(path.join(r, '.worktrees'))).flatMap((n) => n.match(/\d+/g) ?? [])));
// the folder's processes and their resident memory: [{ pid, comm, rss }]
export const pruneTree = (x, pid) => { const kids = []; for (const p of x.all?.values() ?? []) if (x.ancestors(p.pid).includes(pid)) kids.push(p); return kids; };

// c: the processes the survey found: spring servers, tail -f, test runs, zombies, kit daemons,
// a stray postgres cluster, all claimed in pruneProcFindings; the rest each read their own facts.
// an agent of any harness, by its command: never stopped, nor anything with one under it
export const pruneIsAgent = (p) => ['agent', 'claude-other', 'claude-tool'].includes(p.kind) || [p.comm, p.args[0] ?? '', path.basename(p.exe ?? '')].some((w) => /^(claude|codex|opencode)(\.exe)?$/.test(path.basename(w)));
// what a process was started with: a name in its environment (only this user's can be read), else null
export const pruneEnv = (p, name) => { const e = (pruneProcRead(`/proc/${p.pid}/environ`) ?? '').split('\0').find((l) => l.startsWith(`${name}=`)); return e ? e.slice(name.length + 1) : null; };
// the kit's test run a process belongs to, by its environment as test/run.mjs and lib/private-tmp.mjs
// set it: that run's folder, else null
export const PRUNE_RUN = /^dtr-[A-Za-z0-9]{6}$/;
export function pruneTestRun(p) {
  const t = pruneEnv(p, 'TMPDIR');
  return t && path.isAbsolute(t) && PRUNE_RUN.test(path.basename(t)) && pruneEnv(p, 'DEVTEAM_TEST_SHARED_TMP') ? path.resolve(t) : null;
}
// does anything else read what this process writes to its stdout? (a pipe nobody else holds, /dev/null, a
// deleted file: no; a socket: always yes, as the other end of a pair can't be found from /proc)
export const pruneOut = (p) => { try { return fs.readlinkSync(`/proc/${p.pid}/fd/1`); } catch { return 'an output that can\'t be read'; } };
export function pruneNoReader(x, p, unread = true) {
  let to = null;
  try { to = fs.readlinkSync(`/proc/${p.pid}/fd/1`); } catch { return unread; }
  if (to === '/dev/null' || to.endsWith(' (deleted)')) return true;
  if (!/^pipe:\[\d+\]$/.test(to)) return false;
  for (const q of x.all?.values() ?? []) {
    if (q.pid === p.pid) continue;
    let fds = [];
    try { fds = fs.readdirSync(`/proc/${q.pid}/fd`); } catch { continue; }
    for (const fd of fds) { try { if (fs.readlinkSync(`/proc/${q.pid}/fd/${fd}`) === to) return false; } catch {} }
  }
  return true;
}
// listening TCP sockets by inode: { port, all (bound to every interface) }, and established connections by local port
export function pruneTcp() {
  const listen = new Map(), est = new Map();
  for (const f of ['/proc/net/tcp', '/proc/net/tcp6']) for (const l of (readText(f) ?? '').split('\n').slice(1)) {
    const c = l.trim().split(/\s+/);
    if (c.length < 10) continue;
    const [addr, ph] = c[1].split(':');
    const port = parseInt(ph, 16);
    // an accepted connection's row has the listener's own port and family as its local end
    const fam = f.endsWith('6') ? 6 : 4;
    if (c[3] === '0A') listen.set(c[9], { port, all: /^0+$/.test(addr), fam });
    else if (c[3] === '01') est.set(`${fam}:${port}`, (est.get(`${fam}:${port}`) ?? 0) + 1);
  }
  return { listen, est };
}
export const PRUNE_PORTS_KEPT = (port) => (port >= 4320 && port <= 4340) || [5432, 5433, 7681].includes(port);
export function prunePortFindings(x) {
  if (x.memo?.ports) return x.memo.ports;
  const { listen, est } = pruneTcp();
  const claimed = new Set(pruneProcFindings(x).filter((f) => f.safe).map((f) => f.pid));
  const found = [];
  for (const p of x.procs?.values() ?? []) {
    if (x.mine.has(p.pid) || p.pid === 1 || ['own', 'agent', 'tmux'].includes(p.kind) || PRUNE_KEEP_COMMS.has(p.comm) || claimed.has(p.pid)) continue;
    if (p.age_s === null || p.age_s < x.knob.minAge) continue;
    let fds = [];
    try { fds = fs.readdirSync(`/proc/${p.pid}/fd`); } catch { continue; }
    const ports = [];
    for (const fd of fds) { try { const m = /^socket:\[(\d+)\]$/.exec(fs.readlinkSync(`/proc/${p.pid}/fd/${fd}`)); const l = m && listen.get(m[1]); if (l && !PRUNE_PORTS_KEPT(l.port) && !ports.some((q) => q.port === l.port)) ports.push(l); } catch {} }
    if (!ports.length) continue;
    const pane = x.inPane(p.pid), re = x.reparented(p);
    let conns = ports.reduce((n, l) => n + (est.get(`${l.fam}:${l.port}`) ?? 0), 0);
    // a probe (a port scanner, a preview gateway) holds a connection for a moment: read again before calling it in use
    if (conns && p.cwd_gone && !pane) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 700); const again = pruneTcp().est; conns = Math.min(conns, ports.reduce((n, l) => n + (again.get(`${l.fam}:${l.port}`) ?? 0), 0)); }
    const place = x.placeOf(p.cwd);
    const words = ports.map((l) => `${l.all ? '0.0.0.0' : 'localhost'}:${l.port}`).join(', ');
    const base = { what: `${p.comm} (pid ${p.pid}) on ${words}`, where: p.cwd ?? '?', pid: p.pid, start: p.start, rss: p.rss, age_s: p.age_s, ports: ports.map((l) => l.port), project: place?.project, root: place?.root, supervisor: x.supervisorOf(place) };
    if (p.cwd_gone && !pane && re && conns === 0) found.push(pruneFinding(pruneRule('port-orphan'), { ...base, why: `listens on ${words} from a folder that is gone, in no pane, nobody connected` }));
    else if (!pane && ((re && p.age_s > pruneK('PORT_S', 3600)) || p.cwd_gone || ports.some((l) => l.all))) found.push(pruneFinding(pruneRule('port-stray'), { ...base, why: `listens on ${words}${ports.some((l) => l.all) ? ' (every interface)' : ''}, in no pane${re ? `, its parent ended ${pruneAge(p.age_s)} ago` : ''}; ${conns} connection(s) now` }));
  }
  (x.memo ??= {}).ports = found;
  return found;
}
// tmux servers a test run started and never killed: a socket of their own under a dtr-* run folder in temp, or a folder that is gone
export function pruneTmuxFindings(x) {
  if (x.memo?.tmux) return x.memo.tmux;
  const socks = pruneUnixListen();
  const temps = pruneTemps();
  const uid = typeof process.getuid === 'function' ? process.getuid() : 0;
  const deflt = path.join(process.env.TMUX_TMPDIR || '/tmp', `tmux-${uid}`, 'default');
  const found = [];
  for (const p of x.procs?.values() ?? []) {
    if (p.kind !== 'tmux' || x.mine.has(p.pid) || !x.reparented(p) || p.pid === x.tmuxServer) continue;
    if (p.age_s === null || p.age_s < pruneK('TMUX_S', 7200)) continue;
    let sock = null;
    try { for (const fd of fs.readdirSync(`/proc/${p.pid}/fd`)) { const m = /^socket:\[(\d+)\]$/.exec(fs.readlinkSync(`/proc/${p.pid}/fd/${fd}`)); if (m && socks.has(m[1])) { sock = socks.get(m[1]); break; } } } catch {}
    if (!sock || sock === deflt || sock === path.join('/tmp', `tmux-${uid}`, 'default')) continue;
    const temp = temps.find((t) => within(t, sock));
    const parts = temp ? path.relative(temp, sock).split(path.sep) : [];
    // a session's tests make the same names in its own temp folder, dt/<8 hex> (session-bounds@1 §8)
    const deep = parts[0] === 'dt' && /^[0-9a-f]{8}$/.test(parts[1] ?? '') ? 2 : 0, rel = parts.slice(deep);
    const run = temp ? path.join(temp, ...parts.slice(0, deep + 1)) : null;
    const dtr = PRUNE_RUN.test(rel[0] ?? '');
    if (!dtr && !/^dt-tmux-/.test(rel[0] ?? '') && !p.cwd_gone) continue;
    // the socket the kit's tests make, and only they: [dt/<8 hex>/][dtr-XXXXXX/]dt-tmux-<words>-XXXXXX/tmux-<uid>/<name>
    const kits = (dtr ? rel.slice(1) : rel);
    const own = kits.length === 3 && /^dt-tmux-([\w]+-)*[A-Za-z0-9]{6}$/.test(kits[0]) && kits[1] === `tmux-${uid}`;
    // a test still running names its socket, works in its run folder, or was started by that run: then it is that test's
    const tree = pruneTree(x, p.pid);
    const ours = new Set([p.pid, ...tree.map((q) => q.pid)]);
    const user = [...(x.all?.values() ?? [])].find((q) => !ours.has(q.pid) && !x.mine.has(q.pid) && (q.args.some((a) => a === sock || (run && within(run, a))) || (run && q.cwd && within(run, q.cwd)) || (dtr && pruneEnv(q, 'TMPDIR') === run)));
    if (user) continue;
    const f = pruneFinding(pruneRule('tmux-leak'), { what: `tmux server (pid ${p.pid})`, where: sock, pid: p.pid, start: p.start, rss: [p, ...tree].reduce((n, q) => n + q.rss, 0), age_s: p.age_s, why: `a tmux server of its own (${own ? 'the kit\'s tests\' socket' : p.cwd_gone ? 'its folder is gone' : 'under a test run\'s folder'}) that no process names or works beside, running ${pruneAge(p.age_s)} with ${tree.length} process(es) under it${tree.length ? ` (${[...new Set(tree.map((q) => q.comm))].slice(0, 4).join(', ')})` : ''}` });
    const agents = tree.filter(pruneIsAgent), away = tree.filter((q) => !q.cwd || !within(run ?? '/nonexistent', q.cwd));
    const clients = !own || agents.length ? null : spawnSync('tmux', ['-S', sock, 'list-clients', '-F', '#{client_pid}'], { encoding: 'utf8', timeout: TMUX_TIMEOUT_MS, stdio: ['ignore', 'pipe', 'ignore'] });
    const not = !own ? 'its socket isn\'t where the kit\'s tests make one' : agents.length ? `an agent runs under it (pid ${agents[0].pid})` : away.length ? `a process under it works outside that run's folder (pid ${away[0].pid})` : clients.status !== 0 || clients.stdout.trim() ? 'a client is attached to it, or it didn\'t say' : null;
    found.push(not ? pruneOnly(f, `; only reported: ${not}`) : f);
  }
  (x.memo ??= {}).tmux = found;
  return found;
}
// watchman's roots, read from its own state file (the watchman command starts a daemon when none
// runs, and a started daemon re-adds every root its state file names): only while a daemon runs
export function pruneWatchmanState(x) {
  if (x.memo?.wm) return x.memo.wm;
  const daemons = [...(x.procs?.values() ?? [])].filter((p) => p.comm === 'watchman' && !x.mine.has(p.pid));
  const files = new Set();
  for (const p of daemons) {
    const i = p.args.findIndex((a) => a === '--statefile' || a.startsWith('--statefile='));
    if (i >= 0) files.add(path.resolve(p.cwd ?? '/', p.args[i].includes('=') ? p.args[i].split('=').slice(1).join('=') : p.args[i + 1] ?? ''));
  }
  let user = 'user';
  try { user = os.userInfo().username; } catch {}
  if (!files.size) files.add(path.join(os.tmpdir(), `${user}-state`, 'state'));
  const roots = new Set();
  for (const f of files) { try { for (const w of JSON.parse(fs.readFileSync(f, 'utf8')).watched ?? []) if (typeof w?.path === 'string' && w.path.startsWith('/')) roots.add(path.resolve(w.path)); } catch {} }
  // one root once, however many daemons or spellings name it (a link and its target)
  const one = new Map();
  for (const r of roots) { const k = fs.existsSync(r) ? realPath(r) : r; if (!one.has(k)) one.set(k, r); }
  roots.clear();
  for (const r of one.values()) roots.add(r);
  (x.memo ??= {}).wm = { daemons, files: [...files], roots: daemons.length ? [...roots] : [] };
  return x.memo.wm;
}
// a scratch root (gone, or under the temp folder) is SAFE to drop; a whole repo is reported
export function pruneWatchmanFindings(x, id = 'watchman-root') {
  const { daemons, roots, files } = pruneWatchmanState(x);
  const temps = pruneTemps();
  const rss = daemons.reduce((n, p) => n + p.rss, 0);
  const found = [];
  // the daemons' memory is said once, on the first root's line: it is theirs, not each root's
  let first = true;
  const daemonWords = () => { const w = first ? `watchman (pid ${daemons.map((p) => p.pid).join(', ')}, ${pruneGb(rss)} resident)` : `the same watchman (pid ${daemons.map((p) => p.pid).join(', ')})`; return w; };
  const once = () => { const v = first ? rss : undefined; first = false; return v; };
  for (const root of roots) {
    const scratch = !fs.existsSync(root) ? 'its folder is gone' : temps.some((t) => within(t, root)) ? 'it is under the temp folder (a test\'s scratch)' : null;
    const repo = !scratch && (fs.existsSync(path.join(root, '.worktrees')) ? 'a whole repo holding .worktrees/, so every worktree\'s node_modules is watched' : fs.existsSync(path.join(root, '.git')) ? 'a whole repo' : null);
    if (id === 'watchman-root' && scratch) found.push((fs.existsSync(root) ? (f) => pruneOnly(f, '; only reported: the folder is still there') : (f) => f)(pruneFinding(pruneRule('watchman-root'), { what: 'watchman root', where: root, age_s: null, why: `${scratch}; ${daemonWords()} watches it, from ${files.join(', ')}`, ...((v) => (v === undefined ? {} : { rss: v }))(once()) })));
    if (id === 'watchman-repo' && repo) found.push(pruneFinding(pruneRule('watchman-repo'), { what: 'watchman root', where: root, age_s: null, project: x.placeOf(root)?.project, root: x.placeOf(root)?.root, why: `${repo}, watched by ${daemonWords()}: watchman --no-spawn watch-del ${root} once no jest or metro run needs it, and give jest --no-watchman (a restart doesn't help: the state file re-adds it)`, supervisor: x.supervisorOf(x.placeOf(root)), ...((v) => (v === undefined ? {} : { rss: v }))(once()) }));
  }
  return found;
}
// inotify watches by process (their limit is shared by every process of the user)
export function pruneInotifyFindings(x) {
  const max = Number(readText('/proc/sys/fs/inotify/max_user_watches')) || null;
  const found = [];
  let total = 0;
  for (const p of x.procs?.values() ?? []) {
    let fds = [];
    try { fds = fs.readdirSync(`/proc/${p.pid}/fd`); } catch { continue; }
    let n = 0;
    for (const fd of fds) { try { if (fs.readlinkSync(`/proc/${p.pid}/fd/${fd}`) === 'anon_inode:inotify') n += ((pruneProcRead(`/proc/${p.pid}/fdinfo/${fd}`) ?? '').match(/^inotify wd:/gm) ?? []).length; } catch {} }
    total += n;
    if (n >= pruneK('INOTIFY_MIN', 100000)) { const pl = x.placeOf(p.cwd); found.push(pruneFinding(pruneRule('inotify-pressure'), { what: `${p.comm} (pid ${p.pid})`, where: p.cwd ?? '?', pid: p.pid, rss: p.rss, age_s: p.age_s, watches: n, project: pl?.project, root: pl?.root, why: `holds ${n} inotify watches${max ? ` of the user's ${max}` : ''}: every other watcher (vite, next dev, tsc -w) shares what is left`, supervisor: x.supervisorOf(pl) })); }
  }
  if (max && !x.scoped && total >= 0.7 * max) found.push(pruneFinding(pruneRule('inotify-pressure'), { what: 'inotify watches', where: '/proc/sys/fs/inotify/max_user_watches', age_s: null, watches: total, why: `${total} of ${max} watches in use (${Math.round((100 * total) / max)}%)` }));
  return found;
}
// the kit's own polling: the kit's commands (devteam.mjs, or the package's cli.mjs) by worktree (or project) and subcommand, more at once than one project needs
export function pruneKitPollFindings(x) {
  const by = new Map();
  for (const p of x.procs?.values() ?? []) {
    if (p.kind !== 'own' || x.mine.has(p.pid)) continue;
    const i = p.args.findIndex((a) => memoryKitScript(a));
    const sub = i >= 0 ? p.args[i + 1] : null;
    if (!sub || sub.startsWith('-')) continue;
    const pl = x.placeOf(p.cwd);
    // by worktree: seven workers each running their own gate is work, not polling
    const at = pl?.dir ?? pl?.root ?? p.cwd;
    const k = `${at}\t${sub}`;
    const g = by.get(k) ?? { pl, at, sub, n: 0, rss: 0, pids: [] };
    g.n++; g.rss += p.rss; g.pids.push(p.pid);
    by.set(k, g);
  }
  const most = (sub) => (sub === 'wait' ? 3 : sub === 'dashboard-data' ? 1 : 6);
  return [...by.values()].filter((g) => g.n > most(g.sub)).map((g) => pruneFinding(pruneRule('kit-poll'), { what: `${g.n} devteam.mjs ${g.sub}`, where: g.at ?? '?', rss: g.rss, age_s: null, project: g.pl?.project, root: g.pl?.root, why: `${g.n} at once (pids ${g.pids.slice(0, 8).join(', ')}), ${pruneGb(g.rss)} resident together; more than ${most(g.sub)} is the kit polling, not work: a kit fix, not a prune`, supervisor: x.supervisorOf(g.pl) }));
}
// panes: an agent in a window no launcher names, and scrollback grown past its use
export function prunePaneFindings(x, id) {
  const found = [];
  for (const pane of x.paneRows) {
    if (x.scoped && !x.procs?.has(pane.pid)) continue;
    if (id === 'pane-unknown') {
      const agent = [...(x.procs?.values() ?? [])].find((p) => p.kind === 'agent' && (p.pid === pane.pid || x.ancestors(p.pid).includes(pane.pid)));
      if (agent && !PRUNE_WINDOWS.test(pane.window)) found.push(pruneFinding(pruneRule('pane-unknown'), { what: `pane ${pane.session}:${pane.window}`, where: agent.cwd ?? '?', pid: agent.pid, rss: agent.rss, age_s: agent.age_s, why: `a claude agent (pid ${agent.pid}) in a window no kit launcher names: who started it, and who reads it?` }));
    } else if (pane.history >= pruneK('HISTORY_MIN', 40000)) found.push(pruneFinding(pruneRule('pane-history'), { what: `pane ${pane.session}:${pane.window}`, where: `pane pid ${pane.pid}`, age_s: null, why: `${pane.history} lines of scrollback held in the tmux server's memory: clear-history once nobody reads back` }));
  }
  if (id === 'pane-history' && x.tmuxServer && !x.scoped) { const t = x.all?.get(x.tmuxServer); if (t && t.rss >= 500 * 1024 ** 2) found.push(pruneFinding(pruneRule('pane-history'), { what: `tmux server (pid ${t.pid})`, where: 'the default tmux server', rss: t.rss, age_s: t.age_s, why: `${pruneGb(t.rss)} resident: scrollback of every pane` })); }
  return found;
}

// d: transcripts
// a transcript too big to resume cheaply, growing fast, or a live agent whose every turn re-reads a huge context
export function pruneTranscriptBigFindings(x) {
  const found = [];
  const seen = new Set();
  const owner = new Map();
  for (const p of x.procs?.values() ?? []) if (p.kind === 'agent') { const tf = pruneTranscriptOf(p, new Set()); if (tf) owner.set(tf, p); }
  const files = [...owner.keys()];
  for (const k of pruneLs(pruneProjectsDir())) for (const n of pruneLs(path.join(pruneProjectsDir(), k))) if (n.endsWith('.jsonl')) files.push(path.join(pruneProjectsDir(), k, n));
  for (const f of files) {
    if (seen.has(f)) continue;
    seen.add(f);
    const st = fs.statSync(f, { throwIfNoEntry: false });
    if (!st?.isFile()) continue;
    if (st.size >= 50 * 1024 ** 2) x.track.transcripts[f] = { size: st.size, at: nowIso() };
    const was = x.prev.transcripts?.[f];
    const hours = was && Number.isFinite(Date.parse(was.at)) ? (x.now - Date.parse(was.at)) / 3600000 : 0;
    const rate = hours >= 1 ? (st.size - was.size) / hours : null;
    const p = owner.get(f);
    // a worker's own transcript is its supervisor's to watch (it compacts and ends with its ticket): quiet here
    if (/--worktrees-/.test(path.basename(path.dirname(f))) || (p && /(^|\0)DEVTEAM_ROLE=worker(\0|$)/.test(pruneProcRead(`/proc/${p.pid}/environ`) ?? ''))) continue;
    const t = p ? pruneTokens(f) : null;
    const why = [st.size >= pruneK('TRANSCRIPT_MIN', 500 * 1024 ** 2) && `${pruneGb(st.size)} on disk, read again whole on every --resume`,
      rate !== null && rate >= pruneK('GROW_MIN', 30 * 1024 ** 2) && `growing ${(rate / 1024 ** 2).toFixed(rate < 1024 ** 2 ? 3 : 0)} MB an hour`,
      t && t.last_context >= pruneK('CONTEXT_MIN', 250000) && `its last turn carried ${Math.round(t.last_context / 1000)}k tokens of context, read again each turn`].filter(Boolean);
    if (!why.length) continue;
    const pl = p ? x.placeOf(p.cwd) : null;
    found.push(pruneFinding(pruneRule('transcript-big'), { what: `transcript ${path.basename(f)}${p ? ` of pid ${p.pid}` : ''}`, where: f, bytes: st.size, age_s: Math.round((x.now - st.mtimeMs) / 1000), project: pl?.project, root: pl?.root, why: `${why.join('; ')}: /compact it or hand the session over`, supervisor: x.supervisorOf(pl) }));
  }
  return found;
}
// whose sessions a transcript folder's key is: a project (its checkout or one of its worktrees), the
// operator's, or else the key itself
export function pruneKeyPlace(x, k) {
  for (const root of x.roots) for (const rk of new Set([root, realPath(root)].map(claudeScratchKey))) {
    const project = path.basename(root);
    if (k === rk || k.startsWith(`${rk}--worktrees-`)) return { root, project, name: k === rk ? project : `${project}'s worktree ${k.slice(rk.length + 12)}`, supervisor: `${project}'s supervisor` };
  }
  return { name: pruneOperatorDirs().some((d) => k === d || k.startsWith(`${d}-`)) ? 'the operator\'s session' : `sessions of ${k}`, supervisor: 'the operator' };
}
// in-process subagents (Task calls) write <key>/<session>/subagents/<agent>.jsonl beside the session's own
// transcript: one still growing while its parent is gone or silent past the budget spends with nobody
// reading. Their tokens are those since the parent's last words to it (pruneTokens).
export function pruneSubagentFindings(x) {
  const found = [];
  const grow = pruneK('SUBAGENT_GROW_S', 600) * 1000, dirs = pruneSubDirs();
  for (const k of pruneLs(pruneProjectsDir())) {
    const kd = path.join(pruneProjectsDir(), k);
    for (const sess of pruneDirs(kd)) {
      const subs = path.join(sess, 'subagents');
      // a folder that gained no file since a run found all of it a day quiet is not read again, but by the daily run
      const dst = fs.statSync(subs, { throwIfNoEntry: false });
      if (!dst?.isDirectory()) continue;
      const known = dirs.get(subs);
      if (!x.deep && known && known.mtime === dst.mtimeMs && x.now - known.newest > PRUNE_DAY_MS) continue;
      let newest = 0;
      for (const n of pruneLs(subs).filter((y) => y.endsWith('.jsonl'))) {
        const f = path.join(subs, n);
        const st = fs.statSync(f, { throwIfNoEntry: false });
        if (st?.isFile()) newest = Math.max(newest, st.mtimeMs);
        if (!st?.isFile() || x.now - st.mtimeMs > grow) continue;
        const parent = `${sess}.jsonl`;
        const pm = fs.statSync(parent, { throwIfNoEntry: false })?.mtimeMs;
        const silent = pm ? Math.round((x.now - pm) / 1000) : null;
        // over budget: its parent silent too long, or 2M new tokens since the parent last wrote to it, whatever the parent does
        const t = pruneTokens(f);
        const spent = t && t.new_since_contact > PRUNE_TOKEN_BUDGET;
        if (pm && silent < x.budgetMin * 60 && !spent) continue;
        const place = pruneKeyPlace(x, k), id = n.slice(0, -6);
        let said = null;
        try { said = JSON.parse(fs.readFileSync(path.join(subs, `${id}.meta.json`), 'utf8')).description; } catch {}
        const why = spent && pm && silent < x.budgetMin * 60 ? `over the token budget (${PRUNE_TOKEN_BUDGET / 1e6}M new tokens since its parent last wrote to it) while its parent works` : pm ? `its parent session's transcript silent for ${pruneAge(silent)} (budget ${x.budgetMin}m)` : "its parent session's transcript is gone";
        found.push(pruneFinding(pruneRule('subagent-unattended'), { what: `subagent ${typeof said === 'string' && said.trim() ? `"${pruneShort(said.trim()).slice(0, 80)}" ` : ''}(${id}) in ${place.name}`, where: f, bytes: st.size, age_s: Math.round((x.now - st.mtimeMs) / 1000), project: place.project, root: place.root, session: path.basename(sess), transcript: f, tokens: t, why: `${why}; ${pruneTokenWords(t)}: check that subagent, and stop it alone if its work is no longer wanted`, supervisor: place.supervisor }));
      }
      if (known?.mtime !== dst.mtimeMs || known?.newest !== newest) { dirs.set(subs, { mtime: dst.mtimeMs, newest }); pruneTokenCache.dirty = true; }
    }
  }
  return found;
}
// transcript folders whose working folder is gone, untouched for 7 days
export function pruneTranscriptOrphanFindings(x) {
  const dir = pruneProjectsDir();
  const known = new Set(x.liveKeys.keys());
  const add = (p) => { const k = claudeScratchKey(p); if (k) known.add(k); };
  for (const r of x.roots) for (const q of [r, realPath(r)]) { add(q); for (const w of pruneLs(path.join(q, '.worktrees'))) add(path.join(q, '.worktrees', w)); }
  const walk = (q, d) => { add(q); if (d <= 0) return; for (const e of pruneDirs(q)) if (!path.basename(e).startsWith('.') && path.basename(e) !== 'node_modules') walk(e, d - 1); };
  walk(os.homedir(), 3);
  for (const t of pruneTemps()) walk(t, 1);
  const cands = [];
  for (const k of pruneLs(dir)) {
    if (known.has(k)) continue;
    const p = path.join(dir, k);
    const age = pruneAgeOf(x, p, 1);
    if (age < 7 * 86400) continue;
    cands.push({ where: p, parent: dir, age_s: age });
  }
  const sizes = x.du(cands.map((c) => c.where));
  for (const c of cands) c.bytes = sizes.get(c.where) ?? null;
  return pruneGrouped(pruneRule('transcript-orphan'), cands, () => dir,
    (c) => ({ what: `transcripts ${path.basename(c.where)}`, where: c.where, bytes: c.bytes, age_s: c.age_s, why: `its working folder is gone and nothing wrote here for ${pruneAge(c.age_s)}: history only, nothing can resume it there` }),
    (k, es) => ({ what: `${es.length} transcript folders`, where: k, why: `${es.length} folders of transcripts whose working folder is gone, untouched 7 days or more: archive them (tar --zstd) or let Claude Code's cleanupPeriodDays drop them; the spend study reads them` }));
}
// Claude Code's own leftovers in ~/.claude and ~/.claude.json.tmp.*: reported, never touched here
export function pruneClaudeLitterFindings(x) {
  const found = [];
  const sess = path.join(os.homedir(), '.claude', 'sessions');
  const dead = pruneLs(sess).filter((n) => /^\d+\.json$/.test(n) && !fs.existsSync(`/proc/${n.slice(0, -5)}`));
  if (dead.length) found.push(pruneFinding(pruneRule('claude-litter'), { what: `${dead.length} session pid files`, where: sess, age_s: null, why: `${dead.length} ~/.claude/sessions/<pid>.json whose process is gone` }));
  const tmps = pruneLs(os.homedir()).filter((n) => /^\.claude\.json\.tmp\./.test(n)).map((n) => path.join(os.homedir(), n)).filter((p) => { const st = fs.lstatSync(p, { throwIfNoEntry: false }); return st?.isFile() && x.now - st.mtimeMs > 3600000; });
  if (tmps.length) found.push(pruneFinding(pruneRule('claude-litter'), { what: `${tmps.length} ~/.claude.json.tmp.* files`, where: os.homedir(), bytes: tmps.reduce((n, p) => n + (fs.statSync(p).size ?? 0), 0), age_s: null, why: 'what atomic writes of ~/.claude.json left behind, over an hour old' }));
  return found;
}

// why a group of s/ entries stays: each reason with how many it keeps, the most first
export const pruneShortWhy = (x, es) => [...pruneBy(es, (c) => (PRUNE_SHORT.test(c.name) ? pruneShortHeld(x, c.name) ?? 'in use a moment ago' : 'not a session\'s name'))].sort((a, b) => b[1].length - a[1].length).map(([why, of]) => `${of.length}: ${why}`).join('; ');
// e: session scratch below the folder level (s/<n>, loose entries, a live folder's old sessions)
export function pruneScratchDeepFindings(x) {
  if (x.memo?.deep) return x.memo.deep;
  (x.memo ??= {}).deep = [];
  const root = x.scratchRoot;
  const rs = root && fs.lstatSync(root, { throwIfNoEntry: false });
  if (!rs?.isDirectory() || rs.isSymbolicLink() || !x.busy) return x.memo.deep;
  const whole = new Set(pruneScratchFindings(x).map((f) => f.where));
  const cands = [];
  for (const n of pruneLs(root).sort()) {
    const p = path.join(root, n);
    if (n === 's') { for (const c of pruneLs(p)) if (!whole.has(path.join(p, c))) cands.push({ where: path.join(p, c), parent: p, kind: 's/', name: c }); }
    else if (n.startsWith('-')) { for (const c of pruneLs(p)) if (!whole.has(path.join(p, c))) cands.push({ where: path.join(p, c), parent: p, kind: n, session: x.sessions.has(c) }); } else cands.push({ where: p, parent: root, kind: 'loose' });
  }
  const safe = [], checkouts = [];
  // a folder in use or touched lately is looked into once more, to report what is stale in it (a mutation
  // run's copies in a live s/<n>, an old clone in a live session's scratchpad): only its session may remove it
  const consider = (c, deeper) => {
    const st = fs.lstatSync(c.where, { throwIfNoEntry: false });
    if (!st || st.isSymbolicLink() || (!st.isDirectory() && !st.isFile())) return;
    c.age_s = pruneAgeOf(x, c.where, 3);
    const live = c.session || pruneLive(x, c.where);
    if (!live && c.age_s >= PRUNE_SCRATCH_DAYS * 86400) { (st.isDirectory() && pruneHasGit(c.where) ? checkouts : safe).push(c); return; }
    if (!deeper || !st.isDirectory() || c.kind === 'loose') return;
    const inner = c.kind === 's/' ? c.where : path.join(c.where, 'scratchpad');
    if (!fs.lstatSync(inner, { throwIfNoEntry: false })?.isDirectory()) return;
    for (const n of pruneLs(inner)) consider({ where: path.join(inner, n), parent: inner, kind: 'stale' }, false);
  };
  for (const c of cands) consider(c, true);
  const sizes = x.du([...safe, ...checkouts].map((c) => c.where));
  for (const c of [...safe, ...checkouts]) c.bytes = sizes.get(c.where) ?? null;
  const words = (k) => (k === 's/' ? 's/ folders' : k === 'loose' ? 'loose entries' : k === 'stale' ? 'stale subfolders of a folder in use' : `old sessions of ${k}`);
  x.memo.deep = [
    ...pruneGrouped(pruneRule('scratch-session'), safe, (c) => `${c.parent}\t${c.kind}`,
      (c) => ({ what: `scratch ${path.relative(root, c.where)}`, where: c.where, parent: c.parent, bytes: c.bytes, age_s: c.age_s, why: `${c.kind === 's/' ? (PRUNE_SHORT.test(c.name) ? `a session's scratch, kept because ${pruneShortHeld(x, c.name) ?? 'it was in use a moment ago'}` : 'left in s/ under a name no session has') : c.kind === 'loose' ? 'left directly in the scratch folder, outside any session' : c.kind === 'stale' ? 'a stale subfolder of scratch still in use' : 'a session no live agent runs'}; untouched ${pruneAge(c.age_s)}, nothing in use in it, no checkout inside` }),
      (k, es) => ({ what: `${es.length} ${words(es[0].kind)}`, where: es[0].parent, parent: es[0].parent, why: es[0].kind === 's/' ? `${es.length} untouched ${PRUNE_SCRATCH_DAYS}+ days, nothing in use, no checkout inside; remove one by hand once its session won't be resumed. Kept: ${pruneShortWhy(x, es)}` : `${es.length} ${words(es[0].kind)} untouched ${PRUNE_SCRATCH_DAYS} days or more, nothing in use in them, no checkout inside` })),
    ...pruneGrouped(pruneRule('scratch-checkout'), checkouts, () => root,
      (c) => ({ what: `scratch ${path.relative(root, c.where)}`, where: c.where, bytes: c.bytes, age_s: c.age_s, why: `untouched ${pruneAge(c.age_s)}, but a git checkout or worktree is inside: git worktree remove it from its repo once its work is pushed` }),
      (k, es) => ({ what: `${es.length} scratch folders`, where: root, why: `each untouched ${PRUNE_SCRATCH_DAYS} days or more with a git checkout or worktree inside: git worktree remove each once its work is pushed; ${pruneBiggest(es, root)}` })),
  ];
  return x.memo.deep;
}
// the temp folder's entries, read once: [{ where, parent, name, st, age_s }]
export function pruneTempScan(x) {
  if (x.memo?.tempScan) return x.memo.tempScan;
  const uid = typeof process.getuid === 'function' ? process.getuid() : -1;
  const home = realPath(os.homedir());
  const out = [];
  for (const t of pruneTemps()) for (const name of pruneLs(t).sort().slice(0, PRUNE_TEMP_MAX)) {
    const p = path.join(t, name);
    const st = fs.lstatSync(p, { throwIfNoEntry: false });
    if (!st || st.uid !== uid || st.isSocket() || st.isFIFO() || st.isSymbolicLink() || (!st.isDirectory() && !st.isFile())) continue;
    const rp = realPath(p);
    if (within(rp, home) || x.roots.some((r) => within(rp, realPath(r)) || within(realPath(r), rp))) continue;
    out.push({ where: p, parent: t, name, st, made_s: Math.round((x.now - st.mtimeMs) / 1000) });
  }
  (x.memo ??= {}).tempScan = out;
  return out;
}
// a temp entry that may go: untouched long enough, nothing in use in it, no checkout or socket inside
export function pruneTempMay(x, e, days) {
  if (e.made_s < days * 86400) return false;
  e.age_s ??= pruneAgeOf(x, e.where, 2);
  if (e.age_s < days * 86400 || busyIn(x.busy, [e.where, realPath(e.where)]) || pruneLive(x, e.where)) return false;
  if (!e.st.isDirectory()) return true;
  try { return !fs.readdirSync(e.where).some((m) => { if (m === '.git') return true; const s = fs.lstatSync(path.join(e.where, m)); return s.isSocket() || s.isFIFO(); }); } catch { return false; }
}
export function pruneTempGroupFindings(x, id) {
  const pick = id === 'temp-ephemeral' ? (e) => PRUNE_TEMP_EPHEMERAL.test(e.name) && pruneTempMay(x, e, 1)
    : id === 'browser-profile-stale' ? (e) => PRUNE_BROWSER_PROFILE.test(e.name) && pruneTempMay(x, e, 1)
      : (e) => !PRUNE_TEMP_KEEP.test(e.name) && !PRUNE_TEMP_EPHEMERAL.test(e.name) && !PRUNE_BROWSER_PROFILE.test(e.name) && pruneTempMay(x, e, PRUNE_TEMP_DAYS);
  const es = pruneTempScan(x).filter(pick);
  if (id === 'browser-profile-stale') {
    const ch = path.join(os.homedir(), '.cache', 'chromium-headless');
    for (const n of pruneLs(ch).filter((m) => /^scoped_dir\w{1,20}$/.test(m))) {
      const p = path.join(ch, n);
      const st = fs.lstatSync(p, { throwIfNoEntry: false });
      if (st?.isDirectory() && !st.isSymbolicLink()) { const e = { where: p, parent: ch, name: n, st, made_s: Math.round((x.now - st.mtimeMs) / 1000) }; if (pruneTempMay(x, e, 1)) es.push(e); }
    }
  }
  const sizes = x.du(es.map((e) => e.where));
  for (const e of es) e.bytes = sizes.get(e.where) ?? (e.st.isFile() ? e.st.size : null);
  const rule = pruneRule(id);
  const kind = id === 'temp-ephemeral' ? 'a folder yarn made for one run' : id === 'browser-profile-stale' ? 'a browser profile no browser runs from' : 'no process in it, no checkout inside';
  return pruneGrouped(rule, es, (e) => `${e.parent}\t${pruneTempPattern(e.name)}`,
    (e) => ({ what: `temp ${e.name}`, where: e.where, parent: e.parent, bytes: e.bytes, age_s: e.age_s, why: `untouched ${pruneAge(e.age_s)}, ${kind}` }),
    (k, g) => ({ what: `${g.length} temp entries ${k.split('\t')[1]}`, where: path.join(...k.split('\t')), parent: g[0].parent, why: `${g.length} entries named ${k.split('\t')[1]}, each untouched ${id === 'temp-stale' ? PRUNE_TEMP_DAYS : 1} day(s) or more, ${kind}` }));
}
// temp caches the box keeps, grown past 1 GB; byte-identical big files copied across temp entries; a pattern made fast
export function pruneTempMoreFindings(x, id) {
  const found = [];
  if (id === 'temp-cache') {
    const es = pruneTempScan(x).filter((e) => PRUNE_TEMP_CACHES.test(e.name));
    const sizes = x.du(es.map((e) => e.where));
    for (const e of es) if ((sizes.get(e.where) ?? 0) >= pruneK('CACHE_MIN', PRUNE_CACHE_MIN)) found.push(pruneFinding(pruneRule('temp-cache'), { what: `cache ${e.name}`, where: e.where, bytes: sizes.get(e.where), age_s: null, why: 'a cache nothing caps: its entries older than 7 days can go when no test runs (or cap it at 1 GB, oldest first); jest_rs by whole haste-map-*/jest-transform-cache-* folders, tsx-<uid> by file' }));
  } else if (id === 'temp-inodes') {
    for (const e of pruneTempScan(x)) {
      if (!e.st.isDirectory()) continue;
      for (const d of [e.where, ...pruneDirs(e.where)]) {
        let n = 0;
        try { const h = fs.opendirSync(d); while (h.readSync()) n++; h.closeSync(); } catch { continue; }
        if (n >= pruneK('INODES_MIN', 100000)) { found.push(pruneFinding(pruneRule('temp-inodes'), { what: `${n} entries in one folder`, where: d, age_s: null, entries: n, why: `${n} files in one flat folder: every walk of temp (du, a sweep, a watcher) pays for them; evict the ones untouched for 3 days` })); break; }
      }
    }
  } else if (id === 'temp-dupe') {
    const by = new Map();
    for (const e of pruneTempScan(x)) {
      const look = (q, d) => { for (const n of pruneLs(q)) { const p = path.join(q, n); const st = fs.lstatSync(p, { throwIfNoEntry: false }); if (!st) continue; if (st.isFile() && st.size >= pruneK('DUPE_MIN', 100 * 1024 ** 2)) { const k = `${n}\t${st.size}`; by.set(k, [...(by.get(k) ?? []), p]); } else if (st.isDirectory() && !st.isSymbolicLink() && d > 0) look(p, d - 1); } };
      if (e.st.isDirectory()) look(e.where, 2);
    }
    for (const [k, ps] of by) if (ps.length >= 2) { const [n, size] = k.split('\t'); found.push(pruneFinding(pruneRule('temp-dupe'), { what: `${ps.length} copies of ${n}`, where: ps[0], bytes: Number(size) * (ps.length - 1), age_s: null, copies: ps, why: `the same ${pruneGb(Number(size))} file in ${ps.length} temp entries (${ps.slice(0, 3).map((p) => path.relative(pruneTemps().find((t) => within(t, p)) ?? '/', p).split(path.sep)[0]).join(', ')}…): whatever downloads it, again each run` })); }
  } else {
    const by = new Map();
    for (const e of pruneTempScan(x)) if (e.made_s < 3600) { const k = `${e.parent}\t${pruneTempPattern(e.name)}`; by.set(k, (by.get(k) ?? 0) + 1); }
    for (const [k, n] of by) if (n >= pruneK('LEAK_MIN', 50) && !PRUNE_TEMP_KEEP.test(k.split('\t')[1])) found.push(pruneFinding(pruneRule('temp-leak'), { what: `${n} temp entries ${k.split('\t')[1]}`, where: path.join(...k.split('\t')), age_s: null, why: `${n} made in the last hour and left: a test or tool that leaks one a run (fix it to clean up on success)` }));
  }
  return found;
}
// caches in the home folder whose entries are regenerable and old: gh's run logs, npx installs
export function pruneHomeCacheFindings(x, id) {
  const [dir, re, days, depth, why] = id === 'cache-gh-logs' ? [path.join(os.homedir(), '.cache', 'gh'), /^run-log-.*\.zip$/, 3, 0, 'a gh run log zip gh never evicts']
    : [path.join(os.homedir(), '.npm', '_npx'), /^[0-9a-f]{16}$/, 14, 2, 'an npx install nothing runs from'];
  const es = [];
  for (const n of pruneLs(dir).filter((m) => re.test(m))) {
    const p = path.join(dir, n);
    const st = fs.lstatSync(p, { throwIfNoEntry: false });
    if (!st || st.isSymbolicLink() || (!st.isFile() && !st.isDirectory())) continue;
    const age = pruneAgeOf(x, p, depth);
    if (age < days * 86400 || pruneLive(x, p)) continue;
    es.push({ where: p, parent: dir, age_s: age, bytes: st.isFile() ? st.size : null });
  }
  const sizes = x.du(es.filter((e) => e.bytes === null).map((e) => e.where));
  for (const e of es) if (e.bytes === null) e.bytes = sizes.get(e.where) ?? null;
  return pruneGrouped(pruneRule(id), es, () => dir,
    (e) => ({ what: `${id === 'cache-gh-logs' ? 'gh log' : 'npx'} ${path.basename(e.where)}`, where: e.where, parent: dir, bytes: e.bytes, age_s: e.age_s, why: `${why}, untouched ${pruneAge(e.age_s)}` }),
    (k, g) => ({ what: `${g.length} ${id === 'cache-gh-logs' ? 'gh run log zips' : 'npx installs'}`, where: dir, parent: dir, why: `${g.length} of them, each ${why}, untouched ${days} days or more` }));
}
// tool folders agents made in ~/.cache (not a tool's own cache), and backups, a week old: the owner's to judge
export function pruneHomeLeftFindings(x, id) {
  const [dir, re, words] = id === 'cache-agent-tools' ? [path.join(os.homedir(), '.cache'), /^([a-z]+-\d+([-\w]*)?|[\w-]+-tools)$/, 'a tool folder an agent made for one ticket'] : [path.join(os.homedir(), 'backups'), /./, 'a backup'];
  const es = pruneLs(dir).filter((n) => re.test(n)).map((n) => ({ where: path.join(dir, n), parent: dir })).filter((e) => { const st = fs.lstatSync(e.where, { throwIfNoEntry: false }); if (!st || st.isSymbolicLink()) return false; e.age_s = pruneAgeOf(x, e.where, 1); return e.age_s >= 7 * 86400 && !pruneLive(x, e.where); });
  const sizes = x.du(es.map((e) => e.where));
  for (const e of es) e.bytes = sizes.get(e.where) ?? null;
  return es.filter((e) => id === 'cache-agent-tools' || (e.bytes ?? 0) >= pruneK('BACKUP_MIN', 100 * 1024 ** 2)).map((e) => pruneFinding(pruneRule(id), { what: `${id === 'backup-old' ? 'backup' : 'tool folder'} ${path.basename(e.where)}`, where: e.where, bytes: e.bytes, age_s: e.age_s, why: `${words}, untouched ${pruneAge(e.age_s)}: the owner's call` }));
}
// installed toolchains nothing pins or runs (mise's installs, playwright's browser revisions)
export function pruneToolchainFindings(x) {
  const found = [];
  const dirs = x.roots.flatMap((r) => [r, ...pruneDirs(path.join(r, '.worktrees'))]);
  const pins = new Set();
  const pinFiles = ['.tool-versions', 'mise.toml', '.mise.toml', '.nvmrc', '.node-version', '.ruby-version', '.python-version'];
  for (const d of [...dirs, os.homedir()]) for (const f of pinFiles) for (const v of (readText(path.join(d, f)) ?? '').match(/\d+(\.\d+)*/g) ?? []) pins.add(v);
  for (const v of (readText(path.join(os.homedir(), '.config', 'mise', 'config.toml')) ?? '').match(/\d+(\.\d+)*/g) ?? []) pins.add(v);
  const installs = path.join(os.homedir(), '.local', 'share', 'mise', 'installs');
  for (const tool of pruneDirs(installs)) {
    const vs = pruneDirs(tool).filter((v) => /^\d/.test(path.basename(v)));
    const unused = vs.filter((v) => { const n = path.basename(v); return ![...pins].some((p) => n === p || n.startsWith(`${p}.`)) && !pruneLive(x, v); });
    const sizes = x.du(unused);
    for (const v of unused) found.push(pruneFinding(pruneRule('toolchain-unused'), { what: `${path.basename(tool)} ${path.basename(v)}`, where: v, bytes: sizes.get(v) ?? null, age_s: null, why: `no repo or worktree here pins it (${pinFiles.join(', ')}), no global config names it and nothing runs from it: mise uninstall ${path.basename(tool)}@${path.basename(v)}` }));
  }
  const pw = path.join(os.homedir(), '.cache', 'ms-playwright');
  const revs = new Set();
  const readBrowsers = (d) => { try { for (const b of JSON.parse(fs.readFileSync(path.join(d, 'node_modules', 'playwright-core', 'browsers.json'), 'utf8')).browsers ?? []) if (b?.revision) revs.add(String(b.revision)); } catch {} };
  for (const d of dirs) { readBrowsers(d); for (const e of pruneDirs(d)) readBrowsers(e); }
  for (const l of pruneLs(path.join(pw, '.links'))) { const to = (readText(path.join(pw, '.links', l)) ?? '').trim(); if (to && fs.existsSync(to)) readBrowsers(path.dirname(path.dirname(to))); }
  const browsers = pruneDirs(pw).filter((d) => /-\d+$/.test(path.basename(d)));
  const unused = browsers.filter((d) => !revs.has(path.basename(d).replace(/^.*-/, '')) && !pruneLive(x, d));
  if (browsers.length) {
    const sizes = x.du(unused);
    for (const d of unused) found.push(pruneFinding(pruneRule('toolchain-unused'), { what: `playwright ${path.basename(d)}`, where: d, bytes: sizes.get(d) ?? null, age_s: null, why: 'no playwright-core in a repo or worktree here asks for this revision, and no browser runs from it' }));
  }
  return found;
}
// ~/.devteam leftovers of test hubs: a registry or status file of a test port nothing listens on, a day old
export function pruneDevteamLitterFindings(x) {
  const dir = path.join(os.homedir(), '.devteam');
  const { listen } = pruneTcp();
  const ports = new Set([...listen.values()].map((l) => l.port));
  const es = [];
  for (const n of pruneLs(dir)) {
    const m = /^(repos|status-last)-(\d+)$/.exec(n);
    if (!m || Number(m[2]) < 20000 || Number(m[2]) === HUB_PORT || ports.has(Number(m[2]))) continue;
    const p = path.join(dir, n);
    const st = fs.lstatSync(p, { throwIfNoEntry: false });
    if (!st || st.isSymbolicLink()) continue;
    const age = pruneAgeOf(x, p, 1);
    if (age < 86400) continue;
    es.push({ where: p, parent: dir, age_s: age, bytes: null });
  }
  return pruneGrouped(pruneRule('devteam-litter'), es, () => dir,
    (e) => ({ what: path.basename(e.where), where: e.where, parent: dir, age_s: e.age_s, why: `a test hub's ${path.basename(e.where).split('-')[0]} for port ${path.basename(e.where).replace(/^\D+/, '')}, which nothing listens on, untouched ${pruneAge(e.age_s)}` }),
    (k, g) => ({ what: `${g.length} test-port leftovers`, where: dir, parent: dir, why: `${g.length} registries or status files of test hub ports nothing listens on, each a day old or more: a test that wrote to the real ~/.devteam` }));
}
// f: logs, git, worktrees beyond the ticket classes
// big or fast-growing logs: the box's, postgres's, the kit's, Rails' in each worktree
export function pruneLogBigFindings(x) {
  const home = os.homedir();
  const files = [];
  const logsIn = (d, re = /\.log$/) => { for (const n of pruneLs(d)) if (re.test(n)) files.push(path.join(d, n)); };
  logsIn(path.join(home, '.box'));
  logsIn(path.join(home, '.devteam'));
  for (const d of pruneDirs(path.join(home, '.pg'))) { logsIn(d); logsIn(path.join(d, 'log')); }
  for (const r of x.roots) {
    const run = path.join(r, 'docs', 'devteam', 'run');
    logsIn(run); for (const d of pruneDirs(run)) logsIn(d);
    logsIn(path.join(r, 'log'));
    for (const w of pruneDirs(path.join(r, '.worktrees'))) { logsIn(path.join(w, 'log')); for (const d of pruneDirs(w)) logsIn(path.join(d, 'log')); }
  }
  const found = [];
  for (const f of [...new Set(files)]) {
    const st = fs.lstatSync(f, { throwIfNoEntry: false });
    if (!st?.isFile()) continue;
    if (st.size >= 10 * 1024 ** 2) x.track.logs[f] = { size: st.size, at: nowIso() };
    const was = x.prev.logs?.[f];
    const hours = was && Number.isFinite(Date.parse(was.at)) ? (x.now - Date.parse(was.at)) / 3600000 : 0;
    const rate = hours >= 1 ? (st.size - was.size) / hours : null;
    const big = st.size >= pruneK('LOG_MIN', 100 * 1024 ** 2), fast = rate !== null && rate >= pruneK('LOG_GROW_MIN', 10 * 1024 ** 2);
    if (!big && !fast) continue;
    const pl = x.placeOf(f);
    found.push(pruneFinding(pruneRule('log-runaway'), { what: `log ${path.basename(f)}`, where: f, bytes: st.size, age_s: Math.round((x.now - st.mtimeMs) / 1000), project: pl?.project, root: pl?.root, why: `${pruneGb(st.size)}${fast ? `, growing ${(rate / 1024 ** 2).toFixed(rate < 1024 ** 2 ? 3 : 0)} MB an hour` : ''}: truncate it (: > file) or rotate it once nothing writes it; never rm a log a process holds (the space stays held)`, supervisor: x.supervisorOf(pl) }));
  }
  return found;
}
// git's own answers for each root, read once: its worktrees, its common folder, its object counts
export function pruneGit(x, root) {
  ((x.memo ??= {}).git ??= new Map());
  if (!x.memo.git.has(root)) {
    const g = (args) => { const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] }); return r.status === 0 ? r.stdout : null; };
    const list = [];
    let cur = null;
    for (const l of (g(['worktree', 'list', '--porcelain']) ?? '').split('\n')) {
      if (l.startsWith('worktree ')) { cur = { path: l.slice(9) }; list.push(cur); } else if (cur && l.startsWith('branch ')) cur.branch = l.slice(7).replace(/^refs\/heads\//, ''); else if (cur && l === 'detached') cur.detached = true; else if (cur && l.startsWith('prunable')) cur.prunable = true; else if (cur && l.startsWith('locked')) cur.locked = true;
    }
    const common = (g(['rev-parse', '--path-format=absolute', '--git-common-dir']) ?? '').trim() || null;
    const counts = Object.fromEntries((g(['count-objects', '-v']) ?? '').split('\n').map((l) => l.split(': ')).filter((p) => p.length === 2).map(([k, v]) => [k, Number(v)]));
    x.memo.git.set(root, { list, common, counts });
  }
  return x.memo.git.get(root);
}
export function pruneGitFindings(x, id) {
  const found = [];
  for (const root of x.roots) {
    const G = pruneGit(x, root);
    const project = path.basename(root), supervisor = `${project}'s supervisor`;
    if (id === 'worktree-elsewhere') {
      for (const w of G.list.slice(1)) {
        if (path.dirname(w.path) === path.join(root, '.worktrees') || path.dirname(w.path) === path.join(realPath(root), '.worktrees')) continue;
        const there = fs.existsSync(w.path);
        found.push(pruneFinding(pruneRule('worktree-elsewhere'), { what: `worktree ${path.basename(w.path)} (${w.branch ?? 'detached'})`, where: w.path, project, root, age_s: there ? pruneAgeOf(x, w.path, 1) : null, why: there ? `a worktree of ${project} outside .worktrees/ (a review, a run/ copy or a scratchpad), so no kit path removes it: git worktree remove it once its work is pushed` : 'git still lists it but its folder is gone: git worktree prune', supervisor }));
      }
    } else if (id === 'git-bloat') {
      const loose = (G.counts.size ?? 0) * 1024, packs = G.counts.packs ?? 0;
      if (loose >= pruneK('GIT_LOOSE_MIN', 200 * 1024 ** 2) || packs > 30) found.push(pruneFinding(pruneRule('git-bloat'), { what: `${project}'s objects`, where: G.common ?? root, bytes: loose + (G.counts['size-pack'] ?? 0) * 1024, age_s: null, project, root, why: `${pruneGb(loose)} of loose objects and ${packs} packs: git gc --auto when no git runs here`, supervisor }));
    } else if (id === 'git-lock-stale' && G.common) {
      const locks = ['index.lock', 'HEAD.lock', 'shallow.lock', 'packed-refs.lock', 'config.lock', 'gc.pid'].map((n) => path.join(G.common, n));
      for (const w of pruneDirs(path.join(G.common, 'worktrees'))) for (const n of ['index.lock', 'HEAD.lock']) locks.push(path.join(w, n));
      const gitRuns = [...(x.all?.values() ?? [])].some((p) => p.comm === 'git' && p.cwd && (within(root, p.cwd) || within(realPath(root), p.cwd)));
      for (const l of locks) { const st = fs.lstatSync(l, { throwIfNoEntry: false }); if (st?.isFile() && x.now - st.mtimeMs > 3600000 && !gitRuns) found.push(pruneFinding(pruneRule('git-lock-stale'), { what: `git lock ${path.basename(l)}`, where: l, age_s: Math.round((x.now - st.mtimeMs) / 1000), project, root, why: 'over an hour old with no git running here: every git command in it fails until it goes', supervisor })); }
    } else if (id === 'core-dump') {
      for (const d of [root, ...pruneDirs(path.join(root, '.worktrees'))]) for (const n of pruneLs(d).filter((m) => /^core(\.\d+)?$/.test(m))) { const st = fs.lstatSync(path.join(d, n), { throwIfNoEntry: false }); if (st?.isFile()) found.push(pruneFinding(pruneRule('core-dump'), { what: `core dump ${n}`, where: path.join(d, n), bytes: st.size, age_s: Math.round((x.now - st.mtimeMs) / 1000), project, root, why: 'a crashed process\'s memory, written to disk', supervisor })); }
    } else if (id === 'pidfile-stale') {
      const stale = [];
      const walk = (d, depth) => { for (const n of pruneLs(d)) { const p = path.join(d, n); const st = fs.lstatSync(p, { throwIfNoEntry: false }); if (!st) continue; if (st.isFile() && n.endsWith('.pid')) { const pid = Number((readText(p) ?? '').trim()); if (Number.isSafeInteger(pid) && pid > 0 && !fs.existsSync(`/proc/${pid}`)) stale.push(p); } else if (st.isDirectory() && !st.isSymbolicLink() && depth > 0 && n !== 'node_modules' && n !== '.git') walk(p, depth - 1); } };
      walk(path.join(root, 'docs', 'devteam', 'run'), 3);
      if (stale.length) found.push(pruneFinding(pruneRule('pidfile-stale'), { what: `${stale.length} pid file(s)`, where: path.join(root, 'docs', 'devteam', 'run'), age_s: null, project, root, files: stale.slice(0, 50), why: `pid files whose process is gone (${stale.slice(0, 3).map((p) => path.relative(root, p)).join(', ')}${stale.length > 3 ? ', …' : ''}): whatever reads them thinks it still runs`, supervisor }));
    } else if (id === 'binary-foreign') {
      const musl = pruneLs('/lib').some((n) => n.startsWith('ld-musl'));
      const other = musl ? 'gnu' : 'musl';
      const hits = [];
      for (const w of [root, ...pruneDirs(path.join(root, '.worktrees'))]) for (const d of [w, ...pruneDirs(w)]) for (const sc of pruneLs(path.join(d, 'node_modules')).filter((n) => n.startsWith('@'))) for (const n of pruneLs(path.join(d, 'node_modules', sc))) if (new RegExp(`-linux-(x64|arm64)-${other}$`).test(n)) hits.push(path.join(d, 'node_modules', sc, n));
      if (hits.length) { const sizes = x.du(hits); found.push(pruneFinding(pruneRule('binary-foreign'), { what: `${hits.length} ${other} native packages`, where: path.join(root, '.worktrees'), bytes: hits.reduce((n, h) => n + (sizes.get(h) ?? 0), 0) || null, ...pruneUnsized(hits, sizes), age_s: null, project, root, files: hits.slice(0, 50), why: `native binaries for ${other} libc on a ${musl ? 'musl' : 'glibc'} machine, one copy a worktree: never loaded (a kit fix: install with --omit=optional or share one store)`, supervisor })); }
    }
  }
  return found;
}
// worktrees nobody has touched in 3 days whose ticket is not finished (or that no ticket names), and the build output idle worktrees hold
export function pruneWorktreeIdleFindings(x) {
  if (x.memo?.idle) return x.memo.idle;
  const found = [];
  for (const root of x.roots) {
    pruneWorktrees(x, root);
    const tk = x.memo.tk?.get(root);
    if (!tk?.read) continue;
    for (const name of tk.names) {
      const t = tk.tickets.get(name);
      if (pruneFinished(t) || name === RESPONDER_NAME) continue;
      const wt = path.join(root, '.worktrees', name);
      const st = fs.lstatSync(wt, { throwIfNoEntry: false });
      if (!st?.isDirectory() || st.isSymbolicLink() || pruneLive(x, wt)) continue;
      const age = pruneAgeOf(x, wt, 2);
      if (age < pruneK('WT_IDLE_S', 3 * 86400)) continue;
      found.push(pruneFinding(pruneRule('worktree-idle'), { what: `worktree ${name}`, where: wt, project: path.basename(root), root, age_s: age, why: `nobody in it and nothing touched for ${pruneAge(age)}; ${t ? `ticket ${name} is ${t.stage ?? t.phase ?? 'open'}` : 'no ticket of that name'}: resume, park or remove it`, supervisor: `${path.basename(root)}'s supervisor` }));
    }
  }
  const sizes = x.du(found.map((f) => f.where));
  for (const f of found) f.bytes = sizes.get(f.where) ?? null;
  (x.memo ??= {}).idle = found;
  return found;
}
export function pruneBuildIdleFindings(x) {
  const idle = [...pruneWorktreeIdleFindings(x), ...x.roots.flatMap((r) => pruneWorktrees(x, r).filter((w) => w.isWorktree && pruneFinished(w.ticket) && (w.dirty !== '' || w.unpushed !== 0 || w.locked)).map((w) => ({ where: w.wt, root: r })))];
  const found = [];
  for (const w of idle) {
    if (pruneLive(x, w.where)) continue;
    const builds = [w.where, ...pruneDirs(w.where).filter((d) => !PRUNE_BUILD_DIRS.has(path.basename(d)) && !path.basename(d).startsWith('.'))].flatMap((d) => pruneDirs(d).filter((b) => PRUNE_BUILD_DIRS.has(path.basename(b))));
    if (!builds.length) continue;
    const sizes = x.du(builds);
    const bytes = builds.reduce((n, b) => n + (sizes.get(b) ?? 0), 0);
    found.push(pruneFinding(pruneRule('build-idle'), { what: `${builds.length} build folder(s) in ${path.basename(w.where)}`, where: w.where, bytes: bytes || null, ...pruneUnsized(builds, sizes), age_s: w.age_s ?? null, project: path.basename(w.root), root: w.root, files: builds.map((b) => path.relative(w.where, b)), why: `an idle worktree that must stay (its work is unfinished or unpushed) still holds ${builds.map((b) => path.relative(w.where, b)).join(', ')}: they rebuild from the lockfile, so they can go while it waits`, supervisor: `${path.basename(w.root)}'s supervisor` }));
  }
  return found;
}
// review and scratch clones in a root's run/ folder (git-ignored, never removed when the review ends)
export function pruneRunScratchFindings(x) {
  const found = [];
  for (const root of x.roots) {
    const run = path.join(root, 'docs', 'devteam', 'run');
    const G = pruneGit(x, root);
    const nums = pruneLiveNumbers(x);
    const kids = [...pruneLs(run).filter((n) => /^(scratch|rv|rp-|fr-|release-prep-|art\d|review)/i.test(n)).map((n) => ({ where: path.join(run, n), parent: run, name: n })), ...pruneLs(path.join(run, 'reviews')).map((n) => ({ where: path.join(run, 'reviews', n), parent: path.join(run, 'reviews'), name: `reviews/${n}` }))];
    const es = kids.filter((e) => {
      const st = fs.lstatSync(e.where, { throwIfNoEntry: false });
      if (!st?.isDirectory() || st.isSymbolicLink()) return false;
      if ((e.name.match(/\d+/g) ?? []).some((n) => nums.has(n) && n.length >= 2)) return false;
      if (pruneLs(e.where).some((n) => /^(\.keep|KEEP)$/.test(n)) || G.list.some((w) => within(e.where, w.path))) return false;
      e.age_s = pruneAgeOf(x, e.where, 3);
      return e.age_s >= 3 * 86400 && !pruneLive(x, e.where);
    });
    const sizes = x.du(es.map((e) => e.where));
    for (const e of es) e.bytes = sizes.get(e.where) ?? null;
    found.push(...pruneGrouped(pruneRule('run-scratch'), es, () => run,
      (e) => ({ what: `run/${e.name}`, where: e.where, bytes: e.bytes, age_s: e.age_s, project: path.basename(root), root, why: `a review or scratch copy untouched ${pruneAge(e.age_s)}, nothing in use in it, no live ticket in its name, no worktree inside`, supervisor: `${path.basename(root)}'s supervisor` }),
      (k, g) => ({ what: `${g.length} run/ folders`, where: run, project: path.basename(root), root, why: `review or scratch copies, each untouched 3 days or more, nothing in use in them, no live ticket in their names: remove them when no review needs them; ${pruneBiggest(g, run)}`, supervisor: `${path.basename(root)}'s supervisor` })));
  }
  return found;
}
// postgres: per-ticket test databases nothing connects to, and sessions idle inside a transaction
export function prunePg(x) {
  if (x.memo?.pg) return x.memo.pg;
  const out = [];
  const masters = [...(x.procs?.values() ?? [])].filter((p) => p.comm === 'postgres' && x.all.get(p.ppid)?.comm !== 'postgres');
  for (const m of masters) {
    const i = m.args.indexOf('-p');
    const port = i >= 0 && /^\d+$/.test(m.args[i + 1] ?? '') ? m.args[i + 1] : '5432';
    const q = (sql) => { const r = spawnSync('psql', ['-X', '-A', '-t', '-F', '\t', '-h', 'localhost', '-p', port, '-d', 'postgres', '-c', sql], { encoding: 'utf8', timeout: 60000, env: { ...process.env, PGCONNECT_TIMEOUT: '5' }, stdio: ['ignore', 'pipe', 'pipe'] }); return r.status === 0 ? r.stdout.split('\n').filter(Boolean).map((l) => l.split('\t')) : null; };
    const dbs = q("select d.datname, pg_database_size(d.datname), (select count(*) from pg_stat_activity a where a.datname = d.datname), coalesce(extract(epoch from now() - (pg_stat_file('base/' || d.oid || '/PG_VERSION')).modification)::bigint, -1) from pg_database d where not d.datistemplate")
      ?? q('select d.datname, pg_database_size(d.datname), (select count(*) from pg_stat_activity a where a.datname = d.datname), -1 from pg_database d where not d.datistemplate');
    const idle = q("select pid, datname, extract(epoch from now() - state_change)::bigint, coalesce(application_name, '') from pg_stat_activity where state = 'idle in transaction' and now() - state_change > interval '10 minutes'");
    out.push({ port, pid: m.pid, dbs: dbs ?? [], idle: idle ?? [] });
  }
  (x.memo ??= {}).pg = out;
  return out;
}
export function prunePgFindings(x, id) {
  const found = [];
  const nums = pruneLiveNumbers(x);
  for (const c of prunePg(x)) {
    if (id === 'db-idle-transaction') {
      for (const [pid, db, idle, app] of c.idle) found.push(pruneFinding(pruneRule('db-idle-transaction'), { what: `postgres backend ${pid} on ${db}`, where: `localhost:${c.port}/${db}`, age_s: Number(idle) || null, why: `idle inside a transaction for ${pruneAge(Number(idle))}${app ? ` (${pruneShort(app)})` : ''}: a test or console holding locks and bloating the database; find its client` }));
      continue;
    }
    const es = c.dbs.filter(([name, , conns, age]) => /_test(_|$)/.test(name) && Number(conns) === 0 && (Number(age) < 0 || Number(age) >= 48 * 3600)
      && (name.match(/(?:^|_)(\d+)(?=_|$)/g) ?? []).length && !(name.match(/(?:^|_)(\d+)(?=_|$)/g) ?? []).some((n) => nums.has(n.replace(/^_/, ''))))
      .map(([name, size, , age]) => ({ where: `localhost:${c.port}/${name}`, name, bytes: Number(size) || 0, age_s: Number(age) >= 0 ? Number(age) : null }));
    found.push(...pruneGrouped(pruneRule('db-test-orphan'), es, (e) => `${c.port}\t${e.name.replace(/_\d.*$/, '_*')}`,
      (e) => ({ what: `test database ${e.name}`, where: e.where, bytes: e.bytes, age_s: e.age_s, why: 'a per-ticket test database nothing connects to, whose ticket has no worktree here: DROP DATABASE (plain, never WITH (FORCE))' }),
      (k, g) => ({ what: `${g.length} test databases ${k.split('\t')[1]}`, where: `localhost:${c.port}/${k.split('\t')[1]}`, why: `${g.length} per-ticket test databases nothing connects to, none of whose tickets has a worktree here: DROP DATABASE each (plain, never WITH (FORCE)); bin/rails db:test:prepare makes them again` })));
  }
  return found;
}
// the machine's own pressure: CPU and memory stalls, the box's CPU limit, disk space and inodes
export function pruneFacts(x) {
  if (process.env.DEVTEAM_TEST) { try { return JSON.parse(process.env.DEVTEAM_PRUNE_FACTS ?? 'null'); } catch { return null; } }
  const psi = (f) => Number(/some avg10=[\d.]+ avg60=([\d.]+)/.exec(readText(f) ?? '')?.[1] ?? NaN);
  const cs = Object.fromEntries((readText('/sys/fs/cgroup/cpu.stat') ?? '').split('\n').map((l) => l.split(' ')).filter((p) => p.length === 2).map(([k, v]) => [k, Number(v)]));
  let fsx = null;
  try { const s = fs.statfsSync(os.homedir()); fsx = { free_bytes: s.bavail * s.bsize, total_bytes: s.blocks * s.bsize, inodes_used_share: s.files ? 1 - s.ffree / s.files : null }; } catch {}
  return { cpu_some60: psi('/proc/pressure/cpu'), mem_some60: psi('/proc/pressure/memory'), throttled_share: cs.nr_periods ? cs.nr_throttled / cs.nr_periods : null, ...(fsx ?? {}) };
}
// under 25 GB or a tenth free: the low-disk line
export const pruneLowDisk = (f) => Number.isFinite(f?.free_bytes) && (f.free_bytes < 25e9 || (!!f.total_bytes && f.free_bytes < 0.1 * f.total_bytes));
export function pruneFactFindings(x, id) {
  const f = ((x.memo ??= {}).facts ??= pruneFacts(x));
  if (!f) return [];
  if (id === 'box-pressure') {
    const why = [Number.isFinite(f.cpu_some60) && f.cpu_some60 >= 50 && `tasks waited for CPU ${Math.round(f.cpu_some60)}% of the last minute`, Number.isFinite(f.throttled_share) && f.throttled_share >= 0.5 && `the box's CPU limit held it back in ${Math.round(100 * f.throttled_share)}% of periods`, Number.isFinite(f.mem_some60) && f.mem_some60 >= 10 && `tasks waited for memory ${Math.round(f.mem_some60)}% of the last minute`].filter(Boolean);
    if (!why.length) return [];
    const by = new Map();
    for (const p of x.procs?.values() ?? []) { const pl = x.placeOf(p.cwd); const k = pl?.dir ?? pl?.root ?? p.comm; const g = by.get(k) ?? { cores: 0, n: 0 }; g.cores += p.cores; g.n++; by.set(k, g); }
    const top = [...by].sort((a, b) => b[1].cores - a[1].cores).slice(0, 5).filter(([, g]) => g.cores > 0.05);
    return [pruneFinding(pruneRule('box-pressure'), { what: 'the machine', where: '/proc/pressure', age_s: null, why: `${why.join('; ')}${top.length ? `; the most CPU now: ${top.map(([k, g]) => `${path.basename(k)} ${g.cores.toFixed(1)} cores (${g.n})`).join(', ')}` : ''}` })];
  }
  const why = [Number.isFinite(f.free_bytes) && pruneLowDisk(f) && `${pruneGb(f.free_bytes)} free`, Number.isFinite(f.inodes_used_share) && f.inodes_used_share >= 0.8 && `${Math.round(100 * f.inodes_used_share)}% of inodes used`,
    Number.isFinite(f.free_bytes) && Number.isFinite(x.prev.disk_free) && x.prev.disk_free - f.free_bytes >= 10e9 && `free space fell ${pruneGb(x.prev.disk_free - f.free_bytes)} since the last prune (${x.prev.at?.slice(0, 16) ?? '?'}Z)`].filter(Boolean);
  if (Number.isFinite(f.free_bytes)) x.track.disk_free = f.free_bytes;
  return why.length ? [pruneFinding(pruneRule('disk-pressure'), { what: 'the home folder\'s disk', where: os.homedir(), age_s: null, why: `${why.join('; ')}: the SAFE lines above are what --apply sets aside, freed 48 hours later (a cache after an hour while the disk is low)` })] : [];
}
// Never acted on, whatever a rule says: anything under ~/operator (its worktrees, and the scratch of
// every session run from it or a folder in it), and anything named for stacksbot, in any case and with
// anything before or after it, or a repository of theirs under any name (pruneRepoKept). For a process: its folder, its program and every word of its command (a
// server started from ~/operator on a file elsewhere, or the reverse).
// Where home, the temp folders and ~/operator are really, read once a process: asked for every file. One
// that moves meanwhile is no hole: pruneContain asks again whether an item's folder is where it says.
export const pruneReal = {};
export const pruneHome = () => (pruneReal.home ??= realPath(os.homedir()));
export const pruneTemps = () => (pruneReal.temps ??= tempDirs());
export const pruneOperatorDirs = () => (pruneReal.operator ??= (() => { const d = path.join(os.homedir(), 'operator'), dirs = [...new Set([d, realPath(d)])]; return [...new Set([...dirs, ...dirs.map(claudeScratchKey)].filter(Boolean))]; })());
export function pruneProtected(p) {
  if (typeof p !== 'string') return false;
  if (/stacksbot/i.test(p)) return true;
  return pruneOperatorDirs().some((w) => {
    for (let i = p.indexOf(w); i >= 0; i = p.indexOf(w, i + 1)) if (!/[A-Za-z0-9_.]/.test(p[i + w.length] ?? '')) return true;
    return false;
  });
}
// The repository whose top folder is dir (a clone, a linked worktree, a bare one) is the operator's or
// stacksbot's whatever its folder is called: by where its git folder is, and by every url in its config.
// One that can't be read counts as theirs.
export function pruneRepoKept(dir) {
  try {
    let g = path.join(dir, '.git');
    const st = fs.lstatSync(g, { throwIfNoEntry: false });
    if (!st) { if (!pruneGitIn(pruneLs(dir))) return false; g = dir; } else if (fs.statSync(g).isFile()) { const to = /^gitdir: (.+)$/m.exec(fs.readFileSync(g, 'utf8'))?.[1]; if (!to) return false; g = path.resolve(dir, to.trim()); }
    if (pruneProtected(g) || pruneProtected(realPath(g))) return true;
    const common = pruneProcRead(path.join(g, 'commondir'));
    const c = common ? path.resolve(g, common.trim()) : g;
    if (!fs.existsSync(path.join(c, 'config'))) return false;
    return pruneProtected(c) || fs.readFileSync(path.join(c, 'config'), 'utf8').split('\n').some((l) => /^\s*(push)?url\s*=/i.test(l) && pruneProtected(l));
  } catch { return true; }
}
// the same for anything inside one: the nearest repository at or above p (a file, or a path that isn't
// there, has none of its own; a folder that can't be looked into counts as theirs)
export function pruneInKept(p) {
  if (typeof p !== 'string' || !path.isAbsolute(p)) return false;
  for (let d = p; ; d = path.dirname(d)) {
    const has = ['.git', 'HEAD', 'objects', 'refs'].filter((n) => { try { fs.lstatSync(path.join(d, n)); return true; } catch (e) { if (['ENOENT', 'ENOTDIR', 'ENAMETOOLONG'].includes(e.code)) return false; return n === '.git'; } });
    if (pruneGitIn(has)) return pruneRepoKept(d);
    if (path.dirname(d) === d) return false;
  }
}
export function pruneProcProtected(x, pid) {
  const p = x.all?.get(pid);
  if (!p) return false;
  return [p.cwd, p.exe, ...p.args].some((w) => pruneProtected(w) || pruneInKept(/^(?:--?[\w-]+=)?(\/[^\0]*)$/.exec(w ?? '')?.[1]));
}
// The only places a file act may touch, by class: the folder it is under and its whole path from there,
// as the tool that made it names it. A path that is none of these is never SAFE, whatever a rule found.
export const PRUNE_UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const PRUNE_PLACES = {
  'scratch-stale': [['temp', new RegExp(`^(dt/[0-9a-f]{8}/)?claude-\\d+/-[A-Za-z0-9-]+/${PRUNE_UUID}$`)], ['temp', /^(dt\/[0-9a-f]{8}\/)?claude-\d+\/s\/\d{12}$/], ['temp', /^dt\/[0-9a-f]{8}$/]],
  'temp-ephemeral': [['temp', PRUNE_TEMP_EPHEMERAL]],
  'browser-profile-stale': [['temp', PRUNE_BROWSER_PROFILE], ['home', /^\.cache\/chromium-headless\/scoped_dir\w{1,20}$/]],
  'cache-gh-logs': [['home', /^\.cache\/gh\/run-log-[\w.-]+\.zip$/]],
  'cache-npx': [['home', /^\.npm\/_npx\/[0-9a-f]{16}$/]],
  'devteam-litter': [['home', /^\.devteam\/(repos|status-last)-\d{5}$/]],
  'log-rotated': [['home', /^\.devteam\/[\w-]+\.log\.\d{1,3}(\.gz)?$/]],
  'cache-tool-old': [['temp', /^jest_rs\/[\w.-]+$/], ['temp', /^tsx-\d+\/[\w.-]+$/]],
};
// The containment check, the one the survey and the act both ask: where, taken from the real temp or home
// folder down, is in its class's place (PRUNE_PLACES); every folder above it is a real folder of this
// user's (no link anywhere) on the same device as that root (so never in a mount), and none is a checkout;
// nothing in the path is the operator's or stacksbot's. { at, dev } its real path and device, or { path |
// kept | git: why }.
export function pruneContain(where, cls) {
  const uid = typeof process.getuid === 'function' ? process.getuid() : -1;
  const bases = [['home', os.homedir(), pruneHome()], ...pruneTemps().map((t) => ['temp', t, t])];
  for (const [kind, raw, root] of bases) for (const b of new Set([raw, root])) {
    const rel = path.relative(b, where);
    if (!within(b, where) || path.normalize(where) !== where || !(PRUNE_PLACES[cls] ?? []).some(([k, re]) => k === kind && re.test(rel))) continue;
    const at = path.join(root, rel);
    if (pruneProtected(where) || pruneProtected(at)) return { kept: at };
    try {
      const dev = fs.statSync(root).dev;
      const parts = rel.split(path.sep);
      for (let i = 0; i <= parts.length; i++) {
        const q = path.join(root, ...parts.slice(0, i)), st = fs.lstatSync(q), last = i === parts.length;
        if (i && (st.isSymbolicLink() || st.uid !== uid || !(st.isDirectory() || (last && st.isFile())))) return { path: `${q} is a link, another user's, or no plain folder` };
        if (pruneDev(q, st) !== dev) return { path: `${q} is on another device` };
        if (!last && pruneGitIn(['.git', 'HEAD', 'objects', 'refs'].filter((n) => fs.lstatSync(path.join(q, n), { throwIfNoEntry: false })))) return pruneRepoKept(q) ? { kept: q } : { git: q };
      }
      if (fs.realpathSync(path.dirname(at)) !== path.dirname(at)) return { path: `${path.dirname(at)} isn't where it says` };
      return { at, dev };
    } catch (e) { return { path: `its path can't be read (${e.code ?? e.message})` }; }
  }
  return { path: 'it is in no place this class may touch' };
}
// The worker's or planner's own temp folder where is, or is in: <temp>/dt/<8 hex> (session-bounds@1 §8), else
// null. { hex, scratch: Claude Code's scratch in it that where is under, worktrees: of the sessions started here
// that give this name, null when none does }. The hex can't be turned back, so it is matched forward, from the
// prompt file every start leaves in its project's run/prompts/.
function pruneOwnTemp(x, where) {
  const temp = pruneTemps().find((t) => within(path.join(t, 'dt'), where));
  const [, hex, sub] = temp ? path.relative(temp, where).split(path.sep) : [];
  if (!/^[0-9a-f]{8}$/.test(hex ?? '')) return null;
  if (!x.memo?.ownTemps) {
    const by = (x.memo ??= {}).ownTemps = new Map();
    for (const r of x.roots) for (const f of pruneLs(path.join(r, 'docs', 'devteam', 'run', 'prompts'))) {
      const name = f.endsWith('.txt') ? f.slice(0, -4) : '';
      for (const id of [name && sessionBounds.id('worker', realPath(r), name), name.startsWith('plan-') && sessionBounds.id('planner', realPath(r), name.slice(5))].filter(Boolean)) by.set(id, [...(by.get(id) ?? []), path.join(r, '.worktrees', name)]);
    }
  }
  return { hex, scratch: sub ? path.join(temp, 'dt', hex, sub) : null, worktrees: x.memo.ownTemps.get(hex) ?? null };
}
// does a process name this session's temp folder, in its command or its environment, as its agent does?
// (read only for that name, never kept or printed)
function pruneOwnTempNamed(x, hex) {
  if (!x.memo.ownTempNamed) {
    const named = x.memo.ownTempNamed = new Set();
    for (const pid of x.all?.keys() ?? []) for (const f of ['cmdline', 'environ']) for (const m of (pruneProcRead(`/proc/${pid}/${f}`) ?? '').matchAll(/\/dt\/([0-9a-f]{8})(?![0-9a-f])/g)) named.add(m[1]);
  }
  return x.memo.ownTempNamed.has(hex);
}
// a session's scratch while an agent runs that session, or works in its folder (nothing else says so: an
// agent's own folder is its project's, not its scratch); a session's own temp folder while its worktree is
// there or a process names it; and all of one that no session started here gives
export function pruneSessionLive(x, where, cls) {
  if (!['scratch-stale', 'checkout-pushed'].includes(cls) || !x.scratchRoot) return false;
  const own = pruneOwnTemp(x, where);
  if (own && !own.worktrees) return true;
  if (own && !own.scratch) return own.worktrees.some(pruneThere) || pruneOwnTempNamed(x, own.hex);
  const rel = [x.scratchRoot, realPath(x.scratchRoot), ...(own ? [own.scratch] : [])].map((r) => (within(r, where) ? path.relative(r, where) : null)).find((q) => q !== null);
  if (rel === undefined || rel === null) return false;
  const [k, sess] = rel.split(path.sep);
  if (k === 's' && PRUNE_SHORT.test(sess ?? '')) {
    if (cls === 'scratch-stale') return !!pruneShortHeld(x, sess);
    return pruneShortNamed(x).has(sess) || (pruneShortIndex(x)?.get(sess) ?? []).some((s) => x.sessions.has(s.id) || Date.now() - pruneShortSaid(s) < PRUNE_SCRATCH_DAYS * PRUNE_DAY_MS);
  }
  if (!k?.startsWith('-')) return false;
  if (x.liveKeys.has(k) || [...x.liveKeys.keys()].some((l) => l.startsWith(`${k}-`)) || (sess && x.sessions.has(sess))) return true;
  // a session whose transcript was written in the last 3 days may still come back to it
  const said = sess && fs.statSync(path.join(pruneProjectsDir(), k, `${sess}.jsonl`), { throwIfNoEntry: false })?.mtimeMs;
  return cls === 'checkout-pushed' && !!said && Date.now() - said < PRUNE_SCRATCH_DAYS * 86400000;
}
// May this be set aside? Its place (pruneContain), that nothing uses it, and all that is in it
// (pruneWalk): { ok, at, dev, stamp, bytes }, or the one thing against it, { path | kept | git | mount |
// unread | live | fresh | restored }. Asked by the survey and again by the act, right before the move.
export function pruneJudge(where, cls, quietMs, x, now = Date.now()) {
  const c = pruneContain(where, cls);
  if (!c.at) return c;
  if (!x.all || !x.busy) return { unread: 'this machine\'s processes can\'t be read, so what is in use isn\'t known' };
  // (x.live holds every pane's and process's folder, x.busy, too)
  if (pruneLive(x, where) || pruneSessionLive(x, where, cls)) return { live: true };
  const w = pruneWalk(c.at, quietMs, now);
  if (!w.stamp || w.fresh) return w;
  // put back with --restore and not written to since: whoever did wants it there
  if (pruneRestored(c.at, w.stamp)) return { restored: true };
  return { ok: true, ...c, stamp: w.stamp, bytes: w.bytes };
}
export const pruneAgainst = (j) => (j.git ? 'a git checkout is in it or around it' : j.kept ? 'it or something in it is the operator\'s or stacksbot\'s' : j.mount ? 'another device is mounted in it' : j.live ? 'in use' : j.fresh ? 'written to lately' : j.restored ? 'put back by hand, and not written to since' : `not judged: ${j.path ?? j.unread}`);
export const pruneQuietMs = (f) => (f.quiet_s ?? (PRUNE_QUIET_DAYS[f.class] ?? 7) * 86400) * 1000;
export const PRUNE_KEPT = ' (stacksbot and ~/operator are reported, never acted on)';
// Every SAFE finding, vetted: a protected process is reported; each file or folder is judged
// (pruneJudge), and one that may not go is reported, or dropped when it is only in use or written to lately.
export function pruneGuard(findings, x) {
  const extra = [], dropped = new Set();
  for (const [n, f] of findings.entries()) {
    if (!f.safe) continue;
    if (f.pid !== undefined || f.class === 'watchman-root') {
      if (pruneProtected(f.where) || pruneProtected(f.root) || (f.pid !== undefined && [f.pid, ...pruneTree(x, f.pid).map((q) => q.pid)].some((q) => pruneProcProtected(x, q)))) findings[n] = pruneOnly(f, PRUNE_KEPT);
      continue;
    }
    const was = f.items ?? [{ where: f.where, parent: f.parent }];
    const keep = [], off = new Map(), unread = new Set(), gits = [];
    let bytes = 0;
    for (const i of was) {
      const j = pruneJudge(i.where, f.class, pruneQuietMs(f), x, x.now);
      if (j.ok) { keep.push(i); bytes += j.bytes; } else if (j.git) gits.push({ where: i.where, age_s: f.age_s, git: j.git });
      else if (!j.live && !j.fresh && !j.restored) { const w = j.kept ? PRUNE_KEPT : `; ${pruneAgainst(j)}`; if (off.has(w)) off.get(w).push(i); else off.set(w, [i]); if (j.unread) unread.add(w); }
    }
    const count = (k) => f.what.replace(/^\d+/, String(k));
    const held = 'whose commits or changes may be nowhere else: push or drop them, then remove';
    extra.push(...pruneGrouped(pruneRule('scratch-checkout'), gits, () => '', (e) => ({ what: f.items ? `folder ${path.basename(e.where)}` : f.what, where: e.where, age_s: e.age_s, why: `otherwise ${f.class}, but it holds or is in a git checkout (${e.git}), ${held} it` }), (k, es) => ({ what: `${es.length} folders`, where: f.where, why: `otherwise ${f.class}, but each holds or is in a git checkout, ${held} them; ${pruneBiggest(es, f.where)}` })));
    for (const [w, is] of off) extra.push({ ...pruneOnly(f.items ? { ...f, what: count(is.length), items: is, bytes: null } : f, w), ...(unread.has(w) ? { unmeasured: is.length } : {}) });
    if (!keep.length) { dropped.add(f); continue; }
    f.bytes = bytes; delete f.unsized;
    if (keep.length === was.length) continue;
    f.why += `; ${was.length - keep.length} more left out (reported, in use, written to lately, or put back by hand)`;
    f.what = count(keep.length); f.items = keep;
  }
  return [...findings.filter((f) => !dropped.has(f)), ...extra];
}
// Is a project moving to another machine (fleet drain|park --move)? Read from its log's goal lines (the
// live log this machine writes, and the one on main), not through its kit, which takes minutes on a big
// project: a move holds for 6 hours at most (the kit's own bound), so only lines of the last 6 hours
// count, each goal by its newest. An unreadable log reads as a move.
export function pruneMoving(roots, now = Date.now()) {
  const since = now - UPKEEP_MOVE_STALE_HOURS * 3600000;
  for (const root of roots) {
    const last = new Map();
    try {
      for (const dir of [path.join(root, 'docs', 'devteam', 'run', 'log'), path.join(root, 'docs', 'devteam', 'project', 'log')]) {
        if (!fs.existsSync(dir)) continue;
        for (const n of fs.readdirSync(dir).filter((m) => m.endsWith('.jsonl'))) {
          if (fs.statSync(path.join(dir, n)).mtimeMs < since) continue;
          for (const l of fs.readFileSync(path.join(dir, n), 'utf8').split('\n')) {
            if (!l.includes('"hold"')) continue;
            let o;
            try { o = JSON.parse(l); } catch { continue; }
            if (o?.type !== 'goal' || !isObj(o.hold) || !(Date.parse(o.at) >= since)) continue;
            if (!last.has(o.id) || last.get(o.id).at <= o.at) last.set(o.id, o);
          }
        }
      }
    } catch (e) { return `${path.basename(root)}'s log can't be read (${e.code ?? firstLine(e.message)})`; }
    if ([...last.values()].some((o) => o.hold.move === true && !o.hold.undoes && o.hold.mode !== 'run')) return `${path.basename(root)} is being moved to another machine`;
  }
  return null;
}
// the operator's own scratch: *-tmp worktrees and .scratch folders in ~/operator/wt, a week untouched (reported only)
export function pruneOperatorScratchFindings(x) {
  const wt = path.join(os.homedir(), 'operator', 'wt');
  const es = [];
  for (const d of pruneDirs(wt)) {
    for (const c of [d, ...pruneDirs(d).filter((e) => path.basename(e) === '.scratch')]) {
      if (c === d && !/-tmp$|^\.scratch$/.test(path.basename(d))) continue;
      const age = pruneAgeOf(x, c, 2);
      if (age >= 7 * 86400 && !pruneLive(x, c)) es.push({ where: c, age_s: age });
    }
  }
  const sizes = x.du(es.map((e) => e.where));
  return es.map((e) => pruneFinding(pruneRule('operator-scratch'), { what: `operator scratch ${path.relative(wt, e.where)}`, where: e.where, bytes: sizes.get(e.where) ?? null, age_s: e.age_s, why: `the operator's own scratch, untouched ${pruneAge(e.age_s)}: the operator's to remove` }));
}
// the paths a fresh look still finds (each item of a grouped finding is acted on only if it is among them)
export const pruneRecheckPaths = (fs2) => new Set(fs2.flatMap((g) => (g.items ? g.items.map((i) => i.where) : [g.where])));
/* machine-prune end */
