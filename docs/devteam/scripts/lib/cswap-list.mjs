/* imports start */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HUB_PORT } from './dashboard/data.mjs';
import { accountHasRoom } from './accounts.mjs';
import { accountKnownFull } from './accounts.mjs';
import { findCswap } from './accounts.mjs';
import { limitStop } from './accounts.mjs';
import { mainWindows } from './accounts.mjs';
import { ourWindows } from './base.mjs';
import { paneBottom } from './accounts.mjs';
import { paneStoppedAtLimit } from './accounts.mjs';
import { readText } from './base.mjs';
import { resolvePane } from './sessions.mjs';
import { spawnSync } from 'node:child_process';
import { supervisorLimit } from './accounts.mjs';
import { supervisorTarget } from './sessions.mjs';
import { tmuxSession } from './base.mjs';
import { tmuxTarget } from './base.mjs';
import { withLock } from './log.mjs';
import { writeJsonAtomic } from './probes.mjs';
/* imports end */
// cswap, the machine's Claude accounts: running it, and the one list of its accounts every project's
// tick shares (the minute tick asked it once per project before).
// Any cswap run but a list can change the accounts (auto, switch, a move between tools), so it drops
// the machine's shared list (cswapListFile) once it ends, whether it worked or not.
export function runCswap(bin, args) {
  const r = spawnSync(bin, args, { cwd: os.homedir(), encoding: 'utf8', timeout: 45000, killSignal: 'SIGKILL', maxBuffer: 4 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  if (args[0] !== 'list') dropCswapList();
  return r;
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
