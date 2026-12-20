/* imports start */
import path from 'node:path';
import { GOAL_CHANGE_FIELDS } from './log-sync.mjs';
import { PLANNER_TURNS_MAX } from './threads.mjs';
import { TURN_ENCODED_MAX } from './threads.mjs';
import { TURN_MAX } from './threads.mjs';
import { activeTickets } from './graph.mjs';
import { answers } from './dashboard/data.mjs';
import { appendLog } from './log-sync.mjs';
import { asList } from './state.mjs';
import { askLine } from './ask.mjs';
import { blocksOpenIncident } from './questions.mjs';
import { checkLine } from './log.mjs';
import { correctionOf } from './log-sync.mjs';
import { die } from './base.mjs';
import { encodedBytes } from './threads.mjs';
import { flagNum } from './state.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { fold } from './log.mjs';
import { freedAt } from './graph.mjs';
import { goalChangeMissing } from './log-sync.mjs';
import { goalMode } from './holds.mjs';
import { goalOrderRefusal } from './log-sync.mjs';
import { hours } from './base.mjs';
import { isActive } from './graph.mjs';
import { isObj } from './canvas-command.mjs';
import { landedAt } from './graph.mjs';
import { landedSha } from './graph.mjs';
import { loadSettings } from './settings.mjs';
import { logFileFor } from './log.mjs';
import { logGet } from './log-sync.mjs';
import { logLineFor } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { measureGaps } from './goals.mjs';
import { measureOf } from './goals.mjs';
import { memo } from './graph.mjs';
import { milestoneGaps } from './goals.mjs';
import { out } from './base.mjs';
import { ownerText } from './ask.mjs';
import { planFeature } from './log.mjs';
import { plural } from './questions.mjs';
import { positional } from './state.mjs';
import { questionAbout } from './questions.mjs';
import { questionView } from './log-sync.mjs';
import { questions } from './log-sync.mjs';
import { readLog } from './log-sync.mjs';
import { rest } from './state.mjs';
import { sameAnswer } from './questions.mjs';
import { seenPlaces } from './log-sync.mjs';
import { setDieThrows } from './base.mjs';
import { sharesWork } from './questions.mjs';
import { supervisorOnly } from './log.mjs';
import { threadLog } from './log-sync.mjs';
import { ticketGoals } from './holds.mjs';
import { ticketMode } from './holds.mjs';
import { tickets } from './graph.mjs';
import { unseenTurn } from './log-sync.mjs';
import { warn } from './base.mjs';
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
// ---- detail questions (ask --detail): never a wait; a different answer is a follow-up ----
// What an answer came to: the supervisor's records (detail <qid>), read by detailOutcome, below.
// Why a question marked detail can't be one, else null (PR #961 H3, round 6): ask --detail refuses a
// class, blocks, a default, a one-way door, a goal, approves, acks, settles and a worker's message it
// answers (re), and a line written by hand is held to the same. log-check refuses such a new line;
// validate fails the question as folded, so a settles set on it later (rate refuses that) fails too;
// and every reader reads it as a plain question (isDetailQ), so it waits as one and never tells the
// owner it blocks nothing.
export function detailShapeProblem(o) {
  if (o?.detail !== true) return null;
  const some = (x) => (Array.isArray(x) ? x.length > 0 : x != null);
  const bad = [o.class != null && `a class (${o.class})`, some(o.blocks) && 'blocks', o.default != null && 'a default', (o.kind === 'one-way-door' || (o.why_asked?.reasons ?? []).includes('one-way-door')) && 'a one-way door', o.goal != null && `a goal (${o.goal})`, some(o.approves) && 'approves', o.acks != null && 'acks', some(o.settles) && 'settles', o.re != null && `a worker's message it answers (re ${o.re})`].filter(Boolean);
  return bad.length ? `a detail question (detail: true) blocks nothing and approves nothing, so it has no class, blocks, default, goal, approves, acks, settles or re and is never a one-way door (ask --detail refuses each, and rate refuses --settles on it); this one has ${bad.join(', ')}` : null;
}
export const isDetailQ = (q) => q?.type === 'question' && q.detail === true && !detailShapeProblem(q);
// An open detail question nobody answered, once its work has merged (or its ticket was superseded, so
// it never will: round 9) and then waited the kit's own time for an unanswered question to go with its
// default, question_default_after_hours (24 h unless the project sets another): the recommendation is in
// effect a detail question's default (round 8). The wait counts from the later of that and the time the
// question was asked (round 9, Q3/R3: a question asked after its ticket merged still gets its full time
// in the Inbox). It then leaves the Inbox, shown among the answered as "closed unanswered: went with
// <recommendation>", with an answer box (as a defaulted question keeps Overrule), and nothing is owed on
// it any more. Nothing is written: the log still has it open, so an answer the owner gives later (that
// box, their terminal, a thread recorded with answer --from-turn) still counts as any answer, and a
// different one is followed up. detailCloseAt: { at, from: 'merged'|'superseded', hours } once its
// ticket merged, was superseded or is on a parked or let-go goal ('parked', round 10), else null (the
// open card says when it will close).
export const detailCloseHours = () => memo('detailClosedHours', () => Number(loadSettings().question_default_after_hours) || 24);
export function detailCloseAt(q) {
  if (!q?.detail || q.status !== 'open' || !q.ticket) return null;
  const hours = detailCloseHours();
  let from = null;
  let base = null;
  let letGo = false;
  // closed done elsewhere: from the close, as its open card promised, not when its evidence landed
  if (landedSha(q.ticket)) { from = 'merged'; base = freedAt(q.ticket); } else {
    const t = tickets().get(q.ticket);
    if (t && !isActive(t)) { from = 'superseded'; base = (t.updates ?? []).filter((u) => u.superseded_by).map((u) => u.at).sort()[0] ?? t.created_at ?? null; }
    // round 10: a ticket whose goal is parked or let go won't merge while it is, so its question closes
    // as a superseded one's does, counted from the newest hold or let-go on its goals (no time found:
    // it stays, with its low reminder). Nothing is written: put back to run, the goal's work goes on,
    // and the question is back in the Inbox until 24 h after the ticket merges.
    else if (t && ['park', 'let-go'].includes(ticketMode(t))) {
      from = 'parked';
      // round 13 (Z3): a let-go goal is let go, not parked: the card says so and promises no work
      letGo = ticketMode(t) === 'let-go';
      base = ticketGoals(t).filter((g) => ['park', 'let-go'].includes(goalMode(g))).flatMap((g) => (g.updates ?? []).filter((u) => u.hold !== undefined || u.status === 'abandoned').map((u) => String(u.at ?? ''))).filter(Boolean).sort().pop() ?? null;
    }
  }
  if (!from) return null;
  const tb = base == null ? NaN : new Date(base).getTime();
  if (!Number.isFinite(tb)) return null;
  const asked = Date.parse(q.asked_at ?? '');
  const at = Math.max(tb, Number.isFinite(asked) ? asked : tb) + hours * 3600000;
  return { at: new Date(at).toISOString(), from, hours, ...(letGo ? { let_go: true } : {}) };
}
// { went_with, at, from } once closed, else null
export function detailClosed(q, now = Date.now()) {
  const c = detailCloseAt(q);
  return c && now >= Date.parse(c.at) ? { went_with: String(q.recommendation ?? ''), at: c.at, from: c.from, ...(c.let_go ? { let_go: true } : {}) } : null;
}
// A question the Inbox lists: open, not on a let-go goal, and not a detail question closed unanswered
export const inInbox = (q) => q.status === 'open' && q.goal_hold !== 'let-go' && !detailClosed(q);
// What validate fails in the log about detail questions: one that can't be one (detailShapeProblem, as
// folded: a settles set later fails too), and a new answer (corrected) on any other question.
export function detailLogProblems() {
  const errs = [];
  for (const q of logObjects('question')) {
    const why = detailShapeProblem(q);
    if (why) errs.push(`${q.id}: ${why}`);
    if ((q.updates ?? []).some((u) => isObj(u.corrected)) && !isDetailQ(q)) errs.push(`${q.id}: a new answer (corrected) is only for a detail question`);
  }
  return errs;
}
// the owner picked the recommendation itself, with nothing added: the same words, case and all (for a
// copy question the case is often the very detail asked about), none of their own words beside it
// (said: an answer recorded from chat or a thread is the supervisor's label for those words), and no
// file dropped with it (round 6, L2: a marked-up screenshot beside the pick is something added, read
// before anything is settled)
export const detailFiles = (v) => (Array.isArray(v.files) ? v.files.length : 0);
export const detailExact = (v) => v.answer != null && !(typeof v.said === 'string' && v.said.trim()) && !detailFiles(v) && String(v.answer).trim() === String(v.recommendation ?? '').trim();
// How a detail answer's words are held against its labels (round 7): case aside, unless two of its
// options (the recommendation is one) differ only by case ("save" and "Save"; round 15, AD4: any two):
// then case and all, since the case is the very detail asked about.
export function detailCase(v) {
  const rec = String(v.recommendation ?? '').trim();
  const all = [...new Set([rec, ...(v.labels ?? []).filter((l) => typeof l === 'string').map((l) => l.trim())])];
  const caseOnly = new Set(all.map((l) => l.toLowerCase())).size < all.length;
  const fold = (x) => (caseOnly ? String(x ?? '').trim() : String(x ?? '').trim().toLowerCase());
  return { rec, caseOnly, fold, eq: (a, b) => fold(a) === fold(b) };
}
// The option an answer --choice names (round 15, AD4): the label exactly as it is spelled, else the one
// label that matches with case aside; a spelling that could be two of them is refused, never guessed.
export function pickedLabel(v, choice, flag = 'answer --choice') {
  const c = String(choice ?? '').trim();
  const exact = v.labels.find((l) => l === choice) ?? v.labels.find((l) => l.trim() === c);
  if (exact !== undefined) return exact;
  const near = v.labels.filter((l) => l.trim().toLowerCase() === c.toLowerCase());
  if (near.length > 1) die(`${flag} ${JSON.stringify(String(choice))} could be any of ${near.map((l) => `"${l}"`).join(', ')}, ${v.id}'s choices that differ only by case: spell it exactly`);
  if (!near.length) die(`${flag} ${JSON.stringify(String(choice))} is not one of ${v.id}'s choices (${v.labels.join(', ') || 'it has none'})`);
  return near[0];
}
// The options other than the recommendation (case per detailCase)
export const detailOthers = (v) => { const { rec, eq } = detailCase(v); return (v.labels ?? []).filter((l) => typeof l === 'string' && l.trim() && !eq(l, rec)); };
// The option a text is, whole (case per detailCase, runs of spaces as one; the recommendation only spelled
// exactly as it is), else null: the label itself, never a reading of words.
export const detailTyped = (v, x) => {
  if (typeof x !== 'string') return null;
  const flat = (y) => String(y ?? '').replace(/\s+/g, ' ').trim();
  const t = flat(x);
  if (!t) return null;
  const { rec, eq } = detailCase(v);
  if (rec && t === flat(rec)) return rec;
  return detailOthers(v).find((l) => eq(flat(l), t)) ?? null;
};
// The supervisor's one-line reason (detail --no-change --reason): at most this many bytes, as the log line spells it
export const DETAIL_READ_BYTES = 300;
// The owner's words as a carry-answer act quotes them (PR #961 H1): whole up to max bytes as the log
// line spells them, else cut there, marked, with where the whole of them is. A log line is at most
// LINE_MAX bytes, and the kit keeps an owner's answer up to OWNER_WORDS_MAX.
export const DETAIL_QUOTE_BYTES = 800;
// Cut by characters, never inside one, at the last that fits (round 28: the grapheme cutting is gone).
export function detailQuote(s, max, where) {
  const text = String(s ?? '');
  const bytes = (x) => Buffer.byteLength(JSON.stringify(x)) - 2;
  if (bytes(text) <= max) return text;
  let cut = '';
  for (const c of text) { if (bytes(cut + c) > max) break; cut += c; }
  return `${cut.trimEnd()}… [cut here: the whole is in ${where}]`;
}
// ----- what a detail question's answer came to: explicit records (PR #961 round 25) -----
// The supervisor's carry-answer acts on a detail question (detail <qid> …), by question, in log order, once
// per read of the log. Each act is a record: detail: { q, work (the ticket that carries the answer, or null
// for "nothing changed"), pick (the option that work carries, as the supervisor states it), answer (when the
// owner gave the answer it carries), and on a "nothing changed" landed: { <ticket>: <sha> }, the named work
// that had landed when it was written }. Nothing is read from a message's words; an act of another shape
// (by hand, or from an older kit) records nothing.
export const detailActs = () => memo('detailActs', () => {
  const byQ = new Map();
  for (const a of logObjects('act')) {
    const d = a.detail;
    if (a.class !== 'carry-answer' || !isObj(d) || typeof d.q !== 'string' || typeof d.pick !== 'string' || typeof d.answer !== 'string') continue;
    if (!(typeof d.work === 'string' || (d.work === null && isObj(d.landed)))) continue;
    if (!byQ.has(d.q)) byQ.set(d.q, []);
    byQ.get(d.q).push(a);
  }
  return byQ;
});
// When the owner said it: their thread turn's own time when the supervisor recorded it from one
export const detailSaidAt = (turn, at) => { const t = typeof turn === 'string' ? logGet(turn)?.created_at : null; return typeof t === 'string' && t <= String(at ?? '') ? t : String(at ?? ''); };
// The owner's answers, oldest first: { at, words, pick, files, from, via }. pick: their own explicit choice
// (the card's chip, answer --choice, or a whole typed answer that is an option's label), never the
// supervisor's label for words it recorded. via: answer (the first), question (a new one), act (their
// correction of a record, which also voids that record). words: their words, led by their pick unless the
// words already start with it ("Store, and make it bold" stays as it is).
export function detailAnswers(v) {
  const out = [];
  const own = (u) => writerClass(u.by) === 'owner';
  const add = (u, text, { said, choice } = {}, via = 'question') => {
    const t = String(text ?? '').replace(/\s+/g, ' ').trim();
    const heard = typeof said === 'string' && said.trim();
    // answer stores a pick with words as "<pick> — <words>"; words that already start with the pick drop the lead
    const rest = typeof choice === 'string' && t.startsWith(`${choice} — `) ? t.slice(`${choice} — `.length) : t;
    const words = heard ? said : typeof choice !== 'string' ? t : rest.toLowerCase().startsWith(choice.trim().toLowerCase()) ? rest : rest ? `${choice} — ${rest}` : choice;
    const turn = u.turn ?? u.corrected?.turn;
    out.push({ at: detailSaidAt(turn, u.at), words, pick: heard ? null : typeof choice === 'string' ? choice : detailTyped(v, t), files: [u.files, logGet(turn ?? '')?.files].flatMap((f) => (Array.isArray(f) ? f : [])).filter(isObj), from: u.channel === 'chat' || u.channel === 'thread' ? u.channel : null, via });
  };
  for (const u of (logGet(v.id)?.updates ?? []).filter(own)) {
    if (u.answer !== undefined) add(u, u.answer, u, 'answer');
    if (isObj(u.corrected)) add(u, u.corrected.reason, u.corrected);
  }
  // the owner's correction of any carry-answer act on the question (one written by hand too) is an answer
  for (const a of logObjects('act').filter((x) => x.class === 'carry-answer' && (x.detail?.q === v.id || (x.refs ?? []).includes(v.id)))) for (const u of (a.updates ?? []).filter(own)) if (isObj(u.corrected)) add(u, u.corrected.reason, { said: u.corrected.said }, 'act');
  return out.sort((a, b) => a.at.localeCompare(b.at));
}
// Where a ticket stands: { state: landed|pending|stopped, at (landed, ms), sha (landed), parked, why,
// revivable (stopped, but a ticket set can bring it back: superseded) }
export function detailWorkState(name) {
  const t = tickets().get(name);
  const sha = landedSha(name);
  if (sha) return { state: 'landed', at: new Date(landedAt(name) ?? 0).getTime(), sha };
  if (!t) return { state: 'stopped', why: `${name} is not in the log` };
  if (!isActive(t)) return { state: 'stopped', why: `${name} was superseded`, revivable: true };
  return { state: 'pending', parked: ['park', 'let-go'].includes(ticketMode(t)) };
}
// The question's own ticket on a parked or let-go goal now: it can merge once the goal runs again
export const detailParked = (ticket) => { const t = ticket ? tickets().get(ticket) : null; return !!t && isActive(t) && !landedSha(ticket) && ['park', 'let-go'].includes(ticketMode(t)); };
// an answer as the owner's row and card name it
export const detailShort = (s) => { const t = [...String(s ?? '').replace(/\s+/g, ' ').trim()]; return t.length > 80 ? `${t.slice(0, 79).join('')}…` : t.join(''); };
// Every detail question's outcome, once per read of the log. A copy of the list each call, as questions().
export const detailOutcomes = () => [...memo('detailOutcomes', () => questions().filter((v) => v.detail && v.status !== 'withdrawn').map(detailOutcome))];
// What the answer came to. now: the owner's latest answer. A record carries it when it was made for it
// (answer: its time), or when now is their pick and the record's pick is that option. The work each names
// is a record of its own, the newest for that work standing; the question's own ticket, until one names
// it, is a record made at the ask with the recommendation. shipped: the newest work that merged, with
// the pick its record states. state: logged (the newest record that landed carries now), pending (named
// work on its way carries it: target), else owed: apply-in-ticket while the own ticket can still carry it,
// follow-up after that. The newest landed record: the newest merged work that the newest "nothing changed"
// didn't see landed (its landed snapshot: a ticket, at that commit), else that "nothing changed". No time or
// place in the log is compared with a merge. building: the own ticket, unmerged, and the pick its record
// states. Every reader (detail, the finding, the card) reads only this.
export function detailOutcome(v, as = null) {
  const rec = String(v.recommendation ?? '');
  const base = { id: v.id, ticket: v.ticket ?? null, recommendation: rec, labels: v.labels ?? [], answer: v.answer == null ? null : String(v.answer) };
  if (v.status !== 'answered') return { ...base, state: 'open' };
  const { eq } = detailCase(v);
  const answers = detailAnswers(v);
  const now = answers.at(-1) ?? null;
  const pick = answers.findLast((w) => w.pick)?.pick ?? null;
  const own = v.ticket ? { work: v.ticket, pick: rec, answer: null, at: v.asked_at ?? v.created_at ?? '', act: null } : null;
  const byWork = new Map(own ? [[own.work, own]] : []);
  const nothing = [];
  for (const a of detailActs().get(v.id) ?? []) {
    // a corrected record states no pick and no answer, so it carries nothing; its work still merges (and then
    // is what shipped)
    const bad = !!correctionOf(a);
    const r = { work: a.detail.work ?? null, pick: bad ? null : a.detail.pick, answer: bad ? null : a.detail.answer, at: a.created_at, act: a.id, why: a.detail.why ?? null, evidence: a.detail.evidence ?? null, seen: a.detail.landed ?? null, void: bad };
    if (r.work) byWork.set(r.work, r); else if (!bad) nothing.push(r);
  }
  // as: { work, sha, at } reads that work as closed done elsewhere with its record corrected (ticket
  // done-elsewhere's message on what the answer comes to after it)
  const works = [...byWork.values()].map((r) => {
    if (as && r.work === as.work) return { ...r, pick: null, answer: null, void: true, state: 'landed', at: as.at, sha: as.sha, landed: as.at };
    const s = detailWorkState(r.work);
    return { ...r, ...s, landed: s.at ?? null };
  });
  // a bare pick (no words or file beside it) is carried by any record of that option; anything more only by a
  // record made for it
  const bare = !!now?.pick && now.words === now.pick && !now.files.length;
  const carries = (r) => !!now && (r.answer === now.at || (bare && eq(r.pick, now.pick)));
  const merged = works.filter((r) => r.state === 'landed').sort((a, b) => a.landed - b.landed);
  const lastNothing = nothing.at(-1) ?? null;
  const last = (lastNothing ? merged.filter((r) => lastNothing.seen[r.work] !== r.sha) : merged).at(-1) ?? lastNothing;
  const going = works.filter((r) => r.state === 'pending' && carries(r)).at(-1) ?? null;
  const shipped = merged.at(-1) ?? null;
  const ownW = own ? works[0] : null;
  const state = last && carries(last) ? 'logged' : going ? 'pending' : ownW?.state === 'pending' ? 'apply-in-ticket' : 'follow-up';
  const parked = detailParked(v.ticket);
  return {
    ...base, answers, now, pick, works, shipped, last, state, parked, let_go: parked && ticketMode(tickets().get(v.ticket)) === 'let-go',
    building: ownW && ownW.state === 'pending' ? { work: ownW.work, pick: ownW.pick } : null,
    target: going?.work ?? null, act: (state === 'logged' ? last : going)?.act ?? null,
    // the question's own ticket, unmerged, already carries their answer (their bare pick of the recommendation):
    // nothing is the supervisor's to apply, so no finding (its implicit record is the only one with no act)
    carried: state === 'pending' && !going.act,
    nothing: state === 'logged' && !last.work ? { why: last.why, evidence: last.evidence } : null,
    why: state === 'follow-up' ? works.filter((r) => r.state === 'stopped' && carries(r)).at(-1)?.why ?? null : null,
  };
}
// What shipped, in words: a corrected record states no pick
export const detailShippedSaid = (s, n = 800) => (s.pick == null ? `${s.work} merged (its record was corrected)` : `${s.work} shipped "${String(s.pick).slice(0, n)}"`);
// What shipped, or else what the own ticket is being built with, in words: the record naming that work, never
// the recommendation or the owner's pick
export const detailStandsSaid = (x, n = 800) => (x.shipped ? detailShippedSaid(x.shipped, n) : x.building ? (x.building.pick == null ? `${x.building.work} is being built (its record was corrected)` : `${x.building.work} is being built with "${String(x.building.pick).slice(0, n)}"`) : `${x.ticket ?? 'the work'} didn't merge`);
// What the owner's dashboard needs of an outcome (null when withdrawn): their latest answer and pick, what
// shipped (the newest merged work and the pick its record states), what the own ticket is being built with,
// and where their answer stands.
export const detailCardOutcome = (x) => {
  if (!x) return null;
  const w = (r) => (r ? { name: r.work, pick: r.pick ?? null, state: r.state } : null);
  const fresh = x.now && x.now.via !== 'answer' ? x.now : null;
  return { pick: x.pick, picked: !!x.now?.pick, files: (x.answers ?? []).flatMap((a) => a.files).map((f) => ({ name: String(f.name ?? ''), path: String(f.path ?? ''), bytes: Number.isInteger(f.bytes) ? f.bytes : 0 })), state: x.state, carried: !!x.carried, act: x.act ?? null, target: x.target ?? null, why: x.why ?? null, shipped: w(x.shipped), building: x.building ? { name: x.building.work, pick: x.building.pick ?? null } : null, works: (x.works ?? []).filter((r) => r.act).map(w), nothing: x.nothing ?? null, fresh: fresh?.words ?? null, fresh_via: fresh?.via ?? null, fresh_from: fresh?.from ?? null, parked: !!x.parked, let_go: !!x.let_go };
};
// What detail <qid> offers next in an outcome, and why --no-change is refused there (else null): the one
// generator for detail's own view and for ticket done-elsewhere's refusal (the outcome after the close), so
// neither words its own advice and each offers exactly what a record would take.
export function detailNext(v, o) {
  const pickNow = o.pick ?? (detailShort(o.now?.words) || o.recommendation);
  // "nothing changed" only once every ticket named for the question has landed: none on its way, none stopped
  // in a way a ticket set can undo (superseded) unless its record was corrected (the supervisor disowned it).
  // One that lands later anyway is newer than the record (its landed snapshot), so the answer is owed again.
  const unsettled = o.works.filter((r) => r.state === 'pending' || (r.revivable && !r.void));
  // why --no-change is refused now, else null: detail offers it only when it would be taken. Each unsettled
  // ticket names its own way out: a ticket on its way merges, a record is corrected, and the question's own
  // ticket superseded with no record of yours (it carries the recommendation from the ask) has none but naming
  // the ticket that applies their answer.
  const noChangeWhy = unsettled.length
    ? `${v.id}: what ships isn't settled: ${unsettled.map((r) => (r.state === 'pending' ? (r.parked ? `${r.work} is on its way, but its goal is parked, so it may not merge while the goal stays parked` : `${r.work} is on its way (once it merges, run detail ${v.id} again)`) : `${r.work} was superseded, and a ticket set could bring it back${r.act ? ` with ${r.act} saying it carries "${r.pick}" (correct ${r.act} --retro --reason "…", then run detail ${v.id} again)` : ''}`)).join('; ')}. Nothing waits on it. Or name the ticket that applies their answer now (${o.state === 'apply-in-ticket' ? `--applied-in ${o.ticket} or ` : ''}--follow-up <ticket-id>)`
    // what shipped must be their pick: "nothing changed" never stands for an option they dropped
    : o.shipped && o.pick && (o.shipped.pick == null || !detailCase(v).eq(o.shipped.pick, o.pick)) ? `${v.id}: ${detailShippedSaid(o.shipped)}, and the owner's pick is "${o.pick}": name a ticket that applies it (--follow-up <ticket-id>)`
    : null;
  const cmd = (x) => `  detail ${v.id} ${x}`;
  const next = o.state === 'logged' ? ['Nothing owed.'] : o.state === 'pending' ? [o.carried ? `${o.target} already carries it: nothing to change.` : `${o.target} applies it, and the finding goes once it merges.`] : [
    `${o.why ? `${o.why}, so it won't apply it. ` : ''}Owed: tell the worker, then record the ticket that applies it (it carries "${pickNow}" unless you give --pick):`,
    ...(o.state === 'apply-in-ticket' ? [cmd(`--applied-in ${o.ticket}`)] : []), cmd('--follow-up <ticket-id>'),
    ...(noChangeWhy ? [] : [cmd('--no-change --reason "<why nothing needs to change>"')]),
  ];
  return { pickNow, noChangeWhy, next };
}
// detail <qid>: what the owner answered, what shipped, the work named and what each carries, and the
// commands. With one, a record: the ticket that applies their latest answer and the pick it carries
// (--pick, else their latest pick, else their words), or that nothing needs to change.
export function cmdDetail() {
  supervisorOnly('detail');
  const id = positional[0];
  const [fu, inT, evidence] = ['follow-up', 'applied-in', 'evidence'].map(flagStr);
  const given = ['no-change', 'follow-up', 'applied-in'].filter((f) => flags[f] !== undefined);
  if (!id || given.length > 1) die('usage: detail <qid> (shows what the owner answered and what shipped), then one of: --applied-in <ticket-id> | --follow-up <ticket-id>, each [--pick "<option>"] (the option that ticket carries; their latest pick by default) | --no-change --reason "<why nothing needs to change, in plain words>" [--evidence <ticket-id>]');
  if (flags.chore !== undefined) die('detail names a ticket: --applied-in <ticket-id> or --follow-up <ticket-id> (a chore carries no answer; add a small ticket for it)');
  const how = given[0] ?? null;
  for (const f of ['reason', 'evidence']) if (flags[f] !== undefined && how !== 'no-change') die(`--${f} goes with --no-change`);
  if (flags.pick !== undefined && !['follow-up', 'applied-in'].includes(how)) die('--pick goes with --applied-in or --follow-up: the option the ticket you name carries');
  const v = questions().find((x) => x.id === id);
  if (!v) die(`no question ${id}`);
  if (!v.detail) die(`${id} is not a detail question (ask --detail); carry out its answer as usual`);
  if (v.status === 'withdrawn') die(`${id} was withdrawn: nothing to log`);
  const o = detailOutcomes().find((x) => x.id === id);
  if (o.state === 'open') die(`${id} is still open: nothing waits on it, and the work ships with "${o.recommendation}"; log it once the owner answers`);
  const { pickNow, noChangeWhy, next } = detailNext(v, o);
  const said = (w) => `"${detailQuote(w.words, DETAIL_QUOTE_BYTES, `log --id ${id} --json`)}"${w.pick ? ` (their pick "${w.pick}")` : ''}${w.from ? ` (from ${w.from === 'chat' ? 'chat' : 'a thread'})` : ''}${w.files.length ? ` with ${plural(w.files.length, 'file')} (log --id ${id} --json lists them: read them too)` : ''}`;
  // what work named for their answer carries unless --pick says: their latest pick, else their words
  // why a record naming this ticket is refused now, else null: detail says "record it again" only where one
  // would be taken
  const recordWhy = (name, flag) => {
    if (o.state === 'logged') return `${id}: nothing is owed (${o.act ?? 'its work shipped their answer'})`;
    const s = detailWorkState(name);
    if (s.state === 'landed') return `${flag}: ${name} has already merged, so it can't carry this answer; add a small ticket for it`;
    if (s.state === 'stopped') return `${flag}: ${s.why}, so it can't carry the answer; name another ticket`;
    if (s.parked && name !== o.ticket) return `${flag}: ${name} is on a parked goal, so it may never carry the answer; name another ticket`;
    return null;
  };
  if (!how) {
    return out([
      `${id}  [${o.state}]  ${detailStandsSaid(o)}`,
      `  the owner's answer now: ${said(o.now)}`,
      ...o.answers.slice(0, -1).slice(-3).map((w) => `  before that: ${said(w)}`),
      ...o.works.filter((r) => r.act).map((r) => `  ${r.work} ${r.void ? `carries nothing (${r.act} was corrected${recordWhy(r.work, '') ? '' : '; record it again'})` : `carries "${r.pick}"`}: ${r.state === 'landed' ? 'merged' : r.state === 'pending' ? `on its way${r.parked ? ' (its goal is parked)' : ''}` : r.why}`),
      ...(o.nothing ? [`  nothing changed: ${o.nothing.why}`] : []),
      ...next,
    ].join('\n'));
  }
  const write = (what, detail) => out(appendLog({ type: 'act', class: 'carry-answer', what, refs: [...new Set([id, o.ticket, detail.work].filter(Boolean))], reversible: true, detail: { q: id, answer: o.now.at, ...detail } }, 'supervisor').id);
  if (o.state === 'logged') die(`${id}: nothing is owed (${o.act ?? 'its work shipped their answer'})`);
  if (how === 'no-change') {
    const why = (flags['no-change'] === true ? flagStr('reason') ?? '' : '').replace(/\s+/g, ' ').trim();
    if (!why || Buffer.byteLength(JSON.stringify(why)) - 2 > DETAIL_READ_BYTES) die(`--no-change --reason "<plain words>": say why nothing needs to change, in at most ${DETAIL_READ_BYTES} bytes; the owner reads it`);
    if (flags.evidence !== undefined && !tickets().has(evidence)) die(`--evidence ${evidence ?? ''}: name a ticket; the owner's card links it`);
    if (noChangeWhy) die(noChangeWhy);
    // what had landed, each at its commit: work that lands after, or at another commit, is newer than this record
    const landed = Object.fromEntries(o.works.filter((r) => r.state === 'landed').map((r) => [r.work, r.sha]));
    return write(`the owner answered detail question ${id} ${said(o.now)}; nothing changed: "${why}"`, { work: null, pick: pickNow, why, ...(evidence ? { evidence } : {}), landed });
  }
  const name = fu ?? inT;
  const flag = `--${how} ${name ?? ''}`.trim();
  if (!name) die(`${flag}: name the ticket`);
  if (how === 'applied-in' && inT !== o.ticket) die(`${flag}: ${id} is about ${o.ticket ?? 'no ticket'}; work elsewhere is --follow-up`);
  if (fu && fu === o.ticket) die(`${flag} is the ticket ${id} is about: that is --applied-in ${fu}`);
  { const why = recordWhy(name, flag); if (why) die(why); }
  const pick = flags.pick !== undefined ? detailTyped(v, flagStr('pick')) : pickNow;
  if (!pick) die(`--pick ${JSON.stringify(flagStr('pick') ?? '')} is not one of ${id}'s options (${[o.recommendation, ...o.labels].filter(Boolean).join(', ')})`);
  // a ticket begun before the answer builds what it was told: its worker hears the answer first, from the
  // supervisor's own send after the answer (a message the kit wrote by itself, a park ruling, or one from any
  // other session tells nothing)
  const begun = String(tickets().get(name)?.created_at ?? '') <= o.now.at;
  if (begun && !logObjects('message').some((m) => m.to === name && writerClass(m.created_by) === 'supervisor' && !m.kit && String(m.created_at ?? '') > o.now.at)) die(`${flag}: ${name} was added before this answer, and naming it doesn't change what it builds: tell its worker the owner's answer first (send ${name} "…"), then name it`);
  write(`the owner answered detail question ${id} ${said(o.now)}: ${name} carries "${detailQuote(pick, DETAIL_QUOTE_BYTES, id)}"`, { work: name, pick });
}
// What metrics finds on answered detail questions: their answer is owed (medium) until the newest record
// that landed carries it, low while named work that carries it is on its way. add: metrics' own add.
export function detailFindings(add) {
  const cut = (x, n) => String(x ?? '').slice(0, n);
  for (const x of detailOutcomes()) {
    // a let-go goal's answer has nothing left to carry; a parked one waits on its goal, so it is low
    // their pick is what the own ticket is built with: nothing to apply, nothing to find
    if (x.state === 'open' || x.state === 'logged' || x.carried || x.let_go) continue;
    const said = `detail question ${x.id}: ${detailStandsSaid(x, 60)}; the owner's answer now is "${cut(x.now?.words, 160)}"`;
    if (x.state === 'pending') add('low', 'detail-follow-up', x.id, `${said}; ${x.target} carries it and hasn't merged`, `see ${x.target} through to merge; the finding goes once it merges`, { key: `pending:${x.target}:${x.now?.at}`, observe_once: true });
    else if (x.parked) add('low', 'detail-follow-up', x.id, `${said}; its goal is parked, so nothing carries it yet`, `once the goal is unparked, run detail ${x.id}`, { key: `parked:${x.now?.at}`, observe_once: true });
    else add('medium', 'detail-follow-up', x.id, `${said}; ${x.why ? `${x.why}: nothing applies it` : 'no work that carries it has merged'}`, `run detail ${x.id}: it shows the answer, what shipped and the commands to record it`);
  }
}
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
