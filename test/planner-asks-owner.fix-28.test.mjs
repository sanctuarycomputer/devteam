// planner-asks-1, continued (split by review round, to keep each file well under run.mjs's 300 s watchdog): round 28,
// finals AE and AF at 802b0fe1. In a card thread the owner started (no chip of its own), the kit's advice for a turn
// there recorded as another question's answer names the question when it asks them there (thread reply … --refs
// question:<q1>), so their reply carries q1's chip and is recorded; --defaulted never suggests recording a turn there
// that --from-turn would refuse (AE F1, probe P2). The dashboard's /api/threads folds a planner's questions, so the
// page has the Answering chip and the labels under the owner's turns as thread show has them (AF F1).
// The fixture is test/lib/planner-asks-fixture.mjs. Run with TMUX unset (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import vm from 'node:vm';
import { FEAT, item, DASH, dashLine, fixture } from './lib/planner-asks-fixture.mjs';
import { dashboardOnFreePort } from './lib/kit.mjs';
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
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// the move the kit advises for asking the owner about q in its own thread C
const NAME = (q, C) => new RegExp(esc(`naming ${q} so their reply carries its chip: thread reply ${C} "<your question about ${q}>" --refs question:${q}, then answer ${q} "<their answer>" --from-turn <their reply>`));

function r28Fixture(t, name) {
  const F = fixture(name);
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const view = (q) => JSON.parse(F.owner(['questions', '--id', q, '--json']))[0];
  const fails = (args, re, what = args.join(' ')) => { const r = F.run(F.old, args, F.SUP); assert.notEqual(r.status, 0, `${what} should be refused: ${r.out}`); if (re) assert.match(r.err, re, what); return r.err; };
  const ok = (args) => { const r = F.run(F.old, args, F.SUP); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err}`); return r.out; };
  const findings = (kind) => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === kind);
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const sub = (name, fn) => t.test(name, async () => { const snap = F.snapLog(); try { await fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  const nameIn = (T, q) => ok(['thread', 'reply', T, `Also ${q}: per seat or flat?`, '--refs', `question:${q}`, '--off-subject', 'the planner asked this too']).split('\n')[0];
  return { F, ask, view, fails, ok, findings, sub, nameIn };
}

test("planner-asks-1 round 28 (final AE F1, probe P2): in a card thread the owner started, the advice names q1 there, and their reply to it is recorded", async (t) => {
  const { F, ask, view, fails, ok, findings, sub, nameIn } = r28Fixture(t, 'planner-asks-r28-ae');

  await sub('P2: every place the kit advises asking them there names q1; the reply to that carries its chip and is recorded', () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    // the owner Shift-clicks q1's card: their own thread on it, with no chip (J2)
    const C = F.start(`question:${q1}`, 'Hmm, about this one.');
    assert.equal(F.chipIn(C), null, 'a card thread the owner started offers no chip of its own');
    nameIn(C, q2);
    const U = F.say(C, 'Yearly then. And per seat.');
    assert.equal(F.lineOf(U).planner_named, q2);
    // 1. the note printed when q2 is recorded from it
    const rec = ok(['answer', q2, 'Per seat', '--from-turn', U]);
    assert.match(rec, new RegExp(`ask them there about ${q1} and record their reply, ${NAME(q1, C).source}`));
    // 2. questions
    assert.match(F.sup(['questions']), new RegExp(`it was recorded as ${q2}'s answer, and ${q1}'s isn't recorded: its default waits; ask them there about ${q1} and record their reply, ${NAME(q1, C).source}`));
    // 3. --defaulted, past the window
    F.editLine(q2, 'set', { at: new Date(Date.now() - 2 * DAY).toISOString() }, (x) => x.turn === U);
    F.seenAgo(q1, 2 * DAY);
    fails(['answer', q1, '--defaulted'], new RegExp(`though it was recorded as ${q2}'s and one turn settles one question: ask them there about ${q1} and record their reply, ${NAME(q1, C).source}`));
    // 4 and 5. the finding, past the wait, and its moves (pendingMoves)
    F.editLine(U, 'new', { at: new Date(Date.now() - 20 * 60000).toISOString() });
    const f = findings('planner-answer-unrecorded');
    assert.deepEqual(f.map((x) => x.subject), [q1]);
    assert.match(f[0].suggestion, new RegExp(`and one turn settles one question\\) and record their reply, ${NAME(q1, C).source}`));
    // the supervisor asks there with no naming (round 27's advice read literally): the owner's reply carries no chip
    // (nothing is owed here once U is recorded, so a bare reply needs a why; it names no question all the same)
    ok(['thread', 'reply', C, `About ${q1}: monthly or yearly?`, '--off-subject', 'asking them about this question']);
    assert.equal(F.chipIn(C), null, 'q2 is closed and nothing here named q1');
    const V0 = F.say(C, 'Yearly.');
    assert.equal(F.lineOf(V0).planner_named, '');
    fails(['answer', q1, 'Yearly', '--from-turn', V0], new RegExp(`answered no question`));
    // --defaulted never advises recording it (--from-turn refuses it): it names q1 there
    const why = fails(['answer', q1, '--defaulted'], new RegExp(`the owner wrote in ${C} \\(${V0}\\) since ${q1} was asked, and it may be their answer: read it \\(thread show ${C}\\)\\. It is in ${q1}'s own thread, and their write there answered no question \\(it carried no chip, or one the kit couldn't bind\\), so it isn't recorded for ${q1} as it stands: ask them there about ${q1} and record their reply, ${NAME(q1, C).source}`));
    assert.doesNotMatch(why, new RegExp(`--from-turn ${V0}`));
    // the advised move: the reply names q1, the chip is back, and their reply is recorded
    ok(['thread', 'reply', C, `About ${q1}: monthly or yearly?`, '--refs', `question:${q1}`]);
    assert.equal(F.chipIn(C)?.id, q1);
    const V = F.say(C, 'Yearly.');
    assert.equal(F.lineOf(V).planner_named, q1);
    assert.match(ok(['answer', q1, 'Yearly', '--from-turn', V]), new RegExp(`answered ${q1}`));
    assert.equal(view(q1).status, 'answered');
  });

  await sub("--defaulted on a turn in q1's own thread written with another open question's chip: names q1 there, or --rebind, never a bare --from-turn", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const C = F.start(`question:${q1}`, 'Hmm, about this one.');
    nameIn(C, q2);
    const U = F.say(C, 'Per seat, I think.');
    assert.equal(F.lineOf(U).planner_named, q2);
    F.seenAgo(q1, 2 * DAY);
    F.seenAgo(q2, 2 * DAY);
    const why = fails(['answer', q1, '--defaulted'], new RegExp(`It is in ${q1}'s own thread, and their write there answered ${q2} \\(its chip\\), not ${q1}, so it isn't recorded for ${q1} as it stands \\(unless it answers ${q1} after all: answer ${q1} "<their answer>" --from-turn ${U} --rebind "<why>"\\): ask them there about ${q1} and record their reply, ${NAME(q1, C).source}`));
    assert.doesNotMatch(why, new RegExp(`record it with answer ${q1} "<their answer>" --from-turn ${U}`));
  });
});

test("planner-asks-1 round 28 (final AE N1): a turn in q1's own thread the owner took back for q1 (--unrebind), then recorded as q2's answer, isn't held on q1", async (t) => {
  const { F, ask, view, ok, sub, nameIn } = r28Fixture(t, 'planner-asks-r28-ae-n1');

  await sub('the take-back alone keeps it off q1', () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const C = F.start(`question:${q1}`, 'Hmm, about this one.');
    nameIn(C, q2);
    const U = F.say(C, 'Yearly then. And per seat.');
    assert.equal(F.lineOf(U).planner_named, q2);
    ok(['answer', q1, 'Yearly', '--from-turn', U, '--rebind', 'they wrote yearly, which is this question']);
    assert.match(F.owner(['answer', q1, '--unrebind']), new RegExp(`${q1} is open again`));
    const rec = ok(['answer', q2, 'Per seat', '--from-turn', U]);
    assert.match(rec, new RegExp(`answered ${q2}`));
    assert.doesNotMatch(rec, new RegExp(`ask them there about ${q1}`), 'the owner said it was not their answer to q1');
    assert.equal(view(q1).pending_turns, undefined, 'not listed on q1, spent or not');
  });
});

// the labels under the owner's turns, and the chip, as a reader gives them
const labels = (v) => ({ answering: v?.answering ?? null, turns: (v?.turns ?? []).map((u) => ({ id: u.id, answers: u.answers ?? null, answered: u.answered ?? null, unused: u.unused ?? null, unlinked: u.unlinked ?? null, sent_for: u.sent_for ?? null })) });

test("planner-asks-1 round 28 (final AF F1): /api/threads gives the page the Answering chip and the labels under the owner's turns, as thread show does", async (t) => {
  const { F, ask, ok, sub, nameIn } = r28Fixture(t, 'planner-asks-r28-af');

  await sub('the planner thread and a card thread, read through a running dashboard', async () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const q3 = ask('Trial: 14 or 30 days?');
    const C = ok(['thread', 'new', '--subject', item(`question:${q1}`), '--title', 'About the billing period', '--', `The planner leans monthly. Which do you want for ${q1}?`]).split('\n')[0];
    nameIn(C, q2);
    const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
    try {
      const api = async () => { const r = await fetch(`http://127.0.0.1:${port}/api/threads`, { headers: { 'sec-fetch-site': 'same-origin' } }); assert.equal(r.status, 200); return (await r.json()).threads; };
      const show = (id) => JSON.parse(F.owner(['thread', 'show', id, '--json']));
      const same = async (what) => { const a = await api(); for (const id of [T, C]) assert.deepEqual(labels(a.find((x) => x.id === id)), labels(show(id)), `${what}: ${id}`); return a; };
      // the chips, before any owner turn: the planner's thread's newest naming, and q2 named in q1's card thread
      let a = await same('before');
      assert.equal(a.find((x) => x.id === C).answering?.id, q2, "q1's card thread offers q2, named there");
      assert.ok(a.find((x) => x.id === T).answering?.id, "the planner's thread offers a chip");
      // the owner writes with q2's chip in the card thread, q1's in the planner's thread, then q3's
      const U = F.say(C, 'Yearly then. And per seat.');
      const U1 = F.say(T, 'What would yearly cost?', {}, { answering: q1 });
      const U3 = F.say(T, '30 days.', {}, { answering: q3 });
      a = await same('sent');
      const turn = (id, th) => a.find((x) => x.id === th).turns.find((u) => u.id === id);
      assert.equal(turn(U, C).answers, q2);
      assert.equal(turn(U1, T).answers, q1);
      assert.equal(turn(U3, T).answers, q3);
      // recorded: answered; q1 withdrawn: the turn sent with its chip shows it wasn't used
      ok(['answer', q2, 'Per seat', '--from-turn', U]);
      ok(['answer', q3, '30 days', '--from-turn', U3]);
      ok(['withdraw', q1, '--reason', 'the plan changed']);
      a = await same('recorded');
      assert.deepEqual([turn(U, C).answered, turn(U3, T).answered, turn(U1, T).unused], [true, true, q1]);
    } finally { await dash.stop(); }
  });

  await sub("no planner thread, and a supervisor's own question named in a planner question's card thread: /api/threads offers the same chips", async () => {
    // the planner's thread is never started here: q1 and q2 are named in no thread of the planner's
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    // the owner Shift-clicks q1's card; the supervisor names q2 there, then its own Inbox question
    const C = F.start(`question:${q1}`, 'Hmm, about this one.');
    nameIn(C, q2);
    const qS = ok(['ask', '--question', 'Ship the pricing page this week?', '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'No' }]), '--recommendation', 'Yes', '--goal', F.goal, '--stake', '1', '--urgency', '1']).split('\n')[0];
    ok(['thread', 'reply', C, `And ${qS}: ship it this week?`, '--refs', `question:${qS}`, '--off-subject', 'my own question, on the same page']);
    const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/threads`, { headers: { 'sec-fetch-site': 'same-origin' } });
      const v = (await r.json()).threads.find((x) => x.id === C);
      const s = JSON.parse(F.owner(['thread', 'show', C, '--json']));
      assert.deepEqual(labels(v), labels(s));
      assert.deepEqual(v.answering?.choices?.map((c) => c.id), [qS, q2], "the supervisor's question, newest, then q2");
    } finally { await dash.stop(); }
  });
});

test("planner-asks-1 round 28 (final AF N1): the feed row's last line says a turn in this question's thread was recorded for another question, in the page and the alpha app alike", { skip: NO_STRIP }, async (t) => {
  const src = appText(...PENDING_FILES);
  const ctx = vm.createContext({});
  vm.runInContext(`${['qPendingTurn', 'qPendingTurns', 'pendingWords', 'pendingPlace', 'pendingLast'].map((n) => dashLine(src, n)).join('')}\n;globalThis.api = { pendingLast };`, ctx);
  const { api } = ctx;
  const S = { id: 'u-1', thread: 't-c', own_thread: true, at: '2026-12-08T01:00:00.000Z', text: 'Yearly then.', spent_on: 'q-2', spent_on_words: 'Per seat  or <b>flat</b>?' };
  const N = { ...S, spent_on_words: null };
  const A = { id: 'u-2', thread: 't-c', own_thread: true, at: '2026-12-08T01:00:00.000Z', text: 'Yearly' };
  const q = (more = {}) => ({ id: 'q-1', status: 'open', ...more });
  const cases = [q({ pending_turn: S, pending_turns: [S] }), q({ pending_turn: N, pending_turns: [N] }), q({ pending_turn: A, pending_turns: [S, A] })];
  assert.equal(api.pendingLast(cases[0]), "You wrote in this question's thread: “Yearly then.” (recorded for “Per seat or <b>flat</b>?”)");
  assert.equal(api.pendingLast(cases[1]), "You wrote in this question's thread: “Yearly then.” (recorded for “another question”)");
  assert.equal(api.pendingLast(cases[2]), "You wrote in this question's thread: “Yearly”", 'only when the newest was recorded for another');
  if (!process.features?.typescript) { t.skip('this Node strips no TypeScript types (22.18+, 23.6+): the alpha app\'s copy is unchecked here'); return; }
  const D = await import(new URL('../apps/dashboard/src/lib/data-inbox.ts', import.meta.url).href);
  for (const c of cases) assert.equal(D.pendingLast(c), api.pendingLast(c), `data-inbox's pendingLast: ${JSON.stringify(c.pending_turn)}`);
});
