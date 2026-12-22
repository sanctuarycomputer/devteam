// planner-asks-1, continued (split from test/planner-asks-owner.test.mjs, and again by review round, to keep
// each file well under run.mjs's 300 s watchdog): round 20, finals O and P at 94531636. The fixture is
// test/lib/planner-asks-fixture.mjs. Run with TMUX unset (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import { hasTmux, threadsFixture, write } from './lib/kit.mjs';
import { FEAT, P, PLANNER, sleep, CLARIFY, DASH, CHIP_PARTS, dashFn, freshTL, fixture } from './lib/planner-asks-fixture.mjs';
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
const LINE_MAX = 4096;

// shared by the cases below: a fixture with helpers of round 20's
function r20Fixture(t, name) {
  const F = fixture(name);
  t.after(() => F.done());
  const ask = (q, env = PLANNER) => { const r = F.run(F.old, CLARIFY(q, ['--goal', F.goal]), env); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const show = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
  const turnOf = (T, U) => show(T).turns.find((x) => x.id === U);
  const fails = (args, re, what = args.join(' '), env = F.SUP) => { const r = F.run(F.old, args, env); assert.notEqual(r.status, 0, what); if (re) assert.match(r.err, re, what); return r.err; };
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const sub = (name, fn, opts = {}) => t.test(name, opts, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  // the raw log line of a turn (its op new), as written
  const rawLine = (id) => { for (const f of fs.readdirSync(F.logDir)) for (const l of cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n')) if (l.includes(`"id":"${id}"`) && JSON.parse(l).op === 'new') return l; return assert.fail(`no line of ${id}`); };
  const threads = () => JSON.parse(F.owner(['thread', 'list', '--all', '--json']));
  // two planner questions, the owner's "Per seat" (U1) and "Yearly" (U2) both sent with the default chip (q2), and
  // q1 recorded from U2 with --rebind (N1's case)
  const rebound = (env = {}) => {
    const T = F.start(planRef, 'Keep it to two tiers', env);
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const U1 = F.say(T, 'Per seat', env);
    const U2 = F.say(T, 'Yearly', env);
    assert.deepEqual([F.lineOf(U1).planner_named, F.lineOf(U2).planner_named], [q2, q2]);
    assert.match(F.sup(['answer', q1, 'Yearly', '--from-turn', U2, '--rebind', 'they wrote yearly, which is the billing question']), new RegExp(`answered ${q1}`));
    return { T, q1, q2, U1, U2 };
  };
  return { F, ask, show, turnOf, fails, sub, rawLine, threads, rebound };
}

test("planner-asks-1 round 20 F1: the planner hears the owner's take-back of a rebound answer", { skip: !hasTmux && 'no tmux', timeout: 300000 }, async (t) => {
  const { F, sub, rebound } = r20Fixture(t, 'planner-asks-r20-f1');
  const sup = F.standIn();
  const OWN = { DEVTEAM_SUPERVISOR: sup.target };
  const typedIn = (p, s) => { for (let i = 0; i < 50 && !p.typed().includes(s); i++) sleep(100); return p.typed().includes(s); };

  await sub("finals O and P F1: the planner, typed the rebound answer, is typed the take-back at once; the supervisor's nudge says it has been told", () => {
    const pp = F.pane(P);
    try {
      const { q1, U2 } = rebound(OWN);
      assert.ok(typedIn(pp, `[devteam answer ${q1} from owner, recorded by the supervisor]`), pp.typed().slice(-400));
      assert.match(F.owner(['answer', q1, '--unrebind'], OWN), new RegExp(`${q1} is open again`));
      assert.ok(typedIn(pp, `[devteam answer ${q1} --unrebind from owner] the owner said turn ${U2} wasn't their answer to ${q1}: ${q1} is open again; don't build on the answer recorded from that turn`), pp.typed().slice(-600));
      assert.ok(typedIn(sup, `[devteam answer ${q1} --unrebind from owner] their turn ${U2} wasn't their answer to ${q1}: it is open again; ${P} has been told (typed into ${P}'s pane); read the thread`), sup.typed().slice(-600));
    } finally { F.kill(P); }
  });

  await sub('a planner not at work: the supervisor is told to relay the take-back, as an answer', () => {
    const { q1, U2 } = rebound(OWN);
    F.owner(['answer', q1, '--unrebind'], OWN);
    assert.ok(typedIn(sup, `[devteam answer ${q1} --unrebind from owner] their turn ${U2} wasn't their answer to ${q1}: it is open again; ${P} isn't at work: relay this to it when it runs again (send ${P} "…" --kind answer)`), sup.typed().slice(-600));
  });
});

test('planner-asks-1 round 20: after a take-back no default at once; the Send id binds its words; labels; a released rebind; --settles; coverage', async (t) => {
  const { F, ask, show, turnOf, fails, sub, rawLine, threads, rebound } = r20Fixture(t, 'planner-asks-r20');

  await sub("2 (O's and P's minor): right after the take-back, no default: the window restarts from it (wait_from), and the disowned turn is never --seen-turn", () => {
    const { q1, U1, U2 } = rebound();
    // its window long past (first seen two days back)
    F.seenAgo(q1, 2 * 86400000);
    F.owner(['answer', q1, '--unrebind']);
    // the window begins again from the take-back
    const back = fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n')).filter((l) => l.includes(`"id":"${q1}"`) && l.includes('"rebind_void"')).map((l) => JSON.parse(l).at)[0];
    // (the owner's view first, before the supervisor's kit read anything since: from the log's take-back)
    assert.ok(Date.parse(JSON.parse(F.owner(['questions', '--id', q1, '--json']))[0].deadline) > Date.now() + 3600000, 'its deadline is a window from the take-back');
    fails(['answer', q1, '--defaulted'], new RegExp(`${q1} is a planner's question first seen here .*: its default waits`));
    fails(['answer', q1, '--defaulted', '--seen-turn', U2], /its default waits/);
    assert.equal(F.seen().q[q1].wait_from, back, 'wait_from is the take-back');
    // once that window passed too (the rebind and its take-back backdated three days): the disowned turn is never
    // passed over (--seen-turn) nor the owner's newest words; their other turn is
    const ago = (ms) => new Date(Date.now() - ms).toISOString();
    F.editLine(q1, 'set', { at: ago(3 * 86400000 + 1000) }, (x) => typeof x.rebind === 'string');
    F.editLine(q1, 'set', { at: ago(3 * 86400000) }, (x) => typeof x.rebind_void === 'string');
    F.seenAgo(q1, 2 * 86400000);
    fails(['answer', q1, '--defaulted', '--seen-turn', U2], new RegExp(`--seen-turn ${U2}: the owner said that turn wasn't their answer to ${q1} \\(answer --unrebind\\)`));
    fails(['answer', q1, '--defaulted'], new RegExp(`the owner wrote in \\S+ \\(${U1}\\) since ${q1} was asked`));
    assert.match(F.sup(['answer', q1, '--defaulted', '--seen-turn', U1]), new RegExp(`defaulted ${q1}`));
  });

  await sub('3: --client binds the words and the question picked: the same id with other words or another pick is refused, nothing written; the same Send again gives back its turn', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const id = `c-${'4'.repeat(32)}`;
    const chip = (q) => { const v = F.qHash(q); return [`--answering=${v.id}:${v.hash}`]; };
    const shown = F.shownIn(T);
    const a = F.owner(['thread', 'say', T, `--shown=${shown}`, ...chip(q2), `--client=${id}`, '--', 'Yearly']).split('\n')[0];
    assert.equal(F.lineOf(a).client_hash.length, 16);
    const n = show(T).turns.length;
    const used = new RegExp(`--client ${id}: this Send id was already used for other words or another question picked \\(${a} in ${T}\\); nothing new was written`);
    fails(['thread', 'say', T, `--shown=${shown}`, ...chip(q2), `--client=${id}`, '--', 'Monthly'], used, 'other words', {});
    fails(['thread', 'say', T, `--shown=${shown}`, ...chip(q1), `--client=${id}`, '--', 'Yearly'], used, 'another pick', {});
    fails(['thread', 'say', T, `--shown=${shown}`, `--client=${id}`, '--', 'Yearly'], used, 'no pick', {});
    assert.equal(show(T).turns.length, n, 'nothing written');
    const again = F.owner(['thread', 'say', T, `--shown=${shown}`, ...chip(q2), `--client=${id}`, '--', 'Yearly']).split('\n');
    assert.deepEqual([again[0], /already taken/.test(again[1])], [a, true], 'the same Send: its turn');
    // thread new: the same
    const id2 = `c-${'5'.repeat(32)}`;
    const t1 = F.owner(['thread', 'new', '--title', 'one', `--client=${id2}`, '--', 'A new thread']).split('\n')[0];
    const k = threads().length;
    fails(['thread', 'new', '--title', 'one', `--client=${id2}`, '--', 'Another thread'], new RegExp(`--client ${id2}: this Send id was already used .*\\(\\S+ in ${t1}\\)`), 'thread new, other words', {});
    assert.equal(threads().length, k, 'no thread written');
  });

  await sub("3 (final O's minor): the size check counts the Send id, so words that fit only without it are refused before the thread line, leaving no empty thread; a chip's snapshot gives way to it", () => {
    const person = (n) => ({ DEVTEAM_PERSON: JSON.stringify({ id: `p-${'x'.repeat(60)}`, name: 'N'.repeat(n) }) });
    const ME = person(70);
    // the line's size for 10 plain characters with the person, measured; words then that fit 40 bytes under the limit
    const T0 = F.owner(['thread', 'new', '--title', 'measure', '--', 'x'.repeat(10)], ME).split('\n')[0];
    const L0 = Buffer.byteLength(`${rawLine(show(T0).turns[0].id)}\n`);
    const need = LINE_MAX - 40 - L0 + 10;
    assert.ok(need <= 3800 && need > 200, `words of ${need} encoded bytes`);
    const qn = Math.floor(need / 2) - 25;
    const words = `${'"'.repeat(qn)}${'a'.repeat(need - 2 * qn)}`;
    const k = threads().length;
    const r = F.run(F.old, ['thread', 'new', '--title', 'near the limit', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${F.goal}` }), `--client=c-${'6'.repeat(32)}`, '--', words], ME);
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /too long with your name on it/);
    assert.equal(threads().length, k, 'no thread line written');
    // the subject is free: the same words without the id are taken
    const ok = F.owner(['thread', 'new', '--title', 'near the limit', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${F.goal}` }), '--', words], ME).split('\n')[0];
    assert.equal(show(ok).turns[0].text, words);
    // final O's O4: a Talk to the planner thread with a chip, quote-heavy words and the id: kept, the snapshot giving way
    const q = ask('Monthly or yearly?');
    const v = F.qHash(q);
    const big = '"'.repeat(1860);
    const T = F.owner(['thread', 'new', '--title', 'big', '--subject', JSON.stringify({ kind: 'item', ref: planRef }), `--answering=${v.id}:${v.hash}`, `--client=c-${'7'.repeat(32)}`, '--', big]).split('\n')[0];
    assert.equal(show(T).turns.length, 1, 'its first turn written');
    const u = show(T).turns[0];
    assert.deepEqual([u.text, F.lineOf(u.id).client, F.lineOf(u.id).planner_open], [big, `c-${'7'.repeat(32)}`, undefined], 'kept, without the snapshot');
  });

  await sub("4: an overflow turn (the snapshot didn't fit beside the words) keeps its chip (planner_unlinked) and says why: too long to link (round 23); a freed turn's \"not used\" has no \"yet\"", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const qs = ['Monthly or yearly?', 'Per seat or flat?', 'Annual discount?', 'Free tier?'].map((x) => ask(x));
    const q = qs.at(-1);
    assert.equal(F.chipIn(T).id, q);
    // a short turn's full line, and its snapshot's share of it (the planner's turns stamped first, so neither turn pins any)
    F.sup(['thread', 'show', T]);
    const U0 = F.say(T, 'x'.repeat(10));
    const full = JSON.parse(rawLine(U0));
    assert.deepEqual([full.planner_named, full.planner_turns], [q, undefined]);
    const snap = Buffer.byteLength(`,"planner_open":${JSON.stringify(full.planner_open)}`);
    // words that make the full line overflow by half the snapshot's share, so only the bind-to-none rungs fit
    const need = LINE_MAX + Math.floor(snap / 2) - Buffer.byteLength(`${rawLine(U0)}\n`) + 10;
    assert.ok(need <= 3800, `words of ${need} encoded bytes`);
    const qn = Math.floor(need / 2) - 25;
    const U = F.say(T, `${'"'.repeat(qn)}${'a'.repeat(need - 2 * qn)}`);
    const l = F.lineOf(U);
    assert.deepEqual([l.planner_named, l.planner_unlinked, l.planner_open], ['', q, undefined], 'the overflow rung, its chip kept');
    assert.deepEqual([turnOf(T, U).unlinked, turnOf(T, U).unlinked_why], [q, 'overflow']);
    assert.match(F.owner(['thread', 'show', T]), new RegExp(`\\(${U}\\)[^:\\n]*, not linked: too long to link; the supervisor will read it \\(${q}\\)`));
    // recorded from another turn: the overflow turn and U0 are free, "not used" with no "yet"
    assert.match(F.sup(['answer', q, 'No', '--from-turn', U0]), new RegExp(`answered ${q}`));
    const txt = F.owner(['thread', 'show', T]);
    assert.match(txt, new RegExp(`\\(${U}\\)[^:\\n]*, not used for ${q}: it was recorded from another turn or closed, and nothing was recorded from this one:`));
    assert.doesNotMatch(txt, /nothing (?:is|was) recorded from this one yet/);
  });

  await sub("5 (final O's minor): the owner's own later answer to a rebound question (after a rewrite reopened it) releases the turn the rebind spent: it is recorded for its own question", () => {
    const { T, q1, q2, U2 } = rebound();
    fails(['answer', q2, 'Yearly', '--from-turn', U2], new RegExp(`already settled ${q1}`));
    // the planner's words rewritten in place: the rebound answer no longer counts, q1 is open, the owner answers it
    F.editLine(q1, 'new', { question: 'Monthly or yearly billing?' });
    assert.equal(JSON.parse(F.owner(['questions', '--id', q1, '--json']))[0].status, 'open');
    assert.match(F.owner(['answer', q1, 'Monthly']), new RegExp(`answered ${q1}`));
    assert.deepEqual([turnOf(T, U2).answers, turnOf(T, U2).answered], [q2, undefined], 'sent while q2 was open again');
    assert.match(F.sup(['answer', q2, 'Yearly', '--from-turn', U2]), new RegExp(`answered ${q2}`));
    assert.deepEqual([turnOf(T, U2).answers, turnOf(T, U2).answered], [q2, true]);
  });

  await sub("6 (final O's suggestion): --settles is refused on a reserved turn, beside the other decision flags", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Should prices include tax?');
    const qS = F.sup(CLARIFY('Should we switch to Stripe?', ['--goal', F.goal])).split('\n')[0];
    const U = F.say(T, 'Yes');
    assert.equal(F.lineOf(U).planner_named, q1);
    fails(['thread', 'ask', T, '--turn', U, ...CLARIFY('Include tax everywhere?', ['--goal', F.goal]).slice(1), '--settles', qS, '--settles-if', 'Yes'], new RegExp(`--turn ${U}: a question about it records only their plain instruction .* while ${q1} is open: .*never a decision \\(--settles\\)`));
  });

  await sub("7 (final P's mutant): a turn is never rebound onto another planner's question, even one its snapshot lists (a hand-edited or older line)", () => {
    F.g(['branch', 'plan/other'], F.old);
    const OTHER = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'other' };
    const T = F.start(planRef, 'Keep it to two tiers');
    const qO = ask('Monthly or yearly, for the other feature?', OTHER);
    const q2 = ask('Per seat or flat?');
    const U = F.say(T, 'Yearly');
    assert.equal(F.lineOf(U).planner_named, q2);
    // the kit snapshots only the thread's planner's questions, so the other's is refused as not before the owner
    fails(['answer', qO, 'Yearly', '--from-turn', U, '--rebind', 'they wrote yearly'], new RegExp(`${qO} wasn't before the owner when they wrote that turn`));
    // a snapshot that lists it too (hand-edited): refused all the same, as another planner's question
    F.editLine(U, 'new', { planner_open: [...F.lineOf(U).planner_open, `${qO}@${F.qHash(qO).hash}`] });
    fails(['answer', qO, 'Yearly', '--from-turn', U, '--rebind', 'they wrote yearly'], new RegExp(`--from-turn ${U} --rebind: only another question of the planner that asked ${q2} \\(${P}\\) is answered this way, and ${qO} isn't one`));
  });
});

test("planner-asks-1 round 20, page: the Send id is reused only for the same words and the same pick, and a refusal of the id makes a new one", { skip: NO_STRIP }, async () => {
  const vm = await import('node:vm');
  const src = appText(...CHIP_FILES);
  const Q = (id, h) => ({ id, status: 'open', question: `${id}?`, asked_by: P, answering_hash: h });
  const A = 'a'.repeat(32);
  const C = 'c'.repeat(32);
  const els = { 'tl-c-text': { value: '' }, 'e-tl': { textContent: '' }, 'tl-card': { dataset: { key: 't-1' }, hidden: false } };
  const presses = [];
  const t1 = { id: 't-1', subject: { ref: planRef }, status: 'open', turns: [{ id: 'u-1', by: 'owner', refs: [] }], answering: { id: 'q-2', hash: C, question: 'q-2?', naming: 'u-7', choices: [{ id: 'q-2', hash: C, question: 'q-2?', naming: 'u-7' }, { id: 'q-1', hash: A, question: 'q-1?', naming: 'u-6' }] } };
  const ctx = appState(vm.createContext({
    DATA: { questions: [Q('q-1', A), Q('q-2', C)] }, TL: { ...freshTL(), threads: [t1], open: 't-1', pend: [], seq: 0, typed: {} }, TS: {}, TH: { adopt: null, i: null },
    tlEl: (id) => els[id], sendable: () => ({ files: [] }), tBytes: (x) => String(x).length, T_TURN_MAX: 1e6, T_ENCODED_MAX: 1e6, tTooLong: () => 'too long', filesWords: () => '',
    tPendingTurn: (text, at, files) => ({ id: null, by: 'owner', at, text, refs: [], question: null, pending: true, files: files ?? [] }), tHad: () => 0, tLine: (x) => String(x ?? ''), T_TITLE_MAX: 100,
    tsFrame: () => null, press: (key, o) => presses.push(o), takeAttach: () => null, lsDel() {}, tlDraftKey: (k) => k, tlBytes() {}, qvRef: () => null, headU: () => null, uDrop() {},
    tlRelay() {}, tlDraw() {}, tlDraftSet() {}, putAttach() {}, moveAttach() {}, tlRefresh() {}, tPendId: () => null,
  }));
  vm.runInContext(`var tlFresh = 0;${CHIP_PARTS(src)}${dashFn(src, 'tlSend')}\n;globalThis.api = { tlSend, tlChip };`, ctx);
  const send = (words) => { els['tl-c-text'].value = words; ctx.api.tlSend(); const o = presses.at(-1); o.apply(); return o; };
  const failed = (o) => { o.undo(); els['tl-c-text'].value = ''; };
  let o = send('Yearly');
  const id1 = o.build().body.client;
  assert.equal(o.build().body.answering, `q-2:${C}`);
  failed(o);
  // the same words, another pick: another Send
  ctx.TL.chipPick.set(ctx.api.tlChip(t1).pickKey, 'q-1');
  o = send('Yearly');
  const id2 = o.build().body.client;
  assert.deepEqual([o.build().body.answering, id2 !== id1], [`q-1:${A}`, true], 'another pick, a new id');
  failed(o);
  // the same words and pick again: the same Send
  o = send('Yearly');
  assert.equal(o.build().body.client, id2, 'a resend of the same Send');
  failed(o);
  // the server refused the id (already used for other words or another pick): the next Send makes a new one, and
  // press says why (its errId: the "Not saved" flash), not the composer's line
  o.onError(`--client ${id2}: this Send id was already used for other words or another question picked (u-9 in t-1); nothing new was written`);
  assert.deepEqual([o.errId, els['e-tl'].textContent], ['tl', ''], 'the refusal is press\'s flash');
  o = send('Yearly');
  assert.notEqual(o.build().body.client, id2, 'a new id after the refusal');
});
