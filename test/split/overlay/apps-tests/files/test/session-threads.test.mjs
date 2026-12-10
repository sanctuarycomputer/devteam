// kit-109: a thread about a live session's work goes straight to that session, which replies in it.
// The contract is log.schema.json@responder-2: an owner turn routed_to session names the session it
// was typed to (routed_session), and a ticket or planner writer writes turns in threads bound to it.
// Its fake is the hand-written lines below (C0 accepted, C1-C4, S3g, S3i refused), checked by
// log-check the way every reader folds them. Run with TMUX unset (the fixture's own tmux server).
// kit-1208 split kit-109's session-bound threads into test/session-threads.<part>.test.mjs (routing,
// replies, answers, handoffs, handoffs-re, overdue) and its Chrome cases into session-threads.card.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { line, threadsFixture } from './lib/kit.mjs';
import { W, FEAT, P, MIN, month } from './lib/kit-1208-session-threads.mjs';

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

test('kit-109 contract: log.schema.json@responder-2', async (t) => {
  const F = threadsFixture('session-contract');
  t.after(() => F.done());
  F.sup(['feature', 'add', FEAT, '--json', JSON.stringify({ title: 'Pricing', goals: [F.goal], stories: [{ id: 'PR-S1', text: 'a story', release: 'v1.0.0' }] })]);
  F.sup(['ticket', 'add', W, '--json', JSON.stringify({ title: W, feature: FEAT, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['PR-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
  const T = 't-20261110-100000000-owner';
  const thread = ['owner', { type: 'thread', id: T, title: 'The pricing page', subject: { kind: 'item', ref: `ticket:${W}` } }];
  const ok = (...ls) => { const r = F.checkWith(...ls); assert.equal(r.status, 0, r.said); };
  const refused = (why, ...ls) => { const r = F.checkWith(...ls); assert.notEqual(r.status, 0, `refused: ${why}`); assert.match(r.said, why); };
  const routed = (extra) => ['owner', { type: 'turn', thread: T, text: 'Make it two tiers', ...extra }];

  await t.test('C0: the fake: a turn routed to a session, a ticket turn, a planner turn in its monthly file, a session handoff', () => {
    ok(thread,
      routed({ routed_to: 'session', routed_session: W }),
      [W, { type: 'turn', thread: T, text: 'Two tiers it is' }, `${W}.jsonl`],
      [P, { type: 'turn', thread: T, text: 'Noted for the plan' }, `${P}-${month()}.jsonl`],
      [W, { type: 'message', id: `m-${new Date(Date.now() - 50000).toISOString().replace(/[-:.Z]/g, '').replace('T', '-')}-${W}`, to: 'supervisor', kind: 'handoff', text: 'The owner asks to merge it', re: null, sha: null, ticket: null, thread: T }, `${W}.jsonl`]);
  });
  await t.test('C1: routed_session with routed_to supervisor is refused', () => {
    refused(/routed_session goes with routed_to session/, thread, routed({ routed_to: 'supervisor', routed_session: W }));
  });
  await t.test('C2: routed_session naming the supervisor is refused', () => {
    refused(/routed_session is a ticket, a planner or the thread.s own session/, thread, routed({ routed_to: 'session', routed_session: 'supervisor' }));
  });
  await t.test("C3: routed_session on a session's own turn is refused", () => {
    refused(/routed_session is on the owner's turns, with routed_to session/, thread, [W, { type: 'turn', thread: T, text: 'mine', routed_session: W }, `${W}.jsonl`]);
  });
  await t.test('C5: routed_session that no writer can have is refused (contract-1 F1)', () => {
    for (const v of ['9abc', 'owner-2026-11']) refused(/routed_session is a ticket, a planner or the thread.s own session/, thread, routed({ routed_to: 'session', routed_session: v }));
  });
  await t.test('C4: routed_to session with no routed_session is refused', () => {
    refused(/routed_session goes with routed_to session/, thread, routed({ routed_to: 'session' }));
  });
  await t.test("S3g: log-check refuses a session turn with question, and keeps one without", () => {
    refused(/a session's turns ask nothing/, thread, [W, { type: 'turn', thread: T, text: 'asking', question: 'q-20990101-000000000-supervisor' }, `${W}.jsonl`]);
    ok(thread, [W, { type: 'turn', thread: T, text: 'fine' }, `${W}.jsonl`]);
  });
  await t.test("S3i: log-check refuses a planner's turn in its plan file", () => {
    // a plan file is read from the durable log (the plan branch's, landed), never the live one
    const pf = path.join(F.old, 'docs/devteam/project/log', `${P}.jsonl`);
    const was = fs.existsSync(pf) ? fs.readFileSync(pf) : null;
    const d = new Date(Date.now() - 30000);
    const stamp = `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
    try {
      fs.mkdirSync(path.dirname(pf), { recursive: true });
      fs.appendFileSync(pf, line({ op: 'new', type: 'turn', id: `u-${stamp}-${P}`, at: d.toISOString(), by: P, thread: T, text: 'in the plan file' }));
      refused(/a planner's turns belong in its monthly file/, thread);
    } finally {
      if (was === null) fs.rmSync(pf, { force: true }); else fs.writeFileSync(pf, was);
    }
  });
});


test("S7d: the card's line for a turn routed to a session: typed, held, not typed, a reload, and 10 minutes on; never the supervisor's words", async () => {
  const card = (await threadsCore()).tCardState;
  const turn = (minAgo, more = {}) => ({ turns: [{ by: 'owner', at: new Date(Date.now() - minAgo * MIN).toISOString(), text: 'hi', ...more }] });
  const landed = (minAgo) => turn(minAgo, { id: 'u-20261124-000000000-owner', routed_to: 'session', routed_session: W });
  const pend = turn(0, { id: undefined });
  const who = `the agent on ${W}`;
  const got = [
    card(pend, Date.now(), { session: 'typed', who }, true, null),
    card(pend, Date.now(), { session: 'held', who }, true, null),
    card(pend, Date.now(), { session: 'missed', who }, true, null),
    card(landed(0), Date.now(), undefined, true, { checked: null, undelivered: ['u-20261124-000000000-owner'] }),
    card(landed(11), Date.now(), { session: 'typed', who }, true, null),
    card(turn(0, { id: 'u-20261124-000000001-owner', routed_to: 'session', routed_session: P }), Date.now(), undefined, false, null),
  ];
  assert.deepEqual(got, [
    `Sent to ${who}.`,
    `Held: ${who}'s terminal is asking something, and these words must not answer it. They reach it once it is answered.`,
    `Still with ${who}: its terminal didn't take it, and the supervisor is told if there's no reply in 5 minutes.`,
    `Sent to ${who}; it replies here.`,
    `The agent on ${W} hasn't replied yet; the supervisor has been told.`,
    `Sent to the planner for ${FEAT}; it replies here.`,
  ]);
});

test("S7e: tlSend reads a session's send from its words (typed, held, not typed) and leaves the others as they were", () => {
  const html = libSlice('function tlSend(', 'tlSend (thread, kit-1005)');
  const fn = html.slice(html.indexOf('function tlSend('), html.indexOf('\n}\n', html.indexOf('function tlSend(')));
  const at = fn.indexOf('TL.typed[p.real] =');
  const rhs = fn.slice(at + 'TL.typed[p.real] ='.length, fn.indexOf(';\n', at));
  const typed = (said) => vm.runInNewContext(`(${rhs})`, { out: { out: `t-x\n${said}\n` } });
  const who = `the agent on ${W}`;
  assert.deepEqual(JSON.parse(JSON.stringify([
    typed(`sent to ${who}`),
    typed(`recorded and held: ${who}'s terminal is asking a question, and typing now would answer it.`),
    typed(`recorded and held: the owner is typing a line in that terminal, and typing now would join it. It is typed once they send or clear their line (${who}'s terminal)`),
    typed(`not delivered: ${who}'s terminal didn't take it; the turn stays with it`),
    typed(`sent to the planner for ${FEAT}`),
    typed('sent to the responder'), typed("sent to the supervisor's pane"), typed("recorded and held: the supervisor's terminal is asking a question"),
  ])), [
    { session: 'typed', who }, { session: 'held', who }, { session: 'held', who }, { session: 'missed', who }, { session: 'typed', who: `the planner for ${FEAT}` },
    'responder', true, 'held',
  ]);
});

// ---- done-when 8: the docs, clause by clause, each in its own section
const kitDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'docs', 'devteam');
const section = (f, head) => {
  const d = fs.readFileSync(path.join(kitDir, f), 'utf8');
  const i = d.search(new RegExp(`^#{2,3} [^\\n]*${head}`, 'm'));
  if (i < 0) return '';
  const body = d.slice(i);
  const level = /^#+/.exec(body)[0].length;
  const nl = body.indexOf('\n') + 1;
  const j = body.slice(nl).search(new RegExp(`^#{1,${level}} `, 'm'));
  return j < 0 ? body : body.slice(0, nl + j);
};
for (const f of ['process/worker.md', 'process/planning.md']) {
  test(`S8a ${f}: a "Threads bound to you" section: reply first with thread reply`, () => assert.match(section(f, 'Threads bound to you'), /reply first[^\n]*thread reply/i));
  test(`S8b ${f}: plain words, no commands, flags or ids except as --refs (R2)`, () => assert.match(section(f, 'Threads bound to you'), /plain words[^\n]*no commands, flags or ids[^\n]*--refs/i));
  test(`S8c ${f}: stay within your ticket or plan; the owner's instruction binds only through the supervisor`, () => { const x = section(f, 'Threads bound to you'); assert.match(x, /within your (ticket|plan)/i); assert.match(x, /only through the supervisor/i); });
  test(`S8d ${f}: hand over the rest with send supervisor --kind handoff --thread`, () => assert.match(section(f, 'Threads bound to you'), /send supervisor "[^"]*" --kind handoff --thread/));
  test(`S8h ${f}: an artifact thread is bound only for replying and handing over; its owner turns are never typed to you (a-20261123-042800922)`, () => { const x = section(f, 'Threads bound to you'); assert.match(x, /artifact drawn in your worktree is bound to you only for replying and handing over: its owner turns are never typed into your pane/); assert.doesNotMatch(x.split('\n').find((l) => /typed into your pane as/.test(l)).split('typed into your pane as')[0], /artifact/); });
}
test("S8e supervisor.md §13: a bound thread is the responder's when its session isn't live, has session-overdue open, or session_threads is off", () => {
  const x = section('process/supervisor.md', '13\\. The responder');
  assert.match(x, /isn't live[^\n]*session-overdue[^\n]*session_threads/);
});
test('S8f supervisor.md "Threads on a preview": a live session gets the turn directly; the supervisor gets its hand-offs and session-overdue; a handoff is the session\'s account, not the owner\'s words', () => {
  const d = fs.readFileSync(path.join(kitDir, 'process/supervisor.md'), 'utf8');
  const p = (/\*\*Threads on a preview\.\*\*[^\n]*/.exec(d) ?? [''])[0];
  assert.match(p, /gets the turn directly/);
  assert.match(p, /hand-offs[^\n]*session-overdue/);
  assert.match(p, /not the owner's words/);
});
