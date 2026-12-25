// Fast threads end to end (kit-107), one part of the test kit-1208 split, with a fixture of its own: the idle
// nudge and a queued turn overdue (E12). test/lib/kit-1208-fast-threads.mjs says what the test does and holds
// what the parts share. Run: node --test test/fast-threads-e2e.queue.test.mjs (tmux, on a private TMUX_TMPDIR
// and a server of its own)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_TMUX, MIN, ahead, cleanup, start, E0 } from './lib/kit-1208-fast-threads.mjs';
import { dashboardOnFreePort } from './lib/kit.mjs';

test('fast threads end to end (kit-107): E12', { skip: NO_TMUX, timeout: 290000 }, async (t) => {
  const c = start(t, 'fast-threads-e2e-queue');
  const { F, it, stubLog, steer, routed, queue, settle } = c;
  await E0(c);

  await it('E12 a stub that never drains its queue: the idle nudge is typed within a minute, then the queued turn is responder-overdue and the next turn the supervisor\'s', async (tt) => {
    // the dashboard, as a fleet runs it, but its accounts tick every 5 s in place of the default 60 s
    // (kit-1208): the nudge is still typed by a tick, within the same 65 s bound. That it is typed at
    // most once a minute is N2b's (test/responder-routing.test.mjs); no test runs the default tick here
    const later = cleanup(tt);
    const e = F.env({ DEVTEAM_ACCOUNTS_MS: '5000' });
    const { dash } = await dashboardOnFreePort(F.old, e);
    later(() => dash.stop());
    steer('mode silent');
    const X = F.thread('Busy first');
    const Y = F.thread('Waiting in line');
    assert.equal(F.turn(Y.U).delivered, 'queued');
    const before = stubLog().length;
    // the stub idle with a turn in its queue, from now
    settle(X.T);
    const idle = Date.now();
    const nudged = () => /read \[devteam responder\] a turn is waiting/.test(stubLog().slice(before));
    while (!nudged() && Date.now() - idle < 65000) await new Promise((r) => setTimeout(r, 250));
    assert.ok(nudged(), `the nudge typed into the stub within a minute (${Date.now() - idle} ms): ${stubLog().slice(before)}`);
    await dash.stop();
    assert.ok(queue().some((x) => x.turn === Y.U), 'not taken: still queued');
    ahead(3 * MIN + 2000);
    assert.equal(F.finding('responder-overdue', Y.T)?.severity, 'high', 'the queued turn is responder-overdue');
    const next = F.thread('After the queue');
    assert.equal(routed(next.U), 'supervisor', 'the next owner turn is the supervisor\'s');
    settle(Y.T);
    settle(next.T);
    steer('mode answer');
  });
});
