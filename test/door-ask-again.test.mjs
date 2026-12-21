// A one-way door the owner answered another way approves no plan: the refusal prints one ask, ready to
// paste. Its recommendation is the label they picked when that is another way to go ahead; from words
// alone, or beside a No, the supervisor writes it, and ask refuses the printed <…>. Words that ask
// anything are answered first; a plain no stands.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doorFixture, WORDS } from './lib/door-fixture.mjs';

const YN = [{ label: 'Yes' }, { label: 'No' }];
const LINKS = [{ name: 'design', title: 'The design', path: 'docs/devteam/project/designs/x.md', ref: 'main' }];
const say = (n) => 'Members keep their whole history and see only the latest version, as we "said"\nand it\'s fine. '.repeat(Math.ceil(n / 94)).slice(0, n - 1).trim() + '.';

test('an answer given another way is asked once more: their pick as the recommendation, else the supervisor\'s own', () => {
  const { F, goal, feature, ticket, plan, door, paste, pasteable, pointsAt, refused, ok, bind, ask } = doorFixture('door-ask-again');
  try {
    const G = goal('Real doors');
    feature('rdoor', [G]);
    const T = ticket('rdoor-01-a', 'rdoor', ['the real doors']);
    let ago = 900;
    // [why, the question, the owner's answer line, the recommendation printed (null: the supervisor's to write), their words]
    const CASES = [
      ['devteam-dev q-20261206-205506955, words beside a No', { question: 'Should only you decide which sensors watch production?', context: "Every sensor still wakes the supervisor.\nIt's the first of the design.", choices: YN }, { answer: `No — ${WORDS}`, choice: 'No' }, null, WORDS],
      ['org-access q-20261116-210701916, an unmarked label and words, no choice key', { question: "Which logins should each project's agents use?", recommendation: 'Each project its own', choices: [{ label: 'Each project its own', detail: 'Limited to its repos.' }, { label: 'Your logins everywhere', detail: 'No setup per project.' }] }, { answer: "Your logins everywhere — FOR NOW my logins everywhere, but in the future, we'll isolate this." }, 'Your logins everywhere', "FOR NOW my logins everywhere, but in the future, we'll isolate this."],
      ['stacks q-20261208-152115326, words alone', { question: 'What may the spend watch keep in the repo for good?', context: "Whatever lands in the repo can't be fully removed later.", recommendation: 'Monthly totals by business vendor, rounded to $100', choices: [{ label: 'Monthly totals by business vendor, rounded to $100' }, { label: 'Only how much each vendor rose, no amounts', approves: true }] }, { answer: 'Everything no exceptions - Stacks repo is completely transparent', choice: null }, null, 'Everything no exceptions - Stacks repo is completely transparent'],
      ['an unmarked pick alone, with an apostrophe', { question: 'Which endpoint do partner callbacks use from now on?', recommendation: 'Build a new endpoint', choices: [{ label: 'Build a new endpoint' }, { label: "Reuse today's endpoint", detail: 'Nothing moves.' }] }, "Reuse today's endpoint", "Reuse today's endpoint", null],
      ['F3: stacks q-20261125-003229998, a pick to go ahead, words that open with "Don\'t"', { question: 'When should a lead that is filed by itself start counting?', recommendation: 'Once a person moves it', choices: [{ label: 'Once a person moves it' }, { label: 'As soon as it is filed' }, { label: 'Never' }] }, { answer: "As soon as it is filed — Don't worry about the profit share effect anymore.", choice: 'As soon as it is filed' }, 'As soon as it is filed', "Don't worry about the profit share effect anymore."],
      ['words over a choice detail\'s limit beside a pick', { question: 'How long are call recordings kept?', context: 'They take up space.', recommendation: 'Ninety days', choices: [{ label: 'Ninety days' }, { label: 'For good', detail: 'Nothing is removed.' }] }, { answer: `For good — ${say(900)}`, choice: 'For good' }, 'For good', say(900)],
      // F2: the seven whose printed ask failed to paste, by their shapes (four asked something too: here they don't)
      ['F2: devteam-dev q-20261116-210700078, 2,900 characters beside a pick', { question: 'How should projects be kept apart on the box once other people can use it?', context: say(520), recommendation: 'Own account per project', links: LINKS, choices: [{ label: 'Own account per project', detail: say(260) }, { label: 'Own accounts only where clients are', detail: say(220) }, { label: 'One shared account, walls in sign-in only', detail: say(130) }, { label: 'A separate box per client', detail: say(90) }] }, { answer: `One shared account, walls in sign-in only — ${say(2900)}`, choice: 'One shared account, walls in sign-in only' }, 'One shared account, walls in sign-in only', say(2900), { short: /the earlier context/ }],
      ['F2: devteam-dev q-20261117-011520133, 1,200 characters, a long context', { question: 'Which way to build it: the first now, the second from the start, or only the first?', context: say(1700), recommendation: 'The first now', links: LINKS, choices: [{ label: 'The first now', detail: say(140) }, { label: 'The second', detail: say(100) }] }, { answer: say(1200) }, null, say(1200), { short: /^the choices' details$/ }],
      ['F2: devteam-dev q-20261114-205610542, a context that names its link', { question: 'Should the permanent record hold daily sales figures? See [[design]].', context: 'What goes in has to be decided now.', recommendation: 'Daily totals', links: LINKS, choices: [{ label: 'Daily totals' }, { label: 'Counts only' }, { label: 'No sales' }] }, { answer: 'Yes, everything we observe goes into the log, no exceptions. The log is the log.' }, null, 'The log is the log.'],
      ['F2: mothership q-20261123-205001039, 1,300 characters, effects', { question: "Add a note that 'keep only the latest version' holds back past versions (never deletes them)?", context: say(850), recommendation: 'Add the note', links: LINKS, choices: ['Add the note', 'Add it and count it', 'Change the feature instead'].map((label) => ({ label, detail: say(150), effect: say(70) })) }, { answer: say(1300) }, null, say(1300), { short: /^the choices' details$/ }],
      ['F2: stacks q-20261128-060756834, 640 characters', { question: 'May five database tables be added for drafted replies?', context: say(900), recommendation: 'Five tables', choices: [{ label: 'Five tables', detail: say(100) }, { label: 'Fewer tables', detail: say(150) }, { label: 'Not yet' }] }, { answer: say(640), choice: null }, null, say(640)],
      ['F2: stacks q-20261129-155934133, 1,400 characters', { question: 'May three tables be added: playbooks, reply decisions and reports?', context: say(1100), recommendation: 'Three tables', choices: [{ label: 'Three tables', detail: say(120) }, { label: 'Two tables', detail: say(80) }, { label: 'Five tables, as designed' }] }, { answer: say(1400), choice: null }, null, say(1400)],
      ['F2: website q-20261110-051945165, a question over the limit', { question: `Use SOPS everywhere, with a separate production key? ${'One key for every environment means any agent can also read production values. '.repeat(5)}`, recommendation: 'SOPS everywhere, separate production key; agents get development keys only', links: LINKS }, { answer: "I added the SOPS bag via a PR. I think you're good here" }, null, 'I added the SOPS bag via a PR.', { question: 'Does SOPS hold every secret, with one separate key for production?' }],
    ];
    for (const [why, q, a, rec, words, { question, short } = {}] of CASES) {
      const id = door({ goal: G, ...q }, ago -= 5, a);
      const r = plan(T, id);
      refused(r, /not its recommendation .* nor a choice it marked "approves"/, why);
      assert.match(r.err, rec ? /if their pick declines this, it stands: / : /if their words are a no, it stands: /, `${why}: a no stands`);
      assert.doesNotMatch(r.err, /Go ahead as you said/, `${why}: no words put in the owner's mouth`);
      const mine = `Built their way ${ago}`;
      const { printed, argv, v } = paste(r, why, { rec: rec ? undefined : mine, question });
      const flag = (k) => printed[printed.indexOf(`--${k}`) + 1];
      if (!rec) assert.match(flag('recommendation'), /^<write your recommendation/, `${why}: left to the supervisor`);
      if (question) assert.match(r.err, /reword it, \d+ characters now and 300 at most/, `${why}: said so`);
      assert.deepEqual([v.goal, v.question, v.recommendation], [G, question ?? q.question, rec ?? mine], `${why}: the same door`);
      assert.deepEqual(v.links, q.links ?? [], `${why}: its links`);
      if (q.context && !/context/.test(short)) assert.ok(v.context.startsWith(q.context), `${why}: its own context`);
      assert.match(/\(([^()]+) left out to fit one log line\)/.exec(r.err)?.[1] ?? '', short ?? /^$/, `${why}: said when shortened`);
      const said = [v.context, ...v.choices.map((c) => c.detail ?? '')].join('\n');
      if (words) assert.ok(said.includes(words), `${why}: their words whole`);
      if (argv.includes('--choices')) assert.ok(JSON.parse(argv[argv.indexOf('--choices') + 1]).filter((c) => c.label !== (rec ?? mine)).every((c) => c.approves !== true), `${why}: no other choice approves`);
      if (argv.includes('--choices')) assert.equal(JSON.parse(argv[argv.indexOf('--choices') + 1]).find((c) => c.label === (rec ?? mine))?.approves, true, `${why}: the recommendation is marked "approves" (constitution.md §4 rule B)`);
      if (ago > 875) {
        const held = plan(T, id);
        refused(held, new RegExp(`${v.id} asks this one-way door again and is still open`), `${why}: then it waits`);
        assert.equal(pasteable(held), null, `${why}: never asked twice`);
      }
      F.ok(F.old, ['answer', v.id, '--choice', rec ?? mine]);
      const yes = plan(T, id);
      assert.equal(pointsAt(yes), v.id, `${why}: their yes is the one to cite\n${yes.err}`);
    }
    // and approve-plan takes the last of them
    const id = door({ goal: G, question: 'Do exported files carry the footer?', choices: YN }, ago -= 5, { answer: 'Put it on the cover page only' });
    const { v } = paste(plan(T, id), 'the yes', { rec: 'On the cover page only' });
    F.ok(F.old, ['answer', v.id, 'On the cover page only']);
    bind(T, { goal: v.id });
    ok(plan(T, v.id), 'approve-plan takes their yes');

    // any sentence that asks something, or asks for an explanation or a check: answered first, whatever else it says
    for (const said of ["explain this, I don't understand what this means", 'i think mothership also uses this oauth setup? check that', "I'm pretty sure Mothership uses Stacks' device & oauth setup. Read Mothership's code on this box, or ask that supervisor to confirm it.", 'are we able to do this with an existing table', "Wait why do you need 3 tables? Isn't it just a single leads table?",
      // F4: stacks q-20261102-144316251, a doubt voiced as a question; q-20261101-182241267, a statement then a question
      'Something tells me that upgrading ActiveAdmin will break a lot of things... are you sure this is safe to do?', "The way it works today is intentional, we create a new admin user if we don't recognize them (right?) and yes the client is internal, why are you asking", 'We should just use Paperclip for versions. Tell me if those are necessary. I don\'t understand.']) {
      const q = door({ goal: G, question: `Door ${ago} about ${said.split(' ').slice(-3).join(' ')}: does it ship?`, choices: YN }, ago -= 5, { answer: said });
      const r = plan(T, q);
      refused(r, /they asked you something: answer them in the thread of \S+ first; if you have answered them, ask with --new-because/, said);
      assert.equal(pasteable(r), null, `${said}: no ask to paste`);
    }
    // a plain no stands
    for (const a of ['No', { answer: "No, I don't want this at all." }, { answer: 'No — Never. Not now.', choice: 'No' }]) {
      const r = plan(T, door({ goal: G, question: `Is archive ${ago} purged for good?`, choices: YN }, ago -= 5, a));
      refused(r, /the no stands: re-plan without the door, or drop the ticket/, 'a plain no');
      assert.equal(pasteable(r), null, 'a plain no gets no ask');
    }
    // ask says the same of nearly the same question, and the pasted ask goes through
    const last = door({ goal: G, question: 'Do exported reports carry the new header?', choices: YN }, 10, { answer: 'Put it in the footer of each page', choice: null });
    const r = ask(['--goal', G], 'Do the exported reports carry the new header?');
    refused(r, new RegExp(`already decided this: ${last} .*another way`), 'nearly the same question');
    assert.equal(paste(r, 'from ask', { rec: 'In the footer' }).v.recommendation, 'In the footer');
  } finally { F.done(); }
});
