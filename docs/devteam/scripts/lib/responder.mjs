/* imports start */
import fs from 'node:fs';
import path from 'node:path';
import { ARTIFACTS_REL } from './state.mjs';
import { ENTER_CONFIRMS } from './panes.mjs';
import { ENTRY } from './state.mjs';
import { HARNESSES } from './harness.mjs';
import { LINK_ID } from './links.mjs';
import { OWNER_SETTINGS } from './settings.mjs';
import { PANE_BUSY } from './panes.mjs';
import { PANE_CODE } from './graph.mjs';
import { PANE_INPUT } from './panes.mjs';
import { PANE_TRUST } from './graph.mjs';
import { PANE_WAITS } from './graph.mjs';
import { REPO_OWN_DEFAULTS } from './links.mjs';
import { RESPONDER_NUDGE_FILE } from './state.mjs';
import { RESPONDER_STATE_FILE } from './state.mjs';
import { SESSION_WRITER } from './log.mjs';
import { SETTINGS_DEFAULTS } from './settings-defaults.mjs';
import { SETTINGS_KEYS } from './state.mjs';
import { SHELLS } from './sessions.mjs';
import { UNSAFE_TEXT_ALL } from './links.mjs';
import { WORKTREE } from './repos.mjs';
import { activeWorker } from './graph.mjs';
import { agentOwnWork } from './accounts.mjs';
import { answers } from './dashboard/data.mjs';
import { appendLog } from './log-sync.mjs';
import { byTime } from './log-sync.mjs';
import { choreWorktree } from './goals.mjs';
import { claimRestart } from './accounts.mjs';
import { command } from './state.mjs';
import { commonDir } from './state.mjs';
import { deliveryNamed } from './panes.mjs';
import { deniedFor } from './fleet.mjs';
import { die } from './base.mjs';
import { dieThrows } from './base.mjs';
import { draftArtifacts } from './artifacts.mjs';
import { draftWorktree } from './artifacts.mjs';
import { draining } from './fleet.mjs';
import { dropLogCache } from './log-sync.mjs';
import { droppedPaths } from './sessions.mjs';
import { execFileSync } from 'node:child_process';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { fleetMode } from './holds.mjs';
import { fleetOpInForce } from './holds.mjs';
import { flushHeld } from './panes.mjs';
import { gateEnv } from './check-ticket.mjs';
import { git } from './base.mjs';
import { gitRun } from './reviews.mjs';
import { handledMessages } from './log-sync.mjs';
import { heldClaims } from './panes.mjs';
import { heldDir } from './panes.mjs';
import { heldFiles } from './panes.mjs';
import { heldPending } from './panes.mjs';
import { heldRoot } from './panes.mjs';
import { heldSeq } from './panes.mjs';
import { here } from './state.mjs';
import { holdLine } from './panes.mjs';
import { holdWords } from './holds.mjs';
import { inputBoxAt } from './panes.mjs';
import { isObj } from './canvas-command.mjs';
import { isWorktreeCheckout } from './log.mjs';
import { kitDir } from './state.mjs';
import { landedArtifacts } from './artifacts.mjs';
import { lastTypedMs } from './accounts.mjs';
import { lastTypedTurn } from './panes.mjs';
import { loadSettings } from './settings.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { logWriter } from './log.mjs';
import { mainRoot } from './state.mjs';
import { memo } from './graph.mjs';
import { memoryFull } from './hub/operator.mjs';
import { mergedAtSha } from './fleet.mjs';
import { nowIso } from './base.mjs';
import { out } from './base.mjs';
import { ownerTurnLine } from './threads.mjs';
import { paneAsking } from './panes.mjs';
import { paneIdleAtPrompt } from './accounts.mjs';
import { paneScreen } from './panes.mjs';
import { paneTable } from './sessions.mjs';
import { paneTails } from './panes.mjs';
import { paneWaitingIn } from './panes.mjs';
import { pastHalfMade } from './check-ticket.mjs';
import { planners } from './panes.mjs';
import { plural } from './questions.mjs';
import { positional } from './state.mjs';
import { projectDir } from './state.mjs';
import { projectInRepo } from './state.mjs';
import { projectRel } from './state.mjs';
import { promptFor } from './sessions.mjs';
import { promptPointer } from './sessions.mjs';
import { readJson } from './base.mjs';
import { readLog } from './log-sync.mjs';
import { readPreviews } from './previews.mjs';
import { readText } from './base.mjs';
import { realPath } from './state.mjs';
import { redactClaimLinks } from './log-sync.mjs';
import { relaunchChild } from './accounts.mjs';
import { repo } from './repos.mjs';
import { repoRoot } from './state.mjs';
import { rescueThreadSessions } from './panes.mjs';
import { resolveCommit } from './log-sync.mjs';
import { resolvePane } from './sessions.mjs';
import { runDir } from './state.mjs';
import { seedWorktree } from './check-ticket.mjs';
import { sessionBox } from './panes.mjs';
import { sessionMarkerPrefix } from './sessions.mjs';
import { sessionThreadOf } from './log.mjs';
import { sessionTurnAt } from './threads.mjs';
import { setDieThrows } from './base.mjs';
import { settledByLanding } from './sessions.mjs';
import { sh } from './base.mjs';
import { shq } from './scores.mjs';
import { signedTurnProblem } from './answers.mjs';
import { slug } from './base.mjs';
import { spawn } from 'node:child_process';
import { spawnSync } from 'node:child_process';
import { supervisorHeld } from './panes.mjs';
import { supervisorOnly } from './log.mjs';
import { supervisorWayOut } from './log.mjs';
import { threadLog } from './log-sync.mjs';
import { threadQuestion } from './threads.mjs';
import { threadsNeedGateway } from './hub/operator.mjs';
import { tickets } from './graph.mjs';
import { tmux } from './sessions.mjs';
import { tmuxHas } from './sessions.mjs';
import { tmuxServerEnv } from './sessions.mjs';
import { tmuxSession } from './base.mjs';
import { tmuxTarget } from './base.mjs';
import { tmuxWindowList } from './sessions.mjs';
import { turnGrant } from './dashboard/data.mjs';
import { typeInto } from './sessions.mjs';
import { typeLock } from './log.mjs';
import { typeNow } from './sessions.mjs';
import { typedTurnId } from './panes.mjs';
import { warn } from './base.mjs';
import { windowActivityMs } from './accounts.mjs';
import { withLock } from './log.mjs';
import { writeJsonAtomic } from './probes.mjs';
import { writerClass } from './log.mjs';
/* imports end */
// The session-start hook with which an agent reports its own process (agentRecord in sessions.mjs).
// $PPID is read by the shell the agent starts the hook in, so it is the agent whatever started that.
// Silent, and never a failure: what a hook prints goes into the conversation.
export const agentHook = {
  command: (name) => `p=$PPID; n=${shq(process.execPath)}; [ -x "$n" ] || n=node; NODE_OPTIONS= "$n" ${shq(path.join(mainRoot, 'docs', 'devteam', 'scripts', 'devteam.mjs'))} agent-here ${shq(name)} --pid "$p" </dev/null >/dev/null 2>&1 || :`,
  // Claude Code's, for a policy file. It runs again on a resume, a clear and a compaction.
  claude: (name) => [{ hooks: [{ type: 'command', command: agentHook.command(name), timeout: 30 }] }],
  // Codex runs no hook nobody trusted, so its start names this one by the hash Codex itself gives it
  // (harness@1's agentHook option): { command, key, hash }, or null when Codex doesn't say, and then
  // the start has no hook and the session no record. Its server answers on a pipe and ends with it,
  // so a node of its own holds the pipe open until the answer. It takes the answer once, whatever
  // follows it, and ends Codex with any launcher it was started by, also when the kit is stopped meanwhile.
  codex(name, bin, folder) {
    const command = agentHook.command(name);
    const ask = [{ id: 1, method: 'initialize', params: { clientInfo: { name: 'devteam', title: 'devteam', version: '1' }, capabilities: { experimentalApi: true } } }, { method: 'initialized' }, { id: 2, method: 'hooks/list', params: { cwds: [folder] } }].map((o) => `${JSON.stringify(o)}\n`).join('');
    const holder = 'const [bin,ask,...args]=process.argv.slice(1);const c=require("node:child_process").spawn(bin,args,{stdio:["pipe","pipe","ignore"],detached:true});const end=()=>{try{process.kill(-c.pid,"SIGKILL")}catch{}};for(const s of["SIGTERM","SIGINT","SIGHUP"])process.on(s,()=>{end();process.exit(1)});let b="";c.on("error",()=>process.exit(1));c.stdin.on("error",()=>{});c.stdout.setEncoding("utf8");c.stdout.on("data",(d)=>{b+=d;for(const l of b.split("\\n").slice(0,-1)){let o=null;try{o=JSON.parse(l)}catch{}if(o&&o.id===2){c.stdout.destroy();process.stdout.write(l);end();return}}});setTimeout(end,8000).unref();c.stdin.write(ask)';
    const r = spawnSync(process.execPath, ['-e', holder, bin, ask, 'app-server', ...HARNESSES.codex.hookArgs({ command })], { cwd: folder, encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'ignore'] });
    try {
      const mine = JSON.parse(r.stdout).result.data[0].hooks.filter((h) => h.source === 'sessionFlags' && h.command === command);
      return mine.length === 1 && mine[0].key && mine[0].currentHash ? { command, key: mine[0].key, hash: mine[0].currentHash } : null;
    } catch { return null; }
  },
};
/* responder-session start */
// The thread responder (kit-103; fast-threads.md §The session): a second, narrow session that
// answers the owner's thread turns at once while the supervisor works, and hands the rest over.
// One window, `responder`, in the fleet's tmux session; its worktree .worktrees/responder is
// detached at main and moved to main again at each start. It writes as `responder` (logWriter),
// is refused every supervisor command (supervisorOnly), runs the owner's responder_command (else
// agent_command) with the workers' deny rules and no Stop hook, and makes no branch and no slot act.
export const RESPONDER_NAME = 'responder';
// Whether this process runs in the responder's worktree, whatever its env says (final-1 F2). Both
// sides are real paths, so a linked cwd counts, a look-alike (responder-x) doesn't; only the parent
// of the folder is resolved, so a link AT .worktrees/responder never makes its target the responder's.
export function inResponderWorktree() {
  let cwd;
  try { cwd = realPath(process.cwd()); } catch { return false; }
  const wt = path.join(realPath(path.join(mainRoot, '.worktrees')), 'responder');
  return cwd === wt || cwd.startsWith(`${wt}${path.sep}`);
}
// git for the responder's start. What it could have planted never runs or counts: no shared hook
// (final-1 F6), no fsmonitor (F4), no replaced object (F5; kit-778: core.useReplaceRefs=true in a
// config beats --no-replace-objects on older git (2.39), and the command line's -c beats every config).
export const RESPONDER_GIT = ['--no-replace-objects', '-c', 'core.useReplaceRefs=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false'];
export const responderGit = (args, cwd = mainRoot, env = null) => spawnSync('git', [...RESPONDER_GIT, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, timeout: 120000, env: { ...process.env, ...env, GIT_OPTIONAL_LOCKS: '0' } });
// A git call to origin, in its own process group: at the deadline the whole group goes, so a hung
// transport (ssh) isn't left behind by a refused start (final-2b F4).
export const RESPONDER_GROUP_RUN = "const {spawn}=require('child_process');const [ms,...a]=process.argv.slice(1);const c=spawn(a[0],a.slice(1),{detached:true,stdio:'inherit'});const t=setTimeout(()=>{try{process.kill(-c.pid,'SIGKILL')}catch{}process.exit(124)},Number(ms));c.on('error',()=>process.exit(127));c.on('exit',(code)=>{clearTimeout(t);process.exit(code??1)});";
export function responderOrigin(args) {
  const ms = Number(process.env.DEVTEAM_RESPONDER_GIT_MS) || 120000;
  return spawnSync(process.execPath, ['-e', RESPONDER_GROUP_RUN, '--', String(ms), 'git', ...RESPONDER_GIT, ...args], { cwd: mainRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, timeout: ms + 10000 });
}
// The branch the kit treats as main, from the main checkout's own settings file: not through a local
// ref, which the responder can move without a push, and not origin's HEAD (final-2b F3).
export function responderMainBranch() {
  const block = readText(path.join(projectDir, 'settings.md'))?.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  try { const b = block ? JSON.parse(block[1]).main_branch : null; if (typeof b === 'string' && b) return b; } catch {}
  return SETTINGS_DEFAULTS.main_branch;
}
// The owner's settings key that can't be what a start reads, or null. The keys the start reads
// are checked strictly, so a junk value never starts the kit's defaults and a deny list that isn't
// one never drops the workers' rules (final-6 F1, final-6b F1-F3). Every other owner key is checked
// only for the kind the kit reads it as, with null allowed (unset): never SETTING_SHAPES, which
// decides what the Settings page shows and refuses values the kit takes, such as init's
// `project: "My App"` (final-7 F1, rulings-kit-103-r4.md Round 8). An empty deny list is the
// owner's choice, as it is for workers (final-7 F2). A blank responder_command stays unset, as
// done-when 1 has it (R1c); main_branch is checked by responderMain. Only owner keys are judged:
// the start reads those from main, and every other key from the working file (Round 8 addendum).
export const RESPONDER_NEEDS = {
  worker_denied_commands: (v) => Array.isArray(v) && v.every((c) => typeof c === 'string' && c.trim() !== ''),
  agent_command: (v) => typeof v === 'string' && v.trim() !== '',
  responder_command: (v) => v === null || typeof v === 'string',
};
// the kinds the kit reads where the default gives none (null or no default), or more than one
export const RESPONDER_KINDS = { usage_command: ['string'], remediations: ['object'], release: ['string', 'object'] };
export const settingKind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : isObj(v) ? 'object' : typeof v);
export function responderBadSetting(own) {
  for (const [k, v] of Object.entries(own)) {
    if (!Object.hasOwn(OWNER_SETTINGS, k)) continue;
    if (RESPONDER_NEEDS[k]) { if (!RESPONDER_NEEDS[k](v)) return k; continue; }
    if (k === 'main_branch' || v === null) continue;
    const def = SETTINGS_DEFAULTS[k] ?? REPO_OWN_DEFAULTS[k];
    const kinds = RESPONDER_KINDS[k] ?? (def == null ? null : [settingKind(def)]);
    if (kinds && !kinds.includes(settingKind(v))) return k;
  }
  return null;
}
// The commit origin has at that exact branch, and the owner's settings as that commit has them; a
// commit that names another branch as main is refused. Refuses if origin can't be read (final-1 F5).
export function responderMain(s) {
  const branch = responderMainBranch();
  const ref = `refs/heads/${branch}`;
  const ls = responderOrigin(['ls-remote', 'origin', ref]);
  const sha = ls.status === 0 ? ls.stdout.split('\n').map((l) => l.split('\t')).find(([, r]) => r === ref)?.[0] : null;
  if (ls.status === 0 && !sha) die(`responder: origin has no ${ref}, so the owner's command can't be confirmed; check main_branch in settings.md`);
  if (!/^[0-9a-f]{40,64}$/.test(sha ?? '')) die(`responder: could not read main from origin (${ref}), so the owner's command can't be confirmed; try again when origin answers`);
  if (responderOrigin(['fetch', '--quiet', 'origin', ref]).status !== 0 || responderGit(['cat-file', '-e', `${sha}^{commit}`]).status !== 0) die(`responder: could not read main from origin (${sha.slice(0, 8)} did not arrive)`);
  const settings = { ...s };
  if (projectInRepo) {
    const shown = responderGit(['show', `${sha}:${projectRel}/settings.md`]);
    const block = shown.status === 0 ? shown.stdout.match(/```json devteam\s*\n([\s\S]*?)\n```/) : null;
    // never the kit's defaults in place of the owner's command and deny rules (final-3 F3)
    if (!block) die(`responder: could not read the owner's settings at ${ref} (${sha.slice(0, 8)}), so nothing was started`);
    let own;
    try { own = JSON.parse(block[1]); } catch { die(`responder: settings.md on main (${sha.slice(0, 8)}) is not valid JSON`); }
    // null, an array, a scalar, {} or only unknown keys (__proto__ among them) would leave every
    // owner setting at the kit's default (final-4 F1, final-5 F1, m-20261122-080705821-supervisor;
    // F1). A block without main_branch is a project on main, as init writes one; one present must be a
    // branch name (m-20261122-054734545-supervisor).
    if (!isObj(own) || !Object.keys(own).some((k) => SETTINGS_KEYS.includes(k)) || (Object.hasOwn(own, 'main_branch') && (typeof own.main_branch !== 'string' || !own.main_branch))) die(`responder: could not read the owner's settings at ${ref} (${sha.slice(0, 8)}): the settings block is not an object of settings, so nothing was started`);
    if (Object.hasOwn(own, 'main_branch') && responderGit(['check-ref-format', '--branch', own.main_branch]).status !== 0) die(`responder: could not read the owner's settings at ${ref} (${sha.slice(0, 8)}): main_branch is not a branch name, so nothing was started`);
    const bad = responderBadSetting(own);
    if (bad) die(`responder: could not read the owner's settings at ${ref} (${sha.slice(0, 8)}): ${bad} is not a value it can take, so nothing was started`);
    const onMain = { ...SETTINGS_DEFAULTS, ...own };
    if (onMain.main_branch !== branch) die(`responder: could not read main from origin: ${ref} names ${onMain.main_branch} as main`);
    for (const k of Object.keys(OWNER_SETTINGS)) settings[k] = onMain[k];
  }
  return { sha, settings };
}
// The tracked files that differ from a commit, read from the files themselves through a fresh index:
// the worktree's own index can carry the stat of an edited file beside the original blob (final-2 F2).
export function responderDiffers(wt, sha) {
  fs.mkdirSync(path.join(runDir, 'agent'), { recursive: true });
  const dir = fs.mkdtempSync(path.join(runDir, 'agent', 'responder-index-'));
  const env = { GIT_INDEX_FILE: path.join(dir, 'index') };
  try {
    if (responderGit(['read-tree', sha], wt, env).status !== 0) return null;
    // with --ignore-submodules, neither the refresh nor the compare looks inside a nested repo at a
    // gitlink, so its own config (a clean filter) never runs here (final-3b F2, final-4 F7). The
    // refresh's flag alone has no case that goes red: a refresh reads a nested repo's HEAD and runs
    // no filter there, with the flag or without it (git 2.39, probed). It stays so the refresh never
    // looks inside one; R12's planted-gitlink cases go red with all three flags removed.
    responderGit(['update-index', '--ignore-submodules', '-q', '--really-refresh'], wt, env);
    const d = responderGit(['diff-files', '--ignore-submodules=all', '--name-only', '-z'], wt, env);
    return d.status === 0 ? d.stdout.split('\0').filter(Boolean) : null;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
// Why .worktrees/responder isn't the responder's own worktree, or null, from the files alone: no git
// runs in a folder whose .git it may have rewritten (final-1 F1, F4).
export function responderWorktreeProblem(wt) {
  const no = `${wt} is not a git worktree of its own: move it aside or remove it, then responder again`;
  try {
    if (!fs.lstatSync(wt).isDirectory() || !fs.lstatSync(path.join(wt, '.git')).isFile()) return no;
    const to = /^gitdir: (.+?)\n?$/.exec(fs.readFileSync(path.join(wt, '.git'), 'utf8'))?.[1];
    const common = responderGit(['rev-parse', '--absolute-git-dir']).stdout.trim();
    const own = path.join(common, 'worktrees', RESPONDER_NAME);
    if (!to || !common || !fs.lstatSync(own).isDirectory() || realPath(path.resolve(wt, to)) !== realPath(own)) return no;
    // git's own record of it points back here
    return realPath(path.dirname(fs.readFileSync(path.join(own, 'gitdir'), 'utf8').trim())) === realPath(wt) ? null : no;
  } catch { return no; }
}
// A commit's entries as [mode, path]; null if it can't be read.
export function responderTree(wt, rev) {
  const r = responderGit(['ls-tree', '-r', '-z', rev], wt);
  return r.status === 0 ? r.stdout.split('\0').filter(Boolean).map((e) => { const tab = e.indexOf('\t'); return [e.slice(0, 6), e.slice(tab + 1)]; }) : null;
}
// Why the worktree holds something git can't be trusted to report, or null, read without running any
// filter. A gitlink the commit lacks, or files at one it has, would be a nested repo whose own config
// runs in the start's git (final-3b F2). A folder git can't list, or a FIFO, socket or device, hides
// from status and clean (final-3 F2), so the files are walked by lstat, following no link.
export function responderPlanted(wt, sha) {
  const head = responderTree(wt, 'HEAD');
  const main = responderTree(wt, sha);
  const index = responderGit(['ls-files', '--stage', '-z'], wt);
  if (!head || !main || index.status !== 0) return `${wt}: could not read its index or commits, so the responder's worktree is left as it is`;
  const known = (mode) => new Set([...head, ...main].filter(([m]) => m === mode).map(([, f]) => f));
  const gitlinks = known('160000');
  const links = known('120000');
  for (const e of index.stdout.split('\0').filter(Boolean)) {
    if (!e.startsWith('160000 ')) continue;
    const f = e.slice(e.indexOf('\t') + 1);
    if (!gitlinks.has(f)) return `${wt} has a nested repository the commit doesn't have (${f}): remove the worktree, then responder again`;
    let inside = [];
    try { inside = fs.readdirSync(path.join(wt, f)); } catch (err) { if (err.code !== 'ENOENT') inside = [f]; }
    if (inside.length) return `${wt} holds files at a nested repository's path (${f}), as an initialised submodule does, and a start can't check inside one: remove the worktree (git worktree remove --force ${wt}), then responder again`;
  }
  const cant = (f, why) => `${wt}: can't check ${f} (${why}): clear it or remove the worktree, then responder again`;
  const loose = [];
  const folders = [''];
  while (folders.length) {
    const dir = folders.pop();
    let names;
    try { names = fs.readdirSync(path.join(wt, dir)); } catch { return cant(dir, "a folder that can't be listed"); }
    for (const n of names) {
      if (!dir && n === '.git') continue;
      const f = dir ? path.join(dir, n) : n;
      // git never lists a path named .git, file or folder: a nested repo, or what hides in one (final-4 F2)
      if (n === '.git') return `${wt}: can't check ${f} (a nested repository's .git): a submodule or a git dependency (a pip editable install, a git package in node_modules) keeps one there; remove the worktree (git worktree remove --force ${wt}), then responder again`;
      let st;
      try { st = fs.lstatSync(path.join(wt, f)); } catch { return cant(f, "it can't be read"); }
      if (st.isDirectory()) folders.push(f);
      else if (st.isSymbolicLink()) { if (!links.has(f)) loose.push(f); }
      else if (!st.isFile()) return cant(f, 'not a file or a folder');
    }
  }
  // A link the commit lacks is left only where git ignores it, so git clean -ffdX removes it, never
  // following it (node_modules/.bin, a .venv); check-ignore runs no filter (final-4 F5).
  if (loose.length) {
    const ci = spawnSync('git', [...RESPONDER_GIT, 'check-ignore', '--no-index', '-z', '--stdin'], { cwd: wt, input: `${loose.join('\0')}\0`, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, timeout: 120000 });
    if (ci.status !== 0 && ci.status !== 1) return `${wt}: could not ask git which links it ignores, so the responder's worktree is left as it is`;
    const ignored = new Set((ci.stdout ?? '').split('\0').filter(Boolean));
    const kept = loose.find((f) => !ignored.has(f));
    if (kept) return cant(kept, 'a link the commit does not have');
  }
  return null;
}
// The owner's worktree_files, each written as a new file: whatever is at the path goes first, so a
// hard link or a symlink there is never written through (final-3b F3).
export function responderSeed(wt, files, R) {
  for (const rel of files ?? []) {
    const from = path.join(R.root, rel);
    if (!fs.existsSync(from)) { warn(`worktree_files: ${rel} is not in the main checkout`); continue; }
    const to = path.join(wt, rel);
    try {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.rmSync(to, { force: true });
      const fd = fs.openSync(to, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
      try { fs.writeFileSync(fd, fs.readFileSync(from)); fs.fchmodSync(fd, fs.statSync(from).mode & 0o777); } finally { fs.closeSync(fd); }
    } catch (e) { die(`${wt}: could not seed ${rel}: ${e.message}`); }
  }
}
// What in the worktree would outlive a refresh, as full paths: tracked changes, files git was told
// not to look at, and untracked files, but for a regular file the owner's worktree_files seeds from
// a source that exists, so the copy replaces it (final-2 F3).
export function responderDirty(wt, seeded) {
  // --ignore-submodules=all: status never enters a nested repo at a gitlink to run its filter
  const st = responderGit(['status', '--ignore-submodules=all', '--porcelain=v1', '-z', '--untracked-files=all'], wt);
  const flags = responderGit(['ls-files', '-v', '-z'], wt);
  if (st.status !== 0 || flags.status !== 0) return null;
  const seeds = new Set((seeded ?? []).map((f) => path.normalize(String(f))));
  const isSeed = (f) => { try { return seeds.has(path.normalize(f)) && fs.existsSync(path.join(mainRoot, f)) && fs.lstatSync(path.join(wt, f)).isFile(); } catch { return false; } };
  const hits = [];
  const parts = st.stdout.split('\0').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const code = parts[i].slice(0, 2);
    const f = parts[i].slice(3);
    if (/[RC]/.test(code)) i++;
    if (!(code === '??' && isSeed(f))) hits.push(f);
  }
  for (const e of flags.stdout.split('\0').filter(Boolean)) if (e[0] !== 'H') hits.push(e.slice(2));
  return hits;
}
// The PreToolUse hook every Claude Code session the kit starts gets: bash-ok on Bash (see it at the
// top of this file), which refuses an inline rm of a variable, glob or $(…) before Claude Code can
// stop on its prompt (worker.md, "Scripts go in files"). It fails closed: only exit 42, which
// the guard gives once it has checked, lets the call go on; any other (it can't start, it crashed, the script
// is cut short and ended in 0) is exit 2, which blocks the call on every Claude Code, and one over its
// timeout is blocked by onFailure (2.1.295 and later). Each call runs the main checkout's script afresh, so putting a working
// one back there lets every session go on at its next command. The refusal names the file and the command
// that does it, for the owner's terminal, as a session whose guard is broken can run nothing
// (supervisor.md, "When the Bash guard fails"): the files before the last merge that changed them. The guard runs from
// the scripts folder: the single devteam.mjs in a checkout; in a package install, the launcher devteam.mjs, the
// cli.mjs beside it and every module under lib/ (kit-1835). So the command names that folder, less canvas.mjs, which
// the guard never loads: a list of files would fail whole in the layout that lacks one, as git refuses a path it
// doesn't know. Excluded with :^, as ! is history in a shell a person pastes into. The package launcher's C7, which
// moves bash-ok off main's copied cli.mjs (test/split/overlay/package-launcher/README.md), must move this line with it.
// git restore, as a paste cut before its path fails, where git checkout would move the main checkout to an old commit.
// The node is the one running the kit now, as the session's folder may pin another, too old or not
// installed; the PATH's only where that one is gone. NODE_OPTIONS is emptied: a preload there that prints a line
// would put it before the deny, which Claude Code then reads as plain text, and lets the call go on.
// Claude Code prints the command before the reason: keep it short.
export const bashOkHook = () => {
  const file = 'docs/devteam/scripts/devteam.mjs';
  const kit = `docs/devteam/scripts ':^docs/devteam/scripts/canvas.mjs'`;
  const fix = `cd ${shq(mainRoot)} && git restore --source="$(git log --first-parent -2 --format=%h -- ${kit} | tail -1)" -- ${kit}`;
  const next = `devteam: the Bash guard failed, so this command was not run. Run it again once. If it fails again, stop using Bash and end the turn with this message. If only this session gets it, restart the session. If all do, ${file} in the main checkout, or a file beside it in that folder, is broken, or older than this guard, and the next command goes through once the owner mends it, in a terminal there, going down this list until it does. Rolled back on purpose: restart the sessions. A merge in progress: git merge --abort. git status shows a file there changed: git checkout HEAD -- docs/devteam/scripts (it drops edits not committed). Not on its main branch: switch back to it. None of these: paste the last line of this message (not the copy of it above), which puts back the folder before its last change (in a shallow clone, git fetch --unshallow first). If that version fails too, "When the Bash guard fails" in docs/devteam/process/supervisor.md goes further back:\n${fix}`;
  const command = `n=${shq(process.execPath)}; [ -x "$n" ] || n=node; NODE_OPTIONS= "$n" ${shq(path.join(mainRoot, file))} bash-ok 42; [ $? -eq 42 ] && exit 0; printf '%s\\n' ${shq(next)} >&2; exit 2`;
  return [{ matcher: 'Bash', hooks: [{ type: 'command', command, timeout: 30, onFailure: 'block' }] }];
};
// A Claude Code policy file for one session, passed with --settings: the owner's worker deny rules,
// naming the main branch of the repo it works in. A worker or planner also gets the Stop hook
// (stop-ok); the responder doesn't. Its path.
export function claudePolicy(name, s, mb, { stopHook = false, fastMode = false } = {}) {
  const policy = path.join(runDir, 'agent', `${name}-claude.json`);
  fs.mkdirSync(path.dirname(policy), { recursive: true });
  const hooks = { PreToolUse: bashOkHook(), ...(stopHook ? { Stop: [{ hooks: [{ type: 'command', command: `node '${path.join(mainRoot, 'docs', 'devteam', 'scripts', 'devteam.mjs')}' stop-ok` }] }] } : {}), SessionStart: agentHook.claude(name) };
  fs.writeFileSync(policy, `${JSON.stringify({ permissions: { deny: deniedFor(s.worker_denied_commands, mb).map((c) => `Bash(${c})`) }, hooks, ...(fastMode ? { fastMode: true } : {}) }, null, 2)}\n`);
  return policy;
}
// The supervisor's: only the Stop hook (stop-ok), which sends an ask of the owner that names no Inbox
// question back to be asked there. No deny rules: the worker's are not the supervisor's. Its path.
export const supervisorPolicyFile = () => path.join(runDir, 'agent', 'supervisor-claude.json');
export function supervisorPolicy() {
  const policy = supervisorPolicyFile();
  fs.mkdirSync(path.dirname(policy), { recursive: true });
  fs.writeFileSync(policy, `${JSON.stringify({ env: { DEVTEAM_SUPERVISOR_POLICY: policy }, hooks: { PreToolUse: bashOkHook(), Stop: [{ hooks: [{ type: 'command', command: `node '${path.join(mainRoot, 'docs', 'devteam', 'scripts', 'devteam.mjs')}' stop-ok --supervisor` }] }], SessionStart: agentHook.claude('supervisor') } }, null, 2)}\n`);
  return policy;
}
// Why a Claude Code command can't take a policy of the kit's, or null: it has a --settings of its own
// (setting names whose command it is), and Claude Code reads only the last one, so either the kit's or
// the owner's would be dropped without a word (kit-1929). It never repeats the command: --settings can
// hold inline JSON.
const ownSettingsRefusal = (cmd, setting) => (/(^|[\s'"])--settings(?=[\s='"]|$)/.test(cmd) ? `${setting} in project/settings.md already has --settings, which would replace the kit's policy and its guards: drop it on origin's main branch, where a start reads it, and put what it sets in .claude/settings.local.json, which Claude Code reads beside the kit's` : null);
// A Claude Code supervisor command with that policy: any other agent command as it is. Written only
// where a supervisor is started (recover, restartSupervisor); a command that is only printed (the
// by-hand line, which a read such as fleet status shows) writes nothing and names the file, which
// that line's own first half writes (supervisorRecovery).
// { cmd }, or { refused } when the command has a --settings of its own.
export function withSupervisorPolicy(cmd, setting, { write = true } = {}) {
  if (!/^claude(\s|$)/.test(cmd ?? '')) return { cmd };
  const refused = ownSettingsRefusal(cmd, setting);
  if (refused) return { refused };
  return { cmd: cmd.replace(/^claude/, `claude --settings '${write ? supervisorPolicy() : supervisorPolicyFile()}'`) };
}
// The agent's trust in its folder, before it starts (agent_trust_command); a dialog left up is a finding.
export function trustWorktree(wt, s, R) {
  if (s.agent_trust_command && typeof s.agent_trust_command !== 'string') warn('agent_trust_command is not a string (a shell command), so it was not run');
  else if (s.agent_trust_command?.trim()) {
    try {
      execFileSync('sh', ['-c', s.agent_trust_command], { cwd: wt, stdio: ['ignore', 2, 'inherit'], env: { ...gateEnv(null, R), DEVTEAM_WORKTREE: realPath(wt) }, timeout: 60000 });
    } catch (e) {
      warn(`agent_trust_command failed in ${wt}: ${e.code === 'ETIMEDOUT' ? 'it ran past 60 s' : e.signal ? `killed by ${e.signal}` : `exit ${e.status ?? '?'}`}; if the agent asks whether to trust its folder, the blocked-prompt finding shows it`);
    }
  }
}
// The responder's window in the fleet's session: whether the session and the window are there.
export function responderWindow(session = tmuxSession()) {
  // has and there are true, false, or null: tmux did not answer (unknown, never "gone")
  const has = tmuxHas(session);
  const names = has === true ? tmuxWindowList(session) : null;
  const there = has === false ? false : names === null ? null : names.includes(RESPONDER_NAME);
  return { session, has, there, target: `=${session}:${RESPONDER_NAME}`, shown: `${session}:${RESPONDER_NAME}` };
}
// Kill the responder's window if it is there; what was stopped (session:window), or null.
export function stopResponder() {
  const w = responderWindow();
  return w.there && tmux(['kill-window', '-t', w.target]) ? w.shown : null;
}
// Why the responder can't be started into its window now, or null: one there needs --resume, and
// --resume never types into a live agent (a shell or dead pane is relaunched in).
export function responderWindowRefusal(w) {
  if (w.has === null || w.there === null) return `tmux did not answer about ${w.shown} (the box may be loaded); try again in a minute`;
  if (!w.there) return null;
  if (!flags.resume) return `the responder is already running in ${w.shown} (responder --stop first, or --resume to restart it there)`;
  // a fresh look, never the few-seconds pane cache: a start just before this one may have an agent up by now
  paneTable(`=${w.session}`, { fresh: true });
  const pane = resolvePane(w.target);
  // its pane list failed or timed out: whether an agent runs there is unknown, so nothing is killed
  if (pane.unknown) return `tmux did not answer about the pane in ${w.shown} (the box may be loaded); try again in a minute`;
  if (!pane.problem) return `${w.shown} has a live agent; responder --stop first`;
  return null;
}
// A thread's turns from the log's own lines (created_by, created_at), never the view, which names
// every non-owner turn the supervisor's; oldest first.
export const logTurns = (threadId, objects = readLog().objects) => [...objects.values()].filter((o) => o.type === 'turn' && o.thread === threadId).sort(byTime);
// Whether a reply written by `by` answers the owner's turn u (the spine's Answered rule, kit-104):
// a turn routed to the supervisor only by the supervisor; one routed to the responder by the
// responder or the supervisor; one routed to a session (kit-109) by that session (routed_session) or
// the supervisor; one with no route (an older kit's) by any non-owner but a session, which answers
// only what was routed to it (contract-1 F3). It sees one turn alone: what the thread's own agent also
// answers, by what came between, is owedIn's.
// Every "the owner said it" here is a line's writer (created_by), never its text.
export const answersTurn = (u, by) => by !== 'owner' && (by === 'supervisor' || (u.routed_to === 'session' ? by === u.routed_session : !u.routed_to ? !['ticket', 'planner'].includes(writerClass(by)) : by === u.routed_to));
// A kit notice about a thread's session (threadSessionNotice: a start, a wait, a failed start). It is
// written as the supervisor's but is no reply: it answers no owner turn (owedIn), settles no handoff
// (settledByLanding), doesn't stand for the supervisor's answer (supervisorAnswered) and isn't a
// first reply (replyLatency) (kit-1273)
export const isSessionNotice = (u) => u?.created_by === 'supervisor' && u?.no_ask === 'a notice';
// The owner's turns still owed an answer, from a thread's turns (log lines, oldest first) and the
// thread: an owner turn is answered by a turn in the thread at or after it (a tie answers) whose
// writer answers it (answersTurn), and a resolve of the thread after it leaves it owed nothing, by
// time, so a reopen with no words doesn't bring it back. One pure rule for the queue, idleness,
// threadView.waiting, thread list --waiting, thread-waiting and responder-overdue (kit-104).
// A thread's own agent reads the whole thread, so once the owner has written to it, its reply answers
// their earlier turns there too, whoever those were routed to (kit-2282). It must have been written to
// since: while the supervisor's question is open the owner's turns go to the supervisor, so an agent
// speaking unasked never makes an answer to that question look handled. signalState and the signals
// replay (observe.mjs) read it the same way. So the agent's newest reply answers every turn up to the
// owner's newest one to it by then (asked); an Inbox answer pendingOpen adds has no thread, and isn't its.
export function owedIn(ts, thread) {
  const agent = threadSessionName(ts[0]?.thread);
  const replied = ts.filter((w) => w.created_by === agent).pop()?.created_at ?? '';
  const asked = ts.filter((x) => x.created_by === 'owner' && x.routed_session === agent && x.created_at <= replied).pop()?.created_at ?? '';
  const resolvedAt = (thread?.updates ?? []).filter((u) => u.status === 'resolved').map((u) => String(u.at)).sort().pop() ?? '';
  return ts.filter((u) => u.created_by === 'owner' && String(u.created_at) > resolvedAt && !(u.thread && u.created_at <= asked) && !ts.some((w) => !isSessionNotice(w) && w.created_at >= u.created_at && answersTurn(u, w.created_by)));
}
// The owner's turns in a thread still owed an answer (owedIn on the log's own lines).
export const owedTurns = (threadId, objects = readLog().objects) => owedIn(logTurns(threadId, objects), objects.get(threadId));
// The responder's open promise in a thread (final-1 F2, final-1b F2): its newest turn there is
// pending, no resolve of the thread came after it, and no supervisor turn after it settled it. A
// supervisor turn settles it unless it is a question, or it was written within RESPONDER_PENDING_MS
// of the promise and every owed owner turn it answered came after the supervisor's own question asked
// after the promise (its reply in that exchange answers the owner's answer, not the promise). Once the
// promise is overdue any reply settles it: the supervisor takes it, as with an owed turn (final-2b
// F1). A reply answering nothing owed takes it over too (the backstop). The owner's answer given
// outside the thread (the Inbox, or chat) to a question the supervisor asked there counts as an owner
// turn at its time, since it writes none (kit-794); one recorded from a turn is that turn. The turn,
// or null. On the log's lines, oldest first.
// objects: a fold to read the questions from (threadLog's), else the whole log's.
export function pendingOpen(ts, thread, objects = null) {
  const mine = ts.filter((u) => u.created_by === 'responder').pop();
  if (mine?.pending !== true) return null;
  const resolvedAt = (thread?.updates ?? []).filter((u) => u.status === 'resolved').map((u) => String(u.at)).sort().pop() ?? '';
  if (resolvedAt > String(mine.created_at)) return null;
  const asked = ts.find((u) => u.created_by === 'supervisor' && u.question && u.created_at >= mine.created_at)?.created_at;
  const inbox = !asked ? [] : ts.filter((u) => u.created_by === 'supervisor' && u.question)
    .flatMap((u) => (objects ? objects.get(u.question) : logGet(u.question))?.updates ?? [])
    .filter((a) => a.answer !== undefined && writerClass(a.by) === 'owner' && !a.turn)
    .map((a) => ({ created_by: 'owner', created_at: a.at }));
  for (const s of ts) {
    if (s.created_by !== 'supervisor' || s.created_at < mine.created_at || s.question) continue;
    if (Date.parse(s.created_at) - Date.parse(mine.created_at) > RESPONDER_PENDING_MS) return null;
    const answers = owedIn([...ts, ...inbox].filter((u) => u.created_at < s.created_at), thread).filter((u) => answersTurn(u, 'supervisor'));
    if (!asked || !answers.length || answers.some((u) => u.created_at < asked)) return null;
  }
  return mine;
}
// The responder's guard: since its own last turn in the thread (or ever, with none) the supervisor has
// written, and the owner has said nothing it answers after that (kit-1527: once the supervisor answered
// a turn routed to it, words routed elsewhere don't count; with none routed to it, any do). A reply then
// would answer what the supervisor already answered (both backstop cases of the spine's Failure modes).
// Never while its own promise there is open (pendingOpen): the follow-up it owes is its to write. After
// the supervisor's own question (thread ask) only owner words routed to the responder lift it: the
// owner's answer to that question is the supervisor's (final-3b F2).
export function supervisorAnswered(threadId, objects = readLog().objects, writer = 'responder') {
  const ts = logTurns(threadId, objects);
  if (writer === 'responder' && pendingOpen(ts, objects.get(threadId), objects)) return false;
  const mine = ts.filter((u) => u.created_by === writer).pop()?.created_at ?? '';
  const sup = ts.filter((u) => u.created_by === 'supervisor' && !isSessionNotice(u)).pop();
  // an owner turn since, routed to this writer (kit-109: a session's by routed_session)
  const toMe = (u) => (writer === 'responder' ? u.routed_to === 'responder' : u.routed_to === 'session' && u.routed_session === writer);
  if (!sup || sup.created_at <= mine) return false;
  // kit-1527: when the supervisor answered an owner turn routed to this writer, only owner words this
  // writer answers (answersTurn) lift it, so its late reply to that turn needs --anyway; with none
  // routed to it before the supervisor's answer, any owner words since do (kit-103 R6c)
  const hadMine = ts.some((u) => u.created_by === 'owner' && u.created_at > mine && u.created_at <= sup.created_at && toMe(u));
  return !ts.some((u) => u.created_by === 'owner' && u.created_at > sup.created_at && (sup.question ? toMe(u) : !hadMine || answersTurn(u, writer)));
}
// A turn's first n characters on one line, for a terminal: control characters and runs of
// whitespace as one space, … when cut.
export function turnGist(text, n = 60) {
  const flat = Array.from(String(text ?? '').replace(UNSAFE_TEXT_ALL, ' ').replace(/\s+/g, ' ').trim());
  return `${flat.slice(0, n).join('')}${flat.length > n ? '…' : ''}`;
}
// The responder's queue: owed owner turns routed to it (routed_to, written by kit-104), in open
// threads, oldest first.
export function responderQueue(objects = readLog().objects) {
  const q = [];
  for (const t of objects.values()) {
    if (t.type !== 'thread' || t.status === 'resolved') continue;
    for (const u of owedTurns(t.id, objects)) if (u.routed_to === 'responder') q.push({ turn: u.id, thread: t.id, at: u.created_at, text: String(u.text ?? '') });
  }
  return q.sort((a, b) => a.at.localeCompare(b.at));
}
// kit-104: a turn routed to the responder still owed past this is overdue (the supervisor takes it,
// and every turn after it until it is answered); so is the responder's pending turn not followed up
// (pendingOpen) past RESPONDER_PENDING_MS, which is also how long a pending turn keeps it busy.
export const RESPONDER_OVERDUE_MS = 3 * 60000;
export const RESPONDER_PENDING_MS = 10 * 60000;
// Every thread's turns from a fold's objects, oldest first, in one pass.
export function turnsByThread(objects) {
  const m = new Map();
  for (const o of objects.values()) if (o.type === 'turn' && typeof o.thread === 'string') (m.get(o.thread) ?? m.set(o.thread, []).get(o.thread)).push(o);
  for (const ts of m.values()) ts.sort(byTime);
  return m;
}
// Whether the responder can take a turn now, from tmux alone: { problem } (the fleet's session or
// its window missing, its pane exited or at a shell; session says whether the fleet's session is
// up), { stuck: line } (a blocked-prompt pattern with no input box under it, or a menu or dialog the
// kit reads, which would hold a typed line), or { target } (an agent, asking nothing).
export function responderHealth() {
  const w = responderWindow();
  // a lookup that failed is unknown: no problem, so no responder-down and no relaunch
  if (w.has === null || w.there === null) return { unknown: `tmux did not answer about ${w.shown}`, session: true };
  if (!w.has) return { problem: `no tmux session "${w.session}"`, session: false };
  if (!w.there) return { problem: `no window ${w.shown}`, session: true };
  const { target, problem, unknown } = resolvePane(w.target);
  if (unknown) return { unknown: problem, session: true };
  if (problem) return { problem, session: true };
  // a prompt line with the agent's input box under it is the pane's content (an owner's typed turn,
  // the agent's own words), never a dialog: a dialog stands in place of the input box (kit-1527). So
  // the last input box decides: any prompt line after it, whichever it is, is a dialog (kit-1604)
  const waits = paneWaitingIn(RESPONDER_NAME);
  const tail = paneTails.get(RESPONDER_NAME) ?? [];
  const box = tail.findLastIndex((l, i) => PANE_INPUT.test(l) && inputBoxAt(tail, i) !== null);
  const [, promptRe] = PANE_WAITS.find(([k]) => k === 'prompt');
  const under = tail.slice(box + 1).find((l) => !PANE_CODE.test(l) && (promptRe.test(l) || PANE_TRUST.test(l)));
  if (waits && (waits.kind !== 'prompt' || under)) return { stuck: waits.kind === 'prompt' ? under.slice(0, 200) : waits.line, target, session: true };
  const asking = paneAsking(target);
  if (asking) {
    const lines = String(asking.kind === 'menu' ? asking.question ?? '' : asking.text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
    return { stuck: (lines.find((l) => ENTER_CONFIRMS.test(l)) ?? lines[0] ?? `a ${asking.kind}`).slice(0, 200), target, session: true };
  }
  return { target, session: true };
}
// Idle: no owner turn routed to it and typed is still owed, and its own newest turn (any thread)
// is not a pending one under RESPONDER_PENDING_MS old whose promise is still open (pendingOpen).
// Turns queued for it never make it busy.
export function responderIdle(objects, now = Date.now(), byThread = turnsByThread(objects)) {
  for (const [id, ts] of byThread) if (owedIn(ts, objects.get(id)).some((u) => u.routed_to === 'responder' && u.delivered === 'typed')) return false;
  const mine = [...byThread.values()].flat().filter((u) => u.created_by === 'responder').sort(byTime).pop();
  if (mine?.pending !== true || now - Date.parse(mine.created_at) >= RESPONDER_PENDING_MS) return true;
  // a promise its thread's resolve or a supervisor turn settled since keeps it busy no longer (kit-1527)
  return pendingOpen(byThread.get(mine.thread) ?? [], objects.get(mine.thread), objects)?.id !== mine.id;
}
// The responder's overdue turns, per open thread: an owner turn routed to it, still owed, older
// than RESPONDER_OVERDUE_MS; or its open promise (pendingOpen) older than RESPONDER_PENDING_MS.
// [{ thread, turn, why, min }], from the log alone (owedIn), so an answer or a resolve clears it.
export function responderOverdue(objects, now = Date.now(), byThread = turnsByThread(objects)) {
  const found = [];
  for (const [id, ts] of byThread) {
    const t = objects.get(id);
    if (t?.type !== 'thread' || t.status === 'resolved') continue;
    const late = owedIn(ts, t).find((u) => u.routed_to === 'responder' && now - Date.parse(u.created_at) > RESPONDER_OVERDUE_MS);
    if (late) { found.push({ thread: id, turn: late.id, why: 'owed', min: Math.floor((now - Date.parse(late.created_at)) / 60000) }); continue; }
    const p = pendingOpen(ts, t, objects);
    if (p && now - Date.parse(p.created_at) > RESPONDER_PENDING_MS) found.push({ thread: id, turn: p.id, why: 'pending', min: Math.floor((now - Date.parse(p.created_at)) / 60000) });
  }
  return found;
}
// The open handoffs to the supervisor, by thread: of those not settled by a supervisor turn after
// it (settledByLanding) and named by no reply's re, the newest per thread (an older one when the
// newest was answered). Map thread -> message id.
export function openHandoffs(objects = readLog().objects) {
  const replied = handledMessages(objects);
  const m = new Map();
  for (const o of [...objects.values()].filter((x) => x.type === 'message' && x.kind === 'handoff' && x.to === 'supervisor' && typeof x.thread === 'string').sort(byTime)) {
    if (!replied.has(o.id) && !settledByLanding(o, objects)) m.set(o.thread, o.id);
  }
  return m;
}
export const RESPONDER_NUDGE = '[devteam responder] a turn is waiting — devteam.mjs thread list --waiting --responder';
export const RESPONDER_NUDGE_MS = 60000;
export function nudgeResponder(now = Date.now()) {
  if (loadSettings().responder === false) return false;
  const objects = readLog().objects;
  if (!responderQueue(objects).length) return false;
  if (!responderIdle(objects, now)) return false;
  let at = 0;
  try { at = Date.parse(JSON.parse(readText(RESPONDER_NUDGE_FILE) ?? 'null')?.at) || 0; } catch {}
  // a time in the future (the clock stepped back) is no record, so it can't hold the nudge off for long
  if (at <= now && now - at < RESPONDER_NUDGE_MS) return false;
  const h = responderHealth();
  if (!h.target || h.stuck) return false;
  if (!typeInto(h.target, RESPONDER_NUDGE)) return false;
  writeJsonAtomic(RESPONDER_NUDGE_FILE, { at: new Date(now).toISOString() });
  return true;
}
export const RESPONDER_DOWN_HIGH_MS = 30 * 60000;
export function responderRecord() {
  try { const o = JSON.parse(readText(RESPONDER_STATE_FILE) ?? 'null'); return isObj(o) ? o : null; } catch { return null; }
}
// The responder down while it should run, or null: settings.responder on, the fleet neither parked
// nor drained for a move (what refuses its start), the fleet's session up and its window gone or its
// agent exited (responderHealth's problem; a pane stuck on a prompt is responder-stuck's, never
// restarted). relaunch: it ran here and nobody stopped it, so the accounts tick starts it again; a
// fleet that never started one, or stopped it, gets the finding only. stopped: stopped on purpose.
export function responderDown(s = loadSettings()) {
  if (s.responder === false || fleetMode() === 'park' || draining()) return null;
  const h = responderHealth();
  if (!h.session || !h.problem) return null;
  const rec = responderRecord();
  return { problem: h.problem, relaunch: typeof rec?.started === 'string' && rec.stopped === undefined, stopped: typeof rec?.stopped === 'string' };
}
// Start it again, as the supervisor's responder --resume does, in a child under the tick's budget
// (the start reads origin and runs the owner's trust command, and any refusal exits): 'relaunched',
// 'failed', 'gave-up' or null (not due), under the restart caps every relaunch shares.
export function relaunchResponder(budget) {
  const now = Date.now();
  const verdict = claimRestart(RESPONDER_NAME, budget, now);
  if (verdict !== 'go') return verdict;
  const r = relaunchChild([RESPONDER_NAME], null, budget);
  const ok = r.status === 0;
  const why = (r.stderr || r.error?.message || `exit ${r.status}`).trim().slice(0, 200);
  appendLog({ type: 'observation', source: 'pane', kind: 'session-relaunched', subject: RESPONDER_NAME, detail: ok ? "the responder's window was gone or its agent had exited, and it was started again as responder --resume would" : `the responder's window was gone or its agent had exited, and it could not be started again: ${why}`, detector: 'pane', source_key: `session-relaunched ${RESPONDER_NAME} ${now}` });
  if (!ok) out(`could not relaunch the responder: ${why}`);
  return ok ? 'relaunched' : 'failed';
}
// A thread's state in the supervisor's words (thread list, show): whose reply is owed, or the owner's move.
export const waitingWords = (v, overdue = false) => (v.waiting === 'nobody' ? 'nothing is waiting' : v.waiting === 'supervisor' ? 'waiting on the supervisor' : v.waiting === 'responder' ? `the responder has it${overdue ? ' · overdue' : ''}` : "the owner's move");
// Whether the worktree at dir changed <slug>'s folder since it left main: a tracked change against
// its merge-base with origin's main (committed or not), or an untracked file there. A copy older than
// main's but unchanged since the worktree was cut draws nothing. 'unreadable' when git can't say
// (no merge-base, a folder that isn't its own worktree, an error): the caller fails closed on it.
export function artifactChangedIn(dir, slug, main) {
  const top = responderGit(['rev-parse', '--show-toplevel'], dir);
  if (top.status !== 0 || realPath(top.stdout.trim()) !== realPath(dir)) {
    // not its own worktree, so git can't say. A stray plain folder (no .git entry at all) holding no
    // copy of the slug can't be drawing it, and never blocks every draft (final-1 F2); one with a
    // .git git can't read may be deleting the slug, so it stays unreadable (final-2 F3)
    let stray = false;
    try { fs.lstatSync(path.join(dir, '.git')); } catch { stray = true; }
    if (stray) try { fs.lstatSync(path.join(dir, ARTIFACTS_REL, slug)); } catch { return false; }
    return 'unreadable';
  }
  const mb = responderGit(['merge-base', 'HEAD', `origin/${main}`], dir);
  const base = mb.status === 0 ? mb.stdout.trim() : '';
  if (!base) return 'unreadable';
  const folder = `${ARTIFACTS_REL}/${slug}`;
  // the diff reads a private copy of the worktree's index, as responderDiffers does (kit-1832): git
  // diff refreshes a stale index and writes it back under index.lock, optional locks off or not (git
  // 2.39), which fails the session's own add or commit there; on the copy its refresh writes only the
  // copy. No index file is an empty one to git, as it is to the diff today. Anything that fails here
  // fails closed
  const ip = responderGit(['rev-parse', '--git-path', 'index'], dir);
  if (ip.status !== 0) return 'unreadable';
  let tmp = null;
  try {
    fs.mkdirSync(path.join(runDir, 'agent'), { recursive: true });
    tmp = fs.mkdtempSync(path.join(runDir, 'agent', 'draft-index-'));
    const copy = path.join(tmp, 'index');
    let fd = null;
    // non-blocking, and only a file: a fifo or device planted at the index's path would hang the read
    try { fd = fs.openSync(path.resolve(dir, ip.stdout.replace(/\r?\n$/, '')), fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0)); } catch (e) { if (e.code !== 'ENOENT') return 'unreadable'; }
    if (fd !== null) {
      try {
        // bytes and mtime from one open file, so a rename over the index mid-copy can't mix two. git
        // judges an entry racy against the index file's own mtime, so the copy keeps it, rounded down
        // (an older copy only makes more entries racy, never fewer)
        const st = fs.fstatSync(fd, { bigint: true });
        if (!st.isFile()) return 'unreadable';
        fs.writeFileSync(copy, fs.readFileSync(fd));
        const t = Number(st.mtimeNs / 1000000n - 1n) / 1000;
        fs.utimesSync(copy, t, t);
      } finally { fs.closeSync(fd); }
    }
    const diff = responderGit(['-c', 'core.splitIndex=false', 'diff', '--quiet', base, '--', folder], dir, { GIT_INDEX_FILE: copy });
    if (diff.status === 1) return true;
    if (diff.status !== 0) return 'unreadable';
  } catch { return 'unreadable'; } finally { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); }
  const ls = responderGit(['ls-files', '--others', '--exclude-standard', '--', folder], dir);
  if (ls.status !== 0) return 'unreadable';
  return ls.stdout.trim() !== '';
}
// Who draws <slug> besides the responder's own draft (chore-artifact-<slug>), as responder draft
// refuses: every worktree that changed its folder since it left main, and every other machine's
// branch that did (a local row hides those in remote_branches). Map key -> the words naming it and
// what to do instead; empty when the responder may draw it.
export function artifactDrawers(slug, main = loadSettings().main_branch) {
  const known = tickets();
  const found = new Map();
  const relay = (who) => `relay the owner's change with send ${who} "…" (thread <t-id>)`;
  const handOver = 'hand it over: send supervisor "…" --kind handoff --thread <t-id>';
  let names = [];
  try { names = fs.readdirSync(path.join(mainRoot, '.worktrees')); } catch {}
  for (const w of names) {
    if (w === `chore-artifact-${slug}`) continue;
    const dir = draftWorktree(w);
    if (!dir) continue;
    const changed = artifactChangedIn(dir, slug, main);
    if (!changed) continue;
    const where = `.worktrees/${w}`;
    if (changed === 'unreadable') { found.set(w, `${where} can't be read, so it may be drawing ${slug} (${w}); ${handOver}`); continue; }
    const rec = /^records-(.+)$/.exec(w);
    const session = known.has(w) || /^plan-./.test(w) ? w : rec && known.has(rec[1]) ? rec[1] : null;
    found.set(w, session ? `${slug} is being drawn in ${where} (${session}); ${relay(session)}` : `${slug} is being drawn in ${where} (${w}); ${handOver}`);
  }
  const branches = new Set();
  for (const a of draftArtifacts().filter((d) => d.slug === slug)) {
    if (String(a.at).startsWith('origin:')) branches.add(a.branch ?? String(a.at).slice('origin:'.length));
    for (const b of a.remote_branches ?? []) branches.add(b);
  }
  for (const b of branches) {
    const t = /^ticket\/(.+)$/.exec(b), p = /^plan\/(.+)$/.exec(b);
    const session = t && known.has(t[1]) ? t[1] : p ? `plan-${p[1]}` : null;
    const where = `branch ${b} on origin`;
    // keyed by the branch's own name, so it sorts among the worktrees by name
    found.set(`${b}\0branch`, session ? `${slug} is being drawn in ${where} (${session}); ${relay(session)}` : `${slug} is being drawn in ${where} (${b}); ${handOver}`);
  }
  return found;
}
// responder draft <slug> [--new --title t --summary s [--for '<json>'] [--kind k]]: the responder
// opens (or reuses) .worktrees/chore-artifact-<slug>, a chore worktree the supervisor lands with
// chore pr / merge --chore as any other. Refused, naming each one, while a ticket's, planner's or
// other session's worktree (or another machine's branch) draws the slug: the owner's change is
// relayed there. Every git call of its own goes through responderGit/responderOrigin, so nothing
// another session planted (a hook, an fsmonitor, a replace ref) runs as the responder.
export function responderDraft() {
  const slug = positional[1];
  const role = process.env.DEVTEAM_ROLE;
  // DEVTEAM_TICKET or DEVTEAM_FEATURE set at all, blank included, is a worker's or planner's session, as ownerWriter reads it (final-1 F3, final-2 F2)
  if (flags.owner || process.env.DEVTEAM_CHANNEL || process.env.DEVTEAM_TICKET !== undefined || process.env.DEVTEAM_FEATURE !== undefined || logWriter() !== 'responder' || ![undefined, '', 'responder'].includes(role)) die("responder draft: the responder's command; the supervisor opens a draft with chore start artifact-<slug>");
  const usage = 'usage: responder draft <slug> [--new --title "…" --summary "…" [--for \'["goal:g"]\'] [--kind mock|diagram|docs]]';
  if (!slug || !LINK_ID.test(slug) || positional.length > 2) die(usage);
  const title = flagStr('title'), summary = flagStr('summary');
  if (flags.new && (!title || !summary)) die('--new needs --title and --summary');
  const main = loadSettings().main_branch;
  const name = `chore-artifact-${slug}`;
  const wt = path.join(mainRoot, '.worktrees', name);
  const touch = () => { const now = new Date(); try { fs.utimesSync(wt, now, now); } catch {} };
  // a draft already there is the responder's own: used, whoever else draws the slug
  let there = null;
  try { there = fs.lstatSync(wt); } catch {}
  if (there) {
    // a link planted at the draft's path (to a ticket's worktree, say) is never taken as the draft,
    // and no git runs there: only the folder itself, at .worktrees/<name> (final-1 F1). Its .git file
    // names git's own admin dir for a worktree, which names this folder back, read from the files
    // before any git runs in it; checked again after the fetch, since the path can change meanwhile
    // (kit-1532, kit-105 final-2 F1)
    const notHere = () => die(`.worktrees/${name} is not a git worktree: move it aside, then responder draft ${slug} again`);
    const ownDraft = () => {
      try {
        const st = fs.lstatSync(wt);
        if (st.isSymbolicLink() || !st.isDirectory() || realPath(wt) !== path.join(realPath(path.join(mainRoot, '.worktrees')), name)) return false;
        if (!fs.lstatSync(path.join(wt, '.git')).isFile()) return false;
        const to = /^gitdir: (.+?)\r?\n?$/.exec(fs.readFileSync(path.join(wt, '.git'), 'utf8'))?.[1];
        const common = responderGit(['rev-parse', '--absolute-git-dir']).stdout.trim();
        if (!to || !common) return false;
        const admin = realPath(path.resolve(wt, to));
        if (path.dirname(admin) !== realPath(path.join(common, 'worktrees'))) return false;
        if (realPath(path.dirname(fs.readFileSync(path.join(admin, 'gitdir'), 'utf8').trim())) !== realPath(wt)) return false;
        const top = responderGit(['rev-parse', '--show-toplevel'], wt);
        return top.status === 0 && realPath(top.stdout.trim()) === realPath(wt);
      } catch { return false; }
    };
    if (!ownDraft()) notHere();
    if (flags.new) die(`.worktrees/${name} is already there: responder draft ${slug} edits it`);
    const st = responderGit(['status', '--porcelain'], wt);
    if (st.status !== 0) die(`.worktrees/${name}: git status failed: ${(st.stderr || '').trim()}`);
    if (st.stdout.trim()) { touch(); return out(realPath(wt)); }
    const fetched = responderOrigin(['fetch', '--quiet', 'origin', main]);
    if (fetched.status !== 0) die(`responder draft: fetching origin's ${main} failed: ${(fetched.stderr || '').trim() || `exit ${fetched.status}`}`);
    if (!ownDraft()) notHere();
    const head = responderGit(['rev-parse', 'HEAD'], wt).stdout?.trim();
    const onMain = responderGit(['merge-base', '--is-ancestor', 'HEAD', `origin/${main}`], wt).status === 0;
    // landed (merged, squashed, or never committed to): start again from main as it is now; a
    // pushed chore commit not yet merged is kept. The reset is the one choreWorktree's would run,
    // without its fetch: this run's own fetch just ran, and none follows the check above (kit-1532)
    if (onMain || (head && mergedAtSha(name, head))) {
      const r = responderGit(['-c', 'core.useReplaceRefs=false', 'checkout', '--quiet', '-B', name, `origin/${main}`], wt);
      if (r.status !== 0) die(`responder draft: resetting .worktrees/${name} failed: ${(r.stderr || '').trim() || `exit ${r.status}`}`);
    } else touch();
    return out(realPath(wt));
  }
  // a session drawing the slug: refused, naming each one
  const found = artifactDrawers(slug, main);
  if (found.size) die(`responder draft ${slug}: refused, nothing made:\n${[...found.keys()].sort().map((k) => `  ${found.get(k)}`).join('\n')}`);
  const landed = landedArtifacts().some((a) => a.slug === slug);
  if (!flags.new && !landed) die(`no artifact ${slug} on main; to start one: responder draft ${slug} --new --title "…" --summary "…"`);
  if (flags.new && landed) die(`${slug} is on main; responder draft ${slug} edits it`);
  // make it; a failed artifact new takes back only what this run made
  const had = responderGit(['rev-parse', '--verify', '-q', `refs/heads/${name}`]);
  const was = had.status === 0 ? had.stdout.trim() : null;
  choreWorktree(`artifact-${slug}`, { responder: true });
  if (flags.new) {
    const args = ['artifact', 'new', slug, '--title', title, '--summary', summary];
    if (flagStr('for') !== undefined) args.push('--for', flagStr('for'));
    if (flags.kind !== undefined) args.push('--kind', flagStr('kind') ?? '');
    const r = spawnSync(process.execPath, [ENTRY, ...args], { cwd: wt, env: { ...process.env, DEVTEAM_ROLE: 'responder' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 });
    if (r.stderr) process.stderr.write(r.stderr);
    if (r.status !== 0 || r.error) {
      responderGit(['worktree', 'remove', '--force', wt]);
      if (was) responderGit(['branch', '-f', name, was]);
      else responderGit(['branch', '-D', name]);
      die(`responder draft ${slug}: artifact new failed (${r.error?.message ?? `exit ${r.status}`}); the draft was taken back`);
    }
  }
  out(realPath(wt));
}
// Its help lines, in Setup and roles (HELP_SETUP reads them; this region sits above HELP).
export const RESPONDER_HELP = `  responder [--resume | --stop]   supervisor: the thread responder, a quick session that answers the owner's thread turns (window responder, .worktrees/responder at main, the owner's responder_command); --stop ends it, --resume restarts it in its window
  responder draft <slug> [--new --title t --summary s]   the responder: open (or reuse) .worktrees/chore-artifact-<slug> to edit a landed artifact, or start one there with --new; refused, naming the session, while a ticket or planner draws it
  prompt responder   the responder's prompt: its section of supervisor.md (§13)`;
// responder [--resume | --stop]: the supervisor starts, restarts or stops the responder.
export function cmdResponder() {
  if (positional[0] === 'draft') return responderDraft();
  // every channel is one of the owner's surfaces (the dashboard, the hub, the owner's terminal)
  if (flags.owner || process.env.DEVTEAM_CHANNEL) die('responder: the supervisor starts the responder (settings.responder turns it off)');
  supervisorOnly('responder');
  if (repoRoot !== mainRoot) die(`run this from the main checkout (${mainRoot})`);
  if (!sh('tmux', ['-V'])) die('tmux not found');
  // a stop always works: nothing else is checked
  // recorded, so the accounts tick leaves it stopped (responderDown)
  if (flags.stop) { const at = stopResponder(); writeJsonAtomic(RESPONDER_STATE_FILE, { stopped: nowIso() }); return out(at ? `stopped the responder (${at})` : 'no responder is running'); }
  const s = loadSettings();
  if (s.responder === false) die("settings.responder is off: the owner's thread turns go to the supervisor; set it true to start the responder");
  // a fleet park stops it (fleetOp) and keeps it stopped; a drain, or a goal's own hold, doesn't
  if (draining() || fleetMode() === 'park') die('the fleet is parked: the responder starts again after fleet unpark');
  const session = tmuxSession({ save: true });
  const early = responderWindowRefusal(responderWindow(session));
  if (early) die(early);
  // never refused at the memory ceiling, which holds new workers and planners: the responder is one
  // small session per project, and the box's restarts come from far bigger causes (the accounts
  // tick's relaunch says why)
  // the owner's settings as origin's main has them: unset or blank responder_command means agent_command
  const { sha, settings: owned } = responderMain(s);
  const rc = owned.responder_command;
  const ownCommand = typeof rc === 'string' && rc.trim();
  let cmd = ownCommand ? rc : owned.agent_command;
  // its worktree, detached at that commit, moved there at each start. One that isn't its own is
  // refused before any git runs in it, and so is any local change (a refresh would keep what git
  // doesn't have to overwrite); ignored files, which git would keep too, are removed (final-1 F3).
  const R = repo('home');
  const mb = owned.main_branch;
  const wt = path.join(mainRoot, '.worktrees', RESPONDER_NAME);
  let found = null;
  try { found = fs.lstatSync(wt); } catch {}
  if (!found) {
    // removed by hand: git's record of it goes first (final-1b F4)
    responderGit(['worktree', 'prune']);
    const add = pastHalfMade(() => { const r = responderGit(['worktree', 'add', '--quiet', '--detach', wt, sha]); return { ...r, ok: r.status === 0, err: r.stderr }; }, { common: commonDir, wt });
    if (add.status !== 0) die(`${wt}: could not add it at ${sha.slice(0, 8)}: ${String(add.stderr ?? '').trim() || `exit ${add.status}`}${add.note}`);
  } else {
    const bad = responderWorktreeProblem(wt);
    if (bad) die(bad);
    const planted = responderPlanted(wt, sha);
    if (planted) die(planted);
    const dirty = responderDirty(wt, owned.worktree_files);
    if (dirty === null) die(`${wt}: git status failed there, so the responder's worktree is left as it is`);
    const changed = (hits) => die(`${wt} has local changes (${plural(hits.length, 'path')}, first ${hits[0]}): the responder starts from main, so clear them or remove the worktree, then responder again`);
    if (dirty.length) changed(dirty);
    const clean = responderGit(['clean', '-ffdXq'], wt);
    if (clean.status !== 0) die(`${wt}: could not clear its ignored files: ${String(clean.stderr ?? '').trim() || `exit ${clean.status}`}`);
    const r = responderGit(['checkout', '--quiet', '--detach', sha], wt);
    if (r.status !== 0) die(`${wt}: could not move it to ${sha.slice(0, 8)}: ${String(r.stderr ?? '').trim() || `exit ${r.status}`}`);
    const differs = responderDiffers(wt, sha);
    if (differs === null) die(`${wt}: could not compare it with ${sha.slice(0, 8)}, so the responder's worktree is left as it is`);
    if (differs.length) changed(differs);
    // again, with every git call behind it: a nested repo put at a gitlink after the first look,
    // which the flagged status and compare never enter (final-4 F3)
    const after = responderPlanted(wt, sha);
    if (after) die(after);
  }
  responderSeed(wt, owned.worktree_files, R);
  trustWorktree(wt, owned, R);
  fs.mkdirSync(path.join(runDir, 'prompts'), { recursive: true });
  const promptFile = path.join(runDir, 'prompts', `${RESPONDER_NAME}.txt`);
  fs.writeFileSync(promptFile, `${promptFor(RESPONDER_NAME)}\n`);
  class Refused extends Error {}
  const refuse = (m) => { throw new Refused(m); };
  try {
    // the look at the window and the typing under one lock, so two starts at once can't both type
    withLock(path.join(runDir, `launch-${RESPONDER_NAME}`), () => {
      let w = responderWindow(session);
      const late = responderWindowRefusal(w);
      if (late) refuse(late);
      // a window left there (a shell, or a pane that has exited) is opened anew, so the agent always
      // starts in the worktree, never in whatever folder that shell was in (final-1b F1)
      const again = w.there;
      if (w.there) { tmux(['kill-window', '-t', w.target]); w = responderWindow(session); if (w.there !== false && w.has !== false) refuse(`could not close ${w.shown}; close it, then responder`); }
      if (!w.has) { if (sh('tmux', ['new-session', '-d', '-s', session, '-n', RESPONDER_NAME, '-c', wt], { env: tmuxServerEnv() }) === null) refuse('could not start tmux'); }
      else if (!w.there && !tmux(['new-window', '-d', '-t', `=${session}`, '-n', RESPONDER_NAME, '-c', wt])) refuse(`could not open ${w.shown}`);
      const type = (line) => { if (!typeNow(w.target, line)) refuse(`could not type into ${w.shown}; responder --resume starts it`); };
      type(`export DEVTEAM_HOME=${shq(mainRoot)} DEVTEAM_RUN=${shq(runDir)} DEVTEAM_ROLE='responder'`);
      // the agent command runs in Claude Code's fast mode (fastMode in its settings file): replies to
      // the owner are latency-bound, and fast mode is the same model at a higher speed, so the reply
      // keeps the agent's quality. The owner's own responder_command is run as given, never sped up.
      if (/^claude(\s|$)/.test(cmd)) cmd = cmd.replace(/^claude/, `claude --settings '${claudePolicy(RESPONDER_NAME, owned, mb, { fastMode: !ownCommand })}'`);
      // a ticket or feature from the tmux server's environment is never the responder's: env -u, which works in any shell
      type(`env -u DEVTEAM_TICKET -u DEVTEAM_FEATURE ${sessionMarkerPrefix(session)}${cmd} ${shq(promptPointer(promptFile))}`);
      writeJsonAtomic(RESPONDER_STATE_FILE, { started: nowIso() });
      out(`${again ? 'restarted' : 'started'} the responder in ${w.shown} at ${wt}`);
    });
  } catch (e) {
    if (e instanceof Refused) die(e.message);
    throw e;
  }
}
/* responder-session end */
/* sessionBinding start */
// kit-109: threads bound to a session. A thread's subject binds it to one ticket or planner writer
// (boundWriter): that writer may reply and hand over there, and while it is live and not overdue the
// owner's turns there are routed to it and typed into its pane alone (sessionRoute, rule 2 of
// responderRoute). Static: the subject and the log, never tmux or a worktree.
export const SESSION_OVERDUE_MS = 5 * 60000;
export const SESSION_PENDING_MS = 10 * 60000;
export const PLAN_WRITER = /^plan-[a-z0-9]+(-[a-z0-9]+)*$/;
// The ticket or planner a subject binds to, or null: a ticket item that names a ticket in the log; a
// planner item (its feature); an artifact drawn in a ticket's or planner's worktree (never a chore-*
// one, main or a tree); a preview its current record says that session offered.
export function boundWriter(subject, objects = readLog().objects) {
  if (!isObj(subject)) return null;
  const ticket = (id) => typeof id === 'string' && objects.get(id)?.type === 'ticket' && writerClass(id) === 'ticket';
  const session = (w) => (ticket(w) || (typeof w === 'string' && PLAN_WRITER.test(w)) ? w : null);
  if (subject.kind === 'item' && typeof subject.ref === 'string') {
    const i = subject.ref.indexOf(':');
    const [k, id] = [subject.ref.slice(0, i), subject.ref.slice(i + 1)];
    if (k === 'ticket') return ticket(id) ? id : null;
    if (k === 'planner') return session(`plan-${id}`);
    return null;
  }
  if (subject.kind === 'artifact') return typeof subject.at === 'string' && !subject.at.startsWith('chore-') ? session(subject.at) : null;
  if (subject.kind === 'preview') return session(readPreviews().find((r) => r.name === subject.name)?.session ?? null);
  return null;
}
// null when w is a live session, else why not: a ticket at work (not parked, done or merged) or a
// planner in flight and not parked, whose window in the fleet's session runs an agent (not gone,
// dead or a shell)
export function sessionLive(w) {
  const cls = writerClass(w);
  if (cls === 'ticket') { if (!activeWorker(w)) return `${w} isn't at work (parked, done or merged)`; }
  else if (cls === 'planner') {
    const p = planners().find((x) => x?.feature === w.slice('plan-'.length));
    if (!p) return `${w} isn't planning`;
    if (p.parked) return `${w} is parked`;
  } else if (cls === 'session') {
    const t = sessionThreadOf(w);
    if (threadSessionState(t) !== 'live') return `${w} is ${threadSessionState(t)}`;
  } else return 'not a session';
  return resolvePane(tmuxTarget(w)).problem ?? null;
}
// Every session's overdue turns, by writer (spec item 6), in open threads only and whether or not the
// session is live: an owner turn routed to it still owed (owedIn: answered by it or the supervisor)
// past SESSION_OVERDUE_MS; or its newest turn in a thread, pending and the thread's last, past
// SESSION_PENDING_MS. From the log alone, so an answer or a resolve clears it. Map w -> [{ thread,
// turn, why, min }].
export function sessionsOverdue(objects = readLog().objects, now = Date.now(), byThread = turnsByThread(objects)) {
  const m = new Map();
  const add = (w, o) => (m.get(w) ?? m.set(w, []).get(w)).push(o);
  for (const [id, ts] of byThread) {
    const t = objects.get(id);
    if (t?.type !== 'thread' || t.status === 'resolved') continue;
    for (const u of owedIn(ts, t)) {
      const age = now - Date.parse(u.created_at);
      if (u.routed_to === 'session' && typeof u.routed_session === 'string' && age > SESSION_OVERDUE_MS) add(u.routed_session, { thread: id, turn: u.id, why: 'owed', min: Math.floor(age / 60000) });
    }
    const last = ts[ts.length - 1];
    const age = last ? now - Date.parse(last.created_at) : 0;
    if (last?.pending === true && ['ticket', 'planner'].includes(writerClass(last.created_by)) && age > SESSION_PENDING_MS) add(last.created_by, { thread: id, turn: last.id, why: 'pending', min: Math.floor(age / 60000) });
  }
  return m;
}
// The turns that make w overdue: while there are any, sessionRoute skips w
export function sessionOverdue(w, objects = readLog().objects, now = Date.now()) {
  return sessionsOverdue(objects, now).get(w) ?? [];
}
// The session the owner's next turn in t goes to, or null: the setting on (anything but false), a
// subject that binds (an artifact never routes: its notes are handed over, kit-144), the session live
// and nothing of its overdue
export function sessionRoute(t, objects = readLog().objects, s = loadSettings(), now = Date.now()) {
  if (s.session_threads === false || !isObj(t.subject) || t.subject.kind === 'artifact') return null;
  const w = boundWriter(t.subject, objects);
  if (!w || sessionLive(w) !== null || sessionOverdue(w, objects, now).length) return null;
  return w;
}
// w in the owner's words: the agent on its ticket's title, or the planner for its feature
// One line of plain text wherever it prints (thread show's headers, --waiting, session-overdue): a
// title is a planner's words, so a line break or an escape in it never starts a line of its own.
export function sessionWords(w, objects = readLog().objects) {
  if (writerClass(w) === 'planner') return `the planner for ${w.slice('plan-'.length)}`;
  if (writerClass(w) === 'session') return "this thread's agent";
  const raw = objects.get(w)?.title;
  const title = typeof raw === 'string' ? raw.replace(UNSAFE_TEXT_ALL, ' ').replace(/\s+/g, ' ').trim() : '';
  return `the agent on ${title || w}`;
}
/* sessionBinding end */
/* threadSessions start */
// One line in a thread from the kit about its session (a start that failed, a turn that waits): a
// notice, never a question. A refusal (die, thrown here) is dropped: it never fails the turn already written.
export function threadSessionNotice(t, text) {
  const was = dieThrows;
  setDieThrows((true));
  try { appendLog({ type: 'turn', thread: t, text, no_ask: 'a notice' }, 'supervisor'); return true; } catch { return false; } finally { setDieThrows((was)); }
}
// Interactive threads (IT-1): each owner thread's own agent session, session-<thread id>, in its own
// tmux window (named so), worktree (.worktrees/session-<t>) and branch (session/<t>), started with the
// project's agent_command and the orientation prompt (process/thread.md, prompt thread --thread).
// States, on the thread: live (its window runs an agent), asleep (its worktree kept, no window) or
// closed (the thread resolved, or no worktree). An idle one sleeps after session_idle_minutes, and the
// owner's next turn wakes it (resume_command, its own conversation). At most session_max_live are live
// per project, one more at the hard ceiling while every live one is mid-task. Each start and sleep is
// a worker-slots act ("made|resumed session …", "slept session …"), so the log, the pool and the
// supervisor see the work.
export const SESSION_SILENCE_MS = 10000; // a busy session's held turn waits for this much quiet on its pane
export const SESSION_HOLD_MAX_MS = 120000; // and is typed after this long held, whatever the pane shows
export const SESSION_ASLEEP_MAX_MS = 7 * 86400000; // an asleep session's worktree goes after this, its branch pushed
export const SESSION_CEILING_EXTRA = 1; // the hard ceiling: session_max_live plus this, while every live one is mid-task
export const SESSION_PANE = { cols: 100, rows: 40 }; // IT-2: a session's pane, fixed (terminal@1.1 §10)
// On top of worker_denied_commands (Claude Code's deny rules): worktrees share branch refs, so a
// session never moves or pushes another branch from its own worktree.
export const SESSION_DENIED = ['git update-ref*', 'git branch -f*', 'git branch --force*', 'git push*ticket/*', 'git push*plan/*', 'git push*chore-*'];
export const threadSessionName = (t) => `session-${t}`;
export const threadSessionWorktree = (t) => path.join(mainRoot, '.worktrees', threadSessionName(t));
// The orientation prompt: process/thread.md between its markers, filled in for this thread.
export function sessionPrompt(t) {
  const src = readText(path.join(kitDir, 'process', 'thread.md')) ?? die('no process/thread.md in this kit: sync the kit');
  const m = /<!-- prompt start -->\n([\s\S]*?)\n<!-- prompt end -->/.exec(src);
  if (!m) die('process/thread.md has no prompt between its markers');
  const fill = { PROJECT: loadSettings().project ?? path.basename(mainRoot), THREAD: t, BRANCH: `session/${t}`, WORKTREE: threadSessionWorktree(t), KIT: path.join(kitDir, 'scripts', 'devteam.mjs') };
  return m[1].replace(/\{\{([A-Z]+)\}\}/g, (all, k) => fill[k] ?? all);
}
// Every thread session's window in this project's tmux session: name -> target
export function threadSessionWindows() {
  const names = (sh('tmux', ['list-windows', '-t', `=${tmuxSession()}`, '-F', '#W']) ?? '').split('\n').filter((n) => SESSION_WRITER.test(n));
  return new Map(names.map((n) => [n, tmuxTarget(n)]));
}
// Whether a session's window is up: true while its agent runs; 'starting' while its pane is alive at
// a shell prompt within SESSION_HOLD_MAX_MS of its launch (its prompt file is written then), the agent
// not yet up, so a turn then is held and never types a second launch; else false. An agent that has
// already ended (the launch line's exit mark, sessionExitFile) is false at once, whenever it ended:
// a crash in its first minutes is not read as starting, and holds no slot.
export const sessionExitFile = (name) => path.join(runDir, 'session-exit', name);
export function threadSessionUp(name, target = tmuxTarget(name)) {
  const r = resolvePane(target);
  if (!r.problem) return true;
  if (!r.problem.startsWith('no agent is running in ')) return false;
  try {
    const at = fs.statSync(path.join(runDir, 'prompts', `${name}.txt`)).mtimeMs;
    if (!(Date.now() - at < SESSION_HOLD_MAX_MS)) return false;
    // the mark names the launch it ends (its prompt file's mtime): another launch's is ignored, however
    // late it was written (kit-1273); an empty one (an older kit's launch line) keeps the 1 s slack
    try { const mark = fs.readFileSync(sessionExitFile(name), 'utf8').trim(); if (mark ? mark === String(at) : fs.statSync(sessionExitFile(name)).mtimeMs >= at - 1000) return false; } catch {}
    return 'starting';
  } catch { return false; }
}
// IT-2: each open thread's own session, for the thread's state badge (hello --pane's, so the
// dashboard's own process never asks tmux; owner_sessions off: null). { <t>: none | starting | working |
// asking | live | asleep }, a closed thread left out (the page shows closed from the thread). none:
// not started (no window, no worktree); starting: its pane still at the shell it was launched from;
// asking (waiting on you): the session's latest turn asked (--asks) and no owner turn came after it;
// working: busy on screen, or output in the last SESSION_SILENCE_MS; live: plain. One list-panes for
// all, one capture per live one.
export function threadSessionBadges(now = Date.now()) {
  if (loadSettings().owner_sessions !== true) return null;
  const { objects } = threadLog();
  const open = [...objects.values()].filter((o) => o.type === 'thread' && o.status !== 'resolved').map((o) => o.id);
  if (!open.length) return {};
  const last = new Map();
  for (const o of [...objects.values()].filter((x) => x.type === 'turn').sort(byTime)) if (open.includes(o.thread) && (o.created_by === 'owner' || writerClass(String(o.created_by)) === 'session')) last.set(o.thread, o);
  const rows = sh('tmux', ['list-panes', '-s', '-t', `=${tmuxSession()}`, '-F', '#{window_name}\t#{pane_id}\t#{pane_current_command}\t#{window_activity}']) ?? '';
  const panes = new Map(rows.split('\n').map((l) => l.split('\t')).filter((r) => r.length >= 4).map(([w, ...r]) => [w, r]));
  const out = {};
  for (const t of open) {
    const p = panes.get(threadSessionName(t));
    if (!p) { out[t] = fs.existsSync(threadSessionWorktree(t)) ? 'asleep' : 'none'; continue; }
    const [pane, cmd, activity] = p;
    if (SHELLS.has(cmd.replace(/^-/, ''))) { out[t] = 'starting'; continue; }
    const asked = last.get(t);
    if (asked && asked.created_by !== 'owner' && asked.asks === true) { out[t] = 'asking'; continue; }
    const screen = paneScreen(pane);
    out[t] = screen.some((l) => PANE_BUSY.test(l)) || now - Number(activity) * 1000 < SESSION_SILENCE_MS ? 'working' : 'live';
  }
  return out;
}
// live | asleep | closed, for thread t (a session starting is live)
export function threadSessionState(t, objects = threadLog().objects) {
  const th = objects.get(t);
  if (th?.type !== 'thread' || th.status === 'resolved') return 'closed';
  if (threadSessionWindows().has(threadSessionName(t)) && threadSessionUp(threadSessionName(t))) return 'live';
  return fs.existsSync(threadSessionWorktree(t)) ? 'asleep' : 'closed';
}
// Whether a live session's pane says it is at work: the busy marker on screen, or output in the last
// SESSION_SILENCE_MS (the silence rule, for a harness whose marker the kit doesn't know)
export function threadSessionBusy(target, now = Date.now()) {
  // one starting is busy: its agent isn't at its input box yet
  const name = String(target).slice(String(target).lastIndexOf(':') + 1);
  if (SESSION_WRITER.test(name) && threadSessionUp(name, target) === 'starting') return true;
  const screen = paneScreen(target);
  if (screen.some((l) => PANE_BUSY.test(l))) return true;
  const at = windowActivityMs(target);
  return !(now - at >= SESSION_SILENCE_MS);
}
// The worker slots live thread sessions hold (IT-1: each live one takes a slot toward
// max_active_tickets, in ready, next-step, metrics and the auto-start; an asleep one none), once a run.
export const threadSessionSlots = () => memo('threadSessionSlots', () => threadSessionLiveCount());
export const threadSessionLiveCount = () => [...threadSessionWindows()].filter(([n, x]) => threadSessionUp(n, x)).length;
// Put one session to sleep: its window closes under its pane's typing lock (no kit writer types
// between the look and the close), its worktree and conversation kept. One act. True when it slept.
export function sleepThreadSession(t, why) {
  const name = threadSessionName(t);
  const target = tmuxTarget(name);
  if (!threadSessionWindows().has(name)) return false;
  const look = Date.now();
  const up = threadSessionUp(name, target);
  // the suspend machinery's checks (kit's worker suspend): never one starting, and an agent only at its
  // prompt with nothing of its own still running; a window whose agent has exited (its pane at a
  // shell, past the start) closes whatever it shows
  if (up === 'starting' || (up === true && !threadSessionSleepable(target))) return false;
  // tests only: the gap between the look and the lock held open while this file is there (60 s at most);
  // <file>.at says the look's time
  const gap = process.env.DEVTEAM_TEST_SLEEP_GAP_FILE;
  if (gap && fs.existsSync(gap)) {
    try { fs.writeFileSync(`${gap}.at`, `${look}\n`); } catch {}
    for (let i = 0; i < 240 && fs.existsSync(gap); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
  }
  const held = typeLock.run(target, () => {
    // everything read again under the lock (IT-1 final-o's follow-ups, kit-1273), so a turn that came
    // between the first look and the lock is never closed with the window: the pane's look (a line in
    // its input box, or the agent at work on it), a line the kit typed into it since the look (typeNow
    // records it right after its keys, before the pane shows anything: a second's slack), and a line
    // held for it
    if (up === true && !threadSessionSleepable(target)) return false;
    // (an agent that has exited loses nothing with its window: those reads are for a live one)
    if (up === true && (lastTypedMs(target) >= look - 1000 || heldPending(`${tmuxSession()}:${name}`))) return false;
    appendLog({ type: 'act', class: 'worker-slots', what: `slept session ${name}: ${why}`, refs: [t], reversible: true }, 'supervisor');
    return !!tmux(['kill-window', '-t', target]);
  });
  return !held.busy && held.value === true;
}
// Whether a live session may be put to sleep with nothing lost: its agent idle at an empty prompt
// (paneIdleAtPrompt) with no work of its own still running (agentOwnWork, kit-1261: a background
// shell, a watch, a reviewer; its stdio servers, the MCP servers Claude Code starts, are not work and
// end with it). As the idle relaunch and the background-work reads judge it; unknown is no.
export const threadSessionSleepable = (target) => paneIdleAtPrompt(target) && !agentOwnWork(target);
// Room for one more live session: under the cap, or the longest-idle waiting one put to sleep, or
// one past the cap while every live one is mid-task (the hard ceiling); else why not. A session is
// idle here only as the suspend machinery reads one (threadSessionSleepable) and quiet (no busy marker,
// no output for SESSION_SILENCE_MS): one running a command, however quiet, is mid-task.
export function threadSessionRoom(s = loadSettings(), now = Date.now()) {
  const cap = Number.isInteger(s.session_max_live) ? s.session_max_live : SETTINGS_DEFAULTS.session_max_live;
  const windows = threadSessionWindows();
  const live = [...windows].filter(([n, x]) => threadSessionUp(n, x));
  // a start still setting up (no window yet) holds its place
  let starting = 0;
  try { starting = fs.readdirSync(path.join(runDir, 'session-start')).map((f) => f.replace(/\.json$/, '')).filter((n) => !windows.has(n) && sessionStarting(n, now)).length; } catch {}
  if (live.length + starting < cap) return null;
  const idle = live.filter(([n, x]) => threadSessionUp(n, x) === true && !threadSessionBusy(x, now) && threadSessionSleepable(x)).sort((a, b) => windowActivityMs(a[1]) - windowActivityMs(b[1]));
  for (const [n] of idle) if (sleepThreadSession(n.slice('session-'.length), `the live cap (${cap}) was full, and it was the longest idle`)) return null;
  if (live.length + starting < cap + SESSION_CEILING_EXTRA) return null;
  return `${live.length + starting} thread sessions are live and every one is mid-task, the hard ceiling (session_max_live ${cap} plus ${SESSION_CEILING_EXTRA})`;
}
// A start in progress, outside the launch lock (its worktree, worktree_setup, the agent's trust): a
// file under run/session-start/ for as long as it runs (SESSION_START_MAX_MS at most, the setup slot's
// own bound and then some), so a turn meanwhile is held, never a second launch typed into the window.
// The worktree's first launch is marked under run/session-launched/: only a worktree whose agent ran
// before is resumed (resume_command); one whose setup failed is set up again at its next start.
export const SESSION_START_MAX_MS = 20 * 60000;
export const sessionStartFile = (name) => path.join(runDir, 'session-start', `${name}.json`);
export const sessionLaunchedFile = (name) => path.join(runDir, 'session-launched', name);
export function sessionStarting(name, now = Date.now()) {
  try { const at = fs.statSync(sessionStartFile(name)).mtimeMs; return now - at < SESSION_START_MAX_MS && at <= now + 60000; } catch { return false; }
}
// Why no session may start now beside the cap: the fleet drained or parked (a fleet op in force, or an
// old drain), or the machine's memory at its ceiling. null when one may.
export function threadSessionHeld(s = loadSettings()) {
  const legacy = draining();
  if (legacy) return `the fleet is drained (${legacy.id})`;
  const op = fleetOpInForce();
  if (op?.fleet && op.mode && op.mode !== 'run') return `the fleet is ${holdWords(op.mode)}`;
  const mem = memoryFull(s);
  return mem ? mem.words : null;
}
// The command a session's agent starts with: agent_command, or resume_command for a worktree whose
// agent ran before. A resume_command left at the kit's (Claude Code's) default never resumes another
// harness: a fleet that named its own agent_command starts it afresh, and the agent reads the thread.
export function threadSessionCommand(s, again) {
  if (!again) return s.agent_command;
  const claude = (c) => /^(?:\S*\/)?claude(\s|$)/.test(String(c ?? '').trim());
  if (s.resume_command === SETTINGS_DEFAULTS.resume_command && !claude(s.agent_command)) return s.agent_command;
  return s.resume_command;
}
// Start (or resume, when its worktree's agent ran before) thread t's session. Called by session
// start|resume --thread, by the owner's turn's delivery (routing rule 3) and by the tick for a turn that
// waits. Returns { target, made, resumed }, { target, made: false, starting } while another start runs,
// or { problem, wait } (wait: no room now, the turn waits and the tick tries again; else the start failed).
export function startThreadSession(t, { resume = null } = {}) {
  const s = loadSettings();
  if (s.owner_sessions !== true) return { problem: 'owner_sessions is off' };
  // not in the log as this process read it: it may have been made since (the tick lists the held turns from
  // disk, after its read), so the log is read again before the thread is called missing (kit-2315)
  if (threadLog().objects.get(t)?.type !== 'thread') dropLogCache();
  const th = threadLog().objects.get(t);
  if (th?.type !== 'thread') return { problem: `no thread ${t}` };
  if (th.status === 'resolved') return { problem: `${t} is resolved` };
  if (!sh('tmux', ['-V'])) return { problem: 'tmux not found' };
  const name = threadSessionName(t);
  const wt = threadSessionWorktree(t);
  const branch = `session/${t}`;
  const lock = path.join(runDir, `launch-${name}`);
  const startFile = sessionStartFile(name);
  const target = tmuxTarget(name);
  try {
    const first = withLock(lock, () => {
      tmuxSession({ save: true });
      if (threadSessionWindows().has(name) && threadSessionUp(name, target)) return { target, made: false };
      if (sessionStarting(name)) return { target, made: false, starting: true };
      const held = threadSessionHeld(s);
      if (held) return { problem: held, wait: true };
      const room = threadSessionRoom(s);
      if (room) return { problem: room, wait: true };
      fs.mkdirSync(path.dirname(startFile), { recursive: true });
      fs.writeFileSync(startFile, JSON.stringify({ pid: process.pid, at: nowIso() }));
      return null;
    });
    if (first) return first;
    try {
      const R = repo('home');
      const mb = R.settings.main_branch;
      if (!fs.existsSync(wt)) {
        fs.mkdirSync(path.dirname(wt), { recursive: true });
        fs.rmSync(sessionLaunchedFile(name), { force: true });
        const had = resolveCommit(`refs/heads/${branch}`);
        const r = had ? gitRun(['worktree', 'add', '--quiet', wt, branch], R.root) : gitRun(['worktree', 'add', '--quiet', '-b', branch, wt, resolveCommit(`refs/remotes/origin/${mb}`) ? `origin/${mb}` : mb], R.root);
        if (r.status !== 0) return { problem: `could not make its worktree at ${wt}: ${String(r.err ?? r.stderr ?? '').trim().split('\n')[0]}` };
      }
      // worktree_setup on every start until it has passed once (its marker): one that failed runs again
      const was = dieThrows;
      setDieThrows((true));
      try { seedWorktree(wt, { repo: R, session: true }); } catch (e) { return { problem: `its setup failed: ${String(e?.message ?? e).split('\n')[0]}` }; } finally { setDieThrows((was)); }
      trustWorktree(wt, R.settings, R);
      const again = resume ?? fs.existsSync(sessionLaunchedFile(name));
      return withLock(lock, () => {
        const session = tmuxSession({ save: true });
        if (threadSessionWindows().has(name) && threadSessionUp(name, target)) return { target, made: false };
        // the last launch's exit mark goes first, before the prompt file that starts the 'starting' read
        fs.rmSync(sessionExitFile(name), { force: true });
        fs.mkdirSync(path.join(runDir, 'prompts'), { recursive: true });
        fs.mkdirSync(path.dirname(sessionExitFile(name)), { recursive: true });
        const promptFile = path.join(runDir, 'prompts', `${name}.txt`);
        fs.writeFileSync(promptFile, `${sessionPrompt(t)}\n`);
        const launchId = String(fs.statSync(promptFile).mtimeMs);
        let fresh = false;
        if (!tmux(['has-session', '-t', `=${session}`])) { fresh = sh('tmux', ['new-session', '-d', '-s', session, '-n', name, '-c', wt], { env: tmuxServerEnv() }) !== null; if (!fresh) return { problem: 'could not start tmux' }; }
        if (!fresh && !threadSessionWindows().has(name)) tmux(['new-window', '-d', '-t', `=${session}`, '-n', name, '-c', wt]);
        // IT-2 (terminal@1.1 §10): a session's pane at a fixed size, 100 columns by 40 rows, that no tmux
        // client attaching resizes, so the Terminal view can always show it whole
        tmux(['set-option', '-w', '-t', target, 'window-size', 'manual', ';', 'resize-window', '-t', target, '-x', String(SESSION_PANE.cols), '-y', String(SESSION_PANE.rows)]);
        if (!typeNow(target, `export DEVTEAM_HOME=${shq(mainRoot)} DEVTEAM_RUN=${shq(runDir)} DEVTEAM_ROLE='session' DEVTEAM_THREAD='${t}'`)) return { problem: `could not type into ${session}:${name}` };
        let cmd = threadSessionCommand(s, again);
        // Claude Code by its name or its path: its policy (deny rules, the stop hook) travels with the launch
        if (/^(?:\S*\/)?claude(\s|$)/.test(cmd ?? '')) cmd = cmd.replace(/^((?:\S*\/)?claude)/, `$1 --settings '${claudePolicy(name, { ...s, worker_denied_commands: [...(s.worker_denied_commands ?? []), ...SESSION_DENIED] }, mb, { stopHook: true })}'`);
        // the agent's end marks its exit file with this launch's id (any shell: `;` and `echo >` are
        // everywhere), so a crash right after launch reads as ended at once, not as starting, and the
        // previous launch's late mark never ends this one (threadSessionUp)
        if (!typeNow(target, `${sessionMarkerPrefix()}${cmd} ${shq(promptPointer(promptFile))}; echo ${shq(launchId)} > ${shq(sessionExitFile(name))}`)) return { problem: `could not start the agent in ${session}:${name}` };
        fs.mkdirSync(path.dirname(sessionLaunchedFile(name)), { recursive: true });
        fs.writeFileSync(sessionLaunchedFile(name), `${nowIso()}\n`);
        appendLog({ type: 'act', class: 'worker-slots', what: `${again ? 'resumed' : 'made'} session ${name} in ${session}:${name} at ${wt}`, refs: [t], reversible: true }, 'supervisor');
        // its start, said in the thread once per launch (kit-1273)
        threadSessionNotice(t, again ? "This thread's agent woke up; it reads this thread and replies here." : "This thread's agent started; it reads this thread and replies here.");
        return { target, made: true, resumed: again };
      });
    } finally {
      fs.rmSync(startFile, { force: true });
    }
  } catch (e) {
    return { problem: String(e?.message ?? e).split('\n')[0] };
  }
}
// Whether the thread already says its agent couldn't start, with no other notice and no owner's turn since: the
// tick tries again each minute, and says it once. (A Send that finds a start running writes no notice.)
const COULD_NOT_START = "This thread's agent couldn't start";
function startFailureSaid(t) {
  const last = logTurns(t, threadLog().objects).filter((u) => u.no_ask === 'a notice' || u.created_by === 'owner').at(-1);
  return last?.no_ask === 'a notice' && String(last.text).startsWith(COULD_NOT_START);
}
// a window whose agent is gone, by tmux's own answer: a held line starts it as it starts one with no window
const threadSessionEnded = (name) => { const p = resolvePane(tmuxTarget(name)); return !!p.problem && !p.unknown && threadSessionUp(name) === false; };
// Whether its agent ended with every line held for it older than its last launch: it was started for
// them and never took them (it quits as it starts, say), so starting it again is the owner's next turn's.
function startedForNothing(name, key) {
  let launched = NaN;
  try { launched = fs.statSync(sessionLaunchedFile(name)).mtimeMs; } catch {}
  // a flusher's claimed lines too; one that goes as it is read was taken, so nothing is said of it
  const files = [heldDir(key), ...heldClaims(key).map((c) => c.dir)].flatMap((d) => heldFiles(d).map((n) => path.join(d, n)));
  return files.length > 0 && files.every((f) => { try { return Date.parse(readJson(f).at) <= launched; } catch { return false; } });
}
// The kit's tick for thread sessions: with owner_sessions off every live one sleeps; else one idle
// past session_idle_minutes (no busy marker, no held line, its pane quiet that long) sleeps; and an
// asleep one past SESSION_ASLEEP_MAX_MS, its branch on origin as it is here, loses its worktree with
// one line in its thread. Names what it did.
export function threadSessionsTick(now = Date.now()) {
  const s = loadSettings();
  const done = [];
  // a delivery whose Enter was lost, before anything here reads a session as idle or not
  rescueThreadSessions();
  const idleMs = (Number.isInteger(s.session_idle_minutes) ? s.session_idle_minutes : SETTINGS_DEFAULTS.session_idle_minutes) * 60000;
  for (const [name, target] of threadSessionWindows()) {
    if (!threadSessionUp(name, target)) continue;
    const t = name.slice('session-'.length);
    const closed = threadLog().objects.get(t)?.status === 'resolved';
    if (s.owner_sessions !== true || closed) { if (sleepThreadSession(t, s.owner_sessions !== true ? 'owner_sessions is off' : 'its thread is resolved')) done.push(`slept ${name}`); continue; }
    const quiet = now - windowActivityMs(target);
    if (quiet >= idleMs && !threadSessionBusy(target, now) && !heldPending(`${tmuxSession()}:${name}`) && now - lastTypedMs(target) >= idleMs && sleepThreadSession(t, `idle for ${Math.round(quiet / 60000)} min; the owner's next turn wakes it`)) done.push(`slept ${name}`);
  }
  // a turn that waited for room (session_wait): its session starts once there is room, and its watcher types it
  if (s.owner_sessions === true) {
    let keys = [];
    try { keys = fs.readdirSync(heldRoot()).map((k) => { try { return decodeURIComponent(k.replace(/\.claim-\d+(-\d+)?$/, '')); } catch { return ''; } }); } catch {}
    for (const key of new Set(keys)) {
      const name = key.slice(key.indexOf(':') + 1);
      if (!SESSION_WRITER.test(name) || key.slice(0, key.indexOf(':')) !== tmuxSession() || (threadSessionWindows().has(name) && !threadSessionEnded(name)) || !heldPending(key)) continue;
      const t = name.slice('session-'.length);
      if (threadLog().objects.get(t)?.status === 'resolved') continue;
      const r = threadSessionWindows().has(name) && startedForNothing(name, key) ? { problem: 'it ended before it read it' } : startThreadSession(t);
      if (r.made || r.starting) { startSessionWatch(t); done.push(`started ${name} for a turn that waited`); }
      else if (r.problem && !r.wait && !startFailureSaid(t)) threadSessionNotice(t, `${COULD_NOT_START} for your waiting message: ${r.problem}. Your next message tries again.`);
    }
  }
  const live = threadSessionWindows();
  // an asleep session (no window, whether it was slept or its window died) unused past
  // SESSION_ASLEEP_MAX_MS, since its last start, sleep or turn, its branch on origin as its worktree has
  // it, loses its worktree with one line in its thread
  const lastUse = new Map();
  for (const a of logObjects('act')) {
    const m = a.class === 'worker-slots' && /^(?:made|resumed|slept) session (session-\S+?):? /.exec(String(a.what));
    if (m) lastUse.set(m[1], Math.max(lastUse.get(m[1]) ?? 0, Date.parse(a.created_at) || 0));
  }
  const lastTurn = new Map();
  for (const o of threadLog().objects.values()) if (o.type === 'turn' && typeof o.thread === 'string') lastTurn.set(o.thread, Math.max(lastTurn.get(o.thread) ?? 0, Date.parse(o.created_at) || 0));
  for (const name of threadSessionWorktrees()) {
    const t = name.slice('session-'.length);
    const wt = threadSessionWorktree(t);
    if (live.has(name) || !fs.existsSync(wt) || sessionStarting(name, now)) continue;
    const at = Math.max(lastUse.get(name) ?? 0, lastTurn.get(t) ?? 0);
    if (!at || !(now - at >= SESSION_ASLEEP_MAX_MS)) continue;
    const gone = sessionWorktreeGone(t, wt);
    if (!gone.ok) continue;
    if (threadLog().objects.get(t)?.status !== 'resolved') threadSessionNotice(t, `This thread's agent slept for over ${Math.round(SESSION_ASLEEP_MAX_MS / 86400000)} days, so its working copy was removed; its work is on branch session/${t}${gone.head ? ` at ${gone.head.slice(0, 12)}` : ''}. Your next message starts it afresh from this thread.`);
    fs.rmSync(sessionLaunchedFile(name), { force: true });
    appendLog({ type: 'act', class: 'worker-slots', what: `removed worktree .worktrees/${name}: asleep past ${Math.round(SESSION_ASLEEP_MAX_MS / 86400000)} days, its branch pushed`, refs: [t], reversible: true }, 'supervisor');
    done.push(`removed ${name}'s worktree`);
  }
  // a closed thread's worktree goes once its PR is merged or abandoned (threadSessionDone), its window
  // already closed above; work not on origin as the worktree has it, or anything it would lose, keeps it
  for (const name of threadSessionWorktrees()) {
    const t = name.slice('session-'.length);
    const wt = threadSessionWorktree(t);
    if (live.has(name) || threadSessionWindows().has(name) || threadLog().objects.get(t)?.status !== 'resolved' || !fs.existsSync(wt)) continue;
    const why = threadSessionDone(t);
    if (!why) continue;
    const gone = sessionWorktreeGone(t, wt, { merged: true });
    if (!gone.ok) continue;
    fs.rmSync(sessionLaunchedFile(name), { force: true });
    appendLog({ type: 'act', class: 'worker-slots', what: `removed worktree .worktrees/${name}: its thread is closed and ${why}`, refs: [t], reversible: true }, 'supervisor');
    done.push(`removed ${name}'s worktree`);
  }
  // a remembered gone-check whose worktree went some other way is dropped, and so is a write that
  // stopped half way (writeJsonAtomic's <name>.<pid>.tmp) once it is a minute old
  for (const merged of [false, true]) {
    const dir = sessionGoneDir(merged);
    let memos = [];
    try { memos = fs.readdirSync(dir); } catch {}
    for (const m of memos) {
      const f = path.join(dir, m);
      try {
        if (/\.\d+\.tmp$/.test(m) ? now - fs.statSync(f).mtimeMs > 60000 : SESSION_WRITER.test(m) && !fs.existsSync(threadSessionWorktree(m.slice('session-'.length)))) fs.rmSync(f, { force: true });
      } catch {}
    }
  }
  return done;
}
// The session worktrees on disk (.worktrees/session-<t>), by name.
export function threadSessionWorktrees() {
  let names = [];
  try { names = fs.readdirSync(path.join(mainRoot, '.worktrees')); } catch {}
  return names.filter((n) => SESSION_WRITER.test(n));
}
// A session's worktree removed only when nothing in it would be lost, judged on the worktree itself:
// its HEAD on its own branch session/<t> (never detached or on another), that branch's tip on origin
// as HEAD has it (merged: the thread's PR merged or abandoned, so origin may lack it only once it is on
// main or origin has no such branch), nothing uncommitted or untracked, and no ignored file outside
// what the kit puts there (worktree_files, worktree_copy) and common dependency and build folders.
// { ok, head } once removed, else { ok: false, why }.
export const SESSION_DISPOSABLE = ['node_modules', '.venv', 'venv', '__pycache__', '.pytest_cache', 'target', 'dist', 'build', '.next', '.turbo', '.cache', '.parcel-cache', 'coverage', '.gradle', 'vendor/bundle'];
// The tick asks this of every asleep or closed session's worktree each minute, and one that fails stays
// failed until something in it changes: each check is a network ls-remote and two status walks. So a
// failure past the cheap HEAD checks is remembered (run/session-gone/<asleep|closed>/session-<t>) with what it was
// judged on, its mark (sessionGoneMark), and the same question is not asked again while the mark is
// the same, for up to SESSION_GONE_RECHECK_MS. A git that could not answer (origin not reached, a
// status that failed) is never remembered. It only ever skips a check that would have kept the
// worktree: a removal still needs every check above, run afresh.
export const SESSION_GONE_RECHECK_MS = 3600000;
// One file a question: the asleep bound's (its branch on origin as here) and a closed thread's (merged)
// are asked of the same worktree in one tick, and each keeps its own answer.
export const sessionGoneDir = (merged) => path.join(runDir, 'session-gone', merged ? 'closed' : 'asleep');
export const sessionGoneFile = (t, merged) => path.join(sessionGoneDir(merged), `session-${t}`);
// What a gone-check read: HEAD as it is, the branch origin had as last fetched or pushed from here,
// the worktree's index and top folder (a commit, a stage, a file made or removed there), the kit's
// own files, and which question it was (merged or not). null when any of it can't be read.
export function sessionGoneMark(t, wt, head, kit, merged) {
  try {
    const dotGit = fs.readFileSync(path.join(wt, '.git'), 'utf8');
    const gitDir = path.resolve(wt, /^gitdir: (.+)$/m.exec(dotGit)[1].trim());
    const origin = git(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/session/${t}`]) ?? '';
    return JSON.stringify([head, origin, fs.statSync(path.join(gitDir, 'index')).mtimeMs, fs.statSync(wt).mtimeMs, kit, merged]);
  } catch { return null; }
}
export function sessionWorktreeGone(t, wt, { merged = false } = {}) {
  const R = repo('home');
  const head = gitRun(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], wt);
  if (head.status !== 0) return { ok: false, why: 'its HEAD cannot be read' };
  const on = gitRun(['symbolic-ref', '--quiet', '--short', 'HEAD'], wt);
  if (on.status !== 0 || on.out !== `session/${t}`) return { ok: false, why: on.status !== 0 ? 'its HEAD is detached' : `its HEAD is on ${on.out}` };
  const kit = [...(R.settings.worktree_files ?? []), ...(Array.isArray(R.settings.worktree_copy) ? R.settings.worktree_copy.map((e) => e?.path) : []), ...SESSION_DISPOSABLE]
    .filter((x) => typeof x === 'string' && x).map((x) => path.normalize(x).replace(/\/+$/, ''));
  const memo = sessionGoneFile(t, merged);
  const mark = sessionGoneMark(t, wt, head.out, kit, merged);
  let was = null;
  try { was = JSON.parse(readText(memo)); } catch {}
  const age = Date.now() - (was?.at ?? NaN);
  if (mark && was?.mark === mark && age >= 0 && age < SESSION_GONE_RECHECK_MS) return { ok: false, why: was.why, remembered: true };
  const failed = (why) => {
    // kept only when nothing it reads changed while it ran; a failed write is swallowed (a cache)
    try { if (mark && sessionGoneMark(t, wt, head.out, kit, merged) === mark) writeJsonAtomic(memo, { at: Date.now(), mark, why }); } catch {}
    return { ok: false, why };
  };
  const listed = git(['ls-remote', 'origin', `refs/heads/session/${t}`]);
  // origin not reached (null) is no answer to remember: the next tick asks again
  if (listed === null) return { ok: false, why: 'its branch is not on origin as its worktree has it' };
  const there = listed.split(/\s+/)[0];
  if (merged ? there && there !== head.out : there !== head.out) return failed('its branch is not on origin as its worktree has it');
  const dirty = gitRun(['status', '--porcelain', '--untracked-files=all'], wt);
  if (dirty.status !== 0) return { ok: false, why: 'it has uncommitted work' };
  if (dirty.out.trim()) return failed('it has uncommitted work');
  const ign = gitRun(['status', '--porcelain', '--ignored=matching', '--untracked-files=normal'], wt);
  if (ign.status !== 0) return { ok: false, why: 'its ignored files cannot be read' };
  const kept = ign.out.split('\n').filter((l) => l.startsWith('!! ')).map((l) => path.normalize(l.slice(3).replace(/^"|"$/g, '')).replace(/\/+$/, ''))
    .filter((f) => !kit.some((k) => f === k || f.startsWith(`${k}/`) || f.split('/').includes(k)));
  if (kept.length) return failed(`it has ignored work (${kept.slice(0, 3).join(', ')})`);
  if (gitRun(['worktree', 'remove', '--force', wt], R.root).status !== 0) return { ok: false, why: 'git would not remove it' };
  fs.rmSync(memo, { force: true });
  return { ok: true, head: head.out };
}
// Why a closed thread's session is done with its worktree, or null: its PR merged (a merge-session act
// at the branch's tip), nothing on its branch that main lacks, or its PR closed unmerged on the forge
// with no newer open one (abandoned). With forge git a branch with unmerged work is never "abandoned"
// here: it waits for the asleep bound.
export function threadSessionDone(t) {
  const branch = `session/${t}`;
  const here = resolveCommit(`refs/heads/${branch}`);
  if (!here) return 'it has no branch';
  if (logObjects('act').some((a) => a.class === 'merge-session' && String(a.what ?? '').startsWith(`merged ${branch} at ${here}`))) return 'its PR is merged';
  const R = repo('home');
  const main = resolveCommit(`refs/remotes/origin/${R.settings.main_branch}`) ?? resolveCommit(`refs/heads/${R.settings.main_branch}`);
  if (main && git(['merge-base', '--is-ancestor', here, main]) !== null) return 'everything on its branch is on main';
  if (R.settings.forge === 'git') return null;
  let prs = null;
  try { prs = JSON.parse(R.gh(['pr', 'list', '--head', branch, '--state', 'all', '--json', 'number,state,headRefOid', '--limit', '20'], { timeout: 15000 }) ?? 'null'); } catch {}
  if (!Array.isArray(prs) || !prs.length || prs.some((x) => x?.state === 'OPEN')) return null;
  const closed = prs.find((x) => x?.state === 'CLOSED' && x.headRefOid === here);
  return closed ? `its PR #${closed.number} was closed unmerged (abandoned)` : null;
}
// kit-2285: each live thread session for status: { session, thread, state, held, not_receiving }. state
// is its badge (threadSessionBadges); not_receiving says why no line can be typed there (words in its
// input box, or no box the kit can read), null when it takes them: a session deaf to its thread never
// reads as idle. held counts the lines waiting for it.
export function threadSessionRows() {
  const badges = threadSessionBadges() ?? {};
  const rows = [];
  for (const [name, target] of threadSessionWindows()) {
    const thread = name.slice('session-'.length);
    const up = threadSessionUp(name, target);
    if (!up) continue;
    const key = `${tmuxSession()}:${name}`;
    const box = up === true ? sessionBox(target) : null;
    const why = !box ? null : box.kind === 'kit' ? `${deliveryNamed(box.text)} is in its input box, unsent since ${box.at}` : box.kind === 'words' ? `${box.ours ? `${deliveryNamed(box.ours.text)} is in its input box, but not as the kit typed it` : "someone's words are in its input box"}, unsent` : 'its terminal shows no input box the kit can read';
    rows.push({ session: name, thread, state: badges[thread] ?? (up === true ? 'live' : 'starting'), held: supervisorHeld(key).count, not_receiving: why });
  }
  return rows;
}
// session restart: thread t's session closed and started again in a fresh window, on its own worktree
// and conversation, with every turn it never took or never answered typed there: the line left unsent in
// its input box, the lines held for it, and the owner's turns routed to it and still owed. Those are held
// first and the window closed after, under the pane's typing lock, so a restart cut short loses none (the
// tick starts a session with lines held and no window). Refused, nothing changed, while it is at work,
// starting, or running something of its own; while the fleet may start none; while tmux doesn't answer;
// while a turn is on its way to it; and while its box holds words that aren't the kit's, unless dropDraft.
// { problem } or { r, closed, turns, skipped, lost }, lost the kit's last line there when dropDraft left it
// unknown whether that was in the box.
export function restartThreadSession(t, { reason, dropDraft = false } = {}) {
  const s = loadSettings();
  if (s.owner_sessions !== true) return { problem: 'owner_sessions is off' };
  const th = threadLog().objects.get(t);
  if (th?.type !== 'thread') return { problem: `no thread ${t}` };
  if (th.status === 'resolved') return { problem: `${t} is resolved` };
  const name = threadSessionName(t);
  const target = tmuxTarget(name);
  const key = `${tmuxSession()}:${name}`;
  const held = threadSessionHeld(s);
  if (held) return { problem: `no session may start now (${held}), so it is left as it is` };
  // its window as tmux has it: 'none', 'up', 'ended' (its agent is gone), 'starting' or 'unknown' (tmux
  // didn't answer, which says nothing about the window)
  const window = () => {
    const names = tmuxWindowList(tmuxSession());
    if (names === null) return 'unknown';
    if (!names.includes(name)) return 'none';
    const p = resolvePane(target);
    if (!p.problem) return 'up';
    if (p.unknown) return 'unknown';
    return threadSessionUp(name, target) === 'starting' ? 'starting' : 'ended';
  };
  // why it can't be closed now, or null
  const kept = (win) => {
    if (win === 'unknown') return `tmux didn't answer about ${name}: try again`;
    if (win === 'starting' || sessionStarting(name)) return `${name} is starting`;
    if (win !== 'up') return null;
    if (threadSessionBusy(target)) return `${name} is at work: restart it once it is quiet`;
    const own = agentOwnWork(target);
    if (own) return `${name} is running something of its own (${own})`;
    const box = sessionBox(target);
    if (box && box.kind !== 'kit' && !dropDraft) return `${name}'s ${box.kind === 'words' ? "input box holds words the kit didn't type" : 'terminal shows no input box the kit can read'}: look at it (tmux capture-pane -p -t '${target}'), then --drop-draft to restart it without them`;
    return null;
  };
  const skipped = [];
  let lost = null;
  // what it never took, held: { n }, or { problem } with what this call held taken back
  const hold = (win) => {
    const added = [];
    const undo = () => { for (const f of added) try { fs.unlinkSync(f); } catch {} };
    const waiting = [heldDir(key), ...heldClaims(key).map((c) => c.dir)].flatMap((d) => heldFiles(d).map((n) => { try { return String(readJson(path.join(d, n)).line); } catch { return ''; } }));
    const objects = (dropLogCache(), readLog().objects);
    const box = win === 'up' ? sessionBox(target) : null;
    const stuck = box?.kind === 'kit' ? box : box?.ours ?? null;
    if (box?.kind === 'unread' && box.last?.text.startsWith('[devteam ')) lost = deliveryNamed(box.last.text);
    const stuckTurn = stuck ? typedTurnId(stuck.text) : null;
    const owed = owedTurns(t, objects).filter((u) => u.routed_to === 'session' && u.routed_session === name);
    const has = (id) => waiting.some((l) => typedTurnId(l) === id);
    // a Send logs its turn, then types or holds it: one a moment old and neither yet is still being
    // delivered, and held here too it would be typed twice
    const last = lastTypedTurn(key);
    const coming = owed.find((u) => !u.typed_at && u.id !== stuckTurn && u.id !== last && !has(u.id) && Date.now() - Date.parse(u.created_at) < SEND_MS);
    if (coming) return { problem: `${coming.id} came in just now and may still be on its way to it: try again in a minute` };
    const turns = [...(stuckTurn && !owed.some((u) => u.id === stuckTurn) ? [objects.get(stuckTurn)] : []), ...owed].filter((u) => u?.type === 'turn');
    // only a file this call made is its to take back: holdLine returns the one another process held a moment ago
    const put = (...a) => { const seq = heldSeq; const f = holdLine(key, target, ...a); if (f && heldSeq > seq) added.push(f); else if (f) waiting.push(a[0]); return !!f; };
    for (const u of turns.sort(byTime)) {
      if (has(u.id)) continue;
      const unsigned = threadsNeedGateway() ? signedTurnProblem(u, objects) : null;
      if (unsigned) { skipped.push(`${u.id} (${unsigned})`); continue; }
      if (!put(ownerTurnLine(th, redactClaimLinks(u.text), u.files, turnGrant(u), sessionTurnAt(th, u)), droppedPaths(u.files), { session_busy: true, session_wait: true }, Date.parse(u.created_at))) { undo(); return { problem: NOT_KEPT }; }
    }
    // any other line of the kit's in the box: a message, or a turn the log doesn't have
    if (stuck && !waiting.includes(stuck.text) && !turns.some((u) => u.id === stuckTurn) && !put(stuck.text, null, { session_wait: true }, Date.parse(stuck.at))) { undo(); return { problem: NOT_KEPT }; }
    return { n: waiting.length + added.length, undo };
  };
  // one restart of a session at a time: a second reads the window and the held lines the first left
  const did = withLock(path.join(runDir, `restart-${name}`), () => {
    const win = window();
    const first = kept(win);
    if (first) return { problem: first };
    if (win === 'none') return { ...hold(win), closed: false };
    const under = typeLock.run(target, () => {
      const again = window();
      const now = kept(again);
      if (now) return { problem: now };
      const h = hold(again);
      if (h.problem) return h;
      if (again !== 'none' && !tmux(['kill-window', '-t', target])) { h.undo(); return { problem: `${name}'s window could not be closed` }; }
      appendLog({ type: 'act', class: 'worker-slots', what: `slept session ${name}: restarted, ${reason || 'by hand'}; ${plural(h.n, 'line')} to type again`, refs: [t], reversible: true }, 'supervisor');
      return { ...h, closed: true };
    });
    return under.busy ? { problem: `something has been typing into ${name} for 10 s: try again` } : under.value;
  }, { staleMs: 60000 });
  if (did.problem) return { problem: did.problem };
  const r = startThreadSession(t);
  if (r.made || r.starting) startSessionWatch(t);
  return { r, closed: did.closed, turns: did.n, skipped, lost };
}
const NOT_KEPT = 'its turns could not be kept to type again, so it is left as it is';
// how long a Send may take from its turn's log line to typing or holding it
const SEND_MS = 60000;
// The timer behind a turn held for a thread's session: a process of its own (session watch), started
// detached when a turn is held, looks every SESSION_WATCH_MS and types what is held once the session
// is idle (threadSessionBusy: no busy marker, quiet SESSION_SILENCE_MS) or SESSION_HOLD_MAX_MS after it
// was held (flushHeld's rule); it ends once nothing is held there, or a minute past the hold's bound.
// One per session, by its heartbeat file (run/session-watch/<name>.beat): a fresh one means a watcher
// is at it. The accounts tick's flush stays the backstop.
export const SESSION_WATCH_MS = 1000;
export const sessionWatchFile = (name) => path.join(runDir, 'session-watch', `${name}.beat`);
export function startSessionWatch(t) {
  const name = threadSessionName(t);
  const f = sessionWatchFile(name);
  try { if (Date.now() - fs.statSync(f).mtimeMs < SESSION_WATCH_MS * 5) return false; } catch {}
  try {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, '');
    const env = { ...process.env };
    for (const k of ['TMUX_PANE']) delete env[k];
    const child = spawn(process.execPath, [process.argv[1], 'session', 'watch', '--thread', t], { cwd: mainRoot, env, detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch { return false; }
}
export function watchThreadSession(t, now = Date.now) {
  const name = threadSessionName(t);
  const key = `${tmuxSession()}:${name}`;
  const f = sessionWatchFile(name);
  const end = now() + SESSION_HOLD_MAX_MS + 60000;
  let typed = 0;
  for (;;) {
    while (now() < end && heldPending(key)) {
      try { fs.writeFileSync(f, ''); } catch {}
      try { typed += flushHeld(key); } catch {}
      if (heldPending(key)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, SESSION_WATCH_MS);
    }
    try { fs.rmSync(f, { force: true }); } catch {}
    // a turn held just as this one stopped looking found its beat fresh and started no other
    if (!(now() < end && heldPending(key))) return typed;
  }
}
// session start|stop|resume|restart --thread <t-id>: the supervisor's (and the owner's terminal's) hand on a
// thread's session; the owner's turns start and wake it by themselves.
export function cmdSession() {
  const sub = positional[0];
  const t = flagStr('thread');
  if (!['start', 'stop', 'resume', 'restart', 'state', 'watch'].includes(sub) || !OPERATOR_THREAD_ID_OR_THREAD(t)) die('usage: session start|stop|resume|restart|state --thread <t-id>   (an owner thread\'s own agent session; restart [--reason "<why>"] [--drop-draft]: a fresh window, and the turns it never took or answered typed again)');
  if (sub === 'state') return out(threadSessionState(t));
  // the kit's own timer for a held turn (startSessionWatch): it types only what is already held there
  if (sub === 'watch') return out(`typed ${watchThreadSession(t)}`);
  // the supervisor's (or the owner's in their own terminal) from home's own checkout: never another
  // role, and never a worktree (a ticket's, a planner's, a session's, the responder's), whatever its env
  const role = process.env.DEVTEAM_ROLE;
  if ((role && role !== 'supervisor') || logWriter() !== 'supervisor' || isWorktreeCheckout()) die(`session ${sub}: the supervisor's, or the owner's in their own terminal, from home's own checkout (${role ? `DEVTEAM_ROLE=${role}` : `this checkout writes as ${logWriter()}`})${supervisorWayOut()}`);
  if (sub === 'stop') return out(sleepThreadSession(t, flagStr('reason')?.split('\n')[0].trim() || 'stopped by hand') ? `${threadSessionName(t)} asleep` : threadSessionWindows().has(threadSessionName(t)) ? `${threadSessionName(t)} is not idle (starting, at work, or running something of its own): kept; stop it once it is idle at its prompt` : `${threadSessionName(t)} is not live`);
  if (sub === 'restart') {
    const x = restartThreadSession(t, { reason: flagStr('reason')?.split('\n')[0].trim(), dropDraft: flags['drop-draft'] === true });
    if (x.problem) die(`session restart --thread ${t}: ${x.problem}`);
    for (const u of x.skipped) warn(`not typed again: ${u}; it stays in the thread`);
    if (x.lost) warn(`its terminal couldn't be read, so ${x.lost}, the last line the kit typed there, may have been in it: send it again if the thread shows no answer`);
    if (x.r.problem) die(`session restart --thread ${t}: ${x.closed ? 'closed, and ' : ''}not started yet: ${x.r.problem}. ${plural(x.turns, 'line')} held for it; the accounts tick starts it and types ${x.turns === 1 ? 'it' : 'them'}`);
    if (!x.closed && !x.r.made && !x.r.starting) return out(`${threadSessionName(t)} was started by something else meanwhile: ${plural(x.turns, 'line')} held for it`);
    return out(`restarted ${threadSessionName(t)}: ${plural(x.turns, 'line')} to type there once it is at its prompt`);
  }
  const r = startThreadSession(t, { resume: sub === 'resume' ? true : null });
  if (r.problem) die(`session ${sub} --thread ${t}: ${r.problem}`);
  out(r.made ? `${r.resumed ? 'resumed' : 'made'} ${threadSessionName(t)} in ${r.target.replace(/^=/, '')}` : `${threadSessionName(t)} is live already`);
}
export const OPERATOR_THREAD_ID_OR_THREAD = (t) => typeof t === 'string' && SESSION_WRITER.test(`session-${t}`);
/* threadSessions end */
// Who owes the reply to the owner's next turn in thread t (kit-104; the spine's routing rules 1, 3
// and 4), worked out once, before the turn is written, and stored on it (routed_to, and delivered
// for the responder); nothing recomputes it. t may be a thread not yet written ({ subject }).
// { to: 'supervisor' } or { to: 'responder', delivered: 'typed' | 'queued', target }, or no `to` on an
// artifact note (its owner hands it over); why says why
// the supervisor's. A subject naming a record not in the log takes the ordinary rules. Every "the
// owner said it" here is a line's writer, never its text.
// The fold responderRoute needs for a thread about this subject: threadLog's, unless the subject is
// an item other than a question or a goal (a decision, an act, a ticket, a planner) or a preview,
// whose rules read records of other types and the sessions bound to them from the whole log.
export const routeObjects = (s) => (isObj(s) && (s.kind === 'preview' || (s.kind === 'item' && !/^(question|goal):/.test(String(s.ref)))) ? readLog() : threadLog()).objects;
export function responderRoute(t, objects = readLog().objects, s = loadSettings(), now = Date.now()) {
  // IT-1, routing rule 3: with owner_sessions on, a turn no earlier rule takes goes to the thread's
  // own session (session-<t>; a thread not yet written names it once it is), artifact notes
  // included, unless that session is overdue (rule 4: then as before)
  const ownSession = () => (s.owner_sessions === true && !(t.id && sessionOverdue(threadSessionName(t.id), objects, now).length) ? { to: 'session', session: t.id ? threadSessionName(t.id) : null, own: true } : null);
  // an artifact note's turns wait for Hand over: no route is written, and nobody owes a reply
  if (isObj(t.subject) && t.subject.kind === 'artifact') return ownSession() ?? { why: 'an artifact note' };
  const ownerCorrected = (r) => (r.updates ?? []).some((u) => u.corrected !== undefined && writerClass(u.by) === 'owner');
  // 1: its own open question asked in the thread, or a subject still the supervisor's
  if (t.id && [...objects.values()].some((o) => o.type === 'question' && o.thread === t.id && threadQuestion(o).status === 'open')) return { to: 'supervisor', why: 'its open question' };
  const ref = isObj(t.subject) && t.subject.kind === 'item' && typeof t.subject.ref === 'string' ? t.subject.ref : '';
  const rec = ref.includes(':') ? objects.get(ref.slice(ref.indexOf(':') + 1)) : null;
  const kind = ref.slice(0, ref.indexOf(':'));
  if (rec && rec.type === kind) {
    // a planner's open question too (planner-asks-1): the owner's words there may answer it, and only
    // the supervisor records an answer from a turn (answer --from-turn); the planner is typed what it records
    if (kind === 'question' && threadQuestion(rec).status === 'open') return { to: 'supervisor', why: 'an open question' };
    if (kind === 'decision' && !ownerCorrected(rec)) return { to: 'supervisor', why: 'an uncorrected decision' };
    // the owner's own acts can't be corrected, so their threads take the ordinary rules; an act that
    // carried out a decision follows that decision (F8-4)
    if (kind === 'act' && rec.created_by !== 'owner') {
      const d = typeof rec.decision === 'string' ? objects.get(rec.decision) : null;
      if (!ownerCorrected(d?.type === 'decision' ? d : rec)) return { to: 'supervisor', why: 'an uncorrected act' };
    }
  }
  // kit-109: a thread about a live session's work is that session's (the spine's rule 2), after the
  // supervisor's own and before the responder's
  const w = sessionRoute(t, objects, s, now);
  if (w) return { to: 'session', session: w };
  const own = ownSession();
  if (own) return own;
  // kit-1604: something in this thread was handed to the supervisor and it hasn't answered yet, so what
  // the owner says next is its too: the responder would answer beside it. Its next turn there ends this
  if (t.id && openHandoffs(objects).has(t.id)) return { to: 'supervisor', why: 'an open handoff' };
  // 2: the responder can't take it
  const byThread = turnsByThread(objects);
  const ready = responderReady(objects, s, now, byThread);
  if (ready.why) return { to: 'supervisor', why: ready.why };
  // 3: the responder's, typed when idle
  return { to: 'responder', delivered: responderIdle(objects, now, byThread) ? 'typed' : 'queued', target: ready.target };
}
// Whether the responder can take something of the owner's now (rule 2 of responderRoute, and a main
// copy's artifact notes, artifactRecipient): { target }, its pane; or { why } not: it is off, down,
// stuck at a prompt, or has a turn overdue.
export function responderReady(objects = readLog().objects, s = loadSettings(), now = Date.now(), byThread = turnsByThread(objects)) {
  if (s.responder === false) return { why: 'the responder is off' };
  const h = responderHealth();
  if (h.problem) return { why: h.problem };
  // unknown (tmux did not answer): not down, so no responder-down, but no pane to hand a turn to either
  if (h.unknown) return { why: h.unknown };
  if (h.stuck) return { why: `the responder is stuck: ${h.stuck}` };
  if (responderOverdue(objects, now, byThread).length) return { why: 'a responder turn is overdue' };
  return { target: h.target };
}

