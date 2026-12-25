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
// kit-1206: split from test/artifact-remote.test.mjs (D6 D5)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { ARTS, sleep, art, getJson, library, row, bytes, within, demand, snapshot, refsIn, setup } from './lib/artifact-remote-fixture.mjs';


test('artifact remote drafts: an origin branch that changes an artifact shows as a draft from another machine, served from its ref (part 3 of 3: D6 D5)', { timeout: 400000 }, async (t) => {
  const { F, spy, other, start } = await setup(t, 'remote-drafts', { DEVTEAM_DATA_REUSE_MS: '3000' });
  // D3: landed-one on main, a branch from that main with its own artifact, then main changes landed-one
  other.push('main', 'landed-one', art('landed v1'));
  other.push('ticket/old-base', 'own-mock', art('own'));
  other.push('main', 'landed-one', art('landed v2'));
  // D8: one branch squash-merged and kept, one merge-committed and kept; main changes both artifacts after
  other.push('ticket/sq-01', 'sq-mock', art('sq v1'));
  other.land('ticket/sq-01', 'squash');
  other.push('ticket/mc-01', 'mc-mock', art('mc v1'));
  other.land('ticket/mc-01', 'merge');
  other.push('main', 'sq-mock', art('sq v2 on main'));
  other.push('main', 'mc-mock', art('mc v2 on main'));
  // D9: two branches change one slug, the second a second later
  other.push('ticket/two-a', 'two-mock', art('two a'));
  await sleep(1100);
  other.push('ticket/two-b', 'two-mock', art('two b'));
  // D10: an orphan branch
  other.orphan('orphan/x', 'orphan-mock', art('orphan'));
  F.g(['pull', '-q', 'origin', 'main'], F.old);
  // the checkout's own remote-tracking refs for every branch, as a supervisor's fetch leaves them
  F.g(['fetch', '-q', 'origin'], F.old);
  // final-1 F5: a branch this machine has too is its own pushed work, never from another machine
  other.push('ticket/mine', 'mine-mock', art('mine'));
  F.g(['fetch', '-q', 'origin'], F.old);
  F.g(['branch', '-q', 'ticket/mine', 'origin/ticket/mine'], F.old);
  const { B, L, LW } = await start();
  const stop = demand(B);
  t.after(stop);
  const before = snapshot(F);
  // D1
  const tree = other.push('ticket/far-01', 'far-mock', art('far v1', { 'style.css': 'p { color: red }' }));
  const r1 = await within(L, async () => row(await library(B), 'far-mock', 'origin:ticket/far-01'), 'D1: the branch draft listed');
  // D6: a local worktree's draft of the same slug wins, and says so
  const wt = path.join(F.old, '.worktrees/far-01', ARTS, 'far-mock');
  for (const [rel, text] of Object.entries(art('local'))) write(path.join(wt, rel), text);
  const r6 = await within(LW, async () => row(await library(B), 'far-mock', 'far-01'), 'D6: the local draft');
  assert.deepEqual(r6.remote_branches, ['ticket/far-01'], 'D6: the local row names the remote draft it hides');
  assert.equal(row(await library(B), 'far-mock', 'origin:ticket/far-01'), null, 'D6: no remote row beside it');
  fs.rmSync(path.join(F.old, '.worktrees'), { recursive: true, force: true });
  // D5: deleted on origin, gone after the next fetch; only the kit's own namespace pruned
  await within(LW, async () => row(await library(B), 'far-mock', 'origin:ticket/far-01'), 'D5: back once the local draft went');
  const tracking = F.g(['for-each-ref', '--format=%(objectname)', 'refs/remotes/origin/ticket/old-base'], F.old);
  other.del('ticket/far-01');
  other.del('ticket/old-base');
  await within(L, async () => !row(await library(B), 'far-mock', 'origin:ticket/far-01'), 'D5: dropped');
  assert.equal((await bytes(B, '/artifact/origin/ticket%2Ffar-01/far-mock/')).status, 404, 'D5: no longer served');
  assert.equal((await getJson(B, `/api/artifact-fp?${new URLSearchParams({ slug: 'far-mock', at: 'origin:ticket/far-01' })}`)).status, 404, "D5: the viewer's poll says it is gone");
  assert.doesNotMatch(refsIn(F, 'refs/devteam-remote'), /far-01|old-base/, 'D5: its ref pruned');
  assert.equal(F.g(['for-each-ref', '--format=%(objectname)', 'refs/remotes/origin/ticket/old-base'], F.old), tracking, "D5: the checkout's own remote-tracking ref left alone");
});
