// kit-954: the root package.json, .github/workflows/release.yml and test/release/package-check.mjs, the
// check release.yml's publish job runs before it publishes the kit to npm. Checks are numbered as in the
// ticket's spec (R1 to R15, and R7b).
// The split tree's copy (kit-1777): the package is layout 2, so each test states the command (the bin), the
// apps built at the root (the apps artifact, --apps) and the deploy job, under main's test names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { check, CHECK_STEPS as MAIN_CHECK_STEPS, fixtureRepo, read, REPO, runs, SETUP, SUMMARY, wf, wfText } from './lib/kit-1202-release-workflow.mjs';

// layout 2: the check job downloads the apps too, and stages them with --apps
const APPS_DOWNLOAD = { uses: 'actions/download-artifact@v4', with: { pattern: 'apps', 'merge-multiple': 'true', path: '${{ runner.temp }}/apps' } };
const CHECK_STEPS = [
  MAIN_CHECK_STEPS[0],
  ...SETUP,
  APPS_DOWNLOAD,
  { name: 'Check the package', shell: 'bash', run: `set -euo pipefail\nnode test/release/package-check.mjs --tag v0.0.0 --tree HEAD --alpha "$RUNNER_TEMP/alpha" --apps "$RUNNER_TEMP/apps" --out "$RUNNER_TEMP/pack" --min-npm 11.5.1\n${SUMMARY}` },
];
const RELEASE_ONLY = "github.event_name == 'release' && github.repository == 'sanctuarycomputer/devteam' && !github.event.release.prerelease";
const BIN = { devteam: 'docs/devteam/scripts/cli.mjs' };

// ---- R1: the root package.json -------------------------------------------------------------------
test('R1 package.json names @sanctuarycomputer/devteam, no dependencies, no bin, files docs/devteam/ less project/ and run/, layout 1', () => {
  const p = JSON.parse(read(path.join(REPO, 'package.json')));
  assert.equal(p.name, '@sanctuarycomputer/devteam', 'R1 the name');
  assert.deepEqual(p.dependencies, {}, 'R1 "dependencies": {}');
  for (const k of ['devDependencies', 'peerDependencies', 'optionalDependencies', 'bundleDependencies', 'bundledDependencies']) assert.equal(p[k], undefined, `R1 no ${k}`);
  assert.deepEqual(p.bin, BIN, 'R1 the command: bin devteam -> docs/devteam/scripts/cli.mjs');
  assert.ok(fs.existsSync(path.join(REPO, p.bin.devteam)), 'R1 the bin is a file of the checkout');
  assert.equal(p.scripts, undefined, 'R1 no scripts');
  assert.deepEqual(p.files, ['docs/devteam/', '!docs/devteam/project/', '!docs/devteam/run/'], 'R1 files: docs/devteam/ less project/ and run/');
  assert.deepEqual(p.devteam, { layout: 2 }, 'R1 "devteam": { "layout": 2 }');
  assert.equal(p.repository?.url, 'git+https://github.com/sanctuarycomputer/devteam.git', 'R1 the repository the trusted publisher and provenance name');
});

// ---- R2 to R6: release.yml -----------------------------------------------------------------------
test('R2 release.yml runs on release: published, only a full release in sanctuarycomputer/devteam, and on pull_request for its own paths', () => {
  const w = wf();
  assert.deepEqual(w.on.release, { types: ['published'] }, 'R2 release: published');
  assert.deepEqual(w.on.pull_request, { paths: ['.github/workflows/release.yml', '.github/workflows/box-deploy.yml', 'package.json', 'apps/**', 'test/release/**'] }, 'R2 pull_request paths');
  assert.deepEqual(Object.keys(w.on).sort(), ['pull_request', 'release'], 'R2 no other trigger');
  assert.deepEqual(w.permissions, {}, 'R2 no permission by default');
  assert.deepEqual(Object.keys(w).sort(), ['concurrency', 'jobs', 'name', 'on', 'permissions'], 'R2 nothing else at the top (no env or defaults that reach every job)');
  assert.equal(w.jobs.publish.if, "github.event_name == 'release' && github.repository == 'sanctuarycomputer/devteam' && !github.event.release.prerelease", 'R2 publish: a full release, here only');
  assert.equal(w.jobs.build.if, "github.event_name == 'pull_request' || (github.repository == 'sanctuarycomputer/devteam' && !github.event.release.prerelease)", 'R2 build: a PR, or a full release here');
});

test('R3 on a pull_request the publish job is skipped and check runs the same package check', () => {
  const w = wf();
  assert.deepEqual(Object.keys(w.jobs).sort(), ['assets', 'build', 'check', 'deploy', 'npm', 'publish'], 'R3 the jobs');
  assert.match(w.jobs.publish.if, /^github\.event_name == 'release' && /, 'R3 publish runs only on a release');
  assert.equal(w.jobs.check.if, "github.event_name == 'pull_request'", 'R3 check runs only on a PR');
  assert.equal(w.jobs.check.needs, 'build', 'R3 check needs build');
  assert.deepEqual(w.jobs.check.permissions, { contents: 'read' }, 'R3 check: contents: read only');
  assert.equal(w.jobs.check.environment, undefined, 'R3 check: no environment');
  assert.match(runs(w.jobs.check), /^node test\/release\/package-check\.mjs --tag v0\.0\.0 --tree HEAD --alpha "\$RUNNER_TEMP\/alpha" --apps "\$RUNNER_TEMP\/apps" --out "\$RUNNER_TEMP\/pack" --min-npm 11\.5\.1$/m, 'R3 check runs package-check, staging the apps');
  assert.match(runs(w.jobs.check), /cat "\$RUNNER_TEMP\/pack\/files\.txt"; echo '```'; \} >> "\$GITHUB_STEP_SUMMARY"/, 'R3 the packed file list in the summary');
  assert.deepEqual(w.jobs.check.steps, CHECK_STEPS, 'R3 the check job\'s steps, exactly');
  // the deploy job: box-deploy.yml called after assets, and after npm unless npm was skipped, on a full release
  const d = w.jobs.deploy;
  assert.deepEqual(d, {
    if: `\${{ !cancelled() && needs.assets.result == 'success' && (needs.npm.result == 'success' || needs.npm.result == 'skipped') && ${RELEASE_ONLY} }}`,
    needs: ['assets', 'npm'],
    permissions: { contents: 'read', actions: 'read' },
    uses: './.github/workflows/box-deploy.yml',
    secrets: { RENDER_DEPLOY_HOOK: '${{ secrets.RENDER_DEPLOY_HOOK }}' },
  }, 'R3 deploy calls box-deploy.yml after assets and npm, on a full release here, passing only the hook');
});

test('R4 build: contents: read only, no secrets, builds each apps/<app>/ with npm ci --ignore-scripts and npm run build at /next, uploads only out/', () => {
  const w = wf();
  const b = w.jobs.build;
  assert.deepEqual(b.permissions, { contents: 'read' }, 'R4 contents: read only');
  assert.equal(b.environment, undefined, 'R4 no environment');
  const text = JSON.stringify(b);
  assert.doesNotMatch(text, /\bsecrets\b|id-token|NODE_AUTH_TOKEN|NPM_TOKEN/, 'R4 no secret and no token');
  const r = runs(b);
  assert.match(r, /for pj in apps\/\*\/package\.json; do/, 'R4 each apps/<app>/ present');
  assert.match(r, /\(cd "apps\/\$app" && npm ci --ignore-scripts && DEVTEAM_BASE_PATH=\/next npm run build\)/, 'R4 npm ci --ignore-scripts, then npm run build at /next');
  assert.match(r, /cp -R "apps\/\$app\/out" "\$RUNNER_TEMP\/alpha\/\$app"/, 'R4 only out/ is staged');
  // layout 2: each app again at the root, from a fresh out/, staged as the apps
  assert.match(r, /rm -rf "apps\/\$app\/out"\n\s*\(cd "apps\/\$app" && DEVTEAM_BASE_PATH= npm run build\)\n\s*cp -R "apps\/\$app\/out" "\$RUNNER_TEMP\/apps\/\$app"/, 'R4 each app built again with DEVTEAM_BASE_PATH empty, from a fresh out/, staged as the apps');
  const up = b.steps.filter((s) => s.uses?.startsWith('actions/upload-artifact@'));
  assert.equal(up.length, 2, 'R4 two uploads');
  assert.deepEqual(up.map((s) => s.with), [
    { name: 'alpha', path: '${{ runner.temp }}/alpha/', 'if-no-files-found': 'ignore', 'retention-days': '1' },
    { name: 'apps', path: '${{ runner.temp }}/apps/', 'if-no-files-found': 'ignore', 'retention-days': '1' },
  ], 'R4 it uploads only the staged out/ folders: the alpha, and the apps');
  assert.equal(b.steps.find((s) => s.uses?.startsWith('actions/checkout@'))?.with?.['persist-credentials'], 'false', 'R4 no token left in the checkout');
});

test('R6 the newest Node 24 in every job but assets (which runs no npm), no cache; no npm token or secret read anywhere in the file', () => {
  const w = wf();
  assert.equal(w.jobs.deploy.steps, undefined, 'R6 deploy is a call: no steps, no Node of its own');
  for (const [name, job] of Object.entries(w.jobs)) {
    if (name === 'deploy') continue;
    const sn = job.steps.filter((s) => s.uses?.startsWith('actions/setup-node@'));
    assert.equal(sn.length, name === 'assets' ? 0 : 1, `R6 ${name}: ${name === 'assets' ? 'no setup-node' : 'one setup-node'}`);
    if (sn.length) assert.deepEqual(sn[0].with, { 'node-version': '24', 'check-latest': 'true', 'package-manager-cache': 'false' }, `R6 ${name}: the newest Node 24, no cache, and no registry-url (which writes an .npmrc that reads a token)`);
  }
  // layout 2: the one secret is the box's deploy hook, which deploy passes box-deploy.yml by name
  const HOOK = '    secrets:\n      RENDER_DEPLOY_HOOK: ${{ secrets.RENDER_DEPLOY_HOOK }}\n';
  const text = wfText().replace(/^\s*#.*$/gm, '');
  assert.equal(text.split(HOOK).length, 2, 'R6 deploy passes the hook, once');
  assert.doesNotMatch(text.replace(HOOK, ''), /\bsecrets\b|NODE_AUTH_TOKEN|NPM_TOKEN|_authToken|registry-url/, 'R6 no token, no secret');
});

test('R7 it refuses a package.json declaring any dependency', () => {
  const base = JSON.parse(read(path.join(REPO, 'package.json')));
  for (const [what, change] of [
    ['dependencies', { dependencies: { leftpad: '1.0.0' } }],
    ['devDependencies', { devDependencies: { leftpad: '1.0.0' } }],
    ['peerDependencies', { peerDependencies: { leftpad: '1.0.0' } }],
    ['optionalDependencies', { optionalDependencies: { leftpad: '1.0.0' } }],
    ['bundleDependencies', { bundleDependencies: ['leftpad'] }],
    ['bundledDependencies', { bundledDependencies: ['leftpad'] }],
  ]) {
    const fx = fixtureRepo(`dep-${what}`, { extra: { 'package.json': `${JSON.stringify({ ...base, ...change }, null, 2)}\n` } });
    const r = check(fx, []);
    assert.equal(r.status, 1, `R7 ${what}: refused (${r.err})`);
    assert.match(r.err, new RegExp(`^package-check: refusing: package\\.json declares ${what} `, 'm'), `R7 ${what}: names it`);
  }
});

test('R7b it refuses a package.json with no dependencies key, a bin or scripts', () => {
  const base = JSON.parse(read(path.join(REPO, 'package.json')));
  const { dependencies, ...noDeps } = base;
  for (const [what, pkg, says] of [
    ['no dependencies key', noDeps, /^package-check: refusing: package\.json has no "dependencies": \{\}$/m],
    // layout 2 carries exactly its bin; another one, and any bin on layout 1, is refused
    ['a bin', { ...base, bin: { devteam: 'docs/devteam/scripts/devteam.mjs' } }, /^package-check: refusing: package\.json's bin is \{"devteam":"docs\/devteam\/scripts\/devteam\.mjs"\}: layout 2's is \{"devteam":"docs\/devteam\/scripts\/cli\.mjs"\}$/m],
    ['a bin on layout 1', { ...base, devteam: { layout: 1 } }, /^package-check: refusing: package\.json declares a bin$/m],
    ['scripts', { ...base, scripts: { postinstall: 'node x.js' } }, /^package-check: refusing: package\.json declares scripts$/m],
  ]) {
    const fx = fixtureRepo(`pkg-${what.replaceAll(' ', '-')}`, { extra: { 'package.json': `${JSON.stringify(pkg, null, 2)}\n` } });
    const r = check(fx, []);
    assert.equal(r.status, 1, `R7b ${what}: refused (${r.err})`);
    assert.match(r.err, says, `R7b ${what}: says so`);
  }
});
