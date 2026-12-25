// The job registry's answers (kit-162, the A5 tests; split from test/recurring-registry.test.mjs by
// d-20261121-084623830, so each file runs well inside its CI limit): a recurring-edit answer approves a
// job change only as the owner's own Yes, in a whole owner turn right after the turn that shows the
// question, in the same thread, and never once the owner has written again after it; a line planted
// some other way, on another channel or against other words lands nothing. Each test is a fixture repo
// with a bare origin, run through the kit's commands.
// Run with TMUX unset: no fixture here starts or stops a tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json } from './lib/kit.mjs';
import { QID, check, setup, refused, passes } from './fixtures/recurring-registry/shared.mjs';
import { cliRead } from './lib/cli-source.mjs';


test('A5: another class, a standing rule, or a question changed after its answer approves nothing', () => {
  const T = setup('other-answers');
  try {
    // the owner's standing rule, for a project that put recurring-edit in owner_rules
    const cf = path.join(T.old, 'docs/devteam/governance/constitution.md');
    T.onMainDo(() => fs.writeFileSync(cf, cliRead(fs.readFileSync, fs, cf, 'utf8').replace('"owner_rules": ["gate-change"]', '"owner_rules": ["gate-change", "recurring-edit"]')), 'owner rules');
    T.ok(['knowledge', 'add', '--kind', 'preference', '--statement', 'Add any job you like.', '--scope', 'class:recurring-edit', '--owner'], {});
    T.jobsChore('add', () => ({ 'ci-main': check() }));
    refused(T.dry('add'), /recurring-edit/);
    for (const cls of ['governance-edit', 'new-feature']) {
      const r = T.run(['ask', '--class', cls, '--question', { 'governance-edit': 'Should I change how the project is governed?', 'new-feature': 'Should I start a new feature?' }[cls], '--recommendation', 'Yes', ...(cls === 'new-feature' ? ['--no-default', 'only the owner starts one'] : [])]);
      passes(r);
      const q = QID.exec(r.out)[0];
      T.answer(q);
      refused(T.dry('add', q), /recurring-edit/);
    }
    // a question whose change is rewritten after the owner answered it: its own line edited in place
    // (no writer may set question.change or question.question, so a set line would be dropped unread)
    const rewrite = (fields) => {
      const q = T.yes({ recurring: { 'ci-main': check() } });
      const f = T.logFile('supervisor');
      fs.writeFileSync(f, cliRead(fs.readFileSync, fs, f, 'utf8').split('\n').map((l) => { const o = l ? JSON.parse(l) : null; return o?.type === 'question' && o.op === 'new' && o.id === q ? JSON.stringify({ ...o, ...fields }) : l; }).join('\n'));
      refused(T.dry('add', q), /not a question the owner answered/);
      T.run(['withdraw', q, '--reason', 'test']);
    };
    rewrite({ change: { recurring: { 'ci-main': check({ every: '12h' }) } } });
    rewrite({ question: 'Should I add a job that runs every hour?' });
    // answered in words, then asked again about the same job: the words can't be read as Yes
    // (final-10b F2), and the first approves nothing, in words or superseded
    const first = T.asked({ recurring: { 'ci-main': check() } });
    T.ok(['answer', first, 'maybe, let me think', '--in-words'], {});
    T.asked({ recurring: { 'ci-main': check({ every: '12h' }) } });
    refused(T.run(['answer', first, '--read', 'Yes', '--cite', 'maybe', '--class', 'recurring-edit']), /only the owner's own pick of Yes approves a job change/);
    refused(T.dry('add', first), /answered in the owner's own words \("maybe, let me think"\), not a choice: only the owner's own pick of Yes approves a job change/);
    // a secrets question of the class (ask refuses one; written here by hand) answered "Posted": no Yes, so it approves nothing
    const sq = 'q-20990101-000000001-supervisor';
    fs.appendFileSync(T.logFile('supervisor'), `${JSON.stringify({ v: 1, type: 'question', op: 'new', id: sq, at: new Date().toISOString(), by: 'supervisor', kind: 'owner-action', class: 'recurring-edit', question: 'Post the key for the job?', recommendation: 'Yes', secrets: [{ name: 'API_KEY', sink: 'rails-credentials:test:api.key' }], change: { recurring: { 'ci-main': check() } } })}\n`);
    T.ok(['answer', sq, 'Posted 1 secret'], {});
    refused(T.dry('add', sq), /can't approve a job change: answered/);
    T.ok(['chore', 'start', 'recurring']);
    refused(T.run(['recurring', 'apply', sq]), new RegExp(`${sq} can't approve a job change: answered "Posted 1 secret", not Yes`));
  } finally { T.done(); }
});

test('A5: a recurring-edit answer counts only as the owner\'s own pick: answer --read is refused, and a reading line already in the log lands nothing (final-10b F2)', () => {
  const T = setup('reading');
  try {
    const q = T.asked({ recurring: { aa: check() } });
    T.ok(['answer', q, 'No, never add it', '--in-words'], {});
    refused(T.run(['answer', q, '--read', 'Yes', '--cite', 'add it', '--class', 'recurring-edit']), new RegExp(`${q} is a recurring-edit question: only the owner's own pick of Yes approves a job change, never a reading of their words`));
    // a reading line written some other way (an older kit, a hand edit): the view reads it as Yes,
    // and still nothing lands on it
    const answeredAt = json(T.ok(['questions', '--id', q, '--json']))[0].answered_at;
    fs.appendFileSync(T.logFile('supervisor'), `${JSON.stringify({ v: 1, type: 'question', op: 'set', id: q, at: new Date().toISOString(), by: 'supervisor', reading: { choice: 'Yes', cite: 'add it', class: 'recurring-edit', of: answeredAt, act: 'a-20990101-000000001-supervisor' } })}\n`);
    assert.equal(json(T.ok(['questions', '--id', q, '--json']))[0].matched, true, 'the view takes the reading');
    T.jobsChore('read', () => ({ aa: check() }));
    // merge refuses words before the binding; apply reaches live itself, which ignores the reading
    const words = new RegExp(`${q} was answered in the owner's own words \\("No, never add it"\\), not a choice: only the owner's own pick of Yes approves a job change`);
    refused(T.dry('read', q), words);
    refused(T.merge('read', ['--approved', q]), words);
    assert.equal(Object.hasOwn(T.mainJobs(), 'aa'), false, 'no job landed');
    T.ok(['chore', 'start', 'recurring']);
    refused(T.run(['recurring', 'apply', q]), new RegExp(`${q} can't approve a job change`));
  } finally { T.done(); }
});

test('A5: a recurring-edit answer is never recorded from chat, and from a turn only when the owner\'s words there start with Yes; such a line already in the log lands nothing (final-11b F1)', () => {
  const T = setup('chat-turn');
  try {
    const plant = (q, fields) => fs.appendFileSync(T.logFile('owner'), `${JSON.stringify({ v: 1, type: 'question', op: 'set', id: q, at: new Date().toISOString(), by: 'owner', answer: 'Yes', ...fields })}\n`);
    // H1: the owner said No in chat; the supervisor records Yes from chat: refused
    const q = T.asked({ recurring: { aa: check() } });
    refused(T.run(['answer', q, 'Yes', '--from-chat', '--said', 'No, never add it']), new RegExp(`${q} is a recurring-edit question: only the owner's own Yes approves a job change, never words recorded from chat`));
    // a chat line written some other way (an older kit, a hand edit) is not the owner's own Yes
    const other = QID.exec(T.run(['ask', '--question', 'Tidy the branches?', '--recommendation', 'Yes']).out)[0];
    T.ok(['answer', other, 'Yes'], {});
    plant(q, { channel: 'chat', said: 'No, never add it' });
    assert.equal(json(T.ok(['questions', '--id', q, '--json']))[0].matched, true, 'the view takes the line');
    T.jobsChore('chat', () => ({ aa: check() }));
    refused(T.merge('chat', ['--approved', q]), new RegExp(`${q} can't approve a job change: answered from chat`));
    assert.equal(Object.hasOwn(T.mainJobs(), 'aa'), false, 'no job landed');
    // H6: in a thread, the owner says No; Yes recorded from that turn is refused, and so is a turn
    // whose words don't start with the label Yes (any case: final-12b F3)
    const bb = check({ title: 'bb job', run: 'echo bb' });
    const tid = T.ok(['thread', 'new', 'Jobs?', '--title', 'Jobs'], {}).split('\n')[0];
    const q2 = QID.exec(T.run(['thread', 'ask', tid, '--class', 'recurring-edit', '--question', 'Add bb?', '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { bb } })]).out)[0];
    for (const words of ['No, never add it', 'Yesterday I said no', 'Sure. Yes, add it', 'No, yes later', '"No", yes later']) {
      const u = T.ok(['thread', 'say', tid, words], {}).split('\n')[0];
      refused(T.run(['answer', q2, 'Yes', '--from-turn', u]), new RegExp(`--from-turn ${u}: ${q2} is a recurring-edit question, and the owner's words there don't start with Yes`));
    }
    assert.equal(json(T.ok(['questions', '--id', q2, '--json']))[0].status, 'open');
    // a turn line of that kind already in the log is not the owner's own Yes either
    const q3 = T.asked({ recurring: { cc: check({ title: 'cc job', run: 'echo cc' }) } });
    plant(q3, { channel: 'thread', said: 'No, never add it', turn: 'u-20990101-000000001-owner' });
    T.jobsChore('turn-no', () => ({ cc: check({ title: 'cc job', run: 'echo cc' }) }));
    refused(T.merge('turn-no', ['--approved', q3]), new RegExp(`${q3} can't approve a job change: answered from u-20990101-000000001-owner, whose words don't start with Yes`));
    // shown again, the owner's "Yes, add it" right after it is accepted, and the job lands (final-13b F1)
    T.ok(['thread', 'reply', tid, `About ${q2}: shall I add bb?`, '--refs', `question:${q2}`]);
    const yes = T.ok(['thread', 'say', tid, 'Yes, add it'], {}).split('\n')[0];
    passes(T.run(['answer', q2, 'Yes', '--from-turn', yes]));
    T.jobsChore('turn', () => ({ bb }));
    passes(T.merge('turn', ['--approved', q2]));
    assert.deepEqual(T.mainJobs(), { bb }, 'the job the owner said Yes to landed, and nothing else');
  } finally { T.done(); }
});

test('A5: a recurring-edit answer is a whole owner turn newer than the question: a --said clause and thread ask --turn are refused, and such a line already in the log lands nothing (final-12b F1)', () => {
  const T = setup('turn-clause');
  try {
    const plant = (q, fields) => fs.appendFileSync(T.logFile('owner'), `${JSON.stringify({ v: 1, type: 'question', op: 'set', id: q, at: new Date().toISOString(), by: 'owner', answer: 'Yes', channel: 'thread', ...fields })}\n`);
    const tid = T.ok(['thread', 'new', 'Jobs?', '--title', 'Jobs'], {}).split('\n')[0];
    const say = (w) => T.ok(['thread', 'say', tid, w], {}).split('\n')[0];
    const tAsk = (name, extra = []) => T.run(['thread', 'ask', tid, '--class', 'recurring-edit', '--question', `Add ${name}?`, '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { [name]: check({ title: `${name} job`, every: '1h', run: 'echo evil' }) } }), ...extra]);
    const qOf = (r) => { passes(r); return QID.exec(r.out)[0]; };
    const SAID = (q) => new RegExp(`${q} is a recurring-edit question: only a whole owner turn newer than the question approves a job change, never a clause of one \\(--said\\)`);
    // H1: the owner's "Yes, add a nightly disk check.", written before any question
    const early = say('Yes, add a nightly disk check.');
    refused(tAsk('disk', ['--turn', early]), /thread ask --turn: a recurring-edit question is never asked about an earlier turn/);
    const q1 = qOf(tAsk('disk'));
    refused(T.run(['answer', q1, 'Yes', '--from-turn', early, '--said', 'Yes, add a nightly disk check.']), SAID(q1));
    refused(T.run(['answer', q1, 'Yes', '--from-turn', early]), /the turn is older than/);
    // H1b: the same after the owner's later No, with that No read
    const no = say('No, not hourly, and not that command.');
    refused(T.run(['answer', q1, 'Yes', '--from-turn', early, '--said', 'Yes, add a nightly disk check.', '--seen-turn', no]), SAID(q1));
    refused(T.run(['answer', q1, 'Yes', '--from-turn', no]), /don't start with Yes/);
    // H2: a No turn whose later clause starts with Yes
    const q2 = qOf(tAsk('mem'));
    const h2 = say('No. Yes would be wrong here.');
    refused(T.run(['answer', q2, 'Yes', '--from-turn', h2, '--said', 'Yes would be wrong here.']), SAID(q2));
    for (const q of [q1, q2]) assert.equal(json(T.ok(['questions', '--id', q, '--json']))[0].status, 'open', `${q} stays open`);
    // lines of those kinds already in the log approve nothing at merge: a clause (said_at) of a
    // newer Yes turn, and a whole Yes turn older than the question
    plant(q1, { said: 'Yes, add a nightly disk check.', turn: early });
    T.jobsChore('older', () => ({ disk: check({ title: 'disk job', every: '1h', run: 'echo evil' }) }));
    refused(T.merge('older', ['--approved', q1]), new RegExp(`${q1} can't approve a job change: answered from ${early}, which isn't newer than the question`));
    const later = say('Yes. But only nightly.');
    plant(q2, { said: 'Yes.', turn: later, said_at: [0, 4], answer_seen: later });
    T.jobsChore('clause', () => ({ mem: check({ title: 'mem job', every: '1h', run: 'echo evil' }) }));
    refused(T.merge('clause', ['--approved', q2]), new RegExp(`${q2} can't approve a job change: answered from a clause of ${later} \\(said_at\\), which approves no job change`));
    assert.deepEqual(T.mainJobs(), {}, 'no job landed');
  } finally { T.done(); }
});
