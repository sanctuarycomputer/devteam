/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HUB_PORT } from './dashboard/data.mjs';
import { PRUNE_DAY_MS } from './machine-prune.mjs';
import { PRUNE_DU_BUDGET_MS } from './machine-prune.mjs';
import { PRUNE_RULES } from './machine-prune.mjs';
import { TMUX_TIMEOUT_MS } from './base.mjs';
import { argv } from './state.mjs';
import { boundsCommand } from './hub/bounds.mjs';
import { commonDir } from './state.mjs';
import { die } from './base.mjs';
import { dutyState } from './chores.mjs';
import { firstLine } from './reviews.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { here } from './state.mjs';
import { isAdopted } from './recover.mjs';
import { isObj } from './canvas-command.mjs';
import { json } from './base.mjs';
import { loadSettings } from './settings.mjs';
import { machineProjects } from './recover.mjs';
import { machineUsage } from './recover.mjs';
import { mainRoot } from './state.mjs';
import { memoryFile } from './hub/memory.mjs';
import { nowIso } from './base.mjs';
import { onBox } from './hub/operator.mjs';
import { out } from './base.mjs';
import { pidAlive } from './probes.mjs';
import { plural } from './questions.mjs';
import { positional } from './state.mjs';
import { procStat } from './hub/health.mjs';
import { projectKit } from './recover.mjs';
import { pruneAgainst } from './machine-prune-findings.mjs';
import { pruneAge } from './machine-prune.mjs';
import { pruneContext } from './machine-prune.mjs';
import { pruneDuBudget } from './machine-prune.mjs';
import { pruneFacts } from './machine-prune-findings.mjs';
import { pruneFinding } from './machine-prune.mjs';
import { pruneGb } from './machine-prune.mjs';
import { pruneGuard } from './machine-prune-findings.mjs';
import { pruneHasUnder } from './machine-prune-findings.mjs';
import { pruneHome } from './machine-prune-findings.mjs';
import { pruneJudge } from './machine-prune-findings.mjs';
import { pruneK } from './machine-prune-findings.mjs';
import { pruneKeyPlace } from './machine-prune-findings.mjs';
import { pruneKnob } from './machine-prune.mjs';
import { pruneLive } from './machine-prune-findings.mjs';
import { pruneLogFile } from './machine-prune.mjs';
import { pruneLowDisk } from './machine-prune-findings.mjs';
import { pruneLs } from './machine-prune-findings.mjs';
import { pruneMoving } from './machine-prune-findings.mjs';
import { pruneProcRead } from './machine-prune.mjs';
import { pruneProcesses } from './machine-prune.mjs';
import { pruneQuietMs } from './machine-prune-findings.mjs';
import { pruneSessionLive } from './machine-prune-findings.mjs';
import { pruneShort } from './machine-prune.mjs';
import { pruneSize } from './machine-prune.mjs';
import { pruneStateFile } from './machine-prune.mjs';
import { pruneTemps } from './machine-prune-findings.mjs';
import { pruneTokenSave } from './machine-prune.mjs';
import { pruneUnsized } from './machine-prune.mjs';
import { pruneWalk } from './machine-prune-findings.mjs';
import { pruneWalkBudget } from './machine-prune-findings.mjs';
import { pruneWatchmanState } from './machine-prune-findings.mjs';
import { readJson } from './base.mjs';
import { readText } from './base.mjs';
import { realPath } from './state.mjs';
import { realPathMade } from './state.mjs';
import { report } from './log-rules.mjs';
import { runPath } from './state.mjs';
import { safe } from './box-pins.mjs';
import { sessionBounds } from './hub/bounds.mjs';
import { spawn } from 'node:child_process';
import { spawnSync } from 'node:child_process';
import { warn } from './base.mjs';
import { weight } from './graph.mjs';
import { withLock } from './log.mjs';
import { within } from './recover.mjs';
import { writeJson } from './base.mjs';
/* imports end */
/* machine-prune-run start */
// ----- machine prune: the acts, the runs and Upkeep's duty -----
// One line for a finding, as the report and the duty print it.
export const pruneLine = (f) => `${f.safe ? 'SAFE  ' : 'REPORT'} ${f.class.padEnd(20)} ${pruneShort(f.what)} at ${pruneShort(f.where)} (${pruneSize(f)}, ${pruneAge(f.age_s)}): ${pruneShort(f.why)} -> ${f.done ?? (f.safe ? `would ${f.action}` : f.action)}`;
// the log of every act, turned over at 5 MB (one old one kept, prune-<port>.log.1, until log-rotated takes
// it): false when it couldn't be written, and then nothing is done
export function pruneLogAct(line) {
  try {
    const f = pruneLogFile();
    fs.mkdirSync(path.dirname(f), { recursive: true });
    if ((fs.statSync(f, { throwIfNoEntry: false })?.size ?? 0) > pruneK('LOG_MAX', 5 * 1024 ** 2)) fs.renameSync(f, `${f}.1`);
    fs.appendFileSync(f, `${nowIso()} ${line.replace(/[\r\n]/g, ' ')}\n`);
    return true;
  } catch { return false; }
}
export const PRUNE_NO_LOG = 'skipped: the log can\'t be written, so nothing is done';
// may this run signal pid? Under DEVTEAM_TEST only a pid the test named (DEVTEAM_PRUNE_SIGNAL_PIDS).
export const pruneMaySignal = (pid) => !process.env.DEVTEAM_TEST || String(process.env.DEVTEAM_PRUNE_SIGNAL_PIDS ?? '').split(',').map(Number).includes(pid);
export function pruneStop(f) {
  if (!pruneMaySignal(f.pid)) return 'not stopped: a test run signals only the pids it names';
  const same = () => procStat(pruneProcRead(`/proc/${f.pid}/stat`) ?? '')?.start === f.start;
  if (!same()) return 'already gone';
  try { process.kill(f.pid, 'SIGTERM'); } catch (e) { return e.code === 'ESRCH' ? 'already gone' : `not stopped: ${e.code}`; }
  const end = Date.now() + pruneKnob('DEVTEAM_PRUNE_GRACE_MS', 10000);
  while (Date.now() < end && same()) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  if (!same()) return 'stopped (SIGTERM)';
  try { process.kill(f.pid, 'SIGKILL'); } catch (e) { if (e.code !== 'ESRCH') return `not stopped: ${e.code}`; }
  return 'stopped (SIGKILL after the grace)';
}
// a test may change the machine right before an act (DEVTEAM_PRUNE_BEFORE_ACT, a shell command given the
// finding's place) or one item's removal (_BEFORE_ITEM): the look that follows must see it
export const pruneTestHook = (name, where) => { const c = process.env.DEVTEAM_TEST && process.env[`DEVTEAM_PRUNE_${name}`]; if (c) spawnSync('sh', ['-c', c, 'sh', where], { stdio: 'ignore' }); };
// A SAFE finding acted on: whether a project is moving and its rule still holds are asked again on a
// context read for it alone, right before the act; the words for its line. (What is protected never gets
// here: pruneGuard reports it.)
export function pruneAct(f, look) {
  const rule = PRUNE_RULES.find((r) => r.id === f.class);
  if (!rule?.safe || !f.safe) return null;
  pruneTestHook('BEFORE_ACT', f.where);
  const x = look();
  const moving = pruneMoving(x.roots);
  if (moving) return `skipped: ${moving}`;
  const still = rule.recheck(f, x);
  if (!still) return 'skipped: no longer safe when looked at again';
  if ((f.pid !== undefined || f.class === 'watchman-root') && !pruneLogAct(`about to act on ${f.class} ${f.what} at ${f.where}: ${f.why}`)) return PRUNE_NO_LOG;
  if (f.class === 'watchman-root') {
    if (!pruneWatchmanState(x).daemons.length) return 'skipped: no watchman runs (the command would start one)';
    const r = spawnSync('watchman', ['--no-spawn', '--no-pretty', 'watch-del', f.where], { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] });
    return r.status === 0 ? 'removed the watch (watchman watch-del)' : `failed: ${pruneShort((r.stderr || r.stdout || `exit ${r.status}`).trim().split('\n').pop())}`;
  }
  if (f.class === 'tmux-leak') {
    if (!pruneMaySignal(f.pid)) return 'not stopped: a test run signals only the pids it names';
    spawnSync('tmux', ['-S', f.where, 'kill-server'], { encoding: 'utf8', timeout: TMUX_TIMEOUT_MS, stdio: ['ignore', 'pipe', 'pipe'] });
    const end = Date.now() + pruneKnob('DEVTEAM_PRUNE_GRACE_MS', 10000);
    const same = () => procStat(pruneProcRead(`/proc/${f.pid}/stat`) ?? '')?.start === f.start;
    while (Date.now() < end && same()) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    return same() ? pruneStop(f) : 'stopped (tmux kill-server)';
  }
  if (f.pid !== undefined) return pruneStop(f);
  // files and folders: never deleted here, only set aside (pruneSetAside), each on its own
  const items = (f.items ?? [{ where: f.where, parent: f.parent }]).filter((i) => !(still instanceof Set) || still.has(i.where));
  return f.items && PRUNE_BATCHED.has(f.class) ? pruneSetAsideBatch(f, items, x, look) : pruneSetAside(f, items, x, look);
}
export const pruneEntries = (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`;
export const pruneBy = (list, of) => { const m = new Map(); for (const e of list) { const k = of(e); if (m.has(k)) m.get(k).push(e); else m.set(k, [e]); } return m; };
// is anything at p? What can't be looked at counts as there
export const pruneThere = (p) => { try { return !!fs.lstatSync(p, { throwIfNoEntry: false }); } catch (e) { return e.code !== 'ENOTDIR'; } };
// ----- set aside: what --apply takes goes to a private folder first, and only leaves the disk 48 hours later -----
// Each item is renamed (so nothing is copied, and nothing is lost if a check was wrong) into <folder>/<id>/item,
// in ~/.devteam/prune-quarantine or, for what is on another filesystem, <tmp>/.devteam-prune-quarantine-<uid>,
// both 0700 and this user's. Its line in <folder>/manifest.jsonl is on disk before the move:
//   { id, run, op: 'take', from, class, bytes, reason, at, stamp }, then { id, op: 'back' | 'restored' | 'gone', at }
// so what is there is always known: an item with its folder there and no later line is held. A tool cache's
// entries (PRUNE_BATCHED: there can be 100,000) go as one batch a folder: one id, one manifest line
// ({ …, from: the folder, count }) and one log line, the entries in <id>/item/<name> and each with its
// stamp in <id>/list.jsonl, on disk before the first move; { id, op: 'part', count, bytes } is what is left
// of one after a part of it went back.
export const PRUNE_HOLD_S = 48 * 3600, PRUNE_HOLD_LOW_S = 3600;
// the caches a tool makes again by itself: the only ones a low disk lets go sooner
export const PRUNE_REBUILT = new Set(['cache-npx', 'cache-gh-logs', 'cache-tool-old']);
export const PRUNE_BATCHED = new Set([...PRUNE_REBUILT, 'browser-profile-stale']);
export const PRUNE_ID = /^\d{14}-[0-9a-f]{8}$/, PRUNE_RUN_ID = /^run-\d{14}-[0-9a-f]{4}$/;
export const pruneNewId = (n) => `${nowIso().replace(/\D/g, '').slice(0, 14)}-${crypto.randomBytes(n).toString('hex')}`;
// the run this is, in each line it writes, so --restore can put back all a run took
export let pruneRunNow = null;
export const pruneRunId = () => (pruneRunNow ??= `run-${pruneNewId(2)}`);
export const pruneQuarantines = () => [path.join(pruneHome(), '.devteam', 'prune-quarantine'), ...pruneTemps().map((t) => path.join(t, `.devteam-prune-quarantine-${typeof process.getuid === 'function' ? process.getuid() : 0}`))];
// the folder, made if asked, when it is safe to use: a real folder at its own path, this user's, 0700
export function pruneQuarantine(dir, make = false) {
  try {
    if (make) { fs.mkdirSync(path.dirname(dir), { recursive: true }); try { fs.mkdirSync(dir, { mode: 0o700 }); } catch (e) { if (e.code !== 'EEXIST') throw e; } }
    const st = fs.lstatSync(dir);
    return st.isDirectory() && !st.isSymbolicLink() && st.uid === process.getuid() && (st.mode & 0o077) === 0 && fs.realpathSync(dir) === dir ? st : null;
  } catch { return null; }
}
// the manifest's lines that can be read
export const pruneManifest = (q) => (readText(path.join(q, 'manifest.jsonl')) ?? '').split('\n').flatMap((l) => { try { const o = JSON.parse(l); return isObj(o) && PRUNE_ID.test(o.id ?? '') ? [o] : []; } catch { return []; } });
// a batch's entries by name, { bytes, stamp }, and the names put back by hand (restored)
export function pruneBatchList(q, id) {
  const by = new Map(), restored = new Set();
  for (const l of (readText(path.join(q, id, 'list.jsonl')) ?? '').split('\n')) {
    let o;
    try { o = JSON.parse(l); } catch { continue; }
    if (typeof o?.name === 'string' && o.name && !/[/\0]/.test(o.name) && !['.', '..'].includes(o.name)) by.set(o.name, o);
    else if (Array.isArray(o?.restored)) for (const n of o.restored) restored.add(n);
  }
  return { by, restored };
}
// What --restore put back, path by path, with the stamp it had: while it still has it, nobody wrote to it
// since, and no run takes it again (pruneJudge). Read once, and again when a manifest changes.
export const pruneRestoredMemo = { key: null, by: new Map() };
export function pruneRestored(at, stamp) {
  const qs = pruneQuarantines().filter((q) => pruneQuarantine(q));
  const key = qs.map((q) => { const st = fs.statSync(path.join(q, 'manifest.jsonl'), { throwIfNoEntry: false }); return `${q} ${st?.ino} ${st?.size} ${st?.mtimeMs}`; }).join('\n');
  if (key !== pruneRestoredMemo.key) {
    // put back more than once, as it was each time: every stamp counts
    const by = new Map(), put = (p, stamp) => { if (by.has(p)) by.get(p).add(stamp); else by.set(p, new Set([stamp])); };
    for (const q of qs) {
      const takes = new Map();
      for (const o of pruneManifest(q)) {
        if (o.op === 'take') takes.set(o.id, o);
        const h = o.op === 'restored' || (o.op === 'part' && o.restored) ? takes.get(o.id) : null;
        if (!h) continue;
        if (!h.count) { put(h.from, h.stamp); continue; }
        const l = pruneBatchList(q, h.id);
        for (const n of l.restored) if (l.by.has(n)) put(path.join(h.from, n), l.by.get(n).stamp);
      }
    }
    Object.assign(pruneRestoredMemo, { key, by });
  }
  return !!pruneRestoredMemo.by.get(at)?.has(stamp);
}
// one line at a file's end, on disk when this returns; it throws when it can't be
export function pruneAppend(file, line) {
  const fd = fs.openSync(file, 'a+', 0o600);
  try {
    // a line a crash cut short must not take this one with it
    const size = fs.fstatSync(fd).size, last = Buffer.alloc(1);
    if (size) fs.readSync(fd, last, 0, 1, size - 1);
    fs.writeSync(fd, `${size && last[0] !== 10 ? '\n' : ''}${JSON.stringify(line)}\n`); fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
}
export const pruneNote = (q, line) => { const file = path.join(q, 'manifest.jsonl'); withLock(file, () => { const made = !pruneThere(file); pruneAppend(file, line); if (made) pruneSyncDir(q); }); };
// a folder's entries on disk: a file made in it survives a crash only once its folder is synced
export const pruneSyncDir = (d) => { const fd = fs.openSync(d, 'r'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); } };
// Keeps the manifest short, after a full --apply: drops the lines of items no longer held whose last line
// is 30 days old, and what a crash left of an id folder (an hour old, so never one a run is filling now).
// Every line of an item still there stays, so does a line that can't be read, and so do the lines (and a
// batch's list) of what --restore put back while it is still where it was put, as it is left alone.
export function pruneTrim() {
  for (const q of pruneQuarantines()) {
    if (!pruneQuarantine(q)) continue;
    const file = path.join(q, 'manifest.jsonl');
    try {
      withLock(file, () => {
        const was = readText(file) ?? '';
        const rows = was.split('\n').filter(Boolean).map((l) => { try { const o = JSON.parse(l); return { l, o, id: PRUNE_ID.test(o?.id ?? '') ? o.id : null, at: Date.parse(o?.at) }; } catch { return { l, id: null }; } });
        const last = new Map(), takes = new Map(), back = new Set();
        for (const r of rows) if (r.id) { last.set(r.id, Math.max(last.get(r.id) ?? 0, Number.isFinite(r.at) ? r.at : Infinity)); if (r.o.op === 'take') takes.set(r.id, r.o); if (r.o.op === 'restored' || r.o.restored) back.add(r.id); }
        const old = (id) => !(Date.now() - (last.get(id) ?? 0) < 30 * PRUNE_DAY_MS);
        const there = (id) => { const t = takes.get(id); return !t ? false : !t.count ? pruneThere(t.from) : [...pruneBatchList(q, id).restored].some((n) => pruneThere(path.join(t.from, n))); };
        const wanted = new Map([...back].map((id) => [id, !old(id) || there(id)]));
        for (const id of pruneLs(q).filter((n) => PRUNE_ID.test(n))) {
          const d = path.join(q, id);
          try {
            if (wanted.get(id) || Date.now() - fs.lstatSync(d).mtimeMs <= 3600000) continue;
            // an item folder with anything in it stays, and the rest with it
            if (pruneThere(path.join(d, 'list.jsonl'))) { if (pruneThere(path.join(d, 'item'))) fs.rmdirSync(path.join(d, 'item')); fs.unlinkSync(path.join(d, 'list.jsonl')); }
            fs.rmdirSync(d);
          } catch {}
        }
        const keep = rows.filter((r) => !r.id || !old(r.id) || wanted.get(r.id) || pruneThere(path.join(q, r.id)));
        if (keep.length === rows.length) return;
        const tmp = `${file}.tmp`, fd = fs.openSync(tmp, 'w', 0o600);
        try { fs.writeSync(fd, keep.map((r) => `${r.l}\n`).join('')); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
        fs.renameSync(tmp, file);
        pruneSyncDir(q);
      });
    } catch (e) { pruneLogAct(`the manifest in ${q} wasn't trimmed (${e.code ?? e.message})`); }
  }
}
// what is held now, oldest first: its manifest line, with q its folder, path where it is, due when it may go
export function pruneHeld() {
  const low = pruneLowDisk(pruneFacts({}));
  const held = [];
  for (const q of pruneQuarantines()) {
    if (!pruneQuarantine(q)) continue;
    const by = new Map();
    for (const o of pruneManifest(q)) {
      if (o.op === 'take') by.set(o.id, o); else if (o.op !== 'part') by.delete(o.id); else if (by.has(o.id)) by.set(o.id, { ...by.get(o.id), count: o.count, bytes: o.bytes });
    }
    for (const o of by.values()) {
      const at = path.join(q, o.id, 'item');
      if (typeof o.from !== 'string' || !Number.isFinite(Date.parse(o.at)) || !fs.lstatSync(at, { throwIfNoEntry: false })) continue;
      const hold = low && PRUNE_REBUILT.has(o.class) ? Math.min(PRUNE_HOLD_LOW_S, pruneK('HOLD_S', PRUNE_HOLD_S)) : pruneK('HOLD_S', PRUNE_HOLD_S);
      held.push({ ...o, q, path: at, due: new Date(Date.parse(o.at) + hold * 1000).toISOString() });
    }
  }
  return held.sort((a, b) => a.at.localeCompare(b.at));
}
// Moves at back to from: null, or why not. Never over anything that is there now.
export function pruneMoveBack(at, from) {
  try {
    if (pruneThere(from)) return `something is at ${from} now`;
    const dir = path.dirname(from);
    if (realPathMade(dir) !== dir) return `${dir} is reached through a link now`;
    fs.mkdirSync(dir, { recursive: true });
    // a file by a link, which fails where a rename would replace one made this instant
    if (fs.lstatSync(at).isFile()) { fs.linkSync(at, from); fs.unlinkSync(at); } else fs.renameSync(at, from);
    return null;
  } catch (e) { return e.code ?? e.message; }
}
// Puts a held item back where it was, or of a batch those named (all): null, or why not (a batch: why not all).
export function prunePutBack(h, op, names = null) {
  if (h.count === undefined) {
    const not = pruneMoveBack(h.path, h.from);
    if (not) return not;
    try { pruneNote(h.q, { id: h.id, op, at: nowIso() }); } catch (e) { return `it is back, but the manifest can't say so (${e.code ?? e.message})`; }
    try { fs.rmdirSync(path.dirname(h.path)); } catch {}
    return null;
  }
  const { by } = pruneBatchList(h.q, h.id), back = [], not = [];
  for (const n of names ?? pruneLs(h.path)) { const why = by.has(n) ? pruneMoveBack(path.join(h.path, n), path.join(h.from, n)) : `${n} is not in its list`; if (why) not.push(why); else back.push(n); }
  try {
    if (back.length) { if (op === 'restored') pruneAppend(path.join(h.q, h.id, 'list.jsonl'), { restored: back, at: nowIso() }); pruneBatchLeft(h, by, op); }
  } catch (e) { not.push(`the manifest can't say what is back (${e.code ?? e.message})`); }
  return not.length ? `${not.length} of ${not.length + back.length}: ${not[0]}` : null;
}
// what is left of a batch after some of it went, in the manifest: the rest (part), or nothing (op)
export function pruneBatchLeft(h, by, op) {
  const left = pruneLs(h.path);
  pruneNote(h.q, left.length ? { id: h.id, op: 'part', ...(op === 'restored' ? { restored: true } : {}), count: left.length, bytes: left.reduce((n, m) => n + (by.get(m)?.bytes ?? 0), 0), at: nowIso() } : { id: h.id, op, at: nowIso() });
  if (left.length) return;
  fs.rmdirSync(h.path);
  // its list stays while it says what was put back by hand (pruneTrim)
  const list = path.join(h.q, h.id, 'list.jsonl');
  if (!pruneBatchList(h.q, h.id).restored.size) { fs.unlinkSync(list); fs.rmdirSync(path.dirname(list)); }
}
export const PRUNE_BATCH = 25;
// Sets a finding's items aside; the words for its line, with f.aside and f.aside_bytes. Right before its
// move each is judged again (pruneJudge, on a look at most 2 seconds old), logged and put in the manifest.
// After each 25 moves the machine is looked at anew: one that isn't what was judged (written to, or
// anything in it changed, between the judging and the move), or that a process is in, names or holds open, goes back.
export function pruneSetAside(f, items, x, look) {
  const left = [], failed = [], ids = [];
  let now = x, at = Date.now(), noLog = false;
  f.aside = 0; f.aside_bytes = 0;
  for (let k = 0; k < items.length && !noLog; k += PRUNE_BATCH) {
    const moved = [];
    for (const i of items.slice(k, k + PRUNE_BATCH)) {
      pruneTestHook('BEFORE_ITEM', i.where);
      if (Date.now() - at >= pruneK('LOOK_MS', 2000)) { now = look(); at = Date.now(); }
      const j = pruneJudge(i.where, f.class, pruneQuietMs(f), now);
      if (!j.ok) { left.push(pruneAgainst(j)); continue; }
      const q = pruneQuarantines().find((d) => pruneQuarantine(d, true)?.dev === j.dev);
      if (!q) { failed.push('no private folder to set it aside in on its filesystem'); continue; }
      const h = { id: pruneNewId(4), run: pruneRunId(), op: 'take', from: j.at, class: f.class, bytes: j.bytes, reason: f.why, at: nowIso(), stamp: j.stamp };
      if (!pruneLogAct(`about to set aside ${f.class} ${j.at} (${h.id}): ${f.why}`)) { noLog = true; break; }
      try { fs.mkdirSync(path.join(q, h.id), { mode: 0o700 }); pruneSyncDir(q); pruneNote(q, h); } catch (e) { failed.push(`the manifest can't be written (${e.code ?? e.message})`); continue; }
      pruneTestHook('BEFORE_MOVE', i.where);
      try { fs.renameSync(j.at, path.join(q, h.id, 'item')); } catch (e) { failed.push(e.code ?? e.message); try { pruneNote(q, { id: h.id, op: 'back', at: nowIso() }); fs.rmdirSync(path.join(q, h.id)); } catch {} continue; }
      moved.push({ ...h, q, path: path.join(q, h.id, 'item') });
      pruneTestHook('AFTER_MOVE', path.join(q, h.id, 'item'));
    }
    if (!moved.length) continue;
    now = look(); at = Date.now();
    for (const h of moved) {
      const why = !now.all || pruneLive(now, h.path) || pruneHasUnder(now.live, h.from) || pruneSessionLive(now, h.from, h.class) ? 'in use as it moved' : pruneWalk(h.path, 0).stamp !== h.stamp ? 'it changed as it moved' : null;
      if (!why) { f.aside++; f.aside_bytes += h.bytes; ids.push(h.id); continue; }
      const not = prunePutBack(h, 'back');
      pruneLogAct(`${not ? `kept set aside (${not})` : 'put back'} ${h.from} (${h.id}): ${why}`);
      left.push(`${why}, ${not ? `and still set aside as ${h.id} (${not})` : 'so it was put back'}`);
    }
  }
  if (noLog && !f.aside) return PRUNE_NO_LOG;
  f.aside_items = ids.length;
  const of = f.items ? ` ${f.aside} of ${f.items.length}` : ` (${ids[0]})`;
  return f.aside ? `set aside${of}${failed.length ? `; ${failed.length} failed: ${failed[0]}` : ''}` : failed.length ? `failed: ${failed[0]}` : `skipped: ${left[0] ?? 'not where it was'}`;
}
// Sets a group of a tool cache's entries aside, one batch for each folder they are in: each entry judged
// (pruneJudge, on the look this act began with), their list with each one's stamp and the batch's manifest
// and log line on disk, then the moves, then one look at the machine after them all: an entry that isn't
// what was judged, or that a process is in, names or holds open, goes back. A change between the judging
// and that look is always seen: the stamp, or the open file, says so.
export function pruneSetAsideBatch(f, items, x, look) {
  const left = [], failed = [], ids = [];
  f.aside = 0; f.aside_bytes = 0;
  let now = x;
  for (const [dir, es] of pruneBy(items, (i) => path.dirname(i.where))) {
    const take = [];
    let from = null, dev = null, fromId = null;
    for (const i of es) {
      pruneTestHook('BEFORE_ITEM', i.where);
      const j = pruneJudge(i.where, f.class, pruneQuietMs(f), now);
      if (!j.ok) { left.push(pruneAgainst(j)); continue; }
      if (!from) { from = path.dirname(j.at); dev = j.dev; try { const fst = fs.lstatSync(from); fromId = `${fst.dev}:${fst.ino}`; } catch { left.push('its folder can\'t be read'); from = null; continue; } }
      if (path.dirname(j.at) !== from || j.dev !== dev) { left.push('its folder moved'); continue; }
      take.push({ name: path.basename(j.at), bytes: j.bytes, stamp: j.stamp });
    }
    if (!take.length) continue;
    const q = pruneQuarantines().find((d) => pruneQuarantine(d, true)?.dev === dev);
    if (!q) { failed.push('no private folder to set it aside in on its filesystem'); continue; }
    const id = pruneNewId(4), home = path.join(q, id), item = path.join(home, 'item'), list = path.join(home, 'list.jsonl');
    const h = { id, run: pruneRunId(), op: 'take', from, class: f.class, count: take.length, bytes: take.reduce((n, e) => n + e.bytes, 0), reason: f.why, at: nowIso() };
    try {
      fs.mkdirSync(home, { mode: 0o700 }); fs.mkdirSync(item, { mode: 0o700 });
      const fd = fs.openSync(list, 'wx', 0o600);
      try { fs.writeSync(fd, take.map((e) => `${JSON.stringify(e)}\n`).join('')); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      pruneSyncDir(home); pruneSyncDir(q);
    } catch (e) { failed.push(`its list can't be written (${e.code ?? e.message})`); continue; }
    if (!pruneLogAct(`about to set aside ${f.class} ${h.count} entries of ${from} (${id}), each named in ${list}: ${f.why}`)) return PRUNE_NO_LOG;
    try { pruneNote(q, h); } catch (e) { failed.push(`the manifest can't be written (${e.code ?? e.message})`); continue; }
    const moved = [];
    // the folder, right before each move, is the one judged: not swapped for a link or another folder
    const same = () => { try { const fst = fs.lstatSync(from); return !fst.isSymbolicLink() && `${fst.dev}:${fst.ino}` === fromId && fs.realpathSync(from) === from; } catch { return false; } };
    for (const e of take) {
      const src = path.join(from, e.name), to = path.join(item, e.name);
      pruneTestHook('BEFORE_MOVE', src);
      if (!same()) { failed.push(`${from} is not the folder that was judged: the batch stopped`); pruneLogAct(`stopped the batch ${id}: ${from} changed before its moves`); break; }
      try { fs.renameSync(src, to); moved.push(e); } catch (er) { failed.push(er.code ?? er.message); continue; }
      pruneTestHook('AFTER_MOVE', to);
    }
    now = look();
    const back = new Map();
    for (const e of moved) {
      const p = path.join(item, e.name);
      const why = !now.all || pruneLive(now, p) || pruneHasUnder(now.live, path.join(from, e.name)) ? 'in use as it moved' : pruneWalk(p, 0).stamp !== e.stamp ? 'it changed as it moved' : null;
      if (why) { back.set(e.name, why); continue; }
      f.aside++; f.aside_bytes += e.bytes;
    }
    const held = { ...h, q, path: item };
    if (back.size) {
      const not = prunePutBack(held, 'back', [...back.keys()]);
      // what the put back did, entry by entry: back where it was, or still held
      const kept = [...back.keys()].filter((n) => pruneThere(path.join(item, n)));
      for (const [n, why] of back) left.push(kept.includes(n) ? `${why}, and still set aside as ${id} (${not})` : `${why}, so it was put back`);
      f.kept_aside = (f.kept_aside ?? 0) + kept.length;
      pruneLogAct(`${kept.length ? `kept ${kept.length} set aside (${not}), ` : ''}put back ${back.size - kept.length}: ${[...back.keys()].slice(0, 20).map((n) => path.join(from, n)).join(', ')}${back.size > 20 ? ` and ${back.size - 20} more` : ''} (${id}): in use, or changed as it moved`);
    } else if (moved.length < take.length) { try { pruneBatchLeft(held, new Map(take.map((e) => [e.name, e])), 'back'); } catch (e) { failed.push(e.code ?? e.message); } }
    if (moved.length > back.size) ids.push(id);
  }
  f.aside_items = ids.length;
  const more = [f.kept_aside && `${f.kept_aside} changed and still set aside`, failed.length && `${failed.length} failed: ${failed[0]}`].filter(Boolean).join('; ');
  return f.aside ? `set aside ${f.aside} of ${f.items.length} (${ids.join(', ')})${more ? `; ${more}` : ''}` : failed.length ? `failed: ${failed[0]}` : `skipped: ${left[0] ?? 'not where it was'}`;
}
// A batch held its 48 hours: { removed, bytes, kept }, its entries one by one as pruneSweep's items
export function pruneSweepBatch(h, x) {
  const r = { removed: 0, bytes: 0, kept: 0 }, { by } = pruneBatchList(h.q, h.id);
  const used = !x.all || pruneLive(x, h.path);
  if (!pruneLogAct(`about to remove ${h.class} ${pruneEntries(pruneLs(h.path).length)} of ${h.from} (${h.id}), set aside ${h.at}`)) return { ...r, kept: 1 };
  for (const n of pruneLs(h.path)) {
    const p = path.join(h.path, n), e = by.get(n);
    if (!e || (used && (!x.all || pruneLive(x, p))) || pruneWalk(p, 0).stamp !== e.stamp) { r.kept++; continue; }
    try { if (fs.lstatSync(p).isDirectory()) fs.rmSync(p, { recursive: true, force: true }); else fs.unlinkSync(p); r.removed++; r.bytes += e.bytes; } catch { r.kept++; }
  }
  try { pruneBatchLeft(h, by, 'gone'); } catch (e) { pruneLogAct(`the manifest can't say what is left of ${h.id} (${e.code ?? e.message})`); }
  if (r.kept) pruneLogAct(`kept ${r.kept} of ${h.from} set aside (${h.id}): in use, or changed since`);
  return r;
}
// Removes what has been held its 48 hours: { removed, bytes, kept }. Each as it was when it was set aside
// (the same stamp, so no checkout and nothing written since), in use by nobody, logged before it goes;
// none while a project is moving.
export function pruneSweep(look) {
  const due = pruneHeld().filter((h) => Date.parse(h.due) <= Date.now());
  const r = { removed: 0, bytes: 0, kept: 0 };
  if (!due.length) return r;
  let x = look(), at = Date.now();
  if (pruneMoving(x.roots)) return { ...r, kept: due.length };
  for (const h of due) {
    if (Date.now() - at >= 2000) { x = look(); at = Date.now(); }
    if (h.count !== undefined) { const b = pruneSweepBatch(h, x); for (const k of Object.keys(b)) r[k] += b[k]; continue; }
    const why = !x.all || pruneLive(x, h.path) ? 'in use' : pruneWalk(h.path, 0).stamp !== h.stamp ? 'it changed since it was set aside' : null;
    if (why) { r.kept++; pruneLogAct(`kept set aside ${h.from} (${h.id}): ${why}`); continue; }
    if (!pruneLogAct(`about to remove ${h.class} ${h.from} (${h.id}), set aside ${h.at}`)) return r;
    try { fs.rmSync(path.join(h.q, h.id), { recursive: true, force: true }); pruneNote(h.q, { id: h.id, op: 'gone', at: nowIso() }); r.removed++; r.bytes += h.bytes; } catch (e) { r.kept++; pruneLogAct(`not removed ${h.from} (${h.id}): ${e.code ?? e.message}`); }
  }
  return r;
}
// machine prune --restore: with nothing more, lists what is held, run by run; with an id, the path it had,
// or a run, puts back that one, what came from there (or one entry of a batch), or all the run took.
// What is put back is left alone from then on, until it is written to (pruneRestored).
export const PRUNE_LIST_MAX = 10;
export function pruneRestore(what) {
  const held = pruneHeld();
  if (what === null) {
    if (flags.json) return json(held.map(({ q, path: p, stamp, op, ...h }) => h));
    for (const [run, hs] of pruneBy(held, (h) => h.run ?? '?')) {
      out(`${run}  ${plural(hs.length, 'item')}, ${pruneSize({ bytes: hs.reduce((n, h) => n + h.bytes, 0) })}, set aside ${hs[0].at.slice(0, 16)}Z`);
      for (const [k, es] of pruneBy(hs, (h) => `${h.class} in ${path.dirname(h.from)}`)) {
        for (const h of es.slice(0, PRUNE_LIST_MAX)) out(`  ${h.id} ${h.class.padEnd(22)} ${pruneSize(h).padStart(8)}  ${h.count === undefined ? '' : `${pruneEntries(h.count)} of `}${pruneShort(h.from)}  (goes after ${h.due.slice(0, 16)}Z)`);
        if (es.length > PRUNE_LIST_MAX) out(`  … and ${es.length - PRUNE_LIST_MAX} more ${pruneShort(k)} (--json lists every one)`);
      }
    }
    return out(held.length ? `${plural(held.length, 'item')} set aside: machine prune --restore <id | the path it had | run> puts it back` : 'nothing is set aside');
  }
  let picks;
  if (PRUNE_ID.test(what)) picks = held.filter((h) => h.id === what).map((h) => [h]);
  else if (PRUNE_RUN_ID.test(what)) picks = held.filter((h) => h.run === what).map((h) => [h]);
  else {
    const p = path.resolve(what), at = path.join(realPathMade(path.dirname(p)), path.basename(p));
    // a cache's folder: all of it that is held; else the newest with that path, alone or in a batch
    const all = held.filter((h) => (h.count === undefined ? PRUNE_REBUILT.has(h.class) && path.dirname(h.from) === at : h.from === at)), one = held.filter((h) => (h.count === undefined ? h.from === at : h.from === path.dirname(at) && pruneThere(path.join(h.path, path.basename(at))))).at(-1);
    picks = all.length ? all.reverse().map((h) => [h]) : one ? [one.count === undefined ? [one] : [one, [path.basename(at)]]] : [];
  }
  if (!picks.length) die(`machine prune --restore: nothing set aside has the id, path or run ${pruneShort(what)} (machine prune --restore lists them)`);
  const not = [];
  for (const [h, names] of picks) {
    const from = names ? path.join(h.from, names[0]) : h.from, n = names || h.count === undefined ? '' : `${pruneEntries(h.count)} of `;
    if (!pruneLogAct(`about to restore ${n}${from} (${h.id})`)) die('machine prune --restore: the log can\'t be written');
    const why = prunePutBack(h, 'restored', names ?? null);
    if (why) { not.push(`${h.id} not put back: ${why}; it is still at ${h.path}`); pruneLogAct(`not restored ${from} (${h.id}): ${why}`); } else if (picks.length <= 20) out(`put back ${n}${from}`);
  }
  if (picks.length > 20) out(`put back ${picks.length - not.length} of ${picks.length}`);
  if (not.length) die(`machine prune --restore: ${not.slice(0, 5).join('; ')}${not.length > 5 ? `; and ${not.length - 5} more` : ''}`);
}
// REPORT findings of one class whose processes share a living parent, or (re-parented) one session scratch, as one line
export function pruneByParent(findings, x) {
  // a living parent's, or (re-parented) a session scratch's: what started them, or where they run
  const by = pruneBy(findings, (f) => (f.safe || f.pid === undefined ? f : f.ppid ? `${f.class} ${f.ppid}` : f.scratch_key ? `${f.class} key ${f.scratch_root} ${f.scratch_key}` : f));
  return [...by.values()].map((fs2) => {
    if (fs2.length === 1) return fs2[0];
    const [f] = fs2, par = f.ppid ? x.all?.get(f.ppid) : null, names = [...new Set(fs2.map((g) => g.what.replace(/ \(pid \d+\).*$/, '')))];
    const pids = `pids ${fs2.slice(0, 10).map((g) => g.pid).join(', ')}${fs2.length > 10 ? ' …' : ''}`;
    return { ...f, what: `${fs2.length} ${names.slice(0, 3).join(', ')} ${f.ppid ? `under ${par?.comm ?? '?'} (pid ${f.ppid})` : `in ${pruneKeyPlace(x, f.scratch_key).name}'s scratch`}`, where: f.ppid ? f.where : path.join(f.scratch_root, f.scratch_key), pids: fs2.map((g) => g.pid), rss: fs2.reduce((n, g) => n + (g.rss ?? 0), 0), cores: fs2.reduce((n, g) => n + (g.cores ?? 0), 0), age_s: Math.max(...fs2.map((g) => g.age_s ?? 0)), why: f.ppid ? `${pids}, all started by it; the first: ${f.why}` : `${pids}, their parents gone, all under ${f.scratch_key}; the first: ${f.why}` };
  });
}
// The survey, and with apply the acts: { v, at, apply, box, quick, findings, totals }.
//   quick   the process classes and the agents alone: no CPU sample, no git, and no du (sizes from the cache)
//   deep    the daily run, detached: du has no time budget, so every SAFE finding has its size
// the groups whose lines are of files, so one with no size (or a lower bound) is counted for the total's note
export const PRUNE_DISK_GROUPS = new Set(['a', 'b', 'e']);
export const PRUNE_QUICK_CLASSES = ['kit-test-leak', 'process-orphan', 'tool-orphan', 'process-scratch-live', 'process-gone-folder', 'agent-orphan', 'agent-unattended', 'agent-long', 'agent-idle', 'subagent-unattended', 'transcript-unowned', 'pane-unknown', 'spring-orphan', 'spring-idle', 'follower-orphan', 'tmux-leak', 'port-orphan', 'port-stray', 'zombie-old', 'test-long', 'pane-gone-folder', 'sensor-stale', 'watchman-root', 'watchman-repo', 'kit-poll', 'daemon-duplicate'];
export function pruneRun({ apply = false, only = null, quick = false, deep = false } = {}) {
  if (deep) pruneDuBudget.left = Infinity;
  // reading folders whole (pruneWalk) has the same budget of time as du; what it doesn't reach is reported
  pruneWalkBudget.until = deep ? Infinity : Date.now() + pruneK('WALK_MS', PRUNE_DU_BUDGET_MS);
  const ids = only ?? (quick ? PRUNE_QUICK_CLASSES : null);
  const x = pruneContext({ quick, deep, asked: ids });
  const rules = PRUNE_RULES.filter((r) => !ids || ids.includes(r.id));
  const findings = pruneByParent(pruneGuard(rules.flatMap((r) => { try { return r.match(x); } catch (e) { return [pruneFinding({ id: 'unknown', group: 'f' }, { what: `rule ${r.id}`, where: '-', age_s: null, why: `the rule failed: ${pruneShort(firstLine(e.message))}` })]; } }), x), x);
  // every SAFE file finding and every worktree gets its size (du, or the cache), before anything is removed
  const unsized = findings.filter((f) => (f.safe || f.class.startsWith('worktree-')) && f.pid === undefined && !Number.isFinite(f.bytes));
  const of = (f) => (f.items ? f.items.map((i) => i.where) : [f.where]);
  const sizes = x.du(unsized.flatMap(of));
  for (const f of unsized) { const got = of(f).map((q) => sizes.get(q)).filter(Number.isFinite); f.bytes = got.length ? got.reduce((n, b) => n + b, 0) : null; Object.assign(f, pruneUnsized(of(f), sizes)); }
  // a report writes nothing on the machine, not even its sizes: only its own token counts (pruneTokens)
  pruneTokenSave();
  if (!quick && (apply || deep)) pruneSizesSave(x.sizes);
  let swept = { removed: 0, bytes: 0, kept: 0 };
  if (apply) {
    pruneWalkBudget.until = Infinity;
    for (const f of findings.filter((y) => y.safe)) {
      f.done = pruneAct(f, () => pruneContext({ fresh: true, asked: [f.class] }));
      pruneLogAct(`${f.done} ${f.class} ${f.what} at ${f.where}: ${f.why}`);
    }
    // what has been set aside long enough goes now (a full run only)
    if (!only && !quick) { swept = pruneSweep(() => pruneContext({ fresh: true })); pruneTrim(); }
  }
  // the biggest first, SAFE before REPORT
  const weight = (f) => (Number.isFinite(f.bytes) ? f.bytes : 0) + (Number.isFinite(f.rss) ? f.rss : 0);
  findings.sort((a, b) => Number(b.safe) - Number(a.safe) || weight(b) - weight(a));
  const safe = findings.filter((f) => f.safe);
  const gone = (f) => /^(set aside|removed|stopped)/.test(f.done ?? '');
  // what an act set aside is the sizes of the items it moved: a group acted on in part stays reclaimable for the rest
  const aside = safe.reduce((n, f) => n + (f.aside_bytes ?? 0), 0);
  // the manifest can be long: a quick run (the tick's, every 10 minutes) moves no file and doesn't read it
  const inHold = quick && !aside ? null : pruneHeld();
  const held = safe.reduce((n, f) => n + (f.pid === undefined && Number.isFinite(f.bytes) ? f.bytes : 0), 0);
  const totals = {
    findings: findings.length, safe: safe.length, report: findings.length - safe.length,
    reclaimable_bytes: Math.max(0, held - aside), reclaimable_processes: safe.filter((f) => f.pid !== undefined && !gone(f)).length,
    set_aside: safe.reduce((n, f) => n + (f.aside ?? 0), 0), set_aside_items: safe.reduce((n, f) => n + (f.aside_items ?? 0), 0), kept_aside: safe.reduce((n, f) => n + (f.kept_aside ?? 0), 0), set_aside_bytes: aside, quarantined: inHold?.length ?? null, quarantined_bytes: inHold?.reduce((n, h) => n + (Number.isFinite(h.bytes) ? h.bytes : 0), 0) ?? null,
    freed_bytes: swept.bytes, removed: swept.removed, unmeasured: findings.reduce((n, f) => n + (f.unmeasured ?? 0), 0), unsized_lines: findings.filter((f) => f.pid === undefined && PRUNE_DISK_GROUPS.has(f.group) && f.class !== 'worktree-unread' && (!Number.isFinite(f.bytes) || f.unsized)).length, stopped: findings.filter((f) => /^stopped/.test(f.done ?? '')).length, failed: findings.filter((f) => /^(failed|not stopped)/.test(f.done ?? '')).length,
  };
  return { v: 1, at: nowIso(), apply, box: onBox(), quick, ...(x.rootsFrom ? { roots_from: x.rootsFrom } : {}), unattended_minutes: x.budgetMin, findings, totals, quarantine: (inHold ?? []).map(({ id, class: c, from, bytes, at, due }) => ({ id, class: c, from, bytes, at, due })), track: x.track };
}
// The sizes du read, kept between runs so the next one needn't ask again: ~/.devteam/prune-sizes-<port>.json
export const pruneSizesFile = () => path.join(os.homedir(), '.devteam', `prune-sizes-${HUB_PORT}.json`);
export function pruneSizesLoad() {
  const m = new Map();
  try { for (const [q, v] of Object.entries(readJson(pruneSizesFile()).sizes ?? {})) if (Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]) && Date.now() - v[1] < 7 * PRUNE_DAY_MS) m.set(q, v); } catch {}
  return m;
}
export function pruneSizesSave(m) {
  const keep = [...m].sort((a, b) => b[1][1] - a[1][1]).slice(0, 20000);
  try { writeJson(pruneSizesFile(), { v: 1, sizes: Object.fromEntries(keep) }); } catch {}
}
// What a full run leaves for the hub, the Built in table and each project's tick: the totals, when it
// ended, and each finding that needs a project (its REPORT lines), by its key
// (class, place, pid), so a tick prints each once.
export function pruneWriteState(r) {
  const needs = r.findings.filter((f) => f.root && !f.safe).slice(0, 500).map((f) => ({ root: realPath(f.root), key: [f.class, f.where, f.pid ?? ''].join('|'), line: pruneLine(f) }));
  let was = {};
  try { was = readJson(pruneStateFile()); } catch {}
  const keep = (k) => (r.track && Object.keys(r.track[k] ?? {}).length ? r.track[k] : isObj(was?.[k]) ? was[k] : {});
  writeJson(pruneStateFile(), { v: 1, at: r.at, apply: r.apply, reclaimable_bytes: r.totals.reclaimable_bytes, reclaimable_processes: r.totals.reclaimable_processes, removed: r.totals.removed, set_aside: r.totals.set_aside, quarantined_bytes: r.totals.quarantined_bytes, stopped: r.totals.stopped, report: r.totals.report, needs, logs: keep('logs'), transcripts: keep('transcripts'), disk_free: r.track?.disk_free ?? was?.disk_free ?? null });
}
// After a partial --apply (--only, --quick, the tick's): the last full run's totals less
// what this one set aside and stopped; its time, its needs and the duty's clock stay as they were.
export function pruneStateLess(r) {
  const file = pruneStateFile();
  withLock(file, () => {
    let st;
    try { st = readJson(file); } catch { return; }
    if (!isObj(st) || typeof st.at !== 'string') return;
    const less = (a, b) => (Number.isSafeInteger(a) ? Math.max(0, a - b) : a);
    const stopped = r.findings.filter((f) => f.pid !== undefined && /^stopped/.test(f.done ?? '')).length;
    writeJson(file, { ...st, reclaimable_bytes: less(st.reclaimable_bytes, r.totals.set_aside_bytes), quarantined_bytes: r.totals.quarantined_bytes ?? st.quarantined_bytes, reclaimable_processes: less(st.reclaimable_processes, stopped) });
  });
}
export function machinePrune() {
  if (positional[1] !== undefined) die(machineUsage, 2);
  const apply = !!flags.apply, quick = !!flags.quick;
  if (apply || flags.duty || flags.restore) {
    const role = process.env.DEVTEAM_ROLE;
    if (['worker', 'planner', 'responder', 'session'].includes(role)) die(`machine prune --apply or --restore: the operator's, Upkeep's or the owner's, not from a ${role} session`);
  }
  if (flags.duty) return pruneDutyRun();
  if (flags.restore) return pruneRestore(flags.restore === true ? null : String(flags.restore));
  const only = flagStr('only') ? flagStr('only').split(',').map((c) => c.trim()).filter(Boolean) : null;
  const bad = (only ?? []).filter((c) => !PRUNE_RULES.some((r) => r.id === c));
  if (bad.length) die(`machine prune --only: no class ${bad.join(', ')}; the classes: ${PRUNE_RULES.map((r) => r.id).join(', ')}`, 2);
  const r = pruneRun({ apply, only, quick });
  if (apply) { if (only || quick) pruneStateLess(r); else pruneWriteState(r); }
  delete r.track;
  let deep = null;
  if (quick) { try { const st = readJson(pruneStateFile()); if (typeof st.at === 'string') deep = { at: st.at, reclaimable_bytes: st.reclaimable_bytes, reclaimable_processes: st.reclaimable_processes }; } catch {} }
  if (flags.json) return json({ ...r, ...(quick ? { last_full: deep } : {}), classes: PRUNE_RULES.map(({ id, group, safe, rule, does }) => ({ id, group, safe, rule, does: does ?? null })) });
  if (r.roots_from) out(`prune: ${r.roots_from}`);
  for (const f of r.findings) out(pruneLine(f));
  const t = r.totals;
  out(`prune${quick ? ' (quick: processes and agents)' : ''}: ${plural(t.findings, 'finding')}; reclaimable ${pruneGb(t.reclaimable_bytes)}${t.unmeasured ? ` (and ${t.unmeasured} more that may go, not read whole: each line says why)` : ''} and ${pruneProcesses(t.reclaimable_processes)} (SAFE); ${t.report} to report${t.unsized_lines ? ` (${plural(t.unsized_lines, 'line')} of files with no size yet, or only a part of it, "at least")` : ''}${apply ? `; set aside ${t.set_aside} ${t.set_aside === 1 ? 'file or folder' : 'files or folders'} (${pruneGb(t.set_aside_bytes)}) as ${plural(t.set_aside_items, 'item')}${t.kept_aside ? `, and kept ${t.kept_aside} set aside that couldn't be put back` : ''}, stopped ${t.stopped}, failed ${t.failed}; freed ${pruneGb(t.freed_bytes)} (${t.removed} set aside earlier) (logged in ${pruneLogFile()})` : '; nothing was changed (--apply acts on the SAFE ones)'}`);
  if (t.quarantined) out(`set aside, not yet freed: ${pruneGb(t.quarantined_bytes)} in ${plural(t.quarantined, 'item')}, each removed 48 hours after it went (machine prune --restore lists them, --restore <id | path | run> puts them back)`);
  if (quick) out(deep ? `the last full run (${deep.at.slice(0, 16)}Z): ${pruneGb(deep.reclaimable_bytes ?? 0)} and ${pruneProcesses(deep.reclaimable_processes ?? 0)} reclaimable` : 'no full run yet on this machine: the daily one sizes the disk; machine prune without --quick sizes it by hand');
}
// Upkeep's prune duty: once a day per machine, from whichever project's tick comes first, never
// paused with Upkeep. The run itself goes in the background (pruneDutyStart), nice and at idle IO, one
// a machine at a time (a lock naming its pid), and stamps the state only when it ends, so one that was
// killed runs again. On a box it acts (machine prune --apply); elsewhere it reports, unless every
// project on the machine sets prune_off_box true: one project's setting never decides for another's. It runs where the machine's real hub port is (4320) or with
// DEVTEAM_PRUNE_DUTY=on, as box health samples, so no test fixture's tick runs it unasked.
export function pruneApplies() {
  if (onBox()) return true;
  if (!commonDir || loadSettings().prune_off_box !== true) return false;
  const here = realPath(mainRoot);
  return machineProjects().filter(isAdopted).every((r) => realPath(r) === here || (projectKit(r, ['settings', '--get', 'prune_off_box']) ?? '').trim() === 'true');
}
export const pruneDutyLockFile = () => path.join(os.homedir(), '.devteam', `prune-run-${HUB_PORT}.json`);
// the run going now: { pid, at } while its process lives, else null
export function pruneDutyGoing() {
  let l;
  try { l = readJson(pruneDutyLockFile()); } catch { return null; }
  if (!isObj(l) || !Number.isInteger(l.pid)) return null;
  const st = procStat(pruneProcRead(`/proc/${l.pid}/stat`) ?? '');
  return (st && st.start === l.start) || (!st && l.start === null && pidAlive(l.pid)) ? l : null;
}
export function pruneDuty() {
  if (!(HUB_PORT === 4320 || process.env.DEVTEAM_PRUNE_DUTY === 'on')) return;
  let last = NaN;
  try { last = Date.parse(readJson(pruneStateFile()).at); } catch {}
  const due = !(Number.isFinite(last) && last <= Date.now() && Date.now() - last < PRUNE_DAY_MS);
  if (due) pruneDutyStart(); else pruneTick();
  pruneNeedsHere();
}
// Starts the daily run in the background unless one goes or started in the last 30 minutes (a killed
// one runs again after that).
export function pruneDutyStart() {
  const file = pruneDutyLockFile();
  const started = withLock(file, () => {
    if (pruneDutyGoing()) return null;
    let l = null;
    try { l = readJson(file); } catch {}
    const tried = Date.parse(l?.at ?? '');
    if (Number.isFinite(tried) && tried <= Date.now() && Date.now() - tried < pruneK('RETRY_S', 1800) * 1000) return null;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const log = fs.openSync(pruneLogFile(), 'a');
    const ionice = ['/usr/bin/ionice', '/bin/ionice'].find((q) => fs.existsSync(q));
    const argv = ['-n', '19', ...(ionice ? [ionice, '-c', '3'] : []), process.execPath, process.argv[1], 'machine', 'prune', '--duty'];
    const child = spawn('nice', argv, { cwd: mainRoot, env: process.env, detached: true, stdio: ['ignore', log, log] });
    child.on('error', () => {});
    child.unref();
    fs.closeSync(log);
    const start = procStat(pruneProcRead(`/proc/${child.pid}/stat`) ?? '')?.start ?? null;
    writeJson(file, { v: 1, pid: child.pid ?? null, start, at: nowIso() });
    return child.pid;
  });
  if (started) out(`prune (daily): running in the background (pid ${started}, nice, idle IO); its report and what needs you come at a later tick`);
}
// The entry's cache of compiled code (cli.mjs, cacheFolder; kit-1754), which Node never clears: past max bytes, the
// kits used longest ago lose their entries, until it is under; never this kit's own. A kit's last use is its folder's
// date, which a start sets at most once a day (a disk may keep no access times). Only files named as Node names its
// entries, in folders named as the entry and Node name theirs, the kit's own each a real folder of this user's, mode
// 0700, inside HOME, with every folder above them up to HOME this user's and writable by no one else;
// XDG_CACHE_HOME counts inside HOME only. All as for the entry. An entry that goes is compiled again at
// that kit's next start. A kit's folder stays when it is emptied: a start may have just checked it, and Node would
// make it again with a looser mode, which the entry then refuses. Returns { freed, failed }: the bytes, and what went wrong in words.
export function compileCacheTrim(max = 128 * 1024 * 1024) {
  const r = { freed: 0, failed: [] };
  const uid = process.getuid?.(), home = process.env.HOME;
  if (uid === undefined || !home || !path.isAbsolute(home)) return r;
  // fn's answer; what is already gone is no failure, anything else is said
  const tried = (fn, none) => { try { return fn(); } catch (e) { if (e.code !== 'ENOENT') r.failed.push(firstLine(e.message)); return none; } };
  const held = (d) => { const st = fs.lstatSync(d); return st.isDirectory() && st.uid === uid && (st.mode & 0o777) === 0o700 ? st : null; };
  const within = (d, kind, re) => tried(() => fs.readdirSync(d, { withFileTypes: true }).filter((e) => e[kind]() && re.test(e.name)).map((e) => path.join(d, e.name)), []);
  const trim = (cache) => {
    const top = fs.realpathSync.native(home), real = fs.realpathSync.native(cache), dir = path.join(real, 'devteam', 'compile');
    const alone = (d) => { const st = fs.statSync(d); return st.uid === uid && !(st.mode & 0o022) && (d === top || alone(path.dirname(d))); };
    if (!real.startsWith(top + path.sep) || !alone(real) || !held(path.dirname(dir)) || !held(dir)) return;
    const own = crypto.createHash('sha256').update(fs.realpathSync.native(here)).digest('hex').slice(0, 16);
    const kits = [];
    for (const at of within(dir, 'isDirectory', /^[0-9a-f]{16}$/)) {
      const st = tried(() => held(at), null);
      if (!st) continue;
      const nodes = within(at, 'isDirectory', /^v\d+\.\d+\.\d+[\w.-]*$/);
      const files = nodes.flatMap((v) => within(v, 'isFile', /^[0-9a-f]{8}(\.\w{6})?$/)).map((f) => ({ f, size: tried(() => fs.lstatSync(f).size, 0) }));
      kits.push({ at, nodes, files, used: st.mtimeMs });
    }
    let size = kits.reduce((n, k) => n + k.files.reduce((m, x) => m + x.size, 0), 0);
    for (const k of kits.sort((a, b) => a.used - b.used)) {
      if (path.basename(k.at) === own) continue;
      if (size <= max) continue;
      for (const { f, size: n } of k.files) tried(() => { fs.unlinkSync(f); size -= n; r.freed += n; });
      for (const v of k.nodes) { try { fs.rmdirSync(v); } catch {} } // one that still holds something stays
    }
  };
  for (const d of new Set([process.env.XDG_CACHE_HOME, path.join(home, '.cache')])) if (d && path.isAbsolute(d)) tried(() => trim(d));
  return r;
}
// The background run (machine prune --duty): one at a time on the machine, its state written at the end.
export function pruneDutyRun() {
  const file = pruneDutyLockFile();
  const mine = withLock(file, () => {
    const going = pruneDutyGoing();
    if (going && going.pid !== process.pid) return false;
    writeJson(file, { v: 1, pid: process.pid, start: procStat(pruneProcRead(`/proc/${process.pid}/stat`) ?? '')?.start ?? null, at: nowIso() });
    return true;
  });
  if (!mine) { out('prune (daily): another run is going on this machine; left to it'); return; }
  const apply = pruneApplies();
  const r = pruneRun({ apply, deep: true });
  const cc = compileCacheTrim();
  const parts = [...(cc.freed ? [`${Math.round(cc.freed / 1048576)} MiB dropped`] : []), ...(cc.failed.length ? [`${plural(cc.failed.length, 'failure')}, first: ${pruneShort(cc.failed[0])}`] : [])];
  const compiled = parts.length ? `; compiled code: ${parts.join(', ')}` : '';
  pruneWriteState(r);
  pruneLogAct(`duty ran (${apply ? 'apply' : 'report only'}): ${r.totals.findings} finding(s), ${r.totals.set_aside} set aside, ${r.totals.removed} removed, ${r.totals.stopped} stopped, ${r.totals.report} to report${compiled}`);
  out(`prune (daily, ${apply ? 'acted' : 'report only'}): set aside ${r.totals.set_aside}, removed ${r.totals.removed}, stopped ${r.totals.stopped}; freed ${pruneGb(r.totals.freed_bytes)}, ${pruneGb(r.totals.quarantined_bytes)} set aside; reclaimable ${pruneGb(r.totals.reclaimable_bytes)} and ${pruneProcesses(r.totals.reclaimable_processes)}; ${r.totals.report} to report (machine prune lists them)${compiled}`);
  // left behind by a run that died: its time keeps the next one half an hour off, not every tick
  try { if (readJson(file).pid === process.pid) fs.rmSync(file, { force: true }); } catch {}
}
// Between the daily runs, every 10 minutes from whichever tick comes first: the SAFE process classes
// alone (a restart clears them and tests leak them again within hours), no CPU sample, no du, no git.
export const PRUNE_TICK_CLASSES = ['kit-test-leak', 'tmux-leak', 'watchman-root'];
export function pruneTick() {
  const file = path.join(os.homedir(), '.devteam', `prune-tick-${HUB_PORT}.json`);
  const due = withLock(file, () => {
    let last = NaN;
    try { last = Date.parse(readJson(file).at); } catch {}
    if (Number.isFinite(last) && last <= Date.now() && Date.now() - last < pruneK('TICK_S', 600) * 1000) return false;
    writeJson(file, { v: 1, at: nowIso() });
    return true;
  });
  if (!due) return;
  try {
    const r = pruneRun({ apply: pruneApplies(), only: PRUNE_TICK_CLASSES, quick: true });
    const acted = r.findings.filter((f) => f.done && !/^skipped/.test(f.done));
    if (acted.length) { pruneStateLess(r); out(`prune (tick): ${acted.map((f) => `${f.done} ${f.class} ${pruneShort(f.what)}`).join('; ')}`); }
  } catch (e) { warn(`prune: the tick's process check failed: ${firstLine(e.message)}`); }
}
// What the machine's last full run found for this project, each finding once (by its key, so the same
// ask isn't printed after every daily run). Its finished worktrees are its own tick's to tidy.
export function pruneNeedsHere() {
  { // First this project's sessions that are held (session-bounds@1, 7), at every tick until they are cleared. Each line has its
    // name only when that gives its id for this very project.
    const C = boundsCommand, h = C.holds(path.dirname(memoryFile())), root = realPath(mainRoot), now = Date.now();
    if (h.problem) warn(`${h.problem}: whether a session is held can't be told`);
    const mine = h.problem || h.off ? [] : [...new Map(h.stops.map((l) => [l.session, l])).values()].filter((l) => l.name && sessionBounds.id(l.kind, root, l.name) === l.session && h.of({ id: l.session, kind: l.kind }, now).held);
    for (const l of mine) out(`held: ${l.kind} ${l.name} is ${C.why(h, { id: l.session, kind: l.kind }, now).join(' ')}. Fix the cause, then start it with: ${l.kind} ${l.name} --resume --cleared "<what changed>"`);
  }
  let st;
  try { st = readJson(pruneStateFile()); } catch { return; }
  if (!isObj(st) || !Array.isArray(st.needs)) return;
  const here = realPath(mainRoot);
  const mine = st.needs.filter((n) => isObj(n) && n.root === here && typeof n.line === 'string' && typeof n.key === 'string');
  const seenFile = runPath('prune-seen.json');
  let seen = [];
  try { const j = readJson(seenFile); if (Array.isArray(j.keys)) seen = j.keys; } catch {}
  const fresh = mine.filter((n) => !seen.includes(n.key));
  try { writeJson(seenFile, { v: 1, keys: mine.map((n) => n.key) }); } catch {}
  if (!fresh.length) return;
  out(`prune: ${plural(fresh.length, 'thing')} on this machine need${fresh.length === 1 ? 's' : ''} you (machine prune, ${String(st.at).slice(0, 16)}Z):`);
  for (const n of fresh.slice(0, 10)) out(`  ${pruneShort(n.line)}`);
  if (fresh.length > 10) out(`  … and ${fresh.length - 10} more: node docs/devteam/scripts/devteam.mjs machine prune`);
}
// The duty's row in the Built in table: the machine's last run, due a day after.
export function pruneDutyRow(sec, plus) {
  let st = null;
  try { st = readJson(pruneStateFile()); } catch {}
  const last = isObj(st) && typeof st.at === 'string' && Number.isFinite(Date.parse(st.at)) ? sec(st.at) : null;
  // never run here: nothing is due yet (the first tick on a hub machine runs it)
  const next = last ? plus(last, PRUNE_DAY_MS) : null;
  const did = isObj(st) && Number.isFinite(st.removed) ? ` Last run: ${Number.isFinite(st.set_aside) ? `set aside ${st.set_aside}, ` : ''}removed ${st.removed}, stopped ${st.stopped ?? 0}, ${st.report ?? 0} to report${st.apply ? '' : ' (report only)'}.` : '';
  return { name: 'prune', every: '1d', last_at: last, next_at: last ? plus(last, PRUNE_DAY_MS) : null, next_due: next, ...dutyState(next), note: `Prunes what the machine holds that nothing needs: leaked test processes, dead sessions' scratch, tools' leftovers; files are set aside for 48 hours first (machine prune).${did}`, setting: null };
}
/* machine-prune-run end */
