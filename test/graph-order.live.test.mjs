// Parts and live sessions (planning.md D4): restarting a live session's agent starts nothing new, so it is
// never refused for parts (EW-1); a waiter whose worker is down is owed a resume, told to go on or not,
// and a go-on never goes to it (EV-1); two live builds on one part are never left so: the one behind in
// the start order is told to park, and one told that never parks is owed an end (EV-2); a forced launch
// says what it passed (EW-3); one the tick gave up relaunching keeps no parts. Through the real CLI,
// with the clock moved forward (never slept).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { orderProject } from './lib/graph-order.mjs';
import { moveErrors } from './lib/kit-1202-next-moves-ticket-rows.mjs';
import { fleetFixture, json, hasTmux } from './lib/kit.mjs';

const which = (x) => spawnSync('sh', ['-c', `command -v ${x}`], { encoding: 'utf8' }).stdout.trim();
// a bin folder with git and a tmux whose -V fails, so a start that passes every check stops at "tmux
// not found" and starts nothing (its window listing still goes to the real tmux)
function bin(P) {
  const dir = path.join(P.F.base, 'no-start-bin');
  if (fs.existsSync(dir)) return dir;
  fs.mkdirSync(dir, { recursive: true });
  fs.symlinkSync(which('git'), path.join(dir, 'git'));
  fs.writeFileSync(path.join(dir, 'tmux'), `#!/bin/sh\n[ "$1" = "-V" ] && exit 1\nexec ${JSON.stringify(which('tmux'))} "$@"\n`, { mode: 0o755 });
  return dir;
}
const kit = (P) => path.join(P.F.old, 'docs/devteam/scripts/devteam.mjs');
const start = (P, args) => { const r = spawnSync(process.execPath, [kit(P), ...args], { cwd: P.F.old, env: { ...P.F.env(P.F.SUP), PATH: bin(P) }, encoding: 'utf8' }); return `${r.stdout}\n${r.stderr}`; };
const passes = (said) => /tmux not found/.test(said) && !/waits (its turn )?behind/.test(said);
const phase = (P, id, args, hours = 0) => P.raw(['phase', ...args], { hours, role: { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id } });
const allMoves = (P, hours = 0) => { const r = P.raw(['moves', '--json'], { hours }); assert.equal(r.status, 0, r.err); return JSON.parse(r.out).moves; };
const dep = (P, id, touches, on, goal = 'hi') => P.F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: `f-${goal}`, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: on, touches, done_when: ['its test passes in CI'] })]);
const HOUR = 3600000;

// every move fits next-move@1; of the moves on the given tickets, at most one offers a start, resume or
// go-on (a command that takes the shared part), and each offered start or resume is accepted
function step(P, ids, label, hours = 0) {
  const moves = allMoves(P, hours);
  for (const m of moves) assert.deepEqual(moveErrors(m), [], `${label}: ${m.subject} fits next-move@1`);
  const of = new Map(moves.filter((m) => m.subject.startsWith('ticket:') && !m.via).map((m) => [m.subject.slice(7), m]));
  const takes = ids.map((id) => of.get(id)).filter((m) => /^worker \S+( --resume)?$|--go-on$/.test(m?.command ?? ''));
  assert.ok(takes.length <= 1, `${label}: one start on the part at most, not ${takes.map((m) => m.command).join(' and ')}`);
  if (!hours) for (const m of takes) if (m.command.startsWith('worker ')) assert.ok(passes(start(P, m.command.split(' '))), `${label}: ${m.command} is accepted`);
  return of;
}

test('EW-1: --replace-agent on a live spec worker behind a fresh higher ticket is never refused for parts, with or without --fresh', () => {
  const P = orderProject('replace-live');
  P.ticket('w-01-hi', 'hi', ['src/w.js']);
  P.ticket('w-02-spec', 'lo', ['src/w.js']);
  P.run('w-02-spec', 'spec');
  // restarting its agent in its live window (a limit restart, an account's fresh start) starts nothing new
  assert.ok(passes(start(P, ['worker', 'w-02-spec', '--resume', '--replace-agent'])), 'replace-agent passes the parts');
  assert.ok(passes(start(P, ['worker', 'w-02-spec', '--resume', '--replace-agent', '--fresh'])), 'and with --fresh');
  // its window gone, a relaunch is a start like any other: its turn is w-01-hi's
  P.close('w-02-spec');
  assert.match(start(P, ['worker', 'w-02-spec', '--resume', '--replace-agent']), /w-02-spec waits its turn behind w-01-hi for src\/w\.js/);
});

test('EV-1: a waiter whose worker is down is owed a resume, told to go on or not; a go-on to it is refused', () => {
  const P = orderProject('told-down');
  P.window('z-00-keep');
  P.ticket('g-01-hold', 'hi', ['src/g.js']);
  P.ticket('g-02-wait', 'hi', ['src/g.js']);
  P.ticket('g-03-next', 'lo', ['src/g.js']);
  P.run('g-01-hold');
  P.run('g-02-wait', 'plan');
  assert.notEqual(phase(P, 'g-02-wait', ['build']).status, 0);
  P.close('g-01-hold');
  P.land('g-01-hold');
  // free now and live: the go-on
  let of = step(P, ['g-02-wait', 'g-03-next'], 'free');
  assert.match(of.get('g-02-wait').command, /--kind ruling --go-on$/);
  // its window gone before it is told: a resume, never a go-on, and a go-on sent anyway is refused
  P.close('g-02-wait');
  of = step(P, ['g-02-wait', 'g-03-next'], 'down, untold');
  assert.deepEqual([of.get('g-02-wait').move, of.get('g-02-wait').holder, of.get('g-02-wait').command], ['resume-worker', 'supervisor', 'worker g-02-wait --resume']);
  assert.match(of.get('g-02-wait').words, /^Resume the worker \(its window is gone\): the parts it waited for are free, and once it is back it is told to go on to build$/);
  const no = P.raw(['send', 'g-02-wait', 'The parts you waited for are free: log phase build and carry on', '--kind', 'ruling', '--go-on']);
  assert.notEqual(no.status, 0);
  assert.match(no.err, /g-02-wait's worker is down \(its window is gone\), so a go-on would reach no one: resume it first \(worker g-02-wait --resume\)/);
  assert.equal(P.lines().filter((l) => l.type === 'message' && l.to === 'g-02-wait').length, 0);
  // back, told, and then its window goes: a resume again, owed (no wait that never ends), and the next waits its turn
  P.window('g-02-wait');
  assert.equal(P.raw(['send', 'g-02-wait', 'The parts you waited for are free: log phase build and carry on', '--kind', 'ruling', '--go-on']).status, 0);
  assert.deepEqual([P.move('g-02-wait').holder, P.move('g-02-wait').command], ['worker', null]);
  P.close('g-02-wait');
  of = step(P, ['g-02-wait', 'g-03-next'], 'told, then down');
  const m = of.get('g-02-wait');
  assert.deepEqual([m.move, m.holder, m.command], ['resume-worker', 'supervisor', 'worker g-02-wait --resume']);
  assert.match(m.words, /^Resume the worker \(its window is gone\): it was told to go on to build, and once it is back it logs it$/);
  assert.notEqual(m.flag, 'waiting');
  assert.equal(P.move('g-02-wait', 30).flag, 'stalled');
  assert.match(start(P, ['worker', 'g-03-next']), /g-03-next waits its turn behind g-02-wait/);
});

test('EV-2: a plan-ahead holder whose dependency merges before it yields, now building beside the build: the one behind in the start order parks', () => {
  const P = orderProject('both-build');
  dep(P, 'x-01-dep', ['src/d.js'], [], 'lo');
  dep(P, 'x-02-plan', ['src/x.js'], ['x-01-dep'], 'lo');
  dep(P, 'y-03-build', ['src/x.js'], [], 'hi');
  // x-02-plan in contract ahead of its dependency, live, on y-03-build's part
  P.run('x-02-plan', 'contract');
  let of = step(P, ['x-02-plan', 'y-03-build'], 'plan-ahead');
  assert.equal(of.get('y-03-build').move, 'start-worker');
  assert.equal(of.get('x-02-plan').move, 'yield-parts');
  // y-03-build starts and builds; before the yield is sent, x-02-plan's dependency merges and it builds too
  P.run('y-03-build', 'build');
  P.land('x-01-dep');
  assert.equal(phase(P, 'x-02-plan', ['build']).status, 0);
  of = step(P, ['x-02-plan', 'y-03-build'], 'both build');
  assert.equal(of.get('y-03-build').move, 'build');
  const y = of.get('x-02-plan');
  assert.deepEqual([y.move, y.holder], ['yield-parts', 'supervisor']);
  assert.match(y.words, /^Park it: y-03-build, a build ahead of it in the start order, both building on them, needs its parts \(src\/x\.js\) and goes first$/);
  assert.match(y.command, /^send x-02-plan "Park: y-03-build \(it is ahead of yours in the start order, and you both hold these parts\) needs the parts you hold \(src\/x\.js\)[^"]*" --kind ruling --yield y-03-build$/);
  // told: a wait on it, for a while; still running a day on, its session is ended for it
  assert.equal(P.raw(['send', 'x-02-plan', 'Park: y-03-build goes first', '--kind', 'ruling', '--yield', 'y-03-build']).status, 0);
  of = step(P, ['x-02-plan', 'y-03-build'], 'told');
  assert.deepEqual([of.get('x-02-plan').holder, of.get('x-02-plan').command, of.get('x-02-plan').flag], ['worker', null, 'waiting']);
  of = step(P, ['x-02-plan', 'y-03-build'], 'told, a day on', 25);
  const late = of.get('x-02-plan');
  assert.deepEqual([late.move, late.holder], ['yield-parts', 'supervisor']);
  assert.match(late.command, /^worker x-02-plan --end --reason "told to park so y-03-build goes first on its parts; it did not"$/);
  assert.match(late.words, /and it still hasn't: end its session \(its worktree is kept\)$/);
  // it parks: nothing more is asked of either
  assert.equal(phase(P, 'x-02-plan', ['parked', '--note', 'yields to y-03-build']).status, 0);
  P.close('x-02-plan');
  of = step(P, ['x-02-plan', 'y-03-build'], 'parked');
  assert.equal(of.get('y-03-build').move, 'build');
  assert.notEqual(of.get('x-02-plan').move, 'yield-parts');
  // ranked the other way, the build that started beside it is the one told to park
  const Q = orderProject('both-build-2');
  dep(Q, 'x-01-dep', ['src/d.js'], [], 'lo');
  dep(Q, 'x-02-plan', ['src/x.js'], ['x-01-dep'], 'hi');
  dep(Q, 'y-03-build', ['src/x.js'], [], 'lo');
  Q.run('x-02-plan', 'contract');
  Q.run('y-03-build', 'build');
  Q.land('x-01-dep');
  assert.equal(phase(Q, 'x-02-plan', ['build']).status, 0);
  of = step(Q, ['x-02-plan', 'y-03-build'], 'both build, x ahead');
  assert.equal(of.get('x-02-plan').move, 'build');
  assert.match(of.get('y-03-build').command, /--kind ruling --yield x-02-plan$/);
});

test('one the tick gave up relaunching keeps no parts', () => {
  const P = orderProject('gave-up');
  P.window('z-00-keep');
  P.ticket('r-01-gone', 'hi', ['src/r.js']);
  P.ticket('r-02-fresh', 'lo', ['src/r.js']);
  P.launched('r-01-gone', HOUR);
  P.run('r-01-gone', 'build', 0, { window: false });
  assert.match(start(P, ['worker', 'r-02-fresh']), /r-02-fresh waits behind r-01-gone for src\/r\.js/);
  // restarted three times in the last hours (claimRestart's cap): the tick gives up on it
  const now = Date.now();
  fs.writeFileSync(path.join(P.F.old, 'docs/devteam/run/accounts-resumed.json'), JSON.stringify({ 'r-01-gone': [now - 3 * HOUR, now - 2 * HOUR, now - HOUR] }));
  assert.equal(P.row('r-02-fresh').overlaps_active, undefined);
  assert.doesNotMatch(start(P, ['worker', 'r-02-fresh']), /window closes/);
});

test('EW-3: a forced launch says the parts it passed: a live holder\'s, and a turn', { skip: !hasTmux && 'no tmux' }, () => {
  const F = fleetFixture('forced-parts');
  const { old, ok, run } = F;
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const ticket = (id, touches) => ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches, done_when: ['its test passes in CI'] })], SUP);
  const starts = () => json(ok(old, ['log', '--type', 'act', '--json'])).filter((a) => a.class === 'worker-slots' && /^(made|resumed) /.test(a.what));
  try {
    ticket('ch-01-a', ['ch/shared.js']);
    ticket('ch-02-b', ['ch/shared.js']);
    ticket('ch-03-c', ['ch/turn.js']);
    ticket('ch-04-d', ['ch/turn.js']);
    ok(old, ['worker', 'ch-01-a'], SUP);
    ok(old, ['phase', 'contract'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-01-a' });
    assert.match(run(old, ['worker', 'ch-02-b'], SUP).err, /ch-02-b waits behind ch-01-a for ch\/shared\.js/);
    ok(old, ['worker', 'ch-02-b', '--force'], SUP);
    assert.match(starts().pop().what, /^made worker ch-02-b in \S+ while its touches overlap ch-01-a, running, with --force$/);
    assert.match(run(old, ['worker', 'ch-04-d'], SUP).err, /ch-04-d waits its turn behind ch-03-c for ch\/turn\.js/);
    ok(old, ['worker', 'ch-04-d', '--force'], SUP);
    assert.match(starts().pop().what, /^made worker ch-04-d in \S+ while it waits its turn behind ch-03-c, with --force$/);
  } finally { F.done(); }
});
