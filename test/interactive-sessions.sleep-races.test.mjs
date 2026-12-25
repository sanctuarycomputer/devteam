// kit-1273 (IT-1's follow-ups), the sleep's races and the start notice: sleepThreadSession reads the
// sleep look, the last-typed time and the held lines again inside the pane's typing lock, so a turn
// typed or held between its first look and the lock keeps the session live, from session stop and from
// the tick (DEVTEAM_TEST_SLEEP_GAP_FILE holds that gap open while its file exists); each launch posts
// one start notice to its thread, and a call that launches nothing posts none. Its background subagents,
// exit mark and the other callers are in interactive-sessions.sleep-subagents.test.mjs. Each file's
// tmux is its own server; every record is planted.
import { test } from 'node:test';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { hasTmux, threadsFixture } from './lib/kit.mjs';
import { IDLE_SCREEN, RUNNING, kit, linux, sessionHarness, until } from './fixtures/sleep-races/harness.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('kit-1273: a thread session\'s sleep reads everything again under the lock, and its start is said', { skip: !hasTmux || !linux ? 'needs tmux and /proc' : false, timeout: 280000 }, async (t) => {
  const { F, cfg, ctl, fifo, sup, run, ok, slept, launches, notices, windowOf, screenOf, quietMs, current, state, keys, live, show, heldFor, up, withGap, tmux, waitingOn, setSettings, lines } = sessionHarness(t, 'sleep-races');
  show(IDLE_SCREEN);
  let T;
  // C1b, C1c: a turn said while the pane is at work by the silence rule (output in the last 10 s), so it
  // is held, not typed. show() only asks for the redraw: it reaches the pane when the stand-in's 300 ms
  // poll and tmux get to it, seconds late on a loaded runner, and a say that reads the pane before then
  // finds it quiet and types the turn (kit-1595). So the say waits for the redraw to reach the pane (its
  // activity past the second read before it), and the pane is redrawn each second while the say runs,
  // however long the say takes on a slow runner.
  const activity = () => Number(tmux(['display-message', '-p', '-t', windowOf(T), '#{window_activity}']).stdout.trim());
  const dt = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
  const NOWHERE = path.join(path.sep, 'nonexistent-devteam-test-path');
  const sayAsync = (words) => new Promise((resolve) => execFile(process.execPath, [dt, 'thread', 'say', T, words], { cwd: F.old, env: { DEVTEAM_CGROUP: NOWHERE, DEVTEAM_MEMINFO: NOWHERE, ...F.env({}) }, encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL' }, (err, out, e) => resolve({ status: err?.code ?? 0, out: String(out).trim(), err: String(e).trim() })));
  const sayAtWork = async (words) => {
    const from = activity();
    assert.ok(until(() => Date.now() >= (from + 1) * 1000, 3000), 'a second past its last activity');
    show(IDLE_SCREEN);
    assert.ok(until(() => activity() > from, 30000), 'the redraw reached its pane');
    const p = sayAsync(words);
    let done = false;
    p.then(() => { done = true; });
    while (!done) { await new Promise((res) => setTimeout(res, 1000)); if (!done) show(IDLE_SCREEN); }
    const r = await p;
    assert.equal(r.status, 0, `thread say: ${r.err || r.out}`);
    return r.out;
  };
  await t.test('C5: the first start posts one start notice', () => {
    T = ok(['thread', 'new', '--title', 'Sleep races', '--', 'make the buy button purple']).split('\n')[0];
    up(T);
    assert.ok(until(() => /make the buy button purple/.test(keys()), 60000), 'its first turn typed');
    assert.match(ok(['session', 'start', '--thread', T], sup), /is live already/);
    assert.deepEqual(notices(T), ["This thread's agent started; it reads this thread and replies here."], 'one start notice, none for the start that found it live');
    // the notice answers nothing: the owner's turn is still owed, its session has it
    assert.ok(waitingOn(T), `still owed after the start notice: ${ok(['thread', 'list', '--waiting'], sup)}`);
  });

  await t.test('C1e: idle, no gap event: session stop sleeps it', () => {
    assert.match(ok(['session', 'stop', '--thread', T], sup), /asleep/);
    assert.equal(windowOf(T), null, 'its window closed');
  });

  await t.test('C5: a resume posts one woke-up notice, and a second resume while live none', () => {
    const before = notices(T).length;
    assert.match(ok(['session', 'resume', '--thread', T], sup), /^resumed session-/);
    up(T);
    assert.match(ok(['session', 'resume', '--thread', T], sup), /is live already/);
    assert.deepEqual(notices(T).slice(before), ["This thread's agent woke up; it reads this thread and replies here."]);
    assert.ok(waitingOn(T), 'still owed after the woke-up notice');
  });

  await t.test('C1a: a turn typed between the sleep\'s look and its lock keeps the session live', async () => {
    live(T);
    assert.ok(until(() => quietMs(T) > 11000, 30000), 'quiet, so the turn is typed, not held');
    const before = slept(T);
    let said = '';
    const r = await withGap(['session', 'stop', '--thread', T], async () => {
      said = ok(['thread', 'say', T, 'typed in the gap']);
    });
    assert.equal(slept(T), before, `no slept act: ${r.out}`);
    assert.ok(windowOf(T), 'its window stays');
    assert.ok(r.gapped, 'the sleep reached its gap');
    assert.match(said, /sent to this thread's agent/, 'typed, not held');
  });

  await t.test('C1b: a turn held between the sleep\'s look and its lock keeps the session live', async () => {
    live(T);
    const before = slept(T);
    const r = await withGap(['session', 'stop', '--thread', T], async () => {
      // output now: the pane at work by the silence rule, so the turn is held, not typed
      assert.match(await sayAtWork('held in the gap'), /held for this thread's agent/);
      assert.ok(heldFor(T).length > 0, 'a line is held for it');
    });
    assert.equal(slept(T), before, `no slept act: ${r.out}`);
    assert.ok(windowOf(T), 'its window stays');
    assert.ok(r.gapped, 'the sleep reached its gap');
    assert.ok(until(() => /held in the gap/.test(keys()), 60000), 'the held turn is typed in the end');
  });

  await t.test('C1d: a background agent that shows between the sleep\'s look and its lock keeps the session live', async () => {
    live(T);
    const before = slept(T);
    const r = await withGap(['session', 'stop', '--thread', T], async () => {
      // nothing typed or held: only the pane's look changes
      show(RUNNING);
      assert.ok(until(() => /Waiting for 1 background agent to finish/.test(screenOf(T)), 20000), screenOf(T));
    });
    assert.equal(slept(T), before, `no slept act: ${r.out}`);
    assert.ok(windowOf(T), 'its window stays');
    assert.ok(r.gapped, 'the sleep reached its gap');
    show(IDLE_SCREEN);
    assert.ok(until(() => !/Waiting for/.test(screenOf(T)), 20000), screenOf(T));
  });

  await t.test('C1f: a line the kit typed half a second before the sleep\'s look (not yet echoed) keeps the session live', async () => {
    live(T);
    // the idle screen, if an earlier case left its running-agent one (a redraw restarts the quiet)
    if (/Waiting for/.test(screenOf(T))) {
      show(IDLE_SCREEN);
      assert.ok(until(() => !/Waiting for/.test(screenOf(T)), 20000), screenOf(T));
    }
    const before = slept(T);
    const key = tmux(['display-message', '-p', '-t', windowOf(T), '#S:#W']).stdout.trim();
    const sent = path.join(F.old, 'docs/devteam/run/sent', `${encodeURIComponent(key)}.json`);
    const r = await withGap(['session', 'stop', '--thread', T], async () => {
      const look = Number(cliRead(fs.readFileSync, fs, path.join(F.base, 'gap.at'), 'utf8').trim());
      let rec = {};
      try { rec = JSON.parse(cliRead(fs.readFileSync, fs, sent, 'utf8')); } catch {}
      fs.mkdirSync(path.dirname(sent), { recursive: true });
      fs.writeFileSync(sent, JSON.stringify({ ...rec, at: new Date(look - 500).toISOString() }));
    });
    assert.equal(r.status, 0, r.err);
    assert.equal(slept(T), before, `no slept act: ${r.out}`);
    assert.ok(windowOf(T), 'its window stays');
    assert.ok(r.gapped, 'the sleep reached its gap');
  });

  await t.test('C1c: the tick, idle past session_idle_minutes, keeps a session a turn was held for in the gap', async () => {
    live(T);
    // the idle screen, if an earlier case left its running-agent one (a redraw restarts the quiet)
    if (/Waiting for/.test(screenOf(T))) {
      show(IDLE_SCREEN);
      assert.ok(until(() => !/Waiting for/.test(screenOf(T)), 20000), screenOf(T));
    }
    // a minute quiet, and the kit's last line into it (C1f plants one) a minute old: the tick's own filters
    const key = tmux(['display-message', '-p', '-t', windowOf(T), '#S:#W']).stdout.trim();
    const sent = path.join(F.old, 'docs/devteam/run/sent', `${encodeURIComponent(key)}.json`);
    const sentAge = () => { try { return Date.now() - Date.parse(JSON.parse(cliRead(fs.readFileSync, fs, sent, 'utf8')).at); } catch { return Infinity; } };
    assert.ok(until(() => quietMs(T) > 62000 && sentAge() > 62000, 120000), 'a minute quiet, nothing typed for a minute');
    const before = slept(T);
    const r = await withGap(['accounts-tick'], async () => {
      assert.match(await sayAtWork('held for the tick'), /held for this thread's agent/);
      assert.ok(heldFor(T).length > 0, 'a line is held for it');
    });
    assert.equal(slept(T), before, `no slept act: ${r.out}`);
    assert.ok(windowOf(T), 'its window stays');
    assert.ok(r.gapped, 'the sleep reached its gap');
    assert.ok(until(() => /held for the tick/.test(keys()), 60000), 'typed in the end');
  });

  await t.test('C5b: an owner turn followed by each failure notice stays owed and in thread list --waiting', () => {
    const setup = path.join(F.base, 'setup-ok');
    setSettings((j) => { j.worktree_setup = `test -e ${JSON.stringify(setup)}`; });
    const T2 = ok(['thread', 'new', '--title', 'Setup fails', '--', 'hello there']).split('\n')[0];
    assert.ok(lines().some((l) => l.type === 'turn' && l.thread === T2 && /^This thread's agent couldn't start: its setup failed/.test(String(l.text))), 'the failed-start notice');
    assert.ok(waitingOn(T2), `owed after the failed-start notice: ${ok(['thread', 'list', '--waiting'], sup)}`);
    setSettings((j) => { delete j.worktree_setup; });
    const cg = path.join(F.base, 'cgroup-full');
    fs.mkdirSync(cg, { recursive: true });
    fs.writeFileSync(path.join(cg, 'memory.max'), '1000000\n');
    fs.writeFileSync(path.join(cg, 'memory.current'), '990000\n');
    const T3 = ok(['thread', 'new', '--title', 'Memory', '--', 'when there is room'], { DEVTEAM_CGROUP: cg }).split('\n')[0];
    assert.ok(lines().some((l) => l.type === 'turn' && l.thread === T3 && /^Your message waits: this thread's agent can't start yet/.test(String(l.text))), 'the wait notice');
    assert.ok(waitingOn(T3), `owed after the wait notice: ${ok(['thread', 'list', '--waiting'], sup)}`);
  });
  await t.test('C5c: a kit notice settles nothing: the first reply is the real one, the responder may still reply, an open handoff stays open', () => {
    // the readers besides owedIn, on a log of their own (hand-written lines, no tmux)
    const G = threadsFixture('sleep-races-notice');
    try {
      const MIN = 60000;
      const RESP = { DEVTEAM_ROLE: 'responder' };
      // its commands bounded, as the harness's are (its own setup is the shared fixture's)
      const gdt = path.join(G.old, 'docs/devteam/scripts/devteam.mjs');
      const grun = (args, role = {}) => kit(gdt, G.old, G.env(role), args);
      const gsup = (args) => { const r = grun(args, G.SUP); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
      const notice = (T, ago) => G.hand('supervisor', { type: 'turn', thread: T, text: "This thread's agent started; it reads this thread and replies here.", no_ask: 'a notice' }, ago);
      // replyLatency: an owner turn, the notice 2 s on, the supervisor's reply 600 s on
      const T3 = G.hand('owner', { type: 'thread', title: 'Latency' }, 30 * MIN);
      G.hand('owner', { type: 'turn', thread: T3, text: 'hello', routed_to: 'supervisor' }, 20 * MIN);
      notice(T3, 20 * MIN - 2000);
      G.hand('supervisor', { type: 'turn', thread: T3, text: 'done' }, 10 * MIN);
      const L = JSON.parse(gsup(['metrics', '--json'])).latency;
      assert.deepEqual(L?.first_reply_s?.d7, { p50: 600, p90: 600, n: 1 }, `the first reply is the supervisor's, not the notice: ${JSON.stringify(L?.first_reply_s)}`);
      // supervisorAnswered: the responder's reply to a turn routed to it, after a notice
      const T1 = G.hand('owner', { type: 'thread', title: 'Responder' }, 10 * MIN);
      G.hand('owner', { type: 'turn', thread: T1, text: 'make it teal', routed_to: 'responder' }, 9 * MIN);
      notice(T1, 8 * MIN);
      const r = grun(['thread', 'reply', T1, '--', 'Teal it is'], RESP);
      assert.equal(r.status, 0, `the responder may reply after a notice: ${r.err}`);
      // settledByLanding: a handoff, then a notice in its thread
      const T2 = G.hand('owner', { type: 'thread', title: 'Handoff' }, 10 * MIN);
      G.hand('owner', { type: 'turn', thread: T2, text: 'merge it', routed_to: 'responder' }, 9 * MIN);
      const h = grun(['send', 'supervisor', 'merge it', '--kind', 'handoff', '--thread', T2], RESP);
      assert.equal(h.status, 0, `the handoff: ${h.err}`);
      const H = h.out.split('\n')[0];
      notice(T2, -2000);
      assert.ok(JSON.parse(gsup(['messages', '--open', '--to', 'supervisor', '--json'])).some((m) => m.id === H), 'the handoff stays open after a notice');
      // replyLatency's handoff_s: the notice is no pick-up of the handoff, so it gives no sample
      const L2 = JSON.parse(gsup(['metrics', '--json'])).latency;
      assert.ok(!(L2?.handoff_s?.d7?.n > 0), `no handoff sample from a notice: ${JSON.stringify(L2?.handoff_s)}`);
    } finally { G.done(); }
  });
});
