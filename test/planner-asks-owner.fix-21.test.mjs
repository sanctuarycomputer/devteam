// planner-asks-1, continued (split from test/planner-asks-owner.test.mjs, and again by review round, to keep
// each file well under run.mjs's 300 s watchdog): round 21, finals Q and R at 3e699fc2. The fixture is
// test/lib/planner-asks-fixture.mjs. Run with TMUX unset (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import { FEAT, DASH, CHIP_PARTS, dashLine, dashFn, freshTL, fixture, item } from './lib/planner-asks-fixture.mjs';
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

function r21Fixture(t, name) {
  const F = fixture(name);
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const show = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
  const turnOf = (T, U) => show(T).turns.find((x) => x.id === U);
  const view = (q) => JSON.parse(F.owner(['questions', '--id', q, '--json']))[0];
  const fails = (args, re, what = args.join(' '), env = {}) => { const r = F.run(F.old, args, env); assert.notEqual(r.status, 0, what); if (re) assert.match(r.err, re, what); return r.err; };
  const findings = (kind) => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === kind);
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const sub = (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  return { F, ask, show, turnOf, view, fails, findings, sub };
}

test("planner-asks-1 round 21 (final R F1): the owner's turn sent with the chip in the planner's thread shows on the question (round 22: which stays theirs until it is recorded or marked read)", async (t) => {
  const { F, ask, turnOf, view, findings, sub } = r21Fixture(t, 'planner-asks-r21-f1');
  const inbox = () => JSON.parse(F.owner(['hello', '--json'])).inbox;

  await sub("R's probe: a bound turn is the question's pending_turn in questions --id, dashboard-data and questions; hello's Inbox still counts it (round 22); metrics says so past the window; the owner's own answer still wins", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    assert.equal(F.chipIn(T).id, q1);
    assert.equal(view(q1).pending_turn, undefined, 'nothing answered yet');
    const n0 = inbox();
    const U = F.say(T, 'Yearly');
    assert.equal(F.lineOf(U).planner_named, q1, 'bound to q1');
    const p = view(q1).pending_turn;
    assert.deepEqual([p?.id, p?.thread, p?.text, typeof p?.at], [U, T, 'Yearly', 'string'], 'questions --id carries their turn');
    assert.equal(view(q1).status, 'open', 'still open: the supervisor records it');
    const d = JSON.parse(F.owner(['dashboard-data'])).questions.find((x) => x.id === q1);
    assert.deepEqual([d.pending_turn?.id, d.pending_turn?.text], [U, 'Yearly'], 'dashboard-data too');
    assert.match(F.sup(['questions']), new RegExp(`the owner wrote in ${T} with its chip \\(${U}, [^)]+\\): "Yearly"; its default waits: record it if it answers it \\(answer ${q1} "<their answer>" --from-turn ${U}\\), else mark it read \\(answer ${q1} --not-answer ${U}\\)`));
    assert.equal(inbox(), n0, "round 22: hello's Inbox still counts it: nothing recorded it as their answer");
    assert.equal(findings('planner-answer-unrecorded').length, 0, 'none inside the window');
    // the turn sent 20 minutes back: past the window a thread turn waits, a medium finding names it
    F.editLine(U, 'new', { at: ago(20 * 60000) });
    const f = findings('planner-answer-unrecorded');
    assert.deepEqual(f.map((x) => [x.severity, x.subject]), [['medium', q1]]);
    assert.match(f[0].detail, new RegExp(`the owner wrote with its answering chip 2\\d min ago in ${T} \\(${U}\\), and ${q1}'s answer hasn't been recorded from it, nor has it been marked read`));
    assert.match(f[0].suggestion, new RegExp(`answer ${q1} "<their answer>" --from-turn ${U}; or, if a turn outside ${q1}'s own thread isn't their answer, mark it read: answer ${q1} --not-answer ${U}`));
    // the owner answers in the card all the same: that wins, the turn shows "not used", nothing pending, no finding
    assert.match(F.owner(['answer', q1, 'Monthly']), new RegExp(`answered ${q1}`));
    assert.deepEqual([view(q1).status, view(q1).answer, view(q1).pending_turn], ['answered', 'Monthly', undefined]);
    assert.equal(turnOf(T, U).unused, q1);
    assert.equal(findings('planner-answer-unrecorded').length, 0);
  });

  await sub('recorded from the turn: nothing pending; a dismissed chip binds none, so nothing is pending either', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const U0 = F.say(T, 'Hmm, let me think', {}, { chip: false });
    assert.equal(view(q1).pending_turn, undefined, 'no chip: no answer to it');
    const U = F.say(T, 'Yearly');
    assert.equal(view(q1).pending_turn.id, U);
    assert.match(F.sup(['answer', q1, 'Yearly', '--from-turn', U]), new RegExp(`answered ${q1}`));
    assert.equal(view(q1).pending_turn, undefined);
    assert.ok(U0);
  });

  await sub('a rebound turn is spent: the other question shows its other turn; after the take-back it is that question\'s again, never the one disowned', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const U1 = F.say(T, 'Per seat');
    const U2 = F.say(T, 'Yearly');
    assert.deepEqual([view(q1).pending_turn, view(q2).pending_turn?.id], [undefined, U2], 'both sent with q2\'s chip: its newest');
    assert.match(F.sup(['answer', q1, 'Yearly', '--from-turn', U2, '--rebind', 'they wrote yearly, which is the billing question']), new RegExp(`answered ${q1}`));
    assert.equal(view(q2).pending_turn?.id, U1, 'U2 spent on q1: q2 shows U1');
    F.owner(['answer', q1, '--unrebind']);
    assert.deepEqual([view(q1).status, view(q1).pending_turn], ['open', undefined], 'q1 open again, and U2 is not its answer');
    assert.equal(view(q2).pending_turn?.id, U2, 'U2 is q2\'s again');
  });
});

test('planner-asks-1 round 21, page (round 22, finals S and T F1): the card shows the words sent with the chip as written, not answered; its countdown stays; the Inbox still counts it', { skip: NO_STRIP }, async () => {
  const vm = await import('node:vm');
  const src = appText(...PENDING_FILES);
  const P = { id: 'u-1', thread: 't-1', thread_title: 'Planning pricing', at: '2026-12-07T15:00:00.000Z', text: 'Yearly <b>' };
  const q = (id, more = {}) => ({ id, status: 'open', kind: 'clarification', question: `${id}?`, default: 'monthly', deadline: '2026-12-08T15:00:00.000Z', asked_by: 'plan-pricing', ...more });
  const ctx = appState(vm.createContext({
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), when: (x) => `WHEN(${x})`, qDoor: (x) => x.kind === 'one-way-door',
    ANSWERED: new Set(), ownerLesson: () => false, promptCount: () => 0, INBOX_D: null, DATA: null, tButton: () => null, tCounts: () => null,
  }));
  assert.equal(src.indexOf('\nconst qOwnersMove = '), -1, 'round 22: no "waits on the supervisor" filter left on the page');
  vm.runInContext(`${['qPendingTurn', 'qPendingTurns', 'pendingPlace', 'pendingPlaces', 'plannerPending'].map((n) => dashLine(src, n)).join('')}${dashFn(src, 'qDefaultHtml')}${dashFn(src, 'inboxCount')}${dashFn(src, 'panelCounts')}\n;globalThis.api = { plannerPending, qDefaultHtml, inboxCount, panelCounts };`, ctx);
  const { api } = ctx;
  const card = api.plannerPending(q('q-1', { pending_turn: P }));
  assert.match(card, /You wrote in <a class="linkish" href="#talk\/t-1">the planner's thread<\/a> with this question picked: <b>“Yearly &#60;b&#62;”<\/b> \(sent WHEN\(2026-12-07T15:00:00.000Z\)\)\. The supervisor reads it and records it if it answers this; you can answer here too\./);
  assert.doesNotMatch(card, /answered|opened/, 'never "You answered", and the time is when it was sent');
  assert.equal(api.plannerPending(q('q-2')), '', 'no turn: nothing');
  assert.equal(api.plannerPending(q('q-3', { status: 'answered', pending_turn: P })), '', 'answered: nothing');
  // the default: its countdown stays, and it says it waits for the supervisor to read their words
  const waits = api.qDefaultHtml(q('q-1', { pending_turn: P }));
  assert.match(waits, /data-default-waits>If you don’t answer by WHEN\(2026-12-08T15:00:00.000Z\), the supervisor goes with: <b>monthly<\/b>, and not before it has read what you wrote in the planner's thread/);
  assert.doesNotMatch(waits, /held/);
  assert.match(api.qDefaultHtml(q('q-2')), /<p class="meta qv-default">If you don’t answer by WHEN\(2026-12-08T15:00:00.000Z\), the supervisor goes with: <b>monthly<\/b><\/p>/);
  // the Inbox's number and its red: a pending one is still the owner's
  const door = q('q-4', { kind: 'one-way-door', pending_turn: P });
  ctx.DATA = { questions: [q('q-1', { pending_turn: P }), q('q-2'), door], ooda: { knowledge: [] } };
  assert.equal(api.inboxCount(), 3, 'all three wait on the owner');
  const c = api.panelCounts(ctx.DATA.questions, [], 0);
  assert.deepEqual([c.q.n, c.q.cls], [3, 'red'], 'counted, and the door with words pending is red');
});

test("planner-asks-1 round 21 (final Q's N1, N2; final R's minor): the Send id binds its files and a new thread's subject; reopen takes it", async (t) => {
  const { F, ask, show, fails, sub } = r21Fixture(t, 'planner-asks-r21-send');
  // dropped files in this project's laptop folder, under a HOME of the test's own
  const HOME = path.join(F.base, 'home-r21');
  const real = fs.realpathSync(F.old);
  const dir = path.join(HOME, '.devteam', 'uploads', `${path.basename(real).replace(/[^A-Za-z0-9-]+/g, '-').slice(0, 40)}-${crypto.createHash('sha256').update(real).digest('hex').slice(0, 8)}`, `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(12).toString('hex')}`);
  fs.mkdirSync(dir, { recursive: true });
  const drop = (name, body) => { const p = path.join(dir, name); fs.writeFileSync(p, body); return { name, path: p, bytes: Buffer.byteLength(body) }; };
  const a = drop('a.txt', 'aaa');
  const b = drop('b.txt', 'bbbb');
  const ENV = { HOME, DEVTEAM_BOX: 'off' };
  const used = (id) => new RegExp(`--client ${id}: this Send id was already used for other words or another question picked`);
  const id = (d) => `c-${String(d).repeat(32)}`;

  await sub("Q's N1: the same id with other files is refused, words or files alone; the same files again give back the turn", () => {
    const T = F.start(planRef, 'Keep it to two tiers', ENV);
    const n = () => show(T).turns.length;
    const say = (c, files, words = []) => ['thread', 'say', T, '--files', JSON.stringify(files), `--client=${c}`, ...(words.length ? ['--', ...words] : [])];
    const u1 = F.owner(say(id(1), [a], ['see attached']), ENV).split('\n')[0];
    const k = n();
    fails(say(id(1), [a, b], ['see attached']), used(id(1)), 'another file added', ENV);
    const again = F.owner(say(id(1), [a], ['see attached']), ENV).split('\n');
    assert.deepEqual([again[0], /already taken/.test(again[1])], [u1, true], 'the same Send');
    // files alone
    const u2 = F.owner(say(id(2), [a]), ENV).split('\n')[0];
    fails(say(id(2), [b]), used(id(2)), 'another file in its place', ENV);
    assert.equal(F.owner(say(id(2), [a]), ENV).split('\n')[0], u2);
    assert.equal(n(), k + 1, 'only the two Sends wrote turns');
    assert.deepEqual(show(T).turns.find((x) => x.id === u1).files.map((f) => f.name), ['a.txt']);
  });

  await sub("Q's N2: thread new's id binds its subject and title: another card's new thread with the same words and id is refused, never answered with the first thread", () => {
    const k = JSON.parse(F.owner(['thread', 'list', '--all', '--json'])).length;
    const goal = item(`goal:${F.goal}`);
    const t1 = F.owner(['thread', 'new', '--title', 'one', '--subject', goal, `--client=${id(3)}`, '--', 'Yes']).split('\n')[0];
    fails(['thread', 'new', '--title', 'two', `--client=${id(3)}`, '--', 'Yes'], used(id(3)), 'no subject, another title');
    fails(['thread', 'new', '--title', 'one', '--subject', item(planRef), `--client=${id(3)}`, '--', 'Yes'], used(id(3)), 'another subject');
    const again = F.owner(['thread', 'new', '--title', 'one', '--subject', goal, `--client=${id(3)}`, '--', 'Yes']).split('\n');
    assert.deepEqual([again[0], /already taken/.test(again[1])], [t1, true], 'the same Send: its thread');
    assert.equal(JSON.parse(F.owner(['thread', 'list', '--all', '--json'])).length, k + 1, 'one thread written');
  });

  await sub("R's minor: thread reopen takes the Send id: the reopen sent again, or as a say once the thread is open, gives back its turn; other words are refused", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    F.owner(['thread', 'resolve', T]);
    const r = F.owner(['thread', 'reopen', T, `--client=${id(4)}`, '--', 'Back again']).split('\n');
    assert.equal(r[0], `reopened ${T}`);
    const U = show(T).turns.at(-1).id;
    assert.deepEqual([show(T).status, F.lineOf(U).client, F.lineOf(U).client_hash?.length], ['open', id(4), 16]);
    const n = show(T).turns.length;
    const again = F.owner(['thread', 'reopen', T, `--client=${id(4)}`, '--', 'Back again']).split('\n');
    assert.match(again[1], new RegExp(`already taken: this Send \\(${id(4)}\\) is ${U} in ${T}`));
    const asSay = F.owner(['thread', 'say', T, `--client=${id(4)}`, '--', 'Back again']).split('\n');
    assert.deepEqual([asSay[0], /already taken/.test(asSay[1])], [U, true], 'the page resends it as a say');
    fails(['thread', 'say', T, `--client=${id(4)}`, '--', 'Back again, louder'], used(id(4)));
    assert.equal(show(T).turns.length, n, 'written once');
    fails(['thread', 'reopen', T, `--client=${id(5)}`], /--client goes with the words of a reopen/);
  });

  await sub("Q's N4 (mutant A3): under the lock, the id is checked within the thread: the same id in another thread is a Send of its own there", () => {
    const T1 = F.start(planRef, 'Keep it to two tiers');
    const T2 = F.owner(['thread', 'new', '--title', 'other', '--subject', item(`goal:${F.goal}`), '--', 'Something else']).split('\n')[0];
    const u1 = F.owner(['thread', 'say', T1, `--client=${id(6)}`, '--', 'Same words']).split('\n')[0];
    const u2 = F.owner(['thread', 'say', T2, `--client=${id(6)}`, '--', 'Same words']).split('\n')[0];
    assert.notEqual(u2, u1, 'not the other thread\'s turn');
    assert.equal(show(T2).turns.at(-1).id, u2, 'written in T2');
    assert.equal(F.lineOf(u2).thread, T2);
  });

  await sub("Q's N3 (mutant A1): a turn whose rebind the owner's own later answer replaced is free: once its chip question closes from another turn, it shows \"not used\"", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const U1 = F.say(T, 'Per seat');
    const U2 = F.say(T, 'Yearly');
    assert.match(F.sup(['answer', q1, 'Yearly', '--from-turn', U2, '--rebind', 'they wrote yearly, which is the billing question']), new RegExp(`answered ${q1}`));
    // q1's words rewritten in place: the rebound answer no longer counts; the owner answers it in the card
    F.editLine(q1, 'new', { question: 'Monthly or yearly billing?' });
    assert.match(F.owner(['answer', q1, 'Monthly']), new RegExp(`answered ${q1}`));
    // q2 recorded from the other turn: U2, nothing recorded from it that counts, is "not used for q2"
    assert.match(F.sup(['answer', q2, 'Per seat', '--from-turn', U1]), new RegExp(`answered ${q2}`));
    const u = show(T).turns.find((x) => x.id === U2);
    assert.deepEqual([u.unused, u.answers, u.answered], [q2, undefined, undefined]);
    assert.match(F.owner(['thread', 'show', T]), new RegExp(`\\(${U2}\\)[^:\\n]*, not used for ${q2}: it was recorded from another turn or closed, and nothing was recorded from this one:`));
  });

  await sub("Q's N5: with no first sight kept for it, a taken-back question's deadline is the supervisor's next stamp's (now plus the window), never the take-back's", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    F.say(T, 'Per seat');
    const U2 = F.say(T, 'Yearly');
    F.sup(['answer', q1, 'Yearly', '--from-turn', U2, '--rebind', 'they wrote yearly']);
    F.owner(['answer', q1, '--unrebind']);
    // the rebind and its take-back three days back, and q1's first sight gone (pruned while it was answered)
    F.editLine(q1, 'set', { at: ago(3 * 86400000 + 1000) }, (x) => typeof x.rebind === 'string');
    F.editLine(q1, 'set', { at: ago(3 * 86400000) }, (x) => typeof x.rebind_void === 'string');
    const m = F.seen();
    delete m.q[q1];
    fs.writeFileSync(F.seenFile, JSON.stringify(m));
    const before = Date.now();
    const owners = Date.parse(JSON.parse(F.owner(['questions', '--id', q1, '--json']))[0].deadline);
    assert.ok(owners > before, `the owner's deadline is ahead (${new Date(owners).toISOString()}), not the take-back's, long past`);
    // the supervisor's kit stamps it now: its deadline is the same, within the time between the two reads
    const sups = Date.parse(JSON.parse(F.sup(['questions', '--id', q1, '--json']))[0].deadline);
    assert.ok(Math.abs(sups - owners) < 120000, `${new Date(sups).toISOString()} vs ${new Date(owners).toISOString()}`);
    assert.ok(q2);
  });
});

test("planner-asks-1 round 21, page (final Q's N1, N2): the Send id is reused only for the same files and the same card", { skip: NO_STRIP }, async () => {
  const vm = await import('node:vm');
  const src = appText(...CHIP_FILES);
  const els = { 'tl-c-text': { value: '' }, 'e-tl': { textContent: '' }, 'tl-card': { dataset: { key: 't-1' }, hidden: false } };
  const presses = [];
  let files = [];
  const t1 = { id: 't-1', subject: { ref: 'goal:g-1' }, status: 'open', turns: [{ id: 'u-1', by: 'owner', refs: [] }] };
  const ctx = appState(vm.createContext({
    DATA: { questions: [] }, TL: { ...freshTL(), threads: [t1], open: 't-1', pend: [], seq: 0, typed: {} }, TS: {}, TH: { adopt: null, i: null },
    tlEl: (id) => els[id], sendable: () => ({ files }), tBytes: (x) => String(x).length, T_TURN_MAX: 1e6, T_ENCODED_MAX: 1e6, tTooLong: () => 'too long', filesWords: (n) => `${n} file dropped`,
    tPendingTurn: (text, at, f) => ({ id: null, by: 'owner', at, text, refs: [], question: null, pending: true, files: f ?? [] }), tHad: () => 0, tLine: (x) => String(x ?? ''), T_TITLE_MAX: 100,
    tsFrame: () => null, press: (key, o) => presses.push(o), takeAttach: () => null, lsDel() {}, tlDraftKey: (k) => k, tlBytes() {}, qvRef: () => null, headU: () => null, uDrop() {},
    tlRelay() {}, tlDraw() {}, tlDraftSet() {}, putAttach() {}, moveAttach() {}, tlRefresh() {}, tPendId: () => null,
  }));
  vm.runInContext(`var tlFresh = 0;${CHIP_PARTS(src)}${dashFn(src, 'tlSend')}\n;globalThis.api = { tlSend };`, ctx);
  const send = (words) => { els['tl-c-text'].value = words; ctx.api.tlSend(); const o = presses.at(-1); o.apply(); return o; };
  const failed = (o) => { o.undo(); els['tl-c-text'].value = ''; };
  const A = { name: 'a.txt', path: '/up/2026-12-07-aaaaaaaaaaaaaaaaaaaaaaaa/a.txt', bytes: 3 };
  const B = { name: 'b.txt', path: '/up/2026-12-07-aaaaaaaaaaaaaaaaaaaaaaaa/b.txt', bytes: 4 };
  // N1: files
  files = [A];
  let o = send('see attached');
  const id1 = o.build().body.client;
  failed(o);
  o = send('see attached');
  assert.equal(o.build().body.client, id1, 'the same words and files: the same Send');
  failed(o);
  files = [A, B];
  o = send('see attached');
  assert.notEqual(o.build().body.client, id1, 'another file added: a new id');
  failed(o);
  files = [B];
  o = send('');
  const id2 = o.build().body.client;
  failed(o);
  files = [A];
  o = send('');
  assert.notEqual(o.build().body.client, id2, 'files alone, another file in its place: a new id');
  failed(o);
  // N2: a new thread's id is its card's
  files = [];
  ctx.TL.open = null;
  ctx.TL.draft = { subject: { kind: 'item', ref: 'goal:g-1' }, title: 'A' };
  els['tl-card'].dataset.key = 'new:goal:g-1';
  o = send('Yes');
  assert.equal(o.build().action, 'thread-new');
  const idA = o.build().body.client;
  failed(o);
  o = send('Yes');
  assert.equal(o.build().body.client, idA, 'the same card again: the same Send');
  failed(o);
  ctx.TL.draft = { subject: { kind: 'item', ref: 'goal:g-2' }, title: 'B' };
  els['tl-card'].dataset.key = 'new:goal:g-2';
  o = send('Yes');
  assert.notEqual(o.build().body.client, idA, "another card's new thread: a Send of its own");
});

