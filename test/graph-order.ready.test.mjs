// Ready order between tickets that share a footprint is worked out on each read, never stored
// (graph-order): the one ahead in ready order goes first, the other waits its turn and says for which
// part behind which ticket; a priority change reorders them with no edit; a paused goal's ticket drops
// out and releases its parts; a real dependency on paused work names the pause; and each full day a
// ticket has been ready raises it one priority step (priority aging). Through the real CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { orderProject, autoStart } from './lib/graph-order.mjs';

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

test('a full day ready raises a ticket one priority step, from when it became ready; the order never refuses', async (t) => {
  // ids run against the ready-since order, so the tie-break is the time ready, never the id
  const P = orderProject('aged', { hi: 1, lo: 3 });
  P.ticket('a-02-lo', 'lo', ['src/busy.js']);
  P.ticketAt(40, 'a-01-hi', 'hi', ['src/busy.js']);
  await t.test('one day ready: up one step, still behind the p1 that arrived later', () => {
    const r = P.ready(41);
    const lo = r.ready.find((x) => x.id === 'a-02-lo');
    assert.equal(lo.ready_days, 1);
    assert.deepEqual(lo.waits_turn, { behind: 'a-01-hi', parts: ['src/busy.js'] });
    assert.equal(r.ready.find((x) => x.id === 'a-01-hi').ready_days, undefined);
    assert.match(P.raw(['ready'], { hours: 41 }).out, /a-02-lo .*ready 1 day: up 1 priority step/);
  });
  await t.test('two days ready: level with the p1, and ready longer, so it goes first and the p1 waits its turn', () => {
    const r = P.ready(48.5);
    assert.equal(r.ready[0].id, 'a-02-lo');
    assert.equal(r.ready[0].waits_turn, undefined);
    assert.deepEqual(r.ready.find((x) => x.id === 'a-01-hi').waits_turn, { behind: 'a-02-lo', parts: ['src/busy.js'] });
  });
  await t.test('nothing is written: the order is worked out on each read', () => {
    assert.ok(!P.lines().some((l) => l.type === 'ticket' && l.id === 'a-02-lo' && l.op === 'set'));
  });
  await t.test('it counts from when the ticket became ready: a dependency\'s merge, not its first line', () => {
    const Q = orderProject('aged-dep', { hi: 1, lo: 3 });
    Q.ticket('b-00-dep', 'lo', ['src/dep.js']);
    Q.ticket('b-01-lo', 'lo', ['src/busy.js'], { depends_on: ['b-00-dep'] });
    Q.land('b-00-dep', 30);
    assert.equal(Q.row('b-01-lo', 53).ready_days, undefined, '23 hours since its dependency merged');
    assert.equal(Q.row('b-01-lo', 55).ready_days, 1);
  });
});

test('T F2: a ticket with no priority ages too: behind a stream of fresh p1 work, it goes first after a full day, as the docs bound it', async (t) => {
  // no priority counts one step below the worst ready priority (here p1, so 2): one full day lifts it level
  const P = orderProject('aged-none', { hi: 1, none: null });
  P.ticket('n-01-none', 'none', ['src/c.js'], { kind: 'chore' });
  P.ticketAt(20, 'n-02-hi', 'hi', ['src/c.js']);
  await t.test('under a day: the fresh p1 goes first', () => {
    const r = P.ready(23);
    assert.equal(r.ready.find((x) => x.id === 'n-01-none').priority, null);
    assert.deepEqual(r.ready.find((x) => x.id === 'n-01-none').waits_turn, { behind: 'n-02-hi', parts: ['src/c.js'] });
  });
  await t.test('a full day: it goes ahead of every fresh p1, and starts', () => {
    P.ticketAt(24.5, 'n-03-hi', 'hi', ['src/c.js']);
    const r = P.ready(25);
    assert.equal(r.ready[0].id, 'n-01-none');
    assert.equal(r.ready[0].ready_days, 1);
    assert.deepEqual(r.ready.find((x) => x.id === 'n-03-hi').waits_turn, { behind: 'n-01-none', parts: ['src/c.js'] });
    assert.match(P.raw(['ready'], { hours: 25 }).out, /n-01-none .*ready 1 day: up 1 priority step/);
    assert.equal(P.move('n-01-none', 25).move, 'start-worker');
    assert.equal(autoStart(r).start, 'n-01-none');
  });
});

test('ready --plan-ahead keeps each plan-ahead row in its place in ready order while aging reorders the builds', () => {
  const P = orderProject('ready-plan-ahead', { hi: 1, lo: 3 });
  P.ticket('q-01-dep', 'lo', ['src/z.js']);
  P.ticket('q-02-plan', 'hi', ['src/y.js'], { depends_on: ['q-01-dep'] });
  P.ticket('q-03-x', 'lo', ['src/a.js']);
  P.ticketAt(48, 'q-04-h', 'hi', ['src/a.js']);
  const r = P.raw(['ready', '--plan-ahead', '--json'], { hours: 50 });
  assert.equal(r.status, 0, r.err);
  const rows = JSON.parse(r.out).ready;
  // q-03-x (p3, two days ready: p1) is level with q-04-h (p1, new) and ready longer, so it goes first;
  // the plan-ahead row keeps its own place
  assert.deepEqual(rows.map((x) => [x.id, x.mode]), [['q-01-dep', 'build'], ['q-02-plan', 'plan-ahead'], ['q-03-x', 'build'], ['q-04-h', 'build']]);
  assert.equal(rows[2].ready_days, 2);
  assert.deepEqual(rows[3].waits_turn, { behind: 'q-03-x', parts: ['src/a.js'] });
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

test('a parked ticket keeps no parts: the ticket sharing them can start, and pool.json counts it ready', () => {
  const P = orderProject('ready-parked');
  P.ticket('z-01-park', 'lo', ['src/a.js']);
  P.run('z-01-park', 'build', -3);
  P.phase('z-01-park', 'build', 'parked', 3 * 3600000 - 1000);
  P.ticket('z-02-hi', 'hi', ['src/a.js']);
  const m = P.metrics(2);
  assert.match(m.findings.find((x) => x.kind === 'idle-capacity')?.suggestion ?? '', /make workers for: z-02-hi/);
  assert.equal(P.row('z-02-hi', 2).overlaps_active, undefined);
  const pool = JSON.parse(fs.readFileSync(path.join(P.F.old, 'docs/devteam/run/cache/pool.json'), 'utf8'));
  assert.equal(pool.ready, 1);
});
