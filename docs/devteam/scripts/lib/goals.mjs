/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CHORES } from './state.mjs';
import { CI_RULE_SCOPES } from './pr-checks.mjs';
import { CRED_WORDS } from './ask.mjs';
import { DAY } from './base.mjs';
import { GOAL_CHANGE_FIELDS } from './log-sync.mjs';
import { IMPACT_WORDS } from './log-sync.mjs';
import { LINE_MAX } from './log.mjs';
import { LINK_KINDS } from './links.mjs';
import { OWNER_WORDS_MAX } from './log-sync.mjs';
import { SCHEMA } from './state.mjs';
import { SETTINGS_DEFAULTS } from './settings-defaults.mjs';
import { UPKEEP_NEVER_PAUSED } from './log.mjs';
import { activeTickets } from './graph.mjs';
import { ancestorOf } from './base.mjs';
import { appendLog } from './log-sync.mjs';
import { appendWords } from './log-sync.mjs';
import { applyGoalOrder } from './log-sync.mjs';
import { archivableArtifacts } from './artifact-notes.mjs';
import { archiveRecords } from './artifact-notes.mjs';
import { asList } from './state.mjs';
import { authorise } from './questions.mjs';
import { byTime } from './log-sync.mjs';
import { calls } from './log-sync.mjs';
import { canonical } from './settings.mjs';
import { capOf } from './holds.mjs';
import { causeNow } from './orient.mjs';
import { chatAnswer } from './answers.mjs';
import { choreIdle } from './state.mjs';
import { choreMoves } from './next-moves.mjs';
import { citing } from './questions.mjs';
import { command } from './state.mjs';
import { commitDateOf } from './base.mjs';
import { commonDir } from './state.mjs';
import { correctionOf } from './log-sync.mjs';
import { coverage } from './graph.mjs';
import { covered } from './observe.mjs';
import { dateOnly } from './base.mjs';
import { detachedWorktree } from './pr-checks.mjs';
import { die } from './base.mjs';
import { doneElsewhereSha } from './graph.mjs';
import { dropLogCache } from './log-sync.mjs';
import { droppedPaths } from './sessions.mjs';
import { droppedWords } from './sessions.mjs';
import { escapeRe } from './box-pins.mjs';
import { execFileSync } from 'node:child_process';
import { features } from './graph.mjs';
import { fetchLinkMain } from './log-sync.mjs';
import { fetchPastHalfMade } from './pr-checks.mjs';
import { filesFlag } from './hub/operator.mjs';
import { findCycle } from './graph.mjs';
import { firstLine } from './reviews.mjs';
import { flagNum } from './state.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { gateEnv } from './check-ticket.mjs';
import { git } from './base.mjs';
import { gitOrDie } from './base.mjs';
import { gitReadCache } from './base.mjs';
import { gitRun } from './reviews.mjs';
import { goalArg } from './holds.mjs';
import { goalChangeProblem } from './log-sync.mjs';
import { goalImpact } from './log-sync.mjs';
import { goalMode } from './holds.mjs';
import { goalOrderApproved } from './log-sync.mjs';
import { goalOrderRefusal } from './log-sync.mjs';
import { hasPathAt } from './repos.mjs';
import { holdCause } from './holds.mjs';
import { holdRefusal } from './log.mjs';
import { holdView } from './holds.mjs';
import { holdWords } from './holds.mjs';
import { hostNet } from './host.mjs';
import { hours } from './base.mjs';
import { impactOf } from './log-sync.mjs';
import { isActive } from './graph.mjs';
import { isObj } from './canvas-command.mjs';
import { isRecordKeeping } from './chore-idle.mjs';
import { isUpkeep } from './holds.mjs';
import { isoOf } from './next-moves.mjs';
import { json } from './base.mjs';
import { jsonFlag } from './decide.mjs';
import { landedAt } from './graph.mjs';
import { landedSha } from './graph.mjs';
import { levels } from './graph.mjs';
import { linesOfWriter } from './graph.mjs';
import { listFlag } from './state.mjs';
import { loadSettings } from './settings.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { logWriter } from './log.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { mainSha } from './log.mjs';
import { median } from './base.mjs';
import { memo } from './graph.mjs';
import { mergeShaFor } from './repos.mjs';
import { mergedAt } from './repos.mjs';
import { moveFlag } from './next-moves.mjs';
import { nextMoveOf } from './next-moves.mjs';
import { nowIso } from './base.mjs';
import { nudgeSupervisor } from './sessions.mjs';
import { out } from './base.mjs';
import { ownEntry } from './canvas-command.mjs';
import { ownerChannel } from './log.mjs';
import { ownerWriter } from './log.mjs';
import { pastHalfMade } from './check-ticket.mjs';
import { planners } from './panes.mjs';
import { plural } from './questions.mjs';
import { positional } from './state.mjs';
import { projectFileText } from './repos.mjs';
import { projectInRepo } from './state.mjs';
import { projectRel } from './state.mjs';
import { questionView } from './log-sync.mjs';
import { questions } from './log-sync.mjs';
import { quoteData } from './links.mjs';
import { readJson } from './base.mjs';
import { readLog } from './log-sync.mjs';
import { readText } from './base.mjs';
import { readsAtOneSha } from './base.mjs';
import { realPath } from './state.mjs';
import { recurringChores } from './chores.mjs';
import { recurringFailures } from './chores.mjs';
import { redactUrl } from './links.mjs';
import { repo } from './repos.mjs';
import { repoReadable } from './repos.mjs';
import { repoRoot } from './state.mjs';
import { resolveCommit } from './log-sync.mjs';
import { resolveQuestionThreads } from './answers.mjs';
import { restartCommands } from './holds.mjs';
import { runDir } from './state.mjs';
import { runPath } from './state.mjs';
import { sameAnswer } from './questions.mjs';
import { seedWorktree } from './check-ticket.mjs';
import { sendParkRulings } from './holds.mjs';
import { sessionGoals } from './holds.mjs';
import { setMainRefCache } from './log.mjs';
import { setupMarker } from './check-ticket.mjs';
import { slug } from './base.mjs';
import { spawnSync } from 'node:child_process';
import { strategyRel } from './state.mjs';
import { strategyState } from './pr-checks.mjs';
import { supervisorOnly } from './log.mjs';
import { threadMoves } from './next-moves.mjs';
import { threadViews } from './threads.mjs';
import { tickets } from './graph.mjs';
import { turnAnswer } from './answers.mjs';
import { upkeepOrVirtual } from './holds.mjs';
import { warn } from './base.mjs';
import { weight } from './graph.mjs';
import { withLock } from './log.mjs';
import { wordsLines } from './log-sync.mjs';
import { wordsStdin } from './base.mjs';
import { wordsTooLong } from './log-sync.mjs';
import { worktreeRecords } from './fleet.mjs';
import { writeHold } from './holds.mjs';
import { writeJson } from './base.mjs';
import { writerClass } from './log.mjs';
/* imports end */
// How the fleet reads a goal's measure (planning.md §1): repo, a command the kit runs on main;
// prod, a read-only command against production; owner, a yes/no question the owner answers. An
// owner measure is a yes: target 1, unit attested, up, from 0.
export const MEASURE_SOURCES = ['repo', 'prod', 'owner'];
export const measureOf = (g) => (g?.measure?.source === 'owner' ? { target: 1, unit: 'attested', direction: 'up', ...g.measure } : g?.measure ?? {});
export const shaOnMain = new Map();
export const isOnMain = (sha) => {
  if (!shaOnMain.has(sha)) shaOnMain.set(sha, !!mainRef() && /^[0-9a-f]{7,40}$/.test(sha) && ancestorOf(sha, mainSha(), mainRoot) === true);
  return shaOnMain.get(sha);
};
// Why question q does not let the supervisor record goal goalId's owner reading (null when it does):
// a goal-met question about that goal, answered by the owner with its recommendation, before the
// reading was written (at), so a line that cites a question ahead of its answer never counts.
export function goalMetProblem(q, goalId, qid, at = null) {
  const v = q?.type === 'question' ? questionView(q) : null;
  if (!v) return `${qid} is not a question`;
  if (v.class !== 'goal-met') return `${v.id} was asked in class ${v.class ?? '(none)'}, not goal-met`;
  if (v.goal !== goalId) return `${v.id} is about ${v.goal ?? 'no goal'}, not ${goalId} (ask with --goal ${goalId})`;
  if (v.status !== 'answered') return `${v.id} is not answered by the owner (${v.status})`;
  if (!v.matched) return `${v.id} was answered "${v.answer}", not its recommendation${v.recommendation ? ` ("${v.recommendation}")` : ''}`;
  if (at && at < v.answered_at) return `the reading was written before ${v.id} was answered`;
  // asked of the goal as it was (planning.md §1): a yes to an earlier measure is not a yes to this one
  if (v.met && logGet(goalId)?.status !== 'met' && v.met.basis !== goalMetBasis(logGet(goalId))) return `${v.id} was asked before ${goalId}'s title, measure or milestones changed`;
  return null;
}
// What a goal-met question is asked about, so the owner's yes applies only to the goal as it was
// asked: its title, outcome, measure, preconditions (which milestones number) and milestones.
// Status is checked when the answer comes (still ready).
export const goalMetBasis = (g) => crypto.createHash('sha256').update(canonical(Object.fromEntries(['title', 'outcome', 'measure', 'preconditions', 'milestones'].map((k) => [k, g?.[k] ?? null])))).digest('hex').slice(0, 16);
// The answers a goal-met question offers; the kit writes them, and the owner's yes is the first.
export const GOAL_MET_CHOICES = Object.assign([{ label: 'Yes', detail: 'It is met: mark the goal met, and its work stops.' }, { label: 'No', detail: 'Not yet: the goal keeps running.' }], {
  // With work the goal would leave open (metGoalLeftovers, kit-578) the Yes says so in plain words,
  // no ids (R2). leftParts(counts) is the counts in words, in a fixed order ("2 tickets", "a planner",
  // "1 question"; a zero count left out); leftover(counts) is the Yes detail; isLeftover(detail) is
  // true only for a detail leftover() itself writes for some counts (goalMetPlan). The array's items
  // are the choices as before: canonical, spread and JSON see only those.
  leftParts: ({ tickets = 0, planners = 0, questions = 0 }) => [tickets ? plural(tickets, 'ticket') : null, planners ? (planners === 1 ? 'a planner' : plural(planners, 'planner')) : null, questions ? plural(questions, 'question') : null].filter(Boolean),
  leftover: (counts) => {
    const parts = GOAL_MET_CHOICES.leftParts(counts);
    const n = (counts.tickets ?? 0) + (counts.planners ?? 0) + (counts.questions ?? 0);
    return `It is met: mark the goal met. ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]} ${n === 1 ? 'is' : 'are'} still open; I'll finish or drop ${n === 1 ? 'it' : 'each'}.`;
  },
  isLeftover: (detail) => {
    const m = /^It is met: mark the goal met\. (.+) (?:is|are) still open; I'll finish or drop (?:it|each)\.$/.exec(String(detail ?? ''));
    if (!m) return false;
    const counts = {};
    for (const p of m[1].split(/, | and /)) {
      const x = /^([1-9]\d*|a) (ticket|planner|question)s?$/.exec(p);
      if (!x || `${x[2]}s` in counts) return false;
      counts[`${x[2]}s`] = x[1] === 'a' ? 1 : Number(x[1]);
    }
    // what the kit would write for those counts, byte for byte: wrong order, plural or verb is not it
    return GOAL_MET_CHOICES.leftover(counts) === detail;
  },
});
// A goal-met question that lists owed hand checks (kit-1363) offers a third: a check failed, a not-met answer
export const GOAL_MET_CHECK_CHOICES = [...GOAL_MET_CHOICES, { label: 'A hand check failed', detail: 'Say which, and what you saw, in your note: the goal keeps running and the supervisor fixes it.' }];
// A ready goal whose latest reading that counts (goalReadings) reaches its target, with its
// milestones all reached or only the last left (or none): the reading, else null.
export function goalAtTarget(g) {
  if (g?.type !== 'goal' || g.status !== 'ready' || g.kind === 'upkeep') return null;
  const m = measureOf(g);
  if (!MEASURE_SOURCES.includes(m.source) || typeof m.target !== 'number') return null;
  const last = goalReadings(g.id).pop();
  const v = last?.measure?.value;
  if (typeof v !== 'number' || !reached(g, m.target, v)) return null;
  const ms = (g.milestones ?? []).filter((x) => typeof x?.target === 'number');
  const left = ms.findIndex((x) => !reached(g, x.target, v));
  return left < 0 || left === ms.length - 1 ? last : null;
}
// The words of a goal-met question, the kit's own: an owner goal's is its measure.question; a repo
// or prod goal's says the reading and the target.
export function goalMetWording(g, reading) {
  const m = measureOf(g);
  if (m.source === 'owner') return m.question;
  const u = m.unit ? ` ${m.unit}` : '';
  return `Is "${g.title}" met? ${m.description ?? 'Its measure'} reads ${reading.value}${u}, and its target is ${m.target}${u}.`;
}
// What the owner's answer to goal-met question v does (answer): it sets the goal met only when it
// is yes (the recommendation), the goal is still running and as it was asked (met.basis), and the
// question is in the kit's words and choices for it, so a hand-written question can't stand in for
// one. A repo or prod goal's check runs again here, before anything is written (runMeasureCheck
// dies on a failed check, and the owner can answer again); the new reading decides. why says what
// happened when it sets nothing (null for a no).
export function goalMetPlan(v, answer) {
  if (!v.met) return { why: `${v.id} was asked before goal-met questions carried the goal they are about, so it sets nothing: the supervisor asks again, or the owner marks it met on its card` };
  if (!sameAnswer(answer, GOAL_MET_CHOICES[0].label)) return { why: null };
  const g = logGet(v.goal ?? '');
  if (g?.type !== 'goal') return { why: `${v.id} is about ${v.goal ?? 'no goal'}, which is not a goal; nothing changes` };
  if (g.status !== 'ready') return { why: `${g.id} is ${g.status ?? 'draft'}, not running; nothing changes` };
  if (goalMetBasis(g) !== v.met.basis) return { why: `${g.id}'s title, measure or milestones changed after ${v.id} was asked, so this yes doesn't mark it met: the supervisor asks again` };
  const m = measureOf(g);
  // the kit's Yes that names what the goal leaves open (kit-578) reads as the kit's own Yes here
  const asked = Array.isArray(v.choices) && GOAL_MET_CHOICES.isLeftover(v.choices[0]?.detail) ? [{ ...v.choices[0], detail: GOAL_MET_CHOICES[0].detail }, ...v.choices.slice(1)] : v.choices;
  const ours = String(v.recommendation).trim().toLowerCase() === 'yes' && [GOAL_MET_CHOICES, GOAL_MET_CHECK_CHOICES].some((c) => canonical(asked) === canonical(c)) && (m.source === 'owner' ? !v.met.reading : !!v.met.reading) && v.question === goalMetWording(g, v.met.reading);
  if (!ours) return { why: `${v.id} is not the kit's goal-met question for ${g.id}, so it sets nothing` };
  if (m.source === 'owner') return { g, m, r: null };
  const r = runMeasureCheck(g, { question: v.id });
  // the check can take minutes: the goal and the question must still be as they were when it started
  dropLogCache();
  const now = logGet(g.id);
  if (now?.status !== 'ready' || goalMetBasis(now) !== v.met.basis) die(`${g.id} changed while its check ran; nothing was answered: read ${v.id} again`);
  if (questionView(logGet(v.id)).status !== 'open') die(`${v.id} is no longer open (it changed while ${g.id}'s check ran); nothing was written`);
  return { g: now, m: measureOf(now), r };
}
// A goal just turned met (goalMetApply, goal status met): the kit archives the Library items drawn
// for it itself, as the supervisor (kit-935, d-20261126-041538308: no question, no class). One
// kit-934 artifact line per item archivableArtifacts(goal, now) names, {archived: true, goal,
// reason: why}, under artifact archive's lock (an item archived by hand before gets the goal's line
// too). It leaves alone an item the owner set (the fold's rank rule would set the line aside) and
// one the log shows archived by a met turn before (a line with archived true and a goal, any goal:
// only this writes one, kit-934's commands write goal null), so a rerun or a later met turn of any
// goal it is drawn for never archives a restored item again, whatever the clocks say.
// artifact restore brings any item back; no file moves. The words for the caller's output, or ''
// when nothing was written.
export function archiveOnMet(goalId, why) {
  dropLogCache();
  const g = logGet(goalId);
  if (g?.type !== 'goal' || g.status !== 'met') return '';
  const list = archivableArtifacts(goalId).map((a) => a.slug);
  if (!list.length) return '';
  fs.mkdirSync(runDir, { recursive: true });
  const done = withLock(runPath('artifact-archive'), () => {
    dropLogCache();
    const rec = archiveRecords();
    const before = new Set(readLog().lines.filter((l) => l.type === 'artifact' && l.archived === true && typeof l.goal === 'string' &&['supervisor', 'owner'].includes(l.by) && typeof l.id === 'string').map((l) => l.id.slice('artifact:'.length)));
    const wrote = [];
    for (const slug of list) {
      const cur = rec.get(slug);
      if (cur?.by === 'owner' || before.has(slug)) continue;
      appendLog({ type: 'artifact', ...(cur ? { op: 'set' } : {}), id: `artifact:${slug}`, archived: true, goal: goalId, reason: why }, 'supervisor');
      wrote.push(slug);
    }
    return wrote;
  });
  return done.length ? `archived ${plural(done.length, 'Library item')} drawn for it: ${done.join(', ')} (artifact restore <slug> brings one back)` : '';
}
export function goalMetApply(v, plan, by, chan) {
  if (!plan.g) return plan.why;
  const { g, m, r } = plan;
  const unit = m.unit;
  // the reading is the supervisor's, as goal reading writes it: the check's number, or the owner's yes
  if (r) appendLog({ type: 'observation', source: m.source, subject: g.id, kind: 'reading', detail: m.source === 'repo' ? `reading ${r.value}${unit ? ` ${unit}` : ''} on ${r.on} at ${r.sha.slice(0, 12)}, read again for ${v.id}` : `reading ${r.value}${unit ? ` ${unit}` : ''} from ${m.check}, read again for ${v.id}: ${r.out.slice(-300)}`, measure: { value: r.value, unit }, ...(r.sha ? { sha: r.sha } : {}), refs: [g.id, v.id] }, 'supervisor');
  else appendLog({ type: 'observation', source: 'owner', subject: g.id, kind: 'reading', detail: `the owner said yes to ${v.id}`, measure: { value: 1, unit }, approved: v.id, refs: [g.id, v.id] }, 'supervisor');
  if (r && !reached(g, m.target, r.value)) return `${g.id} keeps running: its check reads ${r.value}${unit ? ` ${unit}` : ''} now${r.sha ? ` (${r.on} at ${r.sha.slice(0, 12)})` : ''}, not its target ${m.target}`;
  appendLog({ type: 'goal', op: 'set', id: g.id, status: 'met', decision: { verdict: 'met', question: v.id }, ...chan }, by);
  const archived = archiveOnMet(g.id, `${g.id} is met (the owner's Yes to ${v.id})`);
  return `${g.id} is met${r ? ` (its check reads ${r.value}${unit ? ` ${unit}` : ''}${r.sha ? ` on ${r.on} at ${r.sha.slice(0, 12)}` : ''})` : ''}${archived ? `; ${archived}` : ''}`;
}
// A goal's owed hand checks (kit-1363, supervisor.md §6): its supervisor-written hand-check
// observations, oldest first, minus those a supervisor's hand-check-dropped names; and the listing
// the goal-met question carries for them, the one text goal hand-check's size cap measures. With
// extra ({ what, steps }), a check not yet recorded is listed last, under an id of a real one's length.
export function handChecksOwed(gid, extra = null) {
  const obs = logObjects('observation');
  const dropped = new Set(obs.filter((o) => o.kind === 'hand-check-dropped' && o.created_by === 'supervisor').flatMap((o) => o.refs ?? []));
  const checks = obs.filter((o) => o.kind === 'hand-check' && o.subject === gid && o.created_by === 'supervisor' && !dropped.has(o.id)).sort(byTime).map((o) => {
    const d = String(o.detail ?? ''), i = d.indexOf('\n\nSteps: ');
    return { id: o.id, what: i < 0 ? d : d.slice(0, i), steps: i < 0 ? '' : d.slice(i + 9), at: o.created_at };
  });
  const all = extra ? [...checks, { id: 'o-00000000-000000000-supervisor', ...extra }] : checks;
  const n = all.length;
  const head = `Before you answer, do ${n === 1 ? 'this hand check' : `these ${n} hand checks`}. Your Yes says ${n === 1 ? 'it' : 'each'} passed; if one doesn't, answer "A hand check failed" and say which and what you saw.`;
  return { checks, listing: n ? [head, ...all.map((c, j) => `${j + 1}. ${c.what} (${c.id}). Steps: ${String(c.steps).split(/\r?\n/).map((x) => x.trim()).filter(Boolean).join('; ')}`)].join('\n') : '' };
}
// How a goal-met reading reads in the question's context: the value, when, and where it came from.
export function goalMetReadingWords(g, r) {
  const m = measureOf(g);
  const when = `${r.at.slice(0, 10)} at ${r.at.slice(11, 16)} UTC`;
  const where = m.source === 'repo' ? `on ${m.link && m.link !== 'home' ? `${m.link}'s ` : ''}main at ${String(r.sha ?? '').slice(0, 12)}` : 'from its production check';
  return `The latest reading is ${r.value}${m.unit ? ` ${m.unit}` : ''}, taken ${when} ${where}. If you say yes, the kit reads it again ${m.source === 'repo' ? 'on main' : 'from production'} and marks the goal met only if it still reaches ${m.target}.`;
}
// The registry is complete (planning.md §7), the precondition the Baseline carries: its count half
// is components check --count, with the gates; its other half is the owner's yes to a
// registry-attest question about the goal, which goal-readiness waits for. Only the owner's own
// answer counts (registry-attest is owner_only, so never a default; chat counts), and only yes.
// The goal carries it as a field, registry_precondition: the number of its precondition that is
// "the registry is complete", set by goal add|set --registry-precondition n (none clears it). The
// check is keyed to that field, never to a precondition's wording.
export function registryPreconditionFlag() {
  const v = flagStr('registry-precondition');
  if (v === undefined) return undefined;
  if (v === 'none') return null;
  if (!/^[1-9]\d*$/.test(v)) die('--registry-precondition is the number of the goal\'s "registry is complete" precondition (1-based), or none');
  return Number(v);
}
export function registryPreconditionCheck(name, g) {
  const n = g.registry_precondition;
  if (n === undefined || n === null) return;
  const count = (g.preconditions ?? []).length;
  if (n > count) die(`--registry-precondition ${n}: ${name} has ${count} precondition${count === 1 ? '' : 's'}; it numbers the one that is "the registry is complete"`);
}
// A goal with no registry_precondition whose precondition reads as the registry being complete
// ("registry" and "complete" in the one precondition, any case): a definition gap, so leaving the
// field unset (or clearing it) can't skip the attestation. The kit has no Baseline marker beyond the
// field itself, so the wording is the only other sign. It only raises the gap; it never satisfies
// the attestation, which stays keyed to the field.
export function registryWording(g) {
  if (g.registry_precondition != null) return null;
  const i = (g.preconditions ?? []).findIndex((t) => /registry/i.test(t) && /complete/i.test(t));
  return i < 0 ? null : { n: i + 1, text: g.preconditions[i] };
}
// The attestation's state for a goal with a registry_precondition (the dashboard card, the approval
// question): its latest registry-attest question, and the owner's answer once there is one.
export function registryAttestView(g) {
  const n = g.registry_precondition;
  if (n == null) return undefined;
  const last = questions().filter((q) => q.class === 'registry-attest' && q.goal === g.id).sort((a, b) => (a.asked_at < b.asked_at ? -1 : 1)).pop();
  if (!last) return { precondition: n, status: 'not asked', question: null, answer: null };
  return { precondition: n, status: last.status === 'open' ? 'open' : 'answered', question: last.id, answer: last.status === 'open' ? null : last.answer ?? null };
}
export function registryAttestText(g) {
  const v = registryAttestView(g);
  if (!v) return '';
  const text = (g.preconditions ?? [])[v.precondition - 1];
  return `Registry attestation: precondition ${v.precondition}${text ? ` ("${text}")` : ''}, ${v.status}${v.question ? ` (${v.question}${v.answer ? `: "${v.answer}"` : ''})` : ''}; goal-readiness waits for the owner's yes.`;
}
// A goal-readiness act or decision is about one goal, named by its id (planning.md §7).
export function readinessGoal(refs) {
  const g = refs.length === 1 ? logGet(refs[0]) : null;
  if (g?.type !== 'goal' || g.kind === 'upkeep') die(`goal-readiness names exactly one goal, an existing goal id: --refs <g-id>${refs.length ? ` (got ${refs.map((r) => JSON.stringify(r)).join(', ')})` : ''}`);
  return g;
}
export function registryAttestGap(goalId) {
  const qs = questions().filter((q) => q.class === 'registry-attest' && q.goal === goalId);
  if (qs.some((q) => q.status === 'answered' && q.matched && String(q.label ?? '').trim().toLowerCase() === 'yes')) return null;
  const last = qs.sort((a, b) => (a.asked_at < b.asked_at ? -1 : 1)).pop();
  if (!last) return 'none asked yet';
  if (last.status !== 'answered') return `${last.id} is not answered by the owner (${last.status})`;
  return `${last.id} was answered "${last.answer}", not yes`;
}
// The readings that count. Each must match how the goal is read, whoever wrote the line: a repo
// reading carries a commit on main, a prod one comes from prod, and an owner goal's only from the
// owner, or with an answered goal-met question, each question once. A goal with no source keeps the
// old rule (the supervisor's or the owner's) until a goal-change gives it one.
export function goalReadings(gid) {
  const all = logObjects('observation').filter((o) => o.kind === 'reading' && o.subject === gid && o.measure && ['supervisor', 'owner'].includes(o.created_by)).sort(byTime);
  const src = logGet(gid)?.measure?.source;
  if (!src) return all;
  const used = new Set();
  // a view: another repo's main only when this machine can read it (else its readings can't be checked)
  const link = logGet(gid)?.measure?.link ?? 'home';
  const onMain = link === 'home' ? isOnMain : (sha) => { if (!repoReadable(link)) return false; const R = repo(link); return !!R.mainRef() && /^[0-9a-f]{7,40}$/.test(sha) && ancestorOf(sha, R.mainRef(), R.root) === true; };
  return all.filter((o) => {
    if (src === 'repo') return o.source === 'repo' && typeof o.sha === 'string' && onMain(o.sha);
    if (src === 'prod') return o.source === 'prod';
    if (o.created_by === 'owner') { if (!o.approved) return true; if (used.has(o.approved)) return false; used.add(o.approved); return true; }
    if (!o.approved || used.has(o.approved) || o.measure.value !== 1 || goalMetProblem(logGet(o.approved), gid, o.approved, o.created_at)) return false;
    used.add(o.approved);
    return true;
  });
}
// The readings taken under the measure as it stands: from the latest goal set that changed what it
// reads (its source, check, question, unit or link) on. One taken before was of another measure, so
// it is no baseline; a change to the measure's wording, target or direction keeps them.
export const MEASURE_DEFINING = ['source', 'check', 'question', 'unit', 'link'];
export let bornMeasures = null;
export function currentReadings(gid) {
  const g = logGet(gid);
  const log = readLog();
  if (bornMeasures?.log !== log) bornMeasures = { log, m: new Map(log.lines.filter((l) => l.type === 'goal' && l.op === 'new').map((l) => [l.id, l.measure ?? {}])) };
  let prev = bornMeasures.m.get(gid) ?? {};
  let since = null;
  for (const u of g?.updates ?? []) {
    if (!u.measure) continue;
    if (MEASURE_DEFINING.some((k) => (u.measure[k] ?? null) !== (prev[k] ?? null))) since = u.at;
    prev = u.measure;
  }
  const all = goalReadings(gid);
  return since ? all.filter((r) => r.created_at >= since) : all;
}
export const goalFeatures = (gid) => [...features().values()].filter((f) => (f.goals ?? []).includes(gid)).map((f) => f.id);

// Run a repo or prod measure's check: repo on a throwaway checkout of main (so the number is main's,
// with its sha), prod from the main checkout (it reads production, read-only by the owner's word).
// The number is the last line of stdout.
// A repo measure runs on the main of the repo its link names (measure.link, default home).
// question: the open goal-met question an owner's yes is answering (answer, goal status met); when
// the check fails then, an owner-action-failed observation names it and the error's last lines,
// written before the error ends the command, so the supervisor's move (G4c) shows it.
export function runMeasureCheck(g, { question = null } = {}) {
  const m = measureOf(g);
  const fail = (msg) => {
    if (question) appendLog({ type: 'observation', source: 'supervisor', subject: g.id, kind: 'owner-action-failed', detail: `the owner's yes to ${question} didn't mark ${g.id} met: its measure's check failed, and ${question} stays open. The error's last lines, as data: ${quoteData(msg.split('\n').slice(-5).join('\n').slice(-500))}`, severity: 2, refs: [g.id, question] }, 'supervisor');
    die(msg);
  };
  let cwd = mainRoot;
  let sha = null;
  const R = repo(m.source === 'repo' ? m.link ?? 'home' : 'home'); // an act: fails fast on a missing checkout
  if (m.source === 'repo') {
    if (R.name === 'home') { fetchPastHalfMade(['fetch', '--quiet', 'origin']); setMainRefCache((undefined)); } else fetchLinkMain(R, 'refusing to read the measure on a stale main');
    sha = R.git(['rev-parse', `${R.mainRef() ?? die(`no main branch${R.name === 'home' ? '' : ` in ${R.name}`} to read the measure on`)}^{commit}`], R.root) ?? die('cannot resolve main');
    cwd = detachedWorktree(sha, 'reading', R);
  }
  // The check is the supervisor's command (it drafted the goal), and goal status met runs it from
  // the owner's terminal or the dashboard: it runs as the supervisor, never as the owner, so what it
  // writes is the supervisor's and owner commands refuse it.
  const env = { ...gateEnv(null, R), DEVTEAM_ROLE: 'supervisor' };
  for (const k of ['DEVTEAM_CHANNEL', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE']) delete env[k];
  const r = spawnSync('sh', ['-c', m.check], { cwd, env, encoding: 'utf8', timeout: 900000, maxBuffer: 16 * 1024 * 1024 });
  if (r.status !== 0) fail(`${g.id}'s check failed (${r.error?.message ?? `exit ${r.status}`}): ${(r.stderr ?? '').trim().slice(-400)}`);
  const last = (r.stdout ?? '').trim().split('\n').pop().trim();
  const value = Number(last);
  if (last === '' || !Number.isFinite(value)) fail(`${g.id}'s check printed "${last.slice(0, 80)}" last, not a number`);
  return { value, sha, out: (r.stdout ?? '').trim(), on: R.name === 'home' ? 'main' : `${R.name}'s main` };
}

// Mechanical readiness. Definition gaps block approval; coverage gaps are what planning closes.
export const NO_SOURCE = 'no source: how the fleet reads the measure (repo, prod or owner; planning.md §1)';
// What measure m (measureOf) lacks: goalCheck's, and ask's on a goal-change (goalChangeUnfit).
export function measureGaps(m) {
  const gaps = [];
  if (!m.description) gaps.push('no measure: how we will know');
  if (typeof m.target !== 'number') gaps.push('no numeric target');
  if (!m.unit) gaps.push('no unit');
  if (!m.direction) gaps.push('no direction (up or down)');
  if (!m.source) gaps.push(NO_SOURCE);
  else if (!MEASURE_SOURCES.includes(m.source)) gaps.push(`source "${m.source}" is not repo, prod or owner`);
  else if (m.source === 'owner' ? !m.question : !m.check) gaps.push(m.source === 'owner' ? 'no question: the yes/no the owner answers when it is met (measure.question)' : 'no check: the command whose last line is the number (measure.check)');
  if (m.link !== undefined && m.source !== 'repo') gaps.push('measure.link is for a repo measure: the repo whose main its check runs on');
  else if (m.link !== undefined && m.link !== 'home' && !LINK_KINDS[ownEntry(loadSettings().links, m.link)?.kind]?.hostsComponents) gaps.push(`measure.link "${m.link}" is not a repo link (devteam.mjs links)`);
  return gaps;
}
export function goalCheck(g) {
  const definition = [];
  const coverage = [];
  if (!g.outcome) definition.push('no outcome: what is true for users or the business when this is met');
  const m = measureOf(g);
  // A running goal keeps running while the supervisor asks the owner for its source (a goal-change).
  const draft = (g.status ?? 'draft') === 'draft';
  for (const x of measureGaps(m)) (x === NO_SOURCE && !draft ? coverage : definition).push(x);
  // A horizon is the owner's real deadline, when there is one; never required, never guessed. The
  // forecast says when, from the measured rate (planning.md §1).
  if (g.horizon && Number.isNaN(Date.parse(g.horizon))) definition.push(`horizon "${g.horizon}" is not a date`);
  if (!(g.non_goals ?? []).length) definition.push('no non-goals');
  if (!(g.preconditions ?? []).length) definition.push('no preconditions: what must be true for the outcome');
  if (typeof g.priority !== 'number') definition.push('no priority');
  const clash = logObjects('goal').filter((o) => o.id !== g.id && ['ready', 'draft'].includes(o.status ?? 'draft') && typeof g.priority === 'number' && o.priority === g.priority);
  if (clash.length) definition.push(`priority ${g.priority} is shared with ${clash.map((c) => c.id).join(', ')}`);
  if (m.source !== 'owner' && !currentReadings(g.id).length) definition.push(`no baseline reading (devteam.mjs goal reading <id> ${['repo', 'prod'].includes(m.source) ? '--run' : '--value v'})`);
  const unmarked = registryWording(g);
  if (unmarked) definition.push(`precondition ${unmarked.n} ("${unmarked.text}") reads as the registry being complete, and ${g.id} has no registry_precondition: goal set ${g.id} --registry-precondition ${unmarked.n} (goal-readiness then waits for the owner's registry-attest yes; planning.md §7)`);
  const approval = milestoneGaps(g);
  const feats = goalFeatures(g.id);
  const covered = new Set(feats.flatMap((f) => features().get(f).preconditions ?? []));
  const unplanned = (g.preconditions ?? []).map((text, i) => ({ n: i + 1, text })).filter((p) => !covered.has(`${g.id}#${p.n}`));
  // Planning rolls a milestone at a time: only the current milestone's preconditions need features;
  // a later milestone's wait for it (planning.md §1).
  const cur = approval.length ? null : currentMilestone(g);
  const later = cur ? new Set(g.milestones.slice(cur.n).flatMap((m) => m.preconditions)) : new Set();
  const designSlug = slug(g.title ?? g.id);
  if ((g.status ?? 'draft') === 'ready') {
    if (!projectFileText(`designs/${designSlug}.md`)) coverage.push(`no design at project/designs/${designSlug}.md`);
    if (!feats.length) coverage.push('no feature names this goal');
    for (const p of unplanned.filter((x) => !later.has(x.n))) coverage.push(`precondition ${p.n} ("${p.text}") has no feature (${g.id}#${p.n})${cur ? `; it is in milestone ${cur.n}, the current one` : ''}`);
  }
  return { definition, approval, coverage, features: feats, unplanned, later: [...later].sort((a, b) => a - b), current_milestone: cur?.n ?? null, design: `project/designs/${designSlug}.md` };
}

// What the design must give the goal before the owner approves it: its milestones (planning.md §1).
// base: where the measure starts, the first reading under it (null: unknown, so nothing is held to it).
export function milestoneGaps(g, base = currentReadings(g.id)[0]?.measure.value ?? (measureOf(g).source === 'owner' ? 0 : undefined)) {
  const ms = g.milestones ?? [];
  const pre = g.preconditions ?? [];
  if (!ms.length) return ['no milestones: the outcome in order, each a usable slice with a target on the measure, its preconditions and a size in tickets (goal set --milestones; one is fine for a goal one loop can meet)'];
  const gaps = [];
  const seen = new Map();
  const up = measureOf(g).direction !== 'down';
  let prevT = base;
  let prevBy = null;
  ms.forEach((m, i) => {
    const n = i + 1;
    if (!m.title) gaps.push(`milestone ${n} has no title`);
    if (typeof m.target !== 'number') gaps.push(`milestone ${n} has no numeric target`);
    else if (typeof prevT === 'number' && (up ? m.target <= prevT : m.target >= prevT)) gaps.push(`milestone ${n}'s target ${m.target} does not move the measure ${up ? 'up' : 'down'} from ${prevT}`);
    if (typeof m.target === 'number') prevT = m.target;
    if (!(m.preconditions ?? []).length) gaps.push(`milestone ${n} makes no precondition true`);
    for (const p of m.preconditions ?? []) {
      if (!Number.isInteger(p) || p < 1 || p > pre.length) gaps.push(`milestone ${n} names precondition ${p}, which the goal does not have`);
      else if (seen.has(p)) gaps.push(`precondition ${p} is in milestones ${seen.get(p)} and ${n}; each belongs to one`);
      else seen.set(p, n);
    }
    if (!(Number.isInteger(m.tickets) && m.tickets > 0)) gaps.push(`milestone ${n} has no size (tickets: a rough count of PRs)`);
    if (m.by != null) {
      const t = Date.parse(m.by);
      if (Number.isNaN(t)) gaps.push(`milestone ${n}'s date "${m.by}" is not a date`);
      else {
        if (prevBy !== null && t < prevBy) gaps.push(`milestone ${n} is due before milestone ${n - 1}`);
        if (g.horizon && t > Date.parse(g.horizon)) gaps.push(`milestone ${n} is due after the horizon`);
        prevBy = t;
      }
    }
  });
  pre.forEach((_, i) => { if (!seen.has(i + 1)) gaps.push(`precondition ${i + 1} is in no milestone`); });
  if (typeof measureOf(g).target === 'number' && ms[ms.length - 1].target !== measureOf(g).target) gaps.push(`the last milestone's target (${ms[ms.length - 1].target}) is not the goal's (${measureOf(g).target})`);
  return gaps;
}
export const reached = (g, target, value) => (measureOf(g).direction === 'down' ? value <= target : value >= target);
// The first milestone the latest reading has not reached; null once all are.
export function currentMilestone(g) {
  const last = goalReadings(g.id).pop()?.measure.value;
  const i = (g.milestones ?? []).findIndex((m) => typeof last !== 'number' || !reached(g, m.target, last));
  return i < 0 ? null : { n: i + 1, ...g.milestones[i] };
}

// The forecast the owner approves a goal against: per milestone, the work left (planned tickets'
// points, or the design's estimate where nothing is planned yet), the waves that takes at the
// current worker slots, and a date where the fleet has a measured rate (planning.md §1).
export let roadmapMemo = null;
export function setRoadmapMemo(v) { return (roadmapMemo = v); }
export const FORECAST_WIDTH = 8;
export function goalForecast(g, r = null) {
  const ms = g.milestones ?? [];
  if (!ms.length) return null;
  const all = [...tickets().values()].filter(isActive);
  const avgW = all.length ? all.reduce((a, t) => a + weight(t), 0) / all.length : 1;
  // one roadmap per process: every goal's view asks for its forecast, and the roadmap reads git
  r ??= (roadmapMemo ??= collectRoadmap());
  // with no cap, an unplanned milestone is forecast at FORECAST_WIDTH tickets at once; planned features use their own waves
  const slots = Math.max(1, Number.isFinite(capOf(loadSettings().max_active_tickets)) ? loadSettings().max_active_tickets : FORECAST_WIDTH);
  const cur = currentMilestone(g);
  const fs_ = features();
  let cumPts = 0;
  let cumWaves = 0;
  const rows = ms.map((m, i) => {
    const n = i + 1;
    const keys = new Set(m.preconditions.map((p) => `${g.id}#${p}`));
    const feats = [...fs_.values()].filter((f) => (f.goals ?? []).includes(g.id) && (f.preconditions ?? []).some((p) => keys.has(p))).map((f) => f.id);
    const planned = feats.reduce((a, f) => a + (r.features[f]?.points_left ?? 0), 0);
    const plannedTotal = feats.reduce((a, f) => a + (r.features[f]?.points_total ?? 0), 0);
    const status = !cur || n < cur.n ? 'met' : n === cur.n ? 'current' : 'later';
    const left = status === 'met' ? 0 : feats.length ? planned : Math.round(m.tickets * avgW);
    cumPts += left;
    cumWaves += status === 'met' ? 0 : feats.length ? Math.max(0, ...feats.map((f) => r.features[f]?.waves_left ?? 0)) : Math.ceil(m.tickets / slots);
    const eta = r.rate_points_per_day > 0 ? dateOnly(new Date(Date.now() + Math.max(cumPts / r.rate_points_per_day, r.median_cycle_days ? cumWaves * r.median_cycle_days : 0) * DAY).toISOString()) : null;
    const late = Boolean(m.by && eta && eta > dateOnly(new Date(Date.parse(m.by)).toISOString()));
    return { n, title: m.title, target: m.target, by: m.by ?? null, status, features: feats, estimate_tickets: m.tickets, planned_points: plannedTotal, points_left: left, waves_to_here: cumWaves, eta: status === 'met' ? 'met' : eta, late };
  });
  const lastEta = rows[rows.length - 1].eta;
  const pastHorizon = Boolean(g.horizon && lastEta && lastEta !== 'met' && lastEta > dateOnly(new Date(Date.parse(g.horizon)).toISOString()));
  return { milestones: rows, slots, rate_points_per_day: r.rate_points_per_day, median_cycle_days: r.median_cycle_days, eta: lastEta, past_horizon: pastHorizon };
}
export function forecastText(g, f) {
  if (!f) return '';
  const L = f.milestones.map((m) => `${m.n}. ${m.title}: ${m.target}${g.measure?.unit ? ` ${g.measure.unit}` : ''}${m.by ? ` by ${m.by}` : ''}; ${m.status === 'met' ? 'met' : `${m.features.length ? `${m.points_left} points left in ${m.features.join(', ')}` : `about ${m.estimate_tickets} tickets, unplanned`}; ${m.waves_to_here} waves to here at ${f.slots} slots${m.eta ? `; ETA ${m.eta}${m.late ? ' (after its date)' : ''}` : ''}`}`);
  const tail = f.rate_points_per_day > 0 ? `ETA ${f.eta}${f.past_horizon ? `, after the horizon ${g.horizon}` : ''}` : 'no measured rate yet, so no dates: sizes and waves only';
  return `Forecast (computed):\n${L.join('\n')}\n${tail}.`;
}
export function goalView(g) {
  const readings = goalReadings(g.id);
  // the track runs from the baseline under the measure as it stands (currentReadings)
  const current = currentReadings(g.id);
  const first = current[0];
  const last = current[current.length - 1];
  let track = null;
  if (current.length >= 2 && typeof g.measure?.target === 'number' && g.horizon) {
    // Expected value now, on the line from the baseline through each dated milestone to the horizon.
    const pts = [[Date.parse(first.created_at), first.measure.value], ...(g.milestones ?? []).filter((m) => m.by && !Number.isNaN(Date.parse(m.by)) && typeof m.target === 'number').map((m) => [Date.parse(m.by), m.target]), [Date.parse(g.horizon), g.measure.target]].sort((a, b) => a[0] - b[0]);
    const now = Date.now();
    let expected = pts[pts.length - 1][1];
    for (let i = 1; i < pts.length; i++) {
      if (now <= pts[i][0]) {
        const [t0, v0] = pts[i - 1];
        const [t1, v1] = pts[i];
        expected = t1 > t0 ? v0 + (v1 - v0) * Math.max(0, (now - t0) / (t1 - t0)) : v1;
        break;
      }
    }
    track = reached(g, expected, last.measure.value) ? 'on track' : 'behind';
  }
  // A parked or let-go goal stands still on purpose: it is neither on track nor behind.
  const mode = goalMode(g);
  const still = ['park', 'let-go'].includes(mode);
  const forecast = goalForecast(g);
  return { ...g, ...(g.measure ? { measure: measureOf(g) } : {}), status: g.status ?? 'draft', readings: readings.map((r) => ({ at: r.created_at, value: r.measure.value, source: r.source, ...(r.sha ? { sha: r.sha } : {}), ...(r.approved ? { approved: r.approved } : {}) })), track: still ? null : track, check: goalCheck(g), forecast: forecast && still ? { ...forecast, eta: null, past_horizon: false } : forecast, hold_view: holdView(g), registry_attest: registryAttestView(g), impact: goalImpact(g.id), at_target: atTargetView(g), next_move: nextMoveOf(`goal:${g.id}`) };
}
// A running goal at its target, as its card shows it: the reading, and the open goal-met question.
export function atTargetView(g) {
  const r = goalAtTarget(g);
  if (!r) return null;
  const q = questions().find((x) => x.class === 'goal-met' && x.goal === g.id && x.status === 'open');
  return { value: r.measure.value, at: r.created_at, source: r.source ?? null, ...(r.sha ? { sha: r.sha } : {}), question: q?.id ?? null };
}
export function cmdGoal() {
  const [sub, id] = positional;
  const writer = () => (flags.owner ? ownerWriter() : (supervisorOnly('goal'), { by: 'supervisor' }));
  const fields = () => ({
    title: flagStr('title'), outcome: flagStr('outcome'),
    measure: ['measure', 'target', 'unit', 'direction', 'source', 'check', 'question', 'link'].some((k) => flagStr(k) !== undefined)
      ? { ...(id ? logGet(id)?.measure : {}), ...(flagStr('measure') ? { description: flagStr('measure') } : {}), ...(flagStr('target') ? { target: Number(flagStr('target')) } : {}), ...(flagStr('unit') ? { unit: flagStr('unit') } : {}), ...(flagStr('direction') ? { direction: flagStr('direction') } : {}), ...(flagStr('source') ? { source: MEASURE_SOURCES.includes(flagStr('source')) ? flagStr('source') : die('--source is repo, prod or owner (planning.md §1)') } : {}), ...(flagStr('check') ? { check: flagStr('check') } : {}), ...(flagStr('question') ? { question: flagStr('question') } : {}), ...(flagStr('link') ? { link: flagStr('link') } : {}) }
      : undefined,
    // `none` clears it: a horizon is the owner's real deadline or nothing (planning.md §1)
    horizon: flagStr('horizon') === 'none' ? null : flagStr('horizon'),
    non_goals: flags['non-goals'] !== undefined ? listFlag('non-goals') : undefined,
    preconditions: flags.preconditions !== undefined ? listFlag('preconditions') : undefined,
    registry_precondition: registryPreconditionFlag(),
    priority: flagNum('priority'),
    milestones: jsonFlag('milestones'),
    plan_after: flags['plan-after'] !== undefined ? listFlag('plan-after').map((goal) => ({ goal, reason: flagStr('reason') ?? die('--plan-after needs --reason: why this goal\'s design waits on that one') })) : undefined,
  });
  // --from (kit-1084): the one log record this goal came from, checked before anything is written
  const fromFlag = () => {
    if (flags.from === undefined) return undefined;
    const v = flagStr('from')?.trim();
    if (!v) die('--from needs the id of the record it came from');
    if (!new RegExp(SCHEMA['x-id'].pattern).test(v)) die(`--from ${v} is not a log record id`);
    if (!logGet(v)) die(`--from ${v}: no record ${v} in the log`);
    return v;
  };
  if (sub === 'add') {
    const { by } = writer();
    const from = fromFlag();
    const f = fields();
    if (!f.title) die('goal add needs --title');
    registryPreconditionCheck(f.title, f);
    if (!from && writerClass(by) !== 'owner') die("no --from: where this goal came from is unknown; name the owner's turn, the relayed-ask record or the record it came from (--from <id>)");
    return out(appendLog({ type: 'goal', status: 'draft', ...f, from }, by).id);
  }
  if (sub === 'set') {
    if (flags.from !== undefined) die("--from goes on goal add: a goal's origin is on its first line");
    if (!id || logGet(id)?.type !== 'goal') die('usage: goal set <g-id> [--title …] [--outcome …] [--measure …] [--target n] [--unit u] [--direction up|down] [--source repo|prod|owner] [--check "cmd"] [--link <repo>] [--question "…"] [--horizon date] [--non-goals a b | \'["a","b"]\'] [--preconditions a b | \'["a","b"]\'] [--registry-precondition n|none] [--priority n] [--milestones \'[{"title","target","by","preconditions":[n],"tickets"}…]\'] [--plan-after <g-id>… --reason "…"] [--approved <qid>] [--owner]');
    const { by } = writer();
    const approved = flagStr('approved') ?? null;
    if (approved && by !== 'supervisor') die('the owner changes a goal directly; --approved is the supervisor applying an owner answer');
    if (by === 'supervisor' && (logGet(id).status ?? 'draft') !== 'draft' && !approved) die(`${id} is ${logGet(id).status}; only the owner changes it now (class goal-change): ask a goal-change question with --goal ${id} --change '<the change>' --recommendation "<the choice you recommend>", then goal set ${id} --approved <qid>`);
    if (approved) {
      // an earlier answer carried forward with --change is checked as such (its question recorded no change)
      const problem = goalChangeProblem(logGet(approved), id, approved, logGet(approved)?.type === 'question' && !questionView(logGet(approved)).change && flagStr('change') !== undefined ? { carried: true } : null);
      if (problem) die(`goal set --approved: ${problem}`);
      if (logObjects('goal').some((g) => g.updates.some((u) => u.approved === approved)) || calls().some((a) => a.approved_by === approved)) die(`${approved} already authorised a change; ask again for another`);
      // the answer authorises the change the question proposed, applied as is
      if (Object.values(fields()).some((x) => x !== undefined)) die('goal set --approved applies the change its question proposed; pass no other fields');
      const qv = questionView(logGet(approved));
      if (qv.change) {
        if (flagStr('change') !== undefined) die(`${approved} proposed its change; --change is only for carrying forward an earlier answer that didn't record one`);
        return out(`updated ${id} (${appendLog({ type: 'goal', op: 'set', id, ...qv.change, approved }, by).id})`);
      }
      // carrying forward an answer given before changes were recorded on the question
      const carried = jsonFlag('change') ?? die(`${approved} was asked before changes were recorded on goal-change questions: carry the owner's answer forward with --change '{…}', the change they chose ("${qv.answer}")`);
      const bad = Object.keys(carried).filter((k) => !GOAL_CHANGE_FIELDS.includes(k));
      if (!Object.keys(carried).length || bad.length) die(`--change sets goal fields (${GOAL_CHANGE_FIELDS.join(', ')})${bad.length ? `; not ${bad.join(', ')}` : ''}`);
      const line = appendLog({ type: 'goal', op: 'set', id, ...carried, approved, carried: true }, by);
      appendLog({ type: 'act', class: 'carry-answer', what: `applied your earlier answer to ${approved} ("${qv.answer}") to ${id}: set ${Object.keys(carried).join(', ')}`, refs: [id, approved], reversible: true }, 'supervisor');
      return out(`updated ${id} (${line.id}), carrying ${approved} forward`);
    }
    const f = fields();
    registryPreconditionCheck(id, { ...logGet(id), ...Object.fromEntries(Object.entries(f).filter(([, x]) => x !== undefined)) });
    appendLog({ type: 'goal', op: 'set', id, ...f }, by);
    return out(`updated ${id}`);
  }
  // The goal order in one step: the owner's ids, 1..n, the rest after in their own order (the
  // owner's terminal or the dashboard); or the supervisor applying an answered goal-change --order
  // question, exactly the order it proposed (goal order --approved <qid>).
  if (sub === 'order') {
    const ids = positional.slice(1);
    const approved = flagStr('approved') ?? null;
    if (flags.approved !== undefined && !approved) die('goal order --approved needs the question id: goal order [<g-id> …] --approved <qid>');
    if (approved && /\s/.test(approved)) die('goal order --approved takes one question id: name any goals before it (goal order [<g-id> …] --approved <qid>)');
    if (approved) return goalOrderApproved(approved, ids);
    if (process.env.DEVTEAM_ROLE) die(`goal order is the owner's (DEVTEAM_ROLE=${process.env.DEVTEAM_ROLE}): the supervisor asks one goal-change --order question, then goal order --approved <qid>`);
    const { by } = ownerWriter('the owner orders the goals; ask one goal-change --order question, then goal order --approved <qid>');
    if (!ids.length) die('usage: goal order <g-id> <g-id> … (the owner) | goal order [<g-id> …] --approved <qid> (the supervisor)');
    const why = goalOrderRefusal(ids, readLog().byType.get('goal') ?? []);
    if (why) die(`goal order: ${why}`);
    const said = applyGoalOrder(ids, by);
    nudgeSupervisor(`[devteam goal order from owner] the goals are in a new order: devteam.mjs goal list`);
    return out(said);
  }
  // The owner's decision on a goal, made on its design: approve (ready; planning starts), refine
  // (notes the planner must take into account; the supervisor reworks the design and asks again),
  // or let go (abandoned). It answers the open goal-approval question for the goal.
  if (sub === 'approve' || sub === 'decide') {
    // dropped files go with the owner's own verdict, on its question's answer line (kit-722)
    if (flags.files !== undefined && (flags['from-chat'] !== undefined || flags['from-turn'] !== undefined)) die("--files go with the owner's own answer: goal decide --from-chat or --from-turn records the owner's words, and the files would not be theirs");
    const said = flags['from-chat'] ? chatAnswer('goal decide') : null;
    const fromTurn = flags['from-turn'] !== undefined;
    // a goal is approved on its design, never on words said before it: the whole turn, newer than the question
    if (fromTurn && flags['from-chat'] !== undefined) die('goal decide: --from-turn or --from-chat, not both');
    if (fromTurn && ['said', 'at', 'seen-turn'].some((k) => flags[k] !== undefined)) die('goal decide --from-turn takes the whole turn: a goal is approved on its design, so --said, --at and --seen-turn aren\'t accepted there');
    const { by } = said || fromTurn ? ownerWriter(null, { heard: true }) : ownerWriter();
    const chat = said ? { channel: 'chat' } : fromTurn ? { channel: 'thread' } : {};
    const g = logGet(id);
    if (g?.type !== 'goal') die(`no goal ${id}`);
    const verdict = sub === 'approve' ? 'approve' : positional[2];
    if (!['approve', 'refine', 'let-go', 'restore'].includes(verdict)) die('usage: goal decide <g-id> approve|refine|let-go|restore [--notes "…"] [--files <json>] [--question q-…] [--from-chat --said "…" | --from-turn <u-id>]');
    if (flags.files !== undefined && verdict === 'restore') die('goal decide restore answers no question, so no line would hold the files');
    // the notes: --notes, or on stdin (--words-stdin, the dashboard's form, any length)
    if (flags['words-stdin'] !== undefined && flags.notes !== undefined) die('goal decide: --notes or --words-stdin, not both');
    const decideNotes = () => wordsStdin() ?? flagStr('notes');
    if (said && verdict === 'restore') die('goal decide restore is the owner\'s undo of a let go, not an answer to a question; it doesn\'t come from chat');
    if (fromTurn && verdict === 'restore') die("goal decide restore is the owner's undo of a let go, not an answer to a question; it doesn't come from a thread");
    // Restore undoes a let go: the goal gets back the status it had, parked, and its questions return.
    if (verdict === 'restore') {
      if (g.status !== 'abandoned') die(`${id} is ${g.status ?? 'draft'}, not let go; nothing to restore`);
      const born = readLog().lines.find((l) => l.id === id && l.op === 'new')?.status ?? 'draft';
      const statuses = [{ at: g.created_at, status: born }, ...g.updates.filter((u) => u.status !== undefined)];
      const lastGo = statuses.map((u) => u.status).lastIndexOf('abandoned');
      const prior = statuses.slice(0, lastGo).map((u) => u.status).filter((x) => x !== 'abandoned').pop() ?? 'draft';
      // the owner's notes are kept whole however long, as the other verdicts' are (wordsLines)
      const restoreNotes = decideNotes()?.trim() || undefined;
      if (restoreNotes && Buffer.byteLength(restoreNotes) > OWNER_WORDS_MAX) die(wordsTooLong(Buffer.byteLength(restoreNotes)));
      const restorePlan = wordsLines({ type: 'goal', op: 'set', id, status: prior, decision: { verdict: 'restore', notes: restoreNotes }, hold: { mode: 'park', reason: 'restored from let go' } }, by, 'decision.notes');
      if (!restorePlan) die(`${id}: the notes are too long to keep from here; nothing was saved. Shorten them, or give them on the dashboard or in your own terminal.`);
      appendWords(restorePlan, by);
      nudgeSupervisor(`[devteam goal restore ${id} from owner] it is back as ${prior}, parked; its questions are in the inbox again`);
      return out(`${id}: restored as ${prior}, parked (goal hold ${id} run --owner to run it)`);
    }
    if (verdict === 'let-go' && isUpkeep(g)) die(`Upkeep can't be let go: ${UPKEEP_NEVER_PAUSED}`);
    const notes = decideNotes()?.trim() || undefined;
    if (verdict === 'refine' && !notes) die('refine needs --notes: what the planner should change');
    const ask = flagStr('question') ? questions().find((q) => q.id === flagStr('question')) : questions().find((q) => q.kind === 'goal-approval' && q.goal === id && q.status === 'open');
    if (flagStr('question') && (!ask || ask.kind !== 'goal-approval' || ask.goal !== id)) die(`${flagStr('question')} is not a goal-approval question for ${id}`);
    if ((said || fromTurn) && ask?.status !== 'open') die(`goal decide --from-${said ? 'chat' : 'turn'} answers ${id}'s open goal-approval question, and there is none`);
    const turn = fromTurn ? turnAnswer('goal decide', ask) : null;
    if (flags.files !== undefined && ask?.status !== 'open') die(`goal decide --files: ${id} has no open goal-approval question, so no line would hold the files`);
    const files = filesFlag();
    if (verdict === 'approve') {
      const c = goalCheck(g);
      if (c.definition.length && !flags.force) die(`${id} is not fully defined:\n  - ${c.definition.join('\n  - ')}\n(--force to approve anyway)`);
      if (!ask && !flags.force) die(`${id} has no design up for approval: the supervisor writes and reviews the design first, then asks (ask --kind goal-approval --goal ${id}); --force to approve without one`);
    }
    const status = { approve: 'ready', refine: undefined, 'let-go': 'abandoned' }[verdict];
    const answerLine = ask?.status === 'open' ? { type: 'question', op: 'set', id: ask.id, answer: `${{ approve: 'Approve', refine: 'Refine', 'let-go': 'Let go' }[verdict]}${notes ? ` — ${notes}` : ''}`, ...chat, ...(said ? { said } : turn ? { said: turn.said, turn: turn.turn } : {}), files } : null;
    // the owner's notes are kept whole however long, on the goal and on the answer (wordsLines); both
    // are planned before either is written
    if (notes && Buffer.byteLength(notes) > OWNER_WORDS_MAX) die(wordsTooLong(Buffer.byteLength(notes)));
    const goalPlan = wordsLines({ type: 'goal', op: 'set', id, status, decision: { verdict, notes, question: ask?.id }, ...chat }, by, 'decision.notes');
    const answerPlan = answerLine ? wordsLines(answerLine, by, 'answer') : null;
    if (!goalPlan || (answerLine && !answerPlan)) die(files ? 'That has too many files, or files with names too long, to keep with one decision: attach fewer files (your notes are kept whatever their length).' : said || turn ? `${id} could not be decided from ${said ? 'chat' : 'a thread'}: the owner's words as said go on the answer's line whole, and one line holds at most ${LINE_MAX.toLocaleString('en-US')} bytes; nothing was saved. Ask the owner to decide on the dashboard or in their own terminal, where notes of any length are kept whole.` : `${id}: the notes are too long to keep from here; nothing was saved. Shorten them, or give them on the dashboard or in your own terminal.`);
    appendWords(goalPlan, by);
    if (answerPlan) appendWords(answerPlan, by);
    if (!said && !turn) nudgeSupervisor(`[devteam goal ${verdict} ${id} from owner] read it with: devteam.mjs goal show ${id}${verdict === 'let-go' ? `; its sessions park: goal park-sessions ${id}` : ''}${droppedWords(files)}`, droppedPaths(files));
    out(`${id}: ${verdict}${status ? ` (${status})` : ''}${verdict === 'let-go' ? '; its sessions park and its questions leave the inbox (goal decide restore undoes it)' : ''}`);
    // its answer resolves the question's thread, as answer's does (kit-720)
    if (ask?.status === 'open' && turn) resolveQuestionThreads(ask.id, null, 'supervisor', { turn: { id: turn.turn, thread: logGet(turn.turn)?.thread, said: turn.said } });
    else if (ask?.status === 'open' && !said) resolveQuestionThreads(ask.id, `${{ approve: 'Approve', refine: 'Refine', 'let-go': 'Let go' }[verdict]}${notes ? ` — ${notes}` : ''}`, by);
    return;
  }
  // The goal's toggle (planning.md §1, holds): run, drain or park. The owner sets any; the
  // supervisor drains a running goal (with a reason) and releases only its own drain.
  if (sub === 'hold') {
    const g = goalArg(id) ?? die('usage: goal hold <g-id|upkeep> run|drain|park [--reason "…"] [--for <cause>…] [--until <YYYY-MM-DD>] [--owner]');
    const mode = positional[2];
    if (!['run', 'drain', 'park'].includes(mode)) die('usage: goal hold <g-id|upkeep> run|drain|park [--reason "…"] [--for <cause>…] [--until <YYYY-MM-DD>] [--owner]');
    const by = flags.owner ? ownerWriter().by : (supervisorOnly('goal hold'), 'supervisor');
    if (isUpkeep(g) && mode !== 'run') die(`goal hold upkeep ${mode}: ${UPKEEP_NEVER_PAUSED}`);
    if (g.status === 'met') die(`${g.id} is met; there is no work to hold`);
    if (g.status === 'abandoned') die(`${g.id} is let go: goal decide ${g.id} restore brings it back, parked`);
    const why = holdRefusal({ mode }, g.hold ?? { mode: 'run' }, g.hold_by ?? null, by);
    if (why) die(`goal hold: ${why}`);
    const reason = flagStr('reason')?.trim();
    if (by === 'supervisor' && !reason) die('the supervisor says why: --reason "…"');
    // a drain names what it waits on (holdCause): the supervisor's is checked, the owner's written as given
    const causes = flags.for !== undefined ? [...new Set(listFlag('for').map((c) => String(c).trim()).filter(Boolean))] : [];
    // trimmed, as ticket hold reads it; a bare or blank --until is still a date given, for the shape rules
    const until = flagStr('until')?.trim() || null;
    const dated = flags.until !== undefined;
    if (dated && !causes.length && by === 'supervisor') die('--until goes with --for: name what the hold waits on');
    if ((causes.length || dated || flags.for !== undefined) && mode !== 'drain') die('--for goes with a drain');
    if (dated && until === null) die('--until needs a date (YYYY-MM-DD)');
    if (by === 'supervisor' && mode === 'drain' && !isUpkeep(g)) {
      const refusal = holdCause({ kind: 'goal', id: g.id, causes, until, whole: null });
      if (refusal) die(refusal);
    }
    const extra = { ...(causes.length ? { hold_for: causes } : {}), ...(causes.length || until !== null ? { hold_until: until } : {}) };
    const before = goalMode(g);
    const line = writeHold(g, { mode, ...(reason ? { reason: reason.slice(0, 300) } : {}) }, by, extra);
    dropLogCache();
    const name = isUpkeep(g) ? 'upkeep' : g.id;
    const now = goalArg(isUpkeep(g) ? 'upkeep' : g.id);
    if (by === 'supervisor') appendLog({ type: 'act', decision: citing(), class: 'goal-hold', what: `${mode === 'drain' ? 'drained' : 'released my drain on'} ${isUpkeep(g) ? 'Upkeep' : `"${g.title}"`}: ${reason}${causes.length ? ` (for ${causes.join(', ')})` : ''}`, refs: [now.id], reversible: true }, 'supervisor');
    out(`${isUpkeep(g) ? 'Upkeep' : g.id} is ${holdWords(mode)} (${line.id})`);
    if (mode === 'park') {
      if (by === 'supervisor') { const sent = sendParkRulings({ goal: now }); out(sent.length ? `told ${sent.join(', ')} to commit, push, write a handoff and park` : 'no running session of it to tell'); }
      else nudgeSupervisor(`[devteam goal park ${name} from owner] send its sessions the park ruling: goal park-sessions ${name}`);
    }
    if (['park', 'let-go'].includes(before) && mode !== 'park') {
      const rows = restartCommands((x) => sessionGoals(x.name).some((y) => y.id === now.id) || (isUpkeep(now) && !sessionGoals(x.name).length));
      if (rows.length) out(`restart its parked sessions, as the supervisor:\n${rows.map((x) => `  devteam.mjs ${x.cmd}`).join('\n')}`);
      if (by !== 'supervisor') nudgeSupervisor(`[devteam goal ${mode} ${name} from owner] ${rows.length ? `restart: ${rows.map((x) => x.cmd).join('; ')}` : 'nothing parked to restart'}`);
    } else if (by !== 'supervisor' && mode !== 'park') nudgeSupervisor(`[devteam goal ${mode} ${name} from owner] ${mode === 'drain' ? 'start nothing new for it; let what runs finish' : 'it runs again'}`);
    return;
  }
  if (sub === 'park-sessions') {
    supervisorOnly('goal park-sessions');
    const g = flags.all ? null : goalArg(id) ?? die('usage: goal park-sessions <g-id|upkeep> | --all  [--again]');
    const sent = sendParkRulings({ goal: g, again: !!flags.again });
    return out(sent.length ? `told ${sent.join(', ')} to commit, push, write a handoff and park` : 'every session it holds has been told (--again re-sends to those not yet parked)');
  }
  // goal hand-check (kit-1363, supervisor.md §6): a hand check is owed to the goal-met question,
  // never asked mid-goal: an observation on the goal, listed with its steps when that question is asked
  if (sub === 'hand-check') {
    // the supervisor's own record (its role set, as --from-chat needs): the owner does a check when the goal-met question lists it
    if (process.env.DEVTEAM_ROLE !== 'supervisor') die('goal hand-check: the supervisor records a hand check (DEVTEAM_ROLE=supervisor); you do it when the goal-met question lists it');
    supervisorOnly('goal hand-check');
    const g = logGet(id ?? '');
    if (g?.type !== 'goal' || isUpkeep(g) || ['met', 'abandoned'].includes(g.status)) die(`${id ?? 'goal hand-check <g-id>'}: a hand check is recorded against a running goal, one not met or let go`);
    if (flags.drop !== undefined) {
      const o = flagStr('drop');
      if (!handChecksOwed(id).checks.some((c) => c.id === o)) die(`${o ?? '--drop <o-id>'} is no owed check of ${id} (goal hand-check ${id} lists them)`);
      const reason = flagStr('reason')?.trim() || die('goal hand-check --drop needs --reason: why the check is no longer owed');
      return out(appendLog({ type: 'observation', source: 'supervisor', subject: id, kind: 'hand-check-dropped', detail: reason, refs: [o] }, 'supervisor').id);
    }
    if (flags.what === undefined && flags.steps === undefined) {
      const { checks } = handChecksOwed(id);
      return out(checks.length ? checks.map((c) => `${c.id}  ${c.what}\n  Steps: ${c.steps}`).join('\n') : `no hand checks owed on ${id}`);
    }
    const what = flagStr('what')?.trim(), steps = flagStr('steps')?.trim();
    if (!what || !steps) die('goal hand-check needs --what "<what to check>" and --steps "<the steps>"');
    if (/[\r\n]/.test(what)) die('--what is one line: say what to check on one line; the steps say how');
    if (Buffer.byteLength(what) > 120) die(`--what is at most 120 bytes (${Buffer.byteLength(what)}): say what to check; the steps say how`);
    if (Buffer.byteLength(steps) > 600) die(`--steps is at most 600 bytes (${Buffer.byteLength(steps)})`);
    if (CRED_WORDS.test(what) || CRED_WORDS.test(steps)) die('a login, secret or access grant is asked at once, as an owner-action (with --secrets for a secret), never owed');
    const open = questions().find((q) => q.class === 'goal-met' && q.goal === id && q.status === 'open');
    if (open) die(`${open.id} is open and won't list it: withdraw it, record the check, and ask again`);
    if (Buffer.byteLength(JSON.stringify(handChecksOwed(id, { what, steps }).listing)) > 2200) die("the goal-met question can't list them all: combine or drop one (goal hand-check <g-id> --drop <o-id> --reason r)");
    return out(appendLog({ type: 'observation', source: 'supervisor', subject: id, kind: 'hand-check', detail: `${what}\n\nSteps: ${steps}` }, 'supervisor').id);
  }
  if (sub === 'status') {
    const { by } = ownerWriter();
    const g = logGet(id);
    if (g?.type !== 'goal') die(`no goal ${id}`);
    const to = positional[2];
    if (!['draft', 'ready', 'met', 'abandoned'].includes(to)) die('status is draft, ready, met or abandoned');
    if (to === 'ready') die(`a goal becomes ready through its design: goal decide ${id} approve`);
    // Met means the measure says so: a repo goal's is read now, on main, and a prod goal's from
    // production; an owner goal's is the owner's yes. --force sets it anyway (the owner's call).
    const m = measureOf(g);
    if (to === 'met' && !flags.force && ['repo', 'prod'].includes(m.source) && m.check) {
      const r = runMeasureCheck(g, { question: questions().find((q) => q.class === 'goal-met' && q.goal === id && q.status === 'open')?.id ?? null });
      if (!reached(g, m.target, r.value)) die(`${id}'s check reads ${r.value}${r.sha ? ` on ${r.on} (${r.sha.slice(0, 12)})` : ' from production'}, not its target ${m.target}${ownerChannel() === 'dashboard' ? '; the goal keeps running' : '; --force to set it met anyway'}`);
    }
    if (to === 'met' && !flags.force && m.source === 'owner' && !goalReadings(id).some((x) => x.measure.value >= 1)) die(`${id} is met when the owner says so: answer its goal-met question, or record it with goal reading ${id} --value 1 --owner; --force to set it met anyway`);
    // marking it met answers its open goal-met question (Yes), as goal decide answers an approval
    const ask = to === 'met' ? questions().find((q) => q.class === 'goal-met' && q.goal === id && q.status === 'open') : null;
    const set = appendLog({ type: 'goal', op: 'set', id, status: to, ...(to === 'met' ? { decision: { verdict: 'met', ...(ask ? { question: ask.id } : {}) } } : {}) }, by);
    if (ask) appendLog({ type: 'question', op: 'set', id: ask.id, answer: GOAL_MET_CHOICES[0].label }, by);
    out(`${id} is ${to}${ask ? ` (and ${ask.id} is answered Yes)` : ''}`);
    if (ask) resolveQuestionThreads(ask.id, GOAL_MET_CHOICES[0].label, by);
    const archived = to === 'met' ? archiveOnMet(id, `${id} is met (goal status met, ${set.at}${ask ? `, answering ${ask.id}` : ''})`) : '';
    if (archived) out(archived);
    return;
  }
  if (sub === 'forecast') {
    const g = logGet(id)?.type === 'goal' ? logGet(id) : die('usage: goal forecast <g-id>');
    const f = goalForecast(g);
    if (flags.json) return json(f);
    return out(f ? forecastText(g, f) : `${id} has no milestones yet`);
  }
  // the read forms (show, and the list below) read at one sha; every form above writes, and reads live
  if (sub === 'show') return readsAtOneSha(() => { const g = goalArg(id) ?? die(`no goal ${id}`); return json(isUpkeep(g) ? { ...g, hold_view: holdView(g) } : goalView(g)); });
  // goal impact: the supervisor's judgment of how much a goal matters to the project, against
  // project/strategy.md. A constitutional decision (no rung, no --approved): the owner sees it on
  // the goal and corrects it with the value they give (correct <d-id> --impact n), which stands.
  if (sub === 'impact') {
    const usage = 'usage: goal impact <g-id> <1-4> --rationale "<why, citing the strategy>" [--confidence 0-1]   (4 the project depends on it, 3 moves a number the project watches, 2 worth having, 1 housekeeping)';
    supervisorOnly('goal impact');
    const g = logGet(id ?? '');
    const level = Number(positional[2]);
    if (g?.type !== 'goal' || isUpkeep(g) || !impactOf(level)) die(usage);
    if (['met', 'abandoned'].includes(g.status)) die(`${id} is ${g.status === 'met' ? 'met' : 'let go'}; its impact orders nothing now`);
    const rationale = flagStr('rationale')?.trim() || die(`goal impact needs --rationale: why, against the strategy (${strategyRel})`);
    const confidence = flagNum('confidence');
    if (confidence !== undefined && !(confidence >= 0 && confidence <= 1)) die('--confidence is a number from 0 to 1');
    const now = goalImpact(id);
    if (now?.by === 'owner') die(`the owner set ${id}'s impact to ${now.level} (${now.words}) when correcting ${now.decision}, and that stands. If you think it is wrong now, ask them; they change it with: correct ${now.decision} --impact <1-4> --reason "…"`);
    if (strategyState() !== 'written') warn(`${strategyRel} is ${strategyState() === 'missing' ? 'not on main yet' : 'still the template'}: an impact is judged against the strategy, so draft it and ask the owner to approve it (supervisor.md §1)`);
    const a = authorise('goal-impact', null, null, [id], 'goal impact');
    const line = appendLog({ type: 'decision', class: 'goal-impact', what: `${g.title}: ${IMPACT_WORDS[level]} (impact ${level} of 4)`, rationale, confidence, refs: [id], impact: level, reversible: true, rung: a.rung, ceiling: a.ceiling, authority: a.authority }, 'supervisor');
    return out(line.id);
  }
  if (sub === 'reading') {
    if (!id || logGet(id)?.type !== 'goal') die('usage: goal reading <g-id> --run | --approved <goal-met qid> | --value n [--source s] [--detail d]');
    const by = flags.owner ? ownerWriter().by : (supervisorOnly('goal reading'), 'supervisor');
    const g = logGet(id);
    const m = measureOf(g);
    const unit = m.unit;
    if (flags.run) {
      if (!['repo', 'prod'].includes(m.source) || !m.check) die(`${id} is read ${m.source ? `from ${m.source}` : 'by hand (no measure source)'}; --run runs a repo or prod measure's check`);
      const r = runMeasureCheck(g);
      appendLog({ type: 'observation', source: m.source, subject: id, kind: 'reading', detail: m.source === 'repo' ? `reading ${r.value}${unit ? ` ${unit}` : ''} on ${r.on} at ${r.sha.slice(0, 12)}` : `reading ${r.value}${unit ? ` ${unit}` : ''} from ${m.check}: ${r.out.slice(-300)}`, measure: { value: r.value, unit }, ...(r.sha ? { sha: r.sha } : {}), refs: [id] }, by);
      return out(`recorded ${r.value} for ${id}${r.sha ? ` (${r.on} at ${r.sha.slice(0, 12)})` : ''}`);
    }
    const approved = flagStr('approved');
    if (approved !== undefined) {
      if (m.source !== 'owner') die(`--approved records an owner goal's yes; ${id} is read ${m.source ? `from ${m.source}` : 'by hand'}`);
      const problem = goalMetProblem(logGet(approved), id, approved);
      if (problem) die(`${approved} does not attest ${id}: ${problem}`);
      if (goalReadings(id).some((x) => x.approved === approved)) die(`${approved} already recorded ${id}'s reading; one answer, one reading`);
      appendLog({ type: 'observation', source: 'owner', subject: id, kind: 'reading', detail: `the owner said yes to ${approved}`, measure: { value: 1, unit }, approved, refs: [id, approved] }, by);
      return out(`recorded 1 for ${id} (${approved})`);
    }
    if (['repo', 'prod'].includes(m.source)) die(`${id} is read from ${m.source}: the kit runs its check (goal reading ${id} --run), nobody types the number`);
    if (m.source === 'owner' && by !== 'owner') die(`${id} is the owner's yes: ask a goal-met question (ask --class goal-met --goal ${id} --recommendation yes); the owner's yes records the reading and marks it met`);
    const v = flagNum('value');
    if (v === undefined || Number.isNaN(v)) die('goal reading needs --value <number>');
    appendLog({ type: 'observation', source: flagStr('source') ?? by, subject: id, kind: 'reading', detail: flagStr('detail') ?? `reading ${v}${unit ? ` ${unit}` : ''}`, measure: { value: v, unit }, refs: [id] }, by);
    return out(`recorded ${v} for ${id}`);
  }
  if (sub === 'check') {
    const gs = (id ? [logGet(id)] : logObjects('goal')).filter((g) => g?.type === 'goal' && !['met', 'abandoned'].includes(g.status));
    let gaps = 0;
    for (const g of gs) {
      const c = goalCheck(g);
      const approvalGaps = (g.status ?? 'draft') === 'draft' || c.approval.length ? c.approval : [];
      gaps += c.definition.length + approvalGaps.length + c.coverage.length;
      out(`${g.id} [${g.status ?? 'draft'}] ${g.title}`);
      for (const d of c.definition) out(`  definition: ${d}`);
      for (const d of approvalGaps) out(`  milestones: ${d}`);
      for (const d of c.coverage) out(`  coverage: ${d}`);
      if (c.later.length) out(`  later milestones: precondition ${c.later.join(', ')} are planned once milestone ${c.current_milestone} is met`);
      if (!c.definition.length && !approvalGaps.length && !c.coverage.length) out('  ok');
    }
    if (gaps && flags.strict) process.exit(1);
    return;
  }
  return readsAtOneSha(goalList);
}
// goal [list] [--json]: every goal, in priority order (a read form: cmdGoal runs it at one sha)
export function goalList() {
  const gs = logObjects('goal').map(goalView).sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));
  if (flags.json) return json(gs);
  const u = holdView(upkeepOrVirtual());
  out(`upkeep [${u.state}${u.reason ? `: ${u.reason}` : ''}] Upkeep: chores, CI fixes, retros, kit syncs`);
  if (!gs.length) return out('no goals (the owner states them; planning.md §1)');
  for (const g of gs) {
    const last = g.readings[g.readings.length - 1];
    out(`${g.id} [${g.status}${g.priority ? `, p${g.priority}` : ''}${g.impact ? `, impact ${g.impact.level}` : ''}${g.hold_view.mode !== 'run' ? `, ${g.hold_view.state}` : ''}] ${g.title}\n  ${g.measure?.description ?? '-'}: ${last ? last.value : '?'} -> ${g.measure?.target ?? '?'} ${g.measure?.unit ?? ''} by ${g.horizon ?? '?'}${g.track ? ` (${g.track})` : ''}; features: ${g.check.features.join(', ') || 'none'}`);
  }
}

// --- the roadmap: computed, never written ---

export function collectRoadmap() {
  // its git reads at one sha (readsAtOneSha): every ticket's refs from one for-each-ref, not a rev-parse
  // each; already on, or turned off for a test, it reads as it is
  if (!gitReadCache && process.env.DEVTEAM_TEST_LIVE_READS !== '1') return readsAtOneSha(collectRoadmap);
  // Light on purpose (kit-1364): only what the roadmap reads, from the log and the merge facts; never
  // deriveStatus's reviews, panes, spend or approvals, which cost minutes on a log of 600+ tickets.
  const items = [...activeTickets().values()].map((t) => {
    const phases = linesOfWriter(t.id).filter((l) => l.type === 'phase').sort((a, b) => a.at.localeCompare(b.at));
    return { id: t.id, feature: t.feature, weight: weight(t), serves: t.serves ?? [], depends_on: t.depends_on ?? [], added_at: t.created_at, merged_at: landedSha(t.id) ? new Date(landedAt(t.id)).toISOString() : null, phase: phases[phases.length - 1]?.to ?? null };
  });
  const now = Date.now();
  const firstAdd = Math.min(now, ...items.map((t) => Date.parse(t.added_at)));
  const windowDays = Math.max(1, Math.min(14, (now - firstAdd) / DAY));
  // what the fleet built: a ticket closed done elsewhere is no throughput
  const recentPts = items.filter((t) => mergedAt(t.id) && now - mergedAt(t.id) <= windowDays * DAY).reduce((a, t) => a + t.weight, 0);
  const rate = recentPts / windowDays;
  // the median cycle as collectMetrics(0) counts it: a ticket's first phase line (not a planner's) to its merge
  const firstPhase = new Map();
  for (const l of logObjects('phase')) if (writerClass(l.created_by) !== 'planner') { const f = firstPhase.get(l.created_by); if (!f || byTime(l, f) < 0) firstPhase.set(l.created_by, l); }
  const cycleMs = [];
  for (const id of tickets().keys()) { const mt = mergedAt(id); const first = firstPhase.get(id); if (mt && mt >= 0 && first && mt > Date.parse(first.created_at)) cycleMs.push(mt - Date.parse(first.created_at)); }
  const medianHours = hours(median(cycleMs));
  const cycleDays = medianHours ? medianHours / 24 : null;
  const openQs = questions().filter((q) => q.status === 'open');
  const goals = logObjects('goal').filter((g) => !['met', 'abandoned'].includes(g.status)).sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));
  // A parked goal's work stands still, so it stays out of the queue the others' dates come from.
  const rankOf = new Map(goals.filter((g) => goalMode(g) !== 'park').map((g, i) => [g.id, i]));
  const fs_ = features();
  const views = [...new Set([...items.map((t) => t.feature), ...fs_.keys()])].map((fid) => {
    const f = fs_.get(fid);
    const ts = items.filter((t) => t.feature === fid);
    const left = ts.filter((t) => !t.merged_at);
    const sub = new Map(left.map((t) => [t.id, { ...t, depends_on: t.depends_on.filter((d) => left.some((x) => x.id === d)) }]));
    const waves = sub.size && !findCycle(sub) ? Math.max(...levels(sub).values()) + 1 : 0;
    const stories = f?.stories ?? [];
    const storyDone = stories.filter((s) => { const st = ts.filter((t) => t.serves.includes(s.id)); return st.length && st.every((t) => t.merged_at); }).length;
    return {
      feature: fid, title: f?.title ?? fid, status: f ? (ts.length && ts.every((t) => t.merged_at) ? 'done' : ts.some((t) => t.merged_at || t.phase) ? 'in progress' : 'planned') : fid === CHORES ? 'chores' : 'no feature line', goals: f?.goals ?? [],
      points_total: ts.reduce((a, t) => a + t.weight, 0), points_left: left.reduce((a, t) => a + t.weight, 0),
      stories: { done: storyDone, total: stories.length }, waves_left: waves,
      releases: [...new Set(stories.map((s) => s.release).filter(Boolean))].sort(),
      blocked_by_questions: openQs.filter((q) => q.blocks.some((b) => ts.some((t) => t.id === b))).map((q) => q.id),
    };
  });
  const bestRank = (v) => Math.min(99, ...v.goals.map((g) => rankOf.get(g) ?? 99));
  const ordered = views.filter((v) => v.goals.some((g) => rankOf.has(g))).sort((a, b) => bestRank(a) - bestRank(b) || b.waves_left - a.waves_left || b.points_left - a.points_left);
  let cum = 0;
  for (const v of ordered) {
    cum += v.points_left;
    v.done = v.points_total > 0 && v.points_left === 0;
    v.eta = !v.points_left || !rate ? null : dateOnly(new Date(now + Math.max(cum / rate, cycleDays ? v.waves_left * cycleDays : 0) * DAY).toISOString());
  }
  const base = { features: Object.fromEntries(views.map((v) => [v.feature, v])), rate_points_per_day: rate, median_cycle_days: cycleDays };
  const goalRows = goals.map((g) => {
    const c = goalCheck(g);
    const feats = ordered.filter((v) => v.goals.includes(g.id));
    const etas = feats.map((v) => v.eta).filter(Boolean).sort();
    // With milestones, the goal's date is the forecast's: later milestones count by their estimate.
    const fc = goalForecast(g, base);
    const parked = goalMode(g) === 'park';
    const eta = parked ? null : fc ? (fc.milestones.every((m) => m.status === 'met') ? 'done' : fc.eta) : c.unplanned.length || !feats.length ? null : feats.every((v) => v.done) ? 'done' : etas.pop() ?? null;
    return { id: g.id, title: g.title, priority: g.priority ?? null, status: g.status ?? 'draft', hold: goalMode(g), unplanned: c.unplanned.filter((u) => !c.later.includes(u.n)), later: c.later, current_milestone: c.current_milestone, milestones: fc?.milestones ?? [], past_horizon: fc?.past_horizon ?? false, features: feats.map((v) => v.feature), eta, has_design: !c.coverage.some((x) => x.startsWith('no design')) };
  });
  return {
    generated_at: nowIso(), rate_points_per_day: +rate.toFixed(2), median_cycle_days: cycleDays === null ? null : +cycleDays.toFixed(1),
    goals: goalRows, features: Object.fromEntries(views.map((v) => [v.feature, v])), unassigned: views.filter((v) => v.feature !== CHORES && !v.goals.some((g) => logGet(g)?.type === 'goal')).map((v) => v.feature),
    note: 'Estimates assume goal-priority order at the current rate; a feature finishes no sooner than its remaining waves times the median cycle time. A goal with milestones is dated by its forecast (unplanned milestones by their size); one without, and with unplanned preconditions, has no date.',
  };
}
export const weekOf = (d) => { if (!d) return 'no date'; const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return `week of ${dateOnly(x.toISOString())}`; };
export function roadmapText(r) {
  const L = [`rate ${r.rate_points_per_day} points/day; median cycle ${r.median_cycle_days ?? '-'} days`];
  for (const g of r.goals) {
    L.push('', `${g.priority ? `p${g.priority} ` : ''}${g.title} [${g.status}${g.hold !== 'run' ? `, ${holdWords(g.hold)}` : ''}] -> ${g.hold === 'park' ? 'no date while parked' : g.eta === 'done' ? 'done' : weekOf(g.eta)}${g.past_horizon ? ' (after its horizon)' : ''}${g.has_design ? '' : ' (no design)'}`);
    for (const m of g.milestones) L.push(`  milestone ${m.n} [${m.status}] ${m.title} -> ${m.eta === 'met' ? 'met' : weekOf(m.eta)}${m.features.length ? '' : ` (about ${m.estimate_tickets} tickets, unplanned)`}${m.late ? ' (after its date)' : ''}`);
    for (const u of g.unplanned) L.push(`  unplanned: precondition ${u.n}: ${u.text}`);
    for (const f of g.features) {
      const v = r.features[f];
      L.push(`  ${v.feature} [${v.status}] ${v.points_total - v.points_left}/${v.points_total} pts, stories ${v.stories.done}/${v.stories.total}, ${v.waves_left} waves left${v.releases.length ? `, ${v.releases.join(' ')}` : ''} -> ${v.done ? 'done' : weekOf(v.eta)}${v.blocked_by_questions.length ? `; waiting on ${v.blocked_by_questions.join(' ')}` : ''}`);
    }
  }
  if (r.unassigned.length) L.push('', `serving no goal: ${r.unassigned.join(', ')}`);
  return L.join('\n');
}
export function cmdRoadmap() {
  const r = collectRoadmap();
  if (flags.json) return json(r);
  out(`${roadmapText(r)}\n\n${r.note}`);
}

// --- chore worktrees: supervisor-written files reach main through their own branch and PR ---

// A chore slug names a branch (chore-<slug>), a worktree and a PR file, so every command that takes
// one checks it the same way: lowercase words joined by hyphens or dots (devteam-sync-v1.2.0), never
// a path, and never ending in .lock (git refuses such branch names).
export function choreSlug(slugName) {
  if (!/^[a-z0-9]+([.-][a-z0-9]+)*$/.test(slugName ?? '') || /\.lock$/.test(slugName)) die(`chore slug "${slugName}" must be lowercase words joined by hyphens (dots allowed, as in devteam-sync-v1.2.0; not ending in .lock)`);
  return slugName;
}
// A new chore worktree gets settings.worktree_files (a gitignored key, an .env) so gates can run in
// it; `chore start` also runs worktree_setup there. log-sync and retro only commit files, so they
// skip the setup. responder: the responder's draft (responder draft), from its own worktree: honoured
// only for the responder writer with DEVTEAM_ROLE unset or responder, so the flag alone lets no one
// else past the main-checkout check (kept inline: test D7 loads this function by itself); it never
// takes a worktree that appeared since the responder looked, so a rollback only removes its own.
// start: the commit a missing worktree starts at (chore start and chore pr on an open branch, kit-296)
export function choreWorktree(slugName, { reset = false, setup = false, responder = false, start } = {}) {
  choreSlug(slugName);
  if (!commonDir || !projectInRepo) die('chores need a git checkout with the project folder inside it');
  if (repoRoot !== mainRoot && !(responder && logWriter() === 'responder' && [undefined, '', 'responder'].includes(process.env.DEVTEAM_ROLE))) die(`run this from the main checkout (${mainRoot})`);
  const wt = path.join(mainRoot, '.worktrees', `chore-${slugName}`);
  const main = loadSettings().main_branch;
  if (!flags['dry-run']) fetchPastHalfMade(['fetch', '--quiet', 'origin', main]);
  const base = resolveCommit(`origin/${main}`) ? `origin/${main}` : main;
  const existed = fs.existsSync(wt);
  // add and reset with -c core.useReplaceRefs=false (kit-778): a replace ref or core.useReplaceRefs any session can set would otherwise swap the tree checked out.
  // The add with --no-track (kit-1714): the branch is pushed by name and its upstream never read, and two adds at once each writing one into .git/config fail on its lock
  if (!existed) {
    const add = ['-c', 'core.useReplaceRefs=false', 'worktree', 'add', '--quiet', '--no-track', '-B', `chore-${slugName}`, wt, start ?? base];
    const ref = `refs/heads/chore-${slugName}`;
    const branchConfig = () => git(['config', '--local', '--get-regexp', `^branch\\.chore-${slugName.replaceAll('.', '\\.')}\\.[^.]+$`], mainRoot);
    const was = { tip: resolveCommit(ref), config: branchConfig() };
    let set = null, tip, from;
    const r = pastHalfMade(() => {
      try { execFileSync('git', add, { cwd: mainRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return { ok: true }; } catch (e) { return { ok: false, err: e.stderr, words: (e.stderr || e.message).toString().trim() }; }
    }, {
      common: commonDir, wt,
      before: () => { tip = resolveCommit(ref); from = resolveCommit(start ?? base); },
      // where this try moved the branch, read now: origin's main can move during the wait. Only to
      // the commit this start asked for: any other move is another hand's
      after: () => { const now = resolveCommit(ref); if (now !== tip && (now === from || now === resolveCommit(start ?? base))) set = now; },
      // -B would set a branch another hand moved meanwhile back to where this start began
      stop: () => (resolveCommit(ref) !== (set ?? was.tip) ? `chore-${slugName} moved meanwhile and is left where it is: start it again` : null),
    });
    if (!r.ok) {
      // -B sets the branch before it checks out, so a try that met a half-made entry can leave it:
      // put back, unless it moved since, or the worktree or its entry is there now (another start's)
      if (r.waited && !fs.existsSync(wt) && !fs.existsSync(path.join(commonDir, 'worktrees', `chore-${slugName}`))) {
        if (set && set !== was.tip) git(['update-ref', ...(was.tip ? [ref, was.tip, set] : ['-d', ref, set])], mainRoot);
        if (!was.tip && !was.config && branchConfig() && !resolveCommit(ref)) git(['config', '--local', '--remove-section', `branch.chore-${slugName}`], mainRoot);
      }
      die(`git ${add.join(' ')} failed: ${r.words}${r.note}`);
    }
    seedWorktree(wt, { setup, session: true });
  }
  else if (reset) gitOrDie(['-c', 'core.useReplaceRefs=false', 'checkout', '--quiet', '-B', `chore-${slugName}`, base], wt);
  else if (responder) die(`.worktrees/chore-${slugName} appeared meanwhile: responder draft again`);
  // in use again: the tick's tidy leaves a worktree alone until it has been quiet a while
  else { const now = new Date(); try { fs.utimesSync(wt, now, now); } catch {} }
  // one there already whose setup never passed (cut short at the deadline, held for a slot, failed:
  // the marker is cleared before a setup and written only after one passes) is seeded now; never a
  // secret post's (secret-…), whose posting never waits for a setup
  const home = repo('home');
  if (existed && setup && !/^secret-/.test(slugName) && home.settings.worktree_setup && setupMarker.needed(wt, home.settings, home.root)) seedWorktree(wt, { setup, session: true });
  return wt;
}
// chore-records start
// Chore records (kit-296): what a chore is for, and whether its branch is open. A branch with no
// record is still open chore work (the C rows read git); a record adds its title and refs. Two
// rules from the next-moves design's "When a chore is open", which kit-293's C rows reuse:
// choreTipMerged (is this tip landed) and choreDropHolding (which drop ends it). No branch is
// ever deleted or moved here.
//
// The branch's tips: origin's (asked, then fetched into refs/remotes/origin/chore-<slug>) and the
// local one. The tip is origin's unless origin's is an ancestor of the local one (unpushed work
// is work), or the other side is merged; diverged when both carry work. No branch anywhere: tip null.
export function choreBranch(slugName) {
  const ref = `chore-${slugName}`;
  const remote = `refs/remotes/origin/${ref}`;
  let gone = false;
  if (!flags['dry-run'] && git(['config', '--get', 'remote.origin.url']) !== null) {
    const ls = gitRun(['ls-remote', '--exit-code', 'origin', `refs/heads/${ref}`]);
    if (ls.status === 0) {
      const f = fetchPastHalfMade(['fetch', '--quiet', 'origin', `+refs/heads/${ref}:${remote}`]);
      if (f.status !== 0) warn(`couldn't fetch ${ref} from origin (${firstLine(f.err) || `exit ${f.status}`}); reading the refs as they are`);
    } else if (ls.status === 2) gone = true; // not on origin: a stale copy of it says nothing (and stays)
    else warn(`couldn't ask origin for ${ref} (${firstLine(ls.err) || `exit ${ls.status}`}); reading the refs as they are`);
  }
  const at = (r) => git(['rev-parse', '--verify', '--quiet', `${r}^{commit}`]) || null;
  return choreTipPick(slugName, at(`refs/heads/${ref}`), gone ? null : at(remote));
}
// Which of a branch's two tips is its tip, as { local, origin, tip, diverged } (choreBranch, and the
// tick's chore facts, which read both tips from one for-each-ref)
export function choreTipPick(slugName, local, origin) {
  if (!local || !origin || local === origin) return { local, origin, tip: origin ?? local, diverged: false };
  if (ancestorOf(origin, local) === true) return { local, origin, tip: local, diverged: false };
  if (ancestorOf(local, origin) === true) return { local, origin, tip: origin, diverged: false };
  // a side whose tip is merged carries nothing of its own (a --fresh start not yet pushed, or a
  // pushed tip squashed since): the tip is the other side's
  if (choreTipMerged(slugName, local)) return { local, origin, tip: origin, diverged: false };
  if (choreTipMerged(slugName, origin)) return { local, origin, tip: local, diverged: false };
  return { local, origin, tip: origin, diverged: true };
}
// Merged: in main; or git cherry lists no + (each commit's patch is in main); or a merge-chore act
// names chore-<slug> at the tip or at a commit the tip is an ancestor of (a squash of several).
export function choreTipMerged(slugName, tip) {
  const main = mainRef();
  if (!tip || !main) return false;
  if (ancestorOf(tip, main) === true) return true;
  const ch = choreCherry(main, tip);
  if (ch.status === 0 && !cherryPlus(ch.out)) return true;
  const at = new RegExp(`^merged chore-${escapeRe(slugName)} at ([0-9a-f]{40})\\b`);
  return logObjects('act').some((a) => {
    if (a.class !== 'merge-chore') return false;
    const s = at.exec(String(a.what ?? ''))?.[1];
    return !!s && (s === tip || ancestorOf(tip, s) === true);
  });
}
// The newest chore-drop decision that holds on tip, as { id, sha }, or null. A decision names the
// branch by refs (exactly chore-<slug>) or by the token chore-<slug> in what, with no letter,
// digit, - or . beside it once one sentence-ending . is set aside. Its sha is the first 7-40 hex
// token after that token (in all of what when only refs name it). With a sha this clone has, it
// holds while the tip is that commit or an ancestor of it; else while no commit is newer than it.
export function choreDropHolding(slugName, tip) {
  if (!tip) return null;
  const name = `chore-${slugName}`;
  const tok = choreToken(name);
  const tipAt = commitDateOf(tip);
  let held = null;
  for (const d of logObjects('decision')) {
    if (d.class !== 'chore-drop' || correctionOf(d)) continue;
    const what = String(d.what ?? '');
    const m = tok.exec(what);
    if (!choreDropNames(d, name)) continue;
    const sha = /(?<![0-9A-Za-z])[0-9a-f]{7,40}(?![0-9A-Za-z])/.exec(m ? what.slice(m.index + name.length) : what)?.[0] ?? null;
    // resolved here, never taken on its form: a 40-hex sha this clone lacks reads as no sha
    const full = sha ? git(['rev-parse', '--verify', '--quiet', `${sha}^{commit}`]) || null : null;
    const holds = full ? ancestorOf(tip, full) === true : !(tipAt > Date.parse(d.created_at));
    if (holds && (!held || d.created_at >= held.at)) held = { id: d.id, sha, at: d.created_at };
  }
  return held && { id: held.id, sha: held.sha };
}
// The token chore-<slug> in free text: no letter, digit, - or . on either side, once one
// sentence-ending . is set aside (a drop's what, a message naming the branch)
export const choreToken = (name) => new RegExp(`(?<![A-Za-z0-9.-])${escapeRe(name)}(?=\\.?(?:[^A-Za-z0-9.-]|$))`);
// A chore-drop decision names the branch by refs alone when they name any chore (chore drop writes
// exactly chore-<slug>), whatever other chore its words name ("replaced by chore-b"); one whose refs
// name no chore, an older kit's, by the token in what
export const choreDropNames = (d, name) => {
  const refs = Array.isArray(d.refs) ? d.refs : [];
  return refs.some((r) => typeof r === 'string' && r.startsWith('chore-')) ? refs.includes(name) : choreToken(name).test(String(d.what ?? ''));
};
// git cherry <main> <tip>, asked once per tip in a process ({ status, out }), and its + lines: the
// commits whose patch main lacks (fleet status asks the same of each unpushed branch)
export const choreCherry = (main, tip) => memo(`chore-cherry ${main} ${tip}`, () => gitRun(['cherry', main, tip]));
export const cherryPlus = (out) => String(out ?? '').split('\n').filter((l) => l.startsWith('+')).length;
export const choreDropWords = (slugName, tip, drop, wtThere = false) => `chore-${slugName} at ${tip} is dropped (chore drop ${drop.id}, at ${drop.sha ?? 'no sha'}): ${wtThere ? `remove .worktrees/chore-${slugName} (git worktree remove), then ` : ''}chore start ${slugName} --fresh starts it again from main, or commit to it again to reopen it`;
// --what: one plain line, the chore's title for the owner; --for: the refs it serves (goal:<id>, a ticket).
export function choreRecordFlags(slugName) {
  const what = flags.what === undefined ? undefined : (flagStr('what') ?? '').trim();
  if (what !== undefined && (!what || /[\r\n]/.test(what) || what.length > 200)) die('--what is one plain line of 1 to 200 characters');
  const given = [...new Set(asList(flags.for).flatMap((v) => String(v).split(/[\s,]+/)).filter(Boolean))];
  if (flags.for === true || (flags.for !== undefined && !given.length)) die('--for names the refs the chore serves: --for goal:<id>[,<id>…]');
  const refs = given.filter((r) => r !== `chore-${slugName}`);
  if (refs.length > 10 || refs.some((r) => r.length > 120)) die('--for takes at most 10 refs, each at most 120 characters');
  // a t- ref links a thread (kit-176): only a thread in the log, checked before anything is written
  const ghost = refs.find((r) => r.startsWith('t-') && logGet(r)?.type !== 'thread');
  if (ghost) die(`--for ${ghost}: no thread ${ghost} in the log (a t- ref names a thread: thread list)`);
  return { what, refs };
}
export const choreRecord = (slugName, what, refs) => appendLog({ type: 'act', class: 'chore-start', what, refs: [`chore-${slugName}`, ...refs], reversible: true }, 'supervisor');
// A chore's goal (kit-176, next-move@1's chore.goal): the first goal its --for refs name, as
// goal:<id>, a bare id of a goal in the log, or upkeep; Upkeep (its id, or none named) is upkeep
export function choreGoal(refs) {
  for (const r of refs ?? []) {
    const id = /^goal:(.+)$/.exec(String(r))?.[1] ?? (r === 'upkeep' || logGet(r)?.type === 'goal' ? r : null);
    if (id) return id === 'upkeep' || isUpkeep(logGet(id)) ? 'upkeep' : id;
  }
  return 'upkeep';
}
// A record's --what, or null when it holds only the kit's own words (started, adopted)
export function choreWhat(slug, rec) {
  const branch = `chore-${slug}`;
  const what = String(rec?.what ?? '').replace(/; fresh from main; old tip [0-9a-f]{7,40}$/, '').trim();
  const kits = what === `started ${branch}` || new RegExp(`^adopted ${escapeRe(branch)} at [0-9a-f]{7,40}$`).test(what);
  return what && !kits ? what : null;
}
// A chore's title for the owner: its record's --what, else its subject (choreSubject) less
// "chore-<slug>: ", else the branch (kit-176)
export const choreTitle = (slug, rec, subject) => choreWhat(slug, rec) ?? (String(subject ?? '').replace(new RegExp(`^${escapeRe(`chore-${slug}`)}: `), '').trim() || `chore-${slug}`);
// The subject of a chore's newest commit past main that is no merge (kit-1391: an update-branch leaves
// a merge of main at the tip). The branch's own line first (--first-parent): a merge can bring in
// commits of main this clone's main lacks. Then any line, then the tip itself.
export function choreSubject(tip) {
  const main = mainRef();
  const past = (...a) => (main ? git(['log', '-1', '--no-merges', ...a, '--format=%s', `${main}..${tip}`]) : null);
  return past('--first-parent') || past() || git(['log', '-1', '--format=%s', tip]);
}
// Each chore branch's latest record, the one that counts, by branch name
export function choreLatest() {
  const latest = new Map();
  for (const a of logObjects('act').filter((x) => x.class === 'chore-start' && !correctionOf(x)).sort((x, y) => x.created_at.localeCompare(y.created_at))) latest.set(a.refs?.[0], a);
  return latest;
}
// The open chores whose latest record names thread id, as [{ slug, title }] in slug order, read from
// this clone's refs alone (no fetch: thread resolve, and the dashboard route that runs it, wait on it)
export function choresOpenFor(id) {
  const res = [];
  for (const [branch, rec] of choreLatest()) {
    const slug = /^chore-([a-z0-9][a-z0-9-]*)$/.exec(branch ?? '')?.[1];
    if (!slug || slug === 'log' || !(rec.refs ?? []).slice(1).includes(id)) continue;
    const at = (r) => git(['rev-parse', '--verify', '--quiet', `${r}^{commit}`]) || null;
    const { tip } = choreTipPick(slug, at(`refs/heads/${branch}`), at(`refs/remotes/origin/${branch}`));
    if (!tip || choreTipMerged(slug, tip) || choreDropHolding(slug, tip)) continue;
    res.push({ slug, title: choreTitle(slug, rec, choreSubject(tip)) });
  }
  return res.sort((a, b) => a.slug.localeCompare(b.slug));
}
// chore start and chore pr make a missing worktree from an existing branch only when it is open:
// diverged, dropped and (for pr) merged are refused; for start, merged starts from main
export function choreOpenTip(slugName, b, verb) {
  if (b.diverged) die(`chore-${slugName} differs here (${b.local}) and on origin (${b.origin}): bring them together first; ${verb} changed nothing`);
  if (choreTipMerged(slugName, b.tip)) return null;
  const drop = choreDropHolding(slugName, b.tip);
  if (drop) die(choreDropWords(slugName, b.tip, drop));
  return b.tip;
}
// chore-records end
// chore-facts start
// The chore facts (kit-293; the next-moves design's "The chore rows (C)"): observe-metrics alone
// reads them, once a tick, and writes run/cache/chores.json; the C rows read that file, so metrics,
// /api/data and the dashboard's poll run no forge call for chores, and no git but the one read in
// choreIdle.covered. The tick: one fetch --prune
// of every head on origin (kit-178: the untracked-work read lists them all from it; --prune drops
// the origin copy of any branch the forge deleted, chore or not, and never a local branch), one
// for-each-ref over the local and
// origin chore refs, one git cherry per tip not in main (choreTipMerged; its + lines are the commits
// ahead), one git log per open chore (choreSubject; a second when its own line has no commit past
// main), and the PRs: gh pr list --state open --limit 1000 and --state closed --limit 200, or the PR
// texts in run/pr/ with forge git. Kept: each open chore (not chore-log, its tip not merged, no drop
// holding; choreTipMerged, choreDropHolding) as { slug, tip, tip_at, subject, ahead, drop_undone_at,
// changes, reviews_landed (the answered reviews pinned to it whose result is on main, for row C2b),
// work_from (when its oldest unmerged commit was written: one git log each), worked_at (its last commit, of
// either tip where the two diverged: one git show each) },
// and the PRs from chore- branches as prs: { at, open: [{ head, number, url, opened_at }], closed:
// [{ head, closed_at }] } (closed unmerged only). A PR read that fails keeps the last good prs, whose
// at then ages: the rows read a list more than two ticks old as unknown. Nothing is deleted.
export const CHORES_CACHE = () => path.join(runPath('cache'), 'chores.json');
// The home repo's PRs in one state from gh (fields as gh's --json), or null when gh can't list them.
// Asked once a process per (state, fields, limit): the tick's chore facts and its untracked-work read
// share the one open list (kit-178), and a caller asking for other fields asks gh itself.
export function homePrList(state, fields, limit = null) {
  return memo(`home-pr-list ${state} ${fields} ${limit}`, () => homePrListNow(state, fields, limit));
}
export function homePrListNow(state, fields, limit) {
  const raw = repo('home').gh(['pr', 'list', '--state', state, ...(limit ? ['--limit', String(limit)] : []), '--json', fields]);
  try { const l = raw === null ? null : JSON.parse(raw); return Array.isArray(l) ? l : null; } catch { return null; }
}
// The PR texts forge git keeps in run/pr/ (<branch>.md): { headRefName, title, at } (at: the file's mtime)
export function prTexts() {
  const dir = path.join(runDir, 'pr');
  const texts = [];
  const walk = (at) => { for (const e of fs.existsSync(at) ? fs.readdirSync(at, { withFileTypes: true }) : []) { const p = path.join(at, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.md')) texts.push(p); } };
  walk(dir);
  return texts.map((p) => ({ headRefName: path.relative(dir, p).replace(/\.md$/, ''), title: (readText(p) ?? '').split('\n')[0].replace(/^# /, ''), at: fs.statSync(p).mtime.toISOString() }));
}
// The chores chore-outgrown leaves out by name (kit-179): record-keeping, the log, a kit sync, and the
// chores the owner's standing rules land outside project/: ci-fix and devteam-workflow (CI_RULE_SCOPES,
// less chore:) and gitleaks- (SECRETS_RULE_SCOPES' scope is not its slug prefix, so it is named here)
export const choreLeftOut = (slug) => slug === 'log' || isRecordKeeping(slug) || /^devteam-sync-/.test(slug) || /^gitleaks-/.test(slug) || CI_RULE_SCOPES.some((s) => slug.startsWith(s.replace(/^chore:/, '')));
// What an open chore changes past its merge-base with main, for chore-outgrown (kit-179): one git diff
// --numstat a tip, read here alone. products: files outside the project folder (code, tests, content,
// the vendored kit), the first 10 in product; project_lines: added and deleted lines under it, leaving
// out artifacts/ (a mock rebuilt whole) and log/; a binary counts no lines. null for a chore left out
// (choreLeftOut), a project outside the repo, or a diff that fails.
export function choreChanges(main, slug, tip) {
  if (!projectInRepo || choreLeftOut(slug)) return null;
  const r = memo(`chore-numstat ${main} ${tip}`, () => gitRun(['diff', '--numstat', '-z', '--no-renames', `${main}...${tip}`]));
  if (r.status !== 0) return null;
  const changes = { products: 0, product: [], project_lines: 0 };
  const left = [`${projectRel}/artifacts/`, `${projectRel}/log/`];
  for (const rec of String(r.out ?? '').split('\0').filter(Boolean)) {
    const [add, del, ...p] = rec.split('\t');
    const file = p.join('\t');
    if (!file) continue;
    if (!file.startsWith(`${projectRel}/`)) { changes.products++; if (changes.product.length < 10) changes.product.push(file); continue; }
    if (left.some((l) => file.startsWith(l))) continue;
    changes.project_lines += (Number(add) || 0) + (Number(del) || 0);
  }
  return changes;
}
export function readChoreFacts() {
  const main = mainRef();
  if (!commonDir || !main) return null;
  let prev = null;
  try { prev = readJson(CHORES_CACHE()); } catch {}
  if (git(['config', '--get', 'remote.origin.url'], mainRoot) !== null) {
    const f = hostNet(['fetch', '--quiet', '--prune', 'origin', '+refs/heads/*:refs/remotes/origin/*']);
    if (f.status !== 0) warn(`couldn't fetch origin's branches (${f.status === null ? 'timed out' : redactUrl(firstLine(f.err)) || `exit ${f.status}`}); reading them as they are`);
  }
  const refs = new Map();
  for (const l of (git(['for-each-ref', '--format=%(refname)%09%(objectname)%09%(committerdate:iso-strict)', 'refs/heads/chore-*', 'refs/remotes/origin/chore-*'], mainRoot) ?? '').split('\n').filter(Boolean)) {
    const [ref, sha, at] = l.split('\t');
    const m = /^refs\/(heads|remotes\/origin)\/chore-([a-z0-9][a-z0-9-]*)$/.exec(ref);
    if (!m) continue;
    const e = refs.get(m[2]) ?? {};
    e[m[1] === 'heads' ? 'local' : 'origin'] = { sha, at };
    refs.set(m[2], e);
  }
  const open = [];
  for (const [slug, e] of [...refs].sort(([a], [b]) => a.localeCompare(b))) {
    if (slug === 'log') continue; // the tick's own log sync lands it
    const picked = choreTipPick(slug, e.local?.sha ?? null, e.origin?.sha ?? null);
    const { tip } = picked;
    if (!tip || choreTipMerged(slug, tip) || choreDropHolding(slug, tip)) continue;
    const r = e.origin?.sha === tip ? e.origin : e.local;
    // a drop corrected since: the chore came back then (a commit after a drop shows in tip_at)
    const undone = logObjects('decision').filter((d) => d.class === 'chore-drop' && correctionOf(d) && choreDropNames(d, `chore-${slug}`)).map((d) => correctionOf(d).at).sort().at(-1) ?? null;
    open.push({ slug, tip, tip_at: isoOf(Date.parse(r.at)), subject: choreSubject(tip), ahead: cherryPlus(choreCherry(main, tip).out), drop_undone_at: undone, changes: choreChanges(main, slug, tip), reviews_landed: choreIdle.reviewsLanded(`chore-${slug}`), work_from: choreIdle.workFrom(tip), worked_at: choreIdle.workedAt(picked) });
  }
  let prs = isObj(prev?.prs) ? prev.prs : null;
  const chore = (h) => /^chore-[a-z0-9][a-z0-9-]*$/.test(h ?? '');
  if (loadSettings().forge === 'git') prs = { at: nowIso(), open: prTexts().filter((p) => chore(p.headRefName)).map((p) => ({ head: p.headRefName, number: null, url: null, opened_at: p.at })), closed: [] };
  else {
    const o = homePrList('open', 'number,url,headRefName,createdAt,isCrossRepository', 1000);
    const c = o && homePrList('closed', 'number,headRefName,closedAt,mergedAt,isCrossRepository', 200);
    const own = (p) => isObj(p) && p.isCrossRepository !== true && chore(p.headRefName);
    if (o && c) prs = { at: nowIso(), open: o.filter(own).map((p) => ({ head: p.headRefName, number: p.number, url: p.url, opened_at: p.createdAt })), closed: c.filter((p) => own(p) && !p.mergedAt && p.closedAt).map((p) => ({ head: p.headRefName, closed_at: p.closedAt })) };
  }
  const facts = { chores: 1, at: nowIso(), prs, open };
  writeJson(CHORES_CACHE(), facts);
  return facts;
}
// run/cache/chores.json as the last tick wrote it, or null (never ticked, or unreadable)
export const choreFacts = () => memo('chore-facts', () => {
  try { const j = readJson(CHORES_CACHE()); return isObj(j) && Array.isArray(j.open) ? j : null; } catch { return null; }
});
// chore-facts end
// untracked-work start
// The tick checks everything against the records (kit-178; designs/recurring-checks-and-chores-under-
// upkeep.md, "The tick checks everything against the records"). observe-metrics alone, right after the
// chore facts and their one fetch of every head, lists what can hold work in home's repo: the branches
// (local and origin, by name), the worktrees directly under home's .worktrees/, the open PRs, the
// threads and the questions. It keeps what no record covers in run/cache/untracked.json, each item with
// first_seen (its own from the last file, else now); metrics reads that file alone and raises
// untracked-work per item (untrackedFindings). Nothing here deletes, closes or removes anything.
export const UNTRACKED_CACHE = () => path.join(runPath('cache'), 'untracked.json');
export const UNTRACKED_ACK = (subject) => `ack untracked-work ${subject} --reason "…"`;
// One item: { subject, kind, name, why, command, first_seen, chore }
export const untrackedItem = (kind, name, why, command, chore = false) => ({ subject: `${kind}:${name}`, kind, name, why, command, chore });
// The decision, from the facts readUntracked gathered (plain data, so the rules need no git): each
// thing no record covers, carrying its first_seen from prev (the last file's items) by subject.
export function untrackedItems(facts, prev, now) {
  const items = [];
  for (const b of facts.branches ?? []) {
    const where = b.local && b.origin ? 'on origin and local' : b.origin ? 'on origin only' : 'local only';
    if (b.chore) {
      if (!b.chore.open || b.chore.started || b.chore.keeping) continue;
      const slug = b.name.slice('chore-'.length);
      items.push(untrackedItem('branch', b.name, `branch ${b.name} is an open chore (${where}) with no chore-start record: nothing says what it is for`, `chore adopt ${slug} --what "<one plain line>" [--for <goal or thread>], or chore drop ${slug} --reason "…"`, true));
      continue;
    }
    if (b.main || b.ticket || b.feature || b.session) continue;
    items.push(untrackedItem('branch', b.name, `branch ${b.name} is ${where}, and no ticket, plan, chore or thread names it`, `open the work as a ticket or a chore (chore adopt takes a chore-<slug> branch), or record why it stays: ${UNTRACKED_ACK(`branch:${b.name}`)}`));
  }
  // a branch the branch rule accounts for, or an open chore whose branch item stands for its PR
  const branchOf = new Map((facts.branches ?? []).map((b) => [b.name, b]));
  const branchItem = new Set(items.map((x) => x.name));
  for (const pr of facts.prs ?? []) {
    const b = branchOf.get(pr.head);
    const name = pr.number === null ? pr.head : String(pr.number);
    const subject = `pr:${name}`;
    if (b?.chore?.drop) {
      items.push(untrackedItem('pr', name, `PR ${pr.number === null ? `from ${pr.head}` : `#${pr.number} (${pr.head})`} is open, and its chore was dropped (${b.chore.drop})`, `close it, citing the drop (${b.chore.drop}): ${pr.number === null ? `rm run/pr/${pr.head}.md` : `gh pr close ${pr.number}`}`));
      continue;
    }
    if (b && (!branchItem.has(b.name) || b.chore)) continue;
    items.push(untrackedItem('pr', name, `PR ${pr.number === null ? `from ${pr.head}` : `#${pr.number} (${pr.head})`} is open, and no ticket, plan, chore or thread names its branch`, `open the work as a ticket or a chore (chore adopt takes a chore-<slug> branch), or record why it stays: ${UNTRACKED_ACK(subject)}`));
  }
  // a PR list that failed is no answer: last file's pr: items stay as they were
  if (facts.prs === null) for (const x of Array.isArray(prev?.items) ? prev.items : []) if (isObj(x) && x.kind === 'pr' && typeof x.subject === 'string') items.push(untrackedItem('pr', x.name, x.why, x.command));
  for (const t of facts.threads ?? []) {
    if (t.named) continue;
    items.push(untrackedItem('thread', t.id, `thread ${t.id} ("${t.title}") is open with nothing owed since ${t.activity_at}, and no chore, question, ticket or feature names it, nor the refs of a decision since the owner's last word`, `start its work (chore start <slug> --for ${t.id}, or a ticket), ask in it (thread ask ${t.id} …), record the decision that answers it (decide --class <c> --refs ${t.id} -- "…"), or propose it ready (thread ready ${t.id} --outcome "…")`));
  }
  for (const q of facts.questions ?? []) {
    if (!q.ended) continue;
    items.push(untrackedItem('question', q.id, `question ${q.id} is open, and every name it waits on has ended (${q.names.join(', ')})`, `withdraw ${q.id} --reason "…"`));
  }
  for (const w of facts.worktrees ?? []) {
    if (w.accounted) continue;
    items.push(untrackedItem('worktree', w.name, `.worktrees/${w.name} is a worktree of home${w.branch ? ` on ${w.branch}` : ' (detached)'}, and no ticket, plan, chore, thread or review names it`, `look at .worktrees/${w.name} (git status, git log); remove it by hand once nothing in it would be lost, or record why it stays: ${UNTRACKED_ACK(`worktree:${w.name}`)}`));
  }
  const seen = new Map((Array.isArray(prev?.items) ? prev.items : []).filter((x) => isObj(x) && typeof x.subject === 'string' && !Number.isNaN(Date.parse(x.first_seen))).map((x) => [x.subject, x.first_seen]));
  return items.map((x) => ({ ...x, first_seen: seen.get(x.subject) ?? now }));
}
// What the branch rule reads of one name: the kit's own words for what records it
// merged: the tips in main, from one for-each-ref --merged (readUntracked), so a dotted chore costs
// a git call only when its tip is not in main
export function untrackedBranchFacts(name, where, cf, starts, main, merged = new Set()) {
  const f = { name, local: !!where.local, origin: !!where.origin, main: name === main };
  const cm = UNTRACKED_CHORE.exec(name);
  if (cm) {
    const tips = [...new Set([where.origin, where.local].filter((x) => typeof x === 'string'))];
    // chores.json lists hyphen-only slugs (readChoreFacts); a dotted one, as the kit's own
    // chore-devteam-sync-v1.2.0, is open while a tip is neither merged nor dropped
    const open = cm[1].includes('.')
      ? tips.some((t) => !merged.has(t) && !choreTipMerged(cm[1], t) && !choreDropHolding(cm[1], t))
      : (cf?.open ?? []).some((c) => c?.slug === cm[1]);
    // a drop holding on either tip: its PR is the drop's to close (choreDropHolding)
    const drop = open ? null : tips.map((t) => choreDropHolding(cm[1], t)).find(Boolean) ?? null;
    f.chore = { open, started: starts.has(name) || untrackedKitStarted(name), keeping: isRecordKeeping(cm[1]), drop: drop?.id ?? null };
    return f;
  }
  const tm = /^ticket\/(.+)$/.exec(name);
  if (tm) f.ticket = tickets().has(tm[1]);
  const pm = /^plan\/(.+)$/.exec(name);
  if (pm) f.feature = untrackedPlanAccounted(pm[1]);
  const sm = /^session\/(.+)$/.exec(name);
  if (sm) f.session = logGet(sm[1])?.type === 'thread';
  return f;
}
// chore-<slug>, by the chore slug grammar (choreSlug: hyphens or dots)
export const UNTRACKED_CHORE = /^chore-([a-z0-9]+(?:[.-][a-z0-9]+)*)$/;
// A chore the kit started with a line of its own in place of chore-start: a recurring job's run
// (recurringChores.logStart's recurring-run line names its ref, read as recurringFailures.counts reads it:
// the supervisor's, detector recurring, a chore's status) or the responder's draft (responder draft)
export const untrackedKitStarted = (name) => /^chore-artifact-[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || (recurringChores.REF.test(name) && logObjects('observation').some((o) => o.kind === 'recurring-run' && recurringFailures.counts(o) && ['started', 'nothing', 'abandoned'].includes(o.run?.status) && o.run.ref === name));
// A planner's feature: in the log, a line by plan-<feature>, or its plan file on plan/<feature> (local
// or origin) until it lands (readers take that file from main alone, isPlanFile), as plannersNow reads it
export const untrackedPlanAccounted = (id) => features().has(id) || readLog().lines.some((l) => l.by === `plan-${id}`) || hasPathAt(`refs/heads/plan/${id}`, `${projectRel}/log/plan-${id}.jsonl`, mainRoot) || hasPathAt(`refs/remotes/origin/plan/${id}`, `${projectRel}/log/plan-${id}.jsonl`, mainRoot);
// What the worktree rule reads of one: its name records it, or it is a detached review
export function untrackedWorktreeAccounted(name, w) {
  const ticket = (id) => tickets().has(id);
  if (ticket(name) || name === 'responder' || /^tmp-/.test(name) || UNTRACKED_CHORE.test(name)) return true;
  if (/^review-/.test(name) && w.detached) return true;
  const rm = /^records-(.+)$/.exec(name);
  if (rm && ticket(rm[1])) return true;
  const pm = /^plan-(.+)$/.exec(name);
  if (pm && untrackedPlanAccounted(pm[1])) return true;
  const sm = /^session-(.+)$/.exec(name);
  return !!(sm && logGet(sm[1])?.type === 'thread');
}
// untracked_after_hours: a number above 0, else 24
export const untrackedHours = () => { const h = loadSettings().untracked_after_hours; return typeof h === 'number' && Number.isFinite(h) && h > 0 ? h : SETTINGS_DEFAULTS.untracked_after_hours; };
// A ticket still being worked: not superseded, not merged, not closed as done elsewhere
export const untrackedLiveTicket = (id) => { const t = tickets().get(id); return !!t && isActive(t) && !mergeShaFor(id) && !doneElsewhereSha(id); };
// What names a thread, live or ended (kit-178's list of places; kit-576 split it from whether each is
// live, so the thread rows read the same list): each as "<kind>:<id>", once, in this order: a
// chore-start whose --for refs name it (chore:<slug>), a question asked in it, a ticket or feature
// whose refs or notes name it, its own subject ticket:<id>, and its turns' refs that can be live
// (ticket:, question:, chore:, pr:, and a chore's branch:chore-<slug> or chore-start act:<a-id>, each
// read as chore:<slug>). A goal, a message, another branch or act, or any other ref names nothing:
// none could ever be live. src: threadNamerSources(), read once per pass.
export const threadNamerSources = () => {
  const turnRefs = new Map();
  for (const u of logObjects('turn')) if (typeof u.thread === 'string' && Array.isArray(u.refs)) (turnRefs.get(u.thread) ?? turnRefs.set(u.thread, []).get(u.thread)).push(...u.refs);
  const starts = logObjects('act').filter((a) => a.class === 'chore-start' && !correctionOf(a));
  return { starts, startOf: new Map(starts.map((a) => [a.id, a])), questions: questions(), tickets: [...tickets().values()], features: [...features().values()], turnRefs };
};
// a chore branch's slug (chore-<slug>), else null
export const threadChoreSlug = (b) => (typeof b === 'string' && /^chore-./.test(b) ? b.slice('chore-'.length) : null);
export function threadNamers(v, src) {
  const id = v.id;
  const out = [];
  const add = (x) => { if (!out.includes(x)) out.push(x); };
  const names = (x) => (x.refs ?? []).includes(id) || String(x.notes ?? '').includes(id);
  for (const a of src.starts) if (threadChoreSlug(a.refs?.[0]) && a.refs.slice(1).includes(id)) add(`chore:${threadChoreSlug(a.refs[0])}`);
  for (const q of src.questions) if (q.thread === id) add(`question:${q.id}`);
  for (const t of src.tickets) if (names(t)) add(`ticket:${t.id}`);
  for (const f of src.features) if (names(f)) add(`feature:${f.id}`);
  const own = v.subject?.kind === 'item' && /^ticket:(.+)$/.exec(String(v.subject.ref ?? ''));
  if (own) add(`ticket:${own[1]}`);
  for (const r of src.turnRefs.get(id) ?? []) {
    const m = /^([a-z]+):(.+)$/.exec(String(r));
    if (!m) continue;
    const [, kind, x] = m;
    if (['ticket', 'question', 'chore', 'pr'].includes(kind)) add(`${kind}:${x}`);
    else if (kind === 'branch' && threadChoreSlug(x)) add(`chore:${threadChoreSlug(x)}`);
    else if (kind === 'act' && threadChoreSlug(src.startOf.get(x)?.refs?.[0])) add(`chore:${threadChoreSlug(src.startOf.get(x).refs[0])}`);
  }
  return out;
}
// What threadNamerLive knows, once per pass. The tick (kit-178) gives its chore facts and PR list:
// a chore is live while cf lists it open, a PR while the list has it, as before the split. A page
// read has neither fresh (cf is null before the first tick and stale after it; only chore- PRs are
// in it), so it passes cf null and prs null: a chore is then live until the log ends it (its merge or
// drop since its latest chore-start, causeNow) and a PR is always live, so nothing reads as ended
// from a guess.
export function threadNamerContext(cf, prs, src) {
  const openChores = cf ? new Set((cf.open ?? []).map((c) => `chore-${c?.slug}`)) : null;
  const lastStart = (b) => src.starts.filter((a) => a.refs?.[0] === b).map((a) => a.created_at).sort().at(-1) ?? null;
  return {
    chore: openChores ? (b) => openChores.has(b) : (b) => { const c = causeNow(b.replace(/^chore-/, 'chore:'), lastStart(b)); return !c || c.state === 'open'; },
    openQ: new Set(src.questions.filter((q) => q.status === 'open').map((q) => q.id)),
    prNames: prs ? new Set(prs.flatMap((p) => [p.head, ...(p.number === null ? [] : [String(p.number)])])) : null,
  };
}
// Whether one thing that names a thread is live: a ticket still being worked (untrackedLiveTicket), an
// open question, an open chore (ctx.chore), an open PR (any, when the list isn't known), and any
// feature.
export function threadNamerLive(x, ctx) {
  const i = x.indexOf(':');
  const kind = x.slice(0, i);
  const v = x.slice(i + 1);
  if (kind === 'ticket') return untrackedLiveTicket(v);
  if (kind === 'question') return ctx.openQ.has(v);
  if (kind === 'chore') return ctx.chore(`chore-${v}`);
  if (kind === 'pr') return ctx.prNames ? ctx.prNames.has(v) : true;
  return kind === 'feature';
}
// The open threads idle past the hours, each with whether something live names it (the thread row)
export function untrackedThreadFacts(cf, prs, now) {
  const src = threadNamerSources();
  const ctx = threadNamerContext(cf ?? {}, prs ?? [], src);
  const cut = Date.parse(now) - untrackedHours() * 3600000;
  const objects = readLog().objects;
  const decisions = logObjects('decision').filter((d) => !correctionOf(d));
  return threadViews(objects).filter((v) => v.status === 'open' && !v.ready && v.waiting === 'owner' && v.subject?.kind !== 'artifact' && Date.parse(v.activity_at) < cut).map((v) => ({ id: v.id, title: v.title, activity_at: v.activity_at, named: threadNamers(v, src).some((x) => threadNamerLive(x, ctx)) || untrackedDecided(v, objects.get(v.id), decisions) }));
}
// Whether a decision tracks a thread (the thread row): one not corrected whose refs name it (the id, or
// thread:<id>) and that was logged after the owner's last word in it: the thread's start, an owner turn,
// the owner's answer to a question asked in it, a resolve or reopen. It is the supervisor's record of what
// answers the thread (a fix already merged, say); a word of the owner's after it makes the thread
// untracked again, and a supervisor's turn doesn't. Its words alone never count: one that only mentions
// the thread ("<t-id> can wait") tracks nothing. raw: the thread's log object, for its resolve and reopen lines.
export function untrackedDecided(v, raw, decisions) {
  const words = [
    v.created_at,
    ...v.turns.filter((u) => u.by === 'owner').map((u) => u.at),
    ...v.questions.filter((q) => q.status === 'answered').map((q) => q.answered_at),
    ...(raw?.updates ?? []).filter((u) => u.status !== undefined).map((u) => u.at),
  ].map((x) => Date.parse(x)).filter((n) => !Number.isNaN(n));
  const since = Math.max(...words);
  return decisions.some((d) => Date.parse(d.created_at) > since && (d.refs ?? []).some((r) => r === v.id || r === `thread:${v.id}`));
}
// The open questions, each with whether every name it waits on has ended (the question row). Not a detail
// question: it waits on nothing, and once its ticket ends it leaves the Inbox on its own (detailClosed), so
// "withdraw" would be wrong advice (#961 round 25, AV)
export function untrackedQuestionFacts(cf, names) {
  const openChores = new Set((cf?.open ?? []).map((c) => `chore-${c?.slug}`));
  const ended = (n) => {
    if (tickets().has(n)) return !untrackedLiveTicket(n);
    const cm = /^chore-[a-z0-9][a-z0-9-]*$/.exec(n);
    if (cm) {
      if (names.has(n)) return !openChores.has(n);
      return logObjects('act').some((a) => a.class === 'merge-chore' && !correctionOf(a) && (a.refs ?? []).includes(n)) || logObjects('decision').some((d) => d.class === 'chore-drop' && !correctionOf(d) && choreDropNames(d, n));
    }
    const g = logGet(n);
    if (g?.type === 'goal') return goalMode(g) === 'let-go';
    return false;
  };
  return questions().filter((q) => q.status === 'open' && !q.detail).map((q) => {
    const ns = [...new Set([q.ticket, ...(Array.isArray(q.blocks) ? q.blocks : []), ...(Array.isArray(q.approves) ? q.approves : [])].filter((x) => typeof x === 'string' && x))];
    return { id: q.id, names: ns, ended: ns.length > 0 && ns.every(ended) };
  });
}
// The tick's read (observe-metrics alone): cf is the chore facts observe-metrics read this tick (null:
// no common dir or main ref, and then nothing is written and the last file stands)
export function readUntracked(cf) {
  if (!cf || !commonDir) return null;
  let prev = null;
  try { prev = readJson(UNTRACKED_CACHE()); } catch {}
  if (!isObj(prev) || prev.untracked !== 1) prev = null;
  const main = loadSettings().main_branch;
  const names = new Map();
  for (const l of (git(['for-each-ref', '--format=%(refname)%09%(objectname)', 'refs/heads', 'refs/remotes/origin'], mainRoot) ?? '').split('\n').filter(Boolean)) {
    const [ref, sha] = l.split('\t');
    const m = /^refs\/(heads|remotes\/origin)\/(.+)$/.exec(ref);
    if (!m || (m[1] !== 'heads' && m[2] === 'HEAD')) continue;
    const e = names.get(m[2]) ?? {};
    e[m[1] === 'heads' ? 'local' : 'origin'] = sha || true;
    names.set(m[2], e);
  }
  const starts = choreLatest();
  const mref = mainRef();
  const merged = new Set(mref ? (git(['for-each-ref', `--merged=${mref}`, '--format=%(objectname)', 'refs/heads', 'refs/remotes/origin'], mainRoot) ?? '').split('\n').filter(Boolean) : []);
  const branches = [...names].sort(([a], [b]) => a.localeCompare(b)).map(([name, where]) => untrackedBranchFacts(name, where, cf, starts, main, merged));
  const wtDir = realPath(path.join(mainRoot, '.worktrees'));
  const worktrees = worktreeRecords(repo('home')).filter((w) => path.dirname(w.path) === wtDir).map((w) => {
    const name = path.basename(w.path);
    return { name, branch: w.branch ? w.branch.replace(/^refs\/heads\//, '') : null, accounted: untrackedWorktreeAccounted(name, w) };
  });
  // the open PRs: forge git's texts, else the list chore-facts just read (memoised: no second gh
  // call); a fork's PR is the outside-PR review's, never an item; null when the list failed
  let prs;
  if (loadSettings().forge === 'git') prs = prTexts().map((p) => ({ head: p.headRefName, number: null }));
  else {
    const o = homePrList('open', 'number,url,headRefName,createdAt,isCrossRepository', 1000);
    prs = o && o.filter((p) => isObj(p) && p.isCrossRepository !== true && typeof p.headRefName === 'string').map((p) => ({ head: p.headRefName, number: p.number }));
  }
  const now = nowIso();
  const threads = untrackedThreadFacts(cf, prs, now);
  const qs = untrackedQuestionFacts(cf, names);
  const file = { untracked: 1, at: now, prs_unread: prs === null, items: untrackedItems({ branches, worktrees, prs, threads, questions: qs }, prev, now) };
  writeJson(UNTRACKED_CACHE(), file);
  return file;
}
// The untracked-work findings (collectMetrics): one per item in the file past the hours since its
// first_seen; none on a question owner-question-waiting already raises (waitingQs). now: ms. An item a
// chore move lists in covered_by (C2, C2b, C3, C4: covers, subject to move) is high, so moveFindings
// raises no move-stalled beside it, and is raised as soon as that move is stalled, standing in for it
// from the start; every other item is medium.
export function untrackedFindings(file, hours, waitingQs, now, covers = new Map()) {
  const out = [];
  for (const x of Array.isArray(file?.items) ? file.items : []) {
    if (!isObj(x) || typeof x.subject !== 'string' || Number.isNaN(Date.parse(x.first_seen))) continue;
    if (x.kind === 'question' && waitingQs.has(x.name)) continue;
    const mv = covers.get(x.subject) ?? null;
    if (now - Date.parse(x.first_seen) <= hours * 3600000 && !(mv && moveFlag(mv).flag === 'stalled')) continue;
    out.push({ severity: mv ? 'high' : 'medium', kind: 'untracked-work', subject: x.subject, detail: String(x.why ?? ''), suggestion: String(x.command ?? '') });
  }
  return out;
}
// The chore moves that list an untracked-work cover, by its subject (choreMoves: the same memo
// nextMoves reads, so moveFindings sees the same covers)
export const untrackedCovers = () => new Map([...choreMoves(), ...threadMoves()].flatMap((m) => (m.covered_by ?? []).filter((c) => c.kind === 'untracked-work').map((c) => [c.subject, m])));
// run/cache/untracked.json as the last tick wrote it, or null (never ticked, unreadable, another shape)
export const untrackedFacts = () => memo('untracked-facts', () => {
  try { const j = readJson(UNTRACKED_CACHE()); return isObj(j) && j.untracked === 1 && Array.isArray(j.items) ? j : null; } catch { return null; }
});
// untracked-work end
