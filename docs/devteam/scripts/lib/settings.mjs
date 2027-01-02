/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AUTO_START_MODES } from './hub/operator.mjs';
import { LINK_KINDS } from './links.mjs';
import { RESPONDER_GIT } from './responder.mjs';
import { RESPONDER_GROUP_RUN } from './responder.mjs';
import { SETTINGS_DEFAULTS } from './settings-defaults.mjs';
import { SETTINGS_KEYS } from './state.mjs';
import { UNSAFE_TEXT } from './links.mjs';
import { command } from './state.mjs';
import { commonDir } from './state.mjs';
import { die } from './base.mjs';
import { flags } from './state.mjs';
import { fold } from './log.mjs';
import { git } from './base.mjs';
import { gitBatch } from './base.mjs';
import { gitRun } from './reviews.mjs';
import { gitTooOld } from './reviews.mjs';
import { gitVersion } from './reviews.mjs';
import { isObj } from './canvas-command.mjs';
import { kitAt } from './recover.mjs';
import { kitRel } from './state.mjs';
import { linkChangedOnMain } from './check-ticket.mjs';
import { logGet } from './log-sync.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { out } from './base.mjs';
import { ownEntry } from './canvas-command.mjs';
import { positional } from './state.mjs';
import { projectDir } from './state.mjs';
import { projectInRepo } from './state.mjs';
import { projectRel } from './state.mjs';
import { questionView } from './log-sync.mjs';
import { questions } from './log-sync.mjs';
import { readText } from './base.mjs';
import { recurringRegistry } from './state.mjs';
import { releaseProblem } from './world-model.mjs';
import { responderGit } from './responder.mjs';
import { salienceSettingsProblems } from './sensors.mjs';
import { scrubText } from './probes.mjs';
import { spawnSync } from 'node:child_process';
import { warn } from './base.mjs';
import { workerCompactWindowProblem } from './hub/operator.mjs';
/* imports end */
// Settings that are the owner's to change (constitution.md, owner_only): a PR of any kind that
// changes one merges only with --approved naming an answered question of that class. Gate
// commands and what every gate checkout is seeded with decide what "passes"; the agent command
// and deny rules decide what workers may do; upstream_repo is what a standing sync approval trusts,
// upstream_sync whether syncs need the owner at all;
// release is how a tag reaches production; project names every public link and the gateway's binding.
export const OWNER_SETTINGS = {
  gates: 'gate-change', worktree_setup: 'gate-change', worktree_files: 'gate-change', generated_regions: 'gate-change', generated_files: 'gate-change',
  autonomy_ceilings: 'governance-edit', agent_command: 'governance-edit', responder_command: 'governance-edit', agent_trust_command: 'governance-edit', resume_command: 'governance-edit', worker_denied_commands: 'governance-edit',
  forge: 'governance-edit', main_branch: 'governance-edit', merge_method: 'governance-edit', merge_admin: 'governance-edit', upstream_repo: 'governance-edit', upstream_sync: 'governance-edit', package_name: 'governance-edit', package_source: 'governance-edit',
  release: 'governance-edit', worker_compact_window: 'governance-edit', secret_commands: 'governance-edit', incident_slots: 'governance-edit', remediations: 'governance-edit', ignored_checks: 'gate-change', usage_sources: 'governance-edit', usage_command: 'governance-edit', model_prices: 'governance-edit', project: 'governance-edit',
};
// The supervisor's own settings the owner may ask for from the dashboard (an owner-setting act the
// supervisor lands with settings set in its settings chore). Like OWNER_SETTINGS they apply as main
// has them, so the fleet, the Settings row and the finding all read one value. Never an owner key.
export const OWNER_ASKABLE = ['max_active_tickets', 'max_active_per_component'];
// An askable value: a whole number from 1 to 20, or null (no limit; "none" in argv).
export const askableValue = (v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 20);
export function askableProblem(key, value) {
  if (Object.hasOwn(OWNER_SETTINGS, key)) return `${key} is the owner's own setting: it changes through a PR with the owner's answer`;
  if (key === 'links') return 'links change through link set and link land';
  if (!OWNER_ASKABLE.includes(key)) return `${key} is not a setting the owner asks for here; only ${OWNER_ASKABLE.join(', ')}`;
  if (!askableValue(value)) return `${key} is a whole number from 1 to 20, or none (no limit)`;
  return null;
}
// An askable value as argv writes it: "none" is null, 1..20 the number, anything else undefined.
export const parseAskable = (arg) => (arg === 'none' ? null : /^(?:[1-9]|1\d|20)$/.test(arg ?? '') ? Number(arg) : undefined);
// The classes whose owner answer approves a chore that changes real kit files (isKitFile).
export const KIT_CLASSES = ['governance-edit', 'process-edit', 'gate-change'];
// Act classes the kit itself defines, constitutional (the supervisor carries them out and reports),
// kept out of governance/constitution.md so adding one needs no governance edit (IT-1:
// merge-session, the supervisor's merge of a thread session's PR behind the wall; kit-1691:
// clear-wait, observe-metrics releasing a supervisor's hold whose every cause is done;
// merge-hold, the supervisor holding a repo's merges on purpose: merge hold|release;
// refile-ticket, the supervisor moving a ticket to another feature: ticket refile).
export const KIT_ACT_CLASSES = Object.freeze(['merge-session', 'clear-wait', 'merge-hold', 'refile-ticket']);
// The longest a merge hold lasts from its act (merge hold), checked on write, on the line and on read.
export const MERGE_HOLD_CAP_MS = 48 * 3600000;
// Every setting the kit reads, for the Settings page (dashboardData's settings_all): the defaults'
// keys, the owner's, and the few read with neither (sensor_scrub: scrubExtra's patterns, checked by
// merge). A key added to either map shows up with no other edit.
export const SETTINGS_READ_ONLY_HERE = ['sensor_scrub'];
// Each setting in words: [group, name, description, show], in the page's order. show is what of the
// value the page gets, never a credential by construction: 'value' (a narrow shape, SETTING_SHAPES,
// with no string the scrubber would change), 'names' (an object's own keys), 'count' (how many
// entries) or 'hidden' (nothing: a free-text command or a locator can carry a token anywhere).
// A key with no words here reads as unnamed and hidden.
export const SETTINGS_WORDS = Object.freeze({
  max_active_tickets: ['Fleet and capacity', 'Workers at once, in all', 'the most tickets with a worker running at the same time', 'value'],
  max_active_per_component: ['Fleet and capacity', 'Workers at once, per component', 'the most workers at the same time within one component', 'value'],
  max_active_planners: ['Fleet and capacity', 'Planners at once', 'the most planners running together; none means no cap', 'value'],
  machine_memory_ceiling: ['Fleet and capacity', 'Memory ceiling', "share of the machine's memory at or above which a new worker or planner waits", 'value'],
  auto_start_max_load: ['Fleet and capacity', 'Load ceiling for starting by itself', "5-minute load average at or above which the kit starts nothing by itself and room doesn't count as freed; none is 1.5 a CPU", 'value'],
  auto_start_ready: ['Fleet and capacity', 'Start ready work by itself', 'off; when-freed: the kit starts a ticket that waited for room once there is room; always: any ticket ready a few minutes with room', 'value'],
  browser_idle_minutes: ['Fleet and capacity', 'Browser idle stop', "minutes without a browser command before the supervisor's browser stops", 'value'],
  suspend_idle_minutes: ['Fleet and capacity', 'Suspend idle sessions', 'minutes a waiting worker or planner sits at its prompt before its agent is ended to free memory (a message resumes it); none means never', 'value'],
  tick_minutes: ['Fleet and capacity', 'Supervisor tick', 'how often the supervisor looks over everything when nothing wakes it', 'value'],
  stale_after_minutes: ['Fleet and capacity', 'Silent session after', 'minutes without a sign of life before a worker counts as stuck', 'value'],
  selfcheck_timeout_minutes: ['Fleet and capacity', 'Self-check time limit', "minutes a worker's selfcheck may run before it is stopped and fails, saying so", 'value'],
  background_work_max_hours: ['Fleet and capacity', 'Background work counts as working for', 'hours a silent session whose own background run is using CPU still reads as working; 0 means never', 'value'],
  tmux_session: ['Fleet and capacity', 'Terminal session name', 'the tmux session the windows live in; none means one named after the project', 'value'],
  dashboard_port: ['Fleet and capacity', 'Dashboard port', "where this dashboard listens; none means a free port in the hub's range", 'value'],
  agent_command: ['Agents and sessions', 'Agent command', 'what starts each worker, planner and the supervisor', 'hidden'],
  responder: ['Agents and sessions', 'Thread responder', 'a quick session that answers your thread messages at once; off sends them all to the supervisor', 'value'],
  owner_sessions: ['Agents and sessions', 'A session per thread', "each owner thread gets an agent session of its own, which replies there and works in its own worktree; off routes owner threads as before", 'value'],
  session_idle_minutes: ['Agents and sessions', 'Thread session sleeps after', "minutes a thread's session sits idle before it sleeps (the owner's next turn wakes it)", 'value'],
  session_max_live: ['Agents and sessions', 'Live thread sessions', "thread sessions live at once in this project, each taking a worker slot (one more while every live one is mid-task)", 'value'],
  session_threads: ['Agents and sessions', 'Threads to sessions', "a thread about a live worker's or planner's work goes straight to it; off sends those to the responder", 'value'],
  responder_command: ['Agents and sessions', 'Responder command', 'what starts the thread responder; unset: the agent command in fast mode (dearer; set it to the agent command for standard speed)', 'hidden'],
  resume_command: ['Agents and sessions', 'Resume command', 'what brings a stopped session back on its own conversation', 'hidden'],
  agent_trust_command: ['Agents and sessions', 'Folder-trust answer', 'a command run before each agent starts so it trusts its worktree; empty runs nothing', 'hidden'],
  worker_denied_commands: ['Agents and sessions', 'Commands workers may not run', 'patterns refused in every worker and planner', 'value'],
  worktree_setup: ['Agents and sessions', 'Worktree setup', "a command run in each new worktree after its files are copied", 'hidden'],
  worktree_copy: ['Agents and sessions', 'Installed folders copied into new worktrees', 'folders copied from the main checkout into a new session or chore worktree whose lockfile matches', 'count'],
  worktree_setup_always: ['Agents and sessions', 'Always run worktree setup', 'run worktree_setup on every session start, even when nothing it installs from changed', 'value'],
  worktree_files: ['Agents and sessions', 'Files copied into worktrees', 'untracked files each worktree needs, copied from the main checkout', 'value'],
  usage_command: ['Agents and sessions', 'Usage command', "a command that reports spend for a harness the kit can't read", 'hidden'],
  usage_sources: ['Agents and sessions', 'Usage sources', "which agents' own logs spend is read from", 'value'],
  model_prices: ['Agents and sessions', 'Model prices', 'prices for models the kit has none for, or overrides', 'names'],
  worker_compact_window: ['Agents and sessions', 'Worker compact window', "tokens a worker's context may reach before its agent compacts it, for every worker or a share of them; none leaves the agent's own", 'value'],
  model_tiers: ['Agents and sessions', 'Models for fast and strong tasks', "the model a plan task marked fast, or strong, runs on", 'value'],
  gates: ['Merging and checks', 'Checks before merge', "the commands that must pass at a ticket's head before it merges", 'names'],
  ignored_checks: ['Merging and checks', 'Ignored forge checks', "forge checks merge doesn't wait for", 'value'],
  generated_regions: ['Merging and checks', 'Generated regions', 'regions a tool writes (a module\'s imports): never a D4 overlap or an unnamed change; merge runs each one\'s check on the merge result', 'count'],
  generated_files: ['Merging and checks', 'Files a tool writes', 'claiming their folder doesn\'t cover them or make tickets wait; only a ticket that names one exactly, and was checked for it, may change it', 'count'],
  split_files: ['Merging and checks', 'Shared big files', 'files many tickets change: validate warns when a whole-file claim on one orders two tickets (any file may be named by part)', 'value'],
  slow_gate_minutes: ['Merging and checks', 'Slow check after', "minutes a check may take before it's flagged slow", 'value'],
  review_build_nice: ['Merging and checks', 'Check priority', 'niceness added to every check the kit runs and to its background work, 0 to 19; 0 runs them at normal priority', 'value'],
  review_build_ionice: ['Merging and checks', 'Check disk priority', 'the disk priority checks and background work run at: low, idle (only an otherwise idle disk), or off', 'value'],
  review_build_jobs: ['Merging and checks', 'Processes per check', "processes a node --test check may start (no other runner is told); none works it out from cores and load, 0 passes nothing", 'value'],
  main_branch: ['Merging and checks', 'Main branch', 'the branch work merges into', 'value'],
  merge_method: ['Merging and checks', 'Merge method', 'how PRs land: a merge commit, squash or rebase', 'value'],
  merge_admin: ['Merging and checks', 'Merge past branch protection', "whether merge uses admin rights where the forge requires a review the author can't give", 'value'],
  forge: ['Merging and checks', 'Forge', 'where PRs live: GitHub, or plain git', 'value'],
  autonomy_ceilings: ['Merging and checks', 'Autonomy ceilings', "the highest level the supervisor may reach for a kind of decision, below the kit's", 'value'],
  hold_review_days: ['Merging and checks', 'Parked goal review', 'days a goal stays parked before the owner is asked about it again', 'value'],
  question_default_after_hours: ['Questions and findings', 'A default applies after', 'hours before a question with a default takes it', 'value'],
  owner_absence_days: ['Questions and findings', 'Alert on a waiting question after', 'days a question with no default may hold up work before the hub alerts you', 'value'],
  finding_ack_hours: ['Questions and findings', 'A finding set aside for', 'hours a set-aside finding stays quiet, unless its subject changes; a merge on a main stays set aside for good', 'value'],
  ack_budget: ['Questions and findings', 'Set-asides before the owner', "times a finding may be set aside before it is high again and only the owner may set it aside; 0: only the owner ever may", 'value'],
  next_move_owed_minutes: ['Questions and findings', 'A move owed after', "minutes a next move the supervisor holds may wait before it is owed", 'value'],
  next_move_stall_hours: ['Questions and findings', 'A move stalled after', 'hours any next move may stay the same before it is stalled, whoever holds it', 'value'],
  chore_max_lines: ['Questions and findings', 'A chore outgrown past', 'changed lines under the project folder (mocks and the log left out) a chore may carry before it should be a ticket', 'value'],
  chore_idle_days: ['Questions and findings', 'Ask about an idle chore after', 'days with no progress before you are asked to land, keep or drop a chore (1 to 30); doubled after each Keep it', 'value'],
  chore_idle_open: ['Questions and findings', 'Idle chore questions at once', 'the most questions about idle chores open in your Inbox at one time; 0 asks none', 'value'],
  answer_carry_since: ['Questions and findings', 'Answers carried out from', "the day (YYYY-MM-DD, the kit's own or earlier) from which your answer that approves something stays the supervisor's move until carried out", 'value'],
  untracked_after_hours: ['Questions and findings', 'Work no record covers after', 'hours anything in the repo (a branch, worktree, PR, thread or question) may go without a record before it is a finding', 'value'],
  reply_slow_seconds: ['Questions and findings', 'A reply slow after', "seconds to the responder's (or a session's) first reply to your turn before it counts as slow", 'value'],
  supervisor_reply_slow_seconds: ['Questions and findings', "The supervisor's reply slow after", 'seconds to the supervisor\'s first reply to your turn (every turn, with the responder off) before it counts as slow', 'value'],
  reply_slow_turns: ['Questions and findings', 'Slow replies allowed', 'slow first replies of the last 50 before replies are flagged slow', 'value'],
  handoff_slow_minutes: ['Questions and findings', 'A hand-off slow after', "minutes the supervisor may take, at the median, to pick up the responder's hand-off", 'value'],
  standing_high_hours: ['Questions and findings', 'A standing finding wakes again after', 'hours before a high finding still open wakes the supervisor again', 'value'],
  owed_message_minutes: ['Questions and findings', 'An open message wakes again after', 'minutes before a message or handoff to the supervisor still unanswered wakes it again', 'value'],
  upstream_repo: ['Upstream and releases', 'Kit source', 'where new devteam releases come from', 'hidden'],
  upstream_base: ['Upstream and releases', 'Kit release in use', 'the devteam release this project runs', 'value'],
  upstream_sync: ['Upstream and releases', 'Kit updates', 'adopt each release on its own, or ask you first', 'value'],
  upstream_check_hours: ['Upstream and releases', 'Check for kit releases every', 'hours between checks for a new devteam release', 'value'],
  package_name: ['Upstream and releases', 'Kit package', 'the package devteam releases are published as and installed from', 'value'],
  package_source: ['Upstream and releases', 'Kit package source', 'where kit releases are installed from: always GitHub\'s release files; any other value here, npm too, is read as github', 'value'],
  release: ['Upstream and releases', 'How a release reaches production', 'a tag, a production branch, or every merge to main', 'value'],
  sensors: ['Production', 'Sensors', 'the production signals the supervisor reads', 'names'],
  production_sensors: ['Production', 'Production sensors', 'sensors the supervisor marked as watching production, each pinned to the check it runs', 'names'],
  sensor_defaults: ['Production', 'Sensor defaults', 'settings every sensor starts from', 'names'],
  sensor_scrub: ['Production', 'Sensor scrub patterns', 'extra patterns scrubbed from what sensors bring back', 'count'],
  remediations: ['Production', 'Remediations', 'the reviewed scripts that may restart, scale or roll back production', 'names'],
  incident_slots: ['Production', 'Incident fixes past the cap', 'fix tickets that may run beyond the worker cap, so an incident never waits', 'value'],
  secret_commands: ['Production', 'Commands a secret may be sent to', "command prefixes a secret's sink may run, as you", 'count'],
  salience: ['Attention', 'Signal weights and bars', "source weights, the bars to explain and to act, and the limits on acts and wakes; the supervisor tunes them in the kit's ranges", 'value'],
  telemetry_kinds: ['Attention', 'Kinds kept out of attention', 'observation kinds the supervisor counts as housekeeping rather than signals', 'count'],
  retro_every_days: ['Rhythm', 'Retro every', 'days between retrospectives', 'value'],
  research_every_days: ['Rhythm', 'Research every', 'days between research spikes on new tools and practice', 'value'],
  agent_unattended_minutes: ['Rhythm', 'An unattended agent is reported after', 'minutes a claude agent in no pane may run before the daily prune reports it to you (unset: 120)', 'value'],
  prune_off_box: ['Rhythm', 'Prune off a box', 'whether the daily prune acts on a laptop too, once every project on it says so (unset: it only reports there)', 'value'],
  project: ['Project and links', 'Project name', "this project's name on the hub and in its public links", 'value'],
  components: ['Project and links', 'Components', 'the parts of the work, each with its own lines of files', 'names'],
  links: ['Project and links', 'Linked repos and resources', 'the repos and resources this project works in or reads', 'names'],
});
// The shape each 'value' setting may have to be shown; null wherever its default is null.
export const settingNum = (v) => v === null || Number.isFinite(v);
export const settingName = (v) => v === null || (typeof v === 'string' && /^[A-Za-z0-9._/-]{1,100}$/.test(v));
export const settingLines = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string' && s.length <= 100 && !UNSAFE_TEXT.test(s));
export const SETTING_SHAPES = Object.freeze({
  ...Object.fromEntries(['max_active_tickets', 'max_active_per_component', 'max_active_planners', 'machine_memory_ceiling', 'auto_start_max_load', 'browser_idle_minutes', 'suspend_idle_minutes', 'tick_minutes', 'stale_after_minutes', 'dashboard_port', 'slow_gate_minutes', 'hold_review_days', 'question_default_after_hours', 'owner_absence_days', 'finding_ack_hours', 'ack_budget', 'next_move_owed_minutes', 'next_move_stall_hours', 'chore_max_lines', 'chore_idle_days', 'chore_idle_open', 'untracked_after_hours', 'reply_slow_seconds', 'supervisor_reply_slow_seconds', 'reply_slow_turns', 'handoff_slow_minutes', 'standing_high_hours', 'owed_message_minutes', 'upstream_check_hours', 'incident_slots', 'retro_every_days', 'research_every_days'].map((k) => [k, settingNum])),
  agent_unattended_minutes: (v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 10080),
  prune_off_box: (v) => v === null || typeof v === 'boolean',
  background_work_max_hours: (v) => Number.isFinite(v) && v >= 0,
  answer_carry_since: (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v),
  review_build_ionice: (v) => ['low', 'idle', 'off'].includes(v),
  review_build_nice: (v) => Number.isInteger(v) && v >= 0 && v <= 19,
  review_build_jobs: (v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 256),
  merge_admin: (v) => typeof v === 'boolean',
  responder: (v) => typeof v === 'boolean',
  session_threads: (v) => typeof v === 'boolean',
  owner_sessions: (v) => typeof v === 'boolean',
  session_idle_minutes: (v) => Number.isInteger(v) && v >= 1 && v <= 1440,
  selfcheck_timeout_minutes: (v) => Number.isInteger(v) && v >= 1 && v <= 120,
  session_max_live: (v) => Number.isInteger(v) && v >= 1 && v <= 10,
  worktree_setup_always: (v) => typeof v === 'boolean',
  forge: (v) => ['github', 'git'].includes(v),
  merge_method: (v) => ['merge', 'squash', 'rebase'].includes(v),
  upstream_sync: (v) => ['adopt', 'ask'].includes(v),
  auto_start_ready: (v) => AUTO_START_MODES.includes(v),
  release: (v) => v !== undefined && releaseProblem(v) === null,
  // a scoped npm name, by a stricter rule than npm's own: @scope/name, each part lower-case letters,
  // digits, - . _ and starting with a letter, digit or -; at most 214 characters in all
  package_name: (v) => typeof v === 'string' && v.length <= 214 && /^@[a-z0-9-][a-z0-9._-]*\/[a-z0-9-][a-z0-9._-]*$/.test(v),
  package_source: (v) => v === 'github' || v === 'npm',
  upstream_base: (v) => v === null || (typeof v === 'string' && /^v\d+\.\d+\.\d+$/.test(v)),
  main_branch: settingName, tmux_session: settingName, project: settingName,
  usage_sources: settingLines, ignored_checks: settingLines, split_files: settingLines, worktree_files: settingLines, worker_denied_commands: settingLines,
  autonomy_ceilings: (v) => isObj(v) && Object.entries(v).every(([k, n]) => /^[a-z0-9-]{1,60}$/.test(k) && [1, 2, 3].includes(n)),
  worker_compact_window: (v) => workerCompactWindowProblem(v) === null,
  // salience-settings@1: known keys and numbers only, shown in or out of the kit's ranges (validate
  // reports a value out of them)
  salience: (v) => isObj(v) && salienceSettingsProblems({ salience: v }, { ranges: false }).length === 0,
  // { fast, strong }: each a model name as the harness takes it (letters, digits, . _ : / -)
  model_tiers: (v) => isObj(v) && Object.keys(v).every((k) => ['fast', 'strong'].includes(k)) && Object.values(v).every((n) => typeof n === 'string' && /^[A-Za-z0-9._:\/-]{1,80}$/.test(n)),
});
// The hidden settings whose kit default is the kit's own constant, so the page may show it.
export const COMMAND_SETTINGS = ['agent_command', 'resume_command', 'agent_trust_command', 'usage_command', 'worktree_setup'];
export const WITHHELD = Symbol('withheld');
// a string the page may show as it is: printable, and nothing the scrubber would change
export const plainSettingText = (s) => !UNSAFE_TEXT.test(s) && scrubText(s) === s;
// every string in a value, an object's keys included
export const settingStrings = (v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(settingStrings) : isObj(v) ? Object.entries(v).flatMap(([k, x]) => [k, ...settingStrings(x)]) : []);
// What of a setting's value the page gets, by its show kind; WITHHELD for a value off its shape.
export function shownAs(key, kind, v) {
  if (kind === 'value') return SETTING_SHAPES[key]?.(v) && settingStrings(v).every(plainSettingText) ? v : WITHHELD;
  if (kind === 'names') return isObj(v) ? Object.keys(v).map((k) => (plainSettingText(k) ? k : '[withheld]')) : [];
  if (kind === 'count') return Array.isArray(v) ? v.length : isObj(v) ? Object.keys(v).length : 0;
  return null;
}
// Every setting, in words, as main has it (the working tree's own, in local, where it differs):
// settingsAt's block from main, else loadSettings() with source 'working tree'. Never throws on a
// value of the wrong type: it is withheld.
export function settingsAll() {
  const ref = mainRef();
  const m = ref ? settingsAt(ref, { orNull: true }) : null;
  // a settings file's own block, as written (settingsAt's regex): {} with none, null when it doesn't parse
  const own = (text) => {
    const b = text?.match(/```json devteam\s*\n([\s\S]*?)\n```/)?.[1];
    if (b == null) return {};
    try { const o = JSON.parse(b); return isObj(o) ? o : {}; } catch { return null; }
  };
  const working = own(readText(path.join(projectDir, 'settings.md')));
  const raw = (m ? own(git(['show', `${ref}:${projectRel}/settings.md`])) : working) ?? {};
  const now = m ?? loadSettings();
  const local = m && working ? { ...SETTINGS_DEFAULTS, ...working } : null;
  // shown values compared; two withheld ones are the same only when what is under them is
  const same = (w, raw) => (w === WITHHELD ? `withheld ${canonical(raw)}` : canonical(w));
  const words = Object.keys(SETTINGS_WORDS);
  const at = (k) => (words.includes(k) ? words.indexOf(k) : Infinity);
  return [...SETTINGS_KEYS].sort((a, b) => at(a) - at(b)).map((key) => {
    const named = SETTINGS_WORDS[key];
    const [group, name, description, kind] = named ?? ['Other', `Unnamed setting (${key})`, '', 'hidden'];
    const e = { key, group, name, description, shown: kind };
    const v = shownAs(key, kind, now[key]);
    Object.assign(e, v === WITHHELD ? { value: null, withheld: true } : { value: v });
    if (local) {
      const l = shownAs(key, kind, local[key]);
      if (same(l, local[key]) !== same(v, now[key])) Object.assign(e, l === WITHHELD ? { local: null, local_withheld: true } : { local: l });
    }
    e.set = Object.hasOwn(raw, key);
    if (!named) e.default = null;
    else if (kind === 'hidden') e.default = COMMAND_SETTINGS.includes(key) ? SETTINGS_DEFAULTS[key] : null;
    else { const d = shownAs(key, kind, SETTINGS_DEFAULTS[key] ?? (kind === 'value' ? null : {})); e.default = d === WITHHELD ? null : d; }
    e.owner_only = OWNER_SETTINGS[key] ?? null;
    if (!m) e.source = 'working tree';
    return e;
  });
}
export const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}` : JSON.stringify(v));
export function settingsAt(ref, { orNull = false } = {}) {
  const text = git(['show', `${ref}:${projectRel}/settings.md`]);
  const m = text?.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  if (!m) return orNull ? null : { ...SETTINGS_DEFAULTS };
  try { return { ...SETTINGS_DEFAULTS, ...JSON.parse(m[1]) }; } catch { return null; }
}
// settingsAt for a reader that must not go on with the defaults when git failed: null then too, as for a
// block that isn't JSON (kit-1976: the kit's package is never fetched from a repository main doesn't
// name). A commit git says has no settings.md, and a project folder outside the repo, which no commit
// holds, are the defaults.
export function settingsRead(ref) {
  const file = `${projectRel}/settings.md`;
  const text = git(['show', `${ref}:${file}`]);
  if (text === null) return projectInRepo && git(['ls-tree', '--full-tree', '--name-only', ref, '--', file]) !== '' ? null : { ...SETTINGS_DEFAULTS };
  const block = text.match(/```json devteam\s*\n([\s\S]*?)\n```/)?.[1];
  try { return { ...SETTINGS_DEFAULTS, ...(block === undefined ? {} : JSON.parse(block)) }; } catch { return null; }
}
// The classed settings a commit changes against a base: [{ key, cls }], or null if unreadable.
// Whole keys as before, then the links registry entry by entry: an owner's class needs an
// owner answer, a registry-edit the supervisor's act (merge checks both).
export function ownerSettingsChanged(base, head, { sync = null } = {}) {
  // Every git read here goes through look. A call that fails is never "nothing there" or "nothing
  // changed": it is kept in failed, and the owner is asked (kit-1751). no is an exit status that
  // means none, as git grep's 1 does.
  const failed = new Set();
  const look = (args, no = 0) => { const r = gitRun(args); if (r.status !== 0 && r.status !== no) failed.add(args[0]); return r.status === 0 ? r.out : null; };
  // a file's text at a commit, or null when the commit doesn't hold it
  const fileAt = (ref, f) => (look(['ls-tree', '--full-tree', '--name-only', ref, '--', f]) ? look(['show', `${ref}:${f}`]) : null);
  const blocks = new Map([base, head].map((ref) => [ref, fileAt(ref, `${projectRel}/settings.md`)?.match(/```json devteam\s*\n([\s\S]*?)\n```/)?.[1] ?? '{}']));
  const set = (ref) => { try { return { ...SETTINGS_DEFAULTS, ...JSON.parse(blocks.get(ref)) }; } catch { return null; } };
  let a = set(base), b = set(head);
  if (!a || !b) return null;
  // Each side is what that side's kit runs (kit-978): settings.md over the defaults of the kit's
  // scripts at that commit. Where a commit changes a file there (a kit sync), an owner key
  // settings.md leaves unset changes when its default does, and is the owner's to answer as an edit
  // is; so is a key the head's kit makes the owner's. SETTINGS_DEFAULTS and OWNER_SETTINGS are read
  // from whichever script under <kit>/scripts/ declares them (`const`, or `export const` in a module),
  // as data, never run (read, below); a kit where either doesn't read so needs the owner's
  // governance-edit answer. A commit that changes no file there compares as it always has, and so
  // does one where either side has no kit scripts at all.
  // A side that pins layout 2 runs the release it pins, whatever code is copied beside its launcher: its
  // kit is that release's tag, fetched from the base's upstream_repo (kit-1751), and there the pin's
  // change is the kit's change. That holds only while its devteam.mjs is a regular file with the tag's own
  // bytes. A base with any other regular file runs that, so it is read at its own commit, unless the file is
  // marked as a launcher: another release's runs the pin too, so the base doesn't read. A head is what the PR
  // writes, so nothing in it can say otherwise: any other devteam.mjs (the launcher's marker line or not), a
  // second one whose name differs only in case, a changed copy of the kit beside it that isn't the release's
  // (kitAt), or leaving the base's layout-2 pin doesn't read, and nor does a tag that can't be fetched. The owner
  // is asked.
  let owner = OWNER_SETTINGS;
  let drifted = () => null;
  let added = () => false;
  let dropped = [], gone = [];
  const unread = [];
  const scripts = kitRel.startsWith('..') ? null : `${kitRel ? `${kitRel}/` : ''}scripts`;
  // every path here is from the repo's top, wherever merge runs from (:(top), --full-tree, --full-name)
  const mjs = `:(top)${scripts}/*.mjs`;
  // any file in the folder, not mjs: git matches a name's case, and a disk may not (devteam.MJS)
  const touched = scripts && !!look(['diff', '--ignore-submodules=none', '--name-only', base, head, '--', `:(top)${scripts}`]);
  const hasKit = (ref) => !!look(['ls-tree', '-r', '--full-tree', '--name-only', ref, '--', `${scripts}/`]);
  // the version a side pins in layout 2 ('?' when it isn't X.Y.Z), else null
  const pinOf = (ref) => {
    if (kitRel !== 'docs/devteam') return null;
    try {
      const j = JSON.parse(fileAt(ref, `${kitRel}/package.json`));
      return j.devteam.layout === 2 ? Object.values(j.dependencies ?? {}).find((v) => /^\d+\.\d+\.\d+$/.test(v)) ?? '?' : null;
    } catch { return null; }
  };
  const pa = pinOf(base), pb = pinOf(head);
  // the commit a side's kit is read at: its own, or its pinned release's. null: it can't be read, and
  // unlike says why when the tag isn't the reason
  const unlike = new Map();
  const kitAt = (side, ref, pin) => {
    if (!pin) {
      if (side === 'base' || !pa) return ref;
      unlike.set(side, `${kitRel}/package.json at the head no longer pins a layout-2 release, as main's does`);
      return null;
    }
    const up = a.upstream_repo;
    const url = /^[\w.-]+\/[\w.-]+$/.test(up ?? '') ? `https://github.com/${up}.git` : up;
    if (typeof url !== 'string' || !url) return null;
    const tmp = `refs/devteam-pin/settings-${process.pid}-v${pin}`;
    try {
      const f = recurringRegistry.git(['fetch', '--quiet', '--no-tags', url, `+refs/tags/v${pin}:${tmp}`], { env: { GIT_TERMINAL_PROMPT: '0' } });
      if (!f.ok) return null;
      // the blob of devteam.mjs where it is a regular file
      const file = (at) => /^100(?:644|755) blob ([0-9a-f]+)\t/.exec(look(['ls-tree', '--full-tree', at, '--', `${scripts}/devteam.mjs`]) ?? '')?.[1] ?? null;
      const real = file(tmp);
      if (!real) return null;
      if (file(ref) !== real) {
        if (side === 'base' && file(ref) && !fileAt(ref, `${scripts}/devteam.mjs`)?.split('\n')[1]?.startsWith('// devteam-launcher: ')) return ref;
        unlike.set(side, `${scripts}/devteam.mjs at the ${side} isn't the launcher of its pinned release v${pin}`);
        return null;
      }
      // on a disk that ignores case, the other one may be the file that runs
      const fold = (f) => f.toUpperCase().toLowerCase(); // a long s folds to s only through upper case
      const twin = (look(['ls-tree', '-z', '--full-tree', '--name-only', ref, '--', `${scripts}/`]) ?? '').split('\0').find((f) => f !== `${scripts}/devteam.mjs` && fold(f) === fold(`${scripts}/devteam.mjs`));
      if (twin && side === 'head') { unlike.set(side, `${twin} at the head differs from the launcher's name only in case`); return null; }
      // The launcher still runs the copy of the kit beside it in places (bash-ok, DEVTEAM_OWN_KIT, package
      // install). Every file in scripts/ but the launcher counts as that copy, whatever its name or type, so
      // none that runs is missed. One the PR adds or changes is the release's own file, or the owner is asked;
      // one it leaves as main has it runs as before, so a sync may move the pin alone. A PR that takes some
      // away removes them all, or leaves the release's copy: any other mix asks too.
      const copy = (at) => new Map((look(['ls-tree', '-r', '-z', '--full-tree', at, '--', `${scripts}/`]) ?? '').split('\0').map((l) => [l.slice(l.indexOf('\t') + 1), l.split('\t')[0].replace(/^100755/, '100644')]).filter(([f]) => f && f !== `${scripts}/devteam.mjs`));
      if (side === 'head') {
        const was = copy(base), real = copy(tmp), now = copy(ref);
        const own = [...now].find(([f, e]) => e !== was.get(f) && e !== real.get(f))?.[0];
        if (own) { unlike.set(side, `${own} at the head isn't its pinned release v${pin}'s`); return null; }
        const cut = [...was.keys()].find((f) => !now.has(f));
        if (cut && now.size && !(now.size === real.size && [...now].every(([f, e]) => e === real.get(f)))) { unlike.set(side, `${cut} is gone at the head, and the rest of the kit's copy there isn't its pinned release v${pin}'s`); return null; }
      }
      return look(['rev-parse', '--verify', '--quiet', `${tmp}^{commit}`]);
    } finally { git(['update-ref', '-d', tmp]); }
  };
  const judged = (touched || pa !== pb) && (pa || hasKit(base)) && (pa || pb || hasKit(head));
  const ka = judged ? kitAt('base', base, pa) : null, kb = judged ? kitAt('head', head, pb) : null;
  // when both sides run the same release, no default moved
  if (judged && !(ka && ka === kb)) {
    // a block that isn't an object (null, a list) sets nothing, as settingsAt reads it
    const raw = (ref) => { const j = JSON.parse(blocks.get(ref)); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; };
    const ra = raw(base), rb = raw(head);
    const unreadAt = (key) => { if (!unread.some((u) => u.key === key)) unread.push({ key, cls: 'governance-edit' }); };
    const want = (ref, name, side) => { const r = ref && read(ref, name); if (r?.v && typeof r.v === 'object' && !Array.isArray(r.v)) return r.v; const pin = ref === base || ref === head ? null : side === 'base' ? pa : pb; unreadAt(`${unlike.get(side) ?? `${name} in ${scripts}/ does not read at the ${side}${pin ? `'s pinned release v${pin}` : ''} as literal data`}, so the owner's defaults can't be compared`); return null; };
    const da = want(ka, 'SETTINGS_DEFAULTS', 'base'), db = want(kb, 'SETTINGS_DEFAULTS', 'head'), ob = want(kb, 'OWNER_SETTINGS', 'head');
    // unreadable: settings.md's own changes are still compared, over the running kit's defaults
    if (!unread.length) {
      owner = { ...ob, ...OWNER_SETTINGS };
      a = { ...da, ...ra };
      b = { ...db, ...rb };
      const shown = (v) => { if (v === undefined) return 'none'; const s = canonical(v); return s.length > 120 ? `${s.slice(0, 119)}…` : s; };
      drifted = (k) => (!Object.hasOwn(ra, k) && !Object.hasOwn(rb, k) && canonical(da[k]) !== canonical(db[k]) ? `${k}'s default changes from ${shown(da[k])} to ${shown(db[k])}, and settings.md leaves it unset` : null);
      // An owner key the base's kit had (its OWNER_SETTINGS) that settings.md sets and the head's
      // OWNER_SETTINGS no longer has, or has in another class, whatever its default: a rename (a new
      // name, another case, `_` for `-`), a drop or a de-owning, so the owner's value can stop being
      // read or stop being the owner's. Each one settings.md still sets in what lands is the owner's,
      // in the class the base gave it; one it set only on main shows as that key's own change. A base
      // whose OWNER_SETTINGS doesn't read as data can't tell, and below lets nothing pass as new.
      const oa = read(ka, 'OWNER_SETTINGS')?.v;
      const baseOwner = oa && typeof oa === 'object' && !Array.isArray(oa) ? oa : null;
      const setOwner = baseOwner ? Object.keys(baseOwner).filter((k) => Object.hasOwn(ra, k) || Object.hasOwn(rb, k)) : [];
      dropped = setOwner.filter((k) => ob[k] !== baseOwner[k]);
      gone = dropped.filter((k) => Object.hasOwn(rb, k)).map((k) => ({ k, key: Object.hasOwn(ob, k) ? `settings.md sets ${k}, whose owner class this kit changes from ${baseOwner[k]} to ${ob[k]}` : `settings.md sets ${k}, which this kit no longer has as an owner setting`, cls: baseOwner[k] }));
      // A key new with the head's kit, in a verified kit sync only: sync is a function the caller
      // passes for a chore-devteam-sync-<tag> whose kit files it checks are the release's, byte for
      // byte (upstreamSyncApproval: under "adopt" or the owner's sync rule, never an --approved
      // answer alone, which a supervisor-written script edit can carry); it runs only when a key
      // would pass. Any other PR compares as before. The base's kit never names the key in its
      // scripts (no default, no owner class, no read), so there was nothing of the owner's to change;
      // the head's kit gives it a null default (unset: off, none), and settings.md leaves it unset or
      // writes in that null. A non-null default, any other value written in, a key settings.md had
      // or the base's kit already named (a moved default stays drifted, above) are the owner's, and
      // nothing passes as new in a landing that drops or re-classes an owner key settings.md sets
      // (above): the new key may be its new name. "Never names it": git grep finds no word k in any
      // base script, comments included (exit 1; any other exit, an unreadable ref or a failed git,
      // names it).
      const fresh = (k) => gitRun(['grep', '-q', '-w', '-F', '-e', k, ka, '--', mjs]).status === 1;
      const cheap = (k) => !Object.hasOwn(ra, k) && canonical(db[k]) === 'null' && (!Object.hasOwn(rb, k) || rb[k] === null);
      // The reads of the owner keys settings.md sets, kept (a heuristic, the last test before the
      // release check): a release that keeps such a key declared but reads it in fewer places, or
      // turns a read of it into a read of a new key (the same line with the name swapped), may have
      // moved the owner's value onto the new key, so nothing passes as new. A read is a property
      // (.k, ['k']) or a quoted 'k' in a script line under <kit>/scripts/, outside the three settings
      // declarations and outside comments. It can't see a read reached another way (a computed
      // name), or one rewritten beyond the name swap with another mention added: the release's own
      // review is the wall for those, as for any kit code.
      const esc = (k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const readOf = (k) => new RegExp(`\\.${esc(k)}(?![\\w$])|\\[\\s*['"\`]${esc(k)}['"\`]\\s*\\]|['"\`]${esc(k)}['"\`]`);
      const codeLines = (ref) => (look(['ls-tree', '-r', '--name-only', '--full-tree', ref, '--', `${scripts}/`]) ?? '').split('\n').filter((f) => f.endsWith('.mjs')).flatMap((f) => {
        let src = look(['show', `${ref}:${f}`]) ?? '';
        for (const name of ['SETTINGS_DEFAULTS', 'OWNER_SETTINGS', 'SETTINGS_WORDS']) {
          const m = new RegExp(`^(export )?const ${name} = `, 'm').exec(src);
          const e = m ? src.slice(m.index).search(/^}\)?;/m) : -1;
          if (e >= 0) src = src.slice(0, m.index) + src.slice(m.index + e);
        }
        return src.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).map((l) => l.replace(/\s\/\/ .*$/, '').trim());
      });
      let kept;
      const readsKept = () => (kept ??= (() => {
        if (!setOwner.length) return true;
        const cands = Object.keys(ob).filter((n) => cheap(n) && fresh(n));
        const A = codeLines(ka), B = codeLines(kb), all = new Set(B);
        return setOwner.every((k) => {
          const re = readOf(k), la = A.filter((l) => re.test(l)), lb = new Set(B.filter((l) => re.test(l)));
          if (B.filter((l) => re.test(l)).length < la.length) return false;
          const name = new RegExp(`(?<![\\w$-])${esc(k)}(?![\\w$-])`, 'g');
          return la.filter((l) => !lb.has(l)).every((l) => cands.every((n) => { const swapped = l.replace(name, n); return swapped === l || !all.has(swapped); }));
        });
      })());
      let verified;
      const syncOk = () => (verified ??= typeof sync === 'function' && sync() === true);
      // the cheap comparisons first, git grep after, the reads next, the release check last
      if (sync && baseOwner && !dropped.length) added = (k) => cheap(k) && fresh(k) && readsKept() && syncOk();
    }
  }
  // gates run in their order, one after another in one checkout, so their order is the owner's too:
  // compared as written (key order included), not canonically
  const differs = (k) => (k === 'gates' ? JSON.stringify(a[k]) !== JSON.stringify(b[k]) : canonical(a[k]) !== canonical(b[k])) && !added(k);
  const named = new Set(gone.map((c) => c.k));
  const changes = [...unread, ...gone.map(({ key, cls }) => ({ key, cls })), ...Object.entries(owner).filter(([k]) => !named.has(k) && differs(k)).map(([key, cls]) => ({ key: drifted(key) ?? key, cls })), ...linkOwnerChanges(a.links, b.links)];
  // read last: the comparisons above read too
  if (failed.size) changes.unshift({ key: `git ${[...failed].join(', ')} failed while reading the owner's settings, so what this changes can't be told; run it again`, cls: 'governance-edit' });
  return changes;
  // `const <name> = <value>` (or `export const`) at the start of a line, in exactly one .mjs
  // under <kit>/scripts/ at ref, once, read as data: strings ('…' or "…", simple escapes), numbers,
  // true, false, null, arrays and objects (comments and trailing commas allowed), and a bare name of
  // another such const, one level deep. { v } or null: anything else (a call, an operator, a spread,
  // a template string), a second declaration, or any line of a script, outside a // or * comment
  // line, that writes into it (`<name>.x =`, `[k] ??=` and the other assignments, `++`, `delete`,
  // Object.assign(<name>, …)) is unreadable. What this can't see is a default applied in code
  // (`s.x ?? 'y'`) rather than in the const, or a write through another name for it.
  function read(ref, name, depth = 0) {
    const decl = `^(export )?const ${name} = `;
    const files = (look(['grep', '-l', '--full-name', '-E', decl, ref, '--', mjs], 1) ?? '').split('\n').filter(Boolean);
    if (files.length !== 1) return null;
    const N = `(^|[^A-Za-z0-9_$.])${name}`, member = '(\\.[A-Za-z_$][A-Za-z0-9_$]*|\\[[^]]*\\])';
    const writes = [
      `${N}${member}[[:space:]]*(([-+*/%&|^]|\\*\\*|<<|>>>?|&&|\\|\\||\\?\\?)?=([^=]|$)|\\+\\+|--)`,
      `(\\+\\+|--|delete[[:space:]]+)${name}${member}`,
      `Object\\.(assign|defineProperty|defineProperties|setPrototypeOf)\\([[:space:]]*${name}([^A-Za-z0-9_$]|$)`,
    ].join('|');
    const hits = (look(['grep', '-h', '-E', writes, ref, '--', mjs], 1) ?? '').split('\n').filter((l) => l && !/^\s*(\/\/|\/?\*)/.test(l));
    if (hits.length) return null;
    const src = look(['show', files[0]]);
    const at = [...(src ?? '').matchAll(new RegExp(decl, 'gm'))];
    if (at.length !== 1) return null;
    let i = at[0].index + at[0][0].length;
    const fail = () => { throw new Error('unreadable'); };
    const ws = () => { for (;;) { if (/\s/.test(src[i] ?? '')) i++; else if (src.startsWith('//', i)) { const e = src.indexOf('\n', i); i = e < 0 ? src.length : e; } else if (src.startsWith('/*', i)) { const e = src.indexOf('*/', i + 2); if (e < 0) fail(); i = e + 2; } else return; } };
    const ESC = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"', '/': '/' };
    const str = () => { const q = src[i++]; let s = ''; for (;;) { const c = src[i++]; if (c === undefined || c === '\n') fail(); if (c === q) return s; if (c !== '\\') { s += c; continue; } const e = src[i++]; if (e === 'u' && /^[0-9a-fA-F]{4}$/.test(src.slice(i, i + 4))) { s += String.fromCharCode(parseInt(src.slice(i, i + 4), 16)); i += 4; } else if (Object.hasOwn(ESC, e)) s += ESC[e]; else fail(); } };
    const word = () => { const m = /^[A-Za-z_$][\w$]*/.exec(src.slice(i, i + 200)); if (!m) fail(); i += m[0].length; return m[0]; };
    const value = () => {
      ws();
      const c = src[i];
      if (c === '{' || c === '[') {
        i++;
        const obj = c === '{', out = obj ? {} : [];
        for (;;) {
          ws();
          if (src[i] === (obj ? '}' : ']')) { i++; return out; }
          if (obj) {
            const k = src[i] === "'" || src[i] === '"' ? str() : word();
            ws();
            if (src[i++] !== ':') fail();
            // defined, not assigned: a key "__proto__" is a key like any other
            Object.defineProperty(out, k, { value: value(), enumerable: true, writable: true, configurable: true });
          } else out.push(value());
          ws();
          if (src[i] === ',') i++;
          else if (src[i] !== (obj ? '}' : ']')) fail();
        }
      }
      if (c === "'" || c === '"') return str();
      const n = /^-?(?:\d+(?:\.\d+)?)(?:[eE][+-]?\d+)?(?![\w$.])/.exec(src.slice(i, i + 40));
      if (n) { i += n[0].length; return Number(n[0]); }
      const w = word();
      if (w === 'true' || w === 'false') return w === 'true';
      if (w === 'null') return null;
      const r = depth < 1 ? read(ref, w, depth + 1) : null;
      if (!r) fail();
      return r.v;
    };
    try {
      const v = value();
      ws();
      if (src[i] !== ';' && src[i] !== undefined) fail();
      return { v };
    } catch { return null; }
  }
}
// What a PR lands for the owner's settings (kit-334): the commit or tree whose settings.md and kit
// scripts, or the pin of the release it runs, go onto main when sha merges onto main under method, for
// ownerSettingsChanged(main, ref).
// Every owner key is then judged on what lands against main as it is now, never merge base to head:
// a branch that only repeats a key, or adds a copy of the block, would otherwise put back a value the
// owner changed on main since, with no answer. { ref } or { problem }, as recurringRegistry.landing
// reads the jobs (kit-162), each git call bounded (recurringRegistry.git):
// - under rebase each commit is replayed and a merge commit is dropped: a merge commit since main is
//   refused; with none, the head holding main lands its own tree, and a branch behind main whose
//   commits never touch settings.md, the kit's scripts folder or the pin lands main's; any other is refused;
// - the head holds main: its own tree lands;
// - behind at one merge base, the branch not touching settings.md, the kit's scripts folder or the pin since: main's land;
// - else the tree git merge-tree builds with the kit's landing flags (MERGE_FLAGS, landCode's), git
//   2.38 or later; a conflict, an older git, a failure or a timeout is refused.
export function ownerSettingsLanding(main, sha, method) {
  const g = recurringRegistry.git;
  const rel = `${projectRel}/settings.md`;
  const scripts = kitRel.startsWith('..') ? null : `${kitRel ? `${kitRel}/` : ''}scripts`;
  const spec = [`:(top)${rel}`, ...(scripts ? [`:(top)${scripts}`] : []), ...(kitRel === 'docs/devteam' ? [`:(top)${kitRel}/package.json`] : [])];
  const cant = (what, r) => ({ problem: `owner settings: git ${what} ${recurringRegistry.why(r)}, so the kit can't tell which owner settings this PR lands; check again` });
  const names = (r) => r.out.split('\0').some((n) => n.trim() !== '');
  const anc = g(['merge-base', '--is-ancestor', main, sha]);
  if (anc.timedOut || ![0, 1].includes(anc.status)) return cant('merge-base --is-ancestor', anc);
  if (method === 'rebase') {
    // a merge commit is never replayed, and git log's history simplification can hide a commit
    // behind one, so any merge commit since main is refused first (as kit-162's landing does)
    const m = g(['rev-list', '--merges', `${main}..${sha}`]);
    if (!m.ok) return cant('rev-list --merges', m);
    if (m.out.trim()) return { problem: 'owner settings: merge_method is rebase and this branch has merge commits since main, so the owner settings it lands can\'t be told; rebase it onto main instead' };
    if (anc.status === 0) return { ref: sha };
    const l = g(['log', '--no-renames', '--no-relative', '--ignore-submodules=none', '--format=', '--name-only', '-z', `${main}..${sha}`, '--', ...spec]);
    if (!l.ok) return cant('log', l);
    if (!names(l)) return { ref: main };
    return { problem: "owner settings: merge_method is rebase, and this branch doesn't contain main's tip and changes settings.md or the kit's scripts folder or pin, so the owner settings it lands can't be told; rebase it onto main" };
  }
  if (anc.status === 0) return { ref: sha };
  const mb = g(['merge-base', '--all', main, sha]);
  if (mb.timedOut || ![0, 1].includes(mb.status)) return cant('merge-base --all', mb);
  const bases = mb.status === 0 ? mb.out.split('\n').filter(Boolean) : [];
  if (bases.length === 1) {
    const d = g(['diff', '--no-renames', '--no-relative', '--ignore-submodules=none', '--name-only', '-z', bases[0], sha, '--', ...spec]);
    if (!d.ok) return cant('diff', d);
    if (!names(d)) return { ref: main };
  }
  const t = g([...recurringRegistry.MERGE_FLAGS, 'merge-tree', '--write-tree', '--no-messages', main, sha]);
  if (t.ok) return { ref: t.out.trim().split('\n')[0] };
  if (t.status === 1 && !t.timedOut && !t.overflow) return { problem: `owner settings: ${sha.slice(0, 12)} does not merge cleanly onto main, so the owner settings it would land can't be read; merge main into the branch and ask again` };
  return { problem: gitTooOld() ? `owner settings: git ${gitVersion()} has no merge-tree --write-tree (it needs 2.38), so the owner settings this PR lands can't be read; merge main into the branch, or upgrade git` : cant('merge-tree --write-tree', t).problem };
}
// Adding a gate is the supervisor's call when it only adds (constitution.md §4: development-only
// tools are the supervisor's): a new check makes merges stricter, never looser. A gate's command runs
// with the supervisor's own environment, as every gate's does, so it gives the supervisor nothing it
// can't already do in its shell; that is why merge takes it only from the supervisor's own chore PR
// (a planner's plan PR stays the owner's), and logs it as an act the owner can correct. So a chore may change
// settings.gates without the owner only when it adds new entries after the ones main has, and
// leaves every one of those byte-identical (its text as JSON, field order included), in main's
// order, none removed or renamed. A new entry is a lowercase name (a letter first, so it can't be a
// number JavaScript iterates before main's gates) and a gate of the fields the kit knows (cmd,
// paths, junit, mode): a field the kit adds later, which might widen what a gate is, stays the
// owner's to set. The head's settings block must not repeat a key under gates (JSON.parse keeps the
// last one silently, so a second "lint" would replace main's out of sight). Read from the trees, so
// no log line changes the answer. Returns { added: [names] }, or { problem } saying why it is
// still the owner's gate-change. worktree_setup and worktree_files are not covered: both act on the
// checkout before every gate runs, so even an addition changes what main's gates see.
export const GATE_ADD_NAME = /^[a-z][a-z0-9-]{0,39}$/;
export const GATE_ADD_FIELDS = ['cmd', 'paths', 'junit', 'mode'];
export const settingsBlockAt = (ref) => git(['show', `${ref}:${projectRel}/settings.md`])?.match(/```json devteam\s*\n([\s\S]*?)\n```/)?.[1] ?? null;
export function gateAdditions(base, head) {
  const a = settingsAt(base), b = settingsAt(head);
  if (!a || !b) return { problem: 'settings.md is not readable' };
  const text = settingsBlockAt(head);
  const dups = text === null ? [] : jsonDuplicateKeys(text);
  const mine = dups?.filter((k) => k[0] === 'gates');
  if (mine === undefined) return { problem: 'settings.md is not valid JSON' };
  if (mine.length) return { problem: `it repeats ${[...new Set(mine.map((k) => k.join('.')))].join(', ')} in settings.md` };
  const before = a.gates === undefined ? {} : a.gates;
  if (!isObj(before) || !isObj(b.gates)) return { problem: 'gates is not an object' };
  const was = Object.keys(before), now = Object.keys(b.gates);
  const gone = was.filter((k) => !Object.hasOwn(b.gates, k));
  if (gone.length) return { problem: `it removes ${gone.join(', ')}` };
  const edited = was.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(b.gates[k]));
  if (edited.length) return { problem: `it changes ${edited.join(', ')}` };
  if (now.slice(0, was.length).some((k, i) => k !== was[i])) return { problem: 'it reorders the gates main has' };
  const added = now.slice(was.length);
  for (const n of added) { const p = newGateProblem(n, b.gates[n]); if (p) return { problem: `new gate ${JSON.stringify(n).slice(0, 60)}: ${p}` }; }
  return { added };
}
// The gates' numbers a commit changes against a base, and nothing else (a ceiling or floor a project's
// gate script reads): { changed: [{ gate, field, from, to }] }, or { problem } when it changes anything
// else about the gates (a command, paths, a gate added, removed or reordered, a field added or removed,
// a value that isn't a number on both sides). What an owner rule scoped gate:<name> may approve.
export function gateLimitChanges(base, head) {
  const a = settingsAt(base), b = settingsAt(head);
  if (!a || !b) return { problem: 'settings.md is not readable' };
  const text = settingsBlockAt(head);
  const dups = text === null ? [] : jsonDuplicateKeys(text);
  if (dups === undefined) return { problem: 'settings.md is not valid JSON' };
  if (dups.some((k) => k[0] === 'gates')) return { problem: 'it repeats a gate key in settings.md' };
  const was = a.gates ?? {}, now = b.gates ?? {};
  if (!isObj(was) || !isObj(now)) return { problem: 'gates is not an object' };
  if (JSON.stringify(Object.keys(was)) !== JSON.stringify(Object.keys(now))) return { problem: 'it adds, removes or reorders gates' };
  const changed = [];
  for (const g of Object.keys(was)) {
    const x = was[g], y = now[g];
    if (JSON.stringify(x) === JSON.stringify(y)) continue;
    if (!isObj(x) || !isObj(y) || JSON.stringify(Object.keys(x)) !== JSON.stringify(Object.keys(y))) return { problem: `it changes more than numbers in ${g}` };
    for (const f of Object.keys(x)) {
      if (JSON.stringify(x[f]) === JSON.stringify(y[f])) continue;
      if (!Number.isFinite(x[f]) || !Number.isFinite(y[f])) return { problem: `it changes ${g}.${f}, which is not a number` };
      changed.push({ gate: g, field: f, from: x[f], to: y[f] });
    }
  }
  return changed.length ? { changed } : { problem: 'it changes no gate number' };
}
// How far one merge may move a gate's number under a gate:<name> rule: at most 2, or 5% of the old
// value when that is more. A bigger move (one that would in effect turn the gate off) needs an answer.
export const gateStepBound = (from) => Math.max(2, Math.abs(from) / 20);
export const gateStepOk = (c) => Number.isFinite(c.from) && Number.isFinite(c.to) && Math.abs(c.to - c.from) <= gateStepBound(c.from);
export const GATE_STEP_WORDS = 'a move of at most 2, or 5% of the old value when that is more';
export function newGateProblem(name, spec) {
  if (!GATE_ADD_NAME.test(name)) return 'a new gate is a short lowercase name, a letter first (shellcheck, lint-css)';
  if (!isObj(spec) && typeof spec !== 'string') return 'a gate is a command, or an object with cmd';
  const s = typeof spec === 'string' ? { cmd: spec } : spec;
  const extra = Object.keys(s).filter((k) => !GATE_ADD_FIELDS.includes(k));
  if (extra.length) return `it sets ${extra.join(', ')}; a new gate the owner hasn't approved has only ${GATE_ADD_FIELDS.join(', ')}`;
  if (typeof s.cmd !== 'string' || !s.cmd.trim() || s.cmd.length > 500 || UNSAFE_TEXT.test(s.cmd)) return 'cmd is one line of plain text, at most 500 characters';
  if (s.paths !== undefined && !(Array.isArray(s.paths) && s.paths.length && s.paths.every((p) => typeof p === 'string' && p && !UNSAFE_TEXT.test(p)))) return 'paths is a list of globs';
  if (s.junit !== undefined && !(typeof s.junit === 'string' && s.junit && !UNSAFE_TEXT.test(s.junit) && !path.isAbsolute(s.junit) && !s.junit.split(/[\\/]/).includes('..'))) return 'junit is a path inside the checkout';
  if (s.mode !== undefined && !['enforced', 'ratchet'].includes(s.mode)) return 'mode is "enforced" or "ratchet"';
  return null;
}
// The keys JSON text repeats inside one object, each as its path ([key, …]), or undefined when the
// text isn't JSON. JSON.parse keeps the last of a repeated key and says nothing.
// How deep a JSON text nests its objects and arrays, read without recursion (strings skipped).
export function jsonDepth(text) {
  let d = 0;
  let most = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') { for (i++; i < text.length && text[i] !== '"'; i += text[i] === '\\' ? 2 : 1); }
    else if (c === '{' || c === '[') most = Math.max(most, ++d);
    else if (c === '}' || c === ']') d--;
  }
  return most;
}
export function jsonDuplicateKeys(text) {
  try { JSON.parse(text); } catch { return undefined; }
  const dups = [];
  let i = 0;
  const ws = () => { while (' \t\n\r'.includes(text[i]) && i < text.length) i++; };
  const str = () => { const s = i++; while (text[i] !== '"') i += text[i] === '\\' ? 2 : 1; i++; return JSON.parse(text.slice(s, i)); };
  // iterative, with an explicit stack (final-10b F1): a file nested thousands deep never overflows
  // the call stack. Each frame is an open object or array; its path is built only for a duplicate.
  const pathOf = (f) => { const p = []; for (let x = f; x; x = x.up) if (x.up) p.push(x.key); return p.reverse(); };
  const stack = [];
  // a value at i: a container is opened as a frame (with its key in the parent), a scalar is skipped
  const open = (up, key) => {
    ws();
    const c = text[i];
    if (c === '{' || c === '[') {
      i++; ws();
      if (text[i] === (c === '{' ? '}' : ']')) { i++; return; }
      stack.push({ obj: c === '{', up, key, seen: new Set(), n: 0, started: false });
      return;
    }
    if (c === '"') { str(); return; }
    while (i < text.length && !' \t\n\r,]}'.includes(text[i])) i++;
  };
  open(null, null);
  while (stack.length) {
    const f = stack[stack.length - 1];
    if (f.started) { ws(); const c = text[i++]; if (c === '}' || c === ']') { stack.pop(); continue; } }
    f.started = true;
    if (f.obj) {
      ws(); const k = str();
      if (f.seen.has(k)) dups.push([...pathOf(f), k]);
      f.seen.add(k);
      ws(); i++; // the colon
      open(f, k);
    } else open(f, f.n++);
  }
  return dups;
}
// A link is classified by both sides: an owner's kind (LINK_KINDS[k].ownedByOwner: repo) on
// either side makes every change to it the owner's; an add, a removal or a kind flip is
// governance-edit on the whole entry; a field change takes that kind's ownerClass(field). A link
// of the supervisor's kind (url) changed in any way is one registry-edit on the entry, never
// nobody's: an act names a link, not a field.
export const ownersKind = (l) => !!l && !!LINK_KINDS[l.kind]?.ownedByOwner;
export function linkOwnerChanges(a = {}, b = {}) {
  const out = [];
  for (const id of [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].sort()) {
    const x = ownEntry(a, id), y = ownEntry(b, id);
    if (!ownersKind(x) && !ownersKind(y)) { if (canonical(x) !== canonical(y)) out.push({ key: `links.${id}`, cls: 'registry-edit' }); continue; }
    if (!x || !y || x.kind !== y.kind) { out.push({ key: `links.${id}`, cls: 'governance-edit' }); continue; }
    for (const f of [...new Set([...Object.keys(x), ...Object.keys(y)])].sort()) {
      const cls = canonical(x[f]) === canonical(y[f]) ? null : LINK_KINDS[x.kind].ownerClass(f);
      if (cls) out.push({ key: `links.${id}.${f}`, cls });
    }
  }
  return out;
}
// The owner-kind link changes from links map a to b, with their values: one per changed field of an
// entry of an owner's kind on both sides with the same kind (a field no one's class guards, like a
// repo link's path, left out), and one for the whole entry on an add, a removal or a kind flip
// (field null, from/to the entries or null). An owner's answer approves these one by one
// (linkAnswerCovers), so a field the owner already said yes to is never asked about again, and
// another field landing on main spends nothing.
export function linkFieldChanges(a = {}, b = {}) {
  const out = [];
  for (const id of [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].sort()) {
    const x = ownEntry(a, id) ?? null, y = ownEntry(b, id) ?? null;
    if (!ownersKind(x) && !ownersKind(y)) continue;
    if (!x || !y || x.kind !== y.kind) { if (canonical(x) !== canonical(y)) out.push({ id, field: null, from: x, to: y }); continue; }
    for (const f of [...new Set([...Object.keys(x), ...Object.keys(y)])].sort()) {
      if (canonical(x[f] ?? null) !== canonical(y[f] ?? null) && LINK_KINDS[x.kind].ownerClass(f)) out.push({ id, field: f, from: x[f] ?? null, to: y[f] ?? null });
    }
  }
  return out;
}
// Whether question qid approves change c ({ id, field, from, to }): the owner answered it, with its
// recommendation, unchanged since; a line it binds by shows the change; and it was answered after
// main last changed what it approves (so an old yes never undoes a revert on main). A question the
// kit worded from now on binds only by the lines of its approves section (HEADER up to a blank
// line); an older one by its entry lines, each approving every field it shows changing. Either
// class of the owner's link questions covers: the owner read the exact line and said yes to it.
export function linkAnswerCovers(qid, c) {
  const q = logGet(qid);
  if (q?.type !== 'question') return false;
  const v = questionView(q);
  if (!linkAnswerCovers.yes(v)) return false;
  if (linkAnswerCovers.why(qid)) return false;
  const lines = linkAnswerCovers.lines(qid);
  const shown = lines.includes(linkFieldChanges.line(c)) || (c.field !== null && lines.some((l) => {
    const e = linkAnswerCovers.entryLine(l, c.id);
    return !!e && isObj(e.from) && isObj(e.to) && e.from.kind === e.to.kind && canonical(e.from[c.field] ?? null) === canonical(c.from ?? null) && canonical(e.to[c.field] ?? null) === canonical(c.to ?? null);
  }));
  if (!shown) return false;
  // the owner's later answer to the same line, if not a yes, takes this one back
  if (questions().some((o) => o.id !== qid && o.status === 'answered' && o.answered_by === 'owner' && String(o.answered_at) > String(v.answered_at) && !linkAnswerCovers.yes(o) && linkAnswerCovers.lines(o.id).includes(linkFieldChanges.line(c)))) return false;
  const at = c.field === null ? linkChangedOnMain(c.id) : linkAnswerCovers.fieldChangedAt(c.id, c.field);
  return at === null || Date.parse(v.answered_at) >= at;
}
export let settingsCache;
export function setSettingsCache(v) { return (settingsCache = v); }
// opts.origin (kit-764): the owner's settings as they are at the commit origin names for its default
// branch, for a process that isn't a launch but types an owner's command into a pane (accounts-tick's
// supervisor restart): this process's own settings with the owner's keys from origin over them, or
// { refused: why } when origin can't be read or its settings won't do. Never the local refs.
// opts.until (kit-780): a time (ms) the origin read ends by, as well as its own bounds: a restart's budget.
// Origin is read once a process: what it said, or why it refused, is kept for every later read, so the
// operator's words (deliverToOperator) can ask first and the operator's start then reads the same.
export function loadSettings({ origin = false, until = null } = {}) {
  // origin's commit for main, read as a launch reads it, once: what it can't do goes to fail(message)
  const readOrigin = (fail) => {
    if (!loadSettings.originRead) {
      try { loadSettings.originRead = readOriginOnce((why) => { throw { refused: why }; }); } catch (e) { if (!e?.refused) throw e; loadSettings.originRead = { refused: e.refused }; } finally { if (aside.dir) try { fs.rmSync(aside.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* a folder left behind is harmless; the read's answer isn't lost to it */ } }
    }
    const r = loadSettings.originRead;
    // the operator starts with DEVTEAM_OPERATOR_COMMAND without reading settings at all (operatorStart)
    return r.refused ? fail(command === 'operator-thread' ? `${r.refused}. DEVTEAM_OPERATOR_COMMAND, set to the agent command, starts the operator without reading settings` : r.refused) : r;
  };
  // the operator's start in a shallow checkout (kit-1853): origin's commit, read into a throwaway
  // repository the read removes, so the checkout's refs, objects and shallow file stay as they were
  const aside = { dir: null };
  const readOriginOnce = (fail) => {
    const no = (why) => fail(`could not read main from origin (${why}), so the owner's settings can't be confirmed and nothing was started; a local ref is any session's to move, so none is trusted to start one. Try again when origin answers`);
    // origin gets 30 s in all, and a relaunch's child no longer than its DEVTEAM_SETUP_DEADLINE (5 s
    // before the tick's kill, relaunchChild), so a hung origin refuses with its reason before the kill;
    // a supervisor restart's read no later than until, inside its budget (restartSupervisor)
    const deadline = Number(process.env.DEVTEAM_SETUP_DEADLINE);
    const end = Math.min(Date.now() + (Number(process.env.DEVTEAM_LAUNCH_ORIGIN_MS) || 30000), Number.isFinite(deadline) && deadline > Date.now() ? deadline : Infinity, Number.isFinite(until) ? until : Infinity);
    const toOrigin = (args) => {
      const ms = Math.floor(end - Date.now());
      if (ms < 100) return { status: 124, stdout: '', stderr: '' };
      return spawnSync(process.execPath, ['-e', RESPONDER_GROUP_RUN, '--', String(ms), 'git', ...RESPONDER_GIT, ...args], { cwd: mainRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, timeout: ms + 10000 });
    };
    // git's own words: its first fatal line (a missing remote's last line is only "and the repository exists.")
    const why = (r) => { const said = String(r.stderr ?? '').split('\n').map((l) => l.trim()).filter(Boolean); return r.status === 124 ? 'it did not answer in time' : (said.find((l) => /^fatal: /.test(l)) ?? said.at(-1) ?? `git exited ${r.status}`).replace(/^fatal: /, '').slice(0, 200); };
    // A file's text at a commit of the repository at gitDir, or null when no tree on the way has it, with
    // the commit, each tree and the blob hashed against its sha (kit-1853). Git doesn't check an object's
    // hash when it reads one, so a false object planted in the store would be read as the one it is named for.
    const hashedAt = (gitDir, commit, file) => {
      const object = (type, id) => {
        const r = spawnSync('git', [...RESPONDER_GIT, '--git-dir', gitDir, 'cat-file', type, id], { cwd: mainRoot, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, timeout: 120000, env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_OPTIONAL_LOCKS: '0' } });
        if (r.status !== 0) no(`git could not read ${id.slice(0, 8)}: ${why(r)}`);
        const is = crypto.createHash(id.length === 64 ? 'sha256' : 'sha1').update(`${type} ${r.stdout.length}\0`).update(r.stdout).digest('hex');
        if (is !== id) no(`git could not read ${id.slice(0, 8)}: the ${type} stored under that sha doesn't match it`);
        return r.stdout;
      };
      let id = object('commit', commit).toString('latin1', 'tree '.length, 'tree '.length + commit.length);
      for (const name of file.split('/')) {
        // a tree's entries: "<mode> <name>", a zero byte, then the sha's bytes
        const tree = object('tree', id);
        id = null;
        for (let from = 0, zero; !id && (zero = tree.indexOf(0, from)) !== -1; from = zero + 1 + commit.length / 2) {
          if (tree.toString('utf8', tree.indexOf(' ', from) + 1, zero) === name) id = tree.toString('hex', zero + 1, zero + 1 + commit.length / 2);
        }
        if (!id) return null;
      }
      return object('blob', id).toString('utf8');
    };
    // read here only, never fetched on the side (a partial clone's lazy fetch would run outside the deadline)
    const local = (args) => responderGit(args, mainRoot, { GIT_NO_LAZY_FETCH: '1' });
    let branch;
    let sha;
    // kit-1853: the operator's start (and the words that start it) in a shallow checkout that isn't a
    // partial clone. Today's fetch there brings nearly all of main's history (kit-1802), and the operator
    // needs only settings.md: origin's commit goes into a throwaway bare repository under the checkout's
    // git dir (so the owner's includeIf "gitdir:" config applies to it), with the checkout's own config
    // (its remote, any credentials set there), its objects as read-only alternates and a copy of its
    // shallow file, so origin sends only what the checkout lacks. Nothing of the checkout is written.
    let thin = null;
    const thinHere = () => thin ??= command === 'operator-thread' && String(local(['rev-parse', '--is-shallow-repository']).stdout ?? '').trim() === 'true'
      && !String(local(['config', '--get-regexp', '^(extensions\\.partialclone|remote\\..*\\.promisor)$']).stdout ?? '').trim();
    let missed = null; // the sha origin named that the throwaway's fetch didn't bring
    for (let tries = 1; ; tries += 1) {
      // the tracking refs before origin is read: which one is main's, origin says
      const was = new Map(String(local(['for-each-ref', '--format=%(refname) %(objectname)', 'refs/remotes/origin/']).stdout ?? '').split('\n').map((l) => l.split(' ')));
      const ls = toOrigin(['ls-remote', '--symref', 'origin', 'HEAD']);
      if (ls.status !== 0) no(why(ls));
      const rows = String(ls.stdout ?? '').split('\n').map((l) => l.split('\t'));
      branch = rows.find(([a, b]) => b === 'HEAD' && a.startsWith('ref: refs/heads/'))?.[0].slice('ref: refs/heads/'.length);
      sha = rows.find(([a, b]) => b === 'HEAD' && /^[0-9a-f]{40,64}$/.test(a))?.[0];
      if (!branch || !sha) no('it names no default branch');
      if (thinHere()) {
        // named again after a fetch that didn't bring it: origin's branch doesn't hold it
        if (sha === missed) no(`${sha.slice(0, 8)} did not arrive`);
        if (!aside.dir) {
          try {
            const fmt = String(local(['rev-parse', '--show-object-format']).stdout ?? '').trim() || 'sha1';
            aside.dir = fs.mkdtempSync(path.join(commonDir, 'devteam-origin-'));
            const made = local(['init', '-q', '--bare', `--object-format=${fmt}`, aside.dir]);
            if (made.status !== 0) no(why(made));
            fs.writeFileSync(path.join(aside.dir, 'objects', 'info', 'alternates'), `${path.join(commonDir, 'objects')}\n`);
            fs.copyFileSync(path.join(commonDir, 'shallow'), path.join(aside.dir, 'shallow'));
          } catch (e) { if (e?.refused) throw e; no(`could not make a place to read origin's commit in ${commonDir}: ${e.message}`); }
        }
        // the checkout's config first, the kit's own guards after it, so they hold (spec-1 F3). unpackLimit:
        // the pack is indexed, never unpacked, so an object it brings that differs from the checkout's copy
        // refuses, as a planted one does in today's large fetch; unpacking keeps the copy unchecked (task-2 F1).
        // Both keys: which one git follows when the checkout's config sets the other depends on its version
        const f = toOrigin(['--git-dir', aside.dir, '-c', `include.path=${path.join(commonDir, 'config')}`, ...RESPONDER_GIT, '-c', 'fetch.unpackLimit=1', '-c', 'transfer.unpackLimit=1', 'fetch', '--depth=1', '--no-recurse-submodules', '--quiet', '--no-tags', '--no-write-fetch-head', '--refmap=', 'origin', `refs/heads/${branch}`]);
        if (f.status !== 0) no(why(f));
        if (responderGit(['--git-dir', aside.dir, 'cat-file', '-e', `${sha}^{commit}`], mainRoot, { GIT_NO_LAZY_FETCH: '1' }).status === 0) break;
        // origin's main moved on since it named sha, or doesn't hold it: origin is read again, as a
        // moved tracking ref is below (kit-856)
        missed = sha;
        if (tries === 3) no(`origin/${branch} here kept moving while it was read`);
        continue;
      }
      // Always put where origin has it, before anything reads it. Into no ref: a fetch writes through a
      // symbolic tracking ref. Then by sha, not following one, and only from what it was before origin
      // was read: a push that moved it meanwhile isn't set back, and origin is read again (kit-856).
      const f = toOrigin(['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--refmap=', 'origin', `refs/heads/${branch}`]);
      if (f.status !== 0) no(why(f));
      if (local(['cat-file', '-e', `${sha}^{commit}`]).status !== 0) no(`${sha.slice(0, 8)} did not arrive`);
      const tracking = `refs/remotes/origin/${branch}`;
      const isAt = () => { const now = local(['show-ref', '--verify', '--hash', tracking]); return now.status === 0 ? now.stdout.trim() : '0'.repeat(sha.length); };
      if (isAt() === sha) break; // already right: a lock left on it stops nothing
      const old = was.get(tracking) ?? '0'.repeat(sha.length);
      // inside the deadline too: git waits on a lock left on the ref as long as core.filesRefLockTimeout says (final-1b F3)
      // A ref lock another git process holds (two starts at once, each setting it: kit-910) goes in
      // moments, but git gives up on it after 100 ms: while git says the lock file exists and the ref is
      // still as it was, try again, for 5 s at most and never past a second before the deadline, so a
      // lock no one lets go refuses in git's own words. Any other failure refuses on the first try. Git
      // speaks C here (LC_ALL), so the lock's words are the same under any locale.
      const lockedUntil = Math.min(Date.now() + 5000, end - 1000);
      let set;
      for (;;) {
        const ms = Math.floor(end - Date.now());
        set = ms < 100 ? { status: 124, stderr: '' } : spawnSync('git', [...RESPONDER_GIT, 'update-ref', '--no-deref', tracking, sha, old], { cwd: mainRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: ms, env: { ...process.env, GIT_NO_LAZY_FETCH: '1', LC_ALL: 'C' } });
        if (set.status === null) set.status = 124;
        if (set.status === 0 || !/Unable to create '[^']*\.lock': File exists/.test(set.stderr ?? '') || Date.now() >= lockedUntil || isAt() !== old) break;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      }
      if (set.status === 0) break;
      if (isAt() === old) no(why(set));
      if (tries === 3) no(`origin/${branch} here kept moving while it was read`);
    }
    const ref = `origin's ${branch} (${sha.slice(0, 8)})`;
    // before settings.md first lands on main (adoption), the working tree is all there is, as below;
    // only a settings.md git says isn't there, never one git failed to read
    let text = null;
    if (aside.dir) text = hashedAt(aside.dir, sha, `${projectRel}/settings.md`);
    else {
      const listed = local(['ls-tree', '--name-only', sha, '--', `${projectRel}/settings.md`]);
      if (listed.status !== 0) no(`git could not read ${sha.slice(0, 8)}: ${why(listed)}`);
      if (listed.stdout.trim()) {
        const shown = local(['show', `${sha}:${projectRel}/settings.md`]);
        if (shown.status !== 0) no(`git could not read settings.md at ${sha.slice(0, 8)}: ${why(shown)}`);
        text = String(shown.stdout ?? '');
      }
    }
    if (text !== null) {
      const block = text.match(/```json devteam\s*\n([\s\S]*?)\n```/);
      let own = null;
      try { own = JSON.parse(block?.[1]); } catch {}
      // never the kit's defaults or the working tree in place of the owner's commands: a block that
      // isn't an object of settings (null, an array, {}, only unknown keys) starts nothing
      if (!isObj(own) || !Object.keys(own).some((k) => SETTINGS_KEYS.includes(k))) fail(`settings.md at ${ref} has no settings block the kit can read (not an object of settings), so nothing was started`);
      const onMain = { ...SETTINGS_DEFAULTS, ...own };
      if (onMain.main_branch !== branch) fail(`origin's default branch is ${branch}, but settings.md there names ${onMain.main_branch} as main, so nothing was started; make them agree`);
      return { ref, onMain };
    }
    return { ref, onMain: null };
  };
  if (origin) {
    if (loadSettings.fromOrigin) return loadSettings.fromOrigin;
    if (!projectInRepo) return loadSettings();
    // origin first: a launch's own read (the operator's words) then has it, and never dies on it
    let read;
    try { read = readOrigin((why) => { throw { refused: why }; }); } catch (e) { if (e?.refused) return { refused: e.refused }; throw e; }
    const mine = loadSettings();
    const s = { ...mine };
    // before adoption (no settings.md at origin's commit) the working tree is all there is, as for a
    // launch: never what the local refs gave this process
    let own = read.onMain;
    if (!own) { const m = readText(path.join(projectDir, 'settings.md'))?.match(/```json devteam\s*\n([\s\S]*?)\n```/); let w = {}; try { w = JSON.parse(m?.[1]) ?? {}; } catch {} own = { ...SETTINGS_DEFAULTS, ...(isObj(w) ? w : {}) }; }
    for (const k of [...Object.keys(OWNER_SETTINGS), ...OWNER_ASKABLE]) s[k] = own[k];
    s.links = pinOwnedLinks(mine.links, own.links).links;
    loadSettings.fromOrigin = s;
    return s;
  }
  if (settingsCache) return settingsCache;
  const m = readText(path.join(projectDir, 'settings.md'))?.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  if (!m) settingsCache = { ...SETTINGS_DEFAULTS };
  else {
    try {
      settingsCache = { ...SETTINGS_DEFAULTS, ...JSON.parse(m[1]) };
      // model_tiers merges per tier: { "fast": "haiku" } keeps the default strong; a value off its
      // shape falls back to the default (validate names it), so workers never get a malformed model
      if (!SETTING_SHAPES.model_tiers(settingsCache.model_tiers)) { if (!process.env.DEVTEAM_QUIET_TIERS) { process.env.DEVTEAM_QUIET_TIERS = '1'; warn(`settings.md: model_tiers is ${JSON.stringify(settingsCache.model_tiers).slice(0, 80)}, not { "fast": <model>, "strong": <model> }; using the default ${JSON.stringify(SETTINGS_DEFAULTS.model_tiers)}`); } settingsCache.model_tiers = SETTINGS_DEFAULTS.model_tiers; }
      else settingsCache.model_tiers = { ...SETTINGS_DEFAULTS.model_tiers, ...settingsCache.model_tiers };
    } catch (e) {
      die(`settings.md: the json devteam block is not valid JSON: ${e.message}`);
    }
  }
  // The tuning when main's settings can't be read though the project is in a repo (kit-1707 final-1 F1):
  // never the working tree's. No production mark holds (sensorTrust reads every one as stale), salience
  // is at the kit's defaults, validate still checks what the checkout says, and a warning says why.
  const tuningUnreadable = (why) => {
    loadSettings.unlanded = canonical(settingsCache.salience) !== canonical(SETTINGS_DEFAULTS.salience) ? { salience: settingsCache.salience } : {};
    settingsCache.salience = SETTINGS_DEFAULTS.salience;
    Object.defineProperty(settingsCache, 'mainSensors', { value: { unreadable: why }, enumerable: false, configurable: true });
    loadSettings.mainUnreadable = why;
    if (!process.env.DEVTEAM_QUIET_TUNING) { process.env.DEVTEAM_QUIET_TUNING = '1'; warn(`main's settings can't be read here (${why}): no production mark holds and salience is at the kit's defaults until they can be`); }
  };
  // a .git (folder or file) in the project folder or one above it: a checkout, whether or not git runs or
  // can read it (missing, another owner's, a GIT_DIR naming nothing): never "outside the repo" (final-2 F1)
  const gitDirAbove = (dir) => { for (let d = path.resolve(dir); ; d = path.dirname(d)) { if (fs.existsSync(path.join(d, '.git'))) return true; if (path.dirname(d) === d) return false; } };
  // The owner's settings count only as they are on main: an edit in a checkout's working tree (or
  // on a branch) takes effect once it lands through a PR that carried the owner's answer. Main is
  // the remote's default branch, so a local main_branch edit can't move it. Before settings.md
  // first lands on main (adoption), the working tree is all there is.
  if (projectInRepo) {
    // A process that starts a session (a worker, a planner, the supervisor's recover, the laptop's
    // operator) takes the owner's settings from the commit origin itself names for its default
    // branch: every local ref (origin/main, origin/HEAD, main, a replace ref) is a session's to move
    // without a push (kit-764). With origin unreadable it starts nothing and says why. Every other
    // command reads the local refs, offline too.
    const launch = command === 'planner' || (command === 'worker' && !flags.remove)
      || (command === 'recover' && !flags['dry-run'] && !flags.machine)
      // the operator's start, and the words that start it when none is up (deliverToOperator)
      || (command === 'operator-thread' && ['start', 'new', 'say', 'reopen'].includes(positional[0]));
    let ref = null;
    let onMain = null;
    let unreadable = null;
    if (launch) ({ ref, onMain } = readOrigin((why) => die(`${command}: ${why}`)));
    else {
      // main's ref never from the working tree's main_branch, which an uncommitted edit moves (kit-1707
      // final-1 F1), nor from a branch's own commit where main can speak for itself (kit-1898): origin's HEAD,
      // else the main_branch the default branch's settings name, and only where that branch holds none, HEAD's.
      // ref is the first of main's refs that holds settings.md, onMain its settings: the defaults where the
      // file has no block, null where the block isn't JSON.
      // answer's git processes are capped (speed.test): origin's HEAD is one git show, the rest one or two
      // batched reads, and a file that has been read is never read again.
      const file = `${projectRel}/settings.md`;
      const head = git(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
      const texts = new Map();
      let failed = false;
      const read = (rs) => {
        const asked = [...new Set(rs)].filter((r) => !texts.has(r));
        const got = asked.length ? gitBatch(asked.map((r) => `${r}:${file}`)) : new Map();
        if (!got) failed = true;
        for (const r of asked) { const o = got?.get(`${r}:${file}`); texts.set(r, o?.type === 'blob' ? o.bytes.toString('utf8') : null); }
      };
      const firstHolding = (rs) => {
        const r = rs.find((x) => typeof texts.get(x) === 'string');
        if (!r) return [undefined, null];
        const block = texts.get(r).match(/```json devteam\s*\n([\s\S]*?)\n```/);
        if (!block) return [r, { ...SETTINGS_DEFAULTS }];
        try { return [r, { ...SETTINGS_DEFAULTS, ...JSON.parse(block[1]) }]; } catch { return [r, null]; }
      };
      let refs = [head].filter((r) => typeof r === 'string' && r);
      // a show that gives nothing (a missing file or a failed git) or a folder's listing: the batch asks again, and can tell
      for (const r of refs) { const text = git(['show', `${r}:${file}`]); if (text !== null && !text.startsWith(`tree ${r}:${file}\n`)) texts.set(r, text); }
      [ref, onMain] = firstHolding(refs);
      if (!ref) {
        const usual = SETTINGS_DEFAULTS.main_branch;
        const naming = [...refs, `origin/${usual}`, usual, 'HEAD'];
        read(naming);
        const branch = firstHolding(naming)[1]?.main_branch ?? usual;
        refs = [...new Set([head, `origin/${branch}`, branch])].filter((r) => typeof r === 'string' && r);
        read(refs);
        [ref, onMain] = firstHolding(refs);
      }
      // git failed on a read (not "no such file"): never taken for "not adopted yet"
      if (failed) { ref = null; onMain = null; unreadable = 'git can\'t read settings.md on main'; }
      // adopted but main not readable: settings.md is on a main ref and doesn't parse, or no main ref
      // resolves while some commit (any ref or HEAD) holds settings.md. Only a main ref git reads with no
      // settings.md, or a repo where no commit has one, is "not adopted yet": the working tree is all there is.
      else if (!onMain && (ref || (!refs.some((r) => git(['rev-parse', '--verify', '-q', `${r}^{commit}`]) !== null) && !!git(['rev-list', '-1', '--all', '--', `:(top)${projectRel}/settings.md`])))) {
        unreadable = ref ? `settings.md on ${ref} has no valid json devteam block` : `no main ref (${refs.join(', ')}) resolves here`;
      }
    }
    if (onMain) {
      const local = Object.keys(OWNER_SETTINGS).filter((k) => canonical(settingsCache[k]) !== canonical(onMain[k]));
      for (const k of local) settingsCache[k] = onMain[k];
      const pinned = pinOwnedLinks(settingsCache.links, onMain.links);
      settingsCache.links = pinned.links;
      local.push(...pinned.changed);
      if (local.length && !process.env.DEVTEAM_QUIET_SETTINGS) { process.env.DEVTEAM_QUIET_SETTINGS = '1'; warn(`settings.md here changes ${local.join(', ')}; owner settings apply as they are on ${ref} until a PR with the owner's answer lands them`); }
      // the supervisor's askable settings too: the settings chore is how they change
      const asked = OWNER_ASKABLE.filter((k) => canonical(settingsCache[k]) !== canonical(onMain[k]));
      for (const k of asked) settingsCache[k] = onMain[k];
      if (asked.length && !process.env.DEVTEAM_QUIET_ASKABLE) { process.env.DEVTEAM_QUIET_ASKABLE = '1'; warn(`${asked.join(', ')} here differs from main; it applies as on main, so change it with settings set in the settings chore`); }
      // the supervisor's tuning (kit-1707): kit-1304 binds what lands on main, so that is what applies
      const tuned = ['production_sensors', 'salience'].filter((k) => canonical(settingsCache[k]) !== canonical(onMain[k]));
      loadSettings.unlanded = Object.fromEntries(tuned.map((k) => [k, settingsCache[k]]));
      loadSettings.mainUnreadable = null;
      for (const k of tuned) settingsCache[k] = onMain[k];
      // main's sensor entries beside the checkout's, for sensorTrust: a mark holds only for the entry main
      // has too, so an unlanded entry can't revive a stale mark (spec-1 F1). Not enumerable: no copy, key
      // list or canonical() of the settings sees it.
      Object.defineProperty(settingsCache, 'mainSensors', { value: { sensors: onMain.sensors, sensor_defaults: onMain.sensor_defaults }, enumerable: false, configurable: true });
      if (tuned.length && !process.env.DEVTEAM_QUIET_TUNING) { process.env.DEVTEAM_QUIET_TUNING = '1'; warn(`${tuned.join(', ')} here differs from main; it applies as on main until a signal-tuning decision lands it through the settings chore`); }
    }
    if (unreadable) tuningUnreadable(unreadable);
  } else if (!commonDir && gitDirAbove(projectDir)) tuningUnreadable(git(['--version']) === null ? 'git does not run here' : 'git can\'t read this checkout');
  return settingsCache;
}

// Links of an owner's kind (repo) count as main has them, verbatim: a working-tree edit, removal
// or kind flip of one is ignored, and a working-tree one main lacks is dropped. The supervisor's
// kinds (url) come from the working tree, so a new one reaches the next prompt before it lands.
export function pinOwnedLinks(local = {}, main = {}) {
  const links = {};
  const changed = [];
  for (const id of [...new Set([...Object.keys(main ?? {}), ...Object.keys(local ?? {})])].sort()) {
    const m = ownEntry(main, id), l = ownEntry(local, id);
    if (ownersKind(m) || ownersKind(l)) {
      if (m) links[id] = m;
      if (canonical(m) !== canonical(l)) changed.push(`links.${id}`);
    } else if (l) links[id] = l;
  }
  return { links, changed };
}

