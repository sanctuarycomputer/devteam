// Responder routing (kit-104; fast-threads.md §Routing, the spine's Routing): an owner's turn is
// routed once, when it is written, and routed_to is stored on the turn. The supervisor takes its own
// questions' threads and threads on an open question or an uncorrected decision or act; it takes
// every turn while the responder is off, gone, at a shell, stuck or overdue; the responder takes
// the rest. A turn routed to the responder is typed into its pane only when it is idle, else queued.
// wait, thread list --waiting, threadView.waiting, the findings and the accounts tick's nudge all
// read routed_to; nothing recomputes it.
// Run: node --test test/responder-routing.test.mjs (tmux, on a private TMUX_TMPDIR). wait's cases are
// test/responder-routing.wait.test.mjs; the fixture both use is test/lib/responder-routing.mjs.
// kit-1208: this file keeps R1–R3, the card section (C1–C4) and supervisor.md (S1*); the rest are test/responder-routing.<part>.test.mjs; the parts' start is test/lib/kit-1208-responder-routing.mjs.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { MIN, NO_TMUX } from './lib/responder-routing.mjs';
import { start } from './lib/kit-1208-responder-routing.mjs';

// kit-1003: threads-core runs as apps/dashboard/lib-dist/ modules, the port of the dashboard page's threads-core block;
// with no lib-dist/, every test skips locally; under CI the file fails
const LIB = new URL('../apps/dashboard/lib-dist/', import.meta.url);
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT ? { ...o, skip: UNBUILT } : o, fn); };
// the lib wired with threadsCoreState alone, as the block loaded by itself in vm: the names the vm context held
const threadsCore = async () => {
  const lib = await import(new URL('lib/threads-core-rules.js', LIB).href);
  const { threadsCoreState } = await import(new URL('views/threads-core/state.js', LIB).href);
  lib.wireThreadsCore({ threadsCoreState });
  return { ...threadsCoreState, ...lib, threadsCoreState };
};
// another view's statement, as the built app has it (ruling m-20261128-085239616-supervisor): the text of the one
// lib-dist/lib/ module that holds it; until that view is ported (kit-1004, kit-1005), none does
const libSlice = (marker, what) => {
  const dir = new URL('lib/', LIB);
  const hits = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && fs.readFileSync(new URL(f, dir), 'utf8').includes(marker));
  assert.equal(hits.length, 1, `${what}: ${marker} in exactly one apps/dashboard/lib-dist/lib/ module`);
  return fs.readFileSync(new URL(hits[0], dir), 'utf8');
};

test('responder routing (kit-104): R1–R3, C1–C4, S1', { skip: NO_TMUX, timeout: 280000 }, async (t) => {
  const { F, only, it, setResponder, call, ask, inboxAsk, routed, queue, oldThread, after } = start(t);
  // ---- done-when 1, 2, 3, 10, 11: routed_to on the owner's turn, and where it is typed ----
  await it('R1 a plain thread: routed_to responder, delivered typed', () => {
    const { U } = F.thread('Plain');
    assert.deepEqual([routed(U), F.turn(U).delivered], ['responder', 'typed'], 'thread new routes its first turn');
  });
  await it('R1w it prints "sent to the responder"', () => {
    assert.equal(F.thread('Plain, words').said, 'sent to the responder');
  });
  await it('R1t it is typed into the responder\'s pane', () => {
    const { T } = F.thread('Plain, typed');
    assert.ok(F.reaches(F.typed, new RegExp(`\\[devteam thread ${T} from owner\\]`)), 'typed into the responder');
  });
  await it('R1b a turn routed to the responder is never typed into the supervisor', () => {
    const { T } = F.thread('Not the supervisor\'s');
    assert.ok(F.stays(F.P.typed, new RegExp(T)), 'not into the supervisor');
    assert.ok(F.reaches(F.typed, new RegExp(T)), 'it reached the responder');
  });
  await it('R2a the supervisor\'s open thread ask question: routed_to supervisor, no delivered, typed into its pane', () => {
    const { T } = F.thread('Asked');
    ask(T);
    const a = F.say(T, 'Blue, please');
    assert.equal(a.line.routed_to, 'supervisor', 'an open question asked in the thread');
    assert.equal(a.line.delivered, undefined, 'delivered goes only with the responder');
    assert.equal(a.said, "sent to the supervisor's pane");
    assert.ok(F.reaches(F.P.typed, /Blue, please/), 'typed into the supervisor');
  });
  await it('R2b a turn routed to the supervisor is typed into its pane only', () => {
    const { T } = F.thread('Asked, only');
    ask(T);
    F.say(T, 'Green, please');
    assert.ok(F.reaches(F.P.typed, /Green, please/), 'it reached the supervisor');
    assert.ok(F.stays(F.typed, /Green, please/), 'not into the responder');
  });
  await it('R2c routed_to never changes: the question closed and the responder restarted, thread list --waiting still names the supervisor', () => {
    const { T } = F.thread('Asked, then answered');
    const Q = ask(T);
    const a = F.say(T, 'Red');
    F.sup(['answer', Q, 'red', '--from-turn', a.U]);
    F.up();
    assert.equal(routed(a.U), 'supervisor', 'routed_to never changes');
    assert.match(F.sup(['thread', 'list', '--waiting']), new RegExp(`^${T} \\[open, waiting on the supervisor\\]`, 'm'), 'still the supervisor\'s to answer');
  });
  await it('R2d thread show prints each owner turn\'s route (task-6 review F1)', () => {
    const { T, U } = F.thread('Shown routed');
    ask(T);
    const a = F.say(T, 'Purple');
    const shown = F.sup(['thread', 'show', T]);
    assert.match(shown, new RegExp(`owner \\(${U}\\), routed to the responder:`), 'the first turn, the responder\'s');
    assert.match(shown, new RegExp(`owner \\(${a.U}\\), routed to the supervisor:`), 'the answer to its question, the supervisor\'s');
  });
  await it('R3a a thread whose subject is an open question: supervisor', () => {
    const { U } = F.thread('On a question', `question:${inboxAsk()}`);
    assert.equal(routed(U), 'supervisor');
  });
  await it('R3b a thread whose subject is an answered question: responder', () => {
    const Q = inboxAsk();
    F.owner(['answer', Q, 'yes']);
    const { U } = F.thread('On an answered question', `question:${Q}`);
    assert.equal(routed(U), 'responder');
  });

  // ---- done-when 2, on the owner's card (ruling a-20261123-045530036-supervisor) ----
  // threads-core's lib (lib-dist), wired alone, once
  const core = await threadsCore();
  const card = () => core.tCardState;
  const turnAt = (minAgo, more = {}) => ({ id: 'u-20261123-000000000-owner', by: 'owner', at: new Date(Date.now() - minAgo * MIN).toISOString(), text: 'hi', ...more });
  await it('C1 the card, before the turn lands: the send said "sent to the responder" or "busy", never "Not delivered"', () => {
    const tCardState = card();
    const pend = { turns: [turnAt(0, { id: undefined })] };
    assert.equal(tCardState(pend, Date.now(), 'responder', false, null), 'Sent to the responder.');
    assert.equal(tCardState(pend, Date.now(), 'queued', false, null), 'The responder is busy; it takes this next.');
  });
  await it('C4 the card for the responder\'s hold or a failed typing: "The responder hasn\'t taken it yet…", never "Not delivered" or the supervisor\'s hold', () => {
    const tCardState = card();
    const pend = { turns: [turnAt(0, { id: undefined })] };
    assert.equal(tCardState(pend, Date.now(), 'responder-late', true, null), "The responder hasn't taken it yet; the supervisor takes it if it waits 3 minutes.");
  });
  await it('C2 the card, once landed: a turn routed to the responder says so (typed, queued, and after 10 minutes)', () => {
    const tCardState = card();
    const sup = { checked: null, undelivered: [] };
    assert.equal(tCardState({ turns: [turnAt(1, { routed_to: 'responder', delivered: 'typed' })] }, Date.now(), undefined, true, sup), 'Sent to the responder.');
    assert.equal(tCardState({ turns: [turnAt(1, { routed_to: 'responder', delivered: 'queued' })] }, Date.now(), undefined, true, sup), 'The responder is busy; it takes this next.');
    assert.equal(tCardState({ turns: [turnAt(11, { routed_to: 'responder', delivered: 'typed' })] }, Date.now(), undefined, true, sup), "The responder hasn't replied yet.");
    // end to end (plan T8): a queued turn from thread say, read back through thread show --json
    const { T } = F.thread('Card, busy');
    const q = F.say(T, 'card, queued words');
    const v = F.show(T).turns.find((u) => u.id === q.U);
    assert.equal(v?.delivered, 'queued', 'the view turn carries delivered');
    assert.equal(tCardState({ turns: [v] }, Date.now(), undefined, true, sup), 'The responder is busy; it takes this next.', 'the landed queued turn reads the busy words');
  });
  await it('C3 tlSend maps the send\'s words: responder, queued, responder-late (its hold or failed typing), and today\'s values', () => {
    const html = libSlice('function tlSend(', 'tlSend (thread, kit-1005)');
    const fn = html.slice(html.indexOf('function tlSend('), html.indexOf('\n}\n', html.indexOf('function tlSend(')));
    const at = fn.indexOf('TL.typed[p.real] =');
    assert.ok(at >= 0, 'tlSend sets TL.typed[p.real]');
    const rhs = fn.slice(at + 'TL.typed[p.real] ='.length, fn.indexOf(';\n', at));
    const typed = (said) => vm.runInNewContext(`(${rhs})`, { out: { out: `t-x\n${said}\n` } });
    assert.deepEqual([
      typed('sent to the responder'), typed('the responder is busy; it takes this next'),
      typed('recorded and held: the responder\'s terminal has a dialog up that only the terminal can answer'), typed('not delivered to the responder: no pane; it stays owed'),
      typed("sent to the supervisor's pane"), typed("recorded and held: the supervisor's terminal is asking a question"),
    ], ['responder', 'queued', 'responder-late', 'responder-late', true, 'held']);
  });

  // S checks need no wait; they run here
  // ---- done-when 8: supervisor.md ----
  const doc = fs.readFileSync(path.join(F.old, 'docs/devteam/process/supervisor.md'), 'utf8');
  await it('S1a supervisor.md §1 step 2 starts the responder', () => {
    const step2 = /^2\. .*$/m.exec(doc.slice(doc.indexOf('## 1. Starting up')))[0];
    assert.match(step2, /devteam\.mjs responder/);
  });
  await it('S1b supervisor.md §6 Threads: the responder takes turns first', () => {
    const threads = doc.slice(doc.indexOf('**Threads.**'), doc.indexOf('### Self and exterior changes'));
    assert.match(threads, /responder takes (the owner's )?turns first/i);
  });
  await it('S1c supervisor.md §6 Threads: the supervisor takes the threads of its own questions (thread ask)', () => {
    const bullet = doc.slice(doc.indexOf('**Threads.**'), doc.indexOf('### Self and exterior changes')).split('\n').find((l) => /responder takes/i.test(l)) ?? '';
    assert.match(bullet, /own (open )?questions?/);
  });
  await it('S1e supervisor.md §6 Threads, that bullet: a turn the responder answered is read and acked, never answered again', () => {
    const bullet = doc.slice(doc.indexOf('**Threads.**'), doc.indexOf('### Self and exterior changes')).split('\n').find((l) => /responder takes/i.test(l)) ?? '';
    assert.match(bullet, /unread ack/);
    assert.match(bullet, /never answer(ed)? (it )?again/);
  });
  await it('S1f supervisor.md §13: the responder leaves turns routed to the supervisor to it', () => {
    const s13 = doc.slice(doc.indexOf('## 13. The responder'));
    assert.match(s13, /routed to the supervisor/);
  });
  await it('S1d supervisor.md §6 Threads: the supervisor takes handoffs and responder-overdue', () => {
    const bullet = doc.slice(doc.indexOf('**Threads.**'), doc.indexOf('### Self and exterior changes')).split('\n').find((l) => /responder takes/i.test(l)) ?? '';
    assert.match(bullet, /handoff/);
    assert.match(bullet, /responder-overdue/);
  });
});
