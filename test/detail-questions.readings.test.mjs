// Detail questions (ask --detail): what counts as the owner's answer having been read and applied.
// The reader (detailOutcomes, detailTarget, detailLanding) decides, so a carry-answer act written by
// hand (act --class carry-answer) is held to the same checks as detail's own. Review rounds 3 of
// PR #961: an answer with the owner's own words (said, from chat or a thread) is never an exact match;
// an exact match is case-sensitive; an owner correct of a reading voids it; an act from before the
// answer never counts, and only detail --agrees marks a reading as agreeing; a ticket named by hand
// must have been made for this answer; a chore started --for the question before the answer is no
// follow-up; a merge of the question's own ticket within a minute of the answer is not read as
// applying it; a new answer needs a new reading; --detail refuses --goal; and the Inbox card's
// "went ahead" waits for the ticket's merge (detail_shipped).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, multiFixture, review, write } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RATE = ['--stake', '1', '--urgency', '1'];
const VERIF = '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n';

// A console ticket ready to merge, as detail-questions.test.mjs builds one.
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

test('detail questions: the reader holds every carry-answer act to the answer it read', () => {
  const F = multiFixture('detail-readings', { home: true });
  const { old, okIn, runIn } = F;
  try {
    const ask = (args) => { const r = runIn(old, ['ask', ...RATE, ...args], SUP); assert.equal(r.status, 0, r.err); return r.out.trim(); };
    const owner = (args) => okIn(old, args);
    const sup = (args) => okIn(old, args, SUP);
    const dq = (q, args = []) => runIn(old, ['detail', q, ...args], SUP);
    const findings = () => json(okIn(old, ['metrics', '--json'], SUP)).findings;
    const fu = (q) => findings().find((f) => f.kind === 'detail-follow-up' && f.subject === q);
    const matched = (q) => findings().find((f) => f.kind === 'detail-answer' && f.subject === q);
    const line = (id) => json(okIn(old, ['log', '--id', id, '--json']))[0];
    const view = (q) => json(okIn(old, ['questions', '--all', '--json'], SUP)).find((x) => x.id === q);
    const handAct = (refs, what) => sup(['act', '--class', 'carry-answer', '--refs', ...refs, '--', what]);
    const M = 'console-01-merged';
    ready(F, M);
    sup(['merge', M]);
    const detailQ = (question, rec, extra = []) => ask(['--detail', '--ticket', M, '--question', question, '--recommendation', rec, ...extra]);

    // F5: a detail question names its ticket, never a goal
    const O = sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'a goal for the refusal']).split('\n')[0].trim();
    const G = sup(['goal', 'add', '--title', 'Copy', '--outcome', 'it reads well', '--priority', '1', '--from', O]);
    const rg = runIn(old, ['ask', ...RATE, '--detail', '--goal', G, '--ticket', M, '--question', 'Should the title read "Copy"?', '--recommendation', 'Copy'], SUP);
    assert.notEqual(rg.status, 0, '--detail with --goal is refused');
    assert.match(rg.err, /--detail and --goal, not both/);

    // A F1: an answer recorded from chat carries the owner's words in said; the label alone is never
    // a match, the finding shows the words, and the reading cites them
    const qc = detailQ('Should the save button read "Save" or "Store"?', 'Save', ['--options', 'Save', 'Store']);
    sup(['answer', qc, 'Save', '--from-chat', '--said', 'Save, but write it as Save draft']);
    assert.equal(matched(qc), undefined, 'a chat answer is never the bare pick');
    assert.equal(fu(qc)?.severity, 'medium');
    assert.match(fu(qc).detail, /the owner answered "Save" \(their words: "Save, but write it as Save draft"\)/);
    assert.match(dq(qc).err, /Read their words, then record one: --agrees --read/, 'detail alone is refused: read their words first (round 8)');
    assert.match(dq(qc).err, /their words: "Save, but write it as Save draft"/);
    // the same through a thread (--from-turn): said is the turn's words
    const qt = detailQ('Should the toast read "Saved"?', 'Saved');
    const T = owner(['thread', 'new', 'About the toast', '--subject', JSON.stringify({ kind: 'item', ref: `question:${qt}` })]).split('\n')[0];
    sup(['thread', 'reply', T, 'It reads "Saved" for now. Keep it?', '--refs', `question:${qt}`]);
    const U = owner(['thread', 'say', T, 'Saved, looks good, thanks']).split('\n')[0];
    sup(['answer', qt, 'Saved', '--from-turn', U]);
    assert.equal(matched(qt), undefined, 'a thread answer is never the bare pick');
    assert.match(fu(qt)?.detail ?? '', /their words: "Saved, looks good, thanks"/);
    const agT = line(sup(['detail', qt, '--agrees', '--read', 'yes to Saved, with thanks']));
    assert.match(agT.what, /their words: "Saved, looks good, thanks"/, 'the reading cites the owner\'s words');
    assert.deepEqual(agT.detail, { q: qt, answered_at: view(qt).answered_at, reading: 'agrees', read: 'yes to Saved, with thanks' }, 'bound to the answer it read');
    assert.equal(fu(qt), undefined);

    // A F4: case is the detail, so only the same words count
    const qk = detailQ('Should the button read "Save draft"?', 'Save draft');
    owner(['answer', qk, 'Save Draft']);
    assert.equal(matched(qk), undefined, 'another case is no match');
    assert.equal(fu(qk)?.severity, 'medium');

    // A F2: the owner corrects an --agrees reading: it counts as none, the finding is back with the
    // correction, which is their answer now (round 8), and detail takes a new reading
    const qa = detailQ('Should the last step read "Done"?', 'Done');
    sup(['answer', qa, 'Done', '--from-chat', '--said', 'Yes Done is fine, though maybe Finish']);
    const ag = sup(['detail', qa, '--agrees', '--read', 'yes to Done; Finish was only a maybe']);
    assert.equal(fu(qa), undefined, 'read as agreeing');
    owner(['correct', ag, '--reason', 'No, I meant Finish: change it']);
    assert.equal(fu(qa)?.severity, 'medium', 'corrected: the finding is back');
    assert.match(fu(qa).detail, new RegExp(`the owner corrected ${ag} \\("No, I meant Finish: change it"\\): that is their answer now`));
    assert.match(dq(qa).err, new RegExp(`The owner corrected ${ag}: their words there are a fresh answer`));
    const FA = 'console-02-finish';
    F.ticket(FA);
    sup(['detail', qa, '--follow-up', FA]);
    assert.equal(fu(qa)?.severity, 'low', 'a new reading is taken: its follow-up named');

    // A F3: an act from before the answer never counts, even one that says it reads the owner's words;
    // after the answer, only detail --agrees marks a reading as agreeing
    const qp = detailQ('Should the badge be blue?', 'Blue');
    handAct([qp], "the supervisor reads the owner's words as agreeing");
    sup(['answer', qp, 'Blue', '--from-chat', '--said', 'Blue, sure']);
    assert.equal(fu(qp)?.severity, 'medium', 'an act from before the answer is not a reading of it');
    handAct([qp], "the supervisor reads the owner's words for detail question as agreeing: nothing to change");
    assert.equal(fu(qp)?.severity, 'medium', 'free text saying it agrees is no --agrees');
    assert.match(sup(['detail', qp, '--agrees', '--read', 'yes to Blue']), /^a-/, 'detail still takes the reading');
    assert.equal(fu(qp), undefined);
    // nor does one from before an exact pick: the bare pick is settled by the kit (round 8), and its
    // act, written after the answer, is the one that counts
    const qq = detailQ('Should the badge be round?', 'Round');
    const early = handAct([qq, M], 'carried the answer');
    owner(['answer', qq, 'Round']);
    assert.equal(matched(qq), undefined, 'the bare pick: nothing owed');
    const late = sup(['detail', qq]);
    assert.notEqual(late, early);
    assert.equal(line(late).detail.reading, 'matched', 'logged after the answer');

    // B: a new answer needs a new reading (the act is bound to the answer it read)
    const qr = detailQ('Should the footer say "Thanks"?', 'Thanks');
    sup(['answer', qr, 'Thanks', '--from-chat', '--said', 'Thanks is fine']);
    sup(['detail', qr, '--agrees', '--read', 'Thanks is fine: yes']);
    assert.equal(fu(qr), undefined);
    // answer refuses a second answer, so the new one is the owner's line as a re-asked question's
    // answer (or another kit) writes it: the same line with other words, at a later time
    const dir = path.join(old, 'docs/devteam/run/log');
    const prior = fs.readdirSync(dir).filter((n) => n.endsWith('.jsonl')).flatMap((n) => fs.readFileSync(path.join(dir, n), 'utf8').split('\n').filter(Boolean).map((l) => ({ n, l: JSON.parse(l) }))).filter(({ l }) => l.id === qr && l.answer !== undefined).pop();
    assert.ok(prior, 'the first answer line is in the log');
    fs.appendFileSync(path.join(dir, prior.n), `${JSON.stringify({ ...prior.l, answer: 'Actually: Thank you', at: new Date().toISOString() })}\n`);
    assert.equal(view(qr).answer, 'Actually: Thank you', 'the new answer is the one read');
    assert.equal(fu(qr)?.severity, 'medium', 'answered again: the old reading is not of this answer');
    assert.match(fu(qr).detail, /the owner answered "Actually: Thank you"/);

    // B FB1: a ticket named by hand must have been made for this answer: one added before it never
    // carries it, even once it merges
    const qo = detailQ('Should the list be dense?', 'No');
    const EARLY = 'console-03-early';
    ready(F, EARLY);
    owner(['answer', qo, 'Yes']);
    handAct([qo, EARLY], 'carried the answer');
    assert.equal(fu(qo)?.severity, 'medium', 'an older ticket named by hand: lost');
    assert.match(fu(qo).detail, new RegExp(`${EARLY} was added before the owner answered`));
    sup(['merge', EARLY]);
    assert.equal(fu(qo)?.severity, 'medium', 'and its merge clears nothing');
    // nor one that is already another detail question's follow-up
    const qx = detailQ('Should the header be sticky?', 'No');
    const qy = detailQ('Should the footer be sticky?', 'No');
    owner(['answer', qx, 'Yes']);
    owner(['answer', qy, 'Yes']);
    const SHARED = 'console-04-sticky';
    F.ticket(SHARED);
    sup(['detail', qx, '--follow-up', SHARED]);
    assert.equal(fu(qx)?.severity, 'low');
    assert.match(dq(qy, ['--follow-up', SHARED]).err, new RegExp(`--follow-up ${SHARED}: ${SHARED} is already the follow-up for ${qx}`));
    handAct([qy, SHARED], 'carried the answer');
    assert.equal(fu(qy)?.severity, 'medium', 'another question\'s follow-up named by hand: lost');
    assert.match(fu(qy).detail, new RegExp(`${SHARED} is already the follow-up for ${qx}`));
    assert.equal(fu(qx)?.severity, 'low', 'the first question keeps its follow-up');

    // A F6: a chore started --for the question before the answer is no follow-up, by detail or by hand
    const qh = detailQ('Should the empty state show an icon?', 'No');
    F.g(['branch', 'chore-icon', 'HEAD'], old);
    sup(['chore', 'adopt', 'icon', '--for', qh]);
    owner(['answer', qh, 'Yes']);
    assert.match(dq(qh, ['--chore', 'icon']).err, /--chore icon: chore-icon was not started for this answer/);
    handAct([qh, 'chore-icon'], 'carried the answer');
    assert.equal(fu(qh)?.severity, 'medium', 'a chore started before the answer, named by hand: lost');
    assert.match(fu(qh).detail, /chore-icon was not started for this answer/);

    // B: the question's own ticket merged less than a minute after the answer can't be told from one
    // merged before it: not read as applying it. One merged later is.
    for (const [R, later] of [['console-05-soon', false], ['console-06-later', true]]) {
      ready(F, R);
      const q = ask(['--detail', '--ticket', R, '--question', `Should the ${later ? 'second' : 'first'} heading be bold?`, '--recommendation', 'No']);
      owner(['answer', q, 'Yes']);
      assert.equal(view(q).detail_shipped, false, 'not merged: the card says the work is built with it');
      sup(['detail', q, '--applied-in', R]);
      assert.equal(fu(q)?.severity, 'low');
      // the merge commit's time set from the answer's, so a slow box doesn't move it: 10 seconds after
      // (inside the margin) or 5 minutes after
      const at = new Date(Date.parse(view(q).answered_at) + (later ? 5 * 60000 : 10000)).toISOString();
      okIn(old, ['merge', R], SUP, { GIT_COMMITTER_DATE: at, GIT_AUTHOR_DATE: at });
      assert.equal(view(q).detail_shipped, true, 'merged: the card says the work went ahead');
      if (later) assert.equal(fu(q), undefined, `${R} merged minutes after the answer: applied`);
      else {
        assert.equal(fu(q)?.severity, 'medium', `${R} merged within a minute of the answer: not read as applied`);
        assert.match(fu(q).detail, new RegExp(`${R} merged before the owner answered \\(or within 60 seconds after`));
      }
    }
  } finally { F.done(); }
});
