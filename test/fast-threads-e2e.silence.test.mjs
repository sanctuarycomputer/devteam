// Fast threads end to end (kit-107), one part of the test kit-1208 split, with a fixture of its own: a
// resolved thread left out of the measure (E10), a stub on a blocked prompt (E13).
// test/lib/kit-1208-fast-threads.mjs says what the test does and holds what the parts share. Run: node --test
// test/fast-threads-e2e.silence.test.mjs (tmux, on a private TMUX_TMPDIR and a server of its own)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_TMUX, sleep, MIN, ahead, history, start, E0 } from './lib/kit-1208-fast-threads.mjs';

test('fast threads end to end (kit-107): E10 and E13', { skip: NO_TMUX, timeout: 290000 }, async (t) => {
  const c = start(t, 'fast-threads-e2e-silence');
  const { F, it, stubLog, steer, routed, owedToSup, measure, settle } = c;
  await E0(c);

  // Setup for E10, no assertion: measure.sh prints nothing with fewer than twenty owner turns since
  // the responder's first; at the base E1 to E9 gave E10 those. All answered within a second, so the
  // measure's count before E10's turn is 0 slow, and its +1 and -1 are E10's.
  history(F, 20);

  await it('E10 an owner turn, then the thread resolved: no responder-overdue, nothing routed to the supervisor, left out of the measure', () => {
    steer('mode silent');
    const keys = F.P.typed();
    const m0 = measure();
    const K = F.thread('Never mind');
    ahead(40000);
    const m1 = measure();
    assert.equal(Number(m1.lines.at(-1)), Number(m0.lines.at(-1)) + 1, `unanswered, it counts as slow before the resolve: ${m1.lines.join(' / ')}`);
    F.owner(['thread', 'resolve', K.T]);
    const m2 = measure();
    assert.equal(m2.lines.at(-1), m0.lines.at(-1), `left out of the measure once resolved: ${m2.lines.join(' / ')}`);
    assert.equal(Number(/owner turns: (\d+)/.exec(m2.lines[0])[1]), Number(/owner turns: (\d+)/.exec(m1.lines[0])[1]) - 1, 'one turn fewer counted');
    ahead(3 * MIN + 5000);
    assert.equal(F.finding('responder-overdue', K.T), undefined, 'no responder-overdue past 3 minutes');
    assert.equal(routed(K.U), 'responder', 'the turn stayed the responder\'s');
    assert.deepEqual(owedToSup(K.T), [], 'nothing waits on the supervisor there');
    assert.doesNotMatch(F.P.typed().slice(keys.length), new RegExp(`\\[devteam thread ${K.T} from owner`), 'the turn was never typed into the supervisor\'s pane');
    steer('mode answer');
  });

  await it('E13 a stub held on a blocked prompt: responder-stuck, and the next owner turn is routed_to supervisor', () => {
    steer('prompt');
    for (let i = 0; i < 50 && !/Do you want to proceed\?/.test(F.capture()); i++) sleep(100);
    const f = F.finding('responder-stuck', 'responder');
    assert.equal(f?.severity, 'medium', `responder-stuck: ${F.capture()}`);
    const before = stubLog().length;
    const s = F.thread('While it asks');
    assert.equal(routed(s.U), 'supervisor', 'routed_to supervisor');
    assert.ok(F.stays(() => stubLog().slice(before), new RegExp(s.T)), 'not typed into the stuck stub');
    settle(s.T);
    steer('unprompt');
    for (let i = 0; i < 50 && F.finding('responder-stuck', 'responder'); i++) sleep(100);
    assert.equal(F.finding('responder-stuck', 'responder'), undefined, 'cleared once the prompt is gone');
  });
});
