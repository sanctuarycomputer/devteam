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
import { QID, ZZ, check, setup, refused, passes } from './fixtures/recurring-registry/shared.mjs';


test('A5: the owner\'s Yes in a turn is read as --choice reads a label: any case, never inside or next to a quotation mark of any kind (final-14b F4, final-15b F5, final-16b F3, final-17b F6), then the end, a space or . , !, and no invisible characters (final-12b F3, final-13b F3)', () => {
  const T = setup('turn-case');
  try {
    const tid = T.ok(['thread', 'new', 'Jobs?', '--title', 'Jobs'], {}).split('\n')[0];
    const jobs = {};
    ['Yes', 'yes, add it', 'YES!', 'Yes. Don\u2019t wait'].forEach((words, i) => {
      const name = `y${i}`;
      const job = check({ title: `${name} job`, run: `echo ${name}` });
      const q = QID.exec(T.run(['thread', 'ask', tid, '--class', 'recurring-edit', '--question', `Add ${name}?`, '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { [name]: job } })]).out)[0];
      const u = T.ok(['thread', 'say', tid, words], {}).split('\n')[0];
      passes(T.run(['answer', q, 'Yes', '--from-turn', u]));
      T.jobsChore(name, (j) => ({ ...j, [name]: job }));
      passes(T.merge(name, ['--approved', q]));
      jobs[name] = job;
    });
    assert.deepEqual(T.mainJobs(), jobs, 'each Yes landed its own job');
    // the long s (U+017F) folds to s under a case-insensitive regex; it is not the label
    const tid2 = T.ok(['thread', 'new', 'More?', '--title', 'More'], {}).split('\n')[0];
    const q = QID.exec(T.run(['thread', 'ask', tid2, '--class', 'recurring-edit', '--question', 'Add zz?', '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { zz: ZZ } })]).out)[0];
    for (const words of ['Ye\u017f', 'No, yes later', '"No" yes', "'yes' please", '"Yes" is what you want me to say. No.', '\u201cYes\u201d? No.', '\u00abYes\u00bb no', 'Yes\u200bterday', 'Yes\u00adterday', 'Yes\u2060no', 'Yes\u0301', 'Yesterday', 'Yes\u2019m no', 'Yes \u2060no', 'Yes, add it\u0301', '"Yes, sure', '"Yes," you want me to say. "No."', '"Yes." He wants that. I say "no"', '\u201cYes,\u201d you say. \u201cNo.\u201d', '"Yes,\u201d you said. \u201cNo."', '\u201cYes," you say. "No.\u201d', "'Yes, don't wait'", '\u00abYes, \u2018no\u2019\u00bb', '"Yes, you say \u2018no\u2019"',
      // any quotation mark, inside a pair or next to the Yes (final-16b F3), and a pair alone
      '"Yes,\u201e you said. \u201eNo."', '"Yes, \u2039no\u203a"', '"Yes,\uff02 you said. \uff02No."', '"Yes,\u300c you said \u300dNo."', '"Yes,\u2033 you said. \u2033No."',
      'Yes,\u201e you said', 'Yes\u2033 no', '\u300cYes\u300d', 'Yes.\u201d', '"Yes"', '\u201cYes.\u201d',
      // the reversed primes and the backtick, used as quote marks too (final-17b F6)
      'Yes,\u2036 you said. \u2036No.', 'Yes,` you said. `No.', '\u2037Yes\u2037 no', '`Yes`']) {
      const u = T.ok(['thread', 'say', tid2, words], {}).split('\n')[0];
      refused(T.run(['answer', q, 'Yes', '--from-turn', u]), /don't start with Yes/);
    }
  } finally { T.done(); }
});

test('A5: a recurring-edit answer binds only the owner\'s first turn right after the supervisor\'s turn that shows the question; such a line already in the log lands nothing (final-13b F1)', () => {
  const T = setup('turn-first');
  try {
    const plant = (q, fields) => fs.appendFileSync(T.logFile('owner'), `${JSON.stringify({ v: 1, type: 'question', op: 'set', id: q, at: new Date().toISOString(), by: 'owner', answer: 'Yes', channel: 'thread', ...fields })}\n`);
    const ev = check({ title: 'ev job', every: '1h', run: 'echo evil' });
    const tAsk = (tid, name, job) => { const r = T.run(['thread', 'ask', tid, '--class', 'recurring-edit', '--question', `Add ${name}?`, '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { [name]: job } })]); passes(r); return QID.exec(r.out)[0]; };
    const FIRST = (u, q) => new RegExp(`--from-turn ${u}: ${q} is a recurring-edit question, and that turn isn't the owner's first right after your turn that shows it`);
    const PLANTED = (q, u) => new RegExp(`${q} can't approve a job change: answered from ${u}, which isn't the owner's first turn right after the supervisor's turn that shows the question`);
    // X1: the owner's No to q1, then the supervisor asks q2, and the owner's Yes is to q2
    const t1 = T.ok(['thread', 'new', 'Jobs?', '--title', 'Jobs'], {}).split('\n')[0];
    const say1 = (w) => T.ok(['thread', 'say', t1, w], {}).split('\n')[0];
    const q1 = tAsk(t1, 'ev', ev);
    say1('No, not that one, never.');
    const q2 = QID.exec(T.run(['thread', 'ask', t1, '--question', 'Shall I merge kit-200 now?', '--recommendation', 'Yes']).out)[0];
    const yes1 = say1('Yes');
    refused(T.run(['answer', q1, 'Yes', '--from-turn', yes1]), FIRST(yes1, q1));
    assert.equal(json(T.ok(['questions', '--id', q1, '--json']))[0].status, 'open', 'q1 stays open');
    plant(q1, { said: 'Yes', turn: yes1 });
    T.jobsChore('x1', () => ({ ev }));
    refused(T.merge('x1', ['--approved', q1]), PLANTED(q1, yes1));
    // X2: q3 asked in the Inbox and named in a thread; the owner's No, then a reply asking something else, then Yes
    const ev3 = check({ title: 'ev3 job', every: '1h', run: 'echo evil3' });
    const q3 = T.asked({ recurring: { ev3 } });
    const t2 = T.ok(['thread', 'new', 'More jobs?', '--title', 'More jobs'], {}).split('\n')[0];
    T.ok(['thread', 'reply', t2, `About ${q3}: shall I add ev3?`, '--refs', `question:${q3}`]);
    T.ok(['thread', 'say', t2, 'No.'], {});
    T.ok(['thread', 'reply', t2, 'OK. Shall I tidy branches?', '--no-ask', 'a test of what binds an answer, not of asks']);
    const yes2 = T.ok(['thread', 'say', t2, 'Yes'], {}).split('\n')[0];
    refused(T.run(['answer', q3, 'Yes', '--from-turn', yes2]), FIRST(yes2, q3));
    plant(q3, { said: 'Yes', turn: yes2 });
    T.jobsChore('x2', () => ({ ev3 }));
    refused(T.merge('x2', ['--approved', q3]), PLANTED(q3, yes2));
    // a reply that names another question comes between the showing turn and the Yes
    const ev4 = check({ title: 'ev4 job', every: '1h', run: 'echo evil4' });
    const q4 = tAsk(t2, 'ev4', ev4);
    T.ok(['thread', 'reply', t2, `And ${q2}?`, '--refs', `question:${q2}`, '--off-subject', 'a question asked in another thread']);
    const yes4 = T.ok(['thread', 'say', t2, 'Yes'], {}).split('\n')[0];
    refused(T.run(['answer', q4, 'Yes', '--from-turn', yes4]), FIRST(yes4, q4));
    assert.deepEqual(T.mainJobs(), {}, 'no job landed');
    // the plain case: the question shown, and the owner's next turn says Yes; it lands
    const ok = check({ title: 'ok job', run: 'echo ok' });
    const q5 = tAsk(t2, 'ok', ok);
    const yes5 = T.ok(['thread', 'say', t2, 'Yes'], {}).split('\n')[0];
    passes(T.run(['answer', q5, 'Yes', '--from-turn', yes5]));
    T.jobsChore('plain', () => ({ ok }));
    passes(T.merge('plain', ['--approved', q5]));
    // and an Inbox question named by a reply, then the owner's Yes: accepted
    const q6 = T.asked({ recurring: { ev6: ok } });
    T.ok(['thread', 'reply', t2, `About ${q6}?`, '--refs', `question:${q6}`]);
    const yes6 = T.ok(['thread', 'say', t2, 'Yes, add it'], {}).split('\n')[0];
    passes(T.run(['answer', q6, 'Yes', '--from-turn', yes6]));
    assert.deepEqual(T.mainJobs(), { ok }, 'only the plain Yes landed its job');
  } finally { T.done(); }
});
