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
      assert.match(idle.detail, /1 more wait on a running ticket, or a reserved one, whose touches they overlap, or their turn behind a ready one/);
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

test('ready --plan-ahead keeps each plan-ahead row in its place in ready order while a ticket is lifted', () => {
  const P = orderProject('ready-plan-ahead');
  P.ticket('q-01-dep', 'lo', ['src/z.js']);
  P.ticket('q-02-plan', 'hi', ['src/y.js'], { depends_on: ['q-01-dep'] });
  P.ticket('q-03-x', 'lo', ['src/a.js']);
  P.ticketAt(1, 'q-04-h', 'hi', ['src/a.js']);
  const r = P.raw(['ready', '--plan-ahead', '--json'], { hours: 25.5 });
  assert.equal(r.status, 0, r.err);
  const rows = JSON.parse(r.out).ready;
  // ready order: q-01-dep (p1, for the plan-ahead ticket that depends on it), q-02-plan, q-04-h, q-03-x;
  // the aged q-03-x takes q-04-h's place, and the plan-ahead row keeps its own
  assert.deepEqual(rows.map((x) => [x.id, x.mode]), [['q-01-dep', 'build'], ['q-02-plan', 'plan-ahead'], ['q-03-x', 'build'], ['q-04-h', 'build']]);
  assert.equal(rows[2].turn_aged, true);
});

test('fleet-idle suggests a ready ticket that can start, never one waiting its turn', () => {
  const P = orderProject('ready-idle');
  // a worker whose window is gone still holds the only slot, so idle-capacity says nothing
  const sf = path.join(P.F.old, 'docs/devteam/project/settings.md');
  const text = fs.readFileSync(sf, 'utf8');
  const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text);
  fs.writeFileSync(sf, text.replace(block[1], JSON.stringify({ ...JSON.parse(block[1]), max_active_tickets: 1 }, null, 2)));
  P.F.g(['commit', '-qm', 'cap', '--', 'docs/devteam/project/settings.md'], P.F.old);
  P.F.g(['push', '-q', 'origin', 'main'], P.F.old);
  P.ticket('i-00-run', 'lo', ['src/z.js']);
  P.run('i-00-run', 'build', -3);
  P.ticket('i-01-lo', 'lo', ['src/a.js'], { kind: 'chore' });
  P.ticket('i-02-hi', 'hi', ['src/a.js'], { kind: 'chore' });
  const m = P.metrics(2);
  assert.ok(!m.findings.some((x) => x.kind === 'idle-capacity'), 'at the cap');
  const f = m.findings.find((x) => x.kind === 'fleet-idle');
  assert.ok(f, `fleet-idle is raised: ${m.findings.map((x) => x.kind).join(', ')}`);
  assert.match(f.suggestion, /start a ready chore \(worker i-02-hi\)/, 'not i-01-lo, which waits its turn behind it');
});

test('fleet-idle counts tickets kept back by a parked ticket\'s parts as reserved, and says how to free them; pool.json counts them as not ready', () => {
  const P = orderProject('ready-reserved');
  P.ticket('z-01-park', 'lo', ['src/a.js']);
  P.run('z-01-park', 'build', -3);
  P.phase('z-01-park', 'build', 'parked', 3 * 3600000 - 1000);
  P.ticket('z-02-hi', 'hi', ['src/a.js']);
  const m = P.metrics(2);
  assert.ok(!m.findings.some((x) => x.kind === 'idle-capacity'), 'nothing can start');
  const f = m.findings.find((x) => x.kind === 'fleet-idle');
  assert.ok(f, m.findings.map((x) => x.kind).join(', '));
  assert.match(f.detail, /1 ticket ready \(1 kept back by reserved parts\)/);
  assert.match(f.suggestion, /1\. free the parts z-01-park keeps \(parts-reserved says how\)/);
  const pool = JSON.parse(fs.readFileSync(path.join(P.F.old, 'docs/devteam/run/cache/pool.json'), 'utf8'));
  assert.equal(pool.ready, 0);
  assert.equal(pool.reserved, undefined, 'pool@1 has no such field');
});
