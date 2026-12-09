/* imports start */
import path from 'node:path';
import { ACK_BY_MAX_DAYS } from './next-moves.mjs';
import { DAY } from './base.mjs';
import { RECENT_DAYS } from './reviews.mjs';
import { THREAD_SESSION_TARGETS } from './metrics.mjs';
import { ackCount } from './metrics.mjs';
import { appendLog } from './log-sync.mjs';
import { collectMetrics } from './metrics.mjs';
import { correctionOf } from './log-sync.mjs';
import { die } from './base.mjs';
import { dropUnattended } from './metrics.mjs';
import { escapeRe } from './box-pins.mjs';
import { findingObsRefs } from './metrics.mjs';
import { fitRefs } from './questions.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { freedAt } from './graph.mjs';
import { goalMode } from './holds.mjs';
import { isActive } from './graph.mjs';
import { isObj } from './canvas-command.mjs';
import { isoOf } from './next-moves.mjs';
import { json } from './base.mjs';
import { landedElsewhere } from './graph.mjs';
import { loadSettings } from './settings.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { median } from './base.mjs';
import { mergeShaFor } from './repos.mjs';
import { mergedAt } from './repos.mjs';
import { moveSetting } from './next-moves.mjs';
import { nextMoves } from './next-moves.mjs';
import { nowIso } from './base.mjs';
import { out } from './base.mjs';
import { ownerWriter } from './log.mjs';
import { pastBudget } from './metrics.mjs';
import { positional } from './state.mjs';
import { questions } from './log-sync.mjs';
import { readJson } from './base.mjs';
import { readLog } from './log-sync.mjs';
import { readsAtOneSha } from './base.mjs';
import { rest } from './state.mjs';
import { reviewPasses } from './reviews.mjs';
import { runPath } from './settings.mjs';
import { sha256 } from './lens.mjs';
import { shq } from './scores.mjs';
import { stuckMoveOf } from './next-moves.mjs';
import { supervisorOnly } from './log.mjs';
import { tickets } from './graph.mjs';
import { writePoolRecord } from './spend.mjs';
import { writeStuckDigest } from './next-moves.mjs';
/* imports end */
// ack <finding-kind> <subject> --reason r [--owner] [--next "<move>" --by <time>]: set a metrics finding
// aside for finding_ack_hours. The subject is the finding's, as metrics prints it. A stuck move's finding
// (stuckMoveOf: its move-stalled, or a cover on its own subject) needs --next and --by: the next step and
// when it is due, at most ACK_BY_MAX_DAYS ahead; it is set aside until then (rung 2, kit-297).
export function cmdAck() {
  const [kind, ...subj] = positional;
  const subject = subj.join(' ').trim();
  const reason = flagStr('reason');
  if (!kind || !subject || !reason) die('usage: ack <finding-kind> <subject> --reason "<why it can wait>" [--owner] [--next "<move>" --by <time>]');
  // a worker's or planner's session is never the owner's, whatever DEVTEAM_ROLE says (kit-783): its
  // ack would be recorded as the owner's, and one of a merge commit would never lapse
  const session = ['DEVTEAM_TICKET', 'DEVTEAM_FEATURE'].find((k) => process.env[k]);
  if (flags.owner && session) die(`ack --owner is the owner's: it doesn't run in a worker's or planner's session (${session}=${process.env[session]}); send the supervisor what can wait`);
  // The finding as the last full metrics run raised it (run/cache/findings.json, unattendedHigh), so ack
  // doesn't wait for another run: taken while that run is under a tick old, the log's
  // ticket, feature, goal and act lines are the ones it read, the finding has no ack since, the owner
  // never ruled on it, and a move finding's move is still the one the run saw. Null otherwise.
  const lastRun = () => {
    let c;
    try { c = readJson(path.join(runPath('cache'), 'findings.json')); } catch { return null; }
    if (!isObj(c) || !Array.isArray(c.findings)) return null;
    const x = c.findings.find((f) => isObj(f) && f.kind === kind && f.subject === subject);
    if (!x || typeof x.suggestion !== 'string') return null;
    const tick = (Number(loadSettings().tick_minutes) > 0 ? Number(loadSettings().tick_minutes) : 15) * 60000;
    const age = Date.now() - Date.parse(c.at);
    if (!(age >= 0 && age < tick)) return null;
    if (sha256(readLog().lines.filter((l) => ['ticket', 'feature', 'goal', 'act'].includes(l.type)).map((l) => `${l.id} ${l.op} ${l.at}`).sort().join('\n')) !== c.lines) return null;
    const acks = logObjects('observation').filter((o) => o.kind === 'finding-ack' && o.subject === `${kind} ${subject}`);
    if (acks.length !== x.acks) return null;
    if (acks.some((o) => o.source === 'question')) return null;
    // the budget and the stuck move reuse these moves (memo)
    const moves = nextMoves();
    if (['no-next-move', 'move-owed', 'move-stalled'].includes(kind)) {
      const mv = moves.find((m) => `${m.subject} ${m.move}:${m.ref?.id ?? ''}` === subject);
      if (!mv) return null;
      if (mv.since !== x.since) return null;
    }
    return x;
  };
  // both lookups read git at one sha, in a few git calls; the caches go before anything is written
  const live = readsAtOneSha(() => lastRun() ?? collectMetrics(0).findings.find((x) => x.kind === kind && x.subject === subject));
  if (!live) die(`no current finding ${kind} "${subject}" (devteam.mjs metrics lists them)`);
  const by = flags.owner ? ownerWriter().by : (supervisorOnly('ack'), 'supervisor');
  // --next and --by, both or neither, checked before the budget and the stuck move: one line of at most 200
  // characters, and a time (ISO with Z or an offset, or YYYY-MM-DD for 00:00 UTC) after now and at
  // most ACK_BY_MAX_DAYS ahead. Date.parse alone would read 12/10/2026, or a time with no zone, locally.
  if ((flags.next === undefined) !== (flags.by === undefined)) die(`--next "<move>" and --by <time> go together: the next step for a stuck move's finding, and when it is due (at most ${ACK_BY_MAX_DAYS} days ahead)`);
  let next;
  let until;
  if (flags.next !== undefined) {
    next = flagStr('next') ?? '';
    if (!next.trim() || /[\r\n]/.test(next) || next.length > 200) die('--next is the next step: one line of at most 200 characters, not blank');
    next = next.trim();
    const value = flagStr('by') ?? '';
    const t = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2}))?$/.test(value) ? Date.parse(value) : NaN;
    if (Number.isNaN(t)) die(`--by ${value} isn't a time: give an ISO time (2026-12-10T12:00Z, or with an offset such as +02:00), or YYYY-MM-DD for 00:00 UTC`);
    if (t <= Date.now()) die(`--by ${value} has gone by`);
    if (t > Date.now() + ACK_BY_MAX_DAYS * DAY) die(`--by is at most ${ACK_BY_MAX_DAYS} days ahead: ${value} is further`);
    until = new Date(t).toISOString();
  }
  // the ack budget (collectMetrics): past it, the supervisor acts, holds or asks the owner. Counted
  // here, not read from ack_spent, so a budget of 0 refuses the first ack too.
  if (!flags.owner && ackCount(live, nextMoves(), loadSettings().finding_ack_hours * 3600000, Date.now()) >= moveSetting('ack_budget')) die(pastBudget(live));
  // rung 2: a stuck move's finding is set aside only with the next step and a date, the owner's too;
  // --next and --by set aside nothing else, so a 7-day set-aside never reaches an ordinary finding
  const stuck = stuckMoveOf(kind, subject, nextMoves());
  if (stuck && !next) die(`${kind} ${subject} belongs to a stuck move (${stuck.subject}: ${stuck.words}, rung 2): set it aside only with the next step and a date: ack ${kind} ${shq(subject)} --reason "…" --next "<move>" --by <time> (at most ${ACK_BY_MAX_DAYS} days ahead)`);
  if (next && !stuck) die(`--next and --by set aside a stuck move's finding; ${kind} ${subject} isn't one: ack it with --reason alone`);
  // it cites what it sets aside: the finding's observations (findingObsRefs)
  const key = `metrics:${kind}:${subject}`;
  const refs = findingObsRefs(key);
  const fields = { type: 'observation', source: 'ack', kind: 'finding-ack', subject: `${kind} ${subject}`, detail: reason, source_ref: key, ...(next ? { next, until } : {}) };
  const line = appendLog({ ...fields, refs: fitRefs(fields, refs) }, by);
  dropUnattended(kind, subject);
  // a merge commit's ack never lapses (collectMetrics' lasting(), kit-348), nor an untracked-work
  // one: it is the record that the thing stays (kit-178)
  const forGood = (kind === 'merged-without-merge' && /^[^\s:]+:[0-9a-f]{12}$/.test(subject)) || (kind === 'untracked-work' && /^[a-z]+:\S+$/.test(subject));
  const goodWhy = kind === 'untracked-work' ? 'it is the record that this stays' : 'a merge commit can\'t change';
  if (next) out(`${line.id}: ${kind} ${subject} set aside until ${until} (next: ${next})`);
  else out(`${line.id}: ${kind} ${subject} set aside ${forGood ? `for good: ${goodWhy}` : `for ${loadSettings().finding_ack_hours}h`}`);
}

// Merged tickets (the last 30 days) rated light (S, normal risk, not high uncertainty) whose results
// say otherwise: over three times the median merged cost per point, three or more final-review passes,
// or an escaped defect that names them. What the loop reads to calibrate ratings (supervisor.md §9).
export function misRated(cycles, ts, ticketUsd, POINTS) {
  const now = Date.now();
  const recent = cycles.filter((c) => now - (mergedAt(c.id) ?? 0) < 30 * 86400000);
  const per = (c) => (ticketUsd[c.id] === undefined ? null : ticketUsd[c.id] / (POINTS[ts.get(c.id)?.size] ?? 1));
  const costs = cycles.map(per).filter((x) => x !== null);
  const med = median(costs);
  const passes = reviewPasses();
  const defects = logObjects('observation').filter((o) => o.kind === 'escaped-defect');
  const out = [];
  for (const c of recent) {
    const t = ts.get(c.id);
    if (!t || t.size !== 'S' || t.risk === 'high' || t.uncertainty === 'high') continue;
    const why = [];
    const p = per(c);
    if (med && p !== null && costs.length >= 5 && p > 3 * med) why.push(`cost ${(p / med).toFixed(1)}x the median per point`);
    if ((passes[c.id] ?? 0) >= 3) why.push(`${passes[c.id]} final-review passes`);
    if (defects.some((o) => (o.refs ?? []).includes(c.id) || String(o.subject ?? '') === c.id)) why.push('an escaped defect traced to it');
    if (why.length) out.push({ id: c.id, rated: `S, ${t.risk ?? 'normal'}, ${t.uncertainty ?? 'low'} uncertainty`, why });
  }
  return out;
}
export const EFFICIENCY_WAIT = ['awaiting-word', 'blocked', 'parked', 'starting'];
// How much evidence a finding needs before it speaks: 5 merged tickets for waiting-heavy, 10 first
// passes at a stage for review-churn. The environment can lower them, for tests and a tiny project
// (DEVTEAM_EFFICIENCY_MIN_MERGED, DEVTEAM_CHURN_MIN_PASSES; named in supervisor.md §3, Orient).
// review-churn is the all-time, evidence-floored sibling of the dashboard's weekly tighter-specs
// suggestion (efficiencySuggestions): the same rejections, a longer window and a higher bar.
export const envInt = (k, d) => { const n = Number(process.env[k]); return Number.isInteger(n) && n > 0 ? n : d; };
export const EFF_MIN_MERGED = () => envInt('DEVTEAM_EFFICIENCY_MIN_MERGED', 5);
export const EFF_MIN_PASSES = () => envInt('DEVTEAM_CHURN_MIN_PASSES', 10);
export const TIER_MIN_TICKETS = () => envInt('DEVTEAM_TIER_MIN_TICKETS', 3);
export const EFFICIENCY_OVERHEAD = ['supervisor', 'planning', 'review'];
export function efficiencyOf(m) {
  const split = (o) => {
    const rows = Object.entries(o ?? {}).filter(([k]) => !EFFICIENCY_OVERHEAD.includes(k));
    const total = rows.reduce((a, [, v]) => a + v, 0);
    const waiting = rows.filter(([k]) => EFFICIENCY_WAIT.includes(k)).reduce((a, [, v]) => a + v, 0);
    return { total, waiting, share: total ? waiting / total : null };
  };
  const h = split(m.phase_hours);
  const u = split(m.phase_usd);
  const points = m.cost?.per_point?.points ?? null;
  const rej = (stage) => m.reviews?.by_stage?.[stage]?.rejection_rate ?? null;
  const pct = (x) => (x === null ? null : Math.round(100 * x));
  return {
    wait_hours_pct: pct(h.share),
    wait_usd_pct: pct(u.share),
    hours_per_point: points && m.cycle_hours_total !== undefined ? +(m.cycle_hours_total / points).toFixed(1) : null,
    usd_per_point: m.cost?.per_point?.usd_per_point ?? null,
    first_pass_rejection: { spec: rej('spec'), plan: rej('plan'), final: rej('final') },
    mis_rated: m.mis_rated ?? [],
  };
}

export function cmdMetrics() {
  // Tests only: wait's fail-closed checks (DEVTEAM_TEST_WAIT_FAIL_METRICS) have this child crash or hang
  if (process.env.DEVTEAM_TEST_METRICS_FAIL === 'hang') Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600000);
  if (process.env.DEVTEAM_TEST_METRICS_FAIL) die(`metrics failed (test, pid ${process.pid}) `); // text that changes each run, ending in a space
  const since = flagStr('since') ? Date.parse(flagStr('since')) : 0;
  if (Number.isNaN(since)) die('--since must be a date');
  const m = collectMetrics(since, since);
  // a supervisor's run (wait runs one each cycle) keeps the stuck-work digest, once its output is out;
  // anyone else's only reads
  const digest = () => { if (process.env.DEVTEAM_ROLE === 'supervisor') writeStuckDigest(nextMoves()); };
  if (flags.json) { json(m); digest(); return writePoolRecord(); }
  const kv = (o, unit = '') => Object.entries(o).map(([k, v]) => `${k} ${unit}${v}`).join(', ') || '-';
  // stages in the order work meets them: by_stage's own order follows an unsorted folder listing
  const STAGE_ORDER = ['design', 'graph', 'spec', 'plan', 'contract', 'task', 'final'];
  const rank = (s) => (STAGE_ORDER.includes(s) ? STAGE_ORDER.indexOf(s) : STAGE_ORDER.length);
  const categoryStages = Object.entries(m.reviews.by_stage).filter(([, v]) => v.top_blocking_categories?.length).sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
  out([
    `since: ${m.since ?? 'the beginning'}`,
    `tickets merged: ${m.tickets_merged}; median cycle ${m.cycle_hours.median ?? '-'}h; slowest ${m.cycle_hours.slowest.map((c) => `${c.id} ${c.hours}h`).join(', ') || '-'}`,
    `time by phase (h): ${kv(m.phase_hours)}`,
    `efficiency: waiting ${m.efficiency.wait_hours_pct ?? '-'}% of ticket hours, ${m.efficiency.wait_usd_pct ?? '-'}% of ticket dollars; ${m.efficiency.hours_per_point ?? '-'}h and $${m.efficiency.usd_per_point ?? '-'} per point; mis-rated ${m.efficiency.mis_rated.length}`,
    `cost by phase: ${kv(m.phase_usd, '$')}; total $${m.cost.usd_total}; per merged ticket ${m.cost.usd_per_merged_ticket === null ? '-' : `$${m.cost.usd_per_merged_ticket}`}`,
    `gates (median): ${m.gates.gates.map((g) => `${g.gate} ${g.median_seconds}s (fail ${Math.round(g.fail_rate * 100)}%)`).join(', ') || '-'}`,
    `first-pass rejection: ${Object.entries(m.reviews.by_stage).map(([k, v]) => `${k} ${v.rejected}/${v.first_passes}${v.self_checked ? ` (self-checked ${v.self_checked.rejected}/${v.self_checked.first_passes}; unchecked ${v.unchecked.rejected}/${v.unchecked.first_passes})` : ''}${v.last_7d?.first_passes ? ` (last ${RECENT_DAYS} days ${v.last_7d.rejected}/${v.last_7d.first_passes})` : ''}${m.since && v.undated ? ` (${v.undated} undated left out)` : ''}`).join(', ') || '-'}; false positives ${m.reviews.false_positive_rate ?? '-'}`,
    `approvals (checked / --no-selfcheck / before the check): ${Object.entries(m.approvals.by_stage).map(([k, v]) => `${k} ${v.checked}/${v.skipped}/${v.unrecorded}${v.last_7d.checked + v.last_7d.skipped ? ` (last ${RECENT_DAYS} days ${v.last_7d.checked}/${v.last_7d.skipped})` : ''}`).join(', ')}`,
    `review requests (self-checked / --no-selfcheck): ${Object.entries(m.approvals.review_requests.by_stage).map(([k, v]) => `${k} ${v.checked}/${v.skipped}${v.last_7d.checked + v.last_7d.skipped ? ` (last ${RECENT_DAYS} days ${v.last_7d.checked}/${v.last_7d.skipped})` : ''}`).join(', ')}`,
    `blocking categories (first passes): ${categoryStages.map(([k, v]) => `${k} ${v.top_blocking_categories.slice(0, 3).map((c) => `${c.category} ${c.count}`).join(', ')}`).join('; ') || '-'}`,
    `messages: ${m.messages.still_open} of ${m.messages.expecting_reply} awaiting reply; median reply ${m.messages.median_reply_minutes ?? '-'} min`,
    `owner questions: ${m.owner_questions.open} open of ${m.owner_questions.asked}; median answer ${m.owner_questions.median_answer_hours ?? '-'}h; answer rate (14d) ${m.owner_questions.answer_rate_14d ?? '-'}`,
    `escaped defects: ${m.escaped_defects}`,
    ...(m.latency ? [`reply latency, p50/p90 s (n), 7 days | 24 h: ${['first_reply_s', 'real_reply_s', 'to_pane_s', 'pane_to_first_s', 'handoff_s', 'note_round_s', 'answer_to_act_s'].map((k) => { const w = (x) => (x.n ? `${x.p50}/${x.p90} (${x.n})` : '-'); return `${k.replace(/_s$/, '').replace(/_/g, ' ')} ${w(m.latency[k].d7)} | ${w(m.latency[k].h24)}`; }).join('; ')}; slow first replies ${m.latency.slow_turns.slow} of the last ${m.latency.slow_turns.of} (over ${m.latency.budgets.first_reply_s} s, the supervisor's ${m.latency.budgets.supervisor_first_reply_s} s)`] : []),
    ...(m.latency?.thread_sessions && (m.latency.thread_sessions.warm.n || m.latency.thread_sessions.cold.n) ? [`thread sessions' first reply, p50/p90 s (n) over the last 50: warm ${(({ p50, p90, n }) => (n ? `${p50}/${p90} (${n})` : '-'))(m.latency.thread_sessions.warm)} (target ${THREAD_SESSION_TARGETS.warm.p50}/${THREAD_SESSION_TARGETS.warm.p90}); cold start or resume ${(({ p50, p90, n }) => (n ? `${p50}/${p90} (${n})` : '-'))(m.latency.thread_sessions.cold)} (target ${THREAD_SESSION_TARGETS.cold.p50}/${THREAD_SESSION_TARGETS.cold.p90})`] : []),
    '',
    m.findings.length ? 'findings:' : 'findings: none',
    ...m.findings.map((x) => `  [${x.severity}] ${x.kind}: ${x.subject} (${x.detail}) -> ${x.ack_spent ? `set aside ${moveSetting('ack_budget')} time(s) already (ack_budget): act on it, hold it, or ask the owner; ` : ''}${x.suggestion}`),
  ].join('\n'));
  digest();
  writePoolRecord();
}

// What a hold waits on, read from one entry of a ticket's held_for or a goal's hold_for (design
// every-wait-names-its-cause-and-every-put, the cause table): { form, id, state, since, holder_subject },
// or null for a string in no known form (until:<date> among them: the review date is held_until or
// hold_until, never a cause). form is q | ticket | chore | goal | pr | run | external; id the question's,
// ticket's or goal's id, the chore's slug, <link>#<n>, <link>:<run id>, or the external words. state is
// open | resolved | failed and since when it became so (null while open); here every cause is open:
// causeNow() reads the log's forms (q, ticket, goal), and kit-573 is to read pr: and run:. holder_subject is the
// next-move subject a hold's move is copied from, its via (ticket:, chore:, goal:), null for a question (its
// move is the owner's answer) and for pr:, run: and external:. Whether the kit can follow a cause, and
// so whether it needs a date, is read from form (q, ticket, chore, goal), never from holder_subject.
// Self-contained: its patterns copy the log schema's ids, LINK_ID and choreSlug's slug.
export function waitCause(ref) {
  const ID = /^[a-z]-\d{8}-\d{9}-[a-z0-9]+(-[a-z0-9]+)*$/;
  const TICKET = /^[a-z][a-z0-9]*(-[a-z0-9]+)*-[0-9]{2,}-[a-z0-9]+(-[a-z0-9]+)*$/;
  const LINK = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
  const SLUG = /^[a-z0-9]+([.-][a-z0-9]+)*$/;
  if (typeof ref !== 'string') return null;
  const cause = (form, id, holder_subject = null) => ({ form, id, state: 'open', since: null, holder_subject });
  if (ID.test(ref)) return ref.startsWith('q-') ? cause('q', ref) : null;
  // shaped like a log id (a letter, a date, a time) but not one: never read as a ticket id
  if (/^[a-z]-\d{8}-\d{9}/.test(ref)) return null;
  const i = ref.indexOf(':');
  const [kind, rest] = i === -1 ? [null, ref] : [ref.slice(0, i), ref.slice(i + 1)];
  if (kind === 'chore') return SLUG.test(rest) && !/\.lock$/.test(rest) ? cause('chore', rest, `chore:${rest}`) : null;
  if (kind === 'goal') return ID.test(rest) && rest.startsWith('g-') ? cause('goal', rest, `goal:${rest}`) : null;
  if (kind === 'pr') {
    const m = rest.match(/^([^#]+)#([1-9]\d*)$/);
    return m && LINK.test(m[1]) ? cause('pr', rest) : null;
  }
  if (kind === 'run') {
    const m = rest.match(/^([^:]+):([1-9]\d*)$/);
    return m && LINK.test(m[1]) ? cause('run', rest) : null;
  }
  if (kind === 'external') return rest.length <= 200 && /^\S(?:.*\S)?$/.test(rest) && !/[\r\n\v\f\u0085\u2028\u2029]/.test(rest) ? cause('external', rest) : null;
  if (kind === null && TICKET.test(ref)) return cause('ticket', ref, `ticket:${ref}`);
  return null;
}
// A cause as it stands in the log now: waitCause's reading with its real state and since, how it
// ended in words, and its title (what the owner reads, not its id). A question answered or defaulted
// is resolved, withdrawn failed; a ticket merged is resolved, superseded failed; a chore merged by
// merge --chore since the hold (its merge-chore act) is resolved, dropped since the hold failed (a
// branch tip already in main says nothing: a fresh chore start, or an earlier run of it, is there
// too); a goal met is resolved, abandoned failed, and running again resolved only when it was held (drained,
// parked) at `after`, when the hold was set: a goal that was running then is still open, the hold
// waits on its work, and a drain-then-run of it since (a fleet park and unpark among them) ends
// nothing. pr:, run: and external: stay open (a hold on them carries a date). since is an ISO time,
// or null when the log doesn't say when.
export function causeNow(ref, after = null) {
  const w = waitCause(ref);
  if (!w) return null;
  const end = (state, how, at, title) => ({ ...w, state, since: at ? isoOf(at) : null, how, title: title ?? null });
  if (w.form === 'q') {
    const q = questions().find((x) => x.id === w.id);
    const words = q ? `"${q.question.length > 60 ? `${q.question.slice(0, 59)}…` : q.question}"` : null;
    if (q && ['answered', 'defaulted', 'withdrawn'].includes(q.status)) return end(q.status === 'withdrawn' ? 'failed' : 'resolved', q.status, q.answered_at, words);
  } else if (w.form === 'ticket') {
    const t = tickets().get(w.id);
    const title = t?.title ? `"${t.title}"` : null;
    if (mergeShaFor(w.id)) return end('resolved', 'merged', mergedAt(w.id), title);
    if (landedElsewhere(w.id)) return end('resolved', 'done elsewhere', freedAt(w.id), title);
    if (t && !isActive(t)) return end('failed', 'superseded', (t.updates ?? []).filter((u) => u.superseded_by).map((u) => u.at).sort()[0] ?? null, title);
  } else if (w.form === 'chore') {
    const name = `chore-${w.id}`;
    const sinceHold = (x) => !after || x.created_at > after;
    const merged = logObjects('act').filter((x) => x.class === 'merge-chore' && String(x.what ?? '').startsWith(`merged ${name} at `) && sinceHold(x)).at(-1);
    if (merged) return end('resolved', 'merged', merged.created_at, name);
    // chore drop names the branch in refs, exactly; a decision with no refs, by the whole token
    // chore-<slug> in what, as choreDropHolding reads it (chore-tidy-up is not chore-tidy)
    const tok = new RegExp(`(?<![A-Za-z0-9.-])${escapeRe(name)}(?=\\.?(?:[^A-Za-z0-9.-]|$))`);
    const names = (d) => (Array.isArray(d.refs) && d.refs.length ? d.refs.includes(name) : tok.test(String(d.what ?? '')));
    const drop = logObjects('decision').filter((d) => d.class === 'chore-drop' && !correctionOf(d) && names(d) && sinceHold(d)).at(-1);
    if (drop) return end('failed', 'dropped', drop.created_at, name);
  } else if (w.form === 'goal') {
    const g = logGet(w.id);
    if (g?.type !== 'goal') return w;
    const statusAt = (s) => (g.updates ?? []).filter((u) => u.status === s).at(-1)?.at ?? null;
    const title = `"${g.title ?? g.id}"`;
    if (g.status === 'met') return end('resolved', 'met', statusAt('met'), title);
    if (g.status === 'abandoned') return end('failed', 'let go', statusAt('abandoned'), title);
    const holds = (g.updates ?? []).filter((u) => u.hold !== undefined);
    const modeAt = after ? (holds.filter((u) => u.at <= after).at(-1)?.hold?.mode ?? 'run') : 'run';
    const ran = holds.find((u) => u.at > after && (u.hold?.mode ?? 'run') === 'run');
    if (after && modeAt !== 'run' && goalMode(g) === 'run' && ran) return end('resolved', 'running again', ran.at, title);
  }
  return w;
}
// A hold's end, from its causes and its date: { move: 'release', done, words, since } once no cause
// it names is still open, done when each was resolved (none failed), since the last of them ended
// (the hold's own time for one the log doesn't date, so the move still ages into stalled); else
// { move: 'review-hold', until, since } once its date has gone by (the day after it, UTC), else
// null. A hold that names no cause (an old one) ends only by its date. at is when the hold was set.
export function holdEnd(causes, until, at) {
  const now = (Array.isArray(causes) ? causes : []).map((c) => causeNow(c, at));
  if (now.length && now.every((c) => c && c.state !== 'open')) {
    const since = [at, ...now.map((c) => c.since)].filter(Boolean).sort().at(-1) ?? nowIso();
    // an answer may say to wait longer, and a failed cause is not done: those leave the choice open
    const done = now.every((c) => c.state === 'resolved' && c.form !== 'q');
    return { move: 'release', done, words: now.map((c) => `${c.title ?? c.id} ${c.how}`).join(', '), since };
  }
  const due = typeof until === 'string' ? Date.parse(`${until}T00:00:00Z`) + 86400000 : NaN;
  if (Number.isFinite(due) && Date.now() >= due) return { move: 'review-hold', until, since: isoOf(due) };
  return null;
}
// The words of a hold's end (T2b, G3).
export const holdEndWords = (e) => (e.move === 'review-hold' ? `Its hold date passed on ${e.until}: release it or hold it again`
  : e.done ? `Release it: what it waited on is done (${e.words})` : `What it waited on has ended (${e.words}): release it, or hold it again`);
// One held_for cause in plain words, for a move's wait (next-move@1): what the hold waits on.
export function holdCauseWords(ref) {
  const w = waitCause(ref);
  if (!w) return String(ref);
  if (w.form === 'q') { const q = logGet(w.id); return q?.question ? `your answer to "${String(q.question).slice(0, 120)}"` : `your answer to ${w.id}`; }
  if (w.form === 'ticket') return `${w.id} merges`;
  if (w.form === 'goal') return `goal "${logGet(w.id)?.title ?? w.id}"`;
  if (w.form === 'chore') return `chore ${w.id} merges`;
  if (w.form === 'pr') return `PR ${w.id}`;
  if (w.form === 'run') return `run ${w.id}`;
  return w.id;
}
