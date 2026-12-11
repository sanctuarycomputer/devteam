// Who goes first on shared parts when dependencies are open, and who keeps parts while down (planning.md
// D4): a dependent that yielded ranks behind its dependency until it merges, with one honest move at each
// step; a build never waits behind a holder whose own dependencies are open, so no wait runs round in a
// cycle; a done ticket waiting to merge takes no turn; only what the tick brings back keeps its parts
// while down (a held ticket and a removed worktree keep none); a suspended waiter and a down holder are
// named as they are. Through the real CLI, with the clock moved forward (never slept).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { orderProject } from './lib/graph-order.mjs';
import { moveErrors } from './lib/kit-1202-next-moves-ticket-rows.mjs';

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
const allMoves = (P) => { const r = P.raw(['moves', '--json']); assert.equal(r.status, 0, r.err); return JSON.parse(r.out).moves; };
const HOUR = 3600000;
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
const act = (P, what, ago) => P.F.hand('supervisor', { id: `a-${stamp(new Date(Date.now() - ago))}-supervisor`, type: 'act', decision: 'a test', class: 'worker-slots', what, refs: [/ ([a-z]+-\d+-[a-z0-9-]+)/.exec(what)[1]] }, ago);
const dep = (P, id, touches, on, goal = 'hi') => P.F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: `f-${goal}`, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: on, touches, done_when: ['its test passes in CI'] })]);

// Every move fits next-move@1, status names the wait each ticket's move names, and of the moves on the
// given tickets the ones that offer a start, resume or go-on (a command that takes the shared part) are
// at most one, each accepted when run.
function step(P, ids, label) {
  const moves = allMoves(P);
  for (const m of moves) assert.deepEqual(moveErrors(m), [], `${label}: ${m.subject} fits next-move@1`);
  const of = new Map(moves.filter((m) => m.subject.startsWith('ticket:') && !m.via).map((m) => [m.subject.slice(7), m]));
  for (const r of JSON.parse(P.raw(['status', '--json']).out).tickets) {
    if (r.merge_sha || !of.has(r.id)) continue;
    const p = of.get(r.id).parts;
    assert.deepEqual(r.parts_wait ?? null, p ? { behind: p.behind, by: p.by, parts: p.parts } : null, `${label}: ${r.id}: status and its move agree`);
  }
  const takes = ids.map((id) => of.get(id)).filter((m) => /^worker \S+( --resume)?$|--go-on$/.test(m?.command ?? ''));
  assert.ok(takes.length <= 1, `${label}: one start on the part at most, not ${takes.map((m) => m.command).join(' and ')}`);
  for (const m of takes) if (m.command.startsWith('worker ')) assert.ok(passes(start(P, m.command.split(' '))), `${label}: ${m.command} is accepted`);
  return of;
}

test('EG-1: the walk: a dependent that yielded ranks behind its dependency until it merges, offered no resume and told once; one honest move at each step', () => {
  const P = orderProject('walk');
  dep(P, 'e-00-base', ['src/base.js'], []);
  dep(P, 'e-01-core', ['src/core.js'], ['e-00-base']);
  dep(P, 'e-02-feat', ['src/core.js', 'src/feat.js'], ['e-01-core']);
  // e-02-feat reached contract ahead (plan-ahead), live, on e-01-core's part; e-02-feat is the older
  P.run('e-02-feat', 'contract');
  // 1. e-00-base open: e-01-core can't start, so nobody parks
  let of = step(P, ['e-01-core', 'e-02-feat'], 'e-00 open');
  assert.notEqual(of.get('e-02-feat').move, 'yield-parts');
  // 2. e-00-base merges: e-01-core may start (never behind its dependent), and e-02-feat is told to park
  P.land('e-00-base');
  of = step(P, ['e-01-core', 'e-02-feat'], 'e-00 merged');
  assert.equal(of.get('e-01-core').move, 'start-worker');
  const y = of.get('e-02-feat');
  assert.equal(y.move, 'yield-parts');
  assert.match(y.command, / --kind ruling --yield e-01-core$/);
  // a yield or go-on is a supervisor's ruling only
  assert.match(P.raw(['send', 'e-02-feat', 'park', '--kind', 'info', '--yield', 'e-01-core']).err, /--go-on and --yield go on the supervisor's ruling to a ticket's worker/);
  assert.match(P.raw(['send', 'e-02-feat', 'park', '--kind', 'ruling', '--yield', 'e-02-feat']).err, /--yield <id>: the ticket that goes first/);
  const sent = P.raw(['send', 'e-02-feat', /^send e-02-feat "(.*)" --kind ruling --yield e-01-core$/.exec(y.command)[1], '--kind', 'ruling', '--yield', 'e-01-core']);
  assert.equal(sent.status, 0, sent.err);
  assert.deepEqual(P.lines().filter((l) => l.type === 'message' && l.to === 'e-02-feat').map((l) => l.parts), [{ act: 'yield', to: 'e-01-core' }]);
  // 3. told: its move waits on it, offering nothing more
  of = step(P, ['e-01-core', 'e-02-feat'], 'told');
  assert.deepEqual([of.get('e-02-feat').move, of.get('e-02-feat').holder, of.get('e-02-feat').command], ['yield-parts', 'worker', null]);
  // 4. it parks as told: no resume is offered, nor in parked-under-run, and one is refused; it waits behind its dependency
  assert.equal(phase(P, 'e-02-feat', ['parked', '--note', 'yields to e-01-core']).status, 0);
  P.close('e-02-feat');
  of = step(P, ['e-01-core', 'e-02-feat'], 'parked');
  assert.equal(of.get('e-01-core').move, 'start-worker');
  assert.deepEqual(of.get('e-02-feat').parts, { behind: ['e-01-core'], by: 'turn', parts: ['src/core.js'], stuck: false });
  assert.match(of.get('e-02-feat').words, /^Waits behind e-01-core: it depends on that ticket, which goes first on its parts \(src\/core\.js\); resume it once it merges$/);
  assert.equal(P.metrics().findings.filter((f) => f.kind === 'parked-under-run' && f.subject === 'e-02-feat').length, 0);
  assert.match(start(P, ['worker', 'e-02-feat', '--resume']), /e-02-feat waits its turn behind e-01-core for src\/core\.js/);
  // 5. e-01-core builds: e-02-feat waits behind it live, and is not told to yield again
  P.run('e-01-core', 'build');
  of = step(P, ['e-01-core', 'e-02-feat'], 'e-01 builds');
  assert.equal(of.get('e-02-feat').move, 'waits-for-slot');
  assert.deepEqual(of.get('e-02-feat').parts.behind, ['e-01-core']);
  // 6. e-01-core done, its window closed, not merged (merges paused): e-02-feat still waits for it to merge
  P.phase('e-01-core', 'build', 'done', 500);
  P.close('e-01-core');
  of = step(P, ['e-01-core', 'e-02-feat'], 'e-01 done');
  assert.equal(of.get('e-01-core').move, 'merge-it');
  assert.deepEqual(of.get('e-02-feat').parts.behind, ['e-01-core']);
  assert.match(start(P, ['worker', 'e-02-feat', '--resume']), /e-02-feat waits its turn behind e-01-core/);
  // 7. e-01-core merges: e-02-feat's resume is offered, once, and accepted
  P.land('e-01-core');
  of = step(P, ['e-01-core', 'e-02-feat'], 'e-01 merged');
  assert.deepEqual([of.get('e-02-feat').move, of.get('e-02-feat').command], ['resume', 'worker e-02-feat --resume']);
  // the told check: a yield to another ticket doesn't count, and one told, parked and resumed anyway
  // (forced) holds again, so it is told again
  dep(P, 'm-01-core', ['src/m.js'], []);
  dep(P, 'm-02-feat', ['src/m.js'], ['m-01-core']);
  P.run('m-02-feat', 'contract');
  assert.equal(P.raw(['send', 'm-02-feat', 'park for e-01', '--kind', 'ruling', '--yield', 'e-01-core']).status, 0);
  assert.deepEqual([P.move('m-02-feat').move, P.move('m-02-feat').holder], ['yield-parts', 'supervisor']);
  assert.equal(P.raw(['send', 'm-02-feat', 'park', '--kind', 'ruling', '--yield', 'm-01-core']).status, 0);
  assert.deepEqual([P.move('m-02-feat').move, P.move('m-02-feat').holder], ['yield-parts', 'worker']);
  P.phase('m-02-feat', 'contract', 'parked', 0);
  P.phase('m-02-feat', 'parked', 'contract', -1000);
  assert.deepEqual([P.move('m-02-feat', 0.01).move, P.move('m-02-feat', 0.01).holder], ['yield-parts', 'supervisor']);
});

test('EF-2: a wait cycle through two plan-ahead holders: each build starts, and each holder is told to park', () => {
  const P = orderProject('cycle');
  // d-01 needs h.js, held by h-02 in contract; h-02 depends on k-03; k-03 needs p.js, held by p-04 in
  // contract; p-04 depends on d-01. Waiting behind the holders, nothing would ever move
  dep(P, 'd-01-t', ['src/h.js'], []);
  dep(P, 'k-03-t', ['src/p.js'], []);
  dep(P, 'h-02-t', ['src/h.js'], ['k-03-t']);
  dep(P, 'p-04-t', ['src/p.js'], ['d-01-t']);
  P.run('h-02-t', 'contract');
  P.run('p-04-t', 'contract');
  assert.equal(P.row('d-01-t').overlaps_active, undefined);
  assert.equal(P.row('k-03-t').overlaps_active, undefined);
  const of = step(P, [], 'cycle');
  assert.equal(of.get('d-01-t').move, 'start-worker');
  assert.equal(of.get('k-03-t').move, 'start-worker');
  assert.ok(passes(start(P, ['worker', 'd-01-t'])), 'd-01-t starts');
  assert.ok(passes(start(P, ['worker', 'k-03-t'])), 'k-03-t starts');
  assert.match(of.get('h-02-t').words, /^Park it: d-01-t, a build whose dependencies have merged while this one's are open, needs its parts \(src\/h\.js\) and goes first$/);
  assert.match(of.get('p-04-t').words, /^Park it: k-03-t, a build whose dependencies have merged while this one's are open, needs its parts \(src\/p\.js\) and goes first$/);
  // suspended as their dependencies kept them waiting, the same: the builds still start
  for (const id of ['h-02-t', 'p-04-t']) { P.close(id); act(P, `suspended worker ${id}: idle at its prompt (a test)`, 10000); }
  assert.ok(passes(start(P, ['worker', 'd-01-t'])), 'd-01-t starts beside a suspended plan-ahead holder');
  assert.ok(passes(start(P, ['worker', 'k-03-t'])), 'k-03-t too');
  // and a plan-ahead start still waits behind a holder (a build never waits on it; it waits on builds)
  dep(P, 'q-05-t', ['src/q.js'], []);
  dep(P, 'q-06-t', ['src/q.js'], ['k-03-t']);
  P.run('q-05-t', 'build');
  P.run('q-06-t', 'plan');
  assert.notEqual(phase(P, 'q-06-t', ['contract']).status, 0);
});

test('EG-3: a done ticket waiting to merge takes no turn on its parts', () => {
  const P = orderProject('done-turn');
  P.ticket('x-01-done', 'hi', ['src/x.js']);
  P.ticket('x-02-fresh', 'lo', ['src/x.js']);
  P.run('x-01-done', 'build', 0, { window: false });
  P.phase('x-01-done', 'build', 'done', 500);
  assert.equal(P.row('x-02-fresh').waits_turn, undefined);
  const of = step(P, ['x-01-done', 'x-02-fresh'], 'done');
  assert.equal(of.get('x-01-done').move, 'merge-it');
  assert.equal(of.get('x-02-fresh').move, 'start-worker');
});

test('EG-2, EF-1: only what the tick brings back keeps its parts while down: a held ticket and a removed worktree keep none, a suspended held one neither; EF-5: a down holder is named so', () => {
  const P = orderProject('relaunch-held');
  P.window('z-00-keep');
  P.ticket('r-01-held', 'hi', ['src/r.js']);
  P.ticket('r-02-fresh', 'lo', ['src/r.js']);
  // mid-build when the machine stopped: launched before the fleet's session was made
  P.launched('r-01-held', HOUR);
  P.run('r-01-held', 'build', 0, { window: false });
  assert.match(start(P, ['worker', 'r-02-fresh']), /r-02-fresh waits behind r-01-held for src\/r\.js/);
  // EF-5: a down worker waiting behind it is told it is down and coming back, never live
  P.ticket('r-07-down', 'lo', ['src/r.js']);
  P.run('r-07-down', 'build', 0, { window: false });
  assert.match(P.move('r-07-down').words, /^Waits behind r-01-held: its touches overlap that ticket, down, and relaunched by the tick \(src\/r\.js\)/);
  // held: the tick never relaunches it, so it keeps nothing and the fresh one starts
  P.sup(['ticket', 'hold', 'r-01-held', '--reason', 'waits on the vendor', '--for', 'external:the-vendor', '--until', '2027-01-05']);
  assert.ok(passes(start(P, ['worker', 'r-02-fresh'])), 'r-02-fresh starts beside a held ticket down since the restart');
  assert.equal(P.move('r-02-fresh').move, 'start-worker');
  // a worktree removed: the tick can't relaunch it either
  P.ticket('r-03-gone', 'hi', ['src/g.js']);
  P.ticket('r-04-fresh', 'lo', ['src/g.js']);
  P.launched('r-03-gone', HOUR);
  P.run('r-03-gone', 'build', 0, { window: false });
  assert.match(start(P, ['worker', 'r-04-fresh']), /r-04-fresh waits behind r-03-gone/);
  P.F.g(['worktree', 'remove', '--force', path.join(P.F.old, '.worktrees', 'r-03-gone')], P.F.old);
  // it holds nothing now; first in the start order and down, it still has the next turn (its move is its resume)
  assert.equal(P.row('r-04-fresh').overlaps_active, undefined);
  const no = start(P, ['worker', 'r-04-fresh']);
  assert.match(no, /r-04-fresh waits its turn behind r-03-gone/);
  assert.doesNotMatch(no, /window closes/);
  // a suspended one whose ticket is held: never woken, so it keeps nothing
  P.ticket('r-05-susp', 'hi', ['src/s.js']);
  P.ticket('r-06-fresh', 'lo', ['src/s.js']);
  P.launched('r-05-susp', 60000);
  P.run('r-05-susp', 'build', 0, { window: false });
  act(P, 'suspended worker r-05-susp: idle at its prompt (a test)', 10000);
  assert.match(start(P, ['worker', 'r-06-fresh']), /r-06-fresh waits behind r-05-susp/);
  P.sup(['ticket', 'hold', 'r-05-susp', '--reason', 'waits on the vendor', '--for', 'external:the-vendor', '--until', '2027-01-05']);
  assert.ok(passes(start(P, ['worker', 'r-06-fresh'])), 'r-06-fresh starts beside a held suspended one');
  // a suspended one whose worktree is gone can never be resumed: it keeps nothing
  P.ticket('r-08-susp', 'hi', ['src/u.js']);
  P.ticket('r-09-fresh', 'lo', ['src/u.js']);
  P.launched('r-08-susp', 60000);
  P.run('r-08-susp', 'build', 0, { window: false });
  act(P, 'suspended worker r-08-susp: idle at its prompt (a test)', 10000);
  assert.match(start(P, ['worker', 'r-09-fresh']), /r-09-fresh waits behind r-08-susp/);
  P.F.g(['worktree', 'remove', '--force', path.join(P.F.old, '.worktrees', 'r-08-susp')], P.F.old);
  assert.equal(P.row('r-09-fresh').overlaps_active, undefined, 'r-08-susp holds nothing once it can never be resumed');
});

test('EF-3: a suspended worker whose wake waits for its parts is never told the line it is sent resumes it', () => {
  const P = orderProject('susp-words');
  P.ticket('w-01-live', 'hi', ['src/w.js']);
  P.ticket('w-02-susp', 'lo', ['src/w.js']);
  P.run('w-01-live', 'build');
  // w-02-susp waits for the word, suspended, after building on the same part (touches widened, or --force)
  P.launched('w-02-susp', 60000);
  P.run('w-02-susp', 'build', 0, { window: false });
  P.phase('w-02-susp', 'build', 'awaiting-word', 20000);
  act(P, 'suspended worker w-02-susp: idle at its prompt (a test)', 10000);
  const m = P.move('w-02-susp');
  assert.equal(m.move, 'give-word');
  assert.doesNotMatch(m.words, /the line you send resumes it/);
  assert.match(m.words, /it is suspended, and waits behind w-01-live for parts \(src\/w\.js\): a line sent to it is held, and wakes it once they are free/);
});
