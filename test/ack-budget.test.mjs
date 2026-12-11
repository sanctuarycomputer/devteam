// The ack budget: a finding set aside ack_budget times (default 3) in its current run is spent. The
// supervisor's next ack is refused, only the owner's passes, and metrics raises it high with
// ack_spent. A move finding's run starts at its move's since; any other's at the first sign of it
// after a gap (ackCount, run on its own under node:vm, as test/next-moves-findings.test.mjs runs
// moveFindings). Fixture projects drive the real CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { at, constText, DAY, fnText, H, moveFixture, now, SUP } from './lib/kit-1202-ack-budget.mjs';
import { json } from './lib/kit.mjs';

// ackCount, ackSpent and moveAcked (with moveKeyOf), alone, over the observations given, with ack_budget at budget
function load(observations, budget = 3) {
  const ctx = vm.createContext({ DAY: 864e5, memo: (k, fn) => fn(), logObjects: (type) => (type === 'observation' ? observations : []), moveSetting: (k) => (k === 'ack_budget' ? budget : assert.fail(k)) });
  return vm.runInContext(`${constText('ackIndex', '\n});\n')}${constText('ackSpent', ';\n')}${fnText('ackCount')}${constText('moveKeyOf', ';\n')}${fnText('moveAcked')}\n;({ ackCount, ackSpent, moveAcked })`, ctx);
}

const loadAckCount = (observations) => load(observations).ackCount;

const ack = (subject, ago) => ({ kind: 'finding-ack', subject, source_ref: `metrics:${subject.replace(' ', ':')}`, created_at: at(ago), created_by: 'supervisor' });

const seen = (kind, subject, ago) => ({ kind, subject, detector: 'metrics', source_key: `metrics:${kind}:${subject}`, created_at: at(ago), created_by: 'supervisor' });
test('ack budget: ackCount counts a finding\'s acks in its current run only', async (t) => {
  const x = { kind: 'stale-worker', subject: 'ch-1' };
  await t.test('three daily acks in a row count three', () => {
    const count = loadAckCount([ack('stale-worker ch-1', 50 * H), ack('stale-worker ch-1', 25 * H), ack('stale-worker ch-1', 1 * H)]);
    assert.equal(count(x, [], DAY, now), 3);
  });
  await t.test('a different subject has its own budget', () => {
    const count = loadAckCount([ack('stale-worker ch-1', 50 * H), ack('stale-worker ch-1', 25 * H), ack('stale-worker ch-1', 1 * H), ack('stale-worker ch-2', 2 * H)]);
    assert.equal(count({ kind: 'stale-worker', subject: 'ch-2' }, [], DAY, now), 1);
    assert.equal(count({ kind: 'stale-worker', subject: 'ch-1' }, [], DAY, now), 3);
  });
  await t.test('after the finding went away and came back, the count starts fresh', () => {
    // three acks a week ago, then nothing for days: it came back now
    const old = [ack('stale-worker ch-1', 8 * DAY), ack('stale-worker ch-1', 7 * DAY), ack('stale-worker ch-1', 6 * DAY)];
    assert.equal(loadAckCount(old)(x, [], DAY, now), 0);
    assert.equal(loadAckCount([...old, ack('stale-worker ch-1', 1 * H)])(x, [], DAY, now), 1);
  });
  await t.test('its metrics observations bridge a late re-ack: it never went away', () => {
    // acked, lapsed, seen every day for three days, then acked again: one run
    const obs = [ack('stale-worker ch-1', 6 * DAY), ack('stale-worker ch-1', 5 * DAY), ...[4, 3, 2, 1].map((d) => seen('stale-worker', 'ch-1', d * DAY)), ack('stale-worker ch-1', 1 * H)];
    assert.equal(loadAckCount(obs)(x, [], DAY, now), 3);
  });
  await t.test('a move finding counts from its move\'s since', () => {
    const s = 'ticket:ch-1 build:';
    const moves = [{ subject: 'ticket:ch-1', move: 'build', ref: null, since: at(2 * H) }];
    const count = loadAckCount([ack(`move-stalled ${s}`, 3 * H), ack(`move-stalled ${s}`, 1 * H)]);
    assert.equal(count({ kind: 'move-stalled', subject: s }, moves, DAY, now), 1);
  });
});

test('ack budget: a finding never set aside is never spent, whatever the budget', () => {
  const { ackSpent } = load([]);
  assert.equal(ackSpent(0, 3), false);
  assert.equal(ackSpent(2, 3), false);
  assert.equal(ackSpent(3, 3), true);
  assert.equal(ackSpent(0, 0), false, 'a budget of 0 spends no finding nobody acked');
  assert.equal(ackSpent(1, 0), true, 'a budget of 0 spends one acked once');
});

test('ack budget: an owed move acked through the budget is at rung 2 (moveAcked)', () => {
  const own = 'ticket:ch-1 answer-message:m-1';
  const m = { subject: 'ticket:ch-1', move: 'answer-message', ref: { kind: 'm', id: 'm-1' }, since: at(30 * H), covered_by: [{ kind: 'unanswered-message', subject: 'm-1' }, { kind: 'idle-capacity', subject: '*' }] };
  assert.equal(load([ack(`move-owed ${own}`, 3 * H), ack(`move-owed ${own}`, 2 * H)]).moveAcked(m), false, 'twice is under the budget');
  assert.equal(load([1, 2, 3].map((h) => ack(`move-owed ${own}`, h * H))).moveAcked(m), true, 'its own finding, three times');
  assert.equal(load([1, 2, 3].map((h) => ack('unanswered-message m-1', h * H))).moveAcked(m), true, 'a covering finding on its own subject, three times');
  assert.equal(load([1, 2, 3].map((h) => ack('idle-capacity x', h * H))).moveAcked(m), false, 'a wildcard cover is not the move\'s');
  assert.equal(load([31, 32, 33].map((h) => ack(`move-owed ${own}`, h * H))).moveAcked(m), false, 'acks before the move began');
  assert.equal(load([ack(`move-owed ${own}`, H)], 0).moveAcked(m), true, 'a budget of 0: once');
});

test('ack budget: the supervisor\'s fourth ack is refused, the owner\'s passes, a new run starts fresh (1 of 5: three acks pass, the fourth is refused; another subject has its own budget)', async (t) => {
  const { fails, sup, one, two, open, back } = moveFixture('ack-budget-1');
  await t.test('three supervisor acks pass; the fourth is refused, and metrics marks it spent', () => {
    for (let i = 0; i < 3; i++) {
      assert.ok(open(one), `ack ${i + 1}: the finding is open`);
      assert.ok(!open(one).ack_spent, `ack ${i + 1}: not spent yet`);
      sup(['ack', 'move-stalled', one, '--reason', `looked at, ${i + 1}`, '--next', 'see the build through', '--by', new Date(Date.now() + DAY).toISOString()]);
      assert.ok(!open(one), `ack ${i + 1} sets it aside`);
      back(one);
    }
    const f = open(one);
    assert.ok(f, 'back once the third ack lapsed');
    assert.equal(f.ack_spent, true);
    assert.equal(f.severity, 'high');
    const err = fails(['ack', 'move-stalled', one, '--reason', 'still looking'], SUP);
    assert.match(err, /set aside 3 time\(s\) already \(ack_budget\)/);
    assert.match(err, /ack --owner/);
    assert.match(err, /ask the owner in the Inbox \(ask --acks 'move-stalled ticket:ch-01-one build:'/, 'the Inbox path, the finding named');
    assert.match(err, /ticket hold ch-01-one /, 'a ticket\'s finding: its hold');
    assert.ok(open(one), 'still open');
  });
  await t.test('a different subject has its own budget', () => {
    assert.ok(open(two) && !open(two).ack_spent, 'the other ticket\'s finding is not spent');
    sup(['ack', 'move-stalled', two, '--reason', 'its own', '--next', 'see the build through', '--by', new Date(Date.now() + DAY).toISOString()]);
    assert.ok(!open(two), 'set aside');
  });
});

test('ack budget: the supervisor\'s fourth ack is refused, the owner\'s passes, a new run starts fresh (2 of 5: wait wakes on a past-budget finding once)', async (t) => {
  const { old, ok, sup, one, two, back } = moveFixture('ack-budget-2');
  for (let i = 0; i < 3; i++) {
    sup(['ack', 'move-stalled', one, '--reason', `looked at, ${i + 1}`, '--next', 'see the build through', '--by', new Date(Date.now() + DAY).toISOString()]);
    back(one);
  }
  sup(['ack', 'move-stalled', two, '--reason', 'its own', '--next', 'see the build through', '--by', new Date(Date.now() + DAY).toISOString()]);
  await t.test('wait wakes on a past-budget finding once, not on every call', () => {
    const env = { ...SUP, DEVTEAM_TEST_WAIT_CYCLE_MS: '300' };
    // the fixture's own standing high finding, set aside so only the spent one is open
    for (const x of json(ok(old, ['metrics', '--json'])).findings.filter((f) => f.severity === 'high' && f.subject !== one)) sup(['ack', x.kind, String(x.subject), '--reason', 'the fixture\'s']);
    const w1 = ok(old, ['wait', '--minutes', '1'], env);
    assert.match(w1, /^high findings are open/m);
    assert.ok(w1.includes(`move-stalled ${one}:`), w1);
    // the second call waits: it wakes when the other ticket's ack lapses, or at the end of the minute
    const t0 = Date.now();
    const w2 = ok(old, ['wait', '--minutes', '1'], env);
    assert.ok(!w2.includes(`move-stalled ${one}:`), `not again: ${w2}`);
    assert.doesNotMatch(w2, /^high findings are open/m, w2);
    assert.ok(Date.now() - t0 > 2000, `it waited: ${w2}`);
  });
});
