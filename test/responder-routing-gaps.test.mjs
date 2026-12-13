// kit-1527: responder and routing leftovers from kit-102/kit-104 (o-20261209-131849852-supervisor).
// G2 responderHealth: prompt words above the responder's input box (an owner's typed turn) are not a
// stuck pane. G6 responderIdle: a pending turn the thread's resolve or a supervisor turn settled
// leaves the responder idle. G7 supervisorAnswered: after the supervisor answered a turn routed to
// the responder, an owner turn routed to someone else keeps the guard on the responder's late reply.
// G4 and G10 were fixed before (askedFor's refusal; settledByLanding's addressed rule): pinned here.
// G7d-e run the same guard for a kit-109 ticket session.
// Run: node --test test/responder-routing-gaps.test.mjs (tmux, on the fixtures' own sockets).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MIN, RESPONDER, SUP, NO_TMUX, sleep } from './lib/responder-routing.mjs';
import { start } from './lib/kit-1208-responder-routing.mjs';
import { addTicket, phase, project, readyGoal, ticketMove } from './lib/kit-1202-next-moves-ticket-rows.mjs';
import { X, Y, WORKER, item, fixture as sessionFixture } from './lib/kit-1208-session-threads.mjs';

const RULE = '─'.repeat(40);
// the stand-in's pane: an owner's turn as the agent shows it, its second line reading like a prompt,
// with the agent's empty input box under it
const TURN_ABOVE_BOX = `> [devteam thread t-x from owner] Please look at the header.\nDo you want to proceed with the darker one?\n${RULE}\n❯\n${RULE}`;

test('responder routing gaps (kit-1527)', { skip: NO_TMUX, timeout: 280000 }, async (t) => {
  const { F, it, routed, oldThread, after } = start(t);
  const firstTurn = (T) => F.turn(F.show(T).turns[0].id);
  await it('G2a prompt words above the input box: the responder is up, and takes the turn', () => {
    try {
      F.up({ banner: TURN_ABOVE_BOX });
      const { U } = F.thread('Prompt words in a turn');
      assert.equal(routed(U), 'responder', 'a turn shown above the input box is no dialog');
    } finally { F.up(); }
  });
  await it('G2b the same words with no input box under them: stuck, the supervisor takes it', () => {
    try {
      F.up({ banner: 'Do you want to proceed with the darker one?' });
      const { U } = F.thread('A prompt up');
      assert.equal(routed(U), 'supervisor', 'a prompt with no input box under it holds the pane');
    } finally { F.up(); }
  });
  await it('G2c a usage-limit banner above the input box: still stuck, the supervisor takes it', () => {
    try {
      F.up({ banner: `Claude usage limit reached. Your limit resets at 5pm.\n${RULE}\n❯\n${RULE}` });
      const { U } = F.thread('A limit above the box');
      assert.equal(routed(U), 'supervisor', 'only a prompt line is let off by the input box under it');
    } finally { F.up(); }
  });
  await it('G2d the input box above a prompt line: still stuck, the supervisor takes it', () => {
    try {
      F.up({ banner: `${RULE}\n❯\n${RULE}\nDo you want to proceed with the darker one?` });
      const { U } = F.thread('A prompt under the box');
      assert.equal(routed(U), 'supervisor', 'an input box above the prompt line does not let it off');
    } finally { F.up(); }
  });
  await it('G6a its pending turn in a thread resolved since: idle, the next turn is typed', () => {
    const A = oldThread(5 * MIN);
    F.writerTurn('responder', A, 2 * MIN, { pending: true });
    after(() => F.owner(['thread', 'resolve', A]));
    const { T } = after(() => F.thread('After a resolved promise'));
    assert.equal(firstTurn(T).delivered, 'typed', 'a resolved promise keeps it busy no longer');
  });
  await it('G6b its pending turn settled by a supervisor turn since: idle, the next turn is typed', () => {
    const A = oldThread(5 * MIN);
    F.writerTurn('responder', A, 2 * MIN, { pending: true });
    F.writerTurn('supervisor', A, 1 * MIN);
    const { T } = after(() => F.thread('After a settled promise'));
    assert.equal(firstTurn(T).delivered, 'typed', 'a settled promise keeps it busy no longer');
  });
  await it('G6c its pending turn still open: busy, the next turn is queued', () => {
    const A = oldThread(5 * MIN);
    F.writerTurn('responder', A, 2 * MIN, { pending: true });
    const { T } = after(() => F.thread('After an open promise'));
    assert.equal(firstTurn(T).delivered, 'queued', 'an open promise keeps it busy');
  });
  await it('G7a the supervisor answered its turn, then the owner spoke to the supervisor: the late reply needs --anyway', () => {
    const T = oldThread(10 * MIN);
    F.ownerTurn(T, 6 * MIN, 'responder', 'typed');
    F.writerTurn('supervisor', T, 5 * MIN);
    F.ownerTurn(T, 4 * MIN, 'supervisor');
    const r = F.run(['thread', 'reply', T, 'The late answer.'], RESPONDER);
    assert.notEqual(r.status, 0, 'the guard holds for an answer the supervisor already gave');
    assert.match(r.err, /--anyway/, 'and names --anyway');
    const n = F.show(T).turns.length;
    const a = F.run(['thread', 'reply', T, 'The late answer.', '--anyway'], RESPONDER);
    assert.equal(a.status, 0, a.err);
    assert.equal(F.show(T).turns.length, n + 1, '--anyway writes it');
  });
  await it('G7b none of its turns before the supervisor\'s answer: owner words since lift the guard', () => {
    const T = oldThread(10 * MIN);
    F.ownerTurn(T, 6 * MIN, 'supervisor');
    F.writerTurn('supervisor', T, 5 * MIN);
    F.ownerTurn(T, 4 * MIN, 'supervisor');
    const r = F.run(['thread', 'reply', T, 'Looking at it.'], RESPONDER);
    assert.equal(r.status, 0, `the owner spoke after the supervisor, so the responder may answer: ${r.err}`);
  });
  await it('G7c its turn answered by the supervisor, then owner words routed to it: the guard lifts', () => {
    const T = oldThread(10 * MIN);
    F.ownerTurn(T, 6 * MIN, 'responder', 'typed');
    F.writerTurn('supervisor', T, 5 * MIN);
    F.ownerTurn(T, 4 * MIN, 'responder', 'typed');
    const r = F.run(['thread', 'reply', T, 'On the new words.'], RESPONDER);
    assert.equal(r.status, 0, `owner words routed to the responder are its to answer: ${r.err}`);
  });
  await it('G4 (fixed before) the supervisor\'s reply after the responder answered: refused, nothing written', () => {
    const T = oldThread(10 * MIN);
    F.ownerTurn(T, 6 * MIN, 'responder', 'typed');
    F.writerTurn('responder', T, 5 * MIN);
    const n = F.show(T).turns.length;
    const r = F.run(['thread', 'reply', T, 'A second answer.'], SUP);
    assert.notEqual(r.status, 0, 'a reply answering nothing owed is refused');
    assert.match(r.err, /is waiting on you/);
    assert.equal(F.show(T).turns.length, n, 'nothing written');
  });
});

test('G7 for a ticket session (kit-109): its late reply to a turn the supervisor answered needs --anyway', { skip: NO_TMUX, timeout: 200000 }, async (t) => {
  const S = sessionFixture('k1527-g7-session');
  t.after(() => S.done());
  // one open thread per subject: G7d on Y's ticket, G7e on X's
  for (const id of [X, Y]) { S.ticket(id); S.phase(id, 'build'); S.pane(id); }
  await t.test('G7d the owner then spoke to the supervisor: the guard holds', () => {
    const { T, U } = S.newThread(item(`ticket:${Y}`), 'y first');
    assert.equal(S.lineOf(U).routed_session, `${Y}`, `the first turn is the session's: ${JSON.stringify(S.lineOf(U))}`);
    S.sup(['thread', 'reply', T, 'The worker is busy; it ships today']);
    sleep(5);
    S.hand('owner', { type: 'turn', thread: T, text: 'And the footer?', routed_to: 'supervisor' }, 0);
    const before = S.logSizes();
    const r = S.run(S.old, ['thread', 'reply', T, 'late answer', '--refs', `ticket:${Y}`], WORKER(Y));
    assert.match(`${r.err}${r.out}`, /the supervisor has answered this/, 'the late answer is held');
    assert.equal(S.logSizes(), before, 'nothing written');
  });
  await t.test('G7e the owner then spoke to the session: the guard lifts', () => {
    const { T } = S.newThread(item(`ticket:${X}`), 'y again');
    S.sup(['thread', 'reply', T, 'The worker is busy; it ships today']);
    sleep(5);
    const U2 = S.say(T, 'And the footer?');
    assert.equal(S.lineOf(U2).routed_session, `${X}`, 'the owner words are the session\'s');
    const r = S.run(S.old, ['thread', 'reply', T, 'On the footer', '--refs', `ticket:${X}`], WORKER(X));
    assert.equal(r.status, 0, r.err);
  });
});

test('G10 (fixed before) an addressed message is no open ask', { timeout: 120000 }, async (t) => {
  // the fixture's own after() removes it (kit-1202-next-moves-ticket-rows)
  const P = project('k1527-g10', { next_move_owed_minutes: 0, max_active_tickets: 5 });
  readyGoal(P, 'Rows', 'rows');
  addTicket(P, 'ch-01-first', 'rows');
  addTicket(P, 'ch-02-blocked', 'rows', { depends_on: ['ch-01-first'] });
  phase(P, 'ch-02-blocked', 'blocked');
  const T = P.owner(['thread', 'new', '--title', 'A note', '--', 'Look at this.']).split('\n')[0];
  // the ticket's mark on a note, as the kit writes it (a session's addressed message, to the owner)
  const at = new Date().toISOString();
  const stamp = `${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`;
  const id = `m-${stamp}-ch-02-blocked`;
  fs.appendFileSync(path.join(P.F.old, 'docs/devteam/run/log', 'ch-02-blocked.jsonl'), `${JSON.stringify({ v: 1, id, type: 'message', op: 'new', at, by: 'ch-02-blocked', to: 'owner', kind: 'addressed', thread: T, text: 'Fixed the header.', re: null, ticket: 'ch-02-blocked' })}\n`);
  assert.equal(JSON.parse(P.sup(['log', '--id', id, '--json'])).length, 1, 'the mark is in the log');
  await t.test('G10a a blocked ticket with only a mark still waits for its dependency', () => {
    const m = ticketMove(P, 'ch-02-blocked');
    assert.equal(m.move, 'waits-for-ticket', `a mark asks the supervisor nothing: ${m.move}`);
  });
  await t.test('G10b the mark is no open message', () => {
    // messages lists one address's messages: the mark's is the owner's
    assert.match(P.sup(['messages', '--to', 'owner']), new RegExp(id), 'though it is the owner\'s message');
    assert.doesNotMatch(P.sup(['messages', '--open', '--to', 'owner']), new RegExp(id), 'a mark awaits no reply');
  });
});
