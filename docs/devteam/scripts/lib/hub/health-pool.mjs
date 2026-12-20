/* imports start */
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { BOX_HEALTH_FULL } from './health.mjs';
import { POOL_MAX_BYTES } from './health.mjs';
import { boxHealthIo } from './health.mjs';
import { boxHealthIoFull } from './health.mjs';
import { boxHealthIso } from './health.mjs';
import { boxHealthPresent } from './health.mjs';
import { boxHealthShare } from './health.mjs';
import { isNum } from '../probes.mjs';
import { memo } from '../graph.mjs';
import { memoryAtOk } from './memory.mjs';
import { memoryIsMap } from './memory.mjs';
import { modeOf } from '../holds.mjs';
import { out } from '../base.mjs';
import { planners } from '../panes.mjs';
import { poolProblem } from './health.mjs';
import { rest } from '../state.mjs';
import { safe } from '../box-pins.mjs';
/* imports end */
/* box-health-pool start */
// answer.pool (kit-842): every project's worker pool, read from its supervisor's
// run/cache/pool.json (pool@1), with each worker's CPU, memory and disk joined to it.
//
// Every 15 s of now() it reads again when a minute of now() has passed since the last read, or when
// ctx.roots() gives a new list (the first read follows the sampler's first read of the roots). A read,
// never two at once: ctx.scan() for the dashboards' hellos, then for each known root, one at a time,
// <root>/docs/devteam/run/cache/pool.json (at most 256 KB + 1 read; poolProblem judges it) and, for
// a root no hello answers for, whether its dashboard is slow or gone (below). Each file read is raced
// with 2 s of real(): one that hasn't answered keeps that root's last read (its at still ages it), and
// isn't asked again until it settles. At most two reads are out at once, across every project: while
// two are, a root whose read can't start keeps its last read too, so hung files never hold more than
// two of the hub's file threads. Each is a read of the hub's budget (boxHealthIo, kit-919) as well: one
// the budget can't start is late at once, the same way.
//
// A project's dashboard, from the hub's scan (which can't tell a refused port from a slow one):
//   up     a hello names the root: its port and its fleet's mode are the hello's
//   slow   no hello, but its port (the last hello's for the root, else its run/dashboard-port, or
//          while that read is late the port its last read had) takes a TCP connection, or doesn't
//          answer the connection within 1 s of real(): still counted, with that port and the last
//          hello's mode
//   none   no port known, the port refuses the connection, or another root's hello holds it: not
//          counted, and its rows have no port
// A project's ready, for answer.headroom and the parts after it:
//   not counted   dashboard none
//   0             its fleet is parked or drained (the hello's fleet.mode park or drain), whatever its
//                 file's age
//   unknown       no file, a file poolProblem refuses, or one whose at is over 15 minutes of real()
//                 old: its name is in ready_unknown, and its ready counts for nothing. A stale
//                 file's rows stay, marked by the project's at; a refused file gives none
//   its file's    otherwise
//
// part(ctx, parts) joins the last read with parts.processes (kit-837's result: places by root and
// worktree, outside, unattributed, strays; undefined without /proc or before two whole walks) and
// parts.disk ({ worktrees: [{ root, worktree, disk?, disk_at }] }, kit-838's), and gives, as the same
// object while none of them changed:
//   answer.pool       box-health@1's projects, allocated, recent, others and strays. A project's cpu
//                     and rss are every place under its root (worktrees, planners, its supervisor).
//                     A worker is the place <root>/.worktrees/<its name>: agent is whether the walk
//                     saw an agent there (false with no process there). others: planners are the
//                     .worktrees/plan-* places, supervisors the roots' own places, outside and
//                     unattributed the walk's. Without parts.processes: no cpu, rss, tests, agent,
//                     others or strays. tokens are pool@1's, its new_hour as per_hour, its prices left
//                     out. Each allocated worker keeps one point a minute of now() for an hour (at
//                     most 60: cpu, rss, disk, those known; none is added when no worker has any, so the
//                     object stays the same); recent rows have last: the CPU and memory of its
//                     worktree's processes when the walk last saw any there, and the disk when a du
//                     last gave one, while it held its slot (absent when this run saw none, as after
//                     a restart or a stop and start). allocated: most CPU first, at most 60; recent: newest first, those
//                     left in 24 hours of real(), at most 20
//   answer.headroom   ready (over the projects counted and known), ready_unknown (their names)
//   projects          [{ root, name, port?, dashboard, mode, fresh, ready?, pool }] for the parts
//                     after it: pool is the file as read (pool@1), null when missing or refused
//   ready, ready_unknown   as in answer.headroom
// A process whose cmdline or cwd isn't read yet counts outside (kit-837), so a worker's figures can be
// low and outside high for a walk or two after the hub starts.
export const POOL_EVERY_MS = 15000, POOL_READ_MS = 60000, POOL_STALE_MS = 900000, POOL_KNOCK_MS = 1000, POOL_FILE_MS = 2000;
export const POOL_POINT_MS = 60000, POOL_POINTS = 60, POOL_HOUR_MS = 3600000, POOL_DAY_MS = 86400000;
export const POOL_ALLOCATED = 60, POOL_RECENT = 20, POOL_READS = 2;
export const boxHealthPool = (() => {
  let run = null;
  // a file's text, at most max bytes and one more (so poolProblem sees one over its size), or null
  const readCapped = async (file, max) => {
    let fh = null;
    try {
      fh = await fs.promises.open(file, fs.constants.O_RDONLY);
      const buf = Buffer.alloc(max + 1);
      const { bytesRead } = await fh.read(buf, 0, max + 1, 0);
      return buf.toString('utf8', 0, bytesRead);
    } catch { return null; } finally { await fh?.close().catch(() => {}); }
  };
  // a file read raced with 2 s of real(): its text, null, or late. At most two reads are ever out,
  // across every project and read (final-1 F1): a read still out goes on alone and keeps its place,
  // and one that can't start (its own still out, or two out) is late at once. So hung files hold at
  // most two of the threads every file read in the hub shares, as the sampler's volumes and the
  // processes walk do.
  const LATE = Symbol('late');
  const settled = (ctx, r, file, max) => {
    if (r.out.has(file) || r.out.size >= POOL_READS) { ctx.say("two file reads are out: a project whose read can't start keeps its last read"); return Promise.resolve(LATE); }
    // and a read of the hub's budget (kit-919): one that can't start is late too
    const read = boxHealthIo(file, () => readCapped(file, max));
    if (read === null) { if (boxHealthIoFull()) ctx.say(BOX_HEALTH_FULL); return Promise.resolve(LATE); }
    r.out.add(file);
    const p = read.finally(() => r.out.delete(file));
    let end = () => {};
    const late = new Promise((res) => { end = ctx.timeout(POOL_FILE_MS, () => res(LATE)); });
    return Promise.race([p, late]).finally(() => end());
  };
  // open (it takes a connection), slow (no answer in 1 s) or refused (anything else)
  const knock = (ctx, r, port) => new Promise((res) => {
    let done = false, end = () => {};
    const s = net.connect({ port, host: '127.0.0.1' });
    r.sockets.add(s);
    const settle = (v) => { if (done) return; done = true; end(); r.sockets.delete(s); s.destroy(); res(v); };
    end = ctx.timeout(POOL_KNOCK_MS, () => settle('slow'));
    s.once('connect', () => settle('open'));
    s.once('error', () => settle('refused'));
  });
  const portOf = (v) => (Number.isSafeInteger(v) && v >= 1 && v <= 65535 ? v : undefined);
  const modeOf = (h) => (h?.fleet?.mode === 'park' || h?.fleet?.mode === 'drain' ? h.fleet.mode : 'run');
  const read = async (ctx, r) => {
    const roots = ctx.roots();
    r.readAt = ctx.now(); r.rootsOf = roots;
    let list = [];
    try { list = await ctx.scan(); } catch { list = []; }
    if (run !== r || ctx.stopped()) return;
    const hellos = new Map();
    for (const h of Array.isArray(list) ? list : []) if (memoryIsMap(h) && typeof h.root === 'string' && portOf(h.port) && !hellos.has(h.root.replace(/\/+$/, ''))) hellos.set(h.root.replace(/\/+$/, ''), h);
    for (const [root, h] of hellos) r.hellos.set(root, { port: h.port, mode: modeOf(h) });
    const held = new Map([...hellos].map(([root, h]) => [h.port, root]));
    const files = [];
    for (const { root, name } of roots) {
      const run_ = path.join(root, 'docs', 'devteam', 'run');
      const text = await settled(ctx, r, path.join(run_, 'cache', 'pool.json'), POOL_MAX_BYTES);
      if (run !== r || ctx.stopped()) return;
      // this root's last read: kept by a read that is late
      const was = r.files.find((x) => x.root === root);
      let f;
      if (text === LATE) {
        // its last read stands (its at still ages it), or none
        f = { root, name, pool: was?.pool ?? null, refused: !!was?.refused };
        ctx.say("a project's pool.json did not answer within 2 s: its last read is kept");
      } else {
        const pool = text === null || poolProblem(text) ? null : JSON.parse(text);
        f = { root, name, pool, refused: text !== null && !pool };
      }
      const h = hellos.get(root);
      if (h) Object.assign(f, { dashboard: 'up', port: h.port, mode: modeOf(h) });
      else {
        const last = r.hellos.get(root);
        let saved;
        if (last?.port === undefined) { const t = await settled(ctx, r, path.join(run_, 'dashboard-port'), 16); saved = t === LATE ? was?.port : portOf(Number(t?.trim())); }
        const port = last?.port ?? saved;
        const how = port === undefined || (held.has(port) && held.get(port) !== root) ? 'refused' : await knock(ctx, r, port);
        if (run !== r || ctx.stopped()) return;
        Object.assign(f, how === 'refused' ? { dashboard: 'none', mode: last?.mode ?? 'run' } : { dashboard: 'slow', port, mode: last?.mode ?? 'run' });
      }
      files.push(f);
    }
    r.files = files;
    r.version++;
  };
  // pool@1's tokens as box-health@1's: new_hour is per_hour, prices and review hours are left out
  const tokensOf = (t) => {
    const out = { state: t.state };
    for (const k of ['reason', 'new', 'cached', 'points', 'reviews_new']) if (t[k] !== undefined) out[k] = t[k];
    if (t.state === 'measured' && t.new_hour !== undefined) out.per_hour = t.new_hour;
    return out;
  };
  const keyOf = (root, name) => `${root}\0${name}`;
  const build = (ctx, r, procs, disk) => {
    const real = ctx.real();
    const places = procs ? procs.places : [];
    const hasCpu = !!procs && procs.over_s !== undefined;
    const sum = (list) => {
      const out = { n: list.length, rss: list.reduce((a, p) => a + p.rss, 0) };
      if (hasCpu) out.cpu = list.reduce((a, p) => a + (p.cpu ?? 0), 0);
      return out;
    };
    const diskOf = (root, name) => (Array.isArray(disk?.worktrees) ? disk.worktrees.find((d) => d?.root === root && d?.worktree === name) : undefined);
    const projects = [], allocated = [], recent = [], forParts = [];
    let ready = 0;
    const unknown = [];
    for (const f of r.files) {
      const fresh = !!f.pool && real - Date.parse(f.pool.at) <= POOL_STALE_MS;
      const counted = f.dashboard !== 'none';
      const parked = f.mode === 'park' || f.mode === 'drain';
      const known = parked || fresh;
      const own = procs ? sum(places.filter((p) => p.root === f.root)) : null;
      const row = { name: f.name };
      if (f.port !== undefined) row.port = f.port;
      if (f.pool) {
        row.at = f.pool.at; row.workers = f.pool.workers.length; row.planners = f.pool.planners;
        if (f.pool.cap !== undefined) row.cap = f.pool.cap;
      }
      let mine;
      if (counted && known) { mine = parked ? 0 : f.pool.ready; row.ready = mine; ready += mine; } else if (counted) unknown.push(f.name);
      if (own) { if (hasCpu) row.cpu = own.cpu; row.rss = own.rss; }
      projects.push(row);
      forParts.push({ root: f.root, name: f.name, ...(f.port !== undefined ? { port: f.port } : {}), dashboard: f.dashboard, mode: f.mode, fresh, ...(mine !== undefined ? { ready: mine } : {}), pool: f.pool });
      if (!f.pool) continue;
      const at = f.port !== undefined ? { port: f.port } : {};
      for (const w of f.pool.workers) {
        const a = { project: f.name, ...at, name: w.name };
        for (const k of ['title', 'phase', 'since']) if (w[k] !== undefined) a[k] = w[k];
        // what the walk and the du saw of it, for recent's last: a worktree with no process gives none
        const seen = {};
        if (procs) {
          const p = places.find((x) => x.root === f.root && x.worktree === w.name);
          if (p) { if (p.cpu !== undefined) seen.cpu = p.cpu; seen.rss = p.rss; }
          a.agent = (p?.agents ?? 0) > 0;
          if (hasCpu) a.cpu = p?.cpu ?? 0;
          a.rss = p?.rss ?? 0;
          a.tests = { n: p?.tests.n ?? 0, ...(hasCpu ? { cpu: p?.tests.cpu ?? 0 } : {}), rss: p?.tests.rss ?? 0 };
        }
        const d = diskOf(f.root, w.name);
        if (Number.isSafeInteger(d?.disk) && d.disk >= 0) a.disk = seen.disk = d.disk;
        if (d && memoryAtOk(d.disk_at)) a.disk_at = d.disk_at;
        a.tokens = tokensOf(w.tokens);
        const k = keyOf(f.root, w.name);
        const pts = r.points.get(k);
        if (pts?.length) a.points = pts.map((x) => ({ ...x }));
        allocated.push({ k, a, seen });
      }
      for (const w of f.pool.recent) {
        if (!(real - Date.parse(w.left_at) <= POOL_DAY_MS)) continue;
        const x = { project: f.name, ...at, name: w.name };
        if (w.title !== undefined) x.title = w.title;
        Object.assign(x, { left_at: w.left_at, why: w.why, tokens: tokensOf(w.tokens) });
        const last = r.last.get(keyOf(f.root, w.name));
        if (last) x.last = { ...last.use };
        recent.push(x);
      }
    }
    allocated.sort((x, y) => (y.a.cpu ?? -1) - (x.a.cpu ?? -1) || x.a.project.localeCompare(y.a.project) || x.a.name.localeCompare(y.a.name));
    recent.sort((x, y) => Date.parse(y.left_at) - Date.parse(x.left_at));
    const pool = { projects, allocated: allocated.slice(0, POOL_ALLOCATED).map((x) => x.a), recent: recent.slice(0, POOL_RECENT) };
    if (procs) {
      const others = {
        planners: sum(places.filter((p) => p.worktree?.startsWith('plan-'))),
        supervisors: sum(places.filter((p) => p.worktree === undefined)),
        outside: { n: procs.outside.n, ...(hasCpu ? { cpu: procs.outside.cpu ?? 0 } : {}), rss: procs.outside.rss },
      };
      if (procs.unattributed) others.unattributed = { cpu: procs.unattributed.cpu };
      pool.others = others;
      pool.strays = procs.strays;
    }
    const headroom = { ready, ...(unknown.length ? { ready_unknown: unknown } : {}) };
    return { answer: { pool, headroom }, projects: forParts, ready, ready_unknown: unknown, use: allocated };
  };
  return {
    start(ctx) {
      const r = { files: [], version: 0, readAt: -Infinity, rootsOf: null, reading: false, out: new Set(), hellos: new Map(), sockets: new Set(), points: new Map(), last: new Map(), pointAt: -Infinity, memo: null, given: undefined };
      run = r;
      ctx.every(POOL_EVERY_MS, async () => {
        if (r.reading || run !== r) return;
        if (ctx.roots() === r.rootsOf && ctx.now() - r.readAt < POOL_READ_MS) return;
        r.reading = true;
        try { await read(ctx, r); } finally { r.reading = false; }
      });
    },
    part(ctx, parts) {
      const r = run;
      if (!r || !r.files.length) return undefined;
      const procs = memoryIsMap(parts.processes) && Array.isArray(parts.processes.places) ? parts.processes : undefined;
      const disk = parts.disk;
      const now = ctx.now(), real = ctx.real();
      // a file turns stale with time alone: its freshness is part of what the answer is built from
      const stale = r.files.map((f) => (f.pool && real - Date.parse(f.pool.at) <= POOL_STALE_MS ? 1 : 0)).join('');
      const due = now - r.pointAt >= POOL_POINT_MS;
      const m = r.memo;
      const same = !!m && m.version === r.version && m.procs === procs && m.disk === disk && m.stale === stale;
      if (same && !due) return r.given;
      let got = build(ctx, r, procs, disk);
      // what was seen of each allocated worker: its last use, for recent, and a point a minute
      const live = new Set();
      let added = false;
      for (const { k, a, seen } of got.use) {
        live.add(k);
        const use = {};
        for (const f of ['cpu', 'rss', 'disk']) if (a[f] !== undefined) use[f] = a[f];
        if (Object.keys(seen).length) r.last.set(k, { at: real, use: { ...r.last.get(k)?.use, ...seen } });
        if (due && Object.keys(use).length) {
          added = true;
          const list = (r.points.get(k) ?? []).filter((x) => Date.parse(x.at) > now - POOL_HOUR_MS);
          list.push({ at: boxHealthIso(now), ...use });
          r.points.set(k, list.slice(-POOL_POINTS));
        }
      }
      for (const k of r.points.keys()) if (!live.has(k)) r.points.delete(k);
      for (const [k, v] of r.last) if (real - v.at > POOL_DAY_MS) r.last.delete(k);
      if (due) r.pointAt = now;
      // a minute with no point to add, and nothing else changed: the same object
      if (same && !added) return r.given;
      if (added) got = build(ctx, r, procs, disk);
      delete got.use;
      r.memo = { version: r.version, procs, disk, stale };
      r.given = got;
      return got;
    },
    stop() {
      if (run) for (const s of run.sockets) s.destroy();
      run = null;
    },
  };
})();
/* box-health-pool end */
/* box-health-claude start */
// answer.claude (kit-840): the cswap accounts, the burn rate over six hours, and whether the room
// lasts to the resets. Nothing is written, and cswap is never run here: accounts-tick's record is read.
//
// Every 15 s of now() it reads again once a minute of now() has passed since the last read (the first
// read follows the sampler's first read of the roots). A read: for each known root, one at a time,
// <root>/docs/devteam/run/accounts.json (at most 256 KB + 1), raced with 2 s of real(). At most two
// reads are out at once, never two of one file: a read that can't start (here, or in the hub's budget,
// boxHealthIo: kit-919), or hasn't answered in 2 s, keeps that file's last read. The record used is the freshest (by its at) whose capacity.list is a
// list, among those within 5 minutes of real() (one older, or ahead: a wrong clock, is dropped); with none, claude is absent (no cswap,
// an older kit's record, or a stopped tick). Each read that finds one adds a reading to the ring.
//
// A row is copied by named fields only (claudeRows), so no email or token can leave with it: a label
// with an @ (in any width), a control character or over 40 characters is "Account n".
//
// The ring holds the readings of the last six hours of now(), one a read. Burn (claudeBurn) is, per
// account, the sum of rises of its weekly percent over the highest reading so far of the same window,
// in points of one account-week. A window is new only when the reset time moves forward by more than
// an hour: cswap's times shift by a fraction of a second at each fetch, across a minute or an hour. A
// drop inside a window adds nothing; an absent reset time keeps the last seen; with none ever seen
// every rise counts. Accounts weigh equally unless every enabled account names a tier multiplier;
// then each weighs its tier over the mean tier, so "an account" stays the average one. The rate is the
// weighted burn over the hours the ring covers; under 30 minutes of readings it is measuring (no rate,
// no projection).
//
// projectClaude(accounts, rate, now) is the projection, for this part and the parts after it (park,
// room): capacity.list rows, points of an account-week an hour, and ms. It steps every 15 minutes to
// the last known reset, spending accounts as cswap's default best strategy does: the active one until
// 90%, then the one with the most room (100 less its higher window; on a tie, the sooner reset of
// that window, then the earliest slot), and
// the last tenth of each only when none is under 90%. An account is restored at its weekly reset (the
// next one a week on) and at its five-hour reset; one with a full per-model window, or a full
// five-hour window now, has no room until that resets (never, with no reset time). Disabled accounts
// and those that can't be read (no weekly percent, or a status that isn't ok) are left out: at_least
// is then true. It gives { lasts, runs_out_at, paused_until (the first step after running out with
// room again), next_reset_at (the earliest weekly reset after now), points [{ at, room }] (room in
// accounts' worth: the weekly room left of accounts that have room; at most 400: every change of
// direction, then evenly), switches [{ at, n }] (the account spent from, first the one it starts on, then
// each change), at_least }, or null with no reset ahead, or a rate that isn't 0 to 1e9. It looks at most
// 8 days ahead (a weekly reset is never further): a reset time past that, which only a garbled record
// gives, ends the steps at 8 days and doesn't come within them (task-3 F1).
// claudeSafeRate(accounts, now) is the highest rate, to 0.1, at which it lasts, or undefined when not
// even 0.1 does.
//
// part(ctx, parts) gives, as the same object until the next read:
//   answer.claude   accounts (enabled ones, at most 40: n, label, active, week_left, five_left,
//                   week_resets_at, five_resets_at, status), rate (absent while measuring),
//                   rate_hours, points (one a reading: at, room), projection (lasts, runs_out_at,
//                   next_reset_at, safe_rate, points; absent while measuring or with no reset ahead)
//   rows            the record's rows (claudeRows), rate, measuring, projection (projectClaude's),
//                   safe_rate (claudeSafeRate's), has_room (an account has room now)
export const CLAUDE_EVERY_MS = 15000, CLAUDE_READ_MS = 60000, CLAUDE_FRESH_MS = 300000, CLAUDE_FILE_MS = 2000, CLAUDE_READS = 2;
export const CLAUDE_MAX_BYTES = 262144, CLAUDE_RING_MS = 6 * 3600000, CLAUDE_MEASURING_MS = 1800000, CLAUDE_JUMP_MS = 3600000;
export const CLAUDE_STEP_MS = 900000, CLAUDE_POINTS = 400, CLAUDE_ACCOUNTS = 40, CLAUDE_LINE = 90;
export const CLAUDE_WEEK_MS = 7 * 86400000, CLAUDE_FIVE_MS = 5 * 3600000, CLAUDE_HOUR_MS = 3600000;
export const CLAUDE_AHEAD_MS = 8 * 86400000, CLAUDE_RATE_MAX = 1e9;
// capacity.list's rows, each built again from its named fields; null when it isn't a list
export function claudeRows(list) {
  if (!Array.isArray(list)) return null;
  const pct = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 ? v : undefined);
  const at = (t) => (memoryAtOk(t) ? t : undefined);
  const out = [], seen = new Set();
  for (const a of list) {
    if (!memoryIsMap(a) || !Number.isSafeInteger(a.n) || a.n < 1 || seen.has(a.n)) continue;
    seen.add(a.n);
    const label = typeof a.label === 'string' && a.label.trim() && a.label.length <= 40 && !/[@\p{C}]/u.test(a.label.normalize('NFKC')) ? a.label : `Account ${a.n}`;
    out.push(boxHealthPresent({
      n: a.n, label, active: a.active === true, disabled: a.disabled === true,
      status: typeof a.status === 'string' && /^[a-z][a-z0-9_-]{0,39}$/.test(a.status) ? a.status : undefined,
      week_pct: pct(a.week_pct), week_resets_at: at(a.week_resets_at),
      five_pct: pct(a.five_pct), five_resets_at: at(a.five_resets_at),
      models_full: Array.isArray(a.models_full) ? a.models_full.filter(memoryIsMap).map((m) => boxHealthPresent({ resets_at: at(m.resets_at) })) : [],
      tier: Number.isSafeInteger(a.tier) && a.tier > 0 && a.tier < 1000 ? a.tier : undefined,
    }));
  }
  return out;
}
// each account's weight: 1, or its tier over the mean tier when every enabled account names one
export function claudeWeights(rows) {
  const live = rows.filter((a) => !a.disabled);
  if (!live.length || !live.every((a) => a.tier)) return () => 1;
  const mean = live.reduce((s, a) => s + a.tier, 0) / live.length;
  return (a) => (a.tier ? a.tier / mean : 1);
}
// the burn in the ring, weighted, for the accounts of the latest rows
export function claudeBurn(ring, rows) {
  const w = claudeWeights(rows);
  let burn = 0;
  for (const a of rows) {
    if (a.disabled) continue;
    let hi, reset;
    for (const x of ring) {
      const r = x.rows.find((y) => y.n === a.n);
      if (r?.week_pct === undefined) continue;
      const at = r.week_resets_at === undefined ? reset : Date.parse(r.week_resets_at);
      if (hi === undefined || (at !== undefined && reset !== undefined && at - reset > CLAUDE_JUMP_MS)) hi = r.week_pct;
      else if (r.week_pct > hi) { burn += (r.week_pct - hi) * w(a); hi = r.week_pct; }
      reset = at;
    }
  }
  return burn;
}
// the accounts as the projection spends them: readable, enabled, with ok usage
export function claudeState(rows, now) {
  const w = claudeWeights(rows);
  const t = (s) => (s === undefined ? undefined : Date.parse(s));
  const live = rows.filter((a) => !a.disabled);
  const known = live.filter((a) => a.status === 'ok' && a.week_pct !== undefined);
  const acc = known.map((a) => {
    const x = { n: a.n, w: w(a), active: a.active, week: a.week_pct, weekAt: t(a.week_resets_at), five: a.five_pct ?? 0, fiveAt: t(a.five_resets_at) };
    if (a.models_full.length) x.models = a.models_full.every((m) => m.resets_at) ? Math.max(...a.models_full.map((m) => t(m.resets_at))) : Infinity;
    // a reset already past has happened: restored now, the next one a period on
    claudeRestore(x, now);
    return x;
  });
  return { acc, at_least: known.length < live.length };
}
// the next reset after now, a whole number of periods on, in one step however far back a garbled time
// is (final-1 F1)
export const claudeRoll = (at, period, now) => at + Math.ceil((now - at + 1) / period) * period;
export function claudeRestore(x, now) {
  if (x.weekAt !== undefined && x.weekAt <= now) { x.week = 0; x.weekAt = claudeRoll(x.weekAt, CLAUDE_WEEK_MS, now); }
  if (x.fiveAt !== undefined && x.fiveAt <= now) { x.five = 0; x.fiveAt = claudeRoll(x.fiveAt, CLAUDE_FIVE_MS, now); }
  if (x.models !== undefined && x.models <= now) delete x.models;
}
export const claudeHasRoom = (x) => x.week < 100 && x.five < 100 && x.models === undefined;
export const claudeRawRoom = (acc) => acc.reduce((s, x) => s + (claudeHasRoom(x) ? (x.w * (100 - x.week)) / 100 : 0), 0);
export const claudeRound = (n) => Number(n.toFixed(3));
// the room of a reading, in accounts' worth
export const claudeRoom = (rows, now) => claudeRound(claudeRawRoom(claudeState(rows, now).acc));
// at most CLAUDE_POINTS of the projection's points: the first, the last and every change of direction
// (on the room unrounded, so rounding is no turn), then evenly; room is rounded as they are sent
export function claudeThin(points) {
  const sent = (list) => list.map((p) => ({ at: p.at, room: claudeRound(p.room) }));
  if (points.length <= CLAUDE_POINTS) return sent(points);
  const sign = (i) => { const d = points[i + 1].room - points[i].room; return Math.abs(d) < 1e-9 ? 0 : Math.sign(d); };
  const keep = new Set([0, points.length - 1]);
  for (let i = 1; i < points.length - 1; i++) if (sign(i - 1) !== sign(i)) keep.add(i);
  const even = (list, n) => (n <= 0 || !list.length ? [] : n === 1 ? [list[Math.floor((list.length - 1) / 2)]] : Array.from({ length: n }, (_, j) => list[Math.round((j * (list.length - 1)) / (n - 1))]));
  let idx = [...keep].sort((a, b) => a - b);
  if (idx.length > CLAUDE_POINTS) idx = even(idx, CLAUDE_POINTS);
  else {
    const rest = points.map((_, i) => i).filter((i) => !keep.has(i));
    idx = [...idx, ...even(rest, CLAUDE_POINTS - idx.length)].sort((a, b) => a - b);
  }
  return sent([...new Set(idx)].map((i) => points[i]));
}
export function projectClaude(accounts, rate, now) {
  const rows = claudeRows(accounts);
  if (!rows || !(typeof rate === 'number' && rate >= 0 && rate <= CLAUDE_RATE_MAX) || !Number.isFinite(now)) return null;
  return claudeProject(rows, rate, now, false);
}
// the steps of projectClaude over rows already rebuilt; quick (claudeSafeRate's trials) keeps no points
// or switches and stops at the first shortfall, giving only { lasts } (final-1 F4)
export function claudeProject(rows, rate, now, quick) {
  const { acc, at_least } = claudeState(rows, now);
  const ahead = acc.flatMap((x) => [x.weekAt, x.fiveAt, x.models]).filter((t) => Number.isFinite(t) && t > now);
  if (!ahead.length) return null;
  const end = Math.min(Math.max(...ahead), now + CLAUDE_AHEAD_MS);
  const weekly = acc.map((x) => x.weekAt).filter((t) => t !== undefined && t > now);
  const iso = boxHealthIso;
  const binding = (x) => Math.max(x.week, x.five);
  const recovers = (x) => (x.five > x.week ? x.fiveAt : x.weekAt) ?? Infinity;
  const before = (x, b) => binding(x) < binding(b) || (binding(x) === binding(b) && (recovers(x) < recovers(b) || (recovers(x) === recovers(b) && x.n < b.n)));
  const best = (list) => list.reduce((b, x) => (!b || before(x, b) ? x : b), null);
  const pick = (cur) => {
    if (cur && claudeHasRoom(cur) && binding(cur) < CLAUDE_LINE) return cur;
    const room = acc.filter(claudeHasRoom);
    const under = room.filter((x) => binding(x) < CLAUDE_LINE);
    if (under.length) return best(under);
    if (cur && claudeHasRoom(cur)) return cur;
    return best(room);
  };
  const points = [], switches = [];
  let cur = acc.find((x) => x.active), lasts = true, runsOut, pausedUntil, was = null;
  for (let ts = now; ; ts = Math.min(ts + CLAUDE_STEP_MS, end)) {
    for (const x of acc) claudeRestore(x, ts);
    if (!quick) points.push({ at: iso(ts), room: claudeRawRoom(acc) });
    if (!lasts && pausedUntil === undefined && acc.some(claudeHasRoom)) pausedUntil = ts;
    if (ts >= end) break;
    const step = Math.min(CLAUDE_STEP_MS, end - ts);
    const need0 = (rate * step) / CLAUDE_HOUR_MS;
    let need = need0;
    for (let guard = 0; need > 1e-9 && guard < 2 * acc.length + 2; guard++) {
      cur = pick(cur);
      if (!cur) break;
      if (cur !== was && !quick) { switches.push({ at: iso(ts), n: cur.n }); was = cur; }
      const line = binding(cur) < CLAUDE_LINE ? CLAUDE_LINE : 100;
      const take = Math.min(need, (line - cur.week) * cur.w);
      if (take <= 0) { cur = null; continue; }
      cur.week = Math.min(line, cur.week + take / cur.w);
      need -= take;
    }
    if (need > 1e-9 && lasts) { lasts = false; runsOut = ts + Math.round(step * (1 - need / need0)); }
    if (quick && !lasts) return { lasts };
  }
  if (quick) return { lasts };
  return boxHealthPresent({
    lasts, runs_out_at: lasts ? undefined : iso(runsOut), paused_until: pausedUntil === undefined ? undefined : iso(pausedUntil),
    next_reset_at: weekly.length ? iso(Math.min(...weekly)) : undefined, points: claudeThin(points), switches, at_least,
  });
}
export function claudeSafeRate(accounts, now) {
  const rows = claudeRows(accounts);
  if (!rows || !Number.isFinite(now)) return undefined;
  const lasts = (tenths) => claudeProject(rows, tenths / 10, now, true)?.lasts === true;
  if (!lasts(1)) return undefined;
  let lo = 1, hi = 2;
  while (lasts(hi)) { lo = hi; hi *= 2; if (hi > 1e7) return lo / 10; }
  while (hi - lo > 1) { const m = Math.floor((lo + hi) / 2); if (lasts(m)) lo = m; else hi = m; }
  return lo / 10;
}
export const boxHealthClaude = (() => {
  let run = null;
  const LATE = Symbol('late');
  // a file's text, at most max bytes and one more, or null
  const readCapped = async (file, max) => {
    let fh = null;
    try {
      fh = await fs.promises.open(file, fs.constants.O_RDONLY);
      const buf = Buffer.alloc(max + 1);
      const { bytesRead } = await fh.read(buf, 0, max + 1, 0);
      return buf.toString('utf8', 0, bytesRead);
    } catch { return null; } finally { await fh?.close().catch(() => {}); }
  };
  // raced with 2 s of real(); at most two out, never two of one file: one that can't start is late
  const settled = (ctx, r, file) => {
    if (r.out.has(file) || r.out.size >= CLAUDE_READS) { ctx.say("two file reads are out: a project whose accounts.json read can't start keeps its last read"); return Promise.resolve(LATE); }
    // and a read of the hub's budget (kit-919): one that can't start is late too
    const read = boxHealthIo(file, () => readCapped(file, CLAUDE_MAX_BYTES));
    if (read === null) { if (boxHealthIoFull()) ctx.say(BOX_HEALTH_FULL); return Promise.resolve(LATE); }
    r.out.add(file);
    const p = read.finally(() => r.out.delete(file));
    let end = () => {};
    const late = new Promise((res) => { end = ctx.timeout(CLAUDE_FILE_MS, () => res(LATE)); });
    return Promise.race([p, late]).finally(() => end());
  };
  // a record with a list: { at, rows }, else null
  const recordOf = (text) => {
    if (typeof text !== 'string' || text.length > CLAUDE_MAX_BYTES) return null;
    let o;
    try { o = JSON.parse(text); } catch { return null; }
    const rows = memoryIsMap(o) && memoryAtOk(o.at) && memoryIsMap(o.capacity) ? claudeRows(o.capacity.list) : null;
    return rows ? { at: o.at, rows } : null;
  };
  const build = (ctx, r, rec) => {
    const now = ctx.now();
    const ring = r.ring;
    const span = ring.length ? ring.at(-1).t - ring[0].t : 0;
    const accounts = rec.rows.filter((a) => !a.disabled).slice(0, CLAUDE_ACCOUNTS).map((a) => boxHealthPresent({
      n: a.n, label: a.label, active: a.active,
      week_left: a.week_pct === undefined ? undefined : 100 - a.week_pct, five_left: a.five_pct === undefined ? undefined : 100 - a.five_pct,
      week_resets_at: a.week_resets_at, five_resets_at: a.five_resets_at, status: a.status,
    }));
    const claude = { accounts, rate_hours: Number((span / CLAUDE_HOUR_MS).toFixed(2)), points: ring.map((x) => ({ at: boxHealthIso(x.t), room: x.room })) };
    const measuring = span < CLAUDE_MEASURING_MS;
    let rate, projection, safe;
    if (!measuring) {
      rate = Number((claudeBurn(ring, rec.rows) / (span / CLAUDE_HOUR_MS)).toFixed(2));
      claude.rate = rate;
      projection = projectClaude(rec.rows, rate, now);
      if (projection) {
        safe = claudeSafeRate(rec.rows, now);
        claude.projection = boxHealthPresent({ lasts: projection.lasts, runs_out_at: projection.runs_out_at, next_reset_at: projection.next_reset_at, safe_rate: safe, points: projection.points });
      }
    }
    return { answer: { claude }, rows: rec.rows, rate, measuring, projection: projection ?? undefined, safe_rate: safe, has_room: claudeState(rec.rows, now).acc.some(claudeHasRoom) };
  };
  const read = async (ctx, r) => {
    r.readAt = ctx.now();
    let best = null;
    const files = new Set();
    for (const { root } of ctx.roots()) {
      const file = path.join(root, 'docs', 'devteam', 'run', 'accounts.json');
      files.add(file);
      const text = await settled(ctx, r, file);
      if (run !== r || ctx.stopped()) return;
      let rec;
      if (text === LATE) rec = r.files.get(file) ?? null;
      else { rec = recordOf(text); r.files.set(file, rec); }
      if (rec && Math.abs(ctx.real() - Date.parse(rec.at)) <= CLAUDE_FRESH_MS && (!best || Date.parse(rec.at) > Date.parse(best.at))) best = rec;
    }
    for (const f of r.files.keys()) if (!files.has(f)) r.files.delete(f);
    const now = ctx.now();
    r.ring = r.ring.filter((x) => x.t >= now - CLAUDE_RING_MS);
    if (!best) { r.given = undefined; return; }
    r.ring.push({ t: now, rows: best.rows, room: claudeRoom(best.rows, now) });
    r.given = build(ctx, r, best);
  };
  return {
    start(ctx) {
      const r = { files: new Map(), out: new Set(), ring: [], readAt: -Infinity, reading: false, given: undefined };
      run = r;
      ctx.every(CLAUDE_EVERY_MS, async () => {
        if (r.reading || run !== r || ctx.now() - r.readAt < CLAUDE_READ_MS) return;
        // before the sampler's first read of the roots there is nothing to read yet; after it, none is no record
        if (!ctx.roots().length && r.readAt === -Infinity) return;
        r.reading = true;
        try { await read(ctx, r); } finally { r.reading = false; }
      });
    },
    part() { return run?.given; },
    stop() { run = null; },
  };
})();
/* box-health-claude end */
/* box-health-park start */
// answer.claude.park (kit-843): when Claude would run out, each project's goals whose parking would
// make it last. Nothing is read or written here and no timer is set: part() works from what the
// claude and pool parts gave this tick, and gives the same object while neither changed.
//
// parts.claude needs a rate (not measuring) and a projection; else park is absent. A projection that
// lasts has nothing to park: park is []. One that runs out with no safe_rate (no rate lasts) has park
// absent: no parking would make it last. One that runs out with a safe_rate has the rows below.
//
// The projects are parts.pool's with a pool.json (pool@1). Only one whose file is fresh (at most 15
// minutes old) gets a row: parking an unknown can't be promised. A stale file's hours, as of its
// file, are still in the total (spec-1 F5): that project's sessions are using the machine, and leaving
// them out would raise every share, so a row could read as enough when it isn't.
//   weight   each hour is usd_hour when every project with a file has every price (no usd_hour,
//            reviews_usd_hour or other.usd_hour is null), else new_hour. Both count Claude models
//            only (pool@1).
//   total    the hour every session used: over every project with a file, each worker's own hour, its reviewers'
//            hour, and other (supervisors, planners, the responder, ended sessions), each once. A
//            goal's hour is a second view of that use and isn't added (pool@1). Work that isn't
//            measured has no hour and is in no share.
//   share    a goal's hour over the total. A goal's hour is its workers', their reviewers', its
//            planners' and its ended sessions': its project's supervisor time is in other, so it is
//            in the total and in no goal's share (F3-3).
// A goal is offered when a worker holding a slot names it (something of it runs now) and its share
// is over 0 (parking it would slow the burn). Each project's row takes its goals lowest priority first
// (the highest priority number first; one with no priority before any with one; then the larger
// share, then the id) until the burn left, rate × (1 − the row's share), is at or under safe_rate:
// enough. A row that never gets there holds every goal offered, and is not enough. A project with no
// goal offered has no row. Rows that are enough come first, fewest goals first (then the larger
// share); then the rest, larger share first; ties by name, then port. Each row carries its project's
// port (absent with no dashboard), so two projects of one name keep a row each.
// It gives { answer: { claude: { park } } } (park [] too when it would run out and no goal can be
// offered: no fresh project, nothing running, or no measured use), or undefined.
export const boxHealthPark = (() => {
  let memo = null;
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const rows = (claude, pool) => {
    const known = (Array.isArray(pool?.projects) ? pool.projects : []).filter((p) => memoryIsMap(p) && memoryIsMap(p.pool));
    const projects = known.filter((p) => p.fresh === true);
    const priced = known.every(({ pool: f }) => f.other.usd_hour !== null && f.goals.every((g) => g.usd_hour !== null)
      && f.workers.every((w) => w.tokens.usd_hour !== null && w.tokens.reviews_usd_hour !== null));
    const k = priced ? 'usd_hour' : 'new_hour', rk = priced ? 'reviews_usd_hour' : 'reviews_new_hour';
    const hour = (v) => (isNum(v) ? v : 0);
    let total = 0;
    for (const { pool: f } of known) {
      total += hour(f.other[k]);
      for (const w of f.workers) total += hour(w.tokens[k]) + hour(w.tokens[rk]);
    }
    if (!(total > 0)) return [];
    const { rate, safe_rate: safe } = claude;
    const out = [];
    for (const p of projects) {
      const f = p.pool;
      const running = new Set(f.workers.map((w) => w.goal).filter((i) => i !== undefined));
      const rank = (g) => (Number.isSafeInteger(g.priority) ? g.priority : Infinity);
      const offered = f.goals.map((g, i) => ({ g, i, share: hour(g[k]) / total }))
        .filter((x) => running.has(x.i) && x.share > 0)
        .sort((a, b) => (rank(a.g) === rank(b.g) ? 0 : rank(b.g) > rank(a.g) ? 1 : -1) || b.share - a.share || (a.g.id < b.g.id ? -1 : a.g.id > b.g.id ? 1 : 0));
      if (!offered.length) continue;
      const goals = [];
      let share = 0, enough = false;
      for (const x of offered) {
        goals.push({ id: x.g.id, title: x.g.title });
        share += x.share;
        if (rate * (1 - share) <= safe + 1e-9) { enough = true; break; }
      }
      out.push({ fleet: p.name, ...(p.port !== undefined ? { port: p.port } : {}), goals, share: Number(boxHealthShare(share).toFixed(4)), enough, raw: share });
    }
    const byName = (a, b) => (a.fleet < b.fleet ? -1 : a.fleet > b.fleet ? 1 : 0) || (a.port ?? 0) - (b.port ?? 0);
    out.sort((a, b) => (a.enough === b.enough ? 0 : a.enough ? -1 : 1)
      || (a.enough ? a.goals.length - b.goals.length : 0) || b.raw - a.raw || byName(a, b));
    return out.map(({ raw, ...r }) => r);
  };
  const build = (claude, pool) => {
    if (!memoryIsMap(claude) || claude.measuring || !isNum(claude.rate) || !memoryIsMap(claude.projection)) return undefined;
    if (claude.projection.lasts === true) return { answer: { claude: { park: [] } } };
    if (claude.projection.lasts !== false || !isNum(claude.safe_rate)) return undefined;
    return { answer: { claude: { park: rows(claude, pool) } } };
  };
  return {
    start() { memo = null; },
    part(ctx, parts) {
      const claude = parts.claude, pool = parts.pool;
      if (memo && memo.claude === claude && memo.pool === pool) return memo.given;
      const given = build(claude, pool);
      memo = { claude, pool, given };
      return given;
    },
    stop() { memo = null; },
  };
})();
/* box-health-park end */
