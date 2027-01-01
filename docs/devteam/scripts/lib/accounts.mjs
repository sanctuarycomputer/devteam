/* imports start */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ACCOUNTS_RESUMED } from './state.mjs';
import { DASHBOARD_TICK_FILE } from './state.mjs';
import { HUB_PORT } from './dashboard/data.mjs';
import { LIMIT_BANNER } from './state.mjs';
import { PANE_API_ERROR } from './panes.mjs';
import { PANE_BUSY } from './panes.mjs';
import { PANE_CODE } from './graph.mjs';
import { PANE_MARK } from './graph.mjs';
import { PANE_SHELL } from './panes.mjs';
import { PANE_TRUST } from './graph.mjs';
import { PANE_WAITS } from './graph.mjs';
import { PANE_WORKING } from './panes.mjs';
import { SHELLS } from './sessions.mjs';
import { SUPERVISOR_NOT_WINDOW } from './recover.mjs';
import { SUPERVISOR_QUIET_LOOKS } from './hub/health-room.mjs';
import { TMUX_TIMEOUT_MS } from './base.mjs';
import { WATCHDOG_FILE } from './state.mjs';
import { appendLog } from './log-sync.mjs';
import { approvalOf } from './panes.mjs';
import { approvedBy } from './panes.mjs';
import { byTime } from './log-sync.mjs';
import { correctionOf } from './log-sync.mjs';
import { currentCause } from './holds.mjs';
import { die } from './base.mjs';
import { draining } from './fleet.mjs';
import { dropHeld } from './panes.mjs';
import { dropLogCache } from './log-sync.mjs';
import { endSession } from './sessions.mjs';
import { execFileSync } from 'node:child_process';
import { flags } from './state.mjs';
import { fleetDownAt } from './recover.mjs';
import { git } from './base.mjs';
import { handledMessages } from './log-sync.mjs';
import { hasPathAt } from './repos.mjs';
import { heldDir } from './panes.mjs';
import { heldFiles } from './panes.mjs';
import { heldLock } from './panes.mjs';
import { heldPending } from './panes.mjs';
import { holdLine } from './panes.mjs';
import { holdWords } from './holds.mjs';
import { hostState } from './host.mjs';
import { hubRecordOff } from './recover.mjs';
import { isAgentArgs } from './recover.mjs';
import { isHeld } from './graph.mjs';
import { isObj } from './canvas-command.mjs';
import { lastPhaseOf } from './fleet.mjs';
import { liveLogDir } from './log.mjs';
import { loadSettings } from './settings.mjs';
import { logObjects } from './log-sync.mjs';
import { mainLog } from './repos.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { memo } from './graph.mjs';
import { memoryFull } from './hub/operator.mjs';
import { mergeShaFor } from './repos.mjs';
import { mergedAt } from './repos.mjs';
import { mergedAtSha } from './fleet.mjs';
import { movingFleet } from './holds.mjs';
import { notSupervisorPane } from './panes.mjs';
import { nowIso } from './base.mjs';
import { onBox } from './hub/operator.mjs';
import { otherAccountDialog } from './panes.mjs';
import { ourWindows } from './base.mjs';
import { out } from './base.mjs';
import { ownerLineOpen } from './recover.mjs';
import { ownerSaysYes } from './acks.mjs';
import { paneDraftIn } from './panes.mjs';
import { paneKey } from './panes.mjs';
import { paneReadyIn } from './panes.mjs';
import { paneScreen } from './panes.mjs';
import { parkRulingSent } from './holds.mjs';
import { parseLines } from './log.mjs';
import { pidLive } from './hub/health-room.mjs';
import { planners } from './panes.mjs';
import { plural } from './questions.mjs';
import { processStart } from './recover.mjs';
import { projectRel } from './state.mjs';
import { questionWaitsOn } from './secrets.mjs';
import { questions } from './log-sync.mjs';
import { readJson } from './base.mjs';
import { readLog } from './log-sync.mjs';
import { readPreviews } from './previews.mjs';
import { readText } from './base.mjs';
import { realOrSelf } from './state.mjs';
import { recordsInHomeId } from './repos.mjs';
import { recordsWorktreePath } from './sessions.mjs';
import { repo } from './repos.mjs';
import { repoOfTicket } from './repos.mjs';
import { repoOfTicketLink } from './repos.mjs';
import { repoReadable } from './repos.mjs';
import { report } from './log-rules.mjs';
import { resolvePane } from './sessions.mjs';
import { runDir } from './state.mjs';
import { sendLine } from './sessions.mjs';
import { sentFile } from './panes.mjs';
import { sessionEndedAt } from './sessions.mjs';
import { sessionMarkerPrefix } from './sessions.mjs';
import { sessionMode } from './holds.mjs';
import { sessionOf } from './fleet.mjs';
import { setDieThrows } from './base.mjs';
import { settledByLanding } from './sessions.mjs';
import { setupMarker } from './check-ticket.mjs';
import { setupSlots } from './check-ticket.mjs';
import { sh } from './base.mjs';
import { shq } from './scores.mjs';
import { spawnSync } from 'node:child_process';
import { stopPreviewsOf } from './previews.mjs';
import { supervisorCheckedAt } from './threads.mjs';
import { supervisorTarget } from './sessions.mjs';
import { suspendIdleProblem } from './hub/operator.mjs';
import { threadViews } from './threads.mjs';
import { ticketMode } from './holds.mjs';
import { tickets } from './graph.mjs';
import { tmux } from './sessions.mjs';
import { tmuxSession } from './base.mjs';
import { tmuxTarget } from './base.mjs';
import { tmuxWindowList } from './sessions.mjs';
import { tryLock } from './log.mjs';
import { typeLock } from './log.mjs';
import { typeNow } from './sessions.mjs';
import { warn } from './base.mjs';
import { withLock } from './log.mjs';
import { withSupervisorPolicy } from './responder.mjs';
import { workerState } from './graph.mjs';
import { worktreeRepo } from './pr-checks.mjs';
import { writeJson } from './base.mjs';
import { writeJsonAtomic } from './probes.mjs';
/* imports end */
export const ACCOUNTS_FRESH_MS = 10 * 60000;
// A session that keeps stopping is left alone and reported (restart_gave_up): at most one restart
// per 10 minutes and 3 in any 6 hours. Older attempts expire, so it recovers without a person.
export const RESTART_EVERY_MS = 10 * 60000;
export const RESTART_SPAN_MS = 6 * 3600000;
export const RESTART_MAX = 3;
// Under the dashboard's 120 s SIGKILL of a tick, whatever cswap took before it: each relaunch or
// restart has up to 100 s, and another starts only with at least 30 s (100 s, after the first, for a
// relaunch whose repo has a worktree_setup) of the tick's 110 left.
export const RESTART_CHILD_MS = 100000;
export const RESTART_TICK_MS = 110000;
export const RESTART_MIN_MS = 30000;
// How long a dashboard read waits on a dashboard-data run before it has the last good data instead
// (0 is no wait at all; anything that isn't a number is the default).
export const DATA_WAIT_MS = ((n) => (process.env.DEVTEAM_DATA_WAIT_MS?.trim() && Number.isFinite(n) && n >= 0 ? n : 20000))(Number(process.env.DEVTEAM_DATA_WAIT_MS));
// A dashboard-data build slower than this is a slow project's: a read there is answered at once from
// the last good build while a newer one runs (cmdDashboard's /api/data), and a quicker project's read
// waits for a current build as before. DEVTEAM_DATA_QUICK_MS is for tests only, not a setting.
export const DATA_QUICK_MS = ((n) => (process.env.DEVTEAM_DATA_QUICK_MS?.trim() && Number.isFinite(n) && n >= 0 ? n : 5000))(Number(process.env.DEVTEAM_DATA_QUICK_MS));
// How long a dashboard serves a finished dashboard-data build again (kit-595): 20 s after it ended,
// while it is still current (cmdDashboard's dataEpoch). DEVTEAM_DATA_REUSE_MS is for tests only, not a
// setting: test/presence-changed.test.mjs sets 3000 to keep checking kit-633's 3 s start gap. Anything
// that isn't a number of at least 0 is the default.
export const DATA_REUSE_MS = ((n) => (process.env.DEVTEAM_DATA_REUSE_MS?.trim() && Number.isFinite(n) && n >= 0 ? n : 20000))(Number(process.env.DEVTEAM_DATA_REUSE_MS));
// The least a dashboard-data build is given before it is stopped (cmdDashboard's buildLimit), 5
// minutes. DEVTEAM_DATA_LIMIT_MIN_MS is for tests only, not a setting.
export const DATA_LIMIT_MIN_MS = ((n) => (process.env.DEVTEAM_DATA_LIMIT_MIN_MS?.trim() && Number.isFinite(n) && n >= 0 ? n : 5 * 60000))(Number(process.env.DEVTEAM_DATA_LIMIT_MIN_MS));
// makeSession --if-gone found the window there after all (it never types into one): not a failure.
export const IF_GONE_LEFT = 3;
// The last moment a tick may start a cswap switch (its 45 s timeout, inside RESTART_TICK_MS).
export const SWITCH_LATEST_MS = RESTART_TICK_MS - 45000;
// Claude Code's limit menu and banner, anchored: an agent's prose can quote either, and cswap only
// rotates Claude accounts, so another harness's limit stop is not ours to restart. No key ever goes
// to the menu: its third item spends money.
export const LIMIT_MENU = /^(?:❯\s*)?\d+\.\s*Stop and wait for limit to reset$/;
export function findCswap() {
  const v = process.env.DEVTEAM_CSWAP;
  if (v === 'off') return null;
  if (v?.includes('/')) return fs.existsSync(v) ? v : null;
  // a fixture dashboard on its own hub port never finds the machine's real accounts
  if (!v && HUB_PORT !== 4320) return null;
  for (const d of [...(process.env.PATH ?? '').split(path.delimiter).filter(Boolean), path.join(os.homedir(), '.local', 'bin')]) {
    const f = path.join(d, v || 'cswap');
    try { fs.accessSync(f, fs.constants.X_OK); if (fs.statSync(f).isFile()) return f; } catch {}
  }
  return null;
}
// Any cswap run but a list can change the accounts (auto, switch, a move between tools), so it drops
// the machine's shared list (cswapListFile) once it ends, whether it worked or not.
export function runCswap(bin, args) {
  const r = spawnSync(bin, args, { cwd: os.homedir(), encoding: 'utf8', timeout: 45000, killSignal: 'SIGKILL', maxBuffer: 4 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  if (args[0] !== 'list') dropCswapList();
  return r;
}
// One pass of cswap's own engine. It exits 2 (nothing to do) and 3 (no viable account) as a matter
// of course, so what it said is read whatever the exit code.
export function rotateAccounts(bin) {
  const r = runCswap(bin, ['auto', '--once', '--json']);
  const events = (r.stdout ?? '').split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }).filter((e) => typeof e?.event === 'string');
  const said = events.find((e) => e.event === 'error')?.message ?? r.stderr ?? '';
  return { ok: [0, 2, 3].includes(r.status), failure: `cswap auto: ${r.error?.message ?? `exit ${r.status}: ${String(said).trim().slice(0, 200)}`}`, switched: events.filter((e) => e.event === 'switch'), exhausted: events.some((e) => e.event === 'all-exhausted') };
}
export const accountsEveryMs = () => { const n = Number(process.env.DEVTEAM_ACCOUNTS_MS ?? 60000); return n > 0 ? n : 60000; };
// In the home directory, not the tmp dir: dashboards started from different shells can have different
// TMPDIRs, and cswap's accounts are the user's. Named for the hub port, so a fixture has its own.
export const rotateClaimFile = () => path.join(os.homedir(), '.devteam', `accounts-rotate-${HUB_PORT}.json`);
// Whose claim it is, if it's still good. It goes stale just under a tick so the dashboard that took it
// can take it again on its next one, and a crash holds it for less than a minute. Dated in the
// future (the clock moved back) or unreadable, it holds nothing.
export function rotateClaim(file) {
  try {
    const c = JSON.parse(readText(file));
    const age = Date.now() - c.at;
    return age >= 0 && age < accountsEveryMs() * 0.9 ? c : null;
  } catch { return null; }
}
export const writeRotateClaim = (file) => { fs.rmSync(file, { recursive: true, force: true }); fs.writeFileSync(file, JSON.stringify({ at: Date.now(), by: process.pid })); };
// One dashboard per interval runs cswap's engine. withLock makes the look and the write one step,
// and its own lock goes stale too. Failing to take it means no rotation this tick, said out loud.
export function claimRotation() {
  try {
    const file = rotateClaimFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    return withLock(file, () => {
      if (rotateClaim(file)) return false;
      writeRotateClaim(file);
      return true;
    });
  } catch (e) { out(`cswap rotation claim: ${e.message}`); return false; }
}
// Before a switch, which can start a long way into the claim: still ours, or another dashboard has
// taken over and this one leaves the accounts alone. Keeping it covers the switch's own 45 s.
export function renewRotation() {
  try {
    const file = rotateClaimFile();
    return withLock(file, () => {
      let c = null;
      try { c = JSON.parse(readText(file)); } catch {}
      if (c?.by !== process.pid) return false;
      writeRotateClaim(file);
      return true;
    });
  } catch { return false; }
}
// cswap list is the machine's answer, the same for every project, yet each project's minute tick asked
// it (a Python process) for itself. One list is shared by every dashboard on the machine for
// cswapListMs() (50 s), in the home directory as the rotation claim is; a failed list is shared for
// CSWAP_LIST_FAILED_MS only. A list started before the last cswap run that could change the accounts
// (dropCswapList) is never kept, so a switch the kit makes is seen at once, as before. A change made
// outside the kit (a cswap switch, add or login by hand) shows in what it reports up to that long
// late. Usage climbs with no cswap run at all, so what starts a session again never rests on a shared
// list: it asks with maxAgeMs CSWAP_DECIDE_MS (cswapForDecisions). DEVTEAM_CSWAP_LIST_MS is for tests
// only, not a setting.
// Named for the hub port as the rotation claim is: a box has one hub, on one port, and its dashboards
// share it, so that is the machine's one list; a test fixture's own port keeps its stand-in cswap's
// answer out of the real one's.
export const cswapListMs = () => { const v = process.env.DEVTEAM_CSWAP_LIST_MS, n = Number(v); return v?.trim() && Number.isFinite(n) && n >= 0 ? n : 50000; };
export const CSWAP_LIST_FAILED_MS = 10000;
export const CSWAP_DECIDE_MS = 5000;
export const cswapListFile = () => path.join(os.homedir(), '.devteam', `cswap-list-${HUB_PORT}.json`);
const readCswapList = (file) => { try { return JSON.parse(readText(file)); } catch { return null; } };
export function dropCswapList() {
  const file = cswapListFile();
  // a stamp, not a delete: a list still running when the accounts changed is then not kept
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); withLock(file, () => writeJsonAtomic(file, { dropped: Date.now() })); } catch {}
}
// info, when given, is told whether this call ran cswap itself (info.ran)
export function cswapAccounts(bin, { maxAgeMs = cswapListMs(), info = null } = {}) {
  const file = cswapListFile();
  const c = readCswapList(file);
  const age = Date.now() - (c?.at ?? NaN);
  if (c?.bin === bin && age >= 0 && age < (c.accounts ? maxAgeMs : Math.min(maxAgeMs, CSWAP_LIST_FAILED_MS))) return c.accounts;
  const began = Date.now();
  if (info) info.ran = true;
  const r = runCswap(bin, ['list', '--json']);
  let accounts = null;
  try { const a = JSON.parse(r.stdout).accounts; accounts = Array.isArray(a) ? a : null; } catch {}
  // a failed write is swallowed: the file is a cache, and never the reason a tick fails
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    withLock(file, () => {
      const now = readCswapList(file);
      if (!(now?.dropped >= began) && !(now?.at > began)) writeJsonAtomic(file, { at: began, bin, accounts });
    });
  } catch {}
  return accounts;
}
// Whether a shared list may be what a restart, relaunch or wake is decided on: its active account is
// read (usage ok) and far from every limit it has (each window under CSWAP_NEAR_PCT), and no pane
// here is stopped at a limit (the supervisor's, by its transcript or its pane, or one of ours). Else
// the list is asked afresh (CSWAP_DECIDE_MS): 99% a minute ago can be 100% now.
export const CSWAP_NEAR_PCT = 90;
export function listFarFromLimits(rows) {
  const a = rows?.find((x) => x.active);
  if (!a || a.usageStatus !== 'ok') return false;
  const w = [...mainWindows(a), ...(Array.isArray(a.usage?.scoped) ? a.usage.scoped : [])];
  return w.length > 0 && w.every((x) => typeof x?.pct === 'number' && x.pct < CSWAP_NEAR_PCT);
}
export function someStoppedAtLimit() {
  const panes = [supervisorTarget(), ...ourWindows(tmuxSession()).map((w) => tmuxTarget(w.name))];
  return panes.some((t) => { const { target, problem } = resolvePane(t); return !problem && !!target && limitStop(paneBottom(target)).limit; }) || !!supervisorLimit();
}
// A list this call ran itself is as fresh as any: never asked twice in a tick (a slow cswap, twice,
// could take the tick past its SIGKILL). The shorter of the two ages: a test's 0 is never a cache.
export const decideMs = () => Math.min(cswapListMs(), CSWAP_DECIDE_MS);
export function cswapForDecisions(bin) {
  const info = {};
  const rows = cswapAccounts(bin, { info });
  if (info.ran) return rows;
  return rows && listFarFromLimits(rows) && !someStoppedAtLimit() ? rows : cswapAccounts(bin, { maxAgeMs: decideMs() });
}
export const mainWindows = (a) => [a?.usage?.fiveHour, a?.usage?.sevenDay].filter(Boolean);
// Room to work: its usage reads ok, both windows it has are measured and under 100, and no per-model
// window is full (a session stopped on one would only stop again).
export function accountHasRoom(a) {
  const w = mainWindows(a);
  const scoped = Array.isArray(a?.usage?.scoped) ? a.usage.scoped : [];
  return a?.usageStatus === 'ok' && w.length > 0 && w.every((x) => typeof x.pct === 'number' && x.pct < 100) && !scoped.some((x) => x?.pct >= 100);
}
// Known to be full. An account whose usage can't be read right now (a 429, a timeout, an API key) isn't.
export const accountAtLimit = (a) => a?.usageStatus === 'ok' && mainWindows(a).some((x) => x.pct >= 100);
// How long a full window can last, for a reading with no reset time on it.
export const WINDOW_MS = { fiveHour: 5 * 3600000, sevenDay: 7 * 86400000 };
// An expired token hides an account's usage, but cswap keeps the last reading. Full counts while that
// window can't have reset: by its reset time, or failing that by the reading's age. With neither it
// isn't known, and neither is an account whose usage just can't be read.
export function lastReadingFull(a) {
  if (a?.usageStatus !== 'token_expired') return false;
  const age = typeof a.lastGoodAgeSeconds === 'number' ? a.lastGoodAgeSeconds * 1000 : Date.now() - Date.parse(a.lastGoodFetchedAt);
  return Object.keys(WINDOW_MS).some((k) => {
    const w = a.lastGoodUsage?.[k];
    if (!(w?.pct >= 100)) return false;
    const resets = Date.parse(w.resetsAt);
    return Number.isFinite(resets) ? resets > Date.now() : age >= 0 && age < WINDOW_MS[k];
  });
}
export const accountKnownFull = (a) => accountAtLimit(a) || lastReadingFull(a);
// Each account's numbers, for the machine's hub (box-health@1): built from named fields, never by
// copying a row, so no email, token or new field of cswap's leaves with it. Text is kept only in a known
// form: the alias as the label (else "Account n"; an address, in any width of @, or one over 40
// characters is not kept) and a one-word status; a time is written again in UTC (and left out if that
// leaves the years 0 to 9999). A percent is of the window used. What can't be read is left out, never
// zero, but for one: on status ok an absent five-hour window is unused. A usage that is a list is no
// usage. A disabled account is listed, marked; a row with no slot number isn't.
export function capacityList(rows) {
  const pct = (w) => (Number.isFinite(w?.pct) ? Math.min(100, Math.max(0, w.pct)) : undefined);
  const at = (t) => (typeof t === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-]\d\d:\d\d)$/.test(t) && Number.isFinite(Date.parse(t)) && /^\d{4}-/.test(new Date(t).toISOString()) ? new Date(t).toISOString() : undefined);
  const label = (a) => {
    const alias = typeof a.alias === 'string' ? a.alias.trim() : '';
    return alias && alias.length <= 40 && !/[@\p{C}]/u.test(alias.normalize('NFKC')) ? alias : `Account ${a.number}`;
  };
  return rows.filter((a) => Number.isSafeInteger(a.number) && a.number > 0).map((a) => {
    const u = a.usage;
    const unused = a.usageStatus === 'ok' && u && typeof u === 'object' && !Array.isArray(u) && (u.fiveHour ?? null) === null;
    const tier = Number(/_([1-9]\d{0,2})x$/.exec(typeof a.plan?.tier === 'string' ? a.plan.tier : '')?.[1]);
    return {
      n: a.number, label: label(a), active: a.active === true, disabled: !!a.disabled,
      status: typeof a.usageStatus === 'string' && /^[a-z][a-z_]{0,29}$/.test(a.usageStatus) ? a.usageStatus : undefined,
      week_pct: pct(u?.sevenDay), week_resets_at: at(u?.sevenDay?.resetsAt),
      five_pct: unused ? 0 : pct(u?.fiveHour), five_resets_at: at(u?.fiveHour?.resetsAt),
      models_full: Array.isArray(u?.scoped) ? u.scoped.filter((x) => Number.isFinite(x?.pct) && x.pct >= 100).map((x) => ({ resets_at: at(x.resetsAt) })) : [],
      tier: tier || undefined,
    };
  });
}
// The fleet's Claude capacity across every cswap account, for the operator and the supervisors: how many
// have room, the active one's use, and whether the room left lasts until a full account resets. cswap
// projects each window (projectedExhaustionAt, willLastToReset); a gap is room that runs out first. An
// account whose usage can't be read is neither room nor full: it's counted as unknown, never as none.
export function capacityOf(rows) {
  const usable = rows.filter((a) => !a.disabled);
  const room = usable.filter(accountHasRoom);
  const full = usable.filter(accountKnownFull);
  const unknown = usable.length - room.length - full.length;
  const week = (a) => a?.usage?.sevenDay ?? a?.lastGoodUsage?.sevenDay ?? null;
  const pct = (w) => (typeof w?.pct === 'number' ? Math.round(w.pct) : null);
  const active = rows.find((a) => a.active);
  const resets = full.map((a) => [a?.usage?.fiveHour, week(a)].filter((w) => w?.pct >= 100 && w.resetsAt).map((w) => w.resetsAt).sort().pop()).filter(Boolean).sort();
  const lasts = room.some((a) => mainWindows(a).every((w) => w.willLastToReset !== false));
  const outs = room.map((a) => mainWindows(a).map((w) => w.projectedExhaustionAt).filter(Boolean).sort()[0]).filter(Boolean).sort();
  const runsOut = lasts || outs.length < room.length ? null : outs.pop() ?? null;
  const nextReset = resets[0] ?? null;
  return {
    accounts: usable.length, room: room.length, unknown,
    active_week_pct: pct(week(active)), active_5h_pct: pct(active?.usage?.fiveHour),
    runs_out_at: runsOut, next_reset_at: nextReset,
    gap: !!(room.length && runsOut && nextReset && Date.parse(runsOut) < Date.parse(nextReset)),
    list: capacityList(rows),
  };
}
// One switch, and what it said, whatever the exit code: a switch that stays put is not a failure.
export function switchAccount(bin, args) {
  const r = runCswap(bin, ['switch', ...args, '--json']);
  let o = null;
  try { o = JSON.parse(r.stdout); } catch {}
  const failed = o?.error || (r.status !== 0 && !o);
  return { failure: failed ? `cswap switch: ${o?.error?.message ?? r.error?.message ?? `exit ${r.status}: ${String(r.stderr ?? '').trim().slice(0, 200)}`}` : null, moved: !failed && o?.switched !== false, from: o?.from, to: o?.to, reason: o?.reason };
}
// Where cswap keeps its files, by its own rule (paths.py): XDG on Linux, its value ignored unless absolute.
export function cswapBackupRoot() {
  if (process.platform !== 'linux') return path.join(os.homedir(), '.claude-swap-backup');
  const xdg = (process.env.XDG_DATA_HOME ?? '').replace(/^~(?=\/|$)/, os.homedir());
  return path.isAbsolute(xdg) ? path.join(xdg, 'claude-swap') : path.join(os.homedir(), '.local', 'share', 'claude-swap');
}
// The slots auto has quarantined, which it never activates: its state file is the only place that says
// (`list --json` doesn't). A map keyed by slot number; a file that can't be read means none.
export function cswapQuarantined() {
  try {
    const q = JSON.parse(readText(path.join(cswapBackupRoot(), 'autoswitch_state.json')))?.quarantine;
    return new Set(q && typeof q === 'object' && !Array.isArray(q) ? Object.keys(q) : []);
  } catch { return new Set(); }
}
// cswap auto is slow to leave a full account whose token expired while idle: it holds for 30 minutes
// (idleHoldSince is persisted, so --once counts them too), then waits out unhealthy_ticks before it
// fails over. So switch from here, when auto has stayed on any known-full account and another enabled
// one has room, which cuts a stall of over 30 minutes to about a minute; only under a claim that's
// still ours, inside the tick. Always by number: `best` declines on an expired token (it needs the
// active account's usage), and neither it nor `switch <n>` checks quarantine, so the pick is made here.
export function leaveFullAccount(bin, active, rows, began) {
  const quarantined = cswapQuarantined();
  const free = (a) => Math.min(...mainWindows(a).map((x) => 100 - x.pct));
  const [target] = rows.filter((a) => a !== active && !a.disabled && Number.isInteger(a.number) && !quarantined.has(String(a.number)) && accountHasRoom(a)).sort((a, b) => free(b) - free(a));
  return target && Date.now() - began < SWITCH_LATEST_MS && renewRotation() ? switchAccount(bin, [String(target.number)]) : null;
}
// What a pane's bottom lines say about a limit stop. A banner counts only as the last thing the
// agent said: nothing of its own after it, just the input box and status lines.
export const INPUT_LINE = /^[│┃|]?\s*[>❯](?:\s+(.*?))?\s*[│┃|]?$/;
export function limitStop(rawLines) {
  const lines = rawLines.map((l) => l.trim());
  const raw = rawLines.filter((l) => !PANE_CODE.test(l.trim()));
  const own = raw.map((l) => l.trim());
  const at = own.findIndex((l) => LIMIT_MENU.test(l));
  const menu = at !== -1 && own.slice(at + 1).some((l) => /^Enter to confirm/.test(l));
  const banner = raw.findLastIndex((l) => LIMIT_BANNER.test(l));
  const after = banner === -1 ? [] : own.slice(banner + 1);
  const [, promptRe] = PANE_WAITS.find(([k]) => k === 'prompt');
  // the input line under a banner, from the unfiltered lines (PANE_CODE takes "> text" for code)
  const input = banner === -1 ? null : rawLines.slice(rawLines.findLastIndex((l) => LIMIT_BANNER.test(l)) + 1).map((l) => INPUT_LINE.exec(l.trim())).filter(Boolean).pop();
  return { menu, draft: !menu && !!input?.[1], limit: menu || (banner !== -1 && !after.some((l) => /^[⏺●⎿]/.test(l))), otherPrompt: !menu && own.some((l) => promptRe.test(l) || PANE_TRUST.test(l) || /Enter to confirm/.test(l)), busy: lines.some((l) => PANE_BUSY.test(l)), shells: lines.some((l) => PANE_SHELL.test(l)) };
}
// Not sh(): it trims the output, which would put the pane's first line at column 0.
export function paneBottom(target) {
  let text = '';
  try { text = execFileSync('tmux', ['capture-pane', '-p', '-t', target], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: TMUX_TIMEOUT_MS }); } catch {}
  return text.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim()).slice(-15);
}
// Whether a pane (the box's operator, which no project's dashboard looks after) is stopped at a usage
// limit, and whether there is room to start it again: none (not stopped at a limit), unsafe (stopped,
// but a person, a draft or another prompt is there: left alone), room (the machine's active cswap
// account has room: relaunch it on the same conversation), no-room (every account is at its limit),
// or unknown (no cswap, or its accounts can't be read). The box's minute loop acts on it.
export function limitState(target) {
  const st = limitStop(paneBottom(target));
  if (!st.limit) return 'none';
  if (!paneStoppedAtLimit(target)) return 'unsafe';
  const bin = findCswap();
  // a pane stopped at a limit: never a shared list (cswapForDecisions)
  const rows = bin ? cswapAccounts(bin, { maxAgeMs: decideMs() }) : null;
  if (!rows) return 'unknown';
  const active = rows.find((a) => a.active);
  if (active && accountHasRoom(active)) return 'room';
  const usable = rows.filter((a) => !a.disabled);
  return usable.length && usable.every(accountKnownFull) ? 'no-room' : 'unknown';
}
// A window that is one pane, stopped at a limit with nothing else going on: the tick asks before it
// starts a relaunch, and makeSession again right before it replaces the process (worktree_setup may
// have run for a while in between). A split window could lose the wrong pane; a background shell's
// work would die with the session. Nor is it replaced with a person at it: a half-typed line under
// the banner, or a client on that pane that pressed a key lately (read from tmux each time, so it
// can't outlive the client).
export function paneStoppedAtLimit(target) {
  if ((sh('tmux', ['list-panes', '-t', target, '-F', '#{pane_id}']) ?? '').split('\n').filter(Boolean).length !== 1) return false;
  const st = limitStop(paneBottom(target));
  return st.limit && !st.busy && !st.otherPrompt && !st.shells && !st.draft && !clientActiveOn(target);
}
export function clientActiveOn(target, { unread = false } = {}) {
  const [active, session] = (sh('tmux', ['display-message', '-p', '-t', target, '#{window_active}#{pane_active}\t#{session_name}']) ?? '').split('\t');
  if (active !== '11') return !active && unread;
  const [now, clients] = [Date.now() / 1000, sh('tmux', ['list-clients', '-t', `=${session}`, '-F', '#{client_activity}'])];
  return clients === null ? unread : clients.split('\n').map(Number).some((t) => t > 0 && now - t < SETTLED_MS / 1000);
}
// Did this pane start in that directory? Compared resolved: tmux keeps the path as it was given.
export function paneStartedIn(target, dir) {
  try { return fs.realpathSync(sh('tmux', ['display-message', '-p', '-t', target, '#{pane_start_path}'])) === dir; } catch { return false; }
}
// Is this window a session the supervisor launched? A name and a banner are not enough: an agent can
// open a window called anything showing anything, and the relaunch runs as the supervisor. It must
// have started in that session's own worktree under the main checkout, the supervisor's log must
// show the launch, and a worker's ticket must have started.
export function launchedByKit(target, name, role) {
  if (!paneStartedIn(target, path.join(fs.realpathSync(mainRoot), '.worktrees', name))) return false;
  if (role === 'worker' && !lastPhaseOf(name)) return false;
  const said = [`made ${role} ${name} in `, `resumed ${role} ${name} in `];
  return logObjects('act').some((a) => a.class === 'worker-slots' && a.created_by === 'supervisor' && said.some((p) => String(a.what).startsWith(p)));
}
// Each session's restart times still in force. The file is untrusted: any shape reads as nothing,
// a lone number is the old form, and a time in the future is ignored.
export function restartTimes(now) {
  let o;
  try { o = JSON.parse(readText(ACCOUNTS_RESUMED) ?? '{}'); } catch { return {}; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
  const live = {};
  for (const [k, v] of Object.entries(o)) {
    const t = (Array.isArray(v) ? v : [v]).map(Number).filter((x) => Number.isFinite(x) && x <= now && now - x < RESTART_SPAN_MS).sort((a, b) => a - b).slice(-RESTART_MAX);
    if (t.length) live[k] = t;
  }
  return live;
}
// Takes this session's next restart from the record: 'go', 'gave-up' (past the cap) or null (not due,
// or no budget). Recorded before anything is done, under the lock, so a tick killed halfway can't
// restart it twice and a session that keeps stopping runs into the cap: if it can't be recorded,
// nothing is done. A budget of 0 only looks.
// Gives back a claim nothing was done with, so a pane that turned out fine costs no attempt. Best
// effort: a crash before this leaves the attempt counted, and it ages out with the others.
export function releaseRestart(name, at) {
  try { withLock(ACCOUNTS_RESUMED, () => { const live = restartTimes(Date.now()); const left = (live[name] ?? []).filter((t) => t !== at); if (left.length) live[name] = left; else delete live[name]; writeRestarts(live); }); } catch {}
}
export function writeRestarts(live) {
  fs.writeFileSync(`${ACCOUNTS_RESUMED}.${process.pid}`, JSON.stringify(live));
  fs.renameSync(`${ACCOUNTS_RESUMED}.${process.pid}`, ACCOUNTS_RESUMED);
}
export function claimRestart(name, budget, now = Date.now()) {
  try {
    fs.mkdirSync(runDir, { recursive: true });
    // withLock clears a lock older than 10 s, so one left by a crash costs one wait
    return withLock(ACCOUNTS_RESUMED, () => {
      const live = restartTimes(now);
      const times = live[name] ?? [];
      if (times.length >= RESTART_MAX) return 'gave-up';
      if (!budget || (times.length && now - times.at(-1) < RESTART_EVERY_MS)) return null;
      live[name] = [...times, now];
      writeRestarts(live);
      return 'go';
    });
  } catch { return null; }
}
// The Claude account each session's conversation began under (kit-1486): Claude Code won't continue
// a conversation begun under another account without an account choice (its "This session belongs
// to another account" dialog), which no agent makes. So the tick starts such a session fresh rather
// than resume it. One file a session in run/session-account/, written by every fresh launch;
// machine-local, like accounts.json. Unknown (no file, no cswap) is never "differs".
export const launchAccount = {
  // arrows, so nothing here runs while the module loads (the split's load-time rule); run/ knows the folder by name
  dir: () => path.join(runDir, 'session-account'),
  file: (name) => path.join(launchAccount.dir(), `${name}.json`),
  of: (name) => {
    try { const o = JSON.parse(readText(launchAccount.file(name)) ?? 'null'); return o && typeof o === 'object' && typeof o.account === 'string' && o.account ? o.account : null; } catch { return null; }
  },
  differs: (name, active) => {
    if (typeof active !== 'string' || !active) return false;
    const was = launchAccount.of(name);
    return !!was && was !== active;
  },
  // Claude Code's login-changed stop as the pane's last word, with nothing typed: loginChangedStop's
  // own guards, less its typing lock and the owner's floor, which guard a typed prompt (nothing is
  // typed for a fresh start); its own copy of loginChangedStop's stopHead
  loginStopped: (raw) => {
    const stopHead = new RegExp(`^\\s*(?:(?:${PANE_MARK}|[⏺●])\\s*)?Automatic continue stopped · your login changed\\b`);
    const at = raw.findLastIndex((l) => !PANE_CODE.test(l.trim()) && stopHead.test(l));
    if (at === -1) return false;
    const below = raw.slice(at + 1).map((l) => l.trim());
    if (below.some((l) => /^[⏺●⎿]/.test(l))) return false;
    // its input read as loginChangedStop reads it: any draft, the kit's own prompt included, isn't empty
    if (below.map((l) => INPUT_LINE.exec(l)).filter(Boolean).pop()?.[1]) return false;
    const [, promptRe] = PANE_WAITS.find(([k]) => k === 'prompt');
    return !raw.map((l) => l.trim()).some((l) => PANE_BUSY.test(l) || promptRe.test(l) || PANE_TRUST.test(l) || /Enter to confirm/.test(l) || LIMIT_MENU.test(l));
  },
  // written by temp file and rename; null removes it (a fresh launch with no account known)
  note: (name, account) => {
    const f = launchAccount.file(name);
    try {
      if (!account) { fs.rmSync(f, { force: true }); return; }
      fs.mkdirSync(launchAccount.dir(), { recursive: true });
      fs.writeFileSync(`${f}.${process.pid}`, JSON.stringify({ account, at: new Date().toISOString() }));
      fs.renameSync(`${f}.${process.pid}`, f);
    } catch (e) { warn(`the account record of ${name}: ${e?.message ?? e}`); }
  },
};

// `worker|planner <id> --resume <flag>` (or `responder --resume`, with no flag), as the supervisor, but not from its pane: rememberSupervisorPane
// needs both markers, and TMUX stays so the child talks to this tmux server. Its worktree_setup is
// given DEVTEAM_SETUP_DEADLINE, 5 s before the child's own SIGKILL, or the one this process was
// given if that is still ahead and earlier (one handed down is never moved later; a past one is ignored).
export function relaunchChild(launch, flag, budget, extra = {}) {
  const env = { ...process.env, DEVTEAM_ROLE: 'supervisor' };
  for (const k of ['TMUX_PANE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_ACCOUNT_NOW', 'DEVTEAM_FRESH_WHY']) delete env[k];
  // what the tick tells the child (kit-1486: the account now, why it starts fresh)
  for (const [k, v] of Object.entries(extra)) if (v != null && v !== '') env[k] = String(v);
  const now = Date.now();
  const own = process.env.DEVTEAM_SETUP_DEADLINE ? Number(process.env.DEVTEAM_SETUP_DEADLINE) : NaN;
  const mine = now + budget - 5000;
  env.DEVTEAM_SETUP_DEADLINE = String(Number.isFinite(own) && own > now ? Math.min(own, mine) : mine);
  return spawnSync(process.execPath, [process.argv[1], ...launch, '--resume', ...[].concat(flag ?? [])], { cwd: mainRoot, env, encoding: 'utf8', timeout: budget, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'pipe'] });
}
// A session cswap's switch stopped while it waited on its limit: Claude Code says "Automatic continue
// stopped · your login changed or ended · send a prompt to continue". Its process already has the new
// login and wants only a prompt, so one is typed (nothing is relaunched). False when the pane isn't
// stopped so, and the caller goes on as before; otherwise what was done: null (not ours, or not due),
// 'gave-up' (past the restart caps, which it shares), 'continued' or 'failed'. The stop must be the
// last thing the agent said, matched by its head (the whole line wraps at 80 columns), with an empty
// input: a draft is someone's and is never typed over, except the kit's own prompt whose Enter was
// lost, which gets the Enter (the lost-Enter rescues skip a pane that still shows a limit banner).
export function loginChangedStop(target, name, budget, ours) {
  const prompt = 'The kit: your login changed and the account has room now. Carry on.';
  const stopHead = new RegExp(`^\\s*(?:(?:${PANE_MARK}|[⏺●])\\s*)?Automatic continue stopped · your login changed\\b`);
  if ((sh('tmux', ['list-panes', '-t', target, '-F', '#{pane_id}']) ?? '').split('\n').filter(Boolean).length !== 1) return false;
  const raw = paneBottom(target);
  const at = raw.findLastIndex((l) => !PANE_CODE.test(l.trim()) && stopHead.test(l));
  if (at === -1) return false;
  const below = raw.slice(at + 1).map((l) => l.trim());
  if (below.some((l) => /^[⏺●⎿]/.test(l))) return false;
  const draft = below.map((l) => INPUT_LINE.exec(l)).filter(Boolean).pop()?.[1] ?? '';
  if (draft && draft !== prompt) return false;
  const [, promptRe] = PANE_WAITS.find(([k]) => k === 'prompt');
  if (raw.map((l) => l.trim()).some((l) => PANE_BUSY.test(l) || promptRe.test(l) || PANE_TRUST.test(l) || /Enter to confirm/.test(l) || LIMIT_MENU.test(l))) return false;
  if (clientActiveOn(target) || !ours()) return null;
  const now = Date.now();
  // the claim and the key under the pane's typing lock (kit-618): the owner's floor, or a busy lock,
  // is not due (null), before any restart is spent on it
  const held = typeLock.run(target, (outer) => {
    if (outer && ownerLineOpen(target)) return { verdict: null };
    const verdict = claimRestart(name, budget, now);
    if (verdict !== 'go') return { verdict };
    return { ok: draft ? tmux(['send-keys', '-t', target, 'Enter']) : typeNow(target, prompt) };
  });
  if (held.busy) return null;
  if ('verdict' in held.value) return held.value.verdict;
  const { ok } = held.value;
  appendLog({ type: 'observation', source: 'pane', kind: 'login-continued', subject: name, detail: !ok ? 'a session stopped by a login change could not be sent its continue prompt' : draft ? "a session stopped by a login change had the kit's continue prompt unsent in its input: Enter was pressed" : 'a session stopped by a login change was sent a continue prompt on the active account, which has room', detector: 'pane', source_key: `login-continued ${name} ${now}` });
  if (!ok) out(`could not continue ${name}: tmux did not take the keys`);
  return ok ? 'continued' : 'failed';
}
// Restart one session stopped at a limit: 'restarted', 'failed' (tried, and it may not be running),
// 'gave-up' (stopped again, past the cap), 'slot-held' (its setup found no slot: left running, no
// attempt spent), or null when there is nothing to do. A running Claude Code
// session keeps the limit it hit even after the machine's login moves to an account with room (typing
// "carry on" into it meets the same banner), so it is relaunched as `worker|planner <id> --resume`
// would, in a fresh process on the active account, continuing the same conversation. makeSession
// replaces the old process itself, after everything that can refuse, and no key is sent to it.
// (A session stopped by a login change is another matter: loginChangedStop, above.)
export function restartPane(name, launch, budget, active) {
  const { target, problem } = resolvePane(tmuxTarget(name));
  if (problem || !target) return null;
  // kit-1486: a session at Claude Code's other-account dialog, or one whose conversation began under
  // another account (launchAccount) stopped at its limit or by a login change, is started fresh on
  // its worktree: resumed or prompted, it would only meet that dialog, which no agent answers.
  // One pane, no person at it, and the kit's own launch; nothing is typed, and the caps are shared.
  let fresh = null;
  if ((sh('tmux', ['list-panes', '-t', target, '-F', '#{pane_id}']) ?? '').split('\n').filter(Boolean).length === 1 && !clientActiveOn(target)) {
    const bottom = paneBottom(target);
    if (otherAccountDialog(bottom)) fresh = 'dialog';
    else if (launchAccount.differs(name, active) && (paneStoppedAtLimit(target) || launchAccount.loginStopped(bottom))) fresh = 'began-under';
    if (fresh && !launchedByKit(target, name, launch[0])) fresh = null;
  }
  if (fresh) {
    const now = Date.now();
    const verdict = claimRestart(name, budget, now);
    if (verdict !== 'go') return verdict;
    const r = relaunchChild(launch, ['--replace-agent', '--fresh'], budget, { DEVTEAM_ACCOUNT_NOW: active, DEVTEAM_FRESH_WHY: fresh });
    if (r.status === setupSlots.SLOT_WAIT) { releaseRestart(name, now); return 'slot-held'; }
    const ok = r.status === 0;
    const why = (r.stderr || r.error?.message || `exit ${r.status}`).trim().slice(0, 200);
    const was = fresh === 'dialog' ? "stopped at Claude Code's other-account dialog" : 'whose conversation began under another account';
    appendLog({ type: 'observation', source: 'pane', kind: 'other-account-restarted', subject: name, detail: ok ? `a session ${was} was started fresh on its worktree, unanswered` : `a session ${was} could not be started fresh: ${why}`, detector: 'pane', source_key: `other-account-restarted ${name} ${now}` });
    if (!ok) out(`could not start ${name} fresh: ${why}`);
    return ok ? `fresh-${fresh}` : 'failed';
  }
  // the stop can sit under an old limit banner: it is the newer state, so a prompt, not a relaunch
  const login = loginChangedStop(target, name, budget, () => launchedByKit(target, name, launch[0]));
  if (login !== false) return login;
  if (!paneStoppedAtLimit(target) || !launchedByKit(target, name, launch[0])) return null;
  const now = Date.now();
  const verdict = claimRestart(name, budget, now);
  if (verdict !== 'go') return verdict;
  const r = relaunchChild(launch, '--replace-agent', budget);
  // no setup slot came free before the deadline: nothing was done, so the attempt is given back
  if (r.status === setupSlots.SLOT_WAIT) { releaseRestart(name, now); return 'slot-held'; }
  const ok = r.status === 0;
  const why = (r.stderr || r.error?.message || `exit ${r.status}`).trim().slice(0, 200);
  appendLog({ type: 'observation', source: 'pane', kind: 'limit-restarted', subject: name, detail: ok ? 'a session stopped at a usage limit was restarted on the active account, which has room' : `a session stopped at a usage limit could not be restarted: ${why}`, detector: 'pane', source_key: `limit-restarted ${name} ${now}` });
  if (!ok) out(`could not restart ${name}: ${why}`);
  return ok ? 'restarted' : 'failed';
}
// A machine that died (a dead battery, a redeploy) took the tmux server with it, and what survives
// on disk says which sessions to bring back: every worker and planner the kit launched, not held
// (its goal or the fleet parked, let go or drained, or its ticket's held field) or finished, whose
// worktree still exists and whose window doesn't. Only when the tmux session is gone, or was
// created after that session's last launch: a window closed in a session older than its launch was
// closed on purpose, and stays closed (the findings report it). Work in progress comes back first.
export const LAUNCH_ACT = /^(?:made|resumed) (worker|planner) (\S+) in /;
export const SETTLED_MS = 2 * 60000;
export function lastLaunches() {
  const last = new Map();
  for (const a of logObjects('act')) {
    const m = a.class === 'worker-slots' && a.created_by === 'supervisor' ? LAUNCH_ACT.exec(String(a.what)) : null;
    const at = m ? Date.parse(a.created_at) : NaN;
    if (Number.isFinite(at) && !(last.get(m[2])?.at > at)) last.set(m[2], { role: m[1], at });
  }
  return last;
}
// When this project's tmux session was created, { missing: true } if there's none (no server at all,
// after a reboot), or null if tmux didn't answer: not knowing is not a reason to start anything.
export function tmuxSessionAge(session) {
  const r = spawnSync('tmux', ['list-sessions', '-F', '#{session_name}\t#{session_created}'], { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] });
  if (r.status !== 0) return /no server running|no sessions|error connecting|no such file/i.test(r.stderr ?? '') ? { missing: true } : null;
  const row = r.stdout.split('\n').map((l) => l.split('\t')).find(([n]) => n === session);
  if (!row) return { missing: true };
  const created = Number(row[1]) * 1000;
  return Number.isFinite(created) && created > 0 ? { created } : null;
}
export function sessionsToRelaunch(launchOf, held) {
  const session = tmuxSession();
  const age = tmuxSessionAge(session);
  if (!age) return [];
  // a list that failed leaves nothing to relaunch: every window would read as gone
  const listed = age.missing ? [] : tmuxWindowList(session);
  if (listed === null) return [];
  const windows = new Set(listed);
  const found = [];
  for (const [name, { role, at }] of lastLaunches()) {
    // ended since its last launch: it stays down until started again (kit-1081). From sessionMarks, one
    // pass for all: sessionEndedAt reads every act again for each session ever launched (kit-2162)
    if ((sessionMarks().get(name)?.ended ?? -Infinity) >= at) continue;
    if (sessionSuspended(name)) continue; // suspended: a line held for it brings it back (wakeSuspended), not a restart of the machine
    const launch = launchOf(name);
    if (!launch || launch[0] !== role || windows.has(name) || !(age.missing || age.created > at)) continue;
    if (!fs.existsSync(path.join(mainRoot, '.worktrees', name)) || !sessionOf(name).readable || held(name)) continue;
    if (role === 'worker' ? !lastPhaseOf(name) || tickets().get(name)?.superseded_by : !planners().some((p) => p.feature === launch[1])) continue;
    found.push({ name, launch });
  }
  // stable: within a tier, the launch order
  const tier = new Map(found.map((f) => [f.name, relaunchTier(f.name, f.launch)]));
  return found.sort((a, b) => tier.get(a.name) - tier.get(b.name));
}
// Which gone sessions come back first: 0, work in progress (uncommitted changes in its worktree, a
// planner the owner waits on, a worker in build); 2, a worker idle on a dependency (blocked or
// awaiting word, or its last message to the supervisor an unanswered blocked); 1, the rest.
export function relaunchTier(name, [role, id]) {
  const wt = path.join(mainRoot, '.worktrees', name);
  // a checkout of its own: a plain directory would read the enclosing repo's status
  if (fs.existsSync(path.join(wt, '.git'))) {
    const r = spawnSync('git', ['--no-optional-locks', 'status', '--porcelain'], { cwd: wt, encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'ignore'] });
    if (r.status === 0 && r.stdout.trim()) return 0;
  }
  if (role === 'planner') return plannerAwaitsOwner(name, id) ? 0 : 1;
  const ph = lastPhaseOf(name)?.to;
  if (ph === 'build') return 0;
  if (['blocked', 'awaiting-word'].includes(ph)) return 2;
  const said = logObjects('message').filter((m) => m.created_by === name).sort(byTime).pop();
  return said?.kind === 'blocked' && !handledMessages().has(said.id) ? 2 : 1;
}
// An open question on the planner's goals or plan branch (its row's waiting_on_owner), or an open
// thread on it: on its card (planner:<feature>) or on an artifact drawn in its worktree.
export function plannerAwaitsOwner(name, feature) {
  if (planners().find((p) => p.feature === feature)?.waiting_on_owner?.length) return true;
  const on = (s) => isObj(s) && ((s.kind === 'item' && [`planner:${feature}`, `planner:${name}`].includes(s.ref)) || (s.kind === 'artifact' && s.at === name));
  return threadViews(readLog().objects).some((t) => t.status === 'open' && on(t.subject));
}
// Whether a resume of this session runs a worktree_setup: its repo's setting (a worker's ticket's
// repo, a planner's home), unless its worktree's setup marker matches (the resume skips it). repo()
// exits on a link it can't read, so that is checked first, and a repo that can't be read counts as
// having one.
export function hasWorktreeSetup(name, [role]) {
  const t = role === 'worker' ? tickets().get(name) : null;
  if (t && !repoReadable(repoOfTicketLink(t))) return true;
  const R = t ? repoOfTicket(t) : repo('home');
  const s = R.settings;
  return !!s.worktree_setup && setupMarker.needed(path.join(mainRoot, '.worktrees', name), s, R.root);
}
// Bring one back in a new window: 'relaunched', 'failed', 'gave-up', 'slot-held' (its setup found no
// slot before the deadline: the attempt given back, tried next tick), or null when not due. --if-gone
// refuses if the window has appeared meanwhile, which is not a failure: someone else got there first.
// fresh (kit-1486): its conversation began under another account than active (the tick read
// launchAccount before the call), so it starts fresh with agent_command, never resumed onto the dialog
export function relaunchGone(name, launch, budget, active = null, fresh = false) {
  const now = Date.now();
  const verdict = claimRestart(name, budget, now);
  if (verdict !== 'go') return verdict;
  // before the child: its own "resumed …" act would read as a newer launch
  const launchedAt = lastLaunches().get(name)?.at;
  const r = fresh ? relaunchChild(launch, ['--if-gone', '--fresh'], budget, { DEVTEAM_ACCOUNT_NOW: active, DEVTEAM_FRESH_WHY: 'began-under' }) : relaunchChild(launch, '--if-gone', budget);
  if (r.status === IF_GONE_LEFT) return 'left';
  if (r.status === setupSlots.SLOT_WAIT) { releaseRestart(name, now); return 'slot-held'; }
  const ok = r.status === 0;
  const why = (r.stderr || r.error?.message || `exit ${r.status}`).trim().slice(0, 200);
  // the fleet's down time across the restart, for the strategy's measure of a fleet that was down
  const down = fleetDownAt(Number.isFinite(launchedAt) ? new Date(launchedAt).toISOString() : null, Date.now());
  const iso = (t) => new Date(t).toISOString();
  const clause = down.unknown ? `; the fleet's down time is unknown: ${down.unknown}` : `; down ${down.seconds} s: from the last log line before this machine started (${iso(down.last)}) to the first after it (${iso(down.first)}); the machine started at ${iso(down.started)}, by ${down.by}`;
  appendLog({ type: 'observation', source: 'pane', kind: 'session-relaunched', subject: name, detail: `${ok ? `a session whose window was gone after the machine stopped was relaunched${fresh ? '; started fresh: its conversation began under another account' : ''}` : `a session whose window was gone could not be relaunched: ${why}`}${clause}`, detector: 'pane', source_key: `session-relaunched ${name} ${now}`, ...(down.unknown ? {} : { measure: { value: down.seconds, unit: 's' } }) });
  if (!ok) out(`could not relaunch ${name}: ${why}`);
  return ok ? 'relaunched' : 'failed';
}
// --- suspending idle sessions (suspend_idle_minutes) ---
// A worker or planner that waits at its prompt keeps its agent's memory for as long as it waits (a
// few hundred MB each: on a box running five fleets 30 sessions were up, two of them at work), and
// that memory counts toward the ceiling a new session starts under. With suspend_idle_minutes set,
// accounts-tick suspends a session that has waited that long: one worker-slots act, "suspended
// <role> <name>: <why>", then its window closes, as --end closes it. Nothing else of it goes: its
// worktree, its branch and its conversation stay, and it is neither ended (sessionEndedAt) nor gone.
// The first line sent to it (send, a ruling, the owner's turn on its card) is held for its window,
// and the hold is what wakes it: the next tick resumes it as `worker|planner <id> --resume` does,
// on its own conversation, and types what was held once its input box shows. Never the supervisor,
// the responder, or a window the kit did not launch.
//
// Each session's last launch, end and suspend, from the supervisor's worker-slots acts, once per
// fold. Suspended: its newest suspend is at or after its last launch, with no end since.
export function sessionMarks() {
  return memo('session-marks', () => {
    const marks = new Map();
    for (const a of logObjects('act')) {
      if (a.class !== 'worker-slots' || a.created_by !== 'supervisor') continue;
      const m = /^(made|resumed|ended|suspended) (?:worker|planner) (\S+?)( in |: |$)/.exec(String(a.what ?? ''));
      const at = m ? Date.parse(a.created_at) : NaN;
      // a launch says where (" in "), an end or a suspend says why or nothing, as their own readers hold
      if (!Number.isFinite(at) || (m[3] === ' in ') !== ['made', 'resumed'].includes(m[1])) continue;
      const k = m[1] === 'ended' || m[1] === 'suspended' ? m[1] : 'launched';
      if (!marks.has(m[2])) marks.set(m[2], { launched: -Infinity, ended: -Infinity, suspended: -Infinity });
      if (at >= marks.get(m[2])[k]) marks.get(m[2])[k] = at;
    }
    return marks;
  });
}
export function sessionSuspended(name) {
  const m = sessionMarks().get(name);
  return !!m && Number.isFinite(m.launched) && m.suspended >= m.launched && m.ended < m.suspended;
}
// A held-lines key (tmux's #S:#W) that is one of this project's suspended sessions.
export const suspendedKey = (key) => { const i = key.indexOf(':'); return i > 0 && key.slice(0, i) === tmuxSession() && sessionSuspended(key.slice(i + 1)); };
export const suspendedHeldKey = (name) => `${tmuxSession()}:${name}`;
// A line for a session no pane took: held for its window when the session is suspended (true), so
// the tick wakes it and types the line; false for any other session. The log is folded again first:
// the suspend may be another process's, written since this one read it.
export function holdForSuspended(name, line, paste = null) {
  if (!lastLaunches().has(name)) return false;
  dropLogCache();
  // one that can't be resumed (suspendedPastResume): not held, so the sender reads "not delivered"
  if (!sessionSuspended(name) || !kitLaunchOf(name) || suspendedPastResume(name, kitLaunchOf(name))) return false;
  const key = suspendedHeldKey(name);
  try { return !!heldLock(key, () => holdLine(key, tmuxTarget(name), line, paste, { suspended: true })); } catch { return false; }
}
// suspend_idle_minutes in ms, or null when it is off (null, or any value validate refuses: a bad
// value suspends nothing). DEVTEAM_SUSPEND_IDLE_MS stands in for the minutes once it is on (tests).
export function suspendIdleMs(s = loadSettings()) {
  const v = s.suspend_idle_minutes;
  if (v === null || v === undefined || suspendIdleProblem(v)) return null;
  const t = process.env.DEVTEAM_SUSPEND_IDLE_MS === undefined ? NaN : Number(process.env.DEVTEAM_SUSPEND_IDLE_MS);
  return Number.isFinite(t) && t >= 0 ? t : v * 60000;
}
// What a session waits on, as the log has it, in words; null when the log names nothing. Only a
// session whose wait has a name is suspended: what it waits for arrives as a line sent to it, which
// wakes it. One that is silent with nothing owed to it may be stuck, and the stale findings speak
// for that; one that is done, parked or merged is ended, not suspended.
export function sessionWaitsOn(name, role) {
  if (role === 'planner') {
    const p = planners().find((x) => `plan-${x.feature}` === name);
    if (!p || p.parked) return null;
    return p.waiting_on_supervisor.length ? `the supervisor's reply to ${p.waiting_on_supervisor[0].id}` : p.waiting_on_owner.length ? `the owner's answer to ${p.waiting_on_owner[0]}` : null;
  }
  const w = workerState(name);
  if (!w?.phase || ['done', 'parked'].includes(w.phase) || mergeShaFor(name)) return null;
  const q = questions().find((x) => x.status === 'open' && questionWaitsOn(x, name));
  if (q) return `the owner's answer to ${q.id}`;
  const replied = handledMessages();
  const asked = logObjects('message').filter((m) => m.created_by === name && !['info', 'ruling', 'answer', 'addressed'].includes(m.kind) && !replied.has(m.id) && !settledByLanding(m)).sort(byTime).pop();
  if (asked) return `the supervisor's reply to ${asked.id}`;
  return w.phase === 'awaiting-word' ? "the supervisor's word" : w.phase === 'blocked' ? 'what blocks it' : null;
}
// How many processes the agent in a pane has started that still run (a background shell, a test
// run, a watcher, a server of its own): the agent is the pane's own process, or the one child of
// its shell. Null when that can't be said for sure, and nothing is decided on it. With pids, their
// pids instead of how many (agentOwnWork tells its stdio servers from its work, kit-1261).
export function paneAgentChildren(target, { pids = false } = {}) {
  const pid = Number(sh('tmux', ['display-message', '-p', '-t', target, '#{pane_pid}']));
  if (!Number.isInteger(pid) || pid <= 1) return null;
  // pgrep exits 1 for none, which is an answer; anything else is not
  const kidsOf = (p) => { const r = spawnSync('pgrep', ['-P', String(p)], { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'ignore'] }); return r.status === 0 ? r.stdout.split('\n').map(Number).filter((n) => Number.isInteger(n) && n > 1) : r.status === 1 ? [] : null; };
  const own = processInfo(pid);
  if (!own) return null;
  let agent = pid;
  if (SHELLS.has(path.basename(own.args[0] ?? '').replace(/^-/, ''))) {
    const kids = kidsOf(pid);
    if (kids?.length !== 1) return null;
    [agent] = kids;
  }
  const kids = kidsOf(agent);
  return pids ? kids : kids?.length ?? null;
}
// What the pane itself says of an idle agent that can be ended and resumed with nothing lost: its
// input box is up and empty (nothing half-typed, nothing asked), nothing on it says the agent is at
// work or has a background shell, and no prompt, limit banner or API error is what stopped it (each
// of those has its own finding, and its own way back). Only a look: paneWaitingIn would press a lost
// Enter or type a held line into a pane that is about to close.
export function paneIdleAtPrompt(target) {
  const screen = paneScreen(target);
  if (!paneReadyIn(screen) || paneDraftIn(screen) !== '') return false;
  const lines = screen.map((l) => l.trim()).filter(Boolean);
  if (lines.some((l) => PANE_BUSY.test(l) || PANE_SHELL.test(l))) return false;
  const tail = lines.slice(-15);
  if (tail.some((l) => !PANE_CODE.test(l) && (PANE_WAITS.some(([, re]) => re.test(l)) || PANE_TRUST.test(l)))) return false;
  return !tail.slice(-8).some((l) => PANE_API_ERROR.test(l));
}
// When the kit last typed a line into this pane (recordSent, or its lost-Enter rescue's claim of that
// record), in ms; -Infinity when it never did, NaN when the pane can't be named. typeNow records the
// line right after its keys, before the agent has echoed anything, so a line typed a moment ago is
// seen here while the window's activity still reads idle.
export function lastTypedMs(target) {
  const key = paneKey(target);
  if (!key) return NaN;
  const file = sentFile(key);
  let names = [];
  try { names = fs.readdirSync(path.dirname(file)).filter((n) => n === path.basename(file) || n.startsWith(`${path.basename(file)}.claim-`)); } catch {}
  let at = -Infinity;
  for (const n of names) { try { const t = Date.parse(readJson(path.join(path.dirname(file), n))?.at); if (t > at) at = t; } catch {} }
  return at;
}
// The time of a window's last output, in ms, as tmux has it; NaN when it doesn't say.
export const windowActivityMs = (target) => { const t = Number(sh('tmux', ['display-message', '-p', '-t', target, '#{window_activity}'])); return Number.isFinite(t) && t > 0 ? t * 1000 : NaN; };
// Whether this session can be suspended now: { target, waits, idle_ms }, or null. Every test must
// pass, and one that can't be read counts as failed: the log names what it waits on; it has written
// nothing and its window has shown nothing for idleMs; the window is one the kit launched, with one
// pane, nobody at it (a client that pressed a key lately, the owner's line) and no line held for it;
// the pane shows an idle agent (paneIdleAtPrompt) whose process has no child still running; and a
// restart is left for its wake (they share the caps, so a session never sleeps past its last one).
export function suspendable(name, role, idleMs, now = Date.now()) {
  // one ended whose window would not close is ended, not waiting: a suspend would hold its lines for
  // a wake --if-gone never gives it
  const launched = lastLaunches().get(name);
  if (!launched || sessionEndedAt(name) >= launched.at) return null;
  const waits = sessionWaitsOn(name, role);
  if (!waits) return null;
  // nothing logged or written for the whole time either: a worker's lines, or a planner's lines,
  // commits, plan file and uncommitted edits (planners' last_seen)
  const seen = role === 'worker' ? workerState(name)?.last_seen : planners().find((p) => `plan-${p.feature}` === name)?.last_seen;
  if (!(now - Date.parse(seen ?? '') >= idleMs)) return null;
  const { target, problem } = resolvePane(tmuxTarget(name));
  if (problem || !target || !launchedByKit(target, name, role)) return null;
  const idle = now - windowActivityMs(target);
  if (!(idle >= idleMs) || !(now - lastTypedMs(target) >= idleMs)) return null;
  if ((sh('tmux', ['list-panes', '-t', target, '-F', '#{pane_id}']) ?? '').split('\n').filter(Boolean).length !== 1) return null;
  // never the tmux session's last window: closing it ends the session, which the next tick would read
  // as a restarted machine and relaunch every window closed by hand
  if ((sh('tmux', ['list-windows', '-t', `=${tmuxSession()}`, '-F', '#{window_id}']) ?? '').split('\n').filter(Boolean).length < 2) return null;
  if (clientActiveOn(target) || ownerLineOpen(target, { release: false }) || heldPending(suspendedHeldKey(name))) return null;
  if ((restartTimes(now)[name] ?? []).length >= RESTART_MAX - 1) return null;
  if (!paneIdleAtPrompt(target) || paneAgentChildren(target) !== 0 || agentOwnWork(target)) return null;
  return { target, waits, idle_ms: idle };
}
// Suspend one: under its launch lock (no launch of it runs beside this) and its pane's typing lock
// (no kit writer types between the last look and the close), the window's silence and the pane are
// read once more; then the act, and only then the window closes, as --end's does. True when it closed.
// A line sent in that moment finds no pane and the act already in the log, so it is held and wakes it.
export function suspendSession(name, role, { target, waits }, idleMs) {
  try {
    return withLock(path.join(runDir, `launch-${name}`), () => {
      const held = typeLock.run(target, () => {
        const idle = Date.now() - windowActivityMs(target);
        // a line the kit typed lately, even one the pane hasn't echoed yet, means it is spoken to:
        // its window stays, and the line with it
        if (!(idle >= idleMs) || !(Date.now() - lastTypedMs(target) >= idleMs) || heldPending(suspendedHeldKey(name)) || !paneIdleAtPrompt(target) || paneAgentChildren(target) !== 0 || agentOwnWork(target)) return false;
        // one already suspended whose window would not close gets no second line, only the close
        if (!sessionSuspended(name)) appendLog({ type: 'act', class: 'worker-slots', what: `suspended ${role} ${name}: idle at its prompt for ${Math.round(idle / 60000)} min, waiting on ${waits}; a line sent to it resumes it`, refs: [role === 'worker' ? name : `plan/${name.slice('plan-'.length)}`], reversible: true }, 'supervisor');
        return !!tmux(['kill-window', '-t', tmuxTarget(name)]);
      });
      return !held.busy && held.value === true;
    });
  } catch { return false; }
}
// What the workers are owed from the supervisor's saved acts and haven't been sent (kit-2157), read from
// this process's fold alone: { ticket, act, kind, text, re }, in the order to send them. An act the kit
// refused is no line, so nothing is owed for it. Two kinds, each for an act under 2 hours old:
// - its ticket merged (merge's act, or merge --landed's): one info, until the supervisor has written to
//   that ticket after the act or its worker has logged done. These go first: a message sent for an
//   approval would read as the supervisor's own word after the merge.
// - its spec or plan was approved: one ruling for each act, until a message from the supervisor to that
//   ticket names the act's id. Only the newest act of its class for the ticket, and none corrected
//   (itself, or the decision it carries out). A decision's id is no proof that its act was saved, and a
//   reply to the same request may be about something else, so neither counts as told.
// unsaid: messages in the log to read as never sent, by id (afterActsTick's, cut short).
export function workerWordsOwed(now = Date.now(), unsaid = []) {
  const fresh = logObjects('act').filter((a) => a.created_by === 'supervisor' && ['merge-word', 'approve-spec', 'approve-plan'].includes(a.class) && now - Date.parse(a.created_at) < 2 * 3600000).sort(byTime);
  if (!fresh.length) return [];
  const messages = logObjects('message').filter((m) => !unsaid.includes(m.id)).sort(byTime);
  const answered = new Set(messages.map((m) => m.re).filter(Boolean));
  const told = (id) => messages.filter((m) => m.created_by === 'supervisor' && m.to === id);
  const asked = (id, kinds) => messages.filter((m) => m.created_by === id && m.to === 'supervisor' && kinds.includes(m.kind));
  const flat = (t) => String(t ?? '').replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, ' ').trim();
  const merged = [];
  const approved = [];
  const landed = new Map();
  for (const a of fresh) if (a.class === 'merge-word' && a.refs?.length && String(a.what ?? '').startsWith(`merged ticket/${a.refs[0]} at `)) landed.set(a.refs[0], a);
  for (const [id, act] of landed) {
    if (told(id).some((m) => m.created_at > act.created_at)) continue;
    if (logObjects('phase').some((p) => p.created_by === id && p.to === 'done' && p.created_at > act.created_at)) continue;
    const request = asked(id, ['merge-request']).filter((m) => m.created_at < act.created_at).pop();
    merged.push({ ticket: id, act, kind: 'info', re: request?.id ?? null, text: `${id} merged (act ${act.id}). Finish as worker.md §8 says: log phase done, then exit.` });
  }
  for (const act of fresh) for (const id of act.class === 'merge-word' ? [] : new Set(approvedBy(act))) {
    if (!tickets().has(id) || approvalOf(id, act.class)?.id !== act.id) continue;
    const decision = act.decision ? readLog().objects.get(act.decision) : null;
    if (correctionOf(act) || (decision && correctionOf(decision)) || told(id).some((m) => String(m.text).includes(act.id))) continue;
    // the request it answers: the newest unanswered one the act or its decision names, a review request
    // before any other; when they name none, the ticket's one open review request, and none if several
    const refs = [...(act.refs ?? []), ...(decision?.refs ?? [])];
    const review = asked(id, ['review-request']);
    const unanswered = (ms) => ms.filter((m) => !answered.has(m.id));
    const named = [review, asked(id, ['merge-request', 'blocked', 'design-change'])].map((ms) => ms.filter((m) => refs.includes(m.id)));
    const open = unanswered(review.filter((m) => m.created_at < act.created_at));
    const re = named.some((ms) => ms.length) ? named.map(unanswered).find((ms) => ms.length)?.pop().id ?? null : open.length === 1 ? open[0].id : null;
    const head = `Approved by act ${act.id} (${act.class}${act.selfcheck?.draft ? `, draft ${act.selfcheck.draft}` : ''}): `;
    // a message is at most 600 characters: the act's own words are what is cut, never its id or the draft
    const words = flat(act.what);
    const room = 600 - head.length;
    const text = words.length > room ? `${words.slice(0, room - 1).replace(/[\ud800-\udbff]$/, '')}…` : words;
    approved.push({ ticket: id, act, kind: 'ruling', re, text: `${head}${text}` });
  }
  return [...merged, ...approved];
}
// The tick's own messages to workers (kit-2157), first in suspendIdleSessions, whatever suspend_idle_minutes
// says: only on the machine that holds the fleet, and one tick at a time (two dashboards can tick one
// project). All that is owed is listed, then sent. The fold may be a minute old by then, so just before
// each send the lines the log has gained since are read, from where the fold ended in each file, and
// nothing is folded again: a new line from the supervisor about that ticket, a message to its worker, a
// correction, or (for a merge) its worker's done leaves that one for the next tick, which reads it.
export function afterActsTick() {
  if (hubRecordOff() || hostState().refused) return;
  let log = readLog();
  const sent = new Set();
  const gainedIn = (ours) => (fs.existsSync(liveLogDir()) ? fs.readdirSync(liveLogDir()) : []).filter(ours).flatMap((f) => {
    const last = log.tails.get(f)?.last ?? '';
    const file = path.join(liveLogDir(), f);
    // from the end back, twice as far each time, until a line the fold had is reached: a file only grows, in the order of its times
    const fd = fs.openSync(file, 'r');
    try {
      const { size } = fs.fstatSync(fd);
      for (let n = 65536; ; n *= 2) {
        const from = Math.max(0, size - n);
        const buf = Buffer.alloc(size - from);
        fs.readSync(fd, buf, 0, buf.length, from);
        const text = buf.toString('utf8');
        const { lines } = parseLines(from ? text.slice(text.indexOf('\n') + 1) : text, f, { validate: false });
        if (!from || (lines.length && lines[0].at <= last)) return lines.filter((l) => l.at > last);
      }
    } finally { fs.closeSync(fd); }
  }).filter((l) => !sent.has(l.id));
  const gained = (id) => gainedIn((f) => /^(supervisor|owner)-\d{4}-\d{2}\.jsonl$/.test(f) || f === `${id}.jsonl`);
  const changed = ({ ticket, act }) => gained(ticket).some((l) => {
    if (l.corrected !== undefined) return l.id === act.decision || (log.objects.get(l.id)?.refs ?? []).includes(ticket);
    if (l.type === 'message' && [l.to, l.ticket].includes(ticket)) return true;
    if (l.by === ticket) return act.class === 'merge-word' && l.type === 'phase' && l.to === 'done';
    return l.by === 'supervisor' && (l.id === ticket || (l.refs ?? []).includes(ticket));
  });
  // The lock names its holder: while that lives, the lock is kept, however old; one a killed tick left is let
  // go at once; one whose holder can't be read, after 120 s (tryLock's staleMs). A dead one's is moved aside
  // first and looked at again: another tick's new lock goes back where it was
  const lock = path.join(runDir, 'after-acts');
  const read = (file) => { try { return JSON.parse(readText(file)); } catch { return null; } };
  const holder = (dir) => read(path.join(dir, 'holder'));
  // the messages begun and not known to have reached their worker, [{ ticket, act }]
  const begunFile = path.join(runDir, 'after-acts.json');
  const begunNow = () => { const b = read(begunFile); return Array.isArray(b) ? b.filter((x) => typeof x?.ticket === 'string' && typeof x.act === 'string') : []; };
  const tell = () => {
    if (!workerWordsOwed().length && !begunNow().length) return;
    const was = holder(`${lock}.lock`);
    if (was && pidLive(was.pid, was.start)) return;
    if (was) {
      const aside = `${lock}.gone-${process.pid}`;
      try { fs.renameSync(`${lock}.lock`, aside); } catch { return; }
      if (holder(aside)?.pid !== was.pid) { try { fs.renameSync(aside, `${lock}.lock`); } catch { fs.rmSync(aside, { recursive: true, force: true }); } return; }
      fs.rmSync(aside, { recursive: true, force: true });
    }
    tryLock(lock, () => {
      writeJson(path.join(`${lock}.lock`, 'holder'), { pid: process.pid, start: processStart(process.pid) });
      // One a dead tick had begun can be in the log and neither typed nor held, and only a held line wakes a
      // suspended session. Such a message is read as unsaid, so it goes again if it is still owed, and is
      // not logged twice; never after a later message to that worker, which would then read this one last
      const messages = logObjects('message').sort(byTime);
      const cut = new Map();
      let begun = begunNow();
      for (const { ticket, act } of begun) {
        const last = messages.filter((m) => m.to === ticket).pop();
        if (last?.kit && String(last.text).includes(act)) cut.set(`${ticket} ${act}`, last);
      }
      // the cut ones first: they are older than anything this tick sends, and a worker reads the last one last
      const isCut = (o) => cut.has(`${o.ticket} ${o.act.id}`);
      const owed = workerWordsOwed(Date.now(), [...cut.values()].map((m) => m.id)).sort((a, b) => isCut(b) - isCut(a));
      const keep = (list) => { begun = list; writeJson(begunFile, begun); };
      const others = (o) => begun.filter((b) => b.act !== o.act.id || b.ticket !== o.ticket);
      // one no longer owed is let go; one whose act this reading of the log is too old to have is not
      keep(begun.filter((b) => !log.objects.has(b.act) || owed.some((o) => o.act.id === b.act && o.ticket === b.ticket)));
      const answered = new Set();
      for (const o of owed) {
        // one that can't be sent is said and costs the others nothing; a refusal (die) is thrown here, not an exit
        setDieThrows(true);
        try {
          if (changed(o)) continue;
          keep([...others(o), { ticket: o.ticket, act: o.act.id }]);
          const report = {};
          const line = sendLine({ to: o.ticket, kind: o.kind, text: o.text, re: answered.has(o.re) ? null : o.re, from: 'supervisor', ticket: o.ticket, kit: true, logged: cut.get(`${o.ticket} ${o.act.id}`) ?? null }, report);
          sent.add(line.id);
          if (o.re) answered.add(o.re);
          // a suspended worker's that was not held is still to reach it: the next tick tries again
          if (report.typed || !sessionSuspended(o.ticket)) keep(others(o));
        } catch (e) { warn(`after acts: ${o.ticket} was not told of ${o.act.id}: ${e?.message ?? e}`); } finally { setDieThrows(false); }
      }
    }, { staleMs: 120000 });
  };
  // then the finished workers' sessions (kit-2159): each looked at with no lock held, until three can
  // close or half the time left is gone, then those are closed. None is begun once this process is 90 s old: it is
  // killed at 120. It starts at any of them, so the ones that stay can't take every tick
  const close = () => {
    log = readLog();
    const launches = lastLaunches();
    const open = ourWindows(tmuxSession()).map(({ name }) => ({ name, done: tickets().has(name) ? lastPhaseOf(name) : null })).filter((w) => w.done?.to === 'done');
    const [start, half, ready] = [Math.floor(Math.random() * open.length), (process.uptime() + 90) / 2, []];
    const news = (name) => gainedIn((f) => f.endsWith('.jsonl') && fs.statSync(path.join(liveLogDir(), f)).mtimeMs >= performance.timeOrigin - 1000).some((l) => [l.by, l.id, l.to, l.ticket, ...(l.refs ?? [])].includes(name) || LAUNCH_ACT.exec(String(l.what))?.[2] === name);
    // news: a line saved since that reading is its own, or names it. whyOpen: what goes wrong with one costs the others nothing
    const [NO_TIME, whyOpen] = ['the tick had no time left to look at it', (fn) => {
      setDieThrows(true);
      try { return fn(); } catch (e) { return `looking at it failed: ${e?.message ?? e}`; } finally { setDieThrows(false); }
    }];
    for (const w of [...open.slice(start), ...open.slice(0, start)]) {
      if (ready.length >= 3 || process.uptime() >= half) break;
      if (!(w.why = whyOpen(() => (w.look = finishedSession(w.name)).why ?? null))) ready.push(w);
    }
    for (const w of ready) {
      if (!(w.why = process.uptime() >= 90 ? NO_TIME : whyOpen(() => closeFinishedSession(w.name, w.look, news)))) out(`closed ${w.name}: its ticket landed and its worker is done`);
    }
    // one still open a day after its done (or its start, if later): the supervisor is told why, once for each done, one a tick
    const told = [...log.objects.values()].filter((m) => m.type === 'message' && m.kit === true && m.to === 'supervisor').map((m) => String(m.text));
    const late = open.find((w) => (w.why || open.every((x) => x.why === undefined)) && Date.now() - Math.max(Date.parse(w.done.created_at), launches.get(w.name)?.at ?? 0) >= 86400000 && !told.some((t) => t.includes(w.done.id)));
    if (late && !news(late.name) && setDieThrows(true)) sendLine({ to: 'supervisor', kind: 'info', text: `${late.name} logged done at ${late.done.created_at} (${late.done.id}) and its session is still open: ${(late.why ?? NO_TIME).slice(0, 200)}. The kit looks again each minute; worker ${late.name} --remove closes it by hand.`.slice(0, 600), from: 'supervisor', ticket: late.name, kit: true });
  };
  try { tell(); } finally { try { close(); } catch (e) { warn(`finished sessions: ${e?.message ?? e}`); } finally { setDieThrows(false); } }
}
// Whether a worker whose last phase is done has a session to close (kit-2159): { target, trees, heads, ended }, or { why } it stays open. Its done came
// after its merge and its last start; then, as a suspend asks (suspendable), 15 quiet minutes, a window of the kit's that isn't the session's last (its own
// previews not counted), nobody at it, and an agent idle with no work of its own, or gone, a bare shell with no child. Nothing uncommitted, and each head on
// origin, on main or the one its merge act names. A read that fails leaves it open. was: the first look's answer; the second, under the locks, reads only what can have changed, never the log.
export function finishedSession(name, was = null) {
  const quiet = (at) => Date.now() - at >= 15 * 60000;
  const launched = was ?? lastLaunches().get(name);
  if (!was) {
    const merged = mergeShaFor(name) ? mergedAt(name) : null;
    const done = Date.parse(lastPhaseOf(name)?.created_at ?? '');
    const said = [workerState(name)?.last_seen, ...logObjects('message').filter((m) => m.to === name).map((m) => m.created_at)];
    const why = launched?.role !== 'worker' ? 'the log has no start of it' : merged === null ? 'its ticket is not merged' : !(done > merged) ? 'its done came before its ticket merged'
      : !(done > launched.at) ? 'it was started again after its done' : !said.every((at) => quiet(Date.parse(at ?? ''))) ? 'something was logged by it or sent to it in the last 15 minutes' : null;
    if (why) return { why };
  }
  const home = path.join(mainRoot, '.worktrees', name);
  const list = (cmd, target, id) => (sh('tmux', [cmd, '-t', target, '-F', id]) ?? '').split('\n').filter(Boolean);
  const [target, ...more] = list('list-panes', was?.target ?? tmuxTarget(name), '#{pane_id}');
  if (!target || more.length) return { why: target ? `its window has ${more.length + 1} panes` : 'its window could not be read' };
  const previews = readPreviews().filter((r) => r.session === name).map((r) => r.run?.window);
  const [pid, unread, held] = [Number(sh('tmux', ['display-message', '-p', '-t', target, '#{pane_pid}'])), 'tmux could not say who is at its window', heldDir(suspendedHeldKey(name))];
  // heldPending takes a folder it can't list for an empty one: listed here first, that throws, which leaves the session open
  const heldOf = () => { for (const d of [path.dirname(held), held]) if (fs.statSync(d, { throwIfNoEntry: false })) fs.readdirSync(d); return heldPending(suspendedHeldKey(name)); };
  const [shell, ...args] = processInfo(pid)?.args ?? [''];
  // an agent that has exited: the pane's own process is a shell started to run no command, with no child
  const bare = () => SHELLS.has(path.basename(shell).replace(/^-/, '')) && args.every((a) => /^-(?:-|[^c]*$)/.test(a)) && spawnSync('pgrep', ['-P', String(pid)], { timeout: 10000 }).status === 1;
  const why = !was && !fs.existsSync(home) ? 'its worktree is gone' : !was && !launchedByKit(target, name, 'worker') ? 'the kit did not launch its window'
    : list('list-windows', `=${tmuxSession()}`, '#{window_id}').filter((w) => !previews.includes(w)).length < 2 ? "its window is the tmux session's last"
    : !quiet(windowActivityMs(target)) ? 'its window showed something in the last 15 minutes' : !quiet(lastTypedMs(target)) ? 'the kit typed into it in the last 15 minutes'
    : [clientActiveOn(target, { unread }), ownerLineOpen(target, { release: false, unread })].map((v, i) => (v === true ? ['someone is at its window', "the owner's line is open in it"][i] : v)).find(Boolean) ?? (heldOf() ? 'a line is held for it'
    : bare() ? null : !paneIdleAtPrompt(target) ? 'its agent is not idle at an empty prompt' : agentOwnWork(target, { unread: 'its background agents could not be read' }));
  if (why) return { why };
  const [heads, trees] = [[], was?.trees ?? [home, ...(recordsInHomeId(name) ? [recordsWorktreePath(name)] : [])].filter((w) => fs.existsSync(w)).map((wt) => [wt, worktreeRepo(wt)])];
  for (const [wt, R] of trees) {
    const at = `.worktrees/${path.basename(wt)}`;
    const status = R?.git(['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all', '--ignore-submodules=none'], wt) ?? null;
    const head = R?.git(['rev-parse', 'HEAD'], wt);
    if (status || status === null || !head) return { why: status ? `${at} has uncommitted changes` : `git could not read ${at}` };
    heads.push(head);
    const branch = !was && R.git(['symbolic-ref', '--short', '-q', 'HEAD'], wt);
    if (!was && !R.git(['for-each-ref', '--contains', head, '--count=1', '--format=%(refname)', 'refs/remotes/origin/', `refs/heads/${R.settings.main_branch}`], R.root) && !(branch && mergedAtSha(branch, head))) return { why: `${at} has commits on neither origin nor main` };
  }
  if (was && heads.join() !== was.heads.join()) return { why: 'its worktree has a new commit' };
  return was ?? { target, trees, heads, ended: sessionEndedAt(name) >= launched.at };
}
// Close one finishedSession found: under its launch lock (a start of it holds that until it is logged) and its
// pane's typing lock, neither waited for, it is looked at again, the lines the log has gained last (news). Its
// previews stop, the act is logged, its window closes; one already ended gets no second act. Why it stays, or null.
export function closeFinishedSession(name, was, news) {
  // what came since the first look, asked again once the previews have stopped: that can wait for a record's lock
  const [began, late] = [Date.now(), () => (news(name) ? 'something was just logged about it' : Date.now() - began > 5000 ? 'the last look at it took over 5 seconds' : null)];
  const why = tryLock(path.join(runDir, `launch-${name}`), () => typeLock.run(was.target, () => {
    // typeLock runs this with no lock when it can't tell the pane; an older kit takes a launch lock over at 10 s: neither closes
    const kept = !typeLock.held.has(typeLock.file(was.target)) ? 'its typing lock could not be taken' : finishedSession(name, was).why ?? late() ?? stopPreviewsOf(name, { keepRecords: false }) ?? late();
    if (kept) return kept;
    if (!was.ended) appendLog({ type: 'act', class: 'worker-slots', what: `ended worker ${name}: landed and done, closed by the kit`, refs: [name], reversible: true }, 'supervisor');
    return tmux(['kill-window', '-t', was.target]) ? null : 'tmux did not close its window';
  }, { waitMs: 0 }));
  return !why || why.busy ? 'a start of it, or a line typed into it, was under way' : why.value;
}
// The tick's suspends: at most SUSPEND_PER_TICK, of this project's own windows only, never one held
// on purpose or finished (held: those are parked or ended by their own commands). The names suspended.
export const SUSPEND_PER_TICK = 3;
export function suspendIdleSessions(launchOf, held) {
  // first, and whatever the setting says: what the workers are owed (kit-2157)
  try { afterActsTick(); } catch (e) { warn(`after acts: ${e?.message ?? e}`); }
  const idleMs = suspendIdleMs();
  if (idleMs === null) return [];
  const did = [];
  for (const { name } of ourWindows(tmuxSession())) {
    if (did.length >= SUSPEND_PER_TICK) break;
    const launch = launchOf(name);
    if (!launch || held(name)) continue;
    const can = suspendable(name, launch[0], idleMs);
    if (can && suspendSession(name, launch[0], can, idleMs)) did.push(name);
  }
  return did;
}
// The suspended sessions with a line held for them, oldest hold first: the ones to wake.
export function suspendedToWake(launchOf) {
  const found = [];
  for (const name of sessionMarks().keys()) {
    if (!sessionSuspended(name) || !launchOf(name) || suspendedPastResume(name, launchOf(name))) continue;
    const key = suspendedHeldKey(name);
    if (!heldPending(key)) continue;
    found.push({ name, launch: launchOf(name), since: heldFiles(heldDir(key))[0] ?? '' });
  }
  return found.sort((a, b) => a.since.localeCompare(b.since));
}
// Whether a suspended session with a line held for it is woken now: { force } to wake it, or
// { wait: words } to leave it, its line still held. A session its goal's park or let-go holds is
// woken only to obey that hold (the park ruling sent to it: commit, write its handoff, park), and
// with --force, the one way past the hold makeSession puts on every start; one held with no ruling
// sent waits for it, so a parked fleet never resumes work. Otherwise as a relaunch: none at or over
// the memory ceiling, and a planner only while fewer than max_active_planners have a window (a
// suspended planner keeps its slot, plannerSlots). A park ruling goes through either way: a full
// box or a full planner cap must not keep a fleet from parking. An old-style drain and a held ticket
// keep it down, as they keep the relaunch after a restart.
export function wakeVerdict(name, launch, s = loadSettings()) {
  // an old-style fleet drain holds every session with no goal hold, so no park ruling is ever sent
  // for it: it waits for fleet unpark, which is the only way out of one
  const legacy = draining();
  if (legacy) return { wait: `the fleet is drained by an old drain (${legacy.id}): nothing resumes until fleet unpark` };
  const mode = launch[0] === 'worker' ? ticketMode(tickets().get(name)) : sessionMode(name);
  if (['park', 'let-go'].includes(mode)) {
    const cause = currentCause(name);
    if (cause && parkRulingSent(name, cause.marker)) return { force: true };
    return { wait: `its goal is ${holdWords(mode)} and no park ruling was sent to it: goal park-sessions --all sends it one, which wakes it to park` };
  }
  // a held ticket stays down (a park still wakes it, above), as the relaunch after a restart keeps it: its line waits for the release
  if (launch[0] === 'worker' && isHeld(tickets().get(name) ?? {})) return { wait: `its ticket is held (${String(tickets().get(name).held).trim().slice(0, 80)}): ticket release ${name} lets the next tick wake it` };
  const full = memoryFull(s);
  if (full) return { wait: `${full.words}: it is woken once there is room` };
  const cap = s.max_active_planners;
  if (launch[0] === 'planner' && cap != null && planners().filter((p) => p.window).length >= cap) return { wait: `${plural(cap, 'planner')} already run (max_active_planners): it is woken once one stops` };
  return { force: false };
}
// Wake one: resumed in a new window, under the caps every restart shares. 'woken', 'failed' (why in
// report.why), 'gave-up', 'slot-held', 'left' (its window is there after all: someone resumed it
// first), or null when not due. Its "resumed …" act is the record, and ends the suspend
// (sessionSuspended); one woken with --force says so in that act.
export function wakeSuspended(name, launch, budget, force = false, report = {}, active = null, fresh = false) {
  const now = Date.now();
  const verdict = claimRestart(name, budget, now);
  if (verdict !== 'go') return verdict;
  // fresh (kit-1486): as relaunchGone's
  const r = relaunchChild(launch, ['--if-gone', ...(force ? ['--force'] : []), ...(fresh ? ['--fresh'] : [])], budget, fresh ? { DEVTEAM_ACCOUNT_NOW: active, DEVTEAM_FRESH_WHY: 'began-under' } : {});
  if (r.status === IF_GONE_LEFT) { releaseRestart(name, now); return 'left'; }
  if (r.status === setupSlots.SLOT_WAIT) { releaseRestart(name, now); return 'slot-held'; }
  if (r.status !== 0) {
    report.why = (r.stderr || r.error?.message || `exit ${r.status}`).trim().split('\n').filter(Boolean).pop()?.slice(0, 200) ?? `exit ${r.status}`;
    out(`could not resume ${name}, suspended with a line held for it: ${report.why}`);
  }
  return r.status === 0 ? 'woken' : 'failed';
}
// A suspended session's worktree, which its resume runs in (home's .worktrees/<name>, for a linked
// repo's ticket too).
export const suspendedWorktree = (name) => fs.existsSync(path.join(mainRoot, '.worktrees', name));
// Why a suspended session can never be resumed, or null: its worktree is gone (the tidy took a
// landed planner's, or it was removed by hand), its ticket merged or superseded, or its plan landed.
// A merged ticket is resumable, and must be: the merge line wakes its worker to log phase done (its
// final spend) and exit, as worker.md asks, and makeSession refuses no merged resume. A plan counts
// as landed only on a positive sign (its plan file on main, or its branch merged into main), never
// because a git read failed: unknown ends nothing.
export function suspendedPastResume(name, launch) {
  if (!suspendedWorktree(name)) return 'its worktree is gone';
  if (launch[0] === 'worker') {
    const t = tickets().get(name);
    return t?.superseded_by ? `its ticket is superseded by ${t.superseded_by}` : null;
  }
  const main = mainRef();
  if (!main) return null;
  if (hasPathAt(main, `${projectRel}/log/${name}.jsonl`)) return 'its plan has landed';
  const tip = git(['rev-parse', '--verify', '-q', `refs/heads/plan/${launch[1]}`]);
  return tip && git(['merge-base', '--is-ancestor', tip, main]) !== null && !mainLog().some((c) => c.sha === tip) ? 'its plan has landed' : null;
}
// The suspended sessions that can never be resumed, ended (endSession, its one act) with the lines
// held for them let go (dropHeld says each in the log, where its recipient reads it): a resume would
// be refused or start work that is over, every tick, for as long as a line was held. The names
// ended, with why.
export function endPastResume() {
  const ended = [];
  for (const name of sessionMarks().keys()) {
    const launch = kitLaunchOf(name);
    if (!launch || !sessionSuspended(name)) continue;
    const why = suspendedPastResume(name, launch);
    if (!why) continue;
    setDieThrows((true));
    try { endSession(launch[0], launch[1], `suspended, and ${why}: nothing can resume it`); } catch { continue; } finally { setDieThrows((false)); }
    const key = suspendedHeldKey(name);
    for (const n of heldFiles(heldDir(key))) dropHeld(key, path.join(heldDir(key), n), `its session was suspended and has ended: ${why}`);
    ended.push({ name, why });
  }
  if (ended.length) dropLogCache();
  return ended;
}
// A held park ruling (parkMessage: "Park: …" and its cause's marker) whose park was lifted, or
// replaced by another, before the suspended session woke: let go, so an unparked session isn't
// woken to park for nothing. The number let go.
export const PARK_RULING_HELD = /\] Park: .* \[((?:fleet|park|let-go):[^\]\s]+)\]$/;
export function dropLiftedParkRulings(name, launch) {
  const mode = launch[0] === 'worker' ? ticketMode(tickets().get(name)) : sessionMode(name);
  const now = ['park', 'let-go'].includes(mode) ? currentCause(name)?.marker ?? null : null;
  const key = suspendedHeldKey(name);
  let dropped = 0;
  for (const n of heldFiles(heldDir(key))) {
    const f = path.join(heldDir(key), n);
    let line = '';
    try { line = String(readJson(f)?.line ?? ''); } catch {}
    const m = PARK_RULING_HELD.exec(line);
    if (m && m[1] !== now && dropHeld(key, f, 'the park it carried was lifted before the session woke')) dropped += 1;
  }
  return dropped;
}
// The kit's own sessions as accounts-tick launches them: a planner by its plan-<feature> window, a
// worker by its ticket.
export const kitLaunchOf = (name) => (name.startsWith('plan-') ? ['planner', name.slice('plan-'.length)] : tickets().has(name) ? ['worker', name] : null);
// A suspended session's held line that has waited this long without a wake is a finding
// (suspended-not-woken), as is any refused resume at once: nothing else would bring it back.
export const SUSPENDED_WAKE_LATE_MS = 30 * 60 * 1000;
// makeSession --replace-agent: the pane's process becomes a shell in the worktree. respawn-pane -k
// only sends SIGHUP, so the process and its direct children (the agent, under the pane's shell) are
// noted first, and any still alive a moment later get a SIGTERM. Only those pids.
export function replacePaneProcess(target, wt) {
  const pid = Number(sh('tmux', ['display-message', '-p', '-t', target, '#{pane_pid}']));
  if (!Number.isInteger(pid) || pid <= 1) return `could not read the process of ${target}: left as it was`;
  const pids = [pid, ...(sh('pgrep', ['-P', String(pid)]) ?? '').split('\n').map(Number).filter((p) => Number.isInteger(p) && p > 1)];
  // a login shell, as a new window gets, not the pane's first command (respawn-pane's default), which may be the agent itself
  const shell = sh('tmux', ['show-options', '-gv', 'default-shell'])?.trim() || process.env.SHELL || '/bin/sh';
  if (!tmux(['respawn-pane', '-k', '-c', wt, '-t', target, `${shell} -l`])) return `could not replace the process in ${target}`;
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
  for (const p of pids) {
    try { process.kill(p, 0); process.kill(p, 'SIGTERM'); } catch {}
  }
  return null;
}
// The supervisor's transcript ending on a rate-limit error means it has stopped: reported, and when
// it runs in tmux and can be restarted on that exact conversation, restarted (restartSupervisor).
// Which one is the supervisor's: of the newest few in the main checkout, the one the kit started as the supervisor or
// that ran supervisor commands (a command it ran: reading or quoting the words is not enough).
// Nothing else is taken for it, and a limit lasts a week at most.
// `DEVTEAM_ROLE=supervisor node …`, after an optional `cd <dir> &&` or `cd <dir>;`, and the
// `export DEVTEAM_ROLE=supervisor; …devteam.mjs …` form a session that set up its own fleet writes
export const SUPERVISOR_COMMAND = /^\s*(?:cd \S+\s*(?:&&|;)\s*)?(?:DEVTEAM_ROLE=supervisor node |export DEVTEAM_ROLE=supervisor\s*(?:;|&&)[^\n]*\bdevteam\.mjs\b)/;
export const SUPERVISOR_LIMIT_MAX_MS = 7 * 24 * 3600000;
export function supervisorTranscript() {
  const dir = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'), 'projects', realOrSelf(mainRoot).replace(/[^a-zA-Z0-9]/g, '-'));
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => ({ f: path.join(dir, f), m: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.m - a.m).slice(0, 5); } catch { return null; }
  // The head is read far enough to reach the first user message: Claude Code can write large
  // attachment and snapshot lines before it (85 KB of them in one supervisor's transcript).
  const read = (f, tail) => { const fd = fs.openSync(f, 'r'); try { const size = fs.fstatSync(fd).size; const n = Math.min(size, tail ? 1024 * 1024 : 4 * 1024 * 1024); const b = Buffer.alloc(n); return b.toString('utf8', 0, fs.readSync(fd, b, 0, n, tail ? size - n : 0)); } finally { fs.closeSync(fd); } };
  const lines = (t) => t.split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  for (const { f } of files) {
    try {
      const end = read(f, true);
      const first = read(f, false).split('\n').reduce((u, l) => { if (u || !l.includes('"user"')) return u; try { const o = JSON.parse(l); return o?.type === 'user' ? o : null; } catch { return null; } }, null);
      const ran = lines(end).some((o) => o?.type === 'assistant' && Array.isArray(o.message?.content) && o.message.content.some((c) => c?.type === 'tool_use' && SUPERVISOR_COMMAND.test(String(c.input?.command ?? ''))));
      if (ran || JSON.stringify(first?.message ?? '').includes('You are the supervisor for this repository')) return { file: f, entries: lines(end) };
    } catch {}
  }
  return null;
}
export function supervisorLimit() {
  const t = supervisorTranscript();
  const last = t?.entries.filter((o) => o?.type === 'assistant').pop();
  if (!last) return null;
  if (last?.error !== 'rate_limit' || !(Date.now() - Date.parse(last.timestamp) < SUPERVISOR_LIMIT_MAX_MS)) return null;
  const c = last.message?.content;
  return { at: last.timestamp, text: String((Array.isArray(c) ? c[0]?.text : c) ?? 'usage limit').slice(0, 200), session: supervisorSessionId(t) };
}
// supervisor-session: the id of the supervisor's conversation, for resuming it after the machine
// died: it reads only what's on disk. Claude Code's alone; another harness, or none found, prints
// nothing, so nobody resumes a guess.
export function cmdSupervisorSession() {
  const id = supervisorSessionId();
  if (id) out(id);
}
// The conversation's id, only for Claude Code and only in the characters an id has: it goes on a
// command line. Null means nothing to resume rather than a guess.
export const SESSION_ID = /^[A-Za-z0-9_-]+$/;
export function supervisorSessionId(t = supervisorTranscript()) {
  if (!/^claude(\s|$)/.test(loadSettings().resume_command) || !t) return null;
  const id = path.basename(t.file, '.jsonl');
  return SESSION_ID.test(id) ? id : null;
}
// The repo's resume_command on this exact conversation (--continue replaced, as the box's boot
// does), or null when it has no --continue to replace.
export function supervisorResumeCommand(id, s = loadSettings()) {
  const cmd = s.resume_command;
  return /\s--continue(\s|$)/.test(cmd) ? cmd.replace(/(\s)--continue(?=\s|$)/, `$1--resume ${id}`) : null;
}
// A process's arguments and environment, from the OS, or null if they can't be read; a caller that
// needs the environment checks it isn't empty. Linux keeps them exact; ps runs each together with
// spaces, so the environment is what `ps e` adds to the arguments (nothing, on macOS, for a shell in
// /bin), and the arguments are only words.
export function processInfo(pid) {
  if (process.platform === 'linux') {
    const read = (f) => fs.readFileSync(`/proc/${pid}/${f}`, 'utf8').split('\0').filter(Boolean);
    try { return { args: read('cmdline'), env: read('environ') }; } catch { return null; }
  }
  const args = sh('ps', ['-ww', '-o', 'command=', '-p', String(pid)]);
  const both = sh('ps', ['eww', '-o', 'command=', '-p', String(pid)]);
  if (!args || !both?.startsWith(args)) return null;
  return { args: args.split(/\s+/), env: both.slice(args.length).trim().split(/\s+/).filter(Boolean) };
}
// The agent in a pane: the pane's own process, or the one child of its shell. Null when that can't
// be said for sure, and a caller deciding on it refuses.
export function paneAgentProcess(target) {
  const pid = Number(sh('tmux', ['display-message', '-p', '-t', target, '#{pane_pid}']));
  if (!Number.isInteger(pid) || pid <= 1) return null;
  const own = processInfo(pid);
  if (!own || !SHELLS.has(path.basename(own.args[0] ?? '').replace(/^-/, ''))) return own;
  const kids = (sh('pgrep', ['-P', String(pid)]) ?? '').split('\n').filter(Boolean);
  return kids.length === 1 ? processInfo(Number(kids[0])) : null;
}
// Was it started with the flag? Only among the options before its first plain argument: the prompt
// is an argument too, and can mention the flag. Not knowing reads as no.
export const SKIP_PERMISSIONS = '--dangerously-skip-permissions';
export function startedSkippingPermissions(args) {
  for (let i = /^(node|bun)$/.test(path.basename(args[0] ?? '')) ? 2 : 1; args[i]?.startsWith('-'); i++) {
    if (args[i] === SKIP_PERMISSIONS) return true;
    if (args[i + 1] && !args[i + 1].startsWith('-')) i++;
  }
  return false;
}
export const withoutSkipPermissions = (cmd) => cmd.replace(new RegExp(`\\s${SKIP_PERMISSIONS}(?=\\s|$)`, 'g'), '');
export const isSupervisorProcess = (p) => !!p && p.env.includes('DEVTEAM_ROLE=supervisor');
// The line that brings the supervisor back by hand (in a terminal, after a dead machine or a refused
// restart): DEVTEAM_ROLE first, as its own start has it. Null without a conversation to resume, unless
// pick and Claude Code: then its own list to choose it from (claude --resume with no id).
// Permission prompts stay on unless the supervisor running now was started without them.
// With the kit's guards, as every start has them (kit-1668): a Claude Code line names the policy, and
// its first half writes it (supervisor-policy), so a read still writes nothing and && starts nothing
// when the policy can't be written. A resume_command with a --settings of its own gets no line, only
// what to fix, worded to follow what fleet status and the at-limit finding put before it (kit-1929).
export function supervisorRecovery(id, { pick = false } = {}) {
  const rc = loadSettings().resume_command;
  if (!id && !(pick && /^claude(\s|$)/.test(rc))) return null;
  const cmd = id ? supervisorResumeCommand(id) ?? rc.replace(/^claude(?=\s|$)/, `claude --resume ${id}`) : /\s--continue(\s|$)/.test(rc) ? rc.replace(/(\s)--continue(?=\s|$)/, '$1--resume') : rc.replace(/^claude(?=\s|$)/, 'claude --resume');
  const { target } = resolvePane(supervisorTarget());
  const agent = target ? paneAgentProcess(target) : null;
  const kept = isSupervisorProcess(agent) && startedSkippingPermissions(agent.args) ? cmd : withoutSkipPermissions(cmd);
  const guarded = withSupervisorPolicy(kept, 'resume_command', { write: false });
  if (guarded.refused) return `fix its settings first: ${guarded.refused}; then, in the main checkout, run node docs/devteam/scripts/devteam.mjs recover --force --here`;
  return `${guarded.cmd !== kept ? `node ${shq(path.join(mainRoot, 'docs', 'devteam', 'scripts', 'devteam.mjs'))} supervisor-policy && ` : ''}DEVTEAM_ROLE=supervisor ${guarded.cmd}`;
}
// A supervisor in tmux stopped at a limit, on its exact conversation: claude --resume <id> from
// resume_command, in place of the pane's process, after the same refusals as a worker. Claude Code
// only; without an id, or for anything else, it isn't guessed at, and the finding says how to resume
// by hand. The same record and caps as restartPane, under the name "supervisor". Whatever the fleet's
// hold, as recover brings it back: a parked or drained fleet's supervisor still keeps the Inbox and
// answers threads, and under a move its own prompt has it carry the move on and start nothing.
export const SUPERVISOR_RESTART_PROMPT = 'You were restarted after a usage limit, on this same conversation. Carry on from where you were.';
// What to restart, null if it isn't due, or { refused } if the process can't be read. A banner in the
// recorded pane says nothing about whose conversation it is, so the id comes from a transcript that
// itself ends on a limit, and the pane's process must be running as the supervisor. It keeps the
// permissions it had: a supervisor started by hand without the flag is not given it.
// until (kit-780): when its origin read must end, inside the restart's budget; null only looks, and
// origin isn't asked (no restart follows, so no command is needed).
export function supervisorToRestart(until) {
  const { target, problem } = resolvePane(supervisorTarget());
  if (problem || !target || !paneStoppedAtLimit(target) || !paneStartedIn(target, fs.realpathSync(mainRoot))) return null;
  const id = supervisorLimit()?.session;
  if (!id) return null;
  // a pane whose process is plainly not the supervisor needs no command, so origin isn't asked
  const agent = paneAgentProcess(target);
  if (agent?.env.length && !isSupervisorProcess(agent)) return null;
  if (!until) return agent?.env.length && isSupervisorProcess(agent) ? { target, id, cmd: null } : null;
  // the owner's resume_command as origin has it, never a local ref's (kit-764): a refusal skips this
  // restart and says why
  const s = loadSettings({ origin: true, until });
  if (s.refused) return { refused: s.refused };
  const cmd = supervisorResumeCommand(id, s);
  if (!cmd) return null;
  if (!agent?.env.length) return { refused: `could not read the environment of the process in ${target}` };
  if (!isSupervisorProcess(agent)) return null;
  return { target, id, cmd: startedSkippingPermissions(agent.args) ? cmd : withoutSkipPermissions(cmd) };
}
// idle (recover --nudge --restart, kit-295): a supervisor running but idle at its prompt, found by
// its idle pane and its own conversation; a move under way holds it (a move ends the supervisor's
// session as its last step), and its prompt says why it was restarted.
export function restartSupervisor(budget, { idle = false } = {}) {
  if (idle && movingFleet()) return 'held';
  // a test's smaller budget (DEVTEAM_TEST only): a whole number of ms, 0 only looks
  const cap = process.env.DEVTEAM_TEST ? process.env.DEVTEAM_RESTART_BUDGET_MS : undefined;
  if (/^\d+$/.test(cap ?? '')) budget = Math.min(budget, Number(cap));
  // origin's read ends within 15 s (a healthy read takes seconds, and a refusal spends no attempt, so
  // the next due tick asks again), and 5 s before the budget, as a relaunch's child does
  // (relaunchChild), so the pane is still typed into inside it; no budget, no read (kit-780)
  const until = budget ? Date.now() + Math.min(15000, budget - 5000) : null;
  // stopped by a login change: a prompt into its own pane, no transcript or resume command needed
  const { target: pane, problem } = resolvePane(supervisorTarget());
  const find = idle ? idleSupervisorToRestart : supervisorToRestart;
  if (!idle && !problem && pane) {
    const login = loginChangedStop(pane, 'supervisor', budget, () => paneStartedIn(pane, fs.realpathSync(mainRoot)) && isSupervisorProcess(paneAgentProcess(pane)));
    if (login !== false) return login;
  }
  const found = find(until);
  if (!found || found.refused) return found;
  const { target, id } = found;
  // its Stop hook, as recover's start has it: --settings does not outlive the process it was given to
  // (refused before the restart is claimed: no attempt spent, nothing replaced)
  const guarded = withSupervisorPolicy(found.cmd, 'resume_command');
  if (guarded.refused) return { refused: guarded.refused };
  const { cmd } = guarded;
  const now = Date.now();
  const verdict = claimRestart('supervisor', budget, now);
  if (verdict !== 'go') return verdict;
  // the same order as --replace-agent: everything is checked once more, right before it is replaced
  const again = find(until);
  if (again?.target !== target || again.id !== id) { releaseRestart('supervisor', now); return null; }
  // the respawn and its typing under the pane's typing lock (kit-618), taken only now, so the owner's
  // keys never wait on origin's read: while the owner's line is open, or another writer holds the
  // lock, nothing is replaced and the attempt is given back (the next due tick asks again)
  const held = typeLock.run(target, (outer) => {
    if (outer && ownerLineOpen(target)) return null;
    // an idle pane can start a turn (a line typed since find's read): never replace one at work (kit-295)
    if (idle && paneNotIdle(target)) return null;
    // nor one whose background work started since (final-1 F1)
    if (idle && agentOwnWork(target)) return null;
    let why = replacePaneProcess(target, mainRoot);
    if (!why && !typeNow(target, `export DEVTEAM_ROLE=supervisor; ${sessionMarkerPrefix()}${cmd} '${idle ? WATCHDOG_RESTART_PROMPT : SUPERVISOR_RESTART_PROMPT}'`)) why = `could not type into ${target}; run ${cmd} there`;
    return { why };
  });
  if (held.busy || !held.value) { releaseRestart('supervisor', now); return null; }
  const failed = held.value.why;
  const why = idle ? 'idle at its prompt with nothing ticking' : 'stopped at a usage limit';
  appendLog({ type: 'observation', source: 'pane', kind: idle ? 'idle-restarted' : 'limit-restarted', subject: 'supervisor', detail: failed ? `the supervisor, ${why}, could not be restarted: ${failed}` : `the supervisor, ${why}, was restarted on conversation ${id}`, detector: 'pane', source_key: `${idle ? 'idle' : 'limit'}-restarted supervisor ${now}` });
  if (failed) out(`could not restart the supervisor: ${failed}`);
  return failed ? 'failed' : 'restarted';
}
/* watchdog start */
export const DASHBOARD_DOWN_MS = 5 * 60000;
// a stamp file's time, or null: any other shape, or a time that doesn't parse, reads as no stamp
export const stampOf = (file) => { try { const r = readJson(file); const t = Date.parse(r?.at); return r && typeof r.at === 'string' && Number.isFinite(t) ? { ...r, t } : null; } catch { return null; } };
// a failed write is swallowed: the stamp is a cache, and never the reason a tick fails
export function writeDashboardStamp() { try { writeJson(DASHBOARD_TICK_FILE, { at: nowIso(), pid: process.pid }); } catch {} }
// supervisor.md §11's respawn of the dashboard, with this project's session filled in
export const DASHBOARD_RUN = 'node docs/devteam/scripts/devteam.mjs dashboard';
export const dashboardRespawn = (session) => `tmux respawn-window -k -t "=${session}:dashboard" '${DASHBOARD_RUN}' 2>/dev/null || tmux new-window -d -t "=${session}" -n dashboard '${DASHBOARD_RUN}'`;
export const dashboardDown = (now = Date.now()) => { const d = stampOf(DASHBOARD_TICK_FILE); return d && now - d.t > DASHBOARD_DOWN_MS ? { at: d.at, minutes: Math.round((now - d.t) / 60000) } : null; };
export const tickEveryMs = (s = loadSettings()) => (Number(s.tick_minutes) > 0 ? Number(s.tick_minutes) : 15) * 60000;
// The one line, quietSupervisor's: a reminder, never a command run for the supervisor.
export const quietLine = (min, owed) => `From the kit: you haven't run wait${min === null ? '' : ` for ${min} min`}${owed ? ` and ${owed} is owed` : ''}. Run your tick (supervisor.md §3), then keep the loop.`;
// the last line's time (the minute tick's or recover --nudge's), 0 for none; written under the file's lock
export const lastNudgeAt = () => { try { const t = Date.parse(readJson(WATCHDOG_FILE)?.last_at); return Number.isFinite(t) ? t : 0; } catch { return 0; } };
export const saveNudgeAt = () => { try { writeJson(WATCHDOG_FILE, { last_at: nowIso() }); } catch {} };
// The supervisor's pane, and only it: run/supervisor-pane is a file any session here can write, so
// the pane it names must run in the main checkout, outside a worktree and the fleet's windows
// (notSupervisorPane, as an answer from the dashboard does). Its agent need not run as the
// supervisor: a session adopted in place has the role only on its commands (supervisor.md §1).
// { target } or { why }, with shell: true when that pane is the supervisor's own and its agent has
// quit to a shell there (kit-1261: the look says so).
export function watchdogPane() {
  const raw = supervisorTarget();
  const { target, problem } = resolvePane(raw);
  if (problem || !target) {
    const [cmd = '', tag = '', win = '', dead = '', pid = ''] = (raw ? sh('tmux', ['display-message', '-p', '-t', raw, '#{pane_current_command}\t#{@devteam-shell}\t#{window_name}\t#{pane_dead}\t#{pane_pid}']) ?? '' : '').split('\t');
    // quit, for sure: a live pane, its shell with no process under it (an agent stopped with Ctrl-Z
    // is still there, and recover --force would start a second one), where supervisorPaneIn looks
    const alone = () => spawnSync('pgrep', ['-P', pid], { timeout: 10000, stdio: 'ignore' }).status === 1;
    const shell = SHELLS.has(cmd.replace(/^-/, '')) && dead !== '1' && /^\d+$/.test(pid) && !tag && !SUPERVISOR_NOT_WINDOW.test(win) && !notSupervisorPane(raw) && alone();
    return { why: problem ?? 'no supervisor pane is recorded', ...(shell ? { shell } : {}) };
  }
  const not = notSupervisorPane(target);
  if (not) return { why: not };
  return { target };
}
// Why a line may not go into that pane now, or null: at work, a half-typed line, a usage limit or a
// prompt banner (the lost-Enter rescue's PANE_WAITS), not at its input box (a dialog, a menu, a
// shell), lines held for it (flushAllHeld types those first), or someone at the pane.
export function paneNotIdle(target) {
  const screen = paneScreen(target);
  const lines = screen.map((l) => l.trim()).filter(Boolean).slice(-15);
  if (lines.some((l) => PANE_WORKING.test(l) || PANE_BUSY.test(l))) return 'its pane is at work';
  if ((paneDraftIn(screen) ?? '') !== '') return 'its pane holds a half-typed line';
  if (lines.some((l) => !PANE_CODE.test(l) && PANE_WAITS.some(([, re]) => re.test(l)))) return 'its pane shows a usage limit or a prompt';
  if (!paneReadyIn(screen)) return 'its pane is not at its input box (a dialog, a menu or a shell)';
  const key = paneKey(target);
  if (key && heldPending(key)) return 'lines held for its pane go first';
  if (clientActiveOn(target)) return 'someone is at its pane';
  return null;
}
// A child of the agent that is a stdio server it started and keeps for its whole session (an MCP
// server, as Claude Code starts one): not a shell, its stdin and its stdout both a socket.
// Work rarely looks so: the agent runs its commands, a watch, a reviewer, through a shell, and an
// agent it started on pipes (claude, codex, opencode: isAgentArgs) is work too. A hook whose sh -c
// exec'd one program does look so; it lasts seconds and ends with the turn (kit-1261's accepted
// edge). A server ends with the agent, and a relaunch starts its own. Linux only (elsewhere false: every child is work, as
// before); null when the process or its descriptors can't be read.
export function stdioServer(pid) {
  if (process.platform !== 'linux') return false;
  const p = processInfo(pid);
  if (!p) return null;
  if (SHELLS.has(path.basename(p.args[0] ?? '').replace(/^-/, '')) || isAgentArgs(p.args)) return false;
  try { return [0, 1].every((fd) => /^socket:/.test(fs.readlinkSync(`/proc/${pid}/fd/${fd}`))); } catch { return null; }
}
// Why a relaunch would end work the agent still runs with its turn over, or null: a background shell
// its screen shows, or any process of its own but its stdio servers (a shell, a watch, a reviewer;
// kit-1261), read as suspend reads them (paneIdleAtPrompt's PANE_SHELL, paneAgentChildren). Not
// counted for sure is not idle.
export function agentOwnWork(target, { unread = 0 } = {}) {
  const screen = paneScreen(target); if (unread && !screen.some((l) => l.trim())) return unread;
  if (screen.some((l) => PANE_SHELL.test(l.trim()))) return 'its pane shows a background shell running';
  // kit-1273: Claude Code's background subagents run inside its own process, with no child while they
  // wait on the API. Its screen says so once its turn is over ("✻ Waiting for 1 background agent to
  // finish"), and its records do: ~/.claude/sessions/<pid>.json (its session id and folder, trusted only
  // when its procStart is this process's), then that session's subagents/agent-<id>.meta.json, one
  // running while its meta has no finished, its transcript written since the session started and not
  // ending on a stop (TaskStop leaves the meta unfinished). Codex, OpenCode, or no record: nothing more
  // is read, and the answer is as before.
  if (screen.some((l) => /^\W*Waiting for \d+ background agents? to finish\b/.test(l.trim()))) return 'its pane shows a background agent running';
  const subagents = (() => {
    try {
      if (process.platform !== 'linux') return 0;
      let pid = Number(sh('tmux', ['display-message', '-p', '-t', target, '#{pane_pid}']));
      if (!Number.isInteger(pid) || pid <= 1) return unread;
      let args = processInfo(pid)?.args ?? [];
      if (SHELLS.has(path.basename(args[0] ?? '').replace(/^-/, ''))) {
        const kids = (sh('pgrep', ['-P', String(pid)]) ?? '').split('\n').filter(Boolean);
        if (kids.length !== 1) return 0;
        pid = Number(kids[0]);
        args = processInfo(pid)?.args ?? [];
      }
      if (args.slice(0, 2).some((a) => /(?:^|\/)(codex|opencode)(?:\.[cm]?js)?$/.test(a))) return 0;
      // its records are under the config folder the agent itself was started with: its CLAUDE_CONFIG_DIR,
      // else its HOME's .claude; an environment that can't be read leaves the kit's own
      const envs = processInfo(pid)?.env ?? [];
      const own = (k) => envs.find((e) => e.startsWith(`${k}=`))?.slice(k.length + 1);
      const cfg = own('CLAUDE_CONFIG_DIR') || (envs.length ? path.join(own('HOME') || os.homedir(), '.claude') : process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'));
      const rec = readJson(path.join(cfg, 'sessions', `${pid}.json`));
      const start = processStart(pid);
      if (rec?.pid !== pid || !start || String(rec.procStart) !== String(start) || !/^[\w-]+$/.test(String(rec.sessionId)) || typeof rec.cwd !== 'string' || !Number.isFinite(rec.startedAt)) return 0;
      const dir = path.join(cfg, 'projects', rec.cwd.replace(/[^a-zA-Z0-9]/g, '-'), rec.sessionId, 'subagents');
      let n = 0;
      for (const f of fs.readdirSync(dir).filter((x) => /^agent-[\w-]+\.meta\.json$/.test(x))) {
        try {
          if (readJson(path.join(dir, f))?.finished === true) continue;
          const file = path.join(dir, f.replace(/\.meta\.json$/, '.jsonl'));
          const fd = fs.openSync(file, 'r');
          let tail;
          try { const st = fs.fstatSync(fd); if (!(st.mtimeMs >= rec.startedAt)) continue; const len = Math.min(st.size, 4096); const b = Buffer.alloc(len); tail = b.toString('utf8', 0, fs.readSync(fd, b, 0, len, st.size - len)); } finally { fs.closeSync(fd); }
          const last = tail.split('\n').filter((l) => l.trim()).pop() ?? '';
          let stopped = false;
          // a stop between tool calls or during one: "[Request interrupted by user]", "… for tool use]"
          try { const o = JSON.parse(last); const c = o.message?.content; stopped = o.type === 'user' && (typeof c === 'string' ? [c] : Array.isArray(c) ? c.map((x) => x?.text) : []).some((x) => typeof x === 'string' && x.startsWith('[Request interrupted by user')); } catch {}
          if (!stopped) n++;
        } catch (e) { if (unread && e?.code !== 'ENOENT') return unread; }
      }
      return n;
    } catch (e) { return e?.code === 'ENOENT' ? 0 : unread; }
  })();
  if (subagents) return subagents === unread ? unread : `its agent still runs ${subagents} background agent${subagents === 1 ? '' : 's'}`;
  const kids = paneAgentChildren(target, { pids: true });
  if (kids === null) return `could not count the processes its agent runs in ${target}`;
  const servers = kids.map(stdioServer);
  if (servers.includes(null)) return `could not count the processes its agent runs in ${target}`;
  const work = servers.filter((s) => !s).length;
  return work ? `its agent still runs ${work} process${work === 1 ? '' : 'es'} of its own (a background shell, a watch, a reviewer or a server)` : null;
}
// The line into that pane, its idleness read again under the pane's typing lock (as machine tell
// reads it), the owner's floor first: null when typed, else why not.
export function typeQuietLine(target, line) {
  const held = typeLock.run(target, (outer) => {
    if (outer && ownerLineOpen(target)) return 'the owner is typing in that terminal';
    const why = paneNotIdle(target);
    if (why) return why;
    return typeNow(target, line) ? null : 'the line did not go in';
  });
  return held.busy ? 'another writer holds its pane' : held.value;
}
// supervisor-quiet once its looks reach SUPERVISOR_QUIET_LOOKS, while the check it counted from is
// still the newest: a wait or a tick since clears it at once. { …accounts' record, min } or null.
export function supervisorQuietNow(acc) {
  const q = acc?.supervisor_quiet;
  if (!(Number(q?.looks) >= SUPERVISOR_QUIET_LOOKS) || typeof q.since !== 'string' || q.since !== supervisorCheckedAt()) return null;
  return { ...q, min: Math.floor((Date.now() - Date.parse(q.since)) / 60000) };
}
// What a look found when it couldn't type (kit-1261), kept as supervisor_quiet's pane: a turn still
// running four tick_minutes after the last check, an agent that quit to a shell, or one the watchdog
// can't read or type into (Codex, OpenCode).
export const STUCK_TICKS = 4;
export const OTHER_AGENTS = { codex: 'Codex', opencode: 'OpenCode' };
export function paneOtherAgent(target) {
  const args = paneAgentProcess(target)?.args.slice(0, 2) ?? [];
  return args.map((a) => /(?:^|\/)(codex|opencode)(?:\.[cm]?js)?$/.exec(a)?.[1]).find(Boolean) ?? null;
}
// The words each surface says for supervisor_quiet, only what is true of the pane (kit-1261): an
// idle Claude Code pane's as they were; the others name what the look found and what works there.
// The record is a file any agent can write: an unknown pane reads as none. hello's alert names no command.
export function quietWords(q, project = loadSettings().project ?? path.basename(mainRoot)) {
  const min = Number(q.min) || 0;
  const owed = String(q.owed ?? 'a move').slice(0, 120);
  const looks = plural(Number(q.looks) || 0, 'look');
  const cmd = (c) => `node docs/devteam/scripts/devteam.mjs ${c}`;
  const head = `no wait or tick for ${min} min`;
  const alert = (what) => `supervisor-quiet: the supervisor of ${project} has not run wait for ${min} min while ${owed} is owed${what}: look at its terminal`;
  const machine = (what) => (root) => `machine: supervisor quiet in ${root}: ${head} with a move owed, ${what}`;
  const agent = Object.hasOwn(OTHER_AGENTS, q.pane) ? OTHER_AGENTS[q.pane] : null;
  // each detail: below writes its clock itself, not through head: ack-budget.inbox's owner-ack probe moves it there
  if (q.pane === 'busy') return {
    detail: `no wait or tick for ${min} min while ${owed} is owed, and its pane shows a turn still running (${looks}; the watchdog types nothing into a running turn)`,
    suggestion: `look at its pane: a turn running with no wait for ${min} min may be stuck; interrupt it there (Esc), then recover --nudge types the line`,
    alert: alert(', and its pane shows a turn still running'),
    machine: machine(`and its pane shows a turn still running; look at its pane (Esc there if it is stuck), then from there: ${cmd('recover --nudge')}`),
  };
  if (q.pane === 'shell') return {
    detail: `no wait or tick for ${min} min while ${owed} is owed: its agent has quit, and its pane is at a shell prompt (${looks}; the watchdog types nothing into a shell)`,
    suggestion: 'recover --force starts it again: with its pane at a shell, plain recover reads it as stopped and leaves it so',
    alert: alert(', and its agent has quit to a shell'),
    machine: machine(`and its agent has quit to a shell; from there: ${cmd('recover --force')}`),
  };
  if (agent) return {
    detail: `no wait or tick for ${min} min while ${owed} is owed: it runs ${agent}, whose input the watchdog can't read or type into, so no line was typed (${looks})`,
    suggestion: 'look at its terminal: recover --nudge and --restart work only for Claude Code',
    alert: alert(`, and it runs ${agent}, which the watchdog can't type into`),
    machine: machine(`and it runs ${agent}, which the watchdog can't type into; look at its terminal`),
  };
  return {
    detail: `no wait or tick for ${min} min while ${owed} is owed, after ${looks} (${plural(Number(q.nudged) || 0, 'line')} typed into its pane, unanswered)`,
    suggestion: 'recover --nudge types the line once more; recover --nudge --restart relaunches the supervisor on its own conversation, as after a usage limit',
    alert: alert(` (${plural(Number(q.nudged) || 0, 'nudge')} typed)`),
    machine: machine(`and its nudges went unanswered; from there: ${cmd('recover --nudge')} (or recover --nudge --restart)`),
  };
}
// The supervisor relaunched on its own conversation (recover --nudge --restart): running but idle,
// where restartSupervisor's limit finder finds nothing. Null or { refused }, as supervisorToRestart's.
export const WATCHDOG_RESTART_PROMPT = 'From the kit, not the owner (record nothing from this as an owner answer): you were restarted on this same conversation because nothing had ticked for a while (recover --nudge --restart). Run the tick (supervisor.md §3) now, then start wait again.';
export function idleSupervisorToRestart(until) {
  const pane = watchdogPane();
  if (!pane.target) return { refused: pane.why };
  const { target } = pane;
  // a relaunch replaces the process: only one that runs as the supervisor (as the limit restart's)
  const agent = paneAgentProcess(target);
  if (!agent?.env.length) return { refused: `could not read the environment of the process in ${target}` };
  if (!isSupervisorProcess(agent)) return { refused: `the process in ${target} is not running as the supervisor` };
  const why = paneNotIdle(target);
  if (why) return { refused: why };
  if ((sh('tmux', ['list-panes', '-t', target, '-F', '#{pane_id}']) ?? '').split('\n').filter(Boolean).length !== 1) return { refused: 'its window is split' };
  if (!paneStartedIn(target, fs.realpathSync(mainRoot))) return { refused: `${target} did not start in the main checkout` };
  const work = agentOwnWork(target);
  if (work) return { refused: `${work}; recover --nudge reminds it instead` };
  const id = supervisorSessionId();
  if (!id) return { refused: 'no conversation of its own to resume (Claude Code only)' };
  if (!until) return { target, id, cmd: null };
  const s = loadSettings({ origin: true, until });
  if (s.refused) return { refused: s.refused };
  const cmd = supervisorResumeCommand(id, s);
  if (!cmd) return { refused: 'its resume_command has no --continue to replace' };
  return { target, id, cmd: startedSkippingPermissions(agent.args) ? cmd : withoutSkipPermissions(cmd) };
}
// recover --nudge [--restart]: the operator's, for a supervisor running but quiet (plain recover
// says "already running"). The line once, whatever the looks; its time is the last line's, so the
// minute tick doesn't type it again straight after. --restart relaunches it instead, only once it
// is quiet past two tick_minutes (a wait in flight checks in every HOST_REFRESH_MS).
export function recoverNudge() {
  const fail = (say) => { out(say); process.exitCode = 1; };
  if (flags['dry-run']) return fail('NOT nudged: recover --nudge has no --dry-run: it types one line into the supervisor\'s pane (with --restart, relaunches it); recover --dry-run says whether it is running');
  const at = supervisorCheckedAt();
  const min = at ? Math.floor((Date.now() - Date.parse(at)) / 60000) : null;
  if (flags.restart) {
    if (min !== null && Date.now() - Date.parse(at) < 2 * tickEveryMs()) return fail(`NOT restarted: it ran wait or a tick ${min} min ago, so a wait may be in flight; recover --nudge reminds it instead`);
    const r = withLock(WATCHDOG_FILE, () => restartSupervisor(RESTART_CHILD_MS, { idle: true }), { staleMs: 60000 });
    if (r === 'restarted') return out('restarted the supervisor on its own conversation: it runs the tick, then starts wait again');
    if (r?.refused) return fail(`NOT restarted: ${r.refused}`);
    return fail(`NOT restarted: ${r === 'failed' ? 'see the line above' : r === 'gave-up' ? `restarted ${RESTART_MAX} times in 6 hours already; look at its pane` : r === 'held' ? 'the fleet is moving to another machine, and the supervisor ends its session as the move\'s last step' : 'its pane changed or was in use, or the supervisor was restarted in the last 10 minutes; run it again later'}`);
  }
  const pane = watchdogPane();
  if (!pane.target) return fail(`NOT nudged: ${pane.why}`);
  const line = quietLine(min, null);
  // under the watchdog's own lock, so a minute tick's line and this one are never both typed
  const why = withLock(WATCHDOG_FILE, () => { const w = typeQuietLine(pane.target, line); if (w === null) saveNudgeAt(); return w; }, { staleMs: 60000 });
  if (why !== null) return fail(`NOT nudged: ${why}`);
  out(`nudged the supervisor: typed "${line}"`);
}
/* watchdog end */
// machine accounts [--use ccswap|claude-swap [--approved <question>]]: which tool holds this box's Claude
// logins, and the one move between them. Both tools keep one folder, so a move writes one word, the
// launcher's (~/.devteam/accounts-tool), and only once the other tool is seen to hold every account.
// While it runs that word is `moving`: the launcher turns every other caller away, and this command
// alone reaches either tool, by its own path. A stop at any step puts the stored readings and the word
// back as they were, a Ctrl-C included. No login is read or copied.
export function accountsMove(to, { approved = null } = {}) {
  // The ccswap releases that may hold logins: each was read and run first, and seen to read a login
  // again before writing it, to refuse a redirect to another host, to set aside a login whose owner it
  // can't confirm, and to save a renewed login when it is stopped. 1.14.0 does none of these.
  const ACCEPTED = [];
  const TOOLS = { 'claude-swap': '/opt/claude-swap/bin/cswap', ccswap: '/opt/ccswap/bin/ccswap' };
  const LAUNCHER = '/usr/local/bin/cswap';
  const usage = 'usage: machine accounts | machine accounts --use ccswap [--approved <question>] | machine accounts --use claude-swap';
  const home = path.join(os.homedir(), '.devteam');
  const word = path.join(home, 'accounts-tool');
  const root = cswapBackupRoot();
  const stored = path.join(root, 'cache', 'usage.json');
  const aside = `${stored}.devteam-move`;
  const copy = path.join(home, 'ccswap-move');
  const COPIED = ['sequence.json', 'settings.json', 'settings.local.json', 'autoswitch_state.json'];
  const stop = (why) => { throw new Error(why); };
  const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  const jsonAt = (file, fatal = false) => { try { return readText(file) === null ? null : JSON.parse(new TextDecoder('utf-8', { fatal, ignoreBOM: true }).decode(fs.readFileSync(file))); } catch (e) { if (e.code === 'ENOENT') return null; return stop(`${file} can't be read (${e.message})`); } };
  const wordNow = () => { try { return fs.readFileSync(word, 'utf8').split('\n')[0].trim(); } catch { return ''; } };
  const inUse = () => (wordNow() === 'ccswap' ? 'ccswap' : 'claude-swap');
  const name = (a) => `account ${a.number}${a.alias ? ` (${a.alias})` : ''}`;

  if (to === undefined) {
    const age = wordNow() === 'moving' ? Date.now() - fs.statSync(word).mtimeMs : -1;
    out(age >= 0 && age < 300000 ? 'A move between the two tools is under way.' : `This machine's Claude accounts are held by ${inUse()}.`);
    return out(usage);
  }
  if (!Object.hasOwn(TOOLS, to)) die(usage, 2);
  const role = process.env.DEVTEAM_ROLE;
  if (role && !['supervisor', 'operator'].includes(role)) die(`machine accounts --use: the supervisor's, the operator's or the owner's, not a ${role}'s`);
  if (!onBox()) die('machine accounts --use: only on a box, whose image has both tools and the launcher; this machine stays on claude-swap');

  // the launcher itself, not an image's older link to claude-swap under the same name
  const isLauncher = (f) => { try { return fs.realpathSync(f) === fs.realpathSync(LAUNCHER) && fs.readFileSync(f, 'utf8').includes('accounts-tool'); } catch { return false; } };
  const inTheWay = () => {
    const v = process.env.DEVTEAM_CSWAP;
    const names = ['cswap', 'claude-swap', ...(v && v !== 'off' && !v.includes('/') ? [v] : [])];
    const found = [...(process.env.PATH ?? '').split(path.delimiter).filter(Boolean), path.join(os.homedir(), '.local', 'bin')].flatMap((d) => names.map((n) => path.join(d, n))).filter((f) => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } });
    return [...new Set([LAUNCHER, ...found, ...(v?.includes('/') ? [v] : [])])].filter((f) => !isLauncher(f));
  };
  const version = (tool) => {
    const r = runCswap(TOOLS[tool], ['--version']);
    if (r.status !== 0) die(`${tool} doesn't run (${TOOLS[tool]}: ${r.error?.code ?? `exit ${r.status}`}); nothing was changed`);
    // ccswap's must be its name and the version, and nothing else: another in the answer may be one on offer
    return tool !== 'ccswap' || (/^ccswap (\d+(?:\.\d+)+\S*)$/.exec(r.stdout.trim())?.[1] ?? die(`${tool} ran, but its answer to --version isn't its name and a version alone; nothing was changed`));
  };
  version('claude-swap');
  if (to === 'ccswap') {
    const bad = inTheWay();
    if (bad.length) die(`not the launcher, so it would go on using claude-swap beside ccswap: ${bad.join(', ')}. Remove it first; nothing was changed`);
    const old = [path.join(os.homedir(), '.claude-swap-backup'), path.join(path.dirname(root), `.${path.basename(root)}.migrating`)].filter((f) => fs.lstatSync(f, { throwIfNoEntry: false }));
    if (old.length) die(`left by an older claude-swap: ${old.join(', ')}. With it there, ccswap can delete the accounts' folder; nothing was changed`);
    // ccswap's other accounts, in folders of their own: how it renews those logins hasn't been checked
    const others = [['Codex', 'codex/sequence.json'], ['Antigravity', 'agy/accounts.json']].filter(([, f]) => { try { return Object.keys(JSON.parse(readText(path.join(root, f)))?.accounts ?? {}).length > 0; } catch { return true; } }).map(([n]) => n);
    if (others.length) die(`ccswap holds ${others.join(' and ')} accounts, and how it renews those logins hasn't been checked. Remove them from ccswap first; nothing was changed`);
    const v = version('ccswap');
    if (!ACCEPTED.includes(v)) die(`ccswap ${v} may not hold logins: it isn't a release that was checked and seen not to lose or send away a login (${ACCEPTED.length ? `these are: ${ACCEPTED.join(', ')}` : 'none is yet'}). Nothing was changed`);
  }

  // The owner's own plain yes to this very question, whose context lists each setting given up. No other yes
  // will do: not one typed for them from chat or a thread, not one with words after it, which may be a
  // condition, not an agreed answer to stay, and none once they have answered the same question otherwise.
  const approves = (ask, givenUp) => {
    const yes = (s) => /^yes$/i.test(String(s ?? '').trim());
    const isYes = (v) => ownerSaysYes(v) && yes(v.answer) && yes(v.recommendation);
    const same = (v) => (v.question ?? '').trim() === ask && (v.context ?? '').trim() === givenUp;
    // a no is the owner's decision, never a reason to ask again; only a yes that doesn't count is
    const why = (v) => `answered "${String(v.answer ?? '').slice(0, 100)}", ${/^yes\b/i.test(String(v.answer ?? '').trim())
      ? "and that yes doesn't count: it must be the owner's own, picked on the question's card or typed at their own terminal, with nothing after it, not even a full stop, to a question that recommends yes. One typed as words on the card, or passed on from chat or a thread, isn't. If it sets a condition, meet that first. Ask it again, with --new-because"
      : "which isn't a plain yes, so the accounts stay with claude-swap"}`;
    const all = questions(), v = all.find((x) => x.id === approved);
    if (!v) stop(`--approved ${approved}: no such question in this project`);
    if (!same(v)) stop(`--approved ${approved}: that question isn't this one:\n--question: ${ask}\n--context:\n${givenUp}`);
    // the one that counts now: the latest answer if it is their yes, or else one still open since, or else that answer
    const last = all.filter((x) => x.status === 'answered' && same(x)).sort((x, y) => String(x.answered_at).localeCompare(String(y.answered_at))).at(-1);
    const waiting = all.filter((x) => x.status === 'open' && same(x) && String(x.asked_at) > String(last?.answered_at ?? '')).at(-1);
    const now = last && isYes(last) ? last : waiting ?? last;
    if (!isYes(v) && now && now.id !== v.id) stop(`--approved ${approved}: the same question was also asked as ${now.id}: ${now.status === 'open' ? "the owner hasn't answered that one yet; wait for their answer" : isYes(now) ? 'that one has their yes, so name it instead' : `it was ${why(now)}`}`);
    if (v.status === 'open') stop(`--approved ${approved}: the owner hasn't answered it yet; wait for their answer`);
    if (v.status !== 'answered') stop(`--approved ${approved}: that question was ${v.status}, not answered`);
    if (!isYes(v)) stop(`--approved ${approved}: it was ${why(v)}`);
    if (!isYes(last)) stop(`--approved ${approved}: the same question was answered later (${last.id}): it was ${why(last)}`);
  };

  // The claim first: with it no dashboard rotates. They look every minute without it, so the word comes next.
  for (const until = Date.now() + 120000; !claimRotation();) {
    if (Date.now() >= until) die('a dashboard has held the account rotation for two minutes; try again later. Nothing was changed');
    nap(1000);
  }
  const before = (() => { try { return { text: fs.readFileSync(word), at: fs.statSync(word) }; } catch (e) { return e.code === 'ENOENT' ? null : die(`${word} can't be read (${e.code}); nothing was changed`); } })();
  if (before && wordNow() === 'moving' && Date.now() - before.at.mtimeMs < 300000 && Date.now() >= before.at.mtimeMs) die('another move is under way, or stopped less than five minutes ago; try again in a few minutes');
  // an old `moving` is a move that was killed: it is finished here, whichever way, and never "already" done
  if (inUse() === to && wordNow() !== 'moving') return out(`This machine's Claude accounts are already held by ${to}.`);
  let written = false;
  const write = (text, at) => {
    const t = `${word}.${process.pid}`;
    try { fs.writeFileSync(t, text); if (at) fs.utimesSync(t, at.atimeMs / 1000, at.mtimeMs / 1000); fs.renameSync(t, word); written = true; dropCswapList(); } catch (e) { try { fs.rmSync(t, { force: true }); } catch {} throw e; }
  };
  // still ours, and still moving, before every call: a claim lasts 54 s, a call at most 45
  const hold = () => { if (!renewRotation()) stop('another dashboard took the account rotation'); write('moving\n'); };
  const call = (tool, args) => { hold(); return runCswap(TOOLS[tool], args); };
  const list = (tool) => {
    const r = call(tool, ['list', '--json', ...(tool === 'ccswap' ? ['--provider', 'claude'] : [])]);
    let rows = null;
    try { rows = JSON.parse(r.stdout).accounts; } catch {}
    if (r.error?.code === 'ETIMEDOUT') stop(`${tool} didn't answer in 45 seconds; try again later`);
    return Array.isArray(rows) && rows.every((a) => a && typeof a === 'object') ? rows : stop(`${tool} didn't list the accounts (${r.error?.code ?? `exit ${r.status}`})`);
  };
  // a call begun before the word was written: the tools and the names on the PATH, by their full paths,
  // so nothing else that happens to be called cswap is waited for
  const OURS = new Set([...Object.values(TOOLS), ...['cswap', 'claude-swap', 'ccswap'].map((n) => path.join(path.dirname(LAUNCHER), n))]);
  const running = () => fs.readdirSync('/proc').filter((p) => /^\d+$/.test(p) && Number(p) !== process.pid).flatMap((p) => {
    try {
      if (fs.statSync(`/proc/${p}`).uid !== process.getuid()) return [];
      const args = fs.readFileSync(`/proc/${p}/cmdline`, 'utf8').split('\0').filter(Boolean);
      const i = args.slice(0, 2).findIndex((a) => OURS.has(a)); // 1 when an interpreter runs it
      // its first word alone, up to any =: the rest could be a token
      return i < 0 ? [] : [`${[path.basename(args[i]), ...args.slice(i + 1, i + 2)].join(' ').split('=')[0].slice(0, 60)} (process ${p})`];
    } catch { return []; }
  });
  const quiet = () => {
    for (const until = Date.now() + 60000; ;) {
      hold();
      if (!running().length) { nap(250); if (!running().length) return; }
      if (Date.now() >= until) stop(`still running after 60 seconds: ${running().join('; ')}`);
      nap(1000);
    }
  };
  const later = (a) => a.usageStatus === 'unavailable' && /^(http-429|timeout)$/.test(a.usageError ?? '');
  // the kinds with no reading to compare; a setup token shows only in the error's name
  const noReading = (a) => ({ relogin_required: 'already needs a new login', api_key: 'is an API key, which has no usage reading' }[a.usageStatus] ?? (a.usageStatus === 'unavailable' && a.usageError === 'setup-token' ? 'is a setup token, which has no usage reading' : null));
  const policies = (seq) => Object.entries(seq?.accounts ?? {}).flatMap(([n, a]) => ['threshold', 'priority'].filter((k) => a?.[k]).map((k) => ({ who: JSON.stringify([a.email ?? '', a.organizationUuid ?? '']), k, v: a[k], say: `account ${n}'s ${k}, ${a[k]}` })));
  // what the copy has and the roster lost, by login: ccswap can give an account another number
  const lostSettings = (seq) => {
    const has = policies(seq);
    return policies(jsonAt(path.join(copy, 'sequence.json'))).filter((p) => !has.some((h) => h.who === p.who && h.k === p.k && h.v === p.v)).flatMap((p) => {
      const n = Object.entries(seq.accounts ?? {}).find(([, x]) => JSON.stringify([x.email ?? '', x.organizationUuid ?? '']) === p.who)?.[0];
      return n ? [`account ${n}'s ${p.k}, ${p.v}`] : []; // none: the account itself is gone
    });
  };

  const said = [];
  let done = false, set = false, had = false, lost = '';
  // a signal ends node at once, cleaning up nothing, unless it has a handler: held, it does nothing here. A
  // Ctrl-C reaches the tool too, whose failed answer then stops the move; a signal to this process alone doesn't.
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'], held = () => {};
  for (const s of signals) process.on(s, held);
  setDieThrows(true);
  try {
    quiet();
    // left aside by a move that was killed: back, unless a tool has stored newer ones since
    if (fs.existsSync(aside)) { if (fs.existsSync(stored)) fs.rmSync(aside); else fs.renameSync(aside, stored); }
    const seq = jsonAt(path.join(root, 'sequence.json')) ?? stop(`${root} holds no accounts`);
    const roster = Object.keys(seq.accounts ?? {});
    if (to === 'ccswap' && !roster.length) stop(`${root} holds no accounts`);
    const old = list('claude-swap');
    const gone = roster.filter((n) => !old.some((a) => String(a.number) === n));
    if (gone.length) stop(`claude-swap doesn't list ${gone.map((n) => `account ${n}`).join(', ')}`);
    if (to === 'claude-swap') {
      // the copy only says what to set again: one that can't be read doesn't stop the way back
      if (before?.text.toString().trim() === 'ccswap' && !fs.existsSync(path.join(copy, 'sequence.json'))) said.push("What to set again can't be listed: the copy from before the move is gone.");
      try { said.push(...lostSettings(seq).map((x) => `Set again: ${x}.`)); } catch (e) { said.push(`What to set again can't be listed: ${e.message}.`); }
    } else {
      // the copy is about to be replaced: after a killed way back it alone may still have what ccswap dropped
      let owed = [];
      if (before?.text.toString().trim() === 'moving') try { owed = lostSettings(seq); } catch (e) { stop(`a move was killed halfway, and ${e.message}. Go back first: machine accounts --use claude-swap`); }
      if (owed.length) stop(`a move was killed halfway, and only its copy still has ${owed.join('; ')}, which this one would replace. List them first: machine accounts --use claude-swap`);
      const twice = (rows) => rows.filter((b, i) => rows.findIndex((x) => x.number === b.number) < i).map((b) => `${name(b)} is listed twice`);
      if (twice(old).length) stop(`with claude-swap, ${twice(old).join('; ')}`);
      const wait = old.filter(later);
      if (wait.length) stop(`claude-swap couldn't read ${wait.map(name).join(', ')} just now (rate limited or timed out); try again later`);
      const none = old.filter(noReading);
      const unread = old.filter((a) => a.usageStatus !== 'ok' && !none.includes(a));
      if (unread.length) stop(`claude-swap couldn't read ${unread.map((a) => `${name(a)}: ${a.usageError ?? a.usageStatus}`).join(', ')}`);
      // as claude-swap reads it: settings.local.json over settings.json, key by key
      const [main, local] = ['settings.json', 'settings.local.json'].map((f) => jsonAt(path.join(root, f), true)?.autoswitch);
      const strategy = (local === undefined ? main : isObj(main) && isObj(local) ? { ...main, ...local } : local)?.strategy;
      const ignored = [...policies(seq).map((p) => p.say), ...(['weekly-first', 'priority-consume-first'].includes(strategy) ? [`the ${strategy} strategy`] : [])];
      // short whatever the settings are: a question may have 300 characters, its context as much as a log line holds
      const ask = "Move this box's Claude accounts to ccswap? It ignores the settings listed below, so it would choose accounts differently.";
      const givenUp = ignored.map((x) => `- ${x}`).join('\n');
      if (ignored.length && approved === null) stop(`ccswap ignores ${ignored.join('; ')}. Ask the owner with exactly this question and context, recommending yes (with --new-because only if it was asked before about other settings; one about these very settings, open or answered, stands). Once they have picked yes on its card, or typed it at their own terminal, add --approved <question>:\n--question: ${ask}\n--context:\n${givenUp}`);
      if (ignored.length) approves(ask, givenUp);
      fs.mkdirSync(copy, { recursive: true, mode: 0o700 });
      fs.chmodSync(copy, 0o700);
      for (const f of COPIED) { fs.rmSync(path.join(copy, f), { force: true }); if (fs.existsSync(path.join(root, f))) { fs.copyFileSync(path.join(root, f), path.join(copy, f)); fs.chmodSync(path.join(copy, f), 0o600); } }
      hold();
      had = fs.existsSync(stored);
      try { if (had) fs.renameSync(stored, aside); } catch (e) { stop(`the stored readings can't be set aside (${e.code})`); }
      set = true;
      // the tools date a reading to the second: from a whole second on, an equal one is a new one
      nap(1000 - (Date.now() % 1000));
      const from = Math.floor(Date.now() / 1000) * 1000;
      const rows = list('ccswap'), now = new Map(rows.map((a) => [a.number, a]));
      const wrong = twice(rows), slow = [];
      for (const a of old) {
        const b = now.get(a.number);
        now.delete(a.number);
        if (!b) { wrong.push(`${name(a)} is missing`); continue; }
        if ((a.email ?? '') !== (b.email ?? '')) wrong.push(`${name(a)} is another login`);
        else if ((a.organizationUuid ?? '') !== (b.organizationUuid ?? '')) wrong.push(`${name(a)} is the same email in another organization`);
        if ((a.alias ?? '') !== (b.alias ?? '')) wrong.push(`${name(a)} has the alias "${b.alias ?? ''}"`);
        if (!!a.active !== !!b.active) wrong.push(`${name(a)} is ${b.active ? '' : 'not '}the active one`);
        if (!!a.disabled !== !!b.disabled) wrong.push(`${name(a)} is ${b.disabled ? 'disabled' : 'enabled'}`);
        if (none.includes(a)) continue;
        if (later(b)) slow.push(name(a));
        else if (b.usageStatus !== 'ok') wrong.push(`${name(a)} can't be read: ${b.usageError ?? b.usageStatus}`);
        else if (!(Date.parse(b.usageFetchedAt) >= from)) wrong.push(`${name(a)} has no new reading, only a stored one`);
      }
      for (const b of now.values()) wrong.push(`${name(b)} is one claude-swap doesn't have`);
      if (wrong.length) stop(`with ccswap, ${wrong.join('; ')}`);
      if (slow.length) stop(`ccswap couldn't read ${slow.join(', ')} just now (rate limited or timed out); try again later`);
      said.push(...none.map((a) => `Not checked: ${name(a)} ${noReading(a)}.`), ...ignored.map((x) => `No longer used: ${x}.`));
    }
    hold();
    write(`${to}\n`);
    done = true;
  } catch (e) {
    said.splice(0, said.length, e.message);
  } finally {
    try {
      if (set && !done) { if (had) fs.renameSync(aside, stored); else fs.rmSync(stored, { force: true }); }
      else if (set) fs.rmSync(aside, { force: true });
    } catch (e) { lost = `the stored readings couldn't be put back (${e.code}); they are in ${aside}`; }
    try { if (written && !done) { if (before) write(before.text, before.at); else fs.rmSync(word, { force: true }); } } catch (e) { lost = [lost, `${word} couldn't be put back (${e.code}): it says moving, and the launcher runs claude-swap once that is five minutes old`].filter(Boolean).join('; '); }
    // the launcher runs another tool now, or the one before again: the shared list was another's
    dropCswapList();
    setDieThrows(false);
    for (const s of signals) process.off(s, held);
  }
  if (!done) die(`the accounts stay with ${inUse()}, ${lost ? `but ${lost}` : 'and nothing was changed'}: ${said.join(' ')}`);
  out([`This machine's Claude accounts are now held by ${to}.`, ...said].join('\n'));
}
