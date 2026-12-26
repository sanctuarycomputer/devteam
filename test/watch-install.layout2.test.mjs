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
// This part: with layout 2, current switching to main's pin restarts once (W5), and the restart names the switch
// even when it lands just after a tick read current (W5b).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { setup } from './lib/kit-1204-watch-install.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { sleep, within, L1, L2, F2, instance, verifiedInstall, switchCurrent, current, kitAs, hello, dashboard } = await setup();

test('W5 with main pinning layout 2, current switching to main\'s pin restarts the dashboard once; to another install, it holds', { timeout: 240000 }, async () => {
  const t = await instance('w5', { pin: L2 });
  switchCurrent(t, verifiedInstall(t, L1));
  const d = await dashboard(t);
  await sleep(2000);
  assert.equal(d.count(/restarting: /), 0, 'W5 nothing changed: no restart');
  // current names main's pin's folder, but its record isn't verified (integrity_ok false): hold
  const f2 = verifiedInstall(t, L2);
  const rec = path.join(t.kitTree, f2, 'verified.json');
  fs.writeFileSync(rec, cliRead(fs.readFileSync, fs, rec, 'utf8').replace('"integrity_ok": true', '"integrity_ok": false'));
  switchCurrent(t, f2);
  await sleep(3000);
  assert.equal(d.count(/restarting: /), 0, 'W5 current names main\'s pin unverified: no restart');
  assert.equal(d.count(new RegExp(`it names ${F2.replace(/\./g, '\\.')}, unverified`)), 1, 'W5 unverified: why, said once');
  // the same folder, verified, but its record and pair say layout 1: hold
  assert.equal(verifiedInstall(t, L2, { layout: 1 }), f2);
  await sleep(3000);
  assert.equal(d.count(/restarting: /), 0, 'W5 current names main\'s pin with a layout-1 record: no restart');
  assert.equal(d.count(/waiting for docs\/devteam\/\.kit\/current to name main's pin/), 1, 'W5 still the one why');
  // its valid record written: once
  verifiedInstall(t, L2);
  await within(() => d.count(/restarting: /) === 1 && d.starts().length === 2, 'W5 restarted when current switched to main\'s pin', 20000);
  assert.match(d.log(), new RegExp(`restarting: docs/devteam/\\.kit/current switched to ${F2.replace(/\./g, '\\.')}`), 'W5 the restart names the switch');
  await within(async () => (await hello(d.port))?.kit, 'W5 the new process answers');
  await sleep(3000);
  assert.equal(d.count(/restarting: /), 1, 'W5 once: the new process starts on that current');
  // a layout-2 install that is not main's pin
  const why = d.count(/waiting for docs\/devteam\/\.kit\/current to name main's pin/);
  switchCurrent(t, verifiedInstall(t, L2, { integrity: `sha512-${crypto.randomBytes(64).toString('base64')}` }));
  await sleep(3000);
  assert.equal(d.count(/restarting: /), 1, 'W5 current names another install: no restart');
  assert.equal(d.count(/waiting for docs\/devteam\/\.kit\/current to name main's pin/), why + 1, 'W5 why, said once');
});

// kit-2022: loaded into the dashboard, it lands a waiting switch (.kit/.next) right after a watch tick read current as
// absent, so whatever that tick reads next sees the switch
const LAND = `import fs from 'node:fs';
const real = fs.lstatSync;
fs.lstatSync = function (p, ...a) {
  try { return real.call(fs, p, ...a); } finally {
    if (String(p).endsWith('/.kit/current') && /watchTick/.test(new Error().stack)) { try { fs.renameSync(p.replace(/current$/, '.next'), p); } catch {} }
  }
};
`;
test('W5b kit files changed and current switching to main\'s pin just after a tick read it: one restart, its line naming both', { timeout: 240000 }, async () => {
  const t = await instance('w5b', { pin: L2 });
  verifiedInstall(t, L2);
  const land = path.join(t.base, 'land.mjs');
  fs.writeFileSync(land, LAND);
  const d = await dashboard(t, { NODE_OPTIONS: `--import=${land}` });
  kitAs(t, 'b');
  await within(() => d.count(/kit watch: kit files changed [^\n]*\(it names nothing\) before restarting/) === 1, 'W5b it holds while current names nothing', 20000);
  fs.symlinkSync(F2, path.join(t.kitTree, '.next'));
  await within(() => current(t) === F2, 'W5b the switch landed just after a tick read current', 20000);
  await within(() => d.starts().length === 2, 'W5b it restarted', 20000);
  const said = d.log().split('\n').filter((l) => /restarting: /.test(l));
  assert.equal(said.length, 1, `W5b one restart (${said.join(' | ')})`);
  assert.match(said[0], new RegExp(`restarting: kit files changed \\([^)]+\\) and docs/devteam/\\.kit/current switched to ${F2.replace(/\./g, '\\.')} `), 'W5b the restart names the switch it waited for');
});
