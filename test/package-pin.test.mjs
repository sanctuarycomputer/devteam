// package pin (kit-955, kit-install@1, decision 2 of kit-package-dist): the pin pair written from the
// registry's manifest, npmRun's calling rules, the best-effort skips and their finding, chore start's
// call for a kit sync, and the .kit ignore line. Checks are numbered as in the ticket's spec (C1 to C10).
// Every run is against test/lib/fake-registry.mjs: a loopback registry and a fake npm first on PATH.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync, spawnSync } from 'node:child_process';
import { kit, bareProject } from './lib/kit.mjs';
import { startFakeRegistry, FIXTURES, NAME, PUBLIC } from './lib/fake-registry.mjs';
// kit-1053: package pin's GitHub form (kit-install@2), tests G1 to G8 below
import crypto from 'node:crypto';
import http from 'node:http';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { GITHUB_REPO, packName, releaseUrl } from './lib/fake-registry.mjs';

const SRC = fs.readFileSync(path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-package-pin-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
const PAIR = ['package.json', 'package-lock.json'];
const GIT = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();

// packagePinPair, loaded alone (as test/package-contract.test.mjs loads it)
function pinPairFn() {
  const a = SRC.indexOf('\nfunction packagePinPair(');
  assert.ok(a >= 0, 'devteam.mjs declares function packagePinPair');
  const b = SRC.indexOf('\n}\n', a);
  return vm.runInContext(`${SRC.slice(a, b + 2)}\npackagePinPair`, vm.createContext({}));
}
const packagePinPair = pinPairFn();

// A fixture instance: the kit copied in, init run, main pushed to a bare origin of its own.
// { syncOn }: a fixture whose kit has chore start's pin on, as the kit ships it since kit-957 (SYNC_PINS
// true; kit-955 shipped it false)
function instance(name, { syncOn = false } = {}) {
  const base = scratch(name);
  const origin = path.join(base, 'origin.git');
  const root = bareProject(base, 'pkg');
  if (syncOn) {
    const f = path.join(root, 'docs', 'devteam', 'scripts', 'devteam.mjs');
    assert.equal(fs.readFileSync(f, 'utf8').split('const SYNC_PINS = true;').length, 2, 'the kit declares SYNC_PINS true, once');
  }
  const g = (args, cwd = root) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  g(['remote', 'add', 'origin', origin]);
  g(['add', '-A']);
  g(['commit', '-qm', 'init']);
  g(['push', '-q', 'origin', 'main']);
  const kitDir = path.join(root, 'docs', 'devteam');
  // the environment a command runs with: no DEVTEAM_* of the machine's, a hub port of its own
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') || /^DEVTEAM_(TEST_.*|CGROUP|MEMINFO)$/.test(k)));
  // a HOME of its own (the fake registry's env() gives each run the registry's), a hub port of its own
  clean.HOME = path.join(base, 'home');
  fs.mkdirSync(clean.HOME);
  clean.DEVTEAM_HUB_PORT = '4999';
  const dt = (args, env, cwd = root) => {
    const r = spawnSync(process.execPath, [path.join(kitDir, 'scripts', 'devteam.mjs'), ...args], { cwd, env, encoding: 'utf8', timeout: 300000 });
    return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  const pair = (dir = kitDir) => Object.fromEntries(PAIR.map((f) => [f, fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : null]));
  const observations = () => {
    const dir = path.join(kitDir, 'run', 'log');
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((o) => o.type === 'observation');
  };
  const findings = (env) => {
    const r = dt(['metrics', '--json'], env);
    assert.equal(r.status, 0, `metrics --json: ${r.stderr}`);
    return JSON.parse(r.stdout).findings.filter((f) => f.kind === 'package-pin-skipped');
  };
  // main's settings with one key set, committed and pushed
  const settle = (key, value) => {
    const f = path.join(root, 'docs/devteam/project/settings.md');
    const txt = fs.readFileSync(f, 'utf8');
    const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
    const j = JSON.parse(m[1]);
    j[key] = value;
    fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
  };
  return { base, root, kitDir, g, clean, dt, pair, observations, findings, settle };
}
// the pair packagePinPair makes from the registry's manifest of NAME@version
async function expected(reg, version) {
  const r = await fetch(`${reg.url}${NAME.replace('/', '%2f')}/${version}`);
  assert.equal(r.status, 200, `the fake registry serves ${NAME}@${version}`);
  const m = await r.json();
  // spread: the function runs in a vm context of its own, whose objects have another prototype
  return { pair: { ...packagePinPair({ name: m.name, version: m.version, integrity: m.dist.integrity, resolved: m.dist.tarball, layout: m.devteam.layout }) }, layout: m.devteam.layout };
}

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
    for (const f of PAIR) assert.equal(I.pair()[f], fs.readFileSync(path.join(FIXTURES, 'pin', f), 'utf8'), `C1 ${f} for v0.101.0 is the fixture's`);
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
    assert.equal(views.at(-1), '@acme/devteam@0.101.0', 'C2 npm view asks for main\'s package_name');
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

test('C7 chore start devteam-sync-<tag> pins in the new worktree and prints the line; another slug pins nothing', async () => {
  const I = instance('c7', { syncOn: true });
  const reg = await startFakeRegistry();
  try {
    const env = { ...reg.env(I.clean), DEVTEAM_ROLE: 'supervisor' };
    const want = await expected(reg, '0.101.0');
    let r = I.dt(['chore', 'start', 'devteam-sync-v0.101.0'], env);
    assert.equal(r.status, 0, `C7 the chore starts: ${r.stderr}`);
    const wt = path.join(I.root, '.worktrees', 'chore-devteam-sync-v0.101.0');
    assert.equal(fs.realpathSync(r.stdout.trim()), fs.realpathSync(wt), 'C7 stdout is the worktree, as before');
    assert.match(r.stderr, /package pin v0\.101\.0: pinned @sanctuarycomputer\/devteam@0\.101\.0/, 'C7 the pin\'s line is printed');
    assert.deepEqual(I.pair(path.join(wt, 'docs', 'devteam')), want.pair, 'C7 the worktree holds the pair');
    assert.deepEqual(I.pair(), { 'package.json': null, 'package-lock.json': null }, 'C7 the main checkout is untouched');
    let calls = reg.calls().length;
    // started again, the worktree isn't new: no pin
    r = I.dt(['chore', 'start', 'devteam-sync-v0.101.0'], env);
    assert.equal(r.status, 0, `C7 the same chore again: ${r.stderr}`);
    assert.doesNotMatch(r.stderr, /package pin/, 'C7 a worktree not new prints no pin line');
    assert.equal(reg.calls().length, calls, 'C7 a worktree not new calls no npm');
    calls = reg.calls().length;
    r = I.dt(['chore', 'start', 'notes-pin'], env);
    assert.equal(r.status, 0, `C7 another chore starts: ${r.stderr}`);
    assert.doesNotMatch(r.stderr, /package pin/, 'C7 another slug prints no pin line');
    assert.equal(reg.calls().length, calls, 'C7 another slug calls no npm');
    assert.deepEqual(I.pair(path.join(I.root, '.worktrees', 'chore-notes-pin', 'docs', 'devteam')), { 'package.json': null, 'package-lock.json': null }, 'C7 another slug writes no pin');
  } finally { await reg.close(); }
});

test('C8 a pin that fails never stops the chore from starting', async () => {
  const I = instance('c8', { syncOn: true });
  const reg = await startFakeRegistry({ fail: 'unreachable' });
  try {
    const env = { ...reg.env(I.clean), DEVTEAM_ROLE: 'supervisor' };
    // fails: the pin command exits 1, and the line says the chore goes on
    for (const [slug, e, says, fails] of [
      ['devteam-sync-v0.100.0', env, /package pin v0\.100\.0: skipped \(unreachable\)/, false],
      ['devteam-sync-v0.99.0', { ...env, DEVTEAM_NPM_REGISTRY: 'http://localhost:1/' }, /DEVTEAM_NPM_REGISTRY/, true],
      ['devteam-sync-v1.0.0', { ...env }, null, false],
      ['devteam-sync-nightly', env, /is not a release tag vX\.Y\.Z/, true],
    ]) {
      if (says === null) {
        // npm missing: a PATH holding git alone
        const bin = scratch('git-only');
        fs.symlinkSync(GIT, path.join(bin, 'git'));
        e.PATH = bin;
      }
      const r = I.dt(['chore', 'start', slug], e);
      assert.equal(r.status, 0, `C8 ${slug}: the chore starts (${r.stderr})`);
      assert.ok(fs.existsSync(path.join(I.root, '.worktrees', `chore-${slug}`, 'docs', 'devteam', 'scripts', 'devteam.mjs')), `C8 ${slug}: its worktree is there`);
      assert.match(r.stderr, says ?? /skipped \(no-npm\)/, `C8 ${slug}: the pin's line says why`);
      assert.equal(/; the chore goes on\n/.test(r.stderr), fails, `C8 ${slug}: the line says the chore goes on only when the pin failed`);
      assert.deepEqual(I.pair(path.join(I.root, '.worktrees', `chore-${slug}`, 'docs', 'devteam')), { 'package.json': null, 'package-lock.json': null }, `C8 ${slug}: no pair written`);
    }
  } finally { await reg.close(); }
});

test('C9 the kit as shipped (SYNC_PINS true since kit-957): chore start devteam-sync-<tag> pins in the new worktree', async () => {
  assert.equal(SRC.split('const SYNC_PINS = true;').length, 2, 'C9 the kit ships SYNC_PINS true, once');
  assert.equal(SRC.split('const SYNC_PINS = false;').length, 1, 'C9 and never false');
  const I = instance('c8b');
  const reg = await startFakeRegistry();
  try {
    const r = I.dt(['chore', 'start', 'devteam-sync-v0.101.0'], { ...reg.env(I.clean), DEVTEAM_ROLE: 'supervisor' });
    assert.equal(r.status, 0, `C9 the chore starts: ${r.stderr}`);
    assert.match(r.stderr, /package pin v0\.101\.0: pinned/, "C9 the pin's line");
    assert.notDeepEqual(I.pair(path.join(I.root, '.worktrees', 'chore-devteam-sync-v0.101.0', 'docs', 'devteam')), { 'package.json': null, 'package-lock.json': null }, "C9 a pair in the sync's worktree");
  } finally { await reg.close(); }
});

test('C10 docs/devteam/.gitignore holds .kit beside run/: a file under .kit and a symlink named .kit are ignored', () => {
  const I = instance('c9');
  fs.mkdirSync(path.join(I.kitDir, '.kit', '0.101.0-abc'), { recursive: true });
  fs.writeFileSync(path.join(I.kitDir, '.kit', '0.101.0-abc', 'verified.json'), '{}\n');
  const ignored = (p) => spawnSync('git', ['check-ignore', '-q', '--no-index', p], { cwd: I.root }).status === 0;
  assert.ok(ignored('docs/devteam/.kit/0.101.0-abc/verified.json'), 'C10 a file under docs/devteam/.kit is ignored');
  assert.equal(I.g(['status', '--porcelain', '--untracked-files=all']), '', 'C10 git status shows nothing under .kit');
  fs.rmSync(path.join(I.kitDir, '.kit'), { recursive: true });
  fs.symlinkSync(scratch('elsewhere'), path.join(I.kitDir, '.kit'));
  assert.ok(ignored('docs/devteam/.kit'), 'C10 a symlink named .kit is ignored too');
  // and the kit's own file says it in those words
  const lines = fs.readFileSync(path.join(kit, '.gitignore'), 'utf8').split('\n');
  assert.ok(lines.includes('run/'), 'C10 run/ is still there');
  assert.ok(lines.includes('.kit'), 'C10 the line is .kit, with no slash');
});

// ---- kit-1053: the GitHub form (kit-install@2) ---------------------------------------------------
// With main's package_source github, package pin fetches <pack> from main's upstream_repo's release
// v<version> through githubAsset, reads it with packManifest, and writes packagePinPair's GitHub form.
// Checks are numbered as in the ticket's spec (G1 to G8).
const sri = (b) => `sha512-${crypto.createHash('sha512').update(b).digest('base64')}`;
const tgzOf = (v) => fs.readFileSync(path.join(FIXTURES, 'registry', `devteam-${v}.tgz`));
const assetPath = (version, repo = GITHUB_REPO) => `/${repo}/releases/download/v${version}/${packName(NAME, version)}`;
// the pair a GitHub-form pin of these bytes is
const ghPair = (version, bytes, layout, repo = GITHUB_REPO) => ({ ...packagePinPair({ name: NAME, version, integrity: sri(bytes), resolved: releaseUrl(repo, version, packName(NAME, version)), layout }) });
// main's settings with these keys set, committed and pushed
const onMain = (I, kv) => {
  for (const [k, v] of Object.entries(kv)) I.settle(k, v);
  I.g(['commit', '-qam', `settings ${Object.keys(kv).join(' ')}`]);
  I.g(['push', '-q', 'origin', 'main']);
};
// a github instance: main's package_source is github
const ghInstance = (name, extra = {}) => { const I = instance(name); onMain(I, { package_source: 'github', ...extra }); return I; };
const ghAsked = (reg) => reg.requests().filter((q) => q.url.includes('/releases/download/') || q.url.startsWith('/-/githubusercontent/'));
// the kit run without blocking this process, for a server of the test's own in it
const dtAsync = (I, args, env) => new Promise((resolve) => {
  const c = spawn(process.execPath, [path.join(I.kitDir, 'scripts', 'devteam.mjs'), ...args], { cwd: I.root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  c.stdout.on('data', (d) => { stdout += d; });
  c.stderr.on('data', (d) => { stderr += d; });
  const t = setTimeout(() => c.kill('SIGKILL'), 300000);
  c.on('close', (status) => { clearTimeout(t); resolve({ status, stdout, stderr }); });
});
// a fixture pack (0.101.0's) whose package/package.json is edit(its manifest), its description dropped
// and the JSON padded with spaces to the entry's own size, so every tar header stays node-tar's own
function craft(edit) {
  const tar = Buffer.from(zlib.gunzipSync(tgzOf('0.101.0')));
  for (let o = 0; o + 512 <= tar.length;) {
    const h = tar.subarray(o, o + 512);
    if (h.every((b) => b === 0)) break;
    const name = h.subarray(0, 100).toString('utf8').replace(/\0.*$/s, '');
    const size = parseInt(h.subarray(124, 136).toString('latin1').replace(/\0.*$/s, '').trim() || '0', 8);
    if (name === 'package/package.json') {
      const { description, ...old } = JSON.parse(tar.subarray(o + 512, o + 512 + size).toString('utf8'));
      const next = Buffer.from(JSON.stringify(edit(old)));
      assert.ok(next.length <= size, `craft: the edited manifest fits its entry (${next.length} of ${size} bytes)`);
      Buffer.concat([next, Buffer.alloc(size - next.length, ' ')]).copy(tar, o + 512);
      return zlib.gzipSync(tar);
    }
    o += 512 + Math.ceil(size / 512) * 512;
  }
  throw new Error('craft: no package/package.json in the fixture pack');
}
// a loopback "github.com" of the test's own: path -> bytes, 200 at once, else 404
async function packServer() {
  const packs = new Map();
  const asked = [];
  const s = http.createServer((req, res) => {
    asked.push({ url: req.url, authorization: req.headers.authorization ?? null });
    const b = packs.get(req.url);
    if (!b) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not Found'); }
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': b.length });
    res.end(b);
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${s.address().port}/`, packs, asked, close: () => new Promise((r) => { s.closeAllConnections?.(); s.close(r); }) };
}
const SENTINEL = { 'package.json': '{"sentinel":"package.json"}\n', 'package-lock.json': '{"sentinel":"lock"}\n' };
const plant = (I) => { for (const f of PAIR) fs.writeFileSync(path.join(I.kitDir, f), SENTINEL[f]); };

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
    // github in the working tree only: npm, as today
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
    // package_source unset on main: the default, npm, asking GitHub nothing
    const U = instance('g4-unset');
    const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(fs.readFileSync(path.join(U.root, 'docs/devteam/project/settings.md'), 'utf8'))[1];
    assert.equal('package_source' in JSON.parse(block), false, 'G4 a fresh instance\'s main sets no package_source');
    asked = ghAsked(reg).length;
    r = U.dt(['package', 'pin', 'v0.101.0'], reg.env(U.clean));
    assert.equal(r.status, 0, `G4 main unset: exit 0 (${r.stderr})`);
    assert.deepEqual(U.pair(), npmPair, 'G4 package_source unset: the npm form');
    assert.equal(ghAsked(reg).length, asked, 'G4 package_source unset asks GitHub nothing');
  } finally { await reg.close(); }
});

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

test('G8 a package_source that is neither github nor npm, or an upstream_repo that isn\'t <owner>/<repo>, exits 1 before any request', async () => {
  const I = instance('g8');
  const reg = await startFakeRegistry();
  try {
    const env = reg.env(I.clean);
    const cases = [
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
