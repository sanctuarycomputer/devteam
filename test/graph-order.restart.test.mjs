// After a restart, a suspend or a dependency's turn (planning.md D4): a worker that was writing code
// when the machine stopped keeps its parts through its own relaunch, against a fresh ticket too, and of
// two that overlap only the first in the start order comes back, the other waiting visibly; a parked one
// keeps nothing; a wake refused for its parts is never offered; a ticket never waits behind one that
// depends on it, and a live dependent holding its parts is told to park; a go-on is offered once.
// Through the real CLI, with the clock moved forward (never slept).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { orderProject } from './lib/graph-order.mjs';
import { moveErrors } from './lib/kit-1202-next-moves-ticket-rows.mjs';
import { RATE, YN } from './lib/answer-words-fixture.mjs';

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
const parked = (P, id, at = 'build') => { P.run(id, at, 0, { window: false }); P.phase(id, at, 'parked', 20000); };
const allMoves = (P) => { const r = P.raw(['moves', '--json']); assert.equal(r.status, 0, r.err); return JSON.parse(r.out).moves; };
// every move that waits for parts fits next-move@1 (DC-F4), and status names the same wait the move
// does, for every ticket, or none when its move is another (M6)
function agree(P) {
  const moves = allMoves(P);
  for (const m of moves.filter((x) => x.parts)) assert.deepEqual(moveErrors(m), [], `${m.subject} fits next-move@1: ${JSON.stringify(m)}`);
  const of = new Map(moves.filter((m) => m.subject.startsWith('ticket:') && !m.via).map((m) => [m.subject.slice(7), m]));
  for (const r of JSON.parse(P.raw(['status', '--json']).out).tickets) {
    if (r.merge_sha || !of.has(r.id)) continue;
    const p = of.get(r.id).parts;
    assert.deepEqual(r.parts_wait ?? null, p ? { behind: p.behind, by: p.by, parts: p.parts } : null, `${r.id}: status and its move agree`);
  }
  return moves;
}

// the supervisor's worker-slots act, agoMs ago (a launch, a suspend)
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
const act = (P, what, ago) => P.F.hand('supervisor', { id: `a-${stamp(new Date(Date.now() - ago))}-supervisor`, type: 'act', decision: 'a test', class: 'worker-slots', what, refs: [/ ([a-z]+-\d+-[a-z0-9-]+)/.exec(what)[1]] }, ago);
const HOUR = 3600000;
// a worker the kit launched an hour ago, mid-build, its window gone (as after the machine stopped)
const restarted = (P, id, at = 'build') => { P.launched(id, HOUR); P.run(id, at, 0, { window: false }); };

test('DC-F2, DK-F2, DK-F4: after a restart, the workers writing code keep their parts through their own relaunch, a fresh start waits; of two that overlap only the first comes back, the other waits visibly; in either order of the first window', () => {
  const P = orderProject('restart');
  P.ticket('kit-732-a', 'hi', ['src/a.js']);
  P.ticket('kit-939-b', 'lo', ['src/a.js', 'src/b.js']);
  P.ticket('kit-950-c', 'hi', ['src/a.js']);
  P.ticket('kit-951-d', 'lo', ['src/b.js']);
  // both mid-build when the machine stopped: no tmux server now
  restarted(P, 'kit-732-a');
  restarted(P, 'kit-939-b');
  const check = (when) => {
    // a fresh start on their parts waits, the higher-priority one too (DK P2)
    assert.match(start(P, ['worker', 'kit-950-c']), /kit-950-c waits behind kit-732-a for src\/a\.js.*: their touches overlap/, `${when}: a fresh start waits`);
    assert.match(start(P, ['worker', 'kit-951-d']), /kit-951-d waits behind kit-939-b for src\/b\.js/, `${when}: the second keeps its parts against a fresh start`);
    // the first in the start order comes back; its move offers it, and that command is accepted
    assert.ok(passes(start(P, ['worker', 'kit-732-a', '--resume', '--if-gone'])), `${when}: kit-732-a relaunches`);
    const m1 = P.move('kit-732-a');
    assert.equal(m1.parts, undefined, when);
    if (/^worker /.test(m1.command ?? '')) assert.ok(passes(start(P, m1.command.split(' '))), `${when}: ${m1.command}`);
    // the second waits for it, refused without --force's invitation, and its move says so
    const no = start(P, ['worker', 'kit-939-b', '--resume', '--if-gone']);
    assert.match(no, /kit-939-b waits behind kit-732-a for src\/a\.js/, when);
    assert.doesNotMatch(no, /add --force/, when);
    const m2 = P.move('kit-939-b');
    assert.deepEqual(m2.parts?.behind, ['kit-732-a'], `${when}: ${m2.words}`);
    assert.equal(m2.command, null, when);
    agree(P);
  };
  check('no server');
  // DK-F4 minor: validate says they may both hold, not that both are live
  const v = P.raw(['validate']);
  assert.match(v.out + v.err, /kit-732-a and kit-939-b may both hold their parts/);
  // the responder's window (or any) made the fleet's session after their launch: the same
  P.window('responder');
  check('session made by the responder');
  // the first relaunch made it: kit-732-a live, kit-939-b still waits for it
  P.window('kit-732-a');
  assert.match(start(P, ['worker', 'kit-939-b', '--resume', '--if-gone']), /kit-939-b waits behind kit-732-a for src\/a\.js: their touches overlap and its worker is live/);
  assert.deepEqual(P.move('kit-939-b').parts?.behind, ['kit-732-a']);
  assert.match(start(P, ['worker', 'kit-951-d']), /kit-951-d waits behind kit-939-b/, 'down since the restart, it keeps its parts against a fresh start');
  agree(P);
});

test('DK-F2 P2, DK-F4 P6: a restarted lower-priority builder comes back past a fresh higher one; a parked one does not come back past a builder, --force or not', () => {
  const P = orderProject('restart-p2');
  P.window('responder');
  P.ticket('p-01-lo', 'lo', ['src/p.js']);
  P.ticket('p-02-hi', 'hi', ['src/p.js']);
  restarted(P, 'p-01-lo');
  assert.match(start(P, ['worker', 'p-02-hi']), /p-02-hi waits behind p-01-lo for src\/p\.js/);
  assert.ok(passes(start(P, ['worker', 'p-01-lo', '--resume', '--if-gone'])));
  // p-01-lo back (live): another down since the restart, ahead of it in the order, waits for it
  P.window('p-01-lo');
  P.ticket('p-03-hi', 'hi', ['src/p.js']);
  restarted(P, 'p-03-hi');
  assert.match(start(P, ['worker', 'p-03-hi', '--resume', '--if-gone']), /p-03-hi waits behind p-01-lo for src\/p\.js: their touches overlap and its worker is live/);
  // P6: x-01 parked in build, y-02 building on the same part, both launched before the restart
  P.ticket('x-01-park', 'hi', ['src/x.js']);
  P.ticket('y-02-build', 'lo', ['src/x.js']);
  restarted(P, 'x-01-park');
  P.phase('x-01-park', 'build', 'parked', 20000);
  restarted(P, 'y-02-build');
  for (const args of [['worker', 'x-01-park', '--resume', '--if-gone'], ['worker', 'x-01-park', '--resume', '--if-gone', '--force']]) {
    const no = start(P, args);
    assert.match(no, /x-01-park waits behind y-02-build for src\/x\.js/, args.join(' '));
    assert.doesNotMatch(no, /add --force/);
  }
  assert.ok(passes(start(P, ['worker', 'y-02-build', '--resume', '--if-gone'])));
  agree(P);
});

test('DK-F3: a park the kit can\'t wake for its parts is never offered a refused command; the finding says what to do instead', () => {
  const P = orderProject('park-parts');
  P.window('z-00-keep');
  P.ticket('x-01-lo', 'lo', ['src/k.js']);
  P.ticket('y-02-hi', 'hi', ['src/k.js']);
  P.run('x-01-lo', 'build', 0, { window: false });
  // launched after the fleet's session was made: its window went (a crash, not a restart), so it holds nothing
  P.launched('x-01-lo', 0);
  P.run('y-02-hi');
  P.F.owner(['goal', 'hold', P.G.lo, 'park', '--owner']);
  assert.equal(P.raw(['goal', 'park-sessions', P.G.lo]).status, 0);
  const f = P.metrics(1).findings.find((x) => x.kind === 'park-unsettled' && x.subject === 'x-01-lo');
  assert.ok(f, JSON.stringify(P.metrics(1).findings.map((x) => `${x.kind} ${x.subject}`)));
  assert.match(f.suggestion, /^its window is gone, and it waits behind y-02-hi for its parts \(src\/k\.js\), so it can't be started to park yet/);
  // what it would have offered is refused, and says nothing of --force
  const no = start(P, ['worker', 'x-01-lo', '--resume', '--if-gone', '--force']);
  assert.match(no, /x-01-lo waits behind y-02-hi/);
  assert.doesNotMatch(no, /add --force/);
  // the command it does offer, once y-02-hi's window closes, is accepted then
  P.close('y-02-hi');
  P.land('y-02-hi');
  const g = P.metrics(1).findings.find((x) => x.kind === 'park-unsettled' && x.subject === 'x-01-lo');
  const cmd = /start it to park, (worker x-01-lo --resume --if-gone --force)/.exec(g?.suggestion ?? '')?.[1];
  assert.ok(cmd, g?.suggestion);
  assert.ok(passes(start(P, cmd.split(' '))), cmd);
  // a fresh one on its part starts: x-01-lo, down and not since a restart, holds nothing
  P.ticket('w-03-hi', 'hi', ['src/k.js']);
  assert.ok(passes(start(P, ['worker', 'w-03-hi'])));
});

test('DK-F1: a ticket never waits for parts behind one that depends on it, directly or not; a live dependent holding them is told to park, once; a parked one claims nothing', () => {
  const P = orderProject('dep-parts');
  P.window('z-00-keep');
  const dep = (id, goal, touches, on) => P.F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: `f-${goal}`, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: on, touches, done_when: ['its test passes in CI'] })]);
  // the probe: e-01 -> d-02 -> p-03, d-02 and p-03 on src/x.js; p-03 reached contract ahead (plan-ahead)
  dep('e-01-t', 'hi', ['src/e.js'], []);
  dep('d-02-t', 'hi', ['src/x.js'], ['e-01-t']);
  dep('p-03-t', 'hi', ['src/x.js'], ['d-02-t']);
  P.run('p-03-t', 'contract');
  P.land('e-01-t');
  assert.ok(passes(start(P, ['worker', 'd-02-t'])), 'd-02-t starts');
  assert.equal(P.row('d-02-t').overlaps_active, undefined);
  assert.equal(P.move('d-02-t').move, 'start-worker');
  const y = P.move('p-03-t');
  assert.equal(y.move, 'yield-parts');
  assert.match(y.words, /^Park it: d-02-t, which it depends on, needs its parts \(src\/x\.js\) and goes first$/);
  assert.match(y.command, /^send p-03-t "Park: d-02-t \(this ticket depends on it\) needs the parts you hold \(src\/x\.js\)[^"]*You resume once it merges\." --kind ruling --yield d-02-t$/);
  // the send, run as offered: the move then waits for it to park, offering nothing more
  const sent = P.raw(['send', 'p-03-t', /^send p-03-t "(.*)" --kind ruling --yield d-02-t$/.exec(y.command)[1], '--kind', 'ruling', '--yield', 'd-02-t']);
  assert.equal(sent.status, 0, sent.err);
  const w = P.move('p-03-t');
  assert.deepEqual([w.move, w.holder, w.command], ['yield-parts', 'worker', null]);
  // transitive: f-11 -> f-12 -> f-13, f-11 and f-13 on src/y.js, f-13 live in contract: f-11 starts
  dep('f-11-t', 'hi', ['src/y.js'], []);
  dep('f-12-t', 'hi', ['src/z.js'], ['f-11-t']);
  dep('f-13-t', 'hi', ['src/y.js'], ['f-12-t']);
  P.run('f-13-t', 'contract');
  assert.ok(passes(start(P, ['worker', 'f-11-t'])), 'f-11-t starts');
  assert.match(P.move('f-13-t').words, /^Park it: f-11-t, which it depends on/);
  // a dependency that can't go yet (behind another live holder, j-50-t) parks nobody: j-52-t builds on
  dep('j-50-t', 'hi', ['src/j2.js'], []);
  dep('j-51-t', 'hi', ['src/j.js', 'src/j2.js'], []);
  dep('j-52-t', 'hi', ['src/j.js'], ['j-51-t']);
  P.run('j-50-t');
  P.run('j-52-t', 'contract');
  assert.deepEqual(P.row('j-51-t').overlaps_active, ['j-50-t']);
  assert.notEqual(P.move('j-52-t').move, 'yield-parts');
  // a dependency that has written its code (merging, or done and waiting to merge with its window
  // closed) parks nobody either; one back in verify does (a fleet on the box: the dependency done but
  // not merged while merges were paused, its dependent in final review)
  dep('h-31-t', 'hi', ['src/h.js'], []);
  dep('h-32-t', 'hi', ['src/h.js'], ['h-31-t']);
  P.run('h-31-t', 'merging');
  P.run('h-32-t', 'final-review');
  assert.notEqual(P.move('h-32-t').move, 'yield-parts');
  P.phase('h-31-t', 'merging', 'done', 900);
  P.close('h-31-t');
  assert.notEqual(P.move('h-32-t').move, 'yield-parts');
  P.window('h-31-t');
  P.phase('h-31-t', 'done', 'verify', 800);
  assert.equal(P.move('h-32-t').move, 'yield-parts');
  // docs-463's shape: parked in build with its dependency open, its window gone: it claims nothing, and
  // its dependency on the same part starts
  dep('g-21-t', 'hi', ['src/w.js'], []);
  dep('g-22-t', 'hi', ['src/w.js'], ['g-21-t']);
  P.run('g-22-t', 'build', 0, { window: false });
  P.phase('g-22-t', 'build', 'parked', 20000);
  assert.ok(passes(start(P, ['worker', 'g-21-t'])), 'g-21-t starts');
  // its own move is honest: it waits for its dependency, first on the part
  assert.deepEqual(P.move('g-22-t').parts?.behind, ['g-21-t']);
  agree(P);
});

test('DL-R7, DK minor, DL-R5, DL-R6: a go-on is offered once and then holds; a suspended builder keeps its parts; status says a wait once; fleet-idle counts a parts wait', () => {
  const P = orderProject('go-on-once');
  P.window('z-00-keep');
  P.ticket('g-01-hold', 'hi', ['src/g.js']);
  P.ticket('g-02-wait', 'hi', ['src/g.js']);
  P.ticket('g-03-wait', 'lo', ['src/g.js']);
  P.run('g-01-hold');
  P.run('g-02-wait', 'plan');
  assert.notEqual(phase(P, 'g-02-wait', ['build']).status, 0);
  // DL-R5: the wait is said once, set apart from the flag before it
  const line = P.raw(['status'], { hours: 2 }).out.split('\n').find((l) => / g-02-wait /.test(l));
  assert.match(line, /WAITING ON SUPERVISOR; WAITING BEHIND g-01-hold \(parts: src\/g\.js\)/);
  assert.doesNotMatch(line, /\[waits behind/);
  P.close('g-01-hold');
  P.land('g-01-hold');
  const m = P.move('g-02-wait');
  assert.match(m.command, /^send g-02-wait "The parts you waited for are free[^"]*" --kind ruling --go-on$/);
  // a ruling without --go-on, whatever its words, is no go-on: the move still offers it
  assert.equal(P.raw(['send', 'g-02-wait', 'The parts you waited for are free soon', '--kind', 'ruling']).status, 0);
  assert.equal(P.move('g-02-wait').holder, 'supervisor');
  assert.equal(P.raw(['send', 'g-02-wait', 'The parts you waited for are free: log phase build and carry on', '--kind', 'ruling', '--go-on']).status, 0);
  const after = P.move('g-02-wait');
  assert.deepEqual([after.holder, after.command], ['worker', null]);
  // it holds its parts now: a higher one added since waits behind it, and no go-on goes to another
  P.ticket('g-00-new', 'hi', ['src/g.js']);
  assert.match(start(P, ['worker', 'g-00-new']), /g-00-new waits behind g-02-wait/);
  assert.match(start(P, ['worker', 'g-03-wait']), /g-03-wait waits behind g-02-wait/);
  assert.equal(phase(P, 'g-02-wait', ['build']).status, 0);
  // a suspended builder with an owner question blocking it keeps its parts while suspended
  P.ticket('s-01-susp', 'hi', ['src/s.js']);
  P.ticket('s-02-lo', 'lo', ['src/s.js']);
  P.launched('s-01-susp', 60000);
  P.run('s-01-susp', 'build', 0, { window: false });
  act(P, 'suspended worker s-01-susp: idle at its prompt (a test)', 10000);
  P.sup(['ask', '--question', 'Which store does s-01 write to?', '--ticket', 's-01-susp', '--recommendation', 'Yes', '--choices', YN, ...RATE]);
  assert.match(start(P, ['worker', 's-02-lo']), /s-02-lo waits behind s-01-susp for src\/s\.js/);
  // DL-R6: with nothing run for hours, fleet-idle counts g-00-new's wait as one, not as planned
  const fi = P.metrics(3).findings.find((f) => f.kind === 'fleet-idle');
  assert.ok(fi, 'fleet-idle');
  assert.match(fi.detail, /ready, [1-9]\d* waiting for parts, /);
  agree(P);
});
