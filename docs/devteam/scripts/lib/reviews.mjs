/* imports start */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DOOR_PICK_LINE } from './log-sync.mjs';
import { FULL_SHA } from './base.mjs';
import { HOME_CWD } from './base.mjs';
import { LINK_KINDS } from './links.mjs';
import { REVIEW_DEPTH } from './ask.mjs';
import { SELFCHECK_STAGES } from './questions.mjs';
import { SETTINGS_DEFAULTS } from './settings-defaults.mjs';
import { UNSAFE_TEXT_ALL } from './links.mjs';
import { WORKTREE } from './repos.mjs';
import { approvalOf } from './panes.mjs';
import { approvedBy } from './panes.mjs';
import { byTime } from './log-sync.mjs';
import { canonical } from './settings.mjs';
import { command } from './state.mjs';
import { committedComponents } from './repos.mjs';
import { compileLines } from './graph.mjs';
import { componentsOf } from './graph.mjs';
import { componentsOn } from './links.mjs';
import { correctionOf } from './log-sync.mjs';
import { coverage } from './graph.mjs';
import { detachedWorktree } from './pr-checks.mjs';
import { devteamLine } from './links.mjs';
import { draftBlob } from './questions.mjs';
import { draftPath } from './questions.mjs';
import { execFileSync } from 'node:child_process';
import { factGet } from './base.mjs';
import { factSet } from './base.mjs';
import { factsRepo } from './repos.mjs';
import { features } from './graph.mjs';
import { gateEnv } from './check-ticket.mjs';
import { generatedFileProblems } from './graph.mjs';
import { generatedFilesFor } from './graph.mjs';
import { generatedRegionProblems } from './graph.mjs';
import { generatedRegionsFor } from './graph.mjs';
import { gentleArgv } from './check-ticket.mjs';
import { gentlePlan } from './check-ticket.mjs';
import { git } from './base.mjs';
import { globsOverlap } from './graph.mjs';
import { hasWild } from './graph.mjs';
import { headIn } from './repos.mjs';
import { homeRecordsRef } from './repos.mjs';
import { isActive } from './graph.mjs';
import { isHandoffFile } from './fleet.mjs';
import { isObj } from './canvas-command.mjs';
import { json } from './base.mjs';
import { judgedNamesOf } from './graph.mjs';
import { landedSha } from './graph.mjs';
import { landingTree } from './check-ticket.mjs';
import { leafWords } from './graph.mjs';
import { linesDeclared } from './links.mjs';
import { loadSettings } from './settings.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { mainRef } from './log.mjs';
import { mainSha } from './log.mjs';
import { mdSection } from './questions.mjs';
import { mdTables } from './questions.mjs';
import { memo } from './graph.mjs';
import { mergeShaFor } from './repos.mjs';
import { out } from './base.mjs';
import { ownEntry } from './canvas-command.mjs';
import { ownersIn } from './graph.mjs';
import { partsChanged } from './graph.mjs';
import { pathMatches } from './graph.mjs';
import { prefetchDrafts } from './questions.mjs';
import { projectInRepo } from './state.mjs';
import { projectRel } from './state.mjs';
import { proofProblem } from './sessions.mjs';
import { proofVerdict } from './sessions.mjs';
import { questionView } from './log-sync.mjs';
import { readLog } from './log-sync.mjs';
import { recordsHomeSetting } from './repos.mjs';
import { recordsInHome } from './repos.mjs';
import { recordsInHomeId } from './repos.mjs';
import { recordsReadable } from './repos.mjs';
import { recordsRepo } from './repos.mjs';
import { recurringRegistry } from './state.mjs';
import { repo } from './repos.mjs';
import { repoOfTicketId } from './repos.mjs';
import { resolveCommit } from './log-sync.mjs';
import { sameDraft } from './questions.mjs';
import { selfCheckGap } from './questions.mjs';
import { selfCheckedBefore } from './questions.mjs';
import { selfChecks } from './questions.mjs';
import { settingsAt } from './settings.mjs';
import { sha256 } from './lens.mjs';
import { showBytes } from './sessions.mjs';
import { slug } from './base.mjs';
import { spawnSync } from 'node:child_process';
import { srcList } from './repos.mjs';
import { srcRead } from './repos.mjs';
import { ticketBranchRef } from './repos.mjs';
import { ticketDraftRef } from './questions.mjs';
import { tickets } from './graph.mjs';
import { timedOut } from './box-pins.mjs';
import { touchPart } from './graph.mjs';
import { touchPath } from './graph.mjs';
import { trimSlash } from './graph.mjs';
import { warn } from './base.mjs';
import { warnLeftInRepo } from './repos.mjs';
/* imports end */
// A cell may hold an escaped pipe (\|), as GitHub tables allow; only an unescaped | separates cells.
export const tableCells = (row) => row.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

// When a review was made, from its first "- Date:" line, as ms in UTC; null when the line can't be read
// for certain. It reads a day, or a day and time ("2026-11-20", "2026-11-20T19:40Z", with seconds, a
// space for the T), alone or followed by UTC or a note in brackets; and what "date -u" prints
// ("Wed Dec  2 17:45:49 UTC 2026"). A bracket that is only another zone, "(PST)" or "(UTC+2)", is no note,
// and a time with no Z takes only UTC: whatever else follows it, "(Berlin)", may be its zone.
function reviewDate(text) {
  const line = text.match(/^-[ \t]*Date:(.*)/m)?.[1].trim() ?? '';
  const iso = line.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z?))?(?:[ \t]+(?:UTC|\(([^()]*)\)))?$/);
  const unix = line.match(/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) {1,2}(\d{1,2}) (\d{2}:\d{2}:\d{2}) UTC (\d{4})$/);
  if (!iso && !unix) return null;
  // a short word, an offset, Area/City, PST8PDT, "Pacific" or "... time": a zone, or too like one to ignore
  const zone = /^(?:[a-z]{2,5}|(?:[a-z]{2,5})?[ \t]*[+\u2212-]\d{1,2}(?::?\d{2})?|[a-z]{3,4}\d{1,2}[a-z]{0,4}|[a-z][\w+-]*(?:\/[\w+-]+)+|pacific|mountain|central|eastern|.*\btime)$/i;
  const note = iso?.[6]?.trim() ?? '';
  if (iso?.[6] !== undefined && iso[4] && !iso[5] && !/^utc$/i.test(note)) return null;
  if (!/^utc$/i.test(note) && note.split(',').every((part) => zone.test(part.trim()))) return null;
  const month = unix ? 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(unix[2]) / 3 : Number(iso[2]) - 1;
  const date = Number(unix ? unix[3] : iso[3]);
  const time = unix ? unix[4] : iso[4];
  const day = new Date(Date.UTC(Number(unix ? unix[5] : iso[1]), month, date));
  // Date rolls 30 February over to March: a day that doesn't exist is no date
  if (day.getUTCMonth() !== month || day.getUTCDate() !== date) return null;
  if (unix && 'SunMonTueWedThuFriSat'.indexOf(unix[1]) / 3 !== day.getUTCDay()) return null;
  const ms = time ? Date.parse(`${day.toISOString().slice(0, 10)}T${time}Z`) : day.getTime();
  // a date after now is author-asserted and would sit in last_7d forever: undated
  return Number.isFinite(ms) && ms <= Date.now() + 5 * 60000 ? ms : null;
}

// the category words a Finding opens with (quality.md §3)
export const REVIEW_CATEGORIES = ['weak-check', 'code-fact', 'undecided', 'defect', 'contradicts', 'coverage', 'harness', 'untraced', 'tldr', 'touches', 'other'];
// A record is <stage>-<pass>[<track>].md with "- Reviewer: <name>" and a last line
// "Verdict: APPROVE|CHANGES <full sha>"; findings are table rows whose id is a capital prefix and a
// number (F1, R2, CR3) under a header with a Disposition column.
export function parseReview(file, text) {
  const m = file.match(/^([a-z]+)-(\d+)([a-z]?)\.md$/);
  const verdict = [...text.matchAll(/^Verdict:[ \t]*(APPROVE|CHANGES)[ \t]+(\S+)[ \t]*$/gm)].pop();
  const reviewerRaw = text.match(/^-[ \t]*Reviewer:[ \t]*(.*)$/m)?.[1]?.trim() ?? '';
  // A records-in-home ticket's final review names the home commit of the records it reviewed too.
  // the last such line counts, as the last verdict line does
  const recordsRaw = [...text.matchAll(/^-[ \t]*Records:[ \t]*(\S+)[ \t]*$/gm)].pop()?.[1] ?? null;
  // A plan review that relies on a goal-level one-way-door answer says so: "- Goal-level door: <qid> covers this plan".
  const doors = [...text.matchAll(/^-[ \t]*Goal-level door:[ \t]*(q-\S+)[ \t]+covers this plan\.?[ \t]*$/gm)].map((d) => d[1]);
  // and one built on the owner's pick of a door's marked alternative names it, as the plan does: "- One-way door <qid>: <choice>"
  const doorPicks = [...text.matchAll(DOOR_PICK_LINE)].map((d) => ({ id: d[1], pick: d[2].trim() }));
  // A final review that cites a test proof instead of rerunning the suite names it by file and the
  // sha256 of its bytes (quality.md §3): "- Test proof: <stamp>-<sha12>.json sha256:<hex> …".
  const citeLines = [...text.matchAll(/^-[ \t]*Test proof:(.*)$/gm)].map((c) => c[1]);
  const proofCites = citeLines.map((c) => c.match(/^[ \t]*(\d{8}T\d{9}Z-[0-9a-f]{12}\.json)[ \t]+sha256:([0-9a-f]{64})(?![0-9a-f])/)).filter(Boolean).map((c) => ({ file: c[1], sha256: c[2] }));
  const findings = [];
  let dispIdx = -1;
  let sevIdx = 1;
  let ruleIdx = -1;
  let findIdx = -1;
  let width = 0;
  // a table's first row is its header; a findings table's names Severity after the id column, and only
  // there is a plain number an id (an evidence table numbers its rows)
  let inTable = false;
  let findingsTable = false;
  // the category word a Finding opens with (quality.md §3), markup stripped; any other word is none
  const category = (cell) => { const w = String(cell ?? '').replace(/[`*]/g, '').match(/^\s*([A-Za-z-]+)\s*:/)?.[1]?.toLowerCase(); return REVIEW_CATEGORIES.includes(w) ? w : 'none'; };
  for (const row of text.split('\n')) {
    if (!row.trim().startsWith('|')) { inTable = false; continue; }
    const cells = tableCells(row);
    const lower = cells.map((c) => c.toLowerCase());
    if (!inTable) { inTable = true; findingsTable = lower.indexOf('severity') > 0; }
    if (lower.includes('disposition')) { dispIdx = lower.indexOf('disposition'); sevIdx = Math.max(lower.indexOf('severity'), 1); ruleIdx = lower.indexOf('rule'); findIdx = lower.indexOf('finding'); width = cells.length; continue; }
    // A row wider than its header (a stray empty cell before the disposition) still has its
    // disposition: the first non-empty cell from the Disposition column on.
    const disposition = dispIdx < 0 ? '' : cells.length > width ? (cells.slice(dispIdx).find((c) => c) ?? '') : (cells[dispIdx] ?? '');
    if (FINDING_ID.test(cells[0] ?? '') && (findingsTable || !/^\d+$/.test(cells[0]))) findings.push({ id: cells[0], severity: cells[sevIdx] ?? '', disposition, category: findIdx < 0 ? 'none' : category(cells[findIdx]), ...(ruleIdx > 0 && cells[ruleIdx] ? { rule: cells[ruleIdx] } : {}), ...(width && cells.length !== width ? { cells: cells.length, width } : {}) });
  }
  const record = {
    file, stage: m ? m[1] : file.replace(/\.md$/, ''), pass: m ? Number(m[2]) : 0, variant: m ? m[3] : '',
    verdict: verdict ? verdict[1] : null, sha: verdict ? verdict[2] : null, shaValid: verdict ? /^[0-9a-f]{40}$/.test(verdict[2]) : false,
    reviewer: reviewerRaw && !reviewerRaw.startsWith('<') ? reviewerRaw : null, findings, doors, doorPicks,
    records: recordsRaw && /^[0-9a-f]{40}$/.test(recordsRaw) ? recordsRaw : null,
    // a "- Records:" line that names no full sha (a short one, or words beside it): no fill-in can
    // fix it (fillInOnly adds the line only where the record had none), so check-ticket says so
    recordsMalformed: /^-[ \t]*Records:/m.test(text) && !(recordsRaw && /^[0-9a-f]{40}$/.test(recordsRaw)),
    proofCites, proofCitesBad: citeLines.length - proofCites.length,
    // when it was made: what lets metrics read first passes since a date, and the last 7 days apart
    // from all time. A record whose date can't be read is undated.
    date: reviewDate(text),
    // a fast task that had to be redone on strong (worker.md §3): "- Model miss: fast"
    model_miss: /^-[ \t]*Model miss:[ \t]*fast\b/im.test(text),
  };
  // what the kit can't read in it (recordGaps), worked out when asked; not enumerable, so no copy or
  // JSON of a record carries it
  Object.defineProperty(record, 'gaps', { get: () => recordGaps(text, record.verdict) });
  return record;
}
export const reviewRecordsIn = (src, relDir) => srcList(src, relDir).filter((f) => f.endsWith('.md')).map((f) => parseReview(f, srcRead(src, `${relDir}/${f}`) ?? ''));
// A ticket's review records, from its own repo: a sibling's WORKTREE reads that repo's main.
// A records-in-home ticket's are home's, whatever repo a caller passes: an exact sha as given, a
// branch name resolved again in home (a caller's ref is the link's), and no ref (merged) home's main.
// A command that judged a commit passes its decision (src.inHome), so the reviews come from where
// the rest of its records did; else the views form decides.
// A dashboard request reads every ticket's records several times (deriveStatus and collectMetrics
// each run more than once, and metrics reads them for reviewStats and reviewPasses): while one runs,
// each ticket's folder is read once (reviewMemo, set by dashboardData) and reviewReads counts reads.
export let reviewMemo = null;
export function setReviewMemo(v) { return (reviewMemo = v); }
export let reviewReads = 0;
export const ticketReviews = (id, src) => {
  if (!reviewMemo) return ticketReviewsRead(id, src);
  const k = `${id}\0${src === WORKTREE ? 'worktree' : `${src.ref ?? ''}\0${src.repo?.name ?? ''}\0${src.inHome ?? ''}`}`;
  if (!reviewMemo.has(k)) { reviewReads++; reviewMemo.set(k, ticketReviewsRead(id, src)); }
  return reviewMemo.get(k);
};
export const ticketReviewsRead = (id, src) => {
  if (src.inHome ?? recordsInHomeId(id)) {
    const ref = src.ref ? (FULL_SHA.test(src.ref) ? src.ref : homeRecordsRef(id)) : mainRef();
    return ref ? reviewRecordsIn({ ref }, `tickets/${id}/reviews`) : [];
  }
  const R = src.repo ?? factsRepo(id); return R ? reviewRecordsIn(R.name === 'home' ? src : { ...src, repo: R }, `tickets/${id}/reviews`) : []; };
export const featureReviews = (feature) => reviewRecordsIn(WORKTREE, `reviews/${feature}`);
export function latestPerTrack(records, stage) {
  const latest = new Map();
  for (const r of records.filter((x) => x.stage === stage)) { const p = latest.get(r.variant); if (!p || r.pass > p.pass) latest.set(r.variant, r); }
  return [...latest.values()];
}
// A finding's id: a short capital prefix and a number (F1, R2, CR3, S1b): reviewers prefix by kind.
// Or a plain number (1, 2), which is an id only in a findings table (parseReview, recordGaps).
export const FINDING_ID = /^(?:[A-Z]{1,4}\d+(?:-\d+)?[a-z]?|\d+)$/;
// A severity that blocks (quality.md §3); "blocking" is Important (m-20261214-110954421-supervisor).
// Markup (*, _, backticks) is no part of the word.
export const blocking = (sev) => /^(critical|important|blocking)$/i.test(String(sev ?? '').replace(/[*_`]/g, '').trim());
export const disposed = (d) => /^(fixed|wrong|wont-fix\b|won't-fix\b)/i.test(d ?? '');
// What the kit can't read in a review record, each naming its line, row and word ([] when it reads
// it all): a finding it can't read might be a Critical, so check-ticket refuses a final with any.
// A findings table is the rows under a header that names Severity after the id column, to the
// table's end (header words read as written, as parseReview and dispose read them; a Severity or
// Disposition header cell with markup is a gap); a header with a Disposition column and no such
// Severity is a gap; other tables hold evidence, read only for a finding id there with a
// blocking word in a cell. A findings row's severity, markup stripped, is Critical, Important, blocking, Minor or
// Suggestion, any case; its id (the first cell as written) FINDING_ID. A row with no id, or a row of
// an APPROVE record, whose severity is empty, a dash or "none" says there is no finding. A record is
// unread when it has no verdict line, says CHANGES with no finding read, has a findings row with
// another severity or an id that can't be read, or has a Critical, Important or blocking row in a
// table with no Disposition column or in no findings table at all. Prose is never read.
export function recordGaps(text, verdict) {
  const KNOWN = ['critical', 'important', 'blocking', 'minor', 'suggestion'];
  const BLOCKS = ['critical', 'important', 'blocking'];
  const NONE = ['', '-', '\u2013', '\u2014', 'none'];
  // the word to write for another scale's severity
  const INSTEAD = { major: 'Critical or Important', high: 'Critical or Important', blocker: 'Critical', medium: 'Minor or Suggestion', low: 'Minor or Suggestion', nit: 'Minor or Suggestion', nitpick: 'Minor or Suggestion' };
  const word = (c) => String(c ?? '').replace(/[*_`]/g, '').trim().toLowerCase();
  const gaps = [];
  let read = 0;
  // the table the line is in: null outside one, else its Severity and Disposition columns (-1: none)
  let table = null;
  String(text).split('\n').forEach((line, i) => {
    const n = i + 1;
    if (!line.trim().startsWith('|')) { table = null; return; }
    const cells = tableCells(line);
    if (!table) {
      // header words as parseReview and dispose read them: lower-cased, as written; one of the two with
      // markup is a word they miss, so a gap
      const head = cells.map((c) => c.toLowerCase());
      const marked = cells.findIndex((c, k) => ['severity', 'disposition'].includes(word(c)) && head[k] !== word(c));
      if (marked >= 0) { table = { sev: -1, disp: -1 }; gaps.push(`line ${n}: the header cell ${JSON.stringify(cells[marked])} has markup, which the kit doesn't read in a header: write Severity and Disposition plain`); return; }
      table = { sev: head.indexOf('severity') > 0 ? head.indexOf('severity') : -1, disp: head.indexOf('disposition') };
      if (table.sev > 0) return;
      // a Disposition column says findings, but with no Severity column after the id their words can't be read
      if (table.disp >= 0) { gaps.push(`line ${n}: a table with a Disposition column has no Severity column after its id column`); return; }
    }
    if (/^\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-*:?[ \t]*)*\|?[ \t]*$/.test(line.trim())) return;
    const id = cells[0] ?? '';
    const isId = FINDING_ID.test(id);
    if (table.sev < 0) {
      const w = cells.slice(1).map(word).find((c) => BLOCKS.includes(c));
      if (isId && !/^\d+$/.test(id) && w) gaps.push(`line ${n}: ${id} is ${w} outside a findings table (a header with Severity and Disposition columns)`);
      return;
    }
    const sev = word(cells[table.sev]);
    if (NONE.includes(sev)) {
      if (isId && verdict !== 'APPROVE') gaps.push(`line ${n}: ${id} has no severity`);
      return;
    }
    if (!KNOWN.includes(sev)) {
      gaps.push(`line ${n}: ${isId ? id : JSON.stringify(id)} has the severity ${JSON.stringify(cells[table.sev])}, none of Critical, Important, blocking, Minor or Suggestion${INSTEAD[sev] ? `: write ${INSTEAD[sev]}` : ''}`);
      return;
    }
    if (!isId) { gaps.push(`line ${n}: a ${sev} row's id ${JSON.stringify(id)} is no finding id (a capital prefix and a number, F1 or F4-1, or a number)`); return; }
    read++;
    if (BLOCKS.includes(sev) && table.disp < 0) gaps.push(`line ${n}: ${id} is ${cells[table.sev]} in a table with no Disposition column`);
  });
  if (!verdict) gaps.push('no verdict line (Verdict: APPROVE|CHANGES <full sha>)');
  else if (verdict === 'CHANGES' && !read) gaps.push('it says CHANGES and has no finding the kit can read');
  return gaps;
}

// The rule a finding cites, as one key: a Law, value or refusal id (L-LOGIC-3, V2, R1) alone; else
// the first document and section it names (spec §3, quality.md §6), by the document's file name, with
// no path, backticks or gloss: reviewers write one rule many ways ("worker.md §4 (buildable as
// written)", "`process/worker.md` §4 (the plan is buildable…)"), and each spelling kept apart split its
// count and filled selfcheck's three rules with one rule, none matching its hint; else the text, capped.
// Only a document is keyed so: a name ending in .md, or a kit document named bare ("quality §3" is
// quality.md §3); "design §7", "spec §3" or "the spec's §3" keep their text.
export const RULE_DOC_SECTION = /(?:^|[\s(`'"/])([\w.-]+)`?\s*§\s*(\d+)/g;
export const RULE_BARE_DOCS = new Set(['quality', 'worker', 'planning', 'supervisor', 'constitution']);
export const ruleDoc = (name) => (/\.md$/i.test(name) ? name : RULE_BARE_DOCS.has(name.toLowerCase()) ? `${name.toLowerCase()}.md` : null);
export const ruleKey = (rule) => {
  const t = String(rule).trim().replace(/\s+/g, ' ');
  const id = t.match(/^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*\b/);
  if (id && /\d/.test(id[0])) return id[0].slice(0, 40);
  for (const m of t.matchAll(RULE_DOC_SECTION)) { const doc = ruleDoc(m[1]); if (doc) return `${doc} §${m[2]}`.slice(0, 40); }
  return t.slice(0, 40);
};
// since: count only first passes dated on or after it (metrics --since); undated ones are left out
// then, and counted in `undated`. Each stage also carries last_7d, its dated first passes of the
// last seven days, so a lever's effect shows apart from the all-time rate it would barely move.
export const RECENT_DAYS = 7;
export function reviewStats(since = 0) {
  const byStage = {};
  const recentFrom = Date.now() - RECENT_DAYS * 86400000;
  let findings = 0;
  let wrong = 0;
  const all = [];
  for (const id of tickets().keys()) { const b = ticketBranchRef(id); all.push(...ticketReviews(id, b && !mergeShaFor(id) ? { ref: b } : WORKTREE).map((r) => ({ ...r, ticket: id }))); }
  for (const fid of features().keys()) all.push(...featureReviews(fid));
  prefetchDrafts(all.filter((r) => r.pass === 1 && !r.variant && r.verdict && r.ticket && SELFCHECK_STAGES.includes(r.stage) && selfChecks(r.ticket, r.stage).length).map((r) => [r.ticket, r.stage, r.records && /^[0-9a-f]{40}$/.test(r.records) ? r.records : r.sha]));
  for (const r of all) {
    for (const f of r.findings) { findings++; if (/^wrong/i.test(f.disposition)) wrong++; }
    if (r.pass !== 1 || r.variant || !r.verdict) continue;
    const checkable = SELFCHECK_STAGES.includes(r.stage);
    const splitOf = () => ({ self_checked: { first_passes: 0, rejected: 0 }, unchecked: { first_passes: 0, rejected: 0 } });
    byStage[r.stage] ??= { first_passes: 0, rejected: 0, undated: 0, last_7d: { first_passes: 0, rejected: 0, rules: {}, categories: {}, ...(checkable ? splitOf() : {}) }, rules: {}, categories: {}, ...(checkable ? splitOf() : {}) };
    if (r.date === null) byStage[r.stage].undated++;
    if (since && (r.date === null || r.date < since)) continue;
    // a ticket's first pass at spec or plan, by whether its draft passed selfcheck first (worker.md §4)
    const split = checkable && r.ticket ? (selfCheckedBefore(r.ticket, r.stage, r.sha, { records: r.records, at: r.date }) ? 'self_checked' : 'unchecked') : null;
    const tally = (o) => { if (split && o[split]) { o[split].first_passes++; if (r.verdict === 'CHANGES') o[split].rejected++; } };
    tally(byStage[r.stage]);
    if (r.date !== null && r.date >= recentFrom) {
      const l = byStage[r.stage].last_7d;
      l.first_passes++; if (r.verdict === 'CHANGES') l.rejected++;
      tally(l);
      for (const f of r.findings) if (blocking(f.severity) && f.rule) { const k = ruleKey(f.rule); l.rules[k] = (l.rules[k] ?? 0) + 1; }
      for (const f of r.findings) if (blocking(f.severity)) { const k = f.category ?? 'none'; l.categories[k] = (l.categories[k] ?? 0) + 1; }
    }
    byStage[r.stage].first_passes++;
    if (r.verdict === 'CHANGES') byStage[r.stage].rejected++;
    // what first passes keep blocking on, by the rule each blocking finding cites: what a new
    // session's prompt, or the stage's template, should have said from the start (supervisor.md §10)
    for (const f of r.findings) if (blocking(f.severity) && f.rule) { const k = ruleKey(f.rule); byStage[r.stage].rules[k] = (byStage[r.stage].rules[k] ?? 0) + 1; }
    // and by the category word each opens with (quality.md §3): every blocking finding, none without one
    for (const f of r.findings) if (blocking(f.severity)) { const k = f.category ?? 'none'; byStage[r.stage].categories[k] = (byStage[r.stage].categories[k] ?? 0) + 1; }
  }
  for (const s of Object.values(byStage)) {
    s.rejection_rate = s.first_passes ? +(s.rejected / s.first_passes).toFixed(2) : null;
    s.last_7d.rejection_rate = s.last_7d.first_passes ? +(s.last_7d.rejected / s.last_7d.first_passes).toFixed(2) : null;
    for (const o of [s, s.last_7d]) for (const k of ['self_checked', 'unchecked']) if (o[k]) o[k].rejection_rate = o[k].first_passes ? +(o[k].rejected / o[k].first_passes).toFixed(2) : null;
    s.last_7d.top_blocking_rules = Object.entries(s.last_7d.rules).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([rule, count]) => ({ rule, count }));
    delete s.last_7d.rules;
    // every category of the week, not the top five: selfcheck counts the categorised ones against its floor
    s.last_7d.top_blocking_categories = Object.entries(s.last_7d.categories).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([category, count]) => ({ category, count }));
    delete s.last_7d.categories;
    s.top_blocking_rules = Object.entries(s.rules).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([rule, count]) => ({ rule, count }));
    s.top_blocking_categories = Object.entries(s.categories).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([category, count]) => ({ category, count }));
    delete s.rules;
    delete s.categories;
  }
  return { by_stage: byStage, findings, false_positive_rate: findings ? +(wrong / findings).toFixed(2) : null };
}
// Approvals of specs and plans since `since`, per stage and per ticket each act approves (approvedBy):
// checked (the draft a passing selfcheck read), skipped (act --no-selfcheck) or unrecorded (an act from
// a kit before the check), all time and the last 7 days. unchecked_worker_drafts (metrics'
// approval-unchecked, per ticket and stage): each ticket whose latest approval of a stage, in the last
// 7 days, left a draft no passing check read that is committed now, either
//  - changed: the draft committed now is not the one the approval recorded (written or rewritten
//    after it, checked or skipped), or
//  - skipped: the approval skipped the check though the ticket's worker had logged phase lines by
//    then, and the review it approved on was committed after the self-check reached the fleet.
// Never a ticket merged or superseded since.
export function approvalStats(since = 0, ts = tickets()) {
  const recentFrom = Date.now() - RECENT_DAYS * 86400000;
  const blank = () => ({ checked: 0, skipped: 0, unrecorded: 0 });
  const out = Object.fromEntries(SELFCHECK_STAGES.map((s) => [s, { ...blank(), last_7d: blank() }]));
  const latest = new Map();
  const acts = logObjects('act').filter((a) => SELFCHECK_STAGES.some((s) => a.class === `approve-${s}`)).sort(byTime);
  for (const a of acts) {
    const stage = a.class.slice('approve-'.length);
    const at = Date.parse(a.created_at);
    const how = isObj(a.selfcheck) ? (a.selfcheck.skipped ? 'skipped' : 'checked') : 'unrecorded';
    for (const id of [...new Set(approvedBy(a).filter((r) => ts.has(r)))]) {
      latest.set(`${id}\0${stage}`, { id, stage, at, how, why: a.selfcheck?.skipped ?? null, draft: a.selfcheck?.draft ?? null, created_at: a.created_at });
      if (at < since) continue;
      out[stage][how]++;
      if (at >= recentFrom) out[stage].last_7d[how]++;
    }
  }
  const workerBy = (id, iso) => logObjects('phase').some((p) => p.created_by === id && p.created_at <= iso);
  // The self-check reached this fleet with its first line from a kit that has it (a selfcheck phase
  // line, or an approve act carrying selfcheck). A skip approving a draft on a review committed before
  // then is counted and not raised: that round was reviewed before the check existed here (a worker
  // may still have rewritten the draft since; then it is changed, and raised).
  // The review is the round the approval was given on: the newest <stage>-N.md whose record was added
  // on the ticket's records branch by the approval. Its time is the later of its newest add commit (a
  // delete and re-add after the release reads as after) and its - Date: line, so neither a missing,
  // back-dated nor future Date line, nor a day-only one on release day, moves a review made after the
  // release to before it; a record with no add commit found is after it. The round must have reviewed
  // the draft approved (less its Rulings section): a draft rewritten after its review isn't exempt. A rewritten history (a rebase
  // or squash) can move a review made before the release past it: that raise is a false one, which
  // the supervisor sets aside (supervisor.md step 8), never an exemption.
  const releasedAt = Math.min(...[...logObjects('phase').filter((p) => isObj(p.selfcheck)), ...acts.filter((a) => isObj(a.selfcheck))].map((o) => Date.parse(o.created_at)));
  const preCheck = (x) => {
    try {
      const b = ticketBranchRef(x.id);
      const R = recordsRepo(x.id);
      const ref = ticketDraftRef(R, x.id);
      const rounds = ticketReviews(x.id, b && !mergeShaFor(x.id) ? { ref: b } : WORKTREE).filter((r) => r.stage === x.stage && !r.variant).sort((p, q) => q.pass - p.pass);
      for (const r of rounds) {
        const added = ref ? String(R.git(['log', ref, '--diff-filter=A', '--format=%ct', '--', `${R.projectRel}/tickets/${x.id}/reviews/${r.file}`]) ?? '').trim().split('\n').filter(Boolean)[0] : null;
        if (!added) return false;
        if (Number(added) * 1000 > x.at) continue;
        if (Math.max(Number(added) * 1000, r.date ?? -Infinity) >= releasedAt) return false;
        // and that round reviewed the draft approved: the draft at its reviewed commit (its - Records:
        // commit, else its Verdict sha), or it plus rulings under its Rulings section; no such commit here, not exempt
        const at0 = r.records ?? (r.shaValid ? r.sha : null);
        return !!at0 && sameDraft(R, draftBlob(R, x.id, x.stage, at0), x.draft);
      }
      return false;
    } catch { return false; }
  };
  // a landed or superseded ticket's approval is history: nothing is left to check
  const over = (x) => !isActive(ts.get(x.id)) || !!landedSha(x.id);
  const unchecked = [];
  // a ticket whose records are in a repo this machine can't read is skipped: link-unreachable says why
  for (const x of latest.values()) {
    if (x.how === 'unrecorded' || x.at < Math.max(since, recentFrom) || over(x) || !recordsReadable(x.id)) continue;
    let gap = null;
    try { gap = selfCheckGap(x.id, x.stage); } catch { gap = null; }
    // a draft committed now that a passing check read is checked, whatever the approval said
    if (!gap || !gap.why) continue;
    // rulings inserted under the ## Rulings section are no change (sameDraft)
    const changed = !!(x.draft && gap.draft && !sameDraft(recordsRepo(x.id), x.draft, gap.draft));
    if (changed || (x.how === 'skipped' && workerBy(x.id, x.created_at) && !preCheck(x))) unchecked.push({ ticket: x.id, stage: x.stage, why: x.why, ...(changed ? { changed: true } : {}) });
  }
  // A worker's review requests of a spec or plan (send, worker.md §4), per stage each covered: checked
  // (every draft it covered had passed its self-check) or skipped (--no-selfcheck, for the stages it
  // left unchecked), all time and the last 7 days; skipped_last_7d names each skip and why.
  const reqs = Object.fromEntries(SELFCHECK_STAGES.map((s) => [s, { checked: 0, skipped: 0, last_7d: { checked: 0, skipped: 0 } }]));
  const skippedRecent = [];
  for (const m of logObjects('message')) {
    if (m.kind !== 'review-request' || !isObj(m.selfcheck) || !Array.isArray(m.selfcheck.stages)) continue;
    const at = Date.parse(m.created_at);
    if (at < since) continue;
    const un = Array.isArray(m.selfcheck.unchecked) ? m.selfcheck.unchecked : [];
    for (const stage of m.selfcheck.stages) {
      if (!reqs[stage]) continue;
      const how = un.includes(stage) ? 'skipped' : 'checked';
      reqs[stage][how]++;
      if (at >= recentFrom) reqs[stage].last_7d[how]++;
    }
    if (un.length && at >= recentFrom) skippedRecent.push({ ticket: m.created_by, message: m.id, stages: un, why: m.selfcheck.skipped ?? null, at: m.created_at });
  }
  return { by_stage: out, unchecked_worker_drafts: unchecked, review_requests: { by_stage: reqs, skipped_last_7d: skippedRecent } };
}
// Did every final review at the ticket's highest pass approve (one only waiting to merge)?
export function lastFinalApproved(id) {
  const b = ticketBranchRef(id);
  const finals = ticketReviews(id, b && !mergeShaFor(id) ? { ref: b } : WORKTREE).filter((r) => r.stage === 'final');
  const top = Math.max(...finals.map((r) => r.pass));
  const last = finals.filter((r) => r.pass === top);
  return last.length > 0 && last.every((r) => r.verdict === 'APPROVE');
}
export function reviewPasses() {
  const o = {};
  for (const id of tickets().keys()) {
    const b = ticketBranchRef(id);
    const finals = ticketReviews(id, b && !mergeShaFor(id) ? { ref: b } : WORKTREE).filter((r) => r.stage === 'final');
    if (finals.length) o[id] = Math.max(...finals.map((r) => r.pass));
  }
  return o;
}

// The PR body's "## One-way doors" section is "None." or links the owner's answer.
export function oneWayDoorsSection(body) {
  const m = body.match(/^##\s+One-way doors\s*\n([\s\S]*?)(?=^##\s|(?![\s\S]))/m);
  if (!m) return { ok: false, why: 'PR body has no "## One-way doors" section' };
  const text = m[1].replace(/<!--[\s\S]*?-->/g, '').trim();
  if (text === 'None.') return { ok: true, none: true };
  if (/\bq-\d{8}-\d{6,9}-[a-z0-9-]+\b|https?:\/\/\S+/.test(text)) return { ok: true, none: false };
  return { ok: false, why: 'the "## One-way doors" section must be "None." or link the owner\'s answer (a q-… id or a URL)' };
}

// A verdict at commit V holds at head H only if V is an ancestor of H, every non-merge commit V..H
// just ADDS review-record files under `dir` or fills one in (fillInOnly), save a commit and its exact
// revert, which change nothing together, and any merge between only brought main in: each merge's
// other parents are on main, and the branch's own change against main (three-dot, review records
// aside) is byte-identical at H to what was reviewed at V, or, where main touched the same files,
// each merge is exactly git's own merge of its parents. A conflict fix that touched the work
// changes both, so it voids the verdict; a clean merge of main does not.
// Merges already on main are main's own history, however they were made: only the branch's own
// merges (V..H, ^main) are judged, each as above, and a commit-and-revert pair never straddles one.
// dir null: this repo holds no review records (home, when its project folder is outside it; a
// repo link always holds its own), so nothing is set aside, a handoff note included: a non-merge
// commit V..H voids unless its exact revert undoes it, and merges are judged as above over the
// whole tree, so a clean merge of main keeps the verdict there too.
// A record edit that only fills in what the record lacked: a "- Reviewer:" line where there was
// none, a "- Records: <full sha>" line where there was none (only where `records` allows it:
// verdictHolds allows it on a record written after the verdict's commit), and Disposition cells
// that were empty or held no disposition yet, each given a disposition. Verdicts, findings and
// dispositions already given can't change this way, so a dissent still can't be edited away.
export function fillInOnly(before, after, records = false) {
  if (before === null || after === null) return false;
  // blank lines carry nothing in a record, so they're left out of the comparison
  const a = before.split('\n').filter((l) => l.trim()), b = after.split('\n').filter((l) => l.trim());
  // each added line one of these, at most once, where the record had no such line (the parser's own patterns)
  const ADDED = [[/^-[ \t]*Reviewer:[ \t]*\S/, /^-[ \t]*Reviewer:[ \t]*\S/], ...(records ? [[/^-[ \t]*Records:[ \t]*[0-9a-f]{40}[ \t]*$/, /^-[ \t]*Records:/]] : [])];
  const open = ADDED.filter(([, had]) => !a.some((l) => had.test(l)));
  while (b.length > a.length) {
    const i = b.findIndex((l, k) => l !== a[k]);
    const k = open.findIndex(([line]) => line.test(b[i]));
    if (i < 0 || k < 0) return false;
    b.splice(i, 1);
    open.splice(k, 1);
  }
  if (b.length !== a.length) return false;
  let disp = -1;
  for (let k = 0; k < a.length; k++) {
    if (a[k].trim().startsWith('|')) { const lower = tableCells(a[k]).map((c) => c.toLowerCase()); if (lower.includes('disposition')) disp = lower.indexOf('disposition'); }
    if (a[k] === b[k]) continue;
    if (disp < 0 || !a[k].trim().startsWith('|') || !b[k].trim().startsWith('|')) return false;
    const x = tableCells(a[k]), y = tableCells(b[k]);
    // an empty cell, or one that isn't a disposition yet (a reviewer's "Accepted; …"), may become one
    if (x.length !== y.length || x.some((c, j) => j !== disp && c !== y[j]) || !(x[disp] === '' ? y[disp] : !disposed(x[disp]) && disposed(y[disp]))) return false;
  }
  return true;
}
// Where a ticket's review records live in repo R, relative to its root, or null when R holds none
// (its project folder is outside it). A project folder at the repo root (projectRel '') holds them.
// What check-ticket says when a final's verdict at v doesn't hold at head: the rule, as it applies
// where this repo holds review records (reviewsDir) or holds none.
export function verdictRefusal(file, v, head, reviewsDir, main = 'main') {
  return `${file}: its verdict is at ${(v ?? '').slice(0, 12)}, which does not hold at ${head?.slice(0, 12)}: a verdict holds at its own commit, or at a later head whose only changes are ${reviewsDir ? `newly added review records and clean merges of ${main}` : `clean merges of ${main} (this repo holds none of the project's review records, so every other commit is a change to the work)`}`;
}
export const reviewsDirIn = (R, id) => (R.projectInRepo ? `${R.projectRel}/tickets/${id}/reviews/` : R.commonDir && R.projectRel === '' ? `tickets/${id}/reviews/` : null);
// forge: check-pr on a forge's CI, which reads only the landed log (proofProblem's landedOnly)
export function verdictHolds(v, head, dir, R = repo('home'), { forge = false } = {}) {
  if (!head || !v || !/^[0-9a-f]{40}$/.test(v)) return false;
  if (v === head) return true;
  if (R.git(['merge-base', '--is-ancestor', v, head]) === null) return false;
  const main = R.mainRef();
  // the branch's own commits since V: what a merge brought in from main is main's, not the branch's.
  // Each adds a review record, or fills one in mechanically (fillInOnly): an empty Disposition cell
  // filled, a missing "- Reviewer:" line added, a missing "- Records:" line added to a record written
  // after V. Nothing else in a record may change, except by a commit its exact revert undoes.
  let commit = null;
  const range = [`${v}..${head}`, ...(main ? [`^${main}`] : [])];
  // <stage>-<pass>[<track>].md, or a task's later pass, task-<n>-<pass>[<track>].md, or a ticket's
  // test proof and its kept output (proofs/<stamp>-<sha12>.json|.tap, test-proof)
  const proofOf = dir?.match(/(?:^|\/)tickets\/([a-z0-9][a-z0-9-]*)\/reviews\/$/)?.[1] ?? null;
  const isProof = (file) => !!proofOf && !!file?.startsWith(dir) && /^proofs\/\d{8}T\d{9}Z-[0-9a-f]{12}\.(?:json|tap)$/.test(file.slice(dir.length));
  const isRecord = (file) => !!dir && !!file?.startsWith(dir) && (/^(?:[a-z0-9-]+\/)?[a-z]+-\d+(?:-\d+)?[a-z]?\.md$/.test(file.slice(dir.length)) || isProof(file));
  // A proof added after V keeps it only when it is well formed at head (test-proof verify would not
  // call it broken); the .tap by its record beside it. A proof is never filled in: any edit voids.
  const proofOk = (file) => { const json = path.basename(file).replace(/\.tap$/, '.json'); return !proofProblem(proofOf, json, (f) => showBytes(R, head, `${dir}proofs/${f}`), { landedOnly: forge }).why; };
  // A commit and a later one whose diff is its exact inverse change nothing together: both are left
  // out. Each pairs once, with the oldest later match, so an edit reverted and redone is still judged;
  // a commit adding or deleting a record never pairs, so a dissent added and reverted still voids.
  // Worked out only once a commit would otherwise be refused; a diff git can't make never pairs.
  // A pair never straddles one of the branch's merges: a pick of main's change reverted after a merge
  // of main would otherwise pass as nothing, while the branch undoes that change of main's.
  // The branch's own merges: those already on main are main's history, however they were made.
  let branchMerges = null;
  const ownMerges = () => (branchMerges ??= (R.git(['rev-list', '--merges', ...range]) ?? 'x').split('\n').filter(Boolean));
  const isAnc = (a, b) => R.git(['merge-base', '--is-ancestor', a, b]) !== null;
  const straddles = (x, y) => ownMerges().some((m) => (isAnc(x, m) && isAnc(m, y)) || (isAnc(y, m) && isAnc(m, x)));
  let paired = null;
  const undone = (c) => {
    if (!paired) {
      paired = new Set();
      const list = (R.git(['rev-list', '--no-merges', '--reverse', ...range]) ?? '').split('\n').filter(Boolean);
      const diff = (x, y) => R.git(['diff', '--binary', '--full-index', '--no-renames', '--no-ext-diff', '--no-textconv', x, y]);
      const addsOrDeletes = (x) => (R.git(['diff', '--name-status', '--no-renames', `${x}^`, x]) ?? 'x').split('\n').some((l) => { const [st, file] = l.split('\t'); return st !== 'M' && (st === 'x' || isRecord(file)); });
      const forward = list.map((x) => (addsOrDeletes(x) ? null : diff(`${x}^`, x)));
      const inverse = [];
      const inverseOf = (j) => (j in inverse ? inverse[j] : (inverse[j] = diff(list[j], `${list[j]}^`)));
      for (let i = 0; i < list.length; i++) {
        if (paired.has(list[i]) || !forward[i]) continue;
        for (let j = i + 1; j < list.length; j++) if (!paired.has(list[j]) && forward[j] !== null && inverseOf(j) === forward[i] && !straddles(list[i], list[j])) { paired.add(list[i]); paired.add(list[j]); break; }
      }
    }
    return !!c && paired.has(c);
  };
  const onlyRecords = (R.git(['log', '--no-merges', '--no-renames', '--format=@%H', '--name-status', ...range]) ?? 'x').split('\n').filter(Boolean).every((l) => {
    if (l.startsWith('@')) { commit = l.slice(1); return true; }
    const [st, file] = l.split('\t');
    // a drained session's handoff note is prose about the session, not the work (supervisor.md, Moving the fleet)
    // only where this repo holds the project's records: with none here, a handoff path is work
    if (dir && isHandoffFile(file) && (st === 'A' || st === 'M')) return true;
    if (isRecord(file) && st === 'A') return !isProof(file) || proofOk(file);
    if (isRecord(file) && !isProof(file) && st === 'M' && !!commit && fillInOnly(R.git(['show', `${commit}^:${file}`]), R.git(['show', `${commit}:${file}`]), R.git(['cat-file', '-e', `${v}:${file}`]) === null)) return true;
    return undone(commit);
  });
  if (!onlyRecords) return false;
  const merges = ownMerges();
  if (!merges.length) return true;
  if (!main) return false;
  for (const m of merges) {
    const others = (R.git(['rev-list', '--parents', '-n', '1', m]) ?? '').split(' ').slice(2);
    if (!others.length || others.some((p) => R.git(['merge-base', '--is-ancestor', p, main]) === null)) return false;
  }
  // the work's paths: the whole tree, review records aside where this repo holds them; :(top) so
  // the answer doesn't depend on the folder git runs in
  const work = [':(top)', ...(dir ? [`:(top,exclude)${dir.replace(/\/$/, '')}`] : [])];
  const own = (x) => R.git(['diff', '--binary', `${main}...${x}`, '--', ...work]);
  const a = own(v), b = own(head);
  if (a !== null && a === b) return true;
  // When main also changed a file the work touches, that diff's text moves (blob ids, line
  // numbers, context) though the work didn't. Then each merge must be exactly what git makes of
  // its parents on its own: redo it and compare trees, records aside. A conflict, a resolution or
  // any hand edit in the merge differs from that, so it voids the verdict.
  return merges.every((m) => {
    const parents = (R.git(['rev-list', '--parents', '-n', '1', m]) ?? '').split(' ').slice(1);
    if (parents.length !== 2) return false;
    const tree = R.git(['merge-tree', '--write-tree', '--no-messages', parents[0], parents[1]])?.split('\n')[0];
    return !!tree && /^[0-9a-f]{40}$/.test(tree) && R.git(['diff', '--quiet', tree, `${m}^{tree}`, '--', ...work]) !== null;
  });
}
// The three tree reads every repo needs, over one git function and runner (home's, or a repo link's bound to
// its checkout; the tree reads use its runner, which returns { status, out, err }). changedFiles is -z: no quoting of spaces or
// non-ASCII, so every enforcement point compares the same bytes treePaths gives (git's
// quoted octal never meets a raw path). treePaths reads a commit's tree (or a tree id): dotfiles, submodule
// gitlinks and symlinks included, never the index or the working tree; a git that fails throws,
// so no caller can read a failure as an empty tree. mergeTree is what landing sha on base would
// produce: { tree }, { conflict: true }, or { error } when git couldn't say (git < 2.38 has no
// merge-tree --write-tree), which callers fail closed on.
export class GitReadError extends Error {}
export const firstLine = (s) => String(s ?? '').trim().split('\n')[0];
export const gitFacts = (gitFn, run) => ({
  changedFiles: (base, sha) => (gitFn(['diff', '-z', '--name-only', '--no-renames', base, sha]) ?? '').split('\0').filter(Boolean),
  treePaths: (ref) => {
    const r = run(['ls-tree', '-r', '-z', '--name-only', ref]);
    if (r.status !== 0) throw new GitReadError(`could not read the tree at ${String(ref).slice(0, 12)} (git ls-tree: ${firstLine(r.err) || `exit ${r.status}`})`);
    return r.out.split('\0').filter(Boolean);
  },
  mergeTree: (base, sha) => {
    const r = run(['merge-tree', '--write-tree', '--no-messages', base, sha]);
    const t = r.out.split('\n')[0];
    if (r.status === 0 && /^[0-9a-f]{40}([0-9a-f]{24})?$/.test(t)) return { tree: t };
    if (r.status === 1 && /^[0-9a-f]{40}([0-9a-f]{24})?$/.test(t)) return { conflict: true };
    return { error: firstLine(r.err) || `exit ${r.status}` };
  },
});
// git with its exit status, for the reads whose failure means something (the tree reads above).
export function gitRun(args, cwd = HOME_CWD) {
  const r = spawnSync('git', args, { cwd, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status ?? -1, out: (r.stdout ?? '').replace(/\n$/, ''), err: r.stderr || r.error?.message || '' };
}
export const { changedFiles, treePaths, mergeTree } = gitFacts((args, cwd) => git(args, cwd), gitRun);
// A chore's files outside project/ need the owner's answer to merge (merge --chore; quality.md §4).
// merge reads them at the PR's head; ask reads them at the chore's branch, so a merge-chore question
// about that chore is the owner's and is never refused as the supervisor's own (askLine). null: no
// such branch.
export const outsideProject = (base, sha) => changedFiles(base, sha).filter((f) => !f.startsWith(`${projectRel}/`));
export function choreOutside(slug) {
  git(['fetch', '--quiet', 'origin', `chore-${slug}`]);
  const sha = resolveCommit(`origin/chore-${slug}`) ?? resolveCommit(`chore-${slug}`);
  const base = sha && mainRef() ? git(['merge-base', mainRef(), sha]) : null;
  return base ? outsideProject(base, sha) : null;
}
// merge-tree --write-tree is git 2.38's; an older git can't say what a PR would land.
export const gitVersion = () => memo('git-version', () => /(\d+\.\d+(\.\d+)?)/.exec(git(['--version']) ?? '')?.[1] ?? null);
export const gitTooOld = () => { const v = gitVersion(); const [a, b] = (v ?? '').split('.').map(Number); return v && (a < 2 || (a === 2 && b < 38)) ? `coverage needs git ≥ 2.38 (merge-tree --write-tree); found ${v}` : null; };
// Home as the coverage code sees a repo. Every coverage helper takes a repo argument defaulting to
// this, so a repo link's object (with the same fields) can slot in later without new call shapes.
export const homeFacts = {
  name: 'home', changedFiles, treePaths, mergeTree,
  mainRef: () => mainRef(), devteamLine: () => devteamLine(),
  get settings() { return loadSettings(); },
};
// Main's committed settings (home's main: settings live in home), or the defaults before they land.
export const mainSettings = (fallback = { ...SETTINGS_DEFAULTS }) => (mainRef() ? settingsAt(mainRef(), { orNull: true }) : null) ?? fallback;
// The settings that judge a PR. Never the working tree's.
// - A ticket PR, and any PR that leaves settings.md alone: main's, committed. A ticket can never
//   change settings.md (it's in the kit's line), so its head's settings never decide.
// - A plan or chore PR that changes settings.md: the settings that would land. That is the head's
//   when main's settings.md hasn't moved since the branch left it. Else, once lines are declared on
//   main or at the head, the merge's (read from the landing tree, so a git that can't merge-tree
//   fails closed): judging a chore by what it lands is the point of a chore that redraws lines.
//   With no lines, only the registry is judged, so no tree is merged (git < 2.38 is fine): the
//   settings are merged key by key, and links entry by entry, from base, head and main as git show
//   reads them (mergeSettings).
// settings.md lives in home, so for a PR in another repo they would be home main's.
// Returns { sMain, head, fromHead, landed() → { settings, tree? } | { problem } }.
export function settingsInForce(base, sha, R = homeFacts, { ticket = false } = {}) {
  const sMain = mainSettings();
  const rel = `${projectRel}/settings.md`;
  const changed = (a, b) => !!a && !!b && git(['diff', '--quiet', a, b, '--', rel]) === null;
  if (R.name !== 'home' || ticket || !changed(base, sha)) return { sMain, head: sMain, fromHead: false, landed: () => ({ settings: sMain }) };
  const head = settingsAt(sha, { orNull: true });
  const invalid = (at) => ({ problem: `${rel} at ${at}: the json devteam block is missing or not valid JSON` });
  return {
    sMain, head, fromHead: true,
    landed: () => {
      if (!changed(base, R.mainRef())) return head ? { settings: head } : invalid(sha.slice(0, 12));
      if (!linesDeclared(head ?? {}) && !linesDeclared(sMain)) {
        if (!head) return invalid(sha.slice(0, 12));
        const sBase = settingsAt(base, { orNull: true });
        return sBase ? mergeSettings(sBase, head, sMain) : { settings: head };
      }
      const land = landingTree(sha, R);
      if (land.problem) return land;
      const s = settingsAt(land.tree, { orNull: true });
      return s ? { settings: s, tree: land.tree } : invalid(`the merge of ${sha.slice(0, 12)} onto ${R.mainRef()}`);
    },
  };
}
// The settings a merge of head onto main lands, for a project with no lines (no tree is merged):
// a key the head left as the base had it is main's, else the head's; links go entry by entry the
// same way. Where both sides changed one key, or one link entry, and differently, it is refused:
// git's text merge may still combine the two into a value neither side wrote (an entry no act
// wrote), or conflict, and either way what lands isn't this merge's to say.
// Returns { settings } | { problem }.
export function mergeSettings(b, h, m) {
  const both = [];
  const pick = (x, y, z, pre = '') => {
    const out = Object.create(null);
    for (const k of new Set([...Object.keys(x ?? {}), ...Object.keys(y ?? {}), ...Object.keys(z ?? {})])) {
      if (!pre && k === 'links') continue;
      const [cb, ch, cm] = [ownEntry(x, k), ownEntry(y, k), ownEntry(z, k)].map(canonical);
      if (ch !== cb && cm !== cb && ch !== cm) both.push(`${pre}${k}`);
      const v = ch === cb ? ownEntry(z, k) : ownEntry(y, k);
      if (v !== undefined) out[k] = v;
    }
    return out;
  };
  const settings = { ...pick(b, h, m), links: pick(b.links, h.links, m.links, 'links.') };
  return both.length ? { problem: `${projectRel}/settings.md: both main and this branch changed ${both.join(', ')}; merge main into the branch first` } : { settings };
}
// Coverage of one repo's tree under one set of settings, once per read of the log; null with no lines.
export const coverageAt = (ref, s, R = homeFacts) => (linesDeclared(s) ? memo(`coverage\0${R.name}\0${ref}\0${canonical(s.components)}`, () => coverage(R.treePaths(ref), componentsOn(s, R.name), R.devteamLine())) : null);
// Gaps on main under main's committed lines: commits that bypassed devteam. Zero
// with no lines. While non-zero, no new ticket starts in that repo.
// What blocks new tickets in a repo, by class, so the message names what it counted:
// { count, words }. A main whose tree can't be read counts as a gap (fail closed).
export const coverageGapInfo = (name = 'home', R = homeFacts) => memo(`coverageGap\0${name}`, () => {
  const main = R.mainRef();
  const s = main && projectInRepo ? mainSettings(null) : null;
  const read = s ? readCoverage(() => coverageAt(main, s, R)) : {};
  if (read.error) return { count: 1, words: `its tree can't be read (${read.error})` };
  if (!read.value) return { count: 0, words: '' };
  const g = coverageGaps(read.value, s);
  // an empty glob excludes nothing: a line-empty finding of its own, never a block
  const parts = [[g.unowned.length, 'unowned'], [g.contested.length, 'contested'], [g.unlinked.length, 'unlinked'], [g.case_collisions.length, 'case collision(s)']].filter(([n]) => n);
  return { count: parts.reduce((t, [n]) => t + n, 0), words: parts.map(([n, w]) => `${n} ${w}`).join(', '), empty: g.empty };
});
export const coverageGap = (name = 'home', R = homeFacts) => coverageGapInfo(name, R).count;
// A coverage read whose tree git couldn't read: { error }, never an empty tree (fail closed).
export function readCoverage(fn) {
  try { return { value: fn() }; } catch (e) { if (e instanceof GitReadError) return { error: e.message }; throw e; }
}
// The Baseline's floor gaps (planning.md §7): unowned, owned twice, a component whose link can't hold files,
// an owns glob that matches nothing. Case collisions fail the check but aren't a gap class.
export function coverageGaps(cov, s) {
  const unlinked = Object.entries(s.components ?? {}).filter(([, c]) => isObj(c) && (c.link ?? 'home') !== 'home' && !LINK_KINDS[ownEntry(s.links, c.link)?.kind]?.hostsComponents).map(([n]) => n);
  return { ...cov, unlinked, count: cov.unowned.length + cov.contested.length + cov.empty.length + unlinked.length };
}

export const OFF_LINE = 'changes files outside the line of';
// A records-in-home ticket's home branch holds only its records: every file it changes against
// home's main, by merge-base as a ticket's footprint is read, is in its own records folder. This
// keeps a link ticket from changing home's settings, log or strategy through its records branch.
// Every merge base is read (final-11 F1): with more than one, git merges from a virtual base that
// no diff against one of them shows, so a criss-cross could carry any file past the folder rule;
// such a branch merges home's main in first. Records never change the jobs either: what the merge
// lands at recurring.json is main's (recurringRegistry.landing), or the branch is refused.
export function recordsBranchFails(id, recSha) {
  const main = mainRef();
  const bases = main ? (git(['merge-base', '--all', main, recSha]) ?? '').split('\n').filter(Boolean) : [];
  if (!bases.length) return [`cannot resolve home's main branch; home's ticket/${id} footprint not checked`];
  if (bases.length > 1) return [`home's ticket/${id} has ${bases.length} merge bases with home's main, so what it lands is more than its changes show; merge home's main into it first`];
  const own = `${projectRel}/tickets/${id}/`;
  const off = changedFiles(bases[0], recSha).filter((x) => !x.startsWith(own));
  const fails = off.length ? [`home's ticket/${id} changes files outside its records folder ${own}: ${off.slice(0, 10).join(', ')}${off.length > 10 ? ` (+${off.length - 10} more)` : ''}`] : [];
  const L = recurringRegistry.landing(mainSha(), recSha, loadSettings().merge_method);
  if (L.problem) fails.push(`home's ticket/${id}: ${L.problem}`);
  else if (Object.keys(L.changed).length) fails.push(`home's ticket/${id} changes the jobs (recurring.json: ${Object.keys(L.changed).join(', ')}): records never change them`);
  return fails;
}
// Definition of done at an exact head, reading the files committed at that head. The forge's
// check-pr passes approvals: false, because the supervisor's approval acts live in its log.
// finals: only the review test, saying nothing on the way (the merge line's finalsHold).
export function checkTicket(id, { sha: shaArg, title, body, approvals = true, records: recordsArg, inHome, forge = false, finals = false }) {
  const t = tickets().get(id);
  if (!t) return [`no ticket ${id}`];
  const fails = [];
  if (t.superseded_by) fails.push(`ticket is superseded by ${t.superseded_by}`);
  // the ticket's own repo (an act: fails fast on a missing or wrong checkout)
  const R = repoOfTicketId(id);
  let sha = null;
  let src = WORKTREE;
  // Records in home: the records are home's at recSha (merge pins it; else home's ticket/<id>, the
  // local branch, else origin's), the code the link's at sha. Never home's working tree.
  let recSha = null;
  if (R.commonDir) {
    sha = headIn(R, shaArg);
    if (!sha) return [`commit ${shaArg} not found locally${R.name === 'home' ? '' : ` in ${R.name}`} (fetch it first)`];
  }
  // Decided once, at the head judged (or as merge and check-pr decided it), and used for every
  // records read below: records left in the link are read there, as under records "repo".
  const H = inHome ?? recordsInHome(t, { at: sha });
  if (recordsHomeSetting(t) && !H && !finals) warnLeftInRepo(t, R);
  if (R.commonDir) {
    if (H) {
      // records: undefined reads home's ticket/<id>; null is merge's "none pinned" (it says why)
      const ref = recordsArg === undefined ? homeRecordsRef(id) : recordsArg;
      recSha = ref ? resolveCommit(ref) : null;
      if (recordsArg && !recSha) return [`records commit ${recordsArg} not found in home (fetch it first)`];
      src = { ref: recSha };
    } else if (R.projectInRepo) src = R.name === 'home' ? { ref: sha } : { ref: sha, repo: R };
  }
  let verSeen = null;
  if (H && !recSha && recordsArg !== null) fails.push(`no records for ${id} in home: commit them under ${projectRel}/tickets/${id}/ on home's ticket/${id}`);
  if (H && recSha) fails.push(...recordsBranchFails(id, recSha));
  if (!H || recSha) {
  const read = (rel) => srcRead(src, `tickets/${id}/${rel}`);
  if (read('spec.md') === null) fails.push('spec.md missing at this head');
  else if (approvals && !approvalOf(id, 'approve-spec')) fails.push('spec not approved (the supervisor logs act --class approve-spec --refs <id>)');
  if (read('plan.md') === null) fails.push('plan.md missing at this head');
  else if (approvals && !approvalOf(id, 'approve-plan')) fails.push('plan not approved (the supervisor logs act --class approve-plan --refs <id>)');
  const verText = read('verification.md');
  verSeen = verText;
  if (verText === null) fails.push('verification.md missing: a table with a row per done-when, the command run and its result');
  else {
    const rows = verText.split('\n').filter((l) => /^\|/.test(l.trim()) && !/^\|\s*-/.test(l.trim())).length - 1;
    if (rows < (t.done_when ?? []).length) fails.push(`verification has ${Math.max(rows, 0)} row(s) for ${t.done_when.length} done-when(s)`);
  }
  if (finals) fails.length = 0;
  // A WORKTREE src goes on without H: a link ticket never reaches it (linkRepo always has commonDir
  // and projectInRepo), and a home ticket's records setting is false, so the views form agrees.
  const reviews = ticketReviews(id, src === WORKTREE ? src : { ...src, inHome: H });
  // An unnamed record counts for nothing; it fails the ticket only while it is the latest in its
  // track (a later, named pass in the same track supersedes it).
  const superseded = (r) => reviews.some((o) => o !== r && o.stage === r.stage && o.variant === r.variant && o.pass > r.pass);
  for (const r of reviews) {
    if (r.verdict && !r.shaValid) fails.push(`${r.file}: the verdict needs the full 40-character SHA`);
    if (r.verdict && !r.reviewer && !superseded(r)) fails.push(`${r.file}: no "- Reviewer:" line; an unnamed review does not count`);
  }
  // The latest record in every final track must say APPROVE at a commit that holds at this head.
  const reviewsDir = reviewsDirIn(R, id);
  const codeHolds = (v) => (sha ? verdictHolds(v, sha, reviewsDir, R, { forge }) : false);
  // records in home: the verdict also names the records it reviewed (- Records: <sha>), which must
  // hold at the records head by the same rule, in home
  const homeReviewsDir = `${projectRel}/tickets/${id}/reviews/`;
  const recordsHold = (r) => !H || (!!r.records && verdictHolds(r.records, recSha, homeReviewsDir, repo('home'), { forge }));
  const holdsAt = (r) => codeHolds(r.sha) && recordsHold(r);
  const latest = latestPerTrack(reviews, 'final');
  if (!latest.length) fails.push('no final review record (reviews/final-<n>.md)');
  for (const r of latest) {
    // a final the kit can't read is refused whatever it says: what it can't read might be a Critical
    const gaps = r.gaps;
    if (gaps.length) { fails.push(`${r.file} can't be read: ${gaps.slice(0, 3).join('; ')}${gaps.length > 3 ? `; and ${gaps.length - 3} more` : ''}; a new final pass in its track, written so the kit reads it, takes its place`); continue; }
    if (r.verdict === 'CHANGES') fails.push(`${r.file}: the latest final review in its track says CHANGES`);
    else if (r.verdict !== 'APPROVE') fails.push(`${r.file}: no verdict line (Verdict: APPROVE|CHANGES <sha>)`);
    else if (!codeHolds(r.sha)) fails.push(verdictRefusal(r.file, r.sha, sha, reviewsDir, R.settings?.main_branch ?? 'main'));
    else if (H && r.recordsMalformed) fails.push(`${r.file}: its "- Records:" line names no full 40-character SHA; a review of a ticket whose records are in home names the home commit of the records it reviewed. A record's own lines can't be corrected in place, so a new final pass in its track, with the line right, takes its place`);
    else if (H && !r.records) fails.push(`${r.file}: no "- Records: <full sha>" line; a review of a ticket whose records are in home names the home commit of the records it reviewed. Add that line to the record on home's ticket/${id} before the records land, naming the home commit the reviewer read, from before the record was committed (the records SHA its - Reviewed: line gives, say), never the branch head; added so, it keeps the verdict`);
    else if (!recordsHold(r)) fails.push(`${r.file}: its records verdict is at ${r.records.slice(0, 12)}, which does not hold at home's ${recSha.slice(0, 12)}: the records changed since the review in more than newly added review records`);
  }
  // A cited test proof (quality.md §3) is evidence for the verdict only as test-proof verify would
  // cite it at the commit reviewed: committed at this head with the bytes the record names, current
  // at the verdict's commit, full, passed, and not superseded by a newer run of its command that
  // disagrees. On a forge's CI (forge), a proof whose run is not in the landed log yet can't be
  // checked against it: a warning there, never a failure; merge, on the box, checks it.
  const citeCtx = sha ? { id, dir: `${H ? projectRel : R.projectRel}/tickets/${id}/reviews/proofs`, recR: H ? repo('home') : R, recHead: H ? recSha : sha, codeR: R, inHome: H, codeExclude: H ? null : `${R.projectRel}/tickets/${id}/reviews`, forge } : null;
  for (const r of latest.filter((x) => x.verdict === 'APPROVE' && holdsAt(x) && (x.proofCites.length || x.proofCitesBad))) {
    if (r.proofCitesBad) fails.push(`${r.file}: a "- Test proof:" line doesn't name a proof by file and sha256 (- Test proof: <stamp>-<sha12>.json sha256:<hex> …, as test-proof verify prints it)`);
    if (!r.proofCites.length || !citeCtx?.recHead) continue;
    const { proofs } = proofVerdict({ ...citeCtx, codeHead: r.sha });
    for (const c of r.proofCites) {
      const p = proofs.find((x) => x.file === c.file);
      if (!p) fails.push(`${r.file}: its test proof ${c.file} is not committed at this head`);
      else if (p.json_sha256 !== c.sha256) fails.push(`${r.file}: its test proof ${c.file} isn't the one it names: its sha256 is ${String(p.json_sha256).slice(0, 12)}, not ${c.sha256.slice(0, 12)}`);
      else if (p.citable && p.unverified) { if (!finals) warn(`${r.file}: its test proof ${c.file}: ${p.unverified}`); }
      else if (!p.citable) fails.push(`${r.file}: its test proof ${c.file} is no evidence at ${r.sha.slice(0, 12)}: ${p.status !== 'current' ? `${p.status}${p.why ? ` (${p.why})` : ''}` : p.superseded_by ? `superseded by the newer ${p.superseded_by}` : p.result !== 'passed' ? p.result : `partial${p.scope_why ? ` (${p.scope_why})` : ''}, not the full suite`}`);
    }
  }
  const approvers = new Set(latest.filter((r) => r.verdict === 'APPROVE' && holdsAt(r) && r.reviewer).map((r) => r.reviewer));
  const need = t.risk === 'high' ? 2 : 1;
  if (approvers.size < need) fails.push(`needs ${need} final APPROVE review(s) at this head from different named reviewers; found ${approvers.size}`);
  for (const r of reviews) for (const f of r.findings) if (blocking(f.severity) && !disposed(f.disposition)) fails.push(`${r.file} ${f.id} (${f.severity}) has no disposition${f.disposition ? ` ("${f.disposition.slice(0, 40)}" isn't one)` : ''}: the author starts its Disposition cell with fixed, wont-fix <reason> or wrong <reason>`);
  if (finals) return fails;
  // kit-1606: every build task of the plan has an approving task review (worker.md §4), the latest
  // pass of reviews/task-<n>.md (task-<n>-<pass>.md) saying APPROVE with a named reviewer. A build
  // task is a "Task N" heading whose Files names a path that overlaps the ticket's touches (a name
  // with no folder, by the touch's file name); a records-only or "none changed" task is not one.
  // Files is a "- Files:" bullet with the lines nested under it, or a bare "**Files:**" line with the
  // list right after it (writing-plans' "- Create:"/"- Modify:"); either may carry a parenthetical
  // before its colon ("- Files (all in touches):"). A lighter ticket in a review-depth
  // trial the owner said yes to skips task reviews (quality.md §3): the supervisor's mark, an
  // improvement-trial act naming the ticket alone and that trial, neither corrected, as
  // reviewDepthNeedsYes lets one be written. On a forge's check the mark may be in a log that hasn't
  // landed: a warning there.
  const planText = read('plan.md');
  if (planText !== null) {
    const pl = planText.split('\n');
    const tasks = new Map();
    pl.forEach((l, i) => {
      const m = l.trim().match(/^(#{2,4})\s+Task\s+(\d+)\b/i);
      if (!m || tasks.has(m[2])) return;
      const body = [];
      for (const x of pl.slice(i + 1)) { const h = x.trim().match(/^(#{1,6})\s/); if (h && h[1].length <= m[1].length) break; body.push(x); }
      tasks.set(m[2], body);
    });
    const indent = (l) => l.match(/^\s*/)[0].replace(/\t/g, '    ').length;
    const filesOf = (body) => {
      const k = body.findIndex((l) => /^\s*(?:[-*+]\s+)?(?:\*\*|__)?Files\b(?:\s*\([^)\n]*\))?(?:\*\*|__)?\s*:/i.test(l));
      if (k < 0) return [];
      const item = (x) => /^\s*[-*+]\s/.test(x);
      const bullet = item(body[k]);
      const out = [body[k]];
      // a bullet: the lines nested under it, blank lines included; a bare line: the list after it, to its first blank or other line
      for (const x of body.slice(k + 1)) { if (bullet ? x.trim() && indent(x) <= indent(body[k]) : !item(x) && !(x.trim() && indent(x) > indent(body[k]))) break; out.push(x); }
      const text = out.join('\n');
      const spans = [...text.matchAll(/`([^`\n]+)`/g)].map((s) => s[1]);
      const bare = text.replace(/`[^`\n]*`/g, ' ').split(/\s+/).filter((w) => w.includes('/'));
      return [...spans, ...bare].map((w) => w.trim().replace(/^\.\//, '').replace(/[,.;:)]+$/, '').replace(/#.*$/, '')).filter((w) => w && !/\s/.test(w) && !/^[$~]/.test(w));
    };
    const base = (p) => p.slice(p.lastIndexOf('/') + 1);
    // a name with no folder is held to the touch's file name, never to a bare * or ** (lib/** names no file)
    const touched = (tok) => (t.touches ?? []).some((e) => { const p = trimSlash(touchPath(e)); const b = base(p); return tok.includes('/') ? globsOverlap(p, trimSlash(tok)) : /^\*+$/.test(b) ? false : hasWild(b) ? pathMatches(b, tok) : b === tok; });
    const build = [...tasks].filter(([, body]) => filesOf(body).some(touched)).map(([n]) => n);
    // by pass, and within a pass by its letter: task-2b.md comes after task-2.md
    const latestTask = (n) => reviews.map((r) => ({ r, m: r.file.match(/^task-(\d+)(?:-(\d+))?([a-z]?)\.md$/) })).filter((x) => x.m && x.m[1] === n).sort((a, b) => (Number(b.m[2] ?? 1) - Number(a.m[2] ?? 1)) || b.m[3].localeCompare(a.m[3]))[0]?.r ?? null;
    const gaps = build.map((n) => {
      const r = latestTask(n);
      const why = !r ? `reviews/task-${n}.md is missing` : r.verdict === 'CHANGES' ? `its latest, ${r.file}, says CHANGES` : r.verdict !== 'APPROVE' ? `its latest, ${r.file}, has no verdict line` : !r.reviewer ? `its latest, ${r.file}, has no "- Reviewer:" line` : null;
      return why && `plan Task ${n} has no approving task review: ${why}; every build task (one whose Files name a path the ticket touches) gets one (worker.md §4), unless the supervisor marked this ticket a lighter one in a review-depth trial the owner said yes to (quality.md §3)`;
    }).filter(Boolean);
    if (gaps.length) {
      const depthYes = (qid) => { const q = logGet(qid ?? ''); if (q?.type !== 'question' || !REVIEW_DEPTH.test(String(q.question ?? ''))) return false; const v = questionView(q); return v.status === 'answered' && !!v.matched; };
      const trialOf = (o) => (o?.class !== 'improvement-trial' || correctionOf(o) ? null : o.type === 'decision' ? o : o.type === 'act' ? (o.decision ? trialOf(logGet(o.decision)) : o) : null);
      const yesTrial = (o) => { const tr = trialOf(o); return !!tr && depthYes(tr.approved_by) && (REVIEW_DEPTH.test(String(tr.what ?? '')) || REVIEW_DEPTH.test(String(o.what ?? ''))); };
      const widens = /\b(every|all|standing|keep|keeps|kept|extend|extends|widen|widens|permanent|for good)\b/i;
      const lighter = logObjects('act').some((a) => a.class === 'improvement-trial' && !a.approved_by && (a.refs ?? []).includes(id) && (a.refs ?? []).filter((r) => tickets().has(r)).length === 1 && REVIEW_DEPTH.test(String(a.what ?? '')) && !widens.test(String(a.what ?? '')) && !correctionOf(a) && (a.refs ?? []).some((r) => r !== id && yesTrial(logGet(r))));
      if (!lighter) for (const f of gaps) { if (forge) warn(`${f} (on a forge's CI the lighter ticket's mark may be in a log that hasn't landed yet: merge checks it)`); else fails.push(f); }
    }
  }
  // a row whose cell count differs from its header reads fine here, but not to a reviewer, and dispose
  // refuses it: say how to fix its shape, then fill it
  for (const r of reviews) for (const f of r.findings) if (f.cells) warn(`${r.file} ${f.id}: its row has ${f.cells} cells and the header ${f.width}, so dispose refuses it: ${f.cells > f.width ? 'a "|" inside a cell (a code span too) splits it; escape each as "\\|" (or remove a stray cell)' : 'a cell is missing (an empty Disposition is a cell too, "| |"); add it'}, then fill its Disposition with devteam.mjs dispose ${'<ticket>'} ${r.file} ${f.id} "fixed"`);
  }
  // kit-575: a deferral in the process's own words merges only once a follow-up names the ticket. On a
  // forge's CI the follow-up may be in a log that hasn't landed: a warning there; merge refuses.
  if (!finals) {
    const followedUp = logObjects('observation').some((o) => o.kind === 'follow-up' && o.subject === id);
    for (const f of deferralFails(id, { verification: verSeen, body, doneWhen: t.done_when ?? [] }, followedUp)) {
      if (forge) warn(`${f} (on a forge's CI the follow-up may be in a log that hasn't landed yet: merge checks it)`);
      else fails.push(f);
    }
  }
  const base = R.mainRef() && sha ? R.git(['merge-base', R.mainRef(), sha]) : null;
  if (R.commonDir && !base) fails.push(`cannot resolve main branch "${R.settings.main_branch}"${R.name === 'home' ? '' : ` in ${R.name}`}; footprint not checked`);
  if (base) {
    const changed = R.changedFiles(base, sha);
    // records in home: nothing of the project's in the link, its own folder included
    const own = R.projectInRepo && !H ? `${R.projectRel}/tickets/${id}/` : null;
    const mineOwn = (f) => !!own && f.startsWith(own);
    // A whole entry (no #part) covers a file as before; a file is also inside touches when an entry
    // names a part of it, and then only the parts named may change.
    // kit-2126: a file in generated_files (main's) is covered only by an entry that names its exact path
    // and was judged since it was written; a folder, a glob or an unjudged name doesn't cover it.
    const toolWritten = new Set(changed.filter((f) => !mineOwn(f) && generatedFilesFor(R.name, f).length));
    const entriesAt = (f) => (toolWritten.has(f) ? judgedNamesOf(t, f) : t.touches ?? []);
    const whole = (f) => entriesAt(f).some((g) => !touchPart(g) && pathMatches(g, f));
    const partsNamed = (f) => entriesAt(f).filter((g) => touchPart(g) && trimSlash(touchPath(g)) === f && !hasWild(touchPath(g))).map(touchPart);
    const show = (at, f) => R.git(['cat-file', 'blob', `${at}:${f}`]);
    // kit-889: a file whose only change is in its generated regions (generated_regions, main's) is
    // a tool's: neither outside touches nor off the ticket's line
    const genOnly = new Set(changed.filter((f) => { if (mineOwn(f) || whole(f) || partsNamed(f).length) return false; const gen = generatedRegionsFor(R.name, f); return gen.length > 0 && !partsChanged(show(base, f), show(sha, f), f, [], gen).length; }));
    const unjudged = [...toolWritten].filter((f) => !whole(f) && !partsNamed(f).length);
    const outside = changed.filter((f) => !mineOwn(f) && !unjudged.includes(f) && !whole(f) && !partsNamed(f).length && !genOnly.has(f));
    const naming = (f) => (t.touches ?? []).filter((g) => touchPath(g) === f && !entriesAt(f).includes(g));
    for (const f of changed) {
      if (mineOwn(f) || whole(f) || !partsNamed(f).length) continue;
      const gap = partsChanged(show(base, f), show(sha, f), f, partsNamed(f), generatedRegionsFor(R.name, f));
      const wait = naming(f); // entries of a tool's file nobody has judged
      if (gap.length) fails.push(`changes parts of ${f} ${wait.length ? 'that no judged entry of the ticket names' : 'the ticket doesn\'t name'}: ${[...new Set(gap.map(leafWords))].slice(0, 10).join(', ')}${gap.length > 10 ? ` (+${gap.length - 10} more)` : ''} (the file's rest is the lines outside every declaration, heading and region)${wait.length ? `; a tool writes this file, so an entry counts once it is judged: ask the supervisor to park the ticket and judge the one that covers the change (not judged: ${wait.join(', ')}; ticket judge ${id} "<entry>" --why "…"); if that was done since the log last landed, land the log first (log-sync, then merge --chore log) and check again` : ''}; a part not named is a design-change to the supervisor (worker.md §3)`);
    }
    for (const f of unjudged) fails.push(`changes ${f}, a file a tool writes (generated_files: ${generatedFilesFor(R.name, f)[0].by}): ${naming(f).length ? 'the ticket names it, but nobody has judged that' : 'its touches don\'t name that exact path'}; drop the change, or ask the supervisor to park the ticket, name the file in touches and judge that (ticket judge ${id} "${naming(f)[0] ?? f}" --why "…"); if that was done since the log last landed, land the log first (log-sync, then merge --chore log) and check again`);
    if (outside.length) fails.push(`changes files outside touches: ${outside.slice(0, 10).join(', ')}${outside.length > 10 ? ` (+${outside.length - 10} more)` : ''}; if the supervisor widened touches with ticket set since the log last landed, land the log first (log-sync, then merge --chore log) and check again`);
    // Component lines: a changed file is also inside the ticket's component's line or
    // a touches_components member's; the kit's own line is closed but for the ticket's own folder.
    // Judged by main's committed settings, so neither a line widened in a working tree nor the
    // ticket's own edit to settings.md changes anything. Settings live in home, so another
    // repo's ticket is judged by home main's lines for that repo.
    const s = mainSettings();
    if (linesDeclared(s)) {
      const comps = componentsOn(s, R.name);
      // touches_components widens only a contract or integration ticket, as in validate
      const tc = t.touches_components ?? [];
      const wide = ['contract', 'integration'].includes(t.kind);
      // components widens only a chore, spike or fix: on any other kind the line is the first one's alone
      // (validate's refusals of a hand-written set, held here too: both fields, or a list that swapped the first)
      const both = !!t.components && logGet(id)?.component !== undefined;
      const born = readLog().lines.find((l) => l.type === 'ticket' && l.id === id && l.op === 'new')?.components?.[0];
      const swapped = !!t.components && (!id.startsWith(`${t.components[0]}-`) || (born !== undefined && born !== t.components[0]));
      const listsComponents = ['chore', 'spike', 'fix'].includes(t.kind);
      const several = listsComponents && !both && !swapped;
      const names = [...(several ? componentsOf(t) : [t.component]), ...(wide ? tc : [])];
      const lineIs = `this ${t.kind ?? ''} ticket's line is ${names.map((c) => `${c}'s`).join(' and ')} alone`;
      if (tc.length && !wide) fails.push(`touches_components is for contract and integration tickets; ${lineIs}`);
      if (both) fails.push('has both component and components: a ticket has one of the two');
      if (swapped) fails.push(`its id starts with another component than its first, ${t.components[0]}`);
      if (t.components && !listsComponents) fails.push(`components is for chore, spike and fix tickets; ${lineIs}`);
      const L = compileLines(comps, R.devteamLine());
      const ownerOf = new Map(changed.map((f) => [f, ownersIn(f, L)]));
      const inLine = (f) => { const o = ownerOf.get(f); return o[0] !== 'devteam' && o.some((n) => names.includes(n)); };
      const off = changed.filter((f) => !mineOwn(f) && !outside.includes(f) && !unjudged.includes(f) && !genOnly.has(f) && !inLine(f));
      if (off.length) {
        // each file with whose line it is in, and the fixes that fit
        const where = (f) => { const o = ownerOf.get(f); return o[0] === 'devteam' ? "the kit's own line" : o.length ? `${o.join(' and ')}'s line` : 'no line'; };
        const others = [...new Set(off.flatMap((f) => ownerOf.get(f)).filter((n) => n !== 'devteam' && !names.includes(n)))];
        // the field that widens this kind's line; a kind with neither is planned as one that has it. A component
        // the ticket lists already (a refused list, above) is not suggested again
        const missing = others.filter((n) => !(listsComponents && t.components?.includes(n)));
        const byList = `every component in components (${missing.join(', ')} too)`;
        const byTouch = `${missing.join(', ')} in touches_components`;
        const widen = listsComponents ? `name ${byList}` : wide ? `list ${byTouch}` : `plan them as a contract or integration ticket that lists ${byTouch}, or as a chore, spike or fix that names ${byList}`;
        const fixes = ['drop those changes', ...(missing.length ? [widen] : []), ...(off.some((f) => ownerOf.get(f)[0] === 'devteam') ? ['make kit changes in a chore'] : []), ...(off.some((f) => !ownerOf.get(f).length) ? ['draw a line around unowned files in a chore PR'] : []), 'or split the ticket'];
        fails.push(`${OFF_LINE} ${names.join(', ')}: ${off.slice(0, 10).map((f) => `${f} (${where(f)})`).join(', ')}${off.length > 10 ? ` (+${off.length - 10} more)` : ''}; ${fixes.join(', ')}`);
      }
    }
    // kit-2126: a malformed generated_files on main counts as none above, so it refuses here
    const held = R.name === 'home' ? committedComponents() : committedComponents()?.links?.[R.name];
    fails.push(...generatedFileProblems(held?.generated_files, R.name === 'home' ? undefined : `links.${R.name}.generated_files`));
    // kit-889: the generated regions' checks, on the merge result (never on a forge's CI, which has
    // no landing to judge); a malformed value refuses, as its D4 and gate fail closed
    if (!forge) {
      const cs = committedComponents();
      const problems = R.name === 'home' ? generatedRegionProblems(cs?.generated_regions) : generatedRegionProblems(cs?.links?.[R.name]?.generated_regions, `links.${R.name}.generated_regions`);
      fails.push(...(problems.length ? problems : generatedRegionChecks(R, sha, changed, id)));
    }
  }
  if (title !== undefined && !new RegExp(`^${id.replace(/-/g, '\\-')}: \\S`).test(title)) fails.push(`PR title must start with "${id}: "`);
  if (body !== undefined) {
    const owd = oneWayDoorsSection(body);
    if (!owd.ok) fails.push(owd.why);
    else if (owd.none && (t.one_way_doors ?? []).length) fails.push('the ticket lists one-way doors but the PR body says "None."; link the owner\'s answer');
  }
  return fails;
}
// The deferral gate (kit-575; design every-wait-names-its-cause-and-every-put, "Merge refuses an
// unrecorded deferral"): the process's own two phrases for putting work off, "deferred to beta" in
// verification.md and "withheld until" there, in a done-when or in the PR body, each where it is used
// as a deferral and no follow-up observation names the ticket (followedUp). Not a use (ruling
// m-20261209-131155817-supervisor; spec-1 F1 to F6):
//   - a mention: the phrase inside quotes of at most 30 characters, or a code span (not on a heading);
//   - a negation before it, in its clause's last comma part: nothing, none or no (after "there is",
//     optionally), then nothing more or up to six plain words ending in is, are, was, were, be,
//     been, gets or got, each starting with a letter or digit, none of them a connective such as
//     so, because, and or means (a cause between
//     makes it a use) ("Nothing in this ticket is deferred to beta"); or not or never just before it;
//   - none, nothing or n/a right after it, ending the clause or followed by , : ( or a dash
//     ("Deferred to beta: none.");
//   - a table cell that is the phrase alone: a header (the separator row follows), or the row's
//     first cell, a label, whose next cell (not the row's end) is empty, none, nothing, n/a, no or a dash;
//   - a heading: its section empty (the next heading is no deeper), or starting with None, Nothing
//     or N/A and at most two more words in its first clause ("Nothing here.").
// beyond, except, excluding, but, besides, other than, apart from or aside from anywhere in the clause, or in a heading's
// first line, makes it a use, negation or not ("Deferred to beta: none, except the push path").
// Each line loses *, _, soft hyphens, zero-width characters and &nbsp; first. Every use in a clause
// is judged. Clauses end at . ! ? ; and a table's |. A phrase broken across two lines is not read.
// One fail line naming every place, or none.
export function deferralFails(id, { verification = null, body, doneWhen = [] }, followedUp) {
  if (followedUp) return [];
  const MARK = String.raw`[\s\-*+>_|#\d.)(\[\]]*`;
  const NEG = '(?:nothing|none|no)';
  const LEAD = new RegExp(`^${MARK}(?:there(?:\\s+(?:is|are|was|were)|'s|\u2019s)\\s+)?${NEG}(?:(?:\\s+(?!(?:so|hence|thus|therefore|because|since|and|as|or|then|while|when|until|which|that|means|meant|meaning|for|if|ergo|consequently|thereby|accordingly)\\b)\\w[\\w'\u2019-]*){0,5}\\s+(?:is|are|was|were|be|been|gets|got))?\\s*$`, 'i');
  const NOT_BEFORE = /\b(?:not|never)\s*$/i;
  const NONE_AFTER = /^[\s*_]*(?:[:\u2014\u2013-][\s*_]*)?(?:none|nothing|n\/a)[\s*_]*(?:$|[,:(\u2014\u2013-])/i;
  const EXCEPT = /\b(?:beyond|except|excluding|but|besides|other\s+than|apart\s+from|aside\s+from)\b/i;
  const SECTION_NONE = new RegExp(`^${MARK}(?:none|nothing|n\\/a)(?:\\s+[\\w'\u2019-]+){0,2}[\\s*_)]*$`, 'i');
  const CELL_NONE = /^(?:[\s*_]*(?:none|nothing|n\/a|no|-|\u2014|\u2013))?[\s*_.]*$/i;
  const HEADING = /^\s{0,3}(#{1,6})\s/;
  const SEP = /^\s*(?:\|\s*)?:?-{3,}/;
  const PHRASES = [['deferred to beta', /deferred[\s-]+to[\s-]+beta\b/i], ['withheld until', /withheld[\s-]+until\b/i]];
  const blank = (l) => l.replace(/`[^`\n]*`|"[^"\n]{0,30}"|\u201c[^\u201d\n]{0,30}\u201d|\u2018[^\u2019\n]{0,30}\u2019|(?<!\w)'[^'\n]{0,30}'(?!\w)/g, (m) => ' '.repeat(m.length));
  // a use if any match in the clause is one: a negated first match doesn't cover a second
  const used = (clause, re) => {
    const all = [...clause.matchAll(new RegExp(re.source, 'gi'))];
    if (!all.length) return false;
    if (EXCEPT.test(clause)) return true;
    return all.some((m) => {
      const pre = clause.slice(0, m.index), post = clause.slice(m.index + m[0].length);
      if (LEAD.test(pre.split(',').pop()) || NOT_BEFORE.test(pre)) return false;
      return !NONE_AFTER.test(post);
    });
  };
  // emphasis, soft hyphens, zero-width characters and &nbsp; go before matching, so markup can't split the phrase
  const plain = (l) => l.replace(/&nbsp;/gi, ' ').replace(/[*_\u00ad\u200b-\u200d\u2060\ufeff]/g, '');
  // the 1-based lines of text that use the phrase re as a deferral
  const uses = (text, re) => {
    const raw = String(text ?? '').split('\n').map(plain);
    const at = [];
    raw.forEach((r, i) => {
      const h = r.match(HEADING);
      const l = h ? r : blank(r);
      if (!re.test(l)) return;
      if (h) {
        let j = i + 1;
        while (j < raw.length && !raw[j].trim()) j++;
        const next = raw[j]?.match(HEADING);
        if (j >= raw.length || (next && next[1].length <= h[1].length)) return;
        if (!next && !EXCEPT.test(raw[j]) && SECTION_NONE.test(raw[j].split(/[.:;!?|\u2014\u2013]|\s-\s/)[0])) return;
        at.push(i + 1);
        return;
      }
      if (/^\s*\|/.test(l)) {
        const cells = l.split('|');
        const header = SEP.test(raw[i + 1] ?? '');
        const hit = cells.some((c, k) => {
          if (!re.test(c)) return false;
          if (c.replace(re, '').replace(/[\s*_:?]/g, '') === '') return !(header || (k === 1 && k + 1 < cells.length - 1 && CELL_NONE.test(cells[k + 1])));
          return c.split(/[.!?;]/).some((x) => used(x, re));
        });
        if (hit) at.push(i + 1);
        return;
      }
      if (l.split(/[.!?;]/).some((x) => used(x, re))) at.push(i + 1);
    });
    return at;
  };
  const where = [];
  for (const [phrase, re] of PHRASES) for (const n of verification === null ? [] : uses(verification, re)) where.push(`verification.md line ${n} says "${phrase}"`);
  (Array.isArray(doneWhen) ? doneWhen : []).forEach((d, i) => { if (uses(d, PHRASES[1][1]).length) where.push(`done-when ${i + 1} says "withheld until"`); });
  for (const n of body === undefined ? [] : uses(body, PHRASES[1][1])) where.push(`the PR body line ${n} says "withheld until"`);
  if (!where.length) return [];
  return [`${where.join('; ')} with no follow-up naming ${id}: record what is put off, and why, with observe --kind follow-up --subject ${id} --detail "…" (the supervisor's to ticket, ask or rule out)`];
}
// When a ticket's finals approved it, if they approve its branch now by check-ticket's own review test,
// at its local tip and at origin's; else null. { first: when every track first approved it, which
// nothing later restarts; oks: each approval since the last CHANGES }, by the author date of the commit
// that added the record, or its committer date or now if earlier. Kept per tip and kit release in the
// git facts, a yes (or a fix) for that release and a no until main moves, so only a new tip costs git
// calls. Merge never reads it: it runs the whole check again. Finals that approved the branch as it stood
// before a fix (fixedSince) add fixed and committed: when that fix was made.
export function finalsHold(t) {
  const { id } = t;
  const R = factsRepo(id);
  if (!R?.commonDir) return null;
  const rec = recordsHomeSetting(t) && homeRecordsRef(id) ? resolveCommit(homeRecordsRef(id)) : null;
  const main = R.mainLog()[0]?.sha ?? '';
  const at = (sha) => {
    // the kit's release is in the key, so a release that tightens the check asks again
    const k = `f\0${loadSettings().upstream_base ?? ''}\0${R.commonDir}\0${id}\0${t.risk}\0${sha}\0${rec ?? ''}`;
    const kept = factGet(k);
    if (kept?.oks || kept?.late || kept === main) return kept.late ?? (kept.oks ? kept : null);
    const H = recordsInHome(t, { at: sha });
    const passes = (c) => !checkTicket(id, { sha: c, finals: true, inHome: H, ...(H ? { records: rec } : {}) }).length;
    const approved = (c) => approvedAt(H ? repo('home') : R, H ? rec : c);
    if (H && !rec) { factSet(k, main); return null; }
    if (passes(sha)) { const v = approved(sha); factSet(k, v ?? main); return v; }
    const fix = fixedSince(t, R, sha, H, passes);
    const late = fix ? { ...approved(fix.base), fixed: fix.at, committed: fix.committed } : null;
    factSet(k, late?.oks ? { late } : main);
    return late?.oks ? late : null;
  };
  const approvedAt = (G, sha) => {
    const added = new Map();
    let d;
    // newest first, so a record keeps the date it was first added. Its date is the least of the author
    // date, the committer date and now: a rebase or cherry-pick only moves the committer date later, and
    // a future date (clock skew, GIT_AUTHOR_DATE, a hand edit) would hide a stopped line and delay the exit.
    const now = Date.now();
    for (const l of (G.git(['log', '-m', '--no-renames', '--diff-filter=A', '--format=@%aI %cI', '--name-only', sha, `^${G.mainRef()}`, '--', `:(top)${G.projectRel}/tickets/${id}/reviews`]) ?? '').split('\n')) if (l.startsWith('@')) d = Math.min(now, ...l.slice(1).split(' ').map((x) => Date.parse(x) || now)); else if (l) added.set(path.basename(l), d);
    const finals = ticketReviews(id, { ref: sha, repo: G, inHome: G !== R }).filter((r) => r.stage === 'final' && added.has(r.file)).sort((a, b) => added.get(a.file) - added.get(b.file) || a.pass - b.pass);
    let first = null, oks = [];
    finals.forEach((r, i) => {
      const latest = latestPerTrack(finals.slice(0, i + 1), 'final');
      if (r.verdict !== 'APPROVE') oks = [];
      else if (latest.every((x) => x.verdict === 'APPROVE') && new Set(latest.map((x) => x.reviewer).filter(Boolean)).size >= (t.risk === 'high' ? 2 : 1)) { oks.push(added.get(r.file)); first ??= added.get(r.file); }
    });
    return oks.length ? { first, oks } : null;
  };
  const tips = [...new Set(['heads', 'remotes/origin'].map((r) => R.resolveCommit(`refs/${r}/ticket/${id}`)).filter(Boolean))].map(at);
  return tips.every(Boolean) ? tips.sort((a, b) => (b.fixed ?? 0) - (a.fixed ?? 0))[0] ?? null : null;
}
// A fix since the finals: { base, at, committed }, or null. Only when the tip's latest finals all
// approve with enough distinct reviewers (else no base can pass). base: the last commit that adds a
// review record (records in home: the newest of its finals' reviewed heads), an ancestor of the tip,
// where its finals pass check-ticket's review test in full (passes). Its records since may change only
// harmlessly: a record filled in (fillInOnly: a disposition given, as dispose writes), a test proof
// added (no approving final cites it), rulings copied under a draft's Rulings section (sameDraft;
// worker.md §7), and verification.md, the fix's own evidence the confirm reads; anything else (a
// verdict or finding edited, the spec changed) voids them. The commits since base that aren't merges
// and change code (more than the ticket's records) are the fix: at, the newest by the earlier of author and committer dates (an
// amend keeps the first), for the ruling; committed, the newest committer date, for the answer.
export function fixedSince(t, R, sha, H, passes) {
  const latest = latestPerTrack(ticketReviews(t.id, H ? { ref: resolveCommit(homeRecordsRef(t.id)), inHome: true } : { ref: sha, repo: R }), 'final');
  if (!latest.length || latest.some((r) => r.verdict !== 'APPROVE' || !r.sha) || new Set(latest.map((r) => r.reviewer).filter(Boolean)).size < (t.risk === 'high' ? 2 : 1)) return null;
  const dir = `${R.projectRel}/tickets/${t.id}/`;
  const from = H ? (R.git(['rev-list', '--no-walk', '--date-order', ...new Set(latest.map((r) => r.sha))]) ?? '').split('\n') : [R.git(['log', '-1', '--diff-filter=A', '--format=%H', sha, '--', `:(top,glob)${dir}reviews/**/*.md`])];
  const base = from.filter((c) => c && c !== sha && R.git(['merge-base', '--is-ancestor', c, sha]) !== null).find(passes);
  if (!base) return null;
  const blob = (c, f) => R.git(['rev-parse', '--verify', '-q', `${c}:${f}`]) || null;
  const harmless = ([st, f]) => { const rel = f.slice(dir.length); return rel === 'verification.md' || (rel.startsWith('reviews/') ? (st === 'A' && /^reviews\/proofs\/[^/]+\.(?:json|tap)$/.test(rel)) || (st === 'M' && rel.endsWith('.md') && fillInOnly(R.git(['show', `${base}:${f}`]), R.git(['show', `${sha}:${f}`]))) : st === 'M' && rel.endsWith('.md') && sameDraft(R, blob(base, f), blob(sha, f))); };
  if (!H && !(R.git(['diff', '--name-status', '--no-renames', base, sha, '--', `:(top)${dir}`]) ?? '').split('\n').filter(Boolean).map((l) => l.split('\t')).every(harmless)) return null;
  const dates = (R.git(['log', '--no-merges', '--format=%aI %cI', `${base}..${sha}`, `^${R.mainRef()}`, '--', ':(top)', `:(top,exclude)${dir}`]) ?? '').split('\n').filter(Boolean).map((l) => l.split(' ').map(Date.parse));
  return dates.length ? { base, at: Math.max(...dates.map(([a, c]) => Math.min(a, c))), committed: Math.max(...dates.map(([, c]) => c)) } : null;
}
// A ticket's place in its repo's merge line (mergeLines): { at, confirming }, at Infinity when out.
// Approved at its head: its first approval or merge-request since the supervisor's last ruling to it.
// Fixed since its finals (finalsHold's fixed): the supervisor has answered a message of its with info
// since the fix was committed, and the fix was made after the last ruling before that answer; its
// place, the first message so answered. A ruling since the answer (the confirm's) leaves it in line,
// confirming: the latest such ruling's time.
export function linePlace(id, ok, told) {
  const times = (kind, who) => told.filter((m) => m.kind === kind && m[who] === id).map((m) => Date.parse(m.created_at));
  const rulings = times('ruling', 'to');
  if (ok.fixed === undefined) {
    const ruled = Math.max(0, ...rulings);
    return { at: Math.min(...[...ok.oks, ...times('merge-request', 'created_by')].filter((x) => x >= ok.oks[0] && x > ruled)), confirming: null };
  }
  const msgs = logObjects('message');
  const infos = msgs.filter((m) => m.kind === 'info' && m.re && m.to === id && m.created_by === 'supervisor' && Date.parse(m.created_at) >= ok.committed);
  const answered = Math.min(...infos.map((m) => Date.parse(m.created_at)));
  const ruled = Math.max(0, ...rulings.filter((x) => x < answered));
  if (!(ok.fixed > ruled)) return { at: Infinity, confirming: null };
  const re = new Set(infos.map((m) => m.re));
  const at = Math.min(...msgs.filter((m) => m.created_by === id && re.has(m.id)).map((m) => Date.parse(m.created_at)).filter((x) => x >= ok.oks[0] && x > ruled));
  const since = rulings.filter((x) => x > answered);
  return { at, confirming: since.length ? Math.max(...since) : null };
}
// Each generated region's check whose glob matches a changed file, run once per distinct check (in
// setting order) on the merge result: a worktree of a commit holding landingTree's tree (parents main
// and the head, the kit's own identity), with the gates' environment and priority, in its own process
// group, output to a file outside the worktree; killed whole past 10 minutes (SIGKILL: a check that
// ignores SIGTERM would hold merge), and anything it left running killed after it. Each check finds the
// tree as merged, whatever the one before wrote. The failures, in words.
export function generatedRegionChecks(R, sha, changed, ticketId) {
  const runs = [];
  for (const e of generatedRegionsFor(R.name, null)) if (!runs.some((x) => x.check === e.check) && changed.some((f) => pathMatches(e.glob, f))) runs.push(e);
  if (!runs.length) return [];
  const land = landingTree(sha, R);
  if (land.problem) return [land.problem];
  const main = R.git(['rev-parse', R.mainRef()]);
  const who = { GIT_AUTHOR_NAME: 'devteam', GIT_AUTHOR_EMAIL: 'devteam@localhost', GIT_COMMITTER_NAME: 'devteam', GIT_COMMITTER_EMAIL: 'devteam@localhost' };
  const c = spawnSync('git', ['commit-tree', '--no-gpg-sign', land.tree, '-p', main, '-p', sha, '-m', 'generated-region-check'], { cwd: R.root, encoding: 'utf8', env: { ...process.env, ...who } });
  const commit = c.status === 0 ? c.stdout.trim() : null;
  if (!commit) return [`generated regions: could not make the merge result to run their checks on (git commit-tree: ${(c.stderr || '').trim().split('\n').pop()})`];
  const wt = detachedWorktree(commit, `regions-${sha.slice(0, 12)}`, R);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-regions-'));
  const fails = [];
  try {
    runs.forEach((e, i) => {
      if (i) { R.git(['-c', 'core.useReplaceRefs=false', 'checkout', '-qf', '--detach', commit], wt); R.git(['clean', '-fdq'], wt); }
      const file = path.join(tmp, `check-${i}.out`);
      const fd = fs.openSync(file, 'w');
      let r;
      try {
        r = spawnSync(...gentleArgv(gentlePlan(), 'sh', ['-c', e.check]), { cwd: wt, env: gateEnv(ticketId, R), detached: true, stdio: ['ignore', fd, fd], timeout: 600000, killSignal: 'SIGKILL' });
      } finally { fs.closeSync(fd); }
      const timedOut = r.error?.code === 'ETIMEDOUT';
      if (r.pid) try { process.kill(-r.pid, 'SIGKILL'); } catch {}
      if (!timedOut && r.status === 0) return;
      // the last 20 lines, read from the file's end (a check may print megabytes)
      const size = fs.statSync(file).size, n = Math.min(size, 65536), buf = Buffer.alloc(n);
      const rfd = fs.openSync(file, 'r');
      try { fs.readSync(rfd, buf, 0, n, size - n); } finally { fs.closeSync(rfd); }
      // plain text only (no control, line-break or bidi character inside a line), at most 4,000 characters
      const tail = buf.toString('utf8').trimEnd().split('\n').slice(-20).map((l) => l.replace(UNSAFE_TEXT_ALL, '')).join('\n').slice(-4000);
      const what = timedOut ? 'runs past 10 minutes on the merge result, killed' : `exits ${r.status ?? r.signal ?? r.error?.code} on the merge result`;
      fails.push(`generated region ${e.region}: its check \`${e.check}\` ${what}: ${tail}`);
    });
  } finally {
    R.git(['worktree', 'remove', '--force', wt], R.root);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return fails;
}
// The spec's red runs and citations, checked against files rather than read as text (worker.md §4).
// Each acceptance row that isn't deferred names a committed evidence file, evidence/red-<row>.txt
// beside the spec, holding the mutation (a unified diff), the command, and the output it printed; the
// row's quoted line must be in that output, and be more than a bare "fail" or "error"; the mutation
// must apply to main. A path:line in Today (sources) of a file main has must be a line it has (a
// path main has no file for, a gem's or one the ticket makes, is left to the reviewer). Nothing is run. Until RED_EVIDENCE_FROM
// a gap is a warning, so drafts already in flight when the rule shipped still pass.
export const RED_EVIDENCE_FROM = '2027-01-04';
const CITE_RE = /(?<![\w/.-])((?:[\w@.-]+\/)*[\w@.-]+\.[A-Za-z0-9]+):(\d+)(?:-(\d+))?/g;
const SHAPE_ONLY = /^(?:not ok|fail(?:s|ed|ing|ure)?|errors?|red|x|✗|exit(?: code)? ?\d+|\d+ (?:fail(?:s|ed|ing|ures?)?|errors?))$/i;
// An evidence file's three sections. A section starts at a column-0 "## Mutation|Command|Output" line
// outside a code fence and runs to the next column-0 "## " line outside one, so a "# Subtest" in TAP
// output or a "## " in a diff's context never ends it. A fence opens on three or more ` or ~ and
// closes only on a line of the same character, at least as many, and nothing else (CommonMark), so a
// ``` inside a ```` fence, or a ~~~ inside a ``` one, stays in the body. One fence around a section's
// body is dropped; its lines are kept as written (a diff's blank context line is " ", and git needs
// it). Line ends are read as LF, except in the mutation, which keeps each line's own (a diff of a
// CRLF file needs its \r); the applies check tries it as written, then as LF.
const FENCE_OPEN = /^(`{3,}|~{3,})/;
const fenceCloses = (open, l) => { const m = l.match(/^(`{3,}|~{3,})\s*$/); return !!m && m[1][0] === open[0] && m[1].length >= open.length; };
export const evidenceSections = (text) => {
  const raw = String(text ?? '').split('\n');
  const got = {};
  let at = null;
  let fence = null;
  for (const r of raw) {
    const l = r.replace(/\r$/, '');
    if (fence) { if (fenceCloses(fence, l)) fence = null; } else if (FENCE_OPEN.test(l)) fence = l.match(FENCE_OPEN)[1];
    const h = !fence && l.match(/^##\s+(\S.*?)\s*$/);
    if (h) { const k = h[1].toLowerCase().match(/^(mutation|command|output)\b/)?.[1] ?? null; at = k && !(k in got) ? k : null; if (at) got[at] = []; continue; }
    if (at) got[at].push(at === 'mutation' ? r : l);
  }
  const body = (b) => {
    if (!b) return null;
    const bare = (x) => x.replace(/\r$/, '');
    while (b.length && bare(b[0]) === '') b.shift();
    while (b.length && bare(b[b.length - 1]) === '') b.pop();
    const open = b.length >= 2 && bare(b[0]).match(FENCE_OPEN)?.[1];
    if (open && fenceCloses(open, bare(b[b.length - 1]))) b = b.slice(1, -1);
    return b.join('\n').trim() ? b.join('\n') : null;
  };
  return { mutation: body(got.mutation), command: body(got.command), output: body(got.output) };
};
// a mutation of "none: <why>": the behaviour is new, and the check was seen red on main as it is
// (backticks, bold or italics around it are no part of it)
export const noMutation = (m) => /^\s*none:\s*\S/i.test(String(m ?? '').replace(/[`*_]/g, ''));
// An evidence file a cell names: evidence/<name>.txt, bare or after the ticket's folder (a folder
// name that only ends in "evidence", myevidence/, is no evidence folder)
export const EVIDENCE_REF = /(?<![\w@.-])(?:[\w@.-]+\/)*evidence\/[\w.-]+\.txt\b/;
// the line a red seen cell quotes: what follows the arrow, less the evidence file it names (bare, by its
// full path, an absolute or ~/ one) with the backticks and brackets around it, and quotes and backticks
export const quotedRedLine = (cell) => {
  // the arrow is →, or -> only where the cell has no → (a command may hold a -> of its own)
  const c = String(cell ?? '');
  const m = c.includes('→') ? c.match(/→\s*([\s\S]*)$/) : c.match(/->\s*([\s\S]*)$/);
  if (!m) return '';
  return m[1].replace(new RegExp(`\\(?\\s*\`?\\s*(?<![\\w@.~-])(?:~|\\.{1,2})?\\/?(?:[\\w@.~-]+\\/)*evidence\\/[\\w.-]+\\.txt\\b\\s*\`?\\s*\\)?`, 'g'), '').trim().replace(/^[`"'“”]+|[`"'“”]+$/g, '').trim();
};
const redSquash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
// a path:line or path:from-to; never an absolute path, one above the repo, a host (127.0.0.1:3000) or what a build or install makes
const citesIn = (s) => [...String(s ?? '').matchAll(CITE_RE)].map((m) => ({ path: m[1], from: Number(m[2]), to: Number(m[3] ?? m[2]), text: m[0] })).map((c) => ({ ...c, path: c.path.replace(/^\.\//, '') })).filter((c) => !c.path.startsWith('../') && !/^[\d.]+$/.test(c.path) && !/(^|\/)(node_modules|dist|build|tmp|coverage)\//.test(c.path));
// io: { read(rel) → text|null (a file beside the spec in the committed draft), applies(diff) → true|false|null
// (null: couldn't tell), lineCount(path) → number|null (null: no such file at main) }
export function selfCheckEvidence(text, io, { now = Date.now() } = {}) {
  const lines = String(text ?? '').split('\n');
  const res = [];
  const warnOnly = now < Date.parse(`${RED_EVIDENCE_FROM}T00:00:00Z`);
  const add = (check, why) => res.push(!why ? { check, ok: true } : warnOnly ? { check, ok: true, warn: `${why} (a warning until ${RED_EVIDENCE_FROM}, then it fails)` } : { check, ok: false, why });
  const list = (bad) => (bad.length ? bad.slice(0, 3).join('; ') + (bad.length > 3 ? `; and ${bad.length - 3} more` : '') : null);
  const acc = mdTables(lines).find((t) => t.header.some((h) => /red seen/.test(h)));
  if (acc) {
    const red = acc.header.findIndex((h) => /red seen/.test(h));
    const bad = [];
    acc.rows.filter((r) => r.some(Boolean)).forEach((r, n) => {
      const cell = r[red] ?? '';
      const row = `row ${n + 1} (${r[0] || '?'})`;
      if (/^deferred:\s*plan task\s*\d+/i.test(cell) || !/(→|->)\s*\S/.test(cell)) return; // red-seen judges these
      let named = cell.match(EVIDENCE_REF)?.[0]?.replace(/^(?:\.\/)+/, '');
      // ../<this ticket>/evidence/… reads from the spec's own folder: resolve it there
      if (named?.startsWith('../') && io.dir) named = path.posix.normalize(`${io.dir}/${named}`);
      // a full path names this ticket's folder (io.dir), by its tail or whole; another's is no evidence here
      // the file is the last evidence/<name>.txt segment (x/myevidence/y/evidence/r.txt is evidence/r.txt)
      const tail = named?.replace(/^(?:.*\/)?(evidence\/[^/]+)$/, '$1');
      const own = named && `${io.dir}/${tail}`;
      if (named && io.dir && named !== tail && !(own === named || own.endsWith(`/${named}`) || named.endsWith(`/${own}`))) return bad.push(`${row} names ${named}, which isn't beside this spec (\`${io.dir}/evidence/\`)`);
      const file = tail;
      if (!file) return bad.push(`${row} names no evidence file (\`evidence/red-${n + 1}.txt\`: the mutation, the command, its output)`);
      const ev = io.read(file);
      if (ev === null || ev === undefined) return bad.push(`${row}: ${file} isn't committed beside the spec`);
      const s = evidenceSections(ev);
      const gap = ['mutation', 'command', 'output'].filter((k) => !s[k]);
      if (gap.length) return bad.push(`${row}: ${file} has no ${gap.map((k) => `## ${k[0].toUpperCase()}${k.slice(1)}`).join(', ')}`);
      const q = quotedRedLine(cell);
      if (!q || SHAPE_ONLY.test(q.replace(/[.:!]+$/, '').trim())) return bad.push(`${row}: "${q}" says only that it failed; quote the assertion's own line`);
      if (!redSquash(s.output).includes(redSquash(q))) return bad.push(`${row}: its quoted line isn't in ${file}'s output`);
      if (!noMutation(s.mutation) && io.applies(s.mutation) === false) return bad.push(`${row}: ${file}'s mutation doesn't apply to main`);
    });
    add('red-evidence', list(bad));
  }
  const today = mdSection(lines, /^##\s+Today\b/i);
  if (today) {
    const cited = citesIn(today.join('\n'));
    const bad = [];
    for (const c of cited) {
      // a path main has no file for is no finding here: a gem's or a package's source, a file the
      // ticket makes, or a name that isn't a path; a line past the end of a file main has is
      const n = io.lineCount(c.path);
      if (typeof n !== 'number') continue;
      if (c.to > n || c.from < 1) bad.push(`Today cites ${c.text}, but ${c.path} has ${n} lines at main`);
    }
    add('citations', list([...new Set(bad)]));
  }
  return res;
}
// The reads selfCheckEvidence needs: files beside the spec on the ticket's branch, and main of the
// repo the ticket's code is in (its component's), for the mutation and the citations. Read-only: the
// mutation is checked against a throwaway index of main, never applied to a checkout.
export function evidenceIo(R, ref, id) {
  const dir = draftPath(R, id, 'spec').replace(/\/spec\.md$/, '');
  const C = repoOfTicketId(id);
  const main = C.mainRef();
  // every git here runs at a checkout's top: from a folder below it, git apply skips a patch outside that folder and passes
  const top = (X) => X.root ?? X.git(['rev-parse', '--show-toplevel']);
  const cwd = top(C);
  // a file's lines at main, in the ticket's code repo, then home's (records cite both). A spec may cite
  // a path from the folder its component lives in (lib/x.rb for server/lib/x.rb): a path no file has
  // whole is matched by its end, and the longest of those files counts. null: no file; undefined: no main.
  const H = repo('home');
  const counted = new Map();
  const trees = new Map();
  const tree = (X, m) => { if (!trees.has(X)) trees.set(X, (X.git(['ls-tree', '-r', '--name-only', '--full-tree', m], top(X)) ?? '').split('\n').filter(Boolean)); return trees.get(X); };
  const lineCount = (p) => {
    if (counted.has(p)) return counted.get(p);
    let n;
    for (const X of C === H ? [C] : [C, H]) {
      const m = X.mainRef();
      if (!m) continue;
      n = null;
      const files = tree(X, m);
      // a bare file name (x.rb) is matched whole only: by its end it could be any file of that name
      const hits = files.includes(p) ? [p] : p.includes('/') ? files.filter((f) => f.endsWith(`/${p}`)) : [];
      // a bare name the code repo has only in a folder (server/package.json for package.json) is no
      // finding: it is likely that file, cited from its folder, and never home's of the same name
      if (!hits.length && !p.includes('/') && X === C && C !== H && files.some((f) => f.endsWith(`/${p}`))) { n = undefined; break; }
      // a name many files end with (index.js) says too little to judge: no finding
      if (hits.length > 20) { n = undefined; break; }
      for (const f of hits) { const t = X.git(['show', `${m}:${f}`], top(X)); if (t !== null) n = Math.max(n ?? 0, t.split('\n').length); }
      if (n !== null) break;
    }
    counted.set(p, n);
    return n;
  };
  // --recount, when the diff doesn't apply as written: a diff trimmed or written by hand often has hunk
  // counts that are off by a line; git counts them again from the hunk itself. A diff with \r in it is tried as written (a CRLF file's
  // diff), then with LF ends (an evidence file saved with CRLF throughout).
  const applies = (diff) => {
    if (!main) return null;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-selfcheck-'));
    try {
      const env = { ...process.env, GIT_INDEX_FILE: path.join(tmp, 'index'), GIT_OPTIONAL_LOCKS: '0' };
      execFileSync('git', ['read-tree', main], { cwd, env, stdio: 'ignore', timeout: 60000 });
      const tries = diff.includes('\r') ? [diff, diff.replace(/\r(?=\n|$)/g, '')] : [diff];
      return tries.some((d) => {
        fs.writeFileSync(path.join(tmp, 'm.diff'), d.endsWith('\n') ? d : `${d}\n`);
        // as written first: --recount misreads some diffs that apply (a plain diff of two files, or two
        // diffs with a blank line between them), so it is only tried on one that doesn't
        const ok = (more) => { try { execFileSync('git', ['apply', '--check', '--cached', ...more, path.join(tmp, 'm.diff')], { cwd, env, stdio: 'ignore', timeout: 60000 }); return true; } catch { return false; } };
        return ok([]) || ok(['--recount']);
      });
    } catch { return null; } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  };
  return { dir, read: (rel) => (ref ? R.git(['show', `${ref}:${dir}/${rel}`]) : null), applies, lineCount };
}
