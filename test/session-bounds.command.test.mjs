// machine memory --bounds (kit-2206, boundsCommand in lib/hub/bounds.mjs): what one session may use on this machine, what
// the watch wrote beside it, and the one way to change it.
//   V1 to V4    what it shows
//   N1, N2      a change is in force at the watch's next look; off
//   R1 to R10   who may not change it, a case each; A1, A2 who may
//   F1, F2      what is no bound
//   E1 to E7    the files: damaged, a newer kit's, not there, two changes at once, not readable, not writable
// Ports: +2, on which nothing listens: it only names the machine's folder.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PORTS, kit } from './lib/kit.mjs';
import * as boundsFile from '../docs/devteam/scripts/lib/hub/bounds.mjs';

const { sessionBounds: B } = boundsFile;
const C = () => { assert.ok(boundsFile.boundsCommand, 'lib/hub/bounds.mjs has no boundsCommand'); return boundsFile.boundsCommand; };
const PROC = fs.existsSync('/proc/self/stat');
const PORT = PORTS + 2, MB = 2 ** 20, GB = 2 ** 30, MIN = 60000, HOUR = 60 * MIN;
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bc-')));
after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
let made = 0;
const folder = (name) => { const d = path.join(scratch, `${name}${++made}`); fs.mkdirSync(d, { recursive: true }); return d; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, what, ms = 45000) => { for (const end = performance.now() + ms; ;) { const v = await f(); if (v) return v; if (performance.now() > end) assert.fail(`timed out waiting for ${what}`); await wait(20); } };
const text = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
// a machine with 96 GB, as a cgroup says it
const cgroup = folder('cg');
fs.writeFileSync(path.join(cgroup, 'memory.max'), `${96 * GB}\n`); fs.writeFileSync(path.join(cgroup, 'memory.current'), `${GB}\n`);
const machine = (files = {}) => {
  const home = folder('home'), dir = path.join(home, '.devteam', `machine-${PORT}`);
  fs.mkdirSync(dir, { recursive: true });
  for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), t);
  return { home, dir, file: path.join(dir, 'bounds.json') };
};
// the command as its own process with nothing of this one's session: env is all that a case adds
const envOf = (m, env) => { const e = { ...process.env, HOME: m.home, DEVTEAM_HUB_PORT: String(PORT), DEVTEAM_CGROUP: cgroup }; for (const k of Object.keys(e)) if ((k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_CGROUP'].includes(k)) || k.startsWith('TMUX')) delete e[k]; return { ...e, ...env }; };
const ENTRY = path.join(kit, 'scripts', 'devteam.mjs');
const run = (m, args, { env = {}, cwd = m.home } = {}) => {
  C();
  const r = spawnSync(process.execPath, [ENTRY, 'machine', 'memory', ...(args[0]?.startsWith('--bounds=') ? [] : ['--bounds']), ...args], { cwd, env: envOf(m, env), encoding: 'utf8', timeout: 60000 });
  return { code: r.status, out: r.stdout, err: r.stderr, lines: r.stdout.split('\n') };
};
// the same, for commands that run at once
const start = (m, args, { env = {}, cwd = m.home } = {}) => new Promise((done) => {
  C();
  const c = spawn(process.execPath, [ENTRY, 'machine', 'memory', '--bounds', ...args], { cwd, env: envOf(m, env), stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 }), r = { out: '', err: '' };
  c.stdout.on('data', (b) => { r.out += b; }); c.stderr.on('data', (b) => { r.err += b; });
  c.once('close', (code) => done({ code, ...r }));
});
const ok = (r) => { assert.equal(r.code, 0, r.err); return r; };
const jsonl = (rows) => rows.map((r) => `${JSON.stringify(r)}\n`).join('');
const iso = (t) => new Date(t).toISOString(), when = (t) => `${iso(t).slice(0, 10)} ${iso(t).slice(11, 16)} UTC`;
const ROOT = '/srv/alpha', roots = [{ root: ROOT, name: 'alpha' }];
const line = (type, at, name, more, kind = 'worker') => B.line({ type, at: iso(at), session: B.id(kind, ROOT, name), kind, name, ...more }, { roots });
const under = (r, title) => { const i = r.lines.indexOf(title); assert.ok(i >= 0, `${title} in\n${r.out}`); const rest = r.lines.slice(i + 1), end = rest.findIndex((l) => !l.startsWith('  ')); return rest.slice(0, end).map((l) => l.trim()); };

test('V1 each bound is shown, with whether it is the default', () => {
  const m = machine({ 'bounds.json': JSON.stringify({ v: 1, processes: 900, tmp: 256 * MB }) });
  assert.deepEqual(under(ok(run(m, [])), 'what one session may use:'), ['processes 900 (set here; the default is 800)', 'memory 16 GB (the default)', 'temp 10 GB (the default)', 'tmp 256 MB (set here; the default is 512 MB)']);
  const j = JSON.parse(ok(run(m, ['--json'])).out);
  assert.deepEqual([j.bounds, j.set, j.defaults.processes], [{ processes: 900, memory: 16 * GB, temp: 10 * GB, tmp: 256 * MB }, ['processes', 'tmp'], 800]);
  assert.deepEqual(JSON.parse(ok(run(m, ['tmp=default', '--json'])).out).set, ['processes'], 'a change gives the same with --json');
});

test('V2 the last day\'s stops are shown, one that only would have been said so, and none that is older', () => {
  const now = Date.now(), a = now - 23 * HOUR, b = now - HOUR;
  const m = machine({ 'bounds.jsonl': jsonl([line('stop', now - 25 * HOUR, 'kit-1-old', { over: 'memory', used: 9 * GB, bound: GB, processes: 3 }), line('stop', a, 'kit-2-a', { over: 'processes', used: 612, bound: 600, processes: 590 }), line('stop', b, 'kit-3-b', { over: 'memory', used: 20 * GB, bound: 16 * GB, processes: 1, dry: true })]) + 'torn{\n' });
  const r = ok(run(m, []));
  assert.deepEqual(under(r, 'stops in the last day:'), [
    `${when(a)} worker kit-2-a of alpha: processes 612, over its bound of 600; a job was stopped (590 processes)`,
    `${when(b)} worker kit-3-b of alpha: memory 20 GB, over its bound of 16 GB; a job would have been stopped, and nothing was (1 process)`]);
  assert.ok(r.lines.includes('1 line of the stops file skipped'), r.out);
  assert.ok(ok(run(machine(), [])).lines.includes('stops in the last day: none'));
});

test('V3 a session held by three stops in 6 hours is shown, and one with two, a dry third or a supervisor is not', () => {
  const now = Date.now(), three = (name, more = [{}, {}, {}], kind, ago = 0) => more.map((x, i) => line('stop', now - ago - (3 - i) * HOUR, name, { over: 'processes', used: 700, bound: 600, processes: 9, ...x }, kind));
  const m = machine({ 'bounds.jsonl': jsonl([...three('kit-4-days', undefined, 'worker', 48 * HOUR), ...three('kit-1-held'), ...three('kit-2-two', [{}, {}]), ...three('kit-3-dry', [{}, {}, { dry: true }]), ...three('supervisor', undefined, 'supervisor')]) });
  const r = ok(run(m, []));
  assert.deepEqual(under(r, 'held sessions:'), ['worker kit-4-days of alpha: 3 stops within 6 hours', 'worker kit-1-held of alpha: 3 stops within 6 hours'], 'held until it is cleared, days later too');
  assert.ok(r.lines.includes("each session's highest peak in the last 30 days: none"), 'a stop is no peak');
});

test('V4 each session\'s highest peak is shown, the hour that isn\'t over included, and when the watch last looked', () => {
  const now = Date.now(), h = Math.floor(now / HOUR) * HOUR, peak = (at, name, more) => line('peak', at, name, more);
  const look = (at) => JSON.stringify({ v: 1, at: iso(at), every: 2000, sessions: [], hour: iso(h), peaks: [peak(h, 'kit-1-a', { processes: 12, memory: 7 * GB })] });
  const m = machine({ 'bounds.jsonl': jsonl([peak(h - 20 * 24 * HOUR, 'kit-1-a', { processes: 247, memory: GB, temp: 3 * GB }), peak(h - HOUR, 'kit-1-a', { processes: 40, memory: 6 * GB, tmp: 20 * MB }), peak(h - HOUR, 'kit-2-b', { processes: 1, memory: 15 * GB }), peak(h - 45 * 24 * HOUR, 'kit-1-a', { processes: 590, memory: 16 * GB }), peak(h - 45 * 24 * HOUR, 'kit-3-old', { processes: 590, memory: GB })]), 'bounds-look.json': look(now - 1000) });
  const title = "each session's highest peak in the last 30 days:", r = ok(run(m, []));
  assert.deepEqual(under(r, title), ['worker kit-2-b of alpha: 1 process, memory 15 GB', 'worker kit-1-a of alpha: 247 processes, memory 7 GB, temp files 3 GB, files in /tmp 20 MB'], 'nearest to a bound first');
  assert.match(r.lines.at(-2), new RegExp(`^the watch last looked at ${when(now - 1000)}, \\d+ seconds? ago$`));
  fs.writeFileSync(path.join(m.dir, 'bounds-look.json'), look(now - 5 * MIN));
  assert.equal(ok(run(m, [])).lines.at(-2), `the watch is not looking: its last look was at ${when(now - 5 * MIN)}; no bound counts until the hub on ${PORT} runs`);
  assert.match(ok(run(machine(), [])).lines.at(-2), /^the watch has not looked here: /);
});

test('N1 each bound that is set is in force at the watch\'s next look, with no restart, and default puts one back', { skip: PROC ? false : 'needs /proc' }, async (t) => {
  C();
  // the watch itself, on this machine's folder, over one session of 40 processes with 20 MB each, a file of 30 MB in its
  // temp folder and one in /tmp's stand-in; the clock goes on by 11 minutes a change, so that a stop can be said again
  const m = machine(), temp = folder('t'), tmp = folder('m'), entry = path.join(tmp, 'e'), id = B.id('worker', ROOT, 'kit-1-a'), clock = { t: Date.now() };
  fs.mkdirSync(entry); fs.writeFileSync(path.join(entry, 'f'), Buffer.alloc(30 * MB, 1));
  const own = B.tempFolder(temp, id); assert.ok(own); fs.mkdirSync(own, { recursive: true }); fs.writeFileSync(path.join(own, 'f'), Buffer.alloc(30 * MB, 1));
  const c = spawn('sleep', ['600'], { cwd: entry, stdio: 'ignore' }); t.after(() => c.kill('SIGKILL'));
  const stat = await until(() => text(`/proc/${c.pid}/stat`), 'the process'), start = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]);
  const row = (pid, at) => ({ pid, ppid: 1, sid: pid, start: at, words: ['node', 'job.js'], env: { HOME: ROOT, ROLE: 'worker', TICKET: 'kit-1-a' }, cwd: entry, memory: 20 * MB });
  const table = [row(c.pid, start), ...Array.from({ length: 39 }, (_, i) => row(5000000 + i, 1))];
  let looks = 0;
  const w = boundsFile.boundsWatch.start(() => {}, async () => roots, { dir: m.dir, now: () => clock.t, every: 20, temp, tmp, stop: { track() {}, wake() {}, run: async () => new Map() }, tell: { add() {}, once() {}, look: async () => {} }, machine: () => ({ max: 96 * GB }), read: async () => { looks++; return structuredClone(table); } });
  t.after(() => w.stop());
  // the session's share of the bound it is nearest to, in the first look on disk that began after now
  const share = async () => { const n = looks; await until(() => looks > n, 'a look'); clock.t += 11 * MIN; const from = clock.t; return (await until(() => { const l = JSON.parse(text(path.join(m.dir, 'bounds-look.json')) ?? 'null'); return Date.parse(l?.at) >= from && l; }, 'a look on disk')).sessions[0].share; };
  await until(async () => { clock.t += 11 * MIN; const s = JSON.parse(text(path.join(m.dir, 'bounds-look.json')) ?? 'null')?.sessions[0]; return s?.temp >= 30 * MB && s?.tmp >= 30 * MB; }, 'its files to be counted');
  const rest = Math.max(40 / 800, 30 / 512); // its 40 processes, or its 30 MB of tmp
  assert.ok(Math.abs(await share() - rest) < 0.001, 'with the defaults');
  for (const [words, want] of [['processes=20', 2], ['memory=400MB', 2], ['temp=10MB', 3], ['tmp=10MB', 3]]) {
    ok(run(m, [words]));
    const got = await share();
    assert.ok(Math.abs(got - want) < 0.05, `${words}: ${got} is ${want} times the bound`);
    const back = ok(run(m, [`${words.split('=')[0]}=default`]));
    assert.ok(!back.out.includes('set here'), back.out);
    assert.ok(Math.abs(await share() - rest) < 0.001, `${words} put back`);
  }
  ok(run(m, ['processes=20', 'memory=600MB']));
  assert.deepEqual(JSON.parse(text(m.file)), { v: 1, processes: 20, memory: 600 * MB }, 'two at once');
});

test('N2 off is kept through other changes, said first on every read, holds no one, and on ends it', () => {
  const now = Date.now(), m = machine({ 'bounds.jsonl': jsonl([3, 2, 1].map((h) => line('stop', now - h * HOUR, 'kit-1-held', { over: 'processes', used: 700, bound: 600, processes: 9 }))) });
  const first = 'BOUNDS ARE OFF: no job is stopped and no session is held, until machine memory --bounds on';
  assert.ok(ok(run(m, ['off'])).lines.includes(first));
  assert.ok(ok(run(m, ['processes=700'])).lines.includes(first), 'after another change');
  for (let i = 0; i < 2; i++) { const r = ok(run(m, [])); assert.equal(r.lines[0], first); assert.ok(r.lines.includes('held sessions: none'), r.out); }
  assert.equal(JSON.parse(ok(run(m, ['--json'])).out).off, true);
  assert.equal(B.bounds(text(m.file)).off, true, 'as the watch reads it');
  const on = ok(run(m, ['on']));
  assert.ok(!on.out.includes('BOUNDS ARE OFF')); assert.ok(on.lines.includes('held sessions:'), on.out);
  assert.deepEqual(JSON.parse(text(m.file)), { v: 1, processes: 700 });
});

// a change from there is refused and writes nothing, neither over a file nor where there is none; a read is not refused
const refused = async (env, says, at = {}) => {
  const was = JSON.stringify({ v: 1, processes: 500 }), m = machine({ 'bounds.json': was }), none = machine();
  const opts = { env, ...at }, [read, ...changes] = await Promise.all([start(machine({ 'bounds.json': was }), [], opts), start(m, ['processes=9000'], opts), start(none, ['off'], opts)]);
  for (const r of changes) { assert.equal(r.code, 1, r.out); assert.match(r.err, says); }
  assert.equal(text(m.file), was);
  assert.deepEqual([fs.readdirSync(m.dir), fs.readdirSync(none.dir)], [['bounds.json'], []]);
  assert.match(ok(read).out, /processes 500/);
};
test('R1 a supervisor session may not change a bound', async () => await refused({ DEVTEAM_ROLE: 'supervisor' }, /the operator's or the owner's, not from a supervisor session/));
test('R2 a worker session may not', async () => { await refused({ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'kit-1-a' }, /not from a worker session/); await refused({ DEVTEAM_TICKET: 'kit-1-a' }, /not from a kit-1-a session/); });
test('R3 a planner session may not', async () => { await refused({ DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'some-feature' }, /not from a planner session/); await refused({ DEVTEAM_FEATURE: 'some-feature' }, /not from a plan-some-feature session/); });
test('R4 a responder session may not', async () => await refused({ DEVTEAM_ROLE: 'responder' }, /not from a responder session/));
test('R5 a thread session may not, also by its thread alone', async () => { const th = 't-20261231-101010101-owner'; await refused({ DEVTEAM_ROLE: 'session', DEVTEAM_THREAD: th }, /not from a session session/); await refused({ DEVTEAM_THREAD: th }, /DEVTEAM_THREAD is set/); });
test('R6 a recurring check may not', async () => await refused({ DEVTEAM_RECURRING: '1:2026-12-31T10:00:00Z:tidy' }, /DEVTEAM_RECURRING is set/));
test('R7 a session that says it is the operator may not', async () => { await refused({ DEVTEAM_ROLE: 'operator', DEVTEAM_TICKET: 'kit-1-a' }, /the operator's or the owner's/); await refused({ DEVTEAM_ROLE: 'operator', DEVTEAM_THREAD: 't-20261231-101010101-owner' }, /DEVTEAM_THREAD is set/); });
test('R8 a session\'s worktree is no plain shell, with every variable cleared too', async () => { const cwd = path.join(folder('repo'), '.worktrees', 'x'); fs.mkdirSync(cwd, { recursive: true }); await refused({}, /under a \.worktrees folder/, { cwd }); });
test('R9 the supervisor\'s own pane is no plain shell, with no role too', async () => await refused({ TMUX: '/none,1,0', TMUX_PANE: '%7', DEVTEAM_SUPERVISOR: '%7' }, /this is the supervisor's session/));
test('R10 the operator\'s role lets in neither the supervisor\'s pane nor a session\'s worktree', async () => {
  const cwd = path.join(folder('repo'), '.worktrees', 'x'); fs.mkdirSync(cwd, { recursive: true });
  await refused({ DEVTEAM_ROLE: 'operator' }, /under a \.worktrees folder/, { cwd });
  await refused({ DEVTEAM_ROLE: 'operator', TMUX: '/none,1,0', TMUX_PANE: '%7', DEVTEAM_SUPERVISOR: '%7' }, /this is the supervisor's session/);
});
test('A1 the operator may, in its own pane', () => { const m = machine(); ok(run(m, ['processes=700'], { env: { DEVTEAM_ROLE: 'operator', TMUX: '/none,1,0', TMUX_PANE: '%0' } })); assert.deepEqual(JSON.parse(text(m.file)), { v: 1, processes: 700 }); });
test('A2 a plain shell may, in tmux too', () => { const m = machine(); ok(run(m, ['processes=700'])); ok(run(m, ['memory=1.5gb'], { env: { TMUX: '/none,1,0', TMUX_PANE: '%8' } })); ok(run(m, ['--bounds=temp=5GB'])); assert.deepEqual(JSON.parse(text(m.file)), { v: 1, processes: 700, memory: 1.5 * GB, temp: 5 * GB }); });

test('F1 a bound of 0, a negative one, a word and an unknown name are refused with the accepted form, and nothing is written', () => {
  const was = JSON.stringify({ v: 1, processes: 500 }), m = machine({ 'bounds.json': was });
  for (const words of [['processes=0'], ['processes=-5'], ['processes=many'], ['disk=5GB'], ['processes=700', 'memory=0GB'], ['--processes=700']]) {
    const r = run(m, words);
    assert.equal(r.code, 2, r.out); assert.equal(r.out, '');
    assert.ok(r.err.includes('--bounds takes processes=<a whole number above 0>, memory=<size>') && r.err.includes(`not ${JSON.stringify(words.at(-1))}; nothing was changed`), r.err);
    assert.equal(text(m.file), was);
  }
});
test('F2 every other word that is no bound is refused, and what is one is taken as it says', () => {
  const p = (...w) => C().parse(w);
  for (const w of ['', 'default', 'Off', 'off=1', 'on=default', 'processes', 'processes=', 'processes=1.5', 'processes=1e3', 'processes=600GB', 'processes=99999999999999999999', 'memory=600', 'memory=-1GB', 'memory=1TB', 'memory=0.5MB', 'memory=GB', 'memory= 1GB', 'temp=lots', 'tmp=0MB', 'marks.tmp=1GB', '__proto__=5', 'v=2', 'GB']) { const r = p(w); assert.ok(r.error?.startsWith(C().FORM) && !r.set, w); }
  assert.match(p('processes=1', 'processes=2').error, /processes is there twice/); assert.match(p('off', 'on').error, /off or on is there twice/);
  assert.deepEqual([...p('processes=0600', 'memory=16GB', 'temp=1.5gb', 'tmp=default', 'off').set], [['processes', 600], ['memory', 16 * GB], ['temp', 1.5 * GB], ['tmp', null], ['off', true]]);
  assert.deepEqual([...p('on').set], [['off', null]]);
});

test('E1 a damaged file is said and gives the defaults, a change makes it whole; what a change doesn\'t name stays', () => {
  const m = machine({ 'bounds.json': '{"v":1,"proc' });
  const r = ok(run(m, []));
  assert.ok(r.lines.includes('the bounds file is not JSON: the defaults apply'), r.out);
  ok(run(m, ['processes=700'])); assert.deepEqual(JSON.parse(text(m.file)), { v: 1, processes: 700 });
  const kept = { v: 1, off: true, temp: 5 * GB, marks: { tmp: GB }, later: [1] };
  fs.writeFileSync(m.file, JSON.stringify(kept));
  ok(run(m, ['processes=700'])); assert.deepEqual(JSON.parse(text(m.file)), { ...kept, processes: 700 });
});
test('E2 a newer kit\'s file is left as it is', () => {
  const was = JSON.stringify({ v: 2, processes: { a: 5 } }), m = machine({ 'bounds.json': was }), r = run(m, ['processes=700']);
  assert.equal(r.code, 1); assert.match(r.err, /is a newer kit's \(v 2\).*nothing was changed/); assert.equal(text(m.file), was);
});
test('E3 where no hub has run a change is refused and makes no folder, and a read shows the defaults', () => {
  const m = machine(); fs.rmdirSync(m.dir);
  const r = run(m, ['processes=700']);
  assert.equal(r.code, 1); assert.match(r.err, /the hub on \d+ makes it.*nothing was changed/); assert.ok(!fs.existsSync(m.dir));
  assert.match(ok(run(m, [])).out, /processes 800 \(the default\)/); assert.ok(!fs.existsSync(m.dir));
});
test('E4 changes at the same moment are all kept', async () => {
  C();
  // one that comes while another is at the file waits for it: the test holds the lock for three times as long as a change
  // takes, 12 seconds at most as a change waits 15, and changes the file itself meanwhile
  const w = machine(), lock = `${w.file}.lock`, from = performance.now();
  ok(run(w, ['processes=700']));
  const took = performance.now() - from;
  fs.mkdirSync(lock);
  const c = spawn(process.execPath, [ENTRY, 'machine', 'memory', '--bounds', 'memory=5GB'], { cwd: w.home, env: envOf(w, {}), stdio: 'ignore' }), ended = new Promise((r) => { c.once('exit', r); });
  for (const end = performance.now() + Math.min(12000, Math.max(2000, 3 * took)); performance.now() < end && c.exitCode === null; await wait(20)) fs.utimesSync(lock, new Date(), new Date());
  assert.deepEqual([c.exitCode, JSON.parse(text(w.file))], [null, { v: 1, processes: 700 }], 'it waits');
  fs.writeFileSync(w.file, JSON.stringify({ v: 1, processes: 800 })); fs.rmdirSync(lock);
  assert.equal(await ended, 0);
  assert.deepEqual(JSON.parse(text(w.file)), { v: 1, processes: 800, memory: 5 * GB });
  const m = machine(), words = ['processes=700', 'memory=5GB', 'temp=6GB', 'tmp=70MB', 'off'];
  const codes = await Promise.all(words.map((w) => new Promise((r) => { spawn(process.execPath, [ENTRY, 'machine', 'memory', '--bounds', w], { cwd: m.home, env: envOf(m, {}), stdio: 'ignore' }).once('exit', r); })));
  assert.deepEqual(codes, [0, 0, 0, 0, 0]);
  assert.deepEqual(JSON.parse(text(m.file)), { v: 1, processes: 700, memory: 5 * GB, temp: 6 * GB, tmp: 70 * MB, off: true });
  assert.deepEqual(fs.readdirSync(m.dir), ['bounds.json'], 'nothing is left beside it');
});
test('E5 a bounds file that can\'t be read is said, and a change is refused', () => {
  const m = machine(); fs.mkdirSync(m.file);
  assert.ok(ok(run(m, [])).lines.includes("the bounds file can't be read (EISDIR): the defaults apply"));
  const r = run(m, ['processes=700']);
  assert.equal(r.code, 1); assert.match(r.err, /can't be read \(EISDIR\); nothing was changed/); assert.deepEqual(fs.readdirSync(m.dir), ['bounds.json']);
});
test('E6 a stops file or last look that can\'t be read, or a damaged look, is said, and what they would show is not known', () => {
  const m = machine(), stops = path.join(m.dir, 'bounds.jsonl'), look = path.join(m.dir, 'bounds-look.json'), unknown = 'when the watch last looked is not known';
  fs.mkdirSync(stops); fs.mkdirSync(look);
  const r = ok(run(m, []));
  for (const l of ["the stops file can't be read (EISDIR)", "the watch's last look can't be read (EISDIR)", 'stops in the last day: not known', 'held sessions: not known', "each session's highest peak in the last 30 days: not known", unknown]) assert.ok(r.lines.includes(l), `${l} in\n${r.out}`);
  const j = JSON.parse(ok(run(m, ['--json'])).out);
  assert.deepEqual([j.stops, j.held, j.peaks], [null, null, null]);
  fs.rmdirSync(look);
  fs.rmdirSync(stops);
  for (const t of ['{"v":1,"at"', JSON.stringify({ v: 2, at: iso(Date.now()) })]) { fs.writeFileSync(look, t); const d = ok(run(m, [])); assert.ok(d.lines.includes("the watch's last look is damaged, or another kit's") && d.lines.includes(unknown) && d.lines.includes("each session's highest peak in the last 30 days, this hour's not known: none"), d.out); }
});
test('E7 a change that can\'t be locked or written is said, and leaves the file as it was and nothing beside it', (t) => {
  const was = JSON.stringify({ v: 1, processes: 500 }), m = machine({ 'bounds.json': was }), change = () => C().write(m.file, new Map([['processes', 700]]));
  const fails = (name, on) => { const real = fs[name]; return t.mock.method(fs, name, (...a) => { if (on(a)) throw Object.assign(new Error('no'), { code: 'EACCES' }); return real.apply(fs, a); }); };
  for (const [name, on, says] of [['mkdirSync', (a) => String(a[0]).endsWith('bounds.json.lock'), "can't be locked (EACCES)"], ['writeFileSync', (a) => String(a[0]).startsWith(m.file), "can't be written (EACCES)"], ['renameSync', (a) => a[1] === m.file, "can't be written (EACCES)"]]) {
    const k = fails(name, on); let got; try { got = change(); } finally { k.mock.restore(); }
    assert.equal(got, `${m.file} ${says}`); assert.equal(text(m.file), was); assert.deepEqual(fs.readdirSync(m.dir), ['bounds.json']);
  }
  assert.equal(change(), null);
});
