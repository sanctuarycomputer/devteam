// Detail questions, PR #961 round 28 (finals AU and AV at 39ab6ec6):
// - AU-F1: "nothing changed" keeps which named tickets had landed, each at its commit; a ticket that lands after
//   it, or at another commit, is newer than it. It is refused while a named ticket is superseded (revivable).
// - AV1: a ticket a record names can't be closed done elsewhere until the record is corrected.
// - AV2: what the own ticket is being built with is what the record naming it states, in detail, the finding
//   and the card's data alike.
// - AV3: only the supervisor's own message tells a worker; one from another session doesn't.
// - Minors: a pick with words that start with it isn't repeated; thread resolve names only questions still in
//   the Inbox.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { multiFixture } from './lib/kit.mjs';
import { kit, ready, DAY, HOUR } from './lib/detail-round11.mjs';
import { seenIn } from './lib/detail-seen.mjs';

test('detail questions, round 28: landed snapshot, done-elsewhere on named work, built-with from the record, tells', () => {
  const F = seenIn(multiFixture('detail-round28', { home: true }));
  try {
    const k = kit(F);
    const { owner, sup, dq, refused } = k;
    const OTHER = 'console-80-other';
    ready(F, OTHER);
    sup(['merge', OTHER]);
    const sha = F.g(['rev-parse', 'origin/trunk'], F.console);

    // AU-F1 (revivable): the own ticket superseded: "nothing changed" is refused, and detail doesn't offer it
    const OWN_A = 'console-81-own';
    F.ticket(OWN_A);
    const qA = k.saveStore(OWN_A);
    owner(['answer', qA, 'thanks!']);
    sup(['ticket', 'set', OWN_A, '--json', JSON.stringify({ superseded_by: OTHER })]);
    refused(dq(qA, ['--no-change', '--reason', 'a thank-you']), new RegExp(`${OWN_A} was superseded, and a ticket set could bring it back\\. Nothing waits`), 'superseded: revivable');
    assert.doesNotMatch(dq(qA).out, /--no-change/);

    // AU-F1 (snapshot): closed done elsewhere at OTHER's commit, "nothing changed" sees it landed there; reopened
    // and merged at its own commit, it is newer than the record: owed again
    const OWN_B = 'console-82-own';
    ready(F, OWN_B);
    const qB = k.saveStore(OWN_B);
    owner(['answer', qB, 'thanks!']);
    sup(['ticket', 'done-elsewhere', OWN_B, '--commit', sha, '--reason', `${OTHER} built it`]);
    sup(['detail', qB, '--no-change', '--reason', 'a thank-you']);
    assert.equal(k.outcome(qB).state, 'logged');
    sup(['ticket', 'set', OWN_B, '--json', JSON.stringify({ done_elsewhere: null })]);
    sup(['merge', OWN_B]);
    const oB = k.outcome(qB);
    assert.equal(oB.state, 'follow-up', `landed at another commit after the record: ${JSON.stringify(oB)}`);
    assert.deepEqual(oB.shipped, { name: OWN_B, pick: 'Save', state: 'landed' });
    assert.equal(k.fu(qB)?.severity, 'medium');

    // AV1: a ticket a record names can't be closed done elsewhere; once the record is corrected, it can, and
    // nothing counts as shipping the owner's Store
    const OWN_C = 'console-83-own';
    ready(F, OWN_C);
    const qC = k.saveStore(OWN_C);
    owner(['answer', qC, '--choice', 'Store']);
    sup(['send', OWN_C, 'the owner picked Store']);
    const aC = sup(['detail', qC, '--applied-in', OWN_C]).trim();
    refused(k.at(0, ['ticket', 'done-elsewhere', OWN_C, '--commit', sha, '--reason', 'done in other work'], { DEVTEAM_ROLE: 'supervisor' }), new RegExp(`${OWN_C} is named by ${aC} \\(${qC}\\)[\\s\\S]*correct the record first`), 'named work: no done-elsewhere');
    sup(['correct', aC, '--retro', '--reason', 'it was built elsewhere, without Store']);
    sup(['ticket', 'done-elsewhere', OWN_C, '--commit', sha, '--reason', 'done in other work']);
    const oC = k.outcome(qC);
    assert.equal(oC.state, 'follow-up', JSON.stringify(oC));
    assert.deepEqual(oC.shipped, { name: OWN_C, pick: null, state: 'landed' });

    // AV2: Store recorded in the own ticket, then the owner re-picks Save: it is being built with Store, as its
    // record states, in detail, the finding and the card's data
    const OWN_D = 'console-84-own';
    F.ticket(OWN_D);
    const qD = k.saveStore(OWN_D);
    owner(['answer', qD, '--choice', 'Store']);
    sup(['send', OWN_D, 'the owner picked Store']);
    sup(['detail', qD, '--applied-in', OWN_D]);
    owner(['answer', qD, '--choice', 'Save']);
    const oD = k.outcome(qD);
    assert.equal(oD.state, 'apply-in-ticket');
    assert.deepEqual(oD.building, { name: OWN_D, pick: 'Store' });
    assert.match(dq(qD).out, new RegExp(`^\\S+ {2}\\[apply-in-ticket\\] {2}${OWN_D} is being built with "Store"`));
    assert.match(k.fu(qD).detail, new RegExp(`${OWN_D} is being built with "Store"`));

    // AV3: a message to the worker from another session (here another ticket's worker) is no tell
    const OWN_E = 'console-85-own';
    F.ticket(OWN_E);
    const FE = 'console-86-fu';
    F.ticket(FE);
    const qE = k.saveStore(OWN_E);
    owner(['answer', qE, '--choice', 'Store']);
    // (a follow-up: the fixture tells an --applied-in ticket by itself)
    const other = F.runIn(F.old, ['send', FE, 'the owner picked Store, I hear'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: OWN_D });
    assert.equal(other.status, 0, other.err);
    refused(dq(qE, ['--follow-up', FE]), new RegExp(`was added before this answer[\\s\\S]*send ${FE}`), 'another session\'s message is no tell');
    sup(['send', FE, 'the owner picked Store']);
    sup(['detail', qE, '--follow-up', FE]);

    // a pick with words that start with it is quoted once
    const qF = k.saveStore(OWN_D);
    owner(['answer', qF, 'Store, and make it bold', '--choice', 'Store']);
    const dF = dq(qF).out;
    assert.match(dF, /the owner's answer now: "Store, and make it bold" \(their pick "Store"\)/, dF);
    assert.doesNotMatch(dF, /Store — Store/);

    // thread resolve names only questions still in the Inbox: a detail question closed unanswered has left it
    const thread = (title) => owner(['thread', 'new', title]).split('\n')[0].trim();
    const ask = (t, n) => sup(['thread', 'ask', t, '--detail', '--ticket', OTHER, '--question', `Should label ${n} read "Save"?`, '--recommendation', 'Save', '--options', 'Save', 'Store', '--stake', '1', '--urgency', '1']).match(/q-\S+/)[0];
    const T1 = thread('Labels, now');
    const q1 = ask(T1, 1);
    assert.match(owner(['thread', 'resolve', T1, '--outcome', 'done']), new RegExp(`still open in the Inbox: ${q1}`), 'control: open, in the Inbox');
    const T2 = thread('Labels, later');
    const q2 = ask(T2, 2);
    const late = k.at(DAY + HOUR, ['thread', 'resolve', T2, '--outcome', 'done'], {});
    assert.equal(late.status, 0, late.err);
    assert.doesNotMatch(late.out, new RegExp(`still open in the Inbox[^\\n]*${q2}`), late.out);
  } finally { F.done(); }
});
