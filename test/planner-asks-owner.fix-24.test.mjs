// planner-asks-1, continued (split by review round, to keep each file well under run.mjs's 300 s watchdog): round 24,
// finals W and X at b7294a70. A turn sent with a planner question's chip stops holding its default only when that
// question's own answer is recorded from it, or it closes (or, outside its own thread, the supervisor marks it read):
// an instruction's clause, a question about the turn (thread ask --turn) or a correction recorded from it for anything
// else leaves it pending, in every thread, and the card keeps showing their words. A hand-written corrected.turn reads
// nothing for the hold either (W N2). --seen-turn's newest goes by log order (X N4). A chip bound in another question's
// card thread is named as that question's thread (X N1), and the feed row's place is read, with the alpha app's copies
// held to index.html's words (X N2).
// The fixture is test/lib/planner-asks-fixture.mjs. Run with TMUX unset (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import { FEAT, item, DASH, dashLine, fixture } from './lib/planner-asks-fixture.mjs';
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
const BOTH = 'Yearly, definitely. Also hold the plan merge until Friday.';
const INSTR = 'Also hold the plan merge until Friday.';

function r24Fixture(t, name) {
  const F = fixture(name);
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const view = (q) => JSON.parse(F.owner(['questions', '--id', q, '--json']))[0];
  const pending = (q) => (view(q).pending_turns ?? []).map((p) => [p.id, p.thread, !!p.own_thread]);
  const fails = (args, re, what = args.join(' '), env = F.SUP) => { const r = F.run(F.old, args, env); assert.notEqual(r.status, 0, what); if (re) assert.match(r.err, re, what); return r.err; };
  const findings = (kind) => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === kind);
  const card = (q) => JSON.parse(F.owner(['dashboard-data'])).questions.find((x) => x.id === q);
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const sub = (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  // the supervisor's own thread on q's card, its first turn naming q (V's A3): the compose box there offers q's chip
  const cardThread = (q, names = q) => F.sup(['thread', 'new', '--subject', item(`question:${q}`), '--title', 'About the billing period', '--', `The planner leans monthly, per seat. Which do you want for ${names}?`]).split('\n')[0];
  // the supervisor asks about the owner's turn (thread ask --turn), as §6 says for an instruction sent with a chip
  const askAbout = (T, U) => { const r = F.run(F.old, ['thread', 'ask', T, '--turn', U, '--kind', 'clarification', '--question', 'Hold the plan merge until Friday?', '--recommendation', 'yes', '--default', 'yes', '--stake', '1', '--urgency', '1', '--goal', F.goal], F.SUP); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  // and records the instruction's clause from it, as that question's answer
  const recordInstruction = (T, U) => { const qa = askAbout(T, U); assert.match(F.sup(['answer', qa, 'Yes', '--from-turn', U, '--said', INSTR]), /answered/); return qa; };
  return { F, ask, view, pending, fails, findings, card, sub, cardThread, askAbout, recordInstruction };
}

test("planner-asks-1 round 24 (finals W and X, F1): a clause or a question recorded from a chip turn for anything else never reads it for its question, in any thread", async (t) => {
  const { F, ask, view, pending, fails, findings, card, sub, cardThread, askAbout, recordInstruction } = r24Fixture(t, 'planner-asks-r24');

  await sub("W1-own / X P2: an answer and an instruction in one turn in q1's own thread; the instruction recorded; q1's default is still refused, naming the turn, until its answer is recorded", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const C = cardThread(q1);
    assert.equal(F.chipIn(C)?.id, q1, "the card thread's compose box offers q1's chip");
    const U0 = F.say(C, BOTH);
    assert.equal(F.lineOf(U0).planner_named, q1, 'bound to q1');
    recordInstruction(C, U0);
    assert.equal(view(q1).status, 'open');
    assert.deepEqual(pending(q1), [[U0, C, true]], 'still pending: the clause recorded was for another question');
    assert.equal(card(q1).pending_turn?.text, BOTH, 'the card keeps showing their words');
    F.seenAgo(q1, 2 * DAY);
    const why = new RegExp(`the owner wrote in ${C} \\(${U0}, ${q1}'s own thread\\) with ${q1}'s answering chip, and ${q1}'s answer hasn't been recorded from it \\(an instruction or a question recorded from a turn leaves it pending\\)`);
    fails(['answer', q1, '--defaulted'], why);
    fails(['answer', q1, '--defaulted', '--seen-turn', U0], why);
    // its finding stays too, past the window
    F.editLine(U0, 'new', { at: ago(20 * 60000) });
    const f = findings('planner-answer-unrecorded');
    assert.deepEqual(f.map((x) => x.subject), [q1]);
    // (X N3: its fix ends with asking them there, never "ask them there, and answer them there")
    assert.match(f[0].suggestion, new RegExp(`a turn in ${q1}'s own thread is recorded, never marked read: if it isn't their answer, ask them there, naming ${q1} so their reply carries its chip: thread reply ${C} "<your question about ${q1}>" --refs question:${q1}, then answer ${q1} "<their answer>" --from-turn <their reply>$`));
    // its answer, the other clause of the same turn: recorded, nothing pending
    assert.match(F.sup(['answer', q1, 'Yearly', '--from-turn', U0]), new RegExp(`answered ${q1}`));
    assert.deepEqual([view(q1).status, view(q1).pending_turns], ['answered', undefined]);
  });

  await sub("W1-plan / X P2b: the same turn in the planner's thread; the instruction recorded; still pending, the default refused, --seen-turn or not", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const U = F.say(T, BOTH);
    assert.equal(F.lineOf(U).planner_named, q1);
    recordInstruction(T, U);
    assert.deepEqual(pending(q1), [[U, T, false]]);
    F.seenAgo(q1, 2 * DAY);
    const why = new RegExp(`the owner wrote in ${T} \\(${U}\\) with ${q1}'s answering chip, and ${q1}'s answer hasn't been recorded from it`);
    fails(['answer', q1, '--defaulted'], why);
    fails(['answer', q1, '--defaulted', '--seen-turn', U], why);
    assert.match(F.sup(['answer', q1, 'Yearly', '--from-turn', U]), new RegExp(`answered ${q1}`));
    assert.equal(view(q1).pending_turns, undefined);
  });

  await sub("W2: thread ask --turn alone about a chip turn in q1's own thread: still pending, and the default refused by its pending turn", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const C = cardThread(q1);
    const U0 = F.say(C, BOTH);
    askAbout(C, U0);
    assert.deepEqual(pending(q1), [[U0, C, true]]);
    F.seenAgo(q1, 2 * DAY);
    fails(['answer', q1, '--defaulted'], new RegExp(`the owner wrote in ${C} \\(${U0}, ${q1}'s own thread\\) with ${q1}'s answering chip`));
  });

  await sub("W N1: thread ask --turn alone about a chip turn in the planner's thread, then withdrawn: pending throughout, the card shows it, the finding stays", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const U = F.say(T, 'What would yearly cost? Also hold the plan merge until Friday.');
    const qa = askAbout(T, U);
    assert.deepEqual(pending(q1), [[U, T, false]], 'asked about: still pending');
    assert.equal(card(q1).pending_turn?.id, U);
    F.sup(['withdraw', qa, '--reason', 'asked in the thread instead']);
    assert.deepEqual(pending(q1), [[U, T, false]], 'withdrawn: still pending');
    F.editLine(U, 'new', { at: ago(20 * 60000) });
    assert.equal(card(q1).pending_turn?.id, U, "the owner's Inbox still shows what they wrote");
    const f = findings('planner-answer-unrecorded');
    assert.equal(f.length, 1);
    assert.match(f[0].suggestion, new RegExp(`answer ${q1} --not-answer ${U} \\(the question is theirs again, with a whole window\\), then answer them there$`));
    // read, and not their answer: the mark clears it
    F.sup(['answer', q1, '--not-answer', U]);
    assert.deepEqual(pending(q1), []);
  });
});

test("planner-asks-1 round 24 (final W N2, final X N1 and N4): a hand-written corrected.turn reads nothing; a chip in another question's card thread names it; --seen-turn's newest is by log order", async (t) => {
  const { F, ask, view, pending, fails, sub, cardThread } = r24Fixture(t, 'planner-asks-r24-b');
  // a supervisor's act, and a correction of it naming the owner's turn, written by hand (not the kit's form)
  const handCorrect = (U) => {
    const a = F.hand('supervisor', { type: 'act', id: `a-20261207-120000000-supervisor`, class: 'note', what: 'a note', refs: [], reversible: true }, 120000);
    F.hand('supervisor', { type: 'act', op: 'set', id: a, corrected: { turn: U, by: 'owner', why: 'hand-written' } }, 60000);
  };

  await sub("W N2: a hand-written supervisor line with corrected.turn naming a chip turn in q1's own thread: still pending, the default refused", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const C = cardThread(q1);
    const U0 = F.say(C, BOTH);
    handCorrect(U0);
    assert.deepEqual(pending(q1), [[U0, C, true]], 'a hand-written correction reads nothing for the hold');
    F.seenAgo(q1, 2 * DAY);
    fails(['answer', q1, '--defaulted'], new RegExp(`${U0}, ${q1}'s own thread`));
  });

  await sub("W N2, with no chip: a turn in q1's own thread with a hand-written corrected.turn still holds the default", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const C = cardThread(q1);
    const U0 = F.say(C, BOTH, {}, { chip: false });
    assert.deepEqual(pending(q1), [], 'no chip: not pending');
    handCorrect(U0);
    F.seenAgo(q1, 2 * DAY);
    fails(['answer', q1, '--defaulted'], new RegExp(`the owner wrote in ${C} \\(${U0}\\) since ${q1} was asked, and it may be their answer: .*ask them there about ${q1} and record their reply, naming ${q1} so their reply carries its chip: thread reply ${C} .*; or withdraw it; a turn in the question's own thread is never passed over`));
  });

  await sub("X N1: a chip bound to q1 in q2's card thread is pending with in_question q2, and may be marked read there (the help's 'any thread but the question's own')", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const C2 = cardThread(q2, `${q2} and ${q1}`);
    const U = F.say(C2, 'Yearly.', {}, { answering: q1 });
    assert.equal(F.lineOf(U).planner_named, q1, "bound to q1, in q2's thread");
    const p = view(q1).pending_turns;
    assert.deepEqual(p.map((x) => [x.id, x.thread, x.in_question ?? null, !!x.own_thread]), [[U, C2, q2, false]]);
    assert.match(F.sup(['answer', q1, '--not-answer', U]), new RegExp(`marked ${U} read`));
    assert.deepEqual(pending(q1), []);
  });

  await sub("X N4: --seen-turn names the newest turn in the planner's thread by log order, not by the times on the turns", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const U1 = F.say(T, 'What would yearly cost?', {}, { chip: false });
    const U2 = F.say(T, 'And the trial?', {}, { chip: false });
    // U2 appended after U1, stamped before it (two Sends at once, the second waiting on the lock)
    F.editLine(U2, 'new', { at: new Date(Date.parse(F.lineOf(U1).at) - 1000).toISOString() });
    F.seenAgo(q1, 2 * DAY);
    fails(['answer', q1, '--defaulted', '--seen-turn', U1], new RegExp(`--seen-turn ${U1}: the owner wrote again since \\(${U2} in ${T}\\)`));
    assert.match(F.sup(['answer', q1, '--defaulted', '--seen-turn', U2]), new RegExp(`defaulted ${q1}`));
  });
});

test('planner-asks-1 round 24, page and alpha app (final X N1 and N2): a chip turn in another question\'s thread is named so; the feed row reads its place; the alpha app says the same words', { skip: NO_STRIP }, async (t) => {
  const vm = await import('node:vm');
  const src = appText(...PENDING_FILES);
  const A = { id: 'u-1', thread: 't-card', own_thread: true, at: '2026-12-07T15:00:00.000Z', text: 'Yearly' };
  const B = { id: 'u-2', thread: 't-plan', at: '2026-12-07T15:05:00.000Z', text: 'How long  is\nthe trial?' };
  // (round 25, final Z N1: named by that question's words, in_question_words, never its id)
  const Q2 = { id: 'u-3', thread: 't-q2', in_question: 'q-20261207-150000000-plan-pricing', in_question_words: 'Per seat or flat?', at: '2026-12-07T15:10:00.000Z', text: 'Yearly.' };
  const BAD = { id: 'u-4', thread: 't-q2', in_question: '<b>x</b>', at: '2026-12-07T15:10:00.000Z', text: 'Yearly.' };
  const q = (more = {}) => ({ id: 'q-1', status: 'open', kind: 'clarification', question: 'q-1?', default: 'monthly', deadline: '2026-12-08T15:00:00.000Z', asked_by: 'plan-pricing', ...more });
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const when = (x) => `WHEN(${x})`;
  const ctx = vm.createContext({ esc, when, qDoor: () => false });
  const fn = (name) => { const i = src.indexOf(`\nfunction ${name}(`); return src.slice(i, src.indexOf('\n}\n', i) + 2); };
  vm.runInContext(`${['qPendingTurn', 'qPendingTurns', 'pendingWords', 'pendingPlace', 'pendingLast', 'pendingPlaces', 'plannerPending'].map((n) => dashLine(src, n)).join('')}${fn('qDefaultHtml')}\n;globalThis.api = { pendingPlace, pendingLast, plannerPending, qDefaultHtml };`, ctx);
  const { api } = ctx;
  // N1: another question's card thread (round 25: by its words)
  assert.match(api.plannerPending(q({ pending_turn: Q2, pending_turns: [Q2] })), /You wrote in <a class="linkish" href="#talk\/t-q2">the thread on “Per seat or flat\?”<\/a> with this question picked/);
  assert.match(api.qDefaultHtml(q({ pending_turn: Q2, pending_turns: [A, Q2] })), /not before it has read what you wrote in this question's thread and in the thread on “Per seat or flat\?”<\/p>/);
  assert.equal(api.pendingPlace(BAD), "another question's thread", 'an id is never shown');
  // N2: the feed row's last line names where the newest was written
  assert.equal(api.pendingLast(q({ pending_turn: B, pending_turns: [A, B] })), 'You wrote in the planner\'s thread: “How long is the trial?”');
  assert.equal(api.pendingLast(q({ pending_turn: A, pending_turns: [B, A] })), 'You wrote in this question\'s thread: “Yearly”');
  assert.equal(api.pendingLast(q({ pending_turn: Q2, pending_turns: [A, Q2] })), 'You wrote in the thread on “Per seat or flat?”: “Yearly.”');
  assert.equal(api.pendingLast(q({ pending_turn: A })), 'You wrote in this question\'s thread: “Yearly”', "an older server's pending_turn alone");
  assert.equal(api.pendingLast(q()), null);
  assert.equal(api.pendingLast(q({ status: 'answered', pending_turn: A })), null);
  // feedRows takes the row's last line from pendingLast
  const feed = fn('feedRows');
  assert.match(feed, /last: pendingLast\(q\) \?\? \(rec \? `Recommended: \$\{rec\.label\}` : ''\) \};/);
  // the alpha app's copies (lib/data-inbox.ts, lib/words-plain.ts, threads-panel/feed.ts) say the same words, on a Node
  // that strips TypeScript types (22.18+, 23.6+); the build (tsc) checks their types
  const feedTs = cliRead(fs.readFileSync, fs, new URL('../apps/dashboard/src/views/threads-panel/feed.ts', import.meta.url), 'utf8');
  assert.match(feedTs, /last: pendingLast\(q\) \?\? \(rec \? `Recommended: \$\{rec\.label\}` : ''\) \};/, 'feed.ts takes the row from data-inbox\'s pendingLast');
  // (round 25, final Z N3: a Node that can't strip types reports a skip, never a pass)
  if (!process.features?.typescript) { t.skip('this Node strips no TypeScript types (22.18+, 23.6+): the alpha app\'s copies are unchecked here'); return; }
  const D = await import(new URL('../apps/dashboard/src/lib/data-inbox.ts', import.meta.url).href);
  const W = await import(new URL('../apps/dashboard/src/lib/words-plain.ts', import.meta.url).href);
  W.wireWords({ esc });
  const cases = [q({ pending_turn: B, pending_turns: [A, B] }), q({ pending_turn: A, pending_turns: [B, A] }), q({ pending_turn: Q2, pending_turns: [A, Q2] }), q({ pending_turn: BAD, pending_turns: [BAD] }), q({ pending_turn: A }), q(),
    // (the place from pending_turns' newest, as index.html takes it, even where pending_turn disagrees)
    q({ pending_turn: A, pending_turns: [A, B] })];
  for (const c of cases) {
    assert.equal(D.pendingLast(c), api.pendingLast(c), `data-inbox's pendingLast: ${JSON.stringify(c.pending_turns ?? c.pending_turn ?? null)}`);
    assert.equal(W.plannerPending(c).replace(/\(sent (?:WHEN\([^)]*\)|[^)]*)\)/g, '(sent)'), api.plannerPending(c).replace(/\(sent (?:WHEN\([^)]*\)|[^)]*)\)/g, '(sent)'), `words-plain's plannerPending: ${JSON.stringify(c.pending_turns ?? null)}`);
  }
  for (const p of [A, B, Q2, BAD]) assert.equal(D.pendingPlace(p), api.pendingPlace(p));
});
