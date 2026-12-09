// kit-109: a thread about a live session's work goes straight to that session, which replies in it.
// This part of its session-bound threads test (kit-1208's split of test/session-threads.test.mjs) holds
// done-when 5's S5e, S5g and S5f: W's own re on its handoff, the supervisor's, and a wait that
// stays asleep on an owner turn routed to a session (sped up, kit-1208).
// The world every part builds is test/lib/kit-1208-session-threads.mjs's world(F). Run with TMUX unset
// (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { SUP, W, A, WORKER, NO_TMUX, fixture, world } from './lib/kit-1208-session-threads.mjs';
import { cliRead } from './lib/cli-source.mjs';

test("kit-109 session-bound threads: hand-offs (S5e, S5g, S5f)", { skip: NO_TMUX, timeout: 600000 }, async (t) => {
  const F = fixture('session-threads-handoffs-re');
  t.after(() => F.done());
  const { tw } = world(F);
  // S1h (the routing part) closes A's asking window before every later case
  F.kill(A);

  let h5 = null;
  await t.test("S5e: W's own re on its handoff leaves it open: send --re refused, a hand-written re line ignored", () => {
    h5 = /^m-\S+/.exec(F.run(F.old, ['send', 'supervisor', 'please decide the tiers', '--kind', 'handoff', '--thread', tw.T], WORKER(W)).out)?.[0] ?? null;
    assert.ok(h5, 'a handoff to test with');
    const r = F.run(F.old, ['send', 'supervisor', 'never mind', '--re', h5], WORKER(W));
    assert.match(Object.values(r).join(' '), /a handoff stays open until the supervisor answers it/);
    const mid = F.hand(W, { type: 'message', id: `m-${new Date().toISOString().replace(/[-:.Z]/g, '').replace('T', '-')}-${W}`, to: 'supervisor', kind: 'info', text: 'never mind', re: h5 }, 0, `${W}.jsonl`);
    assert.ok(JSON.parse(F.sup(['messages', '--json'])).some((m) => m.id === mid), 'the hand-written line is read');
    assert.equal(JSON.parse(F.sup(['messages', '--open', '--json'])).some((m) => m.id === h5), true, `the handoff ${h5} is still open`);
    // and on the supervisor's list (openHandoffs, the rule's other reader)
    const row = JSON.parse(F.sup(['thread', 'list', '--waiting', '--json'])).find((x) => x.id === tw.T);
    assert.equal(row?.handoff, h5, `--waiting still names the handoff: ${JSON.stringify(row)}`);
  });
  await t.test("S5g: the supervisor's re closes the handoff", () => {
    assert.ok(h5, 'S5e made a handoff');
    F.sup(['send', W, 'Two tiers: decided', '--kind', 'answer', '--re', h5]);
    assert.equal(JSON.parse(F.sup(['messages', '--open', '--json'])).some((m) => m.id === h5), false, `the handoff ${h5} is closed`);
  });
  await t.test('S5f: wait does not return on an owner turn routed to a session, past a trace line after the turn was written and three snapshots more', async () => {
    fs.writeFileSync(path.join(F.old, 'docs/devteam/run/wait-since'), `${Date.now()}\n`);
    await new Promise((r) => setTimeout(r, 50));
    // kit-1208: a snapshot every second, each a trace line (its cycle, at, and the log files the looks
    // read new bytes of since the last line); bounded at 90 s, inside the wait's own 2 min
    const trace = path.join(F.base, 's5f-trace.jsonl');
    const looks = () => { try { return cliRead(fs.readFileSync, fs, trace, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
    const w = spawn(process.execPath, [path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'wait', '--minutes', '2'], { cwd: F.old, detached: true, env: F.env({ ...SUP, DEVTEAM_TEST_WAIT_CYCLE_MS: '1000', DEVTEAM_TEST_WAIT_TRACE: trace }), stdio: ['ignore', 'pipe', 'pipe'] });
    const end = Date.now() + 90000;
    let o = '';
    let gone = false;
    w.stdout.on('data', (b) => { o += b; });
    w.on('close', () => { gone = true; });
    try {
      // its startup snapshot (cycle 0) first: a turn written after it is judged by the cycles after it
      while (!gone && Date.now() < end && !looks().some((l) => l.cycle === 0)) await new Promise((r) => setTimeout(r, 100));
      assert.equal(gone, false, `wait returned before anything happened: ${o.slice(0, 300)}`);
      const U = F.say(tw.T, 'quick one for the worker');
      const said = Date.now();
      const { file } = F.lineOf(U);
      // a trace line dated after F.say returned, and three snapshots after it (spec-2 F8): by then wait has
      // judged U, by a look or by a snapshot that read it first and marked its bytes seen; which one is
      // reported below (a line whose peeked names U's log file), not required
      const past = () => { const ls = looks(); const i = ls.findIndex((l) => l.at > said); return i >= 0 && ls.length - i - 1 >= 3; };
      while (!gone && Date.now() < end && !past()) await new Promise((r) => setTimeout(r, 200));
      // a wait that ended on anything but U never looked past it: only past() passes here, or the wake on U the next assertion names
      assert.ok(past() || (gone && o.includes(U)), `wait never judged past the turn (written by ${said}, in ${file}): ${JSON.stringify(looks().map((l) => [l.cycle, l.at, l.peeked]))}`);
      const woke = gone;
      assert.equal(woke && o.includes(U), false, `wait stayed asleep on ${U}: ${o.slice(0, 200)}`);
    } finally { try { process.kill(-w.pid, 'SIGKILL'); } catch {} }
  });
});
