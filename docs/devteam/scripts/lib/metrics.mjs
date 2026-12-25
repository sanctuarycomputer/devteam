/* imports start */
import fs from 'node:fs';
import path from 'node:path';
import { DAY } from './base.mjs';
import { LINK_KINDS } from './links.mjs';
import { LINK_PRS_FILE } from './state.mjs';
import { LINK_PRS_MAX_AGE_MS } from './questions.mjs';
import { LINK_PRS_UNREAD_HOURS } from './questions.mjs';
import { MODEL_PRICES } from './spend.mjs';
import { WEEK } from './state.mjs';
import { WORKTREE } from './repos.mjs';
import { batchedReads } from './base.mjs';
import { byTime } from './log-sync.mjs';
import { factsRepo } from './repos.mjs';
import { homeRecordsRef } from './repos.mjs';
import { hours } from './base.mjs';
import { isActive } from './graph.mjs';
import { isObj } from './canvas-command.mjs';
import { isSessionNotice } from './responder.mjs';
import { linkMaintains } from './links.mjs';
import { linkPrRepos } from './questions.mjs';
import { loadSettings } from './settings.mjs';
import { logObjects } from './log-sync.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { median } from './base.mjs';
import { mergeShaFor } from './repos.mjs';
import { mergedAt } from './repos.mjs';
import { modelKey } from './spend.mjs';
import { mondayOf } from './scores.mjs';
import { out } from './base.mjs';
import { ownEntry } from './canvas-command.mjs';
import { prefetchMany } from './base.mjs';
import { priceFor } from './spend.mjs';
import { projectInRepo } from './state.mjs';
import { projectRel } from './state.mjs';
import { questions } from './log-sync.mjs';
import { readJson } from './base.mjs';
import { recordsInHomeId } from './repos.mjs';
import { refAt } from './repos.mjs';
import { repo } from './repos.mjs';
import { repoReadable } from './repos.mjs';
import { runDir } from './state.mjs';
import { srcRead } from './repos.mjs';
import { threadSessionName } from './responder.mjs';
import { ticketBranchRef } from './repos.mjs';
import { ticketReviews } from './reviews.mjs';
import { tickets } from './graph.mjs';
import { turnsByThread } from './responder.mjs';
/* imports end */
export const METRICS_INTERNALS = Symbol('metrics internals');
// kit-98's weeks: the last 12 calendar weeks (Monday 00:00 UTC), oldest first, ending with this one.
export const efficiencyWeeks = (now) => Array.from({ length: 12 }, (_, i) => { const start = mondayOf(now) - (11 - i) * WEEK; return { start, end: start + WEEK }; });
// A ticket's review record as a pass of its own work, by file name: parseReview reads task-2.md as
// pass 2 and task-2-2.md as stage task-2-2, but each task-<n>.md is task n's first review (ruling
// m-20261115-204118085-supervisor). Tracks, contracts, designs and graphs aren't counted.
export function reviewPassOf(file) {
  const x = /^(spec|plan|final)-(\d+)\.md$/.exec(file);
  if (x) return { stage: x[1], first: Number(x[2]) === 1 };
  if (/^task-\d+\.md$/.test(file)) return { stage: 'task', first: true };
  if (/^task-\d+-\d+\.md$/.test(file)) return { stage: 'task', first: false };
  return null;
}
export function firstPassOf(records) {
  const firsts = records.filter((r) => r.verdict && reviewPassOf(r.file)?.first);
  return { first_passes: firsts.length, rejected: firsts.filter((r) => r.verdict === 'CHANGES').length };
}
// every ticket's records, from where reviewStats reads them (shared through reviewMemo)
export const ticketReviewWalk = () => new Map([...tickets().keys()].map((id) => { const b = ticketBranchRef(id); return [id, ticketReviews(id, b && !mergeShaFor(id) ? { ref: b } : WORKTREE)]; }));
export const TOKEN_KINDS = ['input', 'output', 'cache_read', 'cache_write'];
export function tokensByPhase(items) {
  const o = {};
  for (const r of items) { const t = (o[r.phase] ??= { input: 0, output: 0, cache_read: 0, cache_write: 0 }); for (const k of TOKEN_KINDS) t[k] += r[k]; }
  return o;
}
// The score (the design's Efficiency section): a week with 3 or more tickets is scored against the
// best (lowest) dollars and hours per point among the 12 weeks' scored weeks. A week with an escaped
// defect can't score a saving it made by letting the defect through: its spend and time are the
// lowest raw values of the other scored weeks, 0 with none.
export function scoreWeeks(weeks) {
  const scored = weeks.filter((w) => w.tickets >= 3);
  if (!scored.length) return { best: null };
  const best = { usd_per_point: Math.min(...scored.map((w) => w.usd_per_point)), hours_per_point: Math.min(...scored.map((w) => w.hours_per_point)) };
  const raw = (w, k) => (w[k] === 0 ? 1 : best[k] / w[k]);
  for (const w of scored) {
    const others = scored.filter((o) => o !== w);
    const part = (k) => (!w.escaped_defects ? Math.min(1, raw(w, k)) : others.length ? Math.min(...others.map((o) => raw(o, k))) : 0);
    const p = { spend: part('usd_per_point'), time: part('hours_per_point'), rework: w.first_pass };
    w.score = Math.round((100 * (p.spend + p.time + p.rework)) / 3);
    w.parts = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, +v.toFixed(2)]));
  }
  return { best };
}
export const SPEND_FINDINGS = ['cost-hotspot', 'costly-ticket', 'low-cache-hit', 'cost-per-point-rising', 'unpriced-model'];
// Orient: the open spend findings, each with the newest observation that recorded it (null until
// observe-metrics logs one).
export function efficiencyWaste(m) {
  const newest = new Map();
  for (const o of logObjects('observation')) if (o.source_key?.startsWith('metrics:') && (!newest.has(o.source_key) || o.created_at >= newest.get(o.source_key).created_at)) newest.set(o.source_key, o);
  return m.findings.filter((f) => SPEND_FINDINGS.includes(f.kind)).map((f) => ({ id: newest.get(`metrics:${f.kind}:${f.subject}`)?.id ?? null, kind: f.kind, subject: f.subject, detail: f.detail }));
}
// Act: the levers on trial: improvement-trial acts that cite a spend finding or name cost per point,
// newest first; running until an outcome observation cites one, then kept or dropped by the newest.
export function efficiencyTrials(perPoint) {
  const spendObs = new Set(logObjects('observation').filter((o) => SPEND_FINDINGS.includes(o.kind)).map((o) => o.id));
  const outcomes = logObjects('observation').filter((o) => o.kind === 'outcome').sort(byTime);
  const defects = logObjects('observation').filter((o) => o.kind === 'escaped-defect').map((o) => Date.parse(o.created_at));
  const now = Date.now();
  return logObjects('act').filter((a) => a.class === 'improvement-trial' && ((a.refs ?? []).some((r) => spendObs.has(r)) || /cost[- ]per[- ](merged )?point/i.test(a.what ?? '')))
    .sort(byTime).reverse().map((a) => {
      const since = Date.parse(a.created_at);
      const last = outcomes.filter((o) => (o.refs ?? []).includes(a.id)).pop();
      return {
        id: a.id, what: a.what ?? '', since: a.created_at,
        usd_per_point_start: perPoint(since - WEEK, since)?.usd_per_point ?? null, usd_per_point_now: perPoint(since, now + 1)?.usd_per_point ?? null,
        escaped_defects_since: defects.filter((t) => t >= since).length,
        state: !last ? 'running' : (last.valence ?? 0) >= 0 ? 'kept' : 'dropped',
      };
    });
}
// Model families from the top, for "a smaller model": the same version one family down, or, when
// that version isn't priced, that family's newest priced version. Priced means named exactly in
// MODEL_PRICES or settings.model_prices (priceFor's prefix fallback prices versions nobody listed).
/* model families start */
export const MODEL_FAMILIES = [['fable', 'mythos'], ['opus'], ['sonnet'], ['haiku']];
export const parseModelKey = (k) => { const x = /^claude-([a-z]+)-(\d+(?:-\d+)*)$/.exec(k ?? ''); return x ? { family: x[1], version: x[2] } : null; };
export const versionCmp = (a, b) => { const p = a.split('-').map(Number), q = b.split('-').map(Number); for (let i = 0; i < Math.max(p.length, q.length); i++) { const d = (p[i] ?? 0) - (q[i] ?? 0); if (d) return d; } return 0; };
export function smallerModel(key, priced) {
  const m = parseModelKey(key);
  const tier = m ? MODEL_FAMILIES.findIndex((f) => f.includes(m.family)) : -1;
  if (tier < 0 || tier === MODEL_FAMILIES.length - 1) return null;
  const down = MODEL_FAMILIES[tier + 1][0];
  if (priced.includes(`claude-${down}-${m.version}`)) return `claude-${down}-${m.version}`;
  const newest = priced.map(parseModelKey).filter((x) => x?.family === down).sort((a, b) => versionCmp(b.version, a.version))[0];
  return newest ? `claude-${down}-${newest.version}` : null;
}
// a model as the owner reads it: claude-sonnet-5-5 is Sonnet 5.5
export const modelWords = (key) => { const m = parseModelKey(key); return m ? `${m.family[0].toUpperCase()}${m.family.slice(1)} ${m.version.replace(/-/g, '.')}` : 'that model'; };
/* model families end */
// A suggestion's id: stable while its condition holds, never from a rank or a date, and safe as a
// thread subject (suggestion:<id>). Two subjects can make one id (a:b and a/b, or a cut at 110), and
// the id names a thread, so a list's later clash takes -2, -3 and so on, cut to stay within 110; a
// suffixed id can itself be taken (x-2 as a subject), so each is checked against every id so far.
/* suggestion ids start */
export const suggestionId = (prefix, kind, subject) => `${prefix}-${kind}-${subject}`.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 110);
export function uniqueIds() {
  const taken = new Set();
  return (id) => {
    let out = id;
    for (let n = 2; taken.has(out); n++) out = id.slice(0, 110 - `-${n}`.length) + `-${n}`;
    taken.add(out);
    return out;
  };
}
export const effId = (k, s) => suggestionId('eff', k, s);
/* suggestion ids end */
export const dollars = (x) => `$${Number.isInteger(x) ? x : x.toFixed(2)}`;
// Decide: up to five suggestions whose condition holds this week, by estimated dollars (the design's
// five kinds). ids are this week's tickets, ids12 the 12 weeks', [start, end) this week.
export function efficiencySuggestions(m, { items, walk, ids, ids12, start, end, POINTS }) {
  const ts = tickets();
  const out = [];
  const add = (kind, subject, usd, per, what, evidence) => out.push({ id: effId(kind, subject), kind, what, evidence, effect: `about ${dollars(+usd.toFixed(2))} ${per === 'once' ? 'once' : 'a week'}`, usd: +usd.toFixed(2), per });
  const recs = (id) => walk.get(id) ?? [];
  // a review pass, priced from final-review reviewer spend: the median over the 12 weeks' tickets
  // with a final record of their reviewer spend over their final records
  const perTicket = ids12.map((id) => {
    const finals = recs(id).filter((r) => r.verdict && /^final-\d+[a-z]?\.md$/.test(r.file)).length;
    const usd = items.filter((x) => x.who === id && x.role === 'reviewer' && (x.phase === 'final-review' || x.phase === 'review')).reduce((a, x) => a + x.usd, 0);
    return finals ? usd / finals : null;
  }).filter((x) => x !== null);
  // with no spend items (spend reported on phase lines only) there is no reviewer spend to price from
  const perPass = items.length ? median(perTicket) : null;
  if (perPass !== null) {
    const small = ids.filter((id) => ts.get(id)?.size === 'S' && ts.get(id)?.risk === 'normal');
    const passes = small.reduce((a, id) => a + recs(id).filter((r) => r.verdict && ['spec', 'plan'].includes(reviewPassOf(r.file)?.stage)).length, 0);
    if (passes >= 3) add('review-depth', 's-normal', passes * perPass, 'week', 'Fit review depth to small, normal-risk tickets: fewer spec and plan review rounds, keeping the final review', `${passes} spec and plan reviews this week on ${small.length} small, normal-risk ticket${small.length === 1 ? '' : 's'}, at about ${dollars(+perPass.toFixed(2))} a review`);
    for (const stage of ['spec', 'plan', 'task', 'final']) {
      const all = ids.flatMap((id) => recs(id)).filter((r) => r.verdict && reviewPassOf(r.file)?.stage === stage);
      const firsts = all.filter((r) => reviewPassOf(r.file).first);
      const rejected = firsts.filter((r) => r.verdict === 'CHANGES').length;
      if (firsts.length >= 4 && rejected / firsts.length > 0.5) add('tighter-specs', stage, (all.length - firsts.length) * perPass, 'week', `Tighten ${stage} work before it is reviewed: most first ${stage} reviews asked for changes`, `${rejected} of ${firsts.length} first ${stage} reviews asked for changes this week, and ${all.length - firsts.length} more rounds followed`);
    }
  }
  // a smaller model: one model over 90% of this week's spend above $50
  const week = items.filter((x) => x.at >= start && x.at < end);
  const total = week.reduce((a, x) => a + x.usd, 0);
  const byModel = {};
  for (const x of week) for (const [mdl, v] of Object.entries(x.by_model)) byModel[modelKey(mdl)] = (byModel[modelKey(mdl)] ?? 0) + v.usd;
  const [dom, domUsd] = Object.entries(byModel).sort((a, b) => b[1] - a[1])[0] ?? [];
  if (total > 50 && domUsd > 0.9 * total) {
    const priced = [...Object.keys(MODEL_PRICES), ...Object.keys(loadSettings().model_prices ?? {})].map(modelKey);
    const target = smallerModel(dom, priced);
    const from = priceFor(dom), to = target && priceFor(target);
    if (from && to && to.output < from.output) {
      const NOT = ['final-review', 'review', 'spec', 'plan', 'planning'];
      const work = week.filter((x) => !NOT.includes(x.phase)).reduce((a, x) => a + Object.entries(x.by_model).filter(([mdl]) => modelKey(mdl) === dom).reduce((b, [, v]) => b + v.usd, 0), 0);
      add('smaller-model', dom, work * (1 - to.output / from.output), 'week', `Try ${modelWords(target)} for building, outside reviews, specs and planning`, `${modelWords(dom)} was ${Math.round((100 * domUsd) / total)}% of this week's ${dollars(+total.toFixed(2))}, ${dollars(+work.toFixed(2))} of it outside reviews, specs and planning`);
    }
  }
  // keep the prompt cache: low-cache-hit's window, priced at its highest-spend priced model
  if (m.findings.some((f) => f.kind === 'low-cache-hit')) {
    const recent = items.filter((x) => x.at >= Date.now() - 7 * DAY);
    const inSide = recent.reduce((a, x) => a + x.input + x.cache_read + x.cache_write, 0);
    const reads = recent.reduce((a, x) => a + x.cache_read, 0);
    const spendBy = {};
    for (const x of recent) for (const [mdl, v] of Object.entries(x.by_model)) spendBy[modelKey(mdl)] = (spendBy[modelKey(mdl)] ?? 0) + v.usd;
    const model = Object.entries(spendBy).sort((a, b) => b[1] - a[1]).map(([k]) => k).find((k) => priceFor(k));
    if (model) { const p = priceFor(model); add('cache', 'prompt-cache', (Math.max(0, 0.6 * inSide - reads) * (p.input - p.read)) / 1e6, 'week', 'Keep the prompt cache: resume sessions instead of relaunching them, and keep prompts stable at the start', `${inSide ? Math.round((100 * reads) / inSide) : 0}% of input tokens were cache reads in the last 7 days, short of 60%`); }
  }
  // a costly ticket: its spend above the median per point (as the finding counts it), once
  const pp = (id) => (m.cost.by_ticket[id] ?? 0) / (POINTS[ts.get(id)?.size] ?? 1);
  const merged = [...ts.keys()].filter((id) => mergedAt(id) && m.cost.by_ticket[id] !== undefined).map(pp).sort((a, b) => a - b);
  const med = merged[Math.floor(merged.length / 2)];
  for (const f of m.findings.filter((x) => x.kind === 'costly-ticket')) {
    const points = POINTS[ts.get(f.subject)?.size] ?? 1;
    const spent = m.cost.by_ticket[f.subject] ?? 0;
    add('costly-ticket', f.subject, spent - med * points, 'once', `Find where ${f.subject}'s spend went, and try a lever on the next tickets like it`, `${dollars(+spent.toFixed(2))} on ${points} point${points === 1 ? '' : 's'}, against a median of ${dollars(+med.toFixed(2))} a point`);
  }
  return out.sort((a, b) => b.usd - a.usd || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, 5);
}
export function efficiencyData(m, now = Date.now()) {
  const { cycles, ticketUsd, perPoint, items, POINTS } = m[METRICS_INTERNALS];
  const weekIds = [];
  const walk = ticketReviewWalk();
  const defects = logObjects('observation').filter((o) => o.kind === 'escaped-defect').map((o) => Date.parse(o.created_at));
  const r2 = (x) => +x.toFixed(2);
  const W12 = efficiencyWeeks(now);
  const weeks = W12.map(({ start, end }) => {
    // the week's tickets: merged in it with spend recorded, the set perPoint counts
    const done = cycles.filter((c) => { const t = mergedAt(c.id); return t >= start && t < end && ticketUsd[c.id] !== undefined; });
    weekIds.push(done.map((c) => c.id));
    const pp = perPoint(start, end);
    const points = pp?.points ?? 0;
    const fp = done.map((c) => firstPassOf(walk.get(c.id) ?? [])).reduce((a, f) => ({ n: a.n + f.first_passes, bad: a.bad + f.rejected }), { n: 0, bad: 0 });
    // the week's spend items: those timed in it, as collectMetrics selects them for its window
    const its = items.filter((x) => x.at >= start && x.at < end);
    const usd = {};
    for (const r of its) usd[r.phase] = (usd[r.phase] ?? 0) + r.usd;
    const inSide = its.reduce((a, x) => a + x.input + x.cache_read + x.cache_write, 0);
    return {
      starts_at: new Date(start).toISOString(), tickets: done.length, points, usd_per_point: pp?.usd_per_point ?? null,
      hours_per_point: points ? r2(done.reduce((a, c) => a + c.ms, 0) / 3600000 / points) : null,
      first_pass: fp.n ? r2((fp.n - fp.bad) / fp.n) : 1, first_passes: fp.n,
      cache_read_share: inSide ? r2(its.reduce((a, x) => a + x.cache_read, 0) / inSide) : null,
      escaped_defects: defects.filter((t) => t >= start && t < end).length,
      usd_by_phase: Object.fromEntries(Object.entries(usd).map(([k, v]) => [k, r2(v)])), tokens_by_phase: tokensByPhase(its),
      score: null, parts: null,
    };
  });
  const { best } = scoreWeeks(weeks);
  return { weeks, best, score: { this_week: weeks[11].score, last_week: weeks[10].score }, parts: weeks[11].parts,
    observe: { phase_hours: m.phase_hours, phase_usd: m.phase_usd, by_model: m.cost.by_model, tokens: m.cost.tokens, tokens_by_phase: tokensByPhase(items.filter((x) => x.at >= (Date.parse(m.since ?? '') || 0))) },
    waste: efficiencyWaste(m), trials: efficiencyTrials(perPoint),
    suggestions: efficiencySuggestions(m, { items, walk, ids: weekIds[11], ids12: weekIds.flat(), start: W12[11].start, end: W12[11].end, POINTS }) };
}

// How many places below a goal's priority the unstarted work it waits on must be to be a finding.
export const PRIORITY_INVERSION_GAP = 3;

// A repo link the supervisor maintains: open PRs to review, fix, comment on and merge, and (with
// its own release: "tag") releases to cut. Nothing else notices when that work stops, so:
// pr-unreviewed, an open PR (not the fleet's own, not a draft) whose head has had no review for
// LINK_PR_STALL_MS; pr-changes-unanswered, one whose latest review says CHANGES at its head that
// long, with nothing posted on the PR since, so its author never saw the findings; release-due,
// merges on the link's main waiting RELEASE_DUE_HOURS since its latest tag. A review is a record
// under run/reviews/ in a folder or file named for the PR (…pr-<n>/…md, …pr-<n>…md) whose
// "Verdict: APPROVE|CHANGES <full sha>" names the head (run/reviews/<link>-pr-<n>/, or
// <maintain.reviews>-pr-<n>/, or a bare pr-<n> when there's one GitHub link), or a person's review
// of that head on the forge. A PR whose reviews or comments ran past gh's page raises nothing.
// The PRs come from the tick's read (fetchLinkPrs); with no good read nothing about PRs is raised,
// and reads failing for LINK_PRS_UNREAD_HOURS are a low link-prs-unread.
// 15 min: a supervisor that maintains a repo looks at a new head within a tick or two, not a day
// later (a restart wipes its memory of what it meant to review, so the finding is what brings it back)
export const LINK_PR_STALL_MS = 15 * 60000;
export const RELEASE_DUE_HOURS = 6;
export function linkPrReviewRecords(ids, prefixes = new Map()) {
  const root = path.join(runDir, 'reviews');
  const byPr = new Map();
  const put = (key, file) => {
    let text, st;
    try { st = fs.statSync(file); if (!st.isFile() || st.size > 1e6) return; text = fs.readFileSync(file, 'utf8'); } catch { return; }
    const v = [...text.matchAll(/^Verdict:[ \t]*(APPROVE|CHANGES)[ \t]+([0-9a-f]{40}(?:[0-9a-f]{24})?)[ \t]*$/gm)].pop();
    // when the record was written: its birth time where the filesystem keeps one, so filling in a
    // Disposition later doesn't move it past a comment already posted
    const at = st.birthtimeMs > 0 ? Math.min(st.birthtimeMs, st.mtimeMs) : st.mtimeMs;
    if (v) (byPr.get(key) ?? byPr.set(key, []).get(key)).push({ verdict: v[1], sha: v[2], at, file: path.relative(mainRoot, file) });
  };
  // <link>-pr-<n> names the link; a bare pr-<n> (not <other>-pr-<n>) counts only when there is one GitHub repo link
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const named = ids.flatMap((id) => [[id, id], ...(prefixes.has(id) ? [[id, prefixes.get(id)]] : [])]).sort((a, b) => b[1].length - a[1].length).map(([id, pre]) => [id, new RegExp(`(?:^|[^a-z0-9])${esc(pre)}-pr-(\\d+)(?![0-9])`, 'i')]);
  const keyOf = (name) => {
    for (const [id, re] of named) { const m = re.exec(name); if (m) return `${id}#${Number(m[1])}`; }
    const m = /(?:^|[^a-z0-9-])pr-(\d+)(?![0-9])/i.exec(name);
    return m && ids.length === 1 ? `${ids[0]}#${Number(m[1])}` : null;
  };
  let entries = [];
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { return byPr; }
  for (const e of entries) {
    const key = keyOf(e.name);
    if (!key) continue;
    if (e.isDirectory()) { let fs2 = []; try { fs2 = fs.readdirSync(path.join(root, e.name)); } catch {} for (const f of fs2) if (f.endsWith('.md')) put(key, path.join(root, e.name, f)); }
    else if (e.name.endsWith('.md')) put(key, path.join(root, e.name));
  }
  return byPr;
}
export function linkDutyFindings(settings, now, add) {
  const stall = LINK_PR_STALL_MS;
  // how long, in the unit that reads: minutes under an hour
  const waitedFor = (ms) => (ms < 3600000 ? `${Math.max(1, Math.floor(ms / 60000))} min` : `${Math.floor(ms / 3600000)} h`);
  let read = {};
  try { read = readJson(LINK_PRS_FILE); } catch {}
  const repos = linkPrRepos(settings);
  const records = repos.some(([id]) => ownEntry(read, id)) ? linkPrReviewRecords(repos.map(([id]) => id), new Map(repos.map(([id]) => [id, settings.links[id].maintain.reviews]).filter(([, p]) => typeof p === 'string'))) : new Map();
  const hours = (ms) => Math.floor(ms / 3600000);
  for (const [id, spec] of repos) {
    const entry = ownEntry(read, id);
    if (!entry) continue;
    // a failing or old read (the tick's budget cut it) raises no PR finding from what it last saw,
    // and says so once that has lasted
    const age = now - (Date.parse(entry.at) || 0);
    if (entry.failing_since || age > LINK_PRS_MAX_AGE_MS) {
      const unread = entry.failing_since ? now - (Date.parse(entry.failing_since) || now) : age;
      if (unread > LINK_PRS_UNREAD_HOURS * 3600000) add('low', 'link-prs-unread', id, `${id}'s open PRs haven't been read for ${hours(unread)} h${entry.at ? ` (last read ${entry.at})` : ''}: ${entry.failing_since ? entry.error ?? 'gh failed' : "the tick's time budget ran out first"}`, `check gh on this machine (gh auth status; gh pr list -R ${spec} --state open --limit 5): until it reads, pr-unreviewed and pr-changes-unanswered can't fire for ${id}`);
      continue;
    }
    if (!Array.isArray(entry.prs)) continue;
    for (const pr of entry.prs) {
      if (!Number.isInteger(pr?.number) || typeof pr.head !== 'string' || pr.truncated) continue;
      const subject = `${id}#${pr.number}`;
      const mine = (records.get(subject) ?? []).sort((a, b) => a.at - b.at);
      const atHead = mine.filter((r) => r.sha === pr.head);
      const forgeAtHead = pr.forge_reviews ?? [];
      const latest = mine.at(-1);
      if (latest && latest.verdict === 'CHANGES' && latest.sha === pr.head) {
        const since = now - latest.at;
        const answered = pr.last_comment_at && Date.parse(pr.last_comment_at) > latest.at;
        if (since > stall && !answered) add('medium', 'pr-changes-unanswered', subject, `review ${latest.file} asked for changes at its head ${pr.head.slice(0, 12)} ${waitedFor(since)} ago, and nothing has been posted on the PR since: its author hasn't seen the findings`, `comment the findings to its author on ${pr.url ?? `the PR`} (gh pr comment ${pr.number} --body-file ${latest.file}); a fix the fleet should make is a ticket in ${id}`);
        continue;
      }
      if (atHead.length || forgeAtHead.length) continue;
      const waited = now - (Date.parse(pr.head_at) || now);
      if (waited > stall) add('medium', 'pr-unreviewed', subject, `"${pr.title}" has waited ${waitedFor(waited)} at head ${pr.head.slice(0, 12)} with no review of that head`, `review it in a fresh session (a record under ${path.relative(mainRoot, path.join(runDir, 'reviews', `${settings.links[id].maintain.reviews ?? id}-pr-${pr.number}`))}/ ending "Verdict: APPROVE|CHANGES <head>"), then comment the verdict to its author`);
    }
  }
  // release-due: only for a repo link whose releases the supervisor keeps (maintain.releases) and
  // that releases from a tag, read from its local main as the tick fetched it (with its v* tags),
  // against the nearest release tag on it (v*, not a release candidate, as releasedInAt).
  for (const [id, l] of Object.entries(settings.links ?? {})) {
    if (!LINK_KINDS[l?.kind]?.hostsComponents || !linkMaintains(l, 'releases') || LINK_KINDS[l.kind].effectiveSettings(l, settings).release !== 'tag' || !repoReadable(id)) continue;
    const R = repo(id);
    const ref = R.mainRef();
    if (!ref) continue;
    const tag = R.git(['describe', '--tags', '--abbrev=0', '--match', 'v*', '--exclude', '*-rc*', ref]);
    if (!tag) continue;
    const rows = (R.git(['log', '--first-parent', '--format=%ct', `refs/tags/${tag}..${ref}`]) ?? '').split('\n').filter(Boolean);
    if (!rows.length) continue;
    const waited = now - Number(rows.at(-1)) * 1000;
    if (waited > RELEASE_DUE_HOURS * 3600000) add('medium', 'release-due', id, `${rows.length} commit(s) on ${id}'s main since ${tag}, the oldest waiting ${hours(waited)} h`, `a tag on ${id} deploys to production, so a release is a release-production decision on its ladder (decide, or ask the owner), or record why it waits (observe)`);
  }
}
// Model tiers (worker.md §3): each plan task's `Model: fast | strong` line, decided before the build,
// against what the build spent. Over recent tickets (merged in the last 14 days, or building in them)
// whose plan has tier lines: fast and strong task counts, model misses (a fast task redone on strong), and each
// ticket's build spend on a cheaper model than the dearest it used there, priced by output tokens. A
// ticket is unrouted when its plan has fast tasks not marked built here, its build cost at least $2,
// none of it on an unpriced model, and under 5% of it went to a cheaper model: the plan chose fast
// and the build ran it all on strong. A worker's own cheap subagents (reading, running tests) count
// toward the 5% too, so a build can clear it with every fast task still built on strong: the
// finding is a floor, not proof of routing. Vendor-neutral:
// "cheaper" is read from prices, not from model names.
export const TIER_LINE = /^[\s>*_-]*(?:\*\*)?Model(?:\*\*)?:(?:\*\*)?[ \t]*[`*_]*(fast|strong)\b/gim;
// a fast task built in the worker's own session on purpose: "- Built here: <why>" under it (worker.md
// §3), or the "(inline)" older plans wrote on its Model line
export const BUILT_HERE = /^[\s>*_-]*Built here:|\binline\b/im;
export const TIER_WINDOW_DAYS = 14;
export function ticketRecordText(id, rel) {
  const b = ticketBranchRef(id);
  const src = b && !mergeShaFor(id) ? { ref: b } : WORKTREE;
  if (recordsInHomeId(id)) { const ref = src.ref ? homeRecordsRef(id) : mainRef(); return ref ? srcRead({ ref }, `tickets/${id}/${rel}`) : null; }
  const R = factsRepo(id);
  return R ? srcRead(R.name === 'home' ? src : { ...src, repo: R }, `tickets/${id}/${rel}`) : null;
}
// The same file of many tickets, read at once: what ticketRecordText then finds already read. Only where
// it would read home at a commit; anything else it still asks for itself.
export function prefetchRecordTexts(ids, rel) {
  if (!batchedReads()) return;
  const pairs = [];
  for (const id of ids) {
    if (!recordsInHomeId(id) || !projectInRepo) continue;
    const b = ticketBranchRef(id);
    const ref = b && !mergeShaFor(id) ? homeRecordsRef(id) : mainRef();
    const sha = ref ? refAt(ref) : null;
    if (sha) pairs.push([sha, `${projectRel}/tickets/${id}/${rel}`]);
  }
  prefetchMany(pairs);
}
export function modelTierStats(items, now = Date.now()) {
  const from = now - TIER_WINDOW_DAYS * 86400000;
  const out = { window_days: TIER_WINDOW_DAYS, tickets: 0, fast_tasks: 0, strong_tasks: 0, fast_built_here: 0, misses: 0, miss_rate: null, build_usd: 0, build_usd_cheaper: 0, cheaper_share: null, unrouted: [] };
  const build = new Map();
  const builtAt = new Map();
  for (const it of items) if (it.phase === 'build') { builtAt.set(it.who, Math.max(builtAt.get(it.who) ?? 0, it.at)); const b = build.get(it.who) ?? {}; for (const [mdl, v] of Object.entries(it.by_model ?? {})) b[mdl] = (b[mdl] ?? 0) + v.usd; build.set(it.who, b); }
  // merged in the window, or not merged and building in it
  const counted = [...tickets()].filter(([id, t]) => { const merged = mergedAt(id); return !(merged ? merged < from : !isActive(t) || (builtAt.get(id) ?? 0) < from); }).map(([id]) => id);
  prefetchRecordTexts(counted, 'plan.md');
  for (const id of counted) {
    const plan = ticketRecordText(id, 'plan.md');
    if (!plan) continue;
    // each task's text runs from its Model line to the next one
    const marks = [...plan.matchAll(TIER_LINE)];
    if (!marks.length) continue;
    const tasks = marks.map((x, i) => ({ tier: x[1].toLowerCase(), text: plan.slice(x.index, marks[i + 1]?.index ?? plan.length) }));
    const fastTasks = tasks.filter((x) => x.tier === 'fast');
    const routable = fastTasks.filter((x) => !BUILT_HERE.test(x.text)).length;
    out.tickets++; out.fast_tasks += fastTasks.length; out.strong_tasks += tasks.length - fastTasks.length; out.fast_built_here += fastTasks.length - routable;
    // a miss is noted in that task's review (task-<n>.md, a later pass task-<n>-<pass>.md): once per task, however many passes
    // or a final restating it
    const rb = ticketBranchRef(id);
    const missed = new Set(ticketReviews(id, rb && !mergeShaFor(id) ? { ref: rb } : WORKTREE).filter((r) => r.model_miss && /^task-\d+(?:-\d+)?[a-z]?\.md$/.test(r.file)).map((r) => r.file.match(/^task-(\d+)/)[1]));
    out.misses += missed.size;
    const b = build.get(id) ?? {};
    const priced = Object.entries(b).map(([mdl, usd]) => ({ usd, out: priceFor(modelKey(mdl))?.output ?? null }));
    // a build with spend on an unpriced model can't say what was cheaper: not judged (unpriced-model asks for prices)
    const unpriced = priced.some((x) => x.out === null && x.usd > 0);
    const top = Math.max(0, ...priced.map((x) => x.out ?? 0));
    const usd = priced.reduce((a, x) => a + x.usd, 0);
    const cheaper = priced.filter((x) => x.out !== null && x.out < top).reduce((a, x) => a + x.usd, 0);
    out.build_usd += usd; out.build_usd_cheaper += cheaper;
    if (routable && !unpriced && usd >= 2 && cheaper / usd < 0.05) out.unrouted.push({ id, fast_tasks: routable, tasks: tasks.length, build_usd: +usd.toFixed(2) });
  }
  out.miss_rate = out.fast_tasks ? +(out.misses / out.fast_tasks).toFixed(2) : null;
  out.cheaper_share = out.build_usd ? +(out.build_usd_cheaper / out.build_usd).toFixed(2) : null;
  out.build_usd = +out.build_usd.toFixed(2); out.build_usd_cheaper = +out.build_usd_cheaper.toFixed(2);
  return out;
}
// reviewsSince: only `metrics --since` windows first passes by their dates; every other caller (the
// retro, the dashboard) keeps all-time review counts, as before review records were dated.
// Reply latency, from the log alone (metrics' latency; the reply-slow finding). Each measure starts
// at an owner's act and ends at the agents' answer to it, in seconds:
// - first_reply_s: an owner's turn (the first of a run of them) to the next turn of anyone else, or
//   to the thread's working mark while one names it and no turn has come yet (run/, live only);
// - real_reply_s: the same turn to the next such turn that isn't pending (thread reply --pending);
// - handoff_s: the responder's hand-off to the supervisor's next turn in that thread, or a line
//   naming the hand-off (re), as settledByLanding and openHandoffs read it settled;
// - note_round_s: the owner's Hand over of an artifact note to the first mark on it (addressed);
// - answer_to_act_s: an Inbox answer to the asker's next line naming that question.
// - to_pane_s and pane_to_first_s: a first reply split at the turn's typed_at, the kit's hop (the
//   turn written to typed into a pane) and the agent's (typed to its first reply); only turns typed
//   at once carry typed_at, never a held or queued one.
// Each over the last 7 days and the last 24 hours, by when it started: p50 and p90 (nearest rank)
// and how many. Artifact notes' turns go to nobody (Hand over sends them), so only note_round
// times them. slow_turns: of the last 50 owner turns in 7 days, those whose first reply took over
// their route's budget (budgetS(turn), seconds), or that still wait past it while owed (owedIn's
// rule: written after the thread's last resolve); handoff_p50_s: the median of the last 50
// hand-offs in 7 days, one still open (as openHandoffs reads it) counted at its age so far (a floor).
// null when the window has none of any of them.
export function replyLatency(objects, lines, now, { budgetS, working = {} }) {
  const since = now - 7 * DAY;
  const at = (x) => Date.parse(x);
  const samples = { first_reply_s: [], real_reply_s: [], to_pane_s: [], pane_to_first_s: [], handoff_s: [], note_round_s: [], answer_to_act_s: [] };
  const turns = turnsByThread(objects);
  const runs = [];
  for (const [id, ts] of turns) {
    const t = objects.get(id);
    if (t?.type !== 'thread' || (isObj(t.subject) && t.subject.kind === 'artifact')) continue;
    const resolvedAt = (t.updates ?? []).filter((x) => x.status === 'resolved').map((x) => String(x.at)).sort().pop() ?? '';
    ts.forEach((u, i) => {
      if (u.created_by !== 'owner' || ts[i - 1]?.created_by === 'owner' || at(u.created_at) < since) return;
      const later = ts.slice(i + 1).filter((x) => x.created_by !== 'owner' && !isSessionNotice(x));
      const w = working[id];
      const mark = !later.length && isObj(w) && typeof w.at === 'string' && w.at >= u.created_at ? w.at : null;
      const first = later[0]?.created_at ?? mark;
      const real = later.find((x) => x.pending !== true)?.created_at ?? null;
      if (first) samples.first_reply_s.push([at(u.created_at), at(first) - at(u.created_at)]);
      if (real) samples.real_reply_s.push([at(u.created_at), at(real) - at(u.created_at)]);
      const typed = typeof u.typed_at === 'string' && u.typed_at >= u.created_at ? u.typed_at : null;
      if (typed) samples.to_pane_s.push([at(u.created_at), at(typed) - at(u.created_at)]);
      if (typed && first && first >= typed) samples.pane_to_first_s.push([at(u.created_at), at(first) - at(typed)]);
      const owed = String(u.created_at) > resolvedAt;
      runs.push({ from: at(u.created_at), ms: first ? at(first) - at(u.created_at) : owed ? now - at(u.created_at) : null, open: !first, budget: budgetS(u) });
    });
  }
  // IT-S1 and IT-S2 (interactive threads): each owner turn routed to its thread's own session, to that
  // session's first turn after it; cold when the turn started or woke the session (a made or resumed
  // session act from the turn up to the reply, or a minute on while none came), warm otherwise
  const sessionStarts = new Map();
  for (const l of lines) {
    if (l.type !== 'act' || l.class !== 'worker-slots') continue;
    const m = /^(?:made|resumed) session (session-\S+) in /.exec(String(l.what ?? ''));
    if (m) (sessionStarts.get(m[1]) ?? sessionStarts.set(m[1], []).get(m[1])).push(at(l.at));
  }
  const own = [];
  for (const [id, ts] of turns) {
    ts.forEach((u, i) => {
      if (u.created_by !== 'owner' || u.routed_to !== 'session' || u.routed_session !== threadSessionName(id)) return;
      const reply = ts.slice(i + 1).find((x) => x.created_by === u.routed_session);
      const from = at(u.created_at);
      const to = reply ? at(reply.created_at) : null;
      own.push({ from, ms: to === null ? null : to - from, cold: (sessionStarts.get(u.routed_session) ?? []).some((x) => x >= from && x <= (to ?? from + 60000)) });
    });
  }
  const supTurn = new Map();
  for (const ts of turns.values()) for (const u of ts) if (u.created_by === 'supervisor' && !isSessionNotice(u)) (supTurn.get(u.thread) ?? supTurn.set(u.thread, []).get(u.thread)).push(u.created_at);
  // a hand-off is settled by the supervisor's re alone (handledMessages, ruling a-20261123-051656528):
  // another session's line naming it settles nothing
  const reOf = new Map();
  for (const o of objects.values()) if ((o.type === 'message' || o.type === 'question') && o.created_by === 'supervisor' && typeof o.re === 'string' && !(reOf.get(o.re) <= o.created_at)) reOf.set(o.re, o.created_at);
  const handoffs = [];
  for (const h of objects.values()) {
    if (h.type !== 'message' || h.kind !== 'handoff' || typeof h.thread !== 'string' || at(h.created_at) < since) continue;
    const ends = [(supTurn.get(h.thread) ?? []).find((x) => x > h.created_at), reOf.get(h.id)].filter((x) => typeof x === 'string' && x > h.created_at).sort();
    if (ends.length) samples.handoff_s.push([at(h.created_at), at(ends[0]) - at(h.created_at)]);
    handoffs.push({ from: at(h.created_at), ms: ends.length ? at(ends[0]) - at(h.created_at) : now - at(h.created_at), open: !ends.length });
  }
  const marks = [...objects.values()].filter((o) => o.type === 'message' && o.kind === 'addressed' && typeof o.thread === 'string');
  for (const t of objects.values()) {
    if (t.type !== 'thread' || !isObj(t.subject) || t.subject.kind !== 'artifact') continue;
    for (const h of t.updates ?? []) {
      if (h.by !== 'owner' || !isObj(h.handed) || typeof h.handed.to !== 'string' || at(h.at) < since) continue;
      const m = marks.filter((x) => x.thread === t.id && (x.created_by === h.handed.to || x.created_by === 'supervisor') && x.created_at > h.at).sort(byTime)[0];
      if (m) samples.note_round_s.push([at(h.at), at(m.created_at) - at(h.at)]);
    }
  }
  const answered = questions().filter((q) => q.status === 'answered' && typeof q.answered_at === 'string' && at(q.answered_at) >= since).map((q) => ({ id: q.id, answered_at: q.answered_at, created_by: objects.get(q.id)?.created_by }));
  if (answered.length) {
    const first = answered.map((q) => q.answered_at).sort()[0];
    const askers = new Set(answered.map((q) => q.created_by));
    const said = lines.filter((l) => askers.has(l.by) && typeof l.at === 'string' && l.at > first).map((l) => ({ l, text: JSON.stringify(l) })).sort((a, b) => a.l.at.localeCompare(b.l.at));
    for (const q of answered) {
      const next = said.find((x) => x.l.by === q.created_by && x.l.at > q.answered_at && (x.l.id === q.id || x.text.includes(q.id)));
      if (next) samples.answer_to_act_s.push([at(q.answered_at), at(next.l.at) - at(q.answered_at)]);
    }
  }
  const pct = (xs, p) => { if (!xs.length) return null; const a = [...xs].sort((x, y) => x - y); return a[Math.max(0, Math.ceil((p / 100) * a.length) - 1)]; };
  const stats = (xs, from) => { const s = xs.filter(([t]) => t >= from).map(([, ms]) => Math.round(ms / 1000)); return { p50: pct(s, 50), p90: pct(s, 90), n: s.length }; };
  if (!runs.length && !handoffs.length && !own.length && !Object.values(samples).some((s) => s.length)) return null;
  const last50 = (xs) => xs.filter((x) => x.ms !== null).sort((a, b) => b.from - a.from).slice(0, 50);
  // the design's reading: the last 50 answered owner turns in session-routed threads, whenever they were
  const own50 = last50(own);
  const ownStats = (xs) => { const ms = xs.map((x) => Math.round(x.ms / 1000)); return { p50: pct(ms, 50), p90: pct(ms, 90), n: ms.length }; };
  const recent = last50(runs);
  const hand50 = last50(handoffs);
  return {
    ...Object.fromEntries(Object.entries(samples).map(([k, xs]) => [k, { d7: stats(xs, since), h24: stats(xs, now - DAY) }])),
    slow_turns: { slow: recent.filter((x) => x.ms > x.budget * 1000).length, of: recent.length, waiting: recent.filter((x) => x.open).length },
    handoff_p50_s: hand50.length ? Math.round(pct(hand50.map((x) => x.ms), 50) / 1000) : null,
    handoffs_open: hand50.filter((x) => x.open).length,
    // IT-S1 (warm: p50 <= 10 s, p90 <= 30 s) and IT-S2 (cold start or resume: p50 <= 30 s, p90 <= 60 s)
    thread_sessions: { warm: ownStats(own50.filter((x) => !x.cold)), cold: ownStats(own50.filter((x) => x.cold)), waiting: own.filter((x) => x.ms === null).length, targets: THREAD_SESSION_TARGETS },
  };
}
export const THREAD_SESSION_TARGETS = Object.freeze({ warm: { p50: 10, p90: 30 }, cold: { p50: 30, p90: 60 } });
// log-unsynced (supervisor.md §3 step 12): run/log is gitignored, and log-sync is all that carries
// it to origin (the chore-log branch, then main), so a supervisor whose ticks stop running it leaves
// the log on one machine's disk with nothing said (seen for 7 and 9 days on one box). What origin
// holds runs through the stamp of origin/chore-log's tip ("chore-log: log through <at>", else its
// commit time), as the tick's fetch or log-sync's own push left that ref (no network here); with no
// such ref (never synced, or pruned after a merge), the newest "merged chore-log" act; with neither,
// the log's first line, so a repo that never synced gets LOG_UNSYNCED_HOURS of logging first. What
// log-sync would carry is run/log's newest line: each live file's last line, from the fold's tails,
// not a pass over the lines. Raised when that line is over LOG_UNSYNCED_HOURS newer; null otherwise.
export const LOG_UNSYNCED_HOURS = 24;
