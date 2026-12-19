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
// This part: W3 with nothing pinned: node --check still guards a restart (ruling d-20261204-093511174).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setup } from './lib/kit-1204-watch-install.mjs';

const { sleep, within, instance, kitAs, hello, dashboard, alive } = await setup();

test('W3 with main pinning layout 1 or nothing, a kit file change restarts as today, whatever the install did (node --check)', { timeout: 240000 }, async () => {
  const t = await instance('w3');
  const d = await dashboard(t, { DEVTEAM_KIT_WATCH_MS: '1000' });
  // node --check still guards it (in the package, where t.kf is a module, the watcher imports each module: "the kit
  // does not load: scripts/lib/…")
  const broken = t.kf.endsWith('/scripts/devteam.mjs') ? /does not parse/ : /the kit does not load/;
  const second = d.starts().at(-1).pid;
  fs.writeFileSync(t.kf, `${t.orig}\n}}}\n`);
  await within(() => broken.test(d.log()), 'W3 the broken kit named');
  await sleep(2000);
  assert.equal(d.count(broken), 1, 'W3 said once');
  assert.ok(alive(second), 'W3 a kit that does not parse is not started');
  kitAs(t, 'C');
  await within(() => d.starts().some((s) => s.line.includes('started (kit C)')), 'W3 nothing pinned: the fixed kit restarted it');
  await within(async () => (await hello(d.port))?.kit, 'W3 kit C answers');
});
