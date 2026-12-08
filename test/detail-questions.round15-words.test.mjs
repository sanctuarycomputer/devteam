// Detail questions (ask --detail), PR #961 round 15 (finals AC and AD), the words beside a pick, the
// supervisor's readings, the labels and the Inbox count: see detail-questions.round15.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { json, multiFixture, write } from './lib/kit.mjs';
import { RATE, SUP, kit, ready } from './lib/detail-round11.mjs';
import { TM, asked } from './lib/detail-round15.mjs';
import { seenIn } from './lib/detail-seen.mjs';

test('detail questions, round 15 (AC2, AC3, AD2): words, files and labels beside the pick are read, and a bare re-pick closes none of them', () => {
  const F = seenIn(multiFixture('detail-round15-words', { home: true }));
  const { old } = F;
  try {
    const { k, qs: [qBare, qWords, qFile, qNever, qPend, qOver] } = asked(F, 6);
    const { owner, sup, dq, refused, outcome } = k;
    // an upload the owner's --files can name (detail-questions.round9.test.mjs)
    const real = fs.realpathSync(old);
    const root = path.join(F.home, '.devteam', 'uploads', `${path.basename(real).replace(/[^A-Za-z0-9-]+/g, '-').slice(0, 40)}-${crypto.createHash('sha256').update(real).digest('hex').slice(0, 8)}`);
    const upload = (name, n) => { const folder = path.join(root, `2026-12-07-${n.repeat(12)}`); write(path.join(folder, name), 'png'); return JSON.stringify([{ name, path: path.join(folder, name), bytes: 3 }]); };
    const store = (q, t) => { owner(['answer', q, '--choice', 'Store']); k.ship(q, t); };
    // the pick in force, bare: owed like any answer, and the merged work shows it
    store(qBare, 'console-30-bare');
    k.settled(qBare, 'Store merged');
    owner(['answer', qBare, '--choice', 'Store']);
    k.owed(qBare, 'the same pick, bare');
    sup(['detail', qBare, '--no-change', 'it is live', '--evidence', 'console-30-bare']);
    k.settled(qBare, 'shown');
    // and it never closes words still open before it
    owner(['answer', qBare, 'in capitals please']);
    owner(['answer', qBare, '--choice', 'Store']);
    k.owed(qBare, 'a bare re-pick after unread words');
    refused(dq(qBare, ['--proposes', 'Save']), /the owner's latest answer is their own pick/, 'a reading they answered');
    // the finding and the act have them all
    owner(['answer', qBare, 'and bold']);
    assert.match(k.fu(qBare).detail, /owed: "in capitals please", "Store", "and bold"/);
    ready(F, 'console-31-caps');
    const act = sup(['detail', qBare, '--follow-up', 'console-31-caps']).trim();
    assert.match(F.okIn(old, ['log', '--id', act], SUP), /"in capitals please"; then "Store"; then "and bold"/);
    sup(['merge', 'console-31-caps']);
    k.settled(qBare, 'all applied');

    // B: a new instruction beside the pick
    store(qWords, 'console-32-words');
    owner(['answer', qWords, 'but write it in capitals: STORE NOW', '--choice', 'Store']);
    k.owed(qWords, 'words beside the pick');
    k.ship(qWords, 'console-33-words2');
    assert.equal(k.settled(qWords, 'a follow-up for the words').target, 'console-33-words2');
    // "definitely" needs the supervisor's word too
    owner(['answer', qWords, 'definitely', '--choice', 'Store']);
    k.owed(qWords, 'definitely');

    // a file beside the pick
    store(qFile, 'console-34-file');
    owner(['answer', qFile, '--choice', 'Store', '--files', upload('m.png', 'b3')]);
    k.owed(qFile, 'a file beside the pick');
    refused(dq(qFile, ['--no-change', 'the picture shows what shipped']), /name the merged work/, 'a file with no evidence');
    sup(['detail', qFile, '--no-change', 'the picture shows what shipped', '--evidence', 'console-34-file']);
    k.settled(qFile, 'the picture is of what shipped');

    // C: a supervisor label equal to the pick settles nothing
    store(qNever, 'console-35-never');
    sup(['answer', qNever, 'Store', '--from-chat', '--said', 'never Store, I was wrong']);
    const c = k.owed(qNever, 'never Store, labelled Store');
    assert.deepEqual([c.pick, c.pick_owner, c.picked, c.proposed], ['Store', true, false, []], 'the pick stands; the words are theirs');
    // the newest reading wins over the label it recorded: proposed for the owner to confirm
    sup(['detail', qNever, '--proposes', 'Save']);
    assert.equal(outcome(qNever).proposed[0].pick, 'Save');

    // D: named, not merged: "drop this" beside the pick is owed, and the same follow-up can be named again
    owner(['answer', qPend, '--choice', 'Store']);
    ready(F, 'console-36-pend');
    sup(['detail', qPend, '--follow-up', 'console-36-pend']);
    owner(['answer', qPend, 'actually drop this, go back to the old label', '--choice', 'Store']);
    k.owed(qPend, 'words beside a pending pick');
    refused(dq(qPend, ['--follow-up', 'console-36-pend']), /tell its worker/, 'new words: its worker first');
    sup(['send', 'console-36-pend', 'the owner says: drop this, go back to the old label']);
    sup(['detail', qPend, '--follow-up', 'console-36-pend']);
    assert.equal(outcome(qPend).state, 'pending');
    owner(['answer', qPend, '--choice', 'Store']);
    sup(['detail', qPend, '--follow-up', 'console-36-pend']);
    assert.equal(outcome(qPend).state, 'pending', 'a bare re-pick of what it carries needs no word to its worker');

    // a proposal the owner turns down: their click, and the words, are the supervisor's to act on
    owner(['answer', qOver, '--choice', 'Save']);
    sup(['answer', qOver, 'Store', '--from-chat', '--said', 'Store it in capitals']);
    owner(['answer', qOver, '--choice', 'Save']);
    assert.deepEqual(k.owed(qOver, 'a proposal turned down').proposed, []);
    assert.match(k.fu(qOver).detail, /"Store it in capitals"/);
    sup(['detail', qOver, '--no-change', 'they keep Save; the rest was about Store']);
    k.settled(qOver, 'said so');
    sup(['validate']);
  } finally { F.done(); }
});

test('detail questions, round 15 (AC4): the supervisor\'s reading is never the owner\'s pick until they choose it', () => {
  const F = seenIn(multiFixture('detail-round15-reading', { home: true }));
  try {
    const { k, qs: [qE, qF, qP, qN] } = asked(F, 4);
    const { owner, sup, dq, refused, outcome } = k;
    const read = (q, said, t) => { sup(['answer', q, 'Store', '--from-chat', '--said', said]); k.ship(q, t); };
    // E: never picked; a later label equal to the reading settles nothing
    read(qE, 'Store I guess', 'console-40-e');
    let o = k.settled(qE, 'the reading applied');
    assert.deepEqual([o.pick, o.pick_owner, o.picked, o.dropped], ['Store', false, false, []], 'a reading, not a pick');
    sup(['answer', qE, 'Store', '--from-chat', '--said', 'no, undo that']);
    o = k.owed(qE, 'no, undo that, labelled Store');
    assert.equal(o.pick_owner, false);
    // another reading replaces the first outright: with no pick of theirs there is nothing to confirm or drop
    sup(['answer', qE, 'Save', '--from-chat', '--said', 'Save then']);
    o = outcome(qE);
    assert.deepEqual([o.pick, o.pick_owner, o.proposed, o.dropped], ['Save', false, [], []], JSON.stringify(o));
    // F: what the card's box posts now for an objection with no chip chosen: words alone
    read(qF, 'not sure about Store', 'console-41-f');
    owner(['answer', qF, 'that is wrong, I never asked for this', '--in-words']);
    o = k.owed(qF, 'an objection');
    assert.deepEqual([o.pick, o.pick_owner, o.picked], ['Store', false, false], 'still no pick of theirs');
    // the owner's first pick, the same option: theirs now, and the supervisor says what shows it
    read(qP, 'Store probably', 'console-42-p');
    owner(['answer', qP, '--choice', 'Store']);
    o = k.owed(qP, 'their first pick');
    assert.deepEqual([o.pick, o.pick_owner, o.picked, o.dropped], ['Store', true, true, []]);
    sup(['detail', qP, '--no-change', 'it is live', '--evidence', 'console-42-p']);
    k.settled(qP, 'shown');
    // words with no option in force, built; the owner then picks that option: the work is named outright
    owner(['answer', qN, 'call it Store please']);
    k.ship(qN, 'console-43-n');
    owner(['answer', qN, '--choice', 'Store']);
    k.owed(qN, 'a pick after built words');
    refused(dq(qN, ['--no-change', 'it is live']), /name the merged work/, 'unnamed');
    sup(['detail', qN, '--no-change', 'it is live', '--evidence', 'console-43-n']);
    k.settled(qN, 'named');
    sup(['validate']);
  } finally { F.done(); }
});

test('detail questions, round 15 (AD4, AD5): labels match exactly, and a waiting proposal counts in the Inbox', () => {
  const F = seenIn(multiFixture('detail-round15-labels', { home: true }));
  const { old } = F;
  try {
    const k = kit(F);
    const { owner, sup, refused, outcome } = k;
    ready(F, TM);
    const ask = (rec, ...options) => sup(['ask', ...RATE, '--detail', '--ticket', TM, '--question', `Which of ${options.join(', ')}?`, '--recommendation', rec, '--options', ...options]).trim();
    const pick = (q, c) => F.runIn(old, ['answer', q, '--choice', c]);
    const q1 = ask('Save', 'Save', 'SAVE', 'save');
    refused(pick(q1, 'sAve'), /could be any of "Save", "SAVE", "save".*spell it exactly/, 'a spelling that is none of them');
    for (const c of ['save', 'SAVE', 'Save']) { owner(['answer', q1, '--choice', c]); assert.equal(outcome(q1).pick, c, `${c}, first answer or later`); }
    // two other options that differ only by case
    const q2 = ask('Keep', 'Keep', 'Store', 'store');
    owner(['answer', q2, '--choice', 'store']);
    owner(['answer', q2, '--choice', 'Store']);
    assert.deepEqual([outcome(q2).pick, outcome(q2).dropped], ['Store', ['store']]);
    refused(pick(q2, 'STORE'), /could be any of "Store", "store"/, 'ambiguous on a later answer');
    owner(['answer', q2, '--choice', 'keep']);
    assert.equal(outcome(q2).pick, 'Keep', 'one match with case aside is that one');

    // AD5
    const q3 = k.saveStore(TM);
    owner(['answer', q3, '--choice', 'Save']);
    const inbox = () => json(F.okIn(old, ['hello', '--json'])).inbox;
    const before = inbox();
    sup(['answer', q3, 'Store', '--from-chat', '--said', 'make it Store']);
    assert.equal(outcome(q3).state, 'logged', 'their pick is settled');
    assert.equal(inbox(), before + 1, 'the proposal counts in the Inbox');
    assert.match(F.okIn(old, ['questions']), new RegExp(`${q3}  \\[answered, waits for your Confirm\\].*"make it Store".*as "Store"`));
    assert.match(F.okIn(old, ['next']), new RegExp(`${q3}  \\[answered, waits for your Confirm\\]`));
    const f = k.fu(q3);
    assert.equal(f?.severity, 'low');
    assert.match(f.detail, /make it Store.*waits for their Confirm/);
    owner(['answer', q3, '--choice', 'Store']);
    assert.equal(inbox(), before, 'their click takes it out');
  } finally { F.done(); }
});
