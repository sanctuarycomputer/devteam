// Ready order between tickets that share a footprint is worked out on each read, never stored
// (graph-order): the one ahead in ready order goes first, the other waits its turn and says for which
// part behind which ticket; a priority change reorders them with no edit; a paused goal's ticket drops
// out and releases its parts; a real dependency on paused work names the pause; and a ticket that has
// waited its turn 24 hours goes ahead, a clock no edit or priority change resets. Through the real CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { orderProject } from './lib/graph-order.mjs';

test('the order follows goal priority with no edits, and a paused goal releases its footprint', async (t) => {
  const P = orderProject('ready');
  // two features of two goals, one shared part, no edge between them
  P.ticket('w-01-lo', 'lo', ['src/shared.js', 'src/lo.js']);
  P.ticket('w-02-hi', 'hi', ['src/shared.js']);
  P.ticket('w-03-apart', 'lo', ['lib/apart.js']);
  await t.test('the higher-priority goal\'s ticket goes first; the other waits its turn, for which part, behind which ticket', () => {
    const r = P.ready();
    const ids = r.ready.map((x) => x.id);
    assert.ok(ids.indexOf('w-02-hi') < ids.indexOf('w-01-lo'), `ready order: ${ids}`);
    const lo = r.ready.find((x) => x.id === 'w-01-lo');
    assert.deepEqual(lo.waits_turn, { behind: 'w-02-hi', parts: ['src/shared.js'] });
    assert.equal(r.ready.find((x) => x.id === 'w-02-hi').waits_turn, undefined);
    assert.equal(r.ready.find((x) => x.id === 'w-03-apart').waits_turn, undefined, 'a disjoint ticket waits on nobody');
    const text = P.raw(['ready']).out;
    assert.match(text, /w-01-lo .*waits its turn for src\/shared\.js behind w-02-hi/);
    assert.match(P.move('w-01-lo').words, /^Waits its turn for src\/shared\.js behind w-02-hi$/);
    assert.equal(P.move('w-02-hi').move, 'start-worker');
    // idle capacity and the pool's ready count leave out the one waiting its turn
    const findings = P.metrics().findings;
    if (!findings.some((f) => f.kind === 'memory-full')) {
      const idle = findings.find((f) => f.kind === 'idle-capacity' && /ready$/.test(f.subject));
      assert.equal(idle?.subject, '2 ready');
      assert.doesNotMatch(idle.suggestion, /w-01-lo/);
      assert.match(idle.detail, /1 more wait on a running ticket whose touches they overlap, or their turn behind a ready one/);
    }
    assert.equal(JSON.parse(fs.readFileSync(path.join(P.F.old, 'docs/devteam/run/cache/pool.json'), 'utf8')).ready, 2);
  });
  await t.test('a priority change reorders them on the next read, and no ticket line is written', () => {
    const before = P.lines().filter((l) => l.type === 'ticket').length;
    P.sup(['goal', 'set', P.G.hi, '--priority', '9']);
    const r = P.ready();
    assert.deepEqual(r.ready.find((x) => x.id === 'w-02-hi').waits_turn, { behind: 'w-01-lo', parts: ['src/shared.js'] });
    assert.equal(r.ready.find((x) => x.id === 'w-01-lo').waits_turn, undefined);
    assert.equal(P.lines().filter((l) => l.type === 'ticket').length, before, 'the order is never written down');
    P.sup(['goal', 'set', P.G.hi, '--priority', '1']);
    assert.equal(P.row('w-02-hi').waits_turn, undefined, 'and back');
  });
  await t.test('a paused goal\'s ticket drops out of the order and its parts are free', () => {
    P.F.owner(['goal', 'hold', P.G.hi, 'park', '--reason', 'the owner wants a look first', '--owner']);
    const r = P.ready();
    assert.ok(!r.ready.some((x) => x.id === 'w-02-hi'), 'the parked goal\'s ticket is no ready row');
    assert.ok(r.waiting.some((x) => x.id === 'w-02-hi' && /goal parked/.test(x.why)));
    assert.equal(r.ready.find((x) => x.id === 'w-01-lo').waits_turn, undefined, 'nothing holds the shared part now');
    assert.equal(P.move('w-01-lo').move, 'start-worker');
  });
});

test('a real dependency on paused work names the pause', () => {
  const P = orderProject('pause-dep');
  P.ticket('p-01-base', 'hi', ['src/base.js']);
  P.ticket('p-02-user', 'lo', ['src/user.js'], { depends_on: ['p-01-base'] });
  P.F.owner(['goal', 'hold', P.G.hi, 'park', '--reason', 'waits for pricing', '--owner']);
  const f = P.metrics().findings.find((x) => x.kind === 'blocked-by-goal-hold' && x.subject === 'p-02-user');
  assert.ok(f, 'blocked-by-goal-hold for the waiter');
  const day = new Date().toISOString().slice(0, 10);
  assert.match(f.detail, new RegExp(`waits on p-01-base \\(its goal "Launch checkout" is parked by the owner since ${day}: waits for pricing\\)`));
  assert.ok(!P.ready().ready.some((x) => x.id === 'p-02-user'), 'it still waits: the dependency is real');
});

test('a ticket that has waited its turn 24 hours goes ahead, and no edit or priority change resets the clock', async (t) => {
  const P = orderProject('aged');
  P.ticket('a-01-lo', 'lo', ['src/busy.js']);
  P.ticket('a-02-hi', 'hi', ['src/busy.js']);
  await t.test('under 24 hours it waits behind the higher-priority ticket', () => {
    const r = P.ready(23);
    assert.deepEqual(r.ready.find((x) => x.id === 'a-01-lo').waits_turn, { behind: 'a-02-hi', parts: ['src/busy.js'] });
    assert.equal(r.ready.find((x) => x.id === 'a-01-lo').turn_aged, undefined);
  });
  await t.test('past 24 hours it goes ahead of it, takes the next slot, and the other waits behind it', () => {
    const r = P.ready(25);
    const lo = r.ready.find((x) => x.id === 'a-01-lo');
    assert.equal(lo.waits_turn, undefined);
    assert.equal(lo.turn_aged, true);
    assert.deepEqual(r.ready.find((x) => x.id === 'a-02-hi').waits_turn, { behind: 'a-01-lo', parts: ['src/busy.js'] });
    assert.equal(r.ready[0].id, 'a-01-lo', 'first in ready order, so the next free slot is its');
    assert.match(P.raw(['ready'], { hours: 25 }).out, /a-01-lo .*waited its turn 24 h/);
  });
  await t.test('a touches edit and a priority change since leave the clock where it was', () => {
    P.sup(['ticket', 'set', 'a-01-lo', '--json', JSON.stringify({ touches: ['src/busy.js', 'src/more.js'] })]);
    P.sup(['goal', 'set', P.G.lo, '--priority', '6']);
    assert.equal(P.row('a-01-lo', 25).turn_aged, true);
    assert.equal(P.row('a-01-lo', 23).turn_aged, undefined);
  });
  await t.test('a hold ends the wait: released, it counts from the release', () => {
    P.sup(['ticket', 'hold', 'a-01-lo', '--reason', 'waits for the copy', '--for', 'external:the copy', '--until', new Date(Date.now() + 86400000).toISOString().slice(0, 10)]);
    const rel = P.raw(['ticket', 'release', 'a-01-lo'], { hours: 2 });
    assert.equal(rel.status, 0, rel.err);
    assert.equal(P.row('a-01-lo', 25).turn_aged, undefined, '23 hours since the release');
    assert.equal(P.row('a-01-lo', 27).turn_aged, true);
  });
  await t.test('so does a pause of its goal: run again, it counts from then', () => {
    const park = P.raw(['goal', 'hold', P.G.lo, 'park', '--reason', 'later', '--owner'], { hours: 3, role: {} });
    assert.equal(park.status, 0, park.err);
    const back = P.raw(['goal', 'hold', P.G.lo, 'run', '--owner'], { hours: 4, role: {} });
    assert.equal(back.status, 0, back.err);
    assert.equal(P.row('a-01-lo', 27).turn_aged, undefined, '23 hours since its goal ran again');
    assert.equal(P.row('a-01-lo', 29).turn_aged, true);
  });
});
