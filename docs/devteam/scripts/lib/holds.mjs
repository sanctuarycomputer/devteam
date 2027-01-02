/* imports start */
import fs from 'node:fs';
import path from 'node:path';
import { AUTO_START_FOR } from './hub/operator.mjs';
import { CHORES } from './state.mjs';
import { DAY } from './base.mjs';
import { FULL_SHA } from './base.mjs';
import { HOLD_RANK } from './panes.mjs';
import { LINE_MAX } from './log.mjs';
import { MAIN_LOG_FORMAT } from './repos.mjs';
import { NO_STAMP } from './log-sync.mjs';
import { RECENT_DAYS } from './reviews.mjs';
import { RECORDS_ONLY_FIX } from './panes.mjs';
import { RESERVED_LINKS } from './links.mjs';
import { SCHEMA } from './state.mjs';
import { STALE_STATES } from './graph.mjs';
import { STARTING_DIR } from './state.mjs';
import { UNSAFE_TEXT } from './links.mjs';
import { UPKEEP_MOVE_SKEW_MS } from './log.mjs';
import { UPKEEP_MOVE_STALE_HOURS } from './log.mjs';
import { actDecision } from './ticket-refile.mjs';
import { activeTickets } from './graph.mjs';
import { activeWorker } from './graph.mjs';
import { ancestorOf } from './base.mjs';
import { apartSince } from './graph.mjs';
import { appendLog } from './log-sync.mjs';
import { asList } from './state.mjs';
import { backgroundWork } from './panes.mjs';
import { byTime } from './log-sync.mjs';
import { capacityWait } from './acks.mjs';
import { capacityWords } from './acks.mjs';
import { causeWords } from './fleet.mjs';
import { citing } from './questions.mjs';
import { claimFit } from './graph.mjs';
import { claimPlaces } from './graph.mjs';
import { closures } from './graph.mjs';
import { commitDateOf } from './base.mjs';
import { componentsOf } from './graph.mjs';
import { countsAsWorker } from './graph.mjs';
import { coverageGap } from './reviews.mjs';
import { criticalPath } from './graph.mjs';
import { decisionFor } from './questions.mjs';
import { depCycles } from './next-moves.mjs';
import { depWait } from './dep-wait.mjs';
import { deriveStatus } from './panes.mjs';
import { detailNext } from './decide.mjs';
import { detailOutcome } from './decide.mjs';
import { detailOutcomes } from './decide.mjs';
import { die } from './base.mjs';
import { dieThrows } from './base.mjs';
import { doneElsewhereOf } from './graph.mjs';
import { doneElsewhereSha } from './graph.mjs';
import { drainActs } from './fleet.mjs';
import { draining } from './fleet.mjs';
import { dropLogCache } from './log-sync.mjs';
import { durableText } from './log-sync.mjs';
import { entryWrittenAt } from './graph.mjs';
import { factsRepo } from './repos.mjs';
import { features } from './graph.mjs';
import { filedOnAdd } from './ticket-refile.mjs';
import { finalsHold } from './reviews.mjs';
import { findCycle } from './graph.mjs';
import { fitNames } from './graph.mjs';
import { fixTicketOf } from './probes.mjs';
import { flagNum } from './state.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { followTicket } from './probes.mjs';
import { freedAt } from './graph.mjs';
import { gb } from './hub/operator.mjs';
import { git } from './base.mjs';
import { graphShape } from './graph-shape.mjs';
import { handWritten } from './ticket-refile.mjs';
import { handoffCommit } from './fleet.mjs';
import { handoffFor } from './fleet.mjs';
import { hasWild } from './graph.mjs';
import { heldByMap } from './questions.mjs';
import { heldSessionEnded } from './panes.mjs';
import { holdEnd } from './orient.mjs';
import { incidentList } from './probes.mjs';
import { incidentOfTicket } from './probes.mjs';
import { incidentSeverity } from './probes.mjs';
import { isActive } from './graph.mjs';
import { isDetailQ } from './decide.mjs';
import { isFollowUp } from './next-moves.mjs';
import { isHeld } from './graph.mjs';
import { isIncident } from './probes.mjs';
import { isObj } from './canvas-command.mjs';
import { isPlanFile } from './log.mjs';
import { isoOf } from './next-moves.mjs';
import { json } from './base.mjs';
import { judgeKey } from './graph.mjs';
import { judgements } from './graph.mjs';
import { kitAt } from './recover.mjs';
import { landedAt } from './graph.mjs';
import { landedSha } from './graph.mjs';
import { lastPhaseOf } from './fleet.mjs';
import { latestPerTrack } from './reviews.mjs';
import { levels } from './graph.mjs';
import { lineFits } from './log-sync.mjs';
import { linesOfWriter } from './graph.mjs';
import { listFlag } from './state.mjs';
import { liveDecision } from './probes.mjs';
import { liveLogDir } from './log.mjs';
import { loadSettings } from './settings.mjs';
import { logFileFor } from './log.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { logWriter } from './log.mjs';
import { machineRecords } from './recover.mjs';
import { machineRepoDir } from './recover.mjs';
import { mainRef } from './log.mjs';
import { mainSha } from './log.mjs';
import { mainShaAt } from './graph.mjs';
import { markedPane } from './log.mjs';
import { memo } from './graph.mjs';
import { mergeHoldWords } from './next-moves.mjs';
import { mergeHoldsNow } from './next-moves.mjs';
import { mergeLineStatus } from './next-moves.mjs';
import { mergeLines } from './next-moves.mjs';
import { mergeShaFor } from './repos.mjs';
import { moveLine } from './next-moves.mjs';
import { moveStartsOf } from './log.mjs';
import { nextMoves } from './next-moves.mjs';
import { nowIso } from './base.mjs';
import { openFits } from './graph.mjs';
import { out } from './base.mjs';
import { ownerLineOpen } from './recover.mjs';
import { parseMainLog } from './repos.mjs';
import { pathMatches } from './graph.mjs';
import { pidLive } from './hub/health-room.mjs';
import { planFeature } from './log.mjs';
import { planners } from './panes.mjs';
import { plural } from './questions.mjs';
import { positional } from './state.mjs';
import { prTexts } from './goals.mjs';
import { projectRel } from './state.mjs';
import { pushDeniedWords } from './fleet.mjs';
import { questionView } from './log-sync.mjs';
import { questions } from './log-sync.mjs';
import { readJson } from './base.mjs';
import { readLog } from './log-sync.mjs';
import { readText } from './base.mjs';
import { realPath } from './state.mjs';
import { recordsInHome } from './repos.mjs';
import { recordsInHomeId } from './repos.mjs';
import { recordsWorktreePath } from './sessions.mjs';
import { repo } from './repos.mjs';
import { repoOfTicket } from './repos.mjs';
import { repoOfTicketLink } from './repos.mjs';
import { repoReadable } from './repos.mjs';
import { resolveCommit } from './log-sync.mjs';
import { resolvePane } from './sessions.mjs';
import { resumedAt } from './graph.mjs';
import { revertedBy } from './graph.mjs';
import { reviewStats } from './reviews.mjs';
import { runDir } from './state.mjs';
import { runPath } from './state.mjs';
import { sendLine } from './sessions.mjs';
import { sessionOf } from './fleet.mjs';
import { sessionSuspended } from './accounts.mjs';
import { setDieThrows } from './base.mjs';
import { setNO_STAMP } from './log-sync.mjs';
import { settledByLanding } from './sessions.mjs';
import { sevScope } from './probes.mjs';
import { sh } from './base.mjs';
import { spawnSync } from 'node:child_process';
import { startsInFlight } from './hub/health-room.mjs';
import { stoppedLaunch } from './graph.mjs';
import { supervisorOnly } from './log.mjs';
import { supervisorWayOut } from './log.mjs';
import { threadSessionRows } from './responder.mjs';
import { threadSessionSlots } from './responder.mjs';
import { ticketBranchRef } from './repos.mjs';
import { ticketMainBranch } from './fleet.mjs';
import { ticketMoves } from './next-moves.mjs';
import { ticketRefile } from './ticket-refile.mjs';
import { ticketReviews } from './reviews.mjs';
import { ticketWait } from './acks.mjs';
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
import { withLock } from './log.mjs';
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
// When a ticket became ready: its first line, or its last dependency's merge (or close as done elsewhere).
export const readySince = (t) => Math.max(Date.parse(t.created_at) || 0, ...(t.depends_on ?? []).map((d) => freedAt(d) ?? 0));
// ready's order (graph-order), for anything that picks from the ready tickets: readyOrder (no priority
// last: every ready ticket is a running goal's, so that is one step below the worst priority among
// running goals, and a parked or drained goal's counts for nothing), then within one priority the
// older first (readySince), a tie-break only. Advisory: it decides which ready ticket starts first
// when slots are scarce, never refuses a start, and lifts nothing over time: the owner's priority
// decides. Rows of { id, kind, severity, priority }; ts the tickets.
export const readyOrderBy = (ts) => (a, b) => readyOrder(a, b) || readySince(ts.get(a.id)) - readySince(ts.get(b.id)) || a.id.localeCompare(b.id);
// The ready tickets that can start now, in ready's order (readyOrderBy): none a running ticket's
// touches overlap, none its component's cap holds back (as the ticket rows' T12 reads it,
// a-20261123-192551256-supervisor). pool.json and idle-capacity both read it, so they agree with ready.
export function startableNow(ready, activeIds, ts, settings) {
  const prio = effectivePriorities(ts);
  const sevOf = (t) => { const inc = t.kind === 'fix' ? incidentOfTicket(t.id) : null; return inc ? incidentSeverity(inc) : 0; };
  const full = (t) => componentsOf(t).some((c) => activeIds.filter((x) => componentsOf(ts.get(x)).includes(c)).length >= capOf(settings.max_active_per_component));
  return ready.filter((t) => !overlapsActive(t, activeIds, ts).length && !full(t) && !capacityWait(t.id)).map((t) => ({ id: t.id, kind: t.kind, severity: sevOf(t), priority: prio.get(t.id)?.priority, t })).sort(readyOrderBy(ts)).map((x) => x.t);
}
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
    sendLine({ to: s.name, kind: 'ruling', text: parkMessage(s, cause), from: 'supervisor', ticket: s.role === 'worker' ? s.id : null, kit: true });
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
    if (parkedNow && ['run', 'drain'].includes(mode) && !draining() && !capacityWait(s.name)) add('medium', 'parked-under-run', s.name, `parked, and its goal is ${holdWords(mode)} again`, `${s.role} ${s.id} --resume${mode === 'drain' ? ' (a draining goal finishes what it started)' : ''}`);
  }
  const ts = tickets();
  const providers = contractProviders(ts);
  for (const t of ts.values()) {
    if (!isActive(t) || landedSha(t.id) || ticketMode(t) !== 'run') continue;
    const blockers = goalHoldBlockers(t, ts, providers);
    if (blockers.length) add('medium', 'blocked-by-goal-hold', t.id, `waits on ${blockers.map((d) => `${d} (its goal is ${holdWords(ticketMode(ts.get(d)))})`).join(', ')}`, 'ask the owner whether to run the goal it waits on, or re-plan the dependency');
  }
  // A ticket held because its work is done elsewhere never merges, so every ticket that depends on it
  // waits for good (a hold is a valid wait, never stalled): close it with its evidence, and they go on
  let openClos;
  for (const t of ts.values()) {
    if (!isActive(t) || landedSha(t.id)) continue;
    // closed done elsewhere, and its commit has left main (a rewritten main): open again, so say so
    const gone = doneElsewhereOf(t);
    if (gone && factsRepo(t.id)) add('high', 'done-elsewhere-gone', t.id, `closed as done elsewhere at ${gone.commit.slice(0, 12)}, which is no longer on ${gone.repo === 'home' ? 'home' : repoOfTicketLink(t)}'s main: it reads as open again`, `close it again at the commit that has its work now (ticket done-elsewhere ${t.id} ${gone.repo === 'home' ? '--records-pr <n>' : '--commit <sha> | --pr <n>'} --reason "…"), or reopen it (ticket set ${t.id} --json '{"done_elsewhere": null}')`);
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
export function notSchedulable(t, { down = true } = {}) { // down: false looks past parked and ended, for what else stops it
  if (down && workerState(t.id)?.phase === 'parked') return 'parked';
  const b = ticketBranchRef(t.id);
  // only finals that still hold: a CHANGES, or finals a later change voided, leave it to its own move
  if (b && ticketReviews(t.id, { ref: b }).some((r) => r.stage === 'final') && finalsHold(t)) return 'in review';
  // ended since its last launch: down on purpose, so listed and never offered or auto-started. One whose
  // launch never ran (stoppedLaunch) is started as a new one. A hold or its goal's is said first (readyData)
  if (down && !isHeld(t) && ticketMode(t) === 'run' && workerState(t.id)?.phase && !stoppedLaunch(t.id) && heldSessionEnded(`worker:${t.id}`)) return 'ended';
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
// Which ticket provides each contract, for the tickets that consume it.
export function contractProviders(ts) {
  const providers = new Map();
  for (const t of ts.values()) for (const c of t.contracts?.provides ?? []) providers.set(c, t.id);
  return providers;
}
// What a ticket waits on in a goal that isn't running (parked, drained, let go): its open
// dependencies and the providers of the contracts it consumes. blocked-by-goal-hold names them.
export const goalHoldBlockers = (t, ts, providers = contractProviders(ts)) => [...(t.depends_on ?? []), ...(t.contracts?.consumes ?? []).map((c) => providers.get(c)).filter(Boolean)].filter((d) => ts.has(d) && !landedSha(d) && ticketMode(ts.get(d)) !== 'run');
// A ticket's open dependencies that can never merge: missing, or closed unmerged (superseded). Its
// move is fix-dependency (T9b).
export const brokenDeps = (t, ts) => (t.depends_on ?? []).filter((d) => !landedSha(d) && (!ts.get(d) || !isActive(ts.get(d))));
// The open graph's cycles (depCycles): each active, unmerged ticket's open dependencies that are open
// themselves. A cycle never moves; its least id's move is break-cycle.
export const openCycles = (ts) => depCycles(new Map([...ts.values()].filter((t) => isActive(t) && !landedSha(t.id)).map((t) => [t.id, (t.depends_on ?? []).filter((d) => !landedSha(d) && ts.get(d) && isActive(ts.get(d)))])));
// The plan-ahead tickets worth a worker now, for the findings that offer work (idle-capacity,
// fleet-idle): ready --plan-ahead's rows less one an open owner question names (heldByMap: held as
// fleet-idle counts it) and one whose line can't reach a build: a dependency in a goal that isn't
// running (blocked-by-goal-hold's), a broken one (fix-dependency's) or a cycle (break-cycle's). A
// spec and plan written behind those would wait for good, or be planned against work that changes.
// Those whose open dependencies are all begun (a worker on them now or before) come first, so the
// plan lands near its build; then ready's order.
export function planAheadStarts(ts = tickets(), H = heldByMap()) {
  const providers = contractProviders(ts);
  const cyc = openCycles(ts);
  const begun = (d) => { const p = workerState(d)?.phase; return !!p && !(p === 'starting' && stoppedLaunch(d)); };
  const rows = readyData({ planAhead: true }).rows.filter((r) => {
    const t = ts.get(r.id);
    return r.mode === 'plan-ahead' && !H.has(r.id) && !cyc.has(r.id) && !(t.depends_on ?? []).some((d) => cyc.has(d)) && !brokenDeps(t, ts).length && !goalHoldBlockers(t, ts, providers).length;
  });
  const waitsOnUnbegun = (r) => (ts.get(r.id).depends_on ?? []).some((d) => !landedSha(d) && !begun(d));
  // a stable sort keeps ready's order within each group
  return rows.map((r) => ({ r, late: waitsOnUnbegun(r) ? 1 : 0 })).sort((a, b) => a.late - b.late).map((x) => x.r);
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
      rows.push({ id: t.id, component: t.component, ...(t.components ? { components: t.components } : {}), kind: t.kind, size: t.size, risk: t.risk, mode: depsMerged ? 'build' : 'plan-ahead', priority: e?.priority ?? null, ...(blocks ? { blocks } : {}), ...(inc ? { incident: inc.id, severity: incidentSeverity(inc) } : {}) });
    }
  }
  // a ticket a higher-priority goal waits on takes that goal's place
  rows.sort(readyOrderBy(ts));
  const s = loadSettings();
  const { starting, active } = workersActive(ts);
  const perComponent = {};
  for (const id of active) for (const c of componentsOf(ts.get(id))) perComponent[c] = (perComponent[c] ?? 0) + 1;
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
// The tickets a merge of id just made ready to build: ready's build rows (readyData, so held, parked,
// goal-held and running tickets are left out as ready leaves them) that depend on id. merge names them
// with their start command, so the supervisor starts them at once instead of at its next ready read.
// First the workers that planned ahead and may build by now: running (data.active, not still starting), every
// dependency landed, not superseded, their goal not parked or let go, not building (their last working phase since they last
// parked is spec or plan, if any). Of those: the ones it was the last dependency of; the ones begun before their
// own last dependency landed whose files it touches, as one may have been told to wait for it; and any such one
// that a line here tells another to wait for. Nothing else tells such a worker its wait is over.
// overlaps_active, as a ready row has it, but only the workers building on its files, or free to and before it
// in line. The line is the first freed first, then by id; one superseded isn't in it, as it won't build, and one
// still planning ahead isn't in it yet, and waits
// for this one instead. So no two wait on each other in one merge's lines. One waited for whose goal is parked,
// or whose resume is still setting up, gets no line.
export function freedBy(id, data = readyData()) {
  const { ts } = data;
  const active = data.active ?? [];
  const on = (x) => (ts.get(x)?.depends_on ?? []).includes(id);
  const landed = (x) => (ts.get(x)?.depends_on ?? []).every((d) => landedSha(d));
  const BUILT = ['contract', 'build', 'verify', 'final-review', 'merging'];
  const phases = (x) => linesOfWriter(x).filter((l) => l.type === 'phase').sort((a, b) => a.at.localeCompare(b.at));
  const built = (x) => { const all = phases(x); return BUILT.includes(all.slice(all.findLastIndex((p) => p.to === 'parked' || p.to === 'done') + 1).findLast((p) => ['spec', 'plan', ...BUILT].includes(p.to))?.to); };
  // when its last dependency landed; 0 with none
  const freeAt = (x) => Math.max(0, ...(ts.get(x)?.depends_on ?? []).map((d) => freedAt(d) ?? 0));
  const before = (y, x) => (freeAt(y) - freeAt(x) || y.localeCompare(x)) < 0;
  const touching = (x, ids) => overlapsActive(ts.get(x), ids, ts);
  const free = active.filter((x) => !data.starting.includes(x) && isActive(ts.get(x)) && landed(x) && ['run', 'drain'].includes(ticketMode(ts.get(x))) && !built(x));
  const ahead = free.filter((x) => Date.parse(phases(x)[0]?.at) < freeAt(x));
  const planned = [
    ...free.filter(on).map((x) => ({ id: x, by: 'dependency' })),
    ...ahead.filter((x) => !on(x) && touching(x, [id]).length).map((x) => ({ id: x, by: 'files' })),
  ];
  // planned grows as it is walked: the one waited for may wait too
  for (const r of planned) {
    const hits = touching(r.id, active).filter((y) => built(y) || (isActive(ts.get(y)) && landed(y) && before(y, r.id)));
    Object.assign(r, { mode: 'planned-ahead', on: id }, hits.length ? { overlaps_active: hits } : {});
    for (const y of hits) if (ahead.includes(y) && !planned.some((p) => p.id === y)) planned.push({ id: y, by: 'line', first: r.id });
  }
  return [...planned, ...data.rows.filter((r) => r.mode === 'build' && on(r.id))];
}
// merge's lines for them: one per ticket, its start command, and the running ticket it waits for when
// its touches overlap one (overlaps_active, as ready says it)
export const freedLines = (rows) => rows.map((r) => {
  const wait = r.overlaps_active?.join(', ');
  if (r.mode === 'planned-ahead') {
    const why = { dependency: `${r.on} has merged, your last dependency`, files: `${r.on} has merged, which touched files you touch`, line: `${r.first} waits for you on the files you share` }[r.by];
    return `${wait ? `free to build once ${wait} merges or lets go of its files (their touches overlap)` : 'now free to build'}: ${r.id}, which planned ahead (tell it: send ${r.id} "${why}: build once your plan is approved${wait ? ` and ${wait} has merged or let go of its files` : ''}" --kind ruling)`;
  }
  return `now ready: ${r.id} (start it: worker ${r.id}${wait ? `, once ${wait} merges: their touches overlap` : ''})`;
});
export function cmdReady() {
  const ts = tickets();
  const { rows, held, waiting, active, starting, perComponent, sessions, settings: s } = readyData({ planAhead: !!flags['plan-ahead'] });
  // both caps read the same way: a positive number is a cap, anything else (null, 0) is none
  const roomOf = (id) => { const w = capacityWait(id); return w ? `  (${capacityWords(w)})` : ''; };
  const capped = (r) => componentsOf(r).some((c) => (perComponent[c] ?? 0) >= capOf(s.max_active_per_component));
  if (flags.json) return json({ ready: rows, held, waiting, active, starting, thread_sessions: sessions, active_per_component: perComponent, caps: { max_active_tickets: s.max_active_tickets, max_active_per_component: s.max_active_per_component, incident_slots: s.incident_slots } });
  out(`active workers: ${active.length + sessions}/${capWords(s.max_active_tickets)}${sessions ? ` (${plural(sessions, 'live thread session')} among them)` : ''}${s.incident_slots && incidentList().some((p) => p.status !== 'resolved') ? ` (+${s.incident_slots} for fix tickets)` : ''}`);
  for (const id of starting) out(`starting   ${id}  (its worker is setting up${startsInFlight().some((f) => f.id === id && f.by === AUTO_START_FOR) ? `, started by the kit's auto-start` : ''}: it counts as running)`);
  for (const r of rows.filter((x) => x.incident)) out(`fix first  ${r.id}  (incident ${r.incident}, severity ${r.severity})`);
  for (const h of held) { const hf = ts.get(h.id).held_for; const hu = ts.get(h.id).held_until; out(`held       ${h.id}  (${h.held}${Array.isArray(hf) && hf.length ? `; for ${hf.join(', ')}` : ''}${hu ? `, until ${hu}` : ''})`); }
  for (const w of waiting) out(`${w.why.padEnd(10)} ${w.id}  (no new worker: ${w.why === 'parked' ? 'resume it with `worker <id> --resume` when its ruling and its goal allow' : w.why.startsWith('goal ') ? 'its goal is on hold (goal hold)' : w.why === 'unowned files' ? 'main has files no component line owns; a chore PR that extends a line clears it (components check)' : w.why === 'repo unreachable' ? 'its repo has no checkout here, or the wrong one (links; link-unreachable)' : w.why === 'ended' ? 'its worker was ended; `worker <id>` starts it again when it is wanted' : 'merge or answer its review'})${roomOf(w.id)}`);
  if (!rows.length) return out('nothing ready');
  for (const r of rows) out(`${r.mode.padEnd(10)} ${r.id}  (${r.kind}, ${r.size}, ${r.risk})${r.blocks ? `  (blocks p${r.blocks.priority})` : ''}${r.overlaps_active ? `  (touches overlap ${r.overlaps_active.join(', ')}: start it once that merges)` : ''}${capped(r) ? '  (component at cap)' : ''}${roomOf(r.id)}`);
}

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
// What each open ticket that isn't building waits on (wait-class@1, test/contracts/wait-class.md): a
// list of { class, kind, ref, clear, since, words } plus inverted and paused on an order-edge. From
// structured fields only: depends_on, depends_why, superseded_by, touches and feature; landings; goal
// priority, mode and hold updates; the hold, its causes (holdEnd) and its line's writer; the open
// questions' ticket and blocks; phase lines (activeWorker). Never a reason, a question's words, an
// act's text (but that a session was launched or ended, activeWorker) or tmux: it calls none of heldByMap, planners, questions, holdView, countsAsWorker,
// stoppedLaunch or readyData. ctx is made once per read: { ts, why: edgeWhy(ts), qs: open questions }.
// Returns null for a ticket it doesn't list (superseded, landed, building).
// Who placed a hold a reopen put back (kit-1691): ticket set {"done_elsewhere": null} writes the hold
// the close ended as the supervisor's line, so that line's writer is the writer of the hold before the
// close (the last update setting held before it, itself perhaps an earlier reopen's, else the ticket's
// first line). null for any other line, and for a reopen that sets a hold other than the one its close kept.
export function restoredHoldBy(t, u) {
  if (!u || !('done_elsewhere' in u) || u.done_elsewhere !== null) return null;
  const ups = t.updates ?? [];
  const closed = ups.slice(0, ups.indexOf(u)).findLastIndex((x) => x.done_elsewhere && typeof x.done_elsewhere === 'object');
  if (closed < 0) return null;
  const kept = ups[closed].done_elsewhere.held_before;
  // no causes is null in the close and [] in the reopen
  const same = (a, b) => JSON.stringify(Array.isArray(a) && !a.length ? null : a ?? null) === JSON.stringify(Array.isArray(b) && !b.length ? null : b ?? null);
  if (!kept || kept.held !== u.held || !same(kept.held_for, u.held_for) || !same(kept.held_until, u.held_until)) return null;
  const was = ups.slice(0, closed).filter((x) => typeof x.held === 'string' && x.held.trim()).at(-1);
  return was ? restoredHoldBy(t, was) ?? was.by : t.created_by;
}
export function waitsOf(t, ctx) {
  const { ts, why, qs } = ctx;
  const BUILT = ['contract', 'build', 'verify', 'final-review', 'merging'];
  const iso = (x) => (x == null || x === '' ? null : isoOf(typeof x === 'number' ? x : Date.parse(x)));
  const later = (...xs) => xs.filter(Boolean).map(iso).sort().at(-1) ?? null;
  // each ticket's lines in time order, indexed once per read (ctx), not filtered per edge
  ctx.ticketLines ??= (() => { const m = new Map(); for (const l of readLog().lines) if (l.type === 'ticket') (m.get(l.id) ?? m.set(l.id, []).get(l.id)).push(l); for (const v of m.values()) v.sort((a, b) => String(a.at).localeCompare(String(b.at))); return m; })();
  const ticketLines = (id) => ctx.ticketLines.get(id) ?? [];
  // the line that added the edge from -> to: the first naming it since the last that didn't
  const edgeAt = (from, to) => {
    let at = null;
    for (const l of ticketLines(from)) if (Array.isArray(l.depends_on)) at = l.depends_on.includes(to) ? (at ?? l.at) : null;
    return iso(at ?? ts.get(from)?.created_at);
  };
  const phasesOf = (id) => linesOfWriter(id).filter((l) => l.type === 'phase').sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const lastStart = (id) => phasesOf(id).filter((p) => p.to === 'starting').at(-1) ?? null;
  const depsLanded = (x) => (x.depends_on ?? []).every((d) => landedSha(d));
  // building: a live worker (by phase lines) whose dependencies have landed, or that is past plan
  const building = (x) => {
    if (!activeWorker(x.id)) return false;
    if (depsLanded(x)) return true;
    const s = lastStart(x.id);
    return phasesOf(x.id).some((p) => (!s || p.at >= s.at) && BUILT.includes(p.to));
  };
  if (!isActive(t) || landedSha(t.id) || building(t)) return null;
  const waits = [];
  const addWait = (cls, kind, ref, clear, since, words, flags = {}) => waits.push({ class: cls, kind, ref, clear, since: since ?? null, words, ...flags });
  // the artificial kinds that claim-fit@1 brought: never null, and never before its goal last began to run
  const made = iso(t.created_at), resumed = resumedAt(t), since3 = (x) => later(x ?? made, resumed);
  const rowsOf = (x) => openFits().get(x.id) ?? [];
  const wideIn = (x) => new Set(rowsOf(x).filter((r) => r.state === 'wide').map((r) => r.entry));
  // the overlapping entries of t and another ticket: [[mine, theirs]…]
  const pairsWith = (x, mine = t.touches ?? [], theirs = x.touches ?? []) => { const rn = repoOfTicketLink(t); return repoOfTicketLink(x) !== rn ? [] : mine.flatMap((a) => theirs.filter((b) => touchesOverlap(a, b, rn)).map((b) => [a, b])); };
  // when a wait made only by whole-folder claims began: once the first of them was written; null when it isn't one
  const wideOnly = (x, pairs) => {
    const a = wideIn(t), b = wideIn(x);
    if (!pairs.length || !pairs.every(([m, y]) => a.has(m) || b.has(y))) return null;
    const names = [...new Set(pairs.flatMap(([m, y]) => [...(a.has(m) ? [m] : []), ...(b.has(y) ? [y] : [])]))].sort();
    return { names, at: pairs.map(([m, y]) => [a.has(m) ? entryWrittenAt(t, m) : null, b.has(y) ? entryWrittenAt(x, y) : null].filter(Boolean).sort()[0]).sort()[0] };
  };
  const landedAt = (ids) => later(...ids.filter((d) => landedSha(d)).map((d) => freedAt(d)));
  // 1. the goal's hold
  const mode = ticketMode(t);
  if (mode !== 'run') {
    const g = ticketGoals(t).find((x) => goalMode(x) === mode);
    const since = !g ? null : mode === 'let-go' ? (g.updates ?? []).filter((u) => u.status === 'abandoned').at(-1)?.at : (g.updates ?? []).filter((u) => u.hold !== undefined).at(-1)?.at;
    addWait('real', 'hold', g ? `goal:${g.id}` : 'fleet', null, iso(since), g ? `its goal is ${mode === 'let-go' ? 'let go' : `on ${mode}`}: it starts when the goal runs again` : `the fleet is on ${mode}`);
  }
  // 2. its own hold (a name of its own: unattended-high.test reads the first `if (isHeld(t)) {` as T2b's)
  const ownHold = isHeld(t);
  if (ownHold) {
    const u = (t.updates ?? []).filter((x) => typeof x.held === 'string' && x.held.trim()).at(-1);
    // the line that set it: the last update setting it, else the ticket's first line (made held)
    const line = u ? { by: restoredHoldBy(t, u) ?? u.by, at: u.at } : (t.updates ?? []).some((x) => 'held' in x) ? null : { by: t.created_by, at: t.created_at };
    const causes = Array.isArray(t.held_for) ? t.held_for : [];
    // a question's or a chore's end is never read here: holdEnd would read questions() or act text
    const unread = causes.some((c) => /^q-/.test(String(c)) || /^chore:/.test(String(c)));
    const end = line && writerClass(line.by) === 'supervisor' && causes.length && !unread ? holdEnd(causes, t.held_until ?? null, line.at) : null;
    if (end?.move === 'release' && end.done) addWait('artificial', 'resolved-hold', t.id, 'kit', iso(end.since), `its hold's causes are all done (${causes.join(', ')}): the kit releases it`);
    else addWait('real', 'hold', t.id, null, iso(line?.at), `held by the ${line ? writerClass(line.by) : 'log'}${causes.length ? ` for ${causes.join(', ')}` : ''}`);
  }
  // 3. its repo: no new ticket starts while main has a gap in its component lines (the start gate, fleet.mjs)
  const home = repoOfTicketLink(t);
  if (!phasesOf(t.id).length && repoReadable(home) && coverageGap(home, repo(home))) addWait('real', 'repo', `repo:${home}`, null, null, `${home}'s main has a gap in its component lines (components check names it): no new ticket starts there until a chore fixes it`);
  // 4. its own claims that don't fit main
  for (const r of rowsOf(t)) {
    if (r.state === 'wide') addWait('artificial', 'wide-claim', t.id, 'supervisor', since3(entryWrittenAt(t, r.entry)), `claims the whole of ${r.entry}: the supervisor narrows it or judges it right`, { entry: r.entry });
    else if (STALE_STATES.includes(r.state)) addWait('artificial', 'stale-path', t.id, r.certain ? 'kit' : 'supervisor', since3(iso(r.since)), `its claim ${r.entry} no longer fits main (${r.state}${r.certain ? `, now ${r.to[0]}` : ''}): ${r.certain ? 'the kit rewrites it' : 'the supervisor rules on it'}`, { entry: r.entry, state: r.state });
  }
  // 5. its dependencies
  const deps = t.depends_on ?? [];
  const realDeps = [];
  const myPrio = (x) => { const own = ownPriority(x); if (own) return own.priority; const ps = ticketGoals(x).map((g) => g.priority).filter((p) => typeof p === 'number'); return ps.length ? Math.min(...ps) : null; };
  for (const d of deps) {
    if (landedSha(d)) continue;
    const dt = ts.get(d);
    const edge = edgeAt(t.id, d);
    const since = later(edge, landedAt(deps.filter((x) => x !== d)));
    if (!dt) { addWait('artificial', 'missing-edge', d, 'supervisor', edge, `waits on ${d}, which is not in the log: the supervisor fixes the dependency`); continue; }
    if (!isActive(dt)) {
      const sup = (dt.updates ?? []).filter((u) => u.superseded_by).at(-1)?.at;
      addWait('artificial', 'superseded-edge', d, 'supervisor', later(edge, sup), `waits on ${d}, superseded by ${dt.superseded_by}: the supervisor fixes the dependency`);
      continue;
    }
    const w = why(t.id, d);
    const hasWhy = typeof t.depends_why?.[d] === 'string' && t.depends_why[d].trim() !== '';
    if (w.class !== 'real' && !hasWhy && repoOfTicketLink(dt) === repoOfTicketLink(t)) {
      const held = building(dt) || (ctx.claimed ??= new Set(claimsNow().map((c) => c.ticket))).has(d);
      const pairs = pairsWith(dt, claimPlaces(t, false), claimPlaces(dt, held));
      if (pairs.length && dt.feature !== t.feature) {
        const a = myPrio(t), b = myPrio(dt);
        const flags = { ...(a !== null && b !== null && b - a >= 3 ? { inverted: true } : {}), ...(ticketMode(dt) !== 'run' ? { paused: true } : {}) };
        const wide = wideOnly(dt, pairs);
        const files = w.files.length ? w.files : [...new Set(pairs.map(([m, y]) => trimSlash(touchPath(hasWild(touchPath(m)) ? y : m))))].sort();
        if (wide) addWait('artificial', 'wide-claim', d, 'supervisor', since3(later(wide.at, since)), `waits on ${d} only because of a whole-folder claim (${wide.names.join(', ')}): the supervisor narrows it`, flags);
        else addWait('artificial', 'order-edge', d, 'supervisor', since, `waits on ${d} only to keep their files apart (${files.join(', ')}): the supervisor rules on it`, flags);
        continue;
      }
      // git couldn't say for one of them, or some of what is being built is where no row says: nothing says they share none
      const apart = pairs.length || [...rowsOf(t), ...rowsOf(dt)].some((r) => r.warning) || (held && rowsOf(dt).some((r) => r.unsure)) ? null : apartSince(t, dt, edge, held);
      if (apart) {
        const by = ticketLines(t.id).find((l) => iso(l.at) === edge && (l.depends_on ?? []).includes(d))?.by ?? t.created_by;
        addWait('artificial', 'stale-edge', d, 'supervisor', since3(later(apart, since)), `waits on ${d} for files they no longer share: the supervisor drops it or says why it is real`, dt.feature === t.feature && writerClass(by) === 'planner' ? { planned: true } : {});
        continue;
      }
    }
    realDeps.push(d);
    addWait('real', 'dependency', d, null, since, `waits for ${d} to merge`);
  }
  // 6. the owner
  const seen = new Set();
  for (const id of [t.id, ...realDeps]) {
    for (const q of qs) {
      if (seen.has(q.id) || !(q.ticket === id || (Array.isArray(q.blocks) && q.blocks.includes(id)))) continue;
      seen.add(q.id);
      addWait('real', 'owner', q.id, null, iso(q.created_at), id === t.id ? `waits on your answer to ${q.id}` : `${id}, which it waits on, waits on your answer to ${q.id}`);
    }
  }
  // 7. parts, before claims: only once every dependency has landed
  if (depsLanded(t)) {
    const ready = later(t.created_at, landedAt(deps));
    for (const a of ts.values()) {
      if (a.id === t.id || !activeWorker(a.id) || landedSha(a.id)) continue;
      if (!pairsWith(a).length) continue;
      const since = later(lastStart(a.id)?.at, ready);
      const wide = building(a) && !rowsOf(a).some((r) => r.unsure) ? wideOnly(a, pairsWith(a, claimPlaces(t, false), claimPlaces(a, true))) : null;
      if (wide) addWait('artificial', 'wide-claim', a.id, 'supervisor', since3(later(wide.at, since)), `waits for ${a.id} only because of a whole-folder claim (${wide.names.join(', ')}): the supervisor narrows it`);
      else if (building(a)) addWait('real', 'claim', a.id, null, since, `waits for ${a.id}, building on the same files, to merge`);
      else addWait('artificial', 'footprint-guess', a.id, 'kit', since, `waits on ${a.id}, which only plans on the same files: claims (kit-1688) end this wait`);
    }
  }
  return waits;
}
// Who holds which parts while they are built (claims@1, test/contracts/claims.md), from structured lines
// only: claim and stack lines, phase lines, landings, an act's refs, a launch's start marker. Never an
// act's words (but that a session was launched or ended, activeWorker), never tmux. Every live claim, oldest first: { id, ticket, repo, parts, at, explicit },
// parts being the ticket's touches as they are now. One with explicit false has no line (id null): a
// worker building since before claims. With against, a ticket (its touches as asked for), only the claims
// in its way: other tickets' in its repo that overlap it, each with overlap, the asker's parts it holds;
// a stacked ticket and its base are never in each other's way, and a claim over another's (takeClaim's
// over), no holder until its launch's act names it, is in the way from the start while that launch lives.
export function claimsNow({ against = null } = {}) {
  const ts = tickets();
  const lines = logObjects('claim');
  const ended = new Set(lines.filter((l) => l.event === 'end').map((l) => l.of));
  const named = new Set(logObjects('act').flatMap((a) => a.refs ?? []));
  const order = (a, b) => a.at.localeCompare(b.at) || String(a.id).localeCompare(String(b.id));
  // a launch killed half way: its marker (run/starting/<name>.<pid>, a .json file) gone, or its process
  const launching = (marker) => { try { const j = JSON.parse(readText(path.join(STARTING_DIR, `${path.basename(marker)}.json`))); return pidLive(j.pid, j.start); } catch { return false; } };
  // the stack line that stands: the pair's last is a new one, and the base is still a dependency
  const stacked = (t, base) => (t.depends_on ?? []).includes(base) && logObjects('stack').filter((l) => l.ticket === t.id && l.base === base).sort(byTime).at(-1)?.event === 'new';
  const overlap = (t, c) => (c.ticket === t.id || c.repo !== repoOfTicketLink(t) || stacked(t, c.ticket) || stacked(ts.get(c.ticket), t.id) ? [] : (t.touches ?? []).filter((g) => c.parts.some((h) => touchesOverlap(g, h, c.repo))));
  const claim = (t, o) => ({ id: null, ticket: t.id, repo: repoOfTicketLink(t), parts: t.touches ?? [], ...o });
  const live = [], marked = new Set();
  for (const l of lines) {
    const t = ts.get(l.ticket);
    if (l.event !== 'new' || ended.has(l.id) || !t) continue;
    // the backstops, for a claim nothing ended
    if (landedSha(t.id) || (!isActive(t) && !activeWorker(t.id))) continue;
    if (l.marker && !named.has(l.id) && !launching(l.marker)) continue;
    live.push(claim(t, { id: l.id, at: l.created_at, explicit: true }));
    if (l.marker) marked.add(l.id);
  }
  live.sort(order);
  // a broken lock left two over one part: the later is out, unless an act names it (a launch that went on)
  const held = [], out = [];
  for (const c of live) (named.has(c.id) || !held.some((h) => overlap(ts.get(c.ticket), h).length) ? held : out).push(c);
  // a worker past its plan with no claim line at all, an end included. Its run starts at its last parked or
  // done: a relaunch or a resume logs starting and gives nothing back (final-1 F1)
  const BUILT = ['contract', 'build', 'verify', 'final-review', 'merging'];
  const lined = new Set(lines.map((l) => l.ticket));
  for (const t of ts.values()) {
    if (lined.has(t.id) || !activeWorker(t.id) || !(t.depends_on ?? []).every((d) => landedSha(d))) continue;
    const phases = linesOfWriter(t.id).filter((l) => l.type === 'phase').sort((a, b) => a.at.localeCompare(b.at));
    const run = phases.slice(phases.map((p) => p.to).findLastIndex((to) => to === 'parked' || to === 'done') + 1);
    const built = run.find((p) => BUILT.includes(p.to));
    if (built && [...BUILT, 'awaiting-word', 'blocked', 'starting'].includes(run.at(-1).to)) held.push(claim(t, { at: built.at, explicit: false }));
  }
  if (against) held.push(...out.filter((c) => marked.has(c.id)));
  held.sort(order);
  return against ? held.map((c) => ({ ...c, overlap: overlap(against, c) })).filter((c) => c.overlap.length) : held;
}
// The only writer of a new claim. { claim, taken }: the ticket's live claim, and whether this call wrote
// it (an implicit one too: explicit false, id null, still no line); or { holder, parts } when another
// ticket's live claim has parts of it, nothing held. Under one lock every taker shares, on a log read
// fresh, then read again once written: past a broken lock the earlier claim (by at, then id) stands and
// the later ends itself. marker: the launch's start marker, when a
// launch takes it (claimsNow ends the claim with the launch, until an act names it). over: take the parts
// though others hold them (worker --over-claim), never ended as lost, with over in what comes back, each
// { holder, parts } it went over; it needs a marker. It dies, with the lock let go, on a ticket that isn't
// open, one with no touches, or a lock held past its wait.
export function takeClaim(id, { marker = null, over = false } = {}) {
  fs.mkdirSync(runDir, { recursive: true });
  const was = dieThrows;
  let r;
  setDieThrows((true)); // a die in here throws until the lock is let go, then is said
  try {
    r = withLock(runPath('claims'), () => {
      const mine = (not = '') => claimsNow().find((c) => c.ticket === id && c.id !== not);
      const refusal = (c) => ({ holder: c.ticket, parts: c.overlap });
      dropLogCache();
      const t = tickets().get(id);
      const had = mine();
      if (had) return { claim: had, taken: false };
      if (!t || !isActive(t) || landedSha(id)) die(`${id} is not an open ticket, so it takes no parts`);
      if (!t.touches?.length) die(`${id} names no touches, so it has no parts to take`);
      if (over && !marker) die(`${id} takes parts over another's claim only from a launch, with its start marker`);
      const inWay = claimsNow({ against: t });
      if (inWay.length && !over) return refusal(inWay[0]);
      const l = appendLog({ type: 'claim', event: 'new', ticket: id, parts: t.touches, ...(marker ? { marker } : {}) });
      const claim = { id: l.id, ticket: id, repo: repoOfTicketLink(t), parts: t.touches, at: l.at, explicit: true };
      if (over) return { claim, taken: true, over: inWay.map(refusal) };
      // read again: appendLog let the fold it was made from go
      const earlier = (c) => c?.explicit && (c.at < l.at || (c.at === l.at && c.id < l.id));
      const own = mine(l.id);
      const rival = claimsNow({ against: tickets().get(id) }).find(earlier);
      if (earlier(own) || rival) {
        appendLog({ type: 'claim', event: 'end', ticket: id, of: l.id, cause: 'lost-race' });
        return rival ? refusal(rival) : { claim: own, taken: false };
      }
      return { claim, taken: true };
    }, { staleMs: 120000, waitMs: 150000 });
  } catch (e) { r = { no: /^timed out waiting for /.test(e.message) ? `claims are busy, so ${id} took none: try again (${e.message})` : e.message }; } finally { setDieThrows((was)); }
  if (r.no) die(r.no);
  return r;
}
// Give a claim back: one end line naming the claim line it ends (of), and no other claim's end. Nothing
// (null) when that line isn't this ticket's or already has an end; one a backstop reads ended still gets
// its line, so the log says why. of null ends an implicit claim, which has no line to name.
export function endClaim(id, cause, of = null) {
  dropLogCache();
  const lines = logObjects('claim').filter((l) => l.ticket === id);
  const there = of ? lines.some((l) => l.id === of && l.event === 'new') && !lines.some((l) => l.of === of) : claimsNow().some((c) => c.ticket === id && !c.explicit);
  return there ? appendLog({ type: 'claim', event: 'end', ticket: id, ...(of ? { of } : {}), cause }) : null;
}
// An artificial wait counts once it has lasted this long from its since (kit-1685): a resolved hold
// has a few ticks to be released, and ordinary work reads 0 while the supervisor and the kit keep up.
export const ARTIFICIAL_GRACE_HOURS = 6;
// past: the tickets that wait artificially (every wait artificial, wait-class@1) with at least one wait past
// the grace, oldest first: [{ id, kinds, waits, since }], kinds and waits being those past it. behind: how many
// (ticket, kind) artificial waits past the grace sit behind a real one, so aren't in past. withheld: how many
// tickets' own claims don't fit main. What the
// findings (collectMetrics) and the count (waits --artificial --count) both read, so they agree.
export function artificialPast(now = Date.now()) {
  let behind = 0, withheld = 0;
  const pastGrace = (w) => w.class === 'artificial' && now - Date.parse(w.since) >= ARTIFICIAL_GRACE_HOURS * 3600000;
  const kindsOf = (ws) => [...new Set(ws.map((w) => w.kind))].sort();
  const ts = tickets();
  const ctx = { ts, why: edgeWhy(ts), qs: logObjects('question').filter((q) => (q.status ?? 'open') === 'open' && !q.detail) };
  const rows = [];
  for (const t of ts.values()) {
    const all = waitsOf(t, ctx) ?? [];
    if (all.some((w) => w.kind === 'stale-path' || (w.kind === 'wide-claim' && w.ref === t.id))) withheld++;
    const waits = all.filter(pastGrace).sort((a, b) => a.since.localeCompare(b.since));
    if (!waits.length) continue;
    if (all.some((w) => w.class === 'real')) behind += kindsOf(waits).length;
    else rows.push({ id: t.id, kinds: kindsOf(waits), waits, since: waits[0].since });
  }
  const past = rows.sort((a, b) => a.since.localeCompare(b.since) || a.id.localeCompare(b.id));
  return { past, behind, withheld };
}
// waits --artificial --count --box: the sum of every fleet's own count on this machine, each asked of its
// own kit (which may be older), read-only, with none of this session's DEVTEAM_* or pane, nor the GIT_* a
// hook sets, which would have every kit read this repo. The fleets are the projects in machineRepoDir.
// One that can't be counted is named and there is no number, so the measure never reads low while a
// fleet is unmeasured.
export function boxWaitCount(days) {
  const strays = new Set(machineRecords().strays.map((x) => x.file));
  const problems = [];
  const roots = new Set();
  let files = [];
  try { files = fs.readdirSync(machineRepoDir()).filter((f) => f.endsWith('.json') && !strays.has(f)).sort(); } catch {}
  for (const f of files) {
    let root = null;
    try { root = readJson(path.join(machineRepoDir(), f)).root; } catch {}
    if (typeof root === 'string' && path.isAbsolute(root)) roots.add(realPath(root));
    else problems.push(`${path.join(machineRepoDir(), f)}: names no project`);
  }
  if (!files.length) die(`no count: ${machineRepoDir()} lists no project`);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && !k.startsWith('GIT_') && k !== 'TMUX_PANE'));
  // a fleet's limit, long enough for a kit whose caches are cold; all of them together stay under the 15
  // minutes a goal's check gets (runMeasureCheck), so a run of hung fleets is still named
  const each = Number(process.env.DEVTEAM_WAITS_BOX_TIMEOUT_MS) || 300000;
  const end = Date.now() + Math.floor(each * 2.8);
  let sum = 0;
  for (const root of [...roots].sort()) {
    const timeout = Math.min(each, end - Date.now());
    if (timeout <= 0) { problems.push(`${root}: not asked, the time for them all was up`); continue; }
    if (!fs.existsSync(kitAt(root))) { problems.push(`${root}: ${fs.existsSync(root) ? `has no kit at ${path.relative(root, kitAt(root))}` : 'the folder is gone'}`); continue; }
    const r = spawnSync(process.execPath, [kitAt(root), 'waits', '--artificial', '--count', '--days', String(days)], { cwd: root, env, encoding: 'utf8', timeout, killSignal: 'SIGKILL', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
    const last = (r.stdout ?? '').trim().split('\n').pop().trim();
    if (r.error) problems.push(`${root}: ${r.error.code === 'ETIMEDOUT' ? `its kit didn't answer in ${Math.ceil(timeout / 1000)} s; if its caches are cold, run waits there once` : r.error.message}`);
    else if (r.status !== 0) {
      // the line that says why: the kit's own, or a crash's error, not the source line node prints above it
      const said = (r.stderr ?? '').trim().split('\n');
      problems.push(`${root}: its kit failed (${r.signal ?? `exit ${r.status}`}): ${(said.find((l) => /^(devteam:|\w*Error\b)/.test(l)) ?? said[0]).slice(0, 200)}`);
    }
    else if (!/^\d+$/.test(last) || !Number.isSafeInteger(Number(last))) problems.push(`${root}: its kit printed no count; sync it to a kit that has waits --artificial --count`);
    else sum += Number(last);
  }
  if (problems.length) die(`no count: ${problems.length} of the projects in ${machineRepoDir()} can't be counted\n${problems.map((p) => `  ${p}`).join('\n')}`);
  return sum;
}
// waits [<id>] [--artificial] [--json]: every open ticket's waits (waitsOf, wait-class@1), or only the
// tickets that wait artificially. waits --artificial --count [--days n] [--box]: the number of distinct
// (ticket, kind) artificial waits past the grace, open now or observed in the last n days (the
// artificial-wait observations observe-metrics writes once a day). Read-only.
export function cmdWaits() {
  for (const k of ['artificial', 'count', 'box']) if (flags[k] !== undefined && flags[k] !== true) die(`--${k} takes no value: put a ticket id before the flags`);
  if (flags.count && !flags.artificial) die('--count counts artificial waits: waits --artificial --count [--days <n>] [--box]');
  for (const k of ['days', 'box']) if (flags[k] !== undefined && !flags.count) die(`--${k} goes with --count: waits --artificial --count [--days <n>] [--box]`);
  if (flags.count) {
    if (positional[0] || flags.json) die('--count prints one number for the whole fleet: no ticket id and no --json');
    const days = flags.days === undefined ? 7 : flagNum('days');
    if (!Number.isInteger(days) || days < 1 || days > 365) die('--days is a whole number of days, 1 to 365');
    if (flags.box) return out(String(boxWaitCount(days)));
    const now = Date.now();
    const { past, behind, withheld } = artificialPast(now);
    const seen = new Set(past.flatMap((r) => r.kinds.map((k) => `${r.id} ${k}`)));
    for (const o of logObjects('observation')) {
      if (o.kind !== 'artificial-wait' || o.detector !== 'metrics' || o.created_by !== 'supervisor' || now - Date.parse(o.created_at) > days * DAY) continue;
      for (const k of String(o.source_key ?? '').split(':').slice(3).join(':').split('+').filter(Boolean)) seen.add(`${o.subject} ${k}`);
    }
    // beside the number, which may have one of these from an earlier day; the last line stays the bare number (boxWaitCount and a goal's check read it)
    out(`${plural(behind, 'more artificial wait')} past the grace behind a real one; ${plural(withheld, 'ticket')} withheld because ${withheld === 1 ? 'its claims don\'t' : 'their claims don\'t'} fit main`);
    return out(String(seen.size));
  }
  const ts = tickets();
  const qs = logObjects('question').filter((q) => (q.status ?? 'open') === 'open' && !q.detail);
  const ctx = { ts, why: edgeWhy(ts), qs };
  const id = positional[0];
  let list = [...ts.values()];
  if (id) {
    const t = ts.get(id);
    if (!t) die(`no ticket ${id}`);
    list = [t];
  }
  const rows = list.map((t) => ({ t, w: waitsOf(t, ctx) })).filter((r) => r.w).sort((a, b) => a.t.id.localeCompare(b.t.id)).map(({ t, w }) => ({ id: t.id, artificial: w.length > 0 && w.every((x) => x.class === 'artificial'), waits: w })).filter((r) => !flags.artificial || r.artificial);
  if (flags.json) return json({ tickets: rows });
  if (flags.artificial && !rows.length) return out(id ? `${id} doesn't wait artificially` : 'no open ticket waits artificially');
  if (id && !rows.length) { const t = ts.get(id); return out(`${id} is ${!isActive(t) ? 'superseded' : landedSha(id) ? 'merged' : 'building'}: it has no waits`); }
  if (!rows.length) return out('no open ticket waits');
  for (const r of rows) {
    out(`${r.id}  ${!r.waits.length ? 'none' : r.artificial ? 'artificial' : 'real'}`);
    for (const w of r.waits) out(`  ${w.class} ${w.kind} ${w.ref} since ${w.since ?? '-'}${w.clear ? ` (clears: ${w.clear})` : ''}${w.inverted ? ' (inverted)' : ''}${w.paused ? ' (paused)' : ''}${w.planned ? ' (planned)' : ''}: ${w.words}`);
  }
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
  const holds = mergeHoldsNow();
  // a ticket in its repo's merge line (mergeLines) carries its place, so a stall audit reading the JSON
  // tells one queued, or held by a merge hold, from a stuck session, as the text's flag does
  // (owed: the text reads WAITING ON SUPERVISOR TO MERGE, its turn and its worker silent past stale)
  const lineOf = (row) => {
    const q = mergeLines().get(row.id), room = q ? null : capacityWait(row.id), r = room ? { ...row, waits_for_room: room } : row;
    if (!q) return r;
    const owed = / WAITING ON SUPERVISOR /.test(mergeLineStatus(q, r.minutes_silent > loadSettings().stale_after_minutes));
    return { ...r, merge_line: { repo: q.repo, n: q.n, of: q.of, stopped: q.stopped, owed, fixed: q.fixed, confirming: !!q.confirming, ...(q.hold && !q.hold.ended ? { hold: { id: q.hold.id, reason: q.hold.reason, until: q.hold.until } } : {}) } };
  };
  const sessions = threadSessionRows(); // the thread sessions with a window up (kit-2285)
  // status --json wrote nothing before it read the line, and reads it without stamping: the line reads
  // questions(), whose first-sight stamp resolves the writer, refused in a checkout that names none
  if (flags.json) {
    const was = NO_STAMP;
    setNO_STAMP(true);
    let tickets;
    try { tickets = rows.map(lineOf); } finally { setNO_STAMP(was); }
    return json({ generated_at: nowIso(), tickets, ...(sessions.length ? { thread_sessions: sessions } : {}), reviews: reviewStats(), ...(holds.length ? { merge_holds: holds } : {}) });
  }
  const stale = loadSettings().stale_after_minutes;
  for (const r of rows) {
    const deps = r.merge_sha ? [] : depWait(r.id, r.phase);
    const waiting = (['awaiting-word', 'blocked'].includes(r.phase) || deps.length > 0) && !r.merge_sha;
    // held on purpose or stopped before it ran: never stale (a held one shows its hold, which wins)
    const held = r.held && r.phase !== 'done' && !r.merge_sha ? r.held : null;
    // waiting on background work of its own (a long test run in a background shell) is working, up to
    // background_work_max_hours of silence (backgroundWork)
    const isStale = r.minutes_silent > stale && !waiting && !['done', 'parked'].includes(r.phase) && !r.merge_sha && !held && !r.not_started && !backgroundWork(r.id, r.minutes_silent);
    // a ticket whose only wait is its unmerged dependencies (depWait: an early merge-request asks nothing)
    // waits on them, not on the supervisor: say which. Any other wait in awaiting-word (a plan-ahead
    // approval too) or unanswered message, a note naming a dependency too, is the supervisor's.
    const waitsOn = deps.length ? ` WAITING ON ${deps.join(', ')} TO MERGE` : ' WAITING ON SUPERVISOR';
    // in its repo's merge line (mergeLines); alone in it, it waits on the supervisor like any other
    const q = mergeLines().get(r.id);
    const line = q ? mergeLineStatus(q, r.minutes_silent > stale) : null;
    const room = q ? null : capacityWait(r.id);
    // a session at another account's dialog (kit-1486) is no prompt to answer: nothing should answer it.
    // Its line is the dialog's heading or the notice; with the heading clipped it is an account line
    // ("Started as <email>"), so anything but the heading's words reads as the heading, never an account.
    const accountLine = (l) => (/^This session belongs to another account\b/.test(l) ? l : 'This session belongs to another account');
    const waitsAt = r.waiting?.kind === 'account' ? ` AT ANOTHER ACCOUNT'S DIALOG (nothing answers it: accounts-tick starts it fresh; by hand, worker ${r.id} --end --reason "<why>", then worker ${r.id}): ${accountLine(r.waiting.line)}` : r.waiting ? ` WAITING ON A ${r.waiting.kind === 'limit' ? 'USAGE LIMIT' : 'PROMPT'}: ${r.waiting.line}` : '';
    const flag = r.waiting ? waitsAt : held ? ` HELD: ${held}` : line !== null ? line : room ? ` ${capacityWords(room)}` : isStale ? ' STALE' : waiting && r.minutes_silent > stale ? waitsOn : r.minutes_silent > stale && !['done', 'parked'].includes(r.phase) && !r.merge_sha && !r.not_started && backgroundWork(r.id, r.minutes_silent) ? ` WORKING IN THE BACKGROUND: ${backgroundWork(r.id, r.minutes_silent)}` : '';
    const shown = !r.phase ? (room ? `  [${capacityWords(room)}]` : '') : r.not_started && !held && !room && !r.waiting ? '  [not started: no window or worktree]' : `  [${r.phase}${r.task ? ` ${r.task}` : ''}, ${r.minutes_silent}m${flag}]`;
    // suspended while it waits (suspend_idle_minutes): its agent is down on purpose
    const asleep = r.phase && !r.merge_sha && !r.not_started && sessionSuspended(r.id) ? '  [suspended: a line sent to it resumes it]' : '';
    const elsewhere = r.done_elsewhere ? `  [done elsewhere: ${r.done_elsewhere.commit.slice(0, 12)}${r.done_elsewhere.pr ? ` (#${r.done_elsewhere.pr})` : ''}: ${r.done_elsewhere.why}]` : '';
    out(`${r.stage.padEnd(18)} ${r.id}${r.done_elsewhere ? '' : shown}${asleep}${elsewhere}${r.dropped ? `  [dropped: ${r.dropped.why}]` : ''}${r.records_landed ? `  [${RECORDS_ONLY_FIX(r.id)}]` : ''}${r.components ? `  (${r.components.join(', ')})` : ''}`);
  }
  for (const x of sessions) out(`${'thread session'.padEnd(18)} ${x.session}  [${x.not_receiving ? `NOT RECEIVING: ${x.not_receiving}` : x.state}${x.held ? `; ${plural(x.held, 'line')} held for it` : ''}]`);
  // each repo whose merges the supervisor holds on purpose (merge hold), or whose hold ended unreleased
  for (const h of holds) out(`${'merge hold'.padEnd(18)} ${h.repo}  [${mergeHoldWords(h)}]`);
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
    if (w.form === 'q' && isDetailQ(logGet(w.id))) return `${c} is a detail question: nothing waits on it, and the work ships with its recommendation (a different answer later is a follow-up, detail ${w.id}); don't hold on it`;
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
// ticket judge <id> "<name>" --why w [--doc]: this name is right as main is now (claim-fit@1).
export function cmdTicket() {
  const [sub, id] = positional;
  // what add and set are given, null when graphEdit will refuse it in its own words
  const bodyOf = () => { try { return JSON.parse(flagStr('json') ?? (flagStr('file') ? fs.readFileSync(flagStr('file'), 'utf8') : 'null')); } catch { return null; } };
  // depends_why (wait-class@1): dependency id to why. The schema walker checks only that it is an
  // object or null, so its keys and values are checked here, before graphEdit: every key in the
  // ticket's depends_on after this change, every why text of 1 to 300 characters. null clears it.
  // A body graphEdit can't read is left to graphEdit's own refusal.
  const dependsWhyGuard = (tid) => {
    const body = bodyOf();
    if (!body || typeof body !== 'object' || body.depends_why === undefined || body.depends_why === null) return;
    const dw = body.depends_why;
    if (typeof dw !== 'object' || Array.isArray(dw)) die('depends_why is an object of dependency id to why');
    const deps = Array.isArray(body.depends_on) ? body.depends_on : (logGet(tid)?.depends_on ?? []);
    for (const dep of Object.keys(dw)) if (!deps.includes(dep)) die(`depends_why names ${dep}, which is not in ${tid}'s depends_on`);
    for (const [dep, w] of Object.entries(dw)) if (typeof w !== 'string' || !w.trim() || w.trim().length > 300) die(`depends_why.${dep} is a why of 1 to 300 characters`);
  };
  const judge = () => {
    // a flag takes the words after it, so the name may follow --doc
    const doc = flags.doc !== undefined, name = positional[2] ?? flagStr('doc');
    if (!id || !name || (positional[2] && flagStr('doc'))) die('usage: ticket judge <id> "<name>" --why "<why>" [--doc]');
    const by = logWriter(), cls = writerClass(by);
    if (!['supervisor', 'planner'].includes(cls)) die(`tickets are written by the supervisor or a planner (plan-<feature>)${supervisorWayOut()}`);
    const t = logGet(id);
    if (t?.type !== 'ticket') die(`no ticket ${id}`);
    const closed = !isActive(t) ? 'superseded' : mergeShaFor(id) ? 'merged' : doneElsewhereSha(id) ? 'done elsewhere' : null;
    if (closed) die(`${id} is ${closed}: nothing to judge`);
    if (cls === 'planner') {
      const f = planFeature(by);
      if (t.feature !== f) die(`${by} may only change the feature "${f}" and its tickets`);
      if (t.created_by !== by) die(`${id} was made by the ${writerClass(t.created_by)}: a planner judges the names of its own new tickets`);
      if (linesOfWriter(id).some((l) => l.type === 'phase')) die(`${id} has a worker that started: its names are the supervisor's to judge`);
      if ([...judgements(t).values()].some((j) => j.by === 'supervisor')) die(`the supervisor has judged names of ${id}: the rest are the supervisor's too`);
    }
    const why = flagStr('why')?.trim();
    if (!why || why.length > 300) die('ticket judge needs --why "<why>" (1 to 300 characters)');
    if (name.length > 300 || /[\n\r]/.test(name)) die('a name is one line of at most 300 characters');
    const key = judgeKey(name, { doc }), link = repoOfTicketLink(t);
    // under the lock every claim is taken under, on a log read fresh: a worker that takes its parts
    // while this waits is seen
    fs.mkdirSync(runDir, { recursive: true });
    const was = dieThrows;
    let no = null, at = null;
    setDieThrows((true)); // a die in here throws until the lock is let go, then is said
    try {
      withLock(runPath('claims'), () => {
        dropLogCache();
        const now = logGet(id), blind = `${id}'s repo ${link} or its main can't be read, so "${name}" can't be judged`;
        if (!doc && !(now.touches ?? []).includes(name)) die(`${id} doesn't claim "${name}": it claims ${(now.touches ?? []).join(', ') || 'nothing'}`);
        if (!doc && claimsNow().some((c) => c.ticket === id)) die(`${id} is building: judging "${name}" now would drop its hold on where that code went. Park it first`);
        at = mainShaAt(link, '9999-12-31T00:00:00Z'); // main's newest, whatever its date
        if (!FULL_SHA.test(at ?? '')) die(blind);
        const part = doc ? null : touchPart(name);
        if (part) {
          const [there] = fitNames(link, [{ name: `${touchPath(name)}#${part.name}`, at, judged: true }]), row = claimFit(now).find((r) => r.entry === name);
          if (there.warning || row.warning) die(blind);
          if (part.added && there.state === 'fits') die(`${name}: main has it: name it without +`);
          if (!part.added && there.state !== 'fits') die(`${name} isn't at main: name its new place, or #+${part.name} if the ticket adds it${row.to.length ? ` (found now: ${row.to.join(', ')})` : ''}`);
        }
        appendLog({ type: 'ticket', op: 'set', id, judged: { [key]: { at, why } } }, by);
        if (by === 'supervisor') appendLog({ type: 'act', decision: citing(), class: 'replan-within-feature', what: `judged "${name}" of ticket ${id} right at ${at.slice(0, 12)}: ${why}`, refs: [id], reversible: true }, 'supervisor');
      }, { staleMs: 120000, waitMs: 150000 });
    } catch (e) { no = /^timed out waiting for /.test(e.message) ? `claims are busy, so nothing was judged: try again (${e.message})` : e.message; } finally { setDieThrows((was)); }
    if (no) die(no);
    out(`judged ${key} of ${id} right at ${at}`);
  };
  const own = { __proto__: null, 'done-elsewhere': ticketDoneElsewhere, drop: ticketDrop, refile: ticketRefile, judge, wait: ticketWait }[sub];
  if (own) return own(id);
  if (sub === 'add' || sub === 'set') { handWritten(sub, id, bodyOf()); dependsWhyGuard(id); }
  if (sub !== 'hold' && sub !== 'release') return graphEdit('ticket', SCHEMA['x-id'].keyed.ticket);
  if (!id) die(sub === 'hold' ? 'usage: ticket hold <id> --reason "<why>" --for <cause>… [--until <YYYY-MM-DD>] [--whole "<why>"]' : 'usage: ticket release <id> [--reason "<why>"]');
  const by = logWriter();
  const cls = writerClass(by);
  if (!['supervisor', 'planner'].includes(cls)) die(`tickets are written by the supervisor or a planner (plan-<feature>)${supervisorWayOut()}`);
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
  const usage = 'usage: ticket done-elsewhere <id> --commit <sha> | --pr <n> | --records-pr <n> --reason "<what did its work>"';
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
  const recordsArg = flagStr('records-pr')?.trim() || null;
  if ([commitArg, prArg, recordsArg].filter(Boolean).length !== 1) die(`name one piece of evidence, the commit on main that did its work (--commit <sha>), the merged PR (--pr <n>), or, for a ticket whose work is only its records in home, its records PR merged there (--records-pr <n>); ${usage}`);
  // an ended session keeps its last phase, so it is read from its launch and its end
  if (activeWorker(id) && !heldSessionEnded(`worker:${id}`)) die(`${id} has a worker in flight: end it first (worker ${id} --end --reason "…"), then close it`);
  const R = repoOfTicket(t);
  const main = R.mainRef();
  const mainSha = main ? R.resolveCommit(main) : null;
  if (!mainSha) die(`${R.name} has no main branch to find the evidence on`);
  if (prArg && !/^[1-9]\d*$/.test(prArg)) die(`--pr ${prArg} is no PR number`);
  const pr = prArg ? Number(prArg) : recordsArg && /^[1-9]\d*$/.test(recordsArg) ? Number(recordsArg) : null;
  let named = null;
  if (commitArg) {
    named = /^[0-9a-f]{7,40}$/i.test(commitArg) ? R.resolveCommit(commitArg) : null;
    if (!named) die(`${commitArg} is no commit in ${R.name}`);
    if (R.git(['merge-base', '--is-ancestor', named, mainSha]) === null) die(`${named.slice(0, 12)} is not on ${R.name}'s ${main}: name the commit that landed the work there`);
  }
  // a ticket whose work is only its records in home lands by its own records PR there; the evidence
  // is then home's (E), its record says so (repo "home"), and the checks are recordsPrLanding's
  const landing = recordsArg ? recordsPrLanding(t, R, recordsArg, mainSha) : elsewhereLanding(R, id, { pr, named, main, mainSha });
  const E = recordsArg ? repo('home') : R;
  if (recordsArg && landing.no) die(landing.no);
  if (landing.own) die(`${landing.own}: that is ${id}'s own work reaching ${R.name}'s ${main} without merge, so none of merge's gates or reviews ran on it, and a close would hide that; land it with merge ${id}`);
  if (landing.no) die(`${landing.no}. What counts as done elsewhere: a commit that another ticket's or a chore's merge in this log brought to ${R.name}'s ${main}${R.settings.forge === 'github' ? `, or a PR GitHub has merged into ${R.settings.main_branch} from a branch other than ticket/${id} (--pr <n>, or --commit with a commit it brought)` : ''}; a direct push or a cherry-pick doesn't. If ${id} has work of its own, land it with merge ${id}`);
  const { commit } = landing;
  // evidence a standing revert on main has undone did no work that is still there
  const back = revertedBy(commit, E.mainRef(), E.root);
  if (back) die(`${commit.slice(0, 12)} was reverted on ${E.name}'s ${E.settings.main_branch} by ${back.slice(0, 12)} "${E.git(['show', '-s', '--format=%s', back]) ?? ''}": its work is no longer there, so it closes nothing; name the commit that brought the work back, if one did`);
  const at = commitDateOf(commit, E.root);
  // a detail question's record names it (PR #961 round 28): the record states the option it ships, and a close
  // at another commit would count that option shipped with work nobody built for it. Once the record is
  // corrected and the ticket closed, what detail would offer is detailNext's, on detailOutcome's outcome with
  // this ticket so (its record void, landed at the evidence): the refusal shows that, never words of its own.
  const detailNamed = detailOutcomes().flatMap((o) => (o.works ?? []).filter((r) => r.work === id && r.act && !r.void).map((r) => {
    const v = questions().find((x) => x.id === o.id);
    return { act: r.act, q: o.id, next: detailNext(v, detailOutcome(v, { work: id, sha: commit, at: Number.isNaN(at) ? Date.now() : at })).next };
  }));
  if (detailNamed.length) die(`${id} is named by ${detailNamed.map((n) => `${n.act} (${n.q})`).join(', ')}, a detail question's record of the ticket that carries the owner's answer: a close done elsewhere would count that answer shipped unbuilt. Merge it, or correct the record first (${detailNamed.map((n) => `correct ${n.act} --retro --reason "…"`).join('; ')}). Once it is closed, detail would offer:\n${detailNamed.map((n) => n.next.map((l) => (l.startsWith('  ') ? l : `${n.q}: ${l}`)).join('\n')).join('\n')}`);
  // a fix ticket's evidence older than its incident: the incident happened with that commit on main,
  // so it is not the fix (closed so, its verification would call the fix failed and ask the owner
  // about a decision whose fix never ran)
  const before = t.kind === 'fix' && !Number.isNaN(at) ? incidentList().find((p) => followTicket(fixTicketOf(p.id))?.id === id && at < Date.parse(p.created_at)) : null;
  if (before) die(`${commit.slice(0, 12)} (${new Date(at).toISOString()}) is older than ${before.id}, the incident ${id} fixes (opened ${before.created_at}): the incident happened with it on main, so it is not the fix; name the commit that fixed it, or re-decide the incident`);
  // what the evidence changed, beside what the ticket said it would touch: the supervisor reads both
  // (a commit that touched none of its work paths is warned of, though the work may lie elsewhere).
  // Its records (its own tickets/<id>/ folder) are no work path.
  const parent = E.resolveCommit(`${commit}^1`);
  const files = (parent ? E.git(['diff', '--name-only', parent, commit]) : E.git(['diff-tree', '--root', '--no-commit-id', '--name-only', '-r', commit])) ?? '';
  const changed = files.split('\n').filter(Boolean);
  const records = (e) => [projectRel, R.projectRel].some((p) => p && (e === `${p}/tickets/${id}` || e.startsWith(`${p}/tickets/${id}/`)));
  const own = (t.touches ?? []).map((e) => trimSlash(touchPath(e))).filter((e) => !records(e));
  if (own.length && !changed.some((f) => own.some((e) => pathMatches(e, f)))) warn(`${id}: ${commit.slice(0, 12)} changed ${changed.length ? 'none of its touches' : 'no files, so none of its touches'} (${own.slice(0, 3).join(', ')}${own.length > 3 ? ', …' : ''}): check it is the commit that did its work`);
  const tip = R.ticketBranchRef(id);
  if (landing.head && tip && R.resolveCommit(tip) === landing.head) warn(`${id}: the head of ${landing.via} is the tip of ticket/${id}: that looks like its own work under another branch's name, which skipped merge's gates and reviews`);
  const subject = E.git(['show', '-s', '--format=%s', commit]) ?? '';
  const list = (xs) => `${xs.slice(0, 6).join(', ')}${xs.length > 6 ? `, and ${xs.length - 6} more` : ''}`;
  const evidence = `evidence: ${commit.slice(0, 12)} "${subject}" changed ${changed.length ? list(changed) : 'no files'}; ${id} touches ${own.length ? list(own) : 'nothing outside its records'}`;
  // the hold it ends, kept on the record: a reopen puts it back
  const heldBefore = isHeld(t) ? { held: t.held, held_for: Array.isArray(t.held_for) ? t.held_for : null, held_until: typeof t.held_until === 'string' ? t.held_until : null } : null;
  const done = { commit, pr, ...(recordsArg ? { repo: 'home' } : {}), why: reason, landed_at: Number.isNaN(at) ? nowIso() : new Date(at).toISOString(), ...(heldBefore ? { held_before: heldBefore } : {}) };
  appendLog({ type: 'ticket', op: 'set', id, done_elsewhere: done, ...(isHeld(t) ? { held: null, held_for: null, held_until: null } : {}) }, 'supervisor');
  appendLog({ type: 'act', decision: citing(), class: 'replan-within-feature', what: `closed ticket ${id} as done elsewhere at ${commit.slice(0, 12)}${pr ? ` (${recordsArg ? "home's records " : ''}PR #${pr})` : ''}: ${reason}`, refs: [id], reversible: true }, 'supervisor');
  const freed = [...tickets().values()].filter((x) => isActive(x) && !landedSha(x.id) && (x.depends_on ?? []).includes(id)).map((x) => x.id);
  out(`closed ${id} as done elsewhere at ${commit.slice(0, 12)}${freed.length ? `; ${freed.join(', ')} no longer wait${freed.length === 1 ? 's' : ''} on it` : ''}`);
  out(`landed by ${landing.via}`);
  out(evidence);
}
// The classes an owner's answer cuts scope in, for ticket drop (below)
export const DROP_SCOPE_CLASSES = ['chore-drop', 'release-scope', 'goal-change'];
// ticket drop <id> --reason r --refs <id>…: the supervisor closes, for good, a ticket that will never be
// built (kit-1846): the answer or decision that settled it went the other way. Its superseded_by names
// the first record in --refs, so every reader that skips a closed ticket (isActive and the others that
// read superseded_by) skips it; its dropped record keeps why and what settled it. Refused while anything
// still needs it (an open dependent, its worker, its open PR), for a ticket already closed, and, for a
// ticket of scope the owner approved (a goal of its feature, or an owner's record it came from), unless
// --refs names the owner's answer to drop it. Both lines fit, or neither is written. Its hold ends
// with it. Undone with ticket set <id> --json '{"superseded_by": null, "dropped": null}'.
export function ticketDrop(id) {
  const usage = 'usage: ticket drop <id> --reason "<why it will never be built>" --refs <the answer or decision that settled it>…';
  supervisorOnly('ticket drop');
  if (!id) die(usage);
  const reason = flagStr('reason')?.trim();
  const refs = [...new Set(listFlag('refs').map((r) => String(r).trim()).filter(Boolean))];
  if (!reason || !refs.length) die(usage);
  if (reason.length > 500) die('--reason is at most 500 characters');
  // the reason is printed back (the drop, status, show, history, a later refusal): one line of plain text
  if (UNSAFE_TEXT.test(reason)) die('--reason is one line of plain text (no line breaks, tabs, or control or bidi characters)');
  if (refs.length > 10) die('--refs names at most 10 records');
  const t = logGet(id);
  if (t?.type !== 'ticket') die(`no ticket ${id}`);
  for (const r of refs) if (r === id || !logGet(r)) die(`--refs ${r}: no such record in the log${r === id ? ' (a ticket is not settled by itself)' : ''}`);
  // a ticket that replaces it is a supersede, which readers follow to that ticket (followTicket)
  for (const r of refs) if (logGet(r)?.type === 'ticket') die(`--refs ${r} is a ticket: a ticket replaced by another is superseded (ticket set ${id} --json '{"superseded_by": "${r}"}'), not dropped`);
  // dropped: both fields (an older kit's {"superseded_by": null} alone leaves it open, and droppable again)
  if (t.dropped && t.superseded_by) die(`${id} is already dropped (${t.dropped.why})`);
  if (!isActive(t)) die(`${id} is superseded by ${t.superseded_by}: nothing to drop`);
  if (mergeShaFor(id)) die(`${id} is merged: nothing to drop`);
  if (doneElsewhereSha(id)) die(`${id} is done elsewhere (${doneElsewhereSha(id).slice(0, 12)}): nothing to drop`);
  // a fix ticket ends with its incident: dropped, the incident would read as being fixed for good
  if (t.kind === 'fix') die(`${id} is a fix ticket: it ends with its incident (resolve it, or decide its fix again and supersede ${id} by the new ticket), never dropped`);
  const deps = [...tickets().values()].filter((x) => isActive(x) && !landedSha(x.id) && (x.depends_on ?? []).includes(id)).map((x) => x.id);
  if (deps.length) die(`${id} has open dependents: ${deps.join(', ')}: they would wait on it for good; drop them first, or set their depends_on without it`);
  // an ended session keeps its last phase, so it is read from its launch and its end (as done-elsewhere)
  if (activeWorker(id) && !heldSessionEnded(`worker:${id}`)) die(`${id} has a worker in flight: end it first (worker ${id} --end --reason "…"), then drop it`);
  // its PR, asked of each repo it can be open in (its own, and home when its records are there) by that
  // repo's forge, as merge asks: with forge git the PR is its text in home's run/pr/, else gh, killed at
  // 15 s (DEVTEAM_GH_TIMEOUT_MS under DEVTEAM_TEST); gh giving no answer refuses, never reads as no PR
  const branch = `ticket/${id}`;
  const ghMs = process.env.DEVTEAM_TEST ? Math.trunc(Number(process.env.DEVTEAM_GH_TIMEOUT_MS)) : NaN;
  const ghRead = { timeout: Number.isSafeInteger(ghMs) && ghMs > 0 ? ghMs : 15000, killSignal: 'SIGKILL' };
  const R = repoOfTicket(t);
  for (const X of [...new Set([R, recordsInHome(t) ? repo('home') : null].filter(Boolean))]) {
    if (X.settings.forge === 'git') {
      if (prTexts().some((p) => p.headRefName === branch)) die(`${id}'s PR is open (run/pr/${branch}.md): close it first (remove that file), then drop it`);
      continue;
    }
    let l = null;
    try { l = JSON.parse(X.gh(['pr', 'list', '--state', 'open', '--head', branch, '--limit', '100', '--json', 'number,headRefName'], ghRead) ?? 'null'); } catch {}
    if (!Array.isArray(l)) die(`can't tell whether ${id}'s PR is open in ${X.name} (gh gave no answer): try again once gh can read it`);
    const open = l.filter((p) => p?.headRefName === branch);
    if (open.length) die(`${id}'s PR is open in ${X.name} (#${open.map((p) => p.number).join(', #')}): close it first, then drop it`);
  }
  // scope the owner approved: a goal of its feature the owner made ready (goal decide approve), or an
  // owner's record it was made from. Dropping it cuts that scope, so the owner's own yes to this drop
  // must be among --refs: a question the owner answered as recommended, asked as an owner-decision in a
  // class that cuts scope, about this ticket (it blocks it, or --ticket), recommending to drop it. An
  // answer to keep it, a clarification, another class's answer or a record the owner wrote approves no drop.
  const approved = [
    ...(t.feature === CHORES ? [] : ticketGoals(t).filter((g) => (g.updates ?? []).some((u) => u.status === 'ready' || u.decision?.verdict === 'approve')).map((g) => g.id)),
    ...(t.from ?? []).filter((r) => writerClass(logGet(r)?.created_by ?? '') === 'owner'),
  ];
  const ownerSettles = (r) => {
    const o = logGet(r);
    if (o?.type !== 'question') return false;
    const v = questionView(o);
    // the recommendation is the label "Drop it" (as chore drop takes it: choreIdle.said), and the owner's
    // own answer agrees with it (agreed_by_owner: never the supervisor's reading of their words)
    return v.kind === 'owner-decision' && DROP_SCOPE_CLASSES.includes(v.class) && v.agreed_by_owner === true && String(v.recommendation ?? '').trim().toLowerCase() === 'drop it' && ((o.blocks ?? []).includes(id) || o.ticket === id);
  };
  if (approved.length && !refs.some(ownerSettles)) die(`${id} serves ${approved.join(', ')}, which the owner approved: dropping it cuts that scope, so --refs names the owner's answer that settles it: a question about it (ask --blocks ${id}) in class ${DROP_SCOPE_CLASSES.join(', ')}, recommending "Drop it", that the owner answered so themselves; ${refs.join(', ')} ${refs.length === 1 ? 'is' : 'are'} none`);
  // both lines are checked before either is written: a drop is whole or not at all
  const setLine = { type: 'ticket', op: 'set', id, superseded_by: refs[0], dropped: { why: reason, refs }, ...(isHeld(t) ? { held: null, held_for: null, held_until: null } : {}) };
  const actLine = { type: 'act', decision: citing(), class: 'replan-within-feature', what: `dropped ticket ${id}: ${reason} (settled by ${refs.join(', ')})`, refs: [id, ...refs], reversible: true };
  if (!lineFits(setLine, 'supervisor') || !lineFits(actLine, 'supervisor')) die(`the drop's log lines would be over ${LINE_MAX} bytes: shorten --reason or name fewer --refs`);
  appendLog(setLine, 'supervisor');
  appendLog(actLine, 'supervisor');
  out(`dropped ${id}: ${reason}`);
}
// The landing of a ticket's own records PR in home, for a ticket in a linked repo whose records are in
// home and whose work is those records alone (a spike): { commit, via }, or why it can't be one, { no }.
// Only GitHub's own merge of home's PR from ticket/<id> into home's main counts, changing nothing but
// the ticket's records folder, with an approving final among them, while the ticket's repo holds no
// commit of its own for it (that would be code for merge to land) and its touches name nothing else.
export function recordsPrLanding(t, R, arg, mainSha) {
  const id = t.id;
  if (!/^[1-9]\d*$/.test(arg)) return { no: `--records-pr ${arg} is no PR number` };
  if (!recordsInHome(t)) return { no: R.name === 'home' ? `${id} is home's own ticket: its records are its own work, so land it with merge ${id}` : `${id} keeps its records in ${R.name}, not home: --records-pr is for a ticket whose records are in home` };
  const H = repo('home');
  const into = H.settings.main_branch;
  if (H.settings.forge !== 'github') return { no: `home's forge is ${H.settings.forge}: there is no records PR to read` };
  const list = (xs) => `${xs.slice(0, 3).join(', ')}${xs.length > 3 ? `, and ${xs.length - 3} more` : ''}`;
  const inFolder = (e, rels) => rels.some((p) => p && (e === `${p}/tickets/${id}` || e.startsWith(`${p}/tickets/${id}/`)));
  const beyond = (t.touches ?? []).map((e) => trimSlash(touchPath(e))).filter((e) => !inFolder(e, [projectRel, R.projectRel]));
  if (beyond.length) return { no: `${id} touches ${list(beyond)} in ${R.name}, beyond its records: work its records alone don't carry; land it with merge ${id}` };
  for (const ref of [`refs/heads/ticket/${id}`, `refs/remotes/origin/ticket/${id}`]) {
    if (!R.resolveCommit(ref)) continue;
    const ahead = Number(R.git(['rev-list', '--count', `${mainSha}..${ref}`]) ?? NaN);
    if (ahead !== 0) return { no: `${R.name}'s ticket/${id} has ${Number.isNaN(ahead) ? 'commits git could not count' : plural(ahead, 'commit')} not on its ${R.settings.main_branch}: land them with merge ${id}` };
  }
  const ghMs = process.env.DEVTEAM_TEST ? Math.trunc(Number(process.env.DEVTEAM_GH_TIMEOUT_MS)) : NaN;
  const ghRead = { timeout: Number.isSafeInteger(ghMs) && ghMs > 0 ? ghMs : 15000, killSignal: 'SIGKILL' };
  let v = null;
  try { v = JSON.parse(H.gh(['pr', 'view', arg, '--json', 'state,mergeCommit,headRefName,headRefOid,baseRefName,isCrossRepository'], ghRead) ?? 'null'); } catch {}
  if (!isObj(v)) return { no: `gh could not read home's PR #${arg}` };
  if (v.headRefName !== `ticket/${id}`) return { no: `home's PR #${arg} is from ${v.headRefName}, not ticket/${id}: a records-only close takes the ticket's own records PR; for work another branch did, name it with --commit or --pr` };
  if (v.isCrossRepository === true) return { no: `home's PR #${arg} is from a fork, not home's own ticket/${id}: a records-only close takes the ticket's own records PR` };
  if (v.state !== 'MERGED') return { no: `home's PR #${arg} is ${String(v.state).toLowerCase()}, not merged` };
  if (v.baseRefName !== into) return { no: `home's PR #${arg} was merged into ${v.baseRefName}, not ${into}` };
  const hMain = H.mainRef();
  const hMainSha = hMain ? H.resolveCommit(hMain) : null;
  const commit = FULL_SHA.test(v.mergeCommit?.oid ?? '') ? H.resolveCommit(v.mergeCommit.oid) : null;
  if (!commit || !hMainSha || ancestorOf(commit, hMainSha, H.root) !== true) return { no: `home's PR #${arg}'s merge commit ${String(v.mergeCommit?.oid ?? '(none)').slice(0, 12)} is not on home's ${into} here (fetch it, if the PR just merged)` };
  if (!githubLanded(H, commit, v.headRefOid)) return { no: `home's PR #${arg}'s merge commit ${commit.slice(0, 12)} is not GitHub's merge of its head ${String(v.headRefOid).slice(0, 12)}` };
  const parent = H.resolveCommit(`${commit}^1`);
  // what the landing changed and, when it has one parent, what the PR's head changed since it left main (or
  // last took main in): a rebase lands each commit alone, and the last one shows only its own. A merge
  // shows all of the PR's
  const head = H.resolveCommit(v.headRefOid);
  if (!head) return { no: `home's PR #${arg}'s head ${String(v.headRefOid).slice(0, 12)} is not here, so its commits can't be read: fetch it (git fetch origin pull/${arg}/head)` };
  const base = parent ? H.git(['merge-base', parent, head]) : null;
  const own = H.resolveCommit(`${commit}^2`) ? '' : base ? H.git(['diff', '--name-only', base, head]) : null;
  const landed = parent ? H.git(['diff', '--name-only', parent, commit]) : null;
  const changed = landed !== null && own !== null ? [...new Set(`${landed}\n${own}`.split('\n').filter(Boolean))] : null;
  const outside = (changed ?? []).filter((f) => !inFolder(f, [projectRel]));
  if (!changed || outside.length) return { no: `home's PR #${arg} changed ${changed ? list(outside) : 'files git could not list'} outside ${id}'s records folder` };
  // the records as they landed: the merge commit holds them whether GitHub merged or squashed
  const finals = latestPerTrack(ticketReviews(id, { ref: commit, inHome: true }), 'final');
  if (!finals.length || !finals.every((r) => r.verdict === 'APPROVE')) return { no: `home's PR #${arg} holds no approving final review of ${id} at ${commit.slice(0, 12)}` };
  return { commit, via: `home's records PR #${arg} from ticket/${id}` };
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
  if (!['supervisor', 'planner'].includes(writerClass(by))) die(`${type}s are written by the supervisor or a planner (plan-<feature>)${supervisorWayOut()}`);
  let body;
  try {
    body = JSON.parse(flagStr('json') ?? (flagStr('file') ? fs.readFileSync(flagStr('file'), 'utf8') : die(`${type} ${sub} needs --json or --file`)));
  } catch (e) {
    die(`not valid JSON: ${e.message}`);
  }
  if (sub === 'add' && logGet(id)) die(`${id} exists; use ${type} set`);
  // a name its own session's deny rules would stop it pushing (ticket/<id>, plan/<feature>)
  if (sub === 'add') { const w = pushDeniedWords(loadSettings(), type === 'ticket' ? ticketMainBranch({ ...body, id }) : loadSettings().main_branch, `${type === 'ticket' ? 'ticket' : 'plan'}/${id}`); if (w) die(w); }
  if (type === 'ticket' && body.superseded_by === id) die('a ticket is not superseded by itself');
  if (type === 'ticket' && body.done_elsewhere !== undefined && body.done_elsewhere !== null) die(`a ticket is closed as done elsewhere with its evidence checked: ticket done-elsewhere ${id} --commit <sha> | --pr <n> --reason "<why>" (only {"done_elsewhere": null}, which reopens it, goes through ticket set)`);
  if (type === 'ticket' && body.done_elsewhere === null && writerClass(by) !== 'supervisor') die(`only the supervisor reopens a ticket closed as done elsewhere`);
  if (type === 'ticket' && body.dropped !== undefined && body.dropped !== null) die(`a ticket is dropped with its checks: ticket drop ${id} --reason "<why>" --refs <what settled it> (only {"superseded_by": null, "dropped": null}, which reopens it, goes through ticket set)`);
  if (type === 'ticket' && body.dropped === null && writerClass(by) !== 'supervisor') die('only the supervisor reopens a dropped ticket');
  // a dropped ticket (both fields: an older kit's {"superseded_by": null} alone leaves it open) leaves that
  // state whole: reopened with both nulls, or superseded by a ticket with dropped null
  if (type === 'ticket' && sub === 'set' && (body.dropped === null || (logGet(id)?.dropped && logGet(id)?.superseded_by && body.superseded_by !== undefined)) && !(body.dropped === null && (body.superseded_by === null || (typeof body.superseded_by === 'string' && tickets().has(body.superseded_by))))) die(`reopen ${id} with both: {"superseded_by": null, "dropped": null}, or supersede it by a ticket: {"superseded_by": "<ticket>", "dropped": null}`);
  // a fix ticket carries out an incident-fix decision that names it
  if (type === 'ticket' && (body.kind === 'fix' || (sub === 'set' && logGet(id)?.kind !== 'fix' && body.kind === 'fix'))) {
    const d = flagStr('decision') ? decisionFor(flagStr('decision')) : null;
    if (!d || d.class !== 'incident-fix' || !(d.refs ?? []).includes(id)) die(`a fix ticket needs --decision <d-…>: an incident-fix decision whose refs name its incident and ${id}`);
    upkeepAllows('an incident fix');
    const inc = (d.refs ?? []).map((r) => logGet(r)).find(isIncident);
    if (inc && d.scope && sevScope(incidentSeverity(inc)) !== d.scope) die(`${d.id} was decided at ${d.scope}; ${inc.id} is ${sevScope(incidentSeverity(inc))} now: decide again`);
  }
  if (sub === 'set' && logGet(id)?.type !== type) die(`no ${type} ${id}`);
  // an incident fix is always a fix ticket (kit-820): the kit follows only kind fix to its release and
  // check, so a ticket a live incident-fix decision names is added as kind fix, and never changed to another kind
  if (type === 'ticket' && (sub === 'add' || (body.kind !== undefined && body.kind !== logGet(id)?.kind)) && body.kind !== 'fix') {
    const d = logObjects('decision').find((x) => x.class === 'incident-fix' && (x.refs ?? []).includes(id) && liveDecision(x));
    if (d) die(`${id} is named by incident-fix decision ${d.id}, and an incident fix is a fix ticket, so its release and check are followed: ${sub === 'add' ? `add it as kind fix: ticket add ${id} --json '{"kind":"fix",…}' --decision ${d.id}` : 'it stays kind fix'} (a wrong decision is corrected first)`);
  }
  // home and devteam name the repo that holds the kit and the kit's own line
  const reservedName = type === 'ticket' ? asList(body.components ?? body.component ?? []).find((c) => RESERVED_LINKS.includes(c)) : undefined;
  if (reservedName) die(`component "${reservedName}" is reserved (reserved: ${RESERVED_LINKS.join(', ')}): home is the repo that holds the kit, devteam the kit's own files; plan the ticket under another component`);
  // a mistyped feature is caught here: only ticket refile corrects one afterwards
  if (type === 'ticket' && sub === 'add' && by === 'supervisor' && body.feature !== CHORES && logGet(body.feature)?.type !== 'feature') die(`no feature "${body.feature}" (devteam.mjs feature add, or the feature's id as the log has it)`);
  // a ticket's from cites a lesson only as this log has it: a k- id names a knowledge record here (kit-1083)
  if (type === 'ticket' && Array.isArray(body.from)) {
    const gone = [...new Set(body.from.filter((x) => typeof x === 'string' && x.startsWith('k-') && logGet(x)?.type !== 'knowledge'))];
    if (gone.length) die(`from: ${gone.join(', ')} ${gone.length === 1 ? 'names' : 'name'} no knowledge record in this log (a lesson from elsewhere: record it here first (knowledge add), then cite that id)`);
    // and an o- id a follow-up (kit-574): citing it takes it off the supervisor's list until the ticket ends
    const notFu = [...new Set(body.from.filter((x) => typeof x === 'string' && x.startsWith('o-') && !isFollowUp(x)))];
    if (notFu.length) die(`from: ${notFu.join(', ')} ${notFu.length === 1 ? 'names' : 'name'} no follow-up in this log (an o- id in from is a follow-up observation: observe --kind follow-up)`);
  }
  // a ticket with components keeps its first (its id starts with it), and stays of a kind that may have them
  if (type === 'ticket' && sub === 'set') {
    const was = logGet(id), t = { ...was, ...body };
    if (body.components !== undefined && !was.components) die(`${id} has one component, and a ticket's component is fixed: supersede it with one that has components`);
    if (was.components && Array.isArray(body.components) && body.components[0] !== was.components[0]) die(`${id} keeps its first component, ${was.components[0]}: its id starts with it`);
    if (was.components && (body.kind !== undefined || body.components !== undefined) && !['chore', 'spike', 'fix'].includes(t.kind)) die(`${id} has components, which is for chore, spike and fix tickets (planning.md §4)`);
    if (was.components && (body.touches_components !== undefined || body.components !== undefined) && t.touches_components !== undefined) die(`${id} has components: touches_components goes with component, never with components`);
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
  const line = appendLog({ ...body, ...(type === 'ticket' && sub === 'add' ? filedOnAdd(id, body) : {}), type, id, op: sub === 'add' ? 'new' : 'set' }, by);
  if (by === 'supervisor') appendLog({ type: 'act', decision: actDecision(), class: sub === 'add' ? 'add-ticket' : 'replan-within-feature', what: `${sub === 'add' ? 'added' : 'changed'} ${type} ${id}${sub === 'set' ? ` (${Object.keys(body).join(', ')})` : ''}`, refs: [id], reversible: true }, 'supervisor');
  out(`${sub === 'add' ? 'added' : 'updated'} ${line.id}`);
}

// ===== 6. review records and the definition of done =====
