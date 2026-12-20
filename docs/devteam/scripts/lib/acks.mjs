/* imports start */
import { DAY } from './base.mjs';
import { SET_ASIDE_REFS } from './questions.mjs';
import { UNATTENDED } from './move-findings.mjs';
import { appendLog } from './log-sync.mjs';
import { argv } from './state.mjs';
import { asList } from './state.mjs';
import { byTime } from './log-sync.mjs';
import { collectMetrics } from './metrics-collect.mjs';
import { die } from './base.mjs';
import { dropLogCache } from './log-sync.mjs';
import { fitRefs } from './questions.mjs';
import { flagNum } from './state.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { isObj } from './canvas-command.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { memo } from './graph.mjs';
import { moveSetting } from './next-moves.mjs';
import { parseArgs } from './state.mjs';
import { questionView } from './log-sync.mjs';
import { questions } from './log-sync.mjs';
import { readJson } from './base.mjs';
import { rest } from './state.mjs';
import { sameAnswer } from './questions.mjs';
import { shq } from './scores.mjs';
import { tickets } from './graph.mjs';
import { writeJson } from './base.mjs';
import { writerClass } from './log.mjs';
/* imports end */
// How many times a finding has been set aside in its current run. A move finding's run is its move's,
// from since, and so is a cover's (a finding a move's covered_by names on its own subject, not *): from
// the latest since of the moves that cover it, as a newer move is a new run (DC3), so acks at one stage
// don't spend the next's budget and a cover set aside for days can't restart its count. Any other's
// starts at the first sign of it (its metrics observation, an ack) after a gap longer than a live
// finding goes unseen (a day between observations, an ack's window, a day more for a slow tick), so one
// that went away and came back starts again. Every finding-ack of its subject counts,
// whoever wrote it: the supervisor's, the owner's (after one, only the owner sets it aside again) and a
// worker's or planner's own (observe --kind finding-ack), so a session can't renew one for the supervisor.
export function ackCount(x, moves, ackWindow, now) {
  const { acksOf, seenOf } = ackIndex();
  const acks = acksOf.get(`${x.kind} ${x.subject}`) ?? [];
  if (!acks.length) return 0;
  const move = ['no-next-move', 'move-owed', 'move-stalled'].includes(x.kind) ? moves.find((m) => `${m.subject} ${m.move}:${m.ref?.id ?? ''}` === x.subject) : null;
  const covers = move ? [] : moves.filter((m) => (m.covered_by ?? []).some((c) => c.subject !== '*' && c.kind === x.kind && String(c.subject) === String(x.subject))).map((m) => Date.parse(m.since)).filter((t) => !Number.isNaN(t));
  let start = move ? Date.parse(move.since) : covers.length ? Math.max(...covers) : NaN;
  if (Number.isNaN(start)) {
    const key = `metrics:${x.kind}:${x.subject}${x.key ? `:${x.key}` : ''}`;
    const seen = [...acks, ...(seenOf.get(key) ?? [])].filter((t) => t <= now).sort((a, b) => b - a);
    const gap = Math.max(DAY, ackWindow) + DAY;
    start = now;
    for (const t of seen) { if (start - t > gap) break; start = t; }
  }
  return acks.filter((t) => t >= start).length;
}
// One pass over the observations per log read: the acks' times by subject, the metrics observations'
// by key (ackCount, moveAcked).
export const ackIndex = () => memo('ack-index', () => {
  const acksOf = new Map();
  const seenOf = new Map();
  const push = (m, k, t) => (m.get(k) ?? m.set(k, []).get(k)).push(t);
  for (const o of logObjects('observation')) {
    if (o.kind === 'finding-ack') push(acksOf, o.subject, Date.parse(o.created_at));
    else if (o.source_key && o.detector === 'metrics' && o.created_by === 'supervisor') push(seenOf, o.source_key, Date.parse(o.created_at));
  }
  return { acksOf, seenOf };
});
// A finding is spent once it has been set aside ack_budget times; one never set aside is never spent,
// so a budget of 0 makes every ack the owner's without raising findings nobody acked.
export const ackSpent = (n, budget) => n > 0 && n >= budget;
// What the supervisor does instead of a fourth ack: act on it, a hold where one covers the finding (a
// ticket's, by its move subject or its own id), or the owner's ack. A goal's or a question's finding,
// or one about the box or a link, has no hold that ends it.
export function pastBudget(x) {
  const id = /^ticket:(\S+) /.exec(x.subject)?.[1] ?? (tickets().has(x.subject) ? x.subject : null);
  const hold = id ? `, hold the ticket with a cause or a date (ticket hold ${id} --reason "<why>" --for <cause>… [--until <YYYY-MM-DD>])` : '';
  return `${x.kind} ${x.subject} has been set aside ${moveSetting('ack_budget')} time(s) already (ack_budget), so the supervisor doesn't set it aside again: act on it (${x.suggestion})${hold}, or ask the owner in the Inbox (ask --acks ${shq(`${x.kind} ${x.subject}`)} [--for-days 1-${OWNER_ACK_DAYS_MAX}] --question "…" --recommendation Yes|No): their own Yes sets it aside for those days (default ${OWNER_ACK_DAYS}) or until it changes, so it isn't asked again meanwhile; in their own terminal, they can (ack --owner)`;
}
// Off the unattended list now, so hello, the hub and box-status drop a finding just set aside
// without waiting for the next metrics run (which leaves an acked finding out anyway).
export function dropUnattended(kind, subject) {
  try { const u = readJson(UNATTENDED()); if (isObj(u) && Array.isArray(u.items)) { const { reply_slow, ...rest } = u; writeJson(UNATTENDED(), { ...(kind === 'reply-slow' ? rest : u), items: u.items.filter((x) => !(isObj(x) && x.kind === kind && x.subject === subject)) }); } } catch {}
}
// The observations a finding's ack cites: the finding's own (observeFindings'), the newest few so the
// line stays under LINE_MAX; the finding's key, in source_ref, joins the rest.
export const findingObsRefs = (key) => logObjects('observation').filter((o) => o.source_key === key && o.detector === 'metrics' && o.created_by === 'supervisor').sort(byTime).slice(-SET_ASIDE_REFS).map((o) => o.id);

// The owner's ruling from the Inbox (ask --acks): a question names one live finding or several, the kit writes
// its Yes and No choices and tells the owner how long a Yes sets it aside. The owner's own Yes writes
// an owner finding-ack (source question, citing the question) that lasts those days, not
// finding_ack_hours, so a finding the owner keeps setting aside isn't asked about again every day.
// It counts only while the question's answer still stands as the owner's Yes (their Yes pick, or an
// answer typed in their own terminal whose leading label is Yes; never chat or a thread, a default, words alone, a reading of them or an answer the question was rewritten after),
// within its days, and while the finding reads as it did when asked (rulingHolds: its detail, but
// for an age, and its severity no higher). The supervisor's own acks and the
// budget are untouched: the owner's line counts in ackCount as every finding-ack does.
// A choice label that offers to set something aside, as a whole: "Set aside", "Set it aside",
// "set-aside" (any case, spacing or hyphens, a closing . or !). A longer label ("Set aside the old
// design", "Set aside for now") is left alone: it says what it sets aside or when, and is the asker's.
export const isSetAsideLabel = (s) => /^set[\s-]+(?:it[\s-]+)?aside[.!]?$/i.test(String(s ?? '').trim());
export const OWNER_ACK_DAYS = 30;
// The findings an --acks question names: one, stored as an object (every question asked before --acks
// took several, and one asked with a single --acks now), or several, stored as a list.
export const acksList = (a) => (isObj(a) ? [a] : Array.isArray(a) ? a.filter(isObj) : []);
export const OWNER_ACK_DAYS_MAX = 90;
// The facts: the detail as it reads, but for its clock: every number with a time unit ("5 min", "3 h",
// "5.3h", "2 d", "4 days", "1 day(s)", "12 minutes") is an age or a wait that ticks, and is masked. On
// the findings whose duration is a measurement (MEASURED_DURATION: a gate's or a test's median, a reply's
// latency, a probe's mean run) nothing is masked. A one-letter unit is lower case only, so "1.2M tokens"
// stays a count. Every other number (a count, a percentage, a severity, an id) is a fact. Where a
// finding's age is its risk, its own threshold shows as a rise in severity (a certificate at 3 days,
// fleet-idle at twice its limit), which ends the ruling (rulingHolds); a countdown asked at its last
// threshold already (COUNTDOWN, asked high) has none left, so its clock is a fact then.
// test/ack-budget.test.mjs probes every finding template the kit writes, clock against measurement.
export const MEASURED_DURATION = new Set(['slow-gate', 'slow-test', 'reply-slow', 'probe-costly']);
export const COUNTDOWN = new Set(['cert-expiring']);
// escaped-defects reads the same whatever its detail says: its subject, the all-time total, changes
// with each new defect, while the detail's window count and retro date change with time alone (a
// defect ageing out, a retro), which must not end the owner's Yes; a Yes given on the older detail
// ("defects found after merge") holds too.
export const ackFacts = (d, kind, severity) => { if (kind === 'escaped-defects') return 'defects found after merge'; const t = String(d ?? '').replace(/\s+/g, ' ').trim(); return MEASURED_DURATION.has(kind) || (COUNTDOWN.has(kind) && severity === 'high') ? t : t.replace(/\b\d+(?:\.\d+)?\s?(?:ms|s|m|h|d|w|[Ss]ecs?|[Ss]econds?|[Mm]ins?|[Mm]inutes?|[Hh]rs?|[Hh]ours?|[Dd]ays?|[Ww]eeks?|[Mm]onths?)(?:\(s\))?(?![\w%])/g, '#t'); };
export const SEV_RANK = { low: 0, medium: 1, high: 2 };
// A finding as the owner's ruling still covers it: what it says reads the same (ackFacts), and its
// severity (as raised, before the ack budget's raise: x.base) is no higher than when asked.
export const rulingHolds = (r, x) => {
  if (!r || r.facts !== ackFacts(x.detail, x.kind, r.severity)) return false;
  const now = x.base ?? x;
  if ((SEV_RANK[now.severity] ?? 2) > (SEV_RANK[r.severity] ?? 0)) return false;
  return !(typeof now.sev === 'number' && typeof r.sev === 'number' && now.sev > r.sev);
};
// The owner's answer to an --acks question, as a Yes: their own pick, or the leading label of an
// answer from their own terminal. Never chat or a thread (answer refuses those on an --acks question):
// there the supervisor types the answer, and the owner's Yes is the owner's alone, as recurring-edit's is.
export const ownerSaysYes = (v) => {
  if (v?.status !== 'answered' || v.rewritten || v.answered_by !== 'owner' || ['chat', 'thread'].includes(v.channel)) return false;
  const label = v.in_words === false ? v.choice : v.in_words === null ? String(v.answer ?? '').split(' — ')[0] : null;
  return typeof label === 'string' && sameAnswer(label, 'Yes');
};
// An owner finding-ack from a question, while it holds: { until, facts, question }, else null.
export function ownerRuling(o, now = Date.now()) {
  if (o?.kind !== 'finding-ack' || o.source !== 'question' || writerClass(o.created_by) !== 'owner') return null;
  const q = logGet(Array.isArray(o.refs) ? o.refs[0] : null);
  if (q?.type !== 'question') return null;
  const v = questionView(q);
  // the finding of this ack among those the question names
  const a = acksList(v.acks).find((x) => `${x.kind} ${x.subject}` === o.subject);
  if (!a || !ownerSaysYes(v)) return null;
  const days = Number.isInteger(a.days) ? Math.min(Math.max(a.days, 1), OWNER_ACK_DAYS_MAX) : OWNER_ACK_DAYS;
  const until = Date.parse(o.created_at) + days * DAY;
  if (!(now < until) || Date.parse(o.created_at) < Date.parse(v.answered_at)) return null;
  // only the owner's latest word counts: a later --acks question on the same finding, open or answered
  // (a No to a worse reading included), undoes this one; a later Yes writes its own ack
  if (logObjects('question').some((x) => x.id !== q.id && acksList(x.acks).some((y) => y.kind === a.kind && y.subject === a.subject) && String(x.created_at) > String(q.created_at) && ['open', 'answered'].includes(questionView(x).status))) return null;
  return { until: new Date(until).toISOString(), facts: ackFacts(a.detail, a.kind, a.severity), severity: a.severity, ...(typeof a.sev === 'number' ? { sev: a.sev } : {}), question: q.id };
}
// Each time flag k is given, its values (parseArgs keeps only the last): ['--acks', 'a', 'b', '--acks', 'c']
// reads [['a', 'b'], ['c']]. A bare --k is one empty list.
export const flagEach = (k) => {
  const dash = argv.indexOf('--');
  const own = dash === -1 ? argv : argv.slice(0, dash);
  const each = [];
  for (let i = 0; i < own.length; i++) {
    if (own[i] !== `--${k}` && !own[i].startsWith(`--${k}=`)) continue;
    let j = i + 1;
    while (j < own.length && !own[j].startsWith('--')) j++;
    each.push(asList(parseArgs(own.slice(i, j)).flags[k]).map(String));
  }
  return each;
};
// ask --acks "<finding-kind> <subject>" [--acks "<finding-kind> <subject>"]… [--for-days n]: the
// findings the question names, checked: each is live now, named once, and no other open question asks
// about it. --acks once per finding, or one JSON array of them ('["kind subject","kind subject"]').
// A list of one entry each, in the order named (the question stores one alone as before: acksList).
export function askAcks() {
  if (flags['for-days'] !== undefined && flags.acks === undefined) die('--for-days goes with --acks: how long the owner\'s Yes sets the finding aside');
  if (flags.acks === undefined) return undefined;
  // each --acks is one finding: its words, as flagStr joins them (a bare --acks names none)
  let named = flagEach('acks').map((v) => v.join(' '));
  if (!named.length) named = [flagStr('acks') ?? ''];
  if (named.length === 1 && named[0].trim().startsWith('[')) {
    let parsed;
    try { parsed = JSON.parse(named[0]); } catch { parsed = null; }
    if (!Array.isArray(parsed) || !parsed.length || !parsed.every((x) => typeof x === 'string')) die(`--acks: "${named[0]}" looks like JSON but is not an array of findings; give --acks once per finding (--acks "<kind> <subject>" --acks "<kind> <subject>"), or one JSON array of them ('["<kind> <subject>","<kind> <subject>"]')`);
    named = parsed;
  }
  const days = flags['for-days'] === undefined ? OWNER_ACK_DAYS : flagNum('for-days');
  if (!Number.isInteger(days) || days < 1 || days > OWNER_ACK_DAYS_MAX) die(`--for-days is a whole number of days, 1 to ${OWNER_ACK_DAYS_MAX}`);
  const findings = named.map((n) => { const [kind, ...subj] = String(n).trim().split(/\s+/); return { kind, subject: subj.join(' ').trim() }; });
  if (findings.some((f) => !f.kind || !f.subject)) die('--acks "<finding-kind> <subject>": the finding as metrics prints it (one --acks per finding)');
  const twice = findings.find((f, i) => findings.findIndex((g) => g.kind === f.kind && g.subject === f.subject) !== i);
  if (twice) die(`--acks: ${twice.kind} ${twice.subject} is named twice; name each finding once`);
  const live = collectMetrics(0).findings;
  const open = questions().filter((x) => x.status === 'open');
  return findings.map(({ kind, subject }) => {
    const x = live.find((y) => y.kind === kind && String(y.subject) === subject);
    if (!x) die(`--acks: no current finding ${kind} "${subject}" (devteam.mjs metrics lists them; one already set aside is under acknowledged in metrics --json)`);
    const asking = open.find((q) => acksList(q.acks).some((a) => a.kind === kind && a.subject === subject));
    if (asking) die(`--acks: ${asking.id} already asks the owner about ${kind} ${subject}; wait for its answer, or withdraw it first`);
    const base = x.base ?? x;
    return { kind, subject, detail: String(x.detail ?? ''), severity: base.severity, ...(typeof base.sev === 'number' ? { sev: base.sev } : {}), days, ...(x.ack_spent && base.severity !== x.severity ? { spent: true } : {}) };
  });
}
// The owner's answer to an --acks question: their Yes sets each finding it names aside (ownerRuling),
// one owner finding-ack apiece, if it is still live and reads as it did when asked; a No keeps them
// all up. What to tell them, or null when nothing was asked.
export function ackFromAnswer(id, by) {
  dropLogCache();
  const v = questionView(logGet(id));
  const list = acksList(v.acks);
  if (!list.length) return null;
  if (!ownerSaysYes(v)) return list.length === 1 ? `${list[0].kind} ${list[0].subject} stays up: only a Yes sets it aside` : `${list.map((a) => `${a.kind} ${a.subject}`).join(', ')} stay up: only a Yes sets them aside`;
  const m = collectMetrics(0);
  return list.map((a) => {
    const what = `${a.kind} ${a.subject}`;
    const live = [...m.findings, ...m.acknowledged].find((x) => x.kind === a.kind && String(x.subject) === a.subject);
    if (!live) return `${what} is no longer a finding, so nothing was set aside`;
    if (!rulingHolds({ facts: ackFacts(a.detail, a.kind, a.severity), severity: a.severity, ...(typeof a.sev === 'number' ? { sev: a.sev } : {}) }, live)) return `${what} changed since it was asked (now ${live.base?.severity ?? live.severity}: ${live.detail}), so nothing was set aside: it is asked about again as it is now`;
    const key = `metrics:${a.kind}:${a.subject}`;
    const fields = { type: 'observation', source: 'question', kind: 'finding-ack', subject: what, detail: `the owner's Yes to ${id}`, source_ref: key };
    // the question first, always: ownerRuling reads it there
    const line = appendLog({ ...fields, refs: [id, ...fitRefs({ ...fields, question: id }, findingObsRefs(key))] }, by);
    dropUnattended(a.kind, a.subject);
    const days = Number.isInteger(a.days) ? Math.min(Math.max(a.days, 1), OWNER_ACK_DAYS_MAX) : OWNER_ACK_DAYS;
    return `${line.id}: ${what} set aside for ${days} day(s), until ${new Date(Date.parse(line.at) + days * DAY).toISOString().slice(0, 10)}, or until what it says changes or it grows more severe`;
  }).join('; ');
}
