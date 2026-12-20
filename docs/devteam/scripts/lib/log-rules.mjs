/* imports start */
import fs from 'node:fs';
import path from 'node:path';
import { ENVELOPE } from './log.mjs';
import { FINDING_ID } from './reviews.mjs';
import { MONTHLY } from './log.mjs';
import { UPKEEP_MOVE_SKEW_MS } from './log.mjs';
import { byTime } from './log-sync.mjs';
import { calls } from './log-sync.mjs';
import { choreWorktree } from './goals.mjs';
import { commonDir } from './state.mjs';
import { dateOnly } from './base.mjs';
import { defaultGap } from './questions.mjs';
import { detailLogProblems } from './decide.mjs';
import { die } from './base.mjs';
import { disposed } from './reviews.mjs';
import { durableLogDir } from './log.mjs';
import { fetchPastHalfMade } from './pr-checks.mjs';
import { firstLine } from './reviews.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { git } from './base.mjs';
import { gitBlob } from './lens.mjs';
import { gitOrDie } from './base.mjs';
import { gitRun } from './reviews.mjs';
import { isPlanFile } from './log.mjs';
import { json } from './base.mjs';
import { liveLogDir } from './log.mjs';
import { loadSettings } from './settings.mjs';
import { logFileText } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { namedQuestions } from './log-sync.mjs';
import { newer } from './box-pins.mjs';
import { nowIso } from './base.mjs';
import { openPr } from './chore-idle.mjs';
import { orderContextProblem } from './log-sync.mjs';
import { out } from './base.mjs';
import { outsideDirs } from './log.mjs';
import { outsideLog } from './log-sync.mjs';
import { parseLines } from './log.mjs';
import { plannerSeen } from './log-sync.mjs';
import { plannerWaitOf } from './log-sync.mjs';
import { plural } from './questions.mjs';
import { positional } from './state.mjs';
import { projectInRepo } from './state.mjs';
import { projectRel } from './state.mjs';
import { questionView } from './log-sync.mjs';
import { readLog } from './log-sync.mjs';
import { readText } from './base.mjs';
import { repo } from './repos.mjs';
import { repoRoot } from './state.mjs';
import { resolveCommit } from './log-sync.mjs';
import { rest } from './state.mjs';
import { reviewResultPath } from './lens.mjs';
import { setNO_STAMP } from './log-sync.mjs';
import { sha256 } from './lens.mjs';
import { supervisorOnly } from './log.mjs';
import { tableCells } from './reviews.mjs';
import { threadQuestion } from './threads.mjs';
import { warn } from './base.mjs';
import { withLock } from './log.mjs';
import { withOoda } from './questions.mjs';
import { writerClass } from './log.mjs';
import { writerOfFile } from './log.mjs';
/* imports end */
// --- the log rule for a PR: which log files it may touch, and only by appending valid lines ---
// base..sha may change project/log/<X>.jsonl only if X is the branch's own planner file (plan/<f>)
// or the branch is chore-log (any file but plan-*, and outside/<X>.jsonl for an outside writer X, the
// one folder in the log). Existing lines never change; new lines are valid, in time order, in their
// month, and not in the future.
export function logRule(headRef, sha, R = repo('home')) {
  if (!commonDir) return [];
  // another repo has no log: its project folder holds only tickets/ (the log lives in home)
  if (R.name !== 'home') {
    const base = R.mainRef() ? R.git(['merge-base', R.mainRef(), sha]) : null;
    if (!base) return [`cannot resolve the merge base with ${R.name}'s main; its project folder not checked`];
    return R.changedFiles(base, sha).filter((f) => f.startsWith(`${R.projectRel}/`) && !f.startsWith(`${R.projectRel}/tickets/`)).map((f) => `${f}: ${R.projectRel} in another repo holds only tickets/ (the log, settings and designs live in home)`);
  }
  if (!projectInRepo) return [];
  const base = mainRef() ? git(['merge-base', mainRef(), sha]) : null;
  if (!base) return ['cannot resolve the merge base with main; log changes not checked'];
  const prefix = `${projectRel}/log/`;
  // each changed name with its mode there; -z: a name git would quote is judged too
  const modes = new Map();
  const raw = (git(['diff', '--raw', '--no-renames', '-z', base, sha]) ?? '').split('\0');
  for (let i = 0; i + 1 < raw.length; i += 2) if (raw[i + 1].startsWith(prefix)) modes.set(raw[i + 1].slice(prefix.length), raw[i].split(' ')[1]);
  const changed = [...modes.keys()];
  const fails = [];
  const branch = headRef.replace(/^refs\/heads\//, '');
  const allowed = (name) => (branch === LOG_BRANCH ? !isPlanFile(name) : branch.startsWith('plan/') ? name === `plan-${branch.slice('plan/'.length)}.jsonl` : false);
  for (const name of changed) {
    // a log file is a plain file: git shows a link as its target's text, which would pass every rule below,
    // and a reader then follows the link (000000: deleted, refused below)
    if (!['100644', '000000'].includes(modes.get(name))) { fails.push(`project/log/${name}: a log file is a plain file (mode 100644), not mode ${modes.get(name)}`); continue; }
    if (!/^(outside\/)?[^/]+\.jsonl$/.test(name)) { fails.push(`project/log/${name}: the log holds only <writer>.jsonl files, and outside/<outside writer>.jsonl`); continue; }
    if (name.startsWith('outside/') && !writerOfFile(name)) { fails.push(`project/log/${name}: outside/ holds only an outside writer's files (outside-<system>-m<yyyymm>.jsonl)`); continue; }
    if (!allowed(name)) { fails.push(`project/log/${name}: this PR may not change it (only chore-log, or a plan/<feature> PR for its own plan-<feature>.jsonl)`); continue; }
    const before = git(['show', `${base}:${prefix}${name}`]);
    const after = git(['show', `${sha}:${prefix}${name}`]);
    if (after === null) { fails.push(`project/log/${name}: log files are never deleted`); continue; }
    const prev = before === null ? '' : `${before}\n`;
    const next = `${after}\n`;
    if (!next.startsWith(prev)) { fails.push(`project/log/${name}: existing lines were changed or removed`); continue; }
    const added = parseLines(next.slice(prev.length), name, { firstLine: prev.split('\n').filter(Boolean).length + 1, numbers: false });
    fails.push(...added.errors.map((e) => `added ${e}`));
    const lastAt = (t) => t.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l).at ?? ''; } catch { return ''; } }).pop() ?? '';
    let prevAt = lastAt(prev);
    const month = name.match(/-(\d{4}-\d{2})\.jsonl$/)?.[1] && MONTHLY.test(name.replace(/\.jsonl$/, '')) ? name.match(/-(\d{4}-\d{2})\.jsonl$/)[1] : undefined;
    if (before === null) {
      // Siblings are the same writer's earlier files of the same stream: a planner writes its plan
      // file (graph lines, landed by its plan PR) and its monthly files (the rest, by log-sync) at
      // the same time, so one is never ordered after the other.
      const siblings = (git(['ls-tree', '--name-only', `${base}:${prefix.slice(0, -1)}`]) ?? '').split('\n').filter((x) => x && x !== name && writerOfFile(x) === writerOfFile(name) && isPlanFile(x) === isPlanFile(name));
      for (const sib of siblings) prevAt = [prevAt, lastAt(`${git(['show', `${base}:${prefix}${sib}`]) ?? ''}\n`)].sort().pop();
    }
    const committedAt = Date.parse(git(['show', '-s', '--format=%cI', sha]) ?? '');
    // every added line's time, a newer kit's included (parseLines leaves those out of lines): one
    // in the future would fail every later sync of this append-only file
    const start = prev.split('\n').filter(Boolean).length + 1;
    const stamped = next.slice(prev.length).split('\n').filter(Boolean).map((raw, i) => { try { const at = JSON.parse(raw)?.at; return typeof at === 'string' ? { at, __line: start + i } : null; } catch { return null; } }).filter(Boolean);
    for (const l of stamped) {
      if (month && !l.at.startsWith(month)) fails.push(`project/log/${name}:${l.__line}: ${l.at} is not in ${month}`);
      if (l.at < prevAt) fails.push(`project/log/${name}:${l.__line}: ${l.at} is earlier than the line before it`);
      if (!Number.isNaN(committedAt) && Date.parse(l.at) > committedAt + 5 * 60000) fails.push(`project/log/${name}:${l.__line}: ${l.at} is after the commit time`);
      prevAt = l.at;
    }
  }
  return fails;
}

// --- the review rule for a PR: the owner's results and the files they answered on never change ---
// A result.json the PR adds or changes (project/questions/<qid>/, or a ticket's questions/<qid>/)
// hashes to result.sha256 on the owner's answer line for <qid>. A file a review question pins
// (page, data, result schema) that the PR changes either is absent at the head or still hashes to
// its question line, while that question is open or answered (a page sent back or withdrawn may be
// redrawn in place before it lands). Once a pinned file or a result is on main, as the merge base
// holds it, it never changes and is never deleted, whatever its question's status.
export function reviewRule(sha, { forge = false, repo: R = repo('home') } = {}) {
  // review questions are home's: another repo's PR carries no review result
  if (!commonDir || !projectInRepo || R.name !== 'home') return [];
  const base = mainRef() ? git(['merge-base', mainRef(), sha]) : null;
  if (!base) return []; // logRule says so
  const changed = (git(['diff', '--name-status', '--no-renames', base, sha]) ?? '').split('\n').filter(Boolean).map((l) => l.split('\t'));
  const touched = new Set(changed.map(([, f]) => f));
  const fails = [];
  const reviews = logObjects('question').filter((q) => q.kind === 'review' && q.review);
  const byId = new Map(reviews.map((q) => [q.id, q]));
  const how = `Copy it with \`review result <qid> --commit\` in the worktree of the PR that asked, never by hand`;
  for (const [st, f] of changed) {
    const qid = reviewResultPath(f);
    if (!qid) continue;
    if (st === 'D') { fails.push(`${f}: the owner's answer to ${qid} is on main; a landed review file is never deleted`); continue; }
    const q = byId.get(qid);
    const v = q ? questionView(q) : null;
    const buf = gitBlob(sha, f);
    const logHint = forge ? '; if the owner has answered since, land the log (log-sync, then merge --chore log) and run the check again' : '';
    const why = !v ? `${qid} is not a review question in the log${logHint}`
      : v.declined ? `${qid} was sent back, so it has no result`
      : v.status !== 'answered' || !v.result?.sha256 ? `${qid} is ${v.status}, with no owner result${logHint}`
      : buf === null || sha256(buf) !== v.result.sha256 ? `it hashes to ${buf === null ? 'nothing' : sha256(buf).slice(0, 12)}, and the owner's answer line names ${v.result.sha256.slice(0, 12)}`
      : null;
    if (why) fails.push(`${f} is not the owner's answer to ${qid}: ${why}. ${how.replace('<qid>', qid)}`);
  }
  // one message per pinned path, naming every question it breaks
  const broken = new Map();
  for (const q of reviews) {
    const v = questionView(q);
    const live = (v.status === 'open' || v.status === 'answered') && !v.declined;
    for (const [role, f] of [['page', q.review.page], ['data', q.review.data], ['result schema', q.review.result_schema]]) {
      if (!f?.path || !f.sha256 || !touched.has(f.path)) continue;
      const before = gitBlob(base, f.path);
      const after = gitBlob(sha, f.path);
      const landed = before !== null && sha256(before) === f.sha256;
      if (landed ? after !== null && sha256(after) === f.sha256 : !live || after === null || sha256(after) === f.sha256) continue;
      const k = `${f.path}\0${role}`;
      if (!broken.has(k)) broken.set(k, { path: f.path, role, landed, deleted: after === null, qs: [] });
      broken.get(k).qs.push(`${q.id} (${v.declined ? 'sent back' : v.status})`);
    }
  }
  for (const b of broken.values()) fails.push(`${b.path} is pinned as the ${b.role} of ${b.qs.join(', ')}${b.landed ? ', and is on main' : ''}; it ${b.deleted ? 'is never deleted' : 'never changes'}. Put a new ${b.role} at a new path and ask a new question`);
  return fails;
}

export const LOG_BRANCH = 'chore-log';

// Mirror run/log into project/log on branch chore-log, in its own worktree, and open or update the
// log-only PR. Run it every tick (it pushes); merge it daily with `merge --chore log`.
export function cmdLogSync() {
  supervisorOnly('log-sync');
  if (!commonDir || !projectInRepo) die('log-sync needs a git checkout with the project folder inside it');
  if (repoRoot !== mainRoot) die(`run log-sync from the main checkout (${mainRoot})`);
  const live = liveLogDir();
  // outside/ holds only an outside writer's files: what the log rule takes there (any other is left, named)
  const [outside, stray] = [true, false].map((ok) => outsideDirs()[0].filter((f) => !!writerOfFile(f) === ok));
  for (const f of stray) warn(`run/log/${f} not synced: outside/ holds only an outside writer's files`);
  const files = [...(fs.existsSync(live) ? fs.readdirSync(live).filter((f) => f.endsWith('.jsonl') && !isPlanFile(f)).sort() : []), ...outside];
  if (!files.length) return out('nothing in run/log to sync');
  const wt = choreWorktree('log', { reset: true });
  // An existing chore-log is extended, never rebuilt, so every push fast-forwards: forges that
  // refuse non-fast-forward pushes or branch deletion (branch rulesets, protected branches) accept
  // it, whether its PR is still open or was squash-merged and the branch kept. The extended branch
  // takes main in by a merge (still a fast-forward for the branch), so its PR is never behind and
  // carries only lines main doesn't have. A branch deleted on the forge leaves a stale
  // origin/chore-log, dropped here, and the sync starts from main. Only origin saying so drops it
  // (kit-884): a fetch that fails for any other reason (origin refused, a sibling's half-made
  // worktree entry past fetchPastHalfMade's wait) keeps it, and the sync goes on from it while
  // origin's chore-log is still that commit, or stops: started from main, its push would be refused.
  const main = loadSettings().main_branch;
  if (!flags['dry-run']) {
    const remote = `refs/remotes/origin/${LOG_BRANCH}`;
    const f = fetchPastHalfMade(['fetch', '--quiet', 'origin', `+refs/heads/${LOG_BRANCH}:${remote}`]);
    if (f.status !== 0) {
      const why = firstLine(f.err) || `exit ${f.status}`;
      // ls-remote matches a pattern against the end of a ref's name, so only the exact name counts
      const ls = gitRun(['ls-remote', '--exit-code', 'origin', `refs/heads/${LOG_BRANCH}`]);
      const theirs = ls.status === 0 ? ls.out.split('\n').map((l) => l.split('\t')).find(([, name]) => name === `refs/heads/${LOG_BRANCH}`)?.[0] ?? null : null;
      const kept = resolveCommit(remote);
      // origin answered without the branch (exit 2, or only a ref whose name ends in it): gone
      if (ls.status === 2 || (ls.status === 0 && !theirs)) git(['update-ref', '-d', remote]);
      else if (ls.status !== 0) die(`couldn't fetch ${LOG_BRANCH} from origin (${why}) or ask origin for it (${firstLine(ls.err) || `exit ${ls.status}`}): kept origin/${LOG_BRANCH} and synced nothing; run log-sync again`);
      else if (theirs !== kept) die(`couldn't fetch ${LOG_BRANCH} from origin (${why}), and origin's is at ${theirs.slice(0, 12)}, ${kept ? `not ${kept.slice(0, 12)}` : 'with no copy here'}: kept origin/${LOG_BRANCH} and synced nothing; run log-sync again`);
      else warn(`couldn't fetch ${LOG_BRANCH} from origin (${why}); origin's is still at ${kept.slice(0, 12)}, so this sync goes on from it`);
    }
  }
  // each checkout, merge and abort with -c core.useReplaceRefs=false (kit-778): a replace ref or core.useReplaceRefs any session can set would otherwise swap the tree checked out
  if (resolveCommit(`origin/${LOG_BRANCH}`)) {
    gitOrDie(['-c', 'core.useReplaceRefs=false', 'checkout', '--quiet', '-B', LOG_BRANCH, `origin/${LOG_BRANCH}`], wt);
    const base = resolveCommit(`origin/${main}`) ? `origin/${main}` : main;
    if (git(['-c', 'core.useReplaceRefs=false', 'merge', '--quiet', '--no-edit', '-m', `chore-log: merge ${main}`, base], wt) === null) {
      git(['-c', 'core.useReplaceRefs=false', 'merge', '--abort'], wt);
      gitOrDie(['-c', 'core.useReplaceRefs=false', 'checkout', '--quiet', '-B', LOG_BRANCH, base], wt);
      warn(`${LOG_BRANCH} could not take in ${main}; rebuilt from ${main}, so this push needs the forge to allow replacing ${LOG_BRANCH}`);
    }
  }
  const dest = path.join(wt, projectRel, 'log');
  fs.mkdirSync(dest, { recursive: true });
  let changed = 0;
  const notable = [];
  for (const f of files) {
    let liveText = withLock(path.join(live, f), () => fs.readFileSync(path.join(live, f), 'utf8'));
    liveText = liveText.slice(0, liveText.lastIndexOf('\n') + 1);
    const target = path.join(dest, f);
    const cur = readText(target) ?? '';
    if (cur === liveText || cur.startsWith(liveText)) continue;
    let next = liveText;
    if (!liveText.startsWith(cur)) {
      const have = new Set(cur.split('\n'));
      const extra = liveText.split('\n').filter((l) => l && !have.has(l));
      if (!extra.length) continue;
      warn(`run/log/${f} and main diverged; appending ${extra.length} live line(s) after main's`);
      next = cur + extra.map((l) => `${l}\n`).join('');
    }
    // A file with an invalid line stays behind (the fold already ignores the line; check-pr would
    // refuse the whole sync); the rest still land.
    const added = parseLines(next.slice(cur.length), f, { firstLine: cur.split('\n').filter(Boolean).length + 1 });
    if (added.errors.length) { warn(`run/log/${f} not synced: ${added.errors[0]}${added.errors.length > 1 ? ` (+${added.errors.length - 1} more; devteam.mjs log-check)` : ''}`); continue; }
    for (const l of added.lines) {
      if (l.op === 'set' && ['ticket', 'feature', 'goal', 'question'].includes(l.type) && l.by !== 'owner') notable.push(`${l.by} set ${l.type} ${l.id}: ${Object.keys(l).filter((k) => !ENVELOPE.includes(k) && !k.startsWith('__')).join(', ')}`);
      if (l.op === 'new' && ['ticket', 'feature'].includes(l.type)) notable.push(`${l.by} added ${l.type} ${l.id}`);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, next);
    changed++;
  }
  if (!changed) return out('project/log is up to date');
  if (flags['dry-run']) return out(`${changed} file(s) would be synced`);
  const stamp = nowIso();
  gitOrDie(['add', path.join(projectRel, 'log')], wt);
  gitOrDie(['commit', '--quiet', '-m', `chore-log: log through ${stamp}`], wt);
  gitOrDie(['push', '--quiet', 'origin', `${LOG_BRANCH}:${LOG_BRANCH}`], wt);
  const body = `Mirrors run/log into project/log. Append-only; \`devteam.mjs check-pr\` verifies every added line.${notable.length ? `\n\nChanges to plans, goals and questions by non-owners in this sync:\n${notable.slice(0, 40).map((n) => `- ${n}`).join('\n')}` : ''}`;
  const pr = openPr(wt, LOG_BRANCH, `chore-log: log through ${dateOnly(stamp)}`, body);
  out(`synced ${changed} file(s) to ${LOG_BRANCH}${pr ? `: ${pr}` : ''}`);
}

// Validate every line (live and durable) and list what the fold ignored.
// A second line for a question replaces it if backdated, and a question changed after the owner
// answered it has lost that answer (questionView): both are the log being rewritten.
// The rewritten question fails until the owner answers what it says now; the leftover line then
// warns (the log is append-only, so it can't be removed).
export function questionRewrites() {
  const errors = [];
  const warnings = [];
  for (const q of logObjects('question')) if (questionView(q).rewritten) errors.push(`${q.id}: the question changed after the owner answered it, so that answer no longer counts and it is open again`);
  // and the detail questions' lines (H3)
  errors.push(...detailLogProblems());
  for (const i of readLog().ignored) if (i.line.type === 'question' && i.why === 'duplicate id') warnings.push(`${i.line.id}: a second question line with this id (${i.line.__file}:${i.line.__line}); a question is asked once`);
  return { errors, warnings };
}
// Fill a finding's Disposition cell in a review record, keeping the row the header's width: the
// author's way to answer a finding without hand-editing the table (a hand-added cell makes a row a
// reviewer reads as malformed). Only a cell that holds no disposition yet can be filled, as
// fillInOnly allows, so a filled record still holds the verdicts after it. A row that isn't its
// header's width (an unescaped "|" in a cell splits it; a cell left out narrows it) is refused,
// nothing written: which cell is the Disposition can't be told, and filling by index wrote over
// another (kit-162's final-4b B4-1 lost its Fix). tableCells reads "\|" as no break.
export function cmdDispose() {
  const [id, file, fid, ...rest] = positional;
  const text = rest.join(' ').trim();
  if (!id || !file || !FINDING_ID.test(fid ?? '') || !text) die('usage: dispose <ticket> <record.md> <finding id, e.g. F1, R2 or F4-1> "fixed | wont-fix <reason> | wrong <reason>"');
  if (!disposed(text)) die(`"${text}" isn't a disposition: start it with fixed, wont-fix <reason> or wrong <reason>`);
  if (/[|\n]/.test(text)) die('a disposition is one line with no "|"');
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || !/^[a-z0-9][a-z0-9-]*\.md$/.test(file)) die('dispose <ticket> <record.md>: a ticket id and a record file name');
  const rel = path.join(projectRel, 'tickets', id, 'reviews', file);
  const abs = path.join(repoRoot, rel);
  const before = readText(abs);
  if (before === null) die(`no review record ${rel} in this checkout`);
  const lines = before.split('\n');
  let disp = -1, width = 0, done = false;
  for (let k = 0; k < lines.length; k++) {
    if (!lines[k].trim().startsWith('|')) continue;
    const cells = tableCells(lines[k]);
    const lower = cells.map((c) => c.toLowerCase());
    if (lower.includes('disposition')) { disp = lower.indexOf('disposition'); width = cells.length; continue; }
    if (cells[0] !== fid || disp < 0) continue;
    if (cells.length !== width) die(`${file} line ${k + 1}: finding ${fid}'s row has ${cells.length} cells where its table's header has ${width}, so dispose can't tell which is the Disposition: ${cells.length > width ? 'a "|" inside a cell (a code span too) splits it; escape each as "\\|" (or remove a stray cell)' : 'a cell is missing (an empty Disposition is a cell too, "| |"); add it'}, then dispose again`);
    const cur = cells[disp] ?? '';
    if (disposed(cur)) die(`${file} ${fid} already has a disposition ("${cur}"); a disposition given doesn't change`);
    const row = Array.from({ length: width }, (_, j) => (j === disp ? text : (cells[j] ?? '')));
    lines[k] = `| ${row.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`;
    done = true;
    break;
  }
  if (!done) die(`${file} has no finding ${fid} under a table with a Disposition column`);
  fs.writeFileSync(abs, lines.join('\n'));
  out(`${rel} ${fid}: ${text}`);
}
export function cmdLogCheck() {
  // a check writes nothing: not even the first sight of a planner's records (NO_STAMP, review 15 F)
  setNO_STAMP((true));
  const names = new Set();
  for (const d of [liveLogDir(), durableLogDir()]) if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (f.endsWith('.jsonl')) names.add(f);
  const outside = outsideLog();
  for (const f of outside.files) names.add(f);
  const fails = [];
  const newer = [];
  let n = 0;
  for (const f of [...names].sort()) {
    const r = parseLines(logFileText(f), f);
    fails.push(...r.errors);
    newer.push(...r.unknown);
    n += r.lines.length;
  }
  // what only the outside lines together show (outsideLog), on a line not failed above
  const failed = new Set(fails.map((e) => e.split(': ')[0]));
  fails.push(...outside.errors.filter((e) => !failed.has(e.split(': ')[0])));
  for (const u of newer) out(`a newer kit's line, or a mistyped name: upgrade, or check ${u}`);
  for (const i of readLog().ignored) out(`ignored: ${i.line.__file}:${i.line.__line} ${i.line.id}: ${i.why}`);
  // a line no writer may write, which readers leave out (planner-asks-1's scope), fails the check
  for (const i of readLog().ignored) if (i.refused) fails.push(`${i.line.__file}:${i.line.__line}: ${i.why}`);
  // planner-asks-1: an open planner question whose line gives a shorter window than the one in force
  // when the supervisor's kit first saw it (plannerWaitOf) is named, as a warning, never a failure
  // (review 14, final D F1): an honest planner writes the window its own worktree's settings.md gave
  // when it asked, which an older plan branch, or a setting raised while the supervisor was parked,
  // leaves shorter; a hand edit looks the same. Nothing rests on it: answer --defaulted waits the
  // whole window from first sight, whatever the line gives. Below the 15 minutes no kit writes,
  // integrity fails the line.
  const seenNow = plannerSeen();
  for (const q of logObjects('question')) {
    if (writerClass(q.created_by) !== 'planner' || threadQuestion(q).status !== 'open' || typeof q.deadline !== 'string') continue;
    const wait = plannerWaitOf(q.id, seenNow);
    if (Date.parse(q.deadline) - Date.parse(q.created_at) < wait - 60000) out(`warn: ${q.id}: a planner's question gives a deadline ${q.deadline}, a shorter window than the ${wait >= 3600000 ? plural(+(wait / 3600000).toFixed(1), 'hour') : plural(Math.round(wait / 60000), 'minute')} in force when the supervisor's kit first saw it (asked under an older or lower question_default_after_hours, or edited by hand); its default waits that window from first sight, whatever the line gives`);
  }
  // fix 16 (review final-g F2, G2): a planner's turn naming a question that doesn't exist at that point
  // in the log fails: no question line of that id at or before the turn's line, or one the supervisor's
  // kit first saw after it first saw the turn. (thread reply refuses such a naming; this is a planner's
  // hand-written line, whose naming would otherwise show the owner a question asked only later.)
  {
    const ls = readLog().lines;
    const qAt = new Map();
    // (fix 17, final I P3: and who asked it, by its first line's writer)
    const qBy = new Map();
    for (const l of ls) if (l.type === 'question' && (l.op ?? 'new') === 'new' && typeof l.id === 'string' && !(qAt.get(l.id) <= l.at)) { qAt.set(l.id, l.at); qBy.set(l.id, l.by); }
    for (const l of ls) {
      if (l.type !== 'turn' || (l.op ?? 'new') !== 'new' || writerClass(l.by) !== 'planner') continue;
      for (const id of namedQuestions(l)) {
        const at = qAt.get(id);
        const st = seenNow.t?.[l.id];
        const sq = seenNow.q?.[id]?.at;
        const why = at === undefined ? 'no question in the log' : qBy.get(id) !== l.by ? `a question ${qBy.get(id)} asked, not this planner (a planner names only its own questions)` : at > l.at ? `a question whose line (${at}) comes after this turn's` : typeof st === 'string' && typeof sq === 'string' && sq > st ? `a question the supervisor's kit first saw (${sq}) after it first saw this turn (${st})` : null;
        if (why) fails.push(`${l.__file}:${l.__line}: ${l.id}, a planner's turn, names ${id}, ${why}: a planner names only a question it has asked (thread reply --refs question:<q-id>)`);
      }
    }
  }
  // a goal line dated ahead of this machine's clock (a wrong clock or a hand edit): its date ages no
  // fleet move (the fold reads a move's age against the clock), and a --move is refused while it ends the
  // file that --move writes to (fleetFutureTail), rather than date its move after it
  for (const l of readLog().lines) if (l.type === 'goal' && Date.parse(l.at) - Date.now() > UPKEEP_MOVE_SKEW_MS) out(`warn: ${l.__file}:${l.__line} ${l.id} is dated ${l.at}, ahead of this machine's clock (a wrong clock or a hand edit): its date ages no fleet move, and a --move writing to ${l.__file} after it is refused${l.hold?.undoes ? `, as is any --move while it undoes ${l.hold.undoes} (lines written now sort before it)` : ''}`);
  const rw = questionRewrites();
  // an answered order question showed the owner its order: its context ends with the kit's list of change.order
  for (const q of logObjects('question')) { const v = questionView(q); const p = v.order && v.status === 'answered' ? orderContextProblem(v, readLog().byType.get('goal') ?? []) : null; if (p) fails.push(p); }
  for (const w of rw.warnings) out(`warn: ${w}`);
  fails.push(...rw.errors);
  // An applied default that approves nothing (defaultGap): applied before its deadline, or asked on
  // rung 1, however its lines were written. A call that stands on one fails; the default alone warns.
  const voidDefaults = new Map();
  for (const q of logObjects('question')) { const v = questionView(q); const why = v.status === 'defaulted' ? defaultGap(v) : null; if (why) voidDefaults.set(v.id, why); }
  const standing = new Set();
  for (const c of calls()) if (voidDefaults.has(c.approved_by)) { standing.add(c.approved_by); fails.push(`${c.id} stands on ${c.approved_by}'s default, which approves nothing: ${voidDefaults.get(c.approved_by)}`); }
  for (const [id, why] of voidDefaults) if (!standing.has(id)) out(`warn: ${id}'s default approves nothing: ${why}`);
  report(fails, `${n} log line(s)`);
}

export function cmdLog() {
  let objs = [...readLog().objects.values()];
  if (flagStr('type')) objs = objs.filter((o) => o.type === flagStr('type'));
  if (flagStr('by')) objs = objs.filter((o) => o.created_by === flagStr('by'));
  if (flagStr('id')) objs = objs.filter((o) => o.id === flagStr('id'));
  objs.sort(byTime);
  objs = objs.slice(-Number(flagStr('tail') ?? 50));
  // each record's stage in the loop, and an observation's provenance (computed: x-ooda)
  if (flags.json) return json(objs.map(withOoda));
  for (const o of objs) {
    const what = o.question ?? o.statement ?? o.title ?? o.what ?? o.detail ?? o.text ?? (o.type === 'phase' ? `${o.from ?? '-'} -> ${o.to}` : o.type === 'gate' ? `${o.gate} ${o.ok ? 'ok' : 'FAIL'} ${o.ms}ms` : '');
    out(`${o.created_at} ${o.id} [${o.type}${o.kind ? ` ${o.kind}` : ''}${o.status ? ` ${o.status}` : ''}] ${String(what).slice(0, 160)}`);
  }
}

export function report(fails, okMsg) {
  for (const f of fails) out(`fail: ${f}`);
  if (fails.length) process.exit(1);
  out(`ok: ${okMsg}`);
}
// ===== 4. facts from git =====

