// Fast threads end to end (kit-107), one part of the test kit-1208 split, with a fixture of its own: a silent
// stub: responder-overdue (E11). test/lib/kit-1208-fast-threads.mjs says what the test does and holds what
// the parts share. Run: node --test test/fast-threads-e2e.overdue.test.mjs (tmux, on a private TMUX_TMPDIR
// and a server of its own)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_TMUX, MIN, ahead, start, E0 } from './lib/kit-1208-fast-threads.mjs';

test('fast threads end to end (kit-107): E11', { skip: NO_TMUX, timeout: 290000 }, async (t) => {
  const c = start(t, 'fast-threads-e2e-overdue');
  const { F, it, steer, routed, settle, waiting } = c;
  await E0(c);

  await it('E11 a silent stub: responder-overdue within 3 minutes, wait wakes on it, and the next owner turn is routed_to supervisor', async () => {
    steer('mode silent');
    const w = await waiting();
    try {
      const S = F.thread('Silence');
      assert.equal(F.turn(S.U).delivered, 'typed');
      ahead(3 * MIN + 2000);
      assert.equal(F.finding('responder-overdue', S.T)?.severity, 'high', 'metrics shows responder-overdue past 3 minutes');
      const done = await w.woke(20000);
      assert.ok(done, `wait woke: ${w.out}`);
      assert.match(w.out, new RegExp(`finding responder-overdue ${S.T}: the owner's turn ${S.U} went to the responder 3 min ago`), 'on responder-overdue');
      const next = F.thread('After the silence');
      assert.deepEqual([routed(next.U), next.said], ['supervisor', 'sent to the supervisor\'s pane'], 'the next owner turn is the supervisor\'s');
      settle(S.T);
      settle(next.T);
    } finally { w.stop(); }
    steer('mode answer');
  });
});
