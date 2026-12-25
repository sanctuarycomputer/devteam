// Detail questions (ask --detail), PR #961 round 24 (final AT F2, and its minor): a detail question's new answer from
// a thread turn keeps the planner-asks-1 turn rules (#830's fix 19). A turn the owner sent with an open planner
// question's answering chip is kept for that answer; once that question is recorded the turn is free; one turn is the
// source of one decision at most, the new answer counted; and metrics reads a hand-written line by the same rules.
// A planner can't ask a detail question. The fixture is test/lib/planner-asks-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PLANNER, FEAT, fixture } from './lib/planner-asks-fixture.mjs';
import { multiFixture } from './lib/kit.mjs';
import { asked } from './lib/detail-round15.mjs';
import { seenIn } from './lib/detail-seen.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('detail questions, round 24 (AT F2): "Yearly first" sent with q1\'s chip is kept for q1, then free; one decision a turn', () => {
  const F = fixture('detail-round24-turns');
  try {
    const T = F.start(`planner:${FEAT}`, 'Keep it to two tiers');
    const q1 = F.pask('Monthly or yearly billing?');
    assert.equal(q1.status, 0, q1.err);
    const Q1 = q1.out.split('\n')[0];
    // the minor: a planner can't ask a detail question
    const DETAIL = ['--detail', '--ticket', 'web-01-price', '--question', 'Should the toggle list "Monthly" or "Yearly" first?', '--recommendation', 'Monthly', '--options', 'Monthly', 'Yearly', '--stake', '1', '--urgency', '1'];
    const byPlanner = F.run(F.old, ['ask', '--kind', 'clarification', ...DETAIL], PLANNER);
    assert.notEqual(byPlanner.status, 0, 'a planner asking --detail is refused');
    assert.match(byPlanner.err, /ask: the supervisor does this/, 'refused by ask itself, before the log would refuse its line');
    assert.doesNotMatch(byPlanner.err, /log line refused/);
    const qd = F.sup(['ask', ...DETAIL]).split('\n')[0];
    F.owner(['answer', qd, '--choice', 'Monthly']);
    F.sup(['thread', 'reply', T, 'And on the toggle question: which first?', '--refs', `question:${qd}`, '--no-ask', 'it names the detail question already asked']);
    const U = F.say(T, 'Yearly first');
    assert.equal(F.lineOf(U).planner_named, Q1, "sent with q1's chip");
    const fails = (args, re) => { const r = F.run(F.old, args, F.SUP); assert.notEqual(r.status, 0, args.join(' ')); assert.match(r.err, re); };
    fails(['answer', qd, 'Yearly', '--from-turn', U], new RegExp(`the owner sent ${U} with the answering chip for ${Q1}, which is still open, so the turn is kept for ${Q1}`));
    // q1 recorded from another turn: U is free, and recorded as the detail question's new answer
    const U1 = F.say(T, 'Monthly billing');
    F.sup(['answer', Q1, 'Monthly', '--from-turn', U1]);
    assert.match(F.sup(['answer', qd, 'Yearly', '--from-turn', U]), new RegExp(`answered ${qd} again`));
    const unbound = () => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound');
    assert.deepEqual(unbound(), [], 'metrics: clean');
    const show = JSON.parse(F.owner(['thread', 'show', T, '--json']));
    assert.equal(show.turns.find((x) => x.id === U).unused, undefined, 'the turn is used: not "not used"');
    // one decision a turn: the new answer is U's
    const door = F.run(F.old, ['thread', 'ask', T, '--turn', U, '--kind', 'one-way-door', '--question', 'Drop the legacy table?', '--recommendation', 'Yes', '--seen-turn', U1], F.SUP);
    assert.notEqual(door.status, 0, 'a second decision from U');
    assert.match(door.err, new RegExp(`already the source of ${qd}`));
    // metrics, by the log: had q1 still been open at the new answer (its record moved after it), the line is named
    F.editLine(Q1, 'set', { at: new Date(Date.now() + 60000).toISOString() }, (x) => x.answer !== undefined);
    const f = unbound();
    assert.equal(f.length, 1, JSON.stringify(f));
    assert.equal(f[0].subject, qd);
    assert.match(f[0].detail, new RegExp(`answers again from a turn kept for ${Q1}, still open then`));
  } finally { F.done(); }
});

test('detail questions, round 24 (AT F1): a new answer recorded from a thread turn reads clean in metrics; a second over the same words does not', () => {
  const F = seenIn(multiFixture('detail-round24-turn', { home: true }));
  try {
    const { k, qs: [q] } = asked(F, 1);
    const { owner, sup } = k;
    const unbound = () => k.findings().filter((f) => f.kind === 'thread-answer-unbound' && f.subject === q);
    owner(['answer', q, '--choice', 'Save']);
    const T = k.thread(q, 'The save button');
    const u = k.say(T, 'Store, I think');
    sup(['answer', q, 'Store', '--from-turn', u]);
    assert.deepEqual(unbound(), [], 'a valid new answer from a thread');
    // the same words recorded again, by hand (the kit refuses it): metrics names the overlap
    const dir = path.join(F.old, 'docs/devteam/run/log');
    const file = fs.readdirSync(dir).find((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8').split('\n').some((l) => l.includes(`"turn":"${u}"`) && l.includes('"corrected"')));
    const line = JSON.parse(cliRead(fs.readFileSync, fs, path.join(dir, file), 'utf8').split('\n').find((l) => l.includes(`"turn":"${u}"`) && l.includes('"corrected"')));
    fs.appendFileSync(path.join(dir, file), `${JSON.stringify({ ...line, at: new Date(Date.parse(line.at) + 1000).toISOString() })}\n`);
    const f = unbound();
    assert.equal(f.length, 1, JSON.stringify(f));
    assert.match(f[0].detail, new RegExp(`overlaps words of the turn that already bound ${q}`));
  } finally { F.done(); }
});
