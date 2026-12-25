/* imports start */
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { CHORES } from '../state.mjs';
import { CLASS_WORDS } from '../links.mjs';
import { ENTRY } from '../state.mjs';
import { ENVELOPE } from '../log.mjs';
import { FILES_MAX } from '../hub/operator.mjs';
import { IMPACT_WORDS } from '../log-sync.mjs';
import { LINK_KINDS } from '../links.mjs';
import { OPERATOR_THREAD_ID } from '../hub/operator.mjs';
import { OWNER_ASKABLE } from '../settings.mjs';
import { PUBLIC_PROJECT } from '../artifact-notes.mjs';
import { RUNG_PLAIN } from '../links.mjs';
import { THREAD_TITLE_MAX } from '../threads.mjs';
import { TURN_ENCODED_MAX } from '../threads.mjs';
import { TURN_MAX } from '../threads.mjs';
import { UNSAFE_TEXT } from '../links.mjs';
import { UNSAFE_TEXT_ALL } from '../links.mjs';
import { WORKTREE } from '../repos.mjs';
import { actAuthority } from '../trust.mjs';
import { activeTickets } from '../graph.mjs';
import { allArtifacts } from '../artifact-notes.mjs';
import { asList } from '../state.mjs';
import { autonomyData } from '../scores.mjs';
import { awarenessData } from '../scores.mjs';
import { byTime } from '../log-sync.mjs';
import { calls } from '../log-sync.mjs';
import { canonical } from '../settings.mjs';
import { changelogData } from '../repos.mjs';
import { className } from '../links.mjs';
import { closeStuckQuestions } from '../move-findings.mjs';
import { collectMetrics } from '../metrics-collect.mjs';
import { collectRoadmap } from '../goals.mjs';
import { correctionOf } from '../log-sync.mjs';
import { criticalPath } from '../graph.mjs';
import { decisionRecords } from '../trust.mjs';
import { deriveStatus } from '../panes.mjs';
import { detailCardOutcome } from '../decide.mjs';
import { detailClosed } from '../decide.mjs';
import { detailOutcomes } from '../decide.mjs';
import { die } from '../base.mjs';
import { drainReason } from '../fleet.mjs';
import { draining } from '../fleet.mjs';
import { efficiencyData } from '../metrics.mjs';
import { encodedBytes } from '../threads.mjs';
import { factsRepo } from '../repos.mjs';
import { features } from '../graph.mjs';
import { findCycle } from '../graph.mjs';
import { flagStr } from '../state.mjs';
import { flags } from '../state.mjs';
import { fleetMode } from '../holds.mjs';
import { fleetOpInForce } from '../holds.mjs';
import { goalView } from '../goals.mjs';
import { graphShapeKept } from '../holds.mjs';
import { handledMessages } from '../log-sync.mjs';
import { heldByMap } from '../questions.mjs';
import { holdView } from '../holds.mjs';
import { homeRecordsRef } from '../repos.mjs';
import { hostState } from '../host.mjs';
import { hrefOf } from '../lineage.mjs';
import { inInbox } from '../decide.mjs';
import { incidentDebt } from '../observe.mjs';
import { incidentList } from '../probes.mjs';
import { incidentSeverity } from '../probes.mjs';
import { incidentView } from '../probes.mjs';
import { isHeld } from '../graph.mjs';
import { isIncident } from '../probes.mjs';
import { isObj } from '../canvas-command.mjs';
import { json } from '../base.mjs';
import { kitVersion } from '../lineage.mjs';
import { ladder } from '../links.mjs';
import { landedAt } from '../graph.mjs';
import { latestOwnerSetting } from '../sessions.mjs';
import { learningRecords } from '../scores.mjs';
import { levels } from '../graph.mjs';
import { loadSettings } from '../settings.mjs';
import { logGet } from '../log-sync.mjs';
import { logObjects } from '../log-sync.mjs';
import { mainRef } from '../log.mjs';
import { mainRoot } from '../state.mjs';
import { mergeShaFor } from '../repos.mjs';
import { nextMoves } from '../next-moves.mjs';
import { nowIso } from '../base.mjs';
import { operatorSubjectProblem } from '../hub/operator.mjs';
import { orientClusters } from '../observe.mjs';
import { orientationDebt } from '../observe.mjs';
import { out } from '../base.mjs';
import { placeOf } from '../lineage.mjs';
import { planners } from '../panes.mjs';
import { positional } from '../state.mjs';
import { prOfMerge } from '../repos.mjs';
import { previewHelloRow } from '../previews.mjs';
import { previewUpHere } from '../previews.mjs';
import { publishRecords } from '../artifact-notes.mjs';
import { publishedView } from '../artifact-notes.mjs';
import { questions } from '../log-sync.mjs';
import { rankQuestions } from '../questions.mjs';
import { readLog } from '../log-sync.mjs';
import { readPreviews } from '../previews.mjs';
import { readText } from '../base.mjs';
import { recordsInHomeId } from '../repos.mjs';
import { recurringDashboard } from '../chores.mjs';
import { repo } from '../repos.mjs';
import { repoOfTicketLink } from '../repos.mjs';
import { retroDue } from '../chore-idle.mjs';
import { reviewReads } from '../reviews.mjs';
import { runDir } from '../state.mjs';
import { rungFor } from '../trust.mjs';
import { sensorFeed } from '../probes.mjs';
import { sensorIgnores } from '../probes.mjs';
import { sensorStatus } from '../sensors.mjs';
import { setGitReadCache } from '../base.mjs';
import { setReviewMemo } from '../reviews.mjs';
import { settingsAll } from '../settings.mjs';
import { settingsAt } from '../settings.mjs';
import { settledByLanding } from '../sessions.mjs';
import { spawn } from 'node:child_process';
import { stuckWorkView } from '../move-findings.mjs';
import { threadCounts } from '../threads.mjs';
import { ticketBranchRef } from '../repos.mjs';
import { ticketReleasedIn } from '../repos.mjs';
import { ticketReviews } from '../reviews.mjs';
import { tickets } from '../graph.mjs';
import { trustTable } from '../trust.mjs';
import { upkeepDays } from '../chore-idle.mjs';
import { upkeepGoal } from '../log-sync.mjs';
import { upkeepOrVirtual } from '../holds.mjs';
import { warn } from '../base.mjs';
import { weekStartOf } from '../scores.mjs';
import { weight } from '../graph.mjs';
import { withClassName } from '../links.mjs';
import { withOoda } from '../questions.mjs';
/* imports end */
// Per-ticket progress data for the burn-up, board and roadmap.
export function collectProgress() {
  const sub = activeTickets();
  const level = findCycle(sub) ? new Map() : levels(sub);
  const status = new Map(deriveStatus().map((r) => [r.id, r]));
  const fs_ = features();
  const stories = {};
  for (const [fid, f] of fs_) for (const s of f.stories ?? []) stories[s.id] = { feature: fid, text: s.text, release: s.release ?? null };
  const items = [...sub.values()].map((t) => {
    const st = status.get(t.id);
    const sha = st?.merge_sha;
    const targets = [...new Set((t.serves ?? []).map((x) => stories[x]?.release).filter(Boolean))].sort();
    return {
      id: t.id, title: t.title, feature: t.feature, component: t.component, ...(t.components ? { components: t.components } : {}), kind: t.kind, size: t.size, risk: t.risk, weight: weight(t), serves: t.serves ?? [], depends_on: t.depends_on ?? [],
      wave: level.has(t.id) ? level.get(t.id) + 1 : null, added_at: t.created_at,
      merged_at: sha ? new Date(landedAt(t.id)).toISOString() : null, released_in: sha ? ticketReleasedIn(t, sha) : null, target_release: targets[0] ?? null, pr: prOfMerge(factsRepo(t.id), sha),
      stage: st?.stage ?? 'planned', phase: st?.phase ?? null, task: st?.task ?? null, held: isHeld(t) ? t.held : null, waiting: st?.waiting ?? null,
      repo: repoOfTicketLink(t),
      // closed done elsewhere: the Board, Progress and its page say so (its close skipped merge's gates and reviews)
      ...(st?.done_elsewhere ? { done_elsewhere: st.done_elsewhere } : {}),
    };
  });
  // a ticket closed done elsewhere merged nothing: the PR that did its work keeps its own changelog row
  return { now: nowIso(), features: [...new Set(items.map((t) => t.feature))], stories, tickets: items, changelog: changelogData(items.map((t) => (t.done_elsewhere ? { ...t, pr: null, released_in: null } : t))) };
}

export function collectOoda() {
  const log = readLog();
  const L = ladder();
  const recent = (xs, n) => xs.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, n);
  // A ticket edit's act names the fields; attach the values it set, so the feed can say "put on
  // hold" or "took off hold" as it happened, not as the ticket stands now.
  const ticketSets = log.lines.filter((l) => l.type === 'ticket' && l.op === 'set');
  const changeOf = (a) => {
    if (a.class !== 'replan-within-feature') return undefined;
    const l = ticketSets.filter((x) => (a.refs ?? []).includes(x.id) && x.at <= a.created_at).pop();
    return l ? Object.fromEntries(Object.entries(l).filter(([k]) => !ENVELOPE.includes(k) && !k.startsWith('__'))) : undefined;
  };
  // Each act says what it carried out: a decision (whose correction is the one that counts), an
  // owner's answer or a standing rule, or its own call.
  // the owner's own acts (artifact-publish) are the Library's to show, not the supervisor's feed
  const acts = logObjects('act').filter((a) => a.created_by !== 'owner').map((a) => {
    const d = a.decision ? logGet(a.decision) : null;
    return { ...a, correction: correctionOf(a), ladder: !!L.classes[a.class], change: changeOf(a), under: a.decision ? { decision: a.decision, what: d?.what ?? null, authority: d?.authority ?? null, corrected: d ? !!correctionOf(d) : false } : { authority: actAuthority(a), approved_by: a.approved_by ?? null, own: true } };
  });
  const trust = trustTable();
  return {
    goals: logObjects('goal').map(goalView).sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99)),
    roadmap: collectRoadmap(),
    retro: retroDue(),
    // each with where it sits in the loop, so its card can say so without the whole index
    observations: recent(logObjects('observation').filter((o) => !['reading', 'retro', 'finding-ack', 'learning'].includes(o.kind)), 40).map((o) => ({ ...withOoda(o), place: placeOf(o) })),
    clusters: orientClusters(),
    // orientation debt: recurring signals nothing has explained for more than a day, and resolved
    // incidents nobody learned from, each oldest first
    debt: { signals: orientationDebt(), incidents: incidentDebt() },
    // every candidate, however many: the ones sent to the owner are their Inbox, the rest the
    // supervisor's to accept (the owner sees those too, read-only); only the rest are the recent 60
    knowledge: [...recent(logObjects('knowledge').filter((k) => k.status === 'candidate'), Infinity), ...recent(logObjects('knowledge').filter((k) => !['retired', 'candidate'].includes(k.status)), 60)],
    problems: logObjects('problem').filter((p) => p.status !== 'resolved').map((p) => (isIncident(p) ? { ...p, severity: incidentSeverity(p) } : p)).sort((a, b) => b.severity - a.severity),
    acts: recent(acts, 60).map(withClassName),
    decisions: decisionRecords().slice(0, 200).map(withClassName),
    trust: trust.map(withClassName),
    classes: Object.fromEntries(Object.entries(L.classes).map(([k, v]) => [k, { ...v, rung: rungFor(k), class_name: className(k) }])),
    impact_words: IMPACT_WORDS,
    reasons: L.reasons,
    // every settled question, newest first, wherever it was answered (dashboard, terminal, chat) or
    // whether it was defaulted or withdrawn; defaulted ones can still be overruled
    // with a detail question's outcome (detailOutcomes) beside it, and detail questions closed unanswered (detailClosed), by when they closed
    answered: (() => { const dO = new Map(detailOutcomes().map((x) => [x.id, x])); const closed = new Map(); const shown = questions().filter((q) => { if (q.status !== 'open') return true; const c = detailClosed(q); if (c) closed.set(q.id, c); return !!c; }); const at = (q) => q.answered_at ?? closed.get(q.id)?.at ?? ''; return shown.sort((a, b) => at(b).localeCompare(at(a))).slice(0, 80).map(withClassName).map((q) => (q.detail ? { ...q, ...(closed.has(q.id) ? { detail_closed: closed.get(q.id) } : {}), detail_outcome: detailCardOutcome(dO.get(q.id)) } : q)); })(),
    // the weekly learning records, oldest first: read, never written here (observe-metrics writes them)
    // under three records the Loop shows these since the log began instead of lines; retros and rung
    // changes mark the chart, so cause sits next to effect
    learning_totals: { since: log.lines.reduce((m, l) => (l.at < m ? l.at : m), log.lines[0]?.at ?? '') || null, calls: calls().length, lessons: logObjects('knowledge').filter((k) => k.status === 'accepted').length, corrections: calls().filter(correctionOf).length },
    learning_marks: [...logObjects('observation').filter((x) => x.kind === 'retro' && x.created_by === 'supervisor').map((x) => ({ at: x.created_at, kind: 'retro', label: 'retro', href: `#retro/${encodeURIComponent(x.id)}` })), ...trust.flatMap((t) => t.history.map((e) => ({ at: e.at, kind: 'rung', label: `${className(t.class)} to ${RUNG_PLAIN[e.rung]}`, href: hrefOf(logGet(e.id)) })))].filter((m) => m.at).sort((a, b) => a.at.localeCompare(b.at)),
    learning: learningRecords().map((o) => ({ id: o.id, week: o.week, at: o.created_at, from: new Date(weekStartOf(o.week)).toISOString(), figures: o.figures, detail: o.detail })),
    log: { lines: log.lines.length, errors: log.errors.length, ignored: log.ignored.length, unknown: log.unknown.length },
  };
}
// The Settings page's word on each askable setting: main's value (the one in force) and who set it,
// told from the owner's latest owner-setting act and the supervisor's settings-edit acts. Never
// says a value is the owner's that the owner didn't choose (strategy R1).
export const ASKED_SAVED = 'Saved; applies once the supervisor lands it';
export const askedShown = (v) => (v === null ? 'No limit' : String(v));
// The newest supervisor settings-edit without --for for key, newer than sinceIso, of the value main
// holds, with a settings-chore merge newer than it: the supervisor deliberately set or kept its own
// value after the owner asked (a no-op edit counts). Only main is read: an edit never merged, or
// merged before it was made, lands nothing.
export function landedOverride(key, sinceIso, mainValue) {
  const merges = logObjects('act').filter((a) => a.class === 'merge-chore' && a.created_by === 'supervisor' && (a.refs ?? []).includes('chore-settings'));
  return logObjects('act').filter((a) => a.class === 'settings-edit' && a.created_by === 'supervisor' && a.key === key && a.for === undefined && a.created_at > sinceIso && canonical(a.value) === canonical(mainValue) && merges.some((m) => m.created_at > a.created_at)).sort(byTime).at(-1) ?? null;
}
// Once per run: metrics and dashboard-data both read it.
export let askedMemo = null;
export function askedSettingsView() {
  if (askedMemo) return askedMemo;
  // main's block through mainRef(), the one way of finding main; the working tree before main has one
  const ref = mainRef();
  const s = (ref && settingsAt(ref, { orNull: true })) || loadSettings();
  let all = null;
  return (askedMemo = Object.fromEntries(OWNER_ASKABLE.map((key) => {
    const value = s[key] ?? null;
    const act = latestOwnerSetting(key);
    const label = !act ? ((all ??= settingsAll()).find((e) => e.key === key)?.set ? 'Set by the supervisor' : "The kit's default")
      : canonical(act.value) === canonical(value) ? 'Set by you'
      : landedOverride(key, act.created_at, value) ? `Set by the supervisor (you asked for ${act.value === null ? 'no limit' : act.value})`
      : ASKED_SAVED;
    return [key, { value, shown: askedShown(value), label, asked: act ? act.value : null, act: act?.id ?? null }];
  })));
}
export function dashboardData() {
  setReviewMemo((new Map()));
  try { return dashboardDataRead(); } finally { setReviewMemo((null)); }
}
/* autonomy score start */
// The Autonomy Score: the mean of the Trust, Efficiency and Awareness scores for each of the 12 weeks,
// null when any of the three is (a week with no tickets shipped says nothing about autonomy).
export function autonomyScore(autonomy, efficiency, awareness) {
  const weeks = awareness.weeks.map((w, i) => {
    const x = [autonomy.decisions.weeks[i].score, efficiency.weeks[i].score, w.score];
    return { starts_at: w.starts_at, score: x.every((v) => typeof v === 'number') ? Math.round((x[0] + x[1] + x[2]) / 3) : null };
  });
  return { this_week: weeks[11].score, last_week: weeks[10].score, weeks };
}
/* autonomy score end */
export function dashboardDataRead() {
  // one clock for the parts that read the 12 weeks, so they agree on which week is this one
  const now = Date.now();
  const settings = loadSettings();
  const metrics = collectMetrics(0);
  const sub = activeTickets();
  const msgs = logObjects('message');
  const replied = handledMessages();
  const H = heldByMap();
  const efficiency = efficiencyData(metrics, now), awareness = awarenessData(now), autonomy = autonomyData(now);
  const moves = nextMoves();
  const stuck = stuckWorkView(moves, now);
  return {
    generated_at: nowIso(), project: settings.project, kit: dashboardKit(),
    caps: { max_active_tickets: settings.max_active_tickets },
    asked_settings: askedSettingsView(),
    gates_configured: Object.keys(settings.gates ?? {}),
    // held_by: the open question holding it, or null; repo: its component's repo link, home for home's lines
    tickets: deriveStatus().map((r) => ({ ...r, repo: repoOfTicketLink(r), held_by: H.get(r.id) ?? null })),
    // every kind of decision in plain words; each row with a class carries its class_name
    class_words: CLASS_WORDS,
    critical_path: findCycle(sub) ? [] : criticalPath(sub).path,
    questions: rankQuestions(questions().filter(inInbox)).map(withClassName),
    open_messages: msgs.filter((m) => !['info', 'ruling', 'answer'].includes(m.kind) && !replied.has(m.id) && !settledByLanding(m)).map((m) => ({ id: m.id, kind: m.kind, actor: m.created_by, to: m.to, summary: m.text })),
    metrics,
    efficiency,
    // kit-1682: the Orientation Score's record (awarenessData). awareness is the same record under its
    // old name, kept one release so a page opened before the rename still reads it
    awareness,
    orientation: awareness,
    progress: collectProgress(),
    planners: planners().map((p) => ({ ...p, held_by: H.get(`plan-${p.feature}`) ?? null })),
    // next-move@1: every move the table names (the comment above nextMoves())
    next_moves: moves,
    // the stuck work, for the Overview's Stuck work list (stuckWorkView); only when there is some, so a
    // project with none prints what it printed before
    ...(stuck.length ? { stuck_work: stuck } : {}),
    // the open graph's shape (graph --shape), its two numbers: the critical path's depth and the width
    graph_shape: graphShapeKept(),
    ooda: collectOoda(),
    autonomy,
    autonomy_score: autonomyScore(autonomy, efficiency, awareness),
    threads: threadCounts(),
    upkeep_days: upkeepDays(),
    // every kit setting, in words; never a credential (settingsAll)
    settings_all: settingsAll(),
    // holds: Upkeep's, and the fleet's mode when every goal is held (fleet status gives readiness)
    upkeep: (() => { const u = upkeepOrVirtual(); const chores = deriveStatus().filter((r) => r.feature === CHORES && !r.merge_sha && r.stage !== 'superseded'); return { id: upkeepGoal()?.id ?? null, ...holdView(u), chores: chores.map((r) => ({ id: r.id, title: r.title, stage: r.stage, phase: r.phase })), recurring: recurringDashboard() }; })(),
    sensors: sensorStatus(),
    sensor_feed: sensorFeed({ limit: 60 }),
    incidents: incidentList().map(incidentView),
    sensor_ignores: [...sensorIgnores().values()],
    fleet: { mode: draining() ? 'park' : fleetMode(), op: fleetOpInForce()?.fleet ?? draining()?.id ?? null, reason: fleetOpInForce()?.reason ?? (draining() ? drainReason(draining()) : null) },
    // the Library: artifacts landed and drafted, and the registry as it reads (locators redacted)
    library: {
      // publish state is the log's, read here and never in describeArtifact's tree-keyed cache:
      // a publish changes no byte of the artifact
      artifacts: (() => { const rec = publishRecords(); return allArtifacts().map((a) => (a.at === 'main' ? { ...a, published: publishedView(rec.get(a.slug)) } : a)); })(),
      // the running servers sessions have offered; run state, read here on every request
      previews: readPreviews().map((r) => ({ ...previewHelloRow(r, previewUpHere()[r.name] ?? null), expires: r.expires, down_since: r.down_since ?? null })),
      // what the Library matches the gateway's header on (x-devteam-public): this project and checkout
      public: { project: typeof settings.project === 'string' && PUBLIC_PROJECT.test(settings.project) ? settings.project : null, root: fs.realpathSync(mainRoot) },
      links: Object.entries(isObj(settings.links) ? settings.links : {}).filter(([, l]) => isObj(l)).map(([id, l]) => {
        const K = LINK_KINDS[l.kind];
        const loc = K ? K.locator(l, id) : {};
        return { id, kind: l.kind ?? null, title: l.title ?? id, notes: l.notes ?? null, for: asList(l.for), url: loc.url ?? null, remote: loc.remote ?? null, path: loc.path ?? null };
      }),
    },
  };
}
// The kit's release for the sidebar's pill, as `hello` says it. It hashes every kit file, and the
// page asks every 10s, so it is worked out at most once a minute.
export let dashboardKitCache = null;
export function dashboardKit() {
  if (!dashboardKitCache || Date.now() - dashboardKitCache.at > 60000) dashboardKitCache = { at: Date.now(), kit: kitVersion() };
  return dashboardKitCache.kit;
}
export const cmdDashboardData = () => {
  setGitReadCache((new Map()));
  out(JSON.stringify(dashboardData()));
  // the dashboard's own run closes an older kit's open stuck-work question too, with no supervisor
  // running; not on a machine another one supervises
  if (process.env.DEVTEAM_CHANNEL === 'dashboard' && !process.env.DEVTEAM_ROLE && !hostState().refused) closeStuckQuestions();
  if (process.env.DEVTEAM_TEST_REVIEW_READS) process.stderr.write(`review reads: ${reviewReads}\n`);
};

// timeline <ticket-id> [--json]: the ticket, and every log line that bears on it (its own edits,
// its worker's phases, gates and messages, questions it raised or that block it, acts and
// observations that name it), oldest first; plus its review records and its files.
export function timelineView(id) {
  const t = tickets().get(id) ?? die(`no ticket ${id}`);
  const touches = (l) => l.id === id || l.by === id || l.ticket === id || l.to === id || l.subject === id
    || (l.refs ?? []).includes(id) || (l.blocks ?? []).includes(id) || (l.serves ?? []).includes(id);
  const lines = readLog().lines.filter(touches);
  // a question answered later belongs here too: its answer lines name only the question
  const qids = new Set(lines.filter((l) => l.type === 'question').map((l) => l.id));
  const all = readLog().lines.filter((l) => touches(l) || (l.type === 'question' && qids.has(l.id))).sort((a, b) => a.at.localeCompare(b.at));
  const st = deriveStatus().find((r) => r.id === id);
  // a view: the ticket's repo by name, and nothing read from one this machine can't read
  const R = factsRepo(id);
  const branch = ticketBranchRef(id);
  const ref = branch && !mergeShaFor(id) ? branch : R?.mainRef() ?? null;
  // records in home: home's ticket/<id> until merged, then home's main
  const RR = recordsInHomeId(id) ? repo('home') : R;
  const rref = RR === R ? ref : (mergeShaFor(id) ? mainRef() : homeRecordsRef(id));
  const files = !RR ? [] : ['spec.md', 'plan.md', 'verification.md'].map((f) => `${RR.projectRel}/tickets/${id}/${f}`).filter((f) => rref && RR.git(['cat-file', '-e', `${rref}:${f}`]) !== null).map((f) => ({ title: path.basename(f, '.md'), path: f, ref: rref, ...(RR.name === 'home' ? {} : { repo: RR.name }) }));
  const reviews = ticketReviews(id, branch && !mergeShaFor(id) ? { ref: branch } : WORKTREE).map((r) => ({ file: r.file, stage: r.stage, pass: r.pass, verdict: r.verdict, reviewer: r.reviewer }));
  return { ticket: { ...t, ...st }, files, reviews, lines: all.map((l) => Object.fromEntries(Object.entries(l).filter(([k]) => !k.startsWith('__')))), st, all };
}
export function cmdTimeline() {
  setGitReadCache((new Map()));
  const [id] = positional;
  const { st, all, ...view } = timelineView(id);
  const t = view.ticket;
  if (flags.json) return json(view);
  out(`${id} [${st?.stage}${st?.phase ? `, ${st.phase}` : ''}] ${t.title}`);
  for (const l of all) out(`${l.at} ${l.type.padEnd(11)} ${l.by.padEnd(14)} ${l.what ?? l.text ?? l.question ?? l.detail ?? l.answer ?? (l.type === 'phase' ? `${l.from ?? ''} -> ${l.to}` : l.op)}`);
}

// The dashboard: one page, data computed on each request, owner actions only from that page.
// The dashboard's own record of why it stopped (run/dashboard.log): a window closes with its
// process, taking the output with it. Starts, signals, server errors and crashes with their stack;
// never a request body (secrets pass through it). Kept under ~1 MB by starting afresh.
export function dashboardLogger() {
  const file = path.join(runDir, 'dashboard.log');
  try { if (fs.statSync(file).size > 1024 * 1024) fs.renameSync(file, `${file}.1`); } catch {}
  return (msg) => { try { fs.mkdirSync(runDir, { recursive: true }); fs.appendFileSync(file, `${nowIso()} [${process.pid}] ${msg}\n`); } catch {} };
}
// Every instance on a machine has its own dashboard port in one block, so the hub finds them all
// by asking each port who it is (/api/hello). DEVTEAM_HUB_PORT and DEVTEAM_PORT_BASE are for tests.
export const HUB_PORT = Number(process.env.DEVTEAM_HUB_PORT ?? 4320);
// A kept-alive connection outlives any client's idle reuse: Node's 5 s default closed sockets a
// fetch client (Node 18's keeps them about 4 s) was just reusing, and that request failed.
// Every header of a request is read (kit-1398): Node's limit on their total size is the only one.
export const keepAlive = (srv) => { srv.keepAliveTimeout = 65000; srv.headersTimeout = 66000; srv.maxHeadersCount = 0; return srv; };
// What a dashboard handing over to a new kit waits for (kit-288): every request its servers (its own
// and the hub's) have not answered, and every child it started that acts (an owner action, still
// typing its nudge after its reply; an accounts-tick run). Never cut off by the restart.
export const inFlight = new Set();
export const liveChildren = new Set();
export const trackRequests = (srv) => { srv.on('request', (req, res) => { inFlight.add(res); res.once('close', () => inFlight.delete(res)); }); return srv; };
export const trackChild = (child) => { if (child?.pid) { liveChildren.add(child); child.once('close', () => liveChildren.delete(child)); child.once('error', () => liveChildren.delete(child)); } return child; };
export const PORT_BASE = Number(process.env.DEVTEAM_PORT_BASE ?? 4321);
export const PORT_RANGE = Array.from({ length: 25 }, (_, i) => PORT_BASE + i);
// Who answers on a port: a devteam dashboard's /api/hello, or null (closed, slow, or not devteam).
export function probeHello(port, ms = 300) {
  // Always settles, once (kit-1390): 'end' never comes for an answer cut off or hung up on, and each
  // byte of one that drips resets the idle timeout, so the whole exchange has 3 * ms as well.
  return new Promise((resolve) => {
    let done = false;
    const settle = (v) => { if (!done) { done = true; clearTimeout(over); resolve(v); } };
    const req = http.get({ host: '127.0.0.1', port, path: '/api/hello', timeout: ms, headers: { host: `127.0.0.1:${port}` } }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; if (b.length > 65536) hangUp(); });
      res.on('end', () => { try { const j = JSON.parse(b); settle(res.statusCode === 200 && Number(j?.devteam) >= 1 ? j : null); } catch { settle(null); } });
      res.on('close', () => settle(null));
    });
    const hangUp = () => { settle(null); req.destroy(); };
    const over = setTimeout(hangUp, 3 * ms);
    req.on('timeout', hangUp);
    req.on('error', () => settle(null));
  });
}
// Free means nothing answers there and this process could bind it: a dev server on localhost (::1)
// or on every interface would still pass a bind of 127.0.0.1 alone, then take the owner's
// localhost:<port> while the dashboard holds 127.0.0.1:<port>.
// A blocked loop runs timers before I/O when it wakes, so the timeout could fire before a connect
// already made is heard: the timeout's verdict waits one turn (setImmediate), and a connect wins.
export const answers = (port, host) => new Promise((resolve) => {
  let done = false;
  const settle = (v) => { if (!done) { done = true; resolve(v); } };
  const c = net.connect({ port, host, timeout: 300 });
  c.once('connect', () => { c.destroy(); settle(true); });
  c.once('timeout', () => setImmediate(() => { c.destroy(); settle(false); }));
  c.once('error', () => settle(false));
});
export const binds = (port) => new Promise((resolve) => { const v = net.createServer(); v.once('error', () => resolve(false)); v.listen(port, '127.0.0.1', () => v.close(() => resolve(true))); });
export const portFree = async (port) => !(await answers(port, '127.0.0.1')) && !(await answers(port, '::1')) && (await binds(port));
// The dashboard's port: the one pinned (settings or --port); else the one this checkout used last,
// if it is free; else one past the highest instance answering in the block, skipping ports held by
// anything else; else the lowest free one. Saved to run/dashboard-port.
export async function pickDashboardPort({ skip = [] } = {}) {
  const pinned = flagStr('port') ?? loadSettings().dashboard_port;
  const span = `${PORT_RANGE[0]}-${PORT_RANGE.at(-1)}`;
  if (pinned != null) {
    const port = Number(pinned);
    return { port, pinned: true, warn: PORT_RANGE.includes(port) ? null : `port ${port} is outside ${span}: the hub won't list it` };
  }
  const file = path.join(runDir, 'dashboard-port');
  const last = Number(readText(file)?.trim());
  if (PORT_RANGE.includes(last) && !skip.includes(last) && (await portFree(last))) return { port: last, warn: null };
  const hellos = await Promise.all(PORT_RANGE.map((p) => probeHello(p)));
  const top = PORT_RANGE.filter((_, i) => hellos[i]).pop();
  const order = top === undefined ? PORT_RANGE : [...PORT_RANGE.filter((p) => p > top), ...PORT_RANGE.filter((p) => p <= top)];
  for (const p of order) {
    if (skip.includes(p) || hellos[PORT_RANGE.indexOf(p)] || !(await portFree(p))) continue;
    fs.mkdirSync(runDir, { recursive: true });
    fs.writeFileSync(file, `${p}\n`);
    return { port: p, warn: null };
  }
  die(`every dashboard port in ${span} is taken: stop an instance, or pin one with "dashboard_port" in settings.md (the hub won't list a port outside ${span})`);
}

/* personHeader start */
// kit-252: which of the box's people gave an owner action. The box's gateway says so in
// x-devteam-person (presence@1 §4's form). A dashboard or the hub, once a request has passed every
// check it makes today, hands that person to the action's own child alone, as DEVTEAM_PERSON (JSON),
// and the child's owner lines carry it as person (logLineFor, operatorAppend). Attribution, never
// authority (design P6): nothing reads it to decide who may do what, and with no header nothing
// changes (a laptop, or a gateway from before people).
// Read once, as the script loads, and taken out of this process's environment: nothing it starts (a
// tmux server, an agent, a gate's command, gh) ever inherits a person.
export const ENV_PERSON = process.env.DEVTEAM_PERSON;
export const PERSON_ID = /^[A-Za-z0-9._:@/-]{1,64}$/;
export const PERSON_NAME_ENCODED = /^(?:[A-Za-z0-9\-_.!~*'()]|%[0-9A-Fa-f]{2})+$/;
export const PERSON_NAME_BYTES = 80;
export const PERSON_TOO_LONG = 'That is too long with your name on it; shorten it.';
export const PERSON_MALFORMED = "the request's person (x-devteam-person) is malformed";
export const personNameBytes = (s) => Buffer.byteLength(JSON.stringify(s)) - 2;
export const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
// The one rule for a person, wherever one is read: { id, name } and nothing else; the id §4's; the
// name a non-empty, whole string (no lone surrogate) of at most 80 bytes of JSON without its quotes.
export function personOk(p) {
  return isObj(p) && Object.keys(p).length === 2 && typeof p.id === 'string' && PERSON_ID.test(p.id) && typeof p.name === 'string' && p.name !== '' && !LONE_SURROGATE.test(p.name) && personNameBytes(p.name) <= PERSON_NAME_BYTES;
}
// §4's cut: the longest start, by whole characters, of at most 80 bytes of JSON.
export function cutPersonName(name) {
  let out = '';
  let n = 0;
  for (const ch of name) { const b = personNameBytes(ch); if (n + b > PERSON_NAME_BYTES) break; out += ch; n += b; }
  return out;
}
// A request's person: null with no header, { bad: true } for anything §4 refuses (a second header
// included), else { id, name }, the name decoded and cut.
export function requestPerson(req) {
  const vs = [];
  for (let i = 0; i < req.rawHeaders.length; i += 2) if (req.rawHeaders[i].toLowerCase() === 'x-devteam-person') vs.push(req.rawHeaders[i + 1]);
  if (!vs.length) return null;
  const m = vs.length === 1 ? /^([^;]*);name=(.*)$/.exec(vs[0]) : null;
  if (!m || !PERSON_ID.test(m[1]) || !PERSON_NAME_ENCODED.test(m[2])) return { bad: true };
  const bytes = [];
  for (let i = 0; i < m[2].length;) { if (m[2][i] === '%') { bytes.push(parseInt(m[2].slice(i + 1, i + 3), 16)); i += 3; } else { bytes.push(m[2].charCodeAt(i)); i += 1; } }
  let name;
  try { name = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes)); } catch { return { bad: true }; }
  const cut = cutPersonName(name);
  return cut ? { id: m[1], name: cut } : { bad: true };
}
// This command's person, from its server: null unset; set but not a person, it dies before anything
// is written. Checked as the script loads too (with envGrant, below): a command handed a bad one does
// nothing at all (a secret posted to its sink and then refused at its log line would be one done and
// not recorded).
export let envPersonRead;
export function envPerson() {
  if (ENV_PERSON === undefined) return null;
  if (envPersonRead === undefined) {
    let p = null;
    try { p = JSON.parse(ENV_PERSON); } catch {}
    if (!personOk(p)) die('DEVTEAM_PERSON is not a person');
    envPersonRead = { id: p.id, name: p.name };
  }
  return envPersonRead;
}
// An owner action's env with its request's person, for that child alone.
export const personEnv = (env, person) => (person ? { ...env, DEVTEAM_PERSON: JSON.stringify({ id: person.id, name: person.name }) } : env);
// kit-74 (hub-grant@1 §11, §12): which computer posted it. The box's gateway marks a request made
// through a grant (a computer's sign-in) with x-devteam-grant: <grant id>;owner-act=<0|1>;label=<the
// computer's label, percent-encoded>. A dashboard checks it as it checks the person (400 when
// malformed), takes it only on a post to a thread (403 on any other owner action), and hands it to
// that child alone as DEVTEAM_GRANT (JSON { id, label, owner_act }). The child's owner lines carry it
// as via, via_label and owner_act (logLineFor). A line with owner_act false is the owner's words to
// talk with, never their decision: every path that records an answer, a decision, a correction or the
// owner's words from a turn or from chat refuses it (grantTurn, grantWordsTurn), and every place that
// shows the turn names the computer (ownerTurnLine, threadView, thread show, the dashboard's thread).
// Read once, as the script loads, and taken out of this process's environment by envGrant's check
// there, as the person is (one load-time line: lib/state.mjs sits at its cap).
export const ENV_GRANT = process.env.DEVTEAM_GRANT;
export const GRANT_ID = /^g-[A-Za-z0-9_-]{1,64}$/;
export const GRANT_MARK = /^(g-[A-Za-z0-9_-]{1,64});owner-act=([01]);label=((?:[A-Za-z0-9\-_.!~*'()]|%[0-9A-Fa-f]{2})+)$/;
export const GRANT_LABEL_BYTES = 40;
export const GRANT_MALFORMED = "the request's computer (x-devteam-grant) is malformed";
export const GRANT_THREADS_ONLY = "a computer's sign-in only posts to a thread; nothing was done";
// §5's rule, on a label as decoded: 1 to 40 bytes of UTF-8; no Cc, Cf, Zl or Zp character, and no [,
// ], ; or %; no Zs at either end. Why it breaks it, or null.
export function grantLabelProblem(label) {
  if (typeof label !== 'string' || label === '') return 'it is empty';
  if (LONE_SURROGATE.test(label)) return 'it is not whole';
  if (Buffer.byteLength(label) > GRANT_LABEL_BYTES) return `it is over ${GRANT_LABEL_BYTES} bytes`;
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\[\];%]/u.test(label)) return 'it holds a control, format or separator character, or [, ], ; or %';
  if (/^\p{Zs}|\p{Zs}$/u.test(label)) return 'it starts or ends with a space';
  return null;
}
// A request's mark: null with none, { bad: true } for anything §11 refuses (a second header, counted in
// rawHeaders whatever its case, included), else { id, owner_act, label }, the label decoded.
export function requestGrant(req) {
  const vs = [];
  for (let i = 0; i < req.rawHeaders.length; i += 2) if (req.rawHeaders[i].toLowerCase() === 'x-devteam-grant') vs.push(req.rawHeaders[i + 1]);
  if (!vs.length) return null;
  const m = vs.length === 1 ? GRANT_MARK.exec(vs[0]) : null;
  if (!m) return { bad: true };
  // decodeURIComponent refuses a sequence that isn't UTF-8 (a surrogate's included)
  let label;
  try { label = decodeURIComponent(m[3]); } catch { return { bad: true }; }
  return grantLabelProblem(label) ? { bad: true } : { id: m[1], owner_act: m[2] === '1', label };
}
// This command's mark, from its dashboard: null unset; set but not one (a bad id, owner_act not a
// boolean, a label not a whole string of 1 to 40 bytes), or set on any command but the two a dashboard
// runs for a post to a thread, it dies before anything is written. The label's characters are the
// dashboard's to check (§11's reader); wherever it is shown it is flattened (flatLabel).
export let envGrantRead;
export function envGrant() {
  delete process.env.DEVTEAM_GRANT;
  if (ENV_GRANT === undefined) return null;
  if (envGrantRead === undefined) {
    let g = null;
    try { g = JSON.parse(ENV_GRANT); } catch {}
    const ok = isObj(g) && Object.keys(g).length === 3 && typeof g.id === 'string' && GRANT_ID.test(g.id) && typeof g.owner_act === 'boolean' && typeof g.label === 'string' && g.label !== '' && !LONE_SURROGATE.test(g.label) && Buffer.byteLength(g.label) <= GRANT_LABEL_BYTES;
    if (!ok) die("DEVTEAM_GRANT is not a computer's mark");
    if (!(process.argv[2] === 'thread' && ['new', 'say'].includes(process.argv[3]))) die(`${GRANT_THREADS_ONLY} (DEVTEAM_GRANT is set)`);
    envGrantRead = { id: g.id, label: g.label, owner_act: g.owner_act };
  }
  return envGrantRead;
}
// A post's env with its request's mark, for that child alone.
export const grantEnv = (env, grant) => (grant ? { ...env, DEVTEAM_GRANT: JSON.stringify({ id: grant.id, label: grant.label, owner_act: grant.owner_act }) } : env);
// A label as a pane or a terminal shows it: flattened as a turn's text is before it is typed.
export const flatLabel = (s) => String(s).replace(UNSAFE_TEXT_ALL, ' ').replace(/\s+/g, ' ').trim();
// The mark a turn's line carries, as its readers show it: { label, owner_act } or null. A line with
// via_label is a computer's post, and so is any line grantTurn refuses (one with via or owner_act false,
// its label '' then, shown as "a computer"), so what is refused is always named; owner_act is true only
// when the line says so.
export const turnGrant = (u) => (isObj(u) && (typeof u.via_label === 'string' || grantTurn(u)) ? { label: typeof u.via_label === 'string' ? u.via_label : '', owner_act: u.owner_act === true } : null);
export const GRANT_NOT_RULING = "a post from a computer is not the owner's ruling; ask the owner in the Inbox";
// A turn the owner's computer posted without owner:act: never the owner's ruling. Read from the turn's
// own line (owner_act false, or via or a string via_label with owner_act anything but true), never from
// this process's env.
export const grantTurn = (u) => isObj(u) && u.owner_act !== true && (u.owner_act === false || u.via !== undefined || typeof u.via_label === 'string');
export const grantFrom = (u) => (typeof u?.via_label === 'string' ? flatLabel(u.via_label) || 'a computer' : 'a computer');
// Why --from-turn <uid> refuses a grant turn, or null.
export const grantTurnWhy = (u, uid, flag = '--from-turn') => (grantTurn(u) ? `${flag} ${uid}: that turn was posted from ${grantFrom(u)} (a computer's sign-in), and ${GRANT_NOT_RULING}` : null);
export const GRANT_WORDS_DAYS = 7;
// Words as they are compared: NFC, lower case, curly quotes straight, whitespace collapsed (as
// chatQuotesNotFound reads the owner's chat), each in three renderings: a control or bidi character a
// space (as the pane line shows it); removed (as thread show does); and every character a reader
// doesn't see removed too (Cf and the default-ignorables: a zero-width space, a soft hyphen, a combining
// grapheme joiner, a variation selector). NFC again after each, so a letter and its accent split by a
// removed character compose as the same letter typed whole does. A quote in any rendering of the turn
// is caught.
export const grantFold = (x) => String(x ?? '').normalize('NFC').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
export const grantRenderings = (x) => [...new Set([[UNSAFE_TEXT_ALL, ' '], [UNSAFE_TEXT_ALL, ''], [/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\p{Zl}\p{Zp}]/gu, '']].map(([re, r]) => grantFold(x).replace(re, r).normalize('NFC').replace(/\s+/g, ' ').trim()))];
// Whether needle is in hay as whole words: never starting or ending inside a word ("ok" is not in "look").
export function grantWordsIn(hay, needle) {
  const word = /[\p{L}\p{N}]/u;
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) {
    const before = i > 0 ? hay[i - 1] : '';
    const after = hay[i + needle.length] ?? '';
    if (!(word.test(needle[0]) && word.test(before)) && !(word.test(needle[needle.length - 1]) && word.test(after))) return true;
  }
  return false;
}
// The newest owner turn of the last GRANT_WORDS_DAYS days that grantTurn refuses and whose words hold
// these (grantRenderings of both, by whole words: ruling d-20261210-174941436), or null: words the
// supervisor quotes from chat (--from-chat, --owner-said) that it may have read there. It catches the
// honest slip, not a rewording.
export function grantWordsTurn(said, objects = readLog().objects, now = Date.now()) {
  // as quoted, and trimmed of what isn't a letter, a mark or a number at each end, so a slip of the
  // quote's punctuation or quotes there ("Merge it now." for "Merge it now!") is caught too (final-1b 1),
  // while a quote of an emoji or punctuation alone is still matched as it is (final-2b 1) and a word
  // ending in a vowel sign or an accent keeps it (final-2 1)
  const qs = [...new Set(grantRenderings(said).flatMap((q) => [q, q.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '')]))].filter(Boolean);
  if (!qs.length) return null;
  let hit = null;
  for (const o of objects.values()) {
    if (o?.type !== 'turn' || o.created_by !== 'owner' || !grantTurn(o)) continue;
    if (!(now - Date.parse(o.created_at) <= GRANT_WORDS_DAYS * 86400000)) continue;
    const hs = grantRenderings(o.text);
    if (qs.some((q) => hs.some((h) => grantWordsIn(h, q))) && (!hit || String(o.created_at) > String(hit.created_at))) hit = o;
  }
  return hit;
}
// Why words quoted under flag are refused, or null.
export const grantWordsWhy = (flag, said) => { const u = grantWordsTurn(said); return u ? `${flag}: those words are in ${u.id}, posted from ${grantFrom(u)} within ${GRANT_WORDS_DAYS} days, and ${GRANT_NOT_RULING}` : null; };
// " via <computer>[, not a ruling]" for a turn a computer posted, '' for any other: how a terminal
// names it (thread show, the responder's queue, a reply's answering lines).
export const viaWords = (u) => { const g = turnGrant(u); return g ? ` via ${flatLabel(g.label) || 'a computer'}${g.owner_act ? '' : ', not a ruling'}` : ''; };
/* personHeader end */
// An owner action a server runs (a dashboard's, or the hub's for the operator's threads): replied to
// as soon as the child says it is done (its reply pipe, fd 3), before it types into a pane; what it
// says on stderr after that goes to the log. A child that exits without replying (refused, or an
// older script) is answered from its exit.
export function runOwnerAction(args, { env, timeout = 0, input = null, log = () => {}, cwd = mainRoot } = {}) {
  return new Promise((resolve) => {
    // a child that can't start (E2BIG: an argument over 128 KiB; EAGAIN, ENOMEM) is this action's
    // failure, never a throw out of the server's request, which would end the dashboard
    let child;
    try { child = trackChild(spawn(process.execPath, [ENTRY, ...args], { cwd, env: { ...env, DEVTEAM_REPLY_FD: '3' }, stdio: ['pipe', 'pipe', 'pipe', 'pipe'] })); } catch (e) { return resolve({ ok: false, code: 1, stdout: '', stderr: `devteam: ${args.slice(0, 2).join(' ')} could not start (${e?.code ?? 'error'}); nothing was saved` }); }
    let so = '';
    let se = '';
    let rp = '';
    let done = false;
    let killed = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    const timer = timeout ? setTimeout(() => { killed = true; child.kill('SIGKILL'); }, timeout) : null;
    child.stdin.on('error', () => {});
    child.stdout.on('data', (c) => { so += c; });
    child.stderr.on('data', (c) => { se += c; });
    child.stdio[3].on('data', (c) => {
      rp += c;
      if (!rp.includes('\n')) return;
      let o = null;
      try { o = JSON.parse(rp.slice(0, rp.indexOf('\n'))); } catch {}
      if (o && typeof o.out === 'string') { if (timer) clearTimeout(timer); finish({ ok: true, code: 0, stdout: o.out, stderr: '' }); }
    });
    child.stdio[3].on('error', () => {});
    child.on('error', (e) => finish({ ok: false, code: 1, stdout: so, stderr: `devteam: ${e.message}` }));
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      if (done) { const late = se.split('\n').filter(Boolean); if (late.length) log(`${args.slice(0, 2).join(' ')}: ${late.join(' | ')}`); return; }
      finish({ ok: code === 0, code: code ?? 1, stdout: so, stderr: killed ? `devteam: ${args.slice(0, 2).join(' ')} took over ${timeout / 1000} s and was stopped` : se });
    });
    child.stdin.end(input ?? undefined);
  });
}
// The environment an owner action runs in: nothing that says an agent's session started the server.
// TMUX_PANE too: a server started in the supervisor's pane would have ownerWriter refuse every
// action as the supervisor's (TMUX stays, so the children's tmux finds the same server).
export function ownerActionEnv(channel) {
  const env = { ...process.env, DEVTEAM_CHANNEL: channel };
  // and never the server's own person (kit-252) or computer (kit-74): a child gets only its
  // request's (personEnv, grantEnv)
  for (const k of ['TMUX_PANE', 'DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_PERSON', 'DEVTEAM_GRANT']) delete env[k];
  return env;
}
// The hub: every dashboard tries to serve 127.0.0.1:HUB_PORT (unless the box's image serves it:
// DEVTEAM_IMAGE_HUB, cmdDashboard), and so does `devteam.mjs hub` alone (cmdHub), which the box's boot
// starts from the image's kit. The one that gets it lists every
// instance in the block by asking each port /api/hello: a tab per instance, with that instance's
// own dashboard in a sandboxed frame on its own address. No proxy, its own Host only, a page that
// fetches only from itself and frames only the block. It does nothing in any project: the page's
// Overview can run, drain and park a fleet, but not through this server: it asks that project's
// dashboard, in its frame, and the dashboard posts to itself (index.html, "The hub's Overview").
// The one thing it keeps and the one thing it does are the owner's threads with the machine's
// operator (operator threads, below): under /operator/ it lists them, and takes the owner's turns
// as a dashboard takes an owner action, each run as the owner's own command, which types the turn
// into the operator's pane. The store is beside the operator, not in this process, so the hub still
// moves when its dashboard stops: the others retry. Something that isn't a devteam hub on the
// port: logged once, and a dashboard stops trying; the hub alone (standalone) keeps retrying whatever
// holds the port, and never exits for it.
// The list, /instances.json: { hub: 1, kit, image?, down?, instances }. down: true is never a hub's:
// only the box's gateway sets it, on the empty list it serves when no hub answers (cloud/gateway.mjs). kit is the release serving the hub,
// fixed when it starts: hub --release's, with image: true (only the box's boot passes it, so no other
// hub can claim the image's release); else the running kit's own version (kitVersion()) when it is its
// project's own checkout, or null (no project, or a kit run against someone else's: ownKitVersion). No hub reads DEVTEAM_KIT_RELEASE: the box's ENV reaches every process there.
// The rule for the list: an additive change keeps hub: 1; anything else bumps it.
export const HUB_BODY_MAX = 20000;
// The hub's owner actions, each the arguments of the owner's command or null: checked here before
// anything is spawned, and by the command again. The owner's words always go after --, so words
// that start with -- stay words; a title and a subject as --key=value, kept whole whatever they hold.
export const hubTurnOk = (v) => typeof v === 'string' && !!v.trim() && Buffer.byteLength(v.trim()) <= TURN_MAX && encodedBytes(v.trim()) <= TURN_ENCODED_MAX;
// Why the owner's message is too long for one turn, in their terms, or null.
export const hubTurnTooLong = (v) => {
  const t = v.trim(), b = Buffer.byteLength(t), e = encodedBytes(t);
  if (b > TURN_MAX) return `That message is ${b.toLocaleString('en-US')} bytes, and the most it holds is ${TURN_MAX.toLocaleString('en-US')}: shorten it by ${(b - TURN_MAX).toLocaleString('en-US')} byte${b - TURN_MAX === 1 ? '' : 's'}. Your text is still in the box; nothing was saved.`;
  if (e > TURN_ENCODED_MAX) return `That message has too many quotation marks, line breaks or backslashes to keep (each takes two places): shorten it by about ${(e - TURN_ENCODED_MAX).toLocaleString('en-US')} of them or other characters. Your text is still in the box; nothing was saved.`;
  return null;
};
export const HUB_ACTIONS = {
  'thread-new': (b) => {
    const title = typeof b.title === 'string' && b.title.trim() ? b.title.trim() : null;
    if (!hubTurnOk(b.text) || (b.title !== undefined && (!title || title.length > THREAD_TITLE_MAX || UNSAFE_TEXT.test(title))) || (b.subject != null && operatorSubjectProblem(b.subject))) return null;
    // a press's files as the command's --files: none or an empty list is none; only the count is checked
    // here, the command checks the rest (attachedFiles)
    const files = b.files === undefined ? [] : b.files;
    if (!Array.isArray(files) || files.length > FILES_MAX) return null;
    return ['operator-thread', 'new', ...(files.length ? [`--files=${JSON.stringify(files)}`] : []), ...(title ? [`--title=${title}`] : []), ...(b.subject != null ? [`--subject=${JSON.stringify(b.subject)}`] : []), '--', b.text.trim()];
  },
  'thread-say': (b) => {
    const files = b.files === undefined ? [] : b.files;
    if (!Array.isArray(files) || files.length > FILES_MAX) return null;
    return OPERATOR_THREAD_ID.test(b.id ?? '') && hubTurnOk(b.text) ? ['operator-thread', 'say', b.id, ...(files.length ? [`--files=${JSON.stringify(files)}`] : []), '--', b.text.trim()] : null;
  },
  // the rest keep no files, so a press that sends some is refused, never taken without them
  'thread-close': (b) => ((b.files === undefined || JSON.stringify(b.files) === '[]') && OPERATOR_THREAD_ID.test(b.id ?? '') ? ['operator-thread', 'close', b.id] : null),
  'thread-reopen': (b) => ((b.files === undefined || JSON.stringify(b.files) === '[]') && OPERATOR_THREAD_ID.test(b.id ?? '') && (b.text === undefined || b.text === '' || hubTurnOk(b.text)) ? ['operator-thread', 'reopen', b.id, ...(b.text?.trim() ? ['--', b.text.trim()] : [])] : null),
  start: (b) => (b.files === undefined || JSON.stringify(b.files) === '[]' ? ['operator-thread', 'start'] : null),
};
