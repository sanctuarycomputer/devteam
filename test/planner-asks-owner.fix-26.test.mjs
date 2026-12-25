// planner-asks-1, continued (split by review round, to keep each file well under run.mjs's 300 s watchdog): round 26,
// finals AA and AB at 59b5ef7f. A turn in q1's own card thread holds q1's default until q1's own answer is recorded or q1
// closes: another question's whole answer recorded from it, with --rebind or without, doesn't release it, and q1 waits a
// whole window again from that record (AA F1). rebindWhy orders a naming by the thread's order (turnAt), strictly before
// the owner's turn (AA N1). withdraw's act names the owner's words and where, never an id, apart from its reason, and the
// act page names a turn by its words (AB N1); a turn's node in the lineage graph keeps its words, as Mermaid's entity
// codes (AB N2); a pending turn line wraps a long word (AB N4).
// The fixture is test/lib/planner-asks-fixture.mjs. Run with TMUX unset (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import { FEAT, P, item, DASH, dashLine, fixture } from './lib/planner-asks-fixture.mjs';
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

function r26Fixture(t, name) {
  const F = fixture(name);
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const view = (q) => JSON.parse(F.owner(['questions', '--id', q, '--json']))[0];
  const fails = (args, re, what = args.join(' ')) => { const r = F.run(F.old, args, F.SUP); assert.notEqual(r.status, 0, `${what} should be refused: ${r.out}`); if (re) assert.match(r.err, re, what); return r.err; };
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const sub = (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  const cardThread = (q) => F.sup(['thread', 'new', '--subject', item(`question:${q}`), '--title', 'About the billing period', '--', `The planner leans monthly. Which do you want for ${q}?`]).split('\n')[0];
  const nameIn = (T, q) => { const r = F.run(F.old, ['thread', 'reply', T, `Also ${q}: per seat or flat?`, '--refs', `question:${q}`, '--off-subject', 'the planner asked this too'], F.SUP); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const rebind = (q, U) => ['answer', q, 'Yearly', '--from-turn', U, '--rebind', 'they wrote yearly, which is that question'];
  // the whole record from U a whole window back (the line's at), and q's first sight with it
  const recordAgo = (rec, U, q) => { F.editLine(rec, 'set', { at: new Date(Date.now() - 2 * DAY).toISOString() }, (x) => x.turn === U); F.seenAgo(q, 2 * DAY); };
  return { F, ask, view, fails, sub, cardThread, nameIn, rebind, recordAgo };
}

const WINDOW = (q) => new RegExp(`${q} is a planner's question first seen here .*: its default waits`);
const SPENT = (q, C, U, q2) => new RegExp(`the owner wrote in ${q}'s own thread ${C} \\(${U}\\) since ${q} was asked, and it may be their answer to ${q} too, though it was recorded as ${q2}'s and one turn settles one question: ask them there about ${q}`);

test("planner-asks-1 round 26 (final AA F1): a turn in q1's own thread holds q1 after another question's whole answer is recorded from it", async (t) => {
  const { F, ask, view, fails, sub, cardThread, nameIn, rebind, recordAgo } = r26Fixture(t, 'planner-asks-r26');

  await sub("AA's A2: q2 named in q1's thread, the owner answers both there with q2's chip, q2 is recorded whole: q1's default is still held, then a whole window, then held; their reply there settles q1", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const C = cardThread(q1);
    nameIn(C, q2);
    const U = F.say(C, 'Yearly then. And per seat.');
    assert.equal(F.lineOf(U).planner_named, q2, "the chip was q2's, the newest naming");
    F.seenAgo(q1, 2 * DAY);
    fails(['answer', q1, '--defaulted'], /it may be their answer/, 'held before any record');
    assert.match(F.sup(['answer', q2, 'Per seat', '--from-turn', U]), new RegExp(`answered ${q2}`));
    fails(['answer', q1, 'Yearly', '--from-turn', U], /one turn settles one question/);
    // a whole window again from the record (reboundOffAt), then still held by the turn (unreadOwnerWords)
    fails(['answer', q1, '--defaulted'], WINDOW(q1), 'a whole window from the record');
    assert.ok(Date.parse(view(q1).deadline) > Date.now() + 10 * 60000, `q1's deadline is a whole window from the record (${view(q1).deadline})`);
    recordAgo(q2, U, q1);
    fails(['answer', q1, '--defaulted'], SPENT(q1, C, U, q2), 'past the window, still held by their words in its own thread');
    assert.equal(view(q1).status, 'open');
    // the supervisor asks there; the owner's reply, with q1's chip, is recorded: q1 closes
    F.sup(['thread', 'reply', C, `For ${q1}: monthly or yearly?`, '--refs', `question:${q1}`]);
    const U2 = F.say(C, 'Yearly.');
    assert.equal(F.lineOf(U2).planner_named, q1);
    assert.match(F.sup(['answer', q1, 'Yearly', '--from-turn', U2]), new RegExp(`answered ${q1}`));
    assert.equal(view(q1).status, 'answered');
  });

  await sub("the --rebind variant: the owner's chip turn on q1 in q1's own thread, rebound to q2 (named there first): q1 stays held past the rebind's window", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const C = cardThread(q1);
    nameIn(C, q2);
    const U0 = F.say(C, 'Yearly, definitely.', {}, { answering: q1 });
    assert.equal(F.lineOf(U0).planner_named, q1);
    F.seenAgo(q1, 2 * DAY);
    assert.match(F.sup(rebind(q2, U0)), new RegExp(`answered ${q2}`));
    fails(['answer', q1, '--defaulted'], WINDOW(q1));
    recordAgo(q2, U0, q1);
    fails(['answer', q1, '--defaulted'], SPENT(q1, C, U0, q2), 'past the window, still held');
    assert.equal(view(q1).status, 'open');
  });

  await sub("control: the same turn in the planner's thread (not q1's own): once q2 is recorded whole from it, q1 has no hold from it", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const U = F.say(T, 'Per seat.', {}, { answering: q2 });
    F.seenAgo(q1, 2 * DAY);
    assert.match(F.sup(['answer', q2, 'Per seat', '--from-turn', U]), new RegExp(`answered ${q2}`));
    // their newest turn in the planner's thread still asks for --seen-turn, as before
    fails(['answer', q1, '--defaulted'], new RegExp(`apply the default with --seen-turn ${U}`));
    assert.match(F.sup(['answer', q1, '--defaulted', '--seen-turn', U]), new RegExp(`defaulted ${q1}`));
  });
});

test("planner-asks-1 round 26 (final AA N1): rebindWhy orders a naming by the thread's order (turnAt), strictly before the owner's turn", async (t) => {
  const { F, ask, fails, sub, cardThread, nameIn, rebind } = r26Fixture(t, 'planner-asks-r26-b');

  await sub("MA: a planner's naming of q1 in q2's thread whose line is dated before the owner's turn, but which the kit first sees after it: no rebind", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const C2 = cardThread(q2);
    const U = F.say(C2, 'Yearly.', {}, { answering: q2 });
    assert.equal(F.lineOf(U).planner_named, q2);
    // written by hand after their turn, dated before it: 1 ms after the planner's newest line
    F.handAfter(P, { type: 'turn', thread: C2, text: `Also ${q1}: monthly or yearly?`, refs: [`question:${q1}`] }, { before: F.lineOf(U).at });
    fails(rebind(q1, U), new RegExp(`${q1} isn't a question of ${C2} before ${U}`));
  });

  await sub("MB: the supervisor's naming of q1 at the very time of the owner's turn is not before it: no rebind; a millisecond earlier, it is", () => {
    F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const C2 = cardThread(q2);
    const U = F.say(C2, 'Yearly.', {}, { answering: q2 });
    const N = nameIn(C2, q1);
    F.editLine(N, 'new', { at: F.lineOf(U).at });
    fails(rebind(q1, U), new RegExp(`${q1} isn't a question of ${C2} before ${U}`));
    F.editLine(N, 'new', { at: new Date(Date.parse(F.lineOf(U).at) - 1).toISOString() });
    assert.match(F.sup(rebind(q1, U)), new RegExp(`answered ${q1}`));
  });
});

test("planner-asks-1 round 26 (final AB N1, N2): withdraw's act in the owner's words, never an id; its page and graph show their turns' words", async (t) => {
  const { F, ask, sub, cardThread } = r26Fixture(t, 'planner-asks-r26-c');

  await sub("N1 and N2 on a fleet: the act's words, its cited turns' threads, and the turn's node in the graph", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const C = cardThread(q1);
    const U0 = F.say(C, 'Yearly … <b>bold</b> & "so"', {}, { answering: q1 });
    const U1 = F.say(T, `What would yearly cost? ${'x'.repeat(100)}`, {}, { answering: q1 });
    F.sup(['withdraw', q1, '--reason', 'the plan changed']);
    const act = fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n')).filter((l) => l.includes('"withdraw-question"') && l.includes(q1)).map((l) => JSON.parse(l)).at(-1);
    assert.equal(act.what, `withdrew ${q1}: the plan changed; it closed over what you wrote with it picked, never recorded: “Yearly … <b>bold</b> & "so"” in its own thread, and “What would yearly cost? ${'x'.repeat(55)}…” in the planner's thread`);
    assert.doesNotMatch(act.what, /\b[tu]-\d{8}-/, 'no thread or turn id');
    assert.deepEqual(act.refs, [q1, U0, U1], 'the ids stay in refs');
    const peek = JSON.parse(F.owner(['peek', 'act', act.id, '--json']));
    assert.deepEqual([peek.cited[U0].type, peek.cited[U0].thread, peek.cited[U1].thread], ['turn', C, T]);
    // the turn's node keeps its words as plain Unicode, which Mermaid draws as is; what its syntax reads is a
    // look-alike (round 27, final AD F1: never an entity code, which it draws as literal text)
    const m = peek.lineage_mermaid;
    assert.match(m, /\n\s*n\d+\["Yearly … ‹b›bold‹\/b› \+ “so”"\]\n/);
    assert.doesNotMatch(m, /#\d+;/);
  });
});

test("planner-asks-1 round 26, page and alpha app (final AB N1, N4): a cited turn by its words, escaped and cut at 80, the same in both; a pending turn line wraps", { skip: NO_STRIP }, async () => {
  const vm = await import('node:vm');
  const src = appText('views/peeks/props.ts');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const ctx = vm.createContext({ esc, who: (x) => `WHO(${x})` });
  vm.runInContext(`${dashLine(src, 'turnRef')}\n;globalThis.api = { turnRef };`, ctx);
  const { turnRef } = ctx.api;
  const long = `Yearly <b>bold</b> & ${'y'.repeat(100)}`;
  assert.equal(turnRef({ type: 'turn', thread: 't-1 x', created_by: 'owner', text: long }), `<a class="linkish" href="#talk/t-1%20x">${esc(`“${long.slice(0, 79)}…”`)}</a> <span class="muted">what you wrote</span>`);
  assert.equal(turnRef({ type: 'turn', thread: 't-2', created_by: 'plan-pricing', text: 'Short\n one' }), '<a class="linkish" href="#talk/t-2">“Short one”</a> <span class="muted">WHO(plan-pricing)</span>');
  assert.equal(turnRef({ type: 'act', text: 'x' }), null);
  assert.equal(turnRef(undefined), null);
  // the act's About list and What it cites use it, in the page and the alpha app
  const props = cliRead(fs.readFileSync, fs, new URL('../apps/dashboard/src/views/peeks/props.ts', import.meta.url), 'utf8');
  const records = cliRead(fs.readFileSync, fs, new URL('../apps/dashboard/src/views/peek-kinds/records.ts', import.meta.url), 'utf8');
  assert.match(props, /\n {2}act: \{[^\n]*refs: \(v: Loose, c: Loose\) => list\(v, \(x: Loose\) => turnRef\(c\.peek\?\.cited\?\.\[x\]\) \?\? /);
  assert.match(props, /\n {2}const c = \{ id, record: r, set_by: r\?\.set_by \?\? \{\}, peek, \.\.\.ctx \};\n/);
  assert.match(records, /=> turnRef\(x\) \? `<li>\$\{turnRef\(x\)\}<\/li>` : /);
  // N4: a long unbroken word in a pending turn line wraps on a narrow card
  const css = cliRead(fs.readFileSync, fs, new URL('../apps/dashboard/src/views/threads-panel/qt.css', import.meta.url), 'utf8');
  for (const s of [css]) assert.match(s, /\n\.qv-pending \{ overflow-wrap: anywhere; \}\n/);
});
