// Between snapshots wait looks at the owner's and the supervisor's run/log files every second
// (WAIT_PEEK_MS): an owner line written mid-sleep ends it within 2 s with no metrics child, by the
// snapshot's rules. Its own file: box-memory-wait is near its watchdog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { until } from './lib/kit.mjs';
import { TICKET, stamp, fixture, phaseLine, startWait, untilLine } from './lib/wait-trace.mjs';
import { cliRead } from './lib/cli-source.mjs';

// Between snapshots wait looks at run/log every second (WAIT_PEEK_MS): an owner line written
// mid-sleep ends it within 2 s, with no snapshot (so no metrics child) after the startup one. The
// cycle is a minute here, so only the look can catch it.
const PEEK_DEADLINE_MS = 2000;
async function endsSoon(w, write) {
  await untilLine(w, (l) => l.cycle === 0, 'the startup snapshot');
  await new Promise((r) => setTimeout(r, 1500)); // mid-sleep
  const id = await write();
  const t0 = Date.now();
  await until(() => w.child.exitCode !== null || Date.now() - t0 > 10000, 'wait to return');
  const took = Date.now() - t0;
  console.log(`wait-peek: ${took} ms from the owner line to the wait's exit (node ${process.versions.node})`); // read per Node in CI (kit-600)
  assert.ok(w.child.exitCode !== null && took <= PEEK_DEADLINE_MS, `wait returned ${took} ms after the owner line (or not at all): ${w.out()}${w.err()}`);
  const { out } = await w.done;
  assert.match(out, new RegExp(`^something needs you:\\n  ${[id].flat().length} new line\\(s\\) from the owner: ${[id].flat().join(', ')} `));
  assert.deepEqual(w.lines().map((l) => l.cycle), [0], 'no snapshot after the startup one: no metrics child started');
  return out;
}

test('an owner line written mid-sleep ends the wait within 2 s, with no metrics child', async (t) => {
  const X = fixture('mw-peek');
  t.after(() => X.F.done());
  const w = startWait(X, { DEVTEAM_TEST_WAIT_CYCLE_MS: '60000' });
  try {
    await endsSoon(w, () => X.F.hand('owner', { type: 'observation', subject: 'web', kind: 'note', detail: 'the owner, mid-sleep', severity: 1, valence: 0 }, 0));
  } finally { w.kill(); }
});

test("a look keeps the snapshot's rules: a turn routed to the responder doesn't end the wait, one routed to the supervisor does", async (t) => {
  const X = fixture('mw-peek-turn');
  t.after(() => X.F.done());
  const T = X.F.owner(['thread', 'new', 'For the look', '--title', 'peek']).split('\n')[0];
  const w = startWait(X, { DEVTEAM_TEST_WAIT_CYCLE_MS: '60000' });
  try {
    const out = await endsSoon(w, async () => {
      X.F.hand('owner', { type: 'turn', thread: T, text: 'for the responder', routed_to: 'responder', delivered: 'typed' }, 0);
      await new Promise((r) => setTimeout(r, 3000)); // three looks
      assert.equal(w.child.exitCode, null, `the responder's turn ended the wait: ${w.out()}`);
      return X.F.hand('owner', { type: 'turn', thread: T, text: 'for the supervisor', routed_to: 'supervisor' }, 0);
    });
    assert.match(out, /a thread: thread list --waiting/);
  } finally { w.kill(); }
});

test("a look reads only the owner's and the supervisor's files, as the log is read: a by-owner line in a worker's file, or of a type this kit doesn't know, ends nothing; a new thread is named with its turn, and wait-since is the last snapshot's time", async (t) => {
  const X = fixture('mw-peek-strict');
  t.after(() => X.F.done());
  const w = startWait(X, { DEVTEAM_TEST_WAIT_CYCLE_MS: '60000', DEVTEAM_SUPERVISOR: 'no-such-session:0' });
  try {
    const out = await endsSoon(w, async () => {
      X.F.hand('owner', { type: 'observation', subject: 'web', kind: 'note', detail: "in a worker's file", severity: 1, valence: 0 }, 0, `${TICKET}.jsonl`);
      X.F.hand('owner', { id: `o-${stamp(new Date())}-owner`, type: 'frobnication', detail: 'a type this kit does not know' }, 0);
      await new Promise((r) => setTimeout(r, 4000)); // four looks
      assert.equal(w.child.exitCode, null, `a line the log doesn't read ended the wait: ${w.out()}`);
      const T = X.F.owner(['thread', 'new', 'A new thread', '--title', 'peek'], { DEVTEAM_SUPERVISOR: 'no-such-session:0' }).split('\n')[0];
      const U = JSON.parse(X.F.owner(['thread', 'show', T, '--json'])).turns[0].id;
      return [T, U];
    });
    assert.match(out, /a thread: thread list --waiting/);
    const since = Number(cliRead(fs.readFileSync, fs, path.join(X.F.old, 'docs/devteam/run/wait-since'), 'utf8'));
    assert.equal(since, w.lines()[0].at, "wait-since is the startup snapshot's time, so the next wait names what came since");
  } finally { w.kill(); }
});

test('a line a look reported wakes the next wait no more: it names only what came since', async (t) => {
  const X = fixture('mw-peek-once');
  t.after(() => X.F.done());
  const owner = (detail) => () => X.F.hand('owner', { type: 'observation', subject: 'web', kind: 'note', detail, severity: 1, valence: 0 }, 0);
  const w1 = startWait(X, { DEVTEAM_TEST_WAIT_CYCLE_MS: '60000' });
  let first;
  try { await endsSoon(w1, () => (first = owner('the first')())); } finally { w1.kill(); }
  // the second wait starts after a snapshot that saw the first line: it would count it as new
  const w2 = startWait(X, { DEVTEAM_TEST_WAIT_CYCLE_MS: '60000' });
  try {
    const out = await endsSoon(w2, owner('the second'));
    assert.ok(!out.includes(first), `the second wait named the line the first reported: ${out}`);
  } finally { w2.kill(); }
});

test("looks read only the owner's and the supervisor's files: a worker's new line, which the log reads, is not looked at", async (t) => {
  const X = fixture('mw-peek-files');
  t.after(() => X.F.done());
  const w = startWait(X, { DEVTEAM_TEST_WAIT_CYCLE_MS: '5000' });
  try {
    await untilLine(w, (l) => l.cycle === 0, 'the startup snapshot');
    await new Promise((r) => setTimeout(r, 1500)); // mid-sleep
    phaseLine(X.F, 'build', 'build', { note: 'a worker, mid-sleep' });
    // a thread line alone: a look can't place it (its turn would follow), so the snapshot wakes on it
    const T = X.F.hand('owner', { type: 'thread', title: 'a thread line alone' }, 0);
    const hit = await untilLine(w, (l) => l.cycle === 1, 'the next snapshot');
    const month = new Date().toISOString().slice(0, 7);
    assert.deepEqual(hit.peeked, [`owner-${month}.jsonl`], `the files the looks read: ${JSON.stringify(hit.peeked)}`);
    const { out } = await w.done;
    assert.match(out, new RegExp(`from the owner: ${T} `), 'the snapshot woke on the thread line');
  } finally { w.kill(); }
});

test("a new thread whose first turn went to the responder isn't named with a later turn, as the snapshot doesn't name it", async (t) => {
  const X = fixture('mw-peek-opener');
  t.after(() => X.F.done());
  const w = startWait(X, { DEVTEAM_TEST_WAIT_CYCLE_MS: '60000' });
  try {
    await endsSoon(w, () => {
      const T = X.F.hand('owner', { type: 'thread', title: 'the responder has it' }, 2);
      X.F.hand('owner', { type: 'turn', thread: T, text: 'for the responder', routed_to: 'responder', delivered: 'typed' }, 1);
      return X.F.hand('owner', { type: 'turn', thread: T, text: 'for the supervisor', routed_to: 'supervisor' }, 0);
    });
  } finally { w.kill(); }
});
