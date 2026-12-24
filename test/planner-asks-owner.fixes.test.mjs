// planner-asks-1, continued (split from test/planner-asks-owner.test.mjs, and again by review round, to keep
// each file well under run.mjs's 300 s watchdog): the review fixes 16, and a question drafted on a planner's own branch. The fixture is test/lib/planner-asks-fixture.mjs.
// Run with TMUX unset (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { hasTmux, threadsFixture, write } from './lib/kit.mjs';
import { FEAT, P, PLANNER, sleep, item, CLARIFY, DASH, dashLine, dashFn, freshTL, CHIP_PARTS, pageChip, fixture } from './lib/planner-asks-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('planner-asks-1 fix 16: the owner\'s write says what it answers', async (t) => {
  const F = fixture('planner-asks-r16');
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const show = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
  const planRef = `planner:${FEAT}`;
  const refused = (q, U, words = 'Yes') => { const r = F.run(F.old, ['answer', q, words, '--from-turn', U], F.SUP); assert.notEqual(r.status, 0, `${q} from ${U}`); return r.err; };
  const records = (q, U, words = 'Yes') => assert.match(F.sup(['answer', q, words, '--from-turn', U]), new RegExp(`answered ${q} \\(from ${U};`));
  const unbound = () => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound');
  const ownerTurns = () => [...new Set(JSON.parse(F.owner(['thread', 'list', '--all', '--json'])).flatMap((x) => x.turns.filter((u) => u.by === 'owner').map((u) => u.id)))];
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  // each case on a log of its own, and the planner's thread resolved after it, so the next starts its own
  const r16 = async (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  const preply = (T, words, refs = []) => {
    const base = ['thread', 'reply', T, words, ...refs.flatMap((q) => ['--refs', `question:${q}`]), '--off-subject', 'naming the question the owner answers here'];
    let r = F.run(F.old, base, PLANNER);
    if (r.status !== 0 && /--anyway/.test(r.err)) r = F.run(F.old, [...base, '--anyway'], PLANNER);
    assert.equal(r.status, 0, r.err);
    return show(T).turns.filter((u) => u.writer === P).pop().id;
  };

  await r16('G1: a new "Talk to the planner" thread with no chip binds to none, its question read by the kit or not; with the chip it binds', () => {
    const q1 = ask('Delete the legacy price table and its backups?');
    const T = F.start(planRef, 'Yes, go ahead');
    const U = show(T).turns[0].id;
    assert.deepEqual([F.lineOf(U).planner_open?.length, F.lineOf(U).planner_named], [1, ''], 'the snapshot kept, bound to none');
    refused(q1, U);
    F.owner(['thread', 'resolve', T]);
    // G1b: after the supervisor's kit read q1
    F.sup(['questions']);
    const T2 = F.start(planRef, 'Yes, go ahead', {}, { title: 'again' });
    const U2 = show(T2).turns[0].id;
    assert.equal(F.lineOf(U2).planner_named, '');
    refused(q1, U2);
    F.owner(['thread', 'resolve', T2]);
    // the button on q1's card carried it: the chip, and the words answer q1
    const T3 = F.start(planRef, 'Yes, go ahead', {}, { answering: q1, title: 'third' });
    const U3 = show(T3).turns[0].id;
    assert.equal(F.lineOf(U3).planner_named, q1);
    records(q1, U3);
    assert.deepEqual(unbound(), []);
  });

  await r16("G2: a planner's turn naming a question not yet in the log fails log-check, and the owner's words written under it bind to none", () => {
    const T = F.start(planRef, 'How is it going?');
    const qx = `q-20261207-000000001-${P}`;
    const n = F.hand(P, { type: 'turn', thread: T, text: 'Keep the legacy price table?', refs: [`question:${qx}`] }, 0);
    let lc = F.run(F.old, ['log-check'], F.SUP);
    assert.notEqual(lc.status, 0);
    assert.match(`${lc.out}\n${lc.err}`, new RegExp(`${n}, a planner's turn, names ${qx}, no question in the log`));
    // the owner's view: that turn newest, and no chip (no such question)
    const shown = F.shownIn(T);
    assert.equal(shown, n);
    assert.equal(F.chipIn(T), null);
    sleep(5);
    F.handQ({ id: qx, question: 'Delete every price backup now?' }, 0);
    const U = F.owner(['thread', 'say', T, `--shown=${shown}`, '--', 'Yes']).split('\n')[0];
    assert.equal(F.lineOf(U).planner_named, '');
    refused(qx, U);
    lc = F.run(F.old, ['log-check'], F.SUP);
    assert.match(`${lc.out}\n${lc.err}`, new RegExp(`${n}, a planner's turn, names ${qx}, a question whose line \\(.*\\) comes after this turn's`));
  });

  await r16("G2b: a question line backdated before the turn naming it, first seen by the kit after it, fails log-check", () => {
    const T = F.start(planRef, 'How is it going?');
    const qx = `q-20261207-000000002-${P}`;
    const n = F.hand(P, { type: 'turn', thread: T, text: 'Keep the legacy price table?', refs: [`question:${qx}`] }, 0);
    F.sup(['thread', 'show', T]);
    assert.equal(typeof F.seen().t?.[n], 'string', 'the kit saw the turn');
    sleep(20);
    F.handQ({ id: qx, question: 'Delete every price backup now?' }, 60000);
    F.sup(['questions']);
    const lc = F.run(F.old, ['log-check'], F.SUP);
    assert.notEqual(lc.status, 0);
    assert.match(`${lc.out}\n${lc.err}`, new RegExp(`${n}, a planner's turn, names ${qx}, a question the supervisor's kit first saw \\(.*\\) after it first saw this turn`));
  });

  await r16('G3: a question rewritten in place after the owner\'s view binds nothing: the chip they sent hashes the words they saw', () => {
    const T = F.start(planRef, 'How is it going?');
    const q1 = ask('Keep the legacy price table?');
    const chip = F.chipIn(T);
    assert.equal(chip.id, q1, 'ask named it in the planner\'s thread: the chip');
    const shown = F.shownIn(T);
    const f = path.join(F.logDir, F.lineOf(q1).file);
    fs.writeFileSync(f, cliRead(fs.readFileSync, fs, f, 'utf8').replace('Keep the legacy price table?', 'Delete every price backup now?'));
    const U = F.owner(['thread', 'say', T, `--shown=${shown}`, `--answering=${q1}:${chip.hash}`, '--', 'Yes']).split('\n')[0];
    assert.equal(F.lineOf(U).planner_named, '', 'the hash of the words they saw is not the words now');
    refused(q1, U);
    // the chip now shows the new words, with their hash: sent with that, the words are theirs to answer
    assert.notEqual(F.chipIn(T).hash, chip.hash);
  });

  await r16("H P1: Talk to the planner from the question's card, on the planner's open thread: the owner's answer binds at once, no re-ask", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    preply(T, 'Two tiers it is.');
    F.sup(['questions']);
    const before = ownerTurns().length;
    const q1 = ask('Billing period: monthly or yearly?');
    F.sup(['questions']);
    const U = F.say(T, 'Yearly', {}, { answering: q1 });
    assert.equal(F.lineOf(U).planner_named, q1);
    records(q1, U, 'Yearly');
    assert.equal(ownerTurns().length, before + 1, 'the owner wrote once');
    assert.deepEqual(unbound(), []);
  });

  await r16("H P1b: two open, no turn naming either: only the card's button gives a chip, and it binds that one", () => {
    // asked while no thread of the planner's was open, so ask named neither
    const qa = ask('Monthly or yearly?');
    const qb = ask('Per seat or flat?');
    F.sup(['questions']);
    const T = F.start(planRef, 'Keep it to two tiers');
    assert.equal(F.chipIn(T), null, 'two open, nothing named: no chip of the server\'s');
    const U = F.say(T, 'Flat', {}, { answering: qb });
    assert.equal(F.lineOf(U).planner_named, qb);
    refused(qa, U);
    records(qb, U, 'Flat');
  });

  await r16('H P4: the planner mentions its Inbox question without --refs; ask named it, so the owner\'s answer binds', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Should prices include tax?');
    assert.ok(show(T).turns.some((u) => u.writer === P && u.refs.includes(`question:${q1}`)), 'ask named it in the thread');
    preply(T, 'Asked you about tax in the Inbox.');
    const U = F.say(T, 'Yes, inclusive');
    assert.equal(F.lineOf(U).planner_named, q1);
    records(q1, U, 'Yes, inclusive');
  });

  await r16('H P2: a follow-up exchange without re-naming: the chip stays, and the owner\'s answer binds', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Per seat or flat?');
    preply(T, 'Per seat or flat?', [q1]);
    const Q = F.say(T, 'What is the difference for a team of 3?', {}, { chip: false });
    assert.equal(F.lineOf(Q).planner_named, '', 'the owner\'s own question, the chip dismissed');
    preply(T, 'Per seat is 3 x $10; flat is $25.');
    const U = F.say(T, 'Flat then');
    assert.equal(F.lineOf(U).planner_named, q1);
    records(q1, U, 'Flat');
  });

  await r16('H P3 (control): the planner names it again in its explanation: still binds', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Per seat or flat?');
    F.say(T, 'What is the difference for a team of 3?', {}, { chip: false });
    preply(T, 'Per seat is 3 x $10; flat is $25. Per seat or flat?', [q1]);
    const U = F.say(T, 'Flat then');
    assert.equal(F.lineOf(U).planner_named, q1);
    records(q1, U, 'Flat');
  });

  await r16('a dismissed chip binds to none, in a new thread and an open one', () => {
    const q1 = ask('Monthly or yearly?');
    const T = F.start(`question:${q1}`, 'Hmm, not sure yet');
    assert.equal(F.lineOf(show(T).turns[0].id).planner_named, '', 'a new card thread started with the chip dismissed');
    // fix 17: the card's own question is no chip by itself; the supervisor's naming there makes it one
    assert.equal(F.chipIn(T), null, "the card's own question alone is no chip");
    F.sup(['thread', 'reply', T, 'From the Inbox: monthly or yearly?', '--refs', `question:${q1}`]);
    assert.equal(F.chipIn(T).id, q1);
    const U = F.say(T, 'Let me think', {}, { chip: false });
    assert.equal(F.lineOf(U).planner_named, '');
    refused(q1, U);
    const V = F.say(T, 'Yearly');
    assert.equal(F.lineOf(V).planner_named, q1);
    records(q1, V, 'Yearly');
  });

  await r16('a stale view with the chip binds to none: a question no turn named, first seen after the shown turn, or in the same pass', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    F.sup(['questions']);
    const chip = F.chipIn(T);
    const shown = F.shownIn(T);
    sleep(5);
    // a question the planner wrote by hand, no turn naming it, read by the kit after the shown turn
    const qh = F.handQ({ question: 'Drop the free tier?' }, 0);
    F.sup(['questions']);
    const U = F.owner(['thread', 'say', T, `--shown=${shown}`, `--answering=${q1}:${chip.hash}`, '--', 'Yes']).split('\n')[0];
    assert.equal(F.lineOf(U).planner_named, '', 'stale: a question came after what they saw');
    refused(q1, U);
    F.sup(['withdraw', qh, '--reason', 'test']);
  });

  await r16("the same pass (G's weak check): a question no turn named, first seen in the same pass as the shown turn, counts as after it", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    // ask names q1 in the thread; a hand-written q2 beside it; the kit reads all three in one pass
    const q1 = ask('Monthly or yearly?');
    const q2 = F.handQ({ question: 'Drop the free tier?' }, 0);
    F.sup(['questions']);
    const shown = F.shownIn(T);
    assert.equal(F.seen().t?.[shown], F.seen().q?.[q2]?.at, 'one pass');
    const U = F.say(T, 'Yearly', {}, { answering: q1 });
    assert.equal(F.lineOf(U).planner_named, '', 'q2 may have come after the view');
    refused(q1, U);
    // a question a shown turn named is no news: q3 and q4, both named by ask, read in one pass
    F.sup(['withdraw', q2, '--reason', 'test']);
    F.sup(['withdraw', q1, '--reason', 'test']);
    const q3 = ask('Per seat or flat?');
    const q4 = ask('Show a yearly saving?');
    F.sup(['questions']);
    assert.equal(F.seen().q?.[q3]?.at, F.seen().q?.[q4]?.at, 'one pass');
    const V = F.say(T, 'Flat');
    assert.equal(F.lineOf(V).planner_named, q4, 'the chip: the newest naming');
    const W = F.say(T, 'Flat', {}, { answering: q3 });
    assert.equal(F.lineOf(W).planner_named, q3);
    records(q3, W, 'Flat');
  });

  await r16('writes with no --answering bind to none; thread say --answering from a terminal binds; a bad value is refused; a non-owner may not send it', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const shown = F.shownIn(T);
    const U = F.owner(['thread', 'say', T, `--shown=${shown}`, '--', 'Yearly']).split('\n')[0];
    assert.equal(F.lineOf(U).planner_named, '');
    // thread show prints the chip, and the command that sends it
    const text = F.owner(['thread', 'show', T]);
    const chip = F.chipIn(T);
    assert.match(text, new RegExp(`answering: ${q1} .*--answering=${q1}:${chip.hash}`));
    // fix 17: sent without the chip, no label
    assert.match(text, new RegExp(`\\(${U}\\), routed to [^:,]*:`));
    assert.equal(chip.hash.length, 32, 'the chip hash is 128 bits');
    const V = F.owner(['thread', 'say', T, `--shown=${F.shownIn(T)}`, `--answering=${q1}:${chip.hash}`, '--', 'Yearly']).split('\n')[0];
    assert.equal(F.lineOf(V).planner_named, q1);
    const bad = F.run(F.old, ['thread', 'say', T, '--answering=nonsense', '--', 'x'], {});
    assert.notEqual(bad.status, 0);
    assert.match(bad.err, /--answering nonsense: <q-id>:<hash>/);
    const sup = F.run(F.old, ['thread', 'reply', T, 'x', `--answering=${q1}:${chip.hash}`], F.SUP);
    assert.notEqual(sup.status, 0);
    assert.match(sup.err, /--answering goes with the owner's own turn/);
    // another question's id (not about this thread) binds none
    const other = F.sup(CLARIFY('Switch to Stripe?', ['--goal', F.goal])).split('\n')[0];
    const W = F.owner(['thread', 'say', T, `--shown=${F.shownIn(T)}`, `--answering=${other}:${F.qHash(other).hash}`, '--', 'Yes']).split('\n')[0];
    assert.equal(F.lineOf(W).planner_named, '', 'not about this thread');
    // a question closed since the chip was shown binds none
    F.owner(['answer', q1, 'Yearly']);
    const X = F.owner(['thread', 'say', T, `--shown=${F.shownIn(T)}`, `--answering=${q1}:${chip.hash}`, '--', 'Yearly, I said']).split('\n')[0];
    assert.equal(F.lineOf(X).planner_named, '', 'closed');
  });

  await r16('ask names the question in the planner\'s open thread; with none open it writes no turn', () => {
    const q0 = ask('Show a yearly toggle?');
    assert.ok(!JSON.parse(F.owner(['thread', 'list', '--all', '--json'])).some((x) => x.turns.some((u) => u.refs.includes(`question:${q0}`))), 'no thread: no naming');
    const T = F.start(planRef, 'Keep it to two tiers');
    const r = F.pask('Show monthly prices first?');
    assert.equal(r.status, 0, r.err);
    const q1 = r.out.split('\n')[0];
    assert.match(r.out, new RegExp(`named in ${T} \\(u-`));
    const n = show(T).turns.at(-1);
    assert.deepEqual([n.writer, n.refs, n.text], [P, [`question:${q1}`], 'Asked you in the Inbox: Show monthly prices first?']);
    assert.equal(F.chipIn(T).id, q1);
    const lc = F.run(F.old, ['log-check'], F.SUP);
    assert.doesNotMatch(`${lc.out}\n${lc.err}`, /a planner's turn, names/);
  });
});

test('planner-asks-1 from its own worktree: a question about a ticket or goal drafted only on its branch reaches the Inbox', async (t) => {
  const F = fixture('planner-asks-wt');
  t.after(() => F.done());
  const B = 'billing';
  const root = path.join(F.old, '.worktrees', `plan-${B}`);
  F.g(['worktree', 'add', '-q', '-b', `plan/${B}`, root, 'main'], F.old);
  const PL = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: B };
  const inWt = (args) => { const r = F.run(root, args, PL); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err}`); return r.out; };
  // its feature line and ticket, written in its worktree: only on its branch
  inWt(['feature', 'add', B, '--json', JSON.stringify({ title: 'Billing', goals: [F.goal], stories: [{ id: 'BI-S1', text: 'a story', release: 'v1.0.0' }] })]);
  inWt(['ticket', 'add', 'bill-01-card', '--json', JSON.stringify({ title: 'card', feature: B, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['BI-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
  const mainQ = (id) => JSON.parse(F.sup(['questions', '--id', id, '--json']))[0];
  await t.test('W1: main has no ticket of it, and still lists the question, which log-check passes', () => {
    assert.equal(JSON.parse(F.sup(['dashboard-data'])).planners.find((p) => p.feature === B) !== undefined, true);
    const qt = inWt(CLARIFY('Cards only, or invoices too?', ['--ticket', 'bill-01-card'])).split('\n')[0];
    const qg = inWt(CLARIFY('Which currencies at launch?', ['--goal', F.goal])).split('\n')[0];
    for (const q of [qt, qg]) assert.equal(mainQ(q)?.status, 'open', q);
    const lc = F.run(F.old, ['log-check'], F.SUP);
    assert.equal(lc.status, 0, `${lc.out}\n${lc.err}`);
    F.owner(['answer', qt, 'Cards only']);
    assert.equal(mainQ(qt)?.status, 'answered');
  });
  await t.test("W2 (review 14, final D F1 P3): a planner's worktree with an older window than main's: its honest line passes log-check, with a warning", () => {
    // (the supervisor's kit first sees it under main's 48 hours, not before)
    const q = inWt(CLARIFY('Cards on file at signup?', ['--goal', F.goal])).split('\n')[0];
    F.withWindow(48, () => {
      F.sup(['questions']);
      const lc = F.run(F.old, ['log-check'], F.SUP);
      assert.equal(lc.status, 0, `${lc.out}\n${lc.err}`);
      assert.match(lc.out, new RegExp(`warn: ${q}: a planner's question gives a deadline .*, a shorter window than the 48 hours`));
      assert.doesNotMatch(`${lc.out}\n${lc.err}`, /sooner than ask gives/);
      assert.equal(mainQ(q)?.status, 'open');
    });
  });
});

// fix 17 (the operator's design call after finals I and J): a bound turn never blocks an instruction; the chip is
// narrow (fix 18: it stays until its question is recorded, no longer one-shot); a planner names only its own questions; every hash this change keeps is 128 bits. Each of
// I's (P1, P2, P3) and J's (J1, J2, J3, J5) probes as a case; the page's chip logic run on its own under node:vm.
