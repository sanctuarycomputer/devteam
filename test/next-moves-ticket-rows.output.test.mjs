// next-moves (kit-289): a dead worker's move, a phase's since, and how moves and status print the table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { addTicket, goalMove, phase, project, readyGoal, sleep, ticketMove } from './lib/kit-1202-next-moves-ticket-rows.mjs';
import { hasTmux, json } from './lib/kit.mjs';

const lastAt = (P, id) => json(P.F.ok(P.F.old, ['log', '--by', id, '--json'])).filter((l) => l.type === 'phase').map((l) => l.created_at).sort().at(-1);

// A worker that isn't alive holds nothing: with its tmux session up, a phase in flight whose window is
// gone or whose agent is back at a shell is the supervisor's resume-worker (T8b), since its last line;
// awaiting the word with its window gone, the word is still the supervisor's (T5), and says it must be
// resumed to receive it. A missing session is a reboot (every other fixture here): T8 as before.
test('next-moves: a dead worker\'s move is the supervisor\'s to resume it', { skip: !hasTmux && 'no tmux' }, async (t) => {
  const P = project('dead-worker', { tmux_session: 'nm-dead-worker', max_active_tickets: 5 });
  const tmux = (args) => spawnSync('tmux', args, { env: P.F.env() });
  tmux(['new-session', '-d', '-s', 'nm-dead-worker', '-n', 'main', 'sleep 600']);
  const window = (id, cmd) => tmux(['new-window', '-d', '-t', '=nm-dead-worker:', '-n', id, cmd]);
  const G = readyGoal(P, 'Dead workers', 'dead');
  const lastSeen = (id) => json(P.F.ok(P.F.old, ['log', '--by', id, '--json'])).map((l) => l.created_at).sort().at(-1);
  await t.test('building, its window gone: resume-worker, the supervisor\'s, uncovered', () => {
    addTicket(P, 'ch-71-gone', 'dead');
    phase(P, 'ch-71-gone', 'build');
    const m = ticketMove(P, 'ch-71-gone');
    assert.equal(m.move, 'resume-worker');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.command, 'worker ch-71-gone --resume');
    assert.match(m.words, /its window is gone/);
    assert.equal(m.since, lastSeen('ch-71-gone'));
    assert.deepEqual(m.covered_by, []);
    assert.equal(goalMove(P, G).via, 'ticket:ch-71-gone', 'the supervisor\'s move leads the goal');
  });
  await t.test('building, its agent back at a shell: resume-worker', () => {
    addTicket(P, 'ch-72-exited', 'dead');
    phase(P, 'ch-72-exited', 'build');
    window('ch-72-exited', 'bash');
    const m = ticketMove(P, 'ch-72-exited');
    assert.equal(m.move, 'resume-worker');
    assert.match(m.words, /its agent exited/);
  });
  await t.test('building in a live window: the worker\'s phase (T8)', () => {
    addTicket(P, 'ch-73-alive', 'dead');
    phase(P, 'ch-73-alive', 'build');
    window('ch-73-alive', 'sleep 600');
    const m = ticketMove(P, 'ch-73-alive');
    assert.equal(m.move, 'build');
    assert.equal(m.holder, 'worker');
  });
  await t.test('awaiting the word, its window gone: give the word (T5), resuming it first', () => {
    addTicket(P, 'ch-74-word', 'dead');
    phase(P, 'ch-74-word', 'awaiting-word');
    const m = ticketMove(P, 'ch-74-word');
    assert.equal(m.move, 'give-word');
    assert.equal(m.holder, 'supervisor');
    assert.match(m.words, /^Give the word, or merge; resume it first, its window is gone$/);
  });
  await t.test('blocked with nothing open, its window gone: answer its message (T6), resuming it first', () => {
    addTicket(P, 'ch-75-blocked', 'dead');
    phase(P, 'ch-75-blocked', 'blocked');
    const m = ticketMove(P, 'ch-75-blocked');
    assert.equal(m.move, 'answer-message');
    assert.equal(m.holder, 'supervisor');
    assert.match(m.words, /^Answer its message; resume it first, its window is gone$/);
  });
});

test('next-moves: a phase\'s since is the first line of its run, through liveness pings', () => {
  const P = project('since');
  readyGoal(P, 'Since', 'since');
  addTicket(P, 'ch-41-since', 'since');
  phase(P, 'ch-41-since', 'spec');
  phase(P, 'ch-41-since', 'build');
  const first = lastAt(P, 'ch-41-since');
  sleep(20);
  phase(P, 'ch-41-since', 'build', ['--task', 'T2']);
  sleep(20);
  phase(P, 'ch-41-since', 'build');
  const m = ticketMove(P, 'ch-41-since');
  assert.equal(m.since, first, 'the pings after it keep the first line\'s time');
  const row = json(P.F.ok(P.F.old, ['dashboard-data'])).tickets.find((r) => r.id === 'ch-41-since');
  assert.ok(row, 'the ticket is on the board');
  phase(P, 'ch-41-since', 'verify');
  assert.equal(ticketMove(P, 'ch-41-since').since, lastAt(P, 'ch-41-since'), 'a new phase starts a new run');
});

test('next-moves: moves groups by holder, oldest first, and --holder lists only that holder\'s', () => {
  const P = project('text', { max_active_tickets: 5 });
  readyGoal(P, 'Text', 'text');
  addTicket(P, 'ch-51-older', 'text');
  sleep(1100);
  addTicket(P, 'ch-52-newer', 'text');
  addTicket(P, 'ch-53-work', 'text');
  phase(P, 'ch-53-work', 'build');
  const text = P.F.ok(P.F.old, ['moves']);
  const lines = text.split('\n');
  const head = (h) => lines.indexOf(`${h}:`);
  assert.ok(head('supervisor') >= 0 && head('worker') >= 0, text);
  const older = lines.findIndex((l) => l.includes('ticket:ch-51-older'));
  const newer = lines.findIndex((l) => l.includes('ticket:ch-52-newer'));
  assert.ok(head('supervisor') < older && older < newer, `oldest first under supervisor:\n${text}`);
  assert.ok(lines.findIndex((l) => l.includes('ticket:ch-53-work')) > head('worker'), text);
  const sup = P.F.ok(P.F.old, ['moves', '--holder', 'supervisor']);
  assert.ok(sup.includes('ticket:ch-51-older') && !sup.includes('ticket:ch-53-work') && !/^worker:/m.test(sup), sup);
  const js = json(P.F.ok(P.F.old, ['moves', '--holder', 'supervisor', '--json'])).moves;
  assert.ok(js.length > 0 && js.every((m) => m.holder === 'supervisor'));
});

test('next-moves: status prints each running goal\'s move under it, and /api/data and goal views carry the table\'s', () => {
  const P = project('places');
  const G = readyGoal(P, 'Shown', 'shown');
  addTicket(P, 'ch-61-shown', 'shown');
  phase(P, 'ch-61-shown', 'build');
  const H = readyGoal(P, 'Hidden', 'hidden');
  addTicket(P, 'ch-62-hidden', 'hidden');
  P.owner(['goal', 'hold', H, 'park', '--owner']);
  const status = P.F.ok(P.F.old, ['status']).split('\n');
  const at = status.findIndex((l) => /^goal\s/.test(l) && l.includes(G) && l.includes('Shown'));
  assert.ok(at >= 0, status.join('\n'));
  assert.match(status[at + 1], /^\s+next: worker {2}Building {2}\d+ min/);
  assert.ok(P.move(`goal:${H}`), 'the parked goal has a move');
  assert.ok(!status.some((l) => l.includes(H)), `a parked goal isn't running, so status leaves it out:\n${status.join('\n')}`);
  assert.match(P.F.ok(P.F.old, ['help']), /status \[--json\].*status also prints each running goal with its next move under it/, 'help says so');
  const moves = P.moves();
  const d = json(P.F.ok(P.F.old, ['dashboard-data']));
  const bySubject = (xs) => Object.fromEntries(xs.map((m) => [m.subject, { ...m, since: undefined }]));
  assert.deepEqual(bySubject(d.next_moves), bySubject(moves));
  const view = d.ooda.goals.find((g) => g.id === G);
  assert.ok(view.next_move, 'the dashboard goal view has a move');
  assert.equal(view.next_move.via, 'ticket:ch-61-shown');
  assert.ok(P.goal(G).next_move, 'the goal view has a move');
  assert.equal(P.goal(G).next_move.via, 'ticket:ch-61-shown');
});
