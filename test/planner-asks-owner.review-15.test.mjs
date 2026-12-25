// planner-asks-1: a planner asks the owner a clarification about its own feature itself, and the
// owner's answer (in the Inbox, or recorded by the supervisor from the question's thread) is typed
// into the planner's pane, not relayed through the supervisor; no default applies over it. Anything decision-shaped from a planner is
// refused as before. Clarifications are asked together: a second open one of the same asker warns.
// Run with TMUX unset (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { hasTmux, threadsFixture, write } from './lib/kit.mjs';
import { FEAT, P, PLANNER, sleep, item, CLARIFY, DASH, dashLine, dashFn, freshTL, CHIP_PARTS, pageChip, fixture } from './lib/planner-asks-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';
// (split by review round, to keep each file well under run.mjs's 300 s watchdog: review 15 here; the rest in the other
// planner-asks-owner.*.test.mjs files, the fixture in test/lib/planner-asks-fixture.mjs)

// Review 15 (finals E and F at a027f785): what the owner saw binds; a turn bound to none is the owner's
// instruction like any; the metrics checks pinned; the minors.
test('planner-asks-1 review 15: bound to what the owner saw, plain instructions still recorded', async (t) => {
  const F = fixture('planner-asks-r15');
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const planT = F.owner(['thread', 'new', '--title', 'the plan', '--subject', item(`planner:${FEAT}`), '--', 'Keep it to two tiers']).split('\n')[0];
  // the owner's turn, against the turn their view showed (the dashboard's send), or none at all, with the
  // answering chip that view showed (fix 16: { id, hash }, as thread show's answering), or none
  const sayShown = (words, shown, chip = null, T = planT) => F.owner(['thread', 'say', T, ...(shown ? [`--shown=${shown}`] : []), ...(chip ? [`--answering=${chip.id}:${chip.hash}`] : []), '--', words]).split('\n')[0];
  // the planner's turn in its own thread, as planning.md §5 has it name a question (or say anything)
  const preply = (words, refs = []) => {
    const base = ['thread', 'reply', planT, words, ...refs.flatMap((q) => ['--refs', `question:${q}`]), '--off-subject', 'naming the question the owner answers here'];
    let r = F.run(F.old, base, PLANNER);
    if (r.status !== 0 && /--anyway/.test(r.err)) r = F.run(F.old, [...base, '--anyway'], PLANNER);
    assert.equal(r.status, 0, r.err);
    return JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.filter((u) => u.writer === P).pop().id;
  };
  const refused = (q, U, words = 'Yes') => { const r = F.run(F.old, ['answer', q, words, '--from-turn', U], F.SUP); assert.notEqual(r.status, 0, `${q} from ${U}`); return r.err; };
  const unbound = () => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound');
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  // kit-1596: a planner's line written by hand is dated no earlier than 1 ms after the newest line of its file. ask writes
  // the planner's own turn naming its question (plannerNamesAsked), and on a fast runner the next line here runs in that
  // same millisecond: a turn stamped then has that turn's id (u-<ms>-<writer>), and the fold keeps the first of an id
  const afterNewest = (by) => {
    const p = path.join(F.logDir, `${by}-${new Date().toISOString().slice(0, 7)}.jsonl`);
    const last = fs.existsSync(p) ? Math.max(0, ...cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').filter(Boolean).map((l) => Date.parse(JSON.parse(l).at))) : 0;
    return Math.min(0, Date.now() - (last + 1));
  };
  const r15 = async (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });

  await r15("E R1: a planner's naming the owner's view never showed doesn't take their words, chip or not", () => {
    const q1 = ask('Keep the legacy price table?');
    const q2 = ask('Delete the price backups?');
    const n1 = preply('Keep the legacy price table?', [q1]);
    F.sup(['questions']);
    // the owner reads the thread: the newest naming is q1, and their compose box shows it
    const shown = F.shownIn(planT);
    assert.equal(shown, n1);
    const chip = F.chipIn(planT);
    assert.equal(chip.id, q1);
    preply('Also Q2: delete the price backups?', [q2]);
    const U = sayShown('Yes, keep it', shown, chip);
    assert.equal(F.lineOf(U).planner_named, '', 'bound to none: a planner turn came after what they saw');
    assert.match(refused(q2, U), /something of a planner's came after what their view showed/);
    refused(q1, U, 'Yes, keep it');
    // with the chip and no shown turn at all (the turn they saw unknown): none
    const V = sayShown('Yes', null, F.chipIn(planT));
    assert.equal(F.lineOf(V).planner_named, '');
    assert.deepEqual(unbound(), []);
  });

  await r15("kit-1671: a reopen's words bind by the turn its view showed, as a reply's do; a bare reopen binds nothing", () => {
    const q1 = ask('Keep the legacy price table?');
    const n1 = preply('Keep the legacy price table?', [q1]);
    F.sup(['questions']);
    const chip = F.chipIn(planT);
    const reopen = (shown, words = null) => {
      F.owner(['thread', 'resolve', planT, '--outcome', 'Done']);
      F.owner(['thread', 'reopen', planT, `--shown=${shown}`, ...(words ? [`--answering=${chip.id}:${chip.hash}`, '--', words] : [])]);
      const v = JSON.parse(F.owner(['thread', 'show', planT, '--json']));
      assert.equal(v.status, 'open');
      return v.turns;
    };
    // the view is current: bound
    const U = reopen(n1, 'Yes, keep it').at(-1);
    assert.deepEqual([U.text, F.lineOf(U.id).planner_named], ['Yes, keep it', q1]);
    // a planner's turn came after what the view showed: reopened, the words kept, bound to none
    preply('Separately: can I rename the page to Plans? Just say yes.');
    const W = reopen(n1, 'Yes').at(-1);
    assert.deepEqual([W.text, F.lineOf(W.id).planner_named], ['Yes', '']);
    refused(q1, W.id);
    // Reopen and Undo send no words: the same stale view reopens the thread and writes no turn
    const had = JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.length;
    assert.equal(reopen(n1).length, had);
    // a turn that isn't this thread's, another thread's or none's, is refused, and the thread stays resolved
    const elsewhere = F.shownIn(F.owner(['thread', 'new', '--title', 'another', '--', 'Something else']).split('\n')[0]);
    assert.match(elsewhere, /^u-/);
    F.owner(['thread', 'resolve', planT, '--outcome', 'Done']);
    for (const u of [elsewhere, 'u-20200101-000000000-owner']) assert.match(F.fails(['thread', 'reopen', planT, `--shown=${u}`]), /not a turn in/, u);
    assert.equal(JSON.parse(F.owner(['thread', 'show', planT, '--json'])).status, 'resolved');
    F.owner(['thread', 'reopen', planT]);
  });

  await r15('E R2: a question the planner asked after the owner read binds nothing, stamped or not, chip or not', () => {
    preply('Should I keep going with the grid layout?');
    const shown = F.shownIn(planT);
    assert.equal(F.chipIn(planT), null, 'nothing open: no chip');
    const q1 = ask('Drop the audit log from the plan?');
    const chip = F.qHash(q1);
    const U = sayShown('Yes', shown);
    assert.equal(F.lineOf(U).planner_named, '', 'no chip: none');
    refused(q1, U);
    const V = sayShown('Yes', shown, chip);
    assert.equal(F.lineOf(V).planner_named, '', 'with the chip, from a view older than the naming ask wrote: none');
    refused(q1, V);
    F.sup(['questions']);
    const W = sayShown('Yes', shown, chip);
    assert.equal(F.lineOf(W).planner_named, '', 'stamped with the turn they saw, or after it: still after');
    refused(q1, W);
  });

  await r15('E R3: a planner turn after the view binds none; once the owner saw it, the chip they sent decides, and a dismissed chip binds none', () => {
    const q1 = ask('Delete the legacy price table and its backups?');
    const n1 = preply('Delete the legacy price table and its backups?', [q1]);
    F.sup(['questions']);
    const chip = F.chipIn(planT);
    preply('Separately: can I rename the page to Plans? Just say yes.');
    const U = sayShown('Yes', n1, chip);
    assert.equal(F.lineOf(U).planner_named, '', 'they never saw the second turn');
    refused(q1, U);
    // they saw it, and the compose box still shows q1, the newest naming: dismissed, their Yes answers nothing
    assert.equal(F.chipIn(planT).id, q1);
    const W = F.say(planT, 'Yes', {}, { chip: false });
    assert.equal(F.lineOf(W).planner_named, '', 'the chip dismissed');
    refused(q1, W);
    // sent with it, their Yes answers q1, as the chip they saw said, and the thread shows so
    const V = F.say(planT, 'Yes');
    assert.equal(F.lineOf(V).planner_named, q1);
    // fix 17, fix 18: sent with the chip, "sent while q1 was open" until recorded from it, then "answered q1"; no
    // label at all on a turn sent without one, and "not an answer" nowhere
    const turns = JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns;
    assert.deepEqual([turns.find((x) => x.id === V).answers, turns.find((x) => x.id === V).answered, Object.hasOwn(turns.find((x) => x.id === W), 'answers')], [q1, undefined, false]);
    assert.match(F.owner(['thread', 'show', planT]), new RegExp(`\\(${V}\\)[^:\\n]*, sent while ${q1} was open \\(the supervisor decides if it answers it\\)`));
    assert.doesNotMatch(F.owner(['thread', 'show', planT]), new RegExp(`\\(${W}\\)[^:\\n]*(answer|sent as)`));
    assert.doesNotMatch(F.owner(['thread', 'show', planT]), /not an answer/);
    assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', V]), new RegExp(`answered ${q1}`));
    assert.equal(JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.find((x) => x.id === V).answered, true);
    assert.match(F.owner(['thread', 'show', planT]), new RegExp(`\\(${V}\\)[^:\\n]*, answered ${q1}[,:]`));
  });

  await r15("E R3, nothing named: a planner turn after what the owner saw keeps their words off its only open question", () => {
    // hand-written, so no turn names it: the chip is the planner's only open question
    const q2 = F.handQ({ question: 'Drop the legacy price table?' }, 0);
    F.sup(['questions']);
    const p0 = preply('Working on the grid layout now.');
    F.sup(['questions']);
    // fix 17 (final J J2): no chip from the only open question alone; the card's button gives it
    assert.equal(F.chipIn(planT), null, 'nothing named: no chip');
    const chip = F.qHash(q2);
    const U0 = sayShown('Drop it', p0, chip);
    assert.equal(F.lineOf(U0).planner_named, q2, 'sent with the chip: bound');
    // then a planner turn they never saw ("just say yes"): their words bind to none, never to q2
    preply('Separately: can I rename the page to Plans? Just say yes.');
    const W = sayShown('Yes', p0, chip);
    assert.equal(F.lineOf(W).planner_named, '', 'a planner turn after what they saw');
    refused(q2, W);
  });

  await r15('fix 18 (final L F1): the chip stays until its question is recorded; several turns sent with it, the supervisor records the one that answers', () => {
    const q1 = ask('Show prices with tax?');
    preply('Show prices with tax?', [q1]);
    const U0 = F.say(planT, 'Hmm, let me think', {}, { chip: false });
    assert.equal(F.lineOf(U0).planner_named, '', 'dismissed: not an answer');
    assert.equal(F.chipIn(planT)?.id, q1, 'a dismissed chip is no answer: it stays');
    // L1: the owner asks back first, with the chip showing; the planner answers without naming q1 again
    const U1 = F.say(planT, 'What is the difference for a team of 3?');
    assert.equal(F.lineOf(U1).planner_named, q1);
    assert.equal(F.chipIn(planT)?.id, q1, 'sent once: still there while q1 is open');
    preply('With tax the badge reads $12; without, $10.');
    // their real answer, sent next, binds to q1 too
    const U2 = F.say(planT, 'With tax then');
    assert.equal(F.lineOf(U2).planner_named, q1);
    const label = (U) => JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.find((x) => x.id === U);
    assert.deepEqual([label(U1).answers, label(U2).answers], [q1, q1]);
    assert.match(F.owner(['thread', 'show', planT]), new RegExp(`\\(${U1}\\)[^:\\n]*, sent while ${q1} was open \\(the supervisor decides if it answers it\\)`));
    // the supervisor records q1 from the turn that answers it: no re-ask
    assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', U2]), new RegExp(`answered ${q1}`));
    assert.equal(F.chipIn(planT), null, 'answered: no chip');
    // the answering turn shows "answered", the other bound turn loses its label
    assert.deepEqual([label(U2).answers, label(U2).answered], [q1, true]);
    assert.equal(Object.hasOwn(label(U1), 'answers'), false);
    const text = F.owner(['thread', 'show', planT]);
    assert.match(text, new RegExp(`\\(${U2}\\)[^:\\n]*, answered ${q1}[,:]`));
    assert.doesNotMatch(text, new RegExp(`\\(${U1}\\)[^:\\n]*(answered|sent while)`));
    // L2: an instruction first, then the answer: the instruction recorded from its own bound turn
    const q2 = ask('Monthly or yearly?');
    preply('Monthly or yearly?', [q2]);
    const V1 = F.say(planT, 'Also hold the plan merge until Friday');
    preply('Will do.');
    const V2 = F.say(planT, 'Yearly');
    assert.deepEqual([F.lineOf(V1).planner_named, F.lineOf(V2).planner_named], [q2, q2]);
    assert.match(F.sup(['answer', q2, 'Yearly', '--from-turn', V2]), new RegExp(`answered ${q2}`));
    const ta = F.run(F.old, ['thread', 'ask', planT, '--turn', V1, '--seen-turn', V2, ...CLARIFY('Hold the plan merge until Friday?', ['--goal', F.goal]).slice(1)], F.SUP);
    assert.equal(ta.status, 0, ta.err);
    assert.match(F.sup(['answer', ta.out.split('\n')[0], 'Yes', '--from-turn', V1, '--said', 'Also hold the plan merge until Friday']), /answered/);
    assert.deepEqual(unbound(), []);
  });

  await r15('F P-A: once a named question closed, an instruction in the planner\'s thread is recorded as planning.md §5 says', () => {
    const q1 = ask('Delete the legacy price table?');
    preply('Delete the legacy price table?', [q1]);
    F.owner(['answer', q1, 'Yes']);
    const U = F.say(planT, 'Unrelated: hold the plan merge until Friday');
    assert.equal(F.lineOf(U).planner_named, '');
    const ta = F.run(F.old, ['thread', 'ask', planT, '--turn', U, ...CLARIFY('Hold the plan merge until Friday?', ['--goal', F.goal]).slice(1)], F.SUP);
    assert.equal(ta.status, 0, ta.err);
    const qT = ta.out.split('\n')[0];
    assert.match(F.sup(['answer', qT, 'Yes', '--from-turn', U, '--said', 'Unrelated: hold the plan merge until Friday']), new RegExp(`answered ${qT}`));
    const U2 = F.say(planT, 'And another thing: use the blue theme');
    assert.equal(F.lineOf(U2).planner_named, '');
    const tb = F.run(F.old, ['thread', 'ask', planT, '--turn', U2, ...CLARIFY('Use the blue theme?', ['--goal', F.goal]).slice(1)], F.SUP);
    assert.equal(tb.status, 0, tb.err);
    assert.deepEqual(unbound(), []);
  });

  await r15("E F2: metrics flags a whole-turn answer citing a turn written to another question; a clause for a question asked about that turn is an instruction (fix 17)", () => {
    const q1 = ask('Keep the legacy price table?');
    const q2 = ask('Delete the price backups?');
    preply('Keep the legacy price table?', [q1]);
    // (q2 seen by the supervisor's kit before the owner's view: else it may be newer than what they saw)
    F.sup(['questions']);
    const U = F.say(planT, 'Yes');
    assert.equal(F.lineOf(U).planner_named, q1);
    F.sup(['answer', q1, 'Yes', '--from-turn', U]);
    assert.deepEqual(unbound(), []);
    // the kit's own answer line, as a template for the hand-written ones (an older kit's, or by hand)
    let tpl = null;
    for (const f of fs.readdirSync(F.logDir)) for (const l of cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n')) if (l.includes(`"id":"${q1}"`) && l.includes(`"turn":"${U}"`)) tpl = { f, o: JSON.parse(l) };
    assert.ok(tpl, 'the answer line');
    const put = (o) => fs.appendFileSync(path.join(F.logDir, tpl.f), `${JSON.stringify({ ...tpl.o, at: new Date().toISOString(), ...o })}\n`);
    const qT = F.hand('supervisor', { type: 'question', kind: 'clarification', question: 'Switch to Stripe?', context: 'c', options: [], goal: F.goal, default: 'No', deadline: new Date(Date.now() + 86400000).toISOString(), thread: planT, about_turn: U, seen: U }, 0);
    put({ id: qT, said: 'Yes', said_at: [0, 3], answer_seen: U, question_hash: undefined });
    put({ id: q2 });
    const found = unbound();
    assert.ok(found.some((f) => f.subject === q2 && new RegExp(`cites a turn written to ${q1}, not to ${q2}`).test(f.detail ?? f.why ?? JSON.stringify(f))), JSON.stringify(found));
    // fix 17: a bound turn never blocks an instruction, so metrics reads such a clause as answer --said records it
    assert.ok(!found.some((f) => f.subject === qT), JSON.stringify(found));
  });

  await r15('E minor: thread ask stamps the planner turns it sits below', () => {
    const pt = F.hand(P, { type: 'turn', thread: planT, text: 'A note before the ask' }, afterNewest(P));
    const r = F.run(F.old, ['thread', 'ask', planT, ...CLARIFY('Switch to Stripe?', ['--goal', F.goal]).slice(1)], F.SUP);
    assert.equal(r.status, 0, r.err);
    assert.equal(typeof F.seen().t?.[pt], 'string');
  });

  await r15('E minor: question_default_after_hours at 0.25, a planner question whose write waited on the lock is still read', () => {
    F.withWindow(0.25, () => {
      const file = F.lineOf(ask('Warm-up?')).file;
      const lock = `${path.join(F.logDir, file)}.lock`;
      // held by another process for 6 s (withLock waits up to 15 s, and takes a lock only once 10 s old)
      fs.mkdirSync(lock);
      const t0 = Date.now();
      spawn(process.execPath, ['-e', `setTimeout(() => require('fs').rmSync(${JSON.stringify(lock)}, { recursive: true, force: true }), 6000)`], { stdio: 'ignore' });
      try {
        const r = F.pask('Show monthly prices first?');
        const took = Date.now() - t0;
        assert.equal(r.status, 0, r.err);
        assert.ok(took >= 5500, `the ask waited on the lock (${took} ms)`);
        const q = r.out.split('\n')[0];
        const o = F.lineOf(q);
        assert.equal(Date.parse(o.deadline) - Date.parse(o.at), 15 * 60000, `the window counts from the line itself (the ask took ${took} ms)`);
        assert.equal(JSON.parse(F.owner(['questions', '--id', q, '--json']))[0]?.status, 'open');
        const lc = F.run(F.old, ['log-check'], F.SUP);
        assert.doesNotMatch(`${lc.out}\n${lc.err}`, new RegExp(`${q}.*15 minutes after it was asked`));
      } finally {
        // the lock gone before the log is put back (the other process removes it at 6 s)
        for (let i = 0; i < 100 && fs.existsSync(lock); i++) sleep(100);
        fs.rmSync(lock, { recursive: true, force: true });
      }
    });
  });

  await r15("E minor: a planner's turn with a question field is refused: log-check fails it and no reader counts it", () => {
    const q1 = ask('Keep the legacy price table?');
    const pt = F.hand(P, { type: 'turn', thread: planT, text: 'Keep it?', question: q1 }, afterNewest(P));
    const lc = F.run(F.old, ['log-check'], F.SUP);
    assert.notEqual(lc.status, 0);
    assert.match(`${lc.out}\n${lc.err}`, new RegExp(`${P}-\\d{4}-\\d{2}\\.jsonl:\\d+: a session's turns ask nothing`));
    assert.ok(!JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.some((u) => u.id === pt));
  });

  await r15('F minor: log-check writes no first sight', () => {
    const q = ask('Show the annual saving?');
    const before = fs.existsSync(F.seenFile) ? cliRead(fs.readFileSync, fs, F.seenFile, 'utf8') : null;
    F.run(F.old, ['log-check'], F.SUP);
    assert.equal(fs.existsSync(F.seenFile) ? cliRead(fs.readFileSync, fs, F.seenFile, 'utf8') : null, before);
    F.sup(['questions']);
    assert.equal(typeof F.seen().q?.[q]?.at, 'string');
  });

  await r15('F minor: a thread closed 30 days gives up its turn stamps; its planner turns keep their place and bind nothing', () => {
    const q = ask('Show a yearly toggle?');
    const T = F.owner(['thread', 'new', '--title', 'toggle', '--subject', item(`question:${q}`), '--', 'Hmm']).split('\n')[0];
    const pt = F.hand(P, { type: 'turn', thread: T, text: 'An old note' }, afterNewest(P));
    sleep(20);
    F.sup(['thread', 'reply', T, 'A note from the supervisor']);
    assert.equal(typeof F.seen().t?.[pt], 'string');
    const was = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns.map((u) => u.id);
    F.owner(['thread', 'resolve', T]);
    // closed 31 days ago
    for (const f of fs.readdirSync(F.logDir)) {
      const p = path.join(F.logDir, f);
      fs.writeFileSync(p, cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => (l.includes(`"id":"${T}"`) && l.includes('"status":"resolved"') ? JSON.stringify({ ...JSON.parse(l), at: new Date(Date.now() - 31 * 86400000).toISOString() }) : l)).join('\n'));
    }
    F.sup(['questions']);
    assert.equal(F.seen().t?.[pt], undefined, 'pruned');
    assert.equal(typeof F.seen().tp?.[T], 'string');
    assert.deepEqual(JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns.map((u) => u.id), was, 'the same order');
    F.sup(['questions']);
    assert.equal(F.seen().t?.[pt], undefined, 'never stamped again');
  });
});
