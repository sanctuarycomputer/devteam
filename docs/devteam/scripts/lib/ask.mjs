/* imports start */
import fs from 'node:fs';
import path from 'node:path';
import { BROWSER_KEY } from './browser.mjs';
import { CLASS_WORDS } from './links.mjs';
import { CREDENTIALS_REFUSED } from './links.mjs';
import { DECLINING_LABEL } from './log-sync.mjs';
import { DOOR_LIST_MAX } from './log-sync.mjs';
import { DRAIN_RETIRED } from './log.mjs';
import { GOAL_MET_CHECK_CHOICES } from './goals.mjs';
import { GOAL_MET_CHOICES } from './goals.mjs';
import { HIDDEN_CHARS } from './secrets.mjs';
import { LINE_MAX } from './log.mjs';
import { LINK_ID } from './links.mjs';
import { LINK_KINDS } from './links.mjs';
import { MAX_SECRETS } from './secrets.mjs';
import { MEASURE_SOURCES } from './goals.mjs';
import { PLANNER_OPEN_MAX } from './threads.mjs';
import { PREVIEW_NAME } from './previews.mjs';
import { PRIVATE_CLEAR_HEADER } from './check-ticket.mjs';
import { QUESTION_KINDS } from './state.mjs';
import { RUNG } from './links.mjs';
import { SCHEMA } from './state.mjs';
import { STAKE_WORDS } from './questions.mjs';
import { STUCK_CLASS } from './move-findings.mjs';
import { URGENCY_WORDS } from './questions.mjs';
import { allArtifacts } from './artifact-notes.mjs';
import { allowedCommand } from './secrets.mjs';
import { answerSaid } from './log-sync.mjs';
import { appendLog } from './log-sync.mjs';
import { approvesNothing } from './world-model.mjs';
import { artifactChangeFlag } from './check-ticket.mjs';
import { asList } from './state.mjs';
import { askAcks } from './acks.mjs';
import { askApprovalRecommendation } from './world-model.mjs';
import { calls } from './log-sync.mjs';
import { canonical } from './settings.mjs';
import { capBytes300 } from './observe.mjs';
import { choreOutside } from './reviews.mjs';
import { choreSlug } from './goals.mjs';
import { correctionOf } from './log-sync.mjs';
import { declinedSensors } from './probes.mjs';
import { die } from './base.mjs';
import { doorApproves } from './log-sync.mjs';
import { doorCiteWords } from './log-sync.mjs';
import { doorCites } from './log-sync.mjs';
import { doorCovers } from './log-sync.mjs';
import { doorFits } from './log-sync.mjs';
import { doorList } from './log-sync.mjs';
import { doorListed } from './log-sync.mjs';
import { doorOtherWords } from './log-sync.mjs';
import { doorSaid } from './log-sync.mjs';
import { doorState } from './log-sync.mjs';
import { doorUnfilled } from './log-sync.mjs';
import { escRe } from './graph.mjs';
import { flagNum } from './state.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { forecastText } from './goals.mjs';
import { git } from './base.mjs';
import { goalAtTarget } from './goals.mjs';
import { goalChangeFlag } from './decide.mjs';
import { goalCheck } from './goals.mjs';
import { goalForecast } from './goals.mjs';
import { goalMetBasis } from './goals.mjs';
import { goalMetReadingWords } from './goals.mjs';
import { goalMetWording } from './goals.mjs';
import { goalOrderFlag } from './decide.mjs';
import { goalOrderText } from './decide.mjs';
import { goalReadings } from './goals.mjs';
import { grantTurnWhy } from './dashboard/data.mjs';
import { grantWordsWhy } from './dashboard/data.mjs';
import { handChecksOwed } from './goals.mjs';
import { hasCredentials } from './links.mjs';
import { idsFlag } from './decide.mjs';
import { incidentSeverity } from './probes.mjs';
import { isDoorQuestion } from './log-sync.mjs';
import { isIncident } from './probes.mjs';
import { isObj } from './canvas-command.mjs';
import { isSetAsideLabel } from './acks.mjs';
import { jsonDuplicateKeys } from './settings.mjs';
import { jsonFlag } from './decide.mjs';
import { ladder } from './links.mjs';
import { lineFits } from './log-sync.mjs';
import { linkAnswerCovers } from './settings.mjs';
import { linkFieldChanges } from './settings.mjs';
import { linkFields } from './links.mjs';
import { listFlag } from './state.mjs';
import { loadSettings } from './settings.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { logWriter } from './log.mjs';
import { mainRef } from './log.mjs';
import { mainSettings } from './reviews.mjs';
import { measureOf } from './goals.mjs';
import { metGoalLeftovers } from './next-moves.mjs';
import { migrationsSince } from './remediation.mjs';
import { namesDoor } from './log-sync.mjs';
import { out } from './base.mjs';
import { ownEntry } from './canvas-command.mjs';
import { ownersKind } from './settings.mjs';
import { parseSecretSource } from './secrets.mjs';
import { parseSink } from './secrets.mjs';
import { pickLabelMax } from './log-sync.mjs';
import { pickLineBytes } from './log-sync.mjs';
import { pinReview } from './canvas-command.mjs';
import { planFeature } from './log.mjs';
import { plannerDefaultWait } from './log-sync.mjs';
import { plannerLinkRef } from './log.mjs';
import { planners } from './panes.mjs';
import { plural } from './questions.mjs';
import { privateMatchLine } from './check-ticket.mjs';
import { privateMatches } from './check-ticket.mjs';
import { projectInRepo } from './state.mjs';
import { questionAbout } from './questions.mjs';
import { questionView } from './log-sync.mjs';
import { questions } from './log-sync.mjs';
import { quoteData } from './links.mjs';
import { ratingFlags } from './decide.mjs';
import { ratingWarnings } from './decide.mjs';
import { readPreviews } from './previews.mjs';
import { recurringBlocks } from './recurring.mjs';
import { recurringDeclinedText } from './recurring.mjs';
import { recurringDeclines } from './recurring.mjs';
import { recurringEntryProblems } from './recurring.mjs';
import { recurringReask } from './recurring.mjs';
import { recurringRegistry } from './state.mjs';
import { redactUrl } from './links.mjs';
import { registryAttestText } from './goals.mjs';
import { registryProblems } from './links.mjs';
import { releasesOnMerge } from './probes.mjs';
import { remediationEntryHash } from './remediation.mjs';
import { remediationHold } from './remediation.mjs';
import { remediationHoldWords } from './remediation.mjs';
import { remediationOf } from './remediation.mjs';
import { repoOfTicketLink } from './repos.mjs';
import { rungFor } from './trust.mjs';
import { searchIndex } from './observe.mjs';
import { searchSimilar } from './observe.mjs';
import { secretSourceRoot } from './secrets.mjs';
import { settleChecks } from './decide.mjs';
import { sevScope } from './probes.mjs';
import { sharesWork } from './questions.mjs';
import { shq } from './scores.mjs';
import { signalsFlag } from './questions.mjs';
import { sourceStoreFile } from './secrets.mjs';
import { supervisorOnly } from './log.mjs';
import { textOf } from './observe.mjs';
import { throttleFails } from './observe.mjs';
import { tickets } from './graph.mjs';
import { trustEvidence } from './trust.mjs';
import { upkeepAllows } from './chore-idle.mjs';
import { warn } from './base.mjs';
import { worldFileFails } from './pr-checks.mjs';
import { writerClass } from './log.mjs';
/* imports end */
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
// The reasons ask --detail refuses: each makes the call the owner's (OWNERS_REASONS), says the
// supervisor isn't trusted to act alone yet (below-rung), or asks to move a class up the ladder
// (trust-evidence). Only low-confidence is left: unsure of a reversible detail, it still ships.
export const DETAIL_REFUSED_REASONS = ['below-rung', 'trust-evidence', ...OWNERS_REASONS];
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
export function reaskWords(v, known, about) {
  const door = isDoorQuestion(v);
  // a plan's door: what approve-plan would accept, else the owner's newest word on it
  const cite = known && door ? (known.cites[0]?.id === v.id ? `cite the answer instead, and only if it allows this plan (--approved ${v.id} on decide or act): ${doorCiteWords(v, about.ticket)}` : known.cites.length ? doorCites(known.cites, about.ticket) : known.other ? doorOtherWords(known.other) : doorFits(v, about) && !v.recommendation ? `it was asked with no recommendation: read the answer, and cite it only if it allows this plan: ${doorCiteWords(v, about.ticket)}` : `that answer is for ${v.ticket ?? v.goal ?? 'no ticket or goal'}, so approve-plan takes it for no other plan`) : approvesNothing(v) ? `that answer approves nothing at merge: it was asked with no recommendation, and a ${v.class} answer approves only as recommended. If you believe the owner meant yes, ask again with --new-because "<why>", quoting their answer (${quoteData(capBytes300(v.answer))}) to the owner; a No or an Edit is theirs and stands` : v.in_words && !v.reading ? `they answered in their own words; read them (answer ${v.id} --read "<label>" --cite "<their words>" --class ${v.class ?? v.kind}) or ask back in its thread` : v.recommendation && v.matched === false && !door ? `they answered other than your recommendation, and that is their decision; act on it, and use it in your recommendations` : `cite the answer instead, and only if it allows ${door ? 'this plan' : 'what you are asking'} (--approved ${v.id} on decide or act${door ? `; for a plan under it, act --class approve-plan --approved ${v.id}, and when it was asked for the goal, "- Goal-level door: ${v.id} covers this plan" in the plan review` : ''})`;
  return `the owner already decided this: ${v.id} ${quoteData(capBytes300(v.question))} (answered ${answerSaid(v)} on ${String(v.answered_at).slice(0, 10)}). Never ask the owner a decision they have made: ${cite}. If something material changed since, ask again with --new-because "<what changed>", which the owner reads first (supervisor.md §6)`;
}
// Returns the --new-because to record: left off when nothing the owner answered is like this.
export function askLikeWarnings({ text, question, cls, kind, about, newBecause, follows, by = 'supervisor' }) {
  if (!text.trim() || KIT_WORDED(cls, kind)) return newBecause;
  const rules = logObjects('knowledge').filter((k) => k.status === 'accepted' && k.kind === 'preference');
  const answered = questions().filter((x) => x.status === 'answered' && x.answer && !KIT_WORDED(x.class, x.kind));
  const docs = [...rules.map((k) => ({ id: k.id, rule: k, fields: [{ text: k.statement }] })), ...answered.map((x) => ({ id: x.id, q: x, fields: [{ text: textOf(x.question, x.context, x.recommendation, (x.choices ?? []).map((c) => c?.label)) }] }))];
  if (!docs.length) return newBecause ? (warn('--new-because is for asking again a decision the owner made; nothing they answered is that decision, so it is left off'), null) : newBecause;
  const ix = searchIndex(docs);
  const close = ix.docs.map((d) => ({ d, ...searchSimilar(ix, text, d) })).filter((c) => c.coverage >= 0.6 && c.ratio >= 0.3).sort((a, b) => b.ratio - a.ratio);
  const line = (s) => quoteData(capBytes300(s));
  const reaskable = (k, secrets) => !(k === 'owner-action' && !(secrets ?? []).length);
  const like = (c) => c.d.q && c.d.q.answered_by === 'owner' && !REASK_EXEMPT(c.d.q.class, c.d.q.kind) && reaskable(c.d.q.kind, c.d.q.secrets) && settlesClass(c.d.q, cls, kind) && nearlySameQuestion(question, c.d.q.question) && sameWork(about, c.d.q) && !answerSpent(c.d.q) && !clearsOther(c.d.q);
  const clearsOther = (v) => { const k = (c) => (isObj(c?.artifacts) ? Object.keys(c.artifacts).sort().join() : null), a = k(jsonFlag('change')), b = k(v.change); return !!a && !!b && a !== b; }; // two clearings of different artifacts are two questions
  const same = close.find(like);
  // a plan's door, for a ticket or a goal: what the owner said on the doors it, or its ticket, names by id
  const all = questions();
  const named = [text, ...(tickets().get(about.ticket)?.one_way_doors ?? [])].join('\n');
  const known = isDoorQuestion({ kind, class: cls }) && (about.ticket || about.goal) ? doorState(same ? same.d.q.id : named, about, all) : null;
  if (same && !REASK_EXEMPT(cls, kind) && !about.sensor && reaskable(kind, about.secrets) && !newBecause) die(reaskWords(same.d.q, known, about));
  // the doors like the question, most alike first; listed: the agreed doors printed in full above
  const alikeIds = close.filter((x) => x.d.q).map((x) => x.d.q.id);
  let listed = [];
  if (known && !newBecause && !follows) {
    const v = known.cites[0];
    const no = known.no.filter((x) => namesDoor(text, x.id)).map((x) => `. This also names ${doorSaid(x)}, answered another way`).join('');
    if (v) die(`${doorCites(known.cites, about.ticket)}${no}. If this is a different decision, ask it with --follows ${v.id}`);
    if (known.other?.status === 'open') die(`The owner is being asked ${known.other.id}: ${quoteData(capBytes300(known.other.question))}. If that covers this, wait for their answer${no}. If this is a different decision, ask it with --follows ${known.of.id}`);
    if (known.other) warn(`this names a one-way door with no answer to cite. ${doorOtherWords(known.other)}`);
    else if (known.yes.length) {
      listed = doorListed(known.yes, alikeIds).slice(0, DOOR_LIST_MAX).map((v) => v.id);
      warn(doorList(known.yes, about.ticket, alikeIds));
    }
  }
  // planner-asks-1: a planner's clarification the owner already answered (theirs or the supervisor's,
  // about the same work) is never asked again, though a clarification is otherwise exempt: the planner
  // reads that answer (questions --id), or says with --new-because what materially changed
  const answeredBefore = writerClass(by) === 'planner' ? close.find((c) => c.d.q && c.d.q.answered_by === 'owner' && nearlySameQuestion(question, c.d.q.question) && sameWork(about, c.d.q) && !answerSpent(c.d.q)) : null;
  if (answeredBefore && !newBecause) { const v = answeredBefore.d.q; die(`the owner already answered this: ${v.id} ${quoteData(capBytes300(v.question))} (answered ${quoteData(capBytes300(v.answer))} on ${String(v.answered_at).slice(0, 10)}). Plan with their answer (questions --id ${v.id}); never ask it again. If something material changed since, ask again with --new-because "<what changed>", which the owner reads first`); }
  // asked again: the owner reads why only on a question that asks again what they decided
  if (newBecause && !same && !answeredBefore && !known?.named.length) { warn('--new-because is for asking again a decision the owner made; nothing they answered is that decision, so it is left off'); newBecause = null; }
  for (const c of close.filter((x) => x.d.rule).slice(0, 3)) {
    const k = c.d.rule;
    if (cls && writerClass(k.created_by) === 'owner' && k.scope === `class:${cls}`) warn(`a standing rule may settle this: ${k.id} ${line(k.statement)}. If it does, withdraw this question and cite it (--approved ${k.id})`);
    else warn(`an accepted rule may bear on this: ${k.id} ${line(k.statement)}. It approves nothing here; use it in your recommendation`);
  }
  // An answered one-way door covers each plan inside it, whatever kind it was asked as: cited, never asked again.
  for (const c of close.filter((x) => x.d.q).slice(0, 3)) {
    if (!newBecause && !follows && (known?.other?.id === c.d.q.id || listed.includes(c.d.q.id))) continue; // said above
    if (isDoorQuestion(c.d.q) && (about.ticket || about.goal) && !(doorFits(c.d.q, about) && doorApproves(c.d.q, all))) warn(`the owner answered a similar one-way door before: ${c.d.q.id} ${line(c.d.q.question)} (answer: ${answerSaid(c.d.q)}). It approves no plan here${doorFits(c.d.q, about) ? '' : `: it was asked for ${c.d.q.ticket ?? c.d.q.goal ?? 'no ticket or goal'}`}; use it in your recommendation`);
    else if (isDoorQuestion(c.d.q)) warn(`the owner answered a similar one-way door before: ${c.d.q.id} ${line(c.d.q.question)} (answer: ${answerSaid(c.d.q)}). If it covers this decision, withdraw this and cite it, never ask it again (supervisor.md §6): act --class approve-plan --approved ${c.d.q.id}, with "- Goal-level door: ${c.d.q.id} covers this plan" in the plan review when it was asked for the goal`);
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
// (#961 round 24: and a detail question (--detail): the work ships ahead of the answer, which is the
// supervisor's call to make, and its follow-up is the supervisor's to carry)
export const PLANNER_ASK_REFUSED = ['detail', 'class', 'scope', 'secrets', 'approves', 'change', 'order', 'link-change', 'sensor', 'owner-said', 'remediations', 'deadline', 'evidence', 'no-default', 'acks', 'for-days'];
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
  const signals = signalsFlag();
  if (flags.paths !== undefined && !about?.paths) die("ask --paths: the paths the owner asked for in a thread are bound in its thread: thread ask <t-id> --turn <u-id> --paths <p,…>");
  // a recurring-edit question asked again in the owner's thread cites their turn as reask (kit-165), never about
  if (!about) for (const k of ['turn', 'seen-turn', 'at']) if (flags[k] !== undefined && !(k === 'turn' && reask && flagStr('class') === 'recurring-edit')) die(`ask --${k}: a question about the owner's turn is asked in its thread: thread ask <t-id> --turn <u-id>`);
  // a goal-met question's words are the kit's (below)
  let q = ownerText(flagStr('question') ?? (flagStr('class') === 'goal-met' ? null : die('ask needs --question')));
  if (doorUnfilled(q, flagStr('recommendation'), flagStr('choices'), flagStr('context'))) die('this still has a <…> the kit left for you to write: put your own recommendation (built on what the owner said) or your reworded question in its place');
  const cls = flagStr('class') ?? null;
  if (cls === 'drain') die(`ask --class drain: ${DRAIN_RETIRED}`);
  askClassCheck(cls);
  // stuck work is never asked about: the project's dashboard lists it (stuckWorkView)
  if (cls === STUCK_CLASS) die(`--class ${STUCK_CLASS} is no question: the owner isn't asked about stuck work, which the project's dashboard lists; act on its move-stalled findings instead`);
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
    // kit-74: a turn a computer posted, without owner:act, never lifts the owner's no
    if (reask !== undefined) { const g = grantTurnWhy(logGet(reask), reask, '--turn'); if (g) die(g); }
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
    // what the goal would leave open once met (kit-578, G1b): the Yes counts it in plain words, no
    // ids (R2), and the context lists the ids for the supervisor (at most 10, so the line stays short)
    const left = metGoalLeftovers(g);
    goalMet = { ...(owed.checks.length ? { listing: owed.listing, checks: owed.checks.length, choices: GOAL_MET_CHECK_CHOICES } : {}), basis: goalMetBasis(g), reading, words: reading ? goalMetReadingWords(g, reading) : `About "${g.title}".${said ? ` You said yes${said.approved ? ` to ${said.approved}` : ''} on ${said.created_at.slice(0, 10)}, but the goal was never marked met; this marks it.` : ''} If you say yes, the goal is marked met${left.n ? '' : ' and its work stops'}.` };
    if (left.n) {
      const base = goalMet.choices ?? GOAL_MET_CHOICES;
      const ids = [...left.tickets, ...left.planners.map((f) => `plan-${f}`), ...left.questions];
      goalMet.choices = [{ ...base[0], detail: GOAL_MET_CHOICES.leftover(left.counts) }, ...base.slice(1)];
      goalMet.left = `Still open, for the supervisor to finish or drop: ${ids.slice(0, 10).join(', ')}${ids.length > 10 ? ` and ${ids.length - 10} more` : ''}.`;
    }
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
  // kit-74: words a computer posted in a thread lately are never the owner's own words asking
  if (flagStr('owner-said') && !about?.about_turn) { const g = grantWordsWhy('--owner-said', flagStr('owner-said')); if (g) die(g); }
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
  // an o- id cites an observation in this log (kit-574: a follow-up cited here is the question's to carry)
  const noObs = evidence.flatMap((x) => String(x).split(/[\s,]+/)).find((x) => x.startsWith('o-') && logGet(x)?.type !== 'observation');
  if (noObs) die(`--evidence ${noObs}: no observation ${noObs} in the log`);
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
  if (goalMet) context = [context, goalMet.words, goalMet.left, goalMet.listing].filter(Boolean).join('\n\n');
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
  const dm = /^(\d+)(m|h)$/.exec(dl ?? '');
  const deadlineAt = dl === undefined ? null : dm ? new Date(Date.now() + Number(dm[1]) * (dm[2] === 'h' ? 3600000 : 60000)).toISOString() : !Number.isNaN(Date.parse(dl)) ? new Date(dl).toISOString() : die('--deadline is minutes or hours (15m, 2h) or a time');
  // a shorter wait than question_default_after_hours is for an incident fix only (supervisor.md, Incidents);
  // any class may wait that long or longer, as signal judge's rung 2 route does
  const rawWait = loadSettings().question_default_after_hours, setWait = ['number', 'string'].includes(typeof rawWait) && String(rawWait).trim() ? Number(rawWait) : NaN;
  const generalWait = Number.isFinite(setWait) && setWait >= 0 ? setWait : 24; // null, "" or "48h" is no number: it never shortens a --deadline
  if (deadlineAt && !['incident-fix', 'production-remediation'].includes(cls) && Date.parse(deadlineAt) < Date.now() + generalWait * 3600000 - 1000) die(`--deadline is for an incident-fix or production-remediation question when it is under question_default_after_hours (${generalWait} h); other defaults wait at least that`);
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
  if ([...typed, ...evidence.map(String)].some((l) => l.includes(PRIVATE_CLEAR_HEADER) || /^\s*(?:(?:[-*+>]|\d+[.)])\s*)*`?artifacts\.[^\s:]*\.private`?\s*:/.test(l))) die('--question, --context and --evidence may not hold a private-artifact clearing line ("artifacts.<slug>.private: …") or its header: the kit writes them, from --change');
  const artifactChange = artifactChangeFlag(cls, recommendation);
  if (artifactChange) context = [context, [PRIVATE_CLEAR_HEADER, ...Object.keys(artifactChange.artifacts).map((s) => `artifacts.${s}.private: main has true; would be false (no longer private: the owner may then publish it)`), ...privateMatches(Object.keys(artifactChange.artifacts)).map(privateMatchLine)].join('\n')].filter(Boolean).join('\n\n');
  if (flagStr('change') !== undefined && ['governance-edit', 'gate-change'].includes(cls) && !artifactChange) die('--change belongs on a goal-change question; a repo link change is --link-change \'{"link":"<id>","field":"<field>","value":<value>}\' (or "entry" for an add or a removal)');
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
  // --detail (kit-nonblocking-taste): a taste or detail question (copy, a label, a colour, a constant,
  // an order, a default value) whose answer only changes a reversible detail. Nothing waits on it: the
  // work is built and merged with the recommendation, and a different answer later is a small
  // follow-up (detail <qid>). So it names nothing it blocks, carries the recommendation it ships
  // with, needs no default, and is never where silence can't be a yes (owner-only, a door, a secret).
  // It is asked only where going ahead is the supervisor's to do: never on the trust ladder below
  // rung 3 (rungs 1 and 2 ask before acting; on rung 3 the call is the supervisor's own, decided and
  // reported, and ownCall above already refuses asking it), never under another class (a class names
  // an act the owner's answer authorizes, and a detail question authorizes nothing), and never for a
  // reason that makes the call the owner's (DETAIL_REFUSED_REASONS). It names the work it ships in.
  const detail = flags.detail !== undefined;
  if (detail) {
    if (flags.detail !== true) die('--detail takes no value: put it before another flag, or last');
    if (blocks.length) die('--detail and --blocks, not both: a detail question never blocks anything; the work goes on with the recommendation (name the work with --ticket)');
    // a --goal makes the question the goal's: on a draft goal its move becomes the owner's, and the
    // goal's approval is refused while it is open. A detail question names the work it ships in
    // (--ticket), never a goal, so it can never hold one.
    if (flags.goal !== undefined) die('--detail and --goal, not both: a question on a goal is part of its design, which waits on the answer; a detail question names the ticket that ships it (--ticket) and holds up nothing');
    if (silenceNeverYes || (L.owner_only ?? []).includes(cls) || OWNER_ASKED[cls]) die(`--detail: ${kind === 'one-way-door' || reasons.includes('one-way-door') ? 'a one-way door' : (L.owner_only ?? []).includes(cls) || reasons.includes('owner-only') || OWNER_ASKED[cls] ? `${cls ?? 'an owner-only call'} is the owner's alone` : 'this is a question only the owner\'s answer can settle'}, so the work can't ship ahead of the answer; ask it without --detail`);
    if (onLadder && rungNow < 3) die(`--detail: ${cls}${scope ? ` (${scope})` : ''} is on rung ${rungNow} (${RUNG[rungNow]}): the supervisor isn't trusted to act on it and report yet, so nothing in it can go ahead of the owner's answer; ask it without --detail (constitution.md §2)`);
    if (cls) die(`--detail: a detail question carries no --class. --class ${cls} names an act the owner's answer authorizes, and a detail question authorizes nothing: it only says what a reversible detail of the work should be. Ask it without --class, or without --detail`);
    const refusedWhy = reasons.filter((r) => DETAIL_REFUSED_REASONS.includes(r));
    if (refusedWhy.length) die(`--detail: --reasons ${refusedWhy.join(', ')} make${refusedWhy.length === 1 ? 's' : ''} this the owner's call (${refusedWhy.map((r) => `${r}: ${(L.reasons ?? []).find((x) => x.id === r)?.means ?? 'the owner\'s'}`).join('; ')}), so the work can't ship ahead of the answer; ask it without --detail`);
    if (!['owner-decision', 'clarification'].includes(kind)) die(`--detail is for an owner-decision or a clarification about a reversible detail, not --kind ${kind}`);
    for (const k of ['approves', 'change', 'link-change', 'remediations', 'acks', 'settles']) if (flags[k] !== undefined) die(`--detail: not with --${k}; a detail question approves nothing, it only says what the shipped detail should be`);
    // a worker's message (--re) is answered by the owner's word, so asking it marks the message handled
    // and the worker waits for that word; a detail question holds nothing up, so the worker is told to
    // go ahead instead (round 6, L): refused, and the supervisor's way named
    if (flagStr('re') !== undefined) die(`--detail: not with --re; a detail question answers no worker's message and holds nothing up. Tell the worker to go ahead with the recommendation (send ${logGet(flagStr('re'))?.created_by ?? '<its ticket>'} "Go ahead with ${recommendation.trim() || '<the recommendation>'}: I've asked the owner, and a different answer comes as a follow-up" --kind ruling --re ${flagStr('re')}), then ask --detail without --re`);
    // a rating that says work will stop on it (stake 2 or 3: the design or whether it goes ahead; urgency
    // 2 or 3: work stops before the milestone, or now) would put that on the Inbox card beside "won't
    // block anything" (round 7, N): a detail is stake 1, urgency 1
    for (const k of ['stake', 'urgency']) if (flags[k] !== undefined && flagNum(k) !== 1) die(`--detail --${k} ${flags[k]}: a detail question is ${k} 1 (${k === 'stake' ? STAKE_WORDS[1] : URGENCY_WORDS[1]}); ${k} ${flags[k]} says ${k === 'stake' ? `"${STAKE_WORDS[flagNum(k)] ?? 'more'}"` : `"${URGENCY_WORDS[flagNum(k)] ?? 'more'}"`}, which the card's "won't block anything" contradicts. Rate it ${k} 1, or ask it without --detail`);
    if (!flagStr('ticket')) die('--detail needs --ticket: the ticket that ships the detail, so a different answer later has work to land in (detail <qid>)');
    if (!tickets().has(flagStr('ticket'))) die(`--detail --ticket ${flagStr('ticket')}: no such ticket`);
    if (!recommendation.trim()) die('--detail needs --recommendation: the detail the work ships with until the owner answers');
    if (def !== null || flags['no-default'] !== undefined) die('--detail takes no --default or --no-default: nothing waits on it, and the work ships with the recommendation');
  }
  // an owner-action takes no --recommendation (kit-1085): its card offers only Done and Can't right now,
  // so a recommendation means the owner has something to choose, and that is a decision
  if (kind === 'owner-action' && flags.recommendation !== undefined) die(`an owner-action question takes no --recommendation: its card offers only Done and Can't right now, so a recommendation means the owner has something to choose. A "May …?" permission question is --kind owner-decision, with its choices and --recommendation; an act's steps go in --context (supervisor.md §6, Owner actions)`);
  const wantsDefault = !detail && !silenceNeverYes && (kind === 'clarification' ? !onLadder || rungNow >= 2 : kind === 'owner-decision' && onLadder && rungNow >= 2);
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
  // a detail question asked with no rating is stake 1, urgency 1: the only rating it may carry (round 8)
  if (flags.detail !== undefined) { rating.stake ??= 1; rating.urgency ??= 1; }
  if (rating.stake === undefined || rating.urgency === undefined) warn('rate it: --stake 1-3 --urgency 1-3, so the Inbox can put the most valuable question first (supervisor.md §6)');
  ratingWarnings({ ...rating, blocks, def });
  askPlainChecks({ q, context, kind, cls, secrets, reasons, confidence: flagNum('confidence'), recommendation, L });
  batchWarning({ kind, by, goal: flagStr('goal') ?? null });
  // the findings a Yes sets aside, live now; the owner reads each, and for how long, in the kit's words
  const acksAsked = askAcks();
  const ackDays = acksAsked ? plural(acksAsked[0].days, 'day') : '';
  const ackWhat = (a) => `"${a.kind}: ${a.subject}" (${a.severity}${a.spent ? ', shown high now only because it has been set aside often' : ''})`;
  if (acksAsked) {
    recommendation = /^yes$/i.test(recommendation.trim()) ? 'Yes' : 'No';
    context = [context, acksAsked.length === 1
      ? `If you answer Yes, the reminder ${ackWhat(acksAsked[0])} is set aside for ${ackDays}, or until what it says changes or it grows more severe (it says now: ${acksAsked[0].detail}). No, or no answer, keeps it up.`
      : `If you answer Yes, each of these ${acksAsked.length} reminders is set aside for ${ackDays}, or until what it says changes or it grows more severe:\n${acksAsked.map((a) => `- ${ackWhat(a)}, which says now: ${a.detail}`).join('\n')}\nNo, or no answer, keeps them all up.`].filter(Boolean).join('\n\n');
  }
  // what the owner may already have said about it: never in the way of asking
  // and a decision they already made is refused, unless something material changed (--new-because)
  let newBecause = flagStr('new-because');
  if (newBecause !== undefined && !newBecause.trim()) die('--new-because says what materially changed since the owner answered; it can\'t be blank');
  // --follows <qid>: a different one-way door from <qid>, though it or its ticket names that one
  const follows = flagStr('follows');
  if (follows !== undefined) {
    if (kind !== 'one-way-door') die('--follows is for a one-way door that is a different decision from one the owner answered');
    if (newBecause !== undefined) die('--follows asks a different door; --new-because asks the same door again: one or the other');
    const f = questions().find((x) => x.id === follows);
    if (!f || !isDoorQuestion(f) || f.status !== 'answered') die(`--follows names a one-way door the owner answered; ${follows} is not one`);
    if (!String(flagStr('context') ?? '').trim()) warn(`--follows ${follows}: say in --context what this door decides that ${follows} didn't`);
    if (nearlySameQuestion(q, f.question)) die(`--follows ${follows}: this asks ${follows} again: --new-because "<what materially changed>"`);
  }
  // a recurring-edit question is its exact change, not its words: one pending question per job
  // and "main already has exactly this" (above) say when it may be asked again
  if (cls !== 'recurring-edit') try { newBecause = askLikeWarnings({ text: textOf(q, flagStr('context'), flagStr('recommendation'), [].concat(jsonFlag('choices') ?? []).map((c) => c?.label)), question: q, cls, kind, about: { goal: flagStr('goal'), ticket: flagStr('ticket'), blocks, secrets, links, sensor: flagStr('sensor') }, newBecause: newBecause?.trim(), follows, by }); } catch (e) { warn(`the check for earlier answers failed (${e.message}); the question is asked anyway`); }
  // rung (c), the decisions about objectives and strategy: these say where they came from (kit-1084)
  const rungC = ['strategy-change', 'self-change', 'exterior-change', 'priority-change'].includes(cls) || !!orderAsked;
  // read before the no-from refusal, so a bad --change is refused for itself (kit-1088)
  const qChange = orderAsked ? { order: orderAsked } : recurringChange ?? artifactChange ?? goalChangeFlag(cls, kind);
  if (rungC && !from) die("no --from: where this question came from is unknown; name the owner's turn, the relayed-ask record or the record it came from (--from <id>)");
  // a recommendation the card draws as a choice can always be picked, with a note (pickLineBytes)
  // after the already-decided check, the change a goal-change proposes and --from, so those say their own words first
  if (approvalRec.refusal) die(approvalRec.refusal);
  if (recommendation && !['goal-approval', 'owner-action', 'review'].includes(kind) && !(secrets ?? []).length && pickLineBytes(recommendation, cls) > LINE_MAX) die(`--recommendation is ${Buffer.byteLength(JSON.stringify(recommendation)) - 2} bytes as the log writes it: the owner picks it as a choice, and their answer line holds it twice beside their note and a standing rule, so keep it to ${pickLabelMax(cls)} bytes or less (the reasons go in --context)`);
  // the throttle on questions naming a signal (throttleFails): it only refuses
  const held = throttleFails({ kind: 'question', signals });
  if (held.length) die(`ask refused by the throttle (salience.throttle):\n  - ${held.join('\n  - ')}\nThe signal stays owed: signal explain <key> --deferred records the deferral`);
  // --dry-run: every check above has run (a refusal died, a warning went to stderr); say what would be asked, write nothing
  if (flags['dry-run']) {
    if (thread) die('--dry-run is for ask on the log, not a thread ask');
    out(`dry run: nothing asked or written. It would ask:\n  kind: ${kind}\n  class: ${cls ?? '(none)'}\n  rung: ${rungNow ?? '(none: not on the ladder)'}\n  default: ${def !== null ? `"${def}"` : noDefault ? `none (${noDefault})` : wantsDefault ? 'none' : 'not needed'}\n  question: ${q}`);
    return { dry: true };
  }
  const asked = {
    type: 'question', kind, class: cls ?? undefined, scope: scope ?? undefined, ticket: flagStr('ticket'), re: flagStr('re'), sensor: flagStr('sensor'), remediation: remediationPin ?? undefined, remediation_entries: remediationEntries, owner_said: ownerSaid ?? undefined, new_because: newBecause?.trim() || undefined, follows: follows ?? undefined, question: q, context: kind === 'goal-approval' ? [ownerText(flagStr('context')), forecastText(logGet(flagStr('goal')), goalForecast(logGet(flagStr('goal')))), registryAttestText(logGet(flagStr('goal')))].filter(Boolean).join('\n\n') : orderAsked ? [context, goalOrderText(orderAsked)].filter(Boolean).join('\n\n') : context,
    rule_scope: flagStr('rule-scope'), goal: flagStr('goal'), change: qChange, options: flags.options === undefined ? [] : listFlag('options'), choices: goalMet ? goalMet.choices ?? GOAL_MET_CHOICES : cls === 'recurring-edit' ? [{ label: 'Yes' }, { label: 'No' }] : acksAsked ? (acksAsked.length === 1 ? [{ label: 'Yes', detail: `Set the reminder aside for ${ackDays}, or until what it says changes.` }, { label: 'No', detail: 'Keep it up: the fleet acts on it.' }] : [{ label: 'Yes', detail: `Set all ${acksAsked.length} reminders aside for ${ackDays} (${acksAsked.map((a) => `${a.kind}: ${a.subject}`).join('; ')}), each until what it says changes.` }, { label: 'No', detail: 'Keep them all up: the fleet acts on each.' }]) : jsonFlag('choices')?.map((c) => (isObj(c) && c.approves === false ? (({ approves: _, ...x }) => x)(c) : c)), met: goalMet ? { basis: goalMet.basis, reading: goalMet.reading } : undefined, links, recommendation: recommendation || undefined, confidence: flagNum('confidence'), default: def ?? undefined, no_default: noDefault,
    // a planner's default waits at least the 15 minutes integrity holds its line to, however short the
    // setting, counted from the line's own time (appendLog, after any wait for the file's lock: review
    // 15 E), so a short window is never cut below that floor by the wait
    deadline: def ? deadlineAt ?? (writerClass(by) === 'planner' ? ((at) => new Date(Date.parse(at) + plannerDefaultWait()).toISOString()) : new Date(Date.now() + Math.max(loadSettings().question_default_after_hours * 3600000, by === 'supervisor' ? 0 : 15 * 60000)).toISOString()) : undefined,
    blocks, ...rating, settles: settles.length ? settles : undefined, settles_if: settles.length ? flagStr('settles-if') : undefined,
    approves: approves.length ? approves : undefined, evidence, note: flagStr('note'), secrets, review, thread, acks: acksAsked && (acksAsked.length === 1 ? (({ spent, ...a }) => a)(acksAsked[0]) : acksAsked.map(({ spent, ...a }) => a)), detail: detail || undefined,
    about_turn: about?.about_turn, paths: about?.paths, seen: about?.seen, owner_said_turn: about?.owner_said_turn, owner_said_at: about?.owner_said_at, from, signals,
    why_asked: { rung: onLadder ? rungFor(cls, scope) : undefined, ceiling: onLadder ? L.classes[cls].ceiling : undefined, reasons },
  };
  // the owed hand checks are listed whole, so a goal-met question too long for the log is refused here, naming what to cut
  if ((goalMet?.listing || goalMet?.left) && !lineFits(asked, by)) die(`the goal-met question with ${[goalMet.listing ? `its ${goalMet.checks} hand check${goalMet.checks === 1 ? '' : 's'}` : null, goalMet.left ? 'the list of what is still open' : null].filter(Boolean).join(' and ')} is over ${LINE_MAX} bytes: ${flagStr('context') !== undefined ? 'shorten --context' : [goalMet.listing ? `drop or combine hand checks (goal hand-check ${flagStr('goal')} --drop <o-id> --reason r)` : null, goalMet.left ? 'finish or drop some of what is still open' : null].filter(Boolean).join(', or ')}`);
  return appendLog(asked, by);
}

