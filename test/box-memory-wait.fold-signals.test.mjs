// kit-600: the failures a supervisor's wait now takes from its messages child, on the 20,000-line
// fixture of box-memory-wait.fold: a part of the child that fails takes nothing else with it (F5: a
// worker's message still ends the wait, each failure said). A signal falling due: box-memory-wait.fold-overdue.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { until } from './lib/kit.mjs';
import { MESSAGES, TICKET, startWait, untilLine } from './lib/wait-trace.mjs';
import { folds, foldFixture } from './fixtures/box-memory-wait-fold/build.mjs';

let X;
before(() => { X = foldFixture('mw-fold-signals'); });
after(() => X?.F.done());

test('F5: with the recurring, retro and signals parts of the child failing, a worker\'s message (which only the child reads) still ends the wait with its line; each failure is said', async () => {
  const ft = path.join(X.F.base, 'folds-f5.jsonl');
  const s = JSON.parse(X.kit(MESSAGES, { DEVTEAM_TEST: '1', DEVTEAM_TEST_WAIT_STATE_FAIL: 'recurring,retro,signals' }).out);
  assert.deepEqual([s.recurring_due.error, s.retro_due.error, s.signals.error], ['recurring failed (test)', 'retro failed (test)', 'signals failed (test)']);
  assert.equal(s.messages.length, 3, 'the open messages are there');
  assert.ok(Array.isArray(s.owner) && s.threads && typeof s.threads === 'object', 'and the owner\'s lines and the threads');
  const w = startWait(X, { DEVTEAM_TEST_FOLD_TRACE: ft, DEVTEAM_TEST: '1', DEVTEAM_TEST_WAIT_STATE_FAIL: 'recurring,retro,signals' });
  try {
    await untilLine(w, (l) => l.cycle >= 1, 'two snapshots');
    const id = X.F.run(X.F.old, ['send', 'supervisor', 'a message while parts fail', '--kind', 'blocked'], { DEVTEAM_TICKET: TICKET, DEVTEAM_ROLE: 'worker' }).out;
    await until(() => w.child.exitCode !== null, 'the wait ends');
    const { code, out, err } = await w.done;
    assert.deepEqual(folds(ft).filter((f) => f.pid === w.child.pid), [], 'no fold in the wait');
    assert.equal(code, 0);
    assert.ok(out.startsWith(`something needs you:\n  message ${id} [blocked] from ${TICKET}: a message while parts fail\n`), out);
    assert.match(out, /\nthe signals couldn't be read, or their wake marks kept \(.*signals failed \(test\).*\): signals --json\n/, out);
    assert.match(err, /devteam: recurring checks: the runner did not start: recurring failed \(test\)/, err);
    assert.ok(!w.lines().flatMap((l) => l.children).some((c) => c[0] === 'retro'), 'no retro draft with its part failing');
  } finally { w.kill(); }
});
