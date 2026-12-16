// kit-600: the failures a supervisor's wait now takes from its messages child, on the 20,000-line
// fixture of box-memory-wait.fold: a part of the child that fails takes nothing else with it (F5: a
// worker's message still ends the wait, each failure said), a messages child that fails is the one the
// report gives the reason of (F8), and a payload is printed for the 50 highest owed signals only (F9).
// A wait whose messages children all fail never ends as quiet (F10), and a wait ending on a sensor's alert
// lets the fold that labelled it go before its report (F11). A signal falling due: box-memory-wait.fold-overdue.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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

test('F8: a messages child that failed is said with its own reason, not the metrics child\'s that ran after it', async () => {
  const w = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_MESSAGES: '99', DEVTEAM_TEST_WAIT_FAIL_METRICS: '0' });
  try {
    const { out } = await w.done;
    assert.match(out, /^metrics failed \(exit 1: /, out);
    assert.match(out, /\nthe signals couldn't be read, or their wake marks kept \(.*the messages child failed \(failed on request \(test\)\).*\): signals --json\n/, out);
  } finally { w.kill(); }
});

test('F9: with more than 50 signals owed an answer, the child prints a payload for the 50 highest and only those', () => {
  for (let i = 0; i < 55; i++) X.F.hand('supervisor', { type: 'observation', source: 'web', subject: 'sensor:web', kind: 'exception', detector: 'sensor', detail: `Error ${i}`, severity: 4, stake: 3, urgency: 3, trust: 'production', source_key: `owed-${i}` }, 60000 + i * 1000);
  const keys = JSON.parse(X.kit(MESSAGES).out).signals.keys;
  const owed = keys.filter((k) => k.answer.owed && !k.thread);
  assert.ok(owed.length >= 55, `${owed.length} owed`);
  assert.ok(owed.every((k, i) => i === 0 || owed[i - 1].s >= k.s), 'highest first');
  assert.ok(owed.slice(0, 50).every((k) => Array.isArray(k.payload) && k.payload.length), 'the first 50 carry a payload');
  assert.ok(owed.slice(50).every((k) => !('payload' in k) && !('payload_error' in k)), 'the rest none');
});

test('F10: a wait whose messages children all fail says so in its headline at the tick, never "nothing new"', async () => {
  // a tick of 0.2 minutes (12 s): the wait waits it out, every messages child failing (final-1b F2)
  const w = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_MESSAGES: '99' }, 0.2);
  try {
    const { code, out } = await w.done;
    assert.equal(code, 0);
    assert.match(out, /^the messages child failed \(failed on request \(test\)\): nothing new could be read in 0\.2 min; the next wait names what came since: the tick is due/, out);
    assert.doesNotMatch(out, /^nothing new/m, out);
  } finally { w.kill(); }
});

test('F11: a wait ending on a sensor\'s alert folds only to label it, and holds no fold at its report', async () => {
  const ft = path.join(X.F.base, 'folds-f11.jsonl');
  const alerts = path.join(X.F.base, 'alerts-f11.json');
  fs.writeFileSync(alerts, JSON.stringify(['web is down: no answer (since a minute; o-20261216-000000000-sensor)']));
  const w = startWait(X, { DEVTEAM_TEST: '1', DEVTEAM_TEST_WAIT_ALERTS: alerts, DEVTEAM_TEST_FOLD_TRACE: ft });
  try {
    const { code, out } = await w.done;
    assert.equal(code, 0);
    assert.ok(out.startsWith('production needs you (sensor status; supervisor.md, Monitoring):\n  web is down: no answer (since a minute; o-20261216-000000000-sensor) [unmarked, uncorroborated]\n'), out);
    const mine = folds(ft).filter((f) => f.pid === w.child.pid);
    assert.ok(mine.some((f) => f.fold === 'read'), `labelled folded to read the alert's line: ${JSON.stringify(mine)}`);
    assert.deepEqual(mine.filter((f) => f.fold === 'held'), [], 'no fold held at the report (labelled let it go: final-1 F1)');
  } finally { w.kill(); }
});
