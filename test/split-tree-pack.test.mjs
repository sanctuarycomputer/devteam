// The generated tree's layout-2 pack carries the built apps (kit-1427; kit-897 F5, DIST-S3, cutover-tree@1,
// alpha-build@1). The tree is generated once at this checkout's HEAD with the whole overlay, committed as a git
// repo, and packed by its own test/release/package-check.mjs with the real npm (no network, no publish): the
// committed alpha-build fixture's export, known types only, is staged as --alpha and --apps, as release.yml's
// check job stages the build job's. Before the pack, one untracked file is planted for each pattern of the
// tree's docs/devteam/.gitignore but apps/. Checks are numbered as in the ticket's spec (A1, A2).
// apps-serve's gitignore.patch adds apps/ to that .gitignore, and npm pack honours a nested .gitignore, so
// apps-serve also writes a docs/devteam/.npmignore (npm reads it there in place of the .gitignore): the
// .gitignore minus apps/.
// Drift skips, naming what drifted (the parity run reports both), so a regular PR is never failed here:
// manifest drift that stops HEAD's split, and a file the pack needs patched (docs/devteam/.gitignore,
// package.json) that is no longer the one its patch was made from, when the patch no longer applies. Any other
// result is judged.
// In the split tree (package.json devteam.layout 2, kit-1776), the checkout is what ships: no split runs,
// the repo packed is HEAD's own files, extracted as the split hands a split commit back (split.mjs extract),
// and nothing can drift under a patch.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const splitSrc = path.join(root, 'test', 'split');
const tool = path.join(splitSrc, 'split.mjs');
const AB = path.join(root, 'test', 'fixtures', 'alpha-build');
const KNOWN = ['html', 'js', 'css', 'txt', 'json', 'svg', 'png', 'ico', 'webp', 'woff2'];
// CI set: npm skips its update check (a registry fetch per call) off CI too
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|npm_config_)/i.test(k))), CI: 'true' };
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', env, maxBuffer: 1 << 28, timeout: 180_000, ...o });
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'split-tree-pack-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// ---- the tree at HEAD, with the whole overlay ----
const sha = run('git', ['-C', root, 'rev-parse', 'HEAD']).stdout.trim();
const repo = path.join(tmp, 'repo');
const SPLIT_TREE = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))?.devteam?.layout === 2; } catch { return false; } })();
// in the tree, HEAD's files as git has them: no split.mjs runs
function extractHead() {
  fs.mkdirSync(repo);
  const tar = spawnSync('git', ['-C', root, 'archive', '--format=tar', sha], { env, maxBuffer: 1 << 30, timeout: 200_000 });
  if (tar.status !== 0) return { status: tar.status ?? 1, stdout: '{}', stderr: `git archive ${sha}: ${String(tar.stderr)}` };
  const x = spawnSync('tar', ['-x', '-f', '-', '-C', repo], { input: tar.stdout, env, timeout: 200_000 });
  return { status: x.status ?? 1, stdout: '{}', stderr: String(x.stderr ?? '') };
}
const split = SPLIT_TREE ? extractHead() : run(process.execPath, [tool, '--repo', root, '--split-dir', splitSrc, '--at', sha, '--out', repo, '--json'], { cwd: os.tmpdir(), timeout: 200_000 });
let report = {};
try { report = JSON.parse(split.stdout); } catch { /* the assertions name it */ }
// HEAD drifted from the manifest (split-release.test.mjs's kinds): the split writes nothing, and every test skips
// naming it. Any other refusal or crash runs the tests, which fail on it.
const DRIFT = [/^split: manifest[\w-]*\.json: manifest: module .+ (?:is not in the source|starts at line \d+, not after .+|must start at line 1)$/,
  /^split: manifest[\w-]*\.json: module .+ is \d+ lines, over the cap of \d+$/, /^split: manifest[\w-]*\.json: the declaration at line \d+ .* binds names the split can't read whole/,
  /^split: nothing written$/];
const splitLines = split.stderr.trim().split('\n').filter(Boolean);
const SPLIT_SKIP = split.status === 1 && splitLines.length > 0 && splitLines.every((l) => DRIFT.some((re) => re.test(l))) ? `HEAD's split stopped on manifest drift: ${splitLines.slice(0, 3).join('; ')}` : false;
// a patched file drifted at HEAD: its patch is stale with "no longer applies" and HEAD's file is not the blob the
// patch was made from (its full index line); a patch that fails on the very file it was made from is judged
const PATCHED = [['apps-serve', 'gitignore.patch', 'docs/devteam/.gitignore'], ['package-release', 'package-json.patch', 'package.json']];
function driftSkip() {
  if (SPLIT_TREE) return false;
  if (SPLIT_SKIP) return SPLIT_SKIP;
  for (const [area, patch, file] of PATCHED) {
    const p = path.join(splitSrc, 'overlay', area, 'patches', patch);
    const madeFrom = fs.existsSync(p) ? fs.readFileSync(p, 'utf8').match(/^index ([0-9a-f]{40})\.\./m)?.[1] : undefined;
    const now = run('git', ['-C', root, 'rev-parse', `${sha}:${file}`]).stdout.trim();
    const s = (report.overlay?.stale ?? []).find((x) => x.area === area && x.kind === 'patch' && x.name === patch);
    if (s && /^no longer applies/.test(s.why) && madeFrom && madeFrom !== now) return `${file} drifted at HEAD (${now.slice(0, 8)}, ${area}'s ${patch} was made from ${madeFrom.slice(0, 8)}); the parity run reports it: ${s.why}`;
  }
  return false;
}
const SKIP = driftSkip();

// ---- the pack, once, for both checks ----
// the fixture's out/ folders as a build job stages them, known types only
function built(name) {
  const a = path.join(tmp, name);
  for (const app of fs.readdirSync(AB)) fs.cpSync(path.join(AB, app, 'out'), path.join(a, app), { recursive: true });
  const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) walk(f); else if (!KNOWN.includes(path.extname(e.name).slice(1))) fs.rmSync(f); } };
  walk(a);
  return a;
}
// one untracked file per pattern of the tree's docs/devteam/.gitignore but apps/: a pattern is a plain name, a
// folder's ending in /; any other pattern fails the check, naming it, so a new kind is planted on purpose
function plant() {
  const planted = [];
  const lines = fs.readFileSync(path.join(repo, 'docs', 'devteam', '.gitignore'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  for (const l of lines.filter((x) => x !== 'apps/')) {
    const m = /^([A-Za-z0-9._-]+)(\/?)$/.exec(l);
    assert.ok(m && m[1] !== '.' && m[1] !== '..', `A2 docs/devteam/.gitignore's pattern ${JSON.stringify(l)} is one this test can plant (a plain name, or one ending in /)`);
    const rel = m[2] ? `docs/devteam/${m[1]}/planted-kit-1427.txt` : `docs/devteam/${m[1]}`;
    assert.ok(!fs.existsSync(path.join(repo, rel)), `A2 ${rel} isn't in the tree`);
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), 'planted, untracked\n');
    planted.push(rel);
  }
  return planted;
}
// the pack runs once: both tests await the same promise, so a failure in it fails both with its own message (task-1 F1)
let pack = null;
const packed = () => (pack ??= packOnce());
async function packOnce() {
  assert.equal(split.status, 0, `${SPLIT_TREE ? 'HEAD is extracted' : 'the split at HEAD runs'}: ${split.stderr}`);
  // git and npm get a HOME of their own, so no user config reaches the tree's commit or the pack (task-1 F4)
  const home = path.join(tmp, 'home');
  fs.mkdirSync(home);
  const g = (...a) => execFileSync('git', a, { cwd: repo, stdio: 'pipe', env: { ...env, HOME: home } });
  g('init', '-q', '-b', 'main');
  g('add', '-A');
  g('-c', 'user.email=t@example.invalid', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'tree');
  g('-c', 'tag.gpgsign=false', 'tag', 'v1.2.3');
  const planted = plant();
  const apps = built('apps');
  const alpha = built('alpha');
  const out = path.join(tmp, 'out');
  const check = path.join(repo, 'test', 'release', 'package-check.mjs');
  const r = run(process.execPath, [check, '--tag', 'v1.2.3', '--out', out, '--alpha', alpha, '--apps', apps], { cwd: repo, env: { ...env, HOME: home }, timeout: 80_000 });
  // the split's 200 s and this 80 s stay under CI's 300 s file watchdog (task-1 F2)
  // the tarball npm made, whether or not the check accepted it (a refused one keeps npm's name)
  const tgzs = fs.existsSync(out) ? fs.readdirSync(out).filter((f) => f.endsWith('.tgz')) : [];
  const { untar } = await import(pathToFileURL(check).href);
  const names = tgzs.length === 1 ? [...untar(fs.readFileSync(path.join(out, tgzs[0]))).keys()].map((n) => n.replace(/^package\//, '')) : null;
  return { r, planted, names, tgzs, apps };
}

test('A1 the tree\'s own package-check accepts its layout-2 pack, packed by the real npm with the apps staged, and docs/devteam/apps/dashboard/index.html is in the tarball', { skip: SKIP }, async () => {
  const p = await packed();
  assert.equal(p.r.status, 0, `A1 the tree's package-check accepts the pack (${p.r.stderr.trim()})`);
  assert.match(p.r.stdout, /^ok: @sanctuarycomputer\/devteam@1\.2\.3, \d+ files, packed by npm /m, 'A1 the ok line');
  assert.ok(p.names?.includes('docs/devteam/apps/dashboard/index.html'), `A1 the tarball holds docs/devteam/apps/dashboard/index.html (${p.tgzs.join(', ') || 'no tarball'})`);
  assert.ok(p.names.includes('docs/devteam/apps/hub/index.html'), 'A1 and the hub\'s');
});

test('A2 the tarball holds nothing the tree\'s docs/devteam/.gitignore keeps out but apps/: a file planted untracked for each other pattern stays out', { skip: SKIP }, async () => {
  const p = await packed();
  assert.ok(p.planted.length >= 2, `A2 a file is planted for each pattern but apps/ (${p.planted.join(', ')})`);
  assert.ok(p.names, `A2 npm made one tarball (${p.tgzs.join(', ') || 'none'}; ${p.r.stderr.trim()})`);
  for (const f of p.planted) assert.ok(!p.names.includes(f), `A2 the tarball leaves out ${f}, which docs/devteam/.gitignore keeps out`);
});
