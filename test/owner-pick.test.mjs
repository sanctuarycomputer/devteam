// The owner's pick on a question (kit-1694): ownerPick reads 'pass', 'defer', 'no' or null from the
// pick alone (the owner's own, or the supervisor's reading the view still counts), never from words;
// answer takes an owner-action card's label as the pick, posted as the choice; and the kit's literals that
// write an owner-action's labels stay equal to OWNER_ACTION_CHOICES.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { firstId, RATE, TEXTS, YN } from './lib/answer-words-fixture.mjs';
import { json, kit, pastDeadline, threadsFixture } from './lib/kit.mjs';
import { innerDecl, kitDecl, kitFns } from './lib/kit-code.mjs';
import { kitFileOf } from './lib/kit-line.mjs';
import { cliRead } from './lib/cli-source.mjs';

const loadPick = () => kitFns(kit, ['OWNER_ACTION_CHOICES', 'ownerPick']);
// one label of each entry, in the entry's order: what a literal that writes the labels must be
const perEntry = (C, labels) => {
  assert.equal(labels.length, C.length, `one label per entry: ${JSON.stringify(labels)}`);
  labels.forEach((l, i) => assert.ok(C[i].labels.includes(l), `"${l}" is a label of entry ${i} (${JSON.stringify(C[i].labels)})`));
};
const CHOICES = JSON.stringify([{ label: 'Done' }, { label: "Can't right now" }]);

test('the kit\'s literals that write an owner-action\'s labels equal OWNER_ACTION_CHOICES\' labels', () => {
  const { OWNER_ACTION_CHOICES: C } = loadPick();
  assert.deepEqual(JSON.parse(JSON.stringify(C)), [{ labels: ['Done'], outcome: 'pass' }, { labels: ['Can’t right now', "Can't right now"], outcome: 'defer' }]);
  const labelsIn = (text) => [...text.matchAll(/label: (['"])(.*?)\1/g)].map((m) => m[2]);
  // the dashboard's card (doneCant), and the labels its secrets card posts as the choice (kit-1694): in the app's source,
  // and in index.html, which the package doesn't have
  const page = path.join(kit, 'dashboard', 'index.html'), app = path.join(kit, '..', '..', 'apps', 'dashboard', 'src');
  const POSTED = ['Can’t right now'];
  const button = (text, where) => assert.deepEqual([...text.matchAll(/ data-cant="[^"]*">(.*?)</g)].map((m) => m[1]), POSTED, `the secrets card's button in ${where}`);
  for (const l of POSTED) assert.ok(C.find((c) => c.outcome === 'defer').labels.includes(l), `"${l}" is a label of the defer entry`);
  assert.ok(fs.existsSync(app), 'the app\'s source is at apps/dashboard/src');
  const appText = fs.readdirSync(app, { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => cliRead(fs.readFileSync, fs, path.join(app, f), 'utf8')).join('\n');
  perEntry(C, labelsIn(innerDecl(appText, 'doneCant', 'the app')));
  // its secrets press posts exactly the page's labels (kit-1889)
  button(appText, 'the app');
  const press = appText.split('\n').filter((l) => l.includes('answerPress(id, card, errId, answer, '));
  assert.equal(press.length, 1, 'the secrets card\'s press in the app');
  const inApp = [...press[0].matchAll(/\bchoice: ?(['"])(.*?)\1/g)].map((m) => m[2]);
  assert.deepEqual(inApp, POSTED, 'the app posts the page\'s labels');
  if (fs.existsSync(page)) {
    const html = cliRead(fs.readFileSync, fs, page, 'utf8');
    perEntry(C, labelsIn(innerDecl(html, 'doneCant', 'index.html')));
    button(html, 'index.html');
    assert.deepEqual([...html.matchAll(/answer: note, choice: (['"])(.*?)\1, seen \}/g)].map((m) => m[2]), POSTED, "one Can't right now choice posted by the secrets card");
  }
  // browserHandover's ask
  const bh = kitDecl(kit, 'browserHandover').text;
  const ch = bh.split('\n').filter((l) => /choices: JSON\.stringify\(\[/.test(l));
  assert.equal(ch.length, 1, 'one choices literal in browserHandover');
  perEntry(C, labelsIn(ch[0].slice(ch[0].indexOf('choices: JSON.stringify(['))));
  // ask's refusal of an owner-action with a recommendation
  const asks = cliRead(fs.readFileSync, fs, kitFileOf(kit, 'an owner-action question takes no --recommendation: its card offers only '), 'utf8');
  const ref = [...asks.matchAll(/an owner-action question takes no --recommendation: its card offers only (.+?) and (.+?), so /g)];
  assert.equal(ref.length, 1, 'one owner-action refusal in the ask path');
  perEntry(C, [ref[0][1], ref[0][2]]);
});

test('ownerPick on views made by hand: each guard holds alone', () => {
  const { ownerPick } = loadPick();
  const own = { status: 'answered', answered_by: 'owner', in_words: false, choice: 'Yes', label: 'Yes', channel: 'cli', kind: 'owner-decision', recommendation: 'Yes', read_by: null };
  assert.equal(ownerPick(own), 'pass');
  for (const [why, change] of [
    ['not answered (with an owner beside it)', { status: 'defaulted' }],
    ['not the owner', { answered_by: 'supervisor (default)' }],
    ['recorded from chat', { channel: 'chat' }],
    ['recorded from a thread', { channel: 'thread' }],
    ['an unkeyed line', { in_words: null }],
    ['words with no reading that counts', { in_words: true, read_by: null }],
    ['a choice that is no string', { choice: null }],
    ['no recommendation, not an owner-action', { recommendation: '' }],
    ['a detail question (its own reader, detailOutcome)', { detail: true }],
    ['nothing', null],
  ]) assert.equal(ownerPick(change === null ? null : { ...own, ...change }), null, why);
  assert.equal(ownerPick({ ...own, in_words: true, choice: null, read_by: 'supervisor', label: 'Yes' }), 'pass', 'a reading that counts');
  assert.equal(ownerPick({ ...own, in_words: true, choice: null, read_by: 'supervisor', label: 'No' }), 'no', 'a reading of another label');
  assert.equal(ownerPick({ ...own, choice: ' yes ' }), 'pass', 'the recommendation as questionLabels spells a label');
  assert.equal(ownerPick({ ...own, choice: 'Yes, after legal signs' }), 'no', 'a pick that starts with the recommendation is another pick');
  const oa = { ...own, kind: 'owner-action', recommendation: '' };
  assert.deepEqual(['Done', 'Can’t right now', "Can't right now", 'done', 'Done ', 'Can’t right now: x', 'Cant right now', 'Yes'].map((c) => ownerPick({ ...oa, choice: c })), ['pass', 'defer', 'defer', null, null, null, null, null]);
  assert.equal(ownerPick({ ...oa, recommendation: 'Done', choice: 'Done ' }), null, 'an owner-action reads by its labels even with a recommendation on an older line');
});

test('ownerPick on the kit\'s own views: picks, readings, composed answers, words and every other writer', () => {
  const F = threadsFixture('owner-pick');
  const { ownerPick } = loadPick();
  let n = 0;
  const OWN = ["Should the warehouse ship parcels on Saturdays?", "Do we archive Slack channels after a quiet quarter?", "Can interns deploy to staging without a pair?", "Will the newsletter move to a fortnightly rhythm?", "Must contracts over ten thousand get legal sign-off?", "Is the conference booth worth the travel budget?", "Should the cafe menu list allergens beside prices?", "May recruiters post roles on community forums?", "Does the printer lease renew automatically in March?", "Could the office close early on Fridays in summer?", "Ought vendors to invoice through the procurement portal?", "Should laptops be replaced every three years?", "Are podcast guests paid an appearance fee?", "Would a second data centre cut our latency enough?", "Shall the brand refresh keep the old logo colour?", "Should parking permits go to carpoolers first?", "Can the gym subsidy cover yoga studios?", "Do we translate the handbook into Spanish?", "Is the hackathon open to partner engineers?", "Should board minutes publish within a week?", "Do freelancers get a company email address?", "Should the lobby screens show live sales numbers?", "Can teams expense coworking passes abroad?", "Will the pension match rise next April?", "Should the wiki lock pages older than two years?", "Do visitors sign a nondisclosure form at reception?", "Can sales offer annual billing to startups?", "Should the mentoring scheme pair across departments?", "Do we sponsor the local marathon again?", "Should holiday cover rotate alphabetically?", "Is remote onboarding run by managers or by people ops?", "Should the bike shed get electric chargers?", "Can the design team buy a second plotter?", "Do product demos need a scripted dataset?", "Should the archive room move to the basement?", "Will customer calls be recorded for training?", "Should quarterly goals be public to the whole company?", "Do we keep paper copies of signed leases?", "Can engineers attend two conferences a year?", "Should the help centre open a phone line?"];
  const text = () => [...TEXTS, ...OWN][n++];
  // every question's view at once (one command per read, so the file stays well inside its time)
  const views = () => new Map(json(F.owner(['questions', '--all', '--json'])).map((v) => [v.id, v]));
  const rec = (...more) => firstId(F.sup(['ask', '--question', text(), '--recommendation', 'Yes', '--choices', YN, ...RATE, ...more]));
  const recNoDefault = () => rec('--no-default', 'the test waits for the owner');
  const oa = (...more) => firstId(F.sup(['ask', '--kind', 'owner-action', '--class', 'new-feature', '--question', text(), ...RATE, ...more]));
  const lineOf = (q) => fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n')).filter((l) => l.includes(`"id":"${q}"`) && l.includes('"op":"set"') && l.includes('"answer"')).map((l) => JSON.parse(l)).pop();
  const inWords = (q, w) => { F.owner(['answer', q, w, '--in-words']); return q; };
  // the act a reading prints: read <q> as "<label>" (a-…)
  const read = (q, label, cite, cls) => /\((a-\d{8}-\d{9}-supervisor)\)/.exec(F.sup(['answer', q, '--read', label, '--cite', cite, '--class', cls]))[1];
  // each line in the file its writer's own lines go in (logFileFor): a worker's and the responder's
  // <writer>.jsonl, a planner's, the supervisor's and the owner's monthly file
  const own = (by) => (['kit-1694-owner-pick', 'responder'].includes(by) ? `${by}.jsonl` : null);
  const from = (by, o, q = recNoDefault()) => { F.hand(by, { type: 'question', op: 'set', id: q, ...o }, 0, own(by)); return q; };
  try {
    F.owner(['goal', 'decide', F.goal, 'approve', '--force']);

    // the owner's own pick, on a question with a recommendation and on an owner-action
    const qYes = recNoDefault(); F.owner(['answer', qYes, '--choice', 'Yes']);
    const qNo = recNoDefault(); F.owner(['answer', qNo, 'not yet', '--choice', 'No']);
    const oDone = oa('--choices', CHOICES); F.owner(['answer', oDone, '--choice', 'Done']);
    const oCant = oa('--choices', CHOICES); F.owner(['answer', oCant, '--choice', "Can't right now"]);
    // open, defaulted (to the recommendation), withdrawn
    const qOpen = recNoDefault();
    const qDef = rec('--default', 'Yes');
    pastDeadline(F.old, qDef);
    F.sup(['answer', qDef, '--defaulted']);
    const qW = recNoDefault(); F.sup(['withdraw', qW, '--reason', 'moot']);
    // the supervisor's readings
    const rYes = inWords(recNoDefault(), 'yes please');
    const actYes = read(rYes, 'Yes', 'yes please', 'owner-decision');
    const rNo = inWords(recNoDefault(), 'no thanks');
    const actNo = read(rNo, 'No', 'no thanks', 'owner-decision');
    const rOa = inWords(oa('--choices', CHOICES), 'not today, sorry');
    read(rOa, "Can't right now", 'not today', 'new-feature');
    // an owner-action card's press: the label as the choice (asked with no --choices too), the note as words
    const SECRET = JSON.stringify([{ name: 'API_KEY', sink: 'file:config/api.key' }]);
    const picked = [
      [[], 'Done', null, 'Done', '', 'pass'],
      [[], 'Can’t right now', 'the key is with legal', 'Can’t right now — the key is with legal', 'the key is with legal', 'defer'],
      [[], "Can't right now", null, "Can't right now", '', 'defer'],
      [['--choices', CHOICES], 'Can’t right now', 'travelling', 'Can’t right now — travelling', 'travelling', 'defer'],
      [['--secrets', SECRET], 'Can’t right now', 'no access yet', 'Can’t right now — no access yet', 'no access yet', 'defer'],
    ].map(([asked, label, note, answer, words, outcome]) => { const q = oa(...asked); F.owner(['answer', q, ...(note ? [note] : []), '--choice', label]); return [q, label, note, answer, words, outcome]; });
    // refused, and nothing written: a composed choice, a label in another case or with an edge space (equality, never
    // folded), Done on a secrets question (posting is its Done), and an
    // owner-action's label on a question that isn't one
    const refused = [
      [oa(), 'Can’t right now: the key is with legal', /is not one of .*choices \(it has none\)/],
      [oa(), 'done', /is not one of .*choices \(it has none\)/],
      [oa(), 'Done ', /is not one of .*choices \(it has none\)/],
      [oa('--secrets', SECRET), 'Done', /is a secrets question, answered its own way/],
      [recNoDefault(), 'Done', /is not one of .*choices \(Yes, No\)/],
    ].map(([q, label, why]) => [q, label, why, F.fails(['answer', q, '--choice', label])]);
    // the supervisor's record of the owner's pick, heard in chat or a turn: a pick the view keeps, never the owner's own
    const heard = [['--from-chat', '--said', 'Done'], ['--from-turn', 'u-21000101-000000000-owner', '--said', 'Done']].map((how) => {
      const q = oa(); const r = F.run(F.old, ['answer', q, '--choice', 'Done', ...how], F.SUP); return [q, how[0], r.status, `${r.err}\n${r.out}`];
    });
    // posted as text (an older page, or the owner's own terminal): words, whatever label they start with
    const mention = ['Can’t right now: the key is with legal', 'Done — posted it', 'Done', 'Done: no, the vendor refused', "Can't right now, Done", 'done'].map((said) => { const q = oa(); F.owner(['answer', q, said]); return [q, said]; });
    const qsText = oa('--secrets', SECRET);
    F.owner(['answer', qsText, 'Can’t right now: no access yet']);
    const qWords = inWords(oa('--choices', CHOICES), "Can't right now, Done");
    const qWordsDone = inWords(oa(), 'Done');
    const qWordsYes = inWords(recNoDefault(), 'Yes');
    // older stored answers, composed: never defer
    const older = (o) => { const q = oa(); F.hand('owner', { type: 'question', op: 'set', id: q, ...o }, 0); return q; };
    const oldUnkeyed = older({ answer: 'Can’t right now: legal has it' });
    const oldComposed = older({ answer: 'Can’t right now: legal has it', choice: 'Can’t right now: legal has it' });
    const oldCurly = older({ answer: 'Can’t right now', choice: 'Can’t right now' });
    // every other writer
    const yes = { answer: 'Yes', choice: 'Yes' };
    const writers = [
      from('kit-1694-owner-pick', yes),
      from('plan-graph-overhaul', yes),
      from('supervisor', yes),
      from('responder', yes),
      from('kit-1694-owner-pick', { answer: 'Done', choice: 'Done' }, oa()),
      from('owner', { ...yes, channel: 'chat', said: 'Yes' }),
      from('owner', { ...yes, channel: 'thread', said: 'Yes' }),
    ];
    const chat = oa();
    F.sup(['answer', chat, 'Done', '--from-chat', '--said', 'Done']);
    // a reading by anyone but the supervisor, of the owner's words as answered (the answer line's own time)
    const readers = ['kit-1694-owner-pick', 'plan-graph-overhaul', 'responder', 'owner'].map((by) => {
      const q = inWords(recNoDefault(), 'yes please');
      F.hand(by, { type: 'question', op: 'set', id: q, reading: { choice: 'Yes', cite: 'yes please', class: 'owner-decision', of: lineOf(q).at, act: 'a-20261216-000000000-supervisor' } }, 0, own(by));
      return [q, by];
    });

    // a detail question, picked and then answered again (detailReanswer): its own reader, never ownerPick's
    F.sup(['ticket', 'add', 'web-01-save', '--json', JSON.stringify({ title: 'web-01-save', feature: 'chores', component: 'web', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['src/**'], done_when: ['its suite passes in CI'], notes: 'n' })]);
    const qDetail = firstId(F.sup(['ask', '--detail', '--ticket', 'web-01-save', ...RATE, '--question', 'Should the save button read "Save" or "Store"?', '--recommendation', 'Save', '--choices', JSON.stringify([{ label: 'Save' }, { label: 'Store' }])]));
    F.owner(['answer', qDetail, '--choice', 'Save']);

    const V = views();
    const pick = (q) => ownerPick(V.get(q));
    assert.deepEqual([V.get(qDetail).detail, V.get(qDetail).choice, pick(qDetail)], [true, 'Save', null], 'a detail question picked as its recommendation');
    assert.deepEqual([pick(qYes), pick(qNo), pick(oDone), pick(oCant)], ['pass', 'no', 'pass', 'defer'], 'own picks');
    assert.deepEqual([V.get(qDef).status, V.get(qW).status], ['defaulted', 'withdrawn']);
    assert.deepEqual([pick(qOpen), pick(qDef), pick(qW)], [null, null, null], 'open, defaulted (to the recommendation), withdrawn');
    assert.equal(pick(rYes), 'pass', 'read as the recommendation');
    assert.equal(pick(rNo), 'no', 'read as another label');
    assert.equal(pick(rOa), 'defer', 'an owner-action read as Can\'t right now');
    for (const [q, label, note, answer, words, outcome] of picked) {
      const l = lineOf(q);
      assert.deepEqual([l.choice, l.answer], [label, answer], `stored: ${label}${note ? ` — ${note}` : ''}`);
      assert.deepEqual([V.get(q).words, pick(q)], [words, outcome], `read: ${label}${note ? ` — ${note}` : ''}`);
    }
    for (const [q, label, why, said] of refused) {
      assert.match(said, why, `refused: --choice ${label}`);
      assert.deepEqual([V.get(q).status, pick(q)], ['open', null], `nothing written: --choice ${label}`);
    }
    for (const [q, how, status, said] of heard) {
      assert.match(said, new RegExp(`records the owner's own pick or words: not with ${how}`), `refused: the supervisor's ${how} --choice Done`);
      assert.deepEqual([status !== 0, V.get(q).status, pick(q)], [true, 'open', null], `nothing written: ${how} --choice Done`);
    }
    for (const [q, said] of mention) assert.deepEqual([Object.hasOwn(lineOf(q), 'choice'), pick(q)], [false, null], `unkeyed: ${said}`);
    assert.deepEqual([Object.hasOwn(lineOf(qsText), 'choice'), pick(qsText)], [false, null], 'unkeyed: a secrets card\'s text');
    assert.equal(pick(qWords), null, 'an owner-action answered in words alone');
    assert.equal(pick(qWordsDone), null, 'an owner-action\'s words alone "Done"');
    assert.equal(pick(qWordsYes), null, 'words alone that say the recommendation');
    assert.equal(pick(oldUnkeyed), null, 'an older unkeyed composed answer');
    assert.equal(pick(oldComposed), null, 'an older composed choice');
    assert.equal(pick(oldCurly), 'defer', 'the curly label as a stored choice');
    assert.deepEqual(writers.map(pick), [null, null, null, null, null, null, null], 'a worker\'s, a planner\'s, the supervisor\'s and the responder\'s answer lines, and a pick on a line from chat or a thread');
    assert.deepEqual([Object.hasOwn(lineOf(chat), 'choice'), pick(chat)], [false, null], 'the owner\'s Done recorded from chat');
    for (const [q, by] of readers) assert.equal(pick(q), null, `a reading written by ${by}`);

    // a reading corrected away counts as nothing
    F.owner(['correct', actYes, '--reason', 'misread']);
    F.sup(['correct', actNo, '--from-chat', '--said', 'That is not what I meant.']);
    F.owner(['answer', qDetail, '--choice', 'Store']);
    const V2 = views();
    assert.equal(ownerPick(V2.get(rYes)), null, 'a reading the owner corrected');
    assert.deepEqual([V2.get(qDetail).choice, ownerPick(V2.get(qDetail))], ['Save', null], 'a detail question answered again: the first pick still in the view, read as nothing');
    assert.equal(ownerPick(V2.get(rNo)), null, 'a reading the supervisor withdrew (the owner\'s correction, heard in chat)');
  } finally { F.done(); }
});
