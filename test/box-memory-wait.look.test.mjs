// kit-600, split from box-memory-wait.since.test.mjs (kit-1870: together they neared the 300 s watchdog
// under load). A wait whose messages children fail after one worked still wakes on an owner's turn on a
// thread the good one named, by a look (final-1b F1), and a line a look named wakes no later wait. In both
// a line is written just before a snapshot whose messages child fails, and a later look names it
// (kit-1870). Each case is several real waits on its own fixture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, phaseLine, startWait, untilLine } from './lib/wait-trace.mjs';
import { heldInPoll, nextWaitOut, ownerLine, pipeIn, returned } from './lib/kit-1205-box-memory-wait.mjs';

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
