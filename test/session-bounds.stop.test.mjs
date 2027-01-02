// Stopping (kit-2207, boundsStop and boundsWatch.over in lib/hub/bounds.mjs): the job that puts a session over its bound is
// ended, and nothing else is.
//   S1 and on   a runaway by processes and by memory, one of orphans, one under `timeout`, and what is beside it
//   K1 and on   who is only reported, who has twice the bound, a check, and what is told when nothing could be stopped
//   G1 and on   what is asked right before a signal
//   N1 and on   what counts as one stop, and how it is told
//   F1 and on   freezing: what a job starts meanwhile, a hub killed half way, a list that can't be written or read, a deep job
//   A1, A2, O1  asking first; bounds off
//   Z1          these tests' own guard, for when nothing is stopped
// Real processes and this machine's /proc; a case that says made(…) has a /proc of its own, and a few only ask what over or text
// gives for a table. In this process DEVTEAM_TEST lets
// the watch signal only what stands under it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { kit } from './lib/kit.mjs';
import * as boundsFile from '../docs/devteam/scripts/lib/hub/bounds.mjs';
import { FEW, GROWER, HOLDS, MB, SPAWNER, bed, having, lives, proc, until, wait } from './fixtures/session-bounds/case-processes.mjs';

const { sessionBounds: B, sessionJobs: J, boundsWatch: W } = boundsFile;
const STOP = () => { assert.ok(boundsFile.boundsStop, 'lib/hub/bounds.mjs has no boundsStop'); return boundsFile.boundsStop; };
const skip = fs.existsSync('/proc/self/stat') ? false : 'needs /proc';
const MIN = 60000;
const mine = { DEVTEAM_TEST: '1', DEVTEAM_TEST_BOUNDS_ROOT: String(process.pid) };
before(() => Object.assign(process.env, mine));
after(() => { for (const k of Object.keys(mine)) delete process.env[k]; });
const bedOf = async (t) => { STOP(); const b = await bed(); t.after(b.end); return b; };
const looked = async (w, n = 3) => { const at = w.looks; await until(() => w.looks >= at + n, `${n} looks more`); };
const allLive = (pids, what) => assert.deepEqual(pids.filter((p) => !lives(p)), [], what);

test('S1 a job that keeps forking past a bound of 30 is gone within 3 looks with nothing of it left; the agent, its pane and a second session live', { skip }, async (t) => {
  const b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a'), z = await b.session(b.project('beta'), 'kit-2-b');
  await z.start('other', FEW(5)); await wait(200);
  const beside = [a.pane, a.agent, z.pane, z.agent, ...b.jobs('other')]; assert.equal(beside.length, 9);
  const w = b.watch({ bounds: { processes: 30 }, every: 2000 });
  await looked(w, 1);
  await a.start('runaway', SPAWNER);
  await until(() => b.jobs('runaway').length > 30, 'it is over the bound');
  const at = w.looks;
  await until(() => !b.jobs('runaway').length, 'it is gone');
  assert.ok(w.looks - at <= 3, `${w.looks - at} looks`);
  await looked(w, 1); assert.deepEqual(b.jobs('runaway'), [], 'nothing of it is left');
  allLive(beside, 'what is beside it lives');
  // a line is on disk a moment after the stop, and a stop that took longer than a look is followed by the next at once
  await until(() => w.lines().length, 'its line'); const [l] = w.lines();
  assert.deepEqual([w.lines().length, l.session, l.name, l.over, l.bound, l.dry], [1, a.id(), 'kit-1-a', 'processes', 30, undefined]);
  assert.ok(l.used > 30 && l.processes >= l.used - 1, JSON.stringify(l));
  assert.equal(fs.existsSync(path.join(w.machine, 'bounds-frozen.json')), false);
  assert.deepEqual(w.said, []);
});

test('S2 a job growing past a small memory bound is stopped, and a smaller one of the same session is not', { skip }, async (t) => {
  const b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a');
  await a.start('small', HOLDS(80)); await a.start('many', FEW(9)); await wait(300);
  const beside = [a.pane, a.agent, ...b.jobs('small'), ...b.jobs('many')], w = b.watch({ bounds: { memory: 400 * MB } });
  await looked(w); await a.start('grower', GROWER);
  await until(() => w.lines().length, 'a stop'); await looked(w);
  assert.deepEqual(b.jobs('grower'), []); allLive(beside, 'the smaller jobs live');
  const [l] = w.lines();
  assert.deepEqual([l.over, l.processes, l.bound], ['memory', 1, 400 * MB]); assert.ok(l.bytes > 200 * MB && l.used > 400 * MB, JSON.stringify(l));
});

test('S3 an orphan whose parent has ended is stopped with its session\'s jobs', { skip }, async (t) => {
  const b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a'), go = path.join(b.dir, 'go'), end = path.join(b.dir, 'end');
  // a shell starts one that grows once it is told to, and ends
  const grower = `const fs = require('fs'), b = []; setInterval(() => { if (fs.existsSync(${JSON.stringify(go)}) && b.length < 40) b.push(Buffer.alloc(15 * 2 ** 20, 1)); }, 50)`;
  await a.start('orphan', ['/bin/sh', '-c', `"$0" -e "$1" & while [ ! -e "$2" ]; do sleep 0.05; done`, process.execPath, grower, end]);
  await a.start('small', HOLDS(60));
  const w = b.watch({ bounds: { memory: 400 * MB } });
  await until(() => b.jobs('orphan').some((p) => fs.readlinkSync(`/proc/${p}/exe`) === fs.realpathSync(process.execPath)), 'the child'); await looked(w);
  fs.writeFileSync(end, ''); await until(() => b.jobs('orphan').length === 1, 'the shell ended');
  const [orphan] = b.jobs('orphan'); await looked(w); assert.ok(lives(orphan)); assert.deepEqual(w.lines(), []);
  fs.writeFileSync(go, '');
  await until(() => !lives(orphan), 'the orphan is stopped'); await until(() => w.lines().length, 'its line');
  allLive([a.pane, a.agent, ...b.jobs('small')]); assert.equal(b.jobs('small').length, 1);
});

test('S4 a job that is nothing but orphans counts as one, and an honest job that is larger than each of them lives', { skip }, async (t) => {
  const b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a'), end = path.join(b.dir, 'end');
  await a.start('honest', FEW(8));
  // 20 shells, each with a child, and a node that starts 20 more, each in a kernel session of its own: then all but the children end
  await a.start('orphans', ['/bin/sh', '-c', '"$1" -e "$2" "$0" & for i in $(seq 20); do sh -c \'sleep 300 & while [ ! -e "$0" ]; do sleep 0.2; done\' "$0" & done; while [ ! -e "$0" ]; do sleep 0.1; done', end, process.execPath, "const fs = require('fs'), { spawn } = require('child_process'); for (let i = 0; i < 20; i++) spawn('sleep', ['300'], { detached: true, stdio: 'ignore' }).unref(); setInterval(() => { if (fs.existsSync(process.argv[1])) process.exit(); }, 50)"]);
  await until(() => b.jobs('orphans').length >= 62, 'they run');
  const w = b.watch({ bounds: { processes: 1000 } }); await looked(w);
  fs.writeFileSync(end, ''); await until(() => b.jobs('orphans').length === 40, 'orphans alone'); await looked(w);
  w.bounds({ processes: 30 });
  await until(() => !b.jobs('orphans').length, 'all of them are stopped'); await looked(w);
  assert.equal(b.jobs('honest').length, 8); allLive([a.agent, a.pane]);
});

test('S5 a tmux in a job is left with what runs in it, and the rest of the job is stopped', { skip: skip || (spawnSync('tmux', ['-V']).status !== 0 && 'no tmux') }, async (t) => {
  const b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a'), sock = path.join(b.dir, 's');
  await a.start('job', ['/bin/sh', '-c', 'tmux -S "$0" -f /dev/null new-session -d "DT_JOB=pane exec sleep 301"; for i in $(seq 40); do sleep 300 & done; wait', sock], { env: { TMUX_TMPDIR: process.env.TMUX_TMPDIR } });
  await until(() => b.jobs('pane').length && b.jobs('job').length > 40, 'all of it');
  const [pane] = b.jobs('pane'), server = proc(pane).ppid, w = b.watch({ bounds: { processes: 30 } });
  await until(() => w.lines().length, 'a stop'); await looked(w);
  allLive([pane, server, a.agent, a.pane]); assert.deepEqual(b.jobs('job').filter((p) => p !== server), []);
});

test('S6 of two jobs that run in the agent\'s own kernel session the runaway is stopped and the honest one lives', { skip }, async (t) => {
  const b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a');
  await a.start('honest', FEW(8), { attached: true }); await a.start('runaway', FEW(40), { attached: true }); await until(() => b.jobs('honest').length === 8 && b.jobs('runaway').length === 40, 'both run');
  const w = b.watch({ bounds: { processes: 30 } }); await until(() => w.lines().length, 'a stop'); await looked(w);
  assert.deepEqual(b.jobs('runaway'), []); assert.equal(b.jobs('honest').length, 8); allLive([a.agent, a.pane]);
});

test('S7 nothing is left of a job with a process group that the end of a parent leaves without one', { skip }, async (t) => {
  const b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a');
  // the kernel wakes such a group when it is frozen, with a SIGHUP, which this one ignores: then it starts more, which nobody has seen
  const inner = 'trap "" HUP; i=0; while [ $i -lt 250 ]; do sleep 300 & i=$((i+1)); sleep 0.003; done; wait';
  for (let i = 0; i < 4; i++) {
    await a.start(`j${i}`, ['/bin/sh', '-c', 'timeout 100 sh -c "$0" & for i in $(seq 60); do sleep 300 & done; wait', inner]);
    const w = b.watch({ machine: path.join(b.dir, `m${i}`), bounds: { processes: 100 } });
    await until(() => w.lines().length, 'a stop'); await looked(w); assert.deepEqual(b.jobs(`j${i}`), [], `run ${i}`); w.stop();
  }
  allLive([a.agent, a.pane]);
});

test('S8 two jobs of an agent that was given a look late are still two', async (t) => {
  const m = made(t, { 10: AG, 20: { ppid: 10 }, 30: { ppid: 20, sid: 20 }, 40: { ppid: 30, sid: 20 }, 50: { ppid: 30 } }, { env: real }); m.look(); m.put(30, { agent: true }); const l = m.look();
  assert.deepEqual(m.all(l).get(m.id).map((g) => g.pids.map((p) => p.pid)), [[40], [50]]);
  // one that is first seen, and given, at the same look, and so was in no job itself
  const k = made(t, { 10: AG, 20: { ppid: 10 }, 40: { ppid: 20, sid: 20 }, 50: { ppid: 20, sid: 20 } }, { env: real }); k.look(); k.put(30, { ppid: 20, sid: 20, agent: true, words: ['claude'] }); const f = k.look();
  assert.deepEqual(k.all(f).get(k.id).map((g) => g.pids.map((p) => p.pid)), [[40], [50]]);
});

test('K1 an agent that is itself over is told of and not signalled, and its small jobs are not either', { skip }, async (t) => {
  const b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a');
  // over by itself before the first look: on its way there it would be its job that puts it over
  await a.start('small', HOLDS(30)); a.eat(300); await until(() => Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${a.agent}/status`, 'utf8'))[1]) > 300 * 1024, 'it has them');
  const w = b.watch({ bounds: { memory: 200 * MB } });
  await until(() => w.told.length, 'it is told'); await looked(w);
  allLive([a.pane, a.agent, ...b.jobs('small')]); assert.equal(b.jobs('small').length, 1);
  assert.deepEqual(w.lines(), []); assert.equal(w.told.length, 1);
  assert.match(w.told[0][2], /^worker kit-1-a is over its bound and nothing was stopped: \d.* of memory, bound 200 MB\. It is the agent itself/);
  // a runaway beside it is stopped all the same
  await a.start('grower', GROWER); await until(() => w.lines().length, 'the runaway is stopped'); await looked(w);
  assert.deepEqual(b.jobs('grower'), []); allLive([a.agent, ...b.jobs('small')]); assert.equal(b.jobs('small').length, 1);
});

test('K2 an owner\'s session that is over is told of and not signalled', { skip }, async (t) => {
  const b = await bedOf(t), root = b.project('alpha'), a = await b.session(root, 't-1', { DEVTEAM_ROLE: 'session', DEVTEAM_THREAD: 't-1', DEVTEAM_HOME: root });
  await a.start('job', FEW(40)); const w = b.watch({ bounds: { processes: 30 } });
  await until(() => w.told.length, 'it is told'); await looked(w);
  assert.equal(b.jobs('job').length, 40); assert.deepEqual(w.lines(), []);
  assert.match(w.told[0][2], /^owner t-1 is over its bound and nothing was stopped: \d+ processes, bound 30\. A session of this kind is only reported/);
  // and though it were given a job: what is an owner's or a service's is never one to stop
  const led = new Map([['9 1', '9 1']]), over = (kind) => W.over({ kind, processes: 40, memory: 0, unproven: { processes: 0, memory: 0 }, agents: [], jobs: [{ pid: 9, processes: 40, memory: 0, pids: [{ pid: 9, start: 1 }] }] }, { processes: 30, memory: MB, off: false }, led).map((o) => [o.groups.length, o.why]);
  assert.deepEqual([over('owner'), over('service'), over('worker')], [[[0, 'kind']], [[0, 'kind']], [[1, undefined]]]);
});

test('K3 a supervisor\'s job is stopped only past twice the bound', { skip }, async (t) => {
  const b = await bedOf(t), root = b.project('alpha'), a = await b.session(root, 'supervisor', { DEVTEAM_ROLE: 'supervisor' });
  await a.start('one', FEW(25)); await a.start('two', FEW(30)); const w = b.watch({ bounds: { processes: 30 } });
  await until(() => b.jobs('one').length + b.jobs('two').length === 55, 'both run'); await looked(w, 4);
  assert.equal(b.jobs('one').length + b.jobs('two').length, 55); assert.deepEqual([w.lines(), w.told], [[], []]);
  await a.start('three', FEW(50));
  await until(() => w.lines().length, 'past twice'); await looked(w);
  assert.deepEqual(b.jobs('three'), []); allLive([a.agent, a.pane]);
  assert.deepEqual([w.lines()[0].kind, w.lines()[0].bound], ['supervisor', 30]);
  assert.match(w.told[0][1], /^stopped a job of supervisor supervisor: \d+ processes, bound 30 \(\d+ ended\)\. Its files are untouched\. Stop 1 in 6 hours\.$/);
});

test('K3b a supervisor whose agent alone is past once the bound loses only what brings it under twice', () => {
  const G = 1024 * MB, job = (pid, n) => ({ pid, processes: 1, memory: n * G, pids: [{ pid, start: 1 }] }), jobs = [job(1, 11), job(2, 1), job(3, 0.5)], led = new Map(jobs.map((j) => [`${j.pid} 1`, `${j.pid} 1`])); STOP();
  const of = (memory) => W.over({ kind: 'supervisor', processes: 4, memory: memory * G, unproven: { processes: 0, memory: 0 }, agents: [9], jobs }, { processes: 600, memory: 16 * G }, led).map((o) => o.groups.map((g) => g.memory / G));
  assert.deepEqual([of(20 + 12.5), of(10 + 12.5)], [[[11]], []]);
});

test('K3c of a session over both bounds no job is stopped for the one that the other bound\'s stop already brings it under', () => {
  const G = 1024 * MB, job = (pid, n, mem) => ({ pid, processes: n, memory: mem * G, pids: [{ pid, start: 1 }] }), jobs = [job(1, 700, 10), job(2, 5, 11)], led = new Map(jobs.map((j) => [`${j.pid} 1`, `${j.pid} 1`])); STOP();
  const of = (bound) => W.over({ kind: 'worker', processes: 706, memory: 21.5 * G, unproven: { processes: 0, memory: 0 }, agents: [9], jobs }, { processes: 600, memory: bound * G }, led).map((o) => [o.over, o.groups.map((g) => g.processes)]);
  assert.deepEqual([of(16), of(8)], [[['processes', [700]], ['memory', [700]]], [['processes', [700]], ['memory', [700, 5]]]]);
});

test('K4 a recurring check over its bound is stopped whole, and its runner lives', { skip }, async (t) => {
  const b = await bedOf(t), root = b.project('alpha'), scripts = path.join(root, 'docs', 'devteam', 'scripts'); fs.mkdirSync(scripts, { recursive: true });
  // the runner as the kit has it: node with its own program and `recurring`. The check is two jobs, each in a kernel session of its own
  fs.writeFileSync(path.join(scripts, 'devteam.mjs'), `import { spawn } from 'node:child_process'; for (const n of [1, 2]) spawn('/bin/sh', ['-c', 'for i in $(seq 22); do sleep 300 & done; wait'], { detached: true, stdio: 'ignore', env: { ...process.env, DT_JOB: 'check', DEVTEAM_RECURRING: process.pid + ':2026-12-31T10:00:00.000Z:tidy' } }); setInterval(() => {}, 1e6);`);
  const runner = spawn(process.execPath, [path.join(scripts, 'devteam.mjs'), 'recurring'], { cwd: root, stdio: 'ignore', env: { PATH: process.env.PATH, DT_BED: b.id } });
  await until(() => b.jobs('check').length === 46, 'the check runs');
  const w = b.watch({ bounds: { processes: 40 } });
  await until(() => w.lines().length, 'a stop'); await looked(w);
  assert.deepEqual(b.jobs('check'), [], 'all of it, though less would have brought it under'); assert.ok(lives(runner.pid));
  assert.deepEqual([w.lines()[0].kind, w.lines()[0].name, w.lines()[0].processes], ['check', 'tidy', 46]);
});

test('K5 a session over its bound by what is not known to be a job is told of, once, and nothing of it is signalled', { skip }, async (t) => {
  const b = await bedOf(t), root = b.project('alpha'), a = await b.session(root, 'kit-1-a', undefined, false);
  await a.start('job', FEW(40)); const w = b.watch({ bounds: { processes: 30 } });
  await until(() => w.told.length, 'it is told'); await looked(w, 5);
  assert.equal(b.jobs('job').length, 40); assert.deepEqual(w.lines(), []); assert.equal(w.told.length, 1);
  assert.match(w.told[0][2], /not known to be a job/);
});

test('K7 a session that is over by what is not known to be a job at one look alone, as its processes are just ending, is not told of', { skip }, async (t) => {
  const b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a'), of = W.reader('/proc'); await a.start('job', FEW(40)); await until(() => b.jobs('job').length === 40, 'it runs');
  // one that is ending has no command line any more
  const pids = new Set(b.jobs('job')); let n = 0, w = null;
  const read = Object.assign(async (s) => { const all = await of(s); if (++n === 4) { w.bounds({ processes: 30 }); return all.map((p) => (pids.has(p.pid) ? { ...p, words: null } : p)); } return all; }, { used: of.used, end: of.end });
  w = b.watch({ bounds: { processes: 1000 }, read }); await until(() => w.lines().length, 'a stop'); await looked(w);
  assert.deepEqual([w.told.length, b.jobs('job')], [1, []], JSON.stringify(w.told)); assert.match(w.told[0].at(-1), /^stopped a job/);
  // and two such looks with an other between them are not two in a row
  await a.start('more', FEW(40)); await until(() => b.jobs('more').length === 40, 'it runs'); for (const p of b.jobs('more')) pids.add(p); w.stop(); let i = 0, v = null; const on = W.reader('/proc');
  const again = Object.assign(async (s) => { const all = await on(s), odd = ++i === 4 || i === 6; v.bounds({ processes: odd ? 30 : 1000 }); return odd ? all.map((p) => (pids.has(p.pid) ? { ...p, words: null } : p)) : all; }, { used: on.used, end: on.end }), told = [];
  v = b.watch({ bounds: { processes: 1000 }, read: again, told, machine: path.join(b.dir, 'other') }); await until(() => i > 8, 'nine looks'); assert.deepEqual(told, []);
});

test('K6 a session whose jobs could not be stopped is named in the hub\'s log, once', { skip }, async (t) => {
  const b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a'), kill = process.kill, told = []; await a.start('job', FEW(40)); await until(() => b.jobs('job').length === 40, 'it runs');
  t.after(() => { process.kill = kill; }); process.kill = () => { throw Object.assign(new Error('no'), { code: 'EPERM' }); };
  const w = b.watch({ bounds: { processes: 30 }, tell: { add: () => told.push('add'), once: (root, key, text) => { if (key.startsWith(a.id()) && !told.some((x) => x[1] === key)) told.push([root, key, text]); }, look: async () => {} } });
  await looked(w); w.stop(); process.kill = kill; assert.equal(told.length, 1, JSON.stringify(told)); assert.equal(told[0][0], undefined); assert.match(told[0][2], /^worker kit-1-a is over its bound and nothing was stopped: \d+ processes, bound 30\. What it runs could not be stopped at this look\.$/);
  assert.deepEqual([w.lines(), b.jobs('job').length], [[], 40]);
});

// ----- one stop over a made-up /proc: { pid: { ppid, start, state, exec, sid } }; exec is another number once it runs another program -----
const made = (t, rows, { env = mine, ...more } = {}) => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? '/tmp', 'dt-made-')), sent = [], said = []; t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const live = new Map();
  const put = (pid, r) => { const x = { ppid: 1, start: pid, state: 'S', exec: 1, sid: pid, words: ['node', 'job.js'], ...live.get(pid), ...r }; live.set(pid, x); const f = Array(50).fill('0'); Object.assign(f, { 0: x.state, 1: x.ppid, 3: x.sid, 19: x.start, 25: x.exec }); fs.mkdirSync(path.join(dir, String(pid)), { recursive: true }); fs.writeFileSync(path.join(dir, String(pid), 'stat'), `${pid} (${x.comm ?? 'node'}) ${f.join(' ')}`); };
  const gone = (pid) => { live.delete(pid); fs.rmSync(path.join(dir, String(pid)), { recursive: true, force: true }); };
  for (const [pid, r] of Object.entries(rows)) put(Number(pid), r);
  const root = '/r', stats = (pid) => { try { return W.stat(pid, fs.readFileSync(path.join(dir, String(pid), 'stat'), 'utf8')); } catch { return null; } };
  let last = { owners: new Map(), parts: new Map() };
  const look = () => {
    const procs = [...live].map(([pid, x]) => ({ pid, ppid: x.ppid, sid: x.sid, start: x.start, words: x.words, env: x.env ?? { ROLE: 'worker', TICKET: 'kit-1-a', HOME: root }, cwd: root, memory: MB, mark: stats(pid).mark }));
    const owners = B.owner(procs, { roots: [{ root, name: 'r' }], before: last.owners, agents: procs.filter((p) => live.get(p.pid).agent).map(({ pid, start }) => ({ pid, start })) }), got = J.list(procs, owners, { before: last.parts }), led = STOP().led(procs, got, last.led);
    last = { owners, parts: got.parts, led };
    return { procs, table: new Map(procs.map((p) => [p.pid, p])), led, ...got };
  };
  const file = path.join(dir, 'frozen.json'), kill = more.kill ?? ((pid, sig) => { sent.push([pid, sig]); if (sig === 'SIGKILL') gone(pid); else put(pid, { state: sig !== 'SIGSTOP' ? 'S' : more.slow?.has(pid) ? 'D' : 'T' }); });
  const s = STOP().start((m) => said.push(m), { proc: dir, file: more.file ?? file, kill: (...a) => kill(...a), env, askMs: 50 });
  const id = B.id('worker', root, 'kit-1-a'), all = (l) => new Map([[id, STOP().groups(l.sessions.get(id), l.led)]]);
  return { dir, file, put, gone, look, sent, said, s, id, all, live, run: (l, o = {}) => s.run(l, o.groups ?? all(l), { again: async () => look(), ...o }), of: (sig) => sent.filter((x) => x[1] === sig).map((x) => x[0]) };
};
const real = { DEVTEAM: '' };
const AG = { ppid: 1, agent: true, words: ['claude'], sid: 5 };

test('G1 a process id that is another process\'s between the look and the signal is not signalled', async (t) => {
  const m = made(t, { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 }, 22: { ppid: 20, sid: 20 } }, { env: real }), l = m.look();
  m.put(21, { start: 9000, ppid: 1 });
  await m.run(l);
  assert.deepEqual(m.of('SIGKILL').sort(), [20, 22]); assert.deepEqual([...new Set(m.sent.map((x) => x[0]))].sort(), [20, 22]);
  // and one whose id became another's between the freezing and the end
  const n = made(t, { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 } }, { env: real }), k = n.look();
  await n.run(k, { again: async () => { const x = n.look(); n.put(21, { start: 9000, state: 'S' }); return x; } });
  assert.deepEqual(n.of('SIGKILL'), [20]);
  // also where the look has no mark of it to go by
  const o = made(t, { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 } }, { env: real }), f = o.look(); o.put(21, { start: 9000, ppid: 1 });
  for (const p of f.procs) delete p.mark; await o.run(f); assert.deepEqual(o.of('SIGSTOP'), [20]);
});

test('G2 what a given agent stands under by now is not signalled, though the look had it for a job', async (t) => {
  const m = made(t, { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 }, 22: { ppid: 21, sid: 20 }, 23: { ppid: 20, sid: 20 }, 30: { ...AG, sid: 30, env: { ROLE: 'worker', TICKET: 'kit-2-b', HOME: '/r' } } }, { env: real }), l = m.look();
  assert.deepEqual(m.all(l).get(m.id)[0].pids.map((p) => p.pid).sort(), [20, 21, 22, 23]);
  // the way up from agent 30, which the look had wrong, goes through 21 and 20
  m.put(30, { ppid: 21, start: 30 });
  await m.run(l, { again: async () => l });
  assert.deepEqual([...new Set(m.sent.map((x) => x[0]))].sort(), [22, 23]);
});

test('G3 one that runs another program than was read is left out with all under it, until it is read again', async (t) => {
  const m = made(t, { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 }, 22: { ppid: 21, sid: 20 }, 23: { ppid: 20, sid: 20 } }, { env: real }), l = m.look();
  m.put(21, { exec: 2, words: ['tmux', 'new'] });
  await m.run(l);
  assert.deepEqual([m.of('SIGSTOP'), m.of('SIGKILL').sort()], [[20, 23], [20, 23]], 'a tmux by now, and what is under it, live, and were never frozen');
  const n = made(t, { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 }, 22: { ppid: 21, sid: 20 } }, { env: real }), k = n.look();
  n.put(21, { exec: 2, words: ['sleep', '9'] });
  await n.run(k);
  assert.deepEqual(n.of('SIGSTOP'), [20, 21, 22]); assert.deepEqual(n.of('SIGKILL').sort(), [20, 21, 22], 'another program that is no tmux is stopped at the next pass');
  // also one that has only another name
  const q = made(t, { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 } }, { env: real }), h = q.look(); q.put(21, { comm: 'tmux: server', words: ['tmux'] }); await q.run(h); assert.deepEqual([...new Set(q.sent.map((x) => x[0]))], [20]);
  // also with one between them that is in no job, as its command line could not be read
  const o = made(t, { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 }, 22: { ppid: 21, sid: 20 }, 23: { ppid: 22, sid: 20 } }, { env: real }); o.look(); o.put(22, { words: null }); const f = o.look();
  assert.ok(o.all(f).get(o.id).some((g) => g.pids.some((p) => p.pid === 23)) && !o.all(f).get(o.id).some((g) => g.pids.some((p) => p.pid === 22)));
  o.put(21, { exec: 2, words: ['tmux', 'new'] }); await o.run(f); assert.deepEqual([...new Set(o.sent.map((x) => x[0]))], [20]);
});

test('G7 one that is a tmux by now is left also when each look during the stop reads it and then fails', async (t) => {
  const m = made(t, { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 }, 22: { ppid: 21, sid: 20 } }, { env: real }), l = m.look(); m.put(21, { exec: 2, words: ['tmux', 'new'], comm: 'tmux: server' });
  await m.run(l, { again: async () => { m.look(); throw new Error('a process id twice'); } }); assert.deepEqual([m.of('SIGSTOP'), m.of('SIGKILL')], [[20], [20]]);
});

test('G8 the same with the real watch, its reader and a process named tmux, and one process id twice in the looks during the stop', { skip }, async (t) => {
  const b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a'), go = path.join(b.dir, 'go'), tm = path.join(b.dir, 'tmux');
  // a script named tmux that waits by itself: a copy of sleep ends at once under another name where the coreutils are one program
  fs.writeFileSync(tm, '#!/bin/bash\nread -t 302 <> "$0.fifo"\n', { mode: 0o755 });
  await a.start('job', ['/bin/sh', '-c', 'mkfifo "$1.fifo"; sh -c \'while [ ! -e "$0" ]; do sleep 0.02; done; DT_JOB=tm exec "$1"\' "$0" "$1" & for i in $(seq 40); do sleep 300 & done; wait', go, tm]); await until(() => b.jobs('job').length > 41, 'it runs');
  const of = W.reader('/proc'); let n = 0, w = null, pid = 0;
  const read = Object.assign(async (s) => { const all = await of(s); if (++n === 3) { w.bounds({ processes: 30 }); fs.writeFileSync(go, ''); pid = await until(() => b.jobs('tm')[0], 'a tmux by now'); } return n > 3 && n < 12 ? [...all, all[0]] : all; }, { used: of.used, end: of.end });
  w = b.watch({ bounds: { processes: 1000 }, read }); await until(() => w.lines().length, 'a stop'); await looked(w); allLive([pid, a.agent, a.pane]); assert.notEqual(proc(pid).state, 'T'); assert.deepEqual(b.jobs('job'), []);
});

test('G9 what is under a process of the job that no signal goes to, as an agent stands under it, is left once that one is a tmux', async (t) => {
  const rows = { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 }, 22: { ppid: 21, sid: 20 }, 30: { ppid: 20, sid: 30, agent: true, words: ['claude'] } }, m = made(t, rows, { env: real }), l = m.look();
  assert.deepEqual(m.all(l).get(m.id).flatMap((g) => g.pids.map((p) => p.pid)).sort(), [21, 22]);
  m.put(20, { exec: 2, words: ['tmux'], comm: 'tmux: server' }); await m.run(l); assert.deepEqual(m.sent, []);
  // and is stopped as it is while that one runs what it ran
  const k = made(t, rows, { env: real }); await k.run(k.look()); assert.deepEqual(k.of('SIGKILL'), [22, 21]);
  // the agent itself, which is no job, shields nothing by another name
  const q = made(t, { ...rows, 23: { ppid: 10 } }, { env: real }), o = q.look(); q.put(10, { exec: 9, comm: 'claude: x' }); await q.run(o, { again: async () => { throw new Error('no'); } }); assert.deepEqual(q.of('SIGKILL').sort(), [21, 22, 23]);
});

test('G4 under DEVTEAM_TEST nothing outside what stands under the named process is signalled, and nothing at all with none named', { skip }, async (t) => {
  const b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a'), z = await b.session(b.project('beta'), 'kit-2-b');
  t.after(() => Object.assign(process.env, mine));
  await a.start('in', FEW(40)); await z.start('out', FEW(40)); await wait(300);
  process.env.DEVTEAM_TEST_BOUNDS_ROOT = String(a.pane);
  const w = b.watch({ bounds: { processes: 30 } });
  await until(() => !b.jobs('in').length, 'the one under it is stopped'); await looked(w, 4);
  assert.equal(b.jobs('out').length, 40); allLive([a.pane, a.agent, z.pane, z.agent]);
  await until(() => w.lines().length, 'its line'); assert.deepEqual(w.lines().map((l) => l.name), ['kit-1-a'], 'a stop that ended nothing is none');
  w.stop(); delete process.env.DEVTEAM_TEST_BOUNDS_ROOT;
  await a.start('none', FEW(40)); const v = b.watch({ machine: path.join(b.dir, 'm2'), bounds: { processes: 30 } }); await looked(v, 5);
  assert.deepEqual([b.jobs('none').length, b.jobs('out').length, v.lines()], [40, 40, []]);
});

test('G5 this process, process 1, what has ended and what may not be signalled are left, and the last is said once', async (t) => {
  const no = Object.assign(new Error('no'), { code: 'EPERM' }), asked = [], m = made(t, { 10: AG, 20: { ppid: 10 }, [process.pid]: { ppid: 20, sid: 20, start: 40 } }, { env: real, kill: (pid) => { asked.push(pid); throw no; } }), l = m.look();
  const r = await m.run(l);
  assert.deepEqual([...new Set(asked)], [20]); assert.equal(r.size, 0); assert.ok(m.said.length); assert.match(m.said[0], /could not be signalled: EPERM$/);
  // one that has ended since the look, and that its parent hasn't waited for, was not ended by the stop
  const k = made(t, { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 } }, { env: real }), f = k.look(); k.put(21, { state: 'Z' }); const e = await k.run(f); assert.deepEqual([k.of('SIGKILL'), e.get(k.id).processes], [[20], 1]);
  // nor is the process that a test names, where it is in the job itself: only what stands under it is
  const n = made(t, { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 } }, { env: { DEVTEAM_TEST_BOUNDS_ROOT: '20' } }); await n.run(n.look()); assert.deepEqual([...new Set(n.sent.map((x) => x[0]))], [21]);
  // and where its number is taken again by one under a process that stood under it
  const u = made(t, { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 } }, { env: { DEVTEAM_TEST_BOUNDS_ROOT: '20' } }); u.s.track(u.look().procs); u.gone(20); u.put(21, { ppid: 10 }); u.put(20, { ppid: 21, start: 90, sid: 20 });
  const v = u.look(); u.s.track(v.procs); await u.run(v); assert.deepEqual([...new Set(u.sent.map((x) => x[0]))], [21]);
});

test('G6 over another /proc than the machine\'s no process of the machine is signalled', async (t) => {
  const c = spawn('sleep', ['60'], { stdio: 'ignore' }); t.after(() => c.kill('SIGKILL'));
  const m = made(t, { 10: AG, [c.pid]: { ppid: 10, start: 40 } }, { env: real }), s = STOP().start((x) => m.said.push(x), { proc: m.dir, file: m.file, env: real }), l = m.look();
  const r = await s.run(l, m.all(l), { again: async () => m.look() }); await wait(100);
  assert.deepEqual([r.size, c.exitCode, c.signalCode, m.said], [0, null, null, []]);
});

test('N1 a runaway that respawns through five looks is one stop, and one again after 10 minutes', { skip }, async (t) => {
  const clock = { t: Date.parse('2026-12-31T10:20:00Z') }, b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a'), w = b.watch({ clock, bounds: { processes: 30 } });
  const again = async (n) => { await a.start(`r${n}`, FEW(40)); await until(() => !b.jobs(`r${n}`).length, `runaway ${n} is stopped`); await looked(w, 1); };
  for (const n of [1, 2, 3, 4, 5]) { await again(n); clock.t += 2000; }
  // a line is on disk a moment after the stop
  const written = (x, n) => until(() => x.lines().length >= n, `line ${n}`); await written(w, 1);
  const count = () => B.held({ id: a.id(), kind: 'worker' }, { stops: w.lines(), now: clock.t }).count;
  assert.deepEqual([w.lines().length, w.told.length, count()], [1, 1, 1], JSON.stringify([w.told, w.lines()]));
  assert.match(w.told[0][1], /Stop 1 of 3 in 6 hours\.$/);
  clock.t = Date.parse('2026-12-31T10:30:01Z'); await again(6); await written(w, 2);
  assert.deepEqual([w.lines().length, w.told.length, count()], [2, 2, 2]); assert.match(w.told[1][1], /Stop 2 of 3/);
  // a hub that starts again goes on with the same 10 minutes and the same count
  w.stop(); const v = b.watch({ clock, bounds: { processes: 30 } }); await looked(v, 1);
  await a.start('r7', FEW(40)); await until(() => !b.jobs('r7').length, 'stopped by the next hub'); await looked(v, 1); assert.equal(v.lines().length, 2);
  clock.t += 11 * MIN; await a.start('r8', FEW(40)); await until(() => v.lines().length === 3, 'the third'); assert.match(v.told[0][1], /Stop 3 of 3/);
});

test('N2 a session over both of its bounds is told of once, with a line for each', { skip }, async (t) => {
  const b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a'); await a.start('many', FEW(40)); await a.start('large', HOLDS(300)); await until(() => b.jobs('many').length === 40, 'both run'); await wait(500);
  const w = b.watch({ bounds: { processes: 30, memory: 250 * MB } }); await until(() => w.lines().length, 'a stop'); await looked(w);
  assert.deepEqual([w.lines().map((l) => l.over).sort(), w.told.length], [['memory', 'processes'], 1]);
});

test('N3 a stop past the third is told without "of 3"', () => {
  STOP(); const text = (count) => boundsFile.boundsTell.text({ session: 'aaaaaaaa', kind: 'worker', name: 'kit-1' }, { over: 'processes', used: 612, bound: 600 }, 610, { count, of: 3 });
  assert.match(text(3), /Stop 3 of 3 in 6 hours\.$/); assert.match(text(4), /Stop 4 in 6 hours\.$/);
});

test('F1 what a job starts while it is being frozen is frozen too, in up to five passes, and then all of it is ended', async (t) => {
  const m = made(t, { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 } }, { env: real }), l = m.look();
  let n = 0;
  // at the first three looks again there is one more, the second between its fork and its exec
  const listed = [];
  const r = await m.run(l, { again: async () => { n++; listed.push(JSON.parse(fs.readFileSync(m.file, 'utf8')).frozen.map((p) => p.pid)); if (n <= 3) m.put(21 + n, { ppid: 20 + n, sid: 20, ...(n === 2 ? { words: [], env: {} } : {}) }); if (n === 3) m.put(23, { words: ['sleep'], env: undefined }); return m.look(); } });
  assert.deepEqual(m.of('SIGSTOP'), [20, 21, 22, 23, 24], 'from the top down'); assert.deepEqual(m.of('SIGKILL'), [24, 23, 22, 21, 20], 'from the bottom up');
  const at = m.sent.findIndex((x) => x[1] === 'SIGKILL'); assert.ok(m.sent.slice(0, at).every((x) => x[1] === 'SIGSTOP'), 'nothing is ended before all is frozen');
  assert.deepEqual([...r], [[m.id, { processes: 5, bytes: 5 * MB }]]); assert.equal(fs.existsSync(m.file), false);
  assert.deepEqual(listed, [[20, 21], [20, 21, 22], [20, 21, 22], [20, 21, 22, 23, 24]], 'at each pass all that is frozen is on the list');
  // one that starts more at each pass: five passes, and all that was frozen by then is ended
  const k = made(t, { 10: AG, 20: { ppid: 10 } }, { env: real }), first = k.look(); let i = 0;
  await k.run(first, { again: async () => { i++; k.put(20 + i, { ppid: 19 + i, sid: 20 }); return k.look(); } });
  assert.equal(i, 4); assert.deepEqual(k.of('SIGKILL').sort(), [20, 21, 22, 23, 24]);
});

test('F2 a hub killed between freezing and ending leaves nothing frozen once the next one starts', { skip }, async (t) => {
  const b = await bedOf(t), root = b.project('alpha'), a = await b.session(root, 'kit-1-a'), machine = path.join(b.dir, 'machine'); fs.mkdirSync(machine);
  await a.start('job', FEW(40)); await until(() => b.jobs('job').length === 40, 'it runs');
  fs.writeFileSync(path.join(machine, 'bounds.json'), JSON.stringify({ v: 1, processes: 30 }));
  // a hub whose second look, the first after the freezing, never ends
  const src = `const { boundsWatch: W } = await import(${JSON.stringify(new URL('../docs/devteam/scripts/lib/hub/bounds.mjs', import.meta.url).href)}); const real = W.reader('/proc'); let n = 0;
const read = Object.assign(async (s) => { if (++n > 1) { console.log('frozen'); await new Promise(() => {}); } return real(s); }, { used: real.used, end: real.end });
W.start(console.log, async () => [${JSON.stringify({ root, name: 'alpha' })}], { dir: ${JSON.stringify(machine)}, read }); setInterval(() => {}, 1000);`;
  const hub = spawn(process.execPath, ['--input-type=module', '-e', src], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...mine, HOME: b.dir, DT_BED: b.id } }); let out = '';
  hub.stdout.on('data', (x) => { out += x; }); hub.stderr.on('data', (x) => { out += x; });
  await until(() => out.includes('frozen') || hub.exitCode !== null, 'it froze the job'); assert.equal(hub.exitCode, null, out);
  const states = () => b.jobs('job').map((p) => proc(p)?.state); await until(() => states().every((s) => s === 'T'), 'all of it is frozen'); assert.equal(states().length, 40);
  hub.kill('SIGKILL'); await until(() => hub.signalCode, 'killed'); assert.ok(states().every((s) => s === 'T'));
  // the next one wakes it, also when it stops nothing itself
  const w = b.watch({ machine, bounds: { off: true } }); await looked(w, 1);
  await until(() => !states().includes('T'), 'nothing is frozen', 5000); assert.equal(states().length, 40);
  assert.equal(fs.existsSync(path.join(machine, 'bounds-frozen.json')), false);
});

test('F3 when what is frozen can\'t be written down nothing is frozen, and the job is ended all the same; a stop that breaks off wakes what it froze', async (t) => {
  const rows = { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 } }, m = made(t, rows, { env: real, file: '/nowhere/x' });
  const r = await m.run(m.look()); assert.deepEqual([m.of('SIGSTOP'), m.of('SIGKILL')], [[], [20, 21]]); assert.equal(r.get(m.id).processes, 2); assert.match(m.said[0], /can't be written down.*ENOENT/);
  const k = made(t, rows, { env: real }), l = k.look();
  const off = { procs: null, parts: new Map(), sessions: new Map(), table: new Map() }; await assert.rejects(k.run(l, { again: async () => off }));
  assert.deepEqual([k.of('SIGCONT'), k.of('SIGKILL')], [[20, 21], []]); assert.equal(fs.existsSync(k.file), false);
  // a process that was frozen and is in no job by now is woken, not ended: an agent that is given only now stands under it
  const n = made(t, { ...rows, 30: { ppid: 21, sid: 20 } }, { env: real }), f = n.look();
  await n.run(f, { again: async () => { n.put(30, { agent: true, words: ['claude'] }); return n.look(); } });
  assert.deepEqual([n.of('SIGKILL'), n.of('SIGCONT').sort()], [[], [20, 21, 30]]);
});

test('F4 one that is slow to freeze is waited for, and woken like the rest when the stop breaks off; when the looks fail the job is ended by the last one', async (t) => {
  const rows = { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 } }, slow = new Set([21]), m = made(t, rows, { env: real, slow }); let n = 0;
  // it waits for a disk, and has had its SIGSTOP; at the third look again it is frozen
  await m.run(m.look(), { again: async () => { if (++n === 3) m.put(21, { state: 'T' }); return m.look(); } });
  assert.equal(n, 3); assert.deepEqual(m.of('SIGKILL').sort(), [20, 21]);
  const k = made(t, rows, { env: real, slow }), l = k.look(); 
  await assert.rejects(k.run(l, { again: async () => ({ procs: null, parts: new Map(), sessions: new Map(), table: new Map() }) })); assert.deepEqual(k.of('SIGCONT').sort(), [20, 21]);
  // the next hub's too
  fs.writeFileSync(k.file, JSON.stringify({ v: 1, frozen: [{ pid: 21, start: 21 }] })); k.put(21, { state: 'D' }); k.s.wake(); assert.equal(k.of('SIGCONT').length, 3); assert.equal(fs.existsSync(k.file), false);
  let tries = 0; const o = made(t, rows, { env: real }); await o.run(o.look(), { again: async () => { tries++; throw Object.assign(new Error('no'), { code: 'EMFILE' }); } });
  assert.deepEqual(o.of('SIGKILL').sort(), [20, 21]); assert.match(o.said[0], /look during a stop failed: EMFILE/); assert.equal(tries, 4, 'a look that failed settles nothing');
});

test('F5 a list that can\'t be read is said once and kept until it can', async (t) => {
  const m = made(t, { 10: AG, 20: { ppid: 10, state: 'T' } }, { env: real }); fs.symlinkSync(m.file, m.file); const there = () => { try { return !!fs.lstatSync(m.file); } catch { return false; } };
  m.s.wake(); m.s.wake(); assert.equal(m.said.length, 1); assert.match(m.said[0], /can't be read.*ELOOP/); assert.ok(there());
  // a stop meanwhile freezes nothing, or its own list would take the place of that one
  const l = m.look(); m.put(30, { ppid: 10, sid: 30 }); await m.run(m.look(), { groups: new Map([[m.id, m.all(l).get(m.id)]]) }); assert.deepEqual([m.of('SIGSTOP'), m.of('SIGKILL'), there()], [[], [20], true]);
  fs.unlinkSync(m.file); m.put(20, { ppid: 10, state: 'T', start: 20 }); fs.writeFileSync(m.file, JSON.stringify({ v: 1, frozen: [{ pid: 20, start: 20 }] })); m.s.wake(); assert.deepEqual(m.of('SIGCONT'), [20]); assert.equal(fs.existsSync(m.file), false);
  // a process id on it that is another process's by now is not woken, and in a test nothing outside the named root
  const one = JSON.stringify({ v: 1, frozen: [{ pid: 20, start: 20 }] }); m.put(20, { start: 77 }); fs.writeFileSync(m.file, one); m.s.wake(); assert.deepEqual(m.of('SIGCONT'), [20]);
  const k = made(t, { 20: { state: 'T' } }); fs.writeFileSync(k.file, one); k.s.wake(); assert.deepEqual(k.sent, []);
});

test('F6 a job of 400 processes, each the parent of the next, costs a few reads of each and not a way up for each', async (t) => {
  const rows = { 10: AG }; for (let i = 0; i < 400; i++) rows[2000 + i] = { ppid: i ? 1999 + i : 10, sid: 2000 };
  const m = made(t, rows, { env: real }), l = m.look(), was = fs.readFileSync; let reads = 0, r;
  fs.readFileSync = (...a) => { reads++; return was(...a); };
  try { r = await m.run(l, { again: async () => { const n = reads, x = m.look(); reads = n; return x; } }); } finally { fs.readFileSync = was; }
  assert.equal(r.get(m.id).processes, 400); assert.ok(reads < 400 * 8, `${reads} reads`);
});

test('F7 one of which it can\'t be told whether it is still there is not taken for gone: the list is kept until it can', async (t) => {
  const m = made(t, { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 } }, { env: real }), l = m.look(), stat = (pid) => path.join(m.dir, String(pid), 'stat');
  const blind = (pid) => { fs.unlinkSync(stat(pid)); fs.symlinkSync(stat(pid), stat(pid)); };
  let n = 0; const r = await m.run(l, { again: async () => { if (!n++) blind(21); return l; } });
  assert.deepEqual([r.size, m.of('SIGSTOP'), m.of('SIGKILL'), m.of('SIGCONT')], [0, [20, 21], [], [20]]);
  assert.deepEqual(JSON.parse(fs.readFileSync(m.file, 'utf8')).frozen.map((p) => p.pid), [20, 21]);
  m.s.wake(); assert.deepEqual(m.said.filter((x) => /what is frozen can't be read.*ELOOP/.test(x)).length, 1);
  fs.unlinkSync(stat(21)); m.put(21, { state: 'T' }); m.s.wake(); assert.ok(m.of('SIGCONT').includes(21)); assert.equal(fs.existsSync(m.file), false);
  // one on the way up from an agent: what stands above it can't be told, so nothing is signalled
  const k = made(t, { 10: AG, 20: { ppid: 10 } }, { env: real }), f = k.look(), s = path.join(k.dir, '10', 'stat'); fs.unlinkSync(s); fs.symlinkSync(s, s);
  await k.run(f, { again: async () => f }); assert.deepEqual(k.sent, []);
});

test('F8 a list that can\'t be read is tried again at each look of the watch', { skip }, async (t) => {
  const b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a'), machine = path.join(b.dir, 'machine'), file = path.join(machine, 'bounds-frozen.json'); fs.mkdirSync(machine); fs.symlinkSync(file, file);
  await a.start('job', FEW(3)); await until(() => b.jobs('job').length === 3, 'it runs'); const pids = b.jobs('job'), frozen = pids.map((p) => ({ pid: p, start: proc(p).start })); for (const p of pids) process.kill(p, 'SIGSTOP');
  const w = b.watch({ machine, bounds: { off: true } }); await looked(w); assert.ok(pids.every((p) => proc(p).state === 'T'));
  fs.unlinkSync(file); fs.writeFileSync(file, JSON.stringify({ v: 1, frozen })); await until(() => pids.every((p) => proc(p).state !== 'T'), 'they are woken', 5000);
});

test('A1 asked first, a job gets a SIGTERM and ends by itself; what is left after 2 seconds is killed', { skip }, async (t) => {
  const b = await bedOf(t), root = b.project('alpha'), a = await b.session(root, 'kit-1-a'), done = path.join(b.dir, 'done');
  await a.start('polite', ['/bin/sh', '-c', `trap 'echo bye > ${done}; exit 0' TERM; while :; do sleep 0.1; done`]);
  await a.start('deaf', ['/bin/sh', '-c', 'trap "" TERM; while :; do sleep 0.1; done']); await wait(300);
  const read = W.reader('/proc'); t.after(() => read.end()); let last = { owners: new Map(), parts: new Map() };
  const look = async () => { const procs = await read(), roots = [{ root, name: 'alpha' }], owners = B.owner(procs, { roots, before: last.owners, agents: W.agents(roots, procs, () => null).given }), l = J.list(procs, owners, { before: last.parts }), led = STOP().led(procs, l, last.led); last = { owners, parts: l.parts, led }; s.track(procs); return { procs, table: new Map(procs.map((p) => [p.pid, p])), led, ...l }; };
  const s = STOP().start(() => {}, { file: path.join(b.dir, 'f') }), l = await look(), from = performance.now();
  assert.equal(STOP().ASK_MS, 2000);
  const run = s.run(l, new Map([[a.id(), STOP().groups(l.sessions.get(a.id()), l.led)]]), { again: look, ask: true });
  await until(() => fs.existsSync(done), 'the polite one ended by itself'); assert.ok(performance.now() - from < 2000, 'before it would be killed');
  assert.ok(b.jobs('deaf').length, 'the deaf one still runs');
  const r = await run; assert.ok(performance.now() - from >= 2000);
  assert.deepEqual([b.jobs('polite'), b.jobs('deaf')], [[], []]); allLive([a.agent, a.pane]); assert.ok(r.get(a.id()).processes >= 2);
});

test('A2 what was only asked is not counted as ended, and is woken if it was frozen after that and is not killed', async (t) => {
  const rows = { 10: AG, 20: { ppid: 10 }, 21: { ppid: 20, sid: 20 }, 30: { ppid: 21, sid: 20 } }, n = made(t, rows, { env: real }); let c = 0;
  // an agent that is given only after they were frozen stands under them
  const r = await n.run(n.look(), { ask: true, again: async () => { if (++c === 2) n.put(30, { agent: true, words: ['claude'] }); return n.look(); } });
  assert.deepEqual([r.size, n.of('SIGTERM'), n.of('SIGKILL'), n.of('SIGCONT')], [0, [20, 21, 30], [], [20, 21, 30]]); assert.equal(fs.existsSync(n.file), false);
  // a stop that breaks off
  const k = made(t, rows, { env: real }); let i = 0; await assert.rejects(k.run(k.look(), { ask: true, again: async () => (++i > 1 ? { procs: null, parts: new Map(), sessions: new Map() } : k.look()) })); assert.deepEqual(k.of('SIGCONT'), [20, 21, 30]);
  // one that ends when it is asked counts, with the memory it had
  const o = made(t, rows, { env: real }); let j = 0; const p = o.look(), q = o.run(p, { ask: true, again: async () => { j++; return o.look(); } }); o.gone(30); assert.deepEqual([...await q], [[o.id, { processes: 3, bytes: 3 * MB }]]);
});

test('Z1 where nothing stops a runaway the bed ends it by itself, at its count and at its time', { skip }, async (t) => {
  STOP();
  for (const [more, why] of [[{ most: 40 }, 'at its count'], [{ life: 2500 }, 'at its time']]) {
    const b = await bed(more); t.after(b.end); const a = await b.session(b.project('alpha'), 'kit-1-a'); await a.start('runaway', SPAWNER);
    let top = 0; await until(() => { const n = having(`DT_BED=${b.id}`).length; top = Math.max(top, n); return !n; }, `all of it is ended ${why}`, 15000); assert.ok(top > 5 && top < 300, `${top}`);
  }
});

test('O1 with the bounds off nothing is signalled and nothing is told, however far over', { skip }, async (t) => {
  const b = await bedOf(t), a = await b.session(b.project('alpha'), 'kit-1-a');
  await a.start('job', FEW(40)); const w = b.watch({ bounds: { processes: 5, memory: MB, off: true } }); await looked(w, 6);
  assert.equal(b.jobs('job').length, 40); assert.deepEqual([w.lines(), w.told, w.said], [[], [], []]);
  w.bounds({ processes: 30 }); await until(() => !b.jobs('job').length, 'on again');
});
