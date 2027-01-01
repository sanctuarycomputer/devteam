/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LINK_ID } from './links.mjs';
import { MERGE_HOLD_CAP_MS } from './settings.mjs';
import { OWNER_ACTS } from './links.mjs';
import { QUESTION_RATING } from './log-sync.mjs';
import { RANK } from './state.mjs';
import { SCHEMA } from './state.mjs';
import { SET_ASIDE_KINDS } from './lineage.mjs';
import { TREE_ID } from './links.mjs';
import { TYPES } from './state.mjs';
import { argv } from './state.mjs';
import { asList } from './state.mjs';
import { askableValue } from './settings.mjs';
import { canonical } from './settings.mjs';
import { command } from './state.mjs';
import { commonDir } from './state.mjs';
import { detailShapeProblem } from './decide.mjs';
import { die } from './base.mjs';
import { firstLine } from './reviews.mjs';
import { goalChangeProblem } from './log-sync.mjs';
import { goalOrderProblem } from './log-sync.mjs';
import { hashHolds } from './log-sync.mjs';
import { holdLine } from './panes.mjs';
import { hours } from './base.mjs';
import { inResponderWorktree } from './responder.mjs';
import { isObj } from './canvas-command.mjs';
import { loadSettings } from './settings.mjs';
import { mainRoot } from './state.mjs';
import { noteSupervisorSelf } from './recover.mjs';
import { nowIso } from './base.mjs';
import { out } from './base.mjs';
import { outsideRowProblems } from './self-model.mjs';
import { ownerScoped } from './observe.mjs';
import { plannerSeen } from './log-sync.mjs';
import { projectDir } from './state.mjs';
import { questionHash } from './log-sync.mjs';
import { readLog } from './log-sync.mjs';
import { readText } from './base.mjs';
import { realPath } from './state.mjs';
import { repoRoot } from './state.mjs';
import { resolveCommit } from './log-sync.mjs';
import { runDir } from './state.mjs';
import { sessionPathProblem } from './answers.mjs';
import { sh } from './base.mjs';
import { shWord } from './log-sync.mjs';
import { spawnSync } from 'node:child_process';
import { subjectKey } from './threads.mjs';
import { takeOuter } from './engine/guard.mjs';
import { threadLineProblems } from './threads.mjs';
import { tmuxAsync } from './previews.mjs';
import { upkeepGoal } from './log-sync.mjs';
import { wordsPartsOf } from './log-sync.mjs';
import { wordsSet } from './log-sync.mjs';
import { wordsWhole } from './log-sync.mjs';
/* imports end */
export const ENVELOPE = ['v', 'id', 'type', 'op', 'at', 'by', 'channel'];
export const LINE_MAX = 4096;
// The most knowledge ids a decision (--on) or a start (the lessons its prompt carried) records, so its
// line stays under LINE_MAX.
export const KNOWLEDGE_IDS_MAX = 60;
// A JSON Schema checker for the subset the log schema uses. Returns a list of problems.
export function schemaErrors(schema, value, where) {
  const errs = [];
  const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
  if (schema.const !== undefined && value !== schema.const) errs.push(`${where} must be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) errs.push(`${where} must be one of ${schema.enum.join(', ')}`);
  if (schema.type) {
    const want = asList(schema.type);
    const got = typeOf(value);
    if (!want.includes(got) && !(got === 'integer' && want.includes('number'))) errs.push(`${where} must be ${want.join(' or ')}`);
  }
  if (typeof value === 'string') {
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errs.push(`${where} ${JSON.stringify(value.slice(0, 40))} does not match ${schema.pattern}`);
    if (schema.minLength !== undefined && value.length < schema.minLength) errs.push(`${where} must be at least ${schema.minLength} characters`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errs.push(`${where} must be at most ${schema.maxLength} characters`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errs.push(`${where} must be at least ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errs.push(`${where} must be at most ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errs.push(`${where} needs at least ${schema.minItems} item(s)`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errs.push(`${where} has more than ${schema.maxItems} items`);
    if (schema.items) value.forEach((v, i) => errs.push(...schemaErrors(schema.items, v, `${where}[${i}]`)));
    if (schema.uniqueItems && new Set(value.map((v) => canonical(v))).size !== value.length) errs.push(`${where} names an item more than once`);
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const k of schema.required ?? []) if (!(k in value)) errs.push(`${where}.${k} is required`);
    for (const [k, v] of Object.entries(value)) {
      const sub = schema.properties?.[k];
      if (sub) errs.push(...schemaErrors(sub, v, `${where}.${k}`));
      else if (schema.additionalProperties === false) errs.push(`${where}.${k} is not a field here`);
    }
  }
  return errs;
}

// The writer a log file belongs to, from its name alone: owner-<yyyy-mm>, supervisor-<yyyy-mm>,
// plan-<feature> (a planner's graph, landed by its plan PR), plan-<feature>-<yyyy-mm> (the same
// planner's messages and observations, live), or a ticket id. Anything else counts for nothing.
export const MONTHLY = /^(owner|supervisor|plan-[a-z0-9]+(?:-[a-z0-9]+)*?)-\d{4}-\d{2}$/;
// responder.jsonl is the responder's (responder-1): it falls to the last rule, and no ticket id can be
// "responder", since a keyed ticket id carries a -NN- number.
// outside/<writer>.jsonl is an outside writer's (outside@1), which has a file nowhere else.
export function writerOfFile(name) {
  const base = name.replace(/\.jsonl$/, '');
  if (base.startsWith('outside/')) return OUTSIDE_WRITER.test(base.slice(8)) ? base.slice(8) : null;
  if (OUTSIDE_WRITER.test(base)) return null;
  const m = MONTHLY.exec(base);
  if (m) return m[1];
  if (/^(owner|supervisor)(-|$)/.test(base)) return null;
  return /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(base) ? base : null;
}
// IT-1 (interactive threads): an owner thread's own agent session writes as session-<thread id>, a
// class of its own with a ticket's rank (x-authority): it replies in its own thread only.
export const SESSION_WRITER = /^session-(t-\d{8}-\d{9}-[a-z0-9]+(?:-[a-z0-9]+)*)$/;
export const sessionThreadOf = (by) => SESSION_WRITER.exec(String(by ?? ''))?.[1] ?? null;
// outside@1 (kit-1416): the writer of one outside system's observations in one month,
// outside-<system>-m<yyyymm>, then -2, -3 as its file fills. The system ([1]) is 1 to 4 slug segments, at
// most 40 characters, none an m and six digits, and none two or more digits alone, so no ticket id
// (<key>-<nn>-<slug>) is ever one: outside-12-fix and outside-12-m202612 are tickets.
export const OUTSIDE_WRITER = /^outside-(?=[a-z0-9-]{1,40}-m\d{6}(?:-\d+)?$)((?!(?:m\d{6}|\d{2,})-)[a-z0-9]+(?:-(?!(?:m\d{6}|\d{2,})-)[a-z0-9]+){0,3})-m\d{4}(?:0[1-9]|1[0-2])(?:-(?:[2-9]|[1-9]\d{1,2}))?$/;
export const writerClass = (by) => (by === 'owner' || by === 'supervisor' || by === 'responder' ? by : SESSION_WRITER.test(by) ? 'session' : OUTSIDE_WRITER.test(by) ? 'outside' : /^plan-[a-z0-9-]+$/.test(by) ? 'planner' : 'ticket');
export const planFeature = (by) => (writerClass(by) === 'planner' ? by.slice('plan-'.length) : null);

// planner-asks-1: the only fields a planner's question line may carry, what ask writes for it. Every
// other one is the supervisor's to ask with or set later (a class, an owner's words, a thread), or the
// owner's answer (autonomy, a standing rule), which an owner's plain answer would otherwise put in force.
export const PLANNER_QUESTION_FIELDS = ['kind', 'ticket', 're', 'new_because', 'follows', 'question', 'context', 'goal', 'options', 'choices', 'links', 'recommendation', 'confidence', 'default', 'deadline', 'blocks', 'stake', 'urgency', 'evidence', 'note', 'from', 'why_asked'];
// planner-asks-1: what a planner's question may point at without the log's other records: its links
// are paths in the repo at main, its own plan branch or a ticket branch (no outside URL on the owner's
// card), never another plan's branch; what it blocks is shaped as a ticket id, never a writer, a
// goal, a question or a branch. Whose ticket it is, the fold judges (plannerQuestionScope).
// A link's branch is plan/<feature> or ticket/<id> as written (or under refs/heads/); any other
// spelling of a plan or ticket branch (origin/plan/x, refs/remotes/…, heads/…) is refused rather
// than read. Returns why, or null; the ticket's feature is checked where the log is at hand.
export function plannerLinkRef(ref, f) {
  const r = String(ref ?? '').replace(/^refs\/heads\//, '');
  const m = /^(plan|ticket)\/([^/]+)$/.exec(r);
  if (m) return m[1] === 'plan' && m[2] !== f ? `a link at ${r}, another plan's branch` : null;
  if (/(^|\/)(plan|ticket)\//.test(r) || /^(refs|heads|remotes)\//.test(r)) return `a link at ${r}: a plan or ticket branch is linked as plan/<feature> or ticket/<id>`;
  return null;
}
export function plannerWorkRefs(o, f) {
  for (const l of Array.isArray(o.links) ? o.links : []) {
    if (!isObj(l)) continue;
    if (l.url !== undefined) return `a link to ${l.url}: a planner links paths in the repo, artifacts and previews, not outside pages`;
    const why = plannerLinkRef(l.ref, f);
    if (why) return why;
  }
  for (const b of Array.isArray(o.blocks) ? o.blocks : []) if (!new RegExp(SCHEMA['x-id'].keyed.ticket).test(String(b)) || /^(plan|chore|review|tmp)-/.test(String(b))) return `${b} is no ticket`;
  return null;
}
// The cheap checks every reader runs, so a line never grants more than its file's writer has: the
// line says who wrote it and the file agrees; a new id names its writer; the authority table lets
// this class create the type or set these fields; a planner stays inside its own feature.
export function integrity(o, file) {
  const cls = writerClass(o.by);
  // outside@1: an outside writer's lines are in outside/ and nowhere else, and nobody else's are there
  if (file && (cls === 'outside') !== file.startsWith('outside/')) return cls === 'outside' ? `an outside writer's lines belong in outside/${o.by}.jsonl` : `outside/ holds outside writers' lines only, not "${o.by}"'s`;
  if (file && writerOfFile(file) !== o.by) return `by "${o.by}" does not match the file's writer "${writerOfFile(file) ?? '(not a log file)'}"`;
  const auth = SCHEMA['x-authority'];
  const ids = SCHEMA['x-id'];
  const body = Object.keys(o).filter((k) => !ENVELOPE.includes(k) && !k.startsWith('__'));
  // The kit-lesson tag is the supervisor's suggestion to the box's operator, on its own knowledge:
  // nobody else's line carries it, new or set, whatever the authority table says about the type.
  if (o.type === 'knowledge' && 'kit_lesson' in o && cls !== 'supervisor') return "kit_lesson is the supervisor's tag on its own knowledge";
  // And the owner's note is the owner's, on a new line as on a set: no other line passes one off as theirs.
  if (o.type === 'knowledge' && 'owner_note' in o && cls !== 'owner') return "owner_note is the owner's";
  // Sending a lesson to the owner, and its plain line, are the supervisor's: the owner's own knowledge is kept as written.
  if (o.type === 'knowledge' && ('for_owner' in o || 'plain' in o) && cls !== 'supervisor') return "for_owner and plain are the supervisor's, on a lesson it sends the owner";
  // kit-252: who of the box's people gave it (from the gateway) is said on the owner's lines alone,
  // new or set: no other writer's line passes itself off as a person's.
  if ('person' in o && cls !== 'owner') return "person is on the owner's lines only";
  if (o.type === 'knowledge' && o.op === 'new' && cls !== 'owner' && o.for_owner !== true && ownerScoped(o.scope)) return 'a lesson about a kind of call only the owner makes is sent to the owner (for_owner)';
  // outside@1: an outside writer's line whole (its fields below), since a reader runs no schema check; and its fields are on no other writer's line
  if (cls === 'outside') {
    if ('channel' in o) return "channel is the owner's input channel: an outside line names its source_channel";
    const n = Buffer.byteLength(`${JSON.stringify(Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('__'))))}\n`);
    if (n > LINE_MAX) return `an outside line is at most ${LINE_MAX} bytes (${n})`;
    if (o.op === 'set' && !OUTSIDE_WRITER.test(/^o-\d{8}-\d{9}-(.+)$/.exec(o.id)?.[1] ?? '')) return 'an outside writer sets outside observations only';
  } else if (o.type === 'observation') {
    const k = SCHEMA['x-outside'].only.find((x) => x in o);
    if (k) return `${k} is on an outside writer's observation only`;
  }
  if (o.op === 'new') {
    if (ids.keyed[o.type]) {
      if (!new RegExp(ids.keyed[o.type]).test(o.id)) return `a ${o.type} id must match ${ids.keyed[o.type]}`;
    } else {
      if (!new RegExp(ids.pattern).test(o.id) || !o.id.startsWith(`${ids.prefix[o.type]}-`)) return `a ${o.type} id looks like ${ids.prefix[o.type]}-<yyyymmdd>-<hhmmssmmm>-<writer>`;
      if (!o.id.endsWith(`-${o.by}`)) return `a new id ends with its writer, "-${o.by}"`;
    }
    if (!auth.new[cls].includes(o.type)) return `${cls} may not create ${o.type} lines`;
    if (cls === 'outside' && o.id.slice('o-00000000-000000000-'.length) !== o.by) return `a new id names its writer whole, o-<yyyymmdd>-<hhmmssmmm>-${o.by}`;
    if (cls === 'outside') { const p = outsideRowProblems(o, { as: 'line' })[0]; if (p) return `an outside observation's ${p.field} ${p.why}`; }
    // responder-1: the responder answers the owner's turns and hands work over, and no more. It asks
    // nothing, replies to no message (a reply's re closes what it names, in every reader of open
    // messages), and its observations are its own and of no kind readers honour by kind alone.
    if (cls === 'responder') {
      if (o.type === 'turn' && o.question !== undefined) return "the responder's turns ask nothing";
      if (o.type === 'message' && !['handoff', 'info', 'addressed'].includes(o.kind)) return 'the responder sends handoff, info and addressed messages only';
      // a main copy's note handed to it is marked from its own draft, which the supervisor lands: never main
      if (o.type === 'message' && o.kind === 'addressed' && !/^chore-artifact-[a-z0-9]+(-[a-z0-9]+)*$/.test(o.draft ?? '')) return "the responder marks a note from its draft only (draft chore-artifact-<slug>)";
      if (o.type === 'message' && o.re !== undefined && o.re !== null) return 'the responder replies to no message (re)';
      if (o.type === 'observation' && o.source !== 'responder') return "the responder's observations have source responder";
      if (o.type === 'observation' && [...SET_ASIDE_KINDS, 'outcome', 'escaped-defect', 'discovery', 'footprint-refusal'].includes(o.kind)) return `the responder doesn't write ${o.kind} observations`;
      // a detector line is the kit's own (sensor, findings), which readers act on by detector alone
      if (o.type === 'observation' && o.detector !== undefined && o.detector !== null) return "the responder's observations name no detector";
    }
    // planner-asks-1: a planner asks the owner only what it needs to know to plan its own feature, never
    // a decision: a clarification with no class, no secrets and nothing it approves. Decisions, one-way
    // doors and what the constitution reserves stay the supervisor's to ask.
    if (cls === 'planner' && o.type === 'question' && (o.kind !== 'clarification' || o.class !== undefined || o.secrets !== undefined || o.approves !== undefined || o.change !== undefined || o.review !== undefined || o.settles !== undefined || o.rule_scope !== undefined || (o.goal === undefined && o.ticket === undefined) || (Array.isArray(o.why_asked?.reasons) ? o.why_asked.reasons : []).some((r) => ['one-way-door', 'owner-only'].includes(r)))) return "a planner's questions are clarifications about its goal or ticket, with no class, secrets, approvals, settles or rule scope";
    // and only what ask writes for it (PLANNER_QUESTION_FIELDS): no words passed off as the owner's, no
    // thread, sensor, remediation or evidence, no default left out (which can reach the owner's
    // devices), no answer fields set ahead of the owner's answer, no choice that approves, or a deadline it chose: a default waits at least the 15 minutes any --deadline does
    if (cls === 'planner' && o.type === 'question') {
      // ask writes an empty evidence list on every question: only a non-empty one is the supervisor's
      const field = Object.keys(o).find((k) => !ENVELOPE.includes(k) && !k.startsWith('__') && !PLANNER_QUESTION_FIELDS.includes(k));
      if (field) return `a planner's question carries no ${field}: that is the supervisor's to ask, or set later`;
      if (Array.isArray(o.evidence) && o.evidence.length) return "a planner's question carries no evidence: that is the supervisor's to ask, or set later";
      // each field in the shape the schema gives it: a reader runs no schema check, and one mistyped
      // field (choices as a string) would stop every reader of questions, so the line goes whole. The
      // rules before this read no field's insides unguarded (why_asked.reasons only as a list).
      const shape = schemaErrors(SCHEMA.$defs.types.question, Object.fromEntries(Object.entries(o).filter(([k]) => !ENVELOPE.includes(k) && !k.startsWith('__'))), 'question');
      if (shape.length) return `a planner's question has the wrong shape: ${shape[0]}`;
      const why = plannerWorkRefs(o, planFeature(o.by));
      if (why) return `a planner asks only about its own feature: ${why}`;
      if (Array.isArray(o.choices) && o.choices.some((c) => isObj(c) && c.approves !== undefined)) return "a planner's choices approve nothing";
      // a clarification always goes ahead on silence (ask: "a clarification needs --default"), so none
      // of a planner's is named on the hub's alert as holding work with no default
      if (typeof o.default !== 'string' || !o.default.trim()) return "a planner's question has a default";
      // and its deadline (ask always writes one): with none, defaultGap would let a default apply at once
      if (o.deadline === undefined) return "a planner's question has a deadline";
      if (o.deadline !== undefined && (o.default === undefined || !(Date.parse(o.deadline) - Date.parse(o.at) >= 15 * 60000 - 1000))) return "a planner's question has a deadline only with a default, at least 15 minutes after it was asked";
    }
    // planner-asks-1: what the kit saw when the owner wrote is on the owner's turn alone
    if (o.type === 'turn' && (o.planner_open !== undefined || o.planner_named !== undefined || o.planner_turns !== undefined || o.planner_unlinked !== undefined) && cls !== 'owner') return "planner_open, planner_named, planner_unlinked and planner_turns are on the owner's turns only";
    if (o.type === 'turn' && o.client !== undefined && cls !== 'owner') return "client is on the owner's turns only";
    if (o.type === 'turn' && o.client_hash !== undefined && cls !== 'owner') return "client_hash is on the owner's turns only";
    // IT-1: an owner thread's session writes in its own thread only. Its turns ask nothing (a clarifying
    // question is asks: true on its turn, never an Inbox question); it sends handoff and info messages,
    // a handoff naming its own thread; and its observations are of no kind readers honour by kind alone.
    if (cls === 'session') {
      const own = sessionThreadOf(o.by);
      if (o.type === 'turn' && o.thread !== own) return `a session writes turns in its own thread (${own}) only`;
      if (o.type === 'turn' && o.question !== undefined) return "a session's turns ask nothing (a clarifying question is asks: true)";
      if (o.type === 'message' && !['handoff', 'info'].includes(o.kind)) return 'a session sends handoff and info messages only';
      if (o.type === 'message' && o.kind === 'handoff' && o.thread !== own) return `a session's handoff names its own thread (${own})`;
      if (o.type === 'message' && o.re !== undefined && o.re !== null) return 'a session replies to no message (re)';
      if (o.type === 'observation' && [...SET_ASIDE_KINDS, 'outcome', 'escaped-defect', 'discovery', 'footprint-refusal'].includes(o.kind)) return `a session doesn't write ${o.kind} observations`;
      if (o.type === 'observation' && o.detector !== undefined && o.detector !== null) return "a session's observations name no detector";
    }
    if (o.type === 'turn' && o.asks !== undefined && (cls !== 'session' || o.asks !== true)) return "asks is on a session's turn, true: a clarifying question of the owner";
    // and no ticket is named as a session would be: its lines would read as that session's
    if (o.type === 'ticket' && SESSION_WRITER.test(o.id)) return 'a ticket id is never session-<thread id>, which names a thread\'s session';
    // responder-1, from anyone: the fields that decide who owes a reply, so no reader keeps a line that breaks them
    if (o.type === 'message' && o.kind === 'handoff' && typeof o.thread !== 'string') return 'a handoff names its thread';
    if (o.type === 'message' && o.kind === 'handoff' && o.to !== 'supervisor') return 'a handoff goes to the supervisor';
    // artifact-notes-1, from anyone: a session's mark on an artifact note goes to the owner and names
    // the note, and only a session marks (the owner hands over; the responder only from its draft); its draft and
    // picture are on it and nothing else; a frame is the size the owner saw an artifact at
    if (o.type === 'message' && o.kind === 'addressed' && (typeof o.thread !== 'string' || o.to !== 'owner' || !['supervisor', 'planner', 'ticket', 'responder'].includes(cls))) return "an addressed message goes to the owner, names its thread, and is a session's";
    if (o.type === 'message' && o.kind !== 'addressed' && (o.draft !== undefined || o.shot !== undefined)) return 'draft and shot are on an addressed message';
    // worker.md §4: selfcheck is on a worker's review-request, and a skip names the stages it left unchecked, among those it covered
    if (o.type === 'message' && o.selfcheck !== undefined && (o.kind !== 'review-request' || cls !== 'ticket')) return "selfcheck is on a worker's review-request";
    if (o.type === 'message' && isObj(o.selfcheck) && ((o.selfcheck.skipped === undefined) !== (o.selfcheck.unchecked === undefined) || (o.selfcheck.unchecked ?? []).some((s) => !(o.selfcheck.stages ?? []).includes(s)))) return "a review-request's selfcheck has skipped and unchecked together, and unchecked names stages it covered";
    if (o.type === 'thread' && o.frame !== undefined && !(isObj(o.subject) && o.subject.kind === 'artifact')) return "frame is on an artifact note's first line";
    // artifact-notes-3 (kit-1507): a notes thread, the pin a turn answers and the frame a turn's spot was
    // placed in are the owner's; a pin on a message is a session's mark on it
    if (o.type === 'thread' && 'notes' in o && cls !== 'owner') return "notes is on the owner's own thread only: their annotation session";
    if (o.type === 'turn' && 'on' in o && cls !== 'owner') return "on is on the owner's own turn only: the pin they answer";
    if (o.type === 'turn' && 'frame' in o && cls !== 'owner') return "frame on a turn is on the owner's own turn only, beside the spot it brings";
    if (o.type === 'message' && 'pin' in o && o.kind !== 'addressed') return 'pin is on an addressed message: the pin it marks';
    if (o.type === 'turn' && o.routed_session !== undefined && cls !== 'owner') return "routed_session is on the owner's turns, with routed_to session";
    if (o.type === 'turn' && (o.routed_to !== undefined || o.delivered !== undefined) && cls !== 'owner') return "routed_to and delivered are on the owner's turns";
    if (o.type === 'turn' && o.delivered !== undefined && o.routed_to !== 'responder') return 'delivered goes with routed_to responder';
    // responder-2: a turn routed to a session names it, and only such a turn does; it names a ticket
    // or a planner, never the supervisor, the responder or the owner (the session owes the reply)
    if (o.type === 'turn' && (o.routed_to === 'session') !== (o.routed_session !== undefined)) return 'routed_session goes with routed_to session';
    if (o.type === 'turn' && o.routed_session !== undefined && (typeof o.routed_session !== 'string' || !['ticket', 'planner', 'session'].includes(writerClass(o.routed_session)) || writerOfFile(`${o.routed_session}.jsonl`) !== o.routed_session || !/^[a-z]/.test(o.routed_session))) return 'routed_session is a ticket, a planner or the thread\'s own session';
    // IT-1: a thread's session is that thread's alone
    if (o.type === 'turn' && writerClass(o.routed_session) === 'session' && sessionThreadOf(o.routed_session) !== o.thread) return "routed_session names this thread's own session (session-<thread id>)";
    // responder-2: a session's turn (a ticket's or a planner's, in a thread bound to it) answers and
    // asks nothing, and a planner's lives in its monthly file with its other non-graph lines
    if (o.type === 'turn' && (cls === 'ticket' || cls === 'planner') && o.question !== undefined) return "a session's turns ask nothing";
    if (o.type === 'turn' && cls === 'planner' && file && !MONTHLY.test(file.replace(/\.jsonl$/, ''))) return `a planner's turns belong in its monthly file, ${o.by}-<yyyy-mm>.jsonl`;
    if (o.type === 'turn' && o.pending !== undefined && cls === 'owner') return "pending is on a reply, never the owner's turn";
    // The owner's only acts are records: of publishing an artifact (artifact publish|unpublish), of
    // answering what the supervisor's terminal asked (pane answer), and of putting the goals in order
    // (goal order), and of asking for one of the supervisor's settings (owner-setting). Nobody else
    // writes those classes: an agent can't make the log say the owner published, gave a tool their
    // yes, ordered the goals or asked for a setting.
    if (o.type === 'act' && (cls === 'owner') !== OWNER_ACTS.includes(o.class)) return cls === 'owner' ? `the owner\'s acts are ${OWNER_ACTS.join(', ')} only` : `${o.class} is the owner\'s`;
    if (o.type === 'act' && cls === 'owner' && o.class === 'pane-answer' && (o.artifact !== undefined || o.tree !== undefined)) return 'a pane-answer act says what was answered and names no artifact';
    if (o.type === 'act' && 'proof' in o && !(cls === 'owner' && ['pane-answer', 'owner-setting'].includes(o.class) && isObj(o.proof))) return 'proof is the gateway\'s signature on the owner\'s pane-answer or owner-setting act, and nothing else carries one';
    // IT-1: and on the owner's own turn and thread line, the gateway's signature for the post that wrote it
    if (['turn', 'thread'].includes(o.type) && 'proof' in o && !(cls === 'owner' && isObj(o.proof))) return "proof on a turn or a thread is the gateway's signature on the owner's own, and nothing else carries one";
    // IT-2: a turn's spot (the element the owner shift-clicked) is on the owner's own turn only
    if (o.type === 'turn' && 'spot' in o && cls !== 'owner') return "spot is on the owner's own turn only: the element they shift-clicked";
    // IT-1: a question's paths (thread ask --turn --paths) go with the turn it is about, each a path in the repo
    if (o.type === 'question' && o.paths !== undefined && (o.about_turn === undefined || !Array.isArray(o.paths) || o.paths.some((x) => sessionPathProblem(x)))) return 'paths are on a question about the owner\'s turn (thread ask --turn --paths), each a path in the repo: relative, with no . or .. segment';
    // its shape, not today's allowlist: narrowing OWNER_ASKABLE later never breaks an old act
    if (o.type === 'act' && cls === 'owner' && o.class === 'owner-setting' && (typeof o.key !== 'string' || !/^[a-z][a-z0-9_]{0,63}$/.test(o.key) || !askableValue(o.value) || o.artifact !== undefined || o.tree !== undefined)) return 'an owner-setting act names a setting (key) and its value, a whole number from 1 to 20 or null (no limit), and no artifact';
    if (o.type === 'act' && cls === 'owner' && o.class === 'artifact-publish' && (!['publish', 'unpublish'].includes(o.what) || typeof o.artifact !== 'string' || !LINK_ID.test(o.artifact) || (o.what === 'publish' ? !(typeof o.tree === 'string' && TREE_ID.test(o.tree)) : o.tree !== undefined))) return 'an artifact-publish act names its artifact, and is what: publish with its tree or unpublish without one';
    if (cls === 'planner' && file && ['feature', 'ticket'].includes(o.type) && !isPlanFile(file)) return `a planner's ${o.type} lines belong in its plan file, ${o.by}.jsonl`;
    if (o.type === 'goal' && o.status && o.status !== 'draft' && cls !== 'owner') return 'only the owner creates a goal past draft';
    const f = planFeature(o.by);
    if (f && o.type === 'feature' && o.id !== f) return `${o.by} may only create the feature "${f}"`;
    if (f && o.type === 'ticket' && o.feature !== f) return `${o.by} may only create tickets of the feature "${f}"`;
    return null;
  }
  // artifact-notes-1: a picture (or why there is none) goes with the proposal it shows, and a
  // withdrawal with the ready it clears, so no reader keeps one without the other
  if (o.type === 'thread' && (o.shot !== undefined || o.noshot !== undefined) && !isObj(o.ready)) return 'shot and noshot go on a line that writes ready';
  if (o.type === 'thread' && o.unready !== undefined && o.ready !== null) return 'unready goes on a line that writes ready: null';
  if (o.type === 'thread' && o.shot !== undefined && o.noshot !== undefined) return 'shot and noshot never go together';
  const allowed = auth.set[o.type]?.[cls];
  if (!allowed) return `${cls} may not change ${o.type} lines`;
  if (!body.length) return 'a set line changes at least one field';
  const bad = body.filter((k) => !allowed.includes(k));
  if (bad.length) return `${cls} may not set ${o.type}.${bad.join(', ')}`;
  if (cls === 'outside') { const p = outsideRowProblems(o, { as: 'set' })[0]; if (p) return `an outside observation's ${p.field} ${p.why}`; }
  return null;
}

// Validate one parsed line in full: envelope, body against its type, required and set-only fields,
// then the integrity checks above.
// The envelope on its own, for a line parseLines sets aside (a newer kit's): its fields, the
// channel rule, and that its writer is its file's, so nothing admitted there fails these later in a
// kit that knows the rest. checkLine and integrity hold every other line to the same.
export function envelopeErrors(o, file) {
  const envelope = Object.fromEntries(ENVELOPE.filter((k) => k in o).map((k) => [k, o[k]]));
  const errs = schemaErrors({ ...SCHEMA, $defs: undefined, properties: { ...SCHEMA.properties, type: { type: 'string' } } }, envelope, 'line').map((e) => e.replace(/^line\./, ''));
  if (errs.length) return errs;
  if ((o.channel !== undefined) !== (o.by === 'owner')) errs.push('channel is on every owner line and no other');
  if (file && writerOfFile(file) !== o.by) errs.push(`by "${o.by}" does not match the file's writer "${writerOfFile(file) ?? '(not a log file)'}"`);
  return errs;
}
// numbers: false leaves out the spot and pin numbers' check against the thread (threadLineProblems):
// check-pr checks a log PR's added lines against the landed log alone, which may lack the line's
// thread's other files (log-sync holds a file with an invalid line back and lands the rest)
export function checkLine(o, file, { numbers = true } = {}) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return ['not a JSON object'];
  const envelope = Object.fromEntries(ENVELOPE.filter((k) => k in o).map((k) => [k, o[k]]));
  const errs = schemaErrors({ ...SCHEMA, $defs: undefined }, envelope, 'line').map((e) => e.replace(/^line\./, ''));
  if (errs.length) return errs;
  if ((o.channel !== undefined) !== (o.by === 'owner')) errs.push('channel is on every owner line and no other');
  // A chat or thread line is an answer, with the owner's words in said, or what that answer
  // carried: its standing rule (knowledge citing the question), or its verdict on a goal (goal
  // decide). A thread answer names the owner's turn its words come from (answer --from-turn).
  // A correction the supervisor recorded from the owner's words (correct --from-turn|--from-chat --said) is one too.
  if (['chat', 'thread'].includes(o.channel) && !((o.type === 'question' && o.op === 'set' && typeof o.answer === 'string' && typeof o.said === 'string') || (o.type === 'knowledge' && o.op === 'new' && o.evidence?.length) || (o.type === 'goal' && o.op === 'set' && o.decision) || (['decision', 'act', 'question'].includes(o.type) && o.op === 'set' && isObj(o.corrected) && typeof o.corrected.said === 'string'))) errs.push(`a ${o.channel} line is an answer to a question with the owner's words in said, the standing rule or goal verdict that answer carried, or a correction with the owner's words in corrected.said`);
  // turn-authority-1: what a clause binding carries, and only where it can be
  const offsetsBad = (x) => Array.isArray(x) && x.length === 2 && Number.isInteger(x[0]) && Number.isInteger(x[1]) && !(x[0] < x[1]);
  // round 11: a question's correction is the owner's new answer to an answered detail question
  if (o.type === 'question' && isObj(o.corrected) && (o.op !== 'set' || o.answer !== undefined || o.choice !== undefined || o.said !== undefined || o.turn !== undefined)) errs.push("a question's corrected (the owner's new answer to a detail question) is on a set line of its own, beside no answer, choice, said or turn");
  if (o.type === 'question' && isObj(o.corrected) && o.by !== 'owner') errs.push("a question's corrected is the owner's new answer: on the owner's line only");
  if (['decision', 'act', 'question'].includes(o.type) && isObj(o.corrected)) {
    const c = o.corrected;
    const bound = c.said !== undefined || c.said_at !== undefined || c.turn !== undefined;
    if (bound && (o.by !== 'owner' || !['chat', 'thread'].includes(o.channel))) errs.push("corrected.said, said_at and turn are on the owner's correction recorded from a thread or chat only");
    else if (o.channel === 'chat' && (c.said_at !== undefined || c.turn !== undefined)) errs.push('a correction recorded from chat has no turn or said_at');
    else if (o.channel === 'thread' && (c.turn === undefined || c.said_at === undefined)) errs.push("a correction recorded from a thread names the owner's turn and where in it the words are (corrected.turn, corrected.said_at)");
    if (['chat', 'thread'].includes(o.channel) && typeof c.said === 'string') {
      if (c.reason !== c.said) errs.push("a correction recorded from the owner's words gives them as its reason (corrected.reason is corrected.said)");
      if (c.severity !== undefined || c.impact !== undefined) errs.push("a correction recorded from the owner's words carries no severity or impact");
    }
    if (offsetsBad(c.said_at)) errs.push('corrected.said_at is [start, end] with start before end');
  }
  if (o.type === 'question') {
    if ((o.said_at !== undefined || o.answer_seen !== undefined) && !(o.channel === 'thread' && o.said_at !== undefined && o.answer_seen !== undefined)) errs.push('said_at and answer_seen go together, on an answer recorded from a clause of a thread turn (channel thread)');
    if ((o.owner_said_turn !== undefined || o.owner_said_at !== undefined) && !(o.owner_said_turn !== undefined && o.owner_said_at !== undefined && typeof o.owner_said === 'string')) errs.push('owner_said_turn and owner_said_at go together, with owner_said');
    if (o.seen !== undefined && o.about_turn === undefined) errs.push('seen goes with about_turn');
    if (o.about_turn !== undefined && o.thread === undefined) errs.push('about_turn is on a question asked in a thread (thread ask --turn)');
    if (offsetsBad(o.said_at)) errs.push('said_at is [start, end] with start before end');
    if (offsetsBad(o.owner_said_at)) errs.push('owner_said_at is [start, end] with start before end');
  }
  // dropped files go with the owner's own answer, never words the supervisor recorded for them
  if (o.type === 'question' && ['chat', 'thread'].includes(o.channel) && o.files !== undefined) errs.push(`files are on the owner's own answer, never one recorded from ${o.channel}`);
  // and with the owner's own lesson post or correction (kit-722): a correction's on its line, beside corrected
  if (['knowledge', 'decision', 'act'].includes(o.type) && ['chat', 'thread'].includes(o.channel) && o.files !== undefined) errs.push(`files are on the owner's own post, never one recorded from ${o.channel}`);
  if (['decision', 'act'].includes(o.type) && o.files !== undefined && !isObj(o.corrected)) errs.push(`files on a ${o.type} go with the owner's correction, on the line that sets corrected`);
  if (o.type === 'question' && !isObj(o.corrected) && (o.channel === 'thread') !== (o.turn !== undefined)) errs.push(o.turn === undefined ? "a thread answer names the owner's turn its words come from (turn)" : 'turn is on an answer recorded from a thread (channel thread) only');
  const t = SCHEMA.$defs.types[o.type];
  const body = Object.fromEntries(Object.entries(o).filter(([k]) => !ENVELOPE.includes(k)));
  errs.push(...schemaErrors(t, body, o.type));
  if (o.type === 'thread' || o.type === 'turn' || o.type === 'message') errs.push(...threadLineProblems(o, { numbers }));
  if (o.op === 'new') {
    for (const k of t['x-required-new'] ?? []) if (!(k in body)) errs.push(`${o.type}.${k} is required`);
    if (o.type === 'ticket') {
      if ((o.component === undefined) === (o.components === undefined)) errs.push('a ticket has one of component and components');
      if (o.components !== undefined && !['chore', 'spike', 'fix'].includes(o.kind)) errs.push('components is for chore, spike and fix tickets (planning.md §4)');
      if (o.components !== undefined && o.touches_components !== undefined) errs.push('touches_components goes with component, never with components');
    }
    for (const k of t['x-set-only'] ?? []) if (k in body) errs.push(`${o.type}.${k} is set later, not at creation`);
    if (o.type === 'question' && o.kind === 'one-way-door' && o.default) errs.push('a one-way door never has a default');
    // ask --detail's refusals, on the line itself (PR #961 H3)
    if (o.type === 'question') { const d = detailShapeProblem(o); if (d) errs.push(d); }
    if (o.type === 'act' && o.detail !== undefined && o.class !== 'carry-answer') errs.push('detail is on a carry-answer act only (detail <qid> writes it)');
    if (o.type === 'act' && (o.class === 'merge-hold') !== ('merge_hold' in o)) errs.push('merge_hold is on a merge-hold act, and every merge-hold act carries it (merge hold|release writes it)');
    if (o.type === 'act' && 'merge_hold' in o && o.merge_hold !== null && !(isObj(o.merge_hold) && typeof o.merge_hold.reason === 'string' && o.merge_hold.reason.trim() && o.merge_hold.reason.length <= 300 && typeof o.merge_hold.until === 'string' && Number.isFinite(Date.parse(o.merge_hold.until)) && Object.keys(o.merge_hold).length === 2)) errs.push('merge_hold is null (a release) or { reason, until }: why, 1 to 300 characters, and when it ends');
    else if (o.type === 'act' && isObj(o.merge_hold) && Date.parse(o.merge_hold.until) > Date.parse(o.at) + MERGE_HOLD_CAP_MS) errs.push(`merge_hold.until is at most ${MERGE_HOLD_CAP_MS / 3600000} h after the act`);
  }
  const i = integrity(o, file);
  if (i) errs.push(i);
  return errs;
}

// Parse a file's lines. Full validation is on by default (log-check, merge); readers skip the
// schema walk for speed but never the integrity checks. A type or a field a newer kit wrote goes to
// unknown instead (log-check says upgrade), never to errors: it grants nothing, since nothing here
// reads it. Writers stay strict: appendLog runs checkLine on the line as given.
// skip: a line it says to leave out is never parsed (threadLog's), and the rest keep their numbers.
export function parseLines(text, file, { firstLine = 1, validate = true, skip = null, numbers = true } = {}) {
  const lines = [];
  const errors = [];
  const unknown = [];
  (text ?? '').split('\n').forEach((raw, i) => {
    if (!raw.trim() || skip?.(raw)) return;
    const n = i + firstLine;
    // outside@1 (kit-1416): an outside file's line is held to its bytes as written, newline included; every other file's, as before
    if ((typeof file === 'string' && file.startsWith('outside/') ? Buffer.byteLength(raw) + 1 : raw.length) > LINE_MAX) return void errors.push(`${file}:${n}: longer than ${LINE_MAX} bytes`);
    let o;
    try {
      o = JSON.parse(raw);
    } catch {
      return void errors.push(`${file}:${n}: not valid JSON`);
    }
    if (!o || typeof o !== 'object' || Array.isArray(o) || typeof o.type !== 'string' || !['new', 'set'].includes(o.op) || typeof o.id !== 'string' || typeof o.at !== 'string' || typeof o.by !== 'string') return void errors.push(`${file}:${n}: not a log line`);
    // a line this kit sets aside still has the envelope every kit checks (its writer is its file's,
    // v, at, channel), so nothing admitted here fails later in a kit that knows the rest
    const aside = (what) => { const e = envelopeErrors(o, file); if (e.length) errors.push(`${file}:${n}: ${e.join('; ')}`); else unknown.push(`${file}:${n}: ${what}`); };
    if (!TYPES.includes(o.type)) return void aside(`type "${o.type}"`);
    const props = SCHEMA.$defs.types[o.type].properties ?? {};
    const extra = Object.keys(o).filter((k) => !ENVELOPE.includes(k) && !Object.hasOwn(props, k));
    if (extra.length) {
      for (const k of extra) delete o[k];
      // a set line that carried only fields this kit doesn't know changes nothing it knows
      if (o.op === 'set' && !Object.keys(o).some((k) => !ENVELOPE.includes(k))) return void aside(`${o.type}.${extra.join(', ')}`);
      unknown.push(`${file}:${n}: ${o.type}.${extra.join(', ')}`);
    }
    // kit-1712: an owner's turn whose routed_session isn't text names no session, so a reader takes it as
    // the supervisor's and still names the line in errors: the owner's words are never dropped for it.
    // log-check refuses the line, and integrity any other writer's, whose turns carry no routed_to.
    const noSession = !validate && o.type === 'turn' && o.routed_session !== undefined && typeof o.routed_session !== 'string';
    if (noSession) { o.routed_to = 'supervisor'; delete o.routed_session; delete o.delivered; }
    const errs = validate ? checkLine(o, file, { numbers }) : [integrity(o, file)].filter(Boolean);
    if (errs.length) errors.push(`${file}:${n}: ${errs.join('; ')}`);
    else {
      if (noSession) errors.push(`${file}:${n}: turn.routed_session must be string; read as the supervisor's turn`);
      lines.push({ ...o, __file: file, __line: n });
    }
  });
  // The cost: a field mistyped in a hand-written line is dropped here rather than refused (log-check
  // still names it), and a hand-written set like {status, foo} lands with foo set aside; a later kit
  // where foo is a field another writer owns refuses the whole line, so the fold of that record can
  // differ between kits.
  return { lines, errors, unknown };
}

// How long a fleet move may hold Upkeep: the kit's bound on "while a move is in progress" (the owner
// confirmed the move exception, not this figure). Past it the move no longer holds Upkeep (fold),
// though the move itself stands, and it is upkeep-move-stale: 6 hours from the move's oldest standing
// hold. DEVTEAM_UPKEEP_MOVE_STALE_HOURS (for tests) can only lower it, never lift the bound.
export const UPKEEP_MOVE_STALE_ENV = process.env.DEVTEAM_UPKEEP_MOVE_STALE_HOURS ? Number(process.env.DEVTEAM_UPKEEP_MOVE_STALE_HOURS) : NaN;
export const UPKEEP_MOVE_STALE_HOURS = Number.isFinite(UPKEEP_MOVE_STALE_ENV) ? Math.min(6, UPKEEP_MOVE_STALE_ENV) : 6;
// A move line dated this far in the future is a wrong clock or a hand edit: it holds nothing (as a
// host claim's heartbeat), and is upkeep-move-future.
export const UPKEEP_MOVE_SKEW_MS = 10 * 60000;
// Build current state from every line. A `new` creates an object (a repeated id is ignored); a
// `set` changes fields, but a field keeps the rank of whoever last set it (the creator's rank at
// creation), and a lower-ranked writer can't change it: the owner's answer beats a later default.
// The three state rules a schema can't express are here too (see the schema's description).
// from: go on from a state an earlier fold of this log kept (kit-2384, fold-cache.mjs), with all the lines appended since.
// It may be changed. Its caller sees to it that no line of all is a goal's, earlier than a kept one, or a new line of an id
// the kept lines name; such a log is folded whole. keep, in what it gives: what a later fold needs to go on from this one.
export function fold(all, from = null) {
  const lines = [...all].sort((a, b) => a.at.localeCompare(b.at) || a.__file.localeCompare(b.__file) || a.__line - b.__line);
  const objects = from?.objects ?? new Map();
  const ranks = from?.ranks ?? new Map();
  // the objects this fold made or changed, when it goes on from others
  const changedHere = new Set();
  const ignored = from?.ignoredNew ?? [];
  const goalApprovals = new Set();
  const orderPlans = new Map();
  // when each order answer was applied: its first act (approved_by), made in the pass above
  const orderApplied = new Map();
  let orderAppliedRead = false;
  const aliases = from?.aliases ?? new Map();
  // planner-asks-1: a planner's question id written twice is left out whole, every line of it, whatever
  // times or files the lines give, while no one but the planner has written to it: no line chosen by
  // order can be the words the owner saw, so none is shown, answered or defaulted (log-check fails
  // each). Once anyone else has (the owner's answer, a default, a withdrawal), the question stands as
  // they wrote to it and is never dropped, so a planner can't erase their answer and ask again: the
  // line whose words the owner's answer was given to (its question_hash), else the words the
  // supervisor's kit first saw (plannerSeen), else the first in the files; every other line of the id
  // is refused (log-check fails it).
  const askedTwice = new Set();
  const keptOf = new Map();
  {
    const news = new Map();
    for (const l of all) if (l.op === 'new' && l.type === 'question' && writerClass(l.by) === 'planner') (news.get(l.id) ?? news.set(l.id, []).get(l.id)).push(l);
    for (const [id, ls] of news) {
      if (ls.length < 2) continue;
      const others = all.filter((l) => l.op === 'set' && l.id === id && l.by !== ls[0].by);
      if (!others.length) { askedTwice.add(id); continue; }
      const hashOf = (l) => { const { v, op, __file, __line, at, by, ...body } = l; return questionHash(body); };
      const answered = new Set(others.map((l) => l.question_hash).filter((h) => typeof h === 'string'));
      const first = answered.size ? null : plannerSeen().q[id]?.hash;
      const inFiles = [...ls].sort((a, b) => String(a.__file).localeCompare(String(b.__file)) || a.__line - b.__line);
      keptOf.set(id, ls.find((l) => answered.has(hashOf(l))) ?? (first ? ls.find((l) => { const { v, op, __file, __line, at, by, ...body } = l; return hashHolds(first, body); }) : null) ?? inFiles[0]);
    }
  }
  // the owner's long words, kept in parts (wordsLines): put back whole on the line that names them
  const wordsParts = wordsPartsOf(lines);
  for (const l of lines) {
    if (l.op !== 'new') continue;
    if (askedTwice.has(l.id) && l.type === 'question') { ignored.push({ line: l, why: "a planner's question id written twice: every line of it is left out", refused: true }); continue; }
    if (l.type === 'question' && keptOf.has(l.id) && keptOf.get(l.id) !== l) { ignored.push({ line: l, why: "a planner's question id written again after someone else wrote to it: the question stands as they wrote to it", refused: true }); continue; }
    if (objects.has(l.id)) {
      ignored.push({ line: l, why: 'duplicate id' });
      if (l.type === 'question') Object.defineProperty(objects.get(l.id), '__duplicate', { value: true }); // not copied into views or JSON
      continue;
    }
    const { v, op, __file, __line, at, by, ...body } = l;
    // kit-108: a thread the supervisor started is born open, with no outcome and no proposal, as
    // thread new writes it. A hand-written line carrying them (log-check refuses it: x-set-only, but
    // a reader runs integrity alone) must not have the supervisor resolve its own thread.
    if (body.type === 'thread' && by !== 'owner') {
      // and one not about a question or a goal is no thread of the supervisor's: readers drop it, as log-check refuses it
      if (!(isObj(body.subject) && body.subject.kind === 'item' && typeof body.subject.ref === 'string' && /^(question|goal):/.test(body.subject.ref))) { ignored.push({ line: l, why: "a supervisor's thread is about a question or a goal" }); continue; }
      delete body.status; delete body.outcome; delete body.ready;
    }
    // Upkeep is born running: a hold comes later, on a set line, and only a fleet move holds it
    // (upkeepHoldRead). A hand-written new line carrying a hold (log-check refuses it: x-set-only, but a
    // reader runs integrity alone) would park or drain it with no move and no bound, so its hold is dropped
    if (body.type === 'goal' && body.kind === 'upkeep') { delete body.hold; delete body.hold_for; delete body.hold_until; }
    const kept = body.type === 'goal' && body.kind === 'upkeep' ? [...objects.values()].find((o) => o.type === 'goal' && o.kind === 'upkeep') : null;
    if (kept) {
      // two writers made Upkeep at once: the earliest is the one, and the other's holds apply to it
      aliases.set(l.id, kept.id);
      ignored.push({ line: l, why: `a second upkeep goal; its changes apply to ${kept.id}` });
      continue;
    }
    const rank = RANK[writerClass(by)];
    objects.set(l.id, { ...body, created_at: at, created_by: by, updates: [], __rank: Object.fromEntries(Object.keys(body).map((k) => [k, rank])) });
    if (from) changedHere.add(objects.get(l.id));
    // a goal's title as made, for its title at a given time (goalTitleAt); not copied into views or JSON
    if (body.type === 'goal') Object.defineProperty(objects.get(l.id), '__bornTitle', { value: body.title });
    // a planner's question kept over a second line (keptOf): an answer that carries no hash can't show which it was to
    if (keptOf.get(l.id) === l) Object.defineProperty(objects.get(l.id), '__duplicate', { value: true });
  }
  // A move holds Upkeep only while the fleet is being moved, and only as part of a fleet op that holds
  // the other goals too (the owner's 2026-11-30 ruling, and their 2026-12-01 yes to holding it for a
  // move: everywhere else it is never paused). Checked as the log is read, before each goal line that
  // isn't the move's own op or its undo, and at the end: once another goal runs (the owner ran it, or
  // it was made, mid-move), or the move has stood UPKEEP_MOVE_STALE_HOURS without the fleet moving, the
  // move is over for Upkeep. It reads as the hold the move replaced (a pause marked on it at most), so
  // the lines after it are judged against that, as fleet ops see it.
  // Upkeep's hold is derived from the fleet's own move state, not from the lines on Upkeep: it is held
  // iff a fleet move op is in force over the rest of the fleet (or the fleet has nothing else), for
  // UPKEEP_MOVE_STALE_HOURS from that op's first move line on any goal (a re-move extends the same op,
  // so restarts nothing; a line dated ahead of this machine's clock, or unreadable, holds nothing). A
  // line on Upkeep only records the op (its id, prior and mode, for the undo): another line on the move
  // already holding it is ignored (upkeepHoldRead), and its date never moves the bound.
  const goalObjs = [...objects.values()].filter((o) => o.type === 'goal');
  const upObj = goalObjs.find((o) => o.kind === 'upkeep') ?? null;
  // the move starts come from the fleet hold lines the fold accepted so far (holdWith), never from a
  // line it set aside: an ignored line (on Upkeep, on a goal it may not change, on an unknown id)
  // neither ends a move nor starts one, so no hand line moves a bound
  const holdLines = from?.holdLines ?? [];
  let moveStartMemo = null, moveStartLen = -1;
  // (the live start, as fleetOp's plan and fleet status read it: moveChainStart is the same over these lines)
  const moveMemo = () => { if (moveStartLen !== holdLines.length) { moveStartMemo = moveStartsOf(holdLines); moveStartLen = holdLines.length; } return moveStartMemo; };
  const moveStart = { get: (op) => moveMemo().live(op), ended: (op) => moveMemo().ended(op), endedStart: (op) => moveMemo().endedStart(op) };
  const upkeepMoveCheck = (at, l) => {
    const o = upObj;
    if (!o?.hold?.move || o.hold.mode === 'run') return;
    // (a line of the move's own op, or of its undo, is part of the op being written, so it isn't judged
    // before it lands; Upkeep's own move line is, so a goal run since the move lets Upkeep go before the
    // move's extension puts it back on)
    if (l && (l.hold?.fleet === o.hold.fleet || l.hold?.undoes === o.hold.fleet) && (l.hold.undoes || objects.get(aliases.get(l.id) ?? l.id) !== o)) return;
    // the rest of the fleet as of this line: each live goal is held by this same move, or by its own
    // hold (a goal the owner parked or drained by hand, which a move never takes or changes: it is
    // already not running). A goal running, or held by another op (a pause, an older move), means this
    // is no move of the whole fleet. So over goals that each hold themselves, the move holds Upkeep alone.
    const live = goalObjs.filter((g) => g !== o && !['met', 'abandoned'].includes(g.status) && (!at || (g.created_at ?? '') <= at));
    // (the one reading of a hold on the move, as moveStartsOf and fleet resume read it: onMoveHold)
    const onMove = (g) => onMoveHold(g.hold, o.hold.fleet);
    const ownHold = (g) => !g.hold?.fleet && (g.hold?.mode ?? 'run') !== 'run';
    const running = live.filter((g) => !onMove(g) && !ownHold(g));
    // the move's age, from its op's first move line on any goal (a re-move extends the same op), and a
    // move that starts in the future (or at an unreadable time) holds nothing
    const liveStart = moveStart.get(o.hold.fleet);
    // a move whose period has ended (its last hold undone or let go) never holds Upkeep again: a goal
    // brought back on it, or a line on it, reopens nothing (moveStartsOf), so it reads as past its bound
    const ended = !Number.isFinite(liveStart) && moveStart.ended(o.hold.fleet);
    const started = Number.isFinite(liveStart) ? liveStart : ended ? moveStart.endedStart(o.hold.fleet) : Date.parse(o.__holdLine?.at ?? '');
    const future = !ended && !(started - Date.now() <= UPKEEP_MOVE_SKEW_MS);
    // (its age is read against the clock: a line dated ahead of it, whatever it says and whether or not
    // the fold takes it, never ages a move: review 26/27 F1. log-check names such lines)
    const nowMs = Date.now();
    const atMs = at ? Math.min(Date.parse(at), nowMs) : nowMs;
    const hours = (atMs - started) / 3600000;
    const stale = ended || hours >= UPKEEP_MOVE_STALE_HOURS;
    if (!running.length && !stale && !future) return;
    const p = o.hold.prior ?? { mode: 'run' }, back = asPause(p);
    // back to the hold the move line replaced (a pause or a stale move marked on Upkeep, or run), or, over
    // a move that held it, to what that move recorded as prior, read as Upkeep reads a pause
    const prev = o.__prevHold;
    const op = o.hold.fleet, mode = o.hold.mode;
    // a stale move is over for Upkeep, not for the fleet: Upkeep runs, and its hold still carries the
    // move, as a pause marks a fleet op on it (upkeepFleetMode), so the fleet reads as moving (the
    // claim, fleet status, the new machine's unpark), with or without other goals
    const staleOnly = !running.length && !future;
    // a goal run or added mid-move, on a move that held the whole fleet as it stood at the move's line
    // (every goal born by then on it, now or before, or held by its own hold): Upkeep runs, and the move
    // stays marked on it as past the bound, so the fleet still reads as moving, with or without other
    // goals, and the move's extension puts Upkeep back on it. A line on Upkeep alone that never held the
    // whole fleet keeps nothing.
    const lineIso = o.__holdLine?.at ?? '';
    // (a goal restored, or otherwise brought back, after the line counts as born after it)
    const born = live.filter((g) => (g.created_at ?? '') <= lineIso && !(g.updates ?? []).some((u) => u.status !== undefined && u.at > lineIso));
    const wasOn = (g) => onMove(g) || (g.updates ?? []).some((u) => onMoveHold(u.hold, op));
    const wasWhole = born.every((g) => wasOn(g) || ownHold(g));
    const keep = staleOnly || (running.length > 0 && !future && wasWhole);
    const released = keep ? { mode: 'run', fleet: op, pause: mode, move: true, ...(o.hold.reason ? { reason: o.hold.reason } : {}), ...(o.hold.host ? { host: o.hold.host } : {}), prior: o.hold.prior ?? { mode: 'run' } }
      : prev && prev.mode === 'run' ? { ...prev } : { mode: 'run', ...(back !== 'run' ? { fleet: p.fleet, pause: back, ...(p.reason ? { reason: p.reason } : {}) } : {}) };
    // and its history says so from the move line on (causeOf reads it), with the line itself kept
    const i = o.updates.findLastIndex((u) => u.hold === o.hold);
    if (i >= 0) o.updates[i] = { ...o.updates[i], hold: released };
    if (stale && !future) Object.defineProperty(released, 'staleMove', { value: { fleet: op, mode } });
    if (future) Object.defineProperty(released, 'futureMove', { value: { fleet: op, at: Number.isFinite(started) ? new Date(started).toISOString() : o.__holdLine.at } });
    // how long the move held Upkeep, for readers of its history (recurring-landing-stalled): until the
    // line that let it go, and never past the bound; a move that starts ahead of the clock, or a line on
    // Upkeep that never held the whole fleet, held nothing
    const never = future || !Number.isFinite(started) || (running.length > 0 && !wasWhole);
    const heldUntil = never ? Date.parse(o.__holdLine?.at ?? '') : Math.min(atMs, started + UPKEEP_MOVE_STALE_HOURS * 3600000);
    Object.defineProperty(released, 'heldUntil', { value: Number.isFinite(heldUntil) ? heldUntil : null });
    o.hold = released;
    // a move line on Upkeep that keeps nothing (it never held the whole fleet, or starts ahead of the
    // clock) leaves Upkeep off its op: the chain state reads Upkeep's hold as the fold left it, so that
    // op ends with its last hold elsewhere, as fleet resume can see it (no chain only a hand line holds)
    if (!keep) holdLines.push({ op: 'set', type: 'goal', id: o.id, __id: o.id, __upkeep: true, at: o.__holdLine?.at ?? at, hold: released });
    const outside = running.length ? running : live;
    ignored.push({ line: o.__holdLine, why: future
      ? `the move ${op} starts ${Number.isFinite(started) ? new Date(started).toISOString() : 'at an unreadable time'}, ahead of this machine's clock: a wrong clock or a hand edit, so it holds nothing (upkeep-move-future)`
      : ended ? `the move ${op} has ended (its last hold was undone or let go), and an ended move never holds Upkeep again: a goal brought back on it, or a line on it, reopens nothing (upkeep-move-stale)`
      : running.length
      ? `a move holds Upkeep only with the rest of the fleet, and ${outside.length} goal(s) are not on it (${outside.slice(0, 3).map((g) => g.id).join(', ')}: running, or held by another op): Upkeep is never paused on its own (the owner's 2026-11-30 ruling)`
      : `a move holds Upkeep only while the fleet is being moved, and ${op} has stood ${Math.floor(hours)} hours (upkeep-move-stale): Upkeep runs again (the owner's 2026-11-30 ruling)` });
  };
  const ignoredNew = ignored.length;
  if (from) for (const i of from.ignoredSet) ignored.push(i);
  for (let l of lines) {
    if (l.op !== 'set') continue;
    // a part of the owner's words changes nothing itself: the line that names it does
    if (l.words_part !== undefined) continue;
    if (l.words_whole !== undefined) {
      const whole = wordsWhole(l, wordsParts);
      if (whole !== null) l = wordsSet(l, l.words_whole.field, whole);
    }
    const obj = objects.get(aliases.get(l.id) ?? l.id);
    if (obj?.type === 'goal' && l.type === 'goal') upkeepMoveCheck(l.at, l);
    if (!obj) {
      ignored.push({ line: l, why: 'set on an unknown id' });
      continue;
    }
    if (from && !changedHere.has(obj)) { changedHere.add(obj); obj.__rank = ranks.get(obj.id) ?? {}; }
    if (obj.type !== l.type) {
      ignored.push({ line: l, why: `set says ${l.type} but ${l.id} is a ${obj.type}` });
      continue;
    }
    const cls = writerClass(l.by);
    const f = planFeature(l.by);
    if (f && (obj.type === 'feature' ? obj.id : obj.feature) !== f) {
      ignored.push({ line: l, why: `${l.by} may only change the feature "${f}" and its tickets` });
      continue;
    }
    // A goal's hold has its own rule (planning.md §1, holds): the owner's line always counts; the
    // supervisor's counts as a fleet op, the undo of a fleet op still in force on this goal, a drain
    // of a running goal, or the release of a drain it set itself. Anything else is ignored, with why.
    // hold_for and hold_until (what the hold waits on, and when to look again) are part of the hold
    // line: they apply with its hold, are refused with it, and a hold line without them leaves the
    // hold with no cause. A line carrying them with no hold changes neither.
    const holdKey = (k) => k === 'hold' || k === 'hold_for' || k === 'hold_until';
    const onlyHold = () => Object.keys(l).every((k) => ENVELOPE.includes(k) || k.startsWith('__') || holdKey(k));
    const holdWith = (h) => {
      obj.__prevHold = obj.hold;
      obj.hold = h;
      obj.__holdBy = cls;
      obj.__holdLine = l;
      if (obj.type === 'goal') holdLines.push({ ...l, hold: h, __id: obj.id, ...(obj.kind === 'upkeep' ? { __upkeep: true } : {}) });
      for (const k of ['hold_for', 'hold_until']) if (l[k] !== undefined && l[k] !== null) obj[k] = l[k]; else delete obj[k];
      return { hold: h, ...(l.hold_for !== undefined ? { hold_for: l.hold_for } : {}), ...(l.hold_until !== undefined ? { hold_until: l.hold_until } : {}) };
    };
    let holdLine = null;
    if (obj.type === 'goal' && !l.hold && (l.hold_for !== undefined || l.hold_until !== undefined)) {
      ignored.push({ line: l, why: 'hold_for and hold_until go with a hold' });
      if (onlyHold()) continue;
    }
    if (obj.type === 'goal' && l.hold) {
      const cur = obj.hold ?? { mode: 'run' };
      // a line no fleet op could write (a move that holds nothing, an undo that puts back a move) is set
      // aside by any writer, the owner included, before whose it is (holdShapeProblem)
      const shape = holdShapeProblem(l.hold, obj.kind === 'upkeep')
        // a line on Upkeep dated ahead of the clock (a wrong clock, a hand edit, or a reader whose clock is
        // behind the writer's) sorts after every line written now: while a move holds Upkeep it can't take
        // it off that move by its date alone, and a move line dated ahead holds nothing (upkeep-move-future:
        // it would also leave a move's mark no undo written now could clear). Anything else is kept, as a
        // goal's hold is whatever its date (a hold kept is the safe direction; a pause's mark on Upkeep never
        // holds it), and an undo that a line dated ahead puts back says so (reviews 26 to 29)
        // (an undo of the op holding Upkeep is taken whatever its date once no goal is on that move any more:
        // it only ends a move already undone everywhere else, as the kit's undo does, which writes Upkeep's
        // line last and is dated after a line dated ahead that ends its file: r30/b31 F1. While a goal is
        // still on the move, an undo on Upkeep dated ahead is set aside like any other line: a32 F1)
        ?? (obj.kind === 'upkeep' && Date.parse(l.at) - Date.now() > UPKEEP_MOVE_SKEW_MS && ((cur.move && cur.mode !== 'run' && !(l.hold.undoes && l.hold.undoes === cur.fleet && !goalObjs.some((g) => g !== obj && !['met', 'abandoned'].includes(g.status) && (onMoveHold(g.hold, cur.fleet) || g.hold?.prior?.fleet === cur.fleet)))) || (l.hold.move && l.hold.fleet && !l.hold.undoes && l.hold.fleet !== cur.fleet))
          ? (l.hold.move && l.hold.fleet && !l.hold.undoes && !(cur.move && cur.mode !== 'run' && cur.fleet === l.hold.fleet) ? `the move ${l.hold.fleet} starts ${l.at}, ahead of this machine's clock: a wrong clock or a hand edit, so it holds nothing (upkeep-move-future)`
            : `dated ${l.at}, ahead of this machine's clock (a wrong clock or a hand edit), it can't take Upkeep off the move ${cur.fleet} holding it${l.hold.undoes === cur.fleet ? ' while a goal is still on that move (undo the goals first: fleet resume)' : ''}`) : null);
      // Upkeep's line is read as what it may be (upkeepHoldRead): never a pause of Upkeep itself
      const up = !shape && obj.kind === 'upkeep' ? upkeepHoldRead(l.hold, cur, obj.__holdBy ?? null, cls) : null;
      const why = shape ?? (up ? up.why : holdRefusal(l.hold, cur, obj.__holdBy ?? null, cls));
      if (why) {
        ignored.push({ line: l, why });
        if (onlyHold()) continue;
      } else holdLine = up ? up.hold : l.hold;
    }
    const holdOnly = obj.type === 'goal' && onlyHold();
    if (holdOnly) {
      if (holdLine) obj.updates.push({ at: l.at, by: l.by, ...(l.channel ? { channel: l.channel } : {}), ...holdWith(holdLine) });
      continue;
    }
    // A supervisor's line under an answer to a goal-change --order question is that answer applied, on
    // any goal, a draft too: exactly the goal's place in the order, once, set at the owner's rank (the
    // owner's own word, which an earlier priority of theirs must not outrank).
    const orderQ = obj.type === 'goal' && cls === 'supervisor' && typeof l.approved === 'string' ? objects.get(l.approved) : null;
    const byOrder = orderQ?.type === 'question' && isObj(orderQ.change) && Array.isArray(orderQ.change.order);
    if (byOrder) {
      if (!orderAppliedRead) {
        orderAppliedRead = true;
        for (const o of objects.values()) if (o.type === 'act' && typeof o.approved_by === 'string' && !(orderApplied.get(o.approved_by) <= o.created_at)) orderApplied.set(o.approved_by, o.created_at);
      }
      const problem = goalOrderProblem(orderQ, obj, l, orderPlans, objects, orderApplied);
      if (problem) {
        ignored.push({ line: l, why: `the supervisor sets a goal's place only as the owner's answer to ${l.approved} gave it: ${problem}` });
        continue;
      }
    } else if (obj.type === 'goal' && cls === 'supervisor' && (obj.status ?? 'draft') !== 'draft' && obj.kind !== 'upkeep') {
      const problem = !l.approved ? null : goalApprovals.has(l.approved) ? `${l.approved} already authorised a goal set` : goalChangeProblem(objects.get(l.approved), obj.id, l.approved, l);
      if (!l.approved || problem) {
        ignored.push({ line: l, why: l.approved ? `the supervisor edits a ${obj.status} goal only with an answered goal-change question: ${problem}` : 'the supervisor edits a goal only while it is a draft' });
        continue;
      }
    }
    // The supervisor tags only knowledge it wrote: on anyone else's (the owner's rule), the tag counts for nothing.
    const notOwnTag = obj.type === 'knowledge' && 'kit_lesson' in l && obj.created_by !== 'supervisor';
    if (notOwnTag) {
      ignored.push({ line: l, why: "kit_lesson is the supervisor's tag on knowledge it wrote" });
      if (Object.keys(l).every((k) => ENVELOPE.includes(k) || k.startsWith('__') || k === 'kit_lesson')) continue;
    }
    // A lesson sent to the owner is theirs as it was sent: the supervisor may only retire it, never
    // keep it or change its words or scope (the owner's Keep is of what they read). And one about a
    // kind of call only the owner makes is theirs, however it was filed (supervisor.md §4).
    if (obj.type === 'knowledge' && cls === 'supervisor') {
      const why = obj.for_owner === true ? (l.status === 'accepted' || ['statement', 'scope', 'plain'].some((k) => k in l) || ('for_owner' in l && l.for_owner !== true) ? 'a lesson sent to the owner is theirs to keep: the supervisor may only retire it' : null)
        : l.for_owner === true ? null
        : ownerScoped(l.scope) || (l.status === 'accepted' && ownerScoped(obj.scope)) ? 'a lesson about a kind of call only the owner makes is theirs to keep: the supervisor sends it to them' : null;
      if (why) { ignored.push({ line: l, why }); continue; }
    }
    if (obj.type === 'question' && l.status === 'defaulted' && !obj.default) {
      ignored.push({ line: l, why: 'the question has no default' });
      continue;
    }
    // kit-761: the supervisor moves a thread's subject (the owner's, at the owner's rank) only to what its reply in that
    // thread made and named (made_in), from the subject it has now (subject_was), once per reply; else the whole line goes.
    // From threads and turns alone, so the dashboard's reader, which folds only those and questions, folds it the same.
    let moved = obj.type === 'thread' && 'subject' in l;
    if (moved) {
      const u = objects.get(l.made_in);
      const ref = isObj(l.subject) && l.subject.kind === 'item' && typeof l.subject.ref === 'string' ? l.subject.ref : '';
      // a line without subject_was (undefined) matches no subject, none included (task-2 F1)
      const was = 'subject_was' in l ? l.subject_was : undefined;
      const why = !/^(goal|ticket|question):./.test(ref) ? 'a subject moves only to a goal, a ticket or a question'
        : u?.type !== 'turn' || u.thread !== obj.id || u.created_by !== 'supervisor' ? "made_in is the supervisor's reply in this thread"
        : !(Array.isArray(u.refs) && u.refs.includes(ref)) || !(u.created_at <= l.at) ? 'made_in names the new subject, before this line'
        : (was === null ? !!obj.subject : !obj.subject || subjectKey(was) !== subjectKey(obj.subject)) ? 'subject_was is not the subject it has'
        : obj.updates.some((x) => x.made_in === l.made_in && isObj(x.subject)) ? 'that reply moved the subject already' : null;
      if (why) { ignored.push({ line: l, why: `kit-761: ${why}` }); continue; }
    }
    const rank = RANK[cls];
    const changed = holdLine ? holdWith(holdLine) : {};
    for (const [k, val] of Object.entries(l)) {
      // person (kit-252) says who gave this one line: it goes on its update, below, never on the
      // object, so an answered question's hash (questionHash) is the one the answer was given to
      if (ENVELOPE.includes(k) || k.startsWith('__') || k === 'hold' || k === 'person' || (obj.type === 'goal' && holdKey(k)) || (notOwnTag && k === 'kit_lesson')) continue;
      // an order line's priority is the owner's answer, at the owner's rank; its approved stays the
      // supervisor's, so a later answer's approved still lands and is seen as used
      const r = (byOrder && k === 'priority') || (moved && k === 'subject') ? RANK.owner : rank;
      if ((obj.__rank[k] ?? -1) > r) continue;
      // a question's rating as first asked, so its history can show what a later rate replaced
      if (obj.type === 'question' && QUESTION_RATING.includes(k) && !(k in (obj.__asked ??= {}))) obj.__asked[k] = obj[k];
      obj[k] = val;
      obj.__rank[k] = r;
      changed[k] = val;
    }
    // words kept in parts that a later line replaces leave no words_whole behind them
    if (l.words_whole === undefined && isObj(obj.words_whole) && String(obj.words_whole.field).split('.')[0] in changed) { delete obj.words_whole; delete obj.__rank.words_whole; }
    if (Object.keys(changed).length) obj.updates.push({ at: l.at, by: l.by, ...(l.channel ? { channel: l.channel } : {}), ...changed, ...(l.person !== undefined ? { person: l.person } : {}) });
    else ignored.push({ line: l, why: 'overridden by a higher-ranked writer' });
    if (obj.type === 'goal' && changed.approved) goalApprovals.add(changed.approved);
    // a goal met or abandoned holds no fleet op any more (moveStartsOf), and one brought back does again
    if (obj.type === 'goal' && 'status' in changed) holdLines.push({ op: 'set', type: 'goal', id: obj.id, __id: obj.id, at: l.at, __status: changed.status, ...(obj.kind === 'upkeep' ? { __upkeep: true } : {}) });
  }
  const heldBefore = upObj?.hold;
  upkeepMoveCheck(null, null);
  // that check reads the clock: a move it let go, or one that still holds, can read otherwise later with no line added
  const clock = !!upObj?.hold?.move || upObj?.hold !== heldBefore;
  for (const o of from ? changedHere : objects.values()) {
    ranks.set(o.id, o.__rank);
    delete o.__rank;
    delete o.__holdLine;
    delete o.__prevHold;
    if (o.__holdBy !== undefined) { o.hold_by = o.__holdBy; delete o.__holdBy; }
  }
  // the log's first and newest line, from the sort above: when it began and when it last moved
  const span = { first: from?.span.first ?? lines[0]?.at ?? null, last: lines.at(-1)?.at ?? from?.span.last ?? null };
  return { objects, ignored, holdLines, span, keep: { ranks, ignoredNew, aliases, twice: askedTwice.size + keptOf.size > 0, clock } };
}
// One reading of "this hold is on the move op": the op with move, held (drain or park, or a pause marked
// on Upkeep), and no undo mark. The fold (Upkeep's check), moveStartsOf (the chain state) and fleet
// resume (fleetHoldMode) all read a hold this one way, so no hold is on a move one of them can't see.
export const onMoveHold = (h, op) => !!h && !!op && h.fleet === op && !!h.move && !h.undoes && upkeepFleetMode(h) !== 'run';
// Why the fold sets aside a hold line by its shape alone, whoever wrote it (the owner too), or null. A
// move holds the goals it is on, so its mode is drain or park: a run line carrying move holds no goal,
// and fleet unpark|undrain|resume (which find a hold by its mode) could never undo it, while the chain
// state would read it as a move in force (review 25 F1). An undo puts back the hold its op replaced,
// and no fleet op records a move as that (a move made over a pause records the pause): an undo line on
// a goal carrying move would put the goal on a move no move line made (review 24 F2). On Upkeep an
// undo reads as run, whatever it carries (upkeepHoldRead), so its move flag holds nothing there.
export function holdShapeProblem(h, upkeep) {
  if (h.undoes) return h.move && !upkeep ? `an undo puts back the hold ${h.undoes} replaced, never a move: this line would put the goal on ${h.fleet ? `${h.fleet} as a move` : 'a move'} that no move line made (fleet resume puts it back)` : null;
  if (h.move && !['drain', 'park'].includes(h.mode)) return `a move holds the goals it is on (drain or park): a ${h.mode ?? 'run'} line carrying move holds nothing, and fleet resume could never find it to undo`;
  return null;
}
// Why the fold ignores a hold line, or null when it counts. cur is the hold in force (run when
// none), curBy who set it. A supervisor never parks a single goal or releases the owner's hold.
export function holdRefusal(h, cur, curBy, cls) {
  if (cls === 'owner') return null;
  if (cls !== 'supervisor') return `${cls} may not change a goal's hold`;
  // An undo puts back exactly the hold the fleet op recorded as prior, nothing else.
  if (h.undoes) {
    if (cur.fleet !== h.undoes) return `this goal's hold is no longer the one ${h.undoes} set, so that fleet op doesn't undo it`;
    const p = cur.prior ?? { mode: 'run' };
    return h.mode === p.mode && (h.fleet ?? null) === (p.fleet ?? null) ? null : `undoing ${h.undoes} puts back ${p.mode}${p.fleet ? ` (${p.fleet})` : ''}, not ${h.mode}`;
  }
  // A fleet op in force marked a move (fleet park|drain --move on a held fleet): the same hold with move
  // added and the move's reason, nothing else changed. It only releases the claim, which unpark then
  // park --move could too.
  if (h.fleet && h.move && cur.fleet === h.fleet && !cur.move) {
    const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    return h.mode === cur.mode && same(h.prior, cur.prior) ? null : 'marking a fleet op a move changes nothing else in its hold';
  }
  // A fleet op only tightens (drain a running goal, park one not parked) and records what it replaced.
  if (h.fleet) {
    if (!['drain', 'park'].includes(h.mode)) return 'a fleet op drains or parks';
    if (h.mode === 'drain' ? cur.mode !== 'run' : cur.mode === 'park') return `a fleet ${h.mode} doesn't change a goal on ${cur.mode}`;
    return h.prior?.mode === cur.mode && (h.prior?.fleet ?? null) === (cur.fleet ?? null) ? null : `a fleet op records the hold it replaces (${cur.mode}) as prior`;
  }
  if (h.mode === 'drain') return cur.mode === 'run' ? null : `the supervisor drains only a running goal (this one is on ${cur.mode})`;
  if (h.mode === 'run') return cur.mode === 'drain' && curBy === 'supervisor' && !cur.fleet ? null : 'the supervisor releases only a drain it set';
  return 'only the owner parks a single goal (the supervisor may fleet park)';
}
// The owner ruled on 2026-11-30 that Upkeep is never pausable (constitution §3): its duties, sensors
// and incident response run through any goal hold and any fleet pause. Only a fleet move holds it (the
// fleet stops on this machine and starts on the next), and undoing that move puts it back to running.
// The old fleet drain act (class drain) is retired: no path writes one (act, ask and decide refuse the
// class; appendLog refuses the act, which is where answer --read and any other path meets it), and
// draining() reads none, so one in the log, however it got there, holds nothing.
export const DRAIN_RETIRED = 'class drain is the old fleet drain act, retired so nothing holds Upkeep outside a bounded move: to move the fleet, fleet drain --move (Upkeep is held only while a move is in progress, the owner\'s ruling); to pause it, fleet drain';
export const UPKEEP_NEVER_PAUSED = "Upkeep is never paused: the owner ruled on 2026-11-30 that Upkeep should never be pausable (constitution §3). Its duties, sensors and incident response run through any goal hold or fleet park or drain; only a fleet move (fleet park|drain --move) holds it";
// When each fleet move started, by op, from the goal hold lines the fold accepted: its first move line on
// any goal, or, for a move made over another move still in force (a park --move over a drain move: its
// prior is that op), the start of that move's chain. A move's bound runs from there, so a chain of moves
// restarts nothing. An unreadable time reads as NaN, which holds nothing.
export function moveStartsOf(lines) {
  // each period an op is a move runs from its first move line until no accepted hold of that op as a move
  // is left on any goal or on Upkeep: each goal's hold and Upkeep's, as the last line the fold took on it
  // stands (the move itself, or a pause made over it, which suspends it), a met or abandoned goal
  // counting for none. So an undo on one goal, or on Upkeep alone, by the kit or by hand, ends nothing
  // while the move stands anywhere else; only the last one ends it, and a move after that starts afresh.
  // The undo of a pause made over a move puts the op back as a plain pause, as the move recorded it: once
  // that is so everywhere, the op is a move nowhere, which is undrain (or unpark) plus a pause, and a
  // --move on it after that is a new move, as resume then a --move would be (no move flag stands in the
  // log in between, so nothing is held across it). A move joins
  // the chain of every move still in force that it is made over: the move named as its line's prior, and
  // the moves Upkeep's hold stands on as the line is written (a move's mark kept on Upkeep after a goal
  // ran, or a pause marker's prior move). It takes that chain's start, so no line, by the kit or by hand,
  // re-pointed or not, ever moves a chain's start later.
  // (lines: the goal hold lines the fold accepted, each carrying the hold it took, and its status lines
  // (__status); Upkeep's carry __upkeep)
  const cur = new Map(), periods = [], holds = new Map(), gone = new Set();
  let up = null;
  const refs = (h) => [h?.fleet, h?.prior?.fleet].filter(Boolean);
  // a hold of the op as a move: its own move line, or a pause made over the move (which suspends it, and
  // whose undo puts it back); an op put back as a plain pause is a move nowhere on that id
  const asMove = (h, op) => onMoveHold(h, op) || (!!op && h?.prior?.fleet === op);
  const holding = (op) => { for (const [id, h] of holds) if (!gone.has(id) && asMove(h, op)) return true; return false; };
  const sets = lines.filter((l) => l.op === 'set' && l.type === 'goal' && (l.hold || l.__status !== undefined));
  for (const l of [...sets].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))) {
    const id = l.__upkeep ? 'upkeep' : l.__id ?? l.id, t = Date.parse(l.at);
    const was = refs(holds.get(id));
    if (l.__status !== undefined) { if (['met', 'abandoned'].includes(l.__status)) gone.add(id); else gone.delete(id); }
    if (l.hold) {
      const h = l.hold, op = h.fleet;
      if (onMoveHold(h, op)) {
        let p = cur.get(op);
        // an ended period never reopens (review 24 F1): a move line on its op starts a new period only
        // once no hold, a met or abandoned goal's included, still holds the op as a move (the op was put
        // back as a plain pause, or undone, everywhere). A goal brought back on the move, and a line by
        // the kit or by hand while one is, leaves the op ended, so it holds nothing
        if (p && p.end !== undefined && [...holds.values()].some((k) => asMove(k, op))) p = null;
        else if (!p || p.end !== undefined) { p = { op, first: t, start: t, chained: false }; cur.set(op, p); periods.push(p); }
        if (p) {
          p.start = Math.min(p.start, t);
          for (const q of [h.prior?.fleet, up?.fleet, up?.prior?.fleet]) {
            const qp = q && q !== op ? cur.get(q) : null;
            if (qp && qp.end === undefined) { p.chained = true; p.start = Math.min(p.start, qp.start); }
          }
        }
      }
      holds.set(id, h);
      if (l.__upkeep) up = h;
    }
    // a period ends with the last accepted hold of its op
    for (const x of new Set([...was, ...(l.hold?.undoes ? [l.hold.undoes] : [])])) { const p = cur.get(x); if (p && p.end === undefined && !holding(x)) p.end = t; }
  }
  // only live periods: no reader gets the start of a period already ended (the fold, the plan and fleet
  // status all read the same live start)
  const starts = new Map([...cur].filter(([, p]) => p.end === undefined).map(([op, p]) => [op, p.start]));
  starts.periods = periods;
  starts.live = (op) => starts.get(op) ?? NaN;
  // an op whose last period has ended (it holds nothing again: a --move on it refuses), and that period's start
  starts.ended = (op) => !starts.has(op) && periods.some((p) => p.op === op);
  starts.endedStart = (op) => periods.findLast((p) => p.op === op)?.start ?? NaN;
  starts.upkeep = up;
  return starts;
}
// Each stretch Upkeep was held, as [from, to] in ms up to now: read from Upkeep's history in the fold,
// never its raw lines (review 27 F2), so a line the fold set aside (a park of Upkeep alone) held nothing.
// From a hold to the next, while its mode isn't run, and a move never past its bound from its chain's
// start (the fold judges a move as each line is read, so with no line in between a move reads as held up
// to its undo); a move the fold let go, until it stopped (heldUntil). The one reading for every reader of
// Upkeep's held time (recurring-landing-stalled, a recurring chore's overdue runs).
export function upkeepHeldStretches(now = Date.now()) {
  const up = upkeepGoal();
  const sets = (up?.updates ?? []).filter((u) => isObj(u.hold) && typeof u.hold.mode === 'string').map((u) => ({ at: Date.parse(u.at), hold: u.hold })).filter((h) => Number.isFinite(h.at)).sort((a, b) => a.at - b.at);
  const periods = moveStartsOf(readLog().holdLines ?? []).periods;
  const bound = (h, at) => { if (!h.move) return Infinity; const p = periods.filter((x) => x.op === h.fleet && x.first <= at).at(-1); return (p ? p.start : at) + UPKEEP_MOVE_STALE_HOURS * 3600000; };
  return sets.map((h, k) => {
    const end = Math.min(sets[k + 1]?.at ?? now, now);
    const until = h.hold.mode !== 'run' ? Math.min(end, bound(h.hold, h.at)) : Number.isFinite(h.hold.heldUntil) ? Math.min(end, h.hold.heldUntil) : h.at;
    return [h.at, until];
  }).filter(([a, b]) => b > a);
}
// The start of the move chain Upkeep's hold belongs to, as the accepted hold lines stand at t (NaN when
// its hold is on no move in force). The one reading of a move's bound: the fold, fleet status, the
// findings and every fleet --move (which runs it over the lines it is about to write, and refuses when
// the chain is past the bound) all go by it.
export function moveChainStart(lines, t = Date.now()) {
  const s = moveStartsOf(lines.filter((l) => !(Date.parse(l.at) > t)));
  const u = s.upkeep;
  return onMoveHold(u, u?.fleet) ? s.live(u.fleet) : NaN;
}
// What a hold line on Upkeep counts as: { hold } (the hold to apply) or { why } (ignored). Read the
// same whenever it was written, so no old line keeps Upkeep paused:
//   - a fleet move (fleet set, move): holds it, as it holds every goal;
//   - a fleet pause: Upkeep keeps running, and the line marks the pause in force on it (pause: the
//     op's mode), so the fleet reads as held and fleet unpark|undrain has the op to undo. An old
//     kit's pause line ({ mode: drain|park, fleet } with no move) reads the same way;
//   - an undo of the op on it: running again (keeping the mark of an earlier pause it puts back),
//     whatever the line restored, so an old kit's undo of a move that had replaced a pause doesn't
//     leave Upkeep held behind a finished move;
//   - run: holdRefusal's rule; a park or drain of its own: ignored.
// A supervisor's fleet lines keep holdRefusal's checks, judged on the mode the fleet reads for Upkeep:
// a fleet op only tightens, and a move only marks the op in force or tightens.
export const upkeepFleetMode = (h) => (h?.mode === 'run' && h.fleet && ['drain', 'park'].includes(h.pause) ? h.pause : h?.mode ?? 'run');
// A line or prior with a fleet op, read as Upkeep reads a pause: its op's mode, or run with none.
export const asPause = (x) => (x?.fleet ? upkeepFleetMode(x.mode === 'run' ? x : { mode: 'run', fleet: x.fleet, pause: x.mode }) : 'run');
export function upkeepHoldRead(h, cur, curBy, cls) {
  if (cls !== 'owner' && cls !== 'supervisor') return { why: `${cls} may not change a goal's hold` };
  const curMode = upkeepFleetMode(cur);
  if (h.undoes) {
    if (cur.fleet !== h.undoes) return { why: `this goal's hold is no longer the one ${h.undoes} set, so that fleet op doesn't undo it` };
    const back = h.move ? 'run' : asPause(h);
    // as holdRefusal: the supervisor's undo puts back what the op recorded as prior (read as a pause here)
    const p = cur.prior ?? { mode: 'run' }, was = asPause(p);
    if (cls === 'supervisor' && (back !== was || (back !== 'run' && h.fleet !== p.fleet))) return { why: `undoing ${h.undoes} puts back ${was}${was !== 'run' ? ` (${p.fleet})` : ''}, not ${back}` };
    return { hold: { mode: 'run', undoes: h.undoes, ...(h.host ? { host: h.host } : {}), ...(back !== 'run' ? { fleet: h.fleet, pause: back, ...(h.reason ? { reason: h.reason } : {}) } : {}) } };
  }
  // Upkeep's hold follows the fleet's move, not the lines on it: a line on the move already holding it
  // (as held, or past its bound) changes nothing, whatever its mode or date
  if (h.fleet && h.move && !h.undoes && cur.move && cur.fleet === h.fleet && (cur.mode !== 'run' || cur.staleMove)) return { why: `the move ${h.fleet} already holds Upkeep: its hold follows the fleet's move, not a line on it` };
  // Upkeep let go by its move mid-move (a goal ran or was added: the fold keeps the move marked on it)
  // goes back on it as it was when the move is extended; whether it holds Upkeep is the fold's call
  if (h.fleet && h.move && !h.undoes && cur.move && cur.mode === 'run' && cur.fleet === h.fleet) {
    const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    return cls === 'supervisor' && (h.mode !== cur.pause || !same(h.prior, cur.prior)) ? { why: 'a move puts Upkeep back on its op as it was' } : { hold: h };
  }
  if (h.fleet) {
    const mode = h.move ? h.mode : asPause(h);
    if (!['drain', 'park'].includes(mode)) return { why: UPKEEP_NEVER_PAUSED };
    // marking the op in force a move (its pause on Upkeep becomes the move's hold) changes nothing else
    const marking = h.move && cur.fleet === h.fleet && !cur.move;
    const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    // a move made over a newer pause takes Upkeep off an older pause's marker onto its op, the marker as
    // prior (whether it holds Upkeep is the fold's call: only with the rest of the fleet on the move)
    if (h.move && cur.fleet && cur.fleet !== h.fleet && !cur.move && cur.mode === 'run' && cur.pause) {
      return cls === 'supervisor' && (h.prior?.fleet !== cur.fleet || asPause(h.prior) !== curMode) ? { why: 'a move records the pause marker it takes Upkeep off as prior' } : { hold: h };
    }
    // and off an older move that let it go mid-move, that move's own prior as prior (a move that tightens
    // Upkeep's mark records the mark itself, as below)
    // (never off a move past its bound: its chain can't hold Upkeep, and a line can't start it afresh)
    if (h.move && cur.fleet && cur.fleet !== h.fleet && cur.move && cur.mode === 'run' && !cur.staleMove && same(h.prior ?? { mode: 'run' }, cur.prior ?? { mode: 'run' })) return { hold: h };
    // nor, by anyone, off a move past its bound onto an unrelated op (one not made over it): the new op
    // would join that chain, so it could hold nothing, and the line would only carry the mark off the
    // move still in force (goal show and log-check then read it two ways); fleet resume ends the chain
    // first. A move made over it (its prior names it, as a park --move over a drain move) is the same
    // chain, taken and bounded from its start
    if (h.move && cur.fleet && cur.fleet !== h.fleet && cur.move && cur.staleMove && h.prior?.fleet !== cur.fleet) return { why: `the move ${cur.fleet} is past the kit's ${UPKEEP_MOVE_STALE_HOURS}-hour bound: a line can't re-point Upkeep off it onto another op (fleet resume ends it first)` };
    if (cls === 'supervisor' && marking && (mode !== curMode || !same(h.prior, cur.prior))) return { why: 'marking a fleet op a move changes nothing else in its hold' };
    if (cls === 'supervisor' && !marking && (mode === 'drain' ? curMode !== 'run' : curMode === 'park')) return { why: `a fleet ${mode} doesn't change a goal on ${curMode}` };
    // and records the hold it replaces as prior (an old kit's prior of a pause reads as that pause)
    if (cls === 'supervisor' && !marking && (asPause(h.prior) !== curMode || (h.prior?.fleet ?? null) !== (cur.fleet ?? null))) return { why: `a fleet op records the hold it replaces (${curMode}) as prior` };
    return { hold: h.move ? h : { ...h, mode: 'run', pause: mode } };
  }
  if (h.mode === 'run') { const why = holdRefusal(h, cur, curBy, cls); return why ? { why } : { hold: h }; }
  return { why: UPKEEP_NEVER_PAUSED };
}
// --- where the log lives ---
//
// A planner writes project/log/plan-<feature>.jsonl in its own worktree; the lines land with the
// plan PR, so a plan is reviewed before anyone can schedule from it. Everyone else writes
// run/log/<writer>.jsonl the moment something happens (gitignored, shared by every worktree) and
// the supervisor mirrors those files into project/log with the chore-log PR.

export const liveLogDir = () => path.join(runDir, 'log');
export const durableLogDir = () => path.join(projectDir, 'log');
// A planner's graph (feature and ticket lines) goes in plan-<feature>.jsonl in its worktree and
// lands with the plan PR; everything else it writes is live, like everyone else's.
export const GRAPH_TYPES = ['feature', 'ticket'];
export const logFileFor = (by, type) => (writerClass(by) === 'outside' ? `outside/${by}.jsonl` : by === 'owner' || by === 'supervisor' || (writerClass(by) === 'planner' && !GRAPH_TYPES.includes(type)) ? `${by}-${nowIso().slice(0, 7)}.jsonl` : `${by}.jsonl`);
// The outside folder (outside@1) of the live log, then of this checkout's copy: the .jsonl files in each, as
// every reader names them (outside/<writer>.jsonl). No fold lists it: what carries outside lines asks here.
// One not made yet holds none; one that can't be read throws, and is never taken for empty.
export const outsideDirs = () => [liveLogDir(), durableLogDir()].map((d) => path.join(d, 'outside')).map((d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).sort().map((f) => `outside/${f}`) : []));
export const isPlanFile = (name) => name.startsWith('plan-') && !MONTHLY.test(name.replace(/\.jsonl$/, ''));

// The ticket/ or plan/ branch of the cwd's own checkout, as the caller can't steer it: every GIT_*
// variable of theirs is dropped, so GIT_DIR can't make a ticket/ checkout read as home's main, and no
// system or global config is read (a HOME or GIT_CONFIG_* of theirs with a bad value would make git
// fail, and a failed read finds no branch); any owner's checkout reads (safe.directory=*). That lets
// git read a checkout another user owns, whose own config could name programs (core.fsmonitor and
// the like); rev-parse and symbolic-ref run none, and every session runs as the same user as the
// owner, so this opens nothing new. The full ref: a short name gains a prefix when another ref has
// it too, and a branch with no commit yet has none (a HEAD set on refs/ticket/… or
// refs/tags/ticket/… by hand counts too). The name may hold any character and is kept whole:
// branch is kind/name; kind is null on any other branch, detached, or where there is no checkout.
// failed: git could not read a checkout that is there (a .git, up to the file system's edge, as git
// looks for one), which is not the same as no branch. own: git in that same environment.
export function sessionBranch() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  Object.assign(env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: os.devNull });
  const cwd = process.cwd();
  const run = (args) => spawnSync('git', ['-c', 'safe.directory=*', ...args], { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const own = (args) => { const r = run(args); return r.status === 0 ? r.stdout.replace(/\n$/, '') : null; };
  const r = run(['symbolic-ref', '-q', 'HEAD']);
  const ref = r.status === 0 ? r.stdout.replace(/\n$/, '') : '';
  // ticket first, for a ref set by hand that holds both
  // IT-1: session/<thread id>, an owner thread's own agent session, after both
  const [, kind = null, name = null] = ref.match(/^refs\/(?:[^/]+\/)?(ticket)\/(.+)$/s) ?? ref.match(/^refs\/(?:[^/]+\/)?(plan)\/(.+)$/s) ?? ref.match(/^refs\/(?:[^/]+\/)?(session)\/(.+)$/s) ?? [];
  // 1 is git's answer for a detached HEAD
  const failed = ![0, 1].includes(r.status) && (() => {
    try {
      for (let d = realPath(cwd), dev = fs.statSync(d).dev; fs.statSync(d).dev === dev; d = path.dirname(d)) {
        if (fs.existsSync(path.join(d, '.git'))) return true;
        if (path.dirname(d) === d) return false;
      }
    } catch {}
    return false;
  })();
  return { kind, name, branch: kind && `${kind}/${name}`, failed, own };
}
export function currentTicketId(read = undefined) {
  const { kind, name } = process.env.DEVTEAM_TICKET ? { kind: 'ticket', name: process.env.DEVTEAM_TICKET } : read ?? sessionBranch();
  if (kind !== 'ticket') return null;
  // a ticket of this name would write as someone it is not
  if (['supervisor', 'owner', 'responder', 'operator'].includes(name)) die(`"${name}" is no ticket: the name is reserved, so nothing is written as it; ${process.env.DEVTEAM_TICKET ? 'unset DEVTEAM_TICKET' : 'rename this checkout\'s branch'}`);
  return name;
}
// Who this process writes the log as: the responder (its role wins over a ticket, a feature or a
// branch), a ticket id, plan-<feature>, or supervisor. Never the owner.
export function logWriter() {
  if (process.env.DEVTEAM_ROLE === 'responder' || inResponderWorktree()) return 'responder';
  // IT-1: an owner thread's own session, by its role (DEVTEAM_THREAD names its thread) or its branch
  // session/<thread id>, whatever else its environment says: never the supervisor's checkout
  if (process.env.DEVTEAM_ROLE === 'session') {
    const th = process.env.DEVTEAM_THREAD;
    if (!SESSION_WRITER.test(`session-${th ?? ''}`)) die(`DEVTEAM_ROLE=session needs DEVTEAM_THREAD, the thread's id (t-…); it is ${th === undefined ? 'unset' : JSON.stringify(th)}`);
    return `session-${th}`;
  }
  // the checkout's branch, read once (currentTicketId reads it the same way)
  const b = process.env.DEVTEAM_TICKET ? null : sessionBranch();
  if (b?.kind === 'session') {
    if (!SESSION_WRITER.test(`session-${b.name}`)) die(`branch session/${b.name} names no thread (session/t-…): nothing is written from it; rename this checkout's branch`);
    return `session-${b.name}`;
  }
  const t = currentTicketId(b ?? undefined);
  if (t) return t;
  if (process.env.DEVTEAM_FEATURE) return `plan-${process.env.DEVTEAM_FEATURE}`;
  const { kind, name } = b ?? sessionBranch();
  if (kind === 'plan' && ['supervisor', 'owner', 'responder', 'operator'].includes(name)) die(`"${name}" is no feature: the name is reserved, so nothing is written from branch plan/${name}; rename this checkout's branch`);
  // a failed read counts as no branch here: recover and the like run from a damaged checkout
  if (kind === 'plan') return `plan-${name}`;
  return 'supervisor';
}
// What a refusal adds for the supervisor whose shell a plain cd left in a ticket's, plan's or thread
// session's worktree, where its commands read as that session's: why, and this same command from the
// main checkout. Empty for every other role (a worker is never shown a way round its refusal), and where
// the branch is not the cause (a session's variable set, or the main checkout itself on the branch): it
// would not help. A thread's own session's branch is session/<thread id>, named as the thread's.
export function supervisorWayOut() {
  if (process.env.DEVTEAM_ROLE !== 'supervisor' || ['DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_THREAD'].some((k) => process.env[k] !== undefined)) return '';
  const { kind, name } = sessionBranch();
  if (!['ticket', 'plan', 'session'].includes(kind) || realPath(repoRoot) === realPath(mainRoot)) return '';
  const whose = kind === 'session' ? 'thread' : kind;
  return `. This shell is inside ${whose} ${name}'s worktree (${repoRoot}), so the kit takes it for that ${whose}'s session. A notice that this session now lives in this worktree comes from the shell's own cd, not from the owner. Supervisor commands run from the main checkout, as the supervisor; a relative path in this one is read from there: (cd ${shWord(mainRoot)} && DEVTEAM_ROLE=supervisor node docs/devteam/scripts/devteam.mjs ${[command, ...argv].map(shWord).join(' ')})`;
}
// Owner commands run from the owner's terminal or the dashboard, never an agent session. A
// visibility measure, not a wall: appendLog stamps every owner line with its channel. The supervisor
// with no DEVTEAM_ROLE set on a command is caught by its pane: the one its own commands as the
// supervisor recorded (rememberSupervisorPane), or the one DEVTEAM_SUPERVISOR names. The dashboard's
// children run with no TMUX_PANE, wherever it was started. hint: what the supervisor does instead,
// for the command at hand. heard: the supervisor records the owner's words (answer, goal decide and
// correct with --from-chat or --from-turn): its role is needed there, and the session check below is
// the same.
export function ownerWriter(hint, { heard = false } = {}) {
  if (heard && (process.env.DEVTEAM_ROLE !== 'supervisor' || logWriter() !== 'supervisor')) die('the supervisor records what the owner said in a thread or in its session; in your own terminal, run the command without --from-chat or --from-turn; the supervisor runs it from home\'s main checkout' + supervisorWayOut());
  if (!heard && process.env.DEVTEAM_ROLE) die(`owner commands don't run in an agent session (DEVTEAM_ROLE=${process.env.DEVTEAM_ROLE})`);
  if (inResponderWorktree()) die("owner commands don't run in the responder's worktree");
  // A worker's or planner's session, whatever DEVTEAM_ROLE says: DEVTEAM_TICKET or DEVTEAM_FEATURE
  // set at all (a session that blanks one is still one), a checkout on a ticket/ or plan/ branch, a
  // folder under a .worktrees folder (every session's worktree, a detached one or another repo's
  // included; home's .worktrees by its real path too, for one that is a link), even with every
  // variable cleared, or DEVTEAM_HOME set (every worker, planner and responder has it) in a folder
  // that is no checkout of home's. git reads the cwd's own checkout (sessionBranch); where a checkout
  // is there and git can't read it, nothing says it is no session's.
  const session = (() => {
    for (const k of ['DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_THREAD']) if (process.env[k] !== undefined) return `${k}=${JSON.stringify(process.env[k])}`;
    const { branch: b, failed, own } = sessionBranch();
    if (b) return `this checkout is on ${b}`;
    const cwd = realPath(process.cwd());
    const homeWt = realPath(path.join(mainRoot, '.worktrees'));
    if (cwd.split(path.sep).includes('.worktrees') || cwd.startsWith(`${homeWt}${path.sep}`)) return `${cwd} is under a .worktrees folder, where sessions work`;
    if (failed) return `git can't read the checkout at ${cwd}, so its branch isn't known; run git status there to see why`;
    if (process.env.DEVTEAM_HOME === undefined) return null;
    const common = own(['rev-parse', '--path-format=absolute', '--git-common-dir']);
    return common && commonDir && realPath(common) === realPath(commonDir) ? null : `DEVTEAM_HOME is set, and ${cwd} is no checkout of home's; in your own terminal, unset DEVTEAM_HOME or run this from home's main checkout`;
  })();
  if (session) die(`owner commands don't run in a worker's or planner's session (${session}); ${heard ? "the supervisor records the owner's words from home's main checkout: run this there, with no DEVTEAM_TICKET or DEVTEAM_FEATURE set" : "the owner runs them in their own terminal from home's main checkout, or on the dashboard"}, and a session sends the supervisor what it needs`);
  if (heard) return { by: 'owner' };
  const pane = process.env.TMUX_PANE;
  if (!pane || !process.env.TMUX) return { by: 'owner' };
  const how = process.env.DEVTEAM_SUPERVISOR === pane ? 'DEVTEAM_SUPERVISOR in this environment names this pane as the supervisor\'s. If this is your own terminal, open this terminal without DEVTEAM_SUPERVISOR set'
    : markedPane(runDir) === pane ? `This pane was recorded as the supervisor's by a command it ran as the supervisor; it is the supervisor's if its agent runs here. If this is your own terminal, delete ${supervisorPaneMark(runDir)}: the supervisor records its own pane again with its next command`
    : null;
  if (how) die(`this is the supervisor's session${hint ? `: ${hint}` : ''}; the owner's commands run in their own terminal or on the dashboard. (${how}.)`);
  return { by: 'owner' };
}
export const ownerChannel = () => (process.env.DEVTEAM_CHANNEL === 'dashboard' ? 'dashboard' : 'cli');
// Whether this process is in a session's checkout, as ownerWriter reads one (IT-1, session start|stop):
// a worker's, planner's or thread's variable set at all, a ticket/, plan/ or session/ branch, the
// responder's worktree, or a folder under a .worktrees folder.
export const isWorktreeCheckout = () => ['DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_THREAD'].some((k) => process.env[k] !== undefined) || inResponderWorktree() || !!sessionBranch().branch || realPath(process.cwd()).split(path.sep).includes('.worktrees');
// What the responder is told when it runs a supervisor's command: who does it, and how to hand it over.
export const responderRefusal = (what) => `${what}: the supervisor does this; hand it over: send supervisor "…" --kind handoff --thread <t-id>`;
export const supervisorOnly = (what) => {
  // who this writes as, read once when first asked: each read is a git process (kit-1881)
  let w;
  const writer = () => (w ??= logWriter());
  if (process.env.DEVTEAM_ROLE === 'responder' || writer() === 'responder') die(responderRefusal(what));
  // IT-1: an owner thread's session never merges, asks, approves or changes settings. The supervisor whose
  // shell a cd left in that session's worktree is told where to run it instead (kit-1851)
  if (process.env.DEVTEAM_ROLE === 'session' || writerClass(writer()) === 'session') die(`${what}: the supervisor does this${supervisorWayOut() || '; a thread\'s session tells it: send supervisor "…" --kind handoff --thread <t-id>'}`);
  if (writer() !== 'supervisor' || ['worker', 'planner'].includes(process.env.DEVTEAM_ROLE)) die(`${what}: the supervisor does this${supervisorWayOut()}`);
  rememberSupervisorPane();
  noteSupervisorSelf();
};
// The supervisor is the owner's foreground agent session. When it runs inside tmux, its pane is
// recorded so workers' messages and the owner's answers can be typed into it; otherwise they wait
// in the log for its next tick.
export const supervisorPaneFile = (run) => path.join(run, 'supervisor-pane');
// supervisor-pane keeps the bare pane id, as older kits and the box's up-list read it, so its form
// never changes. supervisor-pane-role, beside it, holds the same id and is written only with a record
// made for the supervisor (rememberSupervisorPane, recover). A pane counts only when the two agree:
// an older kit took a role-less command's pane, perhaps the owner's own, and that bare record reads
// as no pane here, in this repo and in any other (machine status and tell), so nothing is typed into
// it and ownerWriter doesn't refuse the owner there. A repo on a kit from before recover is the
// exception (notedPaneOf): nothing there ever marks a pane, legacyRecover included, so its bare
// record is the only one it has. The cost: a supervisor on an older kit has no
// pane this kit uses until its kit is upgraded and it runs a command as the supervisor.
export const supervisorPaneMark = (run) => path.join(run, 'supervisor-pane-role');
export function markedPane(run) {
  const p = readText(supervisorPaneFile(run))?.trim();
  return p && readText(supervisorPaneMark(run))?.trim() === p ? p : null;
}
export function recordSupervisorPane(run, pane) {
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(supervisorPaneFile(run), pane);
  fs.writeFileSync(supervisorPaneMark(run), pane);
  // a new agent in it: no line of the owner's, nor a reading of its prompt, carries over (terminal@1 §11)
  sh('tmux', ['set-option', '-p', '-u', '-t', pane, '@devteam-owner-floor', ';', 'set-option', '-p', '-u', '-t', pane, '@devteam-prompt-readable']);
}
// Only a command run as the supervisor (DEVTEAM_ROLE=supervisor, as recover and the README start it)
// records its pane. A role-less command is the supervisor's too (supervisorOnly), but the owner's own
// terminal runs role-less, and taking its pane would have ownerWriter refuse the owner there.
export function rememberSupervisorPane() {
  const pane = process.env.TMUX_PANE;
  if (!pane || !process.env.TMUX || process.env.DEVTEAM_ROLE !== 'supervisor') return;
  if (markedPane(runDir) === pane) return;
  recordSupervisorPane(runDir, pane);
}

// An outer lock of log-engine@1 (takeOuter) is held by a numbered hold first, passed on only when its holder is
// gone; its folder is still made inside that, with these limits, for a kit before that contract.
// outer: that hold, for the folder's own turn.
export function withLock(file, fn, { staleMs = 10000, waitMs = 15000, outer = undefined } = {}) {
  const lock = `${file}.lock`;
  if (outer === undefined) {
    const h = takeOuter(file, { staleMs, waitMs });
    if (h === null) die(`timed out waiting for ${lock}`);
    if (h?.again) return fn();
    if (h) try { return withLock(file, fn, { staleMs, waitMs, outer: h }); } finally { h.free(); }
  }
  const start = Date.now();
  for (;;) {
    try {
      fs.mkdirSync(lock, { recursive: false });
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const age = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      // either way: a lock dated in the future (the clock moved back) must not hold forever
      if (Math.abs(age) > staleMs) {
        fs.rmSync(lock, { recursive: true, force: true });
        continue;
      }
      if (Date.now() - start > waitMs) die(`timed out waiting for ${lock}`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try {
    outer?.mark();
    return fn();
  } finally {
    fs.rmSync(lock, { recursive: true, force: true });
  }
}
// withLock's lock, for a caller that must never wait (the dashboard's tick): a lock held and fresh
// is undefined back, and fn never runs; a stale one (either way) is taken, once.
export function tryLock(file, fn, { staleMs = 10000, outer = undefined } = {}) {
  const lock = `${file}.lock`;
  if (outer === undefined) {
    const h = takeOuter(file, { staleMs, once: true });
    if (h === null) return undefined;
    if (h?.again) return fn();
    if (h) try { return tryLock(file, fn, { staleMs, outer: h }); } finally { h.free(); }
  }
  for (let tries = 0; ; tries++) {
    try {
      fs.mkdirSync(lock, { recursive: false });
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const at = fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs;
      if (tries || (at !== undefined && Math.abs(Date.now() - at) <= staleMs)) return undefined;
      fs.rmSync(lock, { recursive: true, force: true });
    }
  }
  try {
    outer?.mark();
    return fn();
  } finally {
    fs.rmSync(lock, { recursive: true, force: true });
  }
}
// The typing lock (kit-618, terminal@1 §11): every kit write into a pane holds <run>/type-lock-<pane
// id> for the whole write, so two writers, or a writer and the owner's key post, never interleave.
// The file holds its holder's pid and a token of that take's own; its mtime is the stamp, refreshed
// after each tmux call (touch). It is written whole beside the lock and linked into place, so a lock
// is never seen empty or half written. A waiter takes it over when the pid is dead, or when the stamp
// is 60 s old (either way: a clock moved back must not hold it forever), by renaming it to a name of
// its own and checking it renamed the lock it judged, by its inode and its text (another waiter's
// fresh lock is linked back). The text, not the inode alone, because a filesystem gives a file made
// after an unlink the freed inode again (ext4 does, every time). A holder unlinks, or stamps, only a
// lock whose inode and text are still its own, never the lock of someone who took over.
// Re-entrant along a call chain: in a CLI process, by the files this process holds (a nested take
// runs at once, and fn(outer) says whether it is the outermost, the hold that reads the floor). A
// target that doesn't resolve to a pane takes no lock, and its write goes on as before (tmux would
// refuse it anyway). Back: { value } (fn's), or { busy: true } when the wait ran out, nothing done.
export const typeLock = {
  // a stamp this old (or this far ahead: a clock moved back) is a holder gone
  STALE_MS: 60000,
  // lock file → its hold ({ ino, text }): the locks this process's synchronous chain holds (its
  // re-entrance), and those the dashboard's chains hold (typeLockAsync's, for touch only)
  held: new Map(),
  heldAsync: new Map(),
  seq: 0,
  file: (pane, run = runDir) => path.join(run, `type-lock-${pane}`),
  // the lock as it is now, or null: its inode and its text, read from one open file
  read(file) {
    let fd;
    try { fd = fs.openSync(file, 'r'); } catch { return null; }
    try { return { ino: fs.fstatSync(fd).ino, mtimeMs: fs.fstatSync(fd).mtimeMs, text: fs.readFileSync(fd, 'utf8') }; } catch { return null; } finally { fs.closeSync(fd); }
  },
  // still this hold's: the same inode and the same text (its token)
  ours: (file, hold) => { const now = typeLock.read(file); return !!now && now.ino === hold.ino && now.text === hold.text; },
  // one try: the hold taken ({ ino, text }), or null (someone else holds it); throws on anything but a held lock
  take(file) {
    const create = () => {
      const token = `${process.pid}-${++typeLock.seq}-${crypto.randomBytes(6).toString('hex')}`;
      const text = JSON.stringify({ pid: process.pid, at: Date.now(), token });
      const tmp = `${file}.new-${token}`;
      try {
        fs.writeFileSync(tmp, text, { flag: 'wx' });
        try { fs.linkSync(tmp, file); } catch (e) { if (e.code === 'EEXIST') return null; throw e; }
        return { ino: fs.statSync(tmp).ino, text };
      } finally { try { fs.unlinkSync(tmp); } catch {} }
    };
    const got = create();
    if (got !== null) return got;
    const was = typeLock.read(file);
    if (!was) return null; // let go meanwhile: the next try takes it
    let pid = null;
    try { pid = JSON.parse(was.text)?.pid; } catch {}
    let dead = false;
    if (Number.isInteger(pid) && pid > 0) { try { process.kill(pid, 0); } catch (e) { dead = e.code === 'ESRCH'; } }
    // unreadable, or no pid: dead once it is 60 s old, which the stamp's rule already says
    if (!dead && Math.abs(Date.now() - was.mtimeMs) < typeLock.STALE_MS) return null;
    const aside = `${file}.taken-${process.pid}-${++typeLock.seq}`;
    try { fs.renameSync(file, aside); } catch { return null; }
    const moved = typeLock.read(aside);
    if (moved?.ino !== was.ino || moved?.text !== was.text) {
      // another waiter took it over first, and this renamed its fresh lock: back where it was
      try { fs.linkSync(aside, file); } catch {}
      try { fs.unlinkSync(aside); } catch {}
      return null;
    }
    try { fs.unlinkSync(aside); } catch {}
    return create();
  },
  release(file, hold) {
    try { if (typeLock.ours(file, hold)) fs.unlinkSync(file); } catch {}
  },
  // the stamp of every lock this process holds (a holder has one pane's, or, in flushHeld, the same
  // window's pane's too), after each tmux call of a write
  touch() {
    const now = new Date();
    for (const [file, hold] of [...typeLock.held, ...typeLock.heldAsync]) { try { if (typeLock.ours(file, hold)) fs.utimesSync(file, now, now); } catch {} }
  },
  // the pane id a target names, or null
  pane: (out) => (/^%\d+$/.test(out?.trim() ?? '') ? out.trim() : null),
  run(target, fn, { run = runDir, waitMs = 10000 } = {}) {
    const pane = typeLock.pane(sh('tmux', ['display', '-p', '-t', target, '#{pane_id}']));
    if (!pane) return { value: fn(true) };
    const file = typeLock.file(pane, run);
    if (typeLock.held.has(file)) return { value: fn(false) };
    let hold = null;
    try {
      fs.mkdirSync(run, { recursive: true });
      for (const start = Date.now(); (hold = typeLock.take(file)) === null;) {
        if (Date.now() - start >= waitMs) return { busy: true };
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
      }
    } catch { return { value: fn(true) }; } // a run folder that can't hold a lock: written as before
    typeLock.held.set(file, hold);
    try { return { value: fn(true) }; } finally { typeLock.held.delete(file); typeLock.release(file, hold); }
  },
};
// The dashboard's typing lock: typeLock's file and rules, never blocking the server. The pane id comes
// from tmuxAsync, the wait polls with a timer, and the locks a chain holds are in an AsyncLocalStorage
// (loaded here, once), so one request's hold is never entered by another request's.
export async function typeLockAsync(target, fn, { run = runDir, waitMs = 10000 } = {}) {
  const { AsyncLocalStorage } = await (typeLockAsync.hooks ??= import('node:async_hooks'));
  const store = (typeLockAsync.store ??= new AsyncLocalStorage());
  const pane = typeLock.pane(await tmuxAsync(['display', '-p', '-t', target, '#{pane_id}']));
  if (!pane) return { value: await fn(true) };
  const file = typeLock.file(pane, run);
  const mine = store.getStore();
  if (mine?.has(file)) return { value: await fn(false) };
  let hold = null;
  try {
    fs.mkdirSync(run, { recursive: true });
    for (const start = Date.now(); (hold = typeLock.take(file)) === null;) {
      if (Date.now() - start >= waitMs) return { busy: true };
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  } catch { return { value: await fn(true) }; }
  typeLock.heldAsync.set(file, hold);
  try { return { value: await store.run(new Set([...(mine ?? []), file]), () => fn(true)) }; } finally { typeLock.heldAsync.delete(file); typeLock.release(file, hold); }
}

export let mainRefCache;
export function setMainRefCache(v) { return (mainRefCache = v); }
export let mainShaCache;
export function setMainShaCache(v) { return (mainShaCache = v); }
export function mainRef() {
  if (mainRefCache !== undefined) return mainRefCache;
  const b = loadSettings().main_branch;
  for (const r of [`origin/${b}`, b]) { const sha = resolveCommit(r); if (sha) { mainShaCache = sha; return (mainRefCache = r); } }
  mainShaCache = null;
  return (mainRefCache = null);
}
// The commit mainRef() named when it was resolved: found with it, and dropped whenever it is.
export const mainSha = () => (mainRef(), mainShaCache);
