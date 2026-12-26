/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHORES } from './state.mjs';
import { CREDENTIALS_REFUSED } from './links.mjs';
import { DAY } from './base.mjs';
import { DRAIN_RETIRED } from './log.mjs';
import { FETCH_FILE } from './state.mjs';
import { FILES_TOO_LONG } from './hub/operator.mjs';
import { FULL_SHA } from './base.mjs';
import { HOME_CWD } from './base.mjs';
import { IMPACT_WORDS } from './log-sync.mjs';
import { KNOWLEDGE_IDS_MAX } from './log.mjs';
import { LINE_MAX } from './log.mjs';
import { LINK_KINDS } from './links.mjs';
import { LINK_PRS_FILE } from './state.mjs';
import { OBSERVATION_FILES } from './state.mjs';
import { OODA } from './state.mjs';
import { PROBE_AT_ONCE } from './observe.mjs';
import { RUNG } from './links.mjs';
import { SCHEMA } from './state.mjs';
import { SCOPE_HELP } from './links.mjs';
import { SETTINGS_DEFAULTS } from './settings-defaults.mjs';
import { SOURCE_FOR } from './state.mjs';
import { TURN_ID } from './threads.mjs';
import { UNSAFE_TEXT_ALL } from './links.mjs';
import { activeTickets } from './graph.mjs';
import { ancestorOf } from './base.mjs';
import { answerIsRun } from './remediation.mjs';
import { appendLog } from './log-sync.mjs';
import { argv } from './state.mjs';
import { asList } from './state.mjs';
import { batchedReads } from './base.mjs';
import { byTime } from './log-sync.mjs';
import { calls } from './log-sync.mjs';
import { choreIdle } from './state.mjs';
import { choreLatest } from './goals.mjs';
import { choreSlug } from './goals.mjs';
import { clauseAt } from './answers.mjs';
import { closeStuckQuestions } from './move-findings.mjs';
import { collectMetrics } from './metrics-collect.mjs';
import { command } from './state.mjs';
import { correctionOf } from './log-sync.mjs';
import { criticalPath } from './graph.mjs';
import { currentTicketId } from './log.mjs';
import { die } from './base.mjs';
import { doorAgreed } from './log-sync.mjs';
import { doorCovers } from './log-sync.mjs';
import { doorNextWords } from './log-sync.mjs';
import { doorPick } from './log-sync.mjs';
import { doorPickNamed } from './log-sync.mjs';
import { doorPickUndone } from './log-sync.mjs';
import { dropLogCache } from './log-sync.mjs';
import { edgeWhy } from './holds.mjs';
import { execFileSync } from 'node:child_process';
import { factsRepo } from './repos.mjs';
import { features } from './graph.mjs';
import { filesFlag } from './hub/operator.mjs';
import { findCycle } from './graph.mjs';
import { firstLine } from './reviews.mjs';
import { flagNum } from './state.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { fromSensor } from './sensors.mjs';
import { ghSpec } from './repos.mjs';
import { gitReadCache } from './base.mjs';
import { gitTimed } from './base.mjs';
import { goalImpact } from './log-sync.mjs';
import { grantTurnWhy } from './dashboard/data.mjs';
import { grantWordsWhy } from './dashboard/data.mjs';
import { hasCredentials } from './links.mjs';
import { holdLine } from './panes.mjs';
import { holdWords } from './holds.mjs';
import { hostCheck } from './host.mjs';
import { hostRefusedWhileRunning } from './host.mjs';
import { impactOf } from './log-sync.mjs';
import { inInbox } from './decide.mjs';
import { incidentSeverity } from './probes.mjs';
import { isDoorQuestion } from './log-sync.mjs';
import { isHeld } from './graph.mjs';
import { isIncident } from './probes.mjs';
import { isObj } from './canvas-command.mjs';
import { isUpkeep } from './holds.mjs';
import { json } from './base.mjs';
import { ladder } from './links.mjs';
import { landedSha } from './graph.mjs';
import { latestPerTrack } from './reviews.mjs';
import { lineFits } from './log-sync.mjs';
import { linkMaintains } from './links.mjs';
import { linkTextProblem } from './links.mjs';
import { listFlag } from './state.mjs';
import { liveLogDir } from './log.mjs';
import { loadSettings } from './settings.mjs';
import { logFileFor } from './log.mjs';
import { logFileText } from './log-sync.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { logWriter } from './log.mjs';
import { mainRoot } from './state.mjs';
import { memo } from './graph.mjs';
import { nameThere } from './log-sync.mjs';
import { nextMoves } from './next-moves.mjs';
import { nowIso } from './base.mjs';
import { nudgeSupervisor } from './sessions.mjs';
import { observeSpend } from './spend.mjs';
import { observeWaits } from './orient.mjs';
import { onPath } from './probes.mjs';
import { out } from './base.mjs';
import { outsideWrite } from './observe.mjs';
import { ownEntry } from './canvas-command.mjs';
import { ownerWriter } from './log.mjs';
import { planners } from './panes.mjs';
import { positional } from './state.mjs';
import { probeLinks } from './observe.mjs';
import { pruneDuty } from './machine-prune-run.mjs';
import { questionView } from './log-sync.mjs';
import { questions } from './log-sync.mjs';
import { readChoreFacts } from './goals.mjs';
import { readJson } from './base.mjs';
import { readLog } from './log-sync.mjs';
import { readUntracked } from './goals.mjs';
import { readinessGoal } from './goals.mjs';
import { readsAtOneSha } from './base.mjs';
import { recordsInHomeId } from './repos.mjs';
import { recordsRepo } from './repos.mjs';
import { redactUrl } from './links.mjs';
import { registryAttestGap } from './goals.mjs';
import { remediationDenied } from './remediation.mjs';
import { remediationDeniedWords } from './remediation.mjs';
import { remediationOf } from './remediation.mjs';
import { repo } from './repos.mjs';
import { repoOfTicketId } from './repos.mjs';
import { repoReadable } from './repos.mjs';
import { reservedFor } from './answers.mjs';
import { reservedWords } from './answers.mjs';
import { rest } from './state.mjs';
import { reviewApproves } from './world-model.mjs';
import { reviewDepthNeedsYes } from './ask.mjs';
import { reviewStats } from './reviews.mjs';
import { runProbe } from './observe.mjs';
import { rungFor } from './trust.mjs';
import { rungHistory } from './trust.mjs';
import { saysRun } from './remediation.mjs';
import { scopeValid } from './links.mjs';
import { setDieThrows } from './base.mjs';
import { sevScope } from './probes.mjs';
import { signalKeyOf } from './observe.mjs';
import { spansOverlap } from './answers.mjs';
import { spawn } from 'node:child_process';
import { spawnSync } from 'node:child_process';
import { supervisorOnly } from './log.mjs';
import { supervisorWayOut } from './log.mjs';
import { tableCells } from './reviews.mjs';
import { throttleFails } from './observe.mjs';
import { ticketGoals } from './holds.mjs';
import { ticketReviews } from './reviews.mjs';
import { tickets } from './graph.mjs';
import { tidyFinishedWorktrees } from './fleet.mjs';
import { timedOut } from './box-pins.mjs';
import { turnBindings } from './answers.mjs';
import { turnClause } from './answers.mjs';
import { turnDecisionWhy } from './answers.mjs';
import { unsafeLocator } from './links.mjs';
import { upkeepAllows } from './chore-idle.mjs';
import { upkeepOrVirtual } from './holds.mjs';
import { waitsOf } from './holds.mjs';
import { warn } from './base.mjs';
import { writeJson } from './base.mjs';
import { writeLearning } from './scores.mjs';
import { writeMovesCache } from './move-findings.mjs';
import { writeText } from './recover.mjs';
import { writerClass } from './log.mjs';
/* imports end */
// ---- the order of the Inbox: computed on every read, never stored ----
// The supervisor rates: each goal's impact (1 to 4, against the strategy), and on every question
// its stake and urgency (1 to 3 each) and the open questions one of its answers would settle. The
// kit counts what it can (tickets held up, tickets behind them, a default) and orders:
//   own   = impact × stake × urgency + unblock        unblock = min(12, 2 per ticket held up on
//           the critical path + 1 per ticket held up off it + 1 per ticket behind them)
//   own   = ceil(own / 2) when the question has a default (the fleet goes on at the deadline),
//           unless that default fires within DEFAULT_SOON_HOURS
//   score = own + the own of every open question it settles, through other settling questions too
// Unrated counts as stake 2 and urgency 2 with blocks, else 1; no goal or an unjudged one as
// impact 2. Urgency 3 counts as 3 only while the question holds up a waiting ticket, is about an
// open incident, or has a default, else as 2. settles counts only for a stake-3 question that shares a goal or feature
// with what it settles. A parked goal's question: urgency 1, no unblock.
// The order is by score within two bands. Above the rest, however they are rated (a low score
// must not bury them): one-way doors, what only the owner can do, goal approvals, a question
// holding up a waiting ticket or an open incident, a default about to fire, and a question that
// would settle any of those. Not while the question's goal is parked. Ties: more settled, then
// older, then id.
export const STAKE_WORDS = { 3: 'decides whether the work goes ahead', 2: 'changes the design or the plan', 1: 'a detail' };
export const STAKE_ACTION_WORDS = { 3: 'a goal or milestone waits on it', 2: 'a feature waits on it', 1: 'one ticket waits on it' };
export const FLOOR_KINDS = { 'one-way-door': 'a one-way door', 'owner-action': 'only you can do it', 'goal-approval': 'a goal waits on your approval' };
export const DEFAULT_SOON_HOURS = 4;
export const URGENCY_WORDS = { 3: 'work is stopped on it now', 2: 'work will stop on it before this milestone is done', 1: 'nothing waits on it yet' };
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
// An answer is a choice when it is that label, with or without a note after " — ".
export const sameAnswer = (answer, label) => { const norm = (x) => String(x ?? '').trim().toLowerCase(); return !!label && [norm(answer), norm(String(answer ?? '').split(' — ')[0])].includes(norm(label)); };
// The goals and features a question is about: its goal, else its tickets' (the one it is about and
// those it blocks). Upkeep is no goal here: nobody judges its impact.
export function questionAbout(q) {
  const ts = tickets();
  const about = [...new Set([q.ticket, ...(q.blocks ?? [])].filter((id) => ts.has(id)))];
  const goals = (q.goal ? [logGet(q.goal)] : about.flatMap((id) => ticketGoals(ts.get(id)))).filter((g) => g?.type === 'goal' && !isUpkeep(g));
  return { goals: [...new Map(goals.map((g) => [g.id, g])).values()], features: [...new Set(about.map((id) => ts.get(id).feature).filter((f) => f && f !== CHORES))] };
}
// An incident-fix question's blocks names its incident (p-…): one still open backs an urgency of 3
// as a waiting ticket does.
export const blocksOpenIncident = (blocks) => (blocks ?? []).some((b) => { const p = logGet(b); return isIncident(p) && p.status !== 'resolved'; });
export const sharesWork = (a, b) => a.goals.some((g) => b.goals.some((h) => h.id === g.id)) || a.features.some((f) => b.features.includes(f));
// The rank of every question in the Inbox (the open ones whose goal is not let go: a question
// outside that list adds nothing to another's score), by id.
export function inboxRanks(inbox) {
  const sub = activeTickets();
  const crit = findCycle(sub) ? new Set() : new Set(criticalPath(sub).path);
  const waiting = (id) => sub.has(id) && !landedSha(id);
  const dependents = new Map();
  for (const [id, t] of sub) for (const d of t.depends_on ?? []) (dependents.get(d) ?? dependents.set(d, []).get(d)).push(id);
  const byId = new Map(inbox.map((q) => [q.id, q]));
  const about = new Map(inbox.map((q) => [q.id, questionAbout(q)]));
  const now = Date.now();
  const facts = new Map();
  for (const q of inbox) {
    const a = about.get(q.id);
    const judged = a.goals.map((g) => ({ g, i: goalImpact(g.id) })).filter((x) => x.i).sort((x, y) => y.i.level - x.i.level)[0] ?? null;
    const goal = judged?.g ?? a.goals[0] ?? null;
    const parked = q.goal_hold === 'park';
    const held = [...new Set(q.blocks)].filter(waiting);
    const onPath = held.filter((id) => crit.has(id)).length;
    const after = new Set();
    const walk = (id) => { for (const d of dependents.get(id) ?? []) if (!after.has(d)) { after.add(d); walk(d); } };
    held.forEach(walk);
    const behind = [...after].filter((id) => waiting(id) && !held.includes(id)).length;
    const given = q.urgency ?? (q.blocks.length ? 2 : 1);
    const incident = blocksOpenIncident(q.blocks);
    const clamped = given === 3 && !parked && !held.length && !q.default && !incident;
    const soon = !!q.default && Date.parse(q.deadline) - now <= DEFAULT_SOON_HOURS * 3600000;
    const floor = parked ? null : soon ? 'its default is about to fire' : FLOOR_KINDS[q.kind] ?? (held.length ? 'work is waiting on it' : incident ? 'an open incident waits on it' : null);
    const parts = {
      goal: goal?.id ?? null, goal_title: goal?.title ?? null, goal_impact: judged?.i.level ?? 2, judged: !!judged, impact_by: judged?.i.by ?? null,
      stake: q.stake ?? 2, urgency: parked ? 1 : clamped ? 2 : given, urgency_given: q.urgency ?? null, rated: q.stake != null || q.urgency != null,
      held_up: held.length, on_path: onPath, behind, unblock: parked ? 0 : Math.min(12, 2 * onPath + (held.length - onPath) + behind),
      default: !!q.default, default_soon: soon, parked, floor, age_days: Math.floor((now - Date.parse(q.asked_at)) / DAY),
      settles: q.stake === 3 ? [...new Set(q.settles)].filter((id) => id !== q.id && byId.has(id) && sharesWork(a, about.get(id))) : [], settled_by: [],
    };
    const full = parts.goal_impact * parts.stake * parts.urgency + parts.unblock;
    facts.set(q.id, { q, parts, own: parts.default && !soon ? Math.ceil(full / 2) : full });
  }
  for (const [id, f] of facts) for (const m of f.parts.settles) facts.get(m).parts.settled_by.push(id);
  for (const [id, f] of facts) {
    const seen = new Set([id]);
    const walk = (x) => { for (const m of facts.get(x).parts.settles) if (!seen.has(m)) { seen.add(m); walk(m); } };
    walk(id);
    seen.delete(id);
    f.all = [...seen];
    f.score = f.own + f.all.reduce((s, m) => s + facts.get(m).own, 0);
    // keeps "a question ranks above everything it settles" true across the bands
    f.floor = f.parts.floor ?? (!f.parts.parked && f.all.some((m) => facts.get(m).parts.floor) ? 'it would settle one that is' : null);
  }
  const order = [...facts.values()].sort((x, y) => (y.floor ? 1 : 0) - (x.floor ? 1 : 0) || y.score - x.score || y.all.length - x.all.length || x.q.asked_at.localeCompare(y.q.asked_at) || x.q.id.localeCompare(y.q.id));
  const ranks = new Map();
  order.forEach((f, i) => {
    const { q, parts: p } = f;
    const chips = [];
    if (f.all.length) chips.push(`would settle ${f.all.length} other question${f.all.length > 1 ? 's' : ''}`);
    if (p.held_up) chips.push(`holds up ${plural(p.held_up, 'ticket')}${p.on_path ? `, ${p.on_path} on the critical path` : ''}${p.behind ? `, ${p.behind} more behind ${p.held_up > 1 ? 'them' : 'it'}` : ''}`);
    if (p.default) chips.push(`goes ahead with the default${q.deadline ? ` at ${q.deadline.slice(0, 16).replace('T', ' ')} UTC` : ''}`);
    // what the supervisor judged says so: the owner reads a rating as a rating, not a fact
    if (p.goal) chips.push(p.judged ? `for ${p.goal_title} (${p.impact_by === 'owner' ? 'your rating' : 'the supervisor\'s rating'}): ${IMPACT_WORDS[p.goal_impact]}` : `for ${p.goal_title}: its impact is not judged yet`);
    if (q.stake != null) { const w = q.kind === 'owner-action' ? (q.stake > 1 ? STAKE_ACTION_WORDS[q.stake] : null) : q.stake !== 2 ? STAKE_WORDS[q.stake] : null; if (w) chips.push(`the supervisor's rating: ${w}`); }
    if (p.urgency === 3 && p.held_up) chips.push(URGENCY_WORDS[3]);
    if (p.parked) chips.push('its goal is parked');
    if (p.age_days >= 3) chips.push(`waiting ${p.age_days} days`);
    const sum = [
      `impact ${p.goal_impact} (${p.judged ? IMPACT_WORDS[p.goal_impact] : p.goal ? 'not judged yet, counted as 2' : 'no goal, counted as 2'})`,
      `× stake ${p.stake} (${q.stake != null ? (q.kind === 'owner-action' ? STAKE_ACTION_WORDS : STAKE_WORDS)[p.stake] : 'not rated, counted as 2'})`,
      `× urgency ${p.urgency} (${p.parked ? 'its goal is parked' : p.urgency_given === 3 && p.urgency === 2 ? 'rated 3, counted as 2: it holds up no waiting ticket or open incident and has no default' : p.urgency === 3 && !p.held_up ? `rated 3, backed by ${p.default ? 'its default' : 'an open incident'}` : p.urgency_given != null ? URGENCY_WORDS[p.urgency] : `not rated, counted as ${p.urgency}`})`,
      ...(p.unblock ? [`+ ${p.unblock} for the tickets it holds up`] : []), ...(p.default && !p.default_soon ? ['halved for its default'] : []),
      ...(f.all.length ? [`+ ${f.score - f.own} from the ${plural(f.all.length, 'question')} it would settle`] : []),
    ].join(' ');
    ranks.set(q.id, { score: f.score, own: f.own, position: i + 1, of: order.length, top: i === 0 && q.stake != null && q.urgency != null, floor: f.floor, chips, reason: [...chips, ...(p.settled_by.length ? [`may be settled by ${p.settled_by.join(', ')}`] : [])].join('; '), sum: `score ${f.score}: ${sum}`, parts: { ...p, settles: f.all } });
  });
  return ranks;
}
// Questions in Inbox order, each with its rank (null for one outside the Inbox: closed, or its
// goal let go; those follow, oldest first).
export function rankQuestions(qs, inbox = qs) {
  const ranks = inboxRanks(inbox);
  return qs.map((q) => ({ ...q, rank: ranks.get(q.id) ?? null })).sort((a, b) => (a.rank?.position ?? Infinity) - (b.rank?.position ?? Infinity) || a.asked_at.localeCompare(b.asked_at));
}
// What holds each item that needs the owner: a ticket id, or plan-<feature> for a planner, to the
// open Inbox question holding it (asked for the ticket or naming it in blocks; for a planner, one of
// its waiting_on_owner). With several, the first in Inbox order: the one the owner answers first.
export function heldByMap() {
  const qs = rankQuestions(questions().filter(inInbox));
  const H = new Map();
  const hold = (key, qid) => { if (!H.has(key)) H.set(key, qid); };
  const ps = planners();
  for (const q of qs) {
    if (q.detail) continue;
    for (const id of [q.ticket, ...(q.blocks ?? [])].filter(Boolean)) hold(id, q.id);
    for (const p of ps) if (p.waiting_on_owner.includes(q.id)) hold(`plan-${p.feature}`, q.id);
  }
  return H;
}
export function cmdQuestions() {
  let qs = questions();
  const inbox = qs.filter(inInbox);
  if (flagStr('id')) qs = qs.filter((q) => q.id === flagStr('id'));
  else if (!flags.all) qs = inbox;
  qs = rankQuestions(qs, inbox);
  if (flags.json) return json(qs);
  if (!qs.length) return out('no questions');
  for (const q of qs) {
    out(`${q.id}  [${q.kind}, ${q.status}${q.detail ? ', detail: blocks nothing' : ''}${q.goal_hold ? `, its goal ${holdWords(q.goal_hold)}` : ''}]${q.blocks.length ? ` blocks ${q.blocks.join(',')}` : ''}${q.new_because ? `\n  Asked again because: ${q.new_because}` : ''}\n  ${q.question}`);
    for (const c of q.choices) out(`  - ${c.label}${c.label === q.recommendation ? ' (recommended)' : ''}${c.detail ? `: ${c.detail}` : ''}${c.effect ? ` For users: ${c.effect}` : ''}`);
    for (const l of q.links) out(`  see: ${l.title} (${l.url ?? (l.remote ? `repo ${l.remote}` : `${l.ref ? `${l.ref}:` : ''}${l.path}`)})`);
    if (q.review) out(`  review: ${q.review.page?.path} at ${String(q.review.commit).slice(0, 12)} (${q.review.ref})${q.review.data ? `, ${q.review.data.rows} rows` : ''}; ${q.result_status} (devteam.mjs review show ${q.id})`);
    if (q.recommendation) out(`  recommend: ${q.recommendation}${q.confidence != null ? ` (${Math.round(q.confidence * 100)}%)` : ''}`);
    if (q.no_default) out(`  no default, because: ${q.no_default}`);
    // round 21: the owner's turn sent with its answering chip, which nothing has recorded (round 22: an answer, or a
    // question back or an aside: the supervisor reads it, and records it or marks it read)
    // (round 23: every one pending, each with its thread)
    for (const p of q.pending_turns ?? []) out(p.spent_on ? `  the owner wrote in ${p.thread} (${q.id}'s own thread) (${p.id}, ${p.at}): "${String(p.text).replace(UNSAFE_TEXT_ALL, ' ').replace(/\s+/g, ' ').trim()}"; it was recorded as ${p.spent_on}'s answer, and ${q.id}'s isn't recorded: its default waits; ask them there about ${q.id} and record their reply, ${nameThere(q.id, p.thread)}` : `  the owner wrote in ${p.thread}${p.own_thread ? ` (${q.id}'s own thread)` : ''} with its chip (${p.id}, ${p.at}): "${String(p.text).replace(UNSAFE_TEXT_ALL, ' ').replace(/\s+/g, ' ').trim()}"; its default waits: record it if it answers it (answer ${q.id} "<their answer>" --from-turn ${p.id}), else ${p.own_thread ? `ask them there (a turn in its own thread is never marked read), ${nameThere(q.id, p.thread)}` : `mark it read (answer ${q.id} --not-answer ${p.id})`}`);
    if (q.why_asked?.reasons?.length) out(`  why asked: ${q.why_asked.reasons.join(', ')}${q.class ? ` (${q.class}, rung ${q.why_asked.rung ?? '-'} of ${q.why_asked.ceiling ?? '-'})` : ''}`);
    if (q.answer) out(`  answer (${q.answered_by}): ${q.answer}`);
    if (q.autonomy) out(`  next time: ${q.autonomy.class} at rung ${q.autonomy.rung} (${RUNG[q.autonomy.rung]})${q.autonomy.scope ? ` for ${q.autonomy.scope}` : ''}`);
    if (q.standing_rule) out(`  standing rule: ${q.standing_rule}`);
    if (q.settles.length && q.status === 'open') out(`  settles, if answered "${q.settles_if}": ${q.settles.join(', ')}`);
    // only a rated question prints its rank: an unrated one prints as it always did
    if (q.rank?.parts.rated) out(`  rank: ${q.rank.score}${q.rank.reason ? ` (${q.rank.reason})` : ''}`);
  }
}
// next: the owner's next best step, the top of the Inbox, and why it is there. (What the fleet
// starts next is still `ready`, in the owner's priority order.)
export function cmdNext() {
  const qs = rankQuestions(questions().filter(inInbox));
  const [top, ...then] = qs;
  const owner = top ? { id: top.id, kind: top.kind, question: top.question, rank: top.rank, then: then.map((q) => ({ id: q.id, question: q.question, score: q.rank.score })) } : null;
  if (flags.json) return json({ owner });
  if (!owner) return out('you    nothing: the Inbox is empty');
  out(`you    ${top.id}  ${top.question}`);
  if (top.rank.reason) out(`       ${top.rank.reason}`);
  if (top.rank.floor) out(`       above the ordinary questions: ${top.rank.floor}`);
  out(`       ${top.rank.sum}`);
  if (then.length) out(`       then: ${then.slice(0, 3).map((q) => `${q.id} (score ${q.rank.score})`).join(', ')}${then.length > 3 ? `, ${then.length - 3} more` : ''}`);
}

// An act: a decision the supervisor made. For a ladder class it checks the rung first and refuses
// (writing nothing) when the supervisor may not act alone; an owner-only class needs an owner answer.
// Whether the supervisor may make a call in class cls (scope), and on what authority: the class's
// rung, an owner's answer or a default (approved q-…), a standing rule (approved k-…), or the
// constitution for a class the ladder doesn't hold. Exits 3 when the rung says ask first. One
// answer authorises one call (a decision, or an act that is its own decision); a question that
// declared its acts (ask --approves) authorises one call for each.
export function authorise(cls, scope, approved, refs, verb) {
  const L = ladder();
  const ownerOnly = (L.owner_only ?? []).includes(cls);
  let approval = null;
  let rule = null;
  if (approved?.startsWith('k-')) {
    rule = logGet(approved);
    if (rule?.type !== 'knowledge' || writerClass(rule.created_by) !== 'owner' || rule.status !== 'accepted') die(`${approved} is not a standing rule of the owner's (accepted knowledge the owner wrote)`);
    // Only a rule the owner scoped to this class: a project-wide preference ("flags first") is
    // guidance, never authority over every class on the ladder.
    if (rule.scope !== `class:${cls}`) die(`${approved} applies to ${rule.scope}; a standing rule authorises a call only when the owner scoped it to its class (answer … --rule "…" --rule-scope class:${cls})`);
    if (ownerOnly && !(L.owner_rules ?? []).includes(cls)) die(`${cls} is the owner's (constitution.md); a standing rule never covers it: ask`);
    if (cls === 'production-remediation') die('production-remediation tops out at ask with a default: a standing rule never covers it, so the owner sees each one coming');
  } else if (approved) {
    const q = logGet(approved);
    approval = q?.type === 'question' ? questionView(q) : null;
    if (!approval || !['answered', 'defaulted'].includes(approval.status)) die(`${approved} is not an answered question`);
    if (approval.status === 'defaulted') { const why = defaultGap(approval); if (why) die(`${why}: its default approves nothing; ask again`); }
    reviewApproves(approval, `${verb} --approved`);
  }
  // approve-plan may cite the owner's answer to a one-way door asked at goal level (constitution.md §4);
  // the act checks it against the ticket's goals and its plan review, not as an approve-plan answer.
  const doorCited = cls === 'approve-plan' && isDoorQuestion(approval);
  // a chore-idle question approves one thing, in another class: the drop of the chore it asked about,
  // through chore drop --approved, which checks the PR and writes the words (kit-177)
  const idleCited = approval?.class === choreIdle.CLASS;
  if (idleCited) {
    const why = choreIdle.citeGap(approval, { cls, refs });
    if (why) die(why);
    if (verb !== 'chore drop') die(`${approved} is carried out by chore drop ${refs[0].slice('chore-'.length)} --approved ${approved}, never ${verb}`);
  }
  if (approval && !doorCited) {
    if (approval.class !== cls && !idleCited) die(`${approved} was asked in class ${approval.class ?? '(none)'}, not ${cls}`);
    const declared = approval.approves ?? [];
    if (declared.length) {
      const part = refs.flatMap((x) => String(x).split(',')).find((r) => declared.includes(r));
      if (!part) die(`${approved} approves ${declared.join(', ')}; name the one this ${verb === 'decide' ? 'decision' : 'act'} is for in --refs`);
      const used = calls().find((a) => a.approved_by === approved && (a.refs ?? []).includes(part) && !(a.class === 'approve-plan' && isDoorQuestion(approval)));
      if (used) die(`${approved} already approved ${used.type === 'decision' ? 'a decision' : 'an act'} for ${part} (${used.id}); ask again for another`);
    } else {
      // a door's answer cited for the plans it covers (approve-plan) never uses it up for its own class
      const used = calls().find((a) => a.approved_by === approved && !(a.class === 'approve-plan' && isDoorQuestion(approval)));
      if (used) die(`${approved} already approved ${used.type === 'decision' ? 'a decision' : 'an act'} (${used.id}); ask again for another`);
    }
  }
  const def = L.classes[cls];
  let rung;
  let authority = 'constitution';
  if (ownerOnly) {
    if (!approval || approval.status !== 'answered') die(`${cls} is the owner's (constitution.md); it needs an owner answer in that class (--approved <qid>)`);
    authority = 'answer';
  } else if (def) {
    rung = rungFor(cls, scope);
    if (rule) authority = 'standing-rule';
    else if (approval) {
      if (approval.status === 'defaulted' && rung < 2 && !idleCited) die(`${cls} is on rung ${rung} (${RUNG[rung]}); a defaulted answer is not approval there`);
      authority = approval.status === 'defaulted' ? 'default' : 'answer';
    } else if (rung < 3) {
      process.stderr.write(`devteam: ${cls}${scope ? ` (${scope})` : ''} is on rung ${rung} (${RUNG[rung]}); ask first:\n  devteam.mjs ask --class ${cls} --question "…" --recommendation "…"${['strategy-change', 'self-change', 'exterior-change', 'priority-change'].includes(cls) ? ' --from <id>' : ''}${rung === 2 ? ' --default "…"' : ''} --reasons below-rung\nthen ${verb} with --approved <qid>.\n`);
      process.exit(3);
    } else authority = 'rung';
  } else {
    if (!(L.constitutional ?? []).includes(cls) && !idleCited) warn(`class "${cls}" is not in constitution.md (ladder, constitutional or owner-only)`);
    if (rule) authority = 'standing-rule';
    else if (approval) authority = approval.status === 'defaulted' ? 'default' : 'answer';
  }
  return { rung, ceiling: def?.ceiling, authority, approval, doorCited };
}
// A decision an act may carry out: the supervisor's, and not corrected (decide again after a correction).
// A decision made on the class's own trust (its rung, or a default) lapses when the class drops after
// it: a stockpiled call can't outlive the correction that took the trust back.
export function decisionFor(id) {
  const d = logGet(id);
  if (d?.type !== 'decision') die(`no decision ${id}`);
  if (correctionOf(d)) die(`${id} was corrected (${correctionOf(d).reason}); decide again`);
  if (['rung', 'default'].includes(d.authority) && rungHistory(d.class, d.scope ?? null).some((e) => e.by === 'correction' && e.at > d.created_at)) die(`${d.class} dropped to rung 1 after ${id} was decided; decide again`);
  // The authority a decision records is checked against the log, not taken on its word: a decision
  // line is the supervisor's own, so one written by hand can't carry trust it never had.
  const why = decisionAuthorityGap(d);
  if (why) die(`${id} records authority it doesn't have (${why}); decide again`);
  return d;
}
// Whether an applied default stands in for the owner. Only where it could fire when the owner saw the
// question: its class on rung 2 or above as asked (why_asked.rung, in the line the question's hash
// covers, so a class promoted later doesn't wake an old rung-1 default), and only once its deadline
// passed with no answer. answer --defaulted asks it of now; authorise, a decision's authority and
// log-check ask it of when the default was applied, so a defaulted line written by hand approves
// nothing either. A question from before defaults had deadlines is judged on its rung alone.
export function defaultGap(v, now = null) {
  const rung = v.why_asked?.rung;
  if (typeof rung === 'number' && rung < 2) return `${v.id} was asked on rung ${rung} (${RUNG[rung] ?? '?'}), where a default never stands in for the owner`;
  const at = now ?? v.answered_at;
  if (v.deadline && at && Date.parse(at) < Date.parse(v.deadline)) return now ? `${v.id}'s default fires at ${v.deadline}; until then it is the owner's to answer` : `${v.id} was defaulted before its deadline (${v.deadline})`;
  return null;
}
export function decisionAuthorityGap(d) {
  const L = ladder();
  const ownerOnly = (L.owner_only ?? []).includes(d.class);
  const q = d.approved_by?.startsWith('q-') ? logGet(d.approved_by) : null;
  const v = q?.type === 'question' ? questionView(q) : null;
  // a chore-idle question approves only the drop of its own chore (kit-177), whatever the line claims
  const idle = v?.class === choreIdle.CLASS;
  if (idle) {
    const why = choreIdle.citeGap(v, { cls: d.class, refs: d.refs, what: d.what });
    if (why) return why;
    if (d.authority !== (v.status === 'defaulted' ? 'default' : 'answer')) return `${v.id} is ${v.status}, and this records authority ${d.authority}`;
  }
  const inClass = v && (idle || v.class === d.class || (d.class === 'approve-plan' && isDoorQuestion(v)));
  if (ownerOnly && !(d.authority === 'standing-rule' && (L.owner_rules ?? []).includes(d.class))) return v && inClass && v.status === 'answered' ? answerUseGap(d, v) : `${d.class} is the owner's and needs the owner's answer in that class`;
  switch (d.authority) {
    case 'answer': return v && inClass && v.status === 'answered' ? answerUseGap(d, v) : `no answered ${d.class} question ${d.approved_by ?? ''}`.trim();
    // A default stands in for the owner only where the owner put the class on rung 2 (ask with a
    // default), only once the question's deadline passed with no answer, and once, as decide
    // enforces: a decision line written by hand gets the same rule.
    case 'default': {
      if (!(v && inClass && v.status === 'defaulted' && v.default)) return `no defaulted ${d.class} question ${d.approved_by ?? ''}`.trim();
      // for a chore-idle question the rung is that class's, read by citeGap above
      if (!idle && (!L.classes[d.class] || rungFor(d.class, d.scope ?? null) < 2)) return `${d.class} is not on rung 2 or above${d.scope ? ` for ${d.scope}` : ''}, so a default is not approval there`;
      return defaultGap(v) ?? answerUseGap(d, v);
    }
    case 'standing-rule': { const k = logGet(d.approved_by ?? ''); return k?.type === 'knowledge' && writerClass(k.created_by) === 'owner' && k.status === 'accepted' && k.scope === `class:${d.class}` ? null : `no accepted owner rule scoped class:${d.class}`; }
    case 'rung': return L.classes[d.class] && rungFor(d.class, d.scope ?? null) >= 3 ? null : `${d.class} is not on rung 3`;
    case 'constitution': return (L.constitutional ?? []).includes(d.class) || !L.classes[d.class] ? null : `${d.class} is on the ladder, not constitutional`;
    default: return `unknown authority ${d.authority}`;
  }
}
// An owner's answer approves one call, as decide and act enforce (or one per item it approves),
// and the call is about what the question was: a decision line written by hand gets the same rule,
// so it can't reuse an answer that already approved something, or carry one asked about another
// ticket. The earliest call citing the answer (for that item) is the one it approved.
export function answerUseGap(d, v) {
  const refs = (d.refs ?? []).flatMap((x) => String(x).split(','));
  if (v.ticket && !refs.includes(v.ticket) && !(v.approves ?? []).some((a) => refs.includes(a))) return `${v.id} was asked about ${v.ticket}, not ${refs.join(', ') || 'nothing'}`;
  if (d.class === 'approve-plan' && isDoorQuestion(v)) return null; // a goal-level door covers each plan it names (approve-plan's own check)
  const declared = v.approves ?? [];
  const part = declared.length ? refs.find((r) => declared.includes(r)) : null;
  if (declared.length && !part) return `${v.id} approves ${declared.join(', ')}, and this names none of them`;
  const first = calls().filter((c) => c.approved_by === v.id && !(c.class === 'approve-plan' && isDoorQuestion(v)) && (!part || (c.refs ?? []).flatMap((x) => String(x).split(',')).includes(part))).sort(byTime)[0];
  return first && first.id !== d.id ? `${v.id} already approved ${first.type === 'decision' ? 'a decision' : 'an act'}${part ? ` for ${part}` : ''} (${first.id})` : null;
}
// What a command's act would be about, for --decision: the act must be about something the decision named.
export function citeTargets() {
  const [a, b] = positional;
  switch (command) {
    case 'merge': return [a, flagStr('chore') !== undefined ? `chore-${choreSlug(flagStr('chore'))}` : null, flagStr('plan'), flagStr('plan') ? `plan-${flagStr('plan')}` : null].filter(Boolean);
    case 'ticket': return ['add', 'set', 'hold', 'release', 'done-elsewhere'].includes(a) ? [b] : null;
    case 'withdraw': return [a];
    case 'goal': return a === 'hold' ? [b === 'upkeep' ? upkeepOrVirtual().id : b, b] : null;
    case 'worker': return [a, ...(features().get(tickets().get(a)?.feature)?.goals ?? [])];
    case 'planner': return [a, `plan-${a}`, ...asList(flags.goal)];
    case 'fleet': return ['fleet', ...logObjects('goal').map((g) => g.id)];
    case 'remediate': return a ? [`remediation:${a}`] : null;
    case 'link': return [`link:${b}`];
    default: return null;
  }
}
// --decision on a command that logs its own act: checked before the command runs (see dispatch).
export const citing = () => flagStr('decision') ?? undefined;

// --signal on act, decide, ask and problem add: the signals the record answers (observation-signal@1),
// each a signal key (signalKeyOf) or an observation's id, kept as given. parseArgs keeps a repeated
// flag's last use only, so every use is read from the words here. Each is checked against the log: an
// o- word is an observation's id, and a key is one a signal there goes by (an observation's, a
// correction's, or thread:<t-id>), so a mistyped one is refused before anything is written.
export function signalsFlag() {
  if (flags.signal === undefined) return undefined;
  const own = argv.includes('--') ? argv.slice(0, argv.indexOf('--')) : argv;
  const given = [];
  own.forEach((a, i) => {
    if (a !== '--signal' && !a.startsWith('--signal=')) return;
    const end = own.findIndex((w, j) => j > i && w.startsWith('--'));
    const words = [...(a === '--signal' ? [] : [a.slice('--signal='.length)]), ...own.slice(i + 1, end === -1 ? own.length : end)];
    if (!words.length || words.some((w) => !w.trim())) die("--signal names the signals this answers: --signal <signal key|o-id>… (a signal's key, or an observation's id)");
    given.push(...words);
  });
  const signals = [...new Set(given)];
  const max = SCHEMA.$defs.types.act.properties.signals.maxItems;
  if (signals.length > max) die(`--signal takes at most ${max} signals, not ${signals.length}: name the ones this answers`);
  const keys = new Set([...logObjects('observation').map(signalKeyOf), ...calls().filter(correctionOf).map((a) => `correction:${a.class}:${a.scope ?? 'any'}`), ...logObjects('thread').map((t) => `thread:${t.id}`)]);
  for (const v of signals) {
    const o = logGet(v);
    if (v.startsWith('o-') && o?.type !== 'observation') die(`--signal ${v}: no observation ${v} in the log`);
    if (o && o.type !== 'observation') die(`--signal ${v}: that is ${/^[aeiou]/.test(o.type) ? 'an' : 'a'} ${o.type}; a signal is a signal's key or an observation's id (what it is about goes in --refs)`);
    if (!o && !keys.has(v)) die(`--signal ${v.length > 100 ? `${v.slice(0, 100)}…` : v}: no signal in the log goes by that key (a key is an observation's --key, or <kind>:<subject>); name an observation's id instead, or copy the key from orient`);
  }
  return signals;
}

export function cmdDecide() {
  const what = rest ? rest.join(' ') : flagStr('what');
  const cls = flagStr('class');
  if (!cls || !what) die('usage: decide --class c [--scope s] [--approved qid|kid] [--options "a" "b"] [--rationale "…"] [--confidence 0-1] [--refs ids] [--on k-…|p-…] [--signal <key|o-id>…] [--irreversible] -- "<what you decided>"');
  supervisorOnly('decide');
  if (cls === 'drain') die(`decide --class drain: ${DRAIN_RETIRED}`);
  if (cls === 'improvement-trial') upkeepAllows('a new trial');
  let scope = flagStr('scope') ?? null;
  const approved = flagStr('approved') ?? null;
  const refs = asList(flags.refs);
  if (cls === 'improvement-trial') reviewDepthNeedsYes(what, approved, refs, 'decide');
  // --on: the knowledge or problems the call rests on, a link for the lineage and the learning
  // record, apart from refs (an act stays within refs) and from approved_by (authorise reads only
  // that). Knowledge must be accepted: a candidate isn't the project's yet, and a retired one no
  // longer is. An id in both would read as what the call is about and what it rests on at once.
  const on = flags.on === true ? die('--on names the knowledge or problems the decision rests on: --on <k-…|p-…>…') : [...new Set(asList(flags.on))];
  if (on.length > KNOWLEDGE_IDS_MAX) die(`--on takes at most ${KNOWLEDGE_IDS_MAX} ids (a log line is at most ${LINE_MAX} bytes): cite the ones the call turns on`);
  for (const k of on) {
    const o = logGet(k) ?? die(`--on ${k}: no such knowledge or problem`);
    if (!['knowledge', 'problem'].includes(o.type)) die(`--on ${k} is ${o.type === 'observation' ? 'an' : 'a'} ${o.type}: a decision rests on knowledge or a problem (cite what it is about in --refs)`);
    if (o.type === 'knowledge' && o.status !== 'accepted') die(`${k} is ${o.status}: a decision rests only on accepted knowledge`);
    if (refs.includes(k)) die(`${k} is in both --refs and --on: --refs is what the decision is about, --on what it rests on`);
  }
  const signals = signalsFlag();
  // a remediation decision names the remediation it runs
  if (cls === 'production-remediation') {
    upkeepAllows('a remediation', { noForce: true });
    const rs = refs.filter((r) => String(r).startsWith('remediation:'));
    if (rs.length !== 1) die('a production-remediation decision names exactly one remediation:<action> in --refs (and, if there is one, the incident it is for)');
    const r = remediationOf(rs[0].slice('remediation:'.length));
    const rel = refs.filter((x) => String(x).startsWith('release:'));
    if (r.kind === 'rollback' && rel.length !== 1) die('a rollback decision names its target in --refs release:<version>');
    if (r.kind !== 'rollback' && rel.length) die(`${r.name} is a ${r.kind}, not a rollback: it takes no release`);
    // the answer is about this remediation (and release), and went with the recommendation
    if (approved?.startsWith('q-')) {
      const q = questionView(logGet(approved) ?? die(`no question ${approved}`));
      for (const ref of [rs[0], ...rel]) if (!(q.blocks ?? []).includes(ref)) die(`${approved} was asked about ${(q.blocks ?? []).join(', ') || 'nothing in particular'}, not ${ref}`);
      if (q.status === 'answered' && (!q.matched || !answerIsRun(logGet(approved), q.label ?? q.answer))) die(`${approved}'s answer ("${q.answer}") isn't a yes to running it (recommended: "${q.recommendation}"): a remediation runs only on a yes`);
      if (q.status === 'defaulted' && !saysRun(q.default)) die(`${approved} defaulted to "${q.default}": a remediation runs only on a yes`);
      const denied = remediationDenied(q, rs[0], rel[0] ?? null);
      if (denied) die(remediationDeniedWords(r.name, rel[0] ?? null, denied));
      if (q.status === 'defaulted' && String(q.default ?? '').trim().toLowerCase() !== String(q.recommendation ?? '').trim().toLowerCase()) die(`${approved} defaulted to "${q.default}", not its recommendation: a remediation runs only on a yes`);
    }
  }
  // an incident fix is scoped by the incident's computed severity, never by the caller
  // (one incident per decision, so a low one can't carry a high one past the ladder), and an answer
  // approves a decision only for the incident it was asked about, at the same scope
  if (cls === 'incident-fix') {
    upkeepAllows('an incident fix');
    const incs = refs.map((r) => logGet(r)).filter(isIncident);
    if (incs.length !== 1) die(`an incident-fix decision names exactly one incident in --refs (sensor incident …), then the fix ticket's id; it names ${incs.length}`);
    const inc = incs[0];
    // a fix names its ticket too, picked first: ticket add takes only a decision that names it, and
    // an answer approves one decision, so a fix decided without it meant asking the owner again
    if (!/^\s*(watch|ignore)\b/i.test(what) && !refs.some((r) => r !== inc.id && !/^[a-z]-\d{8}-/.test(r))) die(`a fix decision names its fix ticket's id in --refs too (pick it first): --refs ${inc.id} <ticket-id>. ticket add needs a decision that names the ticket, and an answer approves one decision, so leaving it out means asking again; "watch …" or "ignore …" needs no ticket`);
    // an incident fix is a fix ticket (kit-820): the kit follows only kind fix to its release and check,
    // so an existing ticket of another kind is never the fix: a new id is, added as kind fix
    for (const r of refs) {
      const t = r === inc.id ? null : logGet(r);
      if (t?.type === 'ticket' && t.kind !== 'fix') die(`${r} is a ${t.kind ?? 'kindless'} ticket, and an incident fix is a fix ticket, so its release and check are followed: name a new id in --refs instead, then add it as kind fix: ticket add <new-id> --json '{"kind":"fix",…}' --decision <this decision's id>`);
    }
    const want = sevScope(incidentSeverity(inc));
    if (scope && scope !== want) die(`${inc.id} has computed severity ${incidentSeverity(inc)}: its scope is ${want}, not ${scope}`);
    scope = want;
    if (approved?.startsWith('q-')) {
      const q = logGet(approved);
      if (!(q?.blocks ?? []).includes(inc.id)) die(`${approved} was asked about ${(q?.blocks ?? []).join(', ') || 'no incident'}, not ${inc.id}`);
      if (q.scope && q.scope !== scope) die(`${approved} was asked at ${q.scope}; ${inc.id} is ${scope} now: ask again`);
    }
  }
  const confidence = flagNum('confidence');
  if (confidence !== undefined && !(confidence >= 0 && confidence <= 1)) die('--confidence is a number from 0 to 1');
  if (['approve-spec', 'approve-plan'].includes(cls) && !tickets().has(refs[0])) die(`${cls} names the ticket first: --refs <ticket-id> [other ids]`);
  if (cls === 'goal-readiness') readinessGoal(refs);
  // a noise ruling explains observations by citing them (orientClusters); one that cites none explains nothing
  // (or the fixed incident it rules there is nothing to learn from: incidentDebt)
  if (cls === 'orient-noise' && !refs.some((r) => { const x = logGet(r); return x?.type === 'observation' || (x?.type === 'problem' && isIncident(x) && x.status === 'resolved'); })) die('a noise ruling names the observations it explains: --refs <signal key> <o-…>… (or a fixed incident with nothing to keep: --refs <p-…>)');
  const a = authorise(cls, scope, approved, refs, 'decide');
  if (a.doorCited && a.approval.ticket !== refs[0] && !(features().get(tickets().get(refs[0])?.feature)?.goals ?? []).includes(a.approval.goal)) die(`${approved} answered a one-way door for ${a.approval.ticket ?? a.approval.goal ?? 'something else'}, not for ${refs[0]} or a goal its feature serves`);
  const line = appendLog({
    type: 'decision', class: cls, scope: scope ?? undefined, what, rationale: flagStr('rationale'), options: flags.options !== undefined ? listFlag('options') : undefined,
    confidence, refs, reversible: !flags.irreversible, rung: a.rung, ceiling: a.ceiling, authority: a.authority, approved_by: approved ?? undefined, knowledge: on.length ? [...new Set(on)] : undefined, signals,
  }, 'supervisor');
  out(line.id);
}

export function cmdAct() {
  const what = rest ? rest.join(' ') : flagStr('what');
  const decision = flagStr('decision') ? decisionFor(flagStr('decision')) : null;
  if (decision && flagStr('class') && flagStr('class') !== decision.class) die(`${decision.id} is in class ${decision.class}; an act carrying it out takes its class`);
  if (decision && (flagStr('approved') || flagStr('scope'))) die(`an act carrying out ${decision.id} takes its scope and approval from it; pass no --scope or --approved`);
  const cls = decision?.class ?? flagStr('class');
  if (!cls || !what) die('usage: act --decision d-… [--signal <key|o-id>…] -- "<what you did>"   |   act --class c [--scope s] [--approved qid|kid] [--refs ids] [--signal <key|o-id>…] [--irreversible] [--no-selfcheck "<why>" (approve-spec|plan)] -- "<what you did>"   (without --decision the act is its own decision)');
  supervisorOnly('act');
  const signals = signalsFlag();
  if (flags['no-selfcheck'] !== undefined && !['approve-spec', 'approve-plan'].includes(cls)) die('--no-selfcheck goes with approve-spec and approve-plan only');
  // --repo: the repo link the act was about (a release, staging, production), when not home
  const rid = flagStr('repo');
  if (rid && rid !== 'home' && !LINK_KINDS[ownEntry(loadSettings().links, rid)?.kind]?.hostsComponents) die(`--repo ${rid}: not a repo link (devteam.mjs links)`);
  if (cls === 'improvement-trial') upkeepAllows('a new trial');
  // the old fleet drain act held every session, Upkeep's too, with no bound: a move is fleet drain --move
  if (cls === 'drain') die(`act --class drain: ${DRAIN_RETIRED}`);
  // an incident fix is decided first (one incident, its computed scope, an answer about it)
  if (cls === 'production-remediation') die('a remediation is run by remediate <action> --decision <d-…>, which logs its act');
  if (cls === 'incident-fix') upkeepAllows('an incident fix');
  if (cls === 'incident-fix' && !decision) die('an incident-fix act carries out a decision: decide --class incident-fix --refs <p-id> <ticket-id> …, then act --decision <d-id>');
  const scope = decision ? decision.scope ?? null : flagStr('scope') ?? null;
  const approved = decision ? decision.approved_by ?? null : flagStr('approved') ?? null;
  const refs = flags.refs !== undefined ? asList(flags.refs) : decision?.refs ?? [];
  if (cls === 'improvement-trial') reviewDepthNeedsYes(what, approved, refs, 'act');
  // An act carries out what its decision covered, nothing else.
  if (decision) {
    const outside = refs.filter((r) => !(decision.refs ?? []).includes(r));
    if (outside.length) die(`${decision.id} covers ${(decision.refs ?? []).join(', ') || 'no refs'}; ${outside.join(', ')} ${outside.length > 1 ? 'are' : 'is'} outside it: decide again for ${outside.length > 1 ? 'them' : 'it'}`);
    if (['approve-spec', 'approve-plan'].includes(cls) && refs[0] !== decision.refs?.[0]) die(`${decision.id} approves ${decision.refs?.[0]}; a ${cls} act under it names that ticket first`);
  }
  // A decision was authorised when it was made; an act without one is authorised now.
  let auth;
  if (decision) {
    const q = approved?.startsWith('q-') ? logGet(approved) : null;
    const approval = q?.type === 'question' ? questionView(q) : null;
    auth = { rung: undefined, approval, doorCited: cls === 'approve-plan' && isDoorQuestion(approval) };
  } else auth = authorise(cls, scope, approved, refs, 'act');
  const { approval, doorCited } = auth;
  // Classes that are about one ticket name it first in refs; checkTicket finds approvals by it.
  if (['approve-spec', 'approve-plan'].includes(cls) && !tickets().has(refs[0])) die(`${cls} names the ticket first: --refs <ticket-id> [other ids]`);
  // one ticket per approval: the checks below (the self-check, the one-way doors, the TL;DR) read the first
  // ref, and approvalOf reads only the first of an act that carries selfcheck; the other refs are shas, messages, acts
  if (['approve-spec', 'approve-plan'].includes(cls)) {
    const more = [...new Set(refs.slice(1).filter((r) => r !== refs[0] && tickets().has(r)))];
    if (more.length) die(`${cls} approves one ticket per act: ${refs[0]} first, and ${more.join(', ')} ${more.length > 1 ? 'are tickets' : 'is a ticket'} too; ${decision ? `decide again for each ticket (${decision.id} names ${(decision.refs ?? []).filter((r) => tickets().has(r)).join(', ')})` : 'log an act for each'}`);
  }
  if (cls === 'approve-plan') {
    const t = tickets().get(refs[0]);
    const doors = t.one_way_doors ?? [];
    let goalDoor = null;
    // door questions answered with a marked alternative: any one named in the plan and its review approves
    let picks = [];
    if (doorCited) {
      if (!doors.length) die(`${t.id} lists no one-way doors; ${approved} has nothing to cover`);
      if (approval.status !== 'answered') die(`${approved} was not answered by the owner; a one-way door needs the owner's answer, never a default`);
      if (!doorAgreed(approval)) {
        const pick = doorPick(approval) && !doorPickUndone(approval, questions()) ? doorPick(approval) : null;
        if (!pick) die(`${approved} was answered "${String(approval.answer ?? '').slice(0, 80)}", not its recommendation ("${approval.recommendation}") nor a choice it marked "approves" that the owner picked themselves, with no later answer to the same door: a plan built on the recommendation isn't what the owner said yes to; replan to their answer and ask about that${doorNextWords(t, approved)}`);
        picks.push({ id: approved, pick });
      }
      if (approval.ticket !== t.id) {
        // a question asked for one ticket is that ticket's door, never a goal-level one for another
        if (approval.ticket) die(`${approved} was asked for ${approval.ticket}, not ${t.id}: a ticket's door answer covers that ticket only${doorNextWords(t, [approved, ...doors].join('\n'))}`);
        const goals = features().get(t.feature)?.goals ?? [];
        if (!doorCovers(approval)) die(`${approved} is a one-way-door question for neither ${t.id} nor a goal`);
        if (!goals.includes(approval.goal)) die(`${approved} answered a one-way door for goal ${approval.goal}, but ${t.id}'s feature ${t.feature} serves ${goals.join(', ') || 'no goal'}; an answer for another goal never covers this plan`);
        goalDoor = approved;
      }
    } else if (doors.length && !questions().some((q) => isDoorQuestion(q) && q.ticket === t.id && q.status === 'answered' && doorAgreed(q))) {
      // the owner picked a marked alternative: that answer approves the plan built on it, once the
      // plan and its approving review name it (below); any one named pick approves, as any one agreed door does
      const qs = questions();
      picks = qs.filter((q) => isDoorQuestion(q) && q.ticket === t.id && doorPick(q) && !doorPickUndone(q, qs)).map((q) => ({ id: q.id, pick: doorPick(q) }));
      if (!picks.length) die(`${t.id} lists one-way doors; the owner answers a one-way-door question (--ticket ${t.id}) before its plan is approved, or you cite the owner's answer to the goal's one-way-door question (--approved <qid>) and the plan review says it covers the plan (constitution.md §4)${doorNextWords(t, doors.join('\n'))}`);
    }
    // The plan opens with its TL;DR, so a low-risk plan can be approved from it (quality.md §6).
    // where the records are: home's ticket/<id> for records in home, else the ticket's repo (an act:
    // fails fast on a missing or wrong checkout)
    const R = recordsRepo(t.id);
    const ref = [`ticket/${t.id}`, `origin/ticket/${t.id}`].find((r) => R.resolveCommit(r));
    const plan = ref ? R.git(['show', `${ref}:${R.projectRel}/tickets/${t.id}/plan.md`]) : null;
    if (plan === null) die(`no plan.md for ${t.id} on ticket/${t.id}; approve a plan once it is committed`);
    const tldr = tldrGap(plan);
    if (tldr) die(`${t.id}'s plan ${tldr}; send it back to the worker (quality.md §6)`);
    // a plan on the owner's pick of a marked alternative says so, and the latest approving plan review
    // says the same, so the approval is of the plan built on that pick (quality.md §3)
    if (picks.length) {
      const reviewsOk = latestPerTrack(ticketReviews(t.id, R.name === 'home' ? { ref } : { ref, repo: R }), 'plan').filter((r) => r.verdict === 'APPROVE');
      const named = picks.find((p) => doorPickNamed(plan, p.id, p.pick) && reviewsOk.some((r) => (r.doorPicks ?? []).some((d) => d.id === p.id && d.pick.toLowerCase() === p.pick.trim().toLowerCase())));
      if (!named) die(`${picks.map((p) => `${p.id} was answered "${p.pick}", a choice it marked "approves" but not its recommendation`).join('; ')}: the plan approves only when it is built on that pick and both the plan and its latest approving plan review say so, each on the line "- One-way door ${picks[0].id}: ${picks[0].pick}"; replan to it and have the plan reviewed`);
    }
    // A goal-level answer covers the plan only when its reviewer says the plan stays inside it.
    if (goalDoor) {
      const latest = latestPerTrack(ticketReviews(t.id, R.name === 'home' ? { ref } : { ref, repo: R }), 'plan').filter((r) => r.verdict === 'APPROVE');
      if (!latest.some((r) => r.doors.includes(goalDoor))) die(`${goalDoor} is a goal-level answer; the latest approving plan review (reviews/plan-<n>.md on ticket/${t.id}) must say "- Goal-level door: ${goalDoor} covers this plan" (quality.md §3)`);
    }
  }
  // A spec or plan is approved as the draft a passing self-check read (worker.md §4); --no-selfcheck
  // "<why>" approves one no worker checked, and the act says why.
  let selfcheck;
  if (['approve-spec', 'approve-plan'].includes(cls)) {
    const skipped = flags['no-selfcheck'] === undefined ? undefined : flagStr('no-selfcheck') ?? '';
    if (skipped !== undefined) {
      if (skipped.trim().length < 20) die('--no-selfcheck "<why>": say in 20 characters or more why this draft is approved with no self-check; the act records it');
      // the skip approves the draft committed now, by its blob, as a checked approval does: a draft
      // written or rewritten after it is another blob, which metrics raises (approval-unchecked)
      const stage = cls.slice('approve-'.length);
      const R = recordsRepo(refs[0]);
      const draft = draftBlob(R, refs[0], stage, ticketDraftRef(R, refs[0]));
      if (!draft) die(`${cls} refused: no ${stage}.md for ${refs[0]} on ticket/${refs[0]}: --no-selfcheck approves a committed draft, and the act records which; commit it first`);
      selfcheck = { skipped: skipped.trim().slice(0, 280), draft };
    } else {
      const gap = selfCheckGap(refs[0], cls.slice('approve-'.length));
      if (gap.why) die(`${cls} refused: ${gap.why}`);
      selfcheck = { draft: gap.draft };
    }
  }
  if (cls === 'goal-readiness') {
    const g = readinessGoal(refs);
    const why = g.registry_precondition ? registryAttestGap(g.id) : null;
    if (why) die(`${g.id} has precondition ${g.registry_precondition} marked "the registry is complete", and has no owner's yes to a registry-attest question (${why}): ask --class registry-attest --goal ${g.id} --question "Does the registry list every repo, design file and doc this project depends on?" --recommendation yes, and log goal-readiness once the owner answers yes (planning.md §7)`);
  }
  // the throttle on acts naming a signal, and on acts on a judged target (throttleFails): it only refuses
  const held = throttleFails({ kind: 'act', cls, refs, signals });
  if (held.length) die(`act refused by the throttle (salience.throttle):\n  - ${held.join('\n  - ')}${signals?.length ? '\nThe signal stays owed: signal explain <key> --deferred records the deferral' : ''}`);
  const line = appendLog({ type: 'act', class: cls, scope: scope ?? undefined, what, rung: auth.rung, refs, reversible: decision ? decision.reversible !== false && !flags.irreversible : !flags.irreversible, approved_by: decision ? undefined : approved ?? undefined, decision: decision?.id, repo: rid && rid !== 'home' ? rid : undefined, selfcheck, signals }, 'supervisor');
  out(line.id);
}
// A plan or design opens with '## TL;DR' and a few bullets: the approach, skimmable (quality.md §6).
// Header fields written as bullets (Goal, Architecture, Tech stack, Spec, then a colon; bold,
// underscored or plain, any case) don't count: only the body bullets do. Returns what is wrong, or null.
export function tldrGap(text) {
  const HEADER_FIELD = /^\s{0,3}[-*+]\s+(?:\*\*|__)?(?:goal|architecture|tech[\s-]?stack|spec)(?:\*\*|__)?\s*:/i;
  const lines = text.split('\n');
  const at = lines.findIndex((l) => /^##\s+TL;?DR\b/i.test(l.trim()));
  if (at < 0) return 'has no "## TL;DR" section';
  if (lines.slice(0, at).some((l) => /^##\s/.test(l.trim()))) return 'has its TL;DR after another section; it comes first, under the title';
  const body = [];
  for (const l of lines.slice(at + 1)) { if (/^#{1,2}\s/.test(l.trim())) break; body.push(l); }
  const bullets = body.filter((l) => /^\s{0,3}[-*+]\s+\S/.test(l) && !HEADER_FIELD.test(l)).length;
  if (!bullets) return 'has a TL;DR with no bullets';
  if (bullets > 7) return `has a TL;DR of ${bullets} bullets; seven at most, the rest belongs in the plan`;
  return null;
}

// --- the pre-review self-check (worker.md §4) ---
//
// Most first spec and plan reviews come back CHANGES, and they cite the same few rules in every
// fleet (worker.md §4: buildable as written, each check red against its mutant; quality.md §6: the
// TL;DR). Lessons about them did not move the rate. So before a spec or plan goes to its review,
// `selfcheck <spec|plan>` reads the committed draft and checks what a reader can check mechanically,
// then lists the rules this fleet's reviewers cite most at that stage, which the worker ticks with
// evidence. No model runs here: checks, and the worker's own reading. A passing run is a phase line
// carrying selfcheck; a worker's review-request (cmdSend) and the supervisor's approve-spec and
// approve-plan (cmdAct) refuse a draft no pass read, short of --no-selfcheck "<why>", and metrics
// splits first-pass rejection by whether the reviewed draft was self-checked.
export const SELFCHECK_STAGES = ['spec', 'plan'];
// A worker's request for the owner's review page (worker.md: "review ready: <page> … at ticket/<id>; …"):
// a review-request, but of rows for the owner, not of a spec or plan, so send holds it to no self-check.
export const REVIEW_PAGE_REQUEST = /^review ready:/i;
// the kit-wide most-cited blocking rules at each stage, for a fleet with no reviews of its own yet
export const SELFCHECK_KIT_RULES = { spec: ['worker.md §4'], plan: ['worker.md §4', 'quality.md §6'] };
// what to read the draft for, per rule; a rule not here is "re-read it and check the draft against it"
export const SELFCHECK_RULE_HINTS = {
  // plan: what plan reviewers block on under each rule, the shape aside (the checks above read it):
  // a step that can't run as written, and a TL;DR bullet its cited task does only in part
  'worker.md §4': { spec: 'every done-when has a check; each check was run against broken code and its red seen cell is the line it failed with; every code claim is in Today (sources)', plan: "walk the tasks in order as the build will: run each step's command as written (its path, from the folder it runs in, with the node and tools it gets), on what the steps before it leave (a file not yet made, a database dropped, a commit made after a proof), and see it print what the plan says; a choice the build would have to make is decided in the plan; each check fails when the behaviour breaks, and its red run is its own assertion, seen failing; the check table covers every spec check" },
  'quality.md §6': { spec: 'the spec says the approach in plain words, and nothing the done-whens do not ask for', plan: "open the task each TL;DR bullet cites and confirm it does exactly what the bullet says: an \"every\", \"all\", \"each\" or \"full\" covers all that its task covers, and no less; each finishing step it names (main's merge, the gates, the test proof, CI, the reruns at the head, the final review, the PR, cleanup) cites the task that does it, not the task before" },
  'quality.md §3': { spec: 'the acceptance table is the scoped shape the spec reviewer re-runs', plan: 'each spec check maps to a task and the command that proves it' },
};
export const SELFCHECK_MIN_EVIDENCE = 20;
export const mdSection = (lines, re) => {
  const at = lines.findIndex((l) => re.test(l.trim()));
  if (at < 0) return null;
  const body = [];
  for (const l of lines.slice(at + 1)) { if (/^#{1,2}\s/.test(l.trim())) break; body.push(l); }
  return body;
};
// a row's cells as the kit reads every table (tableCells): an escaped \| is a pipe inside a cell, not a border
export const mdCells = (l) => tableCells(l);
export const mdSeparator = (l) => /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l.trim());
// every table in the text: its header cells and its data rows' cells
export function mdTables(lines) {
  const tables = [];
  for (let i = 0; i + 1 < lines.length; i++) {
    if (!lines[i].trim().startsWith('|') || !mdSeparator(lines[i + 1])) continue;
    const t = { header: mdCells(lines[i]).map((c) => c.toLowerCase()), rows: [] };
    let j = i + 2;
    for (; j < lines.length && lines[j].trim().startsWith('|'); j++) t.rows.push(mdCells(lines[j]));
    tables.push(t);
    i = j - 1;
  }
  return tables;
}
// The mechanical checks on a draft: [{ check, ok, why }]. Pure, so a test can hold each to its mutant.
export function selfCheckDraft(stage, text) {
  const lines = String(text ?? '').split('\n');
  const res = [];
  const add = (check, why) => res.push({ check, ok: !why, ...(why ? { why } : {}) });
  if (stage === 'spec') {
    const today = mdSection(lines, /^##\s+Today\b/i);
    add('today-sources', !today ? 'no "## Today (sources)" section' : !mdTables(today).some((t) => t.rows.some((r) => r.some(Boolean))) ? 'its Today (sources) section has no table row' : null);
    const acc = mdTables(lines).find((t) => t.header.some((h) => /red seen/.test(h)));
    if (!acc) add('red-seen', 'no acceptance table with a `red seen` column (`check | done-when | fails when | red seen`)');
    else {
      const red = acc.header.findIndex((h) => /red seen/.test(h));
      const fails = acc.header.findIndex((h) => /fails when/.test(h));
      const rows = acc.rows.filter((r) => r.some(Boolean));
      const bad = rows.map((r, n) => {
        const cell = r[red] ?? '';
        if (fails >= 0 && !(r[fails] ?? '')) return `row ${n + 1} (${r[0] || '?'}) says nothing in fails when`;
        if (/^deferred:\s*plan task\s*\d+/i.test(cell)) return null;
        if (!/(→|->)\s*\S/.test(cell)) return `row ${n + 1} (${r[0] || '?'}) has no red run in red seen (\`command → the failing line\`, or \`deferred: plan task N\`)`;
        return null;
      }).filter(Boolean);
      add('red-seen', !rows.length ? 'the acceptance table has no rows' : bad.length ? bad.slice(0, 3).join('; ') + (bad.length > 3 ? `; and ${bad.length - 3} more` : '') : null);
    }
    const edges = mdSection(lines, /^##\s+Refusals and edges\b/i);
    add('refusals-and-edges', !edges ? 'no "## Refusals and edges" section' : !edges.some((l) => l.trim()) ? 'its Refusals and edges section is empty' : null);
    return res;
  }
  add('tldr-shape', tldrGap(text));
  // tasks: ### Task N (any heading depth from 2), each to the next heading of that depth or higher
  const tasks = new Map();
  lines.forEach((l, i) => {
    const m = l.trim().match(/^(#{2,4})\s+Task\s+(\d+)\b/i);
    if (!m) return;
    const depth = m[1].length;
    const body = [];
    for (const x of lines.slice(i + 1)) { const h = x.trim().match(/^(#{1,6})\s/); if (h && h[1].length <= depth) break; body.push(x); }
    tasks.set(m[2], body.join('\n'));
  });
  const tldr = mdSection(lines, /^##\s+TL;?DR\b/i) ?? [];
  const HEADER_FIELD = /^\s{0,3}[-*+]\s+(?:\*\*|__)?(?:goal|architecture|tech[\s-]?stack|spec)(?:\*\*|__)?\s*:/i;
  // (Task N…) at the end, or (no task: <why>), whose why may hold parentheses of its own
  const cite = (l) => l.match(/\((tasks?\s+[^()]*)\)[\s.]*$/i) ?? l.match(/\((no task:.*)\)[\s.]*$/i);
  const uncited = [];
  const missing = new Set();
  // top level: at most one space before the marker; a tab or two spaces nests it (worker.md §4: an uncited nested bullet is Minor, not this gate's)
  for (const l of tldr.filter((x) => /^ ?[-*+]\s+\S/.test(x) && !HEADER_FIELD.test(x))) {
    const c = cite(l.trim());
    if (!c) { uncited.push(l.trim().replace(/^[-*+]\s+/, '').slice(0, 50)); continue; }
    if (/^tasks?\s/i.test(c[1])) for (const n of c[1].match(/\d+/g) ?? []) if (!tasks.has(n)) missing.add(n);
  }
  add('tldr-cites-tasks', uncited.length ? `${uncited.length} TL;DR bullet(s) end with no (Task N) or (no task: <why>): "${uncited[0]}…"` : missing.size ? `the TL;DR cites Task ${[...missing].join(', ')}, which the plan doesn't have` : !tasks.size ? 'the plan has no "### Task N" headings' : null);
  const noFiles = [...tasks].filter(([, b]) => !/\bFiles\b[*_]*\s*:/i.test(b)).map(([n]) => n);
  const noModel = [...tasks].filter(([, b]) => !/\bModel\b[*_]*\s*:\s*[*_`]*\s*(fast|strong)\b/i.test(b)).map(([n]) => n);
  add('tasks-buildable', noFiles.length ? `Task ${noFiles.join(', ')} name(s) no files (a Files: line)` : noModel.length ? `Task ${noModel.join(', ')} carry no Model: fast or strong line` : null);
  return res;
}
// The spec's red runs and citations, checked against files rather than read as text (worker.md §4).
// Each acceptance row that isn't deferred names a committed evidence file, evidence/red-<row>.txt
// beside the spec, holding the mutation (a unified diff), the command, and the output it printed; the
// row's quoted line must be in that output, and be more than a bare "fail" or "error"; the mutation
// must apply to main. A path:line in Today (sources) of a file main has must be a line it has (a
// path main has no file for, a gem's or one the ticket makes, is left to the reviewer). Nothing is run. Until RED_EVIDENCE_FROM
// a gap is a warning, so drafts already in flight when the rule shipped still pass.
export const RED_EVIDENCE_FROM = '2027-01-04';
const CITE_RE = /(?<![\w/.-])((?:[\w@.-]+\/)*[\w@.-]+\.[A-Za-z0-9]+):(\d+)(?:-(\d+))?/g;
const SHAPE_ONLY = /^(?:not ok|fail(?:s|ed|ing|ure)?|errors?|red|x|✗|exit(?: code)? ?\d+|\d+ (?:fail(?:s|ed|ing|ures?)?|errors?))$/i;
// An evidence file's three sections. A section starts at a column-0 "## Mutation|Command|Output" line
// outside a code fence and runs to the next column-0 "## " line outside one, so a "# Subtest" in TAP
// output or a "## " in a diff's context never ends it. One fence around a section's body is dropped;
// its lines are kept as written (a diff's blank context line is " ", and git needs it).
export const evidenceSections = (text) => {
  const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n');
  const got = {};
  let at = null;
  let fenced = false;
  for (const l of lines) {
    if (/^(```|~~~)/.test(l)) fenced = !fenced;
    const h = !fenced && l.match(/^##\s+(\S.*?)\s*$/);
    if (h) { const k = h[1].toLowerCase().match(/^(mutation|command|output)\b/)?.[1] ?? null; at = k && !(k in got) ? k : null; if (at) got[at] = []; continue; }
    if (at) got[at].push(l);
  }
  const body = (b) => {
    if (!b) return null;
    while (b.length && b[0] === '') b.shift();
    while (b.length && b[b.length - 1] === '') b.pop();
    if (b.length >= 2 && /^(```|~~~)/.test(b[0]) && /^(```|~~~)\s*$/.test(b[b.length - 1])) b = b.slice(1, -1);
    return b.join('\n').trim() ? b.join('\n') : null;
  };
  return { mutation: body(got.mutation), command: body(got.command), output: body(got.output) };
};
// a mutation of "none: <why>": the behaviour is new, and the check was seen red on main as it is
export const noMutation = (m) => /^\s*none:\s*\S/i.test(String(m ?? ''));
// the line a red seen cell quotes: what follows the arrow, less the evidence file it names, quotes and backticks
export const quotedRedLine = (cell) => {
  // the arrow is →, or -> only where the cell has no → (a command may hold a -> of its own)
  const c = String(cell ?? '');
  const m = c.includes('→') ? c.match(/→\s*([\s\S]*)$/) : c.match(/->\s*([\s\S]*)$/);
  if (!m) return '';
  return m[1].replace(/\(?\s*\bevidence\/[\w.-]+\.txt\b\s*\)?/g, '').trim().replace(/^[`"'“”]+|[`"'“”]+$/g, '').trim();
};
const redSquash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
// a path:line or path:from-to; never an absolute path, one above the repo, a host (127.0.0.1:3000) or what a build or install makes
const citesIn = (s) => [...String(s ?? '').matchAll(CITE_RE)].map((m) => ({ path: m[1], from: Number(m[2]), to: Number(m[3] ?? m[2]), text: m[0] })).map((c) => ({ ...c, path: c.path.replace(/^\.\//, '') })).filter((c) => !c.path.startsWith('../') && !/^[\d.]+$/.test(c.path) && !/(^|\/)(node_modules|dist|build|tmp|coverage)\//.test(c.path));
// io: { read(rel) → text|null (a file beside the spec in the committed draft), applies(diff) → true|false|null
// (null: couldn't tell), lineCount(path) → number|null (null: no such file at main) }
export function selfCheckEvidence(text, io, { now = Date.now() } = {}) {
  const lines = String(text ?? '').split('\n');
  const res = [];
  const warnOnly = now < Date.parse(`${RED_EVIDENCE_FROM}T00:00:00Z`);
  const add = (check, why) => res.push(!why ? { check, ok: true } : warnOnly ? { check, ok: true, warn: `${why} (a warning until ${RED_EVIDENCE_FROM}, then it fails)` } : { check, ok: false, why });
  const list = (bad) => (bad.length ? bad.slice(0, 3).join('; ') + (bad.length > 3 ? `; and ${bad.length - 3} more` : '') : null);
  const acc = mdTables(lines).find((t) => t.header.some((h) => /red seen/.test(h)));
  if (acc) {
    const red = acc.header.findIndex((h) => /red seen/.test(h));
    const bad = [];
    acc.rows.filter((r) => r.some(Boolean)).forEach((r, n) => {
      const cell = r[red] ?? '';
      const row = `row ${n + 1} (${r[0] || '?'})`;
      if (/^deferred:\s*plan task\s*\d+/i.test(cell) || !/(→|->)\s*\S/.test(cell)) return; // red-seen judges these
      const file = cell.match(/\bevidence\/[\w.-]+\.txt\b/)?.[0];
      if (!file) return bad.push(`${row} names no evidence file (\`evidence/red-${n + 1}.txt\`: the mutation, the command, its output)`);
      const ev = io.read(file);
      if (ev === null || ev === undefined) return bad.push(`${row}: ${file} isn't committed beside the spec`);
      const s = evidenceSections(ev);
      const gap = ['mutation', 'command', 'output'].filter((k) => !s[k]);
      if (gap.length) return bad.push(`${row}: ${file} has no ${gap.map((k) => `## ${k[0].toUpperCase()}${k.slice(1)}`).join(', ')}`);
      const q = quotedRedLine(cell);
      if (!q || SHAPE_ONLY.test(q.replace(/[.:!]+$/, '').trim())) return bad.push(`${row}: "${q}" says only that it failed; quote the assertion's own line`);
      if (!redSquash(s.output).includes(redSquash(q))) return bad.push(`${row}: its quoted line isn't in ${file}'s output`);
      if (!noMutation(s.mutation) && io.applies(s.mutation) === false) return bad.push(`${row}: ${file}'s mutation doesn't apply to main`);
    });
    add('red-evidence', list(bad));
  }
  const today = mdSection(lines, /^##\s+Today\b/i);
  if (today) {
    const cited = citesIn(today.join('\n'));
    const bad = [];
    for (const c of cited) {
      // a path main has no file for is no finding here: a gem's or a package's source, a file the
      // ticket makes, or a name that isn't a path; a line past the end of a file main has is
      const n = io.lineCount(c.path);
      if (typeof n !== 'number') continue;
      if (c.to > n || c.from < 1) bad.push(`Today cites ${c.text}, but ${c.path} has ${n} lines at main`);
    }
    add('citations', list([...new Set(bad)]));
  }
  return res;
}
// The rules to tick at a stage: this fleet's most cited in the last 7 days, else of all time, else the kit's.
export function selfCheckRules(stage) {
  let st = null;
  // every ticket's reviews, read as a read-only command reads them: one git answer per question and
  // each commit's review files in one read (readsAtOneSha), not a git per record; dropped before the
  // check writes its line
  try { st = readsAtOneSha(() => reviewStats()).by_stage[stage] ?? null; } catch { st = null; }
  const recent = st?.last_7d?.top_blocking_rules ?? [];
  const all = st?.top_blocking_rules ?? [];
  const pick = recent.length ? { from: 'this fleet, last 7 days', list: recent } : all.length ? { from: 'this fleet, all time', list: all } : { from: 'kit-wide', list: SELFCHECK_KIT_RULES[stage].map((rule) => ({ rule, count: null })) };
  return { from: pick.from, rules: pick.list.slice(0, 3).map((r) => ({ rule: r.rule, count: r.count, hint: SELFCHECK_RULE_HINTS[r.rule]?.[stage] ?? `re-read ${r.rule} and check the draft against it` })) };
}
// A passing self-check line of this ticket at this stage, newest last. Indexed once per log read: a
// fleet's review stats ask this for every first pass (a scan of every phase line each was most of a
// selfcheck's time on a big fleet).
export const selfChecks = (id, stage) => (memo('selfChecks', () => {
  const m = new Map();
  for (const p of logObjects('phase')) {
    if (!isObj(p.selfcheck) || p.selfcheck.ok !== true) continue;
    const k = `${p.created_by}\0${p.selfcheck.stage}`;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(p);
  }
  for (const l of m.values()) l.sort(byTime);
  return m;
}).get(`${id}\0${stage}`) ?? []).slice();
// The draft a self-check is bound to: git's id of <stage>.md's content on the ticket's records
// branch (or at a commit), or null. An edit after the check is another blob, so it needs a fresh check.
export const draftPath = (R, id, stage) => `${R.projectRel}/tickets/${id}/${stage}.md`;
export const draftIds = new Map();
export const draftBlob = (R, id, stage, ref) => {
  if (!R || !ref) return null;
  const spec = `${ref}:${draftPath(R, id, stage)}`;
  const k = `${R.name}\0${spec}`;
  return draftIds.has(k) ? draftIds.get(k) : R.git(['rev-parse', '--verify', '-q', spec]) || null;
};
// The drafts at these commits ([id, stage, sha]) in one git call a repository: metrics asks for one a
// first review, hundreds of git processes asked one at a time. A full sha only, whose answer never changes.
export function prefetchDrafts(asks) {
  if (!batchedReads()) return;
  const by = new Map();
  for (const [id, stage, sha] of asks) {
    if (!FULL_SHA.test(sha ?? '')) continue;
    let R = null;
    try { R = recordsInHomeId(id) ? repo('home') : factsRepo(id); } catch { continue; }
    if (!R) continue;
    const spec = `${sha}:${draftPath(R, id, stage)}`;
    if (!/[\n\r]/.test(spec) && !draftIds.has(`${R.name}\0${spec}`)) (by.get(R) ?? by.set(R, new Set()).get(R)).add(spec);
  }
  for (const [R, set] of by) {
    const specs = [...set];
    let text;
    try { text = gitTimed(() => execFileSync('git', ['cat-file', '--batch-check=%(objectname)'], { cwd: R.name === 'home' ? HOME_CWD : R.root, input: `${specs.join('\n')}\n`, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 })); } catch { continue; }
    const rows = text.split('\n');
    if (rows.length !== specs.length + 1) continue;
    specs.forEach((spec, i) => draftIds.set(`${R.name}\0${spec}`, FULL_SHA.test(rows[i]) ? rows[i] : null));
  }
}
// The ticket's records branch, the local one else origin's, by its full ref name: a read-only command
// answers that from one for-each-ref listing per repo (resolveCommit), not a rev-parse per ticket.
export const ticketDraftRef = (R, id) => [`refs/heads/ticket/${id}`, `refs/remotes/origin/ticket/${id}`].find((r) => R.resolveCommit(r)) ?? null;
// A ruling the worker copies into an approved draft (worker.md, quality.md §1 point 7) goes under the
// draft's "## Rulings" section, wherever it sits, and changes nothing approved. Nothing else does: the
// later draft is the earlier one (each line's trailing whitespace, the final newlines and CRLF aside)
// with lines inserted, deleted or changed only inside a Rulings region, in the earlier text for a line
// taken out and in the later text for a line put in, and no line put in or taken out heading-like. A
// region runs from a column-0 "## Rulings" line to the next heading-like line, so its bounds stay
// fixed; a block at the very end may open one ("## Rulings" after blank lines). Heading-like is wider
// than markdown's own (any indent or ">" quoting before #s, a fullwidth ＃, an HTML <hN>, a setext
// underline under text), so no task heading selfcheck would count is let in or out. No markdown is
// parsed beyond that line test: anything else reads as a change, a false raise the ack path clears,
// never a missed one.
export const RULINGS_LINE = /^## +rulings$/i;
export const headingLike = (l, prev) => /^\s*(>\s*)*(#{1,6}(\s|$)|＃)/.test(l) || /<h[1-6]\b/i.test(l) || (/^\s*(=+|-+)\s*$/.test(l) && !!prev.trim());
// which lines of a draft are inside a Rulings region (a setext underline doesn't bound one)
export const rulingsRegion = (ls) => { let on = false; return ls.map((l) => { if (headingLike(l, '')) { on = RULINGS_LINE.test(l); return false; } return on; }); };
export function rulingsInsertedOnly(before, after) {
  const lines = (t) => String(t ?? '').replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n').map((l) => l.replace(/\s+$/, ''));
  const a = lines(before);
  const b = lines(after);
  // the lines taken out and put in: a line diff of what lies between the common head and tail
  let lo = 0;
  while (lo < a.length && lo < b.length && a[lo] === b[lo]) lo++;
  let ea = a.length;
  let eb = b.length;
  while (ea > lo && eb > lo && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const n = ea - lo;
  const m = eb - lo;
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[lo + i] === b[lo + j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  const put = [];
  for (let i = 0, j = 0; i < n || j < m;) {
    if (i < n && j < m && a[lo + i] === b[lo + j]) { i++; j++; } else if (j >= m || (i < n && L[i + 1][j] >= L[i][j + 1])) out.push(lo + i++); else put.push(lo + j++);
  }
  const ra = rulingsRegion(a);
  const rb = rulingsRegion(b);
  if (out.some((i) => !ra[i] || headingLike(a[i], i ? a[i - 1] : ''))) return false;
  const putSet = new Set(put);
  let lastKept = b.length - 1;
  while (lastKept >= 0 && putSet.has(lastKept)) lastKept--;
  let opened = false;
  for (const j of put) {
    const l = b[j];
    // the block at the very end may open a region: blank lines, then "## Rulings"
    if (j > lastKept && !opened) {
      if (!l.trim()) continue;
      if (RULINGS_LINE.test(l)) { opened = true; continue; }
    }
    if (!rb[j] || headingLike(l, j ? b[j - 1] : '')) return false;
  }
  return true;
}
// Is a later draft (git blob id) the earlier one, or it plus rulings under its Rulings section (rulingsInsertedOnly)?
// A blob's content never changes, so the answer is kept for the process, per repo.
export const sameDraftMemo = new Map();
export function sameDraft(R, before, after) {
  if (!before || !after) return false;
  if (before === after) return true;
  const k = `${R?.name ?? ''}\0${before}\0${after}`;
  if (!sameDraftMemo.has(k)) {
    const text = (blob) => { try { return R ? R.git(['cat-file', 'blob', blob]) : null; } catch { return null; } };
    const tb = text(before);
    const ta = tb === null ? null : text(after);
    sameDraftMemo.set(k, tb !== null && ta !== null && rulingsInsertedOnly(tb, ta));
  }
  return sameDraftMemo.get(k);
}
// What keeps a stage's approval: null when a passing self-check read the <stage>.md committed on the
// ticket's records branch now, else why not, naming the command. A spec rewritten after its approval is
// another blob, so it is checked again before it is approved again; one changed only in its Rulings
// section (sameDraft) is the draft the check read.
// recordsRepo dies (process.exit) for a repo this machine can't read, and a try/catch doesn't catch
// that: a view calls this only for a ticket whose records it can read (recordsReadable).
// A read-only command keeps each answer for the run (its git reads are one sha's).
export let selfCheckGapMemo = null;
export function selfCheckGap(id, stage) {
  if (gitReadCache) {
    if (selfCheckGapMemo?.cache !== gitReadCache) selfCheckGapMemo = { cache: gitReadCache, m: new Map() };
    const k = `${id}\0${stage}`;
    if (!selfCheckGapMemo.m.has(k)) selfCheckGapMemo.m.set(k, selfCheckGapRead(id, stage));
    return selfCheckGapMemo.m.get(k);
  }
  return selfCheckGapRead(id, stage);
}
export function selfCheckGapRead(id, stage) {
  const R = recordsRepo(id);
  const draft = draftBlob(R, id, stage, ticketDraftRef(R, id));
  if (!draft) return { draft: null, why: `no ${stage}.md for ${id} on ticket/${id}: a ${stage} is approved once it is committed and the worker's \`devteam.mjs selfcheck ${stage}\` passes on it (worker.md §4)` };
  const passed = selfChecks(id, stage);
  if (!passed.length) return { draft, why: `${id}'s ${stage} has no passing self-check: the worker runs \`devteam.mjs selfcheck ${stage}\` on the committed draft, fixes what it finds and ticks its rules (worker.md §4); approve it after that` };
  if (!passed.some((p) => p.selfcheck.draft === draft) && !passed.some((p) => sameDraft(R, p.selfcheck.draft, draft))) return { draft, why: `${id}'s ${stage} is not the draft its last passing self-check read (it changed since): the worker runs \`devteam.mjs selfcheck ${stage}\` again on the committed draft; approve it after that`, changed: true };
  return { draft, why: null };
}
// Was the draft a first pass reviewed self-checked first? A passing check at that commit or an ancestor of it.
export const selfCheckMemo = new Map();
// A records-in-home ticket's review names the home commit of its records (- Records:) beside the code
// sha of its Verdict: the draft is read at the records commit when there is one. A check is bound to its
// draft: one that read the same <stage>.md content as the reviewed commit holds counts; a check from
// before that binding (no draft) counts by its commit being the reviewed one or an ancestor of it.
// A check logged after the review (re-run after a rejection) never counts for it.
export function selfCheckedBefore(id, stage, sha, { records = null, at = null } = {}) {
  const at0 = records && /^[0-9a-f]{40}$/.test(records) ? records : sha;
  if (!at0 || !/^[0-9a-f]{7,40}$/.test(at0)) return false;
  const k = `${id}\0${stage}\0${at0}\0${at ?? ''}`;
  if (selfCheckMemo.has(k)) return selfCheckMemo.get(k);
  // a review dated to the day only (midnight) can't order a check on that day: not used then
  const before = (p) => !at || at % 86400000 === 0 || Date.parse(p.created_at) <= at;
  const passed = selfChecks(id, stage).filter(before);
  // no passing check: unchecked, and no git run for it (the dashboard reads this for every first pass)
  if (!passed.length) { selfCheckMemo.set(k, false); return false; }
  let R = null;
  try { R = recordsInHomeId(id) ? repo('home') : factsRepo(id); } catch { R = null; }
  const cwd = R && R.name !== 'home' ? R.root : undefined;
  let reviewed;
  const reviewedDraft = () => { if (reviewed === undefined) { try { reviewed = draftBlob(R, id, stage, at0); } catch { reviewed = null; } } return reviewed; };
  const hit = passed.some((p) => (p.selfcheck.draft && reviewedDraft() ? p.selfcheck.draft === reviewedDraft() : p.sha && (at0.startsWith(p.sha) || p.sha.startsWith(at0) || (R && ancestorOf(p.sha, at0, cwd) === true))));
  selfCheckMemo.set(k, hit);
  return hit;
}
// The self-check's time limit: settings' selfcheck_timeout_minutes (a whole number from 1 to 120;
// validate refuses anything else, which counts as the default). DEVTEAM_SELFCHECK_TIMEOUT_MS, a whole number of
// milliseconds, overrides it, for a test.
export function selfCheckTimeoutMs() {
  const env = Number(process.env.DEVTEAM_SELFCHECK_TIMEOUT_MS);
  if (Number.isInteger(env) && env > 0) return env;
  let v = null;
  try { v = loadSettings().selfcheck_timeout_minutes; } catch { v = null; }
  return (Number.isInteger(v) && v >= 1 && v <= 120 ? v : SETTINGS_DEFAULTS.selfcheck_timeout_minutes) * 60000;
}
// selfcheck's own half: the check runs in a child, in a process group of its own, so a git or a read
// under it that waits for good is stopped whole at the limit, and the worker hears why. The group
// dies with this command too: a SIGINT, SIGTERM or SIGHUP to it (Ctrl-C, a harness's command time
// limit, a closed window) kills the group before it exits, and a watchdog in a session of its own
// kills the group once this process is gone without a word (SIGKILL), so no check runs on unwatched.
export const SELFCHECK_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
// What a stopped check says. It reads the committed draft and every ticket's review records: on a
// copy of a fleet of about 600 tickets that took 21 to 25 s on a box at load 38 to 50 (338 to 558 s
// before its reads were batched, kit PR #1087), so the 10-minute default is over twenty times the
// slowest run seen, and a run past it most likely hung on a git or a read.
export const SELFCHECK_TIMEOUT_SAID = (stage, t) => `selfcheck ${stage} ran past its limit of ${t} and was stopped. It reads the committed draft and this fleet's review records, which takes under a minute even on a big fleet on a busy box, so a git or a read most likely hung (a box so loaded that a check runs this long would show it in uptime). Unless it printed its result, nothing was recorded. Run it again; if it stops again, tell the supervisor (send supervisor "selfcheck stops at its limit: …" --kind blocked), who can raise selfcheck_timeout_minutes in the settings if the box is just slow`;
export const SELFCHECK_WATCHDOG = "const [p, g] = process.argv.slice(1).map(Number); for (const s of ['SIGHUP', 'SIGINT', 'SIGTERM']) process.on(s, () => {}); const up = (x) => { try { process.kill(x, 0); return true; } catch (e) { return e.code === 'EPERM'; } }; setInterval(() => { if (!up(-g)) process.exit(0); if (!up(p)) { try { process.kill(-g, 'SIGKILL'); } catch {} process.exit(0); } }, 250);";
export function selfCheckUnderLimit(stage) {
  const ms = selfCheckTimeoutMs();
  let child;
  try {
    child = spawn(process.execPath, [...process.execArgv, process.argv[1], ...process.argv.slice(2)], { env: { ...process.env, DEVTEAM_SELFCHECK_RUN: 'child' }, stdio: 'inherit', detached: true });
  } catch (e) { die(`selfcheck ${stage} could not run: ${e.message}`); }
  const stopGroup = () => { if (child.pid) try { process.kill(-child.pid, 'SIGKILL'); } catch {} };
  if (child.pid) spawn(process.execPath, ['-e', SELFCHECK_WATCHDOG, String(process.pid), String(child.pid)], { detached: true, stdio: 'ignore', env: {} }).unref();
  return new Promise((resolve) => {
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; stopGroup(); }, ms);
    const onSignal = (sig) => {
      stopGroup();
      process.stderr.write(`devteam: selfcheck ${stage} stopped: this command got ${sig}, so the check under it was stopped too. Unless it had printed its result, nothing was recorded\n`);
      process.exit(128 + (os.constants.signals[sig] ?? 0));
    };
    for (const sig of SELFCHECK_SIGNALS) process.on(sig, onSignal);
    const done = () => { clearTimeout(timer); for (const sig of SELFCHECK_SIGNALS) process.off(sig, onSignal); stopGroup(); };
    child.on('error', (e) => { done(); die(`selfcheck ${stage} could not run: ${e.message}`); });
    child.on('exit', (code) => {
      done();
      if (timedOut) {
        const t = ms % 60000 ? `${Math.round(ms / 1000)} s` : `${ms / 60000} min`;
        die(SELFCHECK_TIMEOUT_SAID(stage, t));
      }
      process.exitCode = code ?? 1;
      resolve();
    });
  });
}
// selfcheck <spec|plan> [--tick "<n or rule>: <evidence>" …] [--json]
// It runs in a child of its own under the time limit, in a process group of its own, so a git or a
// read that waits for good is stopped, whole, and the worker hears why instead of going silent.
// The reads selfCheckEvidence needs: files beside the spec on the ticket's branch, and main of the
// repo the ticket's code is in (its component's), for the mutation and the citations. Read-only: the
// mutation is checked against a throwaway index of main, never applied to a checkout.
function evidenceIo(R, ref, id) {
  const dir = draftPath(R, id, 'spec').replace(/\/spec\.md$/, '');
  const C = repoOfTicketId(id);
  const main = C.mainRef();
  // every git here runs at a checkout's top: from a folder below it, git apply skips a patch outside that folder and passes
  const top = (X) => X.root ?? X.git(['rev-parse', '--show-toplevel']);
  const cwd = top(C);
  // a file's lines at main, in the ticket's code repo, then home's (records cite both). A spec may cite
  // a path from the folder its component lives in (lib/x.rb for server/lib/x.rb): a path no file has
  // whole is matched by its end, and the longest of those files counts. null: no file; undefined: no main.
  const H = repo('home');
  const counted = new Map();
  const trees = new Map();
  const tree = (X, m) => { if (!trees.has(X)) trees.set(X, (X.git(['ls-tree', '-r', '--name-only', '--full-tree', m], top(X)) ?? '').split('\n').filter(Boolean)); return trees.get(X); };
  const lineCount = (p) => {
    if (counted.has(p)) return counted.get(p);
    let n;
    for (const X of C === H ? [C] : [C, H]) {
      const m = X.mainRef();
      if (!m) continue;
      n = null;
      const files = tree(X, m);
      const hits = files.includes(p) ? [p] : files.filter((f) => f.endsWith(`/${p}`));
      // a name many files end with (index.js) says too little to judge: no finding
      if (hits.length > 20) { n = undefined; break; }
      for (const f of hits) { const t = X.git(['show', `${m}:${f}`], top(X)); if (t !== null) n = Math.max(n ?? 0, t.split('\n').length); }
      if (n !== null) break;
    }
    counted.set(p, n);
    return n;
  };
  const applies = (diff) => {
    if (!main) return null;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-selfcheck-'));
    try {
      const env = { ...process.env, GIT_INDEX_FILE: path.join(tmp, 'index'), GIT_OPTIONAL_LOCKS: '0' };
      fs.writeFileSync(path.join(tmp, 'm.diff'), diff.endsWith('\n') ? diff : `${diff}\n`);
      execFileSync('git', ['read-tree', main], { cwd, env, stdio: 'ignore', timeout: 60000 });
      try { execFileSync('git', ['apply', '--check', '--cached', path.join(tmp, 'm.diff')], { cwd, env, stdio: 'ignore', timeout: 60000 }); return true; } catch { return false; }
    } catch { return null; } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  };
  return { read: (rel) => (ref ? R.git(['show', `${ref}:${dir}/${rel}`]) : null), applies, lineCount };
}
export function cmdSelfcheck() {
  const stage = positional[0];
  if (!SELFCHECK_STAGES.includes(stage)) die('usage: selfcheck <spec|plan> [--tick "<n or rule>: <evidence>" …] [--json]   (worker.md §4: before a spec or plan review)');
  if (process.env.DEVTEAM_SELFCHECK_RUN !== 'child') return selfCheckUnderLimit(stage);
  const id = currentTicketId() ?? die('selfcheck is a worker\'s: it needs DEVTEAM_TICKET or a ticket/<id> branch');
  if (!tickets().has(id)) die(`no ticket ${id} in the graph`);
  const R = recordsRepo(id);
  const ref = ticketDraftRef(R, id);
  const sha = ref ? R.git(['rev-parse', ref]) : null;
  const text = ref ? R.git(['show', `${ref}:${draftPath(R, id, stage)}`]) : null;
  const draft = draftBlob(R, id, stage, ref);
  if (text === null) die(`no ${stage}.md for ${id} on ticket/${id}: commit the draft first; the self-check reads what the reviewer will`);
  const checks = selfCheckDraft(stage, text);
  if (stage === 'spec') checks.push(...selfCheckEvidence(text, evidenceIo(R, ref, id)));
  const { from, rules } = selfCheckRules(stage);
  // ticks: "<n>: evidence" (n from the list printed) or "<rule>: evidence"
  const ticks = listFlag('tick');
  const ticked = new Map();
  const tickProblems = [];
  for (const t of ticks) {
    const m = String(t).match(/^\s*([^:]+?)\s*:\s*([\s\S]*)$/);
    const key = m ? m[1] : '';
    const r = /^\d+$/.test(key) ? rules[Number(key) - 1] : rules.find((x) => x.rule.toLowerCase() === key.toLowerCase());
    if (!r) { tickProblems.push(`"${String(t).slice(0, 40)}" names no rule on the list (give its number or its name, then a colon)`); continue; }
    const ev = m[2].replace(/\s+/g, ' ').trim();
    if (ev.length < SELFCHECK_MIN_EVIDENCE) { tickProblems.push(`${r.rule}: say what you checked and where (a row, a task, a line), at least ${SELFCHECK_MIN_EVIDENCE} characters`); continue; }
    ticked.set(r.rule, ev);
  }
  const unticked = rules.filter((r) => !ticked.has(r.rule));
  const failed = checks.filter((c) => !c.ok);
  const ok = !failed.length && !unticked.length && !tickProblems.length;
  const record = ticks.length > 0;
  if (record) {
    const prev = logObjects('phase').filter((p) => p.created_by === id).sort(byTime).pop() ?? null;
    appendLog({ type: 'phase', from: prev?.to ?? null, to: prev?.to && prev.to !== 'starting' ? prev.to : stage, task: prev?.task, sha: sha ?? undefined, selfcheck: { stage, ok, ...(draft ? { draft } : {}), rules: rules.map((r) => r.rule), failed: [...failed.map((c) => c.check), ...unticked.map((r) => `unticked: ${r.rule}`)].slice(0, 20).map((x) => x.slice(0, 80)), ticks: [...ticked].map(([rule, evidence]) => ({ rule, evidence: evidence.slice(0, 200) })) } }, id);
  }
  if (flags.json) { json({ stage, ticket: id, sha, ok, recorded: record, checks, rules_from: from, rules: rules.map((r) => ({ ...r, ticked: ticked.get(r.rule) ?? null })), problems: tickProblems }); if (!ok) process.exitCode = 1; return; }
  const said = [`self-check of ${id}'s ${stage} at ${sha ? sha.slice(0, 12) : '?'}${ok ? ': PASS' : ': not yet'}`, '', 'checks on the draft:'];
  for (const c of checks) said.push(`  ${!c.ok ? 'FAIL' : c.warn ? 'warn' : 'ok  '} ${c.check}${!c.ok ? `: ${c.why}` : c.warn ? `: ${c.warn}` : ''}`);
  said.push('', `the rules ${stage} reviews here block on most (${from}); tick each with what you checked:`);
  rules.forEach((r, i) => said.push(`  ${i + 1}. [${ticked.has(r.rule) ? 'x' : ' '}] ${r.rule}${r.count ? ` ×${r.count}` : ''}: ${r.hint}`));
  for (const p of tickProblems) said.push(`  ! ${p}`);
  if (!ok) said.push('', failed.length ? `fix the draft, commit, and run it again: selfcheck ${stage} --tick "1: <what you checked>" …` : `tick each rule: selfcheck ${stage} --tick ${rules.map((_, i) => `"${i + 1}: <what you checked, where>"`).join(' ')}`);
  else said.push('', `recorded. Now the ${stage} review (reviews/${stage}-1.md), then the review request.`);
  out(said.join('\n'));
  if (!ok) process.exitCode = 1;
}
// A correction lands on the call that was wrong: a decision, or an act that was its own decision.
// An act that carried out a decision sends you to the decision; if the decision was sound and the
// act went wrong, that is a problem (or an escaped defect), not a trust drop (constitution.md §2).
export function cmdCorrect() {
  const [actId] = positional;
  // files go with the owner's own correction (kit-722): a line recorded from their words, or the supervisor's retro, holds none
  if (flags.files !== undefined && (flags['from-turn'] !== undefined || flags['from-chat'] !== undefined || flags.retro)) die(`correct --files goes with the owner's own correction: --${flags['from-turn'] !== undefined ? 'from-turn' : flags['from-chat'] !== undefined ? 'from-chat' : 'retro'} writes the supervisor's record of the owner's words, and the files would not be the owner's`);
  if (!actId) die('usage: correct <decision-or-act-id> --reason r [--files <json>] [--severity 0-4] [--impact 1-4 (a goal-impact decision: the impact you give the goal)]   (owner; the supervisor at a retro adds --retro; the supervisor records the owner\'s words with --from-turn <u-id> --said "<whole clauses>" [--at <n>] or --from-chat --said "<words>")');
  // the owner's correction, said in a thread or in the supervisor's session: the supervisor records it,
  // the line is the owner's, and the reason is the owner's words, nothing else
  const heard = flags['from-turn'] !== undefined || flags['from-chat'] !== undefined;
  if (heard) {
    if (process.env.DEVTEAM_ROLE !== 'supervisor' || logWriter() !== 'supervisor') die('correct --from-turn or --from-chat: the supervisor records what the owner said; in your own terminal, correct directly' + supervisorWayOut());
    if (flags['from-turn'] !== undefined && flags['from-chat'] !== undefined) die('correct: --from-turn or --from-chat, not both');
    for (const k of ['severity', 'impact', 'reason', 'retro']) if (flags[k] !== undefined) die(`correct --${flags['from-turn'] !== undefined ? 'from-turn' : 'from-chat'}: --${k} isn't taken; the reason is the owner's words (--said), and the rest is the owner's own correct`);
    if (!flagStr('said')?.trim()) die('correct --from-turn or --from-chat needs --said "<the owner\'s words>"');
    if (flags['from-chat'] !== undefined && flags.at !== undefined) die('correct --at goes with --from-turn: which match of a repeated clause');
    // kit-74: words a computer posted in a thread lately are never the owner's correction from chat
    if (flags['from-chat'] !== undefined) { const g = grantWordsWhy('correct --from-chat', flagStr('said')); if (g) die(g); }
  } else for (const k of ['said', 'at']) if (flags[k] !== undefined) die(`correct --${k} goes with --from-turn or --from-chat`);
  const by = heard ? ownerWriter(null, { heard: true }).by : flags.retro ? (supervisorOnly('correct --retro'), 'supervisor') : ownerWriter().by;
  const act = logGet(actId);
  if (!['act', 'decision'].includes(act?.type)) die(`no decision or act ${actId}`);
  if (act.type === 'act' && act.created_by === 'owner') die(`${actId} is the owner's own record (${act.class}), not a call; nothing to correct`);
  if (act.type === 'act' && act.decision) die(`${actId} carried out ${act.decision}. If the decision was wrong: correct ${act.decision} --reason "…". If it was sound and the act went wrong: problem add --title "…" --severity 0-4 --refs ${actId}${by === 'owner' ? ' --owner' : ''} (a problem, not a trust drop; constitution.md §2)`);
  // On a goal-impact decision the owner gives the goal's impact themselves (--impact): it stands,
  // and they may give another later, so one already corrected takes a new value.
  const impact = flags.impact !== undefined ? flagNum('impact') : undefined;
  if (impact !== undefined) {
    if (act.type !== 'decision' || act.class !== 'goal-impact') die('--impact goes with the correction of a goal-impact decision');
    if (by !== 'owner') die('--impact is the owner\'s: only the owner sets a goal\'s impact when correcting it');
    if (!impactOf(impact)) die('--impact is 1 (housekeeping), 2 (worth having), 3 (moves a number the project watches) or 4 (the project depends on it)');
  }
  const prior = correctionOf(act);
  // the supervisor's retro alone doesn't stand in the owner's way: the owner corrects it after (spec §5)
  if (prior && impact === undefined && !(by === 'owner' && writerClass(prior.by) === 'supervisor' && !act.updates.some((x) => x.corrected !== undefined && writerClass(x.by) === 'owner'))) die(`${actId} is already corrected`);
  let corrected;
  if (flags['from-turn'] !== undefined) {
    const uid = flagStr('from-turn');
    if (!TURN_ID.test(uid ?? '')) die("correct --from-turn <u-id>: the owner's turn whose words correct it");
    const u = logGet(uid);
    if (u?.type !== 'turn') die(`--from-turn ${uid}: no such turn`);
    if (u.created_by !== 'owner') die(`--from-turn ${uid}: that turn is the ${u.created_by}'s; only the owner's words correct a call`);
    // kit-74: nor a computer's, without owner:act
    { const g = grantTurnWhy(u, uid); if (g) die(g); }
    const ref = logGet(u.thread)?.subject?.ref ?? null;
    const via = ref?.startsWith('act:') ? logGet(ref.slice(4)) : null;
    // or a detail question's thread, for an act the kit or detail wrote on its answer (round 8; round 10,
    // T1: one that named work to apply it too): the owner changing their mind there corrects that act,
    // and their words are an answer of theirs (detailAnswers), which also voids that record
    const detailQ = act.type === 'act' && act.class === 'carry-answer' && isObj(act.detail) && typeof act.detail.q === 'string' ? act.detail.q : null;
    if (ref !== `${act.type}:${actId}` && !(via?.type === 'act' && via.decision === actId) && !(detailQ && ref === `question:${detailQ}`)) die(`--from-turn ${uid}: that thread is about ${ref ?? 'nothing in particular'}, not ${actId}; the owner's words correct the record the thread is on`);
    // fix 19: a correction is a decision; a turn kept for an open question (its chip) takes none, and a turn
    // that carried a chip is the source of one decision at most
    { const kept = reservedFor(u); if (kept) die(`--from-turn ${uid}: ${reservedWords(u, kept, `correcting ${actId}`)}`); }
    { const one = turnDecisionWhy(u, actId); if (one) die(`--from-turn ${uid}: ${one}`); }
    const c = turnClause(u.text, flagStr('said'), clauseAt());
    if (c.why) die(`--said: ${c.why}`);
    const clash = turnBindings(readLog().lines, uid).find((b) => spansOverlap(b.span, c.said_at));
    if (clash) die(clash.span ? `--said: those words overlap what already ${clash.kind === 'answer' ? 'settled' : 'corrected'} ${clash.id} (offsets ${clash.span[0]} to ${clash.span[1]}); one span settles one thing` : `--from-turn ${uid}: that turn already settled ${clash.id} whole; it takes no more`);
    corrected = { reason: c.said, said: c.said, said_at: c.said_at, turn: uid };
  } else if (heard) corrected = { reason: flagStr('said').trim(), said: flagStr('said').trim() };
  // the reason one line, as a lesson's note is (kit-722)
  else corrected = { reason: (flagStr('reason') ?? die('correct needs --reason')).replace(/\s+/g, ' ').trim() || die('correct needs --reason'), severity: flagNum('severity'), impact };
  const files = filesFlag();
  const line = { type: act.type, op: 'set', id: actId, ...(heard ? { channel: flags['from-turn'] !== undefined ? 'thread' : 'chat' } : {}), corrected, files };
  if (files && !lineFits(line, by)) die(FILES_TOO_LONG);
  appendLog(line, by);
  // the act of a supervisor's reading of the owner's words: the correction voids the reading (the
  // owner's, typed in their own terminal or Inbox) or withdraws it (the supervisor's: at a retro, or
  // the owner's words it recorded from chat or a turn, which its own process writes), so it no
  // longer counts from now on
  const read = act.type === 'act' ? logGet(act.refs?.[0]) : null;
  if (read?.type === 'question' && read.updates.some((u) => u.reading?.act === actId)) {
    const own = by === 'owner' && !heard;
    appendLog({ type: 'question', op: 'set', id: read.id, [own ? 'reading_void' : 'reading_withdrawn']: actId }, own ? 'owner' : 'supervisor');
  }
  if (impact !== undefined) out(`${logGet(act.refs?.[0])?.title ?? act.refs?.[0]}: impact ${impact} (${IMPACT_WORDS[impact]}), set by the owner; it stands until the owner changes it`);
  if (ladder().classes[act.class]) out(`${act.class} drops to rung 1 (ask)`);
  // the supervisor wrote it from the owner's words: nobody to tell
  if (by === 'owner' && !heard) nudgeSupervisor(`[devteam correction from owner] on ${actId}; read it with: devteam.mjs log --id ${actId}`);
  out(`corrected ${actId}`);
}
// The supervisor records how it repaired a corrected act.
export function cmdRepair() {
  const [actId] = positional;
  const how = flagStr('how');
  if (!actId || !['undo', 'fix-ticket', 'none'].includes(how)) die('usage: repair <act-id> --how undo|fix-ticket|none');
  supervisorOnly('repair');
  const act = logGet(actId);
  if (!['act', 'decision'].includes(act?.type) || !correctionOf(act)) die(`${actId} is not a corrected decision or act`);
  appendLog({ type: act.type, op: 'set', id: actId, repaired: how }, 'supervisor');
  out(`repaired ${actId}: ${how}`);
}

// --- observe and orient ---

// observe, learn, decide, act, orient, measurement or inbox; null for the work graph and conversation.
// An act is always Act, whether or not a decision stands behind it.
export const stageOf = (o) => { const s = Object.hasOwn(OODA.stages, o?.type ?? '') ? OODA.stages[o.type] : null; return !s ? null : typeof s === 'string' ? s : s.writer?.[typeof (o.created_by ?? o.by) === 'string' ? writerClass(o.created_by ?? o.by) : ''] ?? (Object.hasOwn(s.kind, o.kind ?? '') ? s.kind[o.kind] : s.kind['*']); };
// An owner-* source on a line someone else wrote is a claim about the owner's words, so it counts
// only when its ref is the record that holds them: an answered question (the owner's answer) for
// owner-answer, the owner's turn or thread for owner-thread, either for owner-chat. A ref that
// doesn't check out reads as its writer's (provenanceOf); observe refuses it.
export function ownerRefHolds(from, ref) {
  const o = ref ? logGet(ref) : null;
  if (!o) return false;
  const answered = o.type === 'question' && questionView(o).status === 'answered';
  // a thread the owner started (kit-108: the supervisor starts its own, which holds none of the owner's words)
  const spoke = (o.type === 'turn' || o.type === 'thread') && o.created_by === 'owner';
  return from === 'owner-answer' ? answered : from === 'owner-thread' ? spoke : from === 'owner-chat' ? answered || spoke : true;
}
// { from, ref }: from in x-ooda.sources, ref which one within it (a sensor's name, a finding's kind,
// a question, a thread, a retro's file). First match wins.
export function provenanceOf(o) {
  if (o?.type !== 'observation') return null;
  const cls = writerClass(o.created_by);
  // outside@1: from its writer alone, on a folded record or a raw line, never from a source word another writer gave; ref is its channel
  const w = o.created_by ?? o.by;
  if (typeof w === 'string' && writerClass(w) === 'outside') return { from: 'outside', ref: o.source_channel ?? null };
  const ref = o.source_ref ?? null;
  // a set-aside (an ack, a triage ignore) is the call of whoever made it, not the check it sets
  // aside: it falls to its writer below, though an ignore carries detector sensor
  const setAside = ['finding-ack', 'sensor-ignored', 'sensor-unignored', 'sensor-reconsidered'].includes(o.kind);
  // the kit's own lines, as the readers already trust them: a sensor's from the supervisor's process
  // (fromSensor, which also takes a supervisor's hand line, as it always has), the findings pass's
  // and the pane check's from the supervisor alone
  if (!setAside && fromSensor(o)) return { from: 'sensor', ref: o.source ?? null };
  if (!setAside && o.detector === 'metrics' && cls === 'supervisor') return { from: o.kind === 'cost-hotspot' ? 'spend' : 'metrics', ref: o.kind };
  if (o.detector === 'pane' && cls === 'supervisor') return { from: 'metrics', ref: 'pane' };
  // a goal reading (goal reading, by the supervisor or the owner): a repo or prod measure is read like a
  // sensor's; an owner measure is the owner's yes to a goal-met question
  const reading = o.kind === 'reading' && ['owner', 'supervisor'].includes(cls);
  if (reading && ['repo', 'prod'].includes(o.source)) return { from: 'sensor', ref: 'goal-measure' };
  if (reading && o.source === 'owner' && ownerRefHolds('owner-answer', o.approved)) return { from: 'owner-answer', ref: o.approved };
  if (o.kind === 'thread-resolved' && cls === 'owner') return { from: 'owner-thread', ref: o.refs?.[0] ?? null };
  if (o.kind === 'retro' && cls === 'supervisor') return { from: 'retro', ref };
  if (!setAside && (SOURCE_FOR[cls] ?? []).includes(o.source) && (cls === 'owner' || !o.source.startsWith('owner-') || ownerRefHolds(o.source, ref))) return { from: o.source, ref };
  if (cls === 'owner') return { from: o.channel === 'chat' ? 'owner-chat' : o.channel === 'thread' ? 'owner-thread' : 'owner', ref };
  return { from: cls === 'ticket' ? 'worker' : cls, ref };
}
// A record as the views show it: its stage, and an observation's provenance.
export const withOoda = (o) => (o?.type === 'observation' ? { ...o, stage: stageOf(o), provenance: provenanceOf(o) } : { ...o, stage: stageOf(o) });
// What area an observation is about (observation-signal@1, kit-1307), for a line written without one:
// a row for each kind the kit itself writes, so no writer changes and history is classed when read.
// A detector's row (sensor:reading) wins over the kind's own, and detector:* is the default for the
// detectors only the kit writes (observe refuses them by hand), so a metrics finding added later is
// process with no row of its own; the metrics rows name today's findings so that telemetry_kinds can
// refuse each one. null is a kind the kit gives a meaning to whose area is its writer's to say.
// telemetry is housekeeping, kept out of what steers attention (isTelemetry). Every kind named here
// is the kit's: telemetry_kinds may not name one (salienceSettingsProblems) and never demotes one.
export const DOMAIN_OF_KIND = {
  // the pane check's reflexes
  'pane:*': 'telemetry', 'resent-enter': 'telemetry', 'held-dropped': 'telemetry', 'login-continued': 'telemetry', 'other-account-restarted': 'telemetry',
  'limit-restarted': 'telemetry', 'idle-restarted': 'telemetry', 'session-relaunched': 'telemetry',
  // set-asides, resolutions, a check's routine runs and the sensors' daily readings
  'finding-ack': 'telemetry', 'thread-resolved': 'telemetry', 'sensor-ignored': 'telemetry', 'sensor-unignored': 'telemetry', 'recurring-run': 'telemetry',
  'sensor:reading': 'telemetry', 'sensor:discovery': 'telemetry',
  // what the sensors saw, and an incident's course
  'sensor:*': 'production', down: 'production', up: 'production', slow: 'production', exception: 'production', 'log-error': 'production', 'platform-error': 'production',
  spike: 'production', deploy: 'production', remediation: 'production', 'remediation-failed': 'production', 'verify-paused': 'production', recurred: 'production',
  'fix-deployed': 'production', 'fix-regressed': 'production', 'sensor:outcome': 'production', 'suspected-escaped-defect': 'production',
  // the loop's own working: metrics findings, the week's learning, goals, retros, recurring checks, the fleet
  'metrics:*': 'process', learning: 'process', reading: 'process', 'hand-check': 'process', 'hand-check-dropped': 'process', 'owner-action-failed': 'process',
  retro: 'process', 'recurring-failed': 'process', 'recurring-recovered': 'process', 'recurring-reopen': 'process', 'sensor-reconsidered': 'process',
  'setup-slot-taken-over': 'process', 'host-claimed': 'process', 'footprint-refusal': 'process', link: 'process',
  // a hook's run (hook-run@1, kit-1618): a failure is the loop's own working, the daily tally housekeeping
  'hook-failed': 'process', 'hook-warned': 'process', 'hook-blocked': 'process', 'hook-error': 'process', 'hook-capped': 'process', 'hook-tally': 'telemetry',
  // the metrics findings the kit names today (collectMetrics and its helpers, SPEND_FINDINGS, EVERY_REPORT_FINDINGS)
  ...Object.fromEntries([
    'account-needs-login accounts-capacity-gap accounts-exhausted agent-exited approval-unchecked artificial-wait artificial-waits blocked blocked-by-goal-hold blocked-on-owner',
    'blocked-prompt blocked-without-question cert-expiring chat-quote-not-found chore-outgrown cost-hotspot cost-per-point-rising costly-ticket',
    'dashboard-down detail-follow-up done-elsewhere-gone escaped-defects exterior-drift exterior-stale fast-tasks-unrouted fix-unverified',
    'flaky-gate flaky-test fleet-idle goal-at-target goal-drained goal-unjudged held-done-elsewhere held-long idle-capacity idle-planning',
    'inbox-stalled incident-unowned kind-unused kit-memory lesson-unkept line-empty line-pressure link-behind-auth link-prs-unread link-unreachable',
    'load-failures log-unsynced long-chain low-cache-hit memory-full merged-out-of-order merged-without-merge mis-rated observe-metrics-overdue',
    'other-account owner-question-waiting owner-setting-unlanded owner-unread package-pin-skipped package-source-differs package-source-npm-ready',
    'parallelism-low park-unsent park-unsettled parked-under-run phase-hotspot planner-answer-unrecorded planner-gone planner-rebind',
    'planner-rebind-corrected pr-changes-unanswered pr-unreviewed priority-inversion probe-costly probe-drift probe-merged probe-missed',
    'probe-noisy probe-split prober-degraded production-candidate production-mark-stale production-key-in-worktrees question-link-changed question-unrated rating-inflated records-without-code',
    'recurring-failing recurring-invalid recurring-landing-stalled recurring-stale recurring-stuck release-due reply-slow repo-unreachable',
    'responder-down responder-overdue responder-stuck restart-gave-up review-churn review-file-missing review-unlanded salient-unanswered salient-unexplained self-drift self-unlinked',
    'sensor-credential-ready sensor-discovery-due sensor-down sensor-failing sensor-stale sensor-state-unreadable sensor-untriaged session-overdue settled-not-withdrawn',
    'setup-slot-wait slo-breach-week slow-gate slow-test stale-planner stale-worker strategy-unwritten supervisor-at-limit supervisor-quiet',
    'suspended-not-woken thread-answer-unbound thread-turn-unbound thread-undelivered thread-waiting tracked-runtime-file unanswered-message',
    'unowned-files unpriced-model upkeep-move-future upkeep-move-stale upkeep-moves-cycled waiting-heavy waiting-on-supervisor worktree-orphaned',
  ].join(' ').split(' ').map((k) => [`metrics:${k}`, 'process'])),
  // the code and the kit's package
  'package-pinned': 'engineering', 'package-pin-skipped': 'engineering', 'package-source-differs': 'engineering', 'package-source-npm-ready': 'engineering',
  // kinds the kit reads a meaning in, whose area is the writer's
  ask: null, 'relayed-ask': null, 'follow-up': null, idea: null, outcome: null, 'escaped-defect': null,
};
// An observation's domain: the one written, when the kit knows it; else the table's (the detector's
// row, the kind's, the detector's default); else telemetry when the kind is one the supervisor demotes
// (telemetry_kinds, or the list given) and no kind of the kit's; else null. Pure over the record.
// o is a folded record (created_by, as logObjects gives it and provenanceOf takes), not a raw log
// line (by): on a raw line the detector is never seen. A detector counts only from the kit's own writer, as provenanceOf reads it: the supervisor's process
// (a sensor's also the owner's, fromSensor); a hand line that names one is read by its kind alone.
export function domainOf(o, demoted = loadSettings().telemetry_kinds) {
  const domains = SCHEMA.$defs.types.observation.properties.domain.enum;
  if (domains.includes(o?.domain)) return o.domain;
  const kind = typeof o?.kind === 'string' ? o.kind : null;
  if (kind === null) return null;
  const det = ['sensor', 'metrics', 'pane'].includes(o.detector) && (o.created_by === 'supervisor' || (o.detector === 'sensor' && o.created_by === 'owner')) ? o.detector : null;
  const row = (k) => (Object.hasOwn(DOMAIN_OF_KIND, k) ? { d: DOMAIN_OF_KIND[k] } : null);
  const hit = (det && row(`${det}:${kind}`)) ?? row(kind) ?? (det && row(`${det}:*`));
  if (hit) return hit.d;
  // a kind any row names, under any detector, is the kit's: never demoted, whoever wrote the line
  const kitKind = ['sensor', 'metrics', 'pane'].some((d) => Object.hasOwn(DOMAIN_OF_KIND, `${d}:${kind}`));
  return !kitKind && Array.isArray(demoted) && demoted.includes(kind) ? 'telemetry' : null;
}
// Housekeeping: still logged and counted, left out of orient, the Awareness score, the feed and salience.
export const isTelemetry = (o, demoted) => domainOf(o, demoted) === 'telemetry';
export function cmdObserve() {
  // kit-1419: an outside system's line (--source outside --system <s>, a ported job's) goes its own way,
  // before anything here reads a flag or the log
  if (flags.system !== undefined) return outsideWrite();
  const by = flags.owner ? ownerWriter().by : logWriter();
  // --from (kit-1084): the one log record this observation came from, checked before anything is written
  const from = (() => {
    if (flags.from === undefined) return undefined;
    const v = flagStr('from')?.trim();
    if (!v) die('--from needs the id of the record it came from');
    if (!new RegExp(SCHEMA['x-id'].pattern).test(v)) die(`--from ${v} is not a log record id`);
    if (!logGet(v)) die(`--from ${v}: no record ${v} in the log`);
    return v;
  })();
  // the sensors write their own lines; a hand-made one could fake an outage or hide an error
  if (flagStr('detector') === 'sensor') die('observe --detector sensor: those lines come from the kit itself (sensor poll); use another detector name');
  const subject = flagStr('subject') ?? die('observe needs --subject (a ticket, component, feature, gate, goal, class or act id)');
  // the kit's own detectors write their own lines: a hand-written one could pass for a poll's
  if (['sensor', 'metrics', 'pane'].includes(flagStr('detector'))) die(`observe --detector ${flagStr('detector')}: those lines come from the kit itself (sensor poll, observe-metrics, the pane check); use another detector name`);
  // --source in the loop's words is the writer's own; older free text is still written as given,
  // and reads as its writer's (provenanceOf)
  const src = flagStr('source');
  if (['sensor', 'metrics', 'spend'].includes(src)) die(`observe --source ${src}: those lines come from the kit itself (sensor poll, observe-metrics, observe-spend)`);
  // a goal's reading (source repo, prod or owner) is the kit's, from goal check or an answer
  // a hand check and its drop are goal hand-check's alone (kit-1363), so its guards hold for every one
  if (['hand-check', 'hand-check-dropped'].includes(flagStr('kind'))) die(`observe --kind ${flagStr('kind')}: a hand check is recorded and dropped with goal hand-check <g-id> (supervisor.md §6), whose guards each one needs`);
  if (flagStr('kind') === 'reading' && ['repo', 'prod', 'owner'].includes(src)) die(`observe --kind reading --source ${src}: a goal's readings come from the kit itself (goal check, the owner's answer)`);
  // the relayed-ask record (kit-1084): an owner ask the operator or the responder passed on, which the
  // supervisor writes with source owner; it grants nothing, since provenanceOf reads it as the supervisor's
  const relayedAsk = flagStr('kind') === 'relayed-ask';
  if (relayedAsk && writerClass(by) !== 'supervisor') die('observe --kind relayed-ask: the supervisor writes it, when the operator or the responder passes on an owner ask');
  if (relayedAsk && src !== 'owner') die("observe --kind relayed-ask is --source owner: the ask is the owner's, passed on");
  const mine = SOURCE_FOR[writerClass(by)];
  if (!relayedAsk && OODA.sources.includes(src) && !mine.includes(src)) die(`observe --source ${src}: ${{ ticket: 'a worker', planner: 'a planner', supervisor: 'a supervisor', owner: 'a owner', responder: 'the responder', outside: 'an outside writer' }[writerClass(by)]}'s observation is from ${mine.join(', ')}${src === 'outside' && writerClass(by) === 'supervisor' ? " (an outside system's line names it: observe --source outside --system <s>)" : ''}`);
  if (writerClass(by) !== 'owner' && String(src).startsWith('owner-') && !ownerRefHolds(src, flagStr('ref'))) die(`observe --source ${src} needs --ref <id> naming where the owner said it: ${src === 'owner-answer' ? 'a question they answered' : src === 'owner-thread' ? 'their turn or the thread' : 'a question they answered, or their turn'}`);
  // read before the warning, so a refused observation prints none
  const kind = flagStr('kind') ?? die('observe needs --kind (a slug)');
  const detail = flagStr('detail') ?? die('observe needs --detail');
  // a follow-up (kit-574) is something put off: it says what and why, and names where it was found,
  // so its row (follow-up:<o-id>) has words and a place
  if (kind === 'follow-up') {
    if (!String(detail).trim()) die('observe --kind follow-up needs --detail: what was put off and why');
    const s = String(subject);
    const feature = (f) => logGet(f)?.type === 'feature';
    const found = tickets().has(s) || ['goal', 'thread', 'feature'].includes(logGet(s)?.type)
      || (s.startsWith('plan-') && feature(s.slice(5)))
      || (s.startsWith('chore-') && (choreLatest().has(s) || logObjects('act').some((a) => a.class === 'merge-chore' && String(a.what ?? '').startsWith(`merged ${s} at `))))
      || ownEntry(loadSettings().components, s) !== undefined;
    if (!found) die(`observe --kind follow-up --subject ${s}: no ticket, chore, goal, thread, feature or component ${s} (a follow-up names where it was found)`);
  }
  if (kind === 'idea' && !from && writerClass(by) !== 'owner') die("no --from: where this idea came from is unknown; name the owner's turn, the relayed-ask record or the record it came from (--from <id>)");
  // observation-signal@1 (kit-1307): the writer's own judgment of the line, each checked before anything is written
  const domains = SCHEMA.$defs.types.observation.properties.domain.enum;
  const domain = flags.domain === undefined ? undefined : flagStr('domain') ?? '';
  const echo = (v) => (v.length > 60 ? `${v.slice(0, 60)}…` : v);
  if (domain !== undefined && !domains.includes(domain)) die(`observe --domain ${echo(domain)}: one of ${domains.join(', ')}`);
  const judged = (k, lo, hi, whole) => {
    if (flags[k] === undefined) return undefined;
    const v = (flagStr(k) ?? '').trim(), n = /^-?(\d+\.?\d*|\.\d+)$/.test(v) ? Number(v) : NaN;
    if (!(n >= lo && n <= hi) || (whole && !Number.isInteger(n))) die(`observe --${k} ${echo(v)}: ${whole ? 'a whole number' : 'a number'} from ${lo} to ${hi}`);
    return n;
  };
  const clarity = judged('clarity', 0, 1, false), stake = judged('stake', 1, 3, true), urgency = judged('urgency', 1, 3, true);
  const line = appendLog({
    type: 'observation', source: flagStr('source') ?? writerClass(by), subject, kind, from,
    detail, detector: flagStr('detector'), severity: flagNum('severity'), valence: flagNum('valence'),
    source_key: flagStr('key'), source_ref: flagStr('ref'), refs: asList(flags.refs), fix_hint: flagStr('fix'),
    measure: flagStr('value') !== undefined ? { value: Number(flagStr('value')), unit: flagStr('unit') } : undefined,
    domain, clarity, stake, urgency,
  }, by);
  out(line.id);
}
// hooks start
// Lifecycle events and hooks (kit-1618; the behaviors-lifecycle-hooks design). lifecycle-events@1: the
// events the kit fires, and which may block. hook@1: a hook's definition, checked by hookProblems.
// hook-run@1: the records a run leaves, built by hookRecord, as ordinary observations (no schema change).
// fireEvent is a stub with two test seams until the runner (kit-1619) replaces its body.
// The events, in the design's order. block: it may refuse what is about to happen (a stop, a review
// request, a merge); inline: it runs before that happens, within HOOK_EVENT_BUDGET_MS (the four that may
// block, and before-ask, which warns at most so a question to the owner is never held back); reserved:
// named, never fired yet (pr-opened waits until the kit can see a ticket's PR open). Every other event
// is queued and run later.
export const HOOK_EVENTS = {
  'session-start': { block: false, inline: false },
  'before-stop': { block: true, inline: true },
  'subagent-stop': { block: true, inline: true },
  'before-review-request': { block: true, inline: true },
  'spec-ready': { block: false, inline: false },
  'plan-ready': { block: false, inline: false },
  'build-done': { block: false, inline: false },
  'before-merge': { block: true, inline: true },
  'after-merge': { block: false, inline: false },
  'goal-proposed': { block: false, inline: false },
  'goal-approved': { block: false, inline: false },
  'goal-judged': { block: false, inline: false },
  'work-start': { block: false, inline: false },
  'observation-recorded': { block: false, inline: false },
  'before-ask': { block: false, inline: true },
  'pr-opened': { block: false, inline: false, reserved: true },
};
// one event's hooks, all together, run within 20 s: a constant, not a setting
export const HOOK_EVENT_BUDGET_MS = 20000;
export const HOOK_TIMEOUT_MS = 10000;
export const HOOK_RETRIES = 2;
export const HOOK_EFFECTS = ['record', 'warn', 'block'];
export const HOOK_ACTIONS = ['check', 'critic', 'inject', 'follow-up'];
export const HOOK_FIELDS = ['name', 'on', 'when', 'do', 'else', 'effect', 'spawn', 'timeout_ms', 'retries', 'source', 'version'];
export const HOOK_WHEN = ['paths', 'kind', 'component', 'role', 'model_tier'];
export const HOOK_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const HOOK_NAME_MAX = 64;
export const HOOK_ELSE_MAX = 1000;
// hook-run@1's kinds: a failure's, one line each (domain process), and the daily tally's (telemetry)
export const HOOK_KINDS = ['hook-failed', 'hook-warned', 'hook-blocked', 'hook-error', 'hook-capped', 'hook-tally'];
export const HOOK_TALLY_UNITS = ['fires', 'passes', 'fails', 'errors', 'blocks', 'capped'];
export const hookPlain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
// a value as a problem shows it: JSON where it can be (never throwing: a BigInt or a circular value is shown by String)
export const hookShown = (v) => { let s; try { s = JSON.stringify(v) ?? String(v); } catch { s = typeof v === 'object' ? Object.prototype.toString.call(v) : String(v); } return s.length > 60 ? `${s.slice(0, 59)}…` : s; };
// hook@1: what is wrong with a hook's definition, each problem named in plain words; [] when it is
// good. It never throws. The order: a field the hook doesn't have, then name, on, when, do, effect
// (and block on an event that can't), else, spawn, timeout_ms, retries, source, version.
export function hookProblems(def) {
  if (!hookPlain(def)) return [`a hook is an object, not ${hookShown(def)}`];
  const p = [];
  for (const k of Object.keys(def)) if (!HOOK_FIELDS.includes(k)) p.push(`${hookShown(k)} is not a field of a hook (${HOOK_FIELDS.join(', ')})`);
  const { name, on, when, else: message, effect = 'record', spawn, timeout_ms: timeout, retries, source, version } = def;
  if (name === undefined || name === null) p.push('name is required');
  else if (typeof name !== 'string' || !HOOK_NAME.test(name) || name.length > HOOK_NAME_MAX) p.push(`name ${hookShown(name)} is not a slug (lowercase letters, digits and single dashes, at most ${HOOK_NAME_MAX} characters)`);
  const events = typeof on === 'string' ? [on] : Array.isArray(on) ? on : null;
  if (on === undefined || on === null) p.push('on is required: the event or events the hook runs on');
  else if (!events || !events.length) p.push(`on ${hookShown(on)} is not an event or a list of events`);
  else {
    for (const e of events) if (typeof e !== 'string' || !Object.hasOwn(HOOK_EVENTS, e)) p.push(`on: unknown event ${hookShown(e)}`);
    if (new Set(events).size !== events.length) p.push('on names an event twice');
  }
  if (when !== undefined) {
    if (!hookPlain(when)) p.push(`when ${hookShown(when)} is not an object`);
    else for (const [k, v] of Object.entries(when)) {
      if (!HOOK_WHEN.includes(k)) p.push(`when.${k} is not a condition (${HOOK_WHEN.join(', ')})`);
      else if (k === 'paths' ? !(Array.isArray(v) && v.length && v.every((g) => typeof g === 'string' && g)) : !((typeof v === 'string' && v) || (Array.isArray(v) && v.length && v.every((x) => typeof x === 'string' && x)))) p.push(`when.${k} ${hookShown(v)} is not ${k === 'paths' ? 'a list of globs' : 'a word or a list of words'}`);
    }
  }
  const act = def.do;
  if (act === undefined || act === null) p.push(`do is required: one of ${HOOK_ACTIONS.join(', ')}`);
  else if (!hookPlain(act)) p.push(`do ${hookShown(act)} is not an object`);
  else {
    const named = Object.keys(act).filter((k) => HOOK_ACTIONS.includes(k));
    for (const k of Object.keys(act)) if (!HOOK_ACTIONS.includes(k)) p.push(`do.${k} is not an action (${HOOK_ACTIONS.join(', ')})`);
    if (!named.length) p.push(`do has none of ${HOOK_ACTIONS.join(', ')}`);
    else if (named.length > 1) p.push(`do has ${named.join(' and ')}: one action per hook`);
    if (named.includes('check') && !((typeof act.check === 'string' && act.check.trim()) || typeof act.check === 'function')) p.push(`do.check ${hookShown(act.check)} is not a command`);
    // the shapes milestones 2 and 3 fill in: a critic is an object (its rubric and tier), an inject
    // text or an object (a skill), a follow-up an object (the follow-up record's fields)
    if (named.includes('critic') && !hookPlain(act.critic)) p.push(`do.critic ${hookShown(act.critic)} is not an object`);
    if (named.includes('inject') && !((typeof act.inject === 'string' && act.inject.trim()) || hookPlain(act.inject))) p.push(`do.inject ${hookShown(act.inject)} is not text or an object`);
    if (named.includes('follow-up') && !hookPlain(act['follow-up'])) p.push(`do.follow-up ${hookShown(act['follow-up'])} is not an object`);
  }
  if (!HOOK_EFFECTS.includes(effect)) p.push(`effect ${hookShown(effect)} is not record, warn or block`);
  else if (effect === 'block' && events) for (const e of events) if (Object.hasOwn(HOOK_EVENTS, e) && !HOOK_EVENTS[e].block) p.push(`effect block on ${e}, which cannot block (only ${Object.keys(HOOK_EVENTS).filter((x) => HOOK_EVENTS[x].block).join(', ')} can)`);
  if (message !== undefined && (typeof message !== 'string' || !message.trim())) p.push(`else ${hookShown(message)} is not a message`);
  else if (typeof message === 'string' && message.length > HOOK_ELSE_MAX) p.push(`else is over ${HOOK_ELSE_MAX} characters`);
  if (message === undefined && (effect === 'warn' || effect === 'block')) p.push(`effect ${effect} needs an else: the message shown when the hook fails`);
  if (spawn !== undefined && typeof spawn !== 'boolean') p.push(`spawn ${hookShown(spawn)} is not true or false`);
  if (timeout !== undefined && !(Number.isInteger(timeout) && timeout > 0)) p.push(`timeout_ms ${hookShown(timeout)} is not a whole number of milliseconds above 0`);
  else if (timeout > HOOK_EVENT_BUDGET_MS) p.push(`timeout_ms ${timeout} is over ${HOOK_EVENT_BUDGET_MS}, the event's budget`);
  if (retries !== undefined && retries !== null && !(Number.isInteger(retries) && retries >= 0)) p.push(`retries ${hookShown(retries)} is not a whole number 0 or more (or null, uncapped)`);
  if (source !== undefined && !(source === 'project' || (typeof source === 'string' && /^kit:[a-z0-9]+(?:-[a-z0-9]+)*$/.test(source)))) p.push(`source ${hookShown(source)} is not project or kit:<pack>`);
  if (version !== undefined && !(Number.isInteger(version) && version >= 1)) p.push(`version ${hookShown(version)} is not a whole number 1 or more`);
  return p;
}
// lifecycle-events@1: fire an event, synchronously, and return what it decided: { blocked: false }, or
// { blocked: true, message } on an event that may block. A stub: it runs no hook. While DEVTEAM_TEST is
// set, DEVTEAM_TEST_HOOK_TRACE (a file) gets one JSON line { event, ctx } per call, and
// DEVTEAM_TEST_HOOK_BLOCK=<event>:<message> blocks that event. Inside a hook (DEVTEAM_HOOK_DEPTH set) it
// does nothing at all. An event the table doesn't name is a bug in the caller: it throws. A block seam
// with no message after the colon blocks nothing.
export function fireEvent(name, ctx = {}) {
  if (typeof name !== 'string' || !Object.hasOwn(HOOK_EVENTS, name)) throw new Error(`fireEvent: unknown event ${hookShown(name)}`);
  if (ctx === null) ctx = {};
  if (!hookPlain(ctx)) throw new Error(`fireEvent ${name}: ctx is an object, not ${hookShown(ctx)}`);
  if (process.env.DEVTEAM_HOOK_DEPTH) return { blocked: false };
  if (process.env.DEVTEAM_TEST) {
    const trace = process.env.DEVTEAM_TEST_HOOK_TRACE;
    if (trace) fs.appendFileSync(trace, `${JSON.stringify({ event: name, ctx })}\n`);
    const m = /^([a-z-]+):([\s\S]+)$/.exec(process.env.DEVTEAM_TEST_HOOK_BLOCK ?? '');
    if (m && m[1] === name) return { blocked: true, message: m[2] };
  }
  return { blocked: false };
}
// hook-run@1: the observation a hook's run leaves, as appendLog takes it (no envelope). A failure
// (hook-failed, -warned, -blocked, -error, -capped) is one line per hook, kind, ref and writer per UTC
// day (hookDuplicate): f is { name, event, ref, ms, detail }. Its source_key,
// hook:<name>:<kind>, is also its signal key, so one hook's failures of one kind recur as one signal
// across refs, writers and days (kit-1618's design-change, ruled d-20261215-150043778-supervisor). A
// tally (hook-tally) is one line per hook, count and day: f is { name, event (the hook's events, joined by commas), day, n, unit }. Its domain
// comes from DOMAIN_OF_KIND. A missing or bad field is the caller's bug: it throws. The writer passes
// the fields through fitObservation, which fits the line to LINE_MAX by bytes.
export function hookRecord(kind, f = {}) {
  const need = (k, ok) => { if (!ok(f[k])) throw new Error(`hookRecord ${kind}: ${k} ${hookShown(f[k])} is missing or bad`); return f[k]; };
  if (!HOOK_KINDS.includes(kind)) throw new Error(`hookRecord: ${hookShown(kind)} is not one of ${HOOK_KINDS.join(', ')}`);
  const word = (v) => typeof v === 'string' && v.length > 0;
  const name = need('name', (v) => word(v) && HOOK_NAME.test(v));
  const event = need('event', (v) => word(v) && v.split(',').every((e) => Object.hasOwn(HOOK_EVENTS, e)));
  // at most HOOK_ELSE_MAX characters, never cutting a surrogate pair; the line's bytes are the writer's
  // to fit (fitObservation), since an escaped character takes more than one
  const cap = (s) => { if (s.length <= HOOK_ELSE_MAX) return s; const c = s.slice(0, HOOK_ELSE_MAX - 1); return `${/[\ud800-\udbff]$/.test(c) ? c.slice(0, -1) : c}…`; };
  const base = { source: 'hook', subject: `hook:${name}`, detector: `hook:${event}` };
  if (kind === 'hook-tally') {
    const day = need('day', (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v));
    const n = need('n', (v) => Number.isInteger(v) && v >= 0), unit = need('unit', (v) => HOOK_TALLY_UNITS.includes(v));
    return { ...base, kind, source_ref: day, refs: [], measure: { value: n, unit }, detail: `${name}: ${n} ${unit} on ${day}`, source_key: `hook:${name}:${kind}:${unit}:${day}` };
  }
  const ref = need('ref', word);
  const ms = need('ms', (v) => Number.isFinite(v) && v >= 0), detail = need('detail', word);
  return { ...base, kind, source_ref: ref, refs: [ref], measure: { value: Math.round(ms), unit: 'ms' }, detail: cap(detail), source_key: `hook:${name}:${kind}` };
}
// The runner's dedupe (hook-run@1): the key a record has for a writer on a UTC day, every part on the
// line it writes (source_key, source_ref, by, the day of at), and so the key of run/hooks/written.json
export const hookDedupeKey = (record, writer, day) => [record.source_key, record.source_ref, writer, day].join('\n');
// Whether a record is already written that day by that writer: lines are the log's observations, raw
// (by, at) or folded (created_by, created_at). A repeat writes no line; the tallies count it.
export function hookDuplicate(record, writer, day, lines) {
  const key = hookDedupeKey(record, writer, day);
  return (lines ?? []).some((o) => !!o && (o.type ?? 'observation') === 'observation' && hookDedupeKey(o, o.by ?? o.created_by, String(o.at ?? o.created_at ?? '').slice(0, 10)) === key);
}
// hooks end
// hook-queue start
// The queue's seam (kit-1618), as stubs until kit-1626 fills them in: the runner hands a queued event to
// hookEnqueue and every outcome to hookTally; hook list reads hookTallies; hook run --due is hookRunDue;
// the dispatcher starts the drain with hookDrainStart after a supervisor command. While DEVTEAM_TEST is
// set, DEVTEAM_TEST_HOOK_TRACE (a file) gets { stub: "enqueue", event } and { stub: "drain" } lines.
export const hookQueueTrace = (o) => { const f = process.env.DEVTEAM_TEST ? process.env.DEVTEAM_TEST_HOOK_TRACE : ''; if (f) fs.appendFileSync(f, `${JSON.stringify(o)}\n`); };
export function hookEnqueue(event, ctx) { hookQueueTrace({ stub: 'enqueue', event }); }
export function hookTally(name, outcome) {}
export function hookTallies(days) { return {}; }
export function hookRunDue() {}
export function hookDrainStart() { hookQueueTrace({ stub: 'drain' }); }
// hook-queue end
// observe-link: a resource the owner mentioned or the work depends on, for orient to fold into the
// registry. Anyone writes it; only the supervisor's link command changes the registry.
export function cmdObserveLink() {
  const by = flags.owner ? ownerWriter().by : logWriter();
  const url = flagStr('url'), p = flagStr('path');
  if (!url === !p) die('observe-link needs --url <https://…> or --path <repo path>, and --title');
  if (url && !url.startsWith('https://')) die('--url must start with https:// (link add refuses anything else)');
  if (hasCredentials(url)) die(`--url carries credentials; ${CREDENTIALS_REFUSED}`);
  if (unsafeLocator(url) || unsafeLocator(p)) die(`--${url ? 'url' : 'path'} is one token, with no spaces or control characters`);
  if (p && (path.isAbsolute(p) || p.split(/[\\/]/).includes('..'))) die('--path is a path inside this repo (a sibling repo is a repo link, which the owner adds: governance-edit)');
  const title = flagStr('title') ?? die('observe-link needs --title (what it is called)');
  for (const [f, v] of [['title', title], ['notes', flagStr('notes')]]) { const why = linkTextProblem(f, v); if (why) die(`--${why}`); }
  const scopes = flags.for !== undefined ? listFlag('for') : [];
  for (const sc of scopes) if (!scopeValid(sc, 'for')) die(`--for "${sc}" is not a scope (${SCOPE_HELP.for})`);
  const line = appendLog({ type: 'observation', source: writerClass(by), subject: url ?? p, kind: 'link', detail: `${title}${flagStr('notes') ? `: ${flagStr('notes')}` : ''}`, source_key: `link:${url ?? p}`, link: { url, path: p, title, for: scopes.length ? scopes : undefined, notes: flagStr('notes') } }, by);
  out(line.id);
}
export const SEV = { low: 1, medium: 2, high: 3 };
// The most observations a set-aside (an ack, a triage ignore) cites: 40 ids keep its line well under
// LINE_MAX; the finding's key or the fingerprint, in source_ref, joins the rest.
export const SET_ASIDE_REFS = 40;
// A set-aside's refs, the newest kept, trimmed so its line (with the envelope's ~250 bytes) fits LINE_MAX:
// a long reason costs refs, never the line.
export const fitRefs = (fields, refs) => { const r = [...refs]; while (r.length && JSON.stringify({ ...fields, refs: r }).length + 250 > LINE_MAX) r.shift(); return r; };
export function fitObservation(fields, by) {
  if (lineFits(fields, by)) return fields;
  const file = path.join(OBSERVATION_FILES, `${crypto.createHash('sha256').update(String(fields.source_key ?? fields.detail)).digest('hex').slice(0, 16)}.txt`);
  writeText(file, `${fields.kind} ${fields.subject}\n\n${fields.detail ?? ''}\n${fields.fix_hint ? `\nfix: ${fields.fix_hint}\n` : ''}`);
  const rel = path.relative(mainRoot, file);
  const tail = `… (whole text: ${rel.startsWith('..') || path.isAbsolute(rel) ? file : rel})`;
  const cut = (s, n) => { const c = String(s ?? '').slice(0, n); return /[\ud800-\udbff]$/.test(c) ? c.slice(0, -1) : c; };
  // the longest cut of fields[k] whose line fits, or null when even an empty one doesn't
  const longest = (base, k, end) => {
    const at = (n) => ({ ...base, [k]: `${cut(fields[k], n)}${end}` });
    if (!lineFits(at(0), by)) return null;
    let lo = 0, hi = String(fields[k] ?? '').length;
    while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (lineFits(at(mid), by)) lo = mid; else hi = mid - 1; }
    return at(lo);
  };
  // the fix hint gives way only when the detail's own room is gone
  return longest(fields, 'detail', tail) ?? (fields.fix_hint ? longest({ ...fields, detail: tail }, 'fix_hint', '…') : null) ?? fields;
}
// Each metrics finding becomes an observation, once a day per finding (deduped on source_key). One
// line the log still refuses costs that finding alone (a warning), never the run's other writes.
export function observeFindings(m) {
  const recent = new Map();
  for (const o of logObjects('observation')) if (o.source_key && o.created_by === 'supervisor' && o.detector === 'metrics') recent.set(o.source_key, Math.max(recent.get(o.source_key) ?? 0, Date.parse(o.created_at)));
  let n = 0;
  for (const f of m.findings) {
    const key = `metrics:${f.kind}:${f.subject}${f.key ? `:${f.key}` : ''}`;
    if (Date.now() - (recent.get(key) ?? 0) < DAY) continue;
    // a finding that says once what it means (an open detail question, PR #961 round 7): one observation
    if (f.observe_once && recent.has(key)) continue;
    setDieThrows((true));
    try {
      appendLog(fitObservation({ type: 'observation', source: 'metrics', subject: String(f.subject), kind: f.kind, detector: 'metrics', detail: f.detail, severity: f.sev ?? SEV[f.severity] ?? 1, valence: -1, source_key: key, fix_hint: f.suggestion }, 'supervisor'), 'supervisor');
      n++;
    } catch (e) { warn(`the ${f.kind} observation on ${String(f.subject).slice(0, 200)} was not written: ${e?.message ?? e}`); } finally { setDieThrows((false)); }
  }
  return n;
}
// Each resolved-hold (wait-class@1) released, as ticket release releases it: one set line clearing
// held, held_for and held_until, and one reversible clear-wait act naming the hold and its causes.
// A resolved-hold is the supervisor's hold, with at least one cause, none of them a question,
// external: or chore:, every one resolved (holdEnd done); waitsOf reads that from structured fields,
// so the release and the count (artificialPast) agree. The owner's holds, a planner's, a hold with a
// cause open or failed, and one with no cause are never touched. observe-metrics runs it before
// observeFindings, so a hold released at a tick is never counted. Only held tickets are read (a
// resolved-hold is one), so the tick pays for a handful, not every ticket. Just before its lines, each
// is read again from the file (the tick's copy of the log was read before its forge calls): one
// released, or held again by anyone, since the read is left as it is now. The release line is written
// under the supervisor file's lock, unless a line about the ticket reached that file after the re-read
// began (a hold placed while the fold ran: it stands); and a release line the log sets aside (a
// higher writer's hold written in between) gets no act. Returns how many it released.
export function releaseResolvedHolds() {
  // the hold's own line, as waitsOf reads it: the last update setting held to text, else the ticket's new line
  const holdLine = (t) => { const u = (t.updates ?? []).filter((x) => typeof x.held === 'string' && x.held.trim()).at(-1); return u ? `${u.at} ${u.by}` : `${t.created_at} ${t.created_by}`; };
  const due = readsAtOneSha(() => {
    const ts = tickets();
    const ctx = { ts, why: edgeWhy(ts), qs: logObjects('question').filter((q) => (q.status ?? 'open') === 'open' && !q.detail) };
    const out = [];
    for (const t of ts.values()) {
      if (!isHeld(t)) continue;
      const w = (waitsOf(t, ctx) ?? []).find((x) => x.kind === 'resolved-hold' && x.ref === t.id);
      if (w) out.push({ id: t.id, causes: [...(t.held_for ?? [])], line: holdLine(t) });
    }
    return out;
  });
  let n = 0;
  // the file the release line goes to (appendLog's, as it names it)
  const supFile = () => path.join(liveLogDir(), logFileFor('supervisor', 'ticket'));
  for (const { id, causes, line } of due) {
    // how far the supervisor's file went before the re-read: a line about the ticket past it, the fold may not have seen
    const f0 = supFile();
    // as much of the supervisor's file as the re-read folds: the live file with the durable copy's lines
    const seen = logFileText(path.basename(f0)).length;
    dropLogCache();
    const cur = logGet(id);
    if (!cur || !isHeld(cur) || holdLine(cur) !== line || JSON.stringify(cur.held_for ?? []) !== JSON.stringify(causes)) continue;
    setDieThrows((true));
    try {
      // tests only: a step in the window between the re-read and the release line
      if (process.env.DEVTEAM_TEST && process.env.DEVTEAM_TEST_BEFORE_RELEASE) spawnSync(process.execPath, [process.env.DEVTEAM_TEST_BEFORE_RELEASE, id], { stdio: 'ignore', timeout: 30000 });
      // a new month's file is read whole, with the old month's file past what the re-read saw
      const lateLine = (text) => (supFile() === f0 ? text.slice(seen) : `${logFileText(path.basename(f0)).slice(seen)}\n${text}`).split('\n').some((l) => { try { const x = JSON.parse(l); return x.type === 'ticket' && x.id === id; } catch { return false; } });
      const r = appendLog({ type: 'ticket', op: 'set', id, held: null, held_for: null, held_until: null }, 'supervisor', { unless: (text) => (lateLine(text) ? 'written to since the re-read' : null) });
      if (r?.held) { warn(`${id}'s resolved hold was not released: the supervisor wrote to it while it was read, so it stands`); continue; }
      const after = logGet(id);
      if (!after || isHeld(after)) { warn(`${id}'s release was set aside (held again by a higher writer), so no clear-wait act was written`); continue; }
      appendLog({ type: 'act', class: 'clear-wait', what: `released ticket ${id}: every cause of its hold is done (${causes.join(', ')})`, refs: [id], reversible: true }, 'supervisor');
      n++;
    } catch (e) { warn(`${id}'s resolved hold was not released: ${e?.message ?? e}`); } finally { setDieThrows((false)); }
  }
  return n;
}
export async function cmdObserveMetrics() {
  supervisorOnly('observe-metrics');
  // the tick's heartbeat: another machine live on this repo stops the tick here
  const hc = hostCheck();
  if (hc.refused) hostRefusedWhileRunning(hc);
  // one budget for the tick's network: each repo link's main first (what the rest reads), then probes, then each GitHub repo link's open PRs
  const end = Date.now() + (Number(process.env.DEVTEAM_PROBE_BUDGET_MS) || 20000);
  const unfetched = await fetchLinkMains(end);
  const { skipped } = await probeLinks(end);
  const unlisted = await fetchLinkPrs(end);
  // the chore facts, for the C rows (chore-facts): before the findings, which read them
  let cf = null;
  try { cf = readChoreFacts(); } catch (e) { warn(`couldn't read the chore branches: ${firstLine(e.message)}`); }
  // what no record covers (untracked-work), from the same fetch and the chore facts just read
  try { readUntracked(cf); } catch (e) { warn(`couldn't check the repo against the records: ${firstLine(e.message)}`); }
  // the pr: and run: causes' states (observeWaits), for the wait rows: after the chore facts, whose open PRs it reuses
  try { observeWaits.tick(cf); } catch (e) { warn(`couldn't read the PR and run causes: ${firstLine(e.message)}`); }
  let released = 0;
  try { released = releaseResolvedHolds(); } catch (e) { warn(`couldn't release the holds whose causes are done: ${firstLine(e.message)}`); }
  const s = observeSpend();
  const learned = writeLearning();
  // the findings are read as metrics reads them (readsAtOneSha): each git question asked once, every
  // ticket branch resolved from one ref listing; asked live, a fleet of hundreds of tickets spent
  // thousands of git processes on it, tens of minutes. Written after, with the caches dropped.
  const found = observeFindings(readsAtOneSha(() => collectMetrics(0)));
  out(`recorded ${s} spend line(s) and ${found} new observation(s)${released ? `; released ${released} hold(s) whose causes are done` : ''}${learned ? `; ${learned} weekly learning record(s)` : ''}${unfetched.length ? `; ${unfetched.length} repo link(s) not fetched this tick (time budget): ${unfetched.join(', ')}` : ''}${unlisted.length ? `; ${unlisted.length} repo link(s) whose open PRs weren't read this tick (time budget): ${unlisted.join(', ')}` : ''}${skipped.length ? `; ${skipped.length} link(s) not probed this tick (time budget): ${skipped.join(', ')}` : ''}`);
  // after the tick's line: an older kit's stuck-work question, still open, is closed; that never costs
  // the tick (closeStuckQuestions)
  closeStuckQuestions();
  // Upkeep's prune duty: the machine's daily prune, from the first project's tick of the day, and
  // this project's lines from the last one (never held: Upkeep's duties run through a pause)
  try { pruneDuty(); } catch (e) { warn(`prune: ${firstLine(e.message)}`); }
  // finished worktrees go, at most every 30 minutes (one line when any did)
  tidyFinishedWorktrees();
  // the hub's cache, again after everything the tick wrote, from the log read afresh, so nothing
  // the tick wrote is newer than it (next-moves)
  dropLogCache();
  writeMovesCache(readsAtOneSha(() => nextMoves()));
}
export async function fetchLinkMains(end) {
  const ids = Object.entries(loadSettings().links ?? {}).filter(([id, l]) => LINK_KINDS[l?.kind]?.hostsComponents && repoReadable(id)).map(([id]) => id);
  if (!ids.length) return [];
  let state = {};
  try { state = readJson(FETCH_FILE); } catch {}
  const skipped = [];
  const queue = [...ids];
  const one = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      if (Date.now() >= end) { skipped.push(id); continue; }
      const R = repo(id);
      const b = R.settings.main_branch;
      const ssh = process.env.GIT_SSH_COMMAND || R.git(['config', '--get', 'core.sshCommand']) ? {} : { GIT_SSH_COMMAND: 'ssh -o BatchMode=yes' };
      const r = await runProbe({ cmd: 'git', args: ['fetch', '--quiet', 'origin', b], cwd: R.root, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '', ...ssh }, judge: (code) => (code === 0 ? {} : { problem: `could not fetch origin ${b} from ${redactUrl(R.remote)} in ${R.root}; its main here is as last fetched` }) }, end);
      if (r === 'budget') { skipped.push(id); continue; }
      state[id] = { at: nowIso(), problem: r.problem ?? null };
      // a repo whose releases are kept (maintain.releases) also gets its release tags, which a
      // fetch of one branch doesn't bring, so a release cut elsewhere clears release-due; never
      // forced, so a local tag that differs stays as it is
      if (!r.problem && linkMaintains(loadSettings().links?.[id], 'releases') && Date.now() < end) await runProbe({ cmd: 'git', args: ['fetch', '--quiet', '--no-tags', 'origin', 'refs/tags/v*:refs/tags/v*'], cwd: R.root, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '', ...ssh }, judge: () => ({}) }, end);
      if (!r.problem) R.resetCaches();
    }
  };
  await Promise.all(Array.from({ length: Math.min(PROBE_AT_ONCE, ids.length) }, one));
  for (const id of Object.keys(state)) if (!ids.includes(id)) delete state[id];
  writeJson(FETCH_FILE, state);
  return skipped;
}
export const LINK_PRS_REUSE_MS = 10 * 60000;
export const LINK_PRS_UNREAD_HOURS = 6;
// a read older than this raises no PR finding: about two ticks, so findings counted in minutes
// never come from a read the tick's budget kept from refreshing for longer than that
export const LINK_PRS_MAX_AGE_MS = 30 * 60000;
export const FLEET_BRANCH = /^(ticket\/|plan\/|chore-)/;
// gh's GraphQL logins drop the [bot] suffix an app has on the REST API, so the common apps are named too
export const BOT_LOGIN = /\[bot\]$|^(github-actions|copilot-pull-request-reviewer|copilot|dependabot|renovate|vercel|vercel-fleet-prod|netlify|coderabbitai|chatgpt-codex-connector|codecov|sonarcloud|sonarqubecloud|changeset-bot|linear|cursor|gemini-code-assist|sourcery-ai|deepsource-io|snyk-io|socket-security|mergify|graphite-app|pre-commit-ci)$/i;
// gh asks for a PR's first 100 reviews and comments, the oldest: at 100 the newest may be missing
export const LINK_PR_PAGE = 100;
export const linkPrRepos = (s = loadSettings()) => Object.entries(s.links ?? {}).filter(([, l]) => LINK_KINDS[l?.kind]?.hostsComponents && linkMaintains(l, 'prs') && LINK_KINDS[l.kind].effectiveSettings(l, s).forge === 'github' && ghSpec(l.remote)).map(([id, l]) => [id, ghSpec(l.remote)]);
export const trimLinkPr = (p, before) => {
  const head = p.headRefOid;
  const human = (x) => !BOT_LOGIN.test(String(x?.author?.login ?? ''));
  const times = (xs, k) => (xs ?? []).filter(human).map((x) => Date.parse(x?.[k])).filter((t) => !Number.isNaN(t));
  const seen = before && before.head === head && before.head_at ? before.head_at : (() => { const t = Math.max(Date.parse(p.createdAt) || 0, Date.parse(p.updatedAt) || 0); return t ? new Date(t).toISOString() : null; })();
  return {
    number: p.number, title: String(p.title ?? '').slice(0, 200), url: p.url ?? null, head, branch: p.headRefName ?? null,
    head_at: seen,
    // its reviews or comments ran past one page: what's newest may be missing, so nothing is claimed about it
    truncated: (p.reviews?.length ?? 0) >= LINK_PR_PAGE || (p.comments?.length ?? 0) >= LINK_PR_PAGE,
    forge_reviews: (p.reviews ?? []).filter((r) => human(r) && r?.commit?.oid === head).map((r) => ({ state: r.state ?? null, at: r.submittedAt ?? null })),
    last_comment_at: (() => { const t = Math.max(0, ...times(p.comments, 'createdAt'), ...times(p.reviews, 'submittedAt')); return t ? new Date(t).toISOString() : null; })(),
  };
};
export async function fetchLinkPrs(end) {
  const repos = linkPrRepos();
  let state = {};
  try { state = readJson(LINK_PRS_FILE); } catch {}
  if (state === null || typeof state !== 'object' || Array.isArray(state)) state = {};
  const skipped = [];
  const queue = repos.filter(([id]) => { const e = ownEntry(state, id); return !(e && !e.failing_since && Date.now() - Date.parse(e.at) < LINK_PRS_REUSE_MS); });
  const one = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [id, spec] = next;
      if (Date.now() >= end) { skipped.push(id); continue; }
      const r = await runProbe({ cmd: 'gh', args: ['pr', 'list', '-R', spec, '--state', 'open', '--limit', '100', '--json', 'number,title,url,headRefName,headRefOid,isCrossRepository,isDraft,createdAt,updatedAt,reviews,comments'], cwd: mainRoot, env: { ...process.env, GH_PROMPT_DISABLED: '1' }, stderr: true, judge: (code, text, err = '') => {
        const why = () => (String(err).split('\n').map((x) => x.trim()).find(Boolean) ?? (code == null ? 'gh did not run or timed out' : `gh exited ${code}`)).slice(0, 300);
        if (code !== 0) return { error: why() };
        try { const list = JSON.parse(text); return Array.isArray(list) ? { list } : { error: 'gh printed no PR list' }; } catch { return { error: 'gh printed no PR list' }; }
      } }, end);
      if (r === 'budget') { skipped.push(id); continue; }
      const prev = ownEntry(state, id);
      if (r.error) { state[id] = { ...(prev ?? {}), failing_since: prev?.failing_since ?? nowIso(), failed_at: nowIso(), error: r.error }; continue; }
      const before = new Map((Array.isArray(prev?.prs) ? prev.prs : []).map((p) => [p?.number, p]));
      state[id] = { at: nowIso(), prs: r.list.filter((p) => p && !p.isDraft && !(p.isCrossRepository !== true && FLEET_BRANCH.test(p.headRefName ?? ''))).map((p) => trimLinkPr(p, before.get(p.number))) };
    }
  };
  if (queue.length) await Promise.all(Array.from({ length: Math.min(PROBE_AT_ONCE, queue.length) }, one));
  for (const id of Object.keys(state)) if (!repos.some(([r]) => r === id)) delete state[id];
  if (repos.length || fs.existsSync(LINK_PRS_FILE)) writeJson(LINK_PRS_FILE, state);
  return skipped;
}
