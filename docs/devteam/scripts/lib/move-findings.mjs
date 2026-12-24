/* imports start */
import path from 'node:path';
import { ackIndex } from './acks.mjs';
import { appendLog } from './log-sync.mjs';
import { covered } from './observe.mjs';
import { edgeWhy } from './holds.mjs';
import { explained } from './observe.mjs';
import { isObj } from './canvas-command.mjs';
import { loadSettings } from './settings.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { logWriter } from './log.mjs';
import { memo } from './graph.mjs';
import { moveFlag } from './next-moves.mjs';
import { moveSetting } from './next-moves.mjs';
import { nextMoves } from './next-moves.mjs';
import { nowIso } from './base.mjs';
import { out } from './base.mjs';
import { ownerRuling } from './acks.mjs';
import { questions } from './log-sync.mjs';
import { readJson } from './base.mjs';
import { readLog } from './log-sync.mjs';
import { readMovesCache } from './remediation.mjs';
import { rulingHolds } from './acks.mjs';
import { runPath } from './state.mjs';
import { setLogCache } from './log-sync.mjs';
import { sha256 } from './lens.mjs';
import { tickets } from './graph.mjs';
import { tryLock } from './log.mjs';
import { waitCause } from './orient.mjs';
import { waitsOf } from './holds.mjs';
import { warn } from './base.mjs';
import { writeJson } from './base.mjs';
import { writeJsonAtomic } from './probes.mjs';
/* imports end */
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
  // a move set aside by an ack as it was raised (newMove's setAside): its finding is raised, and
  // metrics lists it as acknowledged with that ack
  moves = moves.map((m) => (m.setAside ? { ...m, ...m.setAside } : m));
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
export const stuckMoveOf = (kind, subject, moves) => stuckMovesOf(kind, subject, moves)[0] ?? null;
// Every one it belongs to: a cover may speak for several moves (a repo's unowned-files for each of its
// tickets that can't start).
export function stuckMovesOf(kind, subject, moves) {
  // a move set aside by an ack as it was raised (newMove's setAside)
  return moves.map((m) => (m.setAside ? { ...m, ...m.setAside } : m)).filter((m) => m.flag === 'stalled' && m.rung === 2 && !m.quiet && !m.via
    && ((kind === 'move-stalled' && subject === `${m.subject} ${m.move}:${m.ref?.id ?? ''}`)
      || (m.covered_by ?? []).some((c) => c.subject !== '*' && c.kind === kind && c.subject === subject)));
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
    // a goal's own copy of a move set aside by an ack is a recorded wait, not a line (a line behind a
    // set-aside root, chain, still is one); copiedMove carries setAside to the copy
    if (!m.chain && m.setAside) continue;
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
// Stuck work (cause G): a move stalled (rung 2) for more than twice next_move_stall_hours has outlived
// every reminder the supervisor gets. The project's dashboard lists it (dashboard-data's stuck_work,
// the Overview's Stuck work section), read-only, where the owner looks at the project; the kit asks the
// owner nothing about it, keeps no Inbox card for it and sends no notice. The supervisor's own findings
// (move-stalled in metrics and status) still carry each move, so the supervisor and the box's operator
// act on it. An older kit asked it as one Inbox question (class stuck-work); a supervisor's metrics run
// (wait's, the tick's) or the dashboard's withdraws any still open (closeStuckQuestions).
// Left out of the list: copied and quiet moves, as in moveFindings, the owner's own moves (their Inbox
// already holds those questions), every valid wait (waiting: a hold, a place in line behind healthy
// roots), and a move the owner's own Yes set aside (stuckItems). Each item names whose move is next and
// what it really waits on (stuckRoot).
export const STUCK_CLASS = 'stuck-work';
// the goals behind an item named one by one; the rest are counted
export const STUCK_GOALS = 2;
// How long a move has been the same, in words: moveFindings' ageOf, which keeps its own copy so it
// can be loaded alone
export const moveAgeWords = (since, now = Date.now()) => { const t = Date.parse(since); if (Number.isNaN(t)) return 'since ?'; const min = Math.max(0, Math.floor((now - t) / 60000)); return min < 120 ? `${min} min` : min < 2880 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`; };
// Which move an item is on: its subject and the move, as its own finding's subject names it
// (moveFindings).
export const moveKeyOf = (m) => `${m.subject} ${m.move}:${m.ref?.id ?? ''}`;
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
// A ticket whose every wait is artificial (wait-class@1) waits on the supervisor's ruling or the kit's
// clear, not on the owner: its stalled move, when those waits explain it (fix-dependency, release), is
// a stuck item only once its oldest artificial wait is this many days past its since (stuckItems,
// kit-1692).
export const ARTIFICIAL_STUCK_DAYS = 3;
// The stuck items: moves stalled past twice next_move_stall_hours that are their own root (not
// copied, not quiet, not the owner's), each with its root in words (stuckRoot). Only the owner's own
// word leaves one out: their Inbox Yes (ask --acks, ownerRuling) to its move-stalled, given since the
// move began, while the finding reads as when asked (rulingHolds). The supervisor's acks never do, nor
// ack --owner: a supervisor's shell with its variables cleared can run that with no question asked.
// A move about a ticket that waits only artificially (waitsOf: at least one wait, every one
// artificial), when its waits explain it (fix-dependency: a missing or superseded edge; release: a
// resolved hold), is left out until its oldest artificial wait is ARTIFICIAL_STUCK_DAYS past its since
// (the move's own since when none has one); then its root says the supervisor hasn't ruled, by its
// title. Any other move (a worker's word, answer or resume, a phase move) is the ticket's real stuck
// work whatever it waits on, and is as before, as is a move about no ticket in the log, or about a
// ticket with a real wait or none. heldBack, a Set when given, gets the key (moveKeyOf) of each move
// left out for its artificial waits alone, so unattendedHigh can count it as listed.
export function stuckItems(moves, now = Date.now(), heldBack = null) {
  // a move set aside by the supervisor's ack still counts: as raised (newMove's setAside)
  moves = moves.map((m) => (m.setAside ? { ...m, ...m.setAside } : m));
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
  // the moves artificial waits explain: fix-dependency (a missing or superseded edge) and release (a
  // resolved hold); any other move of a ticket is its real stuck work, whatever the ticket waits on
  const explained = (m) => m.move === 'fix-dependency' || m.move === 'release';
  // when a move's ticket began to wait only artificially: its oldest artificial wait's since, or null
  // when the move is not one they explain, is about no ticket in the log, or the ticket has a real wait
  // or none (the waits' ctx made once a call, as waits makes it)
  let wctx;
  const artificialSince = (m) => {
    const t = explained(m) && m.subject.startsWith('ticket:') ? tickets().get(m.subject.slice('ticket:'.length)) : null;
    if (!t) return null;
    wctx ??= { ts: tickets(), why: edgeWhy(tickets()), qs: logObjects('question').filter((q) => (q.status ?? 'open') === 'open' && !q.detail) };
    const ws = waitsOf(t, wctx);
    if (!ws?.length || !ws.every((w) => w.class === 'artificial')) return null;
    return ws.map((w) => w.since).filter((s) => !Number.isNaN(Date.parse(s ?? ''))).sort()[0] ?? m.since;
  };
  const days = (since) => Math.floor((now - Date.parse(since)) / 86400000);
  const ruling = (m, since) => `${m.title} has waited ${days(since)} days on an order the supervisor hasn't ruled on`;
  return moves.filter((m) => m.flag === 'stalled' && !m.quiet && !m.via && m.holder !== 'owner' && now - Date.parse(m.since) > over && !ownerSetAside(m))
    .map((m) => [m, artificialSince(m)]).filter(([m, a]) => { const keep = !a || days(a) >= ARTIFICIAL_STUCK_DAYS; if (!keep) heldBack?.add(moveKeyOf(m)); return keep; })
    .sort(([a], [b]) => a.since.localeCompare(b.since) || a.subject.localeCompare(b.subject))
    .map(([m, a]) => ({ ...m, root: a ? [ruling(m, a), stuckRoot(m, { by, behind })].filter(Boolean).join('; ') : stuckRoot(m, { by, behind }) }));
}
// dashboard-data's stuck_work: each stuck item as the Overview lists it, by its title and its move's
// words (never an id in the words), whose move is next (holder, and whose in the owner's words), since
// when it has stayed the same and for how long, and what it waits on (root, '' for nothing further).
// Read-only: it writes nothing.
export const stuckWorkView = (moves, now = Date.now()) => stuckItems(moves, now).map((m) => ({
  subject: m.subject, title: m.title, words: m.words, holder: m.holder, whose: whoseMove(m.holder),
  since: m.since, waited: moveAgeWords(m.since, now), root: m.root,
}));
// Why an older kit's stuck-work question is closed, in its withdrawn line.
export const STUCK_CLOSED = 'the kit no longer asks the owner about stuck work: the project\'s dashboard lists it (Overview, Stuck work)';
// Withdraws every open stuck-work question an older kit asked: the kit's own withdraw (a set to
// withdrawn with its reason, by the supervisor's writer, as that kit withdrew its own), never an
// answer. Only a supervisor's metrics run (wait's, the tick's) or the dashboard's, never the
// operator's, which only reads. Never costs the run it follows: a throw, or a die inside it, is a
// warning, and metrics' or dashboard-data's output, already written, stands.
export function closeStuckQuestions() {
  if (process.env.DEVTEAM_ROLE === 'operator' || logWriter() !== 'supervisor') return;
  const open = () => questions().filter((q) => q.class === STUCK_CLASS && q.status === 'open');
  const exit = process.exit;
  process.exit = (code) => { throw new Error(`stopped with exit ${code}`); };
  try {
    if (!open().length) return;
    // a dashboard and a supervisor may both get here: one writes, from the log read afresh; a run that
    // finds the lock held leaves it to the next run
    tryLock(runPath('stuck-digest'), () => {
      setLogCache((null));
      for (const q of open()) appendLog({ type: 'question', op: 'set', id: q.id, status: 'withdrawn', reason: STUCK_CLOSED }, 'supervisor');
    });
  } catch (e) { warn(`an old stuck-work question was not closed: ${e?.message ?? e}`); } finally { process.exit = exit; }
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
// A finding the owner's line leaves out (stuck: true, unattendedLine): one whose every stuck move the
// dashboard's Stuck work list shows (stuckItems: past twice next_move_stall_hours, not the owner's),
// its move-stalled or a cover on its own subject (stuckMovesOf, such as a silent worker's stale-worker),
// since the list shows the work in its place. One stalled move the list doesn't show (under the 48 h, or
// the owner's own) keeps the finding on the line. Never a broken session's, and never one about a whole
// repo that can't start work (OWNER_ALWAYS_TOLD): it speaks for every ticket there, later ones too.
// listed: the moves the list shows, by moveKeyOf.
export const OWNER_ALWAYS_TOLD = new Set(['agent-exited', 'blocked-prompt', 'other-account', 'unowned-files', 'link-unreachable']);
export function hiddenFromOwner(x, moves, listed) {
  if (OWNER_ALWAYS_TOLD.has(x.kind)) return false;
  const ms = stuckMovesOf(x.kind, String(x.subject), moves);
  return ms.length > 0 && ms.every((m) => listed.has(moveKeyOf(m)));
}
// An item hiddenFromOwner carries stuck: true; metrics, hello's unattended and box-status keep it. A
// move stuckItems holds back for its artificial waits (kit-1692) counts as listed: the supervisor's
// alone until the list names it, so the owner's line keeps the timing it had (on it until the 48 h).
export function unattendedHigh(findings, now = Date.now(), { record = true, moves = [] } = {}) {
  let seen = {};
  try { const j = readJson(HIGH_SEEN()); if (isObj(j)) seen = j; } catch {}
  const next = {};
  for (const x of findings) if (x.severity === 'high') { const k = `${x.kind} ${x.subject}`; next[k] = Number.isFinite(seen[k]) ? seen[k] : now; }
  const after = 2 * (Number(loadSettings().tick_minutes) > 0 ? Number(loadSettings().tick_minutes) : 15) * 60000;
  const held = new Set();
  const listed = moves.length ? new Set([...stuckItems(moves, now, held).map(moveKeyOf), ...held]) : new Set();
  const items = findings.filter((x) => x.severity === 'high' && now - next[`${x.kind} ${x.subject}`] > after).map((x) => ({ kind: x.kind, subject: x.subject, detail: x.detail, since: new Date(next[`${x.kind} ${x.subject}`]).toISOString(), ...(listed.size && hiddenFromOwner(x, moves, listed) ? { stuck: true } : {}) }));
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
