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
// This part: W3 with nothing pinned: a kit change restarts, and a kit still changing is waited for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setup } from './lib/kit-1204-watch-install.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { sleep, within, instance, kitAs, hello, dashboard, alive } = await setup();

test('W3 with main pinning layout 1 or nothing, a kit file change restarts as today, whatever the install did (nothing pinned)', { timeout: 240000 }, async (tc) => {
  const t = await instance('w3');
  // polls a second apart, so a kit changed every 50 ms never reads the same twice running while it is changed
  const d = await dashboard(t, { DEVTEAM_KIT_WATCH_MS: '1000' });
  const first = d.starts()[0].pid;
  // nothing pinned: a kit file change restarts it
  const changedAt = Date.now();
  kitAs(t, 'B');
  await within(() => d.starts().some((s) => s.line.includes('started (kit B)')), 'W3 nothing pinned: the kit file change restarted it');
  // how long this dashboard took from a kit change to its new start: two equal polls, node --check, the
  // start. A watcher that restarted on the churn's first poll would start within about this, less
  // the two polls, so a churn this long and a second more ends after that start: it has a churn mark.
  const restartMs = Date.now() - changedAt;
  assert.equal(alive(first), false, 'W3 the old process is gone');
  await within(async () => (await hello(d.port))?.kit, 'W3 kit B answers');
  // a kit that keeps changing (a sync still writing) is waited for: two equal polls first. The churn
  // (kit-1662) appends one counter line (`// churn 000000`) and then, every 50 ms, rewrites in place
  // that counter (one more each write, so no two writes of a try leave the same kit) and the mark in
  // the script's start line, `started (kit <mark>)`, through a..y; z is its last write. Never a
  // truncated or empty file, and after the append the size held still, so a watcher that judged a
  // change by size alone would miss it; and each start line says which write its process loaded, so
  // the settled restart must start on z. A try is evidence
  // only while the kit did keep changing: no two writes GAP_MS or more apart. A runner that starves
  // this process stops the churn, the kit truly settles, and the restart that gets is right; that try
  // is waited out and the churn runs again: the kit is rewritten once with its start line marked with
  // the try's number, and a start of that mark (so of a kit read after every write) answers.
  const re = /restarting: /;
  const GAP_MS = 500; // three equal polls span two polls (about 2 s), and a write every 500 ms changes the file between any two
  const MARKS = 'abcdefghijklmnopqrstuvwxy';
  const put = (...edits) => { const fd = fs.openSync(t.kf, 'r+'); try { for (const [at, s] of edits) fs.writeSync(fd, s, at); } finally { fs.closeSync(fd); } };
  let before;
  let startsBefore;
  for (let tries = 1; ; tries++) {
    before = d.count(re);
    startsBefore = d.starts().length;
    const text = cliRead(fs.readFileSync, fs, t.kf, 'utf8');
    const at = Buffer.byteLength(text.slice(0, text.indexOf('started (kit ') + 'started (kit '.length));
    const count = Buffer.byteLength(text) + '// churn '.length; // the counter's digits in the line appended below
    let last = Date.now();
    let gap = 0;
    const churnEnd = last + Math.max(4000, restartMs + 1000);
    for (let i = 0; Date.now() < churnEnd; i++) {
      if (i === 0) fs.appendFileSync(t.kf, '// churn 000000\n');
      put([count, String(i).padStart(6, '0')], [at, MARKS[i % MARKS.length]]);
      gap = Math.max(gap, Date.now() - last);
      last = Date.now();
      await sleep(50);
    }
    put([at, 'z']);
    gap = Math.max(gap, Date.now() - last); // and to the last write, just before the count read below
    tc.diagnostic(`W3 churn try ${tries}: longest time between writes ${gap} ms (kit B restarted in ${restartMs} ms)`);
    if (gap < GAP_MS) break;
    assert.ok(tries < 3, `W3 the churn stalled ${GAP_MS} ms or more in each of ${tries} tries, so none showed a kit that keeps changing`);
    kitAs(t, String(tries));
    await within(async () => d.starts().some((s) => s.line.includes(`started (kit ${tries})`)) && (await hello(d.port))?.kit, `W3 a stalled churn waited out: kit ${tries} answers`);
  }
  assert.equal(d.count(re), before, 'W3 no restart while the kit keeps changing');
  await within(() => d.count(re) === before + 1 && d.starts().length === startsBefore + 1, 'W3 the kit, settled, restarted it once');
  assert.match(d.starts().at(-1).line, /started \(kit z\) on/, 'W3 the settled restart loaded the kit as it settled, not a write the churn made after');
  await within(async () => (await hello(d.port))?.kit, 'W3 the settled kit answers');
});
