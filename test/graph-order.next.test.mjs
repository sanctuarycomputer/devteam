// Around a refused or parked holder (planning.md D4): every start after which the worker holds parts
// is checked (a resume or wake of one already in a code phase, a plan-ahead one in contract included);
// when parts free up exactly one takes them, the first in the shared start order, and the moves offer
// that one alone, so running every offered command in order is never refused; a go-on waits for the
// waiter's own dependencies; a wait for parts is waiting while what it waits behind is healthy; it
// raises no blocked finding, and status and the dashboard's data name whom it waits behind.
// Through the real CLI, with the clock moved forward (never slept).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { orderProject } from './lib/graph-order.mjs';

const which = (x) => spawnSync('sh', ['-c', `command -v ${x}`], { encoding: 'utf8' }).stdout.trim();
// a bin folder with git and a tmux whose -V fails, so a start that passes every check stops at "tmux
// not found" and starts nothing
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
const phase = (P, id, args, hours = 0) => P.raw(['phase', ...args], { hours, role: { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id } });
// a worker that ran to a phase and parked there, its window closed
const parked = (P, id, at = 'build') => { P.run(id, at, 0, { window: false }); P.phase(id, at, 'parked', 20000); };
const passes = (said) => /tmux not found/.test(said) && !/waits (its turn )?behind/.test(said);

test('CX-F1: a resume, restart or wake into a code phase is checked, though its dependency is open: a plan-ahead one in contract, one whose edge was added later, an --if-gone wake', () => {
  const P = orderProject('code-resume');
  P.ticket('n-01-dep', 'hi', ['src/dep.js']);
  P.ticket('n-02-pa', 'hi', ['src/a.js'], { depends_on: ['n-01-dep'] });
  P.ticket('n-03-b', 'lo', ['src/a.js']);
  P.ticket('n-04-c', 'lo', ['src/a.js']);
  P.ticket('n-05-w', 'lo', ['src/a.js'], { depends_on: ['n-01-dep'] });
  // a plan-ahead ticket that reached contract (its dependency still open) and parked; another builds
  parked(P, 'n-02-pa', 'contract');
  P.run('n-03-b', 'build');
  const pa = start(P, ['worker', 'n-02-pa', '--resume']);
  assert.match(pa, /n-02-pa waits behind n-03-b for src\/a\.js: their touches overlap and its worker is live/);
  // its move is that wait, and no parked-under-run offers the resume
  const m = P.move('n-02-pa');
  assert.match(m.words, /^Waits behind n-03-b: its touches overlap that ticket, live \(src\/a\.js\); resume it once that window closes or that ticket merges$/);
  assert.equal(P.metrics().findings.filter((f) => f.kind === 'parked-under-run' && f.subject === 'n-02-pa').length, 0);
  // the same worker down rather than parked: its --if-gone wake is checked too
  P.phase('n-02-pa', 'parked', 'contract', 10000);
  assert.match(start(P, ['worker', 'n-02-pa', '--resume', '--if-gone']), /n-02-pa waits behind n-03-b for src\/a\.js/);
  // an edge added later through ticket set: n-04-c, down in build, now waits on n-01-dep; its resume
  // still takes parts (its code phase), so it is checked
  P.run('n-04-c', 'build', 0, { window: false });
  P.sup(['ticket', 'set', 'n-04-c', '--json', JSON.stringify({ depends_on: ['n-01-dep'] })]);
  assert.match(start(P, ['worker', 'n-04-c', '--resume']), /n-04-c waits behind n-03-b for src\/a\.js/);
  // CY-F1: a waiter refused at the phase gate whose own dependency is still open is never told to go
  // on: once the holder's window closes its move is the dependency's wait
  P.run('n-05-w', 'plan');
  assert.notEqual(phase(P, 'n-05-w', ['contract']).status, 0);
  P.close('n-03-b');
  const w = P.move('n-05-w');
  assert.notEqual(w.move, 'send-next-step');
  assert.equal(w.ref?.id, 'n-01-dep', JSON.stringify(w));
  // once the holder is gone, the plan-ahead one in contract resumes (first in the start order)
  assert.ok(passes(start(P, ['worker', 'n-02-pa', '--resume', '--if-gone'])));
  // and such a waiter claims no turn on its parts while its dependency is open: once n-08-h merges,
  // n-09-f, ready behind it in the order, starts on src/w.js
  P.ticket('n-07-w', 'lo', ['src/w.js'], { depends_on: ['n-01-dep'] });
  P.ticket('n-08-h', 'lo', ['src/w.js']);
  P.ticket('n-09-f', 'lo', ['src/w.js']);
  P.run('n-08-h', 'build');
  P.run('n-07-w', 'plan');
  assert.notEqual(phase(P, 'n-07-w', ['contract']).status, 0);
  P.close('n-08-h');
  P.land('n-08-h');
  assert.equal(P.row('n-09-f').waits_turn, undefined);
  assert.equal(P.move('n-09-f').move, 'start-worker');
  assert.ok(passes(start(P, ['worker', 'n-09-f'])));
});

test('CY-F5: when parts free up exactly one goes, by the shared start order; the moves offer it alone, and every offered command, run in order, is accepted', () => {
  const P = orderProject('next-in-line');
  P.ticket('c-01-park', 'lo', ['src/a.js']);
  P.ticket('c-02-wait', 'hi', ['src/a.js']);
  P.ticket('c-03-fresh', 'lo', ['src/a.js']);
  P.ticket('c-04-down', 'lo', ['src/a.js']);
  P.ticket('c-09-hold', 'lo', ['src/a.js']);
  P.ticket('d-05-park', 'lo', ['src/b.js']);
  P.ticket('d-06-fresh', 'lo', ['src/b.js']);
  parked(P, 'c-01-park');
  P.run('c-04-down', 'build', 0, { window: false });
  P.run('c-09-hold', 'build');
  P.run('c-02-wait', 'plan');
  parked(P, 'd-05-park');
  // c-02-wait, live in plan, is refused its build behind the holder
  assert.notEqual(phase(P, 'c-02-wait', ['build']).status, 0);
  // CY-F4 / CX-F2: no blocked finding for a parts wait, now or an hour and a half on; status, its
  // --json and the dashboard's data name the holder
  for (const h of [0, 1.5]) assert.deepEqual(P.metrics(h).findings.filter((f) => ['blocked', 'blocked-without-question'].includes(f.kind) && f.subject === 'c-02-wait'), [], `at ${h} h`);
  const st = P.raw(['status']);
  assert.match(st.out, /c-02-wait .*WAITING BEHIND c-09-hold \(parts: src\/a\.js\)/);
  const row = JSON.parse(P.raw(['status', '--json']).out).tickets.find((r) => r.id === 'c-02-wait');
  assert.equal(row.waits, 'waits behind c-09-hold for parts (src/a.js): live');
  assert.deepEqual(row.parts_wait, { behind: ['c-09-hold'], by: 'holder', parts: ['src/a.js'] });
  const dd = JSON.parse(P.raw(['dashboard-data']).out).tickets.find((r) => r.id === 'c-02-wait');
  assert.equal(dd.waits, row.waits);
  // the holder merges: c-02-wait (its goal first by priority) is next in line on src/a.js; the parked
  // holder, the one down and the fresh one each wait behind it
  P.close('c-09-hold');
  P.land('c-09-hold');
  const moves = JSON.parse(P.raw(['moves', '--json']).out).moves.filter((x) => x.subject.startsWith('ticket:'));
  const of = (id) => moves.find((x) => x.subject === `ticket:${id}`);
  assert.equal(of('c-02-wait').move, 'send-next-step');
  for (const id of ['c-01-park', 'c-04-down']) {
    assert.equal(of(id).words, `Waits behind c-02-wait: that ticket is next in line on its parts (src/a.js); resume it once it has gone`, id);
    assert.equal(of(id).command, null);
  }
  assert.match(of('c-03-fresh').words, /^Waits its turn behind c-02-wait for src\/a\.js$/);
  assert.equal(P.metrics().findings.filter((f) => f.kind === 'parked-under-run' && f.subject === 'c-01-park').length, 0);
  // the parked holder that lost its turn is refused behind the waiter, as is every other start on the part
  assert.match(start(P, ['worker', 'c-01-park', '--resume']), /c-01-park waits its turn behind c-02-wait for src\/a\.js/);
  assert.match(start(P, ['worker', 'c-04-down', '--resume']), /c-04-down waits its turn behind c-02-wait/);
  assert.match(start(P, ['worker', 'c-03-fresh']), /c-03-fresh waits its turn behind c-02-wait/);
  // every offered command that takes parts, run in the order the moves list them, is accepted, each
  // then taking its parts (a window, a build line) before the next runs
  const offered = moves.filter((x) => /^(worker \S+( --resume)?$|send \S+ "The parts you waited for are free)/.test(x.command ?? ''));
  assert.deepEqual(offered.map((x) => x.subject).sort(), ['ticket:c-02-wait', 'ticket:d-05-park']);
  for (const x of offered) {
    const id = x.subject.slice('ticket:'.length);
    if (x.command.startsWith('send ')) { const r = phase(P, id, ['build']); assert.equal(r.status, 0, `${x.command}: ${r.err}`); continue; }
    assert.ok(passes(start(P, x.command.split(' '))), x.command);
    P.window(id);
  }
  // and d-06-fresh, behind d-05-park in the order on src/b.js, now waits behind it live
  assert.match(start(P, ['worker', 'd-06-fresh']), /d-06-fresh waits behind d-05-park for src\/b\.js: their touches overlap/);
  // a live worker still in plan is checked as one of the queue when it moves into code: behind the
  // parked one first in the order on its part, it is refused, and logged blocked behind it
  P.ticket('e-10-park', 'hi', ['src/e.js']);
  P.ticket('e-11-live', 'lo', ['src/e.js']);
  parked(P, 'e-10-park');
  P.run('e-11-live', 'plan');
  const no = phase(P, 'e-11-live', ['build']);
  assert.notEqual(no.status, 0);
  assert.match(no.err, /e-11-live can't start writing code yet: it waits behind e-10-park, next in line on the parts it touches \(src\/e\.js\)/);
  assert.deepEqual(P.lines().filter((l) => l.type === 'phase' && l.by === 'e-11-live').pop().parts_wait, { behind: ['e-10-park'], to: 'build' });
  assert.equal(P.move('e-10-park').move, 'resume');
});

test('CX-F4: validate warns of two that both hold their parts, not of a live worker still in spec beside a builder', () => {
  const P = orderProject('validate-holders');
  P.ticket('v-01-a', 'hi', ['src/a.js']);
  P.ticket('v-02-b', 'lo', ['src/a.js']);
  P.run('v-01-a', 'build');
  P.run('v-02-b', 'spec');
  const v = () => { const r = P.raw(['validate']); return r.out + r.err; };
  assert.doesNotMatch(v(), /^warning: v-01-a and v-02-b both hold/m);
  assert.equal(phase(P, 'v-02-b', ['build', '--force']).status, 0);
  assert.match(v(), /^warning: v-01-a and v-02-b both hold their parts \(live, in a code phase\) and both touch/m);
});
