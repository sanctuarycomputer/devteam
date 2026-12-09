// kit-install@2 (kit-1050): the GitHub source's contract. githubAsset (the release asset fetcher),
// packManifest (the pack's own package.json), the fake GitHub in test/lib/fake-registry.mjs and its
// signed bundles, and the shape of a real actions/attest-build-provenance bundle
// (test/fixtures/github-attestation/). The contract is the comment above packagePinPair in
// docs/devteam/scripts/devteam.mjs. Checks are numbered as in the ticket's spec.
// This part: A3, githubAsset's two slow bounds: no answer in 15 s (a real wait), and a body that never ends (pinned at 120 s, then run at a scaled bound).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { startFakeRegistry } from './lib/fake-registry.mjs';
import { setup } from './lib/kit-1204-package-github-contract.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { SRC, ghInstance, GH_INST, asset, PACK_URL } = await setup();

// A3 (ruling d-20261204-073551937-supervisor): the base's two slow calls (its `slow`), each on a kit copy
// of its own. The no-answer call runs on the shared GH_INST, started now as the base's was, so its 15 s
// overlaps the drip. The drip runs on a copy of its own whose fetch child ends a body that never ends at
// DRIP_MS, not 120 s: a shared copy would end the no-answer call at DRIP_MS too.
const slowCall = async (name, I) => {
  const reg = await startFakeRegistry({ githubFail: name });
  const t0 = Date.now();
  const r = await new Promise((resolve) => {
    const c = spawn(process.execPath, [I.f, 'package', '__github', JSON.stringify([asset(PACK_URL)])], { cwd: I.root, env: reg.env(I.clean), stdio: ['ignore', 'pipe', 'pipe'] });
    let so = '', se = '';
    c.stdout.on('data', (d) => { so += d; });
    c.stderr.on('data', (d) => { se += d; });
    const kill = setTimeout(() => c.kill('SIGKILL'), 200000);
    c.on('close', (code) => { clearTimeout(kill); resolve({ code, so, se }); });
  });
  await reg.close();
  return { name, wall: Date.now() - t0, ...r };
};
const noAnswer = slowCall('no-answer', GH_INST);
const DRIP_MS = 6000;
const LIT = "setTimeout(() => done({ down: 'no whole answer in 120 s' }), 120000);";

test('A3 no answer is unreachable in 15 s, and a body that never ends in 120 s, whatever the caller sets (drip)', async () => {
  // the shipped fetch child: its 120 s bound and its empty environment, pinned by their text
  assert.equal(SRC.split("setTimeout(() => done({ down: 'no whole answer in 120 s' }), 120000);").length, 2, 'A3 the shipped fetch child ends a body that never ends at 120 s');
  assert.ok(SRC.includes("spawnSync(process.execPath, ['-e', code], { env: {},"), 'A3 the shipped fetch child gets an empty environment, so no caller sets its bounds');
  // then the drip, run on a kit copy of its own whose 120 s bound (that literal) is DRIP_MS
  const DRIP = ghInstance();
  fs.writeFileSync(DRIP.f, cliRead(fs.readFileSync, fs, DRIP.f, 'utf8').replace(LIT, LIT.replace('120000', String(DRIP_MS))));
  const r = await slowCall('drip', DRIP);
  assert.equal(r.code, 0, `A3 ${r.name}: the probe ran (${r.se.slice(0, 300)})`);
  const dr = JSON.parse(r.so).res[0];
  assert.ok(dr.unreachable && /no whole answer/.test(dr.why) && dr.ms >= DRIP_MS && dr.ms <= DRIP_MS + 7000, `A3 drip is unreachable at its bound (${dr.ms} ms of ${DRIP_MS}, ${JSON.stringify(dr).slice(0, 200)})`);
});

test('A3 no answer is unreachable in 15 s, and a body that never ends in 120 s, whatever the caller sets (no answer)', async () => {
  const r = await noAnswer;
  assert.equal(r.code, 0, `A3 ${r.name}: the probe ran (${r.se.slice(0, 300)})`);
  const na = JSON.parse(r.so).res[0];
  assert.ok(na.unreachable && na.ms >= 15000 && na.ms <= 25000, `A3 no-answer is unreachable in 15 s (${na.ms} ms, ${JSON.stringify(na).slice(0, 200)})`);
});
