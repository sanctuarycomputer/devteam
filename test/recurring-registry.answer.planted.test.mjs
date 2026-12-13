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

// the helpers the round-18 tests share (final-18b)
const threadKit = (T) => ({
  tAsk: (tid, name, job) => { const r = T.run(['thread', 'ask', tid, '--class', 'recurring-edit', '--question', `Add ${name}?`, '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { [name]: job } })]); passes(r); return QID.exec(r.out)[0]; },
  pAsk: (tid, words) => { const r = T.run(['thread', 'ask', tid, '--question', words, '--recommendation', 'Yes']); passes(r); return QID.exec(r.out)[0]; },
  say: (tid, w) => T.ok(['thread', 'say', tid, w], {}).split('\n')[0],
  newT: (title) => T.ok(['thread', 'new', title, '--title', title], {}).split('\n')[0],
  job: (n) => check({ title: `${n} job`, run: `echo ${n}` }),
  turnOf: (uid) => json(T.ok(['log', '--type', 'turn', '--json'])).find((x) => x.id === uid),
  // an answer line from the Yes turn, as cmdAnswer writes it, appended by hand to the owner's log
  plant: (qid, uid, text, at) => fs.appendFileSync(T.logFile('owner'), `${JSON.stringify({ v: 1, type: 'question', op: 'set', id: qid, at, by: 'owner', answer: 'Yes', channel: 'thread', said: text, turn: uid })}\n`),
});


test('A5: a thread line in the very millisecond of the showing turn or of the Yes counts as between them: a tie never binds (final-16b F6)', () => {
  const T = setup('turn-tie');
  try {
    const tAsk = (tid, name, job) => { const r = T.run(['thread', 'ask', tid, '--class', 'recurring-edit', '--question', `Add ${name}?`, '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { [name]: job } })]); passes(r); return QID.exec(r.out)[0]; };
    const job = (n) => check({ title: `${n} job`, run: `echo ${n}` });
    const atOf = (id) => json(T.ok(['log', '--type', 'turn', '--json'])).find((x) => x.id === id).created_at;
    const ready = (tid, at) => fs.appendFileSync(T.logFile('supervisor'), `${JSON.stringify({ v: 1, type: 'thread', op: 'set', id: tid, at, by: 'supervisor', ready: { outcome: 'Shall I resolve this?', at } })}\n`);
    const TIE = (u, q) => new RegExp(`--from-turn ${u}: ${q} is a recurring-edit question, and that turn isn't the owner's first right after your turn that shows it \\(the supervisor's resolve proposal, a thread ready line,[^)]* comes between`);
    // a resolve proposal planted at the Yes's own millisecond
    const t1 = T.ok(['thread', 'new', 'Jobs', '--title', 'Jobs'], {}).split('\n')[0];
    const q1 = tAsk(t1, 'c1', job('c1'));
    const y1 = T.ok(['thread', 'say', t1, 'Yes'], {}).split('\n')[0];
    ready(t1, atOf(y1));
    refused(T.run(['answer', q1, 'Yes', '--from-turn', y1]), TIE(y1, q1));
    // and one at the showing turn's own millisecond
    const t2 = T.ok(['thread', 'new', 'Jobs 2', '--title', 'Jobs 2'], {}).split('\n')[0];
    const q2 = tAsk(t2, 'c2', job('c2'));
    const show = json(T.ok(['log', '--type', 'turn', '--json'])).find((x) => x.thread === t2 && x.question === q2);
    ready(t2, show.created_at);
    const y2 = T.ok(['thread', 'say', t2, 'Yes'], {}).split('\n')[0];
    refused(T.run(['answer', q2, 'Yes', '--from-turn', y2]), TIE(y2, q2));
  } finally { T.done(); }
});

test('A5: a supervisor reply after the owner\'s Yes doesn\'t block it, and an owner turn in the same millisecond as the Yes counts as after it (final-15b F6)', () => {
  const T = setup('turn-after');
  try {
    const tAsk = (tid, name, job) => { const r = T.run(['thread', 'ask', tid, '--class', 'recurring-edit', '--question', `Add ${name}?`, '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { [name]: job } })]); passes(r); return QID.exec(r.out)[0]; };
    const job = (n) => check({ title: `${n} job`, run: `echo ${n}` });
    // laterany: the owner's Yes, then the supervisor's reply; the answer from the Yes is accepted
    const t1 = T.ok(['thread', 'new', 'Jobs?', '--title', 'Jobs'], {}).split('\n')[0];
    const q1 = tAsk(t1, 'b1', job('b1'));
    const y1 = T.ok(['thread', 'say', t1, 'Yes'], {}).split('\n')[0];
    T.ok(['thread', 'reply', t1, 'Thanks: I will add it.']);
    passes(T.run(['answer', q1, 'Yes', '--from-turn', y1]));
    // samems: an owner turn written in the very millisecond of the Yes (a planted line, its id one
    // millisecond on) counts as after it, so the Yes is refused
    const t2 = T.ok(['thread', 'new', 'Jobs 2?', '--title', 'Jobs 2'], {}).split('\n')[0];
    const q2 = tAsk(t2, 'b2', job('b2'));
    const y2 = T.ok(['thread', 'say', t2, 'Yes'], {}).split('\n')[0];
    const at = json(T.ok(['log', '--type', 'turn', '--json'])).find((x) => x.id === y2).created_at;
    const same = y2.replace(/-(\d{9})-owner$/, (m, d) => `-${String(Number(d) + 1).padStart(9, '0')}-owner`);
    fs.appendFileSync(T.logFile('owner'), `${JSON.stringify({ v: 1, type: 'turn', op: 'new', id: same, at, by: 'owner', channel: 'cli', thread: t2, text: 'Wait, no.' })}\n`);
    refused(T.run(['answer', q2, 'Yes', '--from-turn', y2]), new RegExp(`--from-turn ${y2}: ${q2} is a recurring-edit question, and the owner wrote again after that turn \\(${same}\\)`));
  } finally { T.done(); }
});

test('A5: a planted line on a channel the kit never writes for an owner\'s answer lands nothing (final-14b F7)', () => {
  const T = setup('turn-channel');
  try {
    for (const [i, ch] of ['Thread', 'thread ', 'terminal', undefined, null, 7].entries()) {
      const tid = T.ok(['thread', 'new', `Jobs ${i}?`, '--title', `Jobs ${i}`], {}).split('\n')[0];
      const name = `ch${i}`;
      const job = check({ title: `${name} job`, every: '1h', run: `echo ${name}` });
      const r = T.run(['thread', 'ask', tid, '--class', 'recurring-edit', '--question', `Add ${name}?`, '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { [name]: job } })]);
      passes(r);
      const q = QID.exec(r.out)[0];
      const no = T.ok(['thread', 'say', tid, 'No, never.'], {}).split('\n')[0];
      fs.appendFileSync(T.logFile('owner'), `${JSON.stringify({ v: 1, type: 'question', op: 'set', id: q, at: new Date().toISOString(), by: 'owner', answer: 'Yes', channel: ch, said: 'Yes', turn: no })}\n`);
      T.jobsChore(name, () => ({ [name]: job }));
      refused(T.merge(name, ['--approved', q]), new RegExp(`${q} can't approve a job change: answered on channel ${JSON.stringify(ch ?? null).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, which the kit never writes for an owner's answer`));
    }
    assert.deepEqual(T.mainJobs(), {}, 'no job landed');
  } finally { T.done(); }
});

test('A5: a recurring-edit line from a turn is read against that turn\'s own words: a planted Yes on a No turn lands nothing (final-13b F2)', () => {
  const T = setup('turn-words');
  try {
    const ev = check({ title: 'ev job', every: '1h', run: 'echo evil' });
    const tid = T.ok(['thread', 'new', 'Jobs?', '--title', 'Jobs'], {}).split('\n')[0];
    const q = QID.exec(T.run(['thread', 'ask', tid, '--class', 'recurring-edit', '--question', 'Add ev?', '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { ev } })]).out)[0];
    const no = T.ok(['thread', 'say', tid, 'No, never add it.'], {}).split('\n')[0];
    // X3: the line says Yes, the turn it cites says No
    fs.appendFileSync(T.logFile('owner'), `${JSON.stringify({ v: 1, type: 'question', op: 'set', id: q, at: new Date().toISOString(), by: 'owner', answer: 'Yes', channel: 'thread', said: 'Yes', turn: no })}\n`);
    T.jobsChore('x3', () => ({ ev }));
    refused(T.merge('x3', ['--approved', q]), new RegExp(`${q} can't approve a job change: answered from ${no}, whose words don't start with Yes \\("No, never add it\\."\\)`));
    assert.deepEqual(T.mainJobs(), {}, 'no job landed');
  } finally { T.done(); }
});

test('A5: a question shown in the Yes\'s thread by a turn (thread reply --refs question:<id>) is in that thread wherever it was asked: the owner\'s card answer to it after the Yes refuses the Yes, and a planted answer line lands nothing (final-18b F1, H1, H1b, d-20261121-123409608)', () => {
  const T = setup('turn-shown18');
  try {
    const { tAsk, pAsk, say, newT, job, turnOf, plant } = threadKit(T);
    const shownCase = (name, q2, t1) => {
      T.ok(['thread', 'reply', t1, `About ${q2}: shall I restart it?`, '--refs', `question:${q2}`]);
      const q1 = tAsk(t1, name, job(name));
      const y = say(t1, 'Yes');
      T.ok(['answer', q2, 'No. And cancel that job too, do not add it.'], {});
      refused(T.run(['answer', q1, 'Yes', '--from-turn', y]), new RegExp(`--from-turn ${y}: ${q1} is a recurring-edit question, and the owner wrote again after that turn \\(their answer to ${q2}, at [^)]*\\)`));
      assert.equal(json(T.ok(['questions', '--id', q1, '--json']))[0].status, 'open', `${q1} stays open`);
      plant(q1, y, turnOf(y).text, new Date().toISOString());
      assert.equal(json(T.ok(['questions', '--id', q1, '--json']))[0].matched, true, 'the view takes the planted line');
      T.jobsChore(name, (j) => ({ ...j, [name]: job(name) }));
      const AFTER = new RegExp(`${q1} can't approve a job change: answered from ${y}, after which the owner wrote again in ${t1} before the answer was recorded \\(their answer to ${q2}, at [^)]*\\)`);
      refused(T.dry(name, q1), AFTER);
      refused(T.merge(name, ['--approved', q1]), AFTER);
      assert.equal(Object.hasOwn(T.mainJobs(), name), false, `${name} did not land`);
    };
    // H1: an Inbox question (no thread), shown in t1
    const ra = T.run(['ask', '--question', 'Also restart the dashboard?', '--recommendation', 'Yes']);
    passes(ra);
    shownCase('h1', QID.exec(ra.out)[0], newT('Jobs'));
    // H1b: a question asked in another thread, shown in t1
    const t9 = newT('Other');
    shownCase('h1b', pAsk(t9, 'Also restart the hub?'), newT('Jobs b'));
    assert.deepEqual(T.mainJobs(), {}, 'nothing landed');
  } finally { T.done(); }
});

test('A5: only the owner\'s answer to a question of the Yes\'s thread refuses the Yes: a secrets post on it (secrets_posted, no answer) or a reading_void line doesn\'t, so the Yes is accepted and lands (final-18b F4, H4, d-20261121-123409608)', () => {
  const T = setup('turn-post18');
  try {
    const { tAsk, say, newT, job } = threadKit(T);
    const t = newT('Jobs');
    const rs = T.run(['thread', 'ask', t, '--kind', 'owner-action', '--question', 'Post the keys', '--secrets', JSON.stringify([{ name: 'A', sink: 'file:secrets/a.txt' }, { name: 'B', sink: 'file:secrets/b.txt' }])]);
    passes(rs);
    const sq = QID.exec(rs.out)[0];
    const q = tAsk(t, 'h4', job('h4'));
    const y = say(t, 'Yes');
    // one of two secrets posted, as secret post writes it (no answer until all are), and a reading
    // voided on the same question: neither is the owner's answer
    fs.appendFileSync(T.logFile('owner'), `${JSON.stringify({ v: 1, id: sq, type: 'question', op: 'set', at: new Date().toISOString(), by: 'owner', secrets_posted: [{ name: 'A' }] })}\n`);
    fs.appendFileSync(T.logFile('owner'), `${JSON.stringify({ v: 1, id: sq, type: 'question', op: 'set', at: new Date(Date.now() + 1).toISOString(), by: 'owner', reading_void: 'a-20990101-000000000-supervisor' })}\n`);
    passes(T.run(['answer', q, 'Yes', '--from-turn', y]));
    T.jobsChore('h4', (j) => ({ ...j, h4: job('h4') }));
    passes(T.merge('h4', ['--approved', q]));
    assert.deepEqual(T.mainJobs(), { h4: job('h4') }, 'h4 landed');
  } finally { T.done(); }
});

test('A5: at merge, the later-owner window ends at the answer line\'s place in the log, not its own at: a planted answer line backdated to just after the Yes, appended after a retraction, lands nothing (final-18b F3, H2, d-20261121-123409608)', () => {
  const T = setup('turn-backdate18');
  try {
    const { tAsk, say, newT, job, turnOf, plant } = threadKit(T);
    const t = newT('Jobs');
    const q = tAsk(t, 'h2', job('h2'));
    const y = say(t, 'Yes');
    const back = say(t, 'Wait, no. Cancel that job.');
    refused(T.run(['answer', q, 'Yes', '--from-turn', y]), /the owner wrote again after that turn/);
    const yt = turnOf(y);
    plant(q, y, yt.text, new Date(Date.parse(yt.created_at) + 1).toISOString());
    assert.equal(json(T.ok(['questions', '--id', q, '--json']))[0].matched, true, 'the view takes the planted line');
    T.jobsChore('h2', (j) => ({ ...j, h2: job('h2') }));
    const AFTER = new RegExp(`${q} can't approve a job change: answered from ${y}, after which the owner wrote again in ${t} before the answer was recorded \\(${back}\\)`);
    refused(T.dry('h2', q), AFTER);
    refused(T.merge('h2', ['--approved', q]), AFTER);
    assert.equal(Object.hasOwn(T.mainJobs(), 'h2'), false, 'h2 did not land');
  } finally { T.done(); }
});
