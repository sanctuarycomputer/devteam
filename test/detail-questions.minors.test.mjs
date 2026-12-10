// Detail questions after PR #961 (its finals' minors): detail offers --no-change only where it is taken, each
// refusal names a way out that exists, a done-elsewhere close of named work and a revert on main leave the
// answer owed through a follow-up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { multiFixture } from './lib/kit.mjs';
import { kit, ready } from './lib/detail-round11.mjs';
import { seenIn } from './lib/detail-seen.mjs';

test('detail questions: --no-change offered only where taken, true refusals, done-elsewhere and revert exits', () => {
  const F = seenIn(multiFixture('detail-minors', { home: true }));
  try {
    const k = kit(F);
    const { owner, sup, dq, refused } = k;
    const OTHER = 'console-80-other';
    ready(F, OTHER);
    sup(['merge', OTHER]);
    const sha = F.g(['rev-parse', 'origin/trunk'], F.console);

    // the own ticket merged with Save, then the owner picks Store: --no-change is refused over the dropped pick,
    // so detail doesn't offer it
    const A = 'console-81-own';
    ready(F, A);
    const qA = k.saveStore(A);
    sup(['merge', A]);
    owner(['answer', qA, '--choice', 'Store']);
    refused(dq(qA, ['--no-change', '--reason', 'fine as it is']), /shipped "Save", and the owner's pick is "Store"/, 'nothing changed over the dropped pick');
    assert.doesNotMatch(dq(qA).out, /--no-change/, 'not offered where refused');
    // control: words beside no pick ("thanks!") after the merge: offered, and taken
    const qT = k.saveStore(A);
    owner(['answer', qT, 'thanks!']);
    assert.match(dq(qT).out, /--no-change --reason/, 'offered where taken');
    sup(['detail', qT, '--no-change', '--reason', 'a thank-you']);

    // each unsettled ticket names its own way out: the own ticket on its way merges; superseded with no record of
    // the supervisor's, there is nothing to correct
    const B = 'console-82-own';
    F.ticket(B);
    const qB = k.saveStore(B);
    owner(['answer', qB, 'thanks!']);
    const onWay = dq(qB, ['--no-change', '--reason', 'a thank-you']);
    refused(onWay, new RegExp(`what ships isn't settled: ${B} is on its way \\(once it merges, run detail ${qB} again\\)`), 'on its way');
    assert.doesNotMatch(onWay.err, /correct/, 'no record to correct');
    sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: OTHER })]);
    const gone = dq(qB, ['--no-change', '--reason', 'a thank-you']);
    refused(gone, new RegExp(`${B} was superseded, and a ticket set could bring it back\\. Nothing waits on it\\. Or name the ticket that applies their answer now \\(--follow-up <ticket-id>\\)`), 'superseded, no record');
    assert.doesNotMatch(gone.err, /correct|once it merges/, 'no exit that does not exist');
    // superseded with the supervisor's live record: correcting that record is named
    const C = 'console-83-own';
    F.ticket(C);
    const qC = k.saveStore(C);
    owner(['answer', qC, '--choice', 'Store']);
    const aC = sup(['detail', qC, '--applied-in', C]).trim();
    sup(['ticket', 'set', C, '--json', JSON.stringify({ superseded_by: OTHER })]);
    refused(dq(qC, ['--no-change', '--reason', 'fine']), new RegExp(`${C} was superseded, and a ticket set could bring it back with ${aC} saying it carries "Store" \\(correct ${aC} --retro`), 'superseded with a record');

    // done elsewhere on named work: refused, naming the follow-up that comes after; once the record is corrected
    // the close is taken, the answer is owed, --no-change isn't offered and "record it again" isn't said of
    // merged work; a follow-up is taken
    const D = 'console-84-own';
    ready(F, D);
    const qD = k.saveStore(D);
    owner(['answer', qD, '--choice', 'Store']);
    const aD = sup(['detail', qD, '--applied-in', D]).trim();
    refused(k.at(0, ['ticket', 'done-elsewhere', D, '--commit', sha, '--reason', 'done in other work'], { DEVTEAM_ROLE: 'supervisor' }), /correct the record first \(correct <act> --retro --reason "…"\): their answer is then owed until a follow-up ticket carries it \(detail <qid> --follow-up <ticket-id>\)/, 'done elsewhere on named work');
    sup(['correct', aD, '--retro', '--reason', 'built elsewhere']);
    sup(['ticket', 'done-elsewhere', D, '--commit', sha, '--reason', 'done in other work']);
    const dD = dq(qD).out;
    assert.match(dD, new RegExp(`${D} carries nothing \\(${aD} was corrected\\): merged`), dD);
    assert.doesNotMatch(dD, /record it again|--no-change/, dD);
    const FD = 'console-85-fu';
    F.ticket(FD);
    sup(['send', FD, 'the owner picked Store']);
    sup(['detail', qD, '--follow-up', FD]);
    assert.equal(k.outcome(qD).state, 'pending');

    // a revert on main isn't seen: the answer stays settled; correcting the reverted work's record makes it owed,
    // and a follow-up is taken (supervisor.md §6)
    const E = 'console-86-own';
    ready(F, E);
    const qE = k.saveStore(E);
    owner(['answer', qE, '--choice', 'Store']);
    const aE = sup(['detail', qE, '--applied-in', E]).trim();
    sup(['merge', E]);
    F.g(['pull', '-q', 'origin', 'trunk'], F.console);
    F.g(['revert', '--no-edit', '-m', '1', 'HEAD'], F.console);
    F.g(['push', '-q', 'origin', 'HEAD:trunk'], F.console);
    assert.equal(k.outcome(qE).state, 'logged', 'a revert is not seen');
    sup(['correct', aE, '--retro', '--reason', 'reverted on main']);
    assert.equal(k.outcome(qE).state, 'follow-up');
    const FE = 'console-87-fu';
    F.ticket(FE);
    sup(['send', FE, 'the owner picked Store']);
    sup(['detail', qE, '--follow-up', FE]);
  } finally { F.done(); }
});
