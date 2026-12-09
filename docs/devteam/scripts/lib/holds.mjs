/* imports start */
import fs from 'node:fs';
import path from 'node:path';
import { AUTO_START_FOR } from './hub/operator.mjs';
import { CHORES } from './settings.mjs';
import { FULL_SHA } from './base.mjs';
import { HOLD_RANK } from './panes.mjs';
import { MAIN_LOG_FORMAT } from './repos.mjs';
import { RECENT_DAYS } from './reviews.mjs';
import { RECORDS_ONLY_FIX } from './panes.mjs';
import { RESERVED_LINKS } from './links.mjs';
import { SCHEMA } from './state.mjs';
import { UPKEEP_MOVE_SKEW_MS } from './log.mjs';
import { UPKEEP_MOVE_STALE_HOURS } from './log.mjs';
import { activeTickets } from './graph.mjs';
import { activeWorker } from './graph.mjs';
import { ancestorOf } from './base.mjs';
import { appendLog } from './log-sync.mjs';
import { backgroundWork } from './panes.mjs';
import { causeWords } from './fleet.mjs';
import { citing } from './questions.mjs';
import { closures } from './graph.mjs';
import { commitDateOf } from './base.mjs';
import { countsAsWorker } from './graph.mjs';
import { coverageGap } from './reviews.mjs';
import { criticalPath } from './graph.mjs';
import { decisionFor } from './questions.mjs';
import { depCycles } from './next-moves.mjs';
import { deriveStatus } from './panes.mjs';
import { die } from './base.mjs';
import { doneElsewhereOf } from './graph.mjs';
import { doneElsewhereSha } from './graph.mjs';
import { drainActs } from './fleet.mjs';
import { draining } from './fleet.mjs';
import { durableText } from './log-sync.mjs';
import { factsRepo } from './repos.mjs';
import { features } from './graph.mjs';
import { findCycle } from './graph.mjs';
import { fixTicketOf } from './sensors.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { followTicket } from './sensors.mjs';
import { gb } from './hub/operator.mjs';
import { git } from './base.mjs';
import { handoffCommit } from './fleet.mjs';
import { handoffFor } from './fleet.mjs';
import { hasWild } from './graph.mjs';
import { heldSessionEnded } from './panes.mjs';
import { incidentList } from './sensors.mjs';
import { incidentOfTicket } from './sensors.mjs';
import { incidentSeverity } from './sensors.mjs';
import { isActive } from './graph.mjs';
import { isHeld } from './graph.mjs';
import { isIncident } from './sensors.mjs';
import { isObj } from './canvas-command.mjs';
import { isPlanFile } from './log.mjs';
import { isoOf } from './next-moves.mjs';
import { json } from './base.mjs';
import { landedSha } from './graph.mjs';
import { lastPhaseOf } from './fleet.mjs';
import { levels } from './graph.mjs';
import { listFlag } from './state.mjs';
import { liveLogDir } from './log.mjs';
import { loadSettings } from './settings.mjs';
import { logFileFor } from './log.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { logWriter } from './log.mjs';
import { mainRef } from './log.mjs';
import { mainSha } from './log.mjs';
import { markedPane } from './log.mjs';
import { memo } from './graph.mjs';
import { mergeLines } from './next-moves.mjs';
import { mergeShaFor } from './repos.mjs';
import { moveAgeWords } from './next-moves.mjs';
import { moveLine } from './next-moves.mjs';
import { moveStartsOf } from './log.mjs';
import { nextMoves } from './next-moves.mjs';
import { nowIso } from './base.mjs';
import { out } from './base.mjs';
import { ownerLineOpen } from './recover.mjs';
import { parseMainLog } from './repos.mjs';
import { pathMatches } from './graph.mjs';
import { planFeature } from './log.mjs';
import { planners } from './panes.mjs';
import { plural } from './questions.mjs';
import { positional } from './state.mjs';
import { projectRel } from './state.mjs';
import { readLog } from './log-sync.mjs';
import { readText } from './base.mjs';
import { recordsInHomeId } from './repos.mjs';
import { recordsWorktreePath } from './sessions.mjs';
import { repo } from './repos.mjs';
import { repoOfTicket } from './repos.mjs';
import { repoOfTicketLink } from './repos.mjs';
import { repoReadable } from './repos.mjs';
import { resolveCommit } from './log-sync.mjs';
import { resolvePane } from './sessions.mjs';
import { reviewStats } from './reviews.mjs';
import { runDir } from './state.mjs';
import { sendLine } from './sessions.mjs';
import { sessionOf } from './fleet.mjs';
import { sessionSuspended } from './accounts.mjs';
import { settledByLanding } from './sessions.mjs';
import { sevScope } from './sensors.mjs';
import { sh } from './base.mjs';
import { startsInFlight } from './hub/health-pool.mjs';
import { supervisorOnly } from './log.mjs';
import { threadSessionSlots } from './responder.mjs';
import { ticketBranchRef } from './repos.mjs';
import { ticketMoves } from './next-moves.mjs';
import { ticketReviews } from './reviews.mjs';
import { tickets } from './graph.mjs';
import { tmuxSession } from './base.mjs';
import { tmuxTarget } from './base.mjs';
import { touchPart } from './graph.mjs';
import { touchPath } from './graph.mjs';
import { touchesOverlap } from './graph.mjs';
import { trimSlash } from './graph.mjs';
import { upkeepAllows } from './chore-idle.mjs';
import { upkeepFleetMode } from './log.mjs';
import { upkeepGoal } from './log-sync.mjs';
import { waitCause } from './orient.mjs';
import { warn } from './base.mjs';
import { workLines } from './chore-idle.mjs';
import { workerState } from './graph.mjs';
import { writerClass } from './log.mjs';
/* imports end */
export const UPKEEP_VIRTUAL = Object.freeze({ id: 'upkeep', type: 'goal', kind: 'upkeep', title: 'Upkeep', hold: null, updates: [] });
export const upkeepOrVirtual = () => upkeepGoal() ?? UPKEEP_VIRTUAL;
export const isUpkeep = (g) => g?.kind === 'upkeep';
// A goal named on the command line: its id, or "upkeep".
export function goalArg(id) {
  if (id === 'upkeep') return upkeepOrVirtual();
  const g = logGet(id ?? '');
  return g?.type === 'goal' ? g : null;
}
export function goalMode(g) {
  if (!g) return 'run';
  // Upkeep is never let go (constitution §3): goal decide refuses it, and an old line is read as nothing
  if (g.status === 'abandoned' && !isUpkeep(g)) return 'let-go';
  return g.hold?.mode ?? 'run';
}
// The mode work serving several goals runs under: the least restrictive among them, leaving out
// goals already met (a feature that served a met goal and a parked one is parked).
export function modeOf(goals) {
  const known = goals.filter(Boolean);
  const live = known.filter((g) => g.status !== 'met');
  const set = live.length ? live : known;
  if (!set.length) return 'run';
  return set.map(goalMode).sort((a, b) => HOLD_RANK[a] - HOLD_RANK[b])[0];
}
export function ticketGoals(t) {
  if (!t) return [];
  if (t.feature === CHORES) return [upkeepOrVirtual()];
  return (features().get(t.feature)?.goals ?? []).map((id) => logGet(id)).filter((g) => g?.type === 'goal');
}
// A ticket whose feature names no goal (an old project) follows the fleet, like its session.
export const ticketMode = (t) => { const gs = ticketGoals(t); return gs.length ? modeOf(gs) : fleetMode() ?? 'run'; };
// A ticket's own priority: the best (lowest) priority among the running goals it serves (not met,
// abandoned or held), and which goal that is; null when none has one (a chore, an unprioritised goal).
export function ownPriority(t) {
  const g = ticketGoals(t).filter((x) => !['met', 'abandoned'].includes(x.status) && goalMode(x) === 'run' && typeof x.priority === 'number').sort((a, b) => a.priority - b.priority)[0];
  return g ? { priority: g.priority, goal: g.id } : null;
}
// Each live ticket's effective priority: the best of its own and that of every live ticket that
// depends on it, directly or through others. Work a higher-priority goal waits on goes first,
// whatever goal it serves, so the goal isn't left waiting on work nobody pushes (ready, idle
// capacity, priority-inversion). Priority orders the queue, never gates it. Live: active,
// unmerged, its goal running (a drained, parked or let-go goal's ticket starts nothing, so
// pushes nothing).
export function effectivePriorities(ts) {
  const live = new Map([...ts].filter(([, t]) => isActive(t) && !landedSha(t.id) && ticketMode(t) === 'run'));
  // over live tickets only: a chain through a held goal's ticket passes nothing on, and history costs nothing
  const clos = closures(live);
  const own = new Map([...live.values()].map((t) => [t.id, ownPriority(t)]));
  const eff = new Map([...own].map(([id, p]) => [id, { own: p, priority: p?.priority ?? null, goal: p?.goal ?? null }]));
  for (const [id, p] of own) {
    if (!p) continue;
    for (const d of clos.get(id) ?? []) { const e = eff.get(d); if (e && (e.priority == null || p.priority < e.priority)) Object.assign(e, { priority: p.priority, goal: p.goal }); }
  }
  return eff;
}
// What a ready row shows of it: its effective priority, and the goal it blocks when that is better
// than its own.
export const inheritedPriority = (e) => (e && e.priority != null && (e.own == null || e.priority < e.own.priority) ? { priority: e.priority, goal: e.goal } : null);
// Lower first; no priority last.
export const byPriority = (a, b) => (a ?? Infinity) === (b ?? Infinity) ? 0 : (a ?? Infinity) < (b ?? Infinity) ? -1 : 1;
// ready's order, for anything that picks from it: fix tickets first, the most severe incident first
// (incident_slots lets that many run past max_active_tickets), then by effective priority. Rows of
// { kind, severity, priority }.
export const readyOrder = (a, b) => (b.kind === 'fix') - (a.kind === 'fix') || (b.severity ?? 0) - (a.severity ?? 0) || byPriority(a.priority, b.priority);
// The goals that can hold anything: live goals and Upkeep.
export const holdableGoals = () => [upkeepOrVirtual(), ...logObjects('goal').filter((g) => !['met', 'abandoned'].includes(g.status))];
// The mode a goal counts as when judging the fleet: its own, except that Upkeep, never paused, counts
// as the fleet pause marked on it (upkeepHoldRead), so a paused fleet reads as parked or draining while
// Upkeep runs, and goals each held by hand with no fleet op leave the fleet running, as before.
// (A move past its bound reads the same way: the fold leaves Upkeep running with the move marked on it.)
export const fleetModeOf = (g) => (isUpkeep(g) && goalMode(g) === 'run' ? upkeepFleetMode(g.hold) : goalMode(g));
// A hold's fleet op mode: a pause marked on Upkeep, or the hold's own.
export const fleetHoldMode = (h) => upkeepFleetMode(h);
// When every holdable goal is parked, or every one is draining or parked, the fleet is too.
export function fleetMode() {
  // under a fleet op, a goal holding itself (the owner's park, a drain set by hand), which a move never
  // takes, doesn't decide the fleet's mode: the op's goals and Upkeep do, so a park move over a goal
  // drained by hand reads parked (the claim, fleet status, the new machine's fleet unpark)
  const op = fleetOpInForce();
  const modes = holdableGoals().filter((g) => !op || isUpkeep(g) || g.hold?.fleet || goalMode(g) === 'run').map(fleetModeOf);
  if (modes.every((m) => m === 'park')) return 'park';
  if (modes.every((m) => m === 'park' || m === 'drain') && modes.includes('drain')) return 'drain';
  return null;
}
// The fleet op in force: the newest one whose hold is still on some goal.
export function fleetOpInForce() {
  const hs = holdableGoals().map((g) => g.hold).filter((h) => h?.fleet);
  return hs.sort((a, b) => b.fleet.localeCompare(a.fleet))[0] ?? null;
}
// How many holdable goals (Upkeep as fleetModeOf counts it) are running, draining and parked: a fleet
// whose goals are mixed is partly held, which fleetMode alone (every goal one way, or null) can't say. hello
// --json carries it and machine status reads it, so a fleet with most goals parked never looks fully running.
export const goalModeCounts = () => { const c = { run: 0, drain: 0, park: 0 }; for (const g of holdableGoals()) { const m = fleetModeOf(g); if (m in c) c[m]++; } return c; };
// The fleet is held to move to another machine: a fleet op made with --move, or an old drain (which
// was only ever for a move). A pause (throttling, waiting on the owner) keeps the machine's claim.
export const movingFleet = () => !!draining() || !!fleetOpInForce()?.move;
export const newFleetId = () => { const at = nowIso(); return `f-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`; };
// A session's goals: a worker's ticket's; a planner's feature line's, its questions', or its launch's.
export function sessionGoals(name) {
  const s = sessionOf(name);
  if (s.role === 'worker') return ticketGoals(tickets().get(s.id));
  const p = planners().find((x) => x.feature === s.id);
  const ids = p ? p.goals : plannerLaunchGoals(s.id);
  return ids.map((id) => logGet(id)).filter((g) => g?.type === 'goal');
}
// The goal a planner was started for (planner <feature> --goal), from its launch acts.
export function plannerLaunchGoals(feature) {
  const re = new RegExp(` planner plan-${feature} `);
  return [...new Set(logObjects('act').filter((a) => a.class === 'worker-slots' && re.test(` ${a.what} `)).flatMap((a) => (a.refs ?? []).filter((r) => r.startsWith('g-'))))];
}
// A session with no goal (an old planner) follows the fleet.
export function sessionMode(name) {
  const gs = sessionGoals(name);
  return gs.length ? modeOf(gs) : fleetMode() ?? 'run';
}
// The hold (or let-go) that holds a session now, as a cause: which goal, since when, and a marker a
// park ruling carries so it is sent once per cause.
export function currentCause(name) {
  const gs = sessionGoals(name);
  const set = gs.length ? gs.filter((g) => g.status !== 'met') : holdableGoals();
  const causes = set.map((g) => causeOf(g, Date.now())).filter(Boolean);
  if (!causes.length || causes.length < set.length) return null;
  return causes.sort((a, b) => b.at.localeCompare(a.at))[0];
}
// What parked or let go a goal at a time (ms), or null if it was running or draining then.
export function causeOf(g, when) {
  const ups = (g.updates ?? []).filter((u) => Date.parse(u.at) <= when);
  const st = ups.filter((u) => u.status !== undefined).pop();
  if (st?.status === 'abandoned' && !isUpkeep(g)) return { kind: 'let-go', goal: g.id, title: g.title, at: st.at, marker: `let-go:${g.id}@${st.at}`, reason: g.decision?.notes ?? null };
  const h = ups.filter((u) => u.hold !== undefined).pop();
  // a fleet park marked on a running Upkeep is the fleet's cause for a session that follows the fleet
  if (fleetHoldMode(h?.hold) !== 'park') return null;
  return h.hold.fleet
    ? { kind: 'fleet', goal: g.id, title: g.title, at: h.at, fleet: h.hold.fleet, host: h.hold.host ?? null, marker: `fleet:${h.hold.fleet}`, reason: h.hold.reason ?? null }
    : { kind: 'park', goal: g.id, title: g.title, at: h.at, marker: `park:${g.id}@${h.at}`, reason: h.hold.reason ?? null };
}
// What a session told to park must do; the marker in brackets lets a ruling be sent once per cause.
export function parkMessage(s, cause) {
  const title = String(cause.title ?? '').slice(0, 60);
  const reason = cause.reason ? ` (${String(cause.reason).slice(0, 80)})` : '';
  const why = cause.kind === 'fleet' ? `the fleet is parked${reason}` : cause.kind === 'let-go' ? `the owner let go of "${title}"` : `"${title}" is parked${reason}`;
  const tail = ` [${cause.marker}]`;
  const recs = s.role === 'worker' && recordsInHomeId(s.id) ? ` Push records-${s.id} too.` : '';
  const body = `Park: ${why}.${recs} Commit all work (WIP is fine), then devteam.mjs handoff with your note on stdin (done, exact next step, open questions, anything uncommitted; it commits the note and pushes ${s.branch}), then devteam.mjs phase parked --note "parked", and stop (worker.md §9). Any merge-request you sent is void; resend it when resumed.`;
  // a message line holds 600 characters; the marker that sends it once per cause is kept whole
  return `${body.slice(0, 600 - tail.length)}${tail}`;
}
export const parkRulingSent = (name, marker) => logObjects('message').some((m) => m.to === name && m.kind === 'ruling' && (m.text ?? '').includes(`[${marker}]`));
// Every live session: workers with a phase that isn't done and no merge, planners in flight.
export function liveSessions() { return memo('liveSessions', liveSessionsNow); }
export function liveSessionsNow() {
  const names = new Set();
  // a superseded ticket is a session only while something still runs in its window
  const windowUp = (id) => !/^no tmux (session|window)/.test(resolvePane(tmuxTarget(id)).problem ?? '');
  for (const t of tickets().values()) if ((activeWorker(t.id) && (isActive(t) || windowUp(t.id))) || (workerState(t.id)?.phase === 'parked' && !landedSha(t.id) && isActive(t))) names.add(t.id);
  for (const p of planners()) names.add(`plan-${p.feature}`);
  return [...names].sort().map(sessionOf);
}
// Send the park ruling to every running session a park or let-go holds and hasn't been told about
// for its current cause (once; --again re-sends). goal: only that goal's sessions.
export function sendParkRulings({ goal = null, again = false } = {}) {
  const sent = [];
  for (const s of liveSessions()) {
    if (lastPhaseOf(s.name)?.to === 'parked') continue;
    if (goal && !sessionGoals(s.name).some((g) => g.id === goal.id) && !(isUpkeep(goal) && !sessionGoals(s.name).length)) continue;
    if (!['park', 'let-go'].includes(sessionMode(s.name))) continue;
    const cause = currentCause(s.name);
    if (!cause || (!again && parkRulingSent(s.name, cause.marker))) continue;
    sendLine({ to: s.name, kind: 'ruling', text: parkMessage(s, cause), from: 'supervisor', ticket: s.role === 'worker' ? s.id : null });
    sent.push(s.name);
  }
  return sent;
}
// The restart command for each parked session a release lets run again.
export function restartCommands(filter = () => true) {
  const windows = new Set((sh('tmux', ['list-windows', '-t', `=${tmuxSession()}`, '-F', '#W']) ?? '').split('\n').filter(Boolean));
  return liveSessions().filter((s) => lastPhaseOf(s.name)?.to === 'parked' && ['run', 'drain'].includes(sessionMode(s.name)) && filter(s)).map((s) => ({ name: s.name, cmd: `${s.role} ${s.id}${windows.has(s.name) && fs.existsSync(s.wt) ? ' --resume' : ''}`, handoff: !!handoffFor(s.name) }));
}
// Write one goal's hold, creating Upkeep's line the first time it is held. extra: top-level fields of
// the hold line beside hold (a drain's hold_for and hold_until).
export function writeHold(g, hold, by, extra = {}) {
  let target = g;
  if (isUpkeep(g) && !upkeepGoal()) target = appendLog({ type: 'goal', kind: 'upkeep', title: 'Upkeep' }, by);
  return appendLog({ type: 'goal', op: 'set', id: target.id, hold, ...extra }, by);
}
// A --move refuses, writing nothing, while the file it writes to ends in a line dated more than
// UPKEEP_MOVE_SKEW_MS ahead of the clock (a wrong clock, a hand edit, or this machine's clock behind the
// one that wrote it): appendLog dates each line after the file's last, so the move would be dated ahead
// too, and a move dated ahead holds nothing (review 26 F1). Only a --move: a pause, an undo and resume
// write whatever the date (a hold kept is the safe direction, and the owner's own control never waits on
// a clock: review 28/29 F1). The way out is the clock (it names when the line is passed), the line out by
// hand if it was written by hand, or the other writer's file when no such line ends it
export function fleetFutureTail(by, cmd) {
  // A move ended by lines dated after now (the kit's undo, written by a writer whose file ended in a line
  // dated ahead, or the owner's run of each goal) is ended for every reader, but a line written now sorts
  // before them, so for it the move is still in force: a --move now would join its chain, bounded from its
  // start, or refuse past the bound naming a resume that finds nothing (b33 F1). Any date after now, not
  // only past the skew: it is the sort order that matters (a34/b35 F1). So it refuses, writing nothing,
  // naming those lines and when the clock passes the last of them
  const own = `fleet ${cmd}${by === 'owner' ? ' --owner' : ''}`;
  const hl = readLog().holdLines ?? [];
  const nowMs = Date.now();
  const later = hl.filter((l) => Date.parse(l.at) > nowMs).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const sNow = later.length ? moveStartsOf(hl.filter((l) => !(Date.parse(l.at) > nowMs))) : null;
  const sAll = later.length ? moveStartsOf(hl) : null;
  const endedLater = sNow ? [...sNow.keys()].filter((op) => !sAll.has(op)) : [];
  if (endedLater.length) {
    const last = later.at(-1);
    const mins = Math.max(1, Math.ceil((Date.parse(last.at) - nowMs) / 60000));
    die(`the move ${endedLater.join(', ')} was ended by ${later.length} line(s) dated after this machine's clock (${later.slice(0, 3).map((l) => `${l.__file}:${l.__line} at ${l.at}`).join(', ')}${later.length > 3 ? ', …' : ''}: a clock ahead of this one, or a writer's file that ended in a line dated ahead), and a line written now sorts before them, so it would be read as made while ${endedLater.join(', ')} was still in force, on its chain. Nothing was written. Check this machine's clock (date -u) against the one that wrote them; ${mins <= 24 * 60 ? `wait ${mins} minute(s), until this machine's clock has passed ${last.at}, then run ${own} again; or ` : ''}take them out of the live log by hand, with any line dated ahead their file had before them (log-check names each line dated ahead), then run fleet resume${by === 'owner' ? ' --owner' : ''} (it ends ${endedLater.join(', ')} with lines dated now) and ${own}`);
  }
  // the last line of the file appendLog would write after: the live file, or the durable copy when it
  // extends the live one (as appendLog reads it)
  const lastOf = (w) => {
    const file = logFileFor(w, 'goal');
    const live = readText(path.join(liveLogDir(), file)) ?? '';
    const durable = isPlanFile(file) ? null : durableText(file);
    const text = durable && durable.length > live.length && durable.startsWith(live) ? durable : live;
    const rows = text.split('\n').filter(Boolean);
    let o = null;
    try { o = rows.length ? JSON.parse(rows.at(-1)) : null; } catch { o = null; }
    return o && typeof o.at === 'string' && Date.parse(o.at) - Date.now() > UPKEEP_MOVE_SKEW_MS ? { file, n: rows.length, o } : null;
  };
  const mine = lastOf(by);
  if (!mine) return;
  const otherBy = by === 'owner' ? 'supervisor' : 'owner';
  const other = lastOf(otherBy) ? '' : `; or ${by === 'owner' ? `the supervisor runs fleet ${cmd} (it writes to its own file)` : `the owner runs fleet ${cmd} --owner (it writes to the owner's own file)`}`;
  const mins = Math.ceil((Date.parse(mine.o.at) - UPKEEP_MOVE_SKEW_MS - Date.now()) / 60000);
  const wait = mins <= 24 * 60 ? `wait ${mins} minute(s), until this machine's clock is within 10 minutes of it, then run fleet ${cmd}${by === 'owner' ? ' --owner' : ''} again` : null;
  die(`${mine.file}:${mine.n}${mine.o.id ? ` (${mine.o.id})` : ''} is dated ${mine.o.at}, ahead of this machine's clock: a line written after it would be dated after it, so fleet ${cmd} would date its move ahead, and a move dated ahead holds nothing. Nothing was written. Check this machine's clock (date -u) against the one that wrote it; ${wait ? `${wait}; ` : ''}a line written ahead by hand comes out of the live log by hand, then run fleet ${cmd}${by === 'owner' ? ' --owner' : ''} again${other}`);
}
export const holdWords = (m) => ({ run: 'running', drain: 'draining', park: 'parked', 'let-go': 'let go' }[m] ?? m);
// The mode label a goal shows: drain splits into draining (work still running) and drained.
// A parked session has settled once it stopped (phase parked), its branch is on origin as it is here,
// its worktree is clean and its handoff is recorded: until then its goal is still parking.
// A records-in-home worker's records must move with it too: home's ticket/<id> pushed (local =
// origin) and its records worktree clean. A records branch with nothing of its own (none at all,
// or a local one that is still in home's main, never pushed) has nothing to lose.
export function recordsParkProblems(s) {
  if (s.role !== 'worker' || !recordsInHomeId(s.id)) return [];
  const b = `ticket/${s.id}`;
  const local = resolveCommit(`refs/heads/${b}`);
  const remote = resolveCommit(`refs/remotes/origin/${b}`);
  const main = mainRef();
  const nothing = !remote && (!local || (!!main && ancestorOf(local, main) === true));
  const rw = recordsWorktreePath(s.id);
  const dirty = fs.existsSync(rw) ? workLines(git(['status', '--porcelain'], rw)) : [];
  return [
    !nothing && !remote && `records: home's ${b} is not on origin: push it from ${rw}`,
    !nothing && remote && local && local !== remote && `records: home's ${b} here (${local.slice(0, 12)}) is not what origin has (${remote.slice(0, 12)}): push it from ${rw}`,
    dirty.length > 0 && `records: ${dirty.length} uncommitted change(s) in ${rw}`,
  ].filter(Boolean);
}
export const settledMemo = new Map();
export function sessionSettled(s) {
  if (settledMemo.has(s.name)) return settledMemo.get(s.name);
  // a session in a repo this machine can't read never reads as settled (fleet status says why)
  let ok = lastPhaseOf(s.name)?.to === 'parked' && s.readable;
  if (ok) {
    const R = s.repo;
    const local = R.resolveCommit(`refs/heads/${s.branch}`);
    const remote = R.resolveCommit(`refs/remotes/origin/${s.branch}`);
    const dirty = fs.existsSync(s.wt) ? workLines(git(['status', '--porcelain'], s.wt)).join('\n') : '';
    const handoff = remote && (handoffCommit(`refs/remotes/origin/${s.branch}`, s.name, R) || R.git(['cat-file', '-e', `${remote}:${s.handoff}`]) !== null);
    ok = !!remote && (!local || local === remote) && !dirty && !!handoff && !recordsParkProblems(s).length;
  }
  settledMemo.set(s.name, ok);
  return ok;
}
export function holdView(g) {
  const mode = goalMode(g);
  // draining: what still runs; parking: what hasn't settled (stopped, pushed, clean, handed off)
  const running = mode === 'drain' || mode === 'park' ? liveSessions().filter((s) => sessionGoals(s.name).some((x) => x.id === g.id) && (mode === 'park' ? !sessionSettled(s) : lastPhaseOf(s.name)?.to !== 'parked')).map((s) => s.name) : [];
  const state = mode === 'drain' ? (running.length ? 'draining' : 'drained') : mode === 'park' ? (running.length ? 'parking' : 'parked') : mode === 'let-go' ? 'let go' : 'running';
  return { mode, state, running, reason: g.hold?.reason ?? null, by: g.hold_by ?? null, fleet: g.hold?.fleet ?? null, since: (g.updates ?? []).filter((u) => u.hold !== undefined).pop()?.at ?? null };
}

// A session told to park that hasn't within this long is a park-unsettled finding: about two ticks
// (DEVTEAM_PARK_SETTLE_MINUTES for tests).
export const PARK_SETTLE_ENV = process.env.DEVTEAM_PARK_SETTLE_MINUTES ? Number(process.env.DEVTEAM_PARK_SETTLE_MINUTES) : NaN;
export const PARK_SETTLE_MS = (Number.isFinite(PARK_SETTLE_ENV) ? PARK_SETTLE_ENV : 30) * 60000;
// What holds need from the supervisor, as findings with a next step (supervisor.md §3): rulings a
// park hasn't sent yet, sessions parked under a goal that runs again, tickets waiting on a held
// goal's work, a drain that has finished, and a goal parked long enough to ask about.
// A hold whose words say the ticket's work is already done, somewhere else: held-done-elsewhere's
// cue, ticket hold's nudge toward ticket done-elsewhere, and the held move's words. Narrow on purpose
// (read against the box's real holds): "done elsewhere", "nothing left to build", "already built,
// landed, merged or shipped", "done by PR #n" / "done in #n"; never a bare "already done" ("already
// done per the rules") or "nothing to build" ("nothing to build: the API doesn't exist").
export const DONE_ELSEWHERE_WORDS = /\b(?:done|built|landed|shipped|merged) elsewhere\b|\bnothing left to build\b|\balready (?:built|landed|merged|shipped)\b|\b(?:already )?(?:done|built|landed|shipped|merged)(?: on main)? (?:by|in|via) (?:(?:the|an?|operator|another|its) )*(?:PR |pull request )?#\d+/i;
export function holdFindings(add, settings) {
  const now = Date.now();
  const sessions = liveSessions();
  for (const s of sessions) {
    const parkedNow = lastPhaseOf(s.name)?.to === 'parked';
    const mode = sessionMode(s.name);
    if (!parkedNow && ['park', 'let-go'].includes(mode)) {
      const c = currentCause(s.name);
      const target = c ? (isUpkeep(logGet(c.goal) ?? UPKEEP_VIRTUAL) ? 'upkeep' : c.goal) : null;
      if (c && !parkRulingSent(s.name, c.marker)) add('high', 'park-unsent', s.name, `its goal is ${holdWords(mode)} (${causeWords(c)}), and it hasn't been told`, `goal park-sessions ${target}`);
      // told, and still not parked a while later: a park never waits on a reply or an owner answer
      // (worker.md §9: commit WIP, a handoff naming what it waits on, phase parked), so one session
      // left running doesn't hold the fleet in "parking" for days. Counted from the first ruling for
      // this cause (a re-send that couldn't be delivered doesn't restart it), or from a later launch
      // (a session started on purpose since gets its own time).
      else if (c) {
        const t = (x) => Date.parse(x?.created_at) || 0;
        const first = logObjects('message').filter((m) => m.to === s.name && m.kind === 'ruling' && (m.text ?? '').includes(`[${c.marker}]`)).map(t).sort((a, b) => a - b)[0];
        const launched = logObjects('phase').filter((x) => x.created_by === s.name && x.to === 'starting').map(t).sort((a, b) => b - a)[0] ?? 0;
        const since = first ? Math.max(first, launched) : 0;
        if (since && now - since >= PARK_SETTLE_MS) {
          const gone = /^no tmux (session|window)/.test(resolvePane(tmuxTarget(s.name)).problem ?? '');
          const next = gone
            ? `its window is gone (a restart), so a ruling can't reach it: start it to park, ${s.role} ${s.id} --resume --force, then goal park-sessions ${target} --again (it commits its WIP, writes a handoff naming the questions it waits on, and parks)`
            : `look at its window, then send the ruling again: goal park-sessions ${target} --again (it commits its WIP, writes a handoff naming the questions it waits on, and parks; it resumes from the handoff once they're answered)`;
          add('medium', 'park-unsettled', s.name, `told to park ${Math.floor((now - since) / 60000)} min ago (${causeWords(c)}) and still ${lastPhaseOf(s.name)?.to ?? 'running'}: a park doesn't wait on a reply or an owner answer`, next);
        }
      }
    }
    if (parkedNow && ['run', 'drain'].includes(mode) && !draining()) add('medium', 'parked-under-run', s.name, `parked, and its goal is ${holdWords(mode)} again`, `${s.role} ${s.id} --resume${mode === 'drain' ? ' (a draining goal finishes what it started)' : ''}`);
  }
  const ts = tickets();
  const providers = new Map();
  for (const t of ts.values()) for (const c of t.contracts?.provides ?? []) providers.set(c, t.id);
  for (const t of ts.values()) {
    if (!isActive(t) || landedSha(t.id) || ticketMode(t) !== 'run') continue;
    const blockers = [...(t.depends_on ?? []), ...(t.contracts?.consumes ?? []).map((c) => providers.get(c)).filter(Boolean)].filter((d) => ts.has(d) && !landedSha(d) && ticketMode(ts.get(d)) !== 'run');
    if (blockers.length) add('medium', 'blocked-by-goal-hold', t.id, `waits on ${blockers.map((d) => `${d} (its goal is ${holdWords(ticketMode(ts.get(d)))})`).join(', ')}`, 'ask the owner whether to run the goal it waits on, or re-plan the dependency');
  }
  // A ticket held because its work is done elsewhere never merges, so every ticket that depends on it
  // waits for good (a hold is a valid wait, never stalled): close it with its evidence, and they go on
  let openClos;
  for (const t of ts.values()) {
    if (!isActive(t) || landedSha(t.id)) continue;
    // closed done elsewhere, and its commit has left main (a rewritten main): open again, so say so
    const gone = doneElsewhereOf(t);
    if (gone && factsRepo(t.id)) add('high', 'done-elsewhere-gone', t.id, `closed as done elsewhere at ${gone.commit.slice(0, 12)}, which is no longer on ${repoOfTicketLink(t)}'s main: it reads as open again`, `close it again at the commit that has its work now (ticket done-elsewhere ${t.id} --commit <sha> | --pr <n> --reason "…"), or reopen it (ticket set ${t.id} --json '{"done_elsewhere": null}')`);
    if (!isHeld(t) || !DONE_ELSEWHERE_WORDS.test(t.held)) continue;
    const deps = [...ts.values()].filter((x) => isActive(x) && !landedSha(x.id) && (x.depends_on ?? []).includes(t.id)).map((x) => x.id);
    if (!deps.length) continue;
    // every open ticket behind it, through the others: what the hold really costs
    openClos ??= closures(new Map([...ts].filter(([, x]) => isActive(x) && !landedSha(x.id))));
    const behind = [...openClos].filter(([, c]) => c.has(t.id)).length;
    add('high', 'held-done-elsewhere', t.id, `held as done elsewhere ("${t.held.trim().slice(0, 120)}"), and ${plural(deps.length, 'open ticket')} wait${deps.length === 1 ? 's' : ''} on it for good: ${deps.slice(0, 5).join(', ')}${deps.length > 5 ? `, and ${deps.length - 5} more` : ''}${behind > deps.length ? ` (${behind} in all behind it)` : ''}`, `close it with its evidence: ticket done-elsewhere ${t.id} --commit <sha> | --pr <n> --reason "<what did its work>" (its dependents then count it landed); if part of it is still to build, release it or supersede it with a ticket for that part`);
  }
  // A move holds Upkeep only while the fleet is being moved: one that has stood its hours without the
  // fleet moving no longer holds it (fold), and is a finding while it stands
  const upH = upkeepOrVirtual().hold;
  // (a move line on Upkeep dated ahead is set aside as it is read: the finding reads the fold's note of it)
  const upId = upkeepGoal()?.id;
  const fmLine = upH?.futureMove ? null : readLog().ignored.filter((i) => upId && i.line.id === upId && /\(upkeep-move-future\)$/.test(i.why)).at(-1)?.line;
  const futureMove = upH?.futureMove ?? (fmLine ? { fleet: fmLine.hold.fleet, at: fmLine.at } : null);
  if (futureMove) add('high', 'upkeep-move-future', 'upkeep', `a move line on Upkeep is dated ${futureMove.at}, in the future: a wrong clock or a hand edit, so it holds nothing`, `check this machine's clock and the one that wrote it; ${holdableGoals().some((g) => g.hold?.fleet === futureMove.fleet) ? `end the move with fleet unpark|undrain (it undoes ${futureMove.fleet})` : 'no goal is on that move here, so there is nothing to undo: once the clocks agree, fleet park|drain --move makes the move afresh if it is still wanted'}`);
  // a drain act in the log counts for nothing (draining): say so while it stands (undrain clears it)
  const lastDrain = drainActs().pop();
  if (lastDrain?.class === 'drain') add('medium', 'upkeep-move-stale', 'upkeep', `a fleet drain act (${lastDrain.id}, ${lastDrain.created_at}) is in the log: the class is retired, so it holds nothing (an old kit's, or written by hand)`, 'clear it with undrain (it held nothing, so nothing changes); to move the fleet, fleet drain --move (or fleet park --move), which holds Upkeep only while the move is in progress');
  // moves one after another restart the bound each time: a move is for moving machines
  const dayAgo = now - 86400000;
  // the fleet hold lines the fold accepted: a line it set aside counts for no move, start or undo
  const moveLines = readLog().holdLines ?? [];
  const movePeriods = moveStartsOf(moveLines).periods;
  // each move made in the last day, by period: an op made a move again after an undo is a move again
  const recentMoves = movePeriods.filter((p) => p.first >= dayAgo).map((p) => p.op);
  // and the hours they could hold Upkeep in the last day: each chain of moves from its start, up to its
  // bound, its undo, or now (an undo and a new move every 6 hours would hold it most of the day)
  // (by move period, not by op: an op made a move again after an undo counts each time)
  const chains = new Map();
  for (const p of movePeriods) if (Number.isFinite(p.start)) chains.set(p.start, [...(chains.get(p.start) ?? []), p]);
  let heldMs = 0;
  for (const [t, ps] of chains) {
    const undone = ps.every((p) => p.end !== undefined) ? Math.max(...ps.map((p) => p.end)) : Infinity;
    const end = Math.min(t + UPKEEP_MOVE_STALE_HOURS * 3600000, now, undone);
    if (end > Math.max(t, dayAgo)) heldMs += end - Math.max(t, dayAgo);
  }
  const heldHours = heldMs / 3600000;
  if (recentMoves.length >= 3 || heldHours > 12) add(heldHours > 12 ? 'high' : 'medium', 'upkeep-moves-cycled', 'upkeep', `${recentMoves.length} fleet moves in the last day (${[...new Set(recentMoves)].slice(-3).join(', ')}), which could hold Upkeep ${heldHours.toFixed(1)} hours of it: each holds Upkeep afresh, and a move is for moving machines`, 'finish the move, or pause without --move (Upkeep runs through a pause)');
  const mop = fleetOpInForce();
  // its age, as the fold reads it: from the first move line of the chain of moves it ends
  const mStarts = mop?.move ? moveStartsOf(readLog().holdLines ?? []) : null;
  const mAt = mStarts ? mStarts.live(mop.fleet) : NaN;
  const mHours = (now - mAt) / 3600000;
  // a move in force whose period has ended (a goal brought back on it): it holds nothing, and a --move
  // over it refuses, so it is a finding with its way out
  if (mStarts && !Number.isFinite(mAt) && mStarts.ended(mop.fleet)) {
    const m = fleetHoldMode(mop);
    add('high', 'upkeep-move-stale', 'upkeep', `the fleet move ${mop.fleet} has ended (its last hold was undone or let go), yet a goal brought back is on it still: an ended move never holds Upkeep again, and a --move over it is refused`, `end it here: fleet un${m} (it undoes ${mop.fleet}; fleet resume until fleet status shows no fleet op in force), then fleet ${m} --move if the fleet is to move`);
  }
  if (Number.isFinite(mHours) && mHours >= UPKEEP_MOVE_STALE_HOURS) {
    const m = fleetHoldMode(mop);
    add('high', 'upkeep-move-stale', 'upkeep', `the fleet move ${mop.fleet} has stood ${Math.floor(mHours)} hours and the fleet hasn't moved: past the kit's bound it no longer holds Upkeep, which runs again, while the move itself stands (Upkeep is held only while a move is in progress; the owner's 2026-11-30 ruling). Another --move over it is refused (its chain is past the bound): only an undo and a new move start afresh`, `finish the move (fleet status until it says "ready to move"; the new machine runs fleet un${m}), or end it here: fleet un${m} (it undoes ${mop.fleet}, the move), then fleet ${m} without --move if the fleet should stay paused`);
  }
  for (const g of holdableGoals()) {
    const v = holdView(g);
    const name = isUpkeep(g) ? 'upkeep' : g.id;
    if (v.state === 'drained' && !v.fleet) add('low', 'goal-drained', name, `${isUpkeep(g) ? 'Upkeep' : `"${g.title}"`} has finished its in-flight work`, `leave it drained, or run it again (goal hold ${name} run${v.by === 'owner' ? ' --owner: the owner set it' : ''})`);
    const days = v.since ? (now - Date.parse(v.since)) / 86400000 : 0;
    if (v.mode === 'park' && !v.fleet && days >= (settings.hold_review_days ?? 14)) add('low', 'held-long', name, `parked for ${Math.floor(days)} days${v.reason ? ` (${v.reason})` : ''}`, 'ask the owner whether to run it again or let it go (an owner-decision question)');
  }
}
export function notSchedulable(t) {
  if (workerState(t.id)?.phase === 'parked') return 'parked';
  const b = ticketBranchRef(t.id);
  if (b && ticketReviews(t.id, { ref: b }).some((r) => r.stage === 'final')) return 'in review';
  // a ticket in a repo this machine can't read waits; link-unreachable says how to fix it
  const name = repoOfTicketLink(t);
  if (!repoReadable(name)) return 'repo unreachable';
  if (coverageGap(name, repo(name))) return 'unowned files';
  return null;
}
// The findings that cover a ticket that can't start (T10): the one about its own repo, for the
// reason it gives. "In review" has none: an unreachable link elsewhere says nothing about it.
export function cantStartCover(t, why) {
  const name = repoOfTicketLink(t);
  // link-unreachable only: repo-unreachable is raised for a repo that reads, never this one
  if (why === 'repo unreachable') return [{ kind: 'link-unreachable', subject: name }];
  if (why === 'unowned files') return [{ kind: 'unowned-files', subject: name }];
  return [];
}
// A cap setting as a number to compare against: null, absent or not a positive number is no cap.
export const capOf = (v) => (typeof v === 'number' && v > 0 ? v : Infinity);
export const capWords = (v) => (Number.isFinite(capOf(v)) ? String(v) : 'no cap');
// The running tickets whose touches overlap t's in the same repo: t waits for them to merge. D4
// usually orders such tickets already; touches widened after planning can still collide.
export function overlapsActive(t, activeIds, ts) {
  const repo = repoOfTicketLink(t);
  const mine = t.touches ?? [];
  return activeIds.filter((id) => { const a = ts.get(id); return a && a.id !== t.id && repoOfTicketLink(a) === repo && (a.touches ?? []).some((ga) => mine.some((gb) => touchesOverlap(ga, gb, repo))); });
}
// What ready reads: the ready rows (in ready's order, each build row with overlaps_active when its
// touches overlap a running ticket's), the held and waiting lists, and the workers that count. Shared
// by ready and auto-start, so both read one list. planAhead: ready --plan-ahead's rows too.
// A worker start in flight (run/starting, a worker <id> still in git or worktree_setup, the kit's
// auto-start's or the supervisor's) counts as running: in active and the caps, as touching its files,
// and off the rows; starting names those not yet running by their phase line.
// The workers that count, as ready, metrics' idle-capacity and the ticket moves all read them:
// running (countsAsWorker) and worker starts in flight (run/starting) not yet running; active is both.
export function workersActive(ts = tickets()) {
  const running = [...ts.values()].filter(countsAsWorker).map((t) => t.id);
  const starting = [...new Set(startsInFlight().filter((f) => f.role === 'worker' && ts.has(f.id)).map((f) => f.id))].filter((id) => !running.includes(id));
  return { running, starting, active: [...running, ...starting] };
}
export function readyData({ planAhead = false } = {}) {
  const ts = tickets();
  const prio = effectivePriorities(ts);
  const rows = [];
  const held = [];
  const waiting = [];
  for (const t of ts.values()) {
    // a held ticket goes on to the held list, and a stopped launch is ready again (countsAsWorker)
    if (!isActive(t) || landedSha(t.id) || countsAsWorker(t)) continue;
    const why = notSchedulable(t);
    if (why) { waiting.push({ id: t.id, why }); continue; }
    const depsMerged = (t.depends_on ?? []).every((d) => landedSha(d));
    const gm = ticketMode(t);
    if (gm !== 'run') { waiting.push({ id: t.id, why: `goal ${holdWords(gm)}` }); continue; }
    if (isHeld(t)) { if (depsMerged || planAhead) held.push({ id: t.id, held: t.held }); continue; }
    if (depsMerged || planAhead) {
      const inc = t.kind === 'fix' ? incidentOfTicket(t.id) : null;
      const e = prio.get(t.id);
      const blocks = inheritedPriority(e);
      rows.push({ id: t.id, component: t.component, kind: t.kind, size: t.size, risk: t.risk, mode: depsMerged ? 'build' : 'plan-ahead', priority: e?.priority ?? null, ...(blocks ? { blocks } : {}), ...(inc ? { incident: inc.id, severity: incidentSeverity(inc) } : {}) });
    }
  }
  // a ticket a higher-priority goal waits on takes that goal's place
  rows.sort(readyOrder);
  const s = loadSettings();
  const { starting, active } = workersActive(ts);
  const perComponent = {};
  for (const id of active) perComponent[ts.get(id).component] = (perComponent[ts.get(id).component] ?? 0) + 1;
  const listed = rows.filter((r) => !starting.includes(r.id));
  // what keeps parallel workers apart: a ready ticket whose touches overlap a running one's waits for
  // it to merge. Only build rows: a plan-ahead ticket specs and plans beside its running dependency.
  for (const r of listed) {
    if (r.mode !== 'build') continue;
    const hits = overlapsActive(ts.get(r.id), active, ts);
    if (hits.length) r.overlaps_active = hits;
  }
  return { ts, rows: listed, held, waiting, active, starting, perComponent, sessions: threadSessionSlots(), settings: s };
}
export function cmdReady() {
  const ts = tickets();
  const { rows, held, waiting, active, starting, perComponent, sessions, settings: s } = readyData({ planAhead: !!flags['plan-ahead'] });
  // both caps read the same way: a positive number is a cap, anything else (null, 0) is none
  const capped = (r) => (perComponent[r.component] ?? 0) >= capOf(s.max_active_per_component);
  if (flags.json) return json({ ready: rows, held, waiting, active, starting, thread_sessions: sessions, active_per_component: perComponent, caps: { max_active_tickets: s.max_active_tickets, max_active_per_component: s.max_active_per_component, incident_slots: s.incident_slots } });
  out(`active workers: ${active.length + sessions}/${capWords(s.max_active_tickets)}${sessions ? ` (${plural(sessions, 'live thread session')} among them)` : ''}${s.incident_slots && incidentList().some((p) => p.status !== 'resolved') ? ` (+${s.incident_slots} for fix tickets)` : ''}`);
  for (const id of starting) out(`starting   ${id}  (its worker is setting up${startsInFlight().some((f) => f.id === id && f.by === AUTO_START_FOR) ? `, started by the kit's auto-start` : ''}: it counts as running)`);
  for (const r of rows.filter((x) => x.incident)) out(`fix first  ${r.id}  (incident ${r.incident}, severity ${r.severity})`);
  for (const h of held) { const hf = ts.get(h.id).held_for; const hu = ts.get(h.id).held_until; out(`held       ${h.id}  (${h.held}${Array.isArray(hf) && hf.length ? `; for ${hf.join(', ')}` : ''}${hu ? `, until ${hu}` : ''})`); }
  for (const w of waiting) out(`${w.why.padEnd(10)} ${w.id}  (no new worker: ${w.why === 'parked' ? 'resume it with `worker <id> --resume` when its ruling and its goal allow' : w.why.startsWith('goal ') ? 'its goal is on hold (goal hold)' : w.why === 'unowned files' ? 'main has files no component line owns; a chore PR that extends a line clears it (components check)' : w.why === 'repo unreachable' ? 'its repo has no checkout here, or the wrong one (links; link-unreachable)' : 'merge or answer its review'})`);
  if (!rows.length) return out('nothing ready');
  for (const r of rows) out(`${r.mode.padEnd(10)} ${r.id}  (${r.kind}, ${r.size}, ${r.risk})${r.blocks ? `  (blocks p${r.blocks.priority})` : ''}${r.overlaps_active ? `  (touches overlap ${r.overlaps_active.join(', ')}: start it once that merges)` : ''}${capped(r) ? '  (component at cap)' : ''}`);
}

/* graph-shape start */
// The graph's shape (graph --shape): why the fleet can or can't run more at once, from the open
// tickets alone. Pure: nodes are [{ id, deps: [open ids it waits on], ready, in_flight, held }],
// why(from, to) classes an edge { class: real | collision | hand | unknown, files }. Edges inside a
// dependency cycle are left out of the numbers (cycles counts them; T9c names each). Counts tickets:
//   depth         the critical path's length, the longest line of unmerged dependencies
//   critical_path its ids, the first to merge first
//   width         the most tickets that could run at once with unlimited capacity (the largest set
//                 no two of which depend on each other, however far down: Dilworth, n - a matching)
//   frontier      how many could run in each round if each took one round and all ran at once
//   path_edges    the critical path's edges, each with its class
//   best_cuts     up to 3 edges whose removal shortens the critical path most, with what it falls to
//   collision_files the files that order the most open edges by collision
export function graphShape(nodes, why = () => ({ class: 'unknown', files: [] })) {
  const ids = nodes.map((n) => n.id).sort();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const raw = new Map(ids.map((id) => [id, [...new Set(byId.get(id).deps)].filter((d) => byId.has(d)).sort()]));
  const cyc = depCycles(raw);
  const deps = new Map(ids.map((id) => [id, raw.get(id).filter((d) => !(cyc.has(id) && cyc.has(d) && cyc.get(id).key === cyc.get(d).key))]));
  const longest = (g) => {
    const best = new Map();
    const order = [];
    const seen = new Set();
    for (const s0 of ids) {
      const st = [[s0, false]];
      while (st.length) {
        const [v, done] = st.pop();
        if (done) { order.push(v); continue; }
        if (seen.has(v)) continue;
        seen.add(v);
        st.push([v, true]);
        for (const d of g.get(v)) if (!seen.has(d)) st.push([d, false]);
      }
    }
    for (const v of order) {
      let top = null;
      for (const d of g.get(v)) if (!top || best.get(d).len > top.len || (best.get(d).len === top.len && d < top.id)) top = { len: best.get(d).len, id: d };
      best.set(v, { len: (top?.len ?? 0) + 1, prev: top?.id ?? null });
    }
    let end = null;
    for (const v of ids) if (!end || best.get(v).len > best.get(end).len) end = v;
    const path = [];
    for (let x = end; x; x = best.get(x).prev) path.unshift(x);
    return { len: end ? best.get(end).len : 0, path, best };
  };
  const L = longest(deps);
  const edges = [];
  for (const a of ids) for (const b of deps.get(a)) edges.push([a, b]);
  const classed = new Map(edges.map(([a, b]) => [`${a}>${b}`, why(a, b) ?? { class: 'unknown', files: [] }]));
  const edgeOf = (a, b) => ({ from: a, to: b, ...classed.get(`${a}>${b}`) });
  // the critical path's edges: each ticket on it waits on the one before it
  const pathEdges = L.path.slice(1).map((a, i) => edgeOf(a, L.path[i]));
  const cuts = pathEdges.map((e) => {
    const g = new Map(deps);
    g.set(e.from, deps.get(e.from).filter((d) => d !== e.to));
    const after = longest(g).len;
    return { ...e, depth_after: after, gain: L.len - after };
  }).filter((c) => c.gain > 0).sort((x, y) => y.gain - x.gain || (y.class === 'collision') - (x.class === 'collision') || x.from.localeCompare(y.from)).slice(0, 3);
  // reach: what each ticket waits on, however far down
  const reach = new Map();
  for (const v of [...ids].sort((x, y) => L.best.get(x).len - L.best.get(y).len)) {
    const r = new Set();
    for (const d of deps.get(v)) { r.add(d); for (const x of reach.get(d)) r.add(x); }
    reach.set(v, r);
  }
  // the largest antichain: n less a maximum matching of u -> v (v reached from u)
  const match = new Map();
  const tryKuhn = (u, seen) => {
    for (const v of reach.get(u)) {
      if (seen.has(v)) continue;
      seen.add(v);
      if (!match.has(v) || tryKuhn(match.get(v), seen)) { match.set(v, u); return true; }
    }
    return false;
  };
  let matched = 0;
  for (const u of ids) if (tryKuhn(u, new Set())) matched++;
  const frontier = [];
  for (const v of ids) { const k = L.best.get(v).len - 1; frontier[k] = (frontier[k] ?? 0) + 1; }
  const files = new Map();
  for (const [k, c] of classed) if (c.class === 'collision') for (const f of c.files ?? []) files.set(f, (files.get(f) ?? 0) + 1);
  return {
    open: ids.length, ready: nodes.filter((n) => n.ready).length, in_flight: nodes.filter((n) => n.in_flight).length, held: nodes.filter((n) => n.held).length,
    depth: L.len, critical_path: L.path, width: ids.length - matched, frontier: [...frontier].map((x) => x ?? 0),
    cycles: new Set([...cyc.values()].map((c) => c.key)).size,
    path_edges: pathEdges, best_cuts: cuts,
    collision_files: [...files].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 5).map(([file, n]) => ({ file, edges: n })),
  };
}
// parallelism-low: the graph, not capacity, is what keeps the fleet from running more. Open work is
// at least PARALLEL_RATIO times what is in flight and ready together, nothing ready waits for a slot
// (a cap or memory would be the limit then), and the critical path is PARALLEL_DEPTH or more deep.
export const PARALLEL_RATIO = 3, PARALLEL_DEPTH = 4;
export function parallelismFinding(sh, capFull) {
  const running = sh.in_flight + sh.ready;
  if (capFull || sh.open < PARALLEL_RATIO * Math.max(1, running) || sh.depth < PARALLEL_DEPTH) return null;
  const cuts = sh.best_cuts.map((c) => `${c.from} on ${c.to} (${c.class}${c.files?.length ? `: ${c.files.slice(0, 2).join(', ')}` : ''}; depth ${sh.depth} to ${c.depth_after})`);
  const files = sh.collision_files.map((f) => `${f.file} (${f.edges})`);
  return { severity: 'medium', kind: 'parallelism-low', subject: 'graph', detail: `${sh.open} open tickets, ${sh.in_flight} in flight and ${sh.ready} ready: the critical path is ${sh.depth} deep and at most ${sh.width} could run at once${cuts.length ? `; best cuts: ${cuts.join('; ')}` : ''}${files.length ? `; collision files: ${files.join(', ')}` : ''}`, suggestion: 'make the best cut: name the parts each ticket changes (path#name) where whole-file touches order them, split the file, drop a collision edge after a review, or re-plan; or record why not (supervisor.md §5; graph --shape)' };
}
/* graph-shape end */
// An open edge's class (graphShape's why): real when the plan says it uses the dependency's output
// (the dependency is a contract ticket, provides a contract this one consumes, or adds a part,
// path#+name, this one names), collision when their touches overlap in one repo (D4; files: the
// paths they share), hand when a line not a planner's added it (ticket set), else unknown.
export function edgeWhy(ts) {
  const adder = memo('edge-adders', () => {
    const m = new Map();
    const lines = readLog().lines.filter((l) => l.type === 'ticket' && Array.isArray(l.depends_on)).sort((a, b) => String(a.at).localeCompare(String(b.at)));
    const prev = new Map();
    for (const l of lines) {
      const was = prev.get(l.id) ?? new Set();
      for (const d of l.depends_on) if (!was.has(d)) m.set(`${l.id}>${d}`, l);
      prev.set(l.id, new Set(l.depends_on));
    }
    return m;
  });
  return (from, to) => {
    const a = ts.get(from), b = ts.get(to);
    if (!a || !b) return { class: 'unknown', files: [] };
    const provides = new Set(b.contracts?.provides ?? []);
    const adds = new Set((b.touches ?? []).filter((g) => touchPart(g)?.added).map((g) => `${trimSlash(touchPath(g))}#${touchPart(g).name}`));
    const names = (a.touches ?? []).some((g) => touchPart(g) && adds.has(`${trimSlash(touchPath(g))}#${touchPart(g).name}`));
    if (b.kind === 'contract' || (a.contracts?.consumes ?? []).some((c) => provides.has(c)) || names) return { class: 'real', files: [] };
    const repo = repoOfTicketLink(a);
    if (repo === repoOfTicketLink(b)) {
      const files = new Set();
      for (const ga of a.touches ?? []) for (const gb of b.touches ?? []) if (touchesOverlap(ga, gb, repo)) files.add(trimSlash(touchPath(hasWild(touchPath(ga)) ? gb : ga)));
      if (files.size) return { class: 'collision', files: [...files].sort() };
    }
    const l = adder.get(`${from}>${to}`);
    if (l && l.op === 'set' && !String(l.by).startsWith('plan-')) return { class: 'hand', files: [] };
    return { class: 'unknown', files: [] };
  };
}
// The open graph's shape now, for graph --shape, metrics and the dashboard.
export function graphShapeNow() {
  return memo('graph-shape', () => {
    const ts = tickets();
    // a parked or let-go goal's tickets are held by the park, not by the graph: left out
    const open = [...ts.values()].filter((t) => isActive(t) && !landedSha(t.id) && !['park', 'let-go'].includes(ticketMode(t)));
    const ids = new Set(open.map((t) => t.id));
    const moves = ticketMoves();
    const nodes = open.map((t) => {
      const m = moves.get(t.id);
      return { id: t.id, deps: (t.depends_on ?? []).filter((d) => ids.has(d)), ready: !!m && ['start-worker', 'waits-for-slot'].includes(m.move), in_flight: countsAsWorker(t) || m?.move === 'starting', held: isHeld(t) };
    });
    const sh = graphShape(nodes, edgeWhy(ts));
    const s = loadSettings();
    // a cap or memory is the limit when a ready ticket waits for a slot, not for the graph
    const slotWait = [...moves.values()].some((m) => m.move === 'waits-for-slot' && /worker slot/.test(m.words));
    return { ...sh, cap: Number.isFinite(capOf(s.max_active_tickets)) ? s.max_active_tickets : null, slot_wait: slotWait };
  });
}
// The dashboard's copy of the shape's three numbers, kept GRAPH_SHAPE_KEEP_MS per project, so a page
// polling /api/data doesn't work the graph out again on each read. null when it can't be read.
export const GRAPH_SHAPE_KEEP_MS = 60000;
export const graphShapeSeen = new Map();
export function graphShapeKept(now = Date.now()) {
  const key = `${process.env.DEVTEAM_HOME ?? ''}|${process.cwd()}`;
  const k = graphShapeSeen.get(key);
  if (k && now - k.at < GRAPH_SHAPE_KEEP_MS) return k.v;
  let v = null;
  try { const g = graphShapeNow(); v = { open: g.open, depth: g.depth, width: g.width }; } catch {}
  graphShapeSeen.set(key, { at: now, v });
  return v;
}
// graph --shape [--json]: the open graph's shape (graphShapeNow). It only reads.
export function cmdGraph() {
  if (!flags.shape) die('graph takes --shape [--json]');
  const sh = graphShapeNow();
  if (flags.json) return json(sh);
  const e = (c) => `${c.from} on ${c.to} (${c.class}${c.files?.length ? `: ${c.files.slice(0, 3).join(', ')}` : ''})`;
  out(`open ${sh.open}  ready ${sh.ready}  in flight ${sh.in_flight}  held ${sh.held}  cap ${sh.cap ?? 'none'}${sh.slot_wait ? '  (ready work waits for a slot: capacity is the limit)' : ''}`);
  out(`critical path: ${sh.depth} deep: ${sh.critical_path.join(' -> ') || '-'}`);
  out(`width: ${sh.width} at most at once; by round: ${sh.frontier.join(' ') || '-'}${sh.cycles ? `; ${sh.cycles} dependency cycle(s) left out (moves names them)` : ''}`);
  const by = {};
  for (const x of sh.path_edges) by[x.class] = (by[x.class] ?? 0) + 1;
  out(`its edges: ${Object.entries(by).map(([k, n]) => `${n} ${k}`).join(', ') || 'none'}`);
  out(`best cuts: ${sh.best_cuts.map((c) => `${e(c)}: ${sh.depth} to ${c.depth_after}`).join('; ') || 'none shortens it alone'}`);
  out(`collision files: ${sh.collision_files.map((f) => `${f.file} (${f.edges})`).join(', ') || 'none'}`);
}
export function cmdWaves() {
  const f = flagStr('feature');
  const sub = new Map([...activeTickets()].filter(([, t]) => !f || t.feature === f));
  if (findCycle(sub)) die('the graph has a cycle; run validate');
  const level = levels(sub);
  const crit = criticalPath(sub);
  const waves = [];
  for (const [id, l] of level) (waves[l] ??= []).push(id);
  if (flags.json) return json({ waves, critical_path: crit.path, critical_weight: crit.len });
  waves.forEach((w, i) => out(`wave ${i + 1} (${w.length}): ${w.sort().join(', ')}`));
  out(`critical path (weight ${crit.len}, S=1 M=2): ${crit.path.join(' -> ')}`);
}

// The sessions with a message to the supervisor still unanswered (a blocked or review request, a
// question): their wait is the supervisor's, whatever else they also wait on.
export function idsAwaitingReply() {
  const msgs = logObjects('message');
  const replied = new Set([...msgs, ...logObjects('question')].map((m) => m.re).filter(Boolean));
  return new Set(msgs.filter((m) => !['info', 'ruling', 'answer'].includes(m.kind) && !replied.has(m.id) && !settledByLanding(m)).flatMap((m) => [m.created_by, m.ticket]).filter(Boolean));
}
export function cmdStatus() {
  const rows = deriveStatus();
  if (flags.json) return json({ generated_at: nowIso(), tickets: rows, reviews: reviewStats() });
  const stale = loadSettings().stale_after_minutes;
  const asking = idsAwaitingReply();
  for (const r of rows) {
    const waiting = ['awaiting-word', 'blocked'].includes(r.phase) && !r.merge_sha;
    // held on purpose or stopped before it ran: never stale (a held one shows its hold, which wins)
    const held = r.held && r.phase !== 'done' && !r.merge_sha ? r.held : null;
    // waiting on background work of its own (a long test run in a background shell) is working, up to
    // background_work_max_hours of silence (backgroundWork)
    const isStale = r.minutes_silent > stale && !waiting && !['done', 'parked'].includes(r.phase) && !r.merge_sha && !held && !r.not_started && !backgroundWork(r.id, r.minutes_silent);
    // a blocked ticket whose dependencies haven't merged, and that asked the supervisor nothing still
    // unanswered, waits on them, not on the supervisor: say which. awaiting-word is always the
    // supervisor's word to give (a plan-ahead ticket's approval too); so is an unanswered message.
    const deps = r.phase === 'blocked' && !asking.has(r.id) ? (r.depends_on ?? []).filter((d) => !landedSha(d)) : [];
    const waitsOn = deps.length ? ` WAITING ON ${deps.join(', ')} TO MERGE` : ' WAITING ON SUPERVISOR';
    // in its repo's merge line (mergeLines); alone in it, it waits on the supervisor like any other
    const q = mergeLines().get(r.id);
    const line = !q ? null : q.of === 1 ? (r.minutes_silent > stale ? ' WAITING ON SUPERVISOR TO MERGE' : '') : ` WAITING TO MERGE: ${q.n} of ${q.of}, ${q.landed ? `last landing ${moveAgeWords(isoOf(q.landed))} ago` : 'none landed yet'}${q.stopped ? ', STALLED' : ''}`;
    const flag = r.waiting ? ` WAITING ON A ${r.waiting.kind === 'limit' ? 'USAGE LIMIT' : 'PROMPT'}: ${r.waiting.line}` : held ? ` HELD: ${held}` : line !== null ? line : isStale ? ' STALE' : waiting && r.minutes_silent > stale ? waitsOn : r.minutes_silent > stale && !['done', 'parked'].includes(r.phase) && !r.merge_sha && !r.not_started && backgroundWork(r.id, r.minutes_silent) ? ` WORKING IN THE BACKGROUND: ${backgroundWork(r.id, r.minutes_silent)}` : '';
    const shown = r.not_started && !held && !r.waiting ? '  [not started: no window or worktree]' : `  [${r.phase}${r.task ? ` ${r.task}` : ''}, ${r.minutes_silent}m${flag}]`;
    // suspended while it waits (suspend_idle_minutes): its agent is down on purpose
    const asleep = r.phase && !r.merge_sha && !r.not_started && sessionSuspended(r.id) ? '  [suspended: a line sent to it resumes it]' : '';
    const elsewhere = r.done_elsewhere ? `  [done elsewhere: ${r.done_elsewhere.commit.slice(0, 12)}${r.done_elsewhere.pr ? ` (#${r.done_elsewhere.pr})` : ''}: ${r.done_elsewhere.why}]` : '';
    out(`${r.stage.padEnd(18)} ${r.id}${r.phase && !r.done_elsewhere ? shown : ''}${asleep}${elsewhere}${r.records_landed ? `  [${RECORDS_ONLY_FIX(r.id)}]` : ''}`);
  }
  // each running goal, with its next move under it (next-move@1; moves lists every move)
  for (const m of nextMoves().filter((x) => x.subject.startsWith('goal:') && ['run', 'drain'].includes(goalMode(logGet(x.subject.slice('goal:'.length)))))) {
    out(`${'goal'.padEnd(18)} ${m.subject.slice('goal:'.length)}  ${m.title}`);
    out(`${''.padEnd(18)}   next: ${moveLine(m)}`);
  }
  // each open chore, its goal and its next move (kit-176; chore moves carry Upkeep's work)
  for (const m of nextMoves().filter((x) => x.subject.startsWith('chore:'))) {
    out(`${'chore'.padEnd(18)} ${m.subject.slice('chore:'.length)}  ${m.title}  goal ${m.chore?.goal ?? 'upkeep'}`);
    out(`${''.padEnd(18)}   next: ${moveLine(m)}`);
  }
  // the owner's floor (kit-618): status only looks, so it releases no floor, though ownerLineOpen
  // still clears both marks from a pane whose agent exited to a shell (spec, Readers that only look)
  const pane = markedPane(runDir);
  if (pane && ownerLineOpen(pane, { release: false })) out(`supervisor         ${pane}  [owner's line open]`);
  for (const [stage, v] of Object.entries(reviewStats().by_stage)) out(`review ${stage}: first-pass rejection ${v.rejected}/${v.first_passes}${v.last_7d?.first_passes ? `, last ${RECENT_DAYS} days ${v.last_7d.rejected}/${v.last_7d.first_passes}` : ''}`);
}

// Why a hold the supervisor or a planner writes is refused, or null (kit-571; design
// every-wait-names-its-cause-and-every-put, "Writers"): it names what it waits on (--for), each cause
// in a known form (waitCause) and in the log, a date (--until) for a cause the kit can't follow, and
// a date that is a real day from today to 30 days ahead (UTC). kind is ticket or goal, id the held
// thing's, causes trimmed and de-duplicated, until a date or null, whole the --whole words or null.
// Never applied to the owner's holds. Holds already in the log are never read through it.
// A hold may not wait on itself (rule 6): for a ticket, on the ticket, one of its goals or a ticket
// depending on it (transitively); for a goal, on the goal or one of its tickets; nor on a cause whose
// own holds in force (a held ticket's held_for, a draining goal's hold_for) reach one of those.
// A ticket held for a question names why the whole ticket waits (rule 7): whole, else split first.
// ticket is the held ticket (for ticket add, its body: its feature gives its goals).
export function holdCause({ kind, id, causes, until, whole, ticket }) {
  const FORMS = 'a q-… question, a ticket id, goal:<g-id>, chore:<slug>, pr:<link>#<n>, run:<link>:<run id> or external:<words>';
  if (!causes.length) return until ? '--until goes with --for: name what the hold waits on' : `a hold names what it waits on: --for <cause>… (${FORMS})`;
  const today = new Date().toISOString().slice(0, 10);
  const dayAfter = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const latest = dayAfter(today, 30);
  for (const c of causes) {
    const w = waitCause(c);
    if (!w) return `${c} is in no known form (${FORMS})`;
    const there = w.form === 'q' ? logGet(w.id)?.type === 'question'
      : w.form === 'ticket' ? tickets().has(w.id)
      : w.form === 'goal' ? logGet(w.id)?.type === 'goal'
      : w.form === 'chore' ? Boolean(resolveCommit(`refs/heads/chore-${w.id}`) || resolveCommit(`refs/remotes/origin/chore-${w.id}`) || logObjects('act').some((a) => (a.refs ?? []).includes(`chore-${w.id}`)))
      : true;
    if (!there) return w.form === 'chore' ? `${c} is not in the log (no chore-${w.id} branch here or on origin, and no act refs it)` : `${c} is not in the log`;
    if (['pr', 'run', 'external'].includes(w.form) && !until) return `the kit can't follow ${c}: give it --until <date> (today to ${latest}) to look at it again`;
  }
  if (until !== null && until !== undefined) {
    const real = /^\d{4}-\d{2}-\d{2}$/.test(until) && !Number.isNaN(Date.parse(`${until}T00:00:00Z`)) && new Date(Date.parse(`${until}T00:00:00Z`)).toISOString().slice(0, 10) === until;
    if (!real) return `--until ${until} is not a date (YYYY-MM-DD)`;
    if (until < today) return `--until ${until} is in the past (today is ${today}, UTC)`;
    if (until > latest) return `--until ${until} is more than 30 days ahead (at most ${latest})`;
  }
  // rule 6: the subjects a hold of this thing may not wait on, each with why it is the thing itself
  const self = new Map();
  if (kind === 'ticket') {
    self.set(id, null);
    for (const g of ticketGoals(ticket)) self.set(`goal:${g.id}`, `goal:${g.id} is one of its goals`);
    const all = [...tickets().values()];
    const queue = [id];
    const seen = new Set(queue);
    while (queue.length) {
      const at = queue.shift();
      for (const t of all) {
        if (seen.has(t.id) || !(t.depends_on ?? []).includes(at)) continue;
        seen.add(t.id);
        // a superseded or merged dependent waits on nothing (kit-572 reads it resolved or failed)
        if (!isActive(t) || landedSha(t.id)) continue;
        queue.push(t.id);
        self.set(t.id, `${t.id} depends on it`);
      }
    }
  } else {
    self.set(`goal:${id}`, null);
    for (const t of tickets().values()) if (ticketGoals(t).some((g) => g.id === id)) self.set(t.id, `${t.id} is one of its tickets`);
  }
  // a cause as a subject the walk follows: a ticket's id or goal:<id>; anything else ends the walk
  const subject = (c) => { const w = waitCause(c); return w?.form === 'ticket' ? w.id : w?.form === 'goal' ? `goal:${w.id}` : null; };
  const next = (s) => {
    if (s.startsWith('goal:')) { const g = logGet(s.slice(5)); return g?.type === 'goal' && goalMode(g) === 'drain' ? g.hold_for ?? [] : []; }
    // only a hold in force: a superseded or merged ticket's stale held_for is not followed
    const t = tickets().get(s);
    return t && isHeld(t) && isActive(t) && !landedSha(t.id) ? t.held_for ?? [] : [];
  };
  for (const c of causes) {
    const start = subject(c);
    if (!start) continue;
    const from = new Map([[start, null]]);
    const queue = [start];
    while (queue.length) {
      const at = queue.shift();
      if (self.has(at)) {
        const chain = [];
        for (let s = at; s !== null; s = from.get(s)) chain.unshift(s);
        const why = self.get(at);
        return `${c} waits on ${id} itself${chain.length > 1 ? `, through ${chain.join(' -> ')}` : ''}${why ? ` (${why})` : ''}`;
      }
      for (const n of next(at)) {
        const s = subject(n);
        if (s && !from.has(s)) { from.set(s, at); queue.push(s); }
      }
    }
  }
  // rule 7: a question gates only part of a ticket, unless the hold says why it gates the whole
  if (kind === 'ticket' && !whole) {
    const q = causes.find((c) => waitCause(c)?.form === 'q');
    if (q) return `${id} waits on ${q}: hold only the part the answer gates. Split first: ticket add a ticket with the touches and done-whens that don't need the answer, ticket set ${id} to what is left, then hold it; or, if no part can go ahead without the answer, pass --whole "<why>"`;
  }
  return null;
}

// ticket add <id> --json '{…}' | --file f ; ticket set <id> --json '{…}' ; feature add/set likewise.
// ticket hold <id> --reason r --for <cause>… [--until <date>] [--whole w] ; ticket release <id> [--reason r]:
// a hold that names what it waits on (holdCause), and its release, each one ticket line.
export function cmdTicket() {
  const [sub, id] = positional;
  if (sub === 'done-elsewhere') return ticketDoneElsewhere(id);
  if (sub !== 'hold' && sub !== 'release') return graphEdit('ticket', SCHEMA['x-id'].keyed.ticket);
  if (!id) die(sub === 'hold' ? 'usage: ticket hold <id> --reason "<why>" --for <cause>… [--until <YYYY-MM-DD>] [--whole "<why>"]' : 'usage: ticket release <id> [--reason "<why>"]');
  const by = logWriter();
  const cls = writerClass(by);
  if (!['supervisor', 'planner'].includes(cls)) die('tickets are written by the supervisor or a planner (plan-<feature>)');
  const t = logGet(id);
  if (t?.type !== 'ticket') die(`no ticket ${id}`);
  if (cls === 'planner') {
    const f = planFeature(by);
    if (t.feature !== f) die(`${by} may only change the feature "${f}" and its tickets`);
    // the fold ranks a planner's held below the supervisor's and the owner's: once either wrote it, a
    // planner's line would change nothing (a release with null keeps that rank too)
    const over = readLog().lines.find((l) => l.type === 'ticket' && l.id === id && 'held' in l && ['supervisor', 'owner'].includes(writerClass(l.by)));
    if (over) die(`${id}'s hold was set by the ${writerClass(over.by)}: a planner may not change it`);
  }
  const reason = flagStr('reason')?.trim() || null;
  if (sub === 'release') {
    if (!isHeld(t)) die(`${id} is not held`);
    appendLog({ type: 'ticket', op: 'set', id, held: null, held_for: null, held_until: null }, by);
    if (by === 'supervisor') appendLog({ type: 'act', decision: citing(), class: 'replan-within-feature', what: `released ticket ${id}${reason ? `: ${reason}` : ''}`, refs: [id], reversible: true }, 'supervisor');
    return out(`released ${id}`);
  }
  if (!isActive(t)) die(`${id} is superseded: nothing to hold`);
  if (mergeShaFor(id)) die(`${id} is merged: nothing to hold`);
  if (doneElsewhereSha(id)) die(`${id} is done elsewhere (${doneElsewhereSha(id).slice(0, 12)}): nothing to hold`);
  if (!reason) die('ticket hold needs --reason "<why>"');
  const causes = [...new Set(listFlag('for').map((c) => String(c).trim()).filter(Boolean))];
  const until = flagStr('until')?.trim() || null;
  // a bare or blank --until is a date given and lost: refused, as goal hold refuses it
  if (flags.until !== undefined && until === null) die('--until needs a date (YYYY-MM-DD)');
  if (flags.whole !== undefined && !flagStr('whole')?.trim()) die('--whole needs the reason no part can go ahead');
  const whole = flagStr('whole')?.trim() || null;
  const why = holdCause({ kind: 'ticket', id, causes, until, whole, ticket: t });
  if (why) die(why);
  const held = whole ? `${reason} (whole: ${whole})` : reason;
  if (DONE_ELSEWHERE_WORDS.test(held)) warn(`${id}: a hold never ends in a merge, so its dependents would wait on it for good; if its work is done, close it instead: ticket done-elsewhere ${id} --commit <sha> | --pr <n> --reason "<what did its work>"`);
  appendLog({ type: 'ticket', op: 'set', id, held, held_for: causes, held_until: until }, by);
  if (by === 'supervisor') appendLog({ type: 'act', decision: citing(), class: 'replan-within-feature', what: `held ticket ${id} for ${causes.join(', ')}`, refs: [id], reversible: true }, 'supervisor');
  out(`held ${id}`);
}
// ticket done-elsewhere <id> --commit <sha> | --pr <n> --reason r: the supervisor closes a ticket
// whose work landed another way (another ticket's PR, an operator's PR), with the evidence: a commit
// on its repo's main, or a PR merged into it, that a recognised landing other than the ticket's own
// brought there (elsewhereLanding). Its dependents count it landed
// (landedSha), status shows it merged at that commit, and it needs no touches and no merge. A hold
// on it ends with it. Undone with ticket set <id> --json '{"done_elsewhere": null}'.
export function ticketDoneElsewhere(id) {
  const usage = 'usage: ticket done-elsewhere <id> --commit <sha> | --pr <n> --reason "<what did its work>"';
  if (!id) die(usage);
  supervisorOnly('ticket done-elsewhere');
  const t = logGet(id);
  if (t?.type !== 'ticket') die(`no ticket ${id}`);
  if (!isActive(t)) die(`${id} is superseded by ${t.superseded_by}: nothing to close`);
  if (mergeShaFor(id)) die(`${id} is merged: nothing to close`);
  if (doneElsewhereSha(id)) die(`${id} is already done elsewhere, at ${doneElsewhereSha(id).slice(0, 12)}`);
  const reason = flagStr('reason')?.trim();
  if (!reason) die(usage);
  const commitArg = flagStr('commit')?.trim() || null;
  const prArg = flagStr('pr')?.trim() || null;
  if (!commitArg === !prArg) die(`name one piece of evidence, the commit on main that did its work (--commit <sha>) or the merged PR (--pr <n>); ${usage}`);
  // an ended session keeps its last phase, so it is read from its launch and its end
  if (activeWorker(id) && !heldSessionEnded(`worker:${id}`)) die(`${id} has a worker in flight: end it first (worker ${id} --end --reason "…"), then close it`);
  const R = repoOfTicket(t);
  const main = R.mainRef();
  const mainSha = main ? R.resolveCommit(main) : null;
  if (!mainSha) die(`${R.name} has no main branch to find the evidence on`);
  if (prArg && !/^[1-9]\d*$/.test(prArg)) die(`--pr ${prArg} is no PR number`);
  const pr = prArg ? Number(prArg) : null;
  let named = null;
  if (commitArg) {
    named = /^[0-9a-f]{7,40}$/i.test(commitArg) ? R.resolveCommit(commitArg) : null;
    if (!named) die(`${commitArg} is no commit in ${R.name}`);
    if (R.git(['merge-base', '--is-ancestor', named, mainSha]) === null) die(`${named.slice(0, 12)} is not on ${R.name}'s ${main}: name the commit that landed the work there`);
  }
  const landing = elsewhereLanding(R, id, { pr, named, main, mainSha });
  if (landing.own) die(`${landing.own}: that is ${id}'s own work reaching ${R.name}'s ${main} without merge, so none of merge's gates or reviews ran on it, and a close would hide that; land it with merge ${id}`);
  if (landing.no) die(`${landing.no}. What counts as done elsewhere: a commit that another ticket's or a chore's merge in this log brought to ${R.name}'s ${main}${R.settings.forge === 'github' ? `, or a PR GitHub has merged into ${R.settings.main_branch} from a branch other than ticket/${id} (--pr <n>, or --commit with a commit it brought)` : ''}; a direct push or a cherry-pick doesn't. If ${id} has work of its own, land it with merge ${id}`);
  const { commit } = landing;
  const at = commitDateOf(commit, R.root);
  // a fix ticket's evidence older than its incident: the incident happened with that commit on main,
  // so it is not the fix (closed so, its verification would call the fix failed and ask the owner
  // about a decision whose fix never ran)
  const before = t.kind === 'fix' && !Number.isNaN(at) ? incidentList().find((p) => followTicket(fixTicketOf(p.id))?.id === id && at < Date.parse(p.created_at)) : null;
  if (before) die(`${commit.slice(0, 12)} (${new Date(at).toISOString()}) is older than ${before.id}, the incident ${id} fixes (opened ${before.created_at}): the incident happened with it on main, so it is not the fix; name the commit that fixed it, or re-decide the incident`);
  // what the evidence changed, beside what the ticket said it would touch: the supervisor reads both
  // (a commit that touched none of its work paths is warned of, though the work may lie elsewhere).
  // Its records (its own tickets/<id>/ folder) are no work path.
  const parent = R.resolveCommit(`${commit}^1`);
  const files = (parent ? R.git(['diff', '--name-only', parent, commit]) : R.git(['diff-tree', '--root', '--no-commit-id', '--name-only', '-r', commit])) ?? '';
  const changed = files.split('\n').filter(Boolean);
  const records = (e) => [projectRel, R.projectRel].some((p) => p && (e === `${p}/tickets/${id}` || e.startsWith(`${p}/tickets/${id}/`)));
  const own = (t.touches ?? []).map((e) => trimSlash(touchPath(e))).filter((e) => !records(e));
  if (own.length && !changed.some((f) => own.some((e) => pathMatches(e, f)))) warn(`${id}: ${commit.slice(0, 12)} changed ${changed.length ? 'none of its touches' : 'no files, so none of its touches'} (${own.slice(0, 3).join(', ')}${own.length > 3 ? ', …' : ''}): check it is the commit that did its work`);
  const tip = R.ticketBranchRef(id);
  if (landing.head && tip && R.resolveCommit(tip) === landing.head) warn(`${id}: the head of ${landing.via} is the tip of ticket/${id}: that looks like its own work under another branch's name, which skipped merge's gates and reviews`);
  const subject = R.git(['show', '-s', '--format=%s', commit]) ?? '';
  const list = (xs) => `${xs.slice(0, 6).join(', ')}${xs.length > 6 ? `, and ${xs.length - 6} more` : ''}`;
  const evidence = `evidence: ${commit.slice(0, 12)} "${subject}" changed ${changed.length ? list(changed) : 'no files'}; ${id} touches ${own.length ? list(own) : 'nothing outside its records'}`;
  // the hold it ends, kept on the record: a reopen puts it back
  const heldBefore = isHeld(t) ? { held: t.held, held_for: Array.isArray(t.held_for) ? t.held_for : null, held_until: typeof t.held_until === 'string' ? t.held_until : null } : null;
  const done = { commit, pr, why: reason, landed_at: Number.isNaN(at) ? nowIso() : new Date(at).toISOString(), ...(heldBefore ? { held_before: heldBefore } : {}) };
  appendLog({ type: 'ticket', op: 'set', id, done_elsewhere: done, ...(isHeld(t) ? { held: null, held_for: null, held_until: null } : {}) }, 'supervisor');
  appendLog({ type: 'act', decision: citing(), class: 'replan-within-feature', what: `closed ticket ${id} as done elsewhere at ${commit.slice(0, 12)}${pr ? ` (PR #${pr})` : ''}: ${reason}`, refs: [id], reversible: true }, 'supervisor');
  const freed = [...tickets().values()].filter((x) => isActive(x) && !landedSha(x.id) && (x.depends_on ?? []).includes(id)).map((x) => x.id);
  out(`closed ${id} as done elsewhere at ${commit.slice(0, 12)}${freed.length ? `; ${freed.join(', ')} no longer wait${freed.length === 1 ? 's' : ''} on it` : ''}`);
  out(`landed by ${landing.via}`);
  out(evidence);
}
// The landing that brought a done-elsewhere's evidence to main: { commit, via }, or why it can't be one,
// { own } (the ticket's own PR) or { no }. An allowlist, never a guess from the shape of the ticket's own
// branch: a landing the log records (loggedLanding), or a PR GitHub itself has merged into main from
// another branch (githubLanded). A read gh can't answer is no evidence, so only the log can then explain
// the commit.
export function elsewhereLanding(R, id, { pr, named, main, mainSha }) {
  const ghMs = process.env.DEVTEAM_TEST ? Math.trunc(Number(process.env.DEVTEAM_GH_TIMEOUT_MS)) : NaN;
  const ghRead = { timeout: Number.isSafeInteger(ghMs) && ghMs > 0 ? ghMs : 15000, killSignal: 'SIGKILL' };
  const ask = (args) => { if (R.settings.forge !== 'github') return null; try { return JSON.parse(R.gh(args, ghRead) ?? 'null'); } catch { return null; } };
  const mine = `ticket/${id}`;
  const into = R.settings.main_branch;
  const mute = R.settings.forge === 'github' ? ', and gh could not say which PR landed it' : '';
  if (pr) {
    const v = ask(['pr', 'view', String(pr), '--json', 'state,mergeCommit,headRefName,headRefOid,baseRefName']);
    if (isObj(v)) {
      if (v.headRefName === mine) return { own: `PR #${pr}'s head is ${mine}` };
      if (v.state !== 'MERGED') return { no: `GitHub has PR #${pr} ${String(v.state).toLowerCase()}, not merged` };
      if (v.baseRefName !== into) return { no: `PR #${pr} was merged into ${v.baseRefName}, not ${into}` };
      const commit = FULL_SHA.test(v.mergeCommit?.oid ?? '') ? R.resolveCommit(v.mergeCommit.oid) : null;
      if (!commit || ancestorOf(commit, mainSha, R.root) !== true) return { no: `PR #${pr}'s merge commit ${String(v.mergeCommit?.oid ?? '(none)').slice(0, 12)} is not on ${R.name}'s ${main} here (fetch it, if the PR just merged)` };
      const via = githubLanded(R, commit, v.headRefOid) ? `PR #${pr} from ${v.headRefName}` : loggedLanding(R, id, commit);
      return via ? { commit, via, head: v.headRefOid } : { no: `GitHub has PR #${pr} merged only because its commits reached ${into} another way (a push, or inside another PR): it made no merge of PR #${pr} itself. Name the PR or the commit that brought them` };
    }
    // no GitHub record: the PR's merge or squash title on main's first-parent line finds its commit,
    // which the log must then explain
    const hit = parseMainLog(R.git(['log', mainSha, '--first-parent', MAIN_LOG_FORMAT])).find(({ subject }) => subject.startsWith(`Merge pull request #${pr} `) || subject.endsWith(`(#${pr})`));
    if (!hit) return { no: `no commit on ${R.name}'s ${main} landed PR #${pr} (a "Merge pull request #${pr} …" or a title ending "(#${pr})")${mute}` };
    const via = loggedLanding(R, id, hit.sha);
    return via ? { commit: hit.sha, via } : { no: `no merge in this log brought ${hit.sha.slice(0, 12)} ("${hit.subject}") to ${R.name}'s ${main}${mute}` };
  }
  const by = landedBy(R, named, mainSha);
  const via = by && loggedLanding(R, id, by);
  if (via) return { commit: named, via };
  const prs = by ? ask(['api', `repos/{owner}/{repo}/commits/${named}/pulls`]) : null;
  const no = `no merge in this log brought ${named.slice(0, 12)} to ${R.name}'s ${main}`;
  if (!Array.isArray(prs)) return { no: `${no}${mute}` };
  // GitHub lists a PR whose branch held the commit: only one whose merge commit brought it to main
  // landed it (a push may have, before that PR merged)
  const landed = prs.filter((p) => p?.merged_at && p.base?.ref === into && p.merge_commit_sha === by && githubLanded(R, by, p.head?.sha));
  const own = prs.find((p) => p?.merged_at && p.head?.ref === mine);
  if (own) return { own: `${named.slice(0, 12)} is in PR #${own.number}, whose head is ${mine}` };
  if (landed.length) return { commit: named, via: `PR #${landed[0].number} from ${landed[0].head?.ref}`, head: landed[0].head?.sha };
  const near = prs.find((p) => p?.merged_at && p.base?.ref === into && githubLanded(R, p.merge_commit_sha, p.head?.sha));
  return { no: `${no}, nor did a PR GitHub ties to it${near ? ` (PR #${near.number} holds it, but its merge commit is not what brought it there: if that PR did the work, name --pr ${near.number})` : ''}` };
}
// Whether GitHub itself landed a PR as this commit. It also marks a PR merged when its head reaches main
// some other way (a push, or inside another PR), which no merge of that PR judged. GitHub's own merge has
// the PR's head as its second parent and GitHub as its committer; its squash or rebase has
// one parent and doesn't contain the head at all.
export function githubLanded(R, commit, head) {
  if (!FULL_SHA.test(commit ?? '') || !FULL_SHA.test(head ?? '') || !R.resolveCommit(commit)) return false;
  const [line, by] = (R.git(['show', '-s', '--format=%P%x09%ce', commit]) ?? '').split('\t');
  const parents = line.split(' ').filter(Boolean);
  if (parents.length === 2) return parents[1] === head && by === 'noreply@github.com';
  return parents.length === 1 && ancestorOf(head, commit, R.root) !== true;
}
// The commit on main's first-parent line that brought a commit to main: itself when it is on that
// line, else the oldest one that contains it. Null when git can't say.
export function landedBy(R, commit, mainSha) {
  const line = (R.git(['rev-list', '--first-parent', mainSha]) ?? '').split('\n').filter(Boolean);
  if (line.includes(commit)) return commit;
  let [lo, hi] = [0, line.length - 1]; // newest first: line[lo] contains it
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (ancestorOf(commit, line[mid], R.root) === true) lo = mid; else hi = mid - 1; }
  return line.length && ancestorOf(commit, line[lo], R.root) === true ? line[lo] : null;
}
// The merge act, of another ticket or a chore, whose landing on main is this commit, in words, else
// null: a merge of exactly two parents, the second the head the act names, with the landing's own
// message (the kit's "Merged <branch> at <sha>", or GitHub's "Merge pull request #n from …/<branch>"):
// a branch that merged that head into itself has neither. A squash or rebase keeps no such tie to the
// head merge judged, so GitHub's record explains those.
export function loggedLanding(R, id, by) {
  const parents = (R.git(['rev-list', '--parents', '-n', '1', by]) ?? '').split(' ').slice(1);
  if (parents.length !== 2) return null;
  const message = (R.git(['show', '-s', '--format=%B', by]) ?? '').trim().split('\n');
  for (const a of logObjects('act')) {
    if (a.created_by !== 'supervisor' || !['merge-word', 'merge-chore'].includes(a.class)) continue;
    const [, branch, head] = /^merged (ticket\/[^\s/]+|chore-[^\s/]+) at ([0-9a-f]{40})\b/.exec(String(a.what ?? '')) ?? [];
    if (!branch || head !== parents[1] || branch === `ticket/${id}`) continue;
    if (message.at(-1) === `Merged ${branch} at ${head}` || (/^Merge pull request #\d+ from /.test(message[0]) && message[0].endsWith(`/${branch}`))) return `the merge of ${branch} (${a.id})`;
  }
  return null;
}
export function cmdFeature() { graphEdit('feature', SCHEMA['x-id'].keyed.feature); }
export function graphEdit(type, idRe) {
  const [sub, id] = positional;
  const by = logWriter();
  if (!['add', 'set', 'show'].includes(sub) || !id) die(`usage: ${type} add <id> --json '{…}' | --file <path>   |   ${type} set <id> --json '{…}'${type === 'ticket' ? ' [--whole "<why>"]' : ''}   |   ${type} show <id>`);
  if (sub === 'show') return json(logGet(id) ?? die(`no ${type} ${id}`));
  if (!new RegExp(idRe).test(id)) die(`${type} id "${id}" must match ${idRe}`);
  if (!['supervisor', 'planner'].includes(writerClass(by))) die(`${type}s are written by the supervisor or a planner (plan-<feature>)`);
  let body;
  try {
    body = JSON.parse(flagStr('json') ?? (flagStr('file') ? fs.readFileSync(flagStr('file'), 'utf8') : die(`${type} ${sub} needs --json or --file`)));
  } catch (e) {
    die(`not valid JSON: ${e.message}`);
  }
  if (sub === 'add' && logGet(id)) die(`${id} exists; use ${type} set`);
  if (type === 'ticket' && body.superseded_by === id) die('a ticket is not superseded by itself');
  if (type === 'ticket' && body.done_elsewhere !== undefined && body.done_elsewhere !== null) die(`a ticket is closed as done elsewhere with its evidence checked: ticket done-elsewhere ${id} --commit <sha> | --pr <n> --reason "<why>" (only {"done_elsewhere": null}, which reopens it, goes through ticket set)`);
  if (type === 'ticket' && body.done_elsewhere === null && writerClass(by) !== 'supervisor') die(`only the supervisor reopens a ticket closed as done elsewhere`);
  // a fix ticket carries out an incident-fix decision that names it
  if (type === 'ticket' && (body.kind === 'fix' || (sub === 'set' && logGet(id)?.kind !== 'fix' && body.kind === 'fix'))) {
    const d = flagStr('decision') ? decisionFor(flagStr('decision')) : null;
    if (!d || d.class !== 'incident-fix' || !(d.refs ?? []).includes(id)) die(`a fix ticket needs --decision <d-…>: an incident-fix decision whose refs name its incident and ${id}`);
    upkeepAllows('an incident fix');
    const inc = (d.refs ?? []).map((r) => logGet(r)).find(isIncident);
    if (inc && d.scope && sevScope(incidentSeverity(inc)) !== d.scope) die(`${d.id} was decided at ${d.scope}; ${inc.id} is ${sevScope(incidentSeverity(inc))} now: decide again`);
  }
  if (sub === 'set' && logGet(id)?.type !== type) die(`no ${type} ${id}`);
  // home and devteam name the repo that holds the kit and the kit's own line
  if (type === 'ticket' && RESERVED_LINKS.includes(body.component)) die(`component "${body.component}" is reserved (reserved: ${RESERVED_LINKS.join(', ')}): home is the repo that holds the kit, devteam the kit's own files; plan the ticket under another component`);
  // a mistyped feature can't be corrected afterwards (a ticket's feature is fixed), so it's caught here
  if (type === 'ticket' && sub === 'add' && by === 'supervisor' && body.feature !== CHORES && logGet(body.feature)?.type !== 'feature') die(`no feature "${body.feature}" (devteam.mjs feature add, or the feature's id as the log has it)`);
  // a ticket's from cites a lesson only as this log has it: a k- id names a knowledge record here (kit-1083)
  if (type === 'ticket' && Array.isArray(body.from)) {
    const gone = [...new Set(body.from.filter((x) => typeof x === 'string' && x.startsWith('k-') && logGet(x)?.type !== 'knowledge'))];
    if (gone.length) die(`from: ${gone.join(', ')} ${gone.length === 1 ? 'names' : 'name'} no knowledge record in this log (a lesson from elsewhere: record it here first (knowledge add), then cite that id)`);
  }
  // a held body is held to ticket hold's rule (holdCause): a cause, a date in range, no wait on itself
  if (type === 'ticket') {
    // the fold ranks a planner's held below the supervisor's and the owner's, as ticket hold refuses
    if (writerClass(by) === 'planner' && sub === 'set' && 'held' in body) {
      const over = readLog().lines.find((l) => l.type === 'ticket' && l.id === id && 'held' in l && ['supervisor', 'owner'].includes(writerClass(l.by)));
      if (over) die(`${id}'s hold was set by the ${writerClass(over.by)}: a planner may not change it`);
    }
    if (typeof body.held === 'string' && !body.held.trim()) die('release with null: {"held": null} (a blank held reads released yet keeps its cause)');
    if (typeof body.held === 'string') {
      const t = sub === 'add' ? { ...body, id } : { ...logGet(id), ...body };
      if (!isActive(t)) die(`${id} is superseded: nothing to hold`);
      if (mergeShaFor(id)) die(`${id} is merged: nothing to hold`);
      if (sub === 'set' && doneElsewhereSha(id) && body.done_elsewhere !== null) die(`${id} is done elsewhere: nothing to hold`);
      if (body.held_for !== undefined && body.held_for !== null && !Array.isArray(body.held_for)) die('held_for is a list of causes');
      body.held_for = [...new Set((body.held_for ?? []).map((c) => String(c).trim()).filter(Boolean))];
      if (typeof body.held_until === 'string' && !body.held_until.trim()) die('--until needs a date (YYYY-MM-DD)');
      body.held_until = typeof body.held_until === 'string' ? body.held_until.trim() : body.held_until ?? null;
      if (flags.whole !== undefined && !flagStr('whole')?.trim()) die('--whole needs the reason no part can go ahead');
      const whole = flagStr('whole')?.trim() || null;
      const why = holdCause({ kind: 'ticket', id, causes: body.held_for, until: body.held_until, whole, ticket: t });
      if (why) die(body.held_for.length ? why : `${why}; or ticket hold ${id} --for <cause>… --reason "<why>"`);
      if (whole) body.held = `${body.held} (whole: ${whole})`;
    } else if ((body.held_for ?? null) !== null || (body.held_until ?? null) !== null) {
      die('held_for and held_until go with held: ticket hold <id> --reason "<why>" --for <cause>…');
    } else if (body.held === null) {
      body.held_for ??= null;
      body.held_until ??= null;
    }
    // reopened: the hold its close ended comes back as it was (its causes and date read as any hold's
    // do: one that has ended is owed a release), unless this set says otherwise
    // or the ticket was held or released since the close (its commit left main, say)
    const ups = logGet(id)?.updates ?? [];
    const heldSince = ups.slice(ups.findLastIndex((u) => u.done_elsewhere) + 1).some((u) => 'held' in u);
    const before = sub === 'set' && body.done_elsewhere === null && !('held' in body) && !heldSince ? doneElsewhereOf(logGet(id))?.held_before : null;
    if (before?.held) {
      Object.assign(body, { held: before.held, held_for: before.held_for ?? [], held_until: before.held_until ?? null });
      warn(`${id}: reopened, and held again as it was before it was closed: ${before.held}`);
    }
  }
  const line = appendLog({ ...body, type, id, op: sub === 'add' ? 'new' : 'set' }, by);
  if (by === 'supervisor') appendLog({ type: 'act', decision: citing(), class: sub === 'add' ? 'add-ticket' : 'replan-within-feature', what: `${sub === 'add' ? 'added' : 'changed'} ${type} ${id}${sub === 'set' ? ` (${Object.keys(body).join(', ')})` : ''}`, refs: [id], reversible: true }, 'supervisor');
  out(`${sub === 'add' ? 'added' : 'updated'} ${line.id}`);
}

// ===== 6. review records and the definition of done =====

