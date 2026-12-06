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
// This part: a failed install's ten-minute backoff (W2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './lib/kit-1204-watch-install.mjs';

const { sleep, within, L1, L2, F2, instance, current, dashboard, ci } = await setup();

test('W2 after a failed install the watcher waits at least ten minutes (its clock) before trying that version again; another version goes at once', { timeout: 240000 }, async () => {
  const t = await instance('w2');
  const d = await dashboard(t, { DEVTEAM_DASHBOARD_RESTART: 'off' });
  await sleep(1000);
  await t.reg.fail('unreachable');
  t.pinTo(L1);
  await within(() => /kit watch: package install failed/.test(d.log()), 'W2 the failed install said');
  assert.equal(ci(t), 1, 'W2 one try');
  await sleep(3000);
  assert.equal(ci(t), 1, 'W2 not tried again while the clock stands');
  t.setClock(590000);
  await sleep(3000);
  assert.equal(ci(t), 1, 'W2 not tried again at 9 min 50 s');
  // main moves to another version, the clock back where it was: no wait for it
  t.setClock(0);
  t.pinTo(L2);
  await within(() => ci(t) === 2, 'W2 the new version tried at once', 5000);
  await t.reg.fail(null);
  await sleep(3000);
  assert.equal(ci(t), 2, 'W2 the new version\'s failure waits too');
  t.setClock(620000);
  await within(() => current(t) === F2, 'W2 tried again after ten minutes, and installed');
  assert.equal(ci(t), 3, 'W2 three tries in all; the old version never again');
});
