/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { activeWorker } from './graph.mjs';
import { answerOfBound } from './answers.mjs';
import { appendLog } from './log-sync.mjs';
import { asList } from './state.mjs';
import { boundAskWhy } from './answers.mjs';
import { boundElsewhere } from './answers.mjs';
import { boundTo } from './answers.mjs';
import { byTime } from './log-sync.mjs';
import { capOf } from './holds.mjs';
import { chipOf } from './answers.mjs';
import { clauseBounds } from './answers.mjs';
import { command } from './state.mjs';
import { constants as bufferConstants } from 'node:buffer';
import { correctionOf } from './log-sync.mjs';
import { countsAsWorker } from './graph.mjs';
import { currentTicketId } from './log.mjs';
import { die } from './base.mjs';
import { dieThrows } from './base.mjs';
import { draining } from './fleet.mjs';
import { dropLogCache } from './log-sync.mjs';
import { durableLogDir } from './log.mjs';
import { features } from './graph.mjs';
import { fleetMode } from './holds.mjs';
import { foldLog } from './log-sync.mjs';
import { gateCmd } from './sessions.mjs';
import { here } from './state.mjs';
import { instructionOf } from './answers.mjs';
import { isActive } from './graph.mjs';
import { isDetailQ } from './decide.mjs';
import { isHeld } from './graph.mjs';
import { isObj } from './canvas-command.mjs';
import { json } from './base.mjs';
import { landedSha } from './graph.mjs';
import { linesOfWriter } from './graph.mjs';
import { liveLogDir } from './log.mjs';
import { loadSettings } from './settings.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { mainRoot } from './state.mjs';
import { median } from './base.mjs';
import { mergeShaFor } from './repos.mjs';
import { mergedAt } from './repos.mjs';
import { notSchedulable } from './holds.mjs';
import { out } from './base.mjs';
import { ownEntry } from './canvas-command.mjs';
import { ownerWroteSince } from './log-sync.mjs';
import { plannerSlots } from './next-moves.mjs';
import { planners } from './panes.mjs';
import { poolProblem } from './hub/health.mjs';
import { questionBound } from './answers.mjs';
import { questionNamed } from './answers.mjs';
import { questions } from './log-sync.mjs';
import { readLog } from './log-sync.mjs';
import { realOrSelf } from './state.mjs';
import { rebindVoided } from './answers.mjs';
import { rebindWhy } from './answers.mjs';
import { remediationAnswers } from './remediation.mjs';
import { repo } from './repos.mjs';
import { repoReadable } from './repos.mjs';
import { reservedFor } from './answers.mjs';
import { runDir } from './state.mjs';
import { setDieThrows } from './base.mjs';
import { sha256 } from './lens.mjs';
import { slug } from './base.mjs';
import { spansOverlap } from './answers.mjs';
import { spawnSync } from 'node:child_process';
import { startableNow } from './holds.mjs';
import { stoppedLaunch } from './graph.mjs';
import { supervisorOnly } from './log.mjs';
import { supervisorTranscript } from './accounts.mjs';
import { threadSessionSlots } from './responder.mjs';
import { ticketGoals } from './holds.mjs';
import { ticketMode } from './holds.mjs';
import { tickets } from './graph.mjs';
import { turnBindings } from './answers.mjs';
import { turnDecisions } from './answers.mjs';
import { workerState } from './graph.mjs';
import { workersActive } from './holds.mjs';
import { writerClass } from './log.mjs';
/* imports end */
export const JUNIT_TIMEOUT = /\btimed? ?out\b|\btimeout of \d+|exceeded timeout|\bETIMEDOUT\b|\bTimeout::Error\b|\bTimeoutError\b/i;
export function readJunit(file) {
  if (!file || !fs.existsSync(file)) return [];
  const xml = fs.readFileSync(file, 'utf8');
  const res = [];
  for (const m of xml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const attr = (k) => m[1].match(new RegExp(`\\b${k}="([^"]*)"`))?.[1] ?? '';
    const failed = /<(failure|error)\b/.test(m[3] ?? '');
    // a failure that says it ran out of time (mocha's, jest's, node --test's, pytest-timeout's, rspec's words)
    const timeout = failed && JUNIT_TIMEOUT.test(m[3]);
    res.push({ name: [attr('classname'), attr('name')].filter(Boolean).join(' › ').slice(0, 120), ms: Math.round(Number(attr('time') || 0) * 1000), failed, ...(timeout ? { timeout } : {}) });
  }
  return res;
}
// Failed tests plus the ten slowest: enough for flakiness and hotspots, small enough for one line.
export const keepTests = (tests) => [...tests.filter((t) => t.failed).slice(0, 30), ...tests.filter((t) => !t.failed).sort((a, b) => b.ms - a.ms).slice(0, 10)];

export const GATE_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
// The kit's own graph gate (a command that runs devteam.mjs validate) judges more than its commit: it
// reads the shared ticket graph (tickets, their touches and D4 overlaps, features, goals, questions,
// which are merged) from the log, home's main and the repo links' mains, and judges D4 for the ticket
// it is scoped to. A supervisor adding a ticket with broad touches can fail it at one commit, and
// narrowing them pass it again at the same one: a real change, not a flake. Such a gate's line
// carries graph, a hash of that state, and a fail then pass counts as flaky only when both were the
// same.
export const GRAPH_GATE = /(?:^|[\s/'"])devteam\.mjs['"]?\s+validate(?:[\s'";&|)]|$)/;
// The shell text without its comments: a # that starts a word outside quotes, to the line's end,
// runs nothing, so names no command; one inside quotes is text.
export function shellCode(s) {
  let o = '', q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { o += c; if (c === '\\' && q === '"' && i + 1 < s.length) o += s[++i]; else if (c === q) q = null; continue; }
    if (c === '\\' && i + 1 < s.length) { o += c + s[++i]; continue; }
    if (c === "'" || c === '"') { q = c; o += c; continue; }
    if (c === '#' && (i === 0 || /[\s;&|()]/.test(s[i - 1]))) { while (i + 1 < s.length && s[i + 1] !== '\n') i++; continue; }
    o += c;
  }
  return o;
}
export const graphGate = (cmd) => GRAPH_GATE.test(shellCode(Array.isArray(cmd) ? cmd.join(' ') : gateCmd(cmd) ?? ''));
// A gate run by name (gate <name>, test-proof --gate): classed by its settings entry in the repo it
// runs for when it has one (metrics classes its lines by that entry too), else by the command run.
export const graphGateRun = (name, cmd, R) => { const spec = isObj(R?.settings?.gates) ? ownEntry(R.settings.gates, name) : undefined; return spec !== undefined ? graphGate(spec) : graphGate(cmd); };
// The ticket validate's D4 is scoped to in a gate (validate's own rule: DEVTEAM_GATE_TICKET, else the
// session's ticket): ticket is the one the gate's env names; here, whether the gate runs in this
// checkout (a detached worktree has no ticket branch, so only DEVTEAM_TICKET could name one there).
export function graphScope(ticket, here) {
  if (ticket) return ticket;
  if (process.env.DEVTEAM_GATE_TICKET) return process.env.DEVTEAM_GATE_TICKET;
  try { return (here ? currentTicketId() : process.env.DEVTEAM_TICKET) || null; } catch { return null; }
}
// A repo's main commit read fresh from git (no cache: main may move while a gate runs), else null.
export const freshMain = (root, branch) => { for (const r of [`origin/${branch}`, branch]) { const x = spawnSync('git', ['rev-parse', '--verify', '--quiet', `${r}^{commit}`], { cwd: root, encoding: 'utf8' }); if (x.status === 0 && x.stdout.trim()) return x.stdout.trim(); } return null; };
// What a graph read rests on, cheap to read: home's main and each readable repo link's main, the scope,
// and every log file's name, size and mtime (run/log and project/log). Equal means a fold would read
// the same lines at the same mains (as logKey, with no cache of the process touched).
export function graphKey(scope) {
  const S = loadSettings();
  const mains = [['home', freshMain(mainRoot, S.main_branch)]];
  for (const name of Object.keys(isObj(S.links) ? S.links : {}).sort()) {
    let sha = null;
    try { if (repoReadable(name)) { const R = repo(name); sha = freshMain(R.root, R.settings.main_branch); } } catch { sha = null; }
    mains.push([name, sha]);
  }
  const files = [];
  for (const [tag, d] of [['run', liveLogDir()], ['project', durableLogDir()]]) {
    let names = [];
    try { names = fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).sort(); } catch {}
    for (const f of names) { try { const st = fs.statSync(path.join(d, f)); files.push(`${tag}/${f} ${st.size} ${st.mtimeMs}`); } catch {} }
  }
  return JSON.stringify([mains, scope ?? null, files]);
}
// The graph a validate run reads, as a hash: the mains and scope of graphKey, and the folded
// tickets, features, goals, questions and merge-word acts. A fold of its own, so no cache this
// process holds is touched. null when it can't be read.
export function graphState(scope) {
  try {
    const key = graphKey(scope);
    const [mains] = JSON.parse(key);
    const L = foldLog();
    const of = (t) => L.byType.get(t) ?? [];
    const hash = sha256(JSON.stringify([mains, scope ?? null, of('ticket'), of('feature'), of('goal'), of('question'), of('act').filter((a) => a.class === 'merge-word')])).slice(0, 16);
    return { key, hash, scope };
  } catch {
    return null;
  }
}
// A graph gate's line field, from the state read before it ran and again after: the same, that is
// the graph it read; else (it changed while the gate ran, or couldn't be read) none, which metrics
// reads as unknown, never a flip. Any other gate: nothing. The after read folds again only when the
// key moved. Both reads stay outside the run's ms.
export const graphField = (before) => {
  if (!before) return {};
  let key = null;
  try { key = graphKey(before.scope); } catch { key = null; }
  if (key !== null && key === before.key) return { graph: before.hash };
  return graphState(before.scope)?.hash === before.hash ? { graph: before.hash } : {};
};
// How the settings class each gate, by repo and name ("home\0devteam", "<link>\0test"): true when
// that repo's entry runs validate. A line is a graph gate's by its own repo's entry; a name its repo's
// settings don't hold, by whether that repo's lines of it carry graph.
export function graphGateNames() {
  const S = loadSettings();
  const names = new Map();
  const add = (repoName, gates) => { for (const [n, spec] of Object.entries(isObj(gates) ? gates : {})) names.set(`${repoName}\0${n}`, graphGate(spec)); };
  add('home', S.gates);
  for (const [l, link] of Object.entries(isObj(S.links) ? S.links : {})) if (isObj(link)) add(l, link.gates);
  return names;
}
export const LOAD_FAIL_MIN_RUNS = 10;
// and at least this many high-load failures (one red in ten against none is chance, not load)
export const LOAD_FAIL_MIN_FAILED = 3;
// Gate runs by the load they ran under (owner, 2026-12-03): high when the mean of the 1-minute load at
// the run's start and end was above 2x the CPUs that load is spread over (load_cpus: the host's, since
// /proc/loadavg is the host's inside a container; a line without it, its cores), else low. Each side:
// its runs, the failed ones (pre-existing debt left out, as in fail_rate), the share, and the failed
// runs with a test that said it ran out of time. Only runs that recorded their load count (a kit from
// before keeps none), and never a run on uncommitted code (dirty: a worker's TDD red fails on
// purpose). ratio is high's rate over low's (null when low's is 0 or a side has no runs). The
// operator's daily spend study reads metrics --json's gates.load_vs_failure.
export function loadVsFailure(runs) {
  const side = () => ({ runs: 0, failed: 0, fail_rate: null, timeout_failed: 0 });
  const o = { threshold: 'mean 1-minute load above 2x the host CPUs', high: side(), low: side(), ratio: null };
  for (const r of runs) {
    const cpus = r.load_cpus > 0 ? r.load_cpus : r.cores;
    if (r.dirty || !Array.isArray(r.load) || r.load.length !== 2 || !r.load.every((n) => Number.isFinite(n) && n >= 0) || !(cpus > 0)) continue;
    const s = (r.load[0] + r.load[1]) / 2 > 2 * cpus ? o.high : o.low;
    s.runs++;
    if (!r.ok && !r.preexisting) {
      s.failed++;
      if ((r.tests ?? []).some((x) => x.failed && x.timeout)) s.timeout_failed++;
    }
  }
  for (const s of [o.high, o.low]) if (s.runs) s.fail_rate = +(s.failed / s.runs).toFixed(2);
  if (o.high.runs && o.low.runs && o.low.failed) o.ratio = +((o.high.failed / o.high.runs) / (o.low.failed / o.low.runs)).toFixed(2);
  return o;
}
export function gateStats(runs, graphNames = new Map()) {
  runs = runs.filter((r) => GATE_NAME.test(r.gate ?? ''));
  const byGate = new Map();
  for (const r of runs) (byGate.get(r.gate) ?? byGate.set(r.gate, []).get(r.gate)).push(r);
  const gates = [];
  const flakyGates = [];
  for (const [g, rs] of byGate) {
    // a graph gate's runs flip only at the same commit and the same graph; one with no graph is unknown.
    // Each line is classed by its own repo (absent: home): that repo's settings entry of the name
    // first, else whether that repo's lines of it carry graph. A plain gate of the same name in
    // another repo keeps its lines, grouped by commit alone.
    const carries = new Set(rs.filter((r) => r.graph !== undefined).map((r) => r.repo ?? 'home'));
    const graphLine = (r) => { const k = `${r.repo ?? 'home'}\0${g}`; return graphNames.has(k) ? graphNames.get(k) : carries.has(r.repo ?? 'home'); };
    const bySha = new Map();
    for (const r of rs.filter((x) => !x.dirty)) {
      const gl = graphLine(r);
      if (gl && typeof r.graph !== 'string') continue;
      const k = gl ? `${r.sha}\0graph\0${r.graph}` : r.sha;
      (bySha.get(k) ?? bySha.set(k, []).get(k)).push(r);
    }
    const flips = [...bySha.values()].filter((x) => x.some((r) => r.ok) && x.some((r) => !r.ok));
    // graph: true when a flip is a graph gate's (at the same commit and the same graph)
    const graphFlip = flips.some((x) => graphLine(x[0]));
    if (flips.length) flakyGates.push({ gate: g, commits: flips.length, last_flip: flips.flat().map((r) => r.created_at).sort().pop() ?? null, ...(graphFlip ? { graph: true } : {}) });
    gates.push({ gate: g, runs: rs.length, fail_rate: +(rs.filter((r) => !r.ok && !r.preexisting).length / rs.length).toFixed(2), preexisting_fails: rs.filter((r) => r.preexisting).length, median_seconds: +(median(rs.map((r) => r.ms)) / 1000).toFixed(1), max_seconds: +(Math.max(...rs.map((r) => r.ms)) / 1000).toFixed(1) });
  }
  const flakyTests = new Map();
  const testMs = new Map();
  for (const r of runs) for (const t of r.tests ?? []) {
    if (!t.failed) (testMs.get(t.name) ?? testMs.set(t.name, []).get(t.name)).push(t.ms);
    if (t.failed && !r.dirty && runs.some((o) => o !== r && !o.dirty && o.gate === r.gate && o.sha === r.sha && o.ok && o.created_at >= r.created_at)) {
      const p = flakyTests.get(t.name) ?? { times: 0, last: '' };
      flakyTests.set(t.name, { times: p.times + 1, last: r.created_at > p.last ? r.created_at : p.last });
    }
  }
  return {
    gates: gates.sort((a, b) => b.median_seconds - a.median_seconds), flaky_gates: flakyGates, load_vs_failure: loadVsFailure(runs),
    flaky_tests: [...flakyTests.entries()].sort((a, b) => b[1].times - a[1].times).map(([name, x]) => ({ name, times: x.times, last_flip: x.last || null })),
    slowest_tests: [...testMs.entries()].map(([name, xs]) => ({ name, median_seconds: +(median(xs) / 1000).toFixed(1) })).sort((a, b) => b.median_seconds - a.median_seconds).slice(0, 10),
  };
}

// ===== spend: measured from the agent harnesses' own session logs =====
// A session can't see its own cost, so asking agents to report it recorded nothing. Every harness
// already logs token usage per response, with the directory it ran in: the kit reads those logs
// (usage numbers and model names only, never content), attributes each response to the ticket,
// planner, reviewer or supervisor whose checkout it ran in, and prices it.
// $ per million tokens: [input, output, cache-read multiple of input]. Cache writes cost 1.25x input
// (5-minute) or 2x (1-hour). Claude list prices; settings.model_prices overrides or adds models.
export const MODEL_PRICES = {
  'claude-fable-5-2': [8, 40, 0.025], 'claude-mythos-5-2': [8, 40, 0.025], 'claude-fable-5-1': [10, 50, 0.025], 'claude-mythos-5-1': [10, 50, 0.025], 'claude-fable-5': [10, 50, 0.1], 'claude-mythos-5': [10, 50, 0.1],
  'claude-opus-5-6': [4, 20, 0.05], 'claude-opus-5-5': [4, 20, 0.05], 'claude-opus-5': [5, 25, 0.1], 'claude-opus-4-8': [5, 25, 0.1], 'claude-opus-4-7': [5, 25, 0.1], 'claude-opus-4-6': [5, 25, 0.1],
  'claude-sonnet-5-6': [2, 10, 0.05], 'claude-sonnet-5-5': [2, 10, 0.05], 'claude-sonnet-5': [2, 10, 0.1], 'claude-sonnet-4-6': [3, 15, 0.1],
  'claude-haiku-5-5': [0.1, 0.5, 0.1, { over: 100000, input: 0.5, output: 2.5 }], 'claude-haiku-4-5': [1, 5, 0.1],
};
// Fast mode (a response whose usage says "speed": "fast") costs a multiple of the standard rates,
// cache rates included. A model with no multiple here or in its settings.model_prices entry
// (fast_multiple) is unpriced when fast, so its fast spend is said, not counted at standard rates.
// Opus 5.6 runs fast only on Google Cloud, at 2x; Sonnet 5.6 has no fast mode.
export const FAST_MULTIPLE = { 'claude-fable-5-2': 2, 'claude-mythos-5-2': 2, 'claude-opus-5-6': 2, 'claude-opus-5-5': 2, 'claude-opus-5': 2, 'claude-opus-4-8': 2 };
export const modelKey = (m) => String(m ?? '').toLowerCase().replace(/\[.*$/, '').replace(/^(anthropic\.|us\.anthropic\.)/, '').replace(/[-@]\d{8}$/, '');
export const byModelKey = (table, k) => table[k] ?? table[Object.keys(table).filter((x) => k.startsWith(x)).sort((a, b) => b.length - a.length)[0]];
export function priceFor(model, speed) {
  const k = modelKey(model);
  const own = loadSettings().model_prices?.[k] ?? loadSettings().model_prices?.[model];
  const x = speed === 'fast' ? (typeof own?.fast_multiple === 'number' ? own.fast_multiple : byModelKey(FAST_MULTIPLE, k)) : 1;
  if (!x) return null;
  const times = (p) => p && Object.fromEntries(Object.entries(p).map(([f, v]) => [f, f === 'over' ? v : f === 'tier' ? times(v) : v * x]));
  if (own && typeof own.input === 'number' && typeof own.output === 'number') return times({ input: own.input, output: own.output, read: own.cache_read ?? own.input * 0.1, write: own.cache_write ?? own.input * 1.25, write1h: own.cache_write_1h ?? own.input * 2 });
  const known = byModelKey(MODEL_PRICES, k);
  if (!known) return null;
  const [input, output, rf, tier] = known;
  return times({ input, output, read: input * rf, write: input * 1.25, write1h: input * 2, tier: tier && { over: tier.over, input: tier.input, output: tier.output, read: tier.input * rf, write: tier.input * 1.25, write1h: tier.input * 2 } });
}
// One record: [atMs, model, input, output, cacheRead, cacheWrite5m, cacheWrite1h, usd|null, speed?].
export function recordUsd(r) {
  if (typeof r[7] === 'number') return r[7];
  let p = priceFor(r[1], r[8]);
  if (!p) return null;
  if (p.tier && r[2] + r[4] + r[5] + r[6] > p.tier.over) p = p.tier;
  return (r[2] * p.input + r[3] * p.output + r[4] * p.read + r[5] * p.write + r[6] * p.write1h) / 1e6;
}
// Whose work ran in a directory: a ticket's worktree, a planner's, a reviewer's (charged to its
// ticket), the thread responder's (.worktrees/responder), and the main checkout or a chore's (the supervisor's).
export function spenderFor(cwd, ts) {
  // a subagent the supervisor ran for one ticket (a reviewer): "ticket:<id>:<phase>"
  const sub = /^ticket:(.+):([a-z-]+)$/.exec(cwd ?? '');
  if (sub) return ts.has(sub[1]) ? { who: sub[1], role: 'reviewer', phase: sub[2] } : { who: 'supervisor', role: 'supervisor' };
  const main = realOrSelf(mainRoot);
  const at = realOrSelf(cwd ?? '');
  if (at === main) return { who: 'supervisor', role: 'supervisor' };
  const wtRoot = path.join(main, '.worktrees') + path.sep;
  if (!at.startsWith(wtRoot)) return at.startsWith(main + path.sep) ? { who: 'supervisor', role: 'supervisor' } : null;
  const name = at.slice(wtRoot.length).split(path.sep)[0];
  // the thread responder's own worktree (kit-103); no ticket id is ever `responder` (a keyed id has a -NN-)
  if (name === 'responder') return { who: 'responder', role: 'responder' };
  if (ts.has(name)) return { who: name, role: 'worker' };
  if (name.startsWith('plan-')) return { who: name, role: 'planner' };
  const rv = /^review-(.+?-\d+)-[0-9a-f]{8}/.exec(name);
  if (rv) { const t = [...ts.keys()].find((id) => id === rv[1] || id.startsWith(`${rv[1]}-`)); return t ? { who: t, role: 'reviewer' } : null; }
  const old = /^review-(.+)-[0-9a-f]{12}/.exec(name);
  if (old && ts.has(old[1])) return { who: old[1], role: 'reviewer' };
  return { who: 'supervisor', role: 'supervisor' };
}
// Each source returns Map<cwd, records>. Parsed files are cached in run/cache by size and mtime, with
// where each parse stopped, so a file that grew is read only from there (cachedParse).
export function usageCache() {
  const file = path.join(runDir, 'cache', 'usage.json');
  let data = {};
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  // the box's operator only reads, so it parses again next time rather than write a cache
  return { data, save: () => { if (process.env.DEVTEAM_ROLE === 'operator') return; try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data)); } catch {} } };
}
// 3: Claude Code records carry the response's speed
// 4: transcripts read as lines: one over node's longest string (a supervisor's ran to 845 MB) parsed
//    as empty before, so its cached entry is parsed again
export const USAGE_PARSE_V = 4;
export const STRING_MAX = bufferConstants.MAX_STRING_LENGTH;
// A file's lines from byte offset `from`, one at a time, to fn (return false to stop): read a chunk at
// a time and never whole, so memory stays near the longest line and a file bigger than node's longest
// string (buffer.constants.MAX_STRING_LENGTH, ~512 MB; a supervisor's transcript ran to 845 MB, and
// reading it whole threw, so it parsed as empty) still reads. "\n" is never inside a UTF-8 sequence,
// so each line decodes as it did from the whole file. A line longer than maxLine can't be a string:
// it is skipped. Returns { end, tail }: the offset just past the last newline read (or past the line
// that stopped it), and whether the file ended in a line with no newline (one may still be written).
// DEVTEAM_TEST_READ_CHUNK and DEVTEAM_TEST_MAX_LINE set both small, for tests only.
export function eachLine(f, fn, from = 0, chunk = Number(process.env.DEVTEAM_TEST_READ_CHUNK) || 1 << 20, maxLine = Number(process.env.DEVTEAM_TEST_MAX_LINE) || STRING_MAX) {
  const fd = fs.openSync(f, 'r');
  try {
    const buf = Buffer.allocUnsafe(chunk);
    let carry = [], carryLen = 0, skipping = false, pos = from, end = from, n;
    while ((n = fs.readSync(fd, buf, 0, chunk, pos)) > 0) {
      const b = buf.subarray(0, n);
      let start = 0, nl;
      while ((nl = b.indexOf(10, start)) !== -1) {
        const line = skipping || carryLen + nl - start > maxLine ? null : carryLen ? Buffer.concat([...carry, b.subarray(start, nl)]).toString('utf8') : b.toString('utf8', start, nl);
        carry = []; carryLen = 0; skipping = false; start = nl + 1; end = pos + start;
        if (line !== null && fn(line) === false) return { end, tail: false };
      }
      if (start < n && !skipping) {
        if (carryLen + n - start > maxLine) { carry = []; carryLen = 0; skipping = true; } else { carry.push(Buffer.from(b.subarray(start))); carryLen += n - start; }
      }
      pos += n;
    }
    if (carryLen && !skipping) fn(Buffer.concat(carry).toString('utf8'));
    return { end, tail: pos > end };
  } finally { fs.closeSync(fd); }
}
// eachLine from the file's end: its lines newest first to fn (return false to stop), a chunk at a time.
// It reads at most maxBytes back, and a line that starts before that is not given: memory stays under
// that bound whatever the file's size. The last line is given with its newline or without.
export function eachLineBack(f, fn, maxBytes, chunk = Number(process.env.DEVTEAM_TEST_READ_CHUNK) || 1 << 20) {
  const fd = fs.openSync(f, 'r');
  try {
    let pos = fs.fstatSync(fd).size;
    const stop = Math.max(0, pos - maxBytes);
    // the line being gathered: its pieces, last first, joined once so a character is never cut in two
    let carry = [];
    const give = (head) => { const line = Buffer.concat([head, ...carry.reverse()]).toString('utf8'); carry = []; return fn(line); };
    while (pos > stop) {
      const len = Math.min(chunk, pos - stop);
      pos -= len;
      const b = Buffer.alloc(len);
      let got = 0;
      while (got < len) { const n = fs.readSync(fd, b, got, len - got, pos + got); if (!n) break; got += n; }
      let end = got;
      for (let nl; end > 0 && (nl = b.lastIndexOf(10, end - 1)) !== -1; end = nl) if (give(b.subarray(nl + 1, end)) === false) return;
      if (end) carry.push(b.subarray(0, end));
    }
    if (pos === 0 && carry.length) give(Buffer.alloc(0));
  } finally { fs.closeSync(fd); }
}
// The first bytes of a file up to `upTo` (at most 4 KB), hashed: a resumed parse checks it is still
// the file it read (same start), not another one put in its place.
export function headHash(f, upTo) {
  const fd = fs.openSync(f, 'r');
  try { const b = Buffer.alloc(Math.min(upTo, 4096)); const n = fs.readSync(fd, b, 0, b.length, 0); return crypto.createHash('sha1').update(b.subarray(0, n)).digest('hex'); } finally { fs.closeSync(fd); }
}
// parse(lines, prior) gets lines: (fn) => each line to fn, as eachLine, and returns { byCwd, state }.
// A harness only appends to its session log, so a file that grew since its last parse is read only
// from where that parse stopped: prior is then { byCwd, state } of that parse, which the parser
// continues (a supervisor's transcript is hundreds of MB and grows every turn). A parse that ended
// in a line with no newline yet (being written) saves no resume point, so the next is whole again.
export function cachedParse(cache, f, parse) {
  let st;
  try { st = fs.statSync(f); } catch { return null; }
  const hit = cache.data[f];
  if (hit && hit.size === st.size && hit.mtime === st.mtimeMs && hit.v === USAGE_PARSE_V) return hit;
  let v;
  try {
    const from = hit?.v === USAGE_PARSE_V && hit.resume && st.size >= hit.resume.off && headHash(f, hit.resume.off) === hit.resume.head ? hit.resume : null;
    let read = null;
    const r = parse((fn) => { read = eachLine(f, fn, from?.off ?? 0); }, from && { byCwd: hit.byCwd, state: from.state });
    const at = read ? (read.tail ? null : read.end) : from?.off ?? null;
    v = { byCwd: r.byCwd, ...(at !== null && r.state !== undefined ? { resume: { off: at, head: headHash(f, at), state: r.state } } : {}) };
  } catch { v = { byCwd: {} }; }
  return (cache.data[f] = { size: st.size, mtime: st.mtimeMs, v: USAGE_PARSE_V, ...v });
}
export const walkJsonl = (dir, out = []) => { let es = []; try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; } for (const e of es) { const p = path.join(dir, e.name); if (e.isDirectory()) walkJsonl(p, out); else if (e.name.endsWith('.jsonl')) out.push(p); } return out; };
export const USAGE_SOURCES = {
  // Claude Code: ~/.claude/projects/<the directory, slugged>/<session>.jsonl and its subagents;
  // a response's usage repeats on each line of that message, so it counts once per message id.
  'claude-code': (cache) => {
    const root = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'), 'projects');
    const slug = realOrSelf(mainRoot).replace(/[^a-zA-Z0-9]/g, '-');
    let dirs = [];
    try { dirs = fs.readdirSync(root).filter((d) => d === slug || d.startsWith(`${slug}--worktrees-`)); } catch { return []; }
    // The folder is the checkout the session started in (a later cd doesn't move it). A subagent
    // of the main checkout's session that was given one ticket's work (a reviewer: its task names
    // the ticket) is charged to that ticket, in the phase its task names.
    const ids = [...tickets().keys()];
    return dirs.flatMap((d) => walkJsonl(path.join(root, d)).map((f) => cachedParse(cache, f, (lines, prior) => {
      let cwdOf = d === slug ? mainRoot : path.join(mainRoot, '.worktrees', d.slice(`${slug}--worktrees-`.length));
      const subagent = d === slug && f.includes(`${path.sep}subagents${path.sep}`);
      // a subagent's task: the text of its first user message, read in the same pass as the usage
      let task = prior ? prior.state.task : subagent ? null : '';
      const recs = prior ? Object.values(prior.byCwd ?? {}).flat() : [];
      // a message's lines are next to each other, so a resumed parse keeps only the last ids it saw
      const seen = new Set(prior?.state.seen ?? []);
      lines((line) => {
        if (task === null) task = userMessageText(line);
        if (!line.includes('"usage"')) return;
        let o;
        try { o = JSON.parse(line); } catch { return; }
        const m = o.message, u = m?.usage;
        if (!u || o.type !== 'assistant' || m.model === '<synthetic>') return;
        const key = m.id ?? o.requestId ?? o.uuid;
        if (seen.has(key)) return;
        seen.add(key);
        const w1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
        const w = u.cache_creation_input_tokens ?? 0;
        recs.push([Date.parse(o.timestamp), m.model, u.input_tokens ?? 0, u.output_tokens ?? 0, u.cache_read_input_tokens ?? 0, Math.max(0, w - w1h), w1h, null, ...(u.speed === 'fast' ? ['fast'] : [])]);
      });
      if (subagent) {
        const t = task ?? '';
        const named = ids.filter((id) => new RegExp(`(^|[^a-z0-9-])${id.replace(/[-]/g, '\\-')}(?![a-z0-9-])`).test(t));
        const viaTree = /\.worktrees\/review-([a-z0-9]+-\d+)-/.exec(t)?.[1];
        const tid = named.length === 1 ? named[0] : viaTree ? ids.find((id) => id.startsWith(`${viaTree}-`)) : null;
        if (tid) cwdOf = `ticket:${tid}:${/final/i.test(t) ? 'final-review' : /\bplan\b/i.test(t) ? 'plan' : /\bspec\b/i.test(t) ? 'spec' : 'review'}`;
      }
      return { byCwd: recs.length ? { [cwdOf]: recs } : {}, state: { task, seen: [...seen].slice(-20) } };
    })).filter(Boolean));
  },
  // Codex: ~/.codex/sessions/**/rollout-*.jsonl: the session's cwd up front, turn_context lines
  // name the model, token_count events carry running totals (cached input is part of input).
  codex: (cache) => {
    const root = path.join(process.env.CODEX_HOME ?? path.join(os.homedir(), '.codex'), 'sessions');
    const main = realOrSelf(mainRoot);
    return walkJsonl(root).map((f) => cachedParse(cache, f, (lines, prior) => {
      // another checkout's session stays another's: its first line said so
      if (prior && !prior.state.ours) return { byCwd: {}, state: prior.state };
      let { cwd = null, ours = false, model = null, prev = null } = prior?.state ?? {};
      let first = !prior;
      const recs = prior ? prior.byCwd[cwd] ?? [] : [];
      lines((line) => {
        if (first) {
          first = false;
          try { cwd = JSON.parse(line).payload?.cwd ?? null; } catch {}
          // another checkout's session: stop at its first line
          if (!cwd || !(realOrSelf(cwd) === main || realOrSelf(cwd).startsWith(main + path.sep))) return false;
          ours = true;
        }
        if (!line.includes('turn_context') && !line.includes('token_count')) return;
        let o;
        try { o = JSON.parse(line); } catch { return; }
        if (o.type === 'turn_context') { model = o.payload?.model ?? model; return; }
        const t = o.payload?.type === 'token_count' ? o.payload.info?.total_token_usage : null;
        if (!t) return;
        const d = (k) => Math.max(0, (t[k] ?? 0) - (prev?.[k] ?? 0));
        const cached = d('cached_input_tokens');
        if (d('input_tokens') || d('output_tokens')) recs.push([Date.parse(o.timestamp), model, Math.max(0, d('input_tokens') - cached), d('output_tokens'), cached, d('cache_write_input_tokens'), 0, null]);
        prev = t;
      });
      // no first line yet (an empty file): nothing to resume from
      return ours ? { byCwd: { [cwd]: recs }, state: { cwd, ours, model, prev } } : { byCwd: {}, ...(first ? {} : { state: { ours: false } }) };
    })).filter(Boolean);
  },
};
// A transcript line's user message text, or null when the line isn't a user message.
export function userMessageText(line) {
  if (!line.includes('"user"')) return null;
  let o;
  try { o = JSON.parse(line); } catch { return null; }
  if (o.type !== 'user') return null;
  const c = o.message?.content;
  return typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => x?.text ?? '').join(' ') : '';
}
// usage_command (any other harness: OpenCode, a gateway's export…): runs from the main checkout and
// prints one JSON object per line: {"at", "cwd", "model", "input_tokens", "output_tokens",
// "cache_read_tokens", "cache_write_tokens", "usd" (optional, used as given)}.
// failed: it exited non-zero (or on a signal), or printed something and none of it was JSON; an
// empty success is no failure. On a non-zero exit its output is dropped, as it always was.
export function commandUsage(cmd) {
  const r = spawnSync('sh', ['-c', cmd], { cwd: mainRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const exited = r.status === 0 && !r.error;
  const out = exited ? (r.stdout ?? '').trim() : '';
  const byCwd = {};
  let json = false;
  for (const line of out.split('\n')) {
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    json = true;
    if (!o || typeof o !== 'object' || !o.cwd) continue;
    (byCwd[o.cwd] ??= []).push([Date.parse(o.at), o.model ?? null, o.input_tokens ?? 0, o.output_tokens ?? 0, o.cache_read_tokens ?? 0, o.cache_write_tokens ?? 0, 0, typeof o.usd === 'number' ? o.usd : null]);
  }
  return [{ byCwd, failed: !exited || (out !== '' && !json) }];
}
export let spendMemo = null;
export function setSpendMemo(v) { return (spendMemo = v); }
// Every response's usage, attributed: [{ who, role, at, model, tokens…, usd }], plus what couldn't
// be priced, and, when the project sets a usage_command, whether it failed ('failed' or 'ok', from
// commandUsage). Memoised per process; parsed files are cached on disk between processes.
export function measuredSpend() {
  if (spendMemo) return spendMemo;
  const s = loadSettings();
  const ts = tickets();
  const cache = usageCache();
  const parsed = [];
  for (const src of s.usage_sources ?? []) if (USAGE_SOURCES[src]) parsed.push(...USAGE_SOURCES[src](cache));
  cache.save();
  let command;
  if (s.usage_command) { const c = commandUsage(s.usage_command); parsed.push(...c); command = c.some((x) => x.failed) ? 'failed' : 'ok'; }
  const recs = [];
  const unpriced = new Map();
  for (const p of parsed) for (const [cwd, rs] of Object.entries(p.byCwd ?? {})) {
    const sp = spenderFor(cwd, ts);
    if (!sp) continue;
    for (const r of rs) {
      const usd = recordUsd(r);
      // an unpriced fast response is named so (unpriced-model), for the owner to add that model's fast_multiple
      const name = usd === null && r[8] === 'fast' ? `${r[1] ?? 'unknown'} (fast)` : r[1];
      if (usd === null) unpriced.set(name ?? 'unknown', (unpriced.get(name ?? 'unknown') ?? 0) + r[2] + r[3] + r[4] + r[5] + r[6]);
      recs.push({ ...sp, at: r[0], model: name, input: r[2], output: r[3], cache_read: r[4], cache_write: r[5] + r[6], usd: usd ?? 0, priced: usd !== null });
    }
  }
  return (spendMemo = { recs, unpriced: Object.fromEntries(unpriced), ...(command ? { usage_command: command } : {}) });
}
// The phase a response is charged to: a worker's phase at that moment; a planner's planning, a
// reviewer's review, the supervisor's its own.
export function phaseAtFor(role, who, at, phaseLines) {
  if (role !== 'worker') return { supervisor: 'supervisor', planner: 'planning', reviewer: 'review' }[role] ?? role;
  let phase = 'starting';
  for (const l of phaseLines.get(who) ?? []) { if (Date.parse(l.created_at) <= at) phase = l.to; else break; }
  return phase;
}
export const phaseLinesMap = () => { const m = new Map(); for (const l of logObjects('phase')) (m.get(l.created_by) ?? m.set(l.created_by, []).get(l.created_by)).push(l); for (const ls of m.values()) ls.sort(byTime); return m; };
// Spend, as items { who, role, phase, at, usd, tokens…, by_model }: the log's spend lines (durable),
// then whatever the harness logs show since each agent's last line (not yet observed).
export let spendItemsMemo = null;
export function setSpendItemsMemo(v) { return (spendItemsMemo = v); }
export function spendItems() {
  if (spendItemsMemo) return spendItemsMemo;
  const phaseLines = phaseLinesMap();
  const items = [];
  const through = new Map();
  for (const l of logObjects('spend')) {
    const at = Date.parse(l.through);
    through.set(l.who, Math.max(through.get(l.who) ?? 0, at));
    items.push({ who: l.who, role: l.role, phase: l.phase, at, usd: l.usd ?? 0, input: l.input_tokens ?? 0, output: l.output_tokens ?? 0, cache_read: l.cache_read_tokens ?? 0, cache_write: l.cache_write_tokens ?? 0, by_model: l.by_model ?? {}, logged: true });
  }
  for (const r of measuredSpend().recs) {
    if (r.at <= (through.get(r.who) ?? -Infinity)) continue;
    items.push({ who: r.who, role: r.role, phase: r.phase ?? phaseAtFor(r.role, r.who, r.at, phaseLines), at: r.at, usd: r.usd, input: r.input, output: r.output, cache_read: r.cache_read, cache_write: r.cache_write, by_model: { [r.model ?? 'unknown']: { usd: r.usd, output_tokens: r.output, ...(r.priced === false ? { unpriced_tokens: r.input + r.output + r.cache_read + r.cache_write } : {}) } }, logged: false });
  }
  return (spendItemsMemo = items);
}
// observe-spend (each tick, with observe-metrics): turn the not-yet-observed tail into spend lines,
// one per agent and phase, so the log holds spend after the harness logs are cleaned up.
export function observeSpend() {
  const groups = new Map();
  for (const it of spendItems().filter((x) => !x.logged)) {
    const k = `${it.who}\0${it.phase}`;
    const g = groups.get(k) ?? { who: it.who, role: it.role, phase: it.phase, at: 0, usd: 0, input: 0, output: 0, cache_read: 0, cache_write: 0, by_model: {} };
    g.at = Math.max(g.at, it.at);
    for (const f of ['usd', 'input', 'output', 'cache_read', 'cache_write']) g[f] += it[f];
    for (const [mdl, v] of Object.entries(it.by_model)) { const b = (g.by_model[mdl] ??= { usd: 0, output_tokens: 0 }); b.usd += v.usd; b.output_tokens += v.output_tokens; if (v.unpriced_tokens) b.unpriced_tokens = (b.unpriced_tokens ?? 0) + v.unpriced_tokens; }
    groups.set(k, g);
  }
  // one agent's lines share one `through` (its latest response), so the next tick resumes after all of them
  const latest = new Map();
  for (const g of groups.values()) latest.set(g.who, Math.max(latest.get(g.who) ?? 0, g.at));
  for (const g of groups.values()) appendLog({ type: 'spend', who: g.who, role: g.role, phase: g.phase, through: new Date(latest.get(g.who)).toISOString(), usd: +g.usd.toFixed(4), input_tokens: g.input, output_tokens: g.output, cache_read_tokens: g.cache_read, cache_write_tokens: g.cache_write, by_model: Object.fromEntries(Object.entries(g.by_model).map(([k, v]) => [k, { ...v, usd: +v.usd.toFixed(4) }])) }, 'supervisor');
  spendItemsMemo = null; spendWhoMemo = null; dropLogCache();
  return groups.size;
}
export function cmdObserveSpend() {
  supervisorOnly('observe-spend');
  out(`recorded ${observeSpend()} spend line(s)`);
}
export let spendWhoMemo = null;
export function setSpendWhoMemo(v) { return (spendWhoMemo = v); }
export const spendByWho = () => { if (spendWhoMemo) return spendWhoMemo; const m = new Map(); for (const r of spendItems()) { const x = m.get(r.who) ?? { usd: 0, input_tokens: 0, output_tokens: 0 }; x.usd += r.usd; x.input_tokens += r.input + r.cache_read + r.cache_write; x.output_tokens += r.output; m.set(r.who, x); } return (spendWhoMemo = m); };
/* pool-record start */
// pool@1's producer (kit-841): a supervisor's `metrics` writes run/cache/pool.json, the project's worker
// pool for the machine's hub (the box-health-pool part reads it): the workers holding a slot, those
// whose slot ended in the last day and why, the ready count, and each one's measured tokens. Tokens
// come from measuredSpend().recs alone (no reader of its own, no conversation read). Best effort: a
// failure of any kind, a die among them, costs the metrics run nothing, and a value poolProblem
// refuses is never written. Only the supervisor's own metrics writes it.
export const POOL_REC_HOUR_MS = 3600000, POOL_REC_BUCKET_MS = 600000, POOL_REC_POINTS = 36, POOL_REC_YOUNG_MS = 15 * 60000, POOL_REC_RECENT_MS = 24 * 3600000;
export const poolFile = () => path.join(runDir, 'cache', 'pool.json');
export const poolIso = (ms) => new Date(ms).toISOString();
export const poolTitle = (t) => { const s = String(t ?? '').trim(); return s.length > 80 ? `${s.slice(0, 79)}…` : s; };
// a record's new tokens (input, output, cache writes), and whether it is a Claude model's
export const poolNew = (r) => r.input + r.output + r.cache_write;
export const poolClaude = (r) => modelKey(r.model).startsWith('claude');
// The hour's Claude records as { usd_hour, new_hour }: usd null when any of them has no list price.
export function poolHour(recs) {
  const cl = recs.filter(poolClaude);
  return { usd_hour: cl.some((r) => r.priced === false) ? null : +cl.reduce((n, r) => n + r.usd, 0).toFixed(4), new_hour: cl.reduce((n, r) => n + poolNew(r), 0) };
}
// Ten-minute buckets, any provider: the 36 that end with the one holding `end`; empty ones left out.
export function poolPoints(recs, end) {
  const last = Math.floor(end / POOL_REC_BUCKET_MS) * POOL_REC_BUCKET_MS, first = last - (POOL_REC_POINTS - 1) * POOL_REC_BUCKET_MS;
  const m = new Map();
  for (const r of recs) { if (r.at > end) continue; const b = Math.floor(r.at / POOL_REC_BUCKET_MS) * POOL_REC_BUCKET_MS; if (b >= first && b <= last) m.set(b, (m.get(b) ?? 0) + poolNew(r)); }
  return [...m].filter(([, n]) => n > 0).sort((a, b) => a[0] - b[0]).map(([b, n]) => ({ at: poolIso(b), new: n }));
}
// The harness a worker runs, as the kit tells it (agent_command), and whether anything reads it.
export function poolReason(s, spend) {
  const cmd = String(s.agent_command ?? '');
  const harness = /^claude(\s|$)/.test(cmd) ? 'claude-code' : /^codex(\s|$)/.test(cmd) ? 'codex' : null;
  if (harness && (s.usage_sources ?? []).includes(harness)) return 'no-record';
  if (!s.usage_command) return 'no-reader';
  return spend.usage_command === 'failed' ? 'command-failed' : 'no-record';
}
// A slot's tokens: its own role: worker records up to `end`; its reviewers' apart. hour: the hour
// fields too (workers; recent rows have none).
export function poolTokens(own, reviews, { since, end, hour, s, spend }) {
  const mine = own.filter((r) => r.at <= end);
  const t = mine.length
    ? { state: 'measured', new: mine.reduce((n, r) => n + poolNew(r), 0), cached: mine.reduce((n, r) => n + r.cache_read, 0), ...(hour ? poolHour(mine.filter((r) => r.at > end - POOL_REC_HOUR_MS)) : {}), points: poolPoints(mine, end) }
    : end - since < POOL_REC_YOUNG_MS ? { state: 'none-yet' } : { state: 'not-measured', reason: poolReason(s, spend) };
  if (reviews.length) {
    t.reviews_new = reviews.reduce((n, r) => n + poolNew(r), 0);
    if (hour) { const h = poolHour(reviews.filter((r) => r.at > end - POOL_REC_HOUR_MS && r.at <= end)); t.reviews_usd_hour = h.usd_hour; t.reviews_new_hour = h.new_hour; }
  }
  return t;
}
// The start of a worker's current slot: its first phase line after its last done or parked one.
export function poolSince(id) {
  const ps = linesOfWriter(id).filter((l) => l.type === 'phase').sort((a, b) => a.at.localeCompare(b.at));
  let i = 0;
  ps.forEach((p, k) => { if (['done', 'parked'].includes(p.to) && k + 1 < ps.length) i = k + 1; });
  return ps[i] ? Date.parse(ps[i].at) : null;
}
// The count behind idle-capacity (collectMetrics' ready and startable), with max_active_tickets and a
// drained or parked fleet applied (ruling a-20261207-114425946-supervisor): what can start now. Memory
// and incident slots are left out: the hub's room counts memory. Kept equal to idle-capacity's count by
// test/box-health-pool-record.test.mjs.
export function poolReady(ts = tickets()) {
  const settings = loadSettings();
  if (draining() || ['drain', 'park'].includes(fleetMode())) return 0;
  const workers = workersActive(ts);
  const ready = [...ts.values()].filter((t) => isActive(t) && !isHeld(t) && !landedSha(t.id) && !(activeWorker(t.id) && !stoppedLaunch(t.id)) && !workers.starting.includes(t.id) && (t.depends_on ?? []).every((d) => landedSha(d)) && !notSchedulable(t) && ticketMode(t) === 'run');
  const activeIds = workers.active;
  const startable = startableNow(ready, activeIds, ts, settings).length;
  const active = activeIds.length + threadSessionSlots();
  return Math.min(startable, Math.max(0, capOf(settings.max_active_tickets) - active));
}
// When a held worker lost its slot: its newest "held ticket <id>" act, else its newest update that set held.
export function poolHeldAt(t) {
  const act = logObjects('act').filter((a) => String(a.what ?? '').startsWith(`held ticket ${t.id} `) || a.what === `held ticket ${t.id}`).map((a) => Date.parse(a.created_at ?? a.at)).filter(Number.isFinite).sort((a, b) => a - b).pop();
  if (act) return act;
  return (t.updates ?? []).filter((u) => 'held' in u).map((u) => Date.parse(u.at)).filter(Number.isFinite).sort((a, b) => a - b).pop() ?? null;
}
// The previous file, when poolProblem accepts it; else null (lost).
export function poolPrevious() {
  try { const text = fs.readFileSync(poolFile(), 'utf8'); return poolProblem(text) ? null : JSON.parse(text); } catch { return null; }
}
// Slots that ended in the 24 hours before now, newest first, at most 20, one row a ticket.
export function poolRecent(ts, now, workerIds, prev) {
  const rows = new Map();
  const add = (id, why, at) => { if (!(at > now - POOL_REC_RECENT_MS && at <= now) || workerIds.has(id)) return; const r = rows.get(id); if (!r || r.at < at) rows.set(id, { id, why, at }); };
  for (const t of ts.values()) {
    const phases = linesOfWriter(t.id).filter((l) => l.type === 'phase');
    if (!phases.length) continue;
    const last = phases.sort((a, b) => a.at.localeCompare(b.at)).at(-1);
    if (mergeShaFor(t.id)) { const at = mergedAt(t.id); if (at) add(t.id, 'merged', at); continue; }
    if (['done', 'parked'].includes(last.to)) { add(t.id, last.to, Date.parse(last.at)); continue; }
    if (isHeld(t) && activeWorker(t.id)) { const at = poolHeldAt(t); if (at) add(t.id, 'held', at); }
  }
  // stopped: the log doesn't date it, so it is when metrics first finds a worker of the previous file
  // gone, and the row is carried from file to file while the day lasts
  if (prev && now - Date.parse(prev.at) <= POOL_REC_RECENT_MS) {
    for (const r of prev.recent ?? []) if (r.why === 'stopped' && !rows.has(r.name) && ts.has(r.name)) add(r.name, 'stopped', Date.parse(r.left_at));
    for (const w of prev.workers ?? []) if (!rows.has(w.name) && ts.has(w.name)) add(w.name, 'stopped', now);
  }
  return [...rows.values()].sort((a, b) => b.at - a.at || a.id.localeCompare(b.id)).slice(0, 20);
}
// The pool@1 value at `now` (ms).
export function poolRecord(now = Date.now()) {
  const s = loadSettings();
  const ts = tickets();
  const spend = measuredSpend();
  const hourStart = now - POOL_REC_HOUR_MS;
  const inHour = (r) => r.at > hourStart && r.at <= now;
  const byTicket = (role) => { const m = new Map(); for (const r of spend.recs) if (r.role === role) (m.get(r.who) ?? m.set(r.who, []).get(r.who)).push(r); return m; };
  const own = byTicket('worker'), reviews = byTicket('reviewer');
  const listed = [...ts.values()].filter(countsAsWorker).map((t) => ({ t, since: poolSince(t.id) ?? now })).sort((a, b) => a.since - b.since || a.t.id.localeCompare(b.t.id)).slice(0, 60);
  const listedIds = new Set(listed.map((x) => x.t.id));
  // the goal a record of the hour is charged to: a ticket's first goal; a planner's first, from its
  // planners() row (its feature line may be on its branch only), else its feature's on main
  const plannerGoals = new Map();
  try { for (const p of planners()) plannerGoals.set(`plan-${p.feature}`, p.goals ?? []); } catch {}
  const goalOfTicket = (id) => ticketGoals(ts.get(id))[0]?.id ?? null;
  const goalOf = (r) => {
    if ((r.role === 'worker' || r.role === 'reviewer') && ts.has(r.who)) return goalOfTicket(r.who);
    if (r.role === 'planner') return plannerGoals.get(r.who)?.[0] ?? features().get(String(r.who).replace(/^plan-/, ''))?.goals?.[0] ?? null;
    return null;
  };
  const hour = spend.recs.filter(inHour);
  const goalRecs = new Map();
  for (const r of hour) { const g = goalOf(r); if (g) (goalRecs.get(g) ?? goalRecs.set(g, []).get(g)).push(r); }
  const goalIds = new Set([...goalRecs.keys()].filter((g) => poolHour(goalRecs.get(g)).new_hour > 0));
  for (const { t } of listed) { const g = goalOfTicket(t.id); if (g) goalIds.add(g); }
  const goals = [...goalIds].map((id) => ({ id, g: logGet(id), h: poolHour(goalRecs.get(id) ?? []) })).filter((x) => x.g)
    .sort((a, b) => b.h.new_hour - a.h.new_hour || a.id.localeCompare(b.id)).slice(0, 20)
    .map(({ id, g, h }) => ({ id, title: poolTitle(g.title) || id, ...(Number.isInteger(g.priority) ? { priority: g.priority } : {}), ...h }));
  const goalIndex = new Map(goals.map((g, i) => [g.id, i]));
  const workers = listed.map(({ t, since }) => {
    const g = goalIndex.get(goalOfTicket(t.id));
    const title = poolTitle(t.title);
    return { name: t.id, ...(title ? { title } : {}), ...(g !== undefined ? { goal: g } : {}), ...(workerState(t.id)?.phase ? { phase: workerState(t.id).phase } : {}), since: poolIso(since), tokens: poolTokens(own.get(t.id) ?? [], reviews.get(t.id) ?? [], { since, end: now, hour: true, s, spend }) };
  });
  const other = poolHour(hour.filter((r) => !((r.role === 'worker' || r.role === 'reviewer') && listedIds.has(r.who))));
  const prev = poolPrevious();
  const recent = poolRecent(ts, now, new Set(ts.size ? [...ts.values()].filter(countsAsWorker).map((t) => t.id) : []), prev).map(({ id, why, at }) => {
    const t = ts.get(id);
    const title = poolTitle(t?.title);
    const since = poolSince(id) ?? at;
    return { name: id, ...(title ? { title } : {}), left_at: poolIso(at), why, tokens: poolTokens(own.get(id) ?? [], reviews.get(id) ?? [], { since, end: at, hour: false, s, spend }) };
  });
  const cap = typeof s.max_active_tickets === 'number' && s.max_active_tickets > 0 ? s.max_active_tickets : undefined;
  return { v: 1, at: poolIso(now), hour_end: poolIso(now), ...(cap !== undefined ? { cap } : {}), ready: poolReady(ts), planners: plannerSlots(planners()), goals, workers, recent, other };
}
// Write it, atomically, for the supervisor only. Never costs the run it follows: a throw, or a die
// inside it, is swallowed, and nothing is said.
export function writePoolRecord() {
  if (process.env.DEVTEAM_ROLE !== 'supervisor') return;
  // a die inside throws, unsaid (dieThrows); a direct process.exit throws too
  const exit = process.exit, dieWas = dieThrows;
  process.exit = (code) => { throw new Error(`stopped with exit ${code}`); };
  setDieThrows((true));
  const file = poolFile(), tmp = `${file}.${process.pid}.tmp`;
  try {
    if (process.env.DEVTEAM_TEST_POOL_FAIL === 'die') die('pool record failed (test)');
    const text = JSON.stringify(poolRecord());
    if (poolProblem(text)) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  } catch {
    try { fs.rmSync(tmp, { force: true }); } catch {}
  } finally { process.exit = exit; setDieThrows((dieWas)); }
}
/* pool-record end */

// Chat answers of the last week whose quoted words aren't in an owner-typed line of the supervisor's
// own transcript (Claude Code's only; real owner lines are userType "external"). Only what the tail
// read by supervisorTranscript covers is checked: no transcript, or an older answer, says nothing.
export const CHAT_QUOTE_WINDOW_MS = 7 * 24 * 3600000;
export function chatQuotesNotFound() {
  if (!/^claude(\s|$)/.test(loadSettings().resume_command)) return [];
  const recent = [...questions().filter((q) => q.channel === 'chat' && q.said && Date.now() - Date.parse(q.answered_at) < CHAT_QUOTE_WINDOW_MS), ...logObjects('question').filter((q) => q.owner_said && !q.owner_said_turn && Date.now() - Date.parse(q.created_at) < CHAT_QUOTE_WINDOW_MS).map((q) => ({ id: q.id, said: q.owner_said, answered_at: q.created_at, turns_too: true })),
    // the owner's correction recorded from chat (correct --from-chat): its words, as an answer's (a hold
    // lifted from a turn is checked against its turn instead, in threadAnswersUnbound)
    ...[...logObjects('decision'), ...logObjects('act')].map((o) => ({ o, x: correctionOf(o) })).filter(({ x }) => x?.channel === 'chat' && typeof x.said === 'string' && writerClass(x.by) === 'owner' && Date.now() - Date.parse(x.at) < CHAT_QUOTE_WINDOW_MS).map(({ o, x }) => ({ id: o.id, said: x.said, answered_at: x.at }))];
  const t = recent.length ? supervisorTranscript() : null;
  if (!t) return [];
  const from = Date.parse(t.entries.find((o) => o?.timestamp)?.timestamp);
  const norm = (x) => x.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();
  const typed = t.entries.filter((o) => o?.type === 'user' && o.userType === 'external' && !o.isMeta && !o.isSidechain).map((o) => { const c = o.message?.content; return norm(typeof c === 'string' ? c : Array.isArray(c) ? c.filter((x) => x?.type === 'text').map((x) => x.text).join(' ') : ''); });
  // typed while the agent was mid-turn: the transcript has these as queued attachments
  typed.push(...t.entries.filter((o) => o?.type === 'attachment' && o.attachment?.type === 'queued_command' && o.origin?.kind === 'human' && typeof o.attachment.prompt === 'string').map((o) => norm(o.attachment.prompt)));
  // what the box's operator typed in (box-tell) arrives the same way, and isn't the owner
  const owners = typed.filter((x) => !x.startsWith('from the operator ('));
  // a question's --owner-said may quote what the owner wrote in a thread on the hub instead
  // (the owner's own turns, said before the question and within the window, as the transcript's are)
  const turns = logObjects('turn').filter((u) => u.created_by === 'owner' && typeof u.text === 'string');
  const inTurns = (q, said) => turns.some((u) => u.created_at <= q.answered_at && Date.parse(q.answered_at) - Date.parse(u.created_at) < CHAT_QUOTE_WINDOW_MS && norm(u.text).includes(said));
  return recent.filter((q) => { const said = norm(q.said).replace(/^["'\s]+|["'.!?\s]+$/g, ''); return Date.parse(q.answered_at) >= from && !owners.some((x) => x.includes(said)) && !(q.turns_too && inTurns(q, said)); });
}
// Everything the owner's words in a thread bound, checked after the fact for lines written some other
// way than the writers (checkLine checks only their shape). Each line gives its first failing reason.
// A whole-turn answer (answer --from-turn): the turn is the owner's, its words are what the line says,
// it is in the question's thread, newer than the question, an Inbox question was named in the turn's
// thread before it, or the thread is about it (questionBound), the turn has no clause binding before it, and no whole-turn answer
// cites it before. A clause answer (said_at), a hold lifted from a turn (owner_said_turn) and a
// correction from a thread (corrected.turn): the turn is the owner's, in the right thread, its raw
// slice is the words and whole clauses (clauseBounds), and no binding before it on the turn overlaps
// it; then a clause answer's answer_seen is the newest owner turn at the answer, a lifted hold's turn
// is newer than the no, and a correction's thread is about its record or the act that carried it out.
export function threadAnswersUnbound() {
  const { objects, lines: all } = readLog();
  const order = new Map(all.map((l, i) => [l, i]));
  const sorted = [...all].sort((a, b) => String(a.at).localeCompare(String(b.at)) || order.get(a) - order.get(b));
  const before = (a, b) => String(a.at) < String(b.at) || (a.at === b.at && order.get(a) < order.get(b));
  const bindings = new Map();
  const boundBefore = (l, uid) => (bindings.get(uid) ?? (bindings.set(uid, turnBindings(sorted, uid)), bindings.get(uid))).filter((b) => before(b.line, l));
  // slice clamps, so the span must also lie inside the turn (final-1b F2)
  const sliceWhy = (u, said, at, what) => (!Array.isArray(at) || typeof said !== 'string' || at[1] > u.text.length || u.text.slice(at[0], at[1]) !== said ? `gives words that aren't what the turn says${what}`
    : !clauseBounds(u.text, at[0], at[1]) ? `binds part of a clause${what}, not whole clauses` : null);
  // (fix 17: a clause beside the whole answer of the question its turn was written to is an instruction)
  const overlapWhy = (l, u, span, instruction = false) => { const b = boundBefore(l, u.id).find((x) => spansOverlap(x.span, span) && !(instruction && answerOfBound(u, x))); return b ? `overlaps words of the turn that already bound ${b.id}` : null; };
  const turnWhy = (uid) => { const u = typeof uid === 'string' ? logGet(uid) : null; return u?.type !== 'turn' ? [null, `names no turn that exists (${uid ?? 'none'})`] : u.created_by !== 'owner' ? [u, `cites a turn that is ${['supervisor', 'responder'].includes(u.created_by) ? `the ${u.created_by}` : u.created_by}'s, not the owner's`] : [u, null]; };
  // the newest owner turn in the thread before the line, by the log's order (a turn in the same
  // millisecond, appended after it, wasn't there to read)
  const newestOwnerTurn = (thread, l) => sorted.filter((x) => x.type === 'turn' && x.op === 'new' && x.thread === thread && writerClass(x.by) === 'owner' && before(x, l)).pop()?.id ?? null;
  const afterWhy = (u, l) => (u.created_at > l.at ? `cites a turn written after it (${u.id})` : null);
  // fix 19 (a chip is a reservation): whether a question was open at a line (no owner answer that counts, no
  // default, no withdrawal before it); the question a turn was kept for then; and a second decision from a turn
  // that carried a chip, by what the log held before the line
  const closedAt = new Map();
  for (const x of sorted) if (x.type === 'question' && x.op === 'set' && !closedAt.has(x.id) && ((x.answer !== undefined && writerClass(x.by) === 'owner' && !rebindVoided(x, sorted)) || ['defaulted', 'withdrawn'].includes(x.status))) closedAt.set(x.id, x);
  const keptAt = (u, l) => reservedFor(u, (qid) => !closedAt.has(qid) || !before(closedAt.get(qid), l));
  const secondAt = (u, l, id) => (chipOf(u) ? [...turnDecisions(sorted.filter((x) => before(x, l)), u.id, objects).keys()].find((x) => x !== id) ?? null : null);
  const decisionAt = (u, l, id, what) => { const k = keptAt(u, l); if (k) return `settles a decision from a turn kept for ${k}, still open then (${what}): only its answer and plain instructions are recorded from it`; const o = secondAt(u, l, id); return o ? `is a second decision from one owner turn (${what}; it was already the source of ${o})` : null; };
  const found = [];
  for (const l of sorted) {
    let why = null;
    // round 11: the owner's new answer to a detail question, from a thread: their turn, in its thread,
    // one on it, or one where the supervisor named it first; the words a whole-clause slice of it
    if (l.type === 'question' && l.op === 'set' && l.channel === 'thread' && isObj(l.corrected)) {
      const q = logGet(l.id);
      const [u, w] = turnWhy(l.corrected.turn);
      const ref = w ? null : logGet(u.thread)?.subject?.ref ?? null;
      // (round 24, AT F2: as any answer from a turn: never one kept for another open question's answer (the owner's
      // chip), nor one written to another question until that one is free, and one decision a turn at most)
      const free = !w && !!boundTo(u) && !keptAt(u, l);
      why = w ?? (!(q?.thread && u.thread === q.thread) && ref !== `question:${l.id}` && !questionNamed(objects, u.thread, l.id, u.created_at) ? 'answers again from a thread not on the question, where the supervisor hadn\'t named it before the turn'
        : keptAt(u, l) && keptAt(u, l) !== l.id ? `answers again from a turn kept for ${keptAt(u, l)}, still open then: only its answer and plain instructions are recorded from it`
          : boundElsewhere(u, l.id) && !free ? `answers again from a turn written to ${u.planner_named || 'no question alone'}, not to ${l.id}`
            : afterWhy(u, l) ?? sliceWhy(u, l.corrected.said, l.corrected.said_at, '') ?? overlapWhy(l, u, l.corrected.said_at) ?? decisionAt(u, l, l.id, 'a new answer to a detail question'));
    } else if (l.type === 'question' && l.op === 'set' && l.channel === 'thread' && Array.isArray(l.said_at)) {
      const q = logGet(l.id);
      const [u, w] = turnWhy(l.turn);
      why = w ?? (q?.thread !== u.thread ? 'cites a turn from another thread than the one the question was asked in'
        : q.about_turn !== u.id ? `answers a question asked about another turn (${q.about_turn ?? 'none'})`
          // (fix 17: a clause of a turn written to another question, asked about this turn, is the owner's
          // instruction, as the --said path records it)
          // (fix 19: on a turn kept for an open question, only a plain instruction; once free, one decision)
          : (() => { const what = boundAskWhy(q) ?? (l.autonomy != null ? 'an autonomy direction' : l.standing_rule ? 'a standing rule' : null); return what ? decisionAt(u, l, l.id, what) : null; })()
          ?? afterWhy(u, l) ?? sliceWhy(u, l.said, l.said_at, '') ?? overlapWhy(l, u, l.said_at, true)
            ?? (l.answer_seen !== newestOwnerTurn(u.thread, l) ? `gives answer_seen ${l.answer_seen ?? 'none'}, not the newest owner turn the answer should have read (${newestOwnerTurn(u.thread, l)})` : null));
    } else if (l.type === 'question' && l.op === 'set' && l.channel === 'thread') {
      const q = logGet(l.id);
      const [u, w] = turnWhy(l.turn);
      const earlier = w ? [] : boundBefore(l, u.id);
      const clause = earlier.find((b) => b.span && !(q && (boundTo(u) === q.id || typeof l.rebind === 'string') && instructionOf(u, b, objects)));
      const whole = earlier.find((b) => !b.span && b.kind === 'answer');
      // fix 19: --rebind, a turn bound to one planner question recorded as another's; a turn free once its own
      // question was recorded or closed, answering a question not a planner's as any turn does
      const planQ = writerClass(q?.created_by) === 'planner';
      const rebound = !w && q && typeof l.rebind === 'string' ? rebindWhy(u, q.id, objects) : null;
      const free = !w && q && !!boundTo(u) && !keptAt(u, l) && !planQ;
      why = w ?? (l.said !== u.text ? "gives words that aren't what the turn says"
        : q?.thread && u.thread !== q.thread ? 'cites a turn from another thread than the one the question was asked in'
          // a planner's question by the kit's snapshot on the turn, where it has one (ownerWroteSince)
          : q && !(writerClass(q.created_by) === 'planner' ? ownerWroteSince(u, q) : u.created_at > q.created_at) ? 'cites a turn from before the question was asked'
            : rebound ? `rebinds a turn it can't (${rebound})`
            : q && typeof l.rebind !== 'string' && boundElsewhere(u, q.id) && !free ? `cites a turn written to ${u.planner_named || 'no question alone'}, not to ${q.id}`
            : q && typeof l.rebind !== 'string' && !q.thread && !(free ? questionNamed(objects, u.thread, q.id, u.created_at) : questionBound(objects, u.thread, q.id, u.created_at, u)) && !(isDetailQ(q) && logGet(u.thread)?.subject?.ref === `question:${q.id}`) ? "cites a turn in a thread where the supervisor hadn't named the question before it"
              : q && secondAt(u, l, q.id) ? `is a second decision from one owner turn (it was already the source of ${secondAt(u, l, q.id)})`
              : clause ? `settles a whole turn that also has a clause binding (${clause.id})`
                : whole ? `cites a turn that already settled ${whole.id}` : null);
    } else if (l.type === 'question' && l.op === 'new' && typeof l.about_turn === 'string' && l.owner_said_turn === undefined && chipOf(logGet(l.about_turn)) && boundAskWhy(l) && decisionAt(logGet(l.about_turn), l, l.id, boundAskWhy(l))) {
      // fix 19: a decision asked about a turn kept for an open question, or a second from a turn (thread ask --turn refuses both)
      why = `is asked about ${l.about_turn} as a decision: it ${decisionAt(logGet(l.about_turn), l, l.id, boundAskWhy(l))}`;
    } else if (l.type === 'question' && l.op === 'new' && l.owner_said_turn !== undefined) {
      const [u, w] = turnWhy(l.owner_said_turn);
      const lifted = w ? null : decisionAt(u, l, l.id, 'lifting a no on a remediation');
      const rem = asList(l.blocks).find((b) => String(b).startsWith('remediation:'));
      const no = !w && rem ? remediationAnswers(rem, asList(l.blocks).find((b) => String(b).startsWith('release:')) ?? null).filter((a) => !a.run && a.at < l.at).pop() : null;
      why = w ?? (u.thread !== l.thread ? 'lifts a hold with a turn from another thread than the question\'s'
        : afterWhy(u, l) ?? sliceWhy(u, l.owner_said, l.owner_said_at, ' to lift a hold')
          ?? (no && !(u.created_at > no.at) ? `lifts a hold with a turn older than the no it lifts (the owner's, ${no.id})` : null) ?? lifted);
    } else if (['decision', 'act'].includes(l.type) && l.op === 'set' && l.channel === 'thread' && isObj(l.corrected) && l.corrected.turn !== undefined) {
      const [u, w] = turnWhy(l.corrected.turn);
      const ref = w ? null : logGet(u.thread)?.subject?.ref ?? null;
      const via = ref?.startsWith('act:') ? logGet(ref.slice(4)) : null;
      // or a detail question's thread, for an act the kit or detail wrote on its answer (as correct takes it)
      const dq = l.type === 'act' && isObj(logGet(l.id)?.detail) ? logGet(l.id).detail.q : null;
      why = w ?? (ref !== `${l.type}:${l.id}` && !(via?.type === 'act' && via.decision === l.id) && !(dq && ref === `question:${dq}`) ? `corrects from a thread about another record (${ref ?? 'nothing in particular'})`
        : l.type === 'act' && logGet(l.id)?.decision ? `corrects an act that carried out ${logGet(l.id).decision}; the decision is what's corrected`
          : afterWhy(u, l) ?? sliceWhy(u, l.corrected.said, l.corrected.said_at, '') ?? overlapWhy(l, u, l.corrected.said_at) ?? decisionAt(u, l, l.id, 'a correction'));
    }
    if (why) found.push({ id: l.id, why });
  }
  return found;
}
// ===== the Efficiency Score's data (the dashboard design's Efficiency section; kit-173) =====

