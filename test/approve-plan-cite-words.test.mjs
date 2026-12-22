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
    const T2 = ticket('hc-02-more', 'hcg', ['the same token']);
    bind(T, { words: [inWords, declined, other] });
    bind(T2, { words: inWords });
    refused(plan(T, other, 'read-only.'), /neither the recommendation nor a choice marked/, 'real: another choice plus words');
    refused(plan(T, inWords, 'Turn off the old email before anything is filed.'), /not the whole of what the owner typed/, 'real: a part');
    refused(plan(T, declined, 'but archive them weekly.'), /that pick is a no/, 'real: No plus words');
    ok(plan(T, inWords, SAID), 'real: words alone, whole');
    ok(plan(T2, inWords, SAID), 'real: a second plan the same words cover (never used up)');
    // the owner answers again for the goal: that is now their latest word, and the one to cite
    const withPick = ask('Which mailbox does the filing job read from?');
    F.ok(old, ['answer', withPick, 'read-only, and hourly.', '--choice', 'Mint a new token']);
    bind(T, { words: [inWords, withPick] });
    refused(plan(T, inWords, SAID), new RegExp(`${withPick} .*is for goal ${G} and was answered.*Cite the owner's latest word instead`), 'real: older words after a later goal answer');
    ok(plan(T, withPick, 'read-only, and hourly.'), 'real: the latest answer, the recommendation plus words, the words');
  } finally { F.done(); }
});

// Rule A (constitution.md §4): owner's words cited with --cite stand only while the owner has answered
// nothing since that bears on them, whatever that later answer says. No later answer is read for a yes:
// the latest one is citable itself. Each probe from review, through the real ask, answer and act.
test('--cite is refused after any later owner answer about the ticket, its goal or the same question; the latest is citable', () => {
  const { goal, feature, ticket, bind, plan, refused, ok, F, old } = doorFixture('cite-words-latest');
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const RATE = ['--stake', '1', '--urgency', '1'];
  const first = (r) => { assert.equal(r.status, 0, r.err); return r.out.split('\n')[0].trim(); };
  const GO = 'Go ahead and drop the old table once the export is done.';
  const LATEST = /Cite the owner's latest word instead/;
  const decide = (flags, q, rec, more = []) => first(F.run(old, ['ask', ...flags, '--question', q, '--recommendation', rec, ...more, '--no-default', 'the owner decides this', ...RATE], SUP));
  // a ticket under a goal of its own, and the owner's words for it answered through the real answer
  let n = 0;
  const setup = (q, { goal: withGoal = true } = {}) => {
    n += 1;
    const G = goal(`Cleanup ${n}`);
    feature(`cl${n}`, [G]);
    const T = ticket(`cl${n}-01-table`, `cl${n}`, ['drops the old table']);
    const w = decide(withGoal ? ['--goal', G] : [], q, 'Mint', ['--choices', JSON.stringify([{ label: 'Mint' }, { label: 'No' }])]);
    F.ok(old, ['answer', w, GO, '--in-words']);
    bind(T, { words: w });
    ok(plan(T, w, GO), `${q}: no later answer yet`);
    return { G, T, w };
  };
  try {
    // a bare "Yes." to a question asking to hold off
    const a = setup('How should the ledger cleanup go?');
    const hold = decide(['--ticket', a.T], 'Should we hold off dropping the ledger table until the audit?', 'Hold off');
    F.ok(old, ['answer', hold, 'Yes.', '--in-words']);
    refused(plan(a.T, a.w, GO), new RegExp(`${hold} .*names ${a.T} and was answered "Yes\\." by the owner.*after ${a.w}'s answer`), 'a later "Yes." to a hold question');
    refused(plan(a.T, a.w, GO), LATEST, 'the refusal points at the latest word');

    // "Yes, but…"
    const b = setup('How should the archive cleanup go?');
    const yesBut = decide(['--ticket', b.T], 'Should the archive table be dropped?', 'Drop it');
    F.ok(old, ['answer', yesBut, 'Yes, but not the table: keep it.', '--in-words']);
    refused(plan(b.T, b.w, GO), new RegExp(`${yesBut} .*names ${b.T} and was answered "Yes, but not the table: keep it\\."`), 'a later "Yes, but…"');

    // a picked recommendation that holds ("Pause it")
    const c = setup('What should happen to the mailbox?');
    const pause = decide(['--ticket', c.T], 'Pause the mailbox drop until the audit?', 'Pause it', ['--choices', JSON.stringify([{ label: 'Pause it' }, { label: 'Go on' }])]);
    F.ok(old, ['answer', pause, 'Pause it']);
    refused(plan(c.T, c.w, GO), new RegExp(`${pause} .*names ${c.T} and was answered "Pause it"`), 'a later picked "Pause it"');

    // a goal-level later No, and a goal-level later yes bars as well (cite it instead)
    const d = setup('Which ledger data may go?');
    const gNo = decide(['--goal', d.G], 'Should any table in this cleanup be dropped?', 'Drop', ['--choices', JSON.stringify([{ label: 'Drop' }, { label: 'No' }])]);
    F.ok(old, ['answer', gNo, 'No']);
    refused(plan(d.T, d.w, GO), new RegExp(`${gNo} .*is for goal ${d.G} and was answered "No"`), 'a later goal-level No');
    const e = setup('Which archive data may go?');
    const gYes = decide(['--goal', e.G], 'Is the archive export complete?', 'Done', ['--choices', JSON.stringify([{ label: 'Done' }, { label: 'Not yet' }])]);
    F.ok(old, ['answer', gYes, 'Done']);
    refused(plan(e.T, e.w, GO), new RegExp(`${gYes} .*is for goal ${e.G} and was answered "Done"`), 'a later goal-level yes: cite it instead');

    // the same question asked again with no ticket or goal, then answered No
    const f = setup('May we drop the old table?', { goal: false });
    const again = decide(['--new-because', 'the export failed'], 'May we drop the old table?', 'Drop it');
    F.ok(old, ['answer', again, 'No']);
    refused(plan(f.T, f.w, GO), new RegExp(`${again} .*asks nearly the same as ${f.w} and was answered "No"`), 'the same question re-asked unscoped, then No');

    // a later question that names the cited one in its words, about nothing else
    const h = setup('How should the inbox cleanup go?', { goal: false });
    const follow = decide(['--context', `The answer to ${h.w} left the order open.`], 'Which inbox goes first?', 'The shared one');
    F.ok(old, ['answer', follow, 'The shared one']);
    refused(plan(h.T, h.w, GO), new RegExp(`${follow} .*links to ${h.w} and was answered`), 'a later question naming the cited one');

    // citing the latest go-ahead works
    const k = setup('How should the report cleanup go?');
    const GO2 = 'Go ahead and drop the report table now, the export is done.';
    const latest = decide(['--ticket', k.T], 'How should the report table drop go now?', 'Drop it', ['--choices', JSON.stringify([{ label: 'Drop it' }, { label: 'No' }])]);
    F.ok(old, ['answer', latest, GO2, '--in-words']);
    refused(plan(k.T, k.w, GO), new RegExp(`${latest} .*names ${k.T}`), 'the older words once a later answer exists');
    bind(k.T, { words: latest });
    ok(plan(k.T, latest, GO2), 'the latest go-ahead, cited');
  } finally { F.done(); }
});

// Rule B (constitution.md §4), per door: a door is the chain of door questions that ask it (nearly the
// same question, or one asked --follows or --new-because naming an earlier one), at any scope. Each door
// the plan touches (asked for the ticket, nearly the same as one it lists, or cited) needs its own latest
// owner answer to be a yes: a bare Yes, or the owner's pick of a choice marked "approves". Another door's
// answers neither bar nor approve it. Each probe from review, through the real ask, answer and act.
test('each door the plan touches is decided by the owner\'s latest word on that door alone', () => {
  const { goal, feature, ticket, bind, plan, ask, refused, ok, F, old } = doorFixture('door-latest-word');
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const RATE = ['--stake', '1', '--urgency', '1'];
  const first = (r) => { assert.equal(r.status, 0, r.err); return r.out.split('\n')[0].trim(); };
  // the cited answer is an older word on its door: the latest is named
  const OLDER = (latest) => new RegExp(`is no longer the owner's latest word on its one-way door: ${latest} `);
  // a door the plan touches whose latest word is not a yes
  const STANDS = (id, answer) => new RegExp(`${id} .* is the owner's latest word on .*; it was answered "${answer}".*a plain no stands`);
  const PICK = JSON.stringify([{ label: 'Yes' }, { label: 'Archive then drop', approves: true }]);
  let n = 0;
  const setup = (...doors) => {
    n += 1;
    const G = goal(`Doors ${n}`);
    feature(`dw${n}`, [G]);
    return { G, T: ticket(`dw${n}-01-door`, `dw${n}`, doors) };
  };
  try {
    // a door approved once: bare and cited
    const a = setup('drops the ledger table');
    const ya = first(ask(['--ticket', a.T], 'Drop the ledger table for good?'));
    F.ok(old, ['answer', ya, 'Yes']);
    bind(a.T);
    ok(plan(a.T), 'answered once: bare');
    ok(plan(a.T, ya), 'answered once: cited');

    // review probe 1: a goal asks two unrelated doors, both Yes; the ticket only drops the table and cites
    // the first. The second door is another door: it neither bars nor approves this plan
    const p1 = setup('drops the ledger table');
    const q1 = first(ask(['--goal', p1.G], 'Drop the ledger table for good?'));
    F.ok(old, ['answer', q1, 'Yes']);
    const q2 = first(ask(['--goal', p1.G], 'Rotate the public API keys?'));
    F.ok(old, ['answer', q2, 'Yes']);
    bind(p1.T, { goal: q1 });
    ok(plan(p1.T, q1), 'probe 1: the goal\'s first door, cited, after an unrelated goal door');
    refused(plan(p1.T), /lists one-way doors; /, 'probe 1: a goal-level door is cited, never bare');

    // review probe 2: the ticket's door answered No, then another of its doors answered Yes: the No stands
    const p2 = setup('deletes the old invoices', 'emails customers about the change');
    const del = first(ask(['--ticket', p2.T], 'Delete the old invoices for good?'));
    F.ok(old, ['answer', del, 'No']);
    const mail = first(ask(['--ticket', p2.T], 'Email customers about the change?'));
    F.ok(old, ['answer', mail, 'Yes']);
    bind(p2.T);
    refused(plan(p2.T, mail), STANDS(del, 'No'), 'probe 2: another door\'s Yes, cited, never outweighs the No');
    refused(plan(p2.T), STANDS(del, 'No'), 'probe 2: nor bare');
    // asked again (--new-because) and answered Yes: now each door's latest word is a yes
    const del2 = first(ask(['--ticket', p2.T], 'Delete the old invoices for good?', '--new-because', 'they are archived to cold storage now'));
    F.ok(old, ['answer', del2, 'Yes']);
    ok(plan(p2.T), 'two doors, each approved by its own latest answer: bare');
    ok(plan(p2.T, mail), 'and cited by one of them');
    ok(plan(p2.T, del2), 'and by the re-asked door\'s latest answer');
    refused(plan(p2.T, del), /nor a plain Yes/, 'never the older answer on the re-asked door, itself a No');

    // review probe 3: a hold recommendation picked on a first ask approves nothing
    const p3 = setup('drops the legacy table');
    const hold = first(F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', p3.T, '--question', 'Drop the legacy table for good?', '--recommendation', 'Keep it for now', '--choices', JSON.stringify([{ label: 'Keep it for now' }, { label: 'Drop it', approves: true }]), ...RATE], SUP));
    F.ok(old, ['answer', hold, 'Keep it for now']);
    bind(p3.T);
    refused(plan(p3.T, hold), /nor a plain Yes/, 'probe 3: a picked hold recommendation, cited');
    refused(plan(p3.T), STANDS(hold, 'Keep it for now'), 'probe 3: and bare');
    // a recommendation the question marked "approves", picked, does approve
    const p3b = setup('drops the session table');
    const go = first(F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', p3b.T, '--question', 'Drop the session table for good?', '--recommendation', 'Drop it now', '--choices', JSON.stringify([{ label: 'Drop it now', approves: true }, { label: 'No' }]), ...RATE], SUP));
    F.ok(old, ['answer', go, 'Drop it now']);
    bind(p3b.T);
    ok(plan(p3b.T), 'a recommendation marked "approves", picked: bare');
    ok(plan(p3b.T, go), 'and cited');
    // "Yes" with words beside it is no bare Yes
    const p3c = setup('drops the cookie table');
    const yb = first(ask(['--ticket', p3c.T], 'Drop the cookie table for good?'));
    F.ok(old, ['answer', yb, 'Yes, but keep a copy']);
    bind(p3c.T);
    refused(plan(p3c.T, yb), /nor a plain Yes/, '"Yes, but…" is no bare Yes');

    // a goal door re-asked for the ticket and answered Yes: only that latest Yes approves
    const b = setup('empties the shared inbox');
    const SAME = 'Empty the shared inbox for good?';
    const gYes = first(ask(['--goal', b.G], SAME));
    F.ok(old, ['answer', gYes, 'Yes']);
    bind(b.T, { goal: gYes });
    ok(plan(b.T, gYes), 'a goal-level yes, cited');
    const exact = first(ask(['--ticket', b.T], SAME, '--new-because', 'the ticket now archives first'));
    F.ok(old, ['answer', exact, 'Yes']);
    refused(plan(b.T, gYes), OLDER(exact), 'a later Yes on the same door: the older one is no longer the latest');
    bind(b.T);
    ok(plan(b.T, exact), 'the latest word, a Yes, cited');
    ok(plan(b.T), 'and bare');

    // a Yes, then the same door re-asked with a hold recommendation, picked
    const c = setup('drops the archive table');
    const HOLD = 'Drop the archive table for good?';
    const yc = first(ask(['--ticket', c.T], HOLD));
    F.ok(old, ['answer', yc, 'Yes']);
    bind(c.T);
    const hc = first(F.run(old, ['ask', '--kind', 'one-way-door', '--ticket', c.T, '--question', HOLD, '--recommendation', 'Keep it for now', '--choices', JSON.stringify([{ label: 'Keep it for now' }, { label: 'Drop it', approves: false }]), '--new-because', 'an audit found readers of it', ...RATE], SUP));
    F.ok(old, ['answer', hc, 'Keep it for now']);
    refused(plan(c.T, yc), OLDER(hc), 'the older Yes, cited, after a picked hold');
    refused(plan(c.T), STANDS(hc, 'Keep it for now'), 'bare, after a picked hold');

    // a pick, then the same door re-asked for the goal and answered No
    const d = setup('drops the audit table');
    const AUDIT = 'Drop the audit table for good?';
    const pd = first(ask(['--ticket', d.T], AUDIT, '--choices', PICK));
    F.ok(old, ['answer', pd, '--choice', 'Archive then drop']);
    bind(d.T, { pick: [pd, 'Archive then drop'] });
    ok(plan(d.T), 'a pick answered once: bare');
    const gd = first(ask(['--goal', d.G], AUDIT, '--new-because', 'the cost changed'));
    F.ok(old, ['answer', gd, 'No']);
    refused(plan(d.T), STANDS(gd, 'No'), 'the pick, bare, after the goal re-ask answered No');
    refused(plan(d.T, pd), OLDER(gd), 'the pick, cited');

    // a pick, then re-asked in other words, --new-because, its context naming it, answered No
    const e = setup('drops the mail table');
    const pe = first(ask(['--ticket', e.T], 'Drop the mail table for good?', '--choices', PICK));
    F.ok(old, ['answer', pe, '--choice', 'Archive then drop']);
    bind(e.T, { pick: [pe, 'Archive then drop'] });
    const ne = first(ask(['--ticket', e.T], 'Is removing mail storage permanently acceptable now?', '--context', `Asked before as ${pe}.`, '--new-because', 'the retention rules changed'));
    F.ok(old, ['answer', ne, 'No']);
    refused(plan(e.T), STANDS(ne, 'No'), 'the pick, bare, after a re-ask in other words answered No');
    refused(plan(e.T, pe), OLDER(ne), 'the pick, cited');

    // the same door re-asked unscoped (nearly the same question), answered No
    const f = setup('drops the cache table');
    const yf = first(ask(['--ticket', f.T], 'Drop the cache table for good?'));
    F.ok(old, ['answer', yf, 'Yes']);
    bind(f.T);
    const uf = first(ask([], 'Drop the cache table for good now?', '--new-because', 'the cache is shared'));
    F.ok(old, ['answer', uf, 'No']);
    refused(plan(f.T, yf), OLDER(uf), 'an unscoped near-same door answered No');
    refused(plan(f.T), STANDS(uf, 'No'), 'and bare');
  } finally { F.done(); }
});

// Rule A (d): after --cite, a later door nearly the same as one the ticket lists, or as one of its door
// questions, whatever its scope, answered No, bars the cited words.
test('--cite is refused after a later unscoped door nearly the same as the plan\'s door', () => {
  const { goal, feature, ticket, bind, plan, ask, refused, ok, F, old } = doorFixture('cite-words-door');
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const RATE = ['--stake', '1', '--urgency', '1'];
  const first = (r) => { assert.equal(r.status, 0, r.err); return r.out.split('\n')[0].trim(); };
  const GO = 'Go ahead and drop the log table once the export is done.';
  const words = (T, q) => {
    const w = first(F.run(old, ['ask', '--question', q, '--recommendation', 'Mint', '--choices', JSON.stringify([{ label: 'Mint' }, { label: 'Other' }]), '--no-default', 'the owner decides this', ...RATE], SUP));
    F.ok(old, ['answer', w, GO, '--in-words']);
    bind(T, { words: w });
    ok(plan(T, w, GO), `${q}: no later answer yet`);
    return w;
  };
  try {
    feature('cwd', [goal('Logs')]);
    // nearly the same as the door the ticket lists
    const T = ticket('cwd-01-logs', 'cwd', ['drop the log table for good']);
    const w = words(T, 'How should the log cleanup go?');
    const ud = first(ask([], 'Drop the log table for good?'));
    F.ok(old, ['answer', ud, 'No']);
    refused(plan(T, w, GO), new RegExp(`${ud} .*is a one-way door nearly the same as one of ${T}'s and was answered "No"`), 'an unscoped door like the listed one, answered No');
    // nearly the same as the ticket's own door question, answered before the words
    const T2 = ticket('cwd-02-metrics', 'cwd', ['the metrics store']);
    const own = first(ask(['--ticket', T2], 'Purge the metrics store every night?'));
    F.ok(old, ['answer', own, 'Yes']);
    const w2 = words(T2, 'How should the metrics cleanup go?');
    const ud2 = first(ask([], 'Purge the metrics store every night now?', '--new-because', 'the store is shared'));
    F.ok(old, ['answer', ud2, 'No']);
    refused(plan(T2, w2, GO), new RegExp(`${ud2} .*is a one-way door nearly the same as one of ${T2}'s and was answered "No"`), 'an unscoped door like the ticket\'s door question, answered No');
  } finally { F.done(); }
});
