// approve-plan --cite: a plan (one-way doors and all) approved on the owner's own words in an answer to
// another question, instead of asking them the same decision again in the form a door question takes
// (supervisor.md §6). Only the WHOLE of what the owner typed counts (never a part, a picked label, a
// default, or words recorded for them from chat or a thread), on the card or in their own terminal, to
// a question in class owner-decision or approve-plan about this ticket, a goal its feature serves or no
// work at all, not answered again since, and only once the plan review says the plan stays inside them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { doorFixture } from './lib/door-fixture.mjs';

const SAID = 'Use the tokens the service already holds, read-only. Turn off the old email before anything is filed.';
const BUT = 'Go ahead and file the clear old leads. But not the ones from last month, and do not drop the table.';
const LIST = 'Yes to these:\n- file the clear old leads\n- turn off the email\nNot this:\n- drop the old table';
const OD = { kind: 'owner-decision', class: 'owner-decision' };

test('approve-plan --cite takes only the owner\'s whole typed answer, about this work, reviewed, and records it', () => {
  const { goal, feature, ticket, bind, plan, door, hand, refused, ok, F, old } = doorFixture('cite-words');
  try {
    const G = goal('Lead filing');
    const H = goal('Something else');
    feature('lfg', [G]);
    feature('oth', [H]);
    const T = ticket('lf-01-file', 'lfg', ['turns off the old email for good']);
    const U = ticket('lf-03-other', 'lfg', ['another door']);
    let n = 60;
    const q = (o, a) => { n -= 1; return door({ ...OD, question: `How should question ${n} go?`, recommendation: 'Mint a new token', choices: [{ label: 'Mint a new token' }, { label: 'Use the old one' }], ...o }, n, a); };
    const words = q({ goal: G }, { answer: SAID, choice: null });
    bind(T, { words });
    refused(plan(T, words), /was asked in class owner-decision, not approve-plan/, 'cited bare: still the class check');
    bind(T);
    refused(plan(T, words, SAID), /must say "- Owner's words: q-\S+ cover this plan"/, 'no review line');

    const bad = [];
    const expect = (id, cite, re, why) => bad.push({ id, cite, re, why });
    // 1: whole typed answer only
    expect(words, 'Turn off the old email before anything is filed.', /not the whole of what the owner typed/, 'one sentence of it');
    const but = q({ goal: G }, { answer: BUT, choice: null });
    expect(but, 'Go ahead and file the clear old leads.', /not the whole of what the owner typed/, 'a sentence before a later "but not"');
    const list = q({ goal: G }, { answer: LIST, choice: null });
    expect(list, '- file the clear old leads - turn off the email', /not the whole of what the owner typed/, 'part of a newline list');
    const pick = q({ goal: G }, 'Mint a new token');
    expect(pick, 'Mint a new token', /answered with a pick/, 'a bare pick');
    const labelTyped = q({ goal: G }, { answer: 'Use the old one — read-only, and only hourly.', choice: 'Use the old one' });
    expect(labelTyped, 'Use the old one — read-only, and only hourly.', /not the whole of what the owner typed/, 'label and words: the label is no typed word');
    // 2: channels other than cli and dashboard
    expect(q({ goal: G }, { answer: SAID, choice: null, channel: 'chat', said: SAID }), SAID, /from chat/, 'chat');
    expect(q({ goal: G }, { answer: SAID, channel: 'thread', said: SAID, turn: 'u-20261220-000000000-owner' }), SAID, /from a thread/, 'thread');
    expect(q({ goal: G }, { answer: SAID, choice: null, channel: 'email' }), SAID, /on channel "email"/, 'an unknown channel');
    // 3: classes
    expect(q({ class: 'approve-spec', goal: G }, { answer: SAID, choice: null }), SAID, /class owner-decision or approve-plan only/, 'approve-spec');
    expect(q({ kind: 'trust', class: 'trust-change', goal: G }, { answer: SAID, choice: null }), SAID, /class owner-decision or approve-plan only/, 'trust');
    expect(q({ class: 'goal-met', goal: G }, { answer: SAID, choice: null }), SAID, /class owner-decision or approve-plan only/, 'goal-met');
    // 4: each work-naming field, set for other work
    const fields = { ticket: U, goal: H, blocks: [U], approves: [U], re: 'm-20261220-000000000-planner', sensor: 'probe-api', thread: 't-20261220-000000000-owner', change: { title: 'x' }, about_turn: 'u-20261220-000000000-owner', scope: 'component:api', links: [{ url: 'https://example.com/x' }] };
    for (const [k, val] of Object.entries(fields)) expect(q({ [k]: val }, { answer: SAID, choice: null }), SAID, new RegExp(`names other work \\(${k} `), `${k} for other work`);
    expect(q({ question: `Should ${U} file the leads?` }, { answer: SAID, choice: null }), SAID, /question names lf-03-other/, 'question text names another ticket');
    expect(q({ question: `Is ${H} still the plan?` }, { answer: SAID, choice: null }), SAID, /question names g-/, 'question text names another goal');
    // answered again since, withdrawn
    const again = q({ goal: G }, { answer: SAID, choice: null });
    hand('owner', { type: 'question', op: 'set', id: again, corrected: { reason: 'No, mint a new token after all.' } }, n * 60000 - 45000);
    expect(again, SAID, /answered again since/, 'answered again');
    const withdrawn = q({ goal: G });
    hand('supervisor', { type: 'question', op: 'set', id: withdrawn, status: 'withdrawn', reason: 'not needed' }, n * 60000 - 30000);
    expect(withdrawn, SAID, /not an answered question|not answered by the owner/, 'withdrawn');

    bind(T, { words: [words, ...bad.map((b) => b.id)] });
    for (const b of bad) refused(plan(T, b.id, b.cite), b.re, b.why);
    refused(F.run(old, ['act', '--class', 'approve-spec', '--refs', T, '--approved', words, '--cite', 'x', '--', 'no'], { DEVTEAM_ROLE: 'supervisor' }), /usage: act --class approve-plan/, 'approve-plan only');

    // the owner's whole typed answer, reviewed: approved, the quote recorded
    const id = ok(plan(T, words, `  ${SAID.replace('. ', '.\n')} `), 'the whole answer, whitespace aside');
    const dir = path.join(old, 'docs/devteam/run/log');
    const act = fs.readdirSync(dir).flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n')).filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.id === id);
    assert.equal(act.approved_by, words);
    assert.ok(act.what.includes(`on the owner's words in ${words}: "${SAID}"`), act.what);
    // the typed part of "label — typed", and the same words for a second plan (never used up)
    const T2 = ticket('lf-02-more', 'lfg', ['the same email']);
    bind(T2, { words: labelTyped });
    ok(plan(T2, labelTyped, 'read-only, and only hourly.'), 'the typed part of label — typed');
    bind(T2, { words });
    ok(plan(T2, words, SAID), 'a second plan the same words cover');
    // a question about this ticket by each field that can name it
    const T4 = ticket('lf-04-own', 'lfg', ['its own door']);
    const own = q({ ticket: T4, blocks: [T4], approves: [T4], goal: G, question: `Should ${T4} file them?` }, { answer: SAID, choice: null });
    bind(T4, { words: own });
    ok(plan(T4, own, SAID), 'about this ticket');
  } finally { F.done(); }
});
