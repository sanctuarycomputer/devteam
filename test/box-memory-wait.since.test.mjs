// kit-600: a wait's report moves wait-since no further than the owner's lines a snapshot read, and keeps
// the ids already said under a wait-since it keeps: when every messages child fails, when the report's
// own child is the one that works, through waits that name lines
// by a look, and with no wait-since at all. A wait whose children fail after one worked still wakes on
// an owner's turn on a thread the good one named, by a look (final-1b F1). kit-1870: a look names a line
// written just before a snapshot whose messages child fails, at startup too. Each case is a real wait (or
// several) on its own fixture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { until } from './lib/kit.mjs';
import { fixture, phaseLine, startWait, untilLine } from './lib/wait-trace.mjs';
import { heldInPoll, returned } from './lib/kit-1205-box-memory-wait.mjs';

test('an owner line a wait never read, its messages children all failing, is named by the next wait', async (t) => {
  const X = fixture('mw-unread-owner');
  t.after(() => X.F.done());
  // the last wait a minute ago; the owner's turn since, on a thread opened before it
  const T = X.F.owner(['thread', 'new', 'About the failing child', '--title', 'unread']).split('\n')[0];
  fs.writeFileSync(path.join(X.F.old, 'docs/devteam/run/wait-since'), `${Date.now()}\n`);
  const u = X.F.owner(['thread', 'say', T, 'are you there?']).split('\n')[0];
  // metrics fails at the start and so ends the wait with a report, before any messages child works
  const w = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '0', DEVTEAM_TEST_WAIT_FAIL_MESSAGES: '99' });
  let first;
  try { first = await returned(w, 0); } finally { w.kill(); }
  assert.match(first.out, /^metrics failed /, first.out);
  const out = await nextWaitOut(X);
  assert.ok(`${first.out}${out}`.includes(`new line(s) from the owner: ${u} `), `one of the two waits names the owner's turn:\n${first.out}---\n${out}`);
});

// the next wait, whose children work: at its first snapshot it names a line, or it never will
const nextWaitOut = async (X) => {
  const w = startWait(X);
  try {
    await untilLine(w, (l) => l.cycle >= 2 || w.child.exitCode !== null, 'the next wait');
    return w.child.exitCode !== null ? (await w.done).out : w.out();
  } finally { w.kill(); }
};
// a fifo for heldInPoll, and the env that names it to a wait
const pipeIn = (X) => {
  const pipe = path.join(fs.mkdtempSync(path.join(X.F.base, 'pipe-')), 'alerts');
  return { pipe, make: () => execFileSync('mkfifo', [pipe]), env: { DEVTEAM_TEST: '1', DEVTEAM_TEST_WAIT_ALERTS: pipe } };
};
// the line of a report that names the owner's new lines (the signals digest may name a thread too)
const ownerLine = (out) => out.split('\n').find((l) => l.includes(' new line(s) from the owner: ')) ?? '';
const foldsOf = (file) => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };

test('an owner line no snapshot read, the report\'s own messages child working, is named by the next wait', async (t) => {
  const X = fixture('mw-report-child');
  t.after(() => X.F.done());
  const T = X.F.owner(['thread', 'new', 'About the report child', '--title', 'report']).split('\n')[0];
  fs.writeFileSync(path.join(X.F.old, 'docs/devteam/run/wait-since'), `${Date.now()}\n`);
  const u = X.F.owner(['thread', 'say', T, 'are you there?']).split('\n')[0];
  // the startup snapshot's messages child fails, and its metrics child hangs; meanwhile a worker's line
  // moves the log key, so the report runs a messages child of its own for the signals, which works
  const fold = path.join(fs.mkdtempSync(path.join(X.F.base, 'fold-')), 'fold.jsonl');
  const w = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_MESSAGES: '1', DEVTEAM_TEST_WAIT_FAIL_METRICS: '0:hang', DEVTEAM_TEST_WAIT_CHILD_TIMEOUT_MS: '12000', DEVTEAM_TEST_FOLD_TRACE: fold });
  let first;
  try {
    await until(() => foldsOf(fold).some((l) => l.cmd === 'messages') || w.child.exitCode !== null, 'the failed messages child');
    assert.equal(w.child.exitCode, null, 'the wait is still in its startup snapshot');
    phaseLine(X.F, 'build', 'verify');
    first = await returned(w, 0);
  } finally { w.kill(); }
  assert.match(first.out, /^metrics failed \(timed out/, first.out);
  // the report's own messages child worked (a child past the timeout fails, and the wait-since rule
  // then keeps wait-since whatever it counts): only a state it gave says the signals
  assert.match(first.out, /^signals since the last tick: /m, `the report's own messages child worked:\n${first.out}`);
  assert.equal(foldsOf(fold).filter((l) => l.cmd === 'messages' && l.fold === 'read').map((l) => l.pid).filter((p, i, xs) => xs.indexOf(p) === i).length, 2, 'two messages children: the snapshot\'s that failed, and the report\'s');
  // the report is what the owner waits on: its child runs at the wait's own priority (this process's), as
  // main's fold did, however busy the box; the snapshots' children run gently
  const nices = foldsOf(fold).filter((l) => l.cmd === 'messages' && l.fold === 'read').map((l) => l.nice);
  assert.equal(nices.at(-1), os.getPriority(), 'the report\'s own child at the wait\'s priority');
  assert.ok(nices[0] > os.getPriority(), `the snapshot's child at a lowered one: ${nices}`);
  const out = await nextWaitOut(X);
  assert.ok(`${first.out}${out}`.includes(`new line(s) from the owner: ${u} `), `one of the two waits names the owner's turn:\n${first.out}---\n${out}`);
});

test('an owner turn on a known thread, written once the messages children began to fail, wakes the wait by a look and no later wait', async (t) => {
  const X = fixture('mw-fail-later');
  t.after(() => X.F.done());
  // a thread opened before the wait: the first state names it, and a look keeps it when later children fail
  const T = X.F.owner(['thread', 'new', 'About the later failures', '--title', 'later']).split('\n')[0];
  // the first messages child works; each one after fails. No snapshot ends the wait, so a look always follows the turn
  const P = pipeIn(X);
  const w = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_MESSAGES: '1+', ...P.env });
  let first; let u;
  try {
    await untilLine(w, (l) => l.cycle >= 1, 'a second snapshot');
    // a worker's line moves the key: the next snapshot's child fails, and the wait holds no state
    phaseLine(X.F, 'build', 'verify');
    await untilLine(w, (l) => l.cycle >= 2 && l.children.some((c) => c[0] === 'messages'), 'a snapshot whose child failed');
    await untilLine(w, (l) => l.cycle >= 3, 'a third snapshot');
    // written past the last look and before the next key: only a look that goes back for it names it
    P.make();
    const held = await heldInPoll(w, P.pipe, () => X.F.owner(['thread', 'say', T, 'still there?']).split('\n')[0]);
    u = held.r;
    first = await returned(w, held.c);
  } finally { w.kill(); }
  assert.ok(first.out.startsWith(`something needs you:\n  1 new line(s) from the owner: ${u} `), `a look names the owner's turn while the child fails:\n${first.out}`);
  const out = await nextWaitOut(X);
  assert.ok(!ownerLine(out).includes(u), `a line already said wakes no later wait:\n${first.out}---\n${out}`);
});

test('a line a look named wakes no later wait, through waits whose messages children all fail', async (t) => {
  const X = fixture('mw-said-kept');
  t.after(() => X.F.done());
  const T = X.F.owner(['thread', 'new', 'About the said lines', '--title', 'said']).split('\n')[0];
  // 1: a healthy wait; its look names the owner's turn on a thread it knows
  let u1; let o1;
  const w1 = startWait(X);
  try {
    await untilLine(w1, (l) => l.cycle >= 1, 'a second snapshot');
    u1 = X.F.owner(['thread', 'say', T, 'first']).split('\n')[0];
    o1 = (await returned(w1, w1.lines().at(-1).cycle)).out;
  } finally { w1.kill(); }
  assert.ok(o1.includes(`new line(s) from the owner: ${u1}`), `the look names the turn:\n${o1}`);
  // 2: every messages child fails and metrics fails at the start: a report with no ids, nothing read
  const w2 = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_MESSAGES: '99', DEVTEAM_TEST_WAIT_FAIL_METRICS: '0' });
  let o2;
  try { o2 = (await returned(w2, 0)).out; } finally { w2.kill(); }
  assert.match(o2, /^metrics failed /, o2);
  // 3: every messages child fails; the owner opens a thread (its first turn in the same line), which a
  // look places alone
  let u2; let o3;
  const P = pipeIn(X);
  const w3 = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_MESSAGES: '99', ...P.env });
  try {
    await untilLine(w3, (l) => l.cycle >= 1, 'a second snapshot');
    P.make();
    const held = await heldInPoll(w3, P.pipe, () => X.F.owner(['thread', 'new', 'A new one', '--title', 'new']).split('\n')[0]);
    u2 = held.r;
    o3 = (await returned(w3, held.c)).out;
  } finally { w3.kill(); }
  assert.ok(ownerLine(o3).includes(u2), `the look names the new thread:\n${o3}`);
  // 4: a healthy wait names neither again
  const out = await nextWaitOut(X);
  assert.ok(!ownerLine(out).includes(u1) && !ownerLine(out).includes(u2), `a line already said wakes no later wait:\n${out}`);
});

test('an owner line a first wait never read, its messages children all failing, is named by the next wait', async (t) => {
  const X = fixture('mw-no-since');
  t.after(() => X.F.done());
  const T = X.F.owner(['thread', 'new', 'About the first wait', '--title', 'first']).split('\n')[0];
  fs.rmSync(path.join(X.F.old, 'docs/devteam/run/wait-since'), { force: true });
  // no wait-since; every messages child fails, so a look can't place a turn on a thread it hasn't seen
  // open; the fourth snapshot's metrics child fails, ending the wait
  let u; let first;
  const w = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_MESSAGES: '99', DEVTEAM_TEST_WAIT_FAIL_METRICS: '3' });
  try {
    await untilLine(w, (l) => l.cycle >= 1, 'a second snapshot');
    u = X.F.owner(['thread', 'say', T, 'anyone?']).split('\n')[0];
    assert.ok(w.lines().at(-1).cycle < 3, 'the turn came before the snapshot that ends the wait');
    first = await returned(w, 3);
  } finally { w.kill(); }
  assert.match(first.out, /^metrics failed /, first.out);
  assert.ok(!first.out.includes(u), 'this wait never read the turn');
  const out = await nextWaitOut(X);
  assert.ok(out.includes(`new line(s) from the owner: ${u} `), `the next wait names the owner's turn:\n${first.out}---\n${out}`);
});

test('an owner line written before a later first good snapshot, with no wait-since, is named by that wait', async (t) => {
  const X = fixture('mw-base-later');
  t.after(() => X.F.done());
  const T = X.F.owner(['thread', 'new', 'About the late base', '--title', 'base']).split('\n')[0];
  fs.rmSync(path.join(X.F.old, 'docs/devteam/run/wait-since'), { force: true });
  // no wait-since; the first three messages children fail, so the base is set at the fourth snapshot;
  // a turn written before it, on a thread a look can't place without a state, is new to this wait
  const fold = path.join(fs.mkdtempSync(path.join(X.F.base, 'fold-')), 'fold.jsonl');
  const w = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_MESSAGES: '3', DEVTEAM_TEST_FOLD_TRACE: fold });
  let u;
  try {
    await until(() => fs.existsSync(fold) && fs.readFileSync(fold, 'utf8').includes('"cmd":"messages"') || w.child.exitCode !== null, 'the first messages child');
    u = X.F.owner(['thread', 'say', T, 'before the base']).split('\n')[0];
    // the fourth messages child (the first that works) hadn't started: a turn it read would be named by a look
    const kids = new Set(foldsOf(fold).filter((l) => l.cmd === 'messages').map((l) => l.pid)).size;
    assert.ok(kids < 4, `the turn came before the first good messages child (${kids} started)`);
    await untilLine(w, (l) => l.cycle >= 6 || w.child.exitCode !== null, 'the wait past its first good snapshot');
    const out = w.child.exitCode !== null ? (await w.done).out : w.out();
    assert.ok(out.includes(`new line(s) from the owner: ${u}`), `the wait names the owner's turn:\n${out}`);
  } finally { w.kill(); }
});

for (const since of [true, false]) {
  test(`an owner line written as a wait starts, its messages children all failing, is named by that wait alone, ${since ? 'with a' : 'with no'} wait-since`, async (t) => {
    const X = fixture(`mw-start-${since ? 'since' : 'none'}`);
    t.after(() => X.F.done());
    const old = X.F.owner(['thread', 'new', 'An older one', '--title', 'old']).split('\n')[0];
    const sinceFile = path.join(X.F.old, 'docs/devteam/run/wait-since');
    if (since) fs.writeFileSync(sinceFile, `${Date.now()}\n`); else fs.rmSync(sinceFile, { force: true });
    // the first poll comes before the first snapshot's key
    const P = pipeIn(X);
    P.make();
    const w = startWait(X, { DEVTEAM_TEST_WAIT_FAIL_MESSAGES: '99', ...P.env });
    let u; let first;
    try {
      const held = await heldInPoll(w, P.pipe, () => X.F.owner(['thread', 'new', 'A new one', '--title', 'new']).split('\n')[0]);
      assert.equal(held.c, -1, 'the thread came before the first snapshot');
      u = held.r;
      first = (await returned(w, 0)).out;
    } finally { w.kill(); }
    assert.ok(ownerLine(first).includes(u), `a look names the new thread:\n${first}`);
    assert.ok(!ownerLine(first).includes(old), `no look names a line from before the wait:\n${first}`);
    const out = await nextWaitOut(X);
    assert.ok(!ownerLine(out).includes(u) && !ownerLine(out).includes(old), `a line already said wakes no later wait:\n${first}---\n${out}`);
  });
}
