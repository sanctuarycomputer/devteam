// kit-600: a supervisor's wait folds no log in its own process. Its messages child (messages --open
// --to supervisor --json --with-wait-state) folds and prints what the wait needs. Three waits in a row,
// as the supervisor's loop runs them, over a log of 20,000 lines and more with a retro due: each ends on
// its event with the line it printed before kit-600, and the fold trace (DEVTEAM_TEST_FOLD_TRACE: one
// JSON line per readLog or threadLog fold, with its command and pid) holds none of a wait's own. What
// the child prints and the heartbeat: box-memory-wait.fold-state; a part of the child that fails:
// box-memory-wait.fold-signals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { until } from './lib/kit.mjs';
import { MESSAGES, QUIET, TICKET, startWait, untilLine } from './lib/wait-trace.mjs';
import { FILLER, YN, folds, foldFixture, same } from './fixtures/box-memory-wait-fold/build.mjs';

test('F1: three waits over a 20,000-line log with a retro due: each event ends its wait with the line main prints, and no wait folds', async (t) => {
  const X = foldFixture('mw-fold');
  t.after(() => X.F.done());
  assert.ok(X.lines >= FILLER, `the log holds ${X.lines} lines`);
  assert.equal(X.kit(['retro', '--due']).status, 0, 'a retro is due');
  const T = X.F.owner(['thread', 'new', 'About the fold fixture', '--title', 'fold']).split('\n')[0];
  const Q = X.F.sup(['ask', '--question', 'Ship the fold fixture?', '--choices', YN, '--recommendation', 'Yes', '--stake', '1', '--urgency', '1']).split('\n')[0].trim();
  const ft = path.join(X.F.base, 'folds.jsonl');
  const events = [
    ['a worker\'s message', () => X.F.run(X.F.old, ['send', 'supervisor', 'a worker message mid-wait', '--kind', 'blocked'], { DEVTEAM_TICKET: TICKET, DEVTEAM_ROLE: 'worker' }).out,
      (id) => `something needs you:\n  message ${id} [blocked] from ${TICKET}: a worker message mid-wait\n`],
    ['an owner\'s thread turn', () => X.F.owner(['thread', 'say', T, 'one more thing about the fold']).split('\n')[0],
      (id) => `something needs you:\n  1 new line(s) from the owner: ${id} (questions --all, history --tail 20; a thread: thread list --waiting)\n`],
    ['an owner\'s answer', () => { X.F.owner(['answer', Q, 'Yes']); return Q; },
      (id) => `something needs you:\n  1 new line(s) from the owner: ${id} (questions --all, history --tail 20)\n`],
  ];
  let cycles = 0;
  const pids = [];
  for (const [n, [what, act, said]] of events.entries()) {
    const w = startWait(X, { DEVTEAM_TEST_FOLD_TRACE: ft });
    pids.push(w.child.pid);
    try {
      await untilLine(w, (l) => l.cycle >= 2, `${what}: three snapshots before it`);
      const id = act();
      await until(() => w.child.exitCode !== null, `${what}: the wait ends`);
      const { code, out } = await w.done;
      // first, so it is this check that fails while a wait folds
      assert.deepEqual(folds(ft).filter((f) => f.pid === w.child.pid), [], `${what}: no fold in the wait's own process`);
      assert.equal(code, 0);
      assert.ok(out.startsWith(said(id)), `${what} ends the wait with main's line:\n${out}`);
      assert.match(out, /\nsignals since the last tick: 1 owed .*\n {4}\d\.\d\d {2}"thread:t-[^"]+" {2}owed an answer by /, `the signals digest is said: ${out}`);
      assert.ok(out.endsWith('then: the tick (supervisor.md §3), and wait again\n'), out);
      const L = w.lines();
      cycles += L.length;
      assert.ok(L.some((l) => same(l.children, QUIET)), `${what}: a quiet cycle starts only metrics: ${JSON.stringify(L.map((l) => l.children))}`);
      assert.ok(L.every((l) => l.log_reads === 0), `${what}: wait's own trace counts no fold`);
      assert.ok(L[0].children.some((c) => same(c, MESSAGES)), `${what}: the first snapshot starts the state child: ${JSON.stringify(L[0].children)}`);
      // the retro is due by the child's word: the first wait starts its draft, once in the tick
      if (n === 0) assert.equal(L.flatMap((l) => l.children).filter((c) => same(c, ['retro', '--auto'])).length, 1, `the first wait starts retro --auto: ${JSON.stringify(L.map((l) => l.children))}`);
    } finally { w.kill(); }
  }
  assert.ok(cycles >= 4, `${cycles} snapshots in all`);
  const F = folds(ft);
  assert.ok(F.some((f) => f.cmd === 'messages' && !pids.includes(f.pid)), `the state child's folds are traced: ${JSON.stringify(F.slice(0, 5))}`);
});
