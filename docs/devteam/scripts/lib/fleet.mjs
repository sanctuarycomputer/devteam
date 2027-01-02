/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AUTO_START } from './hub/operator.mjs';
import { AUTO_START_DEFAULT } from './hub/operator.mjs';
import { AUTO_START_FOR } from './hub/operator.mjs';
import { ENTRY } from './state.mjs';
import { HUB_PORT } from './dashboard/data.mjs';
import { ID_BLOCK_DEFAULT } from './sessions.mjs';
import { IF_GONE_LEFT } from './accounts.mjs';
import { KNOWLEDGE_IDS_MAX } from './log.mjs';
import { LINKS_LOCAL } from './state.mjs';
import { LINK_KINDS } from './links.mjs';
import { REPO_OWN_DEFAULTS } from './links.mjs';
import { RESPONDER_GIT } from './responder.mjs';
import { RUN_KNOWN } from './state.mjs';
import { SETTLED_MS } from './accounts.mjs';
import { TIDY_FILE } from './state.mjs';
import { TIDY_KEPT_FILE } from './state.mjs';
import { TMUX_TIMEOUT_MS } from './base.mjs';
import { UPKEEP_MOVE_SKEW_MS } from './log.mjs';
import { UPKEEP_MOVE_STALE_HOURS } from './log.mjs';
import { accountsState } from './hub/health-room.mjs';
import { ancestorOf } from './base.mjs';
import { appendLog } from './log-sync.mjs';
import { artifactsBlock } from './observe.mjs';
import { autoStartInputs } from './hub/health-room.mjs';
import { autoStartMode } from './hub/operator.mjs';
import { autoStartProblem } from './hub/operator.mjs';
import { autoStartRefusal } from './hub/operator.mjs';
import { autoStartState } from './hub/health-room.mjs';
import { batchedReads } from './base.mjs';
import { byTime } from './log-sync.mjs';
import { causeOf } from './holds.mjs';
import { cherryPlus } from './goals.mjs';
import { citing } from './questions.mjs';
import { claudePolicy } from './responder.mjs';
import { clientActiveOn } from './accounts.mjs';
import { commonDir } from './state.mjs';
import { coverageGap } from './reviews.mjs';
import { coverageGapInfo } from './reviews.mjs';
import { currentTicketId } from './log.mjs';
import { cwdGit } from './base.mjs';
import { cwdGitOrDie } from './base.mjs';
import { die } from './base.mjs';
import { dropLogCache } from './log-sync.mjs';
import { endSession } from './sessions.mjs';
import { ensureRecordsWorktree } from './sessions.mjs';
import { factsRepo } from './repos.mjs';
import { fetchLinkMain } from './log-sync.mjs';
import { firstLine } from './reviews.mjs';
import { flagNum } from './state.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { fleetFutureTail } from './holds.mjs';
import { fleetHoldMode } from './holds.mjs';
import { fleetHost } from './host.mjs';
import { fleetMode } from './holds.mjs';
import { fleetModeOf } from './holds.mjs';
import { fleetOpInForce } from './holds.mjs';
import { fold } from './log.mjs';
import { git } from './base.mjs';
import { gitOrDie } from './base.mjs';
import { gitRun } from './reviews.mjs';
import { gitTreeIds } from './base.mjs';
import { goalMode } from './holds.mjs';
import { goalMoveCounts } from './move-findings.mjs';
import { guardMachine } from './engine/guard.mjs';
import { guardedWrite } from './engine/guard.mjs';
import { here } from './state.mjs';
import { holdWords } from './holds.mjs';
import { holdableGoals } from './holds.mjs';
import { homePrList } from './goals.mjs';
import { hostCheck } from './host.mjs';
import { hostHolder } from './host.mjs';
import { hostNet } from './host.mjs';
import { idBlockFor } from './sessions.mjs';
import { idBlockText } from './sessions.mjs';
import { inFlightPlanTickets } from './sessions.mjs';
import { isActive } from './graph.mjs';
import { isHarnessRuntime } from './chore-idle.mjs';
import { isHeld } from './graph.mjs';
import { isPlanFile } from './log.mjs';
import { isUpkeep } from './holds.mjs';
import { json } from './base.mjs';
import { knowledgeBlock } from './observe.mjs';
import { knowledgeFor } from './observe.mjs';
import { landedElsewhere } from './graph.mjs';
import { landedSha } from './graph.mjs';
import { lastLaunches } from './accounts.mjs';
import { launchAccount } from './accounts.mjs';
import { linkLocation } from './links.mjs';
import { linksBlock } from './observe.mjs';
import { liveLogDir } from './log.mjs';
import { liveSessions } from './holds.mjs';
import { loadSettings } from './settings.mjs';
import { lockOrder } from './engine/guard.mjs';
import { logFileFor } from './log.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { mainLog } from './repos.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { markStartInFlight } from './hub/health-room.mjs';
import { memo } from './graph.mjs';
import { memoryFull } from './hub/operator.mjs';
import { mergeLogText } from './log-sync.mjs';
import { mergeShaFor } from './repos.mjs';
import { modeOf } from './holds.mjs';
import { moveChainStart } from './log.mjs';
import { moveStartsOf } from './log.mjs';
import { movingFleet } from './holds.mjs';
import { newFleetId } from './holds.mjs';
import { newer } from './box-pins.mjs';
import { nowIso } from './base.mjs';
import { nudgeSupervisor } from './sessions.mjs';
import { onLogFile } from './engine/guard.mjs';
import { otherAccountDialog } from './panes.mjs';
import { out } from './base.mjs';
import { outsideDirs } from './log.mjs';
import { ownEntry } from './canvas-command.mjs';
import { ownerWriter } from './log.mjs';
import { padNN } from './sessions.mjs';
import { paneBottom } from './accounts.mjs';
import { paneStoppedAtLimit } from './accounts.mjs';
import { parseSink } from './secrets.mjs';
import { pastHalfMade } from './check-ticket.mjs';
import { pinsHint } from './check-ticket.mjs';
import { planLanded } from './panes.mjs';
import { plannerLaunchGoals } from './holds.mjs';
import { planners } from './panes.mjs';
import { positional } from './state.mjs';
import { prTexts } from './goals.mjs';
import { previewsBlock } from './previews.mjs';
import { projectInRepo } from './state.mjs';
import { projectRel } from './state.mjs';
import { promptFor } from './sessions.mjs';
import { promptPointer } from './sessions.mjs';
import { questionView } from './log-sync.mjs';
import { questions } from './log-sync.mjs';
import { reReserved } from './lens.mjs';
import { readJson } from './base.mjs';
import { readLog } from './log-sync.mjs';
import { readText } from './base.mjs';
import { realOrSelf } from './state.mjs';
import { realPath } from './state.mjs';
import { recordsInHomeId } from './repos.mjs';
import { recordsParkProblems } from './holds.mjs';
import { recurringLock } from './chores.mjs';
import { redactUrl } from './links.mjs';
import { removeWorkerWorktree } from './sessions.mjs';
import { replacePaneProcess } from './accounts.mjs';
import { repo } from './repos.mjs';
import { repoOfTicket } from './repos.mjs';
import { repoOfTicketLink } from './repos.mjs';
import { repoReadable } from './repos.mjs';
import { repoRoot } from './state.mjs';
import { reserveIdBlock } from './sessions.mjs';
import { resolveCommit } from './log-sync.mjs';
import { resolvePane } from './sessions.mjs';
import { responderGit } from './responder.mjs';
import { rest } from './state.mjs';
import { restartCommands } from './holds.mjs';
import { restartTimes } from './accounts.mjs';
import { reviewResultRel } from './lens.mjs';
import { runDir } from './state.mjs';
import { runPath } from './state.mjs';
import { sayRefusal } from './engine/guard.mjs';
import { seedWorktree } from './check-ticket.mjs';
import { sendParkRulings } from './holds.mjs';
import { sessionBounds } from './hub/bounds.mjs';
import { sessionEndedAt } from './sessions.mjs';
import { sessionGoals } from './holds.mjs';
import { sessionMarkerPrefix } from './sessions.mjs';
import { sessionMode } from './holds.mjs';
import { sessionSuspended } from './accounts.mjs';
import { setMainRefCache } from './log.mjs';
import { sh } from './base.mjs';
import { sha256 } from './lens.mjs';
import { shq } from './scores.mjs';
import { slug } from './base.mjs';
import { spawnSync } from 'node:child_process';
import { spendItems } from './spend.mjs';
import { stopPreviewsOf } from './previews.mjs';
import { stopResponder } from './responder.mjs';
import { stoppedLaunch } from './graph.mjs';
import { supervisorOnly } from './log.mjs';
import { supervisorRecovery } from './accounts.mjs';
import { supervisorSessionId } from './accounts.mjs';
import { sweepDeadTempWorktrees } from './pr-checks.mjs';
import { syncFile } from './engine/guard.mjs';
import { ticketMode } from './holds.mjs';
import { tickets } from './graph.mjs';
import { tmux } from './sessions.mjs';
import { tmuxServerEnv } from './sessions.mjs';
import { tmuxSession } from './base.mjs';
import { tmuxWindowList } from './sessions.mjs';
import { trustWorktree } from './responder.mjs';
import { typeNow } from './sessions.mjs';
import { underGuard } from './engine/guard.mjs';
import { upkeepGoal } from './log-sync.mjs';
import { upkeepOrVirtual } from './holds.mjs';
import { warn } from './base.mjs';
import { withLock } from './log.mjs';
import { withScratch } from './secrets.mjs';
import { within } from './recover.mjs';
import { workLines } from './chore-idle.mjs';
import { workerCompactWindow } from './hub/operator.mjs';
import { workerCompactWindowProblem } from './hub/operator.mjs';
import { workerState } from './graph.mjs';
import { worktreeRepo } from './pr-checks.mjs';
import { writeHold } from './holds.mjs';
import { writeJson } from './base.mjs';
import { writerClass } from './log.mjs';
import { writerOfFile } from './log.mjs';
/* imports end */
export const TIDY_EVERY_MS = 30 * 60000;
export const REVIEW_TIDY_MS = 60 * 60000;
export const tidyQuietMs = () => { const v = Number(process.env.DEVTEAM_WORKTREE_QUIET_MS); return Number.isFinite(v) && v >= 0 ? v : 15 * 60000; };
// Every directory a tmux pane started in or is in now, and every process's working directory, all
// resolved; null when it can't be said (tmux or the process table didn't answer), and then nothing goes.
export function busyDirs({ processes = true } = {}) {
  const dirs = new Set();
  // a process still in a folder since removed reads as "<path> (deleted)": it is in that path still
  const add = (p) => { p = p?.replace(/ \(deleted\)$/, ''); if (p && p.startsWith('/')) { dirs.add(p); dirs.add(realPath(p)); } };
  const t = spawnSync('tmux', ['list-panes', '-a', '-F', '#{pane_start_path}\t#{pane_current_path}'], { encoding: 'utf8', timeout: TMUX_TIMEOUT_MS, stdio: ['ignore', 'pipe', 'pipe'] });
  if (t.error?.code !== 'ENOENT') {
    if (t.status === 0) for (const l of t.stdout.split('\n')) l.split('\t').forEach(add);
    else if (!/no server running|no sessions|error connecting|no such file/i.test(t.stderr ?? '')) return null;
  }
  if (!processes) return dirs;
  if (process.platform === 'linux' && fs.existsSync('/proc/self/cwd')) {
    for (const pid of fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d))) { try { add(fs.readlinkSync(`/proc/${pid}/cwd`)); } catch {} }
  } else {
    const l = spawnSync('lsof', ['-w', '-n', '-P', '-d', 'cwd', '-Fn'], { encoding: 'utf8', timeout: 30000, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    const rows = (l.stdout ?? '').split('\n').filter((x) => x.startsWith('n/'));
    if (l.error || !rows.length) return null;
    rows.forEach((x) => add(x.slice(1)));
  }
  return dirs;
}
// git's list of a repo's worktrees, each { path (resolved), head, branch, detached, locked }.
export function worktreeRecords(R) {
  const recs = [];
  for (const block of (R.git(['worktree', 'list', '--porcelain'], R.root) ?? '').split('\n\n')) {
    const lines = block.split('\n');
    const at = lines.find((l) => l.startsWith('worktree '))?.slice(9);
    if (!at) continue;
    const field = (k) => lines.find((l) => l === k || l.startsWith(`${k} `));
    recs.push({ path: realPath(at), head: field('HEAD')?.slice(5) ?? null, branch: field('branch')?.slice(7) ?? null, detached: !!field('detached'), locked: !!field('locked') });
  }
  return recs;
}
// Claude Code keeps each session's scratch (its scratchpad, background tasks' output) outside the
// checkout, at <tmp>/claude-<uid>/<the session's folder, each character not a letter or digit as ->/,
// tmp being os.tmpdir() as it is for Claude Code. Removing a worktree left that folder behind, and
// clones and builds made there filled the disk until a fleet stopped. Only for Claude Code (another
// harness keeps its own), and only that one folder directly under claude-<uid>: never anything else.
export const CLAUDE_KEY_MAX = 200; // past this Claude Code shortens the name and adds a hash, so it can't be matched
export const claudeHarness = () => { const s = loadSettings(); return [s.agent_command, s.resume_command].some((c) => /^claude(\s|$)/.test(c ?? '')); };
export const claudeScratchRoot = () => (typeof process.getuid === 'function' ? path.join(os.tmpdir(), `claude-${process.getuid()}`) : null);
export const claudeScratchKey = (dir) => { const k = dir.replace(/[^a-zA-Z0-9]/g, '-'); return k.length <= CLAUDE_KEY_MAX ? k : null; };
// The worktree .worktrees/<name> as a session's folder may have named it: home's path as written and resolved.
export const worktreeSessionPaths = (name) => [...new Set([mainRoot, realPath(mainRoot)].map((r) => path.join(r, '.worktrees', name)))];
// Is any busy folder (busyDirs) one of these paths or inside one? Not knowing (null) is yes.
export const busyIn = (busy, paths) => !busy || paths.some((p) => [...busy].some((d) => within(p, d)));
// The scratch folder named exactly k under claude-<uid>, when it is a real folder there (no link), else null.
export function claudeScratchDir(k) {
  const root = claudeScratchRoot();
  if (!root || !k || !/^-[A-Za-z0-9-]+$/.test(k)) return null;
  const rs = fs.lstatSync(root, { throwIfNoEntry: false });
  if (!rs?.isDirectory() || rs.isSymbolicLink()) return null;
  const dir = path.join(root, k);
  const st = fs.lstatSync(dir, { throwIfNoEntry: false });
  return st?.isDirectory() && !st.isSymbolicLink() && path.dirname(dir) === root ? dir : null;
}
// After .worktrees/<name> is removed: its sessions' scratch goes too, unless a pane or process is
// still in that path (busy: busyDirs() as the caller read it, else read now). The folders removed.
export function dropSessionScratch(name, busy) {
  if (!claudeHarness()) return [];
  const paths = worktreeSessionPaths(name);
  if (paths.some((p) => fs.existsSync(p))) return [];
  const dirs = [...new Set(paths.map((p) => claudeScratchDir(claudeScratchKey(p))).filter(Boolean))];
  if (!dirs.length || busyIn(busy === undefined ? busyDirs() : busy, paths)) return [];
  const gone = [];
  for (const d of dirs) { try { fs.rmSync(d, { recursive: true, force: true }); gone.push(d); } catch {} }
  return gone;
}
// prune-scratch [--dry-run]: supervisor; the backlog from before worktree removals took their scratch
// with them. Each scratch folder of a session in a worktree of home's .worktrees/ (or a folder inside
// one) whose worktree is gone, and that no pane or process is in, is removed; --dry-run lists them.
// A worktree there now keeps every folder its name could start (kit-100 keeps kit-100-sub, not kit-1000).
export function cmdPruneScratch() {
  supervisorOnly('prune-scratch');
  const dry = !!flags['dry-run'];
  if (!claudeHarness()) return out('prune-scratch: the agent harness is not Claude Code, whose scratch this is; nothing to do');
  const root = claudeScratchRoot(), dt = path.join(os.tmpdir(), 'dt');
  const real = (d) => { try { return !!fs.lstatSync(d, { throwIfNoEntry: false })?.isDirectory(); } catch { return false; } }; // not a link to one
  const ls = (d) => { try { return fs.readdirSync(d); } catch (e) { warn(`couldn't read ${d}: ${e.code ?? e.message}`); return []; } }; // another user's, or moved away meanwhile
  // the shared one, and the one in the temp folder of each session started here: its name is known only from
  // the prompt file every start leaves (session-bounds@1 §8)
  let prompts = [];
  try { prompts = fs.readdirSync(path.join(mainRoot, 'docs', 'devteam', 'run', 'prompts')).filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4)); } catch {}
  const own = new Set(prompts.flatMap((n) => [sessionBounds.id('worker', realPath(mainRoot), n), ...(n.startsWith('plan-') ? [sessionBounds.id('planner', realPath(mainRoot), n.slice(5))] : [])]));
  const roots = !root ? [] : [root, ...(real(dt) ? ls(dt).filter((h) => own.has(h) && real(path.join(dt, h))).sort().map((h) => path.join(dt, h, path.basename(root))) : [])].filter(real);
  if (!roots.length) return out(`no Claude Code scratch at ${root ?? 'claude-<uid> (no uid here)'}`);
  const prefixes = [...new Set([mainRoot, realPath(mainRoot)].map((r) => `${claudeScratchKey(path.join(r, '.worktrees'))}-`))];
  let names = [];
  try { names = fs.readdirSync(path.join(mainRoot, '.worktrees')); } catch {}
  const live = names.flatMap(worktreeSessionPaths).map(claudeScratchKey).filter(Boolean);
  const busy = busyDirs();
  if (!busy) return out("prune-scratch: tmux or the process table didn't answer, so nothing was removed; run it again");
  // a process in that path, or in a folder inside it (the main checkout's own keeps nothing)
  const busyKeys = [...busy].map(claudeScratchKey).filter(Boolean);
  const dead = roots.flatMap((r) => ls(r).sort().filter((k) => k.length <= CLAUDE_KEY_MAX && prefixes.some((p) => k.startsWith(p) && k.length > p.length)
    && !live.some((l) => k === l || k.startsWith(`${l}-`)) && !busyKeys.some((b) => b === k || b.startsWith(`${k}-`)) && /^-[A-Za-z0-9-]+$/.test(k) && real(path.join(r, k))).map((k) => path.join(r, k)));
  if (!dead.length) return out(`no scratch of removed worktrees under ${root}`);
  const gone = [];
  for (const d of dead) {
    if (dry) { out(`would remove ${d}`); continue; }
    try { fs.rmSync(d, { recursive: true, force: true }); gone.push(d); out(`removed ${d}`); } catch (e) { warn(`couldn't remove ${d}: ${e.code ?? e.message}`); }
  }
  out(dry ? `--dry-run: ${dead.length} scratch folder(s) of removed worktrees, nothing removed` : `removed ${gone.length} scratch folder(s) of removed worktrees`);
}
// Was this exact commit merged (merge's act names the sha it verified and landed)?
export const mergedAtSha = (branch, sha) => logObjects('act').some((a) => String(a.what ?? '').startsWith(`merged ${branch} at ${sha}`));
// A ticket's work landed on main (landedSha: merged, or done elsewhere) whose worker never logged
// phase done: its session ended without the closing line, so the done rule alone kept its worktree
// for ever (one fleet held a dozen, ~26 GB). It counts as finished too, the same safety checks
// applying, unless the ticket is superseded, held, or under a goal or fleet not running, its worker's
// last phase is parked or a wait (blocked, awaiting-word: a follow-up it waits on), or its session is
// suspended. The tidy then asks more of it than of a done one (tidyFinishedWorktrees): no window of
// its ticket's, quiet for hours (UNCLOSED_QUIET_MS), and no ignored file setup didn't make. The
// reason, or null.
export const TIDY_UNCLOSED = 'its worker never logged phase done';
export const unclosedQuietMs = () => { const v = Number(process.env.DEVTEAM_WORKTREE_UNCLOSED_MS); return Number.isFinite(v) && v >= 0 ? v : 6 * 3600000; };
export const TIDY_KEPT_SHOWN = 5;
export function landedUnclosed(id) {
  const t = tickets().get(id);
  const sha = t && landedSha(id);
  // a suspended session still holds it: the merge line wakes it to log phase done in it
  if (!sha || !isActive(t) || isHeld(t) || ticketMode(t) !== 'run' || sessionSuspended(id)) return null;
  const last = lastPhaseOf(id)?.to;
  if (['done', 'parked', 'blocked', 'awaiting-word'].includes(last)) return null;
  return `ticket ${id} is landed (${String(sha).slice(0, 12)}) and ${TIDY_UNCLOSED}`;
}
// Why this worktree's work is finished, or null while it isn't (or isn't a kind the tidy knows).
export function tidyFinished(name, rec, R, gitdir) {
  const main = R.mainRef();
  const inMain = (sha) => !!main && ancestorOf(sha, main, R.root) === true;
  if (tickets().has(name)) {
    if (rec.detached || rec.branch !== `refs/heads/ticket/${name}` || factsRepo(name)?.name !== R.name) return null;
    return mergeShaFor(name) && lastPhaseOf(name)?.to === 'done' ? `ticket ${name} is merged and its worker logged phase done` : landedUnclosed(name);
  }
  if (name.startsWith('records-') && tickets().has(name.slice('records-'.length))) {
    const tid = name.slice('records-'.length);
    if (R.name !== 'home' || rec.detached || rec.branch !== `refs/heads/ticket/${tid}` || !recordsInHomeId(tid)) return null;
    return mergeShaFor(tid) && lastPhaseOf(tid)?.to === 'done' ? `ticket ${tid} is merged and its worker logged phase done` : landedUnclosed(tid);
  }
  if (name.startsWith('chore-')) {
    if (R.name !== 'home' || rec.detached || rec.branch !== `refs/heads/${name}`) return null;
    // not one just started (or reset) at main's tip, with nothing of its own yet: the supervisor may be about to write in it
    if (mainLog().some((c) => c.sha === rec.head)) return null;
    return inMain(rec.head) ? `${name} is merged into main` : mergedAtSha(name, rec.head) ? `${name} was merged at its head` : null;
  }
  if (name.startsWith('plan-')) {
    const feature = name.slice('plan-'.length);
    if (R.name !== 'home' || rec.detached || rec.branch !== `refs/heads/plan/${feature}`) return null;
    // landed as planners() reads it (planLanded): merged in, merged at its head by a merge act, or its
    // plan file on main holding every line the branch's does (squash or rebase); not a fresh
    // planner's branch, which sits on main's own first-parent line with no plan file there yet
    const merged = inMain(rec.head);
    if (!planLanded(feature, rec.head, { main, inMain: merged })) return null;
    if (merged && !mainLog().some((c) => c.sha === rec.head)) return `plan/${feature} is merged into main`;
    return mergedAtSha(`plan/${feature}`, rec.head) ? `plan/${feature} was merged at its head` : `the plan for ${feature} landed on main`;
  }
  if (name.startsWith('review-') && rec.detached) {
    const short = /^review-(.+?-\d+)-[0-9a-f]{8}(-|$)/.exec(name)?.[1] ?? /^review-(.+)-[0-9a-f]{12}$/.exec(name)?.[1];
    const ids = short ? [...tickets().keys()].filter((id) => id === short || id.startsWith(`${short}-`)) : [];
    if (ids.length === 1 && mergeShaFor(ids[0])) return `its ticket ${ids[0]} is merged`;
    // made when git wrote its admin folder's commondir, which nothing rewrites
    const made = fs.statSync(path.join(gitdir, 'commondir'), { throwIfNoEntry: false })?.mtimeMs;
    return made && Date.now() - made > REVIEW_TIDY_MS ? 'a final review\'s checkout over an hour old' : null;
  }
  return null;
}
// Is this ignored path (relative to the worktree, as git status names it) one the worktree's own
// setup makes again: an installed node_modules anywhere, a worktree_copy folder, a worktree_files
// copy still byte-identical to the main checkout's, or a harness's runtime file? Anything else ignored
// (a .env edited, a local database, evidence a check wrote) could be lost with the worktree.
export function setupMade(rel, wt, R) {
  const p = rel.replace(/^"|"$/g, '').replace(/\/$/, '');
  if (p.split('/').includes('node_modules') || isHarnessRuntime(p) || isHarnessRuntime(`${p}/`)) return true;
  const s = R.settings ?? {};
  const norm = (x) => (typeof x === 'string' ? path.normalize(x).split(path.sep).join('/').replace(/\/$/, '') : null);
  if ((Array.isArray(s.worktree_copy) ? s.worktree_copy : []).some((e) => { const c = norm(e?.path); return !!c && (p === c || p.startsWith(`${c}/`)); })) return true;
  if ((s.worktree_files ?? []).map(norm).includes(p)) {
    try { return fs.readFileSync(path.join(wt, p)).equals(fs.readFileSync(path.join(R.root, p))); } catch { return false; }
  }
  return false;
}
// The kept line, said when what it names (or why) changed since the tick last said it.
export function sayTidyKept(kept) {
  const key = kept.map((k) => `${k.id}\t${k.reason}`).sort();
  let was = null;
  try { was = readJson(TIDY_KEPT_FILE).kept; } catch {}
  if (Array.isArray(was) && was.length === key.length && was.every((k, i) => k === key[i])) return;
  try { writeJson(TIDY_KEPT_FILE, { at: nowIso(), kept: key }); } catch {}
  if (!kept.length) return;
  const shown = kept.slice(0, TIDY_KEPT_SHOWN).map((k) => `${k.id} (${k.reason})`);
  const more = kept.length - shown.length;
  // per reason: ignored files are moved or deleted, never committed (a .env, a local database)
  const ignored = kept.some((k) => k.reason.startsWith('ignored files'));
  const work = kept.some((k) => !k.retry && !k.reason.startsWith('ignored files'));
  const advice = [
    ...(work ? ['for uncommitted or unpushed work, commit and push, or deliberately discard'] : []),
    ...(ignored ? ['for ignored files, move or delete the ignored files named (never commit them)'] : []),
  ];
  const said = advice.length ? `${advice.join('; ')}; then a later tidy removes it${kept.some((k) => k.retry) ? ' (where git refused, a later tidy tries again)' : ''}` : 'a later tidy tries again';
  out(`kept ${kept.length} landed worktree(s) whose worker never logged phase done: ${shown.join(', ')}${more ? `, +${more}` : ''}; ${said}`);
}
export function tidyFinishedWorktrees() {
  if (!commonDir || !fs.existsSync(path.join(mainRoot, '.worktrees'))) return [];
  // at most once every 30 minutes, and one tidy at a time: the next is due from when this one began
  const due = withLock(TIDY_FILE, () => {
    let last = NaN;
    try { last = Date.parse(readJson(TIDY_FILE).at); } catch {}
    if (Number.isFinite(last) && last <= Date.now() && Date.now() - last < TIDY_EVERY_MS) return false;
    writeJson(TIDY_FILE, { at: nowIso() });
    return true;
  });
  if (!due) return [];
  sweepDeadTempWorktrees(repo('home'));
  const root = realPath(path.join(mainRoot, '.worktrees'));
  // asked once, and only when some worktree is otherwise finished; not knowing keeps every one
  let busy;
  const within = (dirs, wt) => !dirs || [...dirs].some((d) => d === wt || d.startsWith(`${wt}${path.sep}`));
  const inUse = (wt) => { if (busy === undefined) busy = busyDirs(); return within(busy, wt); };
  // null (tmux did not answer) keeps the worktree: an unread window list is not an empty one
  const windowNames = () => { const l = tmuxWindowList(tmuxSession()); return l === null ? null : new Set(l); };
  const launches = lastLaunches();
  const records = new Map();
  const removed = [];
  // a landed ticket's worktree whose worker never closed (landedUnclosed) that a safety check keeps
  // (something in it could be lost): named, so what holds its disk is said rather than waited out. A
  // live session (a window, pane or process in it) or one just at work keeps it unnamed: it is in use.
  const kept = [];
  for (const name of fs.readdirSync(root).sort()) {
    if (name.startsWith('tmp-')) continue; // the temp sweep's
    const wt = path.join(root, name);
    const st = fs.lstatSync(wt, { throwIfNoEntry: false });
    if (!st?.isDirectory() || st.isSymbolicLink()) continue;
    const R = worktreeRepo(wt);
    if (!R || [realPath(R.root), realPath(mainRoot)].includes(wt)) continue;
    if (!records.has(R.name)) records.set(R.name, worktreeRecords(R));
    const rec = records.get(R.name).find((r) => r.path === wt);
    if (!rec || rec.locked || !rec.head || realPath(path.dirname(rec.path)) !== root) continue;
    const gitdir = R.git(['rev-parse', '--path-format=absolute', '--git-dir'], wt);
    if (!gitdir || realPath(gitdir) === realPath(R.commonDir)) continue;
    const why = tidyFinished(name, rec, R, gitdir);
    if (!why) continue;
    const unclosed = why.endsWith(TIDY_UNCLOSED);
    // the session it belongs to: a records- worktree's is its ticket's (its launch, prompt and window)
    const sid = name.startsWith('records-') && tickets().has(name.slice('records-'.length)) ? name.slice('records-'.length) : name;
    // named by its ticket, never its worktree's name
    const keep = (reason, retry = false) => { if (unclosed) kept.push({ id: sid, reason: sid === name ? reason : `${reason}, in its records worktree`, retry }); };
    if (inUse(wt)) continue;
    // A worker that never closed may still be live: its ticket's window open (or a window list not
    // read), or its ticket's own worktree in use (a records- worktree's worker). In use: kept, unnamed.
    if (unclosed) {
      const wins = windowNames();
      if (!wins || wins.has(sid) || wins.has(name) || inUse(path.join(root, sid))) continue;
    }
    // a session being launched or just at work: its prompt written, its launch logged, a commit or a checkout
    const stamps = [wt, path.join(gitdir, 'HEAD'), path.join(gitdir, 'logs', 'HEAD'), ...new Set([name, sid].map((n) => path.join(runDir, 'prompts', `${n}.txt`)))].map((f) => fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0);
    const lastStamp = Math.max(...stamps, launches.get(name)?.at ?? 0, launches.get(sid)?.at ?? 0);
    if (lastStamp > Date.now() - tidyQuietMs()) continue;
    // and one that never closed, for hours: a restart's relaunch (sessionsToRelaunch) of a gone
    // window gets to log done and its spend first; its worker's last line and its end count too
    if (unclosed) {
      const seen = Date.parse(workerState(sid)?.last_seen ?? '');
      const ended = sessionEndedAt(sid);
      if (Math.max(lastStamp, Number.isFinite(seen) ? seen : 0, Number.isFinite(ended) ? ended : 0) > Date.now() - unclosedQuietMs()) continue;
    }
    // a harness's own worktrees inside it (gitignored) would go with it
    try { if (fs.readdirSync(path.join(wt, '.claude', 'worktrees')).length) { keep('a harness worktree inside it'); continue; } } catch {}
    // every untracked file whatever the config says, and no file git was told to stop looking at
    const status = R.git(['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all', '--ignore-submodules=none'], wt);
    if (status === null || status !== '') { if (status) keep('uncommitted changes'); continue; }
    const flagged = R.git(['ls-files', '-v'], wt);
    if (flagged === null || flagged.split('\n').some((l) => /^([a-z]|S) /.test(l))) { if (flagged) keep('a file git was told to stop looking at'); continue; }
    // one that never closed: no ignored file its setup didn't make (a .env, a local database, evidence)
    if (unclosed) {
      const ignored = R.git(['--no-optional-locks', 'status', '--porcelain', '--ignored=matching', '--untracked-files=all', '--ignore-submodules=none'], wt);
      if (ignored === null) continue;
      const lost = ignored.split('\n').filter((l) => l.startsWith('!! ')).map((l) => l.slice(3)).filter((rel) => !setupMade(rel, wt, R));
      if (lost.length) { keep(`ignored files: ${lost.slice(0, 3).join(', ')}${lost.length > 3 ? `, +${lost.length - 3}` : ''}`); continue; }
    }
    const branch = rec.branch?.replace(/^refs\/heads\//, '');
    const pushed = R.git(['for-each-ref', '--contains', rec.head, '--count=1', '--format=%(refname)', 'refs/remotes/origin/', `refs/heads/${R.settings.main_branch}`], R.root);
    if (!pushed && !(branch && mergedAtSha(branch, rec.head))) { keep('commits on neither origin nor main'); continue; }
    // Under the session's launch lock, so a launch can't come in between the last look and the
    // removal: a rename out of its name there (quick, well inside the lock's 10 s), the slow delete
    // after. A tidy that dies in between leaves a tmp-…-<pid>, which the temp sweep takes.
    const away = path.join(root, `tmp-tidy-${name}-${process.pid}`);
    // A records- worktree's session is its ticket's: that launch lock (the one a relaunch, a resume
    // or accounts-tick takes) is held too, the two taken in the order of their names (log-engine@1, §3).
    const [first, second] = lockOrder([sid, name].map((s) => path.join(runDir, `launch-${s}`)));
    const move = () => withLock(second ?? first, () => {
      // tmux again, as it is now (a process scan is the slow part, so that one is the tick's)
      const wins = windowNames();
      if ([...new Set([name, unclosed ? sid : name])].some((n) => wins?.has(n) !== false) || within(busyDirs({ processes: false }), wt)) return false;
      return R.git(['worktree', 'move', wt, away], R.root) !== null;
    });
    const moved = second ? withLock(first, move) : move();
    if (!moved) continue;
    // without --force: git refuses a worktree with anything uncommitted or untracked in it; it goes back then
    if (R.git(['worktree', 'remove', away], R.root) === null) {
      if (!fs.existsSync(wt)) R.git(['worktree', 'move', away, wt], R.root);
      keep('git refused to remove it', true);
      continue;
    }
    if (tickets().has(name) || name.startsWith('plan-')) stopPreviewsOf(name, { keepRecords: false });
    // nothing is in it (busy, read above), so its sessions' scratch goes with it
    dropSessionScratch(name, busy);
    appendLog({ type: 'act', class: 'worker-slots', what: `removed worktree .worktrees/${name}${R.name === 'home' ? '' : ` (a worktree of ${R.name})`}: ${why}`, refs: [tickets().has(name) ? name : branch ?? name], reversible: true }, 'supervisor');
    removed.push(name);
  }
  if (removed.length) out(`tidied ${removed.length} finished worktree(s): ${removed.join(', ')}`);
  sayTidyKept(kept);
  return removed;
}
export function makeSession(role) {
  supervisorOnly(role);
  // accounts-tick's relaunch of a session stopped at a limit: the pane's process is replaced here,
  // after every refusal and after seedWorktree, so a refusal or a failing setup leaves it running.
  const replaceAgent = !!flags['replace-agent'] && !!flags.resume;
  // accounts-tick's relaunch of a session whose window is gone: refused if the window is there after
  // all, so it can never type into a live agent. Decided under the launch lock below.
  const ifGone = !!flags['if-gone'] && !!flags.resume;
  if (flags['if-gone'] && !flags.resume) die('--if-gone goes with --resume');
  // accounts-tick's fresh start of a session it can't resume (kit-1486): at Claude Code's
  // other-account dialog, or begun under another account; its why in DEVTEAM_FRESH_WHY
  const freshStart = !!flags.fresh;
  if (freshStart && !replaceAgent && !ifGone) die('--fresh goes with --replace-agent or --if-gone');
  const freshAtDialog = freshStart && process.env.DEVTEAM_FRESH_WHY === 'dialog';
  // read once and taken out of this process's env: a tmux server this launch starts (a dead
  // machine's relaunch) would keep them for every window, and each later launch would record them
  const accountNow = process.env.DEVTEAM_ACCOUNT_NOW || null;
  delete process.env.DEVTEAM_ACCOUNT_NOW;
  delete process.env.DEVTEAM_FRESH_WHY;
  const id = positional[0] ?? die(`usage: ${role} <${role === 'worker' ? 'ticket-id' : 'feature'}> [--resume] [--force]`);
  if (repoRoot !== mainRoot) die(`run this from the main checkout (${mainRoot})`);
  if (role === 'worker' && !tickets().has(id)) die(`no ticket ${id} (devteam.mjs ticket show ${id})`);
  // --end: the session ends here, its worktree kept (endSession); --remove ends it too
  if (flags.end !== undefined) {
    if (flags.remove) die('--end and --remove don\'t go together (--remove ends the session too)');
    if (flags.resume) die('--end and --resume don\'t go together');
    if (flags.reason !== undefined && !flagStr('reason')?.split('\n')[0].trim()) die('--reason needs words');
    endSession(role, id, flagStr('reason'), { guard: true });
    return;
  }
  if (role === 'worker' && flags.remove) return removeWorkerWorktree(id);
  if (role === 'worker' && landedElsewhere(id)) die(`${id} is closed as done elsewhere, at ${landedElsewhere(id).commit.slice(0, 12)} (${landedElsewhere(id).why}): nobody would see its worker; if work is left, reopen it first: ticket set ${id} --json '{"done_elsewhere": null}'`);
  // --for auto-start: the kit's own start (auto-start-tick), with --why in its act. Only a new
  // worker, and only while every auto-start rule holds as read now (autoStartRefusal, the supervisor's
  // quiet time and the rate), so a start the tick decided a while ago is never one the fleet has since ruled out.
  const autoWhy = flags.for !== undefined ? flagStr('why')?.split('\n')[0].trim().slice(0, 300) : null;
  // the act's for (not a class: kept off the act's own line)
  const autoFor = autoWhy ? AUTO_START_FOR : undefined;
  // in flight from here (removed as this process exits, a refusal's included), so a start the tick
  // reads at the same moment sees this one: the supervisor's or the kit's
  markStartInFlight(role, id, role === 'worker' ? id : `plan-${id}`, autoWhy ? AUTO_START_FOR : 'supervisor');
  if (flags.for !== undefined) {
    if (flagStr('for') !== 'auto-start') die('--for takes auto-start: the kit\'s own start of a ready ticket (auto-start-tick)');
    if (role !== 'worker' || flags.resume || flags.force) die('--for auto-start starts a new worker: no --resume or --force, and no planner');
    if (!autoWhy) die('--for auto-start needs --why "<why it starts now>"');
    const input = autoStartInputs();
    const no = autoStartRefusal(id, input)
      ?? (Number.isFinite(input.supervisorAt) && input.now - input.supervisorAt < AUTO_START.quiet_ms ? 'the supervisor started, ended, held or released something in the last few minutes' : null)
      ?? (input.startsAt.filter((t) => input.now - t < 3600000).length >= AUTO_START.per_hour ? `${AUTO_START.per_hour} auto-starts in the last hour already` : null)
      ?? (input.startsAt.some((t) => input.now - t >= 0 && input.now - t < AUTO_START.spacing_ms) ? 'another auto-start this minute' : null);
    if (no) die(`auto-start: ${no}; nothing was started`);
  }
  // A repo with files no line owns starts no new ticket; a ticket already started carries on.
  // A launch stopped before it ran (stoppedLaunch) never ran: starting it again is a new start.
  const ranBefore = role === 'worker' && !!lastPhaseOf(id) && !stoppedLaunch(id);
  if (role === 'worker' && !ranBefore) {
    const R = repoOfTicket(tickets().get(id)); // an act: fails fast on a missing or wrong checkout
    if (coverageGap(R.name, R)) die(`${R.name}'s main has coverage gaps (${coverageGapInfo(R.name, R).words}): no new ticket starts there until a chore PR fixes the lines (devteam.mjs components check${R.name === 'home' ? '' : ` --repo ${R.name}`})`);
  }
  // Every session serves a goal, and the goal's hold says whether it may start (planning.md §1):
  // drain lets a session that already ran carry on but starts nothing new; park and let-go start
  // nothing. --force does anyway, and its act says so. A planner names its goal until its feature
  // line or a question does.
  const goalOpt = flagStr('goal');
  if (goalOpt && (role !== 'planner' || logGet(goalOpt)?.type !== 'goal')) die(role === 'planner' ? `--goal ${goalOpt}: no such goal` : '--goal is for a planner');
  let goalIds = [];
  if (role === 'planner') {
    goalIds = planners().find((p) => p.feature === id)?.goals ?? plannerLaunchGoals(id);
    if (!goalIds.length && goalOpt) goalIds = [goalOpt];
    if (!goalIds.length && !resolveCommit(`refs/heads/plan/${id}`)) die(`planner ${id} --goal <g-id>: which goal it plans (needed until its feature line or a question names one)`);
  }
  const legacyDrain = draining();
  const mode = legacyDrain ? 'park' : role === 'worker' ? ticketMode(tickets().get(id)) : goalIds.length ? modeOf(goalIds.map((g) => logGet(g))) : fleetMode() ?? 'run';
  const started = role === 'worker' ? ranBefore : !!resolveCommit(`refs/heads/plan/${id}`);
  const refused = ['park', 'let-go'].includes(mode) || (mode === 'drain' && !started);
  if (refused && !flags.force) die(legacyDrain ? `the fleet is drained by an old drain (${legacyDrain.id}): fleet unpark first (supervisor.md §12); to start this one anyway, add --force (it is logged)` : `its goal is ${holdWords(mode)}: ${mode === 'drain' ? 'a draining goal finishes what is running and starts nothing new' : 'nothing starts for it'} (planning.md §1, holds). To start it anyway, add --force (it is logged)`);
  // The machine is shared with other fleets: a new session doesn't start while its memory is at the
  // supervisor's ceiling (supervisor.md §5). A resume of one that already ran always does, so a
  // dead machine's sessions all come back; --resume on one that never ran is a new start.
  // A planner moved from another machine has its plan branch on origin only, and continues from it.
  const ran = started || (role === 'planner' && !!resolveCommit(`refs/remotes/origin/plan/${id}`));
  const memNow = memoryFull();
  const memFull = flags.resume && ran ? null : memNow;
  if (memFull && !flags.force) die(`${memFull.words}: start this ${role} when some sessions finish, or pass --force (it is logged)`);
  if (!sh('tmux', ['-V'])) die('tmux not found');
  // A warning only: the numbers can be 10 minutes old, and the supervisor may know better. Not for
  // a relaunch at a limit: the tick starts that once there's room, and this file can lag it.
  if (!replaceAgent && !ifGone && accountsState()?.active_no_room) warn(`the active Claude account (${String(accountsState().active ?? 'unknown').slice(0, 80)}) has no room left, so this ${role} may stop at its limit: wait for a reset or switch account (cswap)`);
  const s = loadSettings();
  let resume = !!flags.resume;
  const blockSize = flagNum('id-block') ?? ID_BLOCK_DEFAULT;
  if (role === 'planner' && !(Number.isInteger(blockSize) && blockSize >= 1)) die('--id-block takes a whole number of ticket numbers to reserve (at least 1)');
  const name = role === 'worker' ? id : `plan-${id}`;
  const branch = role === 'worker' ? `ticket/${id}` : `plan/${id}`;
  const wt = path.join(mainRoot, '.worktrees', name);
  if (replaceAgent && !fs.existsSync(wt)) die(`--replace-agent: ${name} has no worktree at ${wt}; nothing to resume, and its process is left as it is`);
  if (ifGone && !fs.existsSync(wt)) die(`--if-gone: ${name} has no worktree at ${wt}; nothing to resume`, IF_GONE_LEFT);
  fs.mkdirSync(path.join(runDir, 'prompts'), { recursive: true });
  // A planner gets a block of ticket numbers before it numbers anything; one that has a block keeps
  // it, and one that numbered tickets before blocks existed gets none (nothing to check it against).
  const block = role === 'planner' && !idBlockFor(id) && !inFlightPlanTickets(branch).length ? reserveIdBlock(id, blockSize) : null;
  let madeWorktree = false;
  let keptWords = ''; // commits origin lacks that this start keeps, for its act
  // A worker's worktree is a checkout of its ticket's repo, under home's .worktrees;
  // a planner's is home's. s stays home's for the session, the agent and its policy.
  const R = role === 'worker' ? repoOfTicket(tickets().get(id)) : repo('home');
  const mb = R.settings.main_branch;
  // A name the session's own deny rules stop it pushing: a planner not yet started is refused (its
  // feature is renamed); a ticket on main, or a plan already begun, starts with a warning on the fix.
  {
    const w = pushDeniedWords(s, mb, branch);
    if (w && role === 'planner' && !ran) die(`${w}, and start the planner under that name`);
    if (w) warn(`${w}; its ${role} can't push its own branch, so the supervisor ${role === 'worker' ? 'supersedes it with a renamed ticket' : 'renames the feature'}, or pushes ${branch} for it`);
  }
  // A start makes its worktree locked, with this reason, and unlocks it once it is whole: one that is
  // still locked was left by a start that stopped, or is being made now (kit-856).
  const making = `devteam: a start of ${name} is making this worktree`;
  // this start's own: those words and a token, so no start takes another's lock for its own (final-1 F1)
  const mine = `${making} (${process.pid}.${Date.now().toString(36)}.${crypto.randomBytes(3).toString('hex')})`;
  // the reason wt is locked with ('' for none), or null when it isn't locked. From git's list, so a
  // folder that is empty or gone counts too.
  const lockOf = () => {
    const at = path.join(realPath(path.dirname(wt)), path.basename(wt));
    const list = R.git(['worktree', 'list', '--porcelain'], R.root);
    // another worktree's broken record fails the list: then this one's own says
    if (list === null) return readText(path.join(/^gitdir: (.*)$/m.exec(readText(path.join(wt, '.git')) ?? '')?.[1] ?? wt, 'locked'))?.trim() ?? null;
    const l = list.split('\n\n').map((b) => b.split('\n')).find((ls) => ls.includes(`worktree ${at}`))?.find((x) => x === 'locked' || x.startsWith('locked '));
    return l === undefined ? null : l.slice('locked '.length);
  };
  // A start that moves the branch under a worktree marks it, in the worktree's own git folder, until its
  // files are the new commit's: an undo that must leave the worktree (its lock not this start's) leaves
  // the mark, and a retry refuses it rather than resume with the older commit's files read as changes (kit-886).
  const markOf = () => { const g = responderGit(['rev-parse', '--absolute-git-dir'], wt); return g.status === 0 && g.stdout.trim() ? path.join(g.stdout.trim(), 'devteam-start-filling') : null; };
  const filling = () => {
    const mark = markOf();
    const said = mark && readText(mark);
    if (said === null || said === undefined) return null;
    const [from, to] = said.trim().split(' ');
    const head = responderGit(['rev-parse', '--verify', '--quiet', 'HEAD'], wt);
    const at = head.status === 0 ? head.stdout.trim() : null;
    const was = (from ?? '').slice(0, 8) || 'another commit';
    const look = `look in it (git -C ${shq(wt)} status), keep what it holds, and remove ${shq(mark)}`;
    // at the commit the start moved to, with no change git sees to its files: the start stopped after
    // it filled them and before it took the mark off (kit-886 final-1 F3). Read without git's index lock.
    const st = at && at === to ? responderGit(['--no-optional-locks', 'status', '--porcelain', '--untracked-files=no'], wt) : null;
    if (st && st.status === 0 && st.stdout === '') return `the worktree ${wt} is at ${at.slice(0, 8)} and its files are in place, but a start that moved its branch there from ${was} stopped before it took its mark off: ${look}`;
    return `the worktree ${wt} is at ${at ? at.slice(0, 8) : 'no commit git can read'}, but a start was moving its branch from ${was}${to ? ` to ${to.slice(0, 8)}` : ''} and may not have checked out its files, so they may be another commit's, read as changes: ${look}`;
  };
  // locked by a start, this one or another
  const startsLock = (why) => why === making || (why ?? '').startsWith(`${making} (`);
  const unfinished = () => startsLock(lockOf());
  // git's record of a worktree a start is adding now: git writes its lock before the folder, and its
  // gitdir (what the list reads) after, so in between only the record says (final-1 F3)
  const beingMade = () => {
    const dir = path.join(R.git(['rev-parse', '--path-format=absolute', '--git-common-dir'], R.root) ?? path.join(R.root, '.git'), 'worktrees');
    let names = [];
    try { names = fs.readdirSync(dir); } catch {}
    return names.map((n) => path.join(dir, n)).find((d) => !fs.existsSync(path.join(d, 'gitdir')) && startsLock(readText(path.join(d, 'locked'))?.trim() ?? null)) ?? null;
  };
  // what is at wt, in words, or null when it is a worktree of its own, or nothing. The commands clear
  // only a locked one: unlock refuses on a worktree a start has finished since (kit-856).
  const inRepo = `git -C ${shq(R.root)} worktree`;
  const leftAt = () => {
    const there = fs.existsSync(wt);
    if (there && !fs.statSync(wt).isDirectory()) return `${wt} is a file, where the worktree goes: move it away`;
    const rec = beingMade();
    if (rec) return `git is making a worktree for ${wt} (its record ${rec} has no gitdir yet): if no other start is making it, remove that record`;
    const locked = unfinished();
    if (!there) return locked ? `git still holds a worktree for ${wt}, whose folder is gone: if no other start is making it, clear it (${inRepo} unlock ${shq(wt)} && ${inRepo} remove --force ${shq(wt)})` : null;
    if (!locked && !fs.readdirSync(wt).length) return null;
    const top = responderGit(['rev-parse', '--show-toplevel'], wt);
    if (top.status !== 0 && fs.existsSync(path.join(wt, '.git'))) return `git can't read ${wt} as a worktree (${firstLine(top.stderr).replace(/^fatal: /, '') || `exit ${top.status}`}), and it may hold work: ${inRepo} repair ${shq(wt)} mends one that moved; if it holds nothing to keep, move it away`;
    if (top.status !== 0 || realPath(top.stdout.trim()) !== realPath(wt)) return `${wt} is no worktree git knows: look in it, then move it away`;
    if (!locked) return filling();
    const head = responderGit(['rev-parse', '--verify', '--quiet', 'HEAD'], wt);
    return `the worktree ${wt} is there, ${head.status === 0 ? `at ${head.stdout.trim().slice(0, 8)}` : 'with no commit git can read'}: if no other start is making it and it holds nothing to keep, remove it (${inRepo} unlock ${shq(wt)} && ${inRepo} remove --force ${shq(wt)})`;
  };
  // read before the look: a worktree another start adds after this fails the add below, never a resume
  const there = fs.existsSync(wt);
  const leftBefore = leftAt();
  if (leftBefore) die(`${name}'s start isn't finished, so nothing was started: ${leftBefore}, then start it again`);
  if (!there) {
    // what origin holds, by sha: main, and the branch if it was pushed (a moved fleet continues from
    // it, never from main). Every local ref is any session's to write without a push (kit-790).
    const at = fetchLinkMain(R, 'refusing to start a ticket on a stale main', { start: branch });
    // a symbolic branch would move whatever branch it names
    const names = R.git(['symbolic-ref', '--quiet', `refs/heads/${branch}`], R.root);
    if (names !== null) die(`${branch} here is a symbolic ref to ${names}, so nothing was started: delete it (git symbolic-ref --delete refs/heads/${branch})`);
    const local = R.resolveCommit(`refs/heads/${branch}`);
    const base = at.branch ?? at.main;
    // no grafts file or commit-graph a session wrote counts as a commit's history
    const history = (args) => responderGit(['-c', 'core.commitGraph=false', '-c', 'advice.graftFileDeprecated=false', ...args], R.root, { GIT_GRAFT_FILE: '/dev/null' });
    const cannot = (r) => die(`git could not compare ${branch} with origin's: ${redactUrl(firstLine(r.stderr).replace(/^fatal: /, '')) || `exit ${r.status}`}; nothing was started`);
    const anc = (a, b) => { const r = history(['merge-base', '--is-ancestor', a, b]); return r.status === 0 || (r.status === 1 ? false : cannot(r)); };
    // Only a session that ran here has commits of its own origin may lack (worker --remove keeps the
    // branch). Any phase line but starting says so too: a ran ticket's fresh resume stopped before it
    // ran is not ranBefore.
    const kept = role === 'worker' ? ranBefore || logObjects('phase').some((p) => p.created_by === id && p.to !== 'starting') : started;
    const short = (c) => c.slice(0, 8);
    let sha = base;
    if (local && anc(local, base)) {
      // nothing beyond origin's: a stopped launch's own branch, or one behind
      if (local !== base) warn(`${branch} here (${short(local)}) holds nothing origin's ${at.branch ? branch : mb} doesn't, so it starts at origin's (${short(base)})`);
    } else if (local && !kept) {
      die(`${branch} here is at ${short(local)}, but ${at.branch ? `origin's is at ${short(at.branch)}` : `origin has no ${branch}`}, so nothing was started: a ticket that hasn't run starts from origin, and a local branch is any session's to make. Push it if it is real work, or delete it (git branch -D ${branch})`);
    } else if (local && at.branch && !anc(at.branch, local)) {
      die(`${branch} here is at ${short(local)}, but origin's is at ${short(at.branch)} and neither holds the other, so nothing was started: merge one into the other and push it, or delete the local branch (git branch -D ${branch})`);
    } else if (local) {
      sha = local;
      const counted = history(['rev-list', '--count', `${base}..${local}`]);
      if (counted.status !== 0) cannot(counted);
      const n = counted.stdout.trim();
      const commits = `${n} commit${n === '1' ? '' : 's'} origin doesn't hold yet`;
      warn(`${branch} starts at ${short(local)}, ${commits}: this ${role === 'worker' ? 'ticket' : 'plan'} ran here, and its unpushed work is kept`);
      keptWords = `, at ${short(local)}: ${commits}`;
    }
    // Everything that can fail is written before the worktree: a launch that stops here leaves none, so
    // its retry does all of it again, and nothing is taken for an earlier session's (kit-807).
    const write = (args, what) => { const r = responderGit(args, R.root); if (r.status !== 0) die(`could not ${what}: ${redactUrl(firstLine(r.stderr).replace(/^(fatal|error): /, '')) || `exit ${r.status}`}; nothing was started`); };
    // A tracking ref for a branch origin lacks can be the last ref on pushed work: it goes only once
    // its commits are in the start, or under a ref of their own. A symbolic one holds none.
    const tracking = `refs/remotes/origin/${branch}`;
    const keptAt = `refs/devteam/kept/${branch}/`;
    const exact = at.branch ? null : responderGit(['show-ref', '--verify', '--hash', tracking], R.root);
    const raw = exact?.status === 0 ? exact.stdout.trim() : null; // read once: a tag's own object too
    const peeled = raw && responderGit(['rev-parse', '--verify', '--quiet', `${raw}^{commit}`], R.root);
    const stale = peeled && peeled.status === 0 ? peeled.stdout.trim() : null;
    let keptNow = null;
    let keptUntil = null; // this start's own kept ref for commits the new worktree will hold
    if (stale) {
      const symbolic = R.git(['symbolic-ref', '--quiet', tracking], R.root) !== null;
      // the branch can be moved back before the checkout: only origin's main holds them whatever happens
      const keep = !symbolic && !anc(stale, at.main);
      if (keep) keptNow = `${keptAt}${stale}`;
      if (keep && anc(stale, sha) && responderGit(['show-ref', '--verify', '--quiet', keptNow], R.root).status !== 0) keptUntil = keptNow;
      if (keep) write(['update-ref', '--no-deref', `${keptAt}${stale}`, stale], `keep ${stale} under ${keptAt}`);
      warn(`origin has no ${branch}: its tracking ref here (${short(stale)}) is ignored and removed${keep ? `, its commits kept at ${keptAt}${stale}${keptUntil ? ' until the worktree holds them' : ''}` : ''}${sha === at.main ? `, and the branch starts from origin's ${mb} (${short(at.main)})` : ''}`);
      write(['update-ref', '--no-deref', '-d', tracking, raw], `remove ${tracking}`);
    }
    // read back, so a retry's act names what a stopped launch kept
    const found = (R.git(['for-each-ref', '--format=%(refname)', keptAt], R.root) ?? '').split('\n').filter((r) => r.startsWith(keptAt) && /^[0-9a-f]{40,64}$/.test(r.slice(keptAt.length)));
    let keptRefs = [...new Set([...(keptNow ? [keptNow] : []), ...found])];
    const sayKept = () => { if (keptRefs.length) keptWords += `; commits kept at ${keptRefs.slice(0, 3).join(', ')}${keptRefs.length > 3 ? ` and ${keptRefs.length - 3} more` : ''}`; };
    // set by config: --track fails where the checkout's fetch refspec is blank
    // set again when it is main's and origin holds the branch now: a launch refused below leaves it written
    const merge = R.git(['config', '--get', `branch.${branch}.merge`], R.root);
    if (merge === null || (at.branch && merge === `refs/heads/${mb}` && R.git(['config', '--get', `branch.${branch}.remote`], R.root) === 'origin')) {
      write(['config', '--replace-all', `branch.${branch}.remote`, 'origin'], `set ${branch}'s upstream`);
      write(['config', '--replace-all', `branch.${branch}.merge`, `refs/heads/${at.branch ? branch : mb}`], `set ${branch}'s upstream`);
    }
    const ref = `refs/heads/${branch}`;
    // A branch that was read is checked out where it is, so git itself refuses one another worktree has
    // (mid-rebase too), and only then moved, from what was read: git's own -B drops a commit that
    // landed since. A new one is made only if it still isn't there.
    if (!local) {
      const made = responderGit(['update-ref', '--no-deref', ref, sha, '0'.repeat(sha.length)], R.root);
      if (made.status !== 0) die(`could not make ${branch}: ${redactUrl(firstLine(made.stderr).replace(/^fatal: /, '')) || `exit ${made.status}`}; nothing was started`);
    }
    // -c core.useReplaceRefs=false (kit-778): a replace ref or core.useReplaceRefs any session can set would otherwise swap the tree checked out
    const headOf = () => { const h = responderGit(['rev-parse', '--verify', '--quiet', 'HEAD'], wt); return h.status === 0 ? short(h.stdout.trim()) : 'no commit'; };
    const leftWords = (left) => (left ? `, but ${left}${unfinished() ? '. If git gave no reason above, a post-checkout hook may have failed: mend it first' : ''}` : fs.existsSync(wt) && fs.readdirSync(wt).length ? `; ${wt} is there, made by another start or left by this one (a post-checkout hook that unlocked it), at ${headOf()}: look at its commit before resuming it` : '');
    const added = pastHalfMade(() => { const r = gitRun(['-c', 'core.useReplaceRefs=false', 'worktree', 'add', '--quiet', '--no-guess-remote', '--lock', '--reason', mine, wt, branch], R.root); return { ...r, ok: r.status === 0 }; }, { common: R.commonDir, wt });
    if (added.status !== 0) die(`git worktree add ${branch} failed: ${redactUrl(firstLine(added.err.split('\n').find((l) => /^fatal: /.test(l)) ?? added.err).replace(/^fatal: /, '')) || `exit ${added.status}`}; nothing was started${leftWords(leftAt())}${/is already locked/.test(added.err) ? '; a post-checkout hook may not lock the worktree while a start makes it' : ''}${added.note}`);
    // The add checks the branch out by name, so a session moving it meanwhile would win: what landed is
    // read back, and the worktree undone if it isn't the sha expected, on the branch (its full name: a
    // tag of the same name makes git print a longer short one). A branch still where this launch put it
    // goes back; one that moved keeps what landed on it.
    const read = (args, cwd) => { const r = responderGit(args, cwd); return r.status === 0 ? r.stdout.trim() : null; };
    const undo = (why) => {
      // only while the lock is this start's own: one locked, unlocked or made again by anything else
      // since is theirs, and the branch stays where it is (final-1 F1, final-1b F1)
      const now = lockOf();
      if (now !== mine) die(`${why}, so nothing was started; ${!fs.existsSync(wt) && now === null ? `${wt} went` : `something else ${now === null ? 'unlocked' : 'locked'} ${wt}`} while it was made, so the undo left it, and ${branch} at ${short(read(['rev-parse', '--verify', '--quiet', ref], R.root) ?? 'no commit')}: look in it before resuming it, since it may hold an older commit's files, then start it again`);
      gitRun(['worktree', 'remove', '--force', '--force', wt], R.root); // forced twice: this start's own lock
      // the branch stays under a worktree that is still there, or its files would read as changes to it
      // an empty folder would be taken as a session's: with a file in it, it is refused
      if (fs.existsSync(wt) && !fs.readdirSync(wt).length) { try { fs.writeFileSync(path.join(wt, 'start-unfinished.txt'), 'A start that failed could not remove this folder.\n'); } catch {} }
      const left = leftAt() ?? (fs.existsSync(wt) ? `${wt} is still there, unlocked: look in it, then move it away` : null);
      if (left) die(`${why}, so nothing was started; the undo couldn't remove it all, and ${branch} stays at ${short(read(['rev-parse', '--verify', '--quiet', ref], R.root) ?? 'no commit')}: ${left}, then start it again`);
      if (local !== sha) responderGit(['update-ref', '--no-deref', ...(local ? [ref, local, sha] : ['-d', ref, sha])], R.root);
      die(`${why}, so nothing was started; try again`);
    };
    const landed = (want) => {
      const head = read(['rev-parse', '--verify', '--quiet', 'HEAD'], wt);
      const on = read(['symbolic-ref', 'HEAD'], wt) === ref;
      if (head !== want || !on) undo(`the new worktree ${head === want ? `isn't on ${branch}` : `holds ${head ? short(head) : 'no commit'}, not ${short(want)}`}: something moved ${branch} while it was checked out`);
    };
    landed(local ?? sha);
    if (local && local !== sha) {
      const mark = markOf();
      try { if (!mark) throw new Error('git found no git folder for it'); fs.writeFileSync(mark, `${local} ${sha}\n`); } catch (e) { undo(`could not mark ${wt} as being filled: ${e.message}`); }
      // the branch isn't moved yet, so its files are still its own: off with the mark, then undo
      const unmarked = (why) => { try { fs.rmSync(mark, { force: true }); } catch {} undo(why); };
      // read again once the mark is there: a lock taken off or replaced before it was there let another
      // start resume in this worktree, so the branch isn't moved under it (plan-1 P1-1)
      if (lockOf() !== mine) unmarked('the new worktree\'s lock changed while it was made');
      const moved = responderGit(['update-ref', '--no-deref', ref, sha, local], R.root);
      // a move that fails keeps the mark: most often something else moved the branch, and HEAD with it, off these files
      if (moved.status !== 0) undo(`could not move ${branch} to ${short(sha)}: something moved it while it was checked out`);
      // as worktree add fills one: no time limit (a filter or a lazy fetch can be slow), no submodules
      const filled = gitRun([...RESPONDER_GIT, 'read-tree', '--reset', '-u', '--no-recurse-submodules', sha], wt);
      if (filled.status !== 0) undo(`could not check out ${short(sha)}: ${redactUrl(firstLine(filled.err).replace(/^(fatal|error): /, '')) || `exit ${filled.status}`}`);
      landed(sha);
      try { fs.rmSync(mark); } catch (e) { undo(`could not remove ${mark}: ${e.message}`); }
    }
    // only its own lock: one a hook or a person put on it in its place is theirs, and stays (final-1 F2, final-1b F4)
    const lockNow = lockOf();
    // unlocked by something else, or locked by another start, so another start may be in it: the undo leaves it
    if (lockNow === null || (lockNow !== mine && startsLock(lockNow))) undo(`the new worktree was ${lockNow === null ? 'unlocked' : 'locked by another start'} while it was made`);
    const unlocked = lockNow === mine ? responderGit(['worktree', 'unlock', wt], R.root) : { status: 0 };
    if (unlocked.status !== 0) undo(`could not unlock the new worktree: ${redactUrl(firstLine(unlocked.stderr).replace(/^(fatal|error): /, '')) || `exit ${unlocked.status}`}`);
    // the worktree's branch holds them now
    if (keptUntil && responderGit(['update-ref', '--no-deref', '-d', keptUntil, stale], R.root).status === 0) keptRefs = keptRefs.filter((r) => r !== keptUntil);
    sayKept();
    madeWorktree = true;
  }
  // looked at again before anything is written there: another start's add into a folder that was
  // there, empty, may have locked it since the look (final-1 F3), or marked it as being filled (kit-921)
  if (there && (beingMade() || unfinished() || filling())) die(`${name}'s start isn't finished, so nothing was started: ${leftAt() ?? `another start is making ${wt}`}, then start it again`);
  // A harness keeps its sessions by directory on its own machine: a worktree made just now has no
  // session to continue (a new machine, or the worktree was removed), so start fresh, with the
  // handoff note if there is one, and say so.
  if (resume && madeWorktree) {
    warn(`no ${role} session to resume for ${name}: its worktree was just made here, so the agent has no earlier session in it (a new machine, or the worktree was removed); starting it fresh with agent_command${handoffFor(name) ? ' and its handoff note' : ''} instead`);
    resume = false;
  }
  // a fresh start, after every refusal and setup of the resume it is part of
  if (freshStart) resume = false;
  seedWorktree(wt, { repo: R, session: true });
  // the relaunch's deadline is the setup's alone: no tmux server, window or agent started below inherits it
  delete process.env.DEVTEAM_SETUP_DEADLINE;
  // records in home: home's ticket/<id> in its own worktree, made on its own (a resume whose
  // records worktree was removed gets it back)
  if (role === 'worker' && recordsInHomeId(id)) ensureRecordsWorktree(id);
  // the agent's trust in its folder, before it starts (agent_trust_command); a dialog left up is a finding
  trustWorktree(wt, s, R);
  const promptFile = path.join(runDir, 'prompts', `${name}.txt`);
  const knowledge = knowledgeBlock(id);
  // What the prompt's knowledge block carries, for the start's act (a lesson's effect is measured
  // from it): only on a fresh start, since a resumed session never reads the new prompt; the newest
  // first, as many as fit a line.
  const given = resume ? [] : knowledgeFor(id).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, KNOWLEDGE_IDS_MAX).map((k) => k.id);
  const links = linksBlock(id);
  const arts = artifactsBlock(id);
  const held = block ?? (role === 'planner' ? idBlockFor(id) : null);
  const text = `${promptFor(role, id, R)}${held ? ` ${idBlockText(held)}` : ''}`;
  const handoff = handoffBlock(name);
  const previews = previewsBlock(name);
  const thing = role === 'worker' ? 'ticket' : 'plan';
  const freshNote = !freshStart ? null : `${freshAtDialog ? `Your last session on this ${thing} stopped at Claude Code's "This session belongs to another account" dialog, which no agent answers, so the kit ended it and started you fresh.` : `Your last session on this ${thing} began under another Claude account than the machine's now, which Claude Code won't continue without an account choice no agent makes, so the kit started you fresh.`} Your worktree, branch and records are as it left them: catch up from them, the log and your messages, and carry on.`;
  fs.writeFileSync(promptFile, `${text}${handoff ? `\n\n${handoff}` : ''}${freshNote ? `\n\n${freshNote}` : ''}${previews ? `\n\n${previews}` : ''}${links ? `\n\n${links}` : ''}${arts ? `\n\n${arts}` : ''}${knowledge ? `\n\n${knowledge}` : ''}\n`);
  // One step under a lock per session, the look at the window through the act that records the
  // launch, so two launches of one session at the same moment can't both type into it: whichever
  // comes second finds the first's window and leaves it alone. withLock clears a lock older than
  // 10 s, so a launch that crashed halfway costs the next one a wait, never a wedge.
  class LaunchRefused extends Error { constructor(m, code) { super(m); this.code = code; } }
  const refuse = (m, code = 1) => { throw new LaunchRefused(m, code); };
  try {
    withLock(path.join(runDir, `launch-${name}`), () => {
    // the tick's relaunch picked this session before an --end landed: it stays ended (kit-1081),
    // decided before anything of tmux is made
    if (ifGone && sessionEndedAt(name) >= (lastLaunches().get(name)?.at ?? Infinity)) refuse(`--if-gone: ${name} was ended; left as it is`, IF_GONE_LEFT);
    // Workers live in detached tmux windows the owner can attach to; the supervisor is not one of them.
    let fresh = false;
    const session = tmuxSession({ save: true });
    if (replaceAgent && !tmuxWindowList(session)?.includes(name)) refuse(`--replace-agent: no window ${session}:${name} to restart in`);
    if (!tmux(['has-session', '-t', `=${session}`])) { fresh = sh('tmux', ['new-session', '-d', '-s', session, '-n', name, '-c', wt], { env: tmuxServerEnv() }) !== null; if (!fresh) refuse('could not start tmux'); }
    // a list that failed is not an empty one: a new window beside a live one would be a second agent
    const windowsListed = fresh ? [] : tmuxWindowList(session);
    if (windowsListed === null) refuse(`tmux did not answer about the windows of ${session} (the box may be loaded); try again in a minute`, IF_GONE_LEFT);
    const windows = windowsListed;
    if (!fresh && windows.includes(name)) {
      if (ifGone) refuse(`--if-gone: window ${session}:${name} exists; left as it is`, IF_GONE_LEFT);
      if (!flags.resume) refuse(`window ${session}:${name} exists (use --resume to relaunch in it)`);
      // the race with the tick's relaunch: it recorded this session a moment ago and its agent is still
      // coming up, so its window is left alone. The record ages out, so this can't wedge a real resume.
      const t = restartTimes(Date.now())[name]?.at(-1);
      if (!replaceAgent && t && Date.now() - t < SETTLED_MS) refuse(`window ${session}:${name} was relaunched by the dashboard moments ago; left as it is`, 0);
      // a resume is typed into the pane: with an agent running there it would land in that agent's input
      if (!replaceAgent && !resolvePane(`=${session}:${name}`).problem) refuse(`window ${session}:${name} has a live agent; quit it or close the window first, then --resume`);
    } else if (!fresh) tmux(['new-window', '-d', '-t', `=${session}`, '-n', name, '-c', wt]);
    const target = `=${session}:${name}`;
    const shown = `${session}:${name}`;
    const env = `export DEVTEAM_HOME=${shq(mainRoot)} DEVTEAM_RUN='${runDir}' DEVTEAM_ROLE='${role}' ${role === 'worker' ? `DEVTEAM_TICKET='${id}'` : `DEVTEAM_FEATURE='${id}'`}`;
    if (replaceAgent) {
      // worktree_setup can take minutes: the owner may have quit the agent and started something since
      // a fresh start's stop: still the dialog, a limit stop or the login-changed stop (kit-1486)
      const stillStopped = () => {
        if (paneStoppedAtLimit(target)) return true;
        if ((sh('tmux', ['list-panes', '-t', target, '-F', '#{pane_id}']) ?? '').split('\n').filter(Boolean).length !== 1 || clientActiveOn(target)) return false;
        const bottom = paneBottom(target);
        return !!otherAccountDialog(bottom) || launchAccount.loginStopped(bottom);
      };
      if (freshStart && (resolvePane(target).problem || !stillStopped())) refuse(`--replace-agent: ${shown} no longer shows the stop it was restarted for; left as it is`);
      if (!freshStart && (resolvePane(target).problem || !paneStoppedAtLimit(target))) refuse(`--replace-agent: ${shown} no longer shows a limit stop; left as it is`);
      const failed = replacePaneProcess(target, wt);
      if (failed) refuse(failed);
    }
    // Past the replacement nothing is left running there, so a failure has to surface, not log success.
    const type = (line) => { if (!typeNow(target, line) && (replaceAgent || ifGone)) refuse(`could not type into ${shown}: ${replaceAgent ? 'its old process is gone and the new one did not start' : 'its new window has no agent in it'}; ${role} ${id} --resume starts it`); };
    type(env);
    // Worker and planner policy travels with the launch, not the repo's agent config (which may be
    // gitignored, and would bind the supervisor too): for Claude Code, a --settings file in run/.
    let cmd = resume ? s.resume_command : s.agent_command;
    if (/^claude(\s|$)/.test(cmd)) {
      // per session: the deny rules name the main branch of the repo this session works in (claudePolicy)
      cmd = cmd.replace(/^claude/, `claude --settings '${claudePolicy(name, s, mb, { stopHook: true })}'`);
    }
    // A tmux server started from inside an agent session (the supervisor's, on a new machine) hands
    // every window that session's markers; a worker that inherits them runs as its child (Claude Code
    // then saves no transcript, so its spend goes unmeasured). Strip them for the agent, whatever the
    // window's shell is. Only per-session markers: settings an owner may export (CLAUDE_CONFIG_DIR) stay.
    // CLAUDE_CODE_AUTO_COMPACT_WINDOW is one of them, so a window the supervisor's own session runs
    // with never reaches a worker; a worker's comes only from the owner's worker_compact_window, set
    // after the strip, and never for a planner.
    const compact = role === 'worker' ? workerCompactWindow(id, s.worker_compact_window) : null;
    // a fact of this launch, on its act whenever a valid window is set: the window, or null outside the share
    const compactSet = role === 'worker' && s.worker_compact_window != null && !workerCompactWindowProblem(s.worker_compact_window);
    const strip = sessionMarkerPrefix();
    const launchEnv = compact ? `${strip || 'env '}CLAUDE_CODE_AUTO_COMPACT_WINDOW=${compact} ` : strip;
    // by its file, fresh or resumed: a resume's prompt is as large as a fresh start's
    type(`${launchEnv}${cmd} ${shq(promptPointer(promptFile))}`);
    if (role === 'worker' && !resume) appendLog({ type: 'phase', from: null, to: 'starting', note: `started in ${shown}` }, id);
    // a planner parked by a park is running again
    if (role === 'planner' && lastPhaseOf(name)?.to === 'parked') appendLog({ type: 'phase', from: 'parked', to: 'starting', note: `started in ${shown}` }, name);
    appendLog({ type: 'act', decision: citing(), class: 'worker-slots', what: `${resume ? 'resumed' : 'made'} ${role} ${name} in ${shown}${freshStart ? `, started fresh: ${freshAtDialog ? "its conversation stopped at another account's dialog" : 'its conversation began under another account'}` : ''}${block ? `, ticket numbers ${padNN(block.from)}-${padNN(block.to)}` : ''}${refused || memFull ? ` while ${[refused && `its goal is ${holdWords(mode)}`, memFull?.words].filter(Boolean).join(' and ')}, with --force` : memNow && !resume ? `, a resume that started fresh while ${memNow.words}` : ''}${keptWords}${autoWhy ? `, by the kit's auto-start: ${autoWhy}` : ''}${compact ? `, with a ${compact}-token compact window` : ''}`, refs: role === 'worker' ? [id] : goalIds, reversible: true, id_block: block ?? undefined, knowledge: given.length ? given : undefined, compact_window: compactSet ? compact : undefined, for: autoFor }, 'supervisor');
    // the account this conversation begins under (kit-1486): the tick's, else cswap's active one, else unknown
    if (!resume) launchAccount.note(name, accountNow || accountsState()?.active || null);
    out(`${resume ? 'resumed' : 'made'} ${role} ${name} in ${shown} at ${wt}${block ? `; ticket numbers ${padNN(block.from)}-${padNN(block.to)} reserved` : ''}`);
    });
  } catch (e) {
    if (e instanceof LaunchRefused) die(e.message, e.code);
    throw e;
  }}

// A session's deny rules: the owner's worker_denied_commands, where a push rule that names the
// literal branch main also names the main branch of the repo the session works in (a sibling on
// trunk, or a home whose main_branch isn't main), so no worker pushes straight to its repo's main.
// The default rules name main only as a whole ref: after any character no ticket or plan branch holds
// (a space, a quote, :, {, ;, \ and the rest: fail closed, so HEAD:maintenance is refused too), and
// after / only at the end or before such a character (plan/maintenance pushes). So a branch that
// merely holds the word (ticket/client-140-remaining) pushes, and an owner's own git push*main*
// still refuses any push whose words hold "main". A setting holds no control character, so a push
// rule with a space next to the word gets a copy here with a tab, a newline and a carriage return in
// its place (origin<TAB>main, a \<newline> continuation). A glob is only a guard: a hook that parses
// the push's refspecs is the real fix.
export function deniedFor(rules, mb) {
  const out = [];
  for (const c of rules) {
    out.push(c);
    if (/^git push\b/.test(c) && /\bmain\b/.test(c)) for (const ws of ['\t', '\n', '\r']) out.push(c.replace(/ (?=main\b)|(?<=\bmain) /g, ws));
  }
  if (mb && mb !== 'main') for (const c of [...out]) if (/^git push\b/.test(c) && /\bmain\b/.test(c)) out.push(c.replace(/\bmain\b/g, mb));
  return [...new Set(out)];
}
// A Bash(…) rule's glob as Claude Code reads it: * is any run of characters, the rest itself, over the whole command.
export const denyGlob = (pat, cmd) => new RegExp(`^${String(pat).split('*').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 's').test(cmd);
// The session's own deny rule that refuses its push of branch (git push -u origin <branch>, git push
// origin <branch>) in a repo whose main branch is mb, or null. A rule like git push*main* (an owner's;
// the default names main only as a whole ref) refuses any push whose words hold "main", so a ticket
// id or plan feature with main (domain, maintain) in it could never be pushed by its own session: the
// kit refuses such a name where one is made.
export function pushDeniedBy(rules, mb, branch) {
  const pushes = [`git push -u origin ${branch}`, `git push origin ${branch}`];
  return deniedFor(Array.isArray(rules) ? rules : [], mb).find((c) => pushes.some((p) => denyGlob(c, p))) ?? null;
}
// The same in words, for a refusal or a warning: null when the push goes through.
export function pushDeniedWords(s, mb, branch) {
  const rule = pushDeniedBy(s.worker_denied_commands, mb, branch);
  if (!rule) return null;
  const words = rule.replace(/^git push/, '').split('*').map((w) => w.trim()).filter(Boolean);
  return `${branch} would be refused by the worker deny rule \`${rule}\`${words.length ? `: name it without ${words.map((w) => `\`${w}\``).join(' or ')}` : ''}`;
}
// A plan's new tickets (the text of its log) whose workers' own deny rules stop them pushing, as merge's
// fails: not one already on main, nor one the plan supersedes (the rename: a new ticket, the old superseded),
// as validate skips a superseded ticket. mbOf: a ticket's repo's main branch.
export function planPushDeniedFails(text, onMain, s, branch, mbOf = ticketMainBranch) {
  const lines = text.split('\n').filter(Boolean).map((t) => { try { return JSON.parse(t); } catch { return null; } }).filter((o) => o?.type === 'ticket' && typeof o.id === 'string');
  const sup = new Map();
  for (const o of lines) if (Object.hasOwn(o, 'superseded_by')) sup.set(o.id, o.superseded_by);
  const added = [...new Map(lines.filter((o) => o.op === 'new' && !onMain.has(o.id) && !sup.get(o.id)).map((o) => [o.id, o])).values()];
  return added.flatMap((o) => { const w = pushDeniedWords(s, mbOf(o), `ticket/${o.id}`); return w ? [`${w}; rename it on ${branch} (a new ticket, this one superseded) and ask again`] : []; });
}
// A worker's recurring chore ticket is <component>-<NN>-recurring-<job name>, and only the owner renames
// a job (recurring-edit): the refusal in words when the worker's own deny rules would refuse that
// branch's push (ci-main under an owner's git push*main*), else null.
export function recurringIdRefused(component, name, s, mb) {
  const w = pushDeniedWords(s, mb, `ticket/${component}-NN-recurring-${name}`);
  return w && `${w}; its chore tickets are named for the job, so the owner renames the job ${name} (recurring-edit)`;
}
// The main branch of the repo a ticket's worker pushes in: its sibling's when that checkout can be read, else home's.
export const ticketMainBranch = (t) => { const link = repoOfTicketLink(t); return link !== 'home' && repoReadable(link) ? repo(link).settings.main_branch : loadSettings().main_branch; };

// --- moving the fleet: fleet park | drain, fleet status, fleet unpark | undrain (supervisor.md §12) ---
//
// What git doesn't carry stays on this machine: run/ (the live log, review results and drafts,
// forge-git PR text, caches), each session's worktree and its harness session, worktree_files and
// secret keys, and the tools. A drain stops every worker and planner with its work pushed and a
// handoff note on its branch, and records itself in the log, so that once the log lands, a clone
// anywhere knows the fleet is drained and what to restart. Neither grants anything: drain and
// undrain are operational acts, logged so the owner sees them.
export const drainActs = () => logObjects('act').filter((a) => a.class === 'drain' || a.class === 'undrain').sort(byTime);
// The drain in force: the latest drain act with no undrain after it.
// The drain in force: none. The drain act is retired (DRAIN_RETIRED): nothing writes one, and one in the
// log, an old kit's or a line written by hand today (the two can't be told apart), counts for nothing,
// so no act holds Upkeep outside a bounded fleet move (the stricter of the two readings reviews 8 and 9
// allowed). Its readers below stay for the shape of a held fleet; holdFindings names a drain act left
// standing.
export const draining = () => null;
export const latestDrain = () => drainActs().filter((a) => a.class === 'drain').pop() ?? null;
export const DRAIN_WHAT = /^drained the fleet on (\S+?): ([\s\S]*)$/;
export const drainHost = (a) => DRAIN_WHAT.exec(a?.what ?? '')?.[1] ?? null;
export const drainReason = (a) => DRAIN_WHAT.exec(a?.what ?? '')?.[2] ?? a?.what ?? '';
export const lastPhaseOf = (who) => !batchedReads() ? logObjects('phase').filter((p) => p.created_by === who).sort(byTime).pop() ?? null : memo('lastPhases', () => { const m = new Map(); for (const p of logObjects('phase')) { const had = m.get(p.created_by); if (!had || byTime(had, p) <= 0) m.set(p.created_by, p); } return m; }).get(who) ?? null;
// A session by its writer name: a ticket id, or plan-<feature>.
// A session by its writer name: a ticket id, or plan-<feature>. Its repo by name; the object only
// on use, so listing sessions never needs a checkout of every repo.
export function sessionOf(name) {
  const planner = writerClass(name) === 'planner';
  const id = planner ? name.slice('plan-'.length) : name;
  const t = planner ? null : tickets().get(id);
  const repoName = t ? repoOfTicketLink(t) : 'home';
  return { name, role: planner ? 'planner' : 'worker', id, branch: planner ? `plan/${id}` : `ticket/${id}`, wt: path.join(mainRoot, '.worktrees', name), handoff: `${projectRelOf(repoName)}/${planner ? `plans/${id}` : `tickets/${id}`}/handoff.md`, repoName, readable: repoReadable(repoName), get repo() { return repo(repoName); } };
}
// A repo's project folder by name, from settings alone (no checkout needed).
export const projectRelOf = (name) => { if (name === 'home') return projectRel; const s = loadSettings(); const l = ownEntry(s.links, name); return LINK_KINDS[l?.kind]?.effectiveSettings(l, s)?.project ?? REPO_OWN_DEFAULTS.project; };
// A handoff note's old file form, under any repo's project folder.
export const isHandoffFile = (file) => !!file && [...new Set([projectRel, ...Object.keys(loadSettings().links ?? {}).filter((id) => LINK_KINDS[loadSettings().links[id]?.kind]?.hostsComponents).map(projectRelOf)])].some((rel) => new RegExp(`^${reReserved(rel)}/(tickets|plans)/[^/]+/handoff\\.md$`).test(file));
// What parked a session at a time: an old fleet drain in force then, or the park or let-go of one
// of its goals (a fleet park is one on every goal) in force then. A session parked for another
// reason (a ruling about its ticket) has no cause, and so no handoff block.
export function parkCauseAt(name, at) {
  const t = Date.parse(at);
  const legacy = drainActs().filter((a) => Date.parse(a.created_at) <= t).pop();
  if (legacy?.class === 'drain') return { kind: 'fleet', at: legacy.created_at, marker: `drain:${legacy.id}`, reason: drainReason(legacy), host: drainHost(legacy), legacy };
  const gs = sessionGoals(name);
  const set = gs.length ? gs : holdableGoals();
  return set.map((g) => causeOf(g, t)).filter(Boolean).sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
}
// The handoff note a session gets in its prompt, only while it is current: the session's latest
// parked line had a park cause, and it has logged no phase of its own since (a "starting" line is
// the launch's). After its first real phase line the note is history: it stays in its folder,
// never prompted again, until a later park overwrites it.
export function handoffFor(name) {
  const planner = writerClass(name) === 'planner';
  const mine = readLog().lines.filter((l) => l.by === name).sort((x, y) => x.at.localeCompare(y.at));
  const parked = mine.filter((l) => l.type === 'phase' && l.to === 'parked').pop();
  if (!parked) return null;
  // A planner logs no phases while it works, so any line of its own (a message, an observation) ends it.
  const launch = (l) => l.type === 'phase' && ['parked', 'starting'].includes(l.to);
  if (mine.some((l) => l.at > parked.at && (planner || l.type === 'phase') && !launch(l))) return null;
  const s = sessionOf(name);
  // its branch is in its own repo; one this machine can't read has no handoff here
  if (!s.readable) return null;
  const R = s.repo;
  // A hold released while the session was parking leaves no cause in force at its parked line;
  // a handoff commit it made for that park still counts.
  const prev = mine.filter((l) => l.type === 'phase' && l.at < parked.at && !launch(l)).pop();
  const own = [`refs/heads/${s.branch}`, `refs/remotes/origin/${s.branch}`].map((r) => handoffCommit(r, name, R)).find((c) => c && (!prev || c.at >= prev.at));
  const cause = parkCauseAt(name, parked.at) ?? (own ? { kind: 'self', at: parked.at, marker: `self:${name}@${parked.at}`, reason: null } : null);
  if (!cause) return null;
  for (const r of [`refs/heads/${s.branch}`, `refs/remotes/origin/${s.branch}`]) {
    const c = handoffCommit(r, name, R);
    if (c) return { ...s, text: c.body, where: `the handoff commit ${c.sha.slice(0, 12)} on ${s.branch}, ${c.at}`, cause, parked_at: parked.at };
  }
  // the note used to be a file: read one a session parked by an old drain left
  const local = readText(path.join(s.wt, s.handoff));
  if (local !== null) return { ...s, text: local, where: `${s.handoff} in its worktree`, cause, parked_at: parked.at };
  for (const r of [`refs/heads/${s.branch}`, `refs/remotes/origin/${s.branch}`]) {
    if (!R.resolveCommit(r)) continue;
    const text = R.git(['show', `${r}:${s.handoff}`]);
    if (text !== null) return { ...s, text, where: `${s.handoff} on ${s.branch}, committed ${R.git(['log', '-1', '--format=%cI', r, '--', s.handoff]) ?? '?'}`, cause, parked_at: parked.at };
  }
  return null;
}
// A parked session's handoff is an empty commit on its own branch, titled "devteam handoff: <name>",
// with the note as its body: nothing extra lands in the repo, and it travels with the branch.
export const HANDOFF_SUBJECT = (name) => `devteam handoff: ${name}`;
export function handoffCommit(ref, name, R = repo('home')) {
  if (!R.resolveCommit(ref)) return null;
  const raw = R.git(['log', '-1', '--format=%H%x00%cI%x00%B', `--grep=^${HANDOFF_SUBJECT(name).replace(/[.[\]*^$]/g, '\\$&')}$`, ref]);
  if (!raw) return null;
  const [sha, at, msg] = raw.split('\0');
  return { sha, at, body: msg.split('\n').slice(1).join('\n').trim() };
}
// The supervisor's handoff is an annotated tag on origin, devteam-handoff/<fleet op>, with the note
// as its message: no file, no PR. An older move's file on main is still read.
export const SUPERVISOR_TAGS = 'refs/tags/devteam-handoff/';
export function supervisorHandoff(since) {
  if (!flags['no-fetch'] && commonDir) git(['fetch', '--quiet', 'origin', `+${SUPERVISOR_TAGS}*:${SUPERVISOR_TAGS}*`]);
  const rows = (git(['for-each-ref', '--sort=-taggerdate', '--format=%(refname:short)%00%(taggerdate:iso-strict)%00%(contents)%00%01', SUPERVISOR_TAGS]) ?? '').split('\x01').map((x) => x.replace(/^\n/, '')).filter(Boolean);
  for (const r of rows) {
    const [tag, at, text] = r.split('\0');
    if (!since || Date.parse(at) >= Date.parse(since) - 60000) return { text: (text ?? '').trim(), at, rel: tag };
  }
  const legacy = supervisorHandoffOnMain();
  return legacy && (!since || Date.parse(legacy.at) >= Date.parse(since) - 60000) ? legacy : null;
}
// handoff [--file f] [--supervisor]: a worker or planner records its handoff note (stdin or a file)
// as an empty commit on its branch and pushes the branch; the supervisor records its own as an
// annotated tag on origin.
export function cmdHandoff() {
  const note = (flagStr('file') ? fs.readFileSync(flagStr('file'), 'utf8') : fs.readFileSync(0, 'utf8')).trim();
  if (!note) die('handoff: the note is empty (stdin or --file): what is done, the exact next step, open questions, anything not committed');
  if (flags.supervisor) {
    supervisorOnly('handoff --supervisor');
    const op = fleetOpInForce()?.fleet ?? (draining() ? draining().id : null) ?? (fleetMode() ? `held-${newFleetId().slice(2)}` : null) ?? die('handoff --supervisor is for a fleet park or drain in force');
    git(['fetch', '--quiet', 'origin', loadSettings().main_branch]);
    const tag = `devteam-handoff/${op}-${newFleetId().slice(2)}`;
    const base = mainRef() ?? 'HEAD';
    withScratch((dir) => {
      const f = path.join(dir, 'note');
      fs.writeFileSync(f, `Supervisor handoff (${op})\n\n${note}\n`);
      gitOrDie(['tag', '-a', tag, '-F', f, base], mainRoot);
    });
    gitOrDie(['push', '--quiet', 'origin', `refs/tags/${tag}`], mainRoot);
    return out(`pushed ${tag} with your handoff; fleet status checks it, and fleet unpark prints it on the new machine`);
  }
  const role = process.env.DEVTEAM_ROLE;
  if (!['worker', 'planner'].includes(role)) die('handoff: a worker or planner records its own (the supervisor adds --supervisor)');
  const name = role === 'worker' ? (process.env.DEVTEAM_TICKET ?? currentTicketId() ?? die('handoff: no ticket')) : `plan-${process.env.DEVTEAM_FEATURE ?? die('handoff: no feature')}`;
  const sess = sessionOf(name);
  if (workLines(cwdGit(['status', '--porcelain'])).length) die('handoff: commit your work in progress first (a WIP commit is fine); the handoff commit holds only the note');
  const branch = cwdGit(['rev-parse', '--abbrev-ref', 'HEAD']);
  if (branch !== sess.branch) die(`handoff: you are on ${branch}, not ${sess.branch}`);
  // what was running, for the session that picks this up (phase parked stops it next)
  const listed = spawnSync(process.execPath, [ENTRY, 'preview', 'list', '--json'], { cwd: process.cwd(), encoding: 'utf8' });
  let running = [];
  try { running = JSON.parse(listed.stdout).filter((r) => r.session === name); } catch {}
  const previews = running.length ? `\n\n## Previews running\n\n${JSON.stringify(running, null, 2)}` : '';
  withScratch((dir) => {
    const f = path.join(dir, 'msg');
    fs.writeFileSync(f, `${HANDOFF_SUBJECT(name)}\n\n${note}${previews}\n`);
    cwdGitOrDie(['commit', '--quiet', '--allow-empty', '-F', f]);
  });
  cwdGitOrDie(['push', '--quiet', 'origin', `HEAD:refs/heads/${sess.branch}`]);
  out(`handoff committed on ${sess.branch} and pushed; now: devteam.mjs phase parked --note "parked", and stop`);
}
export const causeWords = (c) => (c.kind === 'self' ? 'it was told to park' : c.kind === 'fleet' ? `the fleet was parked${c.host ? ` on ${c.host}` : ''}${c.reason ? ` (${c.reason})` : ''}` : c.kind === 'let-go' ? `the owner let go of "${c.title}"` : `"${c.title}" was parked${c.reason ? ` (${c.reason})` : ''}`);
export const HANDOFF_MAX = 12000;
export function handoffBlock(name) {
  const h = handoffFor(name);
  if (!h) return null;
  const body = h.text.length > HANDOFF_MAX ? `${h.text.slice(0, HANDOFF_MAX)}\n\n(cut at ${HANDOFF_MAX} characters; read the whole file)` : h.text;
  return `## Handoff from a parked session\n\nThis session was parked (${causeWords(h.cause)}, ${h.cause.at}) and starts without the earlier one's context. Before anything else in ${h.role === 'worker' ? 'worker.md §2' : 'planning.md'}, read this note, left by the session that stopped (${h.where}); then check it against your branch, your files and the log. It stays on your branch as a commit and lands with your PR. Between the lines below is the note itself, as that session wrote it.\n\n-----\n${body.trimEnd()}\n-----`;
}
// The supervisor's own handoff: its context doesn't move either, so it writes one too, and it lands
// on main like any project file (chore drain-handoff), so the next supervisor reads it from git.
export const SUPERVISOR_HANDOFF = 'handoffs/supervisor.md';
export const supervisorHandoffOnMain = () => {
  const main = mainRef();
  if (!main || !projectInRepo) return null;
  const rel = `${projectRel}/${SUPERVISOR_HANDOFF}`;
  const text = git(['show', `${main}:${rel}`]);
  return text === null ? null : { text, at: git(['log', '-1', '--format=%cI', main, '--', rel]), rel };
};
// An agent harness's own memory for this project, outside the repo (Claude Code keeps it per
// checkout folder). It doesn't move; what the next session needs goes into knowledge or a handoff.
export function harnessMemoryFiles() {
  const root = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'), 'projects');
  const slug = realOrSelf(mainRoot).replace(/[^a-zA-Z0-9]/g, '-');
  const outFiles = [];
  let dirs = [];
  try { dirs = fs.readdirSync(root).filter((d) => d === slug || d.startsWith(`${slug}--worktrees-`)); } catch { return []; }
  for (const d of dirs) {
    const mem = path.join(root, d, 'memory');
    let names = [];
    try { names = fs.readdirSync(mem).filter((f) => f.endsWith('.md')); } catch { continue; }
    for (const f of names) { try { outFiles.push({ path: path.join(mem, f), mtime: fs.statSync(path.join(mem, f)).mtimeMs }); } catch {} }
  }
  return outFiles;
}
// One fingerprint of everything the log says, the same on any machine that holds the same log: the
// drained machine prints it when ready, the new one after undrain. The log's own landing act and
// the undrain itself are the two lines only one side has, so neither counts.
export function parityPrint() {
  dropLogCache();
  const lines = readLog().lines.filter((l) => !(l.type === 'act' && (['undrain', 'fleet-unpark', 'fleet-undrain'].includes(l.class) || (l.class === 'merge-chore' && /^merged chore-log at /.test(l.what ?? '')))) && !(l.type === 'goal' && l.hold?.undoes));
  const ids = lines.map((l) => `${l.id}\t${JSON.stringify(l)}`).sort();
  return { hash: sha256(Buffer.from(ids.join('\n'))).slice(0, 16), lines: ids.length };
}

// drain and undrain are the old names. drain used to park the fleet; now fleet park does that and
// fleet drain lets in-flight work finish. undrain still lifts an old drain still in force.
export function cmdDrain() {
  if (flags.status) return fleetStatus();
  die('drain has split in two (supervisor.md §12): fleet park stops every session with a WIP commit, a push and a handoff note (what drain used to do; use it to move machines), and fleet drain lets in-flight work finish while nothing new starts. Run the one you mean');
}
export function cmdUndrain() {
  // a retired drain act left in the log holds nothing (draining); undrain clears it, so its finding ends
  const last = drainActs().pop();
  if (last?.class !== 'drain') die('no drain act stands (the drain act is retired, and holds nothing); for a fleet op use fleet unpark or fleet undrain');
  // the supervisor's alone: on main too an old drain was lifted only by the supervisor (fleetUndo: "the
  // supervisor lifts it"), and the owner's acts are a closed list the log keeps (log.schema)
  supervisorOnly('undrain');
  appendLog({ type: 'act', class: 'undrain', what: `cleared the retired drain act ${last.id}, which held nothing`, refs: [last.id], reversible: true }, 'supervisor');
  return out(`cleared ${last.id}: a retired drain act, which held nothing`);
}
export const fleetWriter = () => (flags.owner ? ownerWriter().by : (supervisorOnly('fleet'), 'supervisor'));
export const fleetAt = (op) => (op ? `${op.slice(2, 6)}-${op.slice(6, 8)}-${op.slice(8, 10)}T${op.slice(11, 13)}:${op.slice(13, 15)}:${op.slice(15, 17)}.${op.slice(17, 20)}Z` : null);
// fleet drain | park | undrain | unpark | status
export function cmdFleet() {
  const sub = positional[0];
  if (sub === 'status') return fleetStatus();
  if (sub === 'host') return fleetHost();
  if (sub === 'drain' || sub === 'park') return fleetOp(sub);
  if (sub === 'undrain') return fleetUndo('drain');
  if (sub === 'unpark') return fleetUndo('park');
  // resume: undo whatever fleet ops are in force, park first (a move), then drain.
  if (sub === 'resume') {
    const inForce = (m) => holdableGoals().some((g) => g.hold?.fleet && fleetHoldMode(g.hold) === m);
    if (!inForce('park') && !inForce('drain') && !draining()) return out('no fleet park or drain in force; nothing to resume');
    if (inForce('park') || draining()) { fleetUndo('park'); dropLogCache(); }
    if (inForce('drain')) fleetUndo('drain');
    return;
  }
  die('usage: fleet drain | park [--reason "…"] [--move]   |   fleet undrain | unpark | resume   |   fleet status   |   fleet host [--release | --take]   (add --owner when the owner runs it)');
}
// Set every goal's hold at once, recording what each was. A fleet drain touches only running goals and
// a fleet park only goals not already parked, so undoing it puts back exactly what it changed. Upkeep is
// never paused (UPKEEP_NEVER_PAUSED): a pause leaves it running, with the pause marked on it (so a fleet
// with no goal of its own still reads as paused and unparks), and only a move holds it, since a move
// needs every session quiet before the fleet can start on the next machine.
// A fleet op's hold marked a move: the same hold with move added, and no undo mark copied from the
// undo that put it back (a line with undoes is read as an undo, which this is not)
// It takes the move's reason, so a pause made a move no longer reads as a pause.
export const markMove = (h, reason) => { const { undoes, ...rest } = h; return { ...rest, ...(reason ? { reason } : {}), move: true }; };
export function fleetOp(mode) {
  const by = fleetWriter();
  if (flags.move) fleetFutureTail(by, `${mode} --move`);
  // a fleet park stops the thread responder (kit-103): only once the writer is allowed, and before
  // any return below, so a park with every goal already parked, or a move's marking, stops it too
  if (mode === 'park') { const at = stopResponder(); if (at) out(`stopped the responder (${at})`); }
  // A park or drain is a pause unless it says it is a move (--move): throttling spend, waiting on
  // the owner or on information, a quiet week. Only a move releases the host claim (hostClaimBody).
  const move = !!flags.move;
  const reason = flagStr('reason') ?? (mode === 'park' ? (move ? 'moving the fleet to another machine' : 'paused: only Upkeep runs until fleet unpark') : (move ? 'finishing in-flight work, then moving the fleet to another machine' : 'finishing in-flight work; Upkeep runs'));
  // a --move over a move in force of the same mode extends it: the goals not on it (one added or run
  // again mid-move, Upkeep with them) join its op, so the move stays one op and its bound runs from
  // its first move line. A --move over a pause in force makes that op the move: the goals it holds are
  // marked, and those not on it (Upkeep, run by the owner mid-pause) join it, so Upkeep is never held
  // by an op of its own that the rest of the fleet isn't on
  const inForce = move ? fleetOpInForce() : null;
  const extend = !!(inForce?.fleet && inForce.move && fleetHoldMode(inForce) === mode);
  const overPause = !!(inForce?.fleet && !inForce.move && fleetHoldMode(inForce) === mode);
  const op = extend || overPause ? inForce.fleet : newFleetId();
  const host = os.hostname();
  const changed = [];
  // Upkeep let go by the move it is on because a goal ran or was added mid-move (the fold keeps the move
  // marked on it) goes back on it when the move is extended
  const kept = (g) => isUpkeep(g) && extend && g.hold?.move && goalMode(g) === 'run' && g.hold.fleet === op && !g.hold.staleMove;
  // A move never takes or changes a goal that holds itself (the owner's park, or a drain set by hand):
  // that goal is not running already, it keeps its hold through the move and its undo, and the move
  // holds the rest. So over goals that each hold themselves, a move holds Upkeep alone, a real move.
  const ownHold = (g) => !isUpkeep(g) && !g.hold?.fleet && goalMode(g) !== 'run';
  // the goals a park move leaves draining by their own hold, named in the output (they get no park ruling)
  const leftDraining = () => (move && mode === 'park' ? holdableGoals().filter((g) => ownHold(g) && goalMode(g) === 'drain') : []);
  const leftNote = () => { const l = leftDraining(); return l.length ? `; left as they were, holding themselves: ${l.length} goal(s) drained by hand (${l.slice(0, 5).map((g) => g.id).join(', ')}${l.length > 5 ? ', …' : ''}), which keep draining: their in-flight work finishes, and they get no park ruling` : ''; };
  const changes = (g) => { if (kept(g)) return true; if (move && ownHold(g)) return false; const m = fleetModeOf(g); return !(mode === 'drain' ? m !== 'run' : m === 'park'); };
  // What a --move writes for a goal it doesn't tighten, to put it on the move, or null: a fleet op's
  // hold marked a move (any op in force when anyOp, else this op), and Upkeep under the pause marked on
  // it. A goal's own hold has no op: it stays as it is
  // Upkeep under the marker of an older pause than the op being made the move (the fleet paused again
  // after a goal ran: the goals went on the new op, the marker stayed) moves onto that op, its marker the
  // prior, so the move holds it with the rest of the fleet and the undo puts the marker back
  const moveMark = (g, opId, anyOp) => {
    const h = g.hold;
    if (isUpkeep(g) && h?.fleet && !h.move && opId && h.fleet !== opId && goalMode(g) === 'run' && fleetHoldMode(h) !== 'run') return { mode, reason, fleet: opId, host, move: true, prior: { mode: 'run', fleet: h.fleet, pause: h.pause, ...(h.reason ? { reason: h.reason } : {}) } };
    // and so does Upkeep let go mid-move by an older move (a goal ran, then the fleet paused again: the
    // goals went on the new op, the old move's mark stayed on Upkeep alone): it moves onto the op with
    // that old move's own prior, so the undo puts back what undoing the old move would have, and no
    // second unpark is needed to clear the old mark
    if (isUpkeep(g) && h?.fleet && h.move && opId && h.fleet !== opId && goalMode(g) === 'run') return { mode, reason, fleet: opId, host, move: true, prior: h.prior ?? { mode: 'run' } };
    if (!h || h.move || !h.fleet || !(anyOp || h.fleet === opId)) return null;
    if (isUpkeep(g)) { if (goalMode(g) !== 'run' || fleetHoldMode(h) === 'run') return null; const { pause, undoes, ...rest } = h; return { ...rest, mode: pause, reason, move: true }; }
    return goalMode(g) === 'run' ? null : markMove(h, reason);
  };
  const im = inForce ? fleetHoldMode(inForce) : null;
  // a drain --move over a park op (a pause or a move) can't be one move of the fleet: it would put only
  // the goals running on an op of its own, while the park op keeps the rest and Upkeep (a move the fold
  // never honours). Say the way out, and write nothing
  // (Upkeep counts with the mark of a move it was let go from: resume undoes that op too, one per run)
  const inForceOps = new Set(holdableGoals().filter((g) => g.hold?.fleet && (!isUpkeep(g) || (g.hold.move && g.hold.fleet !== inForce?.fleet))).map((g) => g.hold.fleet));
  const oneOp = inForceOps.size <= 1 && (!inForceOps.size || inForceOps.has(inForce?.fleet));
  const resumeFirst = `run fleet resume first${oneOp ? '' : ' (again until fleet status shows no fleet op in force: each run undoes the newest park and drain)'}, then fleet ${mode} --move`;
  // (a park --move is no way out once the chain in force is past the bound: it would refuse too)
  // (the chain Upkeep stands on, or the one of the op in force, which a park --move would extend)
  // (and a pause in force made over a move still in force: a --move marking that pause joins the move's chain)
  const inForceStarts = move && inForce?.fleet ? moveStartsOf(readLog().holdLines ?? []) : null;
  const chainAt = move ? Math.min(...[moveChainStart(readLog().holdLines ?? []), inForceStarts ? inForceStarts.live(inForce.fleet) : NaN, inForceStarts && inForce.prior?.fleet ? inForceStarts.live(inForce.prior.fleet) : NaN].filter(Number.isFinite)) : Infinity;
  // (a move in force whose period has ended, a goal brought back on it, is past any --move too)
  const endedInForce = !!(move && inForce?.fleet && inForce.move && moveStartsOf(readLog().holdLines ?? []).ended(inForce.fleet));
  const chainPast = endedInForce || Date.now() - chainAt >= UPKEEP_MOVE_STALE_HOURS * 3600000;
  if (move && mode === 'drain' && inForce?.fleet && im === 'park') die(`the fleet is held by ${inForce.fleet} (park${inForce.move ? ', a move' : ', a pause'}), and a drain --move over it can't cover the goals that op parks (a move holds Upkeep only with the rest of the fleet): ${oneOp && !chainPast ? `run fleet park --move (it ${inForce.move ? 'extends' : 'makes'} ${inForce.fleet} the move), or ` : ''}${resumeFirst}`);
  // and any --move that would leave a goal held by another op off the move (it neither tightens it nor
  // marks it) holds nothing, so it is refused the same way: only goals holding themselves stay off it
  const stray = move ? holdableGoals().filter((g) => !isUpkeep(g) && g.hold?.fleet && g.hold.fleet !== op && !changes(g)) : [];
  // (the way out never names a command that would refuse too: with more than one op in force, only
  // fleet resume does, which undoes the newest park and drain each time it runs)
  if (stray.length) {
    const ops = [...new Set(stray.map((g) => g.hold.fleet))];
    die(`a ${mode} --move would leave ${stray.length} goal(s) held by ${ops.join(', ')} off the move (${stray.slice(0, 5).map((g) => g.id).join(', ')}${stray.length > 5 ? ', …' : ''}), and a move holds Upkeep only with the rest of the fleet: ${oneOp && !chainPast && im && im !== mode ? `run fleet ${im} --move (it ${inForce.move ? 'extends' : 'makes'} ${inForce.fleet} the move), or ` : ''}${resumeFirst}`);
  }
  // What the command writes, planned before anything is: the goals it tightens, then (a --move) the rest
  // of the fleet joining the move, or (nothing to tighten) the held fleet marked a move
  const plan = [];
  for (const g of holdableGoals()) {
    if (!changes(g)) continue;
    const cur = g.hold ?? { mode: 'run' };
    // Upkeep let go mid-move by an older move (its mark kept) takes that move's own prior, as the re-point
    // in moveMark does: the undo then leaves no mark of the old move behind, and the chain is kept by
    // moveStartsOf, which reads the move Upkeep stands on as the line is written
    const prior = isUpkeep(g) && move && cur.move && cur.mode === 'run' && cur.fleet && cur.fleet !== op ? cur.prior ?? { mode: 'run' } : { mode: cur.mode, ...(cur.reason ? { reason: cur.reason } : {}), ...(cur.fleet ? { fleet: cur.fleet } : {}), ...(cur.pause ? { pause: cur.pause } : {}) };
    // a pause is marked on Upkeep, which keeps running (upkeepHoldRead); a move holds it, and Upkeep let
    // go by its move mid-move goes back on it as it was
    const { pause: kp, undoes: ku, ...keptRest } = cur;
    const hold = kept(g) ? { ...keptRest, mode: kp, move: true } : isUpkeep(g) && !move ? { mode: 'run', pause: mode, reason, fleet: op, host, prior } : { mode, reason, fleet: op, host, ...(move ? { move: true } : {}), prior };
    plan.push([g, hold]);
  }
  const tightened = plan.length;
  // the rest of the fleet joins the move: over a pause, the goals it holds are marked a move, under
  // the same op, and so is Upkeep running under the pause marked on it
  // a pause already in force becomes a move with --move: mark each held goal's hold a move (same op),
  // so the claim is released, without unparking and re-sending the park rulings (each fleet op's hold
  // marked: Upkeep's pause marker becomes the move's hold; an undo's mark is not copied, or the fold
  // reads the line as an undo; a goal's own hold has no op, and stays as it is)
  if (move) {
    for (const g of holdableGoals()) {
      if (plan.some(([x]) => x === g)) continue;
      const h = tightened ? moveMark(g, op, false) : moveMark(g, inForce?.fleet ?? null, true);
      if (h) plan.push([g, h]);
    }
    // The bound, read once (moveChainStart) over the lines this would write: a move holds Upkeep only
    // within UPKEEP_MOVE_STALE_HOURS of the first move of the chain it joins (the moves still in force it
    // is made over, a mark kept on Upkeep included). A chain already past it can't hold Upkeep, whichever
    // op this writes or marks, so the command refuses, writing nothing, rather than print a move that
    // holds nothing; with no move in force the chain starts here, afresh
    const at = nowIso();
    const sim = [...(readLog().holdLines ?? []), ...plan.map(([g, hold]) => ({ op: 'set', type: 'goal', id: g.id ?? 'upkeep', at, hold, ...(g.id ? { __id: g.id } : {}), ...(isUpkeep(g) ? { __upkeep: true } : {}) }))];
    const cs = moveChainStart(sim, Date.parse(at));
    if (!(Date.parse(at) - cs < UPKEEP_MOVE_STALE_HOURS * 3600000)) {
      const root = Number.isFinite(cs) ? moveStartsOf(sim).periods.find((p) => p.first === cs)?.op ?? op : null;
      // an ended move a goal was brought back on: no --move reopens it (review 24 F1)
      const gone = !root ? [op, inForce?.fleet].find((x) => x && moveStartsOf(sim).ended(x)) : null;
      if (gone) die(`the move ${gone} has ended (its last hold was undone or let go), and a goal brought back is on it still: an ended move never holds Upkeep again, so a ${mode} --move can't reopen it: ${resumeFirst}`);
      die(root ? `the move ${root} has stood past the kit's ${UPKEEP_MOVE_STALE_HOURS}-hour bound (from ${new Date(cs).toISOString()}), and a ${mode} --move now joins its chain, so it can't hold Upkeep (a move holds Upkeep only within ${UPKEEP_MOVE_STALE_HOURS} hours of the first move of a chain still in force): ${resumeFirst}` : `a ${mode} --move here would not put Upkeep on a move, so it would hold nothing: ${resumeFirst}`);
    }
  }
  // A --move that exits 0 holds Upkeep (review 26/27 F1): the log is folded with the lines this would
  // write, dated as appendLog will, and if Upkeep would still run (a line dated ahead of the clock sorts
  // after them, say), it refuses, writing nothing, and names why
  if (move) {
    const why = moveHoldsNothing(plan, by);
    if (why) die(`a ${mode} --move here would not hold Upkeep: ${why}. Nothing was written. ${why.includes('ahead of this machine') ? "Check this machine's clock (date -u); a line written ahead by hand comes out of the live log by hand, then" : 'Then'} ${resumeFirst}`);
  }
  const wroteLines = [];
  // a line written now that the log sets aside (a line dated after now sorts after it: the owner's undo
  // from a file ending in a line dated ahead, say) changed nothing: say so, with why (b35 note 1)
  const asideWarn = () => { dropLogCache(); const ig = readLog().ignored; for (const w of wroteLines) { const i = ig.find((x) => x.line.id === w.id && x.line.at === w.at); if (i) out(`warn: the line written for ${w.id} (${w.at}) was set aside, so it changed nothing: ${i.why}. A line dated after this machine's clock sorts after it (log-check names each line dated ahead): check the clock (date -u), and run this again once the clock has passed it`); } };
  for (const [g, hold] of plan.slice(0, tightened)) { wroteLines.push(writeHold(g, hold, by)); changed.push(isUpkeep(g) ? 'upkeep' : g.id); }
  if (tightened) for (const [g, hold] of plan.slice(tightened)) { wroteLines.push(writeHold(g, hold, by)); changed.push(isUpkeep(g) ? 'upkeep' : g.id); }
  if (!tightened && move) {
    const marked = [];
    for (const [g, hold] of plan) { wroteLines.push(writeHold(g, hold, by)); marked.push(isUpkeep(g) ? 'upkeep' : g.id); }
    if (!marked.length) return out(`every goal is already held as a move; nothing to do${leftNote()}`);
    asideWarn();
    if (by === 'supervisor') { hostCheck(); appendLog({ type: 'act', decision: citing(), class: `fleet-${mode}`, what: `marked the held fleet on ${host} a move: ${reason}`, refs: marked.filter((x) => x !== 'upkeep'), reversible: true }, 'supervisor'); }
    out(`marked the held fleet a move: ${marked.length} goal(s)${marked.includes('upkeep') ? ', Upkeep included (a move holds it)' : ''}${leftNote()}; this machine releases its claim`);
    // the pause left Upkeep running, so its chore sessions were never told: a park move parks them now
    if (mode === 'park' && marked.includes('upkeep')) {
      if (by === 'supervisor') { const sent = sendParkRulings({ goal: upkeepOrVirtual() }); out(sent.length ? `told ${sent.join(', ')} (Upkeep's) to commit, push, write a handoff and park` : 'no running Upkeep session to tell'); }
      else nudgeSupervisor(`[devteam fleet park --move from owner] Upkeep is parked for the move: send its sessions the park ruling (goal park-sessions upkeep), then fleet status`);
    }
    return out('then: fleet status until it says "ready to move" (it lists what is left, and the new machine\'s checklist)');
  }
  if (!changed.length) return out(`every goal is already ${mode === 'park' ? 'parked' : 'draining or parked'}; nothing to do`);
  // only a move releases the claim, so the machine it moves to may take it over; a pause keeps it here
  asideWarn();
  if (by === 'supervisor') hostCheck();
  if (by === 'supervisor') appendLog({ type: 'act', decision: citing(), class: `fleet-${mode}`, what: `${mode === 'park' ? 'parked' : 'drained'} the fleet on ${host} (${op})${move ? ' to move it' : ''}: ${reason}`, refs: changed.filter((x) => x !== 'upkeep'), reversible: true }, 'supervisor');
  out(`${extend ? 'extended the move' : overPause ? 'made the pause a move' : mode === 'park' ? 'parked the fleet' : 'draining the fleet'} (${op}): ${move ? changed.length : changed.filter((x) => x !== 'upkeep').length} goal(s) set to ${mode}${move ? (changed.includes('upkeep') ? ', Upkeep included (a move holds it)' : '') : '; Upkeep keeps running (its chores, fix tickets, duties, sensors and incident response are never paused, the owner\'s 2026-11-30 ruling)'}${leftNote()}; nothing new starts for ${move ? 'any goal' : 'the owner\'s goals'} until fleet un${mode}`);
  if (mode === 'park') {
    if (by === 'supervisor') {
      const sent = sendParkRulings();
      out(sent.length ? `told ${sent.join(', ')} to commit, push, write a handoff and park` : 'no running worker or planner to tell');
      out("next: once every session is parked, write your own handoff (what you were in the middle of, what you are waiting on, what you told the owner you would do, and anything from your agent's own memory the next supervisor needs: owner rules belong in knowledge) and push it: devteam.mjs handoff --supervisor, the note on stdin");
    } else nudgeSupervisor(`[devteam fleet park ${op} from owner] send the park rulings (goal park-sessions --all), write your handoff and land it, then fleet status`);
  } else {
    out(move ? 'in-flight work carries on and merges; fleet status says "ready to move" once nothing is running' : 'in-flight work carries on and merges; nothing new starts until fleet undrain');
    if (by !== 'supervisor') nudgeSupervisor(`[devteam fleet drain ${op} from owner] start nothing new; let in-flight work finish and merge`);
  }
  out(move ? 'then: fleet status until it says "ready to move" (it lists what is left, and the new machine\'s checklist)' : `a pause on this machine, not a move: it keeps supervising here. To move machines, fleet ${mode} --move (supervisor.md §12)`);
}
// Why the fleet's lines plus a --move's planned ones (plan: [goal, hold] in write order) would leave
// Upkeep running, or null when Upkeep would be held. Read by the fold itself, over a copy of the log.
export function moveHoldsNothing(plan, by) {
  const file = logFileFor(by, 'goal');
  const base = readLog().lines.map((l) => structuredClone(l));
  const tail = base.filter((l) => l.__file === file).reduce((m, l) => (l.at > m ? l.at : m), '');
  let t = Math.max(Date.now(), tail ? Date.parse(tail) + 1 : 0);
  const sim = [];
  let upId = upkeepGoal()?.id ?? null;
  if (!upId && plan.some(([g]) => isUpkeep(g))) { upId = 'g-00000000-000000000-sim'; sim.push({ v: 1, id: upId, type: 'goal', op: 'new', at: new Date(t++).toISOString(), by, kind: 'upkeep', title: 'Upkeep', __file: file, __line: 1e9 }); }
  for (const [g, hold] of plan) sim.push({ v: 1, id: isUpkeep(g) ? upId : g.id, type: 'goal', op: 'set', at: new Date(t++).toISOString(), by, hold: structuredClone(hold), __file: file, __line: 1e9 + sim.length });
  const r = fold([...base, ...sim]);
  const up = [...r.objects.values()].find((o) => o.type === 'goal' && o.kind === 'upkeep');
  if (up && (up.hold?.mode ?? 'run') !== 'run') return null;
  const ahead = base.filter((l) => l.type === 'goal' && Date.parse(l.at) - Date.now() > UPKEEP_MOVE_SKEW_MS);
  const said = r.ignored.filter((i) => up && i.line.id === up.id && i.line.__line >= 1e9).at(-1)?.why;
  return [said ?? 'Upkeep would still run', ahead.length ? `${ahead.length} goal line(s) dated ahead of this machine's clock sort after anything written now (${ahead.slice(0, 3).map((l) => `${l.__file}:${l.__line} ${l.id} at ${l.at}`).join(', ')}${ahead.length > 3 ? ', …' : ''})` : ''].filter(Boolean).join('; and ');
}
// Everything the move needs, checked, then the new machine's checklist. Writes nothing.
// A whole fleet parked or drained can move: parked sessions carry their work in git with a handoff
// note, and a drained fleet has nothing in flight at all.
export function fleetStatus() {
  const s = loadSettings();
  const legacy = draining();
  const fm = legacy ? 'park' : fleetMode();
  const op = fleetOpInForce();
  const since = legacy ? legacy.created_at : op ? fleetAt(op.fleet) : null;
  const d = fm ? { id: legacy?.id ?? op?.fleet ?? 'holds', created_at: since } : null;
  // Every repo link, and whether this machine can read it (a view: never fails on one it can't).
  const repoLinks = Object.entries(s.links ?? {}).filter(([, l]) => LINK_KINDS[l?.kind]?.hostsComponents);
  const readableLinks = repoLinks.filter(([id]) => repoReadable(id)).map(([id]) => repo(id));
  // another repo's fetch failing is a blocker: its sessions' pushed state would be read from a stale origin
  // home's too (kit-339): with no prompt and a deadline, and a failure said, never a check that reads as done;
  // and how to clear it (kit-341): the fetch can't prompt, so a key or a password it needed gets the agent and
  // the saved login; every failure gets a fetch from a terminal, which shows why and clears the rest
  const fetchFails = [];
  let fetchError = null;
  if (!flags['no-fetch'] && commonDir) {
    if (git(['config', '--get', 'remote.origin.url'], mainRoot)) {
      const f = hostNet(['fetch', '--quiet', 'origin']);
      const needsLogin = f.status !== null && /Permission denied \(publickey|could not read (Username|Password)|Authentication failed|passphrase/i.test(f.err);
      const clear = needsLogin ? "The fetch can't prompt: load the ssh key into an agent (ssh-add) or save an https login (a git credential helper), or run git fetch origin in a terminal, then check again" : 'Run git fetch origin in a terminal to see why, then check again';
      if (f.status !== 0) fetchFails.push(fetchError = `home: could not fetch origin: ${f.status === null ? 'timed out' : redactUrl(firstLine(f.err)) || `exit ${f.status}`}; what its sessions pushed is unchecked. ${clear}`);
    }
    for (const R of readableLinks) {
      if (R.git(['config', '--get', 'remote.origin.url'], R.root) === null) continue;
      const f = gitRun(['fetch', '--quiet', 'origin'], R.root);
      if (f.status !== 0) fetchFails.push(`${R.name}: could not fetch origin: ${redactUrl(firstLine(f.err)) || `exit ${f.status}`}; what its sessions pushed is unchecked`);
      R.resetCaches();
    }
  }
  setMainRefCache((undefined));
  const main = mainRef();
  const blockers = [...fetchFails];
  const warnings = [];
  // a move is what fleet status checks for, and only --move holds Upkeep, so that is the advice; but a
  // --move joining a chain past the bound refuses (moveChainStart), so then the advice is to end it first
  // (and so is a move in force whose period has ended: a goal brought back on it reopens nothing)
  const endedOp = fleetOpInForce()?.move && moveStartsOf(readLog().holdLines ?? []).ended(fleetOpInForce().fleet);
  const chainStale = endedOp || Date.now() - moveChainStart(readLog().holdLines ?? []) >= UPKEEP_MOVE_STALE_HOURS * 3600000;
  const afresh = (m) => `the move chain in force is past the kit's 6-hour bound, so a --move can't hold Upkeep: run fleet resume (until fleet status shows no fleet op in force), then fleet ${m} --move`;
  if (!fm) blockers.push(`the fleet is neither parked nor drained (${holdableGoals().filter((g) => fleetModeOf(g) === 'run').map((g) => (isUpkeep(g) ? 'Upkeep' : `"${g.title}"`)).join(', ')} still running): ${chainStale ? afresh('park') : fleetOpInForce()?.move ? `run fleet ${fleetHoldMode(fleetOpInForce())} --move (it extends ${fleetOpInForce().fleet} to the goals not on it)` : 'run fleet park --move or fleet drain --move first'}`);
  // a pause leaves Upkeep running (UPKEEP_NEVER_PAUSED), so its chores could start mid-move: a move holds it
  else if (!legacy && goalMode(upkeepOrVirtual()) === 'run' && !upkeepOrVirtual().hold?.move) blockers.push(`the fleet is ${fm === 'park' ? 'parked' : 'drained'} as a pause, and Upkeep runs through a pause: to move, fleet ${fm} --move (it holds Upkeep too)`);
  // past the bound (or let go mid-move), the move stands but Upkeep runs: its chores could start mid-move
  else if (!legacy && goalMode(upkeepOrVirtual()) === 'run') blockers.push(upkeepOrVirtual().hold?.staleMove || chainStale
    ? `Upkeep runs again: the move ${op?.fleet ?? ''} is past the kit's 6-hour bound, so its chores and fix tickets may start here mid-move. Finish now with what is left, or end it and move afresh: fleet un${fm} (it undoes the move; fleet resume until fleet status shows no fleet op in force), then fleet ${fm} --move`
    : `Upkeep runs: a goal joined the fleet mid-move, off the move, so the move no longer holds Upkeep: run fleet ${fm} --move (it extends ${op?.fleet ?? 'the move'} to the goals not on it)`);

  const sessions = liveSessions().map((x) => {
    const phase = lastPhaseOf(x.name);
    // a session in a repo this machine can't read: one blocker that says what to clone where
    if (!x.readable) {
      const l = ownEntry(s.links, x.repoName);
      const p = `its repo ${x.repoName} has no checkout here, or the wrong one: ${LINK_KINDS[l?.kind]?.fixHint(l, x.repoName) ?? `no repo link "${x.repoName}"`}`;
      blockers.push(`${x.name}: ${p}`);
      return { name: x.name, role: x.role, branch: x.branch, repo: x.repoName, readable: false, parked: phase?.to === 'parked', phase: phase?.to ?? null, problems: [p] };
    }
    // its branch, remote and handoff in its own repo (home's for a home ticket or a planner)
    const R = x.repo;
    const cause = phase?.to === 'parked' ? parkCauseAt(x.name, phase.created_at) : null;
    const local = R.resolveCommit(`refs/heads/${x.branch}`);
    const remote = R.resolveCommit(`refs/remotes/origin/${x.branch}`);
    const dirty = fs.existsSync(x.wt) ? workLines(git(['status', '--porcelain'], x.wt)) : [];
    const hc = remote ? handoffCommit(`refs/remotes/origin/${x.branch}`, x.name, R) : null;
    const handoffAt = hc ? hc.at : remote && R.git(['cat-file', '-e', `${remote}:${x.handoff}`]) !== null ? R.git(['log', '-1', '--format=%cI', remote, '--', x.handoff]) : null;
    const r = {
      name: x.name, role: x.role, branch: x.branch, ...(x.repoName === 'home' ? {} : { repo: x.repoName, readable: true }),
      parked: phase?.to === 'parked', phase: phase?.to ?? null,
      pushed: !!remote && (!local || local === remote), local, remote,
      clean: !dirty.length, uncommitted: dirty.slice(0, 20),
      handoff: !!handoffAt && (!cause || Date.parse(handoffAt) >= Date.parse(cause.at) - 60000), handoff_path: x.handoff, handoff_at: handoffAt,
      // suspended (suspend_idle_minutes): not parked, and not running either until a line wakes it
      ...(!(phase?.to === 'parked') && sessionSuspended(x.name) ? { suspended: true } : {}),
    };
    const asleep = r.suspended ? ': it is suspended, and accounts-tick wakes it to obey the park ruling sent to it (goal park-sessions --all sends one)' : '';
    r.problems = [
      !r.parked && (fm === 'drain' ? `still running (phase ${r.phase ?? 'none'}${r.suspended ? ', suspended' : ''}): a drain finishes in-flight work; wait for it to merge, or fleet park to stop it now` : `not parked (phase ${r.phase ?? 'none'})${asleep}`),
      !remote ? `${x.branch} is not on origin: push it` : !r.pushed && `${x.branch} here (${local.slice(0, 12)}) is not what origin has (${remote.slice(0, 12)}): push it`,
      !r.clean && `${dirty.length} uncommitted change(s) in its worktree`,
      r.parked && !r.handoff && (handoffAt ? 'its handoff on origin is older than the park that stopped it' : `no handoff commit on origin/${x.branch} (devteam.mjs handoff in its worktree)`),
      ...recordsParkProblems(x),
    ].filter(Boolean);
    for (const p of r.problems) blockers.push(`${x.name}: ${p}`);
    return r;
  });

  // The live log has landed when every live file is on main as it is here. The one line that can't
  // land first is the act of merging the log itself (merge --chore log logs it after the merge):
  // git keeps that merge, so the line may stay behind.
  const live = liveLogDir();
  // of outside/, only what log-sync carries: an outside writer's files
  const files = [...(fs.existsSync(live) ? fs.readdirSync(live).filter((f) => f.endsWith('.jsonl') && !isPlanFile(f)).sort() : []), ...outsideDirs()[0].filter((f) => writerOfFile(f))];
  const unlanded = [];
  let leftBehind = 0;
  const logMerge = (l) => { try { const o = JSON.parse(l); return o.type === 'act' && o.class === 'merge-chore' && /^merged chore-log at /.test(o.what ?? ''); } catch { return false; } };
  for (const f of files) {
    let text = readText(path.join(live, f)) ?? '';
    text = text.slice(0, text.lastIndexOf('\n') + 1);
    if (!text) continue;
    const shown = main && projectInRepo ? git(['show', `${main}:${projectRel}/log/${f}`]) : null;
    const landed = shown === null ? '' : `${shown}\n`;
    if (landed.startsWith(text)) continue;
    const have = new Set(landed.split('\n'));
    const extra = text.split('\n').filter((l) => l && !have.has(l));
    if (writerOfFile(f) === 'supervisor' && extra.every(logMerge)) { leftBehind += extra.length; continue; }
    unlanded.push({ file: f, lines: extra.length });
  }
  if (unlanded.length) blockers.push(`the live log is not on ${s.main_branch} yet (${unlanded.map((u) => `${u.file}: ${u.lines} line(s)`).join(', ')}): run log-sync, then merge --chore log`);

  // Spend is read from each harness's session logs on this machine: observe it before the log
  // lands. The supervisor's own session spends while it checks; what it spends after its last
  // observe-spend stays behind, so that is a warning, not a blocker.
  const pending = new Map();
  for (const it of spendItems().filter((x) => !x.logged)) pending.set(it.who, (pending.get(it.who) ?? 0) + it.usd);
  const spendOthers = [...pending].filter(([who]) => who !== 'supervisor').map(([who, usd]) => ({ who, usd: +usd.toFixed(2) }));
  if (spendOthers.length) blockers.push(`spend not yet in the log for ${spendOthers.map((x) => x.who).join(', ')}: run observe-spend, then log-sync and merge --chore log`);
  const supUsd = +(pending.get('supervisor') ?? 0).toFixed(2);
  if (supUsd) warnings.push(`the supervisor's own spend since its last observe-spend ($${supUsd}) stays in this machine's harness logs unless you observe-spend and land the log once more`);

  // The owner's review results live in run/questions until review result --commit puts them in their PR.
  const uncommitted = [];
  for (const q of questions().filter((x) => x.kind === 'review' && x.review && x.status === 'answered' && !x.declined && x.result?.sha256)) {
    const ticket = q.review.ref?.startsWith('ticket/') ? q.review.ref.slice('ticket/'.length) : null;
    const rels = [reviewResultRel(q.id, ticket), reviewResultRel(q.id, null)];
    const refs = [main, `refs/remotes/origin/${q.review.ref}`].filter((r) => r && resolveCommit(r));
    if (!refs.some((r) => rels.some((rel) => git(['cat-file', '-e', `${r}:${rel}`]) !== null))) uncommitted.push({ id: q.id, ref: q.review.ref, path: rels[0] });
  }
  for (const u of uncommitted) blockers.push(`the owner's review result ${u.id} is only in run/questions: in ${u.ref}'s worktree, review result ${u.id} --commit, then commit and push it`);
  const qdir = path.join(runDir, 'questions');
  const drafts = (fs.existsSync(qdir) ? fs.readdirSync(qdir) : []).filter((qid) => fs.existsSync(path.join(qdir, qid, 'draft.json')) && logGet(qid)?.type === 'question' && questionView(logGet(qid)).status === 'open');
  for (const qid of drafts) blockers.push(`the owner's saved draft of review ${qid} is only in run/questions: ask the owner to answer it (or send it back) before the move`);

  // The supervisor's handoff, on main, written since the drain; and nothing the agents keep outside
  // the repo changed after it (what the next supervisor needs from it is folded into the handoff).
  const sh0 = d ? supervisorHandoff(d.created_at ?? null) : null;
  const handoffOk = !!sh0;
  if (d && !handoffOk) blockers.push(`no supervisor handoff since the fleet ${fm}: write it and push it (devteam.mjs handoff --supervisor, the note on stdin)`);
  const memory = harnessMemoryFiles();
  const newer = handoffOk ? memory.filter((m) => m.mtime > Date.parse(sh0.at)) : [];
  if (newer.length) blockers.push(`agent memory outside the repo changed after the supervisor's handoff landed (${newer.map((m) => path.basename(m.path)).join(', ')}): fold what the next session needs into knowledge or the handoff, and land it again`);

  // Nothing else of value only here: files put in run/ by hand, and worktrees with work not on the remote.
  // run/recurring/ is the recurring runner's (its lock, tails and log): named here, as a fresh
  // process may not have run the runner's code that names it
  runPath('recurring');
  // and a file in run/log/outside/ that is no outside writer's, which log-sync leaves behind (named as a path in run/)
  const loose = [...(fs.existsSync(runDir) ? fs.readdirSync(runDir) : []).filter((f) => !RUN_KNOWN.has(f) && !f.endsWith('.lock')), ...outsideDirs()[0].filter((f) => !writerOfFile(f)).map((f) => `log/${f}`)];
  if (loose.length) blockers.push(`files in run/ the kit didn't make, which don't move: ${loose.join(', ')}: move what matters into ${projectRel}/ (a chore) and delete the rest`);
  // a check running now would be cut off by the move, its checkout and lock left behind
  const rl = recurringLock.read();
  if (recurringLock.live(rl)) blockers.push(`a recurring check is running (runner pid ${rl.pid}${rl.current?.name ? `, ${rl.current.name}` : ''}): wait for it to finish before the move`);
  const wtRoot = path.join(mainRoot, '.worktrees');
  const strays = [];
  for (const n of fs.existsSync(wtRoot) ? fs.readdirSync(wtRoot) : []) {
    const at = path.join(wtRoot, n);
    if (sessions.some((x) => x.name === n) || !fs.statSync(at).isDirectory()) continue;
    if (!fs.existsSync(path.join(at, '.git'))) { strays.push(`${n} (not a git worktree)`); continue; }
    const dirty = workLines(git(['status', '--porcelain'], at)).length;
    const unpushed = Number(git(['rev-list', '--count', 'HEAD', '--not', '--remotes'], at) ?? 0);
    if (dirty || unpushed) strays.push(`${n} (${[dirty && `${dirty} uncommitted`, unpushed && `${unpushed} commit(s) on no remote`].filter(Boolean).join(', ')})`);
  }
  if (strays.length) blockers.push(`worktrees holding work that isn't on the remote: ${strays.join('; ')}: push or land it, or remove the worktree`);
  // in every repo this machine can read: home's branches as before, another repo's named <repo>:<branch>
  const unpushedIn = (R) => (R.git(['for-each-ref', '--format=%(refname:short)', 'refs/heads']) ?? '').split('\n').filter(Boolean)
    .filter((b) => Number(R.git(['rev-list', '--count', b, '--not', '--remotes']) ?? 0) > 0 && cherryPlus(R.git(['cherry', R.mainRef() ?? 'HEAD', b])) > 0);
  const unpushedBranches = [...unpushedIn(repo('home')), ...readableLinks.flatMap((R) => unpushedIn(R).map((b) => `${R.name}:${b}`))];
  if (unpushedBranches.length) warnings.push(`local branches with commits on no remote (squash-merged ones show here too): ${unpushedBranches.join(', ')}: push any that still matter`);
  if ((git(['stash', 'list']) ?? '').trim()) warnings.push('git stash has entries; they stay here: commit what matters to a branch and push it');

  // What moves on its own (open PRs with the forge, owner questions with the log), listed so nothing surprises.
  const openQs = questions().filter((q) => q.status === 'open').map((q) => ({ id: q.id, question: q.question }));
  let prs = null;
  if (s.forge !== 'git') {
    prs = homePrList('open', 'number,title,headRefName,url');
    if (prs === null) warnings.push('gh could not list the open PRs');
  } else {
    prs = prTexts().map(({ headRefName, title }) => ({ headRefName, title }));
    if (prs.length) warnings.push(`forge is git: the PR text for ${prs.map((p) => p.headRefName).join(', ')} is only in run/pr here; copy run/pr/ to the new machine`);
  }
  // each repo link on GitHub lists its own (forge git PR text is in home's run/pr, above)
  for (const R of readableLinks.filter((x) => x.settings.forge !== 'git')) {
    let theirs = null;
    try { theirs = JSON.parse(R.gh(['pr', 'list', '--state', 'open', '--json', 'number,title,headRefName,url']) ?? 'null'); } catch { theirs = null; }
    if (theirs === null) warnings.push(`gh could not list ${R.name}'s open PRs`);
    else prs = [...(prs ?? []), ...theirs.map((p) => ({ ...p, headRefName: `${R.name}:${p.headRefName}` }))];
  }

  // Every repo link: where its checkout is here. Only with repo links, so a single-repo
  // project's JSON and text are as before.
  const repos = repoLinks.map(([id, l]) => {
    const at = linkLocation(id);
    const readable = repoReadable(id);
    if (!readable) blockers.push(`${id}: ${LINK_KINDS[l.kind].fixHint(l, id)}`);
    return { id, remote: redactUrl(l.remote), path: at, found: fs.existsSync(at), readable };
  });
  const checklist = moveChecklist(s, memory);
  const ready = !blockers.length;
  const parity = ready ? parityPrint() : null;
  const recovery = supervisorRecovery(supervisorSessionId());
  // which machine supervises this repo (origin's claim): the one a move hands over
  const host = hostHolder({ fetch: !flags['no-fetch'] });
  if (fm && host.holder?.mine && !host.holder.fleet) warnings.push(`the claim on origin doesn't say this fleet is ${fm === 'park' ? 'parked' : 'drained'} yet (it couldn't be written), so the new machine waits until it lapses, 45 minutes after this one was last seen: run fleet ${fm} again once origin answers`);
  // whether the kit starts ready work by itself here (auto_start_ready), and what its last tick said
  const auto = autoStartState();
  const autoStart = { mode: autoStartMode(s.auto_start_ready), ...(autoStartProblem(s.auto_start_ready) ? { problem: autoStartProblem(s.auto_start_ready) } : {}), last_tick: Number.isFinite(auto?.at) ? new Date(auto.at).toISOString() : null, idle: typeof auto?.idle === 'string' ? auto.idle : null };
  // in the JSON only when set, so a project that never set it reads as before (G1)
  const r = { parity, ...(s.auto_start_ready !== undefined && s.auto_start_ready !== AUTO_START_DEFAULT ? { auto_start: autoStart } : {}), ...(host.holder ? { host: host.holder } : {}), supervisor_handoff: sh0 ? { at: sh0.at, current: handoffOk } : null, fleet: fm ? { mode: fm, op: op?.fleet ?? legacy?.id ?? null, at: since, host: legacy ? drainHost(legacy) : op?.host ?? null, reason: legacy ? drainReason(legacy) : op?.reason ?? null } : null, sessions, log: { landed: !unlanded.length, unlanded, left_behind: leftBehind }, spend: { unobserved: spendOthers, supervisor_usd: supUsd }, reviews: { uncommitted, drafts }, open_prs: prs ?? [], open_questions: openQs, ...(repoLinks.length ? { repos } : {}), blockers, warnings, ready, checklist, ...(recovery ? { recovery } : {}), ...(fetchError ? { fetch_error: fetchError } : {}) };
  // only when a goal waits or is stuck: a fleet with neither prints what it printed before (G1)
  const gm = goalMoveCounts();
  if (gm && (gm.stalled || gm.waiting)) r.goal_moves = gm;
  if (flags.json) return json(r);
  if (r.recovery) out(`recovery (to bring the supervisor back, from the main checkout): ${r.recovery}`);
  if (r.goal_moves) out(`goals: ${r.goal_moves.stalled} stalled${r.goal_moves.roots.length ? ` (stuck roots: ${r.goal_moves.roots.slice(0, 5).join(', ')}${r.goal_moves.roots.length > 5 ? ', …' : ''})` : ''}, ${r.goal_moves.waiting} waiting in line`);
  out(fm ? `${fm === 'park' ? 'parked' : 'draining'}${since ? ` since ${since}` : ''} (${r.fleet.op ?? 'every goal held one by one'}${r.fleet.host ? `, on ${r.fleet.host}` : ''})${r.fleet.reason ? `: ${r.fleet.reason}` : ''}` : 'neither parked nor drained');
  out(host.words);
  out(`auto-start: ${autoStart.mode === 'off' ? 'off (the supervisor starts every ticket)' : `on, ${autoStart.mode} (the kit starts ready work when there is room)`}${autoStart.problem ? `; ${autoStart.problem}` : ''}${autoStart.mode !== 'off' && autoStart.idle ? `; last tick: ${autoStart.idle}` : ''}`);
  out(`\nsessions:${sessions.length ? '' : ' none'}`);
  for (const x of sessions) out(x.readable === false ? `  ${x.name.padEnd(28)} ${x.parked ? 'parked' : `NOT PARKED (${x.phase ?? '-'})`}  ${x.repo}: NO CHECKOUT HERE` : `  ${x.name.padEnd(28)} ${x.parked ? 'parked' : fm === 'drain' ? `STILL RUNNING (${x.phase ?? '-'}${x.suspended ? ', suspended' : ''})` : `NOT PARKED (${x.phase ?? '-'}${x.suspended ? ', suspended' : ''})`}  ${x.pushed ? 'pushed' : 'NOT PUSHED'}  ${x.clean ? 'clean' : 'UNCOMMITTED'}  ${x.handoff ? 'handoff' : 'NO HANDOFF'}${x.repo ? `  (${x.repo})` : ''}`);
  if (repoLinks.length) { out('\nrepos:'); for (const x of repos) out(`  ${x.id.padEnd(28)} ${x.remote} at ${x.path}  ${x.readable ? 'found' : x.found ? 'WRONG CHECKOUT' : 'MISSING'}`); }
  out(`\nlog: ${unlanded.length ? `not landed (${unlanded.map((u) => u.file).join(', ')}): run log-sync, then merge --chore log` : `on ${s.main_branch}`}${leftBehind ? " (the log's own merge act stays behind; git keeps the merge)" : ''}`);
  out(`spend: ${spendOthers.length ? `not yet observed for ${spendOthers.map((x) => `${x.who} $${x.usd}`).join(', ')}` : 'observed up to now'}${supUsd ? `; the supervisor's own $${supUsd} since its last observe-spend` : ''}`);
  out(`review results: ${uncommitted.length ? uncommitted.map((u) => `${u.id} not committed to ${u.ref}`).join('; ') : 'all in their PRs'}${drafts.length ? `; drafts that won't move: ${drafts.join(', ')}` : ''}`);
  out(`open PRs (they stay on the forge): ${prs?.length ? prs.map((p) => `${p.number ? `#${p.number} ` : ''}${p.headRefName}`).join(', ') : prs === null ? 'unknown' : 'none'}`);
  out(`open owner questions (they move with the log): ${openQs.length ? openQs.map((q) => `${q.id} "${q.question.slice(0, 60)}"`).join('; ') : 'none'}`);
  if (blockers.length) { out('\nleft to do:'); for (const b of blockers) out(`  - ${b}`); }
  if (warnings.length) { out('\nwarnings:'); for (const w of warnings) out(`  - ${w}`); }
  if (fm && !movingFleet()) out(`\n${fm === 'park' ? 'parked' : 'draining'} as a pause on this machine, not a move (its claim stays here); to move it, ${op ? `fleet ${fm} --move` : `make it a fleet op first (fleet unpark, or the owner lifts each goal's own hold), then fleet ${fm} --move`}`);
  out(`\nready to move: ${ready ? 'yes' : 'no'}`);
  if (parity) out(`parity: ${parity.hash} (${parity.lines} log entries). fleet un${fm} on the new machine prints its own before it writes anything; they match when the move is 1:1. Stop now: anything you log from here on stays on this machine.`);
  out('\nnew-machine checklist:');
  checklist.forEach((c, i) => out(`  ${i + 1}. ${c}`));
}

// The new machine's steps, from the settings and the log: what git doesn't carry.
export function moveChecklist(s, memory = []) {
  const url = redactUrl(git(['remote', 'get-url', 'origin']) ?? '<the repo>');
  const pins = ['.tool-versions', '.nvmrc', '.node-version'].filter((f) => fs.existsSync(path.join(mainRoot, f)));
  const agent = (s.agent_command ?? '').trim().split(/\s+/)[0] || 'the agent CLI';
  const keys = new Map();
  const commands = new Set();
  for (const q of questions()) for (const x of q.secrets ?? []) {
    let k;
    try { k = parseSink(x.sink, { soft: true }); } catch { continue; }
    if (k.type === 'file') keys.set(k.file, `${k.file} (where ${x.name} was posted)`);
    else if (k.type === 'rails-credentials') { const f = k.env === 'default' ? 'config/master.key' : `config/credentials/${k.env}.key`; if (fs.existsSync(path.join(mainRoot, f))) keys.set(f, `${f} (decrypts the ${k.env} Rails credentials)`); }
    else if (k.type === 'sops') keys.set(`sops:${k.file}`, `the SOPS key (age or PGP) that decrypts ${k.file}`);
    else if (k.type === 'stdin') commands.add(k.argv.slice(0, 2).join(' '));
  }
  const files = (s.worktree_files ?? []).filter((f) => !keys.has(f));
  // each repo link cloned where its path says (its checkout's own origin when it is here)
  const siblings = Object.entries(s.links ?? {}).filter(([, l]) => LINK_KINDS[l?.kind]?.hostsComponents).map(([id, l]) => {
    const from = redactUrl((repoReadable(id) ? git(['config', '--get', 'remote.origin.url'], linkLocation(id)) : null) ?? l.remote);
    return `clone ${redactUrl(l.remote)}: git clone ${shq(from)} ${shq(linkLocation(id))} (where settings path says)`;
  });
  return [
    `clone the repo: git clone ${url}, and cd into it`,
    ...siblings,
    ...(fs.existsSync(LINKS_LOCAL) ? ['this machine kept its own checkout paths in run/links.local.json (it doesn\'t move): on the new machine, clone where settings say, or write run/links.local.json there with that machine\'s paths'] : []),
    pins.length ? `install the pinned tools from ${pins.join(', ')} (asdf: asdf install)` : 'install Node 18 or newer',
    `install git, tmux${s.forge === 'git' ? '' : ', the GitHub CLI'} and ${agent} with superpowers; log in to ${agent}${s.forge === 'git' ? '' : ' and gh (gh auth login)'}`,
    ...(files.length ? [`copy these gitignored files from the old checkout over a secure channel (never git, chat or the log): ${files.join(', ')}`] : []),
    ...(keys.size ? [`copy the keys the secret sinks need, the same way: ${[...keys.values()].join('; ')}`] : []),
    ...(commands.size ? [`log in to the commands that take posted secrets: ${[...commands].join(', ')}`] : []),
    ...(s.forge === 'git' ? ['copy run/pr/ from the old checkout (forge git keeps the PR text there)'] : []),
    ...(memory.length ? [`your agent's own memory for this project (${memory.length} file(s) under ${path.dirname(path.dirname(memory[0].path))}) isn't in the repo; the supervisor folded what the next session needs into knowledge and its handoff, so nothing to copy`] : []),
    'start the supervisor in the repo, with the kit\'s guards: node docs/devteam/scripts/devteam.mjs recover --force --here --fresh (step 9\'s start; its prompt sees the parked fleet); tmux need only be installed: the workers get a tmux session of their own',
    'the supervisor runs fleet unpark, or fleet undrain for a drained fleet (it rebuilds run/log from the landed log, prints the parity fingerprint, puts every goal back as it was) and restarts each parked session with the command it prints',
    'in the browser you use there: open the hub and turn on "Notify me of new Inbox items" again (a browser setting)',
    `restart the dashboard where it outlives the session: tmux new-window -d -t '=${tmuxSession()}' -n dashboard 'node docs/devteam/scripts/devteam.mjs dashboard' (or another terminal), then open the hub, http://127.0.0.1:${HUB_PORT}, which lists every instance on the machine (or the address the dashboard prints)`,
  ];
}

// fleet undrain | unpark: on any machine (after cloning, for a move). Rebuild run/log from the
// landed log if it is empty, take the parity fingerprint before writing anything, put back each
// goal the fleet op changed (and the owner hasn't changed since), and say how to restart the
// sessions that may run again. An old drain act still in force is lifted by unpark.
export function fleetUndo(mode) {
  const by = fleetWriter();
  if (!commonDir || !projectInRepo) die(`fleet un${mode} needs a git checkout with the project folder inside it`);
  if (repoRoot !== mainRoot) die(`run it from the main checkout (${mainRoot})`);
  git(['fetch', '--quiet', 'origin']);
  setMainRefCache((undefined));
  // the supervisor resuming is a start: never while another machine supervises this repo. The
  // owner's unpark starts no supervisor here, so it leaves the claim to the supervisor's tick
  const hc = by === 'supervisor' ? hostCheck({ start: true }) : {};
  if (hc.refused) die(`fleet un${mode}: not here. ${hc.refused}`);
  const live = liveLogDir();
  // Made as soon as run/log is found empty, and taken away once it is whole again: while it is there, a rebuild was
  // cut short (killed, a git that failed, a busy guard), and this run finishes it whatever run/log holds by now. It
  // is no part of the log, so it lies beside it and waits for no guard. Looked for after the log: another run makes
  // it before its first file
  const unfinished = path.join(runDir, 'log-rebuild-unfinished');
  const empty = !(fs.existsSync(live) && fs.readdirSync(live).some((f) => f.endsWith('.jsonl')));
  const resumed = fs.existsSync(unfinished);
  if (empty || resumed) {
    if (!resumed) {
      fs.mkdirSync(runDir, { recursive: true });
      fs.writeFileSync(unfinished, '');
      syncFile(unfinished);
      syncFile(runDir);
    }
    const main = mainRef() ?? die('no main branch to rebuild run/log from');
    // all of it is read before any of it is written
    const tree = gitTreeIds(main, [`${projectRel}/log`, `${projectRel}/log/outside`]) ?? die(`git can't list ${projectRel}/log on ${main}: nothing is rebuilt`);
    const files = [...tree].filter(([, e]) => e.type === 'blob').map(([p]) => p.slice(`${projectRel}/log/`.length)).filter((f) => f.endsWith('.jsonl') && !isPlanFile(f));
    const texts = files.map((f) => `${git(['show', `${main}:${projectRel}/log/${f}`]) ?? die(`git can't read ${projectRel}/log/${f} on ${main}: nothing is rebuilt`)}\n`);
    // log-engine@1: under the log's guard, as every write to it. A save may have landed since the look above, and
    // a job may have written outside/ before this ran: a file's whole lines that main lacks are kept.
    // A hold may write for 30 s only, and a big log takes longer: so a second of files a hold, one at the least, and
    // a pause between holds longer than a waiter's between two looks, so other saves get in
    try {
      for (let i = 0, more = true; more; ) {
        if (i) guardMachine.wait(250);
        more = underGuard(() => {
          const from = os.uptime();
          for (const first = i; i < files.length && (i === first || os.uptime() - from < 1); i++) {
            const f = files[i], target = path.join(live, f);
            fs.mkdirSync(path.dirname(target), { recursive: true });
            onLogFile(target, () => {
              const cur = readText(target) ?? '';
              const text = mergeLogText(cur.slice(0, cur.lastIndexOf('\n') + 1), texts[i]);
              if (cur === text) return; // a run before this one got as far
              // whole or not at all: killed in the middle, what was there is still there
              guardedWrite(() => { fs.writeFileSync(`${target}.new`, text); syncFile(`${target}.new`); fs.renameSync(`${target}.new`, target); }, text.split('\n').length - 1);
            });
          }
          if (i < files.length) return true;
          for (const d of new Set(files.map((f) => path.dirname(path.join(live, f))))) syncFile(d);
          fs.rmSync(unfinished, { force: true });
          syncFile(runDir);
          return false;
        });
      }
    } catch (e) {
      warn(`run/log is not whole yet: run fleet un${mode} again to finish it`);
      sayRefusal(e);
    }
    dropLogCache();
    out(`run/log ${resumed ? 'had a rebuild cut short' : 'was empty'}: rebuilt ${files.length} file(s) from ${projectRel}/log on ${main}`);
  }
  const legacy = mode === 'park' ? draining() : null;
  const held = holdableGoals().filter((g) => g.hold?.fleet && fleetHoldMode(g.hold) === mode);
  const op = held.map((g) => g.hold.fleet).sort().pop() ?? null;
  const oneByOne = !op && !legacy && fleetMode() === mode;
  if (!op && !legacy && !oneByOne) die(`no fleet ${mode} is in force (no goal holds a fleet op's ${mode}). If the fleet was ${mode === 'park' ? 'parked' : 'drained'} on another machine, land its log there first: log-sync, then merge --chore log`);
  if (oneByOne) out(`every goal was ${mode === 'park' ? 'parked' : 'drained'} one by one, not by a fleet op: nothing to put back here; set each goal with its toggle (goal hold <id> run)`);
  if (legacy && by !== 'supervisor') die('an old drain is in force; the supervisor lifts it (fleet unpark, as the supervisor)');
  const parity = parityPrint();
  const host = os.hostname();
  const restored = [];
  // Upkeep's move line on this op, set aside as dated ahead (upkeep-move-future: this machine's clock is
  // behind the one that wrote it), is taken once the clock passes it: it is undone with the rest, so it
  // can't come back as a move's mark then (b31 minor), putting back the marker it recorded as prior, as
  // the loop below does (b33 note 1). Only when this undo sorts after it (the line is in this writer's
  // file, so appendLog dates the undo after it); a line in the other writer's file, dated ahead of this
  // one, sorts after anything written here now, so the output says so instead (a32 note 1)
  const upG = upkeepGoal();
  const upLine = op && upG && !held.some((g) => isUpkeep(g) && g.hold.fleet === op) ? readLog().ignored.findLast((i) => i.line.id === upG.id && i.line.hold?.fleet === op && i.line.hold.mode === mode && /\(upkeep-move-future\)$/.test(i.why))?.line ?? null : null;
  const upAfter = upLine && upLine.__file === logFileFor(by, 'goal');
  const wrote = new Map();
  // Upkeep's undo is written last, after every goal's: an undo on Upkeep dated ahead of the clock (its
  // file ends in a line dated ahead) is taken only once no goal is on the move any more (a32 F1)
  for (const g of held.filter((x) => x.hold.fleet === op).sort((a, b) => isUpkeep(a) - isUpkeep(b))) {
    const p = g.hold.prior ?? { mode: 'run' };
    // a supervisor's own drain comes back with its cause: the line that set it is the latest hold
    // line before this op's (a park then a park --move writes two)
    let extra = {};
    if (p.mode === 'drain' && !p.fleet) {
      const u = [...(g.updates ?? [])].reverse().find((x) => x.hold && x.hold.fleet !== op);
      if (u?.hold.mode === 'drain' && !u.hold.fleet && u.hold_for) extra = { hold_for: u.hold_for, hold_until: u.hold_until ?? null };
    }
    // Upkeep comes back running whatever it was before, keeping the mark of an earlier pause it puts back
    // (upkeepHoldRead reads any undo on Upkeep as run; the line says run too, so an older kit reading
    // this log during a rollout, which has no upkeepHoldRead, reads Upkeep running and not held)
    const back = isUpkeep(g) && p.fleet ? fleetHoldMode(p.mode === 'run' ? p : { mode: 'run', fleet: p.fleet, pause: p.mode }) : 'run';
    if (isUpkeep(g)) wrote.set(g.id, writeHold(g, { mode: 'run', undoes: op, host, ...(back !== 'run' ? { fleet: p.fleet, pause: back, ...(p.reason ? { reason: p.reason } : {}) } : {}) }, by));
    else wrote.set(g.id, writeHold(g, { mode: p.mode, ...(p.reason ? { reason: p.reason } : {}), ...(p.fleet ? { fleet: p.fleet } : {}), undoes: op, host }, by, extra));
    restored.push(`${isUpkeep(g) ? 'Upkeep' : g.title} → ${isUpkeep(g) ? 'run' : p.mode}`);
  }
  if (upAfter) {
    const p = upLine.hold.prior ?? { mode: 'run' };
    const back = p.fleet ? fleetHoldMode(p.mode === 'run' ? p : { mode: 'run', fleet: p.fleet, pause: p.mode }) : 'run';
    writeHold(upG, { mode: 'run', undoes: op, host, ...(back !== 'run' ? { fleet: p.fleet, pause: back, ...(p.reason ? { reason: p.reason } : {}) } : {}) }, by);
    restored.push(`Upkeep → run (its move line dated ahead, undone for when the clock passes it${back !== 'run' ? `, back under ${p.fleet}'s ${back}` : ''})`);
  }
  if (legacy) appendLog({ type: 'act', class: 'undrain', what: `undrained the fleet on ${host} (drained by ${legacy.id}${drainHost(legacy) ? ` on ${drainHost(legacy)}` : ''})`, refs: [legacy.id], reversible: true }, 'supervisor');
  if (op && by === 'supervisor') appendLog({ type: 'act', decision: citing(), class: `fleet-un${mode}`, what: `un${mode === 'park' ? 'parked' : 'drained'} the fleet on ${host} (${op})`, refs: held.filter((x) => x.hold.fleet === op && !isUpkeep(x)).map((x) => x.id), reversible: true }, 'supervisor');
  dropLogCache();
  out(`un${mode === 'park' ? 'parked' : 'drained'} the fleet${op ? ` (${op})` : ''}${legacy ? `, and lifted the old drain ${legacy.id}` : ''}: ${restored.length ? restored.join('; ') : 'no goal to put back'}`);
  // a goal still on the op by a line dated ahead of the clock (it sorts after the undo just written): the
  // undo is written, and the line named, with what clears it (never refused: review 28/29 F1)
  if (op) {
    const back = holdableGoals().filter((g) => g.hold?.fleet === op).map((g) => ({ g, u: [...(g.updates ?? [])].reverse().find((x) => x.hold) })).filter(({ u }) => u && Date.parse(u.at) - Date.now() > UPKEEP_MOVE_SKEW_MS);
    // and an undo line the fold set aside: say so, with why, rather than print a line that changed nothing
    // (a goal a line dated ahead puts back is said once, below, with the real cause)
    for (const g of holdableGoals().filter((x) => x.hold?.fleet === op && wrote.has(x.id) && !back.some((b) => b.g.id === x.id))) {
      const w = wrote.get(g.id);
      const i = readLog().ignored.find((x) => x.line.id === w.id && x.line.at === w.at);
      if (i) out(`warn: the undo written for ${isUpkeep(g) ? 'Upkeep' : g.id} was set aside, so it is still on ${op}: ${i.why}. Run fleet resume until it says nothing to resume (each run undoes the newest park and drain)`);
    }
    if (upLine && !upAfter) out(`warn: Upkeep's move line for ${op} (${upLine.__file}:${upLine.__line}, ${upLine.at}) is dated ahead of this machine's clock and sorts after this undo: once the clock passes it, ${op} holds Upkeep again with whatever is still on it; check the clock (date -u) against the one that wrote it, then fleet resume once the clock is past it, or take the line out of the live log by hand`);
    if (back.length) out(`warn: ${back.length} goal(s) are back on ${op} by a line dated ahead of this machine's clock, which sorts after this undo (${back.slice(0, 3).map(({ g, u }) => `${g.id} at ${u.at}`).join(', ')}): check the clock (date -u) against the one that wrote it; once the clock passes the line, fleet un${mode} undoes it, and a line written ahead by hand comes out of the live log by hand (log-check names each)`);
  }
  // the claim no longer says held for a move
  if (by === 'supervisor') hostCheck();
  const rows = restartCommands().map((x) => `  devteam.mjs ${x.cmd.padEnd(36)} ${x.handoff ? 'its handoff note goes into its prompt' : 'no current handoff note'}`);
  const hint = rows.length ? pinsHint() : null;
  if (hint) out(`before restarting anything: ${hint}`);
  out(rows.length ? `restart the parked sessions that may run again, as the supervisor:\n${rows.join('\n')}` : 'no parked session to restart');
  const stillParked = liveSessions().filter((x) => lastPhaseOf(x.name)?.to === 'parked' && ['park', 'let-go'].includes(sessionMode(x.name))).map((x) => x.name);
  if (stillParked.length) out(`still parked, because their goal is: ${stillParked.join(', ')}`);
  out('then make sure the dashboard is running (supervisor.md §11)');
  out(`parity: ${parity.hash} (${parity.lines} log entries), taken before this wrote anything: fleet status printed the same on the old machine when the move is 1:1`);
  const at = op ? fleetAt(op) : legacy?.created_at;
  const sh0 = at || oneByOne ? supervisorHandoff(at ?? null) : null;
  if (sh0) out(`\n## Handoff from the previous supervisor (${sh0.rel}, ${sh0.at})\n\n${sh0.text.trimEnd()}\n\nRead it before anything else; it stays in the repo as the record.`);
  else if (mode === 'park') out('\nno supervisor handoff from this park (no devteam-handoff tag on origin since it)');
}

// The supervisor's prompt while the fleet is parked or draining: what to do first.
export function drainedPreface() {
  const legacy = draining();
  const fm = fleetMode();
  if (!legacy && !fm) return null;
  const op = fleetOpInForce();
  const host = legacy ? drainHost(legacy) : op?.host ?? null;
  const what = legacy ? `drained by an old drain (${legacy.id}, ${legacy.created_at}: ${drainReason(legacy)})` : `${fm === 'park' ? 'parked' : 'draining'}${op ? ` (${op.fleet}${op.reason ? `: ${op.reason}` : ''})` : ' (every goal is held)'}`;
  if (fm === 'drain' && !legacy) return `The fleet is ${what}${host ? `, set on ${host}` : ''}: every goal is draining, so in-flight work finishes and merges and nothing new starts for them. Carry on with what is running${movingFleet() ? '; fleet status says "ready to move" once nothing is' : '. Upkeep\'s work goes on through a pause (the owner\'s 2026-11-30 ruling): start chores, incident fix tickets and duties as usual'}. fleet undrain lifts it.`;
  // a pause, not a move: this machine keeps supervising, and nothing here is about moving
  if (!legacy && !movingFleet()) return `The fleet is ${what}${host ? `, on ${host}` : ''}: a pause on this machine, not a move (the owner may be throttling spend or waiting on something). Start no planner and no ticket for the owner's goals; Upkeep's work goes on (the owner's 2026-11-30 ruling: it is never paused), so start chores, incident fix tickets and duties as usual. Keep the loop: observe, answer threads and messages, keep questions and the log current. Resume when the owner unparks it, or says to (fleet unpark). Moving machines is fleet park --move (supervisor.md §12).`;
  // A checkout with no live log is a fresh clone; hostnames repeat (a default laptop name), so a
  // matching one counts only where run/log is still there, and whole: fleetUndo's rebuild of it may be cut short.
  const liveHere = fs.existsSync(liveLogDir()) && !fs.existsSync(path.join(runDir, 'log-rebuild-unfinished')) && fs.readdirSync(liveLogDir()).some((f) => f.endsWith('.jsonl'));
  const here = liveHere && (!host || host === os.hostname());
  return `The fleet is ${what}${host ? `, on ${host}` : ''}. ${here
    ? 'This is the machine it was parked on. If a move is under way, carry on with it (supervisor.md §12): node docs/devteam/scripts/devteam.mjs fleet status until it says "ready to move", landing the log with log-sync and merge --chore log; start nothing. Run fleet unpark here only if the owner says to resume on this machine.'
    : `This looks like the machine it moved to. Before anything else: ${(() => { const h = pinsHint(); return h ? `(0) ${h}; ` : ''; })()}(1) DEVTEAM_ROLE=supervisor node docs/devteam/scripts/devteam.mjs fleet unpark (it rebuilds run/log from the landed log, prints the parity fingerprint, puts every goal back as it was and prints the restart command for each parked session); (2) run each of those commands; (3) make sure the dashboard is running (supervisor.md §11) and tell the owner its address; then carry on from supervisor.md §1.`}`;
}

