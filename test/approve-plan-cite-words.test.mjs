// approve-plan --cite: a plan (one-way doors and all) approved on the owner's own words in an answer to
// another question, quoted whole, instead of asking them the same decision again in the form a door
// question takes (supervisor.md §6). Only the owner's own answer to a decision counts (never words the
// supervisor recorded from chat or a thread, a default, an answer given again since, or a kit-worded
// question), about this ticket, a goal its feature serves or no work at all, quoted as the whole answer
// or whole sentences of it, and only once the plan review says the plan stays inside them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { doorFixture } from './lib/door-fixture.mjs';

const SAID = 'Use the tokens the service already holds, read-only. Turn off the old email before anything is filed.';
const NEG = "Don't go ahead and drop the old table. Archive it first.";
const OD = { kind: 'owner-decision', class: 'owner-decision' };

test('approve-plan cites the owner\'s words in another answer, checked, logged and never fabricated', () => {
  const { goal, feature, ticket, bind, plan, door, hand, refused, ok, F, old } = doorFixture('cite-words');
  try {
    const G = goal('Lead filing');
    const H = goal('Something else');
    feature('lfg', [G]);
    feature('oth', [H]);
    const T = ticket('lf-01-file', 'lfg', ['turns off the old email for good']);
    const U = ticket('lf-03-other', 'lfg', ['another door']);
    const q = (o, min, a) => door({ ...OD, question: `Question ${min}?`, recommendation: 'Mint a new token', ...o }, min, a);
    const words = q({ goal: G }, 40, { answer: SAID, choice: null });
    const all = [];
    const cite = (id, c) => { all.push(id); return plan(T, id, c); };
    bind(T, { words });

    // without the review line, or bare, nothing passes
    refused(plan(T, words), /was asked in class owner-decision, not approve-plan/, 'cited bare: still the class check');
    bind(T);
    refused(plan(T, words, 'Turn off the old email before anything is filed.'), /must say "- Owner's words: q-\S+ cover this plan"/, 'no review line');

    // 1: words the supervisor recorded from chat or a thread
    const chat = q({ goal: G }, 39, { answer: SAID, choice: null, channel: 'chat', said: SAID });
    const thread = q({ goal: G }, 38, { answer: SAID, channel: 'thread', said: SAID, turn: 'u-20261220-000000000-owner' });
    // 2: no ticket or goal, but about other work
    const blocksOther = q({ blocks: [U] }, 37, { answer: SAID, choice: null });
    const reOther = q({ re: 'm-20261220-000000000-planner' }, 36, { answer: SAID, choice: null });
    // 5: a ticket-scoped question about another ticket, another goal
    const otherTicket = q({ ticket: U }, 35, { answer: SAID, choice: null });
    const otherGoal = q({ goal: H }, 34, { answer: SAID, choice: null });
    // 3: a negation dropped by a part-sentence quote
    const neg = q({ goal: G }, 33, { answer: NEG, choice: null });
    // 4: kit-worded or non-decision questions
    const trust = q({ kind: 'trust', class: undefined, goal: G }, 32, { answer: SAID, choice: null });
    const met = q({ kind: 'owner-decision', class: 'goal-met', goal: G }, 31, { answer: SAID, choice: null });
    // 5: answered again since, withdrawn, defaulted
    const again = q({ goal: G }, 30, { answer: SAID, choice: null });
    hand('owner', { type: 'question', op: 'set', id: again, corrected: { reason: 'No, mint a new token after all.' } }, 30 * 60000 - 45000);
    const withdrawn = q({ goal: G }, 29);
    hand('supervisor', { type: 'question', op: 'set', id: withdrawn, status: 'withdrawn', reason: 'not needed' }, 29 * 60000 - 30000);

    bind(T, { words: [words, chat, thread, blocksOther, reOther, otherTicket, otherGoal, neg, trust, met, again, withdrawn] });
    const S2 = 'Turn off the old email before anything is filed.';
    refused(cite(chat, S2), /recorded from chat by the supervisor/, 'chat');
    refused(cite(thread, S2), /recorded from a thread by the supervisor/, 'thread');
    refused(cite(blocksOther, S2), /asked about lf-03-other, not lf-01-file/, 'blocks other work');
    refused(cite(reOther, S2), /asked about other work \(re\)/, 're other work');
    refused(cite(otherTicket, S2), /asked about lf-03-other, not lf-01-file/, 'another ticket');
    refused(cite(otherGoal, S2), /not lf-01-file or a goal its feature serves/, 'another goal');
    refused(cite(neg, 'go ahead and drop the old table.'), /nor whole sentences of it/, 'a dropped negation');
    refused(cite(neg, 'drop the old table'), /nor whole sentences/, 'a part of a sentence');
    refused(cite(trust, S2), /--cite takes the owner's answer to a decision/, 'a trust question');
    refused(cite(met, S2), /--cite takes the owner's answer to a decision/, 'goal-met');
    refused(cite(again, S2), /answered again since/, 'an answer the owner gave again');
    refused(cite(withdrawn, S2), /not an answered question|not answered by the owner/, 'withdrawn');
    refused(cite(words, 'turn off the new email'), /nor whole sentences/, 'words they never said');
    refused(F.run(old, ['act', '--class', 'approve-spec', '--refs', T, '--approved', words, '--cite', 'x', '--', 'no'], { DEVTEAM_ROLE: 'supervisor' }), /usage: act --class approve-plan/, 'approve-plan only');

    // the owner's own words, a whole sentence, reviewed: approved, the quote and the whole answer recorded
    const id = ok(plan(T, words, S2), 'the owner\'s words, quoted and reviewed');
    const dir = path.join(old, 'docs/devteam/run/log');
    const act = fs.readdirSync(dir).flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n')).filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.id === id);
    assert.equal(act.approved_by, words);
    assert.ok(act.what.includes(`on the owner's words in ${words}: "${S2}"; their whole answer: "${SAID}"`), act.what);
    // never used up by the plans it covers; the whole answer quotes too
    const T2 = ticket('lf-02-more', 'lfg', ['the same email']);
    bind(T2, { words });
    ok(plan(T2, words, SAID), 'a second plan the same words cover');
  } finally { F.done(); }
});
