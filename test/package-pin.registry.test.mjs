// package pin (kit-955, kit-install@1, decision 2 of kit-package-dist): the pin pair written from the
// registry's manifest, npmRun's calling rules, the best-effort skips and their finding, chore start's
// call for a kit sync, and the .kit ignore line. Checks are numbered as in the ticket's spec (C1 to C10).
// Every run is against test/lib/fake-registry.mjs: a loopback registry and a fake npm first on PATH.
// This part: the pin written from the registry (C1 to C6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { kit } from './lib/kit.mjs';
import { startFakeRegistry, FIXTURES, NAME, PUBLIC } from './lib/fake-registry.mjs';
import { setup } from './lib/kit-1204-package-pin.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { tmp, scratch, PAIR, GIT, packagePinPair, instance: unset, expected, SENTINEL, onMain } = await setup();
// main sets package_source npm: unset, GitHub's release is asked first (test/package-source-default.test.mjs)
const instance = (name) => { const I = unset(name); onMain(I, { package_source: 'npm' }); return I; };

test('C1 package pin <tag> writes the pair packagePinPair makes from the registry\'s manifest, layout from devteam.layout', async () => {
  const I = instance('c1');
  const reg = await startFakeRegistry();
  try {
    const env = reg.env(I.clean);
    for (const version of ['0.101.0', '1.0.0']) {
      const want = await expected(reg, version);
      const r = I.dt(['package', 'pin', `v${version}`], env);
      assert.equal(r.status, 0, `C1 v${version}: exit 0 (${r.stderr})`);
      assert.match(r.stdout, new RegExp(`package pin v${version.replace(/\./g, '\\.')}: pinned ${NAME}@${version.replace(/\./g, '\\.')} \\(layout ${want.layout}`), `C1 v${version}: the line names what it pinned`);
      assert.deepEqual(I.pair(), want.pair, `C1 v${version}: the pair is packagePinPair's, byte for byte`);
    }
    // the layout is the manifest's: 1.0.0's says 2, 0.101.0's 1
    assert.match(I.pair()['package.json'], /"layout": 2/, 'C1 v1.0.0 is layout 2, from its manifest');
    // the kit-952 fixture pair for 0.101.0 is the same bytes
    I.dt(['package', 'pin', 'v0.101.0'], env);
    for (const f of PAIR) assert.equal(I.pair()[f], cliRead(fs.readFileSync, fs, path.join(FIXTURES, 'pin', f), 'utf8'), `C1 ${f} for v0.101.0 is the fixture's`);
  } finally { await reg.close(); }
});

test('C2 package_name is read from main\'s settings, never the working tree\'s', async () => {
  const I = instance('c2');
  const reg = await startFakeRegistry();
  try {
    const env = reg.env(I.clean);
    // a working-tree name not on main is not read
    I.settle('package_name', '@acme/devteam');
    let r = I.dt(['package', 'pin', 'v0.101.0'], env);
    assert.equal(r.status, 0, `C2 a working-tree name: exit 0 (${r.stderr})`);
    assert.match(r.stdout, new RegExp(`pinned ${NAME}@0\\.101\\.0`), 'C2 the name pinned is main\'s, not the working tree\'s');
    // committed on main, it is the name npm is asked for
    I.g(['commit', '-qam', 'package_name']);
    I.g(['push', '-q', 'origin', 'main']);
    for (const f of PAIR) fs.rmSync(path.join(I.kitDir, f));
    r = I.dt(['package', 'pin', 'v0.101.0'], env);
    const views = reg.calls().filter((c) => c.argv[0] === 'view').map((c) => c.argv[1]);
    // the version first (then the package itself, after its E404: C5b)
    assert.equal(views.filter((v) => v.includes('@0.')).at(-1), '@acme/devteam@0.101.0', 'C2 npm view asks for main\'s package_name');
    assert.equal(r.status, 0, 'C2 an unpublished name is a skip');
    assert.deepEqual(I.pair(), { 'package.json': null, 'package-lock.json': null }, 'C2 nothing written');
  } finally { await reg.close(); }
});

test('C3 every npm call goes through npmRun: the registry forced, scripts off, npm config from the environment and the project dropped', async () => {
  const I = instance('c3');
  const reg = await startFakeRegistry({ fail: 'hostile-env' });
  try {
    // hostile-env (npm_config_*, NPM_CONFIG_*, a mixed case), one more mixed-case name of the test's own,
    // and .npmrc files in the project naming another registry
    const env = { ...reg.env(I.clean), Npm_Config_Registry: 'http://127.0.0.1:9/', nPm_CoNfIg_IgNoRe_ScRiPtS: 'false' };
    for (const d of [I.root, I.kitDir]) fs.writeFileSync(path.join(d, '.npmrc'), 'registry=http://127.0.0.1:9/\nignore-scripts=false\n');
    const r = I.dt(['package', 'pin', 'v0.101.0'], env);
    // each rule first, so a call that breaks one is named by it; then the fake took every call
    const calls = reg.calls();
    assert.ok(calls.some((c) => c.argv[0] === 'view'), 'C3 npm view was called');
    for (const c of calls) {
      assert.deepEqual(Object.keys(c.npm_env).sort(), ['npm_config_globalconfig', 'npm_config_userconfig'], `C3 only the two config files reach npm (${c.argv[0]})`);
      assert.notEqual(c.npm_env.npm_config_userconfig, c.npm_env.npm_config_globalconfig, 'C3 two different files');
      assert.deepEqual(c.argv.filter((a) => a.startsWith('--registry')), [`--registry=${reg.url}`], 'C3 exactly one --registry=, the test registry');
      assert.equal(c.argv.filter((a) => a === '--ignore-scripts').length, 1, `C3 --ignore-scripts once (${c.argv[0]})`);
      assert.equal(c.status, 0, `C3 the fake npm took ${c.argv.join(' ')}`);
    }
    assert.equal(r.status, 0, `C3 pinned under a hostile environment: ${r.stderr}${r.stdout}`);
  } finally { await reg.close(); }
});

test('C4 with DEVTEAM_NPM_REGISTRY unset npm is given the public registry; any value but a loopback URL stops the pin before npm runs', async () => {
  const I = instance('c4');
  const reg = await startFakeRegistry();
  try {
    const env = { ...reg.env(I.clean), npm_config_registry: reg.url };
    delete env.DEVTEAM_NPM_REGISTRY;
    I.dt(['package', 'pin', 'v0.101.0'], env);
    const view = reg.calls().find((c) => c.argv[0] === 'view');
    assert.ok(view, 'C4 npm view was called');
    assert.deepEqual(view.argv.filter((a) => a.startsWith('--registry')), [`--registry=${PUBLIC}`], 'C4 unset: the public registry, whatever the environment says');
    const before = reg.calls().length;
    for (const bad of ['http://localhost:1/', 'https://127.0.0.1:1/', 'http://127.0.0.1:0/', 'http://127.0.0.1:65536/', 'http://127.0.0.1:01/', `${reg.url}x`, reg.url.slice(0, -1), 'http://[::1]:1/']) {
      const r = I.dt(['package', 'pin', 'v0.101.0'], { ...reg.env(I.clean), DEVTEAM_NPM_REGISTRY: bad });
      assert.equal(r.status, 1, `C4 ${bad}: exit 1`);
      assert.match(r.stderr, /DEVTEAM_NPM_REGISTRY/, `C4 ${bad}: names the variable`);
    }
    assert.equal(reg.calls().length, before, 'C4 no npm call under a bad DEVTEAM_NPM_REGISTRY');
    assert.deepEqual(I.pair(), { 'package.json': null, 'package-lock.json': null }, 'C4 nothing written');
  } finally { await reg.close(); }
});

test('C5 unreachable, unpublished, no npm, an npm older than 9.5: the pair as it was, exit 0, the cause printed, logged and a finding', async () => {
  const I = instance('c5');
  const reg = await startFakeRegistry();
  const SENTINEL = { 'package.json': '{"sentinel":"package.json"}\n', 'package-lock.json': '{"sentinel":"lock"}\n' };
  // a PATH with git and no npm
  const noNpm = scratch('no-npm-bin');
  fs.symlinkSync(GIT, path.join(noNpm, 'git'));
  const cases = [
    { tag: 'v0.101.0', cause: 'unreachable', fail: 'unreachable' },
    { tag: 'v0.100.0', cause: 'unreachable', fail: 'server-error' },
    { tag: 'v9.9.9', cause: 'unpublished', fail: null },
    { tag: 'v0.99.0', cause: 'old-npm', fail: 'old-npm' },
    { tag: 'v1.0.0', cause: 'no-npm', fail: null, path: noNpm },
  ];
  try {
    // the 9.5 edge: an npm of the test's own that says its version and hands every other call to the fake
    const edge = (version) => {
      const bin = scratch(`npm-${version}`);
      fs.writeFileSync(path.join(bin, 'npm'), `#!${process.execPath}\nconst a = process.argv.slice(2);\nif (a[0] === '--version') { console.log(${JSON.stringify(version)}); process.exit(0); }\nconst r = require('node:child_process').spawnSync(${JSON.stringify(path.join(reg.bin, 'npm'))}, a, { stdio: 'inherit' });\nprocess.exit(r.status ?? 1);\n`, { mode: 0o755 });
      const base = reg.env(I.clean);
      return { ...base, PATH: `${bin}${path.delimiter}${base.PATH}` };
    };
    for (const f of PAIR) fs.writeFileSync(path.join(I.kitDir, f), SENTINEL[f]);
    let e = I.dt(['package', 'pin', 'v0.100.0'], edge('9.4.99'));
    assert.match(e.stdout, /skipped \(old-npm\): npm 9\.4\.99 is older than 9\.5/, 'C5 npm 9.4.99 is older than 9.5');
    assert.deepEqual(I.pair(), SENTINEL, 'C5 npm 9.4.99: both files as they were');
    e = I.dt(['package', 'pin', 'v0.100.0'], edge('9.5.0'));
    assert.match(e.stdout, /package pin v0\.100\.0: pinned/, `C5 npm 9.5.0 is new enough (${e.stderr})`);
    for (const f of PAIR) fs.rmSync(path.join(I.kitDir, f));
    for (const c of cases) {
      for (const f of PAIR) fs.writeFileSync(path.join(I.kitDir, f), SENTINEL[f]);
      await reg.fail(c.fail);
      const env = reg.env(I.clean);
      if (c.path) env.PATH = c.path;
      const r = I.dt(['package', 'pin', c.tag], env);
      assert.equal(r.status, 0, `C5 ${c.tag} ${c.fail ?? c.cause}: exit 0 (${r.stderr})`);
      assert.match(r.stdout, new RegExp(`package pin ${c.tag.replace(/\./g, '\\.')}: skipped \\(${c.cause}\\)`), `C5 ${c.tag}: prints the cause`);
      assert.deepEqual(I.pair(), SENTINEL, `C5 ${c.tag}: both files as they were`);
      const o = I.observations().filter((x) => x.kind === 'package-pin-skipped' && x.subject === `package:${c.tag}`).pop();
      assert.ok(o, `C5 ${c.tag}: an observation is logged`);
      assert.match(o.detail, new RegExp(`\\(${c.cause}\\)`), `C5 ${c.tag}: the observation names the cause`);
    }
    // absent files stay absent
    for (const f of PAIR) fs.rmSync(path.join(I.kitDir, f));
    await reg.fail('unreachable');
    I.dt(['package', 'pin', 'v0.101.0'], reg.env(I.clean));
    assert.deepEqual(I.pair(), { 'package.json': null, 'package-lock.json': null }, 'C5 no pair before, none after');
    await reg.fail(null);
    const env = reg.env(I.clean);
    const fs1 = I.findings(env);
    for (const c of cases) {
      const f = fs1.find((x) => x.subject === c.tag);
      assert.ok(f, `C5 ${c.tag}: the supervisor's findings show it`);
      assert.equal(f.severity, 'medium', `C5 ${c.tag}: a medium finding`);
      assert.match(f.detail, new RegExp(`\\(${c.cause}\\)`), `C5 ${c.tag}: the finding names the cause`);
    }
    // a pin of the tag written since clears its finding
    const r = I.dt(['package', 'pin', 'v0.101.0'], env);
    assert.equal(r.status, 0, `C5 the pin, reachable again: ${r.stderr}`);
    assert.ok(!I.findings(env).some((x) => x.subject === 'v0.101.0'), 'C5 a written pin clears its tag\'s finding');
  } finally { await reg.close(); }
});

test('C5b a package never published on the registry: a skip named never-published, logged, and no finding; one version published and the finding is back', async () => {
  // the fleets' case (daily review 2026-12-05): package_source npm (then the default), and the package itself not on
  // npm, so every kit sync logged package-pin-skipped (unpublished) as a medium finding nobody can clear
  const I = instance('c5b');
  const reg = await startFakeRegistry();
  try {
    const env = reg.env(I.clean);
    I.settle('package_name', '@acme/devteam');
    I.g(['commit', '-qam', 'package_name']);
    I.g(['push', '-q', 'origin', 'main']);
    const r = I.dt(['package', 'pin', 'v0.101.0'], env);
    assert.equal(r.status, 0, `C5b never published: exit 0 (${r.stderr})`);
    assert.match(r.stdout, /package pin v0\.101\.0: skipped \(never-published\): no version of @acme\/devteam has ever been published/, 'C5b the line names the cause');
    assert.deepEqual(I.pair(), { 'package.json': null, 'package-lock.json': null }, 'C5b nothing written');
    const views = reg.calls().filter((c) => c.argv[0] === 'view').map((c) => c.argv.filter((a) => !a.startsWith('-')).slice(1).join(' '));
    assert.deepEqual(views, ['@acme/devteam@0.101.0', '@acme/devteam versions'], 'C5b the version is asked, then the package');
    const o = I.observations().filter((x) => x.kind === 'package-pin-skipped' && x.subject === 'package:v0.101.0').pop();
    assert.ok(o, 'C5b the skip is still logged');
    assert.equal(o.source_key, 'package-pin:v0.101.0:never-published', 'C5b under its own cause');
    assert.equal(o.severity, 1, 'C5b at severity 1');
    assert.equal(o.valence, 0, 'C5b and neutral');
    assert.deepEqual(I.findings(env), [], 'C5b no package-pin-skipped finding');
    // a version of the package published (main's name now the registry's), its tag not: the finding is back
    I.settle('package_name', NAME);
    I.g(['commit', '-qam', 'package_name back']);
    I.g(['push', '-q', 'origin', 'main']);
    const u = I.dt(['package', 'pin', 'v9.9.9'], env);
    assert.match(u.stdout, /skipped \(unpublished\)/, `C5b the package published, the version not: unpublished (${u.stderr})`);
    const f = I.findings(env).find((x) => x.subject === 'v9.9.9');
    assert.ok(f, 'C5b its finding is raised');
    assert.equal(f.severity, 'medium', 'C5b a medium finding');
    // a never-published skip of another tag, later: the older npm unpublished skip (the old kit's word for
    // a package not on npm) is quieted too
    I.settle('package_name', '@acme/devteam');
    I.g(['commit', '-qam', 'package_name again']);
    I.g(['push', '-q', 'origin', 'main']);
    const n = I.dt(['package', 'pin', 'v8.8.8'], env);
    assert.match(n.stdout, /skipped \(never-published\)/, `C5b v8.8.8 never published (${n.stderr})`);
    assert.deepEqual(I.findings(env), [], 'C5b an older unpublished skip is quieted by a newer never-published one');
  } finally { await reg.close(); }
});

test('C6 a tag that is not vX.Y.Z exits 1, asks npm nothing and writes nothing', async () => {
  const I = instance('c6');
  const reg = await startFakeRegistry();
  try {
    for (const tag of ['0.101.0', 'v0.101', 'v01.0.0', 'v0.101.0-rc.1', 'v0.101.0 ', 'V0.101.0', 'latest']) {
      const r = I.dt(['package', 'pin', tag], reg.env(I.clean));
      assert.equal(r.status, 1, `C6 ${JSON.stringify(tag)}: exit 1`);
      assert.match(r.stderr, /is not a release tag vX\.Y\.Z/, `C6 ${JSON.stringify(tag)}: says why`);
    }
    // a temp folder it can't make (spec-2 S2-1): exit 1 with the pin's line, never a stack trace
    const r = I.dt(['package', 'pin', 'v0.101.0'], { ...reg.env(I.clean), TMPDIR: path.join(I.base, 'no-such-tmp') });
    assert.equal(r.status, 1, `C6 an unusable TMPDIR: exit 1 (${r.stderr})`);
    assert.match(r.stderr, /package pin v0\.101\.0: can't make a folder under .*no-such-tmp/, 'C6 an unusable TMPDIR: the pin says so');
    assert.doesNotMatch(r.stderr, /\n\s+at /, 'C6 an unusable TMPDIR: no stack trace');
    // run from another git repo (a link's checkout has a docs/devteam too): refused, nothing written anywhere
    const other = scratch('other-repo');
    execFileSync('git', ['init', '-q', '-b', 'main', other]);
    fs.mkdirSync(path.join(other, 'docs', 'devteam'), { recursive: true });
    const o = I.dt(['package', 'pin', 'v0.101.0'], reg.env(I.clean), other);
    assert.equal(o.status, 1, `C6 from another repo: exit 1 (${o.stdout}${o.stderr})`);
    assert.match(o.stderr, /package pin runs in one of home's checkouts/, 'C6 from another repo: says where it runs');
    assert.deepEqual(I.pair(path.join(other, 'docs', 'devteam')), { 'package.json': null, 'package-lock.json': null }, 'C6 from another repo: nothing written there');
    assert.equal(reg.calls().length, 0, 'C6 npm is never called');
    assert.deepEqual(I.pair(), { 'package.json': null, 'package-lock.json': null }, 'C6 nothing written');
  } finally { await reg.close(); }
});
