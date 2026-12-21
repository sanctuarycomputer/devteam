// The dashboard's watcher and the package (kit-958; kit-install@1, design kit-package-dist decision 5):
// it runs the install step once per change of main's lockfile, off its tick, backing off ten minutes
// after a failure; with main pinning layout 1 or nothing it restarts on a kit file change as today;
// with main pinning layout 2 it restarts only once .kit/current names main's pin, and once when
// current switches to it. Checks are numbered as in the ticket's spec (W1 to W6).
// Every dashboard here runs under a while loop (it exits to restart, as the box's does) in a fixture
// instance with an origin, a HOME of the fake registry's own (test/lib/fake-registry.mjs: a loopback
// registry and a fake npm first on PATH), its hub and ports in this file's block, every DEVTEAM_* of
// the shell gone (test/lib/kit.mjs), and DEVTEAM_TEST_KIT_WATCH_CLOCK naming a file of ms the
// watcher adds to its clock.
// Ports: +41/42 each test's hub and base (serial)
// This part: the install step off the tick (W1), and layout 2 holding a kit change for current (W4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './lib/kit-1204-watch-install.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { sleep, within, L1, L2, F1, F2, instance, verifiedInstall, switchCurrent, current, kitAs, hello, dashboard, alive, ci } = await setup();

test('W1 main\'s lockfile changing to another version runs the install step once, off the dashboard\'s tick and outliving a restart', { timeout: 240000 }, async () => {
  const t = await instance('w1');
  const d = await dashboard(t);
  await sleep(1000);
  // .kit's lock held: the step the watcher starts waits in it, and the dashboard must not
  fs.mkdirSync(path.join(t.kitTree, '.lock'), { recursive: true });
  t.pinTo(L1);
  await within(() => t.reg.calls().some((c) => c.argv[0] === '--version'), 'W1 the install step started for main\'s new pin');
  // detached: the install is in a process group of its own, so a pane's respawn-pane -k, which ends the
  // dashboard's group, leaves it (Linux /proc: field 5 of stat is the group)
  const group = (pid) => Number(cliRead(fs.readFileSync, fs, `/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ')[2]);
  const installs = fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x)).filter((pid) => { try { return fs.readlinkSync(`/proc/${pid}/cwd`) === fs.realpathSync(t.root) && cliRead(fs.readFileSync, fs, `/proc/${pid}/cmdline`, 'utf8').includes('package\0install'); } catch { return false; } });
  assert.equal(installs.length, 1, 'W1 one install process');
  assert.notEqual(group(installs[0]), group(d.starts()[0].pid), 'W1 the install runs in a process group of its own');
  for (let i = 0; i < 5; i++) {
    const at = Date.now();
    assert.ok((await hello(d.port, 2000))?.kit, 'W1 the dashboard answers while the install waits');
    assert.ok(Date.now() - at < 2000, 'W1 within 2 s');
    await sleep(300);
  }
  // a kit change while the install still waits: the restart neither waits for it nor ends it
  const first = d.starts()[0].pid;
  kitAs(t, 'B');
  await within(() => d.starts().some((s) => s.line.includes('started (kit B)')), 'W1 restarted while the install waits', 15000);
  assert.equal(alive(first), false, 'W1 the old process is gone');
  assert.equal(current(t), null, 'W1 the install is still waiting');
  fs.rmdirSync(path.join(t.kitTree, '.lock'));
  await within(() => current(t) === F1, 'W1 the install outlived the restart and switched current to main\'s pin');
  await sleep(3000);
  assert.equal(ci(t), 1, 'W1 npm ci ran once for the change');
  assert.equal(d.count(/kit watch: installing /), 1, 'W1 one install started for the one change, the new process none');
});

test('W4 with main pinning layout 2, a kit file change waits until .kit/current names main\'s pin, saying why once', { timeout: 240000 }, async () => {
  const t = await instance('w4', { pin: L2 });
  switchCurrent(t, verifiedInstall(t, L1));
  const d = await dashboard(t);
  const first = d.starts()[0].pid;
  kitAs(t, 'B');
  await sleep(3000);
  assert.equal(d.count(/restarting: /), 0, 'W4 held: no restart while current names another folder');
  assert.ok(alive(first) && (await hello(d.port)), 'W4 the first dashboard still serves');
  assert.equal(d.count(new RegExp(`waiting for docs/devteam/\\.kit/current to name main's pin ${F2.replace(/\./g, '\\.')}`)), 1, 'W4 why, said once');
  switchCurrent(t, verifiedInstall(t, L2));
  await within(() => d.starts().some((s) => s.line.includes('started (kit B)')), 'W4 restarted once current names main\'s pin');
  await sleep(3000);
  assert.equal(d.count(/restarting: /), 1, 'W4 one restart');
  assert.equal(d.starts().length, 2, 'W4 two starts in all');
});
