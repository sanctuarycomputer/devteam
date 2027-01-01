/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { BOX_HEALTH_MAX_BYTES } from './hub/health.mjs';
import { HUB_PORT } from './dashboard/data.mjs';
import { LIMIT_BANNER } from './state.mjs';
import { PANE_BUSY } from './panes.mjs';
import { PANE_CODE } from './graph.mjs';
import { PANE_LIMIT_LINE } from './state.mjs';
import { SHELLS } from './sessions.mjs';
import { SKIP_PERMISSIONS } from './accounts.mjs';
import { SUPERVISOR_UP_CHECK } from './state.mjs';
import { SUPERVISOR_UP_FILE } from './state.mjs';
import { accountsMove } from './accounts.mjs';
import { boxHealthProblem } from './hub/health.mjs';
import { capBytes } from './threads.mjs';
import { cmdMachineMemory } from './hub/memory.mjs';
import { die } from './base.mjs';
import { dropLogCache } from './log-sync.mjs';
import { fileAge } from './probes.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { gb } from './hub/operator.mjs';
import { git } from './base.mjs';
import { here } from './state.mjs';
import { hostCheck } from './host.mjs';
import { init } from './state.mjs';
import { isSupervisorProcess } from './accounts.mjs';
import { limitState } from './cswap-list.mjs';
import { listFlag } from './state.mjs';
import { loadSettings } from './settings.mjs';
import { logWriter } from './log.mjs';
import { machineBootNotice } from './hub/health-room.mjs';
import { machineEvents } from './hub/health-room.mjs';
import { machineKnowledge } from './hub/operator.mjs';
import { machinePrune } from './machine-prune-run.mjs';
import { machineQuestions } from './hub/operator.mjs';
import { machineStatus } from './hub/health-room.mjs';
import { mainRoot } from './state.mjs';
import { markedPane } from './log.mjs';
import { nowIso } from './base.mjs';
import { onBox } from './hub/operator.mjs';
import { out } from './base.mjs';
import { paneAgentProcess } from './accounts.mjs';
import { paneStartedIn } from './accounts.mjs';
import { planners } from './panes.mjs';
import { plural } from './questions.mjs';
import { positional } from './state.mjs';
import { processInfo } from './accounts.mjs';
import { promptPointer } from './sessions.mjs';
import { readJson } from './base.mjs';
import { readLog } from './log-sync.mjs';
import { readText } from './base.mjs';
import { realPath } from './state.mjs';
import { realPathMade } from './state.mjs';
import { recordSupervisorPane } from './log.mjs';
import { recoverNudge } from './accounts.mjs';
import { remoteKeyAt } from './state.mjs';
import { repo } from './repos.mjs';
import { repoLinksIn } from './state.mjs';
import { repoRoot } from './state.mjs';
import { rest } from './state.mjs';
import { runDir } from './state.mjs';
import { sessionMarkerPrefix } from './sessions.mjs';
import { sh } from './base.mjs';
import { shq } from './scores.mjs';
import { spawnSync } from 'node:child_process';
import { startedSkippingPermissions } from './accounts.mjs';
import { supervisorOpeningPrompt } from './sessions.mjs';
import { supervisorPaneFile } from './log.mjs';
import { supervisorPaneMark } from './log.mjs';
import { supervisorPolicy } from './responder.mjs';
import { supervisorPolicyFile } from './responder.mjs';
import { supervisorResumeCommand } from './accounts.mjs';
import { supervisorSessionId } from './accounts.mjs';
import { supervisorWayOut } from './log.mjs';
import { tmux } from './sessions.mjs';
import { tmuxAsk } from './hub/operator.mjs';
import { tmuxServerEnv } from './sessions.mjs';
import { tmuxSession } from './base.mjs';
import { typeLock } from './log.mjs';
import { typeNow } from './sessions.mjs';
import { withLock } from './log.mjs';
import { withSupervisorPolicy } from './responder.mjs';
import { withoutSkipPermissions } from './accounts.mjs';
import { writeJson } from './base.mjs';
/* imports end */
export const SUPERVISOR_UP_EVERY_MS = 60000;
// A record this old says nothing about the machine that wrote it. The same age as the box's restore list.
export const SUPERVISOR_UP_MAX_MS = 3 * 24 * 3600000;
// Long enough for a window to open and the agent's process to appear; a second recover meanwhile is a no-op.
export const RECOVER_STARTING_MS = 3 * 60000;
// A recover has claimed this start and the agent may not have exec'd yet. Dated in the future, or past the window, it counts for nothing.
export const recoverStarting = (rec) => { const t = rec?.starting ? Date.now() - rec.starting : Infinity; return t >= 0 && t < RECOVER_STARTING_MS; };
export const supervisorUpRecord = () => { try { const r = readJson(SUPERVISOR_UP_FILE); return r && typeof r === 'object' ? r : null; } catch { return null; } };
export const writeSupervisorUp = (r) => { writeJson(SUPERVISOR_UP_FILE, { at: nowIso(), ...r }); registerOnMachine(); };
// Which boot this is: a reboot or a new container changes it, and nothing else does. On Linux both
// halves are needed: init's start time counts ticks since boot, so it's near the same on every boot
// of a bare host, and the kernel's boot id is the host's, so it outlives a container's redeploy. Elsewhere, when
// init started. Null if it can't be read; DEVTEAM_MACHINE_EPOCH is a test's stand-in for a boot.
export function machineEpoch() {
  if (process.env.DEVTEAM_MACHINE_EPOCH) return process.env.DEVTEAM_MACHINE_EPOCH;
  const init = processStart(1);
  if (process.platform !== 'linux' || !init) return init;
  try { const boot = fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim(); return boot ? `${boot}:${init}` : null; } catch { return null; }
}
// When this machine, or this container, started, in ms, and what said so: init's start. On Linux the
// kernel's boot time plus init's start ticks, which count from the host's boot, so a container gets its
// own start; elsewhere ps. at is null when it can't be read, never a guess. DEVTEAM_MACHINE_STARTED is
// a test's stand-in, as DEVTEAM_MACHINE_EPOCH is for which boot this is; DEVTEAM_MACHINE_START_READS
// stands in for its two Linux reads.
export function machineStartedAt() {
  const env = process.env.DEVTEAM_MACHINE_STARTED;
  if (env) { const at = Date.parse(env); return { at: Number.isFinite(at) ? at : null, by: 'DEVTEAM_MACHINE_STARTED' }; }
  if (process.platform === 'linux') {
    const by = "the kernel's boot time and init's start";
    try {
      const btime = Number(/^btime (\d+)$/m.exec(fs.readFileSync('/proc/stat', 'utf8'))?.[1]);
      // each read that failed is NaN (Number(null) would be 0, a guess), which no guard below passes
      const num = (s) => (s === null || s === undefined || s === '' ? NaN : Number(s));
      // DEVTEAM_MACHINE_START_READS stands in for the two reads, a test's way to make one fail: JSON
      // {"init": <init's start ticks>, "hz": <getconf CLK_TCK>}, null for a read that failed; a key left out is read
      const stub = process.env.DEVTEAM_MACHINE_START_READS ? JSON.parse(process.env.DEVTEAM_MACHINE_START_READS) : {};
      const read = (key, real) => (Object.hasOwn(stub, key) ? stub[key] : real());
      const ticks = num(read('init', () => processStart(1)));
      const hz = num(read('hz', () => sh('getconf', ['CLK_TCK'])));
      const at = btime * 1000 + (ticks / hz) * 1000;
      return { at: btime > 0 && ticks >= 0 && hz > 0 && Number.isFinite(at) ? Math.round(at) : null, by };
    } catch { return { at: null, by }; }
  }
  const said = sh('ps', ['-o', 'lstart=', '-p', '1'], { env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } });
  const at = said ? Date.parse(`${said} UTC`) : NaN;
  return { at: Number.isFinite(at) ? at : null, by: 'ps, of init' };
}
// How long the fleet was down across the restart that took a session's window: from the last log line
// before this machine started to the first at or after it (up to now). Read after the relaunched child
// has written its own line, so that first line exists and is the same for every relaunch after one
// restart, over any number of ticks. { unknown: why } when it can't be told: never a guess.
export function fleetDownAt(launchedAt, now) {
  const { at: started, by } = machineStartedAt();
  if (started === null) return { unknown: "this machine's start time is unreadable" };
  if (started > now) return { unknown: "this machine's start is dated in the future" };
  const launch = Date.parse(launchedAt ?? '');
  if (!Number.isFinite(launch) || started <= launch) return { unknown: `this machine started at ${new Date(started).toISOString()}, before the session's launch (${Number.isFinite(launch) ? new Date(launch).toISOString() : 'unknown'}), so no restart since took its window` };
  // the relaunched child wrote to the log after this process last read it
  dropLogCache();
  let last = -Infinity;
  let first = Infinity;
  for (const l of readLog().lines) {
    const t = Date.parse(l.at);
    if (!Number.isFinite(t)) continue;
    if (t < started) { if (t > last) last = t; } else if (t <= now && t < first) first = t;
  }
  if (last === -Infinity) return { unknown: 'no log line before this machine started' };
  if (first === Infinity) return { unknown: 'no log line since this machine started' };
  return { seconds: Math.round((first - last) / 1000), last, first, started, by };
}
// When a pid's process started, so a pid the OS has reused is told from the one that was recorded.
export function processStart(pid) {
  if (process.platform === 'linux') {
    try {
      const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
      return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19] ?? null;
    } catch { return null; }
  }
  return sh('ps', ['-o', 'lstart=', '-p', String(pid)]) || null;
}
export function parentPid(pid) {
  if (process.platform === 'linux') {
    try { const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); return Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]); } catch { return 0; }
  }
  return Number(sh('ps', ['-o', 'ppid=', '-p', String(pid)])) || 0;
}
export const isAgentArgs = (args) => args.slice(0, 2).some((a) => /(^|\/)(claude|codex|opencode)(\.[cm]?js)?$/.test(a) || a.includes('/claude-code/') || a.includes('/claude/versions/'));
// The agent this process runs under, in a plain terminal: the nearest ancestor that is one, or null.
export function agentAncestor() {
  let pid = process.ppid;
  for (let i = 0; i < 12 && pid > 1; i++) {
    const info = processInfo(pid);
    if (!info) return null;
    if (isAgentArgs(info.args)) return { pid, args: info.args };
    pid = parentPid(pid);
  }
  return null;
}
// The tmux server's pid, or null with none running (or none answering).
export const tmuxServerPid = () => sh('tmux', ['list-sessions', '-F', '#{pid}'])?.split('\n')[0] || null;
// The supervisor's pane now, or null: the one it noted, or else anything agent-shaped started at the
// repo's root. Never a preview, a dashboard or the operator's window, and never a pane started in a
// worktree: pane ids restart at %0 with the tmux server, so a noted id can be anyone's by now.
export const SUPERVISOR_NOT_WINDOW = /^(dev~|dash-|dashboard$|operator$)/;
// What an agent's process is called in tmux: Claude Code shows as its version (2.1.307).
export const AGENT_PANE_CMD = /claude|node|codex|opencode|bun|^\d+\.\d+/;
export function supervisorPaneNow(rec = supervisorUpRecord(), opts = {}) { return supervisorPaneIn(mainRoot, markedPane(runDir), rec, opts); }
// Any repo's, for the machine's commands: its root, the pane it noted, its supervisor-up record.
// strict, for typing into it: started at the root whatever the record says, and never a window
// named shell (the owner's).
export function supervisorPaneIn(repo, noted, rec, { notedOnly = false, strict = false } = {}) {
  const asked = tmuxAsk(['list-panes', '-a', '-F', '#{pane_id}\t#{window_name}\t#{pane_start_path}\t#{pane_current_command}\t#{@devteam-shell}']);
  if (!asked.ok) return asked.none ? null : undefined; // undefined: tmux did not answer, which is not "no pane"; null: no server, so no pane
  const listed = asked.out.trim();
  if (noted && !noted.startsWith('%')) noted = sh('tmux', ['display-message', '-p', '-t', noted, '#{pane_id}']);
  const root = realPath(repo);
  const server = tmuxServerPid();
  let other = null;
  for (const l of listed.split('\n').filter(Boolean)) {
    const [id, win, start, cmd, tag] = l.split('\t');
    // a pane tagged @devteam-shell is a terminal's own shell, never the supervisor unless noted as it
    if (tag && id !== noted) continue;
    if (SUPERVISOR_NOT_WINDOW.test(win) || SHELLS.has(cmd.replace(/^-/, ''))) continue;
    const at = realPath(start);
    if (at === path.join(root, '.worktrees') || at.startsWith(path.join(root, '.worktrees') + path.sep)) continue;
    if (strict && (at !== root || win === 'shell')) continue;
    // a noted id is only as good as the server it was noted on; with nothing to say so, it must be
    // started at the root, or a restored fleet's panes %0, %1… would read as this repo's own
    if (id === noted && (rec?.server ? rec.server === server : at === root)) return id;
    if (at === root && AGENT_PANE_CMD.test(cmd) && !other) other = id;
  }
  return notedOnly ? null : other;
}
// Is the supervisor running right now? Its pane, or a recorded foreground process still alive.
export function supervisorRunningNow(rec) {
  const pane = supervisorPaneNow(rec);
  if (pane) return true;
  if (rec?.kind === 'foreground' && !!rec.pid && !!rec.start && processStart(rec.pid) === rec.start) return true;
  return pane === undefined ? null : false; // null: unknown, tmux did not answer
}
// Just after an upgrade, a running supervisor's pane is still recorded bare, as its older kit wrote it,
// until its next command with the role. Read as no pane, the tick would write it stopped, and a
// restart in that window would leave it down. A bare pane started at the root whose agent runs as the
// supervisor is its pane, whoever recorded it: marked here, it counts from this tick on. Only the
// mark is written: the bare record is the one just read, and rewriting it could race a newer one.
export function markUpgradedPane() {
  if (markedPane(runDir)) return;
  const bare = readText(supervisorPaneFile(runDir))?.trim();
  if (bare && paneStartedIn(bare, realPath(mainRoot)) && isSupervisorProcess(paneAgentProcess(bare))) fs.writeFileSync(supervisorPaneMark(runDir), bare);
}
// From the dashboard's minute tick. It doesn't touch a record once the machine or the tmux server has
// changed under it, so a dashboard that comes up after a restart, before recover has run, can't erase
// what recover needs. Nor does it say "stopped" when tmux doesn't answer: not knowing isn't a stop.
export function noteSupervisorFromTick() {
  try {
    registerOnMachine();
    const rec = supervisorUpRecord();
    const machine = machineEpoch();
    if (!machine) return;
    // only the pane the supervisor noted: an ad-hoc agent at the repo's root isn't it, though it's
    // reason enough not to start a second one (supervisorRunningNow)
    markUpgradedPane();
    const pane = supervisorPaneNow(rec, { notedOnly: true });
    if (pane) {
      const agent = paneAgentProcess(pane);
      // Only what the process's own arguments say: unreadable, or with the flag but not running as
      // the supervisor, it says nothing new. Left undefined, it says nothing at all.
      const prev = rec?.pane === pane ? rec.skip : undefined;
      const skip = !agent ? prev : !startedSkippingPermissions(agent.args) ? false : isSupervisorProcess(agent) ? true : prev;
      return writeSupervisorUp({ up: true, kind: 'tmux', pane, server: tmuxServerPid(), machine, skip });
    }
    if (!rec?.up) return;
    // the window is open and the agent hasn't exec'd yet: not a supervisor someone closed
    if (recoverStarting(rec)) return;
    if (rec.kind === 'foreground') {
      if (rec.pid && processStart(rec.pid) === rec.start) return writeSupervisorUp({ ...rec, at: nowIso() });
      if (rec.machine === machine) writeSupervisorUp({ ...rec, up: false });
      return;
    }
    if (rec.machine === machine && rec.server && tmuxServerPid() === rec.server) writeSupervisorUp({ ...rec, up: false });
  } catch {}
}
// From the supervisor's own commands, at most once a minute: the only record of one in a plain
// terminal, where no pane says what it is. Only under DEVTEAM_ROLE=supervisor and only an agent's
// process, so the owner running a command by hand is never taken for it.
// DEVTEAM_SUPERVISOR_UP=off: a test's stand-in supervisor, under whatever agent runs the tests, isn't it.
export function noteSupervisorSelf() {
  if (process.env.DEVTEAM_ROLE !== 'supervisor' || process.env.DEVTEAM_SUPERVISOR_UP === 'off') return;
  try {
    if (fileAge(SUPERVISOR_UP_CHECK) < SUPERVISOR_UP_EVERY_MS) return;
    fs.mkdirSync(runDir, { recursive: true });
    fs.writeFileSync(SUPERVISOR_UP_CHECK, '');
    const machine = machineEpoch();
    if (!machine) return;
    // TMUX with no pane is the dashboard's tick relaunching a session, not the supervisor's own command
    if (process.env.TMUX && !process.env.TMUX_PANE) return;
    // Its own ancestors, not the pane's children: BSD pgrep leaves out the caller's ancestors, so on
    // macOS a command run under the agent can't find it that way. A command typed at a shell, role
    // or no role, has no agent above it and says nothing.
    const agent = agentAncestor();
    if (!agent) return;
    const skip = startedSkippingPermissions(agent.args);
    const pane = process.env.TMUX_PANE;
    writeSupervisorUp(pane ? { up: true, kind: 'tmux', pane, server: tmuxServerPid(), machine, skip } : { up: true, kind: 'foreground', pid: agent.pid, start: processStart(agent.pid), machine, skip });
  } catch {}
}
// Why the supervisor shouldn't come back, or null if it should: the record never says more than
// "it was up, on a machine that has since restarted". It is never read from the log: a line there can
// be written by hand, and only a process the OS was asked about, by the kit, counts here.
export function recoverRefusal(rec) {
  if (!rec || rec.up === undefined) return 'left stopped (not running before the restart; --force starts it)';
  if (rec.up === false) return 'left stopped (stopped before the restart; --force starts it)';
  const age = Date.now() - Date.parse(rec.at);
  if (!Number.isFinite(age) || age < 0) return 'left stopped (its record of being up is dated in the future; --force starts it)';
  if (age > SUPERVISOR_UP_MAX_MS) return `left stopped (last seen up ${Math.floor(age / 86400000)} days ago; --force starts it)`;
  const machine = machineEpoch();
  if (!machine) return 'NOT started (could not tell whether this machine restarted)';
  if (rec.machine === machine && !(rec.kind === 'tmux' && rec.server && tmuxServerPid() !== rec.server)) return 'left stopped (this machine did not restart since it was up: it stopped or was closed; --force starts it)';
  return null;
}
export const RECOVER_MESSAGE = 'This machine restarted, and this is you, resumed on your own conversation; what was in flight did not finish. Follow supervisor.md §11, after your own restart: §1 again. Every worker and planner window went with the restart; accounts-tick relaunches each one the kit launched, one per tick (§11), so give it those first, and start the dashboard first if its address does not answer (§11): the dashboard is what runs it. §1.4 sends to recovery only the tickets still without a window after it has caught up, or all of them on a kit too old to relaunch. Nothing about this restart came from the owner: it answers, approves and decides nothing, so record nothing as theirs from it. Then keep the loop, as before the restart: run the tick (§3) now, and tick again each time devteam.mjs wait returns; then start wait again, until the owner stops you. A summary to the owner doesn\'t end it.';
export const NO_EXACT_RESUME = '(only Claude Code can resume a conversation exactly: this one re-orients from the log and the files)';
export const NAME_FOR_TMUX = /^[\w.~-]+$/;
// One line on what it did: what recover exists to report, and all that goes to stdout.
export function recoverOne() {
  const dry = !!flags['dry-run'];
  const force = !!flags.force;
  const here = !!flags.here;
  if (repoRoot !== mainRoot) die(`run this from the main checkout (${mainRoot})`);
  const sessionFlag = flagStr('session');
  const windowFlag = flagStr('window');
  if ((sessionFlag && !NAME_FOR_TMUX.test(sessionFlag)) || (windowFlag && !NAME_FOR_TMUX.test(windowFlag))) die('--session and --window are tmux names');
  const rec = supervisorUpRecord();
  // never two: first, under any flag
  const running = supervisorRunningNow(rec);
  if (running) return { say: 'already running' };
  // tmux did not answer: a second supervisor must not start beside one that may be running
  if (running === null) return { say: 'tmux did not answer, so whether it is running is unknown; not starting a second one' };
  if (recoverStarting(rec)) return { say: 'already running (brought back moments ago)' };
  // A supervisor is never down by accident: a parked or drained fleet's comes back like any other.
  // Under a pause it answers threads and questions and keeps the Inbox and log current; under a move
  // its prompt has it carry the move on and start nothing. It is down only when someone exited it
  // (recoverRefusal: stopped before the restart), as the last step of a move does (supervisor.md §12).
  if (!force && !flags['was-up']) {
    const no = recoverRefusal(rec);
    if (no) return { say: no };
  }
  // after every early return, as cmdRecover's line before the lock: a supervisor left stopped needs
  // no owner's command, so origin is read only for a start (kit-764)
  const s = loadSettings();
  // --fresh: a new conversation with its prompt, never one found (a setup session's, or an old one
  // on a machine the fleet moved back to) (kit-1668)
  const id = flags.fresh ? null : supervisorSessionId();
  const exact = /^claude(\s|$)/.test(s.resume_command);
  const missing = (s.worktree_files ?? []).filter((f) => !fs.existsSync(path.join(mainRoot, f)));
  const how = id ? `resume session ${id}` : 'start fresh';
  let cmd = id ? supervisorResumeCommand(id) : s.agent_command;
  if (id && !cmd) return { say: 'NOT started (its resume_command has no --continue to replace)' };
  // An unattended restore (the box's --session or --was-up) and --force use the owner's command as
  // configured: no one is there to answer a prompt, and a dropped flag must not perpetuate itself
  // through the record. Someone at a laptop with evidence the supervisor ran without the flag (the
  // OS's word on its own process, never the log) gets it left off.
  const dropFlag = !sessionFlag && !flags['was-up'] && !force && rec?.skip === false;
  const notes = [];
  if (missing.length) notes.push(`${dry ? 'missing here' : 'asked to get'}: ${missing.join(' ')}`);
  if (dropFlag && cmd.includes(SKIP_PERMISSIONS)) { cmd = withoutSkipPermissions(cmd); notes.push(`without ${SKIP_PERMISSIONS}: it ran without it`); }
  const tail = `${notes.length ? ` (${notes.join('; ')})` : ''}${!id && !exact ? ` ${NO_EXACT_RESUME}` : ''}`;
  // another machine live on this repo: never a second supervisor, --force or not
  // (only read here: it is written once the supervisor has really started, below)
  const hc = hostCheck({ start: true, write: false });
  if (hc.refused) return { say: `NOT started (${hc.refused})` };
  // its Stop hook: an ask of the owner left in its window with no Inbox question goes back to it.
  // Written before the start is claimed, so a failed write leaves no claim behind; a dry run writes
  // nothing, and says the refusal a start would (kit-1929)
  const guarded = withSupervisorPolicy(cmd, id ? 'resume_command' : 'agent_command', { write: !dry });
  if (guarded.refused) return { say: `NOT started (${guarded.refused})` };
  if (dry) return { say: `would ${how}${tail}` };
  cmd = guarded.cmd;
  // Claimed before a window opens: a shell pane says nothing, so anyone who gets past the lock must
  // find this. Taken back on any exit that started nothing, so the next try doesn't wait it out.
  writeJson(SUPERVISOR_UP_FILE, { ...(rec ?? {}), starting: Date.now() });
  const notStarted = (say) => { if (rec) writeJson(SUPERVISOR_UP_FILE, rec); else fs.rmSync(SUPERVISOR_UP_FILE, { force: true }); return { say }; };
  let msg = id ? RECOVER_MESSAGE : supervisorOpeningPrompt();
  if (missing.length) msg = `${msg}\n\nThis machine is missing: ${missing.join(' ')} (worktree_files). Before unparking or starting any worker, ask the owner for each in the Inbox: an owner-action question with --secrets and the sink file:<path>. Never in chat.`;
  fs.mkdirSync(runDir, { recursive: true });
  const promptFile = path.join(runDir, 'supervisor-prompt.txt');
  fs.writeFileSync(promptFile, `${msg}\n`);
  const didHow = id ? `resumed session ${id}` : 'started fresh';
  const machine = machineEpoch();
  // A supervisor that ran in a plain terminal comes back in one, when there's one to take; otherwise
  // in tmux, as any unattended restore (a box, --machine) must.
  const inPlace = here || (rec?.kind === 'foreground' && !sessionFlag && process.stdin.isTTY && process.stdout.isTTY && !process.env.TMUX);
  // a resume's message is a short constant, passed as it is; a fresh start's prompt by its file
  const line = `export DEVTEAM_ROLE=supervisor; ${sessionMarkerPrefix()}${cmd} ${id ? `"$(cat '${promptFile}')"` : shq(promptPointer(promptFile))}`;
  if (inPlace) {
    writeSupervisorUp({ up: true, kind: 'foreground', pid: null, start: null, machine, skip: !dropFlag && cmd.includes(SKIP_PERMISSIONS), starting: Date.now() });
    hostCheck({ start: true });
    return { say: `${didHow} in this terminal${tail}`, run: line };
  }
  if (sh('tmux', ['-V']) === null) return notStarted(`NOT started (no tmux here: run this in a terminal: DEVTEAM_ROLE=supervisor ${cmd})`);
  const session = sessionFlag ?? tmuxSession({ save: true });
  const target = sessionFlag ?? `=${session}`;
  const window = windowFlag ?? 'supervisor';
  let pane;
  if (tmux(['has-session', '-t', target])) pane = sh('tmux', ['new-window', '-dP', '-F', '#{pane_id}', '-t', target, '-n', window, '-c', mainRoot]);
  else if (sessionFlag) return notStarted(`NOT started (no tmux session ${sessionFlag})`);
  else pane = sh('tmux', ['new-session', '-d', '-P', '-F', '#{pane_id}', '-s', session, '-n', window, '-c', mainRoot], { env: tmuxServerEnv() });
  if (!pane) return notStarted('NOT started (tmux would not open its window)');
  recordSupervisorPane(runDir, pane);
  if (!typeNow(pane, line)) return notStarted(`NOT started (its window opened but could not be typed into: pane ${pane})`);
  writeSupervisorUp({ up: true, kind: 'tmux', pane, server: tmuxServerPid(), machine, skip: !dropFlag && cmd.includes(SKIP_PERMISSIONS), starting: Date.now() });
  hostCheck({ start: true });
  return { say: `${didHow}${rec?.kind === 'foreground' ? ' in tmux, where it ran in a terminal before' : ''}${tail}` };
}
export function cmdRecover() {
  const writer = logWriter();
  if (writer !== 'supervisor' || ['worker', 'planner'].includes(process.env.DEVTEAM_ROLE)) die(`recover: not from here: ${writer !== 'supervisor' ? `this session or checkout is ${writer}'s (a ticket or plan branch)` : `this session is a ${process.env.DEVTEAM_ROLE}`}. The owner, the operator or the supervisor runs it, from the main checkout (${mainRoot})${supervisorWayOut()}`);
  if (flags.machine) return recoverMachine();
  // a supervisor running but quiet: the watchdog's line once, or --restart (kit-295)
  if (flags.nudge) return recoverNudge();
  if (!flags['dry-run']) fs.mkdirSync(runDir, { recursive: true });
  // the owner's settings before the lock, unless nothing will start (one is up, or recoverOne's own
  // refusal leaves it stopped; offline too): a start refused for them (an unreadable origin, kit-764)
  // exits, and an exit under the lock would leave it held for the next recover to wait out
  { const rec = supervisorUpRecord(); if (!supervisorRunningNow(rec) && !recoverStarting(rec) && (flags.force || flags['was-up'] || !recoverRefusal(rec))) loadSettings(); }
  // One recover at a time, for longer than the usual lock: on a loaded box tmux alone can take most
  // of 10 s. Still stale in the end, so a crash halfway can't wedge the next one.
  const { say, run } = flags['dry-run'] ? recoverOne() : withLock(path.join(runDir, 'recover'), recoverOne, { staleMs: 90000, waitMs: 100000 });
  out(say);
  if (say.startsWith('NOT started')) process.exitCode = 1;
  if (run) { const r = spawnSync(process.env.SHELL || '/bin/sh', ['-c', run], { cwd: mainRoot, stdio: 'inherit' }); process.exitCode = r.status ?? 1; }
}
// supervisor-policy: write the supervisor's policy and print its path, for a by-hand start.
// supervisor-policy --check: whether the agent this runs under was started with the kit's guards
// (kit-1668). Read from that agent's own arguments when the kit can see it: Claude Code with
// --settings naming this repo's supervisor policy, which holds both hooks. When it can't (Claude Code's
// sandbox runs a command where its parents aren't visible), from the environment the policy itself
// sets, DEVTEAM_SUPERVISOR_POLICY. Exit 0 when guarded, or when the agent isn't Claude Code (the kit's
// guards are Claude Code's only); otherwise exit 1, with the start that fits.
export function cmdSupervisorPolicy() {
  if (!flags.check) return out(supervisorPolicy());
  const policy = supervisorPolicyFile();
  const text = readText(policy) ?? '';
  // the Bash guard as this kit writes it (' bash-ok 42;, since v0.122.0) or as v0.102.0 to v0.121.x
  // did (node '<kit>' bash-ok): a policy is read as its session's start wrote it, and a sync rewrites none
  // the Stop hook's command, split so this file never holds it whole: kitStartsGuarded reads this file
  // too, and must find it only where a kit writes its policy (final-5 F1)
  const hooked = /' bash-ok(?: 42;|")/.test(text) && text.includes("' stop-ok " + '--supervisor');
  const id = supervisorSessionId();
  const start = onBox() ? `run: box-recover --force --fresh --only ${path.basename(mainRoot)}` : `run, in a terminal at ${shq(mainRoot)}: node docs/devteam/scripts/devteam.mjs recover --force --here --fresh`;
  // --fresh, since the session that fails is a setup or a hand start, whose own conversation recover
  // would take for the supervisor's; a resume, guarded, is the owner's choice
  const fix = `exit this session and ${start} (it starts the supervisor fresh, with its prompt${id ? `; without --fresh it resumes conversation ${id}, guarded` : ''})`;
  const not = (why, how = fix) => { process.exitCode = 1; out(`NOT guarded: ${why}, so it doesn't supervise: ${how}`); };
  // an agent the kit can't see and no marker: a hand start, or a guarded one an older kit started, whose
  // policy set no marker (final-2 I1); nothing here tells them apart, so it fails closed and names the
  // start that keeps the conversation, guarded
  const resume = onBox() ? `run: box-recover --force --only ${path.basename(mainRoot)}` : `run, in a terminal at ${shq(mainRoot)}: node docs/devteam/scripts/devteam.mjs recover --force --here`;
  const resumeFix = `exit this session and ${resume} (it resumes the supervisor's conversation with the guards${id ? `, ${id}` : ''}; with --fresh it starts it fresh instead)`;
  const agent = agentAncestor();
  if (!agent) {
    const marked = process.env.DEVTEAM_SUPERVISOR_POLICY;
    if (marked && realPath(marked) === realPath(policy) && hooked) return out(`guarded: its environment names ${policy}, which its policy sets (its agent can't be seen from here)`);
    return not(`no agent session can be seen running this command, and its environment names no supervisor policy of this repo's${marked ? ` (DEVTEAM_SUPERVISOR_POLICY=${marked})` : ' (a supervisor an older kit started has none to show)'}`, resumeFix);
  }
  const claude = agent.args.slice(0, 2).some((a) => /(^|\/)claude(\.[cm]?js)?$/.test(a) || a.includes('/claude-code/') || a.includes('/claude/versions/'));
  if (!claude) return out(`guarded as far as the kit can: the agent (${path.basename(agent.args[1] ?? agent.args[0])}) isn't Claude Code, and the kit's guards are Claude Code's only`);
  const at = agent.args.indexOf('--settings');
  const named = at >= 0 ? agent.args[at + 1] ?? null : null;
  // the whole line too, on every platform: off Linux ps splits a path at its spaces
  const line = agent.args.join(' ');
  const passed = (named && realPath(named) === realPath(policy)) || line.includes(`--settings ${policy} `) || line.endsWith(`--settings ${policy}`);
  if (passed && hooked) return out(`guarded: started with ${policy}`);
  not(`this session was started without the kit's guards (its Bash guard and its Stop hook; ${named ? `--settings ${named}` : 'no --settings'}${passed ? ', a policy without both hooks' : ''})`);
}
// Every repo on this machine, for `recover --machine`: a file each in ~/.devteam, written by each
// dashboard's tick and the supervisor's own commands. The hub won't do: it lists what answers on the
// dashboard ports, and after a dead machine none does, which is exactly when this is needed.
// Named for the hub port, so a fixture has its own. One file each, so nothing there is shared.
export const machineRepoDir = () => path.join(os.homedir(), '.devteam', `repos-${HUB_PORT}`);
// Only a project's own runs record it: never a kit run in the temp folder or a session's scratchpad
// (a probe, a reviewer's check: one once showed on an owner's Overview as a project), nor one a
// worker or planner started, nor any run with DEVTEAM_HUB_RECORD=off (what a session's dashboard
// gives its tick, which runs as the supervisor). An explicit DEVTEAM_HUB_PORT is a fixture with a
// hub of its own, whose projects all live in the temp folder: it records as before, unless told off.
export const hubPortExplicit = () => !!process.env.DEVTEAM_HUB_PORT;
export const hubRecordOff = () => process.env.DEVTEAM_HUB_RECORD === 'off';
export const sessionRun = () => !!process.env.DEVTEAM_TICKET || !!process.env.DEVTEAM_FEATURE || ['worker', 'planner'].includes(process.env.DEVTEAM_ROLE);
// p is dir or inside it, by whole segments (/tmpx is not under /tmp)
export const within = (dir, p) => { const rel = path.relative(dir, p); return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel)); };
// The temp folders, resolved; never one that holds the home folder (a TMPDIR set that wide would
// make every real project a stray, and recover --machine would skip them all)
export const tempDirs = () => { const home = realPath(os.homedir()); return [...new Set([os.tmpdir(), process.env.TMPDIR].filter(Boolean).map((d) => realPath(path.resolve(d))))].filter((d) => !within(d, home)); };
export const scratchRootWhy = (root) => {
  // resolved as far as it exists: a record can name a root since deleted (/var is /private/var on macOS)
  const r = realPathMade(root);
  if (tempDirs().some((d) => within(d, r))) return 'under the temp folder';
  if (r.split(path.sep).includes('scratchpad')) return 'in a scratchpad';
  return null;
};
export function registerOnMachine() {
  try {
    const root = realPath(mainRoot);
    if (hubRecordOff() || (!hubPortExplicit() && (sessionRun() || scratchRootWhy(root)))) return;
    writeJson(path.join(machineRepoDir(), `${crypto.createHash('sha1').update(root).digest('hex').slice(0, 16)}.json`), { root, at: nowIso() });
  } catch {}
}
// The records, and the strays among them: a root in the temp folder or a scratchpad, recorded by a
// kit from before these were refused (or by hand). Ignored, and named by machine status for removal;
// a fixture's (explicit hub port) are its projects.
export function machineRecords() {
  let files = [];
  try { files = fs.readdirSync(machineRepoDir()).filter((f) => f.endsWith('.json')).sort(); } catch { return { roots: [], strays: [] }; }
  const strays = [];
  const roots = files.flatMap((f) => {
    let r;
    try { r = readJson(path.join(machineRepoDir(), f)).root; } catch { return []; }
    if (typeof r !== 'string' || !path.isAbsolute(r)) return [];
    const why = hubPortExplicit() ? null : scratchRootWhy(r);
    if (why) { strays.push({ file: f, why }); return []; }
    return [r];
  });
  return { roots: [...new Set(roots)].sort(), strays };
}
export const machineRepos = () => machineRecords().roots;
export const kitAt = (root) => path.join(root, 'docs', 'devteam', 'scripts', 'devteam.mjs');
// A sibling is started by the home that links it, unless the two link each other. Only for --force,
// where nothing says it was up: a repo that ran its own supervisor is a home whatever links to it.
export function siblingOf(root, repos) {
  const ownKey = remoteKeyAt(git(['config', '--get', 'remote.origin.url'], root) ?? root, root);
  const linksOf = (r) => repoLinksIn(path.join(r, 'docs', 'devteam', 'project', 'settings.md'));
  const links = (from, key) => linksOf(from).some(([, l]) => remoteKeyAt(l.remote, from) === key);
  return repos.find((h) => {
    if (h === root) return false;
    const homeKey = remoteKeyAt(git(['config', '--get', 'remote.origin.url'], h) ?? h, h);
    return links(h, ownKey) && !links(root, homeKey);
  }) ?? null;
}
// The projects this machine knows: the ones recorded in ~/.devteam, each adopted repo directly under
// an --in folder (a box keeps them in ~/code, and a kit older than the record never wrote one), and
// any the caller names. Resolved, so one checkout counts once however it was reached.
// Whole or not at all: a reader never sees half a file.
export function writeText(p, text) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, p);
}
export const isAdopted = (root) => fs.existsSync(kitAt(root)) && fs.existsSync(path.join(root, 'docs', 'devteam', 'project', 'settings.md'));
export function machineProjects(extra = []) {
  const under = listFlag('in').flatMap((d) => { try { return fs.readdirSync(path.resolve(d)).map((n) => path.join(path.resolve(d), n)).filter(isAdopted); } catch { return []; } });
  return [...new Set([...machineRepos(), ...under, ...extra].map(realPath))].sort();
}
// Another project's kit, for what it says about itself: never this kit folding its files by this
// kit's rules, since it can be older. As the operator, so a kit that has the role only reads; with
// nothing of this session's own home, ticket or pane, so nothing it runs is taken for ours.
export function projectKit(root, args, { timeout = 60000, maxBuffer } = {}) {
  const env = { ...process.env, DEVTEAM_ROLE: 'operator' };
  for (const k of ['DEVTEAM_HOME', 'DEVTEAM_RUN', 'DEVTEAM_PROJECT', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'TMUX_PANE']) delete env[k];
  const r = spawnSync(process.execPath, [kitAt(root), ...args], { cwd: root, env, encoding: 'utf8', timeout, ...(maxBuffer ? { maxBuffer } : {}), stdio: ['ignore', 'pipe', 'pipe'] });
  return r.status === 0 ? r.stdout : null;
}
export const projectJson = (root, args) => { try { return JSON.parse(projectKit(root, args) ?? 'null'); } catch { return null; } };
// Whether a repo's kit has recover, from its own help: what it says it does, however a later kit
// is written inside. help reads nothing of the repo's and writes nothing.
export const kitHasRecover = (root) => /^\s+recover \[/m.test(projectKit(root, ['help']) ?? '');
// Whether a repo's own kit starts its supervisor with the kit's guards, its Bash guard and its Stop hook
// (kit-1668): one whose help lists supervisor-policy (this change on, however its code is laid out), or
// whose code writes a supervisor policy holding both (v0.102.0 on): in its one script, or, from v0.127.0,
// in its modules under scripts/lib. Its help is run; its code is read: plain files only, never a link
// (a link read could only make a kit look guarded; final-5 F4). The two strings are split here, so this
// file, which a module kit's walk reads too, never holds them whole (final-5 F1).
export function kitStartsGuarded(root) {
  const GUARD_BASH = 'hooks: { PreToolUse: bashOkHook(), ' + 'Stop:';
  const GUARD_STOP = 'stop-ok ' + '--supervisor';
  if (/^\s+supervisor-policy\s/m.test(projectKit(root, ['help']) ?? '')) return true;
  const texts = [readText(kitAt(root)) ?? ''];
  const walk = (d) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.isFile() && e.name.endsWith('.mjs')) texts.push(readText(p) ?? ''); } };
  walk(path.join(path.dirname(kitAt(root)), 'lib'));
  return texts.some((t) => t.includes(GUARD_BASH)) && texts.some((t) => t.includes(GUARD_STOP));
}
// The supervisor's pane a repo noted, for the machine's commands: marked, on a kit with recover;
// bare, as it is written, on a kit older than recover, which never marks it (nor does legacyRecover,
// which writes only what that kit writes). Its supervisor has no role-less pane to take but by its
// own kit's rules, and supervisorPaneIn still holds it to its root and server.
export function notedPaneOf(root) {
  const run = path.join(root, 'docs', 'devteam', 'run');
  return kitHasRecover(root) ? markedPane(run) : readText(supervisorPaneFile(run))?.trim() || null;
}
// A window name tmux takes as it is: a dot or a colon in a target means a pane or a window.
export const tmuxName = (s) => s.replace(/[^\w.~-]/g, '-');
// The box's list of what was up before a restart (cloud/Dockerfile keeps it from what it saw each
// minute): `<seconds> <root>` a line, when it was first listed. A root alone is an older box's line,
// listed now. Past SUPERVISOR_UP_MAX_MS an entry says nothing any more, as a supervisor-up record.
export function readUpList(file) {
  const at = new Map();
  for (const l of (readText(file) ?? '').split('\n')) {
    const m = /^(?:(\d+) )?(\/.*)$/.exec(l.trim());
    if (!m) continue;
    const root = realPath(m[2]);
    const t = m[1] ? Number(m[1]) * 1000 : null;
    if (!at.has(root) || (t !== null && (at.get(root) === null || t > at.get(root)))) at.set(root, t);
  }
  return new Map([...at].map(([r, t]) => [r, t ?? Date.now()]).filter(([, t]) => Date.now() - t < SUPERVISOR_UP_MAX_MS));
}
// recover --machine [--was-up <list>] [--session s] [--in <dir>…] [--only <repo>]: each repo's own
// recover, one line each. --was-up: the roots listed were up before the restart (the box's list);
// a repo not listed has only its own record to go on. --session: every supervisor in that tmux
// session, in a window sup-<repo> (the box's home). Without --dry-run or --force, what couldn't
// start stays listed for the next try and the rest comes off.
export function recoverMachine() {
  const dry = !!flags['dry-run'];
  const force = !!flags.force;
  if (flags['was-up'] === true) die('recover --machine --was-up <file>: the list of roots that were up before the restart');
  const listFile = flagStr('was-up') ? path.resolve(flagStr('was-up')) : null;
  const session = flagStr('session');
  if (session && !NAME_FOR_TMUX.test(session)) die('--session is a tmux name');
  const only = flagStr('only');
  const listed = listFile ? readUpList(listFile) : new Map();
  const known = machineProjects([...listed.keys()]);
  if (only && !known.some((r) => path.basename(r) === only && isAdopted(r))) die(`no adopted repo "${only}" on this machine`);
  if (!known.length) return out('no repos recorded on this machine yet: run recover in each repo, or start its dashboard so it is recorded');
  const adopted = known.filter(isAdopted);
  const keep = new Set();
  let failed = false;
  for (const root of known) {
    const name = path.basename(root);
    if (only && name !== only) continue;
    if (!adopted.includes(root)) { out(`${name}: skipped (not an adopted repo here any more: ${root})`); continue; }
    const sib = force ? siblingOf(root, adopted) : null;
    if (sib) { out(`${name}: skipped (a sibling of ${path.basename(sib)})`); continue; }
    const wasUp = listed.has(root);
    const where = session ? { session, window: tmuxName(`sup-${name}`) } : null;
    let said;
    if (!kitStartsGuarded(root)) {
      // Its own kit would start a supervisor without the kit's guards (every kit before v0.102.0, those
      // from before recover included): nothing is asked of it, and it stays listed for the next try.
      if (listFile && !wasUp && !force) said = 'left stopped (not running before the restart; its kit has no guards: update it before --force)';
      else said = `NOT started (its kit would start a supervisor without the kit's guards, its Bash guard and its Stop hook, as every kit before v0.102.0 does: update that repo's kit to the latest release (README, Upgrading a project), then recover --machine --force --only ${name}, box-recover --force --only ${name} on a box)`;
    } else {
      // Each repo's own kit: a repo's kit can be another version, and its log and rules are its own.
      const env = { ...process.env };
      for (const k of ['DEVTEAM_HOME', 'DEVTEAM_RUN', 'DEVTEAM_PROJECT', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE']) delete env[k];
      const args = ['recover', ...(dry ? ['--dry-run'] : []), ...(force ? ['--force'] : []), ...(flags.fresh ? ['--fresh'] : []), ...(wasUp ? ['--was-up'] : []), ...(where ? ['--session', where.session, '--window', where.window] : [])];
      const r = spawnSync(process.execPath, [kitAt(root), ...args], { cwd: root, env, encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] });
      said = (r.stdout ?? '').trim() || `NOT started (${(r.stderr || r.error?.message || `exit ${r.status}`).trim().replace(/^devteam: /, '').slice(0, 200)})`;
      if (r.status !== 0) failed = true;
    }
    out(`${name}: ${said}`);
    if (said.startsWith('NOT started')) { failed = true; keep.add(root); }
  }
  if (listFile && !dry && !force) {
    const left = [...listed].filter(([r]) => keep.has(r) || (only && path.basename(r) !== only));
    if (left.length) writeText(listFile, left.map(([r, t]) => `${Math.floor(t / 1000)} ${r}\n`).join(''));
    else fs.rmSync(listFile, { force: true });
  }
  if (failed) process.exitCode = 1;
}
// ===== machine: every project on this machine, for whoever looks after it =====
//
// What a box's operator works from (process/operator.md), and the owner can run on a laptop: a digest
// of the machine and each project, a message into a project's supervisor, a line on the hub, and
// what a pane is at. Each runs from any directory, with this kit or a newer one than the projects':
// what a project says about itself comes from its own kit, and only plain files of its are read here.

// What a pane is at, from what is on it. Nothing is typed here. The agent's input box is the last box
// drawn at the bottom (between two rules); text in it is someone's unless it's dim, the harness's own
// suggestion, never the owner's words. A screen that shows no box is unknown.
// Anchored at the line's start (or a y/n at its end): with no input box drawn, a line that only
// mentions these words in the agent's prose isn't the harness asking.
export const PANE_DIALOG = /^(do you (trust|want to)|quick safety check|❯ *(yes|no)([, ]|$)|press enter to continue|yes, i accept|no, exit|select login method|paste code|.*text style)|(\[y\/n\]|\(y\/n\)) *$/i;
export const plainText = (s) => s.replace(/\x1b\[[0-9;]*m/g, '').replace(/ /g, ' ');
export function paneState(pane, cmd = (sh('tmux', ['list-panes', '-a', '-F', '#{pane_id}\t#{pane_current_command}']) ?? '').split('\n').map((l) => l.split('\t')).find(([id]) => id === pane)?.[1]) {
  if (cmd === undefined) return 'gone';
  if (SHELLS.has(cmd.replace(/^-/, ''))) return 'shell';
  if (!AGENT_PANE_CMD.test(cmd)) return 'other';
  const raw = (sh('tmux', ['capture-pane', '-e', '-p', '-t', pane]) ?? '').split('\n').filter((l) => l.trim()).slice(-20);
  // what the agent itself drew, as the kit reads a pane: a line of code, a diff or a quote never is
  const ui = raw.map((l) => plainText(l).trimStart()).filter((l) => !PANE_CODE.test(l));
  if (ui.some((l) => /^❯ *\d+\. /.test(l))) return 'dialog';
  const rules = raw.map((l, i) => (/^ *─+ *$/.test(plainText(l)) ? i : -1)).filter((i) => i !== -1);
  const [a, b] = rules.slice(-2);
  // Claude Code's mark is ❯; Codex's is ›, at the start of its line
  const at = rules.length >= 2 ? raw.findIndex((l, i) => i > a && i < b && (l.includes('❯') || /^\s*›/.test(plainText(l)))) : -1;
  const input = at === -1 ? null : raw[at];
  // With an input box up, the words of a dialog above it are only something the agent said.
  // Codex marks what the owner said with the › of its menus, so that counts only with no box up.
  if (!input && ui.some((l) => PANE_DIALOG.test(l) || /^› *\d+\. /.test(l))) return 'dialog';
  const busy = ui.some((l) => PANE_BUSY.test(l));
  if (!busy && ui.some((l) => LIMIT_BANNER.test(l) || PANE_LIMIT_LINE.test(l))) return 'limit';
  if (input === null) return 'unknown';
  // every row of the box after its mark, less any dim text: what was really typed, if anything
  const first = input.slice((/^\s*›/.test(plainText(input)) ? input.indexOf('›') : input.lastIndexOf('❯')) + 1);
  const typed = [first, ...raw.slice(at + 1, b)].join('\n').replace(/\x1b\[2m[^]*?(?=\x1b\[(?:0|22)?m|$)/g, '');
  if (plainText(typed).trim()) return 'typing';
  return busy ? 'busy' : 'ready';
}
// The owner's floor (kit-618, terminal@1 §11): the keys route records `<ms> done|open` on the
// supervisor's pane as @devteam-owner-floor, and while it holds no kit writer types there or presses
// Enter. Whether it still holds, read by a writer under the pane's typing lock (or, release: false,
// by a reader that only looks). With no floor, false, and nothing more is read. A value that doesn't
// parse is open, from time 0. A pane at a shell or gone took the owner's line with its agent: both
// marks go, and false, before the settle. Within 3 s of its stamp (or up to 3 s ahead of it) it
// holds. After: on a prompt read readable, ready or busy release it, and so do a dialog or a limit
// a done floor; on one never read, a done floor is released and an open one holds. A release unsets
// it, or the kit's own half-typed line would later read typing and hold its next write.
export function ownerLineOpen(pane, { release = true, unread = false } = {}) {
  const SETTLE_MS = 3000;
  // the pane's command in the same read: a pane this read found is never gone by a second call failing
  const got = sh('tmux', ['display', '-p', '-t', pane, '#{pane_id}\tD#{pane_dead}\tC#{pane_current_command}\tR#{@devteam-prompt-readable}\tF#{@devteam-owner-floor}']);
  const c = got?.indexOf('\tC') ?? -1;
  const r = c === -1 ? -1 : got.indexOf('\tR', c + 2);
  const f = r === -1 ? -1 : got.indexOf('\tF', r + 2);
  if (f === -1) return unread;
  const floor = got.slice(f + 2);
  if (!floor) return false;
  const [id, dead] = got.slice(0, c).split('\tD');
  const m = /^(\d{13}) (done|open)$/.exec(floor);
  const at = m ? Number(m[1]) : 0;
  const kind = m ? m[2] : 'open';
  // a dead pane tmux keeps (remain-on-exit) still names its last command: gone, whatever it names
  const s = dead === '1' ? 'gone' : paneState(id, got.slice(c + 2, r));
  if (s === 'shell' || s === 'gone') {
    sh('tmux', ['set-option', '-p', '-u', '-t', id, '@devteam-owner-floor', ';', 'set-option', '-p', '-u', '-t', id, '@devteam-prompt-readable']);
    return false;
  }
  const readable = promptReadable(id, s, got.slice(r + 2, f));
  const age = Date.now() - at;
  if (age < SETTLE_MS && age >= -SETTLE_MS) return true;
  const released = readable ? s === 'ready' || s === 'busy' || (kind === 'done' && (s === 'dialog' || s === 'limit')) : kind === 'done';
  if (!released) return true;
  if (release) sh('tmux', ['set-option', '-p', '-u', '-t', id, '@devteam-owner-floor']);
  return false;
}
// Whether the pane's prompt has ever been read as one (@devteam-prompt-readable, the first time
// at ready, busy or typing, recorded then): until it has, a floor's release can't trust a reading.
export function promptReadable(pane, s, mark = sh('tmux', ['display', '-p', '-t', pane, '#{@devteam-prompt-readable}'])) {
  if (mark) return true;
  if (!['ready', 'busy', 'typing'].includes(s)) return false;
  sh('tmux', ['set-option', '-p', '-t', pane, '@devteam-prompt-readable', String(Date.now())]);
  return true;
}
export const machineUsage = 'usage: machine status [--questions | --knowledge] [--in <dir>…] [--notes <file>] | machine tell <repo> <message> | machine alert <text> | machine alert --clear | machine limit-state <pane> | machine pane-state <pane> | machine memory [--since 24h] [--per-ticket] [--json] | machine health [--json] | machine accounts [--use ccswap [--approved <question>] | --use claude-swap] | machine boot-notice | machine events [n] | machine prune [--quick] [--apply] [--json] [--only <class>[,<class>…]] | machine prune --restore [<id>|<path>|<run>]';
// tell and alert speak on the machine: the operator's, or the owner's at a terminal; never a session
// in a fleet, which would be speaking as someone else.
export function machineSpeaker(what) {
  const role = process.env.DEVTEAM_ROLE;
  if (['supervisor', 'worker', 'planner'].includes(role) || logWriter() !== 'supervisor') die(`machine ${what}: the operator's or the owner's, not from a ${role || logWriter()} session`);
}
export function cmdMachine() {
  const sub = positional[0];
  const words = rest ?? positional.slice(1);
  if (sub === 'pane-state') {
    if (!positional[1]) die(machineUsage, 2);
    return out(paneState(positional[1]));
  }
  if (sub === 'limit-state') {
    if (!positional[1]) die(machineUsage, 2);
    return out(limitState(positional[1]));
  }
  if (sub === 'alert') return machineAlert(words);
  if (sub === 'tell') return machineTell(words);
  if (sub === 'memory') return cmdMachineMemory();
  if (sub === 'health') return machineHealth();
  if (sub === 'boot-notice') return machineBootNotice();
  if (sub === 'events') return machineEvents();
  if (sub === 'prune') return machinePrune();
  if (sub === 'accounts') return accountsMove(flags.use === undefined ? undefined : flagStr('use') ?? '', { approved: flags.approved === undefined ? null : flagStr('approved') ?? '' });
  if (sub === 'status') return flags.questions ? machineQuestions() : flags.knowledge ? machineKnowledge() : machineStatus();
  die(machineUsage, 2);
}
// machine health [--json]: the machine's live health from its hub (box-health@1, the comment above
// boxHealthProblem): GET /box-health.json on loopback, checked by boxHealthProblem, then one line a
// section in plain words, each only when the answer has it, or the answer itself with --json. No hub,
// a hub without the route (an older kit's, or its sampling off), another status or an answer the
// contract refuses: one sentence, exit 1, nothing on stdout. Every helper is nested here.
export async function machineHealth() {
  if (positional[1] !== undefined) die(machineUsage, 2);
  const where = `127.0.0.1:${HUB_PORT}`;
  const ask = (q) => new Promise((resolve) => {
    let done = false;
    const end = (v) => { if (!done) { done = true; clearTimeout(timer); resolve(v); } };
    const req = http.get({ host: '127.0.0.1', port: HUB_PORT, path: q, headers: { host: where } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return end({ status: res.statusCode }); }
      const parts = [];
      let size = 0;
      res.on('data', (b) => {
        if (size > BOX_HEALTH_MAX_BYTES) return;
        parts.push(b); size += b.length;
        if (size > BOX_HEALTH_MAX_BYTES) { req.destroy(); end({ status: 200, text: Buffer.concat(parts).subarray(0, BOX_HEALTH_MAX_BYTES + 1).toString('utf8') }); }
      });
      res.on('end', () => end({ status: 200, text: Buffer.concat(parts).toString('utf8') }));
      res.on('error', () => end(null));
    });
    req.on('error', () => end(null));
    const timer = setTimeout(() => { req.destroy(); end(null); }, 10000);
  });
  // an older hub knows no reclaim=1 and refuses it: it is asked as it always was
  let got = await ask('/box-health.json?reclaim=1');
  if (got?.status === 400) got = await ask('/box-health.json');
  if (!got) die(`machine health: no hub answers on ${where}`);
  if (got.status === 404) die(`machine health: the hub on ${where} has no box health (an older kit's hub, or its sampling is off)`);
  if (got.status !== 200) die(`machine health: the hub on ${where} answered ${got.status}`);
  const bad = boxHealthProblem(got.text);
  if (bad) die(`machine health: the hub's answer isn't box-health@1: ${bad}`);
  const a = JSON.parse(got.text);
  // JSON.stringify escapes C0 only: DEL and C1 are written as \u escapes too, so none reaches the
  // terminal, and the JSON still parses to the hub's answer
  if (flags.json) return out(JSON.stringify(a, null, 2).replace(/[\u007f-\u009f]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`));

  const has = (v) => v !== undefined && v !== null;
  const num = (n) => String(Number(n.toFixed(1)));
  const gb = (b) => `${num(b / 1e9)} GB`;
  const pct = (share) => `${Math.round(share * 100)}%`;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const when = (iso) => { const d = new Date(iso); const two = (n) => String(n).padStart(2, '0'); return `${MON[d.getUTCMonth()]} ${d.getUTCDate()} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`; };
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const join = (xs, sep) => xs.filter(Boolean).join(sep);
  const bare = (s) => s.replace(/\.$/, '');
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  // a text from the answer, with each control character shown as ?: the contract checks only its
  // length, and a newline or an escape would break the line or reach the terminal
  const clean = (t) => String(t).replace(/[\u0000-\u001f\u007f-\u009f]/g, '?');
  const STATUS = { token_expired: 'its login has expired', relogin_required: 'needs a new login' };
  // the contract's sentences for what_if.why and headroom.claude_why, and for a word it doesn't know
  const WHY = {
    'no-cswap': "Token use isn't forecast without cswap's numbers.", measuring: 'The token forecast needs more readings.',
    'no-projection': 'There is no token forecast now.', 'too-many': 'The pool is too large for a forecast.',
    'no-claude-use': 'No Claude use was measured on this machine in the last hour.', 'none-measured': "No worker's token use is measured.",
    'none-by-workers': "None of the last hour's measured Claude use is by a worker.",
  };
  const CLAUDE_WHY = ['no-cswap', 'measuring', 'no-projection', 'no-claude-use', 'none-by-workers'];
  const whySay = (w) => (Object.hasOwn(WHY, w) ? WHY[w] : 'There is no token forecast now.');
  const claudeWhySay = (w) => (w === 'lasts' ? "Claude capacity doesn't limit it." : CLAUDE_WHY.includes(w) ? WHY[w] : 'There is no Claude limit to state now.');
  const waited = (what, o) => (has(o.some10) || has(o.some60) ? `tasks waited ${what} ${join([has(o.some10) && `${Math.round(o.some10)}% of the last 10 seconds`, has(o.some60) && `${Math.round(o.some60)}% of the last minute`], ' and ')}` : null);

  const room = (h) => {
    // a headroom with nothing in it is a section with every clause missing: no line
    if (!Object.keys(h).some((k) => k !== 'max_workers')) return null;
    const BINDS = { memory: 'memory', cpu: 'CPU', claude: 'Claude capacity', ready: 'ready tickets' };
    const limits = join([has(h.memory) && `memory ${h.memory}`, has(h.cpu) && `CPU ${h.cpu}`, has(h.claude) && `Claude ${h.claude}`], ', ');
    const first = has(h.room)
      ? `${h.room === 0 ? 'no more workers' : plural(h.room, 'more worker', 'more workers')}${has(h.binds) ? `, held by ${Object.hasOwn(BINDS, h.binds) ? BINDS[h.binds] : clean(h.binds)}` : ''}${limits ? ` (${limits})` : ''}`
      : `not measured here${limits ? ` (${limits})` : ''}`;
    const unknown = h.ready_unknown?.length ? `not counting ${h.ready_unknown.map(clean).join(', ')}, whose ${h.ready_unknown.length === 1 ? "count isn't" : "counts aren't"} known` : null;
    const ready = has(h.ready) ? join([plural(h.ready, 'ticket ready', 'tickets ready'), has(h.starts) ? `${h.starts} can start now` : unknown], ', ') : unknown;
    return join([first, ready, has(h.claude_why) && `Claude: ${bare(claudeWhySay(h.claude_why))}`], '; ');
  };
  // headroom.max_workers: the most workers in all, the limit that binds, the others, and words to raise it
  const most = (x) => {
    const NAMES = { memory: 'memory', cpu: 'CPU', claude: 'Claude capacity', disk: 'disk' };
    const fig = (k) => (k === 'disk' ? `disk ~${x.disk}${x.disk_estimate ? ' by estimate' : ''}` : k === 'claude' ? `Claude ${x.claude}${x.claude_now ? ' until a reset' : ''}` : `${NAMES[k]} ${x[k]}`);
    const others = join([...['cpu', 'memory', 'claude', 'disk'].filter((k) => k !== x.binds && has(x[k])).map(fig),
      !has(x.claude) && has(x.claude_at_least) && !x.most_at_least && `Claude over ${x.claude_at_least}`], ', ');
    const unknown = ['cpu', 'memory', 'claude', 'disk'].filter((k) => !has(x[k]) && !(k === 'claude' && has(x.claude_at_least))).map((k) => NAMES[k]);
    const held = x.binds === 'claude' ? (x.claude_now ? 'Claude capacity until a reset' : 'sustained Claude capacity') : Object.hasOwn(NAMES, x.binds) ? NAMES[x.binds] : clean(x.binds);
    const first = !has(x.most) ? `not measured yet${others ? ` (${others})` : ''}`
      : x.most_at_least ? `at least ${plural(x.most, 'worker')}: Claude capacity lasts past the forecast's ${x.most} and is unknown beyond${others ? ` (${others})` : ''}`
        : `about ${plural(x.most, 'worker')}, held by ${held}${others ? ` (${others})` : ''}`;
    const partial = !has(x.cpu) || !has(x.memory);
    const tips = (x.suggest ?? []).map((t) => clean(t));
    return join([first, `${plural(x.now, 'worker holds a slot', 'workers hold a slot')} now`, unknown.length && `not measured${partial ? ' yet' : ''}: ${unknown.join(', ')}${partial && has(x.most) ? ' (partial)' : ''}`, tips.length && `to raise it: ${tips.join(' ')}`], '; ');
  };
  const cpu = (c) => {
    const use = has(c.used) && has(c.limit) ? `${num(c.used)} of ${num(c.limit)} cores in use` : has(c.used) ? `${num(c.used)} cores in use` : has(c.limit) ? `the box may use ${num(c.limit)} cores` : null;
    const first = join([use, has(c.some60) && `tasks waited for CPU ${Math.round(c.some60)}% of the last minute`, has(c.throttled) && `held at the limit ${pct(c.throttled)} of the time`], ', ');
    const load = c.load?.length ? `load ${c.load.map(num).join(', ')}${c.load_scope === 'host' ? " (the host's)" : ''}` : null;
    return join([first, load], '; ');
  };
  const memory = (m) => {
    const use = has(m.used) && has(m.max) ? `${gb(m.used)} in use of ${gb(m.max)}` : has(m.used) ? `${gb(m.used)} in use` : has(m.max) ? `${gb(m.max)} in all` : null;
    const swap = m.swap_max === 0 ? 'no swap' : has(m.swap_max) && has(m.swap_used) ? `swap ${gb(m.swap_used)} of ${gb(m.swap_max)}` : null;
    return join([join([use, has(m.ceiling) && `new sessions wait at ${pct(m.ceiling)}`], ', '), has(m.available) && `${gb(m.available)} available`, swap, has(m.some60) && `tasks waited for memory ${Math.round(m.some60)}% of the last minute`], '; ');
  };
  const disk = (d) => join([`${gb(d.free)} free of ${gb(d.total)}`, has(d.inodes_free) && d.inodes > 0 && `${pct(d.inodes_free / d.inodes)} of inodes free`,
    has(d.bytes_per_hour) && (Math.abs(d.bytes_per_hour) < 0.05e9 ? 'free space steady' : `free space ${d.bytes_per_hour < 0 ? 'falling' : 'rising'} ${gb(Math.abs(d.bytes_per_hour))} an hour`)], ', ');
  const io = (o) => join([waited('on IO', o), has(o.full60) && `all stalled ${Math.round(o.full60)}% of the last minute`], ', ');
  const claude = (c) => {
    const act = c.accounts.find((x) => x.active);
    const left = act ? join([has(act.week_left) && `${Math.round(act.week_left)}% of its week`, has(act.five_left) && `${Math.round(act.five_left)}% of its 5 hours`], ' and ') : '';
    const accounts = `${plural(c.accounts.length, 'account')}${act ? `, ${clean(act.label)} active${left ? ` with ${left} left` : ''}` : ''}`;
    const sick = c.accounts.filter((x) => has(x.status) && x.status !== 'ok');
    const burn = has(c.rate) ? `burning ${c.rate.toFixed(1)}% of an account's week an hour${has(c.rate_hours) ? ` over the last ${plural(c.rate_hours, 'hour')}` : ''}` : 'measuring the burn rate';
    const p = c.projection;
    const course = !p ? null : p.lasts ? 'lasts past every reset at this rate' : join([has(p.runs_out_at) && `runs out ${when(p.runs_out_at)}${sick.length ? ' at the earliest' : ''}`, has(p.next_reset_at) && `next reset ${when(p.next_reset_at)}`], ', ');
    let park = null;
    if (p && !p.lasts) {
      const row = (r) => `${clean(r.fleet)}${has(r.port) ? ` on ${r.port}` : ''}${r.goals.length ? ` (${r.goals.map((g) => clean(g.title)).join(' and ')})` : ''}`;
      const enough = (c.park ?? []).filter((r) => r.enough);
      if (!c.park || !has(p.safe_rate)) park = 'no parking would make it last';
      else if (!c.park.length) park = 'no running goal to park';
      else if (enough.length === 1) park = `parking ${row(enough[0])} would make it last`;
      else if (enough.length) park = `parking one of these would make it last: ${enough.map(row).join(', ')}`;
      else {
        const share = c.park.reduce((s, r) => s + r.share, 0);
        const together = has(c.rate) && c.rate * (1 - share) <= p.safe_rate;
        park = `parking all of these ${together ? 'would make it last' : "slows it but won't make it last"}: ${c.park.map(row).join(', ')}`;
      }
    }
    return join([accounts, sick.length && `needs attention: ${sick.map((x) => `${clean(x.label)} (${Object.hasOwn(STATUS, x.status) ? STATUS[x.status] : clean(x.status)})`).join(', ')}`, burn, course, park], '; ');
  };
  const forecast = (w) => {
    const now = `${plural(w.now, 'worker holds a slot', 'workers hold a slot')}${has(w.measured) ? `, ${w.measured} of them measured` : ''}`;
    const steps = w.steps ?? [];
    let tokens;
    if (has(w.most_that_lasts)) {
      const top = steps.length && w.most_that_lasts === steps.at(-1).workers;
      const next = steps.find((s) => s.workers === w.most_that_lasts + 1 && s.lasts === false);
      tokens = join([`tokens last with ${top ? `${w.most_that_lasts} workers or more` : `up to ${plural(w.most_that_lasts, 'worker')}`}`,
        next && `at ${next.workers} they run out ${when(next.runs_out_at)}${has(next.paused_until) ? ` and work pauses until ${when(next.paused_until)}` : ''}`], '; ');
    } else if (steps.some((s) => has(s.lasts))) {
      const at = steps.find((s) => s.workers === w.now) ?? steps.find((s) => s.lasts === false);
      tokens = `no number of workers lasts${at?.runs_out_at ? `: at ${at.workers} they run out ${when(at.runs_out_at)}${at.paused_until ? ` and work pauses until ${when(at.paused_until)}` : ''}` : ''}`;
    } else tokens = has(w.why) ? lower(bare(whySay(w.why))) : null;
    const full = has(w.memory_full_at) ? `memory is full at ${plural(w.memory_full_at, 'worker')}${has(w.cpu_full_at) ? `, CPU at ${w.cpu_full_at}` : ''}` : has(w.cpu_full_at) ? `CPU is full at ${plural(w.cpu_full_at, 'worker')}` : null;
    return join([now, tokens, full], '; ');
  };
  const pool = (p) => {
    const counted = p.projects.filter((x) => has(x.workers));
    const n = counted.length ? counted.reduce((s, x) => s + x.workers, 0) : p.allocated.length;
    const planners = p.projects.reduce((s, x) => s + (x.planners ?? 0), 0);
    const first = `${plural(n, 'worker holds a slot', 'workers hold a slot')} in ${plural(p.projects.length, 'project')}${planners ? `, beside ${plural(planners, 'planner')}` : ''}`;
    const measured = p.allocated.filter((r) => r.tokens.state === 'measured').length;
    const tokens = p.allocated.length ? `tokens measured for ${measured} of ${p.allocated.length < n ? `the ${p.allocated.length} listed` : p.allocated.length}` : null;
    const idle = p.allocated.filter((r) => r.agent === false).length;
    const tests = p.allocated.reduce((s, r) => s + (r.tests?.n ?? 0), 0);
    const strays = p.strays?.length ? `${plural(p.strays.length, 'group')} of stray processes, ${p.strays.reduce((s, x) => s + x.n, 0)} in all` : null;
    return join([first, tokens, idle && `${idle} with no agent running`, tests && plural(tests, 'test run'), p.recent.length && `${p.recent.length} left a slot in the last 24 hours`, strays], '; ');
  };
  const box = (b) => {
    const up = join([has(b.started_at) && `up since ${when(b.started_at)}`, has(b.oom_kills) && `${plural(b.oom_kills, 'out-of-memory kill')} since`], ', ');
    const kit = has(b.kit) ? `kit ${clean(b.kit)}${has(b.latest) ? (b.latest === b.kit ? ', the latest' : `, ${clean(b.latest)} is out`) : ''}` : null;
    const reclaim = b.reclaim ? `reclaimable: ${gb(b.reclaim.bytes)}, ${plural(b.reclaim.processes, 'process', 'processes')} (machine prune)` : null;
    return join([up, b.github && `GitHub calls ${b.github.left} of ${b.github.limit} left`, kit, reclaim], '; ');
  };
  const lines = [
    ['room', a.headroom && room(a.headroom)], ['max', a.headroom?.max_workers && most(a.headroom.max_workers)], ['cpu', a.now.cpu && cpu(a.now.cpu)], ['memory', a.now.memory && memory(a.now.memory)],
    ['disk', a.now.disks?.length && a.now.disks.map(disk).join('; ')], ['io', a.now.io && io(a.now.io)], ['claude', a.claude && claude(a.claude)],
    ['forecast', a.pool?.what_if && forecast(a.pool.what_if)], ['pool', a.pool && pool(a.pool)], ['box', a.box && box(a.box)],
  ].filter(([, words]) => words);
  if (!lines.length) return out('health: nothing read yet');
  for (const [label, words] of lines) out(`${label}: ${words}`);
}
// The operator's word to the owner, on the hub and their devices: one line, in the file every
// kit's hello reads (boxAlert), whatever its version.
export function machineAlert(words) {
  machineSpeaker('alert');
  const f = path.join(os.homedir(), '.box', 'alert');
  if (flags.clear || (words.length === 1 && words[0] === '--clear')) { fs.rmSync(f, { force: true }); return out('alert cleared'); }
  const text = capBytes(words.join(' ').replace(/[\r\n]/g, ' ').replace(/^ +| +$/g, ''), 200);
  if (!text) die(machineUsage, 2);
  writeText(f, `${text}\n`);
  out(`alert raised: ${text}`);
}
// An Enter that arrives as the agent redraws can be lost, and the line would then merge with
// whatever is typed there next: pressed again, as the kit's lost Enter does, up to TELL_ENTER_TRIES
// in all, each after a longer wait (a loaded machine redraws slowly). False when it's still there.
export const TELL_ENTER_TRIES = 3;
// Run under machine tell's typing lock, so no owner post arrives meanwhile; a floor set by a writer
// that takes no lock (an older kit) is read before each retry, and presses nothing: 'floor'.
export function enterLanded(p) {
  const settle = (n) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Number(process.env.DEVTEAM_TELL_SETTLE_SECONDS ?? 1) * 1000 * n);
  settle(1);
  for (let tries = 1; paneState(p) === 'typing'; tries++) {
    if (tries >= TELL_ENTER_TRIES) return false;
    if (ownerLineOpen(p)) return 'floor';
    tmux(['send-keys', '-t', p, 'Enter']);
    typeLock.touch();
    settle(tries + 1);
  }
  return true;
}
// A message into a project's supervisor, only ever a supervisor: the operator's to ask or tell,
// never the owner's word. Never the pane this runs in, and never one at anything but its prompt.
export const TELL_PREFIX = "From the operator (information, not an owner answer; record nothing as the owner's from this): ";
export function machineTell(words) {
  machineSpeaker('tell');
  const [name, ...msg] = words;
  if (!name || /[/\\]/.test(name) || name === '.' || name === '..') die(machineUsage, 2);
  const say = (s, code) => { out(`${name}: ${s}`); process.exitCode = code; };
  const roots = machineProjects().filter((r) => path.basename(r) === name && isAdopted(r));
  if (!roots.length) return say('no such adopted repo here', 1);
  if (roots.length > 1) return say(`more than one adopted repo of that name here (${roots.join(', ')})`, 1);
  const [root] = roots;
  const text = capBytes(msg.join(' ').replace(/[\r\n]/g, ' ').replace(/ {2,}/g, ' ').trim(), 2000);
  if (!text) die(machineUsage, 2);
  let rec = null;
  try { rec = readJson(path.join(root, 'docs', 'devteam', 'run', 'supervisor-up.json')); } catch {}
  const p = supervisorPaneIn(root, notedPaneOf(root), rec && typeof rec === 'object' ? rec : null, { strict: true });
  if (!p || p === process.env.TMUX_PANE) return say('not told: no supervisor is up in its root', 3);
  // from the look to the last Enter under the pane's typing lock, in that root's run folder (kit-618)
  const held = typeLock.run(p, (outer) => {
    if (outer && ownerLineOpen(p)) return say("not told: the owner's line is open", 3);
    const s = paneState(p);
    if (!['ready', 'busy'].includes(s)) return say(`not told: its pane is at ${s}`, 3);
    if (!tmux(['send-keys', '-t', p, '-l', `${TELL_PREFIX}${text}`]) || !tmux(['send-keys', '-t', p, 'Enter'])) return say(`not told: could not type into pane ${p}`, 3);
    typeLock.touch();
    const landed = enterLanded(p);
    if (landed === 'floor') return say(`not delivered: the owner began a line in its terminal (pane ${p}) after the message was typed; look at it before anyone types there`, 3);
    if (!landed) return say(`not delivered: the message is still in its input (pane ${p}) after ${TELL_ENTER_TRIES} presses; clear it before anyone types there`, 3);
    say(`told (pane ${p})`, 0);
  }, { run: path.join(root, 'docs', 'devteam', 'run') });
  if (held.busy) say('not told: its terminal is busy; try again', 3);
}
// ===== machine prune: what a machine holds that nothing needs any more =====
