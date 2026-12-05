// merge's pin check for a GitHub-form pin (kit-1055; kit-install@2's checks, kit-sync@2's). Checks are
// numbered as in kit-1055's spec (H1 to H6), apart from test/merge-pin-check.test.mjs's M1 to M9 so
// each file stays under CI's 300 s watchdog. Each test is a fixture instance (the kit copied in, init,
// main pushed to a bare origin, forge "git", upstream_base v0.100.0, main pinned to 0.100.0, its
// package_source as the test sets it) merging chore PRs as the supervisor, --dry-run only, against
// test/lib/fake-registry.mjs (a loopback registry and the fake GitHub on the same port, a fake npm first
// on PATH, and statements signed by the fake's own test CA) and a fake upstream of this file's: the kit
// at v0.100.0, v0.101.0 (one governance file changed) and v1.0.0 (the launcher's marker as
// devteam.mjs's second line), all on its main, reached through url.insteadOf in the registry's HOME.
// The fixture's helpers are test/merge-pin-check.test.mjs's, with a source option, a pair as mainPin
// and dtAsync.
// This part: the pack's own package.json decides.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { setup } from './lib/kit-1204-merge-pin-check-github.mjs';

const { ghPairOf, instance, ghPath, ghDiffers, craft } = await setup();

test("H2 the pack's own package.json decides: its name, version, dependencies and layout, and the pair it makes byte for byte", async () => {
  const I = await instance('h2', { source: 'github' });
  const q = I.answered();
  // a loopback "github.com" of the test's own, serving one pack at the release URL of version (everything
  // else 404)
  let pack = null;
  let version = '0.101.0';
  const s = http.createServer((req, res) => {
    if (req.url !== ghPath(version) || !pack) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not Found'); }
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': pack.length });
    res.end(pack);
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try {
    const own = { DEVTEAM_GITHUB_DOWNLOAD: `http://127.0.0.1:${s.address().port}/` };
    for (const [how, edit, why] of [
      ['name', (m) => ({ ...m, name: '@someone/devteam' }), /its package\.json names @someone\/devteam@0\.101\.0/],
      ['version', (m) => ({ ...m, version: '0.101.1' }), /its package\.json names @sanctuarycomputer\/devteam@0\.101\.1/],
      ['dependencies', (m) => ({ ...m, dependencies: { 'left-pad': '1.3.0' } }), /the package has dependencies \(dependencies\), and the kit's has none/],
      ['dev-dependencies', (m) => ({ ...m, devDependencies: { 'left-pad': '1.3.0' } }), /the package has dependencies \(devDependencies\), and the kit's has none/],
      ['no-layout', ({ devteam, ...m }) => m, /its package\.json has no devteam\.layout of 1 or 2/],
      ['layout-2', (m) => ({ ...m, devteam: { layout: 2 } }), /its package\.json says layout 2, but v0\.101\.0 lacks the launcher's marker/],
    ]) {
      pack = craft(edit);
      const C = I.pr(`pin-craft-${how}`, { pin: ghPairOf('0.101.0', { bytes: pack }), set: 'v0.101.0' });
      const r = await I.dtAsync([...C.args, '--approved', q, '--dry-run'], own);
      assert.notEqual(r.status, 0, `H2 ${how}: refused (${r.out})`);
      assert.match(r.out, ghDiffers, `H2 ${how}: refused as differing from the release`);
      assert.match(r.out, why, `H2 ${how}: refused naming why`);
    }
    // v1.0.0 carries the launcher's marker: a pack of it saying layout 1, pinned as layout 1 on its sync,
    // makes the PR's pair, so only the marker refuses it (task-1 T1-1)
    version = '1.0.0';
    pack = craft((m) => ({ ...m, devteam: { layout: 1 } }), '1.0.0');
    const L = I.pr('devteam-sync-v1.0.0', { tag: 'v1.0.0', files: ['governance/quality.md', 'scripts/devteam.mjs'], set: 'v1.0.0', pin: ghPairOf('1.0.0', { layout: 1, bytes: pack }) });
    const l = await I.dtAsync([...L.args, '--dry-run'], own);
    assert.notEqual(l.status, 0, `H2 layout-1 of a launcher release: refused (${l.out})`);
    assert.match(l.out, /its package\.json says layout 1, but v1\.0\.0 carries the launcher's marker/, 'H2 layout-1 of a launcher release: refused naming why');
    version = '0.101.0';
    // bytes that aren't a pack npm would install
    pack = zlib.gzipSync(Buffer.from('not a tar'));
    const N = I.pr('pin-craft-junk', { pin: ghPairOf('0.101.0', { bytes: pack }), set: 'v0.101.0' });
    const n = await I.dtAsync([...N.args, '--approved', q, '--dry-run'], own);
    assert.notEqual(n.status, 0, `H2 junk: refused (${n.out})`);
    assert.match(n.out, /it isn't a pack npm would install \(tar: /, 'H2 junk: refused naming why');
  } finally { await new Promise((r) => { s.closeAllConnections?.(); s.close(r); }); }
  // the fake's own pack, pinned as layout 2: its package.json says 1, so the pair it makes isn't the PR's
  const P = I.pr('pin-gh-layout', { pin: ghPairOf('0.101.0', { layout: 2 }), set: 'v0.101.0' });
  const p = I.dt([...P.args, '--approved', q, '--dry-run']);
  assert.notEqual(p.status, 0, `H2 the pair: refused (${p.out})`);
  assert.match(p.out, ghDiffers, 'H2 the pair: refused as differing from the release');
  assert.match(p.out, /the pair isn't the one its package\.json makes \(layout 1 there, 2 in the pin\)/, 'H2 the pair: named');
});
