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
const OD = { kind: 'owner-decision' };

test('approve-plan --cite takes only the owner\'s whole typed answer, about this work, reviewed, and records it', () => {
  const { goal, feature, ticket, bind, plan, door, hand, refused, ok, F, old } = doorFixture('cite-words');
  try {
    const G = goal('Lead filing');
    const H = goal('Something else');
    feature('lfg', [G]);
    feature('oth', [H]);
    // the positive cases' own goal: the many goal-G answers below, none a plain yes, outweigh older words for a plan serving G
    const G2 = goal('Lead filing, second pass');
    feature('lf2', [G2]);
    const T = ticket('lf-01-file', 'lfg', ['turns off the old email for good']);
    const U = ticket('lf-03-other', 'lfg', ['another door']);
    let n = 200;
    const q = (o, a) => { n -= 1; return door({ ...OD, question: `How should question ${n} go?`, recommendation: 'Mint a new token', choices: [{ label: 'Mint a new token' }, { label: 'Use the old one', approves: true }, { label: 'Keep the test token', approves: false }, { label: 'No' }], ...o }, n, a); };
    // the answer the positive cases cite: asked and answered through the real ask and answer
    const words = F.ok(old, ['ask', '--question', 'How should the filing job reach the lead service?', '--recommendation', 'Mint a new token', '--choices', JSON.stringify([{ label: 'Mint a new token' }, { label: 'Use the old one' }]), '--goal', G, '--no-default', 'the owner decides this', '--stake', '1', '--urgency', '1'], { DEVTEAM_ROLE: 'supervisor' }).split('\n')[0].trim();
    F.ok(old, ['answer', words, SAID, '--in-words']);
    bind(T, { words });
    refused(plan(T, words), /was asked in class \(none\), not approve-plan/, 'cited bare: still the class check');
    bind(T);
    refused(plan(T, words, SAID), /must say "- Owner's words: q-\S+ cover this plan"/, 'no review line');

    const bad = [];
    const expect = (id, cite, re, why, on = T) => bad.push({ id, cite, re, why, on });
    // 1: whole typed answer only
    expect(words, 'Turn off the old email before anything is filed.', /not the whole of what the owner typed/, 'one sentence of it');
    const but = q({ goal: G }, { answer: BUT, choice: null });
    expect(but, 'Go ahead and file the clear old leads.', /reads as a no/, 'a sentence before a later "but not"');
    const list = q({ goal: G }, { answer: LIST, choice: null });
    expect(list, '- file the clear old leads - turn off the email', /reads as a no/, 'part of a newline list');
    const pick = q({ goal: G }, 'Mint a new token');
    expect(pick, 'Mint a new token', /answered with a pick/, 'a bare pick');
    const labelTyped = q({}, { answer: 'Mint a new token — read-only, and only hourly.', choice: 'Mint a new token' });
    const altTyped = q({}, { answer: 'Use the old one — read-only.', choice: 'Use the old one' });
    expect(labelTyped, 'Mint a new token — read-only, and only hourly.', /not the whole of what the owner typed/, 'label and words: the label is no typed word');
    // review 3: a pick that declines, or is marked approves:false, with words beside it
    expect(q({ goal: G }, { answer: 'No — but use the old token read-only.', choice: 'No' }), 'but use the old token read-only.', /that pick is a no/, 'No plus words');
    expect(q({ goal: G }, { answer: 'Keep the test token — read-only.', choice: 'Keep the test token' }), 'read-only.', /that pick is a no/, 'approves:false plus words');
    // typed words that are a label are a pick, on the dashboard as on the terminal
    expect(q({ goal: G }, { answer: 'Mint a new token', choice: null, channel: 'dashboard' }), 'Mint a new token', /answered with a pick/, 'words equal to a label, dashboard');
    expect(q({ goal: G }, { answer: 'Mint a new token' }), 'Mint a new token', /answered with a pick/, 'words equal to a label, cli unkeyed');
    expect(q({ goal: G }, { answer: 'Mint a new token.', choice: null, channel: 'dashboard' }), 'Mint a new token.', /answered with a pick/, 'a label with punctuation');
    expect(q({ goal: G }, { answer: 'No.', choice: null }), 'No.', /answered with a pick/, '"No." is the No label');
    expect(q({ goal: G }, { answer: 'No, do not file anything.', choice: null }), 'No, do not file anything.', /reads as a no/, 'a declining answer in words');
    expect(q({ goal: G }, { answer: "Don't. Leave it as it is.", choice: null }), "Don't. Leave it as it is.", /reads as a no/, 'a plain no in sentences');
    // a negation or a hold anywhere in the words
    for (const no of ["Please don't.", 'Absolutely not.', "I'd rather not do that.", "Let's hold off on that for now.", 'Hmm no.', 'Definitely do not file anything.', 'Sure, but wait until Monday.', 'Do it later.', 'Never mind, cancel it.', 'Yes, except the table.']) expect(q({ goal: G }, { answer: no, choice: null }), no, /reads as a no/, `declining: ${no}`);
    // the whole typed answer, with no negation, still needs quoting whole
    const plainYes = q({ goal: G }, { answer: 'Go ahead and file the clear old leads. Turn off the email first.', choice: null });
    expect(plainYes, 'Go ahead and file the clear old leads.', /not the whole of what the owner typed/, 'a sentence of a plain yes');
    // every string field is read: why_asked, settles, reasons, the answer's standing_rule
    expect(q({ goal: G, why_asked: { rung: 1, note: `for ${U}` } }, { answer: SAID, choice: null }), SAID, /names lf-03-other/, 'why_asked');
    expect(q({ goal: G, settles: [U] }, { answer: SAID, choice: null }), SAID, /names lf-03-other/, 'settles');
    expect(q({ goal: G }, { answer: SAID, choice: null, standing_rule: `always for ${U}` }), SAID, /carries standing_rule beside/, "the answer's standing_rule");
    // review 6: anything beside the words on the answer line
    expect(q({ goal: G }, { answer: SAID, choice: null, standing_rule: 'never drop the old table' }), SAID, /carries standing_rule beside/, 'a standing rule');
    expect(q({ goal: G }, { answer: SAID, choice: null, files: [{ name: 'a.txt', path: 'x/a.txt', bytes: 3 }] }), SAID, /carries files beside/, 'files');
    expect(q({ goal: G }, { answer: SAID, choice: null, autonomy: { class: 'merge-chore', rung: 1, scope: null } }), SAID, /carries autonomy beside/, 'autonomy');
    // review 6: more refusal words, and zero-width characters taken out first
    for (const no of ['Forget it.', 'Go — the table stays.', 'Yes but only after the audit next week.', 'Fine, scrap the email part.', 'Veto.', 'Halt this.', 'Nix the filing.', 'Just kidding.', 'Go ahead, do n\u200bot drop the table.', 'yes, no objections', 'Go ahead, dont drop the table.', 'you cant drop it', 'Go, but it isnt final.', 'do n\u034Fot drop it']) expect(q({ goal: G }, { answer: no, choice: null }), no, /reads as a no/, `declining: ${no}`);
    // a box person's answer on the dashboard
    expect(q({ goal: G }, { answer: SAID, choice: null, channel: 'dashboard', person: { id: 'p-aaaaaaaaaaaa', name: 'Sam' } }), SAID, /answered on the box by Sam/, 'a member on the dashboard');
    // other work named outside the inclusion-checked fields
    expect(q({ goal: G }, { answer: `Yes for ${U}: ${SAID}`, choice: null }), `Yes for ${U}: ${SAID}`, /question or answer names lf-03-other/, 'the answer names another ticket');
    expect(q({ goal: G, context: `This is for ${U}.` }, { answer: SAID, choice: null }), SAID, /names lf-03-other/, 'context');
    expect(q({ goal: G, recommendation: `Do it in ${U}`, choices: [{ label: `Do it in ${U}` }] }, { answer: SAID, choice: null }), SAID, /names lf-03-other/, 'recommendation and choice labels');
    expect(q({ goal: G, evidence: [`${H}`] }, { answer: SAID, choice: null }), SAID, /names g-/, 'evidence naming another goal');
    expect(q({ goal: G, owner_said: `about ${U}` }, { answer: SAID, choice: null }), SAID, /names lf-03-other/, 'owner_said');
    expect(q({ goal: G, follows: 'q-20261220-000000000-supervisor' }, { answer: SAID, choice: null }), SAID, /has follows/, 'follows');
    expect(q({ goal: G, acks: [{ kind: 'finding', subject: 'x' }] }, { answer: SAID, choice: null }), SAID, /has acks/, 'acks');
    expect(q({ goal: G, remediation: 'restart-api' }, { answer: SAID, choice: null }), SAID, /has remediation/, 'an unknown field');
    // 2: channels other than cli and dashboard
    expect(q({ goal: G }, { answer: SAID, choice: null, channel: 'chat', said: SAID }), SAID, /from chat/, 'chat');
    expect(q({ goal: G }, { answer: SAID, channel: 'thread', said: SAID, turn: 'u-20261220-000000000-owner' }), SAID, /from a thread/, 'thread');
    expect(q({ goal: G }, { answer: SAID, choice: null, channel: 'email' }), SAID, /on channel "email"/, 'an unknown channel');
    // 3: classes
    const CLS = /owner-decision asked with no class, or a question in class approve-plan, only/;
    expect(q({ class: 'approve-spec', goal: G }, { answer: SAID, choice: null }), SAID, CLS, 'approve-spec');
    expect(q({ class: 'owner-decision', goal: G }, { answer: SAID, choice: null }), SAID, CLS, 'class owner-decision, which ask refuses');
    expect(q({ class: 'strategy-change', goal: G }, { answer: SAID, choice: null }), SAID, CLS, 'another class');
    expect(q({ kind: 'trust', goal: G }, { answer: SAID, choice: null }), SAID, CLS, 'trust');
    expect(q({ class: 'goal-met', goal: G }, { answer: SAID, choice: null }), SAID, CLS, 'goal-met');
    // 4: each work-naming field, set for other work
    const fields = { ticket: U, goal: H, blocks: [U], approves: [U], re: 'm-20261220-000000000-planner', sensor: 'probe-api', thread: 't-20261220-000000000-owner', change: { title: 'x' }, about_turn: 'u-20261220-000000000-owner', scope: 'component:api', links: [{ url: 'https://example.com/x' }] };
    // (cited for T9: a later owner answer naming T in blocks, words and not a yes, would outweigh T's own cited words)
    const T9 = ticket('lf-09-pair', 'lfg', ['a door of its own']);
    expect(q({ approves: [T9, U] }, { answer: SAID, choice: null }), SAID, /names other work \(approves /, 'approves this ticket and another', T9);
    expect(q({ blocks: [T9, U] }, { answer: SAID, choice: null }), SAID, /names other work \(blocks /, 'blocks this ticket and another', T9);
    for (const [k, val] of Object.entries(fields)) expect(q({ [k]: val }, { answer: SAID, choice: null }), SAID, new RegExp(`(names other work \\(|has )${k} `), `${k} for other work`);
    expect(q({ question: `Should ${U} file the leads?` }, { answer: SAID, choice: null }), SAID, /question or answer names lf-03-other/, 'question text names another ticket');
    expect(q({ question: `Is ${H} still the plan?` }, { answer: SAID, choice: null }), SAID, /question or answer names g-/, 'question text names another goal');
    // answered again since, withdrawn
    const again = q({ goal: G }, { answer: SAID, choice: null });
    hand('owner', { type: 'question', op: 'set', id: again, corrected: { reason: 'No, mint a new token after all.' } }, n * 60000 - 45000);
    expect(again, SAID, /answered again since/, 'answered again');
    const withdrawn = q({ goal: G });
    hand('supervisor', { type: 'question', op: 'set', id: withdrawn, status: 'withdrawn', reason: 'not needed' }, n * 60000 - 30000);
    expect(withdrawn, SAID, /not an answered question|not answered by the owner/, 'withdrawn');

    bind(T, { words: [words, ...bad.filter((b) => b.on === T).map((b) => b.id)] });
    bind(T9, { words: bad.filter((b) => b.on === T9).map((b) => b.id) });
    for (const b of bad) refused(plan(b.on, b.id, b.cite), b.re, b.why);
    refused(F.run(old, ['act', '--class', 'approve-spec', '--refs', T, '--approved', words, '--cite', 'x', '--', 'no'], { DEVTEAM_ROLE: 'supervisor' }), /usage: act --class approve-plan/, 'approve-plan only');

    // on a box, a dashboard answer with no person on it (an agent can post one) is never cited
    const dash = q({ goal: G }, { answer: SAID, choice: null, channel: 'dashboard' });
    bind(T, { words: [words, dash, ...bad.map((b) => b.id)] });
    refused(F.run(old, ['act', '--class', 'approve-plan', '--approved', dash, '--cite', SAID, '--refs', T, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], { DEVTEAM_ROLE: 'supervisor', DEVTEAM_PUBLIC_URL: 'https://box.example' }), /answered on a box's dashboard/, 'a dashboard answer on a box');
    // the owner's whole typed answer, reviewed: approved, the quote recorded
    const id = ok(plan(T, words, `  ${SAID.replace('. ', '.\n')} `), 'the whole answer, whitespace aside');
    const dir = path.join(old, 'docs/devteam/run/log');
    const act = fs.readdirSync(dir).flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n')).filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.id === id);
    assert.equal(act.approved_by, words);
    assert.ok(act.what.includes(`on the owner's words in ${words}: "${SAID}"`), act.what);
    // the typed part of "label — typed", and the same words for a second plan (never used up)
    const T2 = ticket('lf-02-more', 'lf2', ['the same email']);
    bind(T2, { words: labelTyped });
    ok(plan(T2, labelTyped, 'read-only, and only hourly.'), 'the typed part of label — typed');
    bind(T2, { words: altTyped });
    ok(plan(T2, altTyped, 'read-only.'), 'the typed part beside a choice marked approves');
    const T5 = ticket('lf-05-more', 'lfg', ['the same email']);
    bind(T5, { words });
    ok(plan(T5, words, SAID), 'a second plan the same words cover');
    // a question about this ticket by each field that can name it
    const T4 = ticket('lf-04-own', 'lf2', ['its own door']);
    const own = q({ ticket: T4, blocks: [T4], approves: [T4], goal: G2, question: `Should ${T4} file them?` }, { answer: SAID, choice: null });
    bind(T4, { words: own });
    ok(plan(T4, own, SAID), 'about this ticket');
  } finally { F.done(); }
});

test('approve-plan --cite takes an owner decision asked and answered through the real ask and answer', () => {
  const { goal, feature, ticket, bind, plan, refused, ok, F, old } = doorFixture('cite-words-real');
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const RATE = ['--stake', '1', '--urgency', '1'];
  const CH = JSON.stringify([{ label: 'Mint a new token' }, { label: 'Use the old one' }, { label: 'No' }]);
  try {
    const G = goal('Hourly check');
    feature('hcg', [G]);
    const T = ticket('hc-01-check', 'hcg', ['reads the service with a token']);
    const ask = (question) => F.ok(old, ['ask', '--question', question, '--recommendation', 'Mint a new token', '--choices', CH, '--goal', G, '--no-default', 'the owner decides this', ...RATE], SUP).split('\n')[0].trim();
    const view = (id) => JSON.parse(F.ok(old, ['questions', '--id', id, '--json']))[0];
    // the answers that are no plain yes first: a later one for the goal would outweigh older words
    const other = ask('Which token does the weekly export use?');
    F.ok(old, ['answer', other, 'read-only.', '--choice', 'Use the old one']);
    const declined = ask('May the job delete leads it cannot file?');
    F.ok(old, ['answer', declined, 'but archive them weekly.', '--choice', 'No']);
    const inWords = ask('How should the hourly check reach the service?');
    F.ok(old, ['answer', inWords, SAID, '--in-words']);
    assert.equal(view(inWords).kind, 'owner-decision');
    assert.equal(view(inWords).class ?? null, null, 'ask writes an owner decision with no class');
    // a later pick of the recommendation (a go-ahead) with plain words beside it is no bar to inWords
    const withPick = ask('Which mailbox does the filing job read from?');
    F.ok(old, ['answer', withPick, 'read-only, and hourly.', '--choice', 'Mint a new token']);
    bind(T, { words: [inWords, withPick, declined, other] });
    refused(plan(T, other, 'read-only.'), /neither the recommendation nor a choice marked/, 'real: another choice plus words');
    refused(plan(T, inWords, 'Turn off the old email before anything is filed.'), /not the whole of what the owner typed/, 'real: a part');
    refused(plan(T, declined, 'but archive them weekly.'), /that pick is a no/, 'real: No plus words');
    ok(plan(T, inWords, SAID), 'real: words alone, whole');
    ok(plan(T, withPick, 'read-only, and hourly.'), 'real: the recommendation plus words, the words');
    const T2 = ticket('hc-02-more', 'hcg', ['the same token']);
    bind(T2, { words: inWords });
    ok(plan(T2, inWords, SAID), 'real: a second plan the same words cover (never used up)');
  } finally { F.done(); }
});

// The owner's latest word on a door counts (constitution.md §4): older words, or an older door answer
// cited bare, never outweigh a later no on the same door, asked for the ticket or for a goal its
// feature serves. All through the real ask, answer and act.
test('approve-plan --cite and a cited goal-level door are refused after a later no on the door', () => {
  const { goal, feature, ticket, bind, plan, ask, refused, ok, F, old } = doorFixture('cite-words-later-no');
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const RATE = ['--stake', '1', '--urgency', '1'];
  const GO = 'Go ahead and turn off the old email and file the leads.';
  try {
    const G = goal('Lead filing');
    feature('lfg', [G]);
    const decide = (question) => F.ok(old, ['ask', '--question', question, '--recommendation', 'Mint a new token', '--choices', JSON.stringify([{ label: 'Mint a new token' }, { label: 'No' }]), '--goal', G, '--no-default', 'the owner decides this', ...RATE], SUP).split('\n')[0].trim();
    const door = (flags, question) => { const r = ask(flags, question); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0].trim(); };

    // the owner's words first, then their No to the ticket's own door
    const T = ticket('lf-01-file', 'lfg', ['turns off the old email for good']);
    const words = decide('How should the lead filing go?');
    F.ok(old, ['answer', words, GO, '--in-words']);
    const no = door(['--ticket', T], 'Turn off the old email for good?');
    F.ok(old, ['answer', no, 'No']);
    refused(plan(T), /lists one-way doors/, 'bare: refused');
    bind(T, { words });
    refused(plan(T, words, GO), new RegExp(`${no} .*answered "No" by the owner.*after ${words}'s answer: the owner's latest word on that door counts`), 'older words after a later ticket-door No');

    // a later yes on the door is no bar
    const T3 = ticket('lf-03-yes', 'lfg', ['drops the old inbox']);
    const yes = door(['--ticket', T3], 'Drop the old inbox for good?');
    F.ok(old, ['answer', yes, 'Yes']);
    bind(T3, { words });
    ok(plan(T3, words, GO), 'older words with a later yes on the door');

    // a later No to a door asked for the goal bars the words for every ticket under it
    const T2 = ticket('lf-02-more', 'lfg', ['deletes the filed leads']);
    const goalNo = door(['--goal', G], 'Delete filed leads after a week, for the whole lead filing goal?');
    F.ok(old, ['answer', goalNo, 'No']);
    bind(T2, { words });
    refused(plan(T2, words, GO), new RegExp(`${goalNo} .*one-way door for goal ${G}.*answered "No"`), 'older words after a later goal-door No');

    // goal level: a goal-level door answered yes, cited bare; a different door answered No beside it
    // cancels nothing, the same door asked again for the ticket and answered No does
    const H = goal('Inbox cleanup');
    feature('icg', [H]);
    const T4 = ticket('ic-01-clean', 'icg', ['empties the shared inbox']);
    const SAME = 'Empty the shared inbox for good?';
    const goalYes = door(['--goal', H], SAME);
    F.ok(old, ['answer', goalYes, 'Yes']);
    bind(T4, { goal: goalYes });
    ok(plan(T4, goalYes), 'a goal-level yes, cited bare, before any later no');
    const other = door(['--ticket', T4], 'Are the old export files removed from the bucket?');
    F.ok(old, ['answer', other, 'No']);
    ok(plan(T4, goalYes), 'a different door answered No later cancels nothing');
    const again = ask(['--ticket', T4], SAME, '--new-because', 'the cleanup ticket now archives first');
    assert.equal(again.status, 0, again.err);
    const no4 = again.out.split('\n')[0].trim();
    F.ok(old, ['answer', no4, 'No']);
    refused(plan(T4, goalYes), new RegExp(`${no4} .*one-way door for ${T4}.*answered "No".*after ${goalYes}'s answer`), 'a goal-level yes after the same door, asked for the ticket, answered No');
  } finally { F.done(); }
});

// The bare path counts a ticket door's yes only while no later owner answer to the same door says
// otherwise; --cite is outweighed by the owner's later non-yes answer to any question about the
// ticket, door or not (constitution.md §4). All through the real ask, answer and act.
test('a later owner no outweighs a bare door yes, and any later no about the ticket outweighs --cite', () => {
  const { goal, feature, ticket, bind, plan, ask, refused, ok, F, old } = doorFixture('cite-words-later-any');
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const RATE = ['--stake', '1', '--urgency', '1'];
  const first = (r) => { assert.equal(r.status, 0, r.err); return r.out.split('\n')[0].trim(); };
  try {
    const H = goal('Inbox cleanup');
    feature('icg', [H]);
    // bare: the same ticket door answered Yes, then asked again and answered No
    const T = ticket('ic-01-clean', 'icg', ['empties the shared inbox']);
    const SAME = 'Empty the shared inbox for good?';
    const y = first(ask(['--ticket', T], SAME));
    F.ok(old, ['answer', y, 'Yes']);
    bind(T);
    ok(plan(T), 'bare: the ticket door answered Yes');
    const n = first(ask(['--ticket', T], SAME, '--new-because', 'the archive step was dropped'));
    F.ok(old, ['answer', n, 'No']);
    refused(plan(T), new RegExp(`${n} .*answered "No" by the owner.*after ${y}'s answer: the owner's latest word on that door counts`), 'bare: a later No on the same door');
    refused(plan(T, y), new RegExp(`${n} .*answered "No"`), 'cited: a later No on the same door');
    // a different door answered No beside a yes cancels nothing on the bare path
    const T2 = ticket('ic-02-other', 'icg', ['empties the other inbox']);
    const y2 = first(ask(['--ticket', T2], 'Empty the other inbox for good?'));
    F.ok(old, ['answer', y2, 'Yes']);
    const n2 = first(ask(['--ticket', T2], 'Are the old export files removed from the bucket?'));
    F.ok(old, ['answer', n2, 'No']);
    bind(T2);
    ok(plan(T2), 'bare: a different door answered No cancels nothing');

    // --cite: the owner's words, then a later owner-decision about the ticket answered No
    const GO = 'Go ahead and drop the old table once the export is done.';
    const words = (q) => first(F.run(old, ['ask', '--question', q, '--recommendation', 'Mint', '--choices', JSON.stringify([{ label: 'Mint' }, { label: 'No' }]), '--goal', H, '--no-default', 'the owner decides this', ...RATE], SUP));
    const decideFor = (flag, id, q) => first(F.run(old, ['ask', flag, id, '--question', q, '--recommendation', 'Drop it', '--choices', JSON.stringify([{ label: 'Drop it' }, { label: 'No' }]), '--no-default', 'the owner decides this', ...RATE], SUP));
    const T5 = ticket('ic-05-table', 'icg', ['drops the old table']);
    const w = words('How should the cleanup go?');
    F.ok(old, ['answer', w, GO, '--in-words']);
    bind(T5, { words: w });
    ok(plan(T5, w, GO), '--cite: no later answer about the ticket');
    const later = decideFor('--ticket', T5, 'Should the old table be dropped at all?');
    F.ok(old, ['answer', later, 'No']);
    refused(plan(T5, w, GO), new RegExp(`${later} .*\\(about ${T5}\\) was answered "No" by the owner.*after ${w}'s answer`), '--cite: a later owner-decision No about the ticket');
    // the same through blocks; a later agreement (the recommendation, or Yes) is no bar
    const T6 = ticket('ic-06-blocks', 'icg', ['drops the other table']);
    const w6 = words('How should the other cleanup go?');
    F.ok(old, ['answer', w6, GO, '--in-words']);
    const agree = decideFor('--ticket', T6, 'Drop the other table now?');
    F.ok(old, ['answer', agree, 'Drop it']);
    bind(T6, { words: w6 });
    ok(plan(T6, w6, GO), '--cite: a later answer that agrees');
    const blocked = first(F.run(old, ['ask', '--blocks', T6, '--question', 'Keep a copy of the other table first?', '--recommendation', 'Yes', '--no-default', 'the owner decides this', ...RATE], SUP));
    F.ok(old, ['answer', blocked, 'Not yet, wait for the audit.', '--in-words']);
    refused(plan(T6, w6, GO), new RegExp(`${blocked} .*\\(about ${T6}\\) was answered`), '--cite: a later non-yes answer to a question blocking the ticket');
  } finally { F.done(); }
});

// A later answer outweighs nothing only when it is a plain yes: "Yes, but…" is no yes, picking a
// recommendation that holds is the owner taking the hold, and a later goal-level answer counts like one
// about the ticket (constitution.md §4). All through the real ask, answer and act.
test('--cite is outweighed by a later qualified yes, a picked hold, or a later goal-level no', () => {
  const { goal, feature, ticket, bind, plan, refused, ok, F, old } = doorFixture('cite-words-plain-yes');
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const RATE = ['--stake', '1', '--urgency', '1'];
  const first = (r) => { assert.equal(r.status, 0, r.err); return r.out.split('\n')[0].trim(); };
  const GO = 'Go ahead and drop the old table once the export is done.';
  const words = (G, q) => first(F.run(old, ['ask', '--question', q, '--recommendation', 'Mint', '--choices', JSON.stringify([{ label: 'Mint' }, { label: 'No' }]), '--goal', G, '--no-default', 'the owner decides this', ...RATE], SUP));
  const decide = (flags, q, rec, other) => first(F.run(old, ['ask', ...flags, '--question', q, '--recommendation', rec, '--choices', JSON.stringify([{ label: rec }, { label: other }]), '--no-default', 'the owner decides this', ...RATE], SUP));
  try {
    // 1. a later "Yes." about the ticket is no bar; a later "Yes, but not the table: keep it." is
    const G1 = goal('Ledger cleanup');
    feature('ldg', [G1]);
    const T1 = ticket('ldg-01-table', 'ldg', ['drops the ledger table']);
    const w1 = words(G1, 'How should the ledger cleanup go?');
    F.ok(old, ['answer', w1, GO, '--in-words']);
    bind(T1, { words: w1 });
    const yes = first(F.run(old, ['ask', '--ticket', T1, '--question', 'Is the ledger export finished?', '--recommendation', 'Yes', '--no-default', 'the owner decides this', ...RATE], SUP));
    F.ok(old, ['answer', yes, 'Yes.', '--in-words']);
    ok(plan(T1, w1, GO), 'a later plain "Yes." about the ticket');
    const yesBut = first(F.run(old, ['ask', '--ticket', T1, '--question', 'Should the ledger table be dropped?', '--recommendation', 'Drop it', '--no-default', 'the owner decides this', ...RATE], SUP));
    F.ok(old, ['answer', yesBut, 'Yes, but not the table: keep it.', '--in-words']);
    refused(plan(T1, w1, GO), new RegExp(`${yesBut} .*\\(about ${T1}\\) was answered "Yes, but not the table: keep it\\." by the owner.*not a plain yes`), 'a later "Yes, but…" about the ticket');

    // 2. the owner picking a recommendation that is a hold is no yes
    const G2 = goal('Archive cleanup');
    feature('arc', [G2]);
    const T2 = ticket('arc-01-table', 'arc', ['drops the archive table']);
    const w2 = words(G2, 'What should happen to the archive?');
    F.ok(old, ['answer', w2, GO, '--in-words']);
    bind(T2, { words: w2 });
    ok(plan(T2, w2, GO), 'no later answer yet');
    const hold = decide(['--ticket', T2], 'Pause the archive drop until the audit?', 'Pause it', 'Go on');
    F.ok(old, ['answer', hold, 'Pause it']);
    refused(plan(T2, w2, GO), new RegExp(`${hold} .*\\(about ${T2}\\) was answered "Pause it"`), 'a later pick of a recommendation that holds');

    // 3. a later goal-level answer: a plain yes is no bar, a No is
    const G3 = goal('Mailbox cleanup');
    feature('mbx', [G3]);
    const T3 = ticket('mbx-01-table', 'mbx', ['drops the mailbox table']);
    const w3 = words(G3, 'Which mailbox data may go?');
    F.ok(old, ['answer', w3, GO, '--in-words']);
    bind(T3, { words: w3 });
    const gYes = decide(['--goal', G3], 'Is the mailbox export complete?', 'Done', 'Not yet');
    F.ok(old, ['answer', gYes, 'Done']);
    ok(plan(T3, w3, GO), 'a later goal-level pick of an affirmative recommendation');
    const gNo = decide(['--goal', G3], 'Should any table in the mailbox cleanup be dropped?', 'Drop', 'No');
    F.ok(old, ['answer', gNo, 'No']);
    refused(plan(T3, w3, GO), new RegExp(`${gNo} .*\\(about goal ${G3}\\) was answered "No" by the owner`), 'a later goal-level No');
  } finally { F.done(); }
});
