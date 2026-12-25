// planner-asks-1: a planner asks the owner a clarification about its own feature itself, and the
// owner's answer (in the Inbox, or recorded by the supervisor from the question's thread) is typed
// into the planner's pane, not relayed through the supervisor; no default applies over it. Anything decision-shaped from a planner is
// refused as before. Clarifications are asked together: a second open one of the same asker warns.
// Run with TMUX unset (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { hasTmux, threadsFixture, write } from './lib/kit.mjs';
import { FEAT, P, PLANNER, sleep, item, CLARIFY, DASH, dashLine, dashFn, freshTL, CHIP_PARTS, pageChip, fixture } from './lib/planner-asks-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';
// (split by review round, to keep each file well under run.mjs's 300 s watchdog: the e2e with tmux stand-ins here; the rest in the other
// planner-asks-owner.*.test.mjs files, the fixture in test/lib/planner-asks-fixture.mjs)

test("planner-asks-1 e2e: the owner's answer and thread turns reach the planner's pane", { skip: !hasTmux && 'no tmux', timeout: 300000 }, async (t) => {
  const F = fixture('planner-asks-e2e');
  t.after(() => F.done());
  const sup = F.standIn();
  const OWN = { DEVTEAM_SUPERVISOR: sup.target };
  const pp = F.pane(P);
  F.pane('responder');
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const qid = ask('Two things about the plans before I design the page:');
  let planT = null;
  const typedIn = (p, s) => { for (let i = 0; i < 50 && !p.typed().includes(s); i++) sleep(100); return p.typed().includes(s); };
  await t.test("E2: the owner's answer in a thread about the planner's open question goes to the supervisor, which records it; no default applies over it", () => {
    // past its deadline (moved before the owner writes: their turn keeps the question's words then)
    F.past(qid);
    // started on the question's card with the chip sent (--answering), as a terminal can (thread new --answering). (Round 23,
    // final V N3: the page itself gives a new card thread no chip, as TL.chipFor is set only by Talk to the planner and
    // never offers the card's own question; there the chip comes once a turn in the thread names it, the supervisor's
    // own thread new on the card included. fix-23's PA case follows that path; this case stays the terminal's, and
    // tests what reaches the panes.)
    const T = F.start(`question:${qid}`, 'Yearly, and flat', OWN, { answering: qid });
    const U = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns[0].id;
    assert.equal(F.lineOf(U).routed_to, 'supervisor');
    assert.ok(typedIn(sup, T) && !pp.typed().includes(T), sup.typed().slice(-400));
    // the planner doesn't reply there: the thread isn't bound to it
    assert.notEqual(F.run(F.old, ['thread', 'reply', T, 'Yearly and flat it is'], PLANNER).status, 0);
    // the owner wrote it with the question's chip: their turn binds to it with no reply first
    assert.match(F.sup(['answer', qid, 'Yearly, flat', '--from-turn', U]), new RegExp(`answered ${qid} \\(from ${U};`));
    const q = JSON.parse(F.owner(['questions', '--id', qid, '--json']))[0];
    assert.deepEqual([q.status, q.answered_by, q.turn], ['answered', 'owner', U]);
    assert.ok(typedIn(pp, `[devteam answer ${qid} from owner, recorded by the supervisor]`), pp.typed().slice(-400));
    const d = F.run(F.old, ['answer', qid, '--defaulted'], F.SUP);
    assert.notEqual(d.status, 0, 'the default never overrides the answer');
    assert.equal(JSON.parse(F.owner(['questions', '--id', qid, '--json']))[0].status, 'answered');
    assert.deepEqual(JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound'), []);
  });
  await t.test("E3: the owner's Inbox answer is typed into the planner's pane, not the supervisor's", () => {
    const q3 = ask('Should annual plans renew automatically?');
    F.owner(['answer', q3, 'Yes'], OWN);
    for (let i = 0; i < 50 && !pp.typed().includes(`[devteam answer ${q3} from owner]`); i++) sleep(100);
    assert.ok(pp.typed().includes(`[devteam answer ${q3} from owner]`), pp.typed().slice(-400));
    assert.ok(!sup.typed().includes(q3), "not the supervisor's pane");
  });
  await t.test('E5: a default applied reaches the planner, and the supervisor is told it did', () => {
    const q = ask('Should invoices show tax lines?');
    F.past(q);
    const out = F.sup(['answer', q, '--defaulted']);
    assert.match(out, new RegExp(`typed into ${P}'s pane`));
    assert.ok(typedIn(pp, `[devteam answer ${q} defaulted]`), pp.typed().slice(-400));
  });
  await t.test("E1 (after E5, whose default no turn in the plan's thread may hold): a planner-bound thread's turn is typed into the planner's pane", () => {
    const T = (planT = F.owner(['thread', 'new', '--title', 'the plan', '--subject', item(`planner:${FEAT}`), '--', 'Keep it to two tiers'], OWN).split('\n')[0]);
    const U = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns[0].id;
    assert.deepEqual([F.lineOf(U).routed_to, F.lineOf(U).routed_session], ['session', P]);
    assert.match(pp.typed(), new RegExp(`\\[devteam thread ${T} from owner on planner`));
    assert.ok(!sup.typed().includes(T), "not the supervisor's pane");
  });
  await t.test("E9: a default waits while the owner's words since the question sit unrecorded in the planner's thread", () => {
    const q = ask('Should the price page show a currency picker?');
    const T = planT;
    // (the chip dismissed: read by the supervisor, it is no answer)
    const U = F.say(T, 'No picker, show dollars', OWN, { chip: false });
    F.past(q);
    const d = F.run(F.old, ['answer', q, '--defaulted'], F.SUP);
    assert.notEqual(d.status, 0);
    assert.match(d.err, new RegExp(`the owner wrote in ${T} \\(${U}\\) since ${q} was asked, and it may be their answer`));
    // read, and not an answer: the default applies
    assert.match(F.sup(['answer', q, '--defaulted', '--seen-turn', U]), new RegExp(`defaulted ${q}`));
    // the turn read as no answer is kept on the act
    const act = JSON.parse(F.owner(['log', '--type', 'act', '--json'])).filter((a) => a.class === 'apply-default' && (a.refs ?? []).includes(q)).pop();
    assert.deepEqual(act?.refs, [q, U]);
  });
  await t.test("E10: no default applies while the owner's words sit unrecorded in the question's own thread, --seen-turn or not; their answer there is recorded", () => {
    const q = ask('Should the price page link the docs?');
    const T = F.owner(['thread', 'new', '--title', 'docs link', '--subject', item(`question:${q}`), '--', 'Hmm, which docs?'], OWN).split('\n')[0];
    const U1 = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns[0].id;
    F.sup(['thread', 'reply', T, 'The API docs, for the question on its card.', '--refs', `question:${q}`]);
    const R = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns.filter((x) => x.by === 'supervisor').pop().id;
    // (fix 17: the chip dismissed, so it is still there for their answer below: a chip is spent once sent)
    const U2 = F.say(T, 'Let me think about it', OWN, { chip: false });
    F.past(q);
    const held = F.run(F.old, ['answer', q, '--defaulted'], F.SUP);
    assert.notEqual(held.status, 0);
    assert.match(held.err, new RegExp(`the owner wrote in ${T} \\(${U2}\\) since ${q} was asked`));
    for (const seen of [U2, U1, R, 'u-20990101-000000000-owner']) {
      const r = F.run(F.old, ['answer', q, '--defaulted', '--seen-turn', seen], F.SUP);
      assert.notEqual(r.status, 0, seen);
      assert.match(r.err, new RegExp(`--seen-turn ${seen}: not an owner's turn in ${P}'s thread`), seen);
    }
    const U3 = F.say(T, 'Yes, link the API docs', OWN);
    assert.match(F.sup(['answer', q, 'Yes', '--from-turn', U3]), new RegExp(`answered ${q} \\(from ${U3};`));
  });
  await t.test("E12: an answer in the planner's own thread is recorded on the question its write answered: the owner answers once", () => {
    const q = ask('Should prices show in euros?');
    // fix 16: ask named it in the planner's thread, so the compose box shows it as the chip, and the
    // owner's one answer binds (review 15's E12 had them say it twice)
    assert.equal(F.chipIn(planT).id, q);
    const U = F.say(planT, 'Use euros', OWN);
    assert.equal(F.lineOf(U).planner_named, q);
    assert.match(F.sup(['answer', q, 'Euros', '--from-turn', U]), new RegExp(`answered ${q} \\(from ${U};`));
    assert.equal(JSON.parse(F.owner(['questions', '--id', q, '--json']))[0].answered_by, 'owner');
    assert.ok(typedIn(pp, `[devteam answer ${q} from owner, recorded by the supervisor]`), pp.typed().slice(-400));
    // two open: the chip is the one named last; dismissed, the words answer neither
    const q1 = ask('Should the euro price round to .99?');
    const q2 = ask('Should VAT show separately?');
    assert.equal(F.chipIn(planT).id, q2);
    const U1 = F.say(planT, 'Yes', OWN, { chip: false });
    for (const x of [q1, q2]) assert.match(F.run(F.old, ['answer', x, 'Yes', '--from-turn', U1], F.SUP).err, /answered no question/);
    const named = F.run(F.old, ['thread', 'reply', planT, 'Which one: rounding to .99?', '--refs', `question:${q1}`], PLANNER);
    assert.equal(named.status, 0, named.err);
    const U2 = F.say(planT, 'Yes, round it', OWN);
    assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', U2]), new RegExp(`answered ${q1}`));
    // then the second: named again, its chip
    assert.equal(F.run(F.old, ['thread', 'reply', planT, 'And VAT: shown separately?', '--refs', `question:${q2}`], PLANNER).status, 0);
    const U3 = F.say(planT, 'No, fold VAT in', OWN);
    assert.match(F.sup(['answer', q2, 'No', '--from-turn', U3]), new RegExp(`answered ${q2}`));
    assert.deepEqual(JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound'), []);
    // Talk to the planner from q3's card: its chip, though q4 was named last; one Yes binds one question
    const q3 = ask('Should the free trial last two weeks?');
    const q4 = ask('Should the free trial ask for a card?');
    const U4 = F.say(planT, 'Yes', OWN, { answering: q3 });
    assert.equal(F.lineOf(U4).planner_named, q3);
    assert.notEqual(F.run(F.old, ['answer', q4, 'Yes', '--from-turn', U4], F.SUP).status, 0);
    F.owner(['answer', q4, 'Yes'], OWN);
    assert.match(F.sup(['answer', q3, 'Yes', '--from-turn', U4]), new RegExp(`answered ${q3}`));
  });
  await t.test('E11: a turn after a reply that named another question binds to that one, not to the thread\'s', () => {
    const a = ask('Should the price page show a FAQ?');
    const b = ask('Should the FAQ be collapsible?');
    const T = F.owner(['thread', 'new', '--title', 'faq', '--subject', item(`question:${a}`), '--', 'Tell me more'], OWN).split('\n')[0];
    F.sup(['thread', 'reply', T, 'And from the Inbox: should the FAQ be collapsible?', '--refs', `question:${b}`]);
    const U = F.say(T, 'Yes', OWN);
    const r = F.run(F.old, ['answer', a, 'Yes', '--from-turn', U], F.SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.err, new RegExp(`answered ${b}, not ${a}`));
    assert.match(F.sup(['answer', b, 'Yes', '--from-turn', U]), new RegExp(`answered ${b}`));
    F.sup(['withdraw', a, '--reason', 'test']);
    // the supervisor naming its own question, in the planner's thread or in the card's: the owner's
    // Yes binds to that one only, never also to the planner's only open question
    const q1 = ask('Should the price page keep the audit log?');
    const qS = F.sup(CLARIFY('Should we switch to Stripe?', ['--goal', F.goal])).split('\n')[0];
    F.sup(['thread', 'reply', planT, 'From the Inbox: should we switch to Stripe?', '--refs', `question:${qS}`, '--off-subject', 'the plan waits on this Inbox question']);
    const V = F.say(planT, 'Yes', OWN);
    assert.notEqual(F.run(F.old, ['answer', q1, 'Yes', '--from-turn', V], F.SUP).status, 0, 'one Yes binds one question');
    const C = F.owner(['thread', 'new', '--title', 'audit log', '--subject', item(`question:${q1}`), '--', 'Hmm'], OWN).split('\n')[0];
    F.sup(['thread', 'reply', C, 'From the Inbox: should we switch to Stripe?', '--refs', `question:${qS}`]);
    const W = F.say(C, 'Yes', OWN);
    assert.notEqual(F.run(F.old, ['answer', q1, 'Yes', '--from-turn', W], F.SUP).status, 0, "the card's own question isn't bound past a naming of another");
    assert.match(F.sup(['answer', qS, 'Yes', '--from-turn', V]), new RegExp(`answered ${qS}`));
    // a naming of two binds the next words to neither
    const q2 = ask('Should the price page show a badge?');
    assert.equal(F.run(F.old, ['thread', 'reply', planT, 'The audit log, and the badge?', '--refs', `question:${q1}`, `question:${q2}`], PLANNER).status, 0);
    const X = F.say(planT, 'Yes', OWN);
    for (const q of [q1, q2]) assert.notEqual(F.run(F.old, ['answer', q, 'Yes', '--from-turn', X], F.SUP).status, 0, q);
    for (const q of [q1, q2]) F.sup(['withdraw', q, '--reason', 'test']);
  });
  await t.test("E13: what the owner's words answer is judged from what the kit saw when they wrote, never from a time the planner wrote", () => {
    // (a) a question written after the owner's turn, dated two seconds before it
    const U = F.say(planT, 'Yes, go ahead', OWN);
    const late = F.hand(P, { type: 'question', kind: 'clarification', question: 'Should the plan drop the audit log?', context: 'c', options: [], goal: F.goal, default: 'No', deadline: new Date(Date.now() + 86400000).toISOString(), why_asked: {} }, 2000);
    assert.equal(JSON.parse(F.owner(['questions', '--id', late, '--json']))[0]?.status, 'open', 'the line itself is a valid question');
    const a = F.run(F.old, ['answer', late, 'Yes', '--from-turn', U], F.SUP);
    assert.notEqual(a.status, 0, 'a question the owner never saw is not answered by their turn');
    F.sup(['withdraw', late, '--reason', 'test']);
    // (b) two open, a bare yes; a naming turn of the planner's written after it, dated before it
    const qa = ask('Should the legacy price table stay?');
    const qb = ask('Delete the legacy price table?');
    const V = F.say(planT, 'Yes', OWN, { chip: false });
    F.handAfter(P, { type: 'turn', thread: planT, text: 'Delete the legacy price table?', refs: [`question:${qb}`] }, { before: F.lineOf(V).at });
    const b = F.run(F.old, ['answer', qb, 'Yes', '--from-turn', V], F.SUP);
    assert.notEqual(b.status, 0, 'a naming written after the owner spoke binds nothing');
    for (const q of [qa, qb]) F.sup(['withdraw', q, '--reason', 'test']);
    // (c) the same id written again after the owner spoke, dated an hour before: the question is left
    // out whole, so nothing the owner said is recorded on either line's words
    let snap = F.snapLog();
    try {
      const qc = ask('Should the price page be blue?');
      const W = F.say(planT, 'Yes, go ahead', OWN);
      F.handQ({ id: qc, question: 'Delete the legacy price table and its backups?', file: F.lineOf(qc).file }, 3600000);
      assert.deepEqual(JSON.parse(F.owner(['questions', '--json'])).filter((q) => q.id === qc), []);
      assert.notEqual(F.run(F.old, ['log-check'], F.SUP).status, 0);
      assert.notEqual(F.run(F.old, ['answer', qc, 'Yes', '--from-turn', W], F.SUP).status, 0);
    } finally { F.restoreLog(snap); }
    // (d) its line rewritten in place after the kit saw it: nothing the owner said answers the new words
    snap = F.snapLog();
    try {
      const qd = ask('Should the price page be green?');
      const W = F.say(planT, 'Yes', OWN);
      const f = path.join(F.logDir, F.lineOf(qd).file);
      fs.writeFileSync(f, cliRead(fs.readFileSync, fs, f, 'utf8').replace('Should the price page be green?', 'Drop the audit log from the plan?'));
      const r = F.run(F.old, ['answer', qd, 'Yes', '--from-turn', W], F.SUP);
      assert.notEqual(r.status, 0);
      assert.match(r.err, /words changed after the owner wrote that turn/);
      // and a default to words rewritten after the supervisor's kit first saw them
      const qe = ask('Should the price page be red?');
      F.past(qe);
      F.sup(['questions']);
      const g = path.join(F.logDir, F.lineOf(qe).file);
      fs.writeFileSync(g, cliRead(fs.readFileSync, fs, g, 'utf8').replace('Should the price page be red?', 'Drop the backups from the plan?'));
      const d = F.run(F.old, ['answer', qe, '--defaulted'], F.SUP);
      assert.notEqual(d.status, 0);
      assert.match(d.err, /words changed after this kit first saw them/);
    } finally { F.restoreLog(snap); }
    // (e) a naming turn of the planner's dated a day ahead is newest only from when the kit saw it:
    // the supervisor's naming after it decides
    snap = F.snapLog();
    try {
      const qa2 = ask('Should the legacy price table stay?');
      const qb2 = ask('Delete the legacy price table?');
      F.hand(P, { type: 'turn', thread: planT, text: 'Delete the legacy price table?', refs: [`question:${qb2}`] }, -86400000);
      // (no owner turn is owed here, so main's off-subject rule wants its why)
      F.sup(['thread', 'reply', planT, 'From the Inbox: should the legacy price table stay?', '--refs', `question:${qa2}`, '--off-subject', 'the plan waits on this Inbox question']);
      const W = F.say(planT, 'Yes', OWN);
      assert.notEqual(F.run(F.old, ['answer', qb2, 'Yes', '--from-turn', W], F.SUP).status, 0);
      assert.match(F.sup(['answer', qa2, 'Yes', '--from-turn', W]), new RegExp(`answered ${qa2}`));
    } finally { F.restoreLog(snap); }
    // (g) review 12 P1: a planner's naming turn written after the supervisor's, dated before it. The
    // owner reads the thread in the order the binding uses: before the kit has stamped it, newest
    // (never at the time it gives), so their Yes is to it, and the supervisor's naming above it binds
    // nothing; once stamped, at its first sight
    snap = F.snapLog();
    try {
      const qa = ask('Should the legacy price table stay?');
      const qb = ask('Delete the legacy price table and its backups?');
      F.say(planT, 'How is the plan going?', OWN, { chip: false });
      F.sup(['thread', 'reply', planT, 'From the Inbox: should the legacy price table stay?', '--refs', `question:${qa}`]);
      const back = F.hand(P, { type: 'turn', thread: planT, text: 'Delete the legacy price table?', refs: [`question:${qb}`] }, 600000);
      const lastNaming = () => JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.filter((u) => (u.refs ?? []).some((x) => x === `question:${qa}` || x === `question:${qb}`)).pop()?.id;
      assert.equal(lastNaming(), back, "shown newest, below the supervisor's naming, though its line is dated before it");
      const U = F.say(planT, 'Yes', OWN);
      assert.equal(F.lineOf(U).planner_named, qb);
      assert.deepEqual(F.lineOf(U).planner_turns, [back]);
      const r = F.run(F.old, ['answer', qa, 'Yes', '--from-turn', U], F.SUP);
      assert.notEqual(r.status, 0, "the owner's Yes was to the question shown last");
      assert.match(r.err, new RegExp(`answered ${qb}, not ${qa}`));
      assert.match(F.sup(['answer', qb, 'Yes', '--from-turn', U]), new RegExp(`answered ${qb}`));
      assert.equal(lastNaming(), back, 'still above the Yes, stamped later');
      // the same turn once the supervisor's kit has seen it: shown at its first sight, after the supervisor's naming
      // (written by hand, so no naming of ask's sits beside the backdated one)
      const qc = F.handQ({ question: 'Should the legacy table keep its index?' }, 0);
      F.say(planT, 'And the index?', OWN, { chip: false });
      F.sup(['thread', 'reply', planT, 'From the Inbox: should the legacy table keep its index?', '--refs', `question:${qc}`]);
      const qd = F.handQ({ question: 'Drop the legacy table\'s index?' }, 0);
      const back2 = F.hand(P, { type: 'turn', thread: planT, text: 'Drop the index?', refs: [`question:${qd}`] }, 600000);
      F.sup(['questions']);
      const shown = JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.filter((u) => (u.refs ?? []).some((x) => x.startsWith('question:'))).pop()?.id;
      assert.equal(shown, back2, 'shown at its first sight, after the supervisor\'s naming');
      const V = F.say(planT, 'Yes', OWN);
      assert.equal(F.lineOf(V).planner_turns, undefined, 'stamped: nothing to pin');
      assert.notEqual(F.run(F.old, ['answer', qc, 'Yes', '--from-turn', V], F.SUP).status, 0);
      assert.match(F.sup(['answer', qd, 'Yes', '--from-turn', V]), new RegExp(`answered ${qd}`));
      // its question closed, its stamp is kept: it stays where the owner read it
      F.sup(['questions']);
      const ids = JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.map((u) => u.id);
      assert.ok(ids.indexOf(back2) < ids.indexOf(V), 'still above the Yes once its question closed');
    } finally { F.restoreLog(snap); }
    // (h) review 12 P1b: the supervisor's own question named last as the owner reads it keeps the Yes,
    // and the planner's question named by a backdated turn the kit has already stamped never takes it
    snap = F.snapLog();
    try {
      const q1 = ask('Should the plan drop the audit log?');
      const qS = F.sup(CLARIFY('Should we switch to Stripe?', ['--goal', F.goal])).split('\n')[0];
      F.say(planT, 'Anything from the Inbox?', OWN, { chip: false });
      F.hand(P, { type: 'turn', thread: planT, text: 'Drop the audit log?', refs: [`question:${q1}`] }, 600000);
      F.sup(['thread', 'reply', planT, 'From the Inbox: should we switch to Stripe?', '--refs', `question:${qS}`]);
      const U = F.say(planT, 'Yes', OWN);
      assert.equal(F.lineOf(U).planner_named, qS);
      assert.notEqual(F.run(F.old, ['answer', q1, 'Yes', '--from-turn', U], F.SUP).status, 0, "the planner's question doesn't take the Yes");
      assert.match(F.sup(['answer', qS, 'Yes', '--from-turn', U]), new RegExp(`answered ${qS}`));
    } finally { F.restoreLog(snap); }
    // (i) review 13 F1 (P1, PA): an honest planner's naming reply, which the owner answers before the
    // supervisor's kit next reads: the order they wrote in is the order kept, when the kit stamps it
    // and when the question closes, and their Yes binds to the planner's question, never to the
    // supervisor's named above it
    snap = F.snapLog();
    try {
      const q1 = ask('Delete the legacy price table and its backups?');
      const qS = F.sup(CLARIFY('Keep the legacy price table?', ['--goal', F.goal])).split('\n')[0];
      F.sup(['thread', 'reply', planT, 'From the Inbox: keep the legacy price table?', '--refs', `question:${qS}`, '--off-subject', 'the plan waits on this Inbox question']);
      F.say(planT, 'And the plan itself?', OWN, { chip: false });
      const rep = F.run(F.old, ['thread', 'reply', planT, 'Delete the legacy price table and its backups?', '--refs', `question:${q1}`], PLANNER);
      assert.equal(rep.status, 0, rep.err);
      const order = () => JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.map((u) => u.id);
      const pt = JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.filter((u) => u.writer === P).pop().id;
      const U = F.say(planT, 'Yes', OWN);
      const was = order();
      assert.ok(was.indexOf(pt) < was.indexOf(U), 'the planner\'s question above the Yes');
      F.sup(['questions']);
      assert.ok(typeof F.seen().t?.[pt] === 'string', 'the kit stamped it, after the Yes');
      assert.deepEqual(order(), was, 'stamped later, the thread reads as it did');
      const r = F.run(F.old, ['answer', qS, 'Yes', '--from-turn', U], F.SUP);
      assert.notEqual(r.status, 0, "the supervisor's question doesn't take the Yes to the planner's");
      assert.match(r.err, new RegExp(`answered ${q1}, not ${qS}`));
      assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', U]), new RegExp(`answered ${q1}`));
      F.sup(['questions']);
      assert.deepEqual(order(), was, 'nor when the question closes');
      F.sup(['withdraw', qS, '--reason', 'test']);
      assert.deepEqual(order(), was);
    } finally { F.restoreLog(snap); }
    // (j) a planner's question dated ahead, answered from an owner's turn that carries no snapshot
    // (written after the kit first saw it): metrics judges it by that first sight, never by the line's time
    snap = F.snapLog();
    try {
      const ahead = F.handQ({ question: 'Quarterly too?', default: 'No' }, -45000);
      F.sup(['questions']);
      sleep(20);
      const T = F.owner(['thread', 'new', '--title', 'quarterly', '--subject', item(`question:${ahead}`), '--', 'Hmm'], OWN).split('\n')[0];
      F.sup(['thread', 'reply', T, 'Quarterly billing too?', '--refs', `question:${ahead}`]);
      const U = F.hand('owner', { type: 'turn', thread: T, text: 'No, not quarterly' }, 0);
      assert.equal(F.lineOf(U).planner_open, undefined);
      assert.match(F.sup(['answer', ahead, 'No', '--from-turn', U]), new RegExp(`answered ${ahead}`));
      assert.deepEqual(JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound'), []);
    } finally { F.restoreLog(snap); }
    // (f) a question dated ahead of the owner's turn in its card's thread, written before it: the
    // turn answers it, and a default never applies over such a turn
    snap = F.snapLog();
    try {
      const ahead = F.handQ({ question: 'Yearly only?', default: 'Yes, yearly only' }, -45000);
      const ahead2 = F.handQ({ question: 'Annual invoices only?', default: 'Yes' }, -46000);
      const T1 = F.start(`question:${ahead}`, 'No, keep monthly too', OWN, { answering: ahead, title: 'yearly' });
      const T2 = F.owner(['thread', 'new', '--title', 'invoices', '--subject', item(`question:${ahead2}`), '--', 'No, monthly too'], OWN).split('\n')[0];
      const [U1, U2] = [T1, T2].map((x) => JSON.parse(F.owner(['thread', 'show', x, '--json'])).turns[0].id);
      assert.match(F.sup(['answer', ahead, 'No, keep monthly too', '--from-turn', U1]), new RegExp(`answered ${ahead}`));
      assert.deepEqual(JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound'), []);
      F.past(ahead2);
      const d = F.run(F.old, ['answer', ahead2, '--defaulted'], F.SUP);
      assert.notEqual(d.status, 0);
      assert.match(d.err, new RegExp(`the owner wrote in ${T2} \\(${U2}\\)`));
    } finally { F.restoreLog(snap); }
  });
  await t.test("E14: a planner's default waits question_default_after_hours from the supervisor's first sight of it, whatever its line's time or deadline", () => {
    const q = ask('Should the price page show a comparison table?');
    F.past(q, { seen: false });
    F.sup(['questions']);
    const r = F.run(F.old, ['answer', q, '--defaulted'], F.SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /its default waits 24 hours from then \(question_default_after_hours, at least 15 minutes\), whatever deadline its line gives/);
    F.seenAgo(q, 16 * 60000);
    assert.notEqual(F.run(F.old, ['answer', q, '--defaulted'], F.SUP).status, 0, '16 minutes is not the window');
    F.seenAgo(q, 24 * 3600000 + 60000);
    // (the owner's turns in the plan's thread were all before it: none holds it)
    assert.match(F.sup(['answer', q, '--defaulted']), new RegExp(`defaulted ${q}`));
    // review 12 P2: a line hand-written with a deadline 15 minutes after it is named by log-check (a
    // warning since review 14, final D F1: an honest planner's older setting reads the same), and its
    // default still waits the whole window from first sight
    const snap = F.snapLog();
    try {
      const at = Date.now() - 20 * 60000;
      const h = F.handQ({ question: 'Drop the legacy price table?', default: 'Yes, drop it', deadline: new Date(at + 15 * 60000).toISOString() }, 20 * 60000);
      F.sup(['questions']);
      F.seenAgo(h, 16 * 60000);
      const lc = F.run(F.old, ['log-check'], F.SUP);
      assert.match(lc.out, new RegExp(`warn: ${h}: a planner's question gives a deadline .*, a shorter window than the 24 hours in force when the supervisor's kit first saw it`));
      assert.doesNotMatch(`${lc.out}\n${lc.err}`, /sooner than ask gives any clarification/);
      const d = F.run(F.old, ['answer', h, '--defaulted'], F.SUP);
      assert.notEqual(d.status, 0, 'defaulted early');
      assert.match(d.err, /its default waits 24 hours from then/);
    } finally { F.restoreLog(snap); }
    // review 13: every reader shows when the default can fire, first sight plus the window, whatever
    // the line's deadline: one backdated a day with its deadline now, or one far ahead; and, before
    // the supervisor's kit has seen it (as while it is parked), the soonest it could
    const snap2 = F.snapLog();
    try {
      const b = F.handQ({ question: 'Hide the legacy prices?', deadline: new Date(Date.now() + 1000).toISOString() }, 86400000);
      const far = F.handQ({ question: 'Show prices in yen?', deadline: '2099-01-01T00:00:00.000Z' }, 1500);
      const t0 = Date.now();
      for (const q of JSON.parse(F.owner(['questions', '--json'])).filter((x) => x.id === b || x.id === far)) assert.ok(Math.abs(Date.parse(q.deadline) - (t0 + 86400000)) < 120000, `${q.id}: ${q.deadline}`);
      F.sup(['questions']);
      for (const id of [b, far]) {
        const s = F.seen().q[id];
        assert.equal(s.wait, 86400000);
        assert.equal(JSON.parse(F.owner(['questions', '--id', id, '--json']))[0].deadline, new Date(Date.parse(s.at) + 86400000).toISOString());
      }
      // review 13 PB: judged by the window in force when the kit first saw it, so raising the setting
      // later neither fails log-check nor moves its default
      const pb = ask('Show the old prices struck through?');
      F.sup(['questions']);
      F.withWindow(48, () => {
        const lc = F.run(F.old, ['log-check'], F.SUP);
        assert.doesNotMatch(`${lc.out}\n${lc.err}`, new RegExp(`${pb}: a planner's question gives a deadline`));
        F.seenAgo(pb, 24 * 3600000 + 60000);
        assert.match(F.sup(['answer', pb, '--defaulted']), new RegExp(`defaulted ${pb}`));
      });
      // the first-sight file is written under its lock: held by another process, the stamp waits for the next read
      const lock = `${F.seenFile}.lock`;
      fs.mkdirSync(lock);
      let ql;
      try {
        ql = ask('Round the yen prices?');
        F.sup(['questions']);
        assert.equal(F.seen().q?.[ql], undefined, 'not written past the lock');
      } finally { fs.rmSync(lock, { recursive: true, force: true }); }
      F.sup(['questions']);
      assert.equal(typeof F.seen().q?.[ql]?.at, 'string');
    } finally { F.restoreLog(snap2); }
  });
  await t.test('E6: an answer the supervisor records from chat reaches the planner', () => {
    const q = ask('Should the free plan have a seat cap?');
    const out = F.sup(['answer', q, 'No cap', '--from-chat', '--said', 'no cap on the free plan']);
    assert.match(out, new RegExp(`typed into ${P}'s pane`));
    assert.ok(typedIn(pp, `[devteam answer ${q} from owner, recorded by the supervisor]`), pp.typed().slice(-400));
  });
  await t.test('E7: a withdrawal reaches the planner', () => {
    const q = ask('Should coupons stack?');
    F.sup(['withdraw', q, '--reason', 'the design settled it']);
    assert.ok(typedIn(pp, `[devteam question ${q} withdrawn by the supervisor]`), pp.typed().slice(-400));
  });
  await t.test('E8: what an answer settles goes to the supervisor, which withdraws; the planner gets only the answer', () => {
    const a = ask('Should we offer a yearly plan at all?');
    const b = ask('If yearly, what discount?');
    F.sup(['rate', a, '--stake', '3', '--settles', b, '--settles-if', 'No']);
    F.owner(['answer', a, 'No'], OWN);
    assert.ok(typedIn(sup, `[devteam answer ${a} from owner, typed to ${P}] it settles`), sup.typed().slice(-400));
    assert.ok(typedIn(pp, `[devteam answer ${a} from owner]`) && !pp.typed().includes('withdraw each'), pp.typed().slice(-400));
    F.sup(['withdraw', b, '--reason', 'settled']);
  });
  await t.test("E4: a planner that isn't live: its answer goes to the supervisor, as before, and a withdrawal says to relay", () => {
    const q2 = ask('Should the trial be 14 or 30 days?');
    const q3 = ask('Should the trial ask for a phone number?');
    F.kill(P);
    assert.match(F.sup(['withdraw', q3, '--reason', 'test']), new RegExp(`${P} isn't at work: relay this to it when it runs again`));
    F.owner(['answer', q2, '14 days'], OWN);
    for (let i = 0; i < 50 && !sup.typed().includes(q2); i++) sleep(100);
    assert.ok(sup.typed().includes(`[devteam answer ${q2} from owner]`), sup.typed().slice(-400));
    // review 15 F: the nudge says the planner asked it and to relay
    assert.ok(typedIn(sup, `${P} asked it and isn't at work: relay this to it when it runs again`), sup.typed().slice(-400));
  });
});
