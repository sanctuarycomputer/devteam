// The ack budget: the owner's ack past it, a new run's fresh count, and the owner's Yes
// from the Inbox on a move.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveFixture } from './lib/kit-1202-ack-budget.mjs';
import { elapse } from './lib/kit-1202-shared.mjs';
import { json } from './lib/kit.mjs';

test('ack budget: the supervisor\'s fourth ack is refused, the owner\'s passes, a new run starts fresh (3 of 5: the owner\'s ack passes, and a new run counts afresh)', async (t) => {
  const { old, ok, sup, phase, one, open, back } = moveFixture('ack-budget-3');
  for (let i = 0; i < 3; i++) {
    sup(['ack', 'move-stalled', one, '--reason', `looked at, ${i + 1}`, '--next', 'see the build through', '--by', new Date(Date.now() + 864e5).toISOString()]);
    back(one);
  }
  await t.test('the owner\'s ack passes', () => {
    ok(old, ['ack', 'move-stalled', one, '--reason', 'the owner says it can wait', '--next', 'see the build through', '--by', new Date(Date.now() + 864e5).toISOString(), '--owner']);
    const m = json(ok(old, ['metrics', '--json']));
    const a = m.acknowledged.find((x) => x.kind === 'move-stalled' && x.subject === one);
    assert.ok(a, 'set aside');
    assert.equal(a.ack.by, 'owner');
  });
  await t.test('after the move goes away and comes back, the count starts fresh', () => {
    phase('ch-01-one', 'verify');
    phase('ch-01-one', 'build');
    elapse(old, 9500);
    // stalled again in a new build run, once the owner's ack has lapsed
    back(one);
    const f = open(one);
    assert.ok(!f.ack_spent, 'not spent');
    sup(['ack', 'move-stalled', one, '--reason', 'a new run', '--next', 'see the build through', '--by', new Date(Date.now() + 864e5).toISOString()]);
    assert.ok(!open(one), 'set aside');
  });
});

test('ack budget: the supervisor\'s fourth ack is refused, the owner\'s passes, a new run starts fresh (4 of 5: the owner\'s Yes from the Inbox holds as the clock ticks)', async (t) => {
  const { old, ok, sup, two, back } = moveFixture('ack-budget-4');
  sup(['ack', 'move-stalled', two, '--reason', 'its own', '--next', 'see the build through', '--by', new Date(Date.now() + 864e5).toISOString()]);
  await t.test('the owner\'s Yes from the Inbox to a move finding holds as its clock ticks', () => {
    back(two);
    const q = sup(['ask', '--acks', `move-stalled ${two}`, '--question', 'Leave the second build as it is for now?', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1']).split('\n').pop().trim();
    const asked = json(ok(old, ['questions', '--id', q, '--json']))[0].acks.detail;
    assert.match(ok(old, ['answer', q, '--choice', 'Yes']), /set aside for 30 day\(s\)/);
    elapse(old, 61000);
    const m = json(ok(old, ['metrics', '--json']));
    const a = m.acknowledged.find((x) => x.kind === 'move-stalled' && x.subject === two);
    assert.ok(a && !m.findings.some((x) => x.kind === 'move-stalled' && x.subject === two), 'still set aside a minute on');
    assert.notEqual(a.detail, asked, `its clock ticked: "${asked}" then "${a.detail}"`);
    assert.equal(a.ack.question, q);
  });
});
