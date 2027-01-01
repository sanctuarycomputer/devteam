/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BOX_THREAD_KEY } from './hub/operator.mjs';
import { FULL_SHA } from './base.mjs';
import { GATE_NAME } from './spend.mjs';
import { LINK_KINDS } from './links.mjs';
import { OPERATOR_PROOF_MS } from './hub/operator.mjs';
import { OPERATOR_WINDOW } from './hub/operator.mjs';
import { REPLY_FD } from './state.mjs';
import { REVIEW_PAGE_REQUEST } from './questions.mjs';
import { SELFCHECK_MIN_EVIDENCE } from './questions.mjs';
import { SELFCHECK_STAGES } from './questions.mjs';
import { SESSION_WRITER } from './log.mjs';
import { UNSAFE_TEXT_ALL } from './links.mjs';
import { appendLog } from './log-sync.mjs';
import { approvalOf } from './panes.mjs';
import { argv } from './state.mjs';
import { artifactsBlock } from './observe.mjs';
import { askableProblem } from './settings.mjs';
import { boundWriter } from './responder.mjs';
import { byTime } from './log-sync.mjs';
import { command } from './state.mjs';
import { committedComponents } from './repos.mjs';
import { commonDir } from './state.mjs';
import { commonOf } from './state.mjs';
import { componentsOf } from './graph.mjs';
import { covered } from './observe.mjs';
import { currentTicketId } from './log.mjs';
import { cwdGit } from './base.mjs';
import { cwdRepo } from './repos.mjs';
import { die } from './base.mjs';
import { drainedPreface } from './fleet.mjs';
import { dropPaste } from './hub/operator.mjs';
import { dropSessionScratch } from './fleet.mjs';
import { dropSpace } from './hub/operator.mjs';
import { eachLineBack } from './spend.mjs';
import { escapeRe } from './box-pins.mjs';
import { execFileSync } from 'node:child_process';
import { fetchPastHalfMade } from './pr-checks.mjs';
import { flagNum } from './state.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { flushHeld } from './panes.mjs';
import { gateEnv } from './check-ticket.mjs';
import { gatewayThreadKey } from './hub/operator.mjs';
import { gentleArgv } from './check-ticket.mjs';
import { gentleFields } from './check-ticket.mjs';
import { gentleFlags } from './check-ticket.mjs';
import { gentlePlan } from './check-ticket.mjs';
import { git } from './base.mjs';
import { gitOrDie } from './base.mjs';
import { graphField } from './spend.mjs';
import { graphGate } from './spend.mjs';
import { graphGateRun } from './spend.mjs';
import { graphScope } from './spend.mjs';
import { graphState } from './spend.mjs';
import { handledMessages } from './log-sync.mjs';
import { handoffBlock } from './fleet.mjs';
import { heldLock } from './panes.mjs';
import { heldPending } from './panes.mjs';
import { here } from './state.mjs';
import { holdForSuspended } from './accounts.mjs';
import { holdLine } from './panes.mjs';
import { homeRecordsRef } from './repos.mjs';
import { hostCheck } from './host.mjs';
import { hostClaimBody } from './host.mjs';
import { isObj } from './canvas-command.mjs';
import { isSessionNotice } from './responder.mjs';
import { json } from './base.mjs';
import { keepTests } from './spend.mjs';
import { knowledgeBlock } from './observe.mjs';
import { landedSha } from './graph.mjs';
import { lastLaunches } from './accounts.mjs';
import { lastPhaseOf } from './fleet.mjs';
import { linksBlock } from './observe.mjs';
import { loadSettings } from './settings.mjs';
import { locatorForPrompt } from './links.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { logWriter } from './log.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { markedPane } from './log.mjs';
import { mergedAtSha } from './fleet.mjs';
import { nowIso } from './base.mjs';
import { ourWindows } from './base.mjs';
import { out } from './base.mjs';
import { ownEntry } from './canvas-command.mjs';
import { ownerLineOpen } from './recover.mjs';
import { ownerProcessEnv } from './secrets.mjs';
import { ownerWriter } from './log.mjs';
import { paneAsking } from './panes.mjs';
import { paneKey } from './panes.mjs';
import { parentPid } from './recover.mjs';
import { parseAskable } from './settings.mjs';
import { pidStartTicks } from './hub/health-room.mjs';
import { plural } from './questions.mjs';
import { positional } from './state.mjs';
import { previewsBlock } from './previews.mjs';
import { projectRel } from './state.mjs';
import { projectRelOf } from './fleet.mjs';
import { queuedNudges } from './base.mjs';
import { quoteData } from './links.mjs';
import { readJunit } from './spend.mjs';
import { readLog } from './log-sync.mjs';
import { readNum } from './hub/operator.mjs';
import { readText } from './base.mjs';
import { realPath } from './state.mjs';
import { recordSent } from './panes.mjs';
import { recordsInHomeId } from './repos.mjs';
import { recordsReadable } from './repos.mjs';
import { recordsRepo } from './repos.mjs';
import { recurringRunDue } from './chores.mjs';
import { refuseDisagreeingWriter } from './log-sync.mjs';
import { replyNow } from './base.mjs';
import { repo } from './repos.mjs';
import { repoOfTicket } from './repos.mjs';
import { repoOfTicketId } from './repos.mjs';
import { repoOfTicketLink } from './repos.mjs';
import { repoRoot } from './state.mjs';
import { report } from './log-rules.mjs';
import { resolveCommit } from './log-sync.mjs';
import { rest } from './state.mjs';
import { retroDue } from './chore-idle.mjs';
import { runDir } from './state.mjs';
import { runPath } from './state.mjs';
import { salienceSettings } from './sensors.mjs';
import { sameDraft } from './questions.mjs';
import { selfCheckGap } from './questions.mjs';
import { sessionBounds } from './hub/memory.mjs';
import { sessionLineTaken } from './panes.mjs';
import { sessionPrompt } from './responder.mjs';
import { sessionThreadOf } from './log.mjs';
import { sh } from './base.mjs';
import { sha256 } from './lens.mjs';
import { shq } from './scores.mjs';
import { signalKeyOf } from './observe.mjs';
import { signalPayload } from './observe.mjs';
import { signalState } from './observe.mjs';
import { spawn } from 'node:child_process';
import { spawnSync } from 'node:child_process';
import { stopPreviewsOf } from './previews.mjs';
import { supervisorAsk } from './panes.mjs';
import { supervisorOnly } from './log.mjs';
import { threadsNeedGateway } from './hub/operator.mjs';
import { tickets } from './graph.mjs';
import { tmuxAsk } from './hub/operator.mjs';
import { tmuxSession } from './base.mjs';
import { tmuxTarget } from './base.mjs';
import { typeLock } from './log.mjs';
import { warn } from './base.mjs';
import { withLock } from './log.mjs';
import { workerCompactWindow } from './hub/operator.mjs';
import { worktreeAddOrDie } from './check-ticket.mjs';
import { worktreeRepo } from './pr-checks.mjs';
import { writerClass } from './log.mjs';
/* imports end */
/* cmdDashboard end */
export const PROMPTS = {
  supervisor: 'You are the supervisor for this repository, running in the owner\'s terminal. Read the devteam section of AGENTS.md, then docs/devteam/process/supervisor.md, and follow it from the start. You write no production code. The log (devteam.mjs log, questions, status) and the tracked files are the record; chat is not. When you start, and again whenever the project changes, discover every production signal the project already has access to (production URLs, log access such as heroku logs, error trackers such as Sentry or Honeybadger, the CLIs and tokens here) and start a sensor for each, with no question to the owner (supervisor.md, Monitoring). Your default is to act: decide what is yours and log it; when work needs a credential or access, ask for it at once with an owner-action question and --secrets, and never ask whether to ask, in the Inbox or in chat; write to the owner in plain words, without the kit\'s vocabulary (supervisor.md §6, Ask less, act more). Run any multi-step shell (rm, redirects, quotes inside quotes) as a script file you write and then run, never inline: an inline one stops on a permission prompt nobody answers, and while it waits your whole loop stops. For any login, 2FA or captcha in devteam.mjs browser, hand the browser to the owner with browser handover, and never type a password or one-time code yourself (supervisor.md, The browser: outside websites). If there are no ready goals, begin at docs/devteam/process/planning.md §1 by asking the owner what the project is for. Setup ends when start-up (supervisor.md §1, steps 1-6) has run, whatever it held (for a new adoption, the strategy draft and the first question to the owner). From then on, keep the loop until the owner stops you (or a move is ready, supervisor.md §12): run the tick (supervisor.md §3), then start node docs/devteam/scripts/devteam.mjs wait in the background (in the foreground only where your harness can\'t be woken by a finished command), tick again when it returns, and start it again. Never end a turn without a wait running, not even one that ends on a question to the owner or a summary: the owner answers in the Inbox and in threads, not in this chat, and unless your tmux pane is recorded to have them typed in, only wait brings them to you.',
  worker: 'You are the worker for ticket {{ID}}. Read the devteam section of AGENTS.md, then docs/devteam/process/worker.md, and follow it from §1. Your ticket: node docs/devteam/scripts/devteam.mjs ticket show {{ID}}. Use superpowers for every step; devteam says where files go and what must be true before you ask for the merge. Before asking for a spec or plan review, run the first-pass checks in worker.md §4 (every done-when shown by acceptance checks that fail when the behaviour breaks, each seen failing against broken code, its line in the acceptance table\'s red seen cell; every claim about code sourced with a file:line or a command in the spec\'s Today (sources) table; a Refusals and edges section in every spec; a TL;DR that names the approach and matches the plan; a plan buildable as written). Run any multi-step shell (rm, redirects, quotes inside quotes) as a script file you write and then run, never inline: an inline one stops on a permission prompt nobody answers (worker.md §3). Build each plan task marked `Model: fast` in a subagent on the fast model (`settings --get model_tiers`) unless the plan says `- Built here: <why>` under it (worker.md §3).',
  responder: 'You are the responder for this repository: you answer the owner\'s thread messages at once, while the supervisor works. Read docs/devteam/process/supervisor.md §13 (The responder), the only part of that doc that is yours, and follow it. Your first action on any turn, typed or taken from the queue, is a reply: node docs/devteam/scripts/devteam.mjs thread reply <t-id> "…" (add --pending only when you will do the work yourself, then reply again when it is done, with --re <the pending reply\'s u-id>). When you are done, run node docs/devteam/scripts/devteam.mjs thread list --waiting --responder and take the next turn. Hand anything else to the supervisor with node docs/devteam/scripts/devteam.mjs send supervisor "…" --kind handoff --thread <t-id>. Write to the owner in plain words. Run any multi-step shell (rm, redirects, quotes inside quotes) as a script file you write in your folder and then run, never inline, and remove it when it has run.',
  planner: 'You are planning feature {{ID}} on branch plan/{{ID}}, in this worktree. Read the devteam section of AGENTS.md, then docs/devteam/process/planning.md, and run the pipeline from §2 for this feature. Run any multi-step shell (rm, redirects, quotes inside quotes) as a script file you write and then run, never inline: an inline one stops on a permission prompt nobody answers. Your tickets and the feature line go to the log with devteam.mjs feature add / ticket add; commit everything as you go; message the supervisor (devteam.mjs send supervisor) when the graph review passes.',
};
// What a prompt says about a repo, from settings alone (a view: no checkout needed).
export const repoAbout = (name) => (name === 'home' ? repo('home') : { name, remote: ownEntry(loadSettings().links, name)?.remote, projectRel: projectRelOf(name) });
// A role's opening prompt. A ticket in another repo has no kit of its own in its worktree: it runs
// home's kit by absolute path and keeps its records in that repo's project folder. The remote and
// the folder come from settings, so each is shown as one token (a hand edit on main is never validated).
// What a fix ticket's worker is told about care: back up what a change could destroy, and hold for
// a human when not confident (process/worker.md, A fix ticket).
export const FIX_CARE = ' This ticket fixes a production incident, so take care. Before anything that can destroy or overwrite data or is hard to undo (a destructive migration, a backfill, a bulk update or delete, a schema change, a config or access change), back up first: for a database or data change, take a snapshot or dump of what it touches (heroku pg:backups:capture or pg_dump, or a copy of the affected rows kept outside the change), restore it once to a non-production copy (never production) to prove it works, write the undo, keep the change additive and reversible where it can be, and say in verification.md where the backup is and how to restore it. If you are not confident in the fix, or cannot back up what it touches, hold: stop before shipping, devteam.mjs phase blocked, and devteam.mjs send supervisor "<what you are unsure of, and your recommendation>" --kind blocked; the supervisor asks the owner an ordinary Inbox question and you wait for the answer.';
export function promptFor(role, id, R = repo('home')) {
  const fixCare = role === 'worker' && tickets().get(id)?.kind === 'fix' ? FIX_CARE : '';
  const base = `${PROMPTS[role].replace(/\{\{ID\}\}/g, id)}${fixCare}`;
  if (R.name === 'home') return base;
  const kitCmd = `node ${shq(path.join(mainRoot, 'docs', 'devteam', 'scripts', 'devteam.mjs'))}`;
  const head = `${base.replace(/node docs\/devteam\/scripts\/devteam\.mjs/g, kitCmd).replace('Read the devteam section of AGENTS.md, then docs/devteam/process/worker.md', `Read ${path.join(mainRoot, 'docs', 'devteam', 'process', 'worker.md')}`)} This worktree is a checkout of ${R.name} (${locatorForPrompt(R.remote)}); run every devteam command as ${kitCmd}`;
  // records in home: the code goes here, the records in home's ticket/<id>
  if (role === 'worker' && recordsInHomeId(id)) return `${head}. Only this ticket's code goes in ${R.name}: nothing of the project, records included. Keep its records (spec, plan, verification, reviews) under ${projectRel}/tickets/${id}/ in ${recordsWorktreePath(id)}, a checkout of home on its branch ticket/${id}; commit and push them there, and run dispose there. A final review record names the home commit of the records it reviewed in a line "- Records: <full sha>" beside its verdict on this repo's head.${repo('home').settings.forge === 'git' ? '' : ` Open a PR in home from ticket/${id} with this ticket's PR title too: merge lands it with the code.`}`;
  return `${head}, and keep this ticket's records under ${locatorForPrompt(R.projectRel)}/tickets/${id}/ in this repo.`;
}
// The supervisor's opening prompt: the drained or parked preface first, when there is one, and
// what the owner wrote while it was away.
export function supervisorOpeningPrompt(p = PROMPTS.supervisor) {
  const d = drainedPreface();
  let n = 0;
  try { seedOwnerCursor(); n = ownerLinesUnread().length; } catch {}
  const u = n ? `The owner wrote ${n} line${n === 1 ? '' : 's'} you haven't dealt with yet (answers, thread turns, decisions). First, run node docs/devteam/scripts/devteam.mjs unread, act on each, and ack each one you dealt with (unread ack <ref> …).` : null;
  return [d, u, p].filter(Boolean).join('\n\n');
}

// What the owner wrote that the supervisor hasn't dealt with yet: a cursor over the owner's log lines
// (answers, thread turns, goal decisions, corrections, secrets posted, acks), kept in run/. Every
// owner line is written to the log whether the supervisor is up or not; the cursor moves only when
// the supervisor says it has dealt with a line (unread ack), never because a nudge was typed or a
// screen shown. So a nudge lost to a supervisor that was down, at a dialog or restarting costs a
// few minutes, never the line: `unread` lists it, the prompt at every start says how many, and
// past UNREAD_GRACE_MS the owner-unread finding (high) wakes wait and shows in status and metrics.
export const UNREAD_GRACE_MS = 10 * 60000;
export const ownerCursorFile = () => runPath('owner-cursor.json');
// The cursor is a floor and the lines dealt with since, each by its key (at and id: a `set` line
// carries the id of the object it changes, so several owner lines share one id). A line that
// reaches this machine late (synced from another clone, written with an earlier stamp) is still
// unread, as a time alone would not see; one stamped more than UNREAD_LATE_MS before the floor
// moved past it is not.
export const UNREAD_LATE_MS = 24 * 3600000;
export const ownerLineKey = (l) => `${l.at}|${l.id}`;
export function ownerCursor() {
  try { const c = JSON.parse(readText(ownerCursorFile()) ?? 'null'); if (c && typeof c.floor === 'string' && Array.isArray(c.acked)) return c; } catch {}
  return null;
}
// no cursor yet (a new machine, or a kit from before it): what the owner wrote after the
// supervisor's own last line is unread, so an upgrade never hides an answer and never replays years
export const noCursorFloor = () => readLog().lines.filter((l) => l.by === 'supervisor' && typeof l.at === 'string').map((l) => l.at).sort().pop() ?? '';
export function ownerFloor() { return ownerCursor()?.floor ?? noCursorFloor(); }
// Pin that floor in a cursor file the first time the supervisor writes or starts, so its own later
// lines (a tick's spend line, an observation) never mark earlier owner lines read.
export function seedOwnerCursor() {
  try {
    if (ownerCursor()) return;
    // missing: pin the no-cursor floor (what the owner wrote after the supervisor's last line). A file
    // there but unreadable (a crash mid-write) lost the acks too: pin a day back instead, so a line
    // not yet dealt with is read again rather than hidden under the supervisor's later lines
    const lost = fs.existsSync(ownerCursorFile());
    writeOwnerCursor({ floor: lost ? new Date(Date.now() - UNREAD_LATE_MS).toISOString() : noCursorFloor(), acked: [], acked_at: null });
  } catch {}
}
// write the cursor whole or not at all: a temp file renamed over it
export function writeOwnerCursor(c) {
  fs.mkdirSync(runDir, { recursive: true });
  const tmp = `${ownerCursorFile()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(c)}\n`);
  fs.renameSync(tmp, ownerCursorFile());
}
// A turn's typed_at stamp (cmdThread's deliver): an owner line the kit writes as it types the turn,
// which says nothing new, so it is never unread and never wakes a wait; the turn itself does.
export const typedStamp = (l) => l.type === 'turn' && l.op === 'set';
export function ownerLinesUnread() {
  const floor = ownerFloor();
  const acked = new Set(ownerCursor()?.acked ?? []);
  // a part of the owner's long words (words_part) is read with the line that names them: one unread line per answer
  return readLog().lines.filter((l) => l.by === 'owner' && !typedStamp(l) && l.words_part === undefined && typeof l.at === 'string' && typeof l.id === 'string' && l.at > floor && !acked.has(ownerLineKey(l))).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1));
}
export const unreadWhat = (l) => {
  const text = [l.answer, l.text, l.verdict, l.note, l.outcome, l.status].find((x) => typeof x === 'string' && x);
  return `${l.type}${l.op && l.op !== 'new' ? ` ${l.op}` : ''}${text ? `: ${String(text).replace(/\s+/g, " ").slice(0, 120)}` : ''}`;
};
// unread [--json]: the owner's lines past the cursor, oldest first, each with its ref. unread ack
// <ref> [<ref> …]: the supervisor has dealt with exactly those lines.
export function cmdUnread() {
  const sub = positional[0];
  if (sub === 'ack') {
    supervisorOnly('unread ack');
    const list = ownerLinesUnread();
    // ack acts only on the lines the supervisor names, each by the ref unread printed: never on a
    // range, since a line synced in late sorts among them unseen, and never --all. A bare id names
    // its line only when one unread line has it (a set line shares its object's id).
    if (flags.all) die('unread ack takes the refs of the lines you dealt with, as unread listed them: --all would also ack a line the owner wrote since');
    const names = positional.slice(1);
    if (!names.length) die('usage: unread ack <ref> [<ref> …]');
    const picked = [];
    for (const name of names) {
      const byRef = list.find((l) => ownerLineKey(l) === name);
      const byId = list.filter((l) => l.id === name);
      if (!byRef && byId.length > 1) die(`${byId.length} unread lines carry ${name}: ack by the refs unread lists (${byId.map(ownerLineKey).join(', ')})`);
      const l = byRef ?? byId[0];
      if (!l) die(`${name} is not an unread owner line (unread lists them)`);
      picked.push(l);
    }
    fs.mkdirSync(runDir, { recursive: true });
    const c = ownerCursor() ?? { floor: noCursorFloor(), acked: [] };
    const acked = new Set([...c.acked, ...picked.map(ownerLineKey)]);
    // move the floor up past what is dealt with, but never closer to now than UNREAD_LATE_MS (room for
    // a late line) and never past a line still unread; keys under the floor are dropped, so the list
    // stays the size of a day's lines
    const stillUnread = ownerLinesUnread().filter((l) => !acked.has(ownerLineKey(l)));
    const late = new Date(Date.now() - UNREAD_LATE_MS).toISOString();
    const cap = stillUnread.length ? (stillUnread[0].at < late ? stillUnread[0].at : late) : late;
    const before = (x) => { const t = Date.parse(x) - 1; return Number.isFinite(t) ? new Date(t).toISOString() : x; };
    const floor = [c.floor, before(cap)].sort().pop();
    writeOwnerCursor({ floor, acked: [...acked].filter((k) => k.split('|')[0] > floor), acked_at: nowIso() });
    const left = ownerLinesUnread().length;
    return out(`read ${picked.length} line${picked.length === 1 ? '' : 's'}; ${left ? `${left} still unread` : 'nothing unread'}`);
  }
  if (sub) die('usage: unread [--json] | unread ack <ref> [<ref> …]');
  const list = ownerLinesUnread().map((l) => ({ ref: ownerLineKey(l), id: l.id, type: l.type, op: l.op ?? 'new', at: l.at, what: unreadWhat(l), read: `devteam.mjs log --id ${l.id}` }));
  if (flags.json) return json({ unread: list, cursor: ownerCursor() });
  if (!list.length) return out('nothing unread from the owner');
  for (const x of list) out(`${x.ref}  ${x.what}  (${x.read})`);
  out(`\n${list.length} unread. Act on each (its question, thread or goal), then ack the ones you dealt with: devteam.mjs unread ack ${list.map((x) => x.ref).join(' ')}`);
}

export function cmdPrompt() {
  const role = positional[0];
  // IT-1: a thread's agent session's orientation (process/thread.md), filled in for that thread
  if (role === 'thread') { const t = flagStr('thread'); if (!SESSION_WRITER.test(`session-${t ?? ''}`)) die('usage: prompt thread --thread <t-id>'); return out(sessionPrompt(t)); }
  if (!PROMPTS[role]) die('usage: prompt supervisor|worker <ticket-id>|planner <feature>|responder|thread --thread <t-id>');
  // exactly what the responder's start writes to its prompt file, nothing added
  if (role === 'responder') return out(promptFor('responder'));
  const t = role === 'worker' && positional[1] ? tickets().get(positional[1]) : null;
  const p = role === 'planner' && positional[1] ? plannerPrompt(positional[1]) : t ? promptFor('worker', t.id, repoAbout(repoOfTicketLink(t))) : PROMPTS[role].replace(/\{\{ID\}\}/g, positional[1] ?? '');
  if (role === 'supervisor') {
    // a start: another machine live on this repo is the whole prompt, so the agent stops there.
    // The box's operator only reads it: no claim, no network.
    const hc = process.env.DEVTEAM_ROLE === 'operator' ? {} : hostCheck({ start: true });
    if (hc.refused) { out(`Do not supervise this repo from this machine. ${hc.refused}`); process.exitCode = 1; return; }
    return out(supervisorOpeningPrompt(p));
  }
  const handoff = positional[1] ? handoffBlock(role === 'worker' ? positional[1] : `plan-${positional[1]}`) : null;
  const links = linksBlock(positional[1]);
  const arts = artifactsBlock(positional[1]);
  const block = knowledgeBlock(positional[1]);
  const previews = positional[1] ? previewsBlock(role === 'worker' ? positional[1] : `plan-${positional[1]}`) : null;
  out([p, handoff, previews, links, arts, block].filter(Boolean).join('\n\n'));
}

export const tmux = (args) => sh('tmux', args) !== null;
// Whether tmux has the session: true, false (tmux answered "no such session" or "no server"), or
// null when it did not answer (timed out, was killed, or failed some other way). A lookup that fails
// is unknown, never absent: under load (iowait, a load of 80) a list that times out read as "no
// window" raised responder-down for a responder that was running.
export function tmuxHas(session) {
  const r = tmuxAsk(['has-session', '-t', `=${session}`]);
  return r.ok ? true : r.none ? false : null;
}
// A session's window names ([] when tmux says there is no such session or no server), or null when
// tmux did not answer: callers treat null as unknown.
export function tmuxWindowList(session, format = '#W') {
  const r = tmuxAsk(['list-windows', '-t', `=${session}`, '-F', format]);
  return r.ok ? r.out.split('\n').filter(Boolean) : r.none ? [] : null;
}
// Environment variables that mark a process as inside one running agent session (Claude Code's), and
// the supervisor policy's own marker (kit-1668), which a window or a server it starts must not inherit.
// CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG is no marker but a setting every session should keep: the box
// sets it so an account switch (cswap) stops no session at "This session belongs to another account".
export const SESSION_MARKERS = /^(CLAUDECODE|CLAUDE_CODE_(?!DISABLE_ACCOUNT_DIALOG$)[A-Z0-9_]+|CLAUDE_PID|DEVTEAM_SUPERVISOR_POLICY)$/;
// `env -u` for the session markers this process or the tmux server carries; empty when there are none.
export function sessionMarkerPrefix(session = tmuxSession()) {
  const markers = [...new Set([...Object.keys(process.env), ...(sh('tmux', ['show-environment', '-g']) ?? '').split('\n'), ...(sh('tmux', ['show-environment', '-t', `=${session}`]) ?? '').split('\n')].map((l) => l.replace(/^-/, '').split('=')[0]).filter((k) => SESSION_MARKERS.test(k)))].sort();
  return sessionTemp.lead(markers.length ? `env ${markers.map((k) => `-u ${k}`).join(' ')} ` : '');
}
// The temp folder of the worker or planner this command starts (session-bounds@1 §8), which its launch line
// alone names: this process keeps the temp folder it has, so a tmux server or a worktree_setup it runs does too.
export const sessionTemp = {
  start: null,
  // Which folder, as the start begins: the project's real path, as the hub lists it, so both name the same one.
  of(role, id) {
    const dir = ['worker', 'planner'].includes(role) && path.isAbsolute(os.tmpdir()) ? sessionBounds.tempFolder(os.tmpdir(), sessionBounds.id(role, realPath(mainRoot), id)) : null;
    sessionTemp.start = dir && { role, id, dir };
  },
  // Made, or there already: a real folder of this user's that nobody else can read, as is the dt it is in.
  made(dir) {
    try {
      return [path.dirname(dir), dir].every((d) => {
        try { fs.mkdirSync(d, { mode: 0o700 }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
        const st = fs.lstatSync(d);
        if (!st.isDirectory() || st.uid !== process.getuid?.()) return false;
        if ((st.mode & 0o777) !== 0o700) fs.chmodSync(d, 0o700);
        return true;
      });
    } catch { return false; }
  },
  // The launch line's start with the folder before it; as it is with none, or where it can't be made. makeSession
  // begins a worker's compact window with env only where nothing stands before it, so that word is kept here.
  lead(strip) {
    const s = sessionTemp.start;
    if (!s || !sessionTemp.made(s.dir)) return strip;
    const env = !strip && s.role === 'worker' && workerCompactWindow(s.id, loadSettings().worker_compact_window) ? 'env ' : '';
    return `TMPDIR=${shq(s.dir)} ${strip || env}`;
  },
};
// What a tmux server started here keeps in its global environment for every window it ever opens:
// nothing that says which session started it (the tick's relaunch is the supervisor, and a window
// the owner opens there would have owner commands refused).
export function tmuxServerEnv() {
  const env = ownerProcessEnv();
  for (const k of Object.keys(env)) if (k === 'DEVTEAM_CHANNEL' || k === 'TMUX_PANE' || SESSION_MARKERS.test(k)) delete env[k];
  return env;
}
// The session:window running this command. TMUX_PANE pins it to our own pane.
export const tmuxHere = () => (process.env.TMUX && process.env.TMUX_PANE ? sh('tmux', ['display-message', '-p', '-t', process.env.TMUX_PANE, '#S:#W']) : null);
export const supervisorTarget = () => process.env.DEVTEAM_SUPERVISOR ?? markedPane(runDir);
export const SHELLS = new Set(['bash', 'zsh', 'sh', 'fish', 'dash', 'ksh', 'tcsh', 'csh', 'login']);
// Resolve a session:window exactly and check an agent, not a bare shell, is running there (typing
// into a shell would execute the text).
// A session's windows, each with its active pane's state, from one tmux call kept for a few
// seconds: a busy tmux server answers each call slowly (seconds, with many agents' panes), and a
// dashboard refresh asked it two calls per window.
export const paneTables = new Map();
// Printable separators, the window's name last (it may hold one): tmux prints a tab as "_" under a C
// locale with no $TMUX, and a table split on tabs then read every window as missing.
const PANE_TABLE_FORMAT = '#{window_index}|#{pane_active}|#{pane_dead}|#{pane_current_command}|#{window_name}';
const PANE_TABLE_ROW = /^(\d+)\|([01])\|([01]?)\|([^|]*)\|(.*)$/;
export function paneTable(session, { fresh = false } = {}) {
  const hit = paneTables.get(session);
  if (hit && !fresh && Date.now() - hit.at < 5000) return hit.rows;
  // null rows: no such session (tmux said so), or unknown (it did not answer, or said what this can't
  // read), which the cache keeps apart. listed: rows tmux's server gave and every one read; missing:
  // the server itself answered it has no such session (not "no server", nor a socket it can't reach)
  // "=name:" is the session named exactly (devteam-x is never devteam-xy), and one that isn't there says
  // "can't find session"; tmux reads "=name" with no colon as a window first, then by prefix
  const asked = tmuxAsk(['list-panes', '-s', '-t', `=${session.replace(/^=/, '')}:`, '-F', PANE_TABLE_FORMAT]);
  const lines = asked.ok ? asked.out.split('\n').filter(Boolean) : [];
  const parsed = lines.map((l) => PANE_TABLE_ROW.exec(l));
  const listed = asked.ok && lines.length > 0 && parsed.every(Boolean);
  const rows = !listed ? null : parsed.filter((m) => m[2] === '1').map(([, index, , dead, cmd, name]) => ({ index, name, dead, cmd }));
  const missing = !asked.ok && !!asked.none && /can't find session/i.test(asked.err ?? '');
  paneTables.set(session, { at: Date.now(), rows, listed, missing, unknown: asked.ok ? !listed : !asked.none });
  return rows;
}
// freshOnce: a Set a caller that resolves many windows in one pass keeps (unsentDeliveries): a window
// missing from the cached table asks tmux again at most once per session in that pass, so a pass over
// windows long gone costs one list of each session's panes, never one per window. gone: only when the
// session's server answered, after a fresh ask, with a list read whole that lacks the window, or with
// "can't find session"; never for no server, a socket it can't reach, no answer or one it can't read.
export function resolvePane(target, { freshOnce = null } = {}) {
  if (!target) return { problem: 'the supervisor has not run inside tmux yet (no pane recorded); it reads messages on its tick' };
  let exact = target;
  let dead;
  let cmd = '';
  if (!target.startsWith('%')) {
    const i = target.lastIndexOf(':');
    const [session, win] = i === -1 ? [target, '0'] : [target.slice(0, i), target.slice(i + 1)];
    const find = (rows) => rows?.find((r) => r.name === win || r.index === win);
    let rows = paneTable(session);
    let row = find(rows);
    if (!row && !freshOnce?.has(session)) { freshOnce?.add(session); rows = paneTable(session, { fresh: true }); row = find(rows); }
    // unknown only when the list failed or timed out, which says nothing about the window; tmux saying
    // there is no such session (or no server) is an answer: the session is gone
    const table = paneTables.get(session);
    if (rows === null) return { problem: `no tmux session "${session}"`, ...(table?.unknown ? { unknown: true } : table?.missing ? { gone: true } : {}) };
    if (!row) return { problem: `no tmux window "${win}" in session "${session}"`, ...(table?.listed ? { gone: true } : {}) };
    exact = `${session}:${row.index}`;
    ({ dead, cmd } = row);
  } else {
    const asked = tmuxAsk(['display-message', '-p', '-t', exact, '#{pane_dead} #{pane_current_command}']);
    if (!asked.ok) return { problem: `cannot inspect ${exact}`, ...(asked.none ? {} : { unknown: true }) };
    const info = asked.out.trim();
    [dead, cmd = ''] = info.split(' ');
  }
  if (dead === '1') return { problem: `the pane in ${exact} has exited` };
  if (SHELLS.has(cmd.replace(/^-/, ''))) return { problem: `no agent is running in ${exact} (it is at a ${cmd} prompt); resume it first` };
  return { target: exact };
}
// A prompt goes to the agent as a file it is told to read, never as its text on the command line:
// one argument is at most 128 KB on Linux (MAX_ARG_STRLEN), and a prompt with a large knowledge block
// passes that, so the shell refuses the line and no agent starts. Plain words, for any agent_command.
export const promptPointer = (file) => `Your prompt for this session is in the file ${path.resolve(file)}. Read all of it now, every part (a long file takes more than one read), and follow it.`;
// Each delivery is recorded per window, so a lost Enter can be pressed later (resendLostEnter).
// With paste (files the owner dropped, their paths), the line and a space, then the paths as one
// bracketed paste, as a drop on the terminal's page sends them (spec §7): tmux wraps it in ESC[200~ …
// ESC[201~ when the agent asked for that, so Claude Code takes an image path as an attachment. The
// text goes in on stdin, never as an argument, under a name of this process's own; -d drops it
// once pasted, and a paste that fails drops it too, so nothing is left on the server. Only the line
// is recorded: the lost-Enter rescue matches the line's tail, and a pasted image shows as [Image #n].
export let dropSeq = 0;
// All of it under the pane's typing lock: outermost, it first reads the owner's floor, and types
// nothing (false) while that holds, or when the lock stays busy; under a caller's hold (typeInto,
// flushHeld, loginChangedStop, a restart), the caller read it. The stamp is touched after each call.
export function typeNow(target, line, paste = null) {
  const files = Array.isArray(paste) && paste.length ? paste : null;
  const t = (args) => { const r = tmux(args); typeLock.touch(); return r; };
  const held = typeLock.run(target, (outer) => {
    if (outer && ownerLineOpen(target)) return false;
    let ok;
    if (!files) ok = t(['send-keys', '-t', target, '-l', line]) && t(['send-keys', '-t', target, 'Enter']);
    else {
      const buf = `devteam-drop-${process.pid}-${++dropSeq}`;
      // the paths loaded first, the line typed only then: a load that fails leaves nothing in the input
      // box, so a held line typed again later isn't typed after a copy of itself
      ok = sh('tmux', ['load-buffer', '-b', buf, '-'], { input: dropPaste(files), stdio: ['pipe', 'pipe', 'ignore'] }) !== null;
      if (ok && !t(['send-keys', '-t', target, '-l', `${line} `])) { tmux(['delete-buffer', '-b', buf]); ok = false; }
      if (ok && !t(['paste-buffer', '-p', '-d', '-b', buf, '-t', target])) { tmux(['delete-buffer', '-b', buf]); ok = false; }
      ok = ok && (!dropSpace(files) || t(['send-keys', '-t', target, '-l', ' '])) && t(['send-keys', '-t', target, 'Enter']);
    }
    if (ok) recordSent(target, line);
    return ok;
  });
  return held.busy ? false : held.value;
}
// A message for an agent: typed now, or held while its pane asks (flushHeld types it once the pane
// is ready again) and behind any line already held for it, so they arrive in order. True once
// typed; while it waits, why: 'held-card' (a menu the owner answers on the dashboard), 'held-terminal'
// (a dialog answered in the terminal), 'held-limit' (the usage-limit menu), 'held-queued' (nothing
// asked now, but lines held earlier go first and the pane is not ready for them); false when it
// could be neither. A launch command typed into a fresh window is typeNow's: it must not wait.
// The whole decision under the pane's typing lock (kit-618): the owner's floor first, whatever the
// pane asks (a writer's look can release a done floor on a dialog), then the asking look, then the
// hold. While the floor holds the line is held: 'held-floor', or the asking reason when it asks.
// The lock busy for 10 s: held outside it (a hold types nothing), 'held-busy'.
export function typeInto(target, line, paste = null) {
  const held = typeLock.run(target, (outer) => {
    // IT-2: on a thread's own session, words in its input box hold a kit line as the floor does (sessionLineTaken)
    const key = paneKey(target);
    const floor = outer && (ownerLineOpen(target) || (/:session-t-/.test(key ?? '') && sessionLineTaken(target)));
    if (!key) return floor ? false : typeNow(target, line, paste);
    const asking = paneAsking(target);
    const waits = floor || asking;
    // the look and the hold under the window's lock: a put-back can't fall between them. null: type
    // now; false: it could not be held
    const file = heldLock(key, () => (!waits && !heldPending(key)) ? null : holdLine(key, target, line, paste) ?? false);
    if (file === null) return typeNow(target, line, paste);
    if (!file) return waits ? false : typeNow(target, line, paste);
    if (!waits) flushHeld(key);
    if (!fs.existsSync(file)) return true;
    return asking ? (asking.kind === 'menu' ? 'held-card' : asking.kind === 'limit' ? 'held-limit' : 'held-terminal') : floor ? 'held-floor' : 'held-queued';
  });
  if (!held.busy) return held.value;
  // held under the window's own lock, as every hold is: a flusher's claim can't fall inside it
  const key = paneKey(target);
  return key && heldLock(key, () => holdLine(key, target, line, paste)) ? 'held-busy' : false;
}
// Why a line is held, in words: every one begins "recorded and held" (the dashboard reads that).
export const heldWords = (why, whose) => `recorded and held: ${{
  'held-card': `${whose} terminal is asking a question, and typing now would answer it. ${whose === "the supervisor's" ? 'The owner answers it on the dashboard (the card at the top of the Inbox)' : 'Someone answers it in that terminal'}; this is typed after, and is never the answer to it`,
  'held-terminal': `${whose} terminal has a dialog up that only the terminal can answer (no card can), and typing now would answer it. It is typed once someone answers it there`,
  'held-limit': `${whose} terminal is stopped at a usage-limit menu, and typing now would answer it. It is typed once the session is running again`,
  'held-queued': `${whose} terminal asks nothing now, but lines held for it earlier go first and it is not showing its input box yet. It is typed, in order, at the next look`,
  'held-floor': 'the owner is typing a line in that terminal, and typing now would join it. It is typed once they send or clear their line',
  'held-busy': 'another writer has been typing into that terminal for 10 s. It is typed, in order, at the next look',
  'held-suspended': `${whose} session is suspended (it sat idle past suspend_idle_minutes, so its agent was ended to free memory). The next accounts-tick resumes it on its own conversation, and this is typed once its input box shows`,
}[why]}`;
// paste: the paths of files the owner dropped with it, pasted after the line (typeNow)
// to: a session's window (planner-asks-1: a planner's own question answered) instead of the supervisor's pane
export function nudgeSupervisor(line, paste = null, to = null) {
  if (REPLY_FD !== null) return void queuedNudges.push({ line, paste, to }), true;
  return typeNudge(line, paste, to);
}
export function deliverNudges() { for (const { line, paste, to } of queuedNudges.splice(0)) typeNudge(line, paste, to); }
// Returns whether it was typed. A session's window gone since it was found live (planner-asks-1):
// the supervisor is typed the line to relay instead, so the answer isn't lost.
export function typeNudge(line, paste = null, to = null) {
  const { target, problem } = resolvePane(to ? tmuxTarget(to) : supervisorTarget());
  if (problem && to) {
    warn(`not delivered to ${to}: ${problem}; the supervisor is told to relay it`);
    typeNudge(`[devteam relay to ${to}] its window didn't take this: ${line} — relay it when it runs again (send ${to} "…" --kind answer)`);
    return false;
  }
  if (problem) return void warn(`not delivered to the supervisor: ${problem}; the line stays unread until it acks it (unread)`), false;
  typeInto(target, line, paste);
  return true;
}
// The words before a paste of dropped files, and the paths pasted: none for a line with no files.
export const droppedWords = (files) => (files?.length ? ` (${plural(files.length, 'file')} dropped)` : '');
export const droppedPaths = (files) => (files?.length ? files.map((f) => f.path) : null);
export const myAddress = () => { const w = logWriter(); return w === 'supervisor' ? 'supervisor' : w; };

// pane question [--json]: what the supervisor's terminal is asking, if anything. Reading is all a
// command does: none sends a key to that terminal. The owner answers on the dashboard's card, and
// the dashboard's own process sends the key (cmdDashboard, paneAnswer), after its checks of the
// page that asked. pane answered is what it runs after: the owner's act for the log, and the lines
// held for the pane while it asked. On a box it takes that only with the gateway's signature for
// the press, each taken once, as a thread with the operator does.
// A press the dashboard's card sends: exactly { digest, option, token } (option 1 to 9) or exactly
// { digest, escape: true, token }. The route takes nothing else, and on a box pane answered holds the
// gateway's signed body to the same shape.
export function paneAnswerShape(b) {
  if (!isObj(b) || typeof b.digest !== 'string' || !/^[0-9a-f]{40}$/.test(b.digest) || typeof b.token !== 'string') return false;
  const keys = Object.keys(b).sort().join(',');
  if (keys === 'digest,option,token') return Number.isInteger(b.option) && b.option >= 1 && b.option <= 9;
  return keys === 'digest,escape,token' && b.escape === true;
}
// Whether a numbered menu's hint says Esc cancels it, and nowhere that Esc exits or quits.
export const paneEscCancels = (hint) => { const h = String(hint ?? ''); return /\bEsc to cancel\b/i.test(h) && !/\bEsc to (?:exit|quit)\b/i.test(h); };
export const paneSigned = (port, ts, nonce, body) => Buffer.from(`devteam-pane-answer-v1\n${port}\n${ts}\n${nonce}\n${sha256(body)}`);
// The owner's Save on the Settings page (gateway.mjs, ownerSettingSignature): the same, under its own name.
export const ownerSettingSigned = (port, ts, nonce, body) => Buffer.from(`devteam-owner-setting-v1\n${port}\n${ts}\n${nonce}\n${sha256(body)}`);
// The owner's own turn in a thread (gateway.mjs, ownerTurnSignature; IT-1): its own name, and the
// signer's role in the bytes, which the gateway signs for the box's owner alone. fields: the lines a
// later ticket binds in after the role (IT-3's `merge:` field), as ownerTurnSignature takes them; none
// is the v1 bytes. IT-2: a turn's route (thread-say, -new, -reopen) is one, so a press for one is never good for another
// (a press takes it from its command; a kept proof names it, and IT-1's, kept before, none).
export const ownerTurnSigned = (port, ts, nonce, body, fields = []) => Buffer.from(`devteam-owner-turn-v1\n${port}\nowner\n${fields.map((f) => `${f}\n`).join('')}${ts}\n${nonce}\n${sha256(body)}`);
export const ownerTurnProofProblem = (proof, now = Date.now(), route = proof?.route) => dashboardProofProblem(proof, (...a) => ownerTurnSigned(...a, route === undefined ? [] : [`route:${route}`]), now);
export const paneProofProblem = (proof, now = Date.now()) => dashboardProofProblem(proof, paneSigned, now);
export const ownerSettingProofProblem = (proof, now = Date.now()) => dashboardProofProblem(proof, ownerSettingSigned, now);
// Why a dashboard press's proof isn't the gateway's for the bytes `signed` names (null when it is).
export function dashboardProofProblem(proof, signed, now = Date.now()) {
  if (!isObj(proof)) return 'it carries no signature from the gateway';
  const { port, ts, nonce, sig, body } = proof;
  if (!Number.isInteger(port) || typeof ts !== 'string' || !/^\d{13}$/.test(ts) || typeof nonce !== 'string' || !/^[A-Za-z0-9_-]{22,64}$/.test(nonce) || typeof sig !== 'string' || !/^[A-Za-z0-9_-]{80,100}$/.test(sig) || typeof body !== 'string') return 'its signature is malformed';
  if (Math.abs(now - Number(ts)) > OPERATOR_PROOF_MS) return 'its signature is too old';
  const key = gatewayThreadKey();
  if (!key) return `this box has no gateway key (${BOX_THREAD_KEY})`;
  let ok = false;
  try { ok = crypto.verify(null, signed(port, ts, nonce, Buffer.from(body, 'base64')), key, Buffer.from(sig, 'base64url')); } catch {}
  return ok ? null : 'its signature is not the gateway\'s';
}
// Another account's artifact is named by its id, never its link: the log is mirrored to git.
export const noArtifactLinks = (t) => String(t ?? '').replace(/(?:https?:\/\/)?claude\.ai\/(?:code\/)?artifact\/([A-Za-z0-9-]{6,64})\S*/g, 'artifact $1');
// This checkout's dashboard port, as a number: the last one the running dashboard logged
// (run/dashboard.log; a pinned --port writes no run/dashboard-port), else run/dashboard-port.
export function ownDashboardPort() {
  const logged = [...(readText(path.join(runDir, 'dashboard.log')) ?? '').matchAll(/started on http:\/\/127\.0\.0\.1:(\d+)/g)].pop()?.[1];
  const n = logged ? Number(logged) : readNum(path.join(runDir, 'dashboard-port'));
  return Number.isInteger(n) ? n : null;
}
// The owner's requests for the supervisor's askable settings, oldest first, and the latest one.
export const ownerSettingActs = (key) => logObjects('act').filter((a) => a.class === 'owner-setting' && a.created_by === 'owner' && a.key === key).sort(byTime);
export const latestOwnerSetting = (key) => ownerSettingActs(key).at(-1) ?? null;
// owner-setting <key> <1..20|none>: the owner asks for one of the supervisor's own settings (the
// dashboard's Settings page runs it on Save). It writes one owner act and nothing else: the
// supervisor lands it with settings set in its settings chore, and owner-setting-unlanded stays
// raised until main has it. Only the dashboard's channel or the owner's own terminal runs it.
export function cmdOwnerSetting() {
  const [key, arg] = positional;
  if (!key || arg === undefined || positional.length !== 2) die('usage: owner-setting <key> <1..20|none>   (the owner asks for one of the supervisor\'s settings; the dashboard\'s Settings page runs it)');
  const { by } = ownerWriter('the owner asks for a setting on the dashboard\'s Settings page; you change your own with settings set in the settings chore');
  if (process.env.DEVTEAM_CHANNEL !== 'dashboard' && !process.stdin.isTTY) die('owner-setting: the owner asks for a setting on the dashboard\'s Settings page or in their own terminal; you change your own with settings set in the settings chore');
  const value = parseAskable(arg);
  const why = askableProblem(key, value === undefined ? NaN : value);
  if (why) die(`owner-setting: ${why}`);
  // On a box every agent can reach the dashboard and run this: only the gateway's signature for the
  // owner's Save, for this dashboard and exactly this key and value, each taken once (the log keeps
  // the nonces past a dashboard restart).
  let proof = null;
  if (threadsNeedGateway()) {
    const no = (w) => die(`owner-setting: on a box the owner saves settings only on the dashboard through the box's gateway, which signs the press, and ${w}`);
    let b = null;
    try { if (!process.stdin.isTTY) b = JSON.parse(fs.readFileSync(0, 'utf8') || 'null'); } catch {}
    const p = isObj(b) ? b.proof : null;
    const w = ownerSettingProofProblem(p);
    if (w) no(w);
    let signed = null;
    try { signed = JSON.parse(Buffer.from(p.body, 'base64').toString('utf8')); } catch {}
    if (!isObj(signed) || Object.keys(signed).sort().join(',') !== 'key,value' || signed.key !== key || signed.value !== value) no('the gateway signed another save than this one');
    if (p.port !== ownDashboardPort()) no('that signature is for another dashboard');
    if (logObjects('act').some((a) => a.class === 'owner-setting' && a.proof?.nonce === p.nonce)) no('that save was taken already');
    proof = { port: p.port, ts: p.ts, nonce: p.nonce, sig: p.sig, body: p.body };
  }
  out(appendLog({ type: 'act', class: 'owner-setting', key, value, what: `asked for ${key} ${value === null ? 'no limit' : value}`, refs: [], reversible: true, ...(proof ? { proof } : {}) }, by).id);
}
export function cmdPane() {
  const sub = positional[0];
  if (sub === 'question') {
    const a = supervisorAsk();
    if (flags.json) return json({ ask: a.ask, problem: a.problem ?? null, ...(flags.pane ? { target: a.target } : {}) });
    const q = a.ask;
    if (!q) return out(`the supervisor's terminal is asking nothing${a.problem ? ` (${a.problem})` : ''}`);
    if (q.kind !== 'menu') return out(`${q.text}\n\n${q.kind === 'limit' ? "the supervisor is stopped at a usage-limit menu: the dashboard restarts it once an account has room" : "the supervisor's terminal needs someone at it: this is answered in the terminal, not on the dashboard"}${a.problem ? ` (${a.problem})` : ''}`);
    return out(`${q.question || '(no words above the options)'}\n${q.options.map((o) => `${o.n === q.selected ? '>' : ' '} ${o.n}. ${o.label}`).join('\n')}${q.hint ? `\n${q.hint}` : ''}\ndigest ${q.digest}`);
  }
  if (sub === 'answer') die("pane answer: no command answers what the supervisor's terminal asks. The owner answers on the dashboard's card (the top of the Inbox), or in the terminal; `pane question` prints what it is asking");
  if (sub !== 'answered' || !flags.owner) die('usage: pane question [--json]   (what the supervisor\'s terminal is asking; the owner answers it on the dashboard\'s card, which no command stands in for)');
  const { by } = ownerWriter('a question a tool asks in your terminal is the owner\'s to answer, on the dashboard; wait for it');
  let b = null;
  try { if (!process.stdin.isTTY) b = JSON.parse(fs.readFileSync(0, 'utf8') || 'null'); } catch {}
  const line1 = (x, max) => typeof x === 'string' && x.length <= max;
  // an option (its number, its label, the keys that took it) or Esc (the Escape key, no option, no label)
  const asOption = isObj(b) && b.escape === undefined && Number.isInteger(b.option) && b.option >= 1 && b.option <= 9 && line1(b.label, 4000) && /^\d(, Enter)?$/.test(b.keys ?? '');
  const asEsc = isObj(b) && b.escape === true && b.option === undefined && b.label === undefined && b.keys === 'Escape';
  if (!isObj(b) || !/^[0-9a-f]{40}$/.test(b.digest ?? '') || !(asOption || asEsc) || !line1(b.first, 4000) || typeof b.taken !== 'boolean' || (b.why !== undefined && !line1(b.why, 400))) die('pane answered: this is what the dashboard runs after the owner\'s click on its card; nothing was recorded');
  let proof = null;
  if (threadsNeedGateway()) {
    const no = (why) => die(`pane answered: on a box the owner answers only on the dashboard through the box's gateway, which signs the press, and ${why}`);
    const why = paneProofProblem(b.proof);
    if (why) no(why);
    let signed = null;
    try { signed = JSON.parse(Buffer.from(b.proof.body, 'base64').toString('utf8')); } catch {}
    if (!paneAnswerShape(signed) || signed.digest !== b.digest || signed.option !== b.option || signed.escape !== b.escape) no('the gateway signed another press than this one');
    if (logObjects('act').some((a) => a.class === 'pane-answer' && a.proof?.nonce === b.proof.nonce)) no('that press was taken already');
    proof = { port: b.proof.port, ts: b.proof.ts, nonce: b.proof.nonce, sig: b.proof.sig, body: b.proof.body };
  }
  const flat = (t, max) => { const x = noArtifactLinks(t).replace(UNSAFE_TEXT_ALL, ' ').replace(/\s+/g, ' ').trim(); return x.length > max ? `${x.slice(0, max - 1)}…` : x; };
  const about = `"${flat(b.first, 120) || '(no words above the options)'}"${typeof b.artifact === 'string' && /^[A-Za-z0-9-]{6,64}$/.test(b.artifact) ? ` (artifact ${b.artifact})` : ''}`;
  const chose = asEsc ? 'Esc' : `${b.option}. ${flat(b.label, 120)}`;
  appendLog({ type: 'act', class: 'pane-answer', what: b.taken ? `answered the supervisor's terminal: ${about} with ${chose} (keys: ${b.keys}; question ${b.digest})` : `sent ${b.keys} to the supervisor's terminal for ${about}${asEsc ? '' : `, option ${chose}`}, and it may not have landed: ${flat(b.why ?? 'the terminal did not show that it took it', 300)} (question ${b.digest})`, ...(proof ? { proof } : {}) }, by);
  out(b.taken ? `answered: ${chose}` : `sent, and it may not have landed: ${chose}`);
  // the dashboard has its answer; then what was held for the pane while it asked, if it took the key
  replyNow();
  if (!b.taken) return;
  const { target } = resolvePane(supervisorTarget());
  const key = target ? paneKey(target) : null;
  if (!key || !heldPending(key)) return;
  // its input box comes back a moment after the menu goes
  for (let i = 0; i < 20 && heldPending(key); i++) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250); flushHeld(key); }
}

export function cmdSend() {
  const [to, ...words] = positional;
  const text = words.join(' ').replace(/\s+/g, ' ').trim();
  if (!to || !text) die('usage: send <supervisor|ticket-id|plan-<feature>> "<text>" [--kind k] [--re m-…] [--sha s] [--thread t-… (handoff)]');
  const kind = flagStr('kind') ?? 'info';
  const thread = flagStr('thread') ?? null;
  if (thread && kind !== 'handoff') die('--thread goes with --kind handoff only: a handoff names the thread it hands over');
  // --owner: the owner, in their own terminal, telling a session something. Logged as the owner's.
  const from = flags.owner ? ownerWriter().by : myAddress();
  if (from === 'owner' && kind !== 'info') die('the owner sends info messages; answers go through answer <qid>, rulings come from the supervisor');
  if (['ruling', 'answer'].includes(kind) && from !== 'supervisor') die(`only the supervisor sends ${kind} messages`);
  // a worker's spec or plan goes to its review self-checked (worker.md §4, selfcheck): a worker's
  // review-request, while a stage's draft is committed and not approved as it stands (never approved,
  // or changed past its approved draft, rulings aside), is refused unless a passing self-check read
  // that exact draft (its blob, selfCheckGap), or it says with --no-selfcheck why not; the message
  // records which stages it covered and any skip, for the supervisor and metrics. A request for the
  // owner's review page ("review ready: …", worker.md) asks for no spec or plan review: it goes
  // ungated and records nothing.
  const noCheck = flags['no-selfcheck'] === undefined ? undefined : (flagStr('no-selfcheck') ?? '').replace(/\s+/g, ' ').trim();
  let selfcheck = null;
  if (kind === 'review-request' && writerClass(from) === 'ticket' && tickets().has(from) && REVIEW_PAGE_REQUEST.test(text)) {
    if (noCheck !== undefined) warn('--no-selfcheck left out: a review page request ("review ready: …") asks the owner about rows, not for a spec or plan review, so it needs no self-check');
  } else if (kind === 'review-request' && writerClass(from) === 'ticket' && tickets().has(from)) {
    const covered = [];
    const gaps = [];
    for (const stage of SELFCHECK_STAGES) {
      if (!recordsReadable(from)) continue;
      const approved = approvalOf(from, `approve-${stage}`);
      // an approval from before drafts were bound to it names no draft: held as approved, as before
      if (approved && !approved.selfcheck?.draft) continue;
      let gap = null;
      try { gap = selfCheckGap(from, stage); } catch { gap = null; }
      if (!gap?.draft) continue;
      if (approved && sameDraft(recordsRepo(from), approved.selfcheck.draft, gap.draft)) continue;
      covered.push(stage);
      if (gap.why) gaps.push({ stage, changed: !!gap.changed });
    }
    if (gaps.length && noCheck === undefined) die(`review-request refused: ${gaps.map((g) => `your ${g.stage} ${g.changed ? 'changed since its last passing self-check' : 'has no passing self-check of the draft committed now'}`).join('; ')}. Run ${gaps.map((g) => `\`devteam.mjs selfcheck ${g.stage}\``).join(' and ')} on the committed draft, fix what it finds and tick its rules, then send this again (worker.md §4). If no check can fit this draft, send it with --no-selfcheck "<why, 20 characters or more>": the supervisor sees why, and metrics counts it`);
    if (gaps.length && noCheck.length < SELFCHECK_MIN_EVIDENCE) die(`--no-selfcheck "<why>": say in ${SELFCHECK_MIN_EVIDENCE} characters or more why the ${gaps.map((g) => g.stage).join(' and ')} goes to review with no self-check; the message records it`);
    if (!gaps.length && noCheck !== undefined) warn(`--no-selfcheck left out: ${covered.length ? `the ${covered.join(' and ')} committed now passed its self-check` : 'no spec or plan draft awaits approval'}, so nothing is skipped`);
    if (covered.length) selfcheck = gaps.length ? { stages: covered, skipped: noCheck.slice(0, 280), unchecked: gaps.map((g) => g.stage) } : { stages: covered };
  } else if (noCheck !== undefined) die('--no-selfcheck goes with a worker\'s --kind review-request only');
  const sha = flagStr('sha') ?? (kind === 'merge-request' ? cwdGit(['rev-parse', 'HEAD']) : null);
  let re = flagStr('re') ?? null;
  // responder-1: a reply's re closes what it names in every reader of open messages, so the
  // responder's never carries one (integrity refuses the line too; this says so before it is built)
  if (re && from === 'responder') die('the responder replies to no message (re): a reply would close what it names; send info, or hand the thread over with --kind handoff --thread <t-id>');
  // kit-109: a ticket or planner writer hands over a thread bound to it, and only the supervisor's
  // re closes a handoff (handledMessages), so a session's re naming one is refused before it is written
  const session = ['ticket', 'planner', 'session'].includes(writerClass(from));
  // IT-1: an owner thread's own session sends the supervisor info and handoffs, never anything to a worker
  if (writerClass(from) === 'session' && (to !== 'supervisor' || !['info', 'handoff'].includes(kind))) die(`a thread's session sends the supervisor info and handoffs only (send supervisor "…" --kind handoff --thread ${sessionThreadOf(from)})`);
  if (writerClass(from) === 'session' && re) die('a thread\'s session replies to no message (re); say it in a new message');
  if (re) re = knownMessageId(re, from);
  if (re && session && logGet(re)?.type === 'message' && logGet(re).kind === 'handoff') die('a handoff stays open until the supervisor answers it in its thread; say more there with thread reply, or send another handoff');
  if (kind === 'handoff') {
    if (!(from === 'responder' || session) || to !== 'supervisor') die('a handoff is the responder\'s: the responder hands threads to the supervisor (send supervisor "…" --kind handoff --thread <t-id>, run as the responder)');
    if (!thread) die('a handoff names its thread: --thread <t-id>');
    const t = logGet(thread);
    if (t?.type !== 'thread') die(`no thread ${thread} (devteam.mjs thread list)`);
    // a resolved thread takes no supervisor turn, so its handoff could never settle
    if (t.status === 'resolved') die(`${thread} is resolved: the owner closed it, so a handoff on it could never be answered there; ask the owner to reopen it, or send --kind info`);
    if (writerClass(from) === 'session' ? sessionThreadOf(from) !== thread : session && boundWriter(t.subject) !== from) die(writerClass(from) === 'session' ? `you are ${sessionThreadOf(from)}'s session: hand over only that thread` : "this thread isn't about your work; hand over only in a thread about your ticket or plan");
  }
  out(sendLine({ to, kind, text, re, sha, from, ticket: flagStr('ticket') ?? (from === 'owner' ? null : currentTicketId()), thread, selfcheck }).id);
}
// The message a --re names, by its whole id. A reply closes only the id it cites exactly
// (handledMessages), so an id that names no message (cut short, mistyped) would log a reply that
// closes nothing, and the message it meant stays open as unanswered. A prefix of exactly one
// message's id is taken as that id, and said; anything else is refused, naming the nearest.
export function knownMessageId(re, from) {
  if (logGet(re)?.type === 'message') return re;
  const msgs = logObjects('message');
  const hits = msgs.filter((m) => m.id.startsWith(re));
  if (hits.length === 1) {
    warn(`--re ${re} is short for ${hits[0].id}: replying to that`);
    return hits[0].id;
  }
  const list = (xs) => xs.map((m) => `${m.id} (${m.kind} from ${m.created_by} to ${m.to})`).join('; ');
  if (hits.length > 1) die(`--re ${re} names no message and starts ${hits.length} message ids: ${list(hits.slice(0, 5))}${hits.length > 5 ? '; …' : ''}. Give the whole id`);
  // nearest: the longest shared start, messages to the sender first, newest first
  const common = (a) => { let i = 0; while (i < a.length && i < re.length && a[i] === re[i]) i++; return i; };
  const near = msgs.map((m) => ({ m, n: common(m.id), mine: m.to === from })).filter((x) => x.n > 2)
    .sort((a, b) => b.n - a.n || b.mine - a.mine || b.m.created_at.localeCompare(a.m.created_at)).slice(0, 3).map((x) => x.m);
  die(`--re ${re} names no logged message, so the reply would close nothing${near.length ? `; nearest: ${list(near)}` : ''}. \`messages --open\` lists what is waiting on you`);
}
// A review request sent with --no-selfcheck says so wherever the supervisor reads it: its pane and `messages`.
export function selfCheckSkipNote(m) {
  const sc = m?.selfcheck;
  return isObj(sc) && typeof sc.skipped === 'string' && Array.isArray(sc.unchecked) ? ` [--no-selfcheck, ${sc.unchecked.join(' and ')} not self-checked: ${sc.skipped}]` : '';
}
// Log one message and type it into the recipient's pane. The log is the record; the pane is
// delivery. A recipient whose pane is gone catches up with `messages`.
// report: an object a caller passes to learn what was typed (typeInto's answer; false when no pane took
// it) and the line itself.
// kit: a message the kit wrote by itself (a park ruling, a note handed over), never one a session typed with send
// logged: the message's line, already appended by the caller (artifact handoff, under its lock, kit-938): delivered, not logged again
export function sendLine({ to, kind, text, re = null, sha = null, from, ticket = null, thread = null, selfcheck = null, kit = false, logged = null }, report = null) {
  const target = to === 'supervisor' ? supervisorTarget() : tmuxTarget(to);
  const resolved = resolvePane(target);
  const { target: exact } = resolved;
  let { problem } = resolved;
  // never into the machine's operator, by its name or a window number (on a box a fleet's session
  // can be home): only the owner's threads reach it from the kit
  if (!problem && sh('tmux', ['display-message', '-p', '-t', exact, '#{window_name}']) === OPERATOR_WINDOW) problem = 'that is the machine\'s operator, which takes no messages from a fleet';
  // thread only on a handoff's line, so every other message's line is as before
  const line = logged ?? appendLog({ type: 'message', to, kind, text, re, sha, ticket: ticket ?? (tickets().has(to) ? to : null), ...(thread ? { thread } : {}), ...(selfcheck ? { selfcheck } : {}), ...(kit ? { kit: true } : {}) }, from);
  const said = `[devteam ${kind} ${line.id} from ${from}${re ? ` re ${re}` : ''}${sha ? ` @ ${sha}` : ''}] ${text}${selfCheckSkipNote(line)}`;
  let typed = problem ? false : typeInto(exact, said);
  // a suspended session's line is held for its window, and the hold is what wakes it (accounts-tick);
  // asked only once no pane took the line, so a suspend that closed the window a moment ago is seen too
  if (!typed && to !== 'supervisor' && holdForSuspended(to, said)) typed = 'held-suspended';
  if (report) Object.assign(report, { typed, line: said });
  if (!typed) warn(`${line.id} recorded but not delivered to "${to}": ${problem ?? `could not type into ${exact}`}; it shows in their \`messages\``);
  else if (typed !== true) warn(`${line.id} ${heldWords(typed, to === 'supervisor' ? "the supervisor's" : `${to}'s`)}`);
  return line;
}
// A request is settled when the work it is about has landed: a ticket's once it merged, a
// planner's once its plan file is on main, a ticket's review request once it was approved. The
// merge or the approval is the answer even if nobody replied.
//
// Every reader of open messages calls this (messages --open, metrics' unanswered-message and
// messages.still_open, /api/data's open_messages, idsAwaitingReply), so the handoff rule lives here
// and they all agree: a handoff is settled by a supervisor turn in its thread after it, and by
// nothing else here (a responder turn or the owner's resolve never settles it; a reply citing it
// with --re closes it through each reader's replied set, as for any message).
// objects: the fold whose turns settle a handoff (threadLog's), else the whole log's.
export function settledByLanding(m, objects = null) {
  // a session's mark on an artifact note awaits no reply: the owner checks the note
  if (m.kind === 'addressed') return true;
  if (m.kind === 'handoff') {
    // the supervisor's newest turn per thread, worked out once per fold (its objects), not per message per read
    const log = objects ?? readLog().objects;
    if (settledByLanding.log !== log) {
      const last = new Map();
      for (const u of log.values()) if (u.type === 'turn' && u.created_by === 'supervisor' && !isSessionNotice(u) && typeof u.thread === 'string' && !(last.get(u.thread) >= u.created_at)) last.set(u.thread, u.created_at);
      Object.assign(settledByLanding, { log, last });
    }
    return (settledByLanding.last.get(m.thread) ?? '') > m.created_at;
  }
  const by = m.created_by ?? m.by;
  if (!by) return false;
  const cls = writerClass(by);
  if (cls === 'ticket' && landedSha(by)) return true;
  // A review request is answered by the approval it asked for: an approve-spec or approve-plan act
  // on the ticket logged after it, whether or not a reply cites the request.
  if (cls === 'ticket' && m.kind === 'review-request') return logObjects('act').some((a) => ['approve-spec', 'approve-plan'].includes(a.class) && (a.refs ?? [])[0] === by && a.created_at > m.created_at);
  if (cls === 'ticket') return false;
  if (cls === 'planner') return !!mainRef() && git(['cat-file', '-e', `${mainRef()}:${projectRel}/log/${by}.jsonl`]) !== null;
  return false;
}
export function cmdMessages() {
  // --with-wait-state (kit-600): what a supervisor's wait reads from the log, worked out here in one
  // fold so the wait, which runs for the whole tick, folds nothing in its own process
  const waitState = flags['with-wait-state'] !== undefined;
  if (waitState && (flags['with-wait-state'] !== true || !flags.open || !flags.json || flagStr('to') !== 'supervisor')) die('messages --with-wait-state needs --open --to supervisor --json');
  if (waitState) supervisorOnly('messages --with-wait-state');
  const me = flagStr('to') ?? myAddress();
  const all = logObjects('message').sort(byTime);
  const replied = handledMessages();
  let mine = all.filter((m) => m.to === me);
  if (flags.open) mine = mine.filter((m) => !replied.has(m.id) && !['info', 'ruling', 'answer'].includes(m.kind) && !settledByLanding(m));
  mine = mine.slice(-Number(flagStr('tail') ?? 50));
  if (waitState) {
    const { lines, objects } = readLog();
    // the owner's lines the wait counts: not the turns routed to the responder or a session, nor the thread
    // line (new, or a reopen) whose first owner turn at or after it is (kit-104), nor an artifact note's
    // turns and thread lines (the owner hands a note over, with a message)
    const ls = lines.filter((l) => l.by === 'owner' && !typedStamp(l));
    const turnsOf = new Map();
    for (const l of ls) if (l.type === 'turn' && typeof l.thread === 'string') (turnsOf.get(l.thread) ?? turnsOf.set(l.thread, []).get(l.thread)).push(l);
    for (const us of turnsOf.values()) us.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    const opens = (l) => l.type === 'thread' && (l.op === 'new' || (l.op === 'set' && l.status === 'open'));
    const notMine = (r) => r === 'responder' || r === 'session';
    const responders = (l) => l.type === 'turn' ? notMine(l.routed_to) : opens(l) && notMine((turnsOf.get(l.id) ?? []).find((u) => u.at >= l.at)?.routed_to);
    const noted = (l) => ['turn', 'thread'].includes(l.type) && objects.get(l.type === 'turn' ? l.thread : l.id)?.subject?.kind === 'artifact';
    const owner = ls.filter((l) => !responders(l) && !noted(l)).map((l) => ({ k: l.id, at: Date.parse(l.at) }));
    // each thread's subject kind, for the wait's looks to place a turn by
    const threads = Object.fromEntries(logObjects('thread').map((t) => [t.id, typeof t.subject?.kind === 'string' ? t.subject.kind : null]));
    // The other parts each on their own: one that throws says why in its error and takes nothing else
    // with it, so the owner's lines and the messages still wake the wait (each was its own try in the
    // wait before). Tests only: DEVTEAM_TEST_WAIT_STATE_FAIL names parts (recurring, retro, signals) that throw.
    const failing = (process.env.DEVTEAM_TEST && process.env.DEVTEAM_TEST_WAIT_STATE_FAIL ? process.env.DEVTEAM_TEST_WAIT_STATE_FAIL : '').split(',');
    const part = (name, fn, or) => { try { if (failing.includes(name)) throw new Error(`${name} failed (test)`); return fn(); } catch (e) { return { ...or, error: String(e?.message ?? e).slice(0, 200) }; } };
    const recurring_due = part('recurring', () => {
      const rc = recurringRunDue.checks();
      const next = rc.problem ? Infinity : Math.min(Infinity, ...rc.checks.map((x) => Date.parse(x.next)));
      return { next: Number.isFinite(next) ? new Date(next).toISOString() : null, problem: rc.problem ?? null };
    }, { next: null, problem: null });
    const retro_due = part('retro', () => { const rd = retroDue(); return { due: rd.due, reasons: rd.reasons }; }, { due: false, reasons: [] });
    // the signals as the wait scores them; each owed key's payload worked out here (it reads the log),
    // for the SIGNAL_PAYLOADS highest owed keys: the wait wakes on a few an hour, highest first. An owed
    // key carries the ids of its lines since its last answer (every observation of its key, not only the
    // day's slot each source keeps), so a wait knows one whose lines a look said; none past SIGNAL_IDS, or
    // when they don't hold every item the key keeps (a line keyed another way), so the wait wakes (fails open)
    const SIGNAL_PAYLOADS = 50;
    const SIGNAL_IDS = 50;
    const linesOf = new Map();
    for (const o of logObjects('observation')) { let k; try { k = signalKeyOf(o); } catch { continue; } (linesOf.get(k) ?? linesOf.set(k, []).get(k)).push({ id: o.id, at: Date.parse(o.created_at) }); }
    const idsOf = (k) => {
      const after = k.answer.at ? Date.parse(k.answer.at) : -Infinity;
      const ids = (linesOf.get(k.key) ?? []).filter((x) => !(x.at <= after)).map((x) => x.id);
      return ids.length && ids.length <= SIGNAL_IDS && k.items.every((i) => ids.includes(i.id) || !(Date.parse(i.at) > after)) ? { ids } : {};
    };
    const signals = part('signals', () => {
      const w = salienceSettings();
      let paid = 0;
      return { keys: signalState({ w }).keys.map((k) => {
        const thread = k.key.startsWith('thread:') && logGet(k.key.slice(7))?.type === 'thread';
        const pay = k.answer.owed && !thread && paid++ < SIGNAL_PAYLOADS;
        // a record that can't be read takes away a key's context, never its mark (as the wait's report did)
        let payload;
        if (pay) try { payload = { payload: signalPayload(k, w) }; } catch (e) { payload = { payload_error: quoteData(String(e?.message ?? e).slice(0, 200)) }; }
        return { key: k.key, s: k.s, lasting: k.lasting, thread, newest: Math.max(0, ...k.items.map((i) => Date.parse(i.at))), answer: { owed: k.answer.owed, since: k.answer.since ?? null }, explain: { owed: k.explain.owed, since: k.explain.since ?? null }, ...(k.answer.owed ? idsOf(k) : {}), ...payload };
      }) };
    }, { keys: null });
    return json({ messages: mine, owner, threads, recurring_due, retro_due, signals, fleet: hostClaimBody(null).fleet });
  }
  if (flags.json) return json(mine);
  if (!mine.length) return out(flags.open ? 'no open messages' : 'no messages');
  for (const m of mine) out(`${m.created_at} ${m.id} [${m.kind}] from ${m.created_by}${m.re ? ` re ${m.re}` : ''}${m.sha ? ` @ ${m.sha.slice(0, 12)}` : ''}: ${m.text}${selfCheckSkipNote(m)}`);
}

// phase <to> [--task t] [--note n] [--usd x --in n --out n]: a worker's phase change, or a liveness
// ping (same phase). Writes a line only when something changed or the last one is older than 15 min.
export function cmdPhase() {
  const to = positional[0];
  const supervisor = to === 'supervisor';
  if (!supervisor) refuseDisagreeingWriter(); // before a park closes a preview, and before any other phase's words (kit-1851)
  // A planner logs one phase of its own: parked, when it stops for a drain (supervisor.md, Moving the fleet).
  const planner = !supervisor && !currentTicketId() && writerClass(logWriter()) === 'planner' ? logWriter() : null;
  if (planner && to !== 'parked') die(`a planner logs only phase parked (when drained); its sign of life is its messages, commits and plan file`);
  const id = supervisor ? 'supervisor' : planner ?? currentTicketId() ?? die('phase needs DEVTEAM_TICKET or a ticket/<id> branch');
  if (!to) die('usage: phase <starting|spec|plan|contract|build|verify|final-review|awaiting-word|merging|done|blocked|parked> [--task t] [--note n] [--usd x --in n --out n]');
  for (const k of ['usd', 'in', 'out']) if (flags[k] !== undefined && !(Number(flagStr(k)) >= 0)) die(`--${k} must be a number ≥ 0`);
  const prev = logObjects('phase').filter((p) => p.created_by === id).sort(byTime).pop() ?? null;
  const cost = flags.usd !== undefined || flags.in !== undefined || flags.out !== undefined
    ? { usd: flagNum('usd') ?? prev?.usd ?? 0, input_tokens: flagNum('in') ?? prev?.input_tokens ?? 0, output_tokens: flagNum('out') ?? prev?.output_tokens ?? 0 }
    : {};
  if (supervisor) {
    supervisorOnly('phase supervisor');
    if (cost.usd === undefined) die('phase supervisor needs --usd (its cumulative spend)');
    appendLog({ type: 'phase', from: 'supervisor', to: 'supervisor', ...cost }, 'supervisor');
    return out('recorded supervisor cost');
  }
  const task = flagStr('task') ?? prev?.task;
  const changed = !prev || prev.to !== to || prev.task !== task || (cost.usd !== undefined && cost.usd !== prev.usd) || flags.note !== undefined;
  const stale = !prev || Date.now() - Date.parse(prev.created_at) > Math.min(15, loadSettings().stale_after_minutes / 3) * 60000;
  // Parking stops the session's own servers; the records stay for preview start after a resume.
  if (to === 'parked') stopPreviewsOf(id, { keepRecords: true });
  if (!changed && !stale) return out(`phase ${to} (unchanged)`);
  appendLog({ type: 'phase', from: prev?.to ?? null, to, task, note: flagStr('note')?.slice(0, 280), sha: cwdGit(['rev-parse', 'HEAD']) ?? undefined, ...cost }, id);
  out(`phase ${to}${task ? ` ${task}` : ''}`);
  // Waiting with nothing asked looks the same as waiting with a request answered: say so.
  if (['awaiting-word', 'blocked'].includes(to)) {
    const msgs = logObjects('message');
    const replied = handledMessages();
    if (!msgs.some((m) => m.created_by === id && m.to === 'supervisor' && !replied.has(m.id) && !['info', 'ruling', 'answer'].includes(m.kind)))
      warn(`${to} with no open request to the supervisor: send one (--kind review-request for approve-spec, approve-plan or the stage word; merge-request at the end; blocked), since info expects no reply`);
  }
}

// gate <name> [--junit report.xml] -- <command…>: run a gate and record its time, result and tests.
export function cmdGate() {
  refuseDisagreeingWriter(); // before the gate runs: its result could not be logged (kit-1851)
  if (flags.all) return gateAll();
  const name = positional[0];
  if (!name || !rest?.length) die('usage: gate <name> [--junit <report.xml>] -- <command> [args…]   |   gate --all');
  // A gate's name is a short word (test, lint, model-size): a stray shell expansion once recorded
  // node's help text as hundreds of "gates".
  if (!GATE_NAME.test(name)) die(`gate name "${name.slice(0, 60)}" must be a short lowercase word or words joined by hyphens (test, lint, model-size)`);
  // a command run through sh -c names validate inside its one string, which graphGate reads too
  const graph0 = graphGateRun(name, rest, cwdRepo() ?? repo('home')) ? graphState(graphScope(null, true)) : undefined;
  const started = Date.now();
  const gp = gentlePlan();
  const argv = gentleFlags(gp, rest);
  let ok = true;
  try {
    execFileSync(...gentleArgv(gp, argv[0], argv.slice(1)), { stdio: 'inherit', env: process.env });
  } catch {
    ok = false;
  }
  const ran = gentleFields(gp, argv !== rest);
  const tests = readJunit(flagStr('junit'));
  const ms = Date.now() - started;
  Object.assign(ran, graphField(graph0));
  appendLog({ type: 'gate', gate: name, ok, ms, ...repoField(cwdRepo()), sha: cwdGit(['rev-parse', 'HEAD']) ?? undefined, dirty: cwdGit(['status', '--porcelain']) ? true : undefined, tests_total: tests.length, tests: keepTests(tests), ...ran });
  process.stderr.write(`devteam: gate ${name} ${ok ? 'passed' : 'FAILED'} in ${(ms / 1000).toFixed(1)}s\n`);
  process.exit(ok ? 0 : 1);
}

// test-proof [--ticket <id>] [--gate <name>] [-- <command…>]: run the tests as `gate` does, and keep
// evidence a reviewer can cite instead of rerunning them (worker.md §6, Test proofs). With no command
// it runs the settings' gate (test by default; main's committed settings, home's or the link's) as
// merge does: `sh -c <its command>` at the checkout's root, with gateEnv for the ticket. Only the test
// gate's run is a full proof; another gate's, or a command named here (run in the caller's folder),
// is partial, of that command only. It keeps the command's stdout whole beside a record of the gate, the command as run,
// the commit and tree it ran at (or, on a dirty tree, a hash of the uncommitted change), Node's
// version, when it started and ended, its exit code, the counts read from its TAP and the output's
// sha256, and logs the run as a gate line whose proof field is the sha256 of that whole record, so
// an edit to any field of it is caught. HEAD and the tree are read again after the run: a change
// while it ran makes the proof dirty. A records-in-home ticket's proof runs in its repo's checkout,
// records that repo's commit, and is kept in home's checkout of ticket/<id> (records-<id>, or a
// reviewer's <review worktree>-records). Evidence, not a gate: CI and merge's gates still run.
// test-proof verify [<id>] [--sha <code head>] [--records <home sha>] [--json]: each proof committed
// at the records head, judged against the code head: current (tested its code), stale, dirty or
// broken; passed, failed or inconclusive; full or partial. A current proof
// is superseded by a newer run of its command at the same code that disagrees (the log's runs
// counted, committed or not). Exit 0 only when a current, full proof passed, is not superseded, and
// none is broken; it prints the line a review record cites it by.
export const PROOF_FILE = /^(\d{8}T\d{9}Z)-([0-9a-f]{12})\.json$/;
export const proofStamp = (iso) => String(iso ?? '').replace(/[-:]/g, '').replace('.', '');
export const TAP_COUNTS = ['tests', 'pass', 'fail', 'skip', 'todo', 'cancelled', 'from'];
// pass, fail and skip from a TAP stream: node's summary blocks (# tests n, # pass n, …; summed over
// every block a runner printed), else the test points at the top level; from says which (none: no
// TAP at all). A summary block is a run of "# <word> <number>" lines holding both a tests and a pass
// line, so a test that prints "pass 5" (the TAP reporter shows it as a lone "# pass 5") adds nothing;
// one that prints a whole block of its own still can, and only adds (a fail is never hidden).
export function tapCounts(text) {
  const c = { tests: 0, pass: 0, fail: 0, skip: 0, todo: 0, cancelled: 0 };
  let from = 'none';
  const blocks = [];
  let block = null;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^# ([a-z_]+) (\d+(?:\.\d+)?)[ \t]*$/);
    if (!m) { block = null; continue; }
    if (!block) blocks.push((block = new Map()));
    if (!block.has(m[1])) block.set(m[1], Number(m[2]));
  }
  for (const b of blocks.filter((x) => x.has('tests') && x.has('pass'))) {
    from = 'summary';
    for (const k of ['tests', 'pass', 'fail', 'skipped', 'todo', 'cancelled']) if (Number.isInteger(b.get(k))) c[k === 'skipped' ? 'skip' : k] += b.get(k);
  }
  if (from === 'none') {
    for (const m of text.matchAll(/^(not ok|ok)\b.*$/gm)) {
      from = 'points';
      c.tests++;
      if (/#\s*skip\b/i.test(m[0])) c.skip++;
      else if (/#\s*todo\b/i.test(m[0])) c.todo++;
      else c[m[1] === 'ok' ? 'pass' : 'fail']++;
    }
  }
  return { ...c, from };
}
// JSON with its keys sorted at every depth: the bytes a proof record's hash is taken over.
export const canonJson = (v) => (Array.isArray(v) ? `[${v.map(canonJson).join(',')}]` : isObj(v) ? `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonJson(v[k])}`).join(',')}}` : JSON.stringify(v ?? null));
// What the gate line's proof field binds: every field of the record (the output's sha256 among
// them) but log, the id of that line itself.
export const proofHash = (p) => sha256(canonJson(Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'log'))));
// What makes two runs "the same command": the argv as run and the folder it ran in (relative to the
// checkout's root). A proof's gate line carries it as proof_cmd, so a run whose record was never
// committed (or was deleted) still counts against a pass of the same command at the same code.
export const proofRunKey = (command, cwd) => sha256(canonJson({ command, cwd }));
// passed: exit 0, TAP, no failed or cancelled test, at least one pass; failed; inconclusive: exit 0
// with no TAP or nothing passing
export const proofResult = (exit, counts) => (exit !== 0 || counts.fail > 0 || counts.cancelled > 0 ? 'failed' : counts.from === 'none' || counts.pass === 0 ? 'inconclusive' : 'passed');
// The one gate merge runs as the full suite: a proof of any other gate is partial
export const FULL_GATE = 'test';
// The gates a full proof is held to: main's committed settings (a ticket can't change them), home's
// gates or the link's.
export function proofGates(R) {
  const s = committedComponents();
  if (R.name === 'home') return s.gates ?? {};
  const l = ownEntry(s.links, R.name);
  return LINK_KINDS[l?.kind]?.effectiveSettings(l, s)?.gates ?? {};
}
export const gateCmd = (spec) => (typeof spec === 'string' ? spec : isObj(spec) && typeof spec.cmd === 'string' ? spec.cmd : null);
// A file at a commit of R, as bytes (an output's hash is over its bytes); null when it isn't there.
export const showBytes = (R, rev, file) => { const r = spawnSync('git', ['show', `${rev}:${file}`], { cwd: R.root, maxBuffer: 1 << 30 }); return r.status === 0 ? r.stdout : null; };
// Where a ticket's proofs are: the repo of its code (codeR), the repo and folder its records are in
// (recR, dir: home's for records in home), and the folder left out of "the code" (its reviews/,
// under records in repo). run: also where to write them (writeRoot), refusing a checkout that isn't
// the code's, since the proof records this checkout's commit. Else the heads verify judges: the code
// head (--sha; this checkout's HEAD when it is the code's; else the code repo's ticket/<id>) and the
// records head (the same, under records in repo; else --records, a reviewer's records checkout
// beside this one, or home's ticket/<id>).
export function proofPlace(id, { run = false } = {}) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id ?? '')) die('test-proof: name the ticket (--ticket <id>, or run it in the ticket\'s worktree)');
  if (!tickets().has(id)) die(`test-proof: no ticket ${id} (devteam.mjs ticket show ${id})`);
  const codeR = repoOfTicketId(id);
  const here = cwdRepo();
  const inHome = recordsInHomeId(id);
  const recR = inHome ? repo('home') : codeR;
  const dir = `${recR.projectRel}/tickets/${id}/reviews/proofs`;
  const ctx = { id, codeR, recR, inHome, dir, codeExclude: inHome ? null : dir.replace(/\/proofs$/, '') };
  const paired = `${repoRoot}-records`;
  const isHomeCheckout = (p) => fs.existsSync(p) && realPath(commonOf(p) ?? '') === realPath(commonDir ?? '');
  if (run) {
    if (here?.name !== codeR.name) {
      die(inHome && here?.name === 'home'
        ? `test-proof: ${id}'s code is in ${codeR.name} and its records in home: run it in ${codeR.name}'s checkout of ticket/${id}, and the proof is kept in home's checkout of its records (${recordsWorktreePath(id)}); run here, it would prove home's commit, not the code`
        : `test-proof: ${id}'s code is in ${codeR.name}: run it in ${codeR.name}'s checkout of ticket/${id}, not in ${here ? `${here.name}'s` : 'this folder'}`);
    }
    if (!inHome) return { ...ctx, writeRoot: repoRoot };
    // a reviewer's records checkout beside its review worktree, else the worker's records-<id>
    const own = recordsWorktreePath(id);
    const writeRoot = isHomeCheckout(paired) ? paired : !path.basename(repoRoot).startsWith('review-') && isHomeCheckout(own) ? own : null;
    if (!writeRoot) die(`test-proof: ${id} keeps its records in home and there is no checkout of home's ticket/${id} to keep the proof in (${own}, or a review worktree's -records checkout)`);
    return { ...ctx, writeRoot };
  }
  const shaArg = flagStr('sha');
  const branchHead = (R) => { const ref = R.ticketBranchRef(id); return ref ? R.resolveCommit(ref) : null; };
  const codeHead = shaArg ? codeR.resolveCommit(shaArg) : here?.name === codeR.name ? cwdGit(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']) : branchHead(codeR);
  if (!codeHead) die(`test-proof verify: ${shaArg ? `commit ${shaArg} not found` : `no head for ${id}`}${codeR.name === 'home' ? '' : ` in ${codeR.name}`}`);
  if (!inHome) return { ...ctx, codeHead, recHead: codeHead };
  const recArg = flagStr('records');
  const recHead = recArg ? resolveCommit(recArg)
    : here?.name === codeR.name && isHomeCheckout(paired) ? git(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], paired)
      : (homeRecordsRef(id) ? resolveCommit(homeRecordsRef(id)) : null);
  if (!recHead) die(`test-proof verify: ${recArg ? `records commit ${recArg} not found in home` : `no records for ${id} in home (home's ticket/${id})`}`);
  return { ...ctx, codeHead, recHead };
}
// What the tree held beyond its commit, the excluded folder aside: null when clean, else the sha256
// of the uncommitted diff and the untracked files' names and bytes.
export function dirtyHash(exclude) {
  const run = (args) => spawnSync('git', args, { cwd: repoRoot, maxBuffer: 1 << 30 });
  const spec = ['--', '.', ...(exclude ? [`:(exclude)${exclude}`] : [])];
  const status = run(['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all', ...spec]).stdout?.toString() ?? '';
  // a tracked file marked skip-worktree (S) or assume-unchanged (lowercase) is hidden from status and
  // diff alike: whether it changed can't be seen, so its being marked makes the tree dirty
  const hidden = (run(['ls-files', '-v', '-z', ...spec]).stdout?.toString() ?? '').split('\0').filter((l) => /^(?:[a-z]|S) /.test(l)).map((l) => l.slice(2));
  if (!status.trim() && !hidden.length) return null;
  const h = crypto.createHash('sha256').update(run(['diff', '--binary', 'HEAD', ...spec]).stdout ?? '');
  for (const f of run(['ls-files', '-z', '--others', '--exclude-standard', ...spec]).stdout.toString().split('\0').filter(Boolean)) {
    h.update(`\0${f}\0`);
    try { h.update(fs.readFileSync(path.join(repoRoot, f))); } catch { /* gone, or a folder: its name is counted */ }
  }
  for (const f of hidden) {
    h.update(`\0hidden\0${f}\0`);
    try { h.update(fs.readFileSync(path.join(repoRoot, f))); } catch { /* gone: its name is counted */ }
  }
  return h.digest('hex');
}
export function cmdTestProof() {
  if (positional[0] === 'verify') return testProofVerify();
  refuseDisagreeingWriter(); // before the tests run: the run could not be logged (kit-1851)
  const usage = 'usage: test-proof [--ticket <id>] [--gate <name>] [-- <test command…>]   |   test-proof verify [<id>] [--sha s] [--records s] [--json]';
  if (positional.length) die(usage);
  const id = flagStr('ticket') ?? currentTicketId();
  const ctx = proofPlace(id, { run: true });
  const gateName = flagStr('gate') ?? 'test';
  if (!GATE_NAME.test(gateName)) die(`gate name "${gateName.slice(0, 60)}" must be a short lowercase word or words joined by hyphens (test, lint, model-size)`);
  const configured = gateCmd(proofGates(ctx.codeR)[gateName]);
  const gp = gentlePlan();
  // A gate's own command runs as merge runs it: sh -c, at the checkout's root, with the env merge
  // gives a ticket's gates. Only the test gate's is the full suite; any other gate's, or a command
  // named here, is partial.
  const asGate = !rest?.length;
  const scope = asGate && gateName === FULL_GATE ? 'full' : 'partial';
  if (asGate && !configured) die(`test-proof: no ${gateName} gate in ${ctx.codeR.name === 'home' ? 'settings' : `links.${ctx.codeR.name}.gates`} on main to run${gateName === FULL_GATE ? ' as the full suite' : ''}; name a command (test-proof -- <cmd>) for a partial proof, or another gate with --gate`);
  const argv = asGate ? ['sh', '-c', configured] : gentleFlags(gp, rest);
  const runIn = asGate ? repoRoot : process.cwd();
  const cwd = path.relative(realPath(repoRoot), realPath(runIn)).split(path.sep).join('/') || '.';
  const sha = cwdGit(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
  if (!sha) die('test-proof: this checkout has no commit to prove');
  const tree = cwdGit(['rev-parse', 'HEAD^{tree}']);
  const diff = dirtyHash(ctx.codeExclude);
  const by = logWriter();
  const graph0 = graphGateRun(gateName, argv, ctx.codeR) ? graphState(graphScope(asGate ? id : null, true)) : undefined;
  const started = new Date();
  const chunks = [];
  return new Promise((resolve) => {
    const child = spawn(...gentleArgv(gp, argv[0], argv.slice(1)), { cwd: runIn, stdio: ['inherit', 'pipe', 'inherit'], env: asGate ? gateEnv(id, ctx.codeR) : process.env });
    child.stdout.on('data', (d) => { chunks.push(d); process.stdout.write(d); });
    let failed = null;
    child.on('error', (e) => { failed = e; });
    child.on('close', (code, signal) => {
      const ended = new Date();
      const output = Buffer.concat(chunks);
      const exit = failed ? 127 : (code ?? 128);
      const counts = tapCounts(output.toString('utf8'));
      // the tree and HEAD again: a run that moved HEAD or left the tree changed tested no commit
      const changed = cwdGit(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']) !== sha || dirtyHash(ctx.codeExclude) !== diff;
      const dirty = !!diff || changed;
      const base = `${proofStamp(started.toISOString())}-${sha.slice(0, 12)}`;
      const record = {
        v: 1, ticket: id, ...repoField(ctx.codeR), gate: gateName, scope, command: argv, cwd, sha, tree, dirty, ...(diff ? { diff_sha256: diff } : {}), ...(changed ? { changed_during_run: true } : {}),
        node: process.version, started: started.toISOString(), ended: ended.toISOString(), exit_code: exit, ...(signal ? { signal } : {}),
        counts, output: `${base}.tap`, output_sha256: sha256(output), output_bytes: output.length, by,
      };
      const line = appendLog({ type: 'gate', gate: gateName, ok: exit === 0, ms: ended - started, ...repoField(ctx.codeR), sha, dirty: dirty || undefined, tests_total: counts.tests, tests: [], proof: proofHash(record), proof_cmd: proofRunKey(argv, cwd), proof_passed: proofResult(exit, counts) === 'passed', ...gentleFields(gp, !asGate && argv !== rest), ...graphField(graph0) }, by);
      record.log = line.id;
      const abs = path.join(ctx.writeRoot, ctx.dir);
      fs.mkdirSync(abs, { recursive: true });
      fs.writeFileSync(path.join(abs, `${base}.tap`), output);
      fs.writeFileSync(path.join(abs, `${base}.json`), `${JSON.stringify(record, null, 2)}\n`);
      const where = ctx.writeRoot === repoRoot ? `${ctx.dir}/${base}.json` : path.join(abs, `${base}.json`);
      process.stderr.write(`devteam: ${scope} test proof ${where}: exit ${exit}, ${counts.pass} pass, ${counts.fail} fail, ${counts.skip} skip${counts.from === 'none' ? ' (no TAP in its output: inconclusive)' : ''} at ${sha.slice(0, 12)}${changed ? '; HEAD or the tree changed while it ran (a dirty proof is never current)' : diff ? ' with uncommitted changes (a dirty proof is never current)' : ''}; commit both files${ctx.inHome ? ` in ${ctx.writeRoot}` : ''} to cite it\n`);
      process.exitCode = exit === 0 ? 0 : 1;
      resolve();
    });
  });
}
// A proof record's own consistency, as read by read(file) → bytes: { why } when it is broken (its
// name, output, counts or log line don't match what it says; the record edited since the run),
// else { p, counts }. verdictHolds asks it of a proof added after a verdict too. landedOnly: the log
// read is only what has landed on main (check-pr on a forge's CI, supervisor.md), so a run missing
// from it is not yet checkable there, not broken: { p, counts, unlanded } (merge, on the box, reads
// the live log and still holds it to its line).
export function proofProblem(id, file, read, { landedOnly = false } = {}) {
  const name = file.match(PROOF_FILE);
  if (!name) return { why: 'not a proof file name' };
  let p = null;
  try { p = JSON.parse(read(file)?.toString('utf8') ?? 'null'); } catch { /* broken below */ }
  if (!isObj(p)) return { why: 'not a JSON proof record' };
  const bad = (why) => ({ why, p });
  if (p.ticket !== id) return bad(`it is ${p.ticket}'s proof, not ${id}'s`);
  if (!FULL_SHA.test(p.sha ?? '') || p.sha.slice(0, 12) !== name[2]) return bad('its sha does not match its file name');
  if (proofStamp(p.started) !== name[1]) return bad('its start time does not match its file name');
  if (p.output !== file.replace(/\.json$/, '.tap')) return bad('its output file is not the .tap beside it');
  const output = read(p.output);
  if (output === null) return bad(`${p.output} is not committed beside it`);
  if (sha256(output) !== p.output_sha256) return bad(`${p.output} was changed after the run (its sha256 differs from the record's)`);
  const counts = tapCounts(output.toString('utf8'));
  if (TAP_COUNTS.some((k) => counts[k] !== p.counts?.[k])) return bad(`its counts don't match its output (the output says ${counts.pass} pass, ${counts.fail} fail, ${counts.skip} skip)`);
  if (!Number.isInteger(p.exit_code)) return bad('no exit code');
  if (!Array.isArray(p.command) || !p.command.length || p.command.some((a) => typeof a !== 'string')) return bad('no command');
  const g = (readLog().byType.get('gate') ?? []).find((l) => l.id === p.log);
  if (!g && landedOnly && typeof p.log === 'string') return { p, counts, unlanded: true };
  if (!g) return bad(`its run (${p.log ?? 'none named'}) is not in the log this checkout reads: the kit did not record it here (where only the landed log is read, a forge's CI, it may not have landed yet)`);
  if (g.proof !== proofHash(p) || (g.proof_cmd !== undefined && g.proof_cmd !== proofRunKey(p.command, p.cwd)) || g.sha !== p.sha || g.ok !== (p.exit_code === 0) || g.created_by !== p.by || g.gate !== p.gate || (g.repo ?? null) !== (p.repo ?? null)) return bad(`its log line ${p.log} records a different run: the record was written or edited by hand (its log line binds every field)`);
  return { p, counts };
}
// Whether a commit holds the same code as the head: 'same' when nothing differs between them but this
// ticket's review records and proofs, 'changed', or 'missing' (not in this clone). Kept per process
// for each head and commit, so a check-ticket judging many cites asks git once a commit.
export const codeSinceMemo = new Map();
export const codeSinceKey = (ctx, sha) => `${ctx.codeR.name}\0${ctx.codeHead}\0${ctx.codeExclude ?? ''}\0${sha}`;
export const codeSinceSpec = (ctx) => ['--', '.', ...(ctx.codeExclude ? [`:(exclude)${ctx.codeExclude}`] : [])];
// tests only: each commit git is asked about, and each git call that asks
export const proofTrace = (l) => { if (process.env.DEVTEAM_TEST_PROOF_TRACE) process.stderr.write(`${l}\n`); };
export function codeSince(ctx, sha) {
  if (sha === ctx.codeHead) return 'same';
  if (!FULL_SHA.test(sha ?? '')) return 'missing';
  const k = codeSinceKey(ctx, sha);
  if (!codeSinceMemo.has(k)) {
    proofTrace(`proof code probe ${sha}`);
    proofTrace('proof code git one');
    codeSinceMemo.set(k, ctx.codeR.git(['cat-file', '-e', `${sha}^{commit}`]) === null ? 'missing'
      : ctx.codeR.git(['diff', '--quiet', sha, ctx.codeHead, ...codeSinceSpec(ctx)]) !== null ? 'same' : 'changed');
  }
  return codeSinceMemo.get(k);
}
// codeSince for many commits at once, in two git calls whatever their number (the log's runs of
// other tickets at their own commits can be hundreds): which are in this clone (cat-file
// --batch-check, a line per commit in order), then which of those differ from the head under the
// same pathspec (diff-tree --stdin prints a pair's first commit only when something differs). A
// call that fails leaves its commits unknown, for codeSince to ask one by one.
export function codeSinceAll(ctx, shas) {
  const ask = [...new Set(shas)].filter((s) => s !== ctx.codeHead && FULL_SHA.test(s ?? '') && !codeSinceMemo.has(codeSinceKey(ctx, s)));
  if (!ask.length || !FULL_SHA.test(ctx.codeHead ?? '')) return;
  for (const s of ask) proofTrace(`proof code probe ${s}`);
  const run = (args, input) => { proofTrace(`proof code git ${args[0]} ${input.split('\n').length - 1}`); return spawnSync('git', args, { cwd: ctx.codeR.root, input, encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'ignore'] }); };
  const have = run(['cat-file', '--batch-check=%(objecttype)'], ask.map((s) => `${s}^{commit}\n`).join(''));
  const types = have.status === 0 ? (have.stdout ?? '').split('\n') : [];
  if (types.length < ask.length) return;
  const here = ask.filter((s, i) => types[i] === 'commit');
  for (const [i, s] of ask.entries()) if (types[i] !== 'commit') codeSinceMemo.set(codeSinceKey(ctx, s), 'missing');
  if (!here.length) return;
  const d = run(['diff-tree', '--stdin', '-r', '--name-only', ...codeSinceSpec(ctx)], here.map((s) => `${s} ${ctx.codeHead}\n`).join(''));
  if (d.status !== 0) return;
  const changed = new Set((d.stdout ?? '').split('\n'));
  for (const s of here) codeSinceMemo.set(codeSinceKey(ctx, s), changed.has(s) ? 'changed' : 'same');
}
// One proof judged: its own consistency first, then whether the code head is the code it tested,
// what it showed (passed: exit 0, TAP, no failure or cancellation, at least one pass; failed;
// inconclusive: exit 0 with no TAP or nothing passing), and whether it is of the full suite (the
// gate's command on main now, run by test-proof itself) or partial.
export function judgeProof(ctx, file) {
  const read = (f) => showBytes(ctx.recR, ctx.recHead, `${ctx.dir}/${f}`);
  const raw = read(file);
  const json_sha256 = raw ? sha256(raw) : null;
  const c = proofProblem(ctx.id, file, read, { landedOnly: !!ctx.forge });
  if (c.why) return { file, json_sha256, status: 'broken', why: c.why, ...(c.p ? { sha: c.p.sha, exit_code: c.p.exit_code, counts: c.p.counts } : {}) };
  const { p, counts } = c;
  const result = proofResult(p.exit_code, counts);
  // full: the test gate's command on main now, run by test-proof itself at the checkout's root
  const configured = gateCmd(proofGates(ctx.codeR)[FULL_GATE]);
  const full = p.scope === 'full' && p.gate === FULL_GATE && p.cwd === '.' && !!configured && p.command.length === 3 && p.command[0] === 'sh' && p.command[1] === '-c' && p.command[2] === configured;
  const scopeWhy = p.scope !== 'full' || full ? null
    : p.gate !== FULL_GATE ? `the ${p.gate} gate is not the full suite: merge runs the ${FULL_GATE} gate as that`
      : p.cwd !== '.' ? `run in ${p.cwd ?? 'an unrecorded folder'}, not at the checkout's root as merge runs it`
        : configured ? `the ${FULL_GATE} gate's command on main is now \`${configured}\`` : `there is no ${FULL_GATE} gate on main now`;
  const view = {
    file, json_sha256, sha: p.sha, ...(p.repo ? { repo: p.repo } : {}), gate: p.gate, scope: full ? 'full' : 'partial', result, exit_code: p.exit_code, counts, command: p.command, cwd: p.cwd, node: p.node, started: p.started, ended: p.ended, by: p.by, log: p.log,
    ...(scopeWhy ? { scope_why: scopeWhy } : {}),
    ...(c.unlanded ? { unverified: `its run (${p.log}) is not in the landed log, which is all a forge's CI reads: unverifiable there until the log lands (log-sync, then merge --chore log); check-ticket and merge, on the box, read the live log and fail it if it is missing there` } : {}),
  };
  if ((p.repo ?? 'home') !== ctx.codeR.name) return { ...view, status: 'broken', why: `it proves ${p.repo ?? 'home'}'s code, and ${ctx.id}'s is in ${ctx.codeR.name}` };
  if (p.dirty) return { ...view, status: 'dirty', why: p.changed_during_run ? 'HEAD or the tree changed while it ran: no commit names what it tested' : `run with uncommitted changes (diff ${String(p.diff_sha256).slice(0, 12)}): no commit names what it tested` };
  if (p.sha === ctx.codeHead) return { ...view, status: 'current' };
  const code = codeSince(ctx, p.sha);
  if (code === 'missing') return { ...view, status: 'stale', why: `${p.sha.slice(0, 12)} is not in this clone` };
  return code === 'same' ? { ...view, status: 'current', why: `tested ${p.sha.slice(0, 12)}; only review records changed since` } : { ...view, status: 'stale', why: `tested ${p.sha.slice(0, 12)}; the code changed since` };
}
// Every proof committed at the records head, judged. A current proof is superseded by a newer run
// of the same command (proofRunKey: argv and folder) at the same code that did not agree with it: a
// pass by a newer run that did not pass (failed or inconclusive), a failure by a newer pass. A newer
// run that agrees supersedes nothing (a second reviewer's pass, a worker's rerun). The runs are the
// committed proofs and every proof-bearing gate line in the log for this repo and command, committed
// or not and whoever wrote it, so a failing run whose files were thrown away or deleted still counts
// (a dirty run tested no commit, and counts for nothing). A committed proof is ordered by its ended,
// a log-only run by its line's created_at (written after the run), so a run that ended just before a
// pass can count as newer when only its line is left: that fails closed. Citable: current, not
// superseded, passed and full. ok: one is citable and none is broken.
export function proofVerdict(ctx) {
  const files = (ctx.recR.git(['ls-tree', '--name-only', `${ctx.recHead}:${ctx.dir}`]) ?? '').split('\n').filter((f) => PROOF_FILE.test(f)).sort();
  const proofs = files.map((f) => judgeProof(ctx, f));
  const runs = proofs.filter((p) => p.status === 'current').map((p) => ({ key: proofRunKey(p.command, p.cwd), at: p.ended, passed: p.result === 'passed', name: p.file, log: p.log }));
  // per command, the oldest current proof's end: a log run of another command, or no newer than
  // that, can supersede nothing, so git is asked only about recent runs of a proven command
  const since = new Map();
  for (const r of runs) if (typeof r.at === 'string' && !(since.get(r.key) <= r.at)) since.set(r.key, r.at);
  const seen = new Set(proofs.map((p) => p.log).filter(Boolean));
  const recent = (readLog().byType.get('gate') ?? []).filter((l) => l.proof && l.proof_cmd && !seen.has(l.id) && !l.dirty && (l.repo ?? 'home') === ctx.codeR.name
    && since.has(l.proof_cmd) && typeof l.created_at === 'string' && l.created_at > since.get(l.proof_cmd));
  // every ticket's full proof runs the same command, so other tickets' recent runs pass the filter
  // above: their commits are asked about together, not one git call each
  codeSinceAll(ctx, recent.map((l) => l.sha));
  for (const l of recent) {
    if (codeSince(ctx, l.sha) !== 'same') continue;
    runs.push({ key: l.proof_cmd, at: l.created_at, passed: l.proof_passed === true, name: `run ${l.id} (in the log; its proof is not committed here)`, log: l.id });
  }
  for (const p of proofs) {
    if (p.status !== 'current') { p.citable = false; continue; }
    const key = proofRunKey(p.command, p.cwd);
    const passed = p.result === 'passed';
    const n = runs.filter((r) => r.key === key && r.log !== p.log && typeof r.at === 'string' && r.at > String(p.ended) && r.passed !== passed).sort((a, b) => String(a.at).localeCompare(String(b.at))).pop();
    if (n) p.superseded_by = n.name;
    p.citable = !p.superseded_by && passed && p.scope === 'full';
  }
  return { proofs, ok: proofs.some((p) => p.citable) && !proofs.some((p) => p.status === 'broken') };
}
// The line a review record cites a proof by: its file and the sha256 of its bytes, the gate and
// command it ran, and the code head it is current at (quality.md §3).
export const proofCiteLine = (p, head) => `- Test proof: ${p.file} sha256:${p.json_sha256} (gate ${p.gate}: \`${p.command.join(' ')}\`) current at ${head}`;
export function testProofVerify() {
  const id = positional[1] ?? flagStr('ticket') ?? currentTicketId();
  const ctx = proofPlace(id);
  const { proofs, ok } = proofVerdict(ctx);
  const head = ctx.codeHead;
  if (flags.json) out(JSON.stringify({ ticket: id, head, ...(ctx.inHome ? { records: ctx.recHead } : {}), ok, proofs, ...(ok ? { cite: proofs.filter((p) => p.citable).map((p) => proofCiteLine(p, head)) } : {}) }, null, 2));
  else {
    if (!proofs.length) out(`no test proof for ${id} committed at ${ctx.recHead.slice(0, 12)}${ctx.inHome ? ' (home)' : ''} (${ctx.dir}/)`);
    for (const p of proofs) {
      const what = p.status === 'broken' ? '' : `${p.result === 'passed' ? 'passed' : p.result === 'failed' ? `FAILED (exit ${p.exit_code})` : 'inconclusive'} ${p.scope} ${p.counts.pass} pass ${p.counts.fail} fail ${p.counts.skip} skip  `;
      const why = [p.why, p.scope_why, p.superseded_by ? `superseded by the newer ${p.superseded_by}` : null, p.result === 'inconclusive' ? 'exit 0 with no TAP or nothing passing proves no test ran' : null].filter(Boolean).join('; ');
      out(`${p.status.padEnd(7)} ${what}${p.file}${p.command ? `  gate ${p.gate}: \`${p.command.join(' ')}\` on node ${p.node}, ${p.started}` : ''}${why ? `\n        ${why}` : ''}`);
    }
    if (ok) {
      out(`a current, full proof passed at ${head.slice(0, 12)}; a final reviewer cites it in its record with this line, and still runs at least one test command itself (quality.md §3); CI still runs at merge:`);
      for (const p of proofs.filter((x) => x.citable)) out(`  ${proofCiteLine(p, head)}`);
    } else out(`no citable proof at ${head.slice(0, 12)}${proofs.some((p) => p.status === 'broken') ? ', and a broken one is committed' : ''}: run the full suite (devteam.mjs test-proof, no command) and commit its proof`);
  }
  if (!ok) process.exitCode = 1;
}
// A gate line run in a repo link's checkout names that repo; home's carry no field, as before.
export const repoField = (R) => (R && R.name !== 'home' ? { repo: R.name } : {});
// Run every gate in the settings here, as merge would, and print which pass. Run once at adoption
// on main: a gate that fails there goes on in ratchet mode or gets a chore ticket (quality.md §2).
// "Here" is the repo of this checkout: in a repo link's, that repo's gates and DEVTEAM_MAIN, never
// home's.
export function gateAll() {
  const R = cwdRepo() ?? repo('home');
  const gates = Object.entries(R.settings.gates ?? {});
  if (!gates.length) die(R.name === 'home' ? 'no gates in settings' : `no gates for ${R.name} in settings (links.${R.name}.gates)`);
  const rows = [];
  for (const [name, spec] of gates) {
    const cmd = typeof spec === 'string' ? spec : spec.cmd;
    const graph0 = graphGate(spec) ? graphState(graphScope(null, true)) : undefined;
    const started = Date.now();
    const gp = gentlePlan();
    let ok = true;
    try { execFileSync(...gentleArgv(gp, 'sh', ['-c', cmd]), { stdio: ['ignore', 'ignore', 'inherit'], env: gateEnv(null, R) }); } catch { ok = false; }
    const ms = Date.now() - started;
    appendLog({ type: 'gate', gate: name, ok, ms, ...repoField(R), sha: cwdGit(['rev-parse', 'HEAD']) ?? undefined, tests_total: 0, tests: [], ...gentleFields(gp), ...graphField(graph0) });
    rows.push({ name, ok, ms, mode: spec.mode ?? 'enforced' });
    out(`${ok ? 'pass' : 'FAIL'}  ${name.padEnd(20)} ${(ms / 1000).toFixed(1)}s  ${spec.mode ?? 'enforced'}`);
  }
  const bad = rows.filter((r) => !r.ok && r.mode !== 'ratchet');
  if (bad.length) { out(`\n${bad.length} enforced gate(s) fail here: fix the toolchain, set "mode": "ratchet", or open a chore ticket for each`); process.exit(1); }
}

// --- every ask of the owner is an Inbox question ---
//
// The owner looks at the Inbox, not at a pane or a thread's scrollback: an ask that lives only in
// words gets forgotten. ownerAsks(text) reads words written to the owner (a reply in a thread, the
// supervisor's own message in its window) for the things they ask: a line that ends in a question
// mark, and each item listed under a lead line such as "Waiting on you:" or "Open questions for
// you:". Code blocks and quoted lines are left out. An ask that names a q-… id of a question in the
// log is filed: it points at its Inbox question. On a line ending in a question mark the ask is its
// last sentence, so an id earlier in the line files nothing after it. What's left are asks only the
// words hold.
export const OWNER_ASK_QID = /\bq-\d{8}-\d{6,9}(-[a-z0-9]+)*\b/g;
// an id as written may run on into its writer's name (q-…-supervisor) or not: the longest that is one
export const isLoggedQuestion = (id) => { for (let p = id.split('-'); p.length >= 3; p.pop()) if (logGet(p.join('-'))?.type === 'question') return true; return false; };
export const OWNER_ASK_LEAD = /\b(waiting on you|(open |pending )?questions? for you|for you to (decide|answer|do|check)|needs? (from )?you|from you:|your (call|answer|decision)s?)\b/i;
export function ownerAsks(text, isQuestion = isLoggedQuestion) {
  const asks = [];
  let fence = false;
  let listed = false;
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trim();
    if (/^(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (fence || line.startsWith('>')) continue;
    if (!line) { listed = false; continue; }
    const item = /^([-*•]|\d+[.)])\s+/.test(line);
    if (!item) listed = OWNER_ASK_LEAD.test(line) && /:\s*$/.test(line);
    const words = line.replace(/^([-*•]|\d+[.)])\s+/, '');
    const asked = /\?[\s"'”’)*_\]]*$/.test(words);
    const asking = asked || (item && listed);
    const ask = asked ? words.split(/(?<=[.!?])\s+(?=\S)/).pop() : words;
    if (asking && !(OWNER_ASK_LEAD.test(line) && /:\s*$/.test(line))) asks.push({ line: words, filed: (ask.match(OWNER_ASK_QID) ?? []).some((id) => isQuestion(id)) });
  }
  return asks;
}
// The asks in text that point at no Inbox question. A reply that shows questions (--refs
// question:<id>, ids its words don't already name) covers that many of them, in order: "Ship it?"
// with --refs question:q-… is that question asked in the thread.
export function unfiledOwnerAsks(text, shown = []) {
  const named = shown.filter((q) => !String(text ?? '').includes(q));
  return ownerAsks(text).filter((a) => !a.filed).slice(named.length).map((a) => a.line);
}
export const UNFILED_ASKS_WHY = 'the owner answers in the Inbox and can lose an ask that lives only in words (supervisor.md §6, Every ask is an Inbox question)';
// The process each session's agent runs in, for sessionBounds (kit-2279): one empty file an agent,
// run/agent/pids/<session>.<pid>.<start>, written by the agent's own session-start hook (agentHook)
// through agent-here. The hook's shell is started by the agent, so its $PPID is the agent, never a
// launcher that started it. Every report is kept while its process lives, so an agent that starts
// itself again under itself has both, and no two reports write one file. Nothing is written for a
// process that can't be shown to be the agent: unreadable, not what started the hook's shell, without a terminal
// (a harness's shared server, which runs many sessions' commands), or another than Claude Code itself
// names (CLAUDE_PID).
export const agentRecord = {
  dir: (run) => path.join(run, 'agent', 'pids'),
  name: /^([A-Za-z0-9][A-Za-z0-9_-]*)\.(\d+)\.(\d+)$/,
  // that start of a session's own agent: its policy file, or Codex's hook, on the command line
  carries: (words, name) => !!words?.some((w, i) => (w.endsWith(`/agent/${name}-claude.json`) && (words[i - 1] === '--settings' || w.startsWith('--settings='))) || (w.startsWith('hooks.SessionStart=') && w.includes(` agent-here '${name}' `))),
  // the agents of the project's sessions in procs, sessionBounds.owner's table, [{ name, pid, start }],
  // start as the table has it, a number or text.
  // A file whose process has ended, or whose id is another process's by now, gives nothing. One under a
  // recorded agent that carries the session's own hook is given too, its report lost or still to come:
  // left out, the real agent would be the first one's job. What a script starts carries none.
  live(run, procs) {
    let files = [];
    try { files = fs.readdirSync(agentRecord.dir(run)); } catch { return []; }
    const at = new Map(procs.map((p) => [p.pid, p]));
    const own = files.flatMap((f) => {
      const [, name, pid, start] = agentRecord.name.exec(f) ?? [];
      const p = at.get(Number(pid));
      return name && p && String(p.start) === start ? [{ name, pid: p.pid, start: p.start }] : [];
    });
    const under = (p, pid) => { let q = at.get(p.ppid); for (let n = 0; q && n < 64; n++, q = at.get(q.ppid)) if (q.pid === pid) return true; return false; };
    const lost = procs.flatMap((p) => { const a = own.find((o) => agentRecord.carries(p.words, o.name) && under(p, o.pid)); return a && !own.some((o) => o.pid === p.pid) ? [{ name: a.name, pid: p.pid, start: p.start }] : []; });
    return [...own, ...lost];
  },
  // why that process isn't shown to be the agent that runs this command, or null
  problem(pid) {
    if (!Number.isInteger(pid) || pid <= 1) return 'not a process id';
    if (!pidStartTicks(pid)) return 'its start time could not be read';
    // the hook's shell is this command's parent, and the agent is that shell's
    if (parentPid(process.ppid) !== pid) return 'it did not start this command';
    if (process.env.CLAUDE_PID && process.env.CLAUDE_PID !== String(pid)) return 'Claude Code names another process';
    const stat = readText(`/proc/${pid}/stat`) ?? '';
    if (!(Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[4]) > 0)) return 'it has no terminal';
    return null;
  },
};
// agent-here <session> --pid <pid>
export function cmdAgentHere() {
  const name = positional[0] ?? '', pid = Number(flagStr('pid'));
  const why = agentRecord.problem(pid);
  if (why) die(`agent-here: nothing recorded: ${why}`);
  const file = `${name}.${pid}.${pidStartTicks(pid)}`;
  if (!agentRecord.name.test(file)) die('agent-here <session> --pid <pid>');
  const dir = agentRecord.dir(runDir);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), '');
  // those of agents that have ended
  for (const f of fs.readdirSync(dir)) { const m = agentRecord.name.exec(f); if (m && pidStartTicks(Number(m[2])) !== m[3]) fs.rmSync(path.join(dir, f), { force: true }); }
}
// The last thing the session said, from a Stop hook's input: last_assistant_message where Claude Code
// gives it (it leaves it out when the turn ended with no words), else the newest assistant entry with
// text in the transcript. That is read from its end, and no further back than STOP_WORDS_BYTES: a
// supervisor's runs past node's longest string (see eachLine), where reading it whole threw and the
// check was lost. The longest stretch without a word in six transcripts of 500 MB to 2 GB was 5 MB.
export const STOP_WORDS_BYTES = 64 * 1024 * 1024;
export function stopHookLastWords(input) {
  if (typeof input?.last_assistant_message === 'string') return input.last_assistant_message;
  const file = String(input?.transcript_path ?? '');
  let said = '';
  try {
    if (!fs.statSync(file).isFile()) return '';
    eachLineBack(file, (line) => {
      let e;
      try { e = JSON.parse(line); } catch { return true; }
      const content = e?.type === 'assistant' ? e.message?.content : null;
      const text = Array.isArray(content) ? content.filter((c) => c?.type === 'text').map((c) => c.text).join('\n') : typeof content === 'string' ? content : '';
      if (!text.trim()) return true;
      said = text;
      return false;
    }, STOP_WORDS_BYTES);
  } catch { return ''; }
  return said;
}
// For an agent's stop hook: exit 2 while the worker's last commit is newer than its last phase line;
// for the supervisor's, while its last words ask the owner something no Inbox question holds.
export function cmdStopOk() {
  // what Claude Code hands a Stop hook (never read from a terminal). stop_hook_active is its "this hook
  // already sent it back": the second stop always goes through, so no stop is blocked twice
  let input = null;
  if (!process.stdin.isTTY) try { input = JSON.parse(fs.readFileSync(0, 'utf8') || 'null'); } catch {}
  if (input?.stop_hook_active) process.exit(0);
  // the supervisor's own window (its Stop hook, supervisorPolicy, says --supervisor), by its role and
  // never its folder: it cds into a ticket's worktree to review or merge, and stays the supervisor.
  // Once per stop, an ask of the owner that names no Inbox question sends it back to ask it there.
  if (flags.supervisor || process.env.DEVTEAM_ROLE === 'supervisor') {
    const left = unfiledOwnerAsks(stopHookLastWords(input));
    if (!left.length) process.exit(0);
    process.stderr.write(`devteam: you asked the owner ${left.length === 1 ? 'something' : `${left.length} things`} in your window with no Inbox question, and ${UNFILED_ASKS_WHY}:\n${left.slice(0, 12).map((l) => `  - ${l}`).join('\n')}\nFor each: ask it in the Inbox (ask, or thread ask <t-id> when it came up in a thread, so the question and the thread link to each other), give it a --default where §6 allows one, or decide it yourself and log it when it is your call; one already asked, cite it by its q-… id. Then say it again with each q-… id beside its line.\n`);
    process.exit(2);
  }
  const id = currentTicketId();
  if (!id) process.exit(0);
  const last = logObjects('phase').filter((p) => p.created_by === id).sort(byTime).pop();
  const commitAt = Date.parse(cwdGit(['log', '-1', '--format=%cI']) ?? '');
  if (last && !['done', 'parked'].includes(last.to) && commitAt > Date.parse(last.created_at) + 60000) {
    process.stderr.write(`devteam: your last commit is newer than your last phase line; run: devteam.mjs phase ${last.to} [--task …]\n`);
    process.exit(2);
  }
  process.exit(0);
}

// --- ticket number blocks ---
//
// Planners run in parallel, each on its own branch, so none can see the numbers the others take.
// `planner <feature>` reserves a block of ticket numbers for the feature (an id_block on the act
// that made it) above every number on main, in another planner's graph, and in every earlier block;
// the planner numbers its tickets from it. Numbers are counted across components, so a block is
// free whatever components the feature touches.
export const ID_BLOCK_DEFAULT = 20;
// The NN of <component>-NN-<slug>, or null.
export function ticketNumber(id, component) {
  const m = component && id.startsWith(`${component}-`) ? id.slice(component.length + 1).match(/^(\d{2,})-/) : id.match(/-(\d{2,})-/);
  return m ? Number(m[1]) : null;
}
export const padNN = (n) => String(n).padStart(2, '0');
export const idBlocks = () => logObjects('act').filter((a) => a.id_block).sort(byTime).map((a) => a.id_block);
export const idBlockFor = (feature) => idBlocks().filter((b) => b.feature === feature).pop() ?? null;
// The ticket lines (op new) of every plan branch in flight, or of one: its worktree's plan file,
// else the branch's.
export function inFlightPlanTickets(only = null) {
  const branches = only ? [only] : (git(['for-each-ref', '--format=%(refname:short)', 'refs/heads/plan/']) ?? '').split('\n').filter(Boolean);
  return branches.flatMap((b) => {
    const by = `plan-${b.slice('plan/'.length)}`;
    const text = readText(path.join(mainRoot, '.worktrees', by, projectRel, 'log', `${by}.jsonl`)) ?? git(['show', `${b}:${projectRel}/log/${by}.jsonl`]) ?? '';
    return text.split('\n').filter(Boolean).map((t) => { try { return JSON.parse(t); } catch { return null; } }).filter((o) => o?.type === 'ticket' && o.op === 'new' && typeof o.id === 'string');
  });
}
export function reserveIdBlock(feature, size) {
  const used = [
    ...[...tickets().values()].map((t) => ticketNumber(t.id, t.component)),
    ...inFlightPlanTickets().map((t) => ticketNumber(t.id, componentsOf(t)[0])),
    ...idBlocks().map((b) => b.to),
  ].filter((n) => Number.isInteger(n));
  const from = Math.max(0, ...used) + 1;
  return { feature, from, to: from + size - 1 };
}
export const idBlockText = (b) => `Your ticket numbers: ${padNN(b.from)} to ${padNN(b.to)}, reserved for this feature (other planners number in parallel). Number every ticket <component>-NN-<slug> with NN in that block, in order; if you need more, ask the supervisor for another block rather than going past it.`;
export const plannerPrompt = (feature) => {
  const b = idBlockFor(feature);
  return `${PROMPTS.planner.replace(/\{\{ID\}\}/g, feature)}${b ? ` ${idBlockText(b)}` : ''}`;
};

// worker <ticket-id> [--resume] | planner <feature> [--resume]: a git worktree, a tmux window, the
// agent command from the settings, and the role's prompt (plus the knowledge that applies).
// worker <id> --remove: after its merge, a worker's worktree removed through the repo it is a
// worktree of (a sibling's can't be removed by home's git), and that repo's worktree list pruned, so
// one removed by hand leaves no stale entry holding ticket/<id> checked out. Refused until the
// ticket is merged and its worker has logged phase done (its final spend); --force removes it
// anyway. The branch stays, so a reopened ticket's worker starts again from it.
// A records-in-home worker's checkout of home on ticket/<id>: the local branch, else origin's
// (a moved fleet), else new from home's main. Not seeded: it holds only records.
export const recordsWorktreePath = (id) => path.join(mainRoot, '.worktrees', `records-${id}`);
export function ensureRecordsWorktree(id) {
  const rw = recordsWorktreePath(id);
  if (fs.existsSync(rw)) return rw;
  const branch = `ticket/${id}`;
  const mb = loadSettings().main_branch;
  const clock = {}; // one 5 s for both fetches
  fetchPastHalfMade(['fetch', '--quiet', 'origin', mb], clock);
  fetchPastHalfMade(['fetch', '--quiet', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`], clock);
  // -c core.useReplaceRefs=false (kit-778): a replace ref or core.useReplaceRefs any session can set would otherwise swap the tree checked out
  const add = ['-c', 'core.useReplaceRefs=false', 'worktree', 'add', '--quiet'];
  // asked anew for each try: a failed one leaves the branch it made
  worktreeAddOrDie(() => (resolveCommit(`refs/heads/${branch}`) ? [...add, rw, branch]
    : resolveCommit(`refs/remotes/origin/${branch}`) ? [...add, '--track', '-b', branch, rw, `origin/${branch}`]
      : [...add, '-b', branch, rw, resolveCommit(`origin/${mb}`) ? `origin/${mb}` : mb]), rw, { root: mainRoot, common: commonDir });
  return rw;
}
export function removeWorkerWorktree(id) {
  const wt = path.join(mainRoot, '.worktrees', id);
  const T = repoOfTicket(tickets().get(id)); // an act: fails fast on a missing or wrong checkout
  if (!flags.force) {
    if (!T.mergeShaFor(id)) die(`${id} is not merged yet; --force removes its worktree anyway (uncommitted work in it is lost)`);
    if (lastPhaseOf(id)?.to !== 'done') die(`${id}'s worker hasn't logged phase done (its final spend); wait for it, or --force removes its worktree anyway`);
  }
  stopPreviewsOf(id, { keepRecords: false });
  // ended through endSession once its folders are gone; which window is ours is read now, while
  // its pane's folder still resolves (kit-1081)
  const launched = lastLaunches().get(id)?.role === 'worker';
  const open = launched && ourWindows(tmuxSession()).some((w) => w.name === id);
  const R = fs.existsSync(wt) ? worktreeRepo(wt) ?? die(`${wt} is a worktree of no repo this machine can read`) : T;
  // records in home: its records worktree goes too, through home, and first, so one git refuses
  // (uncommitted records) before anything is removed
  if (recordsInHomeId(id)) {
    const rw = recordsWorktreePath(id);
    if (fs.existsSync(rw)) { gitOrDie(['worktree', 'remove', ...(flags.force ? ['--force'] : []), rw], mainRoot); out(`removed ${rw} (a worktree of home)`); }
    gitOrDie(['worktree', 'prune'], mainRoot);
  }
  if (fs.existsSync(wt)) {
    R.gitOrDie(['worktree', 'remove', ...(flags.force ? ['--force'] : []), wt], R.root);
    out(`removed ${wt} (a worktree of ${R.name})`);
  }
  R.gitOrDie(['worktree', 'prune'], R.root);
  // its sessions' scratch, once its window is closed; a process still in it keeps it, for prune-scratch
  const scratch = () => { const gone = dropSessionScratch(id); return gone.length ? `; its session scratch removed (${gone.join(', ')})` : ''; };
  if (!launched) return out(`pruned ${R.name}'s worktree list${scratch()}`);
  const end = endSession('worker', id, 'its worktree removed', { open });
  out(`pruned ${R.name}'s worktree list; ${end.closed ? 'its window is closed' : end.already ? 'it was already ended' : 'it had no window'}${scratch()}`);
}
// When a session was last ended: the newest worker-slots act by the supervisor whose what is
// "ended <role> <name>" (alone or followed by ": <why>"), as ms, or -Infinity; with wantAct, { at, act }.
// A session is ended when this is at or after its last launch (lastLaunches): the one rule
// endSession, makeSession's --if-gone and sessionsToRelaunch all use.
export function sessionEndedAt(name, wantAct = false) {
  const re = new RegExp(`^ended (?:worker|planner) ${escapeRe(name)}(?:: |$)`);
  let at = -Infinity;
  let act = null;
  for (const a of logObjects('act')) {
    if (a.class !== 'worker-slots' || a.created_by !== 'supervisor' || !re.test(String(a.what ?? ''))) continue;
    const t = Date.parse(a.created_at);
    if (Number.isFinite(t) && t >= at) { at = t; act = a; }
  }
  return wantAct ? { at, act } : at;
}
// worker <id> --end | planner <feature> --end [--reason r], and worker --remove through it: the one
// way a session is ended. Under the session's launch lock (the launch's and the tidy's), it writes
// one worker-slots act, "ended <role> <name>[: <why>]" with refs [<ticket>] or ["plan/<feature>"],
// and only then closes that session's own window in the fleet's tmux session (nothing else is
// killed). Its worktree stays. A session never launched is refused; one already ended gets no
// second line. With guard (--end), a worktree whose head isn't on origin (the tidy's own pushed
// test, its records worktree too) is refused unless a reason is given. open: whether its window is
// ours, when the caller had to look before the folder went (removeWorkerWorktree).
export function endSession(role, id, why, { guard = false, open } = {}) {
  const name = role === 'worker' ? id : `plan-${id}`;
  const ref = role === 'worker' ? id : `plan/${id}`;
  const launchOfName = () => { const l = lastLaunches().get(name); return l?.role === role ? l : null; };
  if (!launchOfName()) die(`${name} was never launched: there is no session to end`);
  const reason = why ? String(why).split('\n')[0].trim() : '';
  const session = tmuxSession();
  const windowOpen = () => open ?? ourWindows(session).some((w) => w.name === name);
  // a checkout whose head is on no origin ref nor main (nor merged at that sha): its words, else null
  const unpushed = (wt, R) => {
    if (!R || !fs.existsSync(path.join(wt, '.git'))) return null;
    const head = R.git(['rev-parse', 'HEAD'], wt);
    if (!head) return null;
    if (R.git(['for-each-ref', '--contains', head, '--count=1', '--format=%(refname)', 'refs/remotes/origin/', `refs/heads/${R.settings.main_branch}`], R.root)) return null;
    const branch = R.git(['symbolic-ref', '--short', '-q', 'HEAD'], wt);
    if (branch && mergedAtSha(branch, head)) return null;
    const n = Number(R.git(['rev-list', '--count', 'HEAD', '--not', '--remotes=origin'], wt)) || 0;
    return n ? `.worktrees/${path.basename(wt)} has ${plural(n, 'commit')} not on origin` : null;
  };
  class EndRefused extends Error {}
  let done;
  try {
    done = withLock(path.join(runDir, `launch-${name}`), () => {
      const { at, act } = sessionEndedAt(name, true);
      if (at >= launchOfName().at) return { already: true, words: `${name} is already ended (${act.id})${windowOpen() ? `; its window ${session}:${name} is still open, close it by hand` : ''}` };
      if (guard && !reason) {
        const wt = path.join(mainRoot, '.worktrees', name);
        const loose = [unpushed(wt, worktreeRepo(wt))];
        if (role === 'worker' && recordsInHomeId(id)) loose.push(unpushed(recordsWorktreePath(id), repo('home')));
        const said = loose.filter(Boolean);
        if (said.length) throw new EndRefused(`${said.join('; ')}: push it, or say why with --reason`);
      }
      const wasOpen = windowOpen();
      appendLog({ type: 'act', class: 'worker-slots', what: `ended ${role} ${name}${reason ? `: ${reason}` : ''}`, refs: [ref], reversible: true }, 'supervisor');
      const closed = wasOpen && tmux(['kill-window', '-t', tmuxTarget(name)]);
      return { closed, words: `ended ${role} ${name}${closed ? `; closed its window ${session}:${name}` : wasOpen ? `; could not close its window ${session}:${name}, close it by hand` : '; it had no window'}` };
    });
  } catch (e) {
    if (e instanceof EndRefused) die(e.message);
    throw e;
  }
  out(done.words);
  return done;
}
