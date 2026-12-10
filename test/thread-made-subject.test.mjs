// kit-761: a thread whose reply makes a goal, a ticket or a question takes it as its subject. The
// supervisor's `thread reply <t> "<words>" --made <goal|ticket|question>:<id>` names the object it made
// in answer to the owner's newest turn there; in the same step the thread's subject becomes that
// object (a thread set line: subject, subject_was, made_in, ready) and the thread is proposed for
// resolving, with an outcome naming what was made. Only the owner resolves; their next turn clears the
// proposal as thread ready's is cleared. The old subject stays in the thread's history (first_subject).
// The fold takes a subject change only on a line that holds (made_in a supervisor reply in that thread
// naming it, subject_was the subject it replaces, made_in used once); a refused --made writes nothing.
// Ports: lib/kit.mjs's own; the Chrome part a free one (dashboardOnFreePort). Run with TMUX unset.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { ownerTurnSignature } from '../cloud/gateway.mjs';
import { threadsFixture, dashboardOnFreePort, write } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn, POLL_FAST } from './lib/dashboard-page.mjs';
import { fixture as sessionFixture, NO_TMUX, WORKER } from './lib/kit-1208-session-threads.mjs';

const RATE = ['--stake', '1', '--urgency', '1'];
const idOf = (out) => out.split('\n')[0].trim();
const item = (ref) => ({ kind: 'item', ref });
const PAGE = { kind: 'page', view: 'goals', quote: 'Goals' };
const goalArgs = (title) => ['goal', 'add', '--title', title, '--outcome', 'teams share plans', '--measure', 'shared plans', '--target', '10', '--unit', 'plans', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'none', '--preconditions', 'plans exist', '--priority', '3', '--from', FROM];
let FROM = null;

// the owner's thread, their turn, then what the supervisor makes: back { T, made }
function made(F, kind, { subject = null, title = 'Make it so' } = {}) {
  const T = idOf(F.owner(['thread', 'new', ...(subject ? ['--subject', JSON.stringify(subject)] : []), '--title', title, '--', `Please make a ${kind} for this`]));
  return { T, id: make(F, kind) };
}
let n = 0;
function make(F, kind) {
  n++;
  if (kind === 'goal') return idOf(F.sup(goalArgs(`Shared plans ${n}`)));
  if (kind === 'ticket') { const id = `web-${String(n).padStart(2, '0')}-made`; F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: `Made ticket ${n}`, feature: 'made', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['MD-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]); return id; }
  return idOf(F.sup(['ask', '--question', `Which plan, ${n}?`, '--recommendation', 'Left', '--choices', '[{"label":"Left"},{"label":"Right"}]', ...RATE]));
}
const show = (F, T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
const reply = (F, T, ref, words = 'Done: I made it.', role = {}) => F.sup(['thread', 'reply', T, words, '--made', ref], role);
function world() {
  const F = threadsFixture('thread-made-subject');
  FROM = idOf(F.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the made goals came from']));
  F.sup(['feature', 'add', 'made', '--json', JSON.stringify({ title: 'Made', goals: [F.goal], stories: [{ id: 'MD-S1', text: 'a story', release: 'v1.0.0' }] })]);
  return F;
}

test('A1-A3: a reply that makes a goal, a ticket or a question takes it as the subject and proposes resolving, the old subject kept', async (t) => {
  const F = world();
  try {
    for (const [kind, subject] of [['goal', null], ['ticket', PAGE], ['question', item(`goal:${F.goal}`)]]) await t.test(`A${{ goal: 1, ticket: 2, question: 3 }[kind]}: ${kind}`, () => {
      const { T, id } = made(F, kind, { subject });
      const ref = `${kind}:${id}`;
      reply(F, T, ref);
      const v = show(F, T);
      const title = kind === 'goal' ? /Shared plans/ : kind === 'ticket' ? /Made ticket/ : /Which plan/;
      assert.deepEqual([v.status, v.subject], ['open', item(ref)], `${kind}: the subject is what was made, and the thread is open`);
      assert.ok(v.ready && new RegExp(`^Made the ${kind} ${id.replace(/[.]/g, '\\.')}`).test(v.ready.outcome) && title.test(v.ready.outcome), `${kind}: proposed, the outcome naming it: ${JSON.stringify(v.ready)}`);
      assert.deepEqual(v.first_subject, subject, `${kind}: what it was first about is kept`);
      assert.ok(v.turns.at(-1).refs.includes(ref), `${kind}: the reply names it`);
    });
  } finally { F.done(); }
});

// spec-1 F4: the usual flow, a reply first ("On it"), then the making, then the --made reply, with nothing owed by then
test('A1b: a --made reply after an earlier reply, with nothing owed, is on subject and goes through', () => {
  const F = world();
  try {
    const T = idOf(F.owner(['thread', 'new', '--subject', JSON.stringify(item(`goal:${F.goal}`)), '--', 'Please make a goal for sharing plans']));
    F.sup(['thread', 'reply', T, 'On it: I will draft one.', '--refs', `goal:${F.goal}`]);
    const g = make(F, 'goal');
    reply(F, T, `goal:${g}`);
    assert.deepEqual(show(F, T).subject, item(`goal:${g}`));
  } finally { F.done(); }
});

// plan-1 F11: supervisor.md §6's own flow: a --pending reply, the making, then the --made reply as its --re follow-up
test('A1d: a --made reply that follows up its own --pending reply (--re) takes the subject', () => {
  const F = world();
  try {
    const T = idOf(F.owner(['thread', 'new', '--subject', JSON.stringify(PAGE), '--', 'Please make a ticket for this page']));
    const P = idOf(F.sup(['thread', 'reply', T, 'On it: I will file one.', '--pending']));
    const id = make(F, 'ticket');
    F.sup(['thread', 'reply', T, 'Filed.', '--made', `ticket:${id}`, '--re', P]);
    const v = show(F, T);
    assert.deepEqual([v.subject, v.turns.at(-1).refs.includes(`ticket:${id}`), !!v.ready], [item(`ticket:${id}`), true, true]);
  } finally { F.done(); }
});

// ruling d-20261210-084937463 (DW1's reading): the responder hands the request over; the supervisor's --made reply counts
test("A1c: the responder's hand-over, then the supervisor makes it and its --made reply takes it", () => {
  const F = world();
  try {
    const R = { DEVTEAM_ROLE: 'responder' };
    const T = idOf(F.owner(['thread', 'new', '--subject', JSON.stringify(PAGE), '--', 'Please make a ticket for this page']));
    F.sup(['send', 'supervisor', 'the owner asks for a ticket for the goals page', '--kind', 'handoff', '--thread', T], R);
    F.sup(['thread', 'reply', T, 'Passed to the supervisor: a ticket for this page.'], R);
    const id = make(F, 'ticket');
    reply(F, T, `ticket:${id}`, 'I made a ticket for it.');
    const v = show(F, T);
    assert.deepEqual([v.subject, v.first_subject, /^Made the ticket/.test(v.ready?.outcome ?? '')], [item(`ticket:${id}`), PAGE, true]);
  } finally { F.done(); }
});

test("A4-A5: the owner's 'not yet' clears the proposal and keeps the new subject; only the owner resolves", () => {
  const F = world();
  try {
    const { T, id } = made(F, 'ticket', { subject: PAGE });
    reply(F, T, `ticket:${id}`);
    F.fails(['thread', 'resolve', T, '--outcome', 'done'], F.SUP);
    assert.equal(show(F, T).status, 'open', 'the supervisor resolves nothing');
    F.owner(['thread', 'say', T, '--', 'Not yet']);
    const v = show(F, T);
    assert.deepEqual([v.ready, v.subject, v.first_subject], [null, item(`ticket:${id}`), PAGE], "the owner's turn cleared the proposal; the subject and its history stay");
    // a second making, later, takes the newest; the first subject stays the first
    const g = make(F, 'goal');
    reply(F, T, `goal:${g}`);
    const w = show(F, T);
    assert.deepEqual([w.subject, w.first_subject, !!w.ready], [item(`goal:${g}`), PAGE, true]);
    F.owner(['thread', 'resolve', T, '--accept']);
    assert.equal(show(F, T).status, 'resolved', "the owner's Accept resolves it");
  } finally { F.done(); }
});

test('A6: a --made that does not hold is refused, saying why, and writes nothing', () => {
  const F = world();
  try {
    const refused = (args, re, what, role = F.SUP) => {
      const before = F.snapLog();
      const said = F.fails(args, role);
      assert.match(said, re, `${what}: ${said}`);
      assert.deepEqual(F.snapLog(), before, `${what}: nothing written`);
    };
    const { T, id } = made(F, 'goal', { subject: PAGE });
    const r = (ref, more = []) => ['thread', 'reply', T, 'Done.', '--made', ref, ...more];
    refused(r('ticket:web-99-none'), /no ticket web-99-none in the log/, 'R1 nothing of that id');
    refused(r(`act:a-20260101-000000000-supervisor`), /--made is a goal, a ticket or a question/, 'R2 another kind');
    refused(['thread', 'reply', T, 'Done.', '--made', `goal:${id}`, '--made', `goal:${F.goal}`], /one thing/, 'R3 two');
    // the owner's own goal (a line of theirs: with no role, the fixture's commands are the supervisor's)
    const own = F.hand('owner', { type: 'goal', id: 'g-20261210-000000001-owner', title: 'The owner made this' }, 1000);
    refused(r(`goal:${own}`), /you didn't make/, "R4 the owner's own goal");
    refused(r(`goal:${id}`), /only the supervisor/, 'R5 the responder', { DEVTEAM_ROLE: 'responder' });
    // made before the owner's newest turn: not made in answer to it
    F.owner(['thread', 'say', T, '--', 'and one more thing']);
    refused(r(`goal:${id}`), /made before the owner's newest turn/, 'R6 made earlier');
    const g = make(F, 'goal');
    // another thread open on it
    const O = idOf(F.owner(['thread', 'new', '--subject', JSON.stringify(item(`goal:${g}`)), '--', 'about it']));
    refused(r(`goal:${g}`), new RegExp(`${O} is already open on this subject`), 'R7 open elsewhere');
    F.owner(['thread', 'resolve', O, '--outcome', 'done']);
    reply(F, T, `goal:${g}`);
    refused(r(`goal:${g}`), /already its subject/, 'R8 its subject already');
    const g2 = make(F, 'goal');
    // a thread with no owner turn: the supervisor's own (kit-108)
    const S = idOf(F.sup(['thread', 'new', '--subject', JSON.stringify(item(`goal:${F.goal}`)), '--title', 'News', '--', 'The plan is on main.']));
    const g3 = make(F, 'goal');
    refused(['thread', 'reply', S, 'Done.', '--made', `goal:${g3}`], /no turn of the owner's/, "R9 no owner turn");
    // a note on an artifact keeps its spot
    const A = idOf(F.owner(['thread', 'new', '--subject', JSON.stringify({ kind: 'artifact', slug: 'mock-a', at: 'main', point: { x: 1, y: 1 } }), '--', 'make a ticket']));
    const g4 = make(F, 'goal');
    refused(['thread', 'reply', A, 'Done.', '--made', `goal:${g4}`], /on an artifact or a preview keeps its spot/, 'R10 an artifact note');
    // a ticket's session in its own ticket's thread: only the supervisor makes these
    const tk = make(F, 'ticket');
    const W = idOf(F.owner(['thread', 'new', '--subject', JSON.stringify(item(`ticket:${tk}`)), '--', 'make a goal of it']));
    const g5 = make(F, 'goal');
    refused(['thread', 'reply', W, 'Done.', '--made', `goal:${g5}`], /only the supervisor/, 'R12 a session', { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: tk });
    // a note on a preview keeps its spot too
    write(path.join(F.old, 'docs/devteam/run/previews/brave-otter.json'), JSON.stringify({ v: 1, name: 'brave-otter', port: 5173, project: 'p', session: 'supervisor', label: 'x', cwd: F.old, at: new Date().toISOString(), expires: new Date(Date.now() + 86400000).toISOString() }));
    const V = idOf(F.owner(['thread', 'new', '--subject', JSON.stringify({ kind: 'preview', name: 'brave-otter', point: { x: 1, y: 1 } }), '--', 'make a goal']));
    const g6 = make(F, 'goal');
    refused(['thread', 'reply', V, 'Done.', '--made', `goal:${g6}`], /on an artifact or a preview keeps its spot/, 'R13 a preview note');
    // eight refs already: the made one would be a ninth
    const eight = Array.from({ length: 8 }, (_, i) => `act:a-2026010${i}-000000000-supervisor`);
    refused(['thread', 'reply', W, 'Done.', '--made', `goal:${g5}`, '--refs', ...eight], /at most 8 things, --made among them/, 'R14 eight refs and --made');
    // the owner's own turn takes no --made
    refused(['thread', 'say', T, '--made', `goal:${g2}`, '--', 'take it'], /--made goes with the supervisor's reply/, 'R11 the owner', {});
    // task-3 F2, F3, F5: a part is words only; a bare --made names nothing; a --pending reply says work follows, so it proposes nothing
    refused(['thread', 'reply', T, '--part', '1', 'p1', '--made', `goal:${id}`], /--made goes on --after-parts/, 'R15 a part');
    refused(['thread', 'reply', T, 'Done.', '--made'], /--made is a goal, a ticket or a question/, 'R16 a bare --made');
    refused(r(`goal:${id}`, ['--pending']), /--made goes on the reply that finishes/, 'R17 --pending');
  } finally { F.done(); }
});

// task-3 F1: a reply in parts (kit-797) refused at the subject lock keeps its parts, as any refused --after-parts does
test('A6d: an --after-parts --made refused under the lock keeps the partial, and a corrected rerun writes it', () => {
  const F = world();
  try {
    const { T, id } = made(F, 'goal', { subject: PAGE });
    const O = idOf(F.owner(['thread', 'new', '--subject', JSON.stringify(item(`goal:${id}`)), '--', 'about that goal']));
    const file = path.join(F.old, 'docs/devteam/run/thread-working.json');
    const partial = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8'))[T]?.partial : undefined);
    F.owner(['thread', 'reply', T, '--part', '1', 'p1'], F.SUP);
    assert.equal(partial(), 'p1');
    const before = F.snapLog();
    assert.match(F.fails(['thread', 'reply', T, '--after-parts', 'made it', '--made', `goal:${id}`], F.SUP), new RegExp(`${O} is already open on this subject`));
    assert.deepEqual(F.snapLog(), before, 'nothing written');
    assert.equal(partial(), 'p1', 'the partial stays');
    F.owner(['thread', 'resolve', O, '--outcome', 'done']);
    F.sup(['thread', 'reply', T, '--after-parts', 'made it', '--made', `goal:${id}`]);
    const v = show(F, T);
    assert.deepEqual([v.turns.at(-1).text, v.subject], ['p1\n\nmade it', item(`goal:${id}`)]);
  } finally { F.done(); }
});

test('A7: the fold takes a hand-written subject change only when it holds, on any thread; log-check names a bad shape', async (t) => {
  const F = world();
  try {
    const sup = (o, ago) => F.hand('supervisor', o, ago);
    // a turn in a thread, dated ago ms back; the owner's carries refs too, so only its writer is wrong
    const turn = (thread, refs, by = 'supervisor', ago = 50000) => F.hand(by, { type: 'turn', thread, text: 'made it', refs }, ago);
    const O = idOf(F.owner(['thread', 'new', '--', 'elsewhere']));
    const threads = [
      ["an owner's thread on a page", PAGE, () => idOf(F.owner(['thread', 'new', '--subject', JSON.stringify(PAGE), '--', 'make one']))],
      ["an owner's thread on nothing", null, () => idOf(F.owner(['thread', 'new', '--', 'make one']))],
      ["the supervisor's own thread", item(`goal:${F.goal}`), () => idOf(F.sup(['thread', 'new', '--subject', JSON.stringify(item(`goal:${F.goal}`)), '--title', 'News', '--', 'The plan is on main.']))],
    ];
    for (const [where, was, open] of threads) await t.test(where, () => {
      const T = open();
      const ref = `goal:${make(F, 'goal')}`;
      const set = (more, ago = 40000) => sup({ type: 'thread', op: 'set', id: T, subject: item(ref), subject_was: was, ready: { outcome: 'Made it', at: new Date(Date.now() - ago).toISOString() }, ...more }, ago);
      const cases = [
        ['no made_in', () => set({})],
        ['made_in in another thread', () => set({ made_in: turn(O, [ref]) })],
        ["made_in the owner's turn", () => set({ made_in: turn(T, [ref], 'owner') })],
        ['made_in not naming it', () => set({ made_in: turn(T, [`goal:${F.goal}`, 'ticket:web-77-x']) })],
        ['made_in after the line', () => set({ made_in: turn(T, [ref], 'supervisor', 30000) })],
        ['subject_was not the subject', () => set({ made_in: turn(T, [ref]), subject_was: was ? null : PAGE })],
        // task-2 F1: a line without subject_was is not one whose subject_was is null
        ['no subject_was', () => sup({ type: 'thread', op: 'set', id: T, subject: item(ref), made_in: turn(T, [ref]), ready: { outcome: 'Made it', at: new Date(Date.now() - 40000).toISOString() } }, 40000)],
        ['a subject no reply makes', () => set({ made_in: turn(T, ['planner:made']), subject: item('planner:made') })],
      ];
      for (const [what, write] of cases) {
        const snap = F.snapLog();
        write();
        assert.deepEqual(show(F, T).subject, was, `${where}, ${what}: the subject stays`);
        F.restoreLog(snap);
      }
      // the positive control: a line that holds is taken (over the owner's rank on theirs); and once only
      const g = `goal:${make(F, 'goal')}`;
      const u = turn(T, [ref, g]);
      // task-2 F2: a stray line naming that reply but moving nothing doesn't use it up
      sup({ type: 'thread', op: 'set', id: T, made_in: u, subject_was: was }, 45000);
      set({ made_in: u });
      assert.deepEqual(show(F, T).subject, item(ref), `${where}: a line that holds is taken`);
      sup({ type: 'thread', op: 'set', id: T, subject: item(g), subject_was: item(ref), made_in: u }, 30000);
      assert.deepEqual(show(F, T).subject, item(ref), `${where}: a made_in used once is used up`);
    });
  } finally { F.done(); }
});

test('A7b: log-check names each bad shape of a subject move', () => {
  const F = world();
  try {
    const T = idOf(F.owner(['thread', 'new', '--', 'make one']));
    const u = F.hand('supervisor', { type: 'turn', thread: T, text: 'made it', refs: [`goal:${F.goal}`] }, 50000);
    const set = (more) => ({ type: 'thread', op: 'set', id: T, ...more });
    const S = item(`goal:${F.goal}`);
    const cases = [
      ['subject with no made_in', set({ subject: S, subject_was: null }), /names made_in/],
      ['subject with no subject_was', set({ subject: S, made_in: u }), /names made_in/],
      ['subject alone', set({ subject: S }), /names made_in/],
      ['made_in alone', set({ made_in: u }), /names made_in/],
      ['subject_was alone', set({ subject_was: null }), /names made_in/],
      ['made_in not a turn id', set({ subject: S, subject_was: null, made_in: 'x-1' }), /made_in/],
      ['subject_was not a subject', set({ subject: S, made_in: u, subject_was: { kind: 'item', ref: 'goal:x', bogus: 1 } }), /thread\.subject_was:/],
    ];
    for (const [what, line, re] of cases) {
      const r = F.checkWith(['supervisor', line]);
      assert.notEqual(r.status, 0, `${what}: log-check fails it`);
      assert.match(r.said, re, `${what}: ${r.said}`);
    }
    const ok = F.checkWith(['supervisor', set({ subject: S, subject_was: null, made_in: u })]);
    assert.doesNotMatch(ok.said, /names made_in|subject_was:/, `a well-formed line: ${ok.said}`);
  } finally { F.done(); }
});

// plan-1 F3: guards 1.3-1.7 run again under the subject lock. A preload stops the --made reply just before it takes
// the lock, past every check it makes before; the owner writes meanwhile; then it goes on, and is refused, writing nothing.
const GATE = `const fs = require('node:fs');
const path = require('node:path');
const mk = fs.mkdirSync;
let held = false;
fs.mkdirSync = function (p, ...a) {
  if (!held && path.basename(String(p)) === 'thread-subject.lock') {
    held = true;
    fs.writeFileSync(process.env.DT_TEST_GATE + '-at', '');
    while (!fs.existsSync(process.env.DT_TEST_GATE + '-go')) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  }
  return mk.call(this, p, ...a);
};
`;
// plan-2 F4: subject_was is the subject read under the lock. A second --made reply waits at the lock while a first
// moves the subject; then it goes on, and its move names the subject the first gave, so the fold takes it.
test('A6c: a --made reply that waits at the lock while another moves the subject moves it from where that one left it', async () => {
  const F = world();
  try {
    const { T, id } = made(F, 'goal', { subject: PAGE });
    const id2 = make(F, 'ticket');
    const dir = fs.mkdtempSync(path.join(F.base, 'gate-'));
    const gate = path.join(dir, 'gate.cjs');
    fs.writeFileSync(gate, GATE);
    const at = path.join(dir, 'g');
    const p = spawn(process.execPath, ['--require', gate, path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'thread', 'reply', T, 'And a ticket.', '--made', `ticket:${id2}`], { cwd: F.old, env: { ...F.env(F.SUP), DT_TEST_GATE: at }, stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    const done = new Promise((res) => p.on('close', res));
    const end = Date.now() + 120000;
    while (!fs.existsSync(`${at}-at`)) { assert.ok(Date.now() < end, 'the reply reaches the lock'); await new Promise((res) => setTimeout(res, 25)); }
    F.sup(['thread', 'reply', T, 'Made a goal.', '--made', `goal:${id}`]);
    assert.deepEqual(show(F, T).subject, item(`goal:${id}`), 'the first moved it');
    fs.writeFileSync(`${at}-go`, '');
    assert.equal(await done, 0, err);
    const v = show(F, T);
    assert.deepEqual([v.subject, v.first_subject], [item(`ticket:${id2}`), PAGE], 'the second moved it on, and the first subject stays the page');
  } finally { F.done(); }
});

test('A6b: the owner writing while a --made reply waits for the lock: it is refused under the lock, and writes nothing', async () => {
  const F = world();
  try {
    const { T, id } = made(F, 'goal', { subject: PAGE });
    const dir = fs.mkdtempSync(path.join(F.base, 'gate-'));
    const gate = path.join(dir, 'gate.cjs');
    fs.writeFileSync(gate, GATE);
    const at = path.join(dir, 'g');
    const p = spawn(process.execPath, ['--require', gate, path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'thread', 'reply', T, 'Done.', '--made', `goal:${id}`], { cwd: F.old, env: { ...F.env(F.SUP), DT_TEST_GATE: at }, stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    const done = new Promise((res) => p.on('close', res));
    const end = Date.now() + 120000;
    while (!fs.existsSync(`${at}-at`)) { assert.ok(Date.now() < end, 'the reply reaches the lock'); await new Promise((res) => setTimeout(res, 25)); }
    F.owner(['thread', 'say', T, '--', 'Wait, one more thing']);
    const before = F.snapLog();
    fs.writeFileSync(`${at}-go`, '');
    const status = await done;
    assert.notEqual(status, 0, 'refused');
    assert.match(err, /made before the owner's newest turn/, err);
    assert.deepEqual(F.snapLog(), before, 'nothing written');
    assert.deepEqual(show(F, T).subject, PAGE);
  } finally { F.done(); }
});

test('A8: a ticket subject binds the thread to its worker as kit-109 binds them', { skip: NO_TMUX, timeout: 240000 }, () => {
  const F = sessionFixture('thread-made-ticket-route');
  try {
    FROM = idOf(F.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the made goals came from']));
    F.sup(['feature', 'add', 'made', '--json', JSON.stringify({ title: 'Made', goals: [F.goal], stories: [{ id: 'MD-S1', text: 'a story', release: 'v1.0.0' }] })]);
    const T = idOf(F.owner(['thread', 'new', '--title', 'make one', '--', 'Please make a ticket'], F.OWN));
    const id = 'web-31-made';
    F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: 'Made ticket', feature: 'made', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['MD-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
    // before: the ticket's worker may not reply here
    F.fails(['thread', 'reply', T, 'mine?'], WORKER(id));
    reply(F, T, `ticket:${id}`);
    F.phase(id, 'build');
    const wp = F.pane(id);
    const U = F.say(T, 'and make it quick');
    assert.deepEqual([F.lineOf(U).routed_to, F.lineOf(U).routed_session], ['session', id], 'routed to the ticket\'s live session');
    assert.match(wp.typed(), new RegExp(`\\[devteam thread ${T} from owner on ticket ${id}\\]`));
    F.ok(F.old, ['thread', 'reply', T, 'On it.'], WORKER(id));
  } finally { F.done(); }
});

test('A9: supervisor.md §6 and §13 say to use it', () => {
  const doc = fs.readFileSync(path.join(import.meta.dirname, '..', 'docs/devteam/process/supervisor.md'), 'utf8');
  const sec = (h) => doc.slice(doc.indexOf(h), doc.indexOf('\n## ', doc.indexOf(h) + 4));
  assert.match(sec('## 6. Questions to the owner'), /thread reply <t-id> "…" --made/, '§6');
  assert.match(sec('## 13. The responder'), /--made/, '§13');
});

test('A10: in Chrome, the card shows the new subject, what it was first about, and the resolve side, at 1440 and 390 px', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const later = cleanup(t);
  const F = world();
  later(() => F.done());
  const { T, id } = made(F, 'ticket', { subject: PAGE, title: 'Pricing page' });
  reply(F, T, `ticket:${id}`, 'I made a ticket for it.');
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const shots = process.env.DT_SHOTS;
  for (const [w, h, mobile] of [[1440, 900, false], [390, 844, true]]) {
    const p = await chrome.newPage();
    await p.send('Page.enable');
    await p.send('Runtime.enable');
    await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: POLL_FAST });
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#overview?t=${T}` });
    const soon = soonIn(p);
    // a thread on a ticket floats beside the page (tlInPanel: an item with a home), the panel closed: on screen at both widths
    await soon(`TL.open === '${T}' && !document.getElementById('tl-card').hidden && !!document.getElementById('tl-c-ctx')`, `${w}: the card open`);
    await soon(`(() => { const r = document.getElementById('tl-c-ctx').getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight; })()`, `${w}: the card's head on screen`);
    await soon(`/${id}|Made ticket/.test(document.getElementById('tl-c-ctx').textContent)`, `${w}: the head shows the ticket`);
    assert.match(await p.ev(`document.getElementById('tl-c-ctx').textContent`), /First about/, `${w}: what it was first about`);
    await soon(`document.getElementById('tl-c-bar').classList.contains('res') && !!document.querySelector('#tl-c-ready [data-tl-accept]')`, `${w}: the resolve side, with Accept`);
    if (shots) { fs.mkdirSync(shots, { recursive: true }); const { data } = await p.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(shots, `card-${w}.png`), Buffer.from(data, 'base64')); }
    await p.close();
  }
});

// plan-1 F6: a signed first turn (IT-1) still binds after the move: the gateway signed the subject the thread was
// started on, which is what signedTurnProblem checks it against, not the one it moved to
test('A11: after a move, the signed first turn still binds (thread ask --turn --paths)', () => {
  const F = world();
  try {
    const pair = crypto.generateKeyPairSync('ed25519');
    const pub = path.join(F.base, 'thread-key.pub');
    fs.writeFileSync(pub, pair.publicKey.export({ type: 'spki', format: 'pem' }));
    const home = path.join(F.base, 'home');
    fs.mkdirSync(home, { recursive: true });
    const BOX = { HOME: home, DEVTEAM_BOX: 'off', DEVTEAM_PUBLIC_URL: 'https://box.example.com', DEVTEAM_GATEWAY_THREAD_KEY: pub };
    const PORT = 45124;
    write(path.join(F.old, 'docs/devteam/run/dashboard-port'), `${PORT}\n`);
    const text = 'Change CODEOWNERS for this page, and make a goal of it.';
    const body = JSON.stringify({ title: 'CODEOWNERS', subject: PAGE, text });
    const h = ownerTurnSignature(pair.privateKey.export({ type: 'pkcs8', format: 'pem' }), PORT, Buffer.from(body), Date.now());
    const proof = { port: PORT, ts: h['x-devteam-gateway-ts'], nonce: h['x-devteam-gateway-nonce'], sig: h['x-devteam-gateway-sig'], body: Buffer.from(body).toString('base64') };
    const r = F.run(F.old, ['thread', 'new', '--title=CODEOWNERS', `--subject=${JSON.stringify(PAGE)}`, '--', text], { ...BOX, DEVTEAM_TURN_PROOF: 'stdin' }, JSON.stringify({ proof }));
    assert.equal(r.status, 0, r.err);
    const T = idOf(r.out);
    const U = show(F, T).turns[0].id;
    // a stray set line with made_in and subject_was but no subject moves nothing, so it isn't the first move
    F.hand('supervisor', { type: 'thread', op: 'set', id: T, made_in: U, subject_was: item(`goal:${F.goal}`) }, 0);
    const g = make(F, 'goal');
    F.ok(F.old, ['thread', 'reply', T, 'I made a goal of it.', '--made', `goal:${g}`], { ...BOX, ...F.SUP });
    assert.deepEqual(show(F, T).subject, item(`goal:${g}`));
    const q = F.run(F.old, ['thread', 'ask', T, '--turn', U, '--paths', 'CODEOWNERS', '--question', 'Change CODEOWNERS as you asked?', '--goal', g, ...RATE, '--recommendation', 'Yes'], { ...BOX, ...F.SUP });
    assert.equal(q.status, 0, `the signed first turn binds: ${q.err}`);
  } finally { F.done(); }
});
