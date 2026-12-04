// The ack budget: a held move is waiting, with no move finding however long it sits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY, moveFixture, sleep } from './lib/kit-1202-ack-budget.mjs';
import { json } from './lib/kit.mjs';

test('ack budget: the supervisor\'s fourth ack is refused, the owner\'s passes, a new run starts fresh (5 of 5: a held move is waiting)', async (t) => {
  const { old, ok, sup } = moveFixture('ack-budget-5');
  await t.test('a held move is waiting, a valid wait: no move finding to ack, however long it sits', () => {
    sup(['ticket', 'hold', 'ch-02-two', '--reason', 'waits on the vendor', '--for', 'external:the-vendor', '--until', new Date(Date.now() + 7 * DAY).toISOString().slice(0, 10)]);
    const m = json(ok(old, ['moves', '--json'])).moves.find((x) => x.subject === 'ticket:ch-02-two');
    assert.deepEqual([m.move, m.flag, m.rung], ['held', 'waiting', 0]);
    sleep(12000); // past next_move_stall_hours (9 s here)
    assert.ok(!json(ok(old, ['metrics', '--json'])).findings.some((x) => /^move-/.test(x.kind) && x.subject.startsWith('ticket:ch-02-two held')), 'no move-stalled on a hold in its window');
  });
});
