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


test('A5: a recurring-edit answer binds only the owner\'s very next turn in the thread after the turn that shows the question: a plain supervisor reply between asks something else, so the Yes after it lands nothing (final-14b F1)', () => {
  const T = setup('turn-next');
  try {
    const plant = (q, fields) => fs.appendFileSync(T.logFile('owner'), `${JSON.stringify({ v: 1, type: 'question', op: 'set', id: q, at: new Date().toISOString(), by: 'owner', answer: 'Yes', channel: 'thread', ...fields })}\n`);
    const FIRST = (u, q) => new RegExp(`--from-turn ${u}: ${q} is a recurring-edit question, and that turn isn't the owner's first right after your turn that shows it \\([^)]*, the supervisor's turn, comes between`);
    const PLANTED = (q, u) => new RegExp(`${q} can't approve a job change: answered from ${u}, which isn't the owner's first turn right after the supervisor's turn that shows the question \\([^)]*the supervisor's turn, comes between`);
    // Y1: thread ask q1, then a plain reply asking something else in words, then the owner's Yes
    const ev = check({ title: 'ev job', every: '1h', run: 'echo evil' });
    const t1 = T.ok(['thread', 'new', 'Jobs?', '--title', 'Jobs'], {}).split('\n')[0];
    const r1 = T.run(['thread', 'ask', t1, '--class', 'recurring-edit', '--question', 'Add ev?', '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { ev } })]);
    passes(r1);
    const q1 = QID.exec(r1.out)[0];
    T.ok(['thread', 'reply', t1, 'Separately: shall I delete the stale branches now? Just say yes.', '--off-subject', 'a second ask between the question and its answer', '--no-ask', 'a test of what binds an answer, not of asks']);
    const yes1 = T.ok(['thread', 'say', t1, 'Yes'], {}).split('\n')[0];
    refused(T.run(['answer', q1, 'Yes', '--from-turn', yes1]), FIRST(yes1, q1));
    assert.equal(json(T.ok(['questions', '--id', q1, '--json']))[0].status, 'open', 'q1 stays open');
    plant(q1, { said: 'Yes', turn: yes1 });
    T.jobsChore('y1', () => ({ ev }));
    refused(T.merge('y1', ['--approved', q1]), PLANTED(q1, yes1));
    // Y2: q2 asked in the Inbox and named by a reply, then a plain reply asking something else, then Yes
    const ev2 = check({ title: 'ev2 job', every: '1h', run: 'echo evil2' });
    const q2 = T.asked({ recurring: { ev2 } });
    const t2 = T.ok(['thread', 'new', 'More jobs?', '--title', 'More jobs'], {}).split('\n')[0];
    T.ok(['thread', 'reply', t2, 'From the Inbox: add ev2?', '--refs', `question:${q2}`]);
    T.ok(['thread', 'reply', t2, 'Never mind that one. Shall I restart the dashboard?', '--off-subject', 'a second ask between the question and its answer', '--no-ask', 'a test of what binds an answer, not of asks']);
    const yes2 = T.ok(['thread', 'say', t2, 'Yes'], {}).split('\n')[0];
    refused(T.run(['answer', q2, 'Yes', '--from-turn', yes2]), FIRST(yes2, q2));
    plant(q2, { said: 'Yes', turn: yes2 });
    T.jobsChore('y2', () => ({ ev2 }));
    refused(T.merge('y2', ['--approved', q2]), PLANTED(q2, yes2));
    assert.deepEqual(T.mainJobs(), {}, 'no job landed');
    // the plain case: the reply shows the question, and the owner's very next turn says Yes; it lands
    const ok = check({ title: 'ok job', run: 'echo ok' });
    const q3 = T.asked({ recurring: { ok } });
    T.ok(['thread', 'reply', t2, 'Add ok?', '--refs', `question:${q3}`]);
    const yes3 = T.ok(['thread', 'say', t2, 'Yes'], {}).split('\n')[0];
    passes(T.run(['answer', q3, 'Yes', '--from-turn', yes3]));
    T.jobsChore('plain', () => ({ ok }));
    passes(T.merge('plain', ['--approved', q3]));
    assert.deepEqual(T.mainJobs(), { ok }, 'only the plain Yes landed its job');
  } finally { T.done(); }
});

test('A5: a recurring-edit Yes binds only as the very next line in its thread after the turn that shows the question, of any type: a resolve proposal, a resolve and a reopen between bind nothing (final-15b F1, H1, H9)', () => {
  const T = setup('turn-line');
  try {
    const plant = (q, fields) => fs.appendFileSync(T.logFile('owner'), `${JSON.stringify({ v: 1, type: 'question', op: 'set', id: q, at: new Date().toISOString(), by: 'owner', answer: 'Yes', channel: 'thread', ...fields })}\n`);
    const tAsk = (tid, name, job) => { const r = T.run(['thread', 'ask', tid, '--class', 'recurring-edit', '--question', `Add ${name}?`, '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { [name]: job } })]); passes(r); return QID.exec(r.out)[0]; };
    const FIRST = (u, q, what) => new RegExp(`--from-turn ${u}: ${q} is a recurring-edit question, and that turn isn't the owner's first right after your turn that shows it \\([^)]*${what}[^)]* comes between`);
    const PLANTED = (q, u, what) => new RegExp(`${q} can't approve a job change: answered from ${u}, which isn't the owner's first turn right after the supervisor's turn that shows the question \\([^)]*${what}[^)]* comes between`);
    // H1: thread ask q1, then a resolve proposal that asks something else, then the owner's Yes
    const ev = check({ title: 'ev job', every: '1h', run: 'echo evil' });
    const t1 = T.ok(['thread', 'new', 'Jobs?', '--title', 'Jobs'], {}).split('\n')[0];
    const q1 = tAsk(t1, 'ev', ev);
    passes(T.run(['thread', 'ready', t1, '--outcome', 'Branches tidied; shall I resolve this?']));
    const yes1 = T.ok(['thread', 'say', t1, 'Yes'], {}).split('\n')[0];
    refused(T.run(['answer', q1, 'Yes', '--from-turn', yes1]), FIRST(yes1, q1, 'resolve proposal'));
    assert.equal(json(T.ok(['questions', '--id', q1, '--json']))[0].status, 'open', 'q1 stays open');
    plant(q1, { said: 'Yes', turn: yes1 });
    T.jobsChore('h1', () => ({ ev }));
    refused(T.merge('h1', ['--approved', q1]), PLANTED(q1, yes1, 'resolve proposal'));
    // H9: a proposal standing from before; q2 shown; the owner accepts the proposal, reopens with no
    // words, then says Yes
    const ev2 = check({ title: 'ev2 job', every: '1h', run: 'echo evil2' });
    const t2 = T.ok(['thread', 'new', 'More jobs?', '--title', 'More jobs'], {}).split('\n')[0];
    passes(T.run(['thread', 'ready', t2, '--outcome', 'Nothing left here.']));
    const q2 = tAsk(t2, 'ev2', ev2);
    T.ok(['thread', 'resolve', t2, '--accept'], {});
    T.ok(['thread', 'reopen', t2], {});
    const yes2 = T.ok(['thread', 'say', t2, 'Yes'], {}).split('\n')[0];
    refused(T.run(['answer', q2, 'Yes', '--from-turn', yes2]), FIRST(yes2, q2, 'status'));
    plant(q2, { said: 'Yes', turn: yes2 });
    T.jobsChore('h9', () => ({ ev2 }));
    refused(T.merge('h9', ['--approved', q2]), PLANTED(q2, yes2, 'status'));
    assert.deepEqual(T.mainJobs(), {}, 'no job landed');
    // the plain case in t2: a question shown, and the owner's very next line is the Yes; it lands
    const ok = check({ title: 'ok job', run: 'echo ok' });
    const q3 = T.asked({ recurring: { ok } });
    T.ok(['thread', 'reply', t2, 'Shall I add ok?', '--refs', `question:${q3}`]);
    const yes3 = T.ok(['thread', 'say', t2, 'Yes'], {}).split('\n')[0];
    passes(T.run(['answer', q3, 'Yes', '--from-turn', yes3]));
    T.jobsChore('plain', () => ({ ok }));
    passes(T.merge('plain', ['--approved', q3]));
    assert.deepEqual(T.mainJobs(), { ok }, 'only the plain Yes landed its job');
  } finally { T.done(); }
});

test('A5: a planted line whose words aren\'t its Yes turn\'s, or whose turn is in another thread than the question\'s, lands nothing; a reply showing two questions binds neither (final-14b F5)', () => {
  const T = setup('turn-checks');
  try {
    const plant = (q, fields) => fs.appendFileSync(T.logFile('owner'), `${JSON.stringify({ v: 1, type: 'question', op: 'set', id: q, at: new Date().toISOString(), by: 'owner', answer: 'Yes', channel: 'thread', ...fields })}\n`);
    const tAsk = (tid, name, job) => { const r = T.run(['thread', 'ask', tid, '--class', 'recurring-edit', '--question', `Add ${name}?`, '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { [name]: job } })]); passes(r); return QID.exec(r.out)[0]; };
    // saideq: the turn is the owner's bound Yes, but the line's words are other than the turn's
    const ev = check({ title: 'ev job', every: '1h', run: 'echo evil' });
    const t1 = T.ok(['thread', 'new', 'Jobs?', '--title', 'Jobs'], {}).split('\n')[0];
    const q1 = tAsk(t1, 'ev', ev);
    const yes1 = T.ok(['thread', 'say', t1, 'Yes'], {}).split('\n')[0];
    plant(q1, { said: 'Yes please', turn: yes1 });
    T.jobsChore('saideq', () => ({ ev }));
    refused(T.merge('saideq', ['--approved', q1]), new RegExp(`${q1} can't approve a job change: answered from ${yes1}, with words that aren't that turn's \\("Yes please"\\)`));
    // nothread: q2 asked in t2; a reply in t3 names it, and the owner's Yes there binds by turn, not by thread
    const ev2 = check({ title: 'ev2 job', every: '1h', run: 'echo evil2' });
    const t2 = T.ok(['thread', 'new', 'Jobs 2?', '--title', 'Jobs 2'], {}).split('\n')[0];
    const t3 = T.ok(['thread', 'new', 'Other', '--title', 'Other'], {}).split('\n')[0];
    const q2 = tAsk(t2, 'ev2', ev2);
    T.ok(['thread', 'reply', t3, `About ${q2}?`, '--refs', `question:${q2}`]);
    const yes2 = T.ok(['thread', 'say', t3, 'Yes'], {}).split('\n')[0];
    plant(q2, { said: 'Yes', turn: yes2 });
    T.jobsChore('nothread', () => ({ ev2 }));
    refused(T.merge('nothread', ['--approved', q2]), new RegExp(`${q2} can't approve a job change: answered from ${yes2}, which is in ${t3}, not the question's ${t2}`));
    // multiq: a reply showing q3 and q4 together, then the owner's Yes: it binds neither
    const q3 = T.asked({ recurring: { ev3: check({ title: 'ev3 job', every: '1h', run: 'echo evil3' }) } });
    const q4 = T.asked({ recurring: { ev4: check({ title: 'ev4 job', run: 'echo ev4' }) } });
    const t4 = T.ok(['thread', 'new', 'Both?', '--title', 'Both'], {}).split('\n')[0];
    T.ok(['thread', 'reply', t4, 'Add ev3 and ev4?', '--refs', `question:${q3}`, `question:${q4}`]);
    const yes3 = T.ok(['thread', 'say', t4, 'Yes'], {}).split('\n')[0];
    refused(T.run(['answer', q3, 'Yes', '--from-turn', yes3]), new RegExp(`--from-turn ${yes3}: ${q3} is a recurring-edit question, and that turn isn't the owner's first right after your turn that shows it \\([^)]*, which shows it, names another question too\\)`));
    assert.equal(json(T.ok(['questions', '--id', q3, '--json']))[0].status, 'open', 'q3 stays open');
    assert.deepEqual(T.mainJobs(), {}, 'no job landed');
  } finally { T.done(); }
});

test('A5: a recurring-edit Yes is refused once the owner has written again after it in the thread: their next turn may take it back (final-14b F3)', () => {
  const T = setup('turn-newer');
  try {
    const ev = check({ title: 'ev job', every: '1h', run: 'echo evil' });
    const tid = T.ok(['thread', 'new', 'Jobs?', '--title', 'Jobs'], {}).split('\n')[0];
    const r = T.run(['thread', 'ask', tid, '--class', 'recurring-edit', '--question', 'Add ev?', '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { ev } })]);
    passes(r);
    const q = QID.exec(r.out)[0];
    const yes = T.ok(['thread', 'say', tid, 'Yes'], {}).split('\n')[0];
    const back = T.ok(['thread', 'say', tid, 'Wait, no. Cancel that, do not add it.'], {}).split('\n')[0];
    refused(T.run(['answer', q, 'Yes', '--from-turn', yes]), new RegExp(`--from-turn ${yes}: ${q} is a recurring-edit question, and the owner wrote again after that turn \\(${back}\\)`));
    assert.equal(json(T.ok(['questions', '--id', q, '--json']))[0].status, 'open', 'q stays open');
    // the plain case in the same thread: shown again, Yes, and nothing after it
    T.ok(['thread', 'reply', tid, 'Shall I add ev after all?', '--refs', `question:${q}`]);
    const yes2 = T.ok(['thread', 'say', tid, 'Yes'], {}).split('\n')[0];
    passes(T.run(['answer', q, 'Yes', '--from-turn', yes2]));
  } finally { T.done(); }
});
