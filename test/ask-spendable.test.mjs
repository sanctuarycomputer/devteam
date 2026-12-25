// The owner is asked once: a question whose Yes no command could apply is refused when it is asked,
// naming the flags to add, so each case here is ask, the owner's answer, apply, with no second question.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { firstId, RATE, SUP, YN } from './lib/answer-words-fixture.mjs';
import { json, monoFixture, threadsFixture, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const MEASURE = { description: 'memory per session', target: 10, unit: 'GB', direction: 'down', source: 'prod', check: 'echo 20' };
const M1 = { title: 'All of it', target: 10, preconditions: [1], tickets: 2 };

test('a goal-change question names its goal and a whole change, so the owner\'s one Yes applies as it stands', () => {
  const F = threadsFixture('ask-spendable-goal');
  const show = () => json(F.owner(['goal', 'show', F.goal, '--json']));
  const asked = () => json(F.owner(['questions', '--all', '--json'])).length;
  const ask = (question, ...more) => F.run(F.old, ['ask', '--question', question, '--recommendation', 'Yes', ...RATE, ...more], SUP);
  const change = (question, c, goal = F.goal) => ask(question, '--class', 'goal-change', '--goal', goal, '--change', JSON.stringify(c));
  const refused = (r, re, why) => { assert.notEqual(r.status, 0, `${why}: asked\n${r.out}`); assert.match(r.err, re, why); };
  try {
    F.sup(['goal', 'set', F.goal, '--measure', MEASURE.description, '--target', '10', '--unit', 'GB', '--direction', 'down', '--source', 'prod', '--check', 'echo 20', '--preconditions', '["helpers are light"]', '--milestones', JSON.stringify([M1])]);
    F.sup(['goal', 'reading', F.goal, '--run']);
    F.owner(['goal', 'decide', F.goal, 'approve', '--force']);
    const before = asked();

    // G1: no goal, no change (the owner's Yes to this one could not be applied)
    refused(ask('Move the memory target to 12?', '--class', 'goal-change'), /names its goal and the exact change.*--goal <g-id> --change '\{/s, 'G1 no goal');
    refused(ask('Move the memory target to 12?', '--class', 'goal-change', '--goal', F.goal), /says the exact change/, 'G1 no change');
    refused(ask('Move the memory target to 12?', '--class', 'goal-change', '--goal', F.goal, '--kind', 'clarification', '--no-default', 'x'), /says the exact change/, 'G1 a clarification about a goal still says its change');
    refused(change('Move the memory target to 12?', {}), /--change sets goal fields/, 'G1 an empty change');
    refused(change('Move the memory target to 12?', { priority: 9 }, 'g-20990101-000000000-supervisor'), /--goal g-20990101-000000000-supervisor: no such goal/, 'G1 a goal that is not there');
    // G2: a change goal set's own line check would refuse after the Yes
    refused(change('Move the memory target to 12?', { milestones: 'two of them' }), /--change can't be applied.*milestones/s, 'G2 a malformed field');
    // G3: a change that leaves the goal's other parts behind needs a second question
    refused(change('Move the memory target to 12?', { measure: { ...MEASURE, target: 12 } }), /goal-change question's --change would leave.*same --change.*the last milestone's target \(10\) is not the goal's \(12\)/s, 'G3 the milestones, the class named');
    refused(change('Move the memory target to 12?', { measure: { target: 12 }, milestones: [{ ...M1, target: 12 }] }), /same --change.*no unit/s, 'G3 a measure is set whole');
    refused(change('Add a step to the memory goal?', { preconditions: ['helpers are light', 'folds are cheap'] }), /same --change.*precondition 2 is in no milestone/s, 'G3 the preconditions');
    assert.equal(asked(), before, 'nothing refused reached the owner');

    // the target and its milestones in one question: one Yes, applied
    // (30 is above the old measure's baseline of 20: a new measure is not held to the old one's readings)
    const c = { measure: { ...MEASURE, description: 'weekly memory per session', target: 25 }, milestones: [{ ...M1, target: 30 }, { title: 'Cheaper folds', target: 25, preconditions: [2], tickets: 1 }], preconditions: ['helpers are light', 'folds are cheap'] };
    const r = change('Read the memory goal weekly, with a target of 25 and two milestones?', c);
    assert.equal(r.status, 0, r.err);
    F.owner(['answer', firstId(r.out), 'Yes']);
    F.sup(['goal', 'set', F.goal, '--approved', firstId(r.out)]);
    assert.deepEqual([show().measure.target, show().milestones.length, show().preconditions.length], [25, 2, 2], 'the one Yes set every part');
    assert.equal(asked(), before + 1, 'one question');

    // a change that renumbers the list keeps the goal's old gaps as they were: "folds are slow" was in no
    // milestone as precondition 3 and is still in none as precondition 4
    F.owner(['goal', 'set', F.goal, '--preconditions', JSON.stringify(['helpers are light', 'folds are cheap', 'folds are slow']), '--owner']);
    const renum = change('Add a first step to the memory goal?', { preconditions: ['installs are reused', 'helpers are light', 'folds are cheap', 'folds are slow'], milestones: [{ ...c.milestones[0], preconditions: [1, 2] }, { ...c.milestones[1], preconditions: [3] }] });
    assert.equal(renum.status, 0, `G3 renumbered\n${renum.err}`);
    // and a milestone moved down by one put ahead of it keeps its old gaps: "Cheaper folds" names a
    // precondition the goal lacks and shares precondition 2 with the first, as milestone 2 before and 3 after
    const first = { ...c.milestones[0], preconditions: [1, 2] };
    const cheaper = { title: 'Cheaper folds', target: 25, preconditions: [2, 9], tickets: 1 };
    F.owner(['goal', 'set', F.goal, '--milestones', JSON.stringify([first, cheaper]), '--owner']);
    const ahead = change('Add a step before cheaper folds?', { milestones: [first, { title: 'Slow folds gone', target: 27, preconditions: [3], tickets: 1 }, cheaper] });
    assert.equal(ahead.status, 0, `G3 a milestone put ahead\n${ahead.err}`);

    // what no command spends is still asked
    for (const [why, ...more] of [['a preference', '--question', 'Which of the two memory charts reads better to you?'], ['a clarification', '--class', 'goal-change', '--kind', 'clarification', '--no-default', 'only the owner knows']]) {
      const ok = ask('What would make the memory goal worth changing?', ...more);
      assert.equal(ok.status, 0, `${why}\n${ok.err}`);
    }
    // a gap the goal already had is not this change's to fix
    F.owner(['goal', 'set', F.goal, '--milestones', '[]', '--owner']);
    const p = change('Rename the memory goal to lighter sessions?', { title: 'Lighter sessions' });
    assert.equal(p.status, 0, p.err);
  } finally { F.done(); }
});

test('a one-way door\'s answer approves the plan: it names its ticket or goal, and says what each other choice does', () => {
  const F = monoFixture('ask-spendable-door');
  const { old, g } = F;
  const ask = (question, ...more) => F.run(old, ['ask', '--kind', 'one-way-door', '--question', question, '--recommendation', 'Shared password', ...RATE, ...more], SUP);
  const choices = (...marks) => JSON.stringify([{ label: 'Shared password' }, { label: 'Open link', ...marks[0] }, { label: 'No' }]);
  const refused = (r, re, why) => { assert.notEqual(r.status, 0, `${why}: asked\n${r.out}`); assert.match(r.err, re, why); };
  const stored = (id) => json(F.ok(old, ['questions', '--id', id, '--json']))[0];
  try {
    const id = 'api-01-door';
    F.ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'api', kind: 'chore', size: 'S', risk: 'high', serves: [], depends_on: [], touches: ['api/**'], done_when: ['its suite passes in CI'], notes: 'n', one_way_doors: ['open the decks'] })], SUP);
    const Q = 'How should people open the decks?';

    // D1: an alternative the owner may pick, left unmarked, would approve nothing
    refused(ask(Q, '--ticket', id, '--choices', choices({})), /"Open link".*"approves":true.*"approves":false/s, 'D1 unmarked');
    refused(ask(Q, '--ticket', id, '--options', 'Shared password', 'Open link', 'No'), /"Open link".*--choices/s, 'D1 --options can\'t mark one');
    refused(ask(Q, '--ticket', id, '--choices', choices({ approves: 'yes' })), /"approves" is true or false/, 'D1 neither');
    // D2: a door that holds up a ticket, or that a planner or worker raised, names what it covers
    refused(ask(Q, '--blocks', id, '--choices', YN, '--recommendation', 'Yes'), /--ticket <id>.*--goal <g-id>/s, 'D2 it blocks a ticket');
    const m = F.ok(old, ['send', 'supervisor', 'the decks: open link or password?'], { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'chores' }).match(/m-[\w-]+/)[0];
    refused(ask(Q, '--re', m, '--choices', YN, '--recommendation', 'Yes'), /--ticket <id>.*--goal <g-id>/s, 'D2 a planner raised it');
    // a door for a goal's plans is held to it too
    const G = F.ok(old, ['goal', 'add', '--title', 'Decks', '--from', F.ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'the decks goal'], SUP).split('\n')[0].trim()], SUP).trim();
    refused(ask(Q, '--goal', G, '--choices', choices({})), /"Open link".*"approves":true.*"approves":false/s, 'D1 a goal\'s door');
    // a plain no needs no mark, and may say false
    const plainNo = ask('May the old deck index go?', '--ticket', id, '--choices', JSON.stringify([{ label: 'Shared password' }, { label: 'Open link', approves: true }, { label: 'No', approves: false }]));
    assert.equal(plainNo.status, 0, `D1 a no marked false\n${plainNo.err}`);
    // other kinds are not doors: neither rule applies
    for (const more of [['--ticket', id, '--choices', choices({})], ['--blocks', id, '--choices', YN, '--recommendation', 'Yes', '--no-default', 'x']]) {
      const od = F.run(old, ['ask', '--kind', 'owner-decision', '--question', `Which deck layout reads better (${more[0]})?`, '--recommendation', 'Shared password', ...RATE, ...more], SUP);
      assert.equal(od.status, 0, `an owner-decision ${more[0]}\n${od.err}`);
    }
    // supervisor.md's worked door, as written there, passes
    const doc = cliRead(fs.readFileSync, fs, path.join(path.dirname(fileURLToPath(import.meta.url)), '../docs/devteam/process/supervisor.md'), 'utf8');
    const ex = doc.slice(doc.indexOf('devteam.mjs ask --kind one-way-door --class new-dependency'));
    const docChoices = JSON.parse(ex.match(/--choices '([\s\S]*?)' \\/)[1]);
    const docRec = ex.match(/--recommendation "([^"]+)"/)[1];
    const d = F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', id, '--question', 'Should other apps rely on the deck format from now on?', '--choices', JSON.stringify(docChoices), '--recommendation', docRec, ...RATE], SUP);
    assert.equal(d.status, 0, `the doc's example\n${d.err}`);
    // one no plan spends is asked as before, unmarked choices and all
    const free = ask('May we trial an outside review service this month?', '--choices', choices({}));
    assert.equal(free.status, 0, free.err);

    // a choice that declines says so, and the line is written as before (no false in the log)
    const no = ask('May the old deck index go for good?', '--ticket', id, '--choices', choices({ approves: false }));
    assert.equal(no.status, 0, no.err);
    assert.deepEqual(stored(firstId(no.out)).choices.map((c) => Object.hasOwn(c, 'approves')), [false, false, false], 'false is left out of the line');

    // marked: the owner's pick of the alternative approves the plan built on it
    const r = ask(Q, '--ticket', id, '--choices', choices({ approves: true }));
    assert.equal(r.status, 0, r.err);
    const q = firstId(r.out);
    F.ok(old, ['answer', q, '--choice', 'Open link']);
    const w = path.join(old, '.worktrees', id);
    g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/main'], old);
    const tdir = path.join(w, 'docs/devteam/project/tickets', id);
    const line = `- One-way door ${q}: Open link`;
    write(path.join(tdir, 'spec.md'), '# spec\n');
    write(path.join(tdir, 'plan.md'), `# plan\n\n## TL;DR\n\n- open the decks\n${line}\n\n## T1\n\n- a step\n`);
    g(['add', '-A'], w);
    g(['commit', '-qm', `${id}: plan`], w);
    write(path.join(tdir, 'reviews/plan-1.md'), `# Review\n\n- Stage: plan\n- Pass: 1\n- Reviewer: r\n${line}\n\nVerdict: APPROVE ${g(['rev-parse', 'HEAD'], w).trim()}\n`);
    g(['add', '-A'], w);
    g(['commit', '-qm', `${id}: plan review`], w);
    g(['push', '-q', 'origin', `ticket/${id}`], w);
    const skip = ['--no-selfcheck', 'a test fixture: no worker draft to check'];
    F.ok(old, ['act', '--class', 'approve-spec', '--refs', id, ...skip, '--', 'spec ok'], SUP);
    const a = F.run(old, ['act', '--class', 'approve-plan', '--approved', q, '--refs', id, ...skip, '--', 'plan ok'], SUP);
    assert.equal(a.status, 0, a.err);
  } finally { F.done(); }
});
