// merge's pin check (kit-957; kit-sync@2's checks, kit-install@1). Checks are numbered as in the
// ticket's spec (M1 to M9). Each test is a fixture instance (the kit copied in, init, main pushed to a
// bare origin, forge "git", upstream_base v0.100.0, main pinned to 0.100.0) merging chore PRs as the
// supervisor, against test/lib/fake-registry.mjs (a loopback registry, a fake npm first on PATH, and
// statements signed by the fake's own test CA) and a fake upstream of this file's: the kit at v0.100.0,
// v0.101.0 (one governance file changed) and v1.0.0 (the launcher's marker as devteam.mjs's second
// line), all on its main, reached through url.insteadOf in the registry's HOME.
// This part: the launcher's pin with upstream or the registry out of reach, and SYNC_PINS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { setup } from './lib/kit-1204-merge-pin-check.mjs';

const { folderOf, SRC, pairOf, instance, sync, NAME } = await setup();

test('M5 a sync to a tag that carries the launcher needs its pin, verified, installed before the merge; current switches right after (unreachable, an unmoved base, unreadable, a hung fetch)', async () => {
  const J = await instance('m5-unreachable', { fail: 'unreachable' });
  const U = sync(J, 'v1.0.0');
  const u = J.dt(U.args);
  assert.notEqual(u.status, 0, 'M5 unreachable, layout 2: refused');
  assert.match(u.out, /can't verify the layout-2 pin @sanctuarycomputer\/devteam@1\.0\.0 \(unreachable\)/, 'M5 unreachable, layout 2: named');
  // a chore that isn't a sync pinning v1.0.0 (whose tag carries the launcher) as layout 1: strict all the same
  const k = J.pr('pin-fix-launcher', { pin: pairOf('1.0.0', 1), set: 'v1.0.0' });
  const kr = J.dt([...k.args, '--approved', J.answered(), '--dry-run']);
  assert.notEqual(kr.status, 0, 'M5 a launcher release pinned as layout 1 outside a sync: refused');
  assert.match(kr.out, /can't verify the layout-2 pin @sanctuarycomputer\/devteam@1\.0\.0 \(unreachable\)/, 'M5 a launcher release pinned as layout 1 outside a sync: held to layout 2');
  // a launcher sync whose pair main pins already: checked in full, installed before, merged
  const K = await instance('m5-pinned', { mainPin: '1.0.0', mainBase: 'v0.101.0' });
  // the same sync leaving upstream_base at main's v0.101.0: refused with the one fix (task-1 T1-1)
  const W = K.pr('devteam-sync-v1-0-0', { tag: 'v1.0.0', files: ['governance/quality.md', 'scripts/devteam.mjs'] });
  const wr = K.dt([...W.args, '--approved', K.answered(), '--dry-run']);
  assert.notEqual(wr.status, 0, 'M5 main pins the tag, upstream_base not moved: refused');
  assert.match(wr.out, /v1\.0\.0 carries the launcher \(layout 2\), so its sync must pin it: run devteam\.mjs package pin v1\.0\.0/, 'M5 main pins the tag, upstream_base not moved: the one fix');
  assert.doesNotMatch(wr.out, /restore main's pair/, "M5 main pins the tag, upstream_base not moved: not main's pair");
  const P = sync(K, 'v1.0.0', { pin: undefined });
  const p = K.dt(P.args);
  assert.equal(p.status, 0, `M5 main pins the tag already: merges (${p.out})`);
  assert.match(p.stdout, /pin: @sanctuarycomputer\/devteam@1\.0\.0 \(layout 2\) is the registry's, with its provenance; it installs before the merge/, 'M5 main pins the tag already: checked');
  assert.ok(p.stdout.includes(`package install: installed ${NAME}@1.0.0 into ${path.join(K.kitTree, folderOf('1.0.0'))} (layout 2), verified`), 'M5 main pins the tag already: installed before');
  assert.equal(K.current(), folderOf('1.0.0'), 'M5 main pins the tag already: current switched');
  // upstream can't be read: the sync's own devteam.mjs (the tag's, with the marker) decides, so no pin is refused
  const G = await instance('m5-gone', { upstream: 'gone/devteam' });
  const N = sync(G, 'v1.0.0', { pin: undefined });
  const nr = G.dt([...N.args, '--approved', G.answered(), '--dry-run']);
  assert.notEqual(nr.status, 0, 'M5 tag unread, no pin: refused');
  assert.match(nr.out, /pin: can't read v1\.0\.0 from gone\/devteam, so whether it carries the launcher is read from the PR's own copy/, 'M5 tag unread: said');
  assert.match(nr.out, /v1\.0\.0 carries the launcher \(layout 2\), so its sync must pin it/, 'M5 tag unread, no pin: the PR\'s copy decides');
  // upstream never answers: the tag fetch is killed at its bound, and a layout-1 pin goes on
  const H = await instance('m5-hang', { upstream: 'slow/devteam', fail: 'unreachable' });
  const Q = H.pr('pin-slow', { pin: '0.101.0', set: 'v0.101.0' });
  const hq = H.answered();
  const t0 = Date.now();
  const hr = H.dt([...Q.args, '--approved', hq, '--dry-run'], { DEVTEAM_GIT_TIMEOUT_MS: '2000' });
  const took = Date.now() - t0;
  assert.equal(hr.status, 0, `M5 a hung upstream: the merge goes on (${hr.out})`);
  assert.ok(took < 45000, `M5 a hung upstream: the fetch is bounded (${took} ms, the upstream hangs 90 s)`);
  assert.match(hr.stderr, /pin: can't read v0\.101\.0 from slow\/devteam, so whether it carries the launcher is left to the registry's manifest/, 'M5 a hung upstream: said');
});

test('M9 the kit ships SYNC_PINS true, once', () => {
  assert.equal(SRC.split('const SYNC_PINS = true;').length, 2, 'M9 SYNC_PINS is true, once');
  assert.equal(SRC.split('const SYNC_PINS = false;').length, 1, 'M9 and never false');
});
