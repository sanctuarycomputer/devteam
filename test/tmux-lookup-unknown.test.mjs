// A liveness lookup that fails reads unknown, not down. Under load (a load of 80 on 12 cores, iowait
// 54%) tmux list calls timed out or failed, and the kit read the empty answer as "no responder
// window": every fleet raised responder-down with its responder running. Here a stand-in `tmux` first
// on PATH makes chosen subcommands fail, die by a signal (what a timeout is) or answer empty, and
// delegates the rest to the real tmux. A failing lookup raises no responder-down and relaunches
// nothing; a successful lookup that finds no window is still down.
// Run: node --test test/tmux-lookup-unknown.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { write } from './lib/kit.mjs';
import { NO_TMUX, SUP, fixture } from './lib/responder-session-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('U1: a lookup of the responder\'s window that fails or times out is unknown; an empty successful one is down', { skip: NO_TMUX }, async (t) => {
  const F = fixture('tmux-unknown');
  t.after(() => { F.run(F.old, ['responder', '--stop'], SUP); F.done(); });
  const A = F.agent('a');
  F.onMain({ responder_command: A.cmd });
  F.preSession();
  assert.equal(F.run(F.old, ['responder'], SUP).status, 0);
  F.ran(A);
  const real = spawnSync('sh', ['-c', 'command -v tmux'], { encoding: 'utf8' }).stdout.trim();
  const bin = path.join(F.base, 'shim-bin');
  // TMUX_SHIM="list-windows=fail,list-panes=kill": fail exits 1 with a message that is not "no such
  // session", kill dies by SIGKILL (a timeout), empty prints nothing and exits 0
  write(path.join(bin, 'tmux'), `#!/bin/sh\nfor spec in $(echo "$TMUX_SHIM" | tr ',' ' '); do\n  if [ "\${spec%%=*}" = "$1" ]; then\n    case "\${spec#*=}" in\n      fail) echo "server busy" >&2; exit 1;;\n      kill) kill -9 $$;;\n      empty) exit 0;;\n    esac\n  fi\ndone\nexec '${real}' "$@"\n`);
  fs.chmodSync(path.join(bin, 'tmux'), 0o755);
  const shim = (spec) => ({ ...SUP, PATH: `${bin}:${process.env.PATH}`, TMUX_SHIM: spec });
  const down = (spec) => JSON.parse(F.ok(F.old, ['metrics', '--json'], shim(spec))).findings.find((f) => f.kind === 'responder-down');
  assert.equal(down(''), undefined, 'control: the responder is up and nothing fails');
  await t.test('U1a: list-windows fails: unknown, no responder-down', () => assert.equal(down('list-windows=fail'), undefined));
  await t.test('U1b: list-windows times out (killed): unknown, no responder-down', () => assert.equal(down('list-windows=kill'), undefined));
  await t.test('U1c: has-session times out: unknown, no responder-down, and a start refuses rather than read it as no session', () => {
    assert.equal(down('has-session=kill'), undefined);
    // read as absent, the start would make a session (and fail on the one there); unknown says so and stops
    const r = F.run(F.old, ['responder', '--resume'], shim('has-session=kill'));
    assert.notEqual(r.status, 0);
    assert.match(r.err, /tmux did not answer about/);
    assert.equal(F.windows().filter((w) => w === 'responder').length, 1);
  });
  await t.test('U1d: list-panes fails or times out: unknown, no responder-down', () => {
    assert.equal(down('list-panes=fail'), undefined);
    assert.equal(down('list-panes=kill'), undefined);
  });
  await t.test('U1e: a successful list that has no responder window is down', () => {
    assert.equal(down('list-windows=empty')?.severity, 'medium');
  });
  await t.test('U1f: a tick with a failing lookup relaunches nothing and starts no second window', () => {
    const r = F.run(F.old, ['accounts-tick'], { ...shim('list-windows=fail'), DEVTEAM_CSWAP: 'off' });
    assert.equal(r.status, 0, r.err);
    assert.doesNotMatch(r.out, /relaunched/, r.out);
    assert.equal(F.windows().filter((w) => w === 'responder').length, 1, 'one responder window');
  });
  await t.test('U1g: responder --resume with a failing lookup refuses, and leaves the window alone', () => {
    const r = F.run(F.old, ['responder', '--resume'], shim('list-windows=fail'));
    assert.notEqual(r.status, 0);
    assert.match(r.err, /tmux did not answer/);
    assert.equal(F.windows().filter((w) => w === 'responder').length, 1);
  });
  await t.test('U1i: responder --resume while the pane list fails or times out never kills the live responder', () => {
    const id = () => F.tmux(['list-windows', '-t', `=${F.session}`, '-F', '#{window_id} #W']).stdout.split('\n').find((l) => l.endsWith(' responder'));
    const before = id();
    assert.ok(before, 'the responder window is there');
    for (const spec of ['list-panes=fail', 'list-panes=kill']) {
      const r = F.run(F.old, ['responder', '--resume'], shim(spec));
      assert.notEqual(r.status, 0, `${spec}: ${r.out}`);
      assert.match(r.err, /tmux did not answer about the pane/, spec);
      assert.equal(id(), before, `${spec}: the same window, not a new one`);
    }
  });
  await t.test('U1h: an owner\'s turn while the lookup fails goes to the supervisor, never to a pane nobody could find', () => {
    const owner = { PATH: `${bin}:${process.env.PATH}`, TMUX_SHIM: 'list-windows=fail' };
    const r = F.run(F.old, ['thread', 'new', '--title', 'Header colour', '--', 'Make the header darker.'], owner);
    assert.equal(r.status, 0, r.err);
    const turn = JSON.parse(F.ok(F.old, ['log', '--json', '--type', 'turn', '--tail', '1'], SUP))[0] ?? null;
    assert.equal(turn?.routed_to, 'supervisor', JSON.stringify(turn));
  });
});

test('U2: a failing pane list is "unknown" for the supervisor pane and the dashboard port, never down', { skip: NO_TMUX }, async () => {
  const src = cliRead(fs.readFileSync, fs, path.join(fixtureKit(), 'scripts', 'devteam.mjs'), 'utf8');
  assert.match(src, /if \(!asked\.ok\) return asked\.none \? null : undefined; \/\/ undefined: tmux did not answer/, 'supervisorPaneIn says undefined (unknown) when its list fails, null (no pane) only when tmux says there is no server');
  assert.match(src, /return pane === undefined \? null : false/, 'supervisorRunningNow says null (unknown) then');
  assert.match(src, /e\?\.name === 'TimeoutError'[^\n]*'slow' : 'DOWN'/, 'a port that does not answer in time is slow, not DOWN');
});

function fixtureKit() { return path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'docs', 'devteam'); }
