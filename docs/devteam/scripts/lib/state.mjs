/* imports start */
import fs from 'node:fs';
import path from 'node:path';
import { ASKED_SAVED } from './next-moves.mjs';
import { BROWSER_USAGE } from './browser.mjs';
import { COMMANDS_CHECKS } from './help.mjs';
import { COMMANDS_DECIDE } from './help.mjs';
import { COMMANDS_GOALS } from './help.mjs';
import { COMMANDS_GRAPH } from './help.mjs';
import { COMMANDS_HOLDS } from './help.mjs';
import { COMMANDS_LOG } from './help.mjs';
import { COMMANDS_OBSERVE } from './help.mjs';
import { COMMANDS_RECURRING } from './help.mjs';
import { COMMANDS_SESSIONS } from './help.mjs';
import { COMMANDS_SETUP } from './help.mjs';
import { DAY } from './base.mjs';
import { ENVELOPE } from './log.mjs';
import { HEALTH_AMOUNT } from './hub/health.mjs';
import { HEALTH_BOOL } from './hub/health.mjs';
import { HEALTH_COUNT } from './hub/health.mjs';
import { HEALTH_PERCENT } from './hub/health.mjs';
import { HEALTH_PORT } from './hub/health.mjs';
import { HEALTH_REASON_WORD } from './hub/health.mjs';
import { HEALTH_ROOM_POINT } from './hub/health.mjs';
import { HEALTH_SHARE } from './hub/health.mjs';
import { HEALTH_SIGNED } from './hub/health.mjs';
import { HEALTH_TIME } from './hub/health.mjs';
import { HEALTH_TOKENS } from './hub/health.mjs';
import { HEALTH_TRUE } from './hub/health.mjs';
import { HEALTH_USE } from './hub/health.mjs';
import { HEALTH_WHY } from './hub/health.mjs';
import { HELP_CHECKS } from './help.mjs';
import { HELP_DASHBOARD } from './help.mjs';
import { HELP_GOALS } from './help.mjs';
import { HELP_GRAPH } from './help.mjs';
import { HELP_HOLDS } from './help.mjs';
import { HELP_LOG } from './help.mjs';
import { HELP_OBSERVE } from './help.mjs';
import { HELP_RECURRING } from './help.mjs';
import { HELP_SESSIONS } from './help.mjs';
import { HOME_CWD } from './base.mjs';
import { LIMIT_HIT } from './graph.mjs';
import { LIMIT_REACHED } from './graph.mjs';
import { LINK_COMMON } from './links.mjs';
import { LINK_HISTORY_DEPTH } from './check-ticket.mjs';
import { LINK_KINDS } from './links.mjs';
import { MEMORY_CEILING_MAX } from './hub/memory.mjs';
import { MEMORY_CEILING_MIN } from './hub/memory.mjs';
import { OWNER_SETTINGS } from './settings.mjs';
import { RECURRING_ENTRY_SHAPE } from './host.mjs';
import { RESPONDER_HELP } from './responder.mjs';
import { SETTINGS_READ_ONLY_HERE } from './settings.mjs';
import { SHOT_FRAMES } from './artifacts.mjs';
import { STRATEGY_MD } from './init.mjs';
import { SUPERVISOR_LINK_CLASSES } from './links.mjs';
import { appendLog } from './log-sync.mjs';
import { askedSettingsView } from './next-moves.mjs';
import { authorise } from './questions.mjs';
import { binds } from './next-moves.mjs';
import { byTime } from './log-sync.mjs';
import { canonical } from './settings.mjs';
import { choreBranch } from './goals.mjs';
import { choreCherry } from './goals.mjs';
import { choreDropNames } from './goals.mjs';
import { choreFacts } from './goals.mjs';
import { choreRows } from './next-moves.mjs';
import { choreTipMerged } from './goals.mjs';
import { cmdBoxPins } from './box-pins.mjs';
import { cmdBrowser } from './browser-view.mjs';
import { cmdBrowserGuard } from './browser-guard.mjs';
import { cmdDashboard } from './dashboard/server.mjs';
import { cmdDashboardData } from './next-moves.mjs';
import { cmdHub } from './hub/health-pool.mjs';
import { cmdNotes } from './lineage.mjs';
import { commonDirs } from './base.mjs';
import { covered } from './observe.mjs';
import { defaultGap } from './questions.mjs';
import { die } from './base.mjs';
import { dropLogCache } from './log-sync.mjs';
import { durableLogDir } from './log.mjs';
import { envPerson } from './next-moves.mjs';
import { fileURLToPath } from 'node:url';
import { fold } from './log.mjs';
import { git } from './base.mjs';
import { gitBlob } from './lens.mjs';
import { gitleaksExtend } from './links.mjs';
import { healthIs } from './hub/health.mjs';
import { healthLasts } from './hub/health.mjs';
import { healthLeaf } from './hub/health.mjs';
import { healthList } from './hub/health.mjs';
import { healthNumber } from './hub/health.mjs';
import { healthObject } from './hub/health.mjs';
import { healthOneOf } from './hub/health.mjs';
import { healthOnly } from './hub/health.mjs';
import { healthText } from './hub/health.mjs';
import { healthWhole } from './hub/health.mjs';
import { healthWord } from './hub/health.mjs';
import { isObj } from './canvas-command.mjs';
import { isPlanFile } from './log.mjs';
import { isRecordKeeping } from './chore-idle.mjs';
import { isoOf } from './next-moves.mjs';
import { jsonDepth } from './settings.mjs';
import { jsonDuplicateKeys } from './settings.mjs';
import { ladder } from './links.mjs';
import { linkAnswerCovers } from './settings.mjs';
import { linkEntryAtCache } from './check-ticket.mjs';
import { linkFieldChanges } from './settings.mjs';
import { liveLogDir } from './log.mjs';
import { loadSettings } from './settings.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { mainRef } from './log.mjs';
import { mergeLogText } from './log-sync.mjs';
import { nowIso } from './base.mjs';
import { out } from './base.mjs';
import { ownEntry } from './canvas-command.mjs';
import { parseLines } from './log.mjs';
import { planners } from './panes.mjs';
import { plural } from './questions.mjs';
import { prTexts } from './goals.mjs';
import { printed } from './base.mjs';
import { questionView } from './log-sync.mjs';
import { questions } from './log-sync.mjs';
import { readJson } from './base.mjs';
import { readLog } from './log-sync.mjs';
import { readText } from './base.mjs';
import { recentEvents } from './dashboard/hub.mjs';
import { recentStories } from './dashboard/hub.mjs';
import { repo } from './repos.mjs';
import { reviewResultPath } from './lens.mjs';
import { runPath } from './settings.mjs';
import { rungFor } from './trust.mjs';
import { setHOME_CWD } from './base.mjs';
import { setMainRefCache } from './log.mjs';
import { setMainShaCache } from './log.mjs';
import { setPrinted } from './base.mjs';
import { settingsAt } from './settings.mjs';
import { sha256 } from './lens.mjs';
import { shotSlice } from './artifacts.mjs';
import { slug } from './base.mjs';
import { spawnSync } from 'node:child_process';
import { timedOut } from './box-pins.mjs';
import { warn } from './base.mjs';
import { worldFileFails } from './pr-checks.mjs';
import { writerClass } from './log.mjs';
/* imports end */
export let argv;
export let command;
/* args start */
// Flags take every following non-flag token as their value(s); put positionals before flags.
// --key=value takes the value whole, so a value that starts with -- can be passed.
// Everything after a bare `--` is left for commands that run another command (gate, act, link set).
export function parseArgs(args) {
  const flags = {};
  const positional = [];
  const dash = args.indexOf('--');
  const own = dash === -1 ? args : args.slice(0, dash);
  for (let i = 0; i < own.length; i++) {
    const a = own[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const key = eq > 2 ? a.slice(2, eq) : a.slice(2);
      const values = eq > 2 ? [a.slice(eq + 1)] : [];
      while (i + 1 < own.length && !own[i + 1].startsWith('--')) values.push(own[++i]);
      flags[key] = values.length === 0 ? true : values.length === 1 ? values[0] : values;
    } else positional.push(a);
  }
  return { flags, positional, rest: dash === -1 ? null : args.slice(dash + 1) };
}
/* args end */

export let flags, positional, rest;
export const asList = (v) => (v === undefined || v === true ? [] : Array.isArray(v) ? v : [v]);
// A list flag: separate values, or one JSON array of strings. A single value that starts with "["
// but is not one is refused rather than stored as one item.
export const listFlag = (k) => {
  const v = flags[k];
  if (typeof v !== 'string' || !v.trim().startsWith('[')) return asList(v);
  let parsed;
  try { parsed = JSON.parse(v); } catch { parsed = null; }
  if (!Array.isArray(parsed) || !parsed.every((x) => typeof x === 'string')) die(`--${k}: "${v}" looks like JSON but is not an array of strings; pass a JSON array of strings ('["a","b"]') or separate values ("a" "b")`);
  return parsed;
};
export const flagStr = (k) => (flags[k] === undefined || flags[k] === true ? undefined : Array.isArray(flags[k]) ? flags[k].join(' ') : String(flags[k]));
export const flagNum = (k) => (flagStr(k) === undefined ? undefined : Number(flagStr(k)));
export let REPLY_FD;
export let here;
export let repoRoot;
export const commonOf = (dir) => git(['rev-parse', '--path-format=absolute', '--git-common-dir'], dir);
// Paths compared as the filesystem has them (macOS's /var is /private/var; a symlinked checkout).
export const realPath = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
// A remote's identity: owner/name for GitHub, however written; anything else is a URL or a path
// (resolved from base, the checkout that names it). Read a checkout's origin with `git config
// --get remote.origin.url`, the URL as configured: `git remote get-url` expands
// url.<base>.insteadOf, which would make a mirror look like another repo.
export function remoteKeyAt(r, base) {
  const s = String(r ?? '').trim().replace(/\/+$/, '');
  const gh = /^(?:https?:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)?([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(s);
  if (gh && !/^[./]/.test(s)) return gh[1].toLowerCase();
  return /^[a-z]+:\/\//i.test(s) ? s.replace(/\.git$/, '') : realPath(path.resolve(base, s)).replace(/\.git$/, '');
}
export let cwdCommon;
// The kit's own repo (a remote of it is the kit's upstream) has no project of its own, but its
// views run there, over no tickets: nothing in them writes but `box-pins bump`, which rewrites only
// the pin ARGs of the Dockerfile it is given (cloud/Dockerfile unless --dockerfile names another).
export const KIT_UPSTREAM = 'sanctuarycomputer/devteam';
export const KIT_VIEWS = ['status', 'whoami', 'validate', 'links', 'box-pins'];
export const kitsOwnRepoAt = (root) => (git(['config', '--get-regexp', '^remote\\..*\\.url$'], root) ?? '').split('\n').some((l) => l && remoteKeyAt(l.slice(l.indexOf(' ') + 1), root) === KIT_UPSTREAM);
export const projectIn = (root) => path.resolve(flagStr('project') ?? process.env.DEVTEAM_PROJECT ?? path.join(root, 'docs', 'devteam', 'project'));
// The repo links a settings.md names, as { id: remote } (read raw: settings aren't loaded yet).
export const repoLinksIn = (file) => { try { const m = readText(file)?.match(/```json devteam\s*\n([\s\S]*?)\n```/); return Object.entries(JSON.parse(m[1]).links ?? {}).filter(([, l]) => l?.kind === 'repo' && typeof l.remote === 'string'); } catch { return []; } };
export let homeAt;
export let commonDir;
export let mainRoot;
export let cwdIsHome;
export let devteamDir;
export let kitDir;
export let projectDir;
export let runDir;
// DEVTEAM_RUN is home's run folder, given to each session by the kit that starts it. One that isn't
// inside the home this kit resolved is a session's, leaked into another repo's kit (a test's fixture,
// a sibling): refused by name, never followed into that session's live log. The machine's commands
// (machine, operator-thread, recover --machine, the hub) run from anywhere and keep no run folder. Not defended (the agents are trusted not to forge): a
// DEVTEAM_RUN that names some other folder inside home on purpose.
export const realPathMade = (p) => { let a = p; const rest = []; while (!fs.existsSync(a) && path.dirname(a) !== a) { rest.unshift(path.basename(a)); a = path.dirname(a); } return path.join(realPath(a), ...rest); };
export let LINKS_LOCAL;
export let projectRoot;
export let projectRel;
export let projectInRepo;
// Every setting has a default here; project/settings.md holds only what the project changes.
export const SETTINGS_DEFAULTS = {
  project: null,
  tmux_session: null,
  agent_command: 'claude --dangerously-skip-permissions',
  resume_command: 'claude --continue --dangerously-skip-permissions',
  // A shell command run before a worker's or planner's agent starts, fresh or resumed, so the agent
  // trusts its worktree and never stops at a folder-trust dialog nobody is watching. It runs in the
  // worktree with DEVTEAM_WORKTREE its real path (and what worktree_setup sees); its output goes to
  // stderr; a failure only warns, and the blocked-prompt finding still shows a dialog. Empty runs
  // nothing. For Claude Code, set projects[$DEVTEAM_WORKTREE].hasTrustDialogAccepted to true in
  // ${CLAUDE_CONFIG_DIR:-$HOME}/.claude.json, written atomically (a temp file, then a rename): running
  // sessions rewrite that file. Name scripts by absolute path: it runs in the worktree, so a relative
  // one would run the branch's own file. Keep it quick and idempotent: it runs on every launch, a
  // resume and the tick's relaunches included. The owner's, like agent_command; home's only.
  agent_trust_command: '',
  main_branch: 'main',
  merge_method: 'merge',
  // true adds --admin to gh pr merge, for a main whose ruleset requires a review the PR's author
  // (often the owner's own gh login, which opens every fleet PR) can't give; merge's own checks still run first.
  // Home only: a repo link doesn't inherit it.
  merge_admin: false,
  // Files many tickets change (globs): validate warns when a whole-file claim on one orders two
  // tickets, as it does for any file of BIG_FILE_LINES or more. Any file may be named by part in
  // touches (path#name, planning.md D4); this list no longer decides that. The supervisor's own.
  split_files: [],
  // Where PRs live: 'github' (gh pr view / gh pr merge --match-head-commit) or 'git' (no forge CLI:
  // merge takes --title and --body-file, merges the exact head on main and pushes; a moved main
  // makes the push fail, which is the same check).
  forge: 'github',
  // Workers at once; null (the default) is no cap: move as fast as the graph allows. Planning keeps
  // parallel workers apart (touches, D4), the machine's memory ceiling keeps the box alive
  // (machine_memory_ceiling), and the owner can set a number when they want to throttle.
  max_active_tickets: null,
  // Workers at once in one component; null (the default) is no cap. Parallel work is the point: what
  // keeps two workers off each other is touches (validate's D4 makes any two tickets that touch the
  // same files depend on one another, and ready marks a ready ticket whose touches overlap a running
  // one), not a count per component. A project can still set a number if it wants one.
  max_active_per_component: null,
  // Planners at once (plan/<feature> branches in flight); null is no cap. Every goal that needs
  // planning gets one unless its design waits on another goal's (goal set --plan-after). They don't
  // count against max_active_tickets.
  max_active_planners: null,
  // The share of the machine's memory (its cgroup cap, else the host's) at or above which a new
  // worker or planner doesn't start (--force does anyway); a resume always does. The machine is
  // shared with other fleets, so this is the supervisor's, like the caps above: 0.5 to 0.95, and
  // an invalid value counts as the default.
  machine_memory_ceiling: 0.8,
  // Whether the kit starts ready work by itself when there is room (supervisor.md §5, Auto-start):
  // 'off' never; 'when-freed' only a ticket that waited for room while it was ready; 'always' any
  // ticket ready and stable. The supervisor's own, like the caps; off by default, as a start is the
  // supervisor's call until a project turns this on. Anything else counts as off.
  auto_start_ready: 'off',
  // The 5-minute load average at or above which auto-start starts nothing and room doesn't count as
  // freed: null (the default) is 1.5 times the machine's CPUs (cgroup cpu.max, else nproc).
  auto_start_max_load: null,
  // Minutes without a browser command before the supervisor's browser (devteam.mjs browser) stops
  // its Chrome; a whole number from 1 to 1440, and anything else counts as the default.
  browser_idle_minutes: 30,
  // Minutes a worker or planner waits at its prompt, on something the log names, before accounts-tick
  // suspends it (its agent ends and its window closes; worktree, branch and conversation stay; the
  // next line sent to it resumes it): a whole number from 60 to 1440. null (the default) is off, and
  // so is anything else: every idle session keeps its agent, and its memory, for as long as it waits.
  suspend_idle_minutes: null,
  stale_after_minutes: 30,
  // Minutes `selfcheck` may run before it is stopped and fails, saying so (worker.md §4): a whole
  // number from 1 to 120; validate refuses anything else, which counts as the default meanwhile.
  selfcheck_timeout_minutes: 10,
  // Hours of silence a session idle at its prompt may still read as working while background work
  // of its own runs (a background shell its pane counts, or a process it started using CPU): a long
  // test or mutation run. Past it the session is stale as any silent one. 0 turns it off.
  background_work_max_hours: 3,
  // A goal parked this long (not by a fleet op) is worth asking the owner about again.
  hold_review_days: 14,
  // How long `ack` sets a finding aside; it comes back sooner if its subject changes.
  finding_ack_hours: 24,
  // How many times a finding may be set aside in one run before the supervisor's ack is refused and the
  // finding is high again; 0 refuses every supervisor ack. The supervisor's own setting, like the other
  // timings: a signal that renewing isn't working, not a line the owner draws. A value that isn't a
  // number of zero or more counts as the default.
  ack_budget: 3,
  // A move the supervisor holds is owed past this many minutes, and any move is stalled past this many
  // hours (the next-move table, its flag); a value that isn't a number of zero or more counts as the default.
  next_move_owed_minutes: 60,
  next_move_stall_hours: 24,
  // The chore/ticket line (chore-outgrown): changed lines under the project folder, leaving out
  // project/artifacts/ and the log, a chore may carry before it should be a ticket; a value that
  // isn't a number of zero or more counts as the default.
  chore_max_lines: 400,
  // The idle question (chore-idle): a chore with no progress for this many days (1 to 30) is put to the
  // owner, the wait doubled after each "Keep it" (30 at most), with at most chore_idle_open such
  // questions open at once (0 asks none); a value off its shape counts as the default.
  chore_idle_days: 3,
  chore_idle_open: 2,
  untracked_after_hours: 24, // hours from the tick's first sight to untracked-work (kit-178); off its shape, 24
  // Reply budgets (metrics' latency, the reply-slow finding): a first reply to an owner's turn over
  // its budget is slow, and more than reply_slow_turns slow ones in the last 50 is a finding; so is a
  // median hand-off to the supervisor (its turn, or its reply naming it) over handoff_slow_minutes.
  // The budget is reply_slow_seconds for a turn routed to the responder or a session, and
  // supervisor_reply_slow_seconds for one the supervisor takes (every turn, with the responder off):
  // it answers between steps of its tick, so a project without the responder isn't always slow.
  // The supervisor's, like the timings above; a value that isn't a number of zero or more counts as the default.
  reply_slow_seconds: 30,
  supervisor_reply_slow_seconds: 300,
  reply_slow_turns: 1,
  handoff_slow_minutes: 2,
  // A high finding wait has already woken the supervisor on wakes it again after this many hours if
  // it is still open; a new one wakes it at once.
  standing_high_hours: 4,
  // An open message or handoff to the supervisor that wait has already woken it on (or that is this
  // old) wakes it again after this many minutes while it stays open: a message set aside in a busy
  // hour is never just forgotten. An ack of its unanswered-message finding quiets it while the ack holds.
  owed_message_minutes: 30,
  tick_minutes: 15,
  question_default_after_hours: 24,
  // Days a question only the owner can answer (no default) may hold up work before hello's alert
  // names it, so it reaches the owner's devices and not only the supervisor's reminders.
  owner_absence_days: 2,
  // fix tickets that may run past max_active_tickets, so an incident never waits for a slot
  incident_slots: 1,
  autonomy_ceilings: {},
  components: {},
  // Named resources the fleet uses: { "<id>": { "kind": "repo"|"url", "title": …, … } }.
  links: {},
  // How a release reaches production: 'tag' (deploys from the tag), { branch: 'production' }, or
  // 'merge' (production deploys whenever main changes, e.g. Heroku's automatic deploys; also
  // { on: 'merge', paths: ['app/**'] } when only some paths deploy). With 'merge', a merge that
  // changes what deploys is a release (release-production). Root build manifests (Procfile,
  // package.json, Dockerfile, …) deploy even outside paths (deployingFiles).
  release: 'tag',
  // Production sensors (process/supervisor.md, Monitoring): { name: { kind: 'http', url, expect:
  // { status, contains }, slo: { uptime, p95_ms }, every_minutes, down_after, timeout_s } }; the
  // supervisor's own, like caps and timings. sensor_defaults overrides the built-in defaults for all of them.
  sensors: {},
  sensor_defaults: {},
  // Commands a stdin: secret sink may run (prefixes, e.g. "gh secret set"); they run as the owner.
  secret_commands: [],
  // The forge's checks merge doesn't wait for (names, e.g. a broken optional one); owner-only.
  ignored_checks: [],
  // Spend is measured from the agent harnesses' own session logs (built in: claude-code, codex);
  // usage_command adds any other harness (it prints usage records, see spend in the script); and
  // model_prices ($ per million tokens: input, output, cache_read, cache_write; fast_multiple for
  // fast-mode responses) prices models the kit has no price for, or overrides one (a discount, a
  // gateway). All three are the owner's.
  usage_sources: ['claude-code', 'codex'],
  usage_command: null,
  model_prices: {},
  // The model each plan tier runs on (worker.md §3): a task's `Model: fast | strong` line names a
  // tier, and the worker starts that task's subagent on the model named here, as its harness takes
  // a model name (Claude Code: sonnet, opus, haiku or a full id; another harness its own). Plans
  // never name a vendor's model, so changing provider or version is this one setting. The
  // supervisor's (a spend lever, supervisor.md §9), not the owner's.
  model_tiers: { fast: 'sonnet', strong: 'opus' },
  // Files a fresh worktree needs that git doesn't carry (gitignored secrets, local env), copied from
  // the main checkout into every worker, planner, gate and chore worktree. Paths relative to the repo root.
  worktree_files: [],
  // A shell command run in every new worker, planner and gate worktree, and a chore worktree from
  // `chore start`, after worktree_files are copied (install dependencies, link env files). Empty for none.
  worktree_setup: '',
  // Installed folders a new session or chore worktree copies from the main checkout when the lockfile matches: [{ path, key }]. Never gate checkouts.
  worktree_copy: [],
  // Run worktree_setup on every session start, even when nothing it installs from changed. Session and chore worktrees only; gate checkouts never.
  worktree_setup_always: false,
  worker_denied_commands: ['gh pr merge*', 'gh api*', 'git push*main*', 'git push*--force*', 'git push*-f *', 'git push*+*'],
  // The thread responder (kit-103): a quick session that answers the owner's thread turns while the
  // supervisor works. The supervisor's switch; false is the rollback (every turn goes to the supervisor).
  // What it runs is the owner's responder_command (OWNER_SETTINGS; unset means agent_command).
  responder: true,
  session_threads: true,
  // Interactive threads (IT-1): each owner thread gets an agent session of its own (session start
  // --thread), its owner turns routed to it (routing rule 3); false routes them as before and puts
  // the live ones to sleep. An idle one sleeps after session_idle_minutes; at most session_max_live
  // are live per project (one more at the hard ceiling while every live one is mid-task). On by
  // default, as the design has it; false is the off switch.
  owner_sessions: true,
  session_idle_minutes: 20,
  session_max_live: 2,
  dashboard_port: null,
  upstream_repo: KIT_UPSTREAM,
  upstream_base: null,
  // How a release reaches this project: "adopt" merges a chore-devteam-sync-<tag> PR that copies the
  // kit verbatim from that tag without asking the owner (init writes it for every new project);
  // "ask" asks the owner per release, unless they gave a standing rule scoped chore:devteam-sync.
  // The default is "ask" so a project adopted before this setting keeps asking. The owner's.
  upstream_sync: 'adopt',
  upstream_check_hours: 24,
  // The npm package kit releases are published as and an instance installs (kit-install@1), where they
  // are installed from (kit-install@2: npm, or GitHub's release files until npm is set up; the default is
  // npm and never changes), and whether the live alpha's /next/ pages are served (alpha@1). All three the
  // owner's, read as main has them.
  package_name: '@sanctuarycomputer/devteam',
  package_source: 'npm',
  alpha: true,
  retro_every_days: 7,
  research_every_days: 7,
  slow_gate_minutes: 10,
  // Every gate the kit runs goes at low priority and starts fewer processes (gentlePlan): niceness
  // added (0 to 19; 0 is normal priority), the IO class ("low", "idle" or "off"), and how many
  // processes one run may start (null: from the cores and the load; 0 passes nothing).
  review_build_nice: 10,
  review_build_ionice: 'low',
  review_build_jobs: null,
};
export let SETTINGS_KEYS;
export let kitRel;
export let KIT_GITLEAKS;
export let gitleaksStub;
export let SCHEMA;
export let TYPES;
export let RANK;
export let strategyRel;
export let REPO_VISIBILITY;
export let QUESTION_KINDS;
export let UNDELIVERED_FILE;
export let THREAD_WORKING_FILE;
export let REPO_PATH;
export let PREVIEW_TTL;
export let ARTIFACTS_REL;
export let shotScript;
export let OODA;
export let SOURCE_FOR;
export let OBSERVATION_FILES;
export let FETCH_FILE;
export let LINK_PRS_FILE;
export let PROBE_FILE;
export let WEEK;
export let choreIdle;
export let RETRO_DRAFT_DIR;
export let realOrSelf;
export let ACCOUNTS_FILE;
export let ACCOUNTS_RESUMED;
export let DASHBOARD_TICK_FILE;
export let WATCHDOG_FILE;
export let SUPERVISOR_UP_FILE;
export let SUPERVISOR_UP_CHECK;
export let PANE_LIMIT_LINE;
export let BOX_HEALTH_SHAPE;
export let AUTO_START_FILE;
export let WAIT_AUTO_START_FILE;
export let AUTO_START_LOCK;
export let STARTING_DIR;
export let AUTO_START_LOGS;
export let recentReader;
export let TIDY_FILE;
export let HOST_FILE;
export let recurringRegistry;
export let FOLD_KEYS;
export let RESPONDER_NUDGE_FILE;
export let RESPONDER_STATE_FILE;
export let HELP_SETUP;
export let HELP_DECIDE;
export let HELP;
export let COMMANDS_DASHBOARD;
export let COMMANDS;
// The CLI's entry, and the scripts folder: what "this script" means in every module.
export const ENTRY = fileURLToPath(new URL('../cli.mjs', import.meta.url));
// All load-time work, in the source's order: the entry calls it once, after importing every module
// and before the dispatch. Nothing else assigns what it assigns.
export async function init() {
// bash-ok: a Claude Code PreToolUse hook on Bash in every Claude Code session the kit starts
// (claudePolicy, supervisorPolicy). An inline rm or rmdir whose path is built from a variable, a
// glob, a brace or $(…) is refused, with worker.md's "Scripts go in files" as the reason, before
// Claude Code stops on its permission prompt ("Dangerous rm operation") in a window nobody
// watches; a subagent's prompt stops its whole session behind it. The session reads the reason and
// writes the script file instead. It runs here, before anything else: it needs no repo, settings or
// log, and the hook runs on every command. It only ever refuses; anything it can't read goes through.
//
// It reads the line as a shell would, enough to find command words: quotes, comments, heredoc
// bodies and redirections are not commands, so `rm` in a grep pattern, a commit message or a PR
// body passes; a $(…) or `…` is read as its own command too. Separators: ; & | newlines ( ).
// Wrappers it looks through: sudo, doas, env, timeout, nice, ionice, nohup, setsid, taskset,
// flock, prlimit, stdbuf, command, builtin, exec, time and the shell's own then/do/else/!.
// sh -c / bash -c and eval are read again. Not covered: xargs rm (its paths come on stdin) and
// find -delete or -exec rm (no variable path in the line).
if (process.argv[2] === 'bash-ok') {
  const WHY = 'Run any multi-step shell command, heredoc, or `rm` of a variable, glob or `$(…)` as a script file you write with your file tool and then run, never inline: a permission prompt stops the whole session. In that file, delete only paths built with `${VAR:?}` on every part, under a directory the script made or names literally, and never a path read from a file or from `$(…)`.';
  // the line as simple commands, each a list of words { text, expands }; subs: the text of each $(…) and `…`
  const lex = (src) => {
    const s = String(src ?? '');
    const cmds = [];
    const subs = [];
    let words = [];
    let w = null;
    let redirect = false;
    const heredocs = [];
    const endWord = () => { if (w) { if (redirect) redirect = false; else words.push(w); } w = null; };
    const endCmd = () => { endWord(); if (words.length) cmds.push(words); words = []; };
    const cur = () => (w ??= { text: '', expands: false });
    // the end of a heredoc body that starts on the line after i: the index after its delimiter line
    const skipBody = (i, delim, tabs) => {
      let j = i;
      for (;;) {
        if (j >= s.length) return s.length;
        const nl = s.indexOf('\n', j);
        const line = s.slice(j, nl < 0 ? s.length : nl);
        j = nl < 0 ? s.length : nl + 1;
        if ((tabs ? line.replace(/^\t+/, '') : line) === delim) return j;
      }
    };
    const heredocAt = (j) => {
      let k = j + 2;
      const tabs = s[k] === '-';
      if (tabs) k++;
      while (s[k] === ' ' || s[k] === '\t') k++;
      let d = '';
      while (k < s.length && !/[\s;&|<>()]/.test(s[k])) { if (!`'"\\`.includes(s[k])) d += s[k]; k++; }
      return { end: k, delim: d, tabs };
    };
    // $( … ) or ` … `: its end, with nesting, quotes and heredoc bodies inside it; its text is read as commands too
    const skipSubst = (i, close) => {
      let depth = 1;
      const pending = [];
      for (let j = i; j < s.length; j++) {
        const c = s[j];
        if (c === '\\') { j++; continue; }
        if (c === '\n' && pending.length) { let k = j + 1; while (pending.length) { const h = pending.shift(); k = skipBody(k, h.delim, h.tabs); } j = k - 1; continue; }
        if (close === ')' && c === '<' && s[j + 1] === '<' && s[j + 2] !== '<') { const h = heredocAt(j); if (h.delim) pending.push(h); j = h.end - 1; continue; }
        if (close === ')' && c === "'") { const k = s.indexOf("'", j + 1); if (k < 0) return s.length; j = k; continue; }
        if (close === ')' && c === '"') { let k = j + 1; while (k < s.length && s[k] !== '"') k += s[k] === '\\' ? 2 : 1; j = k; continue; }
        if (close === ')' && c === '(') depth++;
        if (c === close && --depth === 0) { subs.push(s.slice(i, j)); return j + 1; }
      }
      return s.length;
    };
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '\n') {
        endCmd();
        i++;
        while (heredocs.length) { const h = heredocs.shift(); i = skipBody(i, h.delim, h.tabs); }
        continue;
      }
      if (c === ' ' || c === '\t') { endWord(); i++; continue; }
      if (c === '\\') { if (s[i + 1] === '\n') { i += 2; continue; } cur().text += s[i + 1] ?? ''; i += 2; continue; }
      if (c === '#' && !w) { const nl = s.indexOf('\n', i); i = nl < 0 ? s.length : nl; continue; }
      if (c === ';' || c === '&' || c === '|' || c === '(' || c === ')') {
        if (c === '&' && (s[i - 1] === '>' || s[i + 1] === '>')) { i++; continue; }
        endCmd(); i++; continue;
      }
      if (c === '<' && s[i + 1] === '<' && s[i + 2] !== '<') { endWord(); const h = heredocAt(i); if (h.delim) heredocs.push(h); i = h.end; continue; }
      if (c === '<' || c === '>') {
        if (w && /^\d+$/.test(w.text) && !w.expands) w = null;
        endWord();
        let j = i;
        while (s[j] === '<' || s[j] === '>' || s[j] === '&' || s[j] === '|') j++;
        if (/^[0-9-]/.test(s[j] ?? '') && s[j - 1] === '&') { while (/[0-9-]/.test(s[j] ?? '')) j++; i = j; continue; }
        redirect = true;
        i = j;
        continue;
      }
      if (c === "'") { const k = s.indexOf("'", i + 1); cur().text += s.slice(i + 1, k < 0 ? s.length : k); i = k < 0 ? s.length : k + 1; continue; }
      if (c === '"') {
        let j = i + 1;
        while (j < s.length && s[j] !== '"') {
          if (s[j] === '\\') { cur().text += s[j + 1] ?? ''; j += 2; continue; }
          if (s[j] === '$' || s[j] === '`') {
            cur().expands = true;
            if (s[j] === '$' && s[j + 1] === '(') { const e = skipSubst(j + 2, ')'); cur().text += s.slice(j, e); j = e; continue; }
            if (s[j] === '`') { const e = skipSubst(j + 1, '`'); cur().text += s.slice(j, e); j = e; continue; }
          }
          cur().text += s[j];
          j++;
        }
        cur();
        i = j + 1;
        continue;
      }
      if (c === '$' || c === '`') {
        cur().expands = true;
        if (c === '$' && s[i + 1] === '(') { const e = skipSubst(i + 2, ')'); cur().text += s.slice(i, e); i = e; continue; }
        if (c === '`') { const e = skipSubst(i + 1, '`'); cur().text += s.slice(i, e); i = e; continue; }
        cur().text += c;
        i++;
        continue;
      }
      if ('*?[{'.includes(c)) cur().expands = true;
      cur().text += c;
      i++;
    }
    endCmd();
    return { cmds, subs };
  };
  // wrappers looked through, and the pattern of their options that take a value
  const WRAP = {
    sudo: /^-[ugpCDhrtTUR]$/, doas: /^-[uC]$/, env: /^-[uSC]$/, timeout: /^-[sk]$/, nice: /^-n$/, ionice: /^-[cnpP]$/, stdbuf: /^-[ioe]$/,
    taskset: null, flock: /^-[wEs]$/, prlimit: /^-p$/, setsid: null, nohup: null, command: null, builtin: null, exec: /^-a$/, time: null,
    '!': null, then: null, do: null, else: null, elif: null, if: null, while: null, until: null, '{': null, '}': null,
  };
  const ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*=/;
  const risky = (command, depth = 0) => {
    if (depth > 3) return null;
    const { cmds, subs } = lex(command);
    for (const sub of subs) { const hit = risky(sub, depth + 1); if (hit) return hit; }
    for (const words of cmds) {
      let i = 0;
      for (;;) {
        const t = words[i]?.text;
        if (t === undefined) break;
        if (ASSIGN.test(t)) { i++; continue; }
        if (!Object.hasOwn(WRAP, t)) break;
        const takes = WRAP[t];
        i++;
        while (words[i] && /^-/.test(words[i].text) && words[i].text !== '--') { if (takes?.test(words[i].text)) i++; i++; }
        if (words[i]?.text === '--') i++;
        if (t === 'env') while (words[i] && ASSIGN.test(words[i].text)) i++;
        if (t === 'timeout' && words[i] && /^[\d.]+[smhd]?$/.test(words[i].text)) i++;
        if (t === 'taskset' && words[i]) i++; // its mask or cpu list
        if (t === 'flock' && words[i]) i++; // its lock file or fd
      }
      const cmd = words[i]?.text ?? '';
      const rest = words.slice(i + 1);
      if (/^(?:\S*\/)?(?:ba|z|da)?sh$/.test(cmd)) {
        const k = rest.findIndex((x) => /^-\w*c\w*$/.test(x.text));
        if (k >= 0 && rest[k + 1]) { const hit = risky(rest[k + 1].text, depth + 1); if (hit) return hit; }
        continue;
      }
      if (cmd === 'eval') { const hit = risky(rest.map((x) => x.text).join(' '), depth + 1); if (hit) return hit; continue; }
      if (!/^(?:\S*\/)?(?:rm|rmdir)$/.test(cmd)) continue;
      let opts = true;
      for (const a of rest) {
        if (opts && a.text === '--') { opts = false; continue; }
        if (opts && /^-/.test(a.text) && !a.expands) continue;
        if (a.expands) return words.map((x) => x.text).join(' ');
      }
    }
    return null;
  };
  // the hook's input, read to its end (a slow writer's stdin may come in parts); never waits long
  const text = await new Promise((resolve) => {
    let d = '';
    const done = () => resolve(d);
    const timer = setTimeout(done, 5000);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => { d += c; });
    process.stdin.on('end', () => { clearTimeout(timer); done(); });
    process.stdin.on('error', () => { clearTimeout(timer); done(); });
  });
  let input = null;
  try { input = JSON.parse(text || 'null'); } catch {}
  let hit = null;
  try { hit = input?.tool_name && input.tool_name !== 'Bash' ? null : risky(input?.tool_input?.command); } catch { hit = null; }
  if (hit) process.stdout.write(`${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `devteam: refused before it could stop on a permission prompt nobody answers: \`${hit.slice(0, 160)}\` removes a path built from a variable, glob or $(…). ${WHY}` } })}\n`);
  process.exit(0);
}


process.stdout.on('error', (e) => {
  if (e.code === 'EPIPE') process.exit(0);
  throw e;
});

argv = process.argv.slice(2);
command = argv.shift();

({ flags, positional, rest } = parseArgs(argv));
// An owner action the dashboard runs replies on a pipe of its own (DEVTEAM_REPLY_FD) as soon as
// the command is done, with what it printed, and only then types into the supervisor's pane: a
// slow tmux never holds the owner's press. Read once and taken out of the environment, so nothing
// this process starts (a secret's sink) can write to the pipe.
REPLY_FD = (() => { const v = process.env.DEVTEAM_REPLY_FD; delete process.env.DEVTEAM_REPLY_FD; return /^[3-9]$/.test(v ?? '') ? Number(v) : null; })();
if (REPLY_FD !== null) { const write = process.stdout.write.bind(process.stdout); process.stdout.write = (c, ...rest) => { setPrinted(printed + (String(c))); return write(c, ...rest); }; }
here = path.dirname(ENTRY);
repoRoot = git(['rev-parse', '--show-toplevel'], process.cwd()) ?? process.cwd();
// Home is the repo that holds the kit, project/ and the live log. It comes from DEVTEAM_HOME, or
// from the script that runs (the re-exec above makes that the main checkout's kit), never from the
// cwd: a worker in another repo's worktree runs home's kit by absolute path. Anything
// that isn't a home is refused loudly, never followed, so nothing runs against the wrong live log:
// a DEVTEAM_HOME that is no checkout, has no project settings, or is a repo link's checkout; another
// repo's copy of the kit run with DEVTEAM_HOME; and a kit whose project folder has no settings.md
// (a sibling's own copy, with or without tickets/, or a repo not adopted yet), for every command but
// init (which adopts) and help, and, in the kit's own repo, its views (KIT_VIEWS).
cwdCommon = commonOf(process.cwd());
// { common, proj }: home's git common dir, and its project folder when DEVTEAM_HOME named it.
homeAt = (() => {
  const env = process.env.DEVTEAM_HOME;
  const scriptCommon = commonOf(here);
  if (!env) {
    const common = scriptCommon ?? cwdCommon;
    const root = common ? path.dirname(common) : null;
    const proj = root && path.join(root, 'docs', 'devteam', 'project');
    // the machine's commands look after every project from anywhere, a folder that is no project included
    const machineWide = ['machine', 'operator-thread', 'hub'].includes(command) || (command === 'recover' && flags.machine) || (command === 'box-pins' && positional[0] === 'installed');
    // a person's sign-in verbs run from any folder too: they are not the box image's, so not in IMAGE_RUNS
    const anywhere = ['login', 'logout'].includes(command) || (command === 'whoami' && flags.hub !== undefined);
    if (proj && command && !machineWide && !anywhere && !['help', '--help', 'init'].includes(command) && !process.env.DEVTEAM_PROJECT && !flagStr('project') && !fs.existsSync(path.join(proj, 'settings.md')) && !(KIT_VIEWS.includes(command) && kitsOwnRepoAt(root))) die(`no ${path.relative(root, proj).split(path.sep).join('/')}/settings.md here (${root}): run init to adopt devteam in this repo, or run home's kit with DEVTEAM_HOME=<home>`);
    return { common, proj: null };
  }
  const notHome = `DEVTEAM_HOME=${env} is not a devteam home (a checkout whose project folder has settings.md); unset it, or point it at home's main checkout`;
  const c = fs.existsSync(env) ? commonOf(env) : null;
  if (!c) die(notHome);
  const root = path.dirname(c);
  const proj = projectIn(root);
  if (!fs.existsSync(path.join(proj, 'settings.md'))) die(notHome);
  // a sibling with a stray settings.md is still a sibling: the running kit's home names it a link
  const origin = git(['config', '--get', 'remote.origin.url'], root);
  const sibling = scriptCommon && origin ? repoLinksIn(path.join(projectIn(path.dirname(scriptCommon)), 'settings.md')).find(([, l]) => remoteKeyAt(l.remote, path.dirname(scriptCommon)) === remoteKeyAt(origin, root)) : null;
  if (sibling) die(`DEVTEAM_HOME=${env} is the checkout of repo link ${sibling[0]}, not a devteam home; point it at home's main checkout`);
  // home's own kit runs against home; another repo's copy (a sibling's) would fold by other rules
  if (scriptCommon && realPath(scriptCommon) !== realPath(c) && !process.env.DEVTEAM_OWN_KIT) die(`DEVTEAM_HOME=${env}, but this kit is ${ENTRY} (another repo's copy): run home's kit, node '${path.join(root, 'docs', 'devteam', 'scripts', 'devteam.mjs')}'`);
  return { common: c, proj };
})();
commonDir = homeAt.common;
mainRoot = commonDir ? path.dirname(commonDir) : repoRoot;
// Whether this command runs in one of home's checkouts (its main checkout or a worktree of it).
cwdIsHome = !!cwdCommon && !!commonDir && realPath(cwdCommon) === realPath(commonDir);
setHOME_CWD((cwdIsHome || !commonDir ? undefined : mainRoot));
// home's common dir is known already: reads at a commit key on it without asking git again
if (commonDir) for (const k of [HOME_CWD ?? process.cwd(), mainRoot]) commonDirs.set(k, commonDir);
// The kit folder of the checkout you are in when it is home's (a worktree has its own copy): its
// project/ is the branch's tickets and plans. Elsewhere, home's main checkout's, so mainRoot and
// projectDir both follow home (never the cwd's repo).
devteamDir = !cwdIsHome && commonDir ? path.join(mainRoot, 'docs', 'devteam') : fs.existsSync(path.join(repoRoot, 'docs', 'devteam', 'scripts', 'devteam.mjs')) ? path.join(repoRoot, 'docs', 'devteam') : path.resolve(here, '..');
// The rules (schema, constitution) and the dashboard come from the kit that is running: in a
// project that is the main checkout's (the re-exec above), so every session folds by the same rules.
kitDir = path.resolve(here, '..');
projectDir = path.resolve(flagStr('project') ?? process.env.DEVTEAM_PROJECT ?? path.join(devteamDir, 'project'));
runDir = path.resolve(process.env.DEVTEAM_RUN || path.join(mainRoot, 'docs', 'devteam', 'run'));
if (process.env.DEVTEAM_RUN && command && !['help', '--help', 'machine', 'operator-thread', 'hub'].includes(command) && !(command === 'recover' && flags.machine) && !(command === 'box-pins' && positional[0] === 'installed')) {
  const r = realPathMade(runDir), root = realPath(mainRoot);
  if (r !== realPathMade(path.join(mainRoot, 'docs', 'devteam', 'run')) && r !== root && !r.startsWith(`${root}${path.sep}`)) die(`DEVTEAM_RUN=${runDir} is not inside this kit's home (${mainRoot}): a session's run folder leaked into another repo's kit; unset DEVTEAM_RUN, or run home's kit from home`);
}
// Where this machine's checkouts of repo links are, when not where settings say.
LINKS_LOCAL = runPath('links.local.json');
// relative to the checkout that holds it: this one in a home checkout, else home's main checkout
projectRoot = cwdIsHome || !commonDir ? repoRoot : mainRoot;
projectRel = path.relative(projectRoot, projectDir).split(path.sep).join('/');
projectInRepo = !!commonDir && projectRel !== '' && !projectRel.startsWith('..') && !path.isAbsolute(projectRel);
SETTINGS_KEYS = Object.freeze([...new Set([...Object.keys(SETTINGS_DEFAULTS), ...Object.keys(OWNER_SETTINGS), ...SETTINGS_READ_ONLY_HERE])]);
// The line a question shows the owner for one change, and binds by: a field line for a field, an
// entry line for the whole entry.
linkFieldChanges.key = (c) => `links.${c.id}${c.field === null ? '' : `.${c.field}`}`;
linkFieldChanges.line = (c) => `${linkFieldChanges.key(c)}: main has ${canonical(c.from ?? null)}; would be ${canonical(c.to ?? null)}`;
Object.assign(linkAnswerCovers, {
  HEADER: 'This answer approves exactly these repo link changes, and no other:',
  // the owner's own yes, as recommended: a question asked with recommendation yes, whose label is
  // yes (the pick, a reading that counts, or an older line's leading label), never a review, a
  // secrets question, a default or another choice
  yes: (v) => v.status === 'answered' && v.answered_by === 'owner' && !!v.matched && v.kind !== 'review' && !(v.secrets ?? []).length && ['governance-edit', 'gate-change'].includes(v.class) && String(v.label ?? '').trim().toLowerCase() === 'yes',
  // the lines of a context's approves section, or null when it has none
  section: (context) => {
    const ls = String(context ?? '').split('\n');
    const i = ls.indexOf(linkAnswerCovers.HEADER);
    if (i < 0) return null;
    const end = ls.findIndex((l, k) => k > i && !l.trim());
    return ls.slice(i + 1, end < 0 ? ls.length : end);
  },
  // the lines question qid binds by: its approves section, or (asked before it had one) its entry lines
  lines: (qid) => {
    const ctx = String(logGet(qid)?.context ?? '');
    return linkAnswerCovers.section(ctx) ?? ctx.split('\n').filter((l) => /^links\.[a-z0-9-]+: main has /.test(l));
  },
  // an entry line's two entries for link id ({ from, to }), or null; the split is the one where both sides parse
  entryLine: (l, id) => {
    const pre = `links.${id}: main has `;
    if (!l.startsWith(pre)) return null;
    const body = l.slice(pre.length);
    for (let i = body.indexOf('; would be '); i >= 0; i = body.indexOf('; would be ', i + 1)) {
      try { return { from: JSON.parse(body.slice(0, i)), to: JSON.parse(body.slice(i + '; would be '.length)) }; } catch {}
    }
    return null;
  },
  // why question qid approves nothing it shows, whatever it shows: changed after the owner answered it
  why: (qid) => {
    const ups = logGet(qid)?.updates ?? [];
    const ansAt = ups.findLastIndex((u) => u.answer !== undefined && writerClass(u.by) === 'owner');
    return ansAt >= 0 && ups.slice(ansAt + 1).some((u) => u.context !== undefined || u.question !== undefined) ? `${qid}'s question was changed after the owner answered it: that answer approves only what it showed then; ask again` : null;
  },
  // when main's first-parent line last changed links.<id>.<field> (ms), over the commits linkChangedOnMain reads; null when none did
  history: new Map(),
  fieldChangedAt: (id, field) => {
    const ref = mainRef();
    const head = ref ? git(['rev-parse', ref]) : null;
    const key = `${head}\0${id}\0${field}`;
    if (linkAnswerCovers.history.has(key)) return linkAnswerCovers.history.get(key);
    const rows = head ? (git(['log', '--first-parent', '-n', String(LINK_HISTORY_DEPTH), '--format=%H %ct', head, '--', `${projectRel}/settings.md`]) ?? '').split('\n').filter(Boolean) : [];
    const valueAt = (rev) => {
      if (!linkEntryAtCache.has(rev)) linkEntryAtCache.set(rev, settingsAt(rev, { orNull: true })?.links ?? {});
      return canonical(ownEntry(linkEntryAtCache.get(rev), id)?.[field] ?? null);
    };
    let at = null;
    for (const row of rows) {
      const [sha, ct] = row.split(' ');
      // a shallow clone's history ends here: what came before is unknown, so nothing is known to have changed
      if (git(['rev-parse', '--verify', '--quiet', `${sha}^`]) === null) break;
      if (valueAt(sha) !== valueAt(`${sha}^`)) { at = Number(ct) * 1000; break; }
    }
    linkAnswerCovers.history.set(key, at);
    return at;
  },
  // the newest answered question that covers change c, or null
  any: (c) => questions().filter((q) => q.status === 'answered' && String(q.context ?? '').includes(`links.${c.id}`)).sort((a, b) => String(b.answered_at).localeCompare(String(a.answered_at))).find((q) => linkAnswerCovers(q.id, c))?.id ?? null,
});
// A kind is the owner's when any of its fields is an owner's class (repo); otherwise the
// supervisor's (url). Derived, so a new kind's entry says it once, in ownerClass.
for (const K of Object.values(LINK_KINDS)) K.ownedByOwner = [...LINK_COMMON.filter((f) => f !== 'kind'), ...K.fields.required, ...K.fields.optional].some((f) => { const c = K.ownerClass(f); return !!c && !SUPERVISOR_LINK_CLASSES.includes(c); });
// The kit's own files: the kit folder and the project folder, wherever --project moved it.
// (upstreamSyncApproval reads this one too, rather than computing its own.) init also writes into
// .gitignore, AGENTS.md and CLAUDE.md, but each holds the project's own content beside the kit's,
// so they are the project's files and a component owns them (the README says so); the workers'
// harness policy is written per launch under run/, untracked. Relative to the checkout that holds
// the project (home's, from a sibling's worktree), like projectRel.
kitRel = path.relative(projectRoot, devteamDir).split(path.sep).join('/');
KIT_GITLEAKS = `${kitRel ? `${kitRel}/` : ''}gitleaks.toml`;
gitleaksStub = () => `# gitleaks reads this file. It extends devteam's config: gitleaks' default rules, plus an allowlist
# for one field of the kit's own log (${KIT_GITLEAKS} says which, and why). Add this project's
# own rules and allowlists below it (governance/quality.md, Secrets).
${gitleaksExtend()}
`;
SCHEMA = readJson(path.join(kitDir, 'schema', 'log.schema.json'));
TYPES = Object.keys(SCHEMA.$defs.types);
RANK = SCHEMA['x-authority'].rank;

// project/strategy.md, the owner's. As main has it: missing, the template init wrote (by a marker
// line it carries, so a later edit of the kit's template doesn't make an untouched file read as
// written), or written.
strategyRel = `${projectRel}/strategy.md`;
// the three files, in the order a PR's lines name them; title: the link's, as ask shows it; template: init's untouched text, which
// needs no answer where main has no file (the strategy's only). Words keep the strategy's own.
worldFileFails.files = () => [
  { rel: strategyRel, cls: 'strategy-change', what: 'the strategy', title: 'The strategy', template: STRATEGY_MD },
  { rel: `${projectRel}/self.md`, cls: 'self-change', what: 'the Self', title: 'The Self', template: null },
  { rel: `${projectRel}/exterior.md`, cls: 'exterior-change', what: 'the exterior', title: 'The exterior', template: null },
];
// what a question names for the PR on this branch: chore-<slug> for a chore, plan-<feature> for
// a plan, the id for a ticket, and any other branch as it is (so it matches a chore act only on
// that chore's own branch). A ticket whose id reads chore-… keeps its ticket/ prefix: it is no chore.
worldFileFails.actOf = (ref) => {
  const b = String(ref).replace(/^refs\/heads\//, '');
  return b.startsWith('plan/') ? `plan-${b.slice(5)}` : b.startsWith('ticket/') && !b.startsWith('ticket/chore-') ? b.slice(7) : b;
};
// The repo's visibility as GitHub says, for the names hold: origin's repo by name (never gh's own
// default), PUBLIC public, PRIVATE or INTERNAL private, anything else (no owner/repo for origin, gh
// missing, logged out, offline, or past its timeout: 15 s, DEVTEAM_GH_TIMEOUT_MS for tests) unknown,
// which holds like public. Each answer is recorded, whole, in run/repo-visibility.json for metrics
// (lastRepoVisibility), which makes no network call.
REPO_VISIBILITY = runPath('repo-visibility.json');
// ask --class names the class of call the owner's answer approves, and the kit's gates (merge,
// approve-plan, decide --approved) look up an answer by that class. A question kind given as the class
// (--class owner-decision) approves nothing a gate checks, so the owner would be asked again in the
// right class: refused, with --kind <it>. one-way-door is both a kind and an owner_only class, so it
// passes. Any other class no one knows (not the constitution's, not the kit's own: CLASS_WORDS lists
// every class the kit writes) is refused, with the valid classes; one known in another case is refused
// with its lower-case spelling.
QUESTION_KINDS = SCHEMA.$defs.types.question.properties.kind.enum;
// Those turns, machine-local as delivery is: { "<u-id>": { thread, at } }. Named at load, so every
// process's loose-file check knows it.
UNDELIVERED_FILE = runPath('undelivered-turns.json');
// Which session holds an owner's turn, and how far it got, machine-local as delivery is:
// { "<t-id>": { by, stage, turn, at, beat, pid } } (markThreadWorking, threadWorking). Not the log:
// the stage lasts seconds to minutes, and a line per pickup and heartbeat would be noise there.
THREAD_WORKING_FILE = runPath('thread-working.json');
REPO_PATH = new RegExp(SCHEMA.$defs.types.question.properties.links.items.properties.path.pattern);
PREVIEW_TTL = 7 * DAY;
// ===== artifacts: pages a session draws to show an idea (a mock, a flow, a model) =====
//
// project/artifacts/<slug>/ holds index.html, artifact.json and whatever the page loads. They are
// presentational: nothing comes back from one (a decision on one is an ordinary question linking
// it). Landed is what main has, read from git; a draft is a session worktree's copy under
// .worktrees/, read off disk as it is, so the owner sees it while it's drawn.
ARTIFACTS_REL = `${projectRel}/artifacts`;
// Run in the page: the lens's own finder, the spot it finds (or the recorded box), a ring round it in
// an overlay that takes no space, and where things are. spot is { anchor, recorded, point }.
shotScript = (spot) => `(async () => {
${shotSlice('helpers')}
${shotSlice('finder')}
  const spot = ${JSON.stringify(spot)};
  const frames = () => ${SHOT_FRAMES};
  let state = 'point';
  let box = spot.point;
  let text = '';
  if (spot.anchor) {
    let f = find(spot.anchor);
    if (f && f.hidden) {
      for (let e = f.el; e; e = e.parentElement) if (e.localName === 'details') e.open = true;
      f = find(spot.anchor);
    }
    state = !f ? 'gone' : f.hidden ? 'hidden' : f.changed ? 'changed' : 'found';
    box = spot.recorded;
    if (f) text = String(f.text).slice(0, 10000);
    if (state === 'found' || state === 'changed') {
      f.el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      await frames();
      box = rectOf(f.el);
    }
  }
  const old = document.getElementById('devteam-shot-ring');
  if (old) old.remove();
  const ring = document.createElement('div');
  ring.id = 'devteam-shot-ring';
  const css = { all: 'initial', position: 'fixed', 'box-sizing': 'border-box', left: (box.x - 4) + 'px', top: (box.y - 4) + 'px', width: (box.w + 8) + 'px', height: (box.h + 8) + 'px', border: '2px solid #ff1f8f', 'pointer-events': 'none', 'z-index': '2147483647' };
  for (const k in css) ring.style.setProperty(k, css[k], 'important');
  document.documentElement.appendChild(ring);
  // above an open dialog or popover, which no z-index is
  try { ring.popover = 'manual'; ring.showPopover(); } catch (e) { /* none here */ }
  // a zoom on the page's root sizes the ring too: undone by what it came to
  const set = (k, v) => ring.style.setProperty(k, v + 'px', 'important');
  const was = ring.getBoundingClientRect();
  const by = was.width / (box.w + 8) || 1;
  if (Math.abs(by - 1) > 0.01) { set('width', (box.w + 8) / by); set('height', (box.h + 8) / by); set('border-width', 2 / by); set('left', (box.x - 4) / by); set('top', (box.y - 4) / by); }
  await frames();
  return { state, box, text, innerWidth, innerHeight };
})()`;
// Where a record sits in the loop and where an observation came from (schema x-ooda), computed
// when it is read and never stored: `source` and `detector` already mean things every kit reads (a
// sensor's name, repo or prod on a goal reading, detector sensor on the kit's own lines), so a
// rewrite would have an older kit on a mixed fleet misread a newer kit's lines.
OODA = SCHEMA['x-ooda'];
// The sources each writer may name for itself (observe --source); sensor, metrics and spend are the
// kit's own, read off its own lines, never given. The supervisor records what the owner said (an
// answer, a thread, the chat), but never speaks as the owner.
SOURCE_FOR = { ticket: ['worker'], planner: ['planner'], supervisor: OODA.sources.filter((s) => !['sensor', 'metrics', 'spend', 'owner', 'worker', 'planner', 'responder'].includes(s)), owner: ['owner', 'owner-answer', 'owner-thread', 'owner-chat'], responder: ['responder'] };
// An observation whose line would pass LINE_MAX (a detail that grows with the fleet: the goals
// waiting on one root, titles nothing caps) keeps as much of its detail as fits, and the whole text
// goes to a file in run/observations/ that the detail names: one per source_key, rewritten each time.
OBSERVATION_FILES = runPath('observations');
// The tick's fetch of each repo link's main (home's is the tick's own git fetch), four at a time
// inside the tick's budget, so status, metrics and the dashboard read every repo's main as its
// origin has it now, not as some other command last fetched it. Never a prompt (as the probe), and
// never a crash: a fetch that fails is recorded in run/ for metrics to raise as repo-unreachable,
// until a later tick's fetch succeeds. A repo this machine can't read is link-unreachable's.
FETCH_FILE = runPath('repo-fetches.json');
// The open PRs on each GitHub repo link that aren't the fleet's own (ticket/, plan/, chore- branches
// in the repo itself land through merge and their records; a fork's branch of that name is an outside PR), read with gh inside the tick's budget, so metrics can say
// when one waits unreviewed or with findings its author never saw (pr-unreviewed,
// pr-changes-unanswered) without touching the network. A good read is reused for
// LINK_PRS_REUSE_MS (under the findings' 15 min). A failed read (gh missing, logged out, offline, a
// query GitHub refuses) keeps the last PRs but marks the entry failing, with when it started and
// gh's first line, so metrics raises no PR finding from stale data and says (link-prs-unread) when
// reads have failed for LINK_PRS_UNREAD_HOURS. Kept per PR: its head, when that head was first seen
// (the PR's updatedAt, which a push moves, when the head is new to us: never later than the push
// is old, so never a false stall), the forge's reviews of that head and when it was last commented
// on, leaving out bots. The query asks for no `commits`: gh's commits field nests authors under
// commits under PRs and GitHub refuses it for its node count.
LINK_PRS_FILE = runPath('link-prs.json');
// Whether each link still exists, at most once a day per link, by its kind's probe (one HEAD
// request, one ls-remote); nothing is fetched. The result waits in run/ for
// metrics to read, so metrics and the dashboard never touch the network. A link edited since its
// last probe (any field) is probed again. DEVTEAM_URL_PROBE stands in for the HEAD request in tests.
PROBE_FILE = runPath('link-probes.json');
// ISO weeks, in UTC: Monday 00:00 of the week ms falls in, the week's name, and back.
WEEK = 7 * DAY;
// The idle question (kit-177; designs/recurring-checks-and-chores-under-upkeep.md, "The idle question").
// A chore with no progress for chore_idle_days is either wanted and stuck, or not wanted, and only the
// owner knows which: row C2b has the supervisor ask (chore ask), one owner question in class chore-idle,
// blocks exactly [chore-<slug>], choices Land it, Keep it and Drop it, default Drop it. A "Drop it" is
// carried out by chore drop --approved (row C1b), and approves that drop and nothing else.
choreIdle = Object.freeze({
  CLASS: 'chore-idle',
  DAY: 86400000,
  CHOICES: Object.freeze([
    Object.freeze({ label: 'Land it', detail: 'The supervisor finishes it and merges it.' }),
    Object.freeze({ label: 'Keep it', detail: 'It stays open. You are asked again only after twice the wait with no progress.' }),
    Object.freeze({ label: 'Drop it', detail: 'It ends, and any open PR is closed. The branch stays, so it can be picked up again.' }),
  ]),
  // chore_idle_days is 1 to 30; chore_idle_open a whole number of zero or more (0 asks nothing); else the default
  days: () => { const v = loadSettings().chore_idle_days; return typeof v === 'number' && v >= 1 && v <= 30 ? v : SETTINGS_DEFAULTS.chore_idle_days; },
  most: () => { const v = loadSettings().chore_idle_open; return Number.isInteger(v) && v >= 0 ? v : SETTINGS_DEFAULTS.chore_idle_open; },
  is: (v) => v?.class === choreIdle.CLASS && v.kind === 'owner-decision',
  said: (v, label) => String(v?.label ?? (v?.status === 'defaulted' ? v.answer : null) ?? '').trim().toLowerCase() === label.toLowerCase(),
  // This chore's idle questions, oldest first: asked about exactly its branch, since the last time a
  // chore of that name ended (a merge-chore act or a chore-drop decision, corrected or not). A slug is
  // used again (chore-settings), and an old answer says nothing about the new work. Nor does one asked
  // before any of the branch's unmerged work was written (from: workFrom's), since a chore can also end
  // with no line in the log (its PR merged on GitHub, its branch deleted).
  asked: (branch, from) => {
    const qs = questions().filter((v) => choreIdle.is(v) && v.blocks.length === 1 && v.blocks[0] === branch);
    if (!qs.length) return qs;
    const ended = [
      ...logObjects('act').filter((a) => a.class === 'merge-chore' && String(a.what ?? '').startsWith(`merged ${branch} at `)),
      ...logObjects('decision').filter((d) => d.class === 'chore-drop' && choreDropNames(d, branch)),
    ].map((o) => o.created_at).sort().at(-1) ?? '';
    return qs.filter((v) => v.asked_at > ended && Date.parse(from) <= Date.parse(v.asked_at)).sort((a, b) => a.asked_at.localeCompare(b.asked_at));
  },
  // When the oldest commit of tip not on main was written (its author date: a rebase keeps it), or null.
  // It runs git: the tick's read (work_from), and chore drop --approved's
  workFrom: (tip) => {
    const main = mainRef();
    if (!main || !tip) return null;
    const plus = new Set(String(choreCherry(main, tip).out ?? '').split('\n').filter((l) => l.startsWith('+')).map((l) => l.slice(2).trim()));
    const at = (git(['log', '--format=%H %aI', `${main}..${tip}`]) ?? '').split('\n').map((l) => l.split(' ')).filter(([h]) => plus.has(h)).map(([, a]) => Date.parse(a)).filter((n) => !Number.isNaN(n));
    return at.length ? isoOf(at.reduce((a, b) => Math.min(a, b))) : null;
  },
  // The last of them the owner answered, or whose default was applied: the only one carried out
  last: (branch, from) => choreIdle.asked(branch, from).filter((v) => ['answered', 'defaulted'].includes(v.status)).sort((a, b) => a.answered_at.localeCompare(b.answered_at)).at(-1),
  // An applied default drops no work done since the question was asked (workedAt: its last commit's);
  // the owner's own "Drop it" does. A PR's closing is no work: carrying out the drop closes it.
  movedOn: (v, workedAt) => v.status === 'defaulted' && !(Date.parse(workedAt) <= Date.parse(v.asked_at)),
  // When the chore's last commit was made (b: choreTipPick's), or null: the later of the two tips where
  // the local branch and origin's diverged (an amend not pushed yet is work too). It runs git.
  workedAt: (b) => {
    const at = (b.diverged ? [b.local, b.origin] : [b.tip]).map((sha) => Date.parse(git(['show', '-s', '--format=%cI', sha])));
    return at.some((n) => Number.isNaN(n)) ? null : isoOf(Math.max(...at));
  },
  // Why the applied default of v doesn't stand in for the owner, or null: its deadline and the rung it
  // was asked on are both on the line (defaultGap reads a line without them as an old one), and
  // chore-idle is on rung 2 or above now
  defaultGap: (v) => {
    if (!v.deadline || typeof v.why_asked?.rung !== 'number') return `${v.id} has no deadline or no rung it was asked on`;
    const rung = rungFor(choreIdle.CLASS);
    if (!(rung >= 2)) return `${choreIdle.CLASS} is on rung ${rung ?? 'none'}, so a default is not approval there`;
    return defaultGap(v);
  },
  // Why question v (class chore-idle) doesn't approve a call of class cls about refs, or null. It approves
  // one thing: a chore-drop of exactly the chore it blocks, answered or defaulted "Drop it". what, when
  // given, may name no other chore: the owner answered about that chore alone, and the record says so.
  citeGap: (v, { cls, refs, what }) => {
    if (cls !== 'chore-drop') return `${v.id} asked about an idle chore: it approves only dropping that chore, never ${cls}`;
    const branch = v.blocks?.length === 1 && /^chore-[a-z0-9][a-z0-9-]*$/.test(v.blocks[0]) ? v.blocks[0] : null;
    if (!choreIdle.is(v) || !branch) return `${v.id} is not a question about one idle chore`;
    if (!Array.isArray(refs) || refs.length !== 1 || refs[0] !== branch) return `${v.id} asked about ${branch}, not ${(refs ?? []).join(', ') || 'nothing'}`;
    const other = choreIdle.others(what, branch);
    if (other) return `${v.id} asked about ${branch}, and the drop's words name ${other}`;
    if (!['answered', 'defaulted'].includes(v.status)) return `${v.id} is ${v.status}, not answered`;
    if (!choreIdle.said(v, 'Drop it')) return `${v.id} was answered ${JSON.stringify(String(v.answer))}, not "Drop it"`;
    return v.status === 'defaulted' ? choreIdle.defaultGap(v) : null;
  },
  others: (text, branch) => (String(text ?? '').match(/(?<![A-Za-z0-9.-])chore-[a-z0-9][a-z0-9-]*/g) ?? []).find((n) => n !== branch) ?? null,
  // A chore never asked about, in words, or null: the record, the jobs' chore and a job's own chore
  leftOut: (slug) => (isRecordKeeping(slug) ? 'it keeps the record' : slug === 'recurring' || /^recurring-[a-z0-9-]+-\d{8}$/.test(slug) ? "it is a job's, which the owner already approved" : null),
  // A landing another finding already names (C3's and C4's covered_by, less kit-178's untracked-work),
  // from when its condition holds: an owner's setting not on main, an answered review whose result isn't
  // (x.reviews_landed, read by the tick), an open message naming the chore. The setting's is the one
  // git read a row makes: main's settings, once a process, only for a chore-settings idle past its wait
  covered: (slug, x, cover) => {
    if (slug === 'settings' && Object.values(askedSettingsView()).some((s) => s.label === ASKED_SAVED)) return 'owner-setting-unlanded';
    return cover.find((c) => c.kind === 'unanswered-message' || (c.kind === 'review-unlanded' && !(x.reviews_landed ?? []).includes(c.subject) && (({ declined, result }) => !declined && !!result?.sha256)(questionView(logGet(c.subject)))))?.kind ?? null;
  },
  // The answered reviews pinned to branch whose result is on main (the tick's read: it runs git)
  reviewsLanded: (branch) => {
    const main = mainRef();
    const qs = main && projectInRepo ? questions().filter((v) => v.kind === 'review' && v.status === 'answered' && v.review?.ref === branch && v.result?.sha256) : [];
    if (!qs.length) return [];
    const files = (git(['ls-tree', '-r', '--name-only', main, '--', `${projectRel}/questions`, `${projectRel}/tickets`]) ?? '').split('\n');
    return qs.filter((v) => files.some((f) => { if (reviewResultPath(f) !== v.id) return false; const b = gitBlob(main, f); return b !== null && sha256(b) === v.result.sha256; })).map((v) => v.id);
  },
  // The open PRs from branch, asked now: [{ name, number, url, opened_at }], or null when gh can't say
  openPrs: (branch) => {
    if (loadSettings().forge === 'git') return prTexts().filter((p) => p.headRefName === branch).map((p) => ({ name: `run/pr/${branch}.md`, number: null, url: null, opened_at: p.at }));
    const raw = repo('home').gh(['pr', 'list', '--state', 'open', '--head', branch, '--limit', '100', '--json', 'number,url,headRefName,createdAt,isCrossRepository']);
    let l = null;
    try { l = raw === null ? null : JSON.parse(raw); } catch {}
    return Array.isArray(l) ? l.filter((p) => p?.headRefName === branch && p.isCrossRepository !== true).map((p) => ({ name: `#${p.number} (${p.url})`, number: p.number, url: p.url, opened_at: p.createdAt })) : null;
  },
  closePr: (branch, number) => (number ? `gh pr close ${number}` : `rm ${path.relative(mainRoot, path.join(runDir, 'pr', `${branch}.md`))}`),
  // chore ask <slug>: one question, only where row C2b stands, on the branch and the PRs as they are now
  ask: (slug) => {
    const branch = `chore-${slug}`;
    const no = (why) => die(`chore ask ${slug}: ${why}; nothing asked`);
    const out0 = choreIdle.leftOut(slug);
    if (out0) no(`never asked about: ${out0}`);
    const x = choreFacts()?.open.find((c) => c?.slug === slug);
    const row = choreRows().find((r) => r.move.subject === `chore:${slug}`);
    if (!x || !row) no(`no open chore ${branch} in the last tick's read (observe-metrics reads them)`);
    if (row.why) no(row.why);
    const b = choreBranch(slug);
    // (the last commit's time too: an amend not pushed leaves the tip at origin's)
    const worked = choreIdle.workedAt(b);
    if (b.tip !== x.tip || !worked || worked !== x.worked_at || choreTipMerged(slug, b.tip)) no('it changed since the last tick (run observe-metrics, then look again)');
    const prs = choreIdle.openPrs(branch);
    if (!prs) no("couldn't list its PRs, and the question says whether it has one");
    const pr = prs[0] ?? null;
    if (prs.some((p) => Date.parse(p.opened_at) > Date.parse(row.progress))) no('its PR was opened since the last tick (run observe-metrics, then look again)');
    if (row.sawPr && !prs.length) no('its PR was closed or merged since the last tick (run observe-metrics, then look again)');
    const day = (at) => String(at).slice(0, 10);
    const n = Math.floor((Date.now() - Date.parse(row.progress)) / choreIdle.DAY);
    const kept = choreIdle.asked(branch, x.work_from).filter((v) => v.status === 'answered' && choreIdle.said(v, 'Keep it')).at(-1);
    const threads = row.move.chore.for.map((r) => logGet(r)).filter((o) => o?.type === 'thread');
    const title = row.move.title.replace(/[.\s]+$/, '');
    const rung = rungFor(choreIdle.CLASS);
    const ahead = row.move.chore.ahead;
    return appendLog({
      type: 'question', kind: 'owner-decision', class: choreIdle.CLASS,
      question: `${title.length > 200 ? `${title.slice(0, 199)}…` : title} has had no progress for ${plural(n, 'day')}. Land it, keep it, or drop it?`,
      context: [
        ...(kept ? [`You said keep it on ${day(kept.answered_at)}${row.progress > kept.answered_at ? '' : '; it has had no progress since'}.`] : []),
        `- The work: ${plural(ahead, 'commit')} not on ${loadSettings().main_branch} yet, on the branch ${branch}.`,
        `- PR: ${pr ? `open${pr.url ? `, ${pr.url}` : ''}` : 'no PR yet'}.`,
        ...threads.map((t) => `- It came from the thread "${t.title}".`),
      ].join('\n'),
      options: [], choices: choreIdle.CHOICES.map((c) => ({ ...c })), recommendation: pr ? 'Land it' : 'Drop it', default: 'Drop it',
      deadline: new Date(Date.now() + loadSettings().question_default_after_hours * 3600000).toISOString(),
      blocks: [branch], stake: 1, urgency: 1, why_asked: { rung, ceiling: ladder().classes[choreIdle.CLASS].ceiling, reasons: ['below-rung'] },
    }, 'supervisor');
  },
  // The drop's words when no --reason is given: who said drop it, the owner or the default
  reason: (qid) => { const q = logGet(qid); return q?.type === 'question' && questionView(q).status === 'defaulted' ? 'idle, and its question went unanswered: the default, Drop it' : 'idle, and the owner answered: Drop it'; },
  // chore drop <slug> --approved <qid>: every check but the reason's, before anything is written.
  // authorise's answer: the authority the decision records.
  dropApproved: (slug, qid, b, reason) => {
    const { tip } = b;
    const branch = `chore-${slug}`;
    if (!/^q-/.test(qid ?? '')) die('chore drop --approved names the idle question answered "Drop it": --approved <q-id>');
    const other = choreIdle.others(reason, branch);
    if (other) die(`chore drop --approved: --reason names ${other}, and the owner's answer approves dropping ${branch} alone; say it another way`);
    const a = authorise('chore-drop', null, qid, [branch], 'chore drop');
    if (choreTipMerged(slug, tip)) die(`${branch} is merged at ${tip}: there is nothing to drop`);
    const from = choreIdle.workFrom(tip);
    if (!choreIdle.asked(branch, from).some((v) => v.id === qid)) die(`${qid} was about an earlier ${branch}, not the work there now: that one has landed or been dropped since, or every commit there now is newer than the question (squashing by hand does that too); nothing dropped`);
    const last = choreIdle.last(branch, from);
    if (last?.id !== qid) die(`${last.id} was answered ${JSON.stringify(String(last.answer))} after ${qid}: only the last answer is carried out`);
    if (choreIdle.movedOn(last, choreIdle.workedAt(b))) die(`${branch} has a commit made since ${qid} was asked, and the owner didn't answer: its default drops no new work; nothing dropped`);
    const prs = choreIdle.openPrs(branch);
    if (!prs) die(`couldn't list ${branch}'s open PRs: close any first, so try again when gh answers; nothing dropped`);
    if (prs.length) die(`${branch} has an open PR, ${prs.map((p) => p.name).join(', ')}: close it first (${prs.map((p) => choreIdle.closePr(branch, p.number)).join('; ')}), then drop; nothing dropped`);
    return a;
  },
});
// The kit starts a due retro itself (retro --auto, which wait starts in the background at most once
// a tick): the draft `retro` writes, on chore-retro-<date>, committed and pushed, so a busy supervisor
// is left finishing it (Why, What we will change, Summary) and not starting it. It writes only that
// chore's worktree and branch, pushes only that branch, and only where origin has none (main is
// never moved). It does nothing while Upkeep is held or the fleet is moving, never for a pause (no --force
// here: that is the supervisor's call), when no retro is due, or once a retro draft is in hand: a
// retro chore started or merged since the last closed retro and dated after it (the kit's or the
// supervisor's), a retro worktree holding its file, a retro on main newer than the last closed one,
// or a retro branch dated after it with work of its own. One draft runs at a time, under its lock.
// A line back says what it did or why not; one that failed, wait says to the supervisor.
RETRO_DRAFT_DIR = runPath('retro-draft');
realOrSelf = realPath;
delete process.env.DEVTEAM_PERSON;
// Checked now, as the script loads: a command handed a bad one does nothing at all (a secret posted
// to its sink and then refused at its log line would be one done and not recorded).
envPerson();
// ===== account rotation: cswap (claude-swap), when it's installed =====
// A machine has one active Claude account, so one dashboard a minute drives the switch: whichever
// takes the machine-wide claim first (claimRotation). The hub plays no part, so a dashboard on an
// older kit, or a dead one, can't stop it. Each dashboard then looks after its own instance's panes.
// Every dashboard runs this as the supervisor, never as the owner (a cswap found on a path an agent
// can write gets no owner identity), and only the supervisor acts on a pane, as everywhere else
// (supervisor.md §11).
ACCOUNTS_FILE = runPath('accounts.json');
ACCOUNTS_RESUMED = runPath('accounts-resumed.json');
// The watchdog (kit-295), the dashboard's side: the dashboard stamps run/dashboard-tick.json each
// minute, and the tick's metrics raise dashboard-down when that stops, since nothing else would say
// so (the dashboard is what relaunches gone sessions, presses a lost Enter and nudges the
// supervisor). The stamp is a runtime cache: losing it loses one minute's view.
DASHBOARD_TICK_FILE = runPath('dashboard-tick.json');
// The supervisor's side (kit-295) builds on quietSupervisor, the minute tick's nudge: it types only
// into the supervisor's own pane, one line at a time however many dashboards tick (run/watchdog.json
// keeps the last line's time, under its lock), and after its third look the metrics, hello, machine
// status and the hub say so; recover --nudge [--restart] is the operator's.
WATCHDOG_FILE = runPath('watchdog.json');
// ===== recover: the supervisor back after a restart =====
//
// A dead machine writes nothing at the end, so whether the supervisor was up has to be noted while it
// is: run/supervisor-up.json, by each dashboard's minute tick (what it can see of the pane or the
// process) and by the supervisor's own commands (the only way to know one in a plain terminal). It
// holds a boot's identity, so a supervisor that went with the machine reads differently from one the
// owner closed while the machine stayed up, and what the OS said about the process's own flags.
SUPERVISOR_UP_FILE = runPath('supervisor-up.json');
SUPERVISOR_UP_CHECK = runPath('supervisor-up.checked');
// A limit banner, whole and at the start of its line: the agent's prose can name a limit anywhere.
PANE_LIMIT_LINE = new RegExp(`^(?:[⎿■✖!]\\s*)?(?:claude\\s+)?${LIMIT_REACHED}|${LIMIT_HIT}`, 'i');
BOX_HEALTH_SHAPE = healthObject({
  v: healthLeaf((v) => v === 1, "1, this contract's version"),
  at: HEALTH_TIME,
  window_s: healthLeaf((v) => v === 3600, '3600, the seconds of an hour'),
  now: healthObject({}, {
    cpu: healthObject({}, {
      limit: healthLeaf((v) => typeof v === 'number' && Number.isFinite(v) && v > 0, 'a number of cores, more than 0'),
      used: HEALTH_AMOUNT, host_cores: healthList(HEALTH_SHARE), shared: HEALTH_TRUE,
      load: (v, p) => (Array.isArray(v) && v.length === 3 ? healthList(HEALTH_AMOUNT)(v, p) : healthIs(p, v, 'three numbers, over 1, 5 and 15 minutes')),
      load_scope: healthOneOf('host'), some60: HEALTH_PERCENT, throttled: HEALTH_SHARE,
    }),
    memory: healthObject({}, {
      used: HEALTH_COUNT, max: HEALTH_COUNT, available: HEALTH_COUNT,
      ceiling: healthNumber(MEMORY_CEILING_MIN, MEMORY_CEILING_MAX, `a number from ${MEMORY_CEILING_MIN} to ${MEMORY_CEILING_MAX}`),
      swap_used: HEALTH_COUNT, swap_max: HEALTH_COUNT, some60: HEALTH_PERCENT,
    }),
    disks: healthList(healthObject({ free: HEALTH_COUNT, total: HEALTH_COUNT }, { inodes_free: HEALTH_COUNT, inodes: HEALTH_COUNT, bytes_per_hour: HEALTH_SIGNED })),
    io: healthObject({}, { some10: HEALTH_PERCENT, some60: HEALTH_PERCENT, full60: HEALTH_PERCENT }),
  }),
  samples: healthList(healthObject({ at: HEALTH_TIME }, {
    cpu: HEALTH_AMOUNT, cpu_some: HEALTH_PERCENT, throttled: HEALTH_SHARE, load: HEALTH_AMOUNT, mem: HEALTH_COUNT, mem_some: HEALTH_PERCENT,
    swap: HEALTH_COUNT, disk: HEALTH_COUNT, inodes: HEALTH_COUNT, io: HEALTH_PERCENT, room: HEALTH_COUNT,
  }), 720),
}, {
  headroom: healthObject({}, {
    room: HEALTH_COUNT, starts: HEALTH_COUNT, binds: healthOneOf('memory', 'cpu', 'claude', 'ready'),
    memory: HEALTH_COUNT, cpu: HEALTH_COUNT, claude: HEALTH_COUNT, ready: HEALTH_COUNT, ready_unknown: healthList(healthText()), claude_why: HEALTH_REASON_WORD,
  }, (v, p) => (v.ready_unknown?.length ? healthOnly(v, p, ['starts'], 'every fleet known') : null) ?? (v.claude === undefined ? null : healthOnly(v, p, ['claude_why'], 'an absent claude'))),
  pool: healthObject({
    projects: healthList(healthObject({ name: healthText() }, {
      port: HEALTH_PORT, at: HEALTH_TIME, workers: HEALTH_COUNT, planners: HEALTH_COUNT, cap: HEALTH_COUNT, ready: HEALTH_COUNT, cpu: HEALTH_AMOUNT, rss: HEALTH_COUNT,
    })),
    allocated: healthList(healthObject({ project: healthText(), name: healthText(), tokens: HEALTH_TOKENS }, {
      port: HEALTH_PORT, title: healthText(80), phase: healthText(), since: HEALTH_TIME, agent: HEALTH_BOOL,
      cpu: HEALTH_AMOUNT, rss: HEALTH_COUNT, disk: HEALTH_COUNT, disk_at: HEALTH_TIME,
      points: healthList(healthObject({ at: HEALTH_TIME }, { cpu: HEALTH_AMOUNT, rss: HEALTH_COUNT, disk: HEALTH_COUNT }), 60),
      tests: healthObject({ n: HEALTH_COUNT }, { cpu: HEALTH_AMOUNT, rss: HEALTH_COUNT }),
    }), 60),
    recent: healthList(healthObject({ project: healthText(), name: healthText(), left_at: HEALTH_TIME, why: healthOneOf(...HEALTH_WHY), tokens: HEALTH_TOKENS }, {
      port: HEALTH_PORT, title: healthText(80), last: healthObject({}, { cpu: HEALTH_AMOUNT, rss: HEALTH_COUNT, disk: HEALTH_COUNT }),
    }), 20),
  }, {
    others: healthObject({}, {
      planners: healthObject({}, HEALTH_USE), supervisors: healthObject({}, HEALTH_USE), outside: healthObject({}, HEALTH_USE), unattributed: healthObject({}, { cpu: HEALTH_AMOUNT }),
    }),
    strays: healthList(healthObject({
      kind: healthOneOf('agent', 'browser', 'node', 'test'), why: healthOneOf('parent-gone', 'folder-gone', 'long-test'), n: healthWhole(1, Infinity, 'a whole number, 1 or more'),
    }, { project: healthText(), oldest_s: HEALTH_COUNT, rss: HEALTH_COUNT, cpu: HEALTH_AMOUNT }), 40),
    what_if: healthObject({ now: HEALTH_COUNT }, {
      most_that_lasts: HEALTH_COUNT, measured: HEALTH_COUNT,
      steps: healthList(healthObject({ workers: HEALTH_COUNT }, { lasts: HEALTH_BOOL, runs_out_at: HEALTH_TIME, paused_until: HEALTH_TIME }, healthLasts(['paused_until'])), 81),
      memory_full_at: HEALTH_COUNT, cpu_full_at: HEALTH_COUNT, why: HEALTH_REASON_WORD,
    }, (v, p) => (v.now > 60 ? healthOnly(v, p, ['steps'], 'a pool of at most 60 workers') : null) ?? ((v.steps ?? []).some((s) => s.lasts !== undefined) ? healthOnly(v, p, ['why'], 'every lasts left out') : null)),
  }),
  claude: healthObject({
    accounts: healthList(healthObject({
      n: healthWhole(1, Infinity, 'a slot number, 1 or more'),
      label: healthLeaf((v) => typeof v === 'string' && v !== '' && !v.includes('@'), 'text with no @ (an alias or "Account n", never an address)'),
    }, {
      active: HEALTH_BOOL, week_left: HEALTH_PERCENT, five_left: HEALTH_PERCENT, week_resets_at: HEALTH_TIME, five_resets_at: HEALTH_TIME,
      status: healthWord('one lowercase word, as cswap names it'),
    }), 40),
  }, {
    rate: HEALTH_AMOUNT, rate_hours: healthNumber(0, 6, 'a number from 0 to 6'), points: healthList(HEALTH_ROOM_POINT),
    projection: healthObject({ lasts: HEALTH_BOOL }, { runs_out_at: HEALTH_TIME, next_reset_at: HEALTH_TIME, safe_rate: HEALTH_AMOUNT, points: healthList(HEALTH_ROOM_POINT, 400) }, healthLasts([])),
    park: healthList(healthObject({ fleet: healthText(), goals: healthList(healthObject({ id: healthText(), title: healthText(80) })), share: HEALTH_SHARE, enough: HEALTH_BOOL }, { port: HEALTH_PORT })),
  }),
  box: healthObject({}, {
    started_at: HEALTH_TIME, oom_kills: HEALTH_COUNT, kit: healthText(), latest: healthText(),
    github: healthObject({ left: HEALTH_COUNT, limit: HEALTH_COUNT }, { resets_at: HEALTH_TIME }),
  }),
});
// --- auto-start (auto_start_ready; the auto-start region holds the rules) ---
// run/auto-start.json: the last tick's state (autoStartDecide's), and the wakes it wrote for wait,
// each { seq, at, ready, freed, why, started: [{ id, why }], failed: [{ id, why }] }, the newest last.
AUTO_START_FILE = runPath('auto-start.json');
// wait's own mark: the newest wake seq it has reported
WAIT_AUTO_START_FILE = runPath('wait-auto-start');
// one tick at a time (autoStartTick)
AUTO_START_LOCK = runPath('auto-start.lock');
// What autoStartDecide and autoStartRefusal read, from the log, ready, the settings and the machine.
// Starts in flight: a worker or planner start (makeSession) writes run/starting/<name>.<pid>.json at
// its first step, before its own refusals (so a start and a tick at the same moment see each other; a
// refused one is gone again as it exits), and removes it as its process exits, so the time it spends
// in git and in worktree_setup, before its phase line and act exist, is seen. One file a process: a
// second start of the same ticket (the supervisor's worker <id> during the kit's) never takes over or
// removes another's. Each { name, role, id, by, at, pid, start }, only while that process lives (its
// pid and start time; not this one's own) and for at most a day; a marker whose process is gone (one
// killed by a signal, which runs no exit handler) is removed as it is read.
STARTING_DIR = runPath('starting');
AUTO_START_LOGS = runPath('auto-start');
// The dashboard's one reader of them, made on the first ask: recentReader()() is the newest ten. It
// keeps no lines but a story's: per log file how far it has read, the earliest event of each subject
// for the kinds shown once, the newest ten of the rest, and the supervisor's and owner's lines a story
// can need (recentStories), cut to the fields it reads. An ask with nothing new is a stat per copy of a file,
// and one with something new reads only the bytes appended, so it can be asked every few seconds. No
// child process and no git: main's copy is this checkout's project/log, as threadsRead has it. A file
// is read whole when its live copy shrank or was replaced, or main's copy changed. A live file's last
// line waits for its newline. What can't be read throws, and keeps what that file had.
recentReader = (() => {
  const SHOWN = 10, ONCE = ['merged', 'pr', 'release', 'planned'];
  const newest = (a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
  // events into a file's (or the answer's) keep: { once, rest }
  const add = (keep, events) => {
    const rest = new Map(keep.rest.map((e) => [e.id, e]));
    for (const e of events) {
      if (!ONCE.includes(e.kind)) { if (!rest.has(e.id)) rest.set(e.id, e); continue; }
      const k = `${e.kind} ${e.ref.id ?? e.ref.url}`;
      const was = keep.once.get(k);
      if (!was || newest(was, e) < 0) keep.once.set(k, e);
    }
    keep.rest = [...rest.values()].sort(newest).slice(0, SHOWN);
  };
  const gone = (e) => { if (e.code === 'ENOENT') return null; throw e; };
  const stat = (p) => { const s = fs.statSync(p, { throwIfNoEntry: false }); return s?.isFile() ? s : null; };
  const list = (dir) => { try { return fs.readdirSync(dir); } catch (e) { return gone(e) ?? []; } };
  // p's whole lines from byte from on, and where they end
  const read = (p, from) => {
    let fd;
    try { fd = fs.openSync(p, 'r'); } catch (e) { return gone(e); }
    try {
      const b = Buffer.alloc(Math.max(0, fs.fstatSync(fd).size - from));
      let n = 0;
      for (let got; n < b.length && (got = fs.readSync(fd, b, n, b.length - n, from + n)) > 0;) n += got;
      const end = b.subarray(0, n).lastIndexOf(10) + 1;
      return { text: b.toString('utf8', 0, end), end: from + end };
    } finally { fs.closeSync(fd); }
  };
  // most lines are of other types: those are never parsed (a \u could spell a type)
  const skip = (raw) => !/"(?:act|goal|phase|problem|decision|ticket|deploy|fix-deployed|outcome|fix-regressed|recurred)"|\\u/.test(raw);
  // a story's lines, each cut to the fields recentStories reads: a problem's, an incident-fix decision and a correction
  // of one, the sensor's observations it joins, and every ticket's; a set line only when it carries one of those fields
  const AT = new RegExp(SCHEMA.properties.at.pattern);
  const STORY = { problem: ['title', 'status', 'fingerprints', 'sensor', 'verify'], decision: ['class', 'refs', 'authority', 'corrected'], observation: ['kind', 'detector', 'refs', 'source_key', 'valence'], ticket: ['title', 'kind', 'superseded_by'] };
  const storyLine = (l) => ['supervisor', 'owner'].includes(writerClass(l.by)) && Object.hasOwn(STORY, l.type)
    && (l.op === 'new' || STORY[l.type].some((k) => k !== 'class' && Object.hasOwn(l, k)))
    && (l.type !== 'decision' || (l.op === 'new' ? l.class === 'incident-fix' : l.corrected !== undefined))
    && (l.type !== 'observation' || (l.op === 'new' && ['deploy', 'fix-deployed', 'outcome', 'fix-regressed', 'recurred'].includes(l.kind)));
  const cutLine = (l) => Object.fromEntries(Object.entries(l).filter(([k]) => ENVELOPE.includes(k) || k.startsWith('__') || STORY[l.type].includes(k)));
  const make = () => {
    const files = new Map();
    let stories = [], stale = true;
    const one = (f, now) => {
      const live = path.join(liveLogDir(), f);
      const main = path.join(durableLogDir(), f);
      // both stats before any read: what is written between them is read next time, never missed
      const s = stat(live), d = stat(main);
      // a file deleted and made again can have the old one's inode, so its birth is asked too. A
      // system that keeps none gives its last change (each change then reads the file whole) or a
      // fixed time (the inode alone tells them apart)
      const at = { file: s ? `${s.dev}:${s.ino}:${s.birthtimeMs}` : null, size: s?.size ?? 0, mtime: s?.mtimeMs ?? 0, main: d ? `${d.size}:${d.mtimeMs}` : null };
      const was = files.get(f);
      const grows = was && was.file === at.file && was.main === at.main && at.size >= was.size;
      if (grows && at.size === was.size && at.mtime === was.mtime) return;
      const r = s ? read(live, grows ? was.end : 0) : null;
      // it went since its stat: the next ask sees that
      if (s && !r) return;
      const text = grows ? r.text : mergeLogText(r?.text ?? null, d ? read(main, 0)?.text ?? null : null);
      const keep = grows ? was.keep : { once: new Map(), rest: [], story: [] };
      const lines = parseLines(text, f, { validate: false, skip }).lines;
      const events = recentEvents(lines, now), kept = keep.story.length;
      add(keep, events);
      for (const l of lines) if (AT.test(l.at) && Date.parse(l.at) <= now + 60000 && storyLine(l)) keep.story.push(cutLine(l));
      files.set(f, { ...at, end: r?.end ?? 0, keep });
      if (!grows || keep.story.length > kept || events.some((e) => e.kind === 'merged')) stale = true; // joined again only when a story line or a merge came, or the file was read whole
    };
    return () => {
      const names = new Set([...list(liveLogDir()), ...list(durableLogDir())].filter((f) => f.endsWith('.jsonl') && !isPlanFile(f)));
      for (const f of files.keys()) if (!names.has(f)) { files.delete(f); stale = true; }
      const now = Date.now();
      for (const f of names) one(f, now);
      if (stale) {
        // each ticket's earliest merge, across files
        const merges = new Map();
        for (const { keep } of files.values()) for (const e of keep.once.values()) if (e.kind === 'merged' && (!merges.has(e.ref.id) || newest(merges.get(e.ref.id), e) < 0)) merges.set(e.ref.id, e);
        stories = recentStories(fold([...files.values()].flatMap(({ keep }) => keep.story)).objects, merges);
        stale = false;
      }
      // a story stands in for its tickets' own rows: they go before the list is cut to ten
      const told = new Set(stories.flatMap((e) => e.tickets));
      const mine = (e) => !(e.ref?.type === 'ticket' && told.has(e.ref.id));
      const all = { once: new Map(), rest: [] };
      for (const { keep } of files.values()) add(all, [...keep.once.values(), ...keep.rest].filter(mine));
      return [...all.once.values(), ...all.rest, ...stories].sort(newest).slice(0, SHOWN);
    };
  };
  let reader = null;
  return () => (reader ??= make());
})();
// The tick's tidy (observe-metrics, at most every 30 minutes): a worktree under home's .worktrees
// whose work is finished goes, so finished checkouts don't fill the disk. Finished: a ticket's once
// it is merged and its worker logged phase done; a chore's once chore-<slug> is in main (or merged
// at exactly its head); a planner's once its plan landed on main; a reviewer's (detached) once it
// is an hour old or its ticket merged. And only when nothing could be lost or disturbed: no tmux
// pane and no process in it, nothing uncommitted (git's own remove refuses that again), its head on
// origin or main (or merged at exactly that sha), no harness worktrees inside it, and quiet for a
// while (no commit, checkout or launch). A locked worktree, the main checkout, a repo's own root
// and anything git doesn't list as a worktree of its repo directly under .worktrees are never
// touched. The branch stays, so a session started again makes the worktree anew. Reads only what
// is here (the tick fetched already), and each removal is a worker-slots act naming why.
TIDY_FILE = runPath('worktree-tidy.json');
// This checkout's own record: the claim it last wrote, when it last read origin's, and whether it
// has said it couldn't reach origin. Machine-local, like the rest of run/.
HOST_FILE = runPath('host-claim.json');
// The jobs file's helpers (kit-162), which ask and validate share now, and check-pr, merge and
// recurring build on: where the file is (path, parents), the jobs it holds at a commit (read) or in
// this checkout (readWorking), the cap on runs a day, and the recurring-edit questions as they bear
// on asking and landing. A question is landed once an act cites it (approved_by), superseded once a
// later recurring-edit question names any of its names, and live (it can approve) when the owner
// answered it as recommended (matched, read here directly, never through ownerAnswer) and it is
// neither landed nor superseded. Later readers take the jobs only through read(ref).
recurringRegistry = Object.freeze({
  CAP: 100,
  HEADER: 'This answer approves exactly these job changes, and no other:',
  // the jobs file, relative to the repo root, as settings.md is read: it follows --project and DEVTEAM_PROJECT
  path: () => `${projectRel}/recurring.json`,
  // each directory from the repo root down to the file's (docs, docs/devteam, docs/devteam/project by default)
  parents: () => projectRel.split('/').map((_, i, a) => a.slice(0, i + 1).join('/')),
  // settings.md holding the jobs, as validate and check-pr refuse it
  inSettings: () => `settings.md has "recurring": the jobs live in ${recurringRegistry.path()}; move them there (it lands with a recurring-edit answer, as any job change does)`,
  // git, bounded: every call the registry makes has a timeout and is killed at it; { status, out,
  // err, timedOut, ok }. A timeout or a failure is never read as an answer. encoding null gives
  // out as a Buffer (the bytes git printed). Tests shorten it with DEVTEAM_GIT_TIMEOUT_MS;
  // production uses 120 s, for recurringRegistry.git only (other git calls have no such bound).
  // overflow: git printed more than maxBuffer and node killed it, told apart from a timeout (final-11b F2)
  git(args, { cwd = HOME_CWD, env, encoding = 'utf8' } = {}) {
    const r = spawnSync('git', args, { cwd, env: env ? { ...process.env, ...env } : process.env, encoding: encoding ?? 'buffer', timeout: Number(process.env.DEVTEAM_GIT_TIMEOUT_MS) || 120000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
    const overflow = r.error?.code === 'ENOBUFS';
    const timedOut = !overflow && (r.error?.code === 'ETIMEDOUT' || r.signal === 'SIGKILL');
    return { status: r.status, out: r.stdout ?? (encoding === null ? Buffer.alloc(0) : ''), err: String(r.stderr ?? ''), timedOut, overflow, ok: r.status === 0 && !timedOut && !overflow };
  },
  // what went wrong with a git call, in words
  why: (r) => (r.timedOut ? 'timed out' : r.overflow ? 'printed more than the 64 MiB the kit reads' : 'failed'),
  // No jobs file needs more than this: a file over it is a read problem, never read (final-11b F2).
  // DEVTEAM_RECURRING_MAX_BYTES only for tests.
  MAX_BYTES: 1024 * 1024,
  // The file's text as jobs: a JSON object with no key twice in one object, at any depth. where is
  // "at <ref12>" or "in this checkout".
  // No job needs more than DEPTH levels of nesting, and a file past it is a problem, never read on:
  // every reader after this one (canonical, the shape checks) walks the jobs recursively. Any throw
  // here is a problem too, so a main file that breaks the reader reads as {} with the warning and
  // never blocks a merge (final-10b F1).
  DEPTH: 64,
  parse(text, where) {
    try { return recurringRegistry.parseOrThrow(text, where); } catch (e) { return { jobs: null, problem: `recurring.json ${where}: the kit can't read it (${String(e?.message ?? e).slice(0, 200)})` }; }
  },
  parseOrThrow(text, where) {
    let v;
    try { v = JSON.parse(text); } catch (e) { return { jobs: null, problem: `recurring.json ${where}: not a JSON object (${e.message})` }; }
    if (!isObj(v)) return { jobs: null, problem: `recurring.json ${where}: not a JSON object (${v === null ? 'null' : Array.isArray(v) ? 'an array' : `a ${typeof v}`})` };
    if (jsonDepth(text) > recurringRegistry.DEPTH) return { jobs: null, problem: `recurring.json ${where}: nested deeper than ${recurringRegistry.DEPTH} levels; no job needs that` };
    const dup = (jsonDuplicateKeys(text) ?? [])[0];
    if (dup) return { jobs: null, problem: `recurring.json: ${JSON.stringify(String(dup.at(-1)))} appears twice in one object (${dup.join('.')}): JSON keeps only the last, so the file would say one thing and the kit read another` };
    return { jobs: v, problem: null };
  },
  // The jobs at a commit, as { jobs, problem }: {} when the file is absent. Each parent must be a
  // tree there (a symlink, a file or a gitlink in its place is a problem; a missing one means no
  // file), and the file, read from its directory's tree object (cat-file -p), a 100644 blob. A
  // git call that fails or times out is a problem marked failed: it never reads as no jobs, nor as
  // a broken file. A problem with the file carries entry, the path, mode and object git holds
  // there, so landing can tell main's broken file left as it is. A project dir outside the repo
  // has no file in git: {}.
  read(ref) {
    if (!ref || !projectInRepo) return { jobs: {}, problem: null };
    const g = recurringRegistry.git;
    const c = g(['rev-parse', '--verify', '-q', `${ref}^{commit}`]);
    const sha = c.ok ? c.out.trim() : '';
    if (!/^[0-9a-f]{40}([0-9a-f]{24})?$/.test(sha)) return { jobs: null, problem: `recurring.json at ${ref}: git can't read that commit${c.timedOut ? ' (timed out)' : ''}, so neither can the kit read its jobs`, failed: true };
    const where = `at ${sha.slice(0, 12)}`;
    // the entry named name in the tree at dir ('' for the root): { mode, type, oid }, null when absent, or { failed }
    // (core.quotePath=false prints a non-ASCII name as it is; a name git still quotes, one with a
    // quote, a backslash or a control character, starts with " and matches no segment of the path)
    const entry = (dir, name) => {
      const r = g(['-c', 'core.quotePath=false', 'cat-file', '-p', `${sha}:${dir}`]);
      if (!r.ok) return { failed: true, timedOut: r.timedOut, overflow: r.overflow };
      for (const rec of r.out.split('\n')) {
        const tab = rec.indexOf('\t');
        if (tab > 0 && rec.slice(tab + 1) === name) { const [mode, type, oid] = rec.slice(0, tab).split(' '); return { mode, type, oid }; }
      }
      return null;
    };
    const cant = (e) => ({ jobs: null, problem: `recurring.json ${where}: git cat-file ${recurringRegistry.why(e)}, so the kit can't read the jobs`, failed: true });
    const at = (rel, e) => `${rel}\0${e.mode}\0${e.type}\0${e.oid}`;
    let up = '';
    for (const dir of recurringRegistry.parents()) {
      const e = entry(up, path.posix.basename(dir));
      if (e?.failed) return cant(e);
      if (!e) return { jobs: {}, problem: null };
      if (e.type !== 'tree') return { jobs: null, problem: `recurring.json ${where}: ${dir} is not a directory`, entry: at(dir, e) };
      up = dir;
    }
    const f = entry(up, 'recurring.json');
    if (f?.failed) return cant(f);
    if (!f) return { jobs: {}, problem: null };
    if (f.mode !== '100644' || f.type !== 'blob') return { jobs: null, problem: `recurring.json ${where} is not a regular file (mode ${f.mode}); the kit reads only a plain file`, entry: at(recurringRegistry.path(), f) };
    // its size first: a file over the bound is main's broken file (read as {} with the warning) or a
    // refused head, never a git failure that blocks every merge
    const z = g(['cat-file', '-s', f.oid]);
    if (!z.ok) return cant(z);
    const bytes = Number(z.out.trim());
    const max = Number(process.env.DEVTEAM_RECURRING_MAX_BYTES) || recurringRegistry.MAX_BYTES;
    if (!Number.isInteger(bytes) || bytes > max) return { jobs: null, problem: `recurring.json ${where}: ${z.out.trim()} bytes, over the kit's bound of ${max}; no jobs file needs that`, entry: at(recurringRegistry.path(), f) };
    const b = g(['cat-file', 'blob', f.oid]);
    if (!b.ok) return cant(b);
    const p = recurringRegistry.parse(b.out, where);
    return p.problem ? { ...p, entry: at(recurringRegistry.path(), f) } : p;
  },
  // The same for this checkout: each directory from the repo root to the file's a real directory
  // under lstat (a symlinked project/ would read a file git doesn't have), and the file a regular
  // one with no exec bit (git's 100755 is not the plain file), or absent.
  readWorking() {
    if (!projectInRepo) return { jobs: {}, problem: null };
    const where = 'in this checkout';
    // an lstat or read error other than a missing path (EACCES, ELOOP, …) is a problem, never a throw
    const cant = (e) => ({ jobs: null, problem: `recurring.json ${where}: can't read it (${e?.code ?? e?.message ?? e})` });
    const lst = (rel) => { try { return fs.lstatSync(path.join(projectRoot, ...rel.split('/'))); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; return { failed: e }; } };
    for (const dir of recurringRegistry.parents()) {
      const s = lst(dir);
      if (!s) return { jobs: {}, problem: null };
      if (s.failed) return cant(s.failed);
      if (!s.isDirectory()) return { jobs: null, problem: `recurring.json ${where}: ${dir} is not a directory` };
    }
    const s = lst(recurringRegistry.path());
    if (!s) return { jobs: {}, problem: null };
    if (s.failed) return cant(s.failed);
    const not = s.isSymbolicLink() ? 'symlink' : s.isDirectory() ? 'directory' : !s.isFile() ? 'special file' : s.mode & 0o111 ? 'executable' : null;
    if (not) return { jobs: null, problem: `recurring.json ${where} is not a regular file (${not}); the kit reads only a plain file` };
    // its size first, from the lstat, as read does with cat-file -s (final-12b F5)
    const max = Number(process.env.DEVTEAM_RECURRING_MAX_BYTES) || recurringRegistry.MAX_BYTES;
    if (s.size > max) return { jobs: null, problem: `recurring.json ${where}: ${s.size} bytes, over the kit's bound of ${max}; no jobs file needs that` };
    let text;
    try { text = fs.readFileSync(path.join(projectRoot, ...recurringRegistry.path().split('/')), 'utf8'); } catch (e) { return cant(e); }
    return recurringRegistry.parse(text, where);
  },
  // A check every <n>h with n under 24 runs 24/n times a day; anything else once (daily or slower).
  // An every that doesn't parse counts 0: its shape problem is reported anyway.
  runsADay(entry) {
    const m = isObj(entry) && typeof entry.every === 'string' ? RECURRING_ENTRY_SHAPE.every.exec(entry.every) : null;
    if (!m) return 0;
    return m[2] === 'h' && Number(m[1]) < 24 ? 24 / Number(m[1]) : 1;
  },
  // The same in whole units, so the cap sums exactly (final-10b F5): UNIT is the lowest common
  // multiple of 1 to 23, so 24/n runs is a whole number of units for every n under 24, and
  // a total stays far below 2^53. Exactly 100 runs a day is CAP * UNIT.
  UNIT: 5354228880,
  unitsADay(entry) {
    const m = isObj(entry) && typeof entry.every === 'string' ? RECURRING_ENTRY_SHAPE.every.exec(entry.every) : null;
    if (!m) return 0;
    return m[2] === 'h' && Number(m[1]) < 24 ? (24 * recurringRegistry.UNIT) / Number(m[1]) : recurringRegistry.UNIT;
  },
  // whether a change (name to entry, null a stop) adds runs to main's jobs: a stop or a slower
  // schedule doesn't, so the cap never refuses one (ask and the landing alike; final-10b F4)
  addsRuns: (change, main) => Object.entries(isObj(change) ? change : {}).some(([n, e]) => recurringRegistry.unitsADay(e) > recurringRegistry.unitsADay(isObj(main) ? main[n] : undefined)),
  // a number of runs as a message prints it: at most two decimals
  runsWords: (n) => String(Math.round(n * 100) / 100),
  // [[name, runs], …] as "<name> <n>, …", largest first
  tally: (rows) => [...rows].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([n, r]) => `${n} ${recurringRegistry.runsWords(r)}`).join(', '),
  // null at the cap or under; over it, one line naming every entry, largest first
  capProblem(jobs, why) {
    const rows = Object.entries(isObj(jobs) ? jobs : {}).map(([n, e]) => [n, recurringRegistry.runsADay(e)]);
    const units = Object.values(isObj(jobs) ? jobs : {}).reduce((t, e) => t + recurringRegistry.unitsADay(e), 0);
    if (!(units > recurringRegistry.CAP * recurringRegistry.UNIT)) return null;
    const total = units / recurringRegistry.UNIT;
    return `recurring.json: ${recurringRegistry.runsWords(total)} runs a day, over the cap of ${recurringRegistry.CAP} (${why}): ${recurringRegistry.tally(rows)}`;
  },
  // the recurring-edit questions, folded (questionView), oldest first
  questions: () => logObjects('question').filter((q) => q.class === 'recurring-edit').map(questionView).sort((a, b) => (a.asked_at < b.asked_at ? -1 : a.asked_at > b.asked_at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  // a folded question's change.recurring, or null when it shows none
  shown: (v) => (isObj(v?.change) && isObj(v.change.recurring) ? v.change.recurring : null),
  // the act that cites this answer (approved_by), or null
  landed: (qid) => logObjects('act').find((a) => a.approved_by === qid) ?? null,
  // the later recurring-edit question (by when it was asked) naming any of v's names, as { qid, name }, or null
  superseded(v) {
    const mine = Object.keys(recurringRegistry.shown(v) ?? {});
    for (const o of recurringRegistry.questions()) {
      if (o.id === v.id || !(o.asked_at > v.asked_at || (o.asked_at === v.asked_at && o.id > v.id))) continue;
      const name = mine.find((n) => Object.hasOwn(recurringRegistry.shown(o) ?? {}, n));
      if (name) return { qid: o.id, name };
    }
    return null;
  },
  // the question can approve its change: answered by the owner, as recommended, by their own pick or
  // label (agreed_by_owner; never a reading of words, whatever line wrote it:
  // d-20261120-195829274-supervisor), not landed, not superseded
  live: (v) => v?.class === 'recurring-edit' && v.status === 'answered' && v.matched === true && v.agreed_by_owner === true && !v.reading && !recurringRegistry.notOwnYes(v) && !recurringRegistry.landed(v.id) && !recurringRegistry.superseded(v),
  // whether a merge's jobs H are main's M (reads of each): both read alike, or both are the same
  // broken file left as it is (landRecords, before it records and pushes its merge)
  keepsJobs: (M, H) => !H.failed && !M.failed && (H.problem || M.problem ? !!H.problem && !!M.problem && !!H.entry && H.entry === M.entry : !Object.keys(recurringRegistry.changed(M.jobs, H.jobs)).length),
  // the flags of the kit's landing merges (landCode, landRecords): directory renames are a conflict,
  // and the message is kept verbatim, whatever the user's commit.cleanup or merge.log says (merge.log
  // would add a shortlog to it), so the rerun (kitMergeOf) reads back exactly what merge wrote
  // (final-14 F3, final-15 F2)
  MERGE_FLAGS: ['-c', 'merge.directoryRenames=conflict', '-c', 'commit.cleanup=verbatim', '-c', 'merge.log=false'],
  // The kit's own landing merges (final-15 F1, d-20261121-055611227-supervisor): landCode and
  // landRecords write each merge's sha here before its push, and a rerun adopts main's tip only when
  // it is one of them. Parents, a message and a tree are anything anyone can push; a sha the kit wrote
  // before pushing is not. Under run/ (the supervisor's own checkout, never pushed), one file per
  // head: run/landings/<repo>/<branch, or records-<id>>@<head>.json, a JSON array of { merge, onto, at }.
  landingFile: (repoName, what, head) => path.join(runDir, 'landings', encodeURIComponent(repoName), `${encodeURIComponent(what)}@${head}.json`),
  landingsOf(file) {
    try { const a = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(a) ? a.filter((x) => isObj(x) && typeof x.merge === 'string' && typeof x.onto === 'string') : []; } catch { return []; }
  },
  // R's main as one commit (merge's rerun judges a landing onto the main it landed on: final-15 F1),
  // for every check that reads R.mainRef() (home's: mainRef(), mainSha() and what they feed); returns
  // the unpin, which reads origin's again. Home's log is folded again either way (its durable copy is
  // main's).
  pinMain(R, sha) {
    R.resetCaches();
    if (R.name === 'home') {
      setMainRefCache((sha)); setMainShaCache((sha)); dropLogCache();
      return () => { R.resetCaches(); dropLogCache(); };
    }
    const was = R.mainRef;
    R.mainRef = () => sha;
    return () => { R.mainRef = was; R.resetCaches(); };
  },
  // null once merge (onto onto) is written and reads back, else why not: then nothing is pushed
  recordLanding(file, merge, onto) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, `${JSON.stringify([...recurringRegistry.landingsOf(file), { merge, onto, at: nowIso() }])}\n`);
      fs.renameSync(tmp, file);
    } catch (e) { return e.message; }
    return recurringRegistry.landingsOf(file).some((x) => x.merge === merge && x.onto === onto) ? null : 'it does not read back';
  },
  // the refusal when the clone keeps no reflog of origin's main (kitMergeOf's noReflog, final-18 F2):
  // it can't tell its own landing merge from a planted one, and that is no planter's doing
  noReflog: (what, mainBranch) => `${what}; this clone keeps no reflog of refs/remotes/origin/${mainBranch} (core.logAllRefUpdates is false, or the reflog was expired or removed), so the kit can't tell its own landing merge from a planted one: nothing logged. Run git config core.logAllRefUpdates true in this clone so later landings can be told, and verify this one from the start`,
  // the message landRecords gives the records merge on home's main (final-13 F1 reads it back)
  recordsMessage: (id, recSha, linkName) => `${id}: records\n\nMerged home's ticket/${id} at ${recSha}: the records of ${id}, whose code lands in ${linkName}`,
  // Whether tip is the kit's own landing merge of head (final-13 F1): exactly two parents, the second
  // head and the first one that doesn't already hold it (the main it landed on); else null. Then:
  // - a merge the kit recorded for this head before its push, onto that first parent (file:
  //   landingFile; final-15 F1), is adopted whatever its message says (the PR text may have changed
  //   since: d-20261121-072341505-supervisor, final-16 F1), but only when its tree is also the one
  //   merge builds from those parents with MERGE_FLAGS (git merge-tree --write-tree, git 2.38 or
  //   later; bounded, in cwd), which a planted record can't forge (final-16 F2), and only when that
  //   first parent is a commit this clone saw as origin's mainBranch (final-17 F1). A tree that
  //   differs, or a merge-tree that conflicts, fails or times out, is a look-alike: { lookalike: why,
  //   recorded: true }; a first parent never seen as main is { lookalike: why, recorded: true, unseen: that first parent },
  //   with noReflog: true when the clone keeps no reflog of origin's mainBranch, so it can't tell.
  // - one it never recorded is a look-alike when it carries merge's own message (as git keeps it:
  //   trailing spaces and repeated blank lines dropped), { lookalike: why, recorded: false }, and with
  //   another message is someone else's merge: null.
  // Else { onto: the first parent }. g is the repo's git (output, or null).
  kitMergeOf(g, tip, head, message, file, cwd, mainBranch) {
    const norm = (m) => String(m ?? '').split('\n').map((l) => l.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const parents = (g(['rev-list', '--parents', '-n', '1', tip]) ?? '').trim().split(' ').slice(1);
    if (parents.length !== 2 || parents[1] !== head) return null;
    if (g(['merge-base', '--is-ancestor', head, parents[0]]) !== null) return null;
    if (!recurringRegistry.landingsOf(file).some((x) => x.merge === tip && x.onto === parents[0])) {
      if (norm(g(['log', '-1', '--format=%B', tip])) !== norm(message)) return null;
      return { lookalike: `no merge ${tip.slice(0, 12)} onto ${parents[0].slice(0, 12)} in ${path.relative(mainRoot, file)}`, recorded: false };
    }
    const have = (g(['rev-parse', '--verify', '--quiet', `${tip}^{tree}`]) ?? '').trim();
    const m = recurringRegistry.git([...recurringRegistry.MERGE_FLAGS, 'merge-tree', '--write-tree', '--no-messages', parents[0], head], { cwd });
    if (!m.ok) return { lookalike: `git merge-tree of its parents ${m.timedOut ? 'timed out' : 'failed or conflicts (it needs git 2.38 or later)'}`, recorded: true };
    const want = m.out.trim().split('\n')[0];
    if (!have || have !== want) return { lookalike: `its tree ${have.slice(0, 12) || '(unread)'}, the merge's ${want.slice(0, 12)}`, recorded: true };
    // and its first parent was origin's main in this clone: the main the kit's first run fetched, and
    // judged and merged onto, is in the reflog of refs/remotes/origin/<main> (final-17 F1). A record
    // and a tree can be planted onto a commit that was never main (one carrying an unanswered job),
    // and the checks, pinned there, would judge only the head's own change. The rerun's fetch adds
    // only the tip. The reflog is no proof against a planter (final-18 F1): every worktree of the clone
    // shares it (logs/refs/remotes), so whoever can write the clone can add an entry with one git
    // update-ref, just as they can plant the landing record, and any main the clone ever saw passes,
    // an older one too. It closes only a first parent the clone never saw; the PR's Known limits
    // (H18-1, H18-2) say what is left open, and each case needs a push to main past the wall.
    const seen = (g(['reflog', 'show', '--format=%H', `refs/remotes/origin/${mainBranch}`]) ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
    // no reflog at all (core.logAllRefUpdates false, or it expired or was removed) proves nothing
    // either way: the clone can't tell, and says so (final-18 F2)
    if (!seen.length) return { lookalike: `the reflog of refs/remotes/origin/${mainBranch} is missing or empty`, recorded: true, unseen: parents[0], noReflog: true };
    if (!seen.includes(parents[0])) return { lookalike: `${parents[0].slice(0, 12)} is not in the reflog of refs/remotes/origin/${mainBranch}`, recorded: true, unseen: parents[0] };
    return { onto: parents[0] };
  },
  // words that start with the label Yes, read as --choice and --read read a label: any case
  // (final-12b F3), then the end, whitespace, or one of . , ! (final-13b F3). A Yes inside or next to
  // a quotation mark of any kind is none (d-20261121-072341505-supervisor, final-16b F3): any
  // \p{Quotation_Mark} (" ' “ ” „ ‟ ‘ ’ ‚ ‛ « » ‹ › ＂ ＇ 「 」 『 』 …), and ″ ‶ ‷ 「 」 and the
  // backtick named too (final-17b F6),
  // before it (so no quote wraps the turn, not even "Yes" alone) or in its word (Yes", Yes.”, Yes,„),
  // so reported speech ("Yes" is what you want me to say. No.) is no Yes, and the owner answers on
  // the card instead; a turn holding any format or combining character (a zero-width space, a soft
  // hyphen, an accent) is none either. The letters are spelled out, not /i, so no other letter that
  // folds to one of them (the long s, U+017F) passes for it.
  QUOTE_MARK: /[\p{Quotation_Mark}\u2033\u2036\u2037\u300c\u300d`]/u,
  saysYes: (said) => {
    const s = String(said ?? '');
    if (/[\p{Cf}\p{M}]/u.test(s)) return false;
    const t = s.trim();
    // the Yes's own word, up to the first space: a quote mark there is before, in or right after it
    if (recurringRegistry.QUOTE_MARK.test(t.split(/\s/u)[0])) return false;
    return /^[Yy][Ee][Ss](?:$|[\s.,!])/u.test(t);
  },
  // The owner's first line in turn u's thread from u's own millisecond on (a line in the same
  // millisecond counts as after it), other than u, as words for a refusal; else null. With span
  // ({ from, to }, places in readLog().lines), the window is instead the lines after place from (the
  // Yes) and before place to (the answer line), in the log's own order, whatever their at says
  // (final-18b F3) (d-20261121-072341505-supervisor, final-16b F1
  // to F4; d-20261121-103254180-supervisor, final-17b F1): a turn in the thread; a resolve of it with
  // an outcome (its words); a reopen of it; or the owner's answer (a set line that carries answer,
  // as every owner answer the kit writes does: a pick, words, a decline, a review's result, the last
  // secret posted) on a question of the thread (threadQuestions), whatever channel it came from: a
  // card answer to another question there can take the Yes back as well as a turn. A set line with
  // no answer (a partial secrets post, a reading_void) is no answer, so it doesn't count
  // (final-18b F4). A line in another thread never counts.
  laterOwner(u, span = null) {
    const at = String(u?.created_at ?? '');
    // the thread's questions as of the window's end: by at, since the turns that show a question are
    // the supervisor's, in other files than the owner's; with span, the end is the newest at of the
    // owner's lines up to the answer line's place, so a backdated answer line can't move it earlier
    const lines = readLog().lines;
    const endAt = span ? lines.reduce((m, L, i) => (i <= span.to && L.by === 'owner' && String(L.at ?? '') > m ? String(L.at ?? '') : m), '') : null;
    const asked = recurringRegistry.threadQuestions(u.thread, span ? (L) => String(L.at ?? '') <= endAt : () => true);
    const inWindow = span ? (L, i) => i > span.from && i < span.to : (L) => String(L.at ?? '') >= at;
    const hits = [];
    lines.forEach((L, i) => { if (L.by === 'owner' && inWindow(L, i) && (
      (L.type === 'turn' && L.thread === u.thread && L.id !== u.id)
      || (L.type === 'thread' && L.op === 'set' && L.id === u.thread && ((L.status === 'resolved' && typeof L.outcome === 'string' && L.outcome.trim() !== '') || L.status === 'open'))
      || (L.type === 'question' && L.op === 'set' && asked.has(L.id) && Object.hasOwn(L, 'answer'))
    )) hits.push(L); });
    const later = span ? hits[0] : hits.sort((x, y) => String(x.at).localeCompare(String(y.at)))[0];
    if (!later) return null;
    if (later.type === 'turn') return later.id;
    if (later.type === 'question') return `their answer to ${later.id}, at ${later.at}`;
    return `their ${later.status === 'open' ? 'reopen' : 'resolve'} of ${u.thread}${later.status === 'open' ? '' : ' with an outcome'}, at ${later.at}`;
  },
  // The questions of thread tid: each asked from it (the question's thread), and each that a turn in
  // it names (thread ask's question, or a reply's --refs question:<id>), wherever it was asked, by
  // a turn line that upto(L, its place in readLog().lines) takes (d-20261121-123409608-supervisor, final-18b F1): a question shown
  // in the thread is in it as much as one asked there.
  threadQuestions(tid, upto = () => true) {
    const ids = new Set(logObjects('question').filter((q) => q.thread === tid).map((q) => q.id));
    readLog().lines.forEach((L, i) => {
      if (L.type !== 'turn' || L.op !== 'new' || L.thread !== tid || !upto(L, i)) return;
      if (typeof L.question === 'string') ids.add(L.question);
      for (const r of Array.isArray(L.refs) ? L.refs : []) if (typeof r === 'string' && r.startsWith('question:')) ids.add(r.slice('question:'.length));
    });
    return ids;
  },
  // why an answer line is not the owner's own Yes, whatever it says (final-11b F1, final-12b F1,
  // final-13b F1 and F2): one recorded from chat; from a turn whose words (the line's, or the turn's
  // own) don't start with Yes; from a clause of a turn (said_at); from a turn that isn't the owner's,
  // in the log, and newer than the question; with words other than the turn's; from a turn that
  // doesn't bind the question (turnBinds); or one after which the owner wrote again in its thread
  // before the answer line (laterOwner); else null
  notOwnYes(v) {
    if (v?.channel === 'chat') return `answered from chat ("${String(v.said ?? '').slice(0, 80)}"), which approves no job change`;
    // the channels the kit writes on an owner's answer (appendLog, cmdAnswer): the card (cli or
    // dashboard), chat and thread; any other value is a line the kit never wrote (final-14b F7)
    if (v?.channel === 'cli' || v?.channel === 'dashboard') return null;
    if (v?.channel !== 'thread') return `answered on channel ${JSON.stringify(v?.channel ?? null)}, which the kit never writes for an owner's answer, so it approves no job change`;
    const turn = v.turn ?? 'a turn';
    if (!recurringRegistry.saysYes(v.said)) return `answered from ${turn}, whose words don't start with Yes ("${String(v.said ?? '').slice(0, 80)}")`;
    if (v.said_at !== undefined && v.said_at !== null) return `answered from a clause of ${turn} (said_at), which approves no job change`;
    const u = typeof v.turn === 'string' ? logGet(v.turn) : null;
    if (u?.type !== 'turn' || u.created_by !== 'owner' || !(String(u.created_at ?? '') > String(v.asked_at ?? ''))) return `answered from ${turn}, which isn't newer than the question (or isn't the owner's turn in the log)`;
    // the cited turn's own words, never only the line's said (final-13b F2)
    if (!recurringRegistry.saysYes(u.text)) return `answered from ${turn}, whose words don't start with Yes ("${String(u.text ?? '').slice(0, 80)}")`;
    if (v.said !== u.text) return `answered from ${turn}, with words that aren't that turn's ("${String(v.said ?? '').slice(0, 80)}")`;
    if (v.thread && u.thread !== v.thread) return `answered from ${turn}, which is in ${u.thread}, not the question's ${v.thread}`;
    const why = recurringRegistry.turnBinds(u, v.id);
    if (why) return `answered from ${turn}, which isn't the owner's first turn right after the supervisor's turn that shows the question (${why})`;
    // and no owner line in its thread between the Yes and the answer line itself, as cmdAnswer refuses
    // (final-17b F3): a line planted past that refusal, or one written in the race between its check
    // and its append, lands nothing. A line after the answer was recorded doesn't void it. Between
    // goes by place in the log, never by the answer line's own at, which whoever wrote it set
    // (d-20261121-123409608-supervisor, final-18b F3): readLog().lines, each file in name order (the
    // owner's are owner-<yyyy-mm>.jsonl, so by month) and each file's lines as appended. The Yes and
    // every line that can void it are the owner's, so that is the order they were written in. The
    // answer line is the last owner answer line on the question at answered_at; none found, the
    // window runs to the log's end.
    const lines = readLog().lines;
    const upto = String(v.answered_at ?? '');
    const from = lines.findIndex((L) => L.type === 'turn' && L.op === 'new' && L.id === u.id);
    const to = lines.findLastIndex((L) => L.type === 'question' && L.op === 'set' && L.id === v.id && L.by === 'owner' && Object.hasOwn(L, 'answer') && String(L.at ?? '') === upto);
    const what = recurringRegistry.laterOwner(u, { from, to: to < 0 ? lines.length : to });
    if (what) return `answered from ${turn}, after which the owner wrote again in ${u.thread} before the answer was recorded (${what})`;
    return null;
  },
  // why the owner's turn u doesn't bind question qid, or null (final-13b F1, final-14b F1): it binds
  // only as the very next turn in u's thread after the supervisor's newest turn there that shows qid
  // (thread ask's question, or a reply's --refs question:<qid>), and naming no other question.
  // Nothing may come between them, whoever wrote it: a plain reply asks something else in words just
  // as well. Nor may any other line of the thread, of any type (final-15b F1): a resolve proposal
  // (thread ready) asks something else too, and a resolve or a reopen is the thread moving on; a
  // question asked into it comes with its own turn. Lines in the same millisecond as either end count as
  // between, so a tie never binds.
  turnBinds(u, qid) {
    if (u?.type !== 'turn') return 'no such turn';
    const refsQ = (x) => (Array.isArray(x.refs) ? x.refs : []).filter((r) => typeof r === 'string' && r.startsWith('question:'));
    const shows = (x) => x.created_by === 'supervisor' && (x.question === qid || refsQ(x).includes(`question:${qid}`));
    const turns = logObjects('turn').filter((x) => x.thread === u.thread && x.id !== u.id);
    const at = String(u.created_at ?? '');
    const show = turns.filter((x) => shows(x) && String(x.created_at ?? '') < at).sort(byTime).pop();
    if (!show) return `no turn of the supervisor's in ${u.thread} showed ${qid} before it`;
    if ((show.question && show.question !== qid) || refsQ(show).some((r) => r !== `question:${qid}`)) return `${show.id}, which shows it, names another question too`;
    const from = String(show.created_at ?? '');
    const between = turns.find((x) => x.id !== show.id && String(x.created_at ?? '') >= from && String(x.created_at ?? '') <= at);
    if (between) return `${between.id}, the ${typeof between.created_by === 'string' ? between.created_by : 'unknown'}'s turn, comes between ${show.id} and it`;
    // every other line of the thread, as written: its own set lines (a question asked into it is
    // always a turn too, thread ask's, so the turns above catch it: final-16b F6)
    const who = (L) => (typeof L.by === 'string' ? L.by : 'unknown');
    const line = readLog().lines.find((L) => String(L.at ?? '') >= from && String(L.at ?? '') <= at && L.type === 'thread' && L.id === u.thread);
    if (line) return `the ${who(line)}'s ${isObj(line.ready) ? 'resolve proposal, a thread ready line,' : line.status !== undefined ? `status ${JSON.stringify(line.status)} line` : `${line.op} line`} on ${u.thread} at ${line.at} comes between ${show.id} and it`;
    return null;
  },
  // The questions that block another question for their names: open ones, and live ones
  // (registering an addition or edit, stopping when every value is null), as { qid, status, change }.
  pending() {
    const rows = [];
    for (const v of recurringRegistry.questions()) {
      const change = recurringRegistry.shown(v);
      if (!change) continue;
      const status = v.status === 'open' ? 'open' : recurringRegistry.live(v) ? (Object.values(change).every((e) => e === null) ? 'stopping' : 'registering') : null;
      if (status) rows.push({ qid: v.id, status, change });
    }
    return rows;
  },
  // What the cap counts when asking: pending(), and every answer in words, read or not, that is
  // neither landed nor superseded, since a reading can be withdrawn and read again as Yes. A picked
  // or typed No can never become one, so it frees its room.
  counted() {
    const rows = recurringRegistry.pending();
    for (const v of recurringRegistry.questions()) {
      const change = recurringRegistry.shown(v);
      if (change && v.status === 'answered' && v.in_words === true && !recurringRegistry.landed(v.id) && !recurringRegistry.superseded(v)) rows.push({ qid: v.id, status: 'in words', change });
    }
    return rows;
  },
  // the names whose entry differs between two job objects (canonical), each mapped to the second's entry or null
  changed(a, b) {
    const A = isObj(a) ? a : {};
    const B = isObj(b) ? b : {};
    const names = [...new Set([...Object.keys(A), ...Object.keys(B)])];
    return Object.fromEntries(names.filter((n) => Object.hasOwn(A, n) !== Object.hasOwn(B, n) || canonical(A[n]) !== canonical(B[n])).map((n) => [n, Object.hasOwn(B, n) ? B[n] : null]));
  },
  // What lands (kit-162, spec "What lands"): the jobs a merge of sha onto main lands, under method,
  // known exactly in two cases only, as { from: 'head' | 'main', jobs, main, changed, problem, warn }
  // (main: main's jobs as the binding reads them, {} when its file doesn't read):
  // the branch contains main's tip (with no merge commits since it, under rebase), so the head's tree
  // lands; or it is behind at a single merge base and no watched path changed on either side since
  // (nor in any of its commits, under rebase), so git never merges the file and main's lands. Every
  // other history is refused (problem). Each git call has a timeout; one that fails or times out
  // refuses. A main file that doesn't read is {} here (warn says so): it never blocks a PR that
  // leaves it alone, and never lets a job land without its answer. changed is changed(main's jobs,
  // the landed ones). No ls-tree and no merge-tree: diff, log, rev-list, merge-base and cat-file.
  landing(main, sha, method) {
    const R = recurringRegistry;
    const g = R.git;
    const refuse = (problem, warn = null) => ({ from: null, jobs: null, changed: null, problem, warn });
    if (!main || !sha) return refuse(`recurring.json: no ${!main ? 'main' : 'head'} to judge the jobs against`);
    const P = R.path();
    const parents = R.parents();
    // the names are the repo's, whole: never relative to a subdirectory (diff.relative), and with every
    // gitlink shown (diff.ignoreSubmodules), whatever the user's git config says (T3-3)
    // a path whose change could put another file, a directory or a link at P, or carry one into it
    const watched = (n) => n === 'recurring.json' || n.endsWith('/recurring.json') || n === P || n.startsWith(`${P}/`) || parents.includes(n);
    const cant = (what, r) => `recurring.json: git ${what} ${R.why(r)}, so the kit can't tell what would land; check again`;
    const M = R.read(main);
    if (M.failed) return refuse(M.problem);
    const warn = M.problem ? `main's recurring.json doesn't read (${M.problem}); fix it in a recurring chore` : null;
    const mainJobs = M.problem ? {} : M.jobs;
    const lands = (from, jobs) => ({ from, jobs, main: mainJobs, changed: R.changed(mainJobs, jobs), problem: null, warn });
    // 1. the head's file reads, or is main's broken one, entry for entry (which waives only this)
    const H = R.read(sha);
    if (H.failed) return refuse(H.problem, warn);
    const same = !!H.problem && !!M.problem && !!H.entry && H.entry === M.entry;
    if (H.problem && !same) return refuse(H.problem, warn);
    const headJobs = same ? mainJobs : H.jobs;
    const rebase = method === 'rebase';
    let merges = '';
    if (rebase) {
      const r = g(['rev-list', '--merges', `${main}..${sha}`]);
      if (!r.ok) return refuse(cant('rev-list --merges', r), warn);
      merges = r.out.trim();
    }
    // 2. up to date: every method lands the head's tree
    const anc = g(['merge-base', '--is-ancestor', main, sha]);
    if (anc.timedOut || ![0, 1].includes(anc.status)) return refuse(cant('merge-base --is-ancestor', anc), warn);
    const merged = 'recurring.json: merge_method is rebase and this branch has merge commits since main; rebase it onto main instead';
    if (anc.status === 0) return rebase && merges ? refuse(merged, warn) : lands('head', headJobs);
    // 3. behind: one merge base, and no watched path changed on either side since it. The advice
    // follows the method: under rebase a merge of main is refused too, so it says rebase (final-10 F7)
    const catchUp = rebase ? 'rebase it onto main' : 'merge main into the branch first';
    const behind = `recurring.json: this branch doesn't contain main's tip, and it or main changed a recurring.json since they parted; ${catchUp}`;
    const mb = g(['merge-base', '--all', main, sha]);
    if (mb.timedOut || ![0, 1].includes(mb.status)) return refuse(cant('merge-base --all', mb), warn);
    const bases = mb.status === 0 ? mb.out.split('\n').filter(Boolean) : [];
    if (bases.length > 1) return refuse(`recurring.json: this branch doesn't contain main's tip and has ${bases.length} merge bases with it; ${catchUp}`, warn);
    if (bases.length !== 1) return refuse(behind, warn);
    if (rebase && merges) return refuse(merged, warn);
    for (const side of [sha, main]) {
      const d = g(['diff', '--no-renames', '--no-relative', '--ignore-submodules=none', '--name-only', '-z', bases[0], side]);
      if (!d.ok) return refuse(cant('diff', d), warn);
      if (d.out.split('\0').some((n) => n && watched(n))) return refuse(behind, warn);
    }
    // under rebase, each commit is replayed: none may touch a watched path, even one it later restores
    if (rebase) {
      const l = g(['log', '--no-renames', '--no-relative', '--ignore-submodules=none', '--format=%x00%H', '--name-only', '-z', `${main}..${sha}`]);
      if (!l.ok) return refuse(cant('log', l), warn);
      // "\0<hash>" heads each commit, then its names, the first after one newline, each ending in \0:
      // an empty field comes before every hash, and no name is empty
      const names = [];
      let hash = false;
      let first = false;
      for (const t of l.out.split('\0')) {
        if (t === '') { hash = true; continue; }
        if (hash) { hash = false; first = true; continue; }
        names.push(first && t.startsWith('\n') ? t.slice(1) : t);
        first = false;
      }
      if (names.some(watched)) return refuse(behind, warn);
    }
    // 4. git never merges P: main's file lands
    return lands('main', mainJobs);
  },
});

// record <id>: one record as it stands, its stored fields only, for the sidepeek's attributes: who
// created it and when, who last changed it, and who set each field. Fold bookkeeping is left out, and
// so is what only the kit reads (a stuck-work question's stuck_items).
FOLD_KEYS = [...ENVELOPE, 'created_at', 'created_by', 'updates', 'hold_by', 'stuck_items'];
// The idle nudge (kit-104): when the responder's pane has an agent asking nothing, it is idle and its
// queue isn't empty, the accounts tick types this line into it, at most once a minute
// (RESPONDER_NUDGE_FILE, { at }, written after the typing: a crash between them costs one extra
// nudge, never a turn). Never into a busy responder. Named at load, so the loose-file check knows it.
RESPONDER_NUDGE_FILE = runPath('responder-nudge.json');
// The responder's last start or stop on purpose: { started: <iso> } once a start typed its agent,
// { stopped: <iso> } after responder --stop. A fleet park stops it without a record, so it comes back
// after the unpark. Machine-local, as its window is: after a move, the supervisor starts it there.
RESPONDER_STATE_FILE = runPath('responder.json');
HELP_SETUP = `Setup and roles
  init [--name n] [--upstream-base vX]   project folders, settings, .gitignore, the devteam section of AGENTS.md
  prompt supervisor | worker <id> | planner <feature> | responder    the prompt a session starts with
  supervisor-session                 the id of the supervisor's Claude Code conversation (claude --resume <id>); nothing if there's none, or another harness
  recover --nudge [--restart]   the operator, for a supervisor running but quiet (supervisor-quiet): types the watchdog's line into its idle pane once, whatever its looks; --restart relaunches it on its own conversation instead, as accounts-tick does after a usage limit
  recover [--dry-run] [--force] [--here] | recover --machine [--dry-run] [--force] [--in <dir>…] [--was-up <list>] [--session s] [--only <repo>]   after a restart (a dead laptop, a redeploy): bring back this repo's supervisor, or every repo's on this machine, if it was up and its fleet isn't held, on its exact conversation where the harness can (Claude Code); --force also starts one the owner stopped or whose fleet is held; --here runs it in this terminal; safe to run twice. --in adds every adopted repo in a folder; --was-up names a list of roots that were up (a box's), used up as they come back; --session puts each in that tmux session as sup-<repo>
  machine status [--questions | --knowledge] [--in <dir>…] [--notes <file>] | machine tell <repo> <message> | machine alert <text>|--clear | machine pane-state <pane> | machine limit-state <pane> | machine memory [--since 24h] [--per-ticket] [--json] | machine health [--json]   every project on this machine (recorded in ~/.devteam, and under --in): a read-only digest (with when the operator's daily review is due, from --notes), or the open questions, or the accepted knowledge, not in --notes; a message into a repo's supervisor, marked as not the owner's, only when its pane is at its prompt; a line on the hub and the owner's devices; what a pane is at (ready busy dialog limit typing shell other unknown gone); the machine's memory by process from the hub's readings: in use now, the window's peak and what held it, and with --per-ticket the GB per active session at the day's load as the last line; the machine's live health from the hub, one line a section (room, cpu, memory, disk, io, claude, forecast, pool, box), or the hub's answer with --json. tell and alert are the operator's or the owner's
  operator-thread new "<words>" [--title t] [--subject json] | say <ot-id> "<words>" | close <ot-id> | reopen <ot-id> ["<words>"] | start | reply <ot-id> "<words>" | list [--open | --waiting] [--json] | show <ot-id> | status   the owner's threads with the machine's operator, as the hub's Overview keeps them (beside the operator, in no repo): new, say, close, reopen and start are the owner's (start brings up a laptop's operator, once, in tmux session devteam-home); reply is the operator's; each owner turn is typed into the operator's pane as one line
  worker <ticket-id> [--resume [--if-gone]] [--force] | worker <ticket-id> --for auto-start --why w | worker <ticket-id> --remove [--force] | worker <ticket-id> --end [--reason r] | planner <feature> --end [--reason r] | planner <feature> [--goal <g-id>] [--resume] [--force] [--id-block <n>]   supervisor: a worktree, a tmux window and an agent for a ticket or a feature plan (a new planner names its goal and reserves n ticket numbers, default 20); refused while its goal is parked or let go, or draining for a session that hasn't run, or (a resume of one that ran aside) while the machine's memory is at its machine_memory_ceiling, unless --force (logged); --resume where no session exists starts fresh with the handoff note; worker --remove, once the ticket is merged and its worker logged phase done (--force before that), removes its worktree through the repo it belongs to and prunes that repo's worktree list (the branch stays), and ends the session as --end does; --end ends a session and keeps its worktree: it writes one worker-slots act "ended worker <id>[: r]" (refs the ticket; a planner's "ended planner plan-<feature>[: r]", refs plan/<feature>), then closes that session's window; refused for a session never launched, or with commits not on origin unless --reason says why; nothing for one already ended; accounts-tick won't relaunch an ended session until it is started again; --for auto-start is the kit's own start of a ready ticket (auto-start-tick, under auto_start_ready): refused unless every auto-start rule holds as read then, and its act carries for auto-start and --why
${RESPONDER_HELP}
  whoami | settings [--get key]
  login <host> [--label <name>] [--bridge] [--owner-act] [--paste] [--port <n>]   sign this computer in to a box's hub (hub-grant@1): the browser opens the hub, where you allow it with your passkey; it can then read your hub, post to your threads as you (marked with this computer, never taken as your answer) and reach its MCP server. --label names the computer (default: its hostname), --bridge and --owner-act ask for those too, --paste prints the link and reads back the address the browser ends on (over SSH), --port picks the loopback port the answer comes back to. Kept in ~/.devteam/hubs/<host>.json, mode 600
  logout [<host>]                  the hub ends this computer's sign-in, then its file is deleted
  whoami --hub [<host>]            each hub this computer is signed in to: as whom, its label, and what it can do (renewing its tokens first when they have expired)
  hello [--json]                   who this instance is (root, name, kit, open questions, fleet): what the hub lists`;
HELP_DECIDE = `Decide and act (supervisor.md, constitution.md)
  links [--json]                  the registry: home and each link, each repo's effective settings, the component lines and their coverage
  link add <id> --kind url --url u --title t [--for scope…] [--notes n] [--source id] | link set <id> <field> [--] <value> | link rm <id>   supervisor: a url link, written to settings.md and logged as registry-edit
  link add <id> --kind repo --remote r --title t [--path p] [--main_branch b] [--forge f] [--gates '{…}'] … [--approved qid]   supervisor: drafts a repo link (or link set|rm on one) and asks the owner (governance-edit; gate-change for a gate field); with the answer, writes it for the chore-registry PR
  link land [<chore slug>]   supervisor: copy only the links entries changed in this checkout's settings.md into .worktrees/chore-<slug> (default registry), leaving every other key as the chore has it
  artifact new <slug> --title t --summary s [--for '["goal:g"]']   draw an artifact (a page that shows an idea) in this worktree, under project/artifacts/<slug>/
  artifact check [<slug>…]        the checks merge runs, on this checkout's artifacts
  artifact manifest <slug> [--json]   what publishing a landed artifact would put up: main's tree, each file's sha256 (the cloud gateway's confirm page reads it)
  artifact describe <slug> [--at main|<worktree>|tree:<id>] [--json]   what a viewer shows of an artifact there (title, fingerprint) and main's fingerprint (the dashboard's /api/view reads it)
  artifact versions <slug> [--json]   an artifact's versions: its drafts, main's, then earlier ones by date (the dashboard's /api/artifact-versions reads it)
  artifact handoff <slug> [--at main|<worktree>|tree:<id>] [--json]   (owner) hand the open notes on that copy to the session drawing it (the dashboard's Hand over)
  artifact notes <slug> [--at main|<worktree>|tree:<id>] [--json]   the notes on that copy not yet resolved: each one's state, the spot as data, the owner's words
  artifact addressed <t-id> --note "<what changed>" [--sha <commit>] [--draft <worktree>]   (the session a note was handed to, or the supervisor) mark it, with the kit's picture of the spot: look at it
  artifact publish <slug> --owner --tree <t> | artifact unpublish <slug> --owner   the owner's record that a landed artifact went public or came down (the gateway's confirm page runs these; by hand they record intent only)
  artifact archivable <goal-id> [--at <time>] [--json]   the landed artifacts kit-935 archives when that goal is met (landed by --at); writes nothing
  artifact archive|restore <slug> [--reason "<why>"] [--owner]   archive a landed artifact (out of the Library, nothing deleted) or bring it back: the supervisor's, or the owner's with --owner
  artifacts [--json]              landed artifacts, and drafts in session worktrees
  preview <port> [--label "<one line>"]   register a server you are running; prints the link for this machine (a name derived from project, session and label)
  preview --run "<command>" [--port <p>] [--label …]   the kit runs it in a tmux window beside yours; PORT is set, {port} in the command is filled in, a free port in 4400-4499 is picked without --port
  preview list [--json]           this instance's previews, with whether each answers
  preview url [<name>]            the link, as the owner will open it
  preview stop <name> | --all     unregister (--all: your own; a name is any session's, there is no ownership check); stops the server if the kit started it; on the supervisor's browser's record, stops the browser too (browser stop)
  browser-guard [--port n]        the browser's egress guard on its own (browser serve starts it; for tests): a loopback forward proxy that refuses this machine's network; prints {"browser":1,"port":n}
  ${BROWSER_USAGE}   supervisor: the supervisor's own Chrome (Node 22+), in a tmux window beside yours, with one private profile per project under ~/.devteam/browser/; profiles lists them as JSON, and forget removes one (every site in it signed out); a password or one-time code goes in on stdin, never as an argument (other local users can read a command line): browser type <ref> --stdin
  preview start <name>            run a kit-started preview again, on its name and port; on the supervisor's browser's record, starts the browser (browser start: the supervisor's only)
  ask --question q [--kind k] [--class c] [--reasons r…] [--recommendation r (an owner-decision in strategy-change, self-change, exterior-change, governance-edit, process-edit, gate-change, goal-change or merge-chore needs one)] [--confidence 0-1] [--default d [--deadline 15m|2h|<time> (incident-fix)] | --no-default "<why silence can't be a yes>"] [--owner-said "<the owner's words, verbatim>"] [--choices '[{"label","detail","effect"}…]' (a one-way door with --ticket or --goal: "approves":true|false on each choice but the recommendation and a plain no) | --options "a" "b"… (each choice its own value, or one JSON array)] [--rule-scope s] [--goal g-… (goal-approval, goal-met: the kit writes a goal-met question; goal-change: with --change '{"<field>":…}', every field that changes, each in full)] [--links '[{"title","path","ref"}|{"title","url"}|{"title","link"}…]' (link: a registry id)] [--blocks ids] [--evidence ids] [--ticket id] [--re m-…] [--note path] [--secrets '[{"name","kind":"string|file","sink"[,"from":"repo:<id>:rails-credentials|sops:…"]}…]' (owner-action; from: the owner grants a copy of a text value from another repo's store, quoted in it; secret sinks)]
  ask --kind clarification --goal <g-id>|--ticket <id> --question q --context c --recommendation r --default d [--choices …] [--stake 1-3 --urgency 1-3]   planner: a clarification about its own feature or its goal's design (planning.md §2); anything decision-shaped is the supervisor's
  secret post <qid> [--file NAME=path] [--json] [--from-sources [--grant <digest>]]   owner: post a question's secrets straight to their sinks; never logged (secret sinks lists them; --from-sources copies those named from another repo's store, after a typed yes or with the dashboard's --grant)
  ask --kind review --page <repo path> --ref <branch|sha> [--data <repo path>] [--result-schema <repo path>] [--allow-partial] --question q [--context c] [--class c] [--reasons r…] [--ticket id] [--blocks ids] [--re m-…]
                                  supervisor: an agent-drawn page for rows the owner decides; pins page, data and result schema to a commit and their sha256s
  review check <page.html> [--data d.json] [--result-schema s.json] [--json]   anyone: the static checks ask runs, with line numbers
  review show <qid> [--json [--contents]]   the pinned files and the result's status: verified, missing, tampered or declined (--contents adds the verified data, draft and result)
  review result <qid> [--json|--tsv|--commit]   the owner's result, once every hash verifies (exit 1 otherwise); --commit copies it into this worktree, the PR that asked (project/questions/<qid>/result.json, or the ticket's questions/<qid>/ on a ticket branch), and prints the line to stage it
  review verify <qid> --applied <file>   rows applied ([{ "id", "values", "evidence" }]) vs rows the owner decided; exit 1 on any difference
  review draft <qid> [<file|->]   owner: save partial progress; without a file, print it (a draft is never an answer)
  unread [--json]   what the owner wrote that the supervisor hasn't dealt with yet (answers, thread turns, decisions), oldest first, each with its ref   |   unread ack <ref> [<ref> …]   (supervisor) dealt with exactly those lines
  answer <qid> --review-result <file|-> | answer <qid> "<why>" --decline   (owner) a review: validate and hash its result, or send it back
  answer <qid> "<text>" [--autonomy 1|2|3 [--scope s]] [--rule "<standing rule>"]   (owner)   |   answer <qid> "<text>" --from-chat --said "<owner's words>" [--autonomy n] [--rule "…"] | answer <qid> "<text>" --from-turn <u-id> [--autonomy n] [--rule "…"] [--rebind "<why>": a turn sent while answering another open question of the same planner, written where <qid> was before the owner: the planner's thread, <qid>'s card thread, or a thread where a turn named <qid> before theirs; the chip's question gets a whole default window again] | answer <qid> "<text>" --from-turn <u-id> --said "<whole clauses>" [--at <n>] [--seen-turn <u-id>]   (a question asked with thread ask --turn) | answer <qid> --defaulted [--seen-turn <u-id>]   (supervisor; --seen-turn: on a planner's question, the owner's newest turn in the planner's thread since it was asked, read and not an answer; a turn in its card's thread is recorded, never passed)   |   answer <qid> --not-answer <u-id>   (supervisor: on a planner's question, the owner's turn sent with its answering chip in any thread but the question's own (the planner's, or another of its questions' card threads), pending on it, read and not their answer: it and their older turns in that thread only; never one in the question's own thread; once none is pending the question is theirs again with a whole window; --defaulted refuses while any is pending, in any thread)   |   answer <qid> --unrebind   (owner: an answer recorded from your turn with --rebind wasn't your answer to it; it is open again)
  thread new "<first words>" [--title "<line>"] [--subject '<json>'] | thread say <t-id> "<words>" [--shown=<the newest u-id shown>] [--answering=<q-id>:<hash>, the question they answer, as thread show prints it] [--client=c-<hex>, the page's id for one Send: sent again, the turn it wrote comes back] | thread resolve <t-id> [--outcome "<line>" | --accept [--at <when it was proposed>] | --accept-addressed --at <when it was marked>] | thread reopen <t-id> ["<words>"] [--client=c-<hex>]   (owner; the dashboard's Shift+click)   a thread with the supervisor about one thing; words may follow --; refused in the supervisor's own pane
  thread new --subject '{"kind":"item","ref":"question:q-…"}' [--title "<line>"] [--no-ask "<why>"] -- "<words>"   (supervisor)   your own thread about a question or goal (or goal:g-…), for what belongs to no open thread; at most 20 open; nothing is typed anywhere, the owner sees it as from you
  settings set <key> <1..20|none> [--for <act-id>]   (the supervisor sets max_active_tickets or max_active_per_component in its settings chore, .worktrees/chore-settings; none is no limit; --for names the owner's owner-setting act it lands, which must be the latest for the key with this value. It applies once merge --chore settings lands it)
  owner-setting <key> <1..20|none>   (the owner asks for one of the supervisor's own settings, max_active_tickets or max_active_per_component; none is no limit. The dashboard's Settings page runs it on Save; the supervisor lands it with settings set in its settings chore)
  pane question [--json]   (what the supervisor's terminal is asking; the owner answers it on the dashboard's card, which sends that option's digit key and nothing else: no command answers it)
  thread reply <t-id> "<words>" [--refs <type>:<id>…] [--pending] [--re <u-id>] [--off-subject "<why>"] [--no-ask "<why>"] [--anyway] | thread reply <t-id> --part <n> "<words>", then thread reply <t-id> --after-parts ["<last words>"] [reply's flags] | thread ask <t-id> --question "…" [--off-subject "<why>"] <ask's flags> | thread ask <t-id> --turn <u-id> [--seen-turn <u-id>] [--owner-said "<whole clauses>" [--at <n>]] --question "…" <ask's flags> | thread ready <t-id> --outcome "<line>" [--no-change "<why>"] | thread unready <t-id> --reason "<line>"   (supervisor; the responder replies too)   reply, ask an Inbox question in it, propose resolving it (on an artifact note only once the change is on main, or with --no-change "<why>" when the page needed none; it takes a picture of the spot: look at it), withdraw a proposal or a session's mark; a turn nothing waits on (no owner turn owed, no open handoff) names its --refs on the thread's subject, or follows up your --pending turn with --re <that turn>, or says --off-subject "<why>"
  thread working <t-id> [--done]   (the session holding the owner's turn: the card shows it is responding until you reply)
  thread show <t-id> [--json] | thread list [--waiting [--responder] | --with <session> | --open | --all] [--json]   the thread, its subject framed as data; --waiting: open threads where the supervisor owes a reply; --waiting --responder: the owner's turns owed and routed to the responder, oldest first; --with: the artifact notes handed to that session, not yet marked
  withdraw <qid> [--reason r] | questions [--all] [--id q] [--json]   questions print in Inbox order: the most valuable first
  ask … --stake 1-3 --urgency 1-3 [--settles <qid>… --settles-if "<answer>"]   rate every question: how much of what the fleet does next rides on the answer, how soon waiting costs, and the open questions one answer would settle (stake 3, same goal or feature)
  rate <qid> [--stake 1-3] [--urgency 1-3] [--settles <qid>… | --settles none] [--unsettles <qid>…] [--settles-if "<answer>"]   supervisor: rate an open question again; --settles adds to what it settles
  next [--json]   the owner's next best step: the top of the Inbox, and why it is there
  decide --class c [--scope s] [--approved qid|kid] [--options a b] [--rationale r] [--confidence 0-1] [--refs ids] [--irreversible] -- "<what>"   a judgment call and the trust it rests on; prints d-…
  act --decision d-… -- "<what>"   carry out a decision (merge, ticket, withdraw, goal hold, worker, planner, fleet and link take --decision too)
  act --class c [--scope s] [--approved qid|kid] [--refs ids] [--irreversible] [--repo <link>] -- "<what>"   an act that is its own decision; --repo names the repo a release, staging or production act was in
  decisions [--who owner|supervisor] [--class c] [--corrected] [--tail n] [--json]   every call, who made it and under what
  correct <decision-or-act-id> --reason r [--severity n]   (owner; --retro for the supervisor) | correct <id> --from-turn <u-id> --said "<whole clauses>" [--at <n>] | correct <id> --from-chat --said "<owner's words>"   (supervisor, the owner's correction) | repair <id> --how undo|fix-ticket|none
  correct <goal-impact d-id> --reason r --impact 1-4   (owner) give the goal's impact yourself; it stands until you give another
  trust [--json]                  the ladder: rung, ceiling, agreement, corrections per class`;
HELP = `devteam <command>   (positionals before flags; flags take the words after them)

${[HELP_SETUP, HELP_HOLDS, HELP_GRAPH, HELP_CHECKS, HELP_SESSIONS, HELP_DECIDE, HELP_OBSERVE, HELP_GOALS, HELP_RECURRING, HELP_LOG, HELP_DASHBOARD].join('\n\n')}
`;

COMMANDS_DASHBOARD = {
  dashboard: cmdDashboard, 'dashboard-data': cmdDashboardData, notes: cmdNotes, hub: cmdHub, 'box-pins': cmdBoxPins, 'browser-guard': cmdBrowserGuard, browser: cmdBrowser,
};
COMMANDS = {
  ...COMMANDS_SETUP, ...COMMANDS_GRAPH, ...COMMANDS_CHECKS, ...COMMANDS_SESSIONS, ...COMMANDS_DECIDE, ...COMMANDS_OBSERVE, ...COMMANDS_GOALS, ...COMMANDS_LOG, ...COMMANDS_HOLDS, ...COMMANDS_DASHBOARD, ...COMMANDS_RECURRING,
};
}
