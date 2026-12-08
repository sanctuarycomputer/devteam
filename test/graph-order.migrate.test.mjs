// graph --order lists every open edge with its kind and prints the migration it would apply, writing
// nothing; graph --order --apply (the supervisor's alone, never during a landing) removes only the
// ordering-only edges that are safe (across features, a shared footprint, no contract or added part,
// added after planning or onto a ticket planned later) in one logged act, and lists the planning-time
// ones for the supervisor to check. Same-feature, contract and added-part edges are never touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderProject } from './lib/graph-order.mjs';

test('graph --order reads, --apply removes only safe ordering edges in one act', async (t) => {
  const P = orderProject('migrate');
  const dep = (id, deps) => P.sup(['ticket', 'set', id, '--json', JSON.stringify({ depends_on: deps })]);
  // order: across features, a shared footprint, added later by a set line
  P.ticket('m-01-order', 'lo', ['src/x.js']);
  P.ticket('m-02-hi', 'hi', ['src/x.js']);
  dep('m-01-order', ['m-02-hi']);
  // order: the dependency was planned after the dependent (an edge onto a later ticket)
  P.ticket('m-03-early', 'hi', ['src/y.js']);
  P.ticket('m-04-later', 'lo', ['src/y.js']);
  dep('m-03-early', ['m-04-later']);
  // check: across features, a shared footprint, on the dependent's first line when the other existed
  P.ticket('m-05-base', 'hi', ['src/z.js']);
  P.ticket('m-06-planned', 'lo', ['src/z.js'], { depends_on: ['m-05-base'] });
  // kept: the same feature
  P.ticket('m-07-same', 'lo', ['src/w.js']);
  P.ticket('m-08-same', 'lo', ['src/w.js']);
  dep('m-08-same', ['m-07-same']);
  // kept: a contract ticket
  P.ticket('m-09-contract', 'hi', ['src/api.js'], { kind: 'contract' });
  P.ticket('m-10-consumer', 'lo', ['src/api.js']);
  dep('m-10-consumer', ['m-09-contract']);
  // kept: a part the dependency adds and the dependent names
  P.ticket('m-11-adds', 'hi', ['src/v.js#+helper']);
  P.ticket('m-12-uses', 'lo', ['src/v.js#helper']);
  dep('m-12-uses', ['m-11-adds']);
  // kept: no shared footprint
  P.ticket('m-13-needs', 'lo', ['src/u.js']);
  P.ticket('m-14-gives', 'hi', ['lib/t.js']);
  dep('m-13-needs', ['m-14-gives']);
  // kept: an ordering edge whose dependency is running (running work is never reordered)
  P.ticket('m-15-after', 'lo', ['src/q.js']);
  P.ticket('m-16-running', 'hi', ['src/q.js']);
  dep('m-15-after', ['m-16-running']);
  P.run('m-16-running');
  const kinds = () => { const r = P.raw(['graph', '--order', '--json']); assert.equal(r.status, 0, r.err); return JSON.parse(r.out); };
  await t.test('graph --order: each edge\'s kind, the diff it would apply, and nothing written', () => {
    const before = P.logBytes();
    const o = kinds();
    const kindOf = (from, to) => o.edges.find((e) => e.from === from && e.to === to)?.kind;
    assert.equal(kindOf('m-01-order', 'm-02-hi'), 'order');
    assert.equal(kindOf('m-03-early', 'm-04-later'), 'order');
    assert.equal(kindOf('m-06-planned', 'm-05-base'), 'check');
    assert.equal(kindOf('m-08-same', 'm-07-same'), 'same-feature');
    assert.equal(kindOf('m-10-consumer', 'm-09-contract'), 'real');
    assert.equal(kindOf('m-12-uses', 'm-11-adds'), 'real');
    assert.equal(kindOf('m-13-needs', 'm-14-gives'), 'no-shared-footprint');
    assert.equal(kindOf('m-15-after', 'm-16-running'), 'running');
    assert.deepEqual(o.remove.map((x) => [x.id, x.depends_on, x.after]).sort(), [['m-01-order', ['m-02-hi'], []], ['m-03-early', ['m-04-later'], []]]);
    assert.deepEqual(o.check.map((e) => `${e.from}>${e.to}`), ['m-06-planned>m-05-base']);
    const text = P.raw(['graph', '--order']).out;
    assert.match(text, /^- m-01-order depends_on: m-02-hi -> \(none\)$/m);
    assert.match(text, /^check m-06-planned on m-05-base: .*src\/z\.js.*added at planning/m);
    assert.match(text, /graph --order --apply/);
    assert.equal(P.logBytes(), before, 'graph --order writes nothing');
  });
  await t.test('--apply is the supervisor\'s alone, and never during a landing', () => {
    const op = P.raw(['graph', '--order', '--apply'], { role: { DEVTEAM_ROLE: 'operator' } });
    assert.notEqual(op.status, 0);
    P.run('m-14-gives', 'merging');
    const landing = P.raw(['graph', '--order', '--apply']);
    assert.notEqual(landing.status, 0);
    assert.match(landing.err, /m-14-gives is landing/);
  });
  await t.test('--apply as the supervisor: the safe edges go in one act; the rest stay', () => {
    P.phase('m-14-gives', 'merging', 'awaiting-word');
    const acts = () => P.lines().filter((l) => l.type === 'act').length;
    const a0 = acts();
    // applied 30 hours after the tickets were made: their turn's clock starts at the apply, not at their making
    const r = P.raw(['graph', '--order', '--apply'], { hours: 30 });
    assert.equal(r.status, 0, r.err);
    assert.equal(acts(), a0 + 1, 'one act');
    const act = P.lines().filter((l) => l.type === 'act').pop();
    assert.equal(act.class, 'replan-within-feature');
    assert.deepEqual([...act.refs].sort(), ['m-01-order', 'm-03-early']);
    const deps = (id) => JSON.parse(P.raw(['ticket', 'show', id], { hours: 31 }).out).depends_on;
    assert.deepEqual(deps('m-01-order'), []);
    assert.deepEqual(deps('m-03-early'), []);
    assert.deepEqual(deps('m-06-planned'), ['m-05-base'], 'planning-time: listed, not removed');
    assert.deepEqual(deps('m-08-same'), ['m-07-same']);
    assert.deepEqual(deps('m-10-consumer'), ['m-09-contract']);
    assert.deepEqual(deps('m-12-uses'), ['m-11-adds']);
    assert.deepEqual(deps('m-13-needs'), ['m-14-gives']);
    assert.deepEqual(deps('m-15-after'), ['m-16-running'], 'a running end: kept');
    const o = JSON.parse(P.raw(['graph', '--order', '--json'], { hours: 31 }).out);
    assert.deepEqual(o.remove, [], 'nothing left to remove');
    // the two that shared src/x.js now take turns: the higher-priority one goes first
    const lo = P.row('m-01-order', 31);
    assert.deepEqual(lo.waits_turn, { behind: 'm-02-hi', parts: ['src/x.js'] });
    assert.equal(lo.turn_aged, undefined, 'it waited on the edge until the apply, an hour ago');
    assert.equal(P.row('m-01-order', 55).turn_aged, true, '24 hours after the apply');
  });
});
