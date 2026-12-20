/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PRUNE_DAY_MS } from './machine-prune.mjs';
import { PRUNE_SCRATCH_DAYS } from './machine-prune.mjs';
import { busyIn } from './fleet.mjs';
import { claudeScratchDir } from './fleet.mjs';
import { claudeScratchKey } from './fleet.mjs';
import { git } from './base.mjs';
import { memo } from './graph.mjs';
import { pruneAge } from './machine-prune.mjs';
import { pruneFinding } from './machine-prune.mjs';
import { pruneLive } from './machine-prune-findings.mjs';
import { pruneLs } from './machine-prune-findings.mjs';
import { pruneNewest } from './machine-prune.mjs';
import { pruneProcRead } from './machine-prune.mjs';
import { pruneProjectsDir } from './machine-prune.mjs';
import { pruneProtected } from './machine-prune-findings.mjs';
import { pruneRule } from './machine-prune.mjs';
import { pruneThere } from './machine-prune-run.mjs';
import { realPath } from './state.mjs';
import { spawnSync } from 'node:child_process';
/* imports end */
/* machine-prune-scratch start */
// ----- machine prune: Claude Code's scratch: which sessions' folders are over for good -----
// a session's folder name in Claude Code's scratch
export const PRUNE_SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Claude Code's short layout, <tmp>/claude-<uid>/s/<n>/scratchpad, says no project and no session: n is the
// first 8 bytes of the session id's SHA-256, modulo 10^12. It can't be turned back, so it is matched
// forward, from the transcripts here: n -> [{ key, id, file }], null when they can't all be read.
export const PRUNE_SHORT = /^\d{12}$/;
export const PRUNE_SHORT_OVER = 'sessions that ended, whose worktree is gone and whose branch is merged';
export const pruneShortName = (id) => String(crypto.createHash('sha256').update(id).digest().readBigUInt64BE(0) % 10n ** 12n).padStart(12, '0');
export function pruneShortIndex(x) {
  if (x.memo?.short !== undefined) return x.memo.short;
  const by = new Map(), dir = pruneProjectsDir();
  (x.memo ??= {}).short = by;
  try {
    for (const key of fs.readdirSync(dir)) {
      let names = [];
      try { names = fs.readdirSync(path.join(dir, key)); } catch (e) { if (['ENOTDIR', 'ENOENT'].includes(e.code)) continue; throw e; }
      for (const m of names) {
        const id = m.endsWith('.jsonl') ? m.slice(0, -6) : '';
        if (!PRUNE_SESSION.test(id)) continue;
        const n = pruneShortName(id);
        by.set(n, [...(by.get(n) ?? []), { key, id, file: path.join(dir, key, m) }]);
      }
    }
  } catch { x.memo.short = null; }
  return x.memo.short;
}
// the s/<n> folders any process of this user names, anywhere in its command or its environment, by an
// absolute path or as <n>/scratchpad (read only for that name, never kept or printed); a test run reads only
// the processes it names (x.procs, DEVTEAM_PRUNE_SCAN_PIDS)
export function pruneShortNamed(x) {
  if (x.memo?.shortNamed) return x.memo.shortNamed;
  const named = (x.memo ??= {}).shortNamed = new Set();
  for (const pid of x.procs?.keys() ?? []) for (const f of ['cmdline', 'environ']) for (const m of (pruneProcRead(`/proc/${pid}/${f}`) ?? '').matchAll(/\/s\/(\d{12})(?!\d)|(?<![\d.])(\d{12})\/scratchpad/g)) named.add(m[1] ?? m[2]);
  return named;
}
// when a session last wrote: its transcript, or one of its subagents'
export const pruneShortSaid = (s) => Math.max(fs.statSync(s.file, { throwIfNoEntry: false })?.mtimeMs ?? Infinity, pruneNewest(s.file.slice(0, -6), 2));
// the folders a session worked in, the one it was started in first, from its transcript's first and last
// PRUNE_SHORT_READ bytes; null when that start isn't there (its key says which it is) or it can't be read
export const PRUNE_SHORT_READ = 1024 ** 2;
export function pruneSessionDirs(s) {
  let fd;
  try {
    fd = fs.openSync(s.file, 'r');
    const { size } = fs.fstatSync(fd), part = (at) => { const b = Buffer.alloc(Math.min(size, PRUNE_SHORT_READ)); return b.subarray(0, fs.readSync(fd, b, 0, b.length, at)).toString('utf8'); };
    const dirs = [...new Set([part(0), part(Math.max(0, size - PRUNE_SHORT_READ))].flatMap((t) => [...t.matchAll(/"cwd":("(?:[^"\\]|\\.)*")/g)].map((m) => JSON.parse(m[1]))))];
    const start = dirs.find((d) => claudeScratchKey(d) === s.key);
    return start ? [start, ...dirs.filter((d) => d !== start)] : null;
  } catch { return null; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
}
// when a session began: the first time its transcript gives, else NaN
export function pruneSessionBegan(s) {
  let fd;
  try { fd = fs.openSync(s.file, 'r'); const b = Buffer.alloc(PRUNE_SHORT_READ); const t = b.subarray(0, fs.readSync(fd, b, 0, b.length, 0)).toString('utf8'); return Date.parse(/"timestamp":"([^"]+)"/.exec(t)?.[1] ?? ''); } catch { return NaN; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
}
// Has the branch of .worktrees/<name> landed: its tip in origin's main, but not on main's own line, where a
// branch with no commit of its own sits? (A squashed or fast-forwarded one reads as not landed.) Its tip's
// commit time in ms when it has, else 0.
export function pruneLanded(x, root, name) {
  const by = ((x.memo ??= {}).landed ??= new Map());
  if (!by.has(root)) {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/.test(k)));
    const git = (...a) => { const r = spawnSync('git', ['-C', root, ...a], { encoding: 'utf8', timeout: 60000, maxBuffer: 1 << 28, env: { ...env, GIT_OPTIONAL_LOCKS: '0' }, stdio: ['ignore', 'pipe', 'ignore'] }); return r.status === 0 ? r.stdout.split('\n').filter(Boolean) : null; };
    const main = ['refs/remotes/origin/HEAD', 'refs/remotes/origin/main'].find((r) => git('rev-parse', '--verify', '--quiet', `${r}^{commit}`));
    const line = main ? git('rev-list', '--first-parent', main) : null, own = new Set(line ?? []);
    const merged = line ? git('for-each-ref', '--format=%(objectname) %(committerdate:unix) %(refname)', '--merged', main, 'refs/heads/ticket', 'refs/heads/plan') : null;
    by.set(root, new Map((merged ?? []).map((l) => l.split(' ')).filter(([tip]) => !own.has(tip)).map(([, at, ref]) => [ref, Number(at) * 1000 || 0])));
  }
  return by.get(root).get(name.startsWith('plan-') ? `refs/heads/plan/${name.slice(5)}` : `refs/heads/ticket/${name}`);
}
// Why s/<n> must stay, or null when every session it could be is over for good. A session whose folder is
// there can be resumed in it at any age; one whose worktree is gone can too, while its branch isn't merged
// (worker --resume makes the worktree again, and --continue finds the transcript). Not knowing is a reason.
export function pruneShortHeld(x, n) {
  const memo = ((x.memo ??= {}).shortHeld ??= new Map());
  if (!memo.has(n)) memo.set(n, pruneShortHeldNow(x, n));
  return memo.get(n);
}
export function pruneShortHeldNow(x, n) {
  if (!x.all || !x.busy) return 'this machine\'s processes can\'t be read';
  if (pruneShortNamed(x).has(n)) return 'a running process names it';
  const index = pruneShortIndex(x);
  if (!index) return 'the transcripts can\'t be read, so its session isn\'t known';
  if (!index.has(n)) return 'no transcript here is its session\'s';
  for (const s of index.get(n)) {
    if (x.sessions.has(s.id)) return 'its session is running';
    if (x.now - pruneShortSaid(s) < PRUNE_SCRATCH_DAYS * PRUNE_DAY_MS) return 'its session wrote lately';
    const dirs = pruneSessionDirs(s);
    if (!dirs) return 'its transcript doesn\'t say where its session worked';
    if ([s.key, ...dirs].some(pruneProtected)) return 'its session is the operator\'s or stacksbot\'s';
    const at = x.placeOf(dirs[0]);
    if ([...dirs, ...(at?.dir ? [at.dir] : [])].some(pruneThere) || busyIn(x.busy, dirs)) return 'its session can be resumed: a folder it worked in is there, or in use';
    if (!at?.dir) return 'its session worked in no project\'s .worktrees/ here';
    const tip = pruneLanded(x, at.root, at.worktree);
    if (!tip) return 'its session can be resumed: its worktree is gone, but its branch isn\'t known to be merged';
    // a session begun after its branch's last commit may be on a worktree made again for the merged branch
    if (!(pruneSessionBegan(s) < tip)) return 'its session began after its branch\'s last commit, or doesn\'t say when';
  }
  return null;
}
export function pruneScratchFindings(x) {
  if (x.memo?.scratch) return x.memo.scratch;
  (x.memo ??= {}).scratch = [];
  const root = x.scratchRoot;
  const rs = root && fs.lstatSync(root, { throwIfNoEntry: false });
  if (!rs?.isDirectory() || rs.isSymbolicLink() || !x.busy) return x.memo.scratch;
  // the keys of .worktrees/ entries here now, and the prefix of each root's .worktrees/
  const prefixes = x.roots.flatMap((r) => [r, realPath(r)]).map((r) => claudeScratchKey(path.join(r, '.worktrees'))).filter(Boolean).map((k) => `${k}-`);
  const liveWt = x.roots.flatMap((r) => { let ws = []; try { ws = fs.readdirSync(path.join(r, '.worktrees')); } catch {} return ws.flatMap((w) => [path.join(r, '.worktrees', w), path.join(realPath(r), '.worktrees', w)]); }).map(claudeScratchKey).filter(Boolean);
  const busyKeys = [...x.busy].map(claudeScratchKey).filter(Boolean);
  const cands = [];
  for (const k of fs.readdirSync(root).sort()) {
    const d = claudeScratchDir(k);
    if (!d || x.liveKeys.has(k) || [...x.liveKeys.keys()].some((l) => l.startsWith(`${k}-`))) continue;
    if (busyIn(x.busy, [d]) || busyKeys.some((b) => b === k || b.startsWith(`${k}-`))) continue;
    const goneWt = prefixes.some((p) => k.startsWith(p) && k.length > p.length) && !liveWt.some((l) => k === l || k.startsWith(`${l}-`));
    const quiet = goneWt ? 86400 : PRUNE_SCRATCH_DAYS * 86400;
    for (const c of pruneLs(d).sort()) {
      const w = path.join(d, c);
      if (!PRUNE_SESSION.test(c) || x.sessions.has(c) || !fs.lstatSync(w, { throwIfNoEntry: false })?.isDirectory()) continue;
      // a session is dead when its transcript is quiet too: one parked or between turns may still come back to its scratch
      const said = fs.statSync(path.join(pruneProjectsDir(), k, `${c}.jsonl`), { throwIfNoEntry: false })?.mtimeMs ?? 0;
      const age = Math.round((x.now - Math.max(said, pruneNewest(w, 3))) / 1000);
      if (age >= quiet) cands.push({ d: w, k, c, parent: d, age, goneWt, quiet });
    }
  }
  const s = path.join(root, 's');
  if (fs.lstatSync(s, { throwIfNoEntry: false })?.isDirectory()) for (const c of pruneLs(s).sort()) {
    const w = path.join(s, c), quiet = PRUNE_SCRATCH_DAYS * 86400;
    if (!PRUNE_SHORT.test(c) || !fs.lstatSync(w, { throwIfNoEntry: false })?.isDirectory()) continue;
    const age = Math.round((x.now - pruneNewest(w, 3)) / 1000);
    if (age >= quiet && !pruneLive(x, w) && !pruneShortHeld(x, c)) cands.push({ d: w, k: 's', c, parent: s, age, quiet, short: true });
  }
  const sizes = x.du(cands.map((c) => c.d));
  x.memo.scratch = cands.map((c) => pruneFinding(pruneRule('scratch-stale'), { what: `session scratch ${c.k}/${c.c}`, where: c.d, bytes: sizes.get(c.d) ?? null, age_s: c.age, parent: c.parent, quiet_s: c.quiet, ...(c.short ? { short: true } : {}), why: c.short ? `one of the ${PRUNE_SHORT_OVER}; no process is in it or names it` : c.goneWt ? 'a session of a worktree that is gone; no agent or process is in it' : `no live agent works in its folder, no process is in it, untouched ${pruneAge(c.age)}` }));
  return x.memo.scratch;
}
/* machine-prune-scratch end */
