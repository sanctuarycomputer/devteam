// Detail questions (ask --detail), PR #961 round 8 (finals O and P): the kit checks mechanical facts;
// the supervisor reads meaning, and the owner sees and can correct the reading.
// - Agreement: the owner's bare pick of the recommendation is agreement, settled by the kit with no
//   supervisor step (observe-metrics writes its act for the record). A pick of another option, or any
//   file, is never agreement: --agrees is refused. Any words are read by the supervisor: --agrees
//   needs --read "<its one-line reading>", the owner's words quoted on the record; words naming another
//   option need a reading naming it, and metrics asks for a second look. No word list: O's and P's
//   probes ("yes" in a thread after the merge, "Sounds good!", "Approved", "Saved works for me") are
//   taken with a reading, and "👎", "Saved??" and "~~Saved~~" can't be recorded without one.
// - O1, P F1: detail --no-change "<why>" closes an answer whose choice already shipped, after the merge,
//   with no commit; the card shows why, and the owner can correct it. Round 9 holds it to --agrees's
//   mechanical facts and gives it a second look (detail-questions.round9.test.mjs).
// - P F2: the owner's correction of a settling act (the bare pick's, an agreeing reading, a no-change),
//   from the card, their terminal or a change of mind in a thread, is a fresh answer: a follow-up when
//   it differs from what shipped (--follow-up, --applied-in), --no-change when it doesn't.
// - Minors: an unrated detail question is stake 1, urgency 1, and rate --stake 2 is refused; the
//   reply finding says to read the thread on from the turn; a pending follow-up is observed once; an
//   unanswered detail question leaves the Inbox question_default_after_hours after its work merged,
//   closed unanswered; the refusal quotes the owner's words, never the label; a trust figure counts
//   the readings the owner corrected.
// - HOME: the fixture's commands run with HOME in the fixture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { json, line as logLine, multiFixture, review, write } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RATE = ['--stake', '1', '--urgency', '1'];
const VERIF = '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n';
const MIN = 60000;
const DAY = 24 * 60 * MIN;
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

// A console ticket ready to merge (detail-questions.landing.test.mjs).
function ready(F, id) {
  F.ticket(id);
  const w = path.join(F.old, '.worktrees', id);
  F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/trunk'], F.console);
  const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
  write(path.join(tdir, 'spec.md'), '# spec\n');
  write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
  write(path.join(tdir, 'verification.md'), VERIF);
  write(path.join(w, `src/${id}.js`), `${id}\n`);
  F.g(['add', '-A'], w); F.g(['commit', '-qm', `${id}: work`], w);
  write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', F.g(['rev-parse', 'HEAD'], w)));
  F.g(['add', '-A'], w); F.g(['commit', '-qm', 'review'], w); F.g(['push', '-q', 'origin', `ticket/${id}`], w);
  F.okIn(F.old, ['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
  F.okIn(F.old, ['act', '--class', 'approve-plan', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
  write(path.join(F.old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n\n## Details\n\nA detail.\n`);
}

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

test('detail questions, round 8: mechanical facts, the supervisor\'s reading, no-change, corrections and the minors', () => {
  const F = multiFixture('detail-round8', { home: true });
  const { old, okIn, runIn } = F;
  try {
    const at = clocked(F);
    const okAt = (ms, args, role = SUP) => { const r = at(ms, args, role); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
    const ask = (args, rate = RATE) => { const r = runIn(old, ['ask', ...rate, ...args], SUP); assert.equal(r.status, 0, r.err); return r.out.trim(); };
    const owner = (args) => okIn(old, args);
    const sup = (args) => okIn(old, args, SUP);
    const dq = (q, args = []) => runIn(old, ['detail', q, ...args], SUP);
    const metrics = () => json(okIn(old, ['metrics', '--json'], SUP));
    const findingsAt = (ms) => json(okAt(ms, ['metrics', '--json'])).findings;
    const fu = (q) => metrics().findings.find((f) => f.kind === 'detail-follow-up' && f.subject === q);
    const anyFinding = (q) => metrics().findings.filter((f) => f.subject === q && /^detail-|owner-question-waiting/.test(f.kind));
    const line = (id) => json(okIn(old, ['log', '--id', id, '--json']))[0];
    const view = (q) => json(okIn(old, ['questions', '--all', '--json'], SUP)).find((x) => x.id === q);
    const data = () => json(okIn(old, ['dashboard-data']));
    const outcome = (q) => data().ooda.answered.find((x) => x.id === q)?.detail_outcome;
    const thread = (q, title) => owner(['thread', 'new', title, '--subject', JSON.stringify({ kind: 'item', ref: `question:${q}` })]).split('\n')[0];
    let k = 0;
    const saveStore = (t) => ask(['--detail', '--ticket', t, '--question', `Should save button ${k++} read "Save" or "Store"?`, '--recommendation', 'Save', '--options', 'Save', 'Store']);
    const saved = (t) => ask(['--detail', '--ticket', t, '--question', `Can toast ${k++} read "Saved"?`, '--recommendation', 'Saved']);
    // the supervisor's reading: offered by the finding, refused without --read, taken with it
    const offered = (q, what) => {
      const s = fu(q)?.suggestion ?? '';
      assert.match(s, new RegExp(`detail ${q} --agrees --read "<your one-line reading of them>" if they agree`), `${what}: --agrees --read offered`);
      const r = dq(q, ['--agrees']);
      assert.notEqual(r.status, 0, `${what}: no reading, refused`);
      assert.match(r.err, /--agrees needs --read "<your one-line reading of them>", which the owner sees on their card and can correct/, `${what}: ${r.err}`);
      assert.ok(fu(q), `${what}: still owed`);
      return r;
    };
    const read = (q, reading, what) => {
      const a = sup(['detail', q, '--agrees', '--read', reading]);
      const l = line(a);
      assert.equal(l.detail.reading, 'agrees');
      assert.equal(l.detail.read, reading, `${what}: the reading on the record`);
      assert.equal(fu(q), undefined, `${what}: settled`);
      const o = outcome(q);
      assert.equal(o?.agreed, true, `${what}: read as agreeing`);
      assert.equal(o?.read, reading, `${what}: the card has the reading`);
      return a;
    };

    // Tickets: T is built (never merged here); TM merges before the owner answers (O's and P's case)
    const T = 'console-01-copy';
    F.ticket(T);
    const TM = 'console-02-merged';
    ready(F, TM);

    // 4. Minor: a detail question asked with no rating is stake 1, urgency 1; rate --stake 2 is refused
    const qr = ask(['--detail', '--ticket', T, '--question', 'Should the tab read "Home"?', '--recommendation', 'Home'], []);
    assert.equal(view(qr).stake, 1, 'stake 1 by default');
    assert.equal(view(qr).urgency, 1, 'urgency 1 by default');
    const r2 = runIn(old, ['rate', qr, '--stake', '2'], SUP);
    assert.notEqual(r2.status, 0, 'rate --stake 2 refused');
    assert.match(r2.err, new RegExp(`--stake 2: ${qr} is a detail question, which is stake 1`));

    // Questions on TM, asked before it merges; the answers come after the merge
    const qYes = saved(TM);
    const qSounds = saved(TM);
    const qApproved = saved(TM);
    const qWorks = saved(TM);
    const qDown = saveStore(TM);
    const qDoubt = saved(TM);
    const qStrike = saved(TM);
    const qMis = saveStore(TM);
    const qStale = saved(TM);
    okIn(old, ['merge', TM], SUP);
    assert.ok(data().questions.some((x) => x.id === qStale), 'just merged: still in the Inbox');

    // 1. A pick of the recommendation, no words, no file: agreement, settled by the kit, nothing owed
    owner(['answer', qMis, '--choice', 'Save']);
    assert.deepEqual(anyFinding(qMis), [], 'the bare pick: no finding, no supervisor step');
    assert.equal(outcome(qMis).matched, true);
    assert.equal(outcome(qMis).state, 'logged');
    const rm = dq(qMis, ['--agrees', '--read', 'yes']);
    assert.notEqual(rm.status, 0);
    assert.match(rm.err, /that is agreement, so nothing changes and no follow-up is owed\. The kit records it itself/);
    // the tick writes its act, for the record and the owner's correction
    sup(['observe-metrics']);
    const mAct = outcome(qMis).act;
    assert.match(mAct ?? '', /^a-/, 'observe-metrics recorded the bare pick');
    assert.deepEqual(line(mAct).detail, { q: qMis, answered_at: view(qMis).answered_at, reading: 'matched' });
    sup(['observe-metrics']);
    assert.equal(json(okIn(old, ['log', '--type', 'act', '--json'], SUP)).filter((a) => a.detail?.q === qMis).length, 1, 'recorded once');

    // 1. A pick of another option is never agreement, with a reading or without
    const qOther = saveStore(T);
    owner(['answer', qOther, '--choice', 'Store']);
    assert.doesNotMatch(fu(qOther).suggestion, /--agrees/, 'never offered');
    const ro = dq(qOther, ['--agrees', '--read', 'they want Save really']);
    assert.notEqual(ro.status, 0);
    assert.match(ro.err, /--agrees: the owner's answer "Store" picks "Store", another option than the recommendation "Save": a pick of another option is never agreement; record what applies it/);

    // O1, P F1: the owner's plain yes in a thread after the merge. The supervisor showed "Saved"; the
    // owner said "yes"; recorded --from-turn. The finding offers the reading and --no-change; with no
    // --read it is refused, quoting the owner's words, not the label; with one it is taken
    const TY = thread(qYes, 'The toast');
    sup(['thread', 'reply', TY, 'Going with "Saved" on the toast. Ok?', '--refs', `question:${qYes}`]);
    const uYes = owner(['thread', 'say', TY, 'yes']).split('\n')[0];
    sup(['answer', qYes, 'Saved', '--from-turn', uYes]);
    assert.match(fu(qYes).suggestion, new RegExp(`or, if what ${TM} shipped already is their choice: detail ${qYes} --no-change "<why>"`), 'the honest exit after a merge is named');
    const ry = offered(qYes, 'thread "yes"');
    assert.match(ry.err, /the owner's words "yes" are yours to read/, 'the refusal quotes the owner\'s words');
    assert.doesNotMatch(ry.err, /the owner's words "Saved"/, 'never the supervisor\'s label');
    const yAct = read(qYes, 'yes to the "Saved" shown in the thread', 'thread "yes"');
    assert.match(line(yAct).what, /their words: "yes"/, 'the owner\'s words stay quoted on the record');

    // "Sounds good!" from chat, "Approved" in the card's words box, "Saved works for me" in the terminal
    sup(['answer', qSounds, 'Saved', '--from-chat', '--said', 'Sounds good!']);
    offered(qSounds, '"Sounds good!"');
    read(qSounds, '"Sounds good!" to the Saved toast I proposed', '"Sounds good!"');
    owner(['answer', qApproved, '--in-words', '--', 'Approved']);
    offered(qApproved, '"Approved"');
    owner(['answer', qWorks, 'Saved works for me']);
    offered(qWorks, '"Saved works for me"');
    read(qWorks, 'they say Saved works for them', '"Saved works for me"');

    // 2. --no-change: what shipped already is their choice. No commit, the card shows why
    const nc = sup(['detail', qApproved, '--no-change', 'they approved the "Saved" that shipped in console-02-merged']);
    assert.equal(line(nc).detail.reading, 'no-change');
    assert.equal(fu(qApproved), undefined, 'closed with no change');
    assert.equal(outcome(qApproved).no_change, 'they approved the "Saved" that shipped in console-02-merged');
    assert.match(dq(qApproved, ['--no-change', 'again']).err, /already logged/);
    assert.match(runIn(old, ['detail', qApproved, '--no-change'], SUP).err, /--no-change "<why>": say why/, 'a why is required');

    // 1. "👎" with the pick, "Saved??", "~~Saved~~": no word list reads them; without a reading they
    // can't be recorded as agreeing, and the finding stays up
    owner(['answer', qDown, '👎', '--choice', 'Save']);
    offered(qDown, 'a pick of Save with "👎"');
    owner(['answer', qDoubt, 'Saved??']);
    offered(qDoubt, '"Saved??"');
    owner(['answer', qStrike, '~~Saved~~']);
    offered(qStrike, '"~~Saved~~"');
    // the reading is the supervisor's, on the record, and the owner corrects it if wrong
    read(qDoubt, 'the doubled ? reads as emphasis: yes to Saved', '"Saved??" with a reading');
    // a differing reading goes the usual way: a follow-up made for it
    const FD = 'console-03-down';
    F.ticket(FD);
    sup(['detail', qDown, '--follow-up', FD]);
    assert.equal(fu(qDown)?.severity, 'low', 'pending');

    // 1. Words naming another option: --read must name it, and metrics asks for a second look
    const qNot = saveStore(T);
    owner(['answer', qNot, 'Save, not Store']);
    assert.match(fu(qNot).suggestion, /their words name "Store", another option, so your reading must say why they still agree, naming it/);
    const rn = dq(qNot, ['--agrees', '--read', 'yes to Save']);
    assert.notEqual(rn.status, 0);
    assert.match(rn.err, /--read must say why they still agree with "Save", naming "Store"/);
    const nAct = read(qNot, 'Store was rejected in the words', '"Save, not Store"');
    const look = metrics().findings.find((f) => f.kind === 'detail-reading-check' && f.subject === qNot);
    assert.equal(look?.severity, 'low', 'a second look');
    assert.match(look.detail, /though they name "Store"/);
    assert.match(look.suggestion, new RegExp(`correct ${nAct} --retro`));
    // a file is never agreement
    const qFile = saveStore(T);
    const real = fs.realpathSync(old);
    const root = path.join(F.home, '.devteam', 'uploads', `${path.basename(real).replace(/[^A-Za-z0-9-]+/g, '-').slice(0, 40)}-${crypto.createHash('sha256').update(real).digest('hex').slice(0, 8)}`);
    const folder = path.join(root, `2026-12-07-${'b2'.repeat(12)}`);
    write(path.join(folder, 'm.png'), 'png');
    owner(['answer', qFile, '--choice', 'Save', '--files', JSON.stringify([{ name: 'm.png', path: path.join(folder, 'm.png'), bytes: 3 }])]);
    assert.doesNotMatch(fu(qFile).suggestion, /--agrees/, 'never offered with a file');
    const rf = dq(qFile, ['--agrees', '--read', 'yes to Save']);
    assert.notEqual(rf.status, 0);
    assert.match(rf.err, /an answer with a file is never agreement/);

    // a pending follow-up that turns out to need no change: --no-change closes it (no empty commit).
    // Round 9 (Q1/R1): the "👎" beside a pick of Save is free words, so --no-change is the supervisor's
    // reading of them, like --read: refused with no why, taken with one, and given a second look
    assert.match(runIn(old, ['detail', qDown, '--no-change'], SUP).err, /--no-change "<why>": say why/, 'the 👎 needs a reading');
    const downNc = sup(['detail', qDown, '--no-change', 'the owner said in passing that Save is what they want after all']);
    assert.equal(fu(qDown), undefined, 'pending, closed with no change');
    const downLook = metrics().findings.find((f) => f.kind === 'detail-reading-check' && f.subject === qDown);
    assert.equal(downLook?.severity, 'low', 'the no-change on the 👎 gets a second look');
    assert.match(downLook.detail, /the owner answered ".*👎.*", and you found what console-02-merged shipped \("Save"\) already is their choice: "the owner said in passing that Save is what they want after all"/, downLook.detail);
    assert.match(downLook.suggestion, new RegExp(`correct ${downNc} --retro`));

    // 3. P F2: the misclick. The owner corrects the bare pick's act: a fresh answer, given at the
    // correction's time. It differs from what shipped, so a follow-up is owed and taken (one made after
    // the correction); "nothing to change" is no longer offered
    const BETWEEN = 'console-06-between';
    F.ticket(BETWEEN);
    owner(['correct', mAct, '--reason', 'No, I misclicked: make it "Save draft"']);
    assert.match(dq(qMis, ['--follow-up', BETWEEN]).err, new RegExp(`--follow-up ${BETWEEN}: ${BETWEEN} was added before the owner answered`), 'the fresh answer\'s time is the correction\'s');
    const mf = fu(qMis);
    assert.equal(mf?.severity, 'medium', 'the correction is owed');
    assert.match(mf.detail, new RegExp(`the owner corrected ${mAct} \\("No, I misclicked: make it "Save draft""\\): that is their answer now`));
    assert.doesNotMatch(mf.suggestion, /nothing to change; log it/);
    assert.equal(outcome(qMis).fresh, 'No, I misclicked: make it "Save draft"');
    assert.match(dq(qMis).err, new RegExp(`The owner corrected ${mAct}: their words there are a fresh answer`));
    assert.match(dq(qMis, ['--applied-in', TM]).err, new RegExp(`--applied-in ${TM}: ${TM} merged with the recommendation`), 'merged: a follow-up');
    const FM = 'console-04-draft';
    F.ticket(FM);
    sup(['detail', qMis, '--follow-up', FM]);
    assert.equal(fu(qMis)?.severity, 'low', 'P F2: the correction is followed up');
    assert.equal(outcome(qMis).state, 'pending');

    // 3. The owner corrects the no-change: the same choice as shipped, said again: --no-change applies
    owner(['correct', nc, '--reason', 'I meant: keep Saved, it is fine as it shipped']);
    assert.equal(fu(qApproved)?.severity, 'medium', 'a fresh answer, read again');
    sup(['detail', qApproved, '--no-change', 'their correction keeps the Saved that shipped']);
    assert.equal(fu(qApproved), undefined);

    // 3. A change of mind in the thread after it settled: recorded with correct --from-turn on the act
    // that settled it, a fresh answer; a follow-up made after it
    const uMind = owner(['thread', 'say', TY, 'Actually, make it "Saved!" with the bang']).split('\n')[0];
    sup(['correct', yAct, '--from-turn', uMind, '--said', 'Actually, make it "Saved!" with the bang']);
    assert.equal(fu(qYes)?.severity, 'medium', 'the change of mind is owed');
    assert.match(fu(qYes).detail, /that is their answer now/);
    const FY = 'console-05-bang';
    F.ticket(FY);
    sup(['detail', qYes, '--follow-up', FY]);
    assert.equal(fu(qYes)?.severity, 'low');

    // the card: the reading and the correction
    const card = outcome(qSounds);
    assert.equal(card.read, '"Sounds good!" to the Saved toast I proposed');

    // the trust figure: readings, and how many the owner corrected (yAct and nc)
    const dr = metrics().efficiency.detail_readings;
    assert.deepEqual(dr, { read: 8, corrected: 2 }, JSON.stringify(dr));

    // validate: an agreeing reading written by hand with no --read fails, and reads nothing
    const view8 = view(qStrike);
    const d = new Date(Date.now() + 60000);
    const forged = `a-${stamp(d)}-supervisor`;
    fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), logLine({ op: 'new', type: 'act', class: 'carry-answer', what: 'read as agreeing', refs: [qStrike, TM], reversible: true, detail: { q: qStrike, answered_at: view8.answered_at, reading: 'agrees' }, id: forged, at: d.toISOString(), by: 'supervisor' }));
    const v = at(2 * MIN, ['validate'], SUP);
    assert.match(`${v.out}\n${v.err}`, new RegExp(`${forged}: reads ${qStrike}'s answer as agreeing \\(detail.reading agrees\\), which detail --agrees refuses: the owner's words "~~Saved~~" are yours to read`), 'validate');
    assert.ok(findingsAt(2 * MIN).find((f) => f.kind === 'detail-follow-up' && f.subject === qStrike), 'the hand reading reads nothing');

    // 4. The pending follow-up's low finding is observed once, not daily. Run before any line dated
    // further ahead (the log never goes back in time, so a later-dated line would date these runs
    // after it, and the daily dedup alone would skip them); counted on the pending key alone
    const obsLog = () => json(okIn(old, ['log', '--type', 'observation', '--json'], SUP));
    const observed = () => obsLog().filter((o) => String(o.source_key ?? '').startsWith(`metrics:detail-follow-up:${qMis}:pending:a-`)).length;
    const readCheck = () => obsLog().filter((o) => o.source_key === `metrics:detail-reading-check:${qNot}:read:${nAct}`).length;
    assert.equal(observed(), 0, 'not observed before');
    okAt(5 * MIN, ['observe-metrics'], SUP);
    assert.equal(observed(), 1, 'observed while pending, on its own key');
    assert.equal(readCheck(), 1, 'the second look on a reading of words naming another option, observed');
    // over a day later, still pending and not late: not observed again (a daily finding would be)
    for (const ms of [12 * 60 * MIN, 24 * 60 * MIN + 10 * MIN]) okAt(ms, ['observe-metrics'], SUP);
    assert.equal(observed(), 1, 'one observation while pending, not one a day');
    assert.equal(readCheck(), 1, 'the second look, once too');

    // Fake-clock cases, further ahead than every line above
    // 4. The stale question: past question_default_after_hours (24 h) after TM merged, it leaves the
    // Inbox, closed unanswered, and nothing is owed
    const dd = json(okAt(25 * 60 * MIN, ['dashboard-data']));
    assert.ok(!dd.questions.some((x) => x.id === qStale), 'left the Inbox');
    const closed = dd.ooda.answered.find((x) => x.id === qStale);
    assert.equal(closed?.detail_closed?.went_with, 'Saved', 'closed unanswered: went with the recommendation');
    assert.equal(findingsAt(25 * 60 * MIN).find((f) => f.subject === qStale), undefined, 'nothing owed');
    assert.ok(!okAt(25 * 60 * MIN, ['questions'], SUP).includes(qStale), 'nor listed as open');

    // 4. The reply finding: read on from the turn; the answer may come later in the thread
    const q3 = okAt(26 * 60 * MIN, ['ask', ...RATE, '--detail', '--ticket', T, '--question', 'Should the inbox be called "Inbox"?', '--recommendation', 'Inbox']);
    const T3 = okAt(26 * 60 * MIN, ['thread', 'new', 'The inbox name', '--subject', JSON.stringify({ kind: 'item', ref: `question:${q3}` })], {}).split('\n')[0];
    okAt(26 * 60 * MIN, ['thread', 'reply', T3, 'It is "Inbox" for now. Keep it?', '--refs', `question:${q3}`]);
    const uh = okAt(26 * 60 * MIN + MIN, ['thread', 'say', T3, 'Hmm, one second'], {}).split('\n')[0];
    okAt(26 * 60 * MIN + 2 * MIN, ['thread', 'say', T3, 'Call it "Mail"'], {});
    const w = findingsAt(4 * DAY).find((f) => f.kind === 'owner-question-waiting' && f.subject === q3);
    assert.equal(w?.severity, 'medium');
    assert.match(w.suggestion, new RegExp(`read the owner's turns in that thread from ${uh} on \\(thread show ${T3}\\); record the answer with answer ${q3} "<their answer>" --from-turn <the turn that gives it>, or nothing is owed`));

  } finally { F.done(); }
});
