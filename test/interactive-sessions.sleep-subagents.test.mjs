// kit-1273 (IT-1's follow-ups), background subagents and the exit mark: agentOwnWork counts a Claude
// Code background subagent, from its screen's "Waiting for N background agent(s) to finish" line or
// its session record (<CLAUDE_CONFIG_DIR>/sessions/<pid>.json, then projects/<cwd>/<session>/subagents/
// agent-*.meta.json with no finished), for session sleep, worker suspend and the idle relaunch; a Codex
// or OpenCode pane, or a Claude pane with no record, reads as before. The exit mark names the launch it
// ends, so a late mark from the previous launch never reads a new one as ended; an empty mark (an older
// kit's) keeps the 1 s slack. Screens and records are cut from a real Claude Code 2.1.337
// (test/fixtures/sleep-races/); every record here is planted. Each file's tmux is its own server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { hasTmux, write } from './lib/kit.mjs';
import { CLAUDE_RESUME, fixture, OFF, SID, SKIP, SUP, supervisorPane } from './lib/recovery-fixture.mjs';
import { IDLE_MS, idleOut, setting, waiting } from './lib/kit-1205-suspend-idle-sessions.mjs';
import { UNDER } from './lib/recovery-fixture.mjs';
import { IDLE_SCREEN, RUNNING, T10, kit, linux, plantSession, plantSubagent, sessionHarness, slug, until } from './fixtures/sleep-races/harness.mjs';
import { cliRead } from './lib/cli-source.mjs';

// the recovery fixture's kit commands, bounded (harness.mjs's kit)
const runR = (F, args, extra) => { const r = kit(path.join(F.root, 'docs/devteam/scripts/devteam.mjs'), F.root, F.env(extra), args); return { status: r.status, stdout: r.out, stderr: r.err }; };
const tickR = (F) => { const r = runR(F, ['accounts-tick'], { ...UNDER(F), DEVTEAM_SUSPEND_IDLE_MS: String(IDLE_MS) }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
const slotActsR = (F) => JSON.parse(runR(F, ['log', '--type', 'act', '--json']).stdout || '[]').filter((a) => a.class === 'worker-slots');
const paneOf = (target) => Number(spawnSync('tmux', ['display-message', '-p', '-t', target, '#{pane_pid}'], { encoding: 'utf8', ...T10 }).stdout.trim());

test('kit-1273: a thread session with a background subagent stays live; a late exit mark never ends a new launch', { skip: !hasTmux || !linux ? 'needs tmux and /proc' : false, timeout: 280000 }, async (t) => {
  const { F, cfg, ctl, fifo, sup, run, ok, slept, launches, notices, windowOf, screenOf, quietMs, current, state, keys, live, show, heldFor, up, settle, withGap, tmux } = sessionHarness(t, 'sleep-subagents');
  show(IDLE_SCREEN);
  const T = ok(['thread', 'new', '--title', 'Sleep subagents', '--', 'make the buy button purple']).split('\n')[0];
  up(T);
  await t.test('C2a: the real idle screen with a background agent running keeps it live', () => {
    live(T);
    show(RUNNING);
    assert.ok(until(() => /Waiting for 1 background agent to finish/.test(screenOf(T)), 30000), screenOf(T));
    assert.match(ok(['session', 'stop', '--thread', T], sup), /is not idle/);
    assert.ok(windowOf(T), 'its window stays');
  });

  await t.test('C2b/C2c: its record\'s running subagent keeps it live; finished, stopped or older than the launch, it sleeps', () => {
    show(IDLE_SCREEN);
    const rec = live(T);
    assert.ok(until(() => !/Waiting for/.test(screenOf(T)) && /^> ?$/m.test(screenOf(T)), 30000), screenOf(T));
    const dir = path.join(cfg, 'projects', slug(rec.cwd), rec.sessionId, 'subagents');
    plantSubagent(dir, 'a1', 'running');
    assert.match(ok(['session', 'stop', '--thread', T], sup), /is not idle/, 'a running subagent');
    plantSubagent(dir, 'a1', 'stopped');
    plantSubagent(dir, 'a2', 'running', rec.startedAt - 3600000);
    plantSubagent(dir, 'a3', 'finished');
    plantSubagent(dir, 'a4', 'stopped-tool');
    assert.match(ok(['session', 'stop', '--thread', T], sup), /asleep/, 'stopped, stale and finished subagents are no work');
  });

  await t.test('C2e: the records are read under the agent\'s own CLAUDE_CONFIG_DIR, not the kit\'s', () => {
    show(IDLE_SCREEN);
    const rec = live(T);
    plantSubagent(path.join(cfg, 'projects', slug(rec.cwd), rec.sessionId, 'subagents'), 'e1', 'running');
    assert.match(ok(['session', 'stop', '--thread', T], { ...sup, CLAUDE_CONFIG_DIR: path.join(F.base, 'kit-config') }), /is not idle/, 'kept: the agent\'s own records show it running');
    plantSubagent(path.join(cfg, 'projects', slug(rec.cwd), rec.sessionId, 'subagents'), 'e1', 'finished');
  });

  await t.test('C2d: a record whose procStart is not the process\'s is no record', () => {
    const rec = live(T);
    const dir = plantSession(cfg, rec.pid, { cwd: rec.cwd, sessionId: rec.sessionId, startedAt: rec.startedAt, start: '1' });
    plantSubagent(dir, 'b1', 'running');
    assert.match(ok(['session', 'stop', '--thread', T], sup), /asleep/);
  });

  await t.test('C3: a Codex or OpenCode pane, or a Claude pane with no record, reads as before: it sleeps', () => {
    if (windowOf(T)) ok(['session', 'stop', '--thread', T], sup);
    for (const [prog, none] of [['codex.cjs', false], ['opencode.cjs', false], ['claude.cjs', true]]) {
      write(path.join(ctl, 'prog'), prog);
      if (none) write(path.join(ctl, 'nosessions'), '');
      fs.rmSync(path.join(ctl, 'current.json'), { force: true });
      const args = cliRead(fs.readFileSync, fs, path.join(ctl, 'args.txt'), 'utf8').split('\n').filter(Boolean).length;
      ok(['session', 'resume', '--thread', T], sup);
      assert.ok(until(() => cliRead(fs.readFileSync, fs, path.join(ctl, 'args.txt'), 'utf8').split('\n').filter(Boolean).length > args && /^> ?$/m.test(screenOf(T)), 30000), `${prog} up: ${screenOf(T)}`);
      settle(T);
      // a running subagent under a record the kit would read for a Claude pane: the stand-in's own
      // (a Codex or OpenCode one writes it too), or, with no record, one in a config dir it never reads
      const rec = current();
      assert.equal(!rec, none, `${prog}: its record ${none ? 'absent' : 'written'}`);
      const dir = none ? plantSession(path.join(F.base, 'elsewhere'), process.pid, { cwd: '/elsewhere', sessionId: 'c3-none', start: '0' }) : path.join(cfg, 'projects', slug(rec.cwd), rec.sessionId, 'subagents');
      plantSubagent(dir, 'c1', 'running');
      assert.match(ok(['session', 'stop', '--thread', T], sup), /asleep/, `${prog}${none ? ' with no record' : ''} sleeps`);
    }
    write(path.join(ctl, 'prog'), 'claude.cjs');
    fs.rmSync(path.join(ctl, 'nosessions'), { force: true });
  });

  await t.test('C4b/C4c/C4d: a crash of the new launch reads as ended at once, and a stop closes it even just typed to; an empty mark (an older kit\'s) still ends it inside the slack', () => {
    // asleep first, whatever C4a left: its agent up, then stopped at its prompt
    live(T);
    assert.match(ok(['session', 'stop', '--thread', T], sup), /asleep/);
    write(path.join(ctl, 'crash'), '');
    ok(['session', 'resume', '--thread', T], sup);
    assert.ok(until(() => state(T) === 'asleep', 15000), `crash: ${state(T)}`);
    // C4d: an agent that has exited loses nothing with its window, so a line the kit typed into it a
    // moment ago doesn't keep it: session stop closes it
    assert.ok(windowOf(T), 'the crashed launch\'s window');
    const key = tmux(['display-message', '-p', '-t', windowOf(T), '#S:#W']).stdout.trim();
    const sent = path.join(F.old, 'docs/devteam/run/sent', `${encodeURIComponent(key)}.json`);
    let rec = {};
    try { rec = JSON.parse(cliRead(fs.readFileSync, fs, sent, 'utf8')); } catch {}
    fs.mkdirSync(path.dirname(sent), { recursive: true });
    fs.writeFileSync(sent, JSON.stringify({ ...rec, at: new Date(Date.now() + 1500).toISOString() }));
    assert.match(ok(['session', 'stop', '--thread', T], sup), /asleep/, 'an exited agent with a line just typed: its window closes');
    assert.equal(windowOf(T), null, 'its window closed');
    fs.rmSync(path.join(ctl, 'crash'), { force: true });
    write(path.join(ctl, 'hold'), '');
    ok(['session', 'resume', '--thread', T], sup);
    write(path.join(F.old, 'docs/devteam/run/session-exit', `session-${T}`), '');
    assert.equal(state(T), 'asleep', 'an empty mark inside the slack: ended, as before');
    fs.rmSync(path.join(ctl, 'hold'), { force: true });
    const fd = fs.openSync(fifo, 'r+');
    fs.writeSync(fd, 'go\n');
    fs.closeSync(fd);
  });
  await t.test('C4a: the previous launch\'s exit mark written after the new prompt file leaves it starting; a turn is held, never a second launch', () => {
    live(T);
    assert.match(ok(['session', 'stop', '--thread', T], sup), /asleep/);
    write(path.join(ctl, 'hold'), '');
    const before = launches(T);
    const startsBefore = cliRead(fs.readFileSync, fs, path.join(ctl, 'args.txt'), 'utf8').split('\n').filter(Boolean).length;
    ok(['session', 'resume', '--thread', T], sup);
    const prompt = path.join(F.old, 'docs/devteam/run/prompts', `session-${T}.txt`);
    // the old agent's shell writes its mark now, inside the old 1 s slack after the new prompt file
    const mark = path.join(F.old, 'docs/devteam/run/session-exit', `session-${T}`);
    write(mark, 'a-previous-launch');
    assert.ok(fs.statSync(mark).mtimeMs >= fs.statSync(prompt).mtimeMs - 1000);
    assert.equal(state(T), 'live', 'starting is live');
    assert.match(ok(['thread', 'say', T, 'while it starts']), /held for this thread's agent: it is starting/);
    assert.equal(launches(T), before + 1, 'one launch');
    fs.rmSync(path.join(ctl, 'hold'), { force: true });
    const fd = fs.openSync(fifo, 'r+');
    fs.writeSync(fd, 'go\n');
    fs.closeSync(fd);
    assert.ok(until(() => /while it starts/.test(keys()), 60000), 'typed once up');
    assert.equal(cliRead(fs.readFileSync, fs, path.join(ctl, 'args.txt'), 'utf8').split('\n').filter(Boolean).length, startsBefore + 1, 'the agent started once');
  });
  await t.test('C2b-suspend: worker suspend never suspends an agent whose record shows a background subagent running; once it ends it does', () => {
    const F = fixture('sleep-races-suspend');
    try {
      setting(F, 60);
      // the agent's own environment names the fixture's config folder, where its record is planted
      waiting(F, 'demo-01-a', IDLE_SCREEN, { prefix: `env CLAUDE_CONFIG_DIR=${path.join(F.base, 'claude')} ` });
      const pid = paneOf(`=${F.session}:demo-01-a`);
      const dir = plantSession(path.join(F.base, 'claude'), pid);
      plantSubagent(dir, 'w1', 'running');
      idleOut();
      tickR(F);
      assert.deepEqual(slotActsR(F).filter((a) => String(a.what).startsWith('suspended ')).map((a) => a.what), [], 'not suspended while its subagent runs');
      assert.ok(F.windows().includes('demo-01-a'), 'its window stays');
      plantSubagent(dir, 'w1', 'finished');
      idleOut();
      tickR(F);
      assert.equal(slotActsR(F).filter((a) => String(a.what).startsWith('suspended ')).length, 1, `suspended once it ended: ${JSON.stringify(slotActsR(F).map((a) => a.what))}`);
    } finally { F.done(); }
  });

  await t.test('C2b-relaunch: the idle relaunch refuses while the record shows a background subagent running; once it ends it relaunches', () => {
    const F = fixture('sleep-races-relaunch', { resume: CLAUDE_RESUME });
    try {
      F.writeTranscript(SID, [{ type: 'user', message: { content: SUP } }, { type: 'assistant', timestamp: new Date(Date.now() - 50 * 60000).toISOString(), message: { content: [{ type: 'text', text: 'Done.' }] } }]);
      const pane = supervisorPane(F, IDLE_SCREEN, { args: SKIP, prefix: `env DEVTEAM_ROLE=supervisor CLAUDE_CONFIG_DIR=${path.join(F.base, 'claude')} ` });
      assert.ok(until(() => pane.shows().includes('bypass permissions')), 'the pane');
      write(path.join(F.root, 'docs/devteam/run', 'wait-since'), `${Date.now() - 90 * 60000}\n`);
      const pid = paneOf(`=${F.session}:sup-pane`);
      const dir = plantSession(path.join(F.base, 'claude'), pid);
      plantSubagent(dir, 'r1', 'running');
      const r = runR(F, ['recover', '--nudge', '--restart'], OFF);
      assert.match(r.stdout, /^NOT restarted: its agent still runs 1 background agent; recover --nudge reminds it instead/, r.stdout + r.stderr);
      assert.equal(F.claudeCalls().length, 0, 'nothing relaunched');
      // once it ends, the relaunch goes ahead
      plantSubagent(dir, 'r1', 'finished');
      const after = runR(F, ['recover', '--nudge', '--restart'], OFF);
      assert.match(after.stdout, /^restarted the supervisor on its own conversation/, `once it ended: ${after.stdout}${after.stderr}`);
      assert.ok(until(() => F.claudeCalls().length === 1), 'the stand-in claude ran');
    } finally { F.done(); }
  });
});
