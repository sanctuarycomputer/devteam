// Detail questions (ask --detail), PR #961 round 16 (finals AE and AF): every owner answer is its own owed
// item, known by its record's id, and an act settles only the answers it names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { multiFixture } from './lib/kit.mjs';
import { RATE, SUP } from './lib/detail-round11.mjs';
import { TM, asked } from './lib/detail-round15.mjs';
import { SEEN, elsewhere, owedIds, seenIn } from './lib/detail-seen.mjs';

// the chips each dashboard copy draws for a question: its own detailOptions and detailChips, run as plain JS
const COPIES = { 'index.html': 'docs/devteam/dashboard/index.html', 'words-plain.ts': 'apps/dashboard/src/lib/words-plain.ts' };
const chips = (q) => Object.fromEntries(Object.entries(COPIES).map(([name, file]) => {
  const src = fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const fn = (n) => { const i = src.search(new RegExp(`^(export )?function ${n}\\(`, 'm')); return src.slice(i, src.indexOf('\n}\n', i) + 2).replace(/^export /, '').replace(/\??: Loose/g, ''); };
  const html = vm.runInNewContext(`${fn('detailOptions')}\n${fn('detailChips')}\ndetailChips(q)`, { q, esc: String });
  return [name, [...html.matchAll(/value="([^"]*)" data-dq-chip/g)].map((m) => m[1])];
}));

test('detail questions, round 16 (AE1): only the owner ends a reading that waits for them', () => {
  const F = seenIn(multiFixture('detail-round16-waits', { home: true }));
  try {
    const { k, qs: [q, qTwo, qNo, qTurn, qLabel] } = asked(F, 5);
    const { owner, sup, dq, refused, outcome } = k;
    const chat = (id, label, said) => sup(['answer', id, label, '--from-chat', '--said', said]);
    owner(['answer', q, '--choice', 'Save']);
    chat(q, 'Store', 'Store would be better');
    sup(['observe-metrics']);
    chat(q, 'Save', 'thanks');
    const waits = () => outcome(q).proposed.map((p) => [p.pick, p.words]);
    assert.deepEqual(waits(), [['Store', 'Store would be better']], 'a later label equal to the pick clears nothing');
    sup(['detail', q, '--agrees', '--read', 'they thank us']);
    assert.deepEqual(waits(), [['Store', 'Store would be better']], 'nor does closing the later words');
    assert.equal(outcome(q).state, 'logged');
    assert.match(F.okIn(F.old, ['questions']), new RegExp(`${q}  \\[answered, waits for your Confirm\\]`));
    refused(dq(q, ['--no-change', 'nothing more']), /nothing is owed.*Store would be better/s, 'the waiting words are not the supervisor\'s to close');
    // their click ends it, and both the click and the words are then owed
    owner(['answer', q, '--choice', 'Store']);
    assert.deepEqual(waits(), []);
    const shown = sup(['detail', q]);
    assert.match(shown, /"Store would be better"/);
    assert.equal(owedIds(shown).length, 2, shown);

    // a second reading hides none, and both show
    owner(['answer', qTwo, '--choice', 'Save']);
    chat(qTwo, 'Store', 'maybe Store');
    owner(['answer', qTwo, 'hmm, not sure']);
    sup(['detail', qTwo, '--proposes', 'Store']);
    assert.equal(outcome(qTwo).proposed.length, 2);
    refused(dq(qTwo, ['--proposes', 'Store']), /already waits/, 'the same reading twice');

    // their correction of the reading rejects it; the words are owed again
    owner(['answer', qNo, '--choice', 'Save']);
    owner(['answer', qNo, 'not sure about this']);
    const act = sup(['detail', qNo, '--proposes', 'Store']).trim();
    sup(['correct', act, '--retro', '--reason', 'I misread']);
    assert.equal(outcome(qNo).proposed.length, 1, 'the supervisor withdrawing it ends nothing');
    owner(['correct', act, '--reason', 'no, not that']);
    assert.equal(outcome(qNo).proposed.length, 0);
    assert.equal(owedIds(sup(['detail', qNo])).length, 3, 'the pick, the words and their correction');

    // words of theirs the supervisor records as the correction end nothing; their own pick does
    owner(['answer', qTurn, '--choice', 'Save']);
    owner(['answer', qTurn, 'not sure about this']);
    const act2 = sup(['detail', qTurn, '--proposes', 'Store']).trim();
    const t = k.thread(qTurn, 'the button');
    sup(['thread', 'reply', t, 'It reads Store for now.', '--refs', `question:${qTurn}`]);
    sup(['correct', act2, '--from-turn', k.say(t, 'thanks'), '--said', 'thanks']);
    assert.equal(outcome(qTurn).proposed.length, 1, 'recorded by the supervisor');
    owner(['answer', qTurn, '--choice', 'Save']);
    assert.equal(outcome(qTurn).proposed.length, 0);

    // no pick of theirs: nothing waits, and the supervisor's own label for their words can't be closed as agreeing
    chat(qLabel, 'Store', 'the second one');
    assert.equal(outcome(qLabel).proposed.length, 0);
    refused(dq(qLabel, ['--agrees', '--read', 'they agree']), /you read their words as "Store"/, 'its own label');
    sup(['validate']);
  } finally { F.done(); }
});

test('detail questions, round 16 (AE3, AE4, AF1): an act covers only what was shown, a whole label is that label, and a closed card has every option', () => {
  const F = seenIn(multiFixture('detail-round16-ids', { home: true }));
  try {
    const { k, qs: [q, qSeen] } = asked(F, 2);
    const { owner, sup, refused, outcome } = k;
    const raw = (args) => F.runIn(F.old, args, SUP);
    // an answer written on another machine, older or newer than the act, is owed once it is merged in
    owner(['answer', q, 'looks fine to me']);
    const merge = elsewhere(F, () => owner(['answer', q, 'no wait, make it bold']));
    sup(['detail', q, '--agrees', '--read', 'looks fine: they agree']);
    k.settled(q, 'as far as this log knows');
    merge();
    k.owed(q, 'merged in');
    assert.match(sup(['detail', q]), /owed w-[0-9a-f]{12}: "no wait, make it bold"/);
    assert.equal(owedIds(sup(['detail', q])).length, 1, 'the first stays settled');
    // on one machine: an answer since what was shown
    owner(['answer', qSeen, 'yes']);
    const seen = SEEN.exec(sup(['detail', qSeen]))[1];
    owner(['answer', qSeen, 'no, undo it']);
    refused(raw(['detail', qSeen, '--agrees', '--read', 'yes', '--seen', seen]), /answered since what you were shown/, 'a newer answer');
    refused(F.runIn(F.old, ['detail', qSeen, '--agrees', '--read', 'yes', '--seen', 's-000000000000'], SUP), /answered since/, 'a made-up --seen');

    // AE4
    const ask = (...a) => sup(['ask', ...RATE, '--detail', '--ticket', TM, ...a]).trim();
    const dash = ask('--question', 'What should the undo toast say?', '--recommendation', 'Saved — undo', '--options', 'Saved', 'Saved — undo');
    owner(['answer', dash, 'Saved — undo']);
    assert.deepEqual([outcome(dash).pick, outcome(dash).matched], ['Saved — undo', true]);
    owner(['answer', dash, '--choice', 'Saved']);
    k.owed(dash, 'a real change of pick');

    // AF1, on dashboard-data as the engine sends it: the labels the card's chips are drawn from
    const byOptions = ask('--question', 'Which word on the closing button?', '--recommendation', 'Close', '--options', 'Close', 'Done');
    const byChoices = ask('--question', 'Which colour for the closing badge?', '--recommendation', 'Blue', '--choices', JSON.stringify([{ label: 'Blue', detail: 'as now' }, { label: 'Green', detail: 'calmer' }]));
    const data = k.dataAt(25 * 3600000);
    const closed = (id) => data.ooda.answered.find((x) => x.id === id);
    for (const [id, labels] of [[byOptions, ['Close', 'Done']], [byChoices, ['Blue', 'Green']]]) {
      assert.ok(closed(id)?.detail_closed, `${id} closed unanswered`);
      assert.deepEqual(closed(id).labels, labels);
      assert.deepEqual(chips(closed(id)), { 'index.html': labels, 'words-plain.ts': labels }, 'every option is a chip, in both copies');
    }
    sup(['validate']);
  } finally { F.done(); }
});
