// IT-1 (interactive threads): a thread session whose agent runs a stdio server, as Claude Code runs an
// MCP server (a child whose stdin and stdout are sockets, kept for the agent's whole life), sleeps as
// one without it does: idle past session_idle_minutes, by session stop, with owner_sessions off, and
// once its thread is resolved, so it never keeps a worker slot for good (review final-n F1). A child
// that is real work (a quiet process on no sockets) still keeps it live. And an agent that ends right
// after its launch reads as ended at once, not as starting for SESSION_HOLD_MAX_MS; the owner's next
// turn starts it again. Linux only (stdioServer reads /proc). Run with TMUX unset: the fixture has
// its own tmux server.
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
const alive = (pid) => fs.existsSync(`/proc/${pid}`);

test('IT-1: a session whose agent runs a stdio (MCP) server sleeps when idle, stopped, switched off or closed; real work keeps it; a crash at launch is not "starting"', { skip: !hasTmux || process.platform !== 'linux', timeout: 400000 }, async (t) => {
  const F = threadsFixture('it1-mcp');
  t.after(() => { try { spawnSync('tmux', ['kill-server'], { env: F.env({}) }); } catch {} F.done(); });
  const bin = path.join(F.base, 'bin');
  const keys = path.join(F.base, 'keys.txt');
  const args = path.join(F.base, 'args.txt');
  // each start of the stand-in starts one stdio server on node's pipes (socket pairs on Linux), as
  // Claude Code starts an MCP server, and appends its pid here; the server ends with its stdin
  const servers = path.join(F.base, 'servers.txt');
  // a line asking it to "run real work" starts a quiet child on no sockets that lasts while this file is there
  const work = path.join(F.base, 'work');
  const workPid = path.join(F.base, 'work.pid');
  const server = path.join(F.base, 'server.js');
  write(server, 'process.stdin.resume();\nprocess.stdin.on(\'end\', () => process.exit(0));\nsetInterval(() => {}, 1e9);\n');
  write(path.join(bin, 'stand-in'), `#!/usr/bin/env node
const fs = require('node:fs');
const cp = require('node:child_process');
fs.appendFileSync(${JSON.stringify(args)}, JSON.stringify(process.argv.slice(2)) + '\\n');
const srv = cp.spawn(process.execPath, [${JSON.stringify(server)}], { stdio: ['pipe', 'pipe', 'ignore'] });
fs.appendFileSync(${JSON.stringify(servers)}, srv.pid + '\\n');
process.stdout.write('stand-in agent\\n> ');
process.stdin.on('data', (d) => {
  fs.appendFileSync(${JSON.stringify(keys)}, String(d));
  if (/run real work/.test(String(d))) {
    const w = cp.spawn(process.execPath, ['-e', 'const fs = require("node:fs"); setInterval(() => { if (!fs.existsSync(process.argv[1])) process.exit(0); }, 300);', ${JSON.stringify(work)}], { stdio: 'ignore' });
    fs.writeFileSync(${JSON.stringify(workPid)}, String(w.pid));
  }
  process.stdout.write('> ');
});
`);
  fs.chmodSync(path.join(bin, 'stand-in'), 0o755);
  // while the crash file is there the agent ends at once, as one that fails at its launch does
  const crash = path.join(F.base, 'crash');
  write(path.join(bin, 'claude'), `#!/bin/sh\nif [ -e ${JSON.stringify(crash)} ]; then echo 'stand-in: failed to start' >&2; exit 3; fi\nexec ${JSON.stringify(path.join(bin, 'stand-in'))} "$@"\n`);
  fs.chmodSync(path.join(bin, 'claude'), 0o755);
  const agent = path.join(bin, 'claude');
  setSettings(F, (j) => { j.owner_sessions = true; j.agent_command = agent; j.resume_command = `${agent} --continue`; j.session_max_live = 3; j.session_idle_minutes = 1; });
  const run = (a, role = {}) => F.run(F.old, a, role);
  const ok = (a, role = {}) => { const r = run(a, role); assert.equal(r.status, 0, `${a.join(' ')}: ${r.err || r.out}`); return r.out; };
  const sup = { DEVTEAM_ROLE: 'supervisor' };
  const typed = () => (fs.existsSync(keys) ? cliRead(fs.readFileSync, fs, keys, 'utf8') : '');
  const starts = () => (fs.existsSync(args) ? cliRead(fs.readFileSync, fs, args, 'utf8').split('\n').filter(Boolean).length : 0);
  const serverPids = () => (fs.existsSync(servers) ? cliRead(fs.readFileSync, fs, servers, 'utf8').split('\n').filter(Boolean).map(Number) : []);
  const state = (th) => ok(['session', 'state', '--thread', th]);
  const slots = () => JSON.parse(ok(['ready', '--json'], sup)).thread_sessions;
  const windows = () => (spawnSync('tmux', ['list-windows', '-a', '-F', '#W'], { env: F.env({}), encoding: 'utf8' }).stdout ?? '').split('\n').filter(Boolean);
  const screen = (th) => {
    const w = (spawnSync('tmux', ['list-windows', '-a', '-F', '#S:#I #W'], { env: F.env({}), encoding: 'utf8' }).stdout ?? '').split('\n').find((l) => l.endsWith(` session-${th}`));
    return w ? spawnSync('tmux', ['capture-pane', '-p', '-t', w.split(' ')[0]], { env: F.env({}), encoding: 'utf8' }).stdout ?? '' : '';
  };
  // kit-1273: a sleep keeps a session the kit typed into within the last second (its launch line, a
  // turn), so each sleep here waits until that line, the pane's run/sent/<key>.json or a claim of it,
  // is over a second old, as lastTypedMs reads it
  const typedAge = (th) => {
    const w = (spawnSync('tmux', ['list-windows', '-a', '-F', '#S:#I #W'], { env: F.env({}), encoding: 'utf8' }).stdout ?? '').split('\n').find((l) => l.endsWith(` session-${th}`));
    const key = w ? (spawnSync('tmux', ['display-message', '-p', '-t', w.split(' ')[0], '#S:#W'], { env: F.env({}), encoding: 'utf8' }).stdout ?? '').trim() : '';
    if (!key) return NaN;
    const dir = path.join(F.old, 'docs/devteam/run/sent');
    const base = `${encodeURIComponent(key)}.json`;
    let at = -Infinity;
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => n === base || n.startsWith(`${base}.claim-`)); } catch {}
    for (const n of names) { try { const x = Date.parse(JSON.parse(cliRead(fs.readFileSync, fs, path.join(dir, n), 'utf8')).at); if (x > at) at = x; } catch {} }
    return Date.now() - at;
  };
  const settled = (th) => assert.ok(until(() => typedAge(th) > 1000), `the kit's last line into it over a second old: ${typedAge(th)} ms`);
  // a live start: its agent up with its stdio server, which really sits on sockets, and the stand-in
  // back at its prompt after every line typed so far
  const upWithServer = (n) => {
    assert.ok(until(() => starts() >= n && serverPids().length >= n, 30000), `start ${n}: ${starts()} starts`);
    const pid = serverPids()[n - 1];
    assert.ok(until(() => alive(pid)), 'its server runs');
    for (const fd of [0, 1]) assert.match(fs.readlinkSync(`/proc/${pid}/fd/${fd}`), /^socket:/, `the server's fd ${fd} is a socket`);
    return pid;
  };

  let T;
  await t.test('an agent that ends right after its launch reads as ended at once, not as starting, and holds no slot', () => {
    write(crash, '');
    const out = ok(['thread', 'new', '--title', 'Purple button', '--', 'make the buy button purple']).split('\n');
    T = out[0];
    assert.match(out.slice(1).join('\n'), /held for this thread's agent: it is starting/);
    // well inside SESSION_HOLD_MAX_MS (2 min): its window is still there, its agent gone
    assert.ok(until(() => state(T) === 'asleep', 15000), `state: ${state(T)}`);
    assert.ok(windows().includes(`session-${T}`), 'its window stays, at a shell');
    assert.equal(slots(), 0, 'no worker slot');
    assert.equal(starts(), 0);
  });

  await t.test('the owner\'s next turn starts it again, and the held turns are typed in order', () => {
    fs.rmSync(crash, { force: true });
    ok(['thread', 'say', T, 'and the hover colour']);
    upWithServer(1);
    assert.ok(until(() => /and the hover colour/.test(typed()), 60000), `typed: ${typed()}`);
    const k = typed();
    assert.ok(k.indexOf('make the buy button purple') < k.indexOf('and the hover colour'), k);
    assert.equal(state(T), 'live');
  });

  await t.test('session stop puts it to sleep though its agent runs a stdio server', () => {
    const pid = serverPids()[0];
    settled(T);
    assert.match(ok(['session', 'stop', '--thread', T], sup), /asleep/);
    assert.equal(state(T), 'asleep');
    assert.equal(slots(), 0, 'its slot freed');
    assert.ok(until(() => !alive(pid)), 'its server ended with it');
  });

  await t.test('with owner_sessions off the tick puts it to sleep', () => {
    assert.match(ok(['session', 'resume', '--thread', T], sup), /^resumed session-/);
    upWithServer(2);
    assert.ok(until(() => /^> ?$/m.test(screen(T))), 'at its prompt');
    setSettings(F, (j) => { j.owner_sessions = false; });
    settled(T);
    run(['accounts-tick'], sup);
    assert.equal(state(T), 'asleep');
    assert.equal(slots(), 0);
    setSettings(F, (j) => { j.owner_sessions = true; });
  });

  await t.test('real work of its own (a quiet child on no sockets) keeps it live beside its server', () => {
    assert.match(ok(['session', 'resume', '--thread', T], sup), /^resumed session-/);
    upWithServer(3);
    write(work, '');
    ok(['thread', 'say', T, 'run real work, please']);
    assert.ok(until(() => fs.existsSync(workPid) && alive(Number(cliRead(fs.readFileSync, fs, workPid, 'utf8'))), 60000), `the work started; typed: ${typed()}`);
    assert.match(ok(['session', 'stop', '--thread', T], sup), /is not idle .*: kept/);
    assert.equal(state(T), 'live');
    assert.equal(slots(), 1, 'at work, it holds its slot');
    fs.rmSync(work, { force: true });
    assert.ok(until(() => !alive(Number(cliRead(fs.readFileSync, fs, workPid, 'utf8')))), 'the work ended');
  });

  await t.test('idle past session_idle_minutes, the tick puts it to sleep', () => {
    // one minute quiet (window activity and the last typed line), then the tick
    assert.ok(until(() => { run(['accounts-tick'], sup); return state(T) === 'asleep'; }, 150000), `state: ${state(T)}`);
    assert.equal(slots(), 0);
  });

  await t.test('resolving its thread closes its window', () => {
    assert.match(ok(['session', 'resume', '--thread', T], sup), /^resumed session-/);
    upWithServer(4);
    assert.ok(until(() => /^> ?$/m.test(screen(T))), 'at its prompt');
    ok(['thread', 'resolve', T]);
    settled(T);
    run(['accounts-tick'], sup);
    assert.equal(state(T), 'closed');
    assert.ok(!windows().includes(`session-${T}`), `its window is gone: ${windows().join(', ')}`);
    assert.equal(slots(), 0);
  });
});
