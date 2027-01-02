// Stopping for temp files (kit-2209, over in boundsTemp.start and the watch in lib/hub/bounds.mjs): the job that puts a session over its
// bound on temp files, or on its share of /tmp, is ended, its files stay, and no job pays for what another one left.
//   J1 to J19   real jobs, the real watch and real signals: who is stopped, and who runs to the end
//   U1 to U34   what each of the conditions asks, on real files with a look at a time
//   L1, L2, D1  what is told, and the default
// /tmp is a stand-in, a folder of the test's own. In this process DEVTEAM_TEST lets the watch signal only what stands under it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './lib/kit.mjs';
import * as boundsFile from '../docs/devteam/scripts/lib/hub/bounds.mjs';
import { MB, bed, lives, proc, until, wait } from './fixtures/session-bounds/case-processes.mjs';

const { sessionBounds: B, boundsTemp: T, boundsWatch: W, boundsTell } = boundsFile;
const skip = fs.existsSync('/proc/self/stat') ? false : 'needs /proc';
const mine = { DEVTEAM_TEST: '1', DEVTEAM_TEST_BOUNDS_ROOT: String(process.pid) };
before(() => Object.assign(process.env, mine));
// no test here waits a minute between two walks of a folder
const was = { REST_MS: T.REST_MS, BUSY_MS: T.BUSY_MS }; Object.assign(T, { REST_MS: 0, BUSY_MS: 300 });
// a temp folder's path is 60 characters at most, so this one is short
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tb-')));
after(() => { Object.assign(T, was); for (const k of Object.keys(mine)) delete process.env[k]; fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
const held = setInterval(() => {}, 1000); after(() => clearInterval(held));
let made = 0;
const folder = (name) => { const d = path.join(scratch, `${name}${++made}`); fs.mkdirSync(d, { recursive: true }); return d; };
const text = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const fill = (file, mb) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.alloc(mb * MB, 1)); };

// ----- real jobs -----
// writes `mb` MB into file, `each` at a time, notes after each in `note` how many bytes are there, and then does `then`
const WRITES = (file, mb, { each = 4, note = '/dev/null', then = 'setInterval(() => {}, 1e6)', log = null } = {}) => [process.execPath, '-e', `const fs = require('fs'), [file, note, log] = process.argv.slice(1), b = Buffer.alloc(${each} * 2 ** 20, 7), fd = fs.openSync(file, 'a'), told = fs.openSync(note, 'w'); let n = 0;
if (log) { const l = fs.openSync(log, 'a'); setInterval(() => fs.writeSync(l, 'a line\\n'), 20); }
const t = setInterval(() => { if (n >= ${mb}) { clearInterval(t); ${then}; return; } fs.writeSync(fd, b); n += ${each}; fs.writeSync(told, String(n * 2 ** 20).padStart(12), 0); }, 20);`, file, note, ...(log ? [log] : [])];
// A bed with the watch over temp folders of the test's own: { b, a, root, own, tmp, out, watch }. tell keeps what boundsTell would
const place = async (t) => {
  const b = await bed(); t.after(b.end);
  const root = b.project('alpha'), a = await b.session(root, 'kit-1-a'), temp = folder('t'), tmp = folder('m'), out = folder('o'), own = B.tempFolder(temp, a.id());
  assert.ok(own, "the test's temp folder is short enough"); fs.mkdirSync(own, { recursive: true });
  const watch = (bounds, more = {}) => {
    const told = [], keys = new Set(), tell = { add: (r, x, k) => { if (k) keys.add(k); told.push([path.basename(r), x]); }, once: (r, k, x) => { if (keys.has(k)) return; keys.add(k); (r ? told : logged).push([path.basename(r ?? ''), x]); }, look: async () => {} }, logged = [];
    return Object.assign(b.watch({ bounds, temp, tmp, tell, ...more }), { told, logged: () => logged.filter((x) => x[1].includes('kit-1-a')) });
  };
  return { b, a, root, temp, own, tmp, out, watch };
};
const looked = async (w, n = 4) => { const at = w.looks; await until(() => w.looks >= at + n, `${n} looks more`); };
const allLive = (pids) => assert.deepEqual(pids.filter((p) => !lives(p)), []);
const last = (w) => { const l = text(path.join(w.machine, 'bounds-look.json')); return l ? JSON.parse(l) : null; };

test('J1 a job that writes past a small bound in its session\'s folder is stopped, and every byte it wrote is there; what is beside it lives', { skip }, async (t) => {
  const p = await place(t), { b, a } = p, z = await b.session(b.project('beta'), 'kit-2-b'), file = path.join(p.own, 'big'), note = path.join(p.out, 'n'), old = path.join(p.own, 'old'); fill(old, 20);
  await a.start('honest', WRITES(path.join(p.own, 'small'), 1, { each: 1 })); await z.start('neighbour', WRITES(path.join(p.out, 'z'), 40));
  const beside = [a.pane, a.agent, z.pane, z.agent, ...b.jobs('honest'), ...b.jobs('neighbour')], w = p.watch({ temp: 100 * MB }); await looked(w);
  await a.start('runaway', WRITES(file, 400, { note }));
  await until(() => w.lines().length, 'a stop'); await looked(w);
  assert.deepEqual(b.jobs('runaway'), []); allLive(beside);
  const wrote = Number(text(note)), is = fs.readFileSync(file);
  assert.ok(wrote >= 76 * MB && wrote < 400 * MB, `it was stopped at ${wrote}`);
  assert.ok(is.length >= wrote, 'every byte it knew of'); assert.ok(is.every((x) => x === 7)); assert.equal(fs.statSync(old).size, 20 * MB); assert.equal(fs.statSync(path.join(p.own, 'small')).size, MB);
  const [l] = w.lines(); assert.deepEqual([w.lines().length, l.name, l.over, l.bound, l.processes], [1, 'kit-1-a', 'temp', 100 * MB, 1]); assert.ok(l.used > 100 * MB);
  // told with the stop, and not again though the files keep it over
  await looked(w, 6); assert.equal(w.told.length, 1, JSON.stringify(w.told)); assert.match(w.told[0][1], new RegExp(`^stopped a job of worker kit-1-a: [0-9.]+ MB of temp files in dt/${a.id()} under the temp folder, bound 100 MB \\(1 ended\\)\\. Its files are untouched\\. Stop 1 of 3`)); assert.ok(!w.told[0][1].includes(scratch));
  assert.deepEqual(w.said, []);
});

// the folder is over its bound from before, and a job does what it does to its end
const leftAlone = async (t, job) => {
  const p = await place(t), done = path.join(p.out, 'done'); fill(path.join(p.own, 'old/a'), 90); fill(path.join(p.own, 'old/b'), 60);
  const w = p.watch({ temp: 100 * MB }); await until(() => w.told.length, 'it is told that the folder is over');
  await p.a.start('job', job(p, done)); await until(() => fs.existsSync(done), 'the job comes to its end'); await looked(w);
  assert.deepEqual(w.lines(), []); assert.equal(w.told.length, 1, JSON.stringify(w.told));
  assert.match(w.told[0][1], /^worker kit-1-a is over its bound and nothing was stopped: 150(\.\d)? MB of temp files in dt\/[0-9a-f]{8} under the temp folder, bound 100 MB\. No job that runs now is known to have put them there\.$/);
  return p;
};
const END = (done) => `setTimeout(() => { fs.writeFileSync(${JSON.stringify(done)}, 'x'); process.exit(0); }, 1500)`;
test('J2 with the folder over its bound from an earlier job, one that writes a small log there runs to its end', { skip }, async (t) => {
  await leftAlone(t, (p, done) => WRITES(path.join(p.own, 'log'), 2, { each: 1, then: END(done) }));
});
test('J3 the same of one that writes a lot elsewhere, with a log there', { skip }, async (t) => {
  const p = await leftAlone(t, (p, done) => WRITES(path.join(p.out, 'far'), 120, { then: END(done), log: path.join(p.own, 'log') }));
  assert.equal(fs.statSync(path.join(p.out, 'far')).size, 120 * MB);
});
test('J4 the same of an rm of what is there', { skip }, async (t) => {
  const p = await leftAlone(t, (p, done) => ['/bin/sh', '-c', 'cd "$0" && sleep 1 && rm -r old/b && sleep 1 && : > "$1"', p.own, done]);
  assert.deepEqual(fs.readdirSync(path.join(p.own, 'old')), ['a']);
});

test('J5 one large file growing in /tmp is caught at the next look, before any folder is walked', { skip }, async (t) => {
  const p = await place(t), file = path.join(p.tmp, 'big'); let walks = 0;
  const w = p.watch({ tmp: 60 * MB }, { every: 1000, walk: () => { walks++; return { done: new Promise(() => {}), stop() {}, used: () => 0 }; } }); await looked(w, 2);
  await p.a.start('runaway', WRITES(file, 400)); await until(() => fs.existsSync(file) && fs.statSync(file).size > 60 * MB, 'it is over'); const at = w.looks;
  await until(() => !p.b.jobs('runaway').length, 'it is stopped'); assert.ok(w.looks - at <= 3, `${w.looks - at} looks, one of them the stop's own`);
  await until(() => w.lines().length, 'its line'); assert.deepEqual([w.lines()[0].over, w.lines()[0].bound], ['tmp', 60 * MB]);
  assert.ok(walks <= 1, 'the first walk is still out'); allLive([p.a.agent, p.a.pane]); assert.ok(fs.statSync(file).size > 60 * MB);
  await looked(w, 2); assert.match(w.told[0][1], /MB of files in \/tmp, bound 60 MB/);
});

test('J6 a job that only works in an entry of /tmp, and fills it with small files, is told of and not stopped', { skip }, async (t) => {
  const p = await place(t), dir = path.join(p.tmp, 'work'), w = p.watch({ tmp: 1000 * MB }); await looked(w);
  await p.a.start('many', ['/bin/sh', '-c', 'mkdir "$0" && cd "$0" && i=0; while [ $i -lt 120 ]; do head -c 2097152 /dev/zero > $i; sleep 0.02; i=$((i+1)); done; exec sleep 300', dir]);
  await until(() => last(w)?.sessions.find((s) => s.session === p.a.id())?.tmp >= 120 * MB && fs.existsSync(path.join(dir, '119')) && p.b.jobs('many').length === 1, 'most of it is counted'); w.bounds({ tmp: 60 * MB });
  await until(() => w.told.length, 'it is told'); await looked(w, 6); assert.equal(w.told.length, 1, JSON.stringify(w.told)); assert.ok(w.told[0].some((x) => /nothing was stopped: .* of files in \/tmp, bound 60 MB\. No job that runs now is known to have put them there\.$/.test(x)), JSON.stringify(w.told));
  assert.deepEqual(w.lines(), []); assert.equal(p.b.jobs('many').length, 1); allLive([p.a.agent, p.a.pane]); assert.equal(fs.readdirSync(dir).length, 120);
});

test('J7 an entry of /tmp that nobody has open is no session\'s: nothing is stopped for it and nobody is told', { skip }, async (t) => {
  const p = await place(t); fill(path.join(p.tmp, 'left/a'), 90);
  await p.a.start('job', WRITES(path.join(p.tmp, 'own'), 4)); const w = p.watch({ tmp: 60 * MB }); await looked(w, 10);
  await until(() => last(w)?.sessions.find((s) => s.session === p.a.id())?.tmp > 0, 'its own file is counted');
  assert.ok(last(w).sessions.every((s) => !(s.tmp > 10 * MB) || s.name !== 'kit-1-a')); assert.deepEqual([w.lines(), w.told], [[], []]); assert.equal(p.b.jobs('job').length, 1);
  // nor when a job works in /tmp itself and is stopped for its own
  await p.a.start('in', ['/bin/sh', '-c', 'cd "$0"; exec "$@"', p.tmp, ...WRITES(path.join(p.tmp, 'mine'), 300)]); await until(() => w.lines().length, 'a stop'); await looked(w, 10);
  assert.ok(last(w).sessions.find((s) => s.session === p.a.id()).tmp <= fs.statSync(path.join(p.tmp, 'mine')).blocks * 512 + 5 * MB); assert.equal(p.b.jobs('job').length, 1);
});

test('J8 a job that is asked first can end by itself, and one that won\'t is made to', { skip }, async (t) => {
  const p = await place(t), bye = path.join(p.out, 'bye'), w = p.watch({ temp: 60 * MB }); await looked(w);
  await p.a.start('polite', ['/bin/sh', '-c', `trap 'echo bye > ${bye}; kill $!; exit 0' TERM; "$@" & wait`, 'sh', ...WRITES(path.join(p.own, 'a'), 300)]);
  await until(() => w.lines().length, 'a stop'); assert.equal(text(bye), 'bye\n'); assert.deepEqual(p.b.jobs('polite'), []);
  const deaf = WRITES(path.join(p.own, 'b'), 300); deaf[2] = `process.on('SIGTERM', () => {}); ${deaf[2]}`;
  await p.a.start('deaf', deaf); await until(() => !p.b.jobs('deaf').length, 'the deaf one is ended too'); allLive([p.a.agent, p.a.pane]);
  // the two are one stop: within 10 minutes
  await looked(w); assert.deepEqual([w.lines().length, w.told.length], [1, 1]);
});

test('J9 with the bounds off nothing is stopped or told for temp files', { skip }, async (t) => {
  const p = await place(t), file = path.join(p.own, 'a'), w = p.watch({ temp: 40 * MB, off: true }); await p.a.start('job', WRITES(file, 80)); await until(() => !p.b.jobs('job').length || (fs.existsSync(file) && fs.statSync(file).size === 80 * MB), 'all is written');
  await looked(w, 6); assert.equal(p.b.jobs('job').length, 1, 'it runs on'); assert.deepEqual([w.lines(), w.told], [[], []]);
});

test('J11 a job that its processes were stopped for is not stopped once more for its temp files', { skip }, async (t) => {
  const p = await place(t), file = path.join(p.own, 'a'), w = p.watch({ processes: 1000, temp: 1000 * MB }); await looked(w);
  await p.a.start('both', ['/bin/sh', '-c', 'for i in $(seq 40); do sleep 300 & done; exec "$@"', 'sh', ...WRITES(file, 80)]); await until(() => p.b.jobs('both').length === 41 && fs.existsSync(file) && fs.statSync(file).size === 80 * MB, 'both are so');
  await looked(w, 6); w.bounds({ processes: 30, temp: 60 * MB }); await until(() => w.lines().length, 'a stop'); await looked(w, 6);
  assert.deepEqual(p.b.jobs('both'), []); assert.deepEqual(w.lines().map((l) => l.over), ['processes']); assert.deepEqual(w.logged(), [], 'none that could not be stopped'); allLive([p.a.agent, p.a.pane]);
});

// ----- a look at a time: real processes and files, whose job each is comes from the test -----
const HAND = `const fs = require('fs'), open = {}; let b = '';
process.stdin.on('data', (d) => { b += d; for (let i; (i = b.indexOf('\\n')) >= 0;) { const [op, f, n] = JSON.parse(b.slice(0, i)); b = b.slice(i + 1);
  if (op === 'write') { open[f] ??= fs.openSync(f, 'a'); for (let k = 0; k < n; k++) fs.writeSync(open[f], Buffer.alloc(2 ** 20, 1)); }
  if (op === 'close') { fs.closeSync(open[f]); delete open[f]; }
  if (op === 'cd') process.chdir(f);
  console.log('done'); } });
process.stdin.on('end', () => process.exit(0));`;
const hand = async (t) => {
  const c = spawn(process.execPath, ['-e', HAND], { stdio: ['pipe', 'pipe', 'inherit'], cwd: '/' }); let said = 0, asked = 0; c.stdout.on('data', (d) => { said += String(d).split('done').length - 1; });
  const end = () => new Promise((r) => { if (c.exitCode !== null) return r(); c.once('exit', r); c.stdin.end(); }); t.after(end);
  await until(() => proc(c.pid), 'the process');
  return { pid: c.pid, start: proc(c.pid).start, end, tell: async (...a) => { await wait(15); /* a file's birth is told by a clock that lags by up to 10 ms */ const n = ++asked; c.stdin.write(`${JSON.stringify(a)}\n`); await until(() => said >= n || c.exitCode !== null, a[0]); assert.equal(c.exitCode, null); } };
};
const one = (t, { kind = 'worker', ...more } = {}) => {
  const temp = more.temp ?? folder('t'), tmp = folder('m'), clock = { t: 0 }, walks = [], jobs = new Map(), id = B.id(kind, '/r', 'kit-1-a'), own = B.tempFolder(temp, id), led = new Map(), agents = [], guests = []; fs.mkdirSync(own, { recursive: true });
  const walk = (paths) => { const w = { paths }; walks.push(w); w.done = new Promise((r) => { w.give = async (o) => { r({ bytes: 0, big: [], whole: true, cut: false, ...o }); await wait(0); }; }); return { done: w.done, used: () => 0, stop() {} }; };
  const s = T.start(() => {}, { temp, tmp, clock: () => clock.t, walk, ...more }); t.after(() => s.stop()); assert.ok(s.over, 'boundsTemp does not say which job is to be stopped');
  const session = () => ({ id, kind, agents: agents.map((h) => h.pid), jobs: [...jobs.values()].map((hs) => ({ pid: hs[0].pid, processes: hs.length, memory: 1, pids: hs.map(({ pid, start }) => ({ pid, start })) })) });
  const all = () => [...[...jobs.values()].flat(), ...agents], every = () => [...all().map((h) => [h, id]), ...guests];
  const look = () => s.look(every().map(([h]) => ({ pid: h.pid, start: h.start, cwd: fs.readlinkSync(`/proc/${h.pid}/cwd`) })), new Map(every().filter(([, id]) => id).map(([h, id]) => [h.pid, { start: h.start, id, kind }])), new Map(every().filter(([, id]) => id).map(([, id]) => [id, {}])), [], api.used, led).get(id);
  const over = (b, still = false) => (still || look(), s.over)(session(), { off: false, temp: 1e15, tmp: 1e15, ...b }, { led, table: new Map(all().map((h) => [h.pid, h])) });
  const job = (name, ...hs) => { jobs.set(name, hs); for (const h of hs) led.set(`${h.pid} ${h.start}`, `${hs[0].pid} ${hs[0].start}`); };
  const api = { temp, tmp, own, id, clock, walks, look, over, job, agents, guests, jobs, stopped: (x) => s.stopped(id, x), known: () => s.known() };
  return api;
};
const who = (rows) => rows.map((r) => [r.over, r.groups.map((g) => g.pids.map((p) => p.pid)), r.why]);

test('U1 a job that ran all the while, writes a lot elsewhere and has a log there is not taken for the one that filled the folder', { skip }, async (t) => {
  const x = one(t), far = await hand(t), full = await hand(t), f = path.join(x.own, 'big'); x.job('far', far); x.job('full', full); fill(f, 20); x.look(); await full.tell('write', f, 4); x.look();
  await far.tell('write', path.join(x.own, 'log'), 1); await far.tell('write', path.join(folder('o'), 'far'), 120); x.look(); await full.tell('write', f, 110); x.look(); assert.deepEqual(who(x.over({ temp: 100 * MB })), [['temp', [[full.pid]], undefined]]);
  // also once the other has ended by itself
  await full.end(); x.jobs.delete('full'); x.look(); assert.deepEqual(who(x.over({ temp: 100 * MB })), [['temp', [], 'old']]);
});

test('U2 what only a walk finds is nobody\'s, also a large file, and also when a job works there and wrote as much', { skip }, async (t) => {
  const x = one(t), h = await hand(t), f = path.join(x.own, 'big'); x.job('j', h); x.look(); await x.walks[0].give({}); await h.tell('cd', x.own); await h.tell('write', path.join(x.own, 'log'), 1); await h.tell('write', path.join(folder('o'), 'far'), 60); fill(f, 60); x.look();
  const s = fs.statSync(f), b = s.blocks * 512; x.clock.t += 900000; x.look(); await x.walks[1].give({ bytes: 2 * b, big: [[`${s.dev}:${s.ino}`, b, f]] }); x.look(); await h.tell('write', path.join(folder('o'), 'far'), 60); fs.appendFileSync(f, Buffer.alloc(30 * MB, 1)); x.look();
  assert.deepEqual(who(x.over({ temp: 100 * MB })), [['temp', [], 'old']]);
});

test('U3 an old large file that a job opens to add to is not its own, but what it adds', { skip }, async (t) => {
  const x = one(t), f = path.join(x.own, 'old'); fill(f, 120); await wait(200); const h = await hand(t); x.job('j', h); x.look();
  await h.tell('write', path.join(folder('o'), 'far'), 20); await h.tell('write', f, 4); x.look(); assert.deepEqual(who(x.over({ temp: 100 * MB })), [['temp', [], 'old']]);
  await h.tell('write', f, 15); x.look(); assert.deepEqual(who(x.over({ temp: 100 * MB })), [['temp', [[h.pid]], undefined]]);
  // what a file that is followed grows by is its writer's, also at a look that doesn't ask the writer
  x.stopped('temp'); await h.tell('write', f, 12); x.look(); assert.deepEqual(who(x.over({ temp: 100 * MB })), [['temp', [[h.pid]], undefined]]);
});

test('U4 both are asked: a tenth of the bound put there, less what went, and a file of its open there now', { skip }, async (t) => {
  const x = one(t), h = await hand(t), f = path.join(x.own, 'big'), g = path.join(x.own, 'log'), o = () => who(x.over({ temp: 100 * MB }))[0][2] ?? 'stopped'; fill(path.join(x.own, 'old'), 1); x.job('j', h); x.look(); await x.walks[0].give({ bytes: 150 * MB }); await h.tell('write', f, 25); x.look(); assert.equal(o(), 'stopped');
  await h.tell('close', f); assert.equal(o(), 'old', 'nothing is open'); await h.tell('cd', x.own); assert.equal(o(), 'old', 'to work there is not enough'); await h.tell('cd', '/');
  // the folder of another session is not there, nor is /tmp
  const other = path.join(x.temp, 'dt', 'ffffffff'); fs.mkdirSync(other); await h.tell('write', path.join(other, 'log'), 1); await h.tell('write', path.join(x.tmp, 'log'), 1); assert.equal(o(), 'old');
  await h.tell('write', g, 1); assert.equal(o(), 'stopped', 'a log there'); fs.truncateSync(f, 5 * MB); x.look(); assert.equal(o(), 'old', '20 of it went');
});

test('U5 after a stop what runs on is held only to what it puts there from then on', { skip }, async (t) => {
  const x = one(t), a = await hand(t), b = await hand(t), o = () => x.over({ temp: 100 * MB })[0].why, A = path.join(x.own, 'a'), C = path.join(x.own, 'b'); x.job('a', a); x.job('b', b); x.look();
  for (const [h, f, mb] of [[a, A, 20], [b, C, 20], [a, A, 70], [b, C, 30]]) { await h.tell('write', f, mb); x.look(); } assert.deepEqual(who(x.over({ temp: 100 * MB })), [['temp', [[a.pid]], undefined]], 'one job, the one that put most');
  await a.end(); x.jobs.delete('a'); x.stopped('temp'); x.look(); assert.equal(o(), 'old'); await b.tell('write', C, 6); x.look(); assert.equal(o(), 'old', 'under a tenth'); await b.tell('write', C, 6); x.look(); assert.deepEqual(who(x.over({ temp: 100 * MB })), [['temp', [[b.pid]], undefined]]);
});

test('U6 an agent that has the file open itself is no job: its supervisor is told that it is the agent', { skip }, async (t) => {
  const x = one(t), ag = await hand(t), h = await hand(t); x.agents.push(ag); x.job('j', h); x.look(); await ag.tell('write', path.join(x.own, 'big'), 110); await h.tell('write', path.join(x.own, 'log'), 1); x.look();
  assert.deepEqual(who(x.over({ temp: 100 * MB })), [['temp', [], 'agent']]);
});

test('U7 a kind that is only reported, a supervisor only past twice, and a check as a whole', { skip }, async (t) => {
  for (const [kind, mb, want] of [['owner', 110, 'kind'], ['service', 110, 'kind'], ['supervisor', 110, 'none'], ['supervisor', 210, 'stopped'], ['check', 110, 'both']]) {
    const x = one(t, { kind }), a = await hand(t), b = await hand(t); x.job('a', a); x.job('b', b); x.look(); await a.tell('write', path.join(x.tmp, 'f'), mb); x.look();
    const [r] = x.over({ tmp: 100 * MB }); assert.deepEqual(!r ? 'none' : r.why ?? (r.groups[0].pids.length === 2 ? 'both' : r.groups[0].pids[0].pid === a.pid ? 'stopped' : 'another'), want, `${kind} at ${mb}`);
  }
});

test('U8 in a file system in memory, which the kernel counts no disk writes for, what was written at all is asked', { skip: skip || (fs.existsSync('/dev/shm') ? false : 'needs /dev/shm') }, async (t) => {
  const tmp = fs.mkdtempSync('/dev/shm/dt-tb-'); t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const x = one(t, { tmp }), h = await hand(t); x.job('j', h); x.look(); await h.tell('write', path.join(tmp, 'f'), 30); x.look(); assert.deepEqual(who(x.over({ tmp: 20 * MB })), [['tmp', [[h.pid]], undefined]]);
  await h.tell('close', path.join(tmp, 'f')); fs.rmSync(path.join(tmp, 'f')); // a container has 64 MB there
  const temp = fs.mkdtempSync('/dev/shm/dt-tb-'); t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const y = one(t, { temp }), g = await hand(t); y.job('j', g); y.look(); await g.tell('write', path.join(y.own, 'f'), 20); y.look(); assert.deepEqual(who(y.over({ temp: 15 * MB })), [['temp', [[g.pid]], undefined]], 'the sessions\' folders in memory');
});

test('U9 a folder that a job works in and writes from is walked again in a minute, also when none of its files is open just then', { skip }, async (t) => {
  const x = one(t), h = await hand(t); x.job('j', h); await h.tell('cd', x.own); x.look(); await x.walks[0].give({}); x.clock.t += 400; x.look(); assert.equal(x.walks.length, 1, 'nothing was written');
  const f = path.join(x.own, 'f'); await h.tell('write', f, 5); await h.tell('close', f); x.look(); x.clock.t += 400; x.look(); assert.equal(x.walks.length, 2);
  // the same in /tmp, where only the session's own entries are
  const e = path.join(x.tmp, 'e'), g = path.join(e, 'g'); fs.mkdirSync(e); await x.walks[1].give({}); x.clock.t += 1000; await h.tell('cd', e); x.look(); await x.walks[2].give({}); x.clock.t += 1000; x.look(); assert.equal(x.walks.length, 3, 'nor was it there');
  await h.tell('write', g, 20); await h.tell('close', g); x.look(); x.clock.t += 400; x.look(); assert.deepEqual([x.walks.length, x.walks[3].paths], [4, [e]]);
});

test('U10 a large file that another made after the job began is not the job\'s, and one that it made itself is from the first byte', { skip }, async (t) => {
  for (const seen of [false, true]) {
    const x = one(t), h = await hand(t), f = path.join(x.own, 'db'); x.job('j', h); if (seen) x.look(); fill(f, 120); if (seen) x.look();
    await h.tell('write', path.join(folder('o'), 'far'), 20); await h.tell('write', f, 1); x.look(); assert.deepEqual(who(x.over({ temp: 100 * MB })), [['temp', [], 'old']]);
  }
  const x = one(t), h = await hand(t); x.job('j', h); x.look(); await h.tell('write', path.join(x.own, 'f'), 110); x.look(); assert.deepEqual(who(x.over({ temp: 100 * MB })), [['temp', [[h.pid]], undefined]]);
  // nor is what comes in a file that it has open and did not write
  x.stopped('temp'); fs.appendFileSync(path.join(x.own, 'f'), Buffer.alloc(50 * MB, 1)); x.look(); assert.deepEqual(who(x.over({ temp: 100 * MB })), [['temp', [], 'old']]);
});

test('U11 what a job put in a file goes with the file, whoever had it open last', { skip }, async (t) => {
  const x = one(t), a = await hand(t), b = await hand(t), f = path.join(x.own, 'art'), o = () => who(x.over({ temp: 100 * MB })); fill(path.join(x.own, 'old'), 1); x.job('a', a); x.job('b', b); x.look(); await x.walks[0].give({ bytes: 150 * MB }); await a.tell('write', path.join(x.own, 'log'), 1);
  await a.tell('write', f, 30); x.look(); await a.tell('close', f); await b.tell('write', f, 2); x.look(); assert.deepEqual(o(), [['temp', [[a.pid]], undefined]]);
  await b.tell('close', f); fs.unlinkSync(f); x.look(); assert.deepEqual(o(), [['temp', [], 'old']]);
});

test('U12 two jobs with one file open: each has at most what the others of the session can\'t have put in it, seen with it or not', { skip }, async (t) => {
  const x = one(t), a = await hand(t), b = await hand(t), f = path.join(x.own, 'shared'), o = () => who(x.over({ temp: 65 * MB })); x.job('a', a); x.job('b', b); x.look(); await a.tell('write', f, 20); x.look(); x.stopped('temp'); await b.tell('write', f, 1); x.look();
  // a has it open and writes as much elsewhere, while b adds to it
  await a.tell('write', path.join(folder('o'), 'far'), 60); await b.tell('write', f, 50); x.look(); assert.deepEqual(o(), [['temp', [], 'old']]); await b.tell('write', f, 50); x.look(); assert.deepEqual(o(), [['temp', [[b.pid]], undefined]]);
  const y = one(t), c = await hand(t), d = await hand(t), g = path.join(y.own, 'shared'); y.job('c', c); y.job('d', d); y.look(); await c.tell('write', g, 20); y.look(); y.stopped('temp');
  await c.tell('write', path.join(folder('o'), 'far'), 60); await d.tell('write', g, 50); await d.tell('close', g); y.look(); assert.deepEqual(who(y.over({ temp: 65 * MB })), [['temp', [], 'old']], 'd was never seen with it');
});

test('U13 a clock that is set back or on makes no old files new', { skip }, async (t) => {
  for (const ms of [-3600000, 3600000]) {
    const off = { ms: 0 }, x = one(t, { wall: () => Date.now() + off.ms }), h = await hand(t), f = path.join(x.own, 'old'); fill(f, 120); x.job('j', h); await h.tell('cd', x.own); x.look(); await x.walks[0].give({ bytes: 120 * MB }); x.look(); off.ms = ms; x.look();
    await h.tell('write', path.join(folder('o'), 'far'), 20); await h.tell('write', f, 1); x.look(); assert.deepEqual(who(x.over({ temp: 100 * MB })), [['temp', [], 'old']]);
  }
});

test('U14 a file that one of another session has open too is no job\'s', { skip }, async (t) => {
  const x = one(t), h = await hand(t), o = await hand(t), f = path.join(x.own, 'shared'); x.job('j', h); x.guests.push([o, B.id('worker', '/r', 'kit-2-b')]); x.look(); await h.tell('write', f, 20); x.look(); x.stopped('temp'); await o.tell('write', f, 2); x.look();
  await h.tell('write', path.join(folder('o'), 'far'), 60); await o.tell('write', f, 50); x.look(); assert.deepEqual(who(x.over({ temp: 65 * MB })), [['temp', [], 'old']]);
});

test('U15 what one wrote before it was first asked is not known to have come in this look, so it may be what came', { skip }, async (t) => {
  const x = one(t), a = await hand(t), b = await hand(t), f = path.join(x.own, 'f'); fill(f, 60); x.job('a', a); await a.tell('write', f, 1); await wait(20); const late = await hand(t); x.job('late', late); x.look(); x.look();
  // b ran before the last look and is known to be the session's only now
  await b.tell('write', path.join(folder('o'), 'far'), 40); x.job('b', b); await a.tell('write', f, 40); x.look(); assert.deepEqual(who(x.over({ temp: 90 * MB })), [['temp', [], 'old']]);
  // nor is what a job wrote itself before that
  const y = one(t), c = await hand(t), g = path.join(y.own, 'g'); fill(g, 60); await c.tell('write', path.join(folder('o'), 'far'), 40); const after = await hand(t); y.job('after', after); y.look(); await after.tell('write', g, 1); y.look(); y.job('c', c); await c.tell('write', g, 1); fs.appendFileSync(g, Buffer.alloc(40 * MB, 1)); y.look(); y.look();
  assert.deepEqual(who(y.over({ temp: 90 * MB })), [['temp', [], 'old']]);
});

test('U16 a count that comes a look late, as of a child that ended, is taken off what another had before, and no one is stopped till then', { skip }, async (t) => {
  const x = one(t), a = await hand(t), b = await hand(t), f = path.join(x.own, 'shared'), o = (still) => who(x.over({ temp: 65 * MB }, still))[0][2] ?? 'stopped'; x.job('a', a); x.job('b', b); x.look(); await a.tell('write', f, 20); x.look(); x.stopped('temp');
  await a.tell('write', path.join(folder('o'), 'far'), 60); fs.appendFileSync(f, Buffer.alloc(50 * MB, 1)); x.look(); assert.equal(o(true), 'old', 'it has not stood for a look'); await b.tell('write', path.join(folder('o'), 'far'), 50); x.look(); assert.equal(o(true), 'old', 'the count came'); x.look(); assert.equal(o(true), 'old');
});

test('U17 what others write is taken off once, not once for each file: several large files in turn beside a slower writer', { skip }, async (t) => {
  const x = one(t), a = await hand(t), b = await hand(t), o = () => who(x.over({ temp: 250 * MB }))[0]; x.job('a', a); x.job('b', b); x.look();
  for (let i = 0; i < 4; i++) { const f = path.join(x.own, `f${i}`); await a.tell('write', f, 70); await b.tell('write', path.join(folder('o'), 'far'), 50); x.look(); if (i < 3) await a.tell('close', f); } assert.deepEqual(o(), ['temp', [[a.pid]], undefined], '280 came, and the other wrote 200');
  // an honest job with a log of its own open, beside one that fills the folder with what nobody sees it write
  const y = one(t), h = await hand(t), c = await hand(t); y.job('h', h); y.job('c', c); y.look(); await y.walks[0].give({ bytes: 100 * MB }); await h.tell('write', path.join(y.own, 'log'), 25); y.look(); await c.tell('write', path.join(folder('o'), 'far'), 80); y.look(); assert.deepEqual(who(y.over({ temp: 100 * MB })), [['temp', [], 'old']]);
});

test('U18 a writer that has a large file open is asked at each look, also when it used no processor time that shows', { skip }, async (t) => {
  const x = one(t), h = await hand(t), f = path.join(x.own, 'log'); x.job('j', h); x.used = () => 1; x.look(); x.used = () => 2; await h.tell('write', f, 20); x.look(); x.stopped('temp'); for (let i = 0; i < 4; i++) { await h.tell('write', f, 5); x.look(); }
  assert.deepEqual(who(x.over({ temp: 35 * MB })), [['temp', [[h.pid]], undefined]]);
});

test('U19 space that is set aside ahead of the writer does not hide what it writes', { skip: skip || (spawnSync('fallocate', ['--version']).status === 0 ? false : 'needs fallocate') }, async (t) => {
  const x = one(t), h = await hand(t), f = path.join(x.own, 'big'); x.job('j', h); x.look(); await h.tell('write', f, 20); x.look(); x.stopped('temp'); assert.equal(spawnSync('fallocate', ['-n', '-l', String(100 * MB), f]).status, 0); x.look(); assert.equal(who(x.over({ temp: 90 * MB }))[0][2], 'old');
  await h.tell('write', f, 15); x.look(); assert.deepEqual(who(x.over({ temp: 90 * MB })), [['temp', [[h.pid]], undefined]]);
});

test('U24 what an earlier run of a check put there is not held against a later one, also while a helper of a third is left', { skip }, async (t) => {
  const x = one(t, { kind: 'check' }), idle = await hand(t), b = await hand(t), c = await hand(t); x.job('0', idle); x.job('1', b); x.look(); await b.tell('write', path.join(x.tmp, 'a'), 60); x.look(); x.look(); assert.equal(x.over({ tmp: 50 * MB }, true)[0].why, undefined, 'its own run is held for it');
  await b.end(); x.jobs.delete('1'); x.look(); x.job('2', c); x.look(); await c.tell('write', path.join(x.tmp, 'log'), 1); x.look(); assert.deepEqual(who(x.over({ tmp: 50 * MB })), [['tmp', [], 'old']]);
});
test('U25 what one wrote at the look before it was known to be a job\'s is that job\'s', { skip }, async (t) => {
  const x = one(t), sh = await hand(t), h = await hand(t); x.agents.push(h); x.look(); await h.tell('write', path.join(x.own, 'f'), 60); x.look(); x.agents.pop(); x.job('j', sh, h); x.look(); assert.deepEqual(who(x.over({ temp: 50 * MB })), [['temp', [[sh.pid, h.pid]], undefined]]);
});
test('U27 one look that misses a process does not let go of what it put there', { skip }, async (t) => {
  const x = one(t), h = await hand(t), o = () => x.over({ temp: 50 * MB })[0].why ?? 'stopped'; x.job('j', h); x.look(); await h.tell('write', path.join(x.own, 'f'), 60); x.look(); x.look(); assert.equal(o(), 'stopped');
  x.jobs.delete('j'); x.look(); x.job('j', h); assert.equal(o(), 'stopped', 'after the look without it');
});
test('U28 what was in a file that was emptied is not kept for the job that wrote it, also when another fills it again', { skip }, async (t) => {
  const x = one(t), a = await hand(t), b = await hand(t), f = path.join(x.own, 'f'), o = () => who(x.over({ temp: 50 * MB }))[0][2] ?? 'stopped'; x.job('a', a); x.job('b', b); x.look(); await a.tell('write', f, 60); x.look(); x.look(); assert.equal(o(), 'stopped');
  fs.truncateSync(f, 0); x.look(); await b.tell('write', f, 60); x.look(); await b.end(); x.jobs.delete('b'); x.look(); assert.equal(o(), 'old', 'the 60 there now are not of the one that runs');
});
test('U26 of two jobs of a check with one file open neither is held for what the other wrote in it', { skip }, async (t) => {
  const x = one(t, { kind: 'check' }), a = await hand(t), b = await hand(t), f = path.join(x.tmp, 'f'); x.job('a', a); x.job('b', b); x.look(); await a.tell('write', f, 20); await b.tell('write', f, 1); x.look();
  await a.tell('write', f, 60); await b.tell('write', path.join(folder('o'), 'far'), 60); x.look(); await a.end(); x.jobs.delete('a'); x.look(); x.look(); assert.deepEqual(who(x.over({ tmp: 50 * MB })), [['tmp', [], 'old']]);
});
test('U29 a job that is over in both places at one look is one job', { skip }, async (t) => {
  const x = one(t), h = await hand(t); x.job('j', h); x.look(); await h.tell('write', path.join(x.own, 'f'), 30); await h.tell('write', path.join(x.tmp, 'f'), 30); x.look(); x.look();
  const r = x.over({ temp: 20 * MB, tmp: 20 * MB }); assert.deepEqual(who(r), [['temp', [[h.pid]], undefined], ['tmp', [[h.pid]], undefined]]); assert.equal(r[0].groups[0], r[1].groups[0], 'else it is asked to end twice');
});
test('U30 two processes of one job that write equally fast are not taken off each other', { skip }, async (t) => {
  const x = one(t), a = await hand(t), b = await hand(t); x.job('j', a, b); x.look(); for (let i = 0; i < 2; i++) { await a.tell('write', path.join(x.own, 'a'), 30); await b.tell('write', path.join(x.own, 'b'), 30); x.look(); }
  assert.deepEqual(who(x.over({ temp: 100 * MB })), [['temp', [[a.pid, b.pid]], undefined]]);
});
test('U21 what came last goes first: what an honest job wrote in its own file is not kept for it in a shared one once its own is gone', { skip }, async (t) => {
  const part = T.PART; T.PART = 0.6; t.after(() => { T.PART = part; });
  const x = one(t), a = await hand(t), b = await hand(t), own = path.join(x.own, 'own'), f = path.join(x.own, 'shared'), far = path.join(folder('o'), 'far'), o = () => who(x.over({ temp: 50 * MB }))[0][2] ?? 'stopped'; x.job('a', a); x.job('b', b); x.look();
  await a.tell('write', own, 30); await a.tell('write', f, 16); x.look(); await a.tell('write', far, 40); fs.appendFileSync(f, Buffer.alloc(40 * MB, 1)); x.look(); await b.tell('write', `${far}2`, 40); x.look(); assert.equal(o(), 'stopped', '46 are its own');
  await a.tell('close', own); fs.rmSync(own); x.look(); assert.equal(o(), 'old', '16 are');
});
test('U22 of two jobs of a recurring check that write equally fast none is stopped, as of any two jobs: it is told of', { skip }, async (t) => {
  const x = one(t, { kind: 'check' }), a = await hand(t), b = await hand(t); x.job('a', a); x.job('b', b); x.look();
  for (let i = 0; i < 2; i++) { await a.tell('write', path.join(x.tmp, 'a'), 60); await b.tell('write', path.join(x.tmp, 'b'), 60); x.look(); } assert.deepEqual(who(x.over({ tmp: 100 * MB })), [['tmp', [], 'old']]);
});
test('U23 a log that job after job adds to keeps none of those that are gone', { skip }, async (t) => {
  const x = one(t), f = path.join(x.own, 'log'); fill(f, 17);
  for (let i = 0; i < 4; i++) { const h = await hand(t); x.job('j', h); x.look(); await h.tell('write', f, 2); x.look(); await h.tell('write', f, 2); x.look(); x.look(); assert.equal(x.known(), 1, `job ${i}`); await h.end(); }
  x.jobs.clear(); x.look(); x.look(); assert.equal(x.known(), 0);
});
test('U31 what a job of a check adds by children to a file that another has open is not held against that one', { skip }, async (t) => {
  const x = one(t, { kind: 'check' }), a = await hand(t), b = await hand(t), f = path.join(x.tmp, 'f'), far = path.join(folder('o'), 'far'); x.job('a', a); x.job('b', b); x.look(); await a.tell('write', f, 20); x.look(); x.stopped('tmp');
  await a.tell('write', far, 60); await b.tell('write', `${far}2`, 60); fs.appendFileSync(f, Buffer.alloc(60 * MB, 1)); x.look(); await b.end(); x.jobs.delete('b'); x.look(); x.look(); assert.deepEqual(who(x.over({ tmp: 50 * MB })), [['tmp', [], 'old']]);
});
test('U32 a job whose first process has ended is held for what it put there', { skip }, async (t) => {
  const x = one(t), a = await hand(t), b = await hand(t); x.job('j', a, b); x.look(); await b.tell('write', path.join(x.own, 'f'), 60); x.look(); await a.end(); x.jobs.set('j', [b]); x.look(); x.look(); x.look(); assert.deepEqual(who(x.over({ temp: 50 * MB })), [['temp', [[b.pid]], undefined]]);
});
test('U33 a job of a check is not held for what a second wrote in its file by children while a third filled another', { skip }, async (t) => {
  const x = one(t, { kind: 'check' }), a = await hand(t), b = await hand(t), c = await hand(t), f = path.join(x.tmp, 'f'), g = path.join(x.tmp, 'g'), far = path.join(folder('o'), 'far'); x.job('a', a); x.job('b', b); x.job('c', c); x.look();
  await a.tell('write', f, 20); await c.tell('write', g, 20); await b.tell('write', g, 2); x.look(); x.stopped('tmp'); await a.tell('write', far, 60); await b.tell('write', `${far}2`, 60); fs.appendFileSync(f, Buffer.alloc(60 * MB, 1)); await c.tell('write', g, 60); x.look();
  await b.end(); await c.end(); x.jobs.delete('b'); x.jobs.delete('c'); x.look(); x.look(); assert.deepEqual(who(x.over({ tmp: 50 * MB })), [['tmp', [], 'old']]);
});
test('U34 what the jobs of a check put there is added up, and that of a worker\'s jobs is not', { skip }, async (t) => {
  const part = T.PART; T.PART = 0.8; t.after(() => { T.PART = part; });
  for (const kind of ['check', 'worker']) {
    const x = one(t, { kind }), a = await hand(t), b = await hand(t); x.job('a', a); x.job('b', b); x.look(); await a.tell('write', path.join(x.tmp, 'a'), 50); x.look(); await b.tell('write', path.join(x.tmp, 'b'), 20); x.look(); x.look();
    assert.deepEqual(who(x.over({ tmp: 50 * MB })), [kind === 'check' ? ['tmp', [[a.pid, b.pid]], undefined] : ['tmp', [], 'old']], kind);
  }
});
test('U20 when as many files are followed as may be, one that a walk has as it is makes room, and of two the one that less was put in', { skip }, async (t) => {
  const most = T.FILES, part = T.PART; T.FILES = 3; T.PART = 0.8; t.after(() => { T.FILES = most; T.PART = part; });
  const x = one(t), h = await hand(t), fs1 = [0, 1, 2].map((i) => path.join(x.own, `old${i}`)); for (const f of fs1) fill(f, 17); x.job('j', h); x.look(); for (const f of fs1) await h.tell('write', f, 1); await h.tell('write', path.join(folder('o'), 'far'), 10); x.look(); await h.tell('write', fs1[1], 20); x.look(); for (const f of fs1) await h.tell('close', f);
  const big = fs1.slice(1).map((f) => { const s = fs.statSync(f); return [`${s.dev}:${s.ino}`, s.blocks * 512, f]; }); await x.walks[0].give({ bytes: big.reduce((n, [, b]) => n + b, 0), big }); await h.tell('write', path.join(x.own, 'new'), 70); x.look(); const [r] = x.over({ temp: 100 * MB }); assert.deepEqual(who([r]), [['temp', [[h.pid]], undefined]], '70 and the 20 before'); assert.ok(r.used > 140 * MB && r.used < 155 * MB, `each is counted once, also the one that no walk has: ${r.used / MB}`);
});

// ----- the whole watch with an agent that writes itself -----
test('J10 an agent that holds the file open itself is not signalled, and its supervisor is told', { skip }, async (t) => {
  const temp = folder('t'), dir = folder('d'), root = folder('p'), h = await hand(t), pids = path.join(root, 'docs/devteam/run/agent/pids'), own = B.tempFolder(temp, B.id('worker', root, 'kit-1-a')), told = [], sent = [];
  fs.mkdirSync(own, { recursive: true }); fs.mkdirSync(pids, { recursive: true }); fs.writeFileSync(path.join(pids, `kit-1-a.${h.pid}.${h.start}`), ''); fs.writeFileSync(path.join(dir, 'bounds.json'), JSON.stringify({ v: 1, temp: 50 * MB }));
  const w = W.start(() => {}, async () => [{ root, name: 'p' }], { dir, every: 30, temp, tmp: folder('m'), stop: { track() {}, wake() {}, run: async (...a) => { sent.push(a); return new Map(); } }, tell: { add: (...a) => told.push(a), once: (r, k, x) => { if (!told.some((y) => y[1] === k)) told.push([r, k, x]); }, look: async () => {} }, read: async () => [{ pid: h.pid, ppid: 1, sid: 1, start: h.start, words: ['claude'], env: { HOME: root, ROLE: 'worker', TICKET: 'kit-1-a' }, cwd: '/', memory: 1 }] }); t.after(() => w.stop());
  await wait(200); await h.tell('write', path.join(own, 'big'), 80); await until(() => told.length, 'it is told'); await wait(300);
  assert.equal(told.length, 1); assert.equal(told[0][0], root); assert.match(told[0][2], /nothing was stopped: [5-8]\d(\.\d)? MB of temp files .* It is the agent itself, not a job of its\.$/); assert.deepEqual(sent, []); assert.ok(lives(h.pid));
});

test('J12 what another job adds by quick children to a file that an honest job has open is not held against that one', { skip }, async (t) => {
  const p = await place(t), f = path.join(p.own, 'shared'), src = path.join(p.out, 'src'); fill(src, 30); fill(f, 20); const w = p.watch({ temp: 130 * MB }); await looked(w);
  await p.a.start('honest', WRITES(path.join(p.out, 'far'), 300, { each: 1, log: f })); await looked(w, 3);
  // the shell waits for each cat, so its count has them; none is seen with the file open for longer than a look
  await p.a.start('adds', ['/bin/sh', '-c', 'for i in 1 2 3 4 5; do cat "$0" >> "$1"; sleep 0.7; done; exec sleep 300', src, f]);
  await until(() => w.told.length || w.lines().length, 'it is told or stopped'); await looked(w, 5); assert.equal(p.b.jobs('honest').length, 1); /* on a slow box one cat is seen with the file, and then the job that filled it is ended */ if (w.lines().length) assert.deepEqual(p.b.jobs('adds'), []);
});

test('J13 an error in the stop for temp files costs no line of a stop for processes at the same look', { skip }, async (t) => {
  const temp = folder('t'), dir = folder('d'), root = folder('p'), a = await hand(t), h = await hand(t), k = await hand(t), c = await hand(t), g = await hand(t), pids = path.join(root, 'docs/devteam/run/agent/pids'), own = B.tempFolder(temp, B.id('worker', root, 'kit-1-b')), said = [], asks = [];
  fs.mkdirSync(own, { recursive: true }); fs.mkdirSync(pids, { recursive: true }); fs.writeFileSync(path.join(pids, `kit-1-a.${a.pid}.${a.start}`), ''); fs.writeFileSync(path.join(pids, `kit-1-b.${c.pid}.${c.start}`), ''); fs.writeFileSync(path.join(dir, 'bounds.json'), JSON.stringify({ v: 1, processes: 1000, temp: 50 * MB }));
  const env = { HOME: root, ROLE: 'worker', TICKET: 'kit-1-a' }, row = (x, ppid, sid, words, TICKET = 'kit-1-a') => ({ pid: x.pid, ppid, sid, start: x.start, words, env: { ...env, TICKET }, cwd: '/', memory: 1 }), e = { processes: 1, bytes: 1 };
  const w = W.start((m) => said.push(m), async () => [{ root, name: 'p' }], { dir, every: 30, temp, tmp: folder('m'), stop: { track() {}, wake() {}, run: async (at, groups, { ask }) => { asks.push(ask); if (ask) throw new Error('no'); return new Map([...groups.keys()].map((id) => [id, e])); } }, tell: { add() {}, once() {}, look: async () => {} }, read: async () => [row(a, 1, 1, ['claude']), row(h, a.pid, h.pid, ['node', 'x']), row(k, a.pid, k.pid, ['node', 'x']), row(c, 1, 1, ['claude'], 'kit-1-b'), row(g, c.pid, g.pid, ['node', 'x'], 'kit-1-b')] }); t.after(() => w.stop());
  await wait(200); await g.tell('write', path.join(own, 'big'), 80); await until(() => asks.includes(true), 'it is to be stopped for its temp files'); fs.writeFileSync(path.join(dir, 'bounds.json'), JSON.stringify({ v: 1, processes: 2, temp: 50 * MB }));
  await until(() => text(path.join(dir, 'bounds.jsonl'))?.includes('"over":"processes"'), 'the line of the stop'); assert.ok(said.some((m) => /nothing is stopped for temp files at a look: Error$/.test(m)));
});

test('J15 a job that fills the folder is asked to end also at a look at which another job of its session was ended for its processes', { skip }, async (t) => {
  const temp = folder('t'), dir = folder('d'), root = folder('p'), a = await hand(t), h = await hand(t), k = await hand(t), k2 = await hand(t), pids = path.join(root, 'docs/devteam/run/agent/pids'), own = B.tempFolder(temp, B.id('worker', root, 'kit-1-a')), runs = [];
  fs.mkdirSync(own, { recursive: true }); fs.mkdirSync(pids, { recursive: true }); fs.writeFileSync(path.join(pids, `kit-1-a.${a.pid}.${a.start}`), ''); fs.writeFileSync(path.join(dir, 'bounds.json'), JSON.stringify({ v: 1, processes: 2, temp: 50 * MB }));
  const env = { HOME: root, ROLE: 'worker', TICKET: 'kit-1-a' }, row = (x, ppid, sid, words) => ({ pid: x.pid, ppid, sid, start: x.start, words, env, cwd: '/', memory: 1 }), e = { processes: 1, bytes: 1 };
  const w = W.start(() => {}, async () => [{ root, name: 'p' }], { dir, every: 30, temp, tmp: folder('m'), stop: { track() {}, wake() {}, run: async (at, groups, { ask }) => { runs.push([ask, [...groups.values()].flat().flatMap((g) => g.pids.map((p) => p.pid))]); return new Map([...groups.keys()].map((id) => [id, e])); } }, tell: { add() {}, once() {}, look: async () => {} }, read: async () => [row(a, 1, 1, ['claude']), row(h, a.pid, h.pid, ['node', 'x']), row(k, a.pid, k.pid, ['node', 'y']), row(k2, k.pid, k.pid, ['node', 'z'])] }); t.after(() => w.stop());
  await wait(200); await h.tell('write', path.join(own, 'big'), 80); await until(() => runs.some(([ask]) => ask), 'the one that fills the folder is asked'); const i = runs.findIndex(([ask]) => ask);
  assert.deepEqual(runs.slice(i - 1, i + 1), [[false, [k.pid, k2.pid]], [true, [h.pid]]]);
});
test('J14 one that was ended for its processes a moment ago, and has its file open still, is not stopped once more at that look', { skip }, async (t) => {
  const temp = folder('t'), dir = folder('d'), root = folder('p'), a = await hand(t), h = await hand(t), pids = path.join(root, 'docs/devteam/run/agent/pids'), own = B.tempFolder(temp, B.id('worker', root, 'kit-1-a')), asks = [], set = (processes) => fs.writeFileSync(path.join(dir, 'bounds.json'), JSON.stringify({ v: 1, processes, temp: 50 * MB }));
  fs.mkdirSync(own, { recursive: true }); fs.mkdirSync(pids, { recursive: true }); fs.writeFileSync(path.join(pids, `kit-1-a.${a.pid}.${a.start}`), ''); set(1);
  const env = { HOME: root, ROLE: 'worker', TICKET: 'kit-1-a' }, row = (x, ppid, sid, words) => ({ pid: x.pid, ppid, sid, start: x.start, words, env, cwd: '/', memory: 1 }), e = { processes: 1, bytes: 1 };
  const w = W.start(() => {}, async () => [{ root, name: 'p' }], { dir, every: 30, temp, tmp: folder('m'), stop: { track() {}, wake() {}, run: async (at, groups, { ask }) => { asks.push(ask); return new Map([...groups.keys()].map((id) => [id, e])); } }, tell: { add() {}, once() {}, look: async () => {} }, read: async () => [row(a, 1, 1, ['claude']), row(h, a.pid, h.pid, ['node', 'x'])] }); t.after(() => w.stop());
  await wait(200); await h.tell('write', path.join(own, 'big'), 80); const n = asks.length; await until(() => asks.length > n + 8, 'looks with a stop for processes'); assert.ok(!asks.includes(true), 'asked to end, though it was ended at that look');
  set(1000); await until(() => asks.includes(true), 'it is stopped for its temp files when nothing else stopped it');
});
test('J16 a stop for temp files is told also when one for processes was told just before, and the folder had been told of as over', { skip }, async (t) => {
  const p = await place(t); fill(path.join(p.own, 'old'), 90); const w = p.watch({ temp: 80 * MB }); await until(() => w.told.length === 1, 'the folder is told of');
  await p.a.start('many', ['/bin/sh', '-c', 'for i in $(seq 40); do sleep 300 & done; wait']); await until(() => p.b.jobs('many').length === 41, 'they run'); w.bounds({ processes: 30, temp: 80 * MB }); await until(() => w.told.length === 2, 'the stop for processes is told');
  w.bounds({ processes: 1000, temp: 80 * MB }); await p.a.start('fills', WRITES(path.join(p.own, 'new'), 60)); await until(() => w.lines().length === 2, 'a stop for temp files'); await until(() => w.told.length === 3, 'that is told too');
  assert.deepEqual(w.lines().map((l) => l.over), ['processes', 'temp']); assert.match(w.told[2][1], /^stopped a job of worker kit-1-a: .* of temp files/);
});
test('J17 after a stop for temp files what is still there is not stopped once more for the same bytes', { skip }, async (t) => {
  const temp = folder('t'), dir = folder('d'), root = folder('p'), a = await hand(t), h = await hand(t), pids = path.join(root, 'docs/devteam/run/agent/pids'), own = B.tempFolder(temp, B.id('worker', root, 'kit-1-a')); let asked = 0, looks = 0;
  fs.mkdirSync(own, { recursive: true }); fs.mkdirSync(pids, { recursive: true }); fs.writeFileSync(path.join(pids, `kit-1-a.${a.pid}.${a.start}`), ''); fs.writeFileSync(path.join(dir, 'bounds.json'), JSON.stringify({ v: 1, processes: 1000, temp: 50 * MB }));
  const env = { HOME: root, ROLE: 'worker', TICKET: 'kit-1-a' }, row = (x, ppid, sid, words) => ({ pid: x.pid, ppid, sid, start: x.start, words, env, cwd: '/', memory: 1 });
  const w = W.start(() => {}, async () => [{ root, name: 'p' }], { dir, every: 30, temp, tmp: folder('m'), stop: { track() {}, wake() {}, run: async (at, groups) => { asked++; return new Map([...groups.keys()].map((id) => [id, { processes: 1, bytes: 1 }])); } }, tell: { add() {}, once() {}, look: async () => {} }, read: async () => { looks++; return [row(a, 1, 1, ['claude']), row(h, a.pid, h.pid, ['node', 'x'])]; } }); t.after(() => w.stop());
  await wait(200); await h.tell('write', path.join(own, 'big'), 80); await until(() => asked, 'it is stopped'); const n = looks; await until(() => looks > n + 12, 'twelve looks more'); assert.ok(asked <= 2, `${asked} times`);
});
test('J18 a stop for processes is told also when one for temp files was told just before', { skip }, async (t) => {
  const p = await place(t), w = p.watch({ processes: 1000, temp: 50 * MB }); await looked(w); await p.a.start('fills', WRITES(path.join(p.own, 'new'), 90)); await until(() => w.told.length === 1, 'the stop for temp files is told');
  await p.a.start('many', ['/bin/sh', '-c', 'for i in $(seq 40); do sleep 300 & done; wait']); await until(() => p.b.jobs('many').length === 41, 'they run'); w.bounds({ processes: 30, temp: 50 * MB }); await until(() => w.lines().length === 2, 'a stop for processes'); await until(() => w.told.length === 2, 'that is told too');
  assert.deepEqual(w.lines().map((l) => l.over), ['temp', 'processes']); assert.match(w.told[1][1], /^stopped a job of worker kit-1-a: \d+ processes/);
});
test('J19 a stop for processes just after one for memory is written and not told once more', { skip }, async (t) => {
  const p = await place(t), w = p.watch({ processes: 1000, memory: 250 * MB }); await looked(w); await p.a.start('big', [process.execPath, '-e', 'const b = Buffer.alloc(300e6, 1); setInterval(() => b.length, 1000)']); await until(() => w.told.length === 1, 'the stop for memory is told');
  await p.a.start('many', ['/bin/sh', '-c', 'for i in $(seq 40); do sleep 300 & done; wait']); await until(() => p.b.jobs('many').length === 41, 'they run'); w.bounds({ processes: 30, memory: 1000 * MB }); await until(() => w.lines().length === 2, 'a stop for processes'); await looked(w, 4);
  assert.deepEqual(w.lines().map((l) => l.over), ['memory', 'processes']); assert.equal(w.told.length, 1, JSON.stringify(w.told));
});
test('L1 a stop for temp files counts as the report that the folder is over, also for the next hub, and a later stop is told', async () => {
  const file = path.join(folder('l'), 'tell.json'), got = [], clock = { t: 0 }, start = () => boundsTell.start(() => {}, { file, clock: () => clock.t, send: async (r, x) => { got.push(x); return true; } }), r = { root: '/p' }, go = async (w) => { clock.t += 60000; await w.look([r]); };
  const w = start(); w.add('/p', 'stop one', 'k temp'); w.once('/p', 'k temp', 'is over'); await go(w); assert.deepEqual(got, ["The machine's hub: stop one"]);
  const v = start(); v.once('/p', 'k temp', 'is over'); await go(v); assert.equal(got.length, 1); v.add('/p', 'stop two', 'k temp'); await go(v); assert.equal(got.length, 2); v.once('/p', 'k tmp', 'the other is over'); await go(v); assert.equal(got.length, 3);
});
test('L2 the words name the place without its path', () => {
  const s = { session: '0a1b2c3d', kind: 'planner', name: 'bad-run' }, o = { used: 13 * 2 ** 30, bound: 12 * 2 ** 30 };
  assert.equal(boundsTell.text(s, { ...o, over: 'temp' }, 3, { count: 2, of: 3 }), 'stopped a job of planner bad-run: 13 GB of temp files in dt/0a1b2c3d under the temp folder, bound 12 GB (3 ended). Its files are untouched. Stop 2 of 3 in 6 hours.');
  assert.equal(boundsTell.text(s, { ...o, over: 'tmp', why: 'old' }), 'planner bad-run is over its bound and nothing was stopped: 13 GB of files in /tmp, bound 12 GB. No job that runs now is known to have put them there.');
});
test('D1 the defaults: 12 GB of temp files, 512 MB in /tmp', () => { const b = B.bounds(null, {}); assert.deepEqual([b.temp, b.tmp], [12 * 2 ** 30, 512 * MB]); });
