// planner-asks-1, continued (split by review round, to keep each file well under run.mjs's 300 s watchdog): round 27,
// finals AC and AD at 1f021640. A turn in q1's own thread recorded whole as q2's answer still holds q1, and now shows
// for q1: in its pending_turns (spent_on q2), on its card, in the output of recording q2, in metrics and in withdraw
// (AC N1, N2); a turn bound to a third question and rebound to q2 restarts q1's window too (AC N5, MX2). withdraw's act
// names another question's thread by that question's words, else the thread's title (AD N1). A turn's node in the
// lineage graph keeps its words as plain Unicode, with only what Mermaid's syntax reads swapped for a look-alike, never
// an entity code, which Mermaid 11 draws as literal text with the page's htmlLabels off (AD F1, N3).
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

function r27Fixture(t, name) {
  const F = fixture(name);
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const view = (q) => JSON.parse(F.owner(['questions', '--id', q, '--json']))[0];
  const fails = (args, re, what = args.join(' ')) => { const r = F.run(F.old, args, F.SUP); assert.notEqual(r.status, 0, `${what} should be refused: ${r.out}`); if (re) assert.match(r.err, re, what); return r.err; };
  const findings = (kind) => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === kind);
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const sub = (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  const cardThread = (q, title = 'About the billing period') => F.sup(['thread', 'new', '--subject', item(`question:${q}`), '--title', title, '--', `The planner leans monthly. Which do you want for ${q}?`]).split('\n')[0];
  const nameIn = (T, q) => { const r = F.run(F.old, ['thread', 'reply', T, `Also ${q}: per seat or flat?`, '--refs', `question:${q}`, '--off-subject', 'the planner asked this too'], F.SUP); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const actOf = (q) => fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n')).filter((l) => l.includes('"withdraw-question"') && l.includes(q)).map((l) => JSON.parse(l)).at(-1);
  return { F, ask, view, fails, findings, sub, cardThread, nameIn, actOf };
}

const SPENT = (q, C, U, q2) => new RegExp(`the owner wrote in ${q}'s own thread ${C} \\(${U}\\) since ${q} was asked, and it may be their answer to ${q} too, though it was recorded as ${q2}'s`);
const WINDOW = (q) => new RegExp(`${q} is a planner's question first seen here .*: its default waits`);

test("planner-asks-1 round 27 (final AC N1, N2, N5): a turn in q1's own thread recorded as q2's answer shows on q1, and a third question's rebind restarts q1's window", async (t) => {
  const { F, ask, view, fails, findings, sub, cardThread, nameIn, actOf } = r27Fixture(t, 'planner-asks-r27');

  await sub("AC N1 and N2: q1 lists the turn spent_on q2; recording q2 says so; metrics names it past the window; withdraw names it", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const C = cardThread(q1);
    nameIn(C, q2);
    const U = F.say(C, 'Yearly then. And per seat.');
    assert.equal(F.lineOf(U).planner_named, q2);
    // recording q2 from it tells the supervisor that it holds q1 too, now
    const rec = F.sup(['answer', q2, 'Per seat', '--from-turn', U]);
    assert.match(rec, new RegExp(`answered ${q2}`));
    assert.match(rec, new RegExp(`${U} is in ${q1}'s own thread \\(${C}\\), so ${q1}'s answer may be in it too, and it holds ${q1}'s default; one turn settles one question: ask them there about ${q1}`));
    // q1's view lists it, spent on q2, by q2's words; q2 has nothing pending
    const p = view(q1).pending_turns;
    assert.deepEqual(p?.map((x) => [x.id, x.thread, x.own_thread, x.spent_on, x.spent_on_words]), [[U, C, true, q2, 'Per seat or flat?']]);
    assert.equal(view(q2).pending_turns, undefined);
    const d = JSON.parse(F.owner(['dashboard-data'])).questions.find((x) => x.id === q1);
    assert.equal(d.pending_turn?.spent_on, q2, 'dashboard-data too');
    assert.match(F.sup(['questions']), new RegExp(`the owner wrote in ${C} \\(${q1}'s own thread\\) \\(${U}, [^)]+\\): "Yearly then\\. And per seat\\."; it was recorded as ${q2}'s answer, and ${q1}'s isn't recorded: its default waits; ask them there about ${q1}`));
    // --defaulted, past the window, keeps its own words for it (not the chip's)
    F.editLine(q2, 'set', { at: new Date(Date.now() - 2 * DAY).toISOString() }, (x) => x.turn === U);
    F.seenAgo(q1, 2 * DAY);
    fails(['answer', q1, '--defaulted'], SPENT(q1, C, U, q2));
    // the --not-answer move stays refused in its own thread
    fails(['answer', q1, '--not-answer', U], new RegExp(`it is in ${q1}'s own thread`));
    // metrics: none inside the window a thread turn waits; past it, a medium finding names it as recorded for q2
    assert.equal(findings('planner-answer-unrecorded').length, 0);
    F.editLine(U, 'new', { at: new Date(Date.now() - 20 * 60000).toISOString() });
    const f = findings('planner-answer-unrecorded');
    assert.deepEqual(f.map((x) => [x.severity, x.subject]), [['medium', q1]]);
    assert.match(f[0].detail, new RegExp(`the owner wrote in ${q1}'s own thread 2\\d min ago, in ${C} \\(${U}, ${q1}'s own thread, recorded as ${q2}'s answer\\), and ${q1}'s own answer hasn't been recorded`));
    assert.match(f[0].suggestion, new RegExp(`^thread show ${C}, then ask them in ${q1}'s own thread about ${q1} \\(${U} was recorded as ${q2}'s answer, and one turn settles one question\\) and record their reply`));
    assert.doesNotMatch(f[0].suggestion, new RegExp(`--from-turn ${U}`), 'never suggests recording the spent turn again');
    // withdraw names it, to the supervisor and on the act, in the owner's words
    const out = F.sup(['withdraw', q1, '--reason', 'the plan changed']);
    assert.match(out, new RegExp(`^withdrew ${q1} over what the owner wrote in its own thread, never recorded for it: ${C} \\(${U}, ${q1}'s own thread, recorded as ${q2}'s answer\\)\\. Read it \\(thread show ${C}\\) and tell them there`));
    const act = actOf(q1);
    assert.equal(act.what, `withdrew ${q1}: the plan changed; it closed over what you wrote in its own thread, never recorded for it: “Yearly then. And per seat.” in its own thread (recorded for “Per seat or flat?”)`);
    assert.deepEqual(act.refs, [q1, U]);
  });

  await sub("AC N2, mixed: a chip turn on q1 in the planner's thread and the spent one in its own thread, both named", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const C = cardThread(q1);
    nameIn(C, q2);
    const U = F.say(C, 'Per seat.');
    F.sup(['answer', q2, 'Per seat', '--from-turn', U]);
    const U1 = F.say(T, 'What would yearly cost?', {}, { answering: q1 });
    const out = F.sup(['withdraw', q1, '--reason', 'the plan changed']);
    assert.match(out, new RegExp(`^withdrew ${q1} over what the owner wrote with its chip or in its own thread, never recorded for it: ${C} \\(${U}, ${q1}'s own thread, recorded as ${q2}'s answer\\) and in ${T} \\(${U1}\\)\\. Each sent with its chip now shows "not used for ${q1}"; read each`));
    assert.equal(actOf(q1).what, `withdrew ${q1}: the plan changed; it closed over what you wrote with it picked or in its own thread, never recorded for it: “Per seat.” in its own thread (recorded for “Per seat or flat?”), and “What would yearly cost?” in the planner's thread`);
  });

  await sub("AC N5 (MX2): the turn in q1's own thread bound to a third question q3 and rebound to q2: q1's window restarts from the rebind, and it stays held", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const q3 = ask('Trial or no trial?');
    const C = cardThread(q1);
    nameIn(C, q2);
    nameIn(C, q3);
    const U = F.say(C, 'Per seat, yearly.');
    assert.equal(F.lineOf(U).planner_named, q3, "the chip was q3's, the newest naming");
    F.seenAgo(q1, 2 * DAY);
    F.seenAgo(q3, 2 * DAY);
    assert.match(F.sup(['answer', q2, 'Per seat', '--from-turn', U, '--rebind', 'they wrote per seat, which is that question']), new RegExp(`answered ${q2}`));
    // q1, whose own thread it is, and q3, the chip's: each a whole window from the rebind
    fails(['answer', q1, '--defaulted'], WINDOW(q1), "q1's window from the rebind");
    assert.ok(Date.parse(view(q1).deadline) > Date.now() + 10 * 60000, `q1's deadline is a whole window from the rebind (${view(q1).deadline})`);
    fails(['answer', q3, '--defaulted'], WINDOW(q3), "q3's window from the rebind");
    assert.deepEqual(view(q1).pending_turns?.map((x) => [x.id, x.spent_on]), [[U, q2]]);
    // past it, q1 stays held by their words in its own thread; q3, the chip's, defaults
    F.editLine(q2, 'set', { at: new Date(Date.now() - 2 * DAY).toISOString() }, (x) => x.turn === U);
    F.seenAgo(q1, 2 * DAY);
    F.seenAgo(q3, 2 * DAY);
    fails(['answer', q1, '--defaulted'], SPENT(q1, C, U, q2));
    assert.match(F.sup(['answer', q3, '--defaulted']), new RegExp(`defaulted ${q3}`));
  });
});

test("planner-asks-1 round 27 (final AD N1): withdraw's act names another question's thread by its words, else the thread's title", async (t) => {
  const { F, ask, sub, cardThread, nameIn, actOf } = r27Fixture(t, 'planner-asks-r27-b');

  await sub("MB: a chip turn in q2's card thread by q2's words; one in a thread on the goal by its title", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat <b>or</b> flat?');
    const C2 = cardThread(q2, 'About seats');
    nameIn(C2, q1);
    const U2 = F.say(C2, 'Yearly.');
    assert.equal(F.lineOf(U2).planner_named, q1);
    // a turn bound to q1 in a third place, a thread on the goal (by hand: no chip is offered there)
    const G = F.owner(['thread', 'new', '--title', 'Plan <i>talk</i> & "co"', '--subject', item(`goal:${F.goal}`), '--', 'Something else']).split('\n')[0];
    const UG = F.say(G, 'Monthly, maybe.', {}, { chip: false });
    F.editLine(UG, 'new', { planner_named: q1 });
    F.sup(['withdraw', q1, '--reason', 'the plan changed']);
    const act = actOf(q1);
    assert.equal(act.what, `withdrew ${q1}: the plan changed; it closed over what you wrote with it picked, never recorded: “Yearly.” in the thread on “Per seat <b>or</b> flat?”, and “Monthly, maybe.” in the thread “Plan <i>talk</i> & "co"”`);
    assert.deepEqual(act.refs, [q1, U2, UG]);
  });
});

test("planner-asks-1 round 27, page and alpha app (final AC N1): the card says a turn in its own thread was recorded for another question, and isn't its answer yet", { skip: NO_STRIP }, async (t) => {
  const vm = await import('node:vm');
  const src = appText(...PENDING_FILES);
  const S = { id: 'u-9', thread: 't-q1', own_thread: true, spent_on: 'q-2', spent_on_words: 'Per seat <b>or</b> flat?', at: '2026-12-07T15:10:00.000Z', text: 'Yearly & "per seat".' };
  const A = { id: 'u-1', thread: 't-plan', at: '2026-12-07T15:00:00.000Z', text: 'What would yearly cost?' };
  const q = (more = {}) => ({ id: 'q-1', status: 'open', kind: 'clarification', question: 'q-1?', default: 'monthly', deadline: '2026-12-08T15:00:00.000Z', asked_by: 'plan-pricing', ...more });
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const ctx = vm.createContext({ esc, when: (x) => `WHEN(${x})`, qDoor: (x) => x.kind === 'one-way-door' });
  const fn = (name) => { const i = src.indexOf(`\nfunction ${name}(`); return src.slice(i, src.indexOf('\n}\n', i) + 2); };
  vm.runInContext(`${['qPendingTurn', 'qPendingTurns', 'pendingWords', 'pendingPlace', 'pendingLast', 'pendingPlaces', 'pendingSpent', 'plannerPending'].map((n) => dashLine(src, n)).join('')}${fn('qDefaultHtml')}\n;globalThis.api = { plannerPending, qDefaultHtml, pendingLast };`, ctx);
  const { api } = ctx;
  assert.equal(api.plannerPending(q({ pending_turn: S, pending_turns: [S] })), `<div class="meta qv-pending" data-pending-turn="u-9">You wrote <b>${esc('“Yearly & "per seat".”')}</b> in <a class="linkish" href="#talk/t-q1">this question's thread</a> (sent WHEN(2026-12-07T15:10:00.000Z)); it was recorded for ${esc('“Per seat <b>or</b> flat?”')}; your answer to this question isn't recorded yet. The supervisor asks you there; you can answer here too.</div>`);
  assert.match(api.plannerPending(q({ pending_turn: S, pending_turns: [S] })).replace(S.spent_on_words, ''), /recorded for “Per seat &#60;b&#62;or&#60;\/b&#62; flat\?”/, 'escaped');
  assert.match(api.plannerPending(q({ pending_turn: S, pending_turns: [{ ...S, spent_on_words: null }] })), /it was recorded for “another question”/);
  assert.match(api.plannerPending(q({ pending_turn: S, pending_turns: [A, S] })), /You wrote in <a [^>]*>the planner's thread<\/a> with this question picked/, 'a chip turn beside it reads as before');
  assert.match(api.qDefaultHtml(q({ pending_turn: S, pending_turns: [S] })), /not before it has read what you wrote in this question's thread<\/p>/, 'the default line waits on it');
  if (!process.features?.typescript) { t.skip('this Node strips no TypeScript types (22.18+, 23.6+): the alpha app\'s copy is unchecked here'); return; }
  const W = await import(new URL('../apps/dashboard/src/lib/words-plain.ts', import.meta.url).href);
  W.wireWords({ esc });
  const norm = (s) => String(s).replace(/\(sent (?:WHEN\([^)]*\)|[^)]*)\)/g, '(sent)');
  for (const c of [q({ pending_turn: S, pending_turns: [S] }), q({ pending_turn: S, pending_turns: [A, S] }), q({ pending_turn: S, pending_turns: [{ ...S, spent_on_words: null, thread: undefined }] })]) assert.equal(norm(W.plannerPending(c)), norm(api.plannerPending(c)), `words-plain's plannerPending: ${JSON.stringify(c.pending_turns)}`);
});

test("planner-asks-1 round 27 (final AD F1, N3): a turn's node in the lineage graph keeps its words as Unicode; only what Mermaid's syntax reads is a look-alike", async () => {
  const vm = await import('node:vm');
  const dev = cliRead(fs.readFileSync, fs, new URL('../docs/devteam/scripts/devteam.mjs', import.meta.url), 'utf8');
  const fn = (name) => { const i = dev.indexOf(`\nfunction ${name}(`); return dev.slice(i, dev.indexOf('\n}\n', i) + 2); };
  const ctx = vm.createContext({});
  vm.runInContext(`${['UNSAFE_TEXT', 'UNSAFE_TEXT_ALL', 'LINEAGE_STAGES', 'LINEAGE_CLASS', 'mermaidText', 'MERMAID_LOOKALIKE', 'mermaidWords'].map((n) => dashLine(dev, n)).join('')}${fn('lineageMermaid')}\n;globalThis.api = { mermaidWords, lineageMermaid };`, ctx);
  const { mermaidWords, lineageMermaid } = ctx.api;
  // ordinary words as written (checked in Chromium with Mermaid 11.4.1: drawn as is)
  assert.equal(mermaidWords("Don't — Don’t café naïve … ½ #1 a|b [x] {y} (z) 100% C:\\path"), "Don't — Don’t café naïve … ½ #1 a|b [x] {y} (z) 100% C:\\path");
  // what Mermaid reads: quotes curl, tags and & and ; and markdown are look-alikes, %% is split
  assert.equal(mermaidWords('Yearly <img src=x onerror=alert(1)> & "q" #60; a;b'), 'Yearly \u2039img src=x onerror=alert(1)\u203a + \u201cq\u201d #60\u037e a\u037eb');
  assert.equal(mermaidWords('`md` **bold** say "x"y"'), '\u2018md\u2018 \u2217\u2217bold\u2217\u2217 say \u201cx\u201dy\u201d');
  assert.equal(mermaidWords('%%{init: {"theme":"forest"}}%% and %%% x'), '%\u200b%{init: {\u201ctheme\u201d:\u201dforest\u201d}}%\u200b% and %\u200b%\u200b% x');
  assert.equal(mermaidWords('a\n\tb\u202ec'), 'a b c', 'no newline, tab or bidi');
  assert.equal([...mermaidWords('é'.repeat(80))].length, 60, 'cut at 60');
  const hostile = [
    'Yearly <img src=x onerror=alert(1)> & "q" #1; a;b',
    'classDef x fill:#f00; <script>alert(2)</script>',
    'style n0 fill:#f00; then #60; #quot; &amp; &#60; #lt;',
    'end subgraph ]) --> n0 ]"] |x| `md` **bold** *it*',
    '%%{init: {"theme":"forest"}}%% click n0 call alert(3)',
    '}%% n9["x"] ; class n0 st_act ; n1 --> n0',
  ];
  const L = { nodes: [{ id: 'a-1', type: 'act', stage: 'act', label: 'withdrew it' }, ...hostile.map((w, i) => ({ id: `u-${i}`, type: 'turn', stage: 'observe', label: w }))], edges: hostile.map((_, i) => ({ from: `u-${i}`, to: 'a-1', why: 'cites' })) };
  const m = lineageMermaid(L);
  const turnLines = m.split('\n').filter((l) => /^n[1-9]\d*\[/.test(l));
  assert.equal(turnLines.length, hostile.length, 'one line per turn, nothing split off');
  for (const l of turnLines) {
    assert.match(l, /^n\d+\["[^"]*"\]$/, `one quoted label: ${l}`);
    assert.doesNotMatch(l, /[<>&;`*]|#\w+;|%%|style.*:\S*#.*;|classDef.*:\S*#.*;/, `nothing Mermaid reads: ${l}`);
  }
  assert.doesNotMatch(m, /%%/, 'no directive anywhere');
  assert.equal(m.split('\n').filter((l) => l.startsWith('subgraph ')).length, 2);
  assert.equal(m.split('\n').filter((l) => / -->\|cites\| n0$/.test(l)).length, hostile.length);
});
