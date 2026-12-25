/* imports start */
import fs from 'node:fs';
import path from 'node:path';
import { ACK_BY_MAX_DAYS } from './move-findings.mjs';
import { CHORES } from './state.mjs';
import { DAY } from './base.mjs';
import { DONE_ELSEWHERE_WORDS } from './holds.mjs';
import { GOAL_MET_CHECK_CHOICES } from './goals.mjs';
import { GOAL_MET_CHOICES } from './goals.mjs';
import { KIT_CLASSES } from './settings.mjs';
import { MERGE_HOLD_CAP_MS } from './settings.mjs';
import { SETTINGS_DEFAULTS } from './settings-defaults.mjs';
import { SETTING_SHAPES } from './settings.mjs';
import { ackIndex } from './acks.mjs';
import { ackSpent } from './acks.mjs';
import { agentExited } from './panes.mjs';
import { backgroundWork } from './panes.mjs';
import { brokenDeps } from './holds.mjs';
import { builtinDuties } from './chores.mjs';
import { byTime } from './log-sync.mjs';
import { calls } from './log-sync.mjs';
import { cantStartCover } from './holds.mjs';
import { capOf } from './holds.mjs';
import { causeNow } from './orient.mjs';
import { choreDropHolding } from './goals.mjs';
import { choreDropNames } from './goals.mjs';
import { choreFacts } from './goals.mjs';
import { choreGoal } from './goals.mjs';
import { choreIdle } from './state.mjs';
import { choreLatest } from './goals.mjs';
import { choreTitle } from './goals.mjs';
import { choreToken } from './goals.mjs';
import { command } from './state.mjs';
import { compareRelease } from './pr-checks.mjs';
import { componentsOf } from './graph.mjs';
import { correctionOf } from './log-sync.mjs';
import { currentMilestone } from './goals.mjs';
import { currentReadings } from './goals.mjs';
import { dateOnly } from './base.mjs';
import { decisionAuthorityGap } from './questions.mjs';
import { defaultGap } from './questions.mjs';
import { die } from './base.mjs';
import { draining } from './fleet.mjs';
import { effectivePriorities } from './holds.mjs';
import { features } from './graph.mjs';
import { finalsHold } from './reviews.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { freedAt } from './graph.mjs';
import { git } from './base.mjs';
import { goalAtTarget } from './goals.mjs';
import { goalChangeProblem } from './log-sync.mjs';
import { goalCheck } from './goals.mjs';
import { goalFeatures } from './goals.mjs';
import { goalMetBasis } from './goals.mjs';
import { goalMode } from './holds.mjs';
import { goalReadings } from './goals.mjs';
import { handledMessages } from './log-sync.mjs';
import { heldPending } from './panes.mjs';
import { holdCauseWords } from './orient.mjs';
import { holdEnd } from './orient.mjs';
import { holdEndWords } from './orient.mjs';
import { holdView } from './holds.mjs';
import { isActive } from './graph.mjs';
import { isHeld } from './graph.mjs';
import { isObj } from './canvas-command.mjs';
import { isRecordKeeping } from './chore-idle.mjs';
import { isResearchSpike } from './chores.mjs';
import { isUpkeep } from './holds.mjs';
import { ladder } from './links.mjs';
import { landedSha } from './graph.mjs';
import { lastLaunches } from './accounts.mjs';
import { lastPhaseOf } from './fleet.mjs';
import { linePlace } from './reviews.mjs';
import { liveDecision } from './probes.mjs';
import { liveSessions } from './holds.mjs';
import { loadSettings } from './settings.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { mainCommitOf } from './repos.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { mainSettings } from './reviews.mjs';
import { measureOf } from './goals.mjs';
import { memo } from './graph.mjs';
import { memoryFull } from './hub/operator.mjs';
import { mergeShaFor } from './repos.mjs';
import { mergedAt } from './repos.mjs';
import { moveAgeWords } from './move-findings.mjs';
import { moveKeyOf } from './move-findings.mjs';
import { movesReadAt } from './move-findings.mjs';
import { newer } from './box-pins.mjs';
import { notSchedulable } from './holds.mjs';
import { nowIso } from './base.mjs';
import { openCycles } from './holds.mjs';
import { openTrialsOf } from './chore-idle.mjs';
import { out } from './base.mjs';
import { overlapsActive } from './holds.mjs';
import { owedIn } from './responder.mjs';
import { paneBusy } from './panes.mjs';
import { paneWaiting } from './panes.mjs';
import { planners } from './panes.mjs';
import { plural } from './questions.mjs';
import { projectInRepo } from './state.mjs';
import { questionWaitsOn } from './secrets.mjs';
import { questions } from './log-sync.mjs';
import { reached } from './goals.mjs';
import { readLog } from './log-sync.mjs';
import { readyOrderBy } from './holds.mjs';
import { readySince } from './holds.mjs';
import { recurringChores } from './chores.mjs';
import { recurringFailures } from './chores.mjs';
import { recurringRegistry } from './state.mjs';
import { releaseParts } from './pr-checks.mjs';
import { repo } from './repos.mjs';
import { repoOfTicketLink } from './repos.mjs';
import { rest } from './state.mjs';
import { retroDue } from './chore-idle.mjs';
import { rungFor } from './trust.mjs';
import { rungHistory } from './trust.mjs';
import { sameAnswer } from './questions.mjs';
import { sessionEndedAt } from './sessions.mjs';
import { sessionGoals } from './holds.mjs';
import { sessionSuspended } from './accounts.mjs';
import { settledByLanding } from './sessions.mjs';
import { sh } from './base.mjs';
import { slug } from './base.mjs';
import { startsInFlight } from './hub/health-room.mjs';
import { stoppedLaunch } from './graph.mjs';
import { suspendedHeldKey } from './accounts.mjs';
import { threadChoreSlug } from './goals.mjs';
import { threadNamerContext } from './goals.mjs';
import { threadNamerLive } from './goals.mjs';
import { threadNamerSources } from './goals.mjs';
import { threadNamers } from './goals.mjs';
import { threadSessionSlots } from './responder.mjs';
import { threadViews } from './threads.mjs';
import { ticketGoals } from './holds.mjs';
import { ticketMode } from './holds.mjs';
import { tickets } from './graph.mjs';
import { tmuxSession } from './base.mjs';
import { turnsByThread } from './responder.mjs';
import { untrackedKitStarted } from './goals.mjs';
import { upkeepOrVirtual } from './holds.mjs';
import { workerState } from './graph.mjs';
import { workersActive } from './holds.mjs';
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
//               duty:retro) and "record:<id>" (a loop record: a corrected act or decision, a trial with
//               no outcome)
//   move        the row's key, kebab-case (e.g. ask-goal-met)
//   words       a plain sentence for the owner (e.g. "Ask you whether it is met")
//   holder      owner | supervisor | planner | worker | nobody
//   ref         null, or { kind, id, url }: kind q | m | ticket | goal | chore | pr | o | t | a; id the
//               question's, message's, ticket's, goal's or chore branch's id as a string, o a follow-up
//               observation's id, t a thread's id, a an act's id, or for a pr the PR number as an
//               integer; url the PR's URL on a pr ref, absent on every other kind; an L1 record:<id> on
//               a decision carries null (its id is the subject's)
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
//               end that wait on no other, each its own move, stuck by rootStuck(); a merge-held root
//               also carries its "until", and read back from a cache past it the wait is stalled
//   chore       on a chore: move only (absent on every other): { branch: "chore-<slug>", ahead: the
//               commits main lacks, pr: null | { number, url }, for: [ the refs from chore start --for ],
//               goal: the first goal its --for refs name (goal:<id> or a bare goal id), else "upkeep";
//               goal is optional (kit-176): a move from an older kit has none, read as upkeep }
//   wait        on a ticket move whose hold names its causes (held_for) only, absent on every other:
//               { "causes": [ { "ref", "words", "state" } ], "until": null | "<YYYY-MM-DD>" }: each cause
//               as held_for gives it (ref), in words, and its state open | resolved | failed
//               (waitCause()); until the hold's held_until. A page shows what the hold waits on from it
//               without a second read
//   until       on a merge-held move only (a repo's merge hold, merge hold; a copy as another move drops it), absent on every other: the ISO
//               time the hold ends (its until, capped at 48 h after it was set); read back from a cache
//               past that time the move is stalled, not waiting
// Every field but chore, wait, chain and until is always present; ref, command, quiet, via and flag carry null,
// never go missing.
//
// Its five places:
//   1. moves --json: { "next_move": 1, "moves": [ … ] }
//   2. /api/data: next_moves, the same array
//   3. each goal view (goal show, goal list --json, /api/data ooda.goals[]): next_move, its own move or null;
//      goal show of the Upkeep goal isn't a goal view and has no next_move (chore moves carry its work); a
//      met goal's is null unless it left work open (G1b, kit-578), an abandoned goal's always null
//   4. the hub's cache, run/cache/next-moves.json: { "next_move": 1, "at": "<ISO>", "moves": [ … ] }, the
//      goals' moves only (no chore moves): the running goals', and a met goal's G1b
//   5. hello's pulse.next: one move (the top flagged, else top-priority, running goal's), or null
// Additive changes keep @1; a renamed or removed field, or a changed meaning, bumps it. Fixtures:
// test/fixtures/next-moves/, and for the waits goal's additions (its subjects, ref kinds o, t and a, and
// wait) test/fixtures/waits/. via gains no values: the new rows copy moves from tickets and chores.
// The closed lists, one per line (test/next-moves.test.mjs reads them):
// values fields: subject | move | words | holder | ref | title | since | command | covered_by | quiet | via | flag | rung | chore | wait | chain | until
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
  return memo('next-moves', () => [...goalMovesNow(), ...ticketMoves().values(), ...planners().map(plannerMove), ...dutyMoves(), ...choreMoves(), ...followUpMoves(), ...threadMoves(), ...answerMoves()]);
}
// A follow-up (kit-574): an observation of kind follow-up in this log. A ticket's from and a chore's
// --for cite one by its o- id.
export const isFollowUp = (id) => { const o = logGet(id); return o?.type === 'observation' && o.kind === 'follow-up'; };
// The follow-up rows (F, designs/every-wait-names-its-cause-and-every-put.md, "Follow-ups"): each
// follow-up written at or after FOLLOW_UPS_FROM is one move, subject follow-up:<o-id>, until a ticket,
// chore or question carries it to the end or a noise ruling ends it. Its citers: any ticket's from,
// a chore's latest chore-start --for refs (choreLatest), a question's evidence, each in its state by
// causeNow (a chore as of its record, so a merge or drop before it doesn't count). First match wins:
//   F0 a live orient-noise decision names it, or no citer is open and one has landed: no move.
//   F1 a citer is open (tickets, then chores, then questions): the ticket's or chore's move via it,
//      or the question's (the owner's answer). A chore the tick hasn't read yet (no chore move) is
//      "Carried by chore-<slug>", the supervisor's, never owed and no wait, so it stalls in a day.
//   F2 otherwise (nothing cites it, or every citer was superseded, dropped or withdrawn): "Ticket it,
//      ask, or rule it out", the supervisor's, since the later of the note and the last citer's end;
//      never owed (the tick handles follow-ups; a worker may leave several), stalled after
//      next_move_stall_hours.
// The cut-off: before this kit a follow-up was a sentence nothing read, and a fleet's old ones would
// all turn stalled at once; the supervisor re-records those still live. It is the day the kit's
// final review was asked for, never later than the day its tests run.
export const FOLLOW_UPS_FROM = '2026-12-09T00:00:00.000Z';
export function followUpMoves() {
  return memo('follow-up-moves', () => {
    const fus = logObjects('observation').filter((o) => o.kind === 'follow-up' && typeof o.created_at === 'string' && o.created_at >= FOLLOW_UPS_FROM);
    if (!fus.length) return [];
    const ids = new Set(fus.map((o) => o.id));
    const ruled = new Set(logObjects('decision').filter((d) => d.class === 'orient-noise' && liveDecision(d)).flatMap((d) => d.refs ?? []));
    const cites = new Map();
    const cite = (o, ref, at) => { if (typeof o === 'string' && ids.has(o)) (cites.get(o) ?? cites.set(o, []).get(o)).push({ ref, at }); };
    for (const t of tickets().values()) for (const o of Array.isArray(t.from) ? t.from : []) cite(o, t.id, null);
    for (const [branch, a] of choreLatest()) if (typeof branch === 'string' && branch.startsWith('chore-')) for (const o of (a.refs ?? []).slice(1)) cite(o, `chore:${branch.slice(6)}`, a.created_at);
    const qs = questions();
    for (const q of qs) for (const o of Array.isArray(q.evidence) ? q.evidence : []) cite(o, q.id, null);
    const tm = ticketMoves();
    const cm = new Map(choreMoves().map((m) => [m.subject, m]));
    const res = [];
    for (const o of fus) {
      if (ruled.has(o.id)) continue; // F0: ruled out
      const detail = String(o.detail ?? '').trim() || o.id;
      const subject = `follow-up:${o.id}`;
      const title = `${detail.charAt(0).toUpperCase()}${detail.slice(1)}`;
      const now = (cites.get(o.id) ?? []).map((c) => ({ ...c, n: causeNow(c.ref, c.at) })).filter((c) => c.n);
      const open = now.filter((c) => c.n.state === 'open');
      let m = null;
      for (const c of open) {
        if (c.n.form === 'ticket' && tm.get(c.n.id)) m = copiedMove(subject, title, tm.get(c.n.id));
        else if (c.n.form === 'chore') {
          const src = cm.get(`chore:${c.n.id}`);
          m = src ? copiedMove(subject, title, src) : newMove(subject, title, { move: 'carried-by-chore', words: `Carried by chore-${c.n.id}: ${detail}`, holder: 'supervisor', ref: { kind: 'chore', id: `chore-${c.n.id}` }, since: c.at, command: `chore pr ${c.n.id} --title "…", or chore drop ${c.n.id} --reason "…"`, neverOwed: true });
        } else if (c.n.form === 'q') { const q = qs.find((x) => x.id === c.n.id); if (q) m = newMove(subject, title, askedMove(q)); }
        if (m) break;
      }
      if (m) { res.push(m); continue; } // F1
      if (!open.length && now.some((c) => c.n.state === 'resolved')) continue; // F0: landed, none open
      const since = [o.created_at, ...now.filter((c) => c.n.state === 'failed').map((c) => c.n.since)].filter(Boolean).sort().at(-1);
      res.push(newMove(subject, title, { move: 'ticket-ask-or-rule-out', words: `Ticket it, ask, or rule it out: ${detail}`, holder: 'supervisor', ref: { kind: 'o', id: o.id }, since, command: `ticket add <id> --json '{"from": ["${o.id}"], …}', chore start <slug> --for ${o.id}, ask … --evidence ${o.id}, or decide --class orient-noise --refs ${o.id} -- "…"`, neverOwed: true })); // F2
    }
    return res;
  });
}
// The thread rows (H, designs/every-wait-names-its-cause-and-every-put.md, "Threads bound to work",
// kit-576): each open thread (not resolved, not proposed ready, not an artifact's note, whose notes
// have their own hand-over) that an owner turn waits on or that something names (threadNamers,
// kit-178's list of places) is one move, subject thread:<t-id>. First match wins:
//   H1 an owner turn waits on the supervisor (owedIn, not routed to the responder: thread-waiting's
//      clock): "Reply to you", the supervisor's, since that turn, covered by thread-waiting.
//   H2 a namer is live (threadNamerLive): the first live one's move that has one, copied: a ticket's,
//      a chore's (or a chore PR's), a feature's planner's, or for
//      a question the owner's answer. A live namer with no move here (a chore the tick hasn't read, a
//      PR not from a chore branch): no move; kit-178 counts the thread as accounted for.
//   H3 something names it and nothing live does: "Propose it ready: <namers> landed", the
//      supervisor's, since the last namer's end (causeNow), else the thread's last activity; covered
//      by kit-178's untracked-work on thread:<t-id>, which takes the thread once it is idle, unless a
//      decision since the owner's last word names it (untrackedDecided): then this move stands alone.
// A thread named by nothing (a goal ref names nothing) and owed nothing has no move: kit-178's
// untracked-work is its finding, or none while such a decision tracks it. A page read has no fresh chore or PR list (only the tick does): a
// chore reads live until the log ends it, a PR always (threadNamerContext), so H3 never comes from a guess.
export function threadMoves() {
  return memo('thread-moves', () => {
    const objects = readLog().objects;
    const views = threadViews(objects).filter((v) => v.status === 'open' && !v.ready && v.subject?.kind !== 'artifact');
    if (!views.length) return [];
    const src = threadNamerSources();
    const ctx = threadNamerContext(null, null, src);
    const turns = turnsByThread(objects);
    const tm = ticketMoves();
    const cm = new Map(choreMoves().map((m) => [m.subject, m]));
    let pm = null;
    const plannerOf = (f) => (pm ??= new Map(planners().map(plannerMove).map((m) => [m.subject, m]))).get(`planner:${f}`);
    // a namer's chore slug: a chore namer's own, or a PR's from a chore branch
    const choreOf = (x) => (x.startsWith('chore:') ? x.slice('chore:'.length) : x.startsWith('pr:') ? threadChoreSlug(x.slice('pr:'.length)) : null);
    const res = [];
    for (const v of views) {
      const subject = `thread:${v.id}`;
      const title = String(v.title ?? '').trim() || v.id;
      const ref = { kind: 't', id: v.id };
      const owed = v.waiting === 'supervisor' ? owedIn(turns.get(v.id) ?? [], objects.get(v.id)).find((u) => u.routed_to !== 'responder') : null;
      if (owed) { res.push(newMove(subject, title, { move: 'reply-to-owner', words: 'Reply to you', holder: 'supervisor', ref, since: owed.created_at, command: `thread reply ${v.id} "…"`, covered_by: [{ kind: 'thread-waiting', subject: v.id }] })); continue; } // H1
      const names = threadNamers(v, src);
      if (!names.length) continue;
      const live = names.filter((x) => threadNamerLive(x, ctx));
      if (live.length) { // H2
        for (const x of live) {
          const id = x.slice(x.indexOf(':') + 1);
          const slug = choreOf(x);
          const q = x.startsWith('question:') ? src.questions.find((y) => y.id === id) : null;
          const m = x.startsWith('ticket:') && tm.get(id) ? copiedMove(subject, title, tm.get(id))
            : slug && cm.get(`chore:${slug}`) ? copiedMove(subject, title, cm.get(`chore:${slug}`))
              : q ? newMove(subject, title, askedMove(q))
                : x.startsWith('feature:') && plannerOf(id) ? copiedMove(subject, title, plannerOf(id)) : null;
          if (m) { res.push(m); break; }
        }
        continue;
      }
      // H3: every namer has ended
      const ends = names.map((x) => {
        const id = x.slice(x.indexOf(':') + 1);
        const slug = choreOf(x);
        const c = x.startsWith('ticket:') ? causeNow(id) : x.startsWith('question:') ? causeNow(id) : slug ? causeNow(`chore:${slug}`) : null;
        return c && c.state !== 'open' ? c.since : null;
      }).filter(Boolean).sort();
      const label = (x) => { const k = x.slice(0, x.indexOf(':')); const id = x.slice(x.indexOf(':') + 1); return k === 'chore' ? `chore-${id}` : k === 'pr' ? `PR ${id}` : id; };
      res.push(newMove(subject, title, { move: 'propose-ready', words: `Propose it ready: ${names.map(label).join(', ')} landed`, holder: 'supervisor', ref, since: ends.at(-1) ?? v.activity_at, command: `thread ready ${v.id} --outcome "<what changed, in plain words>"`, covered_by: [{ kind: 'untracked-work', subject }] }));
    }
    return res;
  });
}
// The answer rows (R, designs/every-wait-names-its-cause-and-every-put.md, "Answers carried out",
// kit-577): an owner's answer that approves an act is the supervisor's move, subject answer:<q-id>,
// until lines cite it, every part of it. It reads the ladder and what cites an answer; it never
// authorises or approves anything. An answer is read when:
//   its question is in a class on the ladder (constitution.md's classes or owner_only, ladder()),
//   less ANSWER_CARRY_LEFT_OUT.classes, and of no kind in ANSWER_CARRY_LEFT_OUT.kinds;
//   it approves: the owner's answer matches the recommendation (questionView's matched, the test
//   ownerAnswer() makes), or a default that is the recommendation stands where authorise takes
//   one (a ladder class at rung 2 or more, no defaultGap); and the recommendation is no decline
//   (DECLINE_LABELS);
//   it was given at or after answer_carry_since (UTC midnight), a day no later than
//   ANSWER_CARRY_SINCE: a project may read older answers, never fewer (kit-1535).
// A job change (recurring-edit) is read by the registry's own rule instead (recurringRegistry.live:
// the owner's own pick of Yes, not landed, not superseded by a later question naming its job), so
// R1 shows exactly the answers recurring apply would take.
// It is carried out when lines cite it: with no approves, any decision or act with approved_by, or a
// goal update with approved; with approves parts, a call citing it for each part (authorise spends
// approval part by part). A decision in a decided class (production-remediation, incident-fix,
// release-production) is not yet its carrying out: it counts once an act carries that decision
// (act.decision), once decisionFor would refuse it (corrected, its class dropped to rung 1 after
// it, authority it doesn't have), or, for a remediation, once its answer is older than the
// remediation's valid_minutes (60 by default): then nothing can carry it out (kit-1535).
// A later answer replaces it only when it approves too (one R1 reads) and its question is of the
// same class, goal and ticket with the same approves parts, one at least: with no parts nothing
// says two questions are about the same thing, and an answer that approves nothing withdraws none
// (kit-1535).
//   R1 not carried out: "Carry out your answer: <the question>" (with parts: "… (<n> of <m> parts
//      left)"), the supervisor's, since the answer, ref the question. Owed and stalled by age, as any
//      supervisor move. Its command is what carries an answer of its class (the first part left
//      named): a decided class by a decision citing it with the refs decide requires, then that
//      decision's own command (while such a decision, on the first part left if it has parts, is not
//      yet carried out, the words gain " (decided in <d-id>)" before any parts and the command is
//      that decision's own, with its id); a job change by recurring apply and its chore's merge; a world or kit
//      file, a setting or the strategy (the classes merge --approved takes for them) by the merge
//      that lands it, a part's own merge when the part is a chore or a ticket; any other by an act in
//      its class (with the part left in --refs).
//      With nothing to do, an act in its class citing it ("nothing to do: <why>") ends the move.
// Left out, with why: they have rows of their own, are cited later by design, or need nothing done.
// Classes: goal-change, G4b; goal-met, G4 and G4c; chore-idle, C1b; one-way-door, cited by a
// ticket's approve-plan when it plans; registry-attest, the answer is the record. Kinds (in any
// class): goal-definition, applied by goal set; goal-approval, recorded by goal decide; review, the
// result is itself the answer; owner-action, the owner's own act; trust, the owner's --autonomy
// moves the rung and the answer is the record (an act citing it would borrow a ladder answer for
// something else); one-way-door, a door in any class (isDoorQuestion), cited by approve-plan when its
// ticket plans. A clarification in a ladder class is read like any classed answer: authorise takes it.
// A question with no class is never read (it is in no ladder class).
export const ANSWER_CARRY_LEFT_OUT = Object.freeze({
  classes: Object.freeze(['goal-change', 'goal-met', 'chore-idle', 'one-way-door', 'registry-attest']),
  kinds: Object.freeze(['goal-definition', 'goal-approval', 'review', 'owner-action', 'trust', 'one-way-door']),
});
// A recommendation with one of these labels declines: answering it approves nothing to carry out.
export const DECLINE_LABELS = Object.freeze(['No', 'Not now', 'Not yet', 'Let go', 'Decline', 'Leave it']);
// The default cut-off: the day this kit was built. SETTINGS_DEFAULTS.answer_carry_since says the
// same (it is literal data there); a project may set its own, earlier only.
export const ANSWER_CARRY_SINCE = '2026-12-09';
export function answerMoves() {
  return memo('answer-moves', () => {
    // as main has it (mainSettings), never the working tree's: a change lands in the settings chore,
    // where the owner sees it. Off its shape, or a day after ANSWER_CARRY_SINCE (which would hide
    // answers not carried out), the default.
    const set = mainSettings().answer_carry_since;
    const day = SETTING_SHAPES.answer_carry_since(set) && set < ANSWER_CARRY_SINCE ? set : ANSWER_CARRY_SINCE;
    const from = `${day}T00:00:00.000Z`;
    const L = ladder();
    const read = new Set([...Object.keys(L.classes ?? {}), ...(L.owner_only ?? [])].filter((c) => !ANSWER_CARRY_LEFT_OUT.classes.includes(c)));
    const declines = new Set(DECLINE_LABELS.map((l) => l.toLowerCase()));
    const approves = (v) => {
      if (!v.recommendation || declines.has(String(v.recommendation).trim().toLowerCase())) return false;
      if (v.status === 'answered') return v.matched === true;
      return v.status === 'defaulted' && !!L.classes?.[v.class] && sameAnswer(v.default, v.recommendation) && rungFor(v.class, v.scope) >= 2 && !defaultGap(v);
    };
    const qs = questions();
    const taken = qs.filter((v) => read.has(v.class) && !ANSWER_CARRY_LEFT_OUT.kinds.includes(v.kind) && ['answered', 'defaulted'].includes(v.status) && typeof v.answered_at === 'string' && v.answered_at >= from
      && (v.class === 'recurring-edit' ? recurringRegistry.live(v) && !declines.has(String(v.recommendation).trim().toLowerCase()) : approves(v)));
    if (!taken.length) return [];
    const byQ = new Map();
    for (const c of calls()) if (typeof c.approved_by === 'string') (byQ.get(c.approved_by) ?? byQ.set(c.approved_by, []).get(c.approved_by)).push(c);
    const onGoal = new Set(logObjects('goal').flatMap((g) => (g.updates ?? []).map((u) => u.approved)).filter((x) => typeof x === 'string'));
    const partsKey = (v) => [...(v.approves ?? [])].sort().join(',');
    const hasParts = (v) => (v.approves ?? []).length > 0;
    // the latest answer R1 reads (it approves) of each class, goal, ticket and parts set, one part at
    // least: one later than v's replaces it
    const keyOf = (v) => JSON.stringify([v.class ?? null, v.goal ?? null, v.ticket ?? null, partsKey(v)]);
    const latest = new Map();
    for (const p of taken) if (p.class !== 'recurring-edit' && hasParts(p) && !(latest.get(keyOf(p)) >= p.answered_at)) latest.set(keyOf(p), p.answered_at);
    const replaced = (v) => hasParts(v) && latest.get(keyOf(v)) > v.answered_at;
    // a decided class's decision counts once an act carries it out, or a remediation's answer has
    // lapsed (remediate's own rule: older than valid_minutes, 60 by default)
    const carried = new Set(logObjects('act').map((a) => a.decision).filter((x) => typeof x === 'string'));
    const lapsed = (v, d) => {
      const action = (d.refs ?? []).find((x) => String(x).startsWith('remediation:'))?.slice('remediation:'.length);
      const valid = Number(loadSettings().remediations?.[action]?.valid_minutes ?? 60);
      return Date.now() - Date.parse(v.answered_at ?? v.deadline ?? d.created_at) > (Number.isFinite(valid) && valid > 0 ? valid : 60) * 60000;
    };
    // a decision decisionFor refuses (corrected, its class dropped to rung 1 after it, authority it
    // doesn't have) can't be carried out, and authorise spends no answer twice: it ends the move too
    const dead = (d) => !!correctionOf(d) || (['rung', 'default'].includes(d.authority) && rungHistory(d.class, d.scope ?? null).some((e) => e.by === 'correction' && e.at > d.created_at)) || !!decisionAuthorityGap(d);
    const decisions = new Set(logObjects('decision').map((d) => d.id));
    const counts = (v, c) => !decisions.has(c.id) || !decidedClass(c.class) || carried.has(c.id) || dead(c) || (c.class === 'production-remediation' && lapsed(v, c));
    // what carries an answer: a decided class's own command after its decision; the classes whose
    // answer merge --approved takes for a file or a setting (mergeOwnerFiles, the settings' classes)
    // A decided class's decision names what decide requires in --refs, from the part left, what the
    // question blocks and its ticket, with a placeholder for what they don't name; then the
    // decision's own command:
    //   production-remediation: its one remediation:<action> (and any release:<version>); remediate
    //     <action> --decision, a rollback with --to <release>
    //   incident-fix: the incident it blocks, then the fix ticket (its ticket, else a part that is
    //     not the incident, else <ticket-id>); act --decision
    //   release-production: its target (the part, else its ticket, else what it blocks); merge that
    //     target (a chore, session or plan by --chore, --session, --plan) --decision
    const decided = {
      'production-remediation': (v, part) => {
        const named = [part, ...(v.blocks ?? [])].filter((x) => typeof x === 'string' && /^(remediation|release):/.test(x));
        const r = named.some((x) => x.startsWith('remediation:')) ? [...new Set(named)] : ['remediation:<action>', ...named];
        const action = r.find((x) => x.startsWith('remediation:')).slice('remediation:'.length);
        return { r, then: `remediate ${action}${action === 'rollback' ? ' --to <release>' : ''} --decision <d-id>` };
      },
      'incident-fix': (v, part) => {
        const inc = [part, ...(v.blocks ?? [])].find((x) => typeof x === 'string' && /^[a-z]-\d{8}-/.test(x)) ?? '<incident-id>';
        return { r: [inc, v.ticket ?? (part && part !== inc ? part : '<ticket-id>')], then: 'act --decision <d-id>' };
      },
      'release-production': (v, part) => {
        const t = part ?? v.ticket ?? (v.blocks ?? [])[0] ?? '<ticket-id>';
        const how = [['chore-', '--chore'], ['session-', '--session'], ['plan-', '--plan']].find(([p]) => t.startsWith(p));
        return { r: [t], then: `merge ${how ? `${how[1]} ${t.slice(how[0].length)}` : t} --decision <d-id>` };
      },
    };
    const decidedClass = (c) => Object.hasOwn(decided, c);
    // a decision made and not yet carried out: its own command, from what the decision names
    const carryOut = (d, part) => {
      const refs = (d.refs ?? []).map(String);
      if (d.class === 'incident-fix') return `act --decision ${d.id}`;
      if (d.class === 'production-remediation') {
        const action = refs.find((x) => x.startsWith('remediation:'))?.slice('remediation:'.length) ?? '<action>';
        const rel = refs.find((x) => x.startsWith('release:'))?.slice('release:'.length) ?? '<release>';
        return `remediate ${action}${action === 'rollback' ? ` --to ${rel}` : ''} --decision ${d.id}`;
      }
      const t = part && refs.includes(part) ? part : refs[0] ?? '<ticket-id>';
      const how = [['chore-', '--chore'], ['session-', '--session'], ['plan-', '--plan']].find(([p]) => t.startsWith(p));
      return `merge ${how ? `${how[1]} ${t.slice(how[0].length)}` : t} --decision ${d.id}`;
    };
    const merged = ['strategy-change', 'self-change', 'exterior-change', 'governance-edit', 'process-edit', 'gate-change'];
    const ts = tickets();
    const command = (v, part) => {
      const q = v.id;
      if (v.class === 'recurring-edit') return `recurring apply ${q}, then merge --chore recurring --approved ${q}`;
      if (decided[v.class]) {
        const { r, then } = decided[v.class](v, part);
        // a question with approves parts authorises a decision only for one named in --refs (authorise)
        if (part && !r.includes(part)) r.push(part);
        return `decide --class ${v.class} --approved ${q} --refs ${r.join(' ')} -- "<what you decided>", then ${then}`;
      }
      // a merge carries only the classes it takes an owner's answer for; any other class's part is an act's
      if (merged.includes(v.class)) {
        if (part?.startsWith('chore-')) return `merge --chore ${part.slice('chore-'.length)} --approved ${q}`;
        if (part && ts.has(part)) return `merge ${part} --approved ${q}`;
        if (!part) return `merge <ticket-id> --approved ${q}, or merge --chore <slug> --approved ${q}`;
      }
      return `act --class ${v.class} --approved ${q}${part ? ` --refs ${part}` : ''} -- "<what you did>"`;
    };
    const res = [];
    for (const v of taken) {
      const job = v.class === 'recurring-edit';
      if (!job && replaced(v)) continue;
      const cites = byQ.get(v.id) ?? [];
      const used = cites.filter((c) => counts(v, c));
      const parts = v.approves ?? [];
      let left = [];
      if (parts.length) {
        const done = new Set(used.flatMap((c) => (c.refs ?? []).flatMap((x) => String(x).split(','))));
        left = parts.filter((p) => !done.has(p));
        if (!left.length) continue;
      } else if (!job && (used.length || onGoal.has(v.id))) continue;
      const part = left[0] ?? null;
      // a decided class's decision not yet carried out (on the first part left, if it has parts)
      const open = cites.find((c) => !counts(v, c) && (!part || (c.refs ?? []).flatMap((x) => String(x).split(',')).includes(part)));
      const question = String(v.question ?? '').trim() || v.id;
      const words = `Carry out your answer: ${question}${open ? ` (decided in ${open.id})` : ''}${parts.length ? ` (${left.length} of ${parts.length} parts left)` : ''}`;
      res.push(newMove(`answer:${v.id}`, question, { move: 'carry-out-answer', words, holder: 'supervisor', ref: qRef(v), since: v.answered_at, command: open ? carryOut(open, part) : command(v, part) }));
    }
    return res;
  });
}
// A hold's causes as its rows read them (a ticket's T2f, T2u, T2r, T2w, T2q; a drain's G3f, G3u, G3r),
// each by causeNow() as of the hold (at): null when it names none (T2b, G3), else { wait, row, words,
// since, until, follow }. wait is next-move@1's (each cause as given, in words, in its state now, and
// the hold's date). row is failed (a cause failed; since the first failure, else the hold), date (its
// date has gone by, the day after it UTC, and a cause is still open; since that day), resolved (every
// cause resolved; since the last, else the hold) or open (since the hold). words names the causes the
// row is about, by title and how each ended. follow, on open only: the first open cause that has a
// holder (waitCause's holder_subject: a ticket, chore or goal), whose move T2w copies, else null. A
// cause in no known form reads as open, with no holder.
export function waitRows(causes, until, at) {
  const refs = (Array.isArray(causes) ? causes : []).filter((c) => typeof c === 'string' && c.trim());
  if (!refs.length) return null;
  const day = typeof until === 'string' && until ? until : null;
  const now = refs.map((ref) => ({ ref, c: causeNow(ref, at) }));
  const wait = { causes: now.map(({ ref, c }) => ({ ref, words: holdCauseWords(ref), state: c?.state ?? 'open' })), until: day };
  const words = (xs) => xs.map(({ ref, c }) => (c?.how ? `${c.title ?? c.id} ${c.how}` : holdCauseWords(ref))).join(', ');
  const failed = now.filter((x) => x.c?.state === 'failed');
  if (failed.length) return { wait, row: 'failed', words: words(failed), since: failed.map((x) => x.c.since).filter(Boolean).sort()[0] ?? at, until: day, follow: null };
  const open = now.filter((x) => x.c?.state !== 'resolved');
  const due = day ? Date.parse(`${day}T00:00:00Z`) + 86400000 : NaN;
  if (open.length && Number.isFinite(due) && Date.now() >= due) return { wait, row: 'date', words: words(open), since: isoOf(due), until: day, follow: null };
  if (!open.length) return { wait, row: 'resolved', words: words(now), since: [at, ...now.map((x) => x.c.since)].filter(Boolean).sort().at(-1), until: day, follow: null };
  return { wait, row: 'open', words: words(open), since: at, until: day, follow: open.find((x) => x.c?.holder_subject)?.c ?? null };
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
      const at = (o, why, rest = {}) => ({ move: Object.assign(newMove(`chore:${slug}`, title, o), { chore }), why, ...rest });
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
//   D3 duty:kit-sync and duty:research (kit-1844): a built-in duty with a due rule overdue, a day past
//      due (builtinDuties, timed: it reads the kept releases, never GitHub); since that day was up, so
//      it is owed and then stalled as the retro is; gone once it has run (the release in upstream_base
//      on main, a spike landed). One only due gives none. Started and not run yet, it isn't started
//      again. The sync: an open question of a kit class naming a release newer than upstream_base
//      (ask takes no --approves for one chore) makes it the owner's; an approving answer not yet
//      carried out leaves it waiting on that answer's own move (answer:<q-id>), so one sync presses
//      once; an open chore-devteam-sync-<tag> newer than upstream_base (a branch here or on origin, or
//      a worktree, no drop holding it) is the supervisor's to finish. The spike: an open research
//      spike's move is copied (via: only the ticket presses), unless that move presses nothing (quiet,
//      or a valid wait), when the duty keeps a move of its own on it. The retro has D1, prune the kit
//      runs itself, sensors have no due rule. None at all while a fleet move holds Upkeep.
// A fleet move quiets them as it does the goal rows (a pause doesn't: Upkeep runs through it). Closing a drafted retro is finishing what was
// started, which retro close allows under any hold, so only a park or let-go quiets close-retro.
export function dutyMoves() {
  const mode = goalMode(upkeepOrVirtual());
  const quiet = mode === 'run' ? (draining() ? 'drain' : null) : mode === 'drain' ? 'drain' : 'hold';
  const res = [];
  const wts = () => { try { return fs.readdirSync(path.join(mainRoot, '.worktrees')); } catch { return []; } };
  const r = retroDue();
  if (r.due && r.due_since) {
    // a draft already written since the last retro (its chore worktree, or its chore merged) that no
    // retro close names: the move is to finish and close it. One begun before the retro fell due counts
    const closed = new Set(r.all.map((x) => x.file));
    const named = (d) => d && (!r.last || d >= dateOnly(r.last.at)) && !closed.has(`project/retros/${d}.md`);
    const drafts = [...wts(), ...logObjects('act').filter((a) => a.class === 'merge-chore').map((a) => a.refs?.[0])]
      .map((x) => /^chore-retro-(\d{4}-\d{2}-\d{2})$/.exec(x ?? '')?.[1]).filter(named).sort();
    const d = drafts.at(-1);
    res.push(newMove('duty:retro', 'The retro', d
      ? { move: 'close-retro', words: `Finish the retro of ${d} and close it: ${r.reasons[0]}`, holder: 'supervisor', since: r.due_since, command: `retro close ${d} --summary "…" --refs <ids>`, quiet: quiet === 'hold' ? 'hold' : null }
      : { move: 'hold-retro', words: `Hold the retro: ${r.reasons[0]}`, holder: 'supervisor', since: r.due_since, command: 'retro', quiet }));
  }
  for (const d of quiet ? [] : builtinDuties({ timed: true }).filter((x) => x.state === 'overdue')) {
    const late = `overdue ${plural(d.overdue_days, 'day')}`;
    const since = Date.parse(d.next_due) + DAY;
    if (d.name === 'kit-sync') {
      const base = loadSettings().upstream_base;
      const newer = (t) => !!releaseParts(t) && compareRelease(releaseParts(t), releaseParts(base)) > 0;
      const names = (x) => !!x && KIT_CLASSES.includes(x.class) && (String(x.question ?? '').match(/\bv\d+\.\d+\.\d+\b/g) ?? []).some(newer);
      const q = questions().find((x) => x.status === 'open' && names(x));
      const carry = answerMoves().find((m) => names(logGet(m.ref?.id)));
      // each sync chore's tips (here and on origin), and a worktree's with none
      const tips = new Map();
      for (const l of (git(['for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads/chore-devteam-sync-*', 'refs/remotes/origin/chore-devteam-sync-*'], mainRoot) ?? '').split('\n')) {
        const m = /^refs\/(?:heads|remotes\/origin)\/chore-devteam-sync-(v\d+\.\d+\.\d+) (\S+)$/.exec(l);
        if (m) tips.set(m[1], [...(tips.get(m[1]) ?? []), m[2]]);
      }
      for (const w of wts()) { const t = /^chore-devteam-sync-(v\d+\.\d+\.\d+)$/.exec(w)?.[1]; if (t && !tips.has(t)) tips.set(t, []); }
      const tag = [...tips].filter(([t, shas]) => newer(t) && !(shas.length && shas.every((s) => choreDropHolding(`devteam-sync-${t}`, s)))).map(([t]) => t)
        .sort((a, b) => compareRelease(releaseParts(a), releaseParts(b))).at(-1);
      res.push(newMove('duty:kit-sync', 'The kit sync', q ? askedMove(q) : carry
        ? { move: 'carry-kit-sync', words: `Carry out your answer: sync the kit (${carry.ref.id}): ${late}`, holder: 'supervisor', ref: carry.ref, since, command: carry.command, waiting: true }
        : tag
          ? { move: 'finish-kit-sync', words: `Finish the kit sync to ${tag}: ${late}`, holder: 'supervisor', since, command: `chore pr devteam-sync-${tag} --title "…", then merge --chore devteam-sync-${tag}` }
          : { move: 'start-kit-sync', words: `Sync the kit to its newest release (kit-sync, now on ${base}): ${late}`, holder: 'supervisor', since, command: 'chore start devteam-sync-<tag>' }));
    } else if (d.name === 'research') {
      const spike = [...ticketMoves().values()].find((m) => isResearchSpike(logGet(m.subject.slice('ticket:'.length))));
      const id = spike?.subject.slice('ticket:'.length);
      res.push(spike && !spike.quiet && spike.flag !== 'waiting' ? copiedMove('duty:research', 'The research spike', spike, { words: `The research spike, ${late}: ${spike.words}` })
        : spike ? newMove('duty:research', 'The research spike', { move: 'research-spike-waits', words: `The research spike ${id} waits (${spike.words}): ${late}`, holder: 'supervisor', ref: { kind: 'ticket', id }, since, command: `waits ${id}` })
          : newMove('duty:research', 'The research spike', { move: 'start-research', words: `Start a research spike: ${late}`, holder: 'supervisor', since, command: `ticket add <component>-<NN>-research-<topic> --json '{"kind": "spike", "feature": "chores", …}'` }));
    }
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
  // L1 record:<id>: a call (calls()) the owner corrected, with no repair since (correctionOf); since the
  //    correction; gone once `repair` records one. A supervisor's own correction at a retro is the retro's.
  // L2 record:<a-id>: an improvement-trial act no outcome names (openTrialsOf), older than
  //    retro_every_days; since the trial plus retro_every_days; gone once an outcome observation names it.
  // One move per record: a corrected trial with no repair is L1 until repaired.
  const seen = new Set();
  for (const a of calls()) {
    const c = correctionOf(a);
    if (!c || c.repaired || writerClass(c.by) !== 'owner') continue;
    seen.add(a.id);
    res.push(newMove(`record:${a.id}`, a.what, { move: 'repair-correction', words: `Repair what was corrected: ${a.what}`, holder: 'supervisor', ref: a.type === 'act' ? { kind: 'a', id: a.id } : null, since: c.at, command: `repair ${a.id} --how undo|fix-ticket|none`, quiet }));
  }
  const every = moveSetting('retro_every_days') * DAY;
  for (const a of openTrialsOf()) {
    if (seen.has(a.id) || Date.now() - Date.parse(a.created_at) < every) continue;
    res.push(newMove(`record:${a.id}`, a.what, { move: 'record-outcome', words: `Record the trial's outcome: ${a.what}`, holder: 'supervisor', ref: { kind: 'a', id: a.id }, since: Date.parse(a.created_at) + every, command: `observe --kind outcome --subject process --refs ${a.id} --valence -1|0|1 --detail "<the measured change>"`, quiet }));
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
  // (a cached merge hold likewise once past its until, else MERGE_HOLD_CAP_MS from its start; and a
  // cached wait on tickets once a root's merge hold, its chain's until, has ended: the root's own state)
  if (m.flag === 'waiting' && (m.chain?.roots ?? []).some((r) => r?.move === 'merge-held' && Date.now() > Date.parse(r.until ?? ''))) return { flag: 'stalled', rung: 2 };
  if (m.flag === 'waiting') return (m.move === 'merge-line' && Date.now() - Date.parse(m.since) > MERGE_LINE_STOPPED_MS) || (m.move === 'merge-held' && Date.now() > (Date.parse(m.until ?? '') || Date.parse(m.since) + MERGE_HOLD_CAP_MS)) ? { flag: 'stalled', rung: 2 } : { flag: 'waiting', rung: 0 };
  // stalled at once (T9b, T9c, a line behind a stuck root) stays stalled when read back from the cache
  if (m.flag === 'stalled') return { flag: 'stalled', rung: 2 };
  if (m.holder === 'nobody') return { flag: 'none', rung: 0 };
  const age = Date.now() - Date.parse(m.since);
  if (age > moveSetting('next_move_stall_hours') * 3600000) return { flag: 'stalled', rung: 2 };
  if (m.holder === 'supervisor' && age > moveSetting('next_move_owed_minutes') * 60000) return { flag: 'owed', rung: 1 };
  return { flag: null, rung: 0 };
}
export function newMove(subject, title, o) {
  const m = { subject, move: o.move, words: o.words, holder: o.holder, ref: o.ref ?? null, title, since: isoOf(o.since), command: o.command ?? null, covered_by: o.covered_by ?? [], quiet: o.quiet ?? null, via: null, flag: null, rung: 0, ...(o.move === 'merge-held' && o.until ? { until: isoOf(o.until) } : {}) };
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
  // owed or stalled by age alone, and its own finding set aside with a reason since it began
  // (moveAckWait): a recorded wait, not a stuck one, while that ack lives. A move stalled at once
  // (stalledNow: a broken graph, T9b and T9c, a stopped merge line) stays stuck, and so does one acked
  // through the budget. What it was raised as is kept off the contract (setAside, not enumerable:
  // moves --json and the cache never carry it); the readers that judge stuck work (moveFindings,
  // stuckMovesOf, stuckItems) read the move as raised, { ...m, ...m.setAside }
  const w = !o.stalledNow && ['owed', 'stalled'].includes(m.flag) && !moveAcked(m) ? moveAckWait(m) : null;
  if (w) {
    const raised = { flag: m.flag, rung: m.rung, words: m.words };
    Object.assign(m, { flag: 'waiting', rung: 0, words: `${m.words}; set aside until ${w.until.slice(0, 16)}Z: ${w.reason}` });
    Object.defineProperty(m, 'setAside', { value: raised, enumerable: false, configurable: true });
  }
  return m;
}
// The newest live ack on a move's own finding of the kind it is in now (move-owed while owed,
// move-stalled while stalled, as metrics' ackOf matches them), written with a reason (ack: source ack)
// by the supervisor or the owner since the move began. A stalled move is set aside only by a dated ack
// (ack --next --by; supervisor.md §3, step 9). An ack lives as metrics reads it: a dated one until its
// until, at most ACK_BY_MAX_DAYS from when it was written; any other finding_ack_hours. An ack of a
// cover is on the cover, never on the move; a move-owed ack never carries over once the move stalls;
// the owner's Inbox Yes (source question) sets no move aside here. { kind, reason, until }, or null.
export function moveAckWait(m, now = Date.now()) {
  const kind = m.flag === 'owed' ? 'move-owed' : 'move-stalled';
  const since = Date.parse(m.since);
  const lines = memo('move-ack-lines', () => {
    const out = new Map();
    for (const o of logObjects('observation')) {
      if (o.kind !== 'finding-ack' || o.source !== 'ack' || !/^move-(?:owed|stalled) /.test(String(o.subject ?? '')) || !['supervisor', 'owner'].includes(writerClass(o.created_by))) continue;
      if (typeof o.detail === 'string' && o.detail.trim()) out.set(o.subject, [...(out.get(o.subject) ?? []), o]);
    }
    return out;
  });
  const dated = (a) => typeof a.until === 'string';
  const end = (a) => (dated(a) ? Math.min(Date.parse(a.until), Date.parse(a.created_at) + ACK_BY_MAX_DAYS * DAY) : Date.parse(a.created_at) + moveSetting('finding_ack_hours') * 3600000);
  const a = (lines.get(`${kind} ${moveKeyOf(m)}`) ?? [])
    .filter((x) => !(Date.parse(x.created_at) < since) && (kind === 'move-owed' || dated(x)) && end(x) > now)
    .sort(byTime).at(-1);
  return a ? { kind, reason: a.detail.trim(), until: new Date(end(a)).toISOString() } : null;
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
// A copy that changes what the move is drops until (a merge-held move's own).
// A copy of a move set aside by an ack keeps what it was raised as (setAside), so it reads as its source does wherever stuck work is judged. A chore's copy (G16) drops its chore, as every copy drops wait.
export const copiedMove = (subject, title, src, o = {}) => { const { wait, chore, ...rest } = src; const c = { ...rest, ...o, subject, title, via: src.subject }; if (c.move !== 'merge-held') delete c.until; if (src.setAside) Object.defineProperty(c, 'setAside', { value: src.setAside, enumerable: false, configurable: true }); return c; };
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
    : `Waiting behind ${one(roots[0])}${roots.length > 1 ? ` and ${roots.length - 1} more` : ''}: ${ahead}`;
  const chain = { ahead: n, depth: ch.depth, roots: roots.map((r) => ({ id: r.id, move: r.m.move, words: r.m.words, holder: r.m.holder, stuck: r.stuck, ...(r.m.move === 'merge-held' && r.m.until ? { until: r.m.until } : {}) })) };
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
// waiting leaves out a goal whose own row (nextMoves) is a planner's start with a live ack (moveAckWait
// says which, and when it ends), so idle-planning is quiet about it until the ack ends; the row still shows
// the move. The ack is read by the move's age alone: one the kit took stands until its date though it was
// the budget's last (newMove sets no move aside then), and whether the slots or the memory queue the move.
// waiting is worked out only when read: the goal rows call this for full alone, and reading waiting
// there would ask for themselves.
export function idlePlanningGoals(ps = planners()) {
  const busy = new Set(ps.flatMap((p) => p.goals));
  const unplanned = logObjects('goal').filter((g) => {
    if (busy.has(g.id) || ['met', 'abandoned'].includes(g.status) || planAfterBlockers(g).length || goalMode(g) !== 'run') return false;
    const c = goalCheck(g);
    if ((g.status ?? 'draft') === 'draft') return !c.definition.length && !questions().some((q) => q.goal === g.id && q.status === 'open');
    return needsFeatures(g, c);
  }).sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));
  const cap = loadSettings().max_active_planners;
  const startSetAside = (g) => {
    const m = nextMoves().find((x) => x.subject === `goal:${g.id}`);
    if (!m?.command?.startsWith('planner ')) return false;
    const plain = { ...m, quiet: null, flag: null };
    return !!moveAckWait({ ...plain, flag: moveFlag(plain).flag });
  };
  return { get waiting() { return unplanned.filter((g) => !startSetAside(g)); }, cap, full: cap != null && plannerSlots(ps) >= cap };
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
// A met goal's leftovers (kit-578, G1b; designs/every-wait-names-its-cause-and-every-put.md): what
// goal g leaves open once met. Its features' tickets neither merged nor superseded whose goals,
// g aside, are all met or abandoned (a ticket that also serves a goal still running, held or not,
// carries on under it); the planners in flight for it (on its plan branch, not parked: a landed or
// deleted branch is gone) whose goals, g aside, are likewise all met or abandoned; its open
// questions. g's own status plays no part, so the goal-met question reads it before the goal is
// met. Ids oldest first (planners by feature); counts; parts, the counts in plain words ("2
// tickets", "a planner", "1 question"); n, how many in all.
export function metGoalLeftovers(g, qs = questions(), ps = planners()) {
  const feats = goalFeatures(g.id);
  const done = (x) => x.id === g.id || ['met', 'abandoned'].includes(x.status);
  // a planner's goals are ids: one that is no goal holds nothing
  const doneId = (id) => { const x = logGet(id); return x?.type !== 'goal' || done(x); };
  const ts = [...tickets().values()].filter((t) => feats.includes(t.feature) && isActive(t) && !landedSha(t.id) && ticketGoals(t).every(done)).sort((a, b) => a.created_at.localeCompare(b.created_at)).map((t) => t.id);
  const pl = ps.filter((p) => p.goals.includes(g.id) && !p.parked && p.goals.every(doneId)).map((p) => p.feature).sort();
  const q = qs.filter((x) => x.goal === g.id && x.status === 'open').sort((a, b) => a.asked_at.localeCompare(b.asked_at)).map((x) => x.id);
  const counts = { tickets: ts.length, planners: pl.length, questions: q.length };
  return { tickets: ts, planners: pl, questions: q, counts, parts: GOAL_MET_CHOICES.leftParts(counts), n: ts.length + pl.length + q.length };
}
// The goal rows, G1 to G20, first match wins (designs/every-goal-always-has-a-next-move.md). G16
// takes the lead ticket's move, or with no open ticket the oldest open chore
// started --for the goal (kit-293's chore rows). With only, the move of that one goal, its lead
// ticket's move read by ticketMove (the ticket rows' own, while they are being worked out: T2w).
export function goalMovesNow({ only = null, ticketMove = null } = {}) {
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
    if (status === 'met') {
      // what it left open is one supervisor move, since the line that marked it met; each leftover
      // keeps its own move as well
      const left = metGoalLeftovers(g, qs, ps);
      if (left.n) return at({ move: 'finish-leftovers', words: `Finish or drop what it left: ${left.parts.join(', ')}`, holder: 'supervisor', since: (g.updates ?? []).filter((u) => u.status === 'met').at(-1)?.at ?? lastChange }); // G1b
    }
    if (['met', 'abandoned'].includes(status)) return null; // G1
    const mode = goalMode(g);
    if (mode !== 'run') {
      const hv = holdView(g);
      const holder = hv.by === 'owner' ? 'owner' : 'supervisor';
      if (mode === 'park' || mode === 'let-go') return at({ move: mode === 'park' ? 'parked' : 'let-go', words: mode === 'let-go' ? 'Let go' : holder === 'owner' ? 'Parked by you' : 'Parked', holder, quiet: 'hold', since: hv.since ?? lastChange }); // G2
      if (hv.state === 'drained') {
        // a drain that names what it waits on ends as a ticket hold does (T2b): its causes done, or its date gone by
        // the supervisor's drain that names its causes: G3f, G3u, G3r in G3's place (waitRows), covered by
        // goal-drained; the owner's drain and a fleet's stay G3 whatever their causes
        const w = holder === 'supervisor' && !hv.fleet ? waitRows(g.hold_for, g.hold_until, hv.since) : null;
        const command = `goal hold ${id} run --reason "…"`;
        const drained = [{ kind: 'goal-drained', subject: id }];
        if (w?.row === 'failed') return at({ move: 'drain-wait-failed', words: `The drain's wait failed (${w.words}): run it again, or re-plan`, holder, since: w.since, command, covered_by: drained, owedNow: true }); // G3f
        if (w?.row === 'date') return at({ move: 'review-hold', words: `Its hold date passed on ${w.until}: release it or hold it again`, holder, since: w.since, command, covered_by: drained, owedNow: true }); // G3u
        if (w?.row === 'resolved') return at({ move: 'release', words: `Release the drain: ${w.words} is done`, holder, since: w.since, command, covered_by: drained, owedNow: true }); // G3r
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
    // After a No (kit-1604) an owner-read goal is asked again only once the fix for it has merged: a ticket,
    // of any feature, whose title, notes or done_when name the No's question (with or without its writer) and that hadn't
    // merged when they said No. Any other ticket's merge leaves G18
    const no = lastMet && !sameAnswer(lastMet.answer, GOAL_MET_CHOICES[0].label) ? lastMet : null;
    const stem = no ? no.id.split('-').slice(0, 3).join('-') : null;
    const fixes = no && measureOf(g).source === 'owner' ? [...tickets().values()].filter((t) => isActive(t) && JSON.stringify([t.title, t.notes, t.done_when]).includes(stem) && !(landedSha(t.id) && freedAt(t.id) <= Date.parse(no.answered_at))) : [];
    if (fixFrom && !fixes.length && ![...tickets().values()].some((t) => goalFeatures(id).includes(t.feature) && t.created_at > fixFrom)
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
    const ts = [...tickets().values()].filter((t) => isActive(t) && (feats.includes(t.feature) || fixes.includes(t))).sort((a, b) => a.created_at.localeCompare(b.created_at));
    const allMerged = ts.length > 0 && ts.every((t) => landedSha(t.id));
    // the last merge or close: evidence older than your last answer or reading still ends in a new question
    const lastMerge = allMerged ? isoOf(Math.max(...ts.map((t) => freedAt(t.id) ?? 0))) : null;
    const m = measureOf(g);
    // a goal-met question withdrawn (or defaulted) since the merge asked nothing: it is asked again.
    // An answered one counts by when it was answered: one asked while the last ticket was in flight
    // and answered after it merged judged the merged work (a No there is G18's, not a re-ask).
    // After a No the move names it, and the command cites it and says what merged.
    const plain = (t) => `${String(t.title ?? '').replace(/["$`\\]/g, '')} (${t.id})`;
    const [fixed, said] = fixFrom ? ['the hand check that failed', 'you said a hand check failed,'] : ['your No', 'your No'];
    const again = no ? { words: `Ask you again whether it is met: the fix for ${fixed} has merged`, ref: qRef(no), command: `${ask} --context "Asked again after ${said} on ${no.id}. Merged since: ${fixes.map(plain).join('; ')}."` } : {};
    if (allMerged && m.source === 'owner' && (!no || fixes.length) && !qs.some((q) => q.class === 'goal-met' && q.goal === id && ['open', 'answered'].includes(q.status) && (q.status === 'answered' ? q.answered_at : q.asked_at) > lastMerge)) return at({ move: 'ask-goal-met', words: 'Ask you whether it is met', holder: 'supervisor', since: lastMerge, command: ask, covered_by: [{ kind: 'goal-work-merged', subject: id }], ...again }); // G13
    if (needsFeatures(g)) return at({ move: 'plan-next-features', words: 'Plan the next features', holder: 'supervisor', quiet: mode === 'drain' || fleetDrain ? 'drain' : queued() ? 'queue' : null, since: milestoneSince(g), command: `planner <feature> --goal ${id}`, covered_by: PLANNING_COVER }); // G14
    const bare = feats.find((f) => !ts.some((t) => t.feature === f));
    if (bare) return at({ move: 'plan-tickets', words: `Plan the tickets for ${features().get(bare).title ?? bare}`, holder: 'supervisor', since: features().get(bare).created_at, command: `planner ${bare} --goal ${id}` }); // G15
    const lead = leadTicketMove(ts.filter((t) => !landedSha(t.id)), ticketMove);
    if (lead) return copiedMove(`goal:${id}`, title, lead); // G16
    // with no open ticket, the oldest open chore started --for it (its move has no chore of the goal's)
    const forIt = choreMoves().filter((c) => c.chore.for.some((r) => r === `goal:${id}` || r === id)).sort((a, b) => a.since.localeCompare(b.since) || a.subject.localeCompare(b.subject))[0];
    if (forIt) return copiedMove(`goal:${id}`, title, forIt); // G16, a chore (copiedMove drops its chore)
    const read = ['repo', 'prod'].includes(m.source);
    const readings = goalReadings(id);
    const last = readings.at(-1) ?? null;
    if (read && !readings.some((x) => x.created_at > lastMerge)) return at({ move: 'take-reading', words: 'Take a reading', holder: 'supervisor', since: lastMerge, command: `goal reading ${id} --run` }); // G17
    const change = open.find((q) => q.class === 'goal-change' && isObj(q.change) && ('measure' in q.change || 'milestones' in q.change));
    if (change) return at(askedMove(change)); // G17b
    if (no) {
      const note = String(no.answer).includes(' — ') ? String(no.answer).split(' — ').slice(1).join(' — ').trim() : '';
      // an owner-read goal's fix must name the No, or G13 can't see it: the command shows how
      const tie = m.source === 'owner' ? { command: `ticket add <id> --json '{…, "notes": "The fix for ${no.id}"}'` } : {};
      if (m.source === 'owner' ? !fixes.length : !ts.some((t) => t.created_at > no.answered_at)) return at({ move: 're-plan-after-no', words: `Re-plan: you said it isn't met yet${note ? ` (${note})` : ''}`, holder: 'supervisor', since: no.answered_at, ...tie }); // G18
      if (read && lastMerge > no.answered_at && last && no.met?.basis === goalMetBasis(g) && no.met?.reading?.value === last.measure.value) return at({ move: 're-plan-or-change-measure', words: "Work merged since your No and the measure hasn't moved: re-plan, or propose a change to the measure", holder: 'supervisor', since: lastMerge, command: `ask --class goal-change --goal ${id} --change '{"measure": …}' --question "…" --recommendation "…"` }); // G18b
    }
    if (last && (currentMilestone(g) || !reached(g, m.target, last.measure.value))) return at({ move: 're-plan-measure-short', words: "Re-plan: the work merged but the measure didn't move enough", holder: 'supervisor', since: last.created_at }); // G19
    return at({ move: 'no-next-move', words: 'No next move', holder: 'nobody', since: lastChange }); // G20
  }
  if (only) { const g = goals.find((x) => x.id === only); return g ? moveOf(g) : null; }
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
// The merge line of each code repo: the tickets its supervisor can merge, each waiting its turn
// (owner, 2026-12-03: stalled means stuck or broken only). In line: the finals approve its head
// (finalsHold), its phase is awaiting-word or final-review, and it has no other open ask, owner
// question, hold or parked goal, nor a ruling since its last approval or merge-request (none is needed).
// One fixed since its finals joins as linePlace says.
// By id: { repo, n, of, landed, clock, stopped, lead }: its place, by its first approval or request
// since the last CHANGES or ruling; the repo's last ticket landing; clock, the later of that and the
// oldest's start. Two or more in line are stopped MERGE_LINE_STOPPED_MS after the clock; lead, the
// oldest not confirming (one confirming is its worker's, not the supervisor's to move), speaks for it.
// Past next_move_stall_hours from its first approval ever a ticket leaves, however fast the line moves.
// A ticket's merge line (mergeLines' entry) in status's flag. Its confirm asked for: CONFIRMING, a valid
// wait in a stopped line too. Alone,
// or a fixed one at its turn: owed to the supervisor, said once its worker is silent past stale.
// Otherwise its place, STALLED once the line stops. While its repo's merges are held on purpose
// (mergeHoldOf, in force) it reads HELD with the hold's reason and end instead, alone in line too;
// a hold that has ended changes nothing but the words: STALLED as before, naming the ended hold.
export function mergeLineStatus(q, silent) {
  const merge = q.fixed ? 'CONFIRM AND MERGE' : 'MERGE';
  const hold = q.hold && !q.hold.ended ? q.hold : null;
  const stalled = q.stopped ? `, STALLED${q.hold?.ended ? ` (${mergeHoldWords(q.hold)})` : ''}` : '';
  if (q.confirming) return ` CONFIRMING ITS FIXES: ${q.n} of ${q.of}`;
  const place = `${q.n} of ${q.of}, ${q.landed ? `last landing ${moveAgeWords(isoOf(q.landed))} ago` : 'none landed yet'}`;
  if (hold) return ` WAITING TO ${merge}: ${place}, ${mergeHoldWords(hold)}`;
  if (q.of === 1 || (q.fixed && q.n === 1 && !q.stopped)) return silent ? ` WAITING ON SUPERVISOR TO ${merge}` : '';
  return ` WAITING TO ${merge}: ${place}${stalled}`;
}
// A repo's merge hold (merge hold <repo>): the supervisor holding its merges on purpose, such as a
// freeze of main for a scheduled run. Its newest merge-hold act, by repo (home's names none): its
// merge_hold, or null once released. A hold lasts until its until, at most MERGE_HOLD_CAP_MS after it
// was set; past that it has ended, and its line reads as it would with no hold, so a forgotten hold
// never hides a stuck line. { repo, reason, until (the capped end), at, held_since, id, ended } or null.
// A hold's end: its until, never past MERGE_HOLD_CAP_MS after its act, whatever the line says.
export const mergeHoldEnd = (a) => Math.min(Date.parse(a.merge_hold.until), Date.parse(a.created_at) + MERGE_HOLD_CAP_MS);
// By repo: its newest merge-hold act, and run, when the unbroken run of holds it belongs to began, so
// renewals can't hide how long the repo has been held. A hold carries the run on when set while the
// one before it holds, or within MERGE_LINE_STOPPED_MS of its stop (its release, or its end) with no
// ticket merge landed in the repo since: a release and a new hold, or an end and a new hold, is no
// break; only a real gap, or a landing, starts a new run.
export const mergeHoldActs = () => memo('merge-holds', () => {
  const m = new Map(), force = new Map();
  const landings = logObjects('act').filter((x) => x.class === 'merge-word' && x.created_by === 'supervisor' && String(x.what ?? '').startsWith('merged ticket/'));
  // the run counts every act, corrected ones too (a corrected hold still held the repo while it stood,
  // so correcting an old one never resets it); what is in force is the newest uncorrected act (force):
  // a corrected release brings the hold before it back, a corrected renewal leaves the one before it
  for (const a of logObjects('act').filter((x) => x.class === 'merge-hold' && x.created_by === 'supervisor').sort(byTime)) {
    const name = a.repo ?? 'home', prev = m.get(name), t = Date.parse(a.created_at);
    // when the previous state stopped holding: a hold's end, a release's own stop
    const stop = !prev ? null : prev.act.merge_hold ? mergeHoldEnd(prev.act) : prev.stop;
    if (!a.merge_hold) m.set(name, { act: a, run: prev?.run ?? null, stop: stop === null ? t : Math.min(stop, t) });
    else {
      const landed = stop !== null && landings.some((l) => (l.repo ?? 'home') === name && Date.parse(l.created_at) > stop && Date.parse(l.created_at) <= t);
      const carried = prev?.run && stop !== null && (t <= stop || (t - stop <= MERGE_LINE_STOPPED_MS && !landed));
      m.set(name, { act: a, run: carried ? prev.run : a.created_at, stop: null });
    }
    if (!correctionOf(a)) force.set(name, m.get(name));
  }
  return force;
});
export function mergeHoldOf(name, now = Date.now()) {
  const e = mergeHoldActs().get(name);
  const a = e?.act;
  if (!a?.merge_hold) return null;
  const end = mergeHoldEnd(a);
  return { repo: name, reason: a.merge_hold.reason, until: new Date(end).toISOString(), at: a.created_at, held_since: e.run, id: a.id, ended: now > end };
}
// Every repo's hold, in force or ended and not released, for status and metrics.
export const mergeHoldsNow = () => [...mergeHoldActs().keys()].map((n) => mergeHoldOf(n)).filter(Boolean);
export const mergeHoldWords = (h) => (h.ended ? `its merge hold ended at ${h.until.slice(0, 16)}Z (${h.reason}): merge release ${h.repo}` : `HELD: ${h.reason} (until ${h.until.slice(0, 16)}Z${h.held_since < h.at ? `; held since ${h.held_since.slice(0, 16)}Z, ${moveAgeWords(h.held_since)} in all` : ''})`);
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
      if (openQs.some((q) => questionWaitsOn(q, id)) || openAsks().some((m) => m.kind !== 'merge-request' && [m.created_by, m.ticket].includes(id))) continue;
      const ok = finalsHold(t);
      // aged out past next_move_stall_hours, unless its repo's merges are held on purpose (merge hold):
      // then it waits for the hold, however long ago its finals approved it
      const inForce = mergeHoldOf(repoOfTicketLink(t), now);
      if (!ok || (now - ok.first > moveSetting('next_move_stall_hours') * 3600000 && !(inForce && !inForce.ended))) continue;
      const { at, confirming } = linePlace(id, ok, told);
      // confirming: the confirm's ruling is a sign of life for stale_after_minutes. Past that, a worker
      // silent past it too is stuck and out of line, whatever it logged since and in either phase (no
      // new final approves it yet), by stale-worker's rule otherwise (a stopped launch, suspended with a
      // line held, background work: not stuck); out of line, its merge-request is unanswered again
      const s = loadSettings(), w = workerState(id), stale = s.stale_after_minutes ?? SETTINGS_DEFAULTS.stale_after_minutes;
      if (confirming && now - confirming > stale * 60000 && w && w.minutes_silent > stale && !stoppedLaunch(id) && !(sessionSuspended(id) && heldPending(suspendedHeldKey(id))) && !backgroundWork(id, w.minutes_silent, s)) continue;
      const name = repoOfTicketLink(t);
      if (Number.isFinite(at)) lines.set(name, [...(lines.get(name) ?? []), { id, at, fixed: ok.fixed !== undefined, confirming }]);
    }
    const res = new Map();
    for (const [name, ms] of lines) {
      ms.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
      const landed = Math.max(0, ...[...tickets().values()].filter((t) => repoOfTicketLink(t) === name).map((t) => mainCommitOf(repo(name), mergeShaFor(t.id))?.at ?? 0));
      const clock = Math.max(landed, ms[0].at);
      const hold = mergeHoldOf(name, now);
      ms.forEach((m, i) => res.set(m.id, { repo: name === 'home' ? loadSettings().project ?? 'home' : name, n: i + 1, of: ms.length, landed, clock, stopped: ms.length > 1 && now - clock > MERGE_LINE_STOPPED_MS, lead: (ms.find((x) => !x.confirming) ?? ms[0]).id, fixed: m.fixed, confirming: m.confirming, hold }));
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
    const done = new Map();
    const visiting = new Set();
    // the tickets whose rows are being worked out, in order (a walk's path), and the moves a wait loop
    // found on it gave its tickets (T2l and the copies of it), which win over the rows they were in
    const path = [];
    const loopMoves = new Map();
    // every step a ticket's row walks, as an edge in the order it takes them (a hold's ticket or goal
    // cause; a goal to its features' tickets; a stopped merge line's lead; a waiting ticket's open
    // dependencies), and the loop moves the second walk takes as they are (loopsOver)
    const edges = new Map();
    const edge = (from, to) => { const e = edges.get(from) ?? []; if (!e.includes(to)) e.push(to); edges.set(from, e); };
    let fixed = new Map();
    const moveOf = (t) => {
      if (fixed.has(t.id)) return fixed.get(t.id);
      if (!done.has(t.id)) { visiting.add(t.id); path.push(t.id); const row = ticketRow(t); path.pop(); visiting.delete(t.id); done.set(t.id, loopMoves.get(t.id) ?? row); }
      return done.get(t.id);
    };
    const holdAt = (t) => (t.updates ?? []).filter((u) => typeof u.held === 'string' && u.held.trim()).at(-1)?.at ?? t.created_at;
    const waitOf = (t) => (isHeld(t) ? waitRows(t.held_for, t.held_until, holdAt(t))?.wait ?? null : null);
    // A wait loop: the walk came back to from, on its path (goal: the goal whose open ticket it is, when a
    // goal cause closed it). Of its held tickets, the one whose hold line is latest (ties: the smaller
    // id) is T2l for the segment this walk met, the loop's other tickets showing its move via it; loopsOver
    // (below) replaces it with one choice over the loop's whole strongly connected set whenever that set
    // holds a held ticket. Returns the move of the ticket the walk is at, or null when no ticket in it is
    // held.
    const latestHold = (a, b) => holdAt(ts.get(b)).localeCompare(holdAt(ts.get(a))) || a.localeCompare(b);
    const closeLoop = (from, goal = null) => {
      const seg = path.slice(path.indexOf(from));
      const chosen = seg.filter((x) => isHeld(ts.get(x))).sort(latestHold)[0];
      if (!chosen) return null;
      const ring = [...seg, ...(goal ? [goal] : [])];
      const i = ring.indexOf(chosen);
      const c = ts.get(chosen);
      const lead = newMove(`ticket:${chosen}`, c.title ?? chosen, { move: 'break-wait-loop', words: `Break the wait loop: ${[...ring.slice(i), ...ring.slice(0, i), chosen].join(' → ')}`, holder: 'supervisor', since: holdAt(c), command: `ticket release ${chosen}` }); // T2l
      for (const x of seg) {
        const m = x === chosen ? lead : copiedMove(`ticket:${x}`, ts.get(x).title ?? x, lead);
        const w = waitOf(ts.get(x));
        if (w) m.wait = w;
        loopMoves.set(x, m);
      }
      return loopMoves.get(path.at(-1));
    };
    // Loops that share tickets are one: over each strongly connected set of the edges walked that holds
    // a held ticket, the one whose hold line is latest (ties: the smaller id) is T2l, on the shortest loop
    // from it back to it (each node's edges in the order its row walked them), and the set's other
    // tickets show its move via it, the same whichever order the log added them. A map of ticket id to
    // its move; empty when no such set.
    const loopsOver = () => {
      const into = new Map();
      for (const [x, ys] of edges) for (const y of ys) into.set(y, [...(into.get(y) ?? []), x]);
      const reach = (from, next) => { const seen = new Set([from]); const todo = [from]; while (todo.length) for (const y of next(todo.pop()) ?? []) if (!seen.has(y)) { seen.add(y); todo.push(y); } return seen; };
      const out = new Map();
      for (const x of [...edges.keys()].filter((n) => ts.get(n) && isHeld(ts.get(n))).sort()) {
        if (out.has(x)) continue;
        const ahead = reach(x, (n) => edges.get(n));
        const set = new Set([...reach(x, (n) => into.get(n))].filter((n) => ahead.has(n)));
        if (set.size === 1 && !edges.get(x).includes(x)) continue;
        const chosen = [...set].filter((n) => ts.get(n) && isHeld(ts.get(n))).sort(latestHold)[0];
        // breadth first from chosen, inside the set, until an edge comes back to it
        const prev = new Map([[chosen, null]]);
        const todo = [chosen];
        let last = null;
        for (let i = 0; i < todo.length && last === null; i++) {
          for (const y of edges.get(todo[i]) ?? []) {
            if (y === chosen) { last = todo[i]; break; }
            if (set.has(y) && !prev.has(y)) { prev.set(y, todo[i]); todo.push(y); }
          }
        }
        const ring = [];
        for (let n = last; n !== null; n = prev.get(n)) ring.unshift(n);
        const c = ts.get(chosen);
        const lead = newMove(`ticket:${chosen}`, c.title ?? chosen, { move: 'break-wait-loop', words: `Break the wait loop: ${[...ring, chosen].join(' → ')}`, holder: 'supervisor', since: holdAt(c), command: `ticket release ${chosen}` }); // T2l
        for (const n of [...set].sort()) {
          if (!ts.get(n)) continue;
          const m = n === chosen ? lead : copiedMove(`ticket:${n}`, ts.get(n).title ?? n, lead);
          const w = waitOf(ts.get(n));
          if (w) m.wait = w;
          out.set(n, m);
        }
      }
      return out;
    };
    // T2w: the move of what a hold's first open cause with a holder waits on, via it (a ticket's, a
    // chore's, a goal's), or a loop's (T2l) when the walk comes back to a ticket on its path; null when
    // that subject has no move
    const follow = (t, c) => {
      // a quiet move is copied as it is; any other is the held ticket's wait: waiting while what it waits
      // on is healthy, stalled when that is stuck (rootStuck, as a place in line is; the owner's 12-03 rule)
      const flagged = (m) => (m.quiet ? m : { ...m, ...(rootStuck(m) ? { flag: 'stalled', rung: 2 } : { flag: 'waiting', rung: 0 }) });
      const copy = (src) => loopMoves.get(t.id) ?? (src ? flagged(copiedMove(`ticket:${t.id}`, t.title ?? t.id, src)) : null);
      if (c.form === 'ticket') {
        const dep = ts.get(c.id);
        if (!dep) return null;
        edge(t.id, c.id);
        if (visiting.has(c.id)) return closeLoop(c.id);
        return copy(moveOf(dep));
      }
      if (c.form === 'chore') {
        const src = choreMoves().find((m) => m.subject === c.holder_subject);
        if (!src) return null;
        const { chore, ...rest } = src;
        return copy(rest);
      }
      if (c.form === 'goal') {
        if (logGet(c.id)?.type !== 'goal') return null;
        // the goal's own work is on the path (G16 would copy a held ticket's move): a loop
        const feats = goalFeatures(c.id);
        edge(t.id, `goal:${c.id}`);
        for (const x of [...ts.values()].filter((x) => feats.includes(x.feature)).map((x) => x.id).sort()) edge(`goal:${c.id}`, x);
        const back = path.find((x) => feats.includes(ts.get(x)?.feature));
        if (back) return closeLoop(back, `goal:${c.id}`);
        return copy(goalMovesNow({ only: c.id, ticketMove: (x) => (visiting.has(x.id) ? null : moveOf(x)) }));
      }
      return null;
    };
    // the open graph: each active, unmerged ticket's unmerged dependencies that are themselves open
    // (a missing or closed one is T9b's), and its cycles (depCycles)
    const openDeps = (t) => (t.depends_on ?? []).filter((d) => !landedSha(d));
    const cyc = openCycles(ts);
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
      // a hold that names its causes (waitRows): a failed cause (T2f) comes before T3, so an open
      // question never hides it; its date gone by (T2u) and the rest after it
      const held = isHeld(t);
      const heldAt = held ? holdAt(t) : null;
      const hw = held ? waitRows(t.held_for, t.held_until, heldAt) : null;
      const own = (m) => { if (hw && m) m.wait = hw.wait; return m; };
      if (hw?.row === 'failed') return own(at({ move: 'wait-failed', words: `Its wait failed (${hw.words}): re-plan or release it`, holder: 'supervisor', since: hw.since, command: `ticket release ${id}`, owedNow: true })); // T2f
      // T3, and an open question the hold waits on (held_for)
      const q = openQs.find((x) => questionWaitsOn(x, id) || (!x.detail && hw?.wait.causes.some((c) => c.ref === x.id && c.state === 'open')));
      if (q) return own(at({ ...askedMove(q), covered_by: [{ kind: 'blocked-on-owner', subject: id }, { kind: 'owner-question-waiting', subject: q.id }] })); // T3
      if (hw?.row === 'date') return own(at({ move: 'review-hold', words: `Its hold date passed on ${hw.until}: release it or hold it again`, holder: 'supervisor', since: hw.since, command: `ticket release ${id}`, owedNow: true })); // T2u
      if (hw?.row === 'resolved') return own(at({ move: 'release', words: `Release it: what it waited on is done (${hw.words})`, holder: 'supervisor', since: hw.since, command: `ticket release ${id}`, owedNow: true })); // T2r
      if (hw) {
        // held with words that say its work is done elsewhere: a hold never ends in a merge, so the
        // move is the close (held-done-elsewhere's), never a release that starts the work again
        if (DONE_ELSEWHERE_WORDS.test(t.held)) return own(at({ move: 'held', words: `Held as done elsewhere: ${t.held.trim()}. Close it with its evidence (its dependents then go on), or release it if part is still to build`, holder: 'supervisor', since: heldAt, command: `ticket done-elsewhere ${id} --commit <sha> | --pr <n> --reason "…"`, covered_by: [{ kind: 'held-done-elsewhere', subject: id }], waiting: true }));
        const via = hw.follow ? follow(t, hw.follow) : null;
        if (via) return own(via); // T2l, T2w
        return own(at({ move: 'held', words: `Held: ${t.held.trim()}. Release it, or ask`, holder: 'supervisor', since: heldAt, command: `ticket release ${id} --reason "…"`, waiting: true })); // T2q, a valid wait: waiting, never stalled
      }
      // a hold from before its causes were named (T2b): it ends only by its date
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
        const confirm = line.fixed ? '; its fixes since its finals approved it need a confirm first' : '';
        // its turn (alone, or first in a moving line): a fixed one's confirm is a new final pass by its worker
        const pass = t.risk === 'high' ? 'a new final pass on both tracks' : 'a new final pass';
        const turn = line.fixed ? { words: `Confirm its fixes since its final reviews approved it: have its worker cold-confirm them in ${pass}, then merge it${fix}`, command: `send ${id} "Cold-confirm your fixes since your finals in ${pass}, then send a merge-request" --kind ruling` } : { words: `Merge it: its final reviews approve it${fix}` };
        // the confirm asked for (a ruling since the answer): its worker's to run, a valid wait, in a stopped
        // line too (the line's lead is then the first not confirming, mergeLines)
        if (line.confirming) return at({ ...o, holder: 'worker', since: line.confirming, command: null, words: `Confirming its fixes since its final reviews approved it: its worker runs ${pass} (${line.n} of ${line.of} in ${line.repo})${fix}`, waiting: true }); // T4b, confirming
        // its repo's merges held on purpose (merge hold): a valid wait until the hold ends, never stalled
        const hold = line.hold && !line.hold.ended ? line.hold : null;
        if (hold) return at({ ...o, move: 'merge-held', since: hold.at, until: hold.until, command: null, words: `Held from merging in ${line.repo}: ${hold.reason}, until ${hold.until.slice(0, 16)}Z (${line.n} of ${line.of} approved)${confirm}${fix}`, waiting: true }); // T4b, held
        const ended = line.hold?.ended ? `; ${mergeHoldWords(line.hold)}` : '';
        if (line.of === 1 || (line.fixed && line.n === 1 && !line.stopped)) return at({ ...o, move: 'merge-it', ...turn }); // T4b, alone in line or its turn
        // a fixed one isn't merged as it stands: behind others, nothing to run yet; leading a stopped line, its confirm
        const cmd = !line.fixed ? o.command : line.stopped ? turn.command : null;
        if (!line.stopped) return at({ ...o, command: cmd, words: `Waiting to merge: ${line.n} of ${line.of} approved in ${line.repo}${confirm}${fix}`, waiting: true }); // T4b, a valid wait
        if (line.lead !== id) edge(id, line.lead);
        const lead = line.lead === id ? null : moveOf(ts.get(line.lead));
        if (lead) return copiedMove(`ticket:${id}`, title, lead, confirm && !lead.words.includes(confirm) ? { words: `${lead.words}${confirm}` } : {});
        return at({ ...o, command: cmd, words: `${line.of} approved tickets wait to merge in ${line.repo} and none has landed for ${Math.floor((Date.now() - line.clock) / 3600000)} h${confirm}${fix}${ended}`, stalledNow: true }); // T4b, stopped: said once, on the oldest
      }
      // fixed since its finals (finalsHold), its request unanswered: an info answer to it puts it in line (§5)
      const answer = msg && finalsHold(t)?.fixed !== undefined ? 'info' : 'ruling';
      if (phase === 'awaiting-word') return at({ move: 'give-word', words: `Give the word, or merge${resumeFirst}`, holder: 'supervisor', since: run, command: `send ${id} "…" --kind ${answer}${msg ? ` --re ${msg.id}` : ''}`, covered_by: [{ kind: 'waiting-on-supervisor', subject: id }] }); // T5
      const depOpen = (t.depends_on ?? []).find((d) => !landedSha(d));
      if (msg || (phase === 'blocked' && !depOpen)) return at({ move: 'answer-message', words: `Answer its message${resumeFirst}`, holder: 'supervisor', ref: msg ? { kind: 'm', id: msg.id } : null, since: msg ? msg.created_at : run, command: `send ${id} "…" --kind ruling${msg ? ` --re ${msg.id}` : ''}`, covered_by: [{ kind: 'blocked', subject: id }, { kind: 'blocked-without-question', subject: id }, ...(msg ? [{ kind: 'unanswered-message', subject: msg.id }] : [])] }); // T6
      // parked under a running goal: owed a resume, a dependency open or not (plan-ahead specs and
      // plans beside it), so a stuck root, never a place in line
      if (phase === 'parked' && ['run', 'drain'].includes(mode) && !fleetDrain) return at({ move: 'resume', words: 'Resume it', holder: 'supervisor', since: run, command: `worker ${id} --resume`, covered_by: [{ kind: 'parked-under-run', subject: id }] }); // T7
      // an Upkeep chore ticket runs a recurring job: recurring-stuck on that job covers its move too
      const job = t.feature === CHORES ? recurringChores.refJob(id) : null;
      const stuck = job ? [{ kind: 'recurring-stuck', subject: `recurring:${job}` }] : [];
      const notStarted = !phase || (phase === 'starting' && stoppedLaunch(id));
      // ended since its last launch (sessionEndedAt, kit-1081) and no window of it here: it stays down
      // until started again, so nothing is owed or late, and what waits on it isn't stuck
      const launched = phase in PHASE_WORDS && !notStarted && !tmuxWindowNames()?.has(id) ? lastLaunches().get(id) : null;
      const endedAt = launched ? sessionEndedAt(id) : -Infinity;
      if (launched && endedAt >= launched.at) return at({ move: 'ended', words: 'Ended: its worker was stopped; start it again when it is wanted', holder: 'supervisor', quiet: 'hold', since: endedAt }); // T8e
      // suspended in a working phase and owed nothing now (its owner question answered): a line resumes it
      if (phase in PHASE_WORDS && !notStarted && asleep && !heldPending(suspendedHeldKey(id))) return at({ move: 'send-next-step', words: 'Send it its next step (suspended: the line you send resumes it)', holder: 'supervisor', since: w.last_seen, command: `send ${id} "…"` }); // T8b, suspended
      if (phase in PHASE_WORDS && !notStarted && down && !asleep) return at({ move: 'resume-worker', words: `Resume the worker (${down})`, holder: 'supervisor', since: w.last_seen, command: `worker ${id} --resume` }); // T8b, uncovered: move-owed and move-stalled reach it
      // silent past stale_after_minutes (stale-worker's rule): a root that is stuck, not one in line
      // (background work of its own, up to background_work_max_hours, is working: backgroundWork)
      if (phase in PHASE_WORDS && !notStarted && w.minutes_silent > (s.stale_after_minutes ?? SETTINGS_DEFAULTS.stale_after_minutes) && !(sessionSuspended(id) && heldPending(suspendedHeldKey(id))) && !backgroundWork(id, w.minutes_silent, s)) stale.add(id);
      if (phase in PHASE_WORDS && !notStarted) return at({ move: phase === 'final-review' ? 'final-review' : phase, words: PHASE_WORDS[phase], holder: 'worker', since: run, covered_by: [...['stale-worker', 'agent-exited', 'blocked-prompt', 'other-account'].map((kind) => ({ kind, subject: id })), ...stuck] }); // T8
      if ((notStarted || phase === 'blocked') && depOpen) {
        const since = isoOf(readySince(t));
        const open = openDeps(t);
        const bad = brokenDeps(t, ts);
        if (bad.length) return at({ move: 'fix-dependency', words: `Fix its dependency: ${bad.map((d) => (ts.get(d) ? `${d} was closed unmerged (superseded by ${ts.get(d).superseded_by})` : `${d} doesn't exist`)).join('; ')}`, holder: 'supervisor', ref: { kind: 'ticket', id: bad[0] }, since, command: `ticket set ${id} --json '{"depends_on": […]}'`, stalledNow: true }); // T9b
        // the line: every open dependency down to its roots, the tickets that don't wait on one (a
        // dependency in a cycle stands for its cycle's least id, whose move names the cycle)
        // a dependency already on the walk's path: a wait loop through a hold (T2l), not a place in line
        const ends = open.map((d0) => (cyc.get(d0) && cyc.get(d0).key !== id ? cyc.get(d0).key : d0));
        for (const d of ends) edge(id, d);
        const back = ends.find((d) => visiting.has(d));
        const looped = back ? closeLoop(back) : null;
        if (looped) return looped;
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
        const inComponent = Math.max(0, ...componentsOf(t).map((c) => activeIds.filter((x) => componentsOf(ts.get(x)).includes(c)).length));
        if (activeIds.length + threadSessionSlots() >= cap || inComponent >= capOf(s.max_active_per_component) || (memFull ??= !!memoryFull(s))) return at({ move: 'waits-for-slot', words: 'Waits for a worker slot', holder: 'supervisor', quiet: 'queue', since }); // T12
        return at({ move: 'start-worker', words: 'Start a worker', holder: 'supervisor', since: Math.max(since, slotFreed()), command: `worker ${id}`, covered_by: [{ kind: 'idle-capacity', subject: '*' }, ...stuck] }); // T13
      }
      return at({ move: 'no-next-move', words: 'No next move', holder: 'nobody', since: ticketSince(t) }); // T14
    }
    for (const t of ts.values()) moveOf(t);
    fixed = loopsOver();
    if (fixed.size) {
      for (const x of [done, loopMoves, chains]) x.clear();
      stale.clear();
      for (const t of ts.values()) moveOf(t);
      for (const [id, m] of fixed) done.set(id, m);
    }
    return new Map([...done].filter(([, m]) => m));
  });
}
// A ready goal's lead ticket's move (G16), from its open tickets (oldest first): one the supervisor
// holds (it owes something), else one the owner holds, else the furthest along in flight (T8), else
// the first ready (T12, T13) in ready's order, else the first not yet ready. Quiet moves hold
// nothing up, so they lead only when nothing else is there; ties go to the oldest move.
export const PHASE_RANK = ['starting', 'spec', 'plan', 'contract', 'build', 'verify', 'final-review'];
export function leadTicketMove(open, read = null) {
  const all = read ? null : ticketMoves();
  const ms = open.map((t) => (read ? read(t) : all.get(t.id))).filter(Boolean);
  const oldest = (xs) => xs.sort((a, b) => a.since.localeCompare(b.since))[0];
  // a valid wait (waiting) holds nothing up, as a quiet move doesn't; a stalled line leads after the
  // moves the owner or supervisor hold
  const loud = ms.filter((m) => !m.quiet && m.flag !== 'waiting');
  const idOf = (m) => m.subject.slice('ticket:'.length);
  return oldest(loud.filter((m) => m.holder === 'supervisor'))
    ?? oldest(loud.filter((m) => m.holder === 'owner'))
    ?? oldest(loud.filter((m) => m.via && m.flag === 'stalled'))
    ?? loud.filter((m) => !m.via && m.holder === 'worker').sort((a, b) => PHASE_RANK.indexOf(b.move) - PHASE_RANK.indexOf(a.move) || a.since.localeCompare(b.since))[0]
    ?? ((prio) => ms.filter((m) => ['start-worker', 'waits-for-slot'].includes(m.move)).map((m) => ({ m, id: idOf(m), kind: tickets().get(idOf(m))?.kind, severity: 0, priority: prio.get(idOf(m))?.priority })).sort(readyOrderBy(tickets()))[0]?.m)(effectivePriorities(tickets()))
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
  if (!p.window) {
    // ended since its last launch (sessionEndedAt, kit-1081): down on purpose, not gone
    const launched = lastLaunches().get(`plan-${p.feature}`);
    if (launched && sessionEndedAt(`plan-${p.feature}`) >= launched.at) return null;
    return { kind: 'planner-gone', why: 'its window is gone', sessionUp: /^no tmux window/.test(p.problem ?? '') };
  }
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
  // ended since its last launch (sessionEndedAt, kit-1081) and no window of it here: it stays
  // down until started again
  const launched = p.window ? null : lastLaunches().get(by);
  const endedAt = launched ? sessionEndedAt(by) : -Infinity;
  if (launched && endedAt >= launched.at) return at({ move: 'ended', words: 'Ended: its planner was stopped; start it again when it is wanted', holder: 'supervisor', quiet: 'hold', since: endedAt }); // P3e
  // A planner that isn't alive holds nothing: its window gone from a live session, its agent exited,
  // or silent past stale_after_minutes. The move is the supervisor's, uncovered, so move-owed and
  // move-stalled reach it; the finding that names it stays the detail. A stale one still has a live
  // agent in its window, which --resume refuses: it is woken with a message instead.
  const down = plannerDown(p);
  if (down?.kind === 'stale-planner') return at({ move: 'wake-planner', words: `Wake the planner (${down.why})`, holder: 'supervisor', since: seen, command: `send ${by} "…"` }); // P4b, idle at its prompt
  if (down?.sessionUp) return at({ move: 'resume-planner', words: `Resume the planner (${down.why})`, holder: 'supervisor', since: seen, command: `planner ${p.feature} --resume` }); // P4b
  return at({ move: 'planning', words: 'Planning', holder: 'planner', since: seen, covered_by: ['stale-planner', 'planner-gone', 'agent-exited', 'blocked-prompt', 'other-account'].map((kind) => ({ kind, subject: by })) }); // P4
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
