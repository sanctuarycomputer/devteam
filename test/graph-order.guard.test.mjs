// The 24 h guard (graph-order): a ticket's turn wait counts from when work sharing its parts first stood
// ahead of it, never from before; once 24 hours long it takes the place of the ticket it waits behind and
// no other; and it never passes a ticket that has itself waited, so that one goes next and no wait is
// unbounded. Through the real CLI, the clock moved forward (never slept).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderProject } from './lib/graph-order.mjs';

const ids = (r) => r.ready.map((x) => x.id);

test('probe B: a ticket free for 30 hours before a p1 arrives waits behind it, with no false 24 h', () => {
  const P = orderProject('guard-b');
  P.ticket('b-01-lo', 'lo', ['src/one.js']);
  P.ticketAt(30, 'b-02-hi', 'hi', ['src/one.js']);
  const r = P.ready(30.1);
  assert.deepEqual(ids(r).slice(0, 2), ['b-02-hi', 'b-01-lo'], 'six minutes after it arrived, the p1 goes first');
  const lo = r.ready.find((x) => x.id === 'b-01-lo');
  assert.deepEqual(lo.waits_turn, { behind: 'b-02-hi', parts: ['src/one.js'] });
  assert.equal(lo.turn_aged, undefined, 'its wait began when the p1 arrived, not when it was free');
  assert.doesNotMatch(P.raw(['ready'], { hours: 30.1 }).out, /waited its turn 24 h/);
  assert.equal(P.row('b-01-lo', 53).turn_aged, undefined, '23 hours into its wait');
  assert.equal(P.row('b-01-lo', 55).turn_aged, true, '25 hours into its wait');
});

test('probe A: two p5 tickets and a p1 on one file: one p5 passes the p1 once, then the p1 goes next, never stuck', async (t) => {
  const P = orderProject('guard-a');
  P.ticket('a-01-lo', 'lo', ['src/one.js']);
  P.ticket('a-02-lo', 'lo', ['src/one.js']);
  P.ticketAt(1, 'a-03-hi', 'hi', ['src/one.js']);
  await t.test('within 24 hours the p1 is first', () => {
    assert.deepEqual(ids(P.ready(20)), ['a-03-hi', 'a-01-lo', 'a-02-lo']);
  });
  await t.test('past 24 hours the p5 that has waited longest takes the p1\'s place, and only it: the p1 is next', () => {
    // a-02-lo has waited behind a-01-lo since both were made; a-01-lo only since the p1 came, an hour on
    const r = P.ready(26);
    assert.deepEqual(ids(r), ['a-02-lo', 'a-03-hi', 'a-01-lo']);
    assert.equal(r.ready[0].turn_aged, true);
    assert.deepEqual(r.ready[1].waits_turn, { behind: 'a-02-lo', parts: ['src/one.js'] });
    assert.equal(r.ready[2].turn_aged, undefined, 'the other p5 never passes the p1 that was passed');
    assert.match(P.raw(['ready'], { hours: 26 }).out, /a-02-lo .*waited its turn 24 h/);
  });
  await t.test('that p5 runs: the p1 waits on it, and no aged p5 passes the p1 meanwhile, at +500 h either', () => {
    P.run('a-02-lo', 'build', 27);
    for (const h of [30, 500]) {
      const r = P.ready(h);
      assert.deepEqual(ids(r), ['a-03-hi', 'a-01-lo'], `+${h} h`);
      assert.deepEqual(r.ready[0].overlaps_active, ['a-02-lo']);
      assert.equal(r.ready[1].turn_aged, undefined, `+${h} h: a p1 that has waited is never passed`);
    }
  });
  await t.test('once the running one is off its parts, the p1 starts next, still at +500 h', () => {
    P.sup(['ticket', 'hold', 'a-02-lo', '--reason', 'put aside', '--for', 'external:aside', '--until', new Date(Date.now() + 86400000).toISOString().slice(0, 10)]);
    const r = P.ready(500);
    assert.deepEqual(ids(r), ['a-03-hi', 'a-01-lo']);
    assert.equal(r.ready[0].waits_turn, undefined);
    assert.equal(r.ready[0].overlaps_active, undefined);
    assert.equal(r.ready[1].turn_aged, undefined);
  });
});

test('an aged ticket moves into the place of the ticket it waits behind only: unrelated tickets keep theirs', () => {
  const P = orderProject('guard-slots');
  P.ticket('s-01-lo', 'lo', ['src/one.js']);
  P.ticket('s-02-hi', 'hi', ['src/one.js']);
  P.ticket('s-03-p1', 'hi', ['lib/other.js']);
  P.ticket('s-04-p1', 'hi', ['lib/more.js']);
  const before = ids(P.ready(1));
  assert.deepEqual(before, ['s-02-hi', 's-03-p1', 's-04-p1', 's-01-lo']);
  const after = ids(P.ready(25));
  assert.deepEqual(after, ['s-01-lo', 's-03-p1', 's-04-p1', 's-02-hi'], 'the two that share src/one.js swap places; the unrelated p1s stay where they were');
});

test('an aged ticket never passes a ticket that itself waits on a running one', () => {
  const P = orderProject('guard-running');
  P.ticket('r-01-run', 'lo', ['src/one.js']);
  P.run('r-01-run');
  P.ticket('r-02-lo', 'lo', ['src/one.js']);
  P.ticketAt(1, 'r-03-hi', 'hi', ['src/one.js']);
  const r = P.ready(26);
  assert.deepEqual(ids(r), ['r-03-hi', 'r-02-lo'], 'the p1 keeps its place while both wait on the running ticket');
  assert.deepEqual(r.ready[0].overlaps_active, ['r-01-run']);
  assert.equal(r.ready[1].turn_aged, undefined);
});

test('a ticket\'s wait runs on unbroken from waiting on a running ticket to waiting its turn', () => {
  const P = orderProject('guard-chain');
  P.ticket('c-01-run', 'lo', ['src/one.js']);
  P.run('c-01-run');
  P.ticket('c-02-lo', 'lo', ['src/one.js']);
  P.ticketAt(20, 'c-03-hi', 'hi', ['src/one.js']);
  const lo = P.row('c-02-lo', 21);
  const since = Date.parse(lo.turn_since);
  // its wait began when it was made, behind the running ticket, not when the p1 came 20 hours later
  assert.ok(Math.abs(since - Date.now()) < 3600000, `turn_since ${lo.turn_since}, not the p1's arrival 20 hours on`);
});
