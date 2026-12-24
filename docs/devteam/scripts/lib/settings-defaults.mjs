/* imports start */
/* imports end */
// The kit's own repo (a remote of it is the kit's upstream) has no project of its own, but its
// views run there, over no tickets: nothing in them writes but `box-pins bump`, which rewrites only
// the pin ARGs of the Dockerfile it is given (cloud/Dockerfile unless --dockerfile names another).
export const KIT_UPSTREAM = 'sanctuarycomputer/devteam';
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
  // Planners at once (plan/<feature> branches in flight); null is no cap. Every goal that needs planning
  // gets one unless its design waits on another goal's (goal set --plan-after); not in max_active_tickets.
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
  answer_carry_since: '2026-12-09', // the day R1 reads answers from (kit-577, ANSWER_CARRY_SINCE); off its shape, that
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
  sensors: {}, // Production sensors (process/supervisor.md, Monitoring): { name: { kind: 'http', url, expect: { status, contains }, slo: { uptime, p95_ms }, every_minutes, down_after, timeout_s } }; the supervisor's own, like caps and timings
  sensor_defaults: {}, // overrides the built-in defaults for every sensor
  production_sensors: {}, // salience-settings@1, the supervisor's own, as are the next two: { "<sensor>": { check, confirm_with? } }, the sensors it marked as production
  salience: { authority: { relayed: 0.75, teammate: 0.75, agent: 0.5, inference: 0.3, sensor: { '4': 0.9, '3': 0.75, '2': 0.5, '1': 0.3, '0': 0.15 }, unmarked_factor: 0.5 }, orient: 0.3, act: 0.45, half_life_days: 7, degraded_lag_ms: 1000, throttle: { window_minutes: 15, acts_per_window: 3, acts_per_class_day: 10, questions_per_day: 5, rewake_hours: 4, wakes_per_hour: 6, react_hours: 24 }, answer_minutes: 60 }, // in SALIENCE_BOUNDS' ranges; keys quoted, as ownerSettingsChanged reads this as data
  telemetry_kinds: [], // observation kinds the supervisor demotes to telemetry (kit-1307 checks them)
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
  worker_denied_commands: ['gh pr merge*', 'gh api*', 'git push* main*', "git push*'main*", 'git push*"main*', 'git push*:main*', 'git push*{main*', 'git push*,main*', 'git push*(main*', 'git push*=main*', 'git push*\\main*', 'git push*;main*', 'git push*|main*', 'git push*&main*', 'git push*}main*', 'git push*`main*', 'git push*)main*', 'git push*/main', 'git push*/main *', "git push*/main'*", 'git push*/main"*', 'git push*/main;*', 'git push*/main>*', 'git push*/main<*', 'git push*/main}*', 'git push*/main,*', 'git push*/main|*', 'git push*/main&*', 'git push*/main)*', 'git push*/main\\*', 'git push*/main`*', 'git push*/main$*', 'git push*/main{*', 'git push*heads/main*', 'git push*--force*', 'git push*-f *', 'git push*+*'], worker_compact_window: null, // both the owner's; the window: workerCompactWindow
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
  // are installed from (kit-install@2: GitHub's release files, or npm; unset, it is github until npm has
  // the release with GitHub's integrity, then npm by itself: packageSourceAt), and whether the live
  // alpha's /next/ pages are served (alpha@1). All three the owner's, read as main has them.
  package_name: '@sanctuarycomputer/devteam',
  package_source: 'github',
  alpha: true,
  retro_every_days: 7,
  research_every_days: 7,
  agent_unattended_minutes: null, // machine prune: how long an agent in no pane may run (null: 120)
  prune_off_box: null, // machine prune: act on a laptop too, once every project there says so
  slow_gate_minutes: 10,
  // Every gate the kit runs goes at low priority and starts fewer processes (gentlePlan): niceness
  // added (0 to 19; 0 is normal priority), the IO class ("low", "idle" or "off"), and how many
  // processes one run may start (null: from the cores and the load; 0 passes nothing).
  review_build_nice: 10,
  review_build_ionice: 'low',
  review_build_jobs: null,
};
