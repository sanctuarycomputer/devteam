// The 24 h guard (graph-order): a ticket's turn wait counts from when work sharing its parts first stood
// ahead of it, never from before; once 24 hours long it takes the place of the ticket it waits behind and
// no other, unless that one has waited at least as long, is an incident fix or waits on a running ticket,
// or the aged ticket itself overlaps a running one. The oldest wait goes first, so no wait is unbounded.
// Through the real CLI, the clock moved forward (never slept).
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

test('probe A: two p5 tickets and a p1 on one file: the p5s that waited longer go first, oldest wait first; the p1 is never stuck', async (t) => {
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
    assert.ok(r.ready[1].turn_since, 'the p1 it passed shows its wait too');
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
  await t.test('once it merges, the other p5, waiting since the p1 came at +1 h, goes before the p1, passed only at +26 h', () => {
    P.land('a-02-lo', 40);
    const r = P.ready(40.1);
    assert.deepEqual(ids(r), ['a-01-lo', 'a-03-hi']);
    assert.equal(r.ready[0].turn_aged, true);
  });
  await t.test('a p5 that came after the p1 was passed never passes it: the p1 goes next, at +500 h too', () => {
    P.ticketAt(30, 'a-04-lo', 'lo', ['src/one.js']);
    P.run('a-01-lo', 'build', 41);
    P.land('a-01-lo', 50);
    for (const h of [50.1, 500]) {
      const r = P.ready(h);
      assert.deepEqual(ids(r), ['a-03-hi', 'a-04-lo'], `+${h} h`);
      assert.equal(r.ready[0].waits_turn, undefined);
      assert.equal(r.ready[0].overlaps_active, undefined);
      assert.equal(r.ready[1].turn_aged, undefined, `+${h} h: its wait began at +30 h, after the p1's at +27 h`);
    }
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

test('C F1: a p5 behind a stream of p1s, two always queued, goes first at the first turn after its 24 hours', () => {
  const P = orderProject('guard-stream');
  P.ticket('x-00-lo', 'lo', ['src/one.js']);
  // p1s on the same file from +30 h: two queued at any time; each runs about ten hours, then merges,
  // and the next starts six minutes later
  P.ticketAt(30, 'x-01-hi', 'hi', ['src/one.js']);
  P.ticketAt(30, 'x-02-hi', 'hi', ['src/one.js']);
  P.ticketAt(40, 'x-03-hi', 'hi', ['src/one.js']);
  P.ticketAt(50, 'x-04-hi', 'hi', ['src/one.js']);
  P.ticketAt(60, 'x-05-hi', 'hi', ['src/one.js']);
  P.run('x-01-hi', 'build', 31);
  P.land('x-01-hi', 40.9);
  P.run('x-02-hi', 'build', 41);
  P.land('x-02-hi', 50.9);
  // at the turn at +50.9 h the p5 has waited 21 hours (since the p1s came at +30 h): the p1 goes first
  let r = P.ready(50.95);
  assert.deepEqual(ids(r).slice(0, 2), ['x-03-hi', 'x-04-hi']);
  assert.equal(r.ready.find((x) => x.id === 'x-00-lo').turn_aged, undefined);
  P.run('x-03-hi', 'build', 51);
  // while a p1 runs, the p5 overlaps it and could not start: it is not lifted
  r = P.ready(58);
  assert.equal(r.ready.find((x) => x.id === 'x-00-lo').turn_aged, undefined);
  P.land('x-03-hi', 60.9);
  // the first turn after its 24 hours: the p5 takes the queued p1's place
  r = P.ready(60.95);
  assert.deepEqual(ids(r), ['x-00-lo', 'x-04-hi', 'x-05-hi']);
  assert.equal(r.ready[0].turn_aged, true);
  assert.equal(r.ready[0].waits_turn, undefined);
  assert.equal(r.ready[0].overlaps_active, undefined);
  assert.equal(Date.parse(r.ready[0].turn_since), Date.parse(P.row('x-00-lo', 30.5).turn_since), 'its wait ran on unbroken from +30 h');
});

test('C F2: an aged build never passes an incident fix', () => {
  const P = orderProject('guard-fix');
  P.ticket('i-01-lo', 'lo', ['src/one.js']);
  P.ticketAt(1, 'i-02-hi', 'hi', ['src/one.js']);
  // an incident, its incident-fix decision and its fix ticket (as done-elsewhere.refusals builds one), an hour on
  const HR = 3600000;
  const at = (ago, pfx, by) => `${pfx}-${new Date(Date.now() - ago).toISOString().slice(0, 23).replace(/[-:]/g, '').replace('T', '-').replace('.', '')}-${by}`;
  const hand = (by, o, ago, file) => P.F.hand(by, { id: o.type === 'ticket' ? o.id : at(ago, { problem: 'p', knowledge: 'k', decision: 'd' }[o.type], by), ...o }, ago, file);
  const inc = hand('supervisor', { type: 'problem', title: 'payment errors', severity: 3, realized: true, status: 'open', threatens: [], refs: [], fingerprints: ['web:log:L1'], sensor: 'web' }, -0.9 * HR);
  const rule = hand('owner', { type: 'knowledge', kind: 'preference', statement: 'fix payment errors without asking', scope: 'class:incident-fix', status: 'accepted', evidence: [] }, -0.95 * HR);
  hand('supervisor', { type: 'decision', class: 'incident-fix', scope: 'sev:high', what: 'fix the payment errors', authority: 'standing-rule', approved_by: rule, refs: [inc, 'i-03-fix'] }, -0.98 * HR);
  hand('supervisor', { type: 'ticket', id: 'i-03-fix', title: 'payment errors', feature: 'f-hi', component: 'web', kind: 'fix', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['src/one.js'], done_when: ['no errors'] }, -HR);
  const r = P.ready(26);
  assert.deepEqual(ids(r), ['i-03-fix', 'i-02-hi', 'i-01-lo'], 'the fix keeps its first place; the p5 does not pass it');
  assert.equal(r.ready[2].turn_aged, undefined);
  assert.equal(r.ready[0].waits_turn, undefined, 'and the aged p5 keeps no part from the fix: it can start');
});

test('D I1 and K F1: an aged ticket that itself overlaps a running ticket is not lifted, and the new p1 it could not pass waits for it', () => {
  const P = orderProject('guard-d');
  P.ticket('p-01-run', 'lo', ['src/a.js']);
  P.run('p-01-run');
  P.ticket('p-02-lo', 'lo', ['src/a.js', 'src/b.js']);
  P.ticketAt(30, 'p-03-hi', 'hi', ['src/b.js']);
  const r = P.ready(30.1);
  assert.deepEqual(ids(r), ['p-03-hi', 'p-02-lo']);
  const hi = r.ready[0];
  assert.deepEqual(hi.waits_turn, { behind: 'p-02-lo', parts: ['src/b.js'], aged: true }, 'nothing new starts on the aged ticket\'s parts');
  assert.equal(hi.overlaps_active, undefined, 'it overlaps nothing running');
  const lo = r.ready[1];
  assert.deepEqual(lo.overlaps_active, ['p-01-run']);
  assert.equal(lo.turn_aged, undefined);
  assert.ok(Date.now() + 30.1 * 3600000 - Date.parse(lo.turn_since) > 24 * 3600000, 'it has waited 30 hours, behind the running ticket');
});

test('an aged ticket that could start never passes a head held by a running ticket, even one that waited less', () => {
  const P = orderProject('guard-held-head');
  P.ticket('q-01-run', 'lo', ['src/a.js']);
  P.run('q-01-run');
  P.ticket('q-02-lo', 'lo', ['src/b.js']);
  P.ticket('q-03-was', 'hi', ['src/b.js']);
  P.run('q-03-was', 'build', 1);
  P.land('q-03-was', 10.5);
  P.ticketAt(10, 'q-04-hi', 'hi', ['src/a.js', 'src/b.js']);
  const r = P.ready(40);
  assert.deepEqual(ids(r), ['q-04-hi', 'q-02-lo']);
  assert.deepEqual(r.ready[0].overlaps_active, ['q-01-run']);
  const lo = r.ready[1];
  assert.equal(lo.overlaps_active, undefined, 'the p5 overlaps nothing running');
  assert.ok(Math.abs(Date.parse(lo.turn_since) - Date.now()) < 3600000, `its wait began when it was made (behind q-03-was, then the p1): ${lo.turn_since}`);
  assert.equal(lo.turn_aged, undefined, 'yet it does not pass the p1 that waits on the running ticket');
});
