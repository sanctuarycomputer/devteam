// A test's dashboards and hubs never record the machine's memory unless the test says so (kit-337).
// The hub's recorder is off only where DEVTEAM_MEMORY_RECORD is 'off' (devteam.mjs, memoryRecorder);
// test/lib/kit.mjs sets it on load, and a DEVTEAM_* sweep takes it away again. So:
// - startDashboard (test/lib/kit.mjs) starts every dashboard with the switch off unless its env names it;
// - a test file that sweeps DEVTEAM_* by prefix and starts a dashboard or hub itself names the switch
//   at that start;
// - a test that wants a recording says DEVTEAM_MEMORY_RECORD: 'on', never deletes the key.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PORTS, testDir, bareProject, startDashboard, until } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

// ----- the static guards: every .mjs under test/, the overlay copies included, fixtures' data not -----
const SKIP_DIRS = new Set(['fixtures', 'node_modules']);
const files = [];
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(p); } else if (e.name.endsWith('.mjs')) files.push(p); } };
walk(testDir);
const rel = (f) => path.relative(path.dirname(testDir), f).split(path.sep).join('/');
const SELF = rel(path.join(testDir, 'memory-record-sweeps.test.mjs'));
// a sweep: a line that drops DEVTEAM_* keys by their prefix (a delete loop, or a filter that keeps the rest)
// (a delete loop on a startsWith or a /^…DEVTEAM_…/ test, its regex flagged or not, the delete in its
// statement or in its braces; a filter on the negated one; or a filter on the test itself whose keys map
// to undefined. A filter that keeps DEVTEAM_* keys with their values, such as a pane's env, drops nothing.
// S3 holds each shape)
const PREFIX = String.raw`(?:\w+\.startsWith\(['"]DEVTEAM_['"]\)|\/\^\(?[^/]*DEVTEAM_[^/]*\/[a-z]*\.test\(\w+\))`;
const DROP_LOOP = new RegExp(`\\bif\\s*\\(+\\s*${PREFIX}(?:[^;]*|\\)\\s*\\{[^}]*)\\bdelete\\b`);
const DROP_FILTER = new RegExp(`\\.filter\\([^;]*!${PREFIX}`);
const DROP_UNDEFINED = new RegExp(`\\.filter\\([^;]*${PREFIX}[^;]*\\)\\.map\\(\\s*\\(?\\w+\\)?\\s*=>\\s*\\[\\s*\\w+\\s*,\\s*undefined\\s*\\]`);
const isSweep = (l) => DROP_LOOP.test(l) || DROP_FILTER.test(l) || DROP_UNDEFINED.test(l);
// a start, in one of three shapes: a spawn whose argument array has 'dashboard' or 'hub' as an argument
// (the kit's command); a shell ('sh', ['-c', …]) whose command runs a script's dashboard or hub; a spawn
// of an argv held in a variable (x.argv[0], x.argv.slice(1)), whose command this file can't read
const CALL = /\b(spawn|spawnSync|execFile|execFileSync)\(/g;
const ARRAY_START = (chunk) => { const arr = chunk.match(/\[[^\]]*\]/); return !!arr && /['"](dashboard|hub)['"]\s*[,\]]/.test(arr[0]) && !/['"]new-session['"]/.test(arr[0]); };
// (the command inline, or a variable: then the line that defines it, `const loop = …`)
const RUNS_KIT = /(\.mjs|['"}])\s+(dashboard|hub)\b/;
const SHELL_START = (chunk, src) => {
  const sh = chunk.match(/^\w+\(\s*['"]sh['"],\s*\[\s*['"]-c['"],\s*(\w+)?/);
  if (!sh) return false;
  if (!sh[1]) return RUNS_KIT.test(chunk.slice(0, 400));
  const def = src.match(new RegExp(`(?:const|let)\\s+${sh[1]}\\s*=[^\\n]*`));
  return !!def && RUNS_KIT.test(def[0]);
};
const ARGV_START = (chunk) => /^\w+\(\s*\w+\.argv\[0\],\s*\w+\.argv\.slice\(1\)/.test(chunk);
// where a call that opens at i closes: its parentheses balanced, strings and template text skipped
// (at most 2,000 characters on)
const callEnd = (src, i) => {
  let depth = 0, q = null;
  for (let j = src.indexOf('(', i); j < src.length && j < i + 2000; j++) {
    const c = src[j];
    if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
    if (c === '\'' || c === '"' || c === '`') q = c;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return j + 1;
  }
  return Math.min(src.length, i + 2000);
};
const starts = (src) => {
  const found = [];
  const lines = src.split('\n');
  let m;
  CALL.lastIndex = 0;
  while ((m = CALL.exec(src))) {
    const chunk = src.slice(m.index, m.index + 600);
    if (!ARRAY_START(chunk) && !SHELL_START(chunk, src) && !ARGV_START(chunk)) continue;
    found.push({ at: src.slice(0, m.index).split('\n').length, end: src.slice(0, callEnd(src, m.index)).split('\n').length });
  }
  // a start's own window: the call itself and the three lines before it, where its env is built, but no
  // line of the start before it, so one start's switch never stands in for its neighbour's
  return found.map((s, k) => {
    const from = Math.max(s.at - 4, k ? found[k - 1].end : 0, 0);
    return { at: s.at, text: lines.slice(from, s.end).join('\n') };
  });
};
// test/split's own tools (rehearsal, parity, split) are run by hand, not by the test runner; the test
// copies under test/split/overlay/ are tests
const isTool = (r) => r.startsWith('test/split/') && !r.startsWith('test/split/overlay/');

test('S1: a test file that sweeps DEVTEAM_* and starts a dashboard or hub itself names DEVTEAM_MEMORY_RECORD at that start', () => {
  const bad = [];
  let checked = 0;
  for (const f of files) {
    const src = cliRead(fs.readFileSync, fs, f, 'utf8');
    if (rel(f) === SELF || isTool(rel(f)) || !src.split('\n').some(isSweep)) continue;
    for (const s of starts(src)) {
      checked++;
      if (!s.text.includes('DEVTEAM_MEMORY_RECORD')) bad.push(`${rel(f)}:${s.at}`);
    }
  }
  assert.ok(checked >= 5, `the guard saw the starts it is for (${checked})`);
  assert.deepEqual(bad, [], 'starts that inherit a sweep without the switch: give the start DEVTEAM_MEMORY_RECORD (\'off\', or \'on\' to record)');
});

// every shape the kit sweeps DEVTEAM_* in, each line as a kit file has it, is a sweep; a filter that keeps
// DEVTEAM_* keys for a pane's env is not (kit-337 final-1 F1, F2)
const SHAPES = [
  [true, 'box-memory-recorder: a delete loop on startsWith', "for (const k of Object.keys(e)) if (k.startsWith('DEVTEAM_')) delete e[k];"],
  [true, 'box-memory-command: a negated startsWith filter', "const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') || /^DEVTEAM_(TEST_.*|CGROUP|MEMINFO)$/.test(k)));"],
  [true, 'split-box:35: a negated regex filter with a flag', "const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|TMUX|NODE_TEST_CONTEXT$|npm_config_)/i.test(k)));"],
  [true, 'kit-1202-release-workflow:138: the same, inside a spread', "const env = (home) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(npm_config_|DEVTEAM_)/i.test(k))), HOME: home });"],
  [true, 'canvas-static-page:810: a braced loop that saves, then deletes', "  for (const k of Object.keys(process.env)) if (k.startsWith('DEVTEAM_')) { savedDt[k] = process.env[k]; delete process.env[k]; }"],
  [true, 'waits-holds:596: a keep-filter whose keys map to undefined', "      const ENV = { ...Object.fromEntries(Object.keys(process.env).filter((k) => k.startsWith('DEVTEAM_') || k === 'TMUX').map((k) => [k, undefined])), HOME: F.home, DEVTEAM_HUB_PORT: '1' };"],
  [false, "dashboard.kit-watch-pane:107: a pane's env keeps DEVTEAM_* keys", "const kwInPane = (env, cmd) => `env ${Object.entries(env).filter(([k]) => /^(HOME|PATH|CLAUDE_CONFIG_DIR|CODEX_HOME|TMUX_TMPDIR|DEVTEAM_[A-Z0-9_]+)$/.test(k)).map(([k, v]) => kwSq(`${k}=${v}`)).join(' ')} ${cmd}`;"],
];

test('S3: every shape the kit sweeps DEVTEAM_* in counts as a sweep for S1, and a pane\'s keep-filter does not', () => {
  const wrong = SHAPES.filter(([sweep, , l]) => isSweep(l) !== sweep).map(([sweep, name]) => `${name}: ${sweep ? 'not seen' : 'seen'} as a sweep`);
  assert.deepEqual(wrong, []);
});

// Deleting the switch is not how a test opts in: these do it for another reason.
const DELETES_ON_PURPOSE = [
  // C5b: the helpers set it on load, which needs it gone first
  { file: 'test/box-memory-recorder.test.mjs', line: 'delete env.DEVTEAM_MEMORY_RECORD;', why: 'C5b: test/lib/cli.mjs sets the switch on load' },
  // H2: box health doesn't depend on it; the hub reads no real machine (nowhere(): fake proc, cgroup, meminfo)
  { file: 'test/box-health-sampler.test.mjs', line: "{ DEVTEAM_MEMORY_RECORD: undefined }", why: 'H2: the sampler without the switch, over a fake machine' },
];
const DELETES = /delete\s+[\w.]+\.DEVTEAM_MEMORY_RECORD\b|\[[^\]]*['"]DEVTEAM_MEMORY_RECORD['"][^\]]*\]\)\s*delete\b|DEVTEAM_MEMORY_RECORD:\s*undefined/;

test('S2: a test that wants a recording says DEVTEAM_MEMORY_RECORD: \'on\'; none deletes the switch but those listed with a reason', () => {
  const bad = [];
  const seen = new Set();
  for (const f of files) {
    if (rel(f) === SELF) continue;
    cliRead(fs.readFileSync, fs, f, 'utf8').split('\n').forEach((l, i) => {
      if (!DELETES.test(l)) return;
      const ok = DELETES_ON_PURPOSE.find((d) => rel(f).endsWith(d.file) && l.includes(d.line));
      if (ok) seen.add(ok.why); else bad.push(`${rel(f)}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, [], 'a deleted switch records the machine: say DEVTEAM_MEMORY_RECORD: \'on\' to record');
  assert.deepEqual([...seen].sort(), DELETES_ON_PURPOSE.map((d) => d.why).sort(), 'every listed reason still has its line');
});

// ----- the chokepoint, at run time: startDashboard over the fake machine kit-590 made -----
const FIX = path.join(testDir, 'fixtures', 'box-memory');
const PROC = path.join(FIX, 'proc');
const CGROUP = path.join(PROC, 'cgroup');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-memsweep-'));
after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
const get = async (port, p) => { const r = await fetch(`http://127.0.0.1:${port}${p}`); await r.arrayBuffer(); return r; };

async function dashboardWith(t, name, port, tweak) {
  const base = path.join(scratch, name);
  fs.mkdirSync(base);
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(port), DEVTEAM_PORT_BASE: String(port + 1) };
  // the sweep the dashboard fixtures use, without the switch among its keeps
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  // the fake machine after the sweep: a recorder left on reads it, never this one; a fast tick
  Object.assign(env, { DEVTEAM_PROC: PROC, DEVTEAM_CGROUP: CGROUP, DEVTEAM_MEMINFO: path.join(scratch, 'no-meminfo'), DEVTEAM_MEMORY_EVERY_MS: '200' }, tweak);
  const root = bareProject(base, name);
  const dash = startDashboard(root, env);
  t.after(() => dash.stop());
  await until(() => /dashboard on http/.test(dash.out()) || dash.p.exitCode !== null, 'the dashboard');
  assert.match(dash.out(), /dashboard on http/);
  await until(async () => { try { return (await get(port, '/instances.json')).status === 200; } catch { return false; } }, "the dashboard's hub");
  return { base, dir: path.join(base, '.devteam', `machine-${port}`) };
}

test('R1: a dashboard started through startDashboard after a sweep that drops the switch records nothing', { timeout: 120000 }, async (t) => {
  const { dir } = await dashboardWith(t, 'swept', PORTS + 2, {});
  // ten ticks' time at the 200 ms tick
  await new Promise((r) => setTimeout(r, 2000));
  assert.ok(!fs.existsSync(path.join(dir, 'memory.jsonl')), 'no memory.jsonl');
  assert.ok(!fs.existsSync(dir), 'no machine-<port> folder');
});

test('R2: a dashboard whose env says DEVTEAM_MEMORY_RECORD: \'on\' records, through startDashboard', { timeout: 120000 }, async (t) => {
  const { dir } = await dashboardWith(t, 'on', PORTS + 4, { DEVTEAM_MEMORY_RECORD: 'on' });
  const f = path.join(dir, 'memory.jsonl');
  // the first reading comes at listen: 30 s is room for a throttled box, and the failure is this line's
  const by = Date.now() + 30000;
  while (Date.now() < by && !(fs.existsSync(f) && cliRead(fs.readFileSync, fs, f, 'utf8').includes('\n'))) await new Promise((r) => setTimeout(r, 200));
  assert.ok(fs.existsSync(f) && cliRead(fs.readFileSync, fs, f, 'utf8').includes('\n'), 'a memory reading in memory.jsonl within 30 s');
});

test('R3: a dashboard whose env has DEVTEAM_MEMORY_RECORD: undefined (a key the child never sees) records nothing, through startDashboard', { timeout: 120000 }, async (t) => {
  const { dir } = await dashboardWith(t, 'undef', PORTS + 6, { DEVTEAM_MEMORY_RECORD: undefined });
  await new Promise((r) => setTimeout(r, 2000));
  assert.ok(!fs.existsSync(path.join(dir, 'memory.jsonl')), 'no memory.jsonl (undefined)');
  assert.ok(!fs.existsSync(dir), 'no machine-<port> folder (undefined)');
});
