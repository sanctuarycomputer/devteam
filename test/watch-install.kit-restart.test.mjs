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
// This part: W3 with nothing pinned: a kit change restarts, waits for a settled kit, and node --check guards it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setup } from './lib/kit-1204-watch-install.mjs';

const { sleep, within, instance, kitAs, hello, dashboard, alive } = await setup();

test('W3 with main pinning layout 1 or nothing, a kit file change restarts as today, whatever the install did (nothing pinned)', { timeout: 240000 }, async () => {
  const t = await instance('w3');
  // polls a second apart, so the kit rewritten every 50 ms never reads the same twice running even on a slow machine
  const d = await dashboard(t, { DEVTEAM_KIT_WATCH_MS: '1000' });
  const first = d.starts()[0].pid;
  // nothing pinned: a kit file change restarts it
  kitAs(t, 'B');
  await within(() => d.starts().some((s) => s.line.includes('started (kit B)')), 'W3 nothing pinned: the kit file change restarted it');
  assert.equal(alive(first), false, 'W3 the old process is gone');
  await within(async () => (await hello(d.port))?.kit, 'W3 kit B answers');
  // a kit that keeps changing (a sync still writing) is waited for: two equal polls first
  const before = d.count(/restarting: /);
  const churnEnd = Date.now() + 4000;
  for (let i = 0; Date.now() < churnEnd; i++) { fs.writeFileSync(t.dt, `${t.orig}\n// churn ${i}\n`); await sleep(50); }
  assert.equal(d.count(/restarting: /), before, 'W3 no restart while the kit keeps changing');
  await within(() => d.count(/restarting: /) === before + 1 && d.starts().length === 3, 'W3 the kit, settled, restarted it once');
  await within(async () => (await hello(d.port))?.kit, 'W3 the settled kit answers');
  // node --check still guards it
  const second = d.starts().at(-1).pid;
  fs.writeFileSync(t.dt, `${t.orig}\n}}}\n`);
  await within(() => /does not parse/.test(d.log()), 'W3 the broken kit named');
  await sleep(2000);
  assert.equal(d.count(/does not parse/), 1, 'W3 said once');
  assert.ok(alive(second), 'W3 a kit that does not parse is not started');
  kitAs(t, 'C');
  await within(() => d.starts().some((s) => s.line.includes('started (kit C)')), 'W3 nothing pinned: the fixed kit restarted it');
  await within(async () => (await hello(d.port))?.kit, 'W3 kit C answers');
});
