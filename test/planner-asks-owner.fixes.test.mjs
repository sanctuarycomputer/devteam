// planner-asks-1: a planner asks the owner a clarification about its own feature itself, and the
// owner's answer (in the Inbox, or recorded by the supervisor from the question's thread) is typed
// into the planner's pane, not relayed through the supervisor; no default applies over it. Anything decision-shaped from a planner is
// refused as before. Clarifications are asked together: a second open one of the same asker warns.
// Run with TMUX unset (the fixture's own tmux server).
// planner-asks-1, continued (split from test/planner-asks-owner.test.mjs to keep each file under
// run.mjs's 300 s watchdog): the review fixes 16 to 19, and a question drafted on a planner's own branch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { hasTmux, threadsFixture, write } from './lib/kit.mjs';

const FEAT = 'pricing';
const P = `plan-${FEAT}`;
const PLANNER = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: FEAT };
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const item = (ref) => JSON.stringify({ kind: 'item', ref });
const CLARIFY = (q, more = []) => ['ask', '--kind', 'clarification', '--question', q, '--context', '1. Monthly or yearly?\n2. Per seat or flat?', '--recommendation', 'monthly, per seat', '--default', 'monthly, per seat', '--stake', '2', '--urgency', '2', ...more];

// fix 17, fix 18: the dashboard's chip functions, cut by name out of index.html and run under node:vm with the page's
// DATA and TL as given (load(questions) gives a fresh context)
const DASH = new URL('../docs/devteam/dashboard/index.html', import.meta.url);
const dashLine = (src, name) => { const i = src.indexOf(`\nconst ${name} = `); assert.ok(i >= 0, name); return src.slice(i, src.indexOf('\n', i + 1)); };
const dashFn = (src, name) => { const i = src.indexOf(`\nfunction ${name}(`); assert.ok(i >= 0, name); return src.slice(i, src.indexOf('\n}\n', i) + 2); };
const freshTL = () => ({ retry: null, chipFor: null, chipOff: new Set(), chipSeen: new Map(), chipHold: new Map(), chipPick: new Map(), draft: null });
const CHIP_PARTS = (src) => `${dashLine(src, 'tNaming')}${dashLine(src, 'tChipKey')}${dashLine(src, 'tServerTurns')}${dashFn(src, 'tlChipRaw')}${dashFn(src, 'tlChip')}${dashFn(src, 'tlChipMove')}${dashFn(src, 'tlChipHeld')}${dashFn(src, 'tlChipBack')}${dashFn(src, 'tlChipSent')}${dashLine(src, 'tAnswering')}${dashLine(src, 'tShown')}${dashLine(src, 'tClientId')}`;
async function pageChip(vm) {
  const src = fs.readFileSync(DASH, 'utf8');
  return (questions) => {
    const ctx = vm.createContext({ DATA: { questions }, TL: freshTL() });
    vm.runInContext(`${CHIP_PARTS(src)}\n;globalThis.api = { tlChip, tlChipRaw, tlChipMove, tlChipHeld, tlChipBack, tlChipSent, tAnswering };`, ctx);
    return ctx;
  };
}

function fixture(name) {
  const F = threadsFixture(name);
  const session = F.sup(['settings', '--get', 'tmux_session']);
  const tmux = (args) => spawnSync('tmux', args, { env: F.env(), encoding: 'utf8' });
  const agentFile = path.join(F.base, 'agent.mjs');
  write(agentFile, "import fs from 'node:fs';\nprocess.stdout.write('stand-in\\n');\nprocess.stdin.on('data', (d) => fs.appendFileSync(process.argv[2], String(d)));\n");
  // a window in the fleet's session running a stand-in agent that logs what is typed into it
  const pane = (win) => {
    const keys = path.join(F.base, `keys-${win}.txt`);
    const cmd = `${process.execPath} ${agentFile} ${keys}`;
    const up = tmux(['has-session', '-t', `=${session}`]).status === 0;
    const r = up ? tmux(['new-window', '-d', '-t', `=${session}:`, '-n', win, cmd]) : tmux(['new-session', '-d', '-x', '220', '-y', '50', '-s', session, '-n', win, cmd]);
    assert.equal(r.status, 0, r.stderr);
    for (let i = 0; i < 300 && !/stand-in/.test(tmux(['capture-pane', '-p', '-t', `=${session}:${win}`]).stdout ?? ''); i++) sleep(100);
    return { typed: () => (fs.existsSync(keys) ? fs.readFileSync(keys, 'utf8') : '') };
  };
  const kill = (win) => tmux(['kill-window', '-t', `=${session}:${win}`]);
  const lineOf = (id) => {
    let o = null;
    for (const f of fs.readdirSync(F.logDir)) for (const l of fs.readFileSync(path.join(F.logDir, f), 'utf8').split('\n')) {
      if (!l.trim()) continue;
      const x = JSON.parse(l);
      if (x.id === id) o = { ...(o ?? {}), ...x, file: o?.file ?? f };
    }
    return o ?? {};
  };
  // the planner for FEAT in flight: its branch (planners() lists it), a ticket of its own
  F.g(['branch', `plan/${FEAT}`], F.old);
  F.sup(['feature', 'add', FEAT, '--json', JSON.stringify({ title: 'Pricing', goals: [F.goal], stories: [{ id: 'PR-S1', text: 'a story', release: 'v1.0.0' }] })]);
  F.sup(['feature', 'add', 'other', '--json', JSON.stringify({ title: 'Other', goals: [F.goal], stories: [{ id: 'OT-S1', text: 'a story', release: 'v1.0.0' }] })]);
  const ticket = (id, feature) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: [feature === FEAT ? 'PR-S1' : 'OT-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
  ticket('web-01-price', FEAT);
  ticket('web-02-else', 'other');
  // a planner asks about its own goal (planner-asks-1 requires --goal or --ticket)
  const pask = (q, more = []) => F.run(F.old, CLARIFY(q, ['--goal', F.goal, ...more]), PLANNER);
  // the question's deadline, moved into the past in whichever file holds it, with its asking two
  // days back (a planner's deadline is at least 15 minutes after it asked, on read)
  // and the supervisor's kit's first sight of it two days back too (its default counts from there)
  const seenFile = path.join(F.old, 'docs/devteam/run/planner-questions-seen.json');
  // (its hash left out, which the kit's next read takes from the line as it then stands)
  // (the rest of the file kept: its turns' stamps, and since, when it was begun)
  const seenAgo = (qid, ms) => { let m = {}; try { m = JSON.parse(fs.readFileSync(seenFile, 'utf8')); } catch {} fs.writeFileSync(seenFile, JSON.stringify({ ...m, q: { ...(m.q ?? {}), [qid]: { at: new Date(Date.now() - ms).toISOString(), ...(Number.isFinite(m.q?.[qid]?.wait) ? { wait: m.q[qid].wait } : {}) } }, t: m.t ?? {} })); };
  const seen = () => { try { return JSON.parse(fs.readFileSync(seenFile, 'utf8')); } catch { return {}; } };
  // the default window as settings.md gives it, set for fn's run and put back after
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const withWindow = (hours, fn) => { const was = fs.readFileSync(sf, 'utf8'); fs.writeFileSync(sf, was.replace('"gates": {}', `"gates": {}, "question_default_after_hours": ${hours}`)); try { return fn(); } finally { fs.writeFileSync(sf, was); } };
  const past = (qid, { seen = true } = {}) => {
    if (seen) seenAgo(qid, 2 * 86400000);
    for (const f of fs.readdirSync(F.logDir)) {
      const p = path.join(F.logDir, f);
      fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => (l.includes(`"id":"${qid}"`) && l.includes('"deadline"') ? JSON.stringify({ ...JSON.parse(l), at: new Date(Date.now() - 2 * 86400000).toISOString(), deadline: new Date(Date.now() - 60000).toISOString() }) : l)).join('\n'));
    }
  };
  // a planner's question written by hand, valid as ask would write it
  const handQ = ({ file, ...o } = {}, ago = 0) => F.hand(P, { type: 'question', kind: 'clarification', question: 'Which?', context: 'c', options: [], goal: F.goal, default: 'monthly', deadline: new Date(Date.now() - ago + 86400000).toISOString(), ...o }, ago, file);
  // the owner's turn as the dashboard sends it (review 15): with the newest turn their view showed
  const shownIn = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns.at(-1)?.id;
  // fix 16: and the answering chip their compose box showed (thread show's answering, as the server
  // gives the page), unless they dismissed it (chip: false); answering: <qid> is the question whose
  // card's Talk to the planner opened the thread, with its hash as the page's data has it
  const chipArg = (q) => (q ? [`--answering=${q.id}:${q.hash}`] : []);
  // (fix 17: a planner's question's chip hash is its 128-bit answering_hash; any other's, its question hash)
  const qHash = (qid) => { const v = JSON.parse(F.owner(['questions', '--id', qid, '--json']))[0]; return { ...v, hash: v.answering_hash ?? v.hash }; };
  const chipIn = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json'])).answering ?? null;
  const say = (T, words, env = {}, { chip = true, answering = null } = {}) => {
    const v = JSON.parse(F.owner(['thread', 'show', T, '--json']));
    const c = !chip ? null : answering ? qHash(answering) : v.answering ?? null;
    return F.owner(['thread', 'say', T, `--shown=${v.turns.at(-1)?.id}`, ...chipArg(c), '--', words], env).split('\n')[0];
  };
  // a new thread as the page starts it: the chip the card's Talk to the planner (answering) or its subject gave
  const start = (subject, words, env = {}, { answering = null, title = 'about it' } = {}) => F.owner(['thread', 'new', '--title', title, '--subject', item(subject), ...chipArg(answering ? qHash(answering) : null), '--', words], env).split('\n')[0];
  return { ...F, pane, kill, lineOf, pask, past, seenAgo, seenFile, seen, withWindow, handQ, shownIn, say, start, chipIn, qHash };
}

test('planner-asks-1 fix 16: the owner\'s write says what it answers', async (t) => {
  const F = fixture('planner-asks-r16');
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const show = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
  const planRef = `planner:${FEAT}`;
  const refused = (q, U, words = 'Yes') => { const r = F.run(F.old, ['answer', q, words, '--from-turn', U], F.SUP); assert.notEqual(r.status, 0, `${q} from ${U}`); return r.err; };
  const records = (q, U, words = 'Yes') => assert.match(F.sup(['answer', q, words, '--from-turn', U]), new RegExp(`answered ${q} \\(from ${U};`));
  const unbound = () => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound');
  const ownerTurns = () => [...new Set(JSON.parse(F.owner(['thread', 'list', '--all', '--json'])).flatMap((x) => x.turns.filter((u) => u.by === 'owner').map((u) => u.id)))];
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  // each case on a log of its own, and the planner's thread resolved after it, so the next starts its own
  const r16 = async (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  const preply = (T, words, refs = []) => {
    const base = ['thread', 'reply', T, words, ...refs.flatMap((q) => ['--refs', `question:${q}`]), '--off-subject', 'naming the question the owner answers here'];
    let r = F.run(F.old, base, PLANNER);
    if (r.status !== 0 && /--anyway/.test(r.err)) r = F.run(F.old, [...base, '--anyway'], PLANNER);
    assert.equal(r.status, 0, r.err);
    return show(T).turns.filter((u) => u.writer === P).pop().id;
  };

  await r16('G1: a new "Talk to the planner" thread with no chip binds to none, its question read by the kit or not; with the chip it binds', () => {
    const q1 = ask('Delete the legacy price table and its backups?');
    const T = F.start(planRef, 'Yes, go ahead');
    const U = show(T).turns[0].id;
    assert.deepEqual([F.lineOf(U).planner_open?.length, F.lineOf(U).planner_named], [1, ''], 'the snapshot kept, bound to none');
    refused(q1, U);
    F.owner(['thread', 'resolve', T]);
    // G1b: after the supervisor's kit read q1
    F.sup(['questions']);
    const T2 = F.start(planRef, 'Yes, go ahead', {}, { title: 'again' });
    const U2 = show(T2).turns[0].id;
    assert.equal(F.lineOf(U2).planner_named, '');
    refused(q1, U2);
    F.owner(['thread', 'resolve', T2]);
    // the button on q1's card carried it: the chip, and the words answer q1
    const T3 = F.start(planRef, 'Yes, go ahead', {}, { answering: q1, title: 'third' });
    const U3 = show(T3).turns[0].id;
    assert.equal(F.lineOf(U3).planner_named, q1);
    records(q1, U3);
    assert.deepEqual(unbound(), []);
  });

  await r16("G2: a planner's turn naming a question not yet in the log fails log-check, and the owner's words written under it bind to none", () => {
    const T = F.start(planRef, 'How is it going?');
    const qx = `q-20261207-000000001-${P}`;
    const n = F.hand(P, { type: 'turn', thread: T, text: 'Keep the legacy price table?', refs: [`question:${qx}`] }, 0);
    let lc = F.run(F.old, ['log-check'], F.SUP);
    assert.notEqual(lc.status, 0);
    assert.match(`${lc.out}\n${lc.err}`, new RegExp(`${n}, a planner's turn, names ${qx}, no question in the log`));
    // the owner's view: that turn newest, and no chip (no such question)
    const shown = F.shownIn(T);
    assert.equal(shown, n);
    assert.equal(F.chipIn(T), null);
    sleep(5);
    F.handQ({ id: qx, question: 'Delete every price backup now?' }, 0);
    const U = F.owner(['thread', 'say', T, `--shown=${shown}`, '--', 'Yes']).split('\n')[0];
    assert.equal(F.lineOf(U).planner_named, '');
    refused(qx, U);
    lc = F.run(F.old, ['log-check'], F.SUP);
    assert.match(`${lc.out}\n${lc.err}`, new RegExp(`${n}, a planner's turn, names ${qx}, a question whose line \\(.*\\) comes after this turn's`));
  });

  await r16("G2b: a question line backdated before the turn naming it, first seen by the kit after it, fails log-check", () => {
    const T = F.start(planRef, 'How is it going?');
    const qx = `q-20261207-000000002-${P}`;
    const n = F.hand(P, { type: 'turn', thread: T, text: 'Keep the legacy price table?', refs: [`question:${qx}`] }, 0);
    F.sup(['thread', 'show', T]);
    assert.equal(typeof F.seen().t?.[n], 'string', 'the kit saw the turn');
    sleep(20);
    F.handQ({ id: qx, question: 'Delete every price backup now?' }, 60000);
    F.sup(['questions']);
    const lc = F.run(F.old, ['log-check'], F.SUP);
    assert.notEqual(lc.status, 0);
    assert.match(`${lc.out}\n${lc.err}`, new RegExp(`${n}, a planner's turn, names ${qx}, a question the supervisor's kit first saw \\(.*\\) after it first saw this turn`));
  });

  await r16('G3: a question rewritten in place after the owner\'s view binds nothing: the chip they sent hashes the words they saw', () => {
    const T = F.start(planRef, 'How is it going?');
    const q1 = ask('Keep the legacy price table?');
    const chip = F.chipIn(T);
    assert.equal(chip.id, q1, 'ask named it in the planner\'s thread: the chip');
    const shown = F.shownIn(T);
    const f = path.join(F.logDir, F.lineOf(q1).file);
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('Keep the legacy price table?', 'Delete every price backup now?'));
    const U = F.owner(['thread', 'say', T, `--shown=${shown}`, `--answering=${q1}:${chip.hash}`, '--', 'Yes']).split('\n')[0];
    assert.equal(F.lineOf(U).planner_named, '', 'the hash of the words they saw is not the words now');
    refused(q1, U);
    // the chip now shows the new words, with their hash: sent with that, the words are theirs to answer
    assert.notEqual(F.chipIn(T).hash, chip.hash);
  });

  await r16("H P1: Talk to the planner from the question's card, on the planner's open thread: the owner's answer binds at once, no re-ask", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    preply(T, 'Two tiers it is.');
    F.sup(['questions']);
    const before = ownerTurns().length;
    const q1 = ask('Billing period: monthly or yearly?');
    F.sup(['questions']);
    const U = F.say(T, 'Yearly', {}, { answering: q1 });
    assert.equal(F.lineOf(U).planner_named, q1);
    records(q1, U, 'Yearly');
    assert.equal(ownerTurns().length, before + 1, 'the owner wrote once');
    assert.deepEqual(unbound(), []);
  });

  await r16("H P1b: two open, no turn naming either: only the card's button gives a chip, and it binds that one", () => {
    // asked while no thread of the planner's was open, so ask named neither
    const qa = ask('Monthly or yearly?');
    const qb = ask('Per seat or flat?');
    F.sup(['questions']);
    const T = F.start(planRef, 'Keep it to two tiers');
    assert.equal(F.chipIn(T), null, 'two open, nothing named: no chip of the server\'s');
    const U = F.say(T, 'Flat', {}, { answering: qb });
    assert.equal(F.lineOf(U).planner_named, qb);
    refused(qa, U);
    records(qb, U, 'Flat');
  });

  await r16('H P4: the planner mentions its Inbox question without --refs; ask named it, so the owner\'s answer binds', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Should prices include tax?');
    assert.ok(show(T).turns.some((u) => u.writer === P && u.refs.includes(`question:${q1}`)), 'ask named it in the thread');
    preply(T, 'Asked you about tax in the Inbox.');
    const U = F.say(T, 'Yes, inclusive');
    assert.equal(F.lineOf(U).planner_named, q1);
    records(q1, U, 'Yes, inclusive');
  });

  await r16('H P2: a follow-up exchange without re-naming: the chip stays, and the owner\'s answer binds', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Per seat or flat?');
    preply(T, 'Per seat or flat?', [q1]);
    const Q = F.say(T, 'What is the difference for a team of 3?', {}, { chip: false });
    assert.equal(F.lineOf(Q).planner_named, '', 'the owner\'s own question, the chip dismissed');
    preply(T, 'Per seat is 3 x $10; flat is $25.');
    const U = F.say(T, 'Flat then');
    assert.equal(F.lineOf(U).planner_named, q1);
    records(q1, U, 'Flat');
  });

  await r16('H P3 (control): the planner names it again in its explanation: still binds', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Per seat or flat?');
    F.say(T, 'What is the difference for a team of 3?', {}, { chip: false });
    preply(T, 'Per seat is 3 x $10; flat is $25. Per seat or flat?', [q1]);
    const U = F.say(T, 'Flat then');
    assert.equal(F.lineOf(U).planner_named, q1);
    records(q1, U, 'Flat');
  });

  await r16('a dismissed chip binds to none, in a new thread and an open one', () => {
    const q1 = ask('Monthly or yearly?');
    const T = F.start(`question:${q1}`, 'Hmm, not sure yet');
    assert.equal(F.lineOf(show(T).turns[0].id).planner_named, '', 'a new card thread started with the chip dismissed');
    // fix 17: the card's own question is no chip by itself; the supervisor's naming there makes it one
    assert.equal(F.chipIn(T), null, "the card's own question alone is no chip");
    F.sup(['thread', 'reply', T, 'From the Inbox: monthly or yearly?', '--refs', `question:${q1}`]);
    assert.equal(F.chipIn(T).id, q1);
    const U = F.say(T, 'Let me think', {}, { chip: false });
    assert.equal(F.lineOf(U).planner_named, '');
    refused(q1, U);
    const V = F.say(T, 'Yearly');
    assert.equal(F.lineOf(V).planner_named, q1);
    records(q1, V, 'Yearly');
  });

  await r16('a stale view with the chip binds to none: a question no turn named, first seen after the shown turn, or in the same pass', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    F.sup(['questions']);
    const chip = F.chipIn(T);
    const shown = F.shownIn(T);
    sleep(5);
    // a question the planner wrote by hand, no turn naming it, read by the kit after the shown turn
    const qh = F.handQ({ question: 'Drop the free tier?' }, 0);
    F.sup(['questions']);
    const U = F.owner(['thread', 'say', T, `--shown=${shown}`, `--answering=${q1}:${chip.hash}`, '--', 'Yes']).split('\n')[0];
    assert.equal(F.lineOf(U).planner_named, '', 'stale: a question came after what they saw');
    refused(q1, U);
    F.sup(['withdraw', qh, '--reason', 'test']);
  });

  await r16("the same pass (G's weak check): a question no turn named, first seen in the same pass as the shown turn, counts as after it", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    // ask names q1 in the thread; a hand-written q2 beside it; the kit reads all three in one pass
    const q1 = ask('Monthly or yearly?');
    const q2 = F.handQ({ question: 'Drop the free tier?' }, 0);
    F.sup(['questions']);
    const shown = F.shownIn(T);
    assert.equal(F.seen().t?.[shown], F.seen().q?.[q2]?.at, 'one pass');
    const U = F.say(T, 'Yearly', {}, { answering: q1 });
    assert.equal(F.lineOf(U).planner_named, '', 'q2 may have come after the view');
    refused(q1, U);
    // a question a shown turn named is no news: q3 and q4, both named by ask, read in one pass
    F.sup(['withdraw', q2, '--reason', 'test']);
    F.sup(['withdraw', q1, '--reason', 'test']);
    const q3 = ask('Per seat or flat?');
    const q4 = ask('Show a yearly saving?');
    F.sup(['questions']);
    assert.equal(F.seen().q?.[q3]?.at, F.seen().q?.[q4]?.at, 'one pass');
    const V = F.say(T, 'Flat');
    assert.equal(F.lineOf(V).planner_named, q4, 'the chip: the newest naming');
    const W = F.say(T, 'Flat', {}, { answering: q3 });
    assert.equal(F.lineOf(W).planner_named, q3);
    records(q3, W, 'Flat');
  });

  await r16('writes with no --answering bind to none; thread say --answering from a terminal binds; a bad value is refused; a non-owner may not send it', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const shown = F.shownIn(T);
    const U = F.owner(['thread', 'say', T, `--shown=${shown}`, '--', 'Yearly']).split('\n')[0];
    assert.equal(F.lineOf(U).planner_named, '');
    // thread show prints the chip, and the command that sends it
    const text = F.owner(['thread', 'show', T]);
    const chip = F.chipIn(T);
    assert.match(text, new RegExp(`answering: ${q1} .*--answering=${q1}:${chip.hash}`));
    // fix 17: sent without the chip, no label
    assert.match(text, new RegExp(`\\(${U}\\), routed to [^:,]*:`));
    assert.equal(chip.hash.length, 32, 'the chip hash is 128 bits');
    const V = F.owner(['thread', 'say', T, `--shown=${F.shownIn(T)}`, `--answering=${q1}:${chip.hash}`, '--', 'Yearly']).split('\n')[0];
    assert.equal(F.lineOf(V).planner_named, q1);
    const bad = F.run(F.old, ['thread', 'say', T, '--answering=nonsense', '--', 'x'], {});
    assert.notEqual(bad.status, 0);
    assert.match(bad.err, /--answering nonsense: <q-id>:<hash>/);
    const sup = F.run(F.old, ['thread', 'reply', T, 'x', `--answering=${q1}:${chip.hash}`], F.SUP);
    assert.notEqual(sup.status, 0);
    assert.match(sup.err, /--answering goes with the owner's own turn/);
    // another question's id (not about this thread) binds none
    const other = F.sup(CLARIFY('Switch to Stripe?', ['--goal', F.goal])).split('\n')[0];
    const W = F.owner(['thread', 'say', T, `--shown=${F.shownIn(T)}`, `--answering=${other}:${F.qHash(other).hash}`, '--', 'Yes']).split('\n')[0];
    assert.equal(F.lineOf(W).planner_named, '', 'not about this thread');
    // a question closed since the chip was shown binds none
    F.owner(['answer', q1, 'Yearly']);
    const X = F.owner(['thread', 'say', T, `--shown=${F.shownIn(T)}`, `--answering=${q1}:${chip.hash}`, '--', 'Yearly, I said']).split('\n')[0];
    assert.equal(F.lineOf(X).planner_named, '', 'closed');
  });

  await r16('ask names the question in the planner\'s open thread; with none open it writes no turn', () => {
    const q0 = ask('Show a yearly toggle?');
    assert.ok(!JSON.parse(F.owner(['thread', 'list', '--all', '--json'])).some((x) => x.turns.some((u) => u.refs.includes(`question:${q0}`))), 'no thread: no naming');
    const T = F.start(planRef, 'Keep it to two tiers');
    const r = F.pask('Show monthly prices first?');
    assert.equal(r.status, 0, r.err);
    const q1 = r.out.split('\n')[0];
    assert.match(r.out, new RegExp(`named in ${T} \\(u-`));
    const n = show(T).turns.at(-1);
    assert.deepEqual([n.writer, n.refs, n.text], [P, [`question:${q1}`], 'Asked you in the Inbox: Show monthly prices first?']);
    assert.equal(F.chipIn(T).id, q1);
    const lc = F.run(F.old, ['log-check'], F.SUP);
    assert.doesNotMatch(`${lc.out}\n${lc.err}`, /a planner's turn, names/);
  });
});

test('planner-asks-1 from its own worktree: a question about a ticket or goal drafted only on its branch reaches the Inbox', async (t) => {
  const F = fixture('planner-asks-wt');
  t.after(() => F.done());
  const B = 'billing';
  const root = path.join(F.old, '.worktrees', `plan-${B}`);
  F.g(['worktree', 'add', '-q', '-b', `plan/${B}`, root, 'main'], F.old);
  const PL = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: B };
  const inWt = (args) => { const r = F.run(root, args, PL); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err}`); return r.out; };
  // its feature line and ticket, written in its worktree: only on its branch
  inWt(['feature', 'add', B, '--json', JSON.stringify({ title: 'Billing', goals: [F.goal], stories: [{ id: 'BI-S1', text: 'a story', release: 'v1.0.0' }] })]);
  inWt(['ticket', 'add', 'bill-01-card', '--json', JSON.stringify({ title: 'card', feature: B, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['BI-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
  const mainQ = (id) => JSON.parse(F.sup(['questions', '--id', id, '--json']))[0];
  await t.test('W1: main has no ticket of it, and still lists the question, which log-check passes', () => {
    assert.equal(JSON.parse(F.sup(['dashboard-data'])).planners.find((p) => p.feature === B) !== undefined, true);
    const qt = inWt(CLARIFY('Cards only, or invoices too?', ['--ticket', 'bill-01-card'])).split('\n')[0];
    const qg = inWt(CLARIFY('Which currencies at launch?', ['--goal', F.goal])).split('\n')[0];
    for (const q of [qt, qg]) assert.equal(mainQ(q)?.status, 'open', q);
    const lc = F.run(F.old, ['log-check'], F.SUP);
    assert.equal(lc.status, 0, `${lc.out}\n${lc.err}`);
    F.owner(['answer', qt, 'Cards only']);
    assert.equal(mainQ(qt)?.status, 'answered');
  });
  await t.test("W2 (review 14, final D F1 P3): a planner's worktree with an older window than main's: its honest line passes log-check, with a warning", () => {
    // (the supervisor's kit first sees it under main's 48 hours, not before)
    const q = inWt(CLARIFY('Cards on file at signup?', ['--goal', F.goal])).split('\n')[0];
    F.withWindow(48, () => {
      F.sup(['questions']);
      const lc = F.run(F.old, ['log-check'], F.SUP);
      assert.equal(lc.status, 0, `${lc.out}\n${lc.err}`);
      assert.match(lc.out, new RegExp(`warn: ${q}: a planner's question gives a deadline .*, a shorter window than the 48 hours`));
      assert.doesNotMatch(`${lc.out}\n${lc.err}`, /sooner than ask gives/);
      assert.equal(mainQ(q)?.status, 'open');
    });
  });
});

// fix 17 (the operator's design call after finals I and J): a bound turn never blocks an instruction; the chip is
// narrow (fix 18: it stays until its question is recorded, no longer one-shot); a planner names only its own questions; every hash this change keeps is 128 bits. Each of
// I's (P1, P2, P3) and J's (J1, J2, J3, J5) probes as a case; the page's chip logic run on its own under node:vm.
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
  await t.test('page: the chip is narrow (J2, J3/I F1, J5, the stale tab); fix 18: it stays after a send', async () => {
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
      const ls = fs.readFileSync(p, 'utf8').split('\n').map((l) => { if (done || !l.includes(`"id":"${id}"`)) return l; const x = JSON.parse(l); if ((x.op ?? 'new') !== op) return l; done = true; return JSON.stringify({ ...x, ...patch }); });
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

  await t.test('page (L F2): a dismissal is kept for its naming; a newer naming of the question brings the chip back; the pick between questions named back to back', async () => {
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
  await t.test('page (K F3): tlSend sends the chip, holds it in flight, gives it back with the words on a refusal, and spends the button\'s only once the server took it; a changed chip is never spent', async () => {
    const vm = await import('node:vm');
    const src = fs.readFileSync(DASH, 'utf8');
    const Q = (id, h = 'a'.repeat(32)) => ({ id, status: 'open', question: `${id}?`, asked_by: P, answering_hash: h });
    const page = (threads, open) => {
      const els = { 'tl-c-text': { value: '' }, 'e-tl': { textContent: '' }, 'tl-card': { dataset: { key: open ?? 'new' }, hidden: false } };
      const presses = [];
      const ctx = vm.createContext({
        DATA: { questions: [Q('q-1')] }, TL: { ...freshTL(), threads, open, pend: [], seq: 0, typed: {} }, TS: {}, TH: { adopt: null, i: null },
        tlEl: (id) => els[id], sendable: () => ({ files: [] }), tBytes: (x) => String(x).length, T_TURN_MAX: 1e6, T_ENCODED_MAX: 1e6, tTooLong: () => 'too long', filesWords: () => '',
        tPendingTurn: (text, at, files) => ({ id: null, by: 'owner', at, text, refs: [], question: null, pending: true, files: files ?? [] }), tHad: () => 0, tLine: (x) => String(x ?? ''), T_TITLE_MAX: 100,
        tsFrame: () => null, press: (key, o) => presses.push(o), takeAttach: () => null, lsDel() {}, tlDraftKey: (k) => k, tlBytes() {}, qvRef: () => null, headU: () => null, uDrop() {},
        tlRelay() {}, tlDraw() {}, tlDraftSet() {}, putAttach() {}, moveAttach() {}, tlRefresh() {}, tPendId: () => null,
      });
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
      const ls = fs.readFileSync(p, 'utf8').split('\n').map((l) => { if (done || !l.includes(`"id":"${id}"`)) return l; const x = JSON.parse(l); if ((x.op ?? 'new') !== op) return l; done = true; return JSON.stringify({ ...x, ...patch }); });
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
    const U = F.hand('owner', { type: 'turn', thread: T, text: 'Wrong. Keep it.', planner_named: '', planner_unlinked: q1 }, 0);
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

  await t.test("page (final M's minors, N F2): a dismissal is of the question shown, the choice stays answering none until one is picked; each choice shows the words first seen; the Send id is kept for a resend", async () => {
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

  await t.test("page (final N's minor): tlSend sends a Send id; a resend of the same words after a failure carries the same one, a new Send a new one", async () => {
    const vm = await import('node:vm');
    const src = fs.readFileSync(DASH, 'utf8');
    const els = { 'tl-c-text': { value: '' }, 'e-tl': { textContent: '' }, 'tl-card': { dataset: { key: 't-1' }, hidden: false } };
    const presses = [];
    const t1 = { id: 't-1', subject: { ref: planRef }, status: 'open', turns: [{ id: 'u-1', by: 'owner', refs: [] }] };
    const ctx = vm.createContext({
      DATA: { questions: [] }, TL: { ...freshTL(), threads: [t1], open: 't-1', pend: [], seq: 0, typed: {} }, TS: {}, TH: { adopt: null, i: null },
      tlEl: (id) => els[id], sendable: () => ({ files: [] }), tBytes: (x) => String(x).length, T_TURN_MAX: 1e6, T_ENCODED_MAX: 1e6, tTooLong: () => 'too long', filesWords: () => '',
      tPendingTurn: (text, at, files) => ({ id: null, by: 'owner', at, text, refs: [], question: null, pending: true, files: files ?? [] }), tHad: () => 0, tLine: (x) => String(x ?? ''), T_TITLE_MAX: 100,
      tsFrame: () => null, press: (key, o) => presses.push(o), takeAttach: () => null, lsDel() {}, tlDraftKey: (k) => k, tlBytes() {}, qvRef: () => null, headU: () => null, uDrop() {},
      tlRelay() {}, tlDraw() {}, tlDraftSet() {}, putAttach() {}, moveAttach() {}, tlRefresh() {}, tPendId: () => null,
    });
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
