// The release workflow's package check and publish jobs: the tarball's contents, the LICENSE, and the
// workflow's publish, assets and npm jobs.
// The split tree's copy (kit-1777): the package is layout 2, so check and publish download the apps and stage
// them with --apps, and the jobs are six, deploy among them, under main's test names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { alphaDir, check, CHECK_STEPS as MAIN_CHECK_STEPS, env, fixtureRepo, read, REPO, runs, scratch, SETUP, SUMMARY, tgz, wf } from './lib/kit-1202-release-workflow.mjs';
import { untar } from './release/package-check.mjs';
import { cliRead } from './lib/cli-source.mjs';

const uses = (job) => job.steps.map((s) => s.uses).filter(Boolean);

const APPS_DOWNLOAD = { uses: 'actions/download-artifact@v4', with: { pattern: 'apps', 'merge-multiple': 'true', path: '${{ runner.temp }}/apps' } };
const PUBLISH_STEPS = [
  { uses: 'actions/checkout@v5', with: { 'fetch-depth': '0', 'persist-credentials': 'false' } },
  ...SETUP,
  APPS_DOWNLOAD,
  { name: 'Check the package', shell: 'bash', env: { TAG: '${{ github.event.release.tag_name }}' }, run: `set -euo pipefail\nnode test/release/package-check.mjs --tag "$TAG" --alpha "$RUNNER_TEMP/alpha" --apps "$RUNNER_TEMP/apps" --out "$RUNNER_TEMP/pack" --min-npm 11.5.1\n${SUMMARY}` },
];
// layout 2: the check job's steps stage the apps as publish's do
const CHECK_STEPS = [
  MAIN_CHECK_STEPS[0],
  ...SETUP,
  APPS_DOWNLOAD,
  { name: 'Check the package', shell: 'bash', run: `set -euo pipefail\nnode test/release/package-check.mjs --tag v0.0.0 --tree HEAD --alpha "$RUNNER_TEMP/alpha" --apps "$RUNNER_TEMP/apps" --out "$RUNNER_TEMP/pack" --min-npm 11.5.1\n${SUMMARY}` },
];

// ---- W1 to W6: publish attests, assets attaches, npm publishes behind NPM_PUBLISH (kit-1051) ------
const RELEASE_IF = "github.event_name == 'release' && github.repository == 'sanctuarycomputer/devteam' && !github.event.release.prerelease";

const PIN = /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/;

const EVENT_ENV = { GH_TOKEN: '${{ github.token }}', TAG: '${{ github.event.release.tag_name }}', SHA: '${{ github.sha }}', REPO: '${{ github.repository }}' };

const NAME_PACK = `set -euo pipefail
name=$(node -p 'require("./package.json").name')
[[ $name =~ ^(@[a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._-]*$ ]] || { echo "refusing: package.json's name $name isn't an npm package name"; exit 1; }
pack="\${name#@}"
pack="\${pack/\\//-}-\${TAG#v}.tgz"
mkdir "$RUNNER_TEMP/signed"
cp "$RUNNER_TEMP/pack/package.tgz" "$RUNNER_TEMP/signed/$pack"
echo "pack=$pack" >> "$GITHUB_OUTPUT"
`;

const SIGNED_STEPS = [
  { name: 'Name the pack', id: 'pack', shell: 'bash', env: { TAG: '${{ github.event.release.tag_name }}' }, run: NAME_PACK },
  { uses: 'actions/attest-build-provenance@4d101475d8b20a2381f78447822ac1eab6504dd8', id: 'attest', with: { 'subject-path': '${{ runner.temp }}/signed/${{ steps.pack.outputs.pack }}' } },
  { name: 'Keep the bundle', shell: 'bash', env: { BUNDLE: '${{ steps.attest.outputs.bundle-path }}', PACK: '${{ steps.pack.outputs.pack }}' }, run: 'cp "$BUNDLE" "$RUNNER_TEMP/signed/$PACK.sigstore.json"' },
  { uses: 'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9', id: 'signed', with: { name: 'signed', path: '${{ runner.temp }}/signed/', 'if-no-files-found': 'error', 'retention-days': '1' } },
];

const ASSETS_STEPS = [
  { uses: 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1', with: { 'persist-credentials': 'false' } },
  { uses: 'actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333', with: { 'artifact-ids': '${{ needs.publish.outputs.artifact-id }}', 'merge-multiple': 'true', path: '${{ runner.temp }}/signed' } },
  { name: 'Attach the pair to the release', shell: 'bash', env: EVENT_ENV, run: 'node test/release/release-assets.mjs --tag "$TAG" --repo "$REPO" --commit "$SHA" --dir "$RUNNER_TEMP/signed"' },
];

const NPM_STEPS = [
  { uses: 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1', with: { 'persist-credentials': 'false' } },
  { uses: 'actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1', with: { 'node-version': '24', 'check-latest': 'true', 'package-manager-cache': 'false' } },
  { name: 'Publish the release\'s pack to npm', shell: 'bash', env: EVENT_ENV, run: 'node test/release/release-assets.mjs --npm --tag "$TAG" --repo "$REPO" --commit "$SHA" --min-npm 11.5.1' },
];

test('R15 package-check refuses a tarball carrying anything else or missing a kit file, and a dry run that differs; npm runs with no scripts and no config', () => {
  const base = JSON.parse(read(path.join(REPO, 'package.json')));
  const withTest = { ...base, files: [...base.files, 'test/'] };
  const fx1 = fixtureRepo('carries-test', { extra: { 'package.json': `${JSON.stringify(withTest, null, 2)}\n`, 'test/x.txt': 'x' } });
  const r1 = check(fx1, []);
  assert.equal(r1.status, 1, `R15 a file outside what the package carries: refused (${r1.err})`);
  assert.match(r1.err, /the tarball holds test\/x\.txt, outside what the package carries/, 'R15 says so');
  assert.ok(!fs.existsSync(path.join(fx1.d, 'out', 'package.tgz')), 'R15 no tarball at the publish path');
  const noProcess = { ...base, files: [...base.files, '!docs/devteam/process/'] };
  const fx2 = fixtureRepo('missing-kit-file', { extra: { 'package.json': `${JSON.stringify(noProcess, null, 2)}\n` } });
  const r2 = check(fx2, []);
  assert.equal(r2.status, 1, `R15 a kit file left out: refused (${r2.err})`);
  assert.match(r2.err, /the tarball is missing docs\/devteam\/process\//, 'R15 says so');
  assert.ok(!fs.existsSync(path.join(fx2.d, 'out', 'package.tgz')), 'R15 a kit file left out: no tarball at the publish path');
  // a fake npm first on PATH: it logs each call's arguments and npm_config_* variables, runs the real npm,
  // and with FAKE_NPM_DROP set leaves the last file out of a dry run's list
  const fx3 = fixtureRepo('fake-npm');
  const bin = path.join(fx3.d, 'bin');
  fs.mkdirSync(bin);
  const realNpm = execFileSync('sh', ['-c', 'command -v npm'], { encoding: 'utf8' }).trim();
  const log = path.join(fx3.d, 'npm-log.jsonl');
  fs.writeFileSync(path.join(bin, 'npm'), `#!${process.execPath}
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const a = process.argv.slice(2);
const cfg = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^npm_config_/i.test(k)));
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ a, cfg }) + '\\n');
const r = spawnSync(${JSON.stringify(realNpm)}, a, { encoding: 'utf8', env: process.env });
let out = r.stdout;
if (process.env.FAKE_NPM_DROP && a.includes('--dry-run')) { const j = JSON.parse(out); j[0].files.pop(); out = JSON.stringify(j); }
if (process.env.FAKE_NPM_TGZ && !a.includes('--dry-run') && r.status === 0) { const d = a[a.indexOf('--pack-destination') + 1]; for (const f of fs.readdirSync(d)) if (f.endsWith('.tgz')) fs.copyFileSync(process.env.FAKE_NPM_TGZ, require('node:path').join(d, f)); }
process.stdout.write(out); process.stderr.write(r.stderr); process.exit(r.status ?? 1);
`, { mode: 0o755 });
  const hostile = { PATH: `${bin}${path.delimiter}${process.env.PATH}`, npm_config_registry: 'http://127.0.0.1:9/', NPM_CONFIG_IGNORE_SCRIPTS: 'false' };
  const r3 = check(fx3, [], { extraEnv: { ...hostile, FAKE_NPM_DROP: '1' } });
  assert.equal(r3.status, 1, `R15 a dry run that differs: refused (${r3.err})`);
  assert.match(r3.err, /npm pack --dry-run listed \d+ files and the tarball holds \d+: they differ/, 'R15 says so');
  assert.ok(!fs.existsSync(path.join(fx3.d, 'out', 'package.tgz')), 'R15 a dry run that differs: no tarball at the publish path');
  const calls = read(log).trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(calls.some((c) => c.a.includes('pack')), 'R15 npm pack ran through the fake');
  for (const c of calls) {
    assert.ok(c.a.includes('--ignore-scripts'), `R15 --ignore-scripts on npm ${c.a.join(' ')}`);
    assert.deepEqual(Object.keys(c.cfg).sort(), ['npm_config_globalconfig', 'npm_config_userconfig'], `R15 no npm_config_* but the two empty files on npm ${c.a.join(' ')}`);
    assert.notEqual(c.cfg.npm_config_userconfig, c.cfg.npm_config_globalconfig, 'R15 two files');
    for (const f of Object.values(c.cfg)) assert.equal(read(f), '', `R15 ${f} is empty`);
  }
  for (const [i, bad] of ['other/x.txt', 'package/../x.txt', 'package//x.txt'].entries()) {
    const fx = fixtureRepo(`outside-${i}`);
    const swap = path.join(fx.d, 'swap.tgz');
    fs.writeFileSync(swap, tgz([{ name: bad, body: 'x' }]));
    const r = check(fx, [], { extraEnv: { PATH: hostile.PATH, FAKE_NPM_TGZ: swap } });
    assert.equal(r.status, 1, `R15 an entry ${bad}: refused (${r.err})`);
    assert.match(r.err, /, outside package\/$/m, `R15 an entry ${bad}: says so`);
    assert.ok(!fs.existsSync(path.join(fx.d, 'out', 'package.tgz')), `R15 an entry ${bad}: no tarball at the publish path`);
  }
  // an alpha file the alpha staged, with other bytes; and one it never staged (final-1 F1)
  for (const [i, [what, entry, says]] of [
    ['an alpha file whose bytes differ', { name: 'package/docs/devteam/alpha/dashboard/index.html', body: 'not the staged bytes' }, /^package-check: refusing: the tarball's docs\/devteam\/alpha\/dashboard\/index\.html differs from the alpha's$/m],
    ['an alpha file the alpha didn\'t stage', { name: 'package/docs/devteam/alpha/dashboard/extra.html', body: 'x' }, /^package-check: refusing: the tarball holds docs\/devteam\/alpha\/dashboard\/extra\.html, which the alpha didn't stage$/m],
  ].entries()) {
    const fx = fixtureRepo(`alpha-swap-${i}`, { apps: ['dashboard'] });
    const swap = path.join(fx.d, 'swap.tgz');
    fs.writeFileSync(swap, tgz([entry]));
    const r = check(fx, ['--alpha', alphaDir(fx.d, { apps: ['dashboard'] }), '--apps', alphaDir(path.join(fx.d, 'root-build'), { apps: ['dashboard'] })], { extraEnv: { PATH: hostile.PATH, FAKE_NPM_TGZ: swap } });
    assert.equal(r.status, 1, `R15 ${what}: refused (${r.err})`);
    assert.match(r.err, says, `R15 ${what}: says so`);
    assert.ok(!fs.existsSync(path.join(fx.d, 'out', 'package.tgz')), `R15 ${what}: no tarball at the publish path`);
  }
});

test('W1 publish: contents: read, id-token: write and attestations: write only, in npm-publish; after the check it names, attests and uploads the pair as one artifact whose id it outputs; no npm publish', () => {
  const p = wf().jobs.publish;
  assert.deepEqual(p.permissions, { contents: 'read', 'id-token': 'write', attestations: 'write' }, 'W1 the rights: today\'s, and attestations: write');
  assert.equal(p.environment, 'npm-publish', 'W1 npm-publish');
  assert.equal(p.needs, 'build', 'W1 after build');
  assert.equal(p.if, RELEASE_IF, 'W1 a full release here only');
  assert.deepEqual(p.outputs, { 'artifact-id': '${{ steps.signed.outputs.artifact-id }}' }, 'W1 the artifact id is the job\'s output');
  assert.deepEqual(Object.keys(p).sort(), ['environment', 'if', 'needs', 'outputs', 'permissions', 'runs-on', 'steps', 'timeout-minutes'], 'W1 nothing else in the job');
  const attest = p.steps.find((s) => s.uses?.startsWith('actions/attest-build-provenance@'));
  assert.match(attest?.uses ?? '', PIN, 'W1 attest-build-provenance pinned by a 40-hex commit');
  assert.deepEqual(p.steps, [...PUBLISH_STEPS.slice(0, 5), ...SIGNED_STEPS], 'W1 the publish job\'s steps, exactly');
  assert.doesNotMatch(runs(p), /npm publish/, 'W1 publish no longer publishes to npm');
  assert.doesNotMatch(runs(p), /npm (ci|install|i|run|exec|rebuild)\b|npx |DEVTEAM_BASE_PATH/, 'W1 no npm ci and no build (R5)');
  assert.equal(p.steps.find((s) => s.uses?.startsWith('actions/checkout@'))?.with?.['fetch-depth'], '0', 'W1 the tag is fetched (R5)');
  assert.deepEqual(p.steps.filter((s) => s.uses?.startsWith('actions/download-artifact@')).map((s) => s.with), [{ pattern: 'alpha', 'merge-multiple': 'true', path: '${{ runner.temp }}/alpha' }, { pattern: 'apps', 'merge-multiple': 'true', path: '${{ runner.temp }}/apps' }], 'W1 it downloads only the alpha and the apps (R5)');
});

test('W1b Name the pack, run as Actions runs it: npm pack\'s name for package.json\'s name at the tag\'s version, the checked bytes, and the name as an output', () => {
  const step = wf().jobs.publish.steps.find((s) => s.name === 'Name the pack');
  assert.ok(step, 'W1b publish has a Name the pack step');
  for (const [name, want] of [['@sanctuarycomputer/devteam', 'sanctuarycomputer-devteam-1.2.3.tgz'], ['plain-name', 'plain-name-1.2.3.tgz']]) {
    const d = scratch('name-pack');
    const temp = path.join(d, 'temp');
    fs.mkdirSync(path.join(temp, 'pack'), { recursive: true });
    fs.writeFileSync(path.join(temp, 'pack', 'package.tgz'), 'the checked bytes');
    fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name }));
    const out = path.join(d, 'out.txt');
    const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', step.run], { cwd: d, env: { ...env(d), TAG: 'v1.2.3', RUNNER_TEMP: temp, GITHUB_OUTPUT: out }, encoding: 'utf8' });
    assert.equal(r.status, 0, `W1b ${name}: runs (${r.stderr}${r.stdout})`);
    assert.deepEqual(fs.readdirSync(path.join(temp, 'signed')), [want], `W1b ${name}: the pack is named ${want}`);
    assert.equal(read(path.join(temp, 'signed', want)), 'the checked bytes', `W1b ${name}: byte for byte the checked tarball`);
    assert.equal(read(out), `pack=${want}\n`, `W1b ${name}: the name is the step's output`);
  }
  for (const name of ['@Bad/Name', '../x', '@a/b/c']) {
    const d = scratch('name-pack-bad');
    fs.mkdirSync(path.join(d, 'temp', 'pack'), { recursive: true });
    fs.writeFileSync(path.join(d, 'temp', 'pack', 'package.tgz'), 'x');
    fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name }));
    const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', step.run], { cwd: d, env: { ...env(d), TAG: 'v1.2.3', RUNNER_TEMP: path.join(d, 'temp'), GITHUB_OUTPUT: path.join(d, 'out.txt') }, encoding: 'utf8' });
    assert.equal(r.status, 1, `W1b ${name}: refused`);
    assert.match(r.stdout, /^refusing: package\.json's name .* isn't an npm package name$/m, `W1b ${name}: says so`);
  }
});

test('W2 the workflow has a concurrency group per tag that never cancels a run in progress; no job has its own', () => {
  const w = wf();
  assert.deepEqual(w.concurrency, { group: 'release-${{ github.event.release.tag_name || github.ref }}', 'cancel-in-progress': 'false' }, 'W2 one group per tag');
  for (const [name, job] of Object.entries(w.jobs)) assert.equal(job.concurrency, undefined, `W2 ${name} has no concurrency of its own`);
});

test('W3 assets: needs publish, contents: write and actions: read only, checkout and download-artifact by 40-hex sha (artifact-ids from publish), then release-assets.mjs', () => {
  const a = wf().jobs.assets;
  assert.ok(a, 'W3 an assets job');
  assert.equal(a.needs, 'publish', 'W3 after publish');
  assert.equal(a.if, RELEASE_IF, 'W3 a full release here only');
  assert.deepEqual(a.permissions, { contents: 'write', actions: 'read' }, 'W3 exactly contents: write and actions: read');
  assert.equal(a.environment, undefined, 'W3 no environment');
  assert.deepEqual(Object.keys(a).sort(), ['if', 'needs', 'permissions', 'runs-on', 'steps', 'timeout-minutes'], 'W3 nothing else in the job');
  assert.deepEqual(uses(a).map((u) => u.split('@')[0]), ['actions/checkout', 'actions/download-artifact'], 'W3 only checkout and download-artifact');
  for (const u of uses(a)) assert.match(u, PIN, `W3 ${u} pinned by a 40-hex commit`);
  assert.deepEqual(a.steps, ASSETS_STEPS, 'W3 the assets job\'s steps, exactly');
});

test('W4 npm: needs assets, only under vars.NPM_PUBLISH == \'true\', id-token: write in npm-publish, node 24\'s npm at 11.5.1 or newer, the --npm run', () => {
  const n = wf().jobs.npm;
  assert.ok(n, 'W4 an npm job');
  assert.equal(n.needs, 'assets', 'W4 after assets');
  assert.equal(n.if, `vars.NPM_PUBLISH == 'true' && ${RELEASE_IF}`, 'W4 only when NPM_PUBLISH is true, on a full release here');
  assert.equal(n.environment, 'npm-publish', 'W4 npm-publish');
  assert.deepEqual(n.permissions, { contents: 'read', 'id-token': 'write' }, 'W4 id-token: write, and contents: read to read the release');
  assert.deepEqual(Object.keys(n).sort(), ['environment', 'if', 'needs', 'permissions', 'runs-on', 'steps', 'timeout-minutes'], 'W4 nothing else in the job');
  for (const u of uses(n)) assert.match(u, PIN, `W4 ${u} pinned by a 40-hex commit`);
  assert.deepEqual(n.steps.at(-1)?.env, EVENT_ENV, 'W4 its step maps GH_TOKEN, TAG, SHA and REPO to the event');
  assert.deepEqual(n.steps, NPM_STEPS, 'W4 the npm job\'s steps, exactly');
});

test('W5 build and check keep contents: read only; the jobs are assets, build, check, npm and publish', () => {
  const w = wf();
  assert.deepEqual(w.jobs.build.permissions, { contents: 'read' }, 'W5 build: contents: read');
  assert.deepEqual(w.jobs.check.permissions, { contents: 'read' }, 'W5 check: contents: read');
  assert.deepEqual(w.jobs.check.steps, CHECK_STEPS, 'W5 check\'s steps unchanged');
  assert.deepEqual(Object.keys(w.jobs).sort(), ['assets', 'build', 'check', 'deploy', 'npm', 'publish'], 'W5 the jobs');
});

test('W6 on a pull request only build and check run: publish, assets and npm each need a release event', () => {
  const w = wf();
  for (const name of ['publish', 'assets', 'npm']) assert.ok(w.jobs[name], `W6 a ${name} job`);
  for (const name of ['publish', 'assets']) assert.match(w.jobs[name].if, /^github\.event_name == 'release' && /, `W6 ${name} needs a release event`);
  assert.match(w.jobs.npm.if, /^vars\.NPM_PUBLISH == 'true' && github\.event_name == 'release' && /, 'W6 npm needs a release event');
  assert.equal(w.jobs.check.if, "github.event_name == 'pull_request'", 'W6 check runs on a PR');
});

test('R16 a root LICENSE the tag holds is packed byte for byte (npm always packs one), and a changed or untagged one is refused', () => {
  const fx = fixtureRepo('license', { extra: { LICENSE: 'the licence text\n' } });
  const r = check(fx, []);
  assert.equal(r.status, 0, `R16 packs with a LICENSE (${r.err})`);
  assert.ok(read(path.join(fx.d, 'out', 'files.txt')).split('\n').includes('LICENSE'), 'R16 files.txt lists LICENSE');
  assert.equal(untar(cliRead(fs.readFileSync, fs, path.join(fx.d, 'out', 'package.tgz'))).get('package/LICENSE').toString('utf8'), 'the licence text\n', 'R16 the tarball\'s LICENSE is the tag\'s');
  for (const [what, change, says] of [
    ['a changed LICENSE', (repo) => fs.appendFileSync(path.join(repo, 'LICENSE'), 'x'), /^package-check: refusing: the tarball's LICENSE differs from refs\/tags\/v1\.2\.3's tree$/m],
    ['a LICENSE the tag lacks', (repo) => fs.writeFileSync(path.join(repo, 'LICENSE'), 'x'), /^package-check: refusing: the tarball holds LICENSE, which isn't in refs\/tags\/v1\.2\.3's tree$/m],
  ]) {
    // the tag holds a LICENSE for the first case, and none for the second (the fixture copies this checkout's)
    const f = fixtureRepo(`license-${what.replaceAll(' ', '-')}`, what === 'a changed LICENSE' ? { extra: { LICENSE: 'the licence text\n' } } : { before: (repo) => fs.rmSync(path.join(repo, 'LICENSE'), { force: true }) });
    change(f.repo);
    const rr = check(f, []);
    assert.equal(rr.status, 1, `R16 ${what}: refused (${rr.err})`);
    assert.match(rr.err, says, `R16 ${what}: names it`);
    assert.ok(!fs.existsSync(path.join(f.d, 'out', 'package.tgz')), `R16 ${what}: no tarball at the publish path`);
  }
});
