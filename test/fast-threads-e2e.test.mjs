// Fast threads end to end (kit-107), one part of the test kit-1208 split, with a fixture of its own: an
// owner's turn answered by the responder (E1), a handoff waking wait (E2), the responder's window gone (E16).
// test/lib/kit-1208-fast-threads.mjs says what the test does and holds what the parts share. Run: node --test
// test/fast-threads-e2e.test.mjs (tmux, on a private TMUX_TMPDIR and a server of its own)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NO_TMUX, sleep, MIN, kitNow, start, E0 } from './lib/kit-1208-fast-threads.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('fast threads end to end (kit-107): E1, E2 and E16', { skip: NO_TMUX, timeout: 290000 }, async (t) => {
  const c = start(t, 'fast-threads-e2e');
  const { F, it, run, supPane, stubLog, replyTo, answered, opened, waiting } = c;
  await E0(c);

  let T;
  await it('E1 an owner\'s thread say gets the responder\'s turn within 10 s; the supervisor\'s pane is unchanged', () => {
    const n = F.thread('Release notes');
    replyTo(n.T, n.U, 20000);
    T = n.T;
    const pane = supPane();
    const keys = F.P.typed();
    const s = F.say(T, 'Can you add the changelog link?');
    const r = replyTo(T, s.U, 10000);
    assert.ok(r && r.ms <= 10000, `a responder turn within 10 s of ${s.U} (${r ? `${r.ms} ms` : 'none'}); stub log:\n${stubLog()}`);
    assert.match(r.text, /^stub reply: Can you add the changelog link\?/, 'the stub\'s reply, to these words');
    sleep(1500);
    assert.equal(supPane(), pane, 'the supervisor\'s pane capture is unchanged');
    assert.equal(F.P.typed(), keys, 'nothing typed into the supervisor\'s pane');
    assert.deepEqual([s.line.routed_to, s.line.delivered, s.said], ['responder', 'typed', 'sent to the responder'], 'routed to the responder and typed into its pane');
  });

  await it('E2 a turn the stub hands over wakes a running wait within 60 s; messages --open lists the handoff until a supervisor turn', async () => {
    const w = await waiting();
    try {
      const s = answered(T, 'Please merge the release PR');
      assert.equal(s.line.routed_to, 'responder', 'the merge turn went to the responder first');
      const h = JSON.parse(F.sup(['messages', '--open', '--to', 'supervisor', '--json'])).find((m) => m.kind === 'handoff' && m.thread === T);
      assert.ok(h, `the stub's handoff is open after the responder's turn; stub log:\n${stubLog()}`);
      const left = Date.parse(h.created_at) + MIN - kitNow();
      const done = await w.woke(Math.max(left, 0) + 5000);
      const at = done ? Number(cliRead(fs.readFileSync, fs, path.join(run, 'wait-since'), 'utf8')) : null;
      assert.ok(at && at - Date.parse(h.created_at) <= MIN, `wait returned within 60 s of the handoff (${at ? at - Date.parse(h.created_at) : 'no'} ms): ${w.out}`);
      assert.match(w.out, new RegExp(`something needs you:\\n\\s+message ${h.id}`), 'it woke on the handoff');
      assert.match(F.sup(['messages', '--open', '--to', 'supervisor']), new RegExp(`${h.id} \\[handoff\\] from responder`), 'still open after the wait woke');
      F.sup(['thread', 'reply', T, '--', 'Merging it now.']);
      assert.doesNotMatch(F.sup(['messages', '--open', '--to', 'supervisor']), new RegExp(h.id), 'settled by the supervisor\'s turn in that thread');
    } finally { w.stop(); }
  });

  await it('E16 with the responder\'s window killed, the next owner turn is the supervisor\'s, typed into its pane, and metrics shows responder-down', () => {
    T ??= opened('Release notes').T;
    F.down();
    assert.doesNotMatch(F.tmux(['list-windows', '-t', `=${F.session}`, '-F', '#W']).stdout, /^responder$/m, 'the window is gone, the fleet\'s session up');
    const s = F.say(T, 'Is anyone there?');
    assert.equal(s.line.routed_to, 'supervisor', 'routed_to supervisor');
    assert.equal(s.said, "sent to the supervisor's pane");
    assert.ok(F.reaches(F.P.typed, new RegExp(`\\[devteam thread ${T} from owner\\] Is anyone there\\?`)), 'typed into the supervisor\'s pane');
    assert.equal(F.finding('responder-down', 'responder')?.severity, 'medium', 'metrics shows responder-down');
  });
});
