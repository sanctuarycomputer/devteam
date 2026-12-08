// Detail questions (ask --detail), PR #961 round 8 (finals O and P):
// - The owner's bare pick of the recommendation is settled by the kit with no supervisor step
//   (observe-metrics writes its act for the record).
// - P F2: the owner's correction of a settling act (the bare pick's, a no-change), from the card, their
//   terminal or a change of mind in a thread, is a fresh answer.
// - Minors: an unrated detail question is stake 1, urgency 1, and rate --stake 2 is refused; the
//   reply finding says to read the thread on from the turn; a pending follow-up is observed once; an
//   unanswered detail question leaves the Inbox question_default_after_hours after its work merged,
//   closed unanswered; a trust figure counts the no-changes the owner corrected.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { json, multiFixture, review, write } from './lib/kit.mjs';
import { seenIn } from './lib/detail-seen.mjs';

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
  return (ms, args0, role = {}, extra = {}) => {
    const args = F.seen ? F.seen(F.old, args0, role) : args0;
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(clock).href, F.kitDT, ...args], { cwd: F.old, env: { ...F.env(role), ...extra, DT_TEST_CLOCK_MS: String(ms) }, encoding: 'utf8' });
    return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
  };
}

test('detail questions, round 8: the bare pick, nothing changed, corrections and the minors', () => {
  const F = seenIn(multiFixture('detail-round8', { home: true }));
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
    const qApproved = saved(TM);
    const qMis = saveStore(TM);
    const qStale = saved(TM);
    okIn(old, ['merge', TM], SUP);
    assert.ok(data().questions.some((x) => x.id === qStale), 'just merged: still in the Inbox');

    // 1. A pick of the recommendation, no words, no file: agreement, settled by the kit, nothing owed
    owner(['answer', qMis, '--choice', 'Save']);
    assert.deepEqual(anyFinding(qMis), [], 'the bare pick: no finding, no supervisor step');
    assert.equal(outcome(qMis).matched, true);
    assert.equal(outcome(qMis).state, 'logged');
    assert.match(dq(qMis, ['--no-change', '--reason', 'yes']).err, /nothing is owed/);
    // the tick writes its act, for the record and the owner's correction
    sup(['observe-metrics']);
    const mAct = outcome(qMis).act;
    assert.match(mAct ?? '', /^a-/, 'observe-metrics recorded the bare pick');
    assert.deepEqual(line(mAct).detail, { q: qMis, answers: line(mAct).detail.answers, reading: 'matched' });
    assert.equal(line(mAct).detail.answers.length, 1);
    sup(['observe-metrics']);
    assert.equal(json(okIn(old, ['log', '--type', 'act', '--json'], SUP)).filter((a) => a.detail?.q === qMis).length, 1, 'recorded once');

    // O1, P F1: the owner's plain yes in a thread after the merge, recorded --from-turn
    const TY = thread(qYes, 'The toast');
    sup(['thread', 'reply', TY, 'Going with "Saved" on the toast. Ok?', '--refs', `question:${qYes}`]);
    const uYes = owner(['thread', 'say', TY, 'yes']).split('\n')[0];
    sup(['answer', qYes, 'Saved', '--from-turn', uYes]);
    assert.match(dq(qYes).out, /owed w-[0-9a-f]+: "yes" \(from a thread\)/, 'the owner\'s words, never the supervisor\'s label');
    const yAct = sup(['detail', qYes, '--no-change', '--reason', 'yes to the "Saved" shown in the thread']);
    assert.match(line(yAct).what, /"yes" \(from a thread\)/, 'the owner\'s words stay quoted on the record');
    owner(['answer', qApproved, '--in-words', '--', 'Approved']);
    assert.match(dq(qApproved, ['--no-change']).err, /say why nothing needs to change/, 'a reason is required');
    const nc = sup(['detail', qApproved, '--no-change', '--reason', 'they approved the "Saved" that shipped']);
    assert.equal(fu(qApproved), undefined, 'closed with no change');
    assert.match(dq(qApproved, ['--no-change', '--reason', 'again']).err, /already logged/);


    // 3. P F2: the misclick. The owner corrects the bare pick's act: a fresh answer, given at the
    // correction's time. It differs from what shipped, so a follow-up is owed and taken (one made after
    // the correction); "nothing to change" is no longer offered
    const BETWEEN = 'console-06-between';
    F.ticket(BETWEEN);
    owner(['correct', mAct, '--reason', 'No, I misclicked: make it "Save draft"']);
    assert.match(dq(qMis, ['--follow-up', BETWEEN]).err, new RegExp(`--follow-up ${BETWEEN}: ${BETWEEN} was added before this answer`), 'the fresh answer\'s time is the correction\'s');
    const mf = fu(qMis);
    assert.equal(mf?.severity, 'medium', 'the correction is owed');
    assert.match(mf.detail, /owed: .*"No, I misclicked: make it "Save draft""/);
    assert.equal(outcome(qMis).fresh, 'No, I misclicked: make it "Save draft"');
    assert.match(dq(qMis).out, new RegExp(`\\(their correction of ${mAct}\\)`));
    assert.match(dq(qMis, ['--applied-in', TM]).err, /has already merged/, 'merged: a follow-up');
    const FM = 'console-04-draft';
    F.ticket(FM);
    sup(['detail', qMis, '--follow-up', FM]);
    assert.equal(fu(qMis)?.severity, 'low', 'P F2: the correction is followed up');
    assert.equal(outcome(qMis).state, 'pending');

    // 3. The owner corrects the no-change: the same choice as shipped, said again: --no-change applies
    owner(['correct', nc, '--reason', 'I meant: keep Saved, it is fine as it shipped']);
    assert.equal(fu(qApproved)?.severity, 'medium', 'a fresh answer, read again');
    sup(['detail', qApproved, '--no-change', '--reason', 'their correction keeps the Saved that shipped']);
    assert.equal(fu(qApproved), undefined);

    // 3. A change of mind in the thread after it settled: recorded with correct --from-turn on the act
    // that settled it, a fresh answer; a follow-up made after it
    const uMind = owner(['thread', 'say', TY, 'Actually, make it "Saved!" with the bang']).split('\n')[0];
    sup(['correct', yAct, '--from-turn', uMind, '--said', 'Actually, make it "Saved!" with the bang']);
    assert.equal(fu(qYes)?.severity, 'medium', 'the change of mind is owed');
    assert.match(fu(qYes).detail, /owed: .*with the bang/);
    const FY = 'console-05-bang';
    F.ticket(FY);
    sup(['detail', qYes, '--follow-up', FY]);
    assert.equal(fu(qYes)?.severity, 'low');

    // the trust figure: no-changes, and how many the owner corrected (yAct and nc)
    const dr = metrics().efficiency.detail_readings;
    assert.deepEqual(dr, { read: 3, corrected: 2 }, JSON.stringify(dr));

    // 4. The pending follow-up's low finding is observed once, not daily. Run before any line dated
    // further ahead (the log never goes back in time, so a later-dated line would date these runs
    // after it, and the daily dedup alone would skip them); counted on the pending key alone
    const obsLog = () => json(okIn(old, ['log', '--type', 'observation', '--json'], SUP));
    const observed = () => obsLog().filter((o) => String(o.source_key ?? '').startsWith(`metrics:detail-follow-up:${qMis}:pending:a-`)).length;
    assert.equal(observed(), 0, 'not observed before');
    okAt(5 * MIN, ['observe-metrics'], SUP);
    assert.equal(observed(), 1, 'observed while pending, on its own key');
    // over a day later, still pending and not late: not observed again (a daily finding would be)
    for (const ms of [12 * 60 * MIN, 24 * 60 * MIN + 10 * MIN]) okAt(ms, ['observe-metrics'], SUP);
    assert.equal(observed(), 1, 'one observation while pending, not one a day');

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
