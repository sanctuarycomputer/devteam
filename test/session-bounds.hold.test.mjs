// A session stopped three times in six hours is closed, and stays down until someone says what changed (kit-2211: boundsStop's
// closing and boundsCommand.holds and clear in lib/hub/bounds.mjs, startGate in lib/hub/health-room.mjs, pruneNeedsHere
// in lib/machine-prune-run.mjs).
//   E1 and on   the third stop ends the agent and nothing else of it; who is never held
//   G1 and on   every way to start a held one is refused, and starts nothing
//   C1 and on   --cleared
//   T1, V1      the tick's line and machine memory --bounds; M1, M2 which lines are kept
//   U1          files that can't be read
// E: real processes and the real watch. The rest: the real command on a project with stops written by hand, real tmux.
// Run: env -u TMUX HOME="$(mktemp -d)" node --test --test-concurrency=1 test/session-bounds.hold.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, json, sessionOf, threadsFixture } from './lib/kit.mjs';
import { fixture, UNDER } from './lib/recovery-fixture.mjs';
import * as boundsFile from '../docs/devteam/scripts/lib/hub/bounds.mjs';
import { FEW, bed, lives, proc, until, wait } from './fixtures/session-bounds/case-processes.mjs';

const { sessionBounds: B, boundsWatch: W, boundsStop: S } = boundsFile;
const skip = fs.existsSync('/proc/self/stat') ? false : 'needs /proc';
const noTmux = hasTmux ? false : 'no tmux';
const HOUR = 3600000, MIN = 60000, DAY = 24 * HOUR;
const mine = { DEVTEAM_TEST: '1', DEVTEAM_TEST_BOUNDS_ROOT: String(process.pid) };
before(() => Object.assign(process.env, mine));
after(() => { for (const k of Object.keys(mine)) delete process.env[k]; });
const iso = (t) => new Date(t).toISOString();
const stop = (root, name, kind, t, more = {}) => B.line({ type: 'stop', at: iso(t), session: B.id(kind, root, name), kind, name, over: 'processes', used: 912, bound: 800, processes: 900, ...more }, { roots: [{ root, name: 'alpha' }] });
const jsonl = (ls) => ls.map((l) => `${JSON.stringify(l)}\n`).join('');
const text = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };

// A project, its machine folder, and stops in it. ago: hours ago, one a stop
const PORT = process.env.DEVTEAM_HUB_PORT ?? '4320';
const machineAt = (home) => {
  const dir = path.join(home, '.devteam', `machine-${PORT}`), put = (f, s) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
  return { dir, put, clears: () => { try { return JSON.parse(text(path.join(dir, 'bounds-starts.json'))).clears; } catch { return null; } } };
};
const held = (m, root, name, kind = 'worker', ago = [3, 2, 1]) => m.put('bounds.jsonl', text(path.join(m.dir, 'bounds.jsonl')) + jsonl(ago.map((h) => stop(root, name, kind, Date.now() - h * HOUR))));
const T = 'sh-01-a';
function project(name) {
  const F = threadsFixture(name, { home: true }), root = fs.realpathSync(F.old), m = machineAt(path.join(F.base, 'home'));
  F.sup(['feature', 'add', 'hold', '--json', JSON.stringify({ title: 'Hold', goals: [F.goal], stories: [{ id: 'SH-S1', text: 'a hold', release: 'v1.0.0' }] })]);
  F.sup(['ticket', 'add', T, '--json', JSON.stringify({ title: T, feature: 'hold', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SH-S1'], depends_on: [], touches: ['a/**'], done_when: ['its test passes'] })]);
  const cli = (args, env = {}) => F.run(F.old, args, { DEVTEAM_ROLE: 'supervisor', ...env });
  const windows = () => (spawnSync('tmux', ['list-windows', '-t', `=${sessionOf(F.old, name)}`, '-F', '#W'], { env: F.env(), encoding: 'utf8' }).stdout ?? '').split('\n').filter(Boolean);
  const acts = (word) => json(F.sup(['log', '--type', 'act', '--json'])).filter((a) => a.what.startsWith(word)).map((a) => a.what);
  const close = (w) => spawnSync('tmux', ['kill-window', '-t', `=${sessionOf(F.old, name)}:${w}`], { env: F.env() });
  return { ...F, root, m, cli, windows, acts, close, tree: (n) => fs.existsSync(path.join(F.old, '.worktrees', n)) };
}
const WHY = '3 stops in 6 hours', AGAIN = 'one more stop since it was cleared';
const refuses = (r, name, why = WHY) => {
  assert.equal(r.status, 1, `${name} was not refused: ${(r.out || r.err).split('\n')[0].replace(/ at \/.*/, '')}`);
  assert.match(r.err, new RegExp(`^devteam: ${name} is held after ${why}: fix the cause, then start it with --cleared "<what changed>" \\(last [^)]*: 912 processes\\)$`, 'm'));
};

// Until a job is ended. b.jobs reads each process of the machine on the thread that the watch works on, so it is asked once a
// look: asked all the time, on a busy machine it keeps the watch from ever getting to its stop.
const ended = (b, w, job) => { let at = -1; return until(() => { if (w.looks === at) return false; at = w.looks; return !b.jobs(job).length; }, `${job} is stopped`); };
// E: the bed of the stop tests. Three stops 11 minutes apart on a given clock
const thrice = async (b, w, clock, s, n = 3, start = 1) => { for (let i = start; i < start + n; i++) { await s.start(`r${i}`, FEW(70)); await ended(b, w, `r${i}`); await until(() => w.lines().filter((l) => l.session === s.id(s.kind)).length >= i, `line ${i}`); clock.t += 11 * MIN; } };

test('E1 the third stop in 6 hours ends the agent, and its worktree, branch and conversation are still there; its neighbours live', { skip }, async (t) => {
  const clock = { t: Date.now() - 3 * DAY }, b = await bed(); t.after(b.end);
  const root = b.project('alpha'), git = (args, cwd = root) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd, encoding: 'utf8' }).trim();
  git(['init', '-q', '-b', 'main']); git(['commit', '-q', '--allow-empty', '-m', 'one']); git(['worktree', 'add', '-q', '-b', 'ticket/kit-1-a', '.worktrees/kit-1-a']);
  const wt = path.join(root, '.worktrees/kit-1-a'), talk = path.join(b.dir, 'conversation.jsonl');
  fs.writeFileSync(path.join(wt, 'work.txt'), 'half done'); fs.writeFileSync(talk, '{"said":"hello"}\n');
  const state = () => [git(['rev-parse', 'ticket/kit-1-a']), git(['status', '--porcelain'], wt), text(path.join(wt, 'work.txt')), text(talk)], was = state();
  const a = await b.session(root, 'kit-1-a'), c = await b.session(root, 'kit-2-c'), z = await b.session(b.project('beta'), 'kit-1-a');
  const w = b.watch({ clock, bounds: { processes: 50 } });
  await thrice(b, w, clock, a, 2); await until(() => w.looks > 5, 'looks'); assert.ok(lives(a.agent), 'two stops end no agent');
  // who has two stops is not closed by another's: not a by c's, nor c by a's third
  await thrice(b, w, clock, c, 2); assert.ok(lives(a.agent), "a neighbour's stop ends no agent");
  await thrice(b, w, clock, a, 1, 3);
  await until(() => !lives(a.agent), 'the agent is ended');
  await wait(600);
  assert.ok([c.agent, c.pane, z.agent, z.pane].every(lives), 'the neighbours live');
  assert.deepEqual(state(), was); assert.deepEqual(w.said, []);
  assert.equal(B.held({ id: a.id(), kind: 'worker' }, { stops: w.lines(), now: clock.t }).held, true);
});

test('E2 three stops in a supervisor end no agent, and with bounds off a worker with two gets no third; no other kind is ever held', { skip }, async (t) => {
  const clock = { t: Date.now() - 3 * DAY }, b = await bed(); t.after(b.end);
  const root = b.project('alpha'), sup = await b.session(root, 'supervisor', { DEVTEAM_ROLE: 'supervisor' }), a = await b.session(root, 'kit-1-a'); sup.kind = 'supervisor';
  // a supervisor is stopped past twice the bound
  const w = b.watch({ clock, bounds: { processes: 30 } });
  await thrice(b, w, clock, sup); await until(() => w.looks > 5, 'looks'); await wait(600); assert.ok(lives(sup.agent), 'a supervisor is never closed');
  assert.equal(w.lines().filter((l) => l.kind === 'supervisor').length, 3);
  await thrice(b, w, clock, a, 2);
  w.bounds({ processes: 30, off: true }); await a.start('r3', FEW(70)); const at = w.looks; await until(() => w.looks >= at + 5, 'looks with bounds off');
  assert.ok(lives(a.agent)); assert.equal(b.jobs('r3').length, 70); assert.equal(w.lines().filter((l) => l.kind === 'worker').length, 2);
  for (const kind of ['supervisor', 'check', 'owner', 'service']) assert.equal(B.held({ id: 'aaaaaaaa', kind }, { stops: [1, 2, 3].map((h) => ({ type: 'stop', over: 'memory', session: 'aaaaaaaa', at: iso(Date.now() - h * HOUR) })), now: Date.now() }).held, false, kind);
});

test('E5 the third stop ends the agent also while the stops file can\'t be written', { skip: skip || (process.getuid() === 0 && 'root writes to any file') }, async (t) => {
  const clock = { t: Date.now() - 3 * DAY }, b = await bed(); t.after(b.end);
  const machine = path.join(b.dir, 'machine'), f = path.join(machine, 'bounds.jsonl'); fs.mkdirSync(machine); fs.writeFileSync(f, ''); fs.chmodSync(f, 0o444);
  const a = await b.session(b.project('alpha'), 'kit-1-a'), w = b.watch({ clock, machine, bounds: { processes: 50 } });
  for (let i = 1; i <= 3; i++) {
    assert.ok(lives(a.agent), `before stop ${i}`);
    await a.start(`r${i}`, FEW(70)); await ended(b, w, `r${i}`);
    if (i < 3) { const at = w.looks; await until(() => w.looks >= at + 3, 'looks'); clock.t += 11 * MIN; }
  }
  await until(() => !lives(a.agent), 'the agent is ended'); assert.equal(text(f), '');
  fs.chmodSync(f, 0o644); await until(() => w.lines().length === 3, 'the lines, once they can be written');
});

test('E6 stops that are long gone from disk, and so is their clear, count no more', { skip }, async (t) => {
  const b = await bed(); t.after(b.end);
  const now = Date.now(), machine = path.join(b.dir, 'machine'), a = await b.session(b.project('alpha'), 'kit-1-a'), id = a.id('worker');
  fs.mkdirSync(machine); fs.writeFileSync(path.join(machine, 'bounds.jsonl'), jsonl([2, 1, 0].map((h) => ({ v: 1, type: 'stop', at: iso(now - 40 * DAY - h * HOUR), session: id, kind: 'worker', over: 'memory' }))));
  const clears = (l) => fs.writeFileSync(path.join(machine, 'bounds-starts.json'), JSON.stringify({ v: 1, clears: l })); clears([{ at: iso(now - 39 * DAY), session: id }]);
  const w = b.watch({ machine, bounds: { processes: 50 } }); await until(() => !w.lines().length, 'the old lines are gone', 10000); clears([]);
  await a.start('r1', FEW(70)); await until(() => w.lines().length === 1, 'its one stop'); await wait(600);
  assert.ok(lives(a.agent), 'one stop ends no agent');
});

test('E7 a third stop that is for temp files ends the agent too, and the files stay', { skip }, async (t) => {
  const clock = { t: Date.now() - 3 * DAY }, b = await bed(); t.after(b.end);
  const machine = path.join(b.dir, 'machine'), tmp = path.join(b.dir, 'tmp'), file = path.join(tmp, 'big'), root = b.project('alpha'), a = await b.session(root, 'kit-1-a'), c = await b.session(root, 'kit-2-c');
  const WRITER = [process.execPath, '-e', "const fs = require('fs'), fd = fs.openSync(process.argv[1], 'a'), b = Buffer.alloc(4 * 2 ** 20, 1); let n = 0; setInterval(() => { if (n < 800) { fs.writeSync(fd, b); n += 4; } }, 20)", file];
  fs.mkdirSync(machine); fs.mkdirSync(tmp); fs.writeFileSync(path.join(machine, 'bounds.jsonl'), jsonl([2, 1].map((h) => stop(root, 'kit-1-a', 'worker', clock.t - h * HOUR))));
  const w = b.watch({ clock, machine, tmp, bounds: { tmp: 40 * 2 ** 20 } }); await until(() => w.looks > 3, 'looks'); assert.ok(lives(a.agent), 'two stops end no agent');
  await a.start('fills', WRITER); await until(() => w.lines().length === 3, 'the third stop'); await until(() => !lives(a.agent), 'the agent is ended');
  assert.equal(w.lines()[2].over, 'tmp'); assert.deepEqual(b.jobs('fills'), []); assert.ok(fs.statSync(file).size > 40 * 2 ** 20, 'its file is there');
  await wait(600); assert.ok([c.agent, c.pane].every(lives), 'the neighbour lives'); assert.deepEqual(w.said, []);
});

// boundsStop over a made-up /proc: agent 10 of a held worker, and job 20
const made = (t, { deaf = false, sent = [], kind = 'worker', env = {}, askMs = 60, onKill } = {}) => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? '/tmp', 'sh-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (pid, { start = 50, name = 'x', ppid = 1 } = {}) => { fs.mkdirSync(path.join(dir, 'proc', String(pid)), { recursive: true }); const f = Array(50).fill('0'); f[0] = 'S'; f[1] = String(ppid); f[19] = String(start); fs.writeFileSync(path.join(dir, 'proc', String(pid), 'stat'), `${pid} (${name}) ${f.join(' ')}`); };
  const gone = (pid) => fs.rmSync(path.join(dir, 'proc', String(pid)), { recursive: true, force: true }), stat = (pid) => W.stat(pid, fs.readFileSync(path.join(dir, 'proc', String(pid), 'stat'), 'utf8'));
  put(9, { name: 'bash' }); put(10, { ppid: 9 }); put(20, { ppid: 10 });
  const id = 'aaaaaaaa', now = Date.now(), said = [], file = path.join(dir, 'bounds-frozen.json');
  const write = (ago) => fs.writeFileSync(path.join(dir, 'bounds.jsonl'), jsonl(ago.map((h) => ({ v: 1, type: 'stop', at: iso(now - h * HOUR), session: id, kind, over: 'memory' })))); write([2, 1]);
  const row = (pid, part) => ({ ...stat(pid), words: ['x'], memory: 1, part });
  const look = () => { const procs = [row(10), ...(fs.existsSync(path.join(dir, 'proc', '20')) ? [row(20)] : [])], jobs = procs.length > 1 ? [{ pid: 20, processes: 1, memory: 1, pids: [{ pid: 20, start: 50 }] }] : []; return { procs, table: new Map(procs.map((p) => [p.pid, p])), parts: new Map(procs.map((p) => [p.pid, { pid: p.pid, start: p.start, part: p.pid === 10 ? 'agent' : 'job', agent: p.pid === 10 }])), led: new Map([['20 50', '20 50']]), sessions: new Map([[id, { id, kind, agents: [10], jobs }]]) }; };
  const s = S.start((m) => said.push(m), { proc: path.join(dir, 'proc'), file, env, askMs, kill: (pid, sig) => { sent.push([pid, sig]); if (onKill?.(pid, sig)) return; if (sig === 'SIGKILL' || (sig === 'SIGTERM' && !deaf)) gone(pid); } });
  const blind = (pid) => { gone(pid); fs.mkdirSync(path.join(dir, 'proc', String(pid), 'stat'), { recursive: true }); };
  return { dir, put, gone, blind, said, sent, write, s, now, id, run: (more) => { const l = look(); return s.run(l, new Map([[id, S.groups(l.sessions.get(id), l.led)]]), { at: now, again: async () => look(), ...more }); } };
};
const toAgent = (m) => m.sent.filter((x) => x[0] === 10).map((x) => x[1]);

test('E3 the agent is asked to end, and killed when it has not after the wait; one whose id is another\'s by then, or that runs another program, is left', async (t) => {
  const a = made(t); await a.run(); assert.deepEqual(toAgent(a), ['SIGTERM'], 'the third stop asks the agent to end, and no more'); assert.ok(!a.sent.some((x) => x[0] === 9), 'the shell of its pane is left');
  const d = made(t, { deaf: true }); await d.run(); assert.deepEqual(toAgent(d), ['SIGTERM', 'SIGKILL'], 'one that is deaf to that is killed');
  for (const other of [{ start: 99 }, { name: 'tmux' }]) {
    const sent = [], m = made(t, { deaf: true, sent }), push = sent.push.bind(sent); sent.push = (x) => { const r = push(x); if (x[0] === 10) m.put(10, { ppid: 9, ...other }); return r; };
    await m.run(); m.s.wake(); assert.deepEqual(toAgent(m), ['SIGTERM'], JSON.stringify(other));
  }
  // ends by itself in time: no SIGKILL
  const slow = made(t, { askMs: 2000, onKill: (pid, sig) => pid === 10 && sig === 'SIGTERM' && !!setTimeout(() => slow.gone(10), 150) });
  await slow.run(); slow.s.wake(); assert.deepEqual(toAgent(slow), ['SIGTERM'], 'one that ends within the wait is not killed');
  // not even SIGKILL ends it at once (it waits for a disk): tried at each look, until it has gone
  const stuck = made(t, { onKill: (pid) => pid === 10 }); await stuck.run(); stuck.s.wake(); assert.deepEqual(toAgent(stuck), ['SIGTERM', 'SIGKILL', 'SIGKILL'], 'tried again at the next look');
  stuck.gone(10); stuck.s.wake(); assert.equal(toAgent(stuck).length, 3, 'and no more once it has gone');
  // whose process 10 is can't be read once the job is ended: no signal, until it can be read and is the agent
  for (const [back, then] of [[{}, ['SIGTERM']], [{ start: 99 }, []]]) {
    const u = made(t, { deaf: true, onKill: (pid, sig) => { if (pid === 20 && sig === 'SIGKILL') u.blind(10); } }); await u.run(); u.s.wake(); assert.deepEqual(toAgent(u), [], 'one that can\'t be read gets no signal');
    u.gone(10); u.put(10, { ppid: 9, ...back }); u.s.wake(); u.s.wake(); assert.deepEqual(toAgent(u), then, `the next looks: ${JSON.stringify(back)}`);
    await wait(80); u.s.wake(); assert.deepEqual(toAgent(u), then.length ? ['SIGTERM', 'SIGKILL'] : [], 'killed only once its own wait is over');
  }
  // cleared before it could be asked: left alone. Cleared after it was asked: it still ends. Another's clear, or one from before the stop, spares none
  for (const [asked, sigs, whose, after = 1000] of [[false, []], [true, ['SIGTERM', 'SIGKILL', 'SIGKILL']], [false, ['SIGTERM'], 'bbbbbbbb'], [false, ['SIGTERM'], undefined, -1000]]) {
    const u = made(t, { onKill: (pid, sig) => { if (pid === 20 && sig === 'SIGKILL' && !asked) u.blind(10); return pid === 10; } }); await u.run();
    fs.writeFileSync(path.join(u.dir, 'bounds-starts.json'), JSON.stringify({ v: 1, clears: [{ at: iso(u.now + after), session: whose ?? u.id }] }));
    if (!asked) { u.gone(10); u.put(10, { ppid: 9 }); } u.s.wake(); assert.deepEqual(toAgent(u), sigs, `cleared, asked before: ${asked}, ${whose ?? 'its own'}, ${after}`);
  }
  // not asked yet, and who is held can't be read by then, or bounds are off: it waits, and is asked once they are as they were
  for (const [f, bad, good] of [['bounds-starts.json', '{"v":1,"cle', '{"v":1}'], ['bounds.json', '{"v":1,"off":true}', '{"v":1}']]) {
    const u = made(t, { onKill: (pid, sig) => { if (pid === 20 && sig === 'SIGKILL') u.blind(10); } }); await u.run(); u.gone(10); u.put(10, { ppid: 9 });
    fs.writeFileSync(path.join(u.dir, f), bad); u.s.wake(); assert.deepEqual(toAgent(u), [], `no late signal: ${f}`);
    fs.writeFileSync(path.join(u.dir, f), good); u.s.wake(); assert.deepEqual(toAgent(u), ['SIGTERM'], `asked after all: ${f}`);
  }
  // in a test, only what stands under the named process: the job does, the agent doesn't
  const g = made(t, { env: { DEVTEAM_TEST_BOUNDS_ROOT: '10' } }); await g.run(); assert.ok(g.sent.length); assert.deepEqual(toAgent(g), [], 'an agent outside the test is left');
  // stops that the watch has and couldn't write
  const full = made(t); full.write([]); await full.run({ stops: [2, 1].map((h) => ({ type: 'stop', at: iso(full.now - h * HOUR), session: full.id, kind: 'worker', over: 'memory' })) }); assert.deepEqual(toAgent(full), ['SIGTERM'], 'stops that are not on disk count');
  const two = made(t); two.write([1]); await two.run(); assert.deepEqual(toAgent(two), [], 'two stops end no agent');
  for (const kind of ['supervisor', 'check']) { const k = made(t, { kind }); await k.run(); assert.deepEqual(k.sent.map((x) => x[0] === 10), k.sent.map(() => false), `the third stop of a ${kind}`); assert.ok(k.sent.length); }
});

test('E4 a session that was cleared is closed again by one more stop; where who is held can\'t be read none is closed', async (t) => {
  const c = made(t); c.write([5.5, 5, 4.5]); fs.writeFileSync(path.join(c.dir, 'bounds-starts.json'), JSON.stringify({ v: 1, clears: [{ at: iso(c.now - 4 * HOUR), session: c.id }] }));
  await c.run(); assert.deepEqual(toAgent(c), ['SIGTERM'], 'one more within 6 hours of the clear');
  const late = made(t); late.write([12, 11.5, 11]); fs.writeFileSync(path.join(late.dir, 'bounds-starts.json'), JSON.stringify({ v: 1, clears: [{ at: iso(late.now - 7 * HOUR), session: late.id }] }));
  await late.run(); assert.deepEqual(toAgent(late), [], 'later than that it is the first of three');
  const u = made(t); fs.writeFileSync(path.join(u.dir, 'bounds-starts.json'), '{"v":1,'); await u.run(); assert.deepEqual(toAgent(u), [], 'the clears can\'t be read');
  fs.writeFileSync(path.join(u.dir, 'bounds-starts.json'), '{"v":1}'); u.s.wake(); assert.deepEqual(toAgent(u), [], 'nor is it closed later for a stop of then');
});

test('G1 each way to start a held worker or planner by hand is refused with why and the way out, and starts nothing', { skip: noTmux }, async (t) => {
  const F = project('shgate');
  try {
    held(F.m, F.root, T); held(F.m, F.root, 'big', 'planner');
    const nothing = (n) => { assert.equal(F.tree(n), false, 'no worktree'); assert.deepEqual(F.windows(), [], 'no window'); assert.deepEqual(F.acts('made '), []); };
    for (const args of [[], ['--resume'], ['--force'], ['--resume', '--force'], ['--for', 'auto-start', '--why', 'room']]) await t.test(`worker ${args.join(' ')}`, () => { refuses(F.cli(['worker', T, ...args]), T); nothing(T); });
    for (const args of [['--goal', F.goal], ['--resume'], ['--force', '--goal', F.goal]]) await t.test(`planner ${args[0]}`, () => { refuses(F.cli(['planner', 'big', ...args]), 'plan-big'); nothing('plan-big'); });
    await t.test('another session of the project starts', () => { const r = F.cli(['planner', 'small', '--goal', F.goal]); assert.equal(r.status, 0, r.err); assert.ok(F.windows().includes('plan-small')); });
  } finally { F.done(); }
});

test('G2 the tick\'s relaunch, a fresh one and an in-pane restart are refused, and what runs in the pane runs on', { skip: noTmux }, async (t) => {
  const F = fixture('shtick'), home = F.env().HOME, m = machineAt(home), root = fs.realpathSync(F.root), id = 'demo-31-held-with-a-name-as-long-as-the-longest-is';
  try {
    assert.equal(id.length, 50); held(m, root, id, 'worker', [5, 4.5, 4, 1]); m.put('bounds-starts.json', JSON.stringify({ v: 1, clears: [{ at: iso(Date.now() - 3 * HOUR), session: B.id('worker', root, id) }] }));
    F.worker(id, { at: iso(Date.now() - HOUR) });
    await t.test('the tick', () => {
      F.tick({ ...UNDER(F), DEVTEAM_MACHINE_STARTED: iso(Date.now() - 30 * MIN) });
      const said = json(F.run(['log', '--type', 'observation', '--json']).stdout).filter((o) => o.kind === 'session-relaunched' && o.subject === id);
      assert.equal(said.length, 1); assert.match(said[0].detail, new RegExp(`could not be relaunched: devteam: ${id} is held after ${AGAIN}: fix the cause, then start it with --cleared "<what changed>"`), 'whole, in the first 200 characters that the tick keeps');
      assert.deepEqual(F.relaunched(), []); assert.ok(!F.windows().includes(id));
    });
    const no = (args) => { const r = F.run(['worker', id, ...args]); refuses({ status: r.status, err: r.stderr, out: r.stdout }, id, AGAIN); assert.deepEqual(F.relaunched(), []); };
    await t.test('--if-gone --fresh', () => no(['--resume', '--if-gone', '--fresh']));
    F.agent(id, ['at work']); const pid = () => spawnSync('tmux', ['list-panes', '-t', `=${F.session}:${id}`, '-F', '#{pane_pid}'], { encoding: 'utf8' }).stdout.trim(), was = pid();
    assert.match(was, /^\d+$/);
    for (const args of [['--replace-agent'], ['--replace-agent', '--fresh'], []]) await t.test(`in its pane ${args.join(' ')}`, () => { no(['--resume', ...args]); assert.equal(pid(), was); });
  } finally { fs.rmSync(path.join(home, '.devteam'), { recursive: true, force: true }); F.done(); }
});

test('C1 --cleared with words starts a held one, fresh or resumed, and is an act with the words; without words it is refused; one more stop holds it again', { skip: noTmux }, async (t) => {
  const F = project('shclear');
  try {
    held(F.m, F.root, T); held(F.m, F.root, 'big', 'planner');
    for (const args of [['--cleared'], ['--cleared', ' ']]) { const r = F.cli(['worker', T, ...args]); assert.equal(r.status, 1); assert.match(r.err, /--cleared needs words: what changed since sh-01-a was held\. Nothing was started/); assert.equal(F.m.clears(), null); assert.equal(F.tree(T), false); }
    const auto = F.cli(['worker', T, '--for', 'auto-start', '--why', 'room', '--cleared', 'x']); assert.equal(auto.status, 1); assert.match(auto.err, /an automatic start has nothing to say/);
    const starts = (role, id, name, args, n) => {
      const words = `fixed the loop, ${role} ${n}`, r = F.cli([role, id, ...args, '--cleared', words]);
      assert.equal(r.status, 0, r.err); assert.match(r.out, /is no longer held; one more stop within 6 hours holds it again/); assert.ok(F.windows().includes(name));
      assert.deepEqual(F.acts(`cleared the hold on ${role} ${name}`).at(-1), `cleared the hold on ${role} ${name}: ${words}`); assert.equal(F.m.clears().filter((c) => c.session === B.id(role, F.root, id)).length, n);
      F.close(name);
    };
    await t.test('a worker, fresh', () => starts('worker', T, T, [], 1));
    await t.test('a planner, fresh', () => starts('planner', 'big', 'plan-big', ['--goal', F.goal], 1));
    await t.test('and it starts as ever after that', () => { const r = F.cli(['worker', T, '--resume']); assert.equal(r.status, 0, r.err); F.close(T); });
    held(F.m, F.root, T, 'worker', [-0.0001]); held(F.m, F.root, 'big', 'planner', [-0.0001]); await wait(500);
    await t.test('one more stop holds it', () => { const r = F.cli(['worker', T, '--resume']); refuses(r, T, AGAIN); });
    await t.test('a worker, resumed', () => starts('worker', T, T, ['--resume'], 2));
    await t.test('a planner, resumed', () => starts('planner', 'big', 'plan-big', ['--resume'], 2));
    await t.test('one that is not held starts, and nothing is cleared', () => { const r = F.cli(['worker', T, '--resume', '--cleared', 'nothing']); assert.equal(r.status, 0, r.err); assert.match(r.err, /sh-01-a is not held: nothing was cleared/); assert.equal(F.m.clears().length, 4); });
  } finally { F.done(); }
});

test('C2 a clear that can\'t be written starts nothing; what else is in the file stays, and a clear goes when it is old and none of its stops is left', async (t) => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? '/tmp', 'sh-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const C = boundsFile.boundsCommand, f = path.join(dir, 'bounds-starts.json'), now = Date.now(), at = iso(now), old = iso(now - 40 * DAY);
  fs.writeFileSync(path.join(dir, 'bounds.jsonl'), jsonl([{ v: 1, type: 'stop', at: iso(now - 41 * DAY), session: 'bbbbbbbb', kind: 'worker', over: 'memory' }]));
  fs.writeFileSync(f, JSON.stringify({ v: 1, starts: [1], clears: [{ at: old, session: 'aaaaaaaa' }, { at: old, session: 'bbbbbbbb' }] }));
  let n = 0;
  assert.equal(C.clear(dir, 'cccccccc', at, () => { n++; assert.ok(!fs.existsSync(`${f}.lock`), 'the act is written outside the lock'); }), null); assert.equal(n, 1);
  assert.deepEqual(JSON.parse(text(f)), { v: 1, starts: [1], clears: [{ at: old, session: 'bbbbbbbb' }, { at, session: 'cccccccc' }] }, 'the new clear, the old one that is needed, and what else was there');
  const was = text(f); assert.match(C.clear(dir, 'dddddddd', at, () => { throw new Error('no log'); }), /^the log can't be written \(no log\)$/); assert.equal(text(f), was, 'no clear without its act');
  // the log refuses by ending the process
  const child = (then, more = {}) => [process.execPath, ['--input-type=module', '-e', `import { boundsCommand as C } from ${JSON.stringify(new URL('../docs/devteam/scripts/lib/hub/bounds.mjs', import.meta.url).href)}; const no = C.clear(${JSON.stringify(dir)}, 'eeeeeeee', ${JSON.stringify(at)}, () => { ${then} }); if (no) { console.log(no); process.exit(3); }`], { encoding: 'utf8', ...more }];
  assert.equal(spawnSync(...child('process.exit(7)')).status, 7); assert.equal(text(f), was); assert.deepEqual(fs.readdirSync(dir).sort(), ['bounds-starts.json', 'bounds.jsonl'], 'a start that ends at its act leaves nothing behind');
  // another start has the lock: this one waits for it, and then both are there
  fs.mkdirSync(`${f}.lock`); let said = ''; const c = spawn(...child('console.log("act")')); c.stdout.on('data', (x) => { said += x; }); const end = new Promise((r) => c.on('exit', r));
  await until(() => said.includes('act'), 'its act'); await wait(400); assert.equal(text(f), was, 'it waits for the lock');
  const o = JSON.parse(was); o.clears.push({ at, session: 'ffffffff' }); fs.writeFileSync(f, JSON.stringify(o)); fs.rmdirSync(`${f}.lock`);
  assert.equal(await end, 0, said); assert.deepEqual(JSON.parse(text(f)).clears.slice(-2).map((x) => x.session), ['ffffffff', 'eeeeeeee']);
  if (process.getuid() !== 0) { fs.chmodSync(dir, 0o555); try { assert.match(C.clear(dir, 'dddddddd', at, () => { n++; }), /can't be written \(EACCES\)/); assert.equal(n, 1, 'no act where no clear can be written'); } finally { fs.chmodSync(dir, 0o755); } }
  fs.rmSync(f); fs.mkdirSync(path.join(f, 'x'), { recursive: true }); assert.match(C.clear(dir, 'dddddddd', at, () => { n++; }), /can't be read|can't be written/); assert.equal(n, 1);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['bounds-starts.json', 'bounds.jsonl'], 'nothing is left behind');
});

test('T1 each tick prints the project\'s held sessions with the way out, until they are cleared; V1 machine memory --bounds goes by the clears too; with bounds off nothing is held', { skip: noTmux }, async (t) => {
  const F = project('shshow');
  try {
    held(F.m, F.root, T); held(F.m, F.root, 'big', 'planner'); held(F.m, '/elsewhere', 'kit-9-z'); held(F.m, F.root, 'two-only', 'worker', [2, 1]); held(F.m, F.root, 'supervisor', 'supervisor');
    // what the last prune left: first with nothing it needs, as from a run that said none. Never no file: that tick would start a real prune
    const pruned = (o) => fs.writeFileSync(path.join(F.base, 'home', '.devteam', `prune-${PORT}.json`), JSON.stringify({ v: 1, at: iso(Date.now()), ...o }));
    const tick = () => { const r = F.cli(['observe-metrics'], { DEVTEAM_PRUNE_DUTY: 'on', DEVTEAM_PRUNE_TICK_S: '99999' }); assert.equal(r.status, 0, r.err); return { lines: r.out.split('\n').filter((l) => l.startsWith('held: ')), err: r.err }; };
    const row = (role, id) => new RegExp(`^held: ${role} ${id} is held after 3 stops in 6 hours \\(last .*\\)\\. Fix the cause, then start it with: ${role} ${id} --resume --cleared "<what changed>"$`);
    const shown = () => JSON.parse(F.sup(['machine', 'memory', '--bounds', '--json'])).held.map((h) => h.name).sort();
    for (const o of [{}, { needs: [] }]) { pruned(o); const { lines } = tick(); assert.equal(lines.length, 2, `two held sessions printed: ${lines.length}: ${lines.join('\n')}`); assert.match(lines[0], row('worker', T)); assert.match(lines[1], row('planner', 'big')); }
    assert.deepEqual(shown(), ['big', 'kit-9-z', T].sort());
    F.m.put('bounds.json', '{"v":1,"off":true}');
    await t.test('bounds off', () => { assert.deepEqual(tick().lines, []); assert.deepEqual(shown(), []); const r = F.cli(['worker', T]); assert.equal(r.status, 0, r.err); F.close(T); });
    F.m.put('bounds.json', '{"v":1}');
    assert.equal(tick().lines.length, 2, 'bounds turned off end no hold');
    assert.equal(F.cli(['worker', T, '--resume', '--cleared', 'the loop is fixed']).status, 0);
    const { lines } = tick(); assert.equal(lines.length, 1); assert.match(lines[0], row('planner', 'big')); assert.deepEqual(shown(), ['big', 'kit-9-z']);
    F.m.put('bounds-starts.json', '{"v":1,"cle'); const u = tick(); assert.deepEqual(u.lines, []); assert.match(u.err, /whether a session is held can't be told/, 'a file that can\'t be read is said at the tick');
  } finally { F.done(); }
});

test('R1 --end and --remove work on a held session', { skip: noTmux }, () => {
  const F = project('shend');
  try {
    assert.equal(F.cli(['worker', T]).status, 0); held(F.m, F.root, T);
    const e = F.cli(['worker', T, '--end', '--reason', 'held']); assert.equal(e.status, 0, e.err); assert.match(e.out, /ended worker sh-01-a/); assert.ok(!F.windows().includes(T)); assert.ok(F.tree(T));
    const r = F.cli(['worker', T, '--remove', '--force']); assert.equal(r.status, 0, r.err); assert.equal(F.tree(T), false);
  } finally { F.done(); }
});

test('M1 a cleared session\'s old lines go after 30 days, and a held one\'s stay', () => {
  const now = Date.now(), l = (id, d, h = 0) => JSON.stringify({ v: 1, type: 'stop', at: iso(now - d * DAY - h * HOUR), session: id, kind: 'worker', over: 'memory' }), of = (id) => [2, 1, 0].map((h) => l(id, 40, h)), all = `${[...of('aaaaaaaa'), ...of('bbbbbbbb')].join('\n')}\n`;
  assert.equal(W.trim(all, now), all, 'both held'); assert.equal(W.trim(all, now, [{ at: iso(now - 39 * DAY), session: 'aaaaaaaa' }]), `${of('bbbbbbbb').join('\n')}\n`, 'the cleared one\'s are still there');
});

test('M2 the watch drops a cleared session\'s old lines as it starts, and keeps a held one\'s', { skip }, async (t) => {
  const b = await bed(); t.after(b.end);
  const now = Date.now(), machine = path.join(b.dir, 'machine'), l = (id, h) => JSON.stringify({ v: 1, type: 'stop', at: iso(now - 40 * DAY - h * HOUR), session: id, kind: 'worker', over: 'memory' });
  fs.mkdirSync(machine); fs.writeFileSync(path.join(machine, 'bounds.jsonl'), `${['aaaaaaaa', 'bbbbbbbb'].flatMap((id) => [2, 1, 0].map((h) => l(id, h))).join('\n')}\n`);
  fs.writeFileSync(path.join(machine, 'bounds-starts.json'), JSON.stringify({ v: 1, clears: [{ at: iso(now - 39 * DAY), session: 'aaaaaaaa' }] }));
  const w = b.watch({ machine }); await until(() => w.lines().length < 6, 'the old lines of the cleared one are gone', 10000);
  assert.deepEqual(w.lines().map((x) => x.session), ['bbbbbbbb', 'bbbbbbbb', 'bbbbbbbb']);
});

test('U1 a stops file or a file of clears that can\'t be read never blocks a start, and that is said', { skip: noTmux }, async (t) => {
  const F = project('shblind');
  try {
    const dir = (f) => { fs.rmSync(path.join(F.m.dir, f), { recursive: true, force: true }); fs.mkdirSync(path.join(F.m.dir, f), { recursive: true }); };
    const bad = { 'a stops file that is a folder': () => dir('bounds.jsonl'), 'a torn file of clears': () => F.m.put('bounds-starts.json', '{"v":1,"cle'), 'an empty one': () => F.m.put('bounds-starts.json', ''), 'a newer kit\'s': () => F.m.put('bounds-starts.json', '{"v":2}'), 'a folder': () => dir('bounds-starts.json') };
    let args = ['worker', T];
    for (const [what, make] of Object.entries(bad)) await t.test(what, () => {
      fs.rmSync(F.m.dir, { recursive: true, force: true }); held(F.m, F.root, T); make();
      const r = F.cli(args); assert.equal(r.status, 0, r.err); assert.match(r.err, /whether sh-01-a is held can't be told, so it starts/); assert.ok(F.windows().includes(T)); F.close(T); args = ['worker', T, '--resume'];
    });
    await t.test('torn lines beside three whole ones still hold', () => { fs.rmSync(F.m.dir, { recursive: true, force: true }); F.m.put('bounds.jsonl', '{"v":1,"ty\n'); held(F.m, F.root, T); refuses(F.cli(args), T); });
    await t.test('no file at all', () => { fs.rmSync(F.m.dir, { recursive: true, force: true }); const r = F.cli(args); assert.equal(r.status, 0, r.err); assert.ok(!/held/.test(r.err)); });
  } finally { F.done(); }
});
