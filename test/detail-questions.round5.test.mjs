// Detail questions (ask --detail), PR #961 round 5 (finals G and H):
// - G1: the owner's bare pick of another option (on the card, their terminal, or the label the
//   supervisor recorded for their chat or thread words) leaves nothing to read as agreeing: detail
//   --agrees is refused, the finding doesn't offer it, and the reader doesn't count one written by
//   hand. Round 8: a pick of another option with words beside it is refused the same.
// - H1: detail quotes the owner's words cut to fit one log line, with where the whole is, so a long
//   answer can be logged every way (--agrees, --follow-up, --applied-in).
// - H5: a withdrawn detail question has no outcome, and metrics reads it without crashing.
// - H6: the weekly learning record counts a detail question as agreeing only on the bare pick.
// - G3 and G4: a follow-up ticket added, or a chore started, between the owner's thread turn and its
//   recording is made for the answer (the owner's own time).
// - G2: the three days before detail-follow-up is high count from the owner's turn.
// - G6: an open detail question the owner replied to in its thread, unrecorded, is high past its
//   grace, as a plain question is.
// - H3: log-check and validate refuse a question line marked detail with a class, blocks, a default
//   or a one-way door (and readers read it as a plain question), detail on an act other than a
//   carry-answer, and an agreeing reading detail --agrees would refuse.
// - H2: detail is left out of the question's hash, so a kit that drops it keeps the answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { json, line as logLine, multiFixture, write } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RATE = ['--stake', '1', '--urgency', '1'];
const MIN = 60000;
const DAY = 24 * 60 * MIN;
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

test('detail questions, round 5: other picks, long answers, the owner\'s time, thread replies, and the log checks', () => {
  const F = multiFixture('detail-round5', { home: true });
  const { old, okIn, runIn } = F;
  try {
    const at = clocked(F);
    const okAt = (ms, args, role = SUP, extra = {}) => { const r = at(ms, args, role, extra); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
    const ask = (args) => { const r = runIn(old, ['ask', ...RATE, ...args], SUP); assert.equal(r.status, 0, r.err); return r.out.trim(); };
    const owner = (args) => okIn(old, args);
    const sup = (args) => okIn(old, args, SUP);
    const dq = (q, args = []) => runIn(old, ['detail', q, ...args], SUP);
    const findingsAt = (ms) => json(okAt(ms, ['metrics', '--json'])).findings;
    const fuAt = (ms, q) => findingsAt(ms).find((f) => f.kind === 'detail-follow-up' && f.subject === q);
    const fu = (q) => fuAt(0, q);
    const line = (id) => json(okIn(old, ['log', '--id', id, '--json']))[0];
    const view = (q) => json(okIn(old, ['questions', '--all', '--json'], SUP)).find((x) => x.id === q);
    const data = () => json(okIn(old, ['dashboard-data']));
    const outcome = (q) => data().ooda.answered.find((x) => x.id === q)?.detail_outcome;
    const logDir = path.join(old, 'docs/devteam/run/log');
    // a line as the kit would write it at ms from now, in its writer's file
    let n = 0;
    const hand = (by, o, ms = 0) => {
      const d = new Date(Date.now() + ms + (n++ % 1000));
      const id = o.id ?? `${{ act: 'a', question: 'q' }[o.type]}-${stamp(d)}-${by}`;
      const file = `${by}-${d.toISOString().slice(0, 7)}.jsonl`;
      fs.appendFileSync(path.join(logDir, file), logLine({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: d.toISOString(), by }));
      return id;
    };
    const T = 'console-01-copy';
    F.ticket(T);

    // G1, probe A: the owner taps "Store", the other option, with no words: --agrees is refused and
    // never offered; a pick with words of their own beside it is still read
    const qa = ask(['--detail', '--ticket', T, '--question', 'Should the save button read "Save" or "Store"?', '--recommendation', 'Save', '--options', 'Save', 'Store']);
    owner(['answer', qa, '--choice', 'Store']);
    assert.equal(view(qa).choice, 'Store');
    const fa = fu(qa);
    assert.equal(fa?.severity, 'medium', 'owed');
    assert.doesNotMatch(fa.suggestion, /--agrees/, 'the finding never offers --agrees for a bare other pick');
    assert.match(fa.suggestion, /it can't be agreement \(the owner's answer "Store" picks "Store", another option than the recommendation "Save": a pick of another option is never agreement\), so apply it/);
    const refusedA = dq(qa, ['--agrees']);
    assert.notEqual(refusedA.status, 0, 'detail --agrees on a bare pick of another option is refused');
    assert.match(refusedA.err, new RegExp(`--agrees: the owner's answer "Store" picks "Store", another option than the recommendation "Save": a pick of another option is never agreement; record what applies it: detail ${qa} --follow-up`));
    assert.doesNotMatch(dq(qa).err, /--agrees/, 'nor offered by detail with no flag');
    assert.equal(fu(qa)?.severity, 'medium', 'still owed');
    assert.equal(outcome(qa)?.state, 'apply-in-ticket');
    // the label the supervisor recorded for the owner's chat words: the same
    const qc = ask(['--detail', '--ticket', T, '--question', 'Should the close button read "Close" or "Done"?', '--recommendation', 'Close', '--options', 'Close', 'Done']);
    sup(['answer', qc, 'Done', '--from-chat', '--said', 'go with done for that one']);
    assert.match(dq(qc, ['--agrees', '--read', 'yes']).err, /--agrees: the owner's answer "go with done for that one" is read as "Done", another option/, 'a recorded label of another option, quoting the owner\'s words');
    assert.doesNotMatch(fu(qc).suggestion, /--agrees/);
    // the owner's own terminal answer naming the other option, whole
    const qt = ask(['--detail', '--ticket', T, '--question', 'Should the back link read "Back" or "Return"?', '--recommendation', 'Back', '--options', 'Back', 'Return']);
    owner(['answer', qt, 'Return']);
    assert.match(dq(qt, ['--agrees', '--read', 'yes']).err, /--agrees: the owner's answer "Return" picks "Return", another option/, 'a terminal answer that is another option');
    // a pick of another option, even with the owner's words beside it: never agreeing (round 7: any
    // pick is the recommendation, or the answer differs)
    const qw = ask(['--detail', '--ticket', T, '--question', 'Should the help link read "Help" or "Support"?', '--recommendation', 'Help', '--options', 'Help', 'Support']);
    owner(['answer', qw, 'or Help, whichever you think', '--choice', 'Support']);
    assert.doesNotMatch(fu(qw).suggestion, /--agrees/, 'round 7: a pick of another option, words or not: never offered');
    assert.match(dq(qw, ['--agrees', '--read', 'they leave it to me']).err, /--agrees: the owner's answer "Support — or Help, whichever you think" picks "Support", another option/, 'and refused, with a reading too (round 8)');

    // H1: an answer over 4 KB can be logged every way; the act quotes it cut, with where the whole is
    // (words that agree, so --agrees can take the supervisor's reading of them; emoji for characters of
    // more than one byte)
    const long = `Yes, Welcome is fine. ${'👍 Welcome looks great, keep it as it is, thank you. '.repeat(90)}`.trimEnd();
    assert.ok(Buffer.byteLength(long) > 4096, 'over 4 KB');
    const longQ = (what, extra = []) => ask(['--detail', '--ticket', T, '--question', `Should the ${what} read "Welcome"?`, '--recommendation', 'Welcome', ...extra]);
    // (l1 and l2: the pick of the recommendation with the words beside it, which --agrees can read)
    const opts = ['--options', 'Welcome', 'Hello'];
    const [l1, l2, l3] = [longQ('banner', opts), longQ('header', opts), longQ('title')];
    for (const q of [l1, l2]) owner(['answer', q, long, '--choice', 'Welcome']);
    owner(['answer', l3, long]);
    assert.equal(view(l3).answer, long, 'the kit keeps the whole answer');
    const FU = 'console-02-welcome';
    F.ticket(FU);
    const acts = [sup(['detail', l1, '--agrees', '--read', 'yes to Welcome, said at length']), sup(['detail', l2, '--follow-up', FU]), sup(['detail', l3, '--applied-in', T])];
    for (const [i, a] of acts.entries()) {
      const L = line(a);
      const q = [l1, l2, l3][i];
      assert.match(L.what, new RegExp(`… \\[cut here: the whole is in the answer line of ${q} \\(questions --id ${q}\\)\\]`), `the act cuts the words and says where they are: ${L.what.slice(-200)}`);
      assert.ok(Buffer.byteLength(JSON.stringify(L)) < 4096, 'one log line');
    }
    assert.equal(fu(l1), undefined, '--agrees logged it');
    assert.equal(fu(l2)?.severity, 'low', '--follow-up named');
    assert.equal(fu(l3)?.severity, 'low', '--applied-in named');

    // H5: a withdrawn detail question: no outcome, metrics reads it, detail says so
    const qx = ask(['--detail', '--ticket', T, '--question', 'Should the footer read "Bye"?', '--recommendation', 'Bye']);
    sup(['withdraw', qx, '--reason', 'the footer is gone']);
    assert.equal(json(okIn(old, ['metrics', '--json'], SUP)).findings.filter((f) => f.subject === qx).length, 0, 'metrics: nothing for it');
    assert.equal(outcome(qx), null, 'the dashboard: no outcome');
    assert.match(dq(qx).err, new RegExp(`${qx} was withdrawn: nothing to log`));

    // H6: the week's "went with the recommendation" counts a detail question only on the bare pick
    const week = () => data().autonomy.decisions.this_week.with_recommendation;
    const w0 = week();
    const qn = ask(['--detail', '--ticket', T, '--question', 'Should the draft button read "Save"?', '--recommendation', 'Save', '--options', 'Save', 'Save draft']);
    owner(['answer', qn, 'but write it as Save draft', '--choice', 'Save']);
    const w1 = week();
    assert.deepEqual([w1.count, w1.of], [w0.count, w0.of + 1], 'a pick with a note is not agreeing, as detailOutcomes reads it');
    const qe = ask(['--detail', '--ticket', T, '--question', 'Should the send button read "Send"?', '--recommendation', 'Send', '--options', 'Send', 'Post']);
    owner(['answer', qe, '--choice', 'Send']);
    const w2 = week();
    assert.deepEqual([w2.count, w2.of], [w1.count + 1, w1.of + 1], 'the bare pick is');

    // H2: a kit that drops detail (an older one) hashes the question the same, so the answer stands
    const file = fs.readdirSync(logDir).find((f) => /^supervisor-/.test(f) && fs.readFileSync(path.join(logDir, f), 'utf8').includes(`"id":"${qe}"`));
    const text = fs.readFileSync(path.join(logDir, file), 'utf8');
    const asked = text.split('\n').find((l) => l.includes(`"id":"${qe}"`) && l.includes('"op":"new"'));
    fs.writeFileSync(path.join(logDir, file), text.replace(asked, asked.replace(',"detail":true', '')));
    const dropped = view(qe);
    assert.equal(dropped.detail, undefined, 'read without detail');
    assert.equal(dropped.status, 'answered', 'still answered');
    assert.equal(dropped.rewritten, false);
    fs.writeFileSync(path.join(logDir, file), text);

    // Fake-clock cases, each further ahead than the last (each writer's lines keep their times in order)
    // G3 and G4: the owner answers in a thread at +20 min; a follow-up ticket is added, and a chore
    // started, at +25; the answer is recorded at +30: both were made after the owner answered
    const threadAsk = (ms, question, rec) => {
      const q = okAt(ms, ['ask', ...RATE, '--detail', '--ticket', T, '--question', question, '--recommendation', rec]);
      const th = okAt(ms, ['thread', 'new', question, '--subject', JSON.stringify({ kind: 'item', ref: `question:${q}` })], {}).split('\n')[0];
      okAt(ms, ['thread', 'reply', th, `It reads "${rec}" for now. Keep it?`, '--refs', `question:${q}`]);
      return { q, th };
    };
    const g3 = threadAsk(20 * MIN, 'Should the toast read "Saved"?', 'Saved');
    const u3 = okAt(20 * MIN, ['thread', 'say', g3.th, 'Make it "Saved just now"'], {}).split('\n')[0];
    const g4 = threadAsk(20 * MIN, 'Should the hint read "Tip"?', 'Tip');
    const u4 = okAt(20 * MIN, ['thread', 'say', g4.th, 'Make it "Hint"'], {}).split('\n')[0];
    const FU3 = 'console-03-toast';
    okAt(25 * MIN, ['ticket', 'add', FU3, '--json', JSON.stringify({ title: FU3, feature: 'chores', component: 'console', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['src/**'], done_when: ['its suite passes in CI'], notes: 'n' })]);
    F.g(['branch', 'chore-hint', 'HEAD'], old);
    okAt(25 * MIN, ['chore', 'adopt', 'hint', '--for', g4.q]);
    okAt(30 * MIN, ['answer', g3.q, 'Saved just now', '--from-turn', u3]);
    okAt(30 * MIN, ['answer', g4.q, 'Hint', '--from-turn', u4]);
    assert.ok(view(g3.q).answered_at > line(u3).created_at, 'recorded after the turn');
    assert.match(okAt(31 * MIN, ['detail', g3.q, '--follow-up', FU3]), /^a-/, 'G3: a ticket added after the owner\'s turn is made for the answer');
    assert.equal(fuAt(31 * MIN, g3.q)?.severity, 'low');
    assert.match(okAt(31 * MIN, ['detail', g4.q, '--chore', 'hint']), /^a-/, 'G4: a chore started after the owner\'s turn is made for the answer');
    assert.equal(fuAt(31 * MIN, g4.q)?.severity, 'low');

    // G2: a thread turn recorded 2.5 days late: high 3.5 days after the turn, a day after the record
    const g2 = threadAsk(40 * MIN, 'Should the badge read "New"?', 'New');
    const u2 = okAt(40 * MIN, ['thread', 'say', g2.th, 'Call it "Fresh"'], {}).split('\n')[0];
    // G6: an open detail question the owner replied to in its thread, and one nobody replied to
    const g6 = threadAsk(40 * MIN, 'Should the tab read "Inbox"?', 'Inbox');
    const u6 = okAt(40 * MIN, ['thread', 'say', g6.th, 'Call it "Mail"'], {}).split('\n')[0];
    const quiet = okAt(40 * MIN, ['ask', ...RATE, '--detail', '--ticket', T, '--question', 'Should the menu read "Menu"?', '--recommendation', 'Menu']);
    okAt(40 * MIN + 2.5 * DAY, ['answer', g2.q, 'Fresh', '--from-turn', u2]);
    assert.equal(fuAt(40 * MIN + 2.5 * DAY, g2.q)?.severity, 'medium', 'owed, not yet three days after the turn');
    const later = findingsAt(40 * MIN + 3.5 * DAY);
    const f2 = later.find((x) => x.kind === 'detail-follow-up' && x.subject === g2.q);
    assert.equal(f2?.severity, 'high', 'G2: three days after the owner\'s turn, though one after it was recorded');
    const w6 = later.find((x) => x.kind === 'owner-question-waiting' && x.subject === g6.q);
    assert.equal(w6?.severity, 'medium', 'G6 (round 7, N2): replied to in its thread and not recorded: medium, never a re-ask');
    assert.match(w6.suggestion, new RegExp(`from ${u6} on .*answer ${g6.q} "<their answer>" --from-turn <the turn that gives it>`), 'round 8: read on from that turn');
    assert.equal(later.find((x) => x.kind === 'owner-question-waiting' && x.subject === quiet)?.severity, 'low', 'no reply: no reminder needed');

    // H3: what log-check and validate refuse. Lines by hand, dated after every line above.
    const AHEAD = 4 * DAY;
    const before = at(AHEAD, ['validate'], SUP);
    assert.doesNotMatch(`${before.out}\n${before.err}`, /a detail question \(detail: true\)|detail\.reading agrees/, 'nothing about detail questions yet');
    const base = { type: 'question', kind: 'owner-decision', ticket: T, recommendation: 'Go', detail: true };
    const shapes = [
      ['a class', { class: 'new-feature' }, /this one has a class \(new-feature\)/],
      ['blocks', { blocks: [T] }, /this one has blocks/],
      ['a default', { default: 'Go' }, /this one has a default/],
      ['a one-way door', { kind: 'one-way-door' }, /this one has a one-way door/],
    ];
    const bad = shapes.map(([what, extra], i) => hand('supervisor', { ...base, question: `Bad detail ${i}: ${what}?`, ...extra }, AHEAD));
    // detail on an act that isn't a carry-answer
    const badAct = hand('supervisor', { type: 'act', class: 'approve-spec', what: 'ok', refs: [T], detail: { q: qa, answered_at: view(qa).answered_at, reading: 'agrees' } }, AHEAD);
    // agreeing readings detail --agrees refuses: the bare pick of another option (probe A), and one after
    // a reading that named a follow-up for the same answer
    const forged = hand('supervisor', { type: 'act', class: 'carry-answer', what: 'read as agreeing', refs: [qa, T], reversible: true, detail: { q: qa, answered_at: view(qa).answered_at, reading: 'agrees' } }, AHEAD);
    const after = hand('supervisor', { type: 'act', class: 'carry-answer', what: 'read as agreeing', refs: [l2, T], reversible: true, detail: { q: l2, answered_at: view(l2).answered_at, reading: 'agrees', read: 'yes to Welcome' } }, AHEAD);
    const exact = hand('supervisor', { type: 'act', class: 'carry-answer', what: 'read as agreeing', refs: [qe, T], reversible: true, detail: { q: qe, answered_at: view(qe).answered_at, reading: 'agrees' } }, AHEAD);
    const v = at(AHEAD + MIN, ['validate'], SUP);
    const said = `${v.out}\n${v.err}`;
    assert.notEqual(v.status, 0, 'validate fails');
    for (const [i, [what, , why]] of shapes.entries()) assert.match(said, new RegExp(`${bad[i]}: a detail question \\(detail: true\\) blocks nothing.*${why.source}`), `validate: ${what}`);
    assert.match(said, new RegExp(`${forged}: reads ${qa}'s answer as agreeing \\(detail.reading agrees\\), which detail --agrees refuses: the owner's answer "Store" picks "Store", another option`));
    assert.match(said, new RegExp(`${after}: reads ${l2}'s answer as agreeing .*already read it as differing and named ${FU} to apply it`));
    assert.match(said, new RegExp(`${exact}: reads ${qe}'s answer as agreeing .*the owner picked the recommendation "[^"]*" itself, nothing added: that is agreement`));
    const lc = at(AHEAD + MIN, ['log-check'], SUP);
    const checked = `${lc.out}\n${lc.err}`;
    assert.notEqual(lc.status, 0, 'log-check fails');
    for (const [what, , why] of shapes) assert.match(checked, why, `log-check: ${what}`);
    assert.match(checked, /detail is on a carry-answer act only/, `log-check: ${badAct}`);
    // the readers: a line that can't be a detail question is a plain one, and a refused reading reads nothing
    for (const q of bad) assert.equal(view(q).detail, undefined, `${q} reads as a plain question`);
    assert.ok(fuAt(AHEAD + MIN, qa), 'the forged agreeing reading of probe A clears nothing');
  } finally { F.done(); }
});
