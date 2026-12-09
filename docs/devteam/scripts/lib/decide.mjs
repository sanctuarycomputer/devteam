/* imports start */
import fs from 'node:fs';
import path from 'node:path';
import { BROWSER_KEY } from './browser.mjs';
import { CLASS_WORDS } from './links.mjs';
import { CREDENTIALS_REFUSED } from './links.mjs';
import { DECLINING_LABEL } from './log-sync.mjs';
import { DRAIN_RETIRED } from './log.mjs';
import { GOAL_CHANGE_FIELDS } from './log-sync.mjs';
import { GOAL_MET_CHECK_CHOICES } from './goals.mjs';
import { GOAL_MET_CHOICES } from './goals.mjs';
import { HIDDEN_CHARS } from './secrets.mjs';
import { LINE_MAX } from './log.mjs';
import { LINK_ID } from './links.mjs';
import { LINK_KINDS } from './links.mjs';
import { MAX_SECRETS } from './secrets.mjs';
import { MEASURE_SOURCES } from './goals.mjs';
import { OUTCOME_MAX } from './threads.mjs';
import { OWNER_ACTS } from './links.mjs';
import { OWNER_WORDS_MAX } from './log-sync.mjs';
import { PLANNER_OPEN_MAX } from './threads.mjs';
import { PLANNER_TURNS_MAX } from './threads.mjs';
import { PREVIEW_NAME } from './previews.mjs';
import { QUESTION_KINDS } from './state.mjs';
import { RUNG } from './links.mjs';
import { SCHEMA } from './state.mjs';
import { STUCK_CLASS } from './next-moves.mjs';
import { TURN_ENCODED_MAX } from './threads.mjs';
import { TURN_ID } from './threads.mjs';
import { TURN_MAX } from './threads.mjs';
import { UNSAFE_TEXT } from './links.mjs';
import { UNSAFE_TEXT_ALL } from './links.mjs';
import { acceptReviewResult } from './canvas-command.mjs';
import { ackFromAnswer } from './metrics.mjs';
import { activeTickets } from './graph.mjs';
import { allArtifacts } from './artifact-notes.mjs';
import { allowedCommand } from './secrets.mjs';
import { appendLog } from './log-sync.mjs';
import { appendWords } from './log-sync.mjs';
import { approvesNothing } from './world-model.mjs';
import { artifactLinksMoved } from './log-sync.mjs';
import { asList } from './state.mjs';
import { askAcks } from './metrics.mjs';
import { askApprovalRecommendation } from './world-model.mjs';
import { blocksOpenIncident } from './questions.mjs';
import { byTime } from './log-sync.mjs';
import { calls } from './log-sync.mjs';
import { canonical } from './settings.mjs';
import { capBytes } from './threads.mjs';
import { capBytes300 } from './observe.mjs';
import { checkLine } from './log.mjs';
import { choreOutside } from './reviews.mjs';
import { choreSlug } from './goals.mjs';
import { citing } from './questions.mjs';
import { correctionOf } from './log-sync.mjs';
import { declinedSensors } from './sensors.mjs';
import { defaultGap } from './questions.mjs';
import { die } from './base.mjs';
import { doorCovers } from './log-sync.mjs';
import { dropLogCache } from './log-sync.mjs';
import { droppedPaths } from './sessions.mjs';
import { droppedWords } from './sessions.mjs';
import { encodedBytes } from './threads.mjs';
import { escRe } from './graph.mjs';
import { filesFlag } from './hub/operator.mjs';
import { flagNum } from './state.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { forecastText } from './goals.mjs';
import { git } from './base.mjs';
import { goalAtTarget } from './goals.mjs';
import { goalChangeMissing } from './log-sync.mjs';
import { goalCheck } from './goals.mjs';
import { goalForecast } from './goals.mjs';
import { goalMetApply } from './goals.mjs';
import { goalMetBasis } from './goals.mjs';
import { goalMetPlan } from './goals.mjs';
import { goalMetReadingWords } from './goals.mjs';
import { goalMetWording } from './goals.mjs';
import { goalOrderRefusal } from './log-sync.mjs';
import { goalReadings } from './goals.mjs';
import { handChecksOwed } from './goals.mjs';
import { hasCredentials } from './links.mjs';
import { hashHolds } from './log-sync.mjs';
import { inboxRanks } from './questions.mjs';
import { incidentSeverity } from './sensors.mjs';
import { isDoorQuestion } from './log-sync.mjs';
import { isIncident } from './sensors.mjs';
import { isObj } from './canvas-command.mjs';
import { isSetAsideLabel } from './metrics.mjs';
import { jsonDuplicateKeys } from './settings.mjs';
import { ladder } from './links.mjs';
import { landedSha } from './graph.mjs';
import { lineFits } from './log-sync.mjs';
import { linkAnswerCovers } from './settings.mjs';
import { linkFieldChanges } from './settings.mjs';
import { linkFields } from './links.mjs';
import { listFlag } from './state.mjs';
import { loadSettings } from './settings.mjs';
import { logFileFor } from './log.mjs';
import { logGet } from './log-sync.mjs';
import { logLineFor } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { logWriter } from './log.mjs';
import { mainRef } from './log.mjs';
import { mainSettings } from './reviews.mjs';
import { markThreadWorking } from './threads.mjs';
import { markedRead } from './log-sync.mjs';
import { measureGaps } from './goals.mjs';
import { measureOf } from './goals.mjs';
import { migrationsSince } from './remediation.mjs';
import { milestoneGaps } from './goals.mjs';
import { nameThere } from './log-sync.mjs';
import { namingOf } from './threads.mjs';
import { notAnswerMark } from './log-sync.mjs';
import { nowIso } from './base.mjs';
import { nudgeSupervisor } from './sessions.mjs';
import { out } from './base.mjs';
import { ownEntry } from './canvas-command.mjs';
import { ownerAnswerOf } from './log-sync.mjs';
import { ownerChannel } from './log.mjs';
import { ownerTurnProofProblem } from './sessions.mjs';
import { ownerWriter } from './log.mjs';
import { ownerWroteSince } from './log-sync.mjs';
import { ownersKind } from './settings.mjs';
import { parseSecretSource } from './secrets.mjs';
import { parseSink } from './secrets.mjs';
import { pendingDefaultWhy } from './log-sync.mjs';
import { pendingOwnerWords } from './log-sync.mjs';
import { pendingTurns } from './log-sync.mjs';
import { pendingWhere } from './log-sync.mjs';
import { pickLabelMax } from './log-sync.mjs';
import { pickLineBytes } from './log-sync.mjs';
import { pinReview } from './canvas-command.mjs';
import { planFeature } from './log.mjs';
import { plannerDefaultWait } from './log-sync.mjs';
import { plannerLinkRef } from './log.mjs';
import { plannerQuestionMoved } from './log-sync.mjs';
import { plannerSeen } from './log-sync.mjs';
import { plannerWaitFrom } from './log-sync.mjs';
import { plannerWaitOf } from './log-sync.mjs';
import { planners } from './panes.mjs';
import { plural } from './questions.mjs';
import { positional } from './state.mjs';
import { projectInRepo } from './state.mjs';
import { proofBody } from './hub/operator.mjs';
import { questionAbout } from './questions.mjs';
import { questionView } from './log-sync.mjs';
import { questions } from './log-sync.mjs';
import { quoteData } from './links.mjs';
import { readLog } from './log-sync.mjs';
import { readPreviews } from './previews.mjs';
import { recurringBlocks } from './recurring.mjs';
import { recurringDeclinedText } from './recurring.mjs';
import { recurringDeclines } from './recurring.mjs';
import { recurringEntryProblems } from './recurring.mjs';
import { recurringReask } from './recurring.mjs';
import { recurringRegistry } from './state.mjs';
import { redactClaimLinks } from './log-sync.mjs';
import { redactUrl } from './links.mjs';
import { registryAttestText } from './goals.mjs';
import { registryProblems } from './links.mjs';
import { releasesOnMerge } from './sensors.mjs';
import { remediationDenied } from './remediation.mjs';
import { remediationDeniedWords } from './remediation.mjs';
import { remediationEntryHash } from './remediation.mjs';
import { remediationHold } from './remediation.mjs';
import { remediationHoldWords } from './remediation.mjs';
import { remediationOf } from './remediation.mjs';
import { repoOfTicketLink } from './repos.mjs';
import { rest } from './state.mjs';
import { reviewDraftFile } from './lens.mjs';
import { rungFor } from './trust.mjs';
import { sameAnswer } from './questions.mjs';
import { sawOpen } from './log-sync.mjs';
import { searchIndex } from './observe.mjs';
import { searchSimilar } from './observe.mjs';
import { secretSourceRoot } from './secrets.mjs';
import { seenPlaces } from './log-sync.mjs';
import { sessionLive } from './responder.mjs';
import { setDieThrows } from './base.mjs';
import { sevScope } from './sensors.mjs';
import { sharesWork } from './questions.mjs';
import { shq } from './scores.mjs';
import { sourceStoreFile } from './secrets.mjs';
import { spentOn } from './log-sync.mjs';
import { subjectIds } from './threads.mjs';
import { supervisorOnly } from './log.mjs';
import { textOf } from './observe.mjs';
import { threadLog } from './log-sync.mjs';
import { threadQuestion } from './threads.mjs';
import { threadTitle } from './threads.mjs';
import { threadViews } from './threads.mjs';
import { threadsNeedGateway } from './hub/operator.mjs';
import { tickets } from './graph.mjs';
import { trustEvidence } from './trust.mjs';
import { turnAt } from './log-sync.mjs';
import { turnPos } from './log-sync.mjs';
import { turnUses } from './threads.mjs';
import { uncapped } from './threads.mjs';
import { unseenTurn } from './log-sync.mjs';
import { upkeepAllows } from './chore-idle.mjs';
import { warn } from './base.mjs';
import { wordsLines } from './log-sync.mjs';
import { wordsStdin } from './base.mjs';
import { wordsTooLong } from './log-sync.mjs';
import { worldFileFails } from './pr-checks.mjs';
import { writerClass } from './log.mjs';
/* imports end */
export function openQuestion(id, okStatuses = ['open']) {
  const q = logGet(id);
  if (!q || q.type !== 'question') die(`no question ${id}`);
  const v = questionView(q);
  if (!okStatuses.includes(v.status)) die(`${id} is already ${v.status}`);
  return v;
}

// A flag whose value is JSON (`--choices '[…]'`); undefined when absent.
export function jsonFlag(name) {
  const v = flagStr(name);
  if (v === undefined) return undefined;
  try { return JSON.parse(v); } catch (e) { return die(`--${name} is not valid JSON: ${e.message}`); }
}
// --change '{…}': the exact goal fields a goal-change question proposes. Every goal-change question
// but a clarification (and an --order one) names its goal and its change, so the owner's Yes can be
// applied as it stands (goalChangeMissing, goalChangeUnfit).
export function goalChangeFlag(cls, kind) {
  const c = jsonFlag('change');
  const goal = flagStr('goal');
  if (c === undefined && (cls !== 'goal-change' || (!goal && kind === 'clarification'))) return undefined;
  if (c !== undefined && (cls !== 'goal-change' || !goal)) die('--change belongs on a goal-change question with --goal');
  const missing = goalChangeMissing({ class: cls, goal, change: c }, goal);
  if (missing === 'goal') die('a goal-change question names its goal and the exact change, or the owner\'s Yes can\'t be applied and they are asked again: add --goal <g-id> --change \'{"<field>": …}\' (one question carries every field that changes, a measure and its milestones together), or --order \'["g-…","g-…"]\' for the order of several. If no goal\'s fields change, leave off --class goal-change');
  if (c === undefined) die('a goal-change question about a goal says the exact change: --change \'{"milestones": […]}\' (its answer authorises that and nothing else)');
  const bad = isObj(c) ? Object.keys(c).filter((k) => !GOAL_CHANGE_FIELDS.includes(k)) : [];
  if (missing || bad.length) die(`--change sets goal fields (${GOAL_CHANGE_FIELDS.join(', ')})${bad.length ? `; not ${bad.join(', ')}` : ''}`);
  const g = logGet(goal);
  if (g?.type !== 'goal') die(`--goal ${goal}: no such goal, so goal set could never apply this goal-change question's answer`);
  const unfit = goalChangeUnfit(g, c);
  if (unfit) die(unfit);
  return c;
}
// Why change c, applied to goal g as goal set --approved writes it, would need the owner again (null
// when it wouldn't): the log refuses its line, or it leaves the goal with a gap it doesn't have now (a
// new target above old milestones, a measure given in part: each field is set whole). A new measure's
// milestones aren't held to the old measure's baseline.
export function goalChangeUnfit(g, c) {
  const errs = checkLine(JSON.parse(JSON.stringify(logLineFor({ type: 'goal', op: 'set', id: g.id, ...c }, 'supervisor', g.id))), logFileFor('supervisor', 'goal'));
  if (errs.length) return `a goal-change question's --change can't be applied as it is: ${errs.join('; ')}`;
  const gaps = (x) => [...measureGaps(measureOf(x)), ...milestoneGaps(x, ...(c.measure ? [null] : []))];
  const had = new Set(gaps(g).map((x) => gapKey(x, g)));
  const next = { ...g, ...c };
  const left = gaps(next).filter((x) => !had.has(gapKey(x, next)));
  return left.length ? `this goal-change question's --change would leave ${g.id} needing another question: put the rest in the same --change (each field is set whole, so a measure or a list is given in full):\n  - ${left.join('\n  - ')}` : null;
}
// A gap read by what it is about, not where it sits: "milestone 2" or "precondition 3" as that
// milestone's title or that precondition's text, so a list renumbered by the change keeps its gaps.
// An untitled milestone, or a number the goal doesn't have, stays its number.
export const gapKey = (x, g) => {
  const ms = (n) => { const t = g.milestones?.[Number(n) - 1]?.title; return typeof t === 'string' && t ? JSON.stringify(t) : n; };
  const pre = (n) => { const t = g.preconditions?.[Number(n) - 1]; return typeof t === 'string' && t ? JSON.stringify(t) : n; };
  return x.replace(/\bmilestones (\d+) and (\d+)/g, (m, a, b) => `milestones ${ms(a)} and ${ms(b)}`).replace(/\b(milestone|precondition) (\d+)/g, (m, w, n) => `${w} ${(w === 'milestone' ? ms : pre)(n)}`);
};
// --order '["g-…",…]': the goal order a goal-change question proposes, about no one goal (its
// answer authorises goal order --approved, exactly that order); undefined when absent.
export function goalOrderFlag(cls) {
  const o = jsonFlag('order');
  if (o === undefined) return undefined;
  if (cls !== 'goal-change') die('--order belongs on a goal-change question (--class goal-change)');
  if (flagStr('goal') !== undefined) die('--order proposes the order of several goals: it takes no --goal (the order names its goals)');
  if (flagStr('change') !== undefined) die('--order is the whole change: it takes no --change');
  if (!Array.isArray(o) || o.some((x) => typeof x !== 'string')) die('--order is a JSON list of goal ids: \'["g-…","g-…"]\'');
  if (o.length < 2) die('--order puts at least two goals in order; one goal\'s priority is a goal-change with --goal and --change');
  const why = goalOrderRefusal(o, readLog().byType.get('goal') ?? []);
  if (why) die(`--order: ${why}`);
  if (String(ownerText(flagStr('context')) ?? '').includes('The order proposed:')) die('--order: the kit writes "The order proposed:" itself, from the order; leave it out of --context');
  if (!flagStr('recommendation')?.trim()) die('a goal-change --order question recommends the order (--recommendation "Yes, this order"): only the owner\'s answer with it approves');
  return o;
}
// The order in the owner's words, written into the question's context (which its hash covers).
// Each title on one line: a title can't add lines (or a list of its own) to what the owner reads.
export const goalOrderText = (ids, titleOf = (id) => logGet(id)?.title ?? id) => ['The order proposed:', ...ids.map((id, i) => `${i + 1}. ${String(titleOf(id)).replace(/\s+/g, ' ').trim()} (${id})`), 'Goals left out keep their order after these.'].join('\n');
// --stake and --urgency on ask and rate: 1, 2 or 3 each; undefined when not given.
export function ratingFlags() {
  const r = {};
  for (const k of ['stake', 'urgency']) {
    if (flags[k] === undefined) continue;
    r[k] = flagNum(k);
    if (![1, 2, 3].includes(r[k])) die(`--${k} is 1, 2 or 3 (supervisor.md §6)`);
  }
  return r;
}
export const idsFlag = (k) => [...new Set(asList(flags[k]).flatMap((x) => String(x).split(',')).map((x) => x.trim()).filter(Boolean))];
// What ask and rate check before a question says it settles others. settles is the whole list it
// would carry, added the ids new on this line, self the question's own id (null when new).
export function settleChecks({ self, kind, stake, settles, added, settlesIf, choices, about }) {
  if (!settles.length) return;
  if (['review', 'owner-action', 'goal-approval', 'trust'].includes(kind)) die(`a ${kind} question settles no others: --settles is for a decision whose answer makes other questions unnecessary`);
  if (stake !== 3) die('a question that settles others is one the work turns on: --stake 3 (supervisor.md §6)');
  if (!settlesIf) die('--settles needs --settles-if "<the answer that settles them>"');
  if ((choices ?? []).length && !choices.some((c) => sameAnswer(c.label, settlesIf))) die(`--settles-if "${settlesIf}" is none of the choices (${choices.map((c) => c.label).join(', ')})`);
  if (settles.length > 20) die('--settles names at most 20 questions');
  const all = new Map(logObjects('question').map((x) => [x.id, x]));
  for (const id of added) {
    if (id === self) die(`--settles ${id}: a question can't settle itself`);
    const x = all.get(id);
    if (!x) die(`--settles ${id}: no such question`);
    const v = questionView(x);
    if (v.status !== 'open') die(`--settles ${id}: it is already ${v.status}`);
    if (!sharesWork(about, questionAbout(v))) die(`--settles ${id}: it is about another goal or feature; a question settles only questions about its own (name the goal on both with --goal, or the ticket)`);
    // a cycle: the question it would settle already settles this one, directly or through others
    const seen = new Set();
    const reaches = (y) => y === self || (!seen.has(y) && (seen.add(y), (all.get(y)?.settles ?? []).some(reaches)));
    if (self && reaches(id)) die(`--settles ${id}: ${id} already settles ${self}; two questions can't settle each other`);
  }
}
// A rating the kit will count for less than it says, or that contradicts the question: said once, on stderr.
export function ratingWarnings({ stake, urgency, blocks, def }) {
  if (urgency === 3 && !def && !(blocks ?? []).some((b) => activeTickets().has(b) && !landedSha(b)) && !blocksOpenIncident(blocks)) warn('urgency 3 says work is stopped on it now: it counts as 3 only while --blocks names a ticket that is waiting or an open incident, or the question has a default; this one counts as 2');
  if (stake === 3 && def) warn('a question the work turns on (stake 3) shouldn\'t go ahead by default');
}
export function cmdAsk() { const q = askLine(); if (!q.dry) { out(q.id); plannerNamesAsked(q); } }
// fix 16 (review final-h fix 2): a planner's question asked while its own thread (planner:<feature>)
// is open is named there at once, by the planner's own turn (--refs question:<qid>), so the owner's
// compose box there shows it as the answering chip (answeringChip) without the planner having to
// remember. A thread already holding PLANNER_TURNS_MAX of its turns unread, or a turn that won't
// write, leaves the question asked and says so: the planner names it with thread reply.
export function plannerNamesAsked(line) {
  // the line as appendLog returned it (its writer as by)
  const q = { ...line, created_by: line?.created_by ?? line?.by };
  if (writerClass(q.created_by) !== 'planner' || typeof q.id !== 'string') return;
  try {
    const objects = threadLog().objects;
    const ref = `planner:${planFeature(q.created_by)}`;
    const t = [...objects.values()].find((o) => o.type === 'thread' && o.status !== 'resolved' && isObj(o.subject) && o.subject.ref === ref);
    if (!t) return;
    const seen = seenPlaces(objects);
    const unseen = [...objects.values()].filter((o) => o.type === 'turn' && o.thread === t.id && o.created_by === q.created_by && unseenTurn(o, seen)).length;
    if (unseen >= PLANNER_TURNS_MAX) return void warn(`${q.id} is asked, but not named in ${t.id}: ${unseen} of your turns there wait for the supervisor's kit to read them; once it has, thread reply ${t.id} "<the question>" --refs question:${q.id}`);
    // the words cut to a turn's limit by characters (never mid-character), so the line always takes them
    const whole = [...`Asked you in the Inbox: ${String(q.question ?? '').replace(/\s+/g, ' ').trim()}`];
    let words = whole.join('');
    for (let n = whole.length; Buffer.byteLength(words) > TURN_MAX || encodedBytes(words) > TURN_ENCODED_MAX; n -= 8) words = `${whole.slice(0, n).join('')}…`;
    setDieThrows((true));
    const u = appendLog({ type: 'turn', thread: t.id, text: words, refs: [`question:${q.id}`] }, q.created_by);
    out(`named in ${t.id} (${u.id})`);
  } catch (e) {
    warn(`${q.id} is asked, but couldn't be named in your thread (${e?.message ?? e}): thread reply <t-id> "<the question>" --refs question:${q.id}`);
  } finally { setDieThrows((false)); }
}
// Every check and refusal ask makes, and the line it writes. thread ask calls it with the thread the
// question is asked in; nothing else about the question differs.
// Before a question goes to the owner: standing rules and earlier answers that look like it, on
// stderr. Alike means the rule or question has 60% of this one's words, and a third of the score
// this one would get against itself (on a small project, words only this one has weigh most). A
// rule the owner gave for this class settles it (decide --approved k-…); any other rule,
// and every earlier answer, is for the recommendation and approves nothing. The kit's own wordings
// (goal-met, registry attestations, reviews, goal approvals, the stuck-work digest) are alike by
// design and skipped.
export const KIT_WORDED = (cls, kind) => ['goal-met', 'registry-attest', 'stuck-work'].includes(cls) || ['review', 'goal-approval'].includes(kind);
// The reasons (constitution.md's table) that make a call the owner's even where it would be the
// supervisor's own (supervisor.md §6). low-confidence and below-rung aren't: on its own call the
// supervisor decides and says how sure it is.
export const OWNERS_REASONS = ['owner-only', 'one-way-door', 'missing-info', 'goals-conflict', 'goal-ambiguity', 'escalated', 'serves-no-goal'];
// Constitutional classes with a case a process doc keeps for the owner each time, so a question in
// them is never refused as the supervisor's own: a lighter review depth is tried only with the owner's
// yes for that trial (quality.md §3, asked with reason owner-only), and a single goal is parked only
// by asking the owner (planning.md §1; the engine refuses the supervisor's park).
export const OWNER_ASKED = { 'improvement-trial': 'quality.md §3, Review depth', 'goal-hold': 'planning.md §1, parking a single goal' };
// The kit can't tell a review-depth trial from any other improvement-trial by class, so it reads the
// words: one that lowers review depth cites the owner's yes (--approved), or marks a lighter ticket
// under a trial that did (--refs <that trial's decision or act>: one approved itself, or one carrying
// out an approved decision). Every other trial stays the supervisor's own.
export const REVIEW_DEPTH = /review[- ]depth|lighter (review|depth|ticket)|skip(s|ping)? (the )?(separate )?(spec|plan|task)( and (spec|plan|task))*,? (and task )?reviews?/i;
export function reviewDepthNeedsYes(what, approved, refs, verbNow) {
  if (!REVIEW_DEPTH.test(String(what ?? ''))) return;
  // the owner's yes (their answer is the recommendation) to a question about a review-depth trial
  const depthYes = (qid) => { const q = logGet(qid ?? ''); if (q?.type !== 'question' || !REVIEW_DEPTH.test(String(q.question ?? ''))) return false; const v = questionView(q); return v.status === 'answered' && !!v.matched; };
  if (approved) {
    if (!depthYes(approved)) die(`${approved} is not the owner's yes to a review-depth trial: a lighter review depth is tried only with their yes for that trial (quality.md §3, Review depth), so ask them about this one (ask --class improvement-trial --reasons owner-only --no-default "…")`);
    return;
  }
  // a lighter ticket's mark: an act naming its ticket and the trial it runs under, a trial the owner
  // said yes to (its decision, an act approved itself, or one carrying out such a decision) and has
  // not corrected. A new trial citing an old one is never covered: a yes to one trial is never a yes
  // to the next.
  const trialOf = (o) => (o?.class !== 'improvement-trial' || correctionOf(o) ? null : o.type === 'decision' ? o : o.type === 'act' ? (o.decision ? trialOf(logGet(o.decision)) : o) : null);
  const yesTrial = (o) => { const t = trialOf(o); return !!t && depthYes(t.approved_by) && (REVIEW_DEPTH.test(String(t.what ?? '')) || REVIEW_DEPTH.test(String(o.what ?? ''))); };
  // a mark says what one ticket does, never that the trial grows or stays (that is a new question)
  const widens = /\b(every|all|standing|keep|keeps|kept|extend|extends|widen|widens|permanent|for good)\b/i.test(String(what ?? ''));
  if (verbNow === 'act' && !widens && refs.filter((r) => tickets().has(r)).length === 1 && refs.some((r) => yesTrial(logGet(r)))) return;
  die('this improvement-trial lowers review depth, which the owner rules on for each trial (quality.md §3, Review depth): ask them first (ask --class improvement-trial --reasons owner-only --no-default "…"), then cite their answer with --approved <qid>; a lighter ticket\'s mark is an act naming the ticket and the approved trial\'s decision or act in --refs');
}
// A decision the owner has made is never put to them again (supervisor.md §6): ask refuses a
// question as close as those above to one the owner answered (their own line, bound to the question
// as asked; never a default or an open one) about the same work: a ticket or incident both name, or
// the same goal or feature, and neither about other tickets; or neither about any work at all.
// --new-because says what materially changed, and the owner reads it first. Not for the questions
// whose answers lapse by design (a trust step's evidence, an incident's fix, a remediation's window,
// a sensor's token, asked again only after the owner's own sensor reconsider),
// nor for the kit's own wordings, nor for an answer already spent: one answer approves one call (one
// per item it approves), so a yes that approved its call can't be cited again, and the next call of
// the kind is a new question (the warning below still shows the earlier answer). A one-way door is
// never spent: it covers each plan inside it.
export const REASK_EXEMPT = (cls, kind) => KIT_WORDED(cls, kind) || !['owner-decision', 'one-way-door', 'owner-action'].includes(kind) || ['incident-fix', 'production-remediation'].includes(cls);
// An answer settles a question in its own class (an answer in another class can't be cited for this
// one: the kit refuses it, so asking in the right class is no re-ask), or a one-way door's answer
// settles a door asked again in any shape: what the owner was re-asked here.
// Every class ask accepts: the constitution's ladder, constitutional and owner-only classes, and the kit's own words.
export const knownClasses = () => new Set([...Object.keys(ladder().classes ?? {}), ...(ladder().constitutional ?? []), ...(ladder().owner_only ?? []), ...Object.keys(CLASS_WORDS)]);
// An answer's class as the re-ask guard reads it: a class ask now refuses (a supervisor's own word from
// before, such as licence or product) is none. Such a decision is asked again with no class, and its
// earlier answer must still settle it (supervisor.md §6: never ask the owner a decision they made).
export const settledClassOf = (c) => (c != null && knownClasses().has(c) ? c : null);
export const settlesClass = (v, cls, kind) => settledClassOf(v.class) === (cls ?? null) || (isDoorQuestion(v) && (isDoorQuestion({ kind, class: cls }) || !cls || cls === 'approve-plan'));
export function sameWork(a, b) {
  // a request for secrets is about what it asks for: the same secret to the same place, or not the same
  const sinks = (x) => (x.secrets ?? []).map((y) => `${y.name}\n${y.sink}`);
  if (sinks(a).length || sinks(b).length) return sinks(a).some((y) => sinks(b).includes(y));
  // a question pinned to a text (a draft's blob, an artifact's hash) is about that text: a new draft is a new decision
  const pins = (x) => ((x.id ? logGet(x.id)?.links : x.links) ?? []).filter(isObj).map((l) => l.blob ?? l.sha256).filter(Boolean);
  if (pins(a).length || pins(b).length) { if (!pins(a).some((y) => pins(b).includes(y))) return false; }
  const ta = [a.ticket, ...(a.blocks ?? [])].filter(Boolean);
  const tb = [b.ticket, ...(b.blocks ?? [])].filter(Boolean);
  if (ta.some((x) => tb.includes(x))) return true;
  // about two different tickets: two decisions (a question that only blocks a ticket may still be the goal's)
  if (a.ticket && b.ticket) return false;
  if (!ta.length && !tb.length && !a.goal && !b.goal) return true;
  if (a.goal && a.goal === b.goal) return true;
  return sharesWork(questionAbout(a), questionAbout(b));
}
// The search above finds questions alike enough to mention; a refusal needs more: the two questions
// themselves (not their context) share most of their words, every word counted whole ("v0.3.0" and
// "v0.4.0", "UK" and "US" differ), only the glue words left out.
export const REASK_GLUE = new Set(['a', 'an', 'the', 'and', 'or', 'to', 'of', 'for', 'in', 'on', 'at', 'is', 'it', 'be', 'we', 'i', 'you', 'should', 'would', 'could', 'can', 'do', 'does', 'shall', 'will', 'please', 'this', 'that']);
export const questionWords = (t) => new Set((String(t ?? '').toLowerCase().match(/[\p{L}\p{N}]+(?:[.'’-][\p{L}\p{N}]+)*/gu) ?? []).filter((w) => !REASK_GLUE.has(w)));
export function nearlySameQuestion(a, b) {
  const x = questionWords(a);
  const y = questionWords(b);
  if (!x.size || !y.size) return false;
  const both = [...x].filter((w) => y.has(w)).length;
  return both / (x.size + y.size - both) >= 0.7;
}
export function answerSpent(v) {
  if (isDoorQuestion(v)) return false;
  // a goal change records its answer on the goal line, not as a call
  if (logObjects('goal').some((g) => g.updates.some((u) => u.approved === v.id))) return true;
  const used = calls().filter((c) => c.approved_by === v.id);
  const declared = v.approves ?? [];
  if (!declared.length) return used.length > 0;
  const done = new Set(used.flatMap((c) => (c.refs ?? []).flatMap((x) => String(x).split(','))));
  return declared.every((a) => done.has(a));
}
export function reaskWords(v) {
  const door = isDoorQuestion(v);
  const cite = approvesNothing(v) ? `that answer approves nothing at merge: it was asked with no recommendation, and a ${v.class} answer approves only as recommended. If you believe the owner meant yes, ask again with --new-because "<why>", quoting their answer (${quoteData(capBytes300(v.answer))}) to the owner; a No or an Edit is theirs and stands` : v.in_words && !v.reading ? `they answered in their own words; read them (answer ${v.id} --read "<label>" --cite "<their words>" --class ${v.class ?? v.kind}) or ask back in its thread` : v.recommendation && v.matched === false && !door ? `they answered other than your recommendation, and that is their decision; act on it, and use it in your recommendations` : `cite the answer instead (--approved ${v.id} on decide or act${door ? `; for a plan under it, act --class approve-plan --approved ${v.id}, and when it was asked for the goal, "- Goal-level door: ${v.id} covers this plan" in the plan review` : ''})`;
  return `the owner already decided this: ${v.id} ${quoteData(capBytes300(v.question))} (answered ${quoteData(capBytes300(v.answer))} on ${String(v.answered_at).slice(0, 10)}). Never ask the owner a decision they have made: ${cite}. If something material changed since, ask again with --new-because "<what changed>", which the owner reads first (supervisor.md §6)`;
}
// Returns the --new-because to record: left off when nothing the owner answered is like this.
export function askLikeWarnings({ text, question, cls, kind, about, newBecause, by = 'supervisor' }) {
  if (!text.trim() || KIT_WORDED(cls, kind)) return newBecause;
  const rules = logObjects('knowledge').filter((k) => k.status === 'accepted' && k.kind === 'preference');
  const answered = questions().filter((x) => x.status === 'answered' && x.answer && !KIT_WORDED(x.class, x.kind));
  const docs = [...rules.map((k) => ({ id: k.id, rule: k, fields: [{ text: k.statement }] })), ...answered.map((x) => ({ id: x.id, q: x, fields: [{ text: textOf(x.question, x.context, x.recommendation, (x.choices ?? []).map((c) => c?.label)) }] }))];
  if (!docs.length) return newBecause ? (warn('--new-because is for asking again a decision the owner made; nothing they answered is that decision, so it is left off'), null) : newBecause;
  const ix = searchIndex(docs);
  const close = ix.docs.map((d) => ({ d, ...searchSimilar(ix, text, d) })).filter((c) => c.coverage >= 0.6 && c.ratio >= 0.3).sort((a, b) => b.ratio - a.ratio);
  const line = (s) => quoteData(capBytes300(s));
  const reaskable = (k, secrets) => !(k === 'owner-action' && !(secrets ?? []).length);
  const like = (c) => c.d.q && c.d.q.answered_by === 'owner' && !REASK_EXEMPT(c.d.q.class, c.d.q.kind) && reaskable(c.d.q.kind, c.d.q.secrets) && settlesClass(c.d.q, cls, kind) && nearlySameQuestion(question, c.d.q.question) && sameWork(about, c.d.q) && !answerSpent(c.d.q);
  const same = close.find(like);
  if (same && !REASK_EXEMPT(cls, kind) && !about.sensor && reaskable(kind, about.secrets) && !newBecause) die(reaskWords(same.d.q));
  // planner-asks-1: a planner's clarification the owner already answered (theirs or the supervisor's,
  // about the same work) is never asked again, though a clarification is otherwise exempt: the planner
  // reads that answer (questions --id), or says with --new-because what materially changed
  const answeredBefore = writerClass(by) === 'planner' ? close.find((c) => c.d.q && c.d.q.answered_by === 'owner' && nearlySameQuestion(question, c.d.q.question) && sameWork(about, c.d.q) && !answerSpent(c.d.q)) : null;
  if (answeredBefore && !newBecause) { const v = answeredBefore.d.q; die(`the owner already answered this: ${v.id} ${quoteData(capBytes300(v.question))} (answered ${quoteData(capBytes300(v.answer))} on ${String(v.answered_at).slice(0, 10)}). Plan with their answer (questions --id ${v.id}); never ask it again. If something material changed since, ask again with --new-because "<what changed>", which the owner reads first`); }
  // asked again: the owner reads why only on a question that asks again what they decided
  if (newBecause && !same && !answeredBefore) { warn('--new-because is for asking again a decision the owner made; nothing they answered is that decision, so it is left off'); newBecause = null; }
  for (const c of close.filter((x) => x.d.rule).slice(0, 3)) {
    const k = c.d.rule;
    if (cls && writerClass(k.created_by) === 'owner' && k.scope === `class:${cls}`) warn(`a standing rule may settle this: ${k.id} ${line(k.statement)}. If it does, withdraw this question and cite it (--approved ${k.id})`);
    else warn(`an accepted rule may bear on this: ${k.id} ${line(k.statement)}. It approves nothing here; use it in your recommendation`);
  }
  // An answered one-way door covers each plan inside it, whatever kind it was asked as: cited, never asked again.
  for (const c of close.filter((x) => x.d.q).slice(0, 3)) {
    if (isDoorQuestion(c.d.q)) warn(`the owner answered a similar one-way door before: ${c.d.q.id} ${line(c.d.q.question)} (answer: ${line(c.d.q.answer)}). If it covers this decision, withdraw this and cite it, never ask it again (supervisor.md §6): act --class approve-plan --approved ${c.d.q.id}, with "- Goal-level door: ${c.d.q.id} covers this plan" in the plan review when it was asked for the goal`);
    // one asked with no recommendation approves nothing at merge: never pointed at as one to cite
    else if (approvesNothing(c.d.q)) warn(`the owner answered a similar question before: ${c.d.q.id} ${line(c.d.q.question)} (answer: ${line(c.d.q.answer)}). It was asked with no recommendation, so it approves nothing at merge (a ${c.d.q.class} answer approves only as recommended); use it in your recommendation`);
    else warn(`the owner answered a similar question before: ${c.d.q.id} ${line(c.d.q.question)} (answer: ${line(c.d.q.answer)}). If it was this very call and that answer is unused, withdraw this and cite it (--approved ${c.d.q.id}); otherwise it approves nothing here, so use it in your recommendation`);
  }
  return newBecause;
}
// Text the owner reads: a literal "\n" typed in a shell argument becomes a line break, so lists and
// paragraphs reach the dashboard as written (supervisor.md §6). Only where it can't be anything else:
// text that already has real line breaks is left alone, and so are `code`, a Windows path
// (C:\new\node_modules) and an escaped backslash (\\n).
export const ownerText = (t) => (t == null || String(t).includes('\n') ? t : String(t).split(/(`[^`]*`|\b[A-Za-z]:\\\S*)/).map((p, i) => (i % 2 ? p : p.replace(/(?<!\\)\\n/g, '\n'))).join(''));
// The owner reads every question cold, on the dashboard, without the fleet's context or its words
// (supervisor.md §6, Ask less, act more). What ask refuses, and what it warns about.
// A question about asking the owner: "should I ask you for…", "want me to request access?", "is it ok
// to ask for the key?". Asking someone else ("should I ask the vendor for a refund?", "request a key
// from Stripe?") or a product's own prompt ("should the app request access to contacts?") is not one.
export const OWNER_GIVES = String.raw`(?:access|permissions?|logins?|keys?|tokens?|secrets?|certificates?|passwords?|passphrases?|credentials?|env(?:ironment)?[ _-]?var(?:iable)?s?|\.env)`;
// Someone other than the owner, before the verb ("let users request access", "require customers to
// ask for access") or between it and the thing asked for: a question about the product, not about
// asking the owner. And "ask you to <do something> each time / from now on" is about the owner's part
// in the process, not whether to ask them once.
export const THIRD_PARTY = String.raw`(?:users?|customers?|clients?|members?|people|visitors?|guests?|admins?|them|they|anyone|everyone|someone)`;
export const NOT_THIRD = (n) => String.raw`(?:(?!\b${THIRD_PARTY}\b)[^?.]){0,${n}}?`;
export const META_ASK = new RegExp(String.raw`\b(?:should|shall|can|may|could|might|want|need|do you mind|would you (?:like|mind|prefer)|is it (?:ok(?:ay)?|fine|all ?right)|are you (?:ok(?:ay)?|fine|happy) (?:with|for)|would it (?:help|be (?:ok(?:ay)?|useful|helpful|better))|does it make sense)\b${NOT_THIRD(40)}(?:\b(?:i|we|me|us)\b${NOT_THIRD(24)}|\bto\s+)\b(?:ask(?:ing|ed)?|request(?:ing|ed)?|prompt(?:ing|ed)?)\s+(?:you\b(?!\s+to\s+(?!(?:share|send|give|provide|paste|post|supply|set|add|grant|create|generate|upload)\b)[^?.]*\b(?:each|every|always|from now on|going forward|in (?:the )?future|as well)\b)|(?:for\s+)?(?:(?:the|a|an|your|some|more|those|these|that|this)\s+)?(?:(?!${THIRD_PARTY}\b)[\w.-]+\s+){0,2}?${OWNER_GIVES}\b(?!\s+(?:from|of)\s+(?!you\b)))`, 'i');
export const CRED_WORDS = /\b(?:passwords?|passphrases?|api[ _-]?keys?|access[ _-]?keys?|secret[ _-]?keys?|private[ _-]?keys?|(?:auth|access|api|bearer|personal access) tokens?|credentials?|env(?:ironment)?[ _-]?var(?:iable)?s?|\.env\b)/i;
export const KIT_ID = /\b(?:q|[gkapmodt])-\d{8}-\d{9}-[a-z0-9]+(?:-[a-z0-9]+)*/;
// A credential asked for in a decision's words ("can you share the staging password?", "may I have
// the API key?"): the owner would have to type it into an answer. It is an owner-action with --secrets.
export const CRED_REQUEST = new RegExp(String.raw`\b(?:(?:share|send|give|provide|paste|post|supply)\s+(?:me|us)\b\s*(?:with\s+)?(?:(?:the|a|an|your|our|that|those)\s+)?|(?:(?:can|could|will|would) you|please|do you want to|would you like to|i need you to)\s+(?:\w+\s+){0,2}?(?:share|send|give|provide|paste|post|supply)\s+(?:the|a|an|your|that|those)\s+|(?:may|can|could) (?:i|we) (?:have|get)\s+(?:(?:the|a|an|your|that|those)\s+)?)(?:[\w.-]+\s+){0,3}?${CRED_WORDS.source}(?!\s+from\s+(?!you\b))`, 'i');
// "dry-run/staging" is the project's; run/… on its own is the kit's folder
export const KIT_WORDS = /\b(?:rungs?|trust ladder|worktrees?|secret sinks?|devteam\.mjs|DEVTEAM_[A-Z_]+|(?<![\w/-])run\/[\w./-]+)\b/i;
export function askPlainChecks({ q, context, kind, cls, secrets, reasons, confidence, recommendation, L }) {
  if (!q || KIT_WORDED(cls, kind)) return;
  if (META_ASK.test(q)) die(`don't ask whether to ask: ask for the thing itself. A credential, key or password is an owner-action with --secrets naming it, so the owner gets the paste box at once (supervisor.md §6, Ask less, act more)`);
  if (!secrets?.length && kind !== 'owner-action' && CRED_REQUEST.test(q)) die(`don't ask for a credential in a decision's words: the owner would have to type it into an answer. Ask with --kind owner-action and --secrets naming each one and where it goes, so the owner gets the paste box at once (supervisor.md §6, Secrets)`);
  if (KIT_ID.test(q)) die(`the question names a kit id (${q.match(KIT_ID)[0]}): the owner doesn't know it. Say what it is in words; a link or --refs carries the id`);
  const tid = [...tickets().keys()].find((t) => new RegExp(`(?<![\\w-])${escRe(t)}(?![\\w-])`, 'i').test(q));
  if (tid) die(`the question names the ticket ${tid}: the owner doesn't know it by its id. Say what it is in words; --ticket or a link carries the id`);
  // --plain-ok <word>…: the question is about that very thing (a git worktree, the trust ladder
  // itself), so that word may stay. Only the words named; ids, asking about asking and credentials
  // never pass.
  // a word and its plural are one word: --plain-ok worktree covers "worktrees"
  const stem = (w) => String(w).toLowerCase().replace(/s$/, '');
  const plainOk = new Set(asList(flags['plain-ok']).map(stem));
  const classes = [...Object.keys(L.classes ?? {}), ...(L.owner_only ?? []), ...(L.constitutional ?? [])];
  const cw = classes.find((c) => c.includes('-') && !plainOk.has(stem(c)) && new RegExp(`\\b${c.replace(/[-]/g, '\\-')}\\b`).test(q));
  if (cw) die(`the question says "${cw}", a class name the owner doesn't use. Say in plain words what is being decided; --class carries it (if the question is about that class itself, --plain-ok ${cw})`);
  const jw = [...q.matchAll(new RegExp(KIT_WORDS.source, 'gi'))].map((m) => m[0]).find((w) => !plainOk.has(stem(w)));
  if (jw) die(`the question uses the kit's own word "${jw}". Ask it as you would a person who has never seen the fleet; the dashboard shows the kit's details itself. If the question is about that very thing, keep the word and say so: --plain-ok ${shq(stem(jw))}`);
  if (plainOk.size) warn(`--plain-ok ${[...plainOk].join(' ')}: the owner reads those words as they are, so make sure the question explains them`);
  if (q.length > 300) die(`the question is ${q.length} characters: lead with the decision in one or two sentences (300 at most) and put the rest in --context, as a list where it is one`);
  if (context && KIT_ID.test(context)) warn(`--context names a kit id (${context.match(KIT_ID)[0]}): fine as a link, but say in words what it is`);
  if (context && KIT_WORDS.test(context)) warn(`--context uses the kit's word "${context.match(KIT_WORDS)[0]}": say it in plain words, the owner hasn't got the fleet's vocabulary`);
  if (context && context.length > 600 && !/\n\s*(?:[-*•]|\d{1,2}[.)])\s/.test(context)) warn(`--context is ${context.length} characters of prose: break it into short paragraphs or a list ("- " or "1. " lines) so it can be read at a glance`);
  if (!secrets?.length && (CRED_WORDS.test(q) || (kind === 'owner-action' && CRED_WORDS.test(context ?? '')))) warn(`this looks like it needs a credential. Ask for it directly: --kind owner-action with --secrets naming each one and where it goes, so the owner pastes it on the dashboard (supervisor.md §6, Secrets)`);
  if (['owner-decision', 'clarification', 'one-way-door'].includes(kind) && !recommendation) warn('no --recommendation: say what you would do and how sure you are (--confidence); the owner answers faster with a pick to agree or disagree with');
  // only when low confidence is the whole reason: a question asked for another reason too stands on that
  if (reasons.length && reasons.every((r) => r === 'low-confidence') && confidence != null && confidence >= 0.7) die(`--reasons low-confidence with --confidence ${confidence}: at 0.7 or more you are sure enough. Decide it yourself if it is yours (constitution.md §1), or give the real reason`);
}
export function asksGoalApproval({ goal, kind, question, choices, options, recommendation, def }) {
  // A yes that would approve a draft goal goes through goal decide, which takes only a goal-approval
  // answer: an approval asked as another kind wastes the owner's yes. These kinds name a draft goal
  // for reasons of their own (defining it, a door in its design, something only the owner can do).
  if (['goal-approval', 'goal-definition', 'one-way-door', 'owner-action'].includes(kind)) return false;
  const g = goal ? logGet(goal) : null;
  if (g?.type !== 'goal' || (g.status ?? 'draft') !== 'draft') return false;
  const lit = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const title = lit(String(g.title ?? '').trim()).replace(/\s+/g, '\\s+');
  const aim = `(?:${title ? `${title}|` : ''}goal|design|approach|plan)(?!\\w)`;
  const text = String(question ?? '');
  // approval words aimed at the goal: "Approve <title>?", "Do you approve the design?"
  if (new RegExp(`\\b(?:approve|approval\\s+of|sign\\s+off\\s+on|green-?light)\\s+(?:(?:the|this|its|your|our)\\s+)?${aim}`, 'i').test(text)) return true;
  // a bare Approve answer, on a question that names the goal or its design (a sub-decision of the
  // design with an Approve choice is the owner's to settle before the approval, so it stays askable)
  if (!new RegExp(`\\b(?:${title ? `${title}|` : ''}goal|design(?:ed)?|approach|plan)(?!\\w)`, 'i').test(text)) return false;
  const bare = new RegExp(`^\\s*approv(?:e|ed|al)(?:\\s+(?:it|this|the\\s+${aim}))?\\s*[.!]?\\s*$`, 'i');
  const labels = Array.isArray(choices) ? choices.map((c) => c?.label) : [];
  return [...labels, ...[].concat(options ?? []), recommendation, def].some((a) => typeof a === 'string' && bare.test(a));
}
// Clarifications go to the owner together (planning.md §2, supervisor.md §6): a planner's, or the
// supervisor's about a goal it is defining or planning, asked while another of the same asker's about
// the same work is open belongs in that one, or waits for its answer if it depends on it. Said, never
// refused: the open one may have been asked before this came up.
export function batchWarning({ kind, by, goal }) {
  if (kind !== 'clarification' || (by === 'supervisor' && !goal)) return;
  const open = questions().filter((x) => x.status === 'open' && x.kind === 'clarification' && logGet(x.id)?.created_by === by && (by !== 'supervisor' || x.goal === goal));
  // planner-asks-1: a planner keeps at most PLANNER_OPEN_MAX open, so its questions never flood the Inbox
  if (writerClass(by) === 'planner' && open.length >= PLANNER_OPEN_MAX) die(`${open.length} of your questions are open (${open.map((x) => x.id).join(', ')}), the most a planner keeps: wait for answers or defaults, or put what's left in one question with a numbered list in --context`);
  if (open.length) warn(`${plural(open.length, 'clarification')} of yours about this ${by === 'supervisor' ? 'goal' : 'plan'} ${open.length === 1 ? 'is' : 'are'} still open (${open.map((x) => x.id).join(', ')}): ask the owner your clarifications at once, as one question with a numbered list in --context, not one at a time; one that depends on another's answer waits until that answer is in, and says which it waits on`);
}
// planner-asks-1: who writes the question. A planner asks the owner a clarification about its own
// feature or its goal's design itself (planning.md §2), so the answer is typed into its pane with no
// relay through the supervisor's tick. Anything decision-shaped from a planner (another kind, a class,
// so every owner-only and constitutional one, a one-way door or owner-only reason, secrets, an
// approval, a change) is refused as it always was, and a question in a thread stays the supervisor's.
// No default (--no-default) is the supervisor's call too: after owner_absence_days it is pushed to the
// owner's devices. A worker's session is never a planner's, whatever its feature says.
export const PLANNER_ASK_REFUSED = ['class', 'scope', 'secrets', 'approves', 'change', 'order', 'link-change', 'sensor', 'owner-said', 'remediations', 'deadline', 'evidence', 'no-default', 'acks', 'for-days'];
export function askWriter(thread) {
  const w = logWriter();
  const f = planFeature(w);
  const approving = (() => { try { return [].concat(flags.choices === undefined ? [] : JSON.parse(String(flags.choices))).some((c) => isObj(c) && c.approves !== undefined); } catch { return false; } })();
  const decision = flagStr('kind') !== 'clarification' || PLANNER_ASK_REFUSED.some((k) => flags[k] !== undefined) || approving || asList(flags.reasons).some((r) => ['one-way-door', 'owner-only'].includes(r));
  if (!f || thread || decision || ['responder', 'worker'].includes(process.env.DEVTEAM_ROLE)) return (supervisorOnly('ask'), 'supervisor');
  // what it settles and where its rule would apply are the supervisor's to say (rate, a standing rule)
  for (const k of ['settles', 'settles-if', 'rule-scope']) if (flags[k] !== undefined) die(`ask --${k}: the supervisor says what an answer settles or where its rule applies; ask without it, and send the supervisor the rest`);
  // about its own work, named: a goal its feature serves, or one of its feature's tickets
  if (flagStr('goal') === undefined && flagStr('ticket') === undefined) die(`a planner's question names what it is about: --goal <a goal ${f} serves> or --ticket <a ticket of ${f}>`);
  const goals = [...new Set([...(planners().find((p) => p.feature === f)?.goals ?? []), ...(logGet(f)?.type === 'feature' ? logGet(f).goals ?? [] : [])])];
  if (flagStr('goal') !== undefined && !goals.includes(flagStr('goal'))) die(`--goal ${flagStr('goal')}: you ask the owner only about your own feature's goals (${goals.join(', ') || 'none yet'}); send the supervisor what you need about other work`);
  for (const id of [flagStr('ticket'), ...asList(flags.blocks)].filter(Boolean)) if (tickets().get(id)?.feature !== f) die(`${id} is no ticket of ${f}: you ask the owner only about your own feature; send the supervisor what you need about other work`);
  // its links point at its own work too: no other plan's branch, no other feature's ticket branch
  for (const l of [].concat(jsonFlag('links') ?? []).filter(isObj)) {
    const ref = String(l.ref ?? '').replace(/^refs\/heads\//, '');
    if (plannerLinkRef(ref, f) || (ref.startsWith('ticket/') && tickets().get(ref.slice('ticket/'.length))?.feature !== f)) die(`--links: ${ref} is no branch of ${f}'s work; link your own plan or tickets, and send the supervisor what you need about other work`);
    if (l.url !== undefined) die('--links: a planner links paths in the repo, artifacts and previews, not outside pages (url)');
  }
  return w;
}
export function askClassCheck(cls) {
  if (cls == null) return;
  const L = ladder();
  const ownerOnly = (L.owner_only ?? []).join(', ');
  const k = String(cls).toLowerCase();
  if (k !== 'one-way-door' && QUESTION_KINDS.includes(k)) die(`--class ${cls} is a question kind, not a class: ask it with --kind ${k} instead. --class names the change the owner's answer approves, and the kit checks answers by it: give one only when the question asks an owner-only change (${ownerOnly}) or a call on the trust ladder (${Object.keys(L.classes ?? {}).join(', ')}); otherwise no --class (supervisor.md §6)`);
  const known = [...knownClasses()];
  const cased = known.find((c) => c.toLowerCase() === k);
  if (!known.includes(cls) && cased) die(`ask: the class is ${cased}, in lower case (to test a call without asking the owner, add --dry-run)`);
  if (!known.includes(cls)) die(`--class ${cls} is no class the constitution or the kit knows. Valid: ${known.join(', ')}. Leave --class off when none fits (supervisor.md §6); an earlier answer under a class of your own still settles the same decision asked with none. To test a call without asking the owner, add --dry-run`);
}
// about (thread ask --turn): the owner's turn it asks about, the newest owner turn read, and a hold's
// lift from a clause of that turn (owner_said as the raw slice), all checked by cmdThread first.
export function askLine({ thread, about, reask } = {}) {
  const by = askWriter(thread);
  // --from (kit-1084): the one log record this question came from, checked before anything is written
  const from = (() => {
    if (flags.from === undefined) return undefined;
    const v = flagStr('from')?.trim();
    if (!v) die('--from needs the id of the record it came from');
    if (!new RegExp(SCHEMA['x-id'].pattern).test(v)) die(`--from ${v} is not a log record id`);
    if (!logGet(v)) die(`--from ${v}: no record ${v} in the log`);
    return v;
  })() ?? about?.about_turn;
  if (flags.paths !== undefined && !about?.paths) die("ask --paths: the paths the owner asked for in a thread are bound in its thread: thread ask <t-id> --turn <u-id> --paths <p,…>");
  // a recurring-edit question asked again in the owner's thread cites their turn as reask (kit-165), never about
  if (!about) for (const k of ['turn', 'seen-turn', 'at']) if (flags[k] !== undefined && !(k === 'turn' && reask && flagStr('class') === 'recurring-edit')) die(`ask --${k}: a question about the owner's turn is asked in its thread: thread ask <t-id> --turn <u-id>`);
  // a goal-met question's words are the kit's (below)
  let q = ownerText(flagStr('question') ?? (flagStr('class') === 'goal-met' ? null : die('ask needs --question')));
  const cls = flagStr('class') ?? null;
  if (cls === 'drain') die(`ask --class drain: ${DRAIN_RETIRED}`);
  askClassCheck(cls);
  // the stuck-work digest is the kit's word to the owner over the supervisor's head: only metrics writes it
  if (cls === STUCK_CLASS) die(`--class ${STUCK_CLASS} is the kit's own question (metrics asks it, and withdraws it once nothing is stuck); act on what it lists instead`);
  // A question in the owner-only class one-way-door is a one-way door: left without --kind it is
  // asked as one, and asked as another kind it is refused, so the owner's answer is the one-way-door
  // answer approve-plan and the plan review cite (and never re-asked as one), and the kind's own
  // rules (no default, below; the Inbox's floor) hold. Refused, not rewritten: another kind given on purpose
  // (a review, an owner-action with secrets) has rules of its own a silent change would drop.
  const kind = flagStr('kind') ?? (cls === 'one-way-door' ? 'one-way-door' : 'owner-decision');
  // browser-handover (kit-67): the browser held for the owner's login until they answer. Only the
  // owner's Done hands it back, so it has no default; it is one owner-action about one instance's
  // browser (browser:<instance key>, BROWSER_KEY: initialised at load, long before this runs), and
  // that browser has one handover open at a time. Checked in this order, before anything else.
  // Another case (Browser-Handover) never gets here: askClassCheck refuses any known class in another case.
  if (cls === 'browser-handover') {
    if (flags.default !== undefined) die('a browser-handover question has no --default: only the owner hands the browser back');
    if (kind !== 'owner-action') die(`a browser-handover question is an owner-action (the owner logs in, then answers Done): ask it --kind owner-action, not --kind ${kind}`);
    const hs = flagStr('scope') ?? null;
    if (typeof hs !== 'string' || !hs.startsWith('browser:') || !BROWSER_KEY.test(hs.slice('browser:'.length))) die(`a browser-handover question's scope is browser:<instance key> (the browser it hands over, as browser status names it)${hs == null ? ', and this one has no --scope' : `, not ${hs}`}`);
    const held = questions().filter((x) => x.class === 'browser-handover' && x.scope === hs && x.status === 'open');
    if (held.length) die(`a browser-handover question for ${hs} is already open (${held.map((x) => x.id).join(', ')}): the browser is handed over once at a time; wait for the owner's answer, or withdraw it first`);
  }
  if (cls === 'one-way-door' && kind !== 'one-way-door') die(`a question in class one-way-door is a one-way door: ask it --kind one-way-door, not --kind ${kind}`);
  // --acks: a plain yes or no whose Yes, the owner's own, sets a finding aside (askAcks, ackFromAnswer).
  // The kit writes the choices and says how long; silence never sets it aside, so no default of Yes.
  if (flags['for-days'] !== undefined && flags.acks === undefined) die('--for-days goes with --acks: how long the owner\'s Yes sets the finding aside');
  if (flags.acks !== undefined) {
    if (kind !== 'owner-decision') die(`--acks asks the owner yes or no: --kind owner-decision, not --kind ${kind}`);
    const own = ['goal-met', 'registry-attest', 'recurring-edit', 'browser-handover', STUCK_CLASS].includes(cls) ? `--class ${cls}` : ['choices', 'options', 'secrets', 'link-change', 'change', 'approves', 'remediations'].find((k) => flags[k] !== undefined);
    if (own) die(`--acks is a plain yes or no, and the kit writes its choices (Yes, No): not with ${own.startsWith('--') ? own : `--${own}`}`);
    if (!/^(yes|no)$/i.test(String(flagStr('recommendation') ?? '').trim())) die('--acks needs --recommendation Yes or No: Yes to set the finding aside, No to keep it up and act on it');
    if (flagStr('default') !== undefined && /^yes\b/i.test(flagStr('default').trim())) die('--acks: no --default Yes: only the owner\'s own Yes sets a finding aside, never their silence');
  }
  // A choice that reads "Set aside" on a question without --acks: the owner's pick of it acks nothing
  // (no question but an --acks one names its finding), so the finding stays up as if never answered.
  if (flags.acks === undefined) {
    const picks = [...(flags.options === undefined ? [] : listFlag('options').map(String)), ...[].concat(flags.choices === undefined ? [] : jsonFlag('choices') ?? []).map((c) => String(c?.label ?? ''))];
    const setAside = picks.find(isSetAsideLabel);
    if (setAside !== undefined) die(`a choice "${setAside.trim()}" sets nothing aside: the owner's answer to a question asked without --acks acks no finding, so the finding would stay up. To have the owner set a finding aside, ask it with ask --acks "<kind> <subject>" --question "…" --recommendation Yes|No (the kit writes Yes and No; their own Yes sets it aside); to ask something else, name the choice for what it does`);
  }
  // --options takes each choice as its own value (or one JSON array of strings). One value holding
  // several choices joined by | ("yes|no", "Merge it | Let it go") would show the owner a single choice
  // that reads that way, so it is refused with the command it meant; on a decision, so is a value of
  // whole words joined by , or / ("yes,no"), and a decision whose drawn choices (--choices, else
  // --options) are one offers nothing to choose. Skipped where the kit writes the choices itself.
  if (!(cls === 'goal-met' || cls === 'recurring-edit' || flags['link-change'] !== undefined)) {
    const decision = ['owner-decision', 'one-way-door'].includes(kind);
    const opts = flags.options === undefined ? [] : listFlag('options').map(String);
    const labels = flags.choices !== undefined ? (jsonFlag('choices') ?? []).map((c) => String(c?.label ?? '')) : opts;
    const joined = (v) => {
      const pipe = v.split(/\s*\|\s*/).filter(Boolean);
      if (pipe.length > 1) return pipe;
      const words = v.split(/\s*[,/]\s*/).filter(Boolean);
      return decision && words.length > 1 && words.every((x) => /^[A-Za-z][A-Za-z-]+$/.test(x)) ? words : null;
    };
    if (labels.length === 1) {
      const parts = joined(labels[0]);
      if (parts) die(flags.choices !== undefined ? `--choices has one choice labelled "${labels[0]}": give each choice its own entry (--choices '${JSON.stringify(parts.map((label) => ({ label })))}')` : `--options takes each choice as its own value: --options ${parts.map((x) => JSON.stringify(x)).join(' ')} (one value "${labels[0]}" shows the owner a single choice that reads "${labels[0]}")`);
      if (decision) die(`${flags.choices !== undefined ? '--choices' : '--options'} "${labels[0]}" is one choice, so there is nothing to choose: give each choice its own value (--options "a" "b"), or leave the choices out and the owner answers in words`);
    }
  }
  if (asksGoalApproval({ goal: flagStr('goal'), kind, question: q, choices: jsonFlag('choices'), options: asList(flags.options), recommendation: flagStr('recommendation'), def: flagStr('default') })) die(`this asks the owner to approve ${flagStr('goal')} (a draft goal), but goal decide uses only a goal-approval answer, so a yes to a ${kind} question is wasted: ask it with ask --kind goal-approval --goal ${flagStr('goal')} --links '<the design>' (planning.md §1). If it decides one part of the design instead, ask that part in its own words, with choices that say what each does`);
  if (['proposal', 'trust'].includes(kind)) upkeepAllows(`a ${kind} question`);
  const L = ladder();
  if (kind === 'goal-approval') {
    const g = logGet(flagStr('goal') ?? '');
    if (g?.type !== 'goal') die('a goal-approval question needs --goal <g-id>');
    if ((g.status ?? 'draft') !== 'draft') die(`${g.id} is ${g.status}; only a draft goal is up for approval`);
    const c = goalCheck(g);
    if (c.definition.length) die(`${g.id} is not fully defined yet (ask a goal-definition question first):\n  - ${c.definition.join('\n  - ')}`);
    if (!(jsonFlag('links') ?? []).length) die('a goal-approval question links the design the owner is approving (--links)');
    if (questions().some((q) => q.kind === 'goal-approval' && q.goal === g.id && q.status === 'open')) die(`a goal-approval question for ${g.id} is already open; withdraw it first`);
    // The design's open decisions are the owner's to settle one by one, before the approval: an
    // approval is a yes to an approach whose decisions are already made, never a bundle of them.
    // a planner's own clarification never holds it (planner-asks-1): a planner can't keep a goal from its
    // approval by asking; the supervisor weighs what is open, and withdraws what the approval settles
    const unsettled = questions().filter((q) => q.kind !== 'goal-approval' && q.goal === g.id && q.status === 'open' && !q.asked_by);
    if (unsettled.length) die(`${g.id} still has open questions about its design (${unsettled.map((q) => q.id).join(', ')}); ask the approval once they're answered (planning.md §1)`);
    if (c.approval.length) die(`${g.id}'s design has not given it milestones yet (planning.md §1):\n  - ${c.approval.join('\n  - ')}`);
    if (cls) die('a goal-approval question has no --class: approving a goal is never delegated');
  }
  if (kind === 'goal-definition' && cls) die('a goal-definition question has no --class: defining a goal is never delegated (reason goal-ambiguity)');
  // goal-change --order: one question proposing a whole goal order, applied by goal order --approved
  const orderAsked = goalOrderFlag(cls);
  // recurring-edit: the exact job change only the owner's Yes approves, entry by entry
  // (recurringBindingFails). --change is read here, before goalChangeFlag (which takes it only on a
  // goal-change). The kit writes the approval lines into the context, and the Yes and No choices.
  let recurringChange;
  let recurringText;
  if (cls === 'recurring-edit') {
    const R = recurringRegistry;
    const c = jsonFlag('change');
    if (c === undefined) die('a recurring-edit question shows the exact change: --change \'{"recurring":{"<name>":{…} | null}}\'');
    // a key twice in one object: JSON.parse keeps the last, so the words and the change could differ (final-14b F7)
    const dup = (jsonDuplicateKeys(flagStr('change')) ?? [])[0];
    if (dup) die(`--change for recurring-edit: ${JSON.stringify(String(dup.at(-1)))} appears twice in one object (${dup.join('.')}): JSON keeps only the last, so the question would show one thing and the kit read another`);
    const extra = isObj(c) ? Object.keys(c).filter((k) => k !== 'recurring') : [];
    if (extra.length) die(`--change for recurring-edit has only "recurring"; not ${extra.join(', ')}`);
    if (!isObj(c) || !isObj(c.recurring) || !Object.keys(c.recurring).length) die('--change for recurring-edit is {"recurring":{"<name>":{…} | null}}, with at least one job');
    const change = c.recurring;
    // a stop's name is checked as an entry's is; an entry, whole
    const probs = Object.entries(change).flatMap(([n, e]) => (e === null ? recurringEntryProblems(n, null).filter((p) => !p.startsWith(`recurring.json ${n}: an object`)) : recurringEntryProblems(n, e)));
    if (probs.length) die(`--change for recurring-edit:\n  - ${probs.join('\n  - ')}`);
    // main's jobs file; one that doesn't read is {} here, as it is for the binding, but git itself
    // failing (or timing out) is never read as no jobs (task-2 T2-1)
    const mainRead = R.read(mainRef());
    if (mainRead.failed) die(`recurring.json: couldn't read main's jobs (${mainRead.problem}); try again`);
    const onMain = isObj(mainRead.jobs) ? mainRead.jobs : {};
    for (const [n, e] of Object.entries(change)) {
      if (e === null && !Object.hasOwn(onMain, n)) die(`recurring.${n}: main has no such job; there is nothing to stop`);
      if (e !== null && Object.hasOwn(onMain, n) && canonical(onMain[n]) === canonical(e)) die(`recurring.${n}: main already has exactly this`);
    }
    // a plain yes or no: only the owner's Yes approves (no default: the class is owner-only, below)
    if (flagStr('recommendation')?.trim().toLowerCase() !== 'yes') die('a recurring-edit question recommends Yes (--recommendation Yes): only the owner\'s Yes approves a job change');
    if (flags.choices !== undefined || flags.options !== undefined) die('a recurring-edit question is a plain yes or no: the kit writes its choices (Yes, No); leave out --choices and --options');
    if (kind !== 'owner-decision' || flags.secrets !== undefined) die('a recurring-edit question is a plain yes or no: --kind owner-decision and no --secrets (only the owner\'s Yes approves a job change)');
    // a no is remembered (kit-165, design C4): a change the owner declined, per name, is asked again
    // only once they reopen it, or in a thread they started after the decline (thread ask … --turn)
    const declines = recurringDeclines();
    const blocks = recurringBlocks(change, onMain, declines);
    if (blocks.length && reask === undefined) die(blocks.map(recurringDeclinedText).join('\n'));
    if (reask !== undefined && !blocks.length) die('thread ask --turn: a recurring-edit question is never asked about an earlier turn: only the owner\'s Yes after the question, to the exact change it shows, approves it; ask it in the thread without --turn (final-12b F1). --turn only cites the owner\'s turn when asking a declined job again, and nothing here is declined');
    if (reask !== undefined) recurringReask(thread, reask, blocks);
    // one pending question per job
    for (const p of R.pending()) {
      const n = Object.keys(change).find((x) => Object.hasOwn(p.change, x));
      if (n) die(`recurring.${n} already has ${p.qid} (${p.status === 'open' ? 'open' : 'answered Yes, not landed yet'}): one question per job at a time; ${p.status === 'open' ? 'withdraw it, or wait for its answer and land it' : 'an answered question can\'t be withdrawn: land it first (recurring apply, then merge --chore recurring --approved), or wait for its reopen'}`);
    }
    // asked again: the decision is the change, not the words (ask's check on words is skipped below),
    // so exactly this change, answered other than a Yes and not superseded, needs --new-because
    if (!flagStr('new-because')?.trim()) {
      const declined = new Set(declines.map((d) => d.qid));
      const before = R.questions().find((v) => v.status === 'answered' && v.matched !== true && R.shown(v) && canonical(R.shown(v)) === canonical(change) && !R.superseded(v) && !declined.has(v.id));
      if (before) die(`${before.id} already asked exactly this change and the owner answered ${JSON.stringify(String(before.answer))}; ask again only with --new-because "<what changed>"`);
    }
    // the cap, worst case: each job at the most it could run, whichever way the counted questions go
    const most = new Map();
    const mostUnits = new Map();
    const take = (n, e) => { most.set(n, Math.max(most.get(n) ?? 0, R.runsADay(e))); mostUnits.set(n, Math.max(mostUnits.get(n) ?? 0, R.unitsADay(e))); };
    for (const [n, e] of Object.entries(onMain)) take(n, e);
    for (const p of R.counted()) for (const [n, e] of Object.entries(p.change)) take(n, e);
    for (const [n, e] of Object.entries(change)) take(n, e);
    const units = [...mostUnits.values()].reduce((t, r) => t + r, 0);
    const total = units / R.UNIT;
    // a change that adds no runs (a stop, a slower schedule) is never refused: it can bring an over-cap registry back under
    const adds = R.addsRuns(change, onMain);
    if (adds && units > R.CAP * R.UNIT) die(`this change could take the jobs to ${R.runsWords(total)} runs a day, over the cap of ${R.CAP}, counting each job at the most it could run whichever way the pending questions are answered (a stop frees nothing until it lands): ${R.tally([...most].filter(([, r]) => r > 0))}`);
    // the approval lines are the kit's alone
    if (`${q}\n${ownerText(flagStr('context')) ?? ''}`.split(/\r\n|\r|\n/).some((l) => l.includes(R.HEADER) || /^\s*recurring\.[^\s:]*\s*:/.test(l))) die('--question and --context may not hold a job approval line ("recurring.<name>: …") or its header: the kit writes them, from --change');
    recurringChange = { recurring: change };
    const lines = Object.entries(change).map(([n, e]) => (e === null ? `recurring.${n}: stop it (main has ${JSON.stringify(onMain[n])})` : Object.hasOwn(onMain, n) ? `recurring.${n}: main has ${JSON.stringify(onMain[n])}; would be ${JSON.stringify(e)}` : `recurring.${n}: add ${JSON.stringify(e)}`));
    const kinds = new Set(Object.values(change).filter((e) => e !== null).map((e) => e.kind));
    const plain = [
      ...(kinds.has('check') ? ['A check only looks: it never changes production. Any file in this repo its command runs is run as it is on main each time.'] : []),
      ...(kinds.has('chore') ? ['A chore changes only what a chore PR or chore ticket may change, never production.'] : []),
    ];
    recurringText = [[R.HEADER, ...lines].join('\n'), plain.join(' ')].filter(Boolean).join('\n\n');
  }
  // goal-met: the owner's yes that a running goal is met (planning.md §1), for every source. Owner
  // only and never defaulted. The kit writes the words and the choices, and the question carries the
  // goal as asked (met.basis) and the reading it shows, so the owner's yes applies to that goal as it
  // was and nothing else (answer, goalMetApply).
  let goalMet;
  if (cls === 'goal-met') {
    const g = logGet(flagStr('goal') ?? '');
    if (g?.type !== 'goal' || g.kind === 'upkeep') die('a goal-met question needs --goal <g-id>');
    if (g.status !== 'ready') die(`${g.id} is ${g.status ?? 'draft'}; a goal-met question is for a running (ready) goal`);
    const m = measureOf(g);
    if (!MEASURE_SOURCES.includes(m.source)) die(`${g.id} is read by hand: give it a measure source first (a goal-change), then ask`);
    if (m.source === 'owner' ? !m.question : !m.check) die(`${g.id} has no ${m.source === 'owner' ? 'measure.question' : 'measure.check'} to ask about (goal check)`);
    if (m.source === 'owner' && (m.target !== 1 || m.direction !== 'up')) die(`${g.id} is owner-read, so its target is 1, up (a yes); it says ${m.target} ${m.direction}: a goal-change first`);
    if (!['owner-decision', 'one-way-door'].includes(kind)) die('a goal-met question is an owner-decision');
    if (flagStr('recommendation')?.trim().toLowerCase() !== 'yes') die('a goal-met question recommends yes (--recommendation yes): the owner says no when it is not met');
    if (flagStr('default') !== undefined) die('a goal-met question has no --default: only the owner says a goal is met');
    if (flags.choices !== undefined || flags.options !== undefined) die('a goal-met question\'s choices are the kit\'s (Yes and No, and "A hand check failed" when the goal has owed hand checks)');
    if (questions().some((x) => x.class === 'goal-met' && x.goal === g.id && x.status === 'open')) die(`a goal-met question for ${g.id} is already open; withdraw it first`);
    let reading = null;
    if (m.source !== 'owner') {
      const r = goalAtTarget(g);
      const last = goalReadings(g.id).pop();
      if (!r) die(`${g.id}'s latest reading ${last ? `is ${last.measure.value}${m.unit ? ` ${m.unit}` : ''} (${last.created_at.slice(0, 10)})` : 'is missing'}, not at its target ${m.target}${(g.milestones ?? []).length ? ' on its last milestone' : ''}: take one (goal reading ${g.id} --run), and ask once it reaches it`);
      reading = { id: r.id, value: r.measure.value, ...(m.unit ? { unit: m.unit } : {}), at: r.created_at, ...(r.sha ? { sha: r.sha } : {}) };
    }
    const words = goalMetWording(g, reading);
    if (q !== null && q.trim() !== String(words).trim()) die(`a goal-met question asks in the kit's words; leave out --question (it asks: ${words})`);
    q = words;
    const said = m.source === 'owner' ? goalReadings(g.id).filter((x) => x.measure.value >= 1).pop() : null;
    const owed = handChecksOwed(g.id);
    goalMet = { ...(owed.checks.length ? { listing: owed.listing, checks: owed.checks.length, choices: GOAL_MET_CHECK_CHOICES } : {}), basis: goalMetBasis(g), reading, words: reading ? goalMetReadingWords(g, reading) : `About "${g.title}".${said ? ` You said yes${said.approved ? ` to ${said.approved}` : ''} on ${said.created_at.slice(0, 10)}, but the goal was never marked met; this marks it.` : ''} If you say yes, the goal is marked met and its work stops.` };
  }
  // registry-attest: the owner's yes that the registry lists every repo, design file and doc the
  // project depends on (planning.md §7). Owner-only, like goal-met: never defaulted.
  if (cls === 'registry-attest') {
    const g = logGet(flagStr('goal') ?? '');
    if (g?.type !== 'goal') die('a registry-attest question needs --goal <g-id> (the goal with a --registry-precondition)');
    if (kind !== 'owner-decision') die('a registry-attest question is an owner-decision');
    if (flagStr('recommendation')?.trim().toLowerCase() !== 'yes') die('a registry-attest question recommends --recommendation yes (the owner says no when something is missing)');
    if (flagStr('default') !== undefined) die('a registry-attest question has no --default: only the owner knows what the registry is missing');
  }
  // A review is answered with its result or sent back: never defaulted, never a secret, and its
  // choices and recommendation are the page and the data's proposals.
  let review;
  if (kind === 'review') {
    const why = { default: 'a review is never defaulted; the owner answers it or sends it back', secrets: 'a review never carries a secret; ask for secrets with --secrets on an owner-action question', choices: "a review's choices are its page", options: "a review's choices are its page", recommendation: "a review's recommendation is the proposals in its data" };
    for (const [k, w] of Object.entries(why)) if (flags[k] !== undefined) die(`ask --kind review takes no --${k}: ${w}`);
    // a review page is pinned to a commit of home; a ticket in another repo draws its page in a home chore
    if (flagStr('ticket') && tickets().has(flagStr('ticket')) && repoOfTicketLink(tickets().get(flagStr('ticket'))) !== 'home') die(`${flagStr('ticket')} is a ticket in ${repoOfTicketLink(tickets().get(flagStr('ticket')))}: a review question pins a page committed in home, so draw the page in a home chore and ask it there`);
    review = pinReview();
  } else for (const k of ['page', 'ref', 'data', 'result-schema', 'allow-partial']) if (flags[k] !== undefined) die(`--${k} belongs on a review question (--kind review)`);
  const onLadder = cls && L.classes[cls];
  if (kind === 'trust' && !onLadder) die(`a trust question needs --class, one of: ${Object.keys(L.classes).join(', ')}`);
  const def = flagStr('default') ?? null;
  const reasons = asList(flags.reasons);
  const known = L.reasons.map((r) => r.id);
  for (const r of reasons) if (known.length && !known.includes(r)) warn(`reason "${r}" is not in constitution.md's table`);
  // silence is never a yes on a one-way door or on what is the owner's alone (constitution.md §1)
  if (def !== null && (kind === 'one-way-door' || reasons.includes('one-way-door'))) die('a one-way door has no --default: only the owner\'s answer goes through it');
  // a door's answer approves a plan only as recommended (doorAgreed), so a door says what it recommends
  if (kind === 'one-way-door' && !flagStr('recommendation')?.trim()) die('a one-way door needs --recommendation: the owner\'s yes to it is what approves the plan built on it');
  // a door's other choices the owner may pick instead, each approving the plan built on it (doorPick):
  // marked "approves": true; a choice that declines never is. Only a door's choices carry it
  const approving = (jsonFlag('choices') ?? []).filter((c) => isObj(c) && Object.hasOwn(c, 'approves'));
  if (approving.length && kind !== 'one-way-door' && cls !== 'one-way-door') die('"approves" goes on a one-way door\'s choices: the other choices the owner may pick, each approving the plan built on it');
  for (const c of approving) {
    if (typeof c.approves !== 'boolean') die(`--choices "${c.label}": "approves" is true or false (false: the owner's pick of it approves no plan)`);
    if (c.approves && DECLINING_LABEL.test(String(c.label ?? ''))) die(`--choices "${c.label}" reads as a no: a choice that declines never approves a plan, so it never carries "approves"`);
    if (String(c.label ?? '').trim().toLowerCase() === String(flagStr('recommendation') ?? '').trim().toLowerCase()) die(`--choices "${c.label}" is the recommendation, which approves already: leave "approves" off it`);
  }
  // a door a plan waits on (its ticket's or goal's: doorCovers) says what each other choice does: the
  // owner's pick of one left unmarked would approve nothing, and they would be asked again. A choice
  // doorPick never takes (DECLINING_LABEL) needs no mark; false is left out of the line.
  if (kind === 'one-way-door' && doorCovers({ ticket: flagStr('ticket'), goal: flagStr('goal') })) {
    const same = (x) => String(x ?? '').trim().toLowerCase() === flagStr('recommendation').trim().toLowerCase();
    const drawn = jsonFlag('choices') ?? (flags.options === undefined ? [] : listFlag('options').map((label) => ({ label: String(label) })));
    const open = drawn.filter((c) => isObj(c) && !Object.hasOwn(c, 'approves') && !same(c.label) && !DECLINING_LABEL.test(String(c.label ?? '')));
    if (open.length) die(`a one-way door says what the owner's pick of each other choice does, or picking ${open.map((c) => `"${c.label}"`).join(' or ')} approves nothing and they are asked again. In --choices, give ${open.length > 1 ? 'each' : 'it'} "approves":true (a way to go ahead: their pick approves the plan built on it) or "approves":false (a no, or more to settle first): --choices '${JSON.stringify(drawn.map((c) => (open.includes(c) ? { ...c, approves: '?' } : c))).replaceAll('"approves":"?"', '"approves":<true or false>')}'`);
  }
  if (def !== null && (L.owner_only ?? []).includes(cls)) die(`${cls} is the owner's (constitution.md §1): no --default, only their answer approves it`);
  // escalated is a worker's question that is the owner's call: it names the worker's (or planner's)
  // message, so it is never a word that makes any call the owner's, nor a note the supervisor sent itself
  if (reasons.includes('escalated')) {
    const m = logGet(flagStr('re') ?? '');
    if (m?.type !== 'message' || !['ticket', 'planner'].includes(writerClass(m.created_by ?? m.by))) die('reason escalated is a worker\'s question that is the owner\'s call: name the worker\'s (or planner\'s) message with --re <m-id>, so its words and the owner\'s answer are linked (supervisor.md §3)');
  }
  const blocks = asList(flags.blocks);
  for (const b of blocks) if (!tickets().has(b) && !isIncident(logGet(b)) && !(cls === 'production-remediation' && /^(remediation|release):\S+$/.test(b))) die(`--blocks ${b}: no such ticket (or incident)`);
  // a door a ticket waits on, or that a planner or worker raised (--re), is one approve-plan will cite
  const raisedBy = logGet(flagStr('re') ?? '');
  if (kind === 'one-way-door' && !doorCovers({ ticket: flagStr('ticket'), goal: flagStr('goal') }) && (blocks.some((b) => tickets().has(b)) || (raisedBy && ['ticket', 'planner'].includes(writerClass(raisedBy.created_by ?? raisedBy.by))))) die('this one-way door is for a plan, and its answer approves one only for the ticket or goal it names, or the owner is asked again: add --ticket <id> (that ticket\'s plan), or --goal <g-id> (any plan serving that goal)');
  // a remediation question names the remediation (and a rollback its release), so the answer
  // approves that and nothing else
  let ownerSaid = null;
  let remediationPin = null;
  // the owner's own words, recorded like a chat answer's --said; never a way to bring back a default
  if (flagStr('owner-said') !== undefined && !flagStr('owner-said').trim()) die('--owner-said is the owner\'s words, verbatim; it can\'t be blank');
  if (flagStr('owner-said') && def) die('--owner-said goes without --default: the owner asked to be asked (or said no before), so only their answer settles it');
  if (cls === 'production-remediation' && !['trust', 'proposal'].includes(kind)) {
    const rs = blocks.filter((b) => b.startsWith('remediation:'));
    if (rs.length !== 1) die('a production-remediation question names its remediation in --blocks remediation:<action> (and, for a rollback, release:<version>)');
    const r = remediationOf(rs[0].slice('remediation:'.length));
    const rel = blocks.filter((b) => b.startsWith('release:'));
    if (r.kind === 'rollback' && rel.length !== 1) die('a rollback question names its target in --blocks release:<version>');
    if (r.kind !== 'rollback' && rel.length) die(`${r.name} is a ${r.kind}, not a rollback: it takes no release`);
    if (rel.length && !migrationsSince(rel[0].slice('release:'.length))) die(`no deploy of ${rel[0].slice('release:'.length)} was observed by a sensor: a rollback goes to a release the sensors saw`);
    upkeepAllows('a remediation', { noForce: true });
    // pin what the owner is shown: remediate refuses if this entry changes after they answer
    remediationPin = { name: r.name, sha: r.sha, entry_hash: remediationEntryHash(loadSettings().remediations[r.name]) };
    // a default is the recommendation or nothing: silence never runs something the owner wasn't recommended
    const rec = flagStr('recommendation');
    if (!rec) die('a production-remediation question needs --recommendation');
    if (def && def.trim().toLowerCase() !== rec.trim().toLowerCase()) die('a production-remediation default is its recommendation (or there is none): silence never runs anything else');
    // after the owner's no, not again for the same remediation and target, whichever incident is named
    const hold = remediationHold(rs[0], rel[0] ?? null, r.valid_minutes);
    if (hold && !flagStr('owner-said')) die(remediationHoldWords(r.name, rel[0] ?? null, hold, r.valid_minutes));
  }
  // kept on every question that gives them, so the daily review reads why it was asked and the
  // chat-quote check holds them to what the owner typed
  ownerSaid = about?.owner_said ?? (flagStr('owner-said')?.trim() || null);
  if (!orderAsked && cls !== 'browser-handover' && !flagStr('goal') && !flagStr('ticket') && !blocks.length && !['trust', 'proposal'].includes(kind)) warn('this question names no --goal, --ticket or --blocks: when it serves a goal, add --goal <g-id> so the goal shows it');
  // A question that asks about several acts names them up front; the owner's card lists them, and
  // the answer approves each once and nothing else (constitution.md §3, one answer, one act).
  const approves = [...new Set(asList(flags.approves).flatMap((x) => String(x).split(',')).map((x) => x.trim()).filter(Boolean))];
  // A Self or exterior change names its one chore, the branch its draft is on (checked with the
  // link below), so the chore waits on the owner and merge lands the file in that chore only.
  const oneAct = ['self-change', 'exterior-change'].includes(cls);
  if (oneAct && !approves.length) die(`a ${cls} question names its chore: --approves chore-<slug>, the chore whose branch the link pins`);
  if (oneAct && (approves.length !== 1 || !/^chore-[a-z0-9][a-z0-9-]*$/.test(approves[0]))) die(`a ${cls} question approves exactly one act, the chore chore-<slug> whose branch holds the draft`);
  if (approves.length) {
    if (!['owner-decision', 'one-way-door'].includes(kind)) die(`--approves belongs on an owner-decision or one-way-door question, not ${kind}`);
    if (approves.length < 2 && !oneAct && cls !== 'merge-chore') die('--approves names two or more acts; a question about one act needs no --approves');
    if (approves.length > 10) die('--approves names at most 10 acts; split the question');
    for (const a of approves) if (!(tickets().has(a) || /^chore-[a-z0-9][a-z0-9-]*$/.test(a) || /^plan-[a-z0-9][a-z0-9-]*$/.test(a))) die(`--approves ${a}: name a ticket id, chore-<slug> or plan-<feature>`);
  }
  const open = questions().filter((x) => x.status === 'open');
  let evidence = asList(flags.evidence);
  // the owner's turn a declined job was asked again on (kit-165): evidence, never about_turn, so it answers nothing
  if (reask !== undefined && cls === 'recurring-edit') evidence = [...new Set([...evidence, reask])];
  let recommendation = flagStr('recommendation') ?? '';
  if (kind === 'trust') {
    if (open.some((x) => x.kind === 'trust' && x.class === cls)) die(`a trust question for ${cls} is already open`);
    if (open.filter((x) => x.kind === 'trust').length >= 2) die('two trust questions are already open');
    const ev = trustEvidence(cls);
    const r = rungFor(cls);
    if (r >= L.classes[cls].ceiling) die(`${cls} is already at its ceiling (rung ${r})`);
    if (!ev.meets_agreement) die(`${cls}: the owner agreed with the recommendation on ${ev.agreement_questions.length ? `${Math.round((ev.agreement ?? 0) * 100)}% of the last ${ev.agreement_questions.length}` : 'no'} answered questions; a trust question needs ${L.promotion.agreement * 100}% of the last ${L.promotion.agreement_window} (constitution.md §2)`);
    evidence = [...new Set([...evidence, ...ev.agreement_questions, ...ev.uncorrected_acts.slice(-10)])];
    if (!recommendation) recommendation = `move ${cls} to rung ${r + 1} (${RUNG[r + 1]})`;
  }
  let scope = flagStr('scope') ?? null;
  // the owner said not to use this sensor: nothing asks about it again until they reverse that
  if (flagStr('sensor') && declinedSensors().has(flagStr('sensor'))) die(`the owner said not to use the sensor ${flagStr('sensor')}: it isn't asked about again until sensor reconsider ${flagStr('sensor')}`);
  // an incident-fix question is scoped by its incident's computed severity, and says when merging deploys
  let context = ownerText(flagStr('context'));
  if (remediationPin) context = [context, `This runs ${remediationPin.name} at script blob ${remediationPin.sha}.`].filter(Boolean).join('\n\n');
  if (ownerSaid) context = [context, `The owner said: ${ownerSaid}`].filter(Boolean).join('\n\n');
  if (goalMet) context = [context, goalMet.words, goalMet.listing].filter(Boolean).join('\n\n');
  if (goalMet) recommendation = GOAL_MET_CHOICES[0].label;
  if (recurringText) [context, recommendation] = [[context, recurringText].filter(Boolean).join('\n\n'), 'Yes'];
  if (cls === 'incident-fix' && !['trust', 'proposal'].includes(kind)) {
    upkeepAllows('an incident fix');
    const incs = blocks.map((b) => logGet(b)).filter(isIncident);
    if (incs.length !== 1) die(`an incident-fix question names exactly one incident in --blocks <p-id>; it names ${incs.length}`);
    const inc = incs[0];
    const want = sevScope(incidentSeverity(inc));
    if (scope && scope !== want) die(`${inc.id} has computed severity ${incidentSeverity(inc)}: its scope is ${want}, not ${scope}`);
    scope = want;
    if (releasesOnMerge()) context = [context, 'Merging deploys this fix to production (release: "merge").'].filter(Boolean).join('\n\n');
  }
  // Below rung 2 a default can never fire, so it would only be a promise the kit can't keep; and the
  // rung it was asked on is recorded (why_asked), so a later promotion never wakes it (defaultGap).
  if (def !== null && onLadder && rungFor(cls, scope) < 2) die(`${cls}${scope ? ` (${scope})` : ''} is on rung ${rungFor(cls, scope)}: no --default until it's on rung 2`);
  // --deadline 15m|2h|<time>: the default may fire before question_default_after_hours
  const dl = flagStr('deadline');
  if (dl !== undefined && !def) die('--deadline goes with --default: it is when the default may be applied');
  // a shorter wait than question_default_after_hours is for an incident fix only (supervisor.md, Incidents)
  if (dl !== undefined && !['incident-fix', 'production-remediation'].includes(cls)) die('--deadline is for an incident-fix or production-remediation question; other defaults wait question_default_after_hours');
  const dm = /^(\d+)(m|h)$/.exec(dl ?? '');
  const deadlineAt = dl === undefined ? null : dm ? new Date(Date.now() + Number(dm[1]) * (dm[2] === 'h' ? 3600000 : 60000)).toISOString() : !Number.isNaN(Date.parse(dl)) ? new Date(dl).toISOString() : die('--deadline is minutes or hours (15m, 2h) or a time');
  if (deadlineAt && Date.parse(deadlineAt) < Date.now() + 15 * 60000 - 1000) die('--deadline is at least 15 minutes away: the owner needs time to see it');
  // the remediation entries a governance-edit question would approve: the owner sees each one
  const remediationsAsked = jsonFlag('remediations');
  let remediationEntries;
  if (remediationsAsked !== undefined) {
    if (cls !== 'governance-edit') die('--remediations goes with --class governance-edit: a remediation entry is the owner\'s');
    if (!isObj(remediationsAsked) || !Object.keys(remediationsAsked).length) die('--remediations is a JSON object: { "<name>": <the entry that would land> | null to remove }');
    remediationEntries = Object.entries(remediationsAsked).map(([name, e]) => {
      if (e !== null && !(isObj(e) && typeof e.script === 'string' && /^[0-9a-f]{40}$/.test(e.sha ?? ''))) die(`--remediations ${name}: an entry has its script and its 40-character sha, or null to remove it`);
      return { name, script: e?.script ?? null, sha: e?.sha ?? null, entry_hash: remediationEntryHash(e) };
    });
    // what the owner reads in the Inbox says exactly what approving this lands
    context = [context, `Approving this lands: ${remediationEntries.map((e) => (e.sha ? `${e.name} (${e.script} at blob ${e.sha})` : `the removal of ${e.name}`)).join('; ')}`].filter(Boolean).join('\n\n');
  }
  // A repo link change asked in the supervisor's own words (--link-change): the kit writes the lines
  // the owner's answer binds by (linkAnswerCovers), from main's settings, and nobody else may: a
  // binding line typed or quoted in the question's own words is refused, so it never approves by accident.
  // checked as stored (ownerText turns a typed \n into a line), line by line, on any line break, and
  // broadly: whatever the binder could read as a line (linkAnswerCovers.lines) is refused
  const typed = `${q}\n${context ?? ''}`.split(/\r\n|\r|\n/);
  if (typed.some((l) => l.includes(linkAnswerCovers.HEADER) || (/^\s*links\./.test(l) && /main\s+has/.test(l)))) die('--question and --context may not hold a repo link approval line ("links.<id>[.<field>]: main has …; would be …") or its header: the kit writes them, from --link-change');
  if (flagStr('change') !== undefined && ['governance-edit', 'gate-change'].includes(cls)) die('--change belongs on a goal-change question; a repo link change is --link-change \'{"link":"<id>","field":"<field>","value":<value>}\' (or "entry" for an add or a removal)');
  const linkChange = jsonFlag('link-change');
  if (linkChange !== undefined) {
    if (!['governance-edit', 'gate-change'].includes(cls)) die('--link-change goes with --class governance-edit or gate-change: a repo link change is the owner\'s');
    // its answer approves the change only as a yes: the question recommends yes and offers no other choice
    if (recommendation.trim().toLowerCase() !== 'yes' || flags.choices !== undefined || flags.options !== undefined) die('--link-change asks yes or no: --recommendation yes, and no --choices or --options (only the owner\'s yes approves the change)');
    const shape = '--link-change: each item is {"link":"<id>","field":"<field>","value":<value>} or {"link":"<id>","entry":{…} | null}';
    const items = Array.isArray(linkChange) ? linkChange : [linkChange];
    if (!items.length) die(shape);
    const mainLinks = mainSettings(null)?.links ?? {};
    const after = Object.assign(Object.create(null), structuredClone(mainLinks));
    for (const it of items) {
      if (!isObj(it) || typeof it.link !== 'string' || Object.hasOwn(it, 'entry') === (Object.hasOwn(it, 'field') || Object.hasOwn(it, 'value'))) die(shape);
      const onMain = ownEntry(mainLinks, it.link);
      if (Object.hasOwn(it, 'field')) {
        if (!onMain) die(`--link-change: ${it.link} is not a link on main; ask about it whole: {"link":"${it.link}","entry":{…}}`);
        if (!ownersKind(onMain)) die(`--link-change: ${it.link} is a ${onMain.kind} link, the supervisor's (link set)`);
        if (!linkFields(onMain.kind).includes(it.field) || !LINK_KINDS[onMain.kind].ownerClass(it.field) || !Object.hasOwn(it, 'value')) die(`--link-change: "${it.field}" is not a field of a ${onMain.kind} link the owner approves, with its value`);
        after[it.link] = { ...ownEntry(after, it.link), [it.field]: it.value };
      } else if (it.entry === null) {
        if (!onMain) die(`--link-change: ${it.link} is not a link on main; there is nothing to remove`);
        delete after[it.link];
      } else {
        if (!isObj(it.entry) || !ownersKind(it.entry) && !ownersKind(onMain)) die('--link-change: an entry is a repo link\'s ({"kind":"repo",…})');
        after[it.link] = it.entry;
      }
    }
    const { errors } = registryProblems({ ...loadSettings(), links: after });
    if (errors.length) die(`--link-change: not a valid registry:\n  - ${errors.join('\n  - ')}`);
    const named = new Set(items.map((it) => it.link));
    const changes = linkFieldChanges(mainLinks, after).filter((c) => named.has(c.id));
    if (!changes.length) die('--link-change: main already has that; there is nothing to approve');
    context = [context, [linkAnswerCovers.HEADER, ...changes.map(linkFieldChanges.line)].join('\n')].filter(Boolean).join('\n\n');
  }
  const secrets = jsonFlag('secrets');
  if (secrets !== undefined) {
    if (kind !== 'owner-action') die('--secrets belongs on an owner-action question: the owner posts values, the supervisor never holds them');
    if (!Array.isArray(secrets) || !secrets.length || secrets.some((x) => !x || typeof x !== 'object' || Array.isArray(x))) die('--secrets is a JSON array of objects: [{"name":"STRIPE_TEST_KEY","sink":"rails-credentials:test:stripe.secret_key"}, …]');
    if (secrets.length > MAX_SECRETS) die(`at most ${MAX_SECRETS} secrets per question`);
    if (flags.default !== undefined) die('a question asking for secrets has no --default: only the owner can post them');
    const names = new Set();
    for (const x of secrets) {
      x.kind ??= 'string';
      if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(x.name ?? '')) die(`secret name "${x.name}" must be UPPER_SNAKE_CASE`);
      if (names.has(x.name)) die(`secret ${x.name} is listed twice`);
      names.add(x.name);
      if (!['string', 'file'].includes(x.kind)) die(`secret ${x.name}: kind is string or file`);
      const k = parseSink(x.sink);
      if (k.type === 'stdin' && !allowedCommand(k.argv)) die(`secret ${x.name}: \`${k.argv.join(' ')}\` is not in settings.secret_commands, the commands the owner lets a secret be piped to`);
      if (x.from_root !== undefined) die(`secret ${x.name}: from_root is the kit's, recorded from from`);
      if (x.from !== undefined) {
        if (x.kind !== 'string') die(`secret ${x.name}: a copied secret is a string, not a file`);
        const src = parseSecretSource(x.from);
        let root;
        try { root = secretSourceRoot(src.repo); } catch (e) { die(`secret ${x.name}: ${e.message}`); }
        if (!fs.existsSync(path.join(root, sourceStoreFile(src)))) die(`secret ${x.name}: ${src.repo} (${root}) has no ${sourceStoreFile(src)}`);
        if (HIDDEN_CHARS.test(root)) die(`secret ${x.name}: ${src.repo}'s folder has a control or direction character in its name; move or link it under a plain name`);
        // resolved once, here: the card shows this folder and the copy reads only from it
        x.from_root = root;
      }
    }
    // a SOPS store takes a question's secrets in one post, and a copy is posted apart from a paste
    const sopsFile = (x) => { const k = parseSink(x.sink); return k.type === 'sops' ? k.file : null; };
    for (const file of new Set(secrets.map(sopsFile).filter(Boolean))) {
      const group = secrets.filter((x) => sopsFile(x) === file);
      if (group.some((x) => x.from !== undefined) && group.some((x) => x.from === undefined)) die(`${file}: its secrets here are all copied (from) or all pasted; ask for the others in a question of their own`);
    }
  }
  // A question with no default stops the work behind it until the owner answers (supervisor.md §6,
  // Ask with a default where you can). Where a default is allowed, a clarification and an
  // owner-decision in a ladder class on rung 2 or above carry one, or say with --no-default why
  // silence can't go ahead. Not where silence is never a yes (a one-way door, the owner's alone, an
  // answer after the owner's no, a secret), below rung 2, nor on the kit's own wordings; the kinds
  // whose job is to ask (trust, proposal, goal-definition, goal-approval, owner-action, review) never.
  let noDefault = flagStr('no-default');
  if (flags['no-default'] !== undefined && !noDefault?.trim()) die('--no-default says why this can\'t go ahead on the owner\'s silence; it can\'t be blank');
  noDefault = noDefault?.trim();
  if (noDefault && def !== null) die('--default or --no-default, not both');
  const rungNow = onLadder ? rungFor(cls, scope) : null;
  // owner-only says the constitution reserves the call to the owner (its owner_only list, a one-way
  // door, a class a process doc has the owner rule on each time: OWNER_ASKED). On an owner-decision
  // or clarification in a constitutional class, or a ladder class on rung 2 or 3, it was a way past
  // the default the rung needs or past deciding it (silenceNeverYes, below), so it is refused there.
  // A classless question, a class nothing lists, rung 1, and the kinds whose job is to ask
  // (owner-action, proposal, goal-*, one-way-door, …) keep it: it changes nothing for them.
  // (The kit's own wordings, KIT_WORDED, are in no constitutional or ladder class, so they never meet this.)
  // A chore merge is the owner's when the chore changes files outside project/ (choreOutside, what
  // merge reads): asked naming the chore (--approves chore-<slug>), the answer merge --approved takes.
  const choreSlug = cls === 'merge-chore' ? approves.map((a) => /^chore-([a-z0-9][a-z0-9-]*)$/.exec(a)?.[1]).find(Boolean) : null;
  const choreFiles = choreSlug ? choreOutside(choreSlug) : null;
  if (choreSlug && choreFiles === null) die(`--approves chore-${choreSlug}: no branch chore-${choreSlug} to read; push it first, so the question shows what it changes`);
  if (choreSlug && !choreFiles.length) die(`chore-${choreSlug} changes nothing outside project/, so merging it is yours: merge --chore ${choreSlug} (supervisor.md §5)`);
  const ownKind = ['owner-decision', 'clarification'].includes(kind) && !OWNER_ASKED[cls] && !choreFiles?.length;
  const ownClass = cls && ((L.constitutional ?? []).includes(cls) || rungNow >= 2);
  if (reasons.includes('owner-only') && ownKind && ownClass) die(`reason owner-only means the constitution reserves the call to the owner (owner_only: ${(L.owner_only ?? []).join(', ')}); ${cls}${scope ? ` (${scope})` : ''} isn't one, it is ${rungNow ? `on rung ${rungNow} (${RUNG[rungNow]})` : 'constitutional, the supervisor\'s own call'}. ${reasons.some((r) => r !== 'owner-only' && OWNERS_REASONS.includes(r)) ? 'Drop owner-only: your other reasons say why it is the owner\'s' : `Name what makes it the owner's instead: ${OWNERS_REASONS.filter((r) => r !== 'owner-only').join(', ')}`}${rungNow === 2 ? ', or below-rung with its --default (or --no-default "<why silence can\'t be a yes>")' : ''} (constitution.md §2, supervisor.md §6)`);
  // A constitutional class, or a ladder class on rung 3, is the supervisor's own call: decided,
  // logged and reported, and the owner corrects it (constitution.md §2, Three kinds of decision).
  // It is asked only when something makes it the owner's (OWNERS_REASONS), or in the owner's own
  // words asking for it (--owner-said, kept on the question). How sure the supervisor is goes in the
  // decision, not a question. A worker's hold on an incident fix is escalated (supervisor.md §2).
  const ownCall = ownKind && ownClass && ((L.constitutional ?? []).includes(cls) || rungNow === 3);
  // serves-no-goal is planning.md's stake-3 "should we build this at all?": about a feature, or a
  // strategy change, and never with a default (constitution §3: a question, not a default)
  if (reasons.includes('serves-no-goal') && ((cls && !['new-feature', 'strategy-change'].includes(cls)) || def !== null || flagNum('stake') !== 3)) die('reason serves-no-goal is the stake-3 "should we build this at all?" question about work that serves no goal (planning.md, Goals serve the strategy): --class new-feature or strategy-change (or none), --stake 3, and no --default');
  // a review-depth trial starts only on the owner's yes, never their silence (quality.md §3)
  if (cls === 'improvement-trial' && def !== null && REVIEW_DEPTH.test(String(flagStr('question') ?? ''))) die('a review-depth trial is tried only with the owner\'s yes (quality.md §3, Review depth): no --default; --no-default "<why>" or none');
  // the owner's words asking to be asked say so: a bare "ok" or "?" quotes nothing
  if (ownCall && !reasons.some((r) => OWNERS_REASONS.includes(r)) && flagStr('owner-said') !== undefined && (flagStr('owner-said').match(/[\p{L}\p{N}]+/gu) ?? []).length < 3) die('--owner-said is the owner\'s own words asking for this, verbatim: at least three words of theirs, not an acknowledgement');
  if (ownCall && !reasons.some((r) => OWNERS_REASONS.includes(r)) && flagStr('owner-said') === undefined) die(`${cls}${scope ? ` (${scope})` : ''} is ${rungNow === 3 ? `on rung 3 (${RUNG[3]})` : 'constitutional, the supervisor\'s own call'}, so this is yours to decide: log it as a decision or act (devteam.mjs decide --class ${cls} … or act --class ${cls} …) and report it; the owner corrects it if wrong. Ask only when something makes it the owner's: --reasons ${OWNERS_REASONS.filter((r) => r !== 'owner-only').join(', ')} (escalated with --re <the worker's m-id>), or --owner-said quoting the owner asking for it.${cls === 'incident-fix' ? ' A worker holding its fix for a person is asked as escalated: --reasons escalated --re <its blocked message> --no-default "…" (supervisor.md §2).' : ''}${cls === 'merge-chore' ? ' A chore that changes files outside project/ needs the owner\'s answer to merge: name it, --approves chore-<slug> (supervisor.md §5).' : ''}${cls === 'new-feature' ? ' Work that serves no goal or strategy line is asked as serves-no-goal: --stake 3 --reasons serves-no-goal (planning.md, Goals serve the strategy).' : ''}${reasons.includes('low-confidence') ? ' low-confidence alone is not one: decide, and say how sure you are (--confidence).' : ''} (supervisor.md §6)`);
  const silenceNeverYes = kind === 'one-way-door' || reasons.includes('one-way-door') || reasons.includes('serves-no-goal') || reasons.includes('owner-only') || (L.owner_only ?? []).includes(cls) || flagStr('owner-said') !== undefined || secrets !== undefined || KIT_WORDED(cls, kind);
  const wantsDefault = !silenceNeverYes && (kind === 'clarification' ? !onLadder || rungNow >= 2 : kind === 'owner-decision' && onLadder && rungNow >= 2);
  if (wantsDefault && def === null && !noDefault) die(`${kind === 'clarification' ? 'a clarification' : `${cls}${scope ? ` (${scope})` : ''} is on rung ${rungNow} (${RUNG[rungNow]}), so this question`} needs --default: the choice you would act on if the owner hasn't answered by the deadline, so the work goes on. If silence can't be a yes here, say why: --no-default "<why it can't go ahead without the owner>" (supervisor.md §6)`);
  if (noDefault && !wantsDefault) { warn('--no-default is for a question that would otherwise need a --default; this one doesn\'t, so it is left off'); noDefault = undefined; }
  // Each link is one thing to look at: a repo path, a url, a registry link or an artifact. A name
  // lets the question's text point at it inline ([[name]]). An artifact is pinned to where it was
  // and what it held when asked, in this one line: the question's hash covers its links, so
  // nothing is added to them later.
  const links = jsonFlag('links');
  if (links !== undefined && !Array.isArray(links)) die('--links is a JSON array of objects');
  const LINK_WAYS = ['path', 'url', 'link', 'artifact', 'preview'];
  const names = new Set();
  let arts = null;
  for (const l of links ?? []) {
    if (!isObj(l)) die('--links: each item is an object');
    const ways = LINK_WAYS.filter((k) => l[k] !== undefined);
    if (ways.length !== 1) die(`--links: "${l.title ?? '?'}" has exactly one of ${LINK_WAYS.join(', ')} (it has ${ways.join(', ') || 'none'})`);
    if (l.name !== undefined) {
      if (typeof l.name !== 'string' || !LINK_ID.test(l.name)) die(`--links: a name is lowercase words joined by - ("${l.name}")`);
      if (names.has(l.name)) die(`--links: the name "${l.name}" is used twice`);
      names.add(l.name);
    }
    if (l.link !== undefined && !ownEntry(loadSettings().links, l.link)) die(`--links: link "${l.link}" is not in settings links (devteam.mjs links)`);
    // a preview is named, never addressed: the question reads right on a laptop and on the box
    if (l.preview !== undefined && !(typeof l.preview === 'string' && PREVIEW_NAME.test(l.preview) && readPreviews().some((r) => r.name === l.preview))) die(`--links: no preview "${l.preview}" on this instance (devteam.mjs preview list)`);
    // an inline link is logged as given, so a credential in it would be in the log and every view of the question
    if (hasCredentials(l.url)) die(`--links: ${redactUrl(l.url)} carries credentials; ${CREDENTIALS_REFUSED}`);
    if (l.sha256 !== undefined) die('--links: sha256 is written by ask (the artifact as it is now), never given');
    if (l.blob !== undefined) die('--links: blob is written by ask (the draft as it is now), never given');
    if (l.at !== undefined && l.artifact === undefined) die('--links: at belongs to an artifact link');
    if (l.artifact !== undefined) {
      arts ??= allArtifacts();
      const all = arts.filter((a) => a.slug === l.artifact);
      if (!all.length) die(`--links: no artifact "${l.artifact}" (devteam.mjs artifacts)`);
      // A draft fetched from another machine (origin:<branch>, kit-750) is the Library's to show; a
      // question links main's copy or one in a worktree here, as before kit-750 (kit-752, ruling
      // a-20261122-082323258): with no at it is never picked, and naming it, or any at
      // when it is the only copy, is refused.
      const far = typeof l.at === 'string' && l.at.startsWith('origin:') ? [l.at] : all.every((a) => a.remote) ? all.map((a) => a.at) : null;
      if (far) die(`--links: artifact "${l.artifact}" in ${far.join(' and ')} is a draft from another machine, which a question can't link: check its branch out in a worktree here, or merge it to main, first`);
      const cands = all.filter((a) => !a.remote);
      const pick = l.at !== undefined ? cands.find((a) => a.at === l.at) : cands.length === 1 ? cands[0] : null;
      if (pick?.error) die(`--links: artifact "${l.artifact}" in ${pick.at} is broken (${pick.error}); fix it first (artifact check)`);
      if (!pick) die(`--links: artifact "${l.artifact}" is ${l.at !== undefined ? `not at ${l.at}; it is in ${cands.map((a) => a.at).join(' and ')}` : `in ${cands.map((a) => a.at).join(' and ')}`}; say which with "at"`);
      l.at = pick.at;
      l.sha256 = pick.fp;
    }
  }
  for (const [, n] of `${q}\n${flagStr('context') ?? ''}`.matchAll(/\[\[([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\]\]/g)) if (!names.has(n)) die(`--links: the text names [[${n}]] but no link has "name": "${n}"`);
  // A change to the strategy, the Self or the exterior is asked about one text: the draft's blob and
  // commit are pinned here, in this one line the question's hash covers. merge lands that blob and
  // no other, and the link shows the owner that commit's text however the branch moves after. The
  // Self's and the exterior's link is on the branch of the one chore the question names, read as a
  // branch (never a tag or another ref of that name).
  const world = worldFileFails.files().find((w) => w.cls === cls);
  if (world && projectInRepo) {
    const rel = world.rel;
    const l = (links ?? []).find((x) => isObj(x) && x.path === rel);
    if (!l?.ref) die(`--links: a ${cls} question links the draft it asks about, on its branch: {"title":"${world.title}","path":"${rel}","ref":"<the chore's branch>"}`);
    if (oneAct && l.ref !== approves[0]) die(`--approves ${approves[0]}: the link pins the draft on ${l.ref}; link it on ${approves[0]}, the chore's branch`);
    const commit = /^-/.test(l.ref) ? null : git(['rev-parse', '--verify', '--quiet', oneAct ? `refs/heads/${l.ref}^{commit}` : `${l.ref}^{commit}`]);
    const blob = commit && git(['rev-parse', '--verify', '--quiet', `${commit}:${rel}`]);
    if (!blob) die(`--links: no ${rel} at ${l.ref}; commit the draft to its branch first`);
    l.ref = commit;
    l.blob = blob;
  }
  // a question whose answer approves only as recommended carries one, so the owner's first yes approves
  const approvalRec = askApprovalRecommendation({ cls, kind, recommendation });
  // The rating: how much rides on the answer and how soon, and the open questions one answer
  // would settle. The kit orders the Inbox from it (inboxRanks); it is never part of what the
  // owner's answer covers.
  const rating = ratingFlags();
  const settles = idsFlag('settles');
  if (flags['settles-if'] !== undefined && !settles.length) die('--settles-if needs --settles <qid>…: the questions that answer settles');
  settleChecks({ self: null, kind, stake: rating.stake, settles, added: settles, settlesIf: flagStr('settles-if'), choices: jsonFlag('choices'), about: questionAbout({ goal: flagStr('goal'), ticket: flagStr('ticket'), blocks }) });
  if (rating.stake === undefined || rating.urgency === undefined) warn('rate it: --stake 1-3 --urgency 1-3, so the Inbox can put the most valuable question first (supervisor.md §6)');
  ratingWarnings({ ...rating, blocks, def });
  askPlainChecks({ q, context, kind, cls, secrets, reasons, confidence: flagNum('confidence'), recommendation, L });
  batchWarning({ kind, by, goal: flagStr('goal') ?? null });
  // the finding a Yes sets aside, live now; the owner reads for how long in the kit's words
  const acksAsked = askAcks();
  if (acksAsked) {
    recommendation = /^yes$/i.test(recommendation.trim()) ? 'Yes' : 'No';
    context = [context, `If you answer Yes, the reminder "${acksAsked.kind}: ${acksAsked.subject}" (${acksAsked.severity}${acksAsked.spent ? ', shown high now only because it has been set aside often' : ''}) is set aside for ${plural(acksAsked.days, 'day')}, or until what it says changes or it grows more severe (it says now: ${acksAsked.detail}). No, or no answer, keeps it up.`].filter(Boolean).join('\n\n');
  }
  // what the owner may already have said about it: never in the way of asking
  // and a decision they already made is refused, unless something material changed (--new-because)
  let newBecause = flagStr('new-because');
  if (newBecause !== undefined && !newBecause.trim()) die('--new-because says what materially changed since the owner answered; it can\'t be blank');
  // a recurring-edit question is its exact change, not its words: one pending question per job
  // and "main already has exactly this" (above) say when it may be asked again
  if (cls !== 'recurring-edit') try { newBecause = askLikeWarnings({ text: textOf(q, flagStr('context'), flagStr('recommendation'), [].concat(jsonFlag('choices') ?? []).map((c) => c?.label)), question: q, cls, kind, about: { goal: flagStr('goal'), ticket: flagStr('ticket'), blocks, secrets, links, sensor: flagStr('sensor') }, newBecause: newBecause?.trim(), by }); } catch (e) { warn(`the check for earlier answers failed (${e.message}); the question is asked anyway`); }
  // rung (c), the decisions about objectives and strategy: these say where they came from (kit-1084)
  const rungC = ['strategy-change', 'self-change', 'exterior-change', 'priority-change'].includes(cls) || !!orderAsked;
  // read before the no-from refusal, so a bad --change is refused for itself (kit-1088)
  const qChange = orderAsked ? { order: orderAsked } : recurringChange ?? goalChangeFlag(cls, kind);
  if (rungC && !from) die("no --from: where this question came from is unknown; name the owner's turn, the relayed-ask record or the record it came from (--from <id>)");
  // a recommendation the card draws as a choice can always be picked, with a note (pickLineBytes)
  // after the already-decided check, the change a goal-change proposes and --from, so those say their own words first
  if (approvalRec.refusal) die(approvalRec.refusal);
  if (recommendation && !['goal-approval', 'owner-action', 'review'].includes(kind) && !(secrets ?? []).length && pickLineBytes(recommendation, cls) > LINE_MAX) die(`--recommendation is ${Buffer.byteLength(JSON.stringify(recommendation)) - 2} bytes as the log writes it: the owner picks it as a choice, and their answer line holds it twice beside their note and a standing rule, so keep it to ${pickLabelMax(cls)} bytes or less (the reasons go in --context)`);
  // --dry-run: every check above has run (a refusal died, a warning went to stderr); say what would be asked, write nothing
  if (flags['dry-run']) {
    if (thread) die('--dry-run is for ask on the log, not a thread ask');
    out(`dry run: nothing asked or written. It would ask:\n  kind: ${kind}\n  class: ${cls ?? '(none)'}\n  rung: ${rungNow ?? '(none: not on the ladder)'}\n  default: ${def !== null ? `"${def}"` : noDefault ? `none (${noDefault})` : wantsDefault ? 'none' : 'not needed'}\n  question: ${q}`);
    return { dry: true };
  }
  const asked = {
    type: 'question', kind, class: cls ?? undefined, scope: scope ?? undefined, ticket: flagStr('ticket'), re: flagStr('re'), sensor: flagStr('sensor'), remediation: remediationPin ?? undefined, remediation_entries: remediationEntries, owner_said: ownerSaid ?? undefined, new_because: newBecause?.trim() || undefined, question: q, context: kind === 'goal-approval' ? [ownerText(flagStr('context')), forecastText(logGet(flagStr('goal')), goalForecast(logGet(flagStr('goal')))), registryAttestText(logGet(flagStr('goal')))].filter(Boolean).join('\n\n') : orderAsked ? [context, goalOrderText(orderAsked)].filter(Boolean).join('\n\n') : context,
    rule_scope: flagStr('rule-scope'), goal: flagStr('goal'), change: qChange, options: flags.options === undefined ? [] : listFlag('options'), choices: goalMet ? goalMet.choices ?? GOAL_MET_CHOICES : cls === 'recurring-edit' ? [{ label: 'Yes' }, { label: 'No' }] : acksAsked ? [{ label: 'Yes', detail: `Set the reminder aside for ${plural(acksAsked.days, 'day')}, or until what it says changes.` }, { label: 'No', detail: 'Keep it up: the fleet acts on it.' }] : jsonFlag('choices')?.map((c) => (isObj(c) && c.approves === false ? (({ approves: _, ...x }) => x)(c) : c)), met: goalMet ? { basis: goalMet.basis, reading: goalMet.reading } : undefined, links, recommendation: recommendation || undefined, confidence: flagNum('confidence'), default: def ?? undefined, no_default: noDefault,
    // a planner's default waits at least the 15 minutes integrity holds its line to, however short the
    // setting, counted from the line's own time (appendLog, after any wait for the file's lock: review
    // 15 E), so a short window is never cut below that floor by the wait
    deadline: def ? deadlineAt ?? (writerClass(by) === 'planner' ? ((at) => new Date(Date.parse(at) + plannerDefaultWait()).toISOString()) : new Date(Date.now() + Math.max(loadSettings().question_default_after_hours * 3600000, by === 'supervisor' ? 0 : 15 * 60000)).toISOString()) : undefined,
    blocks, ...rating, settles: settles.length ? settles : undefined, settles_if: settles.length ? flagStr('settles-if') : undefined,
    approves: approves.length ? approves : undefined, evidence, note: flagStr('note'), secrets, review, thread, acks: acksAsked && (({ spent, ...a }) => a)(acksAsked),
    about_turn: about?.about_turn, paths: about?.paths, seen: about?.seen, owner_said_turn: about?.owner_said_turn, owner_said_at: about?.owner_said_at, from,
    why_asked: { rung: onLadder ? rungFor(cls, scope) : undefined, ceiling: onLadder ? L.classes[cls].ceiling : undefined, reasons },
  };
  // the owed hand checks are listed whole, so a goal-met question too long for the log is refused here, naming what to cut
  if (goalMet?.listing && !lineFits(asked, by)) die(`the goal-met question with its ${goalMet.checks} hand check${goalMet.checks === 1 ? '' : 's'} is over ${LINE_MAX} bytes: ${flagStr('context') !== undefined ? 'shorten --context' : `drop or combine hand checks (goal hand-check ${flagStr('goal')} --drop <o-id> --reason r)`}`);
  return appendLog(asked, by);
}

/* turnClause start */
// Turn authority (turn-authority-1): the owner's words in a thread settle a question, lift a hold or
// correct a call through whole clauses of their turn, bound one span to one thing. These are the
// rules every writer and metrics share.
//
// Whether [start, end) of a turn is whole clauses. A clause starts at the turn's start, a line start,
// or after . ! ? or ; and whitespace; it ends at the turn's end, a line end, or one of those marks
// followed by whitespace or the end. A span may leave out a closing . or ;, never ? or !: "Ship it"
// is no clause of "Ship it? Or wait for CI?". A mark inside a word ("3.5") is no boundary.
export function clauseBounds(text, start, end) {
  const s = String(text);
  let k = start - 1;
  let gap = false;
  let line = false;
  while (k >= 0 && /\s/.test(s[k])) { gap = true; if (s[k] === '\n' || s[k] === '\r') line = true; k--; }
  const startOk = k < 0 || line || (gap && /[.!?;]/.test(s[k]));
  if (!startOk) return false;
  if (end >= s.length) return true;
  if (/[.!?;]/.test(s[end - 1]) && /\s/.test(s[end])) return true;
  let j = end;
  while (j < s.length && /[ \t]/.test(s[j])) j++;
  if (j >= s.length || s[j] === '\n' || s[j] === '\r') return true;
  return /[.;]/.test(s[end]) && (end + 1 >= s.length || /\s/.test(s[end + 1]));
}
// The clause around raw offset i, for a refusal to name: from the boundary before it to the mark
// (or line end) after it.
export function clauseAround(text, i) {
  const s = String(text);
  let a = i;
  while (a > 0 && !(s[a - 1] === '\n' || (/\s/.test(s[a - 1]) && a > 1 && /[.!?;]/.test(s[a - 2])))) a--;
  let b = i;
  while (b < s.length && s[b] !== '\n' && !(/[.!?;]/.test(s[b]) && (b + 1 >= s.length || /\s/.test(s[b + 1])))) b++;
  return s.slice(a, Math.min(b + 1, s.length)).trim();
}
// --said "<words>" as whole clauses of a turn: matched on whitespace-collapsed text, mapped back to
// raw UTF-16 offsets. { said, said_at } (said is the raw slice), or { why }.
export function turnClause(text, said, at = null) {
  const s = String(text);
  const want = String(said ?? '').replace(/\s+/g, ' ').trim();
  if (!want) return { why: 'say which words: --said "<whole clauses of the turn>"' };
  let flat = '';
  const map = [];
  for (let i = 0; i < s.length;) {
    if (/\s/.test(s[i])) { map.push(i); flat += ' '; while (i < s.length && /\s/.test(s[i])) i++; } else { map.push(i); flat += s[i]; i++; }
  }
  const found = [];
  for (let i = flat.indexOf(want); i !== -1; i = flat.indexOf(want, i + 1)) {
    const start = map[i];
    const end = map[i + want.length - 1] + 1;
    found.push({ start, end, whole: clauseBounds(s, start, end) });
  }
  if (!found.length) return { why: `"${want}" isn't in the turn` };
  const part = (m) => ({ why: `"${want}" is part of a clause; give the whole clause: "${clauseAround(s, m.start)}"` });
  let m;
  if (at !== null) {
    m = found.find((x) => x.start === at);
    if (!m) return { why: `no match of "${want}" starts at offset ${at}; matches start at ${found.map((x) => x.start).join(', ')}` };
    if (!m.whole) return part(m);
  } else {
    const whole = found.filter((x) => x.whole);
    if (!whole.length) return part(found[0]);
    if (whole.length > 1) return { why: `"${want}" is in the turn ${whole.length} times, at offsets ${whole.map((x) => x.start).join(', ')}; pick one with --at <offset>` };
    [m] = whole;
  }
  return { said: s.slice(m.start, m.end), said_at: [m.start, m.end] };
}
// --at <offset>: which match of a repeated clause, as a refusal lists them. null when not given.
export function clauseAt() {
  if (flags.at === undefined) return null;
  const n = Number(flagStr('at'));
  if (!Number.isInteger(n) || n < 0) die('--at <offset>: where the clause starts in the turn, a whole number (a refusal lists them)');
  return n;
}
// What is already bound to an owner's turn: answers (a clause, or the whole turn when said_at is
// absent) and corrections. A lifted hold (owner_said_turn) binds nothing. Spans overlap when they
// share an offset; the whole turn overlaps everything.
// (fix 19: an answer recorded with --rebind that the owner said wasn't theirs, rebind_void, binds nothing)
export const rebindVoided = (l, lines) => typeof l.rebind === 'string' && lines.some((x) => x !== l && x.type === 'question' && x.op === 'set' && x.id === l.id && x.rebind_void === l.turn && writerClass(x.by) === 'owner' && String(x.at) >= String(l.at));
// (round 20, final O's minor: nor one the owner's own later answer to that question replaced, an Inbox override:
// the turn spent on the rebind is released, so it can still be recorded for the question its chip showed)
export const rebindReleased = (l, lines) => rebindVoided(l, lines) || (typeof l.rebind === 'string' && lines.some((x) => x !== l && x.type === 'question' && x.op === 'set' && x.id === l.id && x.answer !== undefined && writerClass(x.by) === 'owner' && String(x.at) >= String(l.at)));
export const turnBindings = (lines, uid) => lines.flatMap((l) => (l.op !== 'set' ? []
  : l.type === 'question' && l.turn === uid && !rebindReleased(l, lines) ? [{ id: l.id, at: l.at, kind: 'answer', span: Array.isArray(l.said_at) ? l.said_at : null, line: l }]
    : ['decision', 'act'].includes(l.type) && isObj(l.corrected) && l.corrected.turn === uid ? [{ id: l.id, at: l.at, kind: 'correction', span: Array.isArray(l.corrected.said_at) ? l.corrected.said_at : null, line: l }]
      : []));
export const spansOverlap = (a, b) => !a || !b || (a[0] < b[1] && b[0] < a[1]);
// The owner's turns in a thread, oldest first, from the fold's created_by (never a view's display by).
export const ownerTurnsIn = (threadId) => logObjects('turn').filter((x) => x.thread === threadId && x.created_by === 'owner').sort(byTime);
// The owner's newest turn in a thread, once everything after `after` has been read: refused, with
// those turns printed, unless --seen-turn names the newest. Returns its id.
export function ownerTurnsRead(threadId, after) {
  const all = ownerTurnsIn(threadId);
  const newest = all[all.length - 1]?.id ?? null;
  // by the log's order, not the clock: a turn stamped in the same millisecond is still after it
  const at = all.findIndex((x) => x.id === after.id);
  const later = at >= 0 ? all.slice(at + 1) : all.filter((x) => x.created_at > after.created_at);
  const seen = flagStr('seen-turn');
  if (later.length && seen !== newest) die(`the owner wrote in ${threadId} after ${after.id}; read it first, then run this again with --seen-turn ${newest}:\n${later.map((x) => `  ${x.id} ${x.created_at}: ${String(x.text ?? '').replace(UNSAFE_TEXT_ALL, ' ').replace(/\s+/g, ' ').trim()}`).join('\n')}`);
  if (!later.length && seen !== undefined && seen !== newest) die(`--seen-turn ${seen}: the newest owner turn in ${threadId} is ${newest}`);
  return newest;
}
/* turnClause end */
// The checks every record of the owner's word in chat shares: only the supervisor records it, and
// only with the owner's words verbatim. What they said, ready for the line.
export function chatAnswer(what) {
  if (process.env.DEVTEAM_ROLE !== 'supervisor' || logWriter() !== 'supervisor') die(`${what} --from-chat: the supervisor records what the owner said in its session; in your own terminal, answer directly`);
  if (!flagStr('said')?.trim()) die(`${what} --from-chat needs --said "<the owner's words, verbatim>"`);
  return flagStr('said').trim();
}
// An Inbox question in a thread: the supervisor's turn there, before the owner's, that names it (thread
// ask's question, or a reply's --refs question:<qid>). Without one, a yes in that thread may have been
// to anything, another question in it included.
export const questionNamed = (objects, thread, qid, before) => [...objects.values()].some((o) => o.type === 'turn' && o.thread === thread && o.created_by === 'supervisor' && o.created_at < before && (o.question === qid || (Array.isArray(o.refs) && o.refs.includes(`question:${qid}`))));
// Or (planner-asks-1) it is a planner's clarification and the owner wrote in a thread about it: its
// card's own (question:<qid>), or the planner's (planner:<feature>, Talk to the planner). What their
// words answer is what their write said (fix 16: --answering, the compose box's answering chip),
// checked by the kit when it wrote the owner's turn (plannerSaw, on the turn: the planner's open
// questions then, and the one question bound): never inferred from the turns above it, and never
// from a time a planner wrote. A class-less clarification approves nothing; every other question,
// the supervisor's one-way doors and owner-only calls among them, needs the supervisor's naming
// reply, as ever.
// What the owner's turn was written to, fixed on it by the kit (plannerSaw's planner_named: the open
// question their write answered, or none): a turn bound to one binds no other, the supervisor's own
// questions included, whatever order a later read shows.
// planner_named is on the owner's turn alone (integrity), with planner_open or, when the snapshot
// won't fit, alone and empty (plannerSaw): their words then bind to none.
export const boundElsewhere = (u, qid) => typeof u?.planner_named === 'string' && u.planner_named !== qid;
// The one question the owner's turn was written to (planner_named, never empty: the question was open
// when the kit wrote the turn), or null: a turn bound to none ('') or with no snapshot. Such a turn
// answers that question and no other, whole or by clauses; but (fix 17) it never blocks an
// instruction: thread ask --turn about it, and clauses of it (--said) for that question about it, are
// recorded as planning.md §5 says, as for a turn bound to none.
export const boundTo = (u) => (typeof u?.planner_named === 'string' && u.planner_named ? u.planner_named : null);
// fix 17 (a bound turn never blocks an instruction): what is bound to an owner's turn u (a
// turnBindings entry) that its being bound to a question lets stand beside the other. Its whole
// answer to the question its write answered (answerOfBound), beside clauses recorded as the owner's
// instructions; and a clause answering a question asked about u itself (thread ask --turn, so an
// instruction, never another question's answer: instructionOf), beside that whole answer. One turn
// still answers at most one question: every other whole answer, and every correction, holds it off.
export const answerOfBound = (u, b) => !!boundTo(u) && b.kind === 'answer' && !b.span && b.id === boundTo(u);
export const instructionOf = (u, b, objects = null) => b.kind === 'answer' && !!b.span && (objects ? objects.get(b.id) : logGet(b.id))?.about_turn === u.id;
// fix 18 (final K F1): what a question asked about an owner's turn bound to a planner's question may be: a
// plain owner instruction, nothing decision-shaped, so one span still settles one thing and the owner's
// answer to the planner never also settles a decision they weren't shown. Why q (a question line, or the
// folded question) isn't one, or null: a kind but clarification (owner-decision, a one-way door, trust, a
// proposal…), any class (the owner-only ones among them), something it approves or changes, secrets, an
// ack, remediations, a choice that approves, a one-way-door or owner-only reason, or a lifted no.
// (round 20, final O's suggestion: and --settles, whose answer tells the supervisor to withdraw other questions)
export const BOUND_ASK_REFUSED = ['class', 'approves', 'change', 'link-change', 'secrets', 'acks', 'remediations', 'order', 'sensor', 'scope', 'settles'];
export function boundAskWhy(q) {
  if (!isObj(q)) return null;
  if ((q.kind ?? 'owner-decision') !== 'clarification') return `it is a ${q.kind ?? 'owner-decision'} question`;
  const f = BOUND_ASK_REFUSED.find((k) => { const x = q[k.replace('-', '_')]; return x != null && !(Array.isArray(x) && !x.length); });
  if (f) return `it carries ${f.replace('-', '_')}`;
  if (Array.isArray(q.choices) && q.choices.some((c) => isObj(c) && c.approves !== undefined)) return 'a choice of it approves something';
  if ((Array.isArray(q.why_asked?.reasons) ? q.why_asked.reasons : []).some((r) => ['one-way-door', 'owner-only'].includes(r))) return 'it is asked for a one-way-door or owner-only reason';
  if (q.owner_said != null || q.owner_said_turn != null) return "it lifts the owner's no on a remediation";
  return null;
}
export const boundElsewhereWhy = (u, qid) => `--from-turn ${u.id}: when the owner wrote that turn, ${u.planner_named ? `their write in ${u.thread} answered ${u.planner_named}, not ${qid} (the question its answering chip showed); their words were to that one, and a turn answers one question (an instruction in it is still recorded: thread ask ${u.thread} --turn ${u.id} …, then --said)` : `their words in ${u.thread} answered no question: their write carried no answering chip (dismissed, an older page, the gateway API or a bare thread say), or the question it named was closed, rewritten since they saw it or not about that thread, or something of a planner's came after what their view showed (or the turn carried no view), or the kit couldn't keep what it saw on the turn`}. Name ${qid} there (--refs question:${qid}) and record the owner's answer to that`;
export const questionBound = (objects, thread, qid, before, u = null) => {
  if (boundElsewhere(u, qid)) return false;
  const q = objects.get(qid);
  const planner = q?.type === 'question' && writerClass(q.created_by) === 'planner';
  if (!planner || !Array.isArray(u?.planner_open)) return questionNamed(objects, thread, qid, before);
  const ref = objects.get(thread)?.subject?.ref;
  const card = ref === `question:${qid}`;
  if (!card && ref !== `planner:${planFeature(q.created_by)}`) return questionNamed(objects, thread, qid, before);
  // fix 16: bound only as the owner's write said (--answering, kept as planner_named by plannerSaw).
  // boundElsewhere above has refused every other string, so this holds only for planner_named === qid;
  // a snapshot with no planner_named (a hand-edited line: the kit always writes one) binds nothing,
  // never the card's or the only open question (fix 17: the redundant sawOpen check final I's Mo
  // showed is gone; plannerSaw binds only a question that is open, so it is in the snapshot)
  return u.planner_named === qid;
};
// fix 19 (the operator's design call after finals M and N): a chip is a reservation, not a label for life.
// chipOf: the question the owner's write carried its answering chip for, whether the kit bound the turn to
// it (planner_named) or couldn't (planner_unlinked, beside an empty planner_named); null for any other turn.
export const chipOf = (u) => boundTo(u) ?? (u?.planner_named === '' && typeof u?.planner_unlinked === 'string' && u.planner_unlinked ? u.planner_unlinked : null);
// While that question is open (unrecorded) the turn is reserved for it: recorded only as its answer (a bound
// turn; or, with --rebind, another open planner question of the thread), plus plain instruction clauses. No
// decision is taken from it. Once the question is recorded from another turn, or closes, the turn is free:
// recorded as anything, a decision included, one decision at most (turnDecisionWhy). open(qid): whether a
// question is open now (the fold's), or at a line of the log (metrics).
export const qOpenNow = (qid) => { const q = logGet(qid); return q?.type === 'question' && threadQuestion(q).status === 'open'; };
export const reservedFor = (u, open = qOpenNow) => { const q = chipOf(u); return q && open(q) ? q : null; };
export const reservedWords = (u, q, why) => `the owner sent ${u.id} with the answering chip for ${q}, which is still open, so the turn is kept for ${q}: it is recorded only as ${q}'s answer, plus their plain instructions (thread ask ${u.thread} --turn ${u.id} --kind clarification, then --said), never a decision (${why}) while ${q} is open. Record ${q} first (from this turn or another), or say why this turn answers something else: another planner question of this thread with answer <q-id> --from-turn ${u.id} --rebind "<one line why>"; anything else, ask them in the Inbox`;
// What on an owner's turn is a decision record, by the record's id (so a question asked about the turn and
// the clause that settles it are one): a whole-turn answer (a question's answer, a goal's decision); a clause
// recorded as a decision-shaped question's answer, or with an autonomy direction or a standing rule; a
// decision-shaped question asked about the turn (thread ask --turn: a kind but clarification, a class,
// something it approves, a lifted no, …); a correction from it.
export function turnDecisions(lines, uid, objects = readLog().objects) {
  const found = new Map();
  for (const l of lines) {
    if (l.type === 'question' && l.op === 'set' && l.turn === uid && l.answer !== undefined && !rebindReleased(l, lines)) {
      if (!Array.isArray(l.said_at) || boundAskWhy(objects.get(l.id)) || l.autonomy != null || l.standing_rule) found.set(l.id, l);
    } else if (l.type === 'question' && (l.op ?? 'new') === 'new' && (l.about_turn === uid || l.owner_said_turn === uid) && boundAskWhy(l)) found.set(l.id, l);
    else if (['decision', 'act'].includes(l.type) && l.op === 'set' && isObj(l.corrected) && l.corrected.turn === uid) found.set(l.id, l);
  }
  return found;
}
// One owner turn, at most one decision record: on a turn that carried a chip, why recording id from it would
// make a second one (null when it wouldn't). The turn used as its question's answer is spent.
export const turnDecisionWhy = (u, id, lines = readLog().lines) => {
  if (!chipOf(u)) return null;
  const other = [...turnDecisions(lines, u.id).keys()].find((x) => x !== id);
  return other ? `the owner's turn ${u.id} is already the source of ${other}, and one owner turn is the source of at most one decision record: ask them the rest in the Inbox` : null;
};
// --rebind "<why>": the supervisor records a turn bound to one planner question as the answer to another open
// question of the same planner about the same thread (the owner wrote to the wrong one of two). The card and
// thread show say so, the owner can say it wasn't (answer <q> --unrebind), and metrics counts both.
export const rebindText = () => {
  if (flags.rebind === undefined) return null;
  const w = String(flagStr('rebind') ?? '').replace(/\s+/g, ' ').trim();
  if (!w || w.length > 300 || UNSAFE_TEXT.test(w)) die('--rebind "<one line>": why that turn answers this question rather than the one its chip showed, at most 300 characters');
  return w;
};
export function rebindWhy(u, qid, objects = readLog().objects) {
  const q2 = boundTo(u);
  if (!q2) return `${u.id} was bound to no question${u.planner_unlinked ? ` (the kit couldn't bind it to ${u.planner_unlinked})` : ''}; only a turn bound to a planner's question is recorded as another of its questions' answer`;
  if (q2 === qid) return `${u.id} was sent to ${qid} itself: record it without --rebind`;
  const q = objects.get(qid);
  const w = objects.get(q2)?.created_by;
  if (q?.type !== 'question' || writerClass(q.created_by) !== 'planner' || q.created_by !== w) return `only another question of the planner that asked ${q2} (${w}) is answered this way, and ${qid} isn't one`;
  const ref = objects.get(u.thread)?.subject?.ref;
  // round 25 (final Y F1): a turn there names qid only if it came before the owner's: a naming written after it can't
  // make their words, sent to q2, a reply to qid, and take them off q2's hold. Before by the thread's order as the
  // owner read it (turnAt: the supervisor's turn at its time, as questionNamed reads a naming; a planner's at the kit's
  // first sight of it, never the time it wrote), not by the log's line order, which runs writer file by writer file
  // (round 26, final AA N3, a known gap left as is: when planner-questions-seen.json is begun afresh, notePlannerSeen's
  // begin pass stamps each planner turn already in the log at its own line's time, which the planner wrote, so a
  // back-dated planner naming would count as before the owner's turn here. A planner can't reply in a card thread, so
  // only a hand-written line reaches it, and the chip's question still gets its whole window from the rebind.)
  const seen = ref === `planner:${planFeature(w)}` || ref === `question:${qid}` ? null : seenPlaces(objects);
  const about = !seen || [...objects.values()].some((o) => o.type === 'turn' && o.thread === u.thread && o.created_by !== 'owner' && typeof u.created_at === 'string' && String(turnAt(o, seen)) < u.created_at && namingOf(o, objects).includes(qid));
  return about ? null : `${qid} isn't a question of ${u.thread} before ${u.id} (the planner's thread, ${qid}'s card's, or one where a turn named ${qid} before the owner wrote ${u.id})`;
}
// IT-1: why p isn't a path in the repo as thread ask --paths names one (null when it is): relative,
// forward slashes, no empty, . or .. segment, at most 300 bytes, no control characters
export function sessionPathProblem(p) {
  if (typeof p !== 'string' || !p || Buffer.byteLength(p) > 300) return 'a path of 1 to 300 bytes';
  if (/[\p{Cc}\\]/u.test(p) || p.startsWith('/')) return 'relative, with forward slashes and no control characters';
  if (p.split('/').some((x) => x === '' || x === '.' || x === '..')) return 'with no empty, . or .. segment';
  return null;
}
// IT-1: why the owner's turn u isn't one the box's gateway signed for the owner (null when it is):
// its proof checks at the turn's own time (so a turn bound minutes later still passes), for these
// words and files in this thread (and, on a thread's first turn, its title and subject), and no
// other turn or thread line holds its nonce. Off the box nothing is signed.
export function signedTurnProblem(u, objects = readLog().objects) {
  if (!threadsNeedGateway()) return 'this instance runs off the box, with no gateway, so no turn here is signed';
  const pr = u.proof;
  if (!isObj(pr)) return 'it carries no signature from the gateway (a turn from a terminal, the hub, MCP, someone not the owner, or one too long to keep it)';
  const w = ownerTurnProofProblem(pr, Date.parse(u.created_at));
  if (w) return w;
  const b = proofBody(pr);
  if (!b) return "its signed body can't be read";
  const files = Array.isArray(b.files) ? b.files : [];
  const words = typeof b.text === 'string' && b.text.trim() ? b.text.trim() : `${plural(files.length, 'file')} dropped`;
  if (words !== u.text) return "the gateway signed other words than this turn's";
  const fl = (v) => JSON.stringify((Array.isArray(v) ? v : []).map((f) => [f?.name, f?.bytes]));
  if (fl(files) !== fl(u.files)) return "the gateway signed other files than this turn's";
  if (typeof b.id === 'string') {
    if (b.id !== u.thread) return 'the gateway signed it for another thread';
  } else {
    const t = objects.get(u.thread);
    const first = [...objects.values()].filter((o) => o.type === 'turn' && o.thread === u.thread).sort(byTime)[0];
    if (!t || first?.id !== u.id) return "it was signed to start a thread, and this turn isn't that thread's first";
    if (threadTitle(uncapped(typeof b.title === 'string' ? b.title : '').trim()) !== t.title) return "the gateway signed another title than this thread's";
    if (JSON.stringify(uncapped(b.subject) ?? null) !== JSON.stringify(t.subject ?? null)) return "the gateway signed another subject than this thread's";
  }
  const twin = [...objects.values()].find((o) => ['turn', 'thread'].includes(o.type) && o.proof?.nonce === pr.nonce && o.id !== u.id && !(o.type === 'thread' && o.id === u.thread));
  if (twin) return `its signature is ${twin.id}'s too`;
  return null;
}
// --from-turn: the owner said it in a thread, in a turn already verbatim in the log, and the supervisor
// records the decision it settles, as from chat but with the turn in place of a quote, so no
// transcript check is needed. One turn settles one question, and only one it is bound to: asked in
// the turn's own thread before it, or asked with no thread (in the Inbox) before it and named in the
// turn's thread by the supervisor before the turn, or in a thread about it (questionBound), so the
// words were said to it.
export function turnAnswer(what, v) {
  if (process.env.DEVTEAM_ROLE !== 'supervisor' || logWriter() !== 'supervisor') die(`${what} --from-turn: the supervisor records what the owner said in a thread; in your own terminal, answer directly`);
  if (flags['from-chat']) die(`${what}: --from-turn or --from-chat, not both`);
  const uid = flagStr('from-turn');
  if (!TURN_ID.test(uid ?? '')) die(`${what} --from-turn <u-id>: the owner's turn whose words settle it`);
  const u = logGet(uid);
  if (u?.type !== 'turn') die(`--from-turn ${uid}: no such turn`);
  if (u.created_by !== 'owner') die(`--from-turn ${uid}: that turn is the ${u.created_by}'s; only the owner's words settle a question`);
  // IT-1: an owner's-word question (thread ask --turn --paths) is settled only by clauses of the turn
  // it is about, and only when the box's gateway signed that turn for the owner: else it takes the
  // normal route, the owner's own answer in the Inbox card
  if ((v.paths ?? logGet(v.id)?.paths) !== undefined) {
    if (flags.said === undefined) die(`--from-turn ${uid}: ${v.id} names paths (an owner's-word question): it is settled by whole clauses of the turn it is about, with --said`);
    const why = signedTurnProblem(u);
    if (why) die(`--from-turn ${uid}: ${v.id} names paths, and only a turn the box's gateway signed for the owner settles that; this one doesn't hold (${why}). The owner answers it in the Inbox card`);
  }
  // --said: whole clauses of the turn the question was asked about (thread ask --turn), a span no
  // other binding on the turn overlaps, with what the owner wrote since the question read first
  if (flags.said !== undefined) {
    if (flags.rebind !== undefined) die('--rebind goes with a whole-turn answer (answer <q-id> --from-turn <u-id> --rebind "<why>"), never with --said');
    if (v.about_turn !== uid) die(`--from-turn ${uid}: ${v.id} wasn't asked about that turn${v.about_turn ? ` (it's about ${v.about_turn})` : ''}; a clause binds only to the turn its question is about: thread ask ${u.thread} --turn ${uid} …, then answer that`);
    if (v.thread !== u.thread) die(`--from-turn ${uid}: ${v.id} was asked in ${v.thread}, and that turn is in ${u.thread}`);
    // fix 19 (a chip is a reservation): a clause of a turn kept for an open question records a plain
    // instruction only: no decision-shaped question (thread ask --turn refuses one; an older or hand-written
    // line here), no autonomy direction or standing rule. Once the question is recorded or closed, the turn is
    // free: one decision at most (turnDecisionWhy)
    {
      const why = boundAskWhy(logGet(v.id) ?? v) ?? (flags.autonomy !== undefined ? '--autonomy' : flags.rule !== undefined ? '--rule' : null);
      const kept = why ? reservedFor(u) : null;
      if (kept) die(`--from-turn ${uid}: a clause of it records only their plain instruction while ${kept} is open: ${reservedWords(u, kept, why)}`);
      const one = why ? turnDecisionWhy(u, v.id) : null;
      if (one) die(`--from-turn ${uid}: ${one}`);
    }
    const c = turnClause(u.text, flagStr('said'), clauseAt());
    if (c.why) die(`--said: ${c.why}`);
    // fix 17: a clause of a turn bound to one question records the owner's instruction (v was asked
    // about this very turn: thread ask --turn), never another answer, so the whole-turn answer to the
    // question it was written to doesn't hold it off (answerOfBound)
    const clash = turnBindings(readLog().lines, uid).find((b) => spansOverlap(b.span, c.said_at) && !answerOfBound(u, b));
    if (clash) die(clash.span ? `--said: those words overlap what already ${clash.kind === 'answer' ? 'settled' : 'corrected'} ${clash.id} (offsets ${clash.span[0]} to ${clash.span[1]}); one span settles one thing` : `--from-turn ${uid}: that turn already settled ${clash.id} whole; it takes no more`);
    const answerSeen = ownerTurnsRead(u.thread, logGet(v.seen ?? '')?.type === 'turn' ? logGet(v.seen) : u);
    return { said: c.said, said_at: c.said_at, turn: uid, answer_seen: answerSeen };
  }
  for (const k of ['at', 'seen-turn']) if (flags[k] !== undefined) die(`${what} --${k} goes with --said`);
  // the whole turn: refused once anything is bound to it (an answer, whole or a clause, or a correction)
  // (fix 17: but a turn bound to v still answers v beside the instructions recorded from its clauses)
  // (fix 19: --rebind, a turn bound to one planner question recorded as another's answer, keeps them too)
  const rebind = rebindText();
  const used = turnBindings(readLog().lines, uid).find((b) => !((boundTo(u) === v.id || rebind) && instructionOf(u, b)));
  if (used) die(`--from-turn ${uid}: that turn already settled ${used.id}; one turn settles one question (the owner answers the other in the card, or says it again)`);
  { const one = turnDecisionWhy(u, v.id); if (one) die(`--from-turn ${uid}: ${one}`); }
  if (v.thread && u.thread !== v.thread) die(`--from-turn ${uid}: ${v.id} was asked in ${v.thread}, and that turn is in ${u.thread}`);
  // a planner's question by what the kit saw (ownerWroteSince), never by the time its line gives
  const q = logGet(v.id);
  if (writerClass(q?.created_by) === 'planner') {
    const moved = plannerQuestionMoved(v.id);
    if (moved) die(`--from-turn ${uid}: ${moved}`);
    if (!ownerWroteSince(u, q)) die(`--from-turn ${uid}: ${v.id} wasn't before the owner when they wrote that turn; words said before the question was there don't answer it`);
    const had = sawOpen(u).get(v.id);
    if (had && !hashHolds(had, q)) die(`--from-turn ${uid}: ${v.id}'s words changed after the owner wrote that turn; nothing they said was to these words: withdraw it and have the planner ask again`);
  } else if (u.created_at <= v.asked_at) die(`--from-turn ${uid}: the turn is older than ${v.id}; words said before the question was asked don't answer it`);
  // fix 19: a turn bound to one planner question answers another of the thread's only with --rebind (why);
  // once its own question is recorded elsewhere or closed, it is free, and a question not a planner's binds
  // to it as to any turn (the supervisor named it there first)
  const free = !!boundTo(u) && !reservedFor(u) && writerClass(q?.created_by) !== 'planner';
  if (rebind !== null) {
    const w = rebindWhy(u, v.id);
    if (w) die(`--from-turn ${uid} --rebind: ${w}`);
    if ((q?.updates ?? []).some((x) => x.rebind_void === uid && writerClass(x.by) === 'owner')) die(`--from-turn ${uid} --rebind: the owner said that turn wasn't their answer to ${v.id} (answer --unrebind); ask them in the thread which question it answers`);
  }
  else if (boundElsewhere(u, v.id) && !free) die(`${boundElsewhereWhy(u, v.id)}${boundTo(u) && writerClass(q?.created_by) === 'planner' ? `; or, if it answers ${v.id} after all, say why: --rebind "<one line>"` : ''}`);
  if (free && !v.thread && !questionNamed(readLog().objects, u.thread, v.id, u.created_at)) die(`--from-turn ${uid}: ${v.id} was asked in the Inbox, and no reply of yours in ${u.thread} named it before that turn; reply there first, quoting it, with --refs question:${v.id}, and record the owner's answer to that`);
  if (!free && rebind === null && !v.thread && !questionBound(readLog().objects, u.thread, v.id, u.created_at, u)) die(`--from-turn ${uid}: ${v.id} was asked in the Inbox, and no reply of yours in ${u.thread} named it before that turn; reply there first, quoting it, with --refs question:${v.id}, and record the owner's answer to that`);
  return { said: String(u.text), turn: uid, ...(rebind !== null ? { rebind } : {}) };
}
// planner-asks-1: the owner's newest turn, after the planner's question was asked and after the turn
// --seen-turn names, in a thread about the question or about the asking planner's plan; null for a
// question that isn't a planner's. A default applied over it would read their words as silence.
export function unreadOwnerWords(v) {
  const w = logGet(v.id)?.created_by;
  if (writerClass(w) !== 'planner') return flags['seen-turn'] !== undefined ? die(`--seen-turn: only a planner's question waits on the owner's turns; ${v.id} is the supervisor's`) : null;
  const { objects } = readLog();
  const q = objects.get(v.id);
  const seenAt = plannerSeen();
  const card = new Set([...objects.values()].filter((t) => t.type === 'thread' && t.subject?.ref === `question:${v.id}`).map((t) => t.id));
  const plan = new Set([...objects.values()].filter((t) => t.type === 'thread' && t.subject?.ref === `planner:${planFeature(w)}`).map((t) => t.id));
  // review 14 N4: in the question's own thread, a turn with no snapshot (one the kit couldn't keep on
  // it, or an older kit's) was written with the question before them all the same (the thread is on it)
  // round 20: a turn the owner said wasn't their answer to it (answer --unrebind) is neither their answer nor words a
  // default passes over: they disowned it for this question, they weren't asked it, so it is left out here and never
  // named by --seen-turn (the default waits its window from the take-back, plannerWaitFrom)
  const disowned = new Set((q?.updates ?? []).filter((x) => typeof x.rebind_void === 'string' && writerClass(x.by) === 'owner').map((x) => x.rebind_void));
  // round 22: turns the supervisor marked read (--not-answer, markedRead) are read; round 23 (finals U and V, F1): in the
  // planner's thread only, and in the marked turn's thread: one in the question's own thread is recorded, never passed
  const seenFlag = flagStr('seen-turn');
  if (seenFlag !== undefined && disowned.has(seenFlag)) die(`--seen-turn ${seenFlag}: the owner said that turn wasn't their answer to ${v.id} (answer --unrebind); that isn't their reading of ${v.id} or a word passed over: ask them in the thread, and its default waits its window from their take-back`);
  const since = [...objects.values()].filter((u) => u.type === 'turn' && u.created_by === 'owner' && !disowned.has(u.id) && !(plan.has(u.thread) && markedRead(u, q)) && (card.has(u.thread) || plan.has(u.thread)) && (ownerWroteSince(u, q, seenAt) || (card.has(u.thread) && !Array.isArray(u.planner_open)))).sort((a, b) => turnPos(a) - turnPos(b));
  // (round 24, final X N4: newest by the log's order, as marks and pending_turns go, never by the times on the turns)
  // in the question's own thread, a turn of theirs is to this question: the default never applies over it (record it
  // with --from-turn, or ask them there). Round 24 (finals W and X, F1; final W N2): a clause, a question about it or a
  // correction recorded from it (or a hand-written corrected.turn) doesn't read it for this question. Round 26 (final AA
  // F1): nor does another question's whole answer recorded from it, with --rebind or without (a naming of q2 there made
  // q2 the chip): the owner wrote in q1's own thread, and one turn settles one question, so q1's answer may be in it
  // still; it holds q1 until q1's own answer is recorded (from a turn of theirs) or q1 closes (reboundOffAt gives q1 a
  // whole window from that record too, for its countdown)
  const onCard = since.filter((u) => card.has(u.thread)).pop();
  if (onCard && flags['seen-turn'] !== undefined) die(`--seen-turn ${flagStr('seen-turn')}: not an owner's turn in ${w}'s thread to pass; the owner wrote in ${v.id}'s own thread (${onCard.id} in ${onCard.thread}), which is recorded (--from-turn), never passed: ask them there`);
  if (onCard) return onCard;
  const newest = since.filter((u) => plan.has(u.thread)).pop() ?? null;
  // --seen-turn names exactly that turn: the owner's, in the planner's thread, and their newest there
  const seen = flagStr('seen-turn');
  if (seen === undefined) return newest;
  const u = objects.get(seen);
  if (u?.type !== 'turn' || u.created_by !== 'owner' || !plan.has(u.thread) || !ownerWroteSince(u, q, seenAt)) die(`--seen-turn ${seen}: not an owner's turn in ${w}'s thread written with ${v.id} before them${newest ? `; their newest there is ${newest.id}` : ''}`);
  if (newest && newest.id !== seen) die(`--seen-turn ${seen}: the owner wrote again since (${newest.id} in ${newest.thread}); read that too`);
  return null;
}
// planner-asks-1: where the word on a planner's own question goes. While the planner is at work, its
// pane gets the answer, the default applied or the withdrawal, whoever wrote it; else the supervisor
// relays it once the planner runs again (supervisor.md §6). Returns what the supervisor is told, or
// null for a question that isn't a planner's.
export function tellAsker(id, line) {
  const w = logGet(id)?.created_by;
  if (writerClass(w) !== 'planner') return null;
  if (sessionLive(w) !== null) return `${w} isn't at work: relay this to it when it runs again (send ${w} "…" --kind answer)`;
  return nudgeSupervisor(line, null, w) === false ? `${w}'s window didn't take it: relay this to it when it runs again (send ${w} "…" --kind answer)` : `typed into ${w}'s pane`;
}
// The owner answers (terminal, dashboard or, through the supervisor, chat). The supervisor may only
// apply a default or withdraw.
export function cmdAnswer() {
  // the words: after the qid, or after "--", or on stdin (--words-stdin, the dashboard's form: words
  // that start with "--" stay words, and words of any length pass, where one argument is at most 128 KiB)
  const [id, ...argWords] = [...positional, ...(rest ?? [])];
  const stdinWords = wordsStdin();
  if (stdinWords !== null && argWords.length) die('answer --words-stdin takes the words on stdin, not as arguments as well');
  const restWords = stdinWords !== null ? (stdinWords.trim() ? [stdinWords] : []) : argWords;
  const reviewResult = flagStr('review-result');
  const decline = !!flags.decline;
  // --read: the supervisor reads words the owner answered alone as one choice, citing the words it
  // rests on. It is a call in the question's class, which the owner can correct: its act, then the
  // reading, which questionView checks again itself.
  const readWords = () => {
    supervisorOnly('answer --read');
    const [label, cite, cls] = ['read', 'cite', 'class'].map(flagStr);
    if (!id || !label || !cite || !cls || restWords.length) die('usage: answer <qid> --read "<label>" --cite "<the owner\'s words it rests on>" --class <the question\'s class>   (supervisor)');
    for (const f of ['choice', 'in-words', 'defaulted', 'from-chat', 'from-turn', 'review-result', 'decline', 'files', 'autonomy', 'rule']) if (flags[f] !== undefined) die(`answer --read records the supervisor's reading of the owner's words: not with --${f}`);
    const q = logGet(id);
    const v = q?.type === 'question' ? questionView(q) : null;
    if (!v) die(`no question ${id}`);
    if (v.status !== 'answered') die(`${id} is not answered by the owner (${v.status}): a reading reads the owner's own words, never silence or a default`);
    if (v.in_words === null) die(`${id}'s answer carries no pick of its own (an older line, or one from the terminal, chat or a thread): its leading label is the answer; nothing to read`);
    if (!v.in_words) die(`${id} was answered with a pick ("${v.choice}"): that is the owner's choice; nothing to read`);
    if (v.reading) die(`${id} is already read as "${v.reading.choice}" (${v.reading.act}): a misreading is corrected (correct ${v.reading.act}), never read over`);
    const picked = v.labels.find((l) => l.trim().toLowerCase() === label.trim().toLowerCase());
    if (!picked) die(`--read "${label}" is not one of ${id}'s choices (${v.labels.join(', ') || 'it has none'})`);
    if (cls !== (v.class ?? v.kind)) die(`--class ${cls}: ${id} was asked in ${v.class ?? v.kind}; a reading is a call in the question's class`);
    if (OWNER_ACTS.includes(cls)) die(`${cls} acts are the owner's: ask back in its thread`);
    // a job change lands only on the owner's own Yes, never on a reading (d-20261120-195829274-supervisor)
    if (cls === 'recurring-edit') die(`${id} is a recurring-edit question: only the owner's own pick of Yes approves a job change, never a reading of their words; ask back in its thread, or ask again`);
    // the cite as the view will check it: everything else here already passes, so only the cite can fail
    const said = cite.replace(/\s+/g, ' ').trim();
    const reading = { choice: picked, cite: said, class: cls, of: v.answered_at };
    if (!questionView({ ...q, updates: [...q.updates, { at: nowIso(), by: 'supervisor', reading: { ...reading, act: '' } }] }).reading) die(`--cite "${said.slice(0, 80)}" is not the owner's words on ${id} as whole words: quote 1 to 600 characters of them exactly`);
    const act = appendLog({ type: 'act', class: cls, what: `read the owner's words on ${id} ("${said}") as "${picked}"`, refs: [id], reversible: true }, 'supervisor');
    appendLog({ type: 'question', op: 'set', id, reading: { ...reading, act: act.id } }, 'supervisor');
    out(`read ${id} as "${picked}" (${act.id}); the owner can correct it with correct ${act.id}`);
  };
  if (flags.read !== undefined) return readWords();
  // fix 19: the owner says an answer the supervisor recorded with --rebind (their turn, sent while answering
  // another of the planner's questions) wasn't their answer to this one: it no longer counts, so the question
  // is open again (its chip back), and their turn is free of it. Their own command, never the supervisor's.
  if (flags.unrebind !== undefined) {
    const { by } = ownerWriter();
    for (const f of ['choice', 'in-words', 'defaulted', 'from-chat', 'from-turn', 'review-result', 'decline', 'files', 'autonomy', 'rule', 'rebind']) if (flags[f] !== undefined) die(`answer --unrebind takes back an answer recorded from your turn with --rebind: not with --${f}`);
    if (!id || restWords.length) die('usage: answer <qid> --unrebind   (owner: an answer the supervisor recorded from your turn with --rebind was not your answer to it)');
    const q = logGet(id);
    if (q?.type !== 'question') die(`no question ${id}`);
    const last = ownerAnswerOf(q);
    if (!last || typeof last.rebind !== 'string' || questionView(q).status !== 'answered') die(`${id}'s answer wasn't recorded with --rebind: nothing to take back (correct a decision with correct <id>)`);
    appendLog({ type: 'question', op: 'set', id, rebind_void: last.turn }, by);
    // round 20 (finals O and P, F1): the planner was typed the rebound answer, so it hears the take-back too, at once,
    // as it hears every other word on its question (tellAsker); not at work, the supervisor relays it, as an answer
    const told = tellAsker(id, `[devteam answer ${id} --unrebind from owner] the owner said turn ${last.turn} wasn't their answer to ${id}: ${id} is open again; don't build on the answer recorded from that turn; read it with: devteam.mjs questions --id ${id}`);
    const planner = told === null ? '' : /^typed into /.test(told) ? `; ${logGet(id)?.created_by} has been told (${told})` : `; ${told}`;
    nudgeSupervisor(`[devteam answer ${id} --unrebind from owner] their turn ${last.turn} wasn't their answer to ${id}: it is open again${planner}; read the thread (thread show ${logGet(last.turn)?.thread ?? ''}) and ask them`);
    return out(`${id} is open again: ${last.turn} no longer answers it`);
  }
  if (flags['not-answer'] !== undefined) return notAnswerMark(id, restWords); // round 22: their chip turn read, not an answer
  if (flags.rebind !== undefined && flags['from-turn'] === undefined) die('--rebind goes with --from-turn <u-id>: the supervisor records a turn sent while answering one planner question as another\'s answer');
  // --choice records the owner's pick beside their words, --in-words their words alone: the owner's
  // own answer only, never a default, a review's result or words the supervisor recorded
  const picks = flags.choice !== undefined;
  const inWords = flags['in-words'] !== undefined;
  const pickFlag = picks ? 'choice' : inWords ? 'in-words' : null;
  if (flags.choice === true) die('answer <qid> ["<words>"] --choice "<label>": name the choice picked');
  if (picks && inWords) die('answer takes --choice or --in-words, not both: a pick (with any words), or words alone');
  if (pickFlag) for (const f of ['defaulted', 'from-chat', 'from-turn', 'review-result', 'decline']) if (flags[f] !== undefined) die(`answer --${pickFlag} records the owner's own pick or words: not with --${f}`);
  if (inWords && !restWords.join(' ').trim() && flags.files === undefined) die('answer <qid> "<words>" --in-words: the words are the answer; give them');
  if (flags['review-result'] === true) die('answer <qid> --review-result <file|->: the result file, or - for stdin');
  // dropped files go with the owner's own answer (a review's result or reason too, kit-722), never with a default or words the supervisor recorded
  if (flags.files !== undefined && (flags.defaulted || flags['from-chat'] || flags['from-turn'] !== undefined)) die("--files go with the owner's own answer");
  if (!id || (!restWords.length && !flags.defaulted && !reviewResult && !decline && !picks && flags.files === undefined)) die('usage: answer <qid> "<answer>" [--files <json>] [--autonomy 1|2|3 [--scope s]] [--rule "<standing rule>" [--rule-scope s]]   |   answer <qid> --review-result <file|-> [--files <json>]   |   answer <qid> "<why>" --decline [--files <json>]   |   answer <qid> "<answer>" --from-chat --said "<owner\'s words>" [--autonomy n] [--rule "<standing rule>"]   |   answer <qid> "<answer>" --from-turn <u-id> [--said "<whole clauses>" [--at <n>] [--seen-turn <u-id>]] [--autonomy n] [--rule "<standing rule>"] [--rebind "<why>"]   |   answer <qid> ["<words>"] --choice "<label>"   |   answer <qid> "<words>" --in-words   |   answer <qid> --defaulted [--seen-turn <u-id>]   (supervisor)   |   answer <qid> --read "<label>" --cite "<words>" --class <class>   (supervisor)   |   answer <qid> --not-answer <u-id>   (supervisor)   |   answer <qid> --unrebind   (owner)');
  if (flags.defaulted) {
    supervisorOnly('answer --defaulted');
    const v = openQuestion(id);
    if (!v.default) die(`${id} has no default to apply`);
    // planner-asks-1: nor what the owner wrote since a planner asked, in the question's thread or the
    // planner's own, which may be their answer: read it and record it (--from-turn), or say you read it
    // and it isn't one (--seen-turn <their newest turn there>)
    const seenTurn = flagStr('seen-turn');
    // a planner's default waits the whole window ask gives any clarification (plannerDefaultWait) from
    // when the supervisor's kit first saw the question, whatever deadline its line gives
    if (writerClass(logGet(id)?.created_by) === 'planner') {
      const moved = plannerQuestionMoved(id);
      if (moved && plannerSeen().q[id]) die(moved);
      const seen = plannerWaitFrom(id);
      const wait = plannerWaitOf(id);
      if (!(Date.now() - seen >= wait)) die(`${id} is a planner's question first seen here ${Number.isFinite(seen) ? new Date(seen).toISOString() : 'just now'}: its default waits ${wait >= 3600000 ? plural(+(wait / 3600000).toFixed(1), "hour") : plural(Math.round(wait / 60000), "minute")} from then (question_default_after_hours, at least 15 minutes), whatever deadline its line gives`);
    }
    // a default fires at its deadline, not before, and only where it could fire when asked (defaultGap); a planner's, from first sight, said above
    { const why = defaultGap(v, new Date().toISOString()); if (why) die(why); }
    // round 22: never while their chip turn is pending. (Round 24, final W N4: checked before the default's line, not under
    // one lock: the owner's turn goes to their own log file under its lock and this line to the supervisor's, and no lock
    // spans both, as for a card answer. A chip turn sent in between lands after the default and is labelled "not used"
    // for it; correct is the way back.)
    { const why = pendingDefaultWhy(id); if (why) die(why); }
    { const u = unreadOwnerWords(v); const spent = u && logGet(u.thread)?.subject?.ref === `question:${id}` ? turnUses(readLog().objects).whole.get(u.id) : null; if (u && spent) die(`the owner wrote in ${id}'s own thread ${u.thread} (${u.id}) since ${id} was asked, and it may be their answer to ${id} too, though it was recorded as ${spent.id}'s and one turn settles one question: ask them there about ${id} and record their reply, ${nameThere(id, u.thread)}; or withdraw it; a turn in the question's own thread is never passed over`);
      // round 28 (final AE F1): a turn --from-turn would refuse for this question (written with no chip, or with another
      // question's) is never advised as the record: the supervisor names the question there and records the reply to that
      const own = u && logGet(u.thread)?.subject?.ref === `question:${id}`;
      if (u && own && boundElsewhere(u, id)) die(`the owner wrote in ${u.thread} (${u.id}) since ${id} was asked, and it may be their answer: read it (thread show ${u.thread}). It is in ${id}'s own thread, and their write there ${u.planner_named ? `answered ${u.planner_named} (its chip), not ${id}` : `answered no question (it carried no chip, or one the kit couldn't bind)`}, so it isn't recorded for ${id} as it stands${u.planner_named ? ` (unless it answers ${id} after all: answer ${id} "<their answer>" --from-turn ${u.id} --rebind "<why>")` : ''}: ask them there about ${id} and record their reply, ${nameThere(id, u.thread)}; or withdraw it; a turn in the question's own thread is never passed over`);
      if (u) die(`the owner wrote in ${u.thread} (${u.id}) since ${id} was asked, and it may be their answer: read it (thread show ${u.thread}); record it with answer ${id} "<their answer>" --from-turn ${u.id}, or, ${own ? `if it isn't one, ask them there, ${nameThere(id, u.thread)}: a turn in the question's own thread is never passed over` : `if it isn't one, apply the default with --seen-turn ${u.id}`}`); }
    // a default never overrides the owner's later no on the same remediation and target
    if (v.class === 'production-remediation') {
      const rem = (v.blocks ?? []).find((b) => b.startsWith('remediation:'));
      const rel = (v.blocks ?? []).find((b) => b.startsWith('release:')) ?? null;
      const denied = rem ? remediationDenied(v, rem, rel) : null;
      if (denied) die(remediationDeniedWords(rem.slice('remediation:'.length), rel, denied));
    }
    appendLog({ type: 'question', op: 'set', id, status: 'defaulted' }, 'supervisor');
    // the owner's turn read as no answer (--seen-turn) is kept on the act, so the claim can be checked
    appendLog({ type: 'act', class: 'apply-default', what: `applied the default to ${id}: ${v.default}${seenTurn ? ` (read the owner's ${seenTurn}: not an answer)` : ''}`, refs: seenTurn ? [id, seenTurn] : [id], reversible: true }, 'supervisor');
    out(`defaulted ${id}: ${v.default}`);
    const told = tellAsker(id, `[devteam answer ${id} defaulted] the owner didn't answer by the deadline, so its default stands; read it with: devteam.mjs questions --id ${id}`);
    return told ? out(told) : undefined;
  }
  // --from-chat: the owner said it in the supervisor's own session, and that carries the same
  // weight as answering in the Inbox, for every question and everything that reads an answer. The
  // supervisor records it as the owner's answer with their words verbatim; the dashboard lists it
  // for the owner to check, and metrics flags a quote the transcript doesn't show them typing.
  const fromChat = !!flags['from-chat'];
  if (fromChat) chatAnswer('answer');
  const fromTurn = flags['from-turn'] !== undefined;
  // --at and --seen-turn pick and read a turn's clause: only with --from-turn --said (final-1 F2)
  if (!fromTurn) for (const k of ['at', 'seen-turn']) if (flags[k] !== undefined) die(`answer --${k} goes with --from-turn <u-id> --said`);
  const { by } = fromChat || fromTurn ? ownerWriter(null, { heard: true }) : ownerWriter();
  const files = filesFlag();
  const v = openQuestion(id, ['open', 'defaulted']);
  // a job change takes only the owner's own Yes: never words the supervisor records from chat, and
  // from a turn only when the owner's words there start with it (final-11b F1)
  // an --acks question takes only the owner's own answer: their pick on the card, or their own terminal
  // (ownerSaysYes). From chat or a thread the supervisor would type the Yes over the owner's words.
  if ((fromChat || fromTurn) && isObj(v.acks)) die(`${id} asks the owner to set ${v.acks.kind} ${v.acks.subject} aside: only their own answer does, never one recorded from ${fromChat ? 'chat' : 'a thread'}; the owner answers it in the card (or answer ${id} --choice Yes|No in their own terminal)`);
  if (fromChat && v.class === 'recurring-edit') die(`${id} is a recurring-edit question: only the owner's own Yes approves a job change, never words recorded from chat; the owner answers it in the card, or says Yes in its thread (answer --from-turn)`);
  // and only a whole owner turn newer than the question: a clause (--said) may sit in a No, or in a
  // turn written before the question about something else (final-12b F1)
  if (fromTurn && v.class === 'recurring-edit' && flags.said !== undefined) die(`${id} is a recurring-edit question: only a whole owner turn newer than the question approves a job change, never a clause of one (--said); the owner says Yes in its thread, then answer ${id} "Yes" --from-turn <that turn>`);
  if (pickFlag) {
    const own = v.kind === 'review' ? 'a review' : v.kind === 'goal-approval' ? 'a goal approval' : (v.secrets ?? []).length ? 'a secrets question' : null;
    if (own) die(`answer --${pickFlag}: ${id} is ${own}, answered its own way, not by a pick or words alone`);
  }
  const picked = picks ? v.labels.find((l) => l.trim().toLowerCase() === flagStr('choice').trim().toLowerCase()) : undefined;
  if (picks && !picked) die(`answer --choice "${flagStr('choice')}" is not one of ${id}'s choices (${v.labels.join(', ') || 'it has none'})`);
  // a goal-met answer marks the goal met or not, so it is a pick, never words to read
  const gmChecks = v.class === 'goal-met' && (v.labels ?? []).includes(GOAL_MET_CHECK_CHOICES[2].label);
  if (inWords && v.class === 'goal-met') die(`${id} is a goal-met question: pick Yes or No${gmChecks ? ', or A hand check failed' : ''} (answer ${id} ["<words>"] --choice ${gmChecks ? 'Yes|No|"A hand check failed"' : 'Yes|No'})`);
  if (fromTurn && v.kind === 'review') die(`${id} is a review: its answer is the owner's result, which a turn can't carry`);
  const turn = fromTurn ? turnAnswer('answer', v) : null;
  if (turn && v.class === 'recurring-edit' && !recurringRegistry.saysYes(turn.said)) die(`--from-turn ${turn.turn}: ${id} is a recurring-edit question, and the owner's words there don't start with Yes ("${String(turn.said).slice(0, 80)}"): only the owner's own Yes approves a job change; ask back in its thread`);
  // and never once the owner has written anything after it in its thread: their later words may take
  // it back ("Wait, no"), so the Yes is shown again and their next turn taken (final-14b F3). Any
  // later owner line counts, whatever it answers or binds (d-20261121-072341505-supervisor, final-16b
  // F1 to F4, final-17b F1): recurringRegistry.laterOwner. So each recurring-edit answer is recorded
  // before the next question is shown.
  if (turn && v.class === 'recurring-edit') {
    const u = logGet(turn.turn);
    const what = u ? recurringRegistry.laterOwner(u) : null;
    if (what) die(`--from-turn ${turn.turn}: ${id} is a recurring-edit question, and the owner wrote again after that turn (${what}): their later words may take the Yes back; show it again (thread reply <t-id> "…" --refs question:${id}) and take their next turn; record each recurring-edit answer before you show the next question`);
  }
  // and only the owner's very next turn after the supervisor's turn that shows it, so a Yes said to
  // another question, in a turn or in plain words, or after a No, binds nothing (final-13b F1, final-14b F1)
  { const why = turn && v.class === 'recurring-edit' ? recurringRegistry.turnBinds(logGet(turn.turn), id) : null; if (why) die(`--from-turn ${turn.turn}: ${id} is a recurring-edit question, and that turn isn't the owner's first right after your turn that shows it (${why}): only the owner's Yes right after the question approves a job change; show it again (thread reply <t-id> "…" --refs question:${id}) and take their next turn`); }
  // a credential question has two answers: the token posted, or don't use this sensor
  if (v.sensor && !/^don['’]?t use this sensor\s*$/i.test(restWords.join(' ').trim())) die(`${id} asks for a sensor's token: post it (dashboard, or devteam.mjs secret post ${id}), or answer "Don't use this sensor". Any other answer would close it with neither`);
  if (flagStr('seen') && flagStr('seen') !== v.hash) die(`${id} changed since you saw it; reload and read it again before you answer`);
  { const moved = artifactLinksMoved(v); if (moved) die(moved); }
  if (v.kind === 'goal-approval') die(`${id} approves a goal on its design: the owner answers it with goal decide ${v.goal} approve|refine|let-go [--notes "…"] (or on the dashboard)${fromChat ? `; from chat, goal decide ${v.goal} <verdict> --from-chat --said "<the owner's words>"` : fromTurn ? `; from a thread, goal decide ${v.goal} <verdict> --from-turn <u-id>` : ''}`);
  // A review is answered by the owner's own process with its result, or sent back with a reason;
  // never in free text, wherever it comes from (a result file carries the rows, and chat can't).
  if (v.kind === 'review' || reviewResult || decline) {
    if (v.kind !== 'review') die(`--review-result and --decline answer a review question; ${id} is ${v.kind}`);
    if (v.status !== 'open') die(`${id} is already ${v.status}`);
    if (reviewResult && decline) die('a review is answered with --review-result or sent back with --decline, not both');
    if (!reviewResult && !decline) die(`${id} is a review: answer it with its result (answer ${id} --review-result <file|->) or send it back (answer ${id} "<why>" --decline)`);
    if (reviewResult && restWords.length) die('answer --review-result takes no text: the result is the answer');
    if (decline && !restWords.join(' ').trim()) die(`answer ${id} "<why>" --decline: say why it goes back`);
  }
  // files alone (no words, no pick): the log needs words, so the answer names the count, as the
  // pane line does (droppedWords)
  const typed = restWords.join(' ').trim() || (files?.length && !picked ? `${plural(files.length, 'file')} dropped` : '');
  // a pick is written as the set spells it, with the owner's words after it
  const answer = picked ? (typed ? `${picked} — ${typed}` : picked) : typed;
  let autonomy;
  if (flags.autonomy !== undefined) {
    const def = ladder().classes[v.class];
    if (!def) die(`${id} has no ladder class, so it carries no autonomy direction`);
    const rung = flagNum('autonomy');
    if (![1, 2, 3].includes(rung)) die('--autonomy is 1 (ask), 2 (ask with a default) or 3 (act and report)');
    if (rung > def.ceiling) die(`${v.class} has a ceiling of rung ${def.ceiling} (constitution.md)`);
    autonomy = { class: v.class, rung, scope: flagStr('scope') ?? null };
  }
  const reviewFields = reviewResult ? acceptReviewResult(v, reviewResult, fromChat ? 'chat' : ownerChannel()) : decline ? { answer: `Sent back: ${answer}`, declined: true } : {};
  // a goal-met question is answered Yes or No, so a near-yes can't pass for a no
  if (v.class === 'goal-met' && v.met && !(gmChecks ? GOAL_MET_CHECK_CHOICES : GOAL_MET_CHOICES).some((c) => sameAnswer(answer, c.label))) die(`${id} is answered Yes or No${gmChecks ? ', or A hand check failed (it lists hand checks; a note may follow " — ")' : ' (a note may follow " — ")'}`);
  const setLine = { type: 'question', op: 'set', id, answer, ...(pickFlag ? { choice: picked ?? null } : {}), autonomy, standing_rule: flagStr('rule'), ...reviewFields, ...(fromChat ? { channel: 'chat', said: flagStr('said').trim() } : turn ? { channel: 'thread', said: turn.said, turn: turn.turn, said_at: turn.said_at, answer_seen: turn.answer_seen, rebind: turn.rebind } : {}), files };
  // the owner's words are kept whole however long (wordsLines): what can still be too long is what
  // sits beside them on the line, each named in the owner's terms
  if (Buffer.byteLength(answer) > OWNER_WORDS_MAX) die(wordsTooLong(Buffer.byteLength(answer)));
  const plan = wordsLines(setLine, by, 'answer');
  // from chat or a thread, the owner's words are on the line twice (the answer, and said verbatim), and only the
  // answer goes into parts: that is the honest reason, and where a long answer is kept whole
  const saidOn = typeof setLine.said === 'string' && setLine.said ? Buffer.byteLength(setLine.said) : 0;
  if (!plan && !files && saidOn > LINE_MAX / 2) die(`${id} could not be answered from ${fromChat ? 'chat' : 'a thread'}: the owner's words as said (${saidOn.toLocaleString('en-US')} bytes) go on the answer's line whole, and one line holds at most ${LINE_MAX.toLocaleString('en-US')} bytes; nothing was saved. Ask the owner to answer on the dashboard or in their own terminal, where an answer of any length is kept whole.`);
  if (!plan) die(files ? 'That has too many files, or files with names too long, to keep with one answer: attach fewer files (your words are kept whatever their length).' : flagStr('rule') ? 'The standing rule is too long to keep beside this answer: shorten the rule (your answer itself is kept whatever its length).' : `${id} could not be answered: the line beside your words is too long to keep (${picked ? 'the choice picked' : 'what else the answer carries'}); nothing was saved.`);
  // a goal-met yes reads a repo or prod check again first: a failed check writes only its
  // owner-action-failed observation (runMeasureCheck), and the question stays open
  const metPlan = v.class === 'goal-met' ? goalMetPlan(v, answer) : null;
  appendWords(plan, by);
  const metNote = metPlan ? goalMetApply(v, metPlan, by, fromChat ? { channel: 'chat' } : turn ? { channel: 'thread' } : {}) : null;
  // an --acks question: the owner's Yes sets its finding aside (ackFromAnswer). The answer stands
  // whatever happens here, so a failure is a warning.
  let ackNote = null;
  if (isObj(v.acks)) try { ackNote = ackFromAnswer(id, by); } catch (e) { warn(`${id} is answered, but its finding wasn't set aside (${e.message}); the owner can still run ack --owner`); }
  if (v.kind === 'review') fs.rmSync(reviewDraftFile(id), { force: true });
  // A standing rule applies where the owner says (--rule-scope), else where the question says its
  // rule would apply (ask --rule-scope; the dashboard shows it next to the rule field), else the
  // whole project.
  if (flagStr('rule')) appendLog({ type: 'knowledge', kind: 'preference', statement: flagStr('rule'), scope: flagStr('rule-scope') ?? v.rule_scope ?? 'project', status: 'accepted', confidence: 1, evidence: [id], channel: fromChat ? 'chat' : turn ? 'thread' : undefined }, by);
  // The answer this question said would settle others: the supervisor withdraws each (its own act).
  // with a pick recorded, the pick decides it: words alone settle nothing
  const settles = pickFlag ? !!picked && sameAnswer(picked, v.settles_if) : sameAnswer(answer, v.settles_if);
  const settled = settles ? v.settles.filter((s) => { const x = logGet(s); return x?.type === 'question' && questionView(x).status === 'open'; }) : [];
  const settledNote = settled.length ? `it settles ${plural(settled.length, 'open question')} (${settled.join(', ')}): withdraw each with withdraw <qid> --reason "settled by the owner's answer to ${id}"` : '';
  // planner-asks-1: a planner's own clarification is answered into the planner's pane while it is at
  // work, with no relay; the supervisor reads it in unread, as every owner line. What it settles is the
  // supervisor's to withdraw, so that note goes to the supervisor. A planner not live: the supervisor,
  // as ever, which relays it.
  const asker = logGet(id)?.created_by;
  const toPlanner = writerClass(asker) === 'planner' && sessionLive(asker) === null ? asker : null;
  // review 15 F: a planner not at work: the supervisor is told it is the planner's, to relay
  const relay = writerClass(asker) === 'planner' && !toPlanner ? `; ${asker} asked it and isn't at work: relay this to it when it runs again (send ${asker} "…" --kind answer)` : '';
  if (!fromChat && !turn) nudgeSupervisor(`[devteam answer ${id} from owner] read it with: devteam.mjs questions --id ${id}${relay}${metNote ? `; ${metNote}` : ''}${ackNote ? `; ${ackNote}` : ''}${settledNote && !toPlanner ? `; ${settledNote}` : ''}${droppedWords(files)}`, droppedPaths(files), toPlanner);
  if (!fromChat && !turn && toPlanner && settledNote) nudgeSupervisor(`[devteam answer ${id} from owner, typed to ${toPlanner}] ${settledNote}`);
  // recorded by the supervisor from chat or a turn: the planner still needs it
  const told = fromChat || turn ? tellAsker(id, `[devteam answer ${id} from owner, recorded by the supervisor] read it with: devteam.mjs questions --id ${id}`) : null;
  out(`${decline ? 'sent back' : 'answered'} ${id}${fromChat ? ' (from chat; listed on the dashboard for the owner to check)' : turn ? ` (from ${turn.turn}; listed on the dashboard for the owner to check)` : reviewFields.result ? `: ${reviewFields.answer} (result sha256 ${reviewFields.result.sha256.slice(0, 12)})` : ''}`);
  if (metNote) out(metNote);
  if (ackNote) out(ackNote);
  if (settledNote && (fromChat || turn)) out(settledNote);
  // round 27 (final AC N1): a whole record from a turn in another open planner question's own thread: that turn still holds
  // it (unreadOwnerWords), so the supervisor is told now, not a window later at --defaulted
  if (turn) for (const [q1, ps] of pendingTurns()) if (q1 !== id && ps.some((p) => p.id === turn.turn && spentOn(p, q1) === id) && questionView(logGet(q1)).status === 'open') out(`${turn.turn} is in ${q1}'s own thread (${logGet(turn.turn).thread}), so ${q1}'s answer may be in it too, and it holds ${q1}'s default; one turn settles one question: ask them there about ${q1} and record their reply, ${nameThere(q1, logGet(turn.turn).thread)}`);
  if (told) out(told);
  // the owner's own answer resolves the question's thread; the supervisor's record of the owner's
  // turn there proposes it; chat, a default and a review sent back leave it open (kit-720)
  if (turn) resolveQuestionThreads(id, null, 'supervisor', { turn: { id: turn.turn, thread: logGet(turn.turn)?.thread, said: turn.said } });
  else if (!fromChat && !decline) resolveQuestionThreads(id, setLine.answer, by);
}
// Answering a question resolves its thread (kit-720, question-threads D2): each open thread whose
// subject is the question (question:<qid>, "Ask about this") ends with the answer. The owner's own
// answer resolves it with the owner's thread set and thread-resolved observation, as thread resolve
// writes them. The supervisor's record of the owner's words from a turn in that thread (turn: its
// id, thread and the words the answer recorded) only proposes it (thread ready), since resolving is
// the owner's alone (threadOwner): the owner's Accept resolves it. Every line is checked before
// anything is written, and a thread whose lines the log would refuse is left open with a warning:
// the answer is already written, and it stands.
export function resolveQuestionThreads(qid, answer, by, { turn = null } = {}) {
  const ell = '…';
  const flat = (s) => redactClaimLinks(String(s ?? '')).replace(UNSAFE_TEXT_ALL, ' ').replace(/\s+/g, ' ').trim();
  // a cut can make a claim link match again, and appendLog's own redaction would then take it past
  // OUTCOME_MAX: redact and cut until neither changes it, up to eight rounds (a link with more "%23"
  // than that is for the check below, and may be printed less redacted than it is logged)
  const cut = (s) => {
    let x = flat(s);
    for (let i = 0; i < 8; i++) {
      const y = Buffer.byteLength(x) <= OUTCOME_MAX ? x : `${capBytes(x, OUTCOME_MAX - Buffer.byteLength(ell))}${ell}`;
      if ((x = flat(y)) === y) break;
    }
    return x;
  };
  // a line as appendLog would write it, refused here instead of there (checkLine, LINE_MAX)
  const refusal = (fields, w) => {
    const text = `${JSON.stringify(logLineFor(redactClaimLinks(fields), w, `${SCHEMA['x-id'].prefix[fields.type]}-00000000-000000000-${w}`))}\n`;
    const errs = checkLine(JSON.parse(text), logFileFor(w, fields.type));
    if (Buffer.byteLength(text) > LINE_MAX) errs.push(`the line is over ${LINE_MAX} bytes`);
    return errs.length ? errs.join('; ') : null;
  };
  dropLogCache();
  const ref = `question:${qid}`;
  const open = threadViews(readLog().objects).filter((v) => v.status === 'open' && v.subject?.kind === 'item' && v.subject.ref === ref && (!turn || v.id === turn.thread));
  for (const v of open) {
    // an answer that already says Answered (a review's result) isn't said twice
    const outcome = cut(turn ? `Answered in thread: ${turn.said}` : /^Answered: /.test(String(answer)) ? String(answer) : `Answered: ${answer}`);
    const lines = turn ? [[{ type: 'thread', op: 'set', id: v.id, ready: { outcome, at: nowIso() } }, 'supervisor']]
      : [[{ type: 'thread', op: 'set', id: v.id, status: 'resolved', outcome: outcome || null }, by], [{ type: 'observation', source: 'owner', subject: `thread:${v.id}`, kind: 'thread-resolved', detail: outcome || 'resolved', refs: [v.id, ...subjectIds(v.subject)] }, by]];
    const why = (UNSAFE_TEXT.test(outcome) ? 'the outcome is not one line of plain text' : Buffer.byteLength(outcome) > OUTCOME_MAX ? `the outcome is over ${OUTCOME_MAX} bytes` : null) ?? lines.map(([f, w]) => refusal(f, w)).find(Boolean);
    if (why) { warn(`${v.id} stays open (${why}); ${qid} is answered, so ${turn ? 'propose it yourself (thread ready)' : 'resolve it by hand (thread resolve)'}`); continue; }
    // still open as it is written: a resolve since the read is the owner's, and stands
    dropLogCache();
    if (logGet(v.id)?.status === 'resolved') continue;
    // a thrown file error (die exits, and isn't caught) is a warning too: the answer stands
    try { for (const [f, w] of lines) appendLog(f, w); } catch (e) { warn(`${v.id}: its lines were not all written (${e.code ?? e.message}); ${qid} is answered, so check the thread (thread show ${v.id}) and ${turn ? 'propose it yourself (thread ready)' : 'resolve it by hand (thread resolve)'}`); continue; }
    // the thread's turn is settled, as thread resolve and thread ready clear it (spoke)
    try { markThreadWorking(v.id, null); } catch {}
    out(turn ? `proposed resolving ${v.id}: ${outcome} (the owner's Accept resolves it)` : `resolved ${v.id}: ${outcome}`);
  }
}
export function cmdWithdraw() {
  const [id] = positional;
  if (!id) die('usage: withdraw <qid> [--reason r]');
  supervisorOnly('withdraw');
  if (openQuestion(id).class === STUCK_CLASS) die(`${id} is the kit's stuck-work digest: it is withdrawn by itself once nothing it lists is stuck; move that work instead`);
  // round 25 (final Y N2): a planner's question closes over the owner's turns sent with its chip that nothing was recorded
  // from, as a default would; it isn't refused (the question goes), but never silently: they are named here and on the
  // act, so the withdrawal is a reading of them, and the supervisor answers the owner where they wrote
  // (round 27, final AC N2: and over a turn in its own thread recorded as another question's answer, which held it)
  const ps = writerClass(logGet(id)?.created_by) === 'planner' ? pendingTurns().get(id) ?? [] : [];
  const chip = ps.filter((p) => !spentOn(p, id));
  const how = (picked) => (chip.length === ps.length ? picked : `${chip.length ? `${picked} or ` : ''}in its own thread`);
  const unread = ps.length ? ` over what the owner wrote ${how('with its chip')}, never recorded${chip.length < ps.length ? ' for it' : ''}: ${pendingWhere(ps, id)}` : '';
  appendLog({ type: 'question', op: 'set', id, status: 'withdrawn', reason: flagStr('reason') }, 'supervisor');
  // (round 26, final AB N1: the act is the owner's to read, on its page and in History: their words and where, never a
  // thread's or a turn's id, and apart from the supervisor's reason; the ids stay in refs, which the page names by words)
  const said = ps.length ? `; it closed over what you wrote ${how('with it picked')}, never recorded${chip.length < ps.length ? ' for it' : ''}: ${pendingOwnerWords(ps, id)}` : '';
  appendLog({ type: 'act', decision: citing(), class: 'withdraw-question', what: `withdrew ${id}${flagStr('reason') ? `: ${flagStr('reason')}` : ''}${said}`, refs: [id, ...ps.map((p) => p.id)], reversible: true }, 'supervisor');
  out(`withdrew ${id}${unread ? `${unread}. ${chip.length ? `${chip.length < ps.length ? 'Each sent with its chip' : 'Each'} now shows "not used for ${id}"; read` : 'Read'} ${ps.length > 1 ? 'each' : 'it'} (thread show ${[...new Set(ps.map((p) => p.thread))].join(', thread show ')}) and tell them there that ${id} was withdrawn and ${ps.length > 1 ? 'those words weren\'t' : 'their words weren\'t'} used for it` : ''}`);
  const told = tellAsker(id, `[devteam question ${id} withdrawn by the supervisor] it won't be answered; read why with: devteam.mjs questions --id ${id}`);
  if (told) out(told);
}
// rate: the supervisor rates an open question again (its stake, its urgency, what it settles). One
// set line; the order is computed from it on the next read. --settles adds to what it settles.
export function cmdRate() {
  const [id] = positional;
  const usage = 'usage: rate <qid> [--stake 1-3] [--urgency 1-3] [--settles <qid>… | --settles none] [--unsettles <qid>…] [--settles-if "<the answer that settles them>"]';
  if (!id) die(usage);
  supervisorOnly('rate');
  const v = openQuestion(id);
  const r = ratingFlags();
  const clear = flagStr('settles') === 'none';
  const added = clear ? [] : idsFlag('settles').filter((x) => !v.settles.includes(x));
  const drop = idsFlag('unsettles');
  if (flags.settles === true || flags.unsettles === true) die(usage);
  if (r.stake === undefined && r.urgency === undefined && flags.settles === undefined && !drop.length && flags['settles-if'] === undefined) die(usage);
  for (const d of drop) if (!v.settles.includes(d)) die(`${id} doesn't settle ${d}`);
  const settles = clear ? [] : [...v.settles, ...added].filter((x) => !drop.includes(x));
  const stake = r.stake ?? v.stake ?? undefined;
  const settlesIf = flagStr('settles-if') ?? v.settles_if ?? undefined;
  if (flags['settles-if'] !== undefined && !settles.length) die('--settles-if needs --settles <qid>…: the questions that answer settles');
  settleChecks({ self: id, kind: v.kind, stake, settles, added, settlesIf, choices: v.choices, about: questionAbout(v) });
  const changed = clear || added.length || drop.length;
  appendLog({ type: 'question', op: 'set', id, ...r, settles: changed ? settles : undefined, settles_if: flagStr('settles-if') }, 'supervisor');
  ratingWarnings({ stake, urgency: r.urgency, blocks: v.blocks, def: v.default });
  const rank = inboxRanks(questions().filter((q) => q.status === 'open' && q.goal_hold !== 'let-go')).get(id);
  out(`rated ${id}${rank ? `: ${rank.position} of ${rank.of} in the Inbox, score ${rank.score}${rank.reason ? ` (${rank.reason})` : ''}` : ''}`);
}

