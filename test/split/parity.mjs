#!/usr/bin/env node
// The parity run (parity@1). At a commit, build the cutover tree with the split tool, run the kit's
// own test suite in it beside the same suite at the commit itself, and report what isn't at 1:1.
//   node test/split/parity.mjs --at <sha> [--work <dir>]           every stage, in one work folder
//   node test/split/parity.mjs build --at <sha> --work <dir>        the tree, verify, apps, start-up, pages
//   node test/split/parity.mjs test --work <dir> --part '<part>'    one of test.yml's Node 24 parts, both sides
//   node test/split/parity.mjs report --at <sha> --work <dir>       parity.json and parity.md
// Options: --repo <dir> (default: this checkout), --split-dir <dir> (passed to split.mjs),
// --startup-runs n (default 50), --files f,… (only these test files, as one part), --main <ref> (main's
// tip, for merged tickets and page commits; default origin/main when it exists, else the sha), --json,
// --limit <minutes> (a part's own time limit, both sides together; default none).
// The test stage prints each test file as it starts and ends, to stderr. A part past its --limit is stopped:
// it names the files still running, keeps the results so far in its part file and exits 1.
// Exit 0 a clean report, 1 a report that isn't clean or a part cut short, 2 refused (nothing written).
// Node 18+, built-ins only; needs git and tar. It writes only inside its work folder. Run it whole on
// GitHub's runners, never on a shared machine.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const here = path.dirname(fileURLToPath(import.meta.url));

// test.yml's Node 24 parts, in its order (the test checks them against the file)
export const PARTS = [
  { part: 'chain', key: 'chain', groups: 'chain', shard: '' },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((i) => ({ part: `rest ${i}/15`, key: `rest-${i}`, groups: 'rest', shard: `${i}/15`, ...(i === 1 ? { alone: true } : {}) })),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ part: `chrome ${i}/8`, key: `chrome-${i}`, groups: 'chrome', shard: `${i}/8` })),
];
export const FILES_PART = { part: 'files', key: 'files', groups: '', shard: '' };
export const OLD_PAGES = ['index.html', 'hub.html', 'canvas.html', 'browser.html', 'devteam-ui.js', 'devteam-ui.css'].map((f) => `docs/devteam/dashboard/${f}`);
export const PAGES = [
  { page: 'dashboard', old: 'docs/devteam/dashboard/index.html', app: 'dashboard', route: '/' },
  { page: 'canvas', old: 'docs/devteam/dashboard/canvas.html', app: 'dashboard', route: '/view/canvas/' },
  { page: 'browser view', old: 'docs/devteam/dashboard/browser.html', app: 'dashboard', route: '/browser/' },
  { page: 'hub', old: 'docs/devteam/dashboard/hub.html', app: 'hub', route: '/' },
];
export const STARTUP_BOUND = 1.1;
// a file is slower in the tree when its time there is over SLOW_RATIO times its time at the source and over SLOW_MORE_S
// seconds more (kit-1874, the rule of d-20261215-084753030): information only, never a verdict
export const SLOW_RATIO = 1.5;
export const SLOW_MORE_S = 10;
// start-up with a compile cache, information only: runs a side, at most (kit-1874)
export const CACHE_RUNS = 10;
export const LIST_CAP = 200;
const ENTRY_MAX = 64 * 1024;
const BASELINE_FILE = 'test/split/parity.mjs';

export class Refusal extends Error {}
const gitEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') && !k.startsWith('DEVTEAM_')));
const run = (cmd, a, o = {}) => spawnSync(cmd, a, { maxBuffer: 1 << 30, encoding: 'utf8', env: gitEnv(), ...o });
export const gitOf = (repo) => (a, o) => { const r = run('git', ['-C', repo, ...a], o); return r.status === 0 ? r.stdout : null; };
export const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
export const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const gz = (buf) => zlib.gzipSync(buf, { level: 6 }).length;
export function writeJson(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(tmp, file);
}
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

// ---- TAP, as run.mjs prints it ----
// Each file's TAP under a `# <file>` header, then `summary: …` and one row per file. A file run
// again has a second header, ending "(retry: …)": its tests are read from that run alone. A test's name
// joins its parents' (from `# Subtest:` lines) with ' > '. A file whose row isn't ok and that has no
// failing test gives one { name: null } failure with the row's result.
const FILE_HEAD = /^# (test\/\S+\.test\.mjs)( \(retry: .*\))?$/;
const SUBTEST = /^( *)# Subtest: (.*)$/;
const RESULT = /^( *)(not )?ok \d+(?: - (.*?))?(?:\s+# (SKIP|TODO)\b.*)?$/i;
const ROW = /^(\S+\.test\.mjs)  (\d+(?:\.\d+)?)  (.*?)(?: \(run \d+\))?$/;
const unescape = (s) => s.replace(/\\([\\#])/g, '$1');
// A failing test's first error line and the line of its file that raised it, from the YAML block node's
// TAP reporter writes under its `not ok` (yaml: the block's lines, between `---` and `...`). error is the
// error's first non-empty line, cut past 200 characters with ' …[cut]' at its end; error_at is
// `<file>:<line>`, from the first stack frame in the test's own file (never one under node_modules), else
// from its location. null when
// the block has neither.
export function firstError(yaml, file) {
  const MAX = 200, CUT = ' …[cut]';
  const indent = (l) => /^ */.exec(l)[0].length;
  const base = yaml.reduce((m, l) => (l.trim() ? Math.min(m, indent(l)) : m), Infinity);
  // a key's value at the block's own indent: its lines (a |- or > block), or its one line unquoted
  const field = (key) => {
    const i = yaml.findIndex((l) => indent(l) === base && l.slice(base).startsWith(`${key}:`));
    if (i < 0) return null;
    const v = yaml[i].slice(base + key.length + 1).trim();
    if (/^[|>][-+0-9]*$/.test(v)) {
      const body = [];
      for (let j = i + 1; j < yaml.length && (!yaml[j].trim() || indent(yaml[j]) > base); j++) body.push(yaml[j].trim());
      return body;
    }
    if (v.startsWith("'")) return [v.replace(/^'|'$/g, '').replace(/''/g, "'")];
    if (v.startsWith('"')) { try { return [JSON.parse(v)]; } catch { return [v.slice(1, -1)]; } }
    return [v];
  };
  const lines = field('error')?.flatMap((l) => l.split('\n'));
  let error = lines?.find((l) => l.trim())?.trim() ?? null;
  if (error !== null && [...error].length > MAX) error = `${[...error].slice(0, MAX).join('')}${CUT}`;
  const own = new RegExp(`(?:^|/)${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:(\\d+):\\d+\\)?$`);
  const line = [...(field('stack') ?? []), ...(field('location') ?? [])].map((l) => (/\/node_modules\//.test(l) ? undefined : own.exec(l.trim())?.[1])).find(Boolean);
  const error_at = line ? `${file}:${line}` : null;
  return error === null && error_at === null ? null : { error, error_at };
}
// a file's failing tests by name: no parent of one that failed, and not node's entry named after the file
const failedNames = (tests, file) => {
  const names = [...new Set(tests.filter((t) => t.file === file && t.status === 'fail' && t.name !== file).map((t) => t.name))];
  return names.filter((n) => !names.some((m) => m.startsWith(`${n} > `)));
};
// cut: null, or the files still running when the run was cut short (kit-1946). That run printed no
// summary, so a file has no row: it finished only if it wasn't running and its TAP ends with node's totals. Every
// other one reads as timed out, whatever its tests so far say
export function parseTap(text, { cut = null } = {}) {
  const ended = new Set();
  let tests = [];
  const files = new Set();
  const rows = new Map();
  const secs = new Map(); // a file's seconds, from its last summary row
  const firstFailed = new Map(); // a retried file's tests that failed in its first run, by name
  let file = null, stack = [], inSummary = false;
  // yaml: the failing test whose YAML block is being read, the block's indent, its lines so far
  let yaml = null;
  const endYaml = () => { const e = yaml.open ? firstError(yaml.lines, yaml.t.file) : null; if (e) Object.assign(yaml.t, e); yaml = null; };
  for (const line of text.split('\n')) {
    if (yaml && !yaml.open) { if (line === `${yaml.ind}---`) { yaml.open = true; continue; } endYaml(); }
    else if (yaml) {
      if (line === `${yaml.ind}...`) { endYaml(); continue; }
      if (line.startsWith(yaml.ind) || !line.trim()) { yaml.lines.push(line); continue; }
      endYaml();
    }
    // runPart joins run.mjs outputs (rest 1/5: alone, then the shard): a file header ends a summary
    const h = FILE_HEAD.exec(line);
    if (h) { inSummary = false; file = h[1]; files.add(file); ended.delete(file); stack = []; if (h[2]) { firstFailed.set(file, failedNames(tests, file)); tests = tests.filter((t) => t.file !== file); } continue; }
    if (/^summary: \d+ files?, concurrency \d+$/.test(line)) { inSummary = true; file = null; continue; }
    if (inSummary) { const m = ROW.exec(line); if (m) { rows.set(m[1], m[3]); secs.set(m[1], Number(m[2])); files.add(m[1]); } continue; }
    if (!file) continue;
    if (/^# duration_ms \d/.test(line)) { ended.add(file); continue; }
    const s = SUBTEST.exec(line);
    if (s) { const d = s[1].length / 4; stack.length = d; stack[d] = unescape(s[2]); continue; }
    const r = RESULT.exec(line);
    if (!r || r[3] === undefined) continue;
    const d = r[1].length / 4;
    const name = [...stack.slice(0, d), unescape(r[3])].join(' > ');
    stack.length = d;
    const status = r[2] ? 'fail' : r[4] ? r[4].toLowerCase() : 'pass';
    const t = { file, name, status };
    tests.push(t);
    if (status === 'fail') yaml = { t, ind: `${r[1]}  `, lines: [], open: false };
  }
  if (yaml) endYaml();
  if (cut) for (const f of new Set([...files, ...cut])) if (cut.includes(f) || (!rows.has(f) && !ended.has(f))) { files.add(f); rows.set(f, 'timed out'); secs.delete(f); }
  for (const [f, result] of rows) {
    if (/^ok(, FLAKY \(first run .*\))?(, near timeout)?$/.test(result)) continue;
    if (!tests.some((t) => t.file === f && t.status === 'fail')) tests.push({ file: f, name: null, status: 'fail', why: result });
  }
  // timed_out: the files whose last run ran out of time. The tests it didn't reach are missing from
  // tests, so nothing can be said of them
  const timed_out = [...rows].filter(([, result]) => /^(?:.*, and on its retry )?timed out(?:, near timeout)?$/.test(result)).map(([f]) => f).sort();
  // crashed: the files whose last run a signal ended, or that failed beyond their tests. Node then adds a
  // failing entry named after the file, and may drop the tests that did run; a file with no failing test has
  // the nameless one above. Where a test failed and nothing else did, every test ran: that isn't a crash
  const crashed = [...rows].filter(([f, result]) => {
    const how = /^(?:.*, and on its retry )?failed \((.*)\)(?:, near timeout)?$/.exec(result)?.[1];
    return how !== undefined && (!/^exit \d+$/.test(how) || tests.some((t) => t.file === f && t.status === 'fail' && (t.name === null || t.name === f)));
  }).map(([f]) => f).sort();
  // seconds: each file's wall seconds from its summary row (kit-1874). A row's time is its first run's, unless a listed
  // flake's retry passed (`ok, FLAKY (first run …)`: the retry's own time, run.mjs). So a row that names a timed-out run
  // and isn't such an ok has none: its time is the watchdog's, not the file's. A file with no row never finished a run,
  // and has none either
  const timedOutRow = (result) => !/^ok(?:,|$)/.test(result) && result.includes('timed out');
  const seconds = Object.fromEntries([...secs].filter(([f]) => !timedOutRow(rows.get(f))).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  // retried: the files that passed only on their retry (kit-1953): how the first run ended, the tests that failed in
  // it, and whether test/flaky.json lists them (an unlisted one still fails, above). Information only
  const retried = [...rows].flatMap(([file, result]) => {
    const listed = /^ok, FLAKY \(first run (.*)\)(?:, near timeout)?$/.exec(result), unlisted = /^(.*), then passed on its retry: flaky, not listed in test\/flaky\.json(?:, near timeout)?$/.exec(result);
    return listed || unlisted ? [{ file, first: (listed ?? unlisted)[1], tests: firstFailed.get(file) ?? [], listed: !!listed }] : [];
  }).sort((a, b) => (a.file < b.file ? -1 : 1));
  return { files: [...files].sort(), tests, timed_out, crashed, seconds, retried };
}

// ---- the comparison: failing tests ----
// a file may repeat a test name: each occurrence is its own key (name, then its index among its twins)
const keyOf = (t) => `${t.file}\u0000${t.name}\u0000${t.nth ?? 0}`;
const numbered = (tests) => { const seen = new Map(); return tests.map((t) => { const k = `${t.file}\u0000${t.name}`; const nth = seen.get(k) ?? 0; seen.set(k, nth + 1); return { ...t, nth }; }); };
// partial (a part is missing): a file the tree side never ran isn't counted; the report names the part
export function compare(source0, tree0, { partial = false } = {}) {
  const source = { files: source0.files, tests: numbered(source0.tests) }, tree = { files: tree0.files, tests: numbered(tree0.tests) };
  const failing = [];
  const treeFiles = new Set(tree.files);
  const srcFail = new Set(source.tests.filter((t) => t.status === 'fail').map(keyOf));
  const treeBy = new Map(tree.tests.map((t) => [keyOf(t), t]));
  // a failing test keeps its first error line and where its file raised it (firstError), when TAP has them
  for (const t of tree.tests) if (t.status === 'fail') failing.push({ file: t.file, name: t.name, why: `fails in the tree${t.why ? ` (${t.why})` : ''}${srcFail.has(keyOf(t)) ? '; fails at the source too' : ''}`, ...(t.error !== undefined ? { error: t.error, error_at: t.error_at } : {}) });
  if (!partial) for (const f of source.files) if (!treeFiles.has(f)) failing.push({ file: f, name: null, why: 'not in the tree' });
  for (const t of source.tests) {
    if (t.status === 'skip' || t.name === null || !treeFiles.has(t.file)) continue;
    const u = treeBy.get(keyOf(t));
    if (!u) failing.push({ file: t.file, name: t.name, why: 'runs at the source, absent in the tree' });
    else if (u.status === 'skip') failing.push({ file: t.file, name: t.name, why: 'runs at the source, skipped in the tree' });
  }
  return failing;
}

// The retired list (parity-retired@1, test/split/ledger/retired/README.md), read at root (the source):
// one entry a test file. A listed test that ends in the tree as its entry says (absent, skipped, or
// failing with that first error) leaves failing and is counted in retired. An entry retires nothing and
// is stale when it is bad, its test file is gone or its text changed at the source, or one of its tests is
// gone, passes in the tree, ends another way, doesn't run at the source, or names a covering test that
// doesn't pass in the tree. A listed test that fails at the source stays failing. partial (a part is
// missing): an entry whose file, or covering file, one side never ran is neither judged nor applied.
export function readRetired({ root, source: source0, tree: tree0, failing, partial = false }) {
  const DIR = 'test/split/ledger/retired', MAX = 256 * 1024;
  const source = { files: source0.files, tests: numbered(source0.tests) }, tree = { files: tree0.files, tests: numbered(tree0.tests) };
  const srcFiles = new Set(source.files), treeFiles = new Set(tree.files);
  const treeBy = new Map(tree.tests.map((t) => [keyOf(t), t]));
  const kept = [...failing], retired = [], stale = [];
  const dir = path.join(root, DIR);
  // the folder, and each folder above it, is a real folder: a link is one stale row and nothing is read
  // through it; anything in it but README.md and plain .json entries is stale, never passed over
  const parts = DIR.split('/');
  for (let k = 1; k <= parts.length; k++) {
    const at = parts.slice(0, k).join('/');
    const st = fs.lstatSync(path.join(root, at), { throwIfNoEntry: false });
    if (!st) return { failing: kept, retired, stale };
    if (st.isSymbolicLink()) return { failing: kept, retired, stale: [{ entry: DIR, why: [`${at} is a link, not a folder`] }] };
    if (!st.isDirectory()) return { failing: kept, retired, stale: [{ entry: DIR, why: [`${at} is not a folder`] }] };
  }
  const names = [];
  for (const f of fs.readdirSync(dir).sort()) {
    const st = fs.lstatSync(path.join(dir, f));
    if (f === 'README.md' && st.isFile()) continue;
    if (st.isDirectory()) stale.push({ entry: `${DIR}/${f}`, why: ['not an entry: entries sit in the folder itself, not under it'] });
    else if (!f.endsWith('.json')) stale.push({ entry: `${DIR}/${f}`, why: ["not an entry: an entry's name ends in .json"] });
    else names.push(f);
  }
  const str = (v) => typeof v === 'string' && v.trim() !== '';
  const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const only = (v, ks) => Object.keys(v).filter((k) => !ks.includes(k));
  const who = (v) => v.trim().toLowerCase();
  for (const n of names) {
    const rel = `${DIR}/${n}`;
    const st = fs.lstatSync(path.join(dir, n));
    let e = null;
    if (!st.isFile()) { stale.push({ entry: rel, why: ['not a file'] }); continue; }
    if (st.size > MAX) { stale.push({ entry: rel, why: [`over ${MAX} bytes`] }); continue; }
    try { e = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (err) { stale.push({ entry: rel, why: [`not JSON (${err.message})`] }); continue; }
    // the shape, every field checked before any is used
    const bad = [];
    if (!obj(e)) bad.push('not an object');
    else {
      if (!str(e.file) || !e.file.startsWith('test/') || `${DIR}/${e.file.slice(5)}.json` !== rel) bad.push(`wants "file": "test/${n.replace(/\.json$/, '')}"`);
      if (typeof e.source_sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(e.source_sha256)) bad.push('wants "source_sha256": the source text\'s sha256, 64 hex');
      if (!Array.isArray(e.authors) || !e.authors.length || !e.authors.every(str)) bad.push('wants "authors": who wrote the port and the entry');
      if (!str(e.reviewer)) bad.push('wants "reviewer"');
      else if (Array.isArray(e.authors) && e.authors.some((a) => str(a) && who(a) === who(e.reviewer))) bad.push(`its reviewer ${e.reviewer} is one of its authors`);
      for (const k of only(e, ['file', 'source_sha256', 'authors', 'reviewer', 'tests'])) bad.push(`an unknown field "${k}"`);
      if (!Array.isArray(e.tests) || !e.tests.length) bad.push('wants "tests": one or more');
      else e.tests.forEach((t, i) => {
        const at = `tests[${i}]`;
        if (!obj(t)) { bad.push(`${at} is not an object`); return; }
        if (!str(t.name)) bad.push(`${at} wants "name"`);
        else if (e.tests.findIndex((u) => obj(u) && u.name === t.name) !== i) bad.push(`${at} names "${t.name}" twice`);
        if (!['absent', 'skipped', 'fails'].includes(t.tree)) bad.push(`${at} wants "tree": absent, skipped or fails`);
        if (t.tree === 'fails' ? !str(t.error) : t.error !== undefined) bad.push(`${at} wants "error" (its first error line) when, and only when, "tree" is fails`);
        if (!str(t.why)) bad.push(`${at} wants "why": why it can't run on the package`);
        for (const k of only(t, ['name', 'tree', 'error', 'why', 'covered_by', 'split_tool'])) bad.push(`${at} has an unknown field "${k}"`);
        const cov = obj(t.covered_by) && str(t.covered_by.file) && str(t.covered_by.name) && !only(t.covered_by, ['file', 'name']).length;
        const tool = obj(t.split_tool) && str(t.split_tool.ships_nothing) && str(t.split_tool.ci_job) && !only(t.split_tool, ['ships_nothing', 'ci_job']).length;
        if ((t.covered_by !== undefined) === (t.split_tool !== undefined) || (t.covered_by !== undefined && !cov) || (t.split_tool !== undefined && !tool)) bad.push(`${at} wants one of "covered_by": { "file", "name" } or "split_tool": { "ships_nothing", "ci_job" }`);
      });
    }
    if (bad.length) { stale.push({ entry: rel, why: bad }); continue; }
    const at = path.join(root, e.file);
    const text = fs.statSync(at, { throwIfNoEntry: false })?.isFile() ? fs.readFileSync(at, 'utf8') : null;
    if (text === null) { stale.push({ entry: rel, file: e.file, why: [`${e.file} is gone at the source`] }); continue; }
    if (sha256(text) !== e.source_sha256) { stale.push({ entry: rel, file: e.file, why: [`${e.file} has changed at the source since its review: sha256 ${sha256(text)}, the entry ${e.source_sha256}`] }); continue; }
    if (partial && (!srcFiles.has(e.file) || !treeFiles.has(e.file) || e.tests.some((t) => t.covered_by && !treeFiles.has(t.covered_by.file)))) continue;
    const problems = [], take = [];
    if (!srcFiles.has(e.file)) problems.push(`${e.file} didn't run at the source`);
    for (const t of e.tests) {
      const occs = source.tests.filter((s) => s.file === e.file && s.name === t.name);
      if (!occs.length) { problems.push(`"${t.name}" is gone at the source`); continue; }
      for (const o of occs) {
        if (o.status === 'skip') { problems.push(`"${t.name}" doesn't run at the source`); continue; }
        const u = treeFiles.has(e.file) ? treeBy.get(keyOf(o)) : undefined;
        const ends = !u ? 'absent' : u.status === 'skip' ? 'skipped' : u.status === 'fail' ? 'fails' : 'passes';
        if (ends === 'passes') problems.push(`"${t.name}" passes in the tree`);
        else if (o.status === 'fail') continue; // stays failing
        else if (ends !== t.tree) problems.push(`"${t.name}" ends ${ends} in the tree; the entry expects ${t.tree}`);
        else if (ends === 'fails' && (u.error ?? null) !== t.error) problems.push(`"${t.name}" fails in the tree with ${JSON.stringify(u.error ?? null)}; the entry expects ${JSON.stringify(t.error)}`);
        else take.push({ o, t });
      }
      if (t.covered_by) {
        const c = tree.tests.filter((s) => s.file === t.covered_by.file && s.name === t.covered_by.name);
        if (!c.length || c.some((s) => s.status !== 'pass')) problems.push(`"${t.name}": its covering test ${t.covered_by.file} > ${t.covered_by.name} doesn't pass in the tree`);
      }
    }
    if (problems.length) { stale.push({ entry: rel, file: e.file, why: problems }); continue; }
    for (const { o, t } of take) {
      const why = { absent: 'runs at the source, absent in the tree', skipped: 'runs at the source, skipped in the tree', fails: 'fails in the tree' }[t.tree];
      const i = kept.findIndex((f) => f.file === o.file && f.name === o.name && f.why === why && (t.tree !== 'fails' || f.error === t.error));
      if (i >= 0) kept.splice(i, 1);
      retired.push({ file: e.file, name: t.name, tree: t.tree, ...(t.error !== undefined ? { error: t.error } : {}), why: t.why, ...(t.covered_by ? { covered_by: t.covered_by } : { split_tool: t.split_tool }) });
    }
    // a file absent from the tree is one failing entry: it goes when every test the source ran there is retired
    if (!treeFiles.has(e.file) && source.tests.filter((s) => s.file === e.file && s.status !== 'skip').every((s) => take.some(({ o }) => o === s))) {
      const i = kept.findIndex((f) => f.file === e.file && f.name === null);
      if (i >= 0) kept.splice(i, 1);
    }
  }
  return { failing: kept, retired, stale };
}

// ---- the files slower in the tree (kit-1874) ----
// seconds: { source, tree }, each { file: seconds }. Only a file timed on both sides is judged; slowest in the tree
// first. ratio is null where the source took 0 s
export function slowFiles({ source = {}, tree = {} } = {}) {
  const num = (x) => typeof x === 'number' && Number.isFinite(x);
  return Object.keys(tree).filter((f) => Object.hasOwn(source, f) && num(source[f]) && num(tree[f]) && tree[f] > source[f] * SLOW_RATIO && tree[f] - source[f] > SLOW_MORE_S)
    .map((f) => ({ file: f, source_s: source[f], tree_s: tree[f], ratio: source[f] > 0 ? tree[f] / source[f] : null }))
    .sort((a, b) => b.tree_s - a.tree_s || (a.file < b.file ? -1 : 1));
}

// ---- git facts: merged tickets, their PR diffs, the baseline, page commits ----
const MERGE = /^Merge pull request #\d+ from [^/\s]+\/ticket\/(\S+)$/;
// mainline: the latest commit of main that sha holds (merge-base with the main ref), or sha itself when
// there is no main ref (a scheduled run on main, a local repo). A PR head's own history takes main in
// through second parents, so main's merges are read from main's first-parent line, never the PR's.
export function mainlineOf(git, sha, ref) {
  if (!ref || !(git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]) ?? '').trim()) return sha;
  return (git(['merge-base', sha, ref]) ?? '').trim() || sha;
}
export function history(git, mainline) {
  const shallow = (git(['rev-parse', '--is-shallow-repository']) ?? '').trim() === 'true';
  const merges = new Map(), place = new Map(); // place: 0 is main's latest commit
  for (const l of (git(['log', '--first-parent', '--format=%H%x09%s', mainline]) ?? '').split('\n')) {
    const [h, s] = l.split('\t');
    place.set(h, place.size);
    const m = MERGE.exec(s ?? '');
    if (m) merges.set(m[1], [...(merges.get(m[1]) ?? []), h]);
  }
  const diffs = new Map();
  const diffOf = (ticket) => {
    if (!diffs.has(ticket)) diffs.set(ticket, (merges.get(ticket) ?? []).flatMap((h) => (git(['diff', '--name-only', `${h}^1`, h]) ?? '').split('\n').filter(Boolean)));
    return diffs.get(ticket);
  };
  const mergedAfter = (ticket, commit) => (merges.get(ticket) ?? []).some((h) => place.get(h) < place.get(commit));
  // the { page, ticket } pairs in the carry-over entries the commit's own change added, read as it added them
  // (test/split/ledger/carry-over/README.md). One without a full ticket id says nothing
  const carriedOver = (commit) => (git(['diff', '--name-only', '-M', '--diff-filter=A', '-z', `${commit}^1`, commit, '--', 'test/split/ledger/carry-over']) ?? '').split('\0')
    .filter((f) => /^test\/split\/ledger\/carry-over\/[^/]+\.json$/.test(f)).flatMap((f) => {
      let named = [];
      try { named = Object.entries(JSON.parse(git(['show', `${commit}:${f}`])).pages); } catch {}
      return named.filter(([, ticket]) => typeof ticket === 'string' && /^[a-z][a-z0-9]*-\d+(-[a-z0-9]+)+$/.test(ticket)).map(([page, ticket]) => ({ page, ticket }));
    });
  return { shallow, merged: (ticket) => merges.has(ticket), mergedAfter, diffOf, carriedOver };
}

// a diff touches test <file> (a path under test/) when it changes it, or the overlay path that makes it
export function touchesTest(diff, file) {
  const f = file.replace(/^test\//, '');
  return diff.some((d) => {
    if (d === file) return true;
    if (new RegExp(`^test/split/overlay/[^/]+/files/test/${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`).test(d)) return true;
    const m = /^test\/split\/overlay\/[^/]+\/patches\/(.+)$/.exec(d);
    return !!m && (m[1] === `${f}.patch` || m[1] === `test/${f}.patch`);
  });
}

export const testEntryPath = (file) => `test/split/ledger/tests/${file.replace(/^test\//, '')}.json`;
export const readEntry = (root, rel) => {
  const p = path.join(root, rel);
  const st = fs.statSync(p, { throwIfNoEntry: false });
  if (!st) return { none: true };
  if (st.size > ENTRY_MAX) return { bad: `over ${ENTRY_MAX} bytes` };
  try { return { entry: JSON.parse(fs.readFileSync(p, 'utf8')) }; } catch (e) { return { bad: `not JSON (${e.message})` }; }
};
// An entry { file, ticket, sha256, source_sha256 }: ticket is the full ticket id (its branch is
// ticket/<id>); sha256 is the tree's text, source_sha256 the text at the source it was written against
// (null where that side has no such file). A change to either side voids it.
export function judgeTest({ file, treeText, sourceText, read, hist }) {
  const rel = testEntryPath(file);
  const { none, bad, entry } = read(rel);
  if (none) return { accepted: false, why: `no ledger entry ${rel}` };
  if (bad) return { accepted: false, why: `bad entry ${rel}: ${bad}` };
  if (!entry || typeof entry !== 'object' || entry.file !== file || typeof entry.ticket !== 'string' || !(typeof entry.sha256 === 'string' || entry.sha256 === null) || !(typeof entry.source_sha256 === 'string' || entry.source_sha256 === null)) return { accepted: false, why: `bad entry ${rel}: wants { "file": "${file}", "ticket", "sha256", "source_sha256" }` };
  const want = treeText === null ? null : sha256(treeText);
  if (entry.sha256 !== want) return { accepted: false, why: `the tree's text has sha256 ${want}, the entry ${entry.sha256}` };
  const was = sourceText === null || sourceText === undefined ? null : sha256(sourceText);
  if (entry.source_sha256 !== was) return { accepted: false, why: `the source's text has sha256 ${was}, the entry was written against ${entry.source_sha256}: ${file} changed on main since` };
  if (!hist.merged(entry.ticket)) return { accepted: false, why: hist.shallow ? `history too shallow to tell whether ${entry.ticket} merged` : `${entry.ticket} is not merged at this commit` };
  if (!touchesTest(hist.diffOf(entry.ticket), file)) return { accepted: false, why: `${entry.ticket}'s PR diff doesn't touch ${file} or the overlay path that makes it` };
  return { accepted: true, ticket: entry.ticket };
}

export function baselineOf(git, mainline) {
  const adds = (git(['log', '--first-parent', '--format=%H', '--diff-filter=A', mainline, '--', BASELINE_FILE]) ?? '').split('\n').filter(Boolean);
  return adds.length ? adds[adds.length - 1] : null;
}
export function pageCommits({ git, mainline, read, hist }) {
  const baseline = baselineOf(git, mainline);
  const out = { baseline, shallow: hist.shallow, unacknowledged: [], unported: [], ported: [], bad: [] };
  if (!baseline) { out.why = `no first-parent commit of main at ${mainline.slice(0, 8)} adds ${BASELINE_FILE}`; return out; }
  const commits = (git(['log', '--first-parent', '--format=%H', `${baseline}..${mainline}`, '--', ...OLD_PAGES]) ?? '').split('\n').filter(Boolean).reverse();
  for (const c of commits) {
    const pages = (git(['diff', '--name-only', `${c}^1`, c, '--', ...OLD_PAGES]) ?? '').split('\n').filter(Boolean);
    const rel = `test/split/ledger/pages/${c}.json`;
    const { none, bad, entry } = read(rel);
    if (none) {
      // the page ledger has no entry: what the commit's own carry-over entries say. A ticket merged before the
      // change, or with it, can't have ported it
      const named = hist.carriedOver(c).filter((n) => pages.includes(n.page));
      const left = pages.filter((p) => !named.some((n) => n.page === p));
      const open = named.filter((n) => !hist.mergedAfter(n.ticket, c));
      if (left.length || !named.length) out.unacknowledged.push({ commit: c, pages: left });
      if (open.length) out.unported.push({ commit: c, open });
      else if (named.length && !left.length) out.ported.push(c);
      continue;
    }
    const why = bad ?? (!entry || entry.commit !== c || !entry.pages || typeof entry.pages !== 'object' ? `wants { "commit": "${c}", "pages": { … } }` : pages.filter((p) => typeof entry.pages[p] !== 'string').map((p) => `names no ticket for ${p}`).join('; '));
    if (why) { out.bad.push({ commit: c, pages, why: `bad entry ${rel}: ${why}` }); out.unacknowledged.push({ commit: c, pages }); continue; }
    const open = pages.filter((p) => !hist.merged(entry.pages[p])).map((p) => ({ page: p, ticket: entry.pages[p] }));
    if (open.length) out.unported.push({ commit: c, open });
    else out.ported.push(c);
  }
  return out;
}

// ---- the tests' text: differing, unported node:vm ----
function walk(root, rel = 'test', acc = []) {
  const d = path.join(root, rel);
  if (!fs.statSync(d, { throwIfNoEntry: false })?.isDirectory()) return acc;
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const r = `${rel}/${e.name}`;
    if (r === 'test/split') continue;
    if (e.isDirectory()) walk(root, r, acc); else if (e.isFile()) acc.push(r);
  }
  return acc;
}
export async function findingChecks(root) {
  const dir = path.join(root, 'test', 'split', 'overlay');
  const areas = fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
  const checks = [];
  for (const a of areas) {
    const f = path.join(dir, a, 'finding.mjs');
    if (!fs.existsSync(f)) continue;
    const m = await import(pathToFileURL(f).href);
    if (typeof m.sameBeyondFinding === 'function') checks.push(m.sameBeyondFinding);
  }
  return checks;
}
// Two files the overlay's own rules write in the tree are the split's helpers, not tests: the tests
// area's test/lib/cli-source.mjs and the gateway area's test/lib/gateway-source.mjs. Where the source
// has no such file (change 'added') they are left out of the list, by these two literal names only, and
// named in `leftOut` (non-enumerable, so the list still deep-equals a plain array). A source that has
// one is compared and listed like any file. Ruling m-20261214-190849603.
export function differing({ source, tree, checks = [] }) {
  const SPLIT_HELPERS = [
    { file: 'test/lib/cli-source.mjs', why: "the split's helper, written by the tests area's rules" },
    { file: 'test/lib/gateway-source.mjs', why: "the split's helper, written by the gateway area's rules" },
  ];
  const files = [...new Set([...walk(source), ...walk(tree)])].sort();
  const out = [];
  for (const f of files) {
    const a = fs.existsSync(path.join(source, f)) ? fs.readFileSync(path.join(source, f)) : null;
    const b = fs.existsSync(path.join(tree, f)) ? fs.readFileSync(path.join(tree, f)) : null;
    if (a && b && a.equals(b)) continue;
    if (a && b && checks.some((c) => c(a.toString('utf8'), b.toString('utf8'), f))) continue;
    out.push({ file: f, change: !a ? 'added' : !b ? 'removed' : 'changed', treeText: b === null ? null : b.toString('utf8'), sourceText: a === null ? null : a.toString('utf8') });
  }
  const leftOut = [];
  const kept = out.filter((d) => {
    const h = SPLIT_HELPERS.find((x) => x.file === d.file);
    if (!h || d.change !== 'added') return true;
    leftOut.push({ file: h.file, why: h.why });
    return false;
  });
  Object.defineProperty(kept, 'leftOut', { value: leftOut, enumerable: false });
  return kept;
}
// A file reads an old page when, outside its comments, a read call's argument names the page as a path
// (spec §6): a string or template literal ending `dashboard/<page>.html`, a template literal ending
// `dashboard/${…}`, or `path.join(…, 'dashboard', '<page>.html')`, with no `apps/` before `dashboard`.
// A page named in a comment, in data or in a writeFileSync is not a read. Neither is a read through a
// folder constant (`path.join(DASH, f)`): none of today's unported files reads that way (plan-1 F15).
// The callees are fs's and the tests' own read helpers (`read` is the name they give theirs).
const PAGE = '(?:index|hub|canvas|browser)\\.html';
const READ_CALL = /(?<![\w$])(?:readFileSync|readFile|cliReadAsync|cliRead|fetch|read)\s*\(/g;
const PAGE_LITERAL = new RegExp(`(?<![\\w-])(?<!apps/)dashboard/(?:${PAGE}|\\$\\{[^}]*\\})$`);
const PAGE_JOIN = new RegExp(`(?<!['"\`]apps['"\`]\\s*,\\s*)['"\`]dashboard['"\`]\\s*,\\s*['"\`]${PAGE}['"\`]`);
// the text with each comment blanked; strings, templates and regex literals kept as they are. With
// mask, their insides are blanked too (same length), so a read call written inside a string isn't found.
export function stripComments(text, { mask = false } = {}) {
  let out = '', i = 0, prev = '';
  const n = text.length;
  while (i < n) {
    const c = text[i], d = text[i + 1];
    if (c === '/' && d === '/') { while (i < n && text[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const e = text.indexOf('*/', i + 2); const end = e < 0 ? n : e + 2; out += text.slice(i, end).replace(/[^\n]/g, ' '); i = end; continue; }
    if (c === '"' || c === "'" || c === '`' || (c === '/' && /[(,=:[!&|?{};+\-*%<>~^]|^$|\breturn$|\btypeof$/.test(prev))) {
      let j = i + 1, cls = false;
      while (j < n) {
        const e = text[j];
        if (e === '\\') { j += 2; continue; }
        if (c === '/') { if (e === '[') cls = true; else if (e === ']') cls = false; else if (e === '/' && !cls) break; else if (e === '\n') break; }
        else if (e === c) break;
        else if (c !== '`' && e === '\n') break;
        j++;
      }
      const lit = text.slice(i, j + 1);
      out += mask ? c + lit.slice(1, -1).replace(/[^\n]/g, ' ') + lit.slice(-1) : lit;
      i = j + 1; prev = 'x'; continue;
    }
    out += c; i++;
    if (!/\s/.test(c)) prev = /[\w$]/.test(c) ? (/[\w$]/.test(prev.slice(-1)) ? prev + c : c).slice(-6) : c;
  }
  return out;
}
// the argument text of the call whose "(" is at open: up to its matching ")", strings skipped
function callArgs(text, open) {
  let depth = 0;
  for (let j = open; j < text.length; j++) {
    const c = text[j];
    if (c === '"' || c === "'" || c === '`') { j++; while (j < text.length && text[j] !== c) { if (text[j] === '\\') j++; j++; } continue; }
    if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return text.slice(open + 1, j);
  }
  return text.slice(open + 1);
}
// (Not counted: a read call written inside a template literal's ${…}, since the masking blanks the whole literal;
// no test reads a page that way, kit-1007 task-1 F1.)
export function readsOldPage(text) {
  const code = stripComments(text), masked = stripComments(text, { mask: true });
  for (const m of masked.matchAll(READ_CALL)) {
    const args = callArgs(code, m.index + m[0].length - 1);
    if (PAGE_JOIN.test(args)) return true;
    for (const l of args.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) if (PAGE_LITERAL.test(l[2])) return true;
  }
  return false;
}
// retired: the run's retired tests (readRetired's, so a stale entry gives none); ran: every test either side
// ran. The tree's text is read without the calls of the retired tests, so a file is listed while anything
// else in it reads an old page: a live test, or a helper outside the retired test's own call. A call is left
// out only when it is sure to be the retired test: at the file's top level, its name written out, no subtest
// of it in the run (one has its own result, and may be live), and as many calls of that name as the run
// retired (kit-1950).
export function unportedVm({ source, tree, retired = [], ran = [] }) {
  const withoutRetired = (text, names) => {
    const masked = stripComments(text, { mask: true });
    let code = stripComments(text);
    const depth = (end) => { let n = 0; for (const c of masked.slice(0, end)) n += '([{'.includes(c) ? 1 : ')]}'.includes(c) ? -1 : 0; return n; };
    const calls = [];
    for (const m of masked.matchAll(/(?<![\w$.])(?:test|nodeTest)\s*\(/g)) {
      const open = m.index + m[0].length - 1, end = open + 1 + callArgs(masked, open).length;
      const name = /^\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1\s*,/.exec(code.slice(open + 1, end));
      if (name && masked[end] === ')' && depth(m.index) === 0) calls.push({ name: name[2].replace(/\\(.)/g, '$1'), open, end });
    }
    for (const c of calls) {
      if (calls.filter((x) => x.name === c.name).length !== names.filter((x) => x === c.name).length) continue;
      code = code.slice(0, c.open + 1) + code.slice(c.open + 1, c.end).replace(/[^\n]/g, ' ') + code.slice(c.end);
    }
    return code;
  };
  const dir = path.join(source, 'test');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.test.mjs')).sort().map((f) => `test/${f}`).filter((f) => {
    const a = fs.readFileSync(path.join(source, f), 'utf8');
    if (!/\bnode:vm\b/.test(a) || !readsOldPage(a)) return false;
    const b = path.join(tree, f);
    if (!fs.existsSync(b)) return false;
    const c = fs.readFileSync(b, 'utf8');
    const names = retired.filter((r) => r.file === f && !ran.some((t) => t.file === f && t.name?.startsWith(r.name + ' > '))).map((r) => r.name);
    return /\bnode:vm\b/.test(c) && readsOldPage(names.length ? withoutRetired(c, names) : c);
  });
}

// ---- pages: weight (dev-981's split) and time to first data ----
export function namedFiles(html) {
  const files = new Set();
  for (const m of html.matchAll(/<(script|link)\b[^>]*>/gi)) {
    const tag = m[0];
    if (/^<script/i.test(tag) && /\snomodule\b/i.test(tag)) continue;
    const u = /\s(?:src|href)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (u && u.startsWith('/_next/static/')) files.add(u.split(/[?#]/)[0]);
  }
  return files;
}
const htmlFiles = (out, rel = '', acc = []) => {
  for (const e of fs.readdirSync(path.join(out, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) { if (r !== '_next') htmlFiles(out, r, acc); } else if (e.name.endsWith('.html')) acc.push(r);
  }
  return acc;
};
export function runtimeOf(out) {
  const sets = htmlFiles(out).map((h) => namedFiles(fs.readFileSync(path.join(out, h), 'utf8')));
  if (sets.length < 2) return new Set();
  return new Set([...sets[0]].filter((f) => sets.every((s) => s.has(f))));
}
export const routeHtml = (out, route) => path.join(out, ...route.split('/').filter(Boolean), 'index.html');
export function weigh({ out, route, oldHtml }) {
  const html = fs.readFileSync(routeHtml(out, route));
  const runtime = runtimeOf(out);
  const named = namedFiles(html.toString('utf8'));
  const size = (u) => { const p = path.join(out, ...u.split('/').filter(Boolean)); return fs.existsSync(p) ? gz(fs.readFileSync(p)) : 0; };
  const own = gz(html) + [...named].filter((u) => !runtime.has(u)).reduce((s, u) => s + size(u), 0);
  const runtimeBytes = [...runtime].reduce((s, u) => s + size(u), 0);
  const today = gz(oldHtml);
  return { today, own, runtime: runtimeBytes, own_ratio: own / today, whole_ratio: (own + runtimeBytes) / today };
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
// a server of its own: the page at its route, the app's files, '{}' with x-parity-data for anything else
export function pageServer({ route, html, out = null }) {
  const srv = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = null;
    if (p === route || p === route.replace(/\/$/, '') || p === `${route}index.html`) file = { body: html, type: TYPES['.html'] };
    else if (out) {
      const abs = path.join(out, ...p.split('/').filter(Boolean));
      if (abs.startsWith(out + path.sep) && fs.statSync(abs, { throwIfNoEntry: false })?.isFile()) file = { body: fs.readFileSync(abs), type: TYPES[path.extname(abs)] ?? 'application/octet-stream' };
    }
    if (file) { res.writeHead(200, { 'content-type': file.type, 'cache-control': 'no-store' }); res.end(file.body); return; }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-parity-data': '1', 'access-control-expose-headers': 'x-parity-data' });
    res.end('{}');
  });
  srv.on('upgrade', (req, socket) => socket.destroy());
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve({ origin: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(r); }) })));
}
export const FIRST_DATA = `(() => {
  const done = () => { if (window.__firstData !== undefined) return; window.__firstData = null; requestAnimationFrame(() => requestAnimationFrame(() => { window.__firstData = performance.now(); })); };
  const f = window.fetch;
  window.fetch = (...a) => f(...a).then((r) => { if (r.headers.get('x-parity-data')) done(); return r; });
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...a) { this.addEventListener('load', () => { if (this.getResponseHeader('x-parity-data')) done(); }); return send.apply(this, a); };
})();`;
// median ms to first data over `loads` loads, or null when no data request came in `wait` ms
// Each load gets a tab of its own, closed (Page.close) when the load ends, even when it throws. Today's
// dashboard, loaded a second time in the same tab (about:blank, then the page), leaves Page.navigate
// unanswered for good, which stopped parity-build on the first PR with apps built.
export async function firstData(chrome, url, { loads = 5, wait = 10000 } = {}) {
  const times = [];
  for (let i = 0; i < loads; i++) {
    const p = await chrome.newPage();
    try {
      await p.send('Page.enable');
      await p.send('Network.enable');
      // the server is plain http on 127.0.0.1: every https request (CDN fonts, scripts) fails at once
      await p.send('Network.setBlockedURLs', { urls: ['https://*'] });
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: FIRST_DATA });
      await p.send('Page.navigate', { url });
      const end = Date.now() + wait;
      let t = null;
      while (Date.now() < end) {
        t = await p.ev('typeof window.__firstData === "number" ? window.__firstData : null').catch(() => null);
        if (typeof t === 'number') break;
        await new Promise((r) => setTimeout(r, 50));
      }
      if (typeof t !== 'number') return null;
      times.push(t);
    } finally {
      // the page's close() only drops its socket: Page.close ends the tab, so no load runs beside the next
      await p.send('Page.close').catch(() => {});
      p.close();
    }
  }
  return median(times);
}

// ---- the stages ----
// every DEVTEAM_* but the tests' own switches (DEVTEAM_TEST_*, as test.yml sets them) is removed
// ---- the children: start-up and the test parts ----
export const childEnv = (home, extra = {}, from = process.env) => ({ ...gitEnv(), ...Object.fromEntries(Object.entries(from).filter(([k]) => k.startsWith('DEVTEAM_TEST_'))), HOME: home, DEVTEAM_HUB_PORT: '4987', DEVTEAM_CGROUP: '/nonexistent/devteam-cgroup', DEVTEAM_MEMINFO: '/nonexistent/devteam-meminfo', ...extra });
const nodeMajor = () => Number(process.versions.node.split('.')[0]);
const tail = (s, n = 40) => String(s ?? '').trimEnd().split('\n').slice(-n).join('\n');

export function startup({ source, tree, runs, home }) {
  const times = { source: [], tree: [] };
  const failed = {};
  for (let i = 0; i < runs; i++) {
    for (const side of ['source', 'tree']) {
      if (failed[side]) continue;
      const root = side === 'source' ? source : tree;
      const t0 = process.hrtime.bigint();
      const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), 'whoami'], { cwd: root, env: childEnv(home), encoding: 'utf8', timeout: 60000 });
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      if (r.status !== 0) failed[side] = `exit ${r.status ?? r.signal}: ${tail(r.stderr, 5)}`;
      else times[side].push(ms);
    }
  }
  return judgeStartup({ runs, source_ms: median(times.source), tree_ms: median(times.tree), failed });
}
// Start-up with a compile cache, information only (kit-1874). kit-1754 gives the package one, kept under HOME
// (~/.cache/devteam/compile, or XDG_CACHE_HOME when that is inside HOME); the single script keeps none. Each side's
// median over `runs` first starts, each with an empty HOME of its own, and over `runs` later starts, on one HOME a start
// before them filled. The caller's own cache switches are not passed on, so the only cache is the one under HOME. kept:
// that later HOME holds a compiled-code folder after its starts. Every HOME is made under tmp and removed after.
const CACHE_SWITCHES = ['NODE_COMPILE_CACHE', 'NODE_DISABLE_COMPILE_CACHE', 'XDG_CACHE_HOME'];
export function startupCache({ source, tree, runs, tmp, from = process.env }) {
  const homes = [], failed = {};
  const fresh = () => { const h = fs.mkdtempSync(path.join(tmp, 'c-')); homes.push(h); return h; };
  const envOf = (home) => {
    const e = { ...Object.fromEntries(Object.entries(from).filter(([k]) => !k.startsWith('GIT_') && !k.startsWith('DEVTEAM_'))), ...childEnv(home, {}, from) };
    for (const k of CACHE_SWITCHES) delete e[k];
    return e;
  };
  const start = (side, home) => {
    if (failed[side]) return null;
    const root = side === 'source' ? source : tree;
    const t0 = process.hrtime.bigint();
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), 'whoami'], { cwd: root, env: envOf(home), encoding: 'utf8', timeout: 60000 });
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    if (r.status !== 0) { failed[side] = `exit ${r.status ?? r.signal}: ${tail(r.stderr, 5)}`; return null; }
    return ms;
  };
  // a kit's folder (compile/<hash>) is made before Node writes into it: kept only when one holds compiled code
  const kept = (home) => {
    const d = path.join(home, '.cache', 'devteam', 'compile');
    try { return fs.readdirSync(d).some((k) => { try { return fs.readdirSync(path.join(d, k)).length > 0; } catch { return false; } }); } catch { return false; }
  };
  const SIDES = ['source', 'tree'];
  try {
    const first = { source: [], tree: [] }, later = { source: [], tree: [] };
    for (let i = 0; i < runs; i++) for (const side of SIDES) { const t = start(side, fresh()); if (t !== null) first[side].push(t); }
    const warm = Object.fromEntries(SIDES.map((side) => [side, fresh()]));
    for (const side of SIDES) start(side, warm[side]); // fills the cache: not counted
    for (let i = 0; i < runs; i++) for (const side of SIDES) { const t = start(side, warm[side]); if (t !== null) later[side].push(t); }
    if (Object.keys(failed).length) return { runs, failed };
    return { runs, ...Object.fromEntries(SIDES.map((side) => [side, { first_ms: median(first[side]), later_ms: median(later[side]), kept: kept(warm[side]) }])) };
  } finally {
    for (const h of homes) { try { fs.rmSync(h, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} }
  }
}
export function judgeStartup({ runs, source_ms, tree_ms, failed = {} }) {
  const ok = !failed.source && !failed.tree && source_ms > 0;
  const ratio = ok ? tree_ms / source_ms : null;
  return { runs, source_ms, tree_ms, ratio, bound: STARTUP_BOUND, ok: ok && ratio <= STARTUP_BOUND, ...(Object.keys(failed).length ? { failed } : {}) };
}

export function buildApps({ tree, home, major = nodeMajor() }) {
  const dir = path.join(tree, 'apps');
  if (!fs.existsSync(dir)) return 'no apps yet';
  const apps = [];
  for (const app of fs.readdirSync(dir).sort()) {
    const at = path.join(dir, app);
    if (!fs.existsSync(path.join(at, 'package.json'))) continue;
    if (major !== 24) { apps.push({ app, ok: false, why: `apps build on Node 24 only (this is Node ${major})` }); continue; }
    const env = childEnv(home, { DEVTEAM_BASE_PATH: '' });
    let why = null;
    for (const a of [['ci', '--ignore-scripts'], ['run', 'build']]) {
      const r = spawnSync('npm', a, { cwd: at, env, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 30 * 60000 });
      if (r.status !== 0) { why = `npm ${a.join(' ')} failed (${r.status ?? r.signal}):\n${tail(`${r.stdout}\n${r.stderr}`)}`; break; }
    }
    if (!why && !fs.existsSync(path.join(at, 'out'))) why = 'the build wrote no out/';
    if (why) { apps.push({ app, ok: false, why }); continue; }
    const to = path.join(tree, 'docs', 'devteam', 'apps', app);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.cpSync(path.join(at, 'out'), to, { recursive: true });
    apps.push({ app, ok: true, out: path.relative(tree, to), lib_dist: fs.existsSync(path.join(at, 'lib-dist')) });
  }
  return apps;
}

export async function pages({ source, tree, apps, chromeLib = path.join(here, '..', 'lib', 'chrome.mjs') }) {
  if (apps === 'no apps yet') return 'no apps yet';
  const built = new Set(apps.filter((a) => a.ok).map((a) => a.app));
  let chrome = null, chromeWhy = null;
  try {
    const c = await import(pathToFileURL(chromeLib).href);
    if (c.canDrive) chrome = await c.openChrome(); else chromeWhy = 'not measured: no Chrome here';
  } catch (e) { chromeWhy = `not measured: ${e.message}`; }
  const out = [];
  try {
    for (const pg of PAGES) {
      const appOut = path.join(tree, 'docs', 'devteam', 'apps', pg.app);
      const oldHtml = fs.existsSync(path.join(source, pg.old)) ? fs.readFileSync(path.join(source, pg.old)) : null;
      if (!built.has(pg.app) || !fs.existsSync(routeHtml(appOut, pg.route))) { out.push({ page: pg.page, why: 'not built yet' }); continue; }
      if (!oldHtml) { out.push({ page: pg.page, why: `${pg.old} is not at the source` }); continue; }
      const row = { page: pg.page, app: pg.app, route: pg.route, weight: weigh({ out: appOut, route: pg.route, oldHtml }) };
      if (!chrome) row.time = chromeWhy;
      else {
        const time = async (srvOpts) => { const s = await pageServer(srvOpts); try { return await firstData(chrome, `${s.origin}${pg.route}`); } finally { await s.close(); } };
        const today = await time({ route: pg.route, html: oldHtml });
        const app = await time({ route: pg.route, html: fs.readFileSync(routeHtml(appOut, pg.route)), out: appOut });
        row.time = today === null || app === null ? `not measured: no data request in 10 s${today === null ? ' (today)' : ''}${app === null ? ' (the app)' : ''}` : { today_ms: today, app_ms: app, ratio: app / today };
      }
      out.push(row);
    }
  } finally { await chrome?.close(); }
  return out;
}

// ---- watching a run (kit-1946) ----
// run.mjs prints a file only once it ends, so a file's start is read from the processes: each file is a child of
// run.mjs, `node --test --test-reporter=tap <file>`. A look every LOOK_MS prints the files that started or ended since
// the last; one that came and went between two looks is told by its header in run.mjs's output.
// Past the deadline, or when this process is told to stop or its parent is gone (a cancelled job): the files running are named
// and run.mjs is sent SIGTERM, on which it stops each one's process tree and prints what it had. If it is still there `grace`
// seconds later, it and everything under it is killed. A run.mjs that ended by itself before its summary is cut short too:
// what it left running is killed. cut: { why, running }, or null for a run that ended as it should.
const WATCH = '--watch-run';
const LOOK_MS = 1000;
const OUT_OF_TIME = 'out of time', NONE_RUNNING = 'no test file was running';
export const GRACE_S = 60;
async function watchRun({ args, deadline, grace, where }) {
  const { drain, stopTree } = await import('../run.mjs');
  const say = (line) => { try { process.stderr.write(`parity: ${where}: ${line}\n`); } catch {} };
  const parent = process.ppid;
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const out = [], err = [];
  const running = new Map(); // pid: { file, since }
  const starts = new Map(), headers = new Map(); // how often each file was seen to start, and to be printed
  const count = (m, f) => { m.set(f, (m.get(f) ?? 0) + 1); return m.get(f); };
  const secs = (since) => `${Math.round((Date.now() - since) / 1000)} s`;
  const began = (file) => say(`${file} started${count(starts, file) > 1 ? ' again (a retry)' : ''}`);
  // every test file's process on the machine, or null when ps fails
  const tests = () => {
    // -ww: or COLUMNS, when it is set, cuts the arguments
    const r = spawnSync('ps', ['-A', '-ww', '-o', 'pid=,ppid=,args='], { encoding: 'utf8', timeout: 5000, maxBuffer: 1 << 28 });
    if (r.status !== 0) return null;
    return r.stdout.split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s.* --test --test-reporter=tap (\S+)\s*$/.exec(l)).filter(Boolean).map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), file: m[3] }));
  };
  const look = () => {
    const all = tests();
    if (!all) return; // what the last look saw stands
    // its children, and the files it had running if it died: they live on under another parent
    const now = new Map(all.filter((p) => p.ppid === child.pid || running.get(p.pid)?.file === p.file).map((p) => [p.pid, p.file]));
    for (const [pid, { file, since }] of running) if (!now.has(pid)) { running.delete(pid); say(`${file} ended after ${secs(since)}`); }
    for (const [pid, file] of now) if (!running.has(pid)) { running.set(pid, { file, since: Date.now() }); began(file); }
  };
  let rest = '';
  child.stdout.on('data', (b) => {
    out.push(b);
    const lines = (rest + b.toString('latin1')).split('\n');
    rest = lines.pop();
    // a header with no start seen for it: a test may print such a line too, so only for a file that is there
    for (const l of lines) { const f = FILE_HEAD.exec(l)?.[1]; if (f && fs.existsSync(f) && count(headers, f) > (starts.get(f) ?? 0)) { began(f); say(`${f} ended within a second`); } }
  });
  child.stderr.on('data', (b) => err.push(b));
  let cut = null, killer = null;
  const cutShort = (why) => {
    cut = { why, running: [...running.values()].map((x) => x.file) };
    say(`${why}: ${running.size ? `still running: ${[...running.values()].map((x) => `${x.file} (${secs(x.since)})`).join(', ')}` : NONE_RUNNING}`);
  };
  const stop = (why) => {
    if (cut) return;
    look();
    cutShort(why);
    child.kill('SIGTERM');
    killer = setTimeout(() => { say(`test/run.mjs didn't stop in ${grace} s: killed with all it started`); look(); try { stopTree(child.pid); } catch { child.kill('SIGKILL'); } }, grace * 1000);
  };
  const timer = deadline === null ? null : setTimeout(() => stop(OUT_OF_TIME), Math.max(0, deadline - Date.now()));
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => stop('stopped'));
  const looks = setInterval(() => { if (cut) return; if (process.ppid !== parent) stop('stopped'); else look(); }, LOOK_MS);
  const { status, how } = await new Promise((resolve) => { child.on('exit', (code, signal) => resolve({ status: code, how: signal ?? `exit ${code}` })); child.on('error', (e) => resolve({ status: null, how: e.message })); });
  clearInterval(looks); clearTimeout(timer); clearTimeout(killer);
  // bounded: a process a test left behind can hold the pipes open
  await Promise.all([drain(child.stdout, 10000), drain(child.stderr, 10000)]);
  child.stdout.destroy(); child.stderr.destroy();
  // 0 and 1 are its results, and 1 comes after a summary; 2 is a refusal, which runs nothing
  const text = Buffer.concat(out).toString();
  if (!cut && (![0, 1, 2].includes(status) || (status === 1 && !/^summary: \d+ files?, /m.test(text)))) cutShort(`test/run.mjs ended early (${how})`);
  // what a run.mjs that was killed left behind
  if (cut) for (const p of tests() ?? []) if (running.get(p.pid)?.file === p.file) { try { stopTree(p.pid); } catch {} }
  if (!cut) for (const { file, since } of running.values()) say(`${file} ended after ${secs(since)}`);
  fs.writeFileSync(1, JSON.stringify({ status, cut, text, stderr: tail(Buffer.concat(err).toString()) }));
}

// each run gets an empty HOME of its own under the work folder, removed after, so the tree run can't read what the source run left under HOME
// (kit-1011's org-access.attribution hub cases); 'h-' is short since a socket path is at most 108 bytes and tests may put sockets under HOME
// deadline: when the part's time limit passes, in ms since the epoch, or null. Past it the run is stopped, and the
// result has cut: why, and the files still running then; so it has when the run was stopped or run.mjs ended early. side names the run in the lines it prints.
export function runPart({ root, part, files, tmp, concurrency, deadline = null, grace = GRACE_S, side = path.basename(root) }) {
  const home = fs.mkdtempSync(path.join(tmp, 'h-'));
  try {
    const env = childEnv(home);
    const runner = path.join(root, 'test', 'run.mjs');
    const calls = [];
    if (files) { const have = files.filter((f) => fs.existsSync(path.join(root, f))); if (have.length) calls.push(have); }
    else {
      if (part.alone) calls.push(['--group', 'alone']);
      // test.yml's RUN_ARGS: every rest shard deals with --carry-alone 4 (rest 1/n runs the alone step too)
      calls.push(['--group', part.groups, ...(part.shard ? ['--shard', part.shard] : []), ...(part.shard && part.groups.split(',').includes('rest') ? ['--carry-alone', '4'] : [])]);
    }
    let text = '', cut = null;
    const where = `${part.part}, ${side === 'source' ? 'at the source' : 'in the tree'}`;
    for (const a of calls) {
      if (deadline !== null && Date.now() >= deadline) { cut = { why: OUT_OF_TIME, running: [] }; process.stderr.write(`parity: ${where}: ${OUT_OF_TIME}: ${NONE_RUNNING}\n`); break; }
      // spawnSync can't print while it waits, so a process of this file's own watches the run (watchRun) and hands back its output
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), WATCH, JSON.stringify({ args: [runner, '--concurrency', String(concurrency), ...a], deadline, grace, where })], { cwd: root, env, encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'inherit'] });
      let w = null; try { w = JSON.parse(r.stdout); } catch {}
      if (!w) throw new Error(`${where}: the run's watcher ended with no result (${r.error?.message ?? r.signal ?? `exit ${r.status}`})`);
      text += `${w.text}\n`;
      if (w.status === 2) text += `\n# run.mjs refused: ${tail(w.stderr, 5)}\n`;
      if (w.cut) { cut = w.cut; break; }
    }
    return { ...parseTap(text, { cut: cut?.running }), ...(cut ? { cut } : {}) };
  } finally { try { fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} }
}

export function isClean(r) {
  return !!r.split.ok && !!r.verify?.clean && r.stale.length === 0 && r.missing_parts.length === 0 && r.failing.length === 0 && (r.not_compared ?? []).length === 0
    && r.differing.every((d) => d.accepted) && r.unported_vm.length === 0 && !!r.startup?.ok
    && [r.apps, r.source_apps ?? 'no apps yet'].every((apps) => apps === 'no apps yet' || apps.every((a) => a.ok))
    && !r.page_commits.why && r.page_commits.unacknowledged.length === 0 && r.page_commits.unported.length === 0
    // a retired test is never 1:1, and a stale entry is a failure until it is reviewed again (parity-retired@1)
    && (r.retired ?? []).length === 0 && (r.retired_stale ?? []).length === 0;
}

const pct = (x) => (typeof x === 'number' ? `${x.toFixed(2)}×` : String(x));
const kb = (n) => `${(n / 1000).toFixed(1)} KB`;
const capped = (rows, fmt) => [...rows.slice(0, LIST_CAP).map(fmt), ...(rows.length > LIST_CAP ? [`- … and ${rows.length - LIST_CAP} more (parity.json has all)`] : [])];
export function summary(r) {
  // with nothing left but retired tests: "clean except for N retired", never "clean" or "1:1"
  const retired = r.retired ?? [], retiredStale = r.retired_stale ?? [], left = r.left_out ?? [];
  const tool = retired.filter((x) => x.split_tool).length;
  const head = r.clean ? 'clean (1:1)' : retired.length && isClean({ ...r, retired: [] }) ? `clean except for ${retired.length} retired` : 'not clean';
  const L = [`# parity@1 at ${r.sha.slice(0, 8)}: ${head}`, ''];
  L.push(`- Source: ${r.sha}${r.main && r.main !== r.sha ? ` (main at ${r.main.slice(0, 8)} for the ledgers)` : ''}`);
  L.push(`- Verify: ${!r.split.ok ? `tree not built: ${r.split.error}` : r.verify.clean ? 'clean' : `${r.verify.problems.length} problems`}`);
  L.push(`- Stale items: ${r.stale.length}`);
  L.push(`- Failing tests: ${r.failing.length}${r.missing_parts.length ? ` (missing parts: ${r.missing_parts.join(', ')})` : ''}`);
  const cutParts = r.cut_parts ?? [], cutLine = (x) => `${x.part} (${x.why}, ${x.side === 'source' ? 'at the source' : 'in the tree'}): ${x.running.length ? `still running ${x.running.map((f) => `\`${f}\``).join(', ')}` : NONE_RUNNING}`;
  if (cutParts.length) L.push(`- Parts cut short, with only the results so far: ${cutParts.map(cutLine).join('; ')}`);
  L.push(`- Retired tests: ${retired.length}${retired.length ? ` (${retired.length - tool} covered by another test; ${tool} about the split tool, which the package doesn't have)` : ''}`);
  L.push(`- Stale retired entries: ${retiredStale.length}`);
  L.push(`- Left out of the comparison (the split's helpers): ${left.length}`);
  const late = r.not_compared ?? [];
  L.push(`- Not compared (ran out of time or crashed): ${late.length}`);
  L.push(`- Differing tests not accepted: ${r.differing.filter((d) => !d.accepted).length} of ${r.differing.length}`);
  L.push(`- Unported node:vm tests: ${r.unported_vm.length}`);
  const s = r.startup;
  const c = s?.cache, ms = (x) => `${x.toFixed(0)} ms`;
  const cacheLine = !c ? null : c.failed ? `- Start-up with a compile cache (information only): not measured (${Object.entries(c.failed).map(([k, v]) => `${k}: ${v}`).join('; ')})`
    : `- Start-up with a compile cache (information only, ${c.runs} runs each): the package ${ms(c.tree.first_ms)} at its first start (an empty compile cache), ${ms(c.tree.later_ms)} later (a warm one); the single script ${ms(c.source.first_ms)} first, ${ms(c.source.later_ms)} later, and it ${c.source.kept ? 'kept a compile cache too' : 'keeps no compile cache'}${c.tree.kept ? '' : '; the package kept none either'}`;
  L.push(`- Start-up (whoami, ${s?.runs} runs each): ${s?.ratio == null ? `not measured${s?.failed ? ` (${Object.entries(s.failed).map(([k, v]) => `${k}: ${v}`).join('; ')})` : ''}` : `${pct(s.ratio)} (tree ${s.tree_ms.toFixed(0)} ms, source ${s.source_ms.toFixed(0)} ms; bound ${pct(s.bound)})${s.ok ? '' : ' OVER'}`}`);
  if (cacheLine) L.push(cacheLine);
  const slow = r.slow ?? [];
  L.push(`- Slower in the tree (over ${SLOW_RATIO} times and over ${SLOW_MORE_S} s more; information only): ${slow.length}`);
  // each side's files that passed only on a retry; a report made before kit-1953 has none
  const retried = ['tree', 'source'].flatMap((side) => (r.retried?.[side] ?? []).map((x) => ({ side, ...x })));
  L.push(`- Passed only on a retry (information only): ${retried.filter((x) => x.side === 'tree').length} in the tree, ${retried.filter((x) => x.side === 'source').length} at the source`);
  if (r.apps_seconds) L.push(`- Apps built: ${[['at the source', r.source_apps, r.apps_seconds.source], ['in the tree', r.apps, r.apps_seconds.tree]].map(([at, apps, secs]) => (apps === 'no apps yet' ? `no apps yet ${at}` : `${apps.filter((a) => a.ok).length} of ${apps.length} ${at} in ${secs.toFixed(0)} s`)).join(', ')}`);
  if (r.pages === 'no apps yet') L.push('- Pages: no apps yet');
  else for (const p of r.pages) L.push(`- Page ${p.page}: ${p.weight ? `own ${kb(p.weight.own)} vs today ${kb(p.weight.today)} (${pct(p.weight.own_ratio)}), runtime ${kb(p.weight.runtime)}, whole ${pct(p.weight.whole_ratio)}; first data ${typeof p.time === 'object' ? `${p.time.app_ms.toFixed(0)} ms vs today ${p.time.today_ms.toFixed(0)} ms (${pct(p.time.ratio)})` : p.time}` : p.why} (reported, never failing)`);
  const pc = r.page_commits;
  L.push(`- Unacknowledged page commits: ${pc.why ? pc.why : pc.unacknowledged.length}${pc.unported.length ? `; acknowledged, not ported: ${pc.unported.length}` : ''}${pc.shallow ? ' (history is shallow)' : ''}`);
  const sec = (title, rows, fmt) => { if (rows.length) L.push('', `## ${title} (${rows.length})`, '', ...capped(rows, fmt)); };
  sec('Verify problems', r.verify?.problems ?? [], (p) => `- ${p}`);
  sec('Stale items', r.stale, (x) => `- ${typeof x === 'string' ? x : JSON.stringify(x)}`);
  const err = (f) => (f.error == null && f.error_at == null ? '' : `; first error${f.error == null ? '' : ` "${f.error}"`}${f.error_at ? ` at ${f.error_at}` : ''}`);
  sec('Failing tests', r.failing, (f) => `- \`${f.file}\`${f.name === null ? '' : `: ${f.name}`} (${f.why}${err(f)})`);
  sec('Stale retired entries', retiredStale, (s) => `- \`${s.entry}\`: ${s.why.join('; ')}`);
  // every retired test, never cut at LIST_CAP: the design wants each listed
  if (retired.length) L.push('', `## Retired tests (${retired.length})`, '', ...retired.map((x) => `- \`${x.file}\`: ${x.name} (${x.tree}${x.error ? ` "${x.error}"` : ''} in the tree): ${x.why}; ${x.split_tool ? `about the split tool: ${x.split_tool.ships_nothing}; still runs in ${x.split_tool.ci_job}` : `covered by \`${x.covered_by.file}\`: ${x.covered_by.name}`}`));
  sec('Left out of the comparison', left, (x) => `- \`${x.file}\`: ${x.why}`);
  const where = (s) => (s === 'source' ? 'at the source' : 'in the tree');
  sec('Not compared', late, (x) => `- \`${x.file}\` (${[['ran out of time', x.sides.filter((s) => !x.crashed?.includes(s))], ['crashed', x.crashed ?? []]].filter(([, on]) => on.length).map(([what, on]) => `${what} ${on.map(where).join(' and ')}`).join(', ')})`);
  sec('Slower in the tree, information only', slow, (x) => `- \`${x.file}\`: ${x.tree_s.toFixed(1)} s in the tree, ${x.source_s.toFixed(1)} s at the source${x.ratio == null ? '' : ` (${pct(x.ratio)})`}`);
  sec('Passed only on a retry, information only', retried, (x) => `- \`${x.file}\` ${where(x.side)}: first run ${x.first}${x.tests.length ? `: ${x.tests.join('; ')}` : ''}${x.listed ? '' : ' (not listed for it in test/flaky.json)'}`);
  sec('Differing tests not accepted', r.differing.filter((d) => !d.accepted), (d) => `- \`${d.file}\` (${d.change}): ${d.why}`);
  sec('Unported node:vm tests', r.unported_vm, (f) => `- \`${f}\``);
  for (const [title, apps] of [['Apps not built', r.apps], ['Apps not built at the source', r.source_apps ?? 'no apps yet']]) if (apps !== 'no apps yet') sec(title, apps.filter((a) => !a.ok), (a) => `- ${a.app}: ${a.why.split('\n')[0]}`);
  sec('Unacknowledged page commits', pc.unacknowledged, (c) => `- ${c.commit} (${c.pages.join(', ')})`);
  sec('Acknowledged, not ported', pc.unported, (c) => `- ${c.commit}: ${c.open.map((o) => `${o.page} → ${o.ticket}`).join(', ')}`);
  // the summary job appends parity.md to the step's summary, which GitHub caps at 1 MiB: past 512 KiB it is
  // cut at a line's end and says so
  const MAX = 512 * 1024;
  const out = `${L.join('\n')}\n`;
  if (Buffer.byteLength(out) <= MAX) return out;
  const mark = `- … cut at ${MAX} bytes: parity.json has the whole report\n`;
  const kept = Buffer.from(out).subarray(0, MAX - Buffer.byteLength(mark)).toString('utf8');
  return `${kept.slice(0, kept.lastIndexOf('\n') + 1)}${mark}`;
}

// ---- the command ----
export function parseArgs(argv) {
  const o = { stage: null, at: null, work: null, part: null, repo: null, splitDir: null, startupRuns: 50, files: null, json: false, main: 'origin/main', limit: null };
  let k = 0;
  if (argv[0] && !argv[0].startsWith('-')) {
    if (!['build', 'test', 'report'].includes(argv[0])) throw new Refusal(`unknown stage ${argv[0]} (build, test or report)`);
    o.stage = argv[0]; k = 1;
  }
  for (; k < argv.length; k++) {
    const a = argv[k];
    const val = () => { const v = argv[k + 1]; if (v === undefined || v.startsWith('--')) throw new Refusal(`${a} needs a value`); k++; return v; };
    if (a === '--at') o.at = val();
    else if (a === '--work') o.work = val();
    else if (a === '--part') o.part = val();
    else if (a === '--repo') o.repo = val();
    else if (a === '--split-dir') o.splitDir = val();
    else if (a === '--startup-runs') { const v = val(); if (!/^\d+$/.test(v) || +v < 1 || +v > 500) throw new Refusal('--startup-runs wants 1 to 500'); o.startupRuns = +v; }
    else if (a === '--files') o.files = val().split(',').map((f) => f.trim()).filter(Boolean);
    else if (a === '--main') o.main = val();
    else if (a === '--limit') { const v = val(); if (!/^\d+(\.\d+)?$/.test(v) || +v <= 0 || +v > 1440) throw new Refusal('--limit wants minutes, over 0 and up to 1440'); o.limit = +v; }
    else if (a === '--json') o.json = true;
    else throw new Refusal(`unknown option ${a}`);
  }
  return o;
}

function checkWork(dir, git) {
  const abs = path.resolve(dir);
  if (fs.lstatSync(abs, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Refusal(`${abs} is a link; give the folder itself`);
  const st = fs.statSync(abs, { throwIfNoEntry: false });
  if (st && (!st.isDirectory() || fs.readdirSync(abs).length)) throw new Refusal(`${abs} exists and is not an empty folder`);
  const parent = path.dirname(abs);
  if (!fs.statSync(parent, { throwIfNoEntry: false })?.isDirectory()) throw new Refusal(`${parent} does not exist`);
  const r = run('git', ['-C', st ? abs : parent, 'rev-parse', '--absolute-git-dir']);
  if (r.status === 0) throw new Refusal(`${abs} is inside the git repository ${r.stdout.trim()}; use a folder outside any checkout`);
  return abs;
}

// one commit of everything, so tests that ask git about the kit (git ls-files) see a repository
// origin: the kit checkout's origin URL, so tests that read the kit's releases from origin run as in
// test.yml's checkout (test/artifact-pages.test.mjs C8 fails under CI without one)
export function snapshot(dir, label, origin = null) {
  for (const a of [['init', '-q', '-b', 'main'], ...(origin ? [['remote', 'add', 'origin', origin]] : []), ['add', '-A'], ['-c', 'user.name=parity', '-c', 'user.email=parity@localhost', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', label]]) {
    const r = run('git', ['-C', dir, ...a]);
    if (r.status !== 0) throw new Error(`git ${a[0]} in ${dir} failed: ${tail(r.stderr, 5)}`);
  }
}
export async function build({ sha, repo, splitDir, work, startupRuns, files, split = path.join(here, 'split.mjs') }) {
  const tree = path.join(work, 'tree'), source = path.join(work, 'source'), home = path.join(work, 'home');
  const o = run('git', ['-C', repo, 'remote', 'get-url', 'origin']);
  const origin = o.status === 0 ? o.stdout.trim() || null : null;
  fs.mkdirSync(work, { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  const sa = ['--at', sha, '--repo', repo, ...(splitDir ? ['--split-dir', splitDir] : [])];
  const s = spawnSync(process.execPath, [split, ...sa, '--out', tree, '--json'], { encoding: 'utf8', env: gitEnv(), maxBuffer: 1 << 28 });
  let js = null; try { js = JSON.parse(s.stdout); } catch {}
  const built = fs.existsSync(tree) && fs.readdirSync(tree).length > 0;
  const result = { parity: 1, sha, files, split: { ok: built, stale: Array.isArray(js?.stale) ? js.stale : [], ...(built ? {} : { error: tail(s.stderr, 20) || `split exited ${s.status}` }) } };
  fs.mkdirSync(source);
  const tar = run('git', ['-C', repo, 'archive', '--format=tar', sha], { encoding: 'buffer' });
  const x = spawnSync('tar', ['-x', '-f', '-', '-C', source], { input: tar.stdout });
  if (tar.status !== 0 || x.status !== 0) throw new Error(`git archive ${sha} into ${source} failed`);
  if (built) {
    const v = spawnSync(process.execPath, [split, '--verify', ...sa, '--tree', tree, '--json'], { encoding: 'utf8', env: gitEnv(), maxBuffer: 1 << 28 });
    let vj = null; try { vj = JSON.parse(v.stdout); } catch {}
    // start-up first, while neither folder is a repository: in a repository with no project settings the
    // CLI refuses every command but help and init (devteam.mjs's home check)
    result.startup = startup({ source, tree, runs: startupRuns, home });
    result.startup.cache = startupCache({ source, tree, runs: Math.min(startupRuns, CACHE_RUNS), tmp: work });
    snapshot(tree, `parity: the tree at ${sha}`, origin);
    result.verify = vj ? { clean: !!vj.clean, problems: vj.report.flatMap((r) => r.problems) } : { clean: false, problems: [`verify exited ${v.status}: ${tail(v.stderr, 10)}`] };
  }
  // each side is committed before its apps are built: what a build writes is never in the commit, as in test.yml's checkout
  snapshot(source, `parity: the source at ${sha}`, origin);
  if (built) {
    // the apps, by the same commands on both sides, so a test that needs a built app runs on both (kit-1986)
    result.apps_seconds = {};
    const timed = (side, root) => { const t0 = performance.now(); const apps = buildApps({ tree: root, home }); result.apps_seconds[side] = (performance.now() - t0) / 1000; return apps; };
    result.apps = timed('tree', tree);
    result.source_apps = timed('source', source);
    result.pages = await pages({ source, tree, apps: result.apps });
  }
  writeJson(path.join(work, 'build.json'), result);
  return result;
}

// limit: the part's own time limit in minutes, both sides together, or null. Cut short, the part has cut: the side it
// was on, why, and the files still running there; a side not begun has nothing.
export function testPart({ work, part, limit = null, grace }) {
  const deadline = limit === null ? null : Date.now() + limit * 60000;
  const b = readJson(path.join(work, 'build.json'));
  const concurrency = Number(process.env.DEVTEAM_TEST_CONCURRENCY) || os.availableParallelism?.() || os.cpus().length;
  const res = { part: part.part };
  // with no tree there is nothing to compare: the report says why (split's error)
  for (const side of ['source', 'tree']) {
    if (!b.split.ok || res.cut) { res[side] = { files: [], tests: [] }; continue; }
    const { cut, ...ran } = runPart({ root: path.join(work, side), part, files: b.files, tmp: work, concurrency, deadline, grace, side });
    res[side] = ran;
    if (cut) res.cut = { side, ...cut };
  }
  fs.mkdirSync(path.join(work, 'parts'), { recursive: true });
  writeJson(path.join(work, 'parts', `${part.key}.json`), res);
  return res;
}

export async function report({ sha, repo, work, mainRef = 'origin/main' }) {
  const b = readJson(path.join(work, 'build.json'));
  if (b.sha !== sha) throw new Refusal(`the work folder is for ${b.sha}, not ${sha}`);
  const source = path.join(work, 'source'), tree = path.join(work, 'tree');
  const want = b.files ? [FILES_PART] : PARTS;
  const all = { source: { files: [], tests: [], timed_out: [], crashed: [], seconds: {}, retried: [] }, tree: { files: [], tests: [], timed_out: [], crashed: [], seconds: {}, retried: [] } };
  const missing = [], cutParts = [];
  for (const p of want) {
    const f = path.join(work, 'parts', `${p.key}.json`);
    if (!fs.existsSync(f)) { missing.push(p.part); continue; }
    const j = readJson(f);
    // cut short: files of it may never have run, so it counts as missing too, whatever it kept (kit-1946)
    if (j.cut) { missing.push(p.part); cutParts.push({ part: p.part, ...j.cut }); }
    for (const side of ['source', 'tree']) { all[side].files.push(...j[side].files); all[side].tests.push(...j[side].tests); all[side].timed_out.push(...(j[side].timed_out ?? [])); all[side].crashed.push(...(j[side].crashed ?? [])); Object.assign(all[side].seconds, j[side].seconds ?? {}); all[side].retried.push(...(j[side].retried ?? [])); }
  }
  const git = gitOf(repo);
  const mainline = mainlineOf(git, sha, mainRef);
  const hist = history(git, mainline);
  const read = (rel) => readEntryAt(source, rel);
  const r = { parity: 1, sha, at: new Date().toISOString(), split: b.split, verify: b.verify ?? null, stale: b.split.stale, missing_parts: missing, cut_parts: cutParts };
  r.main = mainline;
  r.failing = b.split.ok ? compare(all.source, all.tree, { partial: missing.length > 0 }) : [];
  // the retired list takes its listed tests out of failing (parity-retired@1)
  const ret = b.split.ok ? readRetired({ root: source, source: all.source, tree: all.tree, failing: r.failing, partial: missing.length > 0 }) : { failing: r.failing, retired: [], stale: [] };
  r.failing = ret.failing;
  r.retired = ret.retired;
  r.retired_stale = ret.stale;
  const cut = { source: [...all.source.timed_out, ...all.source.crashed], tree: [...all.tree.timed_out, ...all.tree.crashed] };
  r.not_compared = [...new Set([...cut.source, ...cut.tree])].sort().map((file) => {
    const on = (lists) => ['source', 'tree'].filter((s) => lists[s].includes(file));
    const crashed = on({ source: all.source.crashed, tree: all.tree.crashed });
    return { file, sides: on(cut), ...(crashed.length ? { crashed } : {}) };
  });
  const diff = b.split.ok ? differing({ source, tree, checks: await findingChecks(source) }) : [];
  // the split's helpers differing leaves out (kit-1783): listed apart, never passed or failed
  r.left_out = diff.leftOut ?? [];
  r.differing = diff.map((d) => ({ file: d.file, change: d.change, ...judgeTest({ file: d.file, treeText: d.treeText, sourceText: d.sourceText, read, hist }) }));
  r.unported_vm = b.split.ok ? unportedVm({ source, tree, retired: r.retired, ran: [...all.source.tests, ...all.tree.tests] }) : [];
  r.startup = b.startup ?? null;
  // each file's seconds on each side, and those slower in the tree: information only, never in isClean (kit-1874)
  r.seconds = { source: all.source.seconds, tree: all.tree.seconds };
  r.slow = slowFiles(r.seconds);
  // the files that passed only on a retry, per side: information only, never in isClean or failing (kit-1953)
  r.retried = { source: all.source.retried, tree: all.tree.retried };
  r.apps = b.apps ?? 'no apps yet';
  r.source_apps = b.source_apps ?? 'no apps yet';
  r.apps_seconds = b.apps_seconds ?? null;
  r.pages = b.pages ?? 'no apps yet';
  r.page_commits = pageCommits({ git, mainline, read, hist });
  r.counts = { stale: r.stale.length, failing: r.failing.length, not_compared: r.not_compared.length, differing_not_accepted: r.differing.filter((d) => !d.accepted).length, unported_vm: r.unported_vm.length, unacknowledged_page_commits: r.page_commits.unacknowledged.length, unported_page_commits: r.page_commits.unported.length, retired: r.retired.length, retired_split_tool: r.retired.filter((x) => x.split_tool).length, retired_stale: r.retired_stale.length, left_out: r.left_out.length };
  r.clean = isClean(r);
  writeJson(path.join(work, 'parity.json'), r);
  fs.writeFileSync(path.join(work, 'parity.md'), summary(r));
  return r;
}
const readEntryAt = (root, rel) => readEntry(root, rel);

async function main(argv) {
  let o;
  try { o = parseArgs(argv); } catch (e) { if (e instanceof Refusal) { process.stderr.write(`parity: ${e.message}\n`); return 2; } throw e; }
  try {
    const repo = path.resolve(o.repo ?? (run('git', ['-C', here, 'rev-parse', '--show-toplevel']).stdout ?? '').trim());
    const git = gitOf(repo);
    let sha = null;
    if (o.stage !== 'test') {
      if (!o.at) throw new Refusal('--at <sha> is required');
      sha = (git(['rev-parse', '--verify', '--quiet', `${o.at}^{commit}`]) ?? '').trim();
      if (!sha) throw new Refusal(`--at ${o.at} is not a commit in ${repo}`);
    }
    let part = null;
    if (o.stage === 'test') {
      part = [...PARTS, FILES_PART].find((p) => p.part === o.part);
      if (!part) throw new Refusal(`--part wants one of ${[...PARTS, FILES_PART].map((p) => `'${p.part}'`).join(', ')}`);
      if (!o.work || !fs.existsSync(path.join(o.work, 'build.json'))) throw new Refusal('test needs --work <dir> holding build.json; run the build stage first');
      const b = readJson(path.join(o.work, 'build.json'));
      if (!!b.files !== (part === FILES_PART)) throw new Refusal(b.files ? 'this work folder was built with --files: its only part is \'files\'' : 'the part \'files\' is only for a work folder built with --files');
    }
    if (o.stage === 'report' && (!o.work || !fs.existsSync(path.join(o.work, 'build.json')))) throw new Refusal('report needs --work <dir> holding build.json');
    let work;
    if (o.stage === 'build' || !o.stage) work = o.work ? checkWork(o.work) : fs.mkdtempSync(path.join(os.tmpdir(), `devteam-parity-${sha.slice(0, 8)}-`));
    else work = path.resolve(o.work);
    if (o.stage === 'build' || !o.stage) await build({ sha, repo, splitDir: o.splitDir && path.resolve(o.splitDir), work, startupRuns: o.startupRuns, files: o.files });
    if (o.stage === 'test') return testPart({ work, part, limit: o.limit }).cut ? 1 : 0;
    if (o.stage === 'build') return 0;
    if (!o.stage) for (const p of o.files ? [FILES_PART] : PARTS) testPart({ work, part: p, limit: o.limit });
    const r = await report({ sha, repo, work, mainRef: o.main });
    process.stdout.write(o.json ? `${JSON.stringify(r, null, 2)}\n` : `${summary(r)}\nparity.json: ${path.join(work, 'parity.json')}\nparity.md: ${path.join(work, 'parity.md')}\n`);
    return r.clean ? 0 : 1;
  } catch (e) {
    if (e instanceof Refusal) { process.stderr.write(`parity: ${e.message}\n`); return 2; }
    throw e;
  }
}

const isEntry = () => { try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (isEntry()) { if (process.argv[2] === WATCH) await watchRun(JSON.parse(process.argv[3])); else process.exitCode = await main(process.argv.slice(2)); }
