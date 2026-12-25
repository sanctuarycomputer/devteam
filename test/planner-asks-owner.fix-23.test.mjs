// planner-asks-1, continued (split by review round, to keep each file well under run.mjs's 300 s watchdog): round 23,
// finals U and V at 61ebf0ad. A mark (answer --not-answer) reads the marked turn and the older ones in its own thread
// only, by log order; a turn sent with the chip in another thread stays pending, and every pointer (the refusal, the
// finding, questions, the card) names each pending turn with its thread. A turn in the question's own thread is never
// marked: it is recorded, or the owner is asked there (supervisor.md §6).
// The fixture is test/lib/planner-asks-fixture.mjs. Run with TMUX unset (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import { FEAT, P, PLANNER, item, DASH, dashLine, fixture } from './lib/planner-asks-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';
// kit-1762: in the tree the page is the dashboard app (kit-package-apps). What this file cuts by name out of index.html it
// cuts out of the app's files (appText: each with its types taken off and `export ` dropped, so a name is cut as the
// page's is), and a node:vm context that runs the app's lines gets the app's state objects over the test's own globals
// (appState: shell.DATA is DATA, threadsPanelState.TL is TL, and so on).
const CHIP_FILES = ['views/thread-parts/answer-chip.ts', 'views/viewer/notes/index.ts', 'lib/thread-send.ts'];
const PENDING_FILES = ['lib/data-inbox.ts', 'lib/words-plain.ts', 'views/data/boot.ts', 'views/threads-panel/panel.ts', 'views/threads-panel/feed.ts', 'views/thread-parts/answer-chip.ts'];
const appText = (...files) => files.map((f) => module.stripTypeScriptTypes(cliRead(fs.readFileSync, fs, new URL(`../apps/dashboard/src/${f}`, import.meta.url), 'utf8')).replace(/^export /gm, '')).join('\n');
// kit-1958: a case that reads the app's .ts through node:module's stripTypeScriptTypes skips on Node 18 and 20,
// which lack it, as test/apps-data-later.test.mjs does; on 22 and later a missing one fails the case
const NO_STRIP = Number(process.versions.node.split('.')[0]) < 22 ? 'Node 18 and 20 have no node:module stripTypeScriptTypes to read the app\'s .ts with' : false;
const appState = (ctx) => Object.assign(ctx, {
  shell: { get DATA() { return ctx.DATA; }, get INBOX_D() { return ctx.INBOX_D; } },
  attachmentsState: { get ANSWERED() { return ctx.ANSWERED; } },
  threadsPanelState: { get TL() { return ctx.TL; }, get tlFresh() { return ctx.tlFresh; }, set tlFresh(v) { ctx.tlFresh = v; } },
  threadsCoreState: { get T_TURN_MAX() { return ctx.T_TURN_MAX; }, get T_ENCODED_MAX() { return ctx.T_ENCODED_MAX; }, get T_TITLE_MAX() { return ctx.T_TITLE_MAX; } },
  threadState: { get TH() { return ctx.TH; } },
  viewerState: { get TS() { return ctx.TS; } },
});

const planRef = `planner:${FEAT}`;
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const DAY = 86400000;

function r23Fixture(t, name) {
  const F = fixture(name);
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const view = (q) => JSON.parse(F.owner(['questions', '--id', q, '--json']))[0];
  const pending = (q) => (view(q).pending_turns ?? []).map((p) => [p.id, p.thread, !!p.own_thread]);
  const fails = (args, re, what = args.join(' '), env = F.SUP) => { const r = F.run(F.old, args, env); assert.notEqual(r.status, 0, what); if (re) assert.match(r.err, re, what); return r.err; };
  const findings = (kind) => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === kind);
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const sub = (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  // the supervisor's own thread on q's card, its first turn naming q (V's A3): the compose box there offers q's chip
  const cardThread = (q) => F.sup(['thread', 'new', '--subject', item(`question:${q}`), '--title', 'About the billing period', '--', `The planner leans monthly, per seat. Which do you want for ${q}?`]).split('\n')[0];
  return { F, ask, view, pending, fails, findings, sub, cardThread };
}

test("planner-asks-1 round 23 (finals U and V, F1): a mark reads its own thread only; a chip turn elsewhere stays pending and every pointer names it", async (t) => {
  const { F, ask, view, pending, fails, findings, sub, cardThread } = r23Fixture(t, 'planner-asks-r23');

  await sub("U's PA / V's A3: an answer in q1's own thread, then a follow-up in the planner's; marking the follow-up leaves the answer pending, the default refused and named, until it is recorded", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const C = cardThread(q1);
    assert.equal(F.chipIn(C)?.id, q1, "the card thread's compose box offers q1's chip (the page's own path)");
    const U0 = F.say(C, 'Yearly, definitely.');
    assert.equal(F.lineOf(U0).planner_named, q1, 'bound to q1');
    const U1 = F.say(T, 'And how long is the trial?');
    assert.equal(F.lineOf(U1).planner_named, q1, 'bound to q1 too');
    assert.deepEqual(pending(q1), [[U0, C, true], [U1, T, false]], 'both pending, oldest first, each with its thread');
    assert.equal(view(q1).pending_turn?.id, U1, 'pending_turn: the newest');
    // questions prints each, with its thread and what to do with it
    const listed = F.sup(['questions']);
    assert.match(listed, new RegExp(`the owner wrote in ${C} \\(${q1}'s own thread\\) with its chip \\(${U0}, [^)]*\\): "Yearly, definitely\\."; its default waits: record it if it answers it \\(answer ${q1} "<their answer>" --from-turn ${U0}\\), else ask them there`));
    assert.match(listed, new RegExp(`the owner wrote in ${T} with its chip \\(${U1}, [^)]*\\): "And how long is the trial\\?"; its default waits: .*else mark it read \\(answer ${q1} --not-answer ${U1}\\)`));
    // the refusal names both
    F.seenAgo(q1, 2 * DAY);
    const both = new RegExp(`the owner wrote in ${C} \\(${U0}, ${q1}'s own thread\\) and in ${T} \\(${U1}\\) with ${q1}'s answering chip, and ${q1}'s answer hasn't been recorded from them \\(an instruction or a question recorded from a turn leaves it pending\\): read each \\(thread show ${C}, thread show ${T}\\); .*mark it read: answer ${q1} --not-answer ${U1} .*a turn in ${q1}'s own thread is recorded, never marked read.*a default never passes them`);
    fails(['answer', q1, '--defaulted'], both);
    // the finding names both, once
    F.editLine(U0, 'new', { at: ago(20 * 60000) });
    const f = findings('planner-answer-unrecorded');
    assert.deepEqual(f.map((x) => x.subject), [q1]);
    assert.match(JSON.stringify(f[0]), new RegExp(`in ${C} \\(${U0}, ${q1}'s own thread\\) and in ${T} \\(${U1}\\)`));
    // a turn in its own thread is never marked
    fails(['answer', q1, '--not-answer', U0], new RegExp(`--not-answer ${U0}: it is in ${q1}'s own thread \\(${C}\\), where the owner's words are recorded, never marked read`));
    // the follow-up is marked: its thread only; the answer stays pending, and the mark says so
    assert.match(F.sup(['answer', q1, '--not-answer', U1]), new RegExp(`marked ${U1} read: not the owner's answer to ${q1}\\. Still pending, so its default stays refused: ${C} \\(${U0}, ${q1}'s own thread\\)`));
    assert.deepEqual(pending(q1), [[U0, C, true]], 'U0 still pending');
    assert.equal(view(q1).pending_turn?.id, U0);
    assert.equal(findings('planner-answer-unrecorded').length, 1, 'the finding stays, for U0');
    // the mark's window long past too: the default is still refused, naming U0 in q1's own thread
    F.editLine(q1, 'set', { at: ago(3 * DAY) }, (x) => x.not_answer === U1);
    F.seenAgo(q1, 3 * DAY);
    const one = new RegExp(`the owner wrote in ${C} \\(${U0}, ${q1}'s own thread\\) with ${q1}'s answering chip, and ${q1}'s answer hasn't been recorded from it`);
    fails(['answer', q1, '--defaulted'], one);
    fails(['answer', q1, '--defaulted', '--seen-turn', U1], one);
    // the card names it, in this question's thread
    const d = JSON.parse(F.owner(['dashboard-data'])).questions.find((x) => x.id === q1);
    assert.deepEqual(d.pending_turns.map((p) => p.id), [U0]);
    // recorded: answered, nothing pending
    assert.match(F.sup(['answer', q1, 'Yearly', '--from-turn', U0]), new RegExp(`answered ${q1}`));
    assert.deepEqual([view(q1).status, view(q1).pending_turns], ['answered', undefined]);
  });

  await sub("U's PB: the only chip turn is in q1's own thread; it can't be marked, and a mark written by hand (the supervisor's own line) reads nothing there: the default stays refused", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const C = cardThread(q1);
    const U = F.say(C, 'Why do you ask?');
    assert.deepEqual(pending(q1), [[U, C, true]]);
    fails(['answer', q1, '--not-answer', U], new RegExp(`it is in ${q1}'s own thread`));
    F.hand('supervisor', { type: 'question', op: 'set', id: q1, not_answer: U }, 0);
    assert.equal(F.lineOf(q1).not_answer, U, 'the hand-written mark is in the log');
    assert.deepEqual(pending(q1), [[U, C, true]], 'still pending: a turn in its own thread is never read by a mark');
    F.editLine(q1, 'set', { at: ago(3 * DAY) }, (x) => x.not_answer === U);
    F.seenAgo(q1, 3 * DAY);
    fails(['answer', q1, '--defaulted'], new RegExp(`the owner wrote in ${C} \\(${U}, ${q1}'s own thread\\) with ${q1}'s answering chip`));
  });

  await sub("U's PB2 with a mark: a turn in q1's own thread with the chip dismissed (never pending) still holds the default when a hand-written mark names it", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const C = cardThread(q1);
    const U = F.say(C, 'Why do you ask?', {}, { chip: false });
    assert.deepEqual(pending(q1), [], 'no chip: not pending');
    F.hand('supervisor', { type: 'question', op: 'set', id: q1, not_answer: U }, 0);
    F.editLine(q1, 'set', { at: ago(3 * DAY) }, (x) => x.not_answer === U);
    F.seenAgo(q1, 3 * DAY);
    fails(['answer', q1, '--defaulted'], new RegExp(`${U}`), 'its own thread: never passed, mark or not');
  });

  await sub("two planner threads (the first closed): a chip turn in each; the mark on the newer thread's leaves the older thread's pending", () => {
    const T1 = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const U0 = F.say(T1, 'Yearly, I think.');
    assert.equal(F.lineOf(U0).planner_named, q1);
    assert.equal(F.run(F.old, ['thread', 'resolve', T1], {}).status, 0);
    // Talk to the planner on q1's card: a new thread on the planner, with q1's chip
    const T2 = F.start(planRef, 'Back to the plan', {}, { answering: q1 });
    const U1 = JSON.parse(F.owner(['thread', 'show', T2, '--json'])).turns[0].id;
    assert.equal(F.lineOf(U1).planner_named, q1);
    assert.deepEqual(pending(q1), [[U0, T1, false], [U1, T2, false]]);
    // the newer thread's mark reads T2 only
    assert.match(F.sup(['answer', q1, '--not-answer', U1]), new RegExp(`marked ${U1} read: .*Still pending, so its default stays refused: ${T1} \\(${U0}\\); read it`));
    assert.deepEqual(pending(q1), [[U0, T1, false]], 'U0, in the other thread, is still pending');
    F.editLine(q1, 'set', { at: ago(3 * DAY) }, (x) => x.not_answer === U1);
    F.seenAgo(q1, 3 * DAY);
    fails(['answer', q1, '--defaulted'], new RegExp(`the owner wrote in ${T1} \\(${U0}\\) with ${q1}'s answering chip, and ${q1}'s answer hasn't been recorded from it .*answer ${q1} --not-answer ${U0}`));
    // read too: then nothing is pending, and the question is theirs again with a whole window
    assert.match(F.sup(['answer', q1, '--not-answer', U0]), new RegExp(`marked ${U0} read: not the owner's answer to ${q1}\\. ${q1} is theirs again`));
    assert.deepEqual(pending(q1), []);
  });

  await sub("two planner threads: the older thread's turn may be marked first (the newest in its own thread), leaving the newer thread's pending", () => {
    const T1 = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const U0 = F.say(T1, 'What would yearly cost?');
    assert.equal(F.run(F.old, ['thread', 'resolve', T1], {}).status, 0);
    const T2 = F.start(planRef, 'Back to the plan', {}, { answering: q1 });
    const U1 = JSON.parse(F.owner(['thread', 'show', T2, '--json'])).turns[0].id;
    assert.match(F.sup(['answer', q1, '--not-answer', U0]), new RegExp(`marked ${U0} read: .*Still pending, so its default stays refused: ${T2} \\(${U1}\\)`));
    assert.deepEqual(pending(q1), [[U1, T2, false]]);
  });
});

test("planner-asks-1 round 23 (final U N2, final V N4; round 24, finals W and X F1): a mark clears by log order, not by the times on the turns; recording an instruction from a chip turn leaves it pending", async (t) => {
  const { F, ask, view, pending, fails, sub } = r23Fixture(t, 'planner-asks-r23-order');

  await sub("N2: a turn appended after the marked one, stamped before it, stays pending", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const U1 = F.say(T, 'What would yearly cost?');
    F.sup(['answer', q1, '--not-answer', U1]);
    assert.deepEqual(pending(q1), []);
    const U2 = F.say(T, 'Yearly then.');
    // its stamp before U1's (two Sends at once, the second waiting on the lock)
    F.editLine(U2, 'new', { at: new Date(Date.parse(F.lineOf(U1).at) - 1000).toISOString() });
    assert.deepEqual(pending(q1), [[U2, T, false]], 'pending: it was appended after the mark named U1');
    fails(['answer', q1, '--not-answer', U1], new RegExp(`--not-answer ${U1}: not a turn pending on ${q1}; pending: ${T} \\(${U2}\\)`));
  });

  await sub("N4, as round 24 has it: an instruction sent with the chip, recorded as a clause (thread ask --turn, then --said), stays pending until it is marked read", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const U = F.say(T, 'Also hold the plan merge until Friday.');
    assert.deepEqual(pending(q1), [[U, T, false]]);
    const ta = F.run(F.old, ['thread', 'ask', T, '--turn', U, '--kind', 'clarification', '--question', 'Hold the plan merge until Friday?', '--recommendation', 'yes', '--default', 'yes', '--stake', '1', '--urgency', '1', '--goal', F.goal], F.SUP);
    assert.equal(ta.status, 0, ta.err);
    assert.match(F.sup(['answer', ta.out.split('\n')[0], 'Yes', '--from-turn', U, '--said', 'Also hold the plan merge until Friday.']), /answered/);
    assert.deepEqual([view(q1).status, pending(q1)], ['open', [[U, T, false]]], 'q1 open, the turn still pending: a clause for another question never reads it for q1');
    assert.match(F.sup(['answer', q1, '--not-answer', U]), new RegExp(`marked ${U} read`));
    assert.deepEqual(pending(q1), [], 'marked read in the planner\'s thread: nothing pending');
  });
});

test('planner-asks-1 round 23, page (finals U and V, N1 and N2): the card names every pending turn and where it was written; the default line too; a long turn is "too long to link"', { skip: NO_STRIP }, async () => {
  const vm = await import('node:vm');
  const src = appText(...PENDING_FILES);
  const A = { id: 'u-1', thread: 't-card', own_thread: true, at: '2026-12-07T15:00:00.000Z', text: 'Yearly' };
  const B = { id: 'u-2', thread: 't-plan', at: '2026-12-07T15:05:00.000Z', text: 'How long is the trial?' };
  const q = (more = {}) => ({ id: 'q-1', status: 'open', kind: 'clarification', question: 'q-1?', default: 'monthly', deadline: '2026-12-08T15:00:00.000Z', asked_by: 'plan-pricing', ...more });
  const ctx = vm.createContext({ esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), when: (x) => `WHEN(${x})`, qDoor: () => false });
  const fn = (name) => { const i = src.indexOf(`\nfunction ${name}(`); return src.slice(i, src.indexOf('\n}\n', i) + 2); };
  vm.runInContext(`${['qPendingTurn', 'qPendingTurns', 'pendingPlace', 'pendingPlaces', 'plannerPending'].map((n) => dashLine(src, n)).join('')}${fn('qDefaultHtml')}\n;globalThis.api = { plannerPending, qDefaultHtml };`, ctx);
  const { api } = ctx;
  const card = api.plannerPending(q({ pending_turn: B, pending_turns: [A, B] }));
  assert.match(card, /data-pending-turn="u-1">You wrote in <a class="linkish" href="#talk\/t-card">this question's thread<\/a> with this question picked: <b>“Yearly”<\/b>/);
  assert.match(card, /data-pending-turn="u-2">You wrote in <a class="linkish" href="#talk\/t-plan">the planner's thread<\/a> with this question picked: <b>“How long is the trial\?”<\/b>/);
  assert.match(api.plannerPending(q({ pending_turn: A })), /You wrote in <a [^>]*>this question's thread<\/a>/, "an older server's pending_turn alone: still where it was written");
  assert.match(api.qDefaultHtml(q({ pending_turn: B, pending_turns: [A, B] })), /not before it has read what you wrote in this question's thread and in the planner's thread<\/p>/);
  assert.match(api.qDefaultHtml(q({ pending_turn: A, pending_turns: [A] })), /not before it has read what you wrote in this question's thread<\/p>/);
  // N1: the overflow rung is reached by a turn too long to keep its snapshot beside it
  assert.match(src, /u\.unlinked_why === 'overflow' \? 'too long to link; the supervisor will read it'/);
  assert.doesNotMatch(src, /too many open questions to link/);
});
