// A one-way door the owner answered another way approves no plan: approve-plan's refusal prints one ask,
// ready to paste, with their way as the recommendation, their words whole and the question's own context.
// Not when they asked something back, or asked for it to be explained or checked; not after a plain no.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doorFixture, WORDS } from './lib/door-fixture.mjs';

test('an answer given another way is asked once more, ready to paste; a question back is answered first', () => {
  const { F, goal, feature, ticket, plan, door, paste, pasteable, pointsAt, refused, ok, bind, ask } = doorFixture('door-ask-again');
  try {
    const G = goal('Real doors');
    feature('rdoor', [G]);
    const T = ticket('rdoor-01-a', 'rdoor', ['the real doors']);
    const yn = [{ label: 'Yes' }, { label: 'No' }];
    let ago = 900;
    // each case: the real question (or a stand-in), the owner's answer line, and their way as recommended
    const CASES = [
      ['devteam-dev q-20261206-205506955, words beside a No', { question: 'Should only you decide which sensors watch production?', context: "Every sensor still wakes the supervisor.\nIt's Q1 of the design.", choices: yn }, { answer: `No — ${WORDS}`, choice: 'No' }, 'Go ahead as you said', WORDS],
      ['org-access q-20261116-210701916, an unmarked label and words, no choice key', { question: "Which GitHub and AI-model logins should each project's agents use?", recommendation: 'Each project its own', choices: [{ label: 'Each project its own', detail: 'A GitHub token limited to its repos.' }, { label: 'Your logins everywhere', detail: 'No setup per project.' }] }, { answer: "Your logins everywhere — FOR NOW my logins everywhere, but in the future, we'll isolate this + use a Github App + per-project cswap setup." }, 'Your logins everywhere', "FOR NOW my logins everywhere, but in the future, we'll isolate this + use a Github App + per-project cswap setup."],
      ['stacks q-20261208-152115326, words alone', { question: 'Stacksbot goal, D1: what may the QuickBooks spend watch keep in the Stacks repo for good?', context: "Whatever lands in the repo can't be fully removed later.", recommendation: 'Monthly totals by business vendor, rounded to $100', choices: [{ label: 'Monthly totals by business vendor, rounded to $100' }, { label: 'Only how much each vendor rose, no amounts', approves: true }] }, { answer: 'Everything no exceptions - Stacks repo is completely transparent', choice: null }, 'Go ahead as you said', 'Everything no exceptions - Stacks repo is completely transparent'],
      ['an unmarked pick alone, with an apostrophe', { question: 'Which endpoint do partner callbacks use from now on?', recommendation: 'Build a new endpoint', choices: [{ label: 'Build a new endpoint' }, { label: "Reuse today's endpoint", detail: 'Nothing moves.' }] }, "Reuse today's endpoint", "Reuse today's endpoint", null],
      ['a statement, a line they did not understand, and a way to build it', { question: 'Does the reply log keep five tables?', choices: yn }, { answer: "We should just use Paperclip for versions. Tell me if those are necessary. I don't understand." }, 'Go ahead as you said', 'We should just use Paperclip'],
      ['F5: stacks q-20261101-182241267, a statement and a question', { question: 'Google sign-in: who may sign in, and what happens to an unknown in-domain email?', recommendation: 'option 1: refuse unknown emails', options: ['leave as is (client is Internal-only)'] }, { answer: "The way it works today is intentional, which is that we only accept @sanctuary.computer and @xxix.co emails, but we create a new admin user if we don't recognize them (right?) and yes the Oauth client is set to internal, why are you asking?" }, 'Go ahead as you said', 'The way it works today is intentional'],
    ];
    for (const [why, q, a, rec, words] of CASES) {
      const id = door({ goal: G, ...q }, ago -= 5, a);
      const r = plan(T, id);
      refused(r, /not its recommendation .* nor a choice it marked "approves"/, why);
      const { argv, v } = paste(r, why);
      assert.deepEqual([v.goal, v.question, v.recommendation], [G, q.question, rec], `${why}: the same door, their way recommended`);
      assert.equal(v.context, q.context ?? '', `${why}: the question's own context`);
      assert.ok(v.new_because, `${why}: the owner reads why`);
      if (words) assert.ok(v.choices.find((c) => c.label === rec).detail.includes(words), `${why}: their words`);
      assert.ok(JSON.parse(argv[argv.indexOf('--choices') + 1]).filter((c) => c.label !== rec).every((c) => c.approves === false), `${why}: no other choice approves`);
      const held = plan(T, id);
      refused(held, new RegExp(`${v.id} asks this one-way door again and is still open`), `${why}: then it waits`);
      assert.equal(pasteable(held), null, `${why}: never asked twice`);
      F.ok(F.old, ['answer', v.id, '--choice', rec]);
      const yes = plan(T, id);
      assert.equal(pointsAt(yes), v.id, `${why}: their yes is the one to cite\n${yes.err}`);
      bind(T, { goal: v.id });
      ok(plan(T, v.id), `${why}: and approve-plan takes it`);
    }
    // the owner asked something back, or (F3) asked for an explanation or a check: they haven't decided
    for (const said of ["explain this, I don't understand what this means", 'i think mothership also uses this oauth setup? check that', "I'm pretty sure Mothership uses Stacks' device & oauth setup. Read Mothership's code on this box, or ask that supervisor to confirm it.", 'are we able to do this with an existing table', "Wait why do you need 3 tables? Isn't it just a single leads table?", 'Have we released it to staging yet?']) {
      const q = door({ goal: G, question: `Door ${ago} about ${said.split(' ').slice(-3).join(' ')}: does it ship?`, choices: yn }, ago -= 5, { answer: said });
      const r = plan(T, q);
      refused(r, /the owner asked you something \(".*"\) and has not decided: answer them in the thread/, said);
      assert.equal(pasteable(r), null, `${said}: no ask to paste`);
    }
    // a plain no stands
    for (const a of ['No', { answer: "No, I don't want this at all." }]) {
      const r = plan(T, door({ goal: G, question: `Is archive ${ago} purged for good?`, choices: yn }, ago -= 5, a));
      refused(r, /that is a no, and it stands/, 'a plain no');
      assert.equal(pasteable(r), null, 'a plain no gets no ask');
    }
    // ask says the same of nearly the same question, and the pasted ask goes through
    const last = door({ goal: G, question: 'Do exported reports carry the new header?', choices: yn }, 10, { answer: 'Put it in the footer of each page', choice: null });
    const r = ask(['--goal', G], 'Do the exported reports carry the new header?');
    refused(r, new RegExp(`already decided this: ${last} .*their decision`), 'nearly the same question');
    assert.equal(paste(r, 'from ask').v.recommendation, 'Go ahead as you said');
  } finally { F.done(); }
});
