// test/timings-refresh.mjs: test/timings.json from the latest green runs on main. A stand-in `gh`, first on PATH,
// answers from files written here, so nothing reaches the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const name = (k) => `test/${k}.test.mjs`;
const T = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [name(k), v]));
const GH = `#!/bin/sh
cd "$(dirname "$0")" || exit 9
echo "$*" >> calls
case "$1 $2 $3" in
  'run list --workflow') f="list-$4" ;;
  'run view --job') f="log-$5$4" ;;
  'run view '*) f="run-$3" ;;
  *) echo "stand-in gh: $*" >&2; exit 9 ;;
esac
[ -f "once-$f" ] && { rm "once-$f"; echo "HTTP 502: try again" >&2; exit 1; }
[ -f limit ] && case "$f" in log-*) echo "HTTP 403: API rate limit exceeded for user" >&2; exit 1 ;; esac
[ -f "$f" ] || { echo "HTTP 410: gone" >&2; exit 1; }
cat "$f"
`;
// A job's log as \`gh run view --job <id> --log\` prints it: test output, then run.mjs's summary of \`rows\`,
// or two where '|' parts them (the alone step's, then the test step's); \`cut\` ends the log before the second.
const log = (job, rows, { promised = null, unpassed = {}, cut = false } = {}) => {
  const at = rows.indexOf('|'), steps = at < 0 ? [rows] : [rows.slice(0, at), ...(cut ? [] : [rows.slice(at + 1)])];
  return printed(job, steps.flatMap((of) => ['ok 1 - a test', `summary: ${promised ?? of.length} file${(promised ?? of.length) === 1 ? '' : 's'}, concurrency 4`,
    ...of.map(([k, s]) => `${name(k)}  ${s.toFixed(1)}  ${unpassed[k] ?? 'ok'}`), 'unweighed on Node 24: none', 'cpu busy: 85%']));
};
const printed = (job, lines) => lines.map((l, n) => `${job}\tUNKNOWN STEP\t${n ? '' : '\uFEFF'}2027-01-02T08:59:17.9211799Z ${l}\n`).join('');

// A checkout with test files `names`, its timings.json `old`, and the stand-in gh.
function checkout(t, names, old) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtr-refresh-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const bin = path.join(dir, 'bin'), at = (f) => path.join(dir, f);
  fs.mkdirSync(at('test')); fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'gh'), GH, { mode: 0o755 });
  fs.copyFileSync(path.join(here, 'timings-refresh.mjs'), at('test/timings-refresh.mjs'));
  for (const k of names) fs.writeFileSync(at(name(k)), '');
  if (old) fs.writeFileSync(at('test/timings.json'), JSON.stringify(old));
  const lists = { 'test.yml': [], 'test-stress.yml': [] };
  let job = 0;
  // a run: `parts` is { "<major>, <part>": [[file, seconds], …] }. `of` changes what GitHub says of it, `part` a job
  const add = (workflow, id, parts, { of = {}, part = {}, gate = 'success', gateLog = true, covers = {}, logs = {} } = {}) => {
    const [kind, event, last] = workflow === 'test.yml' ? ['kit', 'push', 'tests'] : ['release', 'workflow_dispatch', 'release-check'];
    const run = { databaseId: id, workflowName: workflow.replace('.yml', ''), event, headBranch: 'main', status: 'completed', conclusion: 'success', ...of };
    const jobs = [{ databaseId: ++job, name: 'build-apps', conclusion: 'success' }];
    for (const [p, rows] of Object.entries(parts)) {
      jobs.push({ databaseId: ++job, name: `${kind} (${p})`, conclusion: part[p] ?? 'success' });
      if (logs[p] !== null) fs.writeFileSync(path.join(bin, `log---log${job}`), log(`${kind} (${p})`, rows, logs[p]));
      if (logs[p]?.once) fs.writeFileSync(path.join(bin, `once-log---log${job}`), '');
    }
    jobs.push({ databaseId: ++job, name: last, conclusion: gate });
    // that job's count of each major's files, as CI prints it: the script's own text, then what it said
    const files = {};
    for (const [p, rows] of Object.entries(parts)) for (const r of rows) if (r !== '|') (files[p.split(',')[0]] ??= new Set()).add(r[0]);
    const counts = [...new Set([...Object.keys(files), ...Object.keys(covers)])].map((m) => `Node ${m}: ${covers[m] ?? files[m].size} files from 3 jobs, each once`);
    if (gateLog) fs.writeFileSync(path.join(bin, `log---log${job}`), printed(last, ['echo "Node $n: $(wc -l < "got-$n.txt") files from $# jobs, each once"', ...counts]));
    lists[workflow].push(run);
    fs.writeFileSync(path.join(bin, `run-${id}`), JSON.stringify({ ...run, jobs }));
    for (const [w, l] of Object.entries(lists)) fs.writeFileSync(path.join(bin, `list-${w}`), JSON.stringify(l));
  };
  const limit = () => fs.writeFileSync(path.join(bin, 'limit'), '');
  let pace = { DEVTEAM_TIMINGS_PACE_MS: '0' };
  const run = (...args) => spawnSync(process.execPath, [at('test/timings-refresh.mjs'), ...args], { cwd: dir, encoding: 'utf8', timeout: 60000, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, ...pace } });
  const ok = (...args) => { const r = run(...args); assert.deepEqual([r.status, r.stderr], [0, ''], r.stdout + r.stderr); return r.stdout.split('\n'); };
  return { add, run, ok, at, limit, ownPace: () => { pace = {}; }, text: () => fs.readFileSync(at('test/timings.json'), 'utf8'), json: () => JSON.parse(fs.readFileSync(at('test/timings.json'), 'utf8')), calls: () => fs.readFileSync(path.join(bin, 'calls'), 'utf8').trim().split('\n') };
}
// A green main run with a and b in two rest shards and c in the chain; a green release check on 18 and 22.
const main = (a, b, c) => ({ '24, rest 1/2': [['a', a]], '24, rest 2/2': [['b', b]], '24, chain': [['c', c]] });
const release = { '18, rest 1/1': [['a', 7], ['b', 30.5]], '22, rest 1/1': [['a', 6], '|', ['b', 4], ['c', 2]] };

test('R1 the times are the runs\' own: the median on Node 24, the release check\'s rows, the largest in files', (t) => {
  const c = checkout(t, ['a', 'b', 'c'], null);
  c.add('test.yml', 104, main(9, 20, 1)); c.add('test.yml', 103, main(12.3, 20.4, 1), { logs: { '24, chain': { once: true } } }); c.add('test.yml', 102, main(50, 21, 1)); c.add('test.yml', 101, main(900, 900, 900));
  c.add('test-stress.yml', 90, release); c.add('test-stress.yml', 80, { '18, rest 1/1': [['a', 900]] });
  c.ok('--last', '3');
  const got = c.json();
  assert.deepEqual(got.majors, { 18: T({ a: 7, b: 30.5, c: 1 }), 22: T({ a: 6, b: 4, c: 2 }), 24: T({ a: 12.3, b: 20.4, c: 1 }) }, 'the latest three runs (one log read at the second try), the latest release check; c, not on Node 18, takes its Node 24 time');
  assert.deepEqual(got.files, T({ a: 50, b: 30.5, c: 2 }));
  assert.equal(got.run, '104');
  assert.match(got.source, /--runs 104,103,102,90 /, 'it names its runs');
  assert.match(got.source, /take their Node 24 time [^:]*: on 18: c\./, 'and the files with no row in the release check');
  const kit = JSON.parse(fs.readFileSync(path.join(here, 'timings.json'), 'utf8'));
  assert.deepEqual([Object.keys(got), typeof got.run], [Object.keys(kit), typeof kit.run], 'the shape of the kit\'s own file');
  assert.equal(c.text(), `${JSON.stringify(got, null, 2)}\n`);
  // an even count: the mean of the middle two, to a tenth
  c.ok('--last', '2');
  assert.equal(c.json().majors[24][name('b')], 20.2);
  assert.deepEqual(c.calls().filter((l) => !/^run (list|view) /.test(l)), [], 'it only reads');
});

test('R2 it says which files gained, lost or changed a time', (t) => {
  const old = { run: '1', source: 'by hand', files: T({ a: 50, b: 20, gone: 3 }), majors: { 18: T({ a: 7, b: 20 }), 22: T({ a: 6, b: 4 }), 24: T({ a: 50, b: 20 }) } };
  const c = checkout(t, ['a', 'b', 'c'], old);
  c.add('test.yml', 101, main(50, 20, 1)); c.add('test-stress.yml', 90, release);
  const said = c.ok('--last', '1').filter((l) => /^(gained|lost|changed|test\/timings)/.test(l));
  assert.deepEqual(said, ['gained: test/c.test.mjs 2 s', 'lost: test/gone.test.mjs 3 s', 'changed: test/b.test.mjs files 20 s -> 30.5 s, Node 18 20 s -> 30.5 s',
    'test/timings.json: 3 files; 1 gained, 1 lost, 1 changed a time']);
});

// each bad run times a at 900 s, so one let in would show
const BAD = {
  'not green': [main(900, 1, 1), { of: { conclusion: 'failure' } }, /not green \(failure\)/],
  'not finished': [main(900, 1, 1), { of: { status: 'in_progress', conclusion: '' } }, /not finished \(in_progress\)/],
  'on another branch': [main(900, 1, 1), { of: { headBranch: 'ticket/x' } }, /not a push on main \(push on ticket\/x\)/],
  'a pull request from a fork\'s main': [main(900, 1, 1), { of: { event: 'pull_request' } }, /not a push on main \(pull_request on main\)/],
  'a shard missing': [{ '24, rest 1/2': [['a', 900]], '24, chain': [['c', 1]] }, { covers: { 24: 3 } }, /incomplete: times of 2 files on Node 24, and its tests job counted 3/],
  'a job not green': [main(900, 1, 1), { part: { '24, chain': 'cancelled' } }, /incomplete: kit \(24, chain\) is cancelled/],
  'its coverage check not green': [main(900, 1, 1), { gate: 'failure' }, /incomplete: its tests job is not green/],
  'a log cut short': [main(900, 1, 1), { logs: { '24, rest 2/2': { promised: 2 } } }, /incomplete: kit \(24, rest 2\/2\): 1 summary rows of 2/],
  'a log cut between its two summaries': [{ '24, rest 1/2': [['a', 900], '|', ['b', 1]], '24, chain': [['c', 1]] }, { logs: { '24, rest 1/2': { cut: true } } }, /incomplete: times of 2 files on Node 24, and its tests job counted 3/],
  'no count from its coverage check': [main(900, 1, 1), { gateLog: false }, /incomplete: no log of tests \(HTTP 410: gone\)/],
  'a log gone': [main(900, 1, 1), { logs: { '24, chain': null } }, /incomplete: no log of kit \(24, chain\) \(HTTP 410: gone\)/],
  'a row that did not pass': [main(900, 1, 1), { logs: { '24, rest 2/2': { unpassed: { b: 'failed (exit 1)' } } } }, /test\/b\.test\.mjs failed \(exit 1\)/],
  'no test jobs': [{}, {}, /no kit jobs/],
};
for (const [why, [parts, how, says]] of Object.entries(BAD)) {
  test(`R3 a run is left out: ${why}`, (t) => {
    const c = checkout(t, ['a', 'b', 'c'], null);
    c.add('test.yml', 103, parts, how); c.add('test.yml', 102, main(10, 20, 1)); c.add('test.yml', 101, main(12, 20, 1)); c.add('test-stress.yml', 90, release);
    const out = c.ok('--last', '2');
    assert.match(out.find((l) => l.startsWith('left out: run 103, ')) ?? out.join('\n'), says);
    assert.equal(c.json().files[name('a')], 12, 'its times are in none of the numbers');
    assert.match(c.json().source, /--runs 102,101,90 /);
    const before = c.text(), named = c.run('--runs', '103,102,90');
    assert.deepEqual([named.status, c.text() === before], [1, true], `named outright it is refused, and nothing is written: ${named.stdout}${named.stderr}`);
  });
}
test('R4 a release check is held to the same', (t) => {
  const c = checkout(t, ['a', 'b', 'c'], null);
  const slow = { '18, rest 1/1': [['a', 900]] };
  c.add('test.yml', 101, main(10, 20, 1));
  c.add('test-stress.yml', 95, {}); // a stress run someone dispatched: none of its jobs is a release job
  c.add('test-stress.yml', 94, slow, { of: { conclusion: 'failure' } });
  c.add('test-stress.yml', 93, slow, { of: { headBranch: 'ticket/x' } });
  c.add('test-stress.yml', 92, slow, { gate: 'failure' });
  c.add('test-stress.yml', 91, slow, { covers: { 18: 2 } });
  c.add('test-stress.yml', 89, { '18, rest 1/1': [['a', 900], '|', ['b', 1]] }, { logs: { '18, rest 1/1': { cut: true } } });
  c.add('test-stress.yml', 88, slow, { logs: { '18, rest 1/1': { promised: 2 } } });
  c.add('test-stress.yml', 87, slow, { covers: { 20: 2 } }); // no Node 20 job at all
  c.add('test-stress.yml', 80, release);
  const out = c.ok('--last', '1');
  assert.deepEqual(out.filter((l) => l.startsWith('left out: ')).map((l) => l.slice(14, 16)), ['95', '94', '93', '92', '91', '89', '88', '87']);
  assert.deepEqual([c.json().majors[18][name('a')], c.json().files[name('a')]], [7, 10]);
});

test('R5 the same runs give the same bytes; a deleted file\'s time goes, and a file no run has keeps none', (t) => {
  const c = checkout(t, ['a', 'c', 'new'], { run: '1', source: 'by hand', files: T({ a: 1, new: 40 }), majors: { 24: T({ new: 40 }) } });
  c.add('test.yml', 102, main(10, 20, 1)); c.add('test.yml', 101, main(12, 20, 1)); c.add('test-stress.yml', 90, release);
  const out = c.ok('--last', '2'), first = c.text();
  for (const [where, map] of [['files', c.json().files], ...Object.entries(c.json().majors)]) assert.deepEqual(Object.keys(map), [name('a'), name('c')], `${where}: b is deleted, new has no run`);
  assert.ok(out.includes('no run has: test/new.test.mjs'), out.join('\n'));
  assert.ok(c.ok('--last', '2').includes('test/timings.json: 2 files; 0 gained, 0 lost, 0 changed a time'));
  assert.equal(c.text(), first, 'run again');
  c.ok('--runs', '90,101,102');
  assert.equal(c.text(), first, 'the runs named, in another order');
  assert.deepEqual(fs.readdirSync(c.at('test')).sort(), ['a.test.mjs', 'c.test.mjs', 'new.test.mjs', 'timings-refresh.mjs', 'timings.json'], 'nothing else is left');
});

test('R6 it refuses, and writes nothing, without the runs it needs', (t) => {
  const c = checkout(t, ['a', 'b', 'c'], { run: '1', source: 'x', files: {}, majors: {} }), before = c.text();
  const refuses = (args, code, says) => { const r = c.run(...args); assert.deepEqual([r.status, c.text()], [code, before], r.stdout + r.stderr); assert.match(r.stderr, says); };
  refuses([], 1, /gh run list --workflow failed: HTTP 410: gone; test\/timings\.json is unchanged/);
  c.add('test.yml', 101, main(10, 20, 1));
  refuses(['--last', '1'], 1, /0 usable release checks among the last 50 on main, 1 wanted/);
  c.add('test-stress.yml', 90, release);
  refuses([], 1, /1 usable test\.yml run among the last 50 on main, 9 wanted/);
  refuses(['--runs', '101,101'], 1, /one release check, not 1 and 0/);
  refuses(['--runs', '90,90'], 1, /one test\.yml run or more and one release check, not 0 and 1/);
  c.add('test-stress.yml', 91, release);
  refuses(['--runs', '101,90,91'], 1, /one release check, not 1 and 2/);
  refuses(['--runs', '90,91'], 1, /one test\.yml run or more and one release check, not 0 and 2/);
  c.add('test.yml', 70, main(1, 1, 1), { of: { workflowName: 'release' } });
  refuses(['--runs', '70,90'], 1, /run 70 is of release, not test\.yml or test-stress\.yml/);
  for (const bad of [['--last', '0'], ['--last', '21'], ['--last'], ['--runs', '101'], ['--runs', 'x,y'], ['--last', '1', '2'], ['--bogus']]) refuses(bad, 2, /^usage: /);
});

test('R6 a rate limit stops it at once: no other run is tried, and nothing is written', (t) => {
  const c = checkout(t, ['a', 'b', 'c'], { run: '1', source: 'x', files: {}, majors: {} }), before = c.text();
  c.add('test.yml', 102, main(10, 20, 1)); c.add('test.yml', 101, main(12, 20, 1)); c.add('test-stress.yml', 90, release);
  c.limit();
  const r = c.run('--last', '1');
  assert.deepEqual([r.status, c.text()], [1, before], r.stdout + r.stderr);
  assert.match(r.stderr, /^timings-refresh\.mjs: GitHub takes no more calls for now: HTTP 403: API rate limit exceeded[^\n]*\n$/, 'that line and no other');
  assert.equal(c.calls().filter((l) => l.includes('--log')).length, 1, 'one log asked for, once');
});

test('R8 logs are read one at a time, a second apart', (t) => {
  const c = checkout(t, ['a', 'b', 'c'], null);
  c.add('test.yml', 101, main(10, 20, 1), { logs: { '24, chain': { once: true } } }); c.add('test-stress.yml', 90, release);
  c.ownPace();
  const from = Date.now();
  c.ok('--last', '1');
  assert.equal(c.calls().filter((l) => l.includes('--log')).length, 8);
  assert.ok(Date.now() - from >= 7000, 'seven logs, one of them asked for twice: seven waits of a second; a slow machine only makes it longer');
});

test('R6 a timings.json it can\'t read counts as none: every time is a new one', (t) => {
  const c = checkout(t, ['a', 'b', 'c'], null);
  c.add('test.yml', 101, main(10, 20, 1)); c.add('test-stress.yml', 90, release);
  for (const old of ['{ "run": ', 'null', '{ "files": null, "majors": { "24": null } }']) {
    fs.writeFileSync(c.at('test/timings.json'), old);
    assert.ok(c.ok('--last', '1').includes('test/timings.json: 3 files; 3 gained, 0 lost, 0 changed a time'), old);
  }
});

test('R7 it says when a refresh is due and who does it, and so does the README', (t) => {
  const c = checkout(t, [], null);
  const help = c.ok('--help').join('\n');
  const readme = fs.readFileSync(path.join(here, '..', 'README.md'), 'utf8').split(/^## /m).find((s) => s.startsWith('Contributing\n'));
  for (const [where, text] of [['--help', help], ['README, Contributing', readme]]) {
    const plain = text.replaceAll('`', '').replace(/\s+/g, ' ');
    assert.match(plain, /node test\/timings-refresh\.mjs/, where);
    assert.match(plain, /a run on main prints "?STALE TIME"?, or its "?unweighed on Node"? line names a file/, `${where}: when`);
    assert.match(plain, /a chore ticket whose touches name test\/timings\.json exactly/, `${where}: who`);
    assert.match(plain, /a ticket whose own test now takes longer may raise that file's numbers the same way/, `${where}: between refreshes`);
    assert.match(plain, /once main has a green run with that ticket in it/, `${where}: and the next refresh after that`);
  }
});
