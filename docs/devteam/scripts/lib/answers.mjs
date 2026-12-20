/* imports start */
import fs from 'node:fs';
import { GOAL_MET_CHECK_CHOICES } from './goals.mjs';
import { GOAL_MET_CHOICES } from './goals.mjs';
import { LINE_MAX } from './log.mjs';
import { OUTCOME_MAX } from './threads.mjs';
import { OWNER_ACTION_CHOICES } from './log-sync.mjs';
import { OWNER_ACTS } from './links.mjs';
import { OWNER_WORDS_MAX } from './log-sync.mjs';
import { SCHEMA } from './state.mjs';
import { STUCK_CLASS } from './move-findings.mjs';
import { TURN_ID } from './threads.mjs';
import { UNSAFE_TEXT } from './links.mjs';
import { UNSAFE_TEXT_ALL } from './links.mjs';
import { acceptReviewResult } from './canvas-command.mjs';
import { ackFromAnswer } from './acks.mjs';
import { acksList } from './acks.mjs';
import { appendLog } from './log-sync.mjs';
import { appendWords } from './log-sync.mjs';
import { artifactLinksMoved } from './log-sync.mjs';
import { byTime } from './log-sync.mjs';
import { capBytes } from './threads.mjs';
import { checkLine } from './log.mjs';
import { citing } from './questions.mjs';
import { defaultGap } from './questions.mjs';
import { die } from './base.mjs';
import { dropLogCache } from './log-sync.mjs';
import { droppedPaths } from './sessions.mjs';
import { droppedWords } from './sessions.mjs';
import { filesFlag } from './hub/operator.mjs';
import { flagNum } from './state.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { goalMetApply } from './goals.mjs';
import { goalMetPlan } from './goals.mjs';
import { grantTurnWhy } from './dashboard/data.mjs';
import { grantWordsWhy } from './dashboard/data.mjs';
import { hashHolds } from './log-sync.mjs';
import { idsFlag } from './decide.mjs';
import { inInbox } from './decide.mjs';
import { inboxRanks } from './questions.mjs';
import { isObj } from './canvas-command.mjs';
import { ladder } from './links.mjs';
import { lineFits } from './log-sync.mjs';
import { logFileFor } from './log.mjs';
import { logGet } from './log-sync.mjs';
import { logLineFor } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { logWriter } from './log.mjs';
import { markThreadWorking } from './threads.mjs';
import { markedRead } from './log-sync.mjs';
import { nameThere } from './log-sync.mjs';
import { namingOf } from './threads.mjs';
import { notAnswerMark } from './log-sync.mjs';
import { nowIso } from './base.mjs';
import { nudgeSupervisor } from './sessions.mjs';
import { openQuestion } from './decide.mjs';
import { out } from './base.mjs';
import { ownerAnswerOf } from './log-sync.mjs';
import { ownerChannel } from './log.mjs';
import { ownerTurnProofProblem } from './sessions.mjs';
import { ownerWriter } from './log.mjs';
import { ownerWroteSince } from './log-sync.mjs';
import { pendingDefaultWhy } from './log-sync.mjs';
import { pendingOwnerWords } from './log-sync.mjs';
import { pendingTurns } from './log-sync.mjs';
import { pendingWhere } from './log-sync.mjs';
import { pickedLabel } from './decide.mjs';
import { planFeature } from './log.mjs';
import { plannerQuestionMoved } from './log-sync.mjs';
import { plannerSeen } from './log-sync.mjs';
import { plannerWaitFrom } from './log-sync.mjs';
import { plannerWaitOf } from './log-sync.mjs';
import { plural } from './questions.mjs';
import { positional } from './state.mjs';
import { proofBody } from './hub/operator.mjs';
import { questionAbout } from './questions.mjs';
import { questionView } from './log-sync.mjs';
import { questions } from './log-sync.mjs';
import { ratingFlags } from './decide.mjs';
import { ratingWarnings } from './decide.mjs';
import { readLog } from './log-sync.mjs';
import { recurringRegistry } from './state.mjs';
import { redactClaimLinks } from './log-sync.mjs';
import { remediationDenied } from './remediation.mjs';
import { remediationDeniedWords } from './remediation.mjs';
import { rest } from './state.mjs';
import { reviewDraftFile } from './lens.mjs';
import { sameAnswer } from './questions.mjs';
import { sawOpen } from './log-sync.mjs';
import { seenPlaces } from './log-sync.mjs';
import { sessionLive } from './responder.mjs';
import { settleChecks } from './decide.mjs';
import { spentOn } from './log-sync.mjs';
import { subjectIds } from './threads.mjs';
import { supervisorOnly } from './log.mjs';
import { supervisorWayOut } from './log.mjs';
import { threadQuestion } from './threads.mjs';
import { threadTitle } from './threads.mjs';
import { threadViews } from './threads.mjs';
import { threadsNeedGateway } from './hub/operator.mjs';
import { turnAt } from './log-sync.mjs';
import { turnPos } from './log-sync.mjs';
import { turnUses } from './threads.mjs';
import { uncapped } from './threads.mjs';
import { warn } from './base.mjs';
import { wordsLines } from './log-sync.mjs';
import { wordsStdin } from './base.mjs';
import { wordsTooLong } from './log-sync.mjs';
import { writerClass } from './log.mjs';
/* imports end */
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
    : ['decision', 'act', 'question'].includes(l.type) && isObj(l.corrected) && l.corrected.turn === uid ? [{ id: l.id, at: l.at, kind: 'correction', span: Array.isArray(l.corrected.said_at) ? l.corrected.said_at : null, line: l }]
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
  if (process.env.DEVTEAM_ROLE !== 'supervisor' || logWriter() !== 'supervisor') die(`${what} --from-chat: the supervisor records what the owner said in its session; in your own terminal, answer directly${supervisorWayOut()}`);
  if (!flagStr('said')?.trim()) die(`${what} --from-chat needs --said "<the owner's words, verbatim>"`);
  // kit-74: words a computer posted in a thread lately are never the owner's word from chat
  { const g = grantWordsWhy(`${what} --from-chat`, flagStr('said')); if (g) die(g); }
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
    // round 24 (AT F2): a question's new answer from the turn (a detail question answered again) is the owner's
    // answer to it, one decision as its first answer is
    else if (l.type === 'question' && l.op === 'set' && isObj(l.corrected) && l.corrected.turn === uid) found.set(l.id, l);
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
  // kit-1611: a proof kept with the words cut out is checked on the bytes rebuilt from this turn's own words
  const body = keptProofBody(pr, u.text);
  if (body === null) return "its signed body can't be read";
  const w = ownerTurnProofProblem({ ...pr, body }, Date.parse(u.created_at));
  if (w) return w;
  const b = proofBody({ body });
  if (!b) return "its signed body can't be read";
  const files = Array.isArray(b.files) ? b.files : [];
  const words = typeof b.text === 'string' && b.text.trim() ? b.text.trim() : `${plural(files.length, 'file')} dropped`;
  if (words !== u.text) return "the gateway signed other words than this turn's";
  const fl = (v) => JSON.stringify((Array.isArray(v) ? v : []).map((f) => [f?.name, f?.bytes]));
  if (fl(files) !== fl(u.files)) return "the gateway signed other files than this turn's";
  if (typeof b.id === 'string') {
    if (b.id !== u.thread) return 'the gateway signed it for another thread';
    // IT-2: and the spot it pointed at, if any
    if (JSON.stringify(uncapped(b.spot) ?? null) !== JSON.stringify(u.spot ?? null)) return "the gateway signed another spot than this turn's";
  } else {
    const t = objects.get(u.thread);
    const first = [...objects.values()].filter((o) => o.type === 'turn' && o.thread === u.thread).sort(byTime)[0];
    if (!t || first?.id !== u.id) return "it was signed to start a thread, and this turn isn't that thread's first";
    if (threadTitle(uncapped(typeof b.title === 'string' ? b.title : '').trim()) !== t.title) return "the gateway signed another title than this thread's";
    // kit-761: the subject it was started on, before any move to what a reply made (the first move's subject_was)
    const born = (Array.isArray(t.updates) ? t.updates : []).find((x) => typeof x.made_in === 'string' && isObj(x.subject) && 'subject_was' in x);
    if (JSON.stringify(uncapped(b.subject) ?? null) !== JSON.stringify((born ? born.subject_was : t.subject) ?? null)) return "the gateway signed another subject than this thread's";
  }
  const twin = [...objects.values()].find((o) => ['turn', 'thread'].includes(o.type) && o.proof?.nonce === pr.nonce && o.id !== u.id && !(o.type === 'thread' && o.id === u.thread));
  if (twin) return `its signature is ${twin.id}'s too`;
  return null;
}
// kit-1611: the signed body (base64) of an owner's kept thread proof: as kept (body), or rebuilt from a press kept
// with its words cut out (press, its text { lead, trail }: the whitespace the line's words were trimmed of) and
// the line's own words, which the turn line holds once. null when the press can't be read.
export function keptProofBody(pr, words) {
  if (typeof pr?.body === 'string') return pr.body;
  const p = pr?.press;
  if (!isObj(p) || !isObj(p.text) || typeof words !== 'string' || Object.keys(p.text).some((k) => !['lead', 'trail'].includes(k))) return null;
  const { lead = '', trail = '' } = p.text;
  if (typeof lead !== 'string' || typeof trail !== 'string' || /\S/.test(lead + trail)) return null;
  // kit-1652: a box capability anywhere in the press but its words (at any depth, or as a field's name) is never
  // kept there in plain text: keptProof then keeps the body whole, in base64. Every key and string value is read raw
  // too (final-1 F1): JSON doubles a backslash, so an escaped link can match raw and not in the JSON text
  let raw = false;
  const rest = JSON.stringify({ ...p, text: '' }, (k, v) => {
    if (uncapped(k) !== k || (typeof v === 'string' && uncapped(v) !== v)) raw = true;
    return v;
  });
  if (raw || uncapped(rest) !== rest) return null;
  return Buffer.from(JSON.stringify({ ...p, text: lead + words + trail })).toString('base64');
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
  // kit-74: a turn a computer posted without owner:act is never the owner's answer or decision
  { const g = grantTurnWhy(u, uid); if (g) die(g); }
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
  // round 11: a thread on a detail question itself (its card's "Start a thread") is said to it, so its turn
  // may be recorded there
  if (free && !v.thread && !questionNamed(readLog().objects, u.thread, v.id, u.created_at) && !(v.detail && logGet(u.thread)?.subject?.ref === `question:${v.id}`)) die(`--from-turn ${uid}: ${v.id} was asked in the Inbox, and no reply of yours in ${u.thread} named it before that turn; reply there first, quoting it, with --refs question:${v.id}, and record the owner's answer to that`);
  if (!free && rebind === null && !v.thread && !questionBound(readLog().objects, u.thread, v.id, u.created_at, u) && !(v.detail && logGet(u.thread)?.subject?.ref === `question:${v.id}`)) die(`--from-turn ${uid}: ${v.id} was asked in the Inbox, and no reply of yours in ${u.thread} named it before that turn; reply there first, quoting it, with --refs question:${v.id}, and record the owner's answer to that`);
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
    if (v.detail) die(`${id} is a detail question: run detail ${id}, and record the work that carries their answer there (--pick "<option>" says which option it carries)`);
    if (v.status !== 'answered') die(`${id} is not answered by the owner (${v.status}): a reading reads the owner's own words, never silence or a default`);
    if (v.in_words === null) die(`${id}'s answer carries no pick of its own (an older line, or one from the terminal, chat or a thread): its leading label is the answer; nothing to read`);
    if (!v.in_words) die(`${id} was answered with a pick ("${v.choice}"): that is the owner's choice; nothing to read`);
    if (v.reading) die(`${id} is already read as "${v.reading.choice}" (${v.reading.act}): a misreading is corrected (correct ${v.reading.act}), never read over`);
    const picked = pickedLabel(v, label, '--read');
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
  // round 11 (U1): an answered detail question takes the owner's new answer, act or no act
  { const q0 = logGet(id ?? ''); const v0 = q0?.type === 'question' ? questionView(q0) : null; if (v0?.detail && v0.status === 'answered') return detailReanswer(v0, { by, fromChat, fromTurn, files, typed: restWords.join(' ').trim(), picks }); }
  const v = openQuestion(id, ['open', 'defaulted']);
  // a job change takes only the owner's own Yes: never words the supervisor records from chat, and
  // from a turn only when the owner's words there start with it (final-11b F1)
  // an --acks question takes only the owner's own answer: their pick on the card, or their own terminal
  // (ownerSaysYes). From chat or a thread the supervisor would type the Yes over the owner's words.
  if ((fromChat || fromTurn) && acksList(v.acks).length) die(`${id} asks the owner to set ${acksList(v.acks).map((a) => `${a.kind} ${a.subject}`).join(', ')} aside: only their own answer does, never one recorded from ${fromChat ? 'chat' : 'a thread'}; the owner answers it in the card (or answer ${id} --choice Yes|No in their own terminal)`);
  if (fromChat && v.class === 'recurring-edit') die(`${id} is a recurring-edit question: only the owner's own Yes approves a job change, never words recorded from chat; the owner answers it in the card, or says Yes in its thread (answer --from-turn)`);
  // and only a whole owner turn newer than the question: a clause (--said) may sit in a No, or in a
  // turn written before the question about something else (final-12b F1)
  if (fromTurn && v.class === 'recurring-edit' && flags.said !== undefined) die(`${id} is a recurring-edit question: only a whole owner turn newer than the question approves a job change, never a clause of one (--said); the owner says Yes in its thread, then answer ${id} "Yes" --from-turn <that turn>`);
  // An owner-action's card posts the label it offers as the choice (kit-1694): Done or Can't right now, in either
  // spelling, whether or not the question listed them (one asked without --choices lists none). It is the
  // label exactly as sent, never words: compared with OWNER_ACTION_CHOICES by equality. A secrets question's
  // card offers only Can't right now (posting is its Done), so only that is taken there.
  const oaChoice = picks && v.kind === 'owner-action' ? (() => {
    const c = OWNER_ACTION_CHOICES.find((x) => x.labels.includes(flagStr('choice')));
    return c && (!(v.secrets ?? []).length || c.outcome === 'defer') ? { label: flagStr('choice'), outcome: c.outcome } : null;
  })() : null;
  if (pickFlag) {
    const own = v.kind === 'review' ? 'a review' : v.kind === 'goal-approval' ? 'a goal approval' : (v.secrets ?? []).length && !oaChoice ? 'a secrets question' : null;
    if (own) die(`answer --${pickFlag}: ${id} is ${own}, answered its own way, not by a pick or words alone`);
  }
  const picked = oaChoice ? oaChoice.label : picks ? pickedLabel(v, flagStr('choice')) : undefined;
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
  // an --acks question: the owner's Yes sets each finding it names aside (ackFromAnswer). The answer stands
  // whatever happens here, so a failure is a warning.
  let ackNote = null;
  if (acksList(v.acks).length) try { ackNote = ackFromAnswer(id, by); } catch (e) { warn(`${id} is answered, but its finding wasn't set aside (${e.message}); the owner can still run ack --owner`); }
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
// Round 11 (U1): the owner's new answer to an answered detail question (the card's answer box, their
// terminal, or their words the supervisor records from a thread turn or chat), at any time, act or no
// act: recorded as a correction of the question (corrected: reason their words, choice their pick,
// said/said_at/turn as an act's correction from their words), with any files beside it. The first
// answer stays as it was; it is one more answer, owed until an act names
// it (detailOutcome). A detail question approves nothing, so nothing else changes with it.
export function detailReanswer(v, { by, fromChat, fromTurn, files, typed, picks }) {
  for (const f of ['autonomy', 'rule', 'rule-scope', 'review-result', 'decline']) if (flags[f] !== undefined) die(`${v.id} is an answered detail question: a new answer is the owner's words or pick, without --${f}`);
  if (flagStr('seen') && flagStr('seen') !== v.hash) die(`${v.id} changed since you saw it; reload and read it again before you answer`);
  const picked = picks ? pickedLabel(v, flagStr('choice')) : null;
  let corrected;
  let channel = null;
  if (fromTurn) {
    const uid = flagStr('from-turn');
    if (!TURN_ID.test(uid ?? '')) die("answer --from-turn <u-id>: the owner's turn whose words answer it");
    const u = logGet(uid);
    if (u?.type !== 'turn') die(`--from-turn ${uid}: no such turn`);
    if (u.created_by !== 'owner') die(`--from-turn ${uid}: that turn is the ${u.created_by}'s; only the owner's words answer a question`);
    // kit-74: nor a computer's, without owner:act
    { const g = grantTurnWhy(u, uid); if (g) die(g); }
    // said to this question: in its own thread, a thread on it (the card's "Start a thread"), or a
    // thread where the supervisor named it before the turn
    const ref = logGet(u.thread)?.subject?.ref ?? null;
    // round 24 (AT F2): the turn rules every answer from a turn keeps (fix 19): a turn the owner sent with another
    // open question's answering chip is kept for that answer; one written to another question answers this one only
    // once that one is free; and one turn is the source of one decision at most
    { const kept = reservedFor(u); if (kept && kept !== v.id) die(`--from-turn ${uid}: ${reservedWords(u, kept, `a new answer to ${v.id}`)}`); }
    if (boundElsewhere(u, v.id) && !(boundTo(u) && !reservedFor(u))) die(boundElsewhereWhy(u, v.id));
    { const one = turnDecisionWhy(u, v.id); if (one) die(`--from-turn ${uid}: ${one}`); }
    if (!(v.thread && u.thread === v.thread) && ref !== `question:${v.id}` && !questionNamed(readLog().objects, u.thread, v.id, u.created_at)) die(`--from-turn ${uid}: that thread is about ${ref ?? 'nothing in particular'}, and no reply of yours there named ${v.id} before the turn; reply there first, with --refs question:${v.id}, and record the owner's answer to that`);
    const c = flags.said !== undefined ? turnClause(u.text, flagStr('said'), clauseAt()) : { said: String(u.text), said_at: [0, String(u.text).length] };
    if (c.why) die(`--said: ${c.why}`);
    const clash = turnBindings(readLog().lines, uid).find((b) => spansOverlap(b.span, c.said_at));
    if (clash) die(`--from-turn ${uid}: those words already ${clash.kind === 'answer' ? 'settled' : 'corrected'} ${clash.id}; one span settles one thing`);
    corrected = { reason: c.said, said: c.said, said_at: c.said_at, turn: uid };
    channel = 'thread';
  } else if (fromChat) {
    const said = flagStr('said').trim();
    corrected = { reason: said, said };
    channel = 'chat';
  } else {
    const words = typed || (files?.length && !picked ? `${plural(files.length, 'file')} dropped` : '');
    if (!words && !picked) die(`answer ${v.id} "<your answer now>": give the words, or --choice "<label>"`);
    corrected = { reason: (words || picked).replace(/\s+/g, ' ').trim(), ...(picked ? { choice: picked } : {}) };
  }
  const line = { type: 'question', op: 'set', id: v.id, ...(channel ? { channel } : {}), corrected, files };
  if (!lineFits(line, by)) die(`${v.id}: that new answer is too long to keep on one line with what sits beside it; nothing was saved. Shorten it${files?.length ? ', or attach fewer files' : ''}`);
  appendLog(line, by);
  if (!fromChat && !fromTurn) nudgeSupervisor(`[devteam answer ${v.id} again from owner] their answer now: "${String(corrected.reason).slice(0, 200)}"; read it with: devteam.mjs detail ${v.id}${droppedWords(files)}`, droppedPaths(files));
  out(`answered ${v.id} again${fromChat ? ' (from chat; listed on the dashboard for the owner to check)' : fromTurn ? ` (from ${corrected.turn}; listed on the dashboard for the owner to check)` : ''}: their answer now, read in place of the first (detail ${v.id})`);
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
  if (openQuestion(id).class === STUCK_CLASS) die(`${id} is an older kit's stuck-work question: the kit withdraws it itself on the next metrics run; move that work instead`);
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
  // a detail question settles nothing: the owner's answer to it lands in its work, never another's (PR #961 H3)
  if (v.detail && idsFlag('settles').length) die(`--settles: ${id} is a detail question, which settles nothing (its answer only says what a detail of ${v.ticket ?? 'its work'} should be); ask the other question on its own`);
  const r = ratingFlags();
  // a detail question stays stake 1, urgency 1: its card says it blocks nothing (round 7, N)
  if (v.detail) for (const k of ['stake', 'urgency']) if (r[k] !== undefined && r[k] !== 1) die(`--${k} ${r[k]}: ${id} is a detail question, which is ${k} 1 (it blocks nothing, and its card says so); ask a question that does without --detail`);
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
  const rank = inboxRanks(questions().filter(inInbox)).get(id);
  out(`rated ${id}${rank ? `: ${rank.position} of ${rank.of} in the Inbox, score ${rank.score}${rank.reason ? ` (${rank.reason})` : ''}` : ''}`);
}

