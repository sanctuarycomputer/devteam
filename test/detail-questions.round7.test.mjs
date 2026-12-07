// Detail questions (ask --detail), PR #961 round 7 (finals M and N):
// - M1, M2, N1 (round 8 replaced round 7's word list): a pick of another option is never agreement;
//   the owner's words are the supervisor's to read (detail --agrees --read), and words naming another
//   option anywhere (the card's words box with no reading, the terminal, chat) need a reading that
//   names it. Case aside, unless the options differ only by case.
// - N2: only the owner's first turn after the newest showing can be an unrecorded reply; later turns
//   never re-raise it, the finding is medium and never says to ask again, and a re-ask in any thread
//   starts the window again.
// - N minors: ask --detail (and rate) refuse a stake or urgency over 1; an open detail question's
//   reminder is observed once, not once a day.
// - M minor: a single grapheme over the quote's cap is cut inside, not dropped to an empty quote.
// - HOME: the fixture's commands run with HOME in the fixture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { json, line as logLine, multiFixture, write } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RATE = ['--stake', '1', '--urgency', '1'];
const MIN = 60000;
const DAY = 24 * 60 * MIN;
const jsonBytes = (s) => Buffer.byteLength(JSON.stringify(s)) - 2;
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

// A fake clock: a process started with it runs DT_TEST_CLOCK_MS ahead (detail-questions.landing.test.mjs).
function clocked(F) {
  const clock = path.join(F.base, 'clock.mjs');
  write(clock, `const off = Number(process.env.DT_TEST_CLOCK_MS) || 0;
if (off) {
  const Real = Date;
  globalThis.Date = class extends Real {
    constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); }
    static now() { return Real.now() + off; }
  };
}
`);
  return (ms, args, role = {}, extra = {}) => {
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(clock).href, F.kitDT, ...args], { cwd: F.old, env: { ...F.env(role), ...extra, DT_TEST_CLOCK_MS: String(ms) }, encoding: 'utf8' });
    return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
  };
}

test('detail questions, round 7: one agreement rule, the first reply only, ratings, observations and cuts', () => {
  const F = multiFixture('detail-round7', { home: true });
  const { old, okIn, runIn } = F;
  try {
    const at = clocked(F);
    const okAt = (ms, args, role = SUP) => { const r = at(ms, args, role); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
    const ask = (args) => { const r = runIn(old, ['ask', ...RATE, ...args], SUP); assert.equal(r.status, 0, r.err); return r.out.trim(); };
    const owner = (args) => okIn(old, args);
    const sup = (args) => okIn(old, args, SUP);
    const dq = (q, args = []) => runIn(old, ['detail', q, ...args], SUP);
    const findingsAt = (ms) => json(okAt(ms, ['metrics', '--json'])).findings;
    const fu = (q) => json(okIn(old, ['metrics', '--json'], SUP)).findings.find((f) => f.kind === 'detail-follow-up' && f.subject === q);
    const line = (id) => json(okIn(old, ['log', '--id', id, '--json']))[0];
    const outcome = (q) => json(okIn(old, ['dashboard-data'])).ooda.answered.find((x) => x.id === q)?.detail_outcome;
    const T = 'console-01-copy';
    F.ticket(T);
    let k = 0;
    const saveStore = () => ask(['--detail', '--ticket', T, '--question', `Should save button ${k++} read "Save" or "Store"?`, '--recommendation', 'Save', '--options', 'Save', 'Store']);
    const saved = () => ask(['--detail', '--ticket', T, '--question', `Can toast ${k++} read "Saved"?`, '--recommendation', 'Saved']);
    // round 8: the kit no longer parses the owner's words (detail-questions.round8.test.mjs). Mechanical:
    // a pick of another option is never agreement, with a reading or without, and never offered
    const refused = (q, why, what) => {
      const f = fu(q);
      assert.ok(f, `${what}: a follow-up is owed`);
      assert.doesNotMatch(f.suggestion, /--agrees/, `${what}: never offered`);
      const r = dq(q, ['--agrees', '--read', 'they agree']);
      assert.notEqual(r.status, 0, `${what}: --agrees refused`);
      assert.match(r.err, why, `${what}: ${r.err}`);
      assert.equal(outcome(q)?.agreed, false, `${what}: the card never calls it agreeing`);
    };
    // words: the supervisor's reading, offered; with no --read refused; with one taken
    const needsRead = (q, what) => {
      assert.match(fu(q)?.suggestion ?? '', new RegExp(`detail ${q} --agrees --read "<your one-line reading of them>" if they agree`), `${what}: offered`);
      const r = dq(q, ['--agrees']);
      assert.notEqual(r.status, 0, `${what}: no reading, refused`);
      assert.match(r.err, /--agrees needs --read/, `${what}: ${r.err}`);
    };
    const taken = (q, reading, what) => {
      needsRead(q, what);
      const r = dq(q, ['--agrees', '--read', reading]);
      assert.equal(r.status, 0, `${what}: --agrees taken: ${r.err}`);
      assert.equal(fu(q), undefined, `${what}: logged`);
      assert.equal(outcome(q)?.agreed, true, `${what}: read as agreeing`);
      assert.equal(outcome(q)?.read, reading, `${what}: the reading on the card`);
    };
    // words naming another option: the reading must name it (round 8)
    const namesOther = (q, what) => {
      needsRead(q, what);
      assert.match(fu(q).suggestion, /their words name "Store", another option, so your reading must say why they still agree, naming it/, what);
      assert.match(dq(q, ['--agrees', '--read', 'they agree']).err, /--read must say why they still agree with "Save", naming "Store"/, what);
    };
    const other = (label) => new RegExp(`--agrees: the owner's answer "[^"]*" picks "${label}", another option than the recommendation "Save": a pick of another option is never agreement`);

    // M1/N1: "Store" typed in the card's words box: round 10 (S1) reads words that are exactly another
    // option's label as a pick of it, never agreement (detail-questions.round10.test.mjs)
    const q1 = saveStore();
    owner(['answer', q1, '--in-words', '--', 'Store']);
    assert.equal(json(okIn(old, ['questions', '--all', '--json'], SUP)).find((x) => x.id === q1).in_words, true);
    refused(q1, other('Store'), 'typed "Store"');
    // M P3: "Store, please" in the terminal: another option named
    const q2 = saveStore();
    owner(['answer', q2, 'Store, please']);
    namesOther(q2, '"Store, please"');
    // M P1: a pick of Store with a note: a pick of another option
    const q3 = saveStore();
    owner(['answer', q3, 'and make it bold', '--choice', 'Store']);
    refused(q3, other('Store'), 'a pick of Store with a note');
    // M P6: a pick of Save with words that change it: read, and here applied
    const q4 = saveStore();
    owner(['answer', q4, 'but write it as Save draft', '--choice', 'Save']);
    needsRead(q4, 'a pick of Save, "but write it as Save draft"');
    // a pick of Save whose note names the other option
    const q5 = saveStore();
    owner(['answer', q5, 'or Store, whichever', '--choice', 'Save']);
    namesOther(q5, 'a pick of Save, "or Store"');
    // chat words naming the other option under the recommendation's label
    const q6 = saveStore();
    sup(['answer', q6, 'Save', '--from-chat', '--said', 'Save is ok but go with Store']);
    namesOther(q6, 'chat words naming Store');
    // a pick of Save with words that agree: taken with the supervisor's reading
    const q7 = saveStore();
    owner(['answer', q7, 'looks great 👍', '--choice', 'Save']);
    taken(q7, 'looks great: yes to Save', 'a pick of Save, "looks great"');
    // case: "save" against "Save" is the recommendation's words when the options don't differ only by case
    const q8 = saveStore();
    owner(['answer', q8, 'save']);
    taken(q8, 'save, the recommendation in lower case', '"save" with Save and Store');
    // and another option, picked whole, when they do
    const qc = ask(['--detail', '--ticket', T, '--question', 'Should the label be "Save" or "save"?', '--recommendation', 'Save', '--options', 'Save', 'save']);
    owner(['answer', qc, 'save']);
    refused(qc, other('save'), '"save" with Save and save');

    // M2: no options: all words, all read
    const n1 = saved();
    owner(['answer', n1, 'Saved, but bold']);
    needsRead(n1, '"Saved, but bold"');
    const n2 = saved();
    owner(['answer', n2, 'Yes, Saved is fine']);
    taken(n2, 'yes to Saved', '"Yes, Saved is fine"');
    const n3 = saved();
    owner(['answer', n3, 'Saved — looks great']);
    taken(n3, 'Saved looks great to them', '"Saved — looks great"');
    // M P5: the card's pick of the recommendation, the only one drawn, with "looks great"
    const n4 = saved();
    owner(['answer', n4, 'looks great', '--choice', 'Saved']);
    taken(n4, 'looks great beside the pick of Saved', 'a pick of Saved with "looks great"');
    // a bare "Yes": the supervisor's reading of what it says yes to, on the record
    const n5 = saved();
    owner(['answer', n5, 'Yes']);
    taken(n5, 'yes to the only thing asked, Saved', 'a bare "Yes"');
    // a negation: no reading, no agreement
    const n6 = saved();
    owner(['answer', n6, 'Not Saved']);
    needsRead(n6, '"Not Saved"');

    // M minor: one grapheme over the cap is cut inside it, never quoted as nothing
    const ng = saved();
    owner(['answer', ng, `a${'́'.repeat(500)}`]);
    const gAct = line(sup(['detail', ng, '--applied-in', T])).what;
    const m = gAct.match(new RegExp(`detail question ${ng} "([\\s\\S]*?)… \\[cut here`));
    assert.ok(m, gAct.slice(0, 200));
    assert.ok(m[1].startsWith('á'), 'the cut keeps the start of the grapheme');
    assert.ok(jsonBytes(m[1]) <= 800 && jsonBytes(m[1]) >= 790, `within the cap: ${jsonBytes(m[1])}`);

    // N minor: ratings that say work stops are refused
    const rs = runIn(old, ['ask', '--stake', '3', '--urgency', '1', '--detail', '--ticket', T, '--question', 'Should the tab read "Home"?', '--recommendation', 'Home'], SUP);
    assert.notEqual(rs.status, 0);
    assert.match(rs.err, /--detail --stake 3: a detail question is stake 1/);
    const ru = runIn(old, ['ask', '--stake', '1', '--urgency', '2', '--detail', '--ticket', T, '--question', 'Should the tab read "Home"?', '--recommendation', 'Home'], SUP);
    assert.notEqual(ru.status, 0);
    assert.match(ru.err, /--detail --urgency 2: a detail question is urgency 1 \(nothing waits on it yet\); urgency 2 says "work will stop on it before this milestone is done"/);
    const qr = ask(['--detail', '--ticket', T, '--question', 'Should the tab read "Home"?', '--recommendation', 'Home']);
    assert.match(runIn(old, ['rate', qr, '--urgency', '3'], SUP).err, new RegExp(`--urgency 3: ${qr} is a detail question, which is urgency 1`));

    // N2: the "Thanks" loop. Shown at +1 h; the owner says "Later", the supervisor answers about a bug,
    // the owner says "Thanks". Only "Later" can be the reply
    const qt = okAt(60 * MIN, ['ask', ...RATE, '--detail', '--ticket', T, '--question', 'Should the inbox be called "Inbox"?', '--recommendation', 'Inbox']);
    const TH = okAt(60 * MIN, ['thread', 'new', 'The inbox name', '--subject', JSON.stringify({ kind: 'item', ref: `question:${qt}` })], {}).split('\n')[0];
    okAt(60 * MIN, ['thread', 'reply', TH, 'It is "Inbox" for now. Keep it?', '--refs', `question:${qt}`]);
    const later = okAt(61 * MIN, ['thread', 'say', TH, 'Later. Can you look at the login bug first?'], {}).split('\n')[0];
    okAt(62 * MIN, ['thread', 'reply', TH, 'Looking at the login bug now.']);
    const thanks = okAt(63 * MIN, ['thread', 'say', TH, 'Thanks'], {}).split('\n')[0];
    const waiting = (ms) => findingsAt(ms).find((f) => f.kind === 'owner-question-waiting' && f.subject === qt);
    const w1 = waiting(3 * DAY);
    assert.equal(w1?.severity, 'medium', 'N2: never high: nothing waits on it');
    assert.match(w1.suggestion, new RegExp(`from ${later} on \\(thread show ${TH}\\)`), 'the first turn after the showing');
    assert.doesNotMatch(w1.suggestion, new RegExp(thanks), '"Thanks" is never the reply');
    assert.doesNotMatch(w1.suggestion, /ask (it )?again/, 'never a re-ask');
    // the owner goes on talking: nothing changes
    const more = okAt(3 * DAY + MIN, ['thread', 'say', TH, 'Is the login fix out yet?'], {}).split('\n')[0];
    const w2 = waiting(3 * DAY + 2 * MIN);
    assert.equal(w2?.severity, 'medium', 'later turns never re-raise it');
    assert.doesNotMatch(w2.suggestion, new RegExp(more));
    assert.match(w2.suggestion, new RegExp(later));
    // a re-ask in another thread starts the window again there: no turn after it, the low reminder
    const TH2 = okAt(3 * DAY + 3 * MIN, ['thread', 'new', 'The copy ticket', '--subject', JSON.stringify({ kind: 'item', ref: `ticket:${T}` })], {}).split('\n')[0];
    okAt(3 * DAY + 4 * MIN, ['thread', 'reply', TH2, 'Still "Inbox". Keep it?', '--refs', `question:${qt}`]);
    assert.equal(waiting(3 * DAY + 5 * MIN)?.severity, 'low', 'a re-ask in another thread resets the window');
    // a turn in the first thread after that is no reply to it
    okAt(3 * DAY + 6 * MIN, ['thread', 'say', TH, 'ok'], {});
    assert.equal(waiting(3 * DAY + 7 * MIN)?.severity, 'low', 'only the thread of the newest showing');

    // N minor: an open detail question's low reminder is observed once, not once a day
    const qo = okAt(4 * DAY, ['ask', ...RATE, '--detail', '--ticket', T, '--question', 'Should the footer read "Bye"?', '--recommendation', 'Bye']);
    const observed = () => json(okIn(old, ['log', '--type', 'observation', '--json'], SUP)).filter((o) => o.source_key === `metrics:owner-question-waiting:${qo}`).length;
    for (const d of [8, 10, 12]) okAt(d * DAY, ['observe-metrics'], SUP);
    assert.equal(observed(), 1, 'one observation over days');

    // N1 in the log: an agreeing reading of the typed "Store" written by hand (after every line above)
    // validate fails it, and it reads nothing
    const view1 = json(okIn(old, ['questions', '--all', '--json'], SUP)).find((x) => x.id === q1);
    const d = new Date(Date.now() + 13 * DAY);
    const forged = `a-${stamp(d)}-supervisor`;
    fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), logLine({ op: 'new', type: 'act', class: 'carry-answer', what: 'read as agreeing', refs: [q1, T], reversible: true, detail: { q: q1, answered_at: view1.answered_at, reading: 'agrees' }, id: forged, at: d.toISOString(), by: 'supervisor' }));
    // validate fails the hand reading of q1, and it clears nothing
    const v = at(13 * DAY + MIN, ['validate'], SUP);
    assert.match(`${v.out}\n${v.err}`, new RegExp(`${forged}: reads ${q1}'s answer as agreeing \\(detail.reading agrees\\), which detail --agrees refuses: the owner's answer "Store" picks "Store", another option than the recommendation "Save": a pick of another option is never agreement`), 'validate (round 10: the typed label is a pick)');
    assert.ok(findingsAt(13 * DAY + MIN).find((f) => f.kind === 'detail-follow-up' && f.subject === q1), 'the hand reading reads nothing: still owed');

  } finally { F.done(); }
});
