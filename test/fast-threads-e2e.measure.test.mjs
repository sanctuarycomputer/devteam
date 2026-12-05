// Fast threads end to end (kit-107), one part of the test kit-1208 split, with a fixture of its own: the
// spine's measure check (E3). test/lib/kit-1208-fast-threads.mjs says what the test does and holds what the
// parts share. Run: node --test test/fast-threads-e2e.measure.test.mjs (tmux, on a private TMUX_TMPDIR and a
// server of its own)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_TMUX, history, start, E0 } from './lib/kit-1208-fast-threads.mjs';

test('fast threads end to end (kit-107): E3', { skip: NO_TMUX, timeout: 290000 }, async (t) => {
  const c = start(t, 'fast-threads-e2e-measure');
  const { F, it, answered, opened, measure } = c;
  await E0(c);

  // Setup for E3, no assertion: the two answered owner turns E1 and E2 gave E3 at the base. E3's own 18 live
  // turns make the rest of its twenty, exactly as at the base: a turn of E3's the stub didn't answer
  // first still fails it.
  history(F, 2);

  await it('E3 the spine\'s measure check, on this log with 20 owner turns the stub answered, prints 0', () => {
    for (let i = 0; i < 4; i++) {
      const n = opened(`Question ${i + 1}`);
      for (let j = 0; j < (i === 0 ? 5 : 3); j++) answered(n.T, `follow-up ${j + 1} on question ${i + 1}`);
    }
    const all = JSON.parse(F.owner(['thread', 'list', '--all', '--json'])).flatMap((x) => x.turns.map((u) => ({ ...u, thread: x })));
    const first = Math.min(...all.filter((u) => u.writer === 'responder').map((u) => Date.parse(u.at)));
    const counted = all.filter((u) => u.writer === 'owner' && Date.parse(u.at) >= first);
    assert.ok(counted.length >= 20, `at least twenty owner turns since the responder's first (${counted.length})`);
    for (const u of counted) assert.equal(u.thread.turns.find((x) => x.writer !== 'owner' && x.at > u.at)?.writer, 'responder', `the stub answered ${u.id} first`);
    const m = measure();
    assert.equal(m.status, 0, m.err);
    assert.equal(m.lines.at(-1), '0', `the measure prints 0: ${m.lines.join(' / ')}`);
    assert.equal(m.lines[0], `owner turns: ${counted.length} since the responder started, over 30 s: `);
  });
});
