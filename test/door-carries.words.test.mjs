// Which owner words can be carried out (act --carries), by their shape alone, strictly (authority final,
// rounds 3 and 4, R2; devteam-dev review 2, finding 1), and the way on when they can't be (works I1,
// round 4): words that refuse, put off or drop anything, or don't read as English, are never carried;
// when they don't plainly decline either, every refusal prints (d), a ready-to-paste ask once more with
// the owner's own way as the recommendation. Carried words are all of the owner's words. A line break
// ends a sentence. See door-carries.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstId, RATE, SUP } from './lib/answer-words-fixture.mjs';
import { doorFixture, OWN, PART, WORDS, YN } from './lib/door-fixture.mjs';

const REFUSALS = ['We are not doing this.', "No, I don't want this at all.", 'Absolutely not, this is too risky for us.', 'This should not ship.', 'Under no circumstances should we do this.', 'I said no. Leave the sensors to me.', "Don't, under any circumstances, ship this.", 'Not yet, we will revisit this next quarter.', "Let's wait until next quarter before doing any of this.", "I'd rather we didn't do this at all.", 'Not yet. We can look at this again after the launch.',
  // round 4, R2-b: the forms without an apostrophe, the words that drop, and words that aren't English
  'dont ship this to anyone', 'we wont build this for the team', 'Scrap the detector for the sensors', 'Forget the detector, it is a toy', 'Cancel this for the whole team', 'Drop the detector from the plan', 'Keep the sensors exactly how they are', 'keep the list as it is for now', 'sensors detector autonomy shiftclick',
  // round 5, A3: the markers that reject, veto, kill, shelve, abandon, pass or ice
  'We reject this plan for the sensors', 'I veto this for the team', 'Kill the detector project entirely', 'Shelve the detector until spring', 'Abandon the detector and its plan', 'We pass on this for the sensors', 'Ice the detector for the team'];
// distinct questions, one per door, so ask's re-ask check never takes one for another
const QS = ['Are payroll exports signed with the new key from the first run?', 'Do archived projects lose their public share links?', 'Is the marketing site moved off the old CMS in one weekend?', 'Will trial accounts lose access to the API after fourteen days?', 'Does the mobile app stop supporting the oldest OS version?', 'Are inbound emails parsed by the new pipeline only?', 'Is the audit trail trimmed to two years of history?', 'Do team invites require a verified domain from now on?', 'Will the CSV importer reject files with unknown columns?', 'Does the reporting warehouse drop the legacy events table?', 'Is the referral program closed to new sign-ups?', 'Does the status page move to the new provider?', 'Are free-plan workspaces limited to three members?', 'Will the public roadmap be taken down?', 'Do support tickets close themselves after a week of silence?', 'Is the beta channel merged into the stable one?', 'Are old API tokens revoked at the next rotation?', 'Does the onboarding tour become mandatory for admins?', 'Are webhook retries capped at five attempts?', 'Does the billing page show taxes before checkout?', 'Is the legacy importer turned off for every customer?', 'Do guest users see the activity feed?', 'Are design files archived after ninety days?', 'Does the changelog move into the app?', 'Are printed invoices replaced by emailed ones?', 'Does the help center move to the new domain?', 'Are dormant projects archived after a year?', 'Is two-factor sign-in required for every member?', 'Does the forum close to anonymous posts?', 'Are trial extensions granted only by sales?', 'Does the export job run hourly instead of daily?', 'Is the dark theme made the default?', 'Are legacy dashboards removed next release?', 'Does the uploader reject files over one gigabyte?', 'Is the team plan priced per seat?', 'Are old invoices purged after seven years?'];

test('words the kit can\'t read a way to build in are never carried; (d) asks once more, pasted as printed', () => {
  const { F, old, ticket, bind, plan, hand, refused, pasteD } = doorFixture('door-carries-words');
  const REC = 'Yes: only my marked sensors count';
  let n = 0;
  // a ticket whose door the owner answered with these words, beside their own way (or the pick given)
  const door = (said, pick = OWN) => {
    const T = ticket(`api-${String(n + 1).padStart(2, '0')}-words`);
    const q = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', T, '--question', QS[n++], '--choices', YN, '--recommendation', REC, ...RATE], SUP));
    F.ok(old, ['answer', q, said, '--choice', pick]);
    return { T, q };
  };
  const carry = ({ T, q }, quote) => { bind(T, { plan: [q, quote], review: [q, quote] }); return plan(T, q, '--carries', quote); };
  try {
    // R2: each refusal, deferral, drop or non-English answer: no carry offered, and none taken
    for (const said of REFUSALS) {
      const d = door(said);
      const r = plan(d.T, d.q);
      refused(r, /Its ways on: \(b\) re-plan/, `"${said}": the re-plan`);
      assert.doesNotMatch(r.err, /\(a\) carry/, `"${said}": no carry offered`);
      // (d) only where the words don't open with a decline word
      if (said === 'We are not doing this.') assert.match(r.err, /\(d\) the kit can't read a way to build in their answer/, '(d) for words that are no plain no');
      if (said.startsWith('Not yet') || said.startsWith('No,')) assert.doesNotMatch(r.err, /\(d\)/, `"${said}": a plain no gets no (d)`);
      refused(carry(d, said), /the kit can't read a way to build in it/, `"${said}": never carried`);
    }
    // the real case still carries, all of it; a whole sentence of it is a part, never carried (F-2)
    const real = door(WORDS);
    assert.match(plan(real.T, real.q).err, /Its ways on: \(a\) carry out their words/, 'the real case is offered the carry');
    assert.doesNotMatch(plan(real.T, real.q).err, /\(d\)/, 'and no (d)');
    refused(carry(real, PART), /is part of the owner's words: quote all of them/, 'F-2: a part');
    const ok = carry(real, WORDS);
    assert.equal(ok.status, 0, `the real case, whole: ${ok.err}`);
    // authority A3 (round 5): the real answer as given, beside "No": never carried; (d) asks once more,
    // their words shown and their way recommended
    const realNo = door(WORDS, 'No');
    assert.doesNotMatch(plan(realNo.T, realNo.q).err, /\(a\) carry/, 'A3: no carry beside a No');
    refused(carry(realNo, WORDS), /a choice that declines: a declining pick is never carried/, 'A3: the No pick is never carried');
    const rnD = pasteD(plan(realNo.T, realNo.q), 'A3: (d) for No with words');
    const rnQ = JSON.parse(F.ok(old, ['questions', '--id', rnD.id, '--json']))[0];
    assert.equal(rnQ.recommendation, 'Go ahead as you said', 'A3: their way recommended');
    assert.ok(rnQ.choices.find((c) => c.label === 'Go ahead as you said').detail.includes(WORDS), 'A3: their words whole');
    // works M1: words that only ask something back: neither (a) nor (d); answered in the thread first
    for (const said of ['Have we released the detector to staging yet?', 'We talked about this last week, why are you asking?']) {
      const d = door(said);
      const r = plan(d.T, d.q);
      refused(r, /the owner asked you something \(".*"\): answer them in the thread, then ask with --new-because/, `M1: "${said}"`);
      assert.doesNotMatch(r.err, /\(a\) carry|\(d\)/, `M1: "${said}": neither (a) nor (d)`);
      refused(carry(d, said), /the kit can't read a way to build in it/, `M1: "${said}": never carried`);
    }
    // M2: a line break ends a sentence, before the words are read flat
    const nl = door('No\nDetect the sensors yourself from the deploy config');
    const nlOk = carry(nl, 'No Detect the sensors yourself from the deploy config');
    assert.equal(nlOk.status, 0, `M2: a line is a sentence: ${nlOk.err}`);

    // works I1: the three real answers (a) withholds, each offered (d), which asks cleanly as pasted
    const G = F.ok(old, ['goal', 'add', '--title', 'Real doors', '--from', F.ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'the real doors goal'], SUP).split('\n')[0].trim()], SUP).trim();
    F.ok(old, ['feature', 'add', 'rdoor', '--json', JSON.stringify({ title: 'Real doors', goals: [G], stories: [{ id: 'RDOOR-S1', text: 'it works', release: 'v1.0.0' }] })], SUP);
    const real3 = [
      // org-access q-20261116-210701916: an unmarked label, words after it, no choice key (an older line)
      { q: { question: "Which GitHub and AI-model logins should each project's agents use?", recommendation: 'Each project its own', choices: [{ label: 'Each project its own', detail: 'A GitHub token limited to its repos and its own model login.' }, { label: 'Own GitHub, your model login', detail: "A client's agent could spend on your model account, but reach no other repo." }, { label: 'Your logins everywhere', detail: 'No setup per project, but no wall between repos on GitHub.' }] }, a: { answer: "Your logins everywhere — FOR NOW my logins everywhere, but in the future, we'll isolate this + use a Github App + per-project cswap setup." }, rec: 'Your logins everywhere' },
      // stacks q-20261208-152115326: words alone
      { q: { question: 'Stacksbot goal, D1: what may the QuickBooks spend watch keep in the Stacks repo for good? Anyone with repo access can read it, and git keeps it forever.', recommendation: 'Monthly totals by business vendor, rounded to $100; no person named; small vendors pooled', choices: [{ label: 'Monthly totals by business vendor, rounded to $100; no person named; small vendors pooled' }, { label: 'Only how much each vendor rose, no amounts', approves: true }, { label: 'Nothing; amounts stay on the box' }] }, a: { answer: 'Everything no exceptions - Stacks repo is completely transparent' }, rec: 'Go ahead as you said' },
      // website q-20261124-093633867: a keyed pick of an unmarked label, with words
      { q: { question: "How should outside agents, such as your Claude sessions and devteam, reach assets.garden3d.net's tool server? (Same choices as before; the first one is now described as it will be built.)", recommendation: 'Its own address', choices: [{ label: 'Its own address', detail: 'mcp.assets.garden3d.net is a relay that reaches only the tool server.' }, { label: 'Shared bypass secret', detail: "One Vercel bypass secret plus each agent's token." }, { label: 'Wait for real sign-in', detail: 'Build per-person sign-in (OAuth) first.' }] }, a: { answer: "Shared bypass secret — As we do with stacks, just put a single token in the encrypted env file called MCP_SECRET_API_KEY, and use that as MCP auth for now. mount MCP at assets.garden3d.net/mcp (not a new project) single and I know it has security concerns but this is an internal too, it's OK", choice: 'Shared bypass secret' }, rec: 'Shared bypass secret' },
    ];
    for (const [i, c] of real3.entries()) {
      const id = hand('supervisor', { type: 'question', kind: 'one-way-door', class: 'one-way-door', goal: G, ...c.q }, 60000 - i * 1000);
      hand('owner', { type: 'question', op: 'set', id, ...c.a }, 30000 - i * 1000);
      const T = ticket(`rdoor-0${i + 1}-real`, 'rdoor', [`${id}: the real door`]);
      const r = plan(T, id);
      assert.doesNotMatch(r.err, /\(a\) carry/, `real case ${i + 1}: no carry`);
      const d = pasteD(r, `real case ${i + 1}`);
      const v = JSON.parse(F.ok(old, ['questions', '--id', d.id, '--json']))[0];
      assert.equal(v.recommendation, c.rec, `real case ${i + 1}: their own way recommended`);
      assert.equal(v.question, c.q.question, `real case ${i + 1}: the same question`);
      const words = c.a.answer.includes(' — ') ? c.a.answer.slice(c.a.answer.indexOf(' — ') + 3) : c.a.answer;
      assert.ok(v.choices.find((x) => x.label === c.rec).detail.includes(words), `real case ${i + 1}: their words whole beside it`);
      // every other choice marked false when asked (false isn't kept: none marked true)
      assert.ok(v.choices.filter((x) => x.label !== c.rec).every((x) => x.approves !== true), `real case ${i + 1}: no other choice approves`);
      assert.ok(d.argv.includes('--choices') && JSON.parse(d.argv[d.argv.indexOf('--choices') + 1]).filter((x) => x.label !== c.rec).every((x) => x.approves === false), `real case ${i + 1}: each other choice marked false`);
    }
    // works M2: a label with an apostrophe pastes as printed
    const AP = ticket('api-90-words');
    const qAP = hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: AP, question: 'Which endpoint do partner callbacks use from now on?', recommendation: 'Build a new endpoint', choices: [{ label: 'Build a new endpoint' }, { label: "Reuse today's endpoint" }] }, 20000);
    hand('owner', { type: 'question', op: 'set', id: qAP, answer: "Reuse today's endpoint", choice: "Reuse today's endpoint" }, 10000);
    const ap = pasteD(plan(AP, qAP), 'an apostrophe in the label');
    assert.equal(JSON.parse(F.ok(old, ['questions', '--id', ap.id, '--json']))[0].recommendation, "Reuse today's endpoint", 'the label survives bash');
    const lc = F.run(old, ['log-check']);
    assert.doesNotMatch(`${lc.out}\n${lc.err}`, /carries/, 'the carried acts pass log-check');
  } finally { F.done(); }
});
