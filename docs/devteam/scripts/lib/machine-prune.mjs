/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HUB_PORT } from './dashboard/data.mjs';
import { PROC_HZ } from './hub/health.mjs';
import { PROC_REAPERS } from './hub/health.mjs';
import { PRUNE_KEEP_COMMS } from './machine-prune-findings.mjs';
import { PRUNE_PLACES } from './machine-prune-findings.mjs';
import { PRUNE_SHORT_OVER } from './machine-prune-scratch.mjs';
import { PRUNE_TEST_RE } from './machine-prune-findings.mjs';
import { RESPONDER_NAME } from './responder.mjs';
import { TMUX_TIMEOUT_MS } from './base.mjs';
import { busyDirs } from './fleet.mjs';
import { busyIn } from './fleet.mjs';
import { claudeScratchKey } from './fleet.mjs';
import { claudeScratchRoot } from './fleet.mjs';
import { command } from './state.mjs';
import { commonDir } from './state.mjs';
import { isAdopted } from './recover.mjs';
import { isObj } from './canvas-command.mjs';
import { loadSettings } from './settings.mjs';
import { machineProjects } from './recover.mjs';
import { memoryKitScript } from './hub/memory.mjs';
import { out } from './base.mjs';
import { placeOf } from './lineage.mjs';
import { plural } from './questions.mjs';
import { procStat } from './hub/health.mjs';
import { projectKit } from './recover.mjs';
import { pruneBuildIdleFindings } from './machine-prune-findings.mjs';
import { pruneCheckoutFindings } from './machine-prune-findings.mjs';
import { pruneClaudeLitterFindings } from './machine-prune-findings.mjs';
import { pruneDevteamLitterFindings } from './machine-prune-findings.mjs';
import { pruneFactFindings } from './machine-prune-findings.mjs';
import { pruneGitFindings } from './machine-prune-findings.mjs';
import { pruneGrouped } from './machine-prune-findings.mjs';
import { pruneHomeCacheFindings } from './machine-prune-findings.mjs';
import { pruneHomeLeftFindings } from './machine-prune-findings.mjs';
import { pruneIndex } from './machine-prune-findings.mjs';
import { pruneInotifyFindings } from './machine-prune-findings.mjs';
import { pruneIsAgent } from './machine-prune-findings.mjs';
import { pruneK } from './machine-prune-findings.mjs';
import { pruneKeyPlace } from './machine-prune-findings.mjs';
import { pruneKitPollFindings } from './machine-prune-findings.mjs';
import { pruneLogBigFindings } from './machine-prune-findings.mjs';
import { pruneLs } from './machine-prune-findings.mjs';
import { pruneNoReader } from './machine-prune-findings.mjs';
import { pruneOperatorScratchFindings } from './machine-prune-findings.mjs';
import { pruneOut } from './machine-prune-findings.mjs';
import { prunePaneFindings } from './machine-prune-findings.mjs';
import { prunePgFindings } from './machine-prune-findings.mjs';
import { prunePortFindings } from './machine-prune-findings.mjs';
import { pruneRecheckPaths } from './machine-prune-findings.mjs';
import { pruneRunScratchFindings } from './machine-prune-findings.mjs';
import { pruneScratchDeepFindings } from './machine-prune-findings.mjs';
import { pruneScratchFindings } from './machine-prune-scratch.mjs';
import { pruneSizesLoad } from './machine-prune-run.mjs';
import { pruneSubagentFindings } from './machine-prune-findings.mjs';
import { pruneTempGroupFindings } from './machine-prune-findings.mjs';
import { pruneTempMoreFindings } from './machine-prune-findings.mjs';
import { pruneTemps } from './machine-prune-findings.mjs';
import { pruneTestRun } from './machine-prune-findings.mjs';
import { pruneTmuxFindings } from './machine-prune-findings.mjs';
import { pruneToolCacheFindings } from './machine-prune-findings.mjs';
import { pruneToolchainFindings } from './machine-prune-findings.mjs';
import { pruneTranscriptBigFindings } from './machine-prune-findings.mjs';
import { pruneTranscriptOrphanFindings } from './machine-prune-findings.mjs';
import { pruneTree } from './machine-prune-findings.mjs';
import { pruneUnixListen } from './machine-prune-findings.mjs';
import { pruneWatchmanFindings } from './machine-prune-findings.mjs';
import { pruneWorktreeIdleFindings } from './machine-prune-findings.mjs';
import { readJson } from './base.mjs';
import { readText } from './base.mjs';
import { realPath } from './state.mjs';
import { safe } from './box-pins.mjs';
import { spawnSync } from 'node:child_process';
import { tickets } from './graph.mjs';
import { within } from './recover.mjs';
import { writeJson } from './base.mjs';
/* imports end */
/* machine-prune start */
// /proc's files go away with their process between any check and the read: read, never check first
export const pruneProcRead = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };
// machine prune [--quick] [--apply] [--json] [--only <class>[,<class>…]]: every project recorded on the machine
// (machineProjects) and the machine itself, surveyed for what nothing needs any more: finished
// worktrees, processes left behind by sessions that ended, agents nobody is waiting on, scratch, temp
// files and rotated logs. One line a finding: its class, SAFE or REPORT, what and where, its size or
// memory, its age, why, and what --apply would do (or did). The report reads and writes nothing; with
// --apply only the SAFE ones are acted on, each re-checked right before and logged first, path by path, in
// the machine's own log, ~/.devteam/prune-<hub port>.log (no log, no act). No file is deleted: it is set
// aside for 48 hours (pruneSetAside), and --restore puts it back. REPORT findings that belong to a
// project name its supervisor, and the next tick of that project prints them (pruneNeedsHere).
//
// SAFE is an allowlist: whole scratch folders of dead sessions, leftovers a known tool names its own way
// (PRUNE_PLACES, checked by pruneContain), and processes that prove they are the kit's own leaked tests.
// All else is a report, however dead it looks.
//
// PRUNE_RULES is the table: one rule a class, each with the group of the owner's ask it answers (a
// worktrees, b worktrees with work, c processes, d agents, e caches and temp, f the rest), whether
// it is SAFE, its precise condition (match, over the survey's context) and, for a SAFE class, its
// safety condition again at the moment of acting (recheck) and the act. A class added is a row added.
// What is never touched, whatever a rule says: a repo's main checkout, anything under a root that is
// not a .worktrees/ entry, ~/.claude, credentials, databases, tmux panes and their processes, another
// user's process, this command's own process and its ancestors, and devteam's own commands.
export const PRUNE_DAY_MS = 86400000;
export const PRUNE_TOKEN_BUDGET = 2000000; // new tokens (input, output, cache writes) since the last word from a parent
export const PRUNE_SCRATCH_DAYS = 3, PRUNE_TEMP_DAYS = 7, PRUNE_LOG_DAYS = 1;
export const PRUNE_HEAVY_RSS = 2 * 1024 ** 3, PRUNE_HEAVY_CORES = 1, PRUNE_TREE_RSS = 8 * 1024 ** 3, PRUNE_TREE_CORES = 3;
export const PRUNE_CACHE_MIN = 1024 ** 3, PRUNE_DELETED_MIN = 100 * 1024 ** 2;
export const PRUNE_TAIL_BYTES = 16 * 1024 * 1024, PRUNE_CMDLINE_MAX = 65536, PRUNE_TEMP_MAX = 20000;
// daemons that start again on demand, and how each is asked to stop
export const PRUNE_DAEMON_STOP = { watchman: 'watchman shutdown-server', 'valkey-server': 'valkey-cli shutdown nosave', 'redis-server': 'redis-cli shutdown nosave', gradle: 'gradle --stop', 'kotlin-daemon': 'its build tool stops it', esbuild: 'it ends with its parent build' };
// the package and build caches the box's disk fills with, each regenerable, and how each is cleared
export const PRUNE_CACHES = [['.npm/_cacache', 'npm cache clean --force'], ['.cache/yarn', 'yarn cache clean'], ['.local/share/pnpm/store', 'pnpm store prune'], ['.cache/pip', 'pip cache purge'],
  ['.bun/install/cache', 'bun pm cache rm'], ['.cache/go-build', 'go clean -cache'], ['go/pkg/mod', 'go clean -modcache'], ['.cargo/registry', 'cargo cache --autoclean'], ['.gradle/caches', 'rm it with no gradle running'],
  ['.cache/ms-playwright', 'npx playwright uninstall --all (each worktree installs its own again)'], ['.cache/puppeteer', 'rm it with no browser test running'], ['.cache/node-gyp', 'rm it with no install running'], ['.cache/turbo', 'rm it with no build running']];
// test knobs, read only under DEVTEAM_TEST: how old a process must be, the grace before SIGKILL, how
// recent a write counts as growing, how long CPU is sampled, and which pids a test lets be signalled
export const pruneKnob = (name, dflt) => { if (!process.env.DEVTEAM_TEST) return dflt; const v = Number(process.env[name]); return process.env[name] !== undefined && Number.isFinite(v) && v >= 0 ? v : dflt; };
// tmux for the survey; a test names its own server (DEVTEAM_PRUNE_TMUX_L), as tmux -L <name>
export const pruneTmux = (args) => spawnSync('tmux', [...(process.env.DEVTEAM_TEST && process.env.DEVTEAM_PRUNE_TMUX_L ? ['-L', process.env.DEVTEAM_PRUNE_TMUX_L] : []), ...args], { encoding: 'utf8', timeout: TMUX_TIMEOUT_MS, stdio: ['ignore', 'pipe', 'pipe'] });
export const pruneStateFile = () => path.join(os.homedir(), '.devteam', `prune-${HUB_PORT}.json`);
export const pruneLogFile = () => path.join(os.homedir(), '.devteam', `prune-${HUB_PORT}.log`);
export const pruneUnattendedMinutes = (s) => (Number.isFinite(s?.agent_unattended_minutes) && s.agent_unattended_minutes > 0 ? s.agent_unattended_minutes : 120);
export const pruneGb = (b) => `${(b / 1e9).toFixed(b >= 1e10 ? 0 : 1)} GB`;
export const pruneSize = (f) => (f.bytes !== undefined && f.bytes !== null ? `${f.unsized ? 'at least ' : ''}${f.bytes >= 1e8 ? pruneGb(f.bytes) : `${Math.max(1, Math.round(f.bytes / 1e6))} MB`}` : f.rss !== undefined ? `${pruneGb(f.rss)} RSS${f.cores ? `, ${f.cores.toFixed(1)} cores` : ''}` : '-');
// how many of paths du gave no size for, when it gave some: that line's size is a lower bound ("at least")
export const pruneUnsized = (paths, sizes) => { const n = paths.filter((p) => !Number.isFinite(sizes.get(p))).length; return n && n < paths.length ? { unsized: n } : {}; };
export const pruneAge = (s) => (s === null || s === undefined ? '-' : s >= 172800 ? `${Math.floor(s / 86400)}d` : s >= 7200 ? `${Math.floor(s / 3600)}h` : `${Math.max(0, Math.floor(s / 60))}m`);
export const pruneProcesses = (n) => `${n} ${n === 1 ? 'process' : 'processes'}`;
export const pruneShort = (s) => String(s).replace(/[\u0000-\u001f\u007f-\u009f]/g, '?').slice(0, 300);
// du -sk of paths, in batches, in bytes by path; a path du couldn't read, or left when the run's
// budget for du (PRUNE_DU_BUDGET_MS, shared by every call in one process) ran out, is left out: its size reads '-'
export const PRUNE_DU_BUDGET_MS = 240000;
export const pruneDuBudget = { left: PRUNE_DU_BUDGET_MS };
export function pruneDu(paths) {
  const sizes = new Map();
  for (let i = 0; i < paths.length && pruneDuBudget.left > 1000; i += 50) {
    const t0 = Date.now();
    const r = spawnSync('du', ['-sk', '--', ...paths.slice(i, i + 50)], { encoding: 'utf8', timeout: pruneDuBudget.left === Infinity ? 1800000 : Math.min(120000, pruneDuBudget.left), killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    pruneDuBudget.left -= Date.now() - t0;
    for (const l of (r.stdout ?? '').split('\n')) { const m = /^(\d+)\t(.+)$/.exec(l); if (m) sizes.set(m[2], Number(m[1]) * 1024); }
  }
  return sizes;
}
// the newest mtime in a folder down to depth levels (a folder's own mtime moves only with its entries)
export function pruneNewest(p, depth = 2) {
  let newest = 0;
  const walk = (q, d) => {
    const st = fs.lstatSync(q, { throwIfNoEntry: false });
    if (!st) return;
    newest = Math.max(newest, st.mtimeMs);
    if (!st.isDirectory() || st.isSymbolicLink() || d <= 0) return;
    let names = [];
    try { names = fs.readdirSync(q); } catch { return; }
    for (const n of names.slice(0, 500)) walk(path.join(q, n), d - 1);
  };
  walk(p, depth);
  return newest;
}
// A process is the kit's own when a word of its command line is the kit's program (memoryKitScript) or
// the box's gateway.mjs
export const pruneOwn = (args) => args.some((x) => memoryKitScript(x) || /(^|\/)gateway\.mjs$/.test(x));
// This user's processes, each { pid, ppid, comm, start (ticks), started_ms, age_s, rss, cores (over the
// sample), cwd, cwd_gone, exe, args, kind ('agent' | 'own' | 'tmux' | null) }, in a Map by pid; null
// where /proc can't be read. CPU is two readings DEVTEAM_PRUNE_SAMPLE_MS apart (1 s).
export function pruneProcs(sampleMs = pruneKnob('DEVTEAM_PRUNE_SAMPLE_MS', 1000)) {
  if (process.platform !== 'linux' || !fs.existsSync('/proc/self/stat') || typeof process.getuid !== 'function') return null;
  const uid = process.getuid();
  const pageSize = 4096;
  const btime = Number(/^btime (\d+)$/m.exec(readText('/proc/stat') ?? '')?.[1]);
  const uptime = Number((readText('/proc/uptime') ?? '').split(' ')[0]);
  const stats = () => {
    const m = new Map();
    let pids = [];
    try { pids = fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d)); } catch { return m; }
    for (const p of pids) { const t = pruneProcRead(`/proc/${p}/stat`) ?? ''; const st = procStat(t); if (st) m.set(Number(p), { ...st, state: t.charAt(t.lastIndexOf(')') + 2) }); }
    return m;
  };
  const first = stats();
  if (sampleMs > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, sampleMs);
  const second = stats();
  const procs = new Map();
  for (const [pid, a] of first) {
    const b = second.get(pid);
    if (!b || b.start !== a.start) continue;
    let owner;
    try { owner = fs.statSync(`/proc/${pid}`).uid; } catch { continue; }
    if (owner !== uid) continue;
    let args = [];
    try { const buf = fs.readFileSync(`/proc/${pid}/cmdline`); args = buf.subarray(0, PRUNE_CMDLINE_MAX).toString('utf8').split('\0').filter(Boolean); } catch {}
    let cwd = null, exe = null;
    try { cwd = fs.readlinkSync(`/proc/${pid}/cwd`); } catch {}
    try { exe = fs.readlinkSync(`/proc/${pid}/exe`); } catch {}
    const gone = (p) => (p && p.endsWith(' (deleted)') ? { p: p.slice(0, -10), gone: true } : { p, gone: false });
    const c = gone(cwd), e = gone(exe);
    const base = (s) => path.basename(String(s ?? ''));
    const own = pruneOwn(args);
    // the claude binary also runs its bundled tools under their own argv0 (ugrep, rg): those are tools, not agents
    const a0 = base(args[0]);
    // Node 24 names its main thread MainThread, which hides the program: its own name then
    const comm = b.comm === 'MainThread' ? a0 || base(e.p) : b.comm;
    const agent = !own && (/^claude(\.exe)?$/.test(a0) || (comm === 'claude' && !a0) || (/^node(js)?$/.test(a0) && /\/@anthropic-ai\/claude-(code|agent-sdk)\/cli\.m?js$/.test(args[1] ?? '')));
    const bundled = !own && !agent && (/^claude(\.exe)?$/.test(base(e.p)) || /\/claude\/versions\//.test(e.p ?? '') || /^claude/.test(comm));
    const tool = bundled && /^(ugrep|rg|bfs)$/.test(a0);
    const kind = own ? 'own' : /^tmux/.test(comm) ? 'tmux' : agent ? 'agent' : tool ? 'claude-tool' : bundled ? 'claude-other' : null;
    const startedMs = Number.isFinite(btime) ? btime * 1000 + (a.start * 1000) / PROC_HZ : null;
    procs.set(pid, {
      pid, ppid: b.ppid, comm, start: a.start, started_ms: startedMs, age_s: Number.isFinite(uptime) ? Math.max(0, Math.round(uptime - a.start / PROC_HZ)) : null,
      rss: b.pages * pageSize, cores: sampleMs > 0 ? Math.max(0, (b.cpu - a.cpu) / PROC_HZ / (sampleMs / 1000)) : 0,
      cwd: c.p, cwd_gone: c.gone, exe: e.p, exe_gone: e.gone, args, kind, state: b.state, cpu_s: b.cpu / PROC_HZ,
    });
  }
  return procs;
}
// The survey's context: what every rule reads, read once.
// asked: the classes this run wants (null: all), so a rule reads nothing the run has no use for
// The projects: this hub port's record, else (a port named by hand that records nothing, as a probe's)
// the machine's own hub's, 4320, said in the output as roots_from
export function pruneRoots() {
  const roots = machineProjects().filter(isAdopted);
  if (roots.length || HUB_PORT === 4320) return { roots, from: null };
  const dir = path.join(os.homedir(), '.devteam', 'repos-4320');
  const more = pruneLs(dir).filter((n) => n.endsWith('.json')).sort().flatMap((n) => { try { const r = readJson(path.join(dir, n)).root; return typeof r === 'string' && path.isAbsolute(r) ? [realPath(r)] : []; } catch { return []; } });
  const got = [...new Set(more)].filter(isAdopted).sort();
  return { roots: got, from: got.length ? `no project is recorded for hub port ${HUB_PORT}: read the machine hub's record (port 4320), ${plural(got.length, 'project')}` : null };
}
export function pruneContext({ fresh = false, quick = false, deep = false, asked = null } = {}) {
  const s = commonDir ? loadSettings() : {};
  const { roots, from: rootsFrom } = pruneRoots();
  const scratchRoot = claudeScratchRoot();
  // a fresh look before an act samples no CPU and sizes nothing: it only asks again whether the act is safe
  const all = pruneProcs(fresh || quick ? 0 : undefined);
  // a test run surveys only the processes it names (DEVTEAM_PRUNE_SCAN_PIDS): the machine it runs on is not its fixture
  const scope = process.env.DEVTEAM_TEST && process.env.DEVTEAM_PRUNE_SCAN_PIDS !== undefined ? new Set(process.env.DEVTEAM_PRUNE_SCAN_PIDS.split(',').filter(Boolean).map(Number)) : null;
  const procs = all && scope ? new Map([...all].filter(([pid]) => scope.has(pid))) : all;
  // the pane processes of every tmux pane this user's tmux answers for; null when tmux didn't answer
  const t = pruneTmux(['list-panes', '-a', '-F', '#{pane_pid}\t#{session_name}\t#{window_name}\t#{history_size}']);
  const panes = t.error?.code === 'ENOENT' || /no server running|no sessions|error connecting|no such file/i.test(t.stderr ?? '') ? new Set() : t.status === 0 ? new Set(t.stdout.split('\n').map((l) => Number(l.split('\t')[0])).filter((n) => n > 0)) : null;
  const paneRows = t.status === 0 ? t.stdout.split('\n').filter(Boolean).map((l) => { const [pid, session, win, hist] = l.split('\t'); return { pid: Number(pid), session, window: win, history: Number(hist) || 0 }; }) : [];
  const ts = t.status === 0 ? pruneTmux(['display-message', '-p', '#{pid}']) : null;
  const tmuxServer = ts?.status === 0 ? Number(ts.stdout.trim()) || null : null;
  // this command and every process above it: never a finding
  const mine = new Set();
  for (let p = process.pid, i = 0; p > 1 && i < 64; i++) { mine.add(p); p = all?.get(p)?.ppid ?? Number(procStat(pruneProcRead(`/proc/${p}/stat`) ?? '')?.ppid ?? 0); }
  const ancestors = (pid) => { const up = []; for (let p = all?.get(pid)?.ppid, i = 0; p && p > 1 && i < 64; i++, p = all?.get(p)?.ppid) up.push(p); return up; };
  // under a pane: the process or an ancestor is a pane's process (null panes: every process is, so nothing is stopped)
  // (or under any tmux server at all: a pane of another server is still someone's pane)
  const inPane = (pid) => !panes || panes.has(pid) || ancestors(pid).some((p) => panes.has(p) || /^tmux/.test(all?.get(p)?.comm ?? ''));
  // its parent ended: re-parented to pid 1 or to a reaper (tini, init, systemd)
  const reparented = (p) => p.ppid === 1 || (PROC_REAPERS.includes(all?.get(p.ppid)?.comm) && p.ppid !== process.pid);
  // the folders live agents work in, by Claude Code's key (claudeScratchKey): their scratch and transcripts are live
  const liveKeys = new Map();
  for (const p of procs?.values() ?? []) if (p.kind === 'agent' && p.cwd) { const k = claudeScratchKey(p.cwd); if (k) liveKeys.set(k, [...(liveKeys.get(k) ?? []), p]); }
  const busy = busyDirs();
  const knob = { minAge: pruneKnob('DEVTEAM_PRUNE_MIN_AGE_S', 600), growing: pruneKnob('DEVTEAM_PRUNE_GROWING_S', 600) };
  // the root, and the worktree under it, holding a path; null for none
  const placeOf = (p) => {
    if (!p) return null;
    const root = roots.filter((r) => within(r, p) || within(realPath(r), p)).sort((a, b) => b.length - a.length)[0];
    if (!root) return null;
    const rel = path.relative(within(root, p) ? root : realPath(root), p).split(path.sep);
    return rel[0] === '.worktrees' && rel[1] ? { root, project: path.basename(root), worktree: rel[1], dir: path.join(root, '.worktrees', rel[1]) } : { root, project: path.basename(root) };
  };
  // a path inside Claude Code's scratch: the folder key it is under, else null
  const scratchKeyOf = (p) => { if (!scratchRoot || !p || !within(scratchRoot, p)) return null; const k = path.relative(scratchRoot, p).split(path.sep)[0]; return k && k !== '..' ? k : null; };
  const supervisorOf = (place) => (place?.project ? `${place.project}'s supervisor` : 'the operator');
  // sizes: du (within its budget) for what the cache doesn't know from the last day, the cache alone
  // in a quick run or a fresh look; every size read is cached for the next run (pruneSizesSave)
  const cache = pruneSizesLoad();
  const du = (paths) => {
    const got = new Map(), ask = [];
    for (const q of paths) { const c = cache.get(q); if (c && (fresh || quick || Date.now() - c[1] < PRUNE_DAY_MS)) got.set(q, c[0]); else ask.push(q); }
    if (!fresh && !quick && ask.length) for (const [q, b] of pruneDu(ask)) { got.set(q, b); cache.set(q, [b, Date.now()]); }
    for (const q of ask) if (!got.has(q) && cache.has(q)) got.set(q, cache.get(q)[0]);
    return got;
  };
  // what is in use, as one sorted index of paths: every pane's and process's folder, every absolute path
  // a command names (a --require of another worktree's node_modules), every executable, every listening
  // unix socket; open files join it when a rule first asks (pruneLive)
  const used = [...(busy ?? [])];
  for (const p of all?.values() ?? []) { if (p.exe) used.push(p.exe); for (const a of p.args) { const m = /^(?:--?[\w-]+=)?(\/[^\s:]+)/.exec(a); if (m) used.push(m[1].replace(/\/+$/, '') || '/'); } }
  for (const v of pruneUnixListen().values()) used.push(v);
  const live = pruneIndex(used);
  // the session ids live agents write: a --resume or --session-id, and Claude Code's own pid files
  const sessions = new Set();
  for (const p of procs?.values() ?? []) if (p.kind === 'agent') {
    const i = p.args.findIndex((a) => a === '--resume' || a === '-r' || a === '--session-id');
    if (i >= 0 && p.args[i + 1]) sessions.add(p.args[i + 1]);
    try { const j = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude', 'sessions', `${p.pid}.json`), 'utf8')); if (typeof j?.sessionId === 'string') sessions.add(j.sessionId); } catch {}
    const tf = pruneTranscriptOf(p, new Set());
    if (tf) sessions.add(path.basename(tf, '.jsonl'));
  }
  let prev = null;
  try { prev = readJson(pruneStateFile()); } catch {}
  return { deep, asked: asked && new Set(asked), rootsFrom, du, sizes: cache, s, roots, scratchRoot, procs, all, panes, paneRows, tmuxServer, mine, inPane, reparented, liveKeys, busy, knob, placeOf, scratchKeyOf, supervisorOf, ancestors, live, sessions, prev: isObj(prev) ? prev : {}, track: { logs: {}, transcripts: {} }, scoped: !!scope, budgetMin: pruneUnattendedMinutes(s), now: Date.now() };
}
// Is this transcript line a parent's word to the agent? A prompt; or a message sent while it worked, which
// Claude Code writes as a meta user line or a queued command from the coordinator. Not a tool result, a
// task's notification, another meta line or a compaction's summary.
export function pruneContact(o) {
  const q = o.type === 'attachment' && o.attachment?.type === 'queued_command' ? o.attachment : null;
  if (!q && o.type !== 'user') return false;
  const c = q ? q.prompt : o.message?.content;
  const words = (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b?.type === 'text').map((b) => b.text ?? '').join('\n') : '').trim();
  if (!words || o.isCompactSummary || /^(<task-notification>|\[SYSTEM NOTIFICATION|This session is being continued from a previous conversation)/.test(words)) return false;
  if (q) return q.commandMode !== 'task-notification' && (o.origin ?? q.origin)?.kind !== 'task-notification';
  return !o.isMeta || o.origin?.kind === 'coordinator' || /^.{1,60} sent a message while you were working/.test(words);
}
// What a transcript says about spend: { tokens, new, since_contact, new_since_contact, last_contact_at,
// last_at, partial }, from its usage fields (each assistant message once, by its id), reading at most
// its last 16 MB (partial: true then) up to its last whole line. null when it can't be read.
// Kept by file (~/.devteam/prune-tokens-<port>.json, PRUNE_TOKEN_KEEP of them) with its size, time and how far
// it was read: one unchanged is not read again, one grown is read from there (a run reads only what is new).
export const PRUNE_TOKEN_KEEP = 5000;
export const pruneTokenFile = () => path.join(os.homedir(), '.devteam', `prune-tokens-${HUB_PORT}.json`);
export const pruneTokenCache = { map: null, dirs: null, dirty: false };
export function pruneTokenMap() {
  if (pruneTokenCache.map) return pruneTokenCache.map;
  pruneTokenCache.map = new Map();
  pruneTokenCache.dirs = new Map();
  try {
    const j = readJson(pruneTokenFile());
    for (const [k, v] of Object.entries(j.files ?? {})) if (isObj(v?.r) && Number.isFinite(v.size) && Number.isFinite(v.end)) pruneTokenCache.map.set(k, v);
    for (const [k, v] of Object.entries(j.dirs ?? {})) if (Number.isFinite(v?.mtime) && Number.isFinite(v?.newest)) pruneTokenCache.dirs.set(k, v);
  } catch {}
  return pruneTokenCache.map;
}
export const pruneSubDirs = () => { pruneTokenMap(); return pruneTokenCache.dirs; };
export function pruneTokenSave() {
  for (const k of pruneSubDirs().keys()) if (!fs.existsSync(k)) { pruneTokenCache.dirs.delete(k); pruneTokenCache.dirty = true; }
  if (!pruneTokenCache.dirty) return;
  const keep = [...pruneTokenMap()].sort((a, b) => (b[1].used ?? 0) - (a[1].used ?? 0)).slice(0, PRUNE_TOKEN_KEEP);
  try { writeJson(pruneTokenFile(), { v: 1, files: Object.fromEntries(keep), dirs: Object.fromEntries(pruneSubDirs()) }); pruneTokenCache.dirty = false; } catch {}
}
export function pruneTokens(file) {
  let st;
  try { st = fs.statSync(file); } catch { return null; }
  if (!st.isFile()) return null;
  const m = pruneTokenMap(), c = m.get(file);
  if (c && c.size === st.size && c.mtime === st.mtimeMs && c.ino === st.ino) { c.used = Date.now(); return c.r; }
  // grown since by no more than one read, its last-read bytes unchanged: on from there (one cut short and rewritten: fresh)
  const on = c && c.ino === st.ino && st.size > c.size && st.size - c.end <= PRUNE_TAIL_BYTES && c.mark === pruneTokenMark(file, c.end);
  const got = pruneTokensRead(file, st.size, on ? { r: { ...c.r }, ids: c.ids ?? [], end: c.end } : null);
  if (!got) return null;
  m.set(file, { size: st.size, mtime: st.mtimeMs, ino: st.ino, end: got.end, mark: pruneTokenMark(file, got.end), r: got.r, ids: got.ids, used: Date.now() });
  pruneTokenCache.dirty = true;
  return got.r;
}
// The hash of the 256 bytes before end (where a read stopped): null when they can't be read
export function pruneTokenMark(file, end) {
  let fd;
  try { fd = fs.openSync(file, 'r'); const len = Math.min(256, end), buf = Buffer.alloc(len); return fs.readSync(fd, buf, 0, len, end - len) === len ? crypto.createHash('sha1').update(buf).digest('hex') : null; }
  catch { return null; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
}
// From byte from (a whole read's state, or none: the last 16 MB), up to the last whole line: { r, ids, end }
export function pruneTokensRead(file, size, was) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const start = was ? was.end : Math.max(0, size - PRUNE_TAIL_BYTES);
    const len = size - start;
    const buf = Buffer.alloc(len);
    const got = len ? fs.readSync(fd, buf, 0, len, start) : 0;
    const nl = buf.subarray(0, got).lastIndexOf(10);
    let lines = buf.subarray(0, nl + 1).toString('utf8').split('\n');
    if (!was && start > 0) lines = lines.slice(1);
    const r = was?.r ?? { tokens: 0, new: 0, since_contact: 0, new_since_contact: 0, last_contact_at: null, last_at: null, last_context: 0, partial: start > 0 };
    const seen = new Set(was?.ids ?? []);
    const n = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
    for (const l of lines) {
      if (!l.trim()) continue;
      let o;
      try { o = JSON.parse(l); } catch { continue; }
      if (!isObj(o)) continue;
      if (typeof o.timestamp === 'string') r.last_at = o.timestamp;
      if (pruneContact(o)) { r.last_contact_at = typeof o.timestamp === 'string' ? o.timestamp : r.last_contact_at; r.since_contact = 0; r.new_since_contact = 0; continue; }
      const u = o.type === 'assistant' ? o.message?.usage : null;
      if (!isObj(u)) continue;
      // the context its last turn carried: what each next turn reads again
      r.last_context = n(u.input_tokens) + n(u.cache_read_input_tokens) + n(u.cache_creation_input_tokens);
      const id = o.message?.id;
      if (id) { if (seen.has(id)) continue; seen.add(id); }
      const fresh = n(u.input_tokens) + n(u.output_tokens) + n(u.cache_creation_input_tokens);
      const all = fresh + n(u.cache_read_input_tokens);
      r.tokens += all; r.new += fresh; r.since_contact += all; r.new_since_contact += fresh;
    }
    // a message's repeated lines come together: the last ids are enough to go on from
    return { r, ids: [...seen].slice(-200), end: start + nl + 1 };
  } catch { return null; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
}
export const pruneProjectsDir = () => path.join(os.homedir(), '.claude', 'projects');
// The transcript an agent process writes: by the session id its command names, else the newest one
// in its folder's key begun after it started; null for none.
export function pruneTranscriptOf(p, taken) {
  const k = p.cwd ? claudeScratchKey(p.cwd) : null;
  if (!k) return null;
  const dir = path.join(pruneProjectsDir(), k);
  const i = p.args.findIndex((a) => a === '--resume' || a === '-r' || a === '--session-id');
  const id = i >= 0 && /^[\w-]{8,80}$/.test(p.args[i + 1] ?? '') ? p.args[i + 1] : null;
  if (id && fs.existsSync(path.join(dir, `${id}.jsonl`))) return path.join(dir, `${id}.jsonl`);
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.jsonl')); } catch { return null; }
  const files = names.map((n) => ({ f: path.join(dir, n), m: fs.statSync(path.join(dir, n), { throwIfNoEntry: false })?.mtimeMs ?? 0 }))
    .filter((x) => !taken.has(x.f) && (p.started_ms === null || x.m >= p.started_ms - 60000)).sort((a, b) => b.m - a.m);
  return files[0]?.f ?? null;
}
export const pruneTokenWords = (t) => (t ? `${(t.new_since_contact / 1e6).toFixed(2)}M new tokens (${(t.since_contact / 1e6).toFixed(2)}M with cache reads) since its last word from a parent${t.last_contact_at ? ` at ${t.last_contact_at.slice(0, 16)}Z` : ' (none in its transcript)'}${t.partial ? ', from its last 16 MB' : ''}` : 'its transcript unread');
// worktree facts for one root: its kit's tickets (status --json, its own rules), and git's own answers
export function pruneWorktrees(x, root) {
  x.memo ??= {};
  x.memo.wt ??= new Map();
  if (!x.memo.wt.has(root)) x.memo.wt.set(root, pruneWorktreesRead(x, root));
  return x.memo.wt.get(root);
}
export function pruneWorktreesRead(x, root) {
  const dir = path.join(root, '.worktrees');
  let names = [];
  try { names = fs.readdirSync(dir).sort(); } catch { return []; }
  // its kit's status, given five minutes (a busy box's status can take more than one), and in the daily
  // run, which is nice and at idle IO, forty; its answer can be many megabytes
  const limit = pruneK('STATUS_MS', x.deep ? 2400000 : 300000), t0 = Date.now();
  let status = null;
  try { status = JSON.parse(projectKit(root, ['status', '--json'], { timeout: limit, maxBuffer: 1024 ** 3 }) ?? 'null'); } catch {}
  const late = !status && Date.now() - t0 >= limit;
  const tickets = new Map((Array.isArray(status?.tickets) ? status.tickets : []).filter((t) => isObj(t) && typeof t.id === 'string').map((t) => [t.id, t]));
  ((x.memo ??= {}).tk ??= new Map()).set(root, { tickets, names, read: !!status, late, why: late ? `didn't answer in ${pruneAge(Math.round(limit / 1000))}` : 'failed' });
  // no status: nothing here can be judged finished, so one finding for the root says so (worktree-unread)
  if (!status) return [];
  const out = [];
  // a live ticket's worktree is no finding: git is asked only about the rest (it is the slow part)
  for (const name of names.filter((n) => !(tickets.has(n) && !pruneFinished(tickets.get(n))))) {
    // the tick's temp sweep and tidy keep their own (tmp-…, chores, plans, reviews, records), and the
    // responder's and thread sessions' are theirs
    if (/^(tmp-|chore-|plan-|review-|records-|session-)/.test(name) || name === RESPONDER_NAME) continue;
    const wt = path.join(dir, name);
    const st = fs.lstatSync(wt, { throwIfNoEntry: false });
    if (!st?.isDirectory() || st.isSymbolicLink()) continue;
    const g = (args) => { const r = spawnSync('git', ['-C', wt, ...args], { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] }); return r.status === 0 ? r.stdout.trim() : null; };
    const top = g(['rev-parse', '--show-toplevel']);
    const isWorktree = top !== null && realPath(top) === realPath(wt) && fs.statSync(path.join(wt, '.git'), { throwIfNoEntry: false })?.isFile();
    const common = isWorktree ? g(['rev-parse', '--path-format=absolute', '--git-common-dir']) : null;
    const locked = common ? fs.existsSync(path.join(g(['rev-parse', '--path-format=absolute', '--git-dir']) ?? '/nonexistent', 'locked')) : false;
    const dirty = isWorktree ? g(['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all', '--ignore-submodules=none']) : null;
    const unpushedN = isWorktree ? g(['rev-list', '--count', 'HEAD', '--not', '--remotes=origin']) : null;
    out.push({ name, wt, status: status ? 'read' : 'unread', ticket: tickets.get(name) ?? null, isWorktree, locked, dirty, unpushed: unpushedN === null ? null : Number(unpushedN) || 0, age_s: Math.round((x.now - pruneNewest(wt, 1)) / 1000) });
  }
  return out;
}
export const pruneFinished = (t) => !!t && (!!t.merge_sha || ['merged', 'released', 'superseded'].includes(t.stage) || !!t.done_elsewhere);
export const pruneFinishedWords = (t) => (t.done_elsewhere ? `ticket ${t.id} is done elsewhere` : t.stage === 'superseded' ? `ticket ${t.id} is superseded` : `ticket ${t.id} is merged`);
// a finding: one shape for every class
export const pruneRule = (id) => PRUNE_RULES.find((r) => r.id === id);
export const pruneFinding = (rule, o) => ({ class: rule.id, group: rule.group, safe: !!rule.safe, action: rule.safe ? rule.does : `report to ${o.supervisor ?? 'the operator'}`, ...o });
// the same finding, only reported, and why
export const pruneOnly = (f, why) => ({ ...f, safe: false, action: `report to ${f.supervisor ?? 'the operator'}`, why: `${f.why}${why}` });
// The rules. match(x) gives findings; recheck(f, x) is asked again right before acting (x read anew).
export const PRUNE_RULES = [
  { id: 'worktree-finished', group: 'a', safe: false,
    rule: 'a .worktrees/<id> entry that git lists as a worktree, whose ticket its kit says is merged, superseded or done elsewhere, with nothing uncommitted or untracked, no commit missing from origin, not locked, and no pane or process in it: never removed here, its own supervisor\'s tick tidies it (worker <id> --remove by hand)',
    match: (x) => x.roots.flatMap((root) => pruneWorktrees(x, root).filter((w) => w.isWorktree && pruneFinished(w.ticket) && w.dirty === '' && w.unpushed === 0 && !w.locked && !busyIn(x.busy, [w.wt, realPath(w.wt)]))
      .map((w) => pruneFinding(pruneRule('worktree-finished'), { what: `worktree ${w.name}`, where: w.wt, project: path.basename(root), root, ticket: w.name, age_s: w.age_s, why: `${pruneFinishedWords(w.ticket)}; clean, nothing unpushed, nobody in it: its supervisor's tick tidies it, or worker ${w.name} --remove there`, supervisor: `${path.basename(root)}'s supervisor` }))) },
  { id: 'worktree-held', group: 'b', safe: false,
    rule: 'a finished ticket\'s worktree with uncommitted or untracked files, commits missing from origin, or a lock: its work may be the only copy',
    match: (x) => x.roots.flatMap((root) => pruneWorktrees(x, root).filter((w) => w.isWorktree && pruneFinished(w.ticket) && (w.dirty !== '' || w.unpushed !== 0 || w.locked))
      .map((w) => pruneFinding(pruneRule('worktree-held'), { what: `worktree ${w.name}`, where: w.wt, project: path.basename(root), root, age_s: w.age_s, why: `${pruneFinishedWords(w.ticket)}, but ${[w.dirty === null ? "git can't say what is uncommitted" : w.dirty !== '' && `${w.dirty.split('\n').length} uncommitted or untracked path(s)`, w.unpushed === null ? "git can't say what is unpushed" : w.unpushed && `${w.unpushed} commit(s) not on origin`, w.locked && 'it is locked'].filter(Boolean).join(', ')}: push or land it, then worker ${w.name} --remove`, supervisor: `${path.basename(root)}'s supervisor` }))) },
  { id: 'worktree-busy', group: 'b', safe: false,
    rule: 'a finished, clean, pushed ticket worktree that a pane or a process is still in',
    match: (x) => x.roots.flatMap((root) => pruneWorktrees(x, root).filter((w) => w.isWorktree && pruneFinished(w.ticket) && w.dirty === '' && w.unpushed === 0 && !w.locked && busyIn(x.busy, [w.wt, realPath(w.wt)]))
      .map((w) => pruneFinding(pruneRule('worktree-busy'), { what: `worktree ${w.name}`, where: w.wt, project: path.basename(root), root, age_s: w.age_s, why: `${pruneFinishedWords(w.ticket)} and clean, but a pane or process is still in it: end its session (worker ${w.name} --end), then worker ${w.name} --remove`, supervisor: `${path.basename(root)}'s supervisor` }))) },
  { id: 'worktree-unread', group: 'b', safe: false,
    rule: 'a project\'s .worktrees/ entries, when its kit\'s status --json failed or didn\'t answer in time (5 minutes; 40 in the daily run): not read, so none of them judged',
    match: (x) => x.roots.flatMap((root) => { pruneWorktrees(x, root); const t = x.memo.tk?.get(root); return t?.read === false && t.names.length ? [pruneFinding(pruneRule('worktree-unread'), { what: `${t.names.length} worktrees`, where: path.join(root, '.worktrees'), project: path.basename(root), root, age_s: null, why: `not read: its kit's status --json ${t.why}, so none of them could be judged: ${x.deep ? 'run its status by hand to see why' : t.late ? 'a run by hand gives it 5 minutes and won\'t judge them; the daily run gives it 40' : 'run its status by hand to see why'}`, supervisor: `${path.basename(root)}'s supervisor` })] : []; }) },
  { id: 'worktree-unrecorded', group: 'b', safe: false,
    rule: 'a .worktrees/<name> entry whose name is no ticket in its kit\'s log, or that git does not list as a worktree',
    match: (x) => x.roots.flatMap((root) => [...pruneWorktrees(x, root).filter((w) => !w.isWorktree || !w.ticket)
      .map((w) => pruneFinding(pruneRule('worktree-unrecorded'), { what: `worktree ${w.name}`, where: w.wt, project: path.basename(root), root, age_s: w.age_s, why: !w.isWorktree ? 'not a git worktree: a folder left in .worktrees/' : `no ticket ${w.name} in the log`, supervisor: `${path.basename(root)}'s supervisor` })),
    ]) },
  { id: 'process-orphan', group: 'c', safe: false,
    rule: 'a process of this user, not an agent, tmux or devteam\'s own, in no pane\'s tree, re-parented to pid 1 or a reaper, at least 10 minutes old, whose working folder, executable or a path in its command is under a .worktrees/ entry that is gone, or under a Claude Code session\'s scratch (<tmp>/claude-<uid>/<folder key>/<session>/…) whose folder no live agent works in and whose session no live agent runs; never s/<n> or a loose entry, which name no session',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'process-orphan') },
  { id: 'kit-test-leak', group: 'c', safe: true, does: 'stop it: SIGTERM, then SIGKILL after the grace',
    rule: 'a process the kit\'s own test run started and left: its environment names that run (DEVTEAM_TEST_SHARED_TMP, and TMPDIR=<tmp>/dtr-XXXXXX), the run\'s folder is gone, it works in it or its command names it, it is re-parented to pid 1 or a reaper, in no pane, at least 10 minutes old; a hub, dashboard or other devteam.mjs that test started is one too, as the run it served is over; never an agent, a tmux server, one with an agent under it, or a daemon others share (watchman)',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'kit-test-leak'),
    recheck: (f, x) => pruneProcFindings(x).some((g) => g.class === f.class && g.pid === f.pid && g.start === f.start) },
  { id: 'tool-orphan', group: 'c', safe: false,
    rule: 'the claude binary run as one of its bundled tools (argv0 ugrep, rg: a Grep or Glob call), in no pane\'s tree, re-parented to pid 1 or a reaper, at least 10 minutes old: a search whose session ended, holding nothing anyone reads',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'tool-orphan') },
  { id: 'process-scratch-live', group: 'c', safe: false,
    rule: 'a re-parented process, in no pane, under the scratch folder of an agent or session that is still live (its Bash ended, the server it started did not), or under scratch no session can be matched to (s/<n>, a loose entry): its session may still want it',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'process-scratch-live') },
  { id: 'process-gone-folder', group: 'c', safe: false,
    rule: 'a process whose working folder is a removed .worktrees/ entry and whose parent is still alive',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'process-gone-folder') },
  { id: 'agent-orphan', group: 'd', safe: false,
    rule: 'a claude process (claude, claude -p, an Agent SDK child) in no pane\'s tree, re-parented to pid 1 or a reaper (the session that started it is gone), at least 10 minutes old, whose output goes nowhere anyone reads (/dev/null, a deleted file, or a pipe no other process holds; a socket always counts as read)',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'agent-orphan') },
  { id: 'agent-unattended', group: 'd', safe: false,
    rule: 'a claude process in no pane\'s tree whose parent is alive, running past agent_unattended_minutes or past 2M new tokens since its last word from a parent, or one whose session is gone but whose output goes to a file or a held pipe: never stopped here, someone may still read it',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'agent-unattended') },
  { id: 'agent-long', group: 'd', safe: false,
    rule: 'a claude process started under another agent in a pane (a session\'s claude -p), running past agent_unattended_minutes or past 2M new tokens since its last word from a parent',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'agent-long') },
  { id: 'transcript-unowned', group: 'd', safe: false,
    rule: 'a transcript under ~/.claude/projects written within the last 10 minutes whose folder no live claude process works in, and that no root or worktree on the machine owns: something is spending with no supervisor, worker or planner record',
    match: (x) => pruneTranscriptFindings(x) },
  { id: 'scratch-stale', group: 'e', safe: true, does: 'set it aside for 48 hours (machine prune --restore puts it back), then remove it',
    rule: 'a whole session folder, <tmp>/claude-<uid>/<folder key>/<session id>, of a folder no live agent or process works in, whose session no live agent runs and whose transcript and files are all untouched for 3 days (1 day for a .worktrees/ entry that is gone); nothing inside a live session\'s folder, ever. Or a whole <tmp>/claude-<uid>/s/<12 digits> folder untouched for 3 days that no process is in or names (its command or environment), when a transcript here gives that number (it is made from the session id), and every such session is over for good: not running, silent for 3 days, every folder it worked in gone, and its ticket\'s or plan\'s branch merged, its last commit made after the session began. One that could still be resumed is only reported (scratch-session)',
    match: (x) => pruneGrouped(pruneRule('scratch-stale'), pruneScratchFindings(x), (f) => (f.short ? 'short' : f.why.startsWith('a session of a worktree') ? 'gone' : 'stale'), ({ short, ...f }) => f,
      (k, es) => (k === 'short' ? { what: `${plural(es.length, 'session scratch folder')} of merged work`, where: path.join(x.scratchRoot, 's'), quiet_s: es[0].quiet_s, why: `${PRUNE_SHORT_OVER}; no process is in them or names them` } : { what: `${es.length} session scratch folders ${k === 'gone' ? 'of worktrees that are gone' : `untouched ${PRUNE_SCRATCH_DAYS} days or more`}`, where: x.scratchRoot, quiet_s: es[0].quiet_s, why: k === 'gone' ? 'sessions of worktrees that are gone; no agent or process is in them' : 'no live agent works in them and no process is in them' })),
    recheck: (f, x) => pruneRecheckPaths(pruneScratchFindings(x)) },
  { id: 'checkout-pushed', group: 'e', safe: false,
    rule: 'a git clone in Claude Code\'s scratch (not a live session\'s) or in a repo\'s run/scratchkit-* folder, untouched for 3 days, nobody in it, that git calls clean, with no stash and every commit on a remote-tracking branch. Report only: git\'s answer leaves out ignored files (.env), edits hidden by assume-unchanged, a deinited submodule\'s commits, a stale tracking branch and a repository that borrows this one\'s objects',
    match: (x) => pruneCheckoutFindings(x) },
  { id: 'cache-tool-old', group: 'e', safe: true, does: 'set it aside for 48 hours (machine prune --restore puts it back), then remove it',
    rule: 'an entry of a cache a tool rebuilds on its own (jest\'s <tmp>/jest_rs, tsx\'s <tmp>/tsx-<uid>) untouched for 7 days, nothing using it: entry by entry, never the cache itself',
    match: (x) => pruneToolCacheFindings(x),
    recheck: (f, x) => pruneRecheckPaths(pruneToolCacheFindings(x)) },
  { id: 'temp-stale', group: 'e', safe: false,
    rule: 'an entry directly in the temp folder (not claude-<uid>, not a cache the box keeps, not yarn\'s or a browser\'s by its exact name), owned by this user, untouched for 7 days, with nothing in use in it: nobody can say from its name whose it was',
    match: (x) => pruneTempGroupFindings(x, 'temp-stale') },
  { id: 'log-rotated', group: 'e', safe: true, does: 'set it aside for 48 hours (machine prune --restore puts it back), then remove it',
    rule: 'a log of devteam\'s own turned over (~/.devteam/<name>.log.<n>), a day old or more; one in a repo\'s docs/devteam/run/ is only reported',
    match: (x) => pruneLogFindings(x),
    recheck: (f, x) => pruneLogFindings(x).some((g) => g.safe && g.where === f.where) },
  { id: 'cache', group: 'e', safe: false,
    rule: 'a package or build cache of 1 GB or more in the home folder (npm, yarn, pnpm, pip, bun, go, cargo, gradle, playwright, puppeteer, node-gyp, turbo): regenerable, but an install running now may read it',
    match: (x) => pruneCacheFindings(x) },
  { id: 'process-heavy', group: 'f', safe: false,
    rule: 'a process of this user using 2 GB or more, or a core or more over the sample, that no rule above claims (a daemon that grew, a build that spins)',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'process-heavy') },
  { id: 'tree-heavy', group: 'f', safe: false,
    rule: 'the processes working in one root or worktree together using 8 GB or more, or 3 cores or more over the sample',
    match: (x) => pruneTreeFindings(x) },
  { id: 'deleted-open', group: 'f', safe: false,
    rule: 'a process holding 100 MB or more of files that were deleted: the disk comes back only when it closes them or ends',
    match: (x) => pruneDeletedFindings(x) },
  // the classes below come from the box survey of 2026-12-12: each names the aberration it was written for
  { id: 'worktree-idle', group: 'b', safe: false,
    rule: 'a .worktrees/ entry whose ticket is not finished (or that no ticket names), with no pane, process, command, socket or open file in it and nothing in it touched for 3 days',
    match: (x) => pruneWorktreeIdleFindings(x) },
  { id: 'worktree-elsewhere', group: 'b', safe: false,
    rule: 'a git worktree of a root that is not a .worktrees/ entry (a review copy in run/, a scratchpad, one nested in another), or one git lists whose folder is gone',
    match: (x) => pruneGitFindings(x, 'worktree-elsewhere') },
  { id: 'scratch-checkout', group: 'b', safe: false,
    rule: 'session scratch untouched for 3 days with a git checkout or worktree inside: its work may be the only copy',
    match: (x) => pruneScratchDeepFindings(x).filter((f) => f.class === 'scratch-checkout') },
  { id: 'spring-orphan', group: 'c', safe: false,
    rule: 'a Rails spring server or app (its title spring server or spring app) in no pane\'s tree whose working folder or worktree is gone',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'spring-orphan') },
  { id: 'spring-idle', group: 'c', safe: false,
    rule: 'a spring server re-parented to pid 1, in no pane\'s tree, older than 6 hours: its checkout may still want it',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'spring-idle') },
  { id: 'follower-orphan', group: 'c', safe: false,
    rule: 'a tail -f (or -F, --follow) re-parented to pid 1, in no pane\'s tree, older than an hour, whose output goes nowhere anyone reads (/dev/null, a deleted file, or a pipe no other process holds)',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'follower-orphan') },
  { id: 'tmux-leak', group: 'c', safe: true, does: 'kill that tmux server (tmux -S <socket> kill-server), then SIGTERM if it stays',
    rule: 'a tmux server of the kit\'s own tests: its socket is where only they make one (<tmp>/dtr-XXXXXX/dt-tmux-*/tmux-<uid>/, or <tmp>/dt-tmux-*/…), re-parented to pid 1, older than 2 hours, with no client attached, no agent under it, every process under it working in that run\'s folder, and no other process naming it, working there or started by that run; any other server like it is only reported',
    match: (x) => pruneTmuxFindings(x),
    recheck: (f, x) => pruneTmuxFindings(x).some((g) => g.safe && g.pid === f.pid && g.start === f.start) },
  { id: 'port-orphan', group: 'c', safe: false,
    rule: 'a process listening on a TCP port (not the hub, a dashboard, postgres, ttyd, an agent or devteam\'s own) in no pane\'s tree, its parent gone (re-parented to pid 1 or a reaper), whose working folder is gone, with no connection open to it, read twice',
    match: (x) => prunePortFindings(x).filter((f) => f.class === 'port-orphan') },
  { id: 'port-stray', group: 'c', safe: false,
    rule: 'a listener in no pane\'s tree bound to every interface, or re-parented and older than an hour',
    match: (x) => prunePortFindings(x).filter((f) => f.class === 'port-stray') },
  { id: 'zombie-old', group: 'c', safe: false,
    rule: 'a zombie process older than 10 minutes: its parent never reaped it, and the fix is the parent',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'zombie-old') },
  { id: 'test-long', group: 'c', safe: false,
    rule: 'a test run (rails test, rspec, jest, vitest, mocha, playwright test, node --test) running over an hour or past 30 CPU minutes: never stopped here, it may be a slow full suite',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'test-long') },
  { id: 'pane-gone-folder', group: 'c', safe: false,
    rule: 'a process in a pane\'s tree, over an hour old, whose working folder or worktree is gone (a loop left running from a removed worktree)',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'pane-gone-folder') },
  { id: 'sensor-stale', group: 'c', safe: false,
    rule: 'a devteam.mjs sensor stream re-parented to pid 1 whose run/sensors/<name>/stream.alive has not been touched in 5 minutes',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'sensor-stale') },
  { id: 'db-cluster-stray', group: 'c', safe: false,
    rule: 'a postgres server whose data folder (-D) is under the temp folder, in no pane\'s tree: a test\'s throwaway cluster left running',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'db-cluster-stray') },
  { id: 'watchman-root', group: 'c', safe: true, does: 'drop that watch (watchman --no-spawn watch-del <root>)',
    rule: 'a root a running watchman watches (read from its state file: the watchman command would start a daemon) whose folder is gone; one still there under the temp folder is only reported',
    match: (x) => pruneWatchmanFindings(x),
    recheck: (f, x) => pruneWatchmanFindings(x).some((g) => g.safe && g.where === f.where) },
  { id: 'watchman-repo', group: 'c', safe: false,
    rule: 'a whole repo (a .git, or .worktrees/) that a running watchman watches, read from its state file',
    match: (x) => pruneWatchmanFindings(x, 'watchman-repo') },
  { id: 'subagent-unattended', group: 'd', safe: false,
    rule: 'an in-process subagent\'s transcript (<session>/subagents/*.jsonl) written in the last 10 minutes while its parent session\'s transcript is gone or silent past agent_unattended_minutes, or with 2M new tokens since its parent last wrote to it, whatever the parent is doing: report only, never stopped',
    match: (x) => pruneSubagentFindings(x) },
  { id: 'agent-idle', group: 'd', safe: false,
    rule: 'a claude agent in a pane whose transcript has not been written for 6 hours: input to the stall logic, never stopped here',
    match: (x) => pruneProcFindings(x).filter((f) => f.class === 'agent-idle') },
  { id: 'pane-unknown', group: 'd', safe: false,
    rule: 'a claude agent in a pane whose window name no kit launcher gives (operator, sup-*, responder, session-t-*, <lane>-<n>-*, chore-*, …)',
    match: (x) => prunePaneFindings(x, 'pane-unknown') },
  { id: 'transcript-big', group: 'd', safe: false,
    rule: 'a transcript of 500 MB or more, or one growing 30 MB an hour or more since the last prune, or a live agent whose last turn carried 250k tokens or more of context',
    match: (x) => pruneTranscriptBigFindings(x) },
  { id: 'transcript-orphan', group: 'e', safe: false,
    rule: 'a ~/.claude/projects folder whose working folder no longer exists (matched forward, from the folders that do), untouched for 7 days',
    match: (x) => pruneTranscriptOrphanFindings(x) },
  { id: 'claude-litter', group: 'e', safe: false,
    rule: '~/.claude/sessions/<pid>.json whose process is gone, and ~/.claude.json.tmp.* over an hour old: ~/.claude is never touched here',
    match: (x) => pruneClaudeLitterFindings(x) },
  { id: 'scratch-session', group: 'e', safe: false,
    rule: 'in <tmp>/claude-<uid>/, untouched for 3 days with nothing in use in it, but no whole dead session: an s/<n> folder whose session could be resumed or isn\'t known, a loose entry, an old session of a folder a live agent works in, or something inside a live session\'s own scratch',
    match: (x) => pruneScratchDeepFindings(x).filter((f) => f.class === 'scratch-session') },
  { id: 'temp-ephemeral', group: 'e', safe: true, does: 'set it aside for 48 hours (machine prune --restore puts it back), then remove it',
    rule: 'a folder yarn made for one run in the temp folder (yarn--<time>-<random>), untouched for a day, nothing in use in it',
    match: (x) => pruneTempGroupFindings(x, 'temp-ephemeral'),
    recheck: (f, x) => pruneRecheckPaths(pruneTempGroupFindings(x, 'temp-ephemeral')) },
  { id: 'browser-profile-stale', group: 'e', safe: true, does: 'set it aside for 48 hours (machine prune --restore puts it back), then remove it',
    rule: 'a browser profile a test left, by the exact name its tool gives it (org.chromium.Chromium.*, com.google.Chrome.*, puppeteer_dev_chrome_profile-*, playwright-artifacts-*, playwright_chromiumdev_profile-*, each with 6 random characters, in temp; scoped_dir* in ~/.cache/chromium-headless), untouched for a day, no browser running from it',
    match: (x) => pruneTempGroupFindings(x, 'browser-profile-stale'),
    recheck: (f, x) => pruneRecheckPaths(pruneTempGroupFindings(x, 'browser-profile-stale')) },
  { id: 'temp-cache', group: 'e', safe: false,
    rule: 'a cache the box keeps in temp (node-compile-cache, jest_rs, devteam-kit-compile-cache) grown to 1 GB or more: nothing caps it',
    match: (x) => pruneTempMoreFindings(x, 'temp-cache') },
  { id: 'temp-inodes', group: 'e', safe: false,
    rule: 'a temp entry, or a folder directly in one, holding 100k entries or more (tsx\'s cache, a leaking test): an inode and walking problem more than a bytes one',
    match: (x) => pruneTempMoreFindings(x, 'temp-inodes') },
  { id: 'temp-dupe', group: 'e', safe: false,
    rule: 'the same file of 100 MB or more (its name and size) in two temp entries or more: a download repeated each run',
    match: (x) => pruneTempMoreFindings(x, 'temp-dupe') },
  { id: 'cache-gh-logs', group: 'e', safe: true, does: 'set it aside for 48 hours (machine prune --restore puts it back), then remove it',
    rule: 'gh\'s run log zips (~/.cache/gh/run-log-*.zip) untouched for 3 days: gh never evicts them, and gh run view --log fetches one again',
    match: (x) => pruneHomeCacheFindings(x, 'cache-gh-logs'),
    recheck: (f, x) => pruneRecheckPaths(pruneHomeCacheFindings(x, 'cache-gh-logs')) },
  { id: 'cache-npx', group: 'e', safe: true, does: 'set it aside for 48 hours (machine prune --restore puts it back), then remove it',
    rule: 'an npx install (~/.npm/_npx/<16 hex digits>) untouched for 14 days that nothing runs from: npx installs it again',
    match: (x) => pruneHomeCacheFindings(x, 'cache-npx'),
    recheck: (f, x) => pruneRecheckPaths(pruneHomeCacheFindings(x, 'cache-npx')) },
  { id: 'cache-agent-tools', group: 'e', safe: false,
    rule: 'a folder in ~/.cache named like a ticket (<word>-<n>…) or *-tools, untouched for 7 days: an agent\'s one-off tools, not a tool\'s cache',
    match: (x) => pruneHomeLeftFindings(x, 'cache-agent-tools') },
  { id: 'toolchain-unused', group: 'e', safe: false,
    rule: 'a mise install no .tool-versions, mise.toml, .nvmrc, .node-version, .ruby-version or global config here pins and nothing runs from; a playwright browser revision no playwright-core here asks for',
    match: (x) => pruneToolchainFindings(x) },
  { id: 'devteam-litter', group: 'e', safe: true, does: 'set it aside for 48 hours (machine prune --restore puts it back), then remove it',
    rule: 'a test hub\'s ~/.devteam/repos-<port> or status-last-<port> (port 20000 or more, not this hub\'s) that nothing listens on, untouched for a day',
    match: (x) => pruneDevteamLitterFindings(x),
    recheck: (f, x) => pruneRecheckPaths(pruneDevteamLitterFindings(x)) },
  { id: 'backup-old', group: 'e', safe: false,
    rule: 'a backup of 100 MB or more in ~/backups untouched for 7 days: the owner\'s to keep or drop',
    match: (x) => pruneHomeLeftFindings(x, 'backup-old') },
  { id: 'build-idle', group: 'e', safe: false,
    rule: 'node_modules, .next, dist, build, coverage, tmp, .turbo, storybook-static, playwright-report or test-results in an idle or held worktree (one that must stay)',
    match: (x) => pruneBuildIdleFindings(x) },
  { id: 'run-scratch', group: 'e', safe: false,
    rule: 'a review or scratch copy in a root\'s docs/devteam/run/ (scratch*, rv*, rp-*, fr-*, release-prep-*, art<n>, review*, reviews/*) untouched for 3 days, nothing in use in it, no live ticket\'s number in its name, no .keep, no worktree inside: under a root, so only reported',
    match: (x) => pruneRunScratchFindings(x) },
  { id: 'db-test-orphan', group: 'e', safe: false,
    rule: 'a postgres database named *_test_* with a ticket number in it, nothing connected, 2 days old (when postgres says), whose ticket has no worktree here: databases are never touched here',
    match: (x) => prunePgFindings(x, 'db-test-orphan') },
  { id: 'log-runaway', group: 'f', safe: false,
    rule: 'a log of 100 MB or more, or one growing 10 MB an hour or more since the last prune (~/.box, ~/.pg, ~/.devteam, a root\'s run/ and log/, each worktree\'s log/)',
    match: (x) => pruneLogBigFindings(x) },
  { id: 'db-idle-transaction', group: 'f', safe: false,
    rule: 'a postgres session idle inside a transaction for 10 minutes or more',
    match: (x) => prunePgFindings(x, 'db-idle-transaction') },
  { id: 'pidfile-stale', group: 'f', safe: false,
    rule: 'a *.pid file in a root\'s docs/devteam/run/ (3 levels down) whose process is gone',
    match: (x) => pruneGitFindings(x, 'pidfile-stale') },
  { id: 'git-lock-stale', group: 'f', safe: false,
    rule: 'a git lock (index.lock, HEAD.lock, shallow.lock, packed-refs.lock, config.lock, gc.pid) over an hour old with no git running in that root',
    match: (x) => pruneGitFindings(x, 'git-lock-stale') },
  { id: 'git-bloat', group: 'f', safe: false,
    rule: 'a root with 200 MB or more of loose objects, or more than 30 packs',
    match: (x) => pruneGitFindings(x, 'git-bloat') },
  { id: 'core-dump', group: 'f', safe: false,
    rule: 'a core or core.<n> file in a root or a worktree',
    match: (x) => pruneGitFindings(x, 'core-dump') },
  { id: 'binary-foreign', group: 'f', safe: false,
    rule: 'native packages in node_modules built for the other libc (musl on a glibc machine): never loaded, one copy a worktree',
    match: (x) => pruneGitFindings(x, 'binary-foreign') },
  { id: 'temp-leak', group: 'f', safe: false,
    rule: '50 or more temp entries of one name pattern made in the last hour: a test or tool leaking one a run',
    match: (x) => pruneTempMoreFindings(x, 'temp-leak') },
  { id: 'kit-poll', group: 'f', safe: false,
    rule: 'more devteam.mjs processes of one subcommand in one project at once than it needs (wait over 3, dashboard-data over 1, any other over 6)',
    match: (x) => pruneKitPollFindings(x) },
  { id: 'daemon-duplicate', group: 'f', safe: false,
    rule: 'more than one watchman daemon',
    match: (x) => { const wm = [...(x.procs?.values() ?? [])].filter((p) => p.comm === 'watchman' && !x.mine.has(p.pid)); return wm.length > 1 ? [pruneFinding(pruneRule('daemon-duplicate'), { what: `${wm.length} watchman daemons`, where: wm.map((p) => p.pid).join(', '), rss: wm.reduce((n, p) => n + p.rss, 0), age_s: null, why: 'each crawls and watches on its own' })] : []; } },
  { id: 'inotify-pressure', group: 'f', safe: false,
    rule: 'a process holding 100k inotify watches or more, or this user\'s watches over 70% of max_user_watches',
    match: (x) => pruneInotifyFindings(x) },
  { id: 'pane-history', group: 'f', safe: false,
    rule: 'a pane with 40k lines of scrollback or more, or the tmux server over 500 MB resident',
    match: (x) => prunePaneFindings(x, 'pane-history') },
  { id: 'box-pressure', group: 'f', safe: false,
    rule: 'tasks waiting for CPU half of the last minute or more, the box\'s CPU limit throttling half its periods or more, or tasks waiting for memory 10% or more: names the trees using the most CPU',
    match: (x) => pruneFactFindings(x, 'box-pressure') },
  { id: 'operator-scratch', group: 'e', safe: false,
    rule: 'a *-tmp worktree or a .scratch folder in ~/operator/wt untouched for 7 days: the operator\'s own, reported only',
    match: (x) => pruneOperatorScratchFindings(x) },
  { id: 'disk-pressure', group: 'f', safe: false,
    rule: 'the home folder\'s disk under 25 GB or 10% free, its inodes 80% used or more, or its free space 10 GB lower than at the last prune',
    match: (x) => pruneFactFindings(x, 'disk-pressure') },
];
// Every process finding, read once a context: c, d and the heavy processes.
// a test run's words: the runner and the test files it names, wherever in the command they are
export function pruneTestName(args) {
  const words = args.join(' ').split(/\s+/), runner = /[^\s/]*(?:rails test|rake test|rspec|jest|vitest|mocha|playwright test|node --test|test\/run\.mjs)/.exec(args.join(' '))?.[0] ?? words[0];
  const tests = words.filter((w) => !w.startsWith('-') && /(^|[/._-])(test|tests|spec|specs)([/._-]|$)/i.test(w) && /[/.]/.test(w) && !/node_modules|\.bin\/|(^|\/)test\/run\.mjs$/.test(w));
  return pruneShort(tests.length ? `${runner} of ${tests.slice(0, 3).join(', ')}${tests.length > 3 ? ` and ${tests.length - 3} more` : ''}` : `${words.slice(0, 6).join(' ')} (no test file named: the whole suite?)`).slice(0, 180);
}
export function pruneProcFindings(x) {
  if (x.memo?.procs) return x.memo.procs;
  x.memo ??= {};
  const found = [];
  const taken = new Set();
  const tokensMemo = new Map();
  const rule = (id) => PRUNE_RULES.find((r) => r.id === id);
  for (const p of x.procs?.values() ?? []) {
    if (x.mine.has(p.pid) || p.pid === 1) continue;
    if (p.age_s === null || p.age_s < x.knob.minAge) continue;
    const re = x.reparented(p), pane = x.inPane(p.pid);
    const paths = [p.cwd, p.exe, ...p.args.filter((a) => a.startsWith('/'))].filter(Boolean);
    const place = x.placeOf(p.cwd);
    const base = { what: `${p.comm} (pid ${p.pid})`, where: p.cwd ?? '?', pid: p.pid, ...(re ? {} : { ppid: p.ppid }), start: p.start, rss: p.rss, cores: p.cores, age_s: p.age_s, project: place?.project, root: place?.root };
    if (p.state === 'Z') {
      const par = x.all.get(p.ppid);
      found.push(pruneFinding(rule('zombie-old'), { ...base, why: `a zombie for ${pruneAge(p.age_s)}: its parent ${par?.comm ?? '?'} (pid ${p.ppid}${par?.args?.length ? `: ${pruneShort(par.args.slice(0, 3).join(' '))}` : ''}) never reaped it; the fix is the parent`, supervisor: x.supervisorOf(x.placeOf(par?.cwd) ?? place) }));
      continue;
    }
    const run = re && !pane ? pruneTestRun(p) : null;
    if (run && !fs.existsSync(run) && !['agent', 'tmux', 'claude-tool', 'claude-other'].includes(p.kind) && !PRUNE_DAEMON_STOP[p.comm] && !PRUNE_KEEP_COMMS.has(p.comm) && [p.cwd, ...p.args].some((a) => a && (within(run, a) || a.includes(`${run}/`))) && ![p, ...pruneTree(x, p.pid)].some(pruneIsAgent)) {
      found.push(pruneFinding(rule('kit-test-leak'), { ...base, why: `the kit's test run ${run} started it (its environment says so), that run's folder is gone, its parent ended and it is in no pane` }));
      continue;
    }
    if (p.kind === 'own') {
      // a sensor stream is a detached kit daemon: healthy while its heartbeat file is fresh
      const i = p.args.indexOf('stream');
      if (i > 0 && p.args[i - 1] === 'sensor' && re && /^[\w.-]+$/.test(p.args[i + 1] ?? '')) {
        const beat = place?.root ? path.join(place.root, 'docs', 'devteam', 'run', 'sensors', p.args[i + 1], 'stream.alive') : null;
        const m = beat ? fs.statSync(beat, { throwIfNoEntry: false })?.mtimeMs : undefined;
        if (!m || x.now - m > 300000) found.push(pruneFinding(rule('sensor-stale'), { ...base, why: `sensor stream ${p.args[i + 1]} runs with no fresh heartbeat (${beat ? (m ? `${pruneAge(Math.round((x.now - m) / 1000))} old` : 'none') : 'no root'}): it streams to nobody`, supervisor: x.supervisorOf(place) }));
      }
      continue;
    }
    if (p.kind === 'tmux' || p.kind === 'claude-other') continue;
    if (PRUNE_KEEP_COMMS.has(p.comm)) {
      const di = p.args.indexOf('-D');
      const data = di >= 0 ? p.args[di + 1] : null;
      if (p.comm === 'postgres' && x.all.get(p.ppid)?.comm !== 'postgres' && !pane && data && pruneTemps().some((t) => within(t, path.resolve(p.cwd ?? '/', data)))) found.push(pruneFinding(rule('db-cluster-stray'), { ...base, why: `a postgres cluster in ${data}, under the temp folder, in no pane: a test's throwaway server left running`, supervisor: x.supervisorOf(place) }));
      continue;
    }
    if (p.kind === 'agent') {
      // its transcript is read only for a run that asks about agents (never for the 10-minute pass)
      if (x.asked && ![...x.asked].some((c) => c.startsWith('agent-'))) continue;
      const tf = pruneTranscriptOf(p, taken);
      if (tf) taken.add(tf);
      const t = tf ? (tokensMemo.has(tf) ? tokensMemo.get(tf) : tokensMemo.set(tf, pruneTokens(tf)).get(tf)) : null;
      const over = p.age_s > x.budgetMin * 60 || (t && t.new_since_contact > PRUNE_TOKEN_BUDGET);
      const extra = { transcript: tf, tokens: t, command: pruneShort(p.args.slice(0, 3).join(' ')) };
      const parent = x.all.get(p.ppid);
      if (!pane && re && !pruneNoReader(x, p, false)) found.push(pruneFinding(rule('agent-unattended'), { ...base, ...extra, why: `its session is gone and it is in no pane, but its output goes to ${pruneOut(p)}, which someone may read (nohup claude -p > file); ${pruneTokenWords(t)}: ask whoever started it`, supervisor: x.supervisorOf(place) }));
      else if (!pane && re) found.push(pruneFinding(rule('agent-orphan'), { ...base, ...extra, why: `its session is gone (parent pid ${p.ppid}, ${parent?.comm ?? '?'}) and it is in no pane, so nothing reads what it returns; ${pruneTokenWords(t)}`, supervisor: x.supervisorOf(place) }));
      else if (!pane && over) found.push(pruneFinding(rule('agent-unattended'), { ...base, ...extra, why: `in no pane, its parent ${parent?.comm ?? '?'} (pid ${p.ppid}) alive; running ${pruneAge(p.age_s)} (budget ${x.budgetMin}m); ${pruneTokenWords(t)}: ask whoever started it whether it is still wanted`, supervisor: x.supervisorOf(place) }));
      else if (pane && over && x.ancestors(p.pid).some((a) => x.all.get(a)?.kind === 'agent')) found.push(pruneFinding(rule('agent-long'), { ...base, ...extra, why: `started under another agent's session, running ${pruneAge(p.age_s)} (budget ${x.budgetMin}m); ${pruneTokenWords(t)}`, supervisor: x.supervisorOf(place) }));
      else if (pane && tf) {
        const m = fs.statSync(tf, { throwIfNoEntry: false })?.mtimeMs;
        if (m && x.now - m > pruneK('IDLE_S', 21600) * 1000) found.push(pruneFinding(rule('agent-idle'), { ...base, ...extra, why: `in a pane, its transcript untouched for ${pruneAge(Math.round((x.now - m) / 1000))}: waiting on nobody, or stuck; the supervisor's stall check decides`, supervisor: x.supervisorOf(place) }));
      }
      continue;
    }
    const goneWt = paths.find((q) => { const pl = x.placeOf(q); return pl?.worktree && !fs.existsSync(pl.dir); }) ?? (p.cwd_gone && x.placeOf(p.cwd)?.worktree ? p.cwd : null);
    // a session's scratch is <root>/<folder key>/<session id>/…: owned, and live while an agent works
    // in that folder or runs that session. s/<n> and loose entries name no session: never owned, so
    // never an orphan (only reported)
    const sp = paths.find((q) => x.scratchKeyOf(q));
    const key = sp ? x.scratchKeyOf(sp) : null;
    const owned = !!key && key.startsWith('-');
    const sess = owned ? path.relative(path.join(x.scratchRoot, key), sp).split(path.sep)[0] : null;
    const keyLive = !!key && (!owned || x.liveKeys.has(key) || (!!sess && x.sessions.has(sess)));
    // spring daemonizes per checkout and outlives the worktree
    if (/^spring (server|app)\b/.test(p.args[0] ?? '')) {
      if (!pane && (p.cwd_gone || goneWt)) { found.push(pruneFinding(rule('spring-orphan'), { ...base, why: `${pruneShort(p.args[0])}: its checkout ${goneWt ?? p.cwd} is gone`, supervisor: x.supervisorOf(x.placeOf(goneWt ?? p.cwd)) })); continue; }
      if (re && !pane && p.age_s > pruneK('SPRING_S', 21600)) { found.push(pruneFinding(rule('spring-idle'), { ...base, why: `${pruneShort(p.args[0])}, ${pruneGb(p.rss)} resident, re-parented for ${pruneAge(p.age_s)}: bin/spring stop in its checkout if no rails runs there (DISABLE_SPRING=1 in workers' env stops this)`, supervisor: x.supervisorOf(place) })); continue; }
    }
    if (p.kind === 'claude-tool' && re && !pane) { found.push(pruneFinding(rule('tool-orphan'), { ...base, why: `Claude Code's bundled ${base.what.split(' ')[0]} run as ${pruneShort(path.basename(p.args[0] ?? '?'))}, left running ${pruneAge(p.age_s)} after the session that started it ended`, supervisor: x.supervisorOf(place) })); continue; }
    if (re && !pane && goneWt) { found.push(pruneFinding(rule('process-orphan'), { ...base, why: `its parent ended and it runs from ${goneWt}, a worktree that is gone`, supervisor: x.supervisorOf(x.placeOf(goneWt)) })); continue; }
    if (re && !pane && owned && !keyLive) { found.push(pruneFinding(rule('process-orphan'), { ...base, why: `its parent ended and it runs under the session scratch ${path.join(x.scratchRoot, key)}, whose agent is gone`, supervisor: x.supervisorOf(place) })); continue; }
    if (p.comm === 'tail' && p.args.some((a) => /^(-[a-zA-Z]*[fF]|--follow)/.test(a)) && re && !pane && p.age_s > pruneK('FOLLOW_S', 3600) && pruneNoReader(x, p)) { found.push(pruneFinding(rule('follower-orphan'), { ...base, why: `${pruneShort(p.args.join(' '))}: following for ${pruneAge(p.age_s)} after its parent ended, its output read by nobody`, supervisor: x.supervisorOf(place) })); continue; }
    // the test itself, not a shell that wraps it (whose words name it too)
    if (PRUNE_TEST_RE.test(p.args.join(' ')) && ![...(x.all?.values() ?? [])].some((q) => q.ppid === p.pid && PRUNE_TEST_RE.test(q.args.join(' '))) && (p.age_s > pruneK('TEST_S', 3600) || p.cpu_s > pruneK('TEST_CPU_S', 1800))) { found.push(pruneFinding(rule('test-long'), { ...base, why: `${pruneTestName(p.args)}: running ${pruneAge(p.age_s)}, ${Math.round(p.cpu_s / 60)} CPU minutes, ${pruneGb(p.rss)} resident${pane ? '' : ', in no pane'}: ask its worker whether it is stuck`, supervisor: x.supervisorOf(place) })); continue; }
    if (re && !pane && key && keyLive) { const kp = pruneKeyPlace(x, key); found.push(pruneFinding(rule('process-scratch-live'), { ...base, project: kp.project ?? base.project, root: kp.root ?? base.root, scratch_key: key, why: `its parent ended; it runs under ${path.join(x.scratchRoot, key)}, ${!owned ? 'scratch no session can be matched to (s/<n> or a loose entry), so it may be a live session\'s' : x.liveKeys.has(key) ? `the scratch of a live agent (${x.liveKeys.get(key).map((a) => `pid ${a.pid}`).join(', ')})` : `the scratch of session ${sess}, still running`}, for ${pruneAge(p.age_s)}: stop it if that session no longer needs it`, supervisor: kp.supervisor })); continue; }
    if (pane && (p.cwd_gone || goneWt) && p.age_s > pruneK('GONE_PANE_S', 3600)) { found.push(pruneFinding(rule('pane-gone-folder'), { ...base, why: `in a pane's tree, working in ${goneWt ?? p.cwd}, which is gone, for ${pruneAge(p.age_s)}: a loop left from a removed worktree?`, supervisor: x.supervisorOf(x.placeOf(goneWt ?? p.cwd)) })); continue; }
    if (goneWt && !re && !pane) { found.push(pruneFinding(rule('process-gone-folder'), { ...base, why: `it works in ${goneWt}, a worktree that is gone; its parent ${x.all.get(p.ppid)?.comm ?? '?'} (pid ${p.ppid}) is alive`, supervisor: x.supervisorOf(x.placeOf(goneWt)) })); continue; }
    if (p.rss >= PRUNE_HEAVY_RSS || p.cores >= PRUNE_HEAVY_CORES) {
      const stop = PRUNE_DAEMON_STOP[p.comm];
      found.push(pruneFinding(rule('process-heavy'), { ...base, why: `${pane ? "in a pane's tree; " : re ? 're-parented (a daemon, or its parent ended); ' : ''}${pruneGb(p.rss)} resident, ${p.cores.toFixed(1)} cores now${stop ? `; it starts again on demand: ${stop}` : ''}`, supervisor: x.supervisorOf(place) }));
    }
  }
  x.memo.procs = found;
  return found;
}
// growing transcripts no live agent writes, and no root or worktree here owns
export function pruneTranscriptFindings(x) {
  const dir = pruneProjectsDir();
  let keys = [];
  try { keys = fs.readdirSync(dir); } catch { return []; }
  const owned = new Set(x.roots.flatMap((r) => [r, realPath(r)]).flatMap((r) => { let ws = []; try { ws = fs.readdirSync(path.join(r, '.worktrees')); } catch {} return [r, ...ws.map((w) => path.join(r, '.worktrees', w))]; }).map(claudeScratchKey).filter(Boolean));
  const rule = PRUNE_RULES.find((r) => r.id === 'transcript-unowned');
  const found = [];
  for (const k of keys) {
    if (x.liveKeys.has(k) || owned.has(k)) continue;
    const files = [];
    const kdir = path.join(dir, k);
    let names = [];
    try { names = fs.readdirSync(kdir); } catch { continue; }
    for (const n of names) {
      const f = path.join(kdir, n);
      if (n.endsWith('.jsonl')) files.push(f);
      else { try { for (const m of fs.readdirSync(path.join(f, 'subagents'))) if (m.endsWith('.jsonl')) files.push(path.join(f, 'subagents', m)); } catch {} }
    }
    for (const f of files) {
      const st = fs.statSync(f, { throwIfNoEntry: false });
      if (!st || x.now - st.mtimeMs > x.knob.growing * 1000) continue;
      const t = pruneTokens(f);
      found.push(pruneFinding(rule, { what: `transcript ${path.basename(f)}`, where: f, bytes: st.size, age_s: Math.round((x.now - (st.birthtimeMs > 0 ? st.birthtimeMs : st.mtimeMs)) / 1000), transcript: f, tokens: t, why: `written ${Math.round((x.now - st.mtimeMs) / 1000)}s ago; no live claude works in its folder and no root here owns it; ${pruneTokenWords(t)}` }));
    }
  }
  return found;
}
// what a log writer names a turned-over log: <name>.log.<n>, .log.<n>.gz, .log.old; never any file ending in digits
export const PRUNE_ROTATED = /\.log\.(\d{1,3}(\.gz)?|old)$/;
export function pruneLogFindings(x) {
  const dirs = [...x.roots.map((r) => path.join(r, 'docs', 'devteam', 'run')), path.join(os.homedir(), '.devteam')];
  const rule = PRUNE_RULES.find((r) => r.id === 'log-rotated');
  const found = [];
  for (const d of dirs) {
    let names = [];
    try { names = fs.readdirSync(d); } catch { continue; }
    for (const n of names.filter((m) => PRUNE_ROTATED.test(m) && !m.endsWith('.jsonl'))) {
      const p = path.join(d, n);
      const st = fs.lstatSync(p, { throwIfNoEntry: false });
      if (!st?.isFile() || x.now - st.mtimeMs < PRUNE_LOG_DAYS * PRUNE_DAY_MS) continue;
      const f = pruneFinding(rule, { what: `rotated log ${n}`, where: p, bytes: st.size, age_s: Math.round((x.now - st.mtimeMs) / 1000), parent: d, project: x.placeOf(p)?.project, why: 'a rotated log, kept by nothing' });
      found.push(PRUNE_PLACES['log-rotated'].some(([, re]) => re.test(`.devteam/${n}`)) && d === path.join(os.homedir(), '.devteam') ? f : pruneOnly(f, '; only reported: not one of devteam\'s own in ~/.devteam'));
    }
  }
  return found;
}
export function pruneCacheFindings(x) {
  const home = os.homedir();
  const have = PRUNE_CACHES.map(([rel, how]) => ({ p: path.join(home, rel), how })).filter((c) => fs.lstatSync(c.p, { throwIfNoEntry: false })?.isDirectory());
  const sizes = x.du(have.map((c) => c.p));
  const rule = PRUNE_RULES.find((r) => r.id === 'cache');
  return have.filter((c) => (sizes.get(c.p) ?? 0) >= PRUNE_CACHE_MIN).map((c) => pruneFinding(rule, { what: `cache ${path.relative(home, c.p)}`, where: c.p, bytes: sizes.get(c.p), age_s: null, why: `regenerable; clear it when nothing is installing: ${c.how}` }));
}
export function pruneTreeFindings(x) {
  const by = new Map();
  for (const p of x.procs?.values() ?? []) {
    if (x.mine.has(p.pid) || p.kind === 'tmux') continue;
    const pl = x.placeOf(p.cwd);
    if (!pl) continue;
    const k = pl.dir ?? pl.root;
    const g = by.get(k) ?? { pl, n: 0, rss: 0, cores: 0, comms: new Map() };
    g.n++; g.rss += p.rss; g.cores += p.cores; g.comms.set(p.comm, (g.comms.get(p.comm) ?? 0) + 1);
    by.set(k, g);
  }
  const rule = PRUNE_RULES.find((r) => r.id === 'tree-heavy');
  return [...by].filter(([, g]) => g.rss >= PRUNE_TREE_RSS || g.cores >= PRUNE_TREE_CORES).map(([k, g]) => pruneFinding(rule, { what: `${g.n} processes`, where: k, rss: g.rss, cores: g.cores, age_s: null, project: g.pl.project, root: g.pl.root, why: `together ${pruneGb(g.rss)} resident and ${g.cores.toFixed(1)} cores now; most: ${[...g.comms].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([c, n]) => `${c}×${n}`).join(', ')}`, supervisor: x.supervisorOf(g.pl) }));
}
export function pruneDeletedFindings(x) {
  const rule = PRUNE_RULES.find((r) => r.id === 'deleted-open');
  const found = [];
  for (const p of x.procs?.values() ?? []) {
    let fds = [];
    try { fds = fs.readdirSync(`/proc/${p.pid}/fd`); } catch { continue; }
    let bytes = 0, n = 0;
    const seen = new Set();
    for (const fd of fds) {
      let to;
      try { to = fs.readlinkSync(`/proc/${p.pid}/fd/${fd}`); } catch { continue; }
      if (!to.startsWith('/') || !to.endsWith(' (deleted)') || to.startsWith('/memfd:') || to.startsWith('/dev/')) continue;
      let st;
      try { st = fs.statSync(`/proc/${p.pid}/fd/${fd}`); } catch { continue; }
      if (!st.isFile() || seen.has(st.ino)) continue;
      seen.add(st.ino); bytes += st.size; n++;
    }
    if (bytes < PRUNE_DELETED_MIN) continue;
    const pl = x.placeOf(p.cwd);
    found.push(pruneFinding(rule, { what: `${p.comm} (pid ${p.pid})`, where: p.cwd ?? '?', pid: p.pid, bytes, age_s: p.age_s, project: pl?.project, root: pl?.root, why: `holds ${n} deleted file(s), ${pruneGb(bytes)} the disk gets back when it ends or closes them`, supervisor: x.supervisorOf(pl) }));
  }
  return found;
}
