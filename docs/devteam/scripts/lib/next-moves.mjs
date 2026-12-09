/* imports start */
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { CHORES } from './settings.mjs';
import { CLASS_WORDS } from './links.mjs';
import { DAY } from './base.mjs';
import { DONE_ELSEWHERE_WORDS } from './holds.mjs';
import { ENTRY } from './state.mjs';
import { ENVELOPE } from './log.mjs';
import { FILES_MAX } from './hub/operator.mjs';
import { GOAL_MET_CHECK_CHOICES } from './goals.mjs';
import { GOAL_MET_CHOICES } from './goals.mjs';
import { IMPACT_WORDS } from './log-sync.mjs';
import { LINK_KINDS } from './links.mjs';
import { OPERATOR_THREAD_ID } from './hub/operator.mjs';
import { OWNER_ASKABLE } from './settings.mjs';
import { PUBLIC_PROJECT } from './artifact-notes.mjs';
import { RUNG_PLAIN } from './links.mjs';
import { SETTINGS_DEFAULTS } from './state.mjs';
import { THREAD_TITLE_MAX } from './threads.mjs';
import { TURN_ENCODED_MAX } from './threads.mjs';
import { TURN_MAX } from './threads.mjs';
import { UNSAFE_TEXT } from './links.mjs';
import { WORKTREE } from './repos.mjs';
import { ackIndex } from './metrics.mjs';
import { ackSpent } from './metrics.mjs';
import { actAuthority } from './trust.mjs';
import { activeTickets } from './graph.mjs';
import { agentExited } from './panes.mjs';
import { allArtifacts } from './artifact-notes.mjs';
import { appendLog } from './log-sync.mjs';
import { asList } from './state.mjs';
import { autonomyData } from './scores.mjs';
import { awarenessData } from './scores.mjs';
import { backgroundWork } from './panes.mjs';
import { byTime } from './log-sync.mjs';
import { calls } from './log-sync.mjs';
import { canonical } from './settings.mjs';
import { cantStartCover } from './holds.mjs';
import { capOf } from './holds.mjs';
import { causeNow } from './orient.mjs';
import { changelogData } from './repos.mjs';
import { checkTicket } from './reviews.mjs';
import { choreDropNames } from './goals.mjs';
import { choreFacts } from './goals.mjs';
import { choreGoal } from './goals.mjs';
import { choreIdle } from './state.mjs';
import { choreTitle } from './goals.mjs';
import { choreToken } from './goals.mjs';
import { className } from './links.mjs';
import { collectMetrics } from './metrics.mjs';
import { collectRoadmap } from './goals.mjs';
import { command } from './state.mjs';
import { correctionOf } from './log-sync.mjs';
import { covered } from './observe.mjs';
import { criticalPath } from './graph.mjs';
import { currentMilestone } from './goals.mjs';
import { currentReadings } from './goals.mjs';
import { dateOnly } from './base.mjs';
import { decisionRecords } from './trust.mjs';
import { deriveStatus } from './panes.mjs';
import { die } from './base.mjs';
import { drainReason } from './fleet.mjs';
import { draining } from './fleet.mjs';
import { effectivePriorities } from './holds.mjs';
import { efficiencyData } from './metrics.mjs';
import { encodedBytes } from './threads.mjs';
import { exteriorDashboard } from './world-model.mjs';
import { exteriorDoc } from './world-model.mjs';
import { exteriorOnMain } from './world-model.mjs';
import { factGet } from './base.mjs';
import { factSet } from './base.mjs';
import { factsRepo } from './repos.mjs';
import { features } from './graph.mjs';
import { findCycle } from './graph.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { fleetMode } from './holds.mjs';
import { fleetOpInForce } from './holds.mjs';
import { freedAt } from './graph.mjs';
import { goalAtTarget } from './goals.mjs';
import { goalChangeProblem } from './log-sync.mjs';
import { goalCheck } from './goals.mjs';
import { goalFeatures } from './goals.mjs';
import { goalMetBasis } from './goals.mjs';
import { goalMode } from './holds.mjs';
import { goalReadings } from './goals.mjs';
import { goalView } from './goals.mjs';
import { graphShapeKept } from './holds.mjs';
import { handledMessages } from './log-sync.mjs';
import { heldByMap } from './questions.mjs';
import { heldPending } from './panes.mjs';
import { holdCauseWords } from './orient.mjs';
import { holdEnd } from './orient.mjs';
import { holdEndWords } from './orient.mjs';
import { holdView } from './holds.mjs';
import { homeRecordsRef } from './repos.mjs';
import { hostState } from './host.mjs';
import { hrefOf } from './lineage.mjs';
import { incidentDebt } from './observe.mjs';
import { incidentList } from './sensors.mjs';
import { incidentSeverity } from './sensors.mjs';
import { incidentView } from './sensors.mjs';
import { isActive } from './graph.mjs';
import { isHeld } from './graph.mjs';
import { isIncident } from './sensors.mjs';
import { isObj } from './canvas-command.mjs';
import { isRecordKeeping } from './chore-idle.mjs';
import { isUpkeep } from './holds.mjs';
import { json } from './base.mjs';
import { kitVersion } from './lineage.mjs';
import { ladder } from './links.mjs';
import { landedAt } from './graph.mjs';
import { landedSha } from './graph.mjs';
import { lastPhaseOf } from './fleet.mjs';
import { latestOwnerSetting } from './sessions.mjs';
import { latestPerTrack } from './reviews.mjs';
import { learningRecords } from './scores.mjs';
import { levels } from './graph.mjs';
import { lineFits } from './log-sync.mjs';
import { liveSessions } from './holds.mjs';
import { loadSettings } from './settings.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { logWriter } from './log.mjs';
import { mainCommitOf } from './repos.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { measureOf } from './goals.mjs';
import { memo } from './graph.mjs';
import { memoryFull } from './hub/operator.mjs';
import { mergeShaFor } from './repos.mjs';
import { mergedAt } from './repos.mjs';
import { notSchedulable } from './holds.mjs';
import { nowIso } from './base.mjs';
import { operatorSubjectProblem } from './hub/operator.mjs';
import { orientClusters } from './observe.mjs';
import { orientationDebt } from './observe.mjs';
import { out } from './base.mjs';
import { overlapsActive } from './holds.mjs';
import { ownerRuling } from './metrics.mjs';
import { paneBusy } from './panes.mjs';
import { paneWaiting } from './panes.mjs';
import { placeOf } from './lineage.mjs';
import { planners } from './panes.mjs';
import { plural } from './questions.mjs';
import { positional } from './state.mjs';
import { prOfMerge } from './repos.mjs';
import { previewHelloRow } from './previews.mjs';
import { previewProject } from './previews.mjs';
import { previewUpHere } from './previews.mjs';
import { projectInRepo } from './state.mjs';
import { publishRecords } from './artifact-notes.mjs';
import { publishedView } from './artifact-notes.mjs';
import { questions } from './log-sync.mjs';
import { rankQuestions } from './questions.mjs';
import { reached } from './goals.mjs';
import { readJson } from './base.mjs';
import { readLog } from './log-sync.mjs';
import { readMovesCache } from './remediation.mjs';
import { readPreviews } from './previews.mjs';
import { readText } from './base.mjs';
import { readyOrder } from './holds.mjs';
import { recordsHomeSetting } from './repos.mjs';
import { recordsInHome } from './repos.mjs';
import { recordsInHomeId } from './repos.mjs';
import { recurringChores } from './chores.mjs';
import { recurringDashboard } from './chores.mjs';
import { recurringFailures } from './chores.mjs';
import { redactClaimLinks } from './log-sync.mjs';
import { releaseOf } from './repos.mjs';
import { releasedIn } from './repos.mjs';
import { repo } from './repos.mjs';
import { repoOfTicketLink } from './repos.mjs';
import { resolveCommit } from './log-sync.mjs';
import { rest } from './state.mjs';
import { retroDue } from './chore-idle.mjs';
import { reviewReads } from './reviews.mjs';
import { rulingHolds } from './metrics.mjs';
import { runDir } from './state.mjs';
import { runPath } from './settings.mjs';
import { rungFor } from './trust.mjs';
import { sameAnswer } from './questions.mjs';
import { selfDashboard } from './self-model.mjs';
import { sensorFeed } from './sensors.mjs';
import { sensorIgnores } from './sensors.mjs';
import { sensorStatus } from './sensors.mjs';
import { sessionGoals } from './holds.mjs';
import { sessionSuspended } from './accounts.mjs';
import { setGitReadCache } from './base.mjs';
import { setLogCache } from './log-sync.mjs';
import { setReviewMemo } from './reviews.mjs';
import { settingsAll } from './settings.mjs';
import { settingsAt } from './settings.mjs';
import { settledByLanding } from './sessions.mjs';
import { sh } from './base.mjs';
import { sha256 } from './lens.mjs';
import { slug } from './base.mjs';
import { spawn } from 'node:child_process';
import { startsInFlight } from './hub/health-pool.mjs';
import { stoppedLaunch } from './graph.mjs';
import { suspendedHeldKey } from './accounts.mjs';
import { threadCounts } from './threads.mjs';
import { threadSessionSlots } from './responder.mjs';
import { ticketBranchRef } from './repos.mjs';
import { ticketGoals } from './holds.mjs';
import { ticketMode } from './holds.mjs';
import { ticketReviews } from './reviews.mjs';
import { tickets } from './graph.mjs';
import { tmuxSession } from './base.mjs';
import { trustTable } from './trust.mjs';
import { tryLock } from './log.mjs';
import { untrackedKitStarted } from './goals.mjs';
import { upkeepDays } from './chore-idle.mjs';
import { upkeepGoal } from './log-sync.mjs';
import { upkeepOrVirtual } from './holds.mjs';
import { waitCause } from './orient.mjs';
import { warn } from './base.mjs';
import { weekStartOf } from './scores.mjs';
import { weight } from './graph.mjs';
import { withClassName } from './links.mjs';
import { withOoda } from './questions.mjs';
import { within } from './recover.mjs';
import { workerState } from './graph.mjs';
import { workersActive } from './holds.mjs';
import { writeJson } from './base.mjs';
import { writeJsonAtomic } from './sensors.mjs';
import { writerClass } from './log.mjs';
/* imports end */
/* next-moves start */
// The next-move table. For every running goal, active ticket, planner and open chore branch, exactly
// one next move: what has to happen, who holds it and since when. Its rows (G goals, T tickets, P
// planners, C chores) are tried in order and the first that matches wins. The kit never makes a move
// itself; it names it.
//
// The contract next-move@1. A move is one object:
//   subject     "goal:<g-id>" | "ticket:<id>" | "planner:<feature>" | "chore:<slug>", and the waits goal's
//               "follow-up:<o-id>" (a put-off note), "thread:<t-id>" (a thread bound to work),
//               "answer:<q-id>" (an owner's answer to carry out), "duty:<name>" (a duty fallen due, e.g.
//               duty:retro) and "record:<id>" (a loop record: a corrected act, a trial with no outcome)
//   move        the row's key, kebab-case (e.g. ask-goal-met)
//   words       a plain sentence for the owner (e.g. "Ask you whether it is met")
//   holder      owner | supervisor | planner | worker | nobody
//   ref         null, or { kind, id, url }: kind q | m | ticket | goal | chore | pr | o | t | a; id the
//               question's, message's, ticket's, goal's or chore branch's id as a string, o a follow-up
//               observation's id, t a thread's id, a an act's id, or for a pr the PR number as an
//               integer; url the PR's URL on a pr ref, absent on every other kind
//   title       the subject's own title: the goal's, the ticket's, the planner's feature's, a chore's
//               --what or its tip commit's subject
//   since       ISO time the move began (never stored: each row names its source)
//   command     the supervisor's command for it, or null
//   covered_by  [ { kind, subject } ]: the findings that already cover it, subject a finding subject or
//               "*" (any subject); [] when none
//   quiet       null | hold | drain | queue: it waits on purpose (a park or let-go hold, a drain, the
//               queue for a slot or memory); shown, never raises a finding
//   via         null, or "ticket:<id>" | "planner:<feature>" | "goal:<g-id>" | "chore:<slug>": a copied
//               move (a goal's lead ticket's, planner's, chore's or plan_after goal's; a ticket's
//               dependency's); it shows its source's flag (a wait on tickets shows its line's: chain),
//               and findings are raised only on the source
//   flag        null | owed | stalled | none | waiting, set by age and holder (a covering finding never
//               clears it): owed when the supervisor holds it past next_move_owed_minutes; a chore with
//               no PR yet (C4) is never owed, it goes straight to stalled; C1b (Apply your answer: drop it), C2
//               (Land it or close it) and C2b (Ask the owner) are owed with or without a PR; a hold whose causes are all
//               done or whose date has gone by (T2b's release and review-hold, G3's) is owed at once;
//               stalled when unchanged past
//               next_move_stall_hours, whatever the holder; a merge line (T4b, mergeLines) is waiting while
//               tickets land and stalled when none has for 3 h; none for the rows with no next move (G20,
//               T14), held by nobody; null otherwise, and always null when quiet. Waiting is a valid
//               wait, never aged into stalled: a ticket hold (T2b's held), and a wait on tickets (T9,
//               and the goals that copy it) whose roots are all healthy (rootStuck); such a wait is
//               stalled, at once, only when a root is stuck, and a broken graph (T9b, T9c) is too
//   rung        0 | 1 | 2 on the age ladder: 0 fresh, 1 owed, 2 stuck (stalled, or its finding or a
//               covering finding on a subject of its own acked ack_budget times (default 3) on one
//               subject since `since`, moveAcked()); so an owed move is at
//               rung 1 or 2, a stalled one at 2, a quiet one stays 0; a stuck move's finding (its
//               move-stalled, or a cover on its own subject) is set aside only with ack --next and
//               --by, at most ACK_BY_MAX_DAYS ahead (stuckMoveOf)
//   chain       on a wait on tickets only (T9's waits-for-ticket, and a goal's copy of it), absent on
//               every other: { "ahead": the tickets in line before it, "depth": its longest line,
//               "roots": [ { "id", "move", "words", "holder", "stuck" } ] }: the tickets at the line's
//               end that wait on no other, each its own move, stuck by rootStuck()
//   chore       on a chore: move only (absent on every other): { branch: "chore-<slug>", ahead: the
//               commits main lacks, pr: null | { number, url }, for: [ the refs from chore start --for ],
//               goal: the first goal its --for refs name (goal:<id> or a bare goal id), else "upkeep";
//               goal is optional (kit-176): a move from an older kit has none, read as upkeep }
//   wait        on a ticket move whose hold names its causes (held_for) only, absent on every other:
//               { "causes": [ { "ref", "words", "state" } ], "until": null | "<YYYY-MM-DD>" }: each cause
//               as held_for gives it (ref), in words, and its state open | resolved | failed
//               (waitCause()); until the hold's held_until. A page shows what the hold waits on from it
//               without a second read
// Every field but chore, wait and chain is always present; ref, command, quiet, via and flag carry null,
// never go missing.
//
// Its five places:
//   1. moves --json: { "next_move": 1, "moves": [ … ] }
//   2. /api/data: next_moves, the same array
//   3. each goal view (goal show, goal list --json, /api/data ooda.goals[]): next_move, its own move or null;
//      goal show of the Upkeep goal isn't a goal view and has no next_move (chore moves carry its work)
//   4. the hub's cache, run/cache/next-moves.json: { "next_move": 1, "at": "<ISO>", "moves": [ … ] }, the
//      running goals' moves only (no chore moves)
//   5. hello's pulse.next: one move (the top flagged, else top-priority, running goal's), or null
// Additive changes keep @1; a renamed or removed field, or a changed meaning, bumps it. Fixtures:
// test/fixtures/next-moves/, and for the waits goal's additions (its subjects, ref kinds o, t and a, and
// wait) test/fixtures/waits/. via gains no values: the new rows copy moves from tickets and chores.
// The closed lists, one per line (test/next-moves.test.mjs reads them):
// values fields: subject | move | words | holder | ref | title | since | command | covered_by | quiet | via | flag | rung | chore | wait | chain
// values subject: goal: | ticket: | planner: | chore: | follow-up: | thread: | answer: | duty: | record:
// values holder: owner | supervisor | planner | worker | nobody
// values ref.kind: q | m | ticket | goal | chore | pr | o | t | a
// values quiet: null | hold | drain | queue
// values via: null | ticket: | planner: | goal: | chore:
// values flag: null | owed | stalled | none | waiting
// values rung: 0 | 1 | 2
// values chore: branch | ahead | pr | for | goal
// values wait.state: open | resolved | failed
export function nextMoves() {
  movesReadAt();
  return memo('next-moves', () => [...goalMovesNow(), ...ticketMoves().values(), ...planners().map(plannerMove), ...dutyMoves(), ...choreMoves()]);
}
// The chore rows (C), from the tick's chore facts (choreFacts; no forge call here, and no git but choreIdle.covered's one read), first match
// wins (designs/every-goal-always-has-a-next-move.md, "The chore rows (C)"):
//   C0 Upkeep held by a fleet move (park), and the chore isn't record-keeping (isRecordKeeping, which
//      merge --chore lands even then): quiet hold, since the hold. A drain move quiets no chore.
//   C1 an open owner question names it: approves or blocks chore-<slug> (a self-change or
//      exterior-change question approves exactly it, kit-138), a review question whose review.ref is
//      the branch, or the secrets question chore-secret-<n> posts for, still open: the owner's
//   C1b its last idle question (choreIdle) was answered "Drop it", or took that default, and no chore
//      drop has followed: "Apply your answer: drop it", the supervisor's, since the answer, ref the
//      question; command closing its open PR first, then chore drop --approved (which refuses while one
//      is open). It ends at that decision.
//   C2 every thread named in its --for (a thread in the log; one at least) resolved: "Land it or close
//      it", the supervisor's, since the latest resolve, ref that thread; command merge --chore with an
//      open PR, else chore pr, and chore drop beside it; owed as any supervisor move. A thread reopened
//      puts it back on C3 or C4.
//   C2b it would be C3 or C4, and it has had no progress for the idle wait (chore_idle_days, doubled
//      after each "Keep it", at most 30; an answer restarts it): "Ask the owner: land, keep or drop",
//      the supervisor's, since the wait ran out, command chore ask; owed with or without a PR. Not for a
//      record-keeping or job's chore (choreIdle.leftOut), a landing another finding names
//      (choreIdle.covered), or while chore-idle is on rung 1 (no default stands) or 3 (the supervisor
//      decides); and only for the longest idle, as many as chore_idle_open leaves room for.
//   C3 an open PR from the branch (forge git: its text in run/pr/): "Merge it", since the latest of the
//      PR's opening, the tip's commit and its last idle answer; ref the PR (forge git: the branch, as a chore ref)
//   C4 otherwise: "Open its PR", or with no PR list or one more than two ticks old "Open or merge its
//      PR"; since the latest of the tip's commit, its PR last closed unmerged, its drop undone and its last
//      idle answer.
//      Never owed (it may still be being written): it goes straight to stalled after a day.
// C2, C2b, C3 and C4 are covered by the findings that already name the chore's landing: owner-setting-unlanded
// (chore-settings) and recurring-landing-stalled (chore-recurring) on any subject, review-unlanded on
// an answered review question pinned to the branch, unanswered-message on an open message naming it,
// and untracked-work on branch:chore-<slug> while no chore-start names it (kit-178; not a record-keeping
// chore's). C0, C1 and C1b carry none.
// Each carries chore { branch, ahead, pr, for, goal }; title is choreTitle's: its
// chore-start's --what (not the kit's own words), else choreSubject's less "chore-<slug>: ".
export const choreMoves = () => memo('chore-moves', () => choreRows().map((r) => r.move));
// Each chore's row: { move, why, progress }: why it is not C2b's to ask about (null when it is), and when
// it last moved (chore ask reads both); C2b's row also carries sawPr, whether the tick saw its PR open,
// so chore ask refuses once that PR is gone (kit-1399)
export function choreRows() {
  return memo('chore-rows', () => {
    const c = choreFacts();
    if (!c) return [];
    const up = upkeepOrVirtual();
    const mode = goalMode(up);
    const hv = mode === 'park' || mode === 'let-go' ? holdView(up) : null;
    const tick = (Number(loadSettings().tick_minutes) > 0 ? Number(loadSettings().tick_minutes) : 15) * 60000;
    const prs = isObj(c.prs) && Array.isArray(c.prs.open) && Date.now() - Date.parse(c.prs.at) <= 2 * tick ? c.prs : null;
    const qs = questions();
    const open = qs.filter((q) => q.status === 'open').sort((a, b) => a.asked_at.localeCompare(b.asked_at));
    const replied = handledMessages();
    const msgs = logObjects('message').filter((m) => !['info', 'ruling', 'answer', 'addressed'].includes(m.kind) && !replied.has(m.id) && !settledByLanding(m));
    const starts = logObjects('act').filter((a) => a.class === 'chore-start' && !correctionOf(a)).sort((a, b) => a.created_at.localeCompare(b.created_at));
    const later = (...xs) => xs.filter((x) => typeof x === 'string' && !Number.isNaN(Date.parse(x))).map((x) => isoOf(Date.parse(x))).sort().at(-1);
    const idleRung = rungFor(choreIdle.CLASS);
    const rungWhy = idleRung === 2 ? null : idleRung === 3 ? 'chore-idle is on rung 3 (act and report): land it or drop it yourself' : `chore-idle is on rung ${idleRung ?? 'none'}, where a default never stands in for the owner`;
    const rows = c.open.filter((x) => isObj(x) && /^[a-z0-9][a-z0-9-]*$/.test(x.slug ?? '') && x.slug !== 'log' && !Number.isNaN(Date.parse(x.tip_at))).map((x) => {
      const { slug } = x;
      const branch = `chore-${slug}`;
      const rec = starts.filter((a) => a.refs?.[0] === branch).at(-1);
      const title = choreTitle(slug, rec, x.subject);
      const pr = prs ? prs.open.find((p) => p?.head === branch) ?? null : null;
      const chore = { branch, ahead: Number.isInteger(x.ahead) ? x.ahead : 0, pr: Number.isInteger(pr?.number) ? { number: pr.number, url: pr.url } : null, for: (rec?.refs ?? []).slice(1), goal: choreGoal((rec?.refs ?? []).slice(1)) };
      const at = (o, why, rest = {}) => ({ move: { ...newMove(`chore:${slug}`, title, o), chore }, why, ...rest });
      if (hv && !isRecordKeeping(slug)) return at({ move: 'held-with-upkeep', words: 'Held with Upkeep', holder: hv.by === 'owner' ? 'owner' : 'supervisor', quiet: 'hold', since: hv.since ?? x.tip_at }, 'it is held with Upkeep'); // C0
      const secret = (q) => (q.secrets ?? []).length > 0 && `secret-${String(q.id).split('-').slice(1, 3).join('-')}` === slug;
      const q = open.find((v) => (v.approves ?? []).includes(branch) || (v.blocks ?? []).includes(branch) || v.review?.ref === branch || secret(v));
      if (q) return at(askedMove(q), choreIdle.is(q) ? `${q.id} already asks about it` : `${q.id} is open on it: the owner holds it`); // C1
      // the last idle question the owner answered, or whose default was applied
      const idle = choreIdle.asked(branch, x.work_from).filter((v) => ['answered', 'defaulted'].includes(v.status));
      const last = choreIdle.last(branch, x.work_from);
      if (last && !choreIdle.movedOn(last, x.worked_at) && !choreIdle.citeGap(last, { cls: 'chore-drop', refs: [branch] })) return at({ move: 'apply-drop', words: 'Apply your answer: drop it', holder: 'supervisor', ref: qRef(last), since: last.answered_at, command: `${pr ? `${choreIdle.closePr(branch, chore.pr?.number)}, then ` : ''}chore drop ${slug} --approved ${last.id}` }, `${last.id} says drop it: carry that out`); // C1b
      const tok = choreToken(branch);
      const covered_by = [
        ...(slug === 'settings' ? [{ kind: 'owner-setting-unlanded', subject: '*' }] : []),
        ...(slug === 'recurring' ? [{ kind: 'recurring-landing-stalled', subject: '*' }] : []),
        ...qs.filter((v) => v.kind === 'review' && v.status === 'answered' && v.review?.ref === branch).map((v) => ({ kind: 'review-unlanded', subject: v.id })),
        ...msgs.filter((m) => tok.test(String(m.text ?? ''))).map((m) => ({ kind: 'unanswered-message', subject: m.id })),
        // no chore-start names it (kit-178): its untracked-work, high while a move lists it, stands in
        // for move-stalled until chore adopt writes the record; the kit's own records, and a chore the
        // kit started with a line of its own (a recurring run, the responder's draft), need none
        ...(!rec && !isRecordKeeping(slug) && !untrackedKitStarted(branch) ? [{ kind: 'untracked-work', subject: `branch:${branch}` }] : []),
      ];
      // C2 (kit-176): every thread its --for names (a thread in the log) resolved: land it or close it
      const threads = chore.for.map((r) => logGet(r)).filter((o) => o?.type === 'thread');
      if (threads.length && threads.every((o) => o.status === 'resolved')) {
        const done = threads.map((o) => ({ id: o.id, at: (o.updates ?? []).filter((u) => u.status === 'resolved').map((u) => u.at).sort().at(-1) ?? o.created_at })).sort((a, b) => a.at.localeCompare(b.at)).at(-1);
        const land = pr ? `merge --chore ${slug}` : `chore pr ${slug} --title "${title.replace(/(["\\$`])/g, '\\$1')}"`;
        return at({ move: 'land-or-close', words: 'Land it or close it', holder: 'supervisor', ref: { kind: 't', id: done.id }, since: done.at, command: `${land}, or chore drop ${slug} --reason "…"`, covered_by }, 'its thread is resolved: land it or close it'); // C2
      }
      const closed = prs ? prs.closed.filter((p) => p?.head === branch).map((p) => p.closed_at) : [];
      const progress = pr ? later(pr.opened_at, x.tip_at, x.worked_at) : later(x.tip_at, x.worked_at, ...closed, x.drop_undone_at);
      // (a default that new work outran restarts nothing: the work does)
      const since = later(progress, last && !choreIdle.movedOn(last, x.worked_at) ? last.answered_at : null);
      const keeps = idle.filter((v) => choreIdle.said(v, 'Keep it')).length;
      const due = isoOf(Date.parse(since) + Math.min(30, choreIdle.days() * 2 ** keeps) * choreIdle.DAY);
      const left = choreIdle.leftOut(slug);
      const cover = left || rungWhy || Date.now() <= Date.parse(due) ? null : choreIdle.covered(slug, x, covered_by);
      const dropped = logObjects('decision').some((d) => d.class === 'chore-drop' && d.created_at > c.at && !correctionOf(d) && choreDropNames(d, branch));
      const why = left ? `never asked about: ${left}` : dropped ? 'it was dropped since the last tick' : !x.work_from ? "the last tick didn't read when its work began, which says which answers are about it (run observe-metrics)" : rungWhy ?? (Date.now() <= Date.parse(due) ? `not idle long enough (asked about after ${due})` : cover ? `its landing is already named by ${cover}` : null);
      const rest = { progress, since, ask: () => at({ move: 'ask-idle', words: 'Ask the owner: land, keep or drop', holder: 'supervisor', since: due, command: `chore ask ${slug}`, covered_by }, null, { progress, sawPr: !!pr }) }; // C2b
      if (pr) return at({ move: 'merge-chore', words: 'Merge it', holder: 'supervisor', ref: chore.pr ? { kind: 'pr', id: pr.number, url: pr.url } : { kind: 'chore', id: branch }, since, command: `merge --chore ${slug}`, covered_by }, why, rest); // C3
      return at({ move: prs ? 'open-pr' : 'open-or-merge-pr', words: prs ? 'Open its PR' : 'Open or merge its PR', holder: 'supervisor', since, command: `chore pr ${slug} --title "${title.replace(/(["\\$`])/g, '\\$1')}"`, covered_by, neverOwed: true }, why, rest); // C4
    });
    // C2b goes to the longest idle first, as many as there is room for
    const room = Math.max(0, choreIdle.most() - open.filter(choreIdle.is).length);
    const turn = new Set(rows.filter((r) => r.ask && r.why === null).sort((a, b) => a.since.localeCompare(b.since) || a.move.subject.localeCompare(b.move.subject)).slice(0, room));
    return rows.map((r) => (turn.has(r) ? r.ask() : r.ask && r.why === null ? { ...r, why: choreIdle.most() === 0 ? 'idle questions are off (chore_idle_open is 0)' : `${plural(choreIdle.most(), 'idle question')} at most at once (chore_idle_open), the longest idle first` } : r));
  });
}
// The duty rows (D, designs/every-wait-names-its-cause-and-every-put.md): a duty fallen due is the
// supervisor's move from when it fell due, so the owed and stalled rules press it as they press a
// ticket. Without one a due retro showed only as a badge on the Retros tab, and on a busy fleet it
// waited for a quiet tick that never came. Each is quiet while a fleet move holds Upkeep: Upkeep starts nothing
// new then (upkeepAllows), so the duty waits on purpose.
//   D1 duty:retro: retroDue() says due; since its due_since; gone once `retro close` records it (the
//      only record the due date reads: a merged retro chore not yet closed still owes the close).
//   D2 duty:recurring:<name>: a supervisor's recurring chore due and not started, registered through an
//      answer (recurring start refuses any other: its recurring-due names registering it); since the
//      first slot it missed (its due_since); gone once `recurring start` logs its run. Never owed, only
//      stalled: its one wake, recurring-due and -overdue staying medium beside it. A worker's chore is a
//      ticket once started, with its own rows.
// A fleet move quiets them as it does the goal rows (a pause doesn't: Upkeep runs through it). Closing a drafted retro is finishing what was
// started, which retro close allows under any hold, so only a park or let-go quiets close-retro.
export function dutyMoves() {
  const mode = goalMode(upkeepOrVirtual());
  const quiet = mode === 'run' ? (draining() ? 'drain' : null) : mode === 'drain' ? 'drain' : 'hold';
  const res = [];
  const r = retroDue();
  if (r.due && r.due_since) {
    // a draft already written since the last retro (its chore worktree, or its chore merged) that no
    // retro close names: the move is to finish and close it. One begun before the retro fell due counts
    const closed = new Set(r.all.map((x) => x.file));
    const named = (d) => d && (!r.last || d >= dateOnly(r.last.at)) && !closed.has(`project/retros/${d}.md`);
    const wts = (() => { try { return fs.readdirSync(path.join(mainRoot, '.worktrees')); } catch { return []; } })();
    const drafts = [...wts, ...logObjects('act').filter((a) => a.class === 'merge-chore').map((a) => a.refs?.[0])]
      .map((x) => /^chore-retro-(\d{4}-\d{2}-\d{2})$/.exec(x ?? '')?.[1]).filter(named).sort();
    const d = drafts.at(-1);
    res.push(newMove('duty:retro', 'The retro', d
      ? { move: 'close-retro', words: `Finish the retro of ${d} and close it: ${r.reasons[0]}`, holder: 'supervisor', since: r.due_since, command: `retro close ${d} --summary "…" --refs <ids>`, quiet: quiet === 'hold' ? 'hold' : null }
      : { move: 'hold-retro', words: `Hold the retro: ${r.reasons[0]}`, holder: 'supervisor', since: r.due_since, command: 'retro', quiet }));
  }
  if (projectInRepo && mainRef()) {
    const RC = recurringChores;
    const l = RC.list();
    for (const { name, entry } of l.problem ? [] : l.chores.filter((c) => c.entry.by === 'supervisor')) {
      const st = RC.state(name, entry);
      if (!st?.due || !recurringFailures.registered(name, entry)) continue;
      res.push(newMove(`duty:recurring:${name}`, entry.title, { move: 'start-recurring', words: `Start the chore: ${entry.title}`, holder: 'supervisor', since: st.due_since, command: `recurring start ${name}`, neverOwed: true, quiet }));
    }
  }
  return res;
}
// The two thresholds, as numbers: a setting that isn't a number of zero or more counts as its default.
export const moveSetting = (key) => { const v = loadSettings()[key]; return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : SETTINGS_DEFAULTS[key]; };
export const isoOf = (t) => new Date(t).toISOString();
// A move's flag and rung, by its holder and age alone: none for no next move, nothing while quiet,
// stalled past next_move_stall_hours whoever holds it, owed past next_move_owed_minutes when the
// supervisor does. Rung 2 from acks (moveAcked) is newMove's.
export function moveFlag(m) {
  if (m.quiet) return { flag: null, rung: 0 };
  // a valid wait (a hold, a place in line behind healthy roots) is never aged into stalled
  // (a cached merge line is stopped 3 h after its clock: a supervisor that runs no metrics lands nothing)
  if (m.flag === 'waiting') return m.move === 'merge-line' && Date.now() - Date.parse(m.since) > MERGE_LINE_STOPPED_MS ? { flag: 'stalled', rung: 2 } : { flag: 'waiting', rung: 0 };
  // stalled at once (T9b, T9c, a line behind a stuck root) stays stalled when read back from the cache
  if (m.flag === 'stalled') return { flag: 'stalled', rung: 2 };
  if (m.holder === 'nobody') return { flag: 'none', rung: 0 };
  const age = Date.now() - Date.parse(m.since);
  if (age > moveSetting('next_move_stall_hours') * 3600000) return { flag: 'stalled', rung: 2 };
  if (m.holder === 'supervisor' && age > moveSetting('next_move_owed_minutes') * 60000) return { flag: 'owed', rung: 1 };
  return { flag: null, rung: 0 };
}
export function newMove(subject, title, o) {
  const m = { subject, move: o.move, words: o.words, holder: o.holder, ref: o.ref ?? null, title, since: isoOf(o.since), command: o.command ?? null, covered_by: o.covered_by ?? [], quiet: o.quiet ?? null, via: null, flag: null, rung: 0 };
  const f = moveFlag(m);
  // a row that is never owed (T2b) is only ever stalled; one whose wait is over (a hold's end: its
  // causes done or its date gone by) is owed at once, not after next_move_owed_minutes
  if (o.owedNow && m.holder === 'supervisor' && !f.flag) Object.assign(m, { flag: 'owed', rung: 1 });
  else Object.assign(m, o.neverOwed && f.flag === 'owed' ? { flag: null, rung: 0 } : f);
  // a valid wait is waiting however old (T2b's hold); a broken graph (T9b, T9c) is stuck at once
  if (!m.quiet && o.waiting) Object.assign(m, { flag: 'waiting', rung: 0 });
  if (!m.quiet && o.stalledNow) Object.assign(m, { flag: 'stalled', rung: 2 });
  // an owed move whose finding has been acked through the budget is stuck, as a stalled one is
  if (m.rung === 1 && moveAcked(m)) m.rung = 2;
  return m;
}
// Rung 2 from acks: the move's own finding (move-owed or move-stalled on its subject) or a covering
// finding on a subject of its own (not "*") set aside ack_budget times since the move began.
export function moveAcked(m) {
  const { acksOf } = ackIndex();
  const since = Date.parse(m.since);
  const own = `${m.subject} ${m.move}:${m.ref?.id ?? ''}`;
  const subjects = [`move-owed ${own}`, `move-stalled ${own}`, ...(m.covered_by ?? []).filter((c) => c.subject !== '*').map((c) => `${c.kind} ${c.subject}`)];
  return subjects.some((x) => ackSpent((acksOf.get(x) ?? []).filter((t) => t >= since).length, moveSetting('ack_budget')));
}
// A copied move: its source's holder, since, flag and rung (and what it is, unless the row says),
// on this subject, via the source. Never its wait: that is the held ticket's own (next-move@1).
export const copiedMove = (subject, title, src, o = {}) => { const { wait, ...rest } = src; return { ...rest, ...o, subject, title, via: src.subject }; };
// Waiting or stalled (one rule, wherever a wait shows). A move that waits on tickets is resolved down
// to its roots: the tickets in its line that wait on no other (in flight, held, asking the owner,
// ready, or stuck). It is waiting while every root is healthy, and stalled only when one is stuck:
// its own move stalled or with no next move, or owed where the move says it is broken (a worker
// exited, gone or parked to resume, a hold past its date or whose causes ended, a broken edge, T9b,
// or a cycle, T9c), or a worker in flight silent past stale_after_minutes. A root only owed (a start
// with a free slot, a word, a merge) keeps its line waiting until it stalls; its own finding names it. A root waiting on the owner (T3, P1) is a known
// wait, never stuck: the question names it.
export function rootStuck(m, stale = false) {
  if (stale) return true;
  if (!m || m.quiet || m.holder === 'owner') return !m;
  if (m.flag === 'stalled' || m.flag === 'none') return true;
  // owed only (a start, a word, a merge not yet given) keeps the line waiting until it stalls; a
  // move that says the root is broken is stuck at once: a worker to resume, a hold that has ended
  return m.flag === 'owed' && ['resume', 'resume-worker', 'release', 'review-hold', 'fix-dependency', 'break-cycle'].includes(m.move);
}
// A wait's move from its line ({ ahead: Set of ids, depth, roots: Map id -> { id, m, stuck } }):
// a copy of its lead root's move (a stuck one first, then the oldest), waiting at rung 0 or stalled
// at rung 2, never quiet (waiting is the calm state), with chain: { ahead: how many tickets are in
// line before it, depth: the longest line, roots: [ { id, move, words, holder, stuck } ] }.
export function waitMove(subject, title, ch, o) {
  const roots = [...ch.roots.values()].sort((a, b) => b.stuck - a.stuck || a.m.since.localeCompare(b.m.since) || a.id.localeCompare(b.id));
  if (!roots.length) return newMove(subject, title, { move: 'no-next-move', words: 'No next move: what it waits on has none', holder: 'nobody', since: o.since });
  const stuck = roots.filter((r) => r.stuck);
  const n = ch.ahead.size;
  const lower = (w) => `${w.charAt(0).toLowerCase()}${w.slice(1)}`;
  const one = (r) => `${r.id} (${lower(r.m.words)})`;
  const ahead = `${n} ticket${n === 1 ? '' : 's'} ahead`;
  const words = stuck.length ? `Stalled behind ${one(stuck[0])}${stuck.length > 1 ? ` and ${stuck.length - 1} more stuck` : ''}: ${ahead}`
    : `Waiting in line: ${ahead}, root ${one(roots[0])}${roots.length > 1 ? ` and ${roots.length - 1} more` : ''}`;
  const chain = { ahead: n, depth: ch.depth, roots: roots.map((r) => ({ id: r.id, move: r.m.move, words: r.m.words, holder: r.m.holder, stuck: r.stuck })) };
  return { ...copiedMove(subject, title, roots[0].m, { move: 'waits-for-ticket', words, ...o, chain }), quiet: null, flag: stuck.length ? 'stalled' : 'waiting', rung: stuck.length ? 2 : 0 };
}
// The cycles in a dependency graph (Map id -> [ids it depends on]): every id in a strongly connected
// component with a cycle (two or more ids, or one on itself) maps to { key: the component's least id,
// cycle: one cycle through the key, the key first and last }. Tarjan's, without recursion.
export function depCycles(g) {
  const index = new Map(), low = new Map(), on = new Set(), stack = [], out = new Map();
  let n = 0;
  for (const start of g.keys()) {
    if (index.has(start)) continue;
    const work = [[start, 0]];
    index.set(start, n); low.set(start, n); n++; stack.push(start); on.add(start);
    while (work.length) {
      const top = work.at(-1);
      const [v, i] = top;
      const ds = (g.get(v) ?? []).filter((d) => g.has(d));
      if (i < ds.length) {
        top[1]++;
        const d = ds[i];
        if (!index.has(d)) { index.set(d, n); low.set(d, n); n++; stack.push(d); on.add(d); work.push([d, 0]); }
        else if (on.has(d)) low.set(v, Math.min(low.get(v), index.get(d)));
        continue;
      }
      work.pop();
      if (work.length) { const u = work.at(-1)[0]; low.set(u, Math.min(low.get(u), low.get(v))); }
      if (low.get(v) !== index.get(v)) continue;
      const comp = [];
      for (let x; x !== v;) { x = stack.pop(); on.delete(x); comp.push(x); }
      if (comp.length === 1 && !(g.get(v) ?? []).includes(v)) continue;
      const inC = new Set(comp);
      const key = [...comp].sort()[0];
      // the shortest way round from the key back to it, inside the component
      const prev = new Map();
      const q = [key];
      let end = null;
      for (let k = 0; k < q.length && !end; k++) for (const d of g.get(q[k]) ?? []) {
        if (!inC.has(d)) continue;
        if (d === key) { end = q[k]; break; }
        if (!prev.has(d)) { prev.set(d, q[k]); q.push(d); }
      }
      const path = [key];
      for (let x = end; x !== key; x = prev.get(x)) path.splice(1, 0, x);
      path.push(key);
      for (const x of comp) out.set(x, { key, cycle: path });
    }
  }
  return out;
}
export const qRef = (q) => ({ kind: 'q', id: q.id });
// an open owner question is a known wait that names it: waiting, never stalled (owner-question-waiting
// is its reminder)
export const askedMove = (q) => ({ move: 'answer-question', words: `Answer: ${q.question}`, holder: 'owner', ref: qRef(q), since: q.asked_at, covered_by: [{ kind: 'owner-question-waiting', subject: q.id }], waiting: true });
export const PLANNING_COVER = [{ kind: 'idle-planning', subject: '*' }, { kind: 'memory-full', subject: '*' }];
// goal-at-target's quiet rule: a goal-met question about the goal open, or one answered after this
// reading, or a No about the same value and basis, which stands until the value moves or the goal
// changes. collectMetrics' finding and the goal rows (G12) both ask it.
export function goalAtTargetQuiet(g, r, qs = questions()) {
  const basis = goalMetBasis(g);
  // "A hand check failed" (kit-1363) is quiet only for readings before it: one taken since the fix asks again
  return qs.some((q) => q.class === 'goal-met' && q.goal === g.id && (q.status === 'open' || (q.status === 'answered' && (sameAnswer(q.answer, GOAL_MET_CHECK_CHOICES[2].label) ? r.created_at <= q.answered_at : q.asked_at > r.created_at || (q.met?.basis === basis && q.met?.reading?.value === r.measure.value && !sameAnswer(q.answer, GOAL_MET_CHOICES[0].label))))));
}
// A goal whose design waits on another goal's (plan_after) waits while that one is a draft (a goal
// let go, or one that doesn't exist, holds nothing back).
export const planAfterBlockers = (g) => (g.plan_after ?? []).filter((d) => logGet(d.goal)?.type === 'goal' && (logGet(d.goal).status ?? 'draft') === 'draft');
// A ready goal whose current milestone has a precondition no feature covers (or no feature at all).
export function needsFeatures(g, c = goalCheck(g)) {
  return g.status === 'ready' && c.coverage.some((x) => x.includes('has no feature') || x.startsWith('no feature names'));
}
// The goals that need planning with nobody planning them: a fully defined draft goal with no open
// question, or a ready goal that needsFeatures, with no planner on it, running, and waiting on no
// other goal's design; highest priority first. full: the planner slots are all taken (plannerSlots):
// a planner with a window, or one whose whole tmux session is missing (a reboot: every planner is
// windowless until recovery relaunches it, so it still holds its slot). A plan branch whose window
// alone is gone, in a session that is up, runs nothing: counted, it filled max_active_planners and
// queued every unplanned goal quietly behind dead branches (planner-gone speaks for those). A
// suspended planner (suspend_idle_minutes) keeps its slot: it comes back on the next line sent to it.
export const plannerSlots = (ps) => ps.filter((p) => p.window || plannerDown(p)?.sessionUp === false || (!plannerDown(p) && sessionSuspended(`plan-${p.feature}`))).length;
export function idlePlanningGoals(ps = planners()) {
  const busy = new Set(ps.flatMap((p) => p.goals));
  const waiting = logObjects('goal').filter((g) => {
    if (busy.has(g.id) || ['met', 'abandoned'].includes(g.status) || planAfterBlockers(g).length || goalMode(g) !== 'run') return false;
    const c = goalCheck(g);
    if ((g.status ?? 'draft') === 'draft') return !c.definition.length && !questions().some((q) => q.goal === g.id && q.status === 'open');
    return needsFeatures(g, c);
  }).sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));
  const cap = loadSettings().max_active_planners;
  return { waiting, cap, full: cap != null && plannerSlots(ps) >= cap };
}
// G4b: the owner's goal-change answers on goal g that goal set --approved would take (answered with
// its recommendation, carrying a change; goalChangeProblem) and nobody has carried out: no goal
// update cites it (--approved), and no decision or act does (approved_by), as goal set --approved
// refuses. Nor replaced: a later such answer on the goal that sets every field it sets, or the
// owner's own goal update after it that sets any of them (their newer word on it; goal set
// --approved can only apply a change whole). A later No replaces nothing. First answered, first,
// so applied in turn a later answer's fields win.
export function goalChangesUnapplied(g, qs = questions()) {
  const cited = memo('goal-change-cited', () => new Set([...(readLog().byType.get('goal') ?? []).flatMap((x) => x.updates.map((u) => u.approved)), ...calls().map((a) => a.approved_by)].filter((x) => typeof x === 'string')));
  const taken = qs.filter((q) => q.class === 'goal-change' && q.goal === g.id && isObj(q.change) && Object.keys(q.change).length && !goalChangeProblem(logGet(q.id), g.id, q.id)).sort((a, b) => a.answered_at.localeCompare(b.answered_at));
  const owners = (g.updates ?? []).filter((u) => writerClass(u.by) === 'owner');
  const keys = (q) => Object.keys(q.change);
  const overtaken = (q) => owners.some((u) => u.at > q.answered_at && keys(q).some((k) => k in u));
  return taken.filter((q) => !cited.has(q.id)
    && !taken.some((p) => p.answered_at > q.answered_at && keys(q).every((k) => k in p.change))
    && !overtaken(q));
}
// G4c: the latest owner-action-failed observation (runMeasureCheck's, the supervisor's line) naming
// the goal's open goal-met question met, while no reading by the goal's check has been taken since.
export function failedOwnerYes(g, met) {
  const o = logObjects('observation').filter((x) => x.kind === 'owner-action-failed' && x.created_by === 'supervisor' && x.subject === g.id && (x.refs ?? []).includes(met.id)).sort(byTime).at(-1);
  return o && !goalReadings(g.id).some((r) => r.created_at > o.created_at) ? o : null;
}
// The goal rows, G1 to G20, first match wins (designs/every-goal-always-has-a-next-move.md). G16
// takes the lead ticket's move, or with no open ticket the oldest open chore
// started --for the goal (kit-293's chore rows).
export function goalMovesNow() {
  const qs = questions();
  const ps = planners();
  const pMoves = new Map(ps.map((p) => [p.feature, plannerMove(p)]));
  const idle = idlePlanningGoals(ps);
  let memFull;
  const queued = () => idle.full || !!(memFull ??= memoryFull());
  const goals = logObjects('goal').filter((g) => !isUpkeep(g));
  const done = new Map();
  const visiting = new Set();
  const moveOf = (g) => {
    if (!done.has(g.id)) { visiting.add(g.id); done.set(g.id, goalRow(g)); visiting.delete(g.id); }
    return done.get(g.id);
  };
  // the plan_after chain from g comes back to g
  const loops = (g) => { const seen = new Set(); const walk = (x) => planAfterBlockers(x).some((d) => d.goal === g.id || (!seen.has(d.goal) && (seen.add(d.goal), walk(logGet(d.goal))))); return walk(g); };
  function goalRow(g) {
    const status = g.status ?? 'draft';
    const id = g.id;
    const title = g.title ?? id;
    const at = (o) => newMove(`goal:${id}`, title, o);
    const lastChange = (g.updates ?? []).at(-1)?.at ?? g.created_at;
    // the log's schema allows draft, ready, met and abandoned only (a line off it isn't folded), so
    // what isn't met or abandoned is draft or ready
    if (['met', 'abandoned'].includes(status)) return null; // G1
    const mode = goalMode(g);
    if (mode !== 'run') {
      const hv = holdView(g);
      const holder = hv.by === 'owner' ? 'owner' : 'supervisor';
      if (mode === 'park' || mode === 'let-go') return at({ move: mode === 'park' ? 'parked' : 'let-go', words: mode === 'let-go' ? 'Let go' : holder === 'owner' ? 'Parked by you' : 'Parked', holder, quiet: 'hold', since: hv.since ?? lastChange }); // G2
      if (hv.state === 'drained') {
        // a drain that names what it waits on ends as a ticket hold does (T2b): its causes done, or its date gone by
        const e = holdEnd(g.hold_for, g.hold_until, hv.since);
        const command = holder === 'supervisor' ? `goal hold ${id} run --reason "…"` : null;
        if (e) return at({ move: e.move, words: holdEndWords(e), holder, since: e.since, command, owedNow: true }); // G3, its causes ended or its date gone by
        return at({ move: 'draining', words: 'Draining: nothing new starts', holder, quiet: 'drain', since: hv.since ?? lastChange }); // G3
      }
    }
    // a fleet drain (the drain act, draining()) with nothing of the goal's running
    const fleetDrain = mode === 'run' ? draining() : null;
    if (fleetDrain && !liveSessions().some((x) => sessionGoals(x.name).some((y) => y.id === id))) return at({ move: 'draining', words: 'Draining: nothing new starts', holder: 'supervisor', quiet: 'drain', since: fleetDrain.created_at }); // G3, a fleet drain
    const carry = goalChangesUnapplied(g, qs)[0];
    if (carry) return at({ move: 'apply-answer', words: `Apply your answer: ${carry.question}`, holder: 'supervisor', ref: qRef(carry), since: carry.answered_at, command: `goal set ${id} --approved ${carry.id}` }); // G4b
    const open = qs.filter((q) => q.goal === id && q.status === 'open').sort((a, b) => a.asked_at.localeCompare(b.asked_at));
    const met = open.find((q) => q.class === 'goal-met');
    const failed = met ? failedOwnerYes(g, met) : null;
    if (failed) return at({ move: 'fix-measure-check', words: "Fix the measure's check", holder: 'supervisor', ref: qRef(met), since: failed.created_at, command: `goal reading ${id} --run` }); // G4c
    if (met) return at({ ...askedMove(met), move: 'answer-goal-met', words: 'Answer: is it met?' }); // G4
    // the owner's "A hand check failed" (kit-1363) is the supervisor's to fix, until a ticket of its
    // features, a chore started for it or (repo, prod) a reading comes after it; a goal-met question
    // asked since is G4's while open, and the latest answer once answered
    const lastMet = qs.filter((q) => q.class === 'goal-met' && q.goal === id && q.status === 'answered').sort((a, b) => a.answered_at.localeCompare(b.answered_at)).at(-1);
    const fixFrom = lastMet && sameAnswer(lastMet.answer, GOAL_MET_CHECK_CHOICES[2].label) ? lastMet.answered_at : null;
    if (fixFrom && ![...tickets().values()].some((t) => goalFeatures(id).includes(t.feature) && t.created_at > fixFrom)
      && !logObjects('act').some((a) => a.class === 'chore-start' && !correctionOf(a) && a.created_at > fixFrom && (a.refs ?? []).includes(`goal:${id}`))
      && !(['repo', 'prod'].includes(measureOf(g).source) && goalReadings(id).some((x) => x.created_at > fixFrom))) {
      const note = String(lastMet.answer).split(' — ').slice(1).join(' — ').trim();
      return at({ move: 'fix-hand-check', words: `Fix what your hand check found: ${note || 'see your answer'}`, holder: 'supervisor', ref: qRef(lastMet), since: fixFrom, command: null }); // G4d
    }
    const draft = status === 'draft';
    if (draft && open.length) return at(askedMove(open[0])); // G5
    if (draft && goalCheck(g).definition.length) return at({ move: 'ask-definition', words: "Ask you what's missing from its definition", holder: 'supervisor', since: lastChange, command: `ask --kind goal-definition --goal ${id} --question "…"` }); // G6
    const mineP = ps.filter((p) => p.goals.includes(id)).sort((a, b) => b.waiting_on_supervisor.length - a.waiting_on_supervisor.length || a.feature.localeCompare(b.feature))[0];
    const verdict = (g.updates ?? []).filter((u) => u.decision).at(-1);
    if (draft && !mineP && verdict?.decision.verdict === 'refine') return at({ move: 'rework-design', words: 'Rework the design with your notes', holder: 'supervisor', since: verdict.at, command: `planner <feature> --goal ${id}` }); // G7
    if (mineP) return copiedMove(`goal:${id}`, title, pMoves.get(mineP.feature)); // G8 (its move is P2), G9
    if (draft) {
      const ahead = planAfterBlockers(g);
      if (ahead.length) {
        if (loops(g)) return at({ move: 'break-plan-after-loop', words: 'Break the plan_after loop', holder: 'supervisor', since: lastChange, command: `goal set ${id} --plan-after <g-id> --reason "…"` }); // G10, a loop
        const a = logGet(ahead[0].goal);
        const src = visiting.has(a.id) ? null : moveOf(a);
        if (src) return copiedMove(`goal:${id}`, title, src, { move: 'waits-for-goal', words: `Waits for ${a.title ?? a.id}'s design`, ref: { kind: 'goal', id: a.id } }); // G10
      }
      // since it became defined: its last change, or the baseline reading that completed it
      const defined = [lastChange, currentReadings(id)[0]?.created_at].filter(Boolean).sort().at(-1);
      return at({ move: 'start-planner', words: 'Start a planner', holder: 'supervisor', quiet: queued() ? 'queue' : null, since: defined, command: `planner <feature> --goal ${id}`, covered_by: PLANNING_COVER }); // G11
    }
    // ready
    const r = goalAtTarget(g);
    const ask = `ask --class goal-met --goal ${id} --recommendation yes`;
    if (r && !goalAtTargetQuiet(g, r, qs)) return at({ move: 'ask-goal-met', words: 'Ask you whether it is met', holder: 'supervisor', since: r.created_at, command: ask, covered_by: [{ kind: 'goal-at-target', subject: id }] }); // G12
    const feats = goalFeatures(id);
    const ts = [...tickets().values()].filter((t) => isActive(t) && feats.includes(t.feature)).sort((a, b) => a.created_at.localeCompare(b.created_at));
    const allMerged = ts.length > 0 && ts.every((t) => landedSha(t.id));
    // the last merge or close: evidence older than your last answer or reading still ends in a new question
    const lastMerge = allMerged ? isoOf(Math.max(...ts.map((t) => freedAt(t.id) ?? 0))) : null;
    const m = measureOf(g);
    // a goal-met question withdrawn (or defaulted) since the merge asked nothing: it is asked again.
    // An answered one counts by when it was answered: one asked while the last ticket was in flight
    // and answered after it merged judged the merged work (a No there is G18's, not a re-ask).
    if (allMerged && m.source === 'owner' && !qs.some((q) => q.class === 'goal-met' && q.goal === id && ['open', 'answered'].includes(q.status) && (q.status === 'answered' ? q.answered_at : q.asked_at) > lastMerge)) return at({ move: 'ask-goal-met', words: 'Ask you whether it is met', holder: 'supervisor', since: lastMerge, command: ask, covered_by: [{ kind: 'goal-work-merged', subject: id }] }); // G13
    if (needsFeatures(g)) return at({ move: 'plan-next-features', words: 'Plan the next features', holder: 'supervisor', quiet: mode === 'drain' || fleetDrain ? 'drain' : queued() ? 'queue' : null, since: milestoneSince(g), command: `planner <feature> --goal ${id}`, covered_by: PLANNING_COVER }); // G14
    const bare = feats.find((f) => !ts.some((t) => t.feature === f));
    if (bare) return at({ move: 'plan-tickets', words: `Plan the tickets for ${features().get(bare).title ?? bare}`, holder: 'supervisor', since: features().get(bare).created_at, command: `planner ${bare} --goal ${id}` }); // G15
    const lead = leadTicketMove(ts.filter((t) => !landedSha(t.id)));
    if (lead) return copiedMove(`goal:${id}`, title, lead); // G16
    // with no open ticket, the oldest open chore started --for it (its move has no chore of the goal's)
    const forIt = choreMoves().filter((c) => c.chore.for.some((r) => r === `goal:${id}` || r === id)).sort((a, b) => a.since.localeCompare(b.since) || a.subject.localeCompare(b.subject))[0];
    if (forIt) { const { chore, ...src } = forIt; return copiedMove(`goal:${id}`, title, src); } // G16, a chore
    const read = ['repo', 'prod'].includes(m.source);
    const readings = goalReadings(id);
    const last = readings.at(-1) ?? null;
    if (read && !readings.some((x) => x.created_at > lastMerge)) return at({ move: 'take-reading', words: 'Take a reading', holder: 'supervisor', since: lastMerge, command: `goal reading ${id} --run` }); // G17
    const change = open.find((q) => q.class === 'goal-change' && isObj(q.change) && ('measure' in q.change || 'milestones' in q.change));
    if (change) return at(askedMove(change)); // G17b
    const no = qs.filter((q) => q.class === 'goal-met' && q.goal === id && q.status === 'answered').sort((a, b) => a.answered_at.localeCompare(b.answered_at)).at(-1);
    if (no && !sameAnswer(no.answer, GOAL_MET_CHOICES[0].label)) {
      const note = String(no.answer).includes(' — ') ? String(no.answer).split(' — ').slice(1).join(' — ').trim() : '';
      if (!ts.some((t) => t.created_at > no.answered_at)) return at({ move: 're-plan-after-no', words: `Re-plan: you said it isn't met yet${note ? ` (${note})` : ''}`, holder: 'supervisor', since: no.answered_at }); // G18
      if (read && lastMerge > no.answered_at && last && no.met?.basis === goalMetBasis(g) && no.met?.reading?.value === last.measure.value) return at({ move: 're-plan-or-change-measure', words: "Work merged since your No and the measure hasn't moved: re-plan, or propose a change to the measure", holder: 'supervisor', since: lastMerge, command: `ask --class goal-change --goal ${id} --change '{"measure": …}' --question "…" --recommendation "…"` }); // G18b
    }
    if (last && (currentMilestone(g) || !reached(g, m.target, last.measure.value))) return at({ move: 're-plan-measure-short', words: "Re-plan: the work merged but the measure didn't move enough", holder: 'supervisor', since: last.created_at }); // G19
    return at({ move: 'no-next-move', words: 'No next move', holder: 'nobody', since: lastChange }); // G20
  }
  return goals.map(moveOf).filter(Boolean);
}
// When a ready goal's current milestone became current: the first reading that reached the one
// before it, else the owner's approval, else when the goal was written.
export function milestoneSince(g) {
  const cur = currentMilestone(g);
  const approved = (g.updates ?? []).filter((u) => u.decision?.verdict === 'approve' || u.status === 'ready').at(-1)?.at ?? g.created_at;
  if (!cur || cur.n === 1) return approved;
  const prev = g.milestones[cur.n - 2];
  return goalReadings(g.id).find((r) => r.created_at >= approved && reached(g, prev.target, r.measure.value))?.created_at ?? approved;
}
// A ticket's last sign: its worker's newest line, else its own line's last change.
export function ticketSince(t) {
  const lines = memo('lines-by', () => { const m = new Map(); for (const l of readLog().lines) if (l.at && l.by) m.set(l.by, l.at > (m.get(l.by) ?? '') ? l.at : m.get(l.by)); return m; });
  return lines.get(t.id) ?? (t.updates ?? []).at(-1)?.at ?? t.created_at;
}
// The first line of a writer's current phase run: walking back over its phase lines (oldest first),
// the first with the last line's `to` after one with another (liveness pings repeat the same to).
export function phaseRunStart(phases) {
  const last = phases.at(-1);
  if (!last) return null;
  let i = phases.length - 1;
  while (i > 0 && phases[i - 1].to === last.to) i--;
  return phases[i];
}
// A ticket's phase in words, for the worker's move (T8).
export const PHASE_WORDS = Object.freeze({ starting: 'Starting', spec: 'Writing the spec', plan: 'Writing the plan', contract: 'Landing the contract', build: 'Building', verify: 'Verifying', 'final-review': 'In final review' });
// The open messages that ask for a reply, oldest first per session: from it, or about its ticket
// (idsAwaitingReply's rule: not info, ruling or answer; no message or question re it; not settled
// by a landing).
export const openAsks = () => memo('open-asks', () => {
  const msgs = logObjects('message');
  const replied = new Set([...msgs, ...logObjects('question')].map((m) => m.re).filter(Boolean));
  return msgs.filter((x) => !['info', 'ruling', 'answer'].includes(x.kind) && !replied.has(x.id) && !settledByLanding(x)).sort(byTime);
});
export function openAsksBy() {
  return memo('open-asks-by', () => {
    const by = new Map();
    for (const m of openAsks()) for (const who of [m.created_by, m.ticket]) if (who && !by.has(who)) by.set(who, m);
    return by;
  });
}
// When a ticket's finals approved it, if they approve its branch now by check-ticket's own review test,
// at its local tip and at origin's; else null. { first: when every track first approved it, which
// nothing later restarts; oks: each approval since the last CHANGES }, by the author date of the commit
// that added the record, or its committer date or now if earlier. Kept per tip and kit release in the
// git facts, a yes for that release and a no until main moves, so only a new tip costs git calls. Merge never
// reads it: it runs the whole check again.
export function finalsHold(t) {
  const { id } = t;
  const R = factsRepo(id);
  if (!R?.commonDir) return null;
  const rec = recordsHomeSetting(t) && homeRecordsRef(id) ? resolveCommit(homeRecordsRef(id)) : null;
  const main = R.mainLog()[0]?.sha ?? '';
  const at = (sha) => {
    // the kit's release is in the key, so a release that tightens the check asks again
    const k = `f\0${loadSettings().upstream_base ?? ''}\0${R.commonDir}\0${id}\0${t.risk}\0${sha}\0${rec ?? ''}`;
    const kept = factGet(k);
    if (kept?.oks || kept === main) return kept.oks ? kept : null;
    const H = recordsInHome(t, { at: sha });
    const v = checkTicket(id, { sha, finals: true, inHome: H, ...(H ? { records: rec } : {}) }).length ? null : approvedAt(H ? repo('home') : R, H ? rec : sha);
    factSet(k, v ?? main);
    return v;
  };
  const approvedAt = (G, sha) => {
    const added = new Map();
    let d;
    // newest first, so a record keeps the date it was first added. Its date is the least of the author
    // date, the committer date and now: a rebase or cherry-pick only moves the committer date later, and
    // a future date (clock skew, GIT_AUTHOR_DATE, a hand edit) would hide a stopped line and delay the exit.
    const now = Date.now();
    for (const l of (G.git(['log', '-m', '--no-renames', '--diff-filter=A', '--format=@%aI %cI', '--name-only', sha, `^${G.mainRef()}`, '--', `:(top)${G.projectRel}/tickets/${id}/reviews`]) ?? '').split('\n')) if (l.startsWith('@')) d = Math.min(now, ...l.slice(1).split(' ').map((x) => Date.parse(x) || now)); else if (l) added.set(path.basename(l), d);
    const finals = ticketReviews(id, { ref: sha, repo: G, inHome: G !== R }).filter((r) => r.stage === 'final' && added.has(r.file)).sort((a, b) => added.get(a.file) - added.get(b.file) || a.pass - b.pass);
    let first = null, oks = [];
    finals.forEach((r, i) => {
      const latest = latestPerTrack(finals.slice(0, i + 1), 'final');
      if (r.verdict !== 'APPROVE') oks = [];
      else if (latest.every((x) => x.verdict === 'APPROVE') && new Set(latest.map((x) => x.reviewer).filter(Boolean)).size >= (t.risk === 'high' ? 2 : 1)) { oks.push(added.get(r.file)); first ??= added.get(r.file); }
    });
    return oks.length ? { first, oks } : null;
  };
  const tips = [...new Set(['heads', 'remotes/origin'].map((r) => R.resolveCommit(`refs/${r}/ticket/${id}`)).filter(Boolean))].map(at);
  return tips.every(Boolean) ? tips[0] ?? null : null;
}
// The merge line of each code repo: the tickets its supervisor can merge, each waiting its turn
// (owner, 2026-12-03: stalled means stuck or broken only). In line: the finals approve its head
// (finalsHold), its phase is awaiting-word or final-review, and it has no other open ask, owner
// question, hold or parked goal, nor a ruling since its last approval or merge-request (none is needed).
// By id: { repo, n, of, landed, clock, stopped, lead }: its place, by its first approval or request
// since the last CHANGES or ruling; the repo's last ticket landing; clock, the later of that and the
// lead's (the oldest's) start. Two or more in line are stopped MERGE_LINE_STOPPED_MS after the clock.
// Past next_move_stall_hours from its first approval ever a ticket leaves, however fast the line moves.
export const MERGE_LINE_STOPPED_MS = 3 * 3600000;
export function mergeLines() {
  return memo('merge-lines', () => {
    const now = Date.now();
    const openQs = questions().filter((q) => q.status === 'open');
    const told = logObjects('message').filter((m) => m.kind === 'ruling' || m.kind === 'merge-request');
    const lines = new Map();
    for (const t of tickets().values()) {
      const { id } = t;
      if (!isActive(t) || isHeld(t) || !['awaiting-word', 'final-review'].includes(workerState(id)?.phase) || landedSha(id) || ['park', 'let-go'].includes(ticketMode(t))) continue;
      if (openQs.some((q) => q.ticket === id || (q.blocks ?? []).includes(id)) || openAsks().some((m) => m.kind !== 'merge-request' && [m.created_by, m.ticket].includes(id))) continue;
      const ok = finalsHold(t);
      if (!ok || now - ok.first > moveSetting('next_move_stall_hours') * 3600000) continue;
      const times = (kind, who) => told.filter((m) => m.kind === kind && m[who] === id).map((m) => Date.parse(m.created_at));
      const ruled = Math.max(0, ...times('ruling', 'to'));
      const at = Math.min(...[...ok.oks, ...times('merge-request', 'created_by')].filter((x) => x >= ok.oks[0] && x > ruled));
      const name = repoOfTicketLink(t);
      if (Number.isFinite(at)) lines.set(name, [...(lines.get(name) ?? []), { id, at }]);
    }
    const res = new Map();
    for (const [name, ms] of lines) {
      ms.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
      const landed = Math.max(0, ...[...tickets().values()].filter((t) => repoOfTicketLink(t) === name).map((t) => mainCommitOf(repo(name), mergeShaFor(t.id))?.at ?? 0));
      const clock = Math.max(landed, ms[0].at);
      ms.forEach((m, i) => res.set(m.id, { repo: name === 'home' ? loadSettings().project ?? 'home' : name, n: i + 1, of: ms.length, landed, clock, stopped: ms.length > 1 && now - clock > MERGE_LINE_STOPPED_MS, lead: ms[0].id }));
    }
    return res;
  });
}
// The ticket rows, T1 to T14 (T4b after T4, T9c after T2, T2b after T3, T9b before T9), first match wins: one move
// per active, unmerged ticket, by id (designs/every-goal-always-has-a-next-move.md). A ticket waiting
// on dependencies copies its line's lead root's move (T9, via; waitMove), waiting or stalled; one
// with a dependency that doesn't exist or was closed unmerged has its own move to fix it (T9b), and
// the least id of a dependency cycle one to break it (T9c), both stalled at once.
export function ticketMoves() {
  return memo('ticket-moves', () => {
    const ts = tickets();
    const s = loadSettings();
    const openQs = questions().filter((q) => q.status === 'open').sort((a, b) => a.asked_at.localeCompare(b.asked_at));
    const asks = openAsksBy();
    const fleetDrain = draining();
    // a worker start in flight counts as running, as ready counts it
    const { active: activeIds, starting: startingIds } = workersActive(ts);
    let memFull;
    // when a slot last freed: the latest merge of any ticket, or the latest park
    let freed;
    const slotFreed = () => (freed ??= Math.max(0, ...[...ts.keys()].map((id) => mergedAt(id) ?? 0), ...logObjects('phase').filter((p) => p.to === 'parked' && writerClass(p.created_by) !== 'planner').map((p) => Date.parse(p.created_at) || 0)));
    // when it became ready: the later of its line and its dependencies' latest merge (or close as
    // done elsewhere: its evidence may be days older than the close that freed it)
    const readySince = (t) => Math.max(Date.parse(t.created_at) || 0, ...(t.depends_on ?? []).map((d) => freedAt(d) ?? 0));
    const done = new Map();
    const visiting = new Set();
    const moveOf = (t) => {
      if (!done.has(t.id)) { visiting.add(t.id); done.set(t.id, ticketRow(t)); visiting.delete(t.id); }
      return done.get(t.id);
    };
    // the open graph: each active, unmerged ticket's unmerged dependencies that are themselves open
    // (a missing or closed one is T9b's), and its cycles (depCycles)
    const openDeps = (t) => (t.depends_on ?? []).filter((d) => !landedSha(d));
    const cyc = depCycles(new Map([...ts.values()].filter((t) => isActive(t) && !landedSha(t.id)).map((t) => [t.id, openDeps(t).filter((d) => ts.get(d) && isActive(ts.get(d)))])));
    // a waiting ticket's line (T9): { ahead, depth, roots }; and the workers in flight gone silent
    const chains = new Map();
    const stale = new Set();
    function ticketRow(t) {
      const id = t.id;
      const title = t.title ?? id;
      const at = (o) => newMove(`ticket:${id}`, title, o);
      if (!isActive(t) || landedSha(id)) return null; // T1
      // a dependency cycle never moves, whatever its goals' park (unparking can't free it): its least id holds the one move that names it, stuck at once
      const loop = cyc.get(id);
      if (loop?.key === id) return at({ move: 'break-cycle', words: `Break the dependency cycle: ${loop.cycle.join(' → ')}`, holder: 'supervisor', ref: { kind: 'ticket', id: loop.cycle[1] }, since: loop.cycle.map((x) => (ts.get(x).updates ?? []).at(-1)?.at ?? ts.get(x).created_at).sort().at(-1), command: `ticket set ${id} --json '{"depends_on": […]}'`, stalledNow: true }); // T9c
      const mode = ticketMode(t);
      if (mode === 'park' || mode === 'let-go') {
        const g = ticketGoals(t).find((x) => ['park', 'let-go'].includes(goalMode(x)));
        const hv = g ? holdView(g) : null;
        return at({ move: 'held-by-goal', words: `Held: ${hv?.reason ?? (mode === 'let-go' ? 'its goal is let go' : 'its goal is parked')}`, holder: hv?.by === 'owner' ? 'owner' : 'supervisor', quiet: 'hold', since: hv?.since ?? (t.updates ?? []).at(-1)?.at ?? t.created_at }); // T2
      }
      const q = openQs.find((x) => x.ticket === id || (x.blocks ?? []).includes(id));
      if (q) return at({ ...askedMove(q), covered_by: [{ kind: 'blocked-on-owner', subject: id }, { kind: 'owner-question-waiting', subject: q.id }] }); // T3
      if (isHeld(t)) {
        const heldAt = (t.updates ?? []).filter((u) => typeof u.held === 'string' && u.held.trim()).at(-1)?.at ?? t.created_at;
        // what the hold waits on and its review date (next-move@1's wait), each cause in its state now
        // (causeNow), so moveFindings can tell a hold past its --until from one still in its window
        const causes = (Array.isArray(t.held_for) ? t.held_for : []).filter((c) => typeof c === 'string' && c.trim());
        const wait = causes.length ? { causes: causes.map((ref) => ({ ref, words: holdCauseWords(ref), state: causeNow(ref, heldAt)?.state ?? 'open' })), until: typeof t.held_until === 'string' && t.held_until ? t.held_until : null } : null;
        // a hold ends when what it waits on does, or when its date goes by: then it is owed at once
        const e = holdEnd(t.held_for, t.held_until, heldAt);
        const m = e ? at({ move: e.move, words: holdEndWords(e), holder: 'supervisor', since: e.since, command: `ticket release ${id}`, owedNow: true }) // T2b, its causes ended or its date gone by
          // held with words that say its work is done elsewhere: a hold never ends in a merge, so the
          // move is the close (held-done-elsewhere's), never a release that starts the work again
          : DONE_ELSEWHERE_WORDS.test(t.held) ? at({ move: 'held', words: `Held as done elsewhere: ${t.held.trim()}. Close it with its evidence (its dependents then go on), or release it if part is still to build`, holder: 'supervisor', since: heldAt, command: `ticket done-elsewhere ${id} --commit <sha> | --pr <n> --reason "…"`, covered_by: [{ kind: 'held-done-elsewhere', subject: id }], waiting: true })
          : at({ move: 'held', words: `Held: ${t.held.trim()}. Release it, or ask`, holder: 'supervisor', since: heldAt, command: `ticket release ${id} --reason "…"`, waiting: true }); // T2b, a valid wait: waiting, never stalled
        if (wait) m.wait = wait;
        return m;
      }
      const w = workerState(id);
      const phase = w?.phase ?? null;
      const run = w?.phase_started_at ?? null;
      const msg = asks.get(id);
      if (['done', 'merging'].includes(phase)) return at({ move: 'merge-it', words: 'Merge it', holder: 'supervisor', since: run, command: `merge ${id}` }); // T4
      // A worker whose window is gone, or whose agent exited, receives nothing: a word or an answer
      // for it waits until it is resumed, and a phase in flight is held by nobody (T8b).
      // (paneWaiting reads the pane once, and that read is what agentExited reports.)
      const down = !phase ? null : (paneWaiting(id), agentExited(id)) ? 'its agent exited' : windowGone(id) ? 'its window is gone' : null;
      // a suspended worker (suspend_idle_minutes) needs nothing special: the line sent to it resumes it
      const asleep = down === 'its window is gone' && sessionSuspended(id);
      const resumeFirst = asleep ? '; it is suspended, and the line you send resumes it' : down ? `; resume it first, ${down}` : '';
      const line = mergeLines().get(id);
      if (line) {
        const fix = down && !asleep ? `; ${down}: resume it first if it needs a fix` : '';
        const o = { move: 'merge-line', holder: 'supervisor', since: line.clock, command: `merge ${id}` };
        if (line.of === 1) return at({ ...o, move: 'merge-it', words: `Merge it: its final reviews approve it${fix}` }); // T4b, alone in line
        if (!line.stopped) return at({ ...o, words: `Waiting to merge: ${line.n} of ${line.of} approved in ${line.repo}${fix}`, waiting: true }); // T4b, a valid wait
        if (line.lead !== id) return copiedMove(`ticket:${id}`, title, moveOf(ts.get(line.lead)));
        return at({ ...o, words: `${line.of} approved tickets wait to merge in ${line.repo} and none has landed for ${Math.floor((Date.now() - line.clock) / 3600000)} h${fix}`, stalledNow: true }); // T4b, stopped: said once, on the oldest
      }
      if (phase === 'awaiting-word') return at({ move: 'give-word', words: `Give the word, or merge${resumeFirst}`, holder: 'supervisor', since: run, command: `send ${id} "…" --kind ruling${msg ? ` --re ${msg.id}` : ''}`, covered_by: [{ kind: 'waiting-on-supervisor', subject: id }] }); // T5
      const depOpen = (t.depends_on ?? []).find((d) => !landedSha(d));
      if (msg || (phase === 'blocked' && !depOpen)) return at({ move: 'answer-message', words: `Answer its message${resumeFirst}`, holder: 'supervisor', ref: msg ? { kind: 'm', id: msg.id } : null, since: msg ? msg.created_at : run, command: `send ${id} "…" --kind ruling${msg ? ` --re ${msg.id}` : ''}`, covered_by: [{ kind: 'blocked', subject: id }, { kind: 'blocked-without-question', subject: id }, ...(msg ? [{ kind: 'unanswered-message', subject: msg.id }] : [])] }); // T6
      // parked under a running goal: owed a resume, a dependency open or not (plan-ahead specs and
      // plans beside it), so a stuck root, never a place in line
      if (phase === 'parked' && ['run', 'drain'].includes(mode) && !fleetDrain) return at({ move: 'resume', words: 'Resume it', holder: 'supervisor', since: run, command: `worker ${id} --resume`, covered_by: [{ kind: 'parked-under-run', subject: id }] }); // T7
      // an Upkeep chore ticket runs a recurring job: recurring-stuck on that job covers its move too
      const job = t.feature === CHORES ? recurringChores.refJob(id) : null;
      const stuck = job ? [{ kind: 'recurring-stuck', subject: `recurring:${job}` }] : [];
      const notStarted = !phase || (phase === 'starting' && stoppedLaunch(id));
      // suspended in a working phase and owed nothing now (its owner question answered): a line resumes it
      if (phase in PHASE_WORDS && !notStarted && asleep && !heldPending(suspendedHeldKey(id))) return at({ move: 'send-next-step', words: 'Send it its next step (suspended: the line you send resumes it)', holder: 'supervisor', since: w.last_seen, command: `send ${id} "…"` }); // T8b, suspended
      if (phase in PHASE_WORDS && !notStarted && down && !asleep) return at({ move: 'resume-worker', words: `Resume the worker (${down})`, holder: 'supervisor', since: w.last_seen, command: `worker ${id} --resume` }); // T8b, uncovered: move-owed and move-stalled reach it
      // silent past stale_after_minutes (stale-worker's rule): a root that is stuck, not one in line
      // (background work of its own, up to background_work_max_hours, is working: backgroundWork)
      if (phase in PHASE_WORDS && !notStarted && w.minutes_silent > (s.stale_after_minutes ?? SETTINGS_DEFAULTS.stale_after_minutes) && !(sessionSuspended(id) && heldPending(suspendedHeldKey(id))) && !backgroundWork(id, w.minutes_silent, s)) stale.add(id);
      if (phase in PHASE_WORDS && !notStarted) return at({ move: phase === 'final-review' ? 'final-review' : phase, words: PHASE_WORDS[phase], holder: 'worker', since: run, covered_by: [...['stale-worker', 'agent-exited', 'blocked-prompt'].map((kind) => ({ kind, subject: id })), ...stuck] }); // T8
      if ((notStarted || phase === 'blocked') && depOpen) {
        const since = isoOf(readySince(t));
        const open = openDeps(t);
        const bad = open.filter((d) => !ts.get(d) || !isActive(ts.get(d)));
        if (bad.length) return at({ move: 'fix-dependency', words: `Fix its dependency: ${bad.map((d) => (ts.get(d) ? `${d} was closed unmerged (superseded by ${ts.get(d).superseded_by})` : `${d} doesn't exist`)).join('; ')}`, holder: 'supervisor', ref: { kind: 'ticket', id: bad[0] }, since, command: `ticket set ${id} --json '{"depends_on": […]}'`, stalledNow: true }); // T9b
        // the line: every open dependency down to its roots, the tickets that don't wait on one (a
        // dependency in a cycle stands for its cycle's least id, whose move names the cycle)
        const ch = { ahead: new Set(), depth: 0, roots: new Map() };
        for (const d0 of open) {
          const d = cyc.get(d0) && cyc.get(d0).key !== id ? cyc.get(d0).key : d0;
          const m = visiting.has(d) ? null : moveOf(ts.get(d));
          ch.ahead.add(d);
          const sub = chains.get(d);
          if (sub) {
            for (const x of sub.ahead) ch.ahead.add(x);
            for (const [k, r] of sub.roots) ch.roots.set(k, r);
            ch.depth = Math.max(ch.depth, sub.depth + 1);
          } else if (m) {
            ch.roots.set(d, { id: d, m, stuck: rootStuck(m, stale.has(d)) });
            ch.depth = Math.max(ch.depth, 1);
          }
        }
        chains.set(id, ch);
        return waitMove(`ticket:${id}`, title, ch, { ref: { kind: 'ticket', id: depOpen }, since }); // T9
      }
      if (notStarted) {
        const why = notSchedulable(t);
        if (why && why !== 'parked') return at({ move: 'cant-start', words: `Can't start: ${why}`, holder: 'supervisor', since: readySince(t), covered_by: cantStartCover(t, why) }); // T10
      }
      const goalDrain = mode === 'drain' ? ticketGoals(t).find((x) => goalMode(x) === 'drain') : null;
      if ((notStarted && (goalDrain || fleetDrain)) || (phase === 'parked' && fleetDrain)) {
        const hv = goalDrain && !fleetDrain ? holdView(goalDrain) : null;
        return at({ move: 'draining', words: 'Draining: it starts after', holder: hv?.by === 'owner' ? 'owner' : 'supervisor', quiet: 'drain', since: hv?.since ?? fleetDrain?.created_at ?? readySince(t) }); // T11
      }
      // its worker is setting up (run/starting): running, as ready counts it, never "Start a worker"
      if (notStarted && startingIds.includes(id)) return at({ move: 'starting', words: `${PHASE_WORDS.starting}: its worker is setting up`, holder: 'worker', since: Math.min(Date.now(), ...startsInFlight().filter((f) => f.id === id).map((f) => f.at)) }); // T12a
      if (notStarted && mode === 'run') {
        const since = readySince(t);
        const overlap = overlapsActive(t, activeIds, ts);
        if (overlap.length) return at({ move: 'waits-for-slot', words: `Waits for ${overlap[0]}`, holder: 'supervisor', quiet: 'queue', since }); // T12, touches overlap
        const cap = capOf(s.max_active_tickets) + (t.kind === 'fix' ? (s.incident_slots ?? 0) : 0);
        const inComponent = activeIds.filter((x) => ts.get(x)?.component === t.component).length;
        if (activeIds.length + threadSessionSlots() >= cap || inComponent >= capOf(s.max_active_per_component) || (memFull ??= !!memoryFull(s))) return at({ move: 'waits-for-slot', words: 'Waits for a worker slot', holder: 'supervisor', quiet: 'queue', since }); // T12
        return at({ move: 'start-worker', words: 'Start a worker', holder: 'supervisor', since: Math.max(since, slotFreed()), command: `worker ${id}`, covered_by: [{ kind: 'idle-capacity', subject: '*' }, ...stuck] }); // T13
      }
      return at({ move: 'no-next-move', words: 'No next move', holder: 'nobody', since: ticketSince(t) }); // T14
    }
    for (const t of ts.values()) moveOf(t);
    return new Map([...done].filter(([, m]) => m));
  });
}
// A ready goal's lead ticket's move (G16), from its open tickets (oldest first): one the supervisor
// holds (it owes something), else one the owner holds, else the furthest along in flight (T8), else
// the first ready (T12, T13) in ready's order, else the first not yet ready. Quiet moves hold
// nothing up, so they lead only when nothing else is there; ties go to the oldest move.
export const PHASE_RANK = ['starting', 'spec', 'plan', 'contract', 'build', 'verify', 'final-review'];
export function leadTicketMove(open) {
  const all = ticketMoves();
  const ms = open.map((t) => all.get(t.id)).filter(Boolean);
  const oldest = (xs) => xs.sort((a, b) => a.since.localeCompare(b.since))[0];
  // a valid wait (waiting) holds nothing up, as a quiet move doesn't; a stalled line leads after the
  // moves the owner or supervisor hold
  const loud = ms.filter((m) => !m.quiet && m.flag !== 'waiting');
  const idOf = (m) => m.subject.slice('ticket:'.length);
  return oldest(loud.filter((m) => m.holder === 'supervisor'))
    ?? oldest(loud.filter((m) => m.holder === 'owner'))
    ?? oldest(loud.filter((m) => m.via && m.flag === 'stalled'))
    ?? loud.filter((m) => !m.via && m.holder === 'worker').sort((a, b) => PHASE_RANK.indexOf(b.move) - PHASE_RANK.indexOf(a.move) || a.since.localeCompare(b.since))[0]
    ?? ((prio) => ms.filter((m) => ['start-worker', 'waits-for-slot'].includes(m.move)).map((m) => ({ m, kind: tickets().get(idOf(m))?.kind, severity: 0, priority: prio.get(idOf(m))?.priority })).sort(readyOrder)[0]?.m)(effectivePriorities(tickets()))
    ?? oldest(ms.filter((m) => m.flag === 'waiting'))
    ?? ms[0] ?? null;
}
// One move on a line: who holds it, what, how long, and owed, stalled or quiet.
export const moveLine = (m) => `${m.holder}  ${m.words}  ${moveAge(m.since)}${m.flag === 'none' ? '  no move' : m.flag ? `  ${m.flag}` : ''}${m.quiet ? `  (${m.quiet})` : ''}`;
// Why a planner in flight is not alive, or null: the finding metrics raises for it (agent-exited,
// planner-gone, stale-planner) and the words its move uses. Parked stopped on purpose; one at a
// prompt waits on that prompt (blocked-prompt); one whose pane shows it at work is thinking, not
// stale. sessionUp is false when the whole tmux session is missing, not just its window: a reboot,
// which the relaunch brings back (sessionsToRelaunch).
export function plannerDown(p) {
  if (p.parked || p.waiting) return null;
  // suspended while it waits (suspend_idle_minutes): down on purpose for as long as what it waits on
  // is open or a line is held to wake it; after that its window is simply gone, and planner-gone says so
  if (!p.window && sessionSuspended(`plan-${p.feature}`) && (p.waiting_on_supervisor.length || p.waiting_on_owner.length || heldPending(suspendedHeldKey(`plan-${p.feature}`)))) return null;
  if (/no agent is running|has exited/.test(p.problem ?? '')) return { kind: 'agent-exited', why: 'its agent exited', sessionUp: true };
  if (!p.window) return { kind: 'planner-gone', why: 'its window is gone', sessionUp: /^no tmux window/.test(p.problem ?? '') };
  if (!p.waiting_on_supervisor.length && !p.waiting_on_owner.length && p.minutes_silent > loadSettings().stale_after_minutes && !paneBusy(`plan-${p.feature}`)) return { kind: 'stale-planner', why: `silent ${p.minutes_silent} min`, sessionUp: true };
  return null;
}
// The tmux session's window names, once per process (null when tmux or the session isn't there:
// unknown), and whether a window is gone from a session that is up.
export const tmuxWindowNames = () => memo('tmux-window-names', () => { const l = sh('tmux', ['list-windows', '-t', `=${tmuxSession()}`, '-F', '#W']); return l === null ? null : new Set(l.split('\n').filter(Boolean)); });
export const windowGone = (name) => { const names = tmuxWindowNames(); return names !== null && !names.has(name); };
// The planner rows, P1 to P4.
export function plannerMove(p) {
  const by = `plan-${p.feature}`;
  const at = (o) => newMove(`planner:${p.feature}`, p.title ?? p.feature, o);
  const q = p.waiting_on_owner.map((id) => questions().find((x) => x.id === id)).filter(Boolean).sort((a, b) => a.asked_at.localeCompare(b.asked_at))[0];
  if (q) return at(askedMove(q)); // P1
  const msg = p.waiting_on_supervisor[0];
  if (msg) return at({ move: 'answer-planner', words: `Answer the planner: ${msg.kind}`, holder: 'supervisor', ref: { kind: 'm', id: msg.id }, since: logGet(msg.id)?.created_at ?? p.last_seen ?? nowIso(), command: `send ${by} "…" --kind ruling`, covered_by: [{ kind: 'unanswered-message', subject: msg.id }, { kind: 'blocked-without-question', subject: by }] }); // P2
  const seen = p.last_seen ?? nowIso();
  const held = p.goals.length && p.goals.every((id) => ['park', 'let-go'].includes(goalMode(logGet(id))));
  if (p.parked || held) return at({ move: 'parked', words: 'Parked', holder: 'planner', quiet: 'hold', since: lastPhaseOf(by)?.created_at ?? seen }); // P3
  // A planner that isn't alive holds nothing: its window gone from a live session, its agent exited,
  // or silent past stale_after_minutes. The move is the supervisor's, uncovered, so move-owed and
  // move-stalled reach it; the finding that names it stays the detail. A stale one still has a live
  // agent in its window, which --resume refuses: it is woken with a message instead.
  const down = plannerDown(p);
  if (down?.kind === 'stale-planner') return at({ move: 'wake-planner', words: `Wake the planner (${down.why})`, holder: 'supervisor', since: seen, command: `send ${by} "…"` }); // P4b, idle at its prompt
  if (down?.sessionUp) return at({ move: 'resume-planner', words: `Resume the planner (${down.why})`, holder: 'supervisor', since: seen, command: `planner ${p.feature} --resume` }); // P4b
  return at({ move: 'planning', words: 'Planning', holder: 'planner', since: seen, covered_by: ['stale-planner', 'planner-gone', 'agent-exited', 'blocked-prompt'].map((kind) => ({ kind, subject: by })) }); // P4
}
// The move whose subject is this one ("goal:<g-id>", …), or null.
export function nextMoveOf(subject) {
  return nextMoves().find((m) => m.subject === subject) ?? null;
}
export const MOVE_HOLDERS = ['owner', 'supervisor', 'planner', 'worker', 'nobody'];
// A move's age in words: 45 min, 3 h, 2 d.
export const moveAge = (since) => {
  const t = Date.parse(since);
  if (Number.isNaN(t)) return 'since ?';
  const min = Math.max(0, Math.floor((Date.now() - t) / 60000));
  return min < 120 ? `${min} min` : min < 48 * 60 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`;
};
// moves [--json] [--holder h]: every move, grouped by holder, oldest first, owed and stalled marked.
// It only reads.
export function cmdMoves() {
  if (flags.holder !== undefined && !MOVE_HOLDERS.includes(flagStr('holder'))) die(`moves --holder takes one of: ${MOVE_HOLDERS.join(', ')}`);
  const holder = flagStr('holder');
  const moves = nextMoves().filter((m) => !holder || m.holder === holder);
  if (flags.json) return out(JSON.stringify({ next_move: 1, moves }));
  if (!moves.length) return out('No next moves.');
  const L = [];
  for (const h of MOVE_HOLDERS) {
    const mine = moves.filter((m) => m.holder === h).sort((a, b) => (Date.parse(a.since) || 0) - (Date.parse(b.since) || 0));
    if (!mine.length) continue;
    L.push(`${h}:`);
    for (const m of mine) L.push(`  ${m.subject}  ${m.words}  ${moveAge(m.since)}${m.flag === 'none' ? '  no move' : m.flag ? `  ${m.flag}` : ''}${m.quiet ? `  (${m.quiet})` : ''}`);
  }
  out(L.join('\n'));
}
// The three move findings, from the moves and the findings already raised in the same run: a pure
// function of the two (and the clock), so a test can load it on its own. Only a move's own subject
// raises one: never a quiet move (it waits on purpose), never a copied one (via: its source raises
// it). A covered move raises nothing, though it keeps its flag. Only a high finding its covered_by
// names, raised in the run on that subject, covers: wait wakes on high only, so a medium one would
// hold a supervisor's move out of wait for good (a worker waited 80 h for the word under
// waiting-on-supervisor). A high cover wakes wait itself, so it covers at every rung: a second high
// finding beside it would only need a second ack. The one exception is "*", any subject:
// idle-capacity, idle-planning and memory-full are medium and count the moves they stand for, so
// each ready ticket or goal raising its own high move-owed beside them would only repeat them; they
// cover while the move is owed (rung 1) and never once it is stalled (rung 2), so it reaches wait
// then. raised holds no acked finding (collectMetrics): an ack is on the cover, not on the move. By
// the move's flag: none (no row knew the state: G20, T14) raises no-next-move, owed (rung 1)
// move-owed, stalled (rung 2) move-stalled; waiting (a valid wait: a hold in its window, a place in
// line behind healthy roots) raises none. Each is high, so wait wakes on it. A hold whose date has
// gone by or whose causes ended is owed at once (review-hold, release), so it still wakes wait. The
// finding's subject is "<subject> <move>:<ref id>", so an ack sets aside one move with one ref, and a
// new move or a new ref is a new finding. A stuck root's finding names the goals stalled behind it
// (their chain's stuck roots, or a goal copying the root's own move): one finding for them all,
// keyed on the root, since the goals' copies (via) raise none.
export function moveFindings(moves, raised, now = Date.now()) {
  const covers = (m, c, f) => f.kind === c.kind && (c.subject === '*' ? m.flag !== 'stalled' : f.severity === 'high' && String(f.subject) === c.subject);
  const covered = (m) => (m.covered_by ?? []).some((c) => raised.some((f) => covers(m, c, f)));
  const ageOf = (since) => { const t = Date.parse(since); if (Number.isNaN(t)) return 'since ?'; const min = Math.max(0, Math.floor((now - t) / 60000)); return min < 120 ? `${min} min` : min < 2880 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`; };
  const KIND = { none: 'no-next-move', owed: 'move-owed', stalled: 'move-stalled' };
  const stalledHint = (m) => (m.holder === 'owner' ? 'remind the owner what it holds up; a question that needn\'t be the owner\'s is withdrawn and decided (W1)'
    : m.holder === 'supervisor' ? `${m.command ? `${m.command}: ` : ''}do it, or record why it waits (ack with a reason)`
      : 'look at its pane (capture it), and unstick it or record why it waits');
  const behind = new Map();
  for (const g of moves) {
    if (!g.subject.startsWith('goal:') || g.flag !== 'stalled' || !g.via) continue;
    const roots = g.chain ? g.chain.roots.filter((r) => r.stuck).map((r) => `ticket:${r.id}`) : [g.via];
    for (const r of roots) behind.set(r, [...(behind.get(r) ?? []), g.title]);
  }
  const out = [];
  for (const m of moves) {
    const kind = KIND[m.flag];
    if (!kind || m.quiet || m.via || covered(m)) continue;
    const subject = `${m.subject} ${m.move}:${m.ref?.id ?? ''}`;
    const goals = behind.get(m.subject) ?? [];
    const detail = `${m.title}: ${m.words} (${m.holder === 'nobody' ? 'no row knows this state' : `held by the ${m.holder}`}, ${ageOf(m.since)})${goals.length ? `; ${goals.length === 1 ? 'a goal waits' : `${goals.length} goals wait`} on it: ${goals.map((x) => `"${x}"`).join(', ')}` : ''}`;
    const suggestion = kind === 'no-next-move' ? 'work out the move by hand, and file the missing row as a kit lesson (knowledge add --kit)'
      : kind === 'move-owed' ? (m.command ?? 'do it, or record why it waits (ack with a reason)') : stalledHint(m);
    out.push({ severity: 'high', kind, subject, detail, suggestion });
  }
  return out;
}
// Rung 1 (the age ladder, kit-297): an owed move the supervisor holds, not quiet and not copied (via),
// raises the findings its covered_by names on its own subject (never a * count) to high, so wait
// wakes on the cover itself and moveFindings raises no move-owed beside it. raised is the run's
// findings not set aside (collectMetrics): an ack is on the cover, so an acked cover stays acked and
// its move-owed is raised instead. Pure: the very objects raised, each once.
export function owedCovers(moves, raised) {
  const out = new Set();
  for (const m of moves) {
    if (!(m.flag === 'owed' && m.holder === 'supervisor' && !m.quiet && !m.via)) continue;
    for (const c of (m.covered_by ?? []).filter((c) => c.subject !== '*')) {
      for (const x of raised) if (x.kind === c.kind && String(x.subject) === c.subject) out.add(x);
    }
  }
  return [...out];
}
// Rung 2 (kit-297): how far ahead ack --by may set a stuck move's finding aside, in days; a dated ack
// lasts until its until, never more than this from when it was written (collectMetrics' ackUntil).
export const ACK_BY_MAX_DAYS = 7;
// The stuck move (stalled, rung 2; not quiet, not copied) a finding belongs to, or null: its own
// move-stalled ("<subject> <move>:<ref id>"), or a cover its covered_by names on its own subject (never
// a * count). cmdAck sets such a finding aside only with --next and --by.
export function stuckMoveOf(kind, subject, moves) {
  return moves.find((m) => m.flag === 'stalled' && m.rung === 2 && !m.quiet && !m.via
    && ((kind === 'move-stalled' && subject === `${m.subject} ${m.move}:${m.ref?.id ?? ''}`)
      || (m.covered_by ?? []).some((c) => c.subject !== '*' && c.kind === kind && c.subject === subject))) ?? null;
}
// The goals stalled behind each stuck root: ticket id -> goal titles, for a silent worker's
// stale-worker finding (its own move is unflagged, or covered by that finding once it ages).
export function staleGoals(moves) {
  const out = new Map();
  for (const g of moves) {
    if (!g.subject.startsWith('goal:') || g.flag !== 'stalled' || !g.chain) continue;
    for (const r of g.chain.roots) if (r.stuck) out.set(r.id, [...(out.get(r.id) ?? []), g.title]);
  }
  return out;
}
// A long wait still shows, apart from stuck work: a goal waiting (every root healthy) for more than
// LONG_WAIT_DAYS, or behind a line LONG_CHAIN_DEPTH or more deep, is a planning finding, medium
// (long-chain, on the goal): a healthy but slow queue, which wait doesn't wake on. Pure, as
// moveFindings is; why(goal move) may add what makes the line long (the edges whole-file touches
// cause), else the suggestion names supervisor.md §5's parts.
export const LONG_WAIT_DAYS = 7, LONG_CHAIN_DEPTH = 8;
export function longChainFindings(moves, now = Date.now(), why = () => null) {
  const out = [];
  for (const m of moves) {
    if (!m.subject.startsWith('goal:') || m.flag !== 'waiting') continue;
    // waiting on the owner (its own move, or a root's): the question names it, no cut can help
    if (m.holder === 'owner' || (m.chain?.roots ?? []).some((r) => r.holder === 'owner')) continue;
    const days = (now - Date.parse(m.since)) / 86400000;
    const depth = m.chain?.depth ?? 0;
    if (!(days > LONG_WAIT_DAYS) && depth < LONG_CHAIN_DEPTH) continue;
    const age = days >= 2 ? `${Math.floor(days)} d` : `${Math.floor(days * 24)} h`;
    const line = m.chain ? `, ${m.chain.ahead} ticket${m.chain.ahead === 1 ? '' : 's'} ahead in a line ${depth} deep` : '';
    const w = why(m);
    out.push({ severity: 'medium', kind: 'long-chain', subject: m.subject.slice('goal:'.length), detail: `${m.title}: waiting ${age}${line} (${m.words})${w ? `; ${w}` : ''}`, suggestion: 'shorten the line: read graph --shape for its best cuts; name the parts each ticket changes (path#name) where whole-file touches order them, split the file, or re-plan (supervisor.md §5)' });
  }
  return out;
}
// The rung above the supervisor (cause G). A move stalled (rung 2) for more than twice
// next_move_stall_hours has outlived every reminder the supervisor gets, so the kit tells the owner
// itself, in one Inbox question it keeps (keepStuckDigest): asked when something stuck hasn't been
// raised yet, withdrawn at once when the list empties. An owner-action that only says what is
// stuck: it blocks nothing (metrics raises no owner-question-waiting on it), has no recommendation,
// choices or default, and answering it acknowledges the list and approves nothing. Only a
// supervisor's metrics run (wait's, the tick's) or the dashboard's writes it, never the operator's,
// which only reads; the supervisor can't ask or withdraw it (though the thresholds,
// next_move_stall_hours, standing_high_hours and finding_ack_hours, are settings).
// Left out: copied and quiet moves, as in moveFindings, the owner's own moves (their Inbox already
// holds those questions), every valid wait (waiting: a hold, a place in line behind healthy roots),
// and a move the owner's own Yes set aside (stuckItems). Each item names whose move is next and what
// it really waits on (stuckRoot).
export const STUCK_CLASS = 'stuck-work';
// the items the digest names one by one; the rest are counted
export const STUCK_SHOWN = 10;
// the goals behind an item named one by one; the rest are counted
export const STUCK_GOALS = 2;
// How long a move has been the same, in words: moveFindings' ageOf, which keeps its own copy so it
// can be loaded alone
export const moveAgeWords = (since, now = Date.now()) => { const t = Date.parse(since); if (Number.isNaN(t)) return 'since ?'; const min = Math.max(0, Math.floor((now - t) / 60000)); return min < 120 ? `${min} min` : min < 2880 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`; };
// Which move an item is on: its subject and the move, as its own finding's subject names it
// (moveFindings). A chore's landing is one move whichever row words it: C3 and C4 swap whenever the PR
// list goes unread.
export const moveKeyOf = (m) => `${m.subject} ${m.move}:${m.ref?.id ?? ''}`;
export const stuckKey = (m) => moveKeyOf(m).replace(/^(chore:\S+) (?:merge-chore|open-pr|open-or-merge-pr):\S*$/, '$1 land-chore:');
// Whose move it is, as the owner reads it.
export const whoseMove = (holder) => (holder === 'owner' ? 'your' : holder === 'nobody' ? "nobody's" : `the ${holder}'s`);
// A hold's cause in the owner's words: by its title, never a ticket id, a slug or a run's number.
export function stuckCauseWords(w, title) {
  if (w?.form === 'q') { const q = logGet(w.id)?.question; return q ? `on your answer to "${String(q).slice(0, 120)}"` : 'on your answer to a question'; }
  if (w?.form === 'ticket') return title ? `for "${title}" to merge` : 'for another ticket to merge';
  if (w?.form === 'chore') return title && title !== `chore-${w.id}` ? `for "${title}" to merge` : 'for a chore to merge';
  if (w?.form === 'goal') { const t = logGet(w.id)?.title; return t ? `on goal "${t}"` : 'on another goal'; }
  if (w?.form === 'pr') return `on PR #${w.id.split('#')[1]}`;
  if (w?.form === 'run') return 'on a CI run';
  return w?.form === 'external' ? `on ${w.id}` : 'on something the kit can\'t read';
}
// What a stuck item really waits on, and whose move that is: each open cause of its hold, followed to
// the move that holds it (through any line it waits in, via, to its root), and the goals stalled
// behind it. '' when it waits on nothing further and no goal waits on it. ctx: the moves by subject,
// and the goal titles behind each stuck root (stuckItems).
export function stuckRoot(m, ctx) {
  const lower = (w) => String(w).replace(/^[A-Z](?=[a-z ])/, (c) => c.toLowerCase());
  const parts = [];
  for (const c of (m.wait?.causes ?? []).filter((x) => x?.state === 'open')) {
    const w = waitCause(c.ref);
    const cm = ctx.by.get(w?.holder_subject ?? '');
    let r = cm;
    for (let i = 0; r?.via && i < 20; i++) r = ctx.by.get(r.via) ?? null;
    const words = stuckCauseWords(w, (w?.form === 'ticket' ? tickets().get(w.id)?.title : null) ?? cm?.title);
    parts.push(`waits ${words}${r ? `${r !== cm ? `, behind "${r.title}"` : ''}: ${whoseMove(r.holder)} move, ${lower(r.words)}` : ''}`);
  }
  const goals = ctx.behind.get(m.subject) ?? [];
  if (goals.length) parts.push(`${goals.length === 1 ? 'a goal waits' : `${goals.length} goals wait`} on it: ${goals.slice(0, STUCK_GOALS).map((t) => `"${t}"`).join(', ')}${goals.length > STUCK_GOALS ? ` and ${goals.length - STUCK_GOALS} more` : ''}`);
  return parts.join('; ');
}
// The digest's items: moves stalled past twice next_move_stall_hours that are their own root (not
// copied, not quiet, not the owner's), each with its root in words (stuckRoot). Only the owner's own
// word leaves one out: their Inbox Yes (ask --acks, ownerRuling) to its move-stalled, given since the
// move began, while the finding reads as when asked (rulingHolds). The supervisor's acks never do, nor
// ack --owner: a supervisor's shell with its variables cleared can run that with no question asked.
export function stuckItems(moves, now = Date.now()) {
  const over = 2 * moveSetting('next_move_stall_hours') * 3600000;
  const yes = logObjects('observation').map((o) => [o, ownerRuling(o, now)]).filter(([, r]) => r);
  const raised = yes.length ? new Map(moveFindings(moves, [], now).map((f) => [f.subject, f])) : null;
  const ownerSetAside = (m) => yes.some(([o, r]) => o.subject === `move-stalled ${moveKeyOf(m)}` && Date.parse(o.created_at) >= Date.parse(m.since) && rulingHolds(r, raised.get(moveKeyOf(m))));
  const by = new Map(moves.map((x) => [x.subject, x]));
  const behind = new Map();
  for (const g of moves) {
    if (!g.subject.startsWith('goal:') || g.flag !== 'stalled') continue;
    const roots = g.chain ? g.chain.roots.filter((r) => r.stuck).map((r) => `ticket:${r.id}`) : g.via ? [g.via] : [];
    for (const r of roots) behind.set(r, [...(behind.get(r) ?? []), g.title]);
  }
  return moves.filter((m) => m.flag === 'stalled' && !m.quiet && !m.via && m.holder !== 'owner' && now - Date.parse(m.since) > over && !ownerSetAside(m))
    .sort((a, b) => a.since.localeCompare(b.since) || a.subject.localeCompare(b.subject))
    .map((m) => ({ ...m, root: stuckRoot(m, { by, behind }) }));
}
export const stuckLine = (m, at) => `- ${m.title}: ${m.words} (next move: ${whoseMove(m.holder)}, unchanged for ${moveAgeWords(m.since, at)})${m.root ? `; ${m.root}` : ''}`;
// The digest's words, its ages as at `at`. Each item by its title and its move's words, never its id.
// It names the first STUCK_SHOWN and counts the rest; stuck_items records the key (stuckKey) of each one
// it names and no other, so an answer settles only what the owner was shown. For the kit alone, never in
// a view or the owner's text. told: how many more are stuck that the owner has already answered about.
export const stuckDigestFields = (text) => ({
  type: 'question', kind: 'owner-action',
  class: STUCK_CLASS, ...text,
  stake: 2, urgency: 2, why_asked: { reasons: ['owner-only'] },
});
// The question's fields, shortened until its line fits (LINE_MAX), measured as appendLog will write it:
// stuck_items and the redaction included. A title is uncapped, so the last items lose what they wait on
// first, then every title and move is clipped (a move at twice a title's length), and only then are fewer named.
export function stuckDigestAsked(items, at, told) {
  const clip = (t, n) => { const c = [...String(t)]; return c.length > n ? `${c.slice(0, n).join('')}…` : String(t); };
  let shown = Math.min(STUCK_SHOWN, items.length);
  for (let roots = shown, max = Infinity; ;) {
    const named = items.slice(0, shown).map((m, i) => ({ ...m, title: clip(m.title, max), words: clip(m.words, 2 * max), root: i < roots ? m.root : '' }));
    const asked = redactClaimLinks({ ...stuckDigestFields(stuckDigestWords(named, items.length, at, told)), stuck_items: named.map(stuckKey) });
    if (!shown || lineFits(asked, 'supervisor')) return asked;
    if (roots) roots--;
    else if (max > 20) max = Math.min(320, max / 2);
    else shown--;
  }
}
export function stuckDigestWords(named, n, at, told) {
  const h = 2 * moveSetting('next_move_stall_hours');
  const more = n - named.length;
  return {
    question: `Stuck work in ${previewProject()}: ${n} item${n === 1 ? '' : 's'} waiting more than ${Number.isInteger(h) ? h : +h.toFixed(3)} h`,
    context: [
      [...named.map((m) => stuckLine(m, at)), ...(more > 0 ? [`- +${more} more`] : [])].join('\n'),
      `Each of these has stayed the same for more than twice the ${moveSetting('next_move_stall_hours')} h after which a move counts as stalled, and the supervisor has been told about each since then, but it hasn't moved. Each names whose move is next and what it waits on. The kit lists them for you itself.${told ? ` ${told} more item${told === 1 ? '' : 's'} you have already answered about ${told === 1 ? 'is' : 'are'} still stuck.` : ''}`,
      `Answering only says you have seen this list: it approves nothing and changes nothing. The question goes away by itself once nothing is stuck, and comes back if more work gets stuck.${more > 0 ? ' Your answer covers only the items named here: the others are named in the next question, once you answer.' : ''}`,
    ].join('\n\n'),
  };
}
// Never costs the run it follows: a throw, or a die inside it (a refused line), is a warning, and
// metrics' or dashboard-data's output, already written, stands.
export function writeStuckDigest(moves) {
  if (process.env.DEVTEAM_ROLE === 'operator' || logWriter() !== 'supervisor') return;
  const exit = process.exit;
  process.exit = (code) => { throw new Error(`stopped with exit ${code}`); };
  try { keepStuckDigest(moves); } catch (e) { warn(`the stuck-work digest was not written: ${e?.message ?? e}`); } finally { process.exit = exit; }
}
// The keys a digest named, or null for one an older kit asked, which recorded none.
export const stuckMembers = (id) => { const k = logGet(id)?.stuck_items; return Array.isArray(k) ? new Set(k) : null; };
// An open digest from an older kit stands at most this long after it was asked.
export const STUCK_OLD_DAYS = 7;
// What was recorded decides, never wording, titles, counts or age. A digest covers an item when it
// named it (stuck_items has its key) and was asked since that move began (its since).
// - Answered, in the Inbox, chat or a thread alike: the owner has seen that move on that item, so it is
//   never asked about or listed again, whatever was asked in between. Another move on it, or the same
//   one with a later since, is new.
// - Open: it is in front of the owner, "+N more" included.
// - Withdrawn: raises nothing. Its items only wait until finding_ack_hours (a day at most) after it was
//   asked, so a list that empties and fills again asks at most once in that time.
// - Only counted ("+N more": already stuck when a digest that didn't name everything was asked): an open
//   digest stands for it and isn't replaced to name it. Once that one is answered or withdrawn, it waits
//   as a withdrawn one's items do, and the next digest names it. Each names first what none has named.
// - None of these: new, and asked about at once with everything else not yet answered; but while the
//   last digest asked is open or answered, not before it is standing_high_hours old, so a list that
//   keeps growing isn't a new question each time.
// - One from an older kit recorded nothing. Open, it stands for what was already stuck when it was
//   asked (that kit listed or counted all of it), until it closes, the list outgrows its count or it is
//   STUCK_OLD_DAYS old; answered or withdrawn, it raises nothing, and only the standing_high_hours
//   above applies. A recorded entry that is a bare subject (an early build of this one) matches no key,
//   so its items are asked about once more.
export function keepStuckDigest(moves) {
  const items = stuckItems(moves);
  const gapMs = moveSetting('standing_high_hours') * 3600000;
  const flapMs = Math.min(moveSetting('finding_ack_hours') * 3600000, DAY);
  const plan = () => {
    const now = Date.now();
    const within = (q, ms) => { const age = now - q.at; return age >= 0 && age < ms; };
    const qs = questions().filter((q) => q.class === STUCK_CLASS).sort((a, b) => a.asked_at.localeCompare(b.asked_at))
      .map((q) => ({ id: q.id, status: q.status, count: Number(/: (\d+) items? waiting /.exec(q.question)?.[1] ?? 0), at: Date.parse(q.asked_at), members: stuckMembers(q.id) }));
    const open = qs.filter((q) => q.status === 'open');
    const stuckThen = (q, m) => q.at - Date.parse(m.since) > 2 * moveSetting('next_move_stall_hours') * 3600000;
    const oldCovers = (q, m) => q.status === 'open' && within(q, STUCK_OLD_DAYS * DAY) && items.length <= q.count && stuckThen(q, m);
    const covers = (q, m) => (q.members ? q.members.has(stuckKey(m)) && Date.parse(m.since) <= q.at : oldCovers(q, m));
    const last = qs.at(-1);
    const answered = qs.filter((q) => q.status === 'answered');
    const namedAt = (m) => Math.max(0, ...qs.filter((q) => covers(q, m)).map((q) => q.at));
    const due = items.filter((m) => !answered.some((q) => covers(q, m))).map((m) => [namedAt(m), m]).sort((a, b) => a[0] - b[0]).map(([, m]) => m);
    const told = items.length - due.length;
    const counted = (q, m) => !!q.members && q.count > q.members.size && stuckThen(q, m);
    const waits = (m) => qs.some((q) => (q.status === 'open' || within(q, flapMs)) && (covers(q, m) || counted(q, m)));
    const paced = !!last && (last.status !== 'withdrawn' || !last.members) && within(last, gapMs);
    if (!due.every(waits)) return paced ? { drop: [], ask: false } : { drop: open, ask: true, due, told };
    // nothing new to ask: the latest open one stays while any work it lists is stuck and unanswered,
    // on whatever move; an earlier one (two logs merged) only for what the latest doesn't cover
    const cur = open.at(-1);
    const lists = (q, m) => covers(q, m) || [...(q.members ?? [])].some((k) => k.split(' ')[0] === m.subject);
    return { drop: open.filter((q) => (q === cur ? !due.some((m) => lists(q, m)) : !due.some((m) => covers(q, m) && !covers(cur, m)))), ask: false };
  };
  const first = plan();
  if (!first.drop.length && !first.ask) return;
  // a dashboard and a supervisor may both get here: one writes, from the log read afresh; a run that
  // finds the lock held leaves it to the next run
  tryLock(runPath('stuck-digest'), () => {
    setLogCache((null));
    const { drop, ask, due, told } = plan();
    // the new one before the old goes: a line refused leaves the old one open
    if (ask) appendLog(stuckDigestAsked(due, Date.now(), told), 'supervisor');
    for (const q of drop) appendLog({ type: 'question', op: 'set', id: q.id, status: 'withdrawn', reason: ask ? 'the stuck work changed: asked again with the new list' : 'nothing it lists is stuck any more' }, 'supervisor');
  });
}
// The hub's cache (next-move@1's fourth place): the goals' moves, with at the time the log they
// come from was read, so a line written after that read is newer than the cache.
// collectMetrics writes it each run, and observe-metrics again as its last step, from a fresh read
// after every line the tick wrote. A write that fails costs one tick's view, never the run.
// when the log the moves come from was read: taken on that same read, and no earlier than its
// newest line, since appendLog keeps each file's times increasing and a line can run ahead of
// the clock (ISO times in one format compare as strings)
export const movesReadAt = () => memo('next-moves-at', () => {
  const now = nowIso();
  let newest = '';
  for (const l of readLog().lines) if (typeof l.at === 'string' && l.at > newest) newest = l.at;
  return newest > now ? newest : now;
});
export const MOVES_CACHE = () => path.join(runPath('cache'), 'next-moves.json');
// The running goals' moves as the last metrics run cached them, counted: stalled (stuck behind a
// root, and those roots' ids) and waiting (a valid wait in line), for hello's pulse, machine status
// and fleet status. null when there is no cache. Flags as moveFlag works them out again by age.
// hello passes the cache it read (readMovesCache), so it reads the file once.
export function goalMoveCounts(c = readMovesCache()) {
  if (!Array.isArray(c?.moves)) return null;
  const ms = c.moves.filter((m) => isObj(m) && typeof m.since === 'string');
  const stalled = ms.filter((m) => moveFlag(m).flag === 'stalled');
  const roots = [...new Set(stalled.flatMap((m) => (Array.isArray(m.chain?.roots) ? m.chain.roots.filter((r) => r?.stuck).map((r) => String(r.id)) : typeof m.via === 'string' ? [m.via.replace(/^ticket:/, '')] : [])))].sort();
  return { stalled: stalled.length, waiting: ms.filter((m) => moveFlag(m).flag === 'waiting').length, roots };
}
// High findings nobody has acted on: open (not acked) for longer than two ticks (tick_minutes, so 30
// minutes by default). A finding that is acted on goes away (a nudged planner shows life, a fixed
// gate passes); one that can wait is acked with its reason. Either way it leaves this list. When each
// open high finding was first seen is kept in run/cache/high-seen.json, and the ones past the two
// ticks in run/cache/unattended.json for hello, whose pulse puts them on the hub's Overview and in
// box-status's attention lines: what the supervisor's own loop let pass, seen by the owner and the
// box's operator. The box's operator only reads, so its metrics count the same way but write nothing,
// and so does a windowed run (record false), whose findings are only the window's.
export const HIGH_SEEN = () => path.join(runPath('cache'), 'high-seen.json');
export const UNATTENDED = () => path.join(runPath('cache'), 'unattended.json');
export function unattendedHigh(findings, now = Date.now(), { record = true } = {}) {
  let seen = {};
  try { const j = readJson(HIGH_SEEN()); if (isObj(j)) seen = j; } catch {}
  const next = {};
  for (const x of findings) if (x.severity === 'high') { const k = `${x.kind} ${x.subject}`; next[k] = Number.isFinite(seen[k]) ? seen[k] : now; }
  const after = 2 * (Number(loadSettings().tick_minutes) > 0 ? Number(loadSettings().tick_minutes) : 15) * 60000;
  const items = findings.filter((x) => x.severity === 'high' && now - next[`${x.kind} ${x.subject}`] > after).map((x) => ({ kind: x.kind, subject: x.subject, detail: x.detail, since: new Date(next[`${x.kind} ${x.subject}`]).toISOString() }));
  if (record && process.env.DEVTEAM_ROLE !== 'operator') {
    // and reply-slow, the one medium finding the Overview names (its detail), so hello reads it without a metrics run
    const slow = findings.find((x) => x.kind === 'reply-slow');
    try { writeJson(HIGH_SEEN(), next); writeJson(UNATTENDED(), { at: new Date(now).toISOString(), after_minutes: after / 60000, items, ...(slow ? { reply_slow: slow.detail } : {}) }); } catch {}
    // and every finding, for ack to take without a run of its own (cmdAck, lastRun). What the run read is
    // kept, not when, so a line logged while it ran is seen: a digest of the log's ticket, feature, goal
    // and act lines, how many acks each finding has, and a move finding's move's since. A write that
    // fails costs an ack its short lookup.
    try {
      const { lines } = readLog();
      const { acksOf } = ackIndex();
      const sinceOf = new Map(nextMoves().map((m) => [`${m.subject} ${m.move}:${m.ref?.id ?? ''}`, m.since]));
      writeJsonAtomic(path.join(runPath('cache'), 'findings.json'), { at: new Date(now).toISOString(), lines: sha256(lines.filter((l) => ['ticket', 'feature', 'goal', 'act'].includes(l.type)).map((l) => `${l.id} ${l.op} ${l.at}`).sort().join('\n')), findings: findings.map((x) => ({ kind: x.kind, subject: x.subject, suggestion: x.suggestion, acks: acksOf.get(`${x.kind} ${x.subject}`)?.length ?? 0, ...(['no-next-move', 'move-owed', 'move-stalled'].includes(x.kind) ? { since: sinceOf.get(x.subject) } : {}) })) });
    } catch {}
  }
  return items;
}
// reply-slow's detail as the last metrics run left it (unattendedHigh), or null, as old as readUnattended reads
export function readReplySlow(now = Date.now()) {
  try { const j = readJson(UNATTENDED()); return isObj(j) && now - Date.parse(j.at) < 2 * 3600000 && typeof j.reply_slow === 'string' ? j.reply_slow : null; } catch { return null; }
}
// The unattended list as the last metrics run left it, for hello: none when that run is over two
// hours old (no supervisor has run metrics since, which box-status says on its own lines).
export function readUnattended(now = Date.now()) {
  try {
    const j = readJson(UNATTENDED());
    if (!isObj(j) || !Array.isArray(j.items) || !(now - Date.parse(j.at) < 2 * 3600000)) return [];
    return j.items.filter((x) => isObj(x) && typeof x.kind === 'string' && typeof x.subject === 'string');
  } catch { return []; }
}
export function writeMovesCache(moves = nextMoves(), at = movesReadAt()) {
  // the box's operator only reads (its metrics included), so it leaves the cache as it was
  if (process.env.DEVTEAM_ROLE === 'operator') return;
  try { writeJson(MOVES_CACHE(), { next_move: 1, at, moves: moves.filter((m) => m.subject.startsWith('goal:')) }); } catch {}
}
/* next-moves end */
// Per-ticket progress data for the burn-up, board and roadmap.
export function collectProgress() {
  const sub = activeTickets();
  const level = findCycle(sub) ? new Map() : levels(sub);
  const status = new Map(deriveStatus().map((r) => [r.id, r]));
  const fs_ = features();
  const stories = {};
  for (const [fid, f] of fs_) for (const s of f.stories ?? []) stories[s.id] = { feature: fid, text: s.text, release: s.release ?? null };
  const items = [...sub.values()].map((t) => {
    const st = status.get(t.id);
    const sha = st?.merge_sha;
    const targets = [...new Set((t.serves ?? []).map((x) => stories[x]?.release).filter(Boolean))].sort();
    return {
      id: t.id, title: t.title, feature: t.feature, component: t.component, kind: t.kind, size: t.size, risk: t.risk, weight: weight(t), serves: t.serves ?? [], depends_on: t.depends_on ?? [],
      wave: level.has(t.id) ? level.get(t.id) + 1 : null, added_at: t.created_at,
      merged_at: sha ? new Date(landedAt(t.id)).toISOString() : null, released_in: sha ? releasedIn(sha, releaseOf(t)) : null, target_release: targets[0] ?? null, pr: prOfMerge(factsRepo(t.id), sha),
      stage: st?.stage ?? 'planned', phase: st?.phase ?? null, task: st?.task ?? null, held: isHeld(t) ? t.held : null, waiting: st?.waiting ?? null,
      repo: repoOfTicketLink(t),
      // closed done elsewhere: the Board, Progress and its page say so (its close skipped merge's gates and reviews)
      ...(st?.done_elsewhere ? { done_elsewhere: st.done_elsewhere } : {}),
    };
  });
  // a ticket closed done elsewhere merged nothing: the PR that did its work keeps its own changelog row
  return { now: nowIso(), features: [...new Set(items.map((t) => t.feature))], stories, tickets: items, changelog: changelogData(items.map((t) => (t.done_elsewhere ? { ...t, pr: null, released_in: null } : t))) };
}

export function collectOoda() {
  const log = readLog();
  const L = ladder();
  const recent = (xs, n) => xs.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, n);
  // A ticket edit's act names the fields; attach the values it set, so the feed can say "put on
  // hold" or "took off hold" as it happened, not as the ticket stands now.
  const ticketSets = log.lines.filter((l) => l.type === 'ticket' && l.op === 'set');
  const changeOf = (a) => {
    if (a.class !== 'replan-within-feature') return undefined;
    const l = ticketSets.filter((x) => (a.refs ?? []).includes(x.id) && x.at <= a.created_at).pop();
    return l ? Object.fromEntries(Object.entries(l).filter(([k]) => !ENVELOPE.includes(k) && !k.startsWith('__'))) : undefined;
  };
  // Each act says what it carried out: a decision (whose correction is the one that counts), an
  // owner's answer or a standing rule, or its own call.
  // the owner's own acts (artifact-publish) are the Library's to show, not the supervisor's feed
  const acts = logObjects('act').filter((a) => a.created_by !== 'owner').map((a) => {
    const d = a.decision ? logGet(a.decision) : null;
    return { ...a, correction: correctionOf(a), ladder: !!L.classes[a.class], change: changeOf(a), under: a.decision ? { decision: a.decision, what: d?.what ?? null, authority: d?.authority ?? null, corrected: d ? !!correctionOf(d) : false } : { authority: actAuthority(a), approved_by: a.approved_by ?? null, own: true } };
  });
  const trust = trustTable();
  return {
    goals: logObjects('goal').map(goalView).sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99)),
    roadmap: collectRoadmap(),
    retro: retroDue(),
    // each with where it sits in the loop, so its card can say so without the whole index
    observations: recent(logObjects('observation').filter((o) => !['reading', 'retro', 'finding-ack', 'learning'].includes(o.kind)), 40).map((o) => ({ ...withOoda(o), place: placeOf(o) })),
    clusters: orientClusters(),
    // orientation debt: recurring signals nothing has explained for more than a day, and resolved
    // incidents nobody learned from, each oldest first
    debt: { signals: orientationDebt(), incidents: incidentDebt() },
    // every candidate, however many: the ones sent to the owner are their Inbox, the rest the
    // supervisor's to accept (the owner sees those too, read-only); only the rest are the recent 60
    knowledge: [...recent(logObjects('knowledge').filter((k) => k.status === 'candidate'), Infinity), ...recent(logObjects('knowledge').filter((k) => !['retired', 'candidate'].includes(k.status)), 60)],
    problems: logObjects('problem').filter((p) => p.status !== 'resolved').map((p) => (isIncident(p) ? { ...p, severity: incidentSeverity(p) } : p)).sort((a, b) => b.severity - a.severity),
    acts: recent(acts, 60).map(withClassName),
    decisions: decisionRecords().slice(0, 200).map(withClassName),
    trust: trust.map(withClassName),
    classes: Object.fromEntries(Object.entries(L.classes).map(([k, v]) => [k, { ...v, rung: rungFor(k), class_name: className(k) }])),
    impact_words: IMPACT_WORDS,
    reasons: L.reasons,
    // every settled question, newest first, wherever it was answered (dashboard, terminal, chat) or
    // whether it was defaulted or withdrawn; defaulted ones can still be overruled
    answered: questions().filter((q) => q.status !== 'open').sort((a, b) => b.answered_at.localeCompare(a.answered_at)).slice(0, 80).map(withClassName),
    // the weekly learning records, oldest first: read, never written here (observe-metrics writes them)
    // under three records the Loop shows these since the log began instead of lines; retros and rung
    // changes mark the chart, so cause sits next to effect
    learning_totals: { since: log.lines.reduce((m, l) => (l.at < m ? l.at : m), log.lines[0]?.at ?? '') || null, calls: calls().length, lessons: logObjects('knowledge').filter((k) => k.status === 'accepted').length, corrections: calls().filter(correctionOf).length },
    learning_marks: [...logObjects('observation').filter((x) => x.kind === 'retro' && x.created_by === 'supervisor').map((x) => ({ at: x.created_at, kind: 'retro', label: 'retro', href: `#retro/${encodeURIComponent(x.id)}` })), ...trust.flatMap((t) => t.history.map((e) => ({ at: e.at, kind: 'rung', label: `${className(t.class)} to ${RUNG_PLAIN[e.rung]}`, href: hrefOf(logGet(e.id)) })))].filter((m) => m.at).sort((a, b) => a.at.localeCompare(b.at)),
    learning: learningRecords().map((o) => ({ id: o.id, week: o.week, at: o.created_at, from: new Date(weekStartOf(o.week)).toISOString(), figures: o.figures, detail: o.detail })),
    log: { lines: log.lines.length, errors: log.errors.length, ignored: log.ignored.length, unknown: log.unknown.length },
  };
}
// The Settings page's word on each askable setting: main's value (the one in force) and who set it,
// told from the owner's latest owner-setting act and the supervisor's settings-edit acts. Never
// says a value is the owner's that the owner didn't choose (strategy R1).
export const ASKED_SAVED = 'Saved; applies once the supervisor lands it';
export const askedShown = (v) => (v === null ? 'No limit' : String(v));
// The newest supervisor settings-edit without --for for key, newer than sinceIso, of the value main
// holds, with a settings-chore merge newer than it: the supervisor deliberately set or kept its own
// value after the owner asked (a no-op edit counts). Only main is read: an edit never merged, or
// merged before it was made, lands nothing.
export function landedOverride(key, sinceIso, mainValue) {
  const merges = logObjects('act').filter((a) => a.class === 'merge-chore' && a.created_by === 'supervisor' && (a.refs ?? []).includes('chore-settings'));
  return logObjects('act').filter((a) => a.class === 'settings-edit' && a.created_by === 'supervisor' && a.key === key && a.for === undefined && a.created_at > sinceIso && canonical(a.value) === canonical(mainValue) && merges.some((m) => m.created_at > a.created_at)).sort(byTime).at(-1) ?? null;
}
// Once per run: metrics and dashboard-data both read it.
export let askedMemo = null;
export function askedSettingsView() {
  if (askedMemo) return askedMemo;
  // main's block through mainRef(), the one way of finding main; the working tree before main has one
  const ref = mainRef();
  const s = (ref && settingsAt(ref, { orNull: true })) || loadSettings();
  let all = null;
  return (askedMemo = Object.fromEntries(OWNER_ASKABLE.map((key) => {
    const value = s[key] ?? null;
    const act = latestOwnerSetting(key);
    const label = !act ? ((all ??= settingsAll()).find((e) => e.key === key)?.set ? 'Set by the supervisor' : "The kit's default")
      : canonical(act.value) === canonical(value) ? 'Set by you'
      : landedOverride(key, act.created_at, value) ? `Set by the supervisor (you asked for ${act.value === null ? 'no limit' : act.value})`
      : ASKED_SAVED;
    return [key, { value, shown: askedShown(value), label, asked: act ? act.value : null, act: act?.id ?? null }];
  })));
}
export function dashboardData() {
  setReviewMemo((new Map()));
  try { return dashboardDataRead(); } finally { setReviewMemo((null)); }
}
/* autonomy score start */
// The Autonomy Score: the mean of the Trust, Efficiency and Awareness scores for each of the 12 weeks,
// null when any of the three is (a week with no tickets shipped says nothing about autonomy).
export function autonomyScore(autonomy, efficiency, awareness) {
  const weeks = awareness.weeks.map((w, i) => {
    const x = [autonomy.decisions.weeks[i].score, efficiency.weeks[i].score, w.score];
    return { starts_at: w.starts_at, score: x.every((v) => typeof v === 'number') ? Math.round((x[0] + x[1] + x[2]) / 3) : null };
  });
  return { this_week: weeks[11].score, last_week: weeks[10].score, weeks };
}
/* autonomy score end */
export function dashboardDataRead() {
  // one clock for the parts that read the 12 weeks, so they agree on which week is this one
  const now = Date.now();
  const settings = loadSettings();
  const metrics = collectMetrics(0);
  const sub = activeTickets();
  const msgs = logObjects('message');
  const replied = handledMessages();
  const H = heldByMap();
  const efficiency = efficiencyData(metrics, now), awareness = awarenessData(now), autonomy = autonomyData(now);
  return {
    generated_at: nowIso(), project: settings.project, kit: dashboardKit(),
    caps: { max_active_tickets: settings.max_active_tickets },
    asked_settings: askedSettingsView(),
    gates_configured: Object.keys(settings.gates ?? {}),
    // held_by: the open question holding it, or null; repo: its component's repo link, home for home's lines
    tickets: deriveStatus().map((r) => ({ ...r, repo: repoOfTicketLink(r), held_by: H.get(r.id) ?? null })),
    // every kind of decision in plain words; each row with a class carries its class_name
    class_words: CLASS_WORDS,
    critical_path: findCycle(sub) ? [] : criticalPath(sub).path,
    questions: rankQuestions(questions().filter((q) => q.status === 'open' && q.goal_hold !== 'let-go')).map(withClassName),
    open_messages: msgs.filter((m) => !['info', 'ruling', 'answer'].includes(m.kind) && !replied.has(m.id) && !settledByLanding(m)).map((m) => ({ id: m.id, kind: m.kind, actor: m.created_by, to: m.to, summary: m.text })),
    metrics,
    efficiency,
    awareness,
    progress: collectProgress(),
    planners: planners().map((p) => ({ ...p, held_by: H.get(`plan-${p.feature}`) ?? null })),
    // next-move@1: every move the table names (the comment above nextMoves())
    next_moves: nextMoves(),
    // the open graph's shape (graph --shape), its two numbers: the critical path's depth and the width
    graph_shape: graphShapeKept(),
    ooda: collectOoda(),
    self: selfDashboard(),
    exterior: (() => { const m = exteriorOnMain(); const d = m && exteriorDoc(m.text); return d?.block ? exteriorDashboard(d.block) : null; })(),
    autonomy,
    autonomy_score: autonomyScore(autonomy, efficiency, awareness),
    threads: threadCounts(),
    upkeep_days: upkeepDays(),
    // every kit setting, in words; never a credential (settingsAll)
    settings_all: settingsAll(),
    // holds: Upkeep's, and the fleet's mode when every goal is held (fleet status gives readiness)
    upkeep: (() => { const u = upkeepOrVirtual(); const chores = deriveStatus().filter((r) => r.feature === CHORES && !r.merge_sha && r.stage !== 'superseded'); return { id: upkeepGoal()?.id ?? null, ...holdView(u), chores: chores.map((r) => ({ id: r.id, title: r.title, stage: r.stage, phase: r.phase })), recurring: recurringDashboard() }; })(),
    sensors: sensorStatus(),
    sensor_feed: sensorFeed({ limit: 60 }),
    incidents: incidentList().map(incidentView),
    sensor_ignores: [...sensorIgnores().values()],
    fleet: { mode: draining() ? 'park' : fleetMode(), op: fleetOpInForce()?.fleet ?? draining()?.id ?? null, reason: fleetOpInForce()?.reason ?? (draining() ? drainReason(draining()) : null) },
    // the Library: artifacts landed and drafted, and the registry as it reads (locators redacted)
    library: {
      // publish state is the log's, read here and never in describeArtifact's tree-keyed cache:
      // a publish changes no byte of the artifact
      artifacts: (() => { const rec = publishRecords(); return allArtifacts().map((a) => (a.at === 'main' ? { ...a, published: publishedView(rec.get(a.slug)) } : a)); })(),
      // the running servers sessions have offered; run state, read here on every request
      previews: readPreviews().map((r) => ({ ...previewHelloRow(r, previewUpHere()[r.name] ?? null), expires: r.expires, down_since: r.down_since ?? null })),
      // what the Library matches the gateway's header on (x-devteam-public): this project and checkout
      public: { project: typeof settings.project === 'string' && PUBLIC_PROJECT.test(settings.project) ? settings.project : null, root: fs.realpathSync(mainRoot) },
      links: Object.entries(isObj(settings.links) ? settings.links : {}).filter(([, l]) => isObj(l)).map(([id, l]) => {
        const K = LINK_KINDS[l.kind];
        const loc = K ? K.locator(l, id) : {};
        return { id, kind: l.kind ?? null, title: l.title ?? id, notes: l.notes ?? null, for: asList(l.for), url: loc.url ?? null, remote: loc.remote ?? null, path: loc.path ?? null };
      }),
    },
  };
}
// The kit's release for the sidebar's pill, as `hello` says it. It hashes every kit file, and the
// page asks every 10s, so it is worked out at most once a minute.
export let dashboardKitCache = null;
export function dashboardKit() {
  if (!dashboardKitCache || Date.now() - dashboardKitCache.at > 60000) dashboardKitCache = { at: Date.now(), kit: kitVersion() };
  return dashboardKitCache.kit;
}
export const cmdDashboardData = () => {
  setGitReadCache((new Map()));
  out(JSON.stringify(dashboardData()));
  // the dashboard's own run keeps the stuck-work digest too, so it reaches the owner with no supervisor
  // running; not on a machine another one supervises
  if (process.env.DEVTEAM_CHANNEL === 'dashboard' && !process.env.DEVTEAM_ROLE && !hostState().refused) writeStuckDigest(nextMoves());
  if (process.env.DEVTEAM_TEST_REVIEW_READS) process.stderr.write(`review reads: ${reviewReads}\n`);
};

// timeline <ticket-id> [--json]: the ticket, and every log line that bears on it (its own edits,
// its worker's phases, gates and messages, questions it raised or that block it, acts and
// observations that name it), oldest first; plus its review records and its files.
export function timelineView(id) {
  const t = tickets().get(id) ?? die(`no ticket ${id}`);
  const touches = (l) => l.id === id || l.by === id || l.ticket === id || l.to === id || l.subject === id
    || (l.refs ?? []).includes(id) || (l.blocks ?? []).includes(id) || (l.serves ?? []).includes(id);
  const lines = readLog().lines.filter(touches);
  // a question answered later belongs here too: its answer lines name only the question
  const qids = new Set(lines.filter((l) => l.type === 'question').map((l) => l.id));
  const all = readLog().lines.filter((l) => touches(l) || (l.type === 'question' && qids.has(l.id))).sort((a, b) => a.at.localeCompare(b.at));
  const st = deriveStatus().find((r) => r.id === id);
  // a view: the ticket's repo by name, and nothing read from one this machine can't read
  const R = factsRepo(id);
  const branch = ticketBranchRef(id);
  const ref = branch && !mergeShaFor(id) ? branch : R?.mainRef() ?? null;
  // records in home: home's ticket/<id> until merged, then home's main
  const RR = recordsInHomeId(id) ? repo('home') : R;
  const rref = RR === R ? ref : (mergeShaFor(id) ? mainRef() : homeRecordsRef(id));
  const files = !RR ? [] : ['spec.md', 'plan.md', 'verification.md'].map((f) => `${RR.projectRel}/tickets/${id}/${f}`).filter((f) => rref && RR.git(['cat-file', '-e', `${rref}:${f}`]) !== null).map((f) => ({ title: path.basename(f, '.md'), path: f, ref: rref, ...(RR.name === 'home' ? {} : { repo: RR.name }) }));
  const reviews = ticketReviews(id, branch && !mergeShaFor(id) ? { ref: branch } : WORKTREE).map((r) => ({ file: r.file, stage: r.stage, pass: r.pass, verdict: r.verdict, reviewer: r.reviewer }));
  return { ticket: { ...t, ...st }, files, reviews, lines: all.map((l) => Object.fromEntries(Object.entries(l).filter(([k]) => !k.startsWith('__')))), st, all };
}
export function cmdTimeline() {
  setGitReadCache((new Map()));
  const [id] = positional;
  const { st, all, ...view } = timelineView(id);
  const t = view.ticket;
  if (flags.json) return json(view);
  out(`${id} [${st?.stage}${st?.phase ? `, ${st.phase}` : ''}] ${t.title}`);
  for (const l of all) out(`${l.at} ${l.type.padEnd(11)} ${l.by.padEnd(14)} ${l.what ?? l.text ?? l.question ?? l.detail ?? l.answer ?? (l.type === 'phase' ? `${l.from ?? ''} -> ${l.to}` : l.op)}`);
}

// The dashboard: one page, data computed on each request, owner actions only from that page.
// The dashboard's own record of why it stopped (run/dashboard.log): a window closes with its
// process, taking the output with it. Starts, signals, server errors and crashes with their stack;
// never a request body (secrets pass through it). Kept under ~1 MB by starting afresh.
export function dashboardLogger() {
  const file = path.join(runDir, 'dashboard.log');
  try { if (fs.statSync(file).size > 1024 * 1024) fs.renameSync(file, `${file}.1`); } catch {}
  return (msg) => { try { fs.mkdirSync(runDir, { recursive: true }); fs.appendFileSync(file, `${nowIso()} [${process.pid}] ${msg}\n`); } catch {} };
}
// Every instance on a machine has its own dashboard port in one block, so the hub finds them all
// by asking each port who it is (/api/hello). DEVTEAM_HUB_PORT and DEVTEAM_PORT_BASE are for tests.
export const HUB_PORT = Number(process.env.DEVTEAM_HUB_PORT ?? 4320);
// A kept-alive connection outlives any client's idle reuse: Node's 5 s default closed sockets a
// fetch client (Node 18's keeps them about 4 s) was just reusing, and that request failed.
// Every header of a request is read (kit-1398): Node's limit on their total size is the only one.
export const keepAlive = (srv) => { srv.keepAliveTimeout = 65000; srv.headersTimeout = 66000; srv.maxHeadersCount = 0; return srv; };
// What a dashboard handing over to a new kit waits for (kit-288): every request its servers (its own
// and the hub's) have not answered, and every child it started that acts (an owner action, still
// typing its nudge after its reply; an accounts-tick run). Never cut off by the restart.
export const inFlight = new Set();
export const liveChildren = new Set();
export const trackRequests = (srv) => { srv.on('request', (req, res) => { inFlight.add(res); res.once('close', () => inFlight.delete(res)); }); return srv; };
export const trackChild = (child) => { if (child?.pid) { liveChildren.add(child); child.once('close', () => liveChildren.delete(child)); child.once('error', () => liveChildren.delete(child)); } return child; };
export const PORT_BASE = Number(process.env.DEVTEAM_PORT_BASE ?? 4321);
export const PORT_RANGE = Array.from({ length: 25 }, (_, i) => PORT_BASE + i);
// Who answers on a port: a devteam dashboard's /api/hello, or null (closed, slow, or not devteam).
export function probeHello(port, ms = 300) {
  // Always settles, once (kit-1390): 'end' never comes for an answer cut off or hung up on, and each
  // byte of one that drips resets the idle timeout, so the whole exchange has 3 * ms as well.
  return new Promise((resolve) => {
    let done = false;
    const settle = (v) => { if (!done) { done = true; clearTimeout(over); resolve(v); } };
    const req = http.get({ host: '127.0.0.1', port, path: '/api/hello', timeout: ms, headers: { host: `127.0.0.1:${port}` } }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; if (b.length > 65536) hangUp(); });
      res.on('end', () => { try { const j = JSON.parse(b); settle(res.statusCode === 200 && Number(j?.devteam) >= 1 ? j : null); } catch { settle(null); } });
      res.on('close', () => settle(null));
    });
    const hangUp = () => { settle(null); req.destroy(); };
    const over = setTimeout(hangUp, 3 * ms);
    req.on('timeout', hangUp);
    req.on('error', () => settle(null));
  });
}
// Free means nothing answers there and this process could bind it: a dev server on localhost (::1)
// or on every interface would still pass a bind of 127.0.0.1 alone, then take the owner's
// localhost:<port> while the dashboard holds 127.0.0.1:<port>.
// A blocked loop runs timers before I/O when it wakes, so the timeout could fire before a connect
// already made is heard: the timeout's verdict waits one turn (setImmediate), and a connect wins.
export const answers = (port, host) => new Promise((resolve) => {
  let done = false;
  const settle = (v) => { if (!done) { done = true; resolve(v); } };
  const c = net.connect({ port, host, timeout: 300 });
  c.once('connect', () => { c.destroy(); settle(true); });
  c.once('timeout', () => setImmediate(() => { c.destroy(); settle(false); }));
  c.once('error', () => settle(false));
});
export const binds = (port) => new Promise((resolve) => { const v = net.createServer(); v.once('error', () => resolve(false)); v.listen(port, '127.0.0.1', () => v.close(() => resolve(true))); });
export const portFree = async (port) => !(await answers(port, '127.0.0.1')) && !(await answers(port, '::1')) && (await binds(port));
// The dashboard's port: the one pinned (settings or --port); else the one this checkout used last,
// if it is free; else one past the highest instance answering in the block, skipping ports held by
// anything else; else the lowest free one. Saved to run/dashboard-port.
export async function pickDashboardPort({ skip = [] } = {}) {
  const pinned = flagStr('port') ?? loadSettings().dashboard_port;
  const span = `${PORT_RANGE[0]}-${PORT_RANGE.at(-1)}`;
  if (pinned != null) {
    const port = Number(pinned);
    return { port, pinned: true, warn: PORT_RANGE.includes(port) ? null : `port ${port} is outside ${span}: the hub won't list it` };
  }
  const file = path.join(runDir, 'dashboard-port');
  const last = Number(readText(file)?.trim());
  if (PORT_RANGE.includes(last) && !skip.includes(last) && (await portFree(last))) return { port: last, warn: null };
  const hellos = await Promise.all(PORT_RANGE.map((p) => probeHello(p)));
  const top = PORT_RANGE.filter((_, i) => hellos[i]).pop();
  const order = top === undefined ? PORT_RANGE : [...PORT_RANGE.filter((p) => p > top), ...PORT_RANGE.filter((p) => p <= top)];
  for (const p of order) {
    if (skip.includes(p) || hellos[PORT_RANGE.indexOf(p)] || !(await portFree(p))) continue;
    fs.mkdirSync(runDir, { recursive: true });
    fs.writeFileSync(file, `${p}\n`);
    return { port: p, warn: null };
  }
  die(`every dashboard port in ${span} is taken: stop an instance, or pin one with "dashboard_port" in settings.md (the hub won't list a port outside ${span})`);
}

/* personHeader start */
// kit-252: which of the box's people gave an owner action. The box's gateway says so in
// x-devteam-person (presence@1 §4's form). A dashboard or the hub, once a request has passed every
// check it makes today, hands that person to the action's own child alone, as DEVTEAM_PERSON (JSON),
// and the child's owner lines carry it as person (logLineFor, operatorAppend). Attribution, never
// authority (design P6): nothing reads it to decide who may do what, and with no header nothing
// changes (a laptop, or a gateway from before people).
// Read once, as the script loads, and taken out of this process's environment: nothing it starts (a
// tmux server, an agent, a gate's command, gh) ever inherits a person.
export const ENV_PERSON = process.env.DEVTEAM_PERSON;
export const PERSON_ID = /^[A-Za-z0-9._:@/-]{1,64}$/;
export const PERSON_NAME_ENCODED = /^(?:[A-Za-z0-9\-_.!~*'()]|%[0-9A-Fa-f]{2})+$/;
export const PERSON_NAME_BYTES = 80;
export const PERSON_TOO_LONG = 'That is too long with your name on it; shorten it.';
export const PERSON_MALFORMED = "the request's person (x-devteam-person) is malformed";
export const personNameBytes = (s) => Buffer.byteLength(JSON.stringify(s)) - 2;
export const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
// The one rule for a person, wherever one is read: { id, name } and nothing else; the id §4's; the
// name a non-empty, whole string (no lone surrogate) of at most 80 bytes of JSON without its quotes.
export function personOk(p) {
  return isObj(p) && Object.keys(p).length === 2 && typeof p.id === 'string' && PERSON_ID.test(p.id) && typeof p.name === 'string' && p.name !== '' && !LONE_SURROGATE.test(p.name) && personNameBytes(p.name) <= PERSON_NAME_BYTES;
}
// §4's cut: the longest start, by whole characters, of at most 80 bytes of JSON.
export function cutPersonName(name) {
  let out = '';
  let n = 0;
  for (const ch of name) { const b = personNameBytes(ch); if (n + b > PERSON_NAME_BYTES) break; out += ch; n += b; }
  return out;
}
// A request's person: null with no header, { bad: true } for anything §4 refuses (a second header
// included), else { id, name }, the name decoded and cut.
export function requestPerson(req) {
  const vs = [];
  for (let i = 0; i < req.rawHeaders.length; i += 2) if (req.rawHeaders[i].toLowerCase() === 'x-devteam-person') vs.push(req.rawHeaders[i + 1]);
  if (!vs.length) return null;
  const m = vs.length === 1 ? /^([^;]*);name=(.*)$/.exec(vs[0]) : null;
  if (!m || !PERSON_ID.test(m[1]) || !PERSON_NAME_ENCODED.test(m[2])) return { bad: true };
  const bytes = [];
  for (let i = 0; i < m[2].length;) { if (m[2][i] === '%') { bytes.push(parseInt(m[2].slice(i + 1, i + 3), 16)); i += 3; } else { bytes.push(m[2].charCodeAt(i)); i += 1; } }
  let name;
  try { name = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes)); } catch { return { bad: true }; }
  const cut = cutPersonName(name);
  return cut ? { id: m[1], name: cut } : { bad: true };
}
// This command's person, from its server: null unset; set but not a person, it dies before anything
// is written.
export let envPersonRead;
export function envPerson() {
  if (ENV_PERSON === undefined) return null;
  if (envPersonRead === undefined) {
    let p = null;
    try { p = JSON.parse(ENV_PERSON); } catch {}
    if (!personOk(p)) die('DEVTEAM_PERSON is not a person');
    envPersonRead = { id: p.id, name: p.name };
  }
  return envPersonRead;
}
// An owner action's env with its request's person, for that child alone.
export const personEnv = (env, person) => (person ? { ...env, DEVTEAM_PERSON: JSON.stringify({ id: person.id, name: person.name }) } : env);
/* personHeader end */
// An owner action a server runs (a dashboard's, or the hub's for the operator's threads): replied to
// as soon as the child says it is done (its reply pipe, fd 3), before it types into a pane; what it
// says on stderr after that goes to the log. A child that exits without replying (refused, or an
// older script) is answered from its exit.
export function runOwnerAction(args, { env, timeout = 0, input = null, log = () => {}, cwd = mainRoot } = {}) {
  return new Promise((resolve) => {
    // a child that can't start (E2BIG: an argument over 128 KiB; EAGAIN, ENOMEM) is this action's
    // failure, never a throw out of the server's request, which would end the dashboard
    let child;
    try { child = trackChild(spawn(process.execPath, [ENTRY, ...args], { cwd, env: { ...env, DEVTEAM_REPLY_FD: '3' }, stdio: ['pipe', 'pipe', 'pipe', 'pipe'] })); } catch (e) { return resolve({ ok: false, code: 1, stdout: '', stderr: `devteam: ${args.slice(0, 2).join(' ')} could not start (${e?.code ?? 'error'}); nothing was saved` }); }
    let so = '';
    let se = '';
    let rp = '';
    let done = false;
    let killed = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    const timer = timeout ? setTimeout(() => { killed = true; child.kill('SIGKILL'); }, timeout) : null;
    child.stdin.on('error', () => {});
    child.stdout.on('data', (c) => { so += c; });
    child.stderr.on('data', (c) => { se += c; });
    child.stdio[3].on('data', (c) => {
      rp += c;
      if (!rp.includes('\n')) return;
      let o = null;
      try { o = JSON.parse(rp.slice(0, rp.indexOf('\n'))); } catch {}
      if (o && typeof o.out === 'string') { if (timer) clearTimeout(timer); finish({ ok: true, code: 0, stdout: o.out, stderr: '' }); }
    });
    child.stdio[3].on('error', () => {});
    child.on('error', (e) => finish({ ok: false, code: 1, stdout: so, stderr: `devteam: ${e.message}` }));
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      if (done) { const late = se.split('\n').filter(Boolean); if (late.length) log(`${args.slice(0, 2).join(' ')}: ${late.join(' | ')}`); return; }
      finish({ ok: code === 0, code: code ?? 1, stdout: so, stderr: killed ? `devteam: ${args.slice(0, 2).join(' ')} took over ${timeout / 1000} s and was stopped` : se });
    });
    child.stdin.end(input ?? undefined);
  });
}
// The environment an owner action runs in: nothing that says an agent's session started the server.
// TMUX_PANE too: a server started in the supervisor's pane would have ownerWriter refuse every
// action as the supervisor's (TMUX stays, so the children's tmux finds the same server).
export function ownerActionEnv(channel) {
  const env = { ...process.env, DEVTEAM_CHANNEL: channel };
  // and never the server's own person (kit-252): a child gets only its request's (personEnv)
  for (const k of ['TMUX_PANE', 'DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_PERSON']) delete env[k];
  return env;
}
// The hub: every dashboard tries to serve 127.0.0.1:HUB_PORT (unless the box's image serves it:
// DEVTEAM_IMAGE_HUB, cmdDashboard), and so does `devteam.mjs hub` alone (cmdHub), which the box's boot
// starts from the image's kit. The one that gets it lists every
// instance in the block by asking each port /api/hello: a tab per instance, with that instance's
// own dashboard in a sandboxed frame on its own address. No proxy, its own Host only, a page that
// fetches only from itself and frames only the block. It does nothing in any project: the page's
// Overview can run, drain and park a fleet, but not through this server: it asks that project's
// dashboard, in its frame, and the dashboard posts to itself (index.html, "The hub's Overview").
// The one thing it keeps and the one thing it does are the owner's threads with the machine's
// operator (operator threads, below): under /operator/ it lists them, and takes the owner's turns
// as a dashboard takes an owner action, each run as the owner's own command, which types the turn
// into the operator's pane. The store is beside the operator, not in this process, so the hub still
// moves when its dashboard stops: the others retry. Something that isn't a devteam hub on the
// port: logged once, and a dashboard stops trying; the hub alone (standalone) keeps retrying whatever
// holds the port, and never exits for it.
// The list, /instances.json: { hub: 1, kit, image?, down?, instances }. down: true is never a hub's:
// only the box's gateway sets it, on the empty list it serves when no hub answers (cloud/gateway.mjs). kit is the release serving the hub,
// fixed when it starts: hub --release's, with image: true (only the box's boot passes it, so no other
// hub can claim the image's release); else the running kit's own version (kitVersion()) when it is its
// project's own checkout, or null (no project, or a kit run against someone else's: ownKitVersion). No hub reads DEVTEAM_KIT_RELEASE: the box's ENV reaches every process there.
// The rule for the list: an additive change keeps hub: 1; anything else bumps it.
export const HUB_BODY_MAX = 20000;
// The hub's owner actions, each the arguments of the owner's command or null: checked here before
// anything is spawned, and by the command again. The owner's words always go after --, so words
// that start with -- stay words; a title and a subject as --key=value, kept whole whatever they hold.
export const hubTurnOk = (v) => typeof v === 'string' && !!v.trim() && Buffer.byteLength(v.trim()) <= TURN_MAX && encodedBytes(v.trim()) <= TURN_ENCODED_MAX;
// Why the owner's message is too long for one turn, in their terms, or null.
export const hubTurnTooLong = (v) => {
  const t = v.trim(), b = Buffer.byteLength(t), e = encodedBytes(t);
  if (b > TURN_MAX) return `That message is ${b.toLocaleString('en-US')} bytes, and the most it holds is ${TURN_MAX.toLocaleString('en-US')}: shorten it by ${(b - TURN_MAX).toLocaleString('en-US')} byte${b - TURN_MAX === 1 ? '' : 's'}. Your text is still in the box; nothing was saved.`;
  if (e > TURN_ENCODED_MAX) return `That message has too many quotation marks, line breaks or backslashes to keep (each takes two places): shorten it by about ${(e - TURN_ENCODED_MAX).toLocaleString('en-US')} of them or other characters. Your text is still in the box; nothing was saved.`;
  return null;
};
export const HUB_ACTIONS = {
  'thread-new': (b) => {
    const title = typeof b.title === 'string' && b.title.trim() ? b.title.trim() : null;
    if (!hubTurnOk(b.text) || (b.title !== undefined && (!title || title.length > THREAD_TITLE_MAX || UNSAFE_TEXT.test(title))) || (b.subject != null && operatorSubjectProblem(b.subject))) return null;
    // a press's files as the command's --files: none or an empty list is none; only the count is checked
    // here, the command checks the rest (attachedFiles)
    const files = b.files === undefined ? [] : b.files;
    if (!Array.isArray(files) || files.length > FILES_MAX) return null;
    return ['operator-thread', 'new', ...(files.length ? [`--files=${JSON.stringify(files)}`] : []), ...(title ? [`--title=${title}`] : []), ...(b.subject != null ? [`--subject=${JSON.stringify(b.subject)}`] : []), '--', b.text.trim()];
  },
  'thread-say': (b) => {
    const files = b.files === undefined ? [] : b.files;
    if (!Array.isArray(files) || files.length > FILES_MAX) return null;
    return OPERATOR_THREAD_ID.test(b.id ?? '') && hubTurnOk(b.text) ? ['operator-thread', 'say', b.id, ...(files.length ? [`--files=${JSON.stringify(files)}`] : []), '--', b.text.trim()] : null;
  },
  // the rest keep no files, so a press that sends some is refused, never taken without them
  'thread-close': (b) => ((b.files === undefined || JSON.stringify(b.files) === '[]') && OPERATOR_THREAD_ID.test(b.id ?? '') ? ['operator-thread', 'close', b.id] : null),
  'thread-reopen': (b) => ((b.files === undefined || JSON.stringify(b.files) === '[]') && OPERATOR_THREAD_ID.test(b.id ?? '') && (b.text === undefined || b.text === '' || hubTurnOk(b.text)) ? ['operator-thread', 'reopen', b.id, ...(b.text?.trim() ? ['--', b.text.trim()] : [])] : null),
  start: (b) => (b.files === undefined || JSON.stringify(b.files) === '[]' ? ['operator-thread', 'start'] : null),
};
