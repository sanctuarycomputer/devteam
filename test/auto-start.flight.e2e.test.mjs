// Auto-start's starts in flight (supervisor.md §5, Auto-start), end to end on a fleet:
// - a start that fails is said once, in the tick that finds it failed, and is not launched again in
//   that tick or for 30 minutes; its log keeps every attempt's words; a bare launch is no wake
//   (final reviews a3 F1/F2, b3 F1);
// - the kit's own start in flight counts as running in ready (its count, the cap, off the list) and
//   the room-freed wake names it (b3 F2);
// - every worker <id> writes its run/starting marker while it sets up, and removes it on exit (a3 F3);
//   a second worker <id> of the same ticket, refused, leaves the kit's start counted (a4 F1); metrics'
//   idle-capacity and the ticket's move count a start in flight as ready does (a4 F2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fleetFixture, json, hasTmux, until } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const G = 1024 ** 3;
const SUP = { DEVTEAM_ROLE: 'supervisor' };

// A fleet with a fake cgroup (12 CPUs, memory the test sets) and load, settings it can change on main,
// tickets, a back-dated log, and the auto-start state's clocks it can move back.
function fleet(name) {
  const F = fleetFixture(name);
  const { old, ok } = F;
  const cg = fs.mkdtempSync(path.join(F.base, 'cgroup-'));
  const use = (inUse, max = 48 * G) => {
    fs.writeFileSync(path.join(cg, 'memory.max'), `${max}\n`);
    fs.writeFileSync(path.join(cg, 'memory.current'), `${Math.round(inUse + G)}\n`);
    fs.writeFileSync(path.join(cg, 'memory.stat'), `anon ${Math.round(inUse)}\nfile ${G}\n`);
  };
  fs.writeFileSync(path.join(cg, 'cpu.max'), '1200000 100000\n');
  const loadFile = path.join(F.base, 'loadavg');
  fs.writeFileSync(loadFile, '6 6 6 3/900 12345\n');
  use(20 * G);
  const M = { ...SUP, DEVTEAM_CGROUP: cg, DEVTEAM_MEMINFO: path.join(F.base, 'none'), DEVTEAM_LOADAVG: loadFile, DEVTEAM_HOST_CPUS: '12' };
  const ticket = (id, extra = {}) => ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${id}/**`], done_when: ['the tidy check passes in CI'], ...extra })], SUP);
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  // settings, committed and pushed on main (where max_active_tickets and worktree_setup apply)
  const onMain = (patch) => {
    const text = cliRead(fs.readFileSync, fs, sf, 'utf8');
    const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text);
    fs.writeFileSync(sf, text.replace(block[1], JSON.stringify({ ...JSON.parse(block[1]), ...patch }, null, 2)));
    F.g(['commit', '-qm', 'settings', '--', 'docs/devteam/project/settings.md'], old);
    F.g(['push', '-q', 'origin', 'main'], old);
  };
  const stateFile = path.join(old, 'docs/devteam/run/auto-start.json');
  const state = () => JSON.parse(cliRead(fs.readFileSync, fs, stateFile, 'utf8'));
  const edit = (f) => { const s = state(); f(s); fs.writeFileSync(stateFile, JSON.stringify(s)); };
  // every ready ticket seen ready on every tick for 10 minutes
  const age = () => edit((s) => { for (const t of Object.values(s.tickets)) if (Number.isFinite(t.first)) t.first -= 10 * 60000; });
  const logDir = path.join(old, 'docs/devteam/run/log');
  const backdate = () => {
    const back = new Date(Date.now() - 20 * 60000).toISOString();
    for (const f of fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl'))) {
      const p = path.join(logDir, f);
      fs.writeFileSync(p, cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => (l ? JSON.stringify({ ...JSON.parse(l), at: back }) : l)).join('\n'));
    }
  };
  const starting = path.join(old, 'docs/devteam/run/starting');
  const markers = () => { try { return fs.readdirSync(starting).filter((n) => n.endsWith('.json')); } catch { return []; } };
  // a ticket's markers, one a process: <id>.<pid>.json
  const markersOf = (id) => markers().filter((n) => n.startsWith(`${id}.`)).map((n) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(starting, n), 'utf8')));
  const autoActs = () => json(ok(old, ['log', '--type', 'act', '--json'])).filter((a) => a.class === 'worker-slots' && a.for === 'auto-start');
  return { ...F, M, use, ticket, onMain, state, edit, age, backdate, starting, markers, markersOf, autoActs, W: { ...M, DEVTEAM_TEST_WAIT_CYCLE_MS: '2000' } };
}

test('auto-start: a failed start is said once and not launched again that tick, its log kept; a bare launch is no wake', { skip: !hasTmux && 'no tmux' }, async () => {
  const F = fleet('auto-start-fail');
  const { old, ok, M, W } = F;
  try {
    F.onMain({ auto_start_ready: 'always', worktree_setup: 'echo setup-broke-here; exit 3' });
    F.ticket('ch-01-a');
    F.backdate();
    assert.equal(ok(old, ['auto-start-tick'], M), '');
    F.age();
    assert.match(ok(old, ['auto-start-tick'], M), /^auto-start: starting ch-01-a: ready 1\d min;/m);
    // a launch alone is no wake: wait would say "could not start" with nothing under it (a3 F2)
    assert.deepEqual(F.state().wakes ?? [], [], 'no wake for a bare launch');
    assert.equal(F.state().pending.id, 'ch-01-a');
    const logFile = path.join(old, 'docs/devteam/run/auto-start/ch-01-a.log');
    await until(() => !F.markers().length && /worktree_setup failed/.test(cliRead(fs.readFileSync, fs, logFile, 'utf8')), 'the start to fail');
    // the next tick (a minute on, the start long gone): the failure is said, and nothing is launched
    F.edit((s) => { s.pending.at = new Date(Date.now() - 60000).toISOString(); s.at -= 60000; });
    F.age();
    const said = ok(old, ['auto-start-tick'], M);
    assert.match(said, /^auto-start: could not start ch-01-a: worktree_setup failed in /m);
    assert.doesNotMatch(said, /starting ch-01-a/, 'a failed start is not launched again in the tick that finds it failed');
    assert.equal(F.state().pending, undefined);
    assert.ok(Number.isFinite(F.state().tickets['ch-01-a'].failed_at));
    assert.equal(F.markers().length, 0);
    // its log holds the attempt's words, under its heading
    const log = cliRead(fs.readFileSync, fs, logFile, 'utf8');
    assert.match(log, /^--- auto-start of ch-01-a at \S+: ready 1\d min/m);
    assert.match(log, /setup-broke-here/);
    // later ticks, stable and with room: not tried again within 30 minutes
    F.age();
    assert.doesNotMatch(ok(old, ['auto-start-tick'], M), /starting/);
    // wait says the failure, once, with its words
    const w = ok(old, ['wait', '--minutes', '1'], W);
    assert.match(w, /^auto-start could not start ch-01-a:$/m);
    assert.match(w, /^ {2}auto-start could not start ch-01-a: worktree_setup failed in /m);
    assert.equal(F.autoActs().length, 0);
    // 30 minutes on, it is tried again, and its log keeps the first attempt's words beside the second's
    F.edit((s) => { s.tickets['ch-01-a'].failed_at -= 31 * 60000; });
    F.age();
    assert.match(ok(old, ['auto-start-tick'], M), /^auto-start: starting ch-01-a: /m);
    await until(() => !F.markers().length && (cliRead(fs.readFileSync, fs, logFile, 'utf8').match(/worktree_setup failed/g) ?? []).length === 2, 'the second start to fail');
    assert.equal((cliRead(fs.readFileSync, fs, logFile, 'utf8').match(/^--- auto-start of ch-01-a at /gm) ?? []).length, 2, 'both attempts, each under its heading');
  } finally { F.done(); }
});

test('auto-start: its start in flight counts as running in ready and the freed wake names it; every worker start marks itself while it sets up', { skip: !hasTmux && 'no tmux' }, async () => {
  const F = fleet('auto-start-flight');
  const { old, ok, run, M, W } = F;
  try {
    F.onMain({ auto_start_ready: 'when-freed', max_active_tickets: 1, worktree_setup: 'sleep 45' });
    F.ticket('ch-01-a');
    F.ticket('ch-02-b');
    F.backdate();
    // memory over the ceiling: both wait for room; back under: room freed, one starts
    F.use(40 * G);
    assert.equal(ok(old, ['auto-start-tick'], M), '');
    F.age();
    assert.equal(F.state().blocked, true);
    F.use(33 * G);
    const said = ok(old, ['auto-start-tick'], M);
    const id = /^auto-start: starting (ch-0[12]-[ab]): /m.exec(said)?.[1];
    assert.ok(id, said);
    const other = id === 'ch-01-a' ? 'ch-02-b' : 'ch-01-a';
    assert.match(said, new RegExp(`^auto-start: room freed: 1 ready besides ${id}, starting$`, 'm'));
    // the kit's start is in its worktree_setup: its marker is written by worker <id> itself
    await until(() => F.markersOf(id).length === 1, 'its marker');
    const [mk] = F.markersOf(id);
    assert.equal(F.state().pending.pid, mk.pid, "the marker is the tick's own child's");
    assert.equal(mk.role, 'worker');
    assert.equal(mk.id, id);
    assert.equal(mk.by, 'auto-start');
    // ready counts it as running: active 1/1, off the list, named as starting
    const r = json(ok(old, ['ready', '--json'], SUP));
    assert.deepEqual(r.active, [id]);
    assert.deepEqual(r.starting, [id]);
    assert.deepEqual(r.ready.map((x) => x.id), [other]);
    const text = ok(old, ['ready'], SUP);
    assert.match(text, /^active workers: 1\/1$/m);
    assert.match(text, new RegExp(`^starting {3}${id} {2}\\(its worker is setting up, started by the kit's auto-start: it counts as running\\)$`, 'm'));
    // metrics and the ticket's move read it the same way: no idle capacity at 1/1, and its move is Starting (a4 F2)
    assert.deepEqual(json(ok(old, ['metrics', '--json'], SUP)).findings.filter((f) => f.kind === 'idle-capacity'), [], 'no idle-capacity while the start sets up');
    const mv = json(ok(old, ['moves', '--json'], SUP)).moves;
    assert.equal(mv.find((x) => x.subject === `ticket:${id}`)?.move, 'starting');
    assert.equal(mv.find((x) => x.subject === `ticket:${other}`)?.move, 'waits-for-slot');
    // the freed wake names the start under way, and leaves it out of the ready count
    const w = ok(old, ['wait', '--minutes', '1'], W);
    assert.match(w, new RegExp(`^room freed: 1 ready; auto-start starting ${id}:$`, 'm'));
    assert.match(w, new RegExp(`^ {2}room freed: 1 ready besides ${id}, which auto-start is starting \\(`, 'm'));
    assert.match(w, new RegExp(`^ {2}auto-start is starting ${id}: ready 1\\d min, after it waited for room; .*it counts as running in ready`, 'm'));
    // the supervisor's own worker <id> of the same ticket, refused (memory over the ceiling), leaves the
    // kit's start counted: its marker, ready's 1/1, and a tick a minute on records no failure and launches nothing (a4 F1)
    F.use(40 * G);
    const second = run(old, ['worker', id], M);
    assert.notEqual(second.status, 0);
    assert.match(second.err, /memory/);
    F.use(33 * G);
    assert.equal(F.markersOf(id).length, 1, "the kit's marker stays");
    assert.equal(F.markersOf(id)[0].pid, mk.pid);
    const r2 = json(ok(old, ['ready', '--json'], SUP));
    assert.deepEqual([r2.active, r2.starting], [[id], [id]]);
    F.edit((s) => { s.pending.at = new Date(Date.now() - 60000).toISOString(); s.at -= 60000; for (const t of Object.values(s.tickets)) if (Number.isFinite(t.first)) t.first -= 10 * 60000; });
    const t2 = ok(old, ['auto-start-tick'], M);
    assert.doesNotMatch(t2, /could not start|starting/, 'no false failure, no second start');
    assert.equal(F.state().pending?.id, id);
    // once it is done, the marker is gone and the next tick says it started
    await until(() => F.autoActs().length === 1, 'the start');
    await until(() => !F.markers().length, 'its marker to go');
    assert.match(ok(old, ['auto-start-tick'], M), new RegExp(`^auto-start: started ${id}: `, 'm'));

    // the supervisor's own worker <id> marks itself too, from its first step to its exit (a3 F3):
    // while it sets up, ready counts it and auto-start reads it as the supervisor's move now
    F.onMain({ max_active_tickets: null });
    F.ticket('ch-03-c');
    F.backdate();
    const child = spawn(process.execPath, [path.join(old, 'docs/devteam/scripts/devteam.mjs'), 'worker', 'ch-03-c'], { cwd: old, env: F.env(SUP), stdio: 'ignore' });
    const exited = new Promise((res) => child.on('exit', res));
    await until(() => F.markersOf('ch-03-c').length === 1, "the supervisor's start's marker");
    const [sm] = F.markersOf('ch-03-c');
    assert.deepEqual([sm.role, sm.id, sm.by, sm.pid], ['worker', 'ch-03-c', 'supervisor', child.pid]);
    assert.ok(json(ok(old, ['ready', '--json'], SUP)).starting.includes('ch-03-c'));
    assert.match(run(old, ['worker', other, '--for', 'auto-start', '--why', 'x'], M).err, /auto-start: the supervisor started, ended, held or released something in the last few minutes; nothing was started/);
    assert.equal(await exited, 0);
    assert.equal(F.markersOf('ch-03-c').length, 0, 'removed as it exits');
    // a marker whose process is gone (killed by a signal: no exit handler ran) is removed as it is read
    fs.writeFileSync(path.join(F.starting, 'ch-09-z.999999999.json'), JSON.stringify({ name: 'ch-09-z', role: 'worker', id: 'ch-09-z', by: 'supervisor', at: new Date().toISOString(), pid: 999999999 }));
    ok(old, ['ready', '--json'], SUP);
    assert.ok(!F.markers().includes('ch-09-z.999999999.json'), 'a dead marker is cleaned up');
    assert.deepEqual(json(ok(old, ['ready', '--json'], SUP)).starting, []);
  } finally { F.done(); }
});
