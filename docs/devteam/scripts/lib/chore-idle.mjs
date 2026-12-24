/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CHORES } from './state.mjs';
import { DAY } from './base.mjs';
import { EXTERIOR_REL } from './world-model.mjs';
import { RETRO_DRAFT_DIR } from './state.mjs';
import { WORKTREE } from './repos.mjs';
import { activeTickets } from './graph.mjs';
import { ancestorOf } from './base.mjs';
import { appendLog } from './log-sync.mjs';
import { asList } from './state.mjs';
import { byTime } from './log-sync.mjs';
import { calls } from './log-sync.mjs';
import { choreBranch } from './goals.mjs';
import { choreDropHolding } from './goals.mjs';
import { choreDropWords } from './goals.mjs';
import { choreIdle } from './state.mjs';
import { choreLatest } from './goals.mjs';
import { choreLeftOut } from './goals.mjs';
import { choreOpenTip } from './goals.mjs';
import { choreRecord } from './goals.mjs';
import { choreRecordFlags } from './goals.mjs';
import { choreSelfHold } from './self-model.mjs';
import { choreSlug } from './goals.mjs';
import { choreTipMerged } from './goals.mjs';
import { choreWhat } from './goals.mjs';
import { choreWorktree } from './goals.mjs';
import { collectMetrics } from './metrics-collect.mjs';
import { collectRoadmap } from './goals.mjs';
import { commonDir } from './state.mjs';
import { correctionOf } from './log-sync.mjs';
import { dateOnly } from './base.mjs';
import { die } from './base.mjs';
import { exteriorChoreLines } from './world-model.mjs';
import { fetchMain } from './log-sync.mjs';
import { firstLine } from './reviews.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { freedAt } from './graph.mjs';
import { git } from './base.mjs';
import { gitOrDie } from './base.mjs';
import { gitReadCache } from './base.mjs';
import { gitRun } from './reviews.mjs';
import { goalMode } from './holds.mjs';
import { goalReadings } from './goals.mjs';
import { groupBy } from './base.mjs';
import { holdWords } from './holds.mjs';
import { incidentList } from './probes.mjs';
import { isFollowUp } from './next-moves.mjs';
import { isObj } from './canvas-command.mjs';
import { kitRel } from './state.mjs';
import { loadSettings } from './settings.mjs';
import { logNamesChecked } from './self-model.mjs';
import { logObjects } from './log-sync.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { mergeShaFor } from './repos.mjs';
import { mergedAt } from './repos.mjs';
import { newer } from './box-pins.mjs';
import { nowIso } from './base.mjs';
import { orientClusters } from './observe.mjs';
import { out } from './base.mjs';
import { packagePin } from './package.mjs';
import { pidAlive } from './probes.mjs';
import { positional } from './state.mjs';
import { projectDir } from './state.mjs';
import { projectFileText } from './repos.mjs';
import { projectInRepo } from './state.mjs';
import { projectRel } from './state.mjs';
import { readText } from './base.mjs';
import { readsAtOneSha } from './base.mjs';
import { realPath } from './state.mjs';
import { recurringFailures } from './chores.mjs';
import { repo } from './repos.mjs';
import { repoRoot } from './state.mjs';
import { reviewMemo } from './reviews.mjs';
import { roadmapText } from './goals.mjs';
import { runDir } from './state.mjs';
import { setLogCache } from './log-sync.mjs';
import { slug } from './base.mjs';
import { supervisorOnly } from './log.mjs';
import { ticketBranchRef } from './repos.mjs';
import { ticketReviews } from './reviews.mjs';
import { tickets } from './graph.mjs';
import { trustTable } from './trust.mjs';
import { upkeepOrVirtual } from './holds.mjs';
import { warn } from './base.mjs';
/* imports end */
// chore-outgrown (kit-179, supervisor.md §2's chore/ticket line): an open chore not left out by name
// (choreLeftOut) that changes a file outside the project folder, or more than max changed lines
// under it (artifacts/ and log/ left out), from the chore facts alone (choreChanges read the diff in
// observe-metrics): [{ slug, products, named, lines, over }], products the files outside it (named:
// the first 3), lines those under it, over whether they pass max. collectMetrics writes the words, beside
// its add( so the owner-ack probe reads their templates. No git: metrics and a page view only read.
export function choreOutgrown(facts, max) {
  const res = [];
  for (const x of Array.isArray(facts?.open) ? facts.open : []) {
    const slug = x?.slug;
    const c = x?.changes;
    if (!isObj(c) || typeof slug !== 'string' || choreLeftOut(slug)) continue;
    const products = Number.isInteger(c.products) ? c.products : 0;
    const lines = Number.isInteger(c.project_lines) ? c.project_lines : 0;
    if (products > 0 || lines > max) res.push({ slug, products, named: (Array.isArray(c.product) ? c.product : []).slice(0, 3).map(String), lines, over: lines > max });
  }
  return res;
}
export function openPr(wt, branch, title, bodyText) {
  const main = loadSettings().main_branch;
  if (loadSettings().forge === 'git') {
    // No forge: the PR text waits in run/pr/ for merge to check.
    const f = path.join(runDir, 'pr', `${branch}.md`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, `# ${title}\n\n${bodyText}\n\n## One-way doors\n\nNone.\n`);
    return `forge is git; PR text in ${path.relative(mainRoot, f)}; land it with: merge --chore ${branch.replace(/^chore-/, '')}`;
  }
  let pr = repo('home').gh(['pr', 'list', '--head', branch, '--state', 'open', '--json', 'url', '--jq', '.[0].url'], { cwd: wt });
  if (pr === null) { warn('gh is not available; open the PR by hand'); return ''; }
  if (!pr) pr = repo('home').gh(['pr', 'create', '--head', branch, '--base', main, '--title', title, '--body', `${bodyText}\n\n## One-way doors\n\nNone.\n`], { cwd: wt }) ?? '';
  return pr;
}
// The improvement loop is Upkeep's work: while a fleet move holds Upkeep (drained or parked) it starts nothing new
// (a trial, a proposal, a trust question, a proposed lesson, a retro); --force does, logged by
// the act or line itself. Observing (metrics, findings, readings) and the record never stop.
export function upkeepAllows(what, { noForce = false } = {}) {
  const m = goalMode(upkeepOrVirtual());
  if (m === 'run' || (flags.force && !noForce)) return;
  die(`Upkeep is ${holdWords(m)}: ${what} waits until it runs (only a fleet move holds Upkeep: fleet unpark or undrain ends it)${noForce ? ' (--force does not reach a production write)' : ', or --force'}`);
}
// Chores that keep the record rather than do upkeep: never held.
// Files agent harnesses write into a checkout while they run: machine-local state, never the
// project's (a lock, personal settings, the harness's own worktrees, chat caches). init ignores them;
// one already tracked is a finding, and their churn never counts as a session's uncommitted work.
// Shared harness config (.claude/settings.json, skills, agents, AGENTS.md) is the project's and stays.
export const HARNESS_RUNTIME = ['.claude/*.lock', '.claude/settings.local.json', '.claude/worktrees/', '.aider*'];
export const runtimePatRe = (pat) => new RegExp(`^${pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\/$/, '/.*')}$`);
export const RUNTIME_RES = HARNESS_RUNTIME.map((pat) => [pat, runtimePatRe(pat)]);
export const isHarnessRuntime = (f) => RUNTIME_RES.some(([, re]) => re.test(f));
// git status --porcelain, less the harness's runtime files
export const workLines = (porcelain) => (porcelain ?? '').split('\n').filter(Boolean).filter((l) => !isHarnessRuntime(l.slice(3).replace(/^"|"$/g, '').split(' -> ').pop()));
export const isRecordKeeping = (slug) => ['log', 'fleet-handoff', 'drain-handoff'].includes(slug) || /^secret-/.test(slug ?? '');
// Upkeep's last 14 UTC days, oldest first: the chores merged, kit syncs, CI fixes (which mark the day
// failed) and retros, each once a day. Record-keeping chores aren't upkeep; a retro-* chore's retro
// counts as its observation. A merge act with no chore ref (an older line, a plan) is passed over.
export function upkeepDays(now = Date.now()) {
  const DAY = 864e5;
  const n = new Date(now);
  const day0 = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
  const days = Array.from({ length: 14 }, (_, i) => ({ starts_at: new Date(day0 - (13 - i) * DAY).toISOString(), items: [], failed: false }));
  const seen = new Set();
  const add = (at, kind, ref, words, failed = kind === 'ci-fix') => {
    const i = Math.floor((Date.parse(at) - (day0 - 13 * DAY)) / DAY);
    if (!(i >= 0 && i <= 13)) return;
    const key = `${i}|${kind}|${ref}`;
    if (seen.has(key)) return;
    seen.add(key);
    days[i].items.push({ kind, ref, words, at });
    if (failed) days[i].failed = true;
  };
  for (const a of logObjects('act')) {
    if (a.created_by !== 'supervisor' || !Array.isArray(a.refs)) continue;
    const ref = a.refs[0];
    if (a.class === 'merge-chore') {
      const slug = typeof ref === 'string' ? ref.match(/^chore-(.+)$/)?.[1] : null;
      if (!slug || isRecordKeeping(slug) || /^retro-/.test(slug)) continue;
      const sync = slug.match(/^devteam-sync-(.+)$/);
      if (sync) add(a.created_at, 'kit-sync', ref, `Kit synced to ${sync[1]}`);
      else if (/^(ci-fix|devteam-workflow)/.test(slug)) add(a.created_at, 'ci-fix', ref, `CI fix ${slug}`);
      else add(a.created_at, 'chore', ref, `Merged chore ${slug}`);
    } else if (a.class === 'merge-word') {
      const t = tickets().get(ref);
      if (t?.feature === CHORES) add(a.created_at, 'chore', ref, `Merged ${t.title}`);
    }
  }
  for (const o of logObjects('observation')) if (o.kind === 'retro' && o.created_by === 'supervisor') add(o.created_at, 'retro', o.id, 'Retro');
  // each check result (kit-168): one per job and slot, the supervisor's detector recurring lines only, for
  // any job that ran, on main now or not; a fail or an error turns its day red
  const ran = new Set(logObjects('observation').filter((o) => o.kind === 'recurring-run' && recurringFailures.counts(o) && String(o.subject ?? '').startsWith('recurring:')).map((o) => o.subject.slice('recurring:'.length)));
  const WORDS = { pass: 'passed', fail: 'failed', error: 'errored' };
  for (const name of ran) for (const r of recurringFailures.results(name)) add(r.at, 'check', r.id, `Check ${name} ${WORDS[r.status]}`, r.status !== 'pass');
  for (const d of days) d.items.sort((a, b) => a.at.localeCompare(b.at));
  return days;
}
export function cmdChore() {
  const [sub, slugName] = positional;
  if (sub === 'start') {
    if (!slugName) die('usage: chore start <slug>');
    supervisorOnly('chore');
    choreSlug(slugName);
    // Upkeep work starts only while Upkeep runs; keeping the record (the log, the fleet handoff,
    // posted secrets) never waits.
    const um = goalMode(upkeepOrVirtual());
    if (um !== 'run' && !isRecordKeeping(slugName) && !flags.force) die(`Upkeep is ${holdWords(um)}: no new upkeep chore starts (only a fleet move holds Upkeep: fleet unpark or undrain ends it; or --force, logged)`);
    const rec = choreRecordFlags(slugName);
    // an o- ref names a follow-up the chore carries (kit-574), checked before anything is written
    const notFu = rec.refs.find((r) => r.startsWith('o-') && !isFollowUp(r));
    if (notFu) die(`--for ${notFu}: ${notFu} is no follow-up in the log (an o- ref names a follow-up observation)`);
    if (!commonDir || !projectInRepo) die('chores need a git checkout with the project folder inside it');
    if (repoRoot !== mainRoot) die(`run this from the main checkout (${mainRoot})`);
    // a missing worktree on a branch that exists: an open tip is checked out as it is, a merged one
    // starts from main, a dropped one only with --fresh (whose act names the old tip first)
    let start;
    let recorded = false;
    const made = !fs.existsSync(path.join(mainRoot, '.worktrees', `chore-${slugName}`));
    if (!made && flags.fresh) die(`.worktrees/chore-${slugName} is there: --fresh starts a missing worktree only; remove it first (git worktree remove .worktrees/chore-${slugName})`);
    if (!made) {
      const head = git(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], path.join(mainRoot, '.worktrees', `chore-${slugName}`));
      const drop = head && !choreTipMerged(slugName, head) ? choreDropHolding(slugName, head) : null;
      if (drop) die(choreDropWords(slugName, head, drop, true));
    }
    if (made) {
      const b = choreBranch(slugName);
      if (b.diverged) die(`chore-${slugName} differs here (${b.local}) and on origin (${b.origin}): bring them together first; chore start changed nothing`);
      if (flags.fresh) {
        const drop = choreDropHolding(slugName, b.tip);
        if (!drop) die(`no chore drop holds chore-${slugName}${b.tip ? ` at ${b.tip}` : ''}: --fresh starts again from main only a dropped branch`);
        choreRecord(slugName, `${rec.what ?? `started chore-${slugName}`}; fresh from main; old tip ${b.tip}`, rec.refs);
        recorded = true;
      } else if (b.tip) start = choreOpenTip(slugName, b, 'chore start') ?? undefined;
      // an open branch checked out again keeps its last record's --what and --for, each unless given
      // now (kit-1391): the new record is the one that counts
      const last = start ? choreLatest().get(`chore-${slugName}`) : null;
      if (last) {
        rec.what ??= choreWhat(slugName, last) ?? undefined;
        if (flags.for === undefined) rec.refs = last.refs.slice(1);
      }
    }
    const wt = choreWorktree(slugName, { setup: true, start });
    if (!recorded && (made || rec.what !== undefined || rec.refs.length)) choreRecord(slugName, rec.what ?? `started chore-${slugName}`, rec.refs);
    // the jobs' chore started past Upkeep's hold is the supervisor's call, so it is logged (kit-162)
    const holdRefs = ['upkeep', 'chore-recurring'];
    if (um !== 'run' && slugName === 'recurring') appendLog({ type: 'act', class: 'goal-hold', what: `started chore-recurring while Upkeep is ${um === 'drain' ? 'drained' : holdWords(um)}, with --force`, refs: holdRefs, reversible: true }, 'supervisor');
    // a kit sync pins the release it copies (kit-install@1), best effort, in a new worktree only;
    // whatever the pin says, the chore has started (packagePin's sync call, dormant until kit-957)
    if (made && slugName.startsWith('devteam-sync-')) {
      const p = packagePin(path.join(wt, kitRel), slugName.slice('devteam-sync-'.length), { sync: wt });
      if (p) process.stderr.write(`${p.line}${p.exit ? '; the chore goes on' : ''}\n`);
    }
    return out(wt);
  }
  if (sub === 'ask') {
    if (!slugName) die('usage: chore ask <slug>');
    supervisorOnly('chore');
    choreSlug(slugName);
    if (!commonDir) die('chores need a git checkout');
    return out(choreIdle.ask(slugName).id);
  }
  if (sub === 'adopt' || sub === 'drop') {
    if (!slugName) die(`usage: chore ${sub} <slug> ${sub === 'drop' ? '--reason "<why>" [--approved <qid>]' : '[--what "…"] [--for <refs>]'}`);
    supervisorOnly('chore');
    choreSlug(slugName);
    if (flags.fresh) die("--fresh is chore start's");
    // --approved <qid>: carrying out a "Drop it" (kit-177); its reason is the answer unless given
    const cited = sub === 'drop' && flags.approved !== undefined;
    const reason = sub === 'drop' ? (flagStr('reason') ?? (cited && flags.reason === undefined ? choreIdle.reason(flagStr('approved')) : '')).trim() : null;
    if (sub === 'drop' && (!reason || /[\r\n]/.test(reason) || reason.length > 500)) die('chore drop needs --reason "<why>", one line of 1 to 500 characters');
    const rec = sub === 'adopt' ? choreRecordFlags(slugName) : null;
    const notFu = rec?.refs.find((r) => r.startsWith('o-') && !isFollowUp(r));
    if (notFu) die(`--for ${notFu}: ${notFu} is no follow-up in the log (an o- ref names a follow-up observation)`);
    if (!commonDir) die('chores need a git checkout');
    const b = choreBranch(slugName);
    if (!b.tip) die(`no branch chore-${slugName} locally or on origin`);
    if (sub === 'adopt') return out(choreRecord(slugName, rec.what ?? `adopted chore-${slugName} at ${b.tip}`, rec.refs).id);
    const auth = cited ? choreIdle.dropApproved(slugName, flagStr('approved'), b, reason) : null;
    const d = appendLog({ type: 'decision', class: 'chore-drop', what: `dropped chore-${slugName} at ${b.tip}: ${reason}`, rationale: reason, refs: [`chore-${slugName}`], reversible: true, authority: auth?.authority ?? 'constitution', approved_by: cited ? flagStr('approved') : undefined }, 'supervisor');
    return out(`${d.id}\nchore-${slugName} stays on every ref${fs.existsSync(path.join(mainRoot, '.worktrees', `chore-${slugName}`)) ? `, and so does .worktrees/chore-${slugName}` : ''}; chore start ${slugName} --fresh starts it again from main`);
  }
  if (sub !== 'pr' || !slugName || !flagStr('title')) die('usage: chore start <slug> [--what "…"] [--for <refs>] [--fresh]   |   chore adopt <slug> [--what "…"] [--for <refs>]   |   chore ask <slug>   |   chore drop <slug> --reason "<why>" [--approved <qid>]   |   chore pr <slug> --title "<summary>" [--names-checked <word,…>]');
  // --names-checked a,b: the self.md and exterior.md drafts' words the supervisor has checked are fine to name in public
  const named = flags['names-checked'] === undefined ? null : asList(flags['names-checked']).flatMap((v) => String(v).split(',')).map((x) => x.trim());
  if (named && (!named.length || named.some((x) => !x))) die('--names-checked needs one or more words, comma-separated');
  supervisorOnly('chore');
  choreSlug(slugName);
  const wt = path.join(mainRoot, '.worktrees', `chore-${slugName}`);
  if (flags.fresh) die("--fresh is chore start's");
  if (!fs.existsSync(wt)) {
    const b = commonDir ? choreBranch(slugName) : { tip: null };
    if (!b.tip) die(`no worktree .worktrees/chore-${slugName}; devteam.mjs chore start ${slugName}`);
    const tip = choreOpenTip(slugName, b, 'chore pr');
    if (!tip) die(`chore-${slugName} is merged at ${b.tip}: chore start ${slugName} starts it again from main`);
    choreWorktree(slugName, { setup: true, start: tip });
  }
  // a plain folder left where the worktree was would have git add the main checkout's changes
  if (realPath(git(['rev-parse', '--show-toplevel'], wt) ?? '') !== realPath(wt)) die(`.worktrees/chore-${slugName} is not a worktree (was it tidied away?): move what you wrote aside, then devteam.mjs chore start ${slugName}`);
  // origin's main as it is now: the base and the names the strategy and dependency files allow
  fetchMain();
  // the exterior.md hold (kit-135), before anything is staged: the working tree's draft and every
  // version already committed since main, so a refused name is never committed by this run
  const named0 = named && new Set(named);
  const exTree = exteriorChoreLines(wt, 'tree', { base: mainRef() ? git(['merge-base', mainRef(), gitOrDie(['rev-parse', 'HEAD'], wt)]) : null, checkedWords: named0 });
  if (exTree.fails.length) die(exTree.fails.map((f) => `chore pr: ${f}`).join('\n'));
  gitOrDie(['add', '-A'], wt);
  const committed = Boolean(gitOrDie(['status', '--porcelain'], wt));
  if (committed) gitOrDie(['commit', '--quiet', '-m', `chore-${slugName}: ${flagStr('title')}`], wt);
  // the self.md hold (spec §3.3): a refusal undoes this run's commit, and only it, so the draft stays
  // staged as it was and the refused words never reach a pushed commit
  const head = gitOrDie(['rev-parse', 'HEAD'], wt);
  // a drop that still holds at the head (nothing new committed since it): its commits stay unproposed
  const dropped = choreTipMerged(slugName, head) ? null : choreDropHolding(slugName, head);
  if (dropped) {
    if (committed) gitOrDie(['reset', '--quiet', '--soft', 'HEAD~1'], wt);
    die(choreDropWords(slugName, head, dropped, true));
  }
  // the push is forced: origin's tip as it is now, with commits this head lacks, is open work it would
  // overwrite (a start that couldn't reach origin, or a push from elsewhere), unless it is merged or
  // a drop holds it (the --fresh case)
  const there = choreBranch(slugName).origin;
  if (there && there !== head && ancestorOf(there, head) !== true && !choreTipMerged(slugName, there) && !choreDropHolding(slugName, there)) {
    if (committed) gitOrDie(['reset', '--quiet', '--soft', 'HEAD~1'], wt);
    die(`chore-${slugName} on origin is at ${there}, with commits this head (${head}) lacks: bring them in first (git -C .worktrees/chore-${slugName} pull --rebase origin chore-${slugName}), or chore drop ${slugName} to replace them; chore pr changed nothing`);
  }
  const base = mainRef() ? git(['merge-base', mainRef(), head]) : null;
  // and again over every version since main, after the commit and before the push (kit-135)
  const exRange = exteriorChoreLines(wt, 'range', { base, checkedWords: named0 });
  if (exRange.fails.length) {
    if (committed) gitOrDie(['reset', '--quiet', '--soft', 'HEAD~1'], wt);
    die(exRange.fails.map((f) => `chore pr: ${f}`).join('\n'));
  }
  const held = choreSelfHold(slugName, base, head, named0, exRange.changed);
  if (held) {
    if (committed) gitOrDie(['reset', '--quiet', '--soft', 'HEAD~1'], wt);
    die(held);
  }
  for (const w of exRange.warns) warn(`exterior.md: ${w}`);
  if (named && exRange.words.length) logNamesChecked(slugName, EXTERIOR_REL(), git(['rev-parse', '--verify', '--quiet', `${head}:${EXTERIOR_REL()}`], wt) ?? 'none', exRange.words);
  // forced, but only over the origin tip read above: a push from elsewhere since then is refused
  gitOrDie(['push', '--quiet', `--force-with-lease=chore-${slugName}:${there ?? ''}`, 'origin', `chore-${slugName}:chore-${slugName}`], wt);
  const pr = openPr(wt, `chore-${slugName}`, `chore-${slugName}: ${flagStr('title')}`, flagStr('body') ?? flagStr('title'));
  out(`pushed chore-${slugName}${pr ? `: ${pr}` : ''}\nmerge it once CI passes, then: git worktree remove .worktrees/chore-${slugName}`);
}

// --- retros ---

// how far back the escaped-defects finding looks when the last retro is older, or there is none
export const ESCAPED_WINDOW_DAYS = 14;
export const lastRetro = () => logObjects('observation').filter((o) => o.kind === 'retro' && o.created_by === 'supervisor').sort(byTime).pop() ?? null;
export function finishedFeatures() {
  const res = [];
  for (const [fid, ts] of Object.entries(groupBy([...activeTickets().values()].filter((t) => t.feature !== CHORES), (t) => t.feature))) {
    const ats = ts.map((t) => freedAt(t.id));
    if (ats.some((x) => !x)) continue;
    res.push({ feature: fid, finished_at: new Date(Math.max(...ats)).toISOString() });
  }
  return res;
}
export function retroDue() {
  const last = lastRetro();
  const every = loadSettings().retro_every_days;
  const lastAt = last ? Date.parse(last.created_at) : null;
  const reasons = [];
  let since = null;
  if (!last) {
    const first = logObjects('phase').map((p) => p.created_at).sort()[0];
    if (first && Date.now() - Date.parse(first) >= every * DAY) { reasons.push(`no retro yet, and work started ${dateOnly(first)}`); since = new Date(Date.parse(first) + every * DAY).toISOString(); }
  } else if (Date.now() - lastAt >= every * DAY) { reasons.push(`${every} days since the last retro (${dateOnly(last.created_at)})`); since = new Date(lastAt + every * DAY).toISOString(); }
  // A retro is one file per UTC date (retros/<date>.md, which retro close names), so a feature that
  // finished on the date of the last closed retro can't have one of its own that day: it falls due at
  // 00:00Z after that date, in the next date's retro, and is not owed all day before then (due_at says when)
  // The last closed retro's date is its file's, else the day it was closed. A name that is no real
  // date (2026-13-45.md) counts as the close day, and a file named for a later day than the close
  // defers nothing past the close day's own next midnight.
  const fileDate = String(last?.source_ref ?? '').match(/(\d{4}-\d{2}-\d{2})\.md$/)?.[1];
  const realDate = (x) => !!x && Number.isFinite(Date.parse(`${x}T00:00:00Z`)) && new Date(`${x}T00:00:00Z`).toISOString().slice(0, 10) === x;
  const lastDate = last ? (realDate(fileDate) ? fileDate : dateOnly(last.created_at)) : null;
  const waitDate = last ? [lastDate, dateOnly(last.created_at)].sort()[0] : null;
  const nextDate = waitDate ? new Date(Date.parse(`${waitDate}T00:00:00Z`) + DAY).toISOString() : null;
  let dueAt = null;
  for (const f of finishedFeatures()) if (!lastAt || Date.parse(f.finished_at) > lastAt) {
    const at = nextDate && f.finished_at < nextDate ? nextDate : f.finished_at;
    if (Date.parse(at) > Date.now()) { dueAt = at; continue; }
    reasons.push(`feature ${f.feature} finished ${dateOnly(f.finished_at)}`); if (!since || at < since) since = at;
  }
  // every closed retro, newest first: its id is the closing observation's, its write-up the file
  const all = logObjects('observation').filter((o) => o.kind === 'retro' && o.created_by === 'supervisor').sort(byTime).reverse()
    .map((o) => ({ id: o.id, at: o.created_at, summary: o.detail, file: o.source_ref ?? null, refs: o.refs ?? [] }));
  return { due: reasons.length > 0, reasons, due_since: since, due_at: reasons.length ? null : dueAt, last_date: lastDate, last: last ? { id: last.id, at: last.created_at, summary: last.detail, file: last.source_ref ?? null } : null, all };
}
export function retroNumbers(m) {
  return {
    tickets_merged: m.tickets_merged, median_cycle_hours: m.cycle_hours.median, usd_total: m.cost.usd_total, usd_per_merged_ticket: m.cost.usd_per_merged_ticket,
    phase_hours: m.phase_hours, phase_usd: m.phase_usd, first_pass_rejection: Object.fromEntries(Object.entries(m.reviews.by_stage).map(([k, v]) => [k, v.rejection_rate])),
    escaped_defects: m.escaped_defects, owner_answer_rate_14d: m.owner_questions.answer_rate_14d ?? null, median_answer_hours: m.owner_questions.median_answer_hours,
    flaky_tests: m.gates.flaky_tests.length, slowest_gate: m.gates.gates[0] ? `${m.gates.gates[0].gate} ${m.gates.gates[0].median_seconds}s` : null,
  };
}
// The trials still open: improvement-trial acts no outcome observation names in its refs. The retro
// lists them; past retro_every_days each is the supervisor's move (L2, dutyMoves).
export const openTrialsOf = () => {
  const named = new Set(logObjects('observation').filter((o) => o.kind === 'outcome').flatMap((o) => o.refs ?? []));
  return logObjects('act').filter((a) => a.class === 'improvement-trial' && !named.has(a.id));
};
// Read at one sha (readsAtOneSha), as metrics reads: which merge landed each ticket comes from one
// walk of main's history (mainLandings), not an ancestor check per ticket and merge, which on a big
// fleet ran for half an hour and filled git-facts.json. Every caller writes only after it returns,
// when the read caches are dropped (kit-1878).
export function retroDraft() {
  if (!gitReadCache && process.env.DEVTEAM_TEST_LIVE_READS !== '1') return readsAtOneSha(retroDraft);
  const last = lastRetro();
  const sinceMs = last ? Date.parse(last.created_at) : 0;
  const after = (iso) => Date.parse(iso) > sinceMs;
  const m = collectMetrics(sinceMs);
  const nums = retroNumbers(m);
  const prevText = last?.source_ref ? projectFileText(last.source_ref.replace(/^project\//, '')) : null;
  let prev = null;
  try { prev = JSON.parse(prevText?.match(/```json devteam-retro\s*\n([\s\S]*?)\n```/)?.[1] ?? 'null'); } catch { prev = null; }
  const fmt = (v) => (v === null || v === undefined ? '-' : typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k} ${x}`).join(', ') || '-' : String(v));
  const ts = tickets();
  const merged = [...ts.keys()].filter((id) => mergedAt(id) && mergedAt(id) > sinceMs);
  const rejected = [];
  // first passes dated after the last retro (their Date line), as metrics --since reads them: an
  // undated record is left out once there is a retro to be since (reviewStats)
  const reviewedSince = (r) => !last || (r.date !== null && r.date > sinceMs);
  for (const id of ts.keys()) { const b = ticketBranchRef(id); for (const r of ticketReviews(id, b && !mergeShaFor(id) ? { ref: b } : WORKTREE)) if (r.pass === 1 && !r.variant && r.verdict === 'CHANGES' && reviewedSince(r)) rejected.push(`${id} ${r.stage}`); }
  const acts = logObjects('act');
  const corrections = calls().map((a) => ({ a, c: correctionOf(a) })).filter((x) => x.c && after(x.c.at));
  const trials = acts.filter((a) => a.class === 'improvement-trial' && after(a.created_at));
  const openTrials = openTrialsOf();
  const problems = logObjects('problem');
  // only a running goal is owed a reading: a draft one has nothing running to read
  const goals = logObjects('goal').filter((g) => g.status === 'ready');
  const readingDue = goals.filter((g) => !goalReadings(g.id).some((r) => after(r.created_at)));
  const today = dateOnly(nowIso());
  const rows = ['tickets_merged', 'median_cycle_hours', 'usd_total', 'usd_per_merged_ticket', 'escaped_defects', 'owner_answer_rate_14d', 'median_answer_hours', 'flaky_tests', 'slowest_gate', 'first_pass_rejection', 'phase_hours', 'phase_usd'];
  return [
    `# Retro ${today}`, '', `Since: ${last ? last.created_at.slice(0, 16).replace('T', ' ') : 'the start'}`, '',
    '## Summary for the owner', '', '<Two lines: what went well, what changes. This becomes the retro line on the dashboard.>', '',
    '## Numbers', '', '| | Now | Previous retro |', '|---|---|---|',
    ...rows.map((k) => `| ${k.replace(/_/g, ' ')} | ${fmt(nums[k])} | ${prev ? fmt(prev[k]) : '-'} |`),
    '', '```json devteam-retro', JSON.stringify(nums), '```', '',
    '## Since the last retro', '',
    `- **Merged:** ${merged.join(', ') || 'none'}`,
    `- **Slowest:** ${m.cycle_hours.slowest.map((c) => `${c.id} ${c.hours}h`).join(', ') || '-'}`,
    `- **Rejected at first review:** ${rejected.join('; ') || 'none'}`,
    `- **Corrections:** ${corrections.map(({ a, c }) => `${a.id} (${a.class}): ${c.reason}`).join('; ') || 'none'}`,
    `- **Trials started:** ${trials.map((a) => `${a.id} ${a.what}`).join('; ') || 'none'}`,
    `- **Trials without an outcome:** ${openTrials.map((a) => `${a.id} ${a.what}`).join('; ') || 'none'}`,
    `- **Problems:** ${problems.filter((p) => after(p.created_at)).length} opened, ${problems.filter((p) => p.status === 'resolved' && p.updates.some((u) => u.status === 'resolved' && after(u.at))).length} resolved, ${problems.filter((p) => p.status !== 'resolved').length} open`,
    `- **Production:** ${(() => { const inc = incidentList(); const ob = logObjects('observation').filter((o) => o.detector === 'sensor' && after(o.created_at)); return `${inc.filter((p) => after(p.created_at)).length} incident(s) opened, ${ob.filter((o) => o.kind === 'outcome' && o.valence > 0).length} fix(es) verified, ${ob.filter((o) => o.kind === 'outcome' && o.valence === 0).length} resolved unverified, ${ob.filter((o) => o.kind === 'fix-regressed').length} regressed, ${ob.filter((o) => o.kind === 'suspected-escaped-defect').length} suspected escape(s); spend: checks and probes cost nothing, triage is a supervisor turn per tick that found something, fixes are tickets`; })()}`,
    `- **Goal readings due:** ${readingDue.map((g) => `${g.id} (${g.title})`).join(', ') || 'none'}`,
    `- **Recurring, unexplained:** ${orientClusters().map((c) => `${c.key} x${c.count}`).join(', ') || 'none'}`,
    `- **Trust evidence supports asking about:** ${trustTable().filter((t) => t.can_ask).map((t) => t.class).join(', ') || 'nothing yet'}`,
    `- **Findings now:** ${m.findings.slice(0, 8).map((f) => `[${f.severity}] ${f.kind} ${f.subject}`).join('; ') || 'none'}`,
    '', '## Why', '', '<For each slow ticket, rejected review and correction above: why. Cite files and ids.>', '',
    '## What we will change', '', '<Each one: a trial (act), a chore ticket, a lesson or problem, or one proposal question for the owner covering everything that needs them. Or "nothing, because …".>', '',
    '## Roadmap', '', '```', roadmapText(collectRoadmap()), '```', '',
  ].join('\n');
}
export function retroAutoDraft() {
  const um = goalMode(upkeepOrVirtual());
  if (um !== 'run') return `no draft: Upkeep is ${holdWords(um)}`;
  // (a pause leaves the retro due on schedule: Upkeep is never paused, UPKEEP_NEVER_PAUSED; a move holds it, above)
  if (!commonDir || !projectInRepo || repoRoot !== mainRoot) return 'no draft: not the main checkout of a git project';
  const d = retroDue();
  if (!d.due) return 'no draft: no retro is due';
  const date = dateOnly(nowIso());
  const slug = `retro-${date}`;
  // the last closed retro's date (retroDue's: its file's, else the day it was closed)
  const lastDate = d.last_date ?? '';
  const dateOf = (ref) => String(ref ?? '').match(/^chore-retro-(\d{4}-\d{2}-\d{2})$/)?.[1] ?? null;
  const inHand = () => {
    const lastAt = d.last ? Date.parse(d.last.at) : 0;
    // started or merged: a retro drafted by hand logs no chore-start, but its merge --chore logs a
    // merge-chore. Only a retro dated after the last closed one: retro close takes a file still in
    // its worktree, so the closed retro's own merge can come after the close
    const started = logObjects('act').find((a) => ['chore-start', 'merge-chore'].includes(a.class) && (dateOf(a.refs?.[0]) ?? '') > lastDate && Date.parse(a.created_at) > lastAt);
    if (started) return `${started.refs[0]} was ${started.class === 'merge-chore' ? 'merged' : 'started'} (${started.id})`;
    // a worktree only once it holds its retro file: a draft that died before writing one (the
    // worktree added, its seeding or the write failed) is no draft, and the next one writes it there
    let wts = [];
    try { wts = fs.readdirSync(path.join(mainRoot, '.worktrees')).filter((n) => /^chore-retro-/.test(n) && fs.existsSync(path.join(mainRoot, '.worktrees', n, projectRel, 'retros', `${n.slice('chore-retro-'.length)}.md`))); } catch {}
    if (wts.length) return `.worktrees/${wts[0]} is there`;
    // any retro on main newer than the last closed one: merged, but retro close not run yet (past
    // midnight its date is not today's)
    let onMain = [];
    try { onMain = fs.readdirSync(path.join(projectDir, 'retros')); } catch {}
    if (projectInRepo && mainRef()) onMain.push(...(git(['ls-tree', '--name-only', `${mainRef()}:${projectRel}/retros`]) ?? '').split('\n'));
    const newer = onMain.map((f) => f.match(/^(\d{4}-\d{2}-\d{2})\.md$/)?.[1]).filter((x) => x && x > lastDate).sort().pop();
    if (newer) return `retros/${newer}.md is on main`;
    if (projectFileText(`retros/${date}.md`)) return `retros/${date}.md is on main`;
    // a retro branch dated after the last closed retro, here or on origin, with work of its own (a
    // plain retro pushed on an earlier day, its worktree gone): the one a dead draft's worktree add
    // left at main is none
    const names = (git(['for-each-ref', '--format=%(refname:lstrip=-1)', 'refs/heads/chore-retro-*', 'refs/remotes/origin/chore-retro-*']) ?? '').split('\n');
    if (git(['config', '--get', 'remote.origin.url']) !== null) names.push(...(gitRun(['ls-remote', '--heads', 'origin', 'refs/heads/chore-retro-*']).out ?? '').split('\n').map((l) => l.split('refs/heads/')[1]));
    for (const D of [...new Set([date, ...names.map(dateOf)])].filter((x) => x && x > lastDate).sort().reverse()) {
      const b = choreBranch(`retro-${D}`);
      if (b.tip && !choreTipMerged(`retro-${D}`, b.tip)) return `chore-retro-${D} is there at ${b.tip}`;
    }
    return null;
  };
  const held = inHand();
  if (held) return `no draft: a retro is in hand (${held})`;
  fs.mkdirSync(RETRO_DRAFT_DIR, { recursive: true });
  // One draft at a time. A draft reads the metrics for 20 minutes and more, so the lock is its
  // owner's, by pid and a token of this take's own, and held while that pid lives (or 3 hours, for a
  // pid reused): never taken over by age from a draft still running. The holder checks it still owns
  // it before it writes and before it commits, and releases only its own.
  const lock = path.join(RETRO_DRAFT_DIR, 'draft.lock');
  const me = `${process.pid}:${crypto.randomUUID()}`;
  const owner = () => readText(path.join(lock, 'owner'))?.trim() || null;
  const owns = () => owner() === me;
  const take = () => {
    for (let tries = 0; tries < 2; tries++) {
      try { fs.mkdirSync(lock); fs.writeFileSync(path.join(lock, 'owner'), `${me}\n`); return true; } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        const o = owner();
        const age = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? 0);
        // no owner yet is a take under way, for a minute
        if (tries || (o ? pidAlive(Number(o.split(':')[0])) && age < 3 * 3600000 : age < 60000)) return false;
        fs.rmSync(lock, { recursive: true, force: true });
      }
    }
    return false;
  };
  if (!take()) return 'no draft: another draft is running';
  const lost = 'no draft: another draft took the lock over';
  try {
    // the slow part first, before anything is written
    const text = `${retroDraft()}\n`;
    if (!owns()) return lost;
    setLogCache((null));
    const again = inHand();
    if (again) return `no draft: a retro is in hand (${again})`;
    const wt = choreWorktree(slug);
    const rel = path.join(projectRel, 'retros', `${date}.md`);
    const file = path.join(wt, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // a test holds the draft here, as a slow one would be held, until the file it names appears
    const pause = process.env.DEVTEAM_TEST_RETRO_DRAFT_PAUSE;
    if (pause) { fs.writeFileSync(`${pause}.ready`, ''); for (let i = 0; i < 1200 && !fs.existsSync(pause); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); }
    // never over a file there: a hand retro written meanwhile is the supervisor's
    try { fs.writeFileSync(file, text, { flag: 'wx' }); } catch (e) { if (e.code === 'EEXIST') return `no draft: a retro is in hand (${path.relative(mainRoot, file)} was written meanwhile)`; throw e; }
    if (!owns()) { fs.rmSync(file, { force: true }); return lost; }
    gitOrDie(['add', '--', rel], wt);
    gitOrDie(['commit', '--quiet', '-m', `chore-${slug}: the kit's retro draft`, '--', rel], wt);
    // recorded before the push: the branch is a normal chore whether or not origin took it
    choreRecord(slug, `drafted the retro for ${date} (the kit, as it came due: ${d.reasons.join('; ')})`, []);
    if (git(['config', '--get', 'remote.origin.url']) === null) return `drafted chore-${slug} (no origin to push to)`;
    // only this branch, and only where origin has none: a lease on "absent"
    const p = gitRun(['push', '--quiet', `--force-with-lease=chore-${slug}:`, 'origin', `chore-${slug}:chore-${slug}`], wt);
    return p.status === 0 ? `drafted and pushed chore-${slug}` : `drafted chore-${slug}; the push failed (${firstLine(p.err) || `exit ${p.status}`}): chore pr ${slug} pushes it`;
  } finally {
    if (owns()) fs.rmSync(lock, { recursive: true, force: true });
  }
}
export function cmdRetro() {
  const [sub, arg] = positional;
  if (flags.due) {
    const d = retroDue();
    out(d.due ? `due: ${d.reasons.join('; ')}` : `not due${d.last ? ` (last ${dateOnly(d.last.at)})` : ''}${d.due_at ? `; a feature finished since is due at ${d.due_at.slice(0, 16).replace('T', ' ')}Z, in the next date's retro` : ''}`);
    process.exit(d.due ? 0 : 1);
  }
  supervisorOnly('retro');
  if (flags.auto) {
    let said;
    try { said = retroAutoDraft(); } catch (e) { die(`retro --auto failed: ${e?.message ?? e}`); }
    return out(said);
  }
  if (sub !== 'close' && !flags.print) upkeepAllows('a retro');
  if (sub === 'close') {
    const date = arg ?? die('usage: retro close <YYYY-MM-DD> --summary "<two lines>" [--refs ids]');
    const rel = `retros/${date}.md`;
    if (!projectFileText(rel) && !fs.existsSync(path.join(mainRoot, '.worktrees', `chore-retro-${date}`, projectRel, rel))) die(`no retro file for ${date}; draft it with devteam.mjs retro`);
    return out(appendLog({ type: 'observation', source: 'supervisor', subject: 'project', kind: 'retro', detail: flagStr('summary') ?? die('retro close needs --summary'), source_ref: `project/${rel}`, refs: asList(flags.refs) }, 'supervisor').id);
  }
  if (flags.print) return out(retroDraft());
  const date = dateOnly(nowIso());
  // tests only: whether a write came while the draft's read caches were still on (as appendLog says it)
  const traced = (what) => { if (process.env.DEVTEAM_TEST_READ_CACHE_TRACE) process.stderr.write(`${what} write retro: read cache ${gitReadCache || reviewMemo ? 'on' : 'off'}\n`); };
  traced('worktree');
  const wt = choreWorktree(`retro-${date}`);
  const file = path.join(wt, projectRel, 'retros', `${date}.md`);
  if (fs.existsSync(file) && !flags.force) die(`${path.relative(mainRoot, file)} exists; edit it, or --force to redraft`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // read at one sha after the worktree is made, its caches dropped before the file is written
  const text = `${retroDraft()}\n`;
  traced('file');
  fs.writeFileSync(file, text);
  out(`drafted ${path.relative(mainRoot, file)}\nwrite Summary, Why and What we will change, then:\n  devteam.mjs chore pr retro-${date} --title "retro ${date}"\n  devteam.mjs retro close ${date} --summary "<two lines>" --refs <ids it produced>`);
}

// ===== 10. metrics, progress, the dashboard =====

