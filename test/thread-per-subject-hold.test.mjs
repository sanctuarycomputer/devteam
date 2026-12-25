// One open thread per subject, held (kit-336). thread reopen on a subject where another thread is open
// is refused, naming that thread, with nothing written; and two commands at once that would each open
// a thread on one subject leave one open. At once: a preload stops each process at the first lock it
// takes to write (the subject's, or its log file's), past every check it makes before that, until both
// are there; then they go on together, or one once the other is done. And the lock never sticks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture } from './lib/kit.mjs';

const idOf = (out) => out.split('\n')[0].trim();
const item = (ref, more = {}) => ({ kind: 'item', ref, ...more });
const fresh = (subject, words) => ['thread', 'new', words, '--subject', JSON.stringify(subject)];
const threads = (F) => JSON.parse(F.owner(['thread', 'list', '--json']));
const openIds = (F) => threads(F).filter((x) => x.status === 'open').map((x) => x.id).sort();

test('thread reopen is refused while another thread is open on its subject, naming it, and writes nothing', () => {
  const F = threadsFixture('thread-reopen-subject');
  try {
    const goal = item(`goal:${F.goal}`);
    const refused = (B, title, args, what) => {
      const before = F.snapLog();
      const said = F.fails(args);
      // the page shows the owner these words: the other thread by its title, and no command
      assert.ok(said.includes(`"${title}" is already open on this subject: reply there, or resolve it first (${B})`), `${what}: names the open thread: ${said}`);
      assert.deepEqual(F.snapLog(), before, `${what}: nothing written`);
    };
    const A = idOf(F.owner(fresh(goal, 'First')));
    F.owner(['thread', 'resolve', A, '--outcome', 'done']);
    // the same subject by its key, its quote apart
    const B = idOf(F.owner(fresh({ ...goal, quote: 'Launch checkout' }, 'Second')));
    refused(B, 'Second', ['thread', 'reopen', A], 'a bare reopen');
    refused(B, 'Second', ['thread', 'reopen', A, 'One more thing'], 'a reopen with words');
    // the other resolved: the subject is free, and the thread's own being open is no bar to it
    F.owner(['thread', 'resolve', B, '--outcome', 'done']);
    F.owner(['thread', 'reopen', A, 'One more thing']);
    assert.deepEqual(openIds(F), [A], 'A is open again');
    F.owner(['thread', 'resolve', A, '--outcome', 'done']);
    // the supervisor's own thread on it counts too
    const S = idOf(F.sup([...fresh(goal, 'The plan is on main.'), '--title', 'The plan']));
    refused(S, 'The plan', ['thread', 'reopen', A], "beside the supervisor's thread");
    // an open thread on another subject, or on none, stops no reopen
    const other = idOf(F.owner(fresh(item('ticket:checkout-04'), 'Elsewhere')));
    const none = [idOf(F.owner(['thread', 'new', 'No subject'])), idOf(F.owner(['thread', 'new', 'No subject']))];
    for (const t of [other, none[0]]) {
      F.owner(['thread', 'resolve', t, '--outcome', 'done']);
      F.owner(['thread', 'reopen', t]);
    }
    assert.deepEqual(openIds(F), [S, other, ...none].sort());
  } finally {
    F.done();
  }
});

const GATE = `const fs = require('node:fs');
const path = require('node:path');
const mk = fs.mkdirSync;
let held = false;
fs.mkdirSync = function (p, ...a) {
  if (!held && /^(thread-subject|(owner|supervisor)-\\d{4}-\\d\\d\\.jsonl)\\.lock$/.test(path.basename(String(p)))) {
    held = true;
    fs.writeFileSync(process.env.DT_TEST_GATE + '-at', '');
    while (!fs.existsSync(process.env.DT_TEST_GATE + '-go')) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  }
  return mk.call(this, p, ...a);
};
`;
// Both commands run up to their first write, then let go: together, or (inTurn) the second once the
// first is done. Back: [{ status, out, err }] in order.
async function atOnce(F, cmds, inTurn = false) {
  const dir = fs.mkdtempSync(path.join(F.base, 'gate-'));
  const gate = path.join(dir, 'gate.cjs');
  fs.writeFileSync(gate, GATE);
  const runs = cmds.map(([args, role = {}], i) => {
    const at = path.join(dir, String(i));
    const p = spawn(process.execPath, ['--require', gate, path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: F.old, env: { ...F.env(role), DT_TEST_GATE: at }, stdio: ['ignore', 'pipe', 'pipe'] });
    const r = { status: undefined, out: '', err: '', there: () => fs.existsSync(`${at}-at`), go: () => fs.writeFileSync(`${at}-go`, '') };
    p.stdout.on('data', (d) => { r.out += d; });
    p.stderr.on('data', (d) => { r.err += d; });
    r.done = new Promise((res) => p.on('close', (c) => { r.status = c; res(); }));
    return r;
  });
  try {
    const end = Date.now() + 120000;
    while (!runs.every((r) => r.there())) {
      for (const r of runs) assert.equal(r.status, undefined, `a command ended before its first write: ${r.err || r.out}`);
      assert.ok(Date.now() < end, 'both commands reach their first write');
      await new Promise((res) => setTimeout(res, 25));
    }
  } finally {
    for (const r of runs) {
      r.go();
      if (inTurn) await r.done;
    }
    await Promise.all(runs.map((r) => r.done));
  }
  return runs;
}

test('two commands at once that would each open a thread on one subject leave exactly one open', async () => {
  const F = threadsFixture('thread-subject-at-once');
  try {
    const goal = item(`goal:${F.goal}`);
    const old = idOf(F.owner(fresh(goal, 'The first one')));
    F.owner(['thread', 'resolve', old, '--outcome', 'done']);
    const SUP = [[...fresh(goal, 'The plan is on main.'), '--title', 'The plan'], F.SUP];
    const cases = {
      "two of the owner's thread new": [[fresh(goal, 'One')], [fresh(goal, 'Two')]],
      "the owner's thread new and the supervisor's": [[fresh(goal, 'One')], SUP],
      'thread new and a reopen': [[fresh(goal, 'One')], [['thread', 'reopen', old, 'Back to this']]],
      'two reopens of one thread': [[['thread', 'reopen', old, 'Back to this']], [['thread', 'reopen', old, 'And this']]],
      "the supervisor's thread new and a reopen": [SUP, [['thread', 'reopen', old, 'Back to this']]],
    };
    const orders = Object.entries(cases).flatMap(([what, [a, b]]) => [[`${what}, in turn`, [a, b], true], [`${what}, in turn, the other first`, [b, a], true]]);
    for (const [what, cmds, inTurn] of [...orders, ['two at once', cases["two of the owner's thread new"], false]]) {
      const turns = () => [...F.snapLog().values()].join('').split('\n').filter((l) => l && JSON.parse(l).type === 'turn' && JSON.parse(l).op === 'new').length;
      const before = turns();
      const runs = await atOnce(F, cmds, inTurn);
      const open = openIds(F);
      assert.equal(open.length, 1, `${what}: one thread open, not ${open.length}`);
      const lost = runs.filter((r) => r.status !== 0);
      assert.equal(lost.length, 1, `${what}: one refused`);
      assert.match(lost[0].err, / is (already )?open/, `${what}: says why`);
      assert.ok(lost[0].err.includes(open[0]), `${what}: the refusal names the one that opened: ${lost[0].err}`);
      assert.equal(turns(), before + 1, `${what}: the refused one's words are written nowhere`);
      F.owner(['thread', 'resolve', open[0], '--outcome', 'done']);
    }
    // one Send twice (#830's --client), the second let go once the first is done: given its turn, not refused
    for (const [what, cmd] of [['thread new', [...fresh(goal, 'One'), '--client=c-0123456789abcdef4567']], ['reopen', ['thread', 'reopen', old, '--client=c-0123456789abcdef0123', '--', 'Back to this']]]) {
      const runs = await atOnce(F, [[cmd], [cmd]], true);
      assert.deepEqual(runs.map((r) => r.status), [0, 0], `${what}: ${runs.map((r) => r.err).join('\n')}`);
      assert.match(runs[1].out, /already taken: this Send/, `${what}: the second is given the first's turn`);
      const open = openIds(F);
      assert.equal(open.length, 1, `${what}: one thread open`);
      F.owner(['thread', 'resolve', open[0], '--outcome', 'done']);
    }
    // on two subjects, both open
    const runs = await atOnce(F, [[fresh(goal, 'One')], [fresh(item('ticket:checkout-04'), 'Two')]]);
    assert.deepEqual(runs.map((r) => r.status), [0, 0], runs.map((r) => r.err).join('\n'));
    assert.equal(openIds(F).length, 2);
  } finally {
    F.done();
  }
});

// The lock named by DT_TEST_BUSY is held by someone else for good: each take of it finds it there, and
// the clock has moved 20 s on, so withLock's wait (30 s, the log's 15 s) soon runs out.
const BUSY = `const fs = require('node:fs');
const path = require('node:path');
const mk = fs.mkdirSync;
const now = Date.now;
let ahead = 0;
Date.now = () => now() + ahead;
fs.mkdirSync = function (p, ...a) {
  if (path.basename(String(p)).startsWith(process.env.DT_TEST_BUSY) && String(p).endsWith('.lock')) {
    ahead += 20000;
    throw Object.assign(new Error('EEXIST'), { code: 'EEXIST' });
  }
  return mk.call(this, p, ...a);
};
`;

// Someone at work has held the subject's lock for 12 s (the clock stands still there) and lets go at
// this command's third try, leaving DT_TEST_LETGO: a command that took the lock over never gets there.
const SLOW = `const fs = require('node:fs');
const mk = fs.mkdirSync;
const now = Date.now;
let tries = 0;
fs.mkdirSync = function (p, ...a) {
  if (!String(p).endsWith('thread-subject.lock')) return mk.call(this, p, ...a);
  tries += 1;
  if (tries === 1) { const at = fs.statSync(p).mtimeMs + 12000; Date.now = () => at; }
  if (tries === 3) { Date.now = now; fs.rmdirSync(p); fs.writeFileSync(process.env.DT_TEST_LETGO, ''); }
  return mk.call(this, p, ...a);
};
`;

test("the subject's lock: one a dead command left is taken over; a wait that runs out writes nothing and leaves no lock", () => {
  const F = threadsFixture('thread-subject-lock');
  try {
    const goal = item(`goal:${F.goal}`);
    const lock = path.join(F.old, 'docs/devteam/run/thread-subject.lock');
    const busy = path.join(F.base, 'busy.cjs');
    fs.writeFileSync(busy, BUSY);
    // a holder that died a minute ago
    fs.mkdirSync(lock);
    const then = new Date(Date.now() - 60000);
    fs.utimesSync(lock, then, then);
    const A = idOf(F.owner(fresh(goal, 'First')));
    assert.ok(!fs.existsSync(lock), 'taken over, then let go');
    F.owner(['thread', 'resolve', A, '--outcome', 'done']);
    // the wait for the subject's lock runs out; and, the subject's lock held, the wait for the log's
    const cmds = [[fresh(goal, 'Again'), {}, 'owner-'], [['thread', 'reopen', A, 'Again'], {}, 'owner-'], [[...fresh(goal, 'The plan is on main.'), '--title', 'The plan'], F.SUP, 'supervisor-']];
    for (const [args, role, log] of cmds) {
      for (const name of ['thread-subject', log]) {
        const what = `${args[1]}, ${name} busy`;
        const before = F.snapLog();
        const r = spawnSync(process.execPath, ['--require', busy, path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: F.old, env: { ...F.env(role), DT_TEST_BUSY: name }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
        assert.equal(r.status, 1, `${what}: refused: ${r.stdout}${r.stderr}`);
        assert.match(r.stderr, new RegExp(`^devteam: timed out waiting for .*${name}[^/]*\\.lock$`, 'm'), `${what}: says which lock`);
        assert.deepEqual(F.snapLog(), before, `${what}: nothing written`);
        assert.ok(!fs.existsSync(lock), `${what}: no lock left behind`);
      }
    }
    // a holder 12 s at work (appendLog may wait 15 s for the log's lock) is waited for, not taken for dead;
    // then the owner's next try goes through
    const slow = path.join(F.base, 'slow.cjs');
    const letGo = path.join(F.base, 'let-go');
    fs.writeFileSync(slow, SLOW);
    fs.mkdirSync(lock);
    const r = spawnSync(process.execPath, ['--require', slow, path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'thread', 'reopen', A, 'Again'], { cwd: F.old, env: { ...F.env(), DT_TEST_LETGO: letGo }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(fs.existsSync(letGo), 'a lock 12 s old is waited for');
    assert.deepEqual(openIds(F), [A]);
  } finally {
    F.done();
  }
});

// kit-1475: the News thread (kit-819) stands beside the open thread on its subject, Upkeep, and is never that one.
// A project whose News is open on goal:Upkeep, both as `news` itself writes them, from a story with its ending.
// before(F): what is said before News, and Upkeep with it, is made. Back: { F, news, up, upkeep }
function withNews(name, before = () => {}) {
  const F = threadsFixture(name);
  try {
    const at = (min) => new Date(Date.now() - min * 60000);
    const id = (prefix, d) => `${prefix}-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    const [p, d] = [id('p', at(50)), id('d', at(49))];
    const tid = 'web-41-empty-cart';
    F.hand('supervisor', { type: 'problem', id: p, title: 'Checkout crashes on an empty cart', severity: 2, realized: true, status: 'open', threatens: [], fingerprints: ['sentry:41'], sensor: 'sentry' }, 50 * 60000);
    F.hand('supervisor', { type: 'decision', id: d, class: 'incident-fix', scope: 'sev:low', what: 'fix it in lib/cart.js:12', rationale: 'stack frame lib/cart.js:12', refs: [p, tid], reversible: true, rung: 3, ceiling: 3, authority: 'rung' }, 49 * 60000);
    F.hand('supervisor', { type: 'ticket', id: tid, title: 'Guard the empty cart', feature: 'chores', component: 'web', kind: 'fix', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['lib/cart.js'], done_when: ['a test'] }, 48 * 60000);
    F.hand('supervisor', { type: 'act', id: id('a', at(47)), class: 'merge-word', what: `merged ticket/${tid} at abc1234`, refs: [tid], reversible: true }, 47 * 60000);
    F.hand('supervisor', { type: 'observation', source: 'sentry', detector: 'sensor', kind: 'outcome', detail: 'quiet since', severity: 0, subject: p, valence: 1, refs: [d, tid, p], source_key: `sensor:verified:${p}:1` }, 40 * 60000);
    const said = before(F);
    const news = idOf(F.sup(['news']));
    const row = threads(F).find((x) => x.id === news);
    assert.deepEqual([row?.status, row?.title], ['open', 'What I started on my own'], 'News is open');
    assert.match(row.subject.ref, /^goal:/);
    return { F, news, up: row.subject.ref, upkeep: item(row.subject.ref), said };
  } catch (e) { F.done(); throw e; }
}
const stays = (F, news) => assert.ok(openIds(F).includes(news), 'News stays open');

test("kit-1475 N1: with News open on Upkeep, thread new --subject goal:Upkeep starts a thread, the supervisor's and the owner's; a second is still refused", () => {
  const { F, news, up, upkeep } = withNews('news-beside-new');
  try {
    const S = idOf(F.sup([...fresh(upkeep, 'The box is on the new release.'), '--title', 'The new release']));
    // that one is the open thread on Upkeep now, and the refusal names it, not News
    const again = F.fails(fresh(upkeep, 'How is upkeep going?'));
    assert.ok(again.includes(`${S} is already open on this subject`), `N1: the ordinary thread holds the subject: ${again}`);
    F.owner(['thread', 'resolve', S, '--outcome', 'read']);
    const O = idOf(F.owner(fresh(upkeep, 'How is upkeep going?')));
    const said = F.fails([...fresh(upkeep, 'One more thing.'), '--title', 'More'], F.SUP);
    assert.ok(said.includes(`${O} is already open on this subject`), `N1: the owner's holds it too: ${said}`);
    assert.equal(threads(F).find((x) => x.id === O).subject.ref, up);
    stays(F, news);
  } finally { F.done(); }
});

test("kit-1475 N2: with News open on Upkeep, a reply's --made goal:Upkeep takes it as its thread's subject", () => {
  const { F, news, up, said: T } = withNews('news-beside-made', (P) => idOf(P.owner(['thread', 'new', 'Please keep a goal for the upkeep work'])));
  try {
    F.sup(['thread', 'reply', T, 'Done: Upkeep holds it.', '--made', up]);
    assert.equal(threads(F).find((x) => x.id === T).subject.ref, up);
    stays(F, news);
  } finally { F.done(); }
});

test('kit-1475 N3: with News open on Upkeep, the owner reopens a resolved Upkeep thread, with words and without', () => {
  const { F, news, upkeep } = withNews('news-beside-reopen');
  try {
    // hand-written, as kit-97's rule before this ticket let one start only while no News was open
    const T = F.hand('owner', { type: 'thread', title: 'Upkeep', subject: upkeep }, 30 * 60000);
    F.hand('owner', { type: 'turn', thread: T, text: 'How is upkeep going?' }, 30 * 60000 - 1000);
    for (const words of [[], ['One more thing']]) {
      F.owner(['thread', 'resolve', T, '--outcome', 'done']);
      F.owner(['thread', 'reopen', T, ...words]);
      assert.deepEqual(openIds(F), [T, news].sort(), 'N3: both open');
    }
  } finally { F.done(); }
});

test('kit-1475 N4: a resolved News is still not reopened beside an open Upkeep thread, or beside a newer News', () => {
  const { F, news, upkeep } = withNews('news-reopened');
  try {
    F.owner(['thread', 'resolve', news, '--outcome', 'read']);
    const T = idOf(F.owner(fresh(upkeep, 'How is upkeep going?')));
    const beside = F.fails(['thread', 'reopen', news]);
    assert.ok(beside.includes(`is already open on this subject: reply there, or resolve it first (${T})`), `N4 ordinary: ${beside}`);
    F.owner(['thread', 'resolve', T, '--outcome', 'done']);
    const newer = F.hand('supervisor', { type: 'thread', title: 'What I started on my own', subject: upkeep }, 2000);
    F.hand('supervisor', { type: 'turn', thread: newer, text: 'Started on my own:', refs: [upkeep.ref], news: true }, 1000);
    const two = F.fails(['thread', 'reopen', news]);
    assert.ok(two.includes(`is already open on this subject: reply there, or resolve it first (${newer})`), `N4 newer News: ${two}`);
  } finally { F.done(); }
});

test('kit-1475 N5: a News thread that a --made reply moved to another goal is the open thread on that goal', () => {
  const { F, news } = withNews('news-moved');
  try {
    F.owner(['thread', 'say', news, 'Please make a goal of the cart work']);
    const from = idOf(F.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the cart goal came from']));
    const goal = idOf(F.sup(['goal', 'add', '--title', 'Carts never crash', '--outcome', 'carts hold', '--measure', 'cart crashes', '--target', '0', '--unit', 'crashes', '--direction', 'down', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'none', '--preconditions', 'none', '--priority', '3', '--from', from]));
    F.sup(['thread', 'reply', news, 'Done: I made it.', '--made', `goal:${goal}`]);
    const said = F.fails(fresh(item(`goal:${goal}`), 'About the carts'));
    assert.ok(said.includes(`${news} is already open on this subject`), `N5: ${said}`);
  } finally { F.done(); }
});

test('kit-1475 N6: News the owner wrote in, and News the supervisor then replied in, still holds back no Upkeep thread', () => {
  const { F, news, upkeep } = withNews('news-spoken-in');
  try {
    F.owner(['thread', 'say', news, 'Thanks']);
    const A = idOf(F.owner(fresh(upkeep, 'How is upkeep going?')));
    F.owner(['thread', 'resolve', A, '--outcome', 'done']);
    F.sup(['thread', 'reply', news, 'You are welcome.']);
    const B = idOf(F.owner(fresh(upkeep, 'And this week?')));
    assert.deepEqual(openIds(F), [B, news].sort(), 'N6: both open');
  } finally { F.done(); }
});
