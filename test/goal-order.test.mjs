// The goal order in one step (planning.md §1, priority is the owner's): the owner's goal order, one
// goal-change question that proposes a whole order and the supervisor's goal order --approved that
// applies exactly it, the fold that holds a supervisor's order line to that answer, the channels
// that may post an order, and the one-goal goal-change path left as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { firstId, goals, lines, prio, prios, SUP } from './lib/kit-1202-goal-order.mjs';
import { fleetFixture, json, kit, line } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('the owner orders goals in one step: 1..n on the named ones, the rest after in their own order', () => {
  const F = fleetFixture('goal-order-owner');
  const { old, ok, run } = F;
  try {
    const [A, B, C, D] = goals(F, ['Alpha', 'Bravo', 'Charlie', 'Delta']);
    const M = goals(F, ['Met one'])[0];
    ok(old, ['goal', 'status', M, 'met', '--force']);
    const L = goals(F, ['Let go one'])[0];
    ok(old, ['goal', 'decide', L, 'let-go']);
    const before = lines(F).length;
    const callsBefore = json(ok(old, ['dashboard-data'])).ooda.learning_totals.calls;

    const out = ok(old, ['goal', 'order', C, A]);
    assert.match(out, new RegExp(`1 ${C}.*\\n.*2 ${A}`, 's'), 'it prints the new order');
    assert.deepEqual(prios(F, [C, A, B, D]), [1, 2, 3, 4], 'named first, the rest after in their own order');
    const added = lines(F).slice(before);
    const goalLines = added.filter((l) => l.type === 'goal');
    // one line per named goal (C, A) and one for B, which moved from 2 to 3; D stays 4 and gets none
    assert.deepEqual(goalLines.map((l) => [l.id, l.priority]), [[C, 1], [A, 2], [B, 3]]);
    assert.ok(goalLines.every((l) => l.by === 'owner' && Object.keys(l).every((k) => ['v', 'id', 'type', 'op', 'at', 'by', 'channel', 'priority'].includes(k))), 'priority and nothing else');
    const acts = added.filter((l) => l.type === 'act');
    assert.equal(acts.length, 1, 'one act');
    assert.equal(acts[0].class, 'goal-order', "the owner's own record class");
    assert.equal(acts[0].by, 'owner');
    assert.deepEqual(acts[0].refs, [C, A, B]);
    assert.equal(added.length, 4, 'nothing else written');

    // the owner's goal-order act is a record, never a call: not in the act feed, the calls, trust,
    // nor correctable; and only the owner writes that class
    const X = acts[0].id;
    const d = json(ok(old, ['dashboard-data']));
    assert.equal(d.ooda.learning_totals.calls, callsBefore, 'the calls total leaves it out');
    assert.ok(!d.ooda.acts.some((a) => a.id === X), 'not in the act feed');
    assert.ok(!d.ooda.decisions.some((r) => r.id === X || (r.refs ?? []).includes(X) || (r.acts ?? []).includes(X)), 'nor among the calls');
    assert.ok(!JSON.stringify(json(ok(old, ['trust', '--json']))).includes(X), 'nor in trust');
    assert.match(run(old, ['correct', X, '--reason', 'no']).err, new RegExp(`${X} is the owner's own record \\(goal-order\\), not a call`));
    const supAct = run(old, ['act', '--class', 'goal-order', '--what', 'put the goals in order', '--refs', A], SUP);
    assert.notEqual(supAct.status, 0);
    assert.match(supAct.err, /goal-order is the owner's/);
    const wat = new Date().toISOString();
    const wid = `a-${wat.slice(0, 10).replace(/-/g, '')}-${wat.slice(11, 23).replace(/[:.]/g, '')}-kit-1`;
    const wfile = path.join(old, 'docs/devteam/run/log', 'kit-1.jsonl');
    fs.writeFileSync(wfile, line({ id: wid, type: 'act', op: 'new', at: wat, by: 'kit-1', class: 'goal-order', what: 'put the goals in order', refs: [A] }));
    // a worker writes no act at all, so not this one either
    const wc = run(old, ['log-check']);
    assert.equal(wc.status, 1, "a worker's goal-order act fails log-check");
    assert.match(wc.out + wc.err, /ticket may not create act lines|goal-order is the owner's/);
    fs.rmSync(wfile);

    // a met or let-go goal named is refused with its status, and nothing is written
    const n = lines(F).length;
    const met = run(old, ['goal', 'order', A, M]);
    assert.equal(met.status, 1);
    assert.match(met.err, new RegExp(`${M} is met`));
    const gone = run(old, ['goal', 'order', L, A]);
    assert.equal(gone.status, 1);
    assert.match(gone.err, new RegExp(`${L} is let go`));
    assert.match(run(old, ['goal', 'order', A, A]).err, /more than once/);
    assert.match(run(old, ['goal', 'order', A, 'g-20990101-000000000-nobody']).err, /no goal g-20990101-000000000-nobody/);
    assert.match(run(old, ['goal', 'order']).err, /usage: goal order/);
    assert.equal(lines(F).length, n, 'a refused order writes nothing');
    assert.deepEqual(prios(F, [C, A, B, D]), [1, 2, 3, 4]);

    // naming every live goal leaves none to move after them
    ok(old, ['goal', 'order', D, C, B, A]);
    assert.deepEqual(prios(F, [D, C, B, A]), [1, 2, 3, 4]);

    // the supervisor never orders goals on its own word
    const sup = run(old, ['goal', 'order', A, B], SUP);
    assert.equal(sup.status, 1);
    assert.match(sup.err, /goal-change --order/);
    assert.deepEqual(prios(F, [D, C, B, A]), [1, 2, 3, 4]);
  } finally { F.done(); }
});

test('the goals left out: ties keep the order they were made in, a goal with no priority keeps none, Upkeep has no place', () => {
  const F = fleetFixture('goal-order-rest');
  const { old, ok, run } = F;
  try {
    const O = ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from'], SUP).split('\n')[0].trim();
    const mk = (title, p) => firstId(ok(old, ['goal', 'add', '--title', title, ...(p ? ['--priority', String(p)] : []), '--from', O], SUP));
    const A = mk('Alpha', 1);
    const T1 = mk('Tie first', 2);
    const T2 = mk('Tie second', 2);
    const N = mk('No priority');
    const Z = mk('Zulu', 3);
    ok(old, ['goal', 'order', Z, A]);
    assert.deepEqual(prios(F, [Z, A, T1, T2]), [1, 2, 3, 4], 'the tie by when each was made');
    assert.equal(prio(F, N), undefined, 'a goal with no priority is given none');
    ok(old, ['goal', 'hold', 'upkeep', 'run', '--owner']); // makes Upkeep's line
    const U = json(ok(old, ['goal', 'show', 'upkeep'])).id;
    assert.match(U, /^g-/);
    const r = run(old, ['goal', 'order', U, A]);
    assert.equal(r.status, 1);
    assert.match(r.err, /Upkeep has no place in the goal order/);
  } finally { F.done(); }
});

test("today's one-goal goal-change path is unchanged", () => {
  const F = fleetFixture('goal-order-one');
  const { old, ok, run } = F;
  try {
    const [, , C, D] = goals(F, ['Alpha', 'Bravo', 'Charlie', 'Delta']);
    const Q = firstId(ok(old, ['ask', '--class', 'goal-change', '--goal', D, '--change', '{"priority":9}', '--question', 'Move Delta to 9?', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1'], SUP));
    assert.ok(!('order' in json(ok(old, ['questions', '--id', Q, '--json']))[0]), 'no order key on a one-goal question: views print what they printed before (G1)');
    assert.match(run(old, ['goal', 'set', D, '--approved', Q], SUP).err, /is not answered by the owner/);
    ok(old, ['answer', Q, 'Yes']);
    assert.match(run(old, ['goal', 'set', C, '--approved', Q], SUP).err, new RegExp(`${Q} is about ${D}, not ${C}`));
    assert.match(run(old, ['goal', 'order', '--approved', Q], SUP).err, /proposes no order/, 'an order applies only an order question');
    ok(old, ['goal', 'set', D, '--approved', Q], SUP);
    assert.equal(prio(F, D), 9);
    assert.match(run(old, ['goal', 'set', D, '--approved', Q], SUP).err, /already authorised a change/);
    assert.match(run(old, ['goal', 'set', D, '--priority', '3'], SUP).err, /only the owner changes it now/);
  } finally { F.done(); }
});

test("supervisor.md's goal-change row asks one --order question to reorder several goals", () => {
  const md = cliRead(fs.readFileSync, fs, path.join(kit, 'process', 'supervisor.md'), 'utf8');
  const row = md.split('\n').find((l) => l.startsWith('| `owner-decision`, `--class goal-change`'));
  assert.ok(row, 'the goal-change row');
  assert.match(row, /--order/);
  assert.match(row, /goal order --approved/);
  assert.match(row, /carries no `--goal`/);
  assert.match(row, /Never one question per goal/);
});
