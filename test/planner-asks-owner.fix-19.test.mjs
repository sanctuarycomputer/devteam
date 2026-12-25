// planner-asks-1, continued (split from test/planner-asks-owner.test.mjs, and again by review round, to keep
// each file well under run.mjs's 300 s watchdog): the review fix 19. The fixture is test/lib/planner-asks-fixture.mjs.
// Run with TMUX unset (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { hasTmux, threadsFixture, write } from './lib/kit.mjs';
import { FEAT, P, PLANNER, sleep, item, CLARIFY, DASH, dashLine, dashFn, freshTL, CHIP_PARTS, fixture } from './lib/planner-asks-fixture.mjs';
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
// kit-1762: the fixture's pageChip (test/lib/planner-asks-fixture.mjs), on the app's text and state
async function pageChip(vm) {
  const src = appText(...CHIP_FILES);
  return (questions) => {
    const ctx = appState(vm.createContext({ DATA: { questions }, TL: freshTL() }));
    vm.runInContext(`${CHIP_PARTS(src)}\n;globalThis.api = { tlChip, tlChipRaw, tlChipMove, tlChipHeld, tlChipBack, tlChipSent, tAnswering };`, ctx);
    return ctx;
  };
}

test('planner-asks-1 fix 19: a chip is a reservation, not a label for life', async (t) => {
  const F = fixture('planner-asks-r19');
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const show = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
  const turnOf = (T, U) => show(T).turns.find((x) => x.id === U);
  const planRef = `planner:${FEAT}`;
  const findings = (kind) => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === kind);
  const unbound = () => findings('thread-answer-unbound');
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const r19 = async (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  const sendWith = (T, words, chip, shown = F.shownIn(T)) => F.owner(['thread', 'say', T, `--shown=${shown}`, ...(chip ? [`--answering=${chip.id}:${chip.hash}`] : []), '--', words]).split('\n')[0];
  const fails = (args, re, what = args.join(' ')) => { const r = F.run(F.old, args, F.SUP); assert.notEqual(r.status, 0, what); if (re) assert.match(r.err, re, what); return r.err; };
  const asks = (T, U, more) => F.run(F.old, ['thread', 'ask', T, '--turn', U, ...more], F.SUP);
  const DEP = ['--kind', 'owner-decision', '--class', 'new-dependency', '--question', 'Add stripe-node as a dependency?', '--recommendation', 'Yes'];
  const DOOR = ['--kind', 'one-way-door', '--question', 'Drop the legacy table?', '--recommendation', 'Yes'];
  // a log line rewritten in place (its first line of that op), as a hand edit or an older kit would leave it
  const editLine = (id, op, patch) => {
    for (const f of fs.readdirSync(F.logDir)) {
      const p = path.join(F.logDir, f);
      let done = false;
      const ls = cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => { if (done || !l.includes(`"id":"${id}"`)) return l; const x = JSON.parse(l); if ((x.op ?? 'new') !== op) return l; done = true; return JSON.stringify({ ...x, ...patch }); });
      if (done) { fs.writeFileSync(p, ls.join('\n')); return; }
    }
    assert.fail(`no ${op} line of ${id}`);
  };

  await r19("M F1 (M1): a turn sent with the chip that the kit couldn't bind (planner_unlinked) is kept for that question like a bound one: no decision from it while it is open; once it closes the turn is free, one decision at most", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Should prices include tax?');
    const chip = F.chipIn(T);
    const shown = F.shownIn(T);
    // an ordinary planner turn after the owner's view: their Yes, sent with the chip, binds none
    const base = ['thread', 'reply', T, 'Still on the grid.', '--off-subject', 'a status update'];
    let r = F.run(F.old, base, PLANNER);
    if (r.status !== 0 && /--anyway/.test(r.err)) r = F.run(F.old, [...base, '--anyway'], PLANNER);
    assert.equal(r.status, 0, r.err);
    const U = sendWith(T, 'Yes', chip, shown);
    assert.deepEqual([F.lineOf(U).planner_named, F.lineOf(U).planner_unlinked], ['', q1]);
    // M1's steps 4 to 6: a one-way door, an owner-only class and the default kind, refused while q1 is open
    for (const [what, args, re] of [['a one-way door', DOOR, /--kind one-way-door/], ['an owner-only class', DEP, /--kind owner-decision/], ['the default kind', ['--question', 'Raise prices?'], /--kind owner-decision/]]) {
      const x = asks(T, U, args);
      assert.notEqual(x.status, 0, what);
      assert.match(x.err, new RegExp(`--turn ${U}: a question about it records only their plain instruction .* while ${q1} is open: the owner sent ${U} with the answering chip for ${q1}, which is still open, so the turn is kept for ${q1}`), what);
      assert.match(x.err, /Record q-\S+ first \(from this turn or another\), or say why this turn answers something else/, what);
      assert.match(x.err, re, what);
    }
    // a plain instruction is recorded; its clause takes no --rule
    const qT = asks(T, U, CLARIFY('Include tax everywhere?', ['--goal', F.goal]).slice(1));
    assert.equal(qT.status, 0, qT.err);
    const qTid = qT.out.split('\n')[0];
    fails(['answer', qTid, 'Yes', '--from-turn', U, '--said', 'Yes', '--rule', 'Always show prices with tax'], new RegExp(`a clause of it records only their plain instruction while ${q1} is open: the owner sent ${U} with the answering chip for ${q1}.*never a decision \\(--rule\\)`));
    assert.deepEqual(unbound(), []);
    // metrics (M1's step 7): a decision hand-written about the unlinked turn, while q1 is open, is flagged
    const U0 = F.say(T, 'Drop the legacy table', {}, { chip: false });
    const od = asks(T, U0, DOOR);
    assert.equal(od.status, 0, `a turn sent without a chip takes any question, as on main: ${od.err}`);
    editLine(od.out.split('\n')[0], 'new', { about_turn: U });
    let f = unbound();
    assert.equal(f.length, 1, JSON.stringify(f));
    assert.match(f[0].detail, new RegExp(`is asked about ${U} as a decision: it settles a decision from a turn kept for ${q1}, still open then \\(it is a one-way-door question\\)`));
    editLine(od.out.split('\n')[0], 'new', { about_turn: U0 });
    assert.deepEqual(unbound(), []);
    // q1 closes: the turn is free, its clause's instruction is still there, so no "not used" label
    F.sup(['withdraw', q1, '--reason', 'test']);
    assert.equal(turnOf(T, U).unlinked, undefined, 'no longer "not linked" once its question closed');
    assert.equal(turnOf(T, U).unused, undefined, 'something is recorded from it');
    const door = asks(T, U, [...DOOR, '--seen-turn', U0]);
    assert.equal(door.status, 0, `free: a decision is taken from it: ${door.err}`);
    // and only one
    fails(['thread', 'ask', T, '--turn', U, ...DEP, '--seen-turn', U0], new RegExp(`--turn ${U}: the owner's turn ${U} is already the source of ${door.out.split('\n')[0]}, and one owner turn is the source of at most one decision record`));
    assert.deepEqual(unbound(), []);
  });

  await r19("N F1 (N2): the stripe-node turn is kept for q1 while q1 is open, and free once q1 is recorded from the other turn; the turn q1 was recorded from is spent; \"not used\" until something is recorded from it", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Should prices include tax?');
    const U1 = F.say(T, 'Yes, include tax');
    const U2 = F.say(T, 'Separately: go ahead and add stripe-node as a dependency');
    assert.deepEqual([F.lineOf(U1).planner_named, F.lineOf(U2).planner_named], [q1, q1], 'both sent with the chip still showing');
    // while q1 is open: record q1 first
    fails(['thread', 'ask', T, '--turn', U2, ...DEP], new RegExp(`kept for ${q1}.*Record ${q1} first`));
    assert.equal(turnOf(T, U2).answers, q1);
    assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', U1]), new RegExp(`answered ${q1}`));
    // released: U2 loses "sent while", and shows "not used" until something is recorded from it
    assert.deepEqual([turnOf(T, U2).answers, turnOf(T, U2).unused], [undefined, q1]);
    assert.match(F.owner(['thread', 'show', T]), new RegExp(`\\(${U2}\\)[^:\\n]*, not used for ${q1}: it was recorded from another turn or closed`));
    assert.deepEqual([turnOf(T, U1).answers, turnOf(T, U1).answered], [q1, true]);
    const dep = asks(T, U2, [...DEP, '--seen-turn', U2]);
    assert.equal(dep.status, 0, `N2's step 5, free now: ${dep.err}`);
    const qd = dep.out.split('\n')[0];
    assert.match(F.sup(['answer', qd, 'Yes', '--from-turn', U2, '--said', 'Separately: go ahead and add stripe-node as a dependency']), new RegExp(`answered ${qd}`));
    assert.equal(turnOf(T, U2).unused, undefined, 'recorded: no label');
    // one decision per turn: U2 has given its one; U1 is spent on q1's answer
    fails(['thread', 'ask', T, '--turn', U2, ...DOOR, '--seen-turn', U2], new RegExp(`already the source of ${qd}`));
    fails(['thread', 'ask', T, '--turn', U1, ...DOOR, '--seen-turn', U2], new RegExp(`already the source of ${q1}`));
    // a plain instruction is still recorded from the spent turn
    const pl = asks(T, U1, [...CLARIFY('Show tax on invoices too?', ['--goal', F.goal]).slice(1), '--seen-turn', U2, '--off-subject', 'asking about their turn']);
    assert.equal(pl.status, 0, pl.err);
    assert.deepEqual(unbound(), []);
    // metrics: a second decision hand-written about U2 is flagged
    const U0 = F.say(T, 'Drop the legacy table', {}, { chip: false });
    const od = asks(T, U0, [...DOOR, '--seen-turn', U0]);
    assert.equal(od.status, 0, od.err);
    editLine(od.out.split('\n')[0], 'new', { about_turn: U2 });
    const f = unbound();
    assert.equal(f.length, 1, JSON.stringify(f));
    assert.match(f[0].detail, new RegExp(`is a second decision from one owner turn \\(it is a one-way-door question; it was already the source of ${qd}\\)`));
  });

  await r19("N F2 (N1): two questions back to back: the chip offers every open question named in the thread, answering one leaves the other offered; a turn sent to the wrong one is recorded with --rebind, and the owner can take it back", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    // a question of the supervisor's, asked before the owner writes (for --rebind's refusal below)
    const qS = F.sup(CLARIFY('Should we switch to Stripe?', ['--goal', F.goal])).split('\n')[0];
    let c = F.chipIn(T);
    assert.deepEqual([c.id, c.choices.map((x) => x.id)], [q2, [q2, q1]]);
    const U1 = F.say(T, 'Per seat');
    assert.equal(F.lineOf(U1).planner_named, q2);
    // N1's step 3: q1 is still offered after the owner's turn
    c = F.chipIn(T);
    assert.deepEqual([c.id, c.choices?.map((x) => x.id)], [q2, [q2, q1]], 'answering one leaves the other offered');
    assert.match(F.owner(['thread', 'show', T]), new RegExp(`or answering: ${q1} .*--answering=${q1}:[0-9a-f]{32}`));
    // the owner sends "Yearly" with the default still on q2: bound to q2
    const U2 = F.say(T, 'Yearly');
    assert.equal(F.lineOf(U2).planner_named, q2);
    // without --rebind: refused, saying how
    fails(['answer', q1, 'Yearly', '--from-turn', U2], new RegExp(`answered ${q2}, not ${q1}.*say why: --rebind`));
    // --rebind's own refusals: not with --said, empty, a turn bound to none, the turn's own question, a question not the planner's
    fails(['answer', q1, 'Yearly', '--from-turn', U2, '--said', 'Yearly', '--rebind', 'x'], /--rebind goes with a whole-turn answer/);
    fails(['answer', q1, 'Yearly', '--from-turn', U2, '--rebind', ' '], /--rebind "<one line>"/);
    fails(['answer', q1, 'Yearly', '--rebind', 'x'], /--rebind goes with --from-turn/, 'the owner');
    const U0 = F.say(T, 'Yearly, I think', {}, { chip: false });
    fails(['answer', q1, 'Yearly', '--from-turn', U0, '--rebind', 'it says yearly'], new RegExp(`--from-turn ${U0} --rebind: ${U0} was bound to no question`));
    fails(['answer', q2, 'Yearly', '--from-turn', U2, '--rebind', 'x'], new RegExp(`${U2} was sent to ${q2} itself`));
    fails(['answer', qS, 'Yearly', '--from-turn', U2, '--rebind', 'x'], new RegExp(`only another question of the planner that asked ${q2} \\(${P}\\) is answered this way`));
    F.sup(['withdraw', qS, '--reason', 'test']);
    // rebound, while q2 is open: q2 stays open, its chip back
    assert.match(F.sup(['answer', q1, 'Yearly', '--from-turn', U2, '--rebind', 'they wrote yearly, which is the billing question']), new RegExp(`answered ${q1}`));
    assert.equal(F.lineOf(q1).rebind, 'they wrote yearly, which is the billing question');
    c = F.chipIn(T);
    assert.deepEqual([c.id, c.choices], [q2, undefined], 'q2 still open, its chip back');
    assert.deepEqual([turnOf(T, U2).answers, turnOf(T, U2).answered, turnOf(T, U2).sent_for], [q1, true, q2]);
    assert.match(F.owner(['thread', 'show', T]), new RegExp(`\\(${U2}\\)[^:\\n]*, answered ${q1} \\(sent while answering ${q2}; if it wasn't your answer to ${q1}: answer ${q1} --unrebind\\)`));
    // the rebound turn is spent: it answers q2 no more
    fails(['answer', q2, 'Yearly', '--from-turn', U2], new RegExp(`already settled ${q1}`));
    assert.match(F.sup(['answer', q2, 'Per seat', '--from-turn', U1]), new RegExp(`answered ${q2}`));
    assert.deepEqual(unbound(), []);
    const rb = findings('planner-rebind');
    assert.deepEqual([rb.length, rb[0]?.severity, rb[0]?.subject], [1, 'low', q1], JSON.stringify(rb));
    assert.match(rb[0].detail, new RegExp(`recorded from ${U2}, which the owner sent while answering ${q2}`));
    // metrics: a rebind hand-written onto a turn it can't rebind (one bound to none) is flagged
    const snap = F.snapLog();
    editLine(q1, 'set', { turn: U0, said: 'Yearly, I think' });
    const hand = unbound();
    F.restoreLog(snap);
    assert.ok(hand.some((x) => new RegExp(`rebinds a turn it can't \\(${U0} was bound to no question`).test(x.detail)), JSON.stringify(hand));
    assert.deepEqual(unbound(), []);
    // the owner takes it back: q1 open again, its chip back, the turn shows "not used" for q2 (closed), metrics says so
    fails(['answer', q1, '--unrebind'], /owner commands don't run in an agent session/, 'the supervisor');
    assert.match(F.owner(['answer', q1, '--unrebind']), new RegExp(`${q1} is open again: ${U2} no longer answers it`));
    assert.equal(JSON.parse(F.owner(['questions', '--id', q1, '--json']))[0].status, 'open');
    assert.equal(F.chipIn(T)?.id, q1);
    assert.deepEqual([turnOf(T, U2).answered, turnOf(T, U2).unused], [undefined, q2]);
    assert.deepEqual([findings('planner-rebind').length, findings('planner-rebind-corrected').length, findings('planner-rebind-corrected')[0]?.severity], [0, 1, 'low']);
    assert.match(F.run(F.old, ['answer', q1, '--unrebind'], {}).err, /wasn't recorded with --rebind/, 'taken back once');
    fails(['answer', q1, 'Yearly', '--from-turn', U2, '--rebind', 'they wrote yearly'], new RegExp(`the owner said that turn wasn't their answer to ${q1}`));
    assert.deepEqual(unbound(), []);
  });

  await r19("release: a freed turn answers a question the supervisor named before it, as any turn; a kept one doesn't; one decision per turn on the whole-turn path too", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const qS = F.sup(CLARIFY('Should we switch to Stripe?', ['--goal', F.goal])).split('\n')[0];
    F.sup(['thread', 'reply', T, 'From the Inbox: should we switch to Stripe?', '--refs', `question:${qS}`, '--off-subject', 'the plan waits on this Inbox question']);
    const q1 = ask('Should prices include tax?');
    assert.equal(F.chipIn(T).id, q1);
    const U1 = F.say(T, 'Yes, include tax');
    const U2 = F.say(T, 'And yes to the Stripe switch');
    const U3 = F.say(T, 'Yes, switch to Stripe');
    assert.deepEqual([U1, U2, U3].map((u) => F.lineOf(u).planner_named), [q1, q1, q1]);
    // kept for q1: no other question's answer
    fails(['answer', qS, 'Yes', '--from-turn', U3], new RegExp(`answered ${q1}, not ${qS}`));
    assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', U1]), new RegExp(`answered ${q1}`));
    // free: a decision asked about U2 is its one, so no whole-turn answer from it
    const d = asks(T, U2, [...DOOR, '--seen-turn', U3]);
    assert.equal(d.status, 0, d.err);
    fails(['answer', qS, 'Yes', '--from-turn', U2], new RegExp(`--from-turn ${U2}: the owner's turn ${U2} is already the source of ${d.out.split('\n')[0]}`));
    // and U3, free, answers qS (named before it) as any turn
    assert.match(F.sup(['answer', qS, 'Yes', '--from-turn', U3]), new RegExp(`answered ${qS}`));
    assert.deepEqual(unbound(), []);
  });

  await r19('correct --from-turn: a correction is a decision, so a turn kept for an open question takes none (a hand-written turn: no planner thread is about a decision)', () => {
    const q1 = ask('Should prices include tax?');
    const D = 'd-20261118-000000001-supervisor';
    F.hand('supervisor', { id: D, type: 'decision', class: 'release-scope', what: 'call 1', authority: 'rung', rung: 2 }, 3600000);
    const T = F.owner(['thread', 'new', '--title', 'the call', '--subject', item(`decision:${D}`), '--', 'Hmm']).split('\n')[0];
    const U = F.handAfter('owner', { type: 'turn', thread: T, text: 'Wrong. Keep it.', planner_named: '', planner_unlinked: q1 });
    fails(['correct', D, '--from-turn', U, '--said', 'Wrong.'], new RegExp(`--from-turn ${U}: the owner sent ${U} with the answering chip for ${q1}, which is still open.*never a decision \\(correcting ${D}\\)`));
    F.sup(['withdraw', q1, '--reason', 'test']);
    F.sup(['correct', D, '--from-turn', U, '--said', 'Wrong.']);
    assert.equal(F.lineOf(D).corrected?.turn, U);
  });

  await r19("final M's Mu2 and Mu3: secrets, and a one-way-door or owner-only reason, are decisions on a kept turn (thread ask refuses secrets; --said refuses a question line whose reasons say so)", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Should prices include tax?');
    const U = F.say(T, 'Yes');
    assert.equal(F.lineOf(U).planner_named, q1);
    fails(['thread', 'ask', T, '--turn', U, ...CLARIFY('The Stripe key?', ['--goal', F.goal]).slice(1), '--secrets', 'STRIPE_KEY'], /never a decision \(--secrets\)/);
    const qT = asks(T, U, CLARIFY('Include tax everywhere?', ['--goal', F.goal]).slice(1));
    assert.equal(qT.status, 0, qT.err);
    const qTid = qT.out.split('\n')[0];
    for (const reason of ['one-way-door', 'owner-only']) {
      editLine(qTid, 'new', { why_asked: { reasons: [reason] } });
      fails(['answer', qTid, 'Yes', '--from-turn', U, '--said', 'Yes'], /never a decision \(it is asked for a one-way-door or owner-only reason\)/, reason);
    }
    editLine(qTid, 'new', { why_asked: undefined });
    assert.match(F.sup(['answer', qTid, 'Yes', '--from-turn', U, '--said', 'Yes']), new RegExp(`answered ${qTid}`));
  });

  await r19('final N\'s minor: a resend of the same Send (--client) gives back the turn the first wrote, in thread say and thread new', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const id = `c-${'1'.repeat(32)}`;
    const a = F.owner(['thread', 'say', T, `--client=${id}`, '--', 'Yearly']).split('\n');
    const n = show(T).turns.length;
    const b = F.owner(['thread', 'say', T, `--client=${id}`, '--', 'Yearly']).split('\n');
    assert.equal(b[0], a[0], 'the same turn');
    assert.match(b[1], new RegExp(`already taken: this Send \\(${id}\\) is ${a[0]}`));
    assert.equal(show(T).turns.length, n, 'no second turn');
    assert.equal(F.lineOf(a[0]).client, id);
    const other = F.owner(['thread', 'say', T, `--client=c-${'2'.repeat(32)}`, '--', 'Yearly']).split('\n')[0];
    assert.notEqual(other, a[0], 'another Send is another turn');
    const id2 = `c-${'3'.repeat(32)}`;
    const t1 = F.owner(['thread', 'new', '--title', 'one', `--client=${id2}`, '--', 'A new thread']).split('\n')[0];
    const t2 = F.owner(['thread', 'new', '--title', 'one', `--client=${id2}`, '--', 'A new thread']).split('\n');
    assert.equal(t2[0], t1);
    assert.match(t2[1], /already taken/);
    assert.equal(JSON.parse(F.owner(['thread', 'list', '--json'])).filter((x) => x.title === 'one').length, 1);
    for (const bad of ['c-xyz', 'x'.repeat(10)]) assert.match(F.run(F.old, ['thread', 'say', T, `--client=${bad}`, '--', 'x'], {}).err, /--client .*: c- and 16 to 32 hex digits/);
    assert.match(F.run(F.old, ['thread', 'reply', T, 'x', `--client=${id}`, '--off-subject', 'x'], F.SUP).err, /--client goes with the owner's own turn/);
  });

  await t.test("page (final M's minors, N F2): a dismissal is of the question shown, the choice stays answering none until one is picked; each choice shows the words first seen; the Send id is kept for a resend", { skip: NO_STRIP }, async () => {
    const vm = await import('node:vm');
    const load = await pageChip(vm);
    const Q = (id, h = 'a'.repeat(32)) => ({ id, status: 'open', question: `${id}?`, asked_by: P, answering_hash: h });
    const c = load([Q('q-1'), Q('q-2', 'c'.repeat(32))]);
    const both = (q1words = 'q-1?', h1 = 'a'.repeat(32)) => ({ id: 't-2', subject: { ref: planRef }, turns: [], answering: { id: 'q-2', hash: 'c'.repeat(32), question: 'q-2?', naming: 'u-7', choices: [{ id: 'q-2', hash: 'c'.repeat(32), question: 'q-2?', naming: 'u-7' }, { id: 'q-1', hash: h1, question: q1words, naming: 'u-6' }] } });
    const t2 = both();
    const d = c.api.tlChip(t2);
    assert.deepEqual([d.id, d.off, d.choices.map((x) => x.id)], ['q-2', undefined, ['q-2', 'q-1']]);
    // × on the default: the choice stays, answering none
    c.TL.chipOff.add(`t-2|q-2|u-7`);
    const off = c.api.tlChip(t2);
    assert.deepEqual([off?.off, off?.choices.map((x) => x.id)], [true, ['q-2', 'q-1']], 'the selector stays reachable');
    assert.deepEqual({ ...c.api.tAnswering(off) }, {}, 'and sends no chip');
    c.TL.chipPick.set(off.pickKey, 'q-1');
    assert.deepEqual({ ...c.api.tAnswering(c.api.tlChip(t2)) }, { answering: `q-1:${'a'.repeat(32)}` }, 'picking another answers it');
    // the words first seen of a choice stay in its option once the planner rewrote them
    const t3 = both('Monthly or yearly, billed how?', 'e'.repeat(32));
    c.TL.chipPick.set(off.pickKey, 'q-2');
    c.TL.chipOff.clear();
    const e = c.api.tlChip(t3);
    assert.equal(e.choices.find((x) => x.id === 'q-1').question, 'q-1?', 'the option shows the words first seen');
    // a chip with one question, dismissed: none, as before
    const c1 = load([Q('q-1')]);
    const t1 = { id: 't-1', subject: { ref: planRef }, turns: [], answering: { id: 'q-1', hash: 'a'.repeat(32), question: 'q-1?', naming: 'u-2' } };
    c1.TL.chipOff.add('t-1|q-1|u-2');
    assert.equal(c1.api.tlChip(t1), null);
  });

  await t.test("page (final N's minor): tlSend sends a Send id; a resend of the same words after a failure carries the same one, a new Send a new one", { skip: NO_STRIP }, async () => {
    const vm = await import('node:vm');
    const src = appText(...CHIP_FILES);
    const els = { 'tl-c-text': { value: '' }, 'e-tl': { textContent: '' }, 'tl-card': { dataset: { key: 't-1' }, hidden: false } };
    const presses = [];
    const t1 = { id: 't-1', subject: { ref: planRef }, status: 'open', turns: [{ id: 'u-1', by: 'owner', refs: [] }] };
    const ctx = appState(vm.createContext({
      DATA: { questions: [] }, TL: { ...freshTL(), threads: [t1], open: 't-1', pend: [], seq: 0, typed: {} }, TS: {}, TH: { adopt: null, i: null },
      tlEl: (id) => els[id], sendable: () => ({ files: [] }), tBytes: (x) => String(x).length, T_TURN_MAX: 1e6, T_ENCODED_MAX: 1e6, tTooLong: () => 'too long', filesWords: () => '',
      tPendingTurn: (text, at, files) => ({ id: null, by: 'owner', at, text, refs: [], question: null, pending: true, files: files ?? [] }), tHad: () => 0, tLine: (x) => String(x ?? ''), T_TITLE_MAX: 100,
      tsFrame: () => null, press: (key, o) => presses.push(o), takeAttach: () => null, lsDel() {}, tlDraftKey: (k) => k, tlBytes() {}, qvRef: () => null, headU: () => null, uDrop() {},
      tlRelay() {}, tlDraw() {}, tlDraftSet() {}, putAttach() {}, moveAttach() {}, tlRefresh() {}, tPendId: () => null,
    }));
    vm.runInContext(`var tlFresh = 0;${CHIP_PARTS(src)}${dashFn(src, 'tlSend')}\n;globalThis.api = { tlSend };`, ctx);
    const send = (words) => { els['tl-c-text'].value = words; ctx.api.tlSend(); return presses.at(-1); };
    let o = send('Yearly');
    const id1 = o.build().body.client;
    assert.match(id1, /^c-[0-9a-f]{32}$/);
    o.apply();
    o.undo();
    els['tl-c-text'].value = '';
    o = send('Yearly');
    assert.equal(o.build().body.client, id1, 'the same words again: the same Send');
    o.apply();
    o.onOk({ out: 'u-2\n' });
    o = send('Yearly');
    assert.notEqual(o.build().body.client, id1, 'a new Send after one taken');
  });
});
