/* imports start */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ACK_BY_MAX_DAYS } from './move-findings.mjs';
import { ASKED_SAVED } from './dashboard/data.mjs';
import { DAY } from './base.mjs';
import { DOMAIN_OF_KIND } from './questions.mjs';
import { EFF_MIN_MERGED } from './orient.mjs';
import { EFF_MIN_PASSES } from './orient.mjs';
import { ESCAPED_WINDOW_DAYS } from './chore-idle.mjs';
import { FETCH_FILE } from './state.mjs';
import { LINE_MAX } from './log.mjs';
import { LINK_KINDS } from './links.mjs';
import { LOAD_FAIL_MIN_FAILED } from './spend.mjs';
import { LOAD_FAIL_MIN_RUNS } from './spend.mjs';
import { LOG_BRANCH } from './log-rules.mjs';
import { LOG_UNSYNCED_HOURS } from './metrics.mjs';
import { MERGE_HOLD_CAP_MS } from './settings.mjs';
import { METRICS_INTERNALS } from './metrics.mjs';
import { PRIORITY_INVERSION_GAP } from './metrics.mjs';
import { PROBE_FILE } from './state.mjs';
import { PUSHED_TO_MAIN_TOKEN } from './repos.mjs';
import { RECENT_DAYS } from './reviews.mjs';
import { RECORDS_ONLY_FIX } from './panes.mjs';
import { RESPONDER_DOWN_HIGH_MS } from './responder.mjs';
import { RESPONDER_NAME } from './responder.mjs';
import { RESTART_MAX } from './accounts.mjs';
import { RUNTIME_RES } from './chore-idle.mjs';
import { SESSION_ID } from './accounts.mjs';
import { SETTINGS_DEFAULTS } from './settings-defaults.mjs';
import { STUCK_CLASS } from './move-findings.mjs';
import { SUSPENDED_WAKE_LATE_MS } from './accounts.mjs';
import { THREAD_WAIT_MS } from './threads.mjs';
import { THREAD_WORKING_FILE } from './state.mjs';
import { TIER_MIN_TICKETS } from './orient.mjs';
import { TRIAGE_KINDS } from './probes.mjs';
import { UNREAD_GRACE_MS } from './sessions.mjs';
import { accountsState } from './hub/health-room.mjs';
import { ackCount } from './acks.mjs';
import { ackSpent } from './acks.mjs';
import { activeWorker } from './graph.mjs';
import { agentExited } from './panes.mjs';
import { approvalStats } from './reviews.mjs';
import { artificialPast } from './holds.mjs';
import { askedSettingsView } from './dashboard/data.mjs';
import { backgroundWork } from './panes.mjs';
import { backgroundWorkHours } from './panes.mjs';
import { boundWriter } from './responder.mjs';
import { busyDirs } from './fleet.mjs';
import { busyIn } from './fleet.mjs';
import { byTime } from './log-sync.mjs';
import { canonical } from './settings.mjs';
import { capOf } from './holds.mjs';
import { capWords } from './holds.mjs';
import { chatQuotesNotFound } from './spend.mjs';
import { choreFacts } from './goals.mjs';
import { choreOutgrown } from './chore-idle.mjs';
import { closures } from './graph.mjs';
import { command } from './state.mjs';
import { commonDir } from './state.mjs';
import { countsAsWorker } from './graph.mjs';
import { coverageGapInfo } from './reviews.mjs';
import { covered } from './observe.mjs';
import { dashboardDown } from './accounts.mjs';
import { dashboardRespawn } from './accounts.mjs';
import { dateOnly } from './base.mjs';
import { deployCommit } from './probes.mjs';
import { deploysSince } from './probes.mjs';
import { detailClosed } from './decide.mjs';
import { detailFindings } from './decide.mjs';
import { discoveryKey } from './probes.mjs';
import { draining } from './fleet.mjs';
import { edgeWhy } from './holds.mjs';
import { efficiencyOf } from './orient.mjs';
import { explained } from './observe.mjs';
import { exteriorFindings } from './world-model.mjs';
import { factsRepo } from './repos.mjs';
import { features } from './graph.mjs';
import { fileAge } from './probes.mjs';
import { fixLandedSha } from './probes.mjs';
import { fixTicketOf } from './probes.mjs';
import { flags } from './state.mjs';
import { fleetMode } from './holds.mjs';
import { fmtMs } from './sensors.mjs';
import { followTicket } from './probes.mjs';
import { forOwner } from './observe.mjs';
import { fpIdOfObservation } from './probes.mjs';
import { freedAt } from './graph.mjs';
import { fromSensor } from './sensors.mjs';
import { gateStats } from './spend.mjs';
import { git } from './base.mjs';
import { gitBlob } from './lens.mjs';
import { gitSpent } from './base.mjs';
import { goalAtTarget } from './goals.mjs';
import { goalAtTargetQuiet } from './next-moves.mjs';
import { goalFeatures } from './goals.mjs';
import { goalImpact } from './log-sync.mjs';
import { goalMode } from './holds.mjs';
import { graphGateNames } from './spend.mjs';
import { graphShapeNow } from './holds.mjs';
import { groupBy } from './base.mjs';
import { heldByMap } from './questions.mjs';
import { heldPending } from './panes.mjs';
import { holdFindings } from './holds.mjs';
import { holdWords } from './holds.mjs';
import { hostMachineId } from './host.mjs';
import { hostVerdict } from './host.mjs';
import { hours } from './base.mjs';
import { idleOnApiError } from './panes.mjs';
import { idlePlanningGoals } from './next-moves.mjs';
import { idleWithShell } from './panes.mjs';
import { incidentDecisions } from './probes.mjs';
import { incidentList } from './probes.mjs';
import { incidentOfTicket } from './probes.mjs';
import { incidentSeverity } from './probes.mjs';
import { isActive } from './graph.mjs';
import { isHarnessRuntime } from './chore-idle.mjs';
import { isHeld } from './graph.mjs';
import { isIncident } from './probes.mjs';
import { isObj } from './canvas-command.mjs';
import { isPlanFile } from './log.mjs';
import { jsonOr } from './probes.mjs';
import { kitLaunchOf } from './accounts.mjs';
import { knownCommit } from './probes.mjs';
import { ladder } from './links.mjs';
import { landedAt } from './graph.mjs';
import { landedElsewhere } from './graph.mjs';
import { landedSha } from './graph.mjs';
import { lastFinalApproved } from './reviews.mjs';
import { lastLaunches } from './accounts.mjs';
import { lastPhaseOf } from './fleet.mjs';
import { lastRetro } from './chore-idle.mjs';
import { linesDeclared } from './links.mjs';
import { linkDutyFindings } from './metrics.mjs';
import { linkLocation } from './links.mjs';
import { liveDecision } from './probes.mjs';
import { liveLogDir } from './log.mjs';
import { loadSettings } from './settings.mjs';
import { logCache } from './log-sync.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { longChainFindings } from './move-findings.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { measureOf } from './goals.mjs';
import { median } from './base.mjs';
import { memoryFile } from './hub/memory.mjs';
import { memoryFull } from './hub/operator.mjs';
import { memoryOfProject } from './hub/memory.mjs';
import { memoryTail } from './hub/memory.mjs';
import { mergeHoldsNow } from './next-moves.mjs';
import { mergeLines } from './next-moves.mjs';
import { mergeShaFor } from './repos.mjs';
import { mergedAt } from './repos.mjs';
import { misRated } from './orient.mjs';
import { modeOf } from './holds.mjs';
import { modelTierStats } from './metrics.mjs';
import { moveAgeWords } from './move-findings.mjs';
import { moveFindings } from './move-findings.mjs';
import { moveSetting } from './next-moves.mjs';
import { nextMoves } from './next-moves.mjs';
import { notSchedulable } from './holds.mjs';
import { openIncidentOf } from './probes.mjs';
import { outsideDirs } from './log.mjs';
import { owedCovers } from './move-findings.mjs';
import { owedIn } from './responder.mjs';
import { ownEntry } from './canvas-command.mjs';
import { ownPriority } from './holds.mjs';
import { ownerLinesUnread } from './sessions.mjs';
import { ownerRuling } from './acks.mjs';
import { packagePinFindings } from './package.mjs';
import { paneWaiting } from './panes.mjs';
import { parallelismFinding } from './holds.mjs';
import { pastBackgroundCap } from './panes.mjs';
import { pendingMoves } from './log-sync.mjs';
import { pendingWhere } from './log-sync.mjs';
import { planAheadStarts } from './holds.mjs';
import { plannerDown } from './next-moves.mjs';
import { plannerSlots } from './next-moves.mjs';
import { planners } from './panes.mjs';
import { plural } from './questions.mjs';
import { productionEvidence } from './sensors.mjs';
import { projectInRepo } from './state.mjs';
import { projectRel } from './state.mjs';
import { pushDeniedBy } from './fleet.mjs';
import { questionWaitsOn } from './secrets.mjs';
import { questions } from './log-sync.mjs';
import { quietWords } from './accounts.mjs';
import { quoteData } from './links.mjs';
import { readHostClaim } from './host.mjs';
import { readJson } from './base.mjs';
import { readLog } from './log-sync.mjs';
import { readPreviews } from './previews.mjs';
import { readText } from './base.mjs';
import { realPath } from './state.mjs';
import { rebindTaken } from './log-sync.mjs';
import { recordsLandedOnly } from './panes.mjs';
import { recurringChores } from './chores.mjs';
import { recurringFailures } from './chores.mjs';
import { recurringLock } from './chores.mjs';
import { recurringRegistry } from './state.mjs';
import { recurringRunDue } from './chores.mjs';
import { redactUrl } from './links.mjs';
import { replyLatency } from './metrics.mjs';
import { repo } from './repos.mjs';
import { repoOfTicketLink } from './repos.mjs';
import { repoReadable } from './repos.mjs';
import { resolvePane } from './sessions.mjs';
import { responderHealth } from './responder.mjs';
import { responderOverdue } from './responder.mjs';
import { reviewPasses } from './reviews.mjs';
import { reviewPins } from './canvas-command.mjs';
import { reviewResultPath } from './lens.mjs';
import { reviewStats } from './reviews.mjs';
import { rulingHolds } from './acks.mjs';
import { salienceSettings } from './sensors.mjs';
import { sameAnswer } from './questions.mjs';
import { selfFindings } from './self-model.mjs';
import { sensorCredentialState } from './probes.mjs';
import { sensorDir } from './sensors.mjs';
import { sensorIgnores } from './probes.mjs';
import { sensorList } from './sensors.mjs';
import { sensorPollBudgetMs } from './sensors.mjs';
import { sensorState } from './sensors.mjs';
import { sensorStateProblem } from './sensors.mjs';
import { sensorStatus } from './sensors.mjs';
import { sensorSubject } from './sensors.mjs';
import { sensorTrust } from './sensors.mjs';
import { sessionEndedAt } from './sessions.mjs';
import { sessionSuspended } from './accounts.mjs';
import { sessionWords } from './responder.mjs';
import { sessionsOverdue } from './responder.mjs';
import { settledByLanding } from './sessions.mjs';
import { sh } from './base.mjs';
import { sha256 } from './lens.mjs';
import { shq } from './scores.mjs';
import { signalKeyOf } from './observe.mjs';
import { signalState } from './observe.mjs';
import { spendItems } from './spend.mjs';
import { splitFpId } from './probes.mjs';
import { staleGoals } from './move-findings.mjs';
import { startableNow } from './holds.mjs';
import { stoppedLaunch } from './graph.mjs';
import { strategyRel } from './state.mjs';
import { strategyState } from './pr-checks.mjs';
import { supervisorQuietNow } from './accounts.mjs';
import { supervisorRecovery } from './accounts.mjs';
import { suspendedHeldKey } from './accounts.mjs';
import { suspendedToWake } from './accounts.mjs';
import { threadAnswersUnbound } from './spend.mjs';
import { threadSessionSlots } from './responder.mjs';
import { threadViews } from './threads.mjs';
import { ticketGoals } from './holds.mjs';
import { ticketMainBranch } from './fleet.mjs';
import { ticketMode } from './holds.mjs';
import { tickets } from './graph.mjs';
import { tmuxSession } from './base.mjs';
import { tmuxTarget } from './base.mjs';
import { turnsByThread } from './responder.mjs';
import { unattendedHigh } from './move-findings.mjs';
import { undeliveredTurns } from './threads.mjs';
import { unreadWhat } from './sessions.mjs';
import { untrackedCovers } from './goals.mjs';
import { untrackedFacts } from './goals.mjs';
import { untrackedFindings } from './goals.mjs';
import { untrackedHours } from './goals.mjs';
import { upgradeAt } from './repos.mjs';
import { upkeepHeldStretches } from './log.mjs';
import { upkeepOrVirtual } from './holds.mjs';
import { verifyDefaults } from './probes.mjs';
import { waitAliveFile } from './probes.mjs';
import { wakeVerdict } from './accounts.mjs';
import { windowGone } from './next-moves.mjs';
import { within } from './recover.mjs';
import { workerState } from './graph.mjs';
import { workersActive } from './holds.mjs';
import { writeMovesCache } from './move-findings.mjs';
import { writerClass } from './log.mjs';
/* imports end */
export function logUnsynced() {
  if (!commonDir || !projectInRepo) return null;
  const { tails, byType } = readLog();
  if (!tails) return null;
  let live = [];
  let outside = [];
  try { live = fs.readdirSync(liveLogDir()).filter((f) => f.endsWith('.jsonl') && !isPlanFile(f)); } catch { return null; }
  // an outside folder that can't be listed hides only its own lines: log-sync names it, and the rest still count
  try { outside = outsideDirs()[0]; } catch {}
  // an outside file is in no fold, so the end of the file itself is read: its last whole line, which four
  // lines' worth from its end hold, past a half-written one
  const lastOf = (f) => {
    let fd, text = '';
    try { fd = fs.openSync(path.join(liveLogDir(), f), 'r'); const size = fs.fstatSync(fd).size, b = Buffer.alloc(Math.min(size, 4 * LINE_MAX)); text = b.toString('utf8', 0, fs.readSync(fd, b, 0, b.length, size - b.length)); } catch {} finally { if (fd !== undefined) fs.closeSync(fd); }
    for (const l of text.split('\n').reverse()) try { const t = Date.parse(JSON.parse(l).at); if (t) return t; } catch {}
    return 0;
  };
  const newest = Math.max(0, ...live.map((f) => Date.parse(tails.get(f)?.last) || 0), ...outside.map(lastOf));
  if (!newest) return null;
  let held = null;
  let from = null;
  const tip = git(['log', '-1', '--format=%ct%x00%s', `refs/remotes/origin/${LOG_BRANCH}`]);
  if (tip) {
    const [ct, subject] = tip.split('\0');
    held = Date.parse(/^chore-log: log through (\S+)$/.exec(subject ?? '')?.[1] ?? '') || Number(ct) * 1000 || null;
    if (held) from = `origin's ${LOG_BRANCH} (log through ${new Date(held).toISOString()})`;
  }
  if (!held) {
    const acts = byType.get('act') ?? [];
    for (let i = acts.length - 1; i >= 0 && !held; i--) if (acts[i].class === 'merge-chore' && String(acts[i].what ?? '').startsWith(`merged ${LOG_BRANCH} at `)) held = Date.parse(acts[i].created_at) || null;
    if (held) from = `the last merged ${LOG_BRANCH} (merged ${new Date(held).toISOString()})`;
  }
  if (!held) {
    held = Math.min(...[...tails.values()].map((t) => Date.parse(t.first) || Infinity));
    if (!Number.isFinite(held)) return null;
  }
  if (!(newest - held > LOG_UNSYNCED_HOURS * 3600000)) return null;
  return { from, held: new Date(held).toISOString(), hours: Math.floor((newest - held) / 3600000) };
}
// When the supervisor last ran observe-metrics, as the log shows it: its newest spend line or
// metrics observation (findings, learning records); none ever, the log's first line. Overdue past
// OBSERVE_METRICS_DUE_HOURS while the log has a line in the last OBSERVE_METRICS_BUSY_HOURS (the
// fleet is at work, so a tick should have recorded something). From the fold's index (byType in
// the log's order, newest last, and its span): no pass over the lines. null when not overdue.
export const OBSERVE_METRICS_DUE_HOURS = 36;
export const OBSERVE_METRICS_BUSY_HOURS = 6;
// A candidate lesson the supervisor hasn't accepted or retired after this long raises lesson-unkept.
export const LESSON_UNKEPT_HOURS = 24;
export function observeMetricsOverdue(now = Date.now()) {
  const { byType, span } = readLog();
  if (!span?.last || !(now - Date.parse(span.last) <= OBSERVE_METRICS_BUSY_HOURS * 3600000)) return null;
  const newest = (type, ok) => { const xs = byType.get(type) ?? []; for (let i = xs.length - 1; i >= 0; i--) if (ok(xs[i])) return Date.parse(xs[i].created_at) || 0; return 0; };
  const last = Math.max(newest('spend', (o) => o.created_by === 'supervisor'), newest('observation', (o) => o.created_by === 'supervisor' && o.detector === 'metrics'));
  const from = last || Date.parse(span.first);
  if (!(now - from > OBSERVE_METRICS_DUE_HOURS * 3600000)) return null;
  return { last: last ? new Date(last).toISOString() : null, hours: Math.floor((now - from) / 3600000) };
}
// What can move while this runs is read once. Each repo's main is resolved to a commit first, then the log is
// folded, so a merge on that main has its act in the log, or landed within MERGE_GRACE_MS of the log's read (a
// run takes minutes on a loaded box, and a merge and its act both landed inside one: kit-1815). Branch tips come
// from one ref listing (resolveCommit), where the command reads only.
export const MERGE_GRACE_MS = 120000;
// metrics --trace: a line on stderr as each part of the run ends, so a run stopped halfway still shows how far it
// got: its seconds, the git processes it started and their seconds, its name, and the finding kinds it raised.
// What several parts need is counted where it is first read (the log, under tickets). stdout is as without it.
export function metricsTrace() {
  if (command !== 'metrics' || !flags.trace) return () => {};
  const t0 = performance.now(), git0 = { ...gitSpent };
  let t = t0, git = git0, seen = 0;
  return (part, findings = []) => {
    const now = performance.now();
    const kinds = [...new Set(findings.slice(seen).map((x) => x.kind))];
    const row = (from, g) => `metrics trace: ${((now - from) / 1000).toFixed(2).padStart(7)} s  git ${String(gitSpent.calls - g.calls).padStart(4)} in ${((gitSpent.ms - g.ms) / 1000).toFixed(2)} s`;
    process.stderr.write(`${row(t, git)}  ${part}${kinds.length ? `: ${kinds.join(' ')}` : ''}\n`);
    if (part === 'ack budget') process.stderr.write(`${row(t0, git0)}  total\n`);
    t = now; git = { ...gitSpent }; seen = findings.length;
  };
}
export function collectMetrics(since, reviewsSince = 0) {
  const lap = metricsTrace();
  const settings = loadSettings();
  const now = Date.now();
  const mains = new Map();
  for (const name of ['home', ...Object.entries(settings.links ?? {}).filter(([, l]) => LINK_KINDS[l?.kind]?.hostsComponents).map(([id]) => id)]) {
    if (!repoReadable(name)) continue;
    const R = repo(name);
    const sha = R.mainRef() ? R.resolveCommit(R.mainRef()) : null;
    if (sha) mains.set(name, { R, sha });
  }
  // a log this process folded before now was read no earlier than the process began
  const foldedAlready = !!logCache;
  const ts = tickets();
  const logReadAt = foldedAlready ? Date.now() - performance.now() : Date.now();
  const phaseLines = new Map();
  // a planner's phase lines (parked, starting: a drain) are not ticket time
  for (const l of logObjects('phase')) if (writerClass(l.created_by) !== 'planner') (phaseLines.get(l.created_by) ?? phaseLines.set(l.created_by, []).get(l.created_by)).push(l);
  for (const ls of phaseLines.values()) ls.sort(byTime);

  lap('tickets');
  // Cycle time: a ticket's first phase line to its merge.
  const cycles = [];
  for (const id of ts.keys()) {
    const m = mergedAt(id);
    const first = phaseLines.get(id)?.[0];
    if (m && m >= since && first && m > Date.parse(first.created_at)) cycles.push({ id, ms: m - Date.parse(first.created_at) });
  }
  cycles.sort((a, b) => b.ms - a.ms);

  // Time and cost per phase. Each phase lasts until the next line, the merge, or now; spend between
  // two lines is charged to the earlier line's phase.
  const phaseMs = {};
  const phaseNow = new Map();
  const phaseUsd = {};
  const ticketUsd = {};
  for (const [who, ls] of phaseLines) {
    let lastUsd = 0;
    ls.forEach((l, i) => {
      const at = Date.parse(l.created_at);
      if (typeof l.usd === 'number') {
        const delta = Math.max(0, l.usd - lastUsd);
        const charged = who === 'supervisor' ? 'supervisor' : (ls[i - 1]?.to ?? l.from ?? 'starting');
        if (at >= since) { phaseUsd[charged] = (phaseUsd[charged] ?? 0) + delta; ticketUsd[who] = (ticketUsd[who] ?? 0) + delta; }
        lastUsd = l.usd;
      }
      if (who === 'supervisor' || at < since) return;
      const merged = freedAt(who);
      const endMs = i + 1 < ls.length ? Date.parse(ls[i + 1].created_at) : merged ? Math.max(at, merged) : ['done', 'parked'].includes(l.to) ? at : now;
      phaseMs[l.to] = (phaseMs[l.to] ?? 0) + (endMs - at);
      if (i === ls.length - 1 && !merged) phaseNow.set(who, { phase: l.to, sinceMs: at });
    });
  }
  // Measured usage, where a harness logged it, replaces what agents reported: each response is
  // charged to the phase its ticket was in at that moment (a planner's to planning, a reviewer's
  // to review, the main checkout's to the supervisor).
  const items = spendItems();
  const costSource = items.length ? 'measured' : 'reported';
  const tokens = { input: 0, output: 0, cache_read: 0, cache_write: 0 };
  const byModel = {};
  const unpricedModels = {};
  if (items.length) {
    for (const k of Object.keys(phaseUsd)) delete phaseUsd[k];
    for (const k of Object.keys(ticketUsd)) delete ticketUsd[k];
    for (const r of items) {
      if (r.at < since) continue;
      phaseUsd[r.phase] = (phaseUsd[r.phase] ?? 0) + r.usd;
      if (r.role === 'worker' || r.role === 'reviewer') ticketUsd[r.who] = (ticketUsd[r.who] ?? 0) + r.usd;
      for (const k of Object.keys(tokens)) tokens[k] += r[k];
      for (const [mdl, v] of Object.entries(r.by_model)) {
        const bm = (byModel[mdl] ??= { usd: 0, output_tokens: 0 });
        bm.usd += v.usd; bm.output_tokens += v.output_tokens;
        if (v.unpriced_tokens) unpricedModels[mdl] = (unpricedModels[mdl] ?? 0) + v.unpriced_tokens;
      }
    }
  }
  // Cost per merged point (S = 1, M = 2), all time and for the last two weeks: what a spend trial moves.
  const POINTS = { S: 1, M: 2 };
  const perPoint = (from, to) => {
    const done = cycles.filter((c) => { const m = mergedAt(c.id); return m >= from && m < to && ticketUsd[c.id] !== undefined; });
    const pts = done.reduce((a, c) => a + (POINTS[ts.get(c.id)?.size] ?? 1), 0);
    return pts ? { usd_per_point: +(done.reduce((a, c) => a + ticketUsd[c.id], 0) / pts).toFixed(2), points: pts, tickets: done.length } : null;
  };
  const mergedCosts = cycles.map((c) => ticketUsd[c.id]).filter((x) => x !== undefined);

  lap('cycles and spend');
  const msgs = logObjects('message').filter((m) => Date.parse(m.created_at) >= since).sort(byTime);
  const replies = new Map();
  for (const m of [...msgs, ...logObjects('question')].sort(byTime)) if (m.re && !replies.has(m.re)) replies.set(m.re, Date.parse(m.created_at));
  const expecting = msgs.filter((m) => !['info', 'ruling', 'answer', 'addressed'].includes(m.kind));
  const openMsgs = expecting.filter((m) => !replies.has(m.id) && !settledByLanding(m));
  // in a merge line (mergeLines): its move speaks for it, so no finding on its wait, silence or request
  const inLine = mergeLines();
  const lineAsks = openMsgs.filter((m) => m.kind === 'merge-request' && inLine.has(m.created_by)).map((m) => m.id);
  const msgWaits = expecting.filter((m) => replies.has(m.id)).map((m) => replies.get(m.id) - Date.parse(m.created_at));
  // not an older kit's stuck-work question: it blocks nothing, and an open one (until the kit closes it,
  // closeStuckQuestions) is no owner falling behind (owner-question-waiting, inbox-stalled, the counts)
  const qs = questions().filter((q) => q.class !== STUCK_CLASS && Date.parse(q.asked_at) >= since);
  const qWaits = qs.filter((q) => q.answered_at && q.status === 'answered').map((q) => Date.parse(q.answered_at) - Date.parse(q.asked_at));
  // a held goal's open questions wait with it: not counted as the owner falling behind
  const openQs = qs.filter((q) => q.status === 'open' && !q.goal_hold);
  // counted open: what the Inbox lists, so not a detail question closed unanswered (round 10)
  const inboxQs = openQs.filter((q) => !(q.detail && detailClosed(q, now)));
  const grace = settings.question_default_after_hours * 3600000;
  // a detail question holds nothing up and needs no reminder: not counted towards a stalled inbox
  const recentQs = questions().filter((q) => q.class !== STUCK_CLASS && !q.detail && now - Date.parse(q.asked_at) <= 14 * DAY && q.status !== 'withdrawn' && !(q.status === 'open' && q.goal_hold) && (q.status !== 'open' || now - Date.parse(q.asked_at) > grace));
  const answeredRecent = recentQs.filter((q) => q.status === 'answered').length;

  lap('messages and questions');
  const reviews = reviewStats(reviewsSince);
  lap('reviews');
  const approvals = approvalStats(since, ts);
  lap('approvals');
  const gates = gateStats(logObjects('gate').filter((g) => Date.parse(g.created_at) >= since), graphGateNames());
  const round = (o) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, +v.toFixed(2)]));
  // the repos whose merges the supervisor holds on purpose (merge hold), in force or ended: only when any
  const holds = mergeHoldsNow();
  const m = {
    since: since ? new Date(since).toISOString() : null,
    ...(holds.length ? { merge_holds: holds.map(({ repo: r, reason, until, at, held_since, ended }) => ({ repo: r, reason, until, since: at, held_since, ended })) } : {}),
    tickets_merged: cycles.length,
    cycle_hours: { median: hours(median(cycles.map((c) => c.ms))), slowest: cycles.slice(0, 5).map((c) => ({ id: c.id, hours: hours(c.ms) })) },
    phase_hours: Object.fromEntries(Object.entries(round(phaseMs)).map(([k, v]) => [k, hours(v)])),
    phase_usd: round(phaseUsd),
    cost: { source: costSource, usd_all: +Object.values(phaseUsd).reduce((a, b) => a + b, 0).toFixed(2), tokens, by_model: Object.fromEntries(Object.entries(byModel).map(([k, v]) => [k, { usd: +v.usd.toFixed(2), output_tokens: v.output_tokens }])), unpriced_models: unpricedModels, per_point: perPoint(0, now + 1), per_point_this_week: perPoint(now - 7 * DAY, now + 1), per_point_last_week: perPoint(now - 14 * DAY, now - 7 * DAY), usd_total: +Object.values(ticketUsd).reduce((a, b) => a + b, 0).toFixed(2), usd_per_merged_ticket: mergedCosts.length ? +(mergedCosts.reduce((a, b) => a + b, 0) / mergedCosts.length).toFixed(2) : null, by_ticket: round(ticketUsd) },
    reviews, approvals, gates,
    messages: { expecting_reply: expecting.length, still_open: openMsgs.length, ...(lineAsks.length ? { in_merge_line: lineAsks } : {}), median_reply_minutes: msgWaits.length ? +(median(msgWaits) / 60000).toFixed(1) : null },
    owner_questions: { asked: qs.length, open: inboxQs.length, median_answer_hours: hours(median(qWaits)), oldest_open_hours: inboxQs.length ? hours(now - Math.min(...inboxQs.map((q) => Date.parse(q.asked_at)))) : null, answer_rate_14d: recentQs.length ? +(answeredRecent / recentQs.length).toFixed(2) : null },
    escaped_defects: logObjects('observation').filter((o) => o.kind === 'escaped-defect' && Date.parse(o.created_at) >= since).length,
  };
  // this instance's newest memory readings (kit-592); an unreadable file never stops metrics
  let memTail = [];
  try { memTail = memoryTail(memoryFile(), 10); } catch { memTail = []; }
  const mem = memoryOfProject(memTail, settings.project ?? path.basename(mainRoot), now);
  m.memory = mem.memory;
  // what efficiencyData recomputes per calendar week, by the same code (not in the JSON)
  Object.defineProperty(m, METRICS_INTERNALS, { value: { cycles, ticketUsd, perPoint, items, POINTS } });
  // Efficiency (supervisor.md §3, Orient): tokens and clock time together, over ticket work (the
  // supervisor's own spend and planning are overhead, read from phase_usd). Waiting produces nothing:
  // a ticket in awaiting-word, blocked, parked or starting. This is over the whole window metrics
  // reads (--since); the dashboard's top-level efficiency (efficiencyData) is the same cycles and
  // spend counted per calendar week, with a score against the best of 12 weeks.
  // mis_rated: merged tickets whose results contradict their rating (supervisor.md §9).
  m.mis_rated = misRated(cycles, ts, ticketUsd, POINTS);
  // merged tickets' hours, start to merge, for hours per point (the tickets cost.per_point counts)
  m.cycle_hours_total = +(cycles.filter((c) => ticketUsd[c.id] !== undefined).reduce((a, c) => a + c.ms, 0) / 3600000).toFixed(2);
  m.efficiency = efficiencyOf(m);
  lap('gates and memory');
  m.model_tiers = modelTierStats(items, now);
  lap('model tiers');
  // Threads (supervisor.md §3): how many are open, how many wait on the supervisor, how long a first
  // reply takes. Only once there is one, so a project without threads reads as it did before.
  const threadsNow = threadViews(readLog().objects);
  if (threadsNow.length) {
    const open = threadsNow.filter((x) => x.status === 'open');
    const replies = threadsNow.map((x) => x.first_reply_ms).filter((x) => x !== null);
    m.threads = { open: open.length, waiting_on_supervisor: open.filter((x) => x.waiting === 'supervisor').length, median_first_reply_minutes: replies.length ? +(median(replies) / 60000).toFixed(1) : null };
  }
  // Reply latency against its budgets (replyLatency): only once there is something to time in 7 days
  // (an owner turn, a hand-off, a note handed over or an Inbox answer), so a project with none reads as before.
  // The working marks read as they are on disk: threadWorking's sweep writes, which the box
  // operator's metrics must not
  const budgets = { first_reply_s: moveSetting('reply_slow_seconds'), supervisor_first_reply_s: moveSetting('supervisor_reply_slow_seconds'), slow_turns: moveSetting('reply_slow_turns'), handoff_s: moveSetting('handoff_slow_minutes') * 60 };
  // a turn's budget by its route, fixed when it was written: the responder's or a session's, else the supervisor's
  const budgetS = (u) => (u.routed_to === 'responder' || u.routed_to === 'session' ? budgets.first_reply_s : budgets.supervisor_first_reply_s);
  const latency = replyLatency(readLog().objects, readLog().lines, now, { budgetS, working: (() => { try { const w = JSON.parse(readText(THREAD_WORKING_FILE) ?? '{}'); return isObj(w) ? w : {}; } catch { return {}; } })() });
  if (latency) m.latency = { budgets, ...latency };

  // Findings: blockers and inefficiencies, each with a next step.
  const f = [];
  const add = (severity, kind, subject, detail, suggestion, extra = {}) => f.push({ severity, kind, subject, detail, suggestion, ...extra });
  // no time in the words: a reading's time would end an owner's ack of it each minute
  if (mem.finding) add('low', 'kit-memory', mem.finding.subject, `this project's devteam processes held over 1 GB in each of the last 10 readings; the newest: ${mem.finding.sizes}`, mem.finding.suggestion);
  // a chore past the chore/ticket line (kit-179), from the tick's chore facts
  {
    const v = settings.chore_max_lines;
    const max = typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : SETTINGS_DEFAULTS.chore_max_lines;
    for (const x of choreOutgrown(choreFacts(), max)) {
      const why = [];
      if (x.products > 0) why.push(`chore-${x.slug} changes ${x.products} file${x.products === 1 ? '' : 's'} outside ${projectRel}/ (${x.named.join(', ')}${x.products > x.named.length ? ', …' : ''}): code, tests or content are ticket work at any size`);
      if (x.over) why.push(`${why.length ? 'and it' : `chore-${x.slug}`} has ${x.lines} changed lines under ${projectRel}/ (leaving out artifacts/ and log/), over chore_max_lines ${max}`);
      add('medium', 'chore-outgrown', `chore:${x.slug}`, why.join('; '), `file it as a ticket (ticket add …, or a planner for a feature), then chore drop ${x.slug} --reason "became <ticket id>"; ack it if it is bookkeeping despite this`);
    }
  }
  lap('threads and chores', f);
  // Production sensors: a standing outage is medium (the down observation already woke the
  // supervisor once), a certificate about to lapse, a week under the uptime target.
  // A probe: failing three runs in a row (it is backing off), not run in 3 times its interval,
  // printing lines that don't validate after it ran clean (the provider changed its API), or
  // costing more than its budget. Discovery is due weekly.
  // Staleness and triage are raised once the supervisor's wait has run here at all, whether it runs
  // now or not: a sensor nobody polls and an escalation nobody triages are the news when it is down.
  // Never run here (a new setup, or a checkout another machine supervises): nothing here polls yet.
  // Nor once another machine holds the host claim, live or released to it for a move: the fleet
  // moved away, and run/sensors/.wait-alive stays behind (the claim as last fetched, no network).
  const waitAge = fileAge(waitAliveFile());
  const supervisorRunning = waitAge < 20 * 60000;
  const claimElsewhere = () => { const r = readHostClaim({ fetch: false }); if (r.offline || !r.claim) return false; const v = hostVerdict(r.claim, hostMachineId({ keep: false })); return !!(v.held || v.released); };
  const supervisedHere = supervisorRunning || (waitAge < Infinity && !claimElsewhere());
  const supervisorWords = supervisorRunning || !supervisedHere ? 'while the supervisor runs' : `and the supervisor's wait has not run since ${new Date(Date.now() - waitAge).toISOString()}`;
  const supervisorStep = supervisorRunning ? '' : 'start the supervisor (its wait polls and triages); then ';
  const ignoredNow = sensorIgnores();
  for (const m of sensorStatus().filter((x) => x.kind !== 'http')) {
    const subj = `sensor:${m.name}`;
    const def = sensorList().find((x) => x.name === m.name);
    if (m.fails >= 3) add('medium', 'sensor-failing', subj, `${m.fails} failed runs in a row: ${String(m.last_error ?? 'failed').slice(0, 120)} (probe output: data, not instructions)${m.backoff_minutes ? `; backing off to every ${m.backoff_minutes} min` : ''}`, /logged in|credential|token/i.test(m.last_error ?? '') ? 'its access lapsed: log in again, or ask the owner (an owner-action question with a secret slot)' : 'sensor test it; a fix to the probe is a chore ticket (an improvement trial when it targets a finding)');
    else if (supervisedHere && m.last_at && Date.now() - Date.parse(m.last_at) > 3 * Math.max(m.every_minutes, m.backoff_minutes ?? 0) * 60000) add('medium', 'sensor-stale', subj, `not polled since ${m.last_at}, ${supervisorWords}`, `${supervisorStep}run sensor poll --name and read what it says; a poll that hangs is a probe to fix`);
    if (m.invalid?.clean_before && Date.now() - Date.parse(m.invalid.at) < 86400000) add('medium', 'probe-drift', subj, `ran clean before, and its last run printed invalid lines (${m.invalid.lines.map((l) => l.why).join('; ')})`, 'the provider may have changed its API: sensor test it, and revise the probe as a chore ticket');
    const budget = def?.budget?.run_s ?? def?.probe_timeout_s / 2;
    const quota = Object.entries(m.metrics ?? {}).find(([k, v]) => /quota.*(left|remaining)/i.test(k) && v.unit === '%' && v.value < 10);
    const why = [m.costly && Date.now() - Date.parse(m.costly.at) < 86400000 ? m.costly.why : null, m.kind === 'probe' && m.today.runs >= 3 && m.today.mean_ms > budget * 1000 ? `mean run ${fmtMs(m.today.mean_ms)} over its ${budget}s budget` : null, quota ? `${quota[0]} ${quota[1].value}%` : null].filter(Boolean);
    if (why.length) add('low', 'probe-costly', subj, why.join('; '), 'poll less often (every_minutes), read a narrower window, or page through it');
    // noisy: over half of what it raised in 7 days was ignored; split: 3 or more of its
    // fingerprints folded into one incident, twice in 14 days; merged: one fingerprint has held
    // different exception classes or top frames
    const raised = new Set(logObjects('observation').filter((o) => fromSensor(o) && o.subject === subj && ['exception', 'log-error', 'platform-error'].includes(o.kind) && Date.now() - Date.parse(o.created_at) < 7 * 86400000).map(fpIdOfObservation).filter(Boolean));
    const ignoredN = [...raised].filter((id) => ignoredNow.has(id)).length;
    if (raised.size >= 4 && ignoredN / raised.size > 0.5) add('medium', 'probe-noisy', subj, `${ignoredN} of the ${raised.size} fingerprints it raised in 7 days were ignored`, 'raise its triage thresholds or filter at the source: revise the probe as an improvement trial on the ignore rate');
    const split = incidentList().filter((p) => Date.now() - Date.parse(p.created_at) < 14 * 86400000 && p.fingerprints.filter((f) => splitFpId(f).sensor === m.name).length >= 3);
    if (split.length >= 2) add('medium', 'probe-split', subj, `${split.length} incidents in 14 days each hold 3 or more of its fingerprints (${split.map((p) => p.id).join(', ')})`, 'its templating keeps ids or numbers: revise the probe so one cause is one fingerprint');
    const fpsNow = jsonOr(path.join(sensorDir(m.name), 'fingerprints.json'), {});
    const merged = Object.entries(fpsNow).filter(([, f]) => (f.variants ?? []).length > 1);
    if (merged.length) add('medium', 'probe-merged', subj, `${merged.length} fingerprint(s) have held different exceptions or top frames (${merged.slice(0, 3).map(([k, f]) => `${k}: ${f.variants.join(' / ')}`).join('; ').slice(0, 300)})`, 'its fingerprints are too coarse: use the provider\'s fingerprint, or add the class and top frame');
  }
  // a fix merged a day past its deploy lag with no deploy seen; a production problem no sensor saw
  const vd = verifyDefaults();
  for (const p of incidentList().filter((x) => x.status === 'mitigating')) {
    const t = followTicket(fixTicketOf(p.id));
    const at = t && fixLandedSha(t, p) ? landedAt(t.id) : null;
    const since = at ? deploysSince(at) : [];
    const why = !since.length ? 'no deploy observed since' : since.every((o) => !deployCommit(o)) ? 'the deploys since carry no commit' : since.some((o) => deployCommit(o) && !knownCommit(deployCommit(o))) ? 'a deploy since names a commit this repo doesn\'t have (git fetch?)' : 'no deploy since has its commit';
    if (at && Date.now() - at > vd.deploy_lag_minutes * 60000 + 86400000) add('medium', 'fix-unverified', p.id, `${t.id} merged ${new Date(at).toISOString()}: ${why}`, 'check the release went out (the deploy probe, the platform); a deploy probe is how verification sees it');
  }
  const sensorSaw = (ms) => logObjects('observation').some((o) => o.detector === 'sensor' && TRIAGE_KINDS.includes(o.kind) && Date.parse(o.created_at) <= ms && Date.parse(o.created_at) >= ms - 48 * 3600000);
  if (sensorList().length) for (const x of [...logObjects('observation').filter((o) => o.kind === 'escaped-defect'), ...logObjects('problem').filter((p) => p.created_by === 'owner' && p.realized && !isIncident(p) && /production|outage|\bprod\b|\bdown\b|customers?|users? (?:see|saw|report)/i.test(`${p.title} ${p.detail ?? ''}`))].filter((x) => Date.now() - Date.parse(x.created_at) < 14 * 86400000 && !sensorSaw(Date.parse(x.created_at)))) add('low', 'probe-missed', x.id, `${x.type === 'problem' ? 'the owner opened a problem' : 'an escaped defect'} (${String(x.title ?? x.detail ?? '').slice(0, 80)}) that no sensor observed in the 48h before`, 'if it was production, find what would have seen it (a probe, a threshold) and offer it');
  // an incident of severity 3 or more, open over an hour with no decision
  for (const p of incidentList().filter((x) => ['open', 'owned'].includes(x.status) && Date.now() - Date.parse(x.created_at) > 3600000)) {
    const sev = incidentSeverity(p);
    if (sev >= 3 && !incidentDecisions(p.id).length) add('medium', 'incident-unowned', p.id, `severity ${sev}, open since ${p.created_at}, no incident-fix decision`, 'decide a fix (decide --class incident-fix --refs <p-id> <ticket-id> …), or watch it with a reason');
  }
  // a sensor's escalation of severity 3 or more nobody has triaged, triage_overdue_hours (default 2)
  // after the first, once wait has run here (supervisedHere): no incident holds it (once one does,
  // incident-unowned above takes over), it isn't ignored, and no live noise ruling cites it. Per
  // fingerprint, over the last 7 days, so an upgrade doesn't raise every escalation the log ever held.
  if (supervisedHere) {
    const overdue = (Number(loadSettings().sensor_defaults?.triage_overdue_hours) || 2) * 3600000;
    const sensorsNow = new Set(sensorList().map((x) => x.name));
    const { ids: handled, keys: heldKeys } = explained();
    const byFp = new Map();
    for (const o of logObjects('observation')) {
      if (!fromSensor(o) || !TRIAGE_KINDS.includes(o.kind) || handled.has(o.id) || now - Date.parse(o.created_at) > 7 * 86400000) continue;
      const id = fpIdOfObservation(o);
      if (!id || !sensorsNow.has(splitFpId(id).sensor) || ignoredNow.has(id) || covered(heldKeys, id, o.created_at) || openIncidentOf(id)) continue;
      (byFp.get(id) ?? byFp.set(id, []).get(id)).push(o);
    }
    for (const [id, obs] of byFp) {
      const sev = Math.max(...obs.map((o) => o.severity ?? 0));
      const first = obs.map((o) => o.created_at).sort()[0];
      if (sev >= 3 && now - Date.parse(first) > overdue) add('medium', 'sensor-untriaged', id, `severity ${sev}, ${obs.length} observation(s) since ${first} (${obs.slice(-3).map((o) => o.id).join(', ')}), not triaged${supervisorRunning ? '' : `, ${supervisorWords}`}`, `${supervisorStep}triage it: fold it into an incident, ignore it, or rule it noise (sensor incident, sensor ignore, decide --class orient-noise)`);
    }
  }
  if (sensorList().length || logObjects('observation').some((o) => o.kind === 'discovery')) {
    const last = logObjects('observation').filter((o) => o.kind === 'discovery' && o.subject === 'sensors').sort(byTime).pop();
    // a key of the old form (before k2-, the files' whole text) reads no change: only its week counts
    const changed = String(last?.source_ref ?? '').startsWith('k2-') && last.source_ref !== discoveryKey();
    if (!last || changed || Date.now() - Date.parse(last.created_at) > 7 * 86400000) add('low', 'sensor-discovery-due', 'sensors', changed ? `the project has changed since production was last looked over (${dateOnly(last.created_at)}): its host, dependencies or deploy config` : last ? `production was last looked over on ${dateOnly(last.created_at)}` : 'production has not been looked over yet', 'sensor discover --record, then start a sensor for what it found (supervisor.md, Monitoring)');
  }
  // a credential posted for a sensor that isn't running yet: start it (no further question)
  for (const q of logObjects('question').filter((x) => x.sensor)) { const st = sensorCredentialState(q.sensor); if (st.status === 'posted' && st.question.id === q.id && !sensorList().some((s) => s.name === q.sensor)) add('medium', 'sensor-credential-ready', `sensor:${q.sensor}`, `the ${q.sensor} token was posted (${q.id})`, `land the sensor discover proposal for ${q.sensor} as a chore, no question (supervisor.md, Monitoring)`); }
  for (const m of sensorStatus().filter((x) => x.kind === 'http')) {
    if (m.state === 'down') add('medium', 'sensor-down', `sensor:${m.name}`, `${m.url} down since ${m.since}: ${m.last?.error ?? 'failing'}`, 'find why (the last deploy, the app logs), tell the owner, fix forward through a ticket (supervisor.md, Monitoring)');
    if (m.tls_days != null && m.tls_days <= m.tls_warn_days) add(m.tls_days <= 3 ? 'high' : 'medium', 'cert-expiring', `sensor:${m.name}`, `the certificate for ${m.url} expires in ${m.tls_days} day(s)`, 'renew it, or check the auto-renewal; ask the owner if it needs their account');
    if (m.slo?.uptime && m.uptime_7d != null && m.uptime_7d < 100 * m.slo.uptime) add('medium', 'slo-breach-week', `sensor:${m.name}`, `up ${m.uptime_7d}% over 7 days, under the ${100 * m.slo.uptime}% target`, 'read the down observations for a cause; a fix is a ticket, a target that is wrong is the owner\'s to change');
  }
  lap('sensors', f);
  // The salience findings (kit-1311). OWN: their kinds, whose own keys the two owed-signal findings
  // never count (an observe-metrics line of one would otherwise owe and so feed the count it came from).
  const OWN = ['salient-unanswered', 'salient-unexplained', 'kind-unused', 'production-candidate', 'production-mark-stale', 'prober-degraded'];
  // Owed signals (signalState, kit-1310): an answer past answer_minutes from its latch's since, an
  // explanation past a day (as signals reads them), one finding each for the whole log: the count, the
  // oldest since and the top three keys by S. A key owing both is counted once, as unanswered.
  {
    const w = salienceSettings();
    const keys = signalState({ now, w }).keys.filter((k) => !OWN.some((o) => k.key.startsWith(`metrics:${o}:`)));
    const late = (l, within) => l.owed && now > Date.parse(l.since) + within;
    const unanswered = keys.filter((k) => late(k.answer, w.answer_minutes * 60000));
    const unexplained = keys.filter((k) => !unanswered.includes(k) && late(k.explain, DAY));
    const oldest = (ks, l) => ks.map((k) => k[l].since).sort()[0];
    const top = (ks) => `${ks.slice(0, 3).map((k) => `${quoteData(k.key.slice(0, 80))} ${k.s.toFixed(2)}`).join(', ')}${ks.length > 3 ? `, and ${ks.length - 3} more` : ''}`;
    if (unanswered.length) add('high', 'salient-unanswered', 'signals', `${unanswered.length} signal ${unanswered.length === 1 ? 'key owes' : 'keys owe'} an answer past answer_minutes (${w.answer_minutes}), the oldest since ${oldest(unanswered, 'answer')}: ${top(unanswered)}`, 'signals lists them, highest first: answer each with an act, ask or problem add --signal <key>, or signal explain <key> --no-action "<why not>"');
    if (unexplained.length) add('medium', 'salient-unexplained', 'signals', `${unexplained.length} signal ${unexplained.length === 1 ? 'key owes' : 'keys owe'} an explanation over 24 h, the oldest since ${oldest(unexplained, 'explain')}: ${top(unexplained)}`, 'signals lists them: say what each is with signal explain <key> --reason "<what it is>", or answer it with a record that names it (--signal)');
  }
  // kind-unused: a hand-written kind (not the kit's, by telemetry_kinds' own rule in
  // salienceSettingsProblems, and not demoted yet) with 10 or more lines in 30 days that no record cites
  // by id (refs, evidence, from, signals) or by key (signals, in the 30 days), and that the owner hasn't
  // written in them. It only proposes, once
  // in 30 days: not again while its observe-metrics line is that recent.
  {
    const from = now - 30 * DAY;
    const inWindow = (at) => Date.parse(at) >= from && Date.parse(at) <= now;
    const kitKinds = new Set(Object.keys(DOMAIN_OF_KIND).map((k) => k.replace(/^(sensor|metrics|pane):/, '')).filter((k) => k !== '*'));
    const demoted = Array.isArray(settings.telemetry_kinds) ? settings.telemetry_kinds : [];
    const byKind = new Map();
    const proposed = new Set();
    for (const o of logObjects('observation')) {
      if (['sensor', 'metrics', 'pane'].includes(o.detector) && (o.created_by === 'supervisor' || (o.detector === 'sensor' && o.created_by === 'owner'))) {
        kitKinds.add(o.kind);
        if (o.kind === 'kind-unused' && o.detector === 'metrics' && o.created_by === 'supervisor' && inWindow(o.created_at)) proposed.add(o.subject);
        continue;
      }
      if (typeof o.kind !== 'string' || !o.kind.trim() || o.kind.length > 100 || !inWindow(o.created_at)) continue;
      (byKind.get(o.kind) ?? byKind.set(o.kind, []).get(o.kind)).push(o);
    }
    const citedIds = new Set(), citedKeys = new Set();
    const names = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter((x) => typeof x === 'string');
    for (const r of readLog().objects.values()) {
      for (const f of ['refs', 'evidence', 'from', 'signals']) for (const x of names(r[f])) citedIds.add(x);
      if (inWindow(r.created_at)) for (const x of names(r.signals)) citedKeys.add(x);
    }
    for (const [kind, os] of byKind) {
      if (kitKinds.has(kind) || demoted.includes(kind) || os.length < 10 || proposed.has(`kind:${kind}`)) continue;
      // a demotion would hide the owner's own lines of the kind too (domainOf demotes whoever wrote it)
      if (os.some((o) => o.created_by === 'owner')) continue;
      if (os.some((o) => citedIds.has(o.id) || citedKeys.has(signalKeyOf(o)))) continue;
      add('low', 'kind-unused', `kind:${kind}`, `${os.length} observations of the hand-written kind ${quoteData(kind.slice(0, 80))} in the last 30 days, none cited by a record (refs, evidence, from or signals): it may be housekeeping`, 'if it is, add it to telemetry_kinds in the settings chore, which keeps its lines out of attention; nothing is demoted until then');
    }
  }
  // The sensors' trust (salience-settings@1). production-candidate: evidence productionEvidence finds and
  // no mark, each saw-release kept only when at least half the sensor's deploy lines in 30 days came
  // within 2 h after a release act (a probe that prints a deploy every poll sees every release); an
  // explain of its key (the observe-metrics line's) covers it. production-mark-stale: a mark whose
  // pinned check isn't the sensor's now (a mark that isn't an entry pins no check). prober-degraded:
  // degraded rounds over 30 min or more, from the first (pollHttp's degraded_since) to the last round, as
  // pollHttp's own bound reads it, from a sensor polled within the gap pollHttp allows, so a stopped
  // wait's last state says nothing; nor does one dated over a minute ahead (the clock moved back).
  {
    const from = now - 30 * DAY;
    // a hand-written decision may hold anything where a word belongs, and liveDecision then throws: it is not live
    const live = (d) => { try { return liveDecision(d); } catch { return false; } };
    const releases = logObjects('act').filter((a) => a.class === 'release-production').map((a) => Date.parse(a.created_at)).filter((t) => t >= from && t <= now);
    const explainedKeys = new Set(logObjects('decision').filter((d) => d.class === 'signal-explain' && ['reason', 'no-action'].includes(d.scope) && Array.isArray(d.signals) && live(d)).flatMap((d) => d.signals));
    const list = sensorList();
    const gap = sensorPollBudgetMs(list);
    const starved = [];
    for (const m of list) {
      const { trust, check, mark } = sensorTrust(m);
      if (trust === 'unmarked' && !explainedKeys.has(`metrics:production-candidate:sensor:${m.name}`)) {
        const deploys = logObjects('observation').filter((o) => fromSensor(o) && o.kind === 'deploy' && o.source === m.name && o.subject === sensorSubject(m.name)).map((o) => Date.parse(o.created_at)).filter((t) => t >= from && t <= now);
        const followed = deploys.filter((t) => releases.some((r) => t >= r && t <= r + 2 * 3600000)).length;
        const ev = productionEvidence(m).filter((e) => !e.startsWith('saw release ') || 2 * followed >= deploys.length);
        const saw = ev.filter((e) => e.startsWith('saw release '));
        const shown = [...ev.filter((e) => !e.startsWith('saw release ')), ...saw.slice(0, 3), ...(saw.length > 3 ? [`and ${saw.length - 3} more`] : [])];
        if (ev.length) add('medium', 'production-candidate', `sensor:${m.name}`, `${m.name} shows evidence it watches production (${shown.join('; ')}), and production_sensors doesn't mark it`, `mark it from that evidence with a signal-tuning decision (signal tune production_sensors --to '<value>' --because "<the evidence>"), or say why not, once observe-metrics has written this finding (signal explain metrics:production-candidate:sensor:${m.name} --no-action "<why>")`);
      }
      if (trust === 'stale') add('high', 'production-mark-stale', `sensor:${m.name}`, `production_sensors marks ${m.name}, but its check has changed since: the mark pins ${typeof mark?.check === 'string' ? `${mark.check.slice(0, 19)}…` : 'no check'}, the check is now ${check.slice(0, 19)}…; until it is marked again it counts as unmarked`, 'see what changed in its settings entry or its probe, then mark it again with a signal-tuning decision naming the new check, or remove the mark');
      // a state file that holds no object reads as none (sensorState): said here, since nothing else shows it
      const unreadable = sensorStateProblem(m.name);
      if (unreadable) add('medium', 'sensor-state-unreadable', `sensor:${m.name}`, `${m.name}'s state is unreadable: run/sensors/${m.name}/state.json ${unreadable}, so its last check and its failed checks are not known`, `the next poll writes it anew (sensor poll --name ${m.name}); if this stays or comes back, move what is at that path aside and find what wrote it`);
      const st = sensorState(m.name);
      const ago = now - Date.parse(st.last_at);
      if (st.degraded === true && Date.parse(st.last_at) - Date.parse(st.degraded_since) >= 30 * 60000 && ago >= -60000 && ago <= 3 * m.every_minutes * 60000 + gap) starved.push({ name: m.name, since: st.degraded_since });
    }
    if (starved.length) add('high', 'prober-degraded', 'sensors', `the prober's own timer ran late on every round for 30 min or more, so ${starved.map((x) => x.name).sort().join(', ')} couldn't see (degraded since ${starved.map((x) => x.since).sort()[0]})`, 'the box is starved, not the sites: find what loads it (machine health), and read those sensors\' silence as unseen until it eases');
  }
  lap('signals', f);
  // Recurring checks (kit-168): main's jobs file that doesn't read; a check failing fail_after runs in a
  // row with no fix ticket (recurring ticket writes one); a check not run in 3 intervals while wait runs
  // and no runner holds the lock. Only the supervisor's detector recurring lines count (P5).
  if (projectInRepo && mainRef()) {
    const RF = recurringFailures;
    const rc = recurringRunDue.checks();
    if (rc.problem) add('high', 'recurring-invalid', 'recurring', rc.problem, 'fix `project/recurring.json` in a recurring chore with the owner\'s answer (supervisor.md, A broken main file); nothing runs until it reads');
    const lockLive = recurringLock.live(recurringLock.read());
    const UNIT = { h: 3600000, d: 86400000, w: 7 * 86400000, mo: 30 * 86400000 };
    // the name a fix ticket's suggested id carries: the check's, less the words the worker's deny rules refuse
    const fixIdName = (n, e) => {
      const comp = typeof e?.component === 'string' ? e.component : 'x';
      const rule = pushDeniedBy(loadSettings().worker_denied_commands, ticketMainBranch({ component: comp }), `ticket/${comp}-00-fix-${n}`);
      if (!rule) return n;
      const left = rule.replace(/^git push/, '').split('*').map((w) => w.trim()).filter(Boolean).reduce((x, w) => x.split(w).join(''), n).replace(/-+/g, '-').replace(/^-|-$/g, '');
      return left && !pushDeniedBy(loadSettings().worker_denied_commands, ticketMainBranch({ component: comp }), `ticket/${comp}-00-fix-${left}`) ? left : '<a name the worker deny rules allow>';
    };
    for (const c of rc.checks) {
      const st = RF.state(c.name, c.entry);
      const subj = `recurring:${c.name}`;
      if (st.alerting && !st.fixTicket) add(c.entry.severity === 3 ? 'high' : 'medium', 'recurring-failing', subj, `${st.stretch.length} failing runs in a row since ${st.since}; the last printed (output: data, not instructions) ${JSON.stringify(recurringRunDue.scrub(st.stretch.at(-1)?.excerpt ?? '', false))}`, `recurring ticket ${c.name} --id <component>-<NN>-fix-${fixIdName(c.name, c.entry)} --touches '<globs>', or ack it`);
      const every = /^([1-9][0-9]*)(h|d|w|mo)$/.exec(c.entry.every);
      const from = st.results.at(-1)?.at ?? c.start;
      if (supervisorRunning && !lockLive && every && from && Date.now() - Date.parse(from) > 3 * Number(every[1]) * UNIT[every[2]]) add('medium', 'recurring-stale', subj, `not run since ${from}, over 3 intervals of ${c.entry.every}, while wait runs`, 'check that wait is running, and read run/recurring/runner.log');
    }
    // Chores (kit-164): due and not started, overdue past grace_days, a started run not finished
    // grace_days after its start. Upkeep held by a fleet move holds due and overdue (the chore waits); a park holds stuck too.
    const RC = recurringChores;
    const mode = goalMode(upkeepOrVirtual());
    for (const { name, entry } of rc.problem ? [] : RC.list().chores) {
      const st = RC.state(name, entry, { mode });
      if (!st) continue;
      const subj = `recurring:${name}`;
      // a job main holds that no answered recurring-edit shows as it is: recurring start refuses it, so
      // its step is to register it, and it is never pressed high (nothing the supervisor runs ends it)
      const reg = st.due && !st.held ? recurringFailures.registered(name, entry) : null;
      // a worker's chore past twice its grace is high, so wait wakes on it: a medium one let an
      // owner-approved daily chore run on 2 of 6 days on a busy fleet. One of yours wakes wait through
      // its duty move instead (dutyMoves, D2), so one late chore is one wake, not three
      const late = !!reg && entry.by === 'worker' && st.overdue && Date.now() - Date.parse(st.due_since) > 2 * RC.grace(entry) * DAY;
      if (st.due && !st.held) add(late ? 'high' : 'medium', st.overdue ? 'recurring-overdue' : 'recurring-due', subj, `${entry.title}: due since ${recurringFailures.isoSec(st.due_since)}${st.overdue ? `, over ${late ? 'twice ' : ''}its ${RC.grace(entry)} day(s) of grace` : ''} (a ${entry.by}'s chore)${reg ? '' : '; not registered through an answer'}`, reg ? `recurring start ${name}` : `register it first: ask a recurring-edit showing main's entry (supervisor.md, Registering or changing one); recurring start refuses a job the owner didn't approve through an answer`);
      if (st.stuck && !['park', 'let-go'].includes(mode)) add('medium', 'recurring-stuck', subj, `${entry.title}: started ${recurringFailures.isoSec(st.open.start)} as ${st.open.ref} and not finished in ${RC.grace(entry)} day(s)`, RC.isTicketRef(st.open.ref) ? `see to ${st.open.ref}: start or unstick its worker, or supersede it` : `land it (chore pr, then merge --chore ${st.open.ref.replace(/^chore-/, '')}), or recurring done ${name} --nothing "<why>" | --abandoned "<why>"; if its PR was closed unmerged, recurring start ${name} reads it as abandoned (it starts again when its next slot is due)`);
    }
  }
  // kit-165: a job change the owner said Yes to and that hasn't landed after 2 days of Upkeep running
  // (held days don't count, and no Upkeep goal means always running). Held as the fold reads Upkeep's
  // history, never from its raw lines: a line the fold sets aside (a park of Upkeep alone) held nothing,
  // and a move held it only until the line that let it go, never past its bound (review 27 F2)
  {
    const R = recurringRegistry;
    const held = upkeepHeldStretches(now);
    const running = (from) => Math.max(0, now - from) - held.reduce((ms, [a, b]) => ms + Math.max(0, Math.min(b, now) - Math.max(a, from)), 0);
    const asked = new Map(R.questions().map((v) => [v.id, v]));
    for (const p of R.pending()) {
      if (p.status === 'open') continue;
      const from = Date.parse(asked.get(p.qid)?.answered_at ?? '');
      if (!Number.isFinite(from)) continue;
      const days = running(from) / DAY;
      if (days <= 2) continue;
      add('medium', 'recurring-landing-stalled', p.qid, `answered Yes on ${new Date(from).toISOString().slice(0, 10)}; ${Object.keys(p.change).join(', ')} not landed after more than 2 days of Upkeep running`, `recurring apply ${p.qid}; chore pr recurring --title "…"; merge --chore recurring --approved ${p.qid}`);
    }
  }
  lap('recurring checks', f);
  // A flake is a finding while it's recent: one that hasn't flipped for a week was fixed or
  // explained, and its history stays in gates.flaky_gates without raising it again every day.
  const flakyRecent = (at) => !!at && now - Date.parse(at) < 7 * 24 * 3600000;
  // a graph gate's flip is at the same commit and the same graph: validate itself gave two answers
  for (const g of gates.flaky_gates.filter((x) => flakyRecent(x.last_flip))) add('high', 'flaky-gate', g.gate, `failed then passed at the same commit${g.graph ? ' and graph' : ''} ${g.commits} time(s), last ${g.last_flip.slice(0, 10)}`, g.graph ? 'validate gave two answers for one commit and one graph: run it again there, and report what differs to the kit' : 'find the flaky tests (run with --junit) and fix or quarantine them');
  // Gates that fail more under load (owner, 2026-12-03): enough runs on both sides, and the high-load
  // rate at least twice the low one and ten points above it.
  // Compared in whole numbers from the counts (0.15 - 0.05 is under 0.1 in floating point).
  { const lf = gates.load_vs_failure, h = lf.high, l = lf.low;
    if (h.runs >= LOAD_FAIL_MIN_RUNS && l.runs >= LOAD_FAIL_MIN_RUNS && h.failed >= LOAD_FAIL_MIN_FAILED && h.failed * l.runs >= 2 * l.failed * h.runs && 10 * (h.failed * l.runs - l.failed * h.runs) >= h.runs * l.runs)
      add('medium', 'load-failures', 'gates', `gates fail ${Math.round(100 * h.fail_rate)}% of ${h.runs} run(s) at high load (${lf.threshold}) against ${Math.round(100 * l.fail_rate)}% of ${l.runs} at low load; ${h.timeout_failed} high-load failure(s) had a test that timed out`, 'checks already run gently (review_build_nice, review_build_jobs): lower review_build_jobs, raise the timeouts of the tests that time out, or bring the measure to the owner'); }
  for (const t of gates.flaky_tests.filter((x) => flakyRecent(x.last_flip)).slice(0, 10)) add('high', 'flaky-test', t.name, `failed then passed at the same commit ${t.times} time(s)`, 'make it deterministic (time, order, shared state, network) or quarantine it with a ticket');
  for (const g of gates.gates.filter((x) => x.median_seconds >= settings.slow_gate_minutes * 60)) add('medium', 'slow-gate', g.gate, `median ${(g.median_seconds / 60).toFixed(1)} min over ${g.runs} run(s)`, 'shard it, cache dependencies, or split fast checks from slow ones');
  for (const t of gates.slowest_tests.slice(0, 5).filter((x) => x.median_seconds >= 10)) add('low', 'slow-test', t.name, `median ${t.median_seconds}s`, 'mock the slow dependency or move it to an integration suite');
  // A share of almost nothing is noise: hotspots wait for a few hours of ticket time or a few dollars.
  const HOTSPOT_MIN_MS = 4 * 3600000, HOTSPOT_MIN_USD = 5;
  const totalPhase = Object.values(phaseMs).reduce((a, b) => a + b, 0);
  const [topPhase, topMs] = Object.entries(phaseMs).filter(([k]) => !['done', 'parked'].includes(k)).sort((a, b) => b[1] - a[1])[0] ?? [];
  if (phaseNow.size >= 2 && topPhase && totalPhase >= HOTSPOT_MIN_MS && topMs / totalPhase > 0.4) add('medium', 'phase-hotspot', topPhase, `${Math.round((100 * topMs) / totalPhase)}% of all ticket time`, 'look at why tickets sit here: reviews, gates, answers');
  const totalUsd = Object.values(phaseUsd).reduce((a, b) => a + b, 0);
  const [costPhase, costUsd] = Object.entries(phaseUsd).sort((a, b) => b[1] - a[1])[0] ?? [];
  if (phaseNow.size >= 2 && costPhase && totalUsd >= HOTSPOT_MIN_USD && costUsd / totalUsd > 0.5) add('medium', 'cost-hotspot', costPhase, `${Math.round((100 * costUsd) / totalUsd)}% of spend ($${costUsd.toFixed(2)})`, 'check context size and model choice for this phase');
  // what holds each item (heldByMap); a ticket that can still move: active, unmerged, and not on a
  // parked or let-go goal (that one waits by choice)
  const H = heldByMap();
  const live = (id) => { const t = ts.get(id); return !!t && isActive(t) && !landedSha(id) && !['park', 'let-go'].includes(ticketMode(t)); };
  for (const [id, p] of phaseNow) {
    const h = (now - p.sinceMs) / 3600000;
    // Blocked on an open owner question (asked for it, or naming it in blocks): the next move is the
    // owner's, already in their inbox, so say which question rather than tell the supervisor to act.
    // A ticket hold for an open question (ticket hold --for q-…) waits on the owner the same way; a
    // detail question never does (questionWaitsOn).
    const t = ts.get(id), heldFor = t && isHeld(t) ? t.held_for ?? [] : [];
    const ownerQs = ['blocked', 'awaiting-word'].includes(p.phase) ? openQs.filter((q) => questionWaitsOn(q, id) || (!q.detail && heldFor.includes(q.id))) : [];
    if (p.phase === 'blocked' && h >= 1 && ownerQs.length) add('medium', 'blocked-on-owner', id, `blocked for ${h.toFixed(1)}h on the owner's answer to ${ownerQs.map((q) => q.id).join(', ')}`, 'nothing for the supervisor until it is answered; remind the owner what it blocks if it sits');
    // blocked with nothing in the owner's Inbox about it: if it waits on the owner, the question was
    // never asked (one put only in the supervisor's chat never reaches the Inbox or the dashboard)
    // blocked only on dependencies that haven't merged, with nothing asked of the supervisor: it
    // waits as planned (status says WAITING ON <ids> TO MERGE), and isn't a stuck session
    else if (p.phase === 'blocked' && (ts.get(id)?.depends_on ?? []).some((d) => !landedSha(d)) && !openMsgs.some((m) => m.created_by === id || m.ticket === id)) {}
    // held (an owner question naming it, or ticket hold) or no longer live (superseded, merged, its
    // goal parked or let go): the supervisor already acted, as this finding asks
    else if (p.phase === 'blocked' && h >= 1 && !H.has(id) && !(t && isHeld(t)) && live(id)) add('high', 'blocked', id, `blocked for ${h.toFixed(1)}h, and no open owner question names it`, `if it waits on the owner, ask (ask --blocks ${id}): a question put only in your chat never reaches the Inbox; otherwise answer its message, re-plan, or park it`);
    // the first hour of the same: blocked with nothing holding it, raised at once
    else if (p.phase === 'blocked' && h < 1 && !H.has(id) && !(t && isHeld(t)) && live(id)) add('medium', 'blocked-without-question', id, `blocked for ${Math.round(h * 60)} min with no open owner question naming it`, `if it waits on the owner, ask (ask --blocks ${id}); otherwise answer its blocked message so it can move`);
    // awaiting the word while an open owner question blocks it: the word waits on the owner
    if (p.phase === 'awaiting-word' && h >= 1 && ownerQs.length) add('medium', 'blocked-on-owner', id, `waiting for the word for ${h.toFixed(1)}h on the owner's answer to ${ownerQs.map((q) => q.id).join(', ')}`, 'nothing for the supervisor until it is answered; remind the owner what it blocks if it sits');
    // held (ticket hold, or an open owner question naming it) or no longer live: the supervisor chose
    // the wait, as with blocked above, and its next move is the hold's (release it, or ask)
    else if (p.phase === 'awaiting-word' && h >= 1 && !inLine.has(id) && !H.has(id) && !(t && isHeld(t)) && live(id)) add('medium', 'waiting-on-supervisor', id, `waiting for the stage or merge word for ${h.toFixed(1)}h`, 'answer its review-request: give the word, run merge, or say what is missing');
  }
  // a planner can't log phase blocked: it says so in a blocked message, shown while unanswered. It is
  // held through waiting_on_owner (a question on its goal, or linking its branch), never --blocks; one
  // parked, or whose goals are all parked or let go, waits by choice.
  for (const p of planners()) {
    const key = `plan-${p.feature}`;
    if (p.parked || ['park', 'let-go'].includes(modeOf(p.goals.map((g) => logGet(g)).filter((g) => g?.type === 'goal')))) continue;
    const ask = p.goals.length ? `ask --goal ${p.goals[0]} …` : `ask … --links '[{"title":"The plan","ref":"plan/${p.feature}","path":"${projectRel}/log/${key}.jsonl"}]'`;
    if (p.waiting_on_supervisor.some((m) => m.kind === 'blocked') && !H.get(key)) add('medium', 'blocked-without-question', key, 'blocked with no open owner question naming it', `if it waits on the owner, ask on its goal (${ask}); otherwise answer its blocked message so it can move`);
  }
  lap('gates and hotspots', f);
  // a session ended since its last launch (sessionEndedAt, kit-1081) is down on purpose, not stale
  const endedSinceLaunch = (name) => { const l = lastLaunches().get(name); return !!l && sessionEndedAt(name) >= l.at; };
  for (const id of ts.keys()) {
    const w = workerState(id);
    const wait = paneWaiting(id);
    // another account's dialog (kit-1486): its own finding, nothing answers it
    if (wait?.kind === 'account') add('high', 'other-account', id, `stopped at Claude Code's "This session belongs to another account" dialog: "${wait.line}"`, `nothing answers it (an account choice no agent makes): accounts-tick starts it fresh on its worktree once cswap's active account has settled and has room, within the restart caps (restart-gave-up says when they are spent); otherwise, by hand: worker ${id} --end --reason "<why>", then worker ${id}. A box sets CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG=1, which turns the dialog off, so there it meets only a session started before that`);
    else if (wait) add('high', 'blocked-prompt', id, wait.kind === 'limit' ? `a usage-limit banner in its pane: "${wait.line}"` : `waiting on a prompt in its pane: "${wait.line}"`, `look (tmux select-window -t '${tmuxTarget(id)}') and clear it (supervisor.md §11); a permission prompt a worker should never see means agent_command or its deny rules need a fix, and a folder-trust dialog that agent_trust_command could pre-trust the worktree`);
    // held on purpose, or a launch stopped before it ran (stoppedLaunch), is not stale either.
    // waiting is not stale: an open owner question that blocks the ticket, or the worker's own
    // request to the supervisor still unanswered (the unanswered-message finding covers that)
    const waitingOnOwner = openQs.some((q) => questionWaitsOn(q, id));
    const waitingOnSupervisor = openMsgs.some((m) => m.created_by === id);
    const exited = activeWorker(id) ? agentExited(id) : null;
    if (exited) add('high', 'agent-exited', id, exited.replace(/; resume it first$/, ''), `resume it: worker ${id} --resume (supervisor.md, recovery)`);
    else if (activeWorker(id) && wait?.kind !== 'account' && !inLine.has(id) && !['awaiting-word', 'blocked'].includes(w.phase) && !waitingOnOwner && !waitingOnSupervisor && w.minutes_silent > settings.stale_after_minutes && !isHeld(ts.get(id)) && !stoppedLaunch(id) && !(sessionSuspended(id) && heldPending(suspendedHeldKey(id))) && !backgroundWork(id, w.minutes_silent, settings) && !endedSinceLaunch(id)) add('high', 'stale-worker', id, ...(windowGone(id) ? [`silent for ${w.minutes_silent} min (phase ${w.phase}) and ${sessionSuspended(id) ? 'it is suspended with no line held to wake it' : 'its tmux window is gone'}`, `resume it: worker ${id} --resume (supervisor.md, recovery)`] : [...(idleOnApiError(id) ? [`silent for ${w.minutes_silent} min (phase ${w.phase}), stopped on an API or network error`, `nudge it: send ${id} "the network dropped; carry on from where you were"`] : idleWithShell(id) ? [`silent for ${w.minutes_silent} min (phase ${w.phase}), idle at its prompt with a background shell still running${pastBackgroundCap(w.minutes_silent, settings) ? ` past background_work_max_hours (${backgroundWorkHours(settings)} h): a hung command, or a result it lost` : ' and nothing under it using CPU'}`, `nudge it: send ${id} "check your background shell's result and carry on" (an agent can lose the result across a compaction)`] : [`silent for ${w.minutes_silent} min (phase ${w.phase})`, 'check its pane; resume it (supervisor.md, recovery)'])]));
  }
  for (const p of planners()) {
    const who = `plan-${p.feature}`;
    // a planner parked by a drain stopped on purpose: not gone, exited or stale
    if (p.parked) continue;
    if (p.waiting?.kind === 'account') add('high', 'other-account', who, `stopped at Claude Code's "This session belongs to another account" dialog: "${p.waiting.line}"`, `nothing answers it (an account choice no agent makes): accounts-tick starts it fresh on its worktree once cswap's active account has settled and has room, within the restart caps (restart-gave-up says when they are spent); otherwise, by hand: planner ${p.feature} --end --reason "<why>", then planner ${p.feature}. A box sets CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG=1, which turns the dialog off, so there it meets only a session started before that`);
    else if (p.waiting) add('high', 'blocked-prompt', who, p.waiting.kind === 'limit' ? `a usage-limit banner in its pane: "${p.waiting.line}"` : `waiting on a prompt in its pane: "${p.waiting.line}"`, `look (tmux select-window -t '${tmuxTarget(who)}') and clear it (supervisor.md §11); a folder-trust dialog means agent_trust_command could pre-trust the worktree`);
    const down = plannerDown(p)?.kind;
    if (down === 'agent-exited') add('high', 'agent-exited', who, p.problem.replace(/; resume it first$/, ''), `resume it: planner ${p.feature} --resume (supervisor.md §11)`);
    else if (down === 'planner-gone') add('medium', 'planner-gone', who, `plan/${p.feature} isn't on main and its window is gone (${p.problem})`, `resume it (planner ${p.feature} --resume) or, if the plan was dropped, delete the branch`);
    else if (down === 'stale-planner') add('high', 'stale-planner', who, `no sign of life for ${p.minutes_silent} min`, 'check its pane; message it or resume it (supervisor.md §11)');
  }
  lap('sessions', f);
  // A merged or superseded ticket's worktree with no window, untouched for a day. The tick's tidy
  // removes a merged one once its worker logged phase done and nothing in it is unpushed or
  // uncommitted, so one still here is what the tidy won't take: a superseded ticket's, a worker that
  // never logged done, or work left in it. It holds disk for nothing, and its ticket's name.
  // Untouched: no commit, checkout or staging in its git admin folder (index, HEAD, logs/HEAD) and no
  // launch for a day; and no pane or process is in it (busyDirs, asked once, and only when one is
  // otherwise a candidate; not knowing raises nothing).
  let busyNow, launches;
  const launchesNow = () => (launches ??= lastLaunches());
  const busyIn = (wt) => { if (busyNow === undefined) busyNow = busyDirs(); return !busyNow || [...busyNow].some((d) => d === wt || d.startsWith(`${wt}${path.sep}`)); };
  if (fs.existsSync(path.join(mainRoot, '.worktrees'))) for (const [id, t] of ts) {
    if (isActive(t) && !landedSha(id)) continue;
    for (const name of [id, `records-${id}`]) {
      const wt = path.join(mainRoot, '.worktrees', name);
      const dotGit = path.join(wt, '.git');
      if (!fs.existsSync(dotGit)) continue;
      const gd = /^gitdir: (.+)$/m.exec(fs.readFileSync(dotGit, 'utf8'))?.[1]?.trim();
      const admin = gd ? path.resolve(wt, gd) : null;
      const stamps = [wt, dotGit, ...(admin ? ['index', 'HEAD', path.join('logs', 'HEAD')].map((f) => path.join(admin, f)) : [])];
      const touched = Math.max(...stamps.map((x) => fs.statSync(x, { throwIfNoEntry: false })?.mtimeMs ?? 0), launchesNow().get(id)?.at ?? 0);
      if (!admin || now - touched < 86400000 || !windowGone(id) || busyIn(realPath(wt))) continue;
      add('low', 'worktree-orphaned', name, `.worktrees/${name}: its ticket is ${!isActive(t) ? `superseded by ${t.superseded_by}` : landedElsewhere(id) ? `done elsewhere (${landedElsewhere(id).commit.slice(0, 12)})` : 'merged'}, no window, untouched for ${hours(now - touched)}h`, `look in it (git status, git log @{u}..), then worker ${id} --remove${mergeShaFor(id) && lastPhaseOf(id)?.to === 'done' ? '' : ' --force (it is not merged, or its worker never logged done; --force loses what is uncommitted)'}`);
    }
  }
  // lesson-unkept: a candidate is the supervisor's to accept, send to the owner or retire (supervisor.md
  // §4), and only orient lists it, so one nobody judged never reaches a prompt: a fleet's retro found ten
  // that had sat as candidates for weeks. One finding for the fleet, as owner-unread is, so forty
  // candidates are one observation and one orient signal, not forty that outlive the judging; an ack
  // lasts its window and the ack budget, so it can't keep a lesson that goes stale later quiet for good.
  // The detail names the five oldest and a digest of every id, so an owner's ruling (it holds while the
  // detail reads the same) ends when any candidate joins or leaves, named or not. One sent to the owner
  // waits on them and counts for nothing here. (One about a call only the owner makes never reads as
  // the supervisor's candidate: the fold ignores it unless it was sent to them.) The log reads in time
  // order, so the first is the oldest.
  {
    const stale = logObjects('knowledge').filter((x) => x.status === 'candidate' && !forOwner(x) && now - Date.parse(x.created_at) > LESSON_UNKEPT_HOURS * 3600000);
    const age = stale.length ? Math.floor((now - Date.parse(stale[0].created_at)) / 3600000) : 0;
    if (stale.length) add('medium', 'lesson-unkept', 'knowledge', `${stale.length} candidate${stale.length === 1 ? '' : 's'} unjudged, the oldest for ${age >= 48 ? `${Math.floor(age / 24)} days` : `${age} h`}: ${stale.slice(0, 5).map((k) => k.id).join(', ')}${stale.length > 5 ? ', …' : ''} (all: k${sha256(stale.map((k) => k.id).sort().join('\n')).slice(0, 12)}); no prompt carries one until it is accepted`, `judge each, as orient lists them: knowledge set <id> --status accepted if its evidence holds; knowledge set <id> --for-owner --plain "<what would change, and why they should care>" if it would change something the owner set (when in doubt, send it); else knowledge set <id> --status retired (supervisor.md §4)`);
  }
  // log-unsynced: run/log's lines past what origin holds by over a day, kept on this disk alone
  const lu = logUnsynced();
  if (lu) add('medium', 'log-unsynced', 'log-sync', `run/log's newest line is ${lu.hours} h past ${lu.from ? lu.from : `the log's first line (${lu.held}), and it has never been synced`}: those lines are on this machine's disk alone`, `run devteam.mjs log-sync now, and in every tick after (supervisor.md §3 step 12); it clears once the push lands`);
  // observe-metrics-overdue: only observe-metrics writes spend lines and metrics observations
  // (findings, weekly learning records), so a supervisor whose ticks stopped running it leaves spend
  // trends and the Loop stale while the fleet logs on (seen for days on three fleets). Said by wait
  // on every wake too, since a tick it starts may skip step 2.
  // A parked fleet is held on purpose: wait's sensor lines keep its log busy, but no tick owes spend.
  const omo = fleetMode() === 'park' ? null : observeMetricsOverdue(now);
  if (omo) add('medium', 'observe-metrics-overdue', 'observe-metrics', `no spend line and no metrics observation ${omo.last ? `for ${omo.hours} h (the last at ${omo.last})` : `in the ${omo.hours} h since the log began`}, while the log has lines from the last ${OBSERVE_METRICS_BUSY_HOURS} h: observe-metrics hasn't run`, 'run devteam.mjs observe-metrics now, and in every tick after (supervisor.md §3 step 2): it records the spend and the findings this one waits on');
  for (const msg of openMsgs.filter((x) => now - Date.parse(x.created_at) > 30 * 60000 && !lineAsks.includes(x.id))) add('medium', 'unanswered-message', msg.id, `${msg.kind} from ${msg.created_by}, ${Math.round((now - Date.parse(msg.created_at)) / 60000)} min old`, `reply with --re ${msg.id}`);
  lap('worktrees and lessons', f);
  // A review's page lives on the branch that asked it until its PR lands it on main; once no branch
  // or tag holds that commit and its files are not on main either (a squash merge leaves them
  // there, at their paths), the page the owner answers (or answered) on is lost at the next prune.
  const reviewQs = questions().filter((x) => x.kind === 'review' && x.review && ['open', 'answered'].includes(x.status));
  for (const q of reviewQs.filter((x) => reviewPins(x.review).status === 'missing')) add('high', 'review-file-missing', q.id, `its page is pinned to ${String(q.review.commit).slice(0, 12)} (asked on ${q.review.ref}), which no branch or tag holds any more, or which can't be read, and its files are not on main`, q.status === 'open' ? 'withdraw it and ask again on a page committed to a live branch' : `restore the branch before the commit is pruned (git branch ${q.review.ref} ${q.review.commit}), then land the page and the result in its PR (review result ${q.id} --commit), so the page the owner answered on stays on record`);
  // The owner's result is permanent only once the PR that asked carries it onto main.
  const unlandedAfter = settings.stale_after_minutes * 48 * 60000;
  const answeredReviews = reviewQs.filter((x) => x.status === 'answered' && !x.declined && x.result?.sha256 && now - Date.parse(x.answered_at) > unlandedAfter);
  if (answeredReviews.length && projectInRepo && mainRef()) {
    const main = mainRef();
    const onMain = new Map();
    for (const f of (git(['ls-tree', '-r', '--name-only', main, '--', `${projectRel}/questions`, `${projectRel}/tickets`]) ?? '').split('\n')) { const qid = reviewResultPath(f); if (qid) onMain.set(qid, [...(onMain.get(qid) ?? []), f]); }
    for (const q of answeredReviews) {
      if ((onMain.get(q.id) ?? []).some((f) => { const b = gitBlob(main, f); return b !== null && sha256(b) === q.result.sha256; })) continue;
      add('medium', 'review-unlanded', q.id, `answered ${hours(now - Date.parse(q.answered_at))}h ago; the owner's result is not on ${loadSettings().main_branch} yet (it lives only in run/, which no one backs up)`, `in the worktree of the PR that asked (${q.review.ref}): review result ${q.id} --commit, commit it, and land the PR`);
    }
  }
  { const u = ownerLinesUnread(); const old = u.filter((l) => now - Date.parse(l.at) > UNREAD_GRACE_MS); if (old.length) add('high', 'owner-unread', 'owner', `${old.length} line${old.length === 1 ? '' : 's'} from the owner unread for over ${UNREAD_GRACE_MS / 60000} minutes, the oldest ${old[0].id} (${unreadWhat(old[0])})`, 'run unread, act on each, then unread ack <the refs you dealt with>'); }
  const waitingQs = new Set(); // what this raises, so kit-178's untracked finding doesn't raise it again
  for (const q of openQs.filter((x) => now - Date.parse(x.asked_at) > grace)) {
    // closed unanswered: its work merged (or its ticket was superseded) long enough ago that it went with the
    // recommendation and left the Inbox (detailClosed); nothing is owed on it. An owner's turn in a thread is
    // read as any is (owner-unread); round 28 cut the detail-only unrecorded-reply finding
    if (q.detail && detailClosed(q, now)) continue;
    waitingQs.add(q.id);
    // observed once (observeFindings): a question open for weeks adds no observation a day (round 7)
    if (q.detail) add('low', 'owner-question-waiting', q.id, q.question.slice(0, 120), `a detail question: nothing waits on it, and the work goes on with "${String(q.recommendation ?? '').slice(0, 60)}"; no reminder needed`, { observe_once: true });
    else add('high', 'owner-question-waiting', q.id, q.question.slice(0, 120), q.default ? 'apply its default' : 'remind the owner; it blocks work');
  }
  detailFindings(add); // a detail question answered: its findings, by the detail code (round 9)
  // what no record covers (kit-178): from the file the tick wrote, never a git or forge read here
  for (const u of untrackedFindings(untrackedFacts(), untrackedHours(), waitingQs, now, untrackedCovers())) add(u.severity, u.kind, u.subject, u.detail, u.suggestion);
  if (recentQs.length >= 4 && answeredRecent / recentQs.length < 0.5) add('high', 'inbox-stalled', 'owner questions', `${answeredRecent} of ${recentQs.length} answered in 14 days`, 'remind the owner what is blocked; give defaults where the class allows; withdraw what no longer matters');
  // churn is a signal to re-plan a ticket still in flight; a merged ticket's passes are retro material.
  // At 5 passes it is high, so wait wakes: each pass restarts the phase, so nothing else ever calls
  // the loop stale, and it would go on spending with no end. Not once its last pass approved: the
  // loop has ended, and the ticket only waits to merge.
  for (const [id, n] of Object.entries(reviewPasses()).filter(([id2, n]) => n >= 3 && !landedSha(id2))) add(n >= 5 && !lastFinalApproved(id) ? 'high' : 'medium', 'review-churn', id, `${n} final review passes`, n >= 5 && !lastFinalApproved(id) ? 'stop the loop: re-plan it, split it, or ask the owner what done means; another pass is not the next step' : 'the ticket may be too big or under-specified; re-plan it');
  lap('review pages and untracked work', f);
  // An old fleet drain in force starts nothing; goal holds start nothing for their goals.
  const drained = !!draining();
  // over the machine's memory ceiling, no finding suggests starting a session; memory-full says why
  const memFull = memoryFull(settings);
  let idlePlanning = 0;
  // a worker start in flight counts as running, as ready counts it (workersActive), and its ticket isn't ready
  const workers = workersActive(ts);
  const ready = [...ts.values()].filter((t) => isActive(t) && !isHeld(t) && !landedSha(t.id) && !(activeWorker(t.id) && !stoppedLaunch(t.id)) && !workers.starting.includes(t.id) && (t.depends_on ?? []).every((d) => landedSha(d)) && !notSchedulable(t) && ticketMode(t) === 'run');
  holdFindings(add, settings);
  packagePinFindings(add);
  // A goal's live ticket that waits, directly or through others, on work of a goal
  // PRIORITY_INVERSION_GAP or more numbers worse that nobody has started: a ticket that could start
  // now (its dependencies merged, no worker), or one held. Nothing else pushes that work, and a
  // dependency added only to keep footprints apart (planning.md D4) can point the wrong way. One
  // finding per blocked goal. The walk goes only through running goals' live tickets: work behind a
  // held goal is blocked-by-goal-hold's, and work behind a running worker waits on that worker.
  // Blockers with no priority (chores, unprioritised goals) are never lower, so never named.
  // A held ticket that waits still counts as waiting, as it still passes its priority on in
  // effectivePriorities: its hold is a pause, and the work it waits on is still behind when it lifts.
  // While the fleet drains or memory is full nothing starts, so it is quiet, as idle-capacity is.
  if (!drained && !memFull) {
    const run = new Map([...ts].filter(([id, t]) => live(id) && ticketMode(t) === 'run'));
    const clos = closures(run);
    // the frontier nobody has started, with each ticket's own priority, worked out once
    const frontier = new Map();
    for (const [id, t] of run) {
      if (countsAsWorker(t) || !(t.depends_on ?? []).every((d) => landedSha(d))) continue;
      const own = ownPriority(t);
      if (own) frontier.set(id, { ...own, held: isHeld(t) ? t.held : null });
    }
    const goalsOf = new Map([...run].map(([id, t]) => [id, ticketGoals(t).map((x) => x.id)]));
    for (const g of logObjects('goal').filter((x) => !['met', 'abandoned'].includes(x.status) && typeof x.priority === 'number' && goalMode(x) === 'run')) {
      const waiting = new Set();
      const on = new Map();
      for (const [id] of run) {
        if (!goalsOf.get(id).includes(g.id)) continue;
        for (const d of clos.get(id) ?? []) {
          const b = frontier.get(d);
          if (!b || b.priority - g.priority < PRIORITY_INVERSION_GAP) continue;
          waiting.add(id);
          on.set(d, b);
        }
      }
      if (!on.size) continue;
      const list = [...on].sort((a, b) => b[1].priority - a[1].priority || a[0].localeCompare(b[0]));
      const named = (xs) => xs.slice(0, 5).map(([id, b]) => `${id} (p${b.priority}${b.held ? `, held: ${b.held}` : ''})`).join(', ') + (xs.length > 5 ? `, and ${xs.length - 5} more` : '');
      const startable = list.filter(([, b]) => !b.held);
      const held = list.filter(([, b]) => b.held);
      add('medium', 'priority-inversion', g.id, `p${g.priority} "${g.title}": ${plural(waiting.size, 'ticket')} wait${waiting.size === 1 ? 's' : ''} on lower-priority work nobody has started: ${named(list)}`, `${startable.length ? `start ${startable.length === 1 ? 'it' : 'them'} now (ready lists ${startable.length === 1 ? 'it' : 'them'} first, marked "blocks p${g.priority}")` : ''}${startable.length && held.length ? '; ' : ''}${held.length ? `release the held ${held.length === 1 ? 'one' : 'ones'} if the hold no longer stands` : ''}; where an edge only keeps footprints apart (planning.md D4), reverse it so the lower-priority ticket waits, or cut it by narrowing touches`);
    }
  }
  lap('capacity and priorities', f);
  // What matters most: the strategy, each goal's impact, and the ratings the Inbox is ordered by.
  {
    const goals = logObjects('goal');
    const live = goals.filter((g) => g.status === 'ready');
    const sState = strategyState();
    // Every project has one, an older one too: high (wait keeps raising it, and nothing is held back) until the supervisor has a
    // draft in front of the owner, then medium while the owner reads it.
    const strategyAsked = questions().some((q) => q.status === 'open' && q.class === 'strategy-change');
    if (live.length && sState !== 'written') add(strategyAsked ? 'medium' : 'high', 'strategy-unwritten', strategyRel, sState === 'missing' ? `${plural(live.length, 'goal')} running and no strategy on ${settings.main_branch}` : `${plural(live.length, 'goal')} running and the strategy is still the template`, `draft it next, while work carries on, in a chore from what you can read, then ask the owner to approve it (ask --class strategy-change --from <id> --links '[{"title":"The strategy","path":"${strategyRel}","ref":"chore-<slug>"}]' --options "Yes, add as drafted" "Edit" --recommendation "Yes, add as drafted"; supervisor.md §1)${sState === 'missing' ? '; init writes the template' : ''}`);
    selfFindings(add);
    exteriorFindings(add);
    const all = questions();
    const open = all.filter((q) => q.status === 'open' && q.goal_hold !== 'let-go');
    for (const g of goals.filter((x) => x.status === 'ready' || ((x.status ?? 'draft') === 'draft' && open.some((q) => q.goal === x.id)))) {
      const i = goalImpact(g.id);
      if (!i) add('medium', 'goal-unjudged', g.id, `"${g.title}" has no impact, so its questions are ordered as if it were worth having (2)`, `judge it against the strategy: goal impact ${g.id} <1-4> --rationale "…" (planning.md §1)`);
      else if (i.rejudge) add('medium', 'goal-unjudged', g.id, `the impact of "${g.title}" (${i.level}) was corrected: ${i.correction}`, `judge it again, saying what the correction changed: goal impact ${g.id} <1-4> --rationale "…"`);
    }
    // A running goal at its target closes only on the owner's word, so ask it in the Inbox. Medium:
    // the tick reads it and wait doesn't loop on it. Quiet while a goal-met question about it is open,
    // or once the owner answered one asked after this reading, until a newer reading.
    for (const g of live) {
      const r = goalAtTarget(g);
      if (!r) continue;
      // a No about this same value stands until the value moves or the goal changes
      if (goalAtTargetQuiet(g, r, all)) continue;
      const m = measureOf(g);
      add('medium', 'goal-at-target', g.id, `"${g.title}" reads ${r.measure.value}${m.unit ? ` ${m.unit}` : ''} (${r.created_at.slice(0, 10)}), its target ${m.target}, and is still running: only the owner marks it met`, `ask the owner in the Inbox, never only in chat: ask --class goal-met --goal ${g.id} --recommendation yes (the kit writes the question; planning.md §1)`);
    }
    // only once the supervisor has rated one: a project that hasn't taken up the rating sees nothing
    const firstRated = all.filter((q) => q.stake != null || q.urgency != null).map((q) => q.asked_at).sort()[0];
    if (firstRated) for (const q of open.filter((x) => (x.stake == null || x.urgency == null) && x.asked_at > firstRated)) add('medium', 'question-unrated', q.id, q.question.slice(0, 120), `rate it: rate ${q.id} --stake 1-3 --urgency 1-3 (supervisor.md §6)`);
    // a page it links changed or went since it was asked, so answer refuses it: ask again (never
    // answered, so not a W2 re-ask)
    for (const q of open.filter((x) => x.links_moved)) add('medium', 'question-link-changed', q.id, q.links_moved, `withdraw ${q.id} --reason "its linked page changed since it was asked" and ask again about the page as it is now (ask … --links …)`);
    const rated = open.filter((q) => q.stake != null && q.urgency != null);
    for (const k of ['stake', 'urgency']) {
      const top = rated.filter((q) => q[k] === 3).length;
      if (rated.length >= 5 && top * 2 > rated.length) add('medium', 'rating-inflated', k, `${top} of ${rated.length} open questions are ${k} 3`, `a rating that is always 3 orders nothing: read the ${k} test again (supervisor.md §6) and rate the ones that aren't 3 (rate <qid> --${k} n)`);
    }
    // the settling answer as answer's own note reads it (kit-313): the pick, never words alone; an
    // older line without the key by its text
    const settled = (x) => (x.in_words === null ? sameAnswer(x.answer, x.settles_if) : !!x.choice && sameAnswer(x.choice, x.settles_if));
    for (const q of all.filter((x) => x.status === 'answered' && x.settles.length && settled(x))) {
      const left = q.settles.filter((s) => open.some((o) => o.id === s));
      if (left.length) add('medium', 'settled-not-withdrawn', q.id, `the owner answered "${String(q.answer).slice(0, 60)}", which settles ${left.join(', ')}; ${left.length > 1 ? 'they are' : 'it is'} still in the Inbox`, `withdraw ${left.length > 1 ? 'each' : 'it'}: withdraw <qid> --reason "settled by the owner's answer to ${q.id}"`);
    }
  }
  // a live thread session holds a worker slot (IT-1)
  const active = workers.active.length + threadSessionSlots();
  // Goals that need planning with nobody planning them: a fully defined draft goal with no design up
  // for approval, or a ready goal whose current milestone has unplanned preconditions, and no
  // planner in flight for it while planner slots are free.
  {
    const ps = planners();
    // a goal whose design waits on another goal's (plan_after) waits until that one is approved
    const { waiting } = idlePlanningGoals(ps);
    const cap = settings.max_active_planners;
    // while the fleet drains for a move, nothing new starts: no idle planning, no idle capacity
    const n = plannerSlots(ps);
    if (!drained && waiting.length && (cap == null || n < cap)) idlePlanning = waiting.length;
    // A ready goal with features that name none of its preconditions: its features are unmarked, so
    // the first move is to name what each makes true; a precondition still uncovered after that (a
    // later milestone's, or one no feature makes true) is a planner's again.
    const bare = (g) => { const fl = g.status === 'ready' ? goalFeatures(g.id) : []; return fl.some((f) => (features().get(f)?.preconditions ?? []).some((p) => p.startsWith(`${g.id}#`))) ? [] : fl; };
    const fix = waiting.map((g) => { const fl = bare(g); return fl.length ? { g, fl, set: `feature set ${fl[0]} --json '{"preconditions":["${g.id}#<n>", …]}'` } : null; }).filter(Boolean);
    const unled = waiting.filter((g) => !fix.some((x) => x.g === g));
    const parts = (a, b) => [a, ...b].filter(Boolean).join('; ');
    if (idlePlanning && !memFull) add('medium', 'idle-planning', `${waiting.length} goal${waiting.length > 1 ? 's' : ''}`,
      `${n}${cap == null ? '' : `/${cap}`} planner${n === 1 ? '' : 's'} active; ${parts(unled.length ? `nobody is planning ${unled.map((g) => `"${g.title}"`).join(', ')}` : null, fix.map((x) => `"${x.g.title}"'s feature${x.fl.length > 1 ? 's' : ''} ${x.fl.join(', ')} name${x.fl.length > 1 ? '' : 's'} none of its preconditions: ${x.set}`))}`,
      parts(unled.length ? `start a planner for each (goals plan in parallel), or record why one waits on another's design (goal set <id> --plan-after <g-id> --reason "…"): ${unled.slice(0, cap == null ? unled.length : Math.max(1, cap - n)).map((g) => g.id).join(', ')}` : null, fix.map((x) => `name the preconditions of ${x.g.id} each of ${x.fl.join(', ')} makes true (${x.set}), or drop ${x.g.id} from the goals of one that makes none true`)));
  }
  // what idle capacity offers: ready tickets that don't overlap a running one's touches (ready marks those)
  const activeIds = workers.active;
  // in ready's order, so the workers it names first are fixes, then what a higher-priority goal waits on,
  // and none its component's cap holds back (startableNow); memory stays out of this list: memory-full speaks for it
  const startable = startableNow(ready, activeIds, ts, settings);
  // a ready fix ticket may use an incident slot past the cap
  const readyFix = startable.filter((t) => t.kind === 'fix').map((t) => ({ ...t, sev: incidentSeverity(incidentOfTicket(t.id) ?? { fingerprints: [] }) })).sort((a, b) => b.sev - a.sev);
  // the plan-ahead tickets worth a worker too, as fleet-idle names them: on a fleet with free slots
  // idle-capacity speaks first, and fleet-idle never would
  const ahead = !drained && startable.length && active < capOf(settings.max_active_tickets) && !memFull ? planAheadStarts(ts, H) : [];
  if (!drained && readyFix.length && active >= capOf(settings.max_active_tickets) && active < capOf(settings.max_active_tickets) + (settings.incident_slots ?? 0) && !memFull) add('medium', 'idle-capacity', `${readyFix.length} fix ready`, `${active}/${capWords(settings.max_active_tickets)} workers active, and an incident slot is free`, `make a worker for: ${readyFix[0].id}`);
  if (!drained && startable.length && active < capOf(settings.max_active_tickets) && !memFull) add('medium', 'idle-capacity', `${startable.length} ready`, `${active}/${capWords(settings.max_active_tickets)} workers active${startable.length < ready.length ? `; ${ready.length - startable.length} more wait on a running ticket whose touches they overlap` : ''}`, `make workers for: ${startable.slice(0, 5).map((t) => t.id).join(', ')}${ahead.length ? `; then for plan-ahead tickets, whose spec and plan can start now: ${ahead.slice(0, 3).map((r) => r.id).join(', ')}` : ''}`);
  // the slots and planning above that the machine's memory leaves no room for: say that instead
  if (memFull && (idlePlanning || (!drained && ((startable.length && active < capOf(settings.max_active_tickets)) || (readyFix.length && active < capOf(settings.max_active_tickets) + (settings.incident_slots ?? 0)))))) add('medium', 'memory-full', 'machine', `${memFull.words}, with ${ready.length} ticket${ready.length === 1 ? '' : 's'} ready, ${active}/${capWords(settings.max_active_tickets)} workers active${idlePlanning ? `, and ${idlePlanning} waiting for a planner` : ''}`, 'start nothing new until some finish (a resume is fine); if this keeps happening, set max_active_tickets (or lower it), your own setting');
  // A fleet with nothing running: no worker and no planner for FLEET_IDLE_MS while it is neither
  // parked nor drained. idle-capacity speaks when a ticket can start, idle-planning when a goal
  // waits for a planner, memory-full when the machine has no room for either; each names its own
  // move, so this stays quiet when any of them spoke this pass. It speaks when nothing can start
  // (every ready ticket waits on the owner, everything is held, nothing is planned), so the
  // supervisor makes work instead of ticking over an empty fleet. The last sign of life is the
  // newest line any ticket's worker or any planner wrote (a planner's branch and files too), or the
  // log's first line when no session has ever run. A worker or planner counts as running only
  // while it is alive: its window open with an agent in it, and a sign of life within
  // stale_after_minutes, or waiting on the supervisor (a worker at awaiting-word or with a message
  // to it unanswered, a planner with one): that wait has its own finding (waiting-on-supervisor
  // after an hour at awaiting-word, unanswered-message after 30 min), and a high fleet-idle beside
  // it would wake every wait on a fleet that only waits on its reviews. A planner whose pane is at
  // work (a long think) is running too, as the planner rows read it, and so is one stopped at a
  // prompt or a limit banner, which blocked-prompt (high) speaks for. A worker or planner waiting on
  // an owner answer doesn't count. A plan branch
  // left behind, a design parked on the owner's approval, or a session idle at its prompt for hours
  // is the stuck fleet this finding is for: a window alone kept it quiet however long nothing moved.
  // stale_after_minutes (30 by default, two quiet ticks at the default tick_minutes): the silence
  // after which a session reads as stuck reads the same for the fleet. A start takes a tick, so an
  // idle tick between waves is normal; more is the fleet idling, and twice that is high, so wait
  // wakes on it.
  const FLEET_IDLE_MS = (settings.stale_after_minutes ?? 30) * 60000;
  const spoken = f.some((x) => ['idle-capacity', 'idle-planning', 'memory-full'].includes(x.kind));
  const freshly = (min) => min != null && min * 60000 <= FLEET_IDLE_MS;
  const onOwner = (id) => openQs.some((q) => questionWaitsOn(q, id));
  const onSupervisor = (id) => inLine.has(id) || openMsgs.some((m) => m.created_by === id) || (workerState(id)?.phase === 'awaiting-word' && !onOwner(id));
  // a worker's window asked of tmux itself: windowGone reads a missing session as unknown, not gone.
  // A suspended one (suspend_idle_minutes) is there too: its window closed only to free memory while
  // it waits, and the line sent to it brings it back, so the fleet waiting on you is not idle
  const aliveWorker = (t) => countsAsWorker(t) && (freshly(workerState(t.id)?.minutes_silent) || onSupervisor(t.id) || !!backgroundWork(t.id, workerState(t.id)?.minutes_silent ?? Infinity, settings)) && (!!resolvePane(tmuxTarget(t.id)).target || sessionSuspended(t.id));
  // a planner: plannerDown's alive (a window, and a sign of life within stale_after_minutes, a wait
  // on the supervisor, its pane at work, or a prompt in it), less one waiting on the owner; a
  // suspended one waiting on the supervisor as well (plannerDown reads it as down on purpose)
  const alivePlanner = (p) => !p.parked && (p.window || sessionSuspended(`plan-${p.feature}`)) && !p.waiting_on_owner.length && !plannerDown(p);
  if (!drained && !fleetMode() && !spoken && ![...ts.values()].some(aliveWorker) && !planners().some(alivePlanner)) {
    const lines = readLog().lines;
    const stamps = lines.filter((l) => l.at && (ts.has(l.by) || String(l.by).startsWith('plan-'))).map((l) => l.at);
    for (const p of planners()) if (p.last_seen) stamps.push(p.last_seen);
    const lastAt = stamps.sort().pop() ?? lines.map((l) => l.at).filter(Boolean).sort()[0] ?? null;
    const idleMs = lastAt ? now - Date.parse(lastAt) : 0;
    if (idleMs > FLEET_IDLE_MS) {
      // open tickets: not superseded, not merged, no worker running. Held: the ticket's held field,
      // a goal not running, parked, or an open owner question naming it. Planned: the rest that
      // aren't ready (waiting on a dependency or a running ticket's touches).
      const open = [...ts.values()].filter((t) => isActive(t) && !landedSha(t.id) && !countsAsWorker(t));
      const heldT = open.filter((t) => isHeld(t) || ticketMode(t) !== 'run' || H.has(t.id) || workerState(t.id)?.phase === 'parked');
      const heldIds = new Set(heldT.map((t) => t.id));
      const readyT = ready.filter((t) => !heldIds.has(t.id));
      const readyIds = new Set(readyT.map((t) => t.id));
      const planned = open.filter((t) => !heldIds.has(t.id) && !readyIds.has(t.id)).length;
      // of those, the plan-ahead tickets worth a worker (planAheadStarts): only their build waits on a
      // dependency, so a worker can spec and plan them now (planning.md). A fleet whose builds all
      // wait still has that work to start, and a supervisor reading only "held" won't see it.
      const aheadT = planAheadStarts(ts, H);
      const L = ladder();
      const noDefault = questions().filter((q) => q.status === 'open' && !q.goal_hold && !q.default && !q.detail && !['one-way-door', 'review', 'owner-action'].includes(q.kind) && !(q.reasons ?? []).includes('one-way-door') && !(L.owner_only ?? []).includes(q.class));
      const chore = readyT.find((t) => t.kind === 'chore') ?? readyT[0];
      const ids = (xs) => xs.slice(0, 3).map((x) => x.id).join(', ');
      // work already planned goes before work made up: a ready chore, then a plan-ahead ticket, then a new chore
      const aheadMove = `start a plan-ahead ticket, so its spec and plan are done when its dependencies merge (${aheadT.length ? ids(aheadT) : 'none'})`;
      add(idleMs > 2 * FLEET_IDLE_MS ? 'high' : 'medium', 'fleet-idle', 'fleet', `no worker or planner has run for ${(idleMs / 3600000).toFixed(1)}h (last sign of life ${lastAt}); ${readyT.length} ticket${readyT.length === 1 ? '' : 's'} ready, ${heldT.length} held, ${planned} planned (${aheadT.length} can plan ahead)`, `in order: ${(chore ? [`start a ready chore (worker ${chore.id})`, aheadMove] : [aheadMove, 'add a chore from what the metrics or the code point at']).map((m, i) => `${i + 1}. ${m}`).join('; ')}; 3. split a held ticket so the part that doesn't need the owner runs (${heldT.length ? ids(heldT) : 'none held'}); 4. give an open no-default question a default (${noDefault.length ? ids(noDefault) : 'none open'}); 5. propose the next goal from strategy.md (a proposal question naming the "How it wins" line it serves, supervisor.md §9)`);
    }
  }
  lap('strategy and idle', f);
  // the owner asked for one of the supervisor's settings and main doesn't have it yet
  {
    const um = goalMode(upkeepOrVirtual());
    for (const [key, v] of Object.entries(askedSettingsView()).filter(([, x]) => x.label === ASKED_SAVED)) {
      const words = (x) => (x === null ? 'no limit' : String(x));
      const arg = v.asked === null ? 'none' : String(v.asked);
      add('medium', 'owner-setting-unlanded', key, `the owner asked for ${key} ${words(v.asked)} (${v.act}); main has ${words(v.value)}`, `${um !== 'run' ? `Upkeep is ${holdWords(um)}: ` : ''}devteam.mjs chore start settings; devteam.mjs settings set ${key} ${arg} --for ${v.act}; devteam.mjs chore pr settings --title "settings: ${key} ${words(v.asked)}"; devteam.mjs merge --chore settings. While Upkeep is drained or parked, chore start and merge --chore refuse, so the value waits until Upkeep runs (or --force, logged)`);
    }
  }
  // A chat answer's quote that the supervisor's transcript doesn't show the owner typing: a record
  // for the owner to look at, never a block.
  for (const q of chatQuotesNotFound()) add('medium', 'chat-quote-not-found', q.id, `recorded from chat as the owner's words, "${q.said.slice(0, 120)}", and the supervisor's transcript has no owner message with them`, 'check it on the dashboard; if the owner never said it, correct the answer');
  // A thread answer whose cited turn doesn't bear it out: a record for the owner to look at, never a block.
  for (const x of threadAnswersUnbound()) add('medium', 'thread-answer-unbound', x.id, `recorded from a thread as the owner's words, but it ${x.why}`, 'check it on the dashboard; if the owner never said it, correct the answer');
  // fix 19: a turn the supervisor recorded with --rebind as another planner question's answer than the one its chip
  // showed, and the owner taking one back (answer --unrebind): a trust signal, low, each once (its key)
  for (const q of logObjects('question')) for (const x of Array.isArray(q.updates) ? q.updates : []) {
    if (typeof x.rebind !== 'string' || x.answer === undefined || writerClass(x.by) !== 'owner') continue;
    const sentFor = logGet(x.turn)?.planner_named || 'another question';
    if (rebindTaken(q, x)) add('low', 'planner-rebind-corrected', q.id, `the owner said ${x.turn} wasn't their answer to ${q.id} (the supervisor had recorded it with --rebind, sent while answering ${sentFor}: "${x.rebind}")`, 'read the thread again and ask them which question it answered; rebind only when the words name the other question', { key: `${q.id}@${x.turn}` });
    else add('low', 'planner-rebind', q.id, `recorded from ${x.turn}, which the owner sent while answering ${sentFor} (--rebind: "${x.rebind}")`, 'the owner sees it on the card and can take it back (answer --unrebind)', { key: `${q.id}@${x.turn}` });
  }
  // round 21 (final R F1): the owner wrote in a thread with a planner's open question's answering chip, and the
  // supervisor hasn't recorded it or marked it read (answer --not-answer, round 22) in the window an owner's thread
  // turn waits (THREAD_WAIT_MS): its default can't apply meanwhile, so it is read promptly. Medium, each turn once.
  // (round 23: one finding per question, naming every turn pending on it, each with its thread)
  for (const q of questions().filter((x) => x.pending_turns?.length)) {
    const ps = q.pending_turns;
    const ago = now - Date.parse(ps[0].at);
    // (round 27, final AC N1: a turn in its own thread recorded as another question's answer is named too, as that)
    const allSpent = ps.every((p) => p.spent_on);
    if (ago > THREAD_WAIT_MS) add('medium', 'planner-answer-unrecorded', q.id, allSpent ? `the owner wrote in ${q.id}'s own thread ${Math.round(ago / 60000)} min ago, in ${pendingWhere(ps, q.id)}, and ${q.id}'s own answer hasn't been recorded` : `the owner wrote with its answering chip ${Math.round(ago / 60000)} min ago in ${pendingWhere(ps, q.id)}, and ${q.id}'s answer hasn't been recorded from ${ps.length > 1 ? 'them' : 'it'}, nor ${ps.length > 1 ? 'have they' : 'has it'} been marked read`, `thread show ${[...new Set(ps.map((p) => p.thread))].join(', thread show ')}, then ${pendingMoves(ps, q.id)}`, { key: `${q.id}@${ps.at(-1).id}` });
  }

  // A thread the owner wrote in that has waited over 10 minutes for the supervisor: a reply dropped,
  // or the supervisor busier than it said. Timed from its oldest owed turn routed to the supervisor
  // or with no route (kit-104): a turn the responder has is never the supervisor's to wait on, and
  // a later turn of the responder's never restarts the clock. By id only: a subject's title may be page-written.
  const logNow = readLog().objects;
  const turnsNow = turnsByThread(logNow);
  for (const x of threadsNow.filter((y) => y.status === 'open' && y.waiting === 'supervisor')) {
    // an artifact note the owner handed to the supervisor waits from the hand-over (artifact-notes-1)
    if (x.subject?.kind === 'artifact' && x.handed?.to === 'supervisor') {
      const since = now - Date.parse(x.handed.at);
      if (since > THREAD_WAIT_MS) add('medium', 'thread-waiting', x.id, `the owner handed this note over ${Math.round(since / 60000)} min ago and has no reply`, `thread list --waiting, then thread show ${x.id} and reply with thread reply (first, when the work takes more than a turn)`);
      continue;
    }
    const first = owedIn(turnsNow.get(x.id) ?? [], logNow.get(x.id)).find((u) => u.routed_to !== 'responder');
    if (!first) continue;
    const ago = now - Date.parse(first.created_at);
    if (ago > THREAD_WAIT_MS) add('medium', 'thread-waiting', x.id, `the owner wrote in this thread ${Math.round(ago / 60000)} min ago and has no reply`, `thread list --waiting, then thread show ${x.id} and reply with thread reply (first, when the work takes more than a turn)`);
  }
  // A main copy's note handed to the responder and not marked in as long: it is the supervisor's to
  // finish (a responder that restarted lost the line), so the note never waits on it unbounded. By id only
  for (const x of threadsNow.filter((y) => y.status === 'open' && y.subject?.kind === 'artifact' && y.handed?.to === 'responder' && !y.check)) {
    const since = now - Date.parse(x.handed.at);
    if (since > THREAD_WAIT_MS) add('medium', 'thread-waiting', x.id, `the owner handed this note to the responder ${Math.round(since / 60000)} min ago and it isn't marked`, `thread show ${x.id}, then artifact notes <its slug> --at main; change the draft and mark it yourself with artifact addressed (supervisor.md, Artifact notes)`);
  }
  // The responder (kit-104). Overdue: a turn routed to it still owed past RESPONDER_OVERDUE_MS, or its
  // pending turn not followed up past RESPONDER_PENDING_MS (pendingOpen); high, so wait brings the supervisor,
  // which takes it (and every turn routes to it until it is answered). From the log alone, so an
  // answer or a resolve clears it. By id only.
  // A session's (kit-109): one high finding per session, naming its overdue turns; while it is open
  // sessionRoute skips the session, so its threads go to the responder or the supervisor
  for (const [w, os] of sessionsOverdue(logNow, now, turnsNow)) add('high', 'session-overdue', w, `${sessionWords(w, logNow)} has ${os.length === 1 ? 'a turn' : `${os.length} turns`} with no reply: ${os.map((o) => (o.why === 'owed' ? `the owner's turn ${o.turn} in ${o.thread}, ${o.min} min` : `its pending reply ${o.turn} in ${o.thread}, ${o.min} min with nothing after it`)).join('; ')}`, `answer each in its thread (thread show <t>, then thread reply <t>), and look at ${w}'s window; its threads go to the responder until then`);
  // A session's turn in a thread that doesn't bind to it: only a hand-written line makes one (a preview
  // whose record is gone can't be checked, so it isn't flagged)
  for (const [id, ts] of turnsNow) {
    const t = logNow.get(id);
    if (t?.type !== 'thread' || (isObj(t.subject) && t.subject.kind === 'preview' && !readPreviews().some((r) => r.name === t.subject.name))) continue;
    for (const u of ts) if (['ticket', 'planner'].includes(writerClass(u.created_by)) && boundWriter(t.subject, logNow) !== u.created_by) add('medium', 'thread-turn-unbound', u.id, `${u.created_by} wrote turn ${u.id} in ${id}, a thread not about its work`, `read it (thread show ${id}); a session replies only in threads bound to it, so this line was written by hand`);
  }
  // Replies over their budgets (m.latency; reply_slow_seconds, reply_slow_turns, handoff_slow_minutes):
  // more than reply_slow_turns of the last 50 owner turns slow to a first reply, or the median
  // hand-off to the supervisor over its budget. Medium: a trend to fix, never a turn to answer now
  // (thread-waiting and responder-overdue are those); the hub's Overview names it (helloPulse).
  const L = m.latency;
  if (L) {
    const why = [
      L.slow_turns.slow > L.budgets.slow_turns && `${L.slow_turns.slow} of the last ${L.slow_turns.of} owner turns waited longer than their budget for a first reply (${L.budgets.first_reply_s} s, ${L.budgets.supervisor_first_reply_s} s when the supervisor takes it)${L.slow_turns.waiting ? ` (${L.slow_turns.waiting} still waiting)` : ''}`,
      L.handoff_p50_s !== null && L.handoff_p50_s > L.budgets.handoff_s && `a hand-off to the supervisor waits ${Math.round(L.handoff_p50_s / 6) / 10} min at the median, over ${L.budgets.handoff_s / 60} min`,
    ].filter(Boolean);
    if (why.length) add('medium', 'reply-slow', 'threads', why.join('; '), "read metrics --json's latency: to_pane_s against pane_to_first_s says whether the kit's hop (the turn to its pane) or the agent's is slow, for turns typed at once (a held or queued turn has no typed_at); a slow hand-off waits on the supervisor's step, so take hand-offs before the tick's next step");
  }
  for (const o of responderOverdue(logNow, now, turnsNow)) add('high', 'responder-overdue', o.thread, o.why === 'owed' ? `the owner's turn ${o.turn} went to the responder ${o.min} min ago and has no answer` : `the responder's pending reply ${o.turn} has had no follow-up for ${o.min} min`, `answer it in the thread (thread show ${o.thread}, then thread reply ${o.thread}), then look at the responder (responder --resume)`);
  // Down or stuck: only while settings.responder is on, the fleet's session is up and the fleet is
  // neither parked nor draining (a park stops it on purpose; a drain refuses its start), so a project
  // with no fleet session raises none (ruling a-20261123-045530036-supervisor (b)).
  if (settings.responder !== false && fleetMode() !== 'park' && !draining()) {
    const h = responderHealth();
    // high once down RESPONDER_DOWN_HIGH_MS, by the accounts tick's record (a relaunch that keeps failing, or one it never makes)
    const since = h.session && h.problem ? Date.parse(accountsState()?.responder_down_since ?? '') : NaN;
    const mins = Number.isFinite(since) ? Math.max(0, Math.floor((now - since) / 60000)) : 0;
    if (h.session && h.problem) add(now - since >= RESPONDER_DOWN_HIGH_MS ? 'high' : 'medium', 'responder-down', 'responder', `the responder isn't running${mins ? ` (for ${mins} min)` : ''}: ${h.problem}; the owner's turns go to the supervisor meanwhile`, 'devteam.mjs responder --resume (supervisor.md §13)');
    else if (h.stuck) add('medium', 'responder-stuck', 'responder', `the responder's pane is waiting on a prompt: "${h.stuck}"; the owner's turns go to the supervisor meanwhile`, `look (tmux select-window -t '${tmuxTarget(RESPONDER_NAME)}') and clear it, or responder --stop then responder`);
  }
  // An owner's turn no supervisor terminal took, unseen or unanswered (undeliveredTurns): high, so
  // it reaches past the stalled supervisor (hello's alert: machine status, the hub). By id only.
  for (const x of undeliveredTurns(now)) add('high', 'thread-undelivered', x.id, `the owner wrote ${x.waited_min} min ago and no supervisor terminal took it; the supervisor ${x.checked}`, `the supervisor is not checking: resume it (inside tmux, so turns reach it at once) and answer thread show ${x.id}`);
  lap('threads and the responder', f);
  // A harness's runtime file committed by accident: it churns in every worktree and means nothing elsewhere.
  const trackedRuntime = (git(['ls-files'], mainRoot) ?? '').split('\n').filter((f) => f && isHarnessRuntime(f));
  if (trackedRuntime.length) add('medium', 'tracked-runtime-file', trackedRuntime.slice(0, 3).join(', '), `${trackedRuntime.length} agent-harness runtime file(s) are tracked in git (${trackedRuntime.slice(0, 5).join(', ')}): machine-local state that changes in every worktree`, `a chore (it changes .gitignore, so it needs the owner's answer): git rm --cached ${trackedRuntime.map((f) => `'${f}'`).join(' ')}, and add ${RUNTIME_RES.filter(([, re]) => trackedRuntime.some((f) => re.test(f))).map(([pat]) => pat).join(' ')} to .gitignore`);
  // A key that decrypts production, copied into every worktree, is readable by every agent
  // (code-style.md §10): production decrypts its own file, or the default one when it has none.
  const prodKey = fs.existsSync(path.join(mainRoot, 'config/credentials/production.yml.enc')) ? 'config/credentials/production.key' : fs.existsSync(path.join(mainRoot, 'config/credentials.yml.enc')) ? 'config/master.key' : null;
  const accounts = accountsState();
  if (!accounts?.exhausted && accounts?.capacity?.gap) add('medium', 'accounts-capacity-gap', 'cswap', `the accounts with room run out about ${accounts.capacity.runs_out_at}, before the first full one resets (${accounts.capacity.next_reset_at})`, 'tell the owner: add an account (cswap add), or slow the fleets until a reset');
  if (accounts?.exhausted) add('high', 'accounts-exhausted', 'cswap', 'every cswap account is at a usage limit', 'wait for a reset or add an account (cswap add)');
  for (const a of accounts?.needs_login ?? []) add('medium', 'account-needs-login', a, 'cswap can no longer refresh this account', 'log in with it in Claude Code, then cswap add');
  for (const a of accounts?.restart_gave_up ?? []) add('high', 'restart-gave-up', a, `this session keeps needing a restart (a usage limit, or its window gone after the machine stopped): restarted ${RESTART_MAX} times in 6 hours, so it is left alone until those attempts age out`, `look at why: ${a === 'supervisor' ? 'its pane' : `tmux capture-pane -p -t '${tmuxTarget(a)}'`}, its account's usage (cswap list) and what it was doing. It is retried by itself once an attempt is 6 hours old`);
  // a suspended session whose held line has not woken it: its resume refused, or a wait gone long
  {
    const refused = accounts?.wake_refused && typeof accounts.wake_refused === 'object' ? accounts.wake_refused : {};
    for (const { name, launch, since } of suspendedToWake(kitLaunchOf)) {
      // a claim alone pending names no file: its age is unknown, and only a refusal speaks then
      const age = since ? Date.now() - Number(since.slice(0, 15)) : 0;
      const why = typeof refused[name] === 'string' ? refused[name] : null;
      if (!why && !(age >= SUSPENDED_WAKE_LATE_MS)) continue;
      const v = accounts?.active_no_room ? { wait: `the active Claude account has no room (${String(accounts.active ?? 'unknown').slice(0, 80)}): nothing is woken, a park ruling's wake included, until it has` } : wakeVerdict(name, launch);
      const mins = Math.max(0, Math.round(age / 60000));
      add(why || age >= 4 * SUSPENDED_WAKE_LATE_MS ? 'high' : 'medium', 'suspended-not-woken', name, `suspended, with a line held for it ${mins} min, and not resumed: ${why ? `its resume was refused: ${why}` : v.wait ?? 'not woken yet'}`, why ? `see why in the dashboard's log, then ${launch[0]} ${launch[1]} --resume${v.force ? ' --force' : ''} (supervisor.md, recovery); the held line is typed once its input box shows` : v.wait ? `it is woken once what holds it ends (above); to resume it now anyway: ${launch[0]} ${launch[1]} --resume --force (it is logged)` : `resume it: ${launch[0]} ${launch[1]} --resume${v.force ? ' --force' : ''} (supervisor.md, recovery); the held line is typed once its input box shows`);
    }
  }
  if (accounts?.slot_held) {
    const since = accounts.slot_held_since ? Date.parse(accounts.slot_held_since) : Date.parse(accounts.at);
    const mins = Math.max(0, Math.round((Date.now() - since) / 60000));
    add(mins > 30 ? 'high' : 'medium', 'setup-slot-wait', 'setup-slots', `${plural(accounts.slot_held, 'gone session')} ${accounts.slot_held === 1 ? 'has' : 'have'} waited ${mins} min for a machine-wide setup slot to relaunch (each wait costs no attempt, so none of them ever gives up)`, 'a shorter worktree_setup (worktree_copy with npm install --prefer-offline), or more DEVTEAM_SETUP_SLOTS on this machine; ls ~/.devteam/setup-slots (each holder.json names its pid) shows what holds them');
  }
  if (accounts?.supervisor_limit) {
    // the id is read back from a file any agent could write: only one that could be an id is shown
    const id = SESSION_ID.test(accounts.supervisor_limit.session ?? '') ? accounts.supervisor_limit.session : null;
    add('high', 'supervisor-at-limit', 'supervisor', `the supervisor stopped at a usage limit: "${accounts.supervisor_limit.text}"${accounts.supervisor_limit.refused ? `; not restarted: ${String(accounts.supervisor_limit.refused).slice(0, 200)}` : ''}`, `once an account has room, exit it and resume its session (Claude Code: /exit, then ${supervisorRecovery(id, { pick: true }) ?? 'claude --resume, choosing its conversation'}): a running session keeps the limit even after the login changes`);
  }
  // the watchdog (kit-295): a supervisor out of its loop past three looks, and a dashboard that stopped
  const quiet = supervisorQuietNow(accounts);
  if (quiet) { const w = quietWords(quiet); add('high', 'supervisor-quiet', 'supervisor', w.detail, w.suggestion); }
  const dashDown = dashboardDown();
  if (dashDown) add('high', 'dashboard-down', 'dashboard', `the dashboard's minute stamp (run/dashboard-tick.json) is ${dashDown.minutes} min old: it has stopped, so nothing relaunches gone sessions, presses a lost Enter or watches the supervisor (run/dashboard.log says why)`, `restart it from the main checkout (supervisor.md §11): ${dashboardRespawn(tmuxSession())}`);
  if (prodKey && (settings.worktree_files ?? []).includes(prodKey)) add('high', 'production-key-in-worktrees', prodKey, `settings.worktree_files copies ${prodKey}, which decrypts production's credentials, into every worker's worktree`, `the owner's change (settings, gate-change): give agents only development and test keys. ${prodKey === 'config/master.key' ? 'Move production secrets to config/credentials/production.yml.enc with its own production.key, kept only on the platform and in the owner\'s shell, then' : 'Then'} drop ${prodKey} from worktree_files (code-style.md §10)`);
  // Spend, for the improvement loop (supervisor.md §9): what costs more than it should.
  if (m.cost.source === 'measured') {
    const pp = (id) => (m.cost.by_ticket[id] ?? 0) / ({ S: 1, M: 2 }[ts.get(id)?.size] ?? 1);
    const merged = [...ts.keys()].filter((id) => mergedAt(id) && m.cost.by_ticket[id] !== undefined).map(pp).sort((a, b) => a - b);
    if (merged.length >= 5) {
      const med = merged[Math.floor(merged.length / 2)];
      for (const id of ts.keys()) {
        const recent = !freedAt(id) || now - freedAt(id) < 7 * DAY;
        if (recent && m.cost.by_ticket[id] >= 5 && pp(id) > 2 * med) add('medium', 'costly-ticket', id, `$${m.cost.by_ticket[id].toFixed(2)}, ${(pp(id) / med).toFixed(1)}× the median merged ticket per point ($${med.toFixed(2)})`, 'find where it went (phase_usd, review churn, restarts losing the cache) and try a lever on the next tickets like it (supervisor.md §9)');
      }
    }
    const recentItems = spendItems().filter((x) => x.at >= now - 7 * DAY);
    const inSide = recentItems.reduce((a, x) => a + x.input + x.cache_read + x.cache_write, 0);
    const reads = recentItems.reduce((a, x) => a + x.cache_read, 0);
    if (inSide > 5e6 && reads / inSide < 0.6) add('medium', 'low-cache-hit', 'prompt cache', `${Math.round((100 * reads) / inSide)}% of input tokens were cache reads this week`, 'agents are re-reading context they could keep: fewer restarts, resume instead of re-launch, stable prompt prefixes (supervisor.md §9)');
    const tw = m.cost.per_point_this_week, lw = m.cost.per_point_last_week;
    if (tw && lw && tw.tickets >= 3 && lw.tickets >= 3 && tw.usd_per_point > 1.5 * lw.usd_per_point) add('medium', 'cost-per-point-rising', 'spend', `$${tw.usd_per_point} per merged point this week, $${lw.usd_per_point} last week`, 'find what changed (model, ticket mix, review rounds) and trial a fix (supervisor.md §9)');
  }
  // Time efficiency, from phase hours and review records, so a fleet whose spend is only reported
  // (or not known) gets them too: tickets spending most of their clock waiting, stages whose first
  // passes are mostly rejected, and tickets rated small that weren't.
  // a repo held on purpose for over MERGE_HOLD_CAP_MS in one unbroken run of renewed holds: each hold
  // is capped, but renewing it back to back could freeze merges for good, unseen
  for (const h of m.merge_holds ?? []) if (!h.ended && Date.now() - Date.parse(h.held_since) > MERGE_HOLD_CAP_MS) add('medium', 'merge-hold-long', h.repo, `${h.repo}'s merges have been held since ${h.held_since.slice(0, 16)}Z (${moveAgeWords(h.held_since)}), renewed back to back; now: ${h.reason}`, `merge release ${h.repo} and merge what waits, or ask the owner whether the freeze should go on`);
  const eff = m.efficiency;
  if (eff?.wait_hours_pct !== null && eff?.wait_hours_pct > 50 && m.tickets_merged >= EFF_MIN_MERGED()) add('medium', 'waiting-heavy', 'tickets', `${eff.wait_hours_pct}% of ticket hours were spent waiting (awaiting-word, blocked, parked, starting)`, 'answer review and merge requests the tick they arrive, give owner questions a default where one is allowed, and look at whether small tickets need every review stage (a trial, kept only while quality holds)');
  for (const x of m.mis_rated ?? []) add('low', 'mis-rated', x.id, `rated ${x.rated}, but: ${x.why.join('; ')}`, 'at the retro, fold what it teaches into how planners rate (a lesson), which tasks go to a fast model, or the review depth');
  for (const stage of ['spec', 'plan']) {
    const all = m.reviews?.by_stage?.[stage];
    // judged on the last 7 days once they hold enough first passes, so a fixed stage goes quiet
    // instead of carrying its history; else on every first pass, as before reviews were dated
    const recent = all?.last_7d?.first_passes >= EFF_MIN_PASSES();
    const st = recent ? all.last_7d : all;
    if (st && st.first_passes >= EFF_MIN_PASSES() && st.rejection_rate > 0.6) add('medium', 'review-churn', `${stage} review`, `${Math.round(100 * st.rejection_rate)}% of ${stage} first passes${recent ? ` in the last ${RECENT_DAYS} days` : ''} were rejected (${st.rejected} of ${st.first_passes})${st.top_blocking_rules?.length ? `; most cited: ${st.top_blocking_rules.slice(0, 3).map((x) => `${x.rule} ×${x.count}`).join(', ')}` : ''}`, `turn what first passes keep citing into what new sessions are told from the start: a lesson scoped to who writes the ${stage} (it reaches every new prompt), or a fix to the ${stage} template; or, if reviewers block on what isn't Critical or Important, fix the review prompt`);
  }
  // a worker's spec or plan approved with --no-selfcheck: the flag is for a draft no worker wrote (worker.md §4)
  // one per ticket and stage, so an ack of one stage's never sets the other's aside
  for (const x of m.approvals.unchecked_worker_drafts) add('medium', 'approval-unchecked', `${x.ticket} ${x.stage}`, x.changed ? `its ${x.stage} changed after its approval${x.why ? ` (with --no-selfcheck, "${String(x.why).slice(0, 80)}")` : ''}, and no passing self-check read the draft committed now` : `its ${x.stage} approved with --no-selfcheck ("${String(x.why ?? '').slice(0, 80)}"), though its worker logged work on it first`, `if the worker wrote the draft, have it run selfcheck ${x.stage} and approve the checked draft again; if no worker did (the owner wrote it), ack it with that reason`);
  const mt = m.model_tiers;
  if (mt && mt.unrouted.length >= TIER_MIN_TICKETS()) add('medium', 'fast-tasks-unrouted', 'build', `${mt.unrouted.length} of ${mt.tickets} recent tickets planned fast tasks (${mt.unrouted.reduce((a, x) => a + x.fast_tasks, 0)} of ${mt.unrouted.reduce((a, x) => a + x.tasks, 0)}) but spent under 5% of their build on a cheaper model (a floor: a worker's own cheap subagents count toward it too): ${mt.unrouted.slice(0, 4).map((x) => x.id).join(', ')}${mt.unrouted.length > 4 ? ', …' : ''}`, `have workers hand each \`Model: fast\` task to a subagent on settings.model_tiers.fast (worker.md §3); building it in the worker's own session is the exception, with its reason in the plan. Model misses so far: ${mt.misses} of ${mt.fast_tasks} fast tasks`);
  const unpriced = Object.entries(m.cost.unpriced_models ?? {});
  if (unpriced.length) add('low', 'unpriced-model', unpriced.map(([k]) => k).join(', '), `${unpriced.map(([k, n]) => `${k}: ${(n / 1e6).toFixed(1)}M tokens`).join('; ')} with no price, so spend undercounts`, 'the owner adds them to settings.model_prices ($ per million tokens: input, output, cache_read, cache_write; a "(fast)" one needs fast_multiple, its fast-mode multiple of those)');
  // The escaped-defects finding counts a window, not all time: defects since the last retro (where
  // each is worked through), or in the last ESCAPED_WINDOW_DAYS when that is shorter or there is no
  // retro. Counted all time, one old defect kept it firing every day, acked every day for nothing.
  // m.escaped_defects, the metric, is not windowed: it counts metrics' own --since (all time by default).
  {
    const retro = lastRetro();
    const retroAt = retro ? Date.parse(retro.created_at) : null;
    const byRetro = retroAt !== null && retroAt > now - ESCAPED_WINDOW_DAYS * DAY;
    const from = byRetro ? retroAt : now - ESCAPED_WINDOW_DAYS * DAY;
    const all = logObjects('observation').filter((o) => o.kind === 'escaped-defect');
    const n = all.filter((o) => Date.parse(o.created_at) > from).length;
    const window = byRetro ? `since the last retro (${dateOnly(retro.created_at)})` : `in the last ${ESCAPED_WINDOW_DAYS} days${retro ? '' : ' (no retro yet)'}`;
    // The subject is the all-time total, not n: n goes down (a retro, or defects ageing out), so a new
    // defect could repeat a subject already acked and stay hidden for finding_ack_hours. The total only
    // goes up, so each new defect is a new subject; it is also the subject acks before the window used.
    if (n) add('high', 'escaped-defects', `${all.length}`, `${plural(n, 'defect')} found after merge ${window}; ${m.escaped_defects} ${m.since ? `since ${dateOnly(m.since)}` : 'all time'}`, 'retro: which review or gate should have caught each one');
  }
  // Component lines on main: a gap is a severity-4 observation.
  // One per repo: home, then each repo link this machine can read (link-unreachable covers the rest).
  for (const name of ['home', ...Object.entries(settings.links ?? {}).filter(([, l]) => LINK_KINDS[l?.kind]?.hostsComponents).map(([id]) => id)]) {
    if (!repoReadable(name)) continue;
    const R = repo(name);
    const gap = coverageGapInfo(name, R);
    const at = name === 'home' ? '' : ` --repo ${name}`;
    if (gap.empty?.length) add('low', 'line-empty', name, `${gap.empty.length} owns glob(s) on ${R.mainRef()} match nothing: ${gap.empty.slice(0, 5).map((x) => `"${x}"`).join(', ')}`, 'remove or fix the glob in a chore PR (settings components); an empty glob blocks nothing');
    if (gap.count) add('high', 'unowned-files', name, `${R.mainRef()}${name === 'home' ? '' : ` (${name})`} has coverage gaps: ${gap.words} (devteam.mjs components check${at} lists them); no new ticket starts in ${name} until they clear`, 'a chore PR that extends a line (settings components), or moves the files into one', { sev: 4 });
  }
  lap('accounts and defects', f);
  // A ticket that reached its main before a ticket it depends on (merge refuses that, so this is a
  // merge by hand or in the forge's UI): its provider wasn't there when it landed. Read only where
  // both repos can be read; link-unreachable covers the rest. Only merges after this finding reached
  // home's main: merge didn't refuse them before, so older history raises nothing.
  const orderSince = upgradeAt('merged-out-of-order');
  // No start date (the kit's scripts aren't in main's history, or git couldn't read it): one finding says the two
  // merge checks can't judge, once main has a merge to judge (kit-1745).
  const undated = ['merged-out-of-order', 'merged-without-merge'].filter((k) => upgradeAt(k) === null);
  if (undated.length && mainRef() && ([...ts.values()].some((t) => mergedAt(t.id)) || git(['log', mainRef(), '--first-parent', '--merges', '-n', '1', '--format=%H']))) add('medium', 'merged-without-merge', 'start-date', `can't judge ${undated.join(' or ')}: found no commit on main that adds ${undated.length > 1 ? 'these checks' : 'this check'} to the kit's scripts/ (none does, or git couldn't search), so when ${undated.length > 1 ? 'they' : 'it'} began is unknown and no merge is checked for ${undated.length > 1 ? 'them' : 'it'}`, "until there is a start date, check by hand that main's merges went through devteam.mjs merge, each after the tickets it depends on; a date is found once main's history holds the kit's scripts/ and git can search it");
  for (const t of ts.values()) {
    const at = mergedAt(t.id);
    if (!at || orderSince === null || at < orderSince) continue;
    // a dependency closed done elsewhere was there from when its commit landed
    const early = (t.depends_on ?? []).filter((d) => ts.has(d) && factsRepo(d) && !(landedAt(d) && landedAt(d) <= at));
    const name = repoOfTicketLink(t);
    if (early.length) add('high', 'merged-out-of-order', t.id, `${t.id} reached ${name === 'home' ? '' : `${name}'s `}main before ${early.join(', ')}, which it depends on`, `check that ${t.id} works without ${early.length > 1 ? 'them' : 'it'}, and merge ${early.join(', ')} next; a revert is a ticket of its own`, { sev: 3 });
  }
  // A half-done merge (records in home landed, code not): the finding that names the fix.
  for (const t of ts.values()) if (recordsLandedOnly(t)) add('high', 'records-without-code', t.id, `${t.id}: ${RECORDS_ONLY_FIX(t.id)}`, `merge ${t.id} again: it re-checks at the same records and lands only the code`, { sev: 3 });
  // A merge on any repo's main that merge never made (a worker's push to its repo's main, a merge
  // on the forge's button): no gates, reviews or checks ran on it. A ticket that reads merged with
  // no merge-word act, and a merge commit whose branch head no merge act names. Only merges after
  // this finding reached home's main, so an existing project's history raises nothing.
  {
    const since = upgradeAt('merged-without-merge');
    if (since !== null) {
      const acts = logObjects('act').filter((a) => ['merge-word', 'merge-chore', 'approve-feature-plan', 'merge-session'].includes(a.class));
      // every sha a merge act names: a records-in-home ticket's act names its records merge's head too
      const heads = new Set(acts.flatMap((a) => [...String(a.what ?? '').matchAll(/\bat ([0-9a-f]{40})\b/g)].map((x) => x[1])));
      const worded = new Set(acts.filter((a) => a.class === 'merge-word').flatMap((a) => a.refs ?? []));
      // merge's act is logged seconds after the forge lands the merge (kit-808), so one that landed in the 2
      // minutes before the log was read, or since, raises nothing this run. A commit time in the future is
      // raised at once, so a date can't hide a merge.
      const justMerged = (at) => at <= Date.now() && logReadAt - at < MERGE_GRACE_MS;
      const seen = new Set();
      // each main's first-parent line since the check began (a day's slack for commit dates), read once;
      // a merge not on it is asked about alone, so the asks grow only with merges off that line
      const lines = new Map();
      const onMain = (name, M, sha) => {
        if (!lines.has(name)) lines.set(name, new Set((M.R.git(['log', M.sha, '--first-parent', `--since=${Math.floor(since / 1000) - 86400}`, '--format=%H']) ?? '').split('\n').filter(Boolean)));
        return lines.get(name).has(sha) || M.R.git(['merge-base', '--is-ancestor', sha, M.sha]) !== null;
      };
      for (const t of ts.values()) {
        const at = mergedAt(t.id);
        if (!at || at < since || worded.has(t.id)) continue;
        const sha = mergeShaFor(t.id);
        const name = repoOfTicketLink(t);
        seen.add(sha);
        if (justMerged(at)) continue;
        // landed after its main was resolved, whatever its commit's date: its act may be later than the log read
        const M = mains.get(name);
        if (M && !onMain(name, M, sha)) continue;
        add('high', 'merged-without-merge', t.id, `${t.id} reached ${name === 'home' ? '' : `${name}'s `}main at ${sha.slice(0, 12)} with no merge act: no gates, reviews or checks ran on it`, `if you merged it yourself outside merge (a change across two repos, both PRs by hand), merge ${t.id} --landed runs every check merge runs at the head that landed and logs its act; otherwise check it now (check-pr${name === 'home' ? '' : ` --repo ${name}`} at that sha, its records, its gates); a revert is a ticket of its own; then find how it landed (a push to main, the forge's button) and close that path`, { sev: 3 });
      }
      for (const [name, { R, sha: ref }] of mains) {
        // IT-1 widens it to any commit on main that no merge act landed: where every landing is a merge
        // commit (forge git, or merge_method merge), a commit on main's first-parent line that is no
        // merge is a push to main, raised from when this check reached home's main. With squash or
        // rebase a landing is a single commit no act names by its sha, so only merges are read there.
        const everyLandingMerges = R.settings.forge === 'git' || R.settings.merge_method === 'merge';
        const sinceAny = everyLandingMerges ? upgradeAt(PUSHED_TO_MAIN_TOKEN) : null;
        const from = sinceAny === null ? since : Math.min(since, sinceAny);
        for (const row of (R.git(['log', ref, '--first-parent', ...(sinceAny === null ? ['--merges'] : []), `--since=${Math.floor(from / 1000)}`, '--format=%H %ct %P']) ?? '').split('\n').filter(Boolean)) {
          const [sha, ct, , p2] = row.split(' ');
          if (p2 === undefined) {
            if (sinceAny === null || Number(ct) * 1000 <= sinceAny || seen.has(sha) || heads.has(sha) || justMerged(Number(ct) * 1000)) continue;
            add('high', 'merged-without-merge', `${name}:${sha.slice(0, 12)}`, `${name === 'home' ? '' : `${name}'s `}main has commit ${sha.slice(0, 12)}, no merge, that no merge act landed (a push to main): no gates, reviews or checks ran on it`, 'find what it changed and check it now; changes land through devteam.mjs merge, never a push to main', { sev: 3 });
            continue;
          }
          if (Number(ct) * 1000 < since || seen.has(sha) || heads.has(p2) || justMerged(Number(ct) * 1000)) continue;
          add('high', 'merged-without-merge', `${name}:${sha.slice(0, 12)}`, `${name === 'home' ? '' : `${name}'s `}main has merge ${sha.slice(0, 12)} (of ${p2.slice(0, 12)}) that no merge act made: no gates, reviews or checks ran on it`, 'find what it merged and check it now; merges go through devteam.mjs merge, never the forge\'s button or a push to main', { sev: 3 });
        }
      }
    }
  }
  lap('merges', f);
  // The registry: a link that no longer resolves, and lines drawn in the wrong place.
  {
    const reg = settings.links ?? {};
    let probes = {};
    try { probes = readJson(PROBE_FILE); } catch {}
    let fetches = {};
    try { fetches = readJson(FETCH_FILE); } catch {}
    for (const [id, l] of Object.entries(reg)) {
      const K = LINK_KINDS[l.kind];
      if (!K) continue;
      const fresh = ownEntry(probes, id)?.target === canonical(l) ? probes[id] : null;
      const why = K.reachable(l, id) ?? fresh?.problem ?? null;
      if (why) add('high', 'link-unreachable', id, why, K.fixHint(l, id));
      else if (K.hostsComponents && ownEntry(fetches, id)?.problem) add('high', 'repo-unreachable', id, fetches[id].problem, `check this machine can reach ${redactUrl(l.remote)} (credentials, network), then git -C ${shq(linkLocation(id))} fetch origin; the next tick fetches it again`);
      else if (fresh?.note) add('low', 'link-behind-auth', id, fresh.note, 'fine if the fleet needs no access to it; "check": false stops the daily probe');
    }
    if (linesDeclared(settings)) {
      const since14 = now - 14 * DAY;
      const refusals = groupBy(logObjects('observation').filter((o) => o.kind === 'footprint-refusal' && Date.parse(o.created_at) >= since14), (o) => o.subject);
      const shared = Object.entries(settings.components).filter(([, c]) => c?.shared).map(([n]) => n);
      for (const c of [...new Set([...Object.keys(refusals), ...shared])]) {
        // tickets, not heads or dry runs: one ticket refused three times is that ticket's
        const n = new Set((refusals[c] ?? []).map((o) => o.refs?.[0] ?? String(o.source_key ?? '').split(':')[1] ?? o.id)).size;
        const planned = shared.includes(c) ? [...ts.values()].filter((t) => Date.parse(t.created_at) >= since14 && (t.component === c || (t.touches_components ?? []).includes(c))).length : 0;
        if (n >= 3 || planned >= 3) add('medium', 'line-pressure', c, [n >= 3 && `footprint refusals on ${n} tickets in 14 days`, planned >= 3 && `${planned} tickets planned against the shared component in 14 days`].filter(Boolean).join('; '), 'the line may be in the wrong place: move it in a chore PR (settings components), or plan a contract ticket that settles the shared part');
      }
    }
  }
  linkDutyFindings(settings, now, add);
  lap('links', f);
  // A finding someone has looked at and set aside (`ack`) moves to acknowledged until the ack
  // expires or its subject changes; it is never hidden.
  const ackWindow = settings.finding_ack_hours * 3600000;
  // A merge commit on a main never changes, so an ack of one (merged-without-merge on <repo>:<sha>)
  // never lapses: it would only bring the same merge back a day later (kit-348). Only ack's own
  // lines, by the supervisor or the owner: a worker's finding-ack (observe) keeps the window, so it
  // can't hide a merge it pushed for good (final-1 F1). cmdAck words the same subjects "for good".
  // So does an untracked-work ack (kit-178): it is the record that the branch, worktree, PR, thread
  // or question stays, which a window would only bring back a day later.
  const lasting = (a) => a.source === 'ack' && ['supervisor', 'owner'].includes(writerClass(a.created_by)) && (/^merged-without-merge [^\s:]+:[0-9a-f]{12}$/.test(a.subject) || /^untracked-work [a-z]+:\S+$/.test(a.subject));
  // The owner's Yes in the Inbox to a question asked with --acks (ownerRuling) lasts its days, not the
  // window, and only while the finding reads as it did when asked; nothing else about it is a window ack.
  // A stuck move's finding set aside with ack --next --by (rung 2) lasts until its until, and never
  // more than ACK_BY_MAX_DAYS from when it was written, whatever a hand-edited until says.
  const dated = (o) => o.source === 'ack' && typeof o.until === 'string';
  const ackUntil = (o) => Math.min(Date.parse(o.until), Date.parse(o.created_at) + ACK_BY_MAX_DAYS * DAY);
  const acks = logObjects('observation').filter((o) => o.kind === 'finding-ack' && (o.source === 'question' ? !!ownerRuling(o, now) : (dated(o) ? now < ackUntil(o) : lasting(o) || now - Date.parse(o.created_at) < ackWindow)));
  // An ack of a move finding sets aside that move only: its subject names the move's kind, not the move,
  // so the next move of that kind on that subject (a new stage word) shares it. An ack written before
  // the move's since is of an earlier move and doesn't count, the move found as ackCount finds it
  // (final-1 I1: a 7-day --by would otherwise hide the next move's move-stalled, and refuse its ack).
  const moveSince = (x) => {
    if (!['no-next-move', 'move-owed', 'move-stalled'].includes(x.kind)) return NaN;
    const mv = moves.find((m) => `${m.subject} ${m.move}:${m.ref?.id ?? ''}` === x.subject);
    return mv ? Date.parse(mv.since) : NaN;
  };
  const ackOf = (x) => { const since = moveSince(x); return acks.filter((a) => a.subject === `${x.kind} ${x.subject}` && (a.source !== 'question' || rulingHolds(ownerRuling(a, now), x)) && (Number.isNaN(since) || !(Date.parse(a.created_at) < since))).sort(byTime).pop(); };
  // The move findings come last: a move is covered by what the run raised above (next-moves), but
  // not by a finding set aside: that ack is on the cover, never on the move.
  const moves = nextMoves();
  const unacked = f.filter((x) => !ackOf(x));
  // Rung 1 (owedCovers): an owed move's own cover is raised high, so it covers the move. Its base (the
  // severity it was raised at) is fixed first, so a ruling asked about it records and compares that.
  for (const x of owedCovers(moves, unacked)) {
    if (x.severity === 'high') continue;
    Object.defineProperty(x, 'base', { value: { severity: x.severity, ...(x.sev !== undefined ? { sev: x.sev } : {}) }, enumerable: false, configurable: true });
    Object.assign(x, { severity: 'high' }, x.sev !== undefined && x.sev < 3 ? { sev: 3 } : {});
  }
  for (const x of moveFindings(moves, unacked, now)) add(x.severity, x.kind, x.subject, x.detail, x.suggestion);
  // a silent worker that is a stuck root: its stale-worker finding is the one that names the goals
  // behind it (its own move is unflagged, so moveFindings has none to name them on)
  { const gs = staleGoals(moves); for (const x of f) if (x.kind === 'stale-worker' && gs.has(String(x.subject))) x.detail += `; ${gs.get(String(x.subject)).length === 1 ? 'a goal waits' : `${gs.get(String(x.subject)).length} goals wait`} on it: ${gs.get(String(x.subject)).map((t) => `"${t}"`).join(', ')}`; }
  lap('next moves', f);
  // the queue's shape: a long line names what makes it long, and a graph that can't use the fleet's
  // capacity says so (parallelism-low), with its best cuts
  const why = edgeWhy(ts);
  const openTs = new Map([...ts.values()].filter((t) => isActive(t) && !landedSha(t.id)).map((t) => [t.id, t]));
  const lineWhy = (m) => {
    if (m.ref?.kind !== 'ticket' || !openTs.has(m.ref.id)) return null;
    const seen = new Set(), files = new Map(), st = [m.ref.id];
    let edges = 0, hits = 0;
    while (st.length) {
      const a = st.pop();
      if (seen.has(a)) continue;
      seen.add(a);
      for (const d of (openTs.get(a).depends_on ?? []).filter((x) => openTs.has(x))) {
        edges++;
        const c = why(a, d);
        if (c.class === 'collision') { hits++; for (const f of c.files) files.set(f, (files.get(f) ?? 0) + 1); }
        st.push(d);
      }
    }
    const top = [...files].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 3).map(([f, n]) => `${f} (${n})`);
    return hits ? `${hits} of the ${edges} edges in its line only keep touches apart (D4), most over ${top.join(', ')}` : null;
  };
  for (const x of longChainFindings(moves, now, lineWhy)) add(x.severity, x.kind, x.subject, x.detail, x.suggestion);
  { const sh = graphShapeNow(); const x = parallelismFinding(sh, sh.slot_wait || !!memoryFull(settings)); if (x) add(x.severity, x.kind, x.subject, x.detail, x.suggestion); }
  // artificial waits past the grace (kit-1685): one low finding a ticket, observed daily so a wait cleared
  // later still counts in its window (waits --artificial --count), and one for the fleet
  {
    const past = artificialPast(now);
    for (const r of past) add('low', 'artificial-wait', r.id, r.waits.map((w) => `${w.words} (${w.kind}, since ${w.since})`).join('; '), `devteam.mjs waits ${r.id} shows it; the supervisor rules on it`, { key: r.kinds.join('+') });
    if (past.length) {
      const n = past.reduce((a, r) => a + r.kinds.length, 0);
      add('medium', 'artificial-waits', 'graph', `${plural(n, 'artificial wait')} past the grace on ${plural(past.length, 'ticket')}; the oldest: ${past[0].id} on ${past[0].waits[0].ref} (${past[0].waits[0].kind}) since ${past[0].since}`, 'devteam.mjs waits --artificial lists them; the supervisor rules on each: drop a dependency nothing needs or say why it is real (ticket set <id> depends_why), and release a hold whose causes are done');
    }
  }
  lap('graph', f);
  writeMovesCache(moves);
  // The ack budget (next-move@1's rung 2 from acks): an ack renewed every day would set a finding aside
  // for good. One set aside ack_budget times in its current run is spent: high, marked ack_spent, and
  // the supervisor's next ack is refused (cmdAck), so it acts on it, holds it, or asks the owner. After
  // the move findings, so a move's own finding counts too. A finding never set aside is never spent,
  // whatever the budget (ackSpent).
  // Each finding's severity as raised (the move findings' too), kept before the budget raises a spent one:
  // what an owner's ruling records and compares (askAcks, rulingHolds), so the budget counting the owner's
  // own ack never ends it, and a ruling asked once spent still ends at a real rise. Hidden from JSON.
  // A rung 1 cover keeps the base fixed before its raise (above).
  for (const x of f) if (!Object.prototype.hasOwnProperty.call(x, 'base')) Object.defineProperty(x, 'base', { value: { severity: x.severity, ...(x.sev !== undefined ? { sev: x.sev } : {}) }, enumerable: false, configurable: true });
  for (const x of f) if (ackSpent(ackCount(x, moves, ackWindow, now), moveSetting('ack_budget'))) Object.assign(x, { severity: 'high', ack_spent: true }, x.sev !== undefined && x.sev < 3 ? { sev: 3 } : {});
  const order = { high: 0, medium: 1, low: 2 };
  const sorted = f.sort((a, b) => order[a.severity] - order[b.severity]);
  m.findings = sorted.filter((x) => !ackOf(x));
  // a windowed run (metrics --since, retro) drops older findings: it counts but keeps no record, so
  // their first sighting isn't forgotten and their clock doesn't restart
  m.unattended = unattendedHigh(m.findings, now, { record: !since, moves });
  m.acknowledged = sorted.filter(ackOf).map((x) => { const a = ackOf(x); const r = a.source === 'question' ? ownerRuling(a, now) : null; return { ...x, ack: { by: a.created_by, at: a.created_at, reason: a.detail, until: r ? r.until : dated(a) ? new Date(ackUntil(a)).toISOString() : lasting(a) ? null : new Date(Date.parse(a.created_at) + ackWindow).toISOString(), ...(r ? { question: r.question } : {}), ...(dated(a) && typeof a.next === 'string' ? { next: a.next } : {}) } }; });
  lap('ack budget', f);
  return m;
}
