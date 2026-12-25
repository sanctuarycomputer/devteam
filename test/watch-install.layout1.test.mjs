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
// This part: W3 with layout 1 pinned and its install failed, on a dashboard of its own (ruling d-20261204-073718870).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './lib/kit-1204-watch-install.mjs';

const { sleep, within, L1, instance, verifiedInstall, switchCurrent, kitAs, dashboard } = await setup();

test('W3 with main pinning layout 1 or nothing, a kit file change restarts as today, whatever the install did (layout 1, the install failed)', { timeout: 240000 }, async () => {
  const t = await instance('w3');
  const d = await dashboard(t, { DEVTEAM_KIT_WATCH_MS: '1000' });
  // the new process reads main's pin on its first tick and takes it as its start: pin after that
  await sleep(2500);
  // layout 1 pinned, its install failed; a current that switches under layout 1 restarts nothing
  await t.reg.fail('unreachable');
  t.pinTo(L1);
  await within(() => /kit watch: package install failed/.test(d.log()), 'W3 the install failed');
  switchCurrent(t, verifiedInstall(t, L1));
  await sleep(5000);
  assert.equal(d.count(/restarting: /), 0, 'W3 layout 1: a current switch restarts nothing');
  kitAs(t, 'D');
  await within(() => d.starts().some((s) => s.line.includes('started (kit D)')), 'W3 layout 1, install failed: the kit file change restarted it');
  assert.equal(d.count(/restarting: /), 1, 'W3 four restarts, one per settled kit change');
});
