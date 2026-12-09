/* imports start */
import path from 'node:path';
import { AUTO_START_MODES } from './hub/operator.mjs';
import { LINK_KINDS } from './links.mjs';
import { RESPONDER_GIT } from './responder.mjs';
import { RESPONDER_GROUP_RUN } from './responder.mjs';
import { SETTINGS_DEFAULTS } from './state.mjs';
import { SETTINGS_KEYS } from './state.mjs';
import { UNSAFE_TEXT } from './links.mjs';
import { command } from './state.mjs';
import { die } from './base.mjs';
import { flags } from './state.mjs';
import { git } from './base.mjs';
import { isObj } from './canvas-command.mjs';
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
import { releaseProblem } from './world-model.mjs';
import { responderGit } from './responder.mjs';
import { runDir } from './state.mjs';
import { scrubText } from './sensors.mjs';
import { spawnSync } from 'node:child_process';
import { warn } from './base.mjs';
/* imports end */
// What run/ holds that the kit made and rebuilds (or that is this machine's alone by nature);
// anything else in it was put there by hand and doesn't move. A writer names its file through
// runPath where it defines the path, so the list can't fall behind the files.
export const RUN_KNOWN = new Set(['log', 'prompts', 'questions', 'sent', 'cache', 'agent', 'pr', 'supervisor-pane', 'supervisor-pane-role', 'wait-since', 'owner-cursor.json', 'tmux-session', 'dashboard-port', 'dashboard.log', 'supervisor-prompt.txt', 'previews', 'held', 'held-locks', 'browser', 'canvas', 'canvas-token', '.DS_Store']);
export const runPath = (name) => { RUN_KNOWN.add(name); return path.join(runDir, name); };
export const CHORES = 'chores';

// Settings that are the owner's to change (constitution.md, owner_only): a PR of any kind that
// changes one merges only with --approved naming an answered question of that class. Gate
// commands and what every gate checkout is seeded with decide what "passes"; the agent command
// and deny rules decide what workers may do; upstream_repo is what a standing sync approval trusts,
// upstream_sync whether syncs need the owner at all;
// release is how a tag reaches production; project names every public link and the gateway's binding.
export const OWNER_SETTINGS = {
  gates: 'gate-change', worktree_setup: 'gate-change', worktree_files: 'gate-change', generated_regions: 'gate-change',
  autonomy_ceilings: 'governance-edit', agent_command: 'governance-edit', responder_command: 'governance-edit', agent_trust_command: 'governance-edit', resume_command: 'governance-edit', worker_denied_commands: 'governance-edit',
  forge: 'governance-edit', main_branch: 'governance-edit', merge_method: 'governance-edit', merge_admin: 'governance-edit', upstream_repo: 'governance-edit', upstream_sync: 'governance-edit', package_name: 'governance-edit', package_source: 'governance-edit', alpha: 'governance-edit',
  release: 'governance-edit', secret_commands: 'governance-edit', incident_slots: 'governance-edit', remediations: 'governance-edit', ignored_checks: 'gate-change', usage_sources: 'governance-edit', usage_command: 'governance-edit', model_prices: 'governance-edit', project: 'governance-edit',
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
// merge-session, the supervisor's merge of a thread session's PR behind the wall).
export const KIT_ACT_CLASSES = Object.freeze(['merge-session']);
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
  model_tiers: ['Agents and sessions', 'Models for fast and strong tasks', "the model a plan task marked fast, or strong, runs on", 'value'],
  gates: ['Merging and checks', 'Checks before merge', "the commands that must pass at a ticket's head before it merges", 'names'],
  ignored_checks: ['Merging and checks', 'Ignored forge checks', "forge checks merge doesn't wait for", 'value'],
  generated_regions: ['Merging and checks', 'Generated regions', 'regions a tool writes (a module\'s imports): never a D4 overlap or an unnamed change; merge runs each one\'s check on the merge result', 'count'],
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
  package_source: ['Upstream and releases', 'Kit package source', 'where kit releases are installed from: npm, or GitHub\'s release files until npm is set up', 'value'],
  alpha: ['Upstream and releases', 'Live alpha', 'whether the new apps are served at /next/ beside the stable pages', 'value'],
  release: ['Upstream and releases', 'How a release reaches production', 'a tag, a production branch, or every merge to main', 'value'],
  sensors: ['Production', 'Sensors', 'the production signals the supervisor reads', 'names'],
  sensor_defaults: ['Production', 'Sensor defaults', 'settings every sensor starts from', 'names'],
  sensor_scrub: ['Production', 'Sensor scrub patterns', 'extra patterns scrubbed from what sensors bring back', 'count'],
  remediations: ['Production', 'Remediations', 'the reviewed scripts that may restart, scale or roll back production', 'names'],
  incident_slots: ['Production', 'Incident fixes past the cap', 'fix tickets that may run beyond the worker cap, so an incident never waits', 'value'],
  secret_commands: ['Production', 'Commands a secret may be sent to', "command prefixes a secret's sink may run, as you", 'count'],
  retro_every_days: ['Rhythm', 'Retro every', 'days between retrospectives', 'value'],
  research_every_days: ['Rhythm', 'Research every', 'days between research spikes on new tools and practice', 'value'],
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
  background_work_max_hours: (v) => Number.isFinite(v) && v >= 0,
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
  alpha: (v) => typeof v === 'boolean',
  // a scoped npm name, by a stricter rule than npm's own: @scope/name, each part lower-case letters,
  // digits, - . _ and starting with a letter, digit or -; at most 214 characters in all
  package_name: (v) => typeof v === 'string' && v.length <= 214 && /^@[a-z0-9-][a-z0-9._-]*\/[a-z0-9-][a-z0-9._-]*$/.test(v),
  package_source: (v) => v === 'github' || v === 'npm',
  upstream_base: (v) => v === null || (typeof v === 'string' && /^v\d+\.\d+\.\d+$/.test(v)),
  main_branch: settingName, tmux_session: settingName, project: settingName,
  usage_sources: settingLines, ignored_checks: settingLines, split_files: settingLines, worktree_files: settingLines, worker_denied_commands: settingLines,
  autonomy_ceilings: (v) => isObj(v) && Object.entries(v).every(([k, n]) => /^[a-z0-9-]{1,60}$/.test(k) && [1, 2, 3].includes(n)),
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
// The classed settings a commit changes against a base: [{ key, cls }], or null if unreadable.
// Whole keys as before, then the links registry entry by entry: an owner's class needs an
// owner answer, a registry-edit the supervisor's act (merge checks both).
export function ownerSettingsChanged(base, head) {
  let a = settingsAt(base), b = settingsAt(head);
  if (!a || !b) return null;
  // Each side is what that side's kit runs (kit-978): settings.md over the defaults of the kit's
  // scripts at that commit. Where a commit changes a kit script (a kit sync), an owner key
  // settings.md leaves unset changes when its default does, and is the owner's to answer as an edit
  // is; so is a key the head's kit makes the owner's. SETTINGS_DEFAULTS and OWNER_SETTINGS are read
  // from whichever script under <kit>/scripts/ declares them (`const`, or `export const` in a module),
  // as data, never run (read, below); a kit where either doesn't read so needs the owner's
  // governance-edit answer. A commit that changes no kit script compares as it always has, and so
  // does one where either side has no kit scripts at all.
  let owner = OWNER_SETTINGS;
  let drifted = () => null;
  const unread = [];
  const scripts = kitRel.startsWith('..') ? null : `${kitRel ? `${kitRel}/` : ''}scripts`;
  // every path here is from the repo's top, wherever merge runs from (:(top), --full-tree, --full-name)
  const mjs = `:(top)${scripts}/*.mjs`;
  const touched = scripts && !!git(['diff', '--name-only', base, head, '--', mjs]);
  const hasKit = (ref) => !!git(['ls-tree', '-r', '--full-tree', '--name-only', ref, '--', `${scripts}/`]);
  if (touched && hasKit(base) && hasKit(head)) {
    // a block that isn't an object (null, a list) sets nothing, as settingsAt reads it
    const raw = (ref) => { const t = settingsBlockAt(ref); const j = t === null ? null : JSON.parse(t); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; };
    const ra = raw(base), rb = raw(head);
    const want = (ref, name, side) => { const r = read(ref, name); if (r?.v && typeof r.v === 'object' && !Array.isArray(r.v)) return r.v; unread.push({ key: `${name} in ${scripts}/ does not read at the ${side} as literal data, so the owner's defaults can't be compared`, cls: 'governance-edit' }); return null; };
    const da = want(base, 'SETTINGS_DEFAULTS', 'base'), db = want(head, 'SETTINGS_DEFAULTS', 'head'), ob = want(head, 'OWNER_SETTINGS', 'head');
    // unreadable: settings.md's own changes are still compared, over the running kit's defaults
    if (!unread.length) {
      owner = { ...ob, ...OWNER_SETTINGS };
      a = { ...da, ...ra };
      b = { ...db, ...rb };
      const shown = (v) => { if (v === undefined) return 'none'; const s = canonical(v); return s.length > 120 ? `${s.slice(0, 119)}…` : s; };
      drifted = (k) => (!Object.hasOwn(ra, k) && !Object.hasOwn(rb, k) && canonical(da[k]) !== canonical(db[k]) ? `${k}'s default changes from ${shown(da[k])} to ${shown(db[k])}, and settings.md leaves it unset` : null);
    }
  }
  // gates run in their order, one after another in one checkout, so their order is the owner's too:
  // compared as written (key order included), not canonically
  const differs = (k) => (k === 'gates' ? JSON.stringify(a[k]) !== JSON.stringify(b[k]) : canonical(a[k]) !== canonical(b[k]));
  return [...unread, ...Object.entries(owner).filter(([k]) => differs(k)).map(([key, cls]) => ({ key: drifted(key) ?? key, cls })), ...linkOwnerChanges(a.links, b.links)];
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
    const files = (git(['grep', '-l', '--full-name', '-E', decl, ref, '--', mjs]) ?? '').split('\n').filter(Boolean);
    if (files.length !== 1) return null;
    const N = `(^|[^A-Za-z0-9_$.])${name}`, member = '(\\.[A-Za-z_$][A-Za-z0-9_$]*|\\[[^]]*\\])';
    const writes = [
      `${N}${member}[[:space:]]*(([-+*/%&|^]|\\*\\*|<<|>>>?|&&|\\|\\||\\?\\?)?=([^=]|$)|\\+\\+|--)`,
      `(\\+\\+|--|delete[[:space:]]+)${name}${member}`,
      `Object\\.(assign|defineProperty|defineProperties|setPrototypeOf)\\([[:space:]]*${name}([^A-Za-z0-9_$]|$)`,
    ].join('|');
    const hits = (git(['grep', '-h', '-E', writes, ref, '--', mjs]) ?? '').split('\n').filter((l) => l && !/^\s*(\/\/|\/?\*)/.test(l));
    if (hits.length) return null;
    const src = git(['show', files[0]]);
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
      try { loadSettings.originRead = readOriginOnce((why) => { throw { refused: why }; }); } catch (e) { if (!e?.refused) throw e; loadSettings.originRead = { refused: e.refused }; }
    }
    const r = loadSettings.originRead;
    // the operator starts with DEVTEAM_OPERATOR_COMMAND without reading settings at all (operatorStart)
    return r.refused ? fail(command === 'operator-thread' ? `${r.refused}. DEVTEAM_OPERATOR_COMMAND, set to the agent command, starts the operator without reading settings` : r.refused) : r;
  };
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
    // read here only, never fetched on the side (a partial clone's lazy fetch would run outside the deadline)
    const local = (args) => responderGit(args, mainRoot, { GIT_NO_LAZY_FETCH: '1' });
    let branch;
    let sha;
    for (let tries = 1; ; tries += 1) {
      // the tracking refs before origin is read: which one is main's, origin says
      const was = new Map(String(local(['for-each-ref', '--format=%(refname) %(objectname)', 'refs/remotes/origin/']).stdout ?? '').split('\n').map((l) => l.split(' ')));
      const ls = toOrigin(['ls-remote', '--symref', 'origin', 'HEAD']);
      if (ls.status !== 0) no(why(ls));
      const rows = String(ls.stdout ?? '').split('\n').map((l) => l.split('\t'));
      branch = rows.find(([a, b]) => b === 'HEAD' && a.startsWith('ref: refs/heads/'))?.[0].slice('ref: refs/heads/'.length);
      sha = rows.find(([a, b]) => b === 'HEAD' && /^[0-9a-f]{40,64}$/.test(a))?.[0];
      if (!branch || !sha) no('it names no default branch');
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
    const listed = local(['ls-tree', '--name-only', sha, '--', `${projectRel}/settings.md`]);
    if (listed.status !== 0) no(`git could not read ${sha.slice(0, 8)}: ${why(listed)}`);
    if (listed.stdout.trim()) {
      const shown = local(['show', `${sha}:${projectRel}/settings.md`]);
      if (shown.status !== 0) no(`git could not read settings.md at ${sha.slice(0, 8)}: ${why(shown)}`);
      const block = String(shown.stdout ?? '').match(/```json devteam\s*\n([\s\S]*?)\n```/);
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
    if (launch) ({ ref, onMain } = readOrigin((why) => die(`${command}: ${why}`)));
    else {
      const head = git(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
      ref = [head, `origin/${settingsCache.main_branch}`, settingsCache.main_branch].find((r) => r && git(['cat-file', '-e', `${r}:${projectRel}/settings.md`]) !== null);
      onMain = ref ? settingsAt(ref) : null;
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
    }
  }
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

