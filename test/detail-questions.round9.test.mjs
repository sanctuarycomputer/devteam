// Detail questions (ask --detail), PR #961 round 9 (finals Q and R). Round 8's design stays: the kit
// checks mechanical facts, the supervisor reads meaning, and the owner sees and corrects the reading.
// Round 9 closes the holes the finals found in it:
// - Q1/R1: --no-change obeys the same mechanical rule as --agrees: refused on a pick of another option
//   and on any answer with a file (never offered by the finding either); free words are taken with a
//   why, and only once the ticket shipped; every no-change gets the low second look
//   (detail-reading-check), counts in detail_readings, and validate and the reader refuse a hand one
//   on a pick of another option.
// - Q2/R2: a file the owner drops with a correction is part of their fresh answer: never agreement or
//   no change, and the finding and detail name it.
// - Q3/R3: the unanswered close counts from the later of the merge and the asking; a reply in a thread
//   (after a showing, or in a thread on the question itself) still raises the reply finding once the
//   question closed; a late terminal answer is followed up; a superseded ticket's question closes too;
//   the open question says when it closes.
// - Minors: detail-reading-check clears once question_default_after_hours pass with no correction; a
//   retro's correct --retro only voids the act, never a fresh answer; a carry-answer act written by
//   hand with no detail field never stands in for the bare pick's act, so the owner's correction is
//   always on one the kit reads.
// - HOME: the fixture's commands run with HOME in the fixture.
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
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

// A console ticket ready to merge (detail-questions.round8.test.mjs).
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

// A fake clock: a process started with it runs DT_TEST_CLOCK_MS ahead (detail-questions.round8.test.mjs).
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

test('detail questions, round 9: --no-change is held like --agrees, correction files count, nothing hides, second looks clear', () => {
  const F = seenIn(multiFixture('detail-round9', { home: true }));
  const { old, okIn, runIn } = F;
  try {
    const at = clocked(F);
    const okAt = (ms, args, role = SUP) => { const r = at(ms, args, role); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
    const ask = (args) => { const r = runIn(old, ['ask', ...RATE, ...args], SUP); assert.equal(r.status, 0, r.err); return r.out.trim(); };
    const owner = (args) => okIn(old, args);
    const sup = (args) => okIn(old, args, SUP);
    const dq = (q, args = []) => runIn(old, ['detail', q, ...args], SUP);
    const metrics = () => json(okIn(old, ['metrics', '--json'], SUP));
    const findingsAt = (ms) => json(okAt(ms, ['metrics', '--json'])).findings;
    const fu = (q) => metrics().findings.find((f) => f.kind === 'detail-follow-up' && f.subject === q);
    const look = (q, fs2 = metrics().findings) => fs2.find((f) => f.kind === 'detail-reading-check' && f.subject === q);
    const line = (id) => json(okIn(old, ['log', '--id', id, '--json']))[0];
    const data = () => json(okIn(old, ['dashboard-data']));
    const outcome = (q) => data().ooda.answered.find((x) => x.id === q)?.detail_outcome;
    const thread = (q, title) => owner(['thread', 'new', title, '--subject', JSON.stringify({ kind: 'item', ref: `question:${q}` })]).split('\n')[0];
    let k = 0;
    const saveStore = (t) => ask(['--detail', '--ticket', t, '--question', `Should save button ${k++} read "Save" or "Store"?`, '--recommendation', 'Save', '--options', 'Save', 'Store']);
    const saved = (t) => ask(['--detail', '--ticket', t, '--question', `Can toast ${k++} read "Saved"?`, '--recommendation', 'Saved']);
    // an upload the owner's --files can name (detail-questions.round8.test.mjs)
    const real = fs.realpathSync(old);
    const root = path.join(F.home, '.devteam', 'uploads', `${path.basename(real).replace(/[^A-Za-z0-9-]+/g, '-').slice(0, 40)}-${crypto.createHash('sha256').update(real).digest('hex').slice(0, 8)}`);
    const upload = (name, n) => { const folder = path.join(root, `2026-12-07-${n.repeat(12)}`); write(path.join(folder, name), 'png'); return JSON.stringify([{ name, path: path.join(folder, name), bytes: 3 }]); };

    // Tickets: T is built and never merged; TM merges before the owner answers; TS is superseded
    const T = 'console-01-copy';
    F.ticket(T);
    const TM = 'console-02-merged';
    ready(F, TM);
    const TS = 'console-03-gone';
    F.ticket(TS);
    const TS2 = 'console-04-instead';
    F.ticket(TS2);

    const qStore = saveStore(TM);
    const qFile = saveStore(TM);
    const qFine = saved(TM);
    const qPick = saveStore(TM);
    const qRetro = saved(TM);
    const qHand = saveStore(TM);
    const qStale = saved(TM);
    const qShown = saved(TM);
    const qLate = saveStore(TM);
    const qGone = saved(TS);
    okIn(old, ['merge', TM], SUP);
    // the open card is told when it will close: TM merged, so 24 h after (no earlier than asked)
    const open = data().questions.find((x) => x.id === qStale);
    assert.equal(open?.detail_closes?.from, 'merged', JSON.stringify(open?.detail_closes));
    assert.equal(open.detail_closes.hours, 24);
    assert.ok(Date.parse(open.detail_closes.at) > Date.now() + 23 * HOUR, 'about a day out');
    // T hasn't merged: no time yet, the hours to say "24 hours after it merges"
    const qOpenT = saved(T);
    assert.deepEqual(data().questions.find((x) => x.id === qOpenT)?.detail_closes, { at: null, from: null, hours: 24 });

    const refused = (r, re) => { assert.notEqual(r.status, 0); assert.match(r.err, re); };
    // Q1/R1, probe P1 / A: a pick of another option ("Store", when "Save" shipped) is never "no change"
    owner(['answer', qStore, '--choice', 'Store']);
    refused(dq(qStore, ['--no-change', 'Save is fine really']), /--no-change: they picked "Store", not the recommendation "Save": a pick of another option is applied/);
    assert.doesNotMatch(dq(qStore).out, /--no-change "|--agrees --read/, 'never offered');
    assert.equal(outcome(qStore).state, 'follow-up', 'still owed');

    // probe P1b / B: a pick of Save with a file is never "no change"
    owner(['answer', qFile, '--choice', 'Save', '--files', upload('m.png', 'b3')]);
    assert.doesNotMatch(dq(qFile).out, /--no-change "/, 'never offered with a file');
    refused(dq(qFile, ['--no-change', 'fine']), /--no-change: they dropped 1 file with their answer: read it and apply it/);

    // free words before the ticket shipped: refused (nothing shipped can be their choice yet)
    const qEarly = saved(T);
    owner(['answer', qEarly, 'Fine as is']);
    assert.doesNotMatch(dq(qEarly).out, /--no-change "/, 'not offered before the merge');
    refused(dq(qEarly, ['--no-change', 'they keep Saved']), new RegExp(`--no-change: ${T} hasn't shipped, so nothing shipped can be their choice yet`));

    // free words after the ship: taken with a why, with the second look a reading gets; counted as read
    owner(['answer', qFine, 'Fine as is']);
    assert.match(dq(qFine).out, new RegExp(`detail ${qFine} --no-change "`));
    const nc = sup(['detail', qFine, '--no-change', 'they keep the Saved that shipped']);
    assert.equal(fu(qFine), undefined, 'closed');
    const lk = look(qFine);
    assert.equal(lk?.severity, 'low', 'a second look at every no-change');
    assert.match(lk.detail, new RegExp(`they answered "Fine as is", and you closed it with no change \\(${TM}\\): "they keep the Saved that shipped"`), lk.detail);
    assert.match(lk.suggestion, new RegExp(`correct ${nc} --retro`));
    assert.match(lk.suggestion, /this clears by itself in 24 h/);
    assert.equal(outcome(qFine).no_change, 'they keep the Saved that shipped', 'the card has the why');

    // Q2/R2, probe P2 / C: the bare pick, recorded by the tick, corrected with a file: the file is part
    // of the fresh answer; never agreement, never no change; the finding and detail name it
    owner(['answer', qPick, '--choice', 'Save']);
    okAt(3 * MIN, ['observe-metrics']);
    const pAct = outcome(qPick).act;
    assert.match(pAct ?? '', /^a-/);
    okAt(4 * MIN, ['correct', pAct, '--reason', 'like this', '--files', upload('want.png', 'c4')], {});
    const pf = findingsAt(5 * MIN).find((f) => f.kind === 'detail-follow-up' && f.subject === qPick);
    assert.equal(pf?.severity, 'medium');
    assert.match(pf.detail, /"like this" \(with 1 file\)/, pf.detail);
    refused(at(5 * MIN, ['detail', qPick, '--agrees', '--read', 'they like it'], SUP), /they dropped 1 file/);
    refused(at(5 * MIN, ['detail', qPick, '--no-change', 'they like what shipped'], SUP), /they dropped 1 file/);
    const pd = at(5 * MIN, ['detail', qPick], SUP).out;
    assert.match(pd, new RegExp(`"like this" \\(their correction of ${pAct}\\) with 1 file \\(log --id ${pAct} --json lists them: read them too\\)`), pd);

    // Minor (Q, R): a retro's correct --retro of a settling act only voids it, never a fresh answer: the
    // first answer is read again, and the retro's reason is never quoted as the owner's
    okAt(6 * MIN, ['answer', qRetro, 'Yes, Saved'], {});
    const rAct = okAt(7 * MIN, ['detail', qRetro, '--agrees', '--read', 'yes to Saved']);
    okAt(8 * MIN, ['correct', rAct, '--retro', '--reason', 'Store was meant really']);
    const ro = json(okAt(9 * MIN, ['dashboard-data'], {})).ooda.answered.find((x) => x.id === qRetro).detail_outcome;
    assert.equal(ro.fresh, null, 'no fresh answer from a retro');
    assert.equal(ro.state, 'follow-up', 'the first answer is owed again');
    const rfu = findingsAt(9 * MIN).find((f) => f.kind === 'detail-follow-up' && f.subject === qRetro);
    assert.match(rfu.detail, /owed: "Yes, Saved"/, 'the first answer, read again');
    assert.doesNotMatch(rfu.detail, /Store was meant/, 'never the retro\'s words as the owner\'s');
    const rd = at(9 * MIN, ['detail', qRetro], SUP).out;
    assert.match(rd, /owed w-[0-9a-f]+: "Yes, Saved"[\s\S]*--agrees --read/, 'it may still be read as agreeing');
    assert.doesNotMatch(rd, /Store was meant/);

    // Minor (Q): a carry-answer act written by hand never stands in for the bare pick's act; round 16: it
    // named work for the question, so the pick isn't the kit's to settle: merged work shows it
    okAt(10 * MIN, ['answer', qHand, '--choice', 'Save'], {});
    const hand = okAt(11 * MIN, ['act', '--class', 'carry-answer', '--refs', qHand, TM, '--', `carried ${qHand} by hand`]);
    assert.equal(line(hand).detail, undefined, 'no detail field');
    const ho = (ms) => json(okAt(ms, ['dashboard-data'], {})).ooda.answered.find((x) => x.id === qHand).detail_outcome;
    assert.deepEqual([ho(12 * MIN).act, ho(12 * MIN).state], [null, 'follow-up']);
    const kitAct = okAt(13 * MIN, ['detail', qHand, '--no-change', 'Save shipped', '--evidence', TM]).trim();
    assert.equal(ho(14 * MIN).act, kitAct);
    // the owner's correction of either act is an answer of theirs
    okAt(14 * MIN, ['correct', hand, '--reason', 'not this'], {});
    assert.deepEqual([ho(15 * MIN).state, ho(15 * MIN).fresh], ['follow-up', 'not this']);
    okAt(16 * MIN, ['correct', kitAct, '--reason', 'I meant Store'], {});
    assert.deepEqual([ho(17 * MIN).state, ho(17 * MIN).fresh], ['follow-up', 'I meant Store']);

    // Q3/R3 setup: a showing of qShown in a thread now; the owner replies only after it closed
    const TSH = thread(qShown, 'The toast');
    okAt(18 * MIN, ['thread', 'reply', TSH, 'Going with "Saved" on the toast. Keep it?', '--refs', `question:${qShown}`]);
    // a superseded ticket: its question closes the same way, counted from the supersede
    okAt(19 * MIN, ['ticket', 'set', TS, '--json', JSON.stringify({ superseded_by: TS2 })]);
    assert.equal(json(okAt(20 * MIN, ['dashboard-data'], {})).questions.find((x) => x.id === qGone)?.detail_closes?.from, 'superseded');

    // Fake-clock cases, further ahead than every line above
    // Minor: the second look clears once question_default_after_hours pass with no correction
    assert.ok(look(qFine, findingsAt(23 * HOUR)), 'still up within the day');
    assert.equal(look(qFine, findingsAt(25 * HOUR)), undefined, 'cleared: never permanent');

    // Q3: closed unanswered past 24 h after the merge, then answered late in threads
    const d25 = json(okAt(25 * HOUR, ['dashboard-data'], {}));
    assert.ok(!d25.questions.some((x) => x.id === qStale), 'left the Inbox');
    assert.deepEqual(d25.ooda.answered.find((x) => x.id === qStale)?.detail_closed, { went_with: 'Saved', at: open.detail_closes.at, from: 'merged' });
    assert.equal(d25.ooda.answered.find((x) => x.id === qGone)?.detail_closed?.from, 'superseded', 'the superseded ticket\'s question closed too');
    assert.ok(!d25.questions.some((x) => x.id === qGone));
    assert.equal(findingsAt(25 * HOUR).find((f) => f.subject === qStale), undefined, 'nothing owed while nobody answers');
    // probe P4: the owner replies to the showing after the close
    const uShown = okAt(25 * HOUR + MIN, ['thread', 'say', TSH, 'No, make it "All saved"'], {}).split('\n')[0];
    // probe E: the owner opens a thread on the closed question and writes there
    const TST = okAt(25 * HOUR + 2 * MIN, ['thread', 'new', 'Actually call it "Done"', '--subject', JSON.stringify({ kind: 'item', ref: `question:${qStale}` })], {}).split('\n')[0];
    const uStale = json(okIn(old, ['log', '--type', 'turn', '--json'], SUP)).find((u) => u.thread === TST)?.id;
    assert.match(uStale ?? '', /^u-/);
    const late = findingsAt(25 * HOUR + 5 * MIN);
    for (const [q, u, t] of [[qShown, uShown, TSH], [qStale, uStale, TST]]) {
      const w = late.find((f) => f.kind === 'owner-question-waiting' && f.subject === q);
      assert.equal(w?.severity, 'medium', `${q}: a reply after the close is still surfaced`);
      assert.match(w.suggestion, new RegExp(`the owner wrote in ${t} after it was last shown there.*from ${u} on`));
    }
    // a late answer from the terminal: read like any, and followed up as it differs
    okAt(26 * HOUR, ['answer', qLate, '--choice', 'Store'], {});
    const lf = findingsAt(26 * HOUR + MIN).find((f) => f.kind === 'detail-follow-up' && f.subject === qLate);
    assert.equal(lf?.severity, 'medium', 'a late answer is followed up');

    // Q3 (a), probe P3: asked two days after its ticket merged: the Inbox shows it for its full day
    const qAfter = okAt(2 * DAY, ['ask', ...RATE, '--detail', '--ticket', TM, '--question', 'Should the banner read "Welcome"?', '--recommendation', 'Welcome']);
    const inbox = json(okAt(2 * DAY + MIN, ['dashboard-data'], {}));
    const listed = inbox.questions.find((x) => x.id === qAfter);
    assert.ok(listed, 'in the Inbox, though its ticket merged two days ago');
    assert.ok(Date.parse(listed.detail_closes.at) >= Date.parse(listed.asked_at) + 24 * HOUR, 'closes a day after it was asked');
    assert.ok(!inbox.ooda.answered.some((x) => x.id === qAfter), 'not closed');
    assert.ok(!json(okAt(3 * DAY + MIN, ['dashboard-data'], {})).questions.some((x) => x.id === qAfter), 'closed a day after it was asked');
  } finally { F.done(); }
});
