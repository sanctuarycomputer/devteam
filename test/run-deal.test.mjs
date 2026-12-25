// test/run.mjs's deal of a test file with no time in test/timings.json (kit-1090, ruling
// m-20261129-140757176): it weighs the section's 90th percentile, so unweighed heavy files no longer
// land together on one shard, and a sharded run names its unweighed files once, after the summary.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { copyWithImports } from './lib/kit-code.mjs';
import { cliRead } from './lib/cli-source.mjs';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const R = await import('./run.mjs');
const fresh = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `dtr-deal-${name}-`));
const T = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`test/${k}.test.mjs`, v]));
const L = (...names) => names.map((k) => `test/${k}.test.mjs`);

// A scratch root: test/<name>.test.mjs, each one passing test, and its own timings.json.
function root(t, names, timings) {
  const dir = fresh('root');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'test'));
  for (const name of names) fs.writeFileSync(path.join(dir, 'test', `${name}.test.mjs`), "import { test } from 'node:test';\ntest('x', () => {});\n");
  fs.writeFileSync(path.join(dir, 'test', 'timings.json'), JSON.stringify(timings));
  return dir;
}
const dealt = (dir, files, n, major) => Array.from({ length: n }, (_, k) => R.planRun({ files, groups: null, shard: { i: k + 1, n } }, dir, major).map((p) => p.file));

// Node 18's section lists big (100 s), mid (60 s) and s1..s8 (5 s each); z1..z3, the heavy new
// files, have no time there. Weighed at the 90th percentile (60 s) they are dealt right after big and
// mid, one to each of the four shards' lightest; at the median (5 s) they come after s1..s8, when two
// shards are tied lowest, and two land on one; weighed 0, all three land on one.
const SMALL = [1, 2, 3, 4, 5, 6, 7, 8].map((k) => `s${k}`);
const LISTED = T({ big: 100, mid: 60, ...Object.fromEntries(SMALL.map((k) => [k, 5])) });
const NAMES = ['big', 'mid', ...SMALL, 'z1', 'z2', 'z3'];
const HEAVY = L('z1', 'z2', 'z3');

test('three unweighed heavy files land on three shards', (t) => {
  const dir = root(t, NAMES, { files: T({ big: 100 }), majors: { 18: LISTED } });
  const files = L(...NAMES);
  const shards = dealt(dir, files, 4, 18);
  assert.deepEqual(shards.flat().sort(), [...files].sort(), 'every file once');
  for (const [k, s] of shards.entries()) assert.ok(s.filter((f) => HEAVY.includes(f)).length <= 1, `shard ${k + 1} carries one unweighed heavy at most: ${s.join(' ')}`);
});

test('the estimate is the listed times\' 90th percentile, nearest rank', () => {
  const ten = Object.fromEntries(Array.from({ length: 10 }, (_, k) => [`f${k}`, k + 1]));
  const w = R.weightsFor([...Object.keys(ten), 'new'], ten);
  assert.equal(w.get('new'), 9, '1..10: the 9th smallest, ceil(0.9 * 10)');
  assert.equal(w.get('f9'), 10, 'a listed file keeps its time');
  const twenty = Object.fromEntries(Array.from({ length: 20 }, (_, k) => [`f${k}`, 20 - k]));
  assert.equal(R.weightsFor([...Object.keys(twenty), 'new'], twenty).get('new'), 18, '1..20 in any order: the 18th smallest');
  assert.equal(R.weightsFor(['a', 'b', 'c', 'new'], { a: 1, b: 2, c: 9 }).get('new'), 9, '3 listed: ceil(2.7), the largest');
  assert.equal(R.weightsFor(['a', 'new'], { a: 4 }).get('new'), 4, 'one listed: that one');
  assert.equal(R.weightsFor(['a', 'b', 'new'], { a: 0, b: 0 }).get('new'), 0, 'all listed at 0: 0');
  assert.equal(R.weightsFor(['a', 'b', 'new'], { a: 3, b: -1, x: 50, new: 'x' }).get('new'), 3, 'only chosen numbers >= 0 count');
  assert.equal(R.weightsFor(['new'], {}).get('new'), 1, 'nothing listed: 1');
});

test('the estimate is named in a comment', () => {
  const src = cliRead(fs.readFileSync, fs, path.join(testDir, 'run.mjs'), 'utf8');
  const at = src.indexOf('export function weightsFor');
  assert.ok(at > 0);
  const before = src.slice(0, at).split('\n').slice(-6).join('\n');
  assert.match(before, /^\/\/.*\b90th percentile\b/im, 'a comment above weightsFor names the 90th percentile');
});

// A sharded run prints, once, after the summary, the files of its shard with no time.
test('a sharded run names its unweighed files once', (t) => {
  const dir = root(t, ['a', 'b', 'c'], { files: T({ a: 1 }), majors: { [String(R.nodeMajor())]: T({ a: 1 }) } });
  copyWithImports(path.dirname(testDir), 'test/run.mjs', dir);
  const shared = fresh('shared');
  t.after(() => fs.rmSync(shared, { recursive: true, force: true }));
  const env = { ...process.env, DEVTEAM_TEST_SHARED_TMP: shared };
  const run = (args) => spawnSync(process.execPath, [path.join(dir, 'test', 'run.mjs'), ...args], { cwd: dir, encoding: 'utf8', timeout: 120000, env });
  const r = run(['--shard', '1/1', '--repeat', '2']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const lines = r.stdout.split('\n').filter((l) => /^unweighed\b/.test(l));
  assert.deepEqual(lines, [`unweighed on Node ${R.nodeMajor()} (no time in test/timings.json; dealt by an estimate): test/b.test.mjs, test/c.test.mjs`], r.stdout);
  assert.ok(r.stdout.indexOf(lines[0]) > r.stdout.indexOf('\nsummary: '), 'after the summary');
  const all = run(['--shard', '1/1', 'test/a.test.mjs']);
  assert.equal(all.status, 0, all.stderr);
  assert.match(all.stdout, new RegExp(`^unweighed on Node ${R.nodeMajor()}: none$`, 'm'));
  const plain = run(['test/a.test.mjs', 'test/b.test.mjs']);
  assert.equal(plain.status, 0, plain.stderr);
  assert.doesNotMatch(plain.stdout, /^unweighed\b/m, 'no --shard: no deal, no line');
  const list = run(['--list', '--shard', '1/1']);
  assert.doesNotMatch(list.stdout, /^unweighed\b/m, '--list prints only the plan');
});

// --carry-alone k (CI's rest shards): rest 1/n runs the alone step too, so the alone files' summed
// time, times k, counts against shard 1 before the deal and it is dealt that much less of the rest.
// r1..r8 weigh 10 s each and bounds (alone) 10 s: without the flag two shards get 40 s each; with
// k 2, shard 1 starts at 20 s and gets 30 s to shard 2's 50 s; every file is still dealt once.
test('--carry-alone deals rest 1/n less by the alone group\'s time', (t) => {
  const R8 = [1, 2, 3, 4, 5, 6, 7, 8].map((k) => `r${k}`);
  const dir = root(t, ['bounds', ...R8], { files: T({ bounds: 10, ...Object.fromEntries(R8.map((k) => [k, 10])) }) });
  const deal = (carryAlone) => [1, 2].map((i) => R.planRun({ files: null, groups: ['rest'], shard: { i, n: 2 }, carryAlone }, dir, 18).map((p) => p.file));
  const plain = deal(null);
  assert.deepEqual(plain.map((s) => s.length), [4, 4], 'no carry: an even deal');
  const carried = deal(2);
  assert.deepEqual(carried.map((s) => s.length), [3, 5], `rest 1/2 carries bounds (10 s x 2): ${JSON.stringify(carried)}`);
  assert.deepEqual(carried.flat().sort(), L(...R8).sort(), 'every rest file once, bounds in neither (its own step)');
  assert.deepEqual(R.shard(['a', 'b', 'c'], new Map([['a', 5], ['b', 5], ['c', 5]]), 2, [6]), [['c'], ['a', 'b']], 'shard\'s start weighs shard 1 first');
  assert.equal(R.parseArgs(['--carry-alone', '4'], {}).carryAlone, 4);
  assert.throws(() => R.parseArgs(['--carry-alone', '0'], {}), /carry-alone/);
  // a deal that holds the alone files itself counts each once, as a file: nothing more is carried
  const withAlone = (carryAlone) => [1, 2].map((i) => R.planRun({ files: null, groups: ['alone', 'rest'], shard: { i, n: 2 }, carryAlone }, dir, 18).map((p) => p.file));
  assert.deepEqual(withAlone(2), withAlone(null), 'groups with alone in them: --carry-alone changes nothing');
  assert.match(R.carryWarning({ carryAlone: 4, shard: null }), /--carry-alone does nothing without --shard/);
  assert.equal(R.carryWarning({ carryAlone: 4, shard: { i: 1, n: 8 } }), null);
  assert.equal(R.carryWarning({ carryAlone: null, shard: null }), null);
});

test('CI\'s rest shards pass --carry-alone, the chrome shards don\'t', () => {
  for (const wf of ['test.yml', 'test-stress.yml']) {
    const y = cliRead(fs.readFileSync, fs, path.join(testDir, '..', '.github', 'workflows', wf), 'utf8');
    assert.match(y, /^ {6}RUN_ARGS: .*\$\{\{ contains\(matrix\.groups, 'rest'\) && ' --carry-alone \d+' \|\| '' \}\}$/m, `${wf}: every rest shard deals with the same --carry-alone`);
  }
});

// kit-1365: the rest shard count's rule, as test.yml states it. The files test/timings.json weighs on Node 24,
// dealt by run.mjs's own deal with RUN_ARGS's --carry-alone, put no rest shard's test step over 75% of its
// 11-minute limit: weighed seconds over the files the step runs at once (CI's 4 CPUs x CONCURRENCY_HALVES / 2).
// Files with no weight yet are left out, so this fails when a refresh of timings.json outgrows the count, not
// on a PR that adds a file; the gap from the rule's 225 s to 75% leaves room for those. Red names the
// fewest count up to 16 that fits.
const HEADROOM_S = 0.75 * 11 * 60;
function restSteps(root, n, carry, atOnce) {
  const times = R.timingsFor(JSON.parse(cliRead(fs.readFileSync, fs, path.join(root, 'test', 'timings.json'), 'utf8')), 24);
  const weighed = fs.readdirSync(path.join(root, 'test')).filter((f) => f.endsWith('.test.mjs')).sort().map((f) => `test/${f}`).filter((f) => typeof times[f] === 'number');
  return Array.from({ length: n }, (_, k) => {
    const files = R.planRun({ files: weighed, groups: ['rest'], shard: { i: k + 1, n }, carryAlone: carry }, root, 24).map((p) => p.file);
    return files.reduce((a, f) => a + times[f], 0) / atOnce;
  });
}
test('test.yml\'s Node 24 rest shards deal timings.json with no shard over 75% of the 11-minute step', () => {
  const kitRoot = path.join(testDir, '..');
  const y = cliRead(fs.readFileSync, fs, path.join(kitRoot, '.github', 'workflows', 'test.yml'), 'utf8');
  const ns = [...y.matchAll(/^\s*- \{ node: 24, part: rest (\d+)\/(\d+),/gm)].map((m) => [Number(m[1]), Number(m[2])]);
  const n = ns[0]?.[1];
  assert.ok(n >= 1, 'test.yml has Node 24 rest rows');
  assert.deepEqual(ns, Array.from({ length: n }, (_, k) => [k + 1, n]), `test.yml's rest rows are 1/${n} to ${n}/${n}, each once`);
  const carry = Number(/--carry-alone (\d+)/.exec(y)?.[1]);
  assert.ok(carry >= 1, 'RUN_ARGS carries the alone group');
  const halves = Number(/CONCURRENCY_HALVES: \$\{\{ matrix\.groups == 'chrome' && '\d' \|\| '(\d)' \}\}/.exec(y)?.[1]);
  assert.ok(halves >= 1, 'test.yml sets the rest shards\' CONCURRENCY_HALVES');
  const atOnce = Math.floor((4 * halves) / 2);
  const steps = restSteps(kitRoot, n, carry, atOnce);
  const worst = Math.max(...steps);
  if (worst <= HEADROOM_S) return;
  let fits = null;
  for (let m = n + 1; m <= 16 && fits === null; m++) if (Math.max(...restSteps(kitRoot, m, carry, atOnce)) <= HEADROOM_S) fits = m;
  assert.fail(`rest in ${n} shards: worst ${worst.toFixed(1)} s over ${HEADROOM_S} s (${steps.map((s) => s.toFixed(0)).join(' ')}); ${fits ? `${fits} shards fit` : 'no count up to 16 fits'}`);
});
test('test.yml states the shard counts\' rule: under 225 s a shard, at most 16 a group and 30 kit jobs, and this test past 75%', () => {
  const y = cliRead(fs.readFileSync, fs, path.join(testDir, '..', '.github', 'workflows', 'test.yml'), 'utf8');
  const rule = 'each group has the fewest shards whose weighed time, its alone step included, is under 225 s, at most 16 a group and 30 kit jobs, and run-deal.test.mjs fails past 75% of the 11-minute test step';
  assert.ok(y.replace(/\n\s*# ?/g, ' ').includes(rule), `test.yml's kit comment says: ${rule}`);
  const jobs = [...y.matchAll(/^\s*- \{ node: 24, part: (\w+)/gm)].map((m) => m[1]);
  for (const g of ['rest', 'chrome']) assert.ok(jobs.filter((j) => j === g).length <= 16, `${g}: at most 16 shards`);
  assert.ok(jobs.length <= 30, `${jobs.length} kit jobs, at most 30`);
});

// kit-1830: test-stress.yml's scheduled stress run deals the chrome and rest groups over its shards, so its repeats
// end well inside the job's limit. In one job they came to 5.7 hours of a 4-hour limit, so the daily run was cut.
const stressYml = () => cliRead(fs.readFileSync, fs, path.join(testDir, '..', '.github', 'workflows', 'test-stress.yml'), 'utf8');
const stressJob = () => /^  stress:\n((?:    .*\n|\s*\n)*)/m.exec(stressYml())?.[1] ?? '';
// a workflow expression over the event and its inputs, read as the JavaScript it also is
const expr = (text, event, inputs = {}) => new Function('github', 'inputs', 'fromJSON', `return (${text});`)({ event_name: event }, inputs, JSON.parse);
function stressShards(event, inputs) {
  const text = /^        shard: \$\{\{ (.*) \}\}$/m.exec(stressJob())?.[1];
  assert.ok(text, 'the stress job has a matrix of shards');
  return expr(text, event, inputs);
}
test('the stress job deals a full run over shards 1/n to n/n, each once, and runs chosen files in one job', () => {
  const daily = stressShards('schedule');
  assert.ok(daily.length > 1, 'more than one shard');
  assert.deepEqual(daily, daily.map((_, k) => `${k + 1}/${daily.length}`));
  assert.deepEqual(stressShards('workflow_dispatch', { files: '' }), daily, 'a dispatch with no files');
  assert.deepEqual(stressShards('workflow_dispatch', { files: 'test/search.test.mjs' }), ['1/1'], 'chosen files');
  assert.match(stressJob(), /^      fail-fast: false$/m, 'a red shard never stops the others');
  assert.match(stressJob(), /^      matrix:\n        shard: .*\n    \S/m, 'the matrix is its shards alone: an exclude would drop files unseen');
});
test('the stress step gives run.mjs its shard, chosen files none, and refuses a blank files', { skip: process.platform === 'win32' ? 'bash' : false }, () => {
  const job = stressJob();
  assert.match(job, /^          SHARD: \$\{\{ matrix\.shard \}\}$/m, 'the step reads its shard from the matrix');
  const inputs = /# --- inputs ---\n([\s\S]*?)# --- end inputs ---/.exec(job)?.[1];
  assert.ok(inputs, 'the step has its inputs block');
  const runs = job.split('\n').map((l) => l.trim()).filter((l) => /^node test\/run\.mjs /.test(l));
  assert.equal(runs.length, 1, 'one line starts run.mjs');
  // the step's own line, node standing in to print the arguments it gets
  const script = ['set -euo pipefail', "node() { printf '%s\\n' \"$@\"; }", inputs, 'ALL=6', 'CHROME=6', runs[0].replace(/ 2>&1 .*$/, '')].join('\n');
  const sel = (FILES, SHARD) => spawnSync('bash', ['-c', script], { env: { PATH: process.env.PATH, REPEAT: '3', LOAD: '0', FILES, SHARD }, encoding: 'utf8', timeout: 10000 });
  const rest = '--repeat\n3\n--concurrency\n6\n--chrome-concurrency\n6\n';
  assert.equal(sel('', '3/8').stdout, `test/run.mjs\n--group\nchrome,rest\n--shard\n3/8\n${rest}`);
  assert.equal(sel('test/a.test.mjs test/b.test.mjs', '1/1').stdout, `test/run.mjs\ntest/a.test.mjs\ntest/b.test.mjs\n${rest}`);
  const blank = sel('  ', '1/1');
  assert.equal(blank.status, 2, blank.stdout + blank.stderr);
  assert.match(blank.stdout, /files is blank/);
});
// Weighed seconds over the files a shard runs at once (4 CPUs x the larger halves / 2), times the repeats, on a runner
// as slow as the slowest measured: run 51831522524's took 1.52 times the recorded times, and the quickest 0.88. The
// third left holds the job's setup and a stuck file's watchdog on some repeats. Files with no weight are left out, as above.
const SLOW_RUNNER = 1.52;
test('the scheduled stress shards deal timings.json with no shard over two thirds of the job\'s limit on a slow runner, and a dispatch keeps 240 minutes', () => {
  const job = stressJob();
  const num = (re, what) => { const v = Number(re.exec(job)?.[1]); assert.ok(v >= 1, what); return v; };
  const limit = /^    timeout-minutes: (?:\$\{\{ (.*) \}\}|(\d+))$/m.exec(job);
  assert.ok(limit, 'the stress job has a limit');
  const minutesOn = (event) => (limit[2] ? Number(limit[2]) : expr(limit[1], event));
  const minutes = minutesOn('schedule');
  assert.equal(minutesOn('workflow_dispatch'), 240, 'a dispatch may ask for 5 repeats, or load');
  const repeat = num(/REPEAT: \$\{\{ inputs\.repeat \|\| '(\d)' \}\}/, 'a scheduled run has a repeat count');
  const atOnce = Math.floor((4 * Math.max(num(/REST_HALVES: '(\d)'/, 'REST_HALVES'), num(/CHROME_HALVES: '(\d)'/, 'CHROME_HALVES'))) / 2);
  const kitRoot = path.join(testDir, '..');
  const times = R.timingsFor(JSON.parse(cliRead(fs.readFileSync, fs, path.join(kitRoot, 'test', 'timings.json'), 'utf8')), 24);
  const weighed = fs.readdirSync(path.join(kitRoot, 'test')).filter((f) => f.endsWith('.test.mjs')).sort().map((f) => `test/${f}`).filter((f) => typeof times[f] === 'number');
  const matrix = /^        shard: /m.test(job) ? stressShards('schedule') : ['1/1'];
  const took = matrix.map((s) => {
    const [i, n] = s.split('/').map(Number);
    const files = R.planRun({ files: weighed, groups: ['chrome', 'rest'], shard: { i, n } }, kitRoot, 24).map((p) => p.file);
    return (files.reduce((a, f) => a + times[f], 0) * repeat * SLOW_RUNNER) / atOnce / 60;
  });
  const worst = Math.max(...took);
  const bar = (2 * minutes) / 3;
  assert.ok(worst <= bar, `stress in ${matrix.length} shard(s): worst ${worst.toFixed(1)} min on a slow runner, over ${bar.toFixed(1)} min, two thirds of the ${minutes}-minute limit`);
});
