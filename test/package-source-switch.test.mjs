// Switching back to npm (kit-1057; DIST-S7, design kit-package-dist revision 4, "Switching back to npm"
// step 3; kit-install@2). While main's package_source is github, `package pin <tag>` writes the GitHub
// form and then, best effort, asks npm for the same version: npm having it with the GitHub asset's
// integrity logs package-source-npm-ready, with another integrity package-source-differs.
// packagePinFindings turns the latest such observation into a low finding (ask the owner to set
// package_source back to npm) or a medium one (the sources differ, a tampering signal), reading only the
// log and main's settings. Once the owner's answer removes the setting, the next pin is npm's form, which merge verifies
// against the registry, and the GitHub install already in .kit stays verified and current until the new
// install switches current. One fixture home lives through the whole file, so its tests run in order and
// each starts where the one before left it (a red one leaves the rest red too; read the first). Checks
// are numbered as in the ticket's spec (W1 to W5).
//   the home   bareProject, pushed to a bare origin, forge "git", upstream_base v1.0.0, package_source
//              github, no pin yet; every command runs its own kit as the supervisor runs a sync
//   upstream   the kit at v1.0.0 to v1.0.2, each tag on its main, reached through url.insteadOf in the
//              registry's HOME (merge's provenance check reads the tag's commit there)
//   registry   test/lib/fake-registry.mjs copied beside a fixture folder of this file's own (1.0.0 to
//              1.0.2, layout 1, each statement naming upstream's commit for its tag): its fake GitHub and
//              its fake npm serve the same tarballs, so a version's two integrities agree unless a test
//              makes GitHub's differ (githubFail replaced)
// Ports: +45/46 the home's hub and base (no hub or dashboard is started; the kit's commands are kept off 4320)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import vm from 'node:vm';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PORTS, kit, bareProject } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-source-switch-'));
let reg = null;
after(async () => {
  if (reg) await reg.close();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
let n = 0;
const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
const g = (args, cwd) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 }).trim();
const REPO = 'sanctuarycomputer/devteam';
const NAME = '@sanctuarycomputer/devteam';
const VERSIONS = ['1.0.0', '1.0.1', '1.0.2'];
const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
// packagePinPair, loaded alone (as test/package-pin.test.mjs loads it)
const packagePinPair = (() => {
  const a = SRC.indexOf('\nfunction packagePinPair(');
  return vm.runInContext(`${SRC.slice(a, SRC.indexOf('\n}\n', a) + 2)}\npackagePinPair`, vm.createContext({}));
})();

// upstream: the kit at v1.0.0, then v1.0.1 and v1.0.2 on its main, each changing governance/quality.md
const UP = (() => {
  const u = path.join(scratch('upstream'), 'devteam');
  fs.mkdirSync(u);
  g(['init', '-q', '-b', 'main'], u);
  fs.cpSync(kit, path.join(u, 'docs/devteam'), { recursive: true, filter: (p) => !/[\\/](project|run|\.kit)([\\/]|$)/.test(p.slice(kit.length)) });
  g(['add', '-A'], u);
  g(['commit', '-qm', 'v1.0.0'], u);
  g(['tag', '-a', 'v1.0.0', '-m', '1.0.0'], u);
  for (const v of VERSIONS.slice(1)) {
    fs.appendFileSync(path.join(u, 'docs/devteam/governance/quality.md'), `\nA rule of v${v}.\n`);
    g(['commit', '-qam', `v${v}`], u);
    g(['tag', '-a', `v${v}`, '-m', v], u);
  }
  return { dir: u, commits: Object.fromEntries(VERSIONS.map((v) => [v, g(['rev-parse', `v${v}^{commit}`], u)])) };
})();

// the registry: test/lib/fake-registry.mjs copied beside a fixture folder of this file's own, which it
// reads as its own (FIXTURES is resolved from the module's path); each version a tarball of
// package/package.json and a devteam.mjs that only exits
const regRoot = scratch('registry');
fs.mkdirSync(path.join(regRoot, 'test', 'lib'), { recursive: true });
fs.copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'lib', 'fake-registry.mjs'), path.join(regRoot, 'test', 'lib', 'fake-registry.mjs'));
const regDir = path.join(regRoot, 'test', 'fixtures', 'kit-install', 'registry');
fs.mkdirSync(regDir, { recursive: true });
for (const v of VERSIONS) {
  const stage = scratch(`package-${v}`);
  const p = path.join(stage, 'package');
  fs.mkdirSync(path.join(p, 'docs', 'devteam', 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(p, 'package.json'), `${JSON.stringify({ name: NAME, version: v, description: 'devteam (a package of test/package-source-switch.test.mjs)', license: 'MIT', devteam: { layout: 1 } }, null, 2)}\n`);
  fs.writeFileSync(path.join(p, 'docs', 'devteam', 'scripts', 'devteam.mjs'), `#!/usr/bin/env node\n// devteam ${v}, a package of this test's own\nprocess.exit(3);\n`);
  execFileSync('tar', ['--format=ustar', '-czf', path.join(regDir, `devteam-${v}.tgz`), 'package'], { cwd: stage });
}
fs.writeFileSync(path.join(regDir, 'provenance.json'), `${JSON.stringify(Object.fromEntries(VERSIONS.map((v) => [v, { repo: REPO, workflow: '.github/workflows/release.yml', ref: `refs/tags/v${v}`, commit: UP.commits[v] }])), null, 2)}\n`);
const { startFakeRegistry } = await import(pathToFileURL(path.join(regRoot, 'test', 'lib', 'fake-registry.mjs')).href);
const tgzOf = (v) => cliRead(fs.readFileSync, fs, path.join(regDir, `devteam-${v}.tgz`));
const integrityOf = (v) => `sha512-${crypto.createHash('sha512').update(tgzOf(v)).digest('base64')}`;
// the fake's replaced pack (githubFail replaced): the same tar gzipped at level 1, as fake-registry.mjs makes it
const replacedIntegrityOf = (v) => `sha512-${crypto.createHash('sha512').update(zlib.gzipSync(zlib.gunzipSync(tgzOf(v)), { level: 1 })).digest('base64')}`;
const folderOf = (v) => `${v}-${Buffer.from(integrityOf(v).slice(7), 'base64').toString('hex').slice(0, 12)}`;
const PACK = (v) => `sanctuarycomputer-devteam-${v}.tgz`;
const GH_URL = (v) => `https://github.com/${REPO}/releases/download/v${v}/${PACK(v)}`;
const NPM_URL = (v) => `https://registry.npmjs.org/${NAME}/-/devteam-${v}.tgz`;
// the two forms of a pin (kit-install@2); spread: an object made in the vm's context has another prototype
const ghPair = (v) => ({ ...packagePinPair({ name: NAME, version: v, integrity: integrityOf(v), resolved: GH_URL(v), layout: 1 }) });
const npmPair = (v) => ({ ...packagePinPair({ name: NAME, version: v, integrity: integrityOf(v), resolved: NPM_URL(v), layout: 1 }) });
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

// ---- the home ---------------------------------------------------------------------------------
const clean = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && !/^GIT_/.test(k) && !/^npm_config_/i.test(k) && !/^TMUX(_PANE)?$/.test(k)));
const settingsFile = (root) => path.join(root, 'docs/devteam/project/settings.md');
const editSettings = (root, fn) => {
  const f = settingsFile(root);
  const t = cliRead(fs.readFileSync, fs, f, 'utf8');
  const m = /```json devteam\n([\s\S]*?)\n```/.exec(t);
  fs.writeFileSync(f, t.replace(m[1], () => JSON.stringify(fn(JSON.parse(m[1])), null, 2)));
};
const KINDS = ['package-source-npm-ready', 'package-source-differs'];
const H = await (async () => {
  const base = scratch('home');
  const origin = path.join(base, 'origin.git');
  const root = bareProject(base, 'switched');
  editSettings(root, (s) => ({ ...s, forge: 'git', upstream_base: 'v1.0.0', package_source: 'github' }));
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  g(['remote', 'add', 'origin', origin], root);
  g(['add', '-A'], root);
  g(['commit', '-qm', 'init at v1.0.0, package_source github, no pin'], root);
  g(['push', '-q', 'origin', 'main'], root);
  reg = await startFakeRegistry();
  fs.writeFileSync(path.join(reg.home, '.gitconfig'), `[user]\n\temail = t@t\n\tname = t\n[commit]\n\tgpgsign = false\n[url "${UP.dir}"]\n\tinsteadOf = https://github.com/${REPO}.git\n`);
  const env = { ...reg.env(clean()), DEVTEAM_HUB_PORT: String(PORTS + 45), DEVTEAM_PORT_BASE: String(PORTS + 46), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  // an npm first on PATH that has no such version: view answers E404 and exit 1 (the fake's own answer
  // for a version it lacks); every other command is the fake's own npm
  const lacking = path.join(base, 'npm-lacks');
  fs.mkdirSync(lacking);
  fs.writeFileSync(path.join(lacking, 'npm'), `#!${process.execPath}\nconst { spawnSync } = require('node:child_process');\nconst a = process.argv.slice(2);\nif (a[0] === 'view') { process.stderr.write('npm error code E404\\nnpm error 404 Not Found - GET ' + a[1] + ' - Not found\\n'); process.exit(1); }\nconst r = spawnSync(${JSON.stringify(path.join(reg.bin, 'npm'))}, a, { stdio: 'inherit' });\nprocess.exit(r.status ?? 1);\n`, { mode: 0o755 });
  // npms first on PATH whose view answers exit 0 with a manifest the check must not count (final-1b F2):
  // another version's, another package's, or an integrity that is not one sha512 (a sha1 only); each
  // differs from the GitHub pack's, so a check that counted it would log package-source-differs
  const odd = {};
  for (const [mode, man] of Object.entries({
    'other-version': (v) => ({ name: NAME, version: '1.0.0', dist: { integrity: integrityOf('1.0.0') } }),
    'other-name': (v) => ({ name: '@someone/else', version: v, dist: { integrity: integrityOf('1.0.0') } }),
    'sha1-only': (v) => ({ name: NAME, version: v, dist: { shasum: 'a'.repeat(40), integrity: `sha1-${Buffer.alloc(20, 1).toString('base64')}` } }),
  })) {
    const d = path.join(base, `npm-${mode}`);
    fs.mkdirSync(d);
    const answers = Object.fromEntries(VERSIONS.map((v) => [v, man(v)]));
    fs.writeFileSync(path.join(d, 'npm'), `#!${process.execPath}\nconst { spawnSync } = require('node:child_process');\nconst a = process.argv.slice(2);\nif (a[0] === 'view') { const v = String(a[1]).split('@').pop(); process.stdout.write(JSON.stringify(${JSON.stringify(answers)}[v] ?? null)); process.exit(0); }\nconst r = spawnSync(${JSON.stringify(path.join(reg.bin, 'npm'))}, a, { stdio: 'inherit' });\nprocess.exit(r.status ?? 1);\n`, { mode: 0o755 });
    odd[mode] = { PATH: `${d}${path.delimiter}${env.PATH}` };
  }
  // kit-1097: npms whose view exits 0 with stdout that is no JSON at all (nothing, or a warning line):
  // the check's catch keeps JSON.parse's throw inside it
  for (const [mode, said] of Object.entries({ empty: '', 'not-json': 'npm warn config something odd\n' })) {
    const d = path.join(base, `npm-${mode}`);
    fs.mkdirSync(d);
    fs.writeFileSync(path.join(d, 'npm'), `#!${process.execPath}\nconst { spawnSync } = require('node:child_process');\nconst a = process.argv.slice(2);\nif (a[0] === 'view') { process.stdout.write(${JSON.stringify(said)}); process.exit(0); }\nconst r = spawnSync(${JSON.stringify(path.join(reg.bin, 'npm'))}, a, { stdio: 'inherit' });\nprocess.exit(r.status ?? 1);\n`, { mode: 0o755 });
    odd[mode] = { PATH: `${d}${path.delimiter}${env.PATH}` };
  }
  const run = (cwd, args, extra = {}) => {
    const r = spawnSync(process.execPath, [path.join(cwd, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd, env: { ...env, DEVTEAM_ROLE: 'supervisor', ...extra }, encoding: 'utf8', timeout: 120000 });
    return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
  };
  const dt = (args, { cwd = root, extra = {} } = {}) => run(cwd, args, extra);
  const ok = (args, o) => { const r = dt(args, o); assert.equal(r.status, 0, `${args.join(' ')}: ${r.out}`); return r; };
  const body = path.join(base, 'body.md');
  fs.writeFileSync(body, 'A kit sync.\n\n## One-way doors\n\nNone.\n');
  const tree = path.join(root, 'docs/devteam/.kit');
  return {
    base, root, env, dt, ok,
    npmLacks: { PATH: `${lacking}${path.delimiter}${env.PATH}` },
    npmOdd: odd,
    current: () => { try { return fs.readlinkSync(path.join(tree, 'current')); } catch { return null; } },
    status: () => JSON.parse(ok(['package', 'status', '--json']).stdout),
    catchUp: () => { g(['fetch', '-q', 'origin'], root); g(['merge', '-q', '--ff-only', 'origin/main'], root); },
    atMain: (f) => { g(['fetch', '-q', 'origin'], root); try { return g(['show', `origin/main:docs/devteam/${f}`], root); } catch { return null; } },
    // the switch-back observations, oldest first
    // every observation, in log order (log's default tail is 50)
    observations: () => JSON.parse(ok(['log', '--type', 'observation', '--json', '--tail', '1000000']).stdout),
    checks: () => JSON.parse(ok(['log', '--type', 'observation', '--json', '--tail', '1000000']).stdout).filter((o) => KINDS.includes(o.kind)),
    // metrics' switch-back findings, with what the registry and npm were asked while metrics ran
    findings: () => {
      const q = reg.requests().length, c = reg.calls().length;
      const r = ok(['metrics', '--json']);
      // a HEAD is never the kit's (it only GETs): on a cloud box the platform's port probe can send one
      return { found: JSON.parse(r.stdout).findings.filter((x) => KINDS.includes(x.kind)), asked: reg.requests().slice(q).filter((x) => x.method !== 'HEAD'), npm: reg.calls().slice(c) };
    },
    mergeArgs: (tag) => ['merge', '--chore', `devteam-sync-${tag}`, '--title', `chore-devteam-sync-${tag}: sync the kit to ${tag}`, '--body-file', body],
  };
})();
const strip = (t) => t.replace(/\n$/, '');
const pairAt = (dir) => Object.fromEntries(['package.json', 'package-lock.json'].map((f) => { try { return [f, cliRead(fs.readFileSync, fs, path.join(dir, 'docs/devteam', f), 'utf8')]; } catch { return [f, null]; } }));
const kitFile = (p) => !/^docs\/devteam\/(project|run)\//.test(p) && p.startsWith('docs/devteam/');
// the copy: every kit file upstream changed since the worktree's upstream_base, then upstream_base set
function copyKit(w, tag) {
  const baseTag = JSON.parse(/```json devteam\n([\s\S]*?)\n```/.exec(cliRead(fs.readFileSync, fs, settingsFile(w), 'utf8'))[1]).upstream_base;
  const files = g(['diff', '--name-only', baseTag, tag, '--', 'docs/devteam'], UP.dir).split('\n').filter(Boolean).filter(kitFile);
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(w, f)), { recursive: true });
    fs.writeFileSync(path.join(w, f), execFileSync('git', ['show', `${tag}:${f}`], { cwd: UP.dir, maxBuffer: 256 * 1024 * 1024 }));
  }
  editSettings(w, (s) => ({ ...s, upstream_base: tag }));
}
function start(tag) {
  const r = H.ok(['chore', 'start', `devteam-sync-${tag}`]);
  const w = r.stdout.trim().split('\n').at(-1);
  assert.ok(fs.existsSync(path.join(w, 'docs/devteam')), `chore start made its worktree (${r.out})`);
  return { w, said: r.stderr };
}
const pr = (tag) => H.ok(['chore', 'pr', `devteam-sync-${tag}`, '--title', `sync the kit to ${tag}`]);
// a worktree of the home at main, for pins that land nowhere (they log to the home's log, as a sync's do)
let probe = null;
const probeTree = () => {
  if (!probe) { probe = path.join(H.base, 'probe'); g(['worktree', 'add', '-q', '--detach', probe, 'origin/main'], H.root); }
  return probe;
};

test('W1 a GitHub-form pin asks npm for its version once, after the pair is written, and logs package-source-npm-ready when npm has it with the same integrity; metrics raises a low finding naming it, asking nothing of npm or the network', { timeout: 120000 }, () => {
  const c0 = reg.calls().length;
  const S = start('v1.0.1');
  assert.match(S.said, new RegExp(`package pin v1\\.0\\.1: pinned ${esc(NAME)}@1\\.0\\.1 \\(layout 1, sha512-[^\\n]* from ${esc(GH_URL('1.0.1'))}`), `W1 chore start pinned v1.0.1 from GitHub (${S.said})`);
  assert.deepEqual(pairAt(S.w), ghPair('1.0.1'), 'W1 the pair is the GitHub form, as without the check');
  const npm = reg.calls().slice(c0).map((c) => c.argv.join(' '));
  assert.deepEqual(npm, [`view ${NAME}@1.0.1 --json --registry=${reg.url} --ignore-scripts --prefix=${reg.calls().slice(c0)[0]?.cwd} --workspaces=false`], `W1 npm was asked view ${NAME}@1.0.1, once, through npmRun (${npm.join(' | ')})`);
  const checks = H.checks();
  assert.equal(checks.length, 1, `W1 one switch-back observation (${JSON.stringify(checks)})`);
  const [o] = checks;
  assert.deepEqual([o.kind, o.subject], ['package-source-npm-ready', 'package:v1.0.1'], 'W1 package-source-npm-ready, about v1.0.1');
  assert.deepEqual([o.severity, o.valence], [1, 1], `W1 npm-ready is logged at severity 1, valence +1 (${JSON.stringify(o)})`);
  assert.ok(o.detail.includes(`${NAME}@1.0.1`) && o.detail.includes(integrityOf('1.0.1').slice(0, 19)), `W1 its detail names the version and the integrity (${o.detail})`);
  // by position in the log, not by time: two lines can share a millisecond
  const all = H.observations().map((x) => x.id);
  const pinAt = H.observations().map((x, i) => (x.kind === 'package-pinned' && x.subject === 'package:v1.0.1' ? i : -1)).filter((i) => i >= 0);
  assert.ok(pinAt.length && pinAt.at(-1) < all.indexOf(o.id), 'W1 the check is logged after the pin it follows');
  const F = H.findings();
  assert.equal(F.found.length, 1, `W1 one switch-back finding (${JSON.stringify(F.found)})`);
  const [f] = F.found;
  assert.deepEqual([f.severity, f.kind, f.subject], ['low', 'package-source-npm-ready', 'v1.0.1'], `W1 a low package-source-npm-ready finding about v1.0.1 (${JSON.stringify(f)})`);
  assert.match(`${f.detail} ${f.suggestion}`, new RegExp(`npm has ${esc(NAME)}@1\\.0\\.1`), 'W1 the finding says npm has the version');
  assert.match(f.suggestion, /ask the owner to set package_source back to npm/, 'W1 the finding says to ask the owner to set package_source back to npm');
  assert.deepEqual([F.asked, F.npm], [[], []], `W1 metrics asked nothing of the registry or GitHub, and ran no npm (${JSON.stringify(F)})`);
  // the sync lands in the GitHub form: merge verifies it against the fake GitHub and installs it in .kit
  copyKit(S.w, 'v1.0.1');
  pr('v1.0.1');
  const r = H.dt(H.mergeArgs('v1.0.1'));
  assert.equal(r.status, 0, `W1 the GitHub-form sync merges: ${r.out}`);
  H.catchUp();
  assert.equal(H.atMain('package-lock.json'), strip(ghPair('1.0.1')['package-lock.json']), "W1 main's pin is the GitHub form");
  assert.equal(H.current(), folderOf('1.0.1'), 'W1 merge installed it: .kit/current names 1.0.1');
  assert.deepEqual(H.findings().found.map((x) => [x.severity, x.kind, x.subject]), [['low', 'package-source-npm-ready', 'v1.0.1']], 'W1 the finding stays once the sync has landed (merge logs package-pinned for the same tag)');
});

test('W2 while npm lacks the version, the pin is written as before, nothing is logged, and the finding is quiet: the latest pin has no check', { timeout: 120000 }, () => {
  const w = probeTree();
  const before = H.checks().length;
  const r = H.dt(['package', 'pin', 'v1.0.2'], { cwd: w, extra: H.npmLacks });
  assert.equal(r.status, 0, `W2 exit 0 (${r.out})`);
  assert.match(r.stdout, new RegExp(`pinned ${esc(NAME)}@1\\.0\\.2 \\(layout 1, sha512-[^\\n]* from ${esc(GH_URL('1.0.2'))}`), 'W2 the pin line is the GitHub pin\'s');
  assert.deepEqual(pairAt(w), ghPair('1.0.2'), 'W2 the GitHub-form pair is written');
  assert.equal(H.checks().length, before, 'W2 no switch-back observation while npm lacks the version');
  assert.deepEqual(H.findings().found, [], 'W2 no finding: npm lacks the version the latest pin names');
  // npm answers, but with a manifest that isn't this version's, or no sha512: nothing is logged (final-1b F2)
  for (const mode of ['other-version', 'other-name', 'sha1-only', 'empty', 'not-json']) {
    const seen = H.observations().length;
    const q = H.dt(['package', 'pin', 'v1.0.2'], { cwd: w, extra: H.npmOdd[mode] });
    assert.equal(q.status, 0, `W2 ${mode}: exit 0 (${q.out})`);
    assert.match(q.stdout, new RegExp(`pinned ${esc(NAME)}@1\\.0\\.2 \\(layout 1, sha512-[^\\n]* from ${esc(GH_URL('1.0.2'))}`), `W2 ${mode}: the pin line is the GitHub pin's`);
    assert.deepEqual(pairAt(w), ghPair('1.0.2'), `W2 ${mode}: the GitHub-form pair is written as before`);
    assert.equal(H.checks().length, before, `W2 ${mode}: no switch-back observation (${JSON.stringify(H.checks().slice(before))})`);
    const logged = H.observations().slice(seen).map((x) => `${x.kind} ${x.subject}`);
    assert.deepEqual(logged, ['package-pinned package:v1.0.2'], `W2 ${mode}: the pin's own package-pinned is all it logged (${logged.join(' | ')})`);
  }
  assert.deepEqual(H.findings().found, [], 'W2 still no finding');
});

test('W3 npm with another integrity logs package-source-differs, a medium finding naming both integrities; a later pin of the same bytes on both makes it low again', { timeout: 120000 }, async () => {
  const w = probeTree();
  await reg.githubFail('replaced');
  let r;
  try { r = H.dt(['package', 'pin', 'v1.0.2'], { cwd: w }); } finally { await reg.githubFail(null); }
  assert.equal(r.status, 0, `W3 the pin of GitHub's replaced pack still exits 0 (${r.out})`);
  const gh = replacedIntegrityOf('1.0.2');
  assert.equal(JSON.parse(pairAt(w)['package-lock.json']).packages['node_modules/@sanctuarycomputer/devteam'].integrity, gh, "W3 the pair is written with GitHub's integrity, the check changing nothing");
  const o = H.checks().at(-1);
  assert.deepEqual([o?.kind, o?.subject], ['package-source-differs', 'package:v1.0.2'], `W3 package-source-differs about v1.0.2 (${JSON.stringify(o)})`);
  assert.deepEqual([o.severity, o.valence], [3, -1], `W3 differs is logged at severity 3, valence -1 (${JSON.stringify(o)})`);
  assert.ok(o.detail.includes(gh.slice(0, 19)) && o.detail.includes(integrityOf('1.0.2').slice(0, 19)), `W3 its detail names both integrities (${o.detail})`);
  let F = H.findings();
  assert.equal(F.found.length, 1, `W3 one finding (${JSON.stringify(F.found)})`);
  assert.deepEqual([F.found[0].severity, F.found[0].kind, F.found[0].subject], ['medium', 'package-source-differs', 'v1.0.2'], `W3 a medium package-source-differs finding about v1.0.2 (${JSON.stringify(F.found[0])})`);
  assert.match(`${F.found[0].detail} ${F.found[0].suggestion}`, /tampering signal/, 'W3 it calls the difference a tampering signal');
  assert.deepEqual([F.asked, F.npm], [[], []], 'W3 metrics asked nothing of the registry or GitHub, and ran no npm');
  // the same version pinned again with GitHub's own bytes: the latest observation wins
  H.ok(['package', 'pin', 'v1.0.2'], { cwd: w });
  F = H.findings();
  assert.deepEqual(F.found.map((x) => [x.severity, x.kind, x.subject]), [['low', 'package-source-npm-ready', 'v1.0.2']], `W3 the latest check is the finding: low, v1.0.2 (${JSON.stringify(F.found)})`);
  // the same tag pinned again while npm can't answer: its check is older than the pin, so it says nothing
  H.ok(['package', 'pin', 'v1.0.2'], { cwd: w, extra: H.npmLacks });
  assert.deepEqual(H.findings().found, [], 'W3 a re-pin of the tag with no check of its own quiets the older check');
});

const W4 = {};
test('W4 the owner\'s answer removes package_source from main: npm-ready goes quiet, a standing differs stays until its tag is pinned again, and the next sync pins the npm form, asking npm nothing more', { timeout: 120000 }, async () => {
  // a differs check on v1.0.1, then a ready one on v1.0.2 (now the latest pinned): both findings stand
  const w = probeTree();
  await reg.githubFail('replaced');
  try { H.ok(['package', 'pin', 'v1.0.1'], { cwd: w }); } finally { await reg.githubFail(null); }
  H.ok(['package', 'pin', 'v1.0.2'], { cwd: w });
  // metrics lists findings most severe first
  const both = [['medium', 'package-source-differs', 'v1.0.1'], ['low', 'package-source-npm-ready', 'v1.0.2']];
  assert.deepEqual(H.findings().found.map((x) => [x.severity, x.kind, x.subject]), both, 'W4 before the answer: low npm-ready for v1.0.2, and v1.0.1\'s differs still stands (another tag\'s pin is not a pin of its own)');
  editSettings(H.root, (s) => { const { package_source: _, ...rest } = s; return rest; });
  g(['commit', '-qam', "the owner's governance-edit answer: package_source back to npm (the line removed)"], H.root);
  g(['push', '-q', 'origin', 'main'], H.root);
  assert.deepEqual(H.findings().found.map((x) => [x.severity, x.kind, x.subject]), [both[0]], 'W4 once main\'s package_source is npm, npm-ready is quiet; differs, a tampering signal, is not (ruling m-20261129-222112453)');
  const before = H.checks().length;
  const c0 = reg.calls().length;
  const S = start('v1.0.2');
  assert.match(S.said, new RegExp(`package pin v1\\.0\\.2: pinned ${esc(NAME)}@1\\.0\\.2 \\(layout 1, sha512-[^\\n)]*…\\) in `), `W4 chore start pinned v1.0.2 from npm (${S.said})`);
  assert.deepEqual(pairAt(S.w), npmPair('1.0.2'), 'W4 the pair is the npm form');
  assert.deepEqual(reg.calls().slice(c0).map((c) => c.argv[0]), ['--version', 'view'], 'W4 npm ran as an npm pin runs it, no more');
  // the release the finding named, pinned from npm: the npm form, with the integrity GitHub's pin had
  H.ok(['package', 'pin', 'v1.0.1'], { cwd: S.w });
  assert.deepEqual(pairAt(S.w), npmPair('1.0.1'), 'W4 v1.0.1 pinned again is the npm form of the same integrity');
  assert.deepEqual(H.findings().found, [], 'W4 the later pin of v1.0.1 quiets its differs');
  H.ok(['package', 'pin', 'v1.0.2'], { cwd: S.w });
  assert.equal(H.checks().length, before, 'W4 npm pins log no switch-back observation');
  assert.deepEqual(H.findings().found, [], 'W4 still quiet after npm pins');
  W4.w = S.w;
});

test('W5 the npm-form sync: before it merges, the GitHub install in .kit is current and verified; merge verifies the npm pin against the registry and installs it, which switches current', { timeout: 120000 }, () => {
  assert.ok(W4.w, 'W5 needs W4\'s worktree');
  let st = H.status();
  const gh = st.kit.installs.find((x) => x.folder === folderOf('1.0.1'));
  assert.equal(st.kit.current, folderOf('1.0.1'), 'W5 before: current is the GitHub install of 1.0.1');
  assert.ok(gh?.verified, `W5 before: the GitHub install is verified (${JSON.stringify(gh)})`);
  assert.deepEqual(gh.source, { source: 'github', repo: REPO }, 'W5 before: its source is GitHub');
  copyKit(W4.w, 'v1.0.2');
  pr('v1.0.2');
  const asked = reg.requests().length;
  const r = H.dt(H.mergeArgs('v1.0.2'));
  assert.equal(r.status, 0, `W5 the npm-form sync merges: ${r.out}`);
  assert.match(r.stdout, /pin: @sanctuarycomputer\/devteam@1\.0\.2 \(layout 1\) is the registry's, with its provenance; it installs after the merge/, 'W5 merge verified the npm pin');
  const urls = reg.requests().slice(asked).map((q) => q.url);
  assert.ok(urls.some((u) => u.startsWith('/-/npm/v1/attestations/')), `W5 merge read the registry's provenance (${urls.join(' ')})`);
  assert.ok(!urls.some((u) => u.startsWith(`/${REPO}/releases/download/`)), `W5 merge asked GitHub for nothing (${urls.join(' ')})`);
  H.catchUp();
  assert.equal(H.atMain('package-lock.json'), strip(npmPair('1.0.2')['package-lock.json']), "W5 main's pin is the npm form");
  st = H.status();
  assert.equal(st.kit.current, folderOf('1.0.2'), 'W5 after: current is the npm install of 1.0.2');
  const np = st.kit.installs.find((x) => x.folder === folderOf('1.0.2'));
  assert.ok(np?.verified, 'W5 after: the npm install is verified');
  assert.deepEqual(np.source, { source: 'npm' }, 'W5 after: its source is npm');
  assert.deepEqual(st.pin_source, { source: 'npm' }, "W5 after: the pin's source is npm");
});

// packagePinFindings, loaded alone with the log it reads given as a list, its clock and settings passed
const findingsOf = (obs, now, settings) => {
  const a = SRC.indexOf('\nfunction packagePinFindings(');
  const f = vm.runInContext(`${SRC.slice(a, SRC.indexOf('\n}\n', a) + 2)}\npackagePinFindings`, vm.createContext({ logObjects: () => obs, DAY: 86400000 }));
  const out = [];
  f((severity, kind, subject) => out.push([severity, kind, subject]), now, settings);
  return out;
};
test('W6 the 14 days cut npm-ready, never differs; differs stands through merge\'s install and other tags\' pins, quiet only after a pin of its own tag', () => {
  const DAY = 86400000, t0 = Date.parse('2026-11-01T00:00:00Z');
  const at = (d) => new Date(t0 + d * DAY).toISOString();
  const pin = (tag, d, key = `package-pin:${tag}:pinned`) => ({ kind: 'package-pinned', subject: `package:${tag}`, source_key: key, created_at: at(d) });
  const chk = (kind, tag, d) => ({ kind: `package-source-${kind}`, subject: `package:${tag}`, created_at: at(d) });
  const gh = { package_source: 'github', package_name: NAME };
  const ready = [pin('v1.0.1', 0), chk('npm-ready', 'v1.0.1', 0.001)];
  assert.deepEqual(findingsOf(ready, t0 + 13 * DAY, gh), [['low', 'package-source-npm-ready', 'v1.0.1']], 'W6 npm-ready 13 days old: low');
  assert.deepEqual(findingsOf(ready, t0 + 15 * DAY, gh), [], 'W6 npm-ready 15 days old: quiet');
  const differs = [pin('v1.0.1', 0), chk('differs', 'v1.0.1', 0.001)];
  for (const [settings, what] of [[gh, 'github'], [{ package_name: NAME }, 'npm (the line removed)']]) {
    assert.deepEqual(findingsOf(differs, t0 + 15 * DAY, settings), [['medium', 'package-source-differs', 'v1.0.1']], `W6 differs 15 days old, package_source ${what}: still medium`);
    assert.deepEqual(findingsOf(differs, t0 + 400 * DAY, settings), [['medium', 'package-source-differs', 'v1.0.1']], `W6 differs 400 days old, package_source ${what}: still medium`);
  }
  const merged = [...differs, pin('v1.0.1', 1, 'package-merge:0123456789abcdef0123456789abcdef01234567:installed'), pin('v1.0.2', 2)];
  assert.deepEqual(findingsOf(merged, t0 + 3 * DAY, gh), [['medium', 'package-source-differs', 'v1.0.1']], 'W6 merge\'s install of v1.0.1 and a pin of v1.0.2 leave v1.0.1\'s differs standing');
  assert.deepEqual(findingsOf([...merged, pin('v1.0.1', 20)], t0 + 21 * DAY, gh), [], 'W6 a pin of v1.0.1 itself, 20 days on, quiets it');
});

// packagePinFindings as metrics calls it, with no settings passed: main's settings read through mainRef
// and settingsAt (each stubbed), SETTINGS_DEFAULTS loaded from the kit's own source
const SETTINGS_DEFAULTS = (() => {
  const a = SRC.indexOf('\nconst SETTINGS_DEFAULTS = {');
  return vm.runInContext(`${SRC.slice(a, SRC.indexOf('\n};\n', a) + 3)}\nSETTINGS_DEFAULTS`, vm.createContext({ KIT_UPSTREAM: REPO }));
})();
test('W7 a main whose settings can\'t be read: differs still stands and names the default package, never undefined; npm-ready is quiet', () => {
  assert.equal(SETTINGS_DEFAULTS.package_name, NAME, 'W7 the defaults\' package_name is the kit\'s');
  const t0 = Date.parse('2026-11-01T00:00:00Z');
  const pin = (tag, d) => ({ kind: 'package-pinned', subject: `package:${tag}`, source_key: `package-pin:${tag}:pinned`, created_at: new Date(t0 + d).toISOString() });
  const chk = (kind, tag, d) => ({ kind: `package-source-${kind}`, subject: `package:${tag}`, detail: `a ${kind} check`, created_at: new Date(t0 + d).toISOString() });
  const a = SRC.indexOf('\nfunction packagePinFindings(');
  for (const [what, main] of [['no main branch', { mainRef: () => null, settingsAt: () => assert.fail('settingsAt with no main') }], ['settings that don\'t parse', { mainRef: () => 'origin/main', settingsAt: (ref, o) => (assert.deepEqual([ref, { ...o }], ['origin/main', { orNull: true }]), null) }]]) {
    const f = vm.runInContext(`${SRC.slice(a, SRC.indexOf('\n}\n', a) + 2)}\npackagePinFindings`, vm.createContext({ logObjects: () => obs, DAY: 86400000, SETTINGS_DEFAULTS, ...main }));
    let obs = [pin('v1.0.1', 0), chk('differs', 'v1.0.1', 1)];
    const out = [];
    f((severity, kind, subject, detail, suggestion) => out.push({ severity, kind, subject, suggestion }), t0 + 2);
    assert.deepEqual(out.map((x) => [x.severity, x.kind, x.subject]), [['medium', 'package-source-differs', 'v1.0.1']], `W7 ${what}: differs stands (${JSON.stringify(out)})`);
    assert.ok(out[0].suggestion.includes(`npm's ${NAME}@1.0.1 and its GitHub release differ`), `W7 ${what}: the suggestion names the default package (${out[0].suggestion})`);
    assert.ok(!/undefined/.test(out[0].suggestion), `W7 ${what}: no undefined in the suggestion (${out[0].suggestion})`);
    obs = [pin('v1.0.1', 0), chk('npm-ready', 'v1.0.1', 1)];
    out.length = 0;
    f((severity, kind, subject) => out.push({ severity, kind, subject }), t0 + 2);
    assert.deepEqual(out, [], `W7 ${what}: npm-ready is quiet (package_source isn't github)`);
  }
});
