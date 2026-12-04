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

const SETTINGS = 'docs/devteam/project/settings.md';
const linux = process.platform === 'linux';
const hasIonice = linux && spawnSync('ionice', ['-c2', '-n7', 'true']).status === 0;
const ownNice = linux ? Number(fs.readFileSync('/proc/self/stat', 'utf8').split(') ')[1].split(' ')[16]) : 0;

const editSettings = (dir, fn) => {
  const f = path.join(dir, SETTINGS);
  const txt = fs.readFileSync(f, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const j = JSON.parse(m[1]);
  fn(j);
  fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
};
const kitOf = (r) => path.join(r, 'docs/devteam/scripts/devteam.mjs');
const cli = (r, args, env = {}) => { const p = runNode(kitOf(r), args, { cwd: r, env: { ...process.env, ...env } }); return { status: p.status, text: `${p.stdout}\n${p.stderr}`, out: p.stdout }; };
const gateLines = (r) => { const d = path.join(r, 'docs/devteam/run/log'); return fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(d, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((o) => o.type === 'gate'); };
// A machine of the test's own: cpu.max for the cores, loadavg for the load.
function machine(base, { cores, load }) {
  const dir = fs.mkdtempSync(path.join(base, 'machine-'));
  write(path.join(dir, 'cg', 'cpu.max'), `${cores * 100000} 100000\n`);
  write(path.join(dir, 'proc', 'loadavg'), `${load.toFixed(2)} 1.00 1.00 1/100 1234\n`);
  return { DEVTEAM_CGROUP: path.join(dir, 'cg'), DEVTEAM_PROC: path.join(dir, 'proc') };
}
// What the gate's own shell sees: its niceness, its IO class, and the parallelism env.
const PROBE = (out) => `printf '%s|%s|%s|%s|%s|%s|%s\\n' "$(cut -d' ' -f19 /proc/$$/stat 2>/dev/null)" "$(ionice -p $$ 2>/dev/null)" "$JOBS" "$MAKEFLAGS" "$NODE_TEST_CONCURRENCY" "$PARALLEL_WORKERS" "$PARALLEL_TEST_PROCESSORS" > '${out}'`;
// What the kit should work out: cpu.max's cores, never more than the host has, and a quarter of them,
// halved (rounded up) over 2x load. A small CI runner caps the fake cgroup at its own count.
const HOST = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
const coresOf = (n) => Math.max(1, Math.min(HOST, n));
const jobsOf = (n, load) => { const c = coresOf(n); const b = Math.max(1, Math.floor(c / 4)); return String(load > 2 * c ? Math.max(1, Math.ceil(b / 2)) : b); };
const seen = (out) => { const [nice, io, jobs, makeflags, ntc, pw, ptp] = fs.readFileSync(out, 'utf8').trim().split('|'); return { nice: Number(nice), io, jobs, makeflags, ntc, pw, ptp }; };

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

test('a gate is told how many processes to start: a quarter of the cgroup\'s cores, halved over 2x load, the setting\'s number, never over a value already set', { skip: !linux && 'reads /proc' }, () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-gentle-jobs-'));
  try {
    const r = bareProject(base, 'gentle');
    const out = path.join(base, 'seen');
    const run = (env, ...argv) => { const g = cli(r, ['gate', 'test', '--', ...(argv.length ? argv : ['sh', '-c', PROBE(out)])], env); assert.equal(g.status, 0, g.text); return gateLines(r).pop(); };
    // 12 cores (cpu.max, capped at the host's), load 1: 3 on a host with 12 or more
    const j = jobsOf(12, 1);
    let line = run(machine(base, { cores: 12, load: 1 }));
    let s = seen(out);
    assert.deepEqual([s.jobs, s.makeflags, s.ntc, s.pw, s.ptp], [j, `-j${j}`, j, j, j]);
    assert.equal(line.jobs, Number(j));
    assert.equal(line.cores, coresOf(12), 'the cores are cpu.max\'s, never over the host\'s');
    assert.deepEqual(line.load, [1, 1], 'the load at the start and the end');
    // a cgroup smaller than the host is read as itself: 4 cores, 1 job (cpu.max, not nproc)
    line = run(machine(base, { cores: 4, load: 1 }));
    assert.equal(line.cores, coresOf(4));
    if (HOST > 4) assert.equal(seen(out).jobs, '1', 'cpu.max, not the host\'s count');
    // load above 2x cores: halved, rounded up
    line = run(machine(base, { cores: 12, load: 30 }));
    assert.equal(seen(out).jobs, jobsOf(12, 30));
    if (HOST >= 12) assert.equal(seen(out).jobs, '2');
    assert.deepEqual(line.load, [30, 30]);
    // exactly 2x is not above it
    run(machine(base, { cores: 12, load: 2 * coresOf(12) }));
    assert.equal(seen(out).jobs, jobsOf(12, 1));
    // two cores: never below one
    run(machine(base, { cores: 2, load: 50 }));
    assert.equal(seen(out).jobs, '1');
    // a value the caller set wins; the rest still get the plan's
    run({ ...machine(base, { cores: 12, load: 1 }), JOBS: '7', MAKEFLAGS: '-j9 -k' });
    s = seen(out);
    assert.deepEqual([s.jobs, s.makeflags, s.ntc], ['7', '-j9 -k', jobsOf(12, 1)]);
    // the setting's number
    editSettings(r, (j) => { j.review_build_jobs = 5; });
    line = run(machine(base, { cores: 12, load: 30 }));
    assert.equal(seen(out).jobs, '5');
    assert.equal(line.jobs, 5);
    // 0 passes nothing
    editSettings(r, (j) => { j.review_build_jobs = 0; });
    line = run(machine(base, { cores: 12, load: 1 }));
    s = seen(out);
    assert.deepEqual([s.jobs, s.makeflags, s.ntc, s.pw, s.ptp], ['', '', '', '', '']);
    assert.equal(line.jobs, undefined);
    editSettings(r, (j) => { delete j.review_build_jobs; });
    // argv a test runner reads: jest gets --maxWorkers, unless it sets its own
    const shim = path.join(base, 'bin');
    const argsOut = path.join(base, 'args');
    write(path.join(shim, 'jest'), `#!/bin/sh\nprintf '%s ' "$@" > '${argsOut}'\n`);
    write(path.join(shim, 'npx'), '#!/bin/sh\nexec "$@"\n');
    // a node that takes --test-concurrency (it answers the probe), and one that doesn't
    write(path.join(shim, 'node'), `#!/bin/sh\ncase "$*" in *-e*) exit 0 ;; esac\nprintf '%s ' "$@" > '${argsOut}'\n`);
    write(path.join(base, 'old', 'node'), `#!/bin/sh\ncase "$*" in *-e*) exit 9 ;; esac\nprintf '%s ' "$@" > '${argsOut}'\n`);
    for (const f of [path.join(shim, 'jest'), path.join(shim, 'npx'), path.join(shim, 'node'), path.join(base, 'old', 'node')]) fs.chmodSync(f, 0o755);
    const env = { ...machine(base, { cores: 12, load: 1 }), PATH: `${shim}${path.delimiter}${process.env.PATH}` };
    const args = () => fs.readFileSync(argsOut, 'utf8').trim();
    const n = jobsOf(12, 1);
    run(env, 'jest', '--ci');
    assert.equal(args(), `--ci --maxWorkers=${n}`);
    run(env, 'npx', 'jest');
    assert.equal(args(), `--maxWorkers=${n}`, 'through npx too');
    run(env, 'jest', '--runInBand');
    assert.equal(args(), '--runInBand', 'a gate that sets its own is left alone');
    run(env, path.join(shim, 'node'), '--test', 'a.test.mjs');
    assert.equal(args(), `--test --test-concurrency=${n} a.test.mjs`);
    run(env, path.join(base, 'old', 'node'), '--test', 'a.test.mjs');
    assert.equal(args(), '--test a.test.mjs', 'a node that refuses --test-concurrency gets none');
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
    assert.equal(s.jobs, jobsOf(8, 1), 'and was told a quarter of 8 cores');
    const line = gateLines(F.old).filter((o) => o.gate === 'probe').pop();
    assert.deepEqual([line.cores, line.jobs, line.nice, line.load], [coresOf(8), Number(jobsOf(8, 1)), 10, [1, 1]]);
  } finally { F.done(); }
});

// A junit report whose one test failed by timing out, or plainly.
const junit = (file, how) => write(file, `<testsuites><testsuite name="s"><testcase classname="s" name="t" time="1.5">${how === 'timeout' ? '<failure message="Test timed out after 5000ms"/>' : how === 'fail' ? '<failure message="expected 1 to equal 2"/>' : ''}</testcase></testsuite></testsuites>\n`);

test('metrics sets the failure rate at high load against low load, counts the timeouts, and raises load-failures when high load fails far more', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-gentle-load-'));
  try {
    const r = bareProject(base, 'gentle');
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
    assert.equal(lf.threshold, 'mean 1-minute load above 2x cores');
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
    for (const load of [5, 1]) for (let i = 0; i < 10; i++) cli(r, ['gate', 'test', '--', 'sh', '-c', i < 3 ? 'false' : 'true'], machine(base, { cores: 2, load }));
    const m = json(cli(r, ['metrics', '--json']).out);
    assert.equal(m.gates.load_vs_failure.high.fail_rate, 0.3);
    assert.equal(m.gates.load_vs_failure.low.fail_rate, 0.3);
    assert.equal(m.gates.load_vs_failure.ratio, 1);
    assert.ok(!m.findings.some((f) => f.kind === 'load-failures'));
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

// A nice on PATH that writes down what it runs, then runs it with the real one.
function niceSpy(base) {
  const dir = path.join(base, 'spy');
  const log = path.join(base, 'nice.log');
  const real = spawnSync('sh', ['-c', 'command -v nice'], { encoding: 'utf8' }).stdout.trim();
  write(path.join(dir, 'nice'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\nexec '${real}' "$@"\n`);
  fs.chmodSync(path.join(dir, 'nice'), 0o755);
  return { PATH: `${dir}${path.delimiter}${process.env.PATH}`, said: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '') };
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
    assert.match(spy.said(), /^-n 10 .*devteam\.mjs metrics --json$/m, 'metrics ran under nice -n 10');
    fs.rmSync(path.join(base, 'nice.log'));
    editSettings(r, (j) => { j.review_build_nice = 0; });
    const w = spawn(process.execPath, [kitOf(r), 'wait', '--minutes', '1'], { cwd: r, env: { ...process.env, DEVTEAM_ROLE: 'supervisor', PATH: spy.PATH, DEVTEAM_TEST_WAIT_CYCLE_MS: '200', DEVTEAM_TEST_WAIT_TRACE: path.join(base, 'trace.jsonl') }, stdio: 'ignore' });
    try { await until(() => fs.existsSync(path.join(base, 'trace.jsonl')) && fs.readFileSync(path.join(base, 'trace.jsonl'), 'utf8').includes('metrics') || w.exitCode !== null, 'a traced cycle'); } finally { w.kill('SIGKILL'); }
    assert.doesNotMatch(spy.said(), /metrics/, 'review_build_nice 0: metrics at normal priority');
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test("the dashboard's periodic children run gently; the first page's dashboard-data build, which the owner waits on, does not", { skip: !linux && 'nice on PATH', timeout: 300000 }, async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-gentle-dash-'));
  const r = bareProject(base, 'gentle');
  const spy = niceSpy(base);
  const { dash, port } = await dashboardOnFreePort(r, { ...process.env, PATH: spy.PATH });
  try {
    await until(() => /devteam\.mjs hello --json/.test(spy.said()), 'a hello child under nice');
    const res = await fetch(`http://127.0.0.1:${port}/api/data`);
    assert.equal(res.status, 200);
    assert.match(spy.said(), /^-n 10 .*devteam\.mjs hello --json/m);
    assert.doesNotMatch(spy.said(), /dashboard-data/, 'the first build, with no page yet, ran at normal priority');
  } finally { await dash.stop(); fs.rmSync(base, { recursive: true, force: true }); }
});
