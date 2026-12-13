// Which owner words can be carried out (act --carries), by their shape alone (authority final, round 3,
// R2, M1, M2; devteam-dev review 2, findings 1 and 2): a sentence that refuses or puts off anywhere in it
// says no way to build, and a quote of part of their words never leaves out a sentence that declines,
// puts off or limits the rest. A line break ends a sentence. See door-carries.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstId, RATE, SUP } from './lib/answer-words-fixture.mjs';
import { doorFixture, PART, WORDS, YN } from './lib/door-fixture.mjs';

const REFUSALS = ['We are not doing this.', "No, I don't want this at all.", 'Absolutely not, this is too risky for us.', 'This should not ship.', 'Under no circumstances should we do this.', 'I said no. Leave the sensors to me.', "Don't, under any circumstances, ship this.", 'Not yet, we will revisit this next quarter.', "Let's wait until next quarter before doing any of this.", "I'd rather we didn't do this at all.", 'Not yet. We can look at this again after the launch.'];
// distinct questions, one per door, so ask's re-ask check never takes one for another
const QS = ['Are payroll exports signed with the new key from the first run?', 'Do archived projects lose their public share links?', 'Is the marketing site moved off the old CMS in one weekend?', 'Will trial accounts lose access to the API after fourteen days?', 'Does the mobile app stop supporting the oldest OS version?', 'Are inbound emails parsed by the new pipeline only?', 'Is the audit trail trimmed to two years of history?', 'Do team invites require a verified domain from now on?', 'Will the CSV importer reject files with unknown columns?', 'Does the reporting warehouse drop the legacy events table?', 'Is the referral program closed to new sign-ups?', 'Does the status page move to the new provider?', 'Are free-plan workspaces limited to three members?', 'Will the public roadmap be taken down?', 'Do support tickets close themselves after a week of silence?', 'Is the beta channel merged into the stable one?', 'Are old API tokens revoked at the next rotation?', 'Does the onboarding tour become mandatory for admins?'];

test('words that refuse or put off are never carried; a part never hides what declines or limits', () => {
  const { F, old, ticket, bind, plan, refused } = doorFixture('door-carries-words');
  const REC = 'Yes: only my marked sensors count';
  let n = 0;
  // a ticket whose door the owner answered No with these words
  const door = (said) => {
    const T = ticket(`api-${String(n + 1).padStart(2, '0')}-words`);
    const q = firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', T, '--question', QS[n++], '--choices', YN, '--recommendation', REC, ...RATE], SUP));
    F.ok(old, ['answer', q, said, '--choice', 'No']);
    return { T, q };
  };
  const carry = ({ T, q }, quote) => { bind(T, { plan: [q, quote], review: [q, quote] }); return plan(T, q, '--carries', quote); };
  try {
    // R2: each refusal or deferral, whole: no carry offered, and none taken
    for (const said of REFUSALS) {
      const d = door(said);
      const r = plan(d.T, d.q);
      refused(r, /Its ways on: \(b\) re-plan/, `"${said}": the re-plan`);
      assert.doesNotMatch(r.err, /\(a\) carry/, `"${said}": no carry offered`);
      refused(carry(d, said), /says no way to build/, `"${said}": never carried`);
    }
    // the real case still carries, whole, through its sentence that says how
    const real = door(WORDS);
    assert.match(plan(real.T, real.q).err, /Its ways on: \(a\) carry out their words/, 'the real case is offered the carry');
    // M1: its part that leaves out the "Don't…" sentence is refused; all of it carries
    refused(carry(real, PART), /leaves out "Don't make it so only my marked sensors count"/, 'M1: a part hiding the declining sentence');
    const ok = carry(real, WORDS);
    assert.equal(ok.status, 0, `the real case, whole: ${ok.err}`);
    // M1: a part that leaves out a deferral, or a sentence that limits it
    const ny = door('Not yet. Build the detector in staging first.');
    refused(carry(ny, 'Build the detector in staging first.'), /leaves out "Not yet"/, 'M1: "Not yet." left out');
    const lim = door('Detect the sensors yourself in staging. Never touch production sensors.');
    refused(carry(lim, 'Detect the sensors yourself in staging.'), /leaves out "Never touch production sensors"/, 'M1: the limit left out');
    const only = door('Detect the sensors yourself. Only in staging.');
    refused(carry(only, 'Detect the sensors yourself.'), /leaves out "Only in staging"/, 'M1: a sentence that limits the rest, left out');
    const limOk = carry(lim, 'Detect the sensors yourself in staging. Never touch production sensors.');
    assert.equal(limOk.status, 0, `all their words: ${limOk.err}`);
    // M2: a line break ends a sentence, before the words are read flat
    const nl = door('Detect the sensors yourself in staging\nKeep the shift click so I can tweak them');
    const nlOk = carry(nl, 'Detect the sensors yourself in staging');
    assert.equal(nlOk.status, 0, `M2: a line is a whole sentence: ${nlOk.err}`);
    const nlNo = door('Detect the sensors yourself in staging\nNever on production');
    refused(carry(nlNo, 'Detect the sensors yourself in staging'), /leaves out "Never on production"/, 'M2: a limit on its own line');
    const lc = F.run(old, ['log-check']);
    assert.doesNotMatch(`${lc.out}\n${lc.err}`, /carries/, 'the carried acts pass log-check');
  } finally { F.done(); }
});
