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
// This part: kit files and main's pin moving together with a pin read in flight (W6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { setup } from './lib/kit-1204-watch-install.mjs';

const { sleep, within, L1, L2, F2, instance, verifiedInstall, switchCurrent, current, kitAs, dashboard } = await setup();

test('W6 kit files and main\'s pin moving together to layout 2 hold the restart even with a pin read in flight', { timeout: 240000 }, async () => {
  const t = await instance('w6', { pin: L1 });
  switchCurrent(t, verifiedInstall(t, L1));
  // a git whose ls-tree takes 1.5 s: the read the watcher has in flight when the two move is of the old pin
  const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const bin = path.join(t.base, 'slowgit');
  fs.mkdirSync(bin);
  // it reads first and answers 1.5 s later, so what it answers is main as it was when the read began
  fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\nif [ "$1" = ls-tree ]; then o=$('${real}' "$@"); r=$?; sleep 1.5; [ -n "$o" ] && printf '%s\\n' "$o"; exit $r; fi\nexec '${real}' "$@"\n`, { mode: 0o755 });
  const d = await dashboard(t, { PATH: `${bin}${path.delimiter}${t.env.PATH}` });
  // past its first pin read (1.5 s), so main's L1 pin is what it started on
  await sleep(4000);
  // the install the pin change starts waits on .kit/.lock until the test lets it go
  fs.mkdirSync(path.join(t.kitTree, '.lock'));
  kitAs(t, 'B');
  t.pinTo(L2);
  // its outcome, whichever comes: the hold said, or a restart
  await within(() => /waiting for docs\/devteam\/\.kit\/current to name main's pin|restarting: /.test(d.log()), 'W6 the move judged', 30000);
  await sleep(1000);
  assert.equal(d.count(/restarting: /), 0, 'W6 no restart judged on the pin read before the move');
  assert.equal(d.count(/waiting for docs\/devteam\/\.kit\/current to name main's pin/), 1, 'W6 held, said once');
  fs.rmdirSync(path.join(t.kitTree, '.lock'));
  await within(() => current(t) === F2, 'W6 the watcher\'s install switched current to main\'s pin');
  await within(() => d.starts().some((s) => s.line.includes('started (kit B)')), 'W6 restarted once current names main\'s pin');
});
