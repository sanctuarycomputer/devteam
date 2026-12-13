// The job registry's answers (kit-162, the A5 tests; split from test/recurring-registry.test.mjs by
// d-20261121-084623830, so each file runs well inside its CI limit): a recurring-edit answer approves a
// job change only as the owner's own Yes, in a whole owner turn right after the turn that shows the
// question, in the same thread, and never once the owner has written again after it; a line planted
// some other way, on another channel or against other words lands nothing. Each test is a fixture repo
// with a bare origin, run through the kit's commands.
// Run with TMUX unset: no fixture here starts or stops a tmux server.
// kit-1209: split from test/recurring-registry.answer.test.mjs (whole tests)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { json } from './lib/kit.mjs';
import { QID, check, setup, refused, passes } from './fixtures/recurring-registry/shared.mjs';


test('A5: once the owner has written anything after a recurring-edit Yes in its thread (a turn, whatever it answers, a resolve with an outcome, a reopen), the Yes is refused; recorded before the next question is shown, it stands (final-16b F1 to F4, d-20261121-072341505)', () => {
  const T = setup('turn-bound');
  try {
    const tAsk = (tid, name, job) => { const r = T.run(['thread', 'ask', tid, '--class', 'recurring-edit', '--question', `Add ${name}?`, '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { [name]: job } })]); passes(r); return QID.exec(r.out)[0]; };
    const pAsk = (tid, words, extra = []) => { const r = T.run(['thread', 'ask', tid, '--question', words, '--recommendation', 'Yes', ...extra]); passes(r); return QID.exec(r.out)[0]; };
    const say = (tid, w) => T.ok(['thread', 'say', tid, w], {}).split('\n')[0];
    const newT = (title) => T.ok(['thread', 'new', title, '--title', title], {}).split('\n')[0];
    const job = (n) => check({ title: `${n} job`, run: `echo ${n}` });
    const AGAIN = (u, q, what) => new RegExp(`--from-turn ${u}: ${q} is a recurring-edit question, and the owner wrote again after that turn \\(${what}\\)`);
    // H3: q1, y1, then q2 (a recurring-edit question), y2: q2 is recorded from y2, but q1 from y1 is
    // refused, since y2 came after it
    const t1 = newT('Jobs');
    const q1 = tAsk(t1, 'a1', job('a1'));
    const y1 = say(t1, 'Yes');
    const q2 = tAsk(t1, 'a2', job('a2'));
    const y2 = say(t1, 'Yes');
    passes(T.run(['answer', q2, 'Yes', '--from-turn', y2]));
    refused(T.run(['answer', q1, 'Yes', '--from-turn', y1]), AGAIN(y1, q1, y2));
    // recorded before the next question is shown, each stands
    const t2 = newT('Jobs 2');
    const q3 = tAsk(t2, 'a3', job('a3'));
    const y3 = say(t2, 'Yes');
    passes(T.run(['answer', q3, 'Yes', '--from-turn', y3]));
    const q4 = tAsk(t2, 'a4', job('a4'));
    const y4 = say(t2, 'Yes');
    passes(T.run(['answer', q4, 'Yes', '--from-turn', y4]));
    // B3: a question asked right after the Yes, which the owner's retraction answers by position
    const t3 = newT('Jobs 3');
    const q5 = tAsk(t3, 'a5', job('a5'));
    const y5 = say(t3, 'Yes');
    pAsk(t3, 'Anything else today?');
    const back5 = say(t3, 'No. Actually cancel that job, do not add it.');
    refused(T.run(['answer', q5, 'Yes', '--from-turn', y5]), AGAIN(y5, q5, back5));
    // B5: a question about the retraction turn, answered from another clause of it
    const t4 = newT('Jobs 4');
    const q6 = tAsk(t4, 'a6', job('a6'));
    const y6 = say(t4, 'Yes');
    const back6 = say(t4, 'Cancel that job. Also restart the dashboard.');
    const q7 = pAsk(t4, 'Restart the dashboard now?', ['--turn', back6]);
    passes(T.run(['answer', q7, 'Yes', '--from-turn', back6, '--said', 'Also restart the dashboard.']));
    refused(T.run(['answer', q6, 'Yes', '--from-turn', y6]), AGAIN(y6, q6, back6));
    // B6: the retraction recorded, in its own words, as the answer to an older open plain question
    const t5 = newT('Jobs 5');
    const q8 = pAsk(t5, 'Shall I restart the dashboard?');
    T.ok(['thread', 'reply', t5, 'Meanwhile, one more.', '--off-subject', 'a turn between the question and its answer']);
    const q9 = tAsk(t5, 'a9', job('a9'));
    const y9 = say(t5, 'Yes');
    const back9 = say(t5, 'Wait, no. Cancel that job.');
    passes(T.run(['answer', q8, 'Wait, no. Cancel that job.', '--from-turn', back9]));
    refused(T.run(['answer', q9, 'Yes', '--from-turn', y9]), AGAIN(y9, q9, back9));
    // B7: the owner resolves the thread with an outcome after the Yes
    const t6 = newT('Jobs 6');
    const q10 = tAsk(t6, 'b0', job('b0'));
    const y10 = say(t6, 'Yes');
    T.ok(['thread', 'resolve', t6, '--outcome', 'Never mind, do not add the job.'], {});
    refused(T.run(['answer', q10, 'Yes', '--from-turn', y10]), AGAIN(y10, q10, `their resolve of ${t6} with an outcome[^)]*`));
    // a reopen after the Yes (the resolve before it has no words)
    const t7 = newT('Jobs 7');
    const q11 = tAsk(t7, 'b1', job('b1'));
    const y11 = say(t7, 'Yes');
    T.ok(['thread', 'resolve', t7], {});
    T.ok(['thread', 'reopen', t7], {});
    refused(T.run(['answer', q11, 'Yes', '--from-turn', y11]), AGAIN(y11, q11, `their reopen of ${t7}[^)]*`));
    for (const q of [q1, q5, q6, q9, q10, q11]) assert.equal(json(T.ok(['questions', '--id', q, '--json']))[0].status, 'open', `${q} stays open`);
  } finally { T.done(); }
});

test('A5: the owner\'s card answer to another question of the Yes\'s thread counts as a later owner line; at merge a planted answer line after a later owner line lands nothing; an owner line in another thread blocks nothing (final-17b F1, F3, F4, d-20261121-103254180)', () => {
  const T = setup('turn-later17');
  try {
    const tAsk = (tid, name, job) => { const r = T.run(['thread', 'ask', tid, '--class', 'recurring-edit', '--question', `Add ${name}?`, '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { [name]: job } })]); passes(r); return QID.exec(r.out)[0]; };
    const pAsk = (tid, words) => { const r = T.run(['thread', 'ask', tid, '--question', words, '--recommendation', 'Yes']); passes(r); return QID.exec(r.out)[0]; };
    const say = (tid, w) => T.ok(['thread', 'say', tid, w], {}).split('\n')[0];
    const newT = (title) => T.ok(['thread', 'new', title, '--title', title], {}).split('\n')[0];
    const job = (n) => check({ title: `${n} job`, run: `echo ${n}` });
    const landed = {};
    // N1: a plain q2, then the recurring-edit q1, in thread t1; the owner says Yes to q1, then
    // answers q2's card with words that take it back: the Yes is refused, and nothing lands
    const t1 = newT('Jobs');
    const q2 = pAsk(t1, 'Also restart the dashboard?');
    T.ok(['thread', 'reply', t1, 'And one job.', '--off-subject', 'a turn between the question and its answer']);
    const q1 = tAsk(t1, 'n1', job('n1'));
    const y1 = say(t1, 'Yes');
    T.ok(['answer', q2, 'No. And cancel that job too, do not add it.'], {});
    refused(T.run(['answer', q1, 'Yes', '--from-turn', y1]), new RegExp(`--from-turn ${y1}: ${q1} is a recurring-edit question, and the owner wrote again after that turn \\(their answer to ${q2}, at [^)]*\\)`));
    assert.equal(json(T.ok(['questions', '--id', q1, '--json']))[0].status, 'open', `${q1} stays open`);
    T.jobsChore('n1', (j) => ({ ...j, n1: job('n1') }));
    refused(T.merge('n1', ['--approved', q1]));
    assert.equal(Object.hasOwn(T.mainJobs(), 'n1'), false, 'n1 did not land');
    // N2: Yes, then "Wait, no.", then an answer line from the Yes planted in the owner's log: merge
    // re-checks the later owner line and lands nothing
    const t2 = newT('Jobs 2');
    const qn2 = tAsk(t2, 'n2', job('n2'));
    const yn2 = say(t2, 'Yes');
    const back = say(t2, 'Wait, no. Cancel that job.');
    refused(T.run(['answer', qn2, 'Yes', '--from-turn', yn2]), /the owner wrote again after that turn/);
    const yText = json(T.ok(['log', '--type', 'turn', '--json'])).find((x) => x.id === yn2).text;
    fs.appendFileSync(T.logFile('owner'), `${JSON.stringify({ v: 1, type: 'question', op: 'set', id: qn2, at: new Date().toISOString(), by: 'owner', answer: 'Yes', channel: 'thread', said: yText, turn: yn2 })}\n`);
    assert.equal(json(T.ok(['questions', '--id', qn2, '--json']))[0].matched, true, 'the view takes the planted line');
    T.jobsChore('n2', (j) => ({ ...j, n2: job('n2') }));
    const AFTER = new RegExp(`${qn2} can't approve a job change: answered from ${yn2}, after which the owner wrote again in ${t2} before the answer was recorded \\(${back}\\)`);
    refused(T.dry('n2', qn2), AFTER);
    refused(T.merge('n2', ['--approved', qn2]), AFTER);
    assert.equal(Object.hasOwn(T.mainJobs(), 'n2'), false, 'n2 did not land');
    // another thread: after the Yes, the owner writes a turn in t4 and answers t4's question on its
    // card; neither is in the Yes's thread, so the answer is accepted and lands
    const t3 = newT('Jobs 3');
    const t4 = newT('Elsewhere');
    const q4 = pAsk(t4, 'Restart the dashboard?');
    const q3 = tAsk(t3, 'n3', job('n3'));
    const y3 = say(t3, 'Yes');
    say(t4, 'Wait, no. Not that.');
    T.ok(['answer', q4, 'No, cancel it.'], {});
    passes(T.run(['answer', q3, 'Yes', '--from-turn', y3]));
    T.jobsChore('n3', (j) => ({ ...j, n3: job('n3') }));
    passes(T.merge('n3', ['--approved', q3]));
    landed.n3 = job('n3');
    // N6: Yes, the supervisor's reply, the answer recorded, then a later owner line in the thread:
    // the answer was recorded first, so it stands and lands
    const t5 = newT('Jobs 5');
    const q6 = tAsk(t5, 'n6', job('n6'));
    const y6 = say(t5, 'Yes, add it!');
    T.ok(['thread', 'reply', t5, 'Thanks: I will add it.']);
    passes(T.run(['answer', q6, 'Yes', '--from-turn', y6]));
    say(t5, 'Thanks. Actually, wait, no.');
    T.jobsChore('n6', (j) => ({ ...j, n6: job('n6') }));
    passes(T.merge('n6', ['--approved', q6]));
    landed.n6 = job('n6');
    assert.deepEqual(T.mainJobs(), landed, 'only n3 and n6 landed');
  } finally { T.done(); }
});

test('A5: thread reply --refs question:<id> names a question in the log, or it is refused (final-16b F1, B4)', () => {
  const T = setup('refs-exist');
  try {
    const tid = T.ok(['thread', 'new', 'Jobs?', '--title', 'Jobs'], {}).split('\n')[0];
    const q = T.asked({ recurring: { ok: check({ title: 'ok job', run: 'echo ok' }) } });
    const r = T.run(['thread', 'reply', tid, 'Anything else?', '--refs', 'question:q-20200101-000000000-supervisor']);
    refused(r, /--refs question:q-20200101-000000000-supervisor names no question in the log/);
    assert.equal(json(T.ok(['log', '--type', 'turn', '--json'])).filter((x) => x.thread === tid).length, 1, 'no reply written');
    refused(T.run(['thread', 'reply', tid, 'Anything else?', '--refs', 'goal:upkeep', `question:${q}x`]), new RegExp(`--refs question:${q}x names no question in the log`));
    passes(T.run(['thread', 'reply', tid, 'Shall I add ok?', '--refs', `question:${q}`]));
  } finally { T.done(); }
});
