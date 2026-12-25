// IT-1 (interactive threads): an owner thread's own agent session. With owner_sessions on, the owner's
// turn in a thread no earlier rule takes routes to the thread's session (routing rule 3, artifact notes
// included), which the turn starts: a tmux window session-<t>, its worktree .worktrees/session-<t> on
// branch session/<t>, DEVTEAM_ROLE=session and DEVTEAM_THREAD typed in, the agent started with the
// orientation prompt (process/thread.md, prompt thread --thread) and, on Claude Code, the session's
// deny rules on top of worker_denied_commands. A turn for a session that is starting or at work is
// held, and the owner's next turn releases it. session stop puts it to sleep (asleep), session resume
// wakes it with resume_command, the live cap holds one more only while every live one is mid-task,
// and with owner_sessions off the tick puts every live one to sleep. The three settings validate.
// Run with TMUX unset: the fixture has its own tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { threadsFixture, hasTmux, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const editSettings = (dir, fn) => {
  const f = path.join(dir, 'docs/devteam/project/settings.md');
  const txt = cliRead(fs.readFileSync, fs, f, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const j = JSON.parse(m[1]);
  fn(j);
  fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
};
// settings are read as main has them: each edit committed and pushed, as the settings chore lands one
const setSettings = (F, fn) => {
  editSettings(F.old, fn);
  F.g(['add', 'docs/devteam/project/settings.md'], F.old);
  F.g(['commit', '-qm', 'settings'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
};
const until = (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v || Date.now() > end) return v; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200); } };

test('IT-1: a thread\'s own session: started by the owner\'s turn, held while it starts, released by the next turn, asleep, resumed, capped', { skip: !hasTmux, timeout: 240000 }, async (t) => {
  const F = threadsFixture('it1-sessions');
  t.after(() => { try { spawnSync('tmux', ['kill-server'], { env: F.env({}) }); } catch {} F.done(); });
  // a stand-in agent named claude: it draws a line and logs what it is sent, and its arguments, so
  // the test reads the policy file it was started with
  const bin = path.join(F.base, 'bin');
  const keys = path.join(F.base, 'keys.txt');
  const args = path.join(F.base, 'args.txt');
  // while the busy file is there, the stand-in prints every half second: at work, as the silence rule
  // reads it, however slow the machine
  const busy = path.join(F.base, 'busy');
  // It draws its input mark ("> ") again after each line it is sent and once its work is done, as an
  // agent back at its prompt does; a line asking it to "run a quiet child" starts a child process that
  // prints nothing for 8 s (the child file is there while it runs): at its prompt, yet not idle
  const child = path.join(F.base, 'child');
  write(path.join(bin, 'stand-in'), `#!/usr/bin/env node\nconst fs = require('node:fs');\nfs.appendFileSync(${JSON.stringify(args)}, JSON.stringify(process.argv.slice(2)) + '\\n');\nprocess.stdout.write('stand-in agent\\n> ');\nlet was = false;\nsetInterval(() => { if (fs.existsSync(${JSON.stringify(busy)})) { process.stdout.write('.'); was = true; } else if (was) { process.stdout.write('\\n> '); was = false; } }, 500);\nprocess.stdin.on('data', (d) => {\n  fs.appendFileSync(${JSON.stringify(keys)}, String(d));\n  if (/run a quiet child/.test(String(d))) { fs.writeFileSync(${JSON.stringify(child)}, ''); require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 8000)'], { stdio: 'ignore' }).on('exit', () => fs.rmSync(${JSON.stringify(child)}, { force: true })); }\n  process.stdout.write('> ');\n});\n`);
  fs.chmodSync(path.join(bin, 'stand-in'), 0o755);
  // what the session is started with: a shell script that, at its first start, waits (in shell
  // builtins, so the pane shows a shell) until the test makes the go file, as a slow agent's start
  // does; the pane at a shell prompt then is the session starting, never asleep
  const go = path.join(F.base, 'go');
  write(path.join(bin, 'claude'), `#!/bin/sh\nwhile [ ! -e ${JSON.stringify(go)} ]; do :; done\nexec ${JSON.stringify(path.join(bin, 'stand-in'))} "$@"\n`);
  fs.chmodSync(path.join(bin, 'claude'), 0o755);
  const PATHED = {};
  // by its absolute path, never a bare `claude`: a login shell's PATH could find a real one first
  const agent = path.join(bin, 'claude');
  setSettings(F, (j) => { j.owner_sessions = true; j.agent_command = agent; j.resume_command = `${agent} --continue`; j.session_max_live = 1; });
  const run = (a, role = {}) => F.run(F.old, a, { ...PATHED, ...role });
  const ok = (a, role = {}) => { const r = run(a, role); assert.equal(r.status, 0, `${a.join(' ')}: ${r.err || r.out}`); return r.out; };
  const sup = { DEVTEAM_ROLE: 'supervisor' };
  const acts = () => fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.type === 'act' && l.class === 'worker-slots').map((l) => l.what);
  const turnsOf = (th) => fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.type === 'turn' && l.thread === th);
  const typed = () => (fs.existsSync(keys) ? cliRead(fs.readFileSync, fs, keys, 'utf8') : '');

  await t.test('the settings validate: owner_sessions a boolean, session_idle_minutes 1 to 1440, session_max_live 1 to 10', () => {
    assert.equal(run(['validate']).status, 0, run(['validate']).err);
    setSettings(F, (j) => { j.session_max_live = 0; });
    assert.notEqual(run(['validate']).status, 0);
    setSettings(F, (j) => { j.session_max_live = 1; });
  });

  await t.test('prompt thread --thread <t> renders process/thread.md for that thread', () => {
    const p = ok(['prompt', 'thread', '--thread', 't-20261205-000000000-owner']);
    assert.match(p, /owner's\s+interactive\s+thread t-20261205-000000000-owner/);
    assert.match(p, /on branch session\/t-20261205-000000000-owner/);
    assert.match(p, /an "artifact" means a devteam artifact/);
    assert.doesNotMatch(p, /\{\{[A-Z]+\}\}/);
  });

  let T;
  await t.test('the owner\'s first turn routes to the thread\'s session and starts it, held while its agent comes up', () => {
    const out = ok(['thread', 'new', '--title', 'Purple button', '--', 'make the buy button purple']).split('\n');
    T = out[0];
    const me = `session-${T}`;
    assert.match(out.slice(1).join('\n'), new RegExp("held for this thread's agent: it is starting"));
    const turn = fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).find((l) => l.type === 'turn' && l.thread === T);
    assert.deepEqual([turn.routed_to, turn.routed_session], ['session', me]);
    assert.ok(fs.existsSync(path.join(F.old, '.worktrees', me)), 'its worktree');
    assert.equal(F.g(['-C', path.join(F.old, '.worktrees', me), 'branch', '--show-current'], F.old), `session/${T}`);
    assert.ok(acts().some((w) => w.startsWith(`made session ${me} in `)), 'one act');
    // its agent not up yet (a slow start): the session is live, starting, and a turn now is held,
    // never a second launch typed
    assert.equal(ok(['session', 'state', '--thread', T]), 'live', 'starting is live');
    assert.match(ok(['thread', 'say', T, 'and the hover colour']), /held for this thread's agent: it is starting/);
    assert.equal(acts().filter((w) => w.startsWith(`made session ${me} in `)).length, 1, 'one launch');
    write(go, '');
    // started with the session's deny rules on top of the worker's
    assert.ok(until(() => fs.existsSync(args)), 'the stand-in started');
    const policy = JSON.parse(cliRead(fs.readFileSync, fs, path.join(F.old, 'docs/devteam/run/agent', `${me}-claude.json`), 'utf8'));
    for (const rule of ['git update-ref*', 'git branch -f*', 'git push*ticket/*', 'git push*plan/*', 'git push*chore-*']) assert.ok(policy.permissions.deny.includes(`Bash(${rule})`), rule);
    assert.match(cliRead(fs.readFileSync, fs, args, 'utf8'), /--settings/);
  });

  await t.test('the timer: the held turns are typed once the session is idle, with no turn after them', () => {
    // the stand-in prints once at its start, then is quiet: SESSION_SILENCE_MS later the watcher types
    assert.ok(until(() => /and the hover colour/.test(typed()), 60000), `typed: ${typed()}`);
    const k = typed();
    assert.ok(k.indexOf('make the buy button purple') < k.indexOf('and the hover colour'), k);
  });

  await t.test('IT-S2: its first reply after a turn that started it is measured cold', () => {
    ok(['thread', 'reply', T, 'On it: the buy button goes purple.'], { DEVTEAM_ROLE: 'session', DEVTEAM_THREAD: T });
    const lat = JSON.parse(ok(['metrics', '--json'], sup)).latency;
    assert.equal(lat.thread_sessions.cold.n, 1, JSON.stringify(lat.thread_sessions));
    assert.deepEqual(lat.thread_sessions.targets, { warm: { p50: 10, p90: 30 }, cold: { p50: 30, p90: 60 } });
  });

  await t.test('the owner\'s next turn is typed after them, in order', () => {
    ok(['thread', 'say', T, 'the darker purple, please']);
    assert.ok(until(() => /the darker purple/.test(typed())), `typed: ${typed()}`);
    const k = typed();
    assert.ok(k.indexOf('make the buy button purple') < k.indexOf('the darker purple'), k);
    assert.match(k, new RegExp(`\\[devteam thread ${T} turn u-[0-9a-z-]+ from owner`));
  });

  await t.test('the cap: one live (session_max_live 1), one more while it is at work, then the hard ceiling', () => {
    // every live session at work, explicitly
    write(busy, '');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500);
    const T2 = ok(['thread', 'new', '--title', 'Footer', '--', 'and the footer?']).split('\n')[0];
    assert.equal(ok(['session', 'state', '--thread', T2]), 'live', 'one past the cap while the first is mid-task');
    // at the hard ceiling the turn waits: held, said in its thread, and on the page as waiting
    const out = ok(['thread', 'new', '--title', 'Header', '--', 'and the header?']).split('\n');
    const T3 = out[0];
    assert.match(out.slice(1).join('\n'), /^waits for this thread's agent: 2 thread sessions are live and every one is mid-task, the hard ceiling/m);
    assert.ok(turnsOf(T3).some((u) => /^Your message waits: this thread's agent can't start yet \(2 thread sessions are live/.test(u.text)), JSON.stringify(turnsOf(T3)));
    assert.equal(ok(['session', 'state', '--thread', T3]), 'closed', 'not started');
    // each live one holds a worker slot
    assert.equal(JSON.parse(ok(['ready', '--json'], sup)).thread_sessions, 2);
    assert.match(ok(['ready'], sup), /active workers: 2\/.*\(2 live thread sessions among them\)/);
    // once one is idle at its prompt, the tick puts it to sleep and starts the session that waited,
    // whose watcher types the turn
    fs.rmSync(busy, { force: true });
    assert.ok(until(() => /started session-.* for a turn that waited/.test(run(['accounts-tick'], sup).out), 60000), 'the tick started it');
    assert.ok(until(() => /and the header\?/.test(typed()), 60000), `typed: ${typed()}`);
    assert.equal(ok(['session', 'state', '--thread', T3]), 'live');
    setSettings(F, (j) => { j.session_max_live = 3; });
  });

  await t.test('session stop puts it to sleep, its worktree kept; session resume wakes it with resume_command', () => {
    // the tick may have put it to sleep for the turn that waited
    assert.match(ok(['session', 'stop', '--thread', T], sup), /asleep|is not live/);
    assert.equal(ok(['session', 'state', '--thread', T]), 'asleep');
    assert.ok(acts().some((w) => w.startsWith(`slept session session-${T}: `)));
    assert.match(ok(['session', 'resume', '--thread', T], sup), /^resumed session-/);
    assert.ok(until(() => /--continue/.test(cliRead(fs.readFileSync, fs, args, 'utf8'))), 'resumed with resume_command');
  });

  await t.test('a session running something of its own is never put to sleep, though it sits at its prompt', () => {
    ok(['thread', 'say', T, 'run a quiet child, please']);
    assert.ok(until(() => fs.existsSync(child), 60000), `the child started; typed: ${typed()}`);
    assert.match(ok(['session', 'stop', '--thread', T], sup), /is not idle .*: kept/);
    assert.equal(ok(['session', 'state', '--thread', T]), 'live');
    assert.ok(until(() => !fs.existsSync(child), 30000), 'the child ended');
  });

  await t.test('a worker can\'t run it; with owner_sessions off the tick puts every live one to sleep', () => {
    assert.match(run(['session', 'stop', '--thread', T], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'web-01-x' }).err, /the supervisor's, or the owner's in their own terminal/);
    // the supervisor's role in a worktree's environment (a thread's, a ticket's) is not enough
    for (const env of [{ DEVTEAM_THREAD: T }, { DEVTEAM_ROLE: 'supervisor', DEVTEAM_TICKET: 'web-01-x' }]) assert.match(run(['session', 'stop', '--thread', T], env).err, /from home's own checkout/, JSON.stringify(env));
    setSettings(F, (j) => { j.owner_sessions = false; });
    run(['accounts-tick'], sup);
    assert.equal(ok(['session', 'state', '--thread', T]), 'asleep');
    assert.ok(acts().some((w) => w.startsWith(`slept session session-${T}: owner_sessions is off`)));
  });

  await t.test('closing the thread removes its worktree once nothing on its branch is unmerged', () => {
    const wt = path.join(F.old, '.worktrees', `session-${T}`);
    assert.ok(fs.existsSync(wt), 'asleep: kept');
    ok(['thread', 'resolve', T]);
    // judged on the worktree itself: a detached HEAD keeps it, and so does ignored work the kit didn't put there
    F.g(['-C', wt, 'checkout', '-q', '--detach'], F.old);
    run(['accounts-tick'], sup);
    assert.ok(fs.existsSync(wt), 'detached: kept');
    F.g(['-C', wt, 'checkout', '-q', `session/${T}`], F.old);
    fs.appendFileSync(path.join(F.old, '.git', 'info', 'exclude'), '\n*.local\n');
    write(path.join(wt, 'notes.local'), 'the owner\'s notes\n');
    run(['accounts-tick'], sup);
    assert.ok(fs.existsSync(path.join(wt, 'notes.local')), 'ignored work: kept');
    fs.rmSync(path.join(wt, 'notes.local'));
    run(['accounts-tick'], sup);
    assert.ok(!fs.existsSync(wt), 'removed');
    assert.ok(acts().some((w) => w === `removed worktree .worktrees/session-${T}: its thread is closed and everything on its branch is on main`), acts().join('\n'));
  });
});
