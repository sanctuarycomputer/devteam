// package pin (kit-955, kit-install@1, decision 2 of kit-package-dist): the pin pair written from the
// registry's manifest, npmRun's calling rules, the best-effort skips and their finding, chore start's
// call for a kit sync, and the .kit ignore line. Checks are numbered as in the ticket's spec (C1 to C10).
// Every run is against test/lib/fake-registry.mjs: a loopback registry and a fake npm first on PATH.
// This part: the GitHub form (G1 to G4, G8, G9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { kit } from './lib/kit.mjs';
import { startFakeRegistry, NAME, GITHUB_REPO, packName, releaseUrl } from './lib/fake-registry.mjs';
import { setup } from './lib/kit-1204-package-pin.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { scratch, PAIR, GIT, packagePinPair, instance, expected, tgzOf, assetPath, ghPair, onMain, ghInstance, ghAsked, dtAsync, craft, packServer } = await setup();

test('G1 with main\'s package_source github, package pin fetches the release\'s pack and writes the GitHub form, asking npm only for that version, after the write (kit-1057)', async () => {
  const I = ghInstance('g1');
  const reg = await startFakeRegistry();
  try {
    const env = reg.env(I.clean);
    for (const [version, layout] of [['0.101.0', 1], ['1.0.0', 2]]) {
      const before = reg.requests().length;
      const r = I.dt(['package', 'pin', `v${version}`], env);
      assert.equal(r.status, 0, `G1 v${version}: exit 0 (${r.stderr})`);
      assert.deepEqual(I.pair(), ghPair(version, tgzOf(version), layout), `G1 v${version}: the pair is packagePinPair's GitHub form, the pack's sha512 and its layout`);
      assert.ok(r.stdout.includes(`package pin v${version}: pinned ${NAME}@${version} (layout ${layout}, sha512-`) && r.stdout.includes(releaseUrl(GITHUB_REPO, version, packName(NAME, version))), `G1 v${version}: the line names the pin and the release URL (${r.stdout})`);
      // githubAsset's transport: the release URL, then its redirect to the asset host's stand-in, as devteam,
      // with no token; the pack, then the bundle beside it (a release must hold both)
      const asked = reg.requests().slice(before);
      const stand = (f) => `/-/githubusercontent/release-assets.githubusercontent.com/github-production-release-asset/${version}/${f}`;
      const pack = packName(NAME, version);
      assert.deepEqual(asked.map((q) => q.url.replace(/\?.*$/, '')), [assetPath(version), stand(pack), `${assetPath(version)}.sigstore.json`, stand(`${pack}.sigstore.json`), `/${NAME.replace('/', '%2f')}/${version}`], `G1 v${version}: the pack, then its bundle, each fetched once through its redirect, then (kit-1057) npm view's one manifest request, and nothing else`);
      // (kit-1057: the last request is npm's, not githubAsset's)
      for (const q of asked.slice(0, 4)) { assert.equal(q.authorization, null, 'G1 no Authorization header'); assert.equal(q['user-agent'], 'devteam', 'G1 githubAsset\'s user-agent'); }
      assert.deepEqual([asked[4]?.authorization, asked[4]?.['user-agent']], [null, 'node'], 'G1 the manifest request is npm view\'s own (the fake npm fetches it with node\'s user-agent), with no Authorization header');
      const o = I.observations().filter((x) => x.kind === 'package-pinned' && x.subject === `package:v${version}`).pop();
      assert.ok(o && o.detail.endsWith(` from ${releaseUrl(GITHUB_REPO, version, pack)}`), `G1 v${version}: the package-pinned observation names the release URL`);
    }
    // kit-1057: npm is asked only npm view <name>@<version>, once per pin, after the pair is written (its
    // observation follows the pin's), and nothing else
    assert.deepEqual(reg.calls().map((c) => [...c.argv.slice(0, 3), c.status]), [['view', `${NAME}@0.101.0`, '--json', 0], ['view', `${NAME}@1.0.0`, '--json', 0]], `G1 npm ran only view of each pinned version, once each (${reg.calls().map((c) => c.argv.join(' ')).join(' | ')})`);
    for (const version of ['0.101.0', '1.0.0']) {
      const seen = I.observations().filter((x) => x.subject === `package:v${version}` && ['package-pinned', 'package-source-npm-ready', 'package-source-differs'].includes(x.kind)).map((x) => x.kind);
      assert.deepEqual(seen, ['package-pinned', 'package-source-npm-ready'], `G1 v${version}: the npm check is logged after the pin is written`);
    }
    // no npm on PATH: the GitHub form needs none
    const bin = scratch('g1-git-only');
    fs.symlinkSync(GIT, path.join(bin, 'git'));
    for (const f of PAIR) fs.rmSync(path.join(I.kitDir, f));
    const r = I.dt(['package', 'pin', 'v0.101.0'], { ...env, PATH: bin });
    assert.equal(r.status, 0, `G1 no npm on PATH: exit 0 (${r.stderr}${r.stdout})`);
    assert.deepEqual(I.pair(), ghPair('0.101.0', tgzOf('0.101.0'), 1), 'G1 no npm on PATH: pinned all the same');
  } finally { await reg.close(); }
});

test('G2 a DEVTEAM_GITHUB_DOWNLOAD that is not a loopback origin stops the pin before any request', async () => {
  const I = ghInstance('g2');
  const reg = await startFakeRegistry();
  try {
    for (const bad of ['http://localhost:1/', 'https://127.0.0.1:1/', 'http://127.0.0.1:0/', `${reg.url}x`, reg.url.slice(0, -1), 'https://github.com/']) {
      const r = I.dt(['package', 'pin', 'v0.101.0'], { ...reg.env(I.clean), DEVTEAM_GITHUB_DOWNLOAD: bad });
      assert.equal(r.status, 1, `G2 ${bad}: exit 1 (${r.stdout})`);
      assert.match(r.stderr, /DEVTEAM_GITHUB_DOWNLOAD/, `G2 ${bad}: names the variable`);
    }
    assert.equal(ghAsked(reg).length, 0, 'G2 no request');
    assert.equal(reg.calls().length, 0, 'G2 no npm call');
    assert.deepEqual(I.pair(), { 'package.json': null, 'package-lock.json': null }, 'G2 nothing written');
  } finally { await reg.close(); }
});

test('G3 the pin is the pack\'s own manifest and bytes, read with packManifest: its layout and its sha512, an empty dependencies object taken', async () => {
  const I = ghInstance('g3');
  const reg = await startFakeRegistry();
  let gh = null;
  try {
    gh = await packServer();
    const env = { ...reg.env(I.clean), DEVTEAM_GITHUB_DOWNLOAD: gh.url };
    // 0.101.0 is layout 1 on the registry; this pack says 2, and has the kit's own empty dependencies
    const pack = craft((m) => ({ ...m, dependencies: {}, devteam: { layout: 2 } }));
    gh.packs.set(assetPath('0.101.0'), pack);
    gh.packs.set(`${assetPath('0.101.0')}.sigstore.json`, Buffer.from('{}\n'));
    const r = await dtAsync(I, ['package', 'pin', 'v0.101.0'], env);
    assert.equal(r.status, 0, `G3 exit 0 (${r.stderr})`);
    assert.deepEqual(I.pair(), ghPair('0.101.0', pack, 2), 'G3 the layout and integrity are the pack\'s own, not the registry\'s');
    assert.deepEqual(gh.asked.map((q) => q.url), [assetPath('0.101.0'), `${assetPath('0.101.0')}.sigstore.json`], 'G3 the requests are the release\'s pack and its bundle');
    // kit-1057: npm is asked only npm view of the pinned version, once, after the pair is written; this
    // pack isn't the registry's, so the check logs that the sources differ
    assert.deepEqual(reg.calls().map((c) => [...c.argv.slice(0, 3), c.status]), [['view', `${NAME}@0.101.0`, '--json', 0]], `G3 npm ran only view ${NAME}@0.101.0, once (${reg.calls().map((c) => c.argv.join(' ')).join(' | ')})`);
    assert.deepEqual(I.observations().filter((x) => x.subject === 'package:v0.101.0').map((x) => x.kind), ['package-pinned', 'package-source-differs'], 'G3 the npm check is logged after the pin is written');
  } finally { await gh?.close(); await reg.close(); }
});

test('G4 package_source and upstream_repo are read from main\'s settings, never the working tree\'s', async () => {
  const I = instance('g4');
  const reg = await startFakeRegistry();
  try {
    const env = reg.env(I.clean);
    const npmPair = (await expected(reg, '0.101.0')).pair;
    // npm on main, github in the working tree only: npm
    onMain(I, { package_source: 'npm' });
    I.settle('package_source', 'github');
    let asked = ghAsked(reg).length;
    let r = I.dt(['package', 'pin', 'v0.101.0'], env);
    assert.equal(r.status, 0, `G4 working tree github: exit 0 (${r.stderr})`);
    assert.deepEqual(I.pair(), npmPair, 'G4 a working-tree package_source is not read: the npm form');
    assert.equal(ghAsked(reg).length, asked, 'G4 the npm form asks GitHub nothing');
    // committed on main: the GitHub form
    I.g(['commit', '-qam', 'package_source']);
    I.g(['push', '-q', 'origin', 'main']);
    r = I.dt(['package', 'pin', 'v0.101.0'], env);
    assert.equal(r.status, 0, `G4 main github: exit 0 (${r.stderr})`);
    assert.deepEqual(I.pair(), ghPair('0.101.0', tgzOf('0.101.0'), 1), 'G4 main\'s package_source github: the GitHub form');
    // another upstream_repo in the working tree only: still main's
    I.settle('upstream_repo', 'acme/devteam');
    let before = reg.requests().length;
    r = I.dt(['package', 'pin', 'v0.101.0'], env);
    assert.equal(r.status, 0, `G4 working tree upstream_repo: exit 0 (${r.stderr})`);
    assert.equal(reg.requests()[before]?.url, assetPath('0.101.0'), 'G4 a working-tree upstream_repo is not read');
    // committed: the release of acme/devteam is asked for, which the fake hasn't (unpublished)
    I.g(['commit', '-qam', 'upstream_repo']);
    I.g(['push', '-q', 'origin', 'main']);
    before = reg.requests().length;
    r = I.dt(['package', 'pin', 'v0.101.0'], env);
    assert.equal(reg.requests()[before]?.url, assetPath('0.101.0', 'acme/devteam'), 'G4 main\'s upstream_repo names the release asked for');
    assert.equal(r.status, 0, `G4 acme/devteam: exit 0 (${r.stderr})`);
    assert.match(r.stdout, /skipped \(unpublished\)/, 'G4 acme/devteam has no such release: unpublished');
    // npm named on main: the npm form again
    onMain(I, { package_source: 'npm', upstream_repo: GITHUB_REPO });
    for (const f of PAIR) fs.rmSync(path.join(I.kitDir, f));
    asked = ghAsked(reg).length;
    r = I.dt(['package', 'pin', 'v0.101.0'], env);
    assert.equal(r.status, 0, `G4 main npm: exit 0 (${r.stderr})`);
    assert.deepEqual(I.pair(), npmPair, 'G4 main\'s package_source npm: the npm form');
    assert.equal(ghAsked(reg).length, asked, 'G4 main\'s package_source npm asks GitHub nothing');
    // the npm form's line and log are today's: no source named
    assert.match(r.stdout, /package pin v0\.101\.0: pinned @sanctuarycomputer\/devteam@0\.101\.0 \(layout 1, sha512-[A-Za-z0-9+/]{12}…\) in docs\/devteam\/package\.json and package-lock\.json\n?$/, 'G4 the npm form\'s line is today\'s');
    const o = I.observations().filter((x) => x.kind === 'package-pinned' && x.subject === 'package:v0.101.0').pop();
    assert.equal(o?.detail, 'package pin v0.101.0: pinned @sanctuarycomputer/devteam@0.101.0, layout 1', 'G4 the npm form\'s package-pinned detail is today\'s');
    // package_source unset on main: worked out from both (kit-1975), here npm's, which has GitHub's bytes
    const U = instance('g4-unset');
    const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(cliRead(fs.readFileSync, fs, path.join(U.root, 'docs/devteam/project/settings.md'), 'utf8'))[1];
    assert.equal('package_source' in JSON.parse(block), false, 'G4 a fresh instance\'s main sets no package_source');
    asked = ghAsked(reg).length;
    r = U.dt(['package', 'pin', 'v0.101.0'], reg.env(U.clean));
    assert.equal(r.status, 0, `G4 main unset: exit 0 (${r.stderr})`);
    assert.deepEqual(U.pair(), npmPair, 'G4 package_source unset, npm has the release: the npm form');
    assert.ok(ghAsked(reg).length > asked, 'G4 package_source unset asks GitHub for the release');
  } finally { await reg.close(); }
});

test('G8 a package_source that is neither github nor npm, or an upstream_repo that isn\'t <owner>/<repo>, exits 1 before any request', async () => {
  const I = instance('g8');
  const reg = await startFakeRegistry();
  try {
    const env = reg.env(I.clean);
    const cases = [
      // first, while main sets no package_source: its release comes from upstream_repo too (kit-1975)
      [{ upstream_repo: 'a/b/c' }, /main's upstream_repo is "a\/b\/c", not <owner>\/<repo>/],
      [{ package_source: 'gitlab' }, /package_source/],
      [{ package_source: 'GitHub' }, /package_source/],
      [{ package_source: null }, /package_source/],
      [{ package_source: 'github', upstream_repo: 'devteam' }, /upstream_repo/],
      [{ package_source: 'github', upstream_repo: '../devteam' }, /upstream_repo/],
      [{ package_source: 'github', upstream_repo: 'a/b/c' }, /upstream_repo/],
      [{ package_source: 'github', upstream_repo: 'acme/..' }, /upstream_repo/],
      [{ package_source: 'github', upstream_repo: 42 }, /upstream_repo/],
    ];
    for (const [kv, says] of cases) {
      onMain(I, kv);
      const r = I.dt(['package', 'pin', 'v0.101.0'], env);
      assert.equal(r.status, 1, `G8 ${JSON.stringify(kv)}: exit 1 (${r.stdout}${r.stderr})`);
      assert.match(r.stderr, says, `G8 ${JSON.stringify(kv)}: names the setting`);
    }
    assert.equal(ghAsked(reg).length, 0, 'G8 no request');
    assert.equal(reg.calls().length, 0, 'G8 no npm call');
    assert.deepEqual(I.pair(), { 'package.json': null, 'package-lock.json': null }, 'G8 nothing written');
  } finally { await reg.close(); }
});

test('G9 a GitHub-form pin whose pair can\'t be written exits 1 and asks npm nothing: the npm check runs only after the write (kit-1097)', async () => {
  const I = ghInstance('g9');
  const reg = await startFakeRegistry();
  try {
    // the lock's place is a folder with a file in it: renaming the written lock over it fails, for root too
    fs.mkdirSync(path.join(I.kitDir, 'package-lock.json'));
    fs.writeFileSync(path.join(I.kitDir, 'package-lock.json', 'keep'), 'a folder, not a lock\n');
    const r = I.dt(['package', 'pin', 'v0.101.0'], reg.env(I.clean));
    assert.equal(r.status, 1, `G9 exit 1 (${r.stdout}${r.stderr})`);
    assert.match(r.stderr, /package pin v0\.101\.0: can't write docs\/devteam\/package\.json and package-lock\.json \(E[A-Z]+\)/, `G9 the line says the pair can't be written (${r.stderr})`);
    assert.equal(ghAsked(reg).length, 4, 'G9 the pack and its bundle were fetched, each through its redirect');
    assert.deepEqual(reg.calls().map((c) => c.argv.join(' ')), [], 'G9 npm was asked nothing');
    const seen = I.observations().filter((x) => x.subject === 'package:v0.101.0').map((x) => x.kind);
    assert.deepEqual(seen, [], `G9 nothing logged about v0.101.0: no pin, no npm check (${seen.join(' ')})`);
    assert.equal(fs.existsSync(path.join(I.kitDir, 'package.json')), false, 'G9 no package.json written');
    assert.deepEqual(fs.readdirSync(I.kitDir).filter((f) => f.endsWith('.tmp')), [], 'G9 no temp file left');
  } finally { await reg.close(); }
});
