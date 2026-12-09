// The 24 h guard's history and its lift (graph-order): a ticket's turn wait behind another counts from when
// that one went ahead of it (the touches edit that made them share a part, or the goal priority change
// that put it ahead), never from its first line; and a lift moves down no ticket that is aged or passed in
// the same read or has waited at least as long, and shows each moved ticket's wait. Through the real CLI,
// the clock moved forward (never slept).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderProject } from './lib/graph-order.mjs';

const ids = (r) => r.ready.map((x) => x.id);
test('E F1: a widening starts the wait when the two began sharing a part, not at the other\'s first line', () => {
  const P = orderProject('guard-widen');
  P.ticket('w-01-lo', 'lo', ['src/x.js']);
  P.ticket('w-02-hi', 'hi', ['src/y.js']);
  const r = P.raw(['ticket', 'set', 'w-02-hi', '--json', JSON.stringify({ touches: ['src/y.js', 'src/x.js'] })], { hours: 30 });
  assert.equal(r.status, 0, r.err);
  const at = P.ready(30.1);
  assert.deepEqual(ids(at), ['w-02-hi', 'w-01-lo'], 'the p1 goes first');
  const lo = at.ready[1];
  assert.equal(lo.turn_aged, undefined, 'no 24 h at once');
  assert.ok(Math.abs(Date.parse(lo.turn_since) - (Date.now() + 30 * 3600000)) < 3600000, `its wait began at the widening: ${lo.turn_since}`);
  assert.equal(P.row('w-01-lo', 53).turn_aged, undefined, '23 hours after the widening');
  assert.equal(P.row('w-01-lo', 54.5).turn_aged, true, '24.5 hours after it');
});

test('E F1: a goal raised past another starts that one\'s wait at the raise, and never demotes the ticket it promotes', async (t) => {
  await t.test('p3 and p5 on one file; the p5\'s goal raised to p1 at +72: the p3 is not aged at +72.1', () => {
    const P = orderProject('guard-raise72', { mid: 3, lo: 5 });
    P.ticket('g-01-mid', 'mid', ['src/one.js']);
    P.ticket('g-02-lo', 'lo', ['src/one.js']);
    const r = P.raw(['goal', 'set', P.G.lo, '--priority', '1'], { hours: 72 });
    assert.equal(r.status, 0, r.err);
    const at = P.ready(72.1);
    assert.deepEqual(ids(at), ['g-02-lo', 'g-01-mid'], 'the raised ticket stays first');
    assert.equal(at.ready[1].turn_aged, undefined);
    assert.ok(Math.abs(Date.parse(at.ready[1].turn_since) - (Date.now() + 72 * 3600000)) < 3600000, `its wait began at the raise: ${at.ready[1].turn_since}`);
  });
  await t.test('a raise at +20: the old head is not aged at +25, and is at +44.5', () => {
    const P = orderProject('guard-raise20', { mid: 3, lo: 5 });
    P.ticket('h-01-mid', 'mid', ['src/one.js']);
    P.ticket('h-02-lo', 'lo', ['src/one.js']);
    assert.equal(P.raw(['goal', 'set', P.G.lo, '--priority', '1'], { hours: 20 }).status, 0);
    const at = P.ready(25);
    assert.deepEqual(ids(at), ['h-02-lo', 'h-01-mid']);
    assert.equal(at.ready[1].turn_aged, undefined, 'five hours behind the raised ticket');
    assert.equal(P.row('h-01-mid', 44.5).turn_aged, true, '24.5 hours behind it');
  });
});

test('E F2: a younger aged ticket never moves an older aged one down', () => {
  const P = orderProject('guard-e2', { hi: 1, mid: 3, lo: 5 });
  P.ticket('e-01-lo', 'lo', ['src/y.js']);
  P.ticket('e-02-mid', 'mid', ['src/x.js', 'src/y.js']);
  P.ticketAt(1, 'e-03-hi', 'hi', ['src/x.js']);
  const r = P.ready(25);
  // e-01-lo has waited behind e-02-mid since +0 and takes its place; e-02-mid, waiting behind the p1 since
  // +1, would move e-01-lo down again by passing the p1: it does not
  assert.deepEqual(ids(r), ['e-03-hi', 'e-01-lo', 'e-02-mid']);
  assert.equal(r.ready[1].turn_aged, true);
  assert.equal(r.ready[2].turn_aged, undefined);
  assert.ok(r.ready[2].turn_since, 'the passed ticket shows its wait');
});

test('F F1: an aged ticket never moves an aged or passed ticket down on its way up', () => {
  const P = orderProject('guard-f1', { h: 1, hp: 2, lo: 5 });
  P.ticket('x-01-hp', 'hp', ['src/b.js']);
  P.ticket('x-02-x', 'lo', ['src/b.js']);
  P.ticketAt(2, 'x-03-id', 'lo', ['src/a.js', 'src/b.js']);
  P.ticketAt(3, 'x-04-h', 'h', ['src/a.js']);
  const r = P.ready(30);
  assert.deepEqual(ids(r), ['x-04-h', 'x-02-x', 'x-01-hp', 'x-03-id']);
  const row = (id) => r.ready.find((x) => x.id === id);
  assert.equal(row('x-02-x').turn_aged, true);
  assert.equal(row('x-02-x').waits_turn, undefined, 'the aged ticket waits on nothing');
  assert.equal(row('x-03-id').turn_aged, undefined, 'the younger aged ticket is not lifted past them');
  assert.deepEqual(row('x-03-id').waits_turn, { behind: 'x-04-h', parts: ['src/a.js'] });
  assert.deepEqual(row('x-01-hp').waits_turn, { behind: 'x-02-x', parts: ['src/b.js'] });
  assert.ok(row('x-01-hp').turn_since);
});

test('a ticket moved down by a lift that waited on nothing before shows its wait from then', () => {
  const P = orderProject('guard-moved', { hi: 1, mid: 3, lo: 5 });
  P.ticket('v-01-lo', 'lo', ['src/a.js', 'src/b.js']);
  P.ticketAt(1, 'v-02-hi', 'hi', ['src/a.js']);
  P.ticketAt(1, 'v-03-mid', 'mid', ['src/b.js']);
  assert.deepEqual(ids(P.ready(2)), ['v-02-hi', 'v-03-mid', 'v-01-lo']);
  assert.equal(P.row('v-03-mid', 2).waits_turn, undefined, 'it waits on nothing before the lift');
  const r = P.ready(26);
  assert.deepEqual(ids(r), ['v-01-lo', 'v-02-hi', 'v-03-mid']);
  const mid = r.ready[2];
  assert.deepEqual(mid.waits_turn, { behind: 'v-01-lo', parts: ['src/b.js'] });
  assert.ok(Math.abs(Date.parse(mid.turn_since) - (Date.now() + 26 * 3600000)) < 60000, `its wait begins at the lift: ${mid.turn_since}`);
});

test('a widening onto a running ticket\'s part starts the wait behind it then, not at its start', () => {
  const P = orderProject('guard-widen-running');
  P.ticket('u-01-lo', 'lo', ['src/x.js']);
  P.ticket('u-02-run', 'hi', ['src/y.js']);
  P.run('u-02-run', 'build', 1);
  assert.equal(P.raw(['ticket', 'set', 'u-01-lo', '--json', JSON.stringify({ touches: ['src/x.js', 'src/y.js'] })], { hours: 30 }).status, 0);
  P.ticketAt(31, 'u-03-hi', 'hi', ['src/y.js']);
  const lo = P.row('u-01-lo', 31.5);
  assert.deepEqual(lo.overlaps_active, ['u-02-run']);
  assert.ok(Math.abs(Date.parse(lo.turn_since) - (Date.now() + 30 * 3600000)) < 3600000, `its wait began at the widening, not at u-02-run's start at +1 h: ${lo.turn_since}`);
});

test('a ticket passed in this read is not moved down again by a younger aged ticket, with no aged ticket between them', () => {
  const P = orderProject('guard-passed', { k: 1, hp: 2, lo: 5 });
  P.ticket('z-01-hp', 'hp', ['src/b.js', 'src/c.js']);
  P.ticket('z-02-lo', 'lo', ['src/b.js']);
  P.ticketAt(2, 'z-03-lo', 'lo', ['src/a.js', 'src/c.js']);
  P.ticketAt(3, 'z-04-k', 'k', ['src/a.js']);
  const r = P.ready(30);
  // z-02-lo (waiting since +0) passes z-01-hp; z-03-lo (since +2) would pass z-04-k and move z-01-hp down again
  assert.deepEqual(ids(r), ['z-04-k', 'z-02-lo', 'z-01-hp', 'z-03-lo']);
  const row = (id) => r.ready.find((x) => x.id === id);
  assert.equal(row('z-02-lo').turn_aged, true);
  assert.equal(row('z-03-lo').turn_aged, undefined);
});

test('a raise of a goal whose ticket depends on the other puts it ahead then: the wait behind it starts then, and ages', () => {
  const P = orderProject('guard-dependent', { mid: 3, lo: 5, x: 5 });
  P.ticket('d-01-mid', 'mid', ['src/one.js']);
  P.ticket('d-02-lo', 'lo', ['src/one.js']);
  P.ticket('d-03-x', 'x', ['src/d.js']);
  P.sup(['ticket', 'set', 'd-03-x', '--json', JSON.stringify({ depends_on: ['d-02-lo'] })]);
  // d-02-lo takes the place of d-03-x's goal once that is p1, ahead of the p3
  assert.equal(P.raw(['goal', 'set', P.G.x, '--priority', '1'], { hours: 72 }).status, 0);
  const at = P.ready(72.1);
  assert.deepEqual(ids(at), ['d-02-lo', 'd-01-mid']);
  assert.equal(at.ready[1].turn_aged, undefined, 'no 24 h at the raise');
  const later = P.ready(96.5);
  assert.equal(later.ready.find((x) => x.id === 'd-01-mid').turn_aged, true, '24.5 hours after the raise it goes first');
  assert.ok(Math.abs(Date.parse(later.ready.find((x) => x.id === 'd-01-mid').turn_since) - (Date.now() + 72 * 3600000)) < 3600000, 'its wait began at the raise');
});

test('G F1 and I F1: a lift moves the head down with the tickets sharing its parts, in their order, and the wait stays bounded', async (t) => {
  await t.test('G\'s probe: X passes H, and H stays ahead of C, which shares only its part', () => {
    const P = orderProject('guard-g1', { h: 1, c: 3, x: 5 });
    P.ticket('k-01-x', 'x', ['src/a.js']);
    P.ticketAt(1, 'k-02-h', 'h', ['src/a.js', 'src/b.js']);
    P.ticketAt(23, 'k-03-c', 'c', ['src/b.js']);
    const r = P.ready(25.5);
    assert.deepEqual(ids(r), ['k-01-x', 'k-02-h', 'k-03-c']);
    assert.equal(r.ready[0].turn_aged, true);
    assert.deepEqual(r.ready[2].waits_turn, { behind: 'k-02-h', parts: ['src/b.js'] }, 'C still waits behind H');
    assert.ok(r.ready[2].turn_since, 'C, moved down, shows its wait');
  });
  await t.test('a ticket of the head\'s that has waited longer goes first, and X follows within a bound', () => {
    const P = orderProject('guard-g1-old', { h: 1, c: 3, x: 5 });
    P.ticket('k-01-c', 'c', ['src/b.js']);
    P.ticket('k-02-x', 'x', ['src/a.js']);
    P.ticketAt(1, 'k-03-h', 'h', ['src/a.js', 'src/b.js']);
    // C and X have both waited behind H since +1; C is ahead of X, so it goes first, and X is not
    // lifted past H that read (H is passed)
    const r = P.ready(25.5);
    assert.deepEqual(ids(r), ['k-01-c', 'k-03-h', 'k-02-x']);
    assert.equal(r.ready[0].turn_aged, true);
  });
  await t.test('I\'s stream: p1 [a, b] and p3 [b] pairs arriving every 11 h never keep X back past 24 h', () => {
    const P = orderProject('guard-i1', { h: 1, c: 3, x: 5 });
    P.ticket('s-01-x', 'x', ['src/a.js']);
    for (const [n, at] of [[1, 1], [2, 12], [3, 23], [4, 34]]) {
      P.ticketAt(at, `s-${n}1-h`, 'h', ['src/a.js', 'src/b.js']);
      P.ticketAt(at + 0.5, `s-${n}2-c`, 'c', ['src/b.js']);
    }
    const r = P.ready(25.5);
    assert.equal(r.ready[0].id, 's-01-x', `lifted at +25.5: ${ids(r).join(', ')}`);
    assert.equal(r.ready[0].turn_aged, true);
    // the p1s keep their order ahead of the p3s
    const at = (id) => ids(r).indexOf(id);
    assert.ok(at('s-11-h') < at('s-21-h') && at('s-31-h') < at('s-12-c'), ids(r).join(', '));
    assert.equal(P.ready(36.5).ready[0].id, 's-01-x', 'and still first at +36.5');
  });
});

test('G F2: a ticket that started out of turn stands ahead only from its start', () => {
  const P = orderProject('guard-g2', { h: 1, t: 3, o: 5 });
  P.ticket('m-01-t', 't', ['src/a.js']);
  P.ticket('m-02-o', 'o', ['src/a.js']);
  P.run('m-02-o', 'build', 1);
  P.ticketAt(11, 'm-03-h', 'h', ['src/a.js']);
  P.land('m-02-o', 12);
  const r = P.ready(24.5);
  assert.deepEqual(ids(r), ['m-03-h', 'm-01-t']);
  const t = r.ready[1];
  // m-02-o was behind m-01-t in ready order when it started at +1 h: it stood ahead from then, not from
  // its first line, so the wait is 23.5 h long, not aged
  assert.equal(t.turn_aged, undefined);
  assert.ok(Math.abs(Date.parse(t.turn_since) - (Date.now() + 1 * 3600000)) < 1800000, `its wait began at m-02-o's start: ${t.turn_since}`);
});

test('K F1: an aged ticket that overlaps a running one keeps its parts from new starts, and goes once they are free', () => {
  const P = orderProject('guard-k1', { h: 1, x: 5 });
  P.ticket('n-01-x', 'x', ['src/a.js', 'src/b.js']);
  P.ticket('n-02-a', 'h', ['src/a.js']);
  P.run('n-02-a', 'build', 1);
  P.ticketAt(2, 'n-03-b', 'h', ['src/b.js']);
  P.ticketAt(25, 'n-04-a', 'h', ['src/a.js']);
  const r = P.ready(25.5);
  const row = (id) => r.ready.find((x) => x.id === id);
  assert.deepEqual(row('n-01-x').overlaps_active, ['n-02-a'], 'it waits on the running p1 on a');
  // neither stream starts beside it: the p1 on b, and the new p1 on a
  assert.deepEqual(row('n-03-b').waits_turn, { behind: 'n-01-x', parts: ['src/b.js'], aged: true });
  assert.deepEqual(row('n-04-a').overlaps_active, ['n-02-a'], 'the new p1 on a waits on the running one');
  assert.match(P.move('n-03-b', 25.5).words, /^n-01-x has waited 24 h for src\/b\.js: nothing new starts there until it does$/);
  const w = P.raw(['worker', 'n-03-b'], { hours: 25.5 });
  assert.notEqual(w.status, 0);
  assert.match(w.err, /n-03-b can't start: n-01-x has waited 24 h for src\/b\.js: nothing new starts there until it does/);
  // the running build merges: it goes first
  P.land('n-02-a', 26);
  const after = P.ready(26.5);
  assert.equal(after.ready[0].id, 'n-01-x', ids(after).join(', '));
  assert.equal(after.ready[0].overlaps_active, undefined);
});

test('a head kept back only by a parked ticket\'s parts never holds an aged ticket behind it', () => {
  const P = orderProject('guard-k2', { h: 1, x: 5 });
  P.ticket('q-01-park', 'x', ['src/c.js']);
  P.run('q-01-park');
  P.phase('q-01-park', 'build', 'parked', 500);
  P.ticket('q-02-x', 'x', ['src/a.js']);
  P.ticketAt(1, 'q-03-h', 'h', ['src/a.js', 'src/c.js']);
  const r = P.ready(25.5);
  assert.deepEqual(ids(r), ['q-02-x', 'q-03-h']);
  assert.equal(r.ready[0].turn_aged, true);
});

test('K F3: the lift\'s "waited at least as long" at its boundary', async (t) => {
  // X waits behind H [a, b] since H's first line at +1; C [b, c] too, and C can't be lifted (it overlaps
  // the running R on c, started at +3)
  const make = (name, cAt) => {
    const P = orderProject(name, { h: 1, c: 3, x: 5 });
    // (the log's times only go forward: each line is written in time order)
    P.ticket('b-01-x', 'x', ['src/a.js']);
    P.ticket('b-04-r', 'x', ['src/c.js']);
    if (cAt < 1) P.ticketAt(cAt, 'b-02-c', 'c', ['src/b.js', 'src/c.js']);
    P.ticketAt(1, 'b-03-h', 'h', ['src/a.js', 'src/b.js']);
    if (cAt >= 1) P.ticketAt(cAt, 'b-02-c', 'c', ['src/b.js', 'src/c.js']);
    P.run('b-04-r', 'build', 3);
    return P.ready(25.5);
  };
  await t.test('equal waits: C has waited as long, so X is not lifted past it', () => {
    const r = make('guard-r7-eq', 0);
    assert.equal(r.ready.find((x) => x.id === 'b-02-c').turn_since, r.ready.find((x) => x.id === 'b-01-x').turn_since, 'the same wait');
    assert.deepEqual(ids(r), ['b-03-h', 'b-02-c', 'b-01-x']);
    assert.equal(r.ready[2].turn_aged, undefined);
  });
  await t.test('C waiting an hour less: X is lifted, and H and C move down in their order', () => {
    const r = make('guard-r7-hour', 2);
    assert.deepEqual(ids(r), ['b-01-x', 'b-03-h', 'b-02-c']);
    assert.equal(r.ready[0].turn_aged, true);
  });
});

test('M R1: an aged ticket not lifted, with nothing running on its parts, never keeps back the ticket it waits behind', () => {
  // m [a] passed at +1 by r, which landed at +2; x [a, b] waits behind h [b] from +3, aged at +27, and
  // isn't lifted: m between them was passed before x's wait began. Before: h "can't start: x has waited
  // 24 h", while x "waits its turn behind h", neither able to go.
  const P = orderProject('guard-m1', { h: 1, m: 3, x: 5 });
  P.ticket('d-01-m', 'm', ['src/a.js']);
  P.ticket('d-02-r', 'h', ['src/a.js']);
  P.run('d-02-r', 'build', 1);
  P.ticketAt(1.5, 'd-03-x', 'x', ['src/a.js', 'src/b.js']);
  P.land('d-02-r', 2);
  P.ticketAt(3, 'd-04-h', 'h', ['src/b.js']);
  for (const at of [28, 41, 63.9]) {
    const r = P.ready(at);
    const row = (id) => r.ready.find((x) => x.id === id);
    assert.deepEqual(ids(r), ['d-04-h', 'd-01-m', 'd-03-x'], `at +${at}`);
    assert.equal(row('d-03-x').turn_aged, undefined, 'x is not lifted');
    assert.deepEqual(row('d-03-x').waits_turn, { behind: 'd-04-h', parts: ['src/b.js'] });
    assert.equal(row('d-04-h').waits_turn, undefined, `at +${at}: the ticket x waits behind can start`);
    assert.equal(P.move('d-04-h', at).move, 'start-worker');
  }
});

test('N F5: a parked ticket keeps no parts, so it keeps no aged ticket back: one of the two can always start', () => {
  const P = orderProject('guard-n5', { c: 1, x: 5 });
  P.ticket('e-01-park', 'x', ['src/a.js']);
  P.run('e-01-park');
  P.phase('e-01-park', 'build', 'parked', 500);
  P.ticket('e-02-x', 'x', ['src/a.js', 'src/b.js']);
  P.ticketAt(1, 'e-03-c', 'c', ['src/b.js']);
  for (const at of [27, 60, 200]) {
    const r = P.ready(at);
    const row = (id) => r.ready.find((x) => x.id === id);
    assert.deepEqual(ids(r), ['e-02-x', 'e-03-c'], `at +${at}: the aged one goes first`);
    assert.equal(row('e-02-x').overlaps_active, undefined, `at +${at}`);
    assert.equal(row('e-02-x').waits_turn, undefined);
    assert.equal(P.move('e-02-x', at).move, 'start-worker');
  }
});

test('M R1, M\'s exact probe: of three tickets on one file, one can always start, and no two refusals point at each other', () => {
  const P = orderProject('guard-m1x', { h: 1, x: 5 });
  P.ticket('d-01-m', 'x', ['src/p.js']);
  P.ticket('d-02-x', 'x', ['src/q.js']);
  const w = P.raw(['ticket', 'set', 'd-02-x', '--json', JSON.stringify({ touches: ['src/q.js', 'src/p.js'] })], { hours: 0.5 });
  assert.equal(w.status, 0, w.err);
  P.run('d-02-x', 'build', 1);
  P.land('d-02-x', 2);
  P.ticketAt(3, 'd-03-a', 'x', ['src/p.js']);
  P.ticketAt(40, 'd-04-h', 'h', ['src/p.js']);
  const three = ['d-01-m', 'd-03-a', 'd-04-h'];
  for (const at of [41, 50, 63.9]) {
    const r = P.ready(at);
    const row = (id) => r.ready.find((x) => x.id === id);
    const free = three.filter((id) => !row(id).waits_turn && !row(id).overlaps_active);
    assert.ok(free.length, `at +${at} one can start: ${JSON.stringify(three.map(row))}`);
    for (const id of free) assert.equal(P.move(id, at).move, 'start-worker', `at +${at}: ${id}`);
    for (const a of three) for (const b of three) assert.ok(!(row(a).waits_turn?.behind === b && row(b).waits_turn?.behind === a), `at +${at}: ${a} and ${b} point at each other`);
  }
  // and worker <id> is not refused for it (the start itself needs tmux; the check runs before it)
  const w2 = P.raw(['worker', 'd-04-h'], { hours: 63.9 });
  assert.doesNotMatch(w2.err, /has waited 24 h|waits its turn|touches overlap/, w2.err);
});
