/* imports start */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { COMMANDS } from '../state.mjs';
import { ENTRY } from '../state.mjs';
import { HUB_PORT } from '../dashboard/data.mjs';
import { agentRecord } from '../sessions.mjs';
import { argv } from '../state.mjs';
import { boxHealthIo } from './health.mjs';
import { boxHealthIoFull } from './health.mjs';
import { die } from '../base.mjs';
import { execFile } from 'node:child_process';
import { flags } from '../state.mjs';
import { gb } from './operator.mjs';
import { machineMemory } from './operator.mjs';
import { machineRepos } from '../recover.mjs';
import { machineSpeaker } from '../recover.mjs';
import { median } from '../base.mjs';
import { out } from '../base.mjs';
import { ownerWriter } from '../log.mjs';
import { timedOut } from '../box-pins.mjs';
import { withLock } from '../log.mjs';
/* imports end */
/* box-memory start */
// The memory reading's names, here so its check reads nothing outside this region (a test runs it
// alone). The ceiling's bounds are memoryCeilingProblem's; the test holds the two equal.
export const MEMORY_KINDS = ['agent', 'browser', 'install', 'devteam', 'node', 'other'];
export const MEMORY_SOURCES = ['cgroup', 'meminfo', 'os'];
export const MEMORY_READING_KEYS = ['v', 'at', 'working_set', 'max', 'ceiling', 'source', 'partial', 'sessions', 'kinds', 'devteam', 'projects'];
export const MEMORY_PROJECT_KEYS = ['rss', 'sessions', 'devteam'];
export const MEMORY_CEILING_MIN = 0.5, MEMORY_CEILING_MAX = 0.95;
export const MEMORY_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
export const MEMORY_SUBCOMMAND = /^[a-z][a-z0-9-]*$/;
export const isBytes = (v) => Number.isSafeInteger(v) && v >= 0;
export const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
export const memoryIsMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// A field's path: a key that isn't [A-Za-z0-9_-]+ is quoted in brackets (projects["my.app"].rss),
// so a name with a dot can't read as two fields.
export const memoryPath = (base, key) => (/^[A-Za-z0-9_-]+$/.test(key) ? (base ? `${base}.${key}` : key) : `${base}[${JSON.stringify(key)}]`);
// A value as the words show it, never a throw (a writer's own object can hold a BigInt or a cycle).
export const memoryShown = (v) => {
  let s;
  try { s = JSON.stringify(v) ?? String(v); } catch { try { s = String(v); } catch { s = 'an unprintable value'; } }
  return s.length > 60 ? `${s.slice(0, 57)}...` : s;
};
// A real UTC time in the one form: 2026-02-30 or 24:00 doesn't come back as itself, so it is refused.
export const memoryAtOk = (at) => {
  if (typeof at !== 'string' || !MEMORY_AT.test(at)) return false;
  const t = new Date(at);
  return Number.isFinite(t.getTime()) && t.toISOString().slice(0, 19) === at.slice(0, 19);
};
export const memoryIs = (p, v, should) => `${p} is ${v === undefined ? 'missing' : memoryShown(v)}: it should be ${should}`;
// A kinds or devteam entry, { n, rss }: null, or the words for its first bad field.
export const memoryCountsProblem = (p, e) => {
  if (!memoryIsMap(e)) return memoryIs(p, e, '{ n, rss }, a count of processes and their integer bytes');
  if (!isCount(e.n)) return memoryIs(`${p}.n`, e.n, 'a count of processes, an integer, 0 or more');
  if (!isBytes(e.rss)) return memoryIs(`${p}.rss`, e.rss, 'integer bytes, 0 or more');
  const other = Object.keys(e).find((k) => k !== 'n' && k !== 'rss');
  return other === undefined ? null : `${memoryPath(p, other)} is not a field of ${p}: it holds only n and rss`;
};
// machine-memory@1, the memory reading: one JSON object a line in
// ~/.devteam/machine-<hub port>/memory.jsonl, written once a minute by the machine's hub.
//   `v`            required, `v: 1` (the line's "v":1): the contract's version; any other value is refused
//   `at`           required, ISO 8601 UTC, YYYY-MM-DDTHH:MM:SS(.sss)Z: when the reading was taken
//   `working_set`  required, integer bytes, 0 or more: in use as machineMemory() counts it for the
//                  gate (cgroup working set, /proc/meminfo, or os.totalmem() - os.freemem())
//   `max`          integer bytes, more than 0: the cap the gate reads
//   `ceiling`      a number from 0.5 to 0.95: the lowest machine_memory_ceiling among the known
//                  instances (default 0.8)
//   `source`       "cgroup", "meminfo" or "os": where `working_set` and `max` came from
//   `partial`      true: the tick ran past its 2-second budget and wrote what it had
//   `sessions`     an integer, 0 or more: agent processes (claude, codex, opencode) whose cwd is
//                  inside <root>/.worktrees/<name> of a known root; a supervisor in its root is not one
//   `kinds`        { <kind>: { `n`, `rss` } }: every process by its executable's kind; `n` an integer,
//                  0 or more, `rss` integer bytes, 0 or more
//   `devteam`      { <subcommand>: { `n`, `rss` } }: the `devteam` kind split by subcommand, machine-wide
//   `projects`     { <instance name>: { `rss`, `sessions`?, `devteam`? } }: by the known root holding
//                  the process's cwd; its `devteam` is { <subcommand>: integer bytes }
// Only `v`, `at` and `working_set` are required. The six kinds: `agent` (claude, codex, opencode),
// `browser` (chrome, chromium, headless_shell), `install` (npm, pnpm, yarn, bundle, pip, uv, or node
// running one of their scripts, with an install subcommand), `devteam` (node whose script ends in
// devteam.mjs), `node` (any other node), `other` (everything else). Exactly: an installer is an
// argv[0] basename whose first word is `npm`, `pnpm`, `yarn`, `bundle`, `pip` or `uv`, or node whose
// script's basename is `npm-cli.js`, `pnpm.cjs`, `pnpm.js` or `yarn.js`; it is `install` only with an
// install subcommand, the next word (`install`, `i`, `ci`, `add` or `sync`). An installer with another
// subcommand (`npm test`) is `other`, and node running an installer script with another subcommand
// is `node`. The kind comes from cmdline's
// argv[0] basename (its first word), never comm (node 24 names its main thread MainThread; npm
// retitles itself "npm ci"). A subcommand is the word after the script, kept only if it is a CLI
// command name. Nothing else of a command line, no environment and no file content is ever kept.
// Sizes are integer bytes (RSS is statm's resident pages times the page size). A field the machine
// can't read is left out, never zero: on a machine with no /proc (macOS) a line has `working_set`,
// `max`, "source":"os" and no `sessions`, `kinds` or `projects`. A new field, or a change to one, is
// machine-memory@2.
// A line the check refuses (one torn by a hub killed mid-append, a "v":2 line from a newer
// recorder, anything else memoryReadingProblem has words for) is skipped by every reader, never
// fatal: the hub's /memory.json serves only passing lines, `machine memory` and `metrics` read past
// it and say how many lines they skipped, and the Overview draws the readings it was given. A writer
// starts each line on a fresh line (a torn tail is ended with a newline before the next append), so
// one torn line spoils only itself.
// /memory.json, served by the hub with /instances.json's same-origin check (and on a box through
// the gateway): `{"v":1,"readings":[<reading>, …]}`, oldest first.
//   `?since=<n>h|<n>d`  the window, default 24 hours, at most 8 days; thinned to one reading per
//                       5 minutes for readings older than 6 hours, and one per 30 minutes older than 3 days
//   `?after=<at>`       only readings newer than at, unthinned, for an at up to 6 hours back; an
//                       older one is answered 400 (the Overview then asks since=24h again)
//   `?thin=0`           no thinning, for a loopback request whose window is 24 hours or less
// memoryReadingProblem(line) takes a line's text or a parsed value: null when it is a valid
// machine-memory@1 reading, else one sentence starting with the first bad field's path and a space
// (reading, when the line isn't a JSON object). Shape only: it doesn't add up kinds, compare
// working_set with max, or look a subcommand up in COMMANDS.
export function memoryReadingProblem(line) {
  let r = line;
  if (typeof line === 'string') {
    try { r = JSON.parse(line); } catch { return 'reading is not JSON (a torn line, or no reading at all): it should be one JSON object, a machine-memory@1 reading'; }
  }
  if (!memoryIsMap(r)) return memoryIs('reading', r, 'one JSON object, a machine-memory@1 reading');
  if (r.v !== 1) return memoryIs('v', r.v, "1, this contract's version; a line of any other version is skipped");
  if (!memoryAtOk(r.at)) return memoryIs('at', r.at, 'the time of the reading in UTC, YYYY-MM-DDTHH:MM:SSZ, with or without milliseconds');
  if (!isBytes(r.working_set)) return memoryIs('working_set', r.working_set, 'integer bytes, 0 or more');
  const other = Object.keys(r).find((k) => !MEMORY_READING_KEYS.includes(k));
  if (other !== undefined) return `${memoryPath('', other)} is not a field of machine-memory@1: a reading holds only ${MEMORY_READING_KEYS.join(', ')} (a new field is machine-memory@2)`;
  if (r.max !== undefined && !(isBytes(r.max) && r.max > 0)) return memoryIs('max', r.max, 'integer bytes, more than 0, or left out');
  if (r.ceiling !== undefined && !(typeof r.ceiling === 'number' && r.ceiling >= MEMORY_CEILING_MIN && r.ceiling <= MEMORY_CEILING_MAX)) return memoryIs('ceiling', r.ceiling, `a number from ${MEMORY_CEILING_MIN} to ${MEMORY_CEILING_MAX}, or left out`);
  if (r.source !== undefined && !MEMORY_SOURCES.includes(r.source)) return memoryIs('source', r.source, `one of ${MEMORY_SOURCES.join(', ')}, or left out`);
  if (r.partial !== undefined && r.partial !== true) return memoryIs('partial', r.partial, 'true, or left out');
  if (r.sessions !== undefined && !isCount(r.sessions)) return memoryIs('sessions', r.sessions, 'a count of agent sessions, an integer, 0 or more, or left out');
  if (r.kinds !== undefined) {
    if (!memoryIsMap(r.kinds)) return memoryIs('kinds', r.kinds, '{ <kind>: { n, rss } }, or left out');
    for (const [k, e] of Object.entries(r.kinds)) {
      if (!MEMORY_KINDS.includes(k)) return `${memoryPath('kinds', k)} is not a kind: it should be one of ${MEMORY_KINDS.join(', ')}`;
      const p = memoryCountsProblem(memoryPath('kinds', k), e); if (p) return p;
    }
  }
  if (r.devteam !== undefined) {
    if (!memoryIsMap(r.devteam)) return memoryIs('devteam', r.devteam, '{ <subcommand>: { n, rss } }, or left out');
    for (const [k, e] of Object.entries(r.devteam)) {
      if (!MEMORY_SUBCOMMAND.test(k)) return `${memoryPath('devteam', k)} is not a command name: it should be a devteam subcommand, lowercase letters, digits and dashes`;
      const p = memoryCountsProblem(memoryPath('devteam', k), e); if (p) return p;
    }
  }
  if (r.projects !== undefined) {
    if (!memoryIsMap(r.projects)) return memoryIs('projects', r.projects, '{ <instance name>: { rss, sessions?, devteam? } }, or left out');
    for (const [name, e] of Object.entries(r.projects)) {
      const p = memoryPath('projects', name);
      if (name === '') return `${p} is an empty name: a project is keyed by its instance's name`;
      if (!memoryIsMap(e)) return memoryIs(p, e, '{ rss, sessions?, devteam? }');
      if (!isBytes(e.rss)) return memoryIs(`${p}.rss`, e.rss, 'integer bytes, 0 or more');
      if (e.sessions !== undefined && !isCount(e.sessions)) return memoryIs(`${p}.sessions`, e.sessions, 'a count of agent sessions, an integer, 0 or more, or left out');
      if (e.devteam !== undefined) {
        if (!memoryIsMap(e.devteam)) return memoryIs(`${p}.devteam`, e.devteam, '{ <subcommand>: integer bytes }, or left out');
        for (const [k, b] of Object.entries(e.devteam)) {
          if (!MEMORY_SUBCOMMAND.test(k)) return `${memoryPath(`${p}.devteam`, k)} is not a command name: it should be a devteam subcommand, lowercase letters, digits and dashes`;
          if (!isBytes(b)) return memoryIs(memoryPath(`${p}.devteam`, k), b, 'integer bytes, 0 or more');
        }
      }
      const extra = Object.keys(e).find((k) => !MEMORY_PROJECT_KEYS.includes(k));
      if (extra !== undefined) return `${memoryPath(p, extra)} is not a field of ${p}: it holds only ${MEMORY_PROJECT_KEYS.join(', ')}`;
    }
  }
  return null;
}
// The recorder's pure parts (kit-591): they name nothing outside this region, so a test runs them alone.
export const MEMORY_AGENTS = ['claude', 'codex', 'opencode'];
export const MEMORY_BROWSERS = ['chrome', 'chromium', 'headless_shell'];
export const MEMORY_INSTALLERS = ['npm', 'pnpm', 'yarn', 'bundle', 'pip', 'uv'];
export const MEMORY_INSTALLER_SCRIPTS = ['npm-cli.js', 'pnpm.cjs', 'pnpm.js', 'yarn.js'];
export const MEMORY_INSTALLS = ['install', 'i', 'ci', 'add', 'sync'];
export const MEMORY_CMDLINE_MAX = 65536;
export const MEMORY_HOUR = 3600000, MEMORY_DAY = 86400000;
export const memoryBase = (p) => p.slice(p.lastIndexOf('/') + 1);
// A command line's word naming the kit's own program: devteam.mjs wherever it is (the single file, or
// the package's launcher), or the package's cli.mjs where the kit keeps it: in a docs/devteam/scripts
// folder (a checkout's, or an install's under .kit), or in the box image, its link /opt/devteam/cli.mjs
// or its own copy /opt/devteam/kit/scripts/cli.mjs. Another program's cli.mjs is not the kit's
export const memoryKitScript = (w) => memoryBase(w) === 'devteam.mjs' || /(?:^|\/)docs\/devteam\/scripts\/cli\.mjs$|^\/opt\/devteam\/(?:kit\/scripts\/)?cli\.mjs$/.test(w);
// A cmdline's words: NUL-separated; a retitled process ("npm ci", "chromium --type=renderer") puts
// its words in argv[0], so argv[0] alone is split on spaces and a later entry (a script path holding
// a space) stays whole. Only the first 64 KB: the kind needs the first few words.
export function memoryWords(cmdline) {
  const argv = String(cmdline).slice(0, MEMORY_CMDLINE_MAX).split('\0');
  if (argv[0].includes(' ')) argv.splice(0, 1, ...argv[0].split(' '));
  return argv.filter((w) => w !== '');
}
// { kind, subcommand? } by the contract's rules: the executable's basename, never comm; node's script
// is its first word not an option; a subcommand only when it is a command name (commands, a Set).
export function memoryClassify(words, commands) {
  if (!words.length) return { kind: 'other' };
  const exe = memoryBase(words[0]);
  if (MEMORY_AGENTS.includes(exe)) return { kind: 'agent' };
  if (MEMORY_BROWSERS.includes(exe)) return { kind: 'browser' };
  if (MEMORY_INSTALLERS.includes(exe)) return { kind: MEMORY_INSTALLS.includes(words[1]) ? 'install' : 'other' };
  if (exe !== 'node') return { kind: 'other' };
  const i = words.findIndex((w, j) => j > 0 && !w.startsWith('-'));
  if (i < 0) return { kind: 'node' };
  const script = memoryBase(words[i]), next = words[i + 1];
  if (memoryKitScript(words[i])) return next !== undefined && commands.has(next) ? { kind: 'devteam', subcommand: next } : { kind: 'devteam' };
  if (MEMORY_INSTALLER_SCRIPTS.includes(script) && MEMORY_INSTALLS.includes(next)) return { kind: 'install' };
  return { kind: 'node' };
}
// The known roots, the registry's and the hub's scan's, absolute only and once each, named by the
// hello, else settings.md's project, else the folder; the reading's ceiling is the lowest valid one
// among them (a root with none counts 0.8, as its gate does). settingsOf(root) is the root's settings
// block or null.
export function memoryNameRoots(registry, scanned, settingsOf) {
  // one spelling a root: /c/a/ is /c/a; / itself becomes '' and is dropped as not absolute
  const norm = (r) => (typeof r === 'string' ? r.replace(/\/+$/, '') : null);
  const hello = new Map();
  for (const s of scanned) if (s && typeof s.name === 'string' && s.name && norm(s.root) !== null && !hello.has(norm(s.root))) hello.set(norm(s.root), s.name);
  const all = [...new Set([...registry, ...scanned.map((s) => s && s.root)].map(norm))].filter((r) => typeof r === 'string' && r.startsWith('/'));
  const roots = [];
  let ceiling = Infinity;
  for (const root of all) {
    const s = settingsOf(root) ?? {};
    const c = s.machine_memory_ceiling;
    ceiling = Math.min(ceiling, typeof c === 'number' && c >= MEMORY_CEILING_MIN && c <= MEMORY_CEILING_MAX ? c : 0.8);
    const name = hello.get(root) ?? (typeof s.project === 'string' && s.project ? s.project : memoryBase(root));
    if (name) roots.push({ root, name });
  }
  return { roots, ceiling: ceiling === Infinity ? 0.8 : ceiling };
}
// statm counts pages and node has no page-size call: the nearest of the three sizes to rss over the
// resident pages of the same process.
export function memoryPageSize(residentPages, rssBytes) {
  if (!(residentPages > 0 && rssBytes > 0)) return 4096;
  const per = rssBytes / residentPages;
  return [4096, 16384, 65536].reduce((m, s) => (Math.abs(s - per) < Math.abs(m - per) ? s : m));
}
// The longest root holding cwd: { name, worktree }, worktree when cwd is in <root>/.worktrees/<name>.
export function memoryRootOf(cwd, roots) {
  if (typeof cwd !== 'string') return null;
  let best = null;
  for (const r of roots) {
    if (cwd !== r.root && !cwd.startsWith(`${r.root}/`)) continue;
    if (!best || r.root.length > best.root.length) best = r;
  }
  if (!best) return null;
  return { name: best.name, worktree: /^\.worktrees\/[^/]/.test(cwd.slice(best.root.length + 1)) };
}
// An own key on a plain object, whatever its name: a root named __proto__ or constructor is a
// project like any other (plain assignment would reach Object.prototype instead).
export const memoryOwn = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });
// Map entries into a plain object in the Map's order (or in `order`, those present).
export const memoryObject = (m, order = [...m.keys()]) => order.filter((k) => m.has(k)).reduce((o, k) => memoryOwn(o, k, m.get(k)), {});
// procs ({ words, cwd, rss }[], or null with no /proc) into a machine-memory@1 reading, its keys in
// the contract's order; a field the machine couldn't read is left out, never zero.
export function memoryFold(procs, { at, memory, ceiling, roots, commands, partial }) {
  const r = { v: 1, at, working_set: memory.inUse };
  if (memory.max != null) r.max = memory.max;
  if (ceiling != null) r.ceiling = ceiling;
  if (memory.source != null) r.source = memory.source;
  if (partial) r.partial = true;
  if (procs === null) return r;
  let sessions = 0;
  // Maps, not objects: the keys are names (projects, subcommands) and a name may be __proto__
  const kinds = new Map(), devteam = new Map(), projects = new Map();
  const add = (m, k, make) => { if (!m.has(k)) m.set(k, make()); return m.get(k); };
  for (const p of procs) {
    const { kind, subcommand } = memoryClassify(p.words, commands);
    const k = add(kinds, kind, () => ({ n: 0, rss: 0 })); k.n++; k.rss += p.rss;
    if (subcommand) { const d = add(devteam, subcommand, () => ({ n: 0, rss: 0 })); d.n++; d.rss += p.rss; }
    const home = memoryRootOf(p.cwd, roots);
    if (!home) continue;
    const session = kind === 'agent' && home.worktree;
    if (session) sessions++;
    const e = add(projects, home.name, () => ({ rss: 0, sessions: 0, devteam: new Map() }));
    e.rss += p.rss;
    if (session) e.sessions++;
    if (subcommand) e.devteam.set(subcommand, (e.devteam.get(subcommand) ?? 0) + p.rss);
  }
  r.sessions = sessions;
  r.kinds = memoryObject(kinds, MEMORY_KINDS);
  r.devteam = memoryObject(devteam);
  r.projects = {};
  for (const [name, e] of projects) {
    const out = memoryOwn(r.projects, name, { rss: e.rss })[name];
    if (e.sessions) out.sessions = e.sessions;
    if (e.devteam.size) out.devteam = memoryObject(e.devteam);
  }
  return r;
}
// /memory.json's query (params: name to value, an array when repeated) as { from, after?, thin }, or
// { error } in words, the guards in the spec's order. now is ms; loopback is the request's socket.
export function memoryQuery(params, { now, loopback }) {
  const known = ['since', 'after', 'thin'];
  const unknown = Object.keys(params).find((k) => !known.includes(k));
  if (unknown !== undefined) return { error: `${unknown} is not a parameter of /memory.json: it takes ${known.join(', ')}` };
  const repeated = Object.keys(params).find((k) => Array.isArray(params[k]));
  if (repeated !== undefined) return { error: `${repeated} is given more than once: give it once` };
  const { since, after, thin } = params;
  let q;
  if (after !== undefined) {
    if (!memoryAtOk(after)) return { error: `after is ${memoryShown(after)}: it should be a reading's at, YYYY-MM-DDTHH:MM:SSZ in UTC` };
    const t = Date.parse(after);
    if (t > now + 60000) return { error: `after is ${after}, in the future: it should be a time up to 6 hours back` };
    if (t < now - 6 * MEMORY_HOUR) return { error: `after is ${after}, more than 6 hours back: ask since=24h instead` };
    q = { from: t, after: t, window: now - t };
  } else {
    const s = since ?? '24h';
    const m = /^(\d{1,3})([hd])$/.exec(s);
    if (!m) return { error: `since is ${memoryShown(s)}: it should be hours or days, 1 to 3 digits then h or d (24h, 8d)` };
    const window = Number(m[1]) * (m[2] === 'h' ? MEMORY_HOUR : MEMORY_DAY);
    if (window === 0) return { error: `since is ${s}: it should be more than 0` };
    if (window > 8 * MEMORY_DAY) return { error: `since is ${s}: the window is at most 8 days` };
    q = { from: now - window, window };
  }
  if (thin !== undefined && thin !== '0') return { error: `thin is ${memoryShown(thin)}: it should be 0, or left out` };
  if (thin === '0' && !loopback) return { error: 'thin=0 is only for a loopback request' };
  if (thin === '0' && q.window > MEMORY_DAY) return { error: 'thin=0 is only for a window of 24 hours or less' };
  const out = { from: q.from };
  if (q.after !== undefined) out.after = q.after;
  out.thin = q.after === undefined && thin !== '0';
  return out;
}
// Readings 6 hours old or less stay; older ones keep one per 5-minute bucket of their epoch time (30
// past 3 days), the bucket's highest working_set and the earliest of equals, so a peak survives.
export function memoryThin(readings, now) {
  const kept = [], best = new Map();
  for (const r of readings) {
    const t = Date.parse(r.at);
    if (!Number.isFinite(t)) continue;
    const age = now - t;
    if (age <= 6 * MEMORY_HOUR) { kept.push([t, r]); continue; }
    const size = age > 3 * MEMORY_DAY ? 30 * 60000 : 5 * 60000;
    const key = `${size}:${Math.floor(t / size)}`;
    const b = best.get(key);
    if (!b || r.working_set > b[1].working_set || (r.working_set === b[1].working_set && t < b[0])) best.set(key, [t, r]);
  }
  return [...best.values(), ...kept].sort((a, b) => a[0] - b[0]).map(([, r]) => r);
}
// The recorder's I/O parts (kit-591): they name fs, path, os, process and the kit's helpers only
// inside their bodies, run when the hub calls them, so the region still evaluates with nothing in
// scope. memoryWalk names only fs.promises, fs.constants, path, Buffer, setImmediate and setTimeout.
export const MEMORY_BATCH = 50, MEMORY_BUDGET_MS = 2000, MEMORY_CHUNK = 262144;
export const memoryFile = () => path.join(os.homedir(), '.devteam', `machine-${HUB_PORT}`, 'memory.jsonl');
// A root's settings.md json devteam block, read as a file in its working tree: null when missing,
// unreadable or not a JSON object.
export async function memorySettings(root) {
  try {
    const text = await fs.promises.readFile(path.join(root, 'docs', 'devteam', 'project', 'settings.md'), 'utf8');
    const b = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text)?.[1];
    const o = b == null ? null : JSON.parse(b);
    return memoryIsMap(o) ? o : null;
  } catch { return null; }
}
// The known roots (the machine's registry and the hub's scan) named, and the reading's ceiling.
export async function memoryRoots(scanned) {
  let registry = [];
  try { registry = machineRepos(); } catch { registry = []; }
  const list = (Array.isArray(scanned) ? scanned : []).filter((s) => memoryIsMap(s) && typeof s.root === 'string').map((s) => ({ root: s.root, name: typeof s.name === 'string' ? s.name : '' }));
  // read as memoryNameRoots will ask: one spelling a root, absolute only
  const all = [...new Set([...registry, ...list.map((s) => s.root)].filter((r) => typeof r === 'string').map((r) => r.replace(/\/+$/, '')))].filter((r) => r.startsWith('/'));
  const settings = new Map(await Promise.all(all.map(async (r) => [r, await memorySettings(r)])));
  return memoryNameRoots(registry, list, (r) => settings.get(r) ?? null);
}
// One /proc/<pid>: { words, cwd, pages }, or null when it is gone (cmdline or statm missing or
// unreadable, or statm's resident field isn't an integer). The cmdline is read once, to 64 KB at most.
export async function memoryProc(dir) {
  const cmdline = async () => {
    const fh = await fs.promises.open(path.join(dir, 'cmdline'), fs.constants.O_RDONLY);
    try {
      const buf = Buffer.alloc(MEMORY_CMDLINE_MAX);
      const { bytesRead } = await fh.read(buf, 0, MEMORY_CMDLINE_MAX, 0);
      return buf.toString('utf8', 0, bytesRead);
    } finally { await fh.close().catch(() => {}); }
  };
  const resident = async () => {
    const f = (await fs.promises.readFile(path.join(dir, 'statm'), 'utf8')).trim().split(/\s+/)[1];
    if (!/^\d+$/.test(f ?? '')) throw new Error('statm');
    return Number(f);
  };
  const cwd = () => fs.promises.readlink(path.join(dir, 'cwd')).catch(() => null);
  try {
    const [c, pages, wd] = await Promise.all([cmdline(), resident(), cwd()]);
    return { words: memoryWords(c), cwd: wd, pages };
  } catch { return null; }
}
// The walk: { procs: [{ words, cwd, pages }] | null, partial }. Numeric names only, in batches of 50
// with a turn of the event loop between them; before each batch after the first, the seam's delay,
// then the budget (from start, the tick's own start): past it the walk stops, partial. Each batch
// also races what is left of the budget, so a read that never settles (a process stuck in the
// kernel, a hung mount) ends the walk there, partial, with what the batch has read. A procDir that
// can't be listed gives procs null.
export async function memoryWalk(procDir, { budgetMs, slowMs, start }) {
  let names;
  try { names = await fs.promises.readdir(procDir); } catch { return { procs: null, partial: false }; }
  const pids = names.filter((n) => /^\d+$/.test(n));
  const procs = [];
  for (let i = 0; i < pids.length; i += MEMORY_BATCH) {
    if (i > 0) {
      await new Promise((r) => setImmediate(r));
      if (slowMs > 0) await new Promise((r) => setTimeout(r, slowMs));
      if (Date.now() - start >= budgetMs) return { procs, partial: true };
    }
    const got = [];
    const all = Promise.all(pids.slice(i, i + MEMORY_BATCH).map(async (pid) => { const p = await memoryProc(path.join(procDir, pid)); if (p) got.push(p); }));
    // the race's timer is unref'd, so it never holds the process open (clearTimeout isn't one of the
    // walk's names: C3e2 runs it with only setTimeout)
    const late = new Promise((r) => { setTimeout(() => r(true), Math.max(0, budgetMs - (Date.now() - start))).unref?.(); });
    const timedOut = await Promise.race([all.then(() => false), late]);
    // a read still out is left to settle on its own: only what is read by now counts
    procs.push(...got.splice(0));
    if (timedOut) return { procs, partial: true };
  }
  return { procs, partial: false };
}
// A line at the end of the file, on a line of its own: a torn tail (no newline last) is ended first.
export async function memoryAppend(file, line) {
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  let torn = false;
  let fh = null;
  try {
    fh = await fs.promises.open(file, 'r');
    const { size } = await fh.stat();
    if (size > 0) { const b = Buffer.alloc(1); await fh.read(b, 0, 1, size - 1); torn = b[0] !== 10; }
  } catch (e) { if (e.code !== 'ENOENT') throw e; } finally { await fh?.close().catch(() => {}); }
  await fs.promises.appendFile(file, `${torn ? '\n' : ''}${line}\n`);
}
// One tick: the reading taken now, checked, appended. The line written, or null when the check
// refused it (said through say).
export async function recordMemory({ scan, slowMs = Number(process.env.DEVTEAM_MEMORY_SLOW_MS) || 0, say = () => {} }) {
  const start = Date.now();
  const at = new Date(start).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const memory = machineMemory() ?? { inUse: os.totalmem() - os.freemem(), max: os.totalmem(), source: 'os' };
  let scanned = [];
  try { scanned = await scan(); } catch { scanned = []; }
  const { roots, ceiling } = await memoryRoots(scanned);
  const proc = process.env.DEVTEAM_PROC ?? '/proc';
  const walk = await memoryWalk(proc, { budgetMs: MEMORY_BUDGET_MS, slowMs, start });
  let procs = null;
  if (walk.procs) {
    let own = null;
    try { own = Number((await fs.promises.readFile(path.join(proc, 'self', 'statm'), 'utf8')).trim().split(/\s+/)[1]); } catch { own = null; }
    const size = memoryPageSize(own, process.memoryUsage.rss());
    procs = walk.procs.map((p) => ({ words: p.words, cwd: p.cwd, rss: p.pages * size }));
  }
  // only names the check takes as a subcommand: a command that isn't one is never kept
  const commands = new Set(Object.keys(COMMANDS).filter((k) => MEMORY_SUBCOMMAND.test(k)));
  const line = JSON.stringify(memoryFold(procs, { at, memory, ceiling, roots, commands, partial: walk.partial }));
  const problem = memoryReadingProblem(line);
  if (problem) { say(`a reading the check refuses, not written: ${problem}`); return null; }
  await memoryAppend(memoryFile(), line);
  return line;
}
// The file keeps 8 days: lines that are a JSON object with a valid at that recent, whatever their v;
// torn and undatable lines go. Written to a temp file, then renamed over it.
export async function memoryTrim(file, now) {
  let text;
  try { text = await fs.promises.readFile(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  const keep = text.split('\n').filter((l) => {
    let r;
    try { r = JSON.parse(l); } catch { return false; }
    return memoryIsMap(r) && memoryAtOk(r.at) && Date.parse(r.at) >= now - 8 * MEMORY_DAY;
  });
  const out = keep.map((l) => `${l}\n`).join('');
  if (out === text) return;
  const tmp = `${file}.tmp`;
  // a write or rename that fails part-way leaves the file as it was, and no temp file beside it
  try {
    await fs.promises.writeFile(tmp, out);
    await fs.promises.rename(tmp, file);
  } catch (e) {
    await fs.promises.unlink(tmp).catch(() => {});
    throw e;
  }
}
// The readings at or after from (ms), oldest first, the ones the check passes: the file read from
// its end in 256 KB chunks, until a chunk whose first complete dated line is before from. With a
// tally ({ skipped }), it counts the lines it passes over in the window (machine-memory@1: a reader
// says how many it skipped): a dated line there the check refuses, and a torn line (not JSON, or no
// valid at) whose next older dated line is in the window, or that has none before it in the file.
export async function memoryWindow(file, from, tally = null) {
  let fh;
  try { fh = await fs.promises.open(file, 'r'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  let skipped = 0;
  try {
    let pos = (await fh.stat()).size;
    let carry = Buffer.alloc(0);
    // torn lines read since the last dated one (newer than any dated line still to come)
    let torn = 0;
    let first = null;
    const chunks = [];
    while (pos > 0) {
      const n = Math.min(MEMORY_CHUNK, pos);
      pos -= n;
      const b = Buffer.alloc(n);
      let got = 0;
      while (got < n) { const { bytesRead } = await fh.read(b, got, n - got, pos + got); if (!bytesRead) break; got += bytesRead; }
      const buf = Buffer.concat([b.subarray(0, got), carry]);
      const parts = [];
      for (let s = 0, e; s <= buf.length; s = e + 1) { e = buf.indexOf(10, s); if (e < 0) e = buf.length; parts.push(buf.subarray(s, e)); }
      // the first part may be the end of a line the next chunk back begins
      carry = pos > 0 ? Buffer.from(parts.shift()) : Buffer.alloc(0);
      const kept = [];
      first = null;
      // newest first, so each torn line meets the dated line before it
      for (let i = parts.length - 1; i >= 0; i--) {
        const part = parts[i];
        if (!part.length) continue;
        let r;
        try { r = JSON.parse(part.toString('utf8')); } catch { r = null; }
        if (!memoryIsMap(r) || !memoryAtOk(r.at)) { torn += 1; continue; }
        const t = Date.parse(r.at);
        first = t;
        if (t < from) { torn = 0; continue; }
        skipped += torn;
        torn = 0;
        if (memoryReadingProblem(r) === null) kept.push(r);
        else skipped += 1;
      }
      chunks.push(kept.reverse());
      if (first !== null && first < from) break;
    }
    // the file's first lines, torn, with nothing older: in the window, as the whole file is
    if (pos === 0 && !(first !== null && first < from)) skipped += torn;
    if (tally) tally.skipped += skipped;
    return chunks.reverse().flat();
  } finally { await fh.close().catch(() => {}); }
}
// machine memory, machine status's most: and metrics' memory (kit-592): the pure parts name nothing
// outside this region; memoryTail names fs and Buffer only in its body.
// A reading older than this isn't "now" (the hub may be down): machine status and metrics leave it.
export const MEMORY_FRESH_MS = 15 * 60000;
export const MEMORY_GIB = 1073741824;
// GB as the kit writes it: 2^30 bytes, one decimal (two for a per-session figure).
export const memoryGB = (b, d = 1) => (b / MEMORY_GIB).toFixed(d);
export const memoryWhen = (at) => `${at.slice(0, 10)} ${at.slice(11, 16)} UTC`;
export const memoryWhenMs = (ms) => memoryWhen(new Date(ms).toISOString());
export const MEMORY_KIND_WORDS = { agent: 'agents', browser: 'browsers', install: 'installs', devteam: 'devteam', node: 'node', other: 'other' };
export const memoryPlural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const memoryPerSession = (r) => (typeof r.sessions === 'number' && r.sessions > 0 ? Number((r.working_set / r.sessions / MEMORY_GIB).toFixed(2)) : undefined);
// --since as /memory.json takes it: { since, ms }, or { error } naming --since.
export function memorySince(s) {
  const m = typeof s === 'string' ? /^(\d{1,3})([hd])$/.exec(s) : null;
  const words = `--since takes hours or days, 1 to 3 digits then h or d, more than 0 and at most 8 days (24h, 8d)`;
  if (!m) return { error: `${words}; not ${typeof s === 'string' ? JSON.stringify(s) : 'a bare --since'}` };
  const ms = Number(m[1]) * (m[2] === 'h' ? MEMORY_HOUR : MEMORY_DAY);
  if (ms === 0 || ms > 8 * MEMORY_DAY) return { error: `${words}; not ${s}` };
  return { since: s, ms };
}
// The goal's measure (machine memory --per-ticket): over the minutes with 5 or more sessions, the
// top tenth by working set (highest first, the earlier of equals first; ceil, so 60 minutes give 6),
// the median of working set per session (an even count: the mean of the middle two), in GB.
// { gb, minutes, top }, or { error }: no reading with sessions (per-process memory isn't read, as
// on macOS) before fewer than 60 minutes.
export function memoryPerTicket(readings) {
  if (!readings.some((r) => typeof r.sessions === 'number')) return { error: "per-process memory isn't read on this machine" };
  const q = readings.filter((r) => typeof r.sessions === 'number' && r.sessions >= 5);
  if (q.length < 60) return { error: `not enough readings (${q.length} minutes with 5 or more sessions)` };
  const order = q.map((r, i) => [r, i]).sort((a, b) => b[0].working_set - a[0].working_set || a[1] - b[1]);
  const top = order.slice(0, Math.ceil(q.length / 10)).map(([r]) => r.working_set / r.sessions).sort((a, b) => a - b);
  const mid = top.length / 2;
  const median = top.length % 2 ? top[Math.floor(mid)] : (top[mid - 1] + top[mid]) / 2;
  return { gb: Number((median / MEMORY_GIB).toFixed(2)), minutes: q.length, top: top.length };
}
// The window's readings (oldest first, at least one) as machine memory shows them: now (the newest),
// the peak (the highest working set, the earlier of equals) with its kinds and projects largest
// first, and whether any reading has sessions (per-process memory read on this machine).
export function memorySummary(readings) {
  const last = readings[readings.length - 1];
  const now = { at: last.at, working_set: last.working_set };
  if (last.max !== undefined) now.max = last.max;
  if (last.ceiling !== undefined) now.ceiling = last.ceiling;
  if (last.sessions !== undefined) now.sessions = last.sessions;
  if (memoryPerSession(last) !== undefined) now.per_session = memoryPerSession(last);
  let p = readings[0];
  for (const r of readings) if (r.working_set > p.working_set) p = r;
  const peak = { at: p.at, working_set: p.working_set };
  if (p.max !== undefined) peak.max = p.max;
  if (p.sessions !== undefined) peak.sessions = p.sessions;
  if (memoryPerSession(p) !== undefined) peak.per_session = memoryPerSession(p);
  const kinds = memoryIsMap(p.kinds) ? p.kinds : {};
  peak.kinds = MEMORY_KINDS.filter((k) => memoryIsMap(kinds[k])).map((k) => ({ kind: k, n: kinds[k].n, rss: kinds[k].rss }))
    .map((k, i) => [k, i]).sort((a, b) => b[0].rss - a[0].rss || a[1] - b[1]).map(([k]) => k);
  const projects = memoryIsMap(p.projects) ? p.projects : {};
  peak.projects = Object.keys(projects).sort().map((name) => ({ name, rss: projects[name].rss, sessions: projects[name].sessions ?? 0 }))
    .map((x, i) => [x, i]).sort((a, b) => b[0].rss - a[0].rss || a[1] - b[1]).map(([x]) => x);
  return { now, peak, per_process: readings.some((r) => typeof r.sessions === 'number') };
}
// A summary as machine memory's lines: meta is { readings, from (ms), source (words), skipped,
// thinned (the hub thinned what it gave) }.
export function memoryLines(s, { readings, from, source, skipped, thinned = false }) {
  const pct = (r) => (r.max ? ` (${Math.round((r.working_set * 100) / r.max)}%)` : '');
  const per = (r) => [r.sessions !== undefined ? memoryPlural(r.sessions, 'session') : '', r.per_session !== undefined ? `${r.per_session.toFixed(2)} GB per session` : ''].filter(Boolean).join(', ');
  const n = s.now;
  const nowPer = per(n);
  const lines = [
    `now (${memoryWhen(n.at)}): ${memoryGB(n.working_set)} GB in use${n.max ? ` of ${memoryGB(n.max)} GB` : ''}${pct(n)}${n.ceiling !== undefined ? `, ceiling ${Math.round(n.ceiling * 100)}%` : ''}${nowPer ? `; ${nowPer}` : ''}`,
  ];
  const p = s.peak;
  const peakPer = per(p);
  lines.push(`peak (${memoryWhen(p.at)}): ${memoryGB(p.working_set)} GB in use${pct(p)}${peakPer ? `, ${peakPer}` : ''}`);
  if (!s.per_process) lines.push("per-process memory isn't read on this machine");
  else {
    lines.push(`at the peak, by kind: ${p.kinds.length ? p.kinds.map((k) => `${MEMORY_KIND_WORDS[k.kind]} ${memoryGB(k.rss)} GB`).join(', ') : 'none'}`);
    lines.push(`at the peak, by project: ${p.projects.length ? p.projects.map((x) => `${x.name} ${memoryGB(x.rss)} GB${x.sessions ? ` (${memoryPlural(x.sessions, 'session')})` : ''}`).join(', ') : 'none'}`);
  }
  lines.push(`${memoryPlural(readings, 'reading')} since ${memoryWhenMs(from)} from ${source}${skipped ? `; ${memoryPlural(skipped, 'line')} skipped` : ''}${thinned ? '; past 6 hours thinned by the hub' : ''}`);
  return lines;
}
// machine status's most: the reading's three largest kinds, a kind with nothing left out; '' without kinds.
export function memoryMost(r) {
  const kinds = memoryIsMap(r) && memoryIsMap(r.kinds) ? r.kinds : {};
  return MEMORY_KINDS.filter((k) => memoryIsMap(kinds[k]) && kinds[k].rss > 0).map((k, i) => [k, i])
    .sort((a, b) => kinds[b[0]].rss - kinds[a[0]].rss || a[1] - b[1]).slice(0, 3)
    .map(([k]) => `${MEMORY_KIND_WORDS[k]} ${memoryGB(kinds[k].rss)} GB`).join(', ');
}
// metrics' memory for the instance named name, from its newest readings (oldest first): { memory,
// finding }. memory is null with no reading, the newest over MEMORY_FRESH_MS old, or no projects in
// it; finding (kit-memory: its subject, the newest reading's subcommands and sizes largest first, and
// the suggestion; collectMetrics words the detail) only when the last 10 readings, the newest fresh,
// each hold over 1 GiB in the entry's devteam processes.
export function memoryOfProject(readings, name, now) {
  const last = readings[readings.length - 1];
  if (!last || now - Date.parse(last.at) > MEMORY_FRESH_MS || !memoryIsMap(last.projects)) return { memory: null, finding: null };
  const entry = (r) => (memoryIsMap(r.projects) && Object.hasOwn(r.projects, name) && memoryIsMap(r.projects[name]) ? r.projects[name] : {});
  const own = entry(last);
  const devteam = memoryIsMap(own.devteam) ? own.devteam : {};
  const memory = { at: last.at, project: { rss: own.rss ?? 0, sessions: own.sessions ?? 0 }, devteam: { ...devteam } };
  const ten = readings.slice(-10);
  const total = (r) => { const d = entry(r).devteam; return memoryIsMap(d) ? Object.values(d).reduce((a, b) => a + b, 0) : 0; };
  if (ten.length < 10 || !ten.every((r) => total(r) > MEMORY_GIB)) return { memory, finding: null };
  const sizes = Object.entries(devteam).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k} ${memoryGB(v)} GB`).join(', ');
  return {
    memory,
    finding: {
      subject: name,
      sizes,
      suggestion: "run machine memory and read metrics --json's memory.devteam for the helper that grew; stop or restart it (the dashboard's window, the wait loop), and if it comes back, tell the kit's maintainers which subcommand and how big",
    },
  };
}
// The file's last n lines the check passes, oldest first, read synchronously from its end in 256 KB
// chunks (machine status and metrics, which are synchronous); [] for a missing file.
export function memoryTail(file, n) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  try {
    let pos = fs.fstatSync(fd).size;
    let carry = Buffer.alloc(0);
    const got = [];
    while (pos > 0 && got.length < n) {
      const len = Math.min(MEMORY_CHUNK, pos);
      pos -= len;
      const b = Buffer.alloc(len);
      let read = 0;
      while (read < len) { const k = fs.readSync(fd, b, read, len - read, pos + read); if (!k) break; read += k; }
      const buf = Buffer.concat([b.subarray(0, read), carry]);
      const parts = [];
      for (let s = 0, e; s <= buf.length; s = e + 1) { e = buf.indexOf(10, s); if (e < 0) e = buf.length; parts.push(buf.subarray(s, e)); }
      // the first part may be the end of a line the next chunk back begins
      carry = pos > 0 ? Buffer.from(parts.shift()) : Buffer.alloc(0);
      for (let i = parts.length - 1; i >= 0 && got.length < n; i--) {
        if (!parts[i].length) continue;
        let r;
        try { r = JSON.parse(parts[i].toString('utf8')); } catch { continue; }
        if (memoryReadingProblem(r) === null) got.push(r);
      }
    }
    return got.reverse();
  } finally { fs.closeSync(fd); }
}
// The hub's /memory.json on 127.0.0.1:port for a window (unthinned when asked: the hub gives that
// to loopback for 24 hours or less), each reading checked again (a refused one counted in tally):
// the readings, or null when no hub answers (refused, a non-200, a body that isn't { v: 1,
// readings: [] } or is over 32 MB, 10 s gone by).
export const MEMORY_HUB_MAX = 32 * 1048576;
export function memoryFromHub(port, since, unthinned, tally) {
  return new Promise((resolve) => {
    let done = false;
    const end = (v) => { if (!done) { done = true; clearTimeout(timer); resolve(v); } };
    const req = http.get({ host: '127.0.0.1', port, path: `/memory.json?since=${since}${unthinned ? '&thin=0' : ''}`, headers: { host: `127.0.0.1:${port}`, 'sec-fetch-site': 'same-origin' } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return end(null); }
      const parts = [];
      let size = 0;
      res.on('data', (b) => { size += b.length; if (size > MEMORY_HUB_MAX) { req.destroy(); return end(null); } parts.push(b); });
      res.on('end', () => {
        let body = null;
        try { body = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { return end(null); }
        if (!memoryIsMap(body) || body.v !== 1 || !Array.isArray(body.readings)) return end(null);
        const kept = [];
        for (const r of body.readings) { if (memoryReadingProblem(r) === null) kept.push(r); else tally.skipped += 1; }
        end(kept);
      });
      res.on('error', () => end(null));
    });
    req.on('error', () => end(null));
    const timer = setTimeout(() => { req.destroy(); end(null); }, 10000);
  });
}
// machine memory [--since <n>h|<n>d] [--per-ticket] [--json]: the machine's memory by process from
// the hub's readings (machine-memory@1): the file for DEVTEAM_HUB_PORT, else that hub's /memory.json.
export async function cmdMachineMemory() {
  if (flags.bounds !== undefined) return boundsCommand.run();
  const s = memorySince(flags.since === undefined ? '24h' : flags.since);
  if (s.error) die(s.error, 2);
  const perTicket = Boolean(flags['per-ticket']);
  const from = Date.now() - s.ms;
  const file = memoryFile();
  const dir = path.dirname(file);
  const tally = { skipped: 0 };
  let readings;
  let where;
  if (fs.existsSync(dir)) {
    readings = await memoryWindow(file, from, tally);
    where = { from: 'file', path: file, words: file };
  } else {
    // thinned readings aren't a minute each: the measure counts minutes
    if (perTicket && s.ms > MEMORY_DAY) die('--per-ticket reads unthinned readings: the hub gives those only for 24 hours or less; use --since 24h, or run it where the file is');
    const got = await memoryFromHub(HUB_PORT, s.since, s.ms <= MEMORY_DAY, tally);
    if (!got) die(`no readings: no ${dir}, and no hub answers on 127.0.0.1:${HUB_PORT}`);
    readings = got.filter((r) => Date.parse(r.at) >= from);
    where = { from: 'hub', port: Number(HUB_PORT), words: `the hub on ${HUB_PORT}`, thinned: s.ms > MEMORY_DAY };
  }
  if (!readings.length) die(`no readings since ${memoryWhenMs(from)} (${where.words})`);
  const sum = memorySummary(readings);
  const per = perTicket ? memoryPerTicket(readings) : null;
  if (flags.json) {
    const o = { v: 1, since: s.since, from: where.from, ...(where.path ? { path: where.path } : { port: where.port }), readings: readings.length, skipped: tally.skipped, now: sum.now, peak: sum.peak, per_process: sum.per_process };
    if (per) o.per_ticket = per;
    out(JSON.stringify(o, null, 2));
    if (per?.error) process.exitCode = 1;
    return;
  }
  for (const l of memoryLines(sum, { readings: readings.length, from, source: where.words, skipped: tally.skipped, thinned: where.thinned })) out(l);
  if (!per) return;
  // said after the summary, not died: a die's exit could cut stdout short on a pipe
  if (per.error) { process.stderr.write(`devteam: ${per.error}\n`); process.exitCode = 1; return; }
  out(per.gb.toFixed(2));
}
// /memory.json: the query (a repeated key an array; every key its own, __proto__ included), the
// window, thinned unless asked not to, as { v: 1, readings }.
export async function serveMemory(req, send) {
  const params = Object.create(null);
  for (const [k, v] of new URL(req.url, 'http://127.0.0.1').searchParams) memoryOwn(params, k, Object.hasOwn(params, k) ? [].concat(params[k], v) : v);
  const now = Date.now();
  const loopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  const q = memoryQuery(params, { now, loopback });
  if (q.error) return send(400, 'application/json', JSON.stringify({ error: q.error }));
  let readings = await memoryWindow(memoryFile(), q.from);
  if (q.after !== undefined) readings = readings.filter((r) => Date.parse(r.at) > q.after);
  if (q.thin) readings = memoryThin(readings, now);
  return send(200, 'application/json', JSON.stringify({ v: 1, readings }));
}
// The hub's recorder: a trim then a tick at start, a tick a minute and a trim a day after, one at a
// time in one chain (a tick due while one is still running is skipped); each distinct error said once
// in the hub's log, never thrown. Off (both no-ops) where DEVTEAM_MEMORY_RECORD is off (tests). The
// timers are unref'd: the hub's server keeps the process alive. stop() is for good. say is the
// once-logger, for the route's own errors too (on whether the recorder is on or off).
export function memoryRecorder(log, scan) {
  const said = new Set();
  const say = (m) => { if (!said.has(m)) { said.add(m); log(`hub: memory: ${m}`); } };
  if (process.env.DEVTEAM_MEMORY_RECORD === 'off') return { start() {}, stop() {}, say };
  const seam = (k, d) => { const v = process.env[k]; const n = Number(v); return v?.trim() && Number.isFinite(n) && n >= 0 ? n : d; };
  let started = false, stopped = false, ticking = false, trimming = false, slowMs = 0, bounds = null;
  let chain = Promise.resolve();
  const timers = [];
  const run = (job) => { chain = chain.then(() => (stopped ? undefined : job())).catch((e) => say(e?.message ?? String(e))); };
  const trim = () => {
    if (trimming || stopped) return;
    trimming = true;
    run(async () => { try { await memoryTrim(memoryFile(), Date.now()); } finally { trimming = false; } });
  };
  const tick = () => {
    if (ticking || stopped) return;
    ticking = true;
    run(async () => { try { await recordMemory({ scan, slowMs, say }); } finally { ticking = false; } });
  };
  return {
    start() {
      if (started || stopped) return;
      started = true;
      const every = seam('DEVTEAM_MEMORY_EVERY_MS', 60000) || 60000;
      const trimEvery = seam('DEVTEAM_MEMORY_TRIM_MS', 86400000) || 86400000;
      slowMs = seam('DEVTEAM_MEMORY_SLOW_MS', 0);
      trim();
      tick();
      timers.push(setInterval(tick, every), setInterval(trim, trimEvery));
      for (const t of timers) t.unref();
      bounds = boundsWatch.start(say, scan);
    },
    stop() { stopped = true; for (const t of timers) clearInterval(t); timers.length = 0; bounds?.stop(); },
    say,
  };
}
// session-bounds@1 (test/contracts/session-bounds.md): whose process this is, what a session may use, and when
// it is held. Pure: readings go in as arguments, nothing is read, signalled or written here, and it names nothing
// outside this region.
export const sessionBounds = {
  v: 1,
  // A kind of session is a row; the first whose marker is in a process's environment wins.
  //   when    any of these: [variable] is set, or [variable, value, …] is one of the values
  //   name    the variable the session's name is in
  //   home    known: DEVTEAM_HOME is a project here; folder: else its agent's folder is in one; any: neither is needed
  //   job     what a job of it is, for whoever may stop one: whole, all of it; child, what its agent starts; null, none
  //   stopAt  how many times its bound it may use before that; null: it is only reported
  kinds: [
    { kind: 'check', when: [['RECURRING']], name: 'RECURRING', home: 'any', job: 'whole', stopAt: 1, held: false },
    { kind: 'owner', when: [['ROLE', 'session'], ['THREAD']], name: 'THREAD', home: 'any', job: null, stopAt: null, held: false },
    { kind: 'service', when: [['ROLE', 'responder', 'operator']], name: 'ROLE', home: 'any', job: null, stopAt: null, held: false },
    { kind: 'worker', when: [['TICKET']], name: 'TICKET', home: 'known', job: 'child', stopAt: 1, held: true },
    { kind: 'planner', when: [['FEATURE']], name: 'FEATURE', home: 'known', job: 'child', stopAt: 1, held: true },
    { kind: 'supervisor', when: [['ROLE', 'supervisor']], name: 'ROLE', home: 'folder', job: 'child', stopAt: 2, held: false },
  ],
  databases: ['postgres', 'postmaster', 'mysqld', 'mariadbd', 'mongod', 'redis-server', 'valkey-server', 'memcached', 'clickhouse-server'],
  shells: ['bash', 'zsh', 'sh', 'fish', 'dash', 'ksh', 'tcsh', 'csh', 'login', 'nu', 'xonsh', 'elvish', 'pwsh'],
  // The markers of an environment's text (NUL between entries), without their DEVTEAM_; nothing else of it.
  // Null for an empty one: a process in the middle of its exec has that.
  env(text) {
    if (!text) return null;
    const o = {};
    for (const l of String(text ?? '').split('\0')) {
      const m = /^DEVTEAM_(RECURRING|ROLE|THREAD|TICKET|FEATURE|HOME)=([^]*)$/.exec(l);
      if (m && m[2] !== '') o[m[1]] = m[2];
    }
    return o;
  },
  // A session's id, 8 hex: FNV-1a of its kind, project path and name. It names its temp folder too.
  id(kind, root, name) {
    let h = 0x811c9dc5;
    for (const b of Buffer.from([kind, root ?? '', name ?? ''].join('\0'))) h = Math.imul(h ^ b, 0x01000193) >>> 0;
    return h.toString(16).padStart(8, '0');
  },
  // <temp>/dt/<id>, or null past 60 characters, where a socket's path may no longer fit.
  tempFolder(temp, id) {
    const p = `${String(temp).replace(/\/+$/, '')}/dt/${id}`;
    return Buffer.byteLength(p) > 60 ? null : p;
  },
  program: (words) => memoryBase(words?.[0] ?? '').replace(/^-/, '').replace(/:$/, '').replace(/\.exe$/, ''),
  isTmux: (words) => /^tmux(\.|$)/.test(sessionBounds.program(words)),
  // Where node's script may be in its words: past its own options. After one of them
  // comes either what it takes or the script, so both places are given; none when node runs no script.
  scripts(words) {
    const at = [];
    if (sessionBounds.program(words) !== 'node') return at;
    for (let i = 1; i < words.length; i++) {
      if (/^(-e|-p|-pe|-c|--eval|--print|--check|--test|--run)(=|$)/.test(words[i])) break;
      if (words[i].startsWith('-')) continue;
      at.push(i);
      if (i === 1 || !/^-[^=]*$/.test(words[i - 1])) break;
    }
    return at;
  },
  // What starts processes for other sessions too: 'tmux', a 'database' or a devteam 'server'; else null.
  apart(words) {
    if (sessionBounds.isTmux(words)) return 'tmux';
    if (sessionBounds.databases.includes(sessionBounds.program(words))) return 'database';
    const server = (i) => (memoryKitScript(words[i]) && ['hub', 'dashboard'].includes(words[i + 1])) || /(^|\/)(opt\/devteam|cloud)\/gateway\.mjs$/.test(words[i]);
    return sessionBounds.scripts(words).some(server) ? 'server' : null;
  },
  // A process's parent in table, or undefined. One younger than its child isn't its parent: it has that one's old id.
  parent(table, p) {
    const q = p.ppid === p.pid ? undefined : table.get(p.ppid);
    return q && q.start <= p.start ? q : undefined;
  },
  // Map(pid → { pid, from, start, kind, id, root, project, name, by, agent, runs, led, run, own, shared }) for procs,
  // [{ pid, ppid, start, words, env, cwd }]. agents, [{ pid, start }], are the sessions' agents: nothing here works out
  // which they are. From here on it is for the next look: from, the parent's id where it was first seen; agent, whether it
  // is one that was given; runs, a hash of an agent's command line; led, whether an agent's session is its by where it was seen;
  // run, whether a check is; own and shared, the markers that are the process's and those that are its tmux server's; and
  // missed, on one of before that isn't in procs, which is kept once.
  owner(seen, { roots = [], before = new Map(), agents = [] } = {}) {
    // nothing in a command line, or beside it in the environment, is a process in the middle of its exec: not read
    const procs = seen.map((p) => (p.words?.length ? p : { ...p, words: null, env: p.env && Object.keys(p.env).length ? p.env : null }));
    const table = new Map(procs.map((p) => [p.pid, p])), got = new Map(), served = new Set();
    const known = roots.map((r) => ({ root: r.root.replace(/\/+$/, ''), name: r.name }));
    const folderOf = (cwd) => known.filter((r) => cwd === r.root || cwd?.startsWith(`${r.root}/`)).sort((a, b) => b.root.length - a.root.length)[0] ?? null;
    const program = (p) => sessionBounds.program(p.words);
    const isShell = (p) => sessionBounds.shells.includes(program(p));
    const isTmux = (p) => sessionBounds.isTmux(p.words);
    const given = new Set(agents.map((a) => `${a.pid} ${a.start}`));
    const rowOf = (kind) => sessionBounds.kinds.find((k) => k.kind === kind);
    // a check's runner, whose process id its marker starts with; null when it has gone or the id is another's by now
    const isRunner = (q) => !!q?.words && sessionBounds.scripts(q.words).some((i) => memoryKitScript(q.words[i]) && q.words[i + 1] === 'recurring');
    const runner = (p) => {
      const q = table.get(parseInt(p.env?.RECURRING, 10));
      return isRunner(q) && q.start <= p.start ? q : null;
    };
    const atHome = (home) => known.find((r) => r.root === (home ?? '').replace(/\/+$/, '')) ?? null;
    // A given agent is what its own role says, whatever else its environment has; a supervisor's project is its folder's.
    const agentRow = (p) => { const { ROLE } = p.env; return rowOf({ session: 'owner', responder: 'service', operator: 'service' }[ROLE] ?? ROLE); };
    const marked = (p, env, was, up, rows = sessionBounds.kinds) => {
      for (const row of rows) {
        if (!row.when.some(([k, ...values]) => env[k] && (!values.length || values.includes(env[k])))) continue;
        // a home the tmux server gave says nothing of a session that sets none itself
        const home = row.home === 'known' ? p.env.HOME : env.HOME;
        let at = atHome(home);
        if (rows.length === 1 && row.home === 'folder') at = folderOf(p.cwd);
        if (row.home === 'known' && !at) continue;
        // the operator has none, whatever home its tmux server has
        const none = row.kind === 'service' && env.ROLE === 'operator';
        if (none) at = null;
        // no project of its own: that of the parent it stands under when that is of its kind, else the one it had, else that of the session it was started in, else its folder's
        if (!at && !none) { const from = [sessionBounds.parent(table, p) && up?.kind === row.kind ? up : null, was, up].find((s) => s?.root && (s.kind === row.kind || row.kind === 'check')); at = from ? { root: from.root, name: from.project } : folderOf(p.cwd); }
        if (row.home === 'folder' && !at) continue;
        const raw = row.kind === 'check' ? env.RECURRING.slice(env.RECURRING.lastIndexOf(':') + 1) : (env.ROLE === 'session' ? p.env : env)[row.name] ?? '';
        return { kind: row.kind, id: sessionBounds.id(row.kind, at?.root, raw), root: at?.root ?? null, project: at?.name ?? null, name: raw };
      }
      return null;
    };
    // What one first seen under no session has beside its session's own markers is its tmux server's: a thread's when its
    // role is another; a check's when it is a worker's or planner's, when a tmux here has the same, or when the check's
    // runner has gone; a home when it is a supervisor's, whose launch sets none.
    const servers = procs.filter((p) => isTmux(p) && p.env);
    const stray = (p, k) => {
      const { ROLE, RECURRING } = p.env, own = ['worker', 'planner'].includes(ROLE);
      if (k === 'HOME') return ROLE === 'supervisor' && (!RECURRING || stray(p, 'RECURRING'));
      if (k === 'THREAD') return own || ROLE === 'supervisor';
      return k === 'RECURRING' && (own || servers.some((t) => t.env.RECURRING === RECURRING) || !runner(p));
    };
    const settle = (p) => {
      const parent = sessionBounds.parent(table, p);
      const had = before.get(p.pid), was = had && had.start === p.start ? had : null;
      const past = before.get(p.ppid), above = parent ? got.get(parent.pid) : past?.start <= p.start ? past : undefined;
      if (parent && (served.has(parent.pid) || (isTmux(parent) && parent.env))) served.add(p.pid);
      // unread, it keeps what was known, else what its parent has
      let own = { ...was?.own }, shared = { ...above?.shared, ...was?.shared };
      if (p.env) {
        // Under a tmux that can be asked, what isn't the server's is its own. A role under a shell of none is a pane whose
        // server went. With its parent missing or unread it can't be told.
        const loose = !served.has(p.pid) && (!above?.id || !parent?.env || (p.env.ROLE && (isShell(parent) || !parent.words) && !parent.env.ROLE));
        // with another role it has started another program since: what was its own then may be its shell's
        const asWas = !!was && (was.own.ROLE ?? was.shared.ROLE) === p.env.ROLE;
        // what the kit's own program doesn't have, it set for this one: node takes no orphans over, but as process 1
        const starter = !!parent?.env && !!parent.words && parent.pid !== 1 && sessionBounds.scripts(parent.words).some((i) => memoryKitScript(parent.words[i]));
        own = {}; shared = {};
        for (const [k, v] of Object.entries(p.env)) {
          // a check's: straight under its runner, under what is known to be the check's, or known so itself
          const check = k === 'RECURRING' && ((!!was?.run && was.own[k] === v) || (!!parent && runner(p) === parent) || (!!parent && !!above?.run && above.own[k] === v));
          const its = check || (starter && parent.env[k] !== v) || (above?.shared[k] !== v && ((asWas && was.own[k] === v) || (was?.shared[k] !== v && !(loose && stray(p, k)))));
          (its ? own : shared)[k] = v;
        }
        // all that a tmux server has, its panes get
        if (isTmux(p)) shared = { ...p.env };
      }
      // a pane is no part of the check or the owner's session that happened to start its tmux server
      const up = parent && isTmux(parent) && rowOf(above?.kind)?.job !== 'child' ? null : above;
      // Not given again, it is one while it runs the same: a child caught between its fork and its exec looks like its
      // agent. What is a tmux, a database or a server by now was never one.
      const now = given.has(`${p.pid} ${p.start}`), runs = !now && !was?.agent ? null : p.words ? sessionBounds.id('', p.words.join('\0')) : was?.runs ?? null;
      const agent = (now || (!!was?.agent && (was.runs ?? runs) === runs)) && !sessionBounds.apart(p.words);
      // What an agent starts is its session's, whatever markers it sets, but for another agent and a check straight under
      // its runner; and what a tmux, a database or a server starts goes by its markers again.
      const row = agent && p.env ? agentRow(p) : null, check = !!parent && runner(p) === parent;
      // Where it was first seen says who started it: another parent since is one that takes orphans over. Its environment
      // is needed only under a runner, where it may be a check.
      const from = was?.from ?? p.ppid, stood = !!parent && !!above?.id && from === p.ppid && !!p.words && (!!p.env || !isRunner(parent));
      // an agent not given at this look, whose command line can't be read, may be a child of one that is a tmux by now
      const leads = !!parent && (above?.agent ? !!parent.words || given.has(`${parent.pid} ${parent.start}`) : !!parent.words && !sessionBounds.apart(parent.words));
      const led = !agent && !check && stood && leads && (above.agent || above.led);
      const stays = !agent && !check && !led && !!was?.led;
      const mine = p.env && !led && !stays ? (row && marked(p, p.env, was?.agent ? was : null, null, [row])) ?? (row?.home === 'folder' && !p.cwd ? null : marked(p, own, was?.id ? was : null, up)) : null;
      // an agent that was never read is no one's yet: what it stands under may be another's
      const s = led ? above : mine ?? (agent ? (was?.agent && was.id ? was : null) : was?.id ? was : up?.id ? up : null);
      const e = { pid: p.pid, from, start: p.start, agent, runs: agent ? runs : null, led: led || stays, run: false, own, shared };
      if (s) {
        // straight under its runner, under what is so, or so at an earlier look
        const run = s.kind === 'check' && !sessionBounds.apart(p.words) && (check || (was?.id === s.id && was.run) || (above?.id === s.id && above.run && stood && leads));
        return got.set(p.pid, { ...e, kind: s.kind, id: s.id, root: s.root, project: s.project, name: s.name, run, by: mine ? 'marker' : was?.id && !led ? 'before' : 'parent' });
      }
      const f = folderOf(p.cwd), tree = f && /^\/\.worktrees\/([^/]+)/.exec(p.cwd.slice(f.root.length))?.[1];
      got.set(p.pid, { ...e, kind: tree ? 'folder' : 'none', id: null, root: tree ? f.root : null, project: tree ? f.name : null, name: tree || null, by: tree ? 'folder' : 'none' });
    };
    const upwards = (p) => {
      // parents first; a table read while processes came and went can hold a circle, which open ends
      const chain = [], open = new Set();
      for (let q = p; q && !open.has(q.pid); q = sessionBounds.parent(table, q)) { chain.push(q); open.add(q.pid); if (got.has(q.pid)) break; }
      return chain;
    };
    for (const p of procs) if (!got.has(p.pid)) for (const q of upwards(p).reverse()) if (!got.has(q.pid)) settle(q);
    // one that this look missed is remembered for the next
    for (const [pid, e] of before) if (!got.has(pid) && !e.missed) got.set(pid, { ...e, missed: true });
    return got;
  },
  // Map(id → { id, kind, project, name, processes, memory, agents: [pid] }): each session's totals.
  sessions(procs, owners) {
    const out = new Map();
    for (const p of procs) {
      const e = owners.get(p.pid);
      if (!e?.id || e.start !== p.start) continue;
      if (!out.has(e.id)) out.set(e.id, { id: e.id, kind: e.kind, project: e.project, name: e.name, processes: 0, memory: 0, agents: [] });
      const s = out.get(e.id);
      s.processes++; s.memory += isBytes(p.memory) ? p.memory : 0;
      if (e.agent) s.agents.push(p.pid);
    }
    return out;
  },
  // What a session may use, and the machine's marks: { off, processes, memory, temp, tmp, marks: { tmp, volume, memory },
  // set, problem }. text is bounds.json's, null when there is none; machine is { memory, volume, tmpLimit } in bytes.
  bounds(text, { memory = null, volume = null, tmpLimit = null } = {}) {
    const G = MEMORY_GIB, some = (v) => isBytes(v) && v > 0;
    const b = {
      off: false, processes: 800, memory: some(memory) ? Math.max(4 * G, Math.floor(memory / 6)) : 4 * G, temp: 10 * G, tmp: G / 2,
      marks: { tmp: some(tmpLimit) ? G : null, volume: some(volume) ? Math.min(50 * G, Math.floor(volume / 10)) : null, memory: some(memory) ? Math.floor(memory * 0.85) : null },
      set: [], problem: null,
    };
    if (text === null || text === undefined) return b;
    let o;
    try { o = JSON.parse(text); } catch { o = undefined; }
    if (!memoryIsMap(o) || o.v !== 1) return { ...b, problem: `the bounds file is ${String(text).trim() === '' ? 'empty' : o === undefined ? 'not JSON' : 'not a session-bounds@1 object'}: the defaults apply` };
    const bad = [];
    const take = (to, from, k, ok, name) => { if (!Object.hasOwn(from, k)) return; if (ok(from[k])) { to[k] = from[k]; b.set.push(name); } else bad.push(name); };
    take(b, o, 'off', (v) => typeof v === 'boolean', 'off');
    for (const k of ['processes', 'memory', 'temp', 'tmp']) take(b, o, k, some, k);
    if (memoryIsMap(o.marks)) for (const k of ['tmp', 'volume', 'memory']) take(b.marks, o.marks, k, some, `marks.${k}`);
    else if (Object.hasOwn(o, 'marks')) bad.push('marks');
    if (bad.length) b.problem = `the bounds file has a wrong value for ${bad.join(', ')}: the default applies there`;
    return b;
  },
  // A line for bounds.jsonl, built afresh from the contract's fields, or null when it can't be one. The name and the
  // project are kept only when, with one of roots, they give the session's own id: no other word can pass for them.
  line(o, { roots = [] } = {}) {
    if (!memoryIsMap(o) || !['stop', 'peak'].includes(o.type) || !memoryAtOk(o.at)) return null;
    if (typeof o.session !== 'string' || !/^[0-9a-f]{8}$/.test(o.session) || !sessionBounds.kinds.some((k) => k.kind === o.kind)) return null;
    const l = { v: 1, type: o.type, at: o.at, session: o.session, kind: o.kind };
    const at = typeof o.name !== 'string' ? undefined : [...roots, null].find((r) => sessionBounds.id(o.kind, r?.root.replace(/\/+$/, ''), o.name) === o.session);
    if (at !== undefined) { if (at) l.project = at.name; if (/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(o.name)) l.name = o.name; }
    if (o.type === 'stop') {
      if (['processes', 'memory', 'temp', 'tmp'].includes(o.over)) l.over = o.over;
      if (['tmp', 'volume', 'memory'].includes(o.mark)) l.mark = o.mark;
      if (!l.over && !l.mark) return null;
    }
    for (const k of o.type === 'stop' ? ['used', 'bound', 'processes', 'bytes'] : ['processes', 'memory', 'temp', 'tmp']) if (isCount(o[k])) l[k] = o[k];
    if (o.type === 'stop' && o.dry === true) l.dry = true;
    return l;
  },
  // bounds.jsonl's text: { lines, skipped }. A torn line, one of another version or with no type, and a stop or
  // peak with no session or time is skipped; a newer type is left out.
  read(text) {
    const lines = [];
    let skipped = 0;
    for (const t of String(text ?? '').split('\n')) {
      if (!t.trim()) continue;
      let l = null;
      try { l = JSON.parse(t); } catch {}
      const known = ['stop', 'peak'].includes(l?.type);
      if (memoryIsMap(l) && l.v === 1 && typeof l.type === 'string' && !known) continue;
      if (!memoryIsMap(l) || l.v !== 1 || !known || !memoryAtOk(l.at) || typeof l.session !== 'string') skipped++;
      else lines.push(l);
    }
    return { lines, skipped };
  },
  STOPS: 3, WITHIN_MS: 6 * 3600000, ONE_STOP_MS: 600000, SUSPECT_MS: 600000, GROWING: 0.5,
  // a list from a file: null is an empty one, and an entry that isn't an object is left out
  list: (xs) => (Array.isArray(xs) ? xs.filter(memoryIsMap) : []),
  // Who brought the box down, a row for each boot of a restart loop: { at, loop, session, why }, why 'growing', 'last' or
  // null. starts: [{ at, session }], workers' and planners' alone. boots: every boot, [{ at, loop, died, last }]: loop
  // names the restart loop it is in (null outside one); died is the time of the last look before it, last that look's
  // [{ session, share }], share being the most the session used of any one of its bounds.
  deaths({ starts = [], boots = [] } = {}) {
    const ms = (x) => Date.parse(x.at), list = sessionBounds.list;
    const from = list(starts).filter((s) => Number.isFinite(ms(s))).sort((a, b) => ms(a) - ms(b));
    const all = list(boots).filter((b) => Number.isFinite(ms(b))).sort((a, b) => ms(a) - ms(b));
    return all.flatMap((b, i) => {
      if (!b.loop) return [];
      const row = { at: b.at, loop: b.loop, session: null, why: null }, died = Date.parse(b.died);
      if (!Number.isFinite(died)) return [row];
      const life = from.filter((s) => ms(s) <= died && (i === 0 || ms(s) >= ms(all[i - 1])));
      const order = new Map(life.map((s, n) => [s.session, n]));
      const grew = list(b.last).filter((x) => order.has(x.session) && x.share > sessionBounds.GROWING).sort((x, y) => y.share - x.share || order.get(y.session) - order.get(x.session))[0];
      if (grew) return [{ ...row, session: grew.session, why: 'growing' }];
      const late = life.at(-1);
      return [late && died - ms(late) <= sessionBounds.SUSPECT_MS ? { ...row, session: late.session, why: 'last' } : row];
    });
  },
  // { held, why, count, of } for session { id, kind }: why 'stops', 'growing' or 'suspect'; count of `of` is where its
  // stops stand now. stops: bounds.jsonl's lines; clears: [{ at, session }]; starts and boots as deaths takes them.
  held(session, { stops = [], clears = [], starts = [], boots = [], now, off = false } = {}) {
    const B = sessionBounds, may = !!B.kinds.find((k) => k.kind === session.kind)?.held;
    const mine = (xs, what) => B.list(xs).filter((x) => x.session === session.id && Number.isFinite(Date.parse(x.at))).map((x) => ({ t: Date.parse(x.at), what, x }));
    // in the order they happened; at the same moment a stop and a death come before a clear
    const all = [...mine(B.list(stops).filter((s) => s.type === 'stop' && s.over && !s.dry), 'stop'), ...mine(B.deaths({ starts, boots }), 'death'), ...mine(clears, 'clear')].sort((a, b) => a.t - b.t);
    let why = null, cleared = -Infinity, last = -Infinity, counted = [], suspected = new Set();
    for (const { t, what, x } of all) {
      if (what === 'stop') {
        // the rest of one accident belongs to its first stop, also across a clear
        if (t - last < B.ONE_STOP_MS) continue;
        last = t;
        counted.push(t);
        if (t - cleared <= B.WITHIN_MS || t - (counted.at(-B.STOPS) ?? -Infinity) <= B.WITHIN_MS) why ??= 'stops';
      } else if (what === 'death') {
        if (x.why === 'growing') why ??= 'growing';
        else if (suspected.has(x.loop)) why ??= 'suspect';
        else suspected.add(x.loop);
      } else if (why) { why = null; cleared = t; counted = []; suspected = new Set(); }
      if (!may) why = null;
    }
    return { held: why !== null && !off, why: off ? null : why, count: counted.filter((t) => now - t <= B.WITHIN_MS).length, of: now - cleared <= B.WITHIN_MS || counted.some((t) => t - cleared <= B.WITHIN_MS) ? 1 : B.STOPS };
  },
};
// session-jobs@1 (test/contracts/session-jobs.md): which of a session's processes are a job, and may be stopped.
// Pure like sessionBounds, which says whose each process is; it names nothing outside this region.
export const sessionJobs = {
  v: 1,
  // programs that get no orphans of another's: one gets them that asks the kernel for them, as tini -s, or that is process 1
  // of a process id namespace, as under unshare -pf. A shell can be that too: W2 of the document
  parents: ['node', 'bash', 'sh', 'dash'],
  // { sessions, parts } for procs, sessionBounds.owner's table with each one's sid, the kernel's session id, and owners,
  // what it returned. sessions: Map(id → { id, kind, project, name, processes, memory, agents: [pid], unproven:
  // { processes, memory }, jobs }), the jobs largest first by `by` ('memory' or 'processes'), each { pid, processes,
  // memory, pids: [{ pid, start }] } from its top down. parts is for the next look alone, as its before; of each process,
  // part is 'agent', 'spared', 'job' or 'unproven'.
  list(seen, owners, { before = new Map(), by = 'memory' } = {}) {
    const B = sessionBounds, procs = seen.map((p) => (p.words?.length ? p : { ...p, words: null }));
    const table = new Map(procs.map((p) => [p.pid, p])), parts = new Map(), kids = new Map();
    // With an id there twice, which row is the live process, or a given agent, can't be told, and owners may have it wrong
    // too: nothing is made of such a table, nor of owners.
    if (table.size < procs.length) throw new Error(`session-jobs: process id ${procs.find((p, i) => procs.findIndex((q) => q.pid === p.pid) < i).pid} is in the table twice: read it again`);
    const of = (p) => { const e = owners.get(p.pid); return e && e.start === p.start ? e : null; };
    const settle = (p) => {
      const e = of(p), parent = B.parent(table, p), up = parent && parts.get(parent.pid), had = before.get(p.pid), was = had?.start === p.start ? had : null;
      const id = e?.id ?? null, old = was?.id === id ? was.part : null, kind = B.kinds.find((k) => k.kind === e?.kind)?.job;
      // What a process starts has its kernel session, or leads one of its own (setsid, node's detached). An orphan keeps
      // the one it had, and a tmux and each of its panes lead their own: so one that leads its own is the parent's only
      // where the parent takes no orphans over.
      const own = !!up && Number.isInteger(p.sid) && (p.sid === parent.sid || (p.sid === p.pid && (up.part === 'agent' || sessionJobs.parents.includes(B.program(parent.words)))));
      // where nothing but a job can be: under the session's agent or a job, or a check straight under its runner; only
      // where it was first seen, and has its session from there (led, run)
      const straight = !!e?.run && parseInt(e.own.RECURRING, 10) === p.ppid;
      const under = own && e?.from === p.ppid && (straight || ((e.run || e.led) && (up.part === 'job' || (up.part === 'agent' && kind === 'child'))));
      // a tmux, a database or a server stays one, whatever it runs by now, and so what stands under it
      const apart = !!B.apart(p.words) || !!was?.apart, below = !!up && up.id === id && up.part === 'spared';
      const part = !id ? null : e.agent ? 'agent' : apart || below ? 'spared' : under ? 'job' : old === 'agent' || !old ? 'unproven' : old;
      // up: its parent, as the last look had that when it is missing; the one it had when that id is a younger one's by now
      const above = parent ?? (table.has(p.ppid) ? was?.up : before.get(p.ppid));
      parts.set(p.pid, { pid: p.pid, start: p.start, id, part, agent: !!e?.agent, apart, up: above ? { pid: above.pid, start: above.start } : null });
    };
    for (const p of procs) {
      // parents first; a table read while processes came and went can hold a circle, which open ends
      const chain = [], open = new Set();
      for (let q = p; q && !parts.has(q.pid) && !open.has(q.pid); q = B.parent(table, q)) { chain.push(q); open.add(q.pid); }
      for (const q of chain.reverse()) settle(q);
    }
    // one that this look missed is remembered for the next; after that for as long as one below it is there
    for (const [pid, x] of before) if (!parts.has(pid) && !x.missed) parts.set(pid, { ...x, missed: true });
    for (const x of parts.values()) {
      const q = x.up && !parts.has(x.up.pid) && before.get(x.up.pid);
      if (q && q.start === x.up.start) parts.set(q.pid, { ...q, missed: true });
    }
    // whatever it was taken for, what an agent stands under is in no job
    const kept = new Set(), next = (x) => { const q = x.up && parts.get(x.up.pid); return q && q.start === x.up.start ? q : null; };
    for (const x of parts.values()) if (x.agent) for (let q = next(x); q && !kept.has(q); q = next(q)) kept.add(q);
    // nor is what can't be read now: it may have become a tmux, a database or a server
    const jobOf = (p) => { const x = p && parts.get(p.pid); return x?.part === 'job' && p.words && !kept.has(x) ? x.id : null; };
    const sessions = new Map([...B.sessions(procs, owners)].map(([id, s]) => [id, { ...s, unproven: { processes: 0, memory: 0 }, jobs: [] }]));
    const bytes = (p) => (isBytes(p.memory) ? p.memory : 0);
    for (const p of procs) {
      const up = B.parent(table, p), s = sessions.get(of(p)?.id);
      if (up) { if (!kids.has(up.pid)) kids.set(up.pid, []); kids.get(up.pid).push(p); }
      if (s && !jobOf(p) && parts.get(p.pid).part !== 'agent') { s.unproven.processes++; s.unproven.memory += bytes(p); }
    }
    for (const top of procs) {
      const id = jobOf(top);
      if (!id || jobOf(B.parent(table, top)) === id) continue;
      const job = { pid: top.pid, processes: 0, memory: 0, pids: [] };
      for (const stack = [top]; stack.length;) {
        const p = stack.pop();
        job.processes++; job.memory += bytes(p); job.pids.push({ pid: p.pid, start: p.start });
        stack.push(...(kids.get(p.pid) ?? []).filter((k) => jobOf(k) === id));
      }
      sessions.get(id).jobs.push(job);
    }
    const other = by === 'memory' ? 'processes' : 'memory';
    for (const s of sessions.values()) s.jobs.sort((a, b) => b[by] - a[by] || b[other] - a[other]);
    return { sessions, parts };
  },
};
// The temp files of each session, for the watch: what is in its own folder (session-bounds@1, 8) and its share of /tmp.
// Two ways, added up. Files that are open for writing are found at the look after 1 MB was written, by the writer's
// descriptors, and from 16 MB on each is followed at every look, as are the large ones that a walk found. Whole folders
// are walked in turn by a thread of the lowest priority, one at a time, which no look waits for. An entry of /tmp is the
// session's that was first seen with a file in it open for writing, or working in it, until the entry is gone or the
// session has ended. Names of files are kept in memory alone. It only reads, but for the time of the folder that holds the sessions' folders (touch).
export const boundsTemp = {
  WALK_MS: 20000, WALK_MAX_MS: 600000, BUSY_MS: 60000, EVERY_MS: 900000, REST_MS: 10000, LATE_MS: 60000, GONE_MS: 60000, TOUCH_MS: 3600000,
  SEEN: 2 ** 20, MOST: 2 ** 26, BIG: 2 ** 24, FILES: 200, FDS: 1000, SCANS: 50, AGAIN: 15, HELD: 2000,
  // The walk, run in its thread: the blocks of all that is under paths, as du counts them, a file with several names once.
  // It ends after limit ms with what it has by then (cut). big has each file from 1 MB on, so that one that grows or
  // goes later is known for what it was here; whole is false when anything was left out.
  // Its lines are indented, as a line that begins a declaration at column 0 is taken for one of this module's.
  walker: `const { workerData: d, parentPort } = require('node:worker_threads'), fs = require('node:fs'), os = require('node:os');
    let tid = 0; try { tid = Number(fs.readlinkSync('/proc/thread-self').split('/').pop()); os.setPriority(tid, 19); } catch {}
    parentPort.postMessage({ tid });
    const from = performance.now(), dirs = [], twice = new Set(), big = [];
    let bytes = 0, n = 0, whole = true, cut = false;
    const add = (p) => {
      let s; try { s = fs.lstatSync(p); } catch (e) { if (e.code !== 'ENOENT') whole = false; return; }
      if (s.isDirectory()) dirs.push(p);
      else if (s.nlink > 1) { const k = s.dev + ':' + s.ino; if (twice.has(k)) return; twice.add(k); }
      bytes += s.blocks * 512;
      if (s.isFile() && s.blocks * 512 >= d.big) big.push([s.dev + ':' + s.ino, s.blocks * 512, p]);
    };
    for (const p of d.paths) add(p);
    while (dirs.length && !cut) {
      const p = dirs.pop(); let h;
      try { h = fs.opendirSync(p); } catch (e) { if (e.code !== 'ENOENT') whole = false; continue; }
      try { for (let e; !cut && (e = h.readSync());) { if (e.name.includes('\\ufffd')) whole = false; add(p + '/' + e.name); if (++n % 64 === 0) cut = performance.now() - from >= d.limit; } } catch { whole = false; }
      h.closeSync();
    }
    let used = 0; try { used = Number(fs.readFileSync('/proc/thread-self/schedstat', 'utf8').split(' ')[0]) / 1e6; } catch {}
    parentPort.postMessage({ bytes, big, whole: whole && !cut, cut, used });`,
  // { done, stop, used }: done gives the walk's result, or fails; used is the processor time of its thread so far, in ms,
  // and after the thread has ended what it was when last asked.
  walk(paths, limit) {
    let thread = null, ended = false, tid = 0, last = 0;
    const done = import('node:worker_threads').then(({ Worker }) => new Promise((give, fail) => {
      if (ended) return fail(new Error('stopped'));
      thread = new Worker(boundsTemp.walker, { eval: true, env: {}, execArgv: [], workerData: { paths, limit, big: boundsTemp.SEEN }, resourceLimits: { maxOldGenerationSizeMb: 256 } });
      thread.on('message', (m) => { if (m.tid === undefined) give(m); else tid = m.tid; }); thread.once('error', fail); thread.once('exit', () => fail(new Error('its thread ended')));
      // last, as listening for messages holds the process again
      thread.unref();
    }));
    return { done, stop() { ended = true; thread?.terminate(); }, used() { try { if (tid) last = Number(fs.readFileSync(`/proc/self/task/${tid}/schedstat`, 'utf8').split(' ')[0]) / 1e6; } catch {} return last; } };
  },
  // { look, stop, walked }. walked() is the processor time all walks have taken, in ms, which is no part of a look's.
  // look(procs, owners, sessions, roots, used) gives Map(session id → { temp, tmp, part }): bytes, absent while nothing is
  // known, and in part those that are only a lower bound. used(pid) is the processor time a process has
  // used in all: while that is what it was when it was last asked, it can't have written. Without it all are asked.
  start(say, { proc = '/proc', temp = os.tmpdir(), tmp = '/tmp', walk = boundsTemp.walk, clock = () => performance.now() } = {}) {
    const T = boundsTemp, real = (p) => { try { return fs.realpathSync(p); } catch { return p.replace(/\/+$/, ''); } };
    const dt = `${real(temp)}/dt`, top = real(tmp), wrote = new Map(), files = new Map(), jobs = new Map(), seen = new Map();
    let claims = new Map(), walking = null, free = -Infinity, touched = -Infinity, looks = 0, past = 0, stopped = false, apart = [];
    const stat = (f, how = fs.lstatSync) => { try { return how(f); } catch { return null; } };
    // a session that hasn't been in a look for a minute has ended; one that a look missed hasn't
    const alive = (id) => clock() - seen.get(id) <= T.GONE_MS;
    // no message of these has a path in it
    const why = (e) => e?.code ?? e?.name ?? 'Error';
    const key = (s) => `${s.dev}:${s.ino}`, born = (s) => `${key(s)}:${s.birthtimeMs}`;
    const job = (id, place) => { const k = `${id} ${place}`; if (!jobs.has(k)) jobs.set(k, { id, place, at: -Infinity, limit: T.WALK_MS, busy: false, fresh: false, got: null }); return jobs.get(k); };
    // Whose the entry of /tmp is that file is in, id's when it is no one's yet or its session has ended. undefined: not one
    // that is counted, as it holds the sessions' own folders or a project; null: it isn't there any more.
    const claim = (file, id) => {
      const name = file.slice(top.length + 1).split('/')[0], entry = `${top}/${name}`;
      if (apart.some((x) => x === entry || x.startsWith(`${entry}/`))) return undefined;
      const s = stat(entry), had = claims.get(name);
      if (!s) { claims.delete(name); return null; }
      if (had?.born === born(s) && alive(had.id)) return had.id;
      claims.set(name, { id, born: born(s) }); job(id, 'tmp').fresh = true;
      return id;
    };
    // What a process has written so far. Its file stays open between looks, which halves the cost; one of a process that
    // has ended reads no more, also when its id is another's by now.
    const small = Buffer.allocUnsafe(1024), open = new Map(), drop = (pid) => { fs.closeSync(open.get(pid)); open.delete(pid); };
    const from = (fd) => small.toString('latin1', 0, fs.readSync(fd, small, 0, small.length, 0));
    const io = (pid) => {
      if (open.has(pid)) { try { return from(open.get(pid)); } catch { drop(pid); } }
      const fd = fs.openSync(`${proc}/${pid}/io`, 'r');
      try { return from(fd); } finally { if (open.size < T.HELD) open.set(pid, fd); else fs.closeSync(fd); }
    };
    const written = (pid) => { try { const t = io(pid); return Math.max(Number(/^wchar: (\d+)/m.exec(t)[1]), Number(/^write_bytes: (\d+)/m.exec(t)[1])); } catch { return null; } };
    // the files that p has open for writing, in either place. w.other is the session whose they are
    // when that isn't p's own: once that has ended, p is asked anew.
    const scan = (p, id, w) => {
      const of = `${proc}/${p.pid}`; let fds = [];
      // the id may be another process's by now
      try { if (boundsWatch.stat(p.pid, fs.readFileSync(`${of}/stat`, 'utf8'))?.start === p.start) fds = fs.readdirSync(`${of}/fd`).slice(0, T.FDS); } catch {}
      for (const n of fds) {
        try {
          const fd = `${of}/fd/${n}`, link = fs.readlinkSync(fd), own = link.startsWith(`${dt}/`);
          if (!own && !link.startsWith(`${top}/`)) continue;
          if (!(parseInt(/^flags:\s+(\d+)/m.exec(fs.readFileSync(`${of}/fdinfo/${n}`, 'utf8'))[1], 8) & 3)) continue;
          const s = fs.statSync(fd), file = link.replace(/ \(deleted\)$/, ''), whose = own ? file.slice(dt.length + 1).split('/')[0] : claim(file, id);
          if (!s.isFile() || whose === undefined) continue;
          if (whose && whose !== id) w.other = whose;
          const to = { id: whose ?? id, place: own ? 'temp' : 'tmp', file, fd, bytes: s.blocks * 512 };
          job(to.id, to.place).busy = true;
          if (to.bytes >= T.BIG && (files.has(key(s)) || files.size < T.FILES)) files.set(key(s), to);
        } catch {}
      }
    };
    // Each file that is followed, as big as it is now. One that is gone is taken off what the walk had, and as it may only
    // have another name now, its folder is walked again soon and is not fully measured until then.
    const follow = () => {
      for (const [k, f] of files) {
        const at = f.fd && stat(f.fd, fs.statSync), s = at && key(at) === k ? at : stat(f.file), got = jobs.get(`${f.id} ${f.place}`)?.got, had = got?.big.get(k);
        if (!alive(f.id)) files.delete(k);
        else if (!s || key(s) !== k) { files.delete(k); if (had !== undefined) { got.bytes -= had; got.big.delete(k); } job(f.id, f.place).fresh = true; }
        else { const b = s.blocks * 512; if (b !== f.bytes) job(f.id, f.place).busy = true; f.bytes = b; }
      }
    };
    // The walk whose turn it is: those with an open file or a new entry after a minute, the rest after 15, the one that is
    // latest by that measure first. After each the thread rests for as long as
    // that took, and 10 seconds at least: to start a walk costs the hub's own thread some 10 ms.
    const next = (sessions) => {
      const t = clock(), entries = new Map();
      for (const [name, c] of claims) if (alive(c.id)) entries.set(c.id, [...(entries.get(c.id) ?? []), `${top}/${name}`]);
      // one whose entries are gone, or another's by now, has nothing there any more
      for (const [k, j] of jobs) if (j.place === 'tmp' && !entries.has(j.id)) jobs.delete(k);
      if (walking) { if (t - walking.from > walking.limit + T.LATE_MS) say('the watch: a walk of a temp folder does not end, so none is measured again until it does'); return; }
      if (t < free) return;
      const late = (j) => (t - j.at) / (j.busy || j.fresh ? T.BUSY_MS : T.EVERY_MS);
      const due = [];
      for (const id of sessions.keys()) {
        if (sessionBounds.tempFolder(temp, id)) due.push([job(id, 'temp'), [`${dt}/${id}`]]);
        if (entries.has(id)) due.push([job(id, 'tmp'), entries.get(id)]);
      }
      const first = due.filter(([j]) => late(j) >= 1).sort(([a], [b]) => (late(a) === late(b) ? b.busy - a.busy : late(b) - late(a)));
      for (const [j, paths] of first) {
        if (!paths.some((p) => stat(p))) { Object.assign(j, { at: t, got: null, busy: false }); continue; }
        const was = { busy: j.busy, fresh: j.fresh }, w = walk(paths, j.limit), end = (r) => { walking = null; past += Math.max(w.used?.() ?? 0, r?.used ?? 0); j.at = clock(); free = j.at + Math.max(j.at - t, T.REST_MS); };
        walking = { from: t, limit: j.limit, stop: w.stop, used: w.used };
        Object.assign(j, { busy: false, fresh: false });
        w.done.then((r) => { end(r); j.got = { bytes: r.bytes, big: new Map(r.big), whole: r.whole }; for (const [k, bytes, file] of r.big.sort((a, b) => b[1] - a[1])) if (bytes >= T.BIG && !files.has(k) && files.size < T.FILES / 2) files.set(k, { id: j.id, place: j.place, file, fd: null, bytes }); if (r.cut) j.limit = Math.min(2 * j.limit, T.WALK_MAX_MS); },
          (e) => { end(); Object.assign(j, { busy: j.busy || was.busy, fresh: j.fresh || was.fresh }); if (!stopped) say(`the watch: a temp folder could not be measured: ${why(e)}`); });
        return;
      }
    };
    // The box's boot takes what is old at the top of the temp folder: this one, all sessions' folders in it, stays new.
    const touch = () => { if (clock() - touched < T.TOUCH_MS) return; touched = clock(); const d = new Date(); fs.promises.lutimes(dt, d, d).catch((e) => { if (e.code !== 'ENOENT') say(`the watch: the temp folder's time could not be set: ${why(e)}`); }); };
    const look = (procs, owners, sessions, roots, used) => {
      const sums = new Map(), out = new Map(), more = [], t = clock();
      looks++; touch();
      apart = [dt, ...roots.map((r) => r.root)];
      for (const id of sessions.keys()) seen.set(id, t);
      for (const id of seen.keys()) if (!alive(id)) { seen.delete(id); for (const w of wrote.values()) if (w.other === id) Object.assign(w, { used: null, bytes: 0, need: T.SEEN, other: null }); }
      let i = 0;
      for (const [name, c] of claims) if ((looks + i++) % T.AGAIN === 0) { const s = stat(`${top}/${name}`); if (!s || born(s) !== c.born) claims.delete(name); }
      for (const p of procs) {
        const e = owners.get(p.pid), id = e?.start === p.start ? e.id : null;
        if (!id) continue;
        if (p.cwd?.startsWith(`${top}/`)) claim(p.cwd, id);
        let w = wrote.get(p.pid);
        if (w?.start !== p.start) wrote.set(p.pid, w = { start: p.start, used: null, bytes: 0, need: T.SEEN, other: null });
        w.look = looks;
        const now = used ? used(p.pid) : looks;
        if (now === w.used) continue;
        const bytes = written(p.pid);
        if (bytes - w.bytes >= w.need) more.push({ w, p, id, now, bytes }); else w.used = now;
      }
      for (const [pid, w] of wrote) if (w.look !== looks) { wrote.delete(pid); if (open.has(pid)) drop(pid); }
      // Those that wrote most come first; one that is left out is asked again at the next look. Each is asked
      // again after four times as much, 64 MB at most: to list the descriptors of all that write, at every look, is what
      // costs most, and a large file that was found is followed without it.
      more.sort((a, b) => (b.bytes - b.w.bytes) - (a.bytes - a.w.bytes));
      for (const { w, p, id, now, bytes } of more.slice(0, T.SCANS)) { w.used = now; w.bytes = bytes; w.need = Math.min(4 * w.need, T.MOST); scan(p, id, w); }
      follow(); next(sessions);
      for (const [k, f] of files) { const j = `${f.id} ${f.place}`; sums.set(j, (sums.get(j) ?? 0) + f.bytes - (jobs.get(j)?.got?.big.get(k) ?? 0)); }
      for (const [k, j] of jobs) if (!alive(j.id)) jobs.delete(k);
      for (const id of sessions.keys()) {
        const o = { part: [] };
        for (const place of ['temp', 'tmp']) {
          const j = jobs.get(`${id} ${place}`), open = sums.get(`${id} ${place}`);
          if (!j?.got && open === undefined) continue;
          o[place] = Math.max(0, (j?.got?.bytes ?? 0) + (open ?? 0));
          if (!j?.got?.whole || j.fresh) o.part.push(place);
        }
        out.set(id, o);
      }
      return out;
    };
    return { look, stop() { stopped = true; walking?.stop(); for (const pid of open.keys()) drop(pid); }, walked: () => past + (walking?.used?.() ?? 0) };
  },
};
// The watch: every 2 seconds the machine's hub counts each session's processes, private memory and temp files (session-bounds@1,
// session-jobs@1, boundsTemp), keeps each one's peak of the hour, and stops the job that puts one over its bound (boundsStop, boundsTell).
// Beside memory.jsonl it writes, and nothing else does:
//   bounds.jsonl      session-bounds@1's lines: at each hour's end a `peak` a session, its `at` the hour's start; and a
//                     `stop` for a job that was stopped, at most one per bound in 10 minutes. 30 days, but
//                     for a held session's.
//   bounds-look.json  the last look, at most 10 seconds old, replaced whole: { v: 1, at, every (ms between looks), off?,
//                     sessions: [{ session, kind, project?, name?, processes, memory, unproven: { processes, memory },
//                     temp?, tmp?, unmeasured?, share }], hour, peaks, before? }. temp and tmp are bytes, absent while
//                     nothing is known; unmeasured names those that are only a lower bound, and under their bound. share is the most it used of one of its bounds, 1 being all of it. hour and
//                     peaks are the running hour's, so a hub that starts again goes on with them. before is the last
//                     look of the hub before this one, { at, sessions: [{ session, share }] }.
//   bounds-frozen.json and bounds-tell.json: what boundsStop has frozen just now, and what boundsTell has still to tell.
// Names of projects and sessions, counts and sizes: no command line, environment or path is written or logged.
export const boundsWatch = {
  EVERY_MS: 2000, SLOW_EVERY_MS: 5000, SLOW_MS: 50, PACE_MS: 60000, ROOTS_MS: 60000, SAVED_MS: 10000, LINES_MS: 30 * 86400000,
  READ_MS: 1000, READS: 2, STATS: 100, AGAIN: 15, TEXT_MAX: 262144, FIRST_MS: 5000, HELD: 4000, OWED: 10000,
  // /proc/<pid>/stat's text, or null. mark changes when the process runs another program.
  stat(pid, text) {
    const end = text?.lastIndexOf(')') ?? -1;
    if (end < 0) return null;
    const f = text.slice(end + 2).split(' ');
    return { pid, ppid: Number(f[1]), sid: Number(f[3]), start: Number(f[19]), pages: Number(f[21]), used: Number(f[11]) + Number(f[12]), ended: f[0] === 'Z' || f[0] === 'X', halted: f[0] === 'T', mark: `${f[19]} ${f[25]} ${f[45]} ${f[47]} ${text.slice(0, end)}` };
  },
  // Gives read(), a table of processes as sessionBounds.owner and sessionJobs.list take it, or null where there is no
  // /proc. Every stat is read first and only then a command line or an environment, as session-jobs@1 asks. What a
  // process runs is remembered until its mark changes; its folder and its shared memory are read again every 15 looks. So is
  // one that has ended, or at once when a new process names it as its parent. The files that can hang (of a process whose
  // memory is locked) are read async, two at most, in the hub's budget of file threads: what doesn't answer in a second is
  // unread at this look, or as it was. spent(f) runs f, which may give a promise, and counts the processor time it took.
  // Each stat stays open between looks, 4,000 at most, which halves its cost: one of a process that has ended reads no more,
  // also when its id is another's by now. read.end() closes them. read.used(pid) is the processor time a process has used in
  // all, in ticks, as this last had it.
  reader(proc, { io = fs, share = boxHealthIo, full = boxHealthIoFull } = {}) {
    const W = boundsWatch, out = new Set(), spare = [], open = new Map(), small = Buffer.allocUnsafe(4096);
    let known = new Map(), looks = 0, size = null;
    const from = (fd) => small.toString('utf8', 0, io.readSync(fd, small, 0, small.length, 0));
    const text = (pid, name, keep = false) => {
      let fd = null, got = null;
      try { fd = io.openSync(`${proc}/${pid}/${name}`, 'r'); got = from(fd); } catch {}
      if (keep && got !== null && open.size < W.HELD) open.set(String(pid), fd); else if (fd !== null) io.closeSync(fd);
      return got;
    };
    const drop = (n) => { io.closeSync(open.get(n)); open.delete(n); };
    const stat = (pid) => {
      const n = String(pid);
      if (open.has(n)) { try { return from(open.get(n)); } catch { drop(n); } }
      return text(n, 'stat', true);
    };
    // a row as it was while its text is the same, as most are
    const row = (pid, n = pid) => { const t = stat(n), had = known.get(pid)?.row; if (t !== null && had?.text === t) return had; const p = W.stat(pid, t); if (p) p.text = t; return p; };
    const folder = (pid) => { try { return io.readlinkSync(`${proc}/${pid}/cwd`); } catch { return null; } };
    const slow = (pid, name) => new Promise((done) => {
      io.open(`${proc}/${pid}/${name}`, 'r', (e, fd) => {
        if (e) return done(null);
        const b = spare.pop() ?? Buffer.allocUnsafe(W.TEXT_MAX);
        io.read(fd, b, 0, name === 'cmdline' ? MEMORY_CMDLINE_MAX : b.length, 0, (e2, n) => { const got = e2 ? null : b.toString('utf8', 0, n); spare.push(b); try { io.closeSync(fd); } catch {} done(got); });
      });
    });
    const learn = async (p, x) => {
      const words = await slow(p.pid, 'cmdline'), env = await slow(p.pid, 'environ');
      x.words = words ? memoryWords(words) : null;
      x.env = env === null ? null : sessionBounds.env(env);
      x.cwd = folder(p.pid);
      x.unread = x.words?.length && x.env ? 0 : x.unread + 1;
    };
    const read = async (spent = (f) => f()) => {
      const procs = [], next = new Map(), ask = [];
      let names = null;
      try { names = io.readdirSync(proc).filter((n) => /^\d+$/.test(n)); } catch { return null; }
      looks++;
      if (open.size) { const there = new Set(names); for (const n of [...open.keys()]) if (!there.has(n)) drop(n); }
      size ??= memoryPageSize(Number(text('self', 'statm')?.split(' ')[1]), process.memoryUsage.rss());
      for (let i = 0; i < names.length; i += W.STATS) {
        if (i) await new Promise((r) => setImmediate(r));
        spent(() => { for (const n of names.slice(i, i + W.STATS)) { const pid = Number(n), had = known.get(pid); const p = had?.ended && (looks + pid) % W.AGAIN ? had.ended : row(pid, n); if (p) procs.push(p); } });
      }
      if (!procs.length) return null;
      spent(() => {
        // The parent of one first seen, as it is by now: it may have become a tmux after its stat was read, or have ended
        // looks ago and its id be another's.
        const at = new Map(procs.map((p, i) => [p.pid, i])), isNew = (p) => known.get(p.pid)?.start !== p.start;
        const parents = new Set(procs.filter(isNew).map((p) => p.ppid));
        for (const pid of parents) {
          const i = at.get(pid), now = i === undefined ? null : row(pid);
          if (!now) continue;
          if (isNew(now)) parents.add(now.ppid);
          procs[i] = now;
        }
        for (const p of procs) {
          const had = known.get(p.pid), old = had?.start === p.start ? had : null, turn = (looks + p.pid) % W.AGAIN === 0;
          const x = old ?? { start: p.start, mark: null, words: null, env: null, cwd: null, memory: null, pages: null, unread: 0 };
          x.row = p;
          next.set(p.pid, x);
          if (p.ended) { Object.assign(x, { words: null, memory: 0, ended: p }); continue; }
          if (x.pages !== p.pages || turn) {
            const [, all, common] = (text(p.pid, 'statm') ?? '').split(' ').map(Number);
            x.memory = Number.isFinite(all - common) ? Math.max(0, all - common) * size : null;
            x.pages = p.pages;
          }
          if (turn) x.cwd = folder(p.pid);
          if (x.mark !== p.mark || (x.unread > 0 && x.unread < 3)) ask.push(p);
          // another program since: what was known is the last one's
          if (x.mark !== null && x.mark !== p.mark) Object.assign(x, { words: null, env: null, unread: 0 });
        }
        // those never read come first
        ask.sort((a, b) => (next.get(a.pid).mark === null ? 0 : 1) - (next.get(b.pid).mark === null ? 0 : 1));
      });
      known = next;
      const until = performance.now() + W.READ_MS;
      const reads = async () => {
        while (ask.length && performance.now() < until) {
          const p = ask[0], x = next.get(p.pid), key = `${proc}/${p.pid}/cmdline`;
          if (out.has(key)) { ask.shift(); continue; }
          const got = out.size < W.READS ? share(key, () => learn(p, x)) : null;
          // the reads that may be out are, the watch's or the hub's, for now; or another reader of the hub has this very
          // file, which is then left for the next look, or one that never answers would keep all the rest from being read
          if (!got) { if (out.size >= W.READS || full()) await new Promise((r) => setTimeout(r, 20)); else ask.shift(); continue; }
          ask.shift(); out.add(key);
          try { await got; x.mark = p.mark; } finally { out.delete(key); }
        }
      };
      let late;
      await spent(() => Promise.race([Promise.all([reads(), reads()]), new Promise((r) => { late = setTimeout(r, W.READ_MS); })]));
      clearTimeout(late);
      return procs.map(({ pid, ppid, sid, start }) => { const { mark, words, env, cwd, memory } = next.get(pid); return { pid, ppid, sid, start, mark, words, env, cwd, memory }; });
    };
    read.used = (pid) => known.get(pid)?.row.used;
    read.end = () => { for (const n of [...open.keys()]) drop(n); };
    return read;
  },
  // The agents of the projects' sessions in procs, and whether one that runs isn't in it: the table is then read again.
  // agentRecord.live is asked with what is under a project's recorded agents alone, all that it can answer from: it goes
  // through all it is given for each of them.
  agents(roots, procs, start) {
    const at = new Map(procs.map((p) => [p.pid, p])), given = [];
    let missing = false, under = null;
    for (const { root } of roots) {
      const run = path.join(root, 'docs', 'devteam', 'run');
      let files = [];
      try { files = fs.readdirSync(agentRecord.dir(run)); } catch { continue; }
      if (!files.length) continue;
      const own = new Set();
      for (const f of files) {
        const [, , pid, t] = agentRecord.name.exec(f) ?? [], p = at.get(Number(pid));
        if (p && String(p.start) === t) own.add(p);
        else if (pid && !p && !missing) missing = start(pid) === Number(t);
      }
      if (!own.size) continue;
      if (!under) { under = new Map(); for (const p of procs) { const u = under.get(p.ppid); if (u) u.push(p); else under.set(p.ppid, [p]); } }
      for (const p of own) for (const c of under.get(p.pid) ?? []) own.add(c);
      given.push(...agentRecord.live(run, [...own]));
    }
    return { given, missing };
  },
  // What session s is over of bounds b: [{ over, used, bound, groups, why }]. groups are the jobs to stop, the largest first
  // until it is under, or all of a check. What is unproven is taken off first (session-jobs@1, 4). why is there when
  // no job is to be stopped. Where the agent is over by itself its jobs are held against the bound without it. led is boundsStop.led's.
  over(s, b, led) {
    const { job, stopAt } = sessionBounds.kinds.find((k) => k.kind === s.kind);
    if (b.off || (s.processes <= b.processes && s.memory <= b.memory)) return [];
    const groups = job ? boundsStop.groups(s, led) : [];
    const taken = new Set(); // what the one bound takes, the other has no need to make up for
    return ['processes', 'memory'].flatMap((over) => {
      const jobs = groups.reduce((n, g) => n + g[over], 0), own = s[over] - s.unproven[over] - jobs, bound = b[over], most = (stopAt ?? 1) * bound, used = own > most ? jobs : own + jobs;
      if (used > most) for (const g of groups.sort((x, y) => y[over] - x[over])) if (g[over] && (job === 'whole' || used - [...taken].reduce((n, x) => n + x[over], 0) > (own > bound && own <= most ? most : bound))) taken.add(g);
      return used > most && taken.size ? [{ over, used, bound, groups: [...taken] }] : s[over] > most ? [{ over, used: s[over], bound, groups: [], why: !job ? 'kind' : own > most ? 'agent' : 'unproven' }] : [];
    });
  },
  // bounds.jsonl's text without what is over 30 days old, but for a session's that is held. Bounds turned off hold no one
  // for now, and end no hold: its lines stay.
  trim(text, now) {
    const rows = text.split('\n').flatMap((l) => { let o = null; try { o = JSON.parse(l); } catch {} return memoryIsMap(o) && memoryAtOk(o.at) ? [{ l, o, old: Date.parse(o.at) < now - boundsWatch.LINES_MS }] : []; });
    const stops = new Map();
    for (const l of sessionBounds.read(text).lines) if (l.type === 'stop') stops.set(l.session, [...(stops.get(l.session) ?? []), l]);
    const held = new Set([...stops].filter(([id, own]) => sessionBounds.held({ id, kind: own[0].kind }, { stops: own, now }).held).map(([id]) => id));
    return rows.filter(({ o, old }) => !old || held.has(o.session)).map(({ l }) => `${l}\n`).join('');
  },
  // A file replaced whole: a kill at any moment leaves the old one or the new one.
  async replace(file, text) {
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    try { await fs.promises.writeFile(`${file}.tmp`, text); await fs.promises.rename(`${file}.tmp`, file); } catch (e) { await fs.promises.unlink(`${file}.tmp`).catch(() => {}); throw e; }
  },
  // Starts it: { stop }, which is for good. say logs a line once. One look at a time, each a pace after the last one began,
  // or at once when that took longer; what is written never holds up a look. A minute of looks that take over 50 ms of
  // processor time on average makes the pace 5 seconds, and one that doesn't makes it 2 again.
  start(say, scan, { proc = process.env.DEVTEAM_PROC ?? '/proc', dir = path.dirname(memoryFile()), now = Date.now, read = boundsWatch.reader(proc), every = boundsWatch.EVERY_MS, slowEvery = boundsWatch.SLOW_EVERY_MS, machine = machineMemory, paceMs = boundsWatch.PACE_MS, temp, tmp, walk, stop = boundsStop.start(say, { proc, file: path.join(dir, 'bounds-frozen.json') }), tell = boundsTell.start(say, { file: path.join(dir, 'bounds-tell.json') }) } = {}) {
    const W = boundsWatch, file = path.join(dir, 'bounds.jsonl'), lookFile = path.join(dir, 'bounds-look.json');
    const hourOf = (t) => `${new Date(t).toISOString().slice(0, 13)}:00:00Z`;
    let stopped = false, looking = false, timer = null, pace = every, told = false, roots = [], limit = null, rootsAt = -Infinity, asking = null;
    let last = { owners: new Map(), parts: new Map() }, hour = null, peaks = new Map(), saved = -Infinity, saving = false, trimmed = null, before = null, owed = [];
    let disk = Promise.resolve(), cost = 0, minute = { from: performance.now(), sum: 0, n: 0 };
    // stops: the lines of stops; wins: Map(session id → { at, overs }), the 10 minutes from a counted one
    let stops = [], doubt = new Set(), lefts = new Map();
    const wins = new Map(), files = boundsTemp.start(say, { proc, temp, tmp, walk });
    const onDisk = (job) => (disk = disk.then(() => (stopped ? undefined : job())).catch((e) => say(`the watch: ${e?.message ?? String(e)}`)));
    // what else the hub does while a look waits for its reads counts too: a look never seems cheaper than it is.
    // A walk's thread has its own time, which holds up nothing: that is taken off.
    const spent = (f) => {
      const c = process.cpuUsage(), w = files.walked(), add = () => { const u = process.cpuUsage(c); cost += Math.max(0, (u.user + u.system) / 1000 - (files.walked() - w)); };
      let r;
      try { r = f(); } finally { if (typeof r?.then !== 'function') add(); }
      return typeof r?.then === 'function' ? r.finally(add) : r;
    };
    const win = (id, t) => { if (!(Math.abs(t - wins.get(id)?.at) < sessionBounds.ONE_STOP_MS)) wins.set(id, { at: t, overs: new Set() }); return wins.get(id).overs; };
    const text = async (f) => { try { return await fs.promises.readFile(f, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
    // lines that could not be written are tried again at the next look, the last 10,000 of them
    const append = (lines) => {
      owed = [...owed, ...lines].slice(-W.OWED);
      onDisk(async () => { const now1 = owed; if (now1.length) { await memoryAppend(file, now1.map((l) => JSON.stringify(l)).join('\n')); owed = owed.filter((l) => !now1.includes(l)); } });
    };
    const trim = (t) => { trimmed = t; onDisk(async () => { const was = await text(file); if (was === null) return; const kept = W.trim(was, t); if (kept !== was) await W.replace(file, kept); }); };
    const know = async () => {
      let scanned = [];
      try { scanned = await scan(); } catch {}
      roots = (await memoryRoots(scanned)).roots;
      limit = machine()?.max ?? null;
    };
    // what a hub before this one stopped, for what belongs to the same 10 minutes and for the count; and the hour it was in:
    // gone on with, or written if it is over and that hub didn't
    const resume = async () => {
      // a file that can't be read is said, and costs neither the hour nor the look
      const written = await text(file).catch((e) => { say(`the watch: ${e?.message ?? String(e)}`); return undefined; }), lines = sessionBounds.read(written ?? null).lines;
      stops = lines.filter((l) => l.type === 'stop' && l.over && !l.dry);
      for (const l of stops) win(l.session, Date.parse(l.at)).add(l.over);
      let o = null;
      try { o = JSON.parse(await text(lookFile)); } catch {}
      if (!memoryIsMap(o) || o.v !== 1 || !memoryAtOk(o.hour) || !Array.isArray(o.peaks)) return;
      if (memoryAtOk(o.at) && Array.isArray(o.sessions)) before = { at: o.at, sessions: o.sessions.filter((s) => typeof s?.session === 'string' && Number.isFinite(s.share)).map(({ session, share }) => ({ session, share })) };
      const was = sessionBounds.read(o.peaks.map((l) => JSON.stringify(l)).join('\n')).lines.filter((l) => l.type === 'peak' && l.at === o.hour && isCount(l.processes) && isCount(l.memory));
      if (o.hour >= hourOf(now())) { hour = o.hour; peaks = new Map(was.map((l) => [l.session, l])); return; }
      if (written === undefined) return;
      const have = new Set(lines.filter((l) => l.type === 'peak' && l.at === o.hour).map((l) => l.session));
      const left = was.filter((l) => !have.has(l.session));
      if (left.length) append(left);
    };
    // sessions of one whole look, or null: a table with a process id twice says nothing, its owners neither
    const judge = async (spent) => {
      for (let n = 0; n < 2; n++) {
        const procs = await read(spent);
        if (!procs) return null;
        const got = spent(() => {
          const { given, missing } = W.agents(roots, procs, (pid) => { try { return W.stat(pid, fs.readFileSync(`${proc}/${pid}/stat`, 'utf8'))?.start; } catch { return null; } });
          if (missing && !n) return null;
          try {
            const owners = sessionBounds.owner(procs, { roots, before: last.owners, agents: given });
            stop.track(procs);
            const l = sessionJobs.list(procs, owners, { before: last.parts });
            return { procs, owners, table: new Map(procs.map((p) => [p.pid, p])), led: boundsStop.led(procs, l, last.led), ...l };
          } catch (e) { if (n) say(`the watch: a look is left out: ${e.message}`); return null; }
        });
        if (got) return got;
      }
      return undefined;
    };
    // Stops what is over, tells whose it is, and gives the lines of it. named is each session's line, with its name when that may be written.
    const act = async (got, b, t, named) => {
      const lines = [], todo = [...got.sessions.values()].map((s) => [s, W.over(s, b, got.led)]), groups = new Map(), rootOf = (s) => [...got.owners.values()].find((e) => e.id === s.id).root, was = doubt, had = lefts; doubt = new Set(); lefts = new Map();
      for (const [s, rows] of todo) {
        // told when it is so at two looks in a row: a process that is just ending has no command line, and is no job for a moment
        for (const o of rows) if (o.why) { const k = `${s.id} ${o.over}`; doubt.add(k); if (was.has(k)) tell.once(rootOf(s), k, boundsTell.text(named.get(s.id), o)); }
        if (rows.some((o) => o.groups.length)) groups.set(s.id, [...new Set(rows.flatMap((o) => o.groups))]);
      }
      if (!groups.size) return lines;
      const ended = await stop.run(got, groups, { again: async () => { const l = await judge((f) => f()); if (l) last = { ...last, ...l }; return l; } });
      for (const [s, rows] of todo) {
        const e = ended.get(s.id); if (!e && groups.has(s.id)) { const n = (had.get(s.id) ?? 0) + 1, say1 = (why) => boundsTell.text(named.get(s.id), { ...rows.find((o) => o.groups.length), why }); lefts.set(s.id, n); tell.once(undefined, `${s.id} left`, say1('left')); if (n >= boundsTell.STUCK) tell.once(rootOf(s), `${s.id} stuck`, say1('stuck')); }
        for (const o of e ? rows.filter((x) => x.groups.length) : []) {
          const overs = win(s.id, t), first = !overs.size; if (overs.has(o.over)) continue;
          const l = sessionBounds.line({ type: 'stop', at: new Date(t).toISOString(), session: s.id, kind: s.kind, name: s.name, over: o.over, used: o.used, bound: o.bound, ...e }, { roots });
          overs.add(o.over); lines.push(l); stops = [...stops.filter((x) => Math.abs(t - Date.parse(x.at)) <= 2 * sessionBounds.WITHIN_MS), l];
          const n = sessionBounds.held(s, { stops, now: t }), may = sessionBounds.kinds.find((k) => k.kind === s.kind).held;
          if (first) tell.add(rootOf(s), boundsTell.text(l, o, e.processes, { count: n.count, of: may ? n.of : null }));
        }
      }
      return lines;
    };
    const look = async (t) => {
      if (performance.now() - rootsAt >= W.ROOTS_MS && !asking) { rootsAt = performance.now(); asking = know().catch((e) => say(`the watch: ${e?.message ?? String(e)}`)).finally(() => { asking = null; }); }
      if (!last.at && asking) {
        let late;
        const known = await Promise.race([asking.then(() => true), new Promise((r) => { late = setTimeout(r, W.FIRST_MS, false); })]);
        clearTimeout(late);
        if (!known) say('the watch: the projects are not known yet, so no session of theirs is counted until they are');
      }
      cost = 0;
      stop.wake();
      const got = await judge(spent);
      if (stopped || got === undefined) return;
      // one listing that failed (no file handle left) is no machine without /proc, also when it is the first
      if (got === null && (last.at || fs.existsSync(path.join(proc, 'self')))) return say('the watch: the processes could not be read at one look');
      if (got === null) { say('the watch: no process can be read here (no /proc), so no session is counted and no bound is enforced'); stopped = true; return; }
      const gap = Math.max(0, t - (last.at ?? t));
      last = { owners: got.owners, parts: got.parts, led: got.led, at: t };
      const b = sessionBounds.bounds(await text(path.join(dir, 'bounds.json')).catch(() => ''), { memory: limit });
      if (stopped) return;
      const held = spent(() => { try { return files.look(got.procs, got.owners, got.sessions, roots, read.used); } catch (e) { say(`the watch: the temp files are left out of a look: ${e?.code ?? e?.name ?? 'Error'}`); return new Map(); } });
      const iso = new Date(t).toISOString();
      const lines = [];
      // a clock set back goes on with the hour it was in: no hour is written twice
      if (hour === null || hourOf(t) > hour) { lines.push(...peaks.values()); peaks = new Map(); hour = hourOf(t); }
      const sessions = spent(() => [...got.sessions.values()].map((s) => {
        let p = peaks.get(s.id);
        if (!p) peaks.set(s.id, p = sessionBounds.line({ type: 'peak', at: hour, session: s.id, kind: s.kind, name: s.name, processes: 0, memory: 0 }, { roots }));
        p.processes = Math.max(p.processes, s.processes); p.memory = Math.max(p.memory, s.memory);
        const { part = [], ...disk } = held.get(s.id) ?? {}, unmeasured = part.filter((k) => disk[k] <= b[k]);
        for (const [k, v] of Object.entries(disk)) p[k] = Math.max(p[k] ?? 0, v);
        const { session, kind, project, name } = p;
        return { session, kind, project, name, processes: s.processes, memory: s.memory, unproven: s.unproven, ...disk, ...(unmeasured.length ? { unmeasured } : {}), share: Math.max(s.processes / b.processes, s.memory / b.memory, ...Object.entries(disk).map(([k, v]) => v / b[k])) };
      }));
      for (const [k, x] of wins) if (Math.abs(t - x.at) >= sessionBounds.ONE_STOP_MS) wins.delete(k);
      lines.push(...await act(got, b, t, new Map([...got.sessions.keys()].map((id) => [id, peaks.get(id)]))).catch((e) => { say(`the watch: a stop broke off: ${e?.code ?? e?.name}`); return []; }));
      tell.look(roots).catch((e) => say(`the watch: ${e?.code ?? e?.name}`));
      if (lines.length || owed.length) append(lines);
      if (trimmed === null || t - trimmed >= MEMORY_DAY) trim(t);
      // kept on disk when the next look, 3 seconds late, would be too late for it
      if (!saving && (lines.length || t - saved + Math.max(gap, pace) + 3000 > W.SAVED_MS || t < saved)) {
        saving = true;
        const body = JSON.stringify({ v: 1, at: iso, every: pace, ...(b.off ? { off: true } : {}), sessions, hour, peaks: [...peaks.values()], ...(before ? { before } : {}) });
        onDisk(async () => { await W.replace(lookFile, body); saved = t; }).finally(() => { saving = false; });
      }
      minute.sum += cost; minute.n++;
      if (performance.now() - minute.from >= paceMs) {
        const ms = minute.sum / minute.n;
        pace = ms > W.SLOW_MS ? slowEvery : every;
        if (ms > W.SLOW_MS && !told) { told = true; say(`the watch: a look takes ${Math.round(ms)} ms of processor time, over ${W.SLOW_MS}: it looks every ${slowEvery / 1000} seconds while that is so`); }
        minute = { from: performance.now(), sum: 0, n: 0 };
      }
    };
    const go = async () => {
      const began = performance.now();
      looking = true;
      try { await look(now()); } catch (e) { say(`the watch: ${e?.message ?? String(e)}`); }
      looking = false;
      if (stopped) read.end?.();
      else { timer = setTimeout(go, Math.max(0, began + pace - performance.now())); timer.unref?.(); }
    };
    resume().catch((e) => say(`the watch: ${e?.message ?? String(e)}`)).then(() => { if (!stopped) return go(); });
    return { stop() { stopped = true; files.stop(); clearTimeout(timer); if (!looking) read.end?.(); } };
  },
};
// machine memory --bounds [<name>=<value> | <name>=default | off | on …] [--json]: what one session may use on this
// machine (session-bounds@1), what the watch wrote beside it, and the one way to change it. A change is the operator's
// or the owner's, from a shell of their own, and no session's; the watch reads the file again at each look. The holds
// are worked out from the stops alone: nothing writes a clear or a start yet.
export const boundsCommand = {
  NAMES: ['processes', 'memory', 'temp', 'tmp'], LATE_MS: 30000,
  FORM: '--bounds takes processes=<a whole number above 0>, memory=<size>, temp=<size> or tmp=<size> (a size is 1MB or more, as 512MB or 16GB), <name>=default, off or on',
  // what the words of a change ask for: { set: Map(key → value, or null for the default) }, or { error }
  parse(words) {
    const set = new Map();
    for (const w of words) {
      const wrong = (why) => ({ error: `${boundsCommand.FORM}; ${why} ${JSON.stringify(w)}` });
      const at = w.indexOf('='), name = at < 0 ? w : w.slice(0, at), value = at < 0 ? null : w.slice(at + 1);
      let key = name, v = null;
      if (value === null && ['off', 'on'].includes(name)) { key = 'off'; v = name === 'off' ? true : null; }
      else if (value === null || !boundsCommand.NAMES.includes(name)) return wrong('not');
      else if (value !== 'default') {
        const size = /^(\d+(?:\.\d+)?)(MB|GB)$/i.exec(value);
        v = name === 'processes' ? (/^\d+$/.test(value) ? Number(value) : 0) : size ? Math.floor(Number(size[1]) * (size[2].toUpperCase() === 'GB' ? MEMORY_GIB : 2 ** 20)) : 0;
        if (!isBytes(v) || v < (name === 'processes' ? 1 : 2 ** 20)) return wrong('not');
      }
      if (set.has(key)) return wrong(`${key === 'off' ? 'off or on' : key} is there twice, the second time as`);
      set.set(key, v);
    }
    return { set };
  },
  // refuses a change from any session: by its role, its other markers, its worktree, or the supervisor's pane
  mayChange() {
    const what = 'memory --bounds', marker = ['DEVTEAM_THREAD', 'DEVTEAM_RECURRING'].find((k) => process.env[k] !== undefined);
    machineSpeaker(what);
    if (marker) die(`machine ${what}: the operator's or the owner's, not from a session (${marker} is set)`);
    // ownerWriter refuses every role, so the operator's is off while it asks: the folder and the pane count for it too
    const role = process.env.DEVTEAM_ROLE;
    if (role === 'operator') delete process.env.DEVTEAM_ROLE;
    ownerWriter('the bounds are changed by the operator, or by the owner in their own terminal');
    if (role === 'operator') process.env.DEVTEAM_ROLE = role;
  },
  // the file with the change made, whole or not at all: null, or why nothing was changed. What the change doesn't name stays.
  write(file, set) {
    if (!fs.existsSync(path.dirname(file))) return `no ${path.dirname(file)}: the hub on ${HUB_PORT} makes it when it first runs here, and until then nothing reads a bound`;
    const locked = () => withLock(file, () => {
      const { text, problem } = boundsCommand.text(file);
      if (problem) return `${file} ${problem}`;
      let o;
      try { o = JSON.parse(text); } catch {}
      if (memoryIsMap(o) && o.v > sessionBounds.v) return `${file} is a newer kit's (v ${o.v}): change it with that one`;
      if (!memoryIsMap(o) || o.v !== sessionBounds.v) o = { v: sessionBounds.v };
      for (const [k, v] of set) if (v === null) delete o[k]; else o[k] = v;
      const tmp = `${file}.${process.pid}.tmp`;
      try { fs.writeFileSync(tmp, `${JSON.stringify(o)}\n`); fs.renameSync(tmp, file); } catch (e) { fs.rmSync(tmp, { force: true }); return `${file} can't be written (${e.code})`; }
      return null;
    });
    try { return locked(); } catch (e) { return `${file} can't be locked (${e.code})`; }
  },
  // a file's text, null when there is none; problem says why it can't be read
  text(file) {
    try { return { text: fs.readFileSync(file, 'utf8'), problem: null }; } catch (e) { return { text: null, problem: e.code === 'ENOENT' ? null : `can't be read (${e.code})` }; }
  },
  // all that the command shows, as --json gives it
  view(dir, now) {
    const B = sessionBounds, C = boundsCommand, own = C.text(path.join(dir, 'bounds.json')), past = C.text(path.join(dir, 'bounds.jsonl')), seen = C.text(path.join(dir, 'bounds-look.json'));
    const machine = { memory: machineMemory()?.max ?? null }, only = (b) => Object.fromEntries(C.NAMES.map((k) => [k, b[k]]));
    const b = B.bounds(own.text, machine), { lines, skipped } = B.read(past.text), stops = lines.filter((l) => l.type === 'stop');
    let look = null;
    try { look = JSON.parse(seen.text); } catch {}
    if (!memoryIsMap(look) || look.v !== 1 || !memoryAtOk(look.at)) { look = null; if (seen.text !== null) seen.problem = 'is damaged, or another kit\'s'; }
    const who = ({ session, kind, project, name }) => ({ session, kind, project, name });
    // the hour that isn't over yet is in the last look alone
    const hour = B.read((Array.isArray(look?.peaks) ? look.peaks : []).map((l) => JSON.stringify(l)).join('\n')).lines, peaks = new Map();
    for (const l of [...lines, ...hour]) {
      // a held session's lines are kept for longer
      if (l.type !== 'peak' || now - Date.parse(l.at) > boundsWatch.LINES_MS) continue;
      const p = peaks.get(l.session) ?? who(l);
      for (const k of C.NAMES) if (isBytes(l[k])) p[k] = Math.max(p[k] ?? 0, l[k]);
      peaks.set(l.session, p);
    }
    const share = (p) => Math.max(...C.NAMES.map((k) => (p[k] ?? 0) / b[k]));
    return {
      v: 1, off: b.off, bounds: only(b), defaults: only(B.bounds(null, machine)), set: b.set.filter((k) => C.NAMES.includes(k)),
      problems: [own.problem ? `the bounds file ${own.problem}: the defaults apply` : b.problem, past.problem && `the stops file ${past.problem}`, seen.problem && `the watch's last look ${seen.problem}`, skipped ? `${memoryPlural(skipped, 'line')} of the stops file skipped` : null].filter(Boolean),
      stops: past.problem ? null : stops.filter((l) => now - Date.parse(l.at) <= MEMORY_DAY),
      held: past.problem ? null : [...new Map(stops.map((l) => [l.session, l])).values()].map((l) => ({ ...who(l), ...B.held({ id: l.session, kind: l.kind }, { stops, now, off: b.off }) })).filter((h) => h.held),
      peaks: past.problem ? null : [...peaks.values()].sort((x, y) => share(y) - share(x)),
      watch: look ? { at: look.at, every: look.every, looking: Math.abs(now - Date.parse(look.at)) <= C.LATE_MS } : seen.problem ? { at: null } : null,
    };
  },
  size: (b) => (b < MEMORY_GIB ? `${Number((b / 2 ** 20).toFixed(1))} MB` : `${Number((b / MEMORY_GIB).toFixed(2))} GB`),
  lines(v, now) {
    const { NAMES, size } = boundsCommand, as = (k, n) => (k === 'processes' ? String(n) : size(n)), count = (n) => (n === 1 ? '1 process' : `${n} processes`);
    const what = { processes: 'processes', memory: 'memory', temp: 'temp files', tmp: 'files in /tmp' }, who = (l) => `${l.kind} ${l.name ?? l.session}${l.project ? ` of ${l.project}` : ''}`;
    const list = (title, rows, row) => (rows?.length ? [`${title}:`, ...rows.map((r) => `  ${row(r)}`)] : [`${title}: ${rows ? 'none' : 'not known'}`]);
    const stop = (l) => {
      const k = l.over ?? l.mark, over = l.over ? 'its bound' : "the machine's mark";
      return `${memoryWhen(l.at)} ${who(l)}: ${what[k] ?? k}${l.used === undefined ? '' : ` ${as(k, l.used)}`}, over ${over}${l.bound === undefined ? '' : ` of ${as(k, l.bound)}`}; ${l.dry ? 'a job would have been stopped, and nothing was' : 'a job was stopped'}${l.processes === undefined ? '' : ` (${count(l.processes)})`}`;
    };
    const ago = v.watch && Math.round(Math.abs(now - Date.parse(v.watch.at)) / 1000);
    return [
      ...(v.off ? ['BOUNDS ARE OFF: no job is stopped and no session is held, until machine memory --bounds on'] : []),
      ...v.problems,
      'what one session may use:',
      ...NAMES.map((k) => `  ${k} ${as(k, v.bounds[k])} (${v.set.includes(k) ? `set here; the default is ${as(k, v.defaults[k])}` : 'the default'})`),
      ...list('stops in the last day', v.stops, stop),
      ...list('held sessions', v.held, (h) => `${who(h)}: ${sessionBounds.STOPS} stops within 6 hours`),
      ...list(`each session's highest peak in the last 30 days${v.peaks && v.watch && !v.watch.at ? ", this hour's not known" : ''}`, v.peaks, (p) => `${who(p)}: ${NAMES.filter((k) => p[k] !== undefined).map((k) => (k === 'processes' ? count(p[k]) : `${what[k]} ${size(p[k])}`)).join(', ')}`),
      !v.watch ? `the watch has not looked here: no hub on ${HUB_PORT} has run on this machine with a kit that has it, or it can't read processes`
        : !v.watch.at ? 'when the watch last looked is not known'
        : v.watch.looking ? `the watch last looked at ${memoryWhen(v.watch.at)}, ${memoryPlural(ago, 'second')} ago`
          : `the watch is not looking: its last look was at ${memoryWhen(v.watch.at)}; no bound counts until the hub on ${HUB_PORT} runs`,
    ];
  },
  run() {
    const C = boundsCommand, dir = path.dirname(memoryFile()), words = argv.slice(1).filter((a) => a !== '--bounds' && a !== '--json').map((a) => a.replace(/^--bounds=/, ''));
    if (words.length) {
      C.mayChange();
      const { set, error } = C.parse(words);
      if (error) die(`${error}; nothing was changed`, 2);
      const why = C.write(path.join(dir, 'bounds.json'), set);
      if (why) die(`${why}; nothing was changed`);
    }
    const now = Date.now(), v = C.view(dir, now);
    if (flags.json) return out(JSON.stringify(v, null, 2));
    if (words.length) out('changed; the watch goes by it from its next look');
    out(C.lines(v, now).join('\n'));
  },
};
// What stops a job for the watch: freezes it from its top down, looks again for what it started meanwhile, and only then
// ends it. Which processes are a job is session-jobs@1's word alone, asked anew at every pass.
export const boundsStop = {
  PASSES: 5, ASK_MS: 2000,
  key: (p) => `${p.pid} ${p.start}`,
  // Which job each process was in when it was first in one: Map(key → the key of that job's first process). before is what
  // this gave at the look before; a process that is still there keeps its own, but for a job in which an agent stands by now.
  led(procs, { sessions, parts }, before = new Map()) {
    const off = new Set(), met = new Set(); for (let x of parts.values()) if (x.agent) for (; x && !met.has(x); x = parts.get(x.up?.pid)) { met.add(x); off.add(before.get(boundsStop.key(x))); }
    const at = new Map(procs.map((p) => boundsStop.key(p)).filter((k) => before.has(k) && !off.has(before.get(k))).map((k) => [k, before.get(k)]));
    for (const { pids } of [...sessions.values()].flatMap((s) => s.jobs)) { const keys = pids.map(boundsStop.key), one = at.get(keys.find((k) => at.has(k))) ?? keys[0]; for (const k of keys) if (!at.has(k)) at.set(k, one); }
    return at;
  },
  // The jobs of a session as whoever stops them takes them: those that were one job at an earlier look still are. So what a
  // job left behind when a part of it ended goes with it, and counts with it. [{ pids, processes, memory, leads }], a parent before its children.
  groups(s, led) {
    const at = new Map(), all = new Set();
    for (const j of s.jobs) {
      const g = { pids: j.pids, processes: j.processes, memory: j.memory, leads: new Set(j.pids.map((p) => led.get(boundsStop.key(p)))) };
      for (const o of new Set([...g.leads].map((l) => at.get(l)).filter(Boolean))) { // each group that has a label of this one's
        g.pids = [...o.pids, ...g.pids]; g.processes += o.processes; g.memory += o.memory; g.leads = new Set([...o.leads, ...g.leads]); all.delete(o);
      }
      all.add(g); for (const l of g.leads) at.set(l, g);
    }
    return [...all];
  },
  // { track, wake, run }. file holds what is frozen, written before it is; it is there only while something may be.
  // In a test (DEVTEAM_TEST, or a root is named) only what stands under process DEVTEAM_TEST_BOUNDS_ROOT is signalled, or stood
  // there at an earlier look (track): with no root, nothing. Over another /proc than the machine's only the kill that is given is used.
  start(say, { proc = '/proc', file, kill = proc === '/proc' ? (pid, sig) => process.kill(pid, sig) : () => { throw Object.assign(new Error('not here'), { code: 'ESRCH' }); }, env = process.env, askMs = boundsStop.ASK_MS } = {}) {
    const S = boundsStop, { key } = S, root = Number(env.DEVTEAM_TEST_BOUNDS_ROOT) || null, testing = !!(env.DEVTEAM_TEST || env.DEVTEAM_TEST_BOUNDS_ROOT); let seen = new Map(), unread = false;
    // null for one that has gone; { blind } where that can't be told (no file handle left), which has no start time and so gets no signal
    const stat = (pid) => { try { return boundsWatch.stat(pid, fs.readFileSync(`${proc}/${pid}/stat`, 'utf8')); } catch (e) { return ['ENOENT', 'ESRCH'].includes(e.code) ? null : { blind: e.code ?? e.name }; } };
    const up = function* (pid, at = stat) { const met = new Set(); for (let p = at(pid); p && p.pid > 1 && !met.has(p.pid); p = at(p.ppid)) { met.add(p.pid); yield p; } };
    const may = (pid, at) => { if (pid <= 1 || pid === process.pid) return false; if (testing) for (const p of up(pid, at)) if (p.ppid === root || seen.get(p.pid) === p.start) return pid !== root; return !testing; };
    const signal = (pid, sig) => { try { kill(pid, sig); return true; } catch (e) { if (e.code !== 'ESRCH') say(`the watch: a process of a job could not be signalled: ${e.code ?? e.name}`); return false; } };
    const track = (procs) => {
      const now = new Map(); if (testing) for (const p of [...procs].sort((a, b) => a.start - b.start || a.pid - b.pid)) if (p.ppid === root || now.get(p.ppid) <= p.start || seen.get(p.pid) === p.start) now.set(p.pid, p.start);
      seen = now;
    };
    const cont = (p) => { const s = stat(p.pid); if (s?.start === p.start && may(p.pid)) signal(p.pid, 'SIGCONT'); return s?.blind; }; // also takes back a SIGSTOP still to come
    const deaf = (why) => { if (why && !unread) say(`the watch: what is frozen can't be read, and is tried again at each look: ${why}`); unread = !!why; };
    const free = (list) => { deaf(list.map(cont).find(Boolean)); if (!unread) try { fs.unlinkSync(file); } catch {} };
    const wake = () => { // at each look: what a hub that was killed in the middle of a stop had frozen
      let text, list = []; try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return deaf(e.code === 'ENOENT' ? null : e.code ?? e.name); }
      try { list = sessionBounds.list(JSON.parse(text).frozen).filter((p) => Number.isSafeInteger(p.pid)); } catch {} free(list);
    };
    // Stops groups, Map(session id → [group]), of look, which is judge's; again() gives the next. In its table each has the mark that
    // its command line was read under. ask: they get a SIGTERM first, and askMs to end by themselves. Gives Map(session id → { processes, bytes }), what was ended.
    const run = async (look, groups, { again, ask = false }) => {
      const held = new Map(), leads = new Map([...groups].map(([id, gs]) => [id, new Set(gs.flatMap((g) => [...g.leads]))])), ended = new Map(), counted = new Set();
      let next = [...groups].flatMap(([id, gs]) => gs.flatMap((g) => g.pids.map((p) => ({ ...p, id })))), noted = !unread, settled = false;
      // Right before a signal: the way up from each agent, and each one's start time. One with another mark than its command
      // line was read under may be a tmux by now: it is left to the next pass, with all under it. Each is read once for the ways
      // up, or a deep job would cost its depth squared, and once more right before its signal.
      const send = (list, sig) => {
        let lost = false; // one on a way up can't be read: an agent may stand there, so nothing is signalled
        const read = new Map(), at = (pid) => { if (!read.has(pid)) read.set(pid, stat(pid)); lost ||= !!read.get(pid)?.blind; return read.get(pid); }, other = (p, s) => s?.start === p.start && s.mark !== (look.table.get(p.pid)?.mark ?? s.mark);
        const kept = new Set(), left = new Map(list.filter((p) => other(p, at(p.pid))).map((p) => [p.pid, true]));
        const under = (pid) => { const way = []; let is = false; for (const p of up(pid, at)) { if (left.has(p.pid)) { is = left.get(p.pid); break; } const y = look.parts.get(p.pid); if (y?.part === 'job' && other(y, p)) { is = true; break; } way.push(p.pid); } for (const x of way) left.set(x, is); return is; };
        for (const x of look.parts.values()) if (x.agent && at(x.pid)?.start === x.start) for (const p of up(x.pid, at)) kept.add(p.pid);
        return list.filter((p) => {
          const s = stat(p.pid);
          return s?.start === p.start && !s.ended && !other(p, s) && !kept.has(p.pid) && !under(p.pid) && !lost && may(p.pid, at) && signal(p.pid, sig);
        });
      };
      const count = (list, at = look) => { for (const p of list) if (!counted.has(key(p))) { const e = ended.get(p.id) ?? { processes: 0, bytes: 0 }; counted.add(key(p)); ended.set(p.id, { processes: e.processes + 1, bytes: e.bytes + (at.table.get(p.pid)?.memory ?? 0) }); } };
      const theirs = () => [...leads].flatMap(([id, own]) => { const s = look.sessions.get(id); return s ? S.groups(s, look.led).filter((g) => [...g.leads].some((x) => own.has(x))).flatMap((g) => g.pids.map((p) => ({ ...p, id }))) : []; });
      const relook = async () => { const l = await again().catch((e) => { say(`the watch: a look during a stop failed: ${e?.code ?? e?.name}`); }); look = l || look; return !!l; };
      const note = () => { try { fs.writeFileSync(`${file}.tmp`, JSON.stringify({ v: 1, frozen: [...held.values(), ...next].map(({ pid, start }) => ({ pid, start })) })); fs.renameSync(`${file}.tmp`, file); return true; } catch (e) { say(`the watch: what is frozen can't be written down, so a job is ended without: ${e.code ?? e.name}`); return false; } };
      try {
        if (ask) { const asked = send(next, 'SIGTERM'), was = look; await new Promise((r) => setTimeout(r, askMs)); count(asked.filter((p) => { const s = stat(p.pid); return !s || s.ended || (s.start && s.start !== p.start); }), was); await relook(); next = theirs(); }
        for (let pass = 1; next.length || !settled; pass++) {
          noted &&= note();
          for (const p of send(next, noted ? 'SIGSTOP' : 'SIGKILL')) { if (noted) held.set(key(p), p); else count([p]); }
          if (pass >= S.PASSES) break;
          const read = await relook(); next = theirs().filter((p) => !held.has(key(p)));
          // a child between its fork and its exec is in no job yet, and a process that waits for a disk isn't frozen yet
          settled = read && !look.procs.some((p) => !p.words?.length && !counted.has(key(p)) && held.has(`${p.ppid} ${look.table.get(p.ppid)?.start}`) && stat(p.pid)?.ended === false) && [...held.values()].every((p) => { const s = stat(p.pid); return !s || s.ended || s.halted || (s.start && s.start !== p.start); });
        }
        // from the bottom up: the end of a parent makes the kernel wake a frozen process group that is left without one
        count(send(theirs().filter((p) => held.has(key(p))).reverse(), 'SIGKILL'));
      } finally { if (held.size || !unread) free([...held].filter(([k]) => !counted.has(k)).map(([, p]) => p)); }
      return ended;
    };
    return { track, wake, run };
  },
};
// Tells a project's supervisor what the watch stopped, or found over its bound and left alone: one line in its pane, by
// machine tell. What waits is on disk before the first try, and is tried each minute until it is there. No path is kept.
export const boundsTell = {
  EVERY_MS: 60000, AGAIN_MS: 3600000, STUCK: 5, MOST: 200, BYTES: 1900,
  id: (root) => sessionBounds.id('project', root.replace(/\/+$/, ''), ''),
  // s is a line of the session, { session, kind, name? }; o a row of boundsWatch.over; ended how many were ended; n where its stops stand
  text(s, { over, used, bound, why }, ended = null, n = null) {
    const who = `${s.kind} ${s.name ?? s.session}`, much = `${over === 'processes' ? `${used} processes` : `${boundsCommand.size(used)} of memory`}, bound ${over === 'processes' ? bound : boundsCommand.size(bound)}`;
    if (ended) return `stopped a job of ${who}: ${much} (${ended} ended). Its files are untouched. Stop ${n.count}${n.of && n.count <= n.of ? ` of ${n.of}` : ''} in 6 hours.`;
    return `${who} is over its bound and nothing was stopped: ${much}. ${{ kind: 'A session of this kind is only reported.', agent: 'It is the agent itself, not a job of its.', unproven: 'What it runs is not known to be a job of its.', left: 'What it runs could not be stopped at this look.', stuck: 'What it runs could not be stopped at 5 looks in a row.' }[why]}`;
  },
  // machine tell as the operator, with nothing of whatever session started this hub; true once it is in the pane
  send: (root, text) => new Promise((done) => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DEVTEAM_(HOME|RUN|PROJECT|TICKET|FEATURE|THREAD|RECURRING|OWN_KIT)|TMUX_PANE)$/.test(k)));
    execFile(process.execPath, [ENTRY, 'machine', 'tell', '--', path.basename(root), text], { cwd: os.homedir(), env: { ...env, DEVTEAM_ROLE: 'operator' }, timeout: 60000, killSignal: 'SIGKILL' }, (e) => done(!e));
  }),
  // { add(root, text), once(root, key, text), look(roots) }. once tells it once, and again only when key was not reported for an hour.
  start(say, { file, send = boundsTell.send, clock = () => performance.now() } = {}) {
    const T = boundsTell;
    let waiting = [], over = new Map(), sending = false, tried = -Infinity;
    try { const o = JSON.parse(fs.readFileSync(file, 'utf8')); waiting = sessionBounds.list(o.waiting).filter((w) => typeof w.to === 'string' && typeof w.text === 'string'); over = new Map((Array.isArray(o.over) ? o.over : []).map((k) => [String(k), clock()])); } catch {}
    const save = () => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(`${file}.tmp`, JSON.stringify({ v: 1, waiting, over: [...over.keys()] })); fs.renameSync(`${file}.tmp`, file); } catch (e) { say(`the watch: what is to be told can't be written down: ${e.code ?? e.name}`); } };
    const add = (root, text) => { if (!root) return say(`the watch: ${text}`); waiting = [...waiting, { to: T.id(root), text }].slice(-T.MOST); save(); };
    const once = (root, key, text) => { const isNew = !over.has(key); over.set(key, clock()); if (isNew) add(root, text); };
    const look = async (roots) => {
      for (const [k, t] of over) if (clock() - t >= T.AGAIN_MS) { over.delete(k); save(); }
      if (sending || !waiting.length || clock() - tried < T.EVERY_MS) return;
      sending = true; tried = clock();
      try {
        for (const { root } of roots) {
          const now = [];
          for (const w of waiting.filter((x) => x.to === T.id(root))) { if (now.length && Buffer.byteLength([...now, w].map((x) => x.text).join(' ')) > T.BYTES) break; now.push(w); }
          if (now.length && await send(root, `The machine's hub: ${now.map((w) => w.text).join(' ')}`)) { waiting = waiting.filter((w) => !now.includes(w)); save(); }
        }
      } finally { sending = false; }
    };
    return { add, once, look };
  },
};
/* box-memory end */
