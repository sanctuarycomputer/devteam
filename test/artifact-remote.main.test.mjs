// The Library shows pushes from other machines (kit-750): while the Library or a viewer is open, the
// dashboard fetches origin (main into refs/remotes/origin/<main>, every branch into the kit's own
// refs/devteam-remote/*, --refmap= so nothing else is written) once an interval, one fetch at a time,
// bounded (its process group killed at the timeout), backing off after a failure and saying so; an
// artifact pushed to origin's main shows and an open viewer of it reloads; an origin branch that changes
// project/artifacts/<slug>/ against main (not merged, not squash-merged) shows as a draft from another
// machine, served from that ref's tree after the artifact checks; a local worktree's draft still wins.
// A real dashboard on a fleet fixture whose origin is a bare repo; "the other machine" is a second clone
// that pushes. A git shim on the dashboard's PATH logs every fetch (time, cwd, env, argv, exit) and can
// make one hang with a child of its own. Intervals are shortened by DEVTEAM_ARTIFACT_FETCH_MS /
// _BACKOFF_MS / _TIMEOUT_MS; one case reads the defaults. Budgets are derived from a timed build.
// The Chrome case is in artifact-remote.chrome.test.mjs and the helpers in lib/artifact-remote-fixture.mjs (kit-859).
// Ports: none of its own (lib/kit.mjs's freePort)
// kit-1206: split from test/artifact-remote.test.mjs (M2 M3, the window)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sleep, INT, art, fetchArgvOk, library, row, bytes, within, demand, setup } from './lib/artifact-remote-fixture.mjs';


test('artifact remote main: fetched once an interval while asked for, none while nothing is open; a push to main shows (part 2 of 3: M2 M3)', { timeout: 300000 }, async (t) => {
  const { F, spy, other, start } = await setup(t, 'remote-main');
  const { B, L, W } = await start();
  // M2 + M3: the Library open; a push to origin's main from the other machine shows
  const stop = demand(B);
  t.after(stop);
  other.push('main', 'remote-main', art('v1'));
  await within(L, async () => row(await library(B), 'remote-main', 'main'), 'M3: the pushed artifact in the Library at main');
  const served = await bytes(B, '/artifact/main/remote-main/');
  assert.equal(served.status, 200, 'M3: served from main');
  assert.match(served.text, /<title>v1<\/title>/, 'M3: the pushed bytes');
  await sleep(INT * 4);
  const fs1 = spy.fetches();
  assert.ok(fs1.length >= 3, `M2: one fetch per interval while asked for (${fs1.length})`);
  for (let i = 1; i < fs1.length; i++) assert.ok(fs1[i].start - fs1[i - 1].end >= INT - 100, `M2: fetch ${i} started ${fs1[i].start - fs1[i - 1].end} ms after the last ended, under the interval`);
  for (const f of fs1) {
    assert.equal(f.cwd, fs.realpathSync(F.old), 'M2: in the checkout');
    assert.equal(fetchArgvOk(f.argv), null, `M2: only the design's fetch ran (${f.argv})`);
  }
});

test('artifact remote main: fetched once an interval while asked for, none while nothing is open; a push to main shows (part 3 of 3: the window)', { timeout: 300000 }, async (t) => {
  const { F, spy, other, start } = await setup(t, 'remote-main');
  const { B, L, W } = await start();
  const stop = demand(B);
  t.after(stop);
  // demand gone: fetches may go on until the window has passed since the last ask, and none starts after
  // that (the timer decides when it fires); one already running may finish
  stop();
  const lastAsk = Date.now();
  await sleep(W + INT * 4);
  const late = spy.fetches().filter((f) => f.start > lastAsk + W + 250);
  assert.deepEqual(late.map((f) => f.start - lastAsk), [], 'M1: no fetch starts once the window since the last ask has passed');
});
