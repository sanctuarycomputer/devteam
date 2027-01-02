// The watch (kit-2205, boundsWatch in lib/hub/bounds.mjs): the machine's hub counts each session's processes and private
// memory every 2 seconds, keeps each one's peak of the hour and has what is over its bound stopped. How that is done is in
// session-bounds.stop.test.mjs: nothing is signalled here, as DEVTEAM_TEST is set, or a stand-in is asked to stop.
//   W1 to W3    a real hub over this machine's /proc, with projects and processes of the test's own
//   P1 to P8    the hour's peaks, their file and what goes from it
//   K1, K2      the last look on disk
//   L1 to L7    when it looks, and how often
//   D1 and on   what is to be stopped, its lines, and who is told
//   T1 to T4    a table with a process id twice; an agent that isn't in the table; what the last look knew
//   R1 to R9    how /proc is read
//   M1          memoryBase, which owner and list ask of every process: made faster, with the same answers
// Ports: +2 and +3, a hub each; +50..74, their scan block, has nothing on it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PORTS, kit } from './lib/kit.mjs';
import * as boundsFile from '../docs/devteam/scripts/lib/hub/bounds.mjs';
import * as memory from '../docs/devteam/scripts/lib/hub/memory.mjs';
import { agentRecord } from '../docs/devteam/scripts/lib/sessions.mjs';

const { sessionBounds: B } = boundsFile;
const W = () => { assert.ok(boundsFile.boundsWatch, 'lib/hub/bounds.mjs has no boundsWatch'); return boundsFile.boundsWatch; };
const PROC = fs.existsSync('/proc/self/stat');
process.env.DEVTEAM_TEST = '1';
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-watch-'));
after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
let made = 0;
const folder = (name) => { const d = path.join(scratch, `${name}-${++made}`); fs.mkdirSync(d, { recursive: true }); return d; };
const MB = 2 ** 20, HOUR = 3600000, DAY = 86400000;
const T0 = Date.parse('2026-12-31T10:20:00Z');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// a wait that ends by itself, so that what is missing is named and not the test's time limit
const until = async (f, what, ms = 45000) => { for (const end = performance.now() + ms; ;) { const v = await f(); if (v) return v; if (performance.now() > end) assert.fail(`timed out waiting for ${what}`); await wait(20); } };
const text = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const lines = (dir) => B.read(text(path.join(dir, 'bounds.jsonl'))).lines;
const lookOf = (dir) => { const t = text(path.join(dir, 'bounds-look.json')); return t ? JSON.parse(t) : null; };

// ----- a watch in this process, over a made-up table and a clock that the test sets -----
const root = folder('alpha'), roots = [{ root, name: 'alpha' }];
const env = (id) => ({ HOME: root, ROLE: 'worker', TICKET: id });
const p = (pid, ppid, words, more = {}) => ({ pid, ppid, sid: pid, start: pid, words: words.split(' '), env: {}, cwd: root, memory: MB, ...more });
// a worker's agent and its jobs, each [processes, MB each]: agent pid n, its jobs' under it. The agent is given as the kit's
// own hook does, a file in the project's run folder
const session = (n, id, jobs = []) => {
  const dir = path.join(root, 'docs', 'devteam', 'run', 'agent', 'pids');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}.${n}.${n}`), '');
  return [p(n, 1, 'claude', { env: env(id) }), ...jobs.flatMap(([count, mb], j) => { const top = n + 1000 * (j + 1); return Array.from({ length: count }, (_, i) => p(top + i, i ? top : n, 'node job.js', { env: env(id), sid: top, memory: mb * MB })); })];
};
const watch = (t, { table = () => [], clock = { t: T0 }, dir = folder('machine'), bounds = null, scan = async () => roots, ...more } = {}) => {
  const said = [], looks = [];
  if (bounds) fs.writeFileSync(path.join(dir, 'bounds.json'), JSON.stringify({ v: 1, ...bounds }));
  const read = async () => { looks.push(performance.now()); return structuredClone(await table(looks.length)); };
  // the stand-in ends all that it is given
  const stop = { track() {}, wake() {}, run: async (look, groups) => new Map([...groups].map(([id, gs]) => [id, { processes: gs.reduce((n, g) => n + g.processes, 0), bytes: gs.reduce((n, g) => n + g.memory, 0) }])) }, tell = { add() {}, once() {}, look: async () => {} };
  const w = W().start((m) => { if (!said.includes(m)) said.push(m); }, scan, { stop, tell, dir, now: () => clock.t, read, every: 20, temp: path.join(scratch, 'no-temp'), tmp: path.join(scratch, 'no-tmp'), ...more });
  t.after(() => w.stop());
  const more1 = async (n = 2) => { const at = looks.length; await until(() => looks.length >= at + n, `${n} looks more`); };
  return { dir, clock, said, looks, more: more1, stop: w.stop };
};

// ----- a real hub -----
const HUB_WATCH = `const g = Number(process.argv[1]); const end = () => { try { process.kill(-g, 'SIGKILL'); } catch {} process.exit(0); };
process.stdin.on('end', end); process.stdin.on('close', end); process.stdin.on('error', end); process.stdin.resume();`;
const clean = (more) => { const e = { ...process.env, ...more }; for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_THREAD', 'DEVTEAM_RECURRING', 'DEVTEAM_RUN', 'DEVTEAM_IMAGE_HUB', 'TMUX', 'TMUX_PANE']) if (!(k in more)) delete e[k]; if (!('DEVTEAM_HOME' in more)) delete e.DEVTEAM_HOME; return e; };
// what is started here ends with this process, however that ends: a watcher holds a pipe from it
const start = (t, args, opts) => {
  const c = spawn(process.execPath, args, { detached: true, stdio: ['ignore', 'pipe', 'pipe'], ...opts });
  const w = spawn(process.execPath, ['-e', HUB_WATCH, String(c.pid)], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] });
  w.on('error', () => {}); w.stdin.on('error', () => {}); w.unref(); w.stdin.unref();
  let out = '';
  c.stdout?.on('data', (b) => { out += b; }); c.stderr?.on('data', (b) => { out += b; });
  const stop = () => new Promise((r) => { try { w.kill('SIGKILL'); } catch {} const kill = () => { try { process.kill(-c.pid, 'SIGKILL'); } catch {} }; if (c.exitCode !== null || c.signalCode !== null) { kill(); return r(); } c.once('exit', () => r()); kill(); });
  t.after(stop);
  return { c, out: () => out, stop };
};
const answers = (port) => new Promise((r) => { const q = http.get({ host: '127.0.0.1', port, path: '/instances.json', timeout: 5000 }, (s) => { s.resume(); r(true); }); q.on('error', () => r(false)); q.on('timeout', () => { q.destroy(); r(false); }); });
const hub = async (t, { home = folder('home'), port, projects = [], proc = '/proc', listens = true }) => {
  const reg = path.join(home, '.devteam', `repos-${port}`), dir = path.join(home, '.devteam', `machine-${port}`);
  fs.mkdirSync(reg, { recursive: true }); fs.mkdirSync(dir, { recursive: true });
  projects.forEach((r, i) => fs.writeFileSync(path.join(reg, `r${i}.json`), JSON.stringify({ root: r, at: new Date().toISOString() })));
  const e = clean({ HOME: home, DEVTEAM_HUB_PORT: String(port), DEVTEAM_PORT_BASE: String(PORTS + 50), DEVTEAM_MEMORY_RECORD: 'on', DEVTEAM_BOX_HEALTH: 'off', DEVTEAM_TEST: '1', DEVTEAM_HUB_RETRY_MS: '300', DEVTEAM_PROC: proc });
  const h = start(t, [path.join(kit, 'scripts', 'devteam.mjs'), 'hub'], { cwd: home, env: e });
  if (listens) await until(async () => (await answers(port)) || h.c.exitCode !== null, `the hub on ${port}`);
  assert.equal(h.c.exitCode, null, h.out());
  return { ...h, home, port, dir };
};
// a session's stand-in agent: node that holds `mb` and starts `kids` children that hold as much; it says when all are up
const AGENT = `const [kids, mb] = process.argv.slice(1).map(Number); const b = Buffer.alloc(mb * 2 ** 20, 1); let up = 0;
if (!kids) { console.log('up'); } for (let i = 0; i < kids; i++) { const c = require('child_process').spawn(process.execPath, ['-e', 'const b = Buffer.alloc(' + mb + ' * 2 ** 20, 1); console.log("up"); setInterval(() => b[0], 1e6)'], { stdio: ['ignore', 'pipe', 'ignore'] }); c.stdout.once('data', () => { if (++up === kids) console.log('up'); }); } setInterval(() => b[0], 1e6);`;
const agent = async (t, project, id, kids, mb) => {
  const a = start(t, ['-e', AGENT, String(kids), String(mb)], { cwd: project, env: clean({ DEVTEAM_HOME: project, DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id }) });
  await until(() => a.out().includes('up') || a.c.exitCode !== null, `${id} is up`);
  assert.equal(a.c.exitCode, null, a.out());
  const pids = path.join(project, 'docs', 'devteam', 'run', 'agent', 'pids'), stat = text(`/proc/${a.c.pid}/stat`);
  fs.mkdirSync(pids, { recursive: true });
  fs.writeFileSync(path.join(pids, `${id}.${a.c.pid}.${stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]}`), '');
  return a;
};
// what /proc says of a process and all under it, read here in another way than the watch's: [processes, private bytes]
const says = (pid) => {
  const all = fs.readdirSync('/proc').filter((n) => /^\d+$/.test(n)).map((n) => [Number(n), Number(/^PPid:\s+(\d+)/m.exec(text(`/proc/${n}/status`))?.[1])]);
  const tree = [pid]; for (const x of tree) tree.push(...all.filter(([, up]) => up === x).map(([n]) => n));
  const kb = (t, k) => Number(new RegExp(`^${k}:\\s+(\\d+)`, 'm').exec(t)?.[1] ?? 0);
  return [tree.length, tree.reduce((s, n) => s + kb(text(`/proc/${n}/status`), 'RssAnon') * 1024, 0)];
};
const near = (got, want, what) => assert.ok(Math.abs(got - want) <= 0.1 * want, `${what}: ${got} is within 10% of ${want}`);

test('W1 a real hub counts the sessions of two projects as /proc does, and in a test that names no process it signals nothing', { skip: PROC ? false : 'needs /proc' }, async (t) => {
  W();
  const a = folder('one'), b = folder('two');
  const big = await agent(t, a, 'kit-1-big', 5, 40), small = await agent(t, b, 'kit-2-small', 1, 60);
  const home = folder('home'), dir = path.join(home, '.devteam', `machine-${PORTS + 2}`);
  fs.mkdirSync(dir, { recursive: true });
  // far over every bound: 5 processes and 200 MB of jobs, for 2 and 50 MB
  fs.writeFileSync(path.join(dir, 'bounds.json'), JSON.stringify({ v: 1, processes: 2, memory: 50 * MB }));
  const h = await hub(t, { home, port: PORTS + 2, projects: [a, b] });
  const of = (name) => lookOf(dir)?.sessions.find((s) => s.name === name);
  await until(() => of('kit-1-big') && of('kit-2-small'), 'both sessions in the last look');
  for (const [x, name, project] of [[big, 'kit-1-big', path.basename(a)], [small, 'kit-2-small', path.basename(b)]]) {
    const [n, bytes] = says(x.c.pid), s = of(name);
    assert.deepEqual([s.kind, s.project], ['worker', project]);
    near(s.processes, n, `${name}, processes`); near(s.memory, bytes, `${name}, memory`);
  }
  // looks later all of it runs, and nothing was sent a signal that it could have outlived either
  const at = lookOf(dir).at;
  await until(() => lookOf(dir).at !== at, 'a later look');
  assert.deepEqual([says(big.c.pid)[0], says(small.c.pid)[0]], [6, 2], 'every process is still there');
  assert.deepEqual(lines(dir).filter((l) => l.type === 'stop'), [], 'no line of a stop that ended nothing');
  // a second hub on this machine finds the port taken: it answers nothing and watches nothing
  // (its /proc isn't there, which a watch says at its first look)
  const second = await hub(t, { home, port: PORTS + 2, projects: [a, b], proc: path.join(scratch, 'nowhere'), listens: false }), none = () => second.out().includes('no process can be read here');
  const was = fs.statSync(path.join(dir, 'bounds-look.json')).ino;
  await until(() => fs.statSync(path.join(dir, 'bounds-look.json')).ino !== was, 'the first hub goes on');
  assert.equal(none(), false, 'no watch without the port');
  await h.stop();
  // the second takes the port now, and only so the watch
  await until(async () => (await answers(PORTS + 2)) || second.c.exitCode !== null, 'the second hub has the port');
  assert.equal(second.c.exitCode, null, second.out());
  await until(none, 'the second hub watches once it is the hub');
});

test('W2 with no /proc the hub says once that nothing is enforced here, and runs on', async (t) => {
  W();
  const h = await hub(t, { port: PORTS + 3, proc: path.join(scratch, 'nowhere') });
  await until(() => /no bound is enforced/.test(h.out()), 'the hub says so');
  await wait(2500);
  assert.equal(h.out().split('no bound is enforced').length, 2, 'once');
  assert.equal(await answers(PORTS + 3), true, 'the hub runs on');
  assert.equal(fs.existsSync(path.join(h.dir, 'bounds-look.json')), false, 'nothing was looked at');
});

test('W3 the recorder starts one watch when the hub listens, and its stop is the watch\'s', async (t) => {
  const had = { ...process.env }, real = W().start, calls = [];
  t.after(() => { boundsFile.boundsWatch.start = real; process.env = had; });
  process.env.DEVTEAM_MEMORY_RECORD = 'on'; process.env.DEVTEAM_PROC = path.join(scratch, 'nowhere'); process.env.HOME = folder('home');
  boundsFile.boundsWatch.start = (say, scan) => { calls.push('start'); assert.equal(typeof say, 'function'); assert.equal(typeof scan, 'function'); return { stop: () => calls.push('stop') }; };
  const made = memory.memoryRecorder(() => {}, async () => []);
  assert.deepEqual(calls, [], 'a hub that has no port yet, as a second one, never watches');
  made.start(); made.start();
  assert.deepEqual(calls, ['start']);
  made.stop();
  assert.deepEqual(calls, ['start', 'stop']);
  const second = memory.memoryRecorder(() => {}, async () => []);
  second.stop(); second.start();
  assert.deepEqual(calls, ['start', 'stop'], 'one that was stopped before it had the port starts none');
});

test('L1 a stopped watch looks no more and writes no more', async (t) => {
  const w = watch(t, { table: () => session(100, 'kit-1-a') });
  await until(() => lookOf(w.dir), 'a look on disk');
  w.stop();
  await wait(100);
  const n = w.looks.length, was = text(path.join(w.dir, 'bounds-look.json'));
  w.clock.t += 2 * HOUR;
  await wait(400);
  assert.equal(w.looks.length, n); assert.equal(text(path.join(w.dir, 'bounds-look.json')), was);
  assert.deepEqual(lines(w.dir), []);
});

test('P1 each session has one line an hour, with the highest count and memory it had in it', async (t) => {
  let jobs = [[1, 10]];
  const w = watch(t, { table: () => [...session(100, 'kit-1-a', jobs), ...session(200, 'kit-2-b')] });
  await w.more();
  jobs = [[7, 10]]; await w.more();
  jobs = [[2, 300]]; await w.more();
  jobs = [[1, 1]]; await w.more();
  assert.deepEqual(lines(w.dir), [], 'nothing before the hour is over');
  w.clock.t = Date.parse('2026-12-31T11:00:01Z'); await w.more(3);
  w.clock.t = Date.parse('2026-12-31T11:59:59Z'); await w.more(3);
  await until(() => lines(w.dir).length >= 2, 'the hour\'s lines');
  const a = B.id('worker', root, 'kit-1-a'), b = B.id('worker', root, 'kit-2-b');
  const line = (session, name, processes, mem) => ({ v: 1, type: 'peak', at: '2026-12-31T10:00:00Z', session, kind: 'worker', project: 'alpha', name, processes, memory: mem * MB });
  assert.deepEqual(lines(w.dir), [line(a, 'kit-1-a', 8, 601), line(b, 'kit-2-b', 1, 1)]);
  // the next hour's are its own
  w.clock.t = Date.parse('2026-12-31T12:00:00Z'); await w.more(3);
  await until(() => lines(w.dir).length >= 4, 'the next hour\'s lines');
  assert.deepEqual(lines(w.dir).slice(2).map((l) => [l.at, l.processes]), [['2026-12-31T11:00:00Z', 2], ['2026-12-31T11:00:00Z', 1]]);
  // a clock set back writes no hour again
  w.clock.t = Date.parse('2026-12-31T11:30:00Z'); await w.more(3);
  w.clock.t = Date.parse('2026-12-31T12:10:00Z'); await w.more(3);
  assert.equal(lines(w.dir).length, 4);
});

test('P2 a hub that starts again goes on with the hour, or writes the one that ended while it was down, once', async (t) => {
  const dir = folder('machine');
  const one = watch(t, { dir, table: () => session(100, 'kit-1-a', [[9, 1]]) });
  await until(() => lookOf(dir)?.peaks[0]?.processes === 10, 'the peak on disk');
  one.stop(); await wait(100);
  const two = watch(t, { dir, table: () => session(100, 'kit-1-a') });
  await until(() => lookOf(dir).before, 'the look from before the restart');
  assert.deepEqual(lookOf(dir).before, { at: '2026-12-31T10:20:00.000Z', sessions: [{ session: B.id('worker', root, 'kit-1-a'), share: 10 / 800 }] });
  await two.more();
  two.clock.t += HOUR; await two.more(3);
  await until(() => lines(dir).length, 'the hour\'s line');
  assert.deepEqual(lines(dir).map((l) => [l.at, l.processes]), [['2026-12-31T10:00:00Z', 10]], 'the peak from before the restart');
  await until(() => lookOf(dir).hour === '2026-12-31T11:00:00Z', 'the new hour on disk');
  two.stop(); await wait(100);
  // down past the hour's end; and killed between the append and the next look on disk: the line is there already
  const before = text(path.join(dir, 'bounds-look.json'));
  const three = watch(t, { dir, clock: { t: T0 + 3 * HOUR }, table: () => [] });
  await until(() => lines(dir).length === 2, 'the hour that ended while no hub ran');
  assert.deepEqual([lines(dir)[1].at, lines(dir)[1].processes], ['2026-12-31T11:00:00Z', 1]);
  await three.more(); three.stop(); await wait(100);
  fs.writeFileSync(path.join(dir, 'bounds-look.json'), before);
  const four = watch(t, { dir, clock: { t: T0 + 3 * HOUR }, table: () => [] });
  await four.more(5);
  assert.equal(lines(dir).length, 2, 'not written twice');
  assert.deepEqual([one, two, three, four].flatMap((w) => w.said), []);
});

test('P7 when bounds.jsonl can\'t be read, a hub that starts again still goes on with the hour', async (t) => {
  const dir = folder('machine'), one = watch(t, { dir, table: () => session(100, 'kit-1-a', [[9, 1]]) });
  await until(() => lookOf(dir)?.peaks[0]?.processes === 10, 'the peak on disk'); one.stop(); await wait(100);
  // a folder in its place
  fs.mkdirSync(path.join(dir, 'bounds.jsonl'));
  const two = watch(t, { dir, clock: { t: T0 + 20000 }, table: () => session(100, 'kit-1-a') });
  await until(() => lookOf(dir).at !== '2026-12-31T10:20:00.000Z', 'its own look');
  assert.equal(lookOf(dir).peaks[0].processes, 10); assert.equal(lookOf(dir).before.at, '2026-12-31T10:20:00.000Z');
  assert.ok(two.said.length, 'it is said'); two.stop(); await wait(100);
  // an hour that is over is not written then, as nobody can know if it was: not later either, when the file is well again
  const three = watch(t, { dir, clock: { t: T0 + 2 * HOUR } });
  await three.more(3); fs.rmdirSync(path.join(dir, 'bounds.jsonl')); await three.more(5); await wait(100);
  assert.deepEqual(lines(dir), []);
});

test('P3 lines over 30 days old go at the start and each day after, but a held session\'s; torn ones go and spoil no other', async (t) => {
  const dir = folder('machine'), iso = (ms) => new Date(ms).toISOString();
  const peak = (at, id, kind = 'worker') => JSON.stringify({ v: 1, type: 'peak', at: iso(at), session: id, kind, processes: 1, memory: 1 });
  const stop = (at, id, more = {}) => JSON.stringify({ v: 1, type: 'stop', at: iso(at), session: id, kind: 'worker', over: 'memory', used: 2, bound: 1, processes: 1, bytes: 1, ...more });
  const old = T0 - 31 * DAY, held = 'aaaaaaaa', free = 'bbbbbbbb', dry = 'cccccccc', sup = 'dddddddd';
  const of = (id, more) => [stop(old, id, more), stop(old + HOUR, id, more), stop(old + 2 * HOUR, id, more)];
  const keep = [...of(held), peak(old, held), peak(T0 - 30 * DAY + HOUR, free), JSON.stringify({ v: 2, type: 'later', at: iso(T0 - DAY) })];
  const go = [peak(old, free), stop(old, free), ...of(dry, { dry: true }), ...of(sup, { kind: 'supervisor' }), '{"v":1,"type":"pe', 'null', JSON.stringify({ v: 1, type: 'peak', session: free })];
  fs.writeFileSync(path.join(dir, 'bounds.jsonl'), [go[0], keep[0], '{"torn":', ...go.slice(1, 5), ...keep.slice(1), ...go.slice(5)].join('\n'));
  // turned off, the bounds hold nobody for now; the hold is there again when they are turned on, so its lines stay
  const w = watch(t, { dir, bounds: { off: true } });
  await until(() => text(path.join(dir, 'bounds.jsonl')) === `${keep.join('\n')}\n`, 'only what is to be kept');
  assert.equal(B.held({ id: held, kind: 'worker' }, { stops: lines(dir), now: T0 }).held, true, 'still held');
  w.clock.t += DAY; await w.more(3);
  await until(() => lines(dir).every((l) => l.session !== free), 'the next day\'s trim');
  assert.equal(lines(dir).filter((l) => l.session === held).length, 4);
  // a torn end spoils only itself
  fs.appendFileSync(path.join(dir, 'bounds.jsonl'), '{"v":1,"type":"stop","at":"2026');
  const next = watch(t, { dir, clock: { t: T0 + DAY }, table: () => session(100, 'kit-1-a') });
  w.stop(); await next.more(); next.clock.t += HOUR; await next.more(3);
  await until(() => lines(dir).some((l) => l.name === 'kit-1-a'), 'the next line, whole');
});

test('P4 what is written holds names, counts and sizes, and nothing of a command line, an environment or a path', async (t) => {
  const secret = 'S3CRET', dir = folder('machine');
  const marks = `77:2026-12-31T10:00:00.000Z:${secret} check`;
  const w = watch(t, { dir, bounds: { processes: 1 }, table: () => [...session(100, 'kit-1-a', [[3, 1]]), p(77, 1, 'node /x/devteam.mjs recurring'), p(300, 77, `node ${secret}`, { env: { RECURRING: marks, HOME: root }, cwd: `/x/${secret}` })] });
  await until(() => lookOf(dir)?.sessions.length === 2, 'both on disk');
  w.clock.t += HOUR; await w.more(3);
  await until(() => lines(dir).length >= 3, 'the lines');
  const all = text(path.join(dir, 'bounds.jsonl')) + text(path.join(dir, 'bounds-look.json')) + w.said.join('\n');
  for (const x of [secret, root, 'job.js', 'claude']) assert.equal(all.includes(x), false, `${x} is in what was written`);
  assert.deepEqual(Object.keys(lookOf(dir).sessions[0]), ['session', 'kind', 'project', 'name', 'processes', 'memory', 'unproven', 'share']);
});

test('P5 a file that can\'t be written is said once, and the looks go on', async (t) => {
  const dir = folder('machine'), w = watch(t, { dir, table: () => session(100, 'kit-1-a') });
  await until(() => lookOf(dir), 'a look on disk'); await w.more(2); assert.deepEqual(w.said, []);
  // from here a file is where the folder was: what was read at the start was well, and only a write can fail
  fs.renameSync(dir, `${dir}-away`); fs.writeFileSync(dir, '');
  w.clock.t += HOUR; await w.more(4);
  await until(() => w.said.length, 'it is said'); await wait(100);
  const n = w.said.length; w.clock.t += HOUR; await w.more(4);
  assert.equal(w.said.length, n, w.said.join('\n'));
});

test('P8 a stop that breaks off is said, and the peaks of the hour that ended are written all the same', async (t) => {
  const w = watch(t, { bounds: { processes: 3 }, table: () => session(100, 'kit-1-a', [[4, 1]]), stop: { track() {}, wake() {}, run: async () => { throw new Error('off'); } } });
  await w.more(3); w.clock.t += HOUR; await w.more(3);
  await until(() => lines(w.dir).length, 'the hour that ended'); assert.deepEqual(lines(w.dir).map((l) => [l.type, l.processes]), [['peak', 5]]); assert.deepEqual(w.said, ['the watch: a stop broke off: Error']);
});

test('P6 an hour whose lines could not be written is written when they can be, once', async (t) => {
  const dir = folder('machine'), file = path.join(dir, 'bounds.jsonl');
  // a folder in its place: no append can work
  fs.mkdirSync(file);
  const w = watch(t, { dir, table: () => session(100, 'kit-1-a', [[4, 1]]) });
  await w.more(3); w.clock.t += HOUR; await w.more(3);
  await until(() => w.said.length, 'it is said');
  fs.rmdirSync(file);
  await until(() => lines(dir).length, 'the hour that was owed'); await w.more(4);
  assert.deepEqual(lines(dir).map((l) => [l.at, l.processes]), [['2026-12-31T10:00:00Z', 5]]);
});

test('K1 the last look on disk is never over 10 seconds old, and has every session\'s totals', async (t) => {
  // the clock runs with the looks: 2 seconds, 5 seconds, or 4 that a slow look took. It is some 200 times too fast for a
  // disk, so a look here waits for the write before it
  const real = W().replace; t.after(() => { boundsFile.boundsWatch.replace = real; });
  for (const step of [2000, 5000, 4000]) {
    const clock = { t: T0 }, dir = folder('machine'), at = [];
    let writing = null;
    boundsFile.boundsWatch.replace = (f, body) => { const done = real(f, body); if (f.startsWith(dir)) { at.push(Date.parse(JSON.parse(body).at)); writing = done; } return done; };
    const w = watch(t, { dir, clock, table: async (n) => { clock.t = T0 + n * step; if (n > 1) { await until(() => !!writing, 'the first write'); await writing; } await wait(5); return [...session(100, 'kit-1-a', [[2, 5]]), ...session(200, 'kit-2-b')]; } });
    await until(() => w.looks.length > 25, 'looks');
    w.stop(); await wait(100);
    // one on disk is the last until the look that replaces it is there
    const gaps = at.slice(1).map((x, i) => x - at[i]);
    assert.ok(gaps.length >= 5 && Math.max(...gaps) <= 7000, `at ${step / 1000} s a look: ${gaps.join(' ')}`);
    const l = lookOf(dir);
    assert.deepEqual(l.sessions.map(({ kind, project, name, processes, memory: m, unproven }) => [kind, project, name, processes, m, unproven]), [['worker', 'alpha', 'kit-1-a', 3, 11 * MB, { processes: 0, memory: 0 }], ['worker', 'alpha', 'kit-2-b', 1, MB, { processes: 0, memory: 0 }]]);
    assert.equal(l.sessions[0].share, 3 / 800);
  }
});

test('K2 killed at any moment, the hub leaves a last look that is whole', async (t) => {
  W();
  const dir = folder('machine'), file = path.join(dir, 'bounds-look.json');
  // a watch that does little but write it, with 3,000 sessions, so that most kills fall into a write
  const src = `const M = await import(${JSON.stringify(new URL('../docs/devteam/scripts/lib/hub/bounds.mjs', import.meta.url).href)}); const W = M.boundsWatch; W.SAVED_MS = 0;
const procs = Array.from({ length: 3000 }, (_, i) => ({ pid: i + 10, ppid: 1, sid: 1, start: 5, words: ['node'], env: { ROLE: 'worker', TICKET: 'kit-' + i, HOME: '/r' }, cwd: '/r', memory: 1 }));
W.start(console.log, async () => [{ root: '/r', name: 'r' }], { dir: ${JSON.stringify(dir)}, every: 0, read: async () => procs });
// the watch holds no process open; a hub's own server does
setInterval(() => {}, 1000);`;
  // for certain: the third write stops half way, and there it is killed
  const half = `import fs from 'node:fs'; const real = fs.promises.writeFile; let n = 0;
fs.promises.writeFile = async (f, b, ...a) => { if (++n < 3) return real(f, b, ...a); await real(f, b.slice(0, b.length >> 1)); console.log('half'); await new Promise(() => {}); };
${src}`;
  const h = start(t, ['--input-type=module', '-e', half], { env: clean({ HOME: folder('home') }) });
  await until(() => h.out().includes('half'), 'half a write'); await h.stop();
  assert.equal(lookOf(dir).sessions.length, 3000, 'killed half way');
  let torn = 0;
  for (let i = 0; i < 2; i++) {
    const c = start(t, ['--input-type=module', '-e', src], { env: clean({ HOME: folder('home') }) });
    const was = fs.existsSync(file) ? fs.statSync(file).ino : 0;
    await until(() => fs.existsSync(file) && fs.statSync(file).ino !== was, 'it writes');
    await wait(7 * i);
    assert.equal(c.c.exitCode, null, 'it still runs when it is killed');
    await c.stop();
    assert.equal(lookOf(dir).sessions.length, 3000, `kill ${i + 1}`);
    if (fs.existsSync(`${file}.tmp`)) torn++;
  }
  t.diagnostic(`${torn} of 2 kills fell into a write`);
});

test('L2 looks never overlap, and a slow one is followed by one look and not a burst', async (t) => {
  let running = 0, most = 0, slow = 0;
  const w = watch(t, { every: 600, table: async (n) => { most = Math.max(most, ++running); if (n === 3) { slow = performance.now(); await wait(1500); slow = performance.now(); } running--; return []; } });
  await until(() => w.looks.length >= 8, 'looks');
  assert.equal(most, 1, 'one at a time');
  assert.ok(w.looks[3] - slow < 500, `the next one at once: ${w.looks[3] - slow} ms`);
  for (const i of [4, 5, 6, 7]) assert.ok(w.looks[i] - w.looks[i - 1] >= 595, `a pace apart again: ${w.looks[i] - w.looks[i - 1]} ms`);
});

test('L3 a minute of looks over 50 ms of processor time makes it look every 5 seconds, said once; a minute under it, every 2 again', async (t) => {
  // Faster than real, with the slow pace far over what the work takes by the clock on a crowded machine. The slowed reader
  // works, as reading a crowded /proc does, a third of it after a wait; the last third is in the
  // judging, at the first question for a process's id
  let work = 66;
  const said = [], looks = [];
  const read = async (spent) => { looks.push(performance.now()); const used = () => { const u = process.cpuUsage(); return u.user + u.system; }, busy = () => { const c = used(); while (used() - c < work * 333); }; spent(busy); await spent(async () => { await wait(1); busy(); }); let asked = false; const row = p(5, 1, 'bash'); delete row.pid; return [Object.defineProperty(row, 'pid', { enumerable: true, get() { if (!asked) { asked = true; busy(); } return 5; } })]; };
  const s = W().start((m) => said.push(m), async () => [], { dir: folder('machine'), read, every: 80, slowEvery: 1000, paceMs: 1500 });
  t.after(() => s.stop());
  const gap = () => looks.at(-1) - looks.at(-2);
  await until(() => said.length, 'it says so');
  assert.match(said[0], /^the watch: a look takes \d+ ms of processor time, over 50: it looks every 1 seconds/);
  let n = looks.length; await until(() => looks.length >= n + 3, 'looks');
  assert.ok(gap() >= 990, `every 5 seconds: ${gap()}`);
  await wait(4000); assert.equal(said.length, 1, 'once');
  work = 1; await until(() => gap() < 500, 'every 2 again');
  work = 66; await until(() => gap() >= 990, 'and every 5');
  assert.equal(said.length, 1, 'said once for good');
  assert.deepEqual([W().EVERY_MS, W().SLOW_EVERY_MS, W().SLOW_MS, W().PACE_MS], [2000, 5000, 50, 60000]);
});

test('L4 a new project is known within a minute, and a scan that hangs holds up no later look', async (t) => {
  let scans = 0;
  const other = folder('beta');
  const was = W().ROOTS_MS; W().ROOTS_MS = 100; t.after(() => { boundsFile.boundsWatch.ROOTS_MS = was; });
  const w = watch(t, { scan: () => (++scans === 1 ? Promise.resolve(roots) : scans === 2 ? Promise.resolve([...roots, { root: other, name: 'beta' }]) : new Promise(() => {})), table: () => [p(100, 1, 'claude', { env: { ...env('kit-9-z'), HOME: other }, cwd: other })] });
  await w.more(); w.clock.t += HOUR; await w.more(3);
  await until(() => scans >= 3, 'a scan that hangs'); await w.more(3);
  w.clock.t += HOUR; await w.more(3);
  await until(() => lines(w.dir).some((l) => l.project === 'beta' && l.name === 'kit-9-z'), 'the new project\'s session');
});

test('L5 one listing of the processes that fails is said once and ends nothing', async (t) => {
  const w = watch(t, { table: (n) => (n > 2 && n < 6 ? null : session(100, 'kit-1-a')) });
  await until(() => w.looks.length > 9, 'the looks go on');
  assert.deepEqual(w.said, ['the watch: the processes could not be read at one look']);
  // the first one too, on a machine that has a /proc
  const proc = folder('proc'); fs.mkdirSync(path.join(proc, 'self'));
  const one = watch(t, { proc, table: (n) => (n === 1 ? null : session(100, 'kit-1-a')) });
  await until(() => lookOf(one.dir)?.sessions.length, 'a look after it');
  assert.deepEqual(one.said, ['the watch: the processes could not be read at one look']);
});

test('L6 a first scan that never answers is said after 5 seconds, and the looks begin', async (t) => {
  let answer = null;
  const was = W().FIRST_MS; assert.equal(was, 5000); W().FIRST_MS = 200; t.after(() => { boundsFile.boundsWatch.FIRST_MS = was; });
  const w = watch(t, { scan: () => new Promise((r) => { answer = r; }), table: () => session(100, 'kit-1-a') });
  await until(() => lookOf(w.dir), 'a look');
  assert.deepEqual(w.said, ['the watch: the projects are not known yet, so no session of theirs is counted until they are']);
  assert.deepEqual(lookOf(w.dir).sessions, []);
  answer(roots); await w.more(2); w.clock.t += 20000;
  await until(() => lookOf(w.dir).sessions.length, 'counted once it answers');
});

test('L7 what the reader holds open is let go when the watch stops, at once or after the look it is in', async (t) => {
  let ended = 0, answer = null, asked = 0;
  const go = (read) => { const s = W().start(() => {}, async () => [], { dir: folder('machine'), read: Object.assign(read, { end: () => { ended++; } }), every: 60000 }); t.after(() => s.stop()); return s; };
  const one = go(async () => { asked++; return [p(5, 1, 'bash')]; });
  await until(() => asked, 'a look'); await wait(300); assert.equal(ended, 0);
  one.stop(); assert.equal(ended, 1, 'between two looks');
  const two = go(() => new Promise((r) => { answer = r; }));
  await until(() => answer, 'a look that waits');
  two.stop(); assert.equal(ended, 1, 'not under a look');
  answer([p(5, 1, 'bash')]); await until(() => ended === 2, 'after it');
});

test('D1 of a session far over every bound the largest jobs are stopped, with one line a bound in 10 minutes', async (t) => {
  const jobs = [[3, 10], [30, 1], [2, 400]];
  const w = watch(t, { bounds: { processes: 10, memory: 100 * MB }, table: () => [...session(100, 'kit-1-a', jobs), ...session(200, 'kit-2-b', [[9, 1]])] });
  await until(() => lines(w.dir).length, 'its lines'); await w.more(3);
  const stop = (more) => ({ v: 1, type: 'stop', at: new Date(T0).toISOString(), session: B.id('worker', root, 'kit-1-a'), kind: 'worker', project: 'alpha', name: 'kit-1-a', ...more, processes: 32, bytes: 830 * MB });
  // the largest job by what is over, until it is under: 36 processes, the agent among them, less 30; 861 MB less 800
  assert.deepEqual(lines(w.dir), [stop({ over: 'processes', used: 36, bound: 10 }), stop({ over: 'memory', used: 861 * MB, bound: 100 * MB })]);
  assert.equal(B.held({ id: B.id('worker', root, 'kit-1-a'), kind: 'worker' }, { stops: lines(w.dir), now: T0 }).count, 1, 'both are one stop');
  w.clock.t += 9.9 * 60000; await w.more(3); assert.equal(lines(w.dir).length, 2);
  w.clock.t += 0.2 * 60000; await w.more(3);
  await until(() => lines(w.dir).length === 4, 'again after 10 minutes');
});

test('D5 a hub that starts again writes no stop twice in its 10 minutes', async (t) => {
  const dir = folder('machine'), bounds = { processes: 2 }, table = () => session(100, 'kit-1-a', [[5, 1]]), stops = () => lines(dir).filter((l) => l.type === 'stop').length;
  const one = watch(t, { dir, bounds, table }); await until(() => stops() === 1, 'the first'); one.stop(); await wait(100);
  const two = watch(t, { dir, bounds, table }); two.clock.t += 9 * 60000; await two.more(4); assert.equal(stops(), 1);
  two.clock.t += 2 * 60000; await until(() => stops() === 2, 'one more, 11 minutes after the first');
});

test('D2 what nobody may stop is counted and not stopped: an agent itself, what is unproven, an owner\'s, a supervisor\'s up to twice; nothing with the bounds off', async (t) => {
  const table = () => [
    ...session(100, 'kit-1-a').map((x) => ({ ...x, memory: 900 * MB })),
    // no agent given: all of it is unproven
    ...session(200, 'kit-2-b', [[30, 9]]).slice(1).map((x) => ({ ...x, ppid: 1 })),
    // under its bound with what is proven, and over it only with what isn't
    ...session(500, 'kit-5-e', [[8, 1]]), ...Array.from({ length: 30 }, (_, i) => p(551 + i, 1, 'node', { env: env('kit-5-e') })),
    p(300, 1, 'claude', { env: { ROLE: 'session', THREAD: 't-1', HOME: root } }), ...Array.from({ length: 30 }, (_, i) => p(301 + i, 300, 'node', { sid: 300 })),
    ...Array.from({ length: 15 }, (_, i) => p(401 + i, 400, 'node', { sid: 400 })), p(400, 1, 'claude', { env: { ROLE: 'supervisor' } }),
  ];
  const dir = path.join(root, 'docs', 'devteam', 'run', 'agent', 'pids');
  session(100, 'kit-1-a'); fs.writeFileSync(path.join(dir, 't-1.300.300'), ''); fs.writeFileSync(path.join(dir, 'supervisor.400.400'), '');
  const w = watch(t, { bounds: { processes: 10, memory: 100 * MB }, table });
  await until(() => lookOf(w.dir)?.sessions.length === 5, 'five sessions'); await w.more(3);
  assert.deepEqual(lines(w.dir), []);
  assert.deepEqual(lookOf(w.dir).sessions.map((s) => [s.kind, s.processes, s.unproven.processes]), [['worker', 1, 0], ['worker', 30, 30], ['worker', 39, 30], ['owner', 31, 30], ['supervisor', 16, 0]]);
  const off = watch(t, { bounds: { processes: 1, memory: MB, off: true }, table: () => session(100, 'kit-1-a', [[9, 9]]) });
  await until(() => lookOf(off.dir), 'a look'); await off.more(3);
  assert.deepEqual(lines(off.dir), []); assert.equal(lookOf(off.dir).off, true);
  // the operator's next word is read at the next look
  fs.writeFileSync(path.join(off.dir, 'bounds.json'), '{"v":1,"processes":3}');
  await until(() => lines(off.dir).length === 1, 'on again');
});

test('D4 with no bounds file the memory bound goes by the machine\'s limit', async (t) => {
  const max = 96 * 2 ** 30, w = watch(t, { machine: () => ({ max }), table: () => session(100, 'kit-1-a', [[1, 5000]]) });
  await until(() => lookOf(w.dir), 'a look'); await w.more(3);
  assert.equal(lookOf(w.dir).sessions[0].share, 5001 * MB / (16 * 2 ** 30));
  assert.deepEqual(lines(w.dir), [], 'under it');
  const small = watch(t, { machine: () => null, table: () => session(100, 'kit-1-a', [[1, 5000]]) });
  await until(() => lines(small.dir).length, 'over the least one'); assert.equal(lines(small.dir)[0].bound, 4 * 2 ** 30);
});

test('D8 a line with dry of a hub before this one takes nothing from the first stop after it, in the same 10 minutes too', async (t) => {
  const dir = folder('machine'), old = { v: 1, type: 'stop', at: new Date(T0 - 5 * 60000).toISOString(), session: B.id('worker', root, 'kit-1-a'), kind: 'worker', project: 'alpha', name: 'kit-1-a', over: 'processes', used: 9, bound: 2, processes: 5, bytes: 1, dry: true }, told = [];
  fs.writeFileSync(path.join(dir, 'bounds.jsonl'), `${JSON.stringify(old)}\n`);
  const w = watch(t, { dir, bounds: { processes: 2 }, table: () => session(100, 'kit-1-a', [[5, 1]]), tell: { add: (to, text) => told.push(text), once() {}, look: async () => {} } });
  await until(() => lines(dir).length > 1, 'its line', 5000); await w.more(3);
  assert.deepEqual(lines(dir).map((l) => !!l.dry), [true, false]); assert.equal(told.length, 1); assert.match(told[0], /Stop 1 of 3 in 6 hours\.$/);
});

test('D6 a process that is first seen by a look during a stop, and whose parent has ended by the next look, is still a job then', async (t) => {
  const runs = [], all = session(100, 'kit-1-a', [[3, 1]]), late = (ppid) => p(1500, ppid, 'node job.js', { env: env('kit-1-a'), sid: 1100 });
  watch(t, { bounds: { processes: 1 }, table: (n) => (n === 1 ? all : n === 2 ? [...all, late(1100)] : [all[0], late(1)]),
    stop: { track() {}, wake() {}, run: async (look, groups, { again }) => { runs.push([...groups.values()].flat().flatMap((g) => g.pids.map((x) => x.pid)).sort()); if (runs.length === 1) await again(); return new Map(); } } });
  await until(() => runs.length > 1, 'the next stop', 5000); assert.deepEqual(runs.slice(0, 2), [[1100, 1101, 1102], [1500]]);
});
test('D9 orphans that a look during a stop saw as one job are one at the next look, and go before a smaller job beside them', async (t) => {
  const runs = [], all = session(100, 'kit-1-a', [[3, 1], [2, 1]]), late = (ppid) => [1500, 1501, 1502].map((i) => p(i, ppid, 'node job.js', { env: env('kit-1-a'), sid: 1100 }));
  watch(t, { bounds: { processes: 4 }, table: (n) => (n === 1 ? all : n === 2 ? [...all, ...late(1100)] : [all[0], ...all.slice(4), ...late(1)]),
    stop: { track() {}, wake() {}, run: async (look, groups, { again }) => { runs.push([...groups.values()].flat().flatMap((g) => g.pids.map((x) => x.pid)).sort()); if (runs.length === 1) await again(); return new Map(); } } });
  await until(() => runs.length > 1, 'the next stop', 5000); assert.deepEqual(runs[1], [1500, 1501, 1502]);
});

test('D10 the looks in a row at which no stop could end the jobs of a session are counted anew after a stop that ended something, and for each session', async (t) => {
  const A = B.id('worker', root, 'kit-1-a'), C = B.id('worker', root, 'kit-3-c'), at = async (table, run) => {
    const told = []; let n = 0; const w = watch(t, { bounds: { processes: 10 }, table: (i) => { n = i; return table(i); }, stop: { track() {}, wake() {}, run: async (l, groups) => new Map([...groups.keys()].filter((id) => run(id, n)).map((id) => [id, { processes: 1, bytes: 1 }])) },
      tell: { add() {}, once: (to, key) => { if (to && !told.some((x) => x[0] === key)) told.push([key, n]); }, look: async () => {} } });
    await w.more(12); w.stop(); return told;
  };
  assert.deepEqual(await at(() => session(100, 'kit-1-a', [[20, 1]]), (id, n) => n === 3), [[`${A} stuck`, 8]]);
  assert.deepEqual(await at((i) => [...session(100, 'kit-1-a', [[20, 1]]), ...session(5000, 'kit-2-b', [[20, 1]]), ...session(9000, 'kit-3-c', i < 3 ? [] : [[20, 1]])], (id) => id !== A && id !== C), [[`${A} stuck`, 5], [`${C} stuck`, 7]]);
});
test('D7 a session whose jobs no stop can end is told to its supervisor after 5 looks in a row, and not before', async (t) => {
  const told = []; let n = 0;
  const w = watch(t, { bounds: { processes: 10 }, table: (i) => { n = i; return session(100, 'kit-1-a', i === 4 ? [] : [[20, 1]]); },
    stop: { track() {}, wake() {}, run: async () => new Map() }, tell: { add() {}, once: (to, key, text) => { if (!told.some((x) => x[1] === key)) told.push([to, key, text, n]); }, look: async () => {} } });
  // the fourth look is under the bound, so the count starts again at the fifth
  await w.more(12); const own = told.filter((x) => x[0]); assert.equal(own.length, 1, JSON.stringify(told)); assert.deepEqual([own[0][0], own[0][3]], [root, 9]);
  assert.match(own[0][2], /^worker kit-1-a is over its bound and nothing was stopped: 21 processes, bound 10\. What it runs could not be stopped at 5 looks in a row\.$/);
  assert.deepEqual(told.filter((x) => !x[0]).map((x) => x[3]), [1], 'the hub\'s log says it at the first');
});

test('D3 the watch itself can\'t signal, boundsStop alone does: its code names no signal and no kill, and starts no program', () => {
  const code = Object.values(W()).filter((f) => typeof f === 'function').map(String).join('\n');
  assert.ok(code.length > 5000);
  assert.doesNotMatch(code, /\bkill|SIG[A-Z]{3}|\bspawn|\bfork\b|\bexec(File|Sync)|process\[/);
});

test('T1 a table with a process id twice is read again; when it is so again nothing of it is counted or remembered, and the last good look stays', async (t) => {
  let twice = 0, late = false;
  // 1200 says nothing of whose it is. In the bad table it is under another session's agent; in the good one that is gone
  const lone = (ppid) => p(1200, ppid, 'node', { cwd: '/' });
  const good = () => [...session(100, 'kit-1-a', [[2, 1]]), ...(late ? [lone(1)] : [])];
  // the second row of 1100 is another session's: were anything of it kept, what that owns would show
  const bad = () => [...session(100, 'kit-1-a', [[50, 9]]), p(1100, 1, 'node', { env: env('kit-6-x') }), p(700, 1, 'claude', { env: env('kit-7-y') }), lone(700)];
  const w = watch(t, { table: () => (twice > 0 && twice-- ? bad() : good()) });
  await until(() => lookOf(w.dir), 'a good look');
  const at = w.looks.length; twice = 1;
  await until(() => !twice, 'the bad table'); await w.more(3);
  assert.deepEqual(w.said, [], 'read again at once, and good');
  assert.ok(w.looks.length > at);
  twice = 6; late = true; await until(() => !twice, 'bad again'); await w.more(3);
  assert.deepEqual(w.said, ['the watch: a look is left out: session-jobs: process id 1100 is in the table twice: read it again'], 'said once');
  w.clock.t += HOUR; await w.more(4);
  await until(() => lines(w.dir).length, 'the hour\'s lines'); await w.more(3);
  assert.deepEqual(lines(w.dir).map((l) => [l.name, l.processes]), [['kit-1-a', 3]], 'nothing of the bad ones');
  assert.deepEqual(lookOf(w.dir).sessions.map((s) => [s.name, s.processes, s.unproven.processes]), [['kit-1-a', 3, 0]], 'what was known before still is');
});

test('T3 what was known at the last look counts at this one: an orphan that says nothing of itself stays its session\'s, and a job', async (t) => {
  // 1200 has no marker. Its parent, a job of kit-1-a, ends after the first looks
  let gone = false;
  const table = () => [...session(100, 'kit-1-a', [[1, 1]]).filter((x) => !gone || x.pid !== 1100), p(1200, gone ? 1 : 1100, 'node', { cwd: '/', sid: 1100 })];
  const w = watch(t, { table });
  const now = () => lookOf(w.dir)?.sessions.map((s) => [s.name, s.processes, s.unproven.processes]);
  await until(() => now(), 'a look'); assert.deepEqual(now(), [['kit-1-a', 3, 0]]);
  gone = true; await w.more(3); w.clock.t += 20000; await w.more(3);
  await until(() => lookOf(w.dir).at === new Date(w.clock.t).toISOString(), 'a later look on disk');
  assert.deepEqual(now(), [['kit-1-a', 2, 0]]);
});

test('T4 of the table, agentRecord.live needs what is under the recorded agents and no more', { skip: PROC ? false : 'needs /proc' }, () => {
  const run = folder('eps'), dir = path.join(run, 'docs', 'devteam', 'run', 'agent', 'pids'); fs.mkdirSync(dir, { recursive: true });
  for (const f of ['kit-1-a.50.50', 'kit-2-b.70.70', 'kit-3-c.90.1', 'junk']) fs.writeFileSync(path.join(dir, f), '');
  const again = (id) => `claude --settings /x/agent/${id}-claude.json`;
  // 52 is an agent started again under 50, its own report lost; 80 carries the same and is under none
  const table = [p(50, 1, 'claude'), p(51, 50, 'bash'), p(52, 51, again('kit-1-a')), p(70, 1, 'claude'), p(71, 70, 'node x'), p(80, 1, again('kit-1-a')), p(90, 1, 'claude')];
  const all = agentRecord.live(path.join(run, 'docs', 'devteam', 'run'), table), { given } = W().agents([{ root: run, name: 'eps' }], table, () => null);
  assert.deepEqual(given.map((g) => g.pid).sort(), [50, 52, 70]); assert.deepEqual([...given].sort((x, y) => x.pid - y.pid), [...all].sort((x, y) => x.pid - y.pid));
});

test('T2 when an agent that runs is not in the table, the table is read once more', async (t) => {
  const run = folder('delta'), dir = path.join(run, 'docs', 'devteam', 'run', 'agent', 'pids');
  fs.mkdirSync(dir, { recursive: true });
  const roots1 = [{ root: run, name: 'delta' }], start1 = (pid) => ({ 50: 7, 60: 8 })[pid];
  fs.writeFileSync(path.join(dir, 'kit-1-a.50.7'), '');
  assert.deepEqual(W().agents(roots1, [p(50, 1, 'claude', { start: 7 })], start1), { given: [{ name: 'kit-1-a', pid: 50, start: 7 }], missing: false });
  assert.deepEqual(W().agents(roots1, [p(51, 1, 'claude')], start1), { given: [], missing: true }, 'it runs and the table hasn\'t it');
  fs.renameSync(path.join(dir, 'kit-1-a.50.7'), path.join(dir, 'kit-1-a.60.7'));
  assert.deepEqual(W().agents(roots1, [], start1), { given: [], missing: false }, 'the id is another\'s by now');
  assert.deepEqual(W().agents([{ root: '/nowhere', name: 'x' }], [], start1), { given: [], missing: false });
  // the watch does so: this process runs, and the first table it is given leaves it out
  if (!PROC) return;
  const stat = text(`/proc/${process.pid}/stat`), mine = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]);
  fs.writeFileSync(path.join(dir, `kit-2-b.${process.pid}.${mine}`), '');
  const w = watch(t, { scan: async () => roots1, every: 60000, table: (n) => (n === 1 ? [p(5, 1, 'bash')] : [p(process.pid, 1, 'claude', { start: mine, env: { ...env('kit-2-b'), HOME: run } })]) });
  await until(() => lookOf(w.dir), 'a look');
  assert.deepEqual([w.looks.length, lookOf(w.dir).sessions.map((s) => s.name)], [2, ['kit-2-b']]);
});

// ----- the reading of /proc, on a made-up one -----
const statLine = (pid, { comm = 'x', state = 'S', ppid = 1, sid = pid, start: s = pid, pages = 300, mark = 1 } = {}) => { const f = Array(50).fill(0); Object.assign(f, { 0: state, 1: ppid, 3: sid, 19: s, 21: pages, 25: mark }); return `${pid} (${comm}) ${f.join(' ')}\n`; };
const fake = () => {
  const dir = folder('proc');
  const put = (name, { cmdline = 'node\0a.js\0', environ = 'A=1\0', cwd = '/w', shared = 100, pages = 300, ...stat } = {}) => {
    const d = path.join(dir, String(name)); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'stat'), statLine(Number(name), { pages, ...stat }));
    fs.writeFileSync(path.join(d, 'statm'), `9999 ${pages} ${shared} 1 0 1 0\n`); fs.writeFileSync(path.join(d, 'cmdline'), cmdline); fs.writeFileSync(path.join(d, 'environ'), environ);
    fs.rmSync(path.join(d, 'cwd'), { force: true }); fs.symlinkSync(cwd, path.join(d, 'cwd'));
  };
  const gone = (name) => fs.rmSync(path.join(dir, String(name)), { recursive: true });
  // the files read, in order, as <pid>/<name>; hang(name) says which never answer
  const log = [], stuck = [], held = []; let hang = () => false;
  const note = (f) => log.push(path.relative(dir, f));
  // a stat that is kept open is noted at each read too
  const names = new Map(), kept = () => names.size;
  const io = { ...fs, openSync: (f, ...a) => { const fd = fs.openSync(f, ...a); names.set(fd, f); return fd; }, readSync: (fd, ...a) => { note(names.get(fd)); return fs.readSync(fd, ...a); }, closeSync: (fd) => { names.delete(fd); return fs.closeSync(fd); }, open: (f, m, cb) => { note(f); if (hang(path.relative(dir, f))) { stuck.push(f); held.push(cb); return undefined; } return fs.open(f, m, cb); } };
  // they hold the budget that all readers of this process share, so a test lets them go at its end
  const free = async () => { hang = () => false; for (const cb of held.splice(0)) cb(new Error('let go')); await wait(50); };
  return { dir, put, gone, log, stuck, io, kept, free, hang: (f) => { hang = f; } };
};
const by = (rows) => new Map(rows.map((r) => [r.pid, r]));

test('R1 every stat is read before any command line or environment, and each row has what the two contracts ask for', async () => {
  const f = fake();
  f.put(10, { comm: 'a) b (c', cmdline: 'tmux\0new\0', environ: 'DEVTEAM_TICKET=kit-1\0SECRET=x\0DEVTEAM_HOME=/r\0', cwd: '/r/x', pages: 300, shared: 100 }); f.put(11, { ppid: 10, sid: 10 }); f.put(12, { state: 'Z', ppid: 10 });
  for (let i = 100; i < 350; i++) f.put(i);
  const rows = by(await W().reader(f.dir, { io: f.io })());
  assert.equal(rows.size, 253);
  const { mark, ...ten } = rows.get(10); assert.match(mark, /a\) b \(c$/, 'the mark that its command line was read under');
  assert.deepEqual(ten, { pid: 10, ppid: 1, sid: 10, start: 10, words: ['tmux', 'new'], env: { TICKET: 'kit-1', HOME: '/r' }, cwd: '/r/x', memory: 200 * 4096 });
  assert.deepEqual([rows.get(12).words, rows.get(12).memory, rows.get(12).ppid], [null, 0, 10], 'one that has ended is there, and holds nothing');
  const last = f.log.findLastIndex((x) => x.endsWith('/stat')), first = f.log.findIndex((x) => /\/(cmdline|environ)$/.test(x));
  assert.ok(last < first, `the last stat is read ${last}., the first command line ${first}.`);
});

test('R2 what a process runs is read once, and again when it runs something else or its id is another\'s', async () => {
  const f = fake(); f.put(10); f.put(11);
  const read = W().reader(f.dir, { io: f.io }), asked = () => f.log.splice(0).filter((x) => /cmdline|environ/.test(x)).sort();
  await read(); assert.deepEqual(asked(), ['10/cmdline', '10/environ', '11/cmdline', '11/environ']);
  await read(); assert.deepEqual(asked(), []);
  f.put(10, { mark: 2, cmdline: 'tmux\0' });
  assert.deepEqual(by(await read()).get(10).words, ['tmux']); assert.deepEqual(asked(), ['10/cmdline', '10/environ']);
  f.put(11, { start: 500, cmdline: 'bash\0', environ: 'DEVTEAM_ROLE=worker\0' });
  const r = by(await read()).get(11); assert.deepEqual([r.words, r.env, r.start], [['bash'], { ROLE: 'worker' }, 500]);
  asked();
  // in the middle of its exec it has nothing: unread, and asked again, though not for ever
  f.put(12, { cmdline: '', environ: '' });
  const mid = by(await read()).get(12); assert.deepEqual([mid.words, mid.env], [null, null]);
  for (let i = 0; i < 6; i++) await read();
  assert.equal(asked().filter((x) => x === '12/cmdline').length, 3);
  // what the last program was is not said of the next while that can't be read
  let stuck = null;
  const held = W().reader(f.dir, { io: { ...f.io, open: (p1, m, cb) => { if (stuck && p1.endsWith('/11/cmdline')) { stuck.push(cb); return undefined; } return f.io.open(p1, m, cb); } } });
  assert.deepEqual(by(await held()).get(11).words, ['bash']);
  stuck = []; f.put(11, { start: 500, mark: 3, cmdline: 'tmux\0' });
  const next = by(await held()).get(11); assert.deepEqual([next.words, next.env], [null, null]);
  for (const cb of stuck.splice(0)) cb(new Error('let go')); await wait(50);
  // the folder it is in is looked at again every 15 looks
  f.put(10, { mark: 2, cwd: '/elsewhere' }); let cwd = null;
  for (let i = 0; i < 15; i++) cwd = by(await read()).get(10).cwd;
  assert.equal(cwd, '/elsewhere');
  // its memory is that of the look
  f.put(10, { mark: 2, pages: 1100 }); assert.equal(by(await read()).get(10).memory, 1000 * 4096);
});

test('R3 a parent that became a tmux after its stat was read is known for one when it has a new child', async () => {
  const f = fake(); f.put(10, { cmdline: 'bash\0' });
  let turn = false;
  const io = { ...f.io, readSync: (...a) => {
    const got = f.io.readSync(...a), file = path.join(f.dir, f.log.at(-1));
    // right after its stat was read it runs tmux, and that starts 11, which the same look sees
    if (turn && file.endsWith('/10/stat')) { turn = false; f.put(10, { cmdline: 'tmux\0', mark: 9 }); }
    return got;
  } };
  const read = W().reader(f.dir, { io }); await read();
  f.put(11, { ppid: 10 }); turn = true;
  assert.deepEqual(by(await read()).get(10).words, ['tmux']);
});

test('R4 one that has ended is not read at each look, but at once when a new process says it is its child', async () => {
  const f = fake(); f.put(10, { state: 'Z' }); f.put(11);
  const read = W().reader(f.dir, { io: f.io }); await read(); f.log.length = 0;
  for (let i = 0; i < 15; i++) await read();
  assert.equal(f.log.filter((x) => x === '10/stat').length, 1, 'once in 15 looks');
  for (let i = 0; i < 2; i++) await read();
  // just after its turn, so that the next look has no other reason to read it
  do { f.log.length = 0; await read(); } while (!f.log.includes('10/stat'));
  // its id is another's by now
  f.put(10, { start: 900, cmdline: 'tmux\0' }); f.put(12, { ppid: 10, start: 901 });
  const r = by(await read()).get(10); assert.deepEqual([r.start, r.words], [900, ['tmux']]);
  f.gone(10); assert.equal(by(await read()).has(10), false);
});

test('R5 files that never answer cost a look a second and two reads at most, and what was known stays', async (t) => {
  const f = fake(); t.after(f.free); for (let i = 10; i < 20; i++) f.put(i);
  const read = W().reader(f.dir, { io: f.io }); await read();
  for (let i = 20; i < 26; i++) f.put(i);
  await wait(50); const timers = process.getActiveResourcesInfo().filter((x) => x === 'Timeout').length;
  f.hang((x) => /^2[0-9]\/cmdline$/.test(x));
  for (let i = 0; i < 2; i++) {
    const began = performance.now(), rows = by(await read()), took = performance.now() - began;
    assert.ok(took < 2500, `${took} ms`);
    assert.equal(rows.size, 16); assert.deepEqual(rows.get(12).words, ['node', 'a.js']); assert.equal(rows.get(20).words, null);
    assert.equal(rows.get(20).memory, 200 * 4096, 'counted all the same');
  }
  assert.equal(f.stuck.length, 2, 'two are out, and never a third or the same again');
  // nothing goes on asking after the look's second
  await wait(200); assert.equal(process.getActiveResourcesInfo().filter((x) => x === 'Timeout').length <= timers, true);
});

test('R9 one file that never answers keeps no new process from being read at the next look', async (t) => {
  const f = fake(); t.after(f.free); for (let i = 10; i < 13; i++) f.put(i);
  f.hang((x) => x === '10/cmdline');
  const read = W().reader(f.dir, { io: f.io }); await read();
  for (let i = 20; i < 40; i++) f.put(i);
  assert.deepEqual([...by(await read())].filter(([, r]) => r.words === null).map(([n]) => n), [10]);
});

test('R6 no /proc, one that is empty, or one whose files can\'t be read is no table', async () => {
  const f = fake(), empty = W().reader(f.dir, { io: f.io });
  assert.equal(await empty(), null);
  fs.mkdirSync(path.join(f.dir, '10')); assert.equal(await empty(), null);
  assert.equal(await W().reader(path.join(scratch, 'nowhere'))(), null);
  // two folders that are one id: what sessionJobs.list refuses comes through as it is
  f.put(10); f.put('010');
  assert.deepEqual((await empty()).map((r) => r.pid), [10, 10]);
});

test('R7 a stat stays open between looks and is closed when its process is gone or the watch ends; an id used again is read afresh', async () => {
  const f = fake(); for (let i = 10; i < 20; i++) f.put(i);
  const read = W().reader(f.dir, { io: f.io }); await read(); await read();
  assert.equal(f.kept(), 10);
  f.gone(10); await read(); assert.equal(f.kept(), 9);
  // as the kernel does: what is open of a process that has ended reads no more
  const io = { ...f.io, readSync: (fd, ...a) => { if (dead.has(fd)) throw Object.assign(new Error('ESRCH'), { code: 'ESRCH' }); return f.io.readSync(fd, ...a); }, openSync: (...a) => { const fd = f.io.openSync(...a); if (a[0].endsWith('/11/stat')) eleven = fd; return fd; }, closeSync: (fd) => { dead.delete(fd); return f.io.closeSync(fd); } }, dead = new Set(); let eleven = null;
  const again = W().reader(f.dir, { io }); await again(); dead.add(eleven);
  f.put(11, { start: 700, cmdline: 'bash\0' });
  const r = by(await again()).get(11); assert.deepEqual([r.start, r.words], [700, ['bash']]);
  again.end(); read.end(); assert.equal(f.kept(), 0);
  const most = W().HELD; assert.equal(most, 4000);
  try { boundsFile.boundsWatch.HELD = 3; const few = W().reader(f.dir, { io: f.io }); assert.equal((await few()).length, 9); assert.equal(f.kept(), 3); few.end(); } finally { boundsFile.boundsWatch.HELD = most; }
});

test('R8 a file that another reader of the hub has out keeps no other from being read', async () => {
  const f = fake(); for (let i = 10; i < 20; i++) f.put(i);
  // the hub's budget, with room, and one file in it that never comes back
  const out = new Set([`${f.dir}/10/cmdline`]), share = (file, fn) => { if (out.has(file)) return null; out.add(file); return fn().finally(() => out.delete(file)); };
  const read = W().reader(f.dir, { io: f.io, share, full: () => false });
  const began = performance.now(), rows = by(await read()), took = performance.now() - began;
  assert.deepEqual([...rows].filter(([, r]) => r.words === null).map(([n]) => n), [10]);
  assert.ok(took < 900, `it waits for nothing: ${took} ms`);
  out.clear(); assert.deepEqual(by(await read()).get(10).words, ['node', 'a.js'], 'read when it can be');
  // the budget is all in use for a while: that is waited for, and nothing is left out
  let busy = true; setTimeout(() => { busy = false; }, 150);
  const late = W().reader(f.dir, { io: f.io, share: (file, fn) => (busy ? null : fn()), full: () => busy });
  assert.deepEqual([...by(await late())].filter(([, r]) => r.words === null), []);
});

test('M1 the last part of a path is what it was, for a name alone, a slash at the end and nothing at all', () => {
  for (const [p, is] of [['/usr/bin/node', 'node'], ['bin/sh', 'sh'], ['node', 'node'], ['-bash', '-bash'], ['/usr/bin/', ''], ['/', ''], ['//', ''], ['', ''], ['a//b', 'b'], ['/x y/é z', 'é z'], ['C:\\x', 'C:\\x']]) {
    assert.equal(memory.memoryBase(p), is, JSON.stringify(p));
    assert.equal(is, p.split('/').pop(), `as before: ${JSON.stringify(p)}`);
  }
});
