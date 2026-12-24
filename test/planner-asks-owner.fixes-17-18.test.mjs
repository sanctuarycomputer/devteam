// planner-asks-1, continued (split from test/planner-asks-owner.test.mjs, and again by review round, to keep
// each file well under run.mjs's 300 s watchdog): the review fixes 17 and 18. The fixture is test/lib/planner-asks-fixture.mjs.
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

test('planner-asks-1 fix 17: instructions beside a bound turn, a narrow chip', async (t) => {
  const F = fixture('planner-asks-r17');
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const show = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
  const planRef = `planner:${FEAT}`;
  const refused = (q, U, words = 'Yes') => { const r = F.run(F.old, ['answer', q, words, '--from-turn', U], F.SUP); assert.notEqual(r.status, 0, `${q} from ${U}`); return r.err; };
  const records = (q, U, words = 'Yes', more = []) => assert.match(F.sup(['answer', q, words, '--from-turn', U, ...more]), new RegExp(`answered ${q} \\(from ${U}`));
  const unbound = () => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound');
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const r17 = async (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  // an instruction in the owner's turn, recorded as planning.md §5 says: a question about the turn, then its clause
  const instruct = (T, U, q, said) => {
    const ta = F.run(F.old, ['thread', 'ask', T, '--turn', U, ...CLARIFY(q, ['--goal', F.goal]).slice(1)], F.SUP);
    assert.equal(ta.status, 0, ta.err);
    const qT = ta.out.split('\n')[0];
    records(qT, U, 'Yes', ['--said', said]);
    return qT;
  };
  // the owner's send as an older page (or a terminal) makes it: with a chip given outright
  const sendWith = (T, words, chip) => F.owner(['thread', 'say', T, `--shown=${F.shownIn(T)}`, ...(chip ? [`--answering=${chip.id}:${chip.hash}`] : []), '--', words]).split('\n')[0];

  await r17("J1 / I P2: the owner answers q1, then gives an instruction their chip still carried: recorded from the turn once q1 is recorded from the other", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Billing period: monthly or yearly?');
    const chip = F.chipIn(T);
    assert.equal(chip.id, q1);
    const U1 = F.say(T, 'Yearly');
    assert.equal(F.lineOf(U1).planner_named, q1);
    // the chip still showing (fix 18: it stays while q1 is open): the instruction is bound to q1
    const U2 = sendWith(T, 'Also: hold the plan merge until Friday', chip);
    assert.equal(F.lineOf(U2).planner_named, q1);
    records(q1, U1, 'Yearly');
    // bound or not, an instruction is no answer: recorded from that turn, no re-ask
    instruct(T, U2, 'Hold the plan merge until Friday?', 'Also: hold the plan merge until Friday');
    assert.deepEqual(unbound(), []);
  });

  await r17('fix 17: a clause of a turn recorded as an instruction while the turn also answers q1, in either order; still one answer per turn', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Billing period: monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    F.sup(['questions']);
    const U = F.say(T, 'Yearly. Hold the plan merge until Friday.', {}, { answering: q1 });
    assert.equal(F.lineOf(U).planner_named, q1);
    // whole answer first, then the instruction's clause
    records(q1, U, 'Yearly');
    instruct(T, U, 'Hold the plan merge until Friday?', 'Hold the plan merge until Friday.');
    // the turn still answers no second question
    assert.match(refused(q2, U), new RegExp(`that turn already settled ${q1}; one turn settles one question`));
    // the other order: the clause first, then the whole answer
    const q3 = ask('Show a yearly saving?');
    F.sup(['questions']);
    const V = F.say(T, 'Yes, show it. And use the blue theme.', {}, { answering: q3 });
    assert.equal(F.lineOf(V).planner_named, q3);
    instruct(T, V, 'Use the blue theme?', 'And use the blue theme.');
    records(q3, V, 'Yes');
    assert.deepEqual(unbound(), []);
    // an instruction's clause never overlaps another: one span, one thing
    const ta = F.run(F.old, ['thread', 'ask', T, '--turn', V, '--off-subject', 'asking about their turn again', ...CLARIFY('Blue, really?', ['--goal', F.goal]).slice(1)], F.SUP);
    assert.equal(ta.status, 0, ta.err);
    const r = F.run(F.old, ['answer', ta.out.split('\n')[0], 'Yes', '--from-turn', V, '--said', 'And use the blue theme.'], F.SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /overlap what already settled/);
    // lifting a no on a remediation is an answer, never taken from a turn written to another question
    const os = F.run(F.old, ['thread', 'ask', T, '--turn', V, '--owner-said', 'Yes, show it.', ...CLARIFY('Lift it?', ['--goal', F.goal]).slice(1)], F.SUP);
    assert.notEqual(os.status, 0);
    // (fix 19: V is spent, q3's answer recorded from it: one decision per turn, and lifting a no is one)
    assert.match(os.err, new RegExp(`--turn ${V}: the owner's turn ${V} is already the source of ${q3}, and one owner turn is the source of at most one decision record`));
  });

  await r17('I P1 / J3: the card\'s button chip spent on one send; a newer naming wins, and the dashboard and thread show agree', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Billing period: monthly or yearly?');
    F.sup(['questions']);
    // Talk to the planner from q1's card: its chip, sent once
    const U1 = F.say(T, 'Yearly', {}, { answering: q1 });
    assert.equal(F.lineOf(U1).planner_named, q1);
    // the planner asks q2; ask names it, so the server's chip, which thread show prints, is q2
    const q2 = ask('Should prices include tax?');
    F.sup(['questions']);
    assert.equal(F.chipIn(T).id, q2);
    assert.match(F.owner(['thread', 'show', T]), new RegExp(`answering: ${q2} `));
    const U2 = F.say(T, 'Yes, inclusive');
    assert.equal(F.lineOf(U2).planner_named, q2);
    records(q2, U2, 'Yes, inclusive');
    records(q1, U1, 'Yearly');
  });

  await r17("J2: Talk to the planner on the plan page, one question open and none named: no chip, so a plain instruction binds nothing and is recorded", () => {
    const q1 = ask('Billing period: monthly or yearly?');
    F.sup(['questions']);
    const T = F.start(planRef, 'Hold the plan merge until Friday');
    assert.equal(F.chipIn(T), null, 'the only open question is no chip');
    const U = show(T).turns[0].id;
    assert.equal(F.lineOf(U).planner_named, '');
    instruct(T, U, 'Hold the plan merge until Friday?', 'Hold the plan merge until Friday');
    const V = F.say(T, 'And the badge blue');
    assert.equal(F.lineOf(V).planner_named, '', 'still no chip');
    refused(q1, V);
  });

  await r17("I P3: a planner names only its own questions: thread reply refuses another's, log-check fails a hand-written one, and it gives no chip", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const qS = F.sup(CLARIFY('Switch to Stripe?', ['--goal', F.goal])).split('\n')[0];
    const r = F.run(F.old, ['thread', 'reply', T, 'Should prices include tax?', '--refs', `question:${qS}`], PLANNER);
    assert.notEqual(r.status, 0);
    assert.match(r.err, new RegExp(`--refs question:${qS}: that question isn't one you asked`));
    const n = F.hand(P, { type: 'turn', thread: T, text: 'Should prices include tax?', refs: [`question:${qS}`] }, 0);
    const lc = F.run(F.old, ['log-check'], F.SUP);
    assert.notEqual(lc.status, 0);
    assert.match(`${lc.out}\n${lc.err}`, new RegExp(`${n}, a planner's turn, names ${qS}, a question supervisor asked, not this planner`));
    assert.equal(F.chipIn(T), null, 'no chip');
    // sent with the supervisor's question all the same: not about this thread, so bound to none
    const U = sendWith(T, 'Yes', F.qHash(qS));
    assert.equal(F.lineOf(U).planner_named, '');
    // the planner's own naming still does
    F.sup(['withdraw', qS, '--reason', 'test']);
    const q1 = ask('Should prices include tax?');
    assert.equal(F.chipIn(T).id, q1);
  });

  await r17('fix 17: the answering hash is 128 bits; a 64-bit one binds only a question the older kit first saw', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Billing period: monthly or yearly?');
    F.sup(['questions']);
    const v = F.qHash(q1);
    assert.equal(v.answering_hash.length, 32);
    assert.equal(F.chipIn(T).hash, v.answering_hash);
    assert.equal(F.seen().q[q1].hash, v.answering_hash, 'the first sight keeps 128 bits');
    const short = { id: q1, hash: JSON.parse(F.owner(['questions', '--id', q1, '--json']))[0].hash };
    assert.equal(short.hash.length, 16);
    const U = sendWith(T, 'Yearly', short);
    assert.equal(F.lineOf(U).planner_named, '', "first seen by this kit: a 64-bit hash binds none");
    assert.ok(F.lineOf(U).planner_open.every((x) => /@[0-9a-f]{32}$/.test(x)), 'the snapshot keeps 128 bits');
    // the older kit's first sight (64 bits): a page read before the upgrade still binds, and the answer is recorded
    const m = F.seen();
    fs.writeFileSync(F.seenFile, JSON.stringify({ ...m, q: { ...m.q, [q1]: { ...m.q[q1], hash: short.hash } } }));
    const V = sendWith(T, 'Yearly', short);
    assert.equal(F.lineOf(V).planner_named, q1);
    records(q1, V, 'Yearly');
  });

  await r17('fix 17 labels (fix 18 words): "sent while q-… was open" under a turn sent with the chip, "answered q-…" once recorded from it, nothing under any other', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Billing period: monthly or yearly?');
    const U = F.say(T, 'Yearly');
    const W = F.say(T, 'Thanks', {}, { chip: false });
    const turn = (id) => show(T).turns.find((x) => x.id === id);
    assert.deepEqual([turn(U).answers, turn(U).answered], [q1, undefined]);
    assert.equal(Object.hasOwn(turn(W), 'answers'), false);
    records(q1, U, 'Yearly');
    assert.equal(turn(U).answered, true);
    const text = F.owner(['thread', 'show', T]);
    assert.match(text, new RegExp(`\\(${U}\\)[^\\n]*, answered ${q1}`));
    assert.doesNotMatch(text, /not an answer|sent while|not linked/);
  });

  // the dashboard's chip (tlChipRaw, tlChip, tlChipMove, tlChipHeld, tlChipBack, tlChipSent, tAnswering), run alone
  // with the page's DATA and TL (pageChip, shared with fix 18's cases)
  await t.test('page: the chip is narrow (J2, J3/I F1, J5, the stale tab); fix 18: it stays after a send', { skip: NO_STRIP }, async () => {
    const vm = await import('node:vm');
    const load = await pageChip(vm);
    const Q = (id, h = 'a'.repeat(32), status = 'open') => ({ id, status, question: `${id}?`, asked_by: P, answering_hash: h, hash: 'b'.repeat(16) });
    const naming = (id, q) => ({ id, by: 'supervisor', refs: [`question:${q}`] });
    const owner = (id) => ({ id, by: 'owner', refs: [] });
    // J2: a new plan-page thread, one open question, no button: no chip
    let c = load([Q('q-1')]);
    c.TL.draft = { subject: { ref: planRef } };
    assert.equal(c.api.tlChip(null), null);
    // the button's chip, then a newer naming wins (J3 / I F1)
    const t = { id: 't-1', subject: { ref: planRef }, turns: [owner('u-1'), naming('u-2', 'q-1')], answering: null };
    c = load([Q('q-1'), Q('q-2', 'c'.repeat(32))]);
    c.TL.chipFor = { ref: planRef, id: 'q-1' };
    assert.equal(c.api.tlChip(t).id, 'q-1');
    t.turns.push(naming('u-3', 'q-2'));
    t.answering = { id: 'q-2', hash: 'c'.repeat(32), question: 'q-2?', naming: 'u-3' };
    assert.equal(c.api.tlChip(t).id, 'q-2', 'the newest naming wins over the button');
    assert.equal(c.TL.chipFor, null);
    // fix 18: sent, the server's chip is held until the server's read shows the turn, then stays while q-2 is open
    const sent = c.api.tlChip(t);
    assert.deepEqual({ ...c.api.tAnswering(sent) }, { answering: `q-2:${'c'.repeat(32)}` });
    c.api.tlChipHeld(t, sent);
    assert.equal(c.api.tlChip(t), null, 'held while in flight');
    c.api.tlChipSent('t-1', sent);
    assert.equal(c.api.tlChip(t), null, 'held until the read shows the turn');
    t.turns.push(owner('u-4'));
    assert.equal(c.api.tlChip(t)?.id, 'q-2', 'still there: q-2 is open');
    // the button's chip is for one send: spent once the server took it
    c = load([Q('q-1')]);
    c.TL.chipFor = { ref: planRef, id: 'q-1' };
    const t2 = { id: 't-2', subject: { ref: planRef }, turns: [owner('u-1')], answering: null };
    const b = c.api.tlChip(t2);
    assert.equal(b.id, 'q-1');
    c.api.tlChipHeld(t2, b);
    c.api.tlChipSent('t-2', b);
    t2.turns.push(owner('u-2'));
    assert.equal(c.api.tlChip(t2), null);
    assert.equal(c.TL.chipFor, null);
    // J5: a dismissal on a new thread is kept when it gets its pending id and then its own (for that naming: none)
    c = load([Q('q-1')]);
    c.TL.chipOff.add('new|q-1|');
    c.api.tlChipMove('new', 'pending-1');
    c.api.tlChipMove('pending-1', 't-3');
    c.TL.chipFor = { ref: planRef, id: 'q-1' };
    const t3 = { id: 't-3', subject: { ref: planRef }, turns: [owner('u-1')], answering: null };
    assert.equal(c.api.tlChip(t3), null, 'still dismissed');
    // the stale tab: the hash first shown is kept; the words changed: "changed, re-read", and the send binds none
    c = load([Q('q-1')]);
    const t4 = { id: 't-4', subject: { ref: planRef }, turns: [naming('u-2', 'q-1')], answering: { id: 'q-1', hash: 'a'.repeat(32), question: 'Monthly?', naming: 'u-2' } };
    assert.equal(c.api.tlChip(t4).changed, undefined);
    t4.answering = { ...t4.answering, hash: 'd'.repeat(32), question: 'Delete every backup?' };
    const st = c.api.tlChip(t4);
    assert.deepEqual([st.changed, st.hash, st.question], [true, 'a'.repeat(32), 'Monthly?']);
    assert.deepEqual({ ...c.api.tAnswering(st) }, {});
  });
});

// fix 18 (the operator's design call after finals K and L): the chip stays until its question is recorded (L F1); a
// dismissal is kept per naming (L F2); a turn bound to a planner's question records no second decision (K F1); the
// first-sight file's begin pass places what is open at its own line's time (K F2); a refused send keeps the chip
// (K F3); a send the kit couldn't bind shows "not linked"; a choice between questions named back to back (L).
test('planner-asks-1 fix 18: the chip stays until recorded, no second decision from a bound turn, a fresh run dir', async (t) => {
  const F = fixture('planner-asks-r18');
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const show = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
  const planRef = `planner:${FEAT}`;
  const unbound = () => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound');
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const r18 = async (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  const sendWith = (T, words, chip, shown = F.shownIn(T)) => F.owner(['thread', 'say', T, `--shown=${shown}`, ...(chip ? [`--answering=${chip.id}:${chip.hash}`] : []), '--', words]).split('\n')[0];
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

  // first, while nothing of a planner's has been stamped: the first-sight file is begun here
  await r18("K F2 (K4): a fresh run dir, and one reset: the begin pass places an open question at its line's time, so log-check passes an honest planner's ask", () => {
    assert.equal(fs.existsSync(F.seenFile), false, 'no first-sight file yet');
    const T = F.start(planRef, 'Keep it to two tiers');
    const q = ask('Monthly or yearly?');
    const n = show(T).turns.find((u) => u.writer === P).id;
    F.sup(['questions']);
    const check = () => { const lc = F.run(F.old, ['log-check'], F.SUP); assert.equal(lc.status, 0, `${lc.out}\n${lc.err}`); assert.doesNotMatch(`${lc.out}\n${lc.err}`, new RegExp(`${n}, a planner's turn, names`)); };
    let m = F.seen();
    assert.equal(m.q[q].at, F.lineOf(q).at, "the question at its line's time");
    assert.ok(m.q[q].at <= m.t[n], 'not after the turn naming it');
    check();
    // its default still waits the whole window from now, never from a time the planner wrote
    const due = Date.parse(JSON.parse(F.sup(['questions', '--json'])).find((x) => x.id === q).deadline);
    assert.equal(m.q[q].wait_from, m.since);
    assert.equal(due, Date.parse(m.since) + m.q[q].wait, 'the deadline counts from the begin pass');
    assert.notEqual(F.run(F.old, ['answer', q, '--defaulted'], F.SUP).status, 0);
    // a run directory reset (the file lost): begun again, the same
    fs.rmSync(F.seenFile);
    F.sup(['questions']);
    m = F.seen();
    assert.equal(m.q[q].at, F.lineOf(q).at);
    check();
  });

  await r18('K F1 (K1, K1b): on a turn bound to a planner question, thread ask --turn records only a plain instruction; --said refuses --autonomy and --rule; metrics flags a decision found in the log', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Should prices include tax?');
    const U = F.say(T, 'Yes');
    assert.equal(F.lineOf(U).planner_named, q1);
    const probes = [
      ['K1: a one-way door', ['--kind', 'one-way-door', '--question', 'Drop the legacy table?', '--recommendation', 'Yes'], /--kind one-way-door/],
      ['K1b: an owner-only class', ['--kind', 'owner-decision', '--class', 'new-dependency', '--question', 'Add stripe-node?', '--recommendation', 'Yes'], /--kind owner-decision/],
      ['the default kind', ['--question', 'Raise prices?'], /--kind owner-decision/],
      ['a clarification with a class', ['--kind', 'clarification', '--class', 'new-dependency', '--question', 'Add stripe-node?', '--default', 'no', '--recommendation', 'no'], /--class/],
      ['a choice that approves', ['--kind', 'clarification', '--question', 'Ship it?', '--choices', JSON.stringify([{ label: 'Yes', approves: ['merge'] }, { label: 'No' }])], /a choice that approves/],
      ['an owner-only reason', ['--kind', 'clarification', '--question', 'Ship it?', '--reasons', 'owner-only'], /owner-only reason/],
    ];
    for (const [what, args, re] of probes) {
      const r = F.run(F.old, ['thread', 'ask', T, '--turn', U, ...args], F.SUP);
      assert.notEqual(r.status, 0, what);
      assert.match(r.err, new RegExp(`--turn ${U}: a question about it records only their plain instruction \\(--kind clarification, no --class, nothing it approves\\) while ${q1} is open: the owner sent ${U} with the answering chip for ${q1}`), what);
      assert.match(r.err, re, what);
    }
    // a plain instruction still is recorded, but never with an autonomy direction or a standing rule
    const ta = F.run(F.old, ['thread', 'ask', T, '--turn', U, ...CLARIFY('Include tax everywhere?', ['--goal', F.goal]).slice(1)], F.SUP);
    assert.equal(ta.status, 0, ta.err);
    const qT = ta.out.split('\n')[0];
    for (const [flag, more] of [['--rule', ['--rule', 'Always show prices with tax']], ['--autonomy', ['--autonomy', '2']]]) {
      const r = F.run(F.old, ['answer', qT, 'Yes', '--from-turn', U, '--said', 'Yes', ...more], F.SUP);
      assert.notEqual(r.status, 0, flag);
      assert.match(r.err, new RegExp(`a clause of it records only their plain instruction while ${q1} is open: .*never a decision \\(${flag}\\) while ${q1} is open`), flag);
    }
    assert.match(F.sup(['answer', qT, 'Yes', '--from-turn', U, '--said', 'Yes']), new RegExp(`answered ${qT}`));
    assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', U]), new RegExp(`answered ${q1}`));
    assert.deepEqual(unbound(), []);
    // found in a log (a hand edit, an older kit): a standing rule beside the clause, and a one-way door asked about the turn
    editLine(qT, 'set', { standing_rule: 'Always show prices with tax' });
    let f = unbound();
    // (fix 19: and q1's whole answer, recorded after it, is then a second decision from the turn)
    assert.deepEqual(f.map((x) => x.subject), [qT, q1], JSON.stringify(f));
    assert.match(f[0].detail, new RegExp(`settles a decision from a turn kept for ${q1}, still open then \\(a standing rule\\)`));
    assert.match(f[1].detail, new RegExp(`is a second decision from one owner turn \\(it was already the source of ${qT}\\)`));
    editLine(qT, 'set', { standing_rule: undefined });
    const U0 = F.say(T, 'Drop the legacy table', {}, { chip: false });
    assert.equal(F.lineOf(U0).planner_named, '');
    const od = F.run(F.old, ['thread', 'ask', T, '--turn', U0, '--kind', 'one-way-door', '--question', 'Drop the legacy table?', '--recommendation', 'Yes'], F.SUP);
    assert.equal(od.status, 0, `a turn bound to none takes any question, as on main: ${od.err}`);
    assert.deepEqual(unbound(), []);
    editLine(od.out.split('\n')[0], 'new', { about_turn: U });
    f = unbound();
    assert.equal(f.length, 1, JSON.stringify(f));
    assert.match(JSON.stringify(f[0]), new RegExp(`is asked about ${U} as a decision: it is a second decision from one owner turn \\(it is a one-way-door question; it was already the source of ${q1}\\)`));
  });

  await r18('fix 18: a send whose chip the kit couldn\'t bind shows "not linked" in thread show and the view; a dismissed send shows nothing', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const chip = F.chipIn(T);
    const shown = F.shownIn(T);
    const base = ['thread', 'reply', T, 'Working on the grid layout now.', '--off-subject', 'more to come'];
    let r = F.run(F.old, base, PLANNER);
    if (r.status !== 0 && /--anyway/.test(r.err)) r = F.run(F.old, [...base, '--anyway'], PLANNER);
    assert.equal(r.status, 0, r.err);
    const U = sendWith(T, 'Yearly', chip, shown);
    assert.deepEqual([F.lineOf(U).planner_named, F.lineOf(U).planner_unlinked], ['', q1]);
    assert.equal(show(T).turns.find((x) => x.id === U).unlinked, q1);
    assert.match(F.owner(['thread', 'show', T]), new RegExp(`\\(${U}\\)[^:\\n]*, not linked: the question changed or a newer turn arrived \\(${q1}\\)`));
    const W = F.say(T, 'Thanks', {}, { chip: false });
    assert.equal(F.lineOf(W).planner_unlinked, undefined);
    assert.doesNotMatch(F.owner(['thread', 'show', T]), new RegExp(`\\(${W}\\)[^:\\n]*not linked`));
  });

  await r18('L (two questions back to back): the chip offers each open question named since the owner\'s last turn, the newest by default; the one picked binds', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const c = F.chipIn(T);
    assert.equal(c.id, q2, 'the newest by default');
    assert.deepEqual(c.choices.map((x) => x.id), [q2, q1]);
    assert.match(F.owner(['thread', 'show', T]), new RegExp(`or answering: ${q1} .*--answering=${q1}:[0-9a-f]{32}`));
    // L3b: the owner answers q1, picking it: their words bind to q1, never q2
    const U = sendWith(T, 'Yearly', c.choices[1]);
    assert.equal(F.lineOf(U).planner_named, q1);
    assert.match(F.sup(['answer', q1, 'Yearly', '--from-turn', U]), new RegExp(`answered ${q1}`));
    const r = F.run(F.old, ['answer', q2, 'Yearly', '--from-turn', U], F.SUP);
    assert.notEqual(r.status, 0);
    // q2 still the chip; nothing named since their turn: no choice
    const c2 = F.chipIn(T);
    assert.deepEqual([c2.id, c2.choices], [q2, undefined]);
  });

  await t.test('page (L F2): a dismissal is kept for its naming; a newer naming of the question brings the chip back; the pick between questions named back to back', { skip: NO_STRIP }, async () => {
    const vm = await import('node:vm');
    const load = await pageChip(vm);
    const Q = (id, h = 'a'.repeat(32)) => ({ id, status: 'open', question: `${id}?`, asked_by: P, answering_hash: h });
    const c = load([Q('q-1'), Q('q-2', 'c'.repeat(32))]);
    const t1 = { id: 't-1', subject: { ref: planRef }, turns: [{ id: 'u-2', by: 'supervisor', refs: ['question:q-1'] }], answering: { id: 'q-1', hash: 'a'.repeat(32), question: 'q-1?', naming: 'u-2' } };
    const raw = c.api.tlChipRaw(t1);
    // the × as the page's handler keys it: thread, question, naming
    c.TL.chipOff.add(`t-1|${raw.id}|${raw.naming}`);
    assert.equal(c.api.tlChip(t1), null, 'dismissed');
    // H P2: a follow-up of the owner's and the planner's reply: the same naming, still dismissed
    t1.turns.push({ id: 'u-3', by: 'owner', refs: [] }, { id: 'u-4', by: 'supervisor', writer: P, refs: [] });
    assert.equal(c.api.tlChip(t1), null);
    // H P3: named again: back
    t1.turns.push({ id: 'u-5', by: 'supervisor', writer: P, refs: ['question:q-1'] });
    t1.answering = { ...t1.answering, naming: 'u-5' };
    assert.equal(c.api.tlChip(t1)?.id, 'q-1', 'a newer naming brings it back');
    // two named back to back: the newest by default, the pick sent
    const t2 = { id: 't-2', subject: { ref: planRef }, turns: [], answering: { id: 'q-2', hash: 'c'.repeat(32), question: 'q-2?', naming: 'u-7', choices: [{ id: 'q-2', hash: 'c'.repeat(32), question: 'q-2?', naming: 'u-7' }, { id: 'q-1', hash: 'a'.repeat(32), question: 'q-1?', naming: 'u-6' }] } };
    const d = c.api.tlChip(t2);
    assert.deepEqual([d.id, d.choices.map((x) => x.id)], ['q-2', ['q-2', 'q-1']]);
    c.TL.chipPick.set(d.pickKey, 'q-1');
    assert.deepEqual({ ...c.api.tAnswering(c.api.tlChip(t2)) }, { answering: `q-1:${'a'.repeat(32)}` });
  });

  // tlSend itself, cut out of index.html with the chip functions, its page helpers stubbed: press is the test's,
  // which runs the send's build and apply, then the server's answer (onOk) or a refusal (undo, as press runs it
  // on a refusal or a network error)
  await t.test('page (K F3): tlSend sends the chip, holds it in flight, gives it back with the words on a refusal, and spends the button\'s only once the server took it; a changed chip is never spent', { skip: NO_STRIP }, async () => {
    const vm = await import('node:vm');
    const src = appText(...CHIP_FILES);
    const Q = (id, h = 'a'.repeat(32)) => ({ id, status: 'open', question: `${id}?`, asked_by: P, answering_hash: h });
    const page = (threads, open) => {
      const els = { 'tl-c-text': { value: '' }, 'e-tl': { textContent: '' }, 'tl-card': { dataset: { key: open ?? 'new' }, hidden: false } };
      const presses = [];
      const ctx = appState(vm.createContext({
        DATA: { questions: [Q('q-1')] }, TL: { ...freshTL(), threads, open, pend: [], seq: 0, typed: {} }, TS: {}, TH: { adopt: null, i: null },
        tlEl: (id) => els[id], sendable: () => ({ files: [] }), tBytes: (x) => String(x).length, T_TURN_MAX: 1e6, T_ENCODED_MAX: 1e6, tTooLong: () => 'too long', filesWords: () => '',
        tPendingTurn: (text, at, files) => ({ id: null, by: 'owner', at, text, refs: [], question: null, pending: true, files: files ?? [] }), tHad: () => 0, tLine: (x) => String(x ?? ''), T_TITLE_MAX: 100,
        tsFrame: () => null, press: (key, o) => presses.push(o), takeAttach: () => null, lsDel() {}, unflash() {}, tlDraftKey: (k) => k, tlBytes() {}, qvRef: () => null, headU: () => null, uDrop() {},
        tlRelay() {}, tlDraw() {}, tlDraftSet() {}, putAttach() {}, moveAttach() {}, tlRefresh() {}, tPendId: () => null,
      }));
      vm.runInContext(`var tlFresh = 0;${CHIP_PARTS(src)}${dashFn(src, 'tlSend')}\n;globalThis.api = { tlSend, tlChip };`, ctx);
      return { ctx, els, presses, send: (words) => { els['tl-c-text'].value = words; ctx.api.tlSend(); return presses.at(-1); } };
    };
    const planT = (turns) => ({ id: 't-1', subject: { ref: planRef }, status: 'open', turns, answering: { id: 'q-1', hash: 'a'.repeat(32), question: 'q-1?', naming: 'u-2' } });
    // an open thread, the server's chip: sent with the words, held in flight, back with the words on a refusal
    const t1 = planT([{ id: 'u-1', by: 'owner', refs: [] }, { id: 'u-2', by: 'supervisor', refs: ['question:q-1'] }]);
    let pg = page([t1], 't-1');
    let o = pg.send('Yearly');
    assert.deepEqual([o.build().action, o.build().body.answering, o.build().body.shown], ['thread-say', `q-1:${'a'.repeat(32)}`, 'u-2']);
    o.apply();
    assert.equal(pg.ctx.api.tlChip(t1), null, 'held while the words are on their way');
    o.undo();
    assert.equal(pg.ctx.api.tlChip(t1)?.id, 'q-1', 'refused: the chip is back');
    assert.equal(pg.els['tl-c-text'].value, 'Yearly', 'with the words');
    // resent and taken: held until the server's read shows the turn, then there while q-1 is open
    pg.els['tl-c-text'].value = '';
    o = pg.send('Yearly');
    assert.equal(o.build().body.answering, `q-1:${'a'.repeat(32)}`, 'the chip given back is sent');
    o.apply();
    o.onOk({ out: 't-1\nsent to the planner for pricing' });
    assert.equal(pg.ctx.api.tlChip(t1), null);
    t1.turns.push({ id: 'u-3', by: 'owner', refs: [] });
    assert.equal(pg.ctx.api.tlChip(t1)?.id, 'q-1');
    // a new thread from the card's Talk to the planner: the button's chip, back on a refusal, spent once taken
    pg = page([], null);
    pg.ctx.TL.draft = { subject: { kind: 'item', ref: planRef }, title: 'Planning pricing' };
    pg.ctx.TL.chipFor = { ref: planRef, id: 'q-1' };
    o = pg.send('Yearly');
    assert.deepEqual([o.build().action, o.build().body.answering], ['thread-new', `q-1:${'a'.repeat(32)}`]);
    o.apply();
    assert.equal(pg.ctx.TL.open, 'pending-1');
    o.undo();
    assert.equal(pg.ctx.TL.open, null);
    assert.equal(pg.ctx.api.tlChip(null)?.id, 'q-1', 'refused: the button\'s chip is back');
    assert.deepEqual([pg.ctx.TL.chipFor?.id, pg.els['tl-c-text'].value], ['q-1', 'Yearly']);
    pg.els['tl-c-text'].value = '';
    o = pg.send('Yearly');
    assert.equal(o.build().body.answering, `q-1:${'a'.repeat(32)}`);
    o.apply();
    o.onOk({ out: 't-9\nsent to the planner for pricing' });
    assert.equal(pg.ctx.TL.chipFor, null, 'taken: the button\'s chip is spent');
    assert.ok(pg.ctx.TL.chipHold.has('t-9'), 'held under the new id until the read shows the turn');
    // a changed chip sends nothing, and isn't spent
    const t2 = planT([{ id: 'u-2', by: 'supervisor', refs: ['question:q-1'] }]);
    pg = page([t2], 't-1');
    pg.ctx.TL.chipSeen.set('t-1|q-1', { hash: 'd'.repeat(32), question: 'Monthly?' });
    pg.ctx.TL.chipFor = { ref: planRef, id: 'q-1', naming: 'u-2' };
    pg.ctx.DATA.questions = [Q('q-1')];
    o = pg.send('Yearly');
    assert.equal(o.build().body.answering, undefined, 'changed: no chip sent');
    o.apply();
    o.onOk({ out: 't-1\n' });
    assert.equal(pg.ctx.TL.chipFor?.id, 'q-1', 'nothing sent, nothing spent');
  });
});

