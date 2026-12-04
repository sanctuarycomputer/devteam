// The responder's session (kit-103): devteam.mjs responder starts a session that answers the owner's
// thread turns at once, in a window and worktree of its own, with the workers' deny rules and no
// Stop hook; thread reply grows --pending, the owed turns it answers, and the responder's
// "the supervisor has answered this" guard; thread list --waiting --responder is its queue; its
// spend is its own; and responder_command is the owner's alone.
// R12 (what the responder plants does not run at its next start) is in
// test/responder-session-planted.test.mjs, -blocks.test.mjs and -nested.test.mjs (kit-1098: split
// to stay inside CI's per-file watchdog); the shared fixture is test/lib/responder-session-fixture.mjs.
// Run: node --test test/responder-session.replies.test.mjs
// kit-1208: responder-session.replies: R3, R6, R7, R6b, R7b, R6c, R7c; split from test/responder-session.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { dashboardOnFreePort, json } from './lib/kit.mjs';
import { RESPONDER, SUP, fixture } from './lib/responder-session-fixture.mjs';

test('R3: the responder replies (--pending) and hands over; thread show, /api/threads and its queue', async (t) => {
  const F = fixture('responder-replies');
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  t.after(async () => { await dash.stop(); F.done(); });
  const T = F.owner(['thread', 'new', '--title', 'Header colour', '--', 'Make the header darker.']).split('\n')[0];
  let U;
  await t.test('R3a: thread reply --pending as the responder: a turn by responder, pending', () => {
  const r = F.run(F.old, ['thread', 'reply', T, 'Looking now.', '--pending'], RESPONDER);
  assert.equal(r.status, 0, r.err || r.out);
  U = r.out.split('\n')[0];
  assert.match(U, /^u-\S+-responder$/, 'a turn by responder');
  assert.equal(json(F.ok(F.old, ['log', '--id', U, '--json']))[0].pending, true, 'pending on its line');
  });
  await t.test('R3b: thread show names responder beside its time', () => {
  const shown = F.ok(F.old, ['thread', 'show', T]);
  assert.match(shown, new RegExp(`^\\S+ responder \\(${U}\\)`, 'm'), `thread show names responder beside its time:\n${shown}`);
  assert.match(shown, new RegExp(`^\\S+ responder \\(${U}\\) \\(pending\\):`, 'm'), 'and says it is pending');
  // --pending is a reply's, never the owner's own turn
  assert.match(F.fails(['thread', 'say', T, 'More.', '--pending']), /--pending goes with a reply/);
  });
  await t.test('R3c: /api/threads shows it as the supervisor\'s, writer responder', async () => {
  const api = await (await fetch(`http://127.0.0.1:${port}/api/threads`)).json();
  const turn = api.threads.find((x) => x.id === T).turns.find((u) => u.id === U);
  assert.deepEqual([turn.by, turn.writer], ['supervisor', 'responder'], "/api/threads: the supervisor's side, written by responder");
  });
  await t.test('R3d: send --kind handoff --thread is accepted from the responder', () => {
  const h = F.run(F.old, ['send', 'supervisor', "Needs a decision (owner's turn)", '--kind', 'handoff', '--thread', T], RESPONDER);
  assert.equal(h.status, 0, h.err);
  assert.match(h.out, /^m-\S+-responder$/m);

  });
  await t.test('R3e: thread list --waiting --responder: owed turns routed to it, oldest first', () => {
  assert.equal(F.ok(F.old, ['thread', 'list', '--waiting', '--responder'], RESPONDER), 'no turn is waiting on the responder', 'an empty queue says so');
  assert.match(F.fails(['thread', 'list', '--responder'], RESPONDER), /--responder goes with --waiting/);
  const thread = (title, ago) => F.hand('owner', { type: 'thread', title }, ago);
  const turn2 = (by, th, text, ago, extra = {}) => F.hand(by, { type: 'turn', thread: th, text, ...extra }, ago);
  const T2 = thread('second', 260000);
  const q2 = turn2('owner', T2, 'Second, but written first', 200000, { routed_to: 'responder' });
  const T1 = thread('first', 310000);
  const q1 = turn2('owner', T1, 'First in line', 300000, { routed_to: 'responder' });
  const T3 = thread('answered', 410000);
  turn2('owner', T3, 'Answered by the supervisor', 400000, { routed_to: 'responder' });
  turn2('supervisor', T3, 'Done.', 350000);
  const T4 = thread('supervisor routed', 510000);
  turn2('owner', T4, 'Routed to the supervisor', 500000, { routed_to: 'supervisor' });
  const T5 = thread('resolved', 610000);
  turn2('owner', T5, 'Then resolved', 600000, { routed_to: 'responder' });
  F.hand('owner', { type: 'thread', op: 'set', id: T5, status: 'resolved', outcome: null }, 590000);
  // resolved, then reopened with no words: the old turn is owed nothing still (the spine: a reopen's words make a turn owed)
  const T6 = thread('reopened', 710000);
  turn2('owner', T6, 'Before the resolve', 700000, { routed_to: 'responder' });
  F.hand('owner', { type: 'thread', op: 'set', id: T6, status: 'resolved', outcome: null }, 690000);
  F.hand('owner', { type: 'thread', op: 'set', id: T6, status: 'open' }, 680000);
  const list = json(F.ok(F.old, ['thread', 'list', '--waiting', '--responder', '--json'], RESPONDER));
  assert.deepEqual(list.map((x) => x.turn), [q1, q2], `owed turns routed to the responder, oldest first: ${JSON.stringify(list)}`);
  assert.deepEqual(list.map((x) => x.thread), [T1, T2]);
  const text = F.ok(F.old, ['thread', 'list', '--waiting', '--responder'], RESPONDER).split('\n');
  assert.ok(text[0].includes(q1) && text[1].includes(q2) && text.length === 2, text.join('\n'));
  assert.match(text[0], new RegExp(`^${q1} in ${T1} \\(\\d+ min\\) "First in line"$`), 'each line: the turn, its thread, its age and its first words');
  });
});

test('R6: a responder reply to turns the supervisor answered since its last turn needs --anyway', () => {
  const F = fixture('responder-anyway');
  try {
    const T = F.owner(['thread', 'new', '--title', 'Copy', '--', 'Shorten the hero line.']).split('\n')[0];
    const P = F.ok(F.old, ['thread', 'reply', T, 'On it.', '--pending'], RESPONDER).split('\n')[0];
    F.owner(['thread', 'say', T, 'Also the footer.']);
    F.sup(['thread', 'reply', T, 'Both done.']);
    const turns = () => json(F.ok(F.old, ['thread', 'show', T, '--json'])).turns.length;
    const n = turns();
    const r = F.run(F.old, ['thread', 'reply', T, 'Done too.'], RESPONDER);
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /the supervisor has answered this/);
    assert.equal(turns(), n, 'nothing written');
    const ok = F.run(F.old, ['thread', 'reply', T, 'Done too.', '--anyway', '--re', P], RESPONDER);
    assert.equal(ok.status, 0, ok.err);
    assert.equal(turns(), n + 1, '--anyway writes the turn');
    // new owner words after the supervisor's: the responder answers them with no --anyway
    F.owner(['thread', 'say', T, 'One more thing.']);
    assert.equal(F.run(F.old, ['thread', 'reply', T, 'Noted.'], RESPONDER).status, 0);
    // --anyway is the responder's
    assert.match(F.fails(['thread', 'reply', T, 'x', '--anyway'], SUP), /--anyway is the responder's/);
  } finally { F.done(); }
});

test('R7: thread reply prints the owed owner turns it answers, id and first 60 characters, before it writes', () => {
  const F = fixture('responder-owed');
  try {
    const long = 'Please make the checkout button larger and move it above the fold on mobile too.';
    const T = F.owner(['thread', 'new', '--title', 'Button', '--', long]).split('\n')[0];
    F.owner(['thread', 'say', T, 'And green.']);
    const [x, y] = json(F.ok(F.old, ['thread', 'show', T, '--json'])).turns.map((u) => u.id);
    const r = F.run(F.old, ['thread', 'reply', T, 'Will do.'], SUP);
    assert.equal(r.status, 0, r.err);
    assert.match(r.err, new RegExp(`answering ${x}: "${long.slice(0, 60)}…"`), r.err);
    assert.match(r.err, new RegExp(`answering ${y}: "And green\\."`), r.err);
    assert.match(r.out.split('\n')[0], /^u-\S+-supervisor$/, 'the id is still the first line it prints');
    // nothing owed: nothing printed
    const again = F.run(F.old, ['thread', 'reply', T, 'Done.'], SUP);
    assert.doesNotMatch(again.err, /answering/);
  } finally { F.done(); }
});

test('R6b: the responder\'s late follow-up to its own pending turn, after the supervisor answered, needs --anyway', () => {
  const F = fixture('responder-anyway-late');
  try {
    // the other backstop: the responder said it was on it, stalled, and the supervisor answered; its late follow-up needs --anyway too
    const T2 = F.owner(['thread', 'new', '--title', 'Stalled', '--', 'Rename the footer link.']).split('\n')[0];
    const P2 = F.ok(F.old, ['thread', 'reply', T2, 'Doing it.', '--pending'], RESPONDER).split('\n')[0];
    F.sup(['thread', 'reply', T2, 'Done: renamed.']);
    const late = F.run(F.old, ['thread', 'reply', T2, 'Renamed.'], RESPONDER);
    assert.notEqual(late.status, 0, 'a late follow-up after the supervisor answered is refused');
    assert.match(late.err, /the supervisor has answered this/);
    assert.equal(F.run(F.old, ['thread', 'reply', T2, 'Renamed.', '--anyway', '--re', P2], RESPONDER).status, 0);
  } finally { F.done(); }
});

test('R7b: a turn before a resolve is owed nothing after a reopen with no words: nothing printed', () => {
  const F = fixture('responder-owed-reopen');
  try {
    // an owner turn followed by a resolve, then a reopen with no words: owed nothing, so nothing printed
    const T2 = F.owner(['thread', 'new', '--title', 'Later', '--', 'Never mind.']).split('\n')[0];
    F.owner(['thread', 'resolve', T2]);
    F.owner(['thread', 'reopen', T2]);
    const after = F.run(F.old, ['thread', 'reply', T2, 'Anything else?', '--no-ask', 'a sign-off', '--off-subject', 'checking in after the reopen'], SUP);
    assert.equal(after.status, 0, after.err);
    assert.doesNotMatch(after.err, /answering/, 'a turn before a resolve is owed nothing after a bare reopen');
  } finally { F.done(); }
});

test('R6c: owner words after the supervisor\'s answer lift the guard: the responder replies with no --anyway', () => {
  const F = fixture('responder-anyway-owner-after');
  try {
    const T = F.owner(['thread', 'new', '--title', 'Logo', '--', 'Swap the logo.']).split('\n')[0];
    F.sup(['thread', 'reply', T, 'Swapped.']);
    F.owner(['thread', 'say', T, 'Thanks, and the favicon?']);
    const r = F.run(F.old, ['thread', 'reply', T, 'Looking at the favicon.'], RESPONDER);
    assert.equal(r.status, 0, `the owner spoke after the supervisor, so the responder may answer: ${r.err}`);
  } finally { F.done(); }
});

test('R7c: an owner turn and a non-owner turn at the same millisecond: the owner turn counts as answered (as threadView decides whose move it is)', () => {
  const F = fixture('responder-owed-tie');
  try {
    const at = new Date(Date.now() - 60000).toISOString();
    const stamp = at.slice(0, 10).replace(/-/g, '') + '-' + at.slice(11, 23).replace(/[:.]/g, '');
    const logDir = path.join(F.old, 'docs/devteam/run/log');
    const T = F.hand('owner', { type: 'thread', title: 'tie' }, 120000);
    const put = (by, o) => fs.appendFileSync(path.join(logDir, `${by}-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id: `u-${stamp}-${by}`, at, by })}\n`);
    put('owner', { type: 'turn', thread: T, text: 'Same moment', routed_to: 'responder' });
    put('supervisor', { type: 'turn', thread: T, text: 'Same moment too' });
    assert.deepEqual(json(F.ok(F.old, ['thread', 'list', '--waiting', '--responder', '--json'], RESPONDER)), [], 'a tie is answered: nothing owed');
    const r = F.run(F.old, ['thread', 'reply', T, 'Anything else?', '--no-ask', 'a sign-off', '--off-subject', 'checking in after the tie'], SUP);
    assert.equal(r.status, 0, r.err);
    assert.doesNotMatch(r.err, /answering/, 'nothing printed as answered');
  } finally { F.done(); }
});
