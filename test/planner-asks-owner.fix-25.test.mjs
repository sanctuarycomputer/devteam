// planner-asks-1, continued (split by review round, to keep each file well under run.mjs's 300 s watchdog): round 25,
// finals Y and Z at abdb2010. --rebind takes a turn sent with q1's chip to q2 only where q2 was before the owner when
// they wrote it: a naming of q2 written after their turn counts for nothing, by command or in a hand-edited log (Y F1,
// probe R2). A rebind gives the chip's question a whole default window again, as --not-answer does (Y N1). withdraw
// names the turns sent with its chip that nothing was recorded from (Y N2). The owner's card names another question's
// thread by that question's words, never its id (Z N1), and the alpha app's default line is held to index.html's
// (Z N2), with a visible skip on a Node that can't strip types (Z N3).
// The fixture is test/lib/planner-asks-fixture.mjs. Run with TMUX unset (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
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
const DAY = 86400000;
const ANS = 'Yearly, definitely.';

function r25Fixture(t, name) {
  const F = fixture(name);
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const view = (q) => JSON.parse(F.owner(['questions', '--id', q, '--json']))[0];
  const pending = (q) => (view(q).pending_turns ?? []).map((p) => [p.id, p.thread, !!p.own_thread]);
  const fails = (args, re, what = args.join(' ')) => { const r = F.run(F.old, args, F.SUP); assert.notEqual(r.status, 0, what); if (re) assert.match(r.err, re, what); return r.err; };
  const findings = (kind) => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === kind);
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const sub = (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  // the supervisor's own thread on q's card, its first turn naming q only (Y's R2, step 1)
  const cardThread = (q) => F.sup(['thread', 'new', '--subject', item(`question:${q}`), '--title', 'About the billing period', '--', `The planner leans monthly. Which do you want for ${q}?`]).split('\n')[0];
  // the supervisor names another question in that thread (Y's R2, step 4)
  const nameIn = (T, q) => { const r = F.run(F.old, ['thread', 'reply', T, `Also ${q}: per seat or flat?`, '--refs', `question:${q}`, '--off-subject', 'the planner asked this too'], F.SUP); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const rebind = (q, U) => ['answer', q, 'Yearly', '--from-turn', U, '--rebind', 'they wrote yearly, which is that question'];
  return { F, ask, view, pending, fails, findings, sub, cardThread, nameIn, rebind };
}

test("planner-asks-1 round 25 (final Y F1, N1): a rebind only to a question named before the owner's turn; it gives the chip's question a whole window again", async (t) => {
  const { F, ask, view, pending, fails, findings, sub, cardThread, nameIn, rebind } = r25Fixture(t, 'planner-asks-r25');

  await sub("R2: q2 named in q1's own thread only after the owner's chip turn there: --rebind to q2 is refused, and q1's default stays held by that turn", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const C = cardThread(q1);
    const U0 = F.say(C, ANS, {}, { answering: q1 });
    assert.equal(F.lineOf(U0).planner_named, q1, 'bound to q1');
    const before = new RegExp(`${q2} isn't a question of ${C} before ${U0}`);
    fails(rebind(q2, U0), before);
    nameIn(C, q2);
    fails(rebind(q2, U0), before, 'a naming after the turn makes it no reply to q2');
    assert.equal(view(q2).status, 'open');
    assert.deepEqual(pending(q1), [[U0, C, true]]);
    F.seenAgo(q1, 2 * DAY);
    fails(['answer', q1, '--defaulted'], new RegExp(`the owner wrote in ${C} \\(${U0}, ${q1}'s own thread\\) with ${q1}'s answering chip`));
  });

  await sub("R2, by hand: the same rebind resting on a naming edited to after the turn is flagged (thread-answer-unbound)", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const C = cardThread(q1);
    const U0 = F.say(C, ANS, {}, { answering: q1 });
    const N = nameIn(C, q2);
    const at = F.lineOf(N).at;
    // the naming dated before the owner's turn, so the kit takes the rebind; then put back as it was written
    F.editLine(N, 'new', { at: new Date(Date.parse(F.lineOf(U0).at) - 1000).toISOString() });
    assert.match(F.sup(rebind(q2, U0)), new RegExp(`answered ${q2}`));
    assert.deepEqual(findings('thread-answer-unbound'), [], 'a naming before the turn: nothing to flag');
    F.editLine(N, 'new', { at });
    const f = findings('thread-answer-unbound');
    assert.deepEqual(f.map((x) => x.subject), [q2]);
    assert.match(f[0].detail ?? f[0].what ?? JSON.stringify(f[0]), new RegExp(`rebinds a turn it can't \\(${q2} isn't a question of ${C} before ${U0}`));
  });

  await sub("control and N1: q2 named in q1's thread before the owner's turn: the rebind is taken, and q1's default waits a whole window from it", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const C = cardThread(q1);
    nameIn(C, q2);
    const U0 = F.say(C, ANS, {}, { answering: q1 });
    assert.equal(F.lineOf(U0).planner_named, q1);
    F.seenAgo(q1, 2 * DAY);
    const t0 = Date.now();
    assert.match(F.sup(rebind(q2, U0)), new RegExp(`answered ${q2}`));
    // (round 27, final AC N1: it is spent on q2, and, being in q1's own thread, still holds q1, so it is listed there as such)
    assert.deepEqual(pending(q1), [[U0, C, true]], 'the rebound turn is spent on q2, and held on q1');
    assert.equal(view(q1).pending_turns[0].spent_on, q2);
    assert.ok(Date.parse(view(q1).deadline) > t0 + 10 * 60000, `q1's deadline is a whole window from the rebind (${view(q1).deadline})`);
    fails(['answer', q1, '--defaulted'], new RegExp(`${q1} is a planner's question first seen here .*: its default waits`));
  });

  await sub("N1 in the planner's thread: a rebind there, then --seen-turn on the chip's question: refused until a whole window from the rebind", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const U = F.say(T, 'Yearly', {}, { answering: q2 });
    assert.equal(F.lineOf(U).planner_named, q2);
    F.seenAgo(q2, 2 * DAY);
    assert.match(F.sup(rebind(q1, U)), new RegExp(`answered ${q1}`));
    fails(['answer', q2, '--defaulted', '--seen-turn', U], new RegExp(`${q2} is a planner's question first seen here .*: its default waits`));
    // the rebind a whole window back (and the window the kit kept from it, wait_from, with it): the default stands
    // (the owner's turn read: --seen-turn)
    F.editLine(q1, 'set', { at: new Date(Date.now() - 2 * DAY).toISOString() }, (x) => typeof x.rebind === 'string');
    F.seenAgo(q2, 2 * DAY);
    assert.match(F.sup(['answer', q2, '--defaulted', '--seen-turn', U]), new RegExp(`defaulted ${q2}`));
  });
});

test("planner-asks-1 round 25 (final Y N2, final Z N1): withdraw names the unrecorded chip turns; another question's thread is named by its words", async (t) => {
  const { F, ask, view, sub, cardThread } = r25Fixture(t, 'planner-asks-r25-b');

  await sub("Y N2: withdraw over a chip turn in q1's own thread and one in the planner's: both named, in its output and on the act", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const C = cardThread(q1);
    const U0 = F.say(C, ANS, {}, { answering: q1 });
    const U1 = F.say(T, 'What would yearly cost?', {}, { answering: q1 });
    const out = F.sup(['withdraw', q1, '--reason', 'the plan changed']);
    assert.match(out, new RegExp(`^withdrew ${q1} over what the owner wrote with its chip, never recorded: ${C} \\(${U0}, ${q1}'s own thread\\) and in ${T} \\(${U1}\\)\\. Each now shows "not used for ${q1}"; read each \\(thread show ${C}, thread show ${T}\\) and tell them there`));
    const act = fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n')).filter((l) => l.includes('"withdraw-question"') && l.includes(q1)).map((l) => JSON.parse(l)).at(-1);
    // (round 26, final AB N1: the act is the owner's to read: their words and where, never an id; the ids stay in refs)
    assert.equal(act.what, `withdrew ${q1}: the plan changed; it closed over what you wrote with it picked, never recorded: “${ANS}” in its own thread, and “What would yearly cost?” in the planner's thread`);
    assert.deepEqual(act.refs, [q1, U0, U1]);
    assert.equal(view(q1).status, 'withdrawn');
  });

  await sub("Y N2: withdraw with nothing pending says only that it withdrew", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    assert.equal(F.sup(['withdraw', q1, '--reason', 'the plan changed']).split('\n')[0], `withdrew ${q1}`);
  });

  await sub("Z N1: a chip bound to q1 in q2's card thread carries q2's words (in_question_words), for the card to name it by", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const C2 = cardThread(q2);
    const U = F.say(C2, 'Yearly.', {}, { answering: q1 });
    assert.equal(F.lineOf(U).planner_named, q1);
    const p = view(q1).pending_turns;
    assert.deepEqual(p.map((x) => [x.id, x.in_question, x.in_question_words, x.thread_title]), [[U, q2, 'Per seat or flat?', 'About the billing period']]);
    const card = JSON.parse(F.owner(['dashboard-data'])).questions.find((x) => x.id === q1);
    assert.equal(card.pending_turns[0].in_question_words, 'Per seat or flat?');
  });
});

test("planner-asks-1 round 25, page and alpha app (final Z N1, N2, N3): another question's thread by its words or its title, never its id; the default line the same in both", { skip: NO_STRIP }, async (t) => {
  const vm = await import('node:vm');
  const src = appText(...PENDING_FILES);
  const A = { id: 'u-1', thread: 't-card', own_thread: true, at: '2026-12-07T15:00:00.000Z', text: 'Yearly' };
  const B = { id: 'u-2', thread: 't-plan', at: '2026-12-07T15:05:00.000Z', text: 'How long is the trial?' };
  const QW = { id: 'u-3', thread: 't-q2', in_question: 'q-20261207-150000000-plan-pricing', in_question_words: 'Per  seat\nor <b>flat</b>?', thread_title: 'About seats', at: '2026-12-07T15:10:00.000Z', text: 'Yearly.' };
  const QT = { id: 'u-4', thread: 't-q3', in_question: 'q-20261207-150100000-plan-pricing', thread_title: 'About & seats', at: '2026-12-07T15:11:00.000Z', text: 'Yearly.' };
  const QN = { id: 'u-5', thread: 't-q4', in_question: 'q-20261207-150200000-plan-pricing', at: '2026-12-07T15:12:00.000Z', text: 'Yearly.' };
  const q = (more = {}) => ({ id: 'q-1', status: 'open', kind: 'clarification', question: 'q-1?', default: 'monthly', deadline: '2026-12-08T15:00:00.000Z', asked_by: 'plan-pricing', ...more });
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const ctx = vm.createContext({ esc, when: (x) => `WHEN(${x})`, qDoor: (x) => x.kind === 'one-way-door' });
  const fn = (name) => { const i = src.indexOf(`\nfunction ${name}(`); return src.slice(i, src.indexOf('\n}\n', i) + 2); };
  vm.runInContext(`${['qPendingTurn', 'qPendingTurns', 'pendingWords', 'pendingPlace', 'pendingLast', 'pendingPlaces', 'plannerPending'].map((n) => dashLine(src, n)).join('')}${fn('qDefaultHtml')}\n;globalThis.api = { pendingPlace, pendingLast, plannerPending, qDefaultHtml };`, ctx);
  const { api } = ctx;
  // N1: by the question's words, else the thread's title, else plainly; never the id
  assert.equal(api.pendingPlace(QW), 'the thread on “Per seat or <b>flat</b>?”');
  assert.equal(api.pendingPlace(QT), 'the thread “About & seats”');
  assert.equal(api.pendingPlace(QN), "another question's thread");
  for (const p of [QW, QT, QN]) assert.doesNotMatch(api.plannerPending(q({ pending_turn: p, pending_turns: [p] })), /q-20261207/, 'no id on the card');
  // escaped where it goes into HTML; plain in the feed row, which escapes its line itself
  assert.match(api.plannerPending(q({ pending_turn: QW, pending_turns: [QW] })), /href="#talk\/t-q2">the thread on “Per seat or &#60;b&#62;flat&#60;\/b&#62;\?”<\/a> with this question picked/);
  assert.match(api.qDefaultHtml(q({ pending_turn: QT, pending_turns: [A, QT] })), /not before it has read what you wrote in this question's thread and in the thread “About &#38; seats”<\/p>/);
  assert.equal(api.pendingLast(q({ pending_turn: QW, pending_turns: [B, QW] })), 'You wrote in the thread on “Per seat or <b>flat</b>?”: “Yearly.”');
  // N2 and N3: the alpha app's copies, on a Node that strips TypeScript types; elsewhere a visible skip
  if (!process.features?.typescript) { t.skip('this Node strips no TypeScript types (22.18+, 23.6+): the alpha app\'s copies are unchecked here'); return; }
  const D = await import(new URL('../apps/dashboard/src/lib/data-inbox.ts', import.meta.url).href);
  const W = await import(new URL('../apps/dashboard/src/lib/words-plain.ts', import.meta.url).href);
  W.wireWords({ esc });
  // (the deadline's and the sent time's words are each side's own clock format)
  const norm = (s) => String(s).replace(/ by (?:WHEN\([^)]*\)|[^<]*?)(, the supervisor goes with)/, ' by WHEN$1').replace(/\(sent (?:WHEN\([^)]*\)|[^)]*)\)/g, '(sent)');
  const cases = [q({ pending_turn: B, pending_turns: [A, B] }), q({ pending_turn: QW, pending_turns: [A, QW] }), q({ pending_turn: QT, pending_turns: [QT] }), q({ pending_turn: QN, pending_turns: [B, QN] }), q({ pending_turn: A }), q(), q({ deadline: undefined, pending_turn: A }),
    q({ default: undefined, no_default: 'the <owner> decides' }), q({ default: undefined, kind: 'one-way-door' }), q({ default: undefined })];
  for (const c of cases) {
    const at = JSON.stringify(c.pending_turns ?? c.pending_turn ?? c.no_default ?? c.kind);
    assert.equal(norm(W.qDefaultHtml(c)), norm(api.qDefaultHtml(c)), `words-plain's qDefaultHtml: ${at}`);
    assert.equal(D.pendingLast(c), api.pendingLast(c), `data-inbox's pendingLast: ${at}`);
    assert.equal(norm(W.plannerPending(c)), norm(api.plannerPending(c)), `words-plain's plannerPending: ${at}`);
  }
  for (const p of [A, B, QW, QT, QN]) assert.equal(D.pendingPlace(p), api.pendingPlace(p));
  // qAnswer's default line is qDefaultHtml's (Z's mutant M-A went to the inline copy)
  const wsrc = cliRead(fs.readFileSync, fs, new URL('../apps/dashboard/src/lib/words-plain.ts', import.meta.url), 'utf8');
  assert.match(wsrc, /\n {2}const def = qDefaultHtml\(q\);\n/);
  assert.equal(wsrc.split('not before it has read what you wrote in').length, 2, 'one copy of the default line in words-plain.ts');
});
