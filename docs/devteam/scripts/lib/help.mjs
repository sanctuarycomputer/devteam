/* imports start */
import { cmdAccountsTick } from './hub/health-pool.mjs';
import { cmdAck } from './orient.mjs';
import { cmdAct } from './questions.mjs';
import { cmdAnswer } from './decide.mjs';
import { cmdArtifact } from './artifact-notes.mjs';
import { cmdArtifacts } from './artifact-notes.mjs';
import { cmdAsk } from './decide.mjs';
import { cmdCheckPr } from './pr-checks.mjs';
import { cmdCheckTicket } from './check-ticket.mjs';
import { cmdChore } from './goals.mjs';
import { cmdComponents } from './lineage.mjs';
import { cmdCorrect } from './questions.mjs';
import { cmdDecide } from './questions.mjs';
import { cmdDecisions } from './trust.mjs';
import { cmdDispose } from './log-sync.mjs';
import { cmdDrain } from './fleet.mjs';
import { cmdExterior } from './world-model.mjs';
import { cmdFeature } from './holds.mjs';
import { cmdFleet } from './fleet.mjs';
import { cmdGate } from './sessions.mjs';
import { cmdGoal } from './goals.mjs';
import { cmdGovernance } from './pr-checks.mjs';
import { cmdHandoff } from './fleet.mjs';
import { cmdHello } from './lineage.mjs';
import { cmdHistory } from './lineage.mjs';
import { cmdInit } from './init.mjs';
import { cmdKnowledge } from './observe.mjs';
import { cmdLink } from './lineage.mjs';
import { cmdLinks } from './lineage.mjs';
import { cmdLog } from './log-sync.mjs';
import { cmdLogCheck } from './log-sync.mjs';
import { cmdLogSync } from './log-sync.mjs';
import { cmdMachine } from './recover.mjs';
import { cmdMerge } from './merge.mjs';
import { cmdMessages } from './sessions.mjs';
import { cmdMetrics } from './orient.mjs';
import { cmdMoves } from './orient.mjs';
import { cmdNext } from './questions.mjs';
import { cmdObserve } from './questions.mjs';
import { cmdObserveLink } from './questions.mjs';
import { cmdObserveMetrics } from './questions.mjs';
import { cmdObserveSpend } from './spend.mjs';
import { cmdOperatorThread } from './hub/operator.mjs';
import { cmdOrient } from './scores.mjs';
import { cmdOwnerSetting } from './sessions.mjs';
import { cmdPackage } from './package.mjs';
import { cmdPane } from './sessions.mjs';
import { cmdPeek } from './lineage.mjs';
import { cmdPhase } from './sessions.mjs';
import { cmdPreview } from './previews.mjs';
import { cmdProblem } from './observe.mjs';
import { cmdPrompt } from './sessions.mjs';
import { cmdQuestions } from './questions.mjs';
import { cmdRate } from './decide.mjs';
import { cmdReady } from './holds.mjs';
import { cmdRecord } from './lineage.mjs';
import { cmdRecover } from './recover.mjs';
import { cmdRecurring } from './recurring.mjs';
import { cmdRemediate } from './remediation.mjs';
import { cmdRepair } from './questions.mjs';
import { cmdResponder } from './responder.mjs';
import { cmdRetro } from './goals.mjs';
import { cmdReview } from './artifact-notes.mjs';
import { cmdReviewWorktree } from './pr-checks.mjs';
import { cmdRoadmap } from './goals.mjs';
import { cmdSearch } from './observe.mjs';
import { cmdSecret } from './secrets.mjs';
import { cmdSelf } from './self-model.mjs';
import { cmdSend } from './sessions.mjs';
import { cmdSensor } from './remediation.mjs';
import { cmdSettings } from './lineage.mjs';
import { cmdStatus } from './holds.mjs';
import { cmdStopOk } from './sessions.mjs';
import { cmdSupervisorSession } from './accounts.mjs';
import { cmdThread } from './threads.mjs';
import { cmdTicket } from './holds.mjs';
import { cmdTimeline } from './orient.mjs';
import { cmdTrust } from './trust.mjs';
import { cmdUndrain } from './fleet.mjs';
import { cmdUnread } from './sessions.mjs';
import { cmdValidate } from './panes.mjs';
import { cmdWait } from './remediation.mjs';
import { cmdWaves } from './holds.mjs';
import { cmdWhoami } from './lineage.mjs';
import { cmdWithdraw } from './decide.mjs';
import { init } from './state.mjs';
import { makeSession } from './fleet.mjs';
import { questions } from './log-sync.mjs';
/* imports end */
/* HELP start */
/* helpSections start */
export const HELP_HOLDS = `Holds and the fleet (planning.md §1, holds; supervisor.md §12)
  goal hold <g-id|upkeep> run|drain|park [--reason r] [--for <cause>…] [--until <date>] [--owner]   a goal's toggle: drain starts nothing new and lets in-flight work finish; park stops its sessions (WIP commit, push, handoff). The supervisor drains a running goal (with --reason and --for, the cause it waits on; its drain needs --for; the date is optional, except that a pr:, run: or external: cause needs --until, at most 30 days ahead) and releases only its own drain
  goal park-sessions <g-id|upkeep> | --all [--again]   supervisor: send the park ruling to the sessions a park or let go holds, once per cause
  goal decide <g-id> let-go | restore [--notes n]   owner: let a goal go (its sessions park, its questions leave the inbox), or bring it back, parked
  fleet undrain | unpark | resume [--owner]   put back every goal the fleet op changed (and nobody changed since); resume does whichever are in force; on a new machine it first rebuilds an empty run/log from the landed log and prints the parity fingerprint before writing
  handoff [--file f] [--supervisor]   a parked worker or planner: the note (stdin) as an empty "devteam handoff: <name>" commit on its branch, pushed; the supervisor: an annotated devteam-handoff/<op> tag on origin
  fleet park|drain [--reason r] [--move] [--owner]   hold every goal: a pause on this machine, or with --move a move to another (it releases the host claim)
  fleet status [--json] [--no-fetch]   ready to move? per session parked (or, drained, nothing running), pushed, clean, handoff on origin; the log landed, spend observed, review results committed; the new machine's checklist; which machine supervises the repo
  fleet host [--json] [--no-fetch] | --release | --take   which machine supervises this repo (origin's refs/devteam/host claim); the owner's, when that machine is gone: --release frees it for the next start anywhere, --take takes it for the machine it runs on. It grants nothing
  drain --status | undrain           the old names: drain --status is fleet status; undrain lifts an old drain still in force (drain itself now asks for fleet park or fleet drain)`;
export const HELP_GRAPH = `The graph (planning.md)
  feature add|set|show <slug> --json '{…}' | --file f    a feature: goals, preconditions, stories with releases, design
  ticket add|set|show <id> --json '{…}' | --file f       a ticket: one PR of work
  ticket hold <id> --reason r --for <cause>… [--until <date>] [--whole "<why>"]   supervisor or planner: hold a ticket, naming what it waits on (q-…, a ticket, chore:<slug>, goal:<g-id>, pr:<link>#<n>, run:<link>:<id>, external:<words>; the last three need --until, at most 30 days ahead)
  ticket release <id> [--reason r]       supervisor or planner: lift a ticket's hold
  validate [--strict] [--plan <feature>]  graph rules D1-D11, reviews, goals, log health (--plan: the feature a detached plan head plans)
  waves [--feature f] | ready [--plan-ahead] | status [--json] | roadmap [--json]   status also prints each running goal with its next move under it
  moves [--json] [--holder owner|supervisor|planner|worker|nobody]   every running goal's, active ticket's, planner's and open chore's next move: what, who holds it, since when, owed or stalled marked (next-move@1)
  components check [--ref r] [--repo <link> [--path <checkout>]] [--count] [--json]   coverage: every tracked path at r (default main) owned by exactly one component line; exit 1 on any gap (--count: the Baseline's number); --repo checks another repo's tree under home's lines`;
export const HELP_CHECKS = `Checks and merging (quality.md)
  check-ticket <id> [--sha s] [--title t] [--body-file f] [--pr n]   definition of done at an exact head
  check-pr --head-ref r --sha s [--title t] [--body-file f] [--approved <qid>] [--repo <link> [--path <checkout>]]   what the forge's required check runs (optional; no gates, no approval acts; --approved holds a change to strategy.md, self.md or exterior.md to that owner answer, and without it such a change only warns); --repo checks a PR in another repo, in its checkout (--path names another one, such as a CI run's)
  merge <ticket-id> | merge --plan <feature> | merge --chore <slug> [--approved qid [qid …]] [--decision d-id] [--no-gates] [--dry-run]   supervisor: verify, run gates at the head, merge, log the act
  review-worktree <ticket-id> <sha> [--name suffix] | review-worktree --remove <path>   a final reviewer's detached worktree at exactly that sha, seeded like a worker's`;
export const HELP_SESSIONS = `Sessions (worker.md)
  phase <to> [--task t] [--note n] [--usd x --in n --out n]   phase change or liveness ping; phase supervisor --usd x
  gate <name> [--junit f] -- <cmd…>   run a gate and record it   |   gate --all: every settings gate here
  send <to> "<text>" [--kind k] [--re m-…] [--sha s] [--owner] | send supervisor "<text>" --kind handoff --thread <t-id> (the responder's) | messages [--open] [--to x] [--json]
  stop-ok                         for a stop hook: refuses while the last commit is newer than the last phase line`;
export const HELP_OBSERVE = `Observe and orient
  observe --subject s --kind k --detail d [--source owner-chat|owner-answer|owner-thread|retro|…] [--severity 0-4] [--valence -2..2] [--key k] [--refs ids] [--fix f] [--value n --unit u]
  observe-link --url u | --path p --title t [--for scope…] [--notes n] [--owner]   a resource the work uses; orient proposes it for the registry
  wait [--minutes n]   supervisor, between ticks: blocks until a new message to you, a new owner line, a new high finding, or the tick is due (tick_minutes, default 15); an open high finding returns at once until acted on or acked
  observe-metrics | observe-spend | orient [--json] | metrics [--since date] [--json]   (observe-metrics records spend lines too, and each ended week's learning record)
  ack <finding-kind> <subject> --reason r [--owner]   set a finding aside for finding_ack_hours (a merge commit: for good)
  timeline <ticket-id> [--json]   the ticket and every log line, review and file that bears on it
  governance [--json]   the kit's governance and process files and the project's strategy, Self and exterior: title, last change, changed here
  self show [--json]   main's project/self.md, what the project is, printed as it is; --json is the dashboard's self block, null when not drafted or plain (self@2)
  self check   the working tree's self.md against self@2 (a plain document; a fenced self block is refused), each part link on disk, and the names rule; errors exit 1, warnings don't
  exterior show [--json] | exterior check   show: main's project/exterior.md, what the project relates to, printed as it is (--json a version 1 block's dashboard data, else null); check: the working tree's draft against exterior@2 (a version 1 block refused), its dated sources, and on a repo not known to be private the names rule (a heading of any form refused: one of level 3 to 6 not named whole, or a # or ## one holding a capitalised word but Exterior, or a link host, not named whole, in origin main's strategy or dependency names, or a # or ## or HTML one holding raw HTML, a character reference, an invisible or control character, a lone mark, ~~, [ or ], since a top-level heading must be plain text; each other capitalised word and link host held until named on the chore); errors exit 1
  knowledge [--status s] [--kind k] [--kit] | knowledge --for <ticket|feature|class> | knowledge add|set … [--kit [on|off]] (--kit: the supervisor's tag on its own entry, "this would hold for any project", for the box's operator; it grants nothing) [--for-owner --plain "<words>"] (a lesson that would change something the owner set waits for them, its plain line first; any other the supervisor keeps itself)
  search "<words>" [--type <log type>|doc]… [--since <date>] [--limit n] [--json]   what the project already wrote about it, best first, quoted as data (supervisor.md §6)
  problem [--all] | problem add --title t --severity n [--risk] [--threatens g…] | problem set <id> …`;
export const HELP_GOALS = `Goals and retros
  goal [list|check|show|forecast|add|set|order|decide|approve|status|reading|hold|park-sessions|impact] …
  goal impact <g-id> <1-4> --rationale "…" [--confidence 0-1]   supervisor: how much the goal matters to the project, judged against project/strategy.md (4 the project depends on it, 3 moves a number the project watches, 2 worth having, 1 housekeeping); orders the Inbox, never the work
  goal set <g-id> --approved <qid> …   supervisor: apply an answered goal-change question to a goal past draft (one set per answer)
  goal order <g-id> <g-id> …   owner: put the goals in order, 1..n; the goals left out keep their order after them (a line per goal named and per goal left out that moves, one goal-order act)
  goal order [<g-id> …] --approved <qid>   supervisor: apply an answered goal-change --order question, exactly the order it proposed
  goal reading <g-id> --run | --approved <qid> | --value n   a reading by the measure's source: --run runs a repo check on main or a prod check; --approved records an owner goal's yes from its answered goal-met question; --value only for a goal with no source, or the owner's own (--owner)
  retro [--due | --print | close <date> --summary s --refs ids]
  chore start <slug> [--what "…"] [--for <refs>] [--fresh] | chore adopt <slug> [--what "…"] [--for <refs>] | chore drop <slug> --reason "…" | chore pr <slug> --title t [--names-checked <word,…>]    a supervisor-written file (design, retro, architecture) and its PR; on a public or unknown repo it holds a self.md or exterior.md draft's unchecked names (capitalised words main's strategy.md and dependency files don't contain) until --names-checked names each, and an exterior.md naming an organisation or work main's strategy.md doesn't, which --names-checked never clears; chore start keeps an open branch's commits, refuses a dropped one unless --fresh, and records --what (the chore's title for the owner) and --for (the refs it serves); chore adopt records an existing branch; chore drop ends a chore and keeps its branch`;
export const HELP_RECURRING = `Jobs under Upkeep (supervisor.md, Recurring jobs)
  recurring list [--json]   main's jobs (project/recurring.json at main) in name order: kind, every, title, who registered each through an answered recurring-edit question (or not), the runs a day against the cap of 100, and the pending questions; a file on main that doesn't read prints its problem and exits 1. --json: { entries: [{ name, entry, runs_a_day, registered: { qid, at, by, act } | null, problems?: ["…"] }], runs_a_day, cap, pending: [{ qid, name, change, status }] }; problems is there only when an entry breaks the shape (validate says the same)
  recurring show <name> [--json]   one job on main in full, who registered it, its problems if it breaks the shape, and its pending questions
  recurring apply <qid>   supervisor: write an answered recurring-edit question's exact change into .worktrees/chore-recurring's recurring.json (chore start recurring first; its file must be main's), main's jobs with each null removed, each edit in its place and each addition last; then chore pr recurring and merge --chore recurring --approved <qid>
  recurring run --due   supervisor (wait starts it when a check is due): take run/recurring/.lock and run each due check of main's in an unseeded detached checkout of main, in its own process group under timeout_s; one recurring-run line each (detector recurring), the scrubbed tail in run/recurring/<name>/; a live lock: says who holds it and exits 0
  recurring run <name> --draft   supervisor: run this checkout's entry once the same way, to try it before asking; prints the status and excerpt, logs and keeps nothing
  recurring due [--json]   when each of main's checks is due, from the log alone: { checks: [{ name, due, slot, next, start }], runner: { pid, start, budget_s, current } | null }; a problem with main's file exits 1 naming it
  recurring ticket <name> --id <id> --touches <glob>… [--component <c>]   supervisor: a chores ticket to fix a failing check, cited by its add-ticket act (which clears recurring-failing); refused unless the check has failed fail_after runs in a row with no fix ticket
  recurring start <name>   supervisor: begin a due chore while Upkeep runs: yours opens .worktrees/chore-recurring-<name>-<yyyymmdd>, a worker's writes the chores ticket <component>-<NN>-recurring-<name>; logs a started run and prints the instructions headed with the approving question. It finishes when that chore PR or ticket merges
  recurring done <name> --nothing "<why>" | --abandoned "<why>"   supervisor: finish your started chore without a merge (--nothing removes its empty worktree); refused for a worker's chore, which ends only through its ticket (merged, or superseded)
  metrics raises recurring-failing (a check failing fail_after runs in a row, no fix ticket), recurring-stale (not run in 3 intervals while wait runs), recurring-invalid (main's recurring.json doesn't read, breaks the shape, or is over the 100-runs-a-day cap), recurring-due and recurring-overdue (a chore due and not started, past its grace_days; neither raised while Upkeep is drained or parked) and recurring-stuck (a chore started grace_days ago and not finished); recurring run --due logs recurring-failed and recurring-recovered after each pass`;
export const HELP_LOG = `The log
  log [--type t] [--by w] [--id x] [--tail n] [--json] | log-check | log-sync [--dry-run] | history [<ticket-id>]
  record <id> [--json]   one record's stored fields, who created it and who set each field | peek <kind> <id> --json | --mermaid   what a dashboard sidepeek shows beyond the data: history, its kind's details and, for a record in the loop (observation, signal, lesson, problem, decision, act, learning), its lineage; --mermaid prints the lineage as Mermaid text
  sensor status [--json] | sensor test <name> [--since t] | sensor poll [--due] [--name n] [--rollup-day d] [--json] (supervisor; wait runs it) | sensor series <name> [--range 24h|7d]   production sensors from settings
  sensor show <fingerprint> | sensor discover [--record] [--json] | sensor stream <name> (wait runs it) | sensor scrub < text   a cached event (untrusted), what production is and can be seen, a stream's collector, the scrubber
  sensor triage [--all] [--peek] [--json] | sensor ignore|unignore <fingerprint> --reason r [--owner] | sensor incident <fingerprint…> --title t | sensor incident <p-id> --add <fingerprint…>   what changed since the last triage, ignores, incidents (supervisor)
  remediate <action> --decision d-… [--to <release>]   run a reviewed remediation from settings (production-remediation; a rollback across a production migration needs the owner's own answer)`;
export const HELP_DASHBOARD = `Dashboard and releases
  dashboard [--port p] [--host h] | dashboard-data | notes <from-tag> [<to>] [--repo <link>]
  box-pins verify [--release vX.Y.Z] | check [--json] | bump --release vX.Y.Z [--dry-run]  (each [--dockerfile p])   in the kit's own checkout: the box image's tool pins in cloud/Dockerfile (Claude Code, claude-swap, gh, ttyd, mise, uv). verify checks them and the release stamp offline; check says which are behind upstream (exit 1 stale, 3 some unknown, 0 none, 2 no file or one that doesn't verify); bump moves every tool not held (a "# hold: <reason>" line above its _VERSION ARG) to its latest, with sums from the downloaded assets, and stamps the release. Only the top package of the npm and PyPI tools is pinned: their dependencies resolve when the image is built
  box-pins installed   inside the box image: each tool's version, asked at its path in the image (never through PATH), against DEVTEAM_BOX_TOOLS
  hub [--release vX.Y.Z]   the machine's hub alone, on 127.0.0.1:4320, retrying while anything holds it; logs to ~/.devteam/hub-<port>.log (the box's boot runs it from the image's kit with the image's release)`;
/* helpSections end */
/* HELP end */
// What the box's operator may run: reads only (a test runs each and diffs the log and git status). A
// command that also writes is listed by its read forms, so `knowledge add` is refused like any write.
// recover, machine and operator-thread write, and are allowed by name below: bringing a supervisor
// back, the machine's digest, word to a supervisor and alert, and its own replies to the owner are
// what the operator's for (operator-thread holds each of its verbs to the owner or the operator).
export const OPERATOR_READS = new Set(['search', 'status', 'moves', 'ready', 'metrics', 'hello', 'settings', 'supervisor-session', 'prompt', 'validate', 'questions', 'next', 'unread', 'log', 'messages', 'knowledge', 'goal', 'goal list', 'goal show', 'fleet status', 'fleet host', 'trust', 'problem', 'sensor status', 'sensor series', 'peek', 'recurring list', 'recurring show']);
export const OPERATOR_SUBCOMMANDED = new Set(['fleet', 'goal', 'knowledge', 'problem', 'sensor', 'settings', 'unread', 'recurring']);
/* commandGroups start */
// The commands that read the whole project and change nothing: one answer per git question, and each
// ticket's reviews read once, as a dashboard refresh has it (a status on a big project was thousands
// of git processes). A command that writes never runs this way.
export const GIT_READ_ONLY = new Set(['status', 'ready', 'metrics']);
export const COMMANDS_SETUP = {
  init: cmdInit, prompt: cmdPrompt, worker: () => makeSession('worker'), planner: () => makeSession('planner'), responder: cmdResponder, whoami: cmdWhoami, hello: cmdHello, settings: cmdSettings,
};
export const COMMANDS_GRAPH = {
  feature: cmdFeature, ticket: cmdTicket, components: cmdComponents, link: cmdLink, links: cmdLinks, artifact: cmdArtifact, artifacts: cmdArtifacts, preview: cmdPreview, validate: cmdValidate, waves: cmdWaves, ready: cmdReady, status: cmdStatus, moves: cmdMoves, roadmap: cmdRoadmap,
};
export const COMMANDS_CHECKS = {
  'check-ticket': cmdCheckTicket, 'check-pr': cmdCheckPr, merge: cmdMerge, 'review-worktree': cmdReviewWorktree, package: cmdPackage,
};
export const COMMANDS_SESSIONS = {
  phase: cmdPhase, gate: cmdGate, send: cmdSend, messages: cmdMessages, 'stop-ok': cmdStopOk,
};
export const COMMANDS_DECIDE = {
  ask: cmdAsk, answer: cmdAnswer, unread: cmdUnread, thread: cmdThread, pane: cmdPane, 'owner-setting': cmdOwnerSetting, review: cmdReview, secret: cmdSecret, withdraw: cmdWithdraw, rate: cmdRate, next: cmdNext, questions: cmdQuestions, decide: cmdDecide, decisions: cmdDecisions, act: cmdAct, correct: cmdCorrect, repair: cmdRepair, trust: cmdTrust,
};
export const COMMANDS_OBSERVE = {
  observe: cmdObserve, 'observe-link': cmdObserveLink, 'observe-metrics': cmdObserveMetrics, 'observe-spend': cmdObserveSpend, orient: cmdOrient, metrics: cmdMetrics, ack: cmdAck, timeline: cmdTimeline, governance: cmdGovernance, self: cmdSelf, exterior: cmdExterior, knowledge: cmdKnowledge, search: cmdSearch, problem: cmdProblem,
};
export const COMMANDS_GOALS = {
  goal: cmdGoal, retro: cmdRetro, chore: cmdChore,
};
export const COMMANDS_LOG = {
  log: cmdLog, record: cmdRecord, peek: cmdPeek, sensor: cmdSensor, 'log-check': cmdLogCheck, remediate: cmdRemediate, 'accounts-tick': cmdAccountsTick, 'supervisor-session': cmdSupervisorSession, recover: cmdRecover, machine: cmdMachine, 'operator-thread': cmdOperatorThread, dispose: cmdDispose, 'log-sync': cmdLogSync, history: cmdHistory,
};
export const COMMANDS_HOLDS = {
  drain: cmdDrain, undrain: cmdUndrain, fleet: cmdFleet, handoff: cmdHandoff, wait: cmdWait,
};
export const COMMANDS_RECURRING = {
  recurring: cmdRecurring,
};
/* commandGroups end */
