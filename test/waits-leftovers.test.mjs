// A met goal's leftovers (kit-578; design every-wait-names-its-cause-and-every-put, "A met goal's
// leftovers"): a met goal that left something open (a ticket of its features neither merged nor
// superseded whose goals are all met or abandoned, a planner in flight for it, an open question
// tagged with it) has one move, G1b, the supervisor's, since the line that marked it met, until the
// last of them ends; and the goal-met question's Yes says what would be left open, in plain words.
// On next-moves-ticket-rows' git fixture (its own HOME, no DEVTEAM_* from the caller).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { goalMove, project, readyGoal, sleep } from './lib/kit-1202-next-moves-ticket-rows.mjs';
import { write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

// the goal update that set it met
const metLine = (P, G) => (P.goal(G).updates ?? []).filter((u) => u.status === 'met').at(-1)?.at ?? assert.fail(`${G} has a met line`);
// a feature serving two goals, so its ticket runs under whichever is running
const shared = (P, slug, goals) => P.sup(['feature', 'add', slug, '--json', JSON.stringify({ title: `Feature ${slug}`, goals, preconditions: goals.map((g) => `${g}#1`), stories: [{ id: `${slug.toUpperCase()}-S1`, text: 'it works', release: 'v1.0.0' }] })]);
// a planner in flight whose feature line names two goals, as the fixture's planner() does for one
function sharedPlanner(P, f, goals) {
  const { g, old } = P.F;
  g(['checkout', '-q', '-b', `plan/${f}`], old);
  write(path.join(old, `docs/devteam/project/log/plan-${f}.jsonl`), `${JSON.stringify({ v: 1, type: 'feature', op: 'new', id: f, title: `Feature ${f}`, goals, stories: [{ id: 'PL-S1', text: 'it works', release: 'v1.0.0' }], at: new Date().toISOString(), by: `plan-${f}` })}\n`);
  g(['add', '-A', `docs/devteam/project/log/plan-${f}.jsonl`], old);
  g(['commit', '-qm', `plan ${f}`], old);
  g(['checkout', '-q', 'main'], old);
}
const askOwner = (P, G, question) => P.ask(['--goal', G, '--question', question, '--recommendation', 'yes']);
const goalMet = (P, G) => P.ask(['--class', 'goal-met', '--goal', G, '--recommendation', 'yes']);
const TODAY = [{ label: 'Yes', detail: 'It is met: mark the goal met, and its work stops.' }, { label: 'No', detail: 'Not yet: the goal keeps running.' }];
// a log id's shape in plain words: letters, a dash, a digit (kit-…, q-2026…, g-…, o-…, lf-01-…)
const ID_SHAPE = /\b[a-z]+-\d/;

test('waits A20: a met goal that left work open has one supervisor move, G1b, until the last of it ends', async (t) => {
  const P = project('leftovers-a20');
  const G = readyGoal(P, 'Leftovers kept', 'lft');
  const R = P.ready('Still running');
  shared(P, 'both', [G, R]);
  P.ticket('lf-01-open', 'lft');
  P.ticket('lf-02-gone', 'lft');
  P.ticket('lf-03-landed', 'lft');
  P.ticket('lf-04-shared', 'both');
  P.merge('lf-03-landed');
  P.planner('lftplan', G);
  P.planner('lftpark', G);
  sharedPlanner(P, 'lftboth', [G, R]);
  const Q = askOwner(P, G, 'Which users first?');
  P.owner(['goal', 'status', G, 'met', '--force']);
  assert.equal(P.goal(G).status, 'met');

  await t.test('unmerged tickets of its feature, live planners and an open question tagged with it: G1b, the supervisor\'s, since the met line, naming the counts', () => {
    const m = goalMove(P, G);
    assert.equal(m.move, 'finish-leftovers');
    assert.equal(m.words, 'Finish or drop what it left: 2 tickets, 2 planners, 1 question');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.since, metLine(P, G), 'since the line that marked it met');
    assert.equal(m.via, null);
    assert.equal(m.quiet, null);
    assert.deepEqual(m.covered_by, []);
    assert.ok(P.move('ticket:lf-01-open'), 'each leftover keeps its own move: the ticket');
    assert.ok(P.move('planner:lftplan'), 'each leftover keeps its own move: the planner');
  });

  await t.test('a ticket or a planner that also serves a running goal is not counted', () => {
    assert.ok(P.move('ticket:lf-04-shared'), 'the shared ticket is open, under the running goal');
    assert.equal(P.goal(R).status, 'ready');
    assert.match(goalMove(P, G).words, /: 2 tickets,/, 'lf-01-open and lf-02-gone, not lf-04-shared');
    assert.ok(P.move('planner:lftboth'), 'the shared planner is in flight, for the running goal too');
    assert.match(goalMove(P, G).words, / 2 planners,/, 'lftplan and lftpark, not lftboth');
  });

  await t.test('once every leftover ends (superseded, merged, withdrawn, a planner parked, a planner gone) the goal has no move', () => {
    P.sup(['ticket', 'set', 'lf-02-gone', '--json', JSON.stringify({ superseded_by: 'lf-01-open' })]);
    assert.equal(goalMove(P, G).words, 'Finish or drop what it left: 1 ticket, 2 planners, 1 question', 'a superseded ticket ends');
    P.merge('lf-01-open');
    assert.equal(goalMove(P, G).words, 'Finish or drop what it left: 2 planners, 1 question', 'a merged ticket ends');
    P.sup(['withdraw', Q, '--reason', 'the goal is met']);
    assert.equal(goalMove(P, G).words, 'Finish or drop what it left: 2 planners', 'a withdrawn question ends');
    P.F.ok(P.F.old, ['phase', 'parked'], { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'lftpark' });
    assert.equal(goalMove(P, G).words, 'Finish or drop what it left: a planner', 'a parked planner ends');
    P.F.g(['branch', '-q', '-D', 'plan/lftplan'], P.F.old);
    assert.equal(P.move(`goal:${G}`), undefined, 'nothing left: no move (G1)');
  });
});

test('waits A21: a goal-met question\'s Yes says what is still open, in plain words with no ids', async (t) => {
  const P = project('leftovers-a21');

  await t.test('two open tickets and an open question: the Yes counts them with no ids, the context lists the ids, and the owner\'s Yes still marks it met', () => {
    const G = readyGoal(P, 'Asked with work open', 'aop');
    P.ticket('lq-01-open', 'aop');
    P.ticket('lq-02-open', 'aop');
    const O = askOwner(P, G, 'Which users first?');
    const Q = goalMet(P, G);
    const v = P.question(Q);
    assert.deepEqual(v.choices.map((c) => c.label), ['Yes', 'No']);
    assert.doesNotMatch(v.choices[0].detail, ID_SHAPE, 'no ids in the owner\'s words');
    assert.equal(v.choices[0].detail, "It is met: mark the goal met. 2 tickets and 1 question are still open; I'll finish or drop each.");
    assert.equal(v.choices[1].detail, TODAY[1].detail, 'No reads as today');
    for (const id of ['lq-01-open', 'lq-02-open', O]) assert.ok(v.context.includes(id), `the context lists ${id} for the supervisor`);
    assert.ok(v.context.includes('If you say yes, the goal is marked met.') && !v.context.includes('its work stops'), `work is left, so the words don't say its work stops: ${v.context}`);
    P.owner(['answer', Q, 'Yes']);
    assert.equal(P.goal(G).status, 'met', 'the owner\'s Yes to the kit\'s leftover words marks it met');
  });

  await t.test('a goal-met question whose choices are the kit\'s in any other way than the kit\'s leftover Yes is not the kit\'s: the owner\'s Yes marks nothing', () => {
    const G = readyGoal(P, 'Asked by hand', 'hnd');
    P.ticket('lq-06-open', 'hnd');
    const K = goalMet(P, G);
    const dir = path.join(P.F.old, 'docs/devteam/run/log');
    const file = fs.readdirSync(dir).filter((f) => f.startsWith('supervisor-')).map((f) => path.join(dir, f)).find((f) => cliRead(fs.readFileSync, fs, f, 'utf8').includes(`"id":"${K}"`));
    const kit = cliRead(fs.readFileSync, fs, file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.id === K && l.op === 'new');
    P.sup(['withdraw', K, '--reason', 'asked again by hand']);
    const yes = (detail) => ({ label: 'Yes', detail });
    const one = "It is met: mark the goal met. 1 ticket is still open; I'll finish or drop it.";
    assert.equal(kit.choices[0].detail, one, 'the kit asked with its leftover Yes');
    const NOT_OURS = [
      ['a Yes detail in other words', [yes("It is met: mark the goal met. 1 ticket is still open; it doesn't matter."), kit.choices[1]]],
      ['the leftover Yes with the No changed', [yes(one), { label: 'No', detail: 'Not yet.' }]],
      ['the leftover Yes with a choice added', [yes(one), kit.choices[1], { label: 'Maybe', detail: 'Ask me later.' }]],
      ['the leftover Yes with the No dropped', [yes(one)]],
      ['a plural the kit never writes', [yes("It is met: mark the goal met. 1 tickets is still open; I'll finish or drop it."), kit.choices[1]]],
      ['the parts out of the kit\'s order', [yes("It is met: mark the goal met. 1 question and 1 ticket are still open; I'll finish or drop each."), kit.choices[1]]],
      ['a verb that does not agree', [yes("It is met: mark the goal met. 2 tickets is still open; I'll finish or drop each."), kit.choices[1]]],
    ];
    for (const [name, choices] of NOT_OURS) {
      // the kit's line under a new id, with these choices
      sleep(5);
      const at = new Date().toISOString();
      const H = `q-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
      fs.appendFileSync(file, `${JSON.stringify({ ...kit, id: H, at, choices })}\n`);
      assert.equal(P.question(H).status, 'open', name);
      const out = P.owner(['answer', H, 'Yes']);
      assert.match(out, /is not the kit's goal-met question/, `${name}: not ours`);
      assert.equal(P.goal(G).status, 'ready', `${name}: the Yes marks nothing`);
    }
  });

  await t.test('with owed hand checks: the Yes counts what is open, the other two choices are the kit\'s, and the owner\'s Yes marks it met', () => {
    const G = readyGoal(P, 'Asked with a hand check', 'hck');
    P.ticket('lq-07-open', 'hck');
    P.sup(['goal', 'hand-check', G, '--what', 'Open the site in Safari', '--steps', '1. Open the home page. 2. The menu opens.']);
    const Q = goalMet(P, G);
    const v = P.question(Q);
    assert.deepEqual(v.choices.map((c) => c.label), ['Yes', 'No', 'A hand check failed']);
    assert.equal(v.choices[0].detail, "It is met: mark the goal met. 1 ticket is still open; I'll finish or drop it.");
    assert.deepEqual(v.choices.slice(1), [TODAY[1], { label: 'A hand check failed', detail: 'Say which, and what you saw, in your note: the goal keeps running and the supervisor fixes it.' }]);
    P.owner(['answer', Q, 'Yes']);
    assert.equal(P.goal(G).status, 'met', 'the kit\'s leftover Yes beside hand checks marks it met');
  });

  await t.test('one open ticket, and one that also serves a running goal: only the first is counted', () => {
    const G = readyGoal(P, 'Asked with one open', 'one');
    const R = P.ready('Running beside it');
    shared(P, 'onebeside', [G, R]);
    P.ticket('lq-03-open', 'one');
    P.ticket('lq-04-shared', 'onebeside');
    const v = P.question(goalMet(P, G));
    assert.equal(v.choices[0].detail, "It is met: mark the goal met. 1 ticket is still open; I'll finish or drop it.");
  });

  await t.test('nothing open: the choices and the context read as today', () => {
    const G = readyGoal(P, 'Asked with nothing open', 'non');
    P.ticket('lq-05-done', 'non');
    P.merge('lq-05-done');
    const v = P.question(goalMet(P, G));
    assert.deepEqual(v.choices, TODAY);
    assert.ok(!/still open/.test(v.context), 'no leftover listing');
    assert.ok(v.context.includes('If you say yes, the goal is marked met and its work stops.'), `today's words: ${v.context}`);
  });

  await t.test('twelve open tickets: the context lists the ten oldest and how many more; a line too long says the still-open list made it so', () => {
    const G = readyGoal(P, 'Asked with twelve open', 'twl');
    const ids = Array.from({ length: 12 }, (_, i) => `lq-${11 + i}-open`);
    for (const id of ids) P.ticket(id, 'twl');
    const Q = goalMet(P, G);
    const v = P.question(Q);
    assert.equal(v.choices[0].detail, "It is met: mark the goal met. 12 tickets are still open; I'll finish or drop each.");
    assert.ok(v.context.includes(`Still open, for the supervisor to finish or drop: ${ids.slice(0, 10).join(', ')} and 2 more.`), `ten ids, then how many more: ${v.context}`);
    P.sup(['withdraw', Q, '--reason', 'asked again with a long context']);
    const r = P.F.run(P.F.old, ['ask', '--class', 'goal-met', '--goal', G, '--recommendation', 'yes', '--context', 'A long note. '.repeat(330)], { DEVTEAM_ROLE: 'supervisor' });
    assert.notEqual(r.status, 0, 'a line over the cap is refused');
    assert.match(r.err, /the goal-met question with the list of what is still open is over 4096 bytes: shorten --context/, `the refusal names the still-open list: ${r.err}`);
  });
});
