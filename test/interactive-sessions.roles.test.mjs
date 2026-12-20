// IT-1 (interactive threads): an owner thread's own agent session is a writer of its own,
// session-<thread id>, with a ticket's rank. It replies in its own thread only (and --asks there),
// hands that thread to the supervisor, and the role check refuses it everything the supervisor and the
// owner do: by DEVTEAM_ROLE=session, and by a checkout on branch session/<thread id> with no
// environment at all. The integrity check holds its lines, and every other writer's, to the same.
// Run with TMUX unset: the fixture has its own tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SESSION = (t) => ({ DEVTEAM_ROLE: 'session', DEVTEAM_THREAD: t });
const lastLine = (file) => JSON.parse(cliRead(fs.readFileSync, fs, file, 'utf8').trim().split('\n').pop());

test('IT-1: a thread\'s session, its writer class and the role check', async (t) => {
  const F = threadsFixture('it1-roles');
  t.after(() => F.done());
  const T = F.owner(['thread', 'new', '--title', 'Make the button purple', '--', 'make the buy button purple']).split('\n')[0];
  const T2 = F.owner(['thread', 'new', '--title', 'Another thread', '--', 'and the footer?']).split('\n')[0];
  const me = `session-${T}`;
  const file = path.join(F.logDir, `${me}.jsonl`);

  await t.test('its reply is a turn by session-<thread>, in its own file, in its own thread', () => {
    const u = F.ok(F.old, ['thread', 'reply', T, 'On it: the button is purple in the draft now'], SESSION(T)).split('\n')[0];
    const line = lastLine(file);
    assert.equal(line.id, u);
    assert.equal(line.by, me);
    assert.equal(line.thread, T);
  });
  await t.test('--asks writes its clarifying question as asks: true, the words the flag\'s', () => {
    F.ok(F.old, ['thread', 'reply', T, '--asks', 'Which purple: the brand one or a lighter one?'], SESSION(T));
    const line = lastLine(file);
    assert.equal(line.asks, true);
    assert.equal(line.text, 'Which purple: the brand one or a lighter one?');
  });
  await t.test('it never writes in another thread', () => {
    const said = F.fails(['thread', 'reply', T2, 'the footer too'], SESSION(T));
    assert.match(said, new RegExp(`you are ${T}'s session: you reply there only`));
  });
  await t.test('--asks is a thread session\'s alone', () => {
    const said = F.fails(['thread', 'reply', T, '--asks', 'which one?'], F.SUP);
    assert.match(said, /--asks is a thread's own session's/);
  });
  await t.test('DEVTEAM_ROLE=session needs a thread id', () => {
    assert.match(F.fails(['thread', 'reply', T, 'hi'], { DEVTEAM_ROLE: 'session' }), /DEVTEAM_ROLE=session needs DEVTEAM_THREAD/);
  });
  await t.test('supervisorOnly refuses it: merge, ask, approve, settings', () => {
    for (const args of [['merge', '--chore', 'x'], ['merge', '--session', T], ['ask', '--question', 'Ship it?'], ['act', '--class', 'approve-spec', '--refs', 'x', '--', 'ok'], ['settings', 'set', 'tick_minutes', '5']]) {
      const said = F.fails(args, SESSION(T));
      assert.match(said, /the supervisor does this; a thread's session tells it/, args.join(' '));
    }
  });
  await t.test('ownerWriter refuses it: by its role, by DEVTEAM_THREAD alone, and by its worktree', () => {
    assert.match(F.fails(['thread', 'say', T, 'from the session'], SESSION(T)), /owner commands don't run in an agent session \(DEVTEAM_ROLE=session\)/);
    assert.match(F.fails(['thread', 'say', T, 'from the session'], { DEVTEAM_THREAD: T }), /DEVTEAM_THREAD=/);
  });
  await t.test('a checkout on session/<thread> with no environment writes as that session, never the supervisor or the owner', () => {
    const wt = path.join(F.old, '.worktrees', me);
    F.g(['worktree', 'add', '-q', '-b', `session/${T}`, wt, 'HEAD'], F.old);
    const dt = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
    const run = (args) => F.run(wt, args);
    // the kit runs by its absolute path from the session's worktree, as a session does
    const who = F.run(F.old, ['whoami']);
    assert.match(who.out, /writer=supervisor/);
    const r = run(['whoami']);
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, new RegExp(`writer=${me}`));
    assert.match(r.out, /DEVTEAM_ROLE=session/);
    const m = run(['merge', '--chore', 'x']);
    assert.notEqual(m.status, 0);
    assert.match(m.err, /the supervisor does this; a thread's session tells it/);
    const o = run(['thread', 'say', T, 'as the owner?']);
    assert.notEqual(o.status, 0);
    assert.match(o.err, new RegExp(`this checkout is on session/${T}`));
    assert.ok(fs.existsSync(dt));
  });
  await t.test('a branch session/<x> that names no thread writes nothing', () => {
    const wt = path.join(F.old, '.worktrees', 'session-bad');
    F.g(['worktree', 'add', '-q', '-b', 'session/not-a-thread', wt, 'HEAD'], F.old);
    const r = F.run(wt, ['thread', 'reply', T, 'hi']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /branch session\/not-a-thread names no thread/);
  });
  await t.test('it hands its own thread to the supervisor, and only that one, and sends nothing to a worker', () => {
    F.ok(F.old, ['send', 'supervisor', 'the owner asks for a CI change', '--kind', 'handoff', '--thread', T], SESSION(T));
    assert.match(F.fails(['send', 'supervisor', 'that one too', '--kind', 'handoff', '--thread', T2], SESSION(T)), /hand over only that thread/);
    assert.match(F.fails(['send', 'web-01-x', 'hello'], SESSION(T)), /sends the supervisor info and handoffs only/);
    assert.match(F.fails(['send', 'supervisor', 'merge me', '--kind', 'merge-request'], SESSION(T)), /sends the supervisor info and handoffs only/);
  });
  await t.test('the integrity check: its turns stay in its thread and ask nothing; asks and proof are whose they are', () => {
    const turn = (o) => ({ type: 'turn', thread: T, text: 'words', ...o });
    const cases = [
      [[me, turn({ thread: T2 })], /a session writes turns in its own thread/],
      [[me, turn({ question: 'q-20261205-000000000-supervisor' })], /a session's turns ask nothing/],
      [['supervisor', turn({ asks: true })], /asks is on a session's turn/],
      [['supervisor', turn({ proof: { port: 1 } })], /proof on a turn or a thread is the gateway's signature on the owner's own/],
      [[me, turn({ proof: { port: 1 } })], /proof on a turn or a thread is the gateway's signature on the owner's own/],
      [['owner', turn({ routed_to: 'session', routed_session: `session-${T2}` })], /routed_session names this thread's own session/],
      [[me, { type: 'message', id: `m-20261205-000000001-${me}`, to: 'supervisor', kind: 'merge-request', text: 'merge it' }], /a session sends handoff and info messages only/],
      [['supervisor', { type: 'ticket', id: `session-${T}`, title: 'x', feature: 'f', component: 'c', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [], done_when: ['x'] }], /a ticket id is never session-<thread id>/],
    ];
    for (const [[by, o], re] of cases) {
      const file = by === me ? `${me}.jsonl` : null;
      const r = F.checkWith([by, o, file]);
      assert.notEqual(r.status, 0, `${JSON.stringify(o)} should be refused`);
      assert.match(r.said, re);
    }
    // the owner's turn routed to its own thread's session is fine, and so is the owner's proof
    const ok = F.checkWith(['owner', turn({ routed_to: 'session', routed_session: me })]);
    assert.doesNotMatch(ok.said, /routed_session/);
    const signed = F.checkWith(['owner', turn({ proof: { port: 1, ts: '1', nonce: 'n', sig: 's', body: 'e30=' } })]);
    assert.doesNotMatch(signed.said, /proof/);
  });
});
