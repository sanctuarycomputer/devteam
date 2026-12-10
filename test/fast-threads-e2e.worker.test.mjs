// Fast threads end to end (kit-107), one part of the test kit-1208 split, with a fixture of its own: a thread
// about a ticket with a live stub worker (E14). test/lib/kit-1208-fast-threads.mjs says what the test does
// and holds what the parts share. Run: node --test test/fast-threads-e2e.worker.test.mjs (tmux, on a private
// TMUX_TMPDIR and a server of its own)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { NO_TMUX, sleep, MIN, ahead, TICKET, STUB, history, start, E0 } from './lib/kit-1208-fast-threads.mjs';

test('fast threads end to end (kit-107): E14', { skip: NO_TMUX, timeout: 290000 }, async (t) => {
  const c = start(t, 'fast-threads-e2e-worker');
  const { F, it, run, stubLog, replyTo, routed, measure, waiting } = c;
  await E0(c);

  // Setup for E14, no assertion: measure.sh prints nothing with fewer than twenty owner turns since
  // the responder's first; at the base E1 to E13 gave E14 those. All answered, so none turns slow
  // when E14 moves the clock 31 s.
  history(F, 20);

  await it('E14 a thread about a ticket with a live stub worker goes to the worker\'s pane; its reply counts; its handoff wakes wait and stays open', async () => {
    F.sup(['feature', 'add', 'checkout', '--json', JSON.stringify({ title: 'Checkout', goals: [F.goal], stories: [{ id: 'CO-S1', text: 'copy reads well', release: 'v1.0.0' }] })]);
    F.sup(['ticket', 'add', TICKET, '--json', JSON.stringify({ title: 'the checkout copy', feature: 'checkout', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['CO-S1'], depends_on: [], touches: ['src/**'], done_when: ['the copy test passes'] })]);
    const wt = path.join(F.old, '.worktrees', TICKET);
    F.g(['worktree', 'add', '-q', '-b', `ticket/${TICKET}`, wt, 'origin/main'], F.old);
    const W = { DEVTEAM_TICKET: TICKET, DEVTEAM_ROLE: 'worker' };
    const ph = F.run(['phase', 'build'], W);
    assert.equal(ph.status, 0, ph.err);
    const env = `DEVTEAM_HOME=${F.old} DEVTEAM_RUN=${run} DEVTEAM_TICKET=${TICKET} DEVTEAM_ROLE=worker`;
    assert.equal(F.tmux(['new-window', '-d', '-t', `=${F.session}:`, '-n', TICKET, '-c', wt, `env ${env} ${process.execPath} ${STUB}`]).status, 0);
    const wTarget = `=${F.session}:${TICKET}`;
    for (let i = 0; i < 300 && !(F.tmux(['capture-pane', '-p', '-t', wTarget]).stdout ?? '').includes(`stub ${TICKET} up`); i++) sleep(100);
    const keys = F.P.typed();
    const rBefore = stubLog().length;
    const m0 = measure();
    const n = F.thread('Checkout copy', `ticket:${TICKET}`);
    assert.deepEqual([routed(n.U), F.turn(n.U).routed_session], ['session', TICKET], `routed_to session ${TICKET}: ${JSON.stringify(F.turn(n.U))}`);
    const r = replyTo(n.T, n.U, 20000, TICKET);
    assert.ok(r, `the worker's reply lands in the thread; worker log:\n${stubLog(TICKET)}`);
    assert.match(stubLog(TICKET), new RegExp(`read \\[devteam thread ${n.T} from owner`), 'typed into the worker\'s pane');
    assert.doesNotMatch(stubLog().slice(rBefore), new RegExp(n.T), 'not the responder\'s');
    assert.doesNotMatch(F.P.typed().slice(keys.length), new RegExp(n.T), 'nor the supervisor\'s');
    // 31 s on: had the worker's reply not counted as the turn's first reply, the turn would read slow
    ahead(31000);
    const m1 = measure();
    assert.equal(Number(/owner turns: (\d+)/.exec(m1.lines[0])[1]), Number(/owner turns: (\d+)/.exec(m0.lines[0])[1]) + 1, `the measure counts the turn: ${m1.lines.join(' / ')}`);
    assert.equal(m1.lines.at(-1), m0.lines.at(-1), `and the worker's reply as its first: ${m0.lines.join(' / ')} then ${m1.lines.join(' / ')}`);
    const w = await waiting();
    try {
      const s = F.say(n.T, 'Please merge it when it is green.');
      assert.ok(replyTo(n.T, s.U, 20000, TICKET), `the worker replied; worker log:\n${stubLog(TICKET)}`);
      const h = JSON.parse(F.sup(['messages', '--open', '--to', 'supervisor', '--json'])).find((m) => m.kind === 'handoff' && m.thread === n.T);
      assert.ok(h, `the worker's handoff is open; worker log:\n${stubLog(TICKET)}`);
      assert.ok(await w.woke(MIN + 5000), `wait woke on it: ${w.out}`);
      assert.match(w.out, new RegExp(`message ${h.id}`));
      assert.match(F.sup(['messages', '--open', '--to', 'supervisor']), new RegExp(h.id), 'still open');
      F.sup(['thread', 'reply', n.T, '--', 'I will merge it once CI is green.']);
      assert.doesNotMatch(F.sup(['messages', '--open', '--to', 'supervisor']), new RegExp(h.id), 'settled by the supervisor\'s turn');
    } finally { w.stop(); }
  });
});
