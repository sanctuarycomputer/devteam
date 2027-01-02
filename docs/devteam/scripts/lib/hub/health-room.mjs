/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ACCOUNTS_FILE } from '../state.mjs';
import { ACCOUNTS_FRESH_MS } from '../accounts.mjs';
import { AUTO_START } from './operator.mjs';
import { AUTO_START_FILE } from '../state.mjs';
import { AUTO_START_FOR } from './operator.mjs';
import { AUTO_START_LOCK } from '../state.mjs';
import { AUTO_START_LOGS } from '../state.mjs';
import { GiB } from './operator.mjs';
import { HUB_PORT } from '../dashboard/data.mjs';
import { KIT_UPSTREAM } from '../settings-defaults.mjs';
import { MEMORY_CEILING_DEFAULT } from './operator.mjs';
import { MEMORY_FRESH_MS } from './memory.mjs';
import { MOVES_CACHE } from '../move-findings.mjs';
import { PANE_WORKING } from '../panes.mjs';
import { RESPONDER_NAME } from '../responder.mjs';
import { RESTART_CHILD_MS } from '../accounts.mjs';
import { RESTART_MIN_MS } from '../accounts.mjs';
import { RESTART_TICK_MS } from '../accounts.mjs';
import { STARTING_DIR } from '../state.mjs';
import { STUCK_TICKS } from '../accounts.mjs';
import { WAIT_AUTO_START_FILE } from '../state.mjs';
import { WATCHDOG_FILE } from '../state.mjs';
import { accountHasRoom } from '../accounts.mjs';
import { accountKnownFull } from '../accounts.mjs';
import { alertLessBox } from '../remediation.mjs';
import { appendLog } from '../log-sync.mjs';
import { autoStartDecide } from './operator.mjs';
import { autoStartLoad } from './operator.mjs';
import { autoStartMaxLoad } from './operator.mjs';
import { autoStartMode } from './operator.mjs';
import { boundsCommand } from './bounds.mjs';
import { boxHealthPresent } from './health.mjs';
import { boxStatusLine } from './operator.mjs';
import { capacityOf } from '../accounts.mjs';
import { claimRotation } from '../accounts.mjs';
import { clientActiveOn } from '../accounts.mjs';
import { cswapForDecisions } from '../cswap-list.mjs';
import { die } from '../base.mjs';
import { draining } from '../fleet.mjs';
import { dropLiftedParkRulings } from '../accounts.mjs';
import { endPastResume } from '../accounts.mjs';
import { errorServe } from '../failures.mjs';
import { errorThrew } from '../failures.mjs';
import { failedSendsCount } from '../failures.mjs';
import { findCswap } from '../accounts.mjs';
import { flagStr } from '../state.mjs';
import { flags } from '../state.mjs';
import { fleetMode } from '../holds.mjs';
import { flushAllHeld } from '../panes.mjs';
import { gb } from './operator.mjs';
import { harvestOf } from './operator.mjs';
import { hasWorktreeSetup } from '../accounts.mjs';
import { heldPending } from '../panes.mjs';
import { holdWords } from '../holds.mjs';
import { hostState } from '../host.mjs';
import { hours } from '../base.mjs';
import { hubFailuresFile } from '../failures.mjs';
import { hubLine } from './operator.mjs';
import { hubRecordOff } from '../recover.mjs';
import { isAdopted } from '../recover.mjs';
import { isHeld } from '../graph.mjs';
import { isObj } from '../canvas-command.mjs';
import { kitDir } from '../state.mjs';
import { kitVersion } from '../lineage.mjs';
import { lastNudgeAt } from '../accounts.mjs';
import { lastPhaseOf } from '../fleet.mjs';
import { lastReview } from './operator.mjs';
import { launchAccount } from '../accounts.mjs';
import { leaveFullAccount } from '../accounts.mjs';
import { loadSettings } from '../settings.mjs';
import { logObjects } from '../log-sync.mjs';
import { logWriter } from '../log.mjs';
import { machineMemory } from './operator.mjs';
import { machineProjects } from '../recover.mjs';
import { machineRecords } from '../recover.mjs';
import { mainRoot } from '../state.mjs';
import { memo } from '../graph.mjs';
import { memoryCeilingProblem } from './operator.mjs';
import { memoryFile } from './memory.mjs';
import { memoryFull } from './operator.mjs';
import { memoryIsMap } from './memory.mjs';
import { memoryMost } from './memory.mjs';
import { memoryTail } from './memory.mjs';
import { mergeShaFor } from '../repos.mjs';
import { moveFlag } from '../next-moves.mjs';
import { movingFleet } from '../holds.mjs';
import { noteSupervisorFromTick } from '../recover.mjs';
import { notedIn } from './operator.mjs';
import { notedPaneOf } from '../recover.mjs';
import { nowIso } from '../base.mjs';
import { nudgeResponder } from '../responder.mjs';
import { onBox } from './operator.mjs';
import { openQuestionsOf } from './operator.mjs';
import { ourWindows } from '../base.mjs';
import { out } from '../base.mjs';
import { paneDraftIn } from '../panes.mjs';
import { paneKey } from '../panes.mjs';
import { paneOtherAgent } from '../accounts.mjs';
import { paneScreen } from '../panes.mjs';
import { paneState } from '../recover.mjs';
import { pidAlive } from '../probes.mjs';
import { plural } from '../questions.mjs';
import { portAnswers } from './operator.mjs';
import { positional } from '../state.mjs';
import { projectClaude } from './health-pool.mjs';
import { projectDir } from '../state.mjs';
import { projectJson } from '../recover.mjs';
import { projectKit } from '../recover.mjs';
import { quietLine } from '../accounts.mjs';
import { quietWords } from '../accounts.mjs';
import { readJson } from '../base.mjs';
import { readLog } from '../log-sync.mjs';
import { readNum } from './operator.mjs';
import { readText } from '../base.mjs';
import { readyData } from '../holds.mjs';
import { realPath } from '../state.mjs';
import { relaunchGone } from '../accounts.mjs';
import { relaunchResponder } from '../responder.mjs';
import { report } from '../log-rules.mjs';
import { resendSupervisorLostEnter } from '../panes.mjs';
import { resolvePane } from '../sessions.mjs';
import { responderDown } from '../responder.mjs';
import { rest } from '../state.mjs';
import { restartPane } from '../accounts.mjs';
import { restartSupervisor } from '../accounts.mjs';
import { rotateAccounts } from '../accounts.mjs';
import { runDir } from '../state.mjs';
import { saveNudgeAt } from '../accounts.mjs';
import { sessionBounds } from './bounds.mjs';
import { sessionMarks } from '../accounts.mjs';
import { sessionMode } from '../holds.mjs';
import { sessionTemp } from '../sessions.mjs';
import { sessionsToRelaunch } from '../accounts.mjs';
import { sh } from '../base.mjs';
import { siblingOf } from '../recover.mjs';
import { spawn } from 'node:child_process';
import { spawnSync } from 'node:child_process';
import { startHub } from '../presence.mjs';
import { supervisorCheckedAt } from '../threads.mjs';
import { supervisorLimit } from '../accounts.mjs';
import { supervisorPaneIn } from '../recover.mjs';
import { supervisorTarget } from '../sessions.mjs';
import { suspendIdleSessions } from '../accounts.mjs';
import { suspendedHeldKey } from '../accounts.mjs';
import { suspendedToWake } from '../accounts.mjs';
import { threadSessionsTick } from '../responder.mjs';
import { tickets } from '../graph.mjs';
import { tmuxSession } from '../base.mjs';
import { tryLock } from '../log.mjs';
import { typeQuietLine } from '../accounts.mjs';
import { utcDay } from './operator.mjs';
import { versionBefore } from './operator.mjs';
import { wakeSuspended } from '../accounts.mjs';
import { wakeVerdict } from '../accounts.mjs';
import { warn } from '../base.mjs';
import { watchdogPane } from '../accounts.mjs';
import { workerState } from '../graph.mjs';
import { writeText } from '../recover.mjs';
/* imports end */
/* box-health-room start */
// answer.headroom, answer.pool.what_if and each sample's room (kit-844): how many more workers the box
// could hold and what limits it, and what if the pool were 0 to 20 more than it is. Nothing is read,
// written, stored or sent here, and no timer is set: part() works from what the sampler and the parts
// before it gave this tick, and every time is ctx.now()'s.
//
// Sessions. From the processes part's walks of the last five minutes of now() (each new result object is
// one walk): a session is a worktree place (<root>/.worktrees/<name>, planners' too) with an agent in it.
// What one holds is the 75th percentile (nearest rank) of its resident memory over every session of
// every walk kept, and its CPU the mean over those with CPU, times total over attributed: the walks'
// CPU of every place and outside, plus unattributed, over the first (1 when nothing is attributed), so
// work nobody's process shows isn't free. Until the first walk kept is five minutes of now() old, or
// with no session in the walks kept (or no /proc: no walks), memory and cpu are absent: there is
// nothing to measure from.
//   memory   (ceiling × max − used) ÷ what one holds, of the sampler's now.memory, whole, never below 0
//   cpu      0 when now.cpu.some60 is 40 or more; else (90% of now.cpu.limit − the mean of the samples'
//            cpu over the last minute) ÷ a session's CPU, whole, never below 0
// The token forecast, worked out again only when parts.claude is a new object (once a minute, at its
// read) or the hours it is built from change (the pool part gives a new object every walk, so its
// object alone is not a change), with the time then:
//   the hour   over every project with a pool.json (fresh or stale, as park's total): each hour is
//              usd_hour when every one has every price, else new_hour, as park weighs them. now is
//              their workers holding a slot; measured those whose tokens are measured. m is the mean of
//              a measured worker's hour and its reviewers' (another provider's worker is measured at
//              0 and counts); o is every file's other. An unmeasured worker is taken as average, and its
//              reviewers' hours count in neither. The whole hour (for no-claude-use) is o and every
//              worker's own and reviewers' hours.
//   burn(W)    R × (o + m·W) ÷ (o + m·now), R the claude part's rate; R itself at W = now
//   steps      W from 0 to now + 20, each projectClaude(rows, burn(W), the time) as lasts, runs_out_at
//              and paused_until; most_that_lasts the most workers whose step lasts
//   why        no forecast: the first that holds of no-cswap (no parts.claude), measuring,
//              no-projection (no projection, or a step that has none), too-many (now over 60),
//              no-claude-use (the whole hour is 0), none-measured, none-by-workers (m is 0)
// headroom.claude, one rule with the steps (claude_why whenever it is absent):
//   no parts.claude: absent, no-cswap. No account with room now: 0. With a forecast: absent (lasts)
//   when the top step lasts, 0 when none does, else most_that_lasts − now, never below 0. With none:
//   absent with why when why is no-cswap or measuring, or with no-projection when the claude part has
//   no projection; absent with no-claude-use when
//   the hour has no Claude use, or with none-by-workers when workers are measured and none used any
//   (even with too-many); else 0 when the claude part's projection runs out, absent (lasts) when it
//   lasts.
// headroom.room is the least of memory, cpu and claude (absent when none is there); binds is ready when
// every fleet is known (parts.pool gave ready and no ready_unknown) and ready is under room, else the
// first of memory, cpu, claude that is the least; starts the least of room and ready, only when every
// fleet is known. With no room figure, neither starts nor binds: there is nothing to compare ready to.
// headroom.max_workers, whenever parts.pool is there: the most workers in all, each limit a total of
// workers (holding a slot now plus room), now the what-if's now:
//   memory, cpu   now + memory, now + cpu (absent with them)
//   claude        with no account with room now, or with no forecast and a headroom.claude (the burn runs
//                 out): now + headroom.claude, and claude_now (a bound until a reset, not sustained). Else
//                 with a forecast: most_that_lasts (0 when no step lasts), or, when the top step lasts,
//                 no claude and claude_at_least its workers (the limit is past the forecast's reach);
//                 else absent (not measured)
//   disk          now + (the first disk's free ÷ disk_per_worker), whole. disk_per_worker is the mean
//                 disk of the worktrees the disk part measured (every .worktrees/ folder of a known root
//                 a du gave a number for), or ROOM_WORKTREE_GUESS with disk_estimate when none is
//   worker_rate   with a forecast: one measured worker's share of the burn, R × m ÷ (o + m·now)
//   most, binds   the least of memory, cpu, claude and disk, and its name (ties in that order); absent
//                 with none of them. A limit not measured is left out, never 0. claude_at_least under all
//                 of them: most is it, binds claude, most_at_least (at least that many; unknown beyond)
//   suggest       words to raise it, chosen by binds, then by the next limit up; at most 8, never an act
// sample.room is room; sample.workers, max and next are max_workers' now, most and the next limit up
// (each absent without it). pool.what_if, once the first walk kept is five minutes old and
// parts.pool is there: now, measured, steps (each with the forecast's fields when there is one; none
// over 60 workers), most_that_lasts, memory_full_at and cpu_full_at (now + that room + 1), why. It gives
// the same object while nothing in it changed.
export const ROOM_WALKS_MS = 300000, ROOM_CPU_MS = 60000, ROOM_PRESSURE = 40, ROOM_CPU_SHARE = 0.9, ROOM_MORE = 20, ROOM_POOL_MAX = 60;
// a worktree's disk when no du has measured one (an estimate, so marked), and one account's week spread
// over its 168 hours, in points of an account-week an hour (claude.rate's unit)
export const ROOM_WORKTREE_GUESS = 2e9, ROOM_ACCOUNT_RATE = 100 / 168;
export const boxHealthRoom = (() => {
  let run = null;
  const num = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const whole = (n) => Math.max(0, Math.floor(n + 1e-9));
  // one walk, as what is kept of it
  const digest = (procs) => {
    const sessions = [];
    let attributed = 0;
    for (const p of procs.places) {
      if (!memoryIsMap(p)) continue;
      if (num(p.cpu)) attributed += p.cpu;
      if (p.worktree !== undefined && p.agents > 0 && num(p.rss)) sessions.push({ rss: p.rss, cpu: num(p.cpu) ? p.cpu : undefined });
    }
    if (num(procs.outside?.cpu)) attributed += procs.outside.cpu;
    const un = procs.unattributed?.cpu;
    return { at: procs.at, sessions, attributed: procs.over_s === undefined ? undefined : attributed, unattributed: num(un) ? un : undefined };
  };
  // what one session holds and uses, from the walks kept, or null
  const perSession = (walks) => {
    const rss = walks.flatMap((w) => w.sessions.map((s) => s.rss)).sort((a, b) => a - b);
    if (!rss.length) return null;
    const mem = rss[Math.ceil(0.75 * rss.length) - 1];
    const cpus = walks.flatMap((w) => w.sessions.map((s) => s.cpu)).filter(num);
    let attr = 0, all = 0;
    for (const w of walks) if (w.attributed !== undefined && w.unattributed !== undefined) { attr += w.attributed; all += w.attributed + w.unattributed; }
    const scale = attr > 0 ? all / attr : 1;
    return { mem, cpu: cpus.length ? (cpus.reduce((a, b) => a + b, 0) / cpus.length) * scale : undefined };
  };
  const memoryRoom = (now, one) => {
    const m = now?.memory;
    if (!one || !(one.mem > 0) || !memoryIsMap(m) || !num(m.ceiling) || !num(m.max) || !num(m.used)) return undefined;
    return whole((m.ceiling * m.max - m.used) / one.mem);
  };
  const cpuRoom = (ctx, now, samples, one) => {
    const c = now?.cpu;
    if (!one || !memoryIsMap(c)) return undefined;
    if (num(c.some60) && c.some60 >= ROOM_PRESSURE) return 0;
    if (!(one.cpu > 0) || !num(c.limit)) return undefined;
    const t = ctx.now();
    const last = (Array.isArray(samples) ? samples : []).filter((s) => memoryIsMap(s) && num(s.cpu) && t - Date.parse(s.at) < ROOM_CPU_MS).map((s) => s.cpu);
    if (!last.length) return undefined;
    return whole((ROOM_CPU_SHARE * c.limit - last.reduce((a, b) => a + b, 0) / last.length) / one.cpu);
  };
  const knownOf = (pool) => (Array.isArray(pool?.projects) ? pool.projects : []).filter((p) => memoryIsMap(p) && memoryIsMap(p.pool));
  // what the forecast is built from, of the pool: its counts, states and hours
  const hoursOf = (pool) => JSON.stringify(knownOf(pool).map(({ pool: f }) => [f.other, f.goals.map((g) => g.usd_hour === null),
    f.workers.map((w) => [w.tokens.state, w.tokens.usd_hour, w.tokens.new_hour, w.tokens.reviews_usd_hour, w.tokens.reviews_new_hour])]));
  // the token forecast: { now, measured, steps?, most?, why?, noUse, noneByWorkers }
  const forecast = (ctx, claude, pool) => {
    const known = knownOf(pool);
    const priced = known.every(({ pool: f }) => f.other.usd_hour !== null && f.goals.every((g) => g.usd_hour !== null)
      && f.workers.every((w) => w.tokens.usd_hour !== null && w.tokens.reviews_usd_hour !== null));
    const k = priced ? 'usd_hour' : 'new_hour', rk = priced ? 'reviews_usd_hour' : 'reviews_new_hour';
    const hour = (v) => (num(v) ? v : 0);
    let now = 0, measured = 0, mine = 0, o = 0, all = 0;
    for (const { pool: f } of known) {
      o += hour(f.other[k]);
      for (const w of f.workers) {
        now++;
        const h = hour(w.tokens[k]) + hour(w.tokens[rk]);
        all += h;
        if (w.tokens.state === 'measured') { measured++; mine += h; }
      }
    }
    all += o;
    const m = measured ? mine / measured : 0;
    const out = { now, measured, noUse: !(all > 0), noneByWorkers: measured > 0 && !(m > 0) };
    const why = !memoryIsMap(claude) ? 'no-cswap' : claude.measuring || !num(claude.rate) ? 'measuring' : !memoryIsMap(claude.projection) ? 'no-projection'
      : now > ROOM_POOL_MAX ? 'too-many' : out.noUse ? 'no-claude-use' : !measured ? 'none-measured' : out.noneByWorkers ? 'none-by-workers' : null;
    if (why) return { ...out, why };
    const t = ctx.now(), R = claude.rate, steps = [];
    for (let W = 0; W <= now + ROOM_MORE; W++) {
      const burn = W === now ? R : (R * (o + m * W)) / (o + m * now);
      const p = projectClaude(claude.rows, burn, t);
      if (!p) return { ...out, why: 'no-projection' };
      steps.push(boxHealthPresent({ workers: W, lasts: p.lasts, runs_out_at: p.runs_out_at, paused_until: p.paused_until }));
    }
    const lasting = steps.filter((s) => s.lasts);
    return { ...out, steps, perWorker: (R * m) / (o + m * now), ...(lasting.length ? { most: lasting.at(-1).workers } : {}) };
  };
  const claudeLimit = (claude, f) => {
    if (!memoryIsMap(claude)) return { why: 'no-cswap' };
    if (claude.has_room === false) return { n: 0 };
    if (f.steps) {
      if (f.steps.at(-1).lasts) return { why: 'lasts' };
      return { n: f.most === undefined ? 0 : Math.max(0, f.most - f.now) };
    }
    if (f.why === 'no-cswap' || f.why === 'measuring' || !memoryIsMap(claude.projection)) return { why: f.why };
    if (f.noUse) return { why: 'no-claude-use' };
    if (f.noneByWorkers) return { why: 'none-by-workers' };
    return claude.projection.lasts === false ? { n: 0 } : { why: 'lasts' };
  };
  // headroom.max_workers (kit max-workers): the most workers in all, each limit as a total, and words to raise it
  const gb = (b) => String(Number((b / 1e9).toFixed(1)));
  const one = (n) => String(n < 1 ? Number(n.toPrecision(2)) : Number(n.toFixed(1)));
  const suggest = (k, parts, mx) => {
    const n = parts.now ?? {}, d = Array.isArray(n.disks) ? n.disks[0] : undefined;
    const allocated = Array.isArray(parts.pool?.answer?.pool?.allocated) ? parts.pool.answer.pool.allocated.filter(memoryIsMap) : [];
    if (k === 'claude') {
      const park = Array.isArray(parts.park?.answer?.claude?.park) ? parts.park.answer.claude.park.filter((r) => memoryIsMap(r) && num(r.share) && typeof r.fleet === 'string') : [];
      const top = park.reduce((a, r) => (!a || r.share > a.share ? r : a), null);
      const each = mx.worker_rate > 0 ? ROOM_ACCOUNT_RATE / mx.worker_rate : undefined;
      return [
        each === undefined ? 'Add Claude accounts: each one raises how many workers last past every reset.'
          : `Add Claude accounts: a worker burns ${one(mx.worker_rate)}% of an account's week an hour, so each account sustains about ${one(each)} more ${each === 1 ? 'worker' : 'workers'}.`,
        'Move work to cheaper Claude tiers or lower effort: the Efficiency levers, such as a smaller model where it fits.',
        ...(top ? [`Park the costliest fleet's running goals: ${top.fleet.slice(0, 60)}, ${Math.round(top.share * 100)}% of the hour's Claude use.`] : []),
        'Cut cache rebuilds: a fresh or compacted session writes its whole prompt cache again.',
      ];
    }
    if (k === 'cpu') {
      const tests = allocated.reduce((s, r) => s + (num(r.tests?.n) ? r.tests.n : 0), 0);
      return [
        `Run fewer test and build runs at once${tests ? `: ${tests} running inside workers now` : ''}.`,
        `If your host offers a bigger machine, move to one with more cores${num(n.cpu?.limit) ? `: this box may use ${one(n.cpu.limit)}` : ''}.`,
      ];
    }
    if (k === 'memory') {
      const idle = allocated.filter((r) => r.agent === false).length;
      return [
        `If your host offers a bigger machine, move to one with more memory${num(n.memory?.max) ? `: this box has ${gb(n.memory.max)} GB` : ''}.`,
        `End idle sessions that hold memory${idle ? `: ${idle} ${idle === 1 ? 'worker holds' : 'workers hold'} a slot with no agent running` : ''}.`,
      ];
    }
    return [
      `Remove merged worktrees (the supervisor's job): a worktree here holds about ${gb(mx.disk_per_worker)} GB${mx.disk_estimate ? ', an estimate' : ''}.`,
      `Grow the disk${memoryIsMap(d) && num(d.free) && num(d.total) ? `: ${gb(d.free)} GB free of ${gb(d.total)} GB` : ''}.`,
    ];
  };
  const maxWorkers = (parts, f, memory, cpu, lim, claude) => {
    const now = f.now, mx = { now };
    if (memory !== undefined) mx.memory = now + memory;
    if (cpu !== undefined) mx.cpu = now + cpu;
    // no account with room now, or no forecast by worker count and the burn runs out: a bound until a reset, not sustained
    if (claude?.has_room === false || (!f.steps && lim.n !== undefined)) { mx.claude = now + (lim.n ?? 0); mx.claude_now = true; } else if (f.steps) {
      if (f.steps.at(-1).lasts) mx.claude_at_least = f.steps.at(-1).workers; else mx.claude = f.most ?? 0;
    }
    const d = Array.isArray(parts.now?.disks) ? parts.now.disks[0] : undefined;
    if (memoryIsMap(d) && num(d.free)) {
      const sizes = (Array.isArray(parts.disk?.worktrees) ? parts.disk.worktrees : []).map((w) => w?.disk).filter((v) => num(v) && v > 0);
      const per = sizes.length ? Math.round(sizes.reduce((a, b) => a + b, 0) / sizes.length) : ROOM_WORKTREE_GUESS;
      mx.disk = now + whole(d.free / per);
      mx.disk_per_worker = per;
      if (!sizes.length) mx.disk_estimate = true;
    }
    if (f.steps && num(f.perWorker) && f.perWorker > 0) mx.worker_rate = Number(f.perWorker.toFixed(4));
    let limits = ['memory', 'cpu', 'claude', 'disk'].filter((k) => mx[k] !== undefined).sort((a, b) => mx[a] - mx[b]);
    // Claude lasting past the forecast's top step below every other limit: the max is at least that, unknown beyond
    if (mx.claude_at_least !== undefined && (!limits.length || mx.claude_at_least < mx[limits[0]])) { mx.most_at_least = true; limits = ['claude', ...limits]; }
    if (limits.length) {
      mx.most = mx.most_at_least ? mx.claude_at_least : mx[limits[0]];
      mx.binds = limits[0];
      mx.suggest = [...suggest(limits[0], parts, mx), ...(limits[1] ? suggest(limits[1], parts, mx) : [])].slice(0, 8);
    }
    return mx;
  };
  return {
    start() { run = { walks: [], first: undefined, procs: undefined, memo: null, given: undefined, key: undefined }; },
    part(ctx, parts) {
      const r = run;
      if (!r) return undefined;
      const t = ctx.now();
      const procs = memoryIsMap(parts.processes) && Array.isArray(parts.processes.places) ? parts.processes : undefined;
      if (procs && procs !== r.procs && num(procs.at)) {
        r.procs = procs;
        r.walks.push(digest(procs));
        if (r.first === undefined) r.first = procs.at;
      }
      r.walks = r.walks.filter((w) => w.at > t - ROOM_WALKS_MS);
      const ready = r.first !== undefined && t - r.first >= ROOM_WALKS_MS;
      const one = ready ? perSession(r.walks) : null;
      const memory = memoryRoom(parts.now, one), cpu = cpuRoom(ctx, parts.now, parts.samples, one);
      const claude = memoryIsMap(parts.claude) ? parts.claude : undefined, pool = memoryIsMap(parts.pool) ? parts.pool : undefined;
      const hours = hoursOf(pool);
      if (!r.memo || r.memo.claude !== claude || r.memo.hours !== hours) r.memo = { claude, hours, f: forecast(ctx, claude, pool) };
      const f = r.memo.f;
      const lim = claudeLimit(claude, f);
      const headroom = {};
      const limits = [['memory', memory], ['cpu', cpu], ['claude', lim.n]].filter(([, v]) => v !== undefined);
      const fleetsKnown = !!pool && num(pool.ready) && !(Array.isArray(pool.ready_unknown) && pool.ready_unknown.length);
      if (limits.length) {
        const room = Math.min(...limits.map(([, v]) => v));
        headroom.room = room;
        if (fleetsKnown) headroom.starts = Math.min(room, pool.ready);
        headroom.binds = fleetsKnown && pool.ready < room ? 'ready' : limits.find(([, v]) => v === room)[0];
      }
      if (memory !== undefined) headroom.memory = memory;
      if (cpu !== undefined) headroom.cpu = cpu;
      if (lim.n !== undefined) headroom.claude = lim.n; else headroom.claude_why = lim.why;
      if (pool) headroom.max_workers = maxWorkers(parts, f, memory, cpu, lim, claude);
      const answer = { headroom };
      if (ready && pool) {
        const w = { now: f.now, measured: f.measured };
        if (f.now <= ROOM_POOL_MAX) {
          w.steps = f.steps ? f.steps.map((s) => ({ ...s })) : Array.from({ length: f.now + ROOM_MORE + 1 }, (_, i) => ({ workers: i }));
        }
        if (f.most !== undefined) w.most_that_lasts = f.most;
        if (memory !== undefined) w.memory_full_at = f.now + memory + 1;
        if (cpu !== undefined) w.cpu_full_at = f.now + cpu + 1;
        if (!f.steps) w.why = f.why;
        answer.pool = { what_if: w };
      }
      const mxs = headroom.max_workers, lims = mxs ? ['memory', 'cpu', 'claude', 'disk'].map((k) => mxs[k]).filter(num).sort((a, b) => a - b) : [];
      const sample = boxHealthPresent({ room: headroom.room, workers: mxs?.now, max: mxs?.most, next: lims[mxs?.most_at_least ? 0 : 1] });
      const given = { answer, ...(Object.keys(sample).length ? { sample } : {}) };
      const key = JSON.stringify(given);
      if (key === r.key) return r.given;
      r.key = key;
      r.given = given;
      return given;
    },
    stop() { run = null; },
  };
})();
/* box-health-room end */
/* box-boots start */
// The box's boot ledger and its last readings (cloud/Dockerfile's devteam-dev and box-healthwatch):
// a line a boot in ~/.box/boot-ledger (at=, instance=, service=, deploy=), and the sampler's newest
// reading in ~/.box/last-readings (at=, boot=, tmp_mb=, mem_mb=, oom_kill=), which the boot keeps as
// last-readings.prev before the new sampler starts. On 2026-12-18 a box was evicted 137 times in 12
// hours for /tmp past the platform's 2 GB, and its operator, told only "The box restarted." each
// time, restored it each time and never saw the loop: the notice now says what the ledger shows.
// Pure: the text in, the words out. Nothing in a line goes into the notice unless it is plain
// (the notice is typed inside single quotes).
export const BOOT_LOOP_COUNT = 3;
export const BOOT_LOOP_WINDOW_MS = 3600000;
export const kvLine = (l) => Object.fromEntries([...String(l).matchAll(/(?:^|\s)([a-z_]+)=(\S*)/g)].map((m) => [m[1], m[2]]));
export const plainWord = (s) => String(s ?? '').replace(/[^\w.:-]/g, '').slice(0, 64);
export const bootEntries = (text) => String(text ?? '').split('\n').map(kvLine).filter((e) => Number.isFinite(Date.parse(e.at)));
export function spanWords(ms) {
  if (!(ms >= 0)) return 'an unknown time';
  const m = Math.round(ms / 60000);
  if (m < 1) return 'under a minute';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}
export const shortDeploy = (d) => { const w = plainWord(d); return /^[0-9a-f]{12,}$/.test(w) ? w.slice(0, 7) : w || 'unknown'; };
// /tmp's size against the platform's limit, for box-status's machine line and the notice; HIGH over warnMb
export function tmpWords(mb, limitMb = 2048, warnMb = 1024) {
  if (!Number.isFinite(mb)) return '/tmp ? MB';
  return `/tmp ${mb} MB of ${limitMb} MB${mb > warnMb ? ' HIGH' : ''}`;
}
// the sentence the operator's restart notice opens with: { text, loop }
export function bootNotice(ledgerText, readingsText, { limitMb = 2048, warnMb = 1024 } = {}) {
  const all = bootEntries(ledgerText);
  const cur = all[all.length - 1];
  if (!cur) return { text: 'The box restarted.', loop: false };
  const prev = all[all.length - 2];
  const t = Date.parse(cur.at);
  const recent = all.filter((e) => t - Date.parse(e.at) < BOOT_LOOP_WINDOW_MS && Date.parse(e.at) <= t);
  const same = recent.filter((e) => (e.deploy ?? '') === (cur.deploy ?? ''));
  if (!prev) return { text: `The box restarted (its first recorded boot, deploy ${shortDeploy(cur.deploy)}).`, loop: false };
  const r = kvLine(String(readingsText ?? '').trim().split('\n').pop() ?? '');
  const num = (v) => (/^\d+$/.test(v ?? '') ? Number(v) : NaN);
  const ours = r.boot === prev.at && Number.isFinite(Date.parse(r.at));
  const lived = ours ? `lived ${spanWords(Date.parse(r.at) - Date.parse(prev.at))}` : `lived at most ${spanWords(t - Date.parse(prev.at))}`;
  const mem = num(r.mem_mb);
  const oom = num(r.oom_kill);
  const readings = ours
    ? `its last readings: /tmp ${Number.isFinite(num(r.tmp_mb)) ? num(r.tmp_mb) : '?'} MB of the ${limitMb} MB limit${num(r.tmp_mb) > warnMb ? ' (HIGH)' : ''}, memory ${Number.isFinite(mem) ? `${(mem / 1024).toFixed(1)} GB` : '?'}, ${Number.isFinite(oom) ? oom : '?'} oom kills (as of ${plainWord(r.at)})`
    : 'it left no readings';
  const deploy = (prev.deploy ?? '') === (cur.deploy ?? '') ? `same deploy ${shortDeploy(cur.deploy)}` : `a new deploy, ${shortDeploy(prev.deploy)} to ${shortDeploy(cur.deploy)}`;
  if (same.length >= BOOT_LOOP_COUNT) {
    return { loop: true, text: `BOOT LOOP: the box restarted ${same.length} times in the last hour on the same deploy (${shortDeploy(cur.deploy)}). The previous boot ${lived}; ${readings}. Diagnose before restoring further: run box-events first, then follow Boot loop in your instructions, and write a diagnosis line in NOTES.md for this restart.` };
  }
  return { loop: false, text: `The box restarted (boot ${recent.length} in the last hour; the previous boot ${lived}; ${readings}; ${deploy}).` };
}
// One Render service event as a line: time, type, then the eviction reason, or the details' plain
// values (ids left out). Control characters shown as ?, and the line cut at 300.
export function renderEventLine(item) {
  const e = item && typeof item === 'object' && item.event && typeof item.event === 'object' ? item.event : item;
  if (!e || typeof e !== 'object') return null;
  const clean = (s) => String(s).replace(/[\u0000-\u001f\u007f-\u009f]/g, '?');
  const d = e.details && typeof e.details === 'object' ? e.details : {};
  const words = [];
  const r = d.reason;
  if (r && typeof r === 'object') {
    if (r.evicted) words.push(`evicted: ${r.evictionReason ?? 'no reason given'}`);
    for (const [k, v] of Object.entries(r)) if (!['evicted', 'evictionReason'].includes(k) && v !== null && typeof v !== 'object' && v !== false) words.push(`${k}=${v}`);
  } else if (r !== undefined && r !== null) words.push(String(r));
  for (const [k, v] of Object.entries(d)) {
    if (k === 'reason' || /id$/i.test(k) || v === null || v === undefined) continue;
    if (typeof v === 'object') { const inner = Object.entries(v).filter(([a, x]) => x !== null && typeof x !== 'object' && x !== false && !/id$/i.test(a)).map(([a, x]) => `${a}=${x}`); if (inner.length) words.push(`${k}: ${inner.join(' ')}`); continue; }
    words.push(`${k}=${v}`);
  }
  const at = typeof e.timestamp === 'string' ? e.timestamp.replace(/\.\d+Z$/, 'Z') : '?';
  return clean(`${at} ${e.type ?? '?'}${words.length ? ` ${words.join('; ')}` : ''}`).slice(0, 300);
}
/* box-boots end */
// /tmp in MB (du, on its own file system, 10 s at most), or NaN: box-status's machine line.
// DEVTEAM_TMP_DIR stands in for /tmp in tests.
export function tmpMb() {
  const r = spawnSync('du', ['-sxm', process.env.DEVTEAM_TMP_DIR || '/tmp'], { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'ignore'] });
  const n = /^(\d+)\s/.exec(r.stdout ?? '')?.[1];
  return n === undefined ? NaN : Number(n);
}
export const tmpLimits = () => {
  const n = (k, d) => { const v = Number(process.env[k]); return Number.isFinite(v) && v > 0 ? v : d; };
  return { limitMb: n('DEVTEAM_TMP_LIMIT_MB', 2048), warnMb: n('DEVTEAM_TMP_WARN_MB', 1024) };
};
// machine boot-notice: the sentence the box's restart notice opens with, from ~/.box/boot-ledger and
// the readings the last boot's sampler left (~/.box/last-readings.prev). Read-only; never fails.
export function machineBootNotice() {
  const box = path.join(os.homedir(), '.box');
  out(bootNotice(readText(path.join(box, 'boot-ledger')), readText(path.join(box, 'last-readings.prev')), tmpLimits()).text);
}
// machine events [n]: the box's own Render service events, newest first, one line each (box-events).
// The key: ~/.box/render-api-key (its first line; the owner makes it, mode 600) or RENDER_API_KEY. It
// goes only into the request's header: never printed, never on a command line. The service: the
// platform's RENDER_SERVICE_ID, else the one the boot ledger last noted. DEVTEAM_RENDER_API stands
// in for Render's API in tests, and only an https address or loopback is taken.
export async function machineEvents() {
  const n = positional[1] === undefined ? 10 : Number(positional[1]);
  if (!Number.isInteger(n) || n < 1 || n > 100) die('usage: machine events [n] (1 to 100, 10 when left out)', 2);
  const box = path.join(os.homedir(), '.box');
  const keyFile = path.join(box, 'render-api-key');
  let key = '';
  if (fs.existsSync(keyFile)) {
    key = (readText(keyFile) ?? '').split('\n')[0].trim();
    try { if (fs.statSync(keyFile).mode & 0o077) warn(`${keyFile} can be read by others: chmod 600 it`); } catch {}
  }
  if (!key) key = (process.env.RENDER_API_KEY ?? '').trim();
  if (!key) return out(`box-events: no Render API key. The owner adds one: a key from dashboard.render.com (Account settings, API keys) alone on the first line of ${keyFile}, then chmod 600 it.`);
  const svc = plainWord(process.env.RENDER_SERVICE_ID) || plainWord([...bootEntries(readText(path.join(box, 'boot-ledger')))].reverse().find((e) => /^srv-/.test(e.service ?? ''))?.service);
  if (!svc) return out('box-events: no Render service id (RENDER_SERVICE_ID is unset and the boot ledger names none): this box may not be on Render.');
  const base = (process.env.DEVTEAM_RENDER_API || 'https://api.render.com/v1').replace(/\/+$/, '');
  if (!/^(https:\/\/api\.render\.com|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?)(\/|$)/.test(base)) die('machine events: DEVTEAM_RENDER_API must be https://api.render.com or loopback');
  // the key never printed: anything shown has it as ***, whatever Render echoes back
  const secret = key;
  const hide = (t) => String(t).split(secret).join('***');
  const say = (t) => out(hide(t));
  const fail = (t) => die(hide(t));
  let res, body;
  try {
    res = await fetch(`${base}/services/${encodeURIComponent(svc)}/events?limit=${n}`, { headers: { authorization: `Bearer ${key}`, accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
    body = await res.text();
  } catch (e) {
    return fail(`box-events: Render's API did not answer (${String(e?.cause?.code ?? e?.name ?? 'error').replace(/[^\w-]/g, '')})`);
  }
  key = '';
  let j = null;
  try { j = JSON.parse(body); } catch {}
  if (!res.ok) fail(`box-events: Render answered ${res.status}${j && typeof j.message === 'string' ? `: ${j.message.replace(/[\u0000-\u001f\u007f-\u009f]/g, '?').slice(0, 200)}` : ''}${res.status === 401 ? ` (is the key in ${keyFile} current?)` : ''}`);
  if (!Array.isArray(j)) fail("box-events: Render's answer was not a list of events");
  if (!j.length) return say('box-events: no events');
  for (const item of j) { const l = renderEventLine(item); if (l) say(l); }
}
// The machine's own caps, not the host's: a platform caps CPU and memory in the cgroup, while
// /proc/meminfo and the CPU count say what the whole host has (a 4-CPU, 16 GB box reads 32 CPUs, 123 GB).
export function machineLine(last) {
  const [, total, , free] = (sh('df', ['-Pk', os.homedir()]) ?? '').split('\n').pop().trim().split(/\s+/).map(Number);
  const now = Math.floor(Date.now() / 1000);
  const wasFree = last.disk;
  const moved = wasFree === undefined ? 0 : Math.trunc((free - wasFree) / 1048576);
  const d = (free - wasFree) / 1048576;
  const trend = moved ? ` (${d > 0 ? '+' : ''}${Math.round(d)}G in ${Math.trunc((now - (last.at ?? now)) / 60)}m)` : '';
  const low = free < 20971520 || Math.floor((free * 100) / (total + 1)) < 15 ? ' LOW' : '';
  const cg = process.env.DEVTEAM_CGROUP ?? '/sys/fs/cgroup';
  const m = machineMemory();
  // the number memoryFull reads: with the page cache where the platform counts it
  const mem = m?.source === 'cgroup' ? `${GiB(m.inUse)} GB in use of ${GiB(m.max)} GB${m.cache !== undefined ? ` (${GiB(m.cache)} GB of it page cache, and ${GiB(m.idle)} GB of inactive cache left out)` : ''}` : m ? `${GiB(m.max - m.inUse)} GB free of ${GiB(m.max)} GB` : `${GiB(os.freemem())} GB free of ${GiB(os.totalmem())} GB`;
  // the CPUs it may use, and how much of the last minute every task stood waiting for one
  const [quota, period] = (readText(path.join(cg, 'cpu.max')) ?? '').trim().split(/\s+/);
  const cpus = quota && quota !== 'max' && Number(period) > 0 ? String(Number((Number(quota) / Number(period)).toPrecision(6))) : String(os.cpus().length || '?');
  const stall = /^full .*\bavg60=([\d.]+)/m.exec(readText(path.join(cg, 'cpu.pressure')) ?? '')?.[1];
  // most: the newest memory reading's largest kinds, said only while the reading is fresh; a file
  // that can't be read says nothing, never stops the status
  let r;
  try { [r] = memoryTail(memoryFile(), 1); } catch { r = undefined; }
  const most = r && Date.now() - Date.parse(r.at) <= MEMORY_FRESH_MS ? memoryMost(r) : '';
  // /tmp against the platform's limit: only on a box, where the platform evicts at it
  const tl = tmpLimits();
  const tmp = onBox() ? `; ${tmpWords(tmpMb(), tl.limitMb, tl.warnMb)}` : '';
  return { free, line: `machine: disk ${gb(free)} free of ${gb(total)}${low}${trend}${tmp}; memory ${mem}; cpus ${cpus}${stall ? ` (all waiting ${Math.round(Number(stall))}% of the last minute)` : ''}; load ${os.loadavg().map((x) => x.toFixed(2)).join(' ')}${most ? `; most: ${most}` : ''}` };
}
// What the last check-in saw, and what this one leaves for the next: kept at least DEVTEAM_STATUS_SECONDS
// (20 minutes), so a run by hand in between doesn't hide a change from the next check-in.
export const statusLastFile = () => path.join(os.homedir(), '.devteam', `status-last-${HUB_PORT}`);
// box-status's fleet= when goals are mixed: (2 of 11 goals running), with draining ones named too
export const partlyHeld = (f) => { const c = f?.goals; if (!c) return ''; const all = c.run + c.drain + c.park; if (!all || c.run === all || c.park === all || (c.drain === all)) return ''; return `(${c.run} of ${all} goals running${c.drain ? `, ${c.drain} draining` : ''})`; };
// How long a supervisor's loop has gone without a sign, in minutes, once that's SUPERVISOR_IDLE_MS or
// more; else null, and null when its kit keeps no record. The sign is its host check (run/host-claim.json,
// a plain file, so no network): every tick's observe-metrics makes one, and so does a wait every
// HOST_REFRESH_MS however long it runs, even offline, so a supervisor waiting between ticks never goes this long.
// One whose last check found another machine holding the repo was told to stop: never one to tick.
export const SUPERVISOR_IDLE_MS = 45 * 60000;
export function supervisorIdleMinutes(root) {
  let h = null;
  try { h = readJson(path.join(root, 'docs', 'devteam', 'run', 'host-claim.json')); } catch {}
  if (!h || typeof h !== 'object' || h.refused === true) return null;
  const seen = Math.max(Number(h.checked) || 0, Date.parse(h.at) || 0);
  const age = Date.now() - seen;
  return seen > 0 && age >= SUPERVISOR_IDLE_MS ? Math.floor(age / 60000) : null;
}
// box-status's attention lines for one project's high findings its supervisor has left alone past
// two ticks (hello's unattended, metrics' list): kind and subject, for the operator, five at most.
export function unattendedStatusLines(n, hello) {
  return (Array.isArray(hello?.unattended) ? hello.unattended : []).slice(0, 5).map((u) => `attention: ${n} unattended high finding: ${u.kind} ${u.subject} since ${u.since}`);
}
export async function machineStatus() {
  const lastText = readText(statusLastFile()) ?? '';
  const last = { at: Number(/^at (\d+)$/m.exec(lastText)?.[1] ?? NaN), disk: /^disk (\d+)$/m.test(lastText) ? Number(/^disk (\d+)$/m.exec(lastText)[1]) : undefined };
  if (!Number.isFinite(last.at)) last.at = undefined;
  const { free, line } = machineLine(last);
  out(line);
  const roots = machineProjects().filter(isAdopted);
  // the freshest of each project's record of its accounts (accounts-tick writes it each minute); cswap itself is never run here
  const acc = roots.map((r) => { try { const a = readJson(path.join(r, 'docs', 'devteam', 'run', 'accounts.json')); return a && typeof a.at === 'string' ? a : null; } catch { return null; } }).filter(Boolean).sort((x, y) => y.at.localeCompare(x.at))[0];
  out(acc ? `machine: accounts ${acc.cswap ? 'cswap' : 'no-cswap'} active=${acc.active ?? '?'} exhausted=${acc.exhausted ?? false} no-room=${acc.active_no_room ?? false} needs-login=${(Array.isArray(acc.needs_login) ? acc.needs_login.join(',') : '') || '-'} as of ${acc.at}` : 'machine: accounts ? (no dashboard has recorded any)');
  // the watchdog's word (kit-295): a supervisor out of its loop past three looks, with the command (operator's surfaces only)
  for (const r of roots) {
    let a = null;
    try { a = readJson(path.join(r, 'docs', 'devteam', 'run', 'accounts.json')); } catch {}
    const q = a?.supervisor_quiet;
    const age = Date.now() - Date.parse(a?.at);
    if (!(age >= 0 && age < ACCOUNTS_FRESH_MS) || !(Number(q?.looks) >= SUPERVISOR_QUIET_LOOKS)) continue;
    out(quietWords(q, null).machine(r));
  }
  const cap = acc?.capacity;
  if (cap && typeof cap.accounts === 'number') {
    const when = (t) => (t ? t.slice(0, 16).replace('T', ' ') : '-');
    // NONE only when every account is known to be full: usage that can't be read is unknown, not none
    const unknown = typeof cap.unknown === 'number' ? cap.unknown : 0;
    const flag = cap.room === 0 && unknown === 0 && cap.accounts > 0 ? ' NONE' : cap.gap ? ' GAP' : cap.room + unknown <= 1 && cap.accounts > 1 ? ' THIN' : '';
    out(`machine: capacity ${cap.room} of ${cap.accounts} accounts with room${unknown ? `, ${unknown} unknown (usage unreadable)` : ''}${flag}; active ${cap.active_week_pct ?? '?'}% week, ${cap.active_5h_pct ?? '?'}% 5h; room runs out ${cap.runs_out_at ? when(cap.runs_out_at) : cap.room ? 'after the next reset' : unknown ? 'unknown' : 'now'}; next reset ${when(cap.next_reset_at)}`);
  }
  // a hub that doesn't answer and each project's dashboard: nothing else says they went down
  const alert = readText(path.join(os.homedir(), '.box', 'alert'))?.trim();
  out(`machine: hub ${HUB_PORT} ${await hubLine(HUB_PORT)}${alert ? `; alert: ${alert}` : ''}`);
  // the hub's own failed owner actions (the threads with the operator), only when there are some
  const hubFailed = failedSendsCount(hubFailuresFile());
  if (hubFailed) out(`machine: hub ${HUB_PORT} failed-sends=${hubFailed} in the last 24h (devteam.mjs failures --hub)`);
  const boxed = boxStatusLine();
  if (boxed) out(boxed);
  // after the box line, which stays right after the hub's; the file name only, never the root it holds
  for (const s of machineRecords().strays) out(`machine: stray hub record ${/^[\w.-]{1,80}$/.test(s.file) ? s.file : '?'} (${s.why}; ignored, remove it)`);
  const notes = notedIn();
  if (flagStr('notes')) { const r = lastReview(notes); out(r === utcDay() ? `machine: daily review done ${r}` : `machine: daily review due (last ${r ?? 'never'})`); }
  // the operator's own PRs on the kit (operator.md, Pull requests upstream): one gh call, ? when it can't.
  // The search keeps the reply to PRs whose body has the operator's line (no fleet or owner PRs and
  // their comments); operatorPrsLine checks the line exactly, since search matches words, not lines
  if (flagStr('notes')) out(`machine: ${operatorPrsLine(sh('gh', ['pr', 'list', '-R', KIT_UPSTREAM, '--author', '@me', '--state', 'open', '--search', `"${OPERATOR_PR_MARK}" in:body`, '--limit', '100', '--json', 'number,headRefName,body,isDraft,headRefOid,createdAt,latestReviews,comments,statusCheckRollup'], { timeout: 15000, maxBuffer: 16 * 1024 * 1024 }), Date.now(), sh('gh', ['api', 'user', '--jq', '.login'], { timeout: 15000 }))}`); // gh-direct: the kit's own repo and this machine's own login, which no project here speaks for
  const flagged = [];
  const latest = new Map();
  for (const root of roots) {
    const n = path.basename(root);
    const runAt = (f) => path.join(root, 'docs', 'devteam', 'run', f);
    const hello = projectJson(root, ['hello', '--json']) ?? {};
    const files = projectJson(root, ['settings', '--get', 'worktree_files']);
    const missing = (Array.isArray(files) ? files : []).filter((f) => typeof f === 'string' && !fs.existsSync(path.join(root, f)));
    const mise = spawnSync('mise', ['ls', '--current', '--missing'], { cwd: root, encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'ignore'] });
    const tools = mise.error ? '?' : mise.stdout.split('\n').map((l) => l.trim().split(/\s+/)).filter(([t, v]) => t && v).map(([t, v]) => `${t}@${v}`).join(',') || 'ok';
    let rec = null;
    try { rec = readJson(runAt('supervisor-up.json')); } catch {}
    if (!rec || typeof rec !== 'object') rec = null;
    const noted = notedPaneOf(root);
    const supPane = supervisorPaneIn(root, noted, rec);
    const sup = supPane ? 'up' : supPane === undefined ? 'unknown' : 'down';
    const p = supervisorPaneIn(root, noted, rec, { strict: true });
    const kit = typeof hello.kit === 'string' ? hello.kit : '?';
    // the newest release of the project's own upstream, asked once per upstream
    const upstream = (projectKit(root, ['settings', '--get', 'upstream_repo']) ?? '').trim();
    if (upstream && !latest.has(upstream)) latest.set(upstream, sh('gh', ['release', 'list', '-R', upstream, '--limit', '1', '--json', 'tagName', '-q', '.[0].tagName'], { timeout: 8000 }) || null); // gh-direct: another project's upstream, named by -R; no repo of this kit's speaks for it
    const newest = latest.get(upstream);
    const base = kit.split('+')[0];
    const behind = newest && base !== newest && /^v\d/.test(base) && versionBefore(base, newest) ? ` behind=${newest}` : '';
    const port = readNum(runAt('dashboard-port')) ?? [...(readText(runAt('dashboard.log')) ?? '').matchAll(/started on http:\/\/127\.0\.0\.1:(\d+)/g)].pop()?.[1];
    const dash = port ? `${port}/${await portAnswers(port)}` : '-';
    let wt = '-';
    const wtDir = path.join(root, '.worktrees');
    if (fs.existsSync(wtDir)) {
      const du = spawnSync('du', ['-sk', wtDir], { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'ignore'] });
      const k = Number(du.stdout?.split(/\s/)[0]);
      wt = `${fs.readdirSync(wtDir).length}/${du.status === 0 && Number.isFinite(k) ? gb(k) : '?'}`;
    }
    const qs = openQuestionsOf(root);
    const q = qs ? qs.filter((x) => x?.id && !(notes && notes.includes(x.id))).length : '?';
    const ks = harvestOf(root, notes);
    // the box's own alert has the hub line; only the project's part is this project's attention
    const ownAlert = alertLessBox(hello.alert, hello.box_alert);
    if (ownAlert) flagged.push(`attention: ${n}: ${ownAlert}`);
    flagged.push(...unattendedStatusLines(n, hello));
    const state = p ? paneState(p) : null;
    // up, idle at its prompt, its fleet running or draining (a drain still merges what is in flight),
    // and no sign of its loop for 45 minutes: it ended its turn and stopped ticking (a resume that
    // only wrote the owner a summary), and nothing wakes it. Parked, it has nothing to start.
    const idle = sup === 'up' && state === 'ready' && ['run', 'drain'].includes(hello.fleet?.mode) ? supervisorIdleMinutes(root) : null;
    if (idle !== null) flagged.push(`attention: ${n} supervisor idle, not ticking for ${idle}m`);
    const sib = siblingOf(root, roots);
    // its overdue built-in duties (hello's duties): retro:7d,research:12d, - for none, ? from a kit too old to say
    // its failed owner actions in the last 24 hours (run/action-failures.jsonl; devteam.mjs failures reads them), - for none
    const failedSends = failedSendsCount(runAt('action-failures.jsonl')) || '-';
    const duties = Array.isArray(hello.duties) ? hello.duties.map((d) => `${/^[\w.-]{1,32}$/.test(String(d?.name)) ? d.name : '?'}:${Number.isSafeInteger(d?.overdue_days) ? d.overdue_days : '?'}d`).join(',') || '-' : '?';
    out(`${n} sup=${sup} fleet=${hello.fleet?.mode ?? '?'}${partlyHeld(hello.fleet)} kit=${kit} inbox=${hello.inbox ?? '?'} missing=${missing.join(',') || '-'} tools=${tools}${behind}${p ? ` pane=${p} state=${state}` : ''} goals=${Number.isSafeInteger(hello.pulse?.goal_moves?.stalled) ? `${hello.pulse.goal_moves.stalled}stalled/${Number(hello.pulse.goal_moves.waiting) || 0}waiting` : '?'} dash=${dash} wt=${wt} new-questions=${q} new-knowledge=${ks ? ks.length : '?'} duties=${duties} failed-sends=${failedSends}${sib ? ` sibling-of=${path.basename(sib)}` : ''}`);
  }
  // every agent's pane (never the owner's shell, never read): those stuck, and those that moved since the last reading
  const panes = (sh('tmux', ['list-panes', '-a', '-F', '#{pane_id}\t#{window_name}\t#{pane_current_command}\t#{session_name}']) ?? '').split('\n').filter(Boolean).map((l) => l.split('\t'));
  const seen = [];
  const changed = [];
  for (const [id, win, cmd, sess] of panes) {
    if (['shell', 'operator', 'dashboard'].includes(win) || win.startsWith('dash-')) continue;
    const s = paneState(id, cmd ?? '');
    if (['shell', 'other', 'gone'].includes(s)) continue;
    if (['dialog', 'limit'].includes(s)) flagged.push(`attention: ${id} ${sess}:${win} ${s}`);
    // the spinner and its counters change by the second; the rest is the agent's work
    const shown = (sh('tmux', ['capture-pane', '-p', '-t', id]) ?? '').split('\n').filter((l) => l.trim() && !/tokens|esc to/.test(l)).slice(0, -3);
    const sum = crypto.createHash('sha1').update(shown.join('\n')).digest('hex').slice(0, 12);
    seen.push(`pane ${id} ${sum}`);
    if (!lastText.split('\n').includes(`pane ${id} ${sum}`)) changed.push(id);
  }
  for (const f of flagged) out(f);
  out(`changed since last reading: ${changed.join(' ')}`);
  const now = Math.floor(Date.now() / 1000);
  if (now - (last.at ?? 0) >= Number(process.env.DEVTEAM_STATUS_SECONDS ?? 1200)) writeText(statusLastFile(), [`at ${now}`, `disk ${free}`, ...seen].map((l) => `${l}\n`).join(''));
}
// The operator's open PRs on the kit, from gh pr list's JSON, as one digest line: those that need it
// now. A PR's verdicts are its GitHub reviews that approve or request changes, and quality.md §3's
// `Verdict: APPROVE|CHANGES <sha>` line in a review or comment (the operator's reviewers share its gh
// login, so most are comments). A PR needs the operator when its latest verdict is CHANGES at its
// head, when a check at its head failed, or when no verdict names its head a day after its last
// comment or review, or its opening (a fix pushed and never looked at again). Drafts wait.
// Which PRs are the operator's: the box's gh login is shared by the owner, the supervisors and other
// sessions, so --author @me is not enough. The operator ends every PR body it opens with the line
// OPERATOR_PR_MARK (operator.md, Pull requests upstream), and only a PR whose body has that line on
// its own counts: it is set when the PR is opened, needs no records to agree, and a reader can see
// it on the PR. Branches the fleets and the kit's own releases push (ticket/, plan/, chore-,
// release-prep-) aren't the operator's even so. gh gives a PR's first 100 comments: a longer
// thread's latest verdict is unread.
// Whose word counts: the kit's repo is public, so anyone can comment "Verdict: APPROVE <sha>" on an
// operator PR. Only reviews and comments by this machine's own gh login (me: gh api user, asked once
// a run) are verdicts, or restart the wait; with no login known (gh missing, logged out or offline,
// or an answer that isn't a login), none is: fail closed, the line says so, and a PR waits as one
// with no review.
export const OPERATOR_PR_MARK = 'Opened by the box operator.';
export const OPERATOR_PR_WAIT_MS = 15 * 60000;
export function operatorPrsLine(text, now = Date.now(), login = null) {
  const me = typeof login === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(login.trim()) ? login.trim() : null;
  let prs;
  try { prs = JSON.parse(text); } catch { return 'operator PRs: ?'; }
  if (!Array.isArray(prs)) return 'operator PRs: ?';
  const marked = (body) => String(body ?? '').split(/\r?\n/).some((l) => l.trim() === OPERATOR_PR_MARK);
  const mine = prs.filter((p) => p && Number.isInteger(p.number) && typeof p.headRefName === 'string' && !/^(ticket\/|plan\/|chore-|release-prep-)/.test(p.headRefName) && marked(p.body) && p.isDraft !== true);
  if (!mine.length) return 'operator PRs: none open';
  const atHead = (sha, head) => typeof sha === 'string' && typeof head === 'string' && sha.length >= 7 && head.toLowerCase().startsWith(sha.toLowerCase());
  const RED = new Set(['FAILURE', 'TIMED_OUT', 'STARTUP_FAILURE', 'ACTION_REQUIRED', 'ERROR']);
  // the line's last verdict; reviewers may add a note after the sha ("Verdict: CHANGES <sha> (F1, F2)")
  const verdictIn = (body, at) => {
    const v = [...String(body ?? '').matchAll(/^Verdict:[ \t]*(APPROVE|CHANGES)[ \t]+([0-9a-fA-F]{7,40})(?![0-9a-zA-Z])[^\n]*$/gm)].pop();
    return v ? { v: v[1], sha: v[2], at: String(at ?? '') } : null;
  };
  // GitHub logins ignore case; no login known, no one's word counts
  const own = (x) => me !== null && typeof x?.author?.login === 'string' && x.author.login.toLowerCase() === me.toLowerCase();
  const need = [];
  for (const p of mine) {
    const verdicts = [];
    const reviews = (Array.isArray(p.latestReviews) ? p.latestReviews : []).filter(own);
    const comments = (Array.isArray(p.comments) ? p.comments : []).filter(own);
    for (const r of reviews) {
      const v = verdictIn(r.body, r.submittedAt);
      if (v) verdicts.push(v);
      else if (r.state === 'CHANGES_REQUESTED' || r.state === 'APPROVED') verdicts.push({ v: r.state === 'APPROVED' ? 'APPROVE' : 'CHANGES', sha: r.commit?.oid, at: String(r.submittedAt ?? '') });
    }
    for (const c of comments) {
      const v = verdictIn(c.body, c.createdAt);
      if (v) verdicts.push(v);
    }
    const last = verdicts.sort((x, y) => x.at.localeCompare(y.at)).pop();
    const why = [];
    if (last?.v === 'CHANGES' && atHead(last.sha, p.headRefOid)) why.push('changes requested');
    const checks = Array.isArray(p.statusCheckRollup) ? p.statusCheckRollup : [];
    if (checks.some((c) => c && (RED.has(c.conclusion) || RED.has(c.state)))) why.push('CI red');
    if (!last || !atHead(last.sha, p.headRefOid)) {
      // from its newest word: the operator comments what it changed when it pushes (operator.md); any
      // comment of the box login's restarts the wait, so a thread kept busy without a verdict waits longer to be flagged
      const said = [p.createdAt, ...comments.map((c) => c.createdAt), ...reviews.map((r) => r.submittedAt)];
      const since = Math.max(0, ...said.map((t) => Date.parse(t) || 0));
      const waited = since ? now - since : 0;
      if (waited > OPERATOR_PR_WAIT_MS) why.push(`${last ? 'no review of its head' : 'no review'} ${waited < 3600000 ? `${Math.floor(waited / 60000)}min` : `${Math.floor(waited / 3600000)}h`}`);
    }
    if (why.length) need.push(`#${p.number} ${why.join(' and ')}`);
  }
  return `operator PRs: ${mine.length} open, ${need.length ? `${need.length} need you (${need.join(', ')})` : 'none need you'}${me ? '' : '; verdicts unread: the gh login is unknown'}`;
}
export function accountsState() {
  try {
    const s = JSON.parse(readText(ACCOUNTS_FILE));
    const age = Date.now() - Date.parse(s.at);
    return age >= 0 && age < ACCOUNTS_FRESH_MS ? { ...s, active_no_room: s.active_no_room === true, needs_login: Array.isArray(s.needs_login) ? s.needs_login.map(String) : [], restart_gave_up: Array.isArray(s.restart_gave_up) ? s.restart_gave_up.map(String) : [], slot_held: Number.isInteger(s.slot_held) && s.slot_held > 0 ? s.slot_held : 0, slot_held_since: Number.isFinite(Date.parse(s.slot_held_since)) ? s.slot_held_since : null } : null;
  } catch { return null; }
}
// The supervisor watchdog. wait is the one loop that acts on findings, and nothing else watched it:
// a supervisor alive but out of its loop (its turn ended at its prompt, a shell, a dialog) froze the
// fleet while every finding was still worked out and nobody read it. So the minute tick looks: when
// its last check (supervisorCheckedAt: a wait, or a tick's host check) is older than two
// tick_minutes and the goals' moves the last metrics run cached (MOVES_CACHE, flags worked out again
// by age, as moveFlag does, since a quiet supervisor runs no metrics) hold one owed or stalled, it
// types one line into the supervisor's pane, at most once a tick_minutes, and only when the pane is
// idle at an empty input box: never into a running turn, a half-typed line or a dialog. Each such
// look counts, typed or not (a shell or a dialog can't take the line); so does a turn still running
// STUCK_TICKS tick_minutes after the check, and a pane running Codex or OpenCode, both untyped
// (kit-1261). At SUPERVISOR_QUIET_LOOKS hello's alert names it for the hub. A newer check starts it
// over; no owed move ends it. { since: the check it is quiet from, min, owed: words, looks, nudged,
// at: the last look, pane?: what that look found when it couldn't type (busy, shell, codex,
// opencode; quietWords says it) } or null.
export const SUPERVISOR_QUIET_LOOKS = 3;
export function quietSupervisor(before, now = Date.now()) {
  const tickMs = (Number(loadSettings().tick_minutes) > 0 ? Number(loadSettings().tick_minutes) : 15) * 60000;
  const at = supervisorCheckedAt();
  // another machine supervises this repo, or this one never checked: not a loop that stopped
  if (!at || hostState().refused === true || now - Date.parse(at) < 2 * tickMs) return null;
  let cache = null;
  try { cache = readJson(MOVES_CACHE()); } catch {}
  const owed = (Array.isArray(cache?.moves) ? cache.moves : []).filter((m) => isObj(m) && typeof m.since === 'string' && ['owed', 'stalled'].includes(moveFlag(m).flag));
  // a move under way: the supervisor ends its session as a move's last step (kit-295)
  if (!owed.length || movingFleet()) return null;
  const min = Math.floor((now - Date.parse(at)) / 60000);
  const prev = before?.supervisor_quiet?.since === at ? before.supervisor_quiet : null;
  const last = Date.parse(prev?.at) || 0;
  if (prev && last <= now && now - last < tickMs) return { ...prev, min };
  const words = `${owed[0].subject} ${owed[0].move}${owed.length > 1 ? ` (and ${owed.length - 1} more)` : ''}`;
  const busy = (screen) => screen.filter((l) => l.trim()).slice(-15).some((l) => PANE_WORKING.test(l));
  // the supervisor's own pane only (watchdogPane, kit-295): a pane that isn't its gets no line, and the look counts
  // a look that can't count keeps the record but not what an earlier look found: the pane has moved on
  const unseen = () => { if (!prev) return null; const { pane: _, ...rest } = prev; return { ...rest, min }; };
  const pane = watchdogPane();
  const { target } = pane;
  let typed = false;
  // what the look found when it can't type, for the words (kit-1261)
  let found = pane.shell ? 'shell' : null;
  if (target) {
    const screen = paneScreen(target);
    // a turn running four tick_minutes after the last check is stuck, as far as anyone can tell: its
    // look counts, untyped (kit-1261)
    const stuck = busy(screen) && now - Date.parse(at) >= STUCK_TICKS * tickMs;
    // Codex or OpenCode: their prompt isn't Claude Code's input box (a placeholder in it would read as
    // a half-typed line), so nothing is typed there and the look counts (kit-1261)
    const other = paneOtherAgent(target);
    // its turn is running, someone is typing a line or is at the pane: it is not out of its loop, so no look counts
    if ((busy(screen) && !stuck) || (!other && (paneDraftIn(screen) ?? '') !== '') || clientActiveOn(target)) return unseen();
    // Codex or OpenCode is named whenever its look counts: Esc and recover --nudge are Claude Code's
    found = other ?? (stuck ? 'busy' : null);
  }
  if (target && !found) {
    // one line at a time, however many dashboards tick this project, and none a tick_minutes after
    // the last (recover --nudge's too): under a held lock, or that soon, no look counts (kit-295)
    const r = tryLock(WATCHDOG_FILE, () => {
      const last = lastNudgeAt();
      if (last <= now && now - last < tickMs) return 'soon';
      const ok = typeQuietLine(target, quietLine(min, words)) === null;
      if (ok) saveNudgeAt();
      return ok;
    }, { staleMs: 60000 });
    if (r === undefined || r === 'soon') return unseen();
    typed = r === true;
  }
  return { since: at, min, owed: words, looks: (prev?.looks ?? 0) + 1, nudged: (prev?.nudged ?? 0) + (typed ? 1 : 0), at: new Date(now).toISOString(), ...(found ? { pane: found } : {}) };
}
// Not supervisorOnly: that records this process's pane as the supervisor's, and this runs under the dashboard.
export function cmdAccountsTick() {
  const began = Date.now();
  if (logWriter() !== 'supervisor' || ['worker', 'planner'].includes(process.env.DEVTEAM_ROLE)) die('accounts-tick: the supervisor does this');
  noteSupervisorFromTick();
  const bin = findCswap();
  const before = accountsState();
  const state = { at: nowIso(), cswap: !!bin, active: null, active_no_room: false, exhausted: false, needs_login: [], restart_gave_up: [], supervisor_limit: null, resumed: [], relaunched: [] };
  // sessions whose resume found no setup slot (restartPane or relaunchGone): no attempt, tried next tick
  state.slot_held = 0;
  let switched = false;
  let supervisorRestarted = false;
  let supervisorRefused = null;
  // sessions sent a prompt after a login change (loginChangedStop), not restarted: in resumed too
  const continued = new Set();
  // started fresh at another account's dialog, or begun under another account (kit-1486): name to why
  const freshWhy = new Map();
  // only the kit's own sessions, and only those it would launch now: a held one stays as it is
  const launchOf = (name) => (name.startsWith('plan-') ? ['planner', name.slice('plan-'.length)] : tickets().has(name) ? ['worker', name] : null);
  // a ticket's held field holds it too: nothing runs for a held ticket
  const held = (name) => ['done', 'parked'].includes(workerState(name)?.phase) || !!mergeShaFor(name) || isHeld(tickets().get(name) ?? {}) || ['park', 'let-go'].includes(sessionMode(name)) || !!draining();
  // one restart a tick (up to 3 relaunches, below), in what's left of it; the rest still report if
  // they've given up. A budget of 0 only looks: claimRestart takes nothing from the record.
  let tries = 0;
  const budget = (cap = 1, need = RESTART_MIN_MS) => { const left = RESTART_TICK_MS - (Date.now() - began); return tries >= cap || left < need ? 0 : Math.min(RESTART_CHILD_MS, left); };
  if (bin) {
    const who = (x) => (x && typeof x === 'object' ? x.email ?? x.alias ?? x.number ?? '?' : x ?? '?');
    const saySwitched = (e) => out(`cswap switched account${e.from || e.to ? `: ${who(e.from)} -> ${who(e.to)}` : ''}`);
    const claimed = !!flags.rotate && claimRotation();
    if (claimed) {
      const r = rotateAccounts(bin);
      if (!r.ok) out(r.failure);
      r.switched.forEach(saySwitched);
      switched = r.switched.length > 0;
      state.exhausted = r.exhausted;
    }
    // what restarts, relaunches and wakes are decided on below: never a shared list near a limit
    const rows = cswapForDecisions(bin);
    if (rows) {
      state.needs_login = rows.filter((a) => a.usageStatus === 'relogin_required').map((a) => String(a.alias ?? a.email ?? a.number));
      state.capacity = capacityOf(rows);
      const usable = rows.filter((a) => !a.disabled);
      if (usable.length && usable.every(accountKnownFull)) state.exhausted = true;
      const active = rows.find((a) => a.active);
      state.active = active ? String(active.email ?? active.number) : null;
      // What a session started now would run into: known full, or stopped on a per-model limit.
      state.active_no_room = !!active && (accountKnownFull(active) || (active.usageStatus === 'ok' && Array.isArray(active.usage?.scoped) && active.usage.scoped.some((x) => x?.pct >= 100)));
      if (claimed && !switched && accountKnownFull(active)) {
        const s = leaveFullAccount(bin, active, rows, began);
        if (s?.failure) out(s.failure);
        else if (s?.moved) {
          saySwitched(s);
          switched = true;
          state.exhausted = false;
          state.active = s.to ? String(s.to.email ?? s.to.number) : null;
          state.active_no_room = false;
        } else if (s) out(`cswap stayed on ${who(active)}: ${s.reason ?? 'no reason given'}`);
      }
      // A session holds the old login for about 30 s after a switch (macOS), and any dashboard's
      // rotation can be the one that switched: resume only on an account this project's last tick saw too.
      if (!switched && state.active && before?.active === state.active && accountHasRoom(active)) {
        const sup = restartSupervisor(budget());
        if (sup?.refused) { supervisorRefused = sup.refused; out(`the supervisor is stopped at a usage limit and was not restarted: ${sup.refused}`); }
        else if (sup === 'gave-up') state.restart_gave_up.push('supervisor');
        else if (sup) tries += 1;
        if (sup === 'restarted') { supervisorRestarted = true; out('restarted the supervisor: it had stopped at a usage limit'); }
        // continued, it is starting a turn as a restarted one is: no limit to report, no held line now
        if (sup === 'continued') { supervisorRestarted = true; state.resumed.push('supervisor'); continued.add('supervisor'); }
        for (const { name } of ourWindows(tmuxSession())) {
          const launch = launchOf(name);
          if (!launch || held(name)) continue;
          const did = restartPane(name, launch, budget(), state.active);
          if (did === 'gave-up') state.restart_gave_up.push(name);
          else if (did === 'slot-held') state.slot_held += 1;
          else if (did) tries += 1;
          // a fresh start is booked as a restart: no held line is flushed into it while it comes up
          if (did === 'fresh-dialog' || did === 'fresh-began-under') freshWhy.set(name, did === 'fresh-dialog' ? "it was stopped at another account's dialog" : 'its conversation began under another account');
          if (did === 'restarted' || did === 'continued' || freshWhy.has(name)) state.resumed.push(name);
          if (did === 'continued') continued.add(name);
        }
      }
      for (const w of state.resumed) out(freshWhy.has(w) ? `started ${w} fresh: ${freshWhy.get(w)}` : continued.has(w) ? `continued ${w}: its login changed while it was stopped` : `restarted ${w}: it had stopped at a usage limit`);
    }
  }
  // After a dead machine, with or without cswap. Not onto an account known to be full: the session
  // would only stop again, and it is still there for a later tick.
  // Up to 3 a tick while the machine's memory is under its ceiling (or unread), and none at or over
  // it: memory is read again before each one, as a new start reads it, so a box near its cap waits
  // for room instead of coming back all at once (every fleet on a restarted box relaunches together:
  // up to 3 a tick each took a 32 GB box from 1 to 18 GB in three minutes, then past its cap). One
  // held for memory is still looked at with a budget of 0, so one past its caps is still said
  // (restart-gave-up); how many wait (memory_held) is said when it changes, not every minute. A
  // resume runs its repo's worktree_setup before its window exists, and that can take most of the
  // 100 s: a later relaunch whose repo has one starts only with the full 100 s left, so it is never
  // cut short into a spent attempt; it waits for the next tick instead.
  // The responder, which the relaunches below don't bring back: launchOf and lastLaunches know
  // workers and planners only, so after a restart its window stayed gone until the supervisor ran
  // responder --resume (incident 5). Looked at first, so the owner's fast lane is back before the
  // tick's 3 relaunches go to workers and planners; again after them only when it wasn't down at the
  // first look, which may have been before a relaunch made the fleet's session. Never held at the
  // memory ceiling: it is one small session per project, and the box's restarts come from far
  // bigger causes (a whole fleet's workers coming back at once); held, the owner's turns go to a
  // supervisor that is itself recovering. Still not onto an account with no room: it would stop at
  // its limit on its first turn, stuck, and nothing restarts a stuck responder, where a down one
  // comes back once the account has room. One of the tick's restarts, under the caps every
  // relaunch shares. Since when it is down, kept while it stays down, so responder-down turns high
  // after RESPONDER_DOWN_HIGH_MS (never for one stopped on purpose).
  const responderBack = () => {
    const down = responderDown();
    if (!down) return false;
    const did = !down.relaunch || state.active_no_room ? null : relaunchResponder(budget(3));
    if (did === 'gave-up') state.restart_gave_up.push(RESPONDER_NAME);
    else if (did) tries += 1;
    if (did === 'relaunched') { state.relaunched.push(RESPONDER_NAME); out(`relaunched the responder: ${down.problem}`); }
    else if (!down.stopped) state.responder_down_since = before?.responder_down_since || state.at;
    return true;
  };
  const responderLooked = responderBack();
  state.memory_held = 0;
  if (!state.active_no_room) {
    const gone = sessionsToRelaunch(launchOf, held);
    const settings = gone.length ? loadSettings() : null;
    let said = null;
    for (const { name, launch } of gone) {
      const full = memoryFull(settings);
      const could = full ? budget(3) : 0;
      if (full) said = full;
      // read before the child, which rewrites the record (kit-1486)
      const fresh = launchAccount.differs(name, state.active);
      const did = relaunchGone(name, launch, full ? 0 : budget(3, tries && tries < 3 && hasWorktreeSetup(name, launch) ? RESTART_CHILD_MS : RESTART_MIN_MS), state.active, fresh);
      if (did === 'gave-up') state.restart_gave_up.push(name);
      else if (did === 'slot-held') state.slot_held += 1;
      else if (did) tries += 1;
      else if (could) state.memory_held += 1;
      if (did === 'relaunched') { state.relaunched.push(name); out(`relaunched ${name}: its window was gone${fresh ? '; started fresh: its conversation began under another account' : ''}`); }
    }
    if (state.memory_held && state.memory_held !== before?.memory_held) out(`${plural(state.memory_held, 'gone session')} wait${state.memory_held === 1 ? 's' : ''} for room to relaunch: ${said.words}`);
  }
  if (!responderLooked && state.relaunched.length) responderBack();
  // Suspended sessions with a line held for them (suspend_idle_minutes), with or without the
  // setting now: up to 3 a tick, as wakeVerdict allows (none at or over the memory ceiling, as the
  // relaunch above; a park ruling always). On an account with no room one would only stop at its
  // limit: it waits, its line still held. A refused resume is kept (wake_refused) until one goes
  // through, and is a finding (suspended-not-woken).
  // first, a suspended session that can never be resumed (suspendedPastResume) is ended, and the
  // lines held for it let go, each said in the log, where its recipient reads it
  try { for (const { name, why } of endPastResume()) out(`ended ${name}: it was suspended and ${why}, so nothing can resume it; any line held for it is let go (the log has it)`); } catch (e) { warn(`suspended sessions past resuming: ${e?.message ?? e}`); }
  const woken = [];
  const refusedBefore = before?.wake_refused && typeof before.wake_refused === 'object' ? before.wake_refused : {};
  state.wake_refused = {};
  state.wake_waiting = 0;
  // on an account with no room nothing is woken, a park ruling's wake included: it would stop at its
  // limit on its first turn. What was refused stays said
  if (state.active_no_room) for (const [k, v] of Object.entries(refusedBefore)) if (typeof v === 'string') state.wake_refused[k] = v;
  if (!state.active_no_room) {
    const settings = loadSettings();
    for (const { name, launch } of suspendedToWake(launchOf)) {
      // a park ruling whose park was lifted meanwhile is not what wakes it
      if (dropLiftedParkRulings(name, launch) && !heldPending(suspendedHeldKey(name))) continue;
      const v = wakeVerdict(name, launch, settings);
      const report = {};
      const fresh = launchAccount.differs(name, state.active);
      const did = v.wait ? null : wakeSuspended(name, launch, budget(3, tries && tries < 3 && hasWorktreeSetup(name, launch) ? RESTART_CHILD_MS : RESTART_MIN_MS), v.force, report, state.active, fresh);
      if (v.wait) state.wake_waiting += 1;
      if (did === 'gave-up') state.restart_gave_up.push(name);
      else if (did === 'slot-held') state.slot_held += 1;
      else if (did && did !== 'left') tries += 1;
      if (did === 'failed') state.wake_refused[name] = report.why;
      else if (!['woken', 'left'].includes(did) && typeof refusedBefore[name] === 'string') state.wake_refused[name] = refusedBefore[name];
      if (did === 'woken') { woken.push(name); out(`resumed ${name}: it was suspended and a line is held for it${v.force ? ', the park ruling its hold sent it (--force)' : ''}${fresh ? '; started fresh: its conversation began under another account' : ''}`); }
    }
    if (state.wake_waiting && state.wake_waiting !== before?.wake_waiting) out(`${plural(state.wake_waiting, 'suspended session')} with a line held wait${state.wake_waiting === 1 ? 's' : ''} to be resumed`);
  }
  // then the idle ones go; a failure here never stops the tick's own record
  try { for (const name of suspendIdleSessions(launchOf, held)) out(`suspended ${name}: idle at its prompt past suspend_idle_minutes`); } catch (e) { warn(`suspend idle sessions: ${e?.message ?? e}`); }
  // IT-1: thread sessions: idle ones sleep, all of them with owner_sessions off, and an asleep one's worktree goes after 7 days
  try { for (const did of threadSessionsTick()) out(`thread session: ${did}`); } catch (e) { warn(`thread sessions: ${e?.message ?? e}`); }
  // since when any has waited, kept while some still do, so the wait is a finding, never silent
  if (state.slot_held) state.slot_held_since = (before?.slot_held && before.slot_held_since) || state.at;
  if (state.slot_held && state.slot_held !== before?.slot_held) out(`${plural(state.slot_held, 'gone session')} wait${state.slot_held === 1 ? 's' : ''} for a setup slot`);
  // in tmux or not, with or without cswap; just restarted, it hasn't stopped
  state.supervisor_limit = supervisorRestarted ? null : supervisorLimit();
  if (state.supervisor_limit && supervisorRefused) state.supervisor_limit.refused = supervisorRefused;
  resendSupervisorLostEnter();
  // lines held while a pane asked (typeInto), typed once it is ready; never into a session this
  // tick just restarted, whose agent is still coming up
  const session = tmuxSession();
  const supKey = (() => { const { target } = resolvePane(supervisorTarget()); return target ? paneKey(target) : null; })();
  flushAllHeld([...(supervisorRestarted && supKey ? [supKey] : []), ...[...state.resumed.filter((n) => !(n === 'supervisor' && continued.has(n))), ...state.relaunched, ...woken].map((n) => `${session}:${n}`)]);
  // an idle responder with turns queued for it is told so, once a minute (kit-104); a failure here
  // never stops the tick's own record
  try { nudgeResponder(); } catch (e) { warn(`responder nudge: ${e?.message ?? e}`); }
  // a supervisor out of its wait loop with work owed: not one at a limit or restarted just now,
  // which has its own report; a failure here never stops the tick's own record
  state.supervisor_quiet = null;
  if (!state.supervisor_limit && !supervisorRestarted) {
    try { state.supervisor_quiet = quietSupervisor(before); } catch (e) { warn(`supervisor watchdog: ${e?.message ?? e}`); }
  }
  fs.mkdirSync(runDir, { recursive: true });
  const tmp = `${ACCOUNTS_FILE}.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, ACCOUNTS_FILE);
  // auto-start (auto_start_ready, and the room-freed wake), after the tick's own record is written, so
  // a slow one never costs it; its start runs detached, so the tick never waits on a setup. Not on a
  // session's own dashboard (its tick runs with the hub record off), nor on a machine that doesn't
  // hold the fleet: only the project's own supervisor machine starts work.
  if (!hubRecordOff() && !hostState().refused) try { autoStartTick(began + RESTART_TICK_MS); } catch (e) { warn(`auto-start: ${e?.message ?? e}`); }
}

export function autoStartState() {
  try { const j = JSON.parse(readText(AUTO_START_FILE) ?? 'null'); return j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch { return null; }
}
// The machine's CPUs as its cgroup allows (cpu.max's quota over its period), else every CPU this
// process may use; and its 5-minute load average (/proc/loadavg, else os.loadavg), or null.
export function machineCpus() {
  try {
    const [quota, period] = (readText(path.join(process.env.DEVTEAM_CGROUP ?? '/sys/fs/cgroup', 'cpu.max')) ?? '').trim().split(/\s+/);
    const q = Number(quota), p = Number(period);
    if (quota !== 'max' && q > 0 && p > 0) return q / p;
  } catch {}
  return typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length || 1;
}
// The host's CPUs, which /proc/loadavg's load is over (DEVTEAM_HOST_CPUS for a test).
export function hostCpus() {
  const e = Number(process.env.DEVTEAM_HOST_CPUS);
  return e > 0 ? e : os.cpus().length || 1;
}
export function machineLoad5() {
  const t = readText(process.env.DEVTEAM_LOADAVG ?? '/proc/loadavg');
  const v = Number((t ?? '').trim().split(/\s+/)[1]);
  if (t !== null && Number.isFinite(v) && v >= 0) return v;
  if (process.env.DEVTEAM_LOADAVG) return null;
  const o = os.loadavg()[1];
  return Number.isFinite(o) && os.platform() !== 'win32' ? o : null;
}
// A process's start time (/proc/<pid>/stat's starttime, in clock ticks since boot), or null where it
// can't be read (no /proc): with the pid, it names one process, so a pid reused later is another.
export function pidStartTicks(pid) {
  const t = readText(`/proc/${pid}/stat`);
  if (!t) return null;
  const v = t.slice(t.lastIndexOf(')') + 2).split(' ')[19];
  return /^\d+$/.test(v ?? '') ? v : null;
}
// That process, still alive: its pid, and its start time where both are known.
export const pidLive = (pid, ticks) => { if (!Number.isInteger(pid) || !pidAlive(pid)) return false; if (!ticks) return true; const now = pidStartTicks(pid); return now === null || now === String(ticks); };
export function startsInFlight() {
  let names = [];
  try { names = fs.readdirSync(STARTING_DIR).filter((n) => n.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const n of names) {
    const file = path.join(STARTING_DIR, n);
    try {
      const j = JSON.parse(readText(file) ?? 'null');
      const at = Date.parse(j?.at);
      if (j && j.pid === process.pid) continue;
      if (!j || !Number.isInteger(j.pid) || !Number.isFinite(at) || Date.now() - at > 86400000 || !pidLive(j.pid, j.start)) { if (j || Date.now() - (fs.statSync(file).mtimeMs) > 60000) fs.rmSync(file, { force: true }); continue; }
      out.push({ ...j, at });
    } catch {}
  }
  return out;
}
// The gate every start of a worker or planner goes through, whoever asks and with whatever flags: one that is held
// (session-bounds@1, 7) is refused, with why and the way out. --cleared "<what changed>" ends the hold, in the log and for the
// watch. Where who is held can't be read, it says so and lets the start through: a damaged file never keeps a fleet down.
function startGate(role, id, name, by) {
  const C = boundsCommand, words = flags.cleared === undefined ? null : (flagStr('cleared') ?? '').split('\n')[0].trim().slice(0, 300);
  if (words === '') die(`--cleared needs words: what changed since ${name} was held. Nothing was started`);
  if (words && by === AUTO_START_FOR) die('--cleared says what someone changed: an automatic start has nothing to say. Nothing was started');
  const dir = path.dirname(memoryFile()), h = C.holds(dir), s = { id: sessionBounds.id(role, realPath(mainRoot), id), kind: role }, now = Date.now();
  if (h.problem) return warn(`${h.problem}: whether ${name} is held can't be told, so it starts${words ? ', and nothing was cleared' : ''}`);
  if (!h.of(s, now).held) { if (words) warn(`${name} is not held: nothing was cleared`); return; }
  if (words) {
    const no = C.clear(dir, s.id, new Date(now).toISOString(), () => appendLog({ type: 'act', class: 'worker-slots', what: `cleared the hold on ${role} ${name}: ${words}`, refs: [role === 'worker' ? id : `plan/${id}`], reversible: true }, 'supervisor'));
    if (no) die(`${name} is still held: ${no}. Nothing was started`);
    return out(`${name} is no longer held; one more stop within 6 hours holds it again`);
  }
  const [why, last] = C.why(h, s, now);
  if (!h.off) die(`${name} is ${why}: fix the cause, then start it with --cleared "<what changed>" ${last}`);
}
// Mark this process's start in flight, in a file of its own (removed as it exits, however it exits
// short of a signal; startsInFlight removes one whose process is gone).
export function markStartInFlight(role, id, name, by) {
  startGate(role, id, name, by); // outside the try below, which swallows what it throws
  sessionTemp.of(role, id);
  try {
    fs.mkdirSync(STARTING_DIR, { recursive: true });
    const file = path.join(STARTING_DIR, `${name}.${process.pid}.json`);
    fs.writeFileSync(file, `${JSON.stringify({ name, role, id, by, at: nowIso(), pid: process.pid, start: pidStartTicks(process.pid) })}\n`);
    process.on('exit', () => { try { fs.rmSync(file, { force: true }); } catch {} });
  } catch {}
}
// deadline: ms past which the read stops (a tick's, so a slow repo never holds accounts-tick past the
// dashboard's kill); it throws AUTO_START_SLOW, and the tick does nothing.
export const AUTO_START_SLOW = 'auto-start: the read ran past its time';
export function autoStartInputs(now = Date.now(), deadline = Infinity) {
  const late = () => { if (Date.now() > deadline) throw new Error(AUTO_START_SLOW); };
  // a start in flight counts as running (readyData: a worker toward the caps, as touching its files,
  // its ticket off the list); the supervisor's (or anyone's but the kit's own) as its move, now
  const { rows, active, perComponent, sessions, settings: s } = readyData();
  late();
  const flying = startsInFlight();
  const legacy = draining();
  const fm = legacy ? 'park' : fleetMode();
  const m = machineMemory();
  const ceiling = memoryCeilingProblem(s.machine_memory_ceiling) ? MEMORY_CEILING_DEFAULT : s.machine_memory_ceiling;
  // ever launched: a worker-slots act names it, or it has a phase line (a start the kit didn't log)
  const launched = new Set(sessionMarks().keys());
  for (const r of rows) { late(); if (lastPhaseOf(r.id)) launched.add(r.id); }
  late();
  // the supervisor's own moves: a start, end or suspend of a session (not the kit's auto-start), and any
  // hold or release of a ticket or goal, whoever wrote it (an owner's hold is a decision being made too)
  let supervisorAt = null;
  const startsAt = [];
  for (const l of readLog().lines) {
    const at = Date.parse(l.at);
    if (!Number.isFinite(at)) continue;
    const auto = l.type === 'act' && l.class === 'worker-slots' && l.for === 'auto-start';
    if (auto) { startsAt.push(at); continue; }
    const own = (l.type === 'act' && l.class === 'worker-slots' && l.by === 'supervisor') || (l.type === 'ticket' && ('held' in l)) || (l.type === 'goal' && ('hold' in l));
    if (own && (supervisorAt === null || at > supervisorAt)) supervisorAt = at;
  }
  late();
  for (const f of flying) {
    if (f.by === AUTO_START_FOR) startsAt.push(f.at);
    else if (supervisorAt === null || now > supervisorAt) supervisorAt = now;
  }
  return {
    now, mode: s.auto_start_ready, ready: rows, active, perComponent, sessions,
    caps: { max_active_tickets: s.max_active_tickets, max_active_per_component: s.max_active_per_component },
    memory: m ? { inUse: m.inUse, max: m.max, ceiling } : null,
    load: (() => { const avg5 = machineLoad5(); const cpus = machineCpus(); return avg5 === null ? null : { avg5: autoStartLoad(avg5, cpus, hostCpus()), max: autoStartMaxLoad(s.auto_start_max_load, cpus) }; })(),
    fleet: legacy ? `the fleet is drained by an old drain (${legacy.id})` : fm ? `the fleet is ${holdWords(fm)}` : null,
    launched: [...launched], supervisorAt, startsAt,
  };
}
// auto-start-tick: one tick by hand; the dashboard runs it each minute as accounts-tick's last step,
// as the supervisor. It decides (autoStartDecide), starts at most one ticket as worker <id> --for
// auto-start would, and leaves at most one wake for wait. What it says goes to the dashboard's log
// once, however many ticks repeat it.
export function cmdAutoStartTick() {
  if (logWriter() !== 'supervisor' || ['worker', 'planner'].includes(process.env.DEVTEAM_ROLE)) die('auto-start-tick: the supervisor does this');
  autoStartTick(Date.now() + RESTART_CHILD_MS);
}
// One auto-start tick: accounts-tick's last step each minute (in its child, so a quiet minute starts
// no other node process), or auto-start-tick by hand. until: ms by which it is done (accounts-tick's
// own end, well before the dashboard kills it). With auto_start_ready off it reads nothing; with less
// than AUTO_START_MIN_MS left it waits for the next tick; its read stops at AUTO_START_READ_MS, or
// short of until; a start is launched only with time still left after the read. Its lines start
// "auto-start:" in the dashboard's log.
export const AUTO_START_MIN_MS = 20000;
export const AUTO_START_READ_MS = 30000;
export function autoStartTick(until) {
  if (autoStartMode(loadSettings().auto_start_ready) === 'off') return;
  if (until - Date.now() < AUTO_START_MIN_MS) return;
  const say = (l) => out(`auto-start: ${l}`);
  // one tick at a time across a project's dashboards: a lock file, taken over once its holder is gone
  // or it is older than a tick can run
  const lock = AUTO_START_LOCK;
  fs.mkdirSync(runDir, { recursive: true });
  const take = () => { try { fs.writeFileSync(lock, `${process.pid}\n`, { flag: 'wx' }); return true; } catch { return false; } };
  if (!take()) {
    let stale = true;
    let was = null;
    try { was = Number(readText(lock)); stale = !pidAlive(was) || Date.now() - fs.statSync(lock).mtimeMs > 3 * 60000; } catch {}
    if (!stale) return;
    // a stale lock is moved aside (a rename is atomic, so one taker gets it); one that turns out to be
    // another taker's new lock, not the stale one, is put back (a link never overwrites), and this tick waits
    const aside = `${lock}.${process.pid}`;
    try { fs.renameSync(lock, aside); } catch { return; }
    if (Number(readText(aside)) !== was) { try { fs.linkSync(aside, lock); } catch {} fs.rmSync(aside, { force: true }); return; }
    fs.rmSync(aside, { force: true });
    if (!take()) return;
  }
  try {
    try { autoStartTickHeld(until, say); } catch (e) { if (e?.message === AUTO_START_SLOW) say(`its read ran past ${Math.round(AUTO_START_READ_MS / 1000)} s or the tick's time; nothing this tick`); else throw e; }
  } finally { try { if (Number(readText(lock)) === process.pid) fs.rmSync(lock, { force: true }); } catch {} }
}
// How long an auto-start's worktree_setup may take (DEVTEAM_SETUP_DEADLINE, as a relaunch has its
// own): past it the setup is stopped and the start fails, said in run/auto-start/<id>.log and the wake.
export const AUTO_START_SETUP_MS = 15 * 60000;
// the line each attempt's words in run/auto-start/<id>.log start under
export const AUTO_START_LOG_HEAD = '--- auto-start of';
export function autoStartTickHeld(until, say) {
  const now = Date.now();
  let before = autoStartState();
  const wakes = Array.isArray(before?.wakes) ? before.wakes.filter((w) => w && Number.isFinite(w.seq)) : [];
  let seq = Number.isFinite(before?.seq) ? before.seq : 0;
  const started = [];
  const failed = [];
  // the start the last ticks left running, settled before this tick decides (a failed one is never
  // picked again the tick that finds it failed): done once its act is in the log, failed once its
  // process is gone without one (its own words, from its log), still running while its marker lives
  let pending = before?.pending && typeof before.pending === 'object' && typeof before.pending.id === 'string' ? before.pending : null;
  if (pending) {
    const since = Date.parse(pending.at);
    const act = logObjects('act').find((a) => a.class === 'worker-slots' && a.for === AUTO_START_FOR && (a.refs ?? []).includes(pending.id) && Date.parse(a.created_at) >= since - 1000);
    // its own process (the pid the tick spawned, by its start time), or a marker of the kit's for it
    const flying = Number.isInteger(pending.pid) ? pidLive(pending.pid, pending.pid_start) : startsInFlight().some((f) => f.name === pending.id && f.by === AUTO_START_FOR);
    if (act) { started.push({ id: pending.id, why: pending.why }); say(`started ${pending.id}: ${pending.why}`); pending = null; }
    // the supervisor started it meanwhile (its own made-worker act): not the kit's failure, nothing to report
    else if (!flying && logObjects('act').some((a) => a.class === 'worker-slots' && a.for !== AUTO_START_FOR && (a.refs ?? []).includes(pending.id) && /^made worker /.test(String(a.what ?? '')) && Date.parse(a.created_at) >= since - 1000)) { say(`${pending.id} was started by the supervisor meanwhile, not by auto-start`); pending = null; }
    else if (!flying && now - since > 45000) {
      const tail = (readText(path.join(AUTO_START_LOGS, `${pending.id}.log`)) ?? '').trim().split('\n').pop() ?? '';
      const err = (tail.startsWith(AUTO_START_LOG_HEAD) ? '' : tail.replace(/^devteam: /, '').slice(0, 200)) || `its start stopped without a word (run/auto-start/${pending.id}.log)`;
      failed.push({ id: pending.id, why: err });
      const ts = before?.tickets && typeof before.tickets === 'object' ? before.tickets : {};
      before = { ...before, tickets: { ...ts, [pending.id]: { ...(ts[pending.id] ?? {}), failed_at: now } } };
      say(`could not start ${pending.id}: ${err}`);
      pending = null;
    }
  }
  const input = autoStartInputs(now, Math.min(now + AUTO_START_READ_MS, until - 5000));
  const d = autoStartDecide({ ...input, state: before });
  // one start in flight at a time
  if (d.start && pending) { d.start = null; d.idle = `auto-start's start of ${pending.id} is still running`; }
  // the time left now, after the read: a launch takes a moment, never a start past the tick's end
  if (d.start && until - Date.now() < 5000) { d.start = null; d.idle = "accounts-tick's minute had no time left for a start: the next tick"; }
  let launched = null;
  if (d.start) {
    const { id, why } = d.start;
    // detached, with a setup deadline of its own: never killed with the tick, and the tick never waits on it
    const env = { ...process.env, DEVTEAM_ROLE: 'supervisor', DEVTEAM_SETUP_DEADLINE: String(now + AUTO_START_SETUP_MS) };
    for (const k of ['TMUX_PANE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE']) delete env[k];
    let ok = false;
    let pid = null;
    try {
      fs.mkdirSync(AUTO_START_LOGS, { recursive: true });
      // appended, each attempt under its own heading: an earlier attempt's words are kept
      const fd = fs.openSync(path.join(AUTO_START_LOGS, `${id}.log`), 'a');
      try {
        fs.writeSync(fd, `${AUTO_START_LOG_HEAD} ${id} at ${new Date(now).toISOString()}: ${why}\n`);
        const child = spawn(process.execPath, [process.argv[1], 'worker', id, '--for', 'auto-start', '--why', why], { cwd: mainRoot, env, detached: true, stdio: ['ignore', fd, fd] });
        child.on('error', () => {});
        child.unref();
        ok = Number.isInteger(child.pid);
        pid = child.pid;
      } finally { fs.closeSync(fd); }
    } catch {}
    if (ok) { pending = { id, why, at: new Date(now).toISOString(), pid, pid_start: pidStartTicks(pid) }; launched = { id, why }; say(`starting ${id}: ${why}`); }
    else { failed.push({ id, why: 'its start could not be launched' }); if (d.state.tickets[id]) d.state.tickets[id].failed_at = now; say(`could not launch the start of ${id}`); }
  }
  // a wake for room freed (naming a start this tick launched, which it leaves out of the ready count:
  // it counts as running), and for a start that started or failed; never for a bare launch
  // (room freed with nothing ready besides that start is no wake: its started or failed wake follows)
  const readyLeft = Math.max(0, (d.wake?.ready ?? 0) - (launched ? 1 : 0));
  const freedWake = !!d.wake?.freed && !(launched && readyLeft === 0);
  if (d.wake?.freed && !freedWake) say(`room freed; starting ${launched.id}, the one ready ticket`);
  if (freedWake || started.length || failed.length) {
    const ready = readyLeft;
    const w = { seq: ++seq, at: new Date(now).toISOString(), ready, freed: freedWake, why: d.wake?.why ?? 'auto-start', starting: freedWake && launched ? [launched] : [], started, failed };
    wakes.push(w);
    if (w.freed) say(`room freed: ${w.ready} ready${launched ? ` besides ${launched.id}, starting` : ''}`);
  }
  const state = { ...d.state, mode: autoStartMode(input.mode), idle: d.idle, seq, ...(pending ? { pending } : {}), wakes: wakes.slice(-AUTO_START.wakes_kept) };
  const tmp = `${AUTO_START_FILE}.${process.pid}`;
  fs.writeFileSync(tmp, `${JSON.stringify(state)}\n`);
  fs.renameSync(tmp, AUTO_START_FILE);
}
// The wakes wait hasn't reported yet, oldest first: newer than its mark (the time of the newest one
// it reported), or with no mark, from the last tick_minutes. autoStartWakesSeen marks them.
export function autoStartWakes(tickMs) {
  const st = autoStartState();
  const wakes = Array.isArray(st?.wakes) ? st.wakes.filter((w) => w && Number.isFinite(Date.parse(w.at)) && (w.freed || (w.started ?? []).length || (w.failed ?? []).length)) : [];
  const mark = Date.parse(readText(WAIT_AUTO_START_FILE)?.trim() ?? '');
  return wakes.filter((w) => (Number.isFinite(mark) ? Date.parse(w.at) > mark : Date.now() - Date.parse(w.at) < tickMs));
}
export const autoStartWakesSeen = (ws) => { if (!ws.length) return; try { fs.mkdirSync(runDir, { recursive: true }); fs.writeFileSync(WAIT_AUTO_START_FILE, `${ws[ws.length - 1].at}\n`); } catch {} };
// The starts the kit launched on a room-freed tick and that haven't since started or failed (those wakes say so)
export const autoStartWakeStarting = (ws) => { const done = new Set(ws.flatMap((w) => [...(w.started ?? []), ...(w.failed ?? [])].map((x) => x.id))); return ws.flatMap((w) => w.starting ?? []).filter((x) => !done.has(x.id)); };
// wait's reason for them: room freed, with how many wait besides a start under way, then what the kit
// is starting, started, or couldn't start
export const autoStartWakeWhy = (ws) => {
  const f = ws.filter((w) => w.freed).pop();
  const ids = (xs) => xs.map((x) => x.id).join(', ');
  const sg = autoStartWakeStarting(ws), st = ws.flatMap((w) => w.started ?? []), fl = ws.flatMap((w) => w.failed ?? []);
  return [f ? `room freed: ${f.ready} ready` : null, sg.length ? `auto-start starting ${ids(sg)}` : null, st.length ? `auto-start started ${ids(st)}` : null, fl.length ? `auto-start could not start ${ids(fl)}` : null].filter(Boolean).join('; ') || 'auto-start';
};
// A wake's lines for wait: room freed with how many wait, then what the kit is starting, started, or couldn't.
export function autoStartWakeLines(ws) {
  const lines = [];
  const sg = new Set(autoStartWakeStarting(ws).map((x) => x.id));
  for (const w of ws) {
    if (w.freed) lines.push(`room freed: ${w.ready} ready${(w.starting ?? []).length ? ` besides ${w.starting.map((x) => x.id).join(', ')}, which auto-start is starting` : ''} (${String(w.why).slice(0, 160)}); start what should run (ready), or leave it`);
    for (const x of (w.starting ?? []).filter((y) => sg.has(y.id))) lines.push(`auto-start is starting ${x.id}: ${String(x.why).slice(0, 200)}; it counts as running in ready (a slot, its touches) while it sets up; park it if it shouldn't run (supervisor.md §5, Auto-start)`);
    for (const x of w.started ?? []) lines.push(`auto-start started ${x.id}: ${String(x.why).slice(0, 200)}; park it if it shouldn't run (supervisor.md §5, Auto-start)`);
    for (const x of w.failed ?? []) lines.push(`auto-start could not start ${x.id}: ${String(x.why).slice(0, 200)}`);
  }
  return lines;
}

// Why a server stopped, in its own log: a crash with its stack, or the signal that ended it. A crash is a
// server-error line too, on disk before the exit, and an exit with 0 a stop (errorServe). The error line goes first:
// a thrown value that can't be made text (a symbol) ends the log's.
export function processLog(log, name) {
  errorServe(name);
  process.on('uncaughtException', (e) => { errorThrew(name, e); log(`crashed: ${e?.stack ?? e}`); process.stderr.write(`devteam ${name} crashed: ${e?.stack ?? e}\n`); process.exit(1); });
  process.on('unhandledRejection', (e) => { errorThrew(name, e); log(`crashed (unhandled rejection): ${e?.stack ?? e}`); process.stderr.write(`devteam ${name} crashed: ${e?.stack ?? e}\n`); process.exit(1); });
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => { log(`stopped by ${sig}`); process.exit(0); });
}
// The hub alone has no run/ of its own: its log is the machine's, named for the hub port, and never
// passes 1 MB (checked at each write, the full one moved to .1). Also on stderr, for its window.
export function hubLogger() {
  const file = path.join(os.homedir(), '.devteam', `hub-${HUB_PORT}.log`);
  return (msg) => {
    const line = `${nowIso()} [${process.pid}] ${msg}\n`;
    process.stderr.write(line);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if ((fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0) + Buffer.byteLength(line) > 1024 * 1024) fs.renameSync(file, `${file}.1`);
      fs.appendFileSync(file, line);
    } catch {}
  };
}
// The running kit's version, when it is the project's own kit; null for a kit with no project (the
// image's), or one run against a project that isn't its checkout's (DEVTEAM_HOME, another repo's cwd).
export const ownKitVersion = () => (fs.existsSync(path.join(projectDir, 'settings.md')) && !path.relative(mainRoot, kitDir).startsWith('..') ? kitVersion() : null);
// hub [--release vX.Y.Z]: the machine's hub and nothing else, the way the box's boot runs it from the
// image's kit (--release is the image's, and only the boot passes it). It stays up whatever holds the
// port, retrying, so a restart loop around it never spins; a bad --release is said and served without.
export function cmdHub() {
  const log = hubLogger();
  processLog(log, 'hub');
  const rel = flagStr('release') ?? (flags.release === true ? '' : undefined);
  const ok = rel !== undefined && /^v\d+\.\d+\.\d+$/.test(rel);
  if (rel !== undefined && !ok) log(`hub: --release ${JSON.stringify(rel)} is not vX.Y.Z; serving with no release`);
  startHub(log, ok ? { kit: rel, image: true, standalone: true } : { kit: ownKitVersion(), standalone: true });
}

