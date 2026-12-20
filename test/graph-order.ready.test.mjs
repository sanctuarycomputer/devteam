// The order of ready tickets (graph-order): incident fixes first, then goal priority (no priority
// last), then within one priority the one ready longer. No lift over time: the owner's priority
// decides. Advisory: it decides which ready ticket starts first and never refuses one; ready, ready
// --json, auto-start's pick, idle-capacity, pool.json and a goal's lead move when all its ready
// tickets wait for a slot all read it. Through the real CLI, with the clock moved forward (never
// slept).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { orderProject, autoStart } from './lib/graph-order.mjs';
import { addTicket, goalMove, phase, project, readyGoal, ticketMove } from './lib/kit-1202-next-moves-ticket-rows.mjs';
import { cliRead } from './lib/cli-source.mjs';

const HR = 3600000;
const pool = (P) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(P.F.old, 'docs/devteam/run/cache/pool.json'), 'utf8')).ready;
const idle = (P, hours) => { const m = P.metrics(hours); const f = m.findings.find((x) => x.kind === 'idle-capacity' && /ready$/.test(x.subject)); assert.ok(f, `idle-capacity is raised: ${m.findings.map((x) => x.kind).join(', ')}`); return f; };
// an open incident and its fix ticket, as the kit would have written them
const incidentFix = (P, id, touches) => {
  const at = (ago, pfx, by) => `${pfx}-${new Date(Date.now() - ago).toISOString().slice(0, 23).replace(/[-:]/g, '').replace('T', '-').replace('.', '')}-${by}`;
  const hand = (by, o, ago) => P.F.hand(by, { id: o.type === 'ticket' ? o.id : at(ago, { problem: 'p', knowledge: 'k', decision: 'd' }[o.type], by), ...o }, ago);
  const inc = hand('supervisor', { type: 'problem', title: 'payment errors', severity: 3, realized: true, status: 'open', threatens: [], refs: [], fingerprints: ['web:log:L1'], sensor: 'web' }, 0.9 * HR);
  const rule = hand('owner', { type: 'knowledge', kind: 'preference', statement: 'fix payment errors without asking', scope: 'class:incident-fix', status: 'accepted', evidence: [] }, 0.95 * HR);
  hand('supervisor', { type: 'decision', class: 'incident-fix', scope: 'sev:high', what: 'fix the payment errors', authority: 'standing-rule', approved_by: rule, refs: [inc, id] }, 0.98 * HR);
  hand('supervisor', { type: 'ticket', id, title: 'payment errors', feature: 'flo', component: 'web', kind: 'fix', size: 'S', risk: 'normal', serves: [], depends_on: [], touches, done_when: ['no errors'] }, 0.1 * HR);
};

test('fix first, then priority, then the one ready longer: ready, moves, auto-start, idle-capacity and pool.json agree', () => {
  const P = orderProject('order');
  // ids run against the order, so the order is never the ids' (the log's times never go back, so the
  // ticket written an hour on comes last)
  // and the log's order (the p5 written first) runs against it too
  P.ticket('o-03-lo', 'lo', ['src/c.js']);
  P.ticket('o-02-hi', 'hi', ['src/b.js']);
  P.ticketAt(1, 'o-01-hi', 'hi', ['src/a.js']);
  incidentFix(P, 'o-04-fix', ['src/d.js']);
  const want = ['o-04-fix', 'o-02-hi', 'o-01-hi', 'o-03-lo'];
  const r = P.ready(2);
  assert.deepEqual(r.ready.map((x) => x.id), want);
  const text = P.raw(['ready'], { hours: 2 }).out.split('\n').map((l) => / (o-0\d-[a-z]+) /.exec(l)?.[1]).filter(Boolean);
  assert.deepEqual([...new Set(text)], want);
  assert.equal(autoStart(r).start, 'o-04-fix');
  const f = idle(P, 2);
  assert.match(f.suggestion, /make workers for: o-04-fix, o-02-hi, o-01-hi, o-03-lo/);
  assert.equal(pool(P), 4);
  // each its own move: start a worker (the order never refuses one)
  for (const id of want) assert.equal(P.move(id, 2).move, 'start-worker', id);
});

test('within one priority the older first, counted from its dependency\'s merge; waiting never lifts a ticket over better priority', () => {
  const P = orderProject('older', { hi: 1, lo: 3 });
  P.ticket('d-00-dep', 'lo', ['src/dep.js']);
  // written first, but ready only once its dependency merges, an hour on
  P.ticket('d-01-lo', 'lo', ['src/x.js'], { depends_on: ['d-00-dep'] });
  P.ticket('d-02-lo', 'lo', ['src/y.js']);
  P.land('d-00-dep', 1);
  assert.deepEqual(P.ready(2).ready.map((x) => x.id), ['d-02-lo', 'd-01-lo']);
  // a p1 written three days on still goes first, however long the p3s have waited
  P.ticketAt(72, 'd-03-hi', 'hi', ['src/z.js']);
  for (const hours of [73, 24 * 30]) {
    const r = P.ready(hours);
    assert.deepEqual(r.ready.map((x) => x.id), ['d-03-hi', 'd-02-lo', 'd-01-lo'], `${hours} hours on`);
    assert.ok(r.ready.every((x) => !('ready_days' in x)), 'no lift field');
    assert.equal(autoStart(r).start, 'd-03-hi');
    assert.match(idle(P, hours).suggestion, /make workers for: d-03-hi, d-02-lo, d-01-lo$/);
    for (const args of [['ready'], ['ready', '--plan-ahead']]) assert.doesNotMatch(P.raw(args, { hours }).out, /ready \d+ days?:|priority step/);
  }
});

test('no priority comes after every running goal\'s priority, older or not; a parked goal\'s worse priority counts for nothing', () => {
  const P = orderProject('none', { hi: 1, lo: 4, none: null, pk: 9 });
  P.ticket('n-01-none', 'none', ['src/a.js'], { kind: 'chore' });
  P.ticket('n-02-pk', 'pk', ['src/b.js']);
  P.F.owner(['goal', 'hold', P.G.pk, 'park', '--owner', '--reason', 'later']);
  P.ticketAt(30, 'n-03-lo', 'lo', ['src/c.js']);
  P.ticketAt(31, 'n-04-hi', 'hi', ['src/d.js']);
  const r = P.ready(32);
  assert.deepEqual(r.ready.map((x) => x.id), ['n-04-hi', 'n-03-lo', 'n-01-none']);
  assert.equal(r.ready.at(-1).priority, null);
  assert.equal(autoStart(r).start, 'n-04-hi');
  assert.match(idle(P, 32).suggestion, /make workers for: n-04-hi, n-03-lo, n-01-none$/);
});

test('a p4 held for days, then released, never goes ahead of a new p1', () => {
  const P = orderProject('held', { hi: 1, lo: 4 });
  P.ticket('h-01-lo', 'lo', ['src/a.js']);
  P.sup(['ticket', 'hold', 'h-01-lo', '--reason', 'waits on the vendor', '--for', 'external:the-vendor', '--until', new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)]);
  P.ticketAt(70, 'h-02-hi', 'hi', ['src/b.js']);
  assert.deepEqual(P.ready(71).ready.map((x) => x.id), ['h-02-hi'], 'held: not ready');
  const rel = P.raw(['ticket', 'release', 'h-01-lo'], { hours: 72 });
  assert.equal(rel.status, 0, rel.err);
  const r = P.ready(73);
  assert.deepEqual(r.ready.map((x) => x.id), ['h-02-hi', 'h-01-lo']);
  assert.equal(autoStart(r).start, 'h-02-hi');
  assert.match(idle(P, 73).suggestion, /make workers for: h-02-hi, h-01-lo$/);
});

test('a low-priority goal paused for days, then resumed, never goes ahead of the p1 work', () => {
  const P = orderProject('paused', { hi: 1, lo: 4 });
  P.ticket('p-01-lo', 'lo', ['src/a.js']);
  P.F.owner(['goal', 'hold', P.G.lo, 'park', '--owner', '--reason', 'later']);
  P.ticketAt(70, 'p-02-hi', 'hi', ['src/b.js']);
  assert.deepEqual(P.ready(71).ready.map((x) => x.id), ['p-02-hi'], 'paused: not ready');
  const run = P.raw(['goal', 'hold', P.G.lo, 'run', '--owner'], { hours: 72, role: {} });
  assert.equal(run.status, 0, run.err);
  const r = P.ready(73);
  assert.deepEqual(r.ready.map((x) => x.id), ['p-02-hi', 'p-01-lo']);
  assert.equal(autoStart(r).start, 'p-02-hi');
  assert.match(idle(P, 73).suggestion, /make workers for: p-02-hi, p-01-lo$/);
});

test('a ticket that can\'t start holds no other back: its component at its cap, or its touches on running work', () => {
  const P = orderProject('cap');
  P.settings({ max_active_per_component: 1 });
  P.ticket('m-01-run', 'lo', ['src/z.js'], { component: 'api' });
  P.ticket('m-02-hi', 'hi', ['src/x.js'], { component: 'api' });
  P.ticket('m-03-lo', 'lo', ['src/y.js'], { component: 'web' });
  P.ticket('m-04-hi', 'hi', ['src/z.js'], { component: 'web' });
  P.run('m-01-run');
  const r = P.ready();
  // ready keeps its order and marks what can't start; the ones that can start go
  assert.deepEqual(r.ready.map((x) => x.id), ['m-02-hi', 'm-04-hi', 'm-03-lo']);
  assert.deepEqual(r.ready.find((x) => x.id === 'm-04-hi').overlaps_active, ['m-01-run']);
  assert.equal(autoStart(r).start, 'm-03-lo');
  assert.equal(P.move('m-03-lo').move, 'start-worker');
  assert.equal(P.move('m-02-hi').words, 'Waits for a worker slot');
  const f = idle(P);
  assert.match(f.suggestion, /make workers for: m-03-lo$/);
  assert.equal(pool(P), 1);
});

test('a goal\'s lead move, when all its ready tickets wait for a worker slot, is the first in ready\'s order (G16)', async (t) => {
  const P = project('go-lead', { max_active_tickets: 1, next_move_owed_minutes: 0 });
  const hi = readyGoal(P, 'Hi', 'fhi');
  const lo = readyGoal(P, 'Lo', 'flo');
  addTicket(P, 'q-00-dep', 'flo');
  // written first, ready only once its dependency merges, after q-02 was written
  addTicket(P, 'q-01-a', 'flo', { depends_on: ['q-00-dep'] });
  addTicket(P, 'q-02-b', 'flo');
  P.merge('q-00-dep');
  // the fleet at its cap: a running worker of the other goal
  addTicket(P, 'q-03-run', 'fhi');
  phase(P, 'q-03-run', 'build');
  for (const id of ['q-01-a', 'q-02-b']) assert.equal(ticketMove(P, id).move, 'waits-for-slot', id);
  await t.test('one priority: the one ready longer leads, not the one written first', () => {
    assert.equal(goalMove(P, lo).via, 'ticket:q-02-b');
  });
  await t.test('one a p1 goal waits on: it leads, though ready later', () => {
    addTicket(P, 'q-04-hi', 'fhi', { depends_on: ['q-01-a'] });
    assert.equal(goalMove(P, lo).via, 'ticket:q-01-a');
    assert.ok(hi);
  });
});
