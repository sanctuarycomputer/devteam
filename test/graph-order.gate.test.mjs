// The moment code-writing begins is a gate (planning.md D4): a worker's own move into a code phase is
// refused while a live worker in the same repo holds a part its ticket names, logged as blocked behind
// it, with a move that waits and then tells it to go on. Both gates (that one and a build start) read
// the holders fresh under the repo's parts lock, so of two racing on one part exactly one goes; tmux
// unreadable counts every code-phase worker as holding. And graph --order's evidence hides nothing:
// every sentence in --json, a shared design's once, the ordering-only mark only about its own pair.
// Through the real CLI, with the clock moved forward (never slept).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { orderProject } from './lib/graph-order.mjs';

const which = (x) => spawnSync('sh', ['-c', `command -v ${x}`], { encoding: 'utf8' }).stdout.trim();
// a bin folder with git and a tmux whose -V fails (so a start that passes every check stops at "tmux
// not found"), after `slow` seconds; with unreadable, list-windows fails too, as a tmux that can't be read
function bin(P, name, { slow = 0, unreadable = false, stderr = null } = {}) {
  const dir = path.join(P.F.base, name);
  if (fs.existsSync(dir)) return dir;
  fs.mkdirSync(dir, { recursive: true });
  fs.symlinkSync(which('git'), path.join(dir, 'git'));
  const tmux = which('tmux');
  fs.writeFileSync(path.join(dir, 'tmux'), `#!/bin/sh\n[ "$1" = "-V" ] && { sleep ${slow}; exit 1; }\n${unreadable || stderr ? `[ "$1" = "list-windows" ] && { echo ${JSON.stringify(stderr ?? 'protocol version mismatch')} >&2; exit 1; }\n` : ''}exec ${JSON.stringify(tmux)} "$@"\n`, { mode: 0o755 });
  if (slow) fs.symlinkSync(which('sleep'), path.join(dir, 'sleep'));
  return dir;
}
const kit = (P) => path.join(P.F.old, 'docs/devteam/scripts/devteam.mjs');
const start = (P, args, dir = bin(P, 'no-start-bin')) => { const r = spawnSync(process.execPath, [kit(P), ...args], { cwd: P.F.old, env: { ...P.F.env(P.F.SUP), PATH: dir }, encoding: 'utf8' }); return { status: r.status, said: `${r.stdout}\n${r.stderr}` }; };
const startAsync = (P, args, dir) => new Promise((resolve) => {
  const c = spawn(process.execPath, [kit(P), ...args], { cwd: P.F.old, env: { ...P.F.env(P.F.SUP), PATH: dir } });
  let said = '';
  c.stdout.on('data', (d) => { said += d; });
  c.stderr.on('data', (d) => { said += d; });
  c.on('close', (status) => resolve({ status, said }));
});
// a worker's own phase command, in its session
const phase = (P, id, args, hours = 0) => P.raw(['phase', ...args], { hours, role: { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id } });
const phaseAsync = (P, id, args) => new Promise((resolve) => {
  const c = spawn(process.execPath, [kit(P), 'phase', ...args], { cwd: P.F.old, env: { ...P.F.env({ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id }) } });
  let said = '';
  c.stdout.on('data', (d) => { said += d; });
  c.stderr.on('data', (d) => { said += d; });
  c.on('close', (status) => resolve({ status, said }));
});

test('a worker\'s move into code is refused while a live worker holds a part it names: logged blocked behind it, its move waits then is owed, and once free it is told to go on', () => {
  const P = orderProject('phase-gate');
  P.ticket('g-01-a', 'hi', ['src/a.js']);
  P.ticket('g-02-b', 'lo', ['src/a.js']);
  P.ticket('g-03-c', 'lo', ['src/a.js']);
  P.ticket('g-04-d', 'lo', ['src/d.js']);
  // CP's F1 probe: A in spec, B started (spec too), both live; both log build: the second is refused
  P.run('g-01-a', 'spec');
  P.run('g-02-b', 'spec');
  assert.equal(phase(P, 'g-01-a', ['build', '--task', 'T1']).status, 0);
  const before = P.lines().filter((l) => l.type === 'phase').length;
  const no = phase(P, 'g-02-b', ['build', '--task', 'T1']);
  assert.notEqual(no.status, 0);
  assert.match(no.err, /g-02-b can't start writing code yet: its touches overlap g-01-a \(src\/a\.js\), whose worker is live\. Stay idle: change no file and log no phase\. You are resumed or sent a message when that window closes or that ticket merges/);
  const last = P.lines().filter((l) => l.type === 'phase' && l.by === 'g-02-b').pop();
  assert.deepEqual([last.to, last.parts_wait], ['blocked', { behind: ['g-01-a'], to: 'build' }]);
  assert.equal(P.lines().filter((l) => l.type === 'phase').length, before + 1, 'one line: the blocked one');
  // its move waits behind A, never quiet, with its parts field; waiting however long while A is
  // healthy (CY-F2), owed only once A itself is stuck (its worker stale, CY-F3)
  const m = P.move('g-02-b');
  assert.equal(m.words, 'Waits behind g-01-a: its touches overlap that ticket, live (src/a.js); it goes on to build once that window closes or that ticket merges');
  assert.deepEqual([m.quiet, m.flag, m.parts], [null, 'waiting', { behind: ['g-01-a'], by: 'holder', parts: ['src/a.js'], stuck: false }]);
  assert.equal(phase(P, 'g-01-a', ['build', '--task', 'T1b'], 2).status, 0);
  assert.equal(P.move('g-02-b', 2.25).flag, 'waiting', 'A logged 15 min ago: healthy, so B waits however long');
  const owed = P.move('g-02-b', 3);
  assert.deepEqual([owed.flag, owed.parts.stuck], ['owed', true], 'A silent past stale_after_minutes: B is owed');
  // the contract phase is gated too; --force goes, and says so
  const c = phase(P, 'g-03-c', ['contract']);
  assert.notEqual(c.status, 0);
  assert.match(c.err, /g-03-c can't start writing code yet/);
  const f = phase(P, 'g-03-c', ['contract', '--force']);
  assert.equal(f.status, 0, f.err);
  assert.equal(P.lines().filter((l) => l.type === 'phase' && l.by === 'g-03-c').pop().note, 'contract with --force while its touches overlap g-01-a, live');
  // a worker already writing code isn't gated again, though C now holds its part live beside it
  // (A's next task), nor is one apart (D)
  P.window('g-03-c');
  assert.equal(phase(P, 'g-01-a', ['build', '--task', 'T2']).status, 0);
  assert.equal(phase(P, 'g-04-d', ['build']).status, 0);
  // A's window closes and C's: A, down mid-build and first in the start order (its goal's priority),
  // is next in line on src/a.js, so B now waits behind it, its turn (CY-F5)
  P.close('g-01-a');
  P.close('g-03-c');
  const turn = P.move('g-02-b');
  assert.equal(turn.words, 'Waits behind g-01-a: that ticket is next in line on its parts (src/a.js); it goes on to build once it has gone');
  assert.deepEqual([turn.flag, turn.parts.by], ['waiting', 'turn']);
  assert.equal(P.move('g-01-a').move, 'resume-worker');
  // A merges: B (older than C, same priority) is next; it alone is told to go on, since its parts came
  // free when A merged (CY-F2), and C, down in contract, waits behind B
  const blockedAt = Date.parse(P.lines().filter((l) => l.type === 'phase' && l.by === 'g-02-b').pop().at ?? P.lines().filter((l) => l.type === 'phase' && l.by === 'g-02-b').pop().created_at);
  P.land('g-01-a', 0.5);
  const go = P.move('g-02-b', 1);
  assert.equal(go.move, 'send-next-step');
  assert.match(go.words, /^Tell it to go on to build: the parts it waited for are free/);
  assert.match(go.command, /^send g-02-b "The parts you waited for are free: log phase build and carry on" --kind ruling --go-on$/);
  assert.ok(Math.abs(Date.parse(go.since) - (Date.now() + 0.5 * 3600000)) < 120000 && Date.parse(go.since) > blockedAt + 0.4 * 3600000, `since is when A merged: ${go.since}`);
  const cm = P.move('g-03-c', 1);
  assert.equal(cm.words, 'Waits behind g-02-b: that ticket is next in line on its parts (src/a.js); resume it once it has gone');
  assert.match(start(P, ['worker', 'g-03-c', '--resume']).said, /g-03-c waits its turn behind g-02-b for src\/a\.js: that ticket is next in line on those parts/);
  assert.equal(phase(P, 'g-02-b', ['build', '--task', 'T1']).status, 0);
  // CP-F2: a parked worker resumed into a live window counts with the phase it parked in (build)
  P.ticket('g-05-e', 'hi', ['src/e.js']);
  P.ticket('g-06-f', 'lo', ['src/e.js']);
  P.phase('g-05-e', null, 'starting', 90000);
  P.phase('g-05-e', 'starting', 'build', 60000);
  P.phase('g-05-e', 'build', 'parked', 30000);
  P.window('g-05-e');
  const r = start(P, ['worker', 'g-06-f']);
  assert.match(r.said, /g-06-f waits behind g-05-e for src\/e\.js/);
});

test('two racing on one part: exactly one goes, at a start and at the phase gate (the parts lock); tmux unreadable fails closed', async () => {
  const P = orderProject('race');
  P.ticket('x-01-a', 'lo', ['src/a.js']);
  P.ticket('x-02-b', 'hi', ['src/a.js']);
  P.ticket('x-03-c', 'hi', ['src/c.js']);
  P.ticket('x-04-d', 'lo', ['src/c.js']);
  P.ticket('x-05-e', 'lo', ['src/a.js']);
  // x-01-a mid-build, x-02-b in plan, no window, and no launch of either by the kit: with no tmux
  // session at all, tmux says no window is open, so they are down and nothing holds (a worker the kit
  // launched before a restart is another case: graph-order.claim); x-05-e is refused only by its turn,
  // behind x-02-b (down in plan with its dependencies merged, first in the start order)
  P.run('x-01-a', 'build', 0, { window: false });
  P.run('x-02-b', 'plan', 0, { window: false });
  const none = start(P, ['worker', 'x-05-e']).said;
  assert.match(none, /x-05-e waits its turn behind x-02-b for src\/a\.js/, 'no session: down');
  assert.doesNotMatch(none, /live/);
  P.window('x-00-other');
  assert.match(start(P, ['worker', 'x-05-e']).said, /x-05-e waits its turn behind x-02-b for src\/a\.js/, 'the session up: down');
  P.window('x-02-b');
  // x-01-a's resume (next in line once x-02-b is live, so its turn check passes) races x-02-b's move into
  // build (live, in plan, checked as one of the queue: first in it by priority, so its turn check passes
  // too): the first to take the lock
  // marks its parts (the start in flight while a slow tmux runs on, or the build line), so the other is
  // refused behind it
  const slow = bin(P, 'slow-bin', { slow: 3 });
  const [rs, ph0] = await Promise.all([startAsync(P, ['worker', 'x-01-a', '--resume'], slow), phaseAsync(P, 'x-02-b', ['build'])]);
  const wentStart = /tmux not found/.test(rs.said), wentPhase = ph0.status === 0;
  assert.equal(wentStart + wentPhase, 1, `${rs.said}\n---\n${ph0.said}`);
  if (wentStart) assert.match(ph0.said, /x-02-b can't start writing code yet: its touches overlap x-01-a/);
  else assert.match(rs.said, /x-01-a waits behind x-02-b for src\/a\.js/);
  // x-02-b back out of build (as if it never got there), so the rest reads as before
  P.close('x-02-b');
  // the phase gate: two in plan, live, log build at once: exactly one builds, the other is blocked
  P.run('x-03-c', 'plan');
  P.run('x-04-d', 'plan');
  const ph = await Promise.all([phaseAsync(P, 'x-03-c', ['build']), phaseAsync(P, 'x-04-d', ['build'])]);
  assert.deepEqual(ph.map((r) => r.status === 0).sort(), [false, true], ph.map((r) => r.said).join('\n---\n'));
  const lasts = ['x-03-c', 'x-04-d'].map((id) => P.lines().filter((l) => l.type === 'phase' && l.by === id).pop().to).sort();
  assert.deepEqual(lasts, ['blocked', 'build']);
  // CP-F4: tmux can't be read: x-01-a and x-02-b (in a code phase, windows closed) count as holding
  assert.doesNotMatch(start(P, ['worker', 'x-05-e']).said, /live/, 'readable: their windows are closed, so nothing holds');
  const blind = start(P, ['worker', 'x-05-e'], bin(P, 'blind-bin', { unreadable: true }));
  assert.match(blind.said, /x-05-e waits behind x-0[12]-[ab] for src\/a\.js(; x-0[12]-[ab] for src\/a\.js)?: their touches overlap/);
  // CX-F3: a socket tmux may not open (Permission denied) fails closed (unknown); a missing one (No such
  // file or directory, no server running) means no server, so no window is open (down)
  const denied = start(P, ['worker', 'x-05-e'], bin(P, 'denied-bin', { stderr: 'error connecting to /tmp/tmux-1000/default (Permission denied)' }));
  assert.match(denied.said, /x-05-e waits behind x-0[12]-[ab] for src\/a\.js.*: their touches overlap/);
  for (const stderr of ['error connecting to /tmp/tmux-1000/default (No such file or directory)', 'no server running on /tmp/tmux-1000/default']) {
    const r = start(P, ['worker', 'x-05-e'], bin(P, `err-${stderr.length}`, { stderr }));
    assert.doesNotMatch(r.said, /their touches overlap/, stderr);
  }
});

test('graph --order hides no evidence: every sentence in --json and --edge, 8 printed with "+N more"; a shared design\'s once; the ordering-only mark only about its own pair', () => {
  const P = orderProject('evidence');
  const sup = (args, hours) => { const r = P.raw(args, { hours }); assert.equal(r.status, 0, r.err); };
  const plan = (goal, args, hours) => { const r = P.planner(goal, args, hours); assert.equal(r.status, 0, r.err); };
  const body = (goal, touches, o = {}) => JSON.stringify({ title: 't', feature: `f-${goal}`, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches, done_when: ['its test passes in CI'], ...o });
  P.ticket('e-01-x', 'hi', ['src/x.js']);
  P.ticket('e-02-y', 'hi', ['src/y.js']);
  P.ticket('e-09-z', 'hi', ['src/z.js']);
  // ten sentences naming e-01
  plan('lo', ['ticket', 'add', 'e-11-many', '--json', body('lo', ['src/x.js'], { notes: Array.from({ length: 10 }, (_, i) => `Step ${i + 1} reads e-01-x.`).join(' '), depends_on: ['e-01-x'] })], 1);
  // "D4 only" about another pair: no mark; about its own: marked
  plan('lo', ['ticket', 'add', 'e-12-other', '--json', body('lo', ['src/y.js'], { notes: 'Like e-09 on e-02, which is D4 only.', depends_on: ['e-02-y'] })], 1);
  plan('lo', ['ticket', 'add', 'e-13-own', '--json', body('lo', ['src/z.js'], { notes: 'After e-09-z: D4 only.', depends_on: ['e-09-z'] })], 1);
  // a shared design: one sentence naming both, read through each ticket, listed once; a design
  // sentence saying "D4 only" that names only the other is not about this pair
  sup(['feature', 'add', 'f-sh', '--json', JSON.stringify({ title: 'Shared', goals: [P.G.lo], design: 'project/designs/f-sh.md', stories: [{ id: 'SH-S1', text: 'it works', release: 'v1.0.0' }] })]);
  fs.mkdirSync(path.join(P.F.old, 'docs/devteam/project/designs'), { recursive: true });
  fs.writeFileSync(path.join(P.F.old, 'docs/devteam/project/designs/f-sh.md'), '# Shared\n\ns-22 follows s-21 here. s-21 is D4 only.\n');
  plan('sh', ['ticket', 'add', 's-21-first', '--json', body('sh', ['src/s.js'], { feature: 'f-sh' })], 1);
  plan('sh', ['ticket', 'add', 's-22-second', '--json', body('sh', ['src/s.js'], { feature: 'f-sh', depends_on: ['s-21-first'] })], 1);
  const o = JSON.parse(P.raw(['graph', '--order', '--json'], { hours: 2 }).out);
  const of = (from, to) => o.edges.find((e) => e.from === from && e.to === to);
  assert.equal(of('e-11-many', 'e-01-x').mentions.length, 10);
  assert.equal(of('e-12-other', 'e-02-y').notes_say_ordering_only, false, 'about e-09 on e-02, not this pair');
  assert.equal(of('e-13-own', 'e-09-z').notes_say_ordering_only, true);
  assert.deepEqual(of('s-22-second', 's-21-first').mentions.map((m) => `${m.where}: ${m.line}`), ['design of f-sh: s-22 follows s-21 here.', 'design of f-sh: s-21 is D4 only.']);
  assert.equal(of('s-22-second', 's-21-first').notes_say_ordering_only, false, 'a design sentence naming one of the two');
  const text = P.raw(['graph', '--order'], { hours: 2 }).out;
  const block = text.split('\n').filter((l, i, a) => { const start = a.findIndex((x) => x.startsWith('candidate e-11-many ')); return i > start && i <= start + 11; });
  assert.equal(block.filter((l) => / reads e-01-x\.$/.test(l)).length, 8, block.join('\n'));
  assert.ok(block.includes('  +2 more: graph --order --json --edge e-11-many:e-01-x'), block.join('\n'));
  const one = JSON.parse(P.raw(['graph', '--order', '--json', '--edge', 'e-11-many:e-01-x'], { hours: 2 }).out);
  assert.equal(one.mentions.length, 10);
  assert.notEqual(P.raw(['graph', '--order', '--json', '--edge', 'e-11-many:e-02-y'], { hours: 2 }).status, 0);
});
