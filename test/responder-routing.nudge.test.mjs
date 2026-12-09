// Responder routing (kit-104; fast-threads.md §Routing, the spine's Routing): an owner's turn is
// routed once, when it is written, and routed_to is stored on the turn. The supervisor takes its own
// questions' threads and threads on an open question or an uncorrected decision or act; it takes
// every turn while the responder is off, gone, at a shell, stuck or overdue; the responder takes
// the rest. A turn routed to the responder is typed into its pane only when it is idle, else queued.
// wait, thread list --waiting, threadView.waiting, the findings and the accounts tick's nudge all
// read routed_to; nothing recomputes it.
// Run: node --test test/responder-routing.test.mjs (tmux, on a private TMUX_TMPDIR). wait's cases are
// test/responder-routing.wait.test.mjs; the fixture both use is test/lib/responder-routing.mjs.
// kit-1208: the queue after an overdue answer and the idle nudge (N), and kit-314's handoff case (H1); the parts' start is test/lib/kit-1208-responder-routing.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MIN, SUP, RESPONDER, NO_TMUX, NUDGE } from './lib/responder-routing.mjs';
import { start } from './lib/kit-1208-responder-routing.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('responder routing (kit-104): N, H1', { skip: NO_TMUX, timeout: 280000 }, async (t) => {
  const { F, only, it, setResponder, call, ask, inboxAsk, routed, queue, oldThread, after } = start(t);
  // ---- done-when 6, 7: the queue after an overdue answer, and the idle nudge ----
  const nudgeFile = path.join(F.old, 'docs/devteam/run/responder-nudge.json');
  const tick = () => F.run(['accounts-tick'], { ...SUP, DEVTEAM_CSWAP: 'off' });
  const nudges = () => (F.typed().match(new RegExp(NUDGE.source, 'g')) ?? []).length;
  const idleWithQueue = () => { const T = oldThread(30 * MIN); F.writerTurn('responder', T, 10 * MIN); F.ownerTurn(T, MIN, 'responder', 'queued'); return T; };
  await it('N1a the supervisor answers an overdue turn: the responder\'s queue leaves it out', () => {
    const T = oldThread(30 * MIN);
    const U = F.ownerTurn(T, 4 * MIN, 'responder', 'queued');
    assert.match(queue(), new RegExp(U));
    F.sup(['thread', 'reply', T, '--', 'Answered by the supervisor']);
    assert.equal(queue(), 'no turn is waiting on the responder');
  });
  await it('N1b after that, the stub made idle and nudged writes no second reply', () => {
    const T = oldThread(30 * MIN);
    F.ownerTurn(T, 4 * MIN, 'responder', 'queued');
    F.sup(['thread', 'reply', T, '--', 'Answered by the supervisor']);
    try {
      F.up({ mode: 'reply' });
      F.tmux(['send-keys', '-t', F.target, '-l', '[devteam responder] a turn is waiting — devteam.mjs thread list --waiting --responder']);
      F.tmux(['send-keys', '-t', F.target, 'Enter']);
      assert.ok(F.reaches(F.typed, /\[stub took \d+\]/), 'the stub took its queue');
      assert.ok(!F.show(T).turns.some((u) => u.writer === 'responder' && u.text.startsWith('stub reply')), 'no second reply');
    } finally { F.up(); }
  });
  await it('N2a the accounts tick types the nudge into an idle responder whose queue is not empty', () => {
    fs.rmSync(nudgeFile, { force: true });
    idleWithQueue();
    F.up();
    tick();
    assert.ok(F.reaches(F.typed, NUDGE));
  });
  await it('N2b at most once a minute', () => {
    idleWithQueue();
    F.up();
    fs.writeFileSync(nudgeFile, JSON.stringify({ at: new Date(Date.now() - 30000).toISOString() }));
    tick();
    assert.ok(F.stays(F.typed, NUDGE), 'nudged 30 s ago: not again');
    fs.writeFileSync(nudgeFile, JSON.stringify({ at: new Date(Date.now() - 61000).toISOString() }));
    tick();
    assert.ok(F.reaches(F.typed, NUDGE), 'a minute on: again');
  });
  await it('N2c never into a busy responder', () => {
    idleWithQueue();
    // busy: its own newest turn is a pending one, in another thread
    const T2 = oldThread(30 * MIN);
    F.ownerTurn(T2, 20 * MIN);
    F.writerTurn('responder', T2, 0, { pending: true });
    F.up();
    fs.rmSync(nudgeFile, { force: true });
    tick();
    assert.ok(F.stays(F.typed, NUDGE));
  });
  await it('N2d no nudge with an empty queue', () => {
    F.up();
    fs.rmSync(nudgeFile, { force: true });
    tick();
    assert.ok(F.stays(F.typed, NUDGE));
    assert.equal(nudges(), 0);
  });

  // ---- done-when 14: kit-314's handoff case ----
  await it('H1 the supervisor runs thread working on a turn the responder holds: the supervisor responding, the responder\'s stage gone', () => {
    const { T } = F.thread('Held by the responder');
    const rec = () => JSON.parse(cliRead(fs.readFileSync, fs, path.join(F.old, 'docs/devteam/run/thread-working.json'), 'utf8'))[T];
    F.run(['thread', 'working', T], RESPONDER);
    assert.equal(rec()?.by, 'responder');
    F.sup(['thread', 'working', T]);
    assert.equal(rec()?.by, 'supervisor');
  });
});
