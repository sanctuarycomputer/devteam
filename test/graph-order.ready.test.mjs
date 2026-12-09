// The order of ready tickets (graph-order): incident fixes first, then goal priority (no priority one
// step below the worst live goal's), each whole day ready lifting a ticket one step, then the one ready
// longer. Advisory: it decides which ready ticket starts first and never refuses one; ready, ready
// --json, auto-start's pick, idle-capacity and pool.json all read it. Through the
// real CLI, with the clock moved forward (never slept).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { orderProject, autoStart } from './lib/graph-order.mjs';

const HR = 3600000;
const pool = (P) => JSON.parse(fs.readFileSync(path.join(P.F.old, 'docs/devteam/run/cache/pool.json'), 'utf8')).ready;
const idle = (P, hours) => { const m = P.metrics(hours); const f = m.findings.find((x) => x.kind === 'idle-capacity' && /ready$/.test(x.subject)); assert.ok(f, `idle-capacity is raised: ${m.findings.map((x) => x.kind).join(', ')}`); return f; };
// an open incident and its fix ticket, as the kit would have written them
const incidentFix = (P, id, touches) => {
  const at = (ago, pfx, by) => `${pfx}-${new Date(Date.now() - ago).toISOString().slice(0, 23).replace(/[-:]/g, '').replace('T', '-').replace('.', '')}-${by}`;
  const hand = (by, o, ago) => P.F.hand(by, { id: o.type === 'ticket' ? o.id : at(ago, { problem: 'p', knowledge: 'k', decision: 'd' }[o.type], by), ...o }, ago);
  const inc = hand('supervisor', { type: 'problem', title: 'payment errors', severity: 3, realized: true, status: 'open', threatens: [], refs: [], fingerprints: ['web:log:L1'], sensor: 'web' }, 0.9 * HR);
  const rule = hand('owner', { type: 'knowledge', kind: 'preference', statement: 'fix payment errors without asking', scope: 'class:incident-fix', status: 'accepted', evidence: [] }, 0.95 * HR);
  hand('supervisor', { type: 'decision', class: 'incident-fix', scope: 'sev:high', what: 'fix the payment errors', authority: 'standing-rule', approved_by: rule, refs: [inc, id] }, 0.98 * HR);
  hand('supervisor', { type: 'ticket', id, title: 'payment errors', feature: 'f-lo', component: 'web', kind: 'fix', size: 'S', risk: 'normal', serves: [], depends_on: [], touches, done_when: ['no errors'] }, 0.1 * HR);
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

test('each whole day ready lifts a ticket one priority step: a p3 ready two days goes ahead of a new p1', async (t) => {
  const P = orderProject('lift', { hi: 1, lo: 3 });
  P.ticket('l-02-lo', 'lo', ['src/a.js']);
  P.ticketAt(40, 'l-01-hi', 'hi', ['src/b.js']);
  await t.test('one day: up one step, still behind the p1', () => {
    const r = P.ready(41);
    assert.deepEqual(r.ready.map((x) => x.id), ['l-01-hi', 'l-02-lo']);
    assert.equal(r.ready[1].ready_days, 1);
    assert.equal(r.ready[0].ready_days, undefined);
    assert.match(P.raw(['ready'], { hours: 41 }).out, /l-02-lo .*\(ready 1 day: up 1 priority step\)/);
    assert.equal(autoStart(r).start, 'l-01-hi');
  });
  await t.test('two days: level with the p1 and ready longer, so first everywhere', () => {
    const r = P.ready(48.5);
    assert.deepEqual(r.ready.map((x) => x.id), ['l-02-lo', 'l-01-hi']);
    assert.equal(autoStart(r).start, 'l-02-lo');
    const f = idle(P, 48.5);
    assert.match(f.suggestion, /make workers for: l-02-lo, l-01-hi/);
  });
  await t.test('a fix still goes first, whatever the lift', () => {
    incidentFix(P, 'l-03-fix', ['src/c.js']);
    assert.equal(P.ready(200).ready[0].id, 'l-03-fix');
  });
  await t.test('it counts from when the ticket became ready: its dependency\'s merge', () => {
    const Q = orderProject('lift-dep', { hi: 1, lo: 3 });
    Q.ticket('d-00-dep', 'lo', ['src/dep.js']);
    Q.ticket('d-01-lo', 'lo', ['src/x.js'], { depends_on: ['d-00-dep'] });
    Q.land('d-00-dep', 30);
    assert.equal(Q.row('d-01-lo', 53).ready_days, undefined, '23 hours since its dependency merged');
    assert.equal(Q.row('d-01-lo', 55).ready_days, 1);
  });
});

test('no priority counts one step below the worst live goal\'s, and is lifted like the rest', async (t) => {
  const P = orderProject('none', { hi: 1, none: null });
  P.ticket('n-02-none', 'none', ['src/c.js'], { kind: 'chore' });
  P.ticketAt(20, 'n-01-hi', 'hi', ['src/a.js']);
  await t.test('under a day: behind the p1', () => {
    const r = P.ready(23);
    assert.equal(r.ready.find((x) => x.id === 'n-02-none').priority, null);
    assert.deepEqual(r.ready.map((x) => x.id), ['n-01-hi', 'n-02-none']);
  });
  await t.test('a whole day: level with the p1 and ready longer, so first, and auto-start picks it', () => {
    const r = P.ready(25);
    assert.deepEqual(r.ready.map((x) => x.id), ['n-02-none', 'n-01-hi']);
    assert.equal(autoStart(r).start, 'n-02-none');
  });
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
