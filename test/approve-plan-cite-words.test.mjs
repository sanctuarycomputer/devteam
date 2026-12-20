// approve-plan --cite: a plan (one-way doors and all) approved on the owner's own words in an answer to
// another question, quoted whole, instead of asking them the same decision again in the form a door
// question takes (supervisor.md §6). Only the owner's answered words count, about this ticket or a goal
// its feature serves, and only once the plan review says the plan stays inside them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { doorFixture } from './lib/door-fixture.mjs';

const SAID = 'Use the tokens the service already holds, read-only, and turn off the old email before anything is filed.';

test('approve-plan cites the owner\'s words in another answer, checked, logged and never fabricated', () => {
  const { goal, feature, ticket, bind, plan, door, refused, ok, F, old } = doorFixture('cite-words');
  try {
    const G = goal('Lead filing');
    const H = goal('Something else');
    feature('lfg', [G]);
    feature('oth', [H]);
    const T = ticket('lf-01-file', 'lfg', ['turns off the old email for good']);
    // the owner's words, answered in another class, about the goal; one answered for another goal; one defaulted
    const words = door({ kind: 'owner-decision', class: 'owner-decision', goal: G, question: 'How should the hourly check reach the service?', recommendation: 'Mint a new token' }, 40, { answer: SAID, choice: null });
    const elsewhere = door({ kind: 'owner-decision', class: 'owner-decision', goal: H, question: 'Which token?', recommendation: 'New' }, 39, { answer: SAID, choice: null });
    const defaulted = door({ kind: 'owner-decision', class: 'owner-decision', goal: G, question: 'Which mailbox?', recommendation: 'The old one', default: 'The old one' }, 38, { status: 'defaulted' });

    bind(T);
    refused(plan(T, words), /was asked in class owner-decision, not approve-plan/, 'cited bare: still the class check');
    refused(plan(T, words, 'turn off the old email'), /must say "- Owner's words: q-\S+ cover this plan"/, 'no review line');
    bind(T, { words });
    refused(plan(T, words, 'turn off the old em'), /not the owner's words on q-\S+ as whole words/, 'a cut word');
    refused(plan(T, words, 'turn off the new email'), /not the owner's words/, 'words they never said');
    refused(plan(T, elsewhere, 'turn off the old email'), /asked about .* not lf-01-file or a goal its feature serves/, 'another goal');
    refused(plan(T, defaulted, 'The old one'), /not an answered question|never a default/, 'a default is no words');
    refused(F.run(old, ['act', '--class', 'approve-spec', '--refs', T, '--approved', words, '--cite', 'x', '--', 'no'], { DEVTEAM_ROLE: 'supervisor' }), /usage: act --class approve-plan/, 'approve-plan only');

    const id = ok(plan(T, words, 'read-only, and turn off the old email'), 'the owner\'s words, quoted and reviewed');
    const dir = path.join(old, 'docs/devteam/run/log');
    const act = fs.readdirSync(dir).flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n')).filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.id === id);
    assert.equal(act.approved_by, words);
    assert.match(act.what, new RegExp(`on the owner's words in ${words}: "read-only, and turn off the old email"`));
    // never used up by the plans it covers
    const T2 = ticket('lf-02-more', 'lfg', ['the same email']);
    bind(T2, { words });
    ok(plan(T2, words, SAID), 'a second plan the same words cover');
  } finally { F.done(); }
});
