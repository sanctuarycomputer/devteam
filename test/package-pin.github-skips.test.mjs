// package pin (kit-955, kit-install@1, decision 2 of kit-package-dist): the pin pair written from the
// registry's manifest, npmRun's calling rules, the best-effort skips and their finding, chore start's
// call for a kit sync, and the .kit ignore line. Checks are numbered as in the ticket's spec (C1 to C10).
// Every run is against test/lib/fake-registry.mjs: a loopback registry and a fake npm first on PATH.
// This part: the GitHub form's skips and refusals (G5 to G7).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { startFakeRegistry, NAME, packName } from './lib/fake-registry.mjs';
import { setup } from './lib/kit-1204-package-pin.mjs';

const { assetPath, ghInstance, dtAsync, craft, packServer, SENTINEL, plant } = await setup();

test('G5 a missing asset is skipped as unpublished, no answer as unreachable: exit 0, the files as they were, an observation and a finding naming the cause', async () => {
  const I = ghInstance('g5');
  const reg = await startFakeRegistry();
  const cases = [
    { tag: 'v0.101.0', cause: 'unpublished', githubFail: 'no-asset' },
    // a half-uploaded release: the pack is there, its bundle isn't (design, "A half-uploaded release")
    { tag: 'v0.100.0', cause: 'unpublished', githubFail: 'no-bundle', file: `${packName(NAME, '0.100.0')}.sigstore.json` },
    { tag: 'v9.9.9', cause: 'unpublished' },
    { tag: 'v0.100.0', cause: 'unreachable', fail: 'unreachable' },
    { tag: 'v1.0.0', cause: 'unreachable', fail: 'server-error' },
    { tag: 'v0.99.0', cause: 'unreachable', githubFail: 'rate-limited' },
    { tag: 'v0.101.0', cause: 'unreachable', githubFail: 'no-answer' },
  ];
  try {
    for (const c of cases) {
      plant(I);
      await reg.fail(c.fail ?? null);
      await reg.githubFail(c.githubFail ?? null);
      const r = I.dt(['package', 'pin', c.tag], reg.env(I.clean));
      const what = `${c.tag} ${c.fail ?? c.githubFail ?? 'no release'}`;
      const file = c.file ?? packName(NAME, c.tag.slice(1));
      assert.ok(new RegExp(`package pin ${c.tag.replace(/\./g, '\\.')}: skipped \\(${c.cause}\\): .*${file.replace(/\./g, '\\.')}`).test(r.stdout), `G5 ${what}: the line names the cause and the asset (${r.stdout}${r.stderr})`);
      assert.equal(r.status, 0, `G5 ${what}: exit 0`);
      assert.deepEqual(I.pair(), SENTINEL, `G5 ${what}: both files as they were`);
      const o = I.observations().filter((x) => x.kind === 'package-pin-skipped' && x.subject === `package:${c.tag}`).pop();
      assert.ok(o && o.detail.includes(`(${c.cause})`) && o.detail.includes(file), `G5 ${what}: a package-pin-skipped observation names the cause and the asset`);
    }
    await reg.fail(null);
    await reg.githubFail(null);
    // every tag's finding, from its latest skip
    const found = I.findings(reg.env(I.clean));
    for (const c of new Map(cases.map((x) => [x.tag, x])).values()) assert.ok(found.some((f) => f.subject === c.tag && f.detail.includes(`(${c.cause})`)), `G5 ${c.tag}: the supervisor's findings show its latest skip (${c.cause})`);
    assert.equal(reg.calls().length, 0, 'G5 npm is never run');
  } finally { await reg.close(); }
});

test('G6 a pack whose name, version or layout is wrong, that has dependencies, or that isn\'t a pack is refused: exit 1, nothing written', async () => {
  const I = ghInstance('g6');
  const reg = await startFakeRegistry();
  let gh = null;
  try {
    gh = await packServer();
    const env = { ...reg.env(I.clean), DEVTEAM_GITHUB_DOWNLOAD: gh.url };
    const bad = [
      ['another name', craft((m) => ({ ...m, name: '@acme/devteam' })), /names @acme\/devteam@0\.101\.0/],
      ['another version', craft((m) => ({ ...m, version: '0.100.0' })), /names @sanctuarycomputer\/devteam@0\.100\.0/],
      ['layout 3', craft((m) => ({ ...m, devteam: { layout: 3 } })), /devteam\.layout/],
      ['layout "1"', craft((m) => ({ ...m, devteam: { layout: '1' } })), /devteam\.layout/],
      ['no devteam', craft(({ devteam, ...m }) => m), /devteam\.layout/],
      ['dependencies', craft((m) => ({ ...m, dependencies: { a: '1.0.0' } })), /has dependencies \(dependencies\)/],
      ['devDependencies', craft((m) => ({ ...m, devDependencies: { a: '1.0.0' } })), /devDependencies/],
      ['optionalDependencies', craft((m) => ({ ...m, optionalDependencies: { a: '1.0.0' } })), /optionalDependencies/],
      ['peerDependencies', craft((m) => ({ ...m, peerDependencies: { a: '1.0.0' } })), /peerDependencies/],
      ['bundleDependencies', craft((m) => ({ ...m, bundleDependencies: ['a'] })), /bundleDependencies/],
      ['bundledDependencies', craft((m) => ({ ...m, bundledDependencies: true })), /bundledDependencies/],
      ['dependencies not an object', craft((m) => ({ ...m, dependencies: 'a' })), /has dependencies \(dependencies\)/],
      ['not a pack', Buffer.from('not a gzip file\n'), /isn't a pack|is not a pack/],
    ];
    // the release holds a bundle, so each refusal is the pack's own
    gh.packs.set(`${assetPath('0.101.0')}.sigstore.json`, Buffer.from('{}\n'));
    for (const [what, bytes, says] of bad) {
      plant(I);
      gh.packs.set(assetPath('0.101.0'), bytes);
      const r = await dtAsync(I, ['package', 'pin', 'v0.101.0'], env);
      assert.equal(r.status, 1, `G6 ${what}: exit 1 (${r.stdout}${r.stderr})`);
      assert.match(r.stderr, /package pin v0\.101\.0: refused: /, `G6 ${what}: refused`);
      assert.match(r.stderr, says, `G6 ${what}: says why`);
      assert.deepEqual(I.pair(), SENTINEL, `G6 ${what}: both files as they were`);
    }
    // a refusal logs nothing, as the npm path's refusals don't
    assert.deepEqual(I.observations().filter((x) => /^package-pin/.test(x.kind)).map((x) => x.kind), [], 'G6 a refusal logs no package-pin observation');
  } finally { await gh?.close(); await reg.close(); }
});

test('G7 a fetch githubAsset refuses (a 403, a redirect off GitHub, a bundle over its cap) exits 1, logged as a skip named refused, nothing written', async () => {
  const I = ghInstance('g7');
  const reg = await startFakeRegistry();
  try {
    let logged = 0;
    for (const gf of ['forbidden', 'redirect-elsewhere', 'big-bundle']) {
      plant(I);
      await reg.githubFail(gf);
      const r = I.dt(['package', 'pin', 'v0.101.0'], reg.env(I.clean));
      assert.equal(r.status, 1, `G7 ${gf}: exit 1 (${r.stdout}${r.stderr})`);
      assert.match(r.stderr, /package pin v0\.101\.0: skipped \(refused\): /, `G7 ${gf}: the line names it refused`);
      assert.deepEqual(I.pair(), SENTINEL, `G7 ${gf}: both files as they were`);
      const refused = () => I.observations().filter((x) => x.kind === 'package-pin-skipped' && x.subject === 'package:v0.101.0' && x.detail.includes('(refused)')).length;
      assert.equal(refused(), logged + 1, `G7 ${gf}: logged as a skip of its own, so it shows`);
      logged += 1;
    }
  } finally { await reg.close(); }
});
