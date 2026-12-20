// IT-1 (interactive threads): how a thread's session starts, and when it may not (final review B).
// A start is marked for as long as it runs, worktree_setup included, so a turn meanwhile is held and
// never starts a second one, however slow the setup; a setup that fails is said in the thread (the
// command still exits 0, its turn written) and the next start sets it up again and starts it afresh;
// a harness other than Claude Code is never resumed with the kit's default `claude --continue`; with
// the machine's memory at its ceiling the turn waits, said in the thread, and the tick starts the
// session once there is room; and an asleep session whose window died unslept is still bounded by
// the 7 days, counted from its thread's last turn. Run with TMUX unset: the fixture has its own tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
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
const setSettings = (F, fn) => {
  editSettings(F.old, fn);
  F.g(['add', 'docs/devteam/project/settings.md'], F.old);
  F.g(['commit', '-qm', 'settings'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
};
const until = (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v || Date.now() > end) return v; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200); } };
const DAY = 86400000;

test('IT-1: a session\'s start: marked through a slow setup, a failed setup said and run again, no `claude --continue` for another harness, a turn that waits for memory', { skip: !hasTmux, timeout: 240000 }, async (t) => {
  const F = threadsFixture('it1-start');
  t.after(() => { try { spawnSync('tmux', ['kill-server'], { env: F.env({}) }); } catch {} F.done(); });
  // a stand-in agent that is not Claude Code (its name is not claude): it logs its arguments and what
  // it is sent, and draws its input mark again after each line
  const bin = path.join(F.base, 'bin');
  const keys = path.join(F.base, 'keys.txt');
  const args = path.join(F.base, 'args.txt');
  const agent = path.join(bin, 'other-agent');
  write(agent, `#!/usr/bin/env node\nconst fs = require('node:fs');\nfs.appendFileSync(${JSON.stringify(args)}, JSON.stringify(process.argv.slice(2)) + '\\n');\nprocess.stdout.write('another agent\\n> ');\nprocess.stdin.on('data', (d) => { fs.appendFileSync(${JSON.stringify(keys)}, String(d)); process.stdout.write('> '); });\n`);
  fs.chmodSync(agent, 0o755);
  const gate = path.join(F.base, 'setup-gate');
  // resume_command left at the kit's default (Claude Code's)
  setSettings(F, (j) => { j.owner_sessions = true; j.agent_command = agent; delete j.resume_command; j.session_max_live = 3; j.worktree_setup = `while [ ! -e ${JSON.stringify(gate)} ]; do sleep 0.2; done`; });
  const run = (a, role = {}) => F.run(F.old, a, role);
  const ok = (a, role = {}) => { const r = run(a, role); assert.equal(r.status, 0, `${a.join(' ')}: ${r.err || r.out}`); return r.out; };
  const sup = { DEVTEAM_ROLE: 'supervisor' };
  const lines = () => fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const acts = () => lines().filter((l) => l.type === 'act' && l.class === 'worker-slots').map((l) => l.what);
  const turnsOf = (th) => lines().filter((l) => l.type === 'turn' && l.thread === th);
  const typed = () => (fs.existsSync(keys) ? cliRead(fs.readFileSync, fs, keys, 'utf8') : '');
  const startDir = path.join(F.old, 'docs/devteam/run/session-start');

  await t.test('a slow worktree_setup: the start is marked throughout, and a turn meanwhile is held at once, never a second start', async () => {
    const first = spawn(process.execPath, [path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'thread', 'new', '--title', 'Slow setup', '--', 'first words'], { cwd: F.old, env: F.env({}), stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    first.stdout.on('data', (d) => { said += d; });
    const exited = new Promise((r) => first.on('exit', r));
    const marker = until(() => (fs.existsSync(startDir) ? fs.readdirSync(startDir).find((f) => /^session-t-.*\.json$/.test(f)) : null), 60000);
    assert.ok(marker, 'the start is marked while its setup runs');
    const T = marker.replace(/^session-/, '').replace(/\.json$/, '');
    // past the launch lock's 10 s stale bound, as a slow setup is: the mark still holds
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 11000);
    const at = Date.now();
    const second = ok(['thread', 'say', T, 'second words']);
    assert.ok(Date.now() - at < 8000, `the second turn waited ${Date.now() - at} ms on the first start`);
    assert.match(second, /held for this thread's agent: it is starting/);
    write(gate, '');
    assert.equal(await exited, 0, said);
    assert.match(said, /held for this thread's agent: it is starting/);
    assert.ok(until(() => /second words/.test(typed()), 60000), `typed: ${typed()}`);
    assert.ok(typed().indexOf('first words') < typed().indexOf('second words'), typed());
    assert.equal(acts().filter((w) => w.startsWith(`made session session-${T} in `)).length, 1, acts().join('\n'));
    assert.equal(cliRead(fs.readFileSync, fs, args, 'utf8').trim().split('\n').length, 1, 'one launch');
    assert.ok(!fs.existsSync(path.join(startDir, marker)), 'the mark goes once the start is done');
  });

  let T2;
  await t.test('a worktree_setup that fails: said in the thread, the command exits 0, and the next turn sets it up again and starts it afresh', () => {
    const okFile = path.join(F.base, 'setup-ok');
    setSettings(F, (j) => { j.worktree_setup = `test -e ${JSON.stringify(okFile)}`; });
    const r = run(['thread', 'new', '--title', 'Setup fails', '--', 'hello there']);
    assert.equal(r.status, 0, r.err);
    T2 = r.out.split('\n')[0];
    assert.match(r.out, /not delivered: this thread's agent couldn't start \(its setup failed: worktree_setup failed/);
    assert.ok(turnsOf(T2).some((u) => /^This thread's agent couldn't start: its setup failed/.test(u.text) && u.by === 'supervisor'), JSON.stringify(turnsOf(T2)));
    assert.ok(!acts().some((w) => w.includes(`session session-${T2} `)), 'never launched');
    write(okFile, '');
    assert.match(ok(['thread', 'say', T2, 'try again']), /held for this thread's agent: it is starting/);
    assert.ok(acts().some((w) => w.startsWith(`made session session-${T2} in `)), `made, not resumed: ${acts().join('\n')}`);
    assert.ok(until(() => /try again/.test(typed()), 60000), `typed: ${typed()}`);
  });

  await t.test('another harness is resumed with its own agent_command, never the default `claude --continue`', () => {
    assert.ok(until(() => /asleep/.test(run(['session', 'stop', '--thread', T2], sup).out), 30000), 'it slept');
    assert.match(ok(['session', 'resume', '--thread', T2], sup), /^resumed session-/);
    assert.ok(until(() => cliRead(fs.readFileSync, fs, args, 'utf8').trim().split('\n').length >= 3), 'started again');
    const last = JSON.parse(cliRead(fs.readFileSync, fs, args, 'utf8').trim().split('\n').pop());
    assert.ok(!last.includes('--continue') && !last.includes('--dangerously-skip-permissions'), JSON.stringify(last));
    assert.ok(!cliRead(fs.readFileSync, fs, path.join(F.old, 'docs/devteam/run/prompts', `session-${T2}.txt`), 'utf8').includes('claude --continue'));
  });

  await t.test('the machine\'s memory at its ceiling: the turn waits, said in the thread, and the tick starts the session once there is room', () => {
    const cg = path.join(F.base, 'cgroup-full');
    write(path.join(cg, 'memory.max'), '1000000\n');
    write(path.join(cg, 'memory.current'), '990000\n');
    const full = { DEVTEAM_CGROUP: cg };
    const out = ok(['thread', 'new', '--title', 'Memory', '--', 'when there is room'], full).split('\n');
    const T3 = out[0];
    assert.match(out.slice(1).join('\n'), /^waits for this thread's agent: the machine's memory is at .* ceiling; it starts once there is room/m);
    assert.ok(turnsOf(T3).some((u) => /^Your message waits: this thread's agent can't start yet \(the machine's memory/.test(u.text)), JSON.stringify(turnsOf(T3)));
    assert.equal(ok(['session', 'state', '--thread', T3]), 'closed');
    // still full: the tick leaves it waiting
    assert.doesNotMatch(run(['accounts-tick'], { ...sup, ...full }).out, /for a turn that waited/);
    assert.equal(ok(['session', 'state', '--thread', T3]), 'closed');
    assert.match(run(['accounts-tick'], sup).out, new RegExp(`started session-${T3} for a turn that waited`));
    assert.ok(until(() => /when there is room/.test(typed()), 60000), `typed: ${typed()}`);
  });
});

test('IT-1: an asleep session whose window died unslept is still bounded: its worktree goes 7 days after its thread\'s last turn', { timeout: 120000 }, (t) => {
  const F = threadsFixture('it1-bound');
  t.after(() => F.done());
  setSettings(F, (j) => { j.owner_sessions = true; });
  const T = F.hand('owner', { type: 'thread', title: 'Long ago' }, 9 * DAY);
  F.hand('owner', { type: 'turn', thread: T, text: 'make it purple' }, 8 * DAY);
  const wt = path.join(F.old, '.worktrees', `session-${T}`);
  F.g(['worktree', 'add', '-q', '-b', `session/${T}`, wt, 'origin/main'], F.old);
  F.g(['push', '-q', 'origin', `session/${T}`], F.old);
  const r = F.run(F.old, ['accounts-tick'], { DEVTEAM_ROLE: 'supervisor' });
  assert.equal(r.status, 0, r.err);
  assert.ok(!fs.existsSync(wt), `removed: ${r.out}\n${r.err}`);
  const said = fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  assert.ok(said.some((l) => l.type === 'turn' && l.thread === T && /slept for over 7 days, so its working copy was removed/.test(l.text)));
});
