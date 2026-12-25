// Goal order: one goal-change question proposes a whole order, and goal order --approved applies exactly it
// (in two parts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { firstId, lines, prio, prios, questionSetup, SUP, supLog } from './lib/kit-1202-goal-order.mjs';
import { fleetFixture, json, line } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('one goal-change question proposes a whole order, and goal order --approved applies exactly it (1 of 2: the question, its refusals and its one use)', () => {
  const F = fleetFixture('goal-order-question-1');
  const { old, ok, run } = F;
  try {
    const { A, B, C, D, M, ask, asked } = questionSetup(F);

    // the question: one, with its order, about no one goal
    const Q = asked([D, C, A]);
    const qv = json(ok(old, ['questions', '--id', Q, '--json']))[0];
    assert.deepEqual(qv.order, [D, C, A]);
    assert.equal(qv.goal, null);
    assert.equal(qv.class, 'goal-change');
    assert.equal(qv.change, null, "no 'Approving sets on <goal>' card for a question about no goal");
    assert.match(qv.context, new RegExp(`The order proposed:\\n1\\. Delta \\(${D}\\)\\n2\\. Charlie \\(${C}\\)\\n3\\. Alpha \\(${A}\\)\\nGoals left out keep their order after these\\.`), 'the order in words, in what the owner reads and the hash covers');
    assert.match(qv.context, /^You said Delta first\./, "the supervisor's own context first");
    assert.match(ask([D, C], ['--goal', D]).err, /--order .*no --goal/);
    assert.match(ask([D, C], ['--change', '{"priority":1}']).err, /--order .*no --change|--change belongs/);
    assert.match(run(old, ['ask', '--class', 'priority-change', '--question', 'Order?', '--order', JSON.stringify([D, C]), '--recommendation', 'Yes', '--stake', '1', '--urgency', '1'], SUP).err, /--order belongs on a goal-change question/);
    assert.match(ask([D]).err, /at least two goals/);
    assert.match(ask([D, M]).err, new RegExp(`${M} is met`));
    assert.match(ask([D, D]).err, /more than once/);

    // not answered yet, then answered with something other than the recommendation: refused
    assert.match(run(old, ['goal', 'order', '--approved', Q], SUP).err, /not answered by the owner/);
    ok(old, ['answer', Q, 'No, Alpha first']);
    const no = run(old, ['goal', 'order', '--approved', Q], SUP);
    assert.equal(no.status, 1);
    assert.match(no.err, /not its recommendation/);
    assert.deepEqual(prios(F, [A, B, C, D]), [1, 2, 3, 4], 'nothing applied');

    // answered with its recommendation: exactly that order, the rest after
    const Q2 = asked([D, C, A]);
    ok(old, ['answer', Q2, 'Yes, this order']);
    // an order other than the one proposed is refused; none given, or the same, applies it
    assert.match(run(old, ['goal', 'order', C, D, A, '--approved', Q2], SUP).err, /not the order .* proposed/);
    assert.match(run(old, ['goal', 'order', D, C, '--approved', Q2], SUP).err, /not the order .* proposed/);
    const before = lines(F).length;
    ok(old, ['goal', 'order', D, C, A, '--approved', Q2], SUP);
    assert.deepEqual(prios(F, [D, C, A, B]), [1, 2, 3, 4]);
    // a goal added later, at the top, doesn't undo the applied order on a later read
    const E = firstId(ok(old, ['goal', 'add', '--title', 'Echo', '--priority', '1', '--from', A], SUP));
    assert.deepEqual(prios(F, [D, C, A, B]), [1, 2, 3, 4], 'the order stays as applied');
    assert.equal(prio(F, E), 1);
    const added = lines(F).slice(before).filter((l) => l.id !== E);
    assert.deepEqual(added.filter((l) => l.type === 'goal').map((l) => [l.id, l.priority, l.approved]), [[D, 1, Q2], [C, 2, Q2], [A, 3, Q2], [B, 4, Q2]]);
    const acts = added.filter((l) => l.type === 'act');
    assert.equal(acts.length, 1);
    assert.equal(acts[0].class, 'goal-change');
    assert.equal(acts[0].approved_by, Q2);
    // a second use of the same answer is refused
    assert.match(run(old, ['goal', 'order', '--approved', Q2], SUP).err, new RegExp(`${Q2} already authorised`));
    assert.match(run(old, ['goal', 'set', D, '--approved', Q2], SUP).err, /about no goal|not D|is about/, "goal set doesn't take an order's answer");
  } finally { F.done(); }
});

test("one goal-change question proposes a whole order, and goal order --approved applies exactly it (2 of 2: the fold, the owner's rank, an older reader)", () => {
  const F = fleetFixture('goal-order-question-2');
  const { old, ok, run } = F;
  try {
    const { A, B, C, D, asked } = questionSetup(F);

    // the fold holds a supervisor's line to the answer: a wrong priority, another field, a second
    // set of the same goal, or a goal the order doesn't name at a place inside it, counts for nothing
    // the owner's own order first, then an order they approve: it applies (the owner's answer, the owner's rank)
    ok(old, ['goal', 'order', A, B, C, D]);
    const QR = asked([C, D]);
    ok(old, ['answer', QR, 'Yes, this order']);
    ok(old, ['goal', 'order', '--approved', QR], SUP);
    assert.deepEqual(prios(F, [C, D, A, B]), [1, 2, 3, 4], 'an approved order moves goals the owner ordered before');

    const Q3 = asked([B, A]);
    ok(old, ['answer', Q3, 'Yes, this order']);
    const at = new Date().toISOString();
    fs.appendFileSync(supLog(F), [
      line({ id: B, type: 'goal', op: 'set', at, by: 'supervisor', priority: 7, approved: Q3 }),
      line({ id: A, type: 'goal', op: 'set', at, by: 'supervisor', priority: 2, title: 'Renamed', approved: Q3 }),
      line({ id: D, type: 'goal', op: 'set', at, by: 'supervisor', priority: 9, approved: Q3 }),
    ].join(''));
    assert.deepEqual(prios(F, [C, D, A, B]), [1, 2, 3, 4], 'none of the hand-written lines count: D, left out, belongs at 4');
    assert.equal(json(ok(old, ['goal', 'show', A, '--json'])).title, 'Alpha');
    const at2 = new Date().toISOString();
    fs.appendFileSync(supLog(F), [
      line({ id: B, type: 'goal', op: 'set', at: at2, by: 'supervisor', priority: 1, approved: Q3 }),
      line({ id: B, type: 'goal', op: 'set', at: at2, by: 'supervisor', priority: 2, approved: Q3 }),
    ].join(''));
    assert.equal(prio(F, B), 1, 'the first set under the answer counts, a second of the same goal does not');
    // once means once, even at the right value: after the owner moves B, Q3's line for B again is nothing
    ok(old, ['goal', 'set', B, '--priority', '5', '--owner']);
    const at4 = new Date().toISOString();
    fs.appendFileSync(supLog(F), line({ id: B, type: 'goal', op: 'set', at: at4, by: 'supervisor', priority: 1, approved: Q3 }));
    assert.equal(prio(F, B), 5, "a second set of B under Q3, at B's place in it, still counts for nothing");
    ok(old, ['goal', 'order', B, A, C, D]);

    // lines under an order question still open, or answered otherwise, count for nothing
    const QO = asked([D, C]);
    const QN = asked([C, D]);
    ok(old, ['answer', QN, 'No']);
    const at5 = new Date().toISOString();
    fs.appendFileSync(supLog(F), [
      line({ id: D, type: 'goal', op: 'set', at: at5, by: 'supervisor', priority: 1, approved: QO }),
      line({ id: C, type: 'goal', op: 'set', at: at5, by: 'supervisor', priority: 1, approved: QN }),
    ].join(''));
    assert.deepEqual(prios(F, [B, A, C, D]), [1, 2, 3, 4], 'an open or declined order approves nothing');

    // an order's owner rank is its priority's alone: a one-goal answer after it is still used once
    const one = (title) => { const q = firstId(ok(old, ['ask', '--class', 'goal-change', '--goal', C, '--change', JSON.stringify({ title }), '--question', `Rename Charlie to ${title}?`, '--recommendation', 'Yes', '--stake', '1', '--urgency', '1'], SUP)); ok(old, ['answer', q, 'Yes']); ok(old, ['goal', 'set', C, '--approved', q], SUP); return q; };
    const Q1 = one('Xray');
    one('Yankee');
    assert.match(run(old, ['goal', 'set', C, '--approved', Q1], SUP).err, new RegExp(`${Q1} already authorised a change`));
    assert.equal(json(ok(old, ['goal', 'show', C])).title, 'Yankee', 'the later answer stands');

    // a goal named in an approved order that is met before it is applied: refused with its status
    const QM = asked([A, D]);
    ok(old, ['answer', QM, 'Yes, this order']);
    ok(old, ['goal', 'status', A, 'met', '--force']);
    const gone = run(old, ['goal', 'order', '--approved', QM], SUP);
    assert.equal(gone.status, 1);
    assert.match(gone.err, new RegExp(`${A} is met`));

    // the schema: change.order is unique goal ids, two or more; a line otherwise fails log-check
    const at3 = new Date().toISOString();
    const qline = (id, order) => line({ id, type: 'question', op: 'new', at: at3, by: 'supervisor', kind: 'owner-decision', class: 'goal-change', question: 'Order?', recommendation: 'Yes', change: { order } });
    const clean = cliRead(fs.readFileSync, fs, supLog(F), 'utf8');
    for (const bad of [[A, A], 'not a list', [A], [1, 2]]) {
      fs.writeFileSync(supLog(F), clean + qline(`q-20991231-000000000-supervisor`, bad));
      assert.equal(run(old, ['log-check']).status, 1, `order ${JSON.stringify(bad)} fails log-check`);
    }
    fs.writeFileSync(supLog(F), clean);
    assert.equal(run(old, ['log-check']).status, 0, run(old, ['log-check']).out);
    // an older reader: a schema without the field sets it aside and still passes the log
    const sf = path.join(old, 'docs/devteam/schema/log.schema.json');
    const schema = JSON.parse(cliRead(fs.readFileSync, fs, sf, 'utf8'));
    delete schema.$defs.types.question.properties.change.properties; // main's: change is any object
    fs.writeFileSync(sf, JSON.stringify(schema, null, 2));
    const older = run(old, ['log-check']);
    assert.equal(older.status, 0, older.err || older.out);
    assert.doesNotMatch(older.out, /^fail:/m);
    assert.equal(json(ok(old, ['questions', '--id', Q3, '--json']))[0].status, 'answered', 'the answered order question still reads as answered');
  } finally { F.done(); }
});
