// planner-asks-1, continued (split by review round, to keep each file well under run.mjs's 300 s watchdog): round 22,
// finals S and T at 9ce5123e. The chip stays on for a question back to the planner, an aside or an instruction, so a
// turn sent with it is the owner's words, not their answer: the question stays theirs (counted, with its countdown)
// until the supervisor records the turn or marks it read (answer --not-answer), and no default passes it meanwhile.
// The fixture is test/lib/planner-asks-fixture.mjs. Run with TMUX unset (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEAT, P, PLANNER, fixture } from './lib/planner-asks-fixture.mjs';

const planRef = `planner:${FEAT}`;
const ago = (ms) => new Date(Date.now() - ms).toISOString();

function r22Fixture(t, name) {
  const F = fixture(name);
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const view = (q) => JSON.parse(F.owner(['questions', '--id', q, '--json']))[0];
  const fails = (args, re, what = args.join(' '), env = F.SUP) => { const r = F.run(F.old, args, env); assert.notEqual(r.status, 0, what); if (re) assert.match(r.err, re, what); return r.err; };
  const findings = (kind) => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === kind);
  const inbox = () => JSON.parse(F.owner(['hello', '--json'])).inbox;
  const next = () => JSON.parse(F.owner(['next', '--json'])).owner?.id ?? null;
  const plannerSays = (T, words) => { const r = F.run(F.old, ['thread', 'reply', T, words, '--off-subject', 'answering their question back'], PLANNER); assert.equal(r.status, 0, r.err); };
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const sub = (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  return { F, ask, view, fails, findings, inbox, next, plannerSays, sub };
}

test("planner-asks-1 round 22 (finals S and T, F1): a follow-up or an instruction sent with the chip stays the owner's question; the supervisor marks it read (answer --not-answer); no default passes a pending turn", async (t) => {
  const { F, ask, view, fails, findings, inbox, next, plannerSays, sub } = r22Fixture(t, 'planner-asks-r22');

  await sub("S1 / T's B, a follow-up: pending, but still counted in hello and next; --defaulted refused with or without --seen-turn; the mark clears it, the finding and the old window; the default then never passes it; the answer after it is recorded", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const n0 = inbox();
    const q1 = ask('Monthly or yearly?');
    assert.equal(inbox(), n0 + 1);
    const U = F.say(T, 'What would yearly cost per seat?');
    assert.equal(F.lineOf(U).planner_named, q1, 'sent with the chip: bound to q1');
    assert.equal(view(q1).pending_turn?.id, U);
    assert.equal(inbox(), n0 + 1, "hello's Inbox still counts it: it isn't recorded as their answer");
    assert.equal(next(), q1, 'next still leads with it (MT2: the owner has a move on it)');
    assert.ok(Date.parse(view(q1).deadline) > Date.now(), 'its countdown is shown');
    plannerSays(T, 'About $8 a seat, billed yearly.');
    assert.equal(view(q1).pending_turn?.id, U, 'the planner replied; still pending');
    // its window long past: the default never passes a pending turn, --seen-turn or not
    F.seenAgo(q1, 2 * 86400000);
    fails(['answer', q1, '--defaulted'], new RegExp(`the owner wrote in ${T} \\(${U}\\) with ${q1}'s answering chip, and ${q1}'s answer hasn't been recorded from it \\(an instruction or a question recorded from a turn leaves it pending\\): .*mark it read: answer ${q1} --not-answer ${U} .*a default never passes it`));
    fails(['answer', q1, '--defaulted', '--seen-turn', U], new RegExp(`\\(${U}\\) with ${q1}'s answering chip, and ${q1}'s answer hasn't been recorded from it`));
    // the finding, past 10 minutes
    F.editLine(U, 'new', { at: ago(20 * 60000) });
    assert.deepEqual(findings('planner-answer-unrecorded').map((x) => x.subject), [q1]);
    // only the supervisor marks it read
    fails(['answer', q1, '--not-answer', U], /answer --not-answer: the supervisor does this/, 'the owner', {});
    assert.match(F.sup(['answer', q1, '--not-answer', U]), new RegExp(`marked ${U} read: not the owner's answer to ${q1}\\. ${q1} is theirs again in the Inbox, and its default waits a whole window from now`));
    assert.equal(F.lineOf(q1).not_answer, U, 'logged on the question (not_answer)');
    assert.equal(view(q1).pending_turn, undefined, 'nothing pending');
    assert.equal(findings('planner-answer-unrecorded').length, 0, 'the finding is gone');
    assert.deepEqual([view(q1).status, inbox(), next()], ['open', n0 + 1, q1], 'fully theirs');
    assert.ok(Date.parse(view(q1).deadline) > Date.now() + 3600000, 'a whole window again, from the mark');
    fails(['answer', q1, '--defaulted'], new RegExp(`${q1} is a planner's question first seen here .*: its default waits`));
    fails(['answer', q1, '--not-answer', U], new RegExp(`--not-answer ${U}: nothing the owner sent with ${q1}'s chip is pending`), 'twice');
    // the owner answers after it, with the chip: pending again, recorded from that turn
    const U2 = F.say(T, 'Yearly then');
    assert.equal(view(q1).pending_turn?.id, U2, 'a newer chip turn is pending again');
    // (the mark's window past too, backdated: only the pending turn holds it)
    F.editLine(q1, 'set', { at: ago(3 * 86400000) }, (x) => x.not_answer === U);
    F.seenAgo(q1, 3 * 86400000);
    fails(['answer', q1, '--defaulted'], new RegExp(`\\(${U2}\\) with ${q1}'s answering chip`));
    fails(['answer', q1, '--defaulted', '--seen-turn', U2], new RegExp(`\\(${U2}\\) with ${q1}'s answering chip`));
    assert.match(F.sup(['answer', q1, 'Yearly', '--from-turn', U2]), new RegExp(`answered ${q1}`));
    assert.deepEqual([view(q1).status, view(q1).pending_turn, inbox()], ['answered', undefined, n0]);
  });

  await sub("T's instruction case: two turns sent with the chip (an instruction, then a follow-up); the mark names the newest and clears both; the default then applies with no --seen-turn", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const U1 = F.say(T, 'Use Stripe for the billing page.');
    const U2 = F.say(T, 'And what does the competition charge?');
    assert.equal(view(q1).pending_turn?.id, U2, 'the newest');
    const d = JSON.parse(F.owner(['dashboard-data'])).questions.find((x) => x.id === q1);
    assert.deepEqual([d.status, d.pending_turn?.id], ['open', U2], 'dashboard-data: open, with their words');
    fails(['answer', q1, '--not-answer', U1], new RegExp(`--not-answer ${U1}: the owner's newest turn sent with ${q1}'s chip in ${T} is ${U2}; read that too`));
    fails(['answer', q1, '--not-answer', U2, '--defaulted'], /answer --not-answer marks the owner's turn read, not their answer: not with --defaulted/);
    fails(['answer', q1, '--not-answer', 'nope'], /usage: answer <qid> --not-answer <u-id>/);
    F.sup(['answer', q1, '--not-answer', U2]);
    assert.equal(view(q1).pending_turn, undefined, 'U1, older, is read too: never pending again');
    // the window past (the mark and first sight backdated): no pending, the read turns don't hold it
    F.editLine(q1, 'set', { at: ago(3 * 86400000) }, (x) => x.not_answer === U2);
    F.seenAgo(q1, 3 * 86400000);
    assert.match(F.sup(['answer', q1, '--defaulted']), new RegExp(`defaulted ${q1}`));
  });

  await sub("the mark: refused on the supervisor's own question, on a closed one, and with nothing pending; a hand-written one by another writer counts for nothing", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    fails(['answer', q1, '--not-answer', 'u-20261207-000000000-abc'], new RegExp(`nothing the owner sent with ${q1}'s chip is pending`));
    const U = F.say(T, 'Hmm, why do you ask?');
    const qS = F.sup(['ask', '--kind', 'clarification', '--question', 'Ship on Friday?', '--recommendation', 'yes', '--default', 'yes', '--stake', '1', '--urgency', '1']).split('\n')[0];
    fails(['answer', qS, '--not-answer', U], new RegExp(`answer --not-answer: ${qS} is the supervisor's`));
    // a planner's hand-written mark is no mark
    F.hand(P, { type: 'question', op: 'set', id: q1, not_answer: U }, 0);
    assert.equal(view(q1).pending_turn?.id, U, "only the supervisor's mark counts");
    F.sup(['withdraw', q1, '--reason', 'test']);
    fails(['answer', q1, '--not-answer', U], new RegExp(`${q1} is already withdrawn`));
  });

  await sub("S's N1: a turn kept at the overflow rung (no snapshot) is never pending, so nothing promises a record that can't be made; it holds the default like any turn there, until --seen-turn", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const U = F.say(T, 'Yearly');
    // as plannerSaw writes it when the snapshot won't fit beside the words: bind-to-none, kept for q1
    F.editLine(U, 'new', { planner_named: '', planner_unlinked: q1, unlinked_why: 'overflow', planner_open: undefined });
    assert.equal(F.lineOf(U).planner_open, undefined);
    assert.equal(view(q1).pending_turn, undefined, 'not pending');
    F.editLine(U, 'new', { at: ago(20 * 60000) });
    assert.equal(findings('planner-answer-unrecorded').length, 0, 'no finding suggesting --from-turn');
    F.seenAgo(q1, 2 * 86400000);
    F.editLine(U, 'new', { at: ago(60000) });
    fails(['answer', q1, '--defaulted'], new RegExp(`the owner wrote in ${T} \\(${U}\\) since ${q1} was asked`));
    assert.match(F.sup(['answer', q1, '--defaulted', '--seen-turn', U]), new RegExp(`defaulted ${q1}`));
  });
});
