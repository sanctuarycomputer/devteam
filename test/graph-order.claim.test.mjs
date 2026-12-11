// One predicate each, used everywhere (planning.md D4): a worker is live, down or unknown (workerLive:
// unknown when tmux can't say, its server or the fleet's session missing, as after a restart), and an
// unknown one in a code phase holds its parts for a new start, while its own --resume --if-gone
// relaunch is never refused for them; and only a row that could start now on every count but its
// parts claims a turn on them (a slot, the component cap, memory, not held, no open owner question on
// it, its goal running, its dependencies merged), so a ready one that can't start never stops a live
// one that can, a started spec or plan one keeps its claim, and the moves, status, ready and the
// starts all read the same turns. Through the real CLI, with the clock moved forward (never slept).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { orderProject } from './lib/graph-order.mjs';
import { moveErrors } from './lib/kit-1202-next-moves-ticket-rows.mjs';
import { firstId, RATE, YN } from './lib/answer-words-fixture.mjs';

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

test('DC-F2: after a restart (no tmux server) a new start on held parts fails closed, and a worker\'s own --resume --if-gone relaunch is accepted, as its move says', () => {
  const P = orderProject('restart');
  P.ticket('kit-732-a', 'hi', ['src/a.js']);
  P.ticket('kit-939-b', 'lo', ['src/a.js', 'src/b.js']);
  P.ticket('kit-950-c', 'lo', ['src/a.js']);
  // both mid-build when the machine restarted: no tmux server, so neither window can be read
  P.run('kit-732-a', 'build', 0, { window: false });
  P.run('kit-939-b', 'build', 0, { window: false });
  assert.match(start(P, ['worker', 'kit-950-c']), /kit-950-c waits behind kit-(732-a|939-b) for src\/a\.js.*: their touches overlap/, 'a new start fails closed');
  // each one's own relaunch is never refused for parts, though the other overlaps it
  for (const id of ['kit-732-a', 'kit-939-b']) {
    assert.ok(passes(start(P, ['worker', id, '--resume', '--if-gone'])), `${id} relaunches`);
    const m = P.move(id);
    assert.equal(m.parts, undefined, `${id}: its move waits for no parts`);
    assert.doesNotMatch(m.words, /waits (its turn )?behind/, m.words);
    if (/^worker /.test(m.command ?? '')) assert.ok(passes(start(P, m.command.split(' '))), m.command);
  }
  agree(P);
});

test('DB-F1: with one slot, held by a live low-priority worker gated on its parts, a ready high-priority one claims no turn, and the gated one goes on', () => {
  const P = orderProject('deadlock');
  P.ticket('k-01-hi', 'hi', ['src/a.js']);
  P.ticket('k-02-lo', 'lo', ['src/a.js']);
  P.run('k-02-lo', 'plan');
  // a slot free for k-01-hi: it is first in the order and can start, so k-02-lo's build waits its turn
  P.settings({ max_active_tickets: 2 });
  const no = phase(P, 'k-02-lo', ['build']);
  assert.notEqual(no.status, 0);
  assert.match(no.err, /waits behind k-01-hi/);
  assert.deepEqual(P.move('k-02-lo').parts?.behind, ['k-01-hi']);
  assert.equal(P.move('k-01-hi').move, 'start-worker');
  agree(P);
  // one slot, k-02-lo's own: k-01-hi can't start, so it claims nothing; k-02-lo is told to go on, and does
  P.settings({ max_active_tickets: 1 });
  const m = P.move('k-02-lo');
  assert.equal(m.parts, undefined);
  assert.equal(m.move, 'send-next-step');
  assert.match(m.command, /^send k-02-lo "The parts you waited for are free/);
  assert.equal(P.row('k-01-hi').waits_turn, undefined);
  assert.notEqual(P.move('k-01-hi').move, 'start-worker');
  agree(P);
  const go = phase(P, 'k-02-lo', ['build']);
  assert.equal(go.status, 0, go.err);
});

test('DC-F5: a started spec or plan worker first in the order keeps its claim: a lower one, live or fresh, is never told to go on ahead of it', () => {
  const P = orderProject('started-claim');
  P.window('s-00-keep');
  P.ticket('s-01-hi', 'hi', ['src/s.js']);
  P.ticket('s-02-lo', 'lo', ['src/s.js']);
  P.ticket('s-03-lo', 'lo', ['src/s.js']);
  P.run('s-01-hi', 'spec');
  P.run('s-02-lo', 'plan');
  const no = phase(P, 's-02-lo', ['build']);
  assert.notEqual(no.status, 0);
  assert.match(no.err, /s-02-lo can't start writing code yet: it waits behind s-01-hi/);
  const m = P.move('s-02-lo');
  assert.deepEqual([m.parts?.behind, m.parts?.by], [['s-01-hi'], 'turn']);
  assert.doesNotMatch(m.command ?? '', /parts you waited for are free/);
  assert.match(start(P, ['worker', 's-03-lo']), /s-03-lo waits its turn behind s-01-hi for src\/s\.js/);
  agree(P);
  // its own move into code is accepted; then s-02-lo waits behind it live
  assert.equal(phase(P, 's-01-hi', ['build']).status, 0);
  assert.deepEqual([P.move('s-02-lo').parts?.behind, P.move('s-02-lo').parts?.by], [['s-01-hi'], 'holder']);
  agree(P);
});

test('DB-F2: an owner question on the one first in line: it claims no turn, its move stays the question, and the others go on', () => {
  const P = orderProject('asked-head');
  P.window('q-00-keep');
  P.ticket('q-01-hi', 'hi', ['src/q.js']);
  P.ticket('q-02-lo', 'lo', ['src/q.js']);
  P.ticket('q-03-lo', 'lo', ['src/r.js', 'src/q.js']);
  P.run('q-01-hi', 'plan');
  P.run('q-02-lo', 'plan');
  assert.notEqual(phase(P, 'q-02-lo', ['build']).status, 0, 'behind q-01-hi while nothing holds it back');
  const qid = firstId(P.sup(['ask', '--question', 'Which store does q-01 write to?', '--ticket', 'q-01-hi', '--recommendation', 'Yes', '--choices', YN, ...RATE]));
  assert.equal(P.move('q-01-hi').move, 'answer-question');
  assert.equal(P.move('q-01-hi').ref?.id, qid);
  const m = P.move('q-02-lo');
  assert.equal(m.parts, undefined);
  assert.equal(m.move, 'send-next-step');
  agree(P);
  assert.equal(phase(P, 'q-02-lo', ['build']).status, 0);
  // q-03-lo, fresh, now waits behind q-02-lo live, not behind the asked one
  assert.match(start(P, ['worker', 'q-03-lo']), /q-03-lo waits behind q-02-lo for src\/q\.js: their touches overlap/);
});

test('DC-F6, M6, DB-F3: a held parked or down worker claims no turn; status and the moves agree on a held one and one awaiting word; a down one behind a holder is never offered a resume it would be refused', () => {
  const P = orderProject('held-claims');
  P.window('h-00-keep');
  const until = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const hold = (id) => assert.equal(P.raw(['ticket', 'hold', id, '--reason', 'waits on the vendor', '--for', 'external:the-vendor', '--until', until]).status, 0);
  // DC-F6: parked and held, down and held: each first in the order on its part, neither claims it
  P.ticket('h-01-park', 'hi', ['src/p.js']);
  P.ticket('h-02-fresh', 'lo', ['src/p.js']);
  P.ticket('h-03-down', 'hi', ['src/d.js']);
  P.ticket('h-04-fresh', 'lo', ['src/d.js']);
  parked(P, 'h-01-park');
  P.run('h-03-down', 'build', 0, { window: false });
  assert.match(start(P, ['worker', 'h-02-fresh']), /h-02-fresh waits its turn behind h-01-park/, 'unheld, the parked one is next in line');
  hold('h-01-park');
  hold('h-03-down');
  for (const id of ['h-02-fresh', 'h-04-fresh']) {
    assert.equal(P.row(id).waits_turn, undefined, id);
    assert.ok(passes(start(P, ['worker', id])), id);
  }
  // M6: a gated worker, then held: its move is the hold's, and status shows the hold with no parts wait
  P.ticket('h-05-live', 'hi', ['src/m.js']);
  P.ticket('h-06-gated', 'lo', ['src/m.js']);
  P.run('h-05-live');
  P.run('h-06-gated', 'plan');
  assert.notEqual(phase(P, 'h-06-gated', ['build']).status, 0);
  assert.deepEqual(P.move('h-06-gated').parts?.behind, ['h-05-live']);
  assert.match(P.raw(['status']).out, /h-06-gated .*WAITING BEHIND h-05-live \(parts: src\/m\.js\)/);
  hold('h-06-gated');
  assert.equal(P.move('h-06-gated').parts, undefined);
  const st = JSON.parse(P.raw(['status', '--json']).out).tickets.find((r) => r.id === 'h-06-gated');
  assert.equal(st.parts_wait, undefined);
  assert.doesNotMatch(P.raw(['status']).out, /h-06-gated .*WAITING BEHIND/);
  // T5 (DB-F3): one awaiting word, its window gone, behind a live holder: its move is to give the word,
  // never a parts wait, and it says whom it waits behind rather than "resume it first", which would be
  // refused; once the holder is gone it says resume it, and the resume is accepted
  P.ticket('h-07-live', 'hi', ['src/w.js']);
  P.ticket('h-08-word', 'lo', ['src/w.js']);
  P.run('h-07-live');
  P.run('h-08-word', 'build', 0, { window: false });
  P.phase('h-08-word', 'build', 'awaiting-word', 20000);
  const w = P.move('h-08-word');
  assert.equal(w.move, 'give-word');
  assert.equal(w.parts, undefined);
  assert.match(w.words, /its window is gone, and it waits behind h-07-live for parts \(src\/w\.js\) before it can be resumed/);
  assert.doesNotMatch(w.words, /resume it first/);
  assert.match(start(P, ['worker', 'h-08-word', '--resume']), /h-08-word waits behind h-07-live/);
  assert.doesNotMatch(P.raw(['status']).out, /h-08-word .*WAITING BEHIND/);
  agree(P);
  P.close('h-07-live');
  P.land('h-07-live');
  assert.match(P.move('h-08-word').words, /resume it first, its window is gone/);
  assert.ok(passes(start(P, ['worker', 'h-08-word', '--resume'])));
  agree(P);
});

test('DB-F7: a wake with --if-gone --force goes through the parts gate; --force alone on a plain resume still passes it', () => {
  const P = orderProject('wake-gate');
  P.window('w-00-keep');
  P.ticket('w-01-live', 'hi', ['src/w.js']);
  P.ticket('w-02-park', 'lo', ['src/w.js']);
  P.run('w-01-live');
  parked(P, 'w-02-park');
  assert.match(start(P, ['worker', 'w-02-park', '--resume', '--if-gone', '--force']), /w-02-park waits behind w-01-live for src\/w\.js: their touches overlap/);
  assert.match(start(P, ['worker', 'w-02-park', '--resume', '--if-gone']), /w-02-park waits behind w-01-live/);
  assert.match(start(P, ['worker', 'w-02-park', '--resume', '--force']), /tmux not found/);
});
