/* imports start */
import { cmdAccountsTick } from './hub/health-room.mjs';
import { cmdAck } from './orient.mjs';
import { cmdAct } from './questions.mjs';
import { cmdAgentHere } from './sessions.mjs';
import { cmdAnswer } from './answers.mjs';
import { cmdArtifact } from './artifact-notes.mjs';
import { cmdArtifacts } from './canvas-command.mjs';
import { cmdAsk } from './decide.mjs';
import { cmdAutoStartTick } from './hub/health-room.mjs';
import { cmdCanvas } from './canvas-command.mjs';
import { cmdCheckPr } from './pr-checks.mjs';
import { cmdCheckTicket } from './check-ticket.mjs';
import { cmdChore } from './chore-idle.mjs';
import { cmdComponents } from './lineage.mjs';
import { cmdCorrect } from './questions.mjs';
import { cmdDecide } from './questions.mjs';
import { cmdDecisions } from './trust.mjs';
import { cmdDetail } from './decide.mjs';
import { cmdDispose } from './log-rules.mjs';
import { cmdDrain } from './fleet.mjs';
import { cmdDuties } from './chores.mjs';
import { cmdExterior } from './world-model.mjs';
import { cmdFailures } from './failures.mjs';
import { cmdFeature } from './holds.mjs';
import { cmdFleet } from './fleet.mjs';
import { cmdGate } from './sessions.mjs';
import { cmdGoal } from './goals.mjs';
import { cmdGovernance } from './pr-checks.mjs';
import { cmdGraph } from './holds.mjs';
import { cmdHandoff } from './fleet.mjs';
import { cmdHello } from './lineage.mjs';
import { cmdHistory } from './lineage.mjs';
import { cmdInit } from './init.mjs';
import { cmdKnowledge } from './observe.mjs';
import { cmdLink } from './lineage.mjs';
import { cmdLinks } from './lineage.mjs';
import { cmdLog } from './log-rules.mjs';
import { cmdLogCheck } from './log-rules.mjs';
import { cmdLogSync } from './log-rules.mjs';
import { cmdLogin } from './lineage.mjs';
import { cmdLogout } from './lineage.mjs';
import { cmdMachine } from './recover.mjs';
import { cmdMerge } from './merge.mjs';
import { cmdMessages } from './sessions.mjs';
import { cmdMetrics } from './orient.mjs';
import { cmdMoves } from './next-moves.mjs';
import { cmdNews } from './threads.mjs';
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
import { cmdPruneScratch } from './fleet.mjs';
import { cmdQuestions } from './questions.mjs';
import { cmdRate } from './answers.mjs';
import { cmdReady } from './holds.mjs';
import { cmdRecord } from './lineage.mjs';
import { cmdRecover } from './recover.mjs';
import { cmdRecurring } from './recurring.mjs';
import { cmdRemediate } from './remediation.mjs';
import { cmdRepair } from './questions.mjs';
import { cmdResponder } from './responder.mjs';
import { cmdRetro } from './chore-idle.mjs';
import { cmdReview } from './review-pages.mjs';
import { cmdReviewWorktree } from './pr-checks.mjs';
import { cmdRoadmap } from './goals.mjs';
import { cmdSearch } from './observe.mjs';
import { cmdSecret } from './secrets.mjs';
import { cmdSelf } from './self-model.mjs';
import { cmdSelfcheck } from './questions.mjs';
import { cmdSend } from './sessions.mjs';
import { cmdSensor } from './remediation.mjs';
import { cmdSession } from './responder.mjs';
import { cmdSettings } from './lineage.mjs';
import { cmdSignals } from './observe.mjs';
import { cmdStatus } from './holds.mjs';
import { cmdStopOk } from './sessions.mjs';
import { cmdSupervisorPolicy } from './recover.mjs';
import { cmdSupervisorSession } from './accounts.mjs';
import { cmdTestProof } from './sessions.mjs';
import { cmdThread } from './threads/command.mjs';
import { cmdTicket } from './holds.mjs';
import { cmdTimeline } from './dashboard/data.mjs';
import { cmdTrust } from './trust.mjs';
import { cmdUndrain } from './fleet.mjs';
import { cmdUnread } from './sessions.mjs';
import { cmdUpdate } from './merge.mjs';
import { cmdValidate } from './panes.mjs';
import { cmdWait } from './remediation.mjs';
import { cmdWaits } from './holds.mjs';
import { cmdWaves } from './holds.mjs';
import { cmdWhoami } from './lineage.mjs';
import { cmdWithdraw } from './answers.mjs';
import { init } from './state.mjs';
import { makeSession } from './fleet.mjs';
import { questions } from './log-sync.mjs';
/* imports end */
/* HELP start */
/* helpSections start */
export const HELP_HOLDS = `Holds and the fleet (planning.md §1, holds; supervisor.md §12)
  goal hold <g-id|upkeep> run|drain|park [--reason r] [--for <cause>…] [--until <date>] [--owner]   a goal's toggle: drain starts nothing new and lets in-flight work finish; park stops its sessions (WIP commit, push, handoff). Upkeep is never paused (the owner's 2026-11-30 ruling): it takes only run, and a fleet park or drain leaves it running unless it is a --move. The supervisor drains a running goal (with --reason and --for, the cause it waits on; its drain needs --for; the date is optional, except that a pr:, run: or external: cause needs --until, at most 30 days ahead) and releases only its own drain
  goal park-sessions <g-id|upkeep> | --all [--again]   supervisor: send the park ruling to the sessions a park or let go holds, once per cause
  goal decide <g-id> let-go | restore [--notes n]   owner: let a goal go (its sessions park, its questions leave the inbox), or bring it back, parked
  fleet undrain | unpark | resume [--owner]   put back every goal the fleet op changed (and nobody changed since); resume does whichever are in force; on a new machine it first rebuilds an empty run/log from the landed log and prints the parity fingerprint before writing
  handoff [--file f] [--supervisor]   a parked worker or planner: the note (stdin) as an empty "devteam handoff: <name>" commit on its branch, pushed; the supervisor: an annotated devteam-handoff/<op> tag on origin
  fleet park|drain [--reason r] [--move] [--owner]   hold every goal: a pause on this machine (Upkeep keeps running: it is never paused), or with --move a move to another (it holds Upkeep too and releases the host claim)
  fleet status [--json] [--no-fetch]   ready to move? per session parked (or, drained, nothing running), pushed, clean, handoff on origin; the log landed, spend observed, review results committed; the new machine's checklist; which machine supervises the repo
  fleet host [--json] [--no-fetch] | --release | --take   which machine supervises this repo (origin's refs/devteam/host claim); the owner's, when that machine is gone: --release frees it for the next start anywhere, --take takes it for the machine it runs on. It grants nothing
  drain --status | undrain           the old names: drain --status is fleet status; undrain clears a retired drain act left in the log, which holds nothing (drain itself now asks for fleet park or fleet drain)`;
export const HELP_GRAPH = `The graph (planning.md)
  feature add|set|show <slug> --json '{…}' | --file f    a feature: goals, preconditions, stories with releases, design
  ticket add|set|show <id> --json '{…}' | --file f       a ticket: one PR of work
  ticket hold <id> --reason r --for <cause>… [--until <date>] [--whole "<why>"]   supervisor or planner: hold a ticket, naming what it waits on (q-…, a ticket, chore:<slug>, goal:<g-id>, pr:<link>#<n>, run:<link>:<id>, external:<words>; the last three need --until, at most 30 days ahead)
  ticket release <id> [--reason r]       supervisor or planner: lift a ticket's hold
  ticket wait <id> --for capacity --reason r   supervisor: a ready ticket you don't start yet, for want of room (the machine's load, a full share of workers); status, moves and the findings show it waiting for room with the reason, its next start ends the wait, and past 24 h it is a finding (capacity-wait)
  ticket judge <id> "<name>" --why w [--doc]   supervisor, or a planner on its own new ticket: this touches entry (--doc: this name in its spec or plan) is right as main is now (claim-fit@1); refused while the ticket is building
  ticket refile <id> --feature f --serves <story>… --why w [--decision <d-…|q-…>] [--approved <q-…>] | ticket refile <id> --keep --why w [--decision <d-…|q-…>]   supervisor: move an open ticket to the feature it belongs to, keeping its id, dependencies, touches and hold; its goals, priority and pause become that feature's. --serves none needs --decision outside chores; out of a park, a goal let go or a drain of the owner's it needs the owner's Yes to that move, wherever it goes (ask --class refile-ticket --ticket <id> --scope feature:<f> --reasons goals-conflict --recommendation Yes), and a q-… given as --decision is such a Yes, with the scope of the feature it is kept in or moves to; out of a drain you set it needs none. --keep says it fits where it is
  ticket done-elsewhere <id> --commit <sha> | --pr <n> | --records-pr <n> --reason r   supervisor: close a ticket whose work landed another way, with the commit on its repo's main (or the merged PR) that did it: one another ticket's or a chore's merge in the log brought there, or on GitHub a PR merged into main from another branch (a direct push, even one that made GitHub mark a PR merged, a cherry-pick and the ticket's own PR are refused: merge <id> lands its own work); it prints the landing and the evidence's subject and files beside its touches; its dependents count it landed; --records-pr <n> closes a linked repo's ticket whose work is only its records in home (its touches its records folder, no commit on its repo's ticket/<id>) by its own records PR, which GitHub merged into home's main from ticket/<id>, changing only its records, with an approving final; ticket set <id> --json '{"done_elsewhere": null}' reopens it, its hold put back
  ticket drop <id> --reason r --refs <id>…   supervisor: close for good a ticket that will never be built, citing the answer or decision that settled it (--refs; for a ticket of a goal the owner approved, or made from an owner's record, one of them is the owner's answer to drop it: an owner-decision about it in class chore-drop, release-scope or goal-change, recommending "Drop it", the owner's own answer agreeing); refused while an open ticket depends on it, its worker runs or its PR is open, and for a merged, done-elsewhere or superseded ticket; its hold ends with it, and no move, finding, ready line or wait names it again; ticket set <id> --json '{"superseded_by": null, "dropped": null}' reopens it
  validate [--strict] [--plan <feature>]  graph rules D1-D11, reviews, goals, log health (--plan: the feature a detached plan head plans)
  waves [--feature f] | ready [--plan-ahead] | status [--json] | roadmap [--json]   status also prints each running goal with its next move under it
  graph --shape [--json]   the open graph's shape: critical path, width, its edges by why they exist, the best cuts, collision files
  waits [<id>] [--artificial] [--json] | waits --artificial --count [--days <n>] [--box]   every open ticket's waits, each real or artificial (wait-class@1), who clears it and since when (--artificial: only the tickets that wait on nothing real); --count: how many artificial waits (a ticket and a kind) past 6 h are open now or were observed in the last n days (default 7), --box across every project on this machine; not the supervisor's wait, which blocks between ticks
  moves [--json] [--holder owner|supervisor|planner|worker|nobody]   every running goal's, active ticket's, planner's and open chore's next move: what, who holds it, since when, owed or stalled marked (next-move@1)
  components check [--ref r] [--repo <link> [--path <checkout>]] [--count] [--json]   coverage: every tracked path at r (default main) owned by exactly one component line; exit 1 on any gap (--count: the Baseline's number); --repo checks another repo's tree under home's lines
  canvas new <slug> --title t --summary s [--for json]   supervisor: a canvas (canvas-doc@1) on its own branch chore-canvas-<slug>, in .worktrees/chore-canvas-<slug>: canvas.json, artifact.json, index.html, committed and pushed
  canvas edit <slug> [--owner] | canvas edit <slug> --reopen   open a landed canvas for editing again, its branch afresh from main (refused while its worktree is there or its branch is unmerged); --reopen: a landed branch whose PR was closed, as it stands
  canvas land <slug> [--title t]   supervisor: the last commit, the canvas folder as it is on disk on origin's main (the branch's history squashed), pushed over chore-canvas-<slug> with its PR; read-only until merged
  canvas show <slug> [--json] [--node <id>]   where a canvas is (editing, landed, on main), its rev, the document or one node
  canvas export <slug> --web|--tokens|--spec [--out <dir>] [--at main|tree:<id>]   a canvas as code (canvas-doc@1 §11): printed, or written into an absent or empty folder with its images; the report on stderr. Of the canvas show finds, main's, or a version of its folder on main
  canvas check [<slug>…]          the document against canvas-doc@1 and its page within 8 MB (artifact check runs it on each canvas)`;
export const HELP_CHECKS = `Checks and merging (quality.md)
  check-ticket <id> [--sha s] [--title t] [--body-file f] [--pr n]   definition of done at an exact head
  check-pr --head-ref r --sha s [--title t] [--body-file f] [--approved <qid>] [--repo <link> [--path <checkout>]]   what the forge's required check runs (optional; no gates, no approval acts; --approved holds a change to strategy.md, self.md or exterior.md to that owner answer, and without it such a change only warns); --repo checks a PR in another repo, in its checkout (--path names another one, such as a CI run's)
  merge <ticket-id> | merge --plan <feature> | merge --chore <slug> [--approved qid [qid …]] [--decision d-id] [--no-gates] [--dry-run]   supervisor: verify, run gates at the head, merge, log the act
  merge <ticket-id> --landed [--dry-run]   supervisor: a ticket merged outside merge (a merge commit of its exact head on its repo's main, nothing else in it): every check and gate at that head, onto the main it landed on; lands nothing, logs its merge act only if all pass; refuses records in home not landed yet, and a merge that moves a submodule pointer: no check reaches the code behind a submodule (make that repo a linked repo component with records "home"); allowed while the repo's merges are held (merge hold): it lands nothing
  merge hold <repo> --reason r [--until <ISO time with Z or an offset>|<n>h] | merge release <repo> [--reason r]   (--dry-run on either says what it would do and writes nothing)   supervisor: hold a repo's ticket merges on purpose (a freeze of main for a scheduled run), at most 48 h (the default); holds renewed back to back count as one run (a new hold within 3 h of the last one's release or end, with no ticket merged there between, carries it on; a corrected hold still counts), and metrics raises merge-hold-long once a run passes 48 h; its merge line reads HELD with the reason, not STALLED, and merge <ticket-id> there is refused until release or the end, after which a stuck line reads STALLED again. <repo>: home or a repo link
  update <ticket-id>              its worker, or the supervisor while that worker is at awaiting-word or merging or has ended: merge main into the ticket's branch in its own worktree and push (records in home: that branch too); a conflict changes nothing and is one message to the worker naming the files and parts
  review-worktree <ticket-id> <sha> [--name suffix] | review-worktree --remove <path>   a final reviewer's detached worktree at exactly that sha, seeded like a worker's
  package pin <tag> | install [--version v] [--into dir] | status [--json]   the kit's package, from GitHub's releases, pinned on main
                                  pin <tag>: write the pin pair for that release (docs/devteam/package.json and package-lock.json) into this checkout, one of home's; it is main's pin once it lands
                                  install: install main's pin into docs/devteam/.kit (and the hub, for a layout-2 kit), checked against the pin; --version v --into dir: that version into an empty folder, no project needed
                                  status: main's pin and each install, verified or not (--json: the same as JSON)`;
export const HELP_SESSIONS = `Sessions (worker.md)
  phase <to> [--task t] [--note n] [--usd x --in n --out n]   phase change or liveness ping; phase supervisor --usd x
  gate <name> [--junit f] -- <cmd…>   run a gate and record it   |   gate --all: every settings gate here
  selfcheck <spec|plan> [--tick "<n>: <evidence>" …] [--json]   worker, before a spec or plan review: checks the committed draft, lists the rules reviews here block on most to tick; a pass is recorded, and a worker's review-request, approve-spec and approve-plan refuse a draft no pass read; stopped, failing, after selfcheck_timeout_minutes (10)
  test-proof [--ticket id] [--gate name] [-- <test cmd…>]   run the settings' test gate at the checkout's root as merge does (full; another gate or a named command: partial) and keep a proof a reviewer can cite (reviews/proofs/: gate, command, sha, Node, times, exit, TAP counts, output hash; log-bound)   |   test-proof verify [<id>] [--sha s] [--records s] [--json]: each committed proof current, stale, dirty or broken; passed, failed or inconclusive; full or partial; prints the cite line
  send <to> "<text>" [--kind k] [--re m-…] [--sha s] [--owner] [--no-selfcheck "<why>" (a worker's review-request of a draft no selfcheck passed)] | send supervisor "<text>" --kind handoff --thread <t-id> (the responder's) | messages [--open] [--to x] [--json]
  stop-ok                         for a stop hook: refuses while the last commit is newer than the last phase line
  agent-here <session> --pid <pid>   for a session-start hook: records the process the session's agent runs in
  prune-scratch [--dry-run]       supervisor: remove Claude Code's session scratch (<tmp>/claude-<uid>/…) of worktrees under .worktrees/ that are gone and nothing is in; --dry-run lists them`;
export const HELP_OBSERVE = `Observe and orient
  observe --subject s --kind k --detail d [--source owner-chat|owner-answer|owner-thread|retro|…] [--severity 0-4] [--valence -2..2] [--key k] [--refs ids] [--fix f] [--value n --unit u] [--domain production|business|users|security|engineering|process|telemetry] [--clarity 0-1] [--stake 1-3] [--urgency 1-3]   the last four: what area it is about (else the kit's table says, when read) and how clear, how much rides on it and how soon, as you judge them
  observe-link --url u | --path p --title t [--for scope…] [--notes n] [--owner]   a resource the work uses; orient proposes it for the registry
  wait [--minutes n]   supervisor, between ticks: blocks until a new message to you, a new owner line, a new high finding, or the tick is due (tick_minutes, default 15); an open high finding returns at once until acted on or acked; every report ends with log-unsynced and observe-metrics-overdue while open and not acked
  signals [--json] [--all] [--at <iso>]   each signal's salience (0 to 1), what is behind it, and what it is owed and by when: the keys over the bar or still owed; --all: every key; --at: from the lines written by then
  signals --replay [--days n] [--json]   the salience goal's measure over the last n days (30), read from the log: each owner ask with its S and the judgment, record or reply that met it; what went past the throttle, escaped its count or changed the numbers with no decision; and any routed act resting on agents' notes alone, and tuning suggestions with their evidence (act down for a clear ask under it, act up when most keys woken at it were answered --no-action, wakes_per_hour up when the hourly cap deferred wakes on most days), each inside the kit's ranges with the signal tune command; then pass or fail for each of the three
  signal judge <key|o-id> --action "…" --class <class|none> --target <ref> --p <0..1> --undoable yes|no [--reason "…"]   supervisor: judge what a signal over the act bar calls for; the kit records it (a signal-judgment decision) and prints its route by the ladder (act, ask, ask with a default, wait, or covered by a record): it grants nothing, and the key is judged again once its S rises 0.1, on lines of the owner's, a sensor's or a check's
  signal explain <key|o-id> --reason "…" | --no-action "…" | --deferred ["…"]   supervisor: record a look at a signal. --reason answers its explanation, --no-action its answer too (why nothing is done); --deferred leaves the answer owed
  signal tune <production_sensors|salience> --to '<value as json>' --because "…" [--evidence <ids>] [--from-turn <u-id>]   supervisor: change one of your salience settings as a signal-tuning decision, from main's value to --to (the whole value), refused as merge would refuse it (the kit's ranges, the step, one change a week per value, the owner's hold; --from-turn: the owner's own turn in that Settings row's thread, at most 7 days old, cited once); prints the settings chore's edit
  signals --tuning [--json]   every signal-tuning decision: its key, each value from and to, the reason, the owner's turn it carries, and the act a merge carried it out with
  observe-metrics | observe-spend | orient [--json] | metrics [--since date] [--json]   (observe-metrics records spend lines too, and each ended week's learning record)
  ack <finding-kind> <subject> --reason r [--owner] [--next "<move>" --by <time>]   set a finding aside for finding_ack_hours (a merge commit: for good; a stuck move's: only with --next and --by, until then, at most 7 days)
  ask --acks "<finding-kind> <subject>" [--for-days 1-90] --question q --recommendation Yes|No   ask the owner to set a live finding aside: the kit writes the choices: Yes (those days, default 30), other lengths up to 90 days, Yes until it changes where the reminder can change, and No; only the owner's own pick (on the card, or their own terminal; never chat or a thread) sets it aside, for that long, ending early if its severity rises, its detail changes beyond its clock, it is gone for two ticks (Yes until it changes), or it is asked about again (ask --acks --new-because on a finding the owner's answer set aside ends that, unless the question is withdrawn)
  timeline <ticket-id> [--json]   the ticket and every log line, review and file that bears on it
  governance [--json]   the kit's governance and process files and the project's strategy, Self and exterior: title, last change, changed here
  self show   main's project/self.md, what the project is, printed as it is, either version; "not drafted yet" when main has none
  self check   the working tree's self.md against self@2 (a plain document; a fenced self block is refused), each part link on disk, its world first (its first ## section the world, with an Enterprise: line and a Scale: micro, mid or macro line), and the names rule; errors exit 1, warnings don't
  exterior show | exterior check   show: main's project/exterior.md, what the project relates to, printed as it is; check: the working tree's draft against exterior@2 (a version 1 block refused), its dated sources, and on a repo not known to be private the names rule (a heading of any form refused: one of level 3 to 6 not named whole, or a # or ## one holding a capitalised word but Exterior, or a link host, not named whole, in origin main's strategy or dependency names, or a # or ## or HTML one holding raw HTML, a character reference, an invisible or control character, a lone mark, ~~, [ or ], since a top-level heading must be plain text; each other capitalised word and link host held until named on the chore); errors exit 1
  knowledge [--status s] [--kind k] [--kit] | knowledge --for <ticket|feature|class> | knowledge add|set … [--kit [on|off]] (--kit: the supervisor's tag on its own entry, "this would hold for any project", for the box's operator; it grants nothing) [--for-owner --plain "<words>"] (a lesson that would change something the owner set waits for them, its plain line first; any other the supervisor keeps itself)
  search "<words>" [--type <log type>|doc]… [--since <date>] [--limit n] [--json]   what the project already wrote about it, best first, quoted as data (supervisor.md §6)
  problem [--all] | problem add --title t --severity n [--risk] [--threatens g…] [--signal <key|o-id>…] (the signals it answers: each a signal's key or an observation's id) | problem set <id> …`;
export const HELP_GOALS = `Goals and retros
  goal [list|check|show|forecast|add|set|order|decide|approve|status|reading|hand-check|hold|park-sessions|impact] …
  goal impact <g-id> <1-4> --rationale "…" [--confidence 0-1]   supervisor: how much the goal matters to the project, judged against project/strategy.md (4 the project depends on it, 3 moves a number the project watches, 2 worth having, 1 housekeeping); orders the Inbox, never the work
  goal set <g-id> --approved <qid> …   supervisor: apply an answered goal-change question to a goal past draft (one set per answer)
  goal order <g-id> <g-id> …   owner: put the goals in order, 1..n; the goals left out keep their order after them (a line per goal named and per goal left out that moves, one goal-order act)
  goal order [<g-id> …] --approved <qid>   supervisor: apply an answered goal-change --order question, exactly the order it proposed
  goal hand-check <g-id> --what "…" --steps "…" | --drop <o-id> --reason r   supervisor: a hand check owed to the goal-met question, never asked mid-goal; alone, lists the owed checks (supervisor.md §6)
  goal reading <g-id> --run | --approved <qid> | --value n   a reading by the measure's source: --run runs a repo check on main or a prod check; --approved records an owner goal's yes from its answered goal-met question; --value only for a goal with no source, or the owner's own (--owner)
  retro [--due | --print | --auto | close <date> --summary s --refs ids]
  duties [--json]   Upkeep's built-in duties (retro, research, kit-sync, sensors, prune): every, last run, next due, and state ok | due | overdue (by overdue_days); a research run is a merged spike whose slug starts research-; any role, the operator's included
  chore start <slug> [--what "…"] [--for <refs>] [--fresh] | chore adopt <slug> [--what "…"] [--for <refs>] | chore ask <slug> | chore drop <slug> --reason "…" [--approved <qid>] | chore pr <slug> --title t [--names-checked <word,…>]    a supervisor-written file (design, retro, architecture) and its PR; on a public or unknown repo it holds a self.md or exterior.md draft's unchecked names (capitalised words main's strategy.md and dependency files don't contain) until --names-checked names each, and an exterior.md naming an organisation or work main's strategy.md doesn't, which --names-checked never clears; chore start keeps an open branch's commits, refuses a dropped one unless --fresh, and records --what (the chore's title for the owner) and --for (the refs it serves: goal:<id>, or a thread's t-<id>, which must be in the log; a chore's goal is the first goal named, else upkeep); chore adopt records an existing branch; chore drop ends a chore and keeps its branch, and with --approved carries out a "Drop it" (close its PR first); chore ask puts a chore with no progress for chore_idle_days to the owner (land, keep or drop; default drop), only when its next move says so; a chore is bookkeeping (the log, a kit sync, an approved setting, a sensor, a mock revision for a thread), while code, design or content, work over an hour or two, or what a goal depends on is a ticket, and a chore that grows past that line becomes a ticket (metrics: chore-outgrown, chore_max_lines)`;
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
  recurring propose <name> (--json '<entry>' | --stop) --why "<plain words>" [--evidence <id>…] [--thread <t-id> [--turn <u-id>]]   supervisor: ask one recurring-edit question in plain words the kit writes from the entry (orient's Recurring candidates print a draft line); refused for a change the owner declined, unless asked in a thread they started after it citing their turn there, or after their recurring reopen
  recurring reopen <name> [--reason "<words>"]   the owner, in their own terminal: let the supervisor ask about a declined job again
  metrics raises recurring-landing-stalled (an answered recurring-edit not landed after 2 days of Upkeep running: recurring apply, chore pr recurring, merge --chore recurring --approved <qid>)
  metrics raises recurring-failing (a check failing fail_after runs in a row, no fix ticket), recurring-stale (not run in 3 intervals while wait runs), recurring-invalid (main's recurring.json doesn't read, breaks the shape, or is over the 100-runs-a-day cap), recurring-due and recurring-overdue (a chore due and not started, past its grace_days, high past twice them; neither raised while a fleet move holds Upkeep (drained or parked)) and recurring-stuck (a chore started grace_days ago and not finished); recurring run --due logs recurring-failed and recurring-recovered after each pass`;
export const HELP_LOG = `The log
  log [--type t] [--by w] [--id x] [--tail n] [--json] | log-check | log-sync [--dry-run] | history [<ticket-id>]
  failures [--since <iso>] [--json] [--hub]   owner actions the dashboard (--hub: the machine's hub) refused or failed, and failures its page reported (run/action-failures.jsonl), newest last: time, source, action, status, ids, error; never the owner's words; any role, the operator's included
  record <id> [--json]   one record's stored fields, who created it and who set each field | peek <kind> <id> --json | --mermaid   what a dashboard sidepeek shows beyond the data: history, its kind's details and, for a record in the loop (observation, signal, lesson, problem, decision, act, learning), its lineage; --mermaid prints the lineage as Mermaid text
  sensor status [--json] | sensor test <name> [--since t] | sensor poll [--due] [--name n] [--rollup-day d] [--json] (supervisor; wait runs it) | sensor series <name> [--range 24h|7d]   production sensors from settings
  sensor show <fingerprint> | sensor discover [--record] [--json] | sensor stream <name> (wait runs it) | sensor scrub < text   a cached event (untrusted), what production is and can be seen, a stream's collector, the scrubber
  sensor triage [--all] [--peek] [--json] | sensor ignore|unignore <fingerprint> --reason r [--owner] | sensor incident <fingerprint…> --title t | sensor incident <p-id> --add <fingerprint…>   what changed since the last triage, ignores, incidents (supervisor)
  remediate <action> --decision d-… [--to <release>]   run a reviewed remediation from settings (production-remediation; a rollback across a production migration needs the owner's own answer)`;
export const HELP_DASHBOARD = `Dashboard and releases
  dashboard [--port p] [--host h] | dashboard-data | notes <from-tag> [<to>] [--repo <link>]
  box-pins verify [--release vX.Y.Z] | check [--json] | bump --release vX.Y.Z [--dry-run]  (each [--dockerfile p])   in the kit's own checkout: the box image's tool pins in cloud/Dockerfile (Claude Code, claude-swap, ccswap, Codex, OpenCode, gh, ttyd, mise, uv). verify checks them and the release stamp offline; check says which are behind upstream (exit 1 stale, 3 some unknown, 0 none, 2 no file or one that doesn't verify); bump moves every tool not held (a "# hold: <reason>" line above its _VERSION ARG) to its latest, with sums from the downloaded assets (npm's own sha512 for Claude Code, Codex and OpenCode), and stamps the release. Of claude-swap only the top package is pinned: its dependencies resolve when the image is built; ccswap's list of packages and sums is written by hand
  box-pins installed   inside the box image: each tool's version, asked at its path in the image (never through PATH), against DEVTEAM_BOX_TOOLS
  hub [--release vX.Y.Z]   the machine's hub alone, on 127.0.0.1:4320, retrying while anything holds it; logs to ~/.devteam/hub-<port>.log (the box's boot runs it from the image's kit with the image's release)`;
/* helpSections end */
/* HELP end */
// What the box's operator may run: reads only (a test runs each and diffs the log and git status). A
// command that also writes is listed by its read forms, so `knowledge add` is refused like any write.
// recover, machine and operator-thread write, and are allowed by name below: bringing a supervisor
// back, the machine's digest, word to a supervisor and alert, and its own replies to the owner are
// what the operator's for (operator-thread holds each of its verbs to the owner or the operator).
// thread show and thread list let the operator debug a repo's owner and supervisor threads: neither
// stamps, picks up or caches anything for it (thread show --shot, which keeps a picture, is refused).
export const OPERATOR_READS = new Set(['search', 'status', 'moves', 'graph', 'ready', 'metrics', 'hello', 'settings', 'supervisor-session', 'prompt', 'validate', 'questions', 'next', 'unread', 'log', 'messages', 'knowledge', 'goal', 'goal list', 'goal show', 'fleet status', 'fleet host', 'trust', 'problem', 'sensor status', 'sensor series', 'peek', 'recurring list', 'recurring show', 'duties', 'failures', 'thread show', 'thread list']);
export const OPERATOR_SUBCOMMANDED = new Set(['fleet', 'goal', 'knowledge', 'problem', 'sensor', 'settings', 'unread', 'recurring', 'thread']);
/* commandGroups start */
// The commands that read the whole project and change nothing: one answer per git question, and each
// ticket's reviews read once, as a dashboard refresh has it (a status on a big project was thousands
// of git processes). A command that writes never runs this way.
export const GIT_READ_ONLY = new Set(['status', 'ready', 'metrics', 'graph', 'waits']);
export const COMMANDS_SETUP = {
  init: cmdInit, prompt: cmdPrompt, worker: () => makeSession('worker'), planner: () => makeSession('planner'), responder: cmdResponder, whoami: cmdWhoami, login: cmdLogin, logout: cmdLogout, hello: cmdHello, settings: cmdSettings,
};
export const COMMANDS_GRAPH = {
  feature: cmdFeature, ticket: cmdTicket, components: cmdComponents, link: cmdLink, links: cmdLinks, artifact: cmdArtifact, artifacts: cmdArtifacts, canvas: cmdCanvas, preview: cmdPreview, validate: cmdValidate, waves: cmdWaves, graph: cmdGraph, waits: cmdWaits, ready: cmdReady, status: cmdStatus, moves: cmdMoves, roadmap: cmdRoadmap,
};
export const COMMANDS_CHECKS = {
  'check-ticket': cmdCheckTicket, 'check-pr': cmdCheckPr, merge: cmdMerge, update: cmdUpdate, 'review-worktree': cmdReviewWorktree, package: cmdPackage,
};
export const COMMANDS_SESSIONS = {
  phase: cmdPhase, gate: cmdGate, selfcheck: cmdSelfcheck, 'test-proof': cmdTestProof, send: cmdSend, messages: cmdMessages, 'stop-ok': cmdStopOk, 'agent-here': cmdAgentHere, 'prune-scratch': cmdPruneScratch,
};
export const COMMANDS_DECIDE = {
  ask: cmdAsk, detail: cmdDetail, news: cmdNews, answer: cmdAnswer, unread: cmdUnread, thread: cmdThread, session: cmdSession, pane: cmdPane, 'owner-setting': cmdOwnerSetting, review: cmdReview, secret: cmdSecret, withdraw: cmdWithdraw, rate: cmdRate, next: cmdNext, questions: cmdQuestions, decide: cmdDecide, decisions: cmdDecisions, act: cmdAct, correct: cmdCorrect, repair: cmdRepair, trust: cmdTrust,
};
export const COMMANDS_OBSERVE = {
  observe: cmdObserve, 'observe-link': cmdObserveLink, 'observe-metrics': cmdObserveMetrics, 'observe-spend': cmdObserveSpend, orient: cmdOrient, metrics: cmdMetrics, ack: cmdAck, timeline: cmdTimeline, governance: cmdGovernance, self: cmdSelf, exterior: cmdExterior, knowledge: cmdKnowledge, search: cmdSearch, problem: cmdProblem, signals: cmdSignals, signal: cmdSignals,
};
export const COMMANDS_GOALS = {
  goal: cmdGoal, retro: cmdRetro, chore: cmdChore, duties: cmdDuties,
};
export const COMMANDS_LOG = {
  log: cmdLog, record: cmdRecord, failures: cmdFailures, peek: cmdPeek, sensor: cmdSensor, 'log-check': cmdLogCheck, remediate: cmdRemediate, 'accounts-tick': cmdAccountsTick, 'auto-start-tick': cmdAutoStartTick, 'supervisor-session': cmdSupervisorSession, 'supervisor-policy': cmdSupervisorPolicy, recover: cmdRecover, machine: cmdMachine, 'operator-thread': cmdOperatorThread, dispose: cmdDispose, 'log-sync': cmdLogSync, history: cmdHistory,
};
export const COMMANDS_HOLDS = {
  drain: cmdDrain, undrain: cmdUndrain, fleet: cmdFleet, handoff: cmdHandoff, wait: cmdWait,
};
export const COMMANDS_RECURRING = {
  recurring: cmdRecurring,
};
/* commandGroups end */
