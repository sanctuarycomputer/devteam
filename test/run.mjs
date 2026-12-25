#!/usr/bin/env node
// The kit's test runner: node test/run.mjs [options] [file…]
//
// Runs the named test files, or every test/*.test.mjs, each in a process of its own:
// `node --test --test-reporter=tap <file>`, from the repo root, in a process group of its own. Each
// file's TAP is printed whole, under a `# <file>` header, when the file ends; a summary follows.
// It exits 0 only when every file's process exited 0 on every run; 1 on any failure or timeout,
// 2 on a usage error, 128 + the signal's number when interrupted. Node 18.15 or later (for
// --test-reporter), built-ins only.
//
//   --concurrency n      files at once (default DEVTEAM_TEST_CONCURRENCY, else 2). Files in the
//                        `alone` group run one at a time before any other.
//   --chrome-concurrency n
//                        files of the `chrome` group at once, within --concurrency: each starts a
//                        headless Chrome, so off CI they run one at a time while other files run
//                        beside them. Default DEVTEAM_TEST_CHROME_CONCURRENCY; else, when CI is set
//                        (to anything but empty, 0 or false), --concurrency; else 1.
//   --file-timeout s     every file's watchdog, in seconds. Without it: 600 for `chain` and for the
//                        files in LONG below, 300 for the rest. A file past its timeout is stopped
//                        and killed with its whole process tree, its tmux servers are killed and its
//                        temp folder removed, and the run fails with
//                        "timed out: <file> after <s> s (last test finished: <name>)". A file that
//                        took over 5/6 of its timeout is flagged "near timeout" in the summary.
//                        No --test-timeout is passed to node: the watchdog is the hang guard.
//                        With DEVTEAM_TEST_FIT_TIMEOUTS=1 (CI's test.yml sets it) and no --file-timeout,
//                        a file with a time in test/timings.json ("files", its slowest major) gets
//                        3 times that, 120 s to 300 s: a file that takes 5 s and hangs is stopped at
//                        120 s, not 300. The chain and LONG's files keep their 600 s. Its timeout line
//                        says it was fitted; and a file that passes in over STALE times its recorded
//                        time (and 40 s or more) prints "STALE TIME: …", so the times are refreshed
//                        before a watchdog fitted to them kills a passing file.
//   --group g[,g…]       only files in these groups, read from the files themselves:
//                          chain   test/kit.test.mjs
//                          alone   the files in ALONE below
//                          chrome  a file that imports ./lib/chrome.mjs
//                          rest    every other file
//   --shard i/n          the i-th of n shards (n from 1 to 16), dealt greedily by the weights in
//                        test/timings.json for the Node major running this (below). Stale weights
//                        cost balance, never a file.
//   --carry-alone k      with --shard: shard 1 also runs the `alone` group, in a step of its own
//                        before this one (CI's rest 1/n), so the alone files' times, summed (they
//                        run one at a time) and times k (the files this step runs at once), count
//                        against shard 1 before the deal: it is dealt that much less of the rest.
//                        Every shard of one deal must pass the same k, or a file lands in two or none.
//   --list               print the chosen files with their groups and timeouts; run nothing
//   --repeat n           run every chosen file n times; a failure on any run fails, and says which
//   --timings out.json   write each file's wall seconds, and the Node major they were measured on:
//                        { "run", "node": 22, "files": { "<file>": <seconds> } }
//
// On Linux the summary's last line is "cpu busy: <n>%": the share of the machine's CPU time, between
// the run's start and its end, that was neither idle nor waiting on I/O, from /proc/stat (or the file
// DEVTEAM_TEST_PROC_STAT names), for choosing CI's --concurrency (kit-1200). Off Linux,
// or with the file unreadable, there is no such line.
//
// test/timings.json: { "run", "source", "files": { "<file>": <seconds> }, "majors": { "18": { … },
// "20": { … }, … } }. A major's section in "majors" is that major's seconds for each file (its
// files from one CI run's --timings or summary rows); "files" is the largest across majors. A run
// on Node N deals by "majors"["N"]; a file missing from that section weighs
// that section's 90th percentile (of the chosen files it lists; see weightsFor). A major with
// no section (or one with no weight in it) uses "files" the same way, and with neither every file
// weighs 1. A sharded run prints its shard's files with no time once, after the summary rows:
// "unweighed on Node N …".
//
// test/flaky.json: the known flaky files, at most FLAKY_MAX, each { "reason", "cause", "until" } and
// optionally "tests": why it is listed (the evidence: the runs where it failed, then passed on the
// same commit), what is known of the cause and who owns its fix, the last day (YYYY-MM-DD, UTC) its
// entry counts, at most FLAKY_DAYS ahead (renew it with fresh evidence), and the names of the tests
// in it known to flake. A listed file that fails (or times out) runs once more, after the run's other
// files; passing then, it counts as passed, and the run prints "FLAKY: <file> …" with its first
// result and the entry's reason, in its row and after the summary. With "tests", only a failure of
// those tests is retried so: a failure of any other test of the file, or one with no failing test
// (a timeout, a crash, a hook), is treated as an unlisted file's. A test is named by its path, its
// parents' names and its own joined by " > " ("suite > test"; a top-level test by its name alone).
// A reason or cause that still starts with TODO counts for nothing: the entry needs its fix's owner. Failing again, it fails as any file does.
// An entry past its day, too far ahead, or missing a field, and a list over FLAKY_MAX, count for
// nothing; --repeat over 1 (which looks for flakes) never retries anything.
// An unlisted file that fails is retried once too, to tell a flake from a real failure, when at most
// DETECT_MAX unlisted files failed in the run (more is a broken change, not flakes), the first runs
// of those retried took at most DETECT_SECONDS together, and it isn't the chain. Its retry never
// passes the run: passing, it prints "NOT LISTED FLAKY: <file> …" and the test/flaky.json entry it
// would need, its evidence (this run, job, Node major and commit) and failing tests filled in, so it
// can be added once its cause and owner are. With no failing test (a crash, a timeout, a hook) it
// prints no entry, and says so: an entry without "tests" would pass any failure of the file.
// The FLAKY and NOT LISTED FLAKY lines are GitHub warnings on GitHub, and go to the step's summary
// ($GITHUB_STEP_SUMMARY) when it is set.
//
// Each file runs with TMPDIR set to a scratch folder of its own (under /tmp/dtr- where /tmp is
// writable), removed when the file ends, and DEVTEAM_TEST_SHARED_TMP naming the shared temp dir
// (port locks, the compile cache, and this runner's own tmux shim, which refuses tmux to any
// process whose private tmux folder is gone). SIGINT, SIGTERM and SIGHUP clean up every running
// file the same way before the runner exits.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliRead } from './lib/cli-source.mjs';

const here = fileURLToPath(import.meta.url);
export const ROOT = fs.realpathSync(path.resolve(path.dirname(here), '..'));
export const ALONE = ['test/bounds.test.mjs', 'test/browser-handover.close.test.mjs', 'test/browser-handover.close.mid.test.mjs', 'test/browser-handover.close.end.test.mjs'];
// Files known to run longer than 300 s get a longer watchdog here (kit-210 split dashboard.test.mjs).
// recurring-registry nears 300 s on CI's slowest runner (281 s on Node 18; kit-162 final-11 F2).
// upkeep-move-ended runs many kit commands per case: about 510 s on a loaded box.
// upkeep-never-paused runs 30 fixture cases: 255 to 292 s on CI's chrome shards (PR #892), at the 300 s cap.
// ack-budget waits on real clocks (ack windows, a move's minute ticking over): about 310 s here.
// dashboard-data-at-once waits on real builds and is load-sensitive: about 163 s on CI, up to 249 s
// on a loaded box, with a worst case near 280 s (its moving-log subtest alone may take 300 s).
// split-parity builds the real apps twice, once for each side of its parity run (kit-1986): 174 s at worst on CI with one build.
export const LONG = { 'test/split-parity.test.mjs': 600, 'test/recurring-registry.test.mjs': 600, 'test/auto-start.e2e.test.mjs': 600, 'test/auto-start.flight.e2e.test.mjs': 600, 'test/ack-budget.test.mjs': 600, 'test/dashboard-data-at-once.test.mjs': 600, 'test/upkeep-move-matrix.test.mjs': 600, 'test/upkeep-move-matrix-moves.test.mjs': 600, 'test/upkeep-move-ended.test.mjs': 900, 'test/upkeep-move-future.test.mjs': 900, 'test/upkeep-never-paused.test.mjs': 600 };
export const GROUPS = ['chain', 'alone', 'chrome', 'rest'];
// test/flaky.json (above): the files a failure retries once, by name. Never more than this many.
export const FLAKY_MAX = 20;
// An entry's until at most this many days after today: a quarantine is renewed with fresh evidence,
// never left to stand. A ready-made entry gets FLAKY_NEW_DAYS.
export const FLAKY_DAYS = 31;
export const FLAKY_NEW_DAYS = 14;
// Unlisted failing files are retried, to see if they are flakes, when at most DETECT_MAX unlisted
// files failed, and only as many as took DETECT_SECONDS together on their first runs (the retries
// must fit in the job's step).
export const DETECT_MAX = 3;
export const DETECT_SECONDS = 150;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const said = (v) => typeof v === 'string' && v.trim().length > 0;
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
// The list's entries that retry today, by file: { reason, cause, until, tests? }. An entry missing a
// field, with a "tests" that isn't a list of names, past its day or more than FLAKY_DAYS ahead, is
// left out, and so is every entry of a list over FLAKY_MAX. `skipped` says why.
export function flakyList(json, today = new Date().toISOString().slice(0, 10)) {
  const files = json && typeof json === 'object' && !Array.isArray(json) ? json.files : null;
  if (!files || typeof files !== 'object' || Array.isArray(files)) return { retry: new Map(), skipped: [] };
  const names = Object.keys(files);
  if (names.length > FLAKY_MAX) return { retry: new Map(), skipped: [`test/flaky.json lists ${names.length} files, over ${FLAKY_MAX}: no file is retried`] };
  const retry = new Map();
  const skipped = [];
  const latest = addDays(today, FLAKY_DAYS);
  for (const f of names) {
    const e = files[f];
    if (!e || !said(e.reason) || !said(e.cause) || !DAY.test(e.until ?? '') || Number.isNaN(Date.parse(e.until))) skipped.push(`${f}: its test/flaky.json entry needs reason, cause and until (YYYY-MM-DD): not retried`);
    else if (/^\s*TODO\b/i.test(e.reason) || /^\s*TODO\b/i.test(e.cause)) skipped.push(`${f}: its test/flaky.json entry's reason or cause still starts with TODO (fill in what is known and who owns the fix): not retried`);
    else if (e.tests !== undefined && (!Array.isArray(e.tests) || !e.tests.length || !e.tests.every(said))) skipped.push(`${f}: its test/flaky.json entry's tests must be a list of test names: not retried`);
    else if (e.until < today) skipped.push(`${f}: its test/flaky.json entry ran out on ${e.until}: not retried`);
    else if (e.until > latest) skipped.push(`${f}: its test/flaky.json entry's until ${e.until} is more than ${FLAKY_DAYS} days ahead (at most ${latest}): not retried`);
    else retry.set(f, { reason: e.reason, cause: e.cause, until: e.until, ...(e.tests ? { tests: e.tests } : {}) });
  }
  return { retry, skipped };
}
export const readFlaky = (root) => { try { return JSON.parse(cliRead(fs.readFileSync, fs, path.join(root, 'test', 'flaky.json'), 'utf8')); } catch { return null; } };
// The line a retried pass prints: never quiet, so a flake stays in sight.
export const flakyLine = (file, first, entry) => `FLAKY: ${file} ${first}, then passed on its one retry (test/flaky.json: ${entry.reason})`;

// The tests that failed in a file's TAP, each once, in order, by path: its parents' names and its
// own, joined by PATH_SEP ("suite > test"; a top-level test is its name alone). Every `not ok` at any
// depth but a TODO, a parent that failed only because a subtest did, a test cancelled because its
// parent ended, a hook's failure (it names no test: a suite's before, a test's beforeEach) and the
// per-file wrapper (its description is the file's path; never part of a path either).
export const PATH_SEP = ' > ';
export function failedTests(tap, file) {
  const lines = tap.split('\n');
  const unescape = (v) => v.replace(/\\([\\#])/g, '$1');
  const isFile = (name) => name === file || (path.isAbsolute(name) && name.endsWith(`/${file}`));
  const out = [];
  // the open `# Subtest:` names by their indent: a test's parents are those indented less than it
  let stack = [];
  for (let k = 0; k < lines.length; k++) {
    const sub = /^(\s*)# Subtest: (.*)$/.exec(lines[k]);
    if (sub) { stack = stack.filter((e) => e.indent < sub[1].length); stack.push({ indent: sub[1].length, name: unescape(sub[2]) }); continue; }
    const m = /^(\s*)not ok \d+(?: - (.*?))?(\s+# (?:SKIP|TODO)\b.*)?$/i.exec(lines[k]);
    if (!m || m[2] === undefined || m[3]) continue;
    const name = unescape(m[2]);
    if (isFile(name)) continue;
    // its YAML block: the lines below it indented deeper, up to its `...`
    let type = null;
    for (let j = k + 1; j < lines.length && lines[j].startsWith(`${m[1]}  `); j++) {
      const t = /^\s*failureType: '([^']*)'/.exec(lines[j]);
      if (t) { type = t[1]; break; }
      if (/^\s*\.\.\.\s*$/.test(lines[j])) break;
    }
    if (type === 'subtestsFailed' || type === 'cancelledByParent' || type === 'hookFailed') continue;
    const parents = stack.filter((e) => e.indent < m[1].length && !isFile(e.name)).map((e) => e.name);
    const full = [...parents, name].join(PATH_SEP);
    if (!out.includes(full)) out.push(full);
  }
  return out;
}
// Whether a listed entry covers a failure whose failing tests are `names` (paths, as failedTests
// gives them): always, without "tests"; with it, only when some test failed and every one that did
// is named there, by its whole path.
export const covers = (entry, names) => !!entry && (!entry.tests || (names.length > 0 && names.every((n) => entry.tests.includes(n))));

// Where a ready-made entry's evidence points: this GitHub run and job, or a local run.
export function runRef(env, major = nodeMajor()) {
  const sha = env.GITHUB_SHA ? `commit ${env.GITHUB_SHA.slice(0, 8)}` : 'commit unknown';
  if (!env.GITHUB_RUN_ID) return `a local run on Node ${major}, ${sha}`;
  const url = env.GITHUB_SERVER_URL && env.GITHUB_REPOSITORY ? ` ${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : '';
  return `run ${env.GITHUB_RUN_ID}${env.GITHUB_RUN_ATTEMPT ? ` attempt ${env.GITHUB_RUN_ATTEMPT}` : ''}${url}, job ${env.GITHUB_JOB ?? 'unknown'} on Node ${major}, ${sha}`;
}
// The test/flaky.json entry an unlisted flake would need: evidence from this run, a cause for a
// person to fill (what is known, and the ticket or PR that owns the fix; flakyList refuses it while
// it starts with TODO), FLAKY_NEW_DAYS to fix it. A file already listed for other tests keeps its
// entry, its tests joined with these. null when no test failed (a crash, a timeout, a hook): a
// ready entry then could only be a whole-file one, covering any failure of the file, so none is made.
export function readyEntry({ file, first, tests, ref, today, listed = null }) {
  if (!tests.length) return null;
  const seen = `${ref}: ${first} in ${tests.map((n) => JSON.stringify(n)).join(', ')}, then passed on its retry`;
  const e = listed
    ? { reason: `${listed.reason}; ${seen}`, cause: listed.cause, until: listed.until, ...(listed.tests ? { tests: [...new Set([...listed.tests, ...tests])] } : {}) }
    : { reason: seen, cause: 'TODO: what is known of the cause, and the ticket or PR that owns its fix', until: addDays(today, FLAKY_NEW_DAYS), tests };
  return `${JSON.stringify(file)}: ${JSON.stringify(e, null, 2)}`;
}
// What a flake with no failing test prints instead of an entry.
export const noEntryLine = (file) => `No ready entry for ${file}: no test failed in its first run (a crash, a timeout or a hook), and an entry without "tests" would let any failure of the file pass. Find the failing test in its log above, and list that test by its path.`;
// The unlisted failures retried to find flakes: none when over DETECT_MAX failed; never the chain;
// in order, while their first runs' seconds together stay within DETECT_SECONDS, so a broken change's
// job isn't pushed past its step's limit (which would lose the summary) by retries that fail anyway.
export function pickDetect(unlisted) {
  if (unlisted.length > DETECT_MAX) return [];
  let budget = DETECT_SECONDS;
  return unlisted.filter((r) => r.file !== 'test/kit.test.mjs' && r.seconds <= budget && (budget -= r.seconds) >= 0);
}
export const unlistedLine = (file, first, listed) => `NOT LISTED FLAKY: ${file} ${first}, then passed on its retry; ${listed ? 'test/flaky.json lists it for named tests only' : 'test/flaky.json does not list it'}, so the run fails. Add it, with the owner of its fix in "cause", to let a flake of it pass:`;
export class UsageError extends Error {}

const posInt = (flag, v, min = 1, max = Number.MAX_SAFE_INTEGER) => {
  if (!/^\d+$/.test(v ?? '') || Number(v) < min || Number(v) > max) throw new UsageError(`${flag} wants a whole number from ${min}${max < Number.MAX_SAFE_INTEGER ? ` to ${max}` : ' up'}, not ${JSON.stringify(v ?? '')}`);
  return Number(v);
};
const relOf = (root, abs) => {
  const rel = path.relative(root, abs);
  return rel.startsWith('..') || path.isAbsolute(rel) ? abs : rel.split(path.sep).join('/');
};

// CI is a machine of its own: there the chrome group keeps the run's concurrency
export const isCI = (env) => !!env.CI && !/^(0|false)$/i.test(env.CI);

export function parseArgs(argv, env, root = ROOT) {
  const o = { files: [], groups: null, shard: null, list: false, repeat: 1, timings: null, carryAlone: null, concurrency: null, chromeConcurrency: null, fileTimeout: null, fit: env.DEVTEAM_TEST_FIT_TIMEOUTS === '1' };
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    const val = () => { if (k + 1 >= argv.length) throw new UsageError(`${a} wants a value`); return argv[++k]; };
    if (a === '--list') o.list = true;
    else if (a === '--concurrency') o.concurrency = posInt(a, val());
    else if (a === '--chrome-concurrency') o.chromeConcurrency = posInt(a, val());
    // a day at most: setTimeout can't count past about 24.8 days, and no file needs a day
    else if (a === '--file-timeout') o.fileTimeout = posInt(a, val(), 1, 86400);
    else if (a === '--repeat') o.repeat = posInt(a, val());
    else if (a === '--timings') o.timings = val();
    else if (a === '--group') {
      o.groups = val().split(',').map((g) => g.trim()).filter(Boolean);
      const bad = o.groups.filter((g) => !GROUPS.includes(g));
      if (bad.length || !o.groups.length) throw new UsageError(`--group takes ${GROUPS.join(', ')}, not ${JSON.stringify(bad.join(',') || '')}`);
    } else if (a === '--shard') {
      const m = /^(\d+)\/(\d+)$/.exec(val());
      const i = m && Number(m[1]), n = m && Number(m[2]);
      if (!m || n < 1 || n > 16 || i < 1 || i > n) throw new UsageError(`--shard wants i/n with n from 1 to 16 and i from 1 to n, not ${JSON.stringify(argv[k])}`);
      o.shard = { i, n };
    } else if (a === '--carry-alone') o.carryAlone = posInt(a, val());
    else if (a.startsWith('-')) throw new UsageError(`unknown option ${a}`);
    else {
      let real;
      try { real = fs.realpathSync(a); } catch { throw new UsageError(`no such file: ${a}`); }
      if (!fs.statSync(real).isFile()) throw new UsageError(`not a file: ${a}`);
      const rel = relOf(root, real);
      if (!o.files.includes(rel)) o.files.push(rel);
    }
  }
  if (o.concurrency === null) o.concurrency = env.DEVTEAM_TEST_CONCURRENCY ? posInt('DEVTEAM_TEST_CONCURRENCY', env.DEVTEAM_TEST_CONCURRENCY) : 2;
  if (o.chromeConcurrency === null) o.chromeConcurrency = env.DEVTEAM_TEST_CHROME_CONCURRENCY ? posInt('DEVTEAM_TEST_CHROME_CONCURRENCY', env.DEVTEAM_TEST_CHROME_CONCURRENCY) : isCI(env) ? o.concurrency : 1;
  return o;
}

const CHROME_STATIC = /^\s*import\b[^;]*?['"]\.\/lib\/chrome\.mjs['"]/m;
// A dynamic import with no quote before it on its line, so one named inside a string isn't one.
// What that gives up: a dynamic import after a quote on the same line (`if (x === '1') await
// import(...)`) groups as rest. Put such an import on a line of its own; no kit file has one.
const CHROME_DYNAMIC = /^[^'"`\n]*\bimport\(\s*['"]\.\/lib\/chrome\.mjs['"]\s*\)/m;
export function groupOf(rel, src) {
  if (rel === 'test/kit.test.mjs') return 'chain';
  if (ALONE.includes(rel)) return 'alone';
  if (CHROME_STATIC.test(src) || CHROME_DYNAMIC.test(src)) return 'chrome';
  return 'rest';
}

export function timeoutOf(rel, group, override, seconds = null) {
  if (override) return override;
  // the chain and the LONG files are long on purpose (real clocks, many tests): never fitted below
  if (group === 'chain') return 600;
  if (LONG[rel]) return LONG[rel];
  return fitTimeout(300, seconds);
}
// DEVTEAM_TEST_FIT_TIMEOUTS: a file's watchdog from its time in test/timings.json, so a hung file
// that runs in seconds wastes 2 min, not 5. Three times its slowest major's time leaves room for a
// slow runner; 120 s at least, for the files that take seconds; the base (300 or 600) at most.
export const FIT = { factor: 3, floor: 120 };
// A passing file over STALE times its recorded time (and at least STALE_MIN s: below that the 120 s
// floor is 3 times it anyway) is said loudly: its fitted watchdog stands on an old time.
export const STALE = 1.5;
export const STALE_MIN = 40;
export const isStale = (seconds, recorded) => typeof recorded === 'number' && recorded >= 0 && seconds >= STALE_MIN && seconds > STALE * recorded;
export const staleLine = (file, seconds, recorded) => `STALE TIME: ${file} took ${seconds.toFixed(1)} s, ${(seconds / recorded).toFixed(1)} times its ${recorded} s in test/timings.json: refresh test/timings.json (its fitted watchdog is 3 times the old time)`;
export function fitTimeout(base, seconds) {
  if (typeof seconds !== 'number' || !(seconds >= 0)) return base;
  return Math.min(base, Math.max(FIT.floor, Math.ceil(FIT.factor * seconds)));
}
export const nearTimeout = (seconds, timeout) => seconds > (timeout * 5) / 6;

// A file with no time weighs an estimate: the 90th percentile (nearest rank) of the chosen files'
// listed times, or 1 with none listed. Assumed one of the heavier files, it is dealt early, so new
// heavy files go to different shards. The median let them pile onto one; size predicts a file's
// time too poorly (kit-1090: bytes and seconds rank-correlate at 0.06 on Node 18's CI times).
export const UNWEIGHED_RANK = 0.9;
export function weightsFor(files, timingsFiles) {
  const has = (f) => typeof timingsFiles?.[f] === 'number' && timingsFiles[f] >= 0;
  const listed = files.filter(has).map((f) => timingsFiles[f]).sort((a, b) => a - b);
  const estimate = listed.length ? listed[Math.ceil(UNWEIGHED_RANK * listed.length) - 1] : 1;
  return new Map(files.map((f) => [f, has(f) ? timingsFiles[f] : estimate]));
}

// start: each shard's weight before the deal (a step it runs besides these files), 0 where unset.
export function shard(files, weights, n, start = []) {
  const order = [...files].sort((a, b) => weights.get(b) - weights.get(a) || (a < b ? -1 : a > b ? 1 : 0));
  const shards = Array.from({ length: n }, (_, k) => ({ total: start[k] ?? 0, files: [] }));
  for (const f of order) {
    let best = shards[0];
    for (const s of shards) if (s.total < best.total) best = s;
    best.files.push(f);
    best.total += weights.get(f);
  }
  return shards.map((s) => s.files);
}

const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isWeight = (w) => typeof w === 'number' && w >= 0;
// The weights a run on this Node major deals by: its section of majors when that holds a weight, else files.
export function timingsFor(timings, major) {
  const section = isMap(timings?.majors) ? timings.majors[String(major)] : undefined;
  if (isMap(section) && Object.values(section).some(isWeight)) return section;
  return isMap(timings?.files) ? timings.files : {};
}
export const nodeMajor = (version = process.versions.node) => Number(version.split('.')[0]);
const readTimings = (root) => { try { return JSON.parse(cliRead(fs.readFileSync, fs, path.join(root, 'test', 'timings.json'), 'utf8')); } catch { return {}; } };
export function planRun(opts, root = ROOT, major = nodeMajor()) {
  const files = opts.files?.length ? opts.files : fs.readdirSync(path.join(root, 'test')).filter((f) => f.endsWith('.test.mjs')).sort().map((f) => `test/${f}`);
  const fitTimes = opts.fit && !opts.fileTimeout ? readTimings(root).files : null;
  const fitted = isMap(fitTimes) ? fitTimes : {};
  const all = files.map((file) => {
    const group = groupOf(file, cliRead(fs.readFileSync, fs, path.isAbsolute(file) ? file : path.join(root, file), 'utf8'));
    const recorded = isWeight(fitted[file]) ? fitted[file] : null;
    const timeout = timeoutOf(file, group, opts.fileTimeout ?? null, recorded);
    // fitted: what the timeout line and the stale check read; only where the fit set the watchdog
    return { file, group, timeout, ...(recorded !== null && opts.fit && !opts.fileTimeout && group !== 'chain' && !LONG[file] ? { recorded } : {}) };
  });
  let chosen = all.filter((p) => !opts.groups || opts.groups.includes(p.group));
  if (opts.shard) {
    const times = timingsFor(readTimings(root), major);
    // --carry-alone: shard 1 runs the alone files too, one at a time, in a step before this one
    const alone = opts.carryAlone ? all.filter((p) => p.group === 'alone' && !chosen.includes(p)).map((p) => p.file) : [];
    const carried = [...weightsFor(alone, times).values()].reduce((a, w) => a + w, 0) * (opts.carryAlone ?? 0);
    const mine = shard(chosen.map((p) => p.file), weightsFor(chosen.map((p) => p.file), times), opts.shard.n, [carried])[opts.shard.i - 1];
    const by = new Map(chosen.map((p) => [p.file, p]));
    // a dealt file with no time is marked, for the run's `unweighed` line
    chosen = mine.map((f) => ({ ...by.get(f), unweighed: !isWeight(times[f]) }));
  }
  return [...chosen.filter((p) => p.group === 'alone'), ...chosen.filter((p) => p.group !== 'alone')];
}

// The description on the last ok / not ok line in output order (TAP reports a test once it ends),
// directives stripped, never a per-file wrapper's line (its description is the file's path).
export function lastFinished(tap, file) {
  let last = null;
  for (const line of tap.split('\n')) {
    const m = /^\s*(?:not )?ok \d+(?: - (.*?))?(?:\s+# (?:SKIP|TODO)\b.*)?$/i.exec(line);
    if (!m || m[1] === undefined) continue;
    const name = m[1].replace(/\\([\\#])/g, '$1');
    if (name === file || (path.isAbsolute(name) && name.endsWith(`/${file}`))) continue;
    last = name;
  }
  return last;
}

export const childArgs = (file) => ['--test', '--test-reporter=tap', file];

// Once per sharded run, after the summary rows: the files of this shard that test/timings.json has
// no time for on this Node major, so the next refresh of it can name them.
export function unweighedLine(plan, major = nodeMajor()) {
  const names = plan.filter((p) => p.unweighed).map((p) => p.file);
  return names.length ? `unweighed on Node ${major} (no time in test/timings.json; dealt by an estimate): ${names.join(', ')}` : `unweighed on Node ${major}: none`;
}

export function rowFor({ file, run, seconds, result, timeout, repeat, flaky = null }) {
  return `${file}  ${seconds.toFixed(1)}  ${result}${flaky ? `, FLAKY (first run ${flaky})` : ''}${nearTimeout(seconds, timeout) ? ', near timeout' : ''}${repeat > 1 ? ` (run ${run})` : ''}`;
}

export function isEntry(argv1, metaUrl) {
  if (!argv1) return false;
  // both sides real: with --preserve-symlinks-main, import.meta.url keeps the symlinked path too
  try { return fs.realpathSync(argv1) === fs.realpathSync(fileURLToPath(metaUrl)); } catch { return false; }
}

// ---- running files ----

export const sharedDir = (env) => env.DEVTEAM_TEST_SHARED_TMP || os.tmpdir();
// Short, so tmux's socket paths stay under their length limit (macOS's os.tmpdir() is long).
export function scratchDir() {
  let tmp = false;
  try { tmp = fs.statSync('/tmp').isDirectory(); fs.accessSync('/tmp', fs.constants.W_OK); } catch { tmp = false; }
  return fs.mkdtempSync(tmp ? '/tmp/dtr-' : path.join(os.tmpdir(), 'dtr-'));
}

// The marker lib/kit.mjs's isShim looks for: a shim is never taken for the real tmux.
const MARK = 'tmux refused: TMUX_TMPDIR';
const isShim = (f) => { try { return cliRead(fs.readFileSync, fs, f, 'utf8').includes(MARK); } catch { return false; } };
export function realTmux(PATH) {
  for (const d of (PATH ?? '').split(path.delimiter).filter(Boolean)) {
    const f = path.join(d, 'tmux');
    try { fs.accessSync(f, fs.constants.X_OK); if (fs.statSync(f).isFile() && !isShim(f)) return f; } catch {}
  }
  return '';
}
// lib/kit.mjs's rule: tmux runs only while TMUX_TMPDIR is an existing private dt-tmux-* folder.
// This one sits in the shared dir, behind lib/kit.mjs's per-file shim on each child's PATH, and is
// never removed: a process that outlives its scratch folder (and kit's shim in it) still finds a
// shim, never the real tmux, and its folder is gone, so it is refused.
const shimText = (real) => `#!/bin/sh\ncase "$TMUX_TMPDIR" in */dt-tmux-*) [ -d "$TMUX_TMPDIR" ] && exec ${JSON.stringify(real || 'tmux-not-installed')} "$@" ;; esac\necho "tmux refused: TMUX_TMPDIR ($TMUX_TMPDIR) is not an existing private test directory" >&2\nexit 1\n`;
export function ensureShim(shared, PATH) {
  let isDir = false;
  try { isDir = fs.statSync(shared).isDirectory(); } catch {}
  if (!isDir) throw new UsageError(`DEVTEAM_TEST_SHARED_TMP (${shared}) is not a directory`);
  const text = shimText(realTmux(PATH));
  const uid = process.getuid ? process.getuid() : 0;
  const dir = path.join(shared, `devteam-test-tmux-shim-run-${uid}-${crypto.createHash('sha1').update(text).digest('hex').slice(0, 12)}`);
  const f = path.join(dir, 'tmux');
  // the shared dir may be /tmp, which other users write to: only a shim of this user's, that no one
  // else can change, is run
  const safe = (p) => { const st = fs.lstatSync(p); return !st.isSymbolicLink() && st.uid === uid && (st.mode & 0o022) === 0; };
  // mkdir's mode is narrowed by the umask; the chmod sets it whole, so every runner makes the same dir
  try { fs.mkdirSync(dir, { mode: 0o755 }); fs.chmodSync(dir, 0o755); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  if (!safe(dir) || (fs.existsSync(f) && !safe(f))) throw new UsageError(`unsafe shim at ${dir}: not this user's, or writable by others`);
  if (fs.existsSync(f) && cliRead(fs.readFileSync, fs, f, 'utf8') === text) return dir;
  const tmp = path.join(dir, `.tmux-${process.pid}`);
  fs.writeFileSync(tmp, text);
  fs.chmodSync(tmp, 0o755);
  fs.renameSync(tmp, f);
  return dir;
}

// Every socket under dir, by a walk that never follows a symlink (a Dirent's type is the link's
// own), whose real path is still under dir and all of whose names (hard links) are under dir too: a
// socket hard-linked in from outside has a name elsewhere, and is left alone. Nothing outside a
// file's scratch folder is touched. A dir that is itself a symlink isn't walked.
export function socketsUnder(dir) {
  let base;
  try { if (fs.lstatSync(dir).isSymbolicLink()) return []; base = fs.realpathSync(dir); } catch { return []; }
  const byInode = new Map();
  const walk = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isSocket()) {
        try {
          const r = fs.realpathSync(p);
          if (!r.startsWith(base + path.sep)) continue;
          const st = fs.lstatSync(p);
          const k = `${st.dev}:${st.ino}`;
          if (!byInode.has(k)) byInode.set(k, { nlink: st.nlink, names: [] });
          byInode.get(k).names.push(r);
        } catch {}
      }
    }
  };
  walk(base);
  return [...byInode.values()].filter((v) => v.names.length === v.nlink).flatMap((v) => v.names);
}

// A stream's end, or ms, whichever comes first: something else holding the pipe can't hold a file.
export function drain(stream, ms) {
  if (!stream || stream.readableEnded || stream.destroyed) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(done, ms);
    function done() { clearTimeout(t); stream.off('end', done); stream.off('close', done); resolve(); }
    stream.on('end', done);
    stream.on('close', done);
  });
}

// The port locks (lib/ports.mjs, in <shared>/devteam-kit-ports) held by the named pids that are
// gone. A process the runner SIGKILLs never runs its exit hook, and lib/ports.mjs frees a dead
// owner's lock only after an hour, so without this a few timeouts fill every block on the machine.
// A lock whose owner is alive is never freed, named or not.
const isAlive = (pid) => {
  try { process.kill(pid, 0); } catch (e) { return e.code === 'EPERM'; }
  return !/Z/.test(spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8', timeout: 2000 }).stdout ?? '');
};
export function freeLocks(shared, pids, alive = isAlive) {
  const d = path.join(shared, 'devteam-kit-ports');
  const want = new Set(pids.map(String));
  let names;
  try { names = fs.readdirSync(d); } catch { return []; }
  const freed = [];
  for (const n of names.filter((x) => x.endsWith('.lock'))) {
    const f = path.join(d, n);
    let owner;
    try { owner = cliRead(fs.readFileSync, fs, f, 'utf8').trim(); } catch { continue; }
    if (!want.has(owner) || alive(Number(owner))) continue;
    try { fs.rmSync(f); freed.push(Number(owner)); } catch {}
  }
  return freed;
}

// Steps 2 and 3 of a file's cleanup: its tmux servers (they detach, so no tree walk reaches them),
// then its scratch folder.
export function cleanupAfter(entry, tmux, shared) {
  if (shared && entry.killed?.length) {
    // what was killed dies in a moment: wait (2 s at most, by the clock) so its locks count as a
    // dead owner's; one still alive then keeps its lock
    const until = Date.now() + 2000;
    while (Date.now() < until && entry.killed.some(isAlive)) sleepSync(20);
    freeLocks(shared, entry.killed);
  }
  if (tmux) for (const s of socketsUnder(entry.dir)) spawnSync(tmux, ['-S', s, 'kill-server'], { timeout: 5000, stdio: 'ignore' });
  fs.rmSync(entry.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

// ---- stopping a file's process tree ----

// pid -> { ppid, stat } for every process on the machine (Linux and macOS)
export function snapshot() {
  const r = spawnSync('ps', ['-A', '-o', 'pid=,ppid=,stat='], { encoding: 'utf8', timeout: 5000 });
  if (r.status !== 0 || r.error) throw new Error(`ps failed: ${r.error?.message ?? r.stderr ?? `exit ${r.status}`}`);
  const m = new Map();
  for (const line of r.stdout.split('\n')) {
    const f = line.trim().split(/\s+/);
    if (f.length >= 3 && /^\d+$/.test(f[0])) m.set(Number(f[0]), { ppid: Number(f[1]), stat: f[2] });
  }
  return m;
}
// A signal sender that reports false, rather than throwing, for a pid that is gone (ESRCH) or not
// this user's (EPERM): neither is the walk's to stop, and the walk goes on.
export const signalWith = (send) => (pid, sig) => {
  try { send(pid, sig); return true; } catch (e) { if (e.code === 'ESRCH' || e.code === 'EPERM') return false; throw e; }
};
const sendSignal = signalWith((pid, sig) => process.kill(pid, sig));
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const STOPPED = /^T/;
const SETTLED = /^[TZ]/;

// Step 1 of a file's cleanup. The root is stopped first; then each snapshot stops every pid whose
// parent this walk stopped (that reaches children in process groups of their own), until a
// snapshot finds no new pid and every stopped pid shows stopped (signals land asynchronously) or
// has already exited (a zombie), for at most 2 s. Then SIGKILL goes, in reverse stop order
// (children before parents, the root last), to:
// - the root: the runner's own child, not yet reaped, so its pid is still its own;
// - every other pid this walk stopped that the final snapshot still shows stopped, under the parent
//   it had when stopped, or orphaned from a parent that has since exited (gone, or a zombie): a
//   stopped process can't exit, so its pid can't have been reused.
// Whatever the walk stopped and didn't kill, and that hasn't exited and still has its recorded
// parent (or an orphan's), is sent SIGCONT. One exception to "seen stopped": if ps fails partway,
// the last good snapshot can't show a stop landing, so what it showed under its recorded parent is
// killed without that check.
// What this doesn't defend against: a pid that exits and is reused by an unrelated process in the
// milliseconds between a snapshot and its SIGSTOP (it takes a wrap of pid_max). That process is
// then stopped, and left stopped (or killed, if its recorded parent has exited or ps failed).
export function stopTree(root, { snapshot: snap, signal, sleep, now } = {}) {
  if (!snap !== !signal) throw new Error('stopTree: snapshot and signal go together');
  snap ??= snapshot;
  signal ??= sendSignal;
  sleep ??= sleepSync;
  now ??= Date.now;
  const parentAt = new Map([[root, null]]);
  const stopped = [root];
  signal(root, 'SIGSTOP');
  let final = null;
  let error = null;
  let quietSince = null;
  const skipped = new Set();
  for (let round = 0; round < 1000; round++) {
    try { final = snap(); } catch (e) { error = e.message; break; }
    const fresh = [];
    for (const [pid, { ppid }] of final) if (!parentAt.has(pid) && !skipped.has(pid) && parentAt.has(ppid)) fresh.push([pid, ppid]);
    for (const [pid, ppid] of fresh) {
      if (signal(pid, 'SIGSTOP') === false) { skipped.add(pid); continue; }
      stopped.push(pid);
      parentAt.set(pid, ppid);
    }
    if (fresh.length) { quietSince = null; continue; }
    if (stopped.every((p) => !final.has(p) || SETTLED.test(final.get(p).stat))) break;
    quietSince ??= now();
    if (now() - quietSince > 2000) break;
    sleep(20);
  }
  final ??= new Map();
  const exited = (p) => !final.has(p) || /^Z/.test(final.get(p).stat);
  // still the process the walk stopped: under the parent it had then, or orphaned since
  const same = (p) => final.get(p).ppid === parentAt.get(p) || exited(parentAt.get(p));
  const ours = (p) => {
    if (p === root) return true;
    const cur = final.get(p);
    if (!cur) return false;
    if (error) return cur.ppid === parentAt.get(p);
    return STOPPED.test(cur.stat) && same(p);
  };
  const killed = [...stopped].reverse().filter(ours);
  for (const p of killed) signal(p, 'SIGKILL');
  const resumed = stopped.filter((p) => !killed.includes(p) && !exited(p) && same(p));
  for (const p of resumed) signal(p, 'SIGCONT');
  const unstopped = error ? [] : stopped.filter((p) => final.has(p) && !SETTLED.test(final.get(p).stat));
  return { stopped, killed, resumed, unstopped, error };
}

// stdout may be a pipe whose reader went away (`| head`): a write then fails with EPIPE, which
// runFiles treats as an interrupt. Until then, and after, writing never throws.
let outClosed = false;
const say = (text) => { if (outClosed) return; try { process.stdout.write(text); } catch { outClosed = true; } };

// Stops and kills a running file's tree (steps 2 and 3 follow when its child's exit fires).
function cleanup(entry) {
  // once per file: a second walk (an interrupt right after a timeout) would find only the root,
  // and replace the list of killed pids whose port locks are freed
  if (entry.exited || entry.killed) return;
  try {
    const r = stopTree(entry.child.pid);
    entry.killed = r.killed;
    if (r.error) entry.out.push(Buffer.from(`# run.mjs: the tree walk stopped early (${r.error}); killed what its last look showed\n`));
    if (r.resumed.length) entry.out.push(Buffer.from(`# run.mjs: stopped but not killed, so resumed: ${r.resumed.join(' ')}\n`));
  } catch (e) {
    sendSignal(entry.child.pid, 'SIGKILL');
    entry.killed = [entry.child.pid];
    entry.out.push(Buffer.from(`# run.mjs: tree walk failed: ${e.message}; killed the file's own process only\n`));
  }
}

function startFile(p, run, ctx) {
  const dir = scratchDir();
  // no empty entry: an empty PATH entry means the cwd
  const env = { ...process.env, TMPDIR: dir, DEVTEAM_TEST_SHARED_TMP: ctx.shared, PATH: [ctx.shimDir, ...(process.env.PATH ?? '').split(path.delimiter)].filter(Boolean).join(path.delimiter) };
  // run under node --test (as run.test.mjs does), node would see this and skip the file's tests
  delete env.NODE_TEST_CONTEXT;
  // tmux takes $TMUX's socket ahead of TMUX_TMPDIR: the session that ran the runner is never a file's
  delete env.TMUX;
  delete env.TMUX_PANE;
  const child = spawn(process.execPath, childArgs(p.file), { cwd: ROOT, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const entry = { file: p.file, run, timeout: p.timeout, child, dir, out: [], start: Date.now(), exited: false, timer: null, result: null, seconds: 0 };
  child.stdout.on('data', (b) => entry.out.push(b));
  child.stderr.on('data', (b) => entry.out.push(b));
  ctx.running.add(entry);
  entry.timer = setTimeout(() => {
    if (entry.exited || ctx.stopping) return;
    entry.result = 'timed out';
    entry.line = `timed out: ${entry.file} after ${entry.timeout} s (last test finished: ${lastFinished(Buffer.concat(entry.out).toString(), entry.file) ?? 'none'})${p.recorded !== undefined ? `; its watchdog fitted from its ${p.recorded} s in test/timings.json (DEVTEAM_TEST_FIT_TIMEOUTS)` : ''}`;
    say(`${entry.line}\n`);
    cleanup(entry);
  }, entry.timeout * 1000);
  entry.done = new Promise((resolve) => {
    let ended = false;
    const end = async (code, signal, error) => {
      if (ended) return;
      ended = true;
      entry.exited = true;
      clearTimeout(entry.timer);
      await Promise.all([drain(child.stdout, 2000), drain(child.stderr, 2000)]);
      child.stdout.destroy();
      child.stderr.destroy();
      try { cleanupAfter(entry, ctx.tmux, ctx.shared); } catch (e) { entry.out.push(Buffer.from(`# run.mjs: cleanup failed: ${e.message}\n`)); }
      entry.seconds = (Date.now() - entry.start) / 1000;
      entry.result ??= error ? `failed (${error.message})` : code === 0 ? 'ok' : code !== null ? `failed (exit ${code})` : `failed (signal ${signal})`;
      ctx.running.delete(entry);
      say(`# ${entry.file}${ctx.repeat > 1 ? ` (run ${run})` : ''}${p.retry === 'listed' ? ' (retry: it failed once, and test/flaky.json lists it)' : p.retry === 'detect' ? ' (retry: it failed once and test/flaky.json does not list it; this retry only tells a flake from a real failure, the run fails either way)' : ''}\n${Buffer.concat(entry.out).toString()}`);
      if (!/\n$/.test(Buffer.concat(entry.out).toString()) && entry.out.length) say('\n');
      resolve(entry);
    };
    child.on('exit', (code, signal) => end(code, signal));
    child.on('error', (e) => end(null, null, e));
  });
  return entry;
}

// The first file in the queue whose group is below its cap (a group with no cap always is), or -1.
export function nextIndex(queue, running, caps) {
  return queue.findIndex((p) => caps[p.group] === undefined || (running.get(p.group) ?? 0) < caps[p.group]);
}

// Runs items ([plan entry, run]) up to limit at once, in order but for a file whose group is at its
// cap, which waits while later files start. A place is filled when a file ends; the pool resolves with
// the results in end order once nothing runs and nothing more will start, and rejects if a file can't
// be started (runAll then cleans up what is running).
export function runPool(items, limit, ctx, caps = {}, start = startFile) {
  return new Promise((resolve, reject) => {
    const queue = [...items];
    const results = [];
    const running = new Map();
    let active = 0;
    let failed = false;
    const fail = (e) => { if (!failed) { failed = true; reject(e); } };
    const fill = () => {
      if (failed) return;
      try {
        while (!ctx.stopping && active < limit) {
          const k = nextIndex(queue.map(([p]) => p), running, caps);
          if (k < 0) break;
          const [[p, run]] = queue.splice(k, 1);
          const entry = start(p, run, ctx);
          active++;
          running.set(p.group, (running.get(p.group) ?? 0) + 1);
          entry.done.then((res) => {
            results.push(res);
            active--;
            running.set(p.group, running.get(p.group) - 1);
            fill();
          }, fail);
        }
      } catch (e) { return fail(e); }
      if (active === 0) resolve(results);
    };
    fill();
  });
}

// The steps of one run: the `alone` files one at a time, then every other file at the concurrency,
// the `chrome` group's files at most chromeConcurrency at once among them.
export function schedule(plan, concurrency, chromeConcurrency = concurrency) {
  return [{ files: plan.filter((p) => p.group === 'alone'), limit: 1 }, { files: plan.filter((p) => p.group !== 'alone'), limit: concurrency, caps: { chrome: chromeConcurrency } }].filter((st) => st.files.length);
}

// lib/cli-runner.mjs keeps V8's code cache in <shared>/devteam-kit-compile-cache. Each test runs
// the kit from a fresh temp repo, so every run adds entries for paths no later run uses, and nothing
// else ever removes them (6.7 GB on one box). Trimmed at the start of each run, oldest first, to
// half of maxBytes once it passes maxBytes: a missing entry only means V8 compiles that file again.
export function pruneCompileCache(shared, maxBytes = 512 * 1024 * 1024) {
  const root = path.join(shared, 'devteam-kit-compile-cache');
  // the shared dir may be /tmp, which others write to: trim only a real folder of this user's, never
  // what a link put there points at (links inside it aren't followed either: the walk takes files only)
  let st;
  try { st = fs.lstatSync(root); } catch { return 0; }
  if (!st.isDirectory() || (process.getuid && st.uid !== process.getuid())) return 0;
  // sizes are file lengths, not disk blocks, so du shows somewhat more than the cap
  const files = [];
  const walk = (d) => {
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.isFile()) { try { const st = fs.statSync(f); files.push({ f, size: st.size, mtime: st.mtimeMs }); } catch {} }
    }
  };
  walk(root);
  let total = files.reduce((n, x) => n + x.size, 0);
  if (total <= maxBytes) return 0;
  let removed = 0;
  for (const x of files.sort((a, b) => a.mtime - b.mtime)) {
    if (total <= maxBytes / 2) break;
    try { fs.rmSync(x.f, { force: true }); total -= x.size; removed++; } catch {}
  }
  return removed;
}

// The machine's CPU time from /proc/stat (Linux), for the summary's last line, "cpu busy: <n>%": its
// first line is `cpu user nice system idle iowait irq softirq steal guest guest_nice`, in ticks since
// boot. guest and guest_nice are already inside user and nice, so the total is the first eight; idle
// and iowait are the time not busy. null off Linux, or when the file can't be read or has no such line.
// DEVTEAM_TEST_PROC_STAT names another file (run.test.mjs, for an unreadable one).
export const PROC_STAT = '/proc/stat';
export function cpuSample(file = PROC_STAT, platform = process.platform) {
  if (platform !== 'linux') return null;
  let text;
  try { text = cliRead(fs.readFileSync, fs, file, 'utf8'); } catch { return null; }
  const m = /^cpu((?: +\d+){4,})[ \t]*$/m.exec(text);
  if (!m) return null;
  const v = m[1].trim().split(/ +/).map(Number);
  return { total: v.slice(0, 8).reduce((a, b) => a + b, 0), idle: v[3] + (v[4] ?? 0) };
}
// The busy share of the CPU time that passed between two samples; null without both, or with none passed.
export function cpuBusyLine(a, b) {
  if (!a || !b || !(b.total > a.total)) return null;
  const busy = b.total - a.total - (b.idle - a.idle);
  return `cpu busy: ${Math.round(Math.min(100, Math.max(0, (100 * busy) / (b.total - a.total))))}%`;
}
const sampleCpu = () => cpuSample(process.env.DEVTEAM_TEST_PROC_STAT || PROC_STAT);

async function runAll(opts, plan) {
  const cpu = sampleCpu();
  const shared = sharedDir(process.env);
  pruneCompileCache(shared);
  const ctx = { cpu, shared, shimDir: ensureShim(shared, process.env.PATH), tmux: realTmux(process.env.PATH), running: new Set(), repeat: opts.repeat, stopping: false };
  try {
    return await runFiles(opts, plan, ctx);
  } catch (e) {
    // the runner itself failed (a file that couldn't start, a bug): nothing it started is left
    // running unwatched
    ctx.stopping = true;
    const running = [...ctx.running];
    for (const en of running) { en.result ??= `failed (runner error: ${e.message})`; cleanup(en); }
    await Promise.all(running.map((en) => en.done));
    throw e;
  }
}

async function runFiles(opts, plan, ctx) {
  // Children have process groups of their own, so a terminal's Ctrl-C reaches only this process,
  // and a dropped session's SIGHUP too: each running file is cleaned up before it exits.
  // Its promise never settles: it ends in process.exit. Once it has begun, the run below waits on it
  // rather than going on to the summary, whichever of the two a file's end reaches first.
  const stopAll = (code) => {
    if (ctx.stopping) return ctx.stopped;
    ctx.stopping = true;
    ctx.stopped = (async () => {
      const running = [...ctx.running];
      // a file the watchdog already timed out stays `timed out`
      for (const e of running) { e.result ??= 'interrupted'; cleanup(e); }
      await Promise.all(running.map((e) => e.done));
      say('interrupted\n');
      process.stderr.write(`run.mjs: interrupted (${code === 141 ? 'its output closed' : `signal ${code - 128}`})\n`);
      process.exit(code);
    })();
    return ctx.stopped;
  };
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => stopAll(128 + os.constants.signals[sig]));
  // the reader of our output went away: stop as SIGPIPE would (128 + 13), cleaning up first
  process.stdout.on('error', (e) => { outClosed = true; if (e.code === 'EPIPE') stopAll(128 + os.constants.signals.SIGPIPE); });
  const results = [];
  for (let run = 1; run <= opts.repeat && !ctx.stopping; run++) {
    for (const st of schedule(plan, opts.concurrency, opts.chromeConcurrency)) {
      if (ctx.stopping) break;
      results.push(...await runPool(st.files.map((p) => [p, run]), st.limit, ctx, st.caps));
    }
  }
  // test/flaky.json's files that failed: once more each, after the rest (never with --repeat). And
  // a few unlisted ones, to tell a flake from a real failure: their retry never passes the run.
  const flaky = opts.repeat > 1 ? { retry: new Map(), skipped: [] } : flakyList(readFlaky(ROOT));
  const failedFirst = opts.repeat > 1 ? [] : results.filter((r) => r.result !== 'ok');
  for (const r of failedFirst) r.tests = failedTests(Buffer.concat(r.out ?? []).toString(), r.file);
  const listed = failedFirst.filter((r) => covers(flaky.retry.get(r.file), r.tests));
  const unlisted = failedFirst.filter((r) => !listed.includes(r));
  const detect = pickDetect(unlisted);
  const again = [...listed.map((r) => [r, 'listed']), ...detect.map((r) => [r, 'detect'])];
  if (again.length && !ctx.stopping) {
    const byFile = new Map(plan.map((p) => [p.file, p]));
    const how = new Map(again.map(([r, k]) => [r.file, k]));
    for (const st of schedule(again.map(([r, k]) => ({ ...byFile.get(r.file), retry: k })), opts.concurrency, opts.chromeConcurrency)) {
      if (ctx.stopping) break;
      for (const second of await runPool(st.files.map((p) => [p, 1]), st.limit, ctx, st.caps)) {
        const first = results.find((r) => r.file === second.file && r.result !== 'ok' && !r.retried);
        first.retried = true;
        if (second.result !== 'ok') first.result = `${first.result}, and on its retry ${second.result}`;
        // the retry's own time: the failed run's would inflate the weights --timings writes
        else if (how.get(first.file) === 'listed') Object.assign(first, { result: 'ok', flaky: first.result, seconds: second.seconds, line: null });
        else Object.assign(first, { unlistedFlaky: first.result, result: `${first.result}, then passed on its retry: flaky, not listed in test/flaky.json` });
      }
    }
  }
  // interrupted: no summary and no timings, only what stopAll prints before it exits
  if (ctx.stopped) await ctx.stopped;
  if (!plan.length) say('no files\n');
  else {
    say(`\nsummary: ${plan.length} file${plan.length === 1 ? '' : 's'}, concurrency ${opts.concurrency}\n`);
    for (const r of results) say(`${rowFor({ ...r, repeat: opts.repeat })}\n`);
    if (opts.shard) say(`${unweighedLine(plan)}\n`);
    // a passing file far over its recorded time: the time its watchdog was fitted from is stale
    const recordedOf = new Map(plan.filter((p) => p.recorded !== undefined).map((p) => [p.file, p.recorded]));
    for (const r of results) if (r.result === 'ok' && isStale(r.seconds, recordedOf.get(r.file))) { const l = staleLine(r.file, r.seconds, recordedOf.get(r.file)); say(`${l}\n${process.env.GITHUB_ACTIONS === 'true' ? `::warning title=STALE TIME::${l}\n` : ''}`); }
    // on GitHub also a warning, so the run's page shows it beside a green check
    const gh = process.env.GITHUB_ACTIONS === 'true';
    const summary = [];
    for (const r of results) if (r.flaky) { const l = flakyLine(r.file, r.flaky, flaky.retry.get(r.file)); say(`${l}\n${gh ? `::warning title=FLAKY::${l}\n` : ''}`); summary.push(`- ${l}`); }
    // an unlisted flake: the run fails, and says the entry it would need
    const today = new Date().toISOString().slice(0, 10);
    for (const r of results) {
      if (!r.unlistedFlaky) continue;
      const l = unlistedLine(r.file, r.unlistedFlaky, flaky.retry.get(r.file));
      const e = readyEntry({ file: r.file, first: r.unlistedFlaky, tests: r.tests ?? [], ref: runRef(process.env), today, listed: flaky.retry.get(r.file) ?? null });
      const body = e ?? noEntryLine(r.file);
      say(`${l}\n${body}\n${gh ? `::warning title=NOT LISTED FLAKY::${l}\n` : ''}`);
      summary.push(e ? `- ${l}\n\n\`\`\`json\n${e}\n\`\`\`\n` : `- ${l}\n\n  ${body}\n`);
    }
    if (summary.length && process.env.GITHUB_STEP_SUMMARY) { try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Flaky tests (test/run.mjs)\n\n${summary.join('\n')}\n\n`); } catch {} }
    // what of the list doesn't count: the whole list, or an entry for a file this run ran
    for (const why of flaky.skipped) { const f = /^(\S+\.test\.mjs):/.exec(why)?.[1]; if (!f || plan.some((p) => p.file === f)) say(`${why}\n`); }
  }
  const bad = results.filter((r) => r.result !== 'ok');
  for (const r of bad) if (r.line) say(`${r.line}\n`);
  for (const r of bad) say(`failed: ${r.file} (${r.result}${opts.repeat > 1 ? `, run ${r.run}` : ''})\n`);
  // the summary's last line: how busy the machine's CPUs were over the run (Linux)
  const busy = plan.length ? cpuBusyLine(ctx.cpu, sampleCpu()) : null;
  if (busy) say(`${busy}\n`);
  if (opts.timings) {
    const files = {};
    for (const r of results) files[r.file] = Math.max(files[r.file] ?? 0, Math.round(r.seconds * 10) / 10);
    fs.writeFileSync(opts.timings, `${JSON.stringify({ run: process.env.GITHUB_RUN_ID ?? null, node: nodeMajor(), files }, null, 2)}\n`);
  }
  return bad.length ? 1 : 0;
}

// --carry-alone only changes a deal: without --shard it does nothing, so say so rather than ignore it
export const carryWarning = (opts) => (opts.carryAlone && !opts.shard ? 'run.mjs: --carry-alone does nothing without --shard\n' : null);

async function main(argv) {
  let opts;
  let plan;
  try {
    opts = parseArgs(argv, process.env);
    if (carryWarning(opts)) process.stderr.write(carryWarning(opts));
    plan = planRun(opts);
    if (opts.list) {
      for (const p of plan) say(`${p.file}  ${p.group}  ${p.timeout} s\n`);
      return 0;
    }
    return await runAll(opts, plan);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    process.stderr.write(`run.mjs: ${e.message}\n`);
    return 2;
  }
}

if (isEntry(process.argv[1], import.meta.url)) process.exitCode = await main(process.argv.slice(2));
