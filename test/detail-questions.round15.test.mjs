// Detail questions (ask --detail), PR #961 round 15 (finals AC and AD): the kit never decides by itself
// that a newer answer of the owner's is already applied. Every answer after the first is its own
// obligation, open until the supervisor acts on it: a follow-up, a reading, or "nothing to change"
// with the merged work that shows it. One answer alone settles itself: the owner's own pick in force,
// picked again bare, with nothing else open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { json, multiFixture, write } from './lib/kit.mjs';
import { DAY, RATE, SUP, kit, ready } from './lib/detail-round11.mjs';

const TM = 'console-02-merged';
// n Save/Store questions on a merged ticket
function asked(F, n) {
  const k = kit(F);
  ready(F, TM);
  const qs = Array.from({ length: n }, () => k.saveStore(TM));
  k.sup(['merge', TM]);
  // a follow-up named for the answer now and merged
  k.ship = (q, t) => { ready(F, t); k.sup(['detail', q, '--follow-up', t]); k.sup(['merge', t]); };
  // owed: not settled, with a finding now that is high four days on, and a follow-up never "already logged"
  k.owed = (q, what) => {
    const o = k.outcome(q);
    assert.equal(o.state, 'follow-up', `${what}: owed (${JSON.stringify(o)})`);
    assert.equal(k.fu(q)?.severity, 'medium', `${what}: a finding now`);
    assert.equal(k.fu(q, k.findingsAt(4 * DAY))?.severity, 'high', `${what}: and it ages`);
    return o;
  };
  k.settled = (q, what) => {
    const o = k.outcome(q);
    assert.equal(o.state, 'logged', `${what}: settled (${JSON.stringify(o)})`);
    assert.deepEqual(k.above(q, k.findingsAt(4 * DAY)), [], `${what}: nothing left`);
    return o;
  };
  return { k, qs };
}

test('detail questions, round 15 (AC1, AD1): going back to an option is owed again, whatever was built for it before', () => {
  const F = multiFixture('detail-round15-back', { home: true });
  try {
    const { k, qs: [qA, qB, qC] } = asked(F, 3);
    const { owner, sup, dq, refused, outcome } = k;
    // Store merged, Save put back, Store again: main has Save
    owner(['answer', qA, '--choice', 'Store']);
    k.ship(qA, 'console-20-store');
    owner(['answer', qA, '--choice', 'Save']);
    k.ship(qA, 'console-21-back');
    let o = k.settled(qA, 'Save put back');
    assert.deepEqual([o.stale_merged, o.undone], [[], [{ name: 'console-20-store', pick: 'Store' }]], 'Store is no longer live');
    owner(['answer', qA, '--choice', 'Store']);
    o = k.owed(qA, 'Store after Save was put back');
    assert.deepEqual(o.stale_merged, [{ name: 'console-21-back', pick: 'Save' }], 'Save is what is live');
    refused(dq(qA, ['--no-change', 'Save was dropped; Store shipped before', '--evidence', 'console-20-store']), /console-21-back merged their earlier "Save"/, 'the undone follow-up shows nothing');
    k.ship(qA, 'console-22-again');
    o = k.settled(qA, 'a new follow-up');
    assert.equal(o.target, 'console-22-again');
    // and thanks after it all has an honest exit: nothing dropped is live
    owner(['answer', qA, 'thanks, looks right']);
    k.owed(qA, 'words after it');
    sup(['detail', qA, '--no-change', 'they thank us: Store is on main, Save was dropped', '--evidence', 'console-22-again']);
    assert.equal(k.settled(qA, 'nothing to change').shown_by, 'console-22-again');
    sup(['validate']);

    // nothing merged in between: still the supervisor's to say, naming what shows it
    owner(['answer', qB, '--choice', 'Store']);
    k.ship(qB, 'console-23-store');
    owner(['answer', qB, '--choice', 'Save']);
    owner(['answer', qB, '--choice', 'Store']);
    k.owed(qB, 'Store, Save, Store with one merge');
    assert.match(k.fu(qB).suggestion, /--no-change "<why>" --evidence console-23-store/, 'the finding names the exit');
    refused(dq(qB, ['--no-change', 'Save was dropped; Store is live']), /unless merged work that carries it is named/, 'no evidence');
    refused(dq(qB, ['--no-change', 'Save was dropped; Store is live', '--evidence', TM]), new RegExp(`${TM} is not merged work named for an answer to .* that carries "Store"`), 'evidence for another option');
    sup(['detail', qB, '--no-change', 'Save was dropped; Store is live', '--evidence', 'console-23-store']);
    o = k.settled(qB, 'the supervisor said so');
    assert.deepEqual([o.no_change, o.shown_by], ['Save was dropped; Store is live', 'console-23-store'], 'shown to the owner');
    sup(['validate']);
    // and the owner can say no
    owner(['correct', o.act, '--reason', 'no, it still says Save on my screen']);
    k.owed(qB, 'the owner says no');

    // back to the recommendation with nothing built for the other option: owed too
    owner(['answer', qC, '--choice', 'Save']);
    k.settled(qC, 'the first answer, bare');
    owner(['answer', qC, '--choice', 'Store']);
    owner(['answer', qC, '--choice', 'Save']);
    k.owed(qC, 'Save, Store, Save');
    sup(['detail', qC, '--agrees', '--read', 'they dropped Store before anything was built']);
    k.settled(qC, 'read');
    assert.equal(outcome(qC).pick, 'Save');
  } finally { F.done(); }
});

test('detail questions, round 15 (AC1): the same for a chore, and a late merge of dropped work is never hidden by an earlier one', () => {
  const F = multiFixture('detail-round15-chore', { home: true });
  const { old } = F;
  try {
    const { k, qs: [q, qRace] } = asked(F, 2);
    const { owner, sup } = k;
    const chore = (slug, qid) => {
      F.g(['branch', `chore-${slug}`, 'HEAD'], old);
      sup(['chore', 'adopt', slug, '--for', qid]);
      sup(['detail', qid, '--chore', slug]);
      sup(['act', '--class', 'merge-chore', '--refs', `chore-${slug}`, '--', `merged chore-${slug} at ${F.g(['rev-parse', 'HEAD'], old)}`]);
    };
    owner(['answer', q, '--choice', 'Store']);
    chore('store', q);
    k.settled(q, 'Store by a chore');
    owner(['answer', q, '--choice', 'Save']);
    owner(['answer', q, '--choice', 'Store']);
    k.owed(q, 'Store again, one chore merged');
    sup(['detail', q, '--no-change', 'Save was dropped; Store is live', '--evidence', 'store']);
    assert.equal(k.settled(q, 'shown by the chore').shown_by, 'chore-store');
    owner(['answer', q, '--choice', 'Save']);
    chore('back', q);
    k.settled(q, 'Save put back by a chore');
    owner(['answer', q, '--choice', 'Store']);
    assert.deepEqual(k.owed(q, 'Store again after Save was put back').stale_merged, [{ name: 'chore-back', pick: 'Save' }]);
    sup(['validate']);

    // Store's follow-up is held while Save's merges, then released and merged last: Store is live
    owner(['answer', qRace, '--choice', 'Store']);
    ready(F, 'console-24-late');
    sup(['detail', qRace, '--follow-up', 'console-24-late']);
    owner(['answer', qRace, '--choice', 'Save', 'please']);
    k.hold('console-24-late');
    k.ship(qRace, 'console-25-save');
    k.settled(qRace, 'Save, the other held');
    sup(['ticket', 'release', 'console-24-late']);
    sup(['merge', 'console-24-late']);
    assert.deepEqual(k.owed(qRace, 'dropped work merged last').stale_merged, [{ name: 'console-24-late', pick: 'Store' }]);
  } finally { F.done(); }
});

test('detail questions, round 15 (AC2, AC3, AD2): words, files and labels beside the pick are read; only a bare re-pick settles itself', () => {
  const F = multiFixture('detail-round15-words', { home: true });
  const { old } = F;
  try {
    const { k, qs: [qBare, qWords, qFile, qNever, qPend, qOver] } = asked(F, 6);
    const { owner, sup, dq, refused, outcome } = k;
    // an upload the owner's --files can name (detail-questions.round9.test.mjs)
    const real = fs.realpathSync(old);
    const root = path.join(F.home, '.devteam', 'uploads', `${path.basename(real).replace(/[^A-Za-z0-9-]+/g, '-').slice(0, 40)}-${crypto.createHash('sha256').update(real).digest('hex').slice(0, 8)}`);
    const upload = (name, n) => { const folder = path.join(root, `2026-12-07-${n.repeat(12)}`); write(path.join(folder, name), 'png'); return JSON.stringify([{ name, path: path.join(folder, name), bytes: 3 }]); };
    const store = (q, t) => { owner(['answer', q, '--choice', 'Store']); k.ship(q, t); };
    // the one case: the pick in force, bare
    store(qBare, 'console-30-bare');
    const was = k.settled(qBare, 'Store merged');
    owner(['answer', qBare, '--choice', 'Store']);
    assert.deepEqual(k.settled(qBare, 'the same pick, bare'), was, 'nothing changed');
    // but it never closes words still open before it
    owner(['answer', qBare, 'in capitals please']);
    k.owed(qBare, 'free words');
    owner(['answer', qBare, '--choice', 'Store']);
    assert.equal(k.owed(qBare, 'a bare re-pick after unread words').fresh, 'in capitals please');
    refused(dq(qBare, ['--proposes', 'Save']), /the owner picked "Store" again after those words/, 'a reading they answered');
    // the next words name them as unread too, in the finding and the act
    owner(['answer', qBare, 'and bold']);
    assert.match(k.fu(qBare).detail, /still unread: "in capitals please"/);
    ready(F, 'console-31-caps');
    const act = sup(['detail', qBare, '--follow-up', 'console-31-caps']).trim();
    assert.match(json(F.okIn(old, ['log', '--id', act, '--json'], SUP)).what ?? F.okIn(old, ['log', '--id', act], SUP), /and bold.*still unread: "in capitals please"/s);
    sup(['merge', 'console-31-caps']);
    k.settled(qBare, 'both applied');
    owner(['answer', qBare, '--choice', 'Store']);
    k.settled(qBare, 'and a bare re-pick after them');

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
    refused(dq(qFile, ['--no-change', 'the picture shows what shipped']), /never closed with no change|picks "Store"/, 'a file with no evidence');
    sup(['detail', qFile, '--no-change', 'the picture shows what shipped', '--evidence', 'console-34-file']);
    k.settled(qFile, 'the picture is of what shipped');

    // C: a supervisor label equal to the pick settles nothing
    store(qNever, 'console-35-never');
    sup(['answer', qNever, 'Store', '--from-chat', '--said', 'never Store, I was wrong']);
    const c = k.owed(qNever, 'never Store, labelled Store');
    assert.deepEqual([c.pick, c.pick_owner, c.picked, c.proposed], ['Store', true, false, null], 'the pick stands; the words are theirs');
    // the newest reading wins over the label it recorded: proposed for the owner to confirm
    sup(['detail', qNever, '--proposes', 'Save']);
    assert.equal(outcome(qNever).proposed.pick, 'Save');

    // D: named, not merged: "drop this" beside the pick is owed, and the same follow-up can be named again
    owner(['answer', qPend, '--choice', 'Store']);
    ready(F, 'console-36-pend');
    sup(['detail', qPend, '--follow-up', 'console-36-pend']);
    owner(['answer', qPend, 'actually drop this, go back to the old label', '--choice', 'Store']);
    k.owed(qPend, 'words beside a pending pick');
    sup(['detail', qPend, '--follow-up', 'console-36-pend']);
    assert.equal(outcome(qPend).state, 'pending');

    // a proposal the owner turns down: their click, and the words, are the supervisor's to act on
    owner(['answer', qOver, '--choice', 'Save']);
    sup(['answer', qOver, 'Store', '--from-chat', '--said', 'Store it in capitals']);
    owner(['answer', qOver, '--choice', 'Save']);
    assert.equal(k.owed(qOver, 'a proposal turned down').proposed, null);
    assert.match(k.fu(qOver).detail, /still unread: "Store it in capitals"/);
    sup(['detail', qOver, '--no-change', 'they keep Save; the rest was about Store']);
    k.settled(qOver, 'said so');
    sup(['validate']);
  } finally { F.done(); }
});

test('detail questions, round 15 (AC4): the supervisor\'s reading is never the owner\'s pick until they choose it', () => {
  const F = multiFixture('detail-round15-reading', { home: true });
  try {
    const { k, qs: [qE, qF, qP] } = asked(F, 3);
    const { owner, sup, outcome } = k;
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
    assert.deepEqual([o.pick, o.pick_owner, o.proposed, o.dropped], ['Save', false, null, []], JSON.stringify(o));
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
    sup(['validate']);
  } finally { F.done(); }
});

test('detail questions, round 15 (AD4, AD5): labels match exactly, and a waiting proposal counts in the Inbox', () => {
  const F = multiFixture('detail-round15-labels', { home: true });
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
    assert.match(f.detail, /make it Store.*wait for their Confirm/);
    owner(['answer', q3, '--choice', 'Store']);
    assert.equal(inbox(), before, 'their click takes it out');
  } finally { F.done(); }
});
