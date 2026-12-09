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
// This part: unreachable or unpublished on GitHub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { setup } from './lib/kit-1204-merge-pin-check-github.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { ghPairOf, sync, ghPath, ghMain, FIXTURES } = await setup();

test('H6 unreachable or unpublished on GitHub is a skip for layout 1 and a refusal from layout 2', async () => {
  const { I, S } = await ghMain();
  for (const [gf, fail, cause] of [['no-asset', null, 'unpublished'], ['no-bundle', null, 'unpublished'], ['rate-limited', null, 'unreachable'], [null, 'server-error', 'unreachable'], [null, 'old-npm', 'old-npm']]) {
    await I.reg.githubFail(gf);
    await I.reg.fail(fail);
    const r = I.dt([...S.args, '--dry-run']);
    assert.equal(r.status, 0, `H6 ${gf ?? fail}, layout 1: the merge goes on (${r.out})`);
    assert.match(r.stderr, new RegExp(`pin: can't verify @sanctuarycomputer/devteam@0\\.101\\.0 \\(${cause}\\)`), `H6 ${gf ?? fail}, layout 1: a skip named ${cause}`);
  }
  await I.reg.fail(null);
  const L = sync(I, 'v1.0.0', { pin: ghPairOf('1.0.0') });
  for (const [gf, fail, cause] of [['no-asset', null, 'unpublished'], ['no-bundle', null, 'unpublished'], ['rate-limited', null, 'unreachable'], [null, 'old-npm', 'old-npm']]) {
    await I.reg.githubFail(gf);
    await I.reg.fail(fail);
    const r = I.dt([...L.args, '--dry-run']);
    assert.notEqual(r.status, 0, `H6 ${gf ?? fail}, layout 2: refused (${r.out})`);
    assert.match(r.out, new RegExp(`can't verify the layout-2 pin @sanctuarycomputer/devteam@1\\.0\\.0 \\(${cause}\\)`), `H6 ${gf ?? fail}, layout 2: named ${cause}`);
  }
  await I.reg.githubFail(null);
  await I.reg.fail(null);
  // the pack answers and its bundle is a 429 (a loopback "github.com" of the test's own serving the
  // fixture packs): the provenance can't be checked, a skip for layout 1 and a refusal from layout 2
  // (task-2 T2-1)
  const s = http.createServer((req, res) => {
    const v = ['0.101.0', '1.0.0'].find((x) => req.url === ghPath(x));
    if (!v) { res.writeHead(429, { 'content-type': 'application/json' }); return res.end('{"message":"rate limited"}\n'); }
    const b = cliRead(fs.readFileSync, fs, path.join(FIXTURES, 'registry', `devteam-${v}.tgz`));
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': b.length });
    res.end(b);
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try {
    const own = { DEVTEAM_GITHUB_DOWNLOAD: `http://127.0.0.1:${s.address().port}/` };
    const one = await I.dtAsync([...S.args, '--dry-run'], own);
    assert.equal(one.status, 0, `H6 bundle 429, layout 1: the merge goes on (${one.out})`);
    assert.match(one.stderr, /pin: can't verify @sanctuarycomputer\/devteam@0\.101\.0 \(unreachable\)/, 'H6 bundle 429, layout 1: a skip named unreachable');
    const two = await I.dtAsync([...L.args, '--dry-run'], own);
    assert.notEqual(two.status, 0, `H6 bundle 429, layout 2: refused (${two.out})`);
    assert.match(two.out, /can't verify the layout-2 pin @sanctuarycomputer\/devteam@1\.0\.0 \(unreachable\)/, 'H6 bundle 429, layout 2: named unreachable');
  } finally { await new Promise((r) => { s.closeAllConnections?.(); s.close(r); }); }
});
