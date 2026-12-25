// Detail questions after PR #961 (its finals' minors): detail offers --no-change only where it is taken, each
// refusal names a way out that exists, a done-elsewhere close of named work and a revert on main leave the
// answer owed through a follow-up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { multiFixture } from './lib/kit.mjs';
import { kit, ready } from './lib/detail-round11.mjs';
import { seenIn } from './lib/detail-seen.mjs';
import { cliRead } from './lib/cli-source.mjs';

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

    // done elsewhere on named work (rounds 2 to 4): the refusal shows what detail would offer once the ticket is
    // closed, from detail's own generator. closeChecked refuses the close, corrects the record, closes it, and
    // then checks that detail offers exactly those commands and that each is taken, every one from the same state
    // (the log is put back between them).
    const logDir = path.join(F.old, 'docs/devteam/run/log');
    const snap = () => new Map(fs.readdirSync(logDir).map((f) => [f, cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8')]));
    const restore = (m) => { for (const f of fs.readdirSync(logDir)) if (!m.has(f)) fs.rmSync(path.join(logDir, f)); for (const [f, c] of m) fs.writeFileSync(path.join(logDir, f), c); };
    const cmdsIn = (text, q) => text.split('\n').filter((l) => l.startsWith(`  detail ${q} `)).map((l) => l.trim());
    let fresh = 200;
    const closeChecked = (t, q, act) => {
      const r = k.at(0, ['ticket', 'done-elsewhere', t, '--commit', sha, '--reason', 'done in other work'], { DEVTEAM_ROLE: 'supervisor' });
      refused(r, new RegExp(`${t} is named by ${act} \\(${q}\\)[\\s\\S]*correct ${act} --retro --reason "…"\\)\\. Once it is closed, detail would offer:\\n`), 'done elsewhere on named work');
      const offered = cmdsIn(r.err, q);
      sup(['correct', act, '--retro', '--reason', 'built elsewhere']);
      sup(['ticket', 'done-elsewhere', t, '--commit', sha, '--reason', 'done in other work']);
      const view = dq(q).out;
      assert.deepEqual(cmdsIn(view, q), offered, `what the refusal offered is what detail offers after the close:\n${r.err}\n${view}`);
      const FT = `console-${fresh++}-fresh`;
      F.ticket(FT);
      const m = snap();
      for (const c of offered) {
        const how = c.split(' ')[2];
        const args = how === '--no-change' ? ['--no-change', '--reason', 'a test reason'] : how === '--follow-up' ? ['--follow-up', FT] : [how, c.split(' ')[3]];
        const rr = dq(q, args);
        assert.equal(rr.status, 0, `offered, so taken: ${c}: ${rr.err}`);
        restore(m);
      }
      return { err: r.err, offered, view };
    };
    const DE = (q, offered) => offered.map((x) => x.replace(`detail ${q} `, ''));

    // a pick: once closed, only a follow-up carries it ("record it again" isn't said of merged work)
    const D = 'console-84-own';
    ready(F, D);
    const qD = k.saveStore(D);
    owner(['answer', qD, '--choice', 'Store']);
    const aD = sup(['detail', qD, '--applied-in', D]).trim();
    const cD = closeChecked(D, qD, aD);
    assert.deepEqual(DE(qD, cD.offered), ['--follow-up <ticket-id>']);
    assert.match(cD.view, new RegExp(`${D} carries nothing \\(${aD} was corrected\\): merged`), cD.view);
    assert.doesNotMatch(cD.view, /record it again/, cD.view);

    // words with no pick: a follow-up, or --no-change
    const W = 'console-88-own';
    ready(F, W);
    const qW = k.saveStore(W);
    owner(['answer', qW, 'thanks, looks good']);
    const aW = sup(['detail', qW, '--applied-in', W, '--pick', 'Save']).trim();
    assert.deepEqual(DE(qW, closeChecked(W, qW, aW).offered), ['--follow-up <ticket-id>', '--no-change --reason "<why nothing needs to change>"']);

    // another record still carries the answer after the close: merged (nothing owed), or on its way
    const L = 'console-94-own';
    ready(F, L);
    const qL = k.saveStore(L);
    owner(['answer', qL, '--choice', 'Store']);
    const aL = sup(['detail', qL, '--applied-in', L]).trim();
    const L2 = 'console-95-fu';
    ready(F, L2);
    sup(['send', L2, 'the owner picked Store']);
    sup(['detail', qL, '--follow-up', L2]);
    sup(['merge', L2]);
    const cL = closeChecked(L, qL, aL);
    assert.deepEqual(cL.offered, []);
    assert.match(cL.err, new RegExp(`${qL}: Nothing owed\\.$`), cL.err);
    assert.equal(k.outcome(qL).state, 'logged');
    const P = 'console-96-own';
    ready(F, P);
    const qP2 = k.saveStore(P);
    owner(['answer', qP2, '--choice', 'Store']);
    const aP2 = sup(['detail', qP2, '--applied-in', P]).trim();
    const P2 = 'console-97-fu';
    F.ticket(P2);
    sup(['send', P2, 'the owner picked Store']);
    sup(['detail', qP2, '--follow-up', P2]);
    const cP = closeChecked(P, qP2, aP2);
    assert.deepEqual(cP.offered, []);
    assert.match(cP.err, new RegExp(`${qP2}: ${P2} applies it, and the finding goes once it merges\\.$`), cP.err);
    assert.equal(k.outcome(qP2).state, 'pending');

    // BX-F1: words, the own ticket superseded with no record, a follow-up closed: the own ticket could come back,
    // so --no-change is not offered
    const X = 'console-98-own';
    F.ticket(X);
    const qX = k.saveStore(X);
    owner(['answer', qX, 'thanks, fine']);
    sup(['ticket', 'set', X, '--json', JSON.stringify({ superseded_by: OTHER })]);
    const XF = 'console-99-fu';
    ready(F, XF);
    const aX = sup(['detail', qX, '--follow-up', XF]).trim();
    assert.deepEqual(DE(qX, closeChecked(XF, qX, aX).offered), ['--follow-up <ticket-id>']);

    // BX-F2: a follow-up closed while the own ticket is on its way: --applied-in the own ticket is offered
    const Y = 'console-100-own';
    F.ticket(Y);
    const qY = k.saveStore(Y);
    owner(['answer', qY, '--choice', 'Store']);
    const YF = 'console-101-fu';
    ready(F, YF);
    const aY = sup(['detail', qY, '--follow-up', YF]).trim();
    assert.deepEqual(DE(qY, closeChecked(YF, qY, aY).offered), [`--applied-in ${Y}`, '--follow-up <ticket-id>']);

    // final F2 (the reviewer's case): pick, follow-up, its record corrected, then applied in the own ticket and
    // merged: nothing is owed, so "record it again" isn't said of the corrected follow-up; while the answer was
    // owed, it was
    const R = 'console-89-own';
    ready(F, R);
    const qR = k.saveStore(R);
    owner(['answer', qR, '--choice', 'Store']);
    const FR = 'console-90-fu';
    F.ticket(FR);
    sup(['send', FR, 'the owner picked Store']);
    const aR = sup(['detail', qR, '--follow-up', FR]).trim();
    sup(['correct', aR, '--retro', '--reason', 'the wrong ticket']);
    assert.match(dq(qR).out, new RegExp(`${FR} carries nothing \\(${aR} was corrected; record it again\\): on its way`), 'owed: a record is taken');
    sup(['detail', qR, '--applied-in', R]);
    sup(['merge', R]);
    assert.equal(k.outcome(qR).state, 'logged');
    const dR = dq(qR).out;
    assert.match(dR, new RegExp(`${FR} carries nothing \\(${aR} was corrected\\): on its way`), dR);
    assert.doesNotMatch(dR, /record it again/, dR);
    // a corrected follow-up on a parked goal: no record is taken, so none is suggested; the own ticket on a parked
    // goal "may not merge while the goal stays parked"
    const PF = 'console-91-parked-fu';
    const G = k.parkable('Later', 'later', PF);
    const PO = 'console-92-parked-own';
    sup(['ticket', 'add', PO, '--json', JSON.stringify({ title: PO, feature: 'later', component: 'console', kind: 'build', size: 'S', risk: 'normal', serves: ['LATER-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
    const T = 'console-93-own';
    F.ticket(T);
    const qP = k.saveStore(T);
    owner(['answer', qP, '--choice', 'Store']);
    sup(['send', PF, 'the owner picked Store']);
    const aP = sup(['detail', qP, '--follow-up', PF]).trim();
    sup(['correct', aP, '--retro', '--reason', 'the wrong ticket']);
    const qO = k.saveStore(PO);
    owner(['answer', qO, 'thanks!']);
    owner(['goal', 'hold', G, 'park', '--owner']);
    const dP = dq(qP).out;
    assert.match(dP, new RegExp(`${PF} carries nothing \\(${aP} was corrected\\): on its way \\(its goal is parked\\)`), dP);
    refused(dq(qO, ['--no-change', '--reason', 'a thank-you']), new RegExp(`${PO} is on its way, but its goal is parked, so it may not merge while the goal stays parked`), 'parked own ticket');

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
