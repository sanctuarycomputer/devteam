// Review builds run gently (owner, 2026-12-03): every gate the kit runs (gate, gate --all, merge's
// gates, a gate a PR adds) goes at low CPU and IO priority, is told to start fewer processes, and
// records the 1-minute load at its start and end, so metrics can set the failure rate at high load
// against low load (gates.load_vs_failure, and the load-failures finding).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { bareProject, fleetFixture, write, json, dashboardOnFreePort, until } from './lib/kit.mjs';
import { spawn } from 'node:child_process';
import { runNode } from './lib/cli.mjs';
import { kitEntry } from './lib/kit-line.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SETTINGS = 'docs/devteam/project/settings.md';
const linux = process.platform === 'linux';
const hasIonice = linux && spawnSync('ionice', ['-c2', '-n7', 'true']).status === 0;
const ownNice = linux ? Number(cliRead(fs.readFileSync, fs, '/proc/self/stat', 'utf8').split(') ')[1].split(' ')[16]) : 0;

const editSettings = (dir, fn) => {
  const f = path.join(dir, SETTINGS);
  const txt = cliRead(fs.readFileSync, fs, f, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const j = JSON.parse(m[1]);
  fn(j);
  fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
};
const kitOf = (r) => path.join(r, 'docs/devteam/scripts/devteam.mjs');
const cli = (r, args, env = {}) => { const p = runNode(kitOf(r), args, { cwd: r, env: { ...process.env, ...env } }); return { status: p.status, text: `${p.stdout}\n${p.stderr}`, out: p.stdout }; };
const gateLines = (r) => { const d = path.join(r, 'docs/devteam/run/log'); return fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(d, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((o) => o.type === 'gate'); };
// A machine of the test's own: cpu.max for the cores, loadavg for the load, cpuinfo for the host's CPUs
// the load is spread over (default: as many as the cores).
function machine(base, { cores, load, cpus = cores }) {
  const dir = fs.mkdtempSync(path.join(base, 'machine-'));
  write(path.join(dir, 'cg', 'cpu.max'), `${cores * 100000} 100000\n`);
  write(path.join(dir, 'proc', 'loadavg'), `${load.toFixed(2)} 1.00 1.00 1/100 1234\n`);
  write(path.join(dir, 'proc', 'cpuinfo'), Array.from({ length: cpus }, (_, i) => `processor\t: ${i}\nmodel name\t: x\n\n`).join(''));
  return { DEVTEAM_CGROUP: path.join(dir, 'cg'), DEVTEAM_PROC: path.join(dir, 'proc') };
}
// What the gate's own shell sees: its niceness, its IO class, and the parallelism env.
const PROBE = (out) => `printf '%s|%s|%s|%s|%s|%s|%s\\n' "$(cut -d' ' -f19 /proc/$$/stat 2>/dev/null)" "$(ionice -p $$ 2>/dev/null)" "$JOBS" "$MAKEFLAGS" "$NODE_TEST_CONCURRENCY" "$PARALLEL_WORKERS" "$PARALLEL_TEST_PROCESSORS" > '${out}'`;
// What the kit should work out: cpu.max's cores, never more than the host has, and a quarter of them,
// halved (rounded up) over 2x the host CPUs' load; nothing ('') when that is not fewer than the cores.
// A small CI runner caps the fake cgroup at its own count.
const HOST = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
const coresOf = (n) => Math.max(1, Math.min(HOST, n));
const jobsOf = (n, load, cpus = n) => { const c = coresOf(n); const b = Math.max(1, Math.floor(c / 4)); const v = load > 2 * cpus ? Math.max(1, Math.ceil(b / 2)) : b; return v < c ? String(v) : ''; };
// A project's files committed, so a gate there is not a run on uncommitted code (dirty).
const commitAll = (r) => { for (const a of [['add', '-A'], ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'x', '--allow-empty']]) spawnSync('git', a, { cwd: r }); };
const seen = (out) => { const [nice, io, jobs, makeflags, ntc, pw, ptp] = cliRead(fs.readFileSync, fs, out, 'utf8').trim().split('|'); return { nice: Number(nice), io, jobs, makeflags, ntc, pw, ptp }; };

test('a gate runs at low CPU and IO priority by default, at normal priority when the settings say 0 and off, and plainly where nice and ionice refuse', { skip: !linux && 'reads /proc' }, () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-gentle-prio-'));
  try {
    const r = bareProject(base, 'gentle');
    const out = path.join(base, 'seen');
    // the default: nice +10, best-effort IO at level 7
    let g = cli(r, ['gate', 'test', '--', 'sh', '-c', PROBE(out)]);
    assert.equal(g.status, 0, g.text);
    let s = seen(out);
    assert.equal(s.nice, Math.min(19, ownNice + 10), 'the gate ran ten nicer than its caller');
    if (hasIonice) assert.equal(s.io, 'best-effort: prio 7', 'the gate ran at the lowest best-effort IO level');
    let last = gateLines(r).pop();
    assert.equal(last.nice, 10, 'the gate line records the niceness added');
    // gate --all runs the settings' commands the same way
    editSettings(r, (j) => { j.gates = { probe: PROBE(out) }; });
    g = cli(r, ['gate', '--all']);
    assert.equal(g.status, 0, g.text);
    assert.equal(seen(out).nice, Math.min(19, ownNice + 10), 'gate --all runs its gates nicer too');
    // idle IO, by the setting
    if (hasIonice) {
      editSettings(r, (j) => { j.review_build_ionice = 'idle'; });
      assert.equal(cli(r, ['gate', 'test', '--', 'sh', '-c', PROBE(out)]).status, 0);
      assert.equal(seen(out).io, 'idle', 'review_build_ionice idle runs it in the idle class');
    }
    // off: 0 and off are the caller's own priority
    editSettings(r, (j) => { j.review_build_nice = 0; j.review_build_ionice = 'off'; });
    g = cli(r, ['gate', 'test', '--', 'sh', '-c', PROBE(out)]);
    assert.equal(g.status, 0, g.text);
    s = seen(out);
    assert.equal(s.nice, ownNice, 'review_build_nice 0 runs at the caller\'s priority');
    if (hasIonice) assert.doesNotMatch(s.io, /prio 7|idle/, 'review_build_ionice off leaves the IO class alone');
    last = gateLines(r).pop();
    assert.equal(last.nice, undefined, 'no niceness recorded when none was added');
    // nice and ionice that refuse (a laptop without ionice, a container that says no): the gate runs plainly
    editSettings(r, (j) => { delete j.review_build_nice; delete j.review_build_ionice; });
    const shim = path.join(base, 'shim');
    for (const t of ['nice', 'ionice']) { write(path.join(shim, t), '#!/bin/sh\nexit 1\n'); fs.chmodSync(path.join(shim, t), 0o755); }
    g = cli(r, ['gate', 'test', '--', 'sh', '-c', PROBE(out)], { PATH: `${shim}${path.delimiter}${process.env.PATH}` });
    assert.equal(g.status, 0, g.text);
    assert.match(g.text, /gate test passed/);
    assert.equal(seen(out).nice, ownNice, 'without a working nice the gate still runs, at normal priority');
    // and a failing gate still fails through the prefix
    assert.equal(cli(r, ['gate', 'test', '--', 'sh', '-c', 'exit 3']).status, 1);
    assert.equal(gateLines(r).pop().ok, false);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('only node --test is told how many processes to start: a quarter of the cgroup\'s cores, halved over 2x the host\'s load; jest, vitest, Rails, parallel_tests and make are told nothing', { skip: !linux && 'reads /proc' }, () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-gentle-jobs-'));
  try {
    const r = bareProject(base, 'gentle');
    const out = path.join(base, 'seen');
    const shim = path.join(base, 'bin');
    const argsOut = path.join(base, 'args');
    // runners that write down the arguments they got and what the env told them
    const rec = `#!/bin/sh\nprintf '%s ' "$@" > '${argsOut}'\n${PROBE(out)}\n`;
    for (const n of ['jest', 'vitest', 'rails', 'parallel_test', 'make']) write(path.join(shim, n), rec);
    write(path.join(shim, 'npx'), '#!/bin/sh\nexec "$@"\n');
    // a node that takes --test-concurrency (it answers the probe), and one that doesn't
    write(path.join(shim, 'node'), `#!/bin/sh\ncase "$*" in *" -e true") exit 0 ;; esac\n${rec.slice(10)}`);
    write(path.join(base, 'old', 'node'), `#!/bin/sh\ncase "$*" in *" -e true") exit 9 ;; esac\n${rec.slice(10)}`);
    for (const n of ['jest', 'vitest', 'rails', 'parallel_test', 'make', 'npx', 'node']) fs.chmodSync(path.join(shim, n), 0o755);
    fs.chmodSync(path.join(base, 'old', 'node'), 0o755);
    const node = path.join(shim, 'node');
    const env = (m) => ({ ...machine(base, m), PATH: `${shim}${path.delimiter}${process.env.PATH}` });
    const run = (e, ...argv) => { const g = cli(r, ['gate', 'test', '--', ...argv], e); assert.equal(g.status, 0, g.text); return gateLines(r).pop(); };
    const args = () => cliRead(fs.readFileSync, fs, argsOut, 'utf8').trim();
    const noEnv = (what) => { const s = seen(out); assert.deepEqual([s.jobs, s.makeflags, s.ntc, s.pw, s.ptp], ['', '', '', '', ''], `${what}: no JOBS, MAKEFLAGS, NODE_TEST_CONCURRENCY, PARALLEL_WORKERS or PARALLEL_TEST_PROCESSORS`); };
    const flag = (n) => (n ? `--test --test-concurrency=${n} a.test.mjs` : '--test a.test.mjs');
    // 12 cores (cpu.max, capped at the host's), load 1: 3 on a host with 12 or more
    const j = jobsOf(12, 1);
    let line = run(env({ cores: 12, load: 1 }), node, '--test', 'a.test.mjs');
    assert.equal(args(), flag(j));
    noEnv('node --test');
    assert.equal(line.jobs, j ? Number(j) : undefined);
    assert.equal(line.cores, coresOf(12), 'the cores are cpu.max\'s, never over the host\'s');
    assert.deepEqual(line.load, [1, 1], 'the load at the start and the end');
    assert.equal(line.load_cpus, 12, 'set against the host\'s CPUs (cpuinfo)');
    // a cgroup smaller than the host is read as itself: 4 cores, 1 job (cpu.max, not nproc)
    line = run(env({ cores: 4, load: 1 }), node, '--test', 'a.test.mjs');
    assert.equal(line.cores, coresOf(4));
    if (HOST > 4) assert.equal(args(), flag('1'), 'cpu.max, not the host\'s count');
    // the host's load against the host's CPUs: 30 on 32 CPUs is not high for a 12-core cgroup; on 12 it is
    run(env({ cores: 12, load: 30, cpus: 32 }), node, '--test', 'a.test.mjs');
    assert.equal(args(), flag(jobsOf(12, 30, 32)));
    line = run(env({ cores: 12, load: 30 }), node, '--test', 'a.test.mjs');
    assert.equal(args(), flag(jobsOf(12, 30)));
    if (HOST >= 12) assert.equal(args(), flag('2'));
    assert.deepEqual(line.load, [30, 30]);
    // exactly 2x is not above it
    run(env({ cores: 12, load: 24 }), node, '--test', 'a.test.mjs');
    assert.equal(args(), flag(jobsOf(12, 1)));
    // one core: nothing to lower, nothing passed
    line = run(env({ cores: 1, load: 50 }), node, '--test', 'a.test.mjs');
    assert.equal(args(), flag(''));
    assert.equal(line.jobs, undefined);
    // the command's own number, a config file, a script's own --test, a node that refuses: left alone
    for (const a of [['--test', '--test-concurrency=1', 'a.test.mjs'], ['--experimental-config-file=node.config.json', '--test', 'a.test.mjs'], ['script.js', '--test']]) {
      line = run(env({ cores: 12, load: 1 }), node, ...a);
      assert.equal(args(), a.join(' '), `${a.join(' ')}: left alone`);
      assert.equal(line.jobs, undefined, 'and no jobs recorded');
    }
    run(env({ cores: 12, load: 1 }), path.join(base, 'old', 'node'), '--test', 'a.test.mjs');
    assert.equal(args(), '--test a.test.mjs', 'a node that refuses --test-concurrency gets none');
    // every other runner gets nothing: no flag, no env, no jobs on its line, whatever its config says
    // (a pin can come from a spread base config, mergeConfig, extends or a preset the kit can't see)
    write(path.join(r, 'test', 'test_helper.rb'), 'class ActiveSupport::TestCase\n  parallelize(workers: :number_of_processors)\nend\n');
    for (const a of [['jest', '--ci'], ['npx', 'jest'], ['vitest', 'run'], ['npx', 'vitest', 'run'], ['rails', 'test'], ['parallel_test', 'spec'], ['make', 'test']]) {
      line = run(env({ cores: 12, load: 1 }), ...a);
      assert.equal(args(), a.slice(a[0] === 'npx' ? 1 : 0).slice(1).join(' '), `${a.join(' ')}: its arguments as given`);
      noEnv(a.join(' '));
      assert.equal(line.jobs, undefined, `${a.join(' ')}: no jobs recorded`);
    }
    // a gate given as a shell line gets no env either
    run(env({ cores: 12, load: 1 }), 'sh', '-c', PROBE(out));
    noEnv('sh -c');
    // the setting's number, unless it is not fewer than the cores; 0 passes nothing
    editSettings(r, (x) => { x.review_build_jobs = 2; });
    line = run(env({ cores: 12, load: 30 }), node, '--test', 'a.test.mjs');
    if (HOST > 2) { assert.equal(args(), flag('2')); assert.equal(line.jobs, 2); }
    editSettings(r, (x) => { x.review_build_jobs = 64; });
    run(env({ cores: 12, load: 1 }), node, '--test', 'a.test.mjs');
    assert.equal(args(), flag(''), 'a setting at or over the cores raises nothing');
    editSettings(r, (x) => { x.review_build_jobs = 0; });
    line = run(env({ cores: 12, load: 1 }), node, '--test', 'a.test.mjs');
    assert.equal(args(), flag(''));
    assert.equal(line.jobs, undefined);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('a serial make gate stays serial: the kit passes no MAKEFLAGS', { skip: (!linux || spawnSync('make', ['--version']).status !== 0) && 'needs make' }, () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-gentle-make-'));
  try {
    const r = bareProject(base, 'gentle');
    const mk = path.join(base, 'mk');
    // two targets that race when run at once: two must see one's file
    write(path.join(mk, 'Makefile'), 'all: one two\none:\n\tsleep 1; touch one.done\ntwo:\n\ttest -f one.done\n');
    const g = cli(r, ['gate', 'test', '--', 'make', '-s', '-C', mk], machine(base, { cores: 12, load: 1 }));
    assert.equal(g.status, 0, `make ran its targets in parallel: ${g.text}`);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('merge runs a gate a PR adds gently too', { skip: !linux && 'reads /proc' }, () => {
  const F = fleetFixture('gentle-merge');
  try {
    const out = path.join(F.base, 'seen');
    const w = path.join(F.old, '.worktrees', 'chore-probe');
    F.g(['worktree', 'add', '-q', '-b', 'chore-probe', w, 'origin/main'], F.old);
    editSettings(w, (j) => { j.gates = { probe: PROBE(out) }; });
    F.g(['add', '-A'], w);
    F.g(['commit', '-qm', 'probe'], w);
    F.g(['push', '-q', 'origin', 'chore-probe'], w);
    F.g(['worktree', 'remove', '--force', w], F.old);
    write(path.join(F.old, 'docs/devteam/run/pr/chore-probe.md'), '# chore-probe: x\n\n## One-way doors\n\nNone.\n');
    const m = F.run(F.old, ['merge', '--chore', 'probe', '--dry-run'], { DEVTEAM_ROLE: 'supervisor', ...machine(F.base, { cores: 8, load: 1 }) });
    assert.equal(m.status, 0, `${m.out}\n${m.err}`);
    const s = seen(out);
    assert.equal(s.nice, Math.min(19, ownNice + 10), 'the added gate ran ten nicer');
    assert.deepEqual([s.jobs, s.makeflags, s.ntc, s.pw, s.ptp], ['', '', '', '', ''], 'and was told no number');
    const line = gateLines(F.old).filter((o) => o.gate === 'probe').pop();
    assert.deepEqual([line.cores, line.jobs, line.nice, line.load], [coresOf(8), undefined, 10, [1, 1]]);
  } finally { F.done(); }
});

// A junit report whose one test failed by timing out, or plainly.
const junit = (file, how) => write(file, `<testsuites><testsuite name="s"><testcase classname="s" name="t" time="1.5">${how === 'timeout' ? '<failure message="Test timed out after 5000ms"/>' : how === 'fail' ? '<failure message="expected 1 to equal 2"/>' : ''}</testcase></testsuite></testsuites>\n`);

test('metrics sets the failure rate at high load against low load, counts the timeouts, and raises load-failures when high load fails far more', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-gentle-load-'));
  try {
    const r = bareProject(base, 'gentle');
    commitAll(r);
    const rep = path.join(base, 'report.xml');
    const gate = (load, how) => {
      junit(rep, how);
      cli(r, ['gate', 'test', '--junit', rep, '--', 'sh', '-c', how === 'pass' ? 'true' : 'false'], machine(base, { cores: 2, load }));
    };
    // 9 runs a side: below the finding's minimum
    for (let i = 0; i < 9; i++) gate(5, i < 6 ? 'timeout' : 'pass'); // mean load 5 > 2x2: high
    for (let i = 0; i < 9; i++) gate(4, i < 1 ? 'fail' : 'pass'); // 4 is not above 2x2: low
    let m = json(cli(r, ['metrics', '--json']).out);
    let lf = m.gates.load_vs_failure;
    assert.equal(lf.threshold, 'mean 1-minute load above 2x the host CPUs');
    assert.deepEqual(lf.high, { runs: 9, failed: 6, fail_rate: 0.67, timeout_failed: 6 });
    assert.deepEqual(lf.low, { runs: 9, failed: 1, fail_rate: 0.11, timeout_failed: 0 });
    assert.equal(lf.ratio, 6);
    assert.ok(!m.findings.some((f) => f.kind === 'load-failures'), 'nine runs a side is too few to say');
    // the tenth on each side
    gate(5, 'timeout');
    gate(1, 'pass');
    m = json(cli(r, ['metrics', '--json']).out);
    lf = m.gates.load_vs_failure;
    assert.deepEqual([lf.high.runs, lf.high.failed, lf.high.timeout_failed, lf.low.runs, lf.low.failed], [10, 7, 7, 10, 1]);
    const f = m.findings.find((x) => x.kind === 'load-failures');
    assert.ok(f, `a finding: ${JSON.stringify(m.findings.map((x) => x.kind))}`);
    assert.equal(f.severity, 'medium');
    assert.match(f.detail, /gates fail 70% of 10 run\(s\) at high load .* against 10% of 10 at low load; 7 high-load failure\(s\) had a test that timed out/);
    // a test's timeout is on its own line in the gate's tests
    const timedOut = gateLines(r).filter((o) => o.tests?.some((t) => t.timeout));
    assert.equal(timedOut.length, 7);
    assert.ok(gateLines(r).every((o) => !o.tests?.some((t) => t.timeout && !t.failed)));
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('the same failure rate at both loads raises nothing', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-gentle-even-'));
  try {
    const r = bareProject(base, 'gentle');
    commitAll(r);
    for (const load of [5, 1]) for (let i = 0; i < 10; i++) cli(r, ['gate', 'test', '--', 'sh', '-c', i < 3 ? 'false' : 'true'], machine(base, { cores: 2, load }));
    const m = json(cli(r, ['metrics', '--json']).out);
    assert.equal(m.gates.load_vs_failure.high.fail_rate, 0.3);
    assert.equal(m.gates.load_vs_failure.low.fail_rate, 0.3);
    assert.equal(m.gates.load_vs_failure.ratio, 1);
    assert.ok(!m.findings.some((f) => f.kind === 'load-failures'));
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

// Gate lines written straight to the log, as a run would leave them: each { ok, load, cores, cpus, ... }.
function gateLog(r, runs) {
  const f = path.join(r, 'docs/devteam/run/log', 'supervisor-2026-11.jsonl');
  const t0 = Date.parse('2026-11-20T10:00:00Z');
  const lines = runs.map((x, i) => {
    const at = new Date(t0 + i * 1000).toISOString();
    const { cpus, ...rest } = x;
    return JSON.stringify({ v: 1, id: `r-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`, type: 'gate', op: 'new', at, by: 'supervisor', gate: 'test', ms: 1000, sha: 'a'.repeat(40), tests_total: 0, tests: [], cores: 2, ...(cpus ? { load_cpus: cpus } : {}), ...rest });
  });
  write(f, `${lines.join('\n')}\n`);
}
const many = (n, x) => Array.from({ length: n }, () => ({ ...x }));
const lvf = (r) => { const m = json(cli(r, ['metrics', '--json']).out); return { lf: m.gates.load_vs_failure, found: m.findings.find((f) => f.kind === 'load-failures') }; };

test('the load measure: pre-existing debt and runs on uncommitted code left out, the mean of start and end load against the host CPUs, and the finding only at twice as often, ten points more and three failures', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-gentle-measure-'));
  try {
    const r = bareProject(base, 'gentle');
    const HI = { load: [5, 5] }, LO = { load: [1, 1] }; // 2 cores: 5 is above 2x, 1 is not
    // 15% against 5%: exactly ten points (0.15 - 0.05 is under 0.1 in floating point)
    gateLog(r, [...many(3, { ...HI, ok: false }), ...many(17, { ...HI, ok: true }), ...many(1, { ...LO, ok: false }), ...many(19, { ...LO, ok: true })]);
    let { lf, found } = lvf(r);
    assert.deepEqual([lf.high.runs, lf.high.failed, lf.low.runs, lf.low.failed], [20, 3, 20, 1]);
    assert.ok(found, 'exactly ten points above, three times the rate: a finding');
    // two times over, but five points: too small to say
    gateLog(r, [...many(1, { ...HI, ok: false }), ...many(19, { ...HI, ok: true }), ...many(20, { ...LO, ok: true })]);
    ({ lf, found } = lvf(r));
    assert.deepEqual([lf.high.failed, lf.low.failed], [1, 0]);
    assert.ok(!found, 'five points is under ten');
    // ten points but under twice as often (30% against 20%): nothing
    gateLog(r, [...many(6, { ...HI, ok: false }), ...many(14, { ...HI, ok: true }), ...many(4, { ...LO, ok: false }), ...many(16, { ...LO, ok: true })]);
    ({ lf, found } = lvf(r));
    assert.deepEqual([lf.high.failed, lf.low.failed], [6, 4]);
    assert.ok(!found, 'ten points above but not twice as often');
    // twice as often and ten points, but two failures (2 of 20 against none): too few to say
    gateLog(r, [...many(2, { ...HI, ok: false }), ...many(18, { ...HI, ok: true }), ...many(20, { ...LO, ok: true })]);
    ({ lf, found } = lvf(r));
    assert.deepEqual([lf.high.failed, lf.low.failed], [2, 0]);
    assert.ok(!found, 'under three high-load failures');
    // the same, plus pre-existing failures and runs on uncommitted code at high load: neither counts
    gateLog(r, [...many(1, { ...HI, ok: false }), ...many(19, { ...HI, ok: true }), ...many(20, { ...LO, ok: true }), ...many(10, { ...HI, ok: false, preexisting: true }), ...many(10, { ...HI, ok: false, dirty: true })]);
    ({ lf, found } = lvf(r));
    assert.deepEqual([lf.high.runs, lf.high.failed, lf.low.runs], [30, 1, 20], 'pre-existing runs count as runs, not failures; dirty runs not at all');
    assert.ok(!found);
    // the mean of the start and the end: [6, 1] is 3.5, low; [1, 9] is 5, high
    gateLog(r, [...many(1, { load: [6, 1], ok: true }), ...many(2, { load: [1, 9], ok: true })]);
    ({ lf } = lvf(r));
    assert.deepEqual([lf.high.runs, lf.low.runs], [2, 1], 'the mean of start and end load, not the start alone');
    // set against the host's CPUs where the line says them: load 10 on 32 CPUs is low for a 2-core cgroup
    gateLog(r, [...many(2, { load: [10, 10], cpus: 32, ok: true }), ...many(1, { load: [10, 10], ok: true })]);
    ({ lf } = lvf(r));
    assert.deepEqual([lf.high.runs, lf.low.runs], [1, 2], 'load_cpus, else cores');
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

// A child of the kit runs its entry: devteam.mjs at the source, cli.mjs in the package. Its name, for project r's kit,
// as a pattern.
const entryName = (r) => path.basename(kitEntry(path.join(r, 'docs/devteam'))).replace('.', '\\.');

// A nice on PATH that writes down what it runs, then runs it with the real one.
function niceSpy(base) {
  const dir = path.join(base, 'spy');
  const log = path.join(base, 'nice.log');
  const real = spawnSync('sh', ['-c', 'command -v nice'], { encoding: 'utf8' }).stdout.trim();
  write(path.join(dir, 'nice'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\nexec '${real}' "$@"\n`);
  fs.chmodSync(path.join(dir, 'nice'), 0o755);
  return { PATH: `${dir}${path.delimiter}${process.env.PATH}`, said: () => (fs.existsSync(log) ? cliRead(fs.readFileSync, fs, log, 'utf8') : '') };
}

test("the wait loop's children (metrics) run gently, and not when the settings say 0", { skip: !linux && 'nice on PATH' }, async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-gentle-wait-'));
  try {
    const r = bareProject(base, 'gentle');
    const spy = niceSpy(base);
    const wait = async () => {
      const w = spawn(process.execPath, [kitOf(r), 'wait', '--minutes', '1'], { cwd: r, env: { ...process.env, DEVTEAM_ROLE: 'supervisor', PATH: spy.PATH, DEVTEAM_TEST_WAIT_CYCLE_MS: '200' }, stdio: 'ignore' });
      try { await until(() => /metrics --json/.test(spy.said()) || w.exitCode !== null, 'a metrics child'); } finally { w.kill('SIGKILL'); }
    };
    await wait();
    assert.match(spy.said(), new RegExp(`^-n 10 .*${entryName(r)} metrics --json$`, 'm'), 'metrics ran under nice -n 10');
    fs.rmSync(path.join(base, 'nice.log'));
    editSettings(r, (j) => { j.review_build_nice = 0; });
    const w = spawn(process.execPath, [kitOf(r), 'wait', '--minutes', '1'], { cwd: r, env: { ...process.env, DEVTEAM_ROLE: 'supervisor', PATH: spy.PATH, DEVTEAM_TEST_WAIT_CYCLE_MS: '200', DEVTEAM_TEST_WAIT_TRACE: path.join(base, 'trace.jsonl') }, stdio: 'ignore' });
    try { await until(() => fs.existsSync(path.join(base, 'trace.jsonl')) && cliRead(fs.readFileSync, fs, path.join(base, 'trace.jsonl'), 'utf8').includes('metrics') || w.exitCode !== null, 'a traced cycle'); } finally { w.kill('SIGKILL'); }
    assert.doesNotMatch(spy.said(), /metrics/, 'review_build_nice 0: metrics at normal priority');
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test("the dashboard's periodic children run gently; the first page's dashboard-data build, which the owner waits on, does not", { skip: !linux && 'nice on PATH', timeout: 300000 }, async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-gentle-dash-'));
  const r = bareProject(base, 'gentle');
  const spy = niceSpy(base);
  const { dash, port } = await dashboardOnFreePort(r, { ...process.env, PATH: spy.PATH });
  try {
    await until(() => new RegExp(`${entryName(r)} hello --json`).test(spy.said()), 'a hello child under nice');
    const res = await fetch(`http://127.0.0.1:${port}/api/data`);
    assert.equal(res.status, 200);
    assert.match(spy.said(), new RegExp(`^-n 10 .*${entryName(r)} hello --json`, 'm'));
    assert.doesNotMatch(spy.said(), /dashboard-data/, 'the first build, with no page yet, ran at normal priority');
  } finally { await dash.stop(); fs.rmSync(base, { recursive: true, force: true }); }
});

test("a dashboard-data build a page read waits on runs at normal priority, after the first one too", { skip: !linux && 'nice on PATH', timeout: 300000 }, async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-gentle-read-'));
  const r = bareProject(base, 'gentle');
  const spy = niceSpy(base);
  // every build counts as quick (each read waits for its own) and none is reused
  const { dash, port } = await dashboardOnFreePort(r, { ...process.env, PATH: spy.PATH, DEVTEAM_DATA_QUICK_MS: '600000', DEVTEAM_DATA_REUSE_MS: '0', DEVTEAM_DATA_WAIT_MS: '600000' });
  try {
    await until(() => new RegExp(`${entryName(r)} hello --json`).test(spy.said()), 'a hello child under nice: the spy works');
    const body = async () => { const res = await fetch(`http://127.0.0.1:${port}/api/data`); assert.equal(res.status, 200); return JSON.parse(await res.text()).generated_at; };
    const first = await body();
    let second = first;
    await until(async () => (second = await body()) !== first, 'a second build, for a later read');
    assert.doesNotMatch(spy.said(), /dashboard-data/, 'the builds page reads waited on ran at normal priority');
  } finally { await dash.stop(); fs.rmSync(base, { recursive: true, force: true }); }
});

// A running process whose command line has the text: its pid, niceness and IO class.
function findProc(text) {
  for (const pid of fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d))) {
    let cmd = '';
    try { cmd = cliRead(fs.readFileSync, fs, `/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' '); } catch { continue; }
    if (!cmd.includes(text) || cmd.includes('findProc')) continue;
    try {
      const nice = Number(cliRead(fs.readFileSync, fs, `/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ')[16]);
      return { pid, cmd, nice, io: spawnSync('ionice', ['-p', pid], { encoding: 'utf8' }).stdout.trim() };
    } catch { continue; }
  }
  return null;
}

test("the dashboard's accounts tick, which can relaunch sessions (and start the tmux server they all inherit), runs at normal priority", { skip: !linux && 'reads /proc', timeout: 300000 }, async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-gentle-acct-'));
  const r = bareProject(base, 'gentle');
  const spy = niceSpy(base);
  const { dash } = await dashboardOnFreePort(r, { ...process.env, PATH: spy.PATH, DEVTEAM_ACCOUNTS_MS: '300' });
  try {
    let seenTick = null;
    // the kit's children run its entry: scripts/devteam.mjs at the source, scripts/cli.mjs in the package
    const tag = `${kitEntry(path.join(r, 'docs/devteam'))} accounts-tick`;
    await until(() => (seenTick = findProc(tag)), 'an accounts-tick child');
    assert.equal(seenTick.nice, ownNice, `accounts-tick ran at the dashboard's own niceness: ${JSON.stringify(seenTick)}`);
    if (hasIonice) assert.doesNotMatch(seenTick.io, /prio 7|idle/, 'and its IO class');
    assert.doesNotMatch(spy.said(), /accounts-tick/, 'never under nice');
  } finally { await dash.stop(); fs.rmSync(base, { recursive: true, force: true }); }
});
