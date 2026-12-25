import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, until, write } from './lib/kit.mjs';
import { machine, nowhere, tmp, tmuxSh } from './lib/operator-threads-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

// A machine's start here reads main from its project's own origin, on this disk (machine's project). git
// may use no other transport, so a start that reaches for the network is refused at once, never waited
// for: in a one-commit checkout, as CI's is, that read fetches all of main's history (kit-1802).
process.env.GIT_ALLOW_PROTOCOL = 'file';

// The start must never fail open. tmux prints a tab as "_" under a C locale (LANG unset is one), and a
// reader that split its lines on tabs then saw no operator and started another on every press.
test('start-once holds under a C locale, with the window renamed, and when tmux gives no answer (part 1 of 2: under a C locale)', { skip: !hasTmux }, async () => {
  const C = { LANG: 'C', LC_ALL: 'C' };
  const calls = (M) => (fs.existsSync(path.join(M.dir, '.claude-calls')) ? cliRead(fs.readFileSync, fs, path.join(M.dir, '.claude-calls'), 'utf8').trim().split('\n').filter(Boolean) : []);
  const windows = (M) => (tmuxSh(['list-windows', '-t', `=${M.session}`, '-F', '#W']).stdout ?? '').split('\n').filter(Boolean);
  const panes = (M) => (tmuxSh(['list-panes', '-s', '-t', `=${M.session}`, '-F', '#{pane_id}']).stdout ?? '').split('\n').filter(Boolean);
  // under LANG=C, every way of asking
  const M = machine({ project: true });
  try {
    assert.equal(spawnSync('tmux', ['list-panes', '-a', '-F', 'a\tb'], { encoding: 'utf8', env: { ...M.env, ...C } }).stdout.trim().split('\n')[0], 'a_b', 'this tmux, under this locale, does rewrite a tab (else the case below proves nothing)');
    assert.match(M.ok(['start'], C), /^started fresh/);
    await until(() => calls(M).length === 1, 'the operator\'s agent');
    const st = JSON.parse(M.ok(['status', '--json'], C));
    assert.notEqual(st.state, 'missing', 'the operator is seen');
    assert.equal(st.can_start, false);
    assert.match(st.pane, /^%\d+$/);
    for (let i = 0; i < 3; i++) assert.match(M.ok(['start'], C), /^already running/);
    assert.match(M.ok(['new', 'are you there?'], C).split('\n')[1], /^recorded; /);
    await Promise.all(Array.from({ length: 4 }, () => new Promise((r) => spawn(process.execPath, [M.kit, 'operator-thread', 'start'], { cwd: nowhere, env: { ...M.env, ...C }, stdio: 'ignore' }).on('close', r))));
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(calls(M).length, 1, 'one agent, however often it was asked');
    assert.deepEqual([windows(M), panes(M).length], [['operator'], 1], 'in one window, one pane');
  } finally { tmuxSh(['kill-session', '-t', `=${M.session}`]); }

});

test('start-once holds under a C locale, with the window renamed, and when tmux gives no answer (part 2 of 2: the window renamed, the noted pane moved, and when tmux gives no answer)', { skip: !hasTmux }, async () => {
  const C = { LANG: 'C', LC_ALL: 'C' };
  const calls = (M) => (fs.existsSync(path.join(M.dir, '.claude-calls')) ? cliRead(fs.readFileSync, fs, path.join(M.dir, '.claude-calls'), 'utf8').trim().split('\n').filter(Boolean) : []);
  const windows = (M) => (tmuxSh(['list-windows', '-t', `=${M.session}`, '-F', '#W']).stdout ?? '').split('\n').filter(Boolean);
  const panes = (M) => (tmuxSh(['list-panes', '-s', '-t', `=${M.session}`, '-F', '#{pane_id}']).stdout ?? '').split('\n').filter(Boolean);
  // the window renamed: the session is the operator's, whatever its window is called
  const R = machine({ project: true });
  try {
    assert.match(R.ok(['start']), /^started fresh/);
    await until(() => calls(R).length === 1, 'the operator\'s agent');
    const [pane] = panes(R);
    tmuxSh(['rename-window', '-t', pane, 'my notes']);
    assert.equal(JSON.parse(R.ok(['status', '--json'])).pane, pane, 'still found');
    assert.match(R.ok(['start']), /^already running/);
    R.ok(['new', 'still you?']);
    // with the start's note gone too, the mark on the pane says it; with neither, an agent in the
    // operator's own session is the operator
    fs.rmSync(path.join(R.dir, 'operator-start.json'));
    assert.match(R.ok(['start']), /^already running/, 'by the mark on its pane');
    tmuxSh(['set-option', '-p', '-u', '-t', pane, '@devteam_operator']);
    assert.match(R.ok(['start']), /^already running/, 'by being the agent in the operator\'s session');
    assert.equal(JSON.parse(R.ok(['status', '--json'])).can_start, false);
    assert.equal(calls(R).length, 1);
    assert.deepEqual([windows(R), panes(R).length], [['my notes'], 1], 'no second window, no second agent');
    // a shell someone opened beside it changes nothing: the agent is still the operator
    tmuxSh(['new-window', '-d', '-t', `=${R.session}:`, '-n', 'operator']);
    assert.match(R.ok(['start']), /^already running/);
    assert.equal(JSON.parse(R.ok(['status', '--json'])).pane, pane, 'the agent, not the shell that took its name');
    assert.equal(calls(R).length, 1);
  } finally { tmuxSh(['kill-session', '-t', `=${R.session}`]); }

  // the noted pane, alive in another session (its window was moved): running, and nothing new is opened
  const V = machine({ project: true });
  try {
    assert.match(V.ok(['start']), /^started fresh/);
    await until(() => calls(V).length === 1, 'the operator\'s agent');
    const [pane] = panes(V);
    tmuxSh(['new-window', '-d', '-t', `=${V.session}:`, '-n', 'spare']);
    tmuxSh(['move-window', '-s', pane, '-t', '=keep:']);
    assert.deepEqual(windows(V), ['spare']);
    assert.match(V.ok(['start']), /^already running/, 'the pane it noted is alive');
    assert.equal(JSON.parse(V.ok(['status', '--json'])).pane, pane);
    assert.equal(calls(V).length, 1);
    tmuxSh(['kill-pane', '-t', pane]);
  } finally { tmuxSh(['kill-session', '-t', `=${V.session}`]); }

  // a tmux that answers nothing it can read (an error of its own, a line in another shape): never
  // "no operator", so nothing is started, and nothing typed
  const U = machine({ project: true });
  for (const [what, script] of [
    ['an error', `#!/bin/sh\ncase "$1" in -V) echo tmux 3.4 ;; *) echo 'lost server' >&2; exit 1 ;; esac\n`],
    ['a timeout\'s empty answer', `#!/bin/sh\ncase "$1" in -V) echo tmux 3.4 ;; *) exit 143 ;; esac\n`],
    ['lines it cannot read', `#!/bin/sh\ncase "$1" in -V) echo tmux 3.4 ;; list-panes) echo 'operator_%3_node' ;; *) exit 0 ;; esac\n`],
  ]) {
    const fake = fs.mkdtempSync(path.join(tmp, 'faketmux-'));
    write(path.join(fake, 'tmux'), script);
    fs.chmodSync(path.join(fake, 'tmux'), 0o755);
    const env = { PATH: `${fake}${path.delimiter}${U.env.PATH}` };
    const st = JSON.parse(U.ok(['status', '--json'], env));
    assert.deepEqual([st.state, st.can_start], ['no-answer', false], what);
    const r = U.run(['start'], env);
    assert.equal(r.status, 1, what);
    assert.match(r.stdout, /^NOT started \(tmux did not say whether an operator is running/, what);
    assert.match(U.ok(['new', 'hello?'], env).split('\n')[1], /^recorded; tmux did not say what the operator is at, so nothing was typed or started/, what);
  }
  assert.notEqual(tmuxSh(['has-session', '-t', `=${U.session}`]).status, 0, 'no session was made');
  // and tmux saying plainly that there is no such session is still "missing": a start may go ahead
  assert.deepEqual(JSON.parse(U.ok(['status', '--json'])).state, 'missing');
});
