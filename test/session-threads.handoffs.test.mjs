// kit-109: a thread about a live session's work goes straight to that session, which replies in it.
// This part of its session-bound threads test (kit-1208's split of test/session-threads.test.mjs) holds
// done-when 5's S5a-S5d: a bound worker's handoff, the wait it wakes, and who settles it.
// The world every part builds is test/lib/kit-1208-session-threads.mjs's world(F). Run with TMUX unset
// (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { SUP, W, A, FEAT, WORKER, NO_TMUX, item, fixture, world } from './lib/kit-1208-session-threads.mjs';

test("kit-109 session-bound threads: hand-offs (S5a-S5d)", { skip: NO_TMUX, timeout: 600000 }, async (t) => {
  const F = fixture('session-threads-handoffs');
  t.after(() => F.done());
  const { tw } = world(F);
  // S1h (the routing part) closes A's asking window before every later case
  F.kill(A);
  // made before S1c in the whole test
  const tp = F.newThread(item(`planner:${FEAT}`));

  // ---- done-when 5: hand-offs
  let hid = null;
  await t.test('S5a: send supervisor --kind handoff --thread from a bound worker is accepted', () => {
    const r = F.run(F.old, ['send', 'supervisor', 'the owner wants this merged', '--kind', 'handoff', '--thread', tw.T], WORKER(W));
    hid = /^m-\S+/.exec(r.out)?.[0] ?? null;
    assert.equal(F.lineOf(hid ?? 'none').kind, 'handoff', r.err);
  });
  await t.test('S5b: it wakes a running wait', async () => {
    fs.writeFileSync(path.join(F.old, 'docs/devteam/run/wait-since'), `${Date.now()}\n`);
    await new Promise((r) => setTimeout(r, 50));
    // kit-1208: a snapshot every second, not every 6 s, so the part fits its time (its 45 s bound stays)
    const w = spawn(process.execPath, [path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'wait', '--minutes', '1'], { cwd: F.old, env: F.env({ ...SUP, DEVTEAM_TEST_WAIT_CYCLE_MS: '1000' }), stdio: ['ignore', 'pipe', 'pipe'] });
    let o = '';
    let gone = false;
    w.stdout.on('data', (b) => { o += b; });
    w.on('close', () => { gone = true; });
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(gone, false, `wait returned before anything happened: ${o.slice(0, 300)}`);
    const r = F.run(F.old, ['send', 'supervisor', 'and please re-run CI', '--kind', 'handoff', '--thread', tw.T], WORKER(W));
    const id = /^m-\S+/.exec(r.out)?.[0] ?? 'refused';
    // its timer is cleared once the race settles, or it would hold the file open after the last case (kit-1208)
    let timer;
    const woke = gone || await Promise.race([new Promise((res) => w.on('close', () => res(true))), new Promise((res) => { timer = setTimeout(() => res(false), 45000); })]);
    clearTimeout(timer);
    w.kill();
    assert.ok(woke && o.includes(id), `wait woke on ${id}: ${o.slice(0, 300)}`);
  });
  await t.test('S5c: it stays open until a supervisor turn in t', () => {
    const open = () => JSON.parse(F.sup(['messages', '--open', '--json'])).filter((m) => m.kind === 'handoff' && m.thread === tw.T);
    F.run(F.old, ['thread', 'reply', tw.T, 'one more from W', '--refs', `ticket:${W}`], WORKER(W));
    const was = open().length;
    F.sup(['thread', 'reply', tw.T, 'I will merge it after review']);
    assert.deepEqual([was > 0, open().length], [true, 0], 'open after W spoke, settled by the supervisor');
  });
  await t.test("S5d: a session's handoff naming a thread not bound to it is refused", () => {
    assert.match(Object.values(F.run(F.old, ['send', 'supervisor', 'x', '--kind', 'handoff', '--thread', tp.T], WORKER(W))).join(' '), /this thread isn't about your work/);
  });

});
