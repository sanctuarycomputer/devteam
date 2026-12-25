// The overlay's package-release area (kit-969, cutover-tree@1, alpha-build@1): a tree generated at this
// checkout's HEAD publishes layout 2 (package.json's layout and bin, the apps built at the root) and
// deploys the box from release.yml, after the publish (box-deploy.yml as a reusable workflow only).
// Checks are numbered as in the ticket's spec (S1 to S6, S10 to S14; S7 is split-release.overlay.test.mjs, kit-1203).
// Each split runs with a split dir holding the manifests and this area only, so another area's
// staleness never fails S1 to S6; S7, in split-release.overlay.test.mjs (kit-1203), runs the whole overlay for the conflict check.
// Two kinds of drift skip, naming what drifted (the parity run reports both), so a regular PR is never failed here:
// manifest drift that stops HEAD's split (every test), a release file that is no longer the one its
// patch was made from, when the patch no longer applies (the tests that read that file), and a
// test/release/package-check.mjs that is no longer the text its ledger entry was written against (the
// area writes it whole, so main's change would be lost: the parity run reports the void entry). Any other
// result is judged.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFile, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { judgeTest } from './split/parity.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const splitSrc = path.join(root, 'test', 'split');
const tool = path.join(splitSrc, 'split.mjs');
const AREA = 'package-release';
const AB = path.join(root, 'test', 'fixtures', 'alpha-build');
const KNOWN = ['html', 'js', 'css', 'txt', 'json', 'svg', 'png', 'ico', 'webp', 'woff2'];
const BIN = { devteam: 'docs/devteam/scripts/cli.mjs' };
// CI set: npm skips its update check (a registry fetch per call) off CI too (plan-1 F2)
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|npm_config_)/i.test(k))), CI: 'true' };
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', env, maxBuffer: 1 << 28, timeout: 180_000, ...o });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'split-release-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
const PATCHES = { 'package-json.patch': 'package.json', 'release-yml.patch': '.github/workflows/release.yml', 'box-deploy-yml.patch': '.github/workflows/box-deploy.yml' };
// package-check.mjs is a file under test/, so the parity run judges it as a differing test: the area
// writes it whole (files/), and the ledger entry accepts it (test/split/ledger/tests/README.md)
const CHECK = 'test/release/package-check.mjs';
const CHECK_COPY = path.join(splitSrc, 'overlay', AREA, 'files', CHECK);
const ENTRY = path.join(splitSrc, 'ledger', 'tests', 'release', 'package-check.mjs.json');
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
// a split tree (kit-1775's test): HEAD is already split, so the files read are the shipped ones, and a
// comparison with main's file would compare a file with itself; those parts run only at the source
const SPLIT_TREE_WHY = "the split tool's own test: it judges the split's report, and a split tree (package.json devteam.layout 2), like the package, has nothing left to split";
const SPLIT_TREE = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))?.devteam?.layout === 2; } catch { return false; } })();

// a split dir: every manifest*.json and the named areas
function splitDir(name, areas) {
  const d = path.join(scratch(name), 'split');
  fs.mkdirSync(path.join(d, 'overlay'), { recursive: true });
  // everything the split source holds but its overlay (the manifests, and lib/ that an area's rules.mjs
  // imports, as gateway's does: final-1 F1), then only the named areas
  for (const e of fs.readdirSync(splitSrc).filter((f) => f !== 'overlay')) fs.cpSync(path.join(splitSrc, e), path.join(d, e), { recursive: true });
  for (const a of areas) if (fs.existsSync(path.join(splitSrc, 'overlay', a))) fs.cpSync(path.join(splitSrc, 'overlay', a), path.join(d, 'overlay', a), { recursive: true });
  return d;
}
// split this checkout at sha into out, with --json; { r, j, out, read, has }
function split(dir, sha, out) {
  const r = run(process.execPath, [tool, '--repo', root, '--split-dir', dir, '--at', sha, '--out', out, '--json'], { cwd: os.tmpdir() });
  let j = {};
  try { j = JSON.parse(r.stdout); } catch { /* the assertions name it */ }
  return { r, j, out, read: (f) => fs.readFileSync(path.join(out, f), 'utf8'), has: (f) => fs.existsSync(path.join(out, f)) };
}
const mine = (j, key) => (j.overlay?.[key] ?? []).filter((x) => x.area === AREA);
const items = (list) => list.map((x) => `${x.kind} ${x.name}`);

// ---- the kit's own HEAD, with this area alone ----
const sha = run('git', ['-C', root, 'rev-parse', 'HEAD']).stdout.trim();
const show = (f) => run('git', ['-C', root, 'show', `${sha}:${f}`]).stdout;
const head = split(splitDir('area', [AREA]), sha, path.join(tmp, 'head'));
// HEAD drifted from the manifest (split-tool's H tests' kinds): the split writes nothing, and every test
// skips naming it. Any other refusal or crash runs the tests, which fail on it.
const DRIFT = [/^split: manifest[\w-]*\.json: manifest: module .+ (?:is not in the source|starts at line \d+, not after .+|must start at line 1)$/,
  /^split: manifest[\w-]*\.json: module .+ is \d+ lines, over the cap of \d+$/, /^split: manifest[\w-]*\.json: the declaration at line \d+ .* binds names the split can't read whole/,
  /^split: nothing written$/];
const splitLines = head.r.stderr.trim().split('\n').filter(Boolean);
const SPLIT_SKIP = head.r.status === 1 && splitLines.length > 0 && splitLines.every((l) => DRIFT.some((re) => re.test(l))) ? `HEAD's split stopped on manifest drift: ${splitLines.slice(0, 3).join('; ')}` : false;
// A release file drifted at HEAD: its patch is stale with "no longer applies" and HEAD's file is not the
// blob the patch was made from (the patch's full index line). A patch that fails on the very file it was
// made from is broken, not drifted, and is judged.
function driftSkip(patch) {
  if (SPLIT_SKIP) return SPLIT_SKIP;
  if (SPLIT_TREE) return false; // nothing was patched in a split tree, so nothing drifted
  const p = path.join(splitSrc, 'overlay', AREA, 'patches', patch);
  const madeFrom = fs.existsSync(p) ? fs.readFileSync(p, 'utf8').match(/^index ([0-9a-f]{40})\.\./m)?.[1] : undefined;
  const now = run('git', ['-C', root, 'rev-parse', `${sha}:${PATCHES[patch]}`]).stdout.trim();
  const s = mine(head.j, 'stale').find((x) => x.kind === 'patch' && x.name === patch);
  return s && /^no longer applies/.test(s.why) && madeFrom && madeFrom !== now ? `${PATCHES[patch]} drifted at HEAD (${now.slice(0, 8)}, the patch was made from ${madeFrom.slice(0, 8)}); the parity run reports it: ${s.why}` : false;
}
// package-check.mjs drifted at HEAD: its text is not the one the ledger entry was written against
function checkSkip() {
  if (SPLIT_SKIP) return SPLIT_SKIP;
  if (SPLIT_TREE) return false; // in a split tree HEAD's package-check.mjs is the shipped one, which the tests judge
  let entry = null;
  try { entry = JSON.parse(fs.readFileSync(ENTRY, 'utf8')); } catch { return false; }
  const now = sha256(show(CHECK));
  return typeof entry?.source_sha256 === 'string' && entry.source_sha256 !== now ? `${CHECK} changed at HEAD (sha256 ${now.slice(0, 12)}, the area's copy and its ledger entry were written against ${entry.source_sha256.slice(0, 12)}); remake the copy and the entry; the parity run reports the void entry` : false;
}
// the area's whole copy of package-check.mjs written at HEAD
function checkWritten() {
  assert.equal(head.r.status, 0, head.r.stderr);
  if (SPLIT_TREE) return assert.equal(head.read(CHECK), fs.readFileSync(CHECK_COPY, 'utf8'), `the tree's ${CHECK} is the area's copy, byte for byte`);
  assert.ok(items(mine(head.j, 'applied')).includes(`file ${CHECK}`), `the area writes ${CHECK}: ${items(mine(head.j, 'applied')).join('; ')}`);
  assert.equal(head.read(CHECK), fs.readFileSync(CHECK_COPY, 'utf8'), `the tree's ${CHECK} is the area's copy`);
}
// the patch applied at HEAD
function applied(patch) {
  assert.equal(head.r.status, 0, head.r.stderr);
  // in a split tree the tool hands HEAD back unchanged (kit-1775), so the file each test reads is the shipped one
  if (SPLIT_TREE) return assert.equal(head.j.already_split, true, `${patch}: in a split tree the split hands HEAD back: ${head.r.stdout.slice(0, 300)}`);
  const s = mine(head.j, 'stale').find((x) => x.name === patch);
  assert.equal(s, undefined, `${patch} applies: ${s?.why}`);
  assert.ok(items(mine(head.j, 'applied')).includes(`patch ${patch}`), `${patch} is applied: ${items(mine(head.j, 'applied')).join('; ')}`);
}

// ---- a YAML reader for the subset the workflows are written in (release-workflow.test.mjs's) ----
function yaml(text) {
  const lines = text.split('\n');
  if (lines.some((l) => /^\s*\t/.test(l))) throw new Error('yaml: a tab in the indentation');
  const indentOf = (l) => l.length - l.trimStart().length;
  const skip = (i) => { while (i < lines.length && (/^\s*$/.test(lines[i]) || /^\s*#/.test(lines[i]))) i++; return i; };
  const scalar = (s) => {
    s = s.trim();
    if (s === '{}') return {};
    if (s === '[]') return [];
    if (/^'.*'$/.test(s)) return s.slice(1, -1).replaceAll("''", "'");
    if (/^".*"$/.test(s)) return JSON.parse(s);
    if (/^\[.*\]$/.test(s)) return s.slice(1, -1).split(',').map((x) => scalar(x));
    if (/^[&*!>]|^\{| #/.test(s)) throw new Error(`yaml: unsupported scalar ${s}`);
    return s;
  };
  const value = (rest, i, indent) => {
    if (rest === '|' || rest === '|-') {
      const body = [];
      let j = i + 1;
      while (j < lines.length && (/^\s*$/.test(lines[j]) || indentOf(lines[j]) > indent)) body.push(lines[j++]);
      while (body.length && /^\s*$/.test(body[body.length - 1])) body.pop();
      const cut = Math.min(...body.filter((l) => l.trim()).map(indentOf));
      return [body.map((l) => l.slice(cut)).join('\n') + (rest === '|' ? '\n' : ''), j];
    }
    if (rest !== '') return [scalar(rest), i + 1];
    const j = skip(i + 1);
    if (j >= lines.length || indentOf(lines[j]) <= indent) return [null, j];
    return block(j, indentOf(lines[j]));
  };
  const block = (i, indent) => {
    i = skip(i);
    if (lines[i].trimStart().startsWith('- ')) {
      const list = [];
      while (i < lines.length && indentOf(lines[i]) === indent && lines[i].trimStart().startsWith('- ')) {
        const item = lines[i].slice(indent + 2);
        if (/^[\w.-]+:( |$)/.test(item)) {
          lines[i] = `${' '.repeat(indent + 2)}${item}`;
          const [v, j] = block(i, indent + 2);
          list.push(v);
          i = skip(j);
        } else { list.push(scalar(item)); i = skip(i + 1); }
      }
      return [list, i];
    }
    const map = {};
    while (i < lines.length && indentOf(lines[i]) === indent && !lines[i].trimStart().startsWith('- ')) {
      const m = /^([\w.-]+):(?: (.*))?$/.exec(lines[i].trim());
      if (!m) throw new Error(`yaml: can't read line ${i + 1}: ${lines[i]}`);
      if (m[1] in map) throw new Error(`yaml: ${m[1]} twice`);
      const [v, j] = value((m[2] ?? '').trim(), i, indent);
      map[m[1]] = v;
      i = skip(j);
    }
    if (i < lines.length && indentOf(lines[i]) > indent) throw new Error(`yaml: line ${i + 1} is indented under nothing`);
    return [map, i];
  };
  const [doc, end] = block(0, 0);
  if (skip(end) < lines.length) throw new Error(`yaml: unread from line ${end + 1}`);
  return doc;
}
const REL = '.github/workflows/release.yml';
const DEP = '.github/workflows/box-deploy.yml';
const step = (job, name) => job.steps.find((s) => s.name === name);
const RELEASE_ONLY = "github.event_name == 'release' && github.repository == 'sanctuarycomputer/devteam' && !github.event.release.prerelease";
// the tree's deploy (kit-1051): after assets, and after npm unless npm was skipped (NPM_PUBLISH unset)
const DEPLOY_IF = `\${{ !cancelled() && needs.assets.result == 'success' && (needs.npm.result == 'success' || needs.npm.result == 'skipped') && ${RELEASE_ONLY} }}`;
// main's box-deploy lines for a minor that fails its stamp check (kit-1051, ruling m-20261128-145147414):
// a released tag is never moved, so it is fixed forward with the next minor
const MAIN_STAMP_LINES = [
  '# a released tag is never moved, so a minor cut before its release-prep PR is fixed',
  '# forward: its patches can\'t land (it never deployed), so the next minor',
  'echo "refusing $TAG: cloud/Dockerfile isn\'t stamped and pinned for it, and a released tag is never moved, so box-pins bump --release $TAG can\'t land for it; run box-pins bump --release v$mx.$((my + 1)).0 in a release-prep PR, merge it, and cut v$mx.$((my + 1)).0"',
  'echo "refusing $TAG: cloud/Dockerfile isn\'t stamped and pinned for it, and a released tag is never moved; cut the next minor after a release-prep PR (box-pins bump --release <it>)"',
];

test('S1 the tree\'s package.json: layout 2, bin devteam -> docs/devteam/scripts/cli.mjs, dependencies {}, nothing else changed', { skip: driftSkip('package-json.patch') }, () => {
  applied('package-json.patch');
  const was = JSON.parse(show('package.json'));
  const p = JSON.parse(head.read('package.json'));
  assert.deepEqual(p.devteam, { layout: 2 }, 'S1 "devteam": { "layout": 2 }');
  assert.deepEqual(p.bin, BIN, 'S1 bin { "devteam": "docs/devteam/scripts/cli.mjs" }');
  assert.deepEqual(p.dependencies, {}, 'S1 dependencies still {}');
  assert.ok(head.has(BIN.devteam), 'S1 the bin is a file of the tree');
  if (SPLIT_TREE) {
    // no main's package.json here: the shipped one holds exactly these keys, its files and its repository
    assert.deepEqual(Object.keys(p).sort(), ['bin', 'dependencies', 'description', 'devteam', 'files', 'license', 'name', 'repository', 'version'], 'S1 the tree\'s package.json holds nothing else');
    assert.deepEqual([p.name, p.files, p.repository], ['@sanctuarycomputer/devteam', ['docs/devteam/', '!docs/devteam/project/', '!docs/devteam/run/'], { type: 'git', url: 'git+https://github.com/sanctuarycomputer/devteam.git' }], 'S1 the name, files and repository');
    return;
  }
  const { devteam: _a, bin: _b, ...rest } = p;
  const { devteam: _c, bin: _d, ...restWas } = was;
  assert.deepEqual(rest, restWas, 'S1 nothing else in package.json changed');
});

test('S2 release.yml\'s build job builds each app at /next and again with DEVTEAM_BASE_PATH empty, from a fresh out/, and hands the second on as apps', { skip: driftSkip('release-yml.patch') }, () => {
  applied('release-yml.patch');
  const w = yaml(head.read(REL));
  const build = w.jobs.build;
  assert.deepEqual(build.permissions, { contents: 'read' }, 'S2 the build job still has contents: read only');
  const up = build.steps.filter((s) => s.uses === 'actions/upload-artifact@v4');
  assert.deepEqual(up.map((s) => s.with), [
    { name: 'alpha', path: '${{ runner.temp }}/alpha/', 'if-no-files-found': 'ignore', 'retention-days': '1' },
    { name: 'apps', path: '${{ runner.temp }}/apps/', 'if-no-files-found': 'ignore', 'retention-days': '1' },
  ], 'S2 the build uploads alpha and apps');
  // run the step as Actions runs it (bash -eo pipefail), in a fixture with two apps and an npm that
  // records the base path its build saw and leaves a file only the /next build makes
  const d = scratch('build');
  const work = path.join(d, 'work');
  for (const app of ['dashboard', 'hub']) { fs.mkdirSync(path.join(work, 'apps', app), { recursive: true }); fs.writeFileSync(path.join(work, 'apps', app, 'package.json'), '{ "name": "app", "private": true }\n'); }
  const bin = path.join(d, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'npm'), `#!/bin/bash
set -e
[ "$1" = ci ] && exit 0
[ "$1 $2" = "run build" ] || exit 9
mkdir -p out
printf 'base=[%s] set=%s\\n' "$DEVTEAM_BASE_PATH" "\${DEVTEAM_BASE_PATH+yes}" > out/index.html
[ "$DEVTEAM_BASE_PATH" = /next ] && echo only-next > out/next-only.txt
exit 0
`, { mode: 0o755 });
  const temp = path.join(d, 'temp');
  fs.mkdirSync(temp);
  const s = step(build, 'Build each app');
  const r = run('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', s.run], { cwd: work, env: { ...env, PATH: `${bin}${path.delimiter}${env.PATH}`, RUNNER_TEMP: temp } });
  assert.equal(r.status, 0, `S2 the build step runs: ${r.stderr}`);
  for (const app of ['dashboard', 'hub']) {
    assert.equal(fs.readFileSync(path.join(temp, 'alpha', app, 'index.html'), 'utf8'), 'base=[/next] set=yes\n', `S2 ${app}'s alpha is built at /next`);
    assert.equal(fs.readFileSync(path.join(temp, 'apps', app, 'index.html'), 'utf8'), 'base=[] set=yes\n', `S2 ${app}'s root build has DEVTEAM_BASE_PATH set and empty`);
    assert.ok(fs.existsSync(path.join(temp, 'alpha', app, 'next-only.txt')), `S2 ${app}'s alpha keeps its own files`);
    assert.ok(!fs.existsSync(path.join(temp, 'apps', app, 'next-only.txt')), `S2 ${app}'s root build starts from a fresh out/`);
  }
});

test('S3 release.yml\'s check and publish jobs stage the apps with --apps; deploy calls box-deploy.yml after assets and npm (DEPLOY_IF), on a full release only, passing the hook; the triggers are kept', { skip: driftSkip('release-yml.patch') }, () => {
  applied('release-yml.patch');
  const w = yaml(head.read(REL));
  // in a split tree there is no main's file: the triggers are stated, and the tree's copies of
  // release-workflow.pack's W1, W3 and W4 pin publish, assets and npm step by step
  const was = SPLIT_TREE ? null : yaml(show(REL));
  if (SPLIT_TREE) assert.deepEqual(w.on, { release: { types: ['published'] }, pull_request: { paths: [REL, DEP, 'package.json', 'apps/**', 'test/release/**'] } }, 'S3 the triggers: a published release, and a pull request that changes the release files');
  else {
    assert.deepEqual(w.on.release, was.on.release, 'S3 the release event is kept');
    assert.deepEqual(w.on.pull_request, { paths: [...was.on.pull_request.paths.slice(0, 1), DEP, ...was.on.pull_request.paths.slice(1)] }, 'S3 a pull request that changes box-deploy.yml runs release.yml too, the rest of its paths kept');
    assert.deepEqual(Object.keys(w.on).sort(), Object.keys(was.on).sort(), 'S3 no other trigger');
  }
  assert.equal(w.on.release.types[0], 'published', 'S3 on release: published');
  for (const name of ['check', 'publish']) {
    const job = w.jobs[name];
    const dl = job.steps.filter((s) => s.uses === 'actions/download-artifact@v4').map((s) => s.with);
    assert.deepEqual(dl, [
      { pattern: 'alpha', 'merge-multiple': 'true', path: '${{ runner.temp }}/alpha' },
      { pattern: 'apps', 'merge-multiple': 'true', path: '${{ runner.temp }}/apps' },
    ], `S3 ${name} downloads alpha and apps`);
    const c = step(job, 'Check the package').run;
    assert.match(c, /^node test\/release\/package-check\.mjs .*--alpha "\$RUNNER_TEMP\/alpha" --apps "\$RUNNER_TEMP\/apps" --out "\$RUNNER_TEMP\/pack"/m, `S3 ${name}'s check passes --apps`);
  }
  const dep = w.jobs.deploy;
  assert.ok(dep, 'S3 a deploy job');
  assert.equal(dep.uses, './.github/workflows/box-deploy.yml', 'S3 deploy calls box-deploy.yml from this commit');
  assert.deepEqual(dep.needs, ['assets', 'npm'], 'S3 deploy runs after assets, and npm');
  assert.equal(dep.if, DEPLOY_IF, 'S3 deploy runs after assets succeeds and npm succeeds or is skipped, on a full release in this repository');
  assert.deepEqual(dep.permissions, { contents: 'read', actions: 'read' }, 'S3 the called job gets what box-deploy needs, no more');
  assert.deepEqual(dep.secrets, { RENDER_DEPLOY_HOOK: '${{ secrets.RENDER_DEPLOY_HOOK }}' }, 'S3 the hook passed by name, nothing inherited');
  assert.equal(dep.steps, undefined, 'S3 deploy has no steps of its own');
  assert.equal(dep['runs-on'], undefined, 'S3 deploy has no runner of its own');
  assert.equal(w.jobs.publish.environment, 'npm-publish', 'S3 publish is still in npm-publish');
  assert.deepEqual(Object.keys(w.jobs).sort(), ['assets', 'build', 'check', 'deploy', 'npm', 'publish'], 'S3 the jobs');
  if (SPLIT_TREE) return;
  // the tree keeps main's three release jobs: assets and npm as they are, publish but for the apps
  assert.deepEqual(w.jobs.assets, was.jobs.assets, 'S3 the tree keeps main\'s assets job');
  assert.deepEqual(w.jobs.npm, was.jobs.npm, 'S3 the tree keeps main\'s npm job');
  const noApps = (steps) => steps.filter((s) => s.with?.pattern !== 'apps').map((s) => (s.run ? { ...s, run: s.run.replace(' --apps "$RUNNER_TEMP/apps"', '') } : s));
  const { steps: ps, ...pRest } = w.jobs.publish;
  const { steps: ps0, ...pRest0 } = was.jobs.publish;
  assert.deepEqual(pRest, pRest0, 'S3 publish\'s rights, environment and outputs are main\'s');
  assert.deepEqual(noApps(ps), ps0, 'S3 publish\'s steps are main\'s, but for the apps');
});

test('S3b the tree\'s deploy if is true exactly when assets succeeded and npm succeeded or was skipped', { skip: driftSkip('release-yml.patch') }, () => {
  applied('release-yml.patch');
  const cond = yaml(head.read(REL)).jobs.deploy.if;
  const evaluate = (assets, npm, cancelled) => {
    const m = /^\$\{\{ (.*) \}\}$/.exec(cond);
    assert.ok(m, `S3b the if is one expression: ${cond}`);
    const js = m[1].replace(/!cancelled\(\)/g, String(!cancelled)).replace(/needs\.(assets|npm)\.result/g, (_, j) => JSON.stringify(j === 'assets' ? assets : npm))
      .replace(/github\.event_name/g, '"release"').replace(/github\.repository/g, '"sanctuarycomputer/devteam"').replace(/github\.event\.release\.prerelease/g, 'false').replaceAll("'", '"').replace(/==/g, '===');
    assert.doesNotMatch(js, /[a-z_]+\.[a-z_]/i, `S3b nothing left unread: ${js}`);
    return Function(`return (${js});`)();
  };
  const R = ['success', 'skipped', 'failure', 'cancelled'];
  for (const a of R) for (const n of R) for (const c of [false, true]) {
    assert.equal(evaluate(a, n, c), !c && a === 'success' && (n === 'success' || n === 'skipped'), `S3b assets ${a}, npm ${n}${c ? ', the run cancelled' : ''}`);
  }
});

test('S4 box-deploy.yml takes workflow_call only, and a patch\'s minor is read from box-deploy.yml\'s runs and release.yml\'s deploy jobs; its step otherwise keeps every line', { skip: driftSkip('box-deploy-yml.patch') }, () => {
  applied('box-deploy-yml.patch');
  const w = yaml(head.read(DEP));
  // in a split tree there is no main's file: what main's gave is stated, and the line-by-line comparison runs
  // only at the source (the tree's machine.box copy runs the step's branches)
  const was = SPLIT_TREE ? null : yaml(show(DEP));
  assert.deepEqual(w.on, { workflow_call: { secrets: { RENDER_DEPLOY_HOOK: { required: 'false' } } } }, 'S4 workflow_call is the one trigger, its release trigger removed');
  assert.equal(w.concurrency, undefined, 'S4 no workflow-level concurrency');
  const job = w.jobs.deploy;
  assert.deepEqual(job.concurrency, SPLIT_TREE ? { group: 'box-deploy', 'cancel-in-progress': 'false' } : was.concurrency, 'S4 the same concurrency, on the job');
  assert.equal(job.if, "github.repository == 'sanctuarycomputer/devteam' && github.event_name == 'release' && !github.event.release.prerelease", 'S4 only for a full release event in this repository');
  assert.equal(job.environment, 'box', 'S4 still in the box environment');
  assert.deepEqual(job.permissions, SPLIT_TREE ? { contents: 'read', actions: 'read' } : was.jobs.deploy.permissions, 'S4 the same permissions');
  const r = step(job, 'Deploy the box at this release\'s commit');
  const EVENT = { HOOK: '${{ secrets.RENDER_DEPLOY_HOOK }}', SHA: '${{ github.sha }}', TAG: '${{ github.event.release.tag_name }}', PUBLISHED: '${{ github.event.release.published_at }}', GH_TOKEN: '${{ github.token }}', GH_REPO: '${{ github.repository }}' };
  assert.deepEqual(r.env, SPLIT_TREE ? EVENT : step(was.jobs.deploy, 'Deploy the box at this release\'s commit').env, 'S4 the step reads the same event fields');
  assert.match(r.run, /gh run list --workflow box-deploy\.yml --commit "\$base" -L 100 --json event,conclusion/, 'S4 a patch still reads box-deploy.yml\'s runs (a minor before R)');
  assert.match(r.run, /gh run list --workflow release\.yml --commit "\$base" -L 100 --json databaseId,event/, 'S4 and release.yml\'s runs at its minor');
  assert.match(r.run, /select\(\.name == "deploy \/ deploy" and \.conclusion == "success"\)/, 'S4 counting only a successful deploy job, never a run that only published');
  if (SPLIT_TREE) {
    assert.ok(r.run.includes('and its package is already published, so it can\'t be published again; run box-pins bump --release v$mx.$((my + 1)).0 in a release-prep PR, merge it, and cut v$mx.$((my + 1)).0"'), 'S4 a minor refused for its stamp is told to cut the next minor');
    for (const l of MAIN_STAMP_LINES) assert.ok(!r.run.includes(l), `S4 main's old advice is gone: ${l}`);
    return;
  }
  const r0 = step(was.jobs.deploy, 'Deploy the box at this release\'s commit');
  const now = new Set(r.run.split('\n'));
  assert.deepEqual(r0.run.split('\n').filter((l) => !now.has(l)).map((l) => l.trim()), [
    ...MAIN_STAMP_LINES,
    '# any box-deploy run at the minor\'s commit, for its release, that concluded success',
  ], 'S4 the step drops only the minor\'s old advice and a comment; every other line is kept');
  assert.deepEqual(job.steps.slice(0, -1), was.jobs.deploy.steps.slice(0, -1), 'S4 the steps before it are unchanged');
});

// a git repo of the tree's package files (package.json, README.md, docs/devteam/) and apps/<app>/package.json
// stubs, committed, from which the tree's own package-check runs
function treeRepo(name, { pkg, apps = ['dashboard', 'hub'], before } = {}) {
  const d = scratch(name);
  const repo = path.join(d, 'repo');
  fs.mkdirSync(repo);
  for (const f of ['package.json', 'README.md']) fs.copyFileSync(path.join(head.out, f), path.join(repo, f));
  fs.cpSync(path.join(head.out, 'docs', 'devteam'), path.join(repo, 'docs', 'devteam'), { recursive: true });
  if (pkg) fs.writeFileSync(path.join(repo, 'package.json'), `${JSON.stringify(pkg(JSON.parse(head.read('package.json'))), null, 2)}\n`);
  for (const a of apps) { fs.mkdirSync(path.join(repo, 'apps', a), { recursive: true }); fs.writeFileSync(path.join(repo, 'apps', a, 'package.json'), '{ "name": "app", "private": true }\n'); }
  before?.(repo);
  const g = (...a) => execFileSync('git', a, { cwd: repo, stdio: 'pipe', env });
  g('init', '-q', '-b', 'main');
  g('add', '-A');
  // a case that commits docs/devteam/apps/ commits it even where the tree's docs/devteam/.gitignore ignores apps/
  // (a split tree's does; the area-alone split's doesn't)
  if (fs.existsSync(path.join(repo, 'docs', 'devteam', 'apps'))) g('add', '-f', 'docs/devteam/apps');
  g('-c', 'user.email=t@example.invalid', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'tree');
  g('-c', 'tag.gpgsign=false', 'tag', 'v1.2.3');
  const home = path.join(d, 'home');
  fs.mkdirSync(home);
  return { d, repo, home };
}
// the fixture's out/ folders as a build job stages them, known types only (or keeping the rest)
function built(d, name, { apps = fs.readdirSync(AB), keepUnknown = false } = {}) {
  const a = path.join(d, name);
  for (const app of apps) fs.cpSync(path.join(AB, app, 'out'), path.join(a, app), { recursive: true });
  const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) walk(f); else if (!keepUnknown && !KNOWN.includes(path.extname(e.name).slice(1))) fs.rmSync(f); } };
  if (fs.existsSync(a)) walk(a);
  return a;
}
const list = (dir, prefix) => { const out = []; const walk = (abs, rel) => { for (const e of fs.readdirSync(abs, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(abs, e.name), `${rel}${e.name}/`); else out.push(`${prefix}${rel}${e.name}`); } }; walk(dir, ''); return out.sort(); };
// a .tgz of the given entries ({ name, body }), as release-workflow.test.mjs writes one
function tgz(entries) {
  const blocks = [];
  for (const e of entries) {
    const body = Buffer.from(e.body ?? '');
    const h = Buffer.alloc(512);
    h.write(e.name, 0, 100, 'utf8');
    h.write('0000644\0', 100);
    h.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124);
    h.write('0', 156);
    h.write('ustar\0', 257);
    h.write('00', 263);
    blocks.push(h, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  return zlib.gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}
// a fake npm first on PATH: it runs the real npm; after a real pack it puts $FAKE_NPM_TGZ in its place, and with
// $FAKE_NPM_OMIT (a package path) it leaves that file out of both the dry run's list and the packed tarball
function fakeNpm(d) {
  const bin = path.join(d, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  const realNpm = execFileSync('sh', ['-c', 'command -v npm'], { encoding: 'utf8', env }).trim();
  fs.writeFileSync(path.join(bin, 'npm'), `#!${process.execPath}
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const a = process.argv.slice(2);
const r = spawnSync(${JSON.stringify(realNpm)}, a, { encoding: 'utf8', env: process.env });
const omit = process.env.FAKE_NPM_OMIT;
if (omit && a[0] === 'pack' && a.includes('--dry-run') && r.status === 0) { const j = JSON.parse(r.stdout); j[0].files = j[0].files.filter((x) => x.path !== omit); j[0].entryCount = j[0].files.length; r.stdout = JSON.stringify(j); }
if (omit && a[0] === 'pack' && !a.includes('--dry-run') && r.status === 0) {
  const zlib = require('node:zlib');
  const d = a[a.indexOf('--pack-destination') + 1];
  for (const f of fs.readdirSync(d)) {
    if (!f.endsWith('.tgz')) continue;
    const buf = zlib.gunzipSync(fs.readFileSync(path.join(d, f)));
    const keep = [];
    for (let o = 0; o + 512 <= buf.length;) {
      const h = buf.subarray(o, o + 512);
      if (h.every((b) => b === 0)) { keep.push(buf.subarray(o)); break; }
      const size = parseInt(h.subarray(124, 136).toString().replace(/\0.*$/s, '').trim() || '0', 8);
      const end = o + 512 + Math.ceil(size / 512) * 512;
      if (h.subarray(0, 100).toString().replace(/\0.*$/s, '') !== 'package/' + omit) keep.push(buf.subarray(o, end));
      o = end;
    }
    fs.writeFileSync(path.join(d, f), zlib.gzipSync(Buffer.concat(keep)));
  }
}
if (process.env.FAKE_NPM_TGZ && a[0] === 'pack' && !a.includes('--dry-run') && r.status === 0) { const d = a[a.indexOf('--pack-destination') + 1]; for (const f of fs.readdirSync(d)) if (f.endsWith('.tgz')) fs.copyFileSync(process.env.FAKE_NPM_TGZ, path.join(d, f)); }
process.stdout.write(r.stdout ?? ''); process.stderr.write(r.stderr ?? ''); process.exitCode = r.status ?? 1;
`, { mode: 0o755 });
  return bin;
}
function check(fx, args, extraEnv = {}, nodeArgs = []) {
  const r = spawnSync(process.execPath, [...nodeArgs, path.join(head.out, 'test', 'release', 'package-check.mjs'), '--tag', 'v1.2.3', '--out', path.join(fx.d, 'out'), ...args], { cwd: fx.repo, env: { ...env, HOME: fx.home, ...extraEnv }, encoding: 'utf8', timeout: 180_000 });
  // a check that didn't end says so beside what it printed (parity run 50548536047 said only its refusal)
  return { status: r.status, out: r.stdout, err: `${r.stderr}${r.error ? `[the check: ${r.error.code}, ${r.signal}]` : ''}` };
}

// a file to --require that says so on stderr when process.exit() is called (it goes through process.reallyExit)
function spyIn(d) {
  const spy = path.join(d, 'spy.cjs');
  fs.writeFileSync(spy, "const real = process.reallyExit; process.reallyExit = (c) => { require('node:fs').writeSync(2, 'CALLED process.exit\\n'); real.call(process, c); };\n");
  return spy;
}

test('S5 npm pack --dry-run of the tree lists cli.mjs, lib/**, the launcher and the built apps, and its package check packs it with no dependency', { skip: checkSkip() || driftSkip('package-json.patch') }, () => {
  checkWritten();
  applied('package-json.patch');
  const fx = treeRepo('pack');
  const alpha = built(fx.d, 'alpha');
  const apps = built(fx.d, 'apps');
  const r = check(fx, ['--alpha', alpha, '--apps', apps], {}, ['--require', spyIn(fx.d)]);
  assert.equal(r.status, 0, `S5 the tree's package check packs layout 2 (${r.err})`);
  assert.doesNotMatch(r.err, /CALLED process\.exit/, 'S5 a check that passes ends without process.exit() too (S14)');
  const files = fs.readFileSync(path.join(fx.d, 'out', 'files.txt'), 'utf8').trim().split('\n');
  const dry = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts', '--no-update-notifier'], { cwd: fx.repo, env: { ...env, HOME: fx.home }, encoding: 'utf8', timeout: 180_000 });
  assert.equal(dry.status, 0, `S5 npm pack --dry-run runs (${dry.stderr})`);
  const listed = JSON.parse(dry.stdout)[0].files.map((f) => f.path).sort();
  assert.deepEqual(listed, files, 'S5 the dry run lists what the check packed');
  const lib = list(path.join(head.out, 'docs', 'devteam', 'scripts', 'lib'), 'docs/devteam/scripts/lib/');
  assert.ok(lib.length > 10, `S5 the tree has its modules (${lib.length})`);
  for (const f of ['docs/devteam/scripts/cli.mjs', 'docs/devteam/scripts/devteam.mjs', ...lib]) assert.ok(listed.includes(f), `S5 the dry run lists ${f}`);
  const wantApps = list(apps, 'docs/devteam/apps/');
  assert.ok(wantApps.some((f) => f.endsWith('hub/threads/one/index.html')), 'S5 the fixture\'s nested route is staged');
  assert.deepEqual(listed.filter((f) => f.startsWith('docs/devteam/apps/')), wantApps, 'S5 the dry run lists exactly the built apps under docs/devteam/apps/');
  assert.deepEqual(listed.filter((f) => f.startsWith('docs/devteam/alpha/')), list(alpha, 'docs/devteam/alpha/'), 'S5 and the alpha');
  const pkg = JSON.parse(fs.readFileSync(path.join(fx.repo, 'package.json'), 'utf8'));
  assert.deepEqual([pkg.dependencies, pkg.devDependencies, pkg.peerDependencies, pkg.optionalDependencies, pkg.bin, pkg.devteam], [{}, undefined, undefined, undefined, BIN, { layout: 2 }], 'S5 no dependency, the bin, layout 2');
  assert.match(r.out, /^ok: @sanctuarycomputer\/devteam@1\.2\.3, \d+ files, packed by npm /m, 'S5 the ok line');
});

test('S6 the tree\'s package check refuses a layout-2 package whose bin or apps are wrong, and --apps or a bin on layout 1', { skip: checkSkip() }, () => {
  checkWritten();
  const cases = [
    ['a bin naming another file', { pkg: (p) => ({ ...p, bin: { devteam: 'docs/devteam/scripts/devteam.mjs' } }) }, (fx) => ['--apps', built(fx.d, 'apps')], /^package-check: refusing: package\.json's bin is \{"devteam":"docs\/devteam\/scripts\/devteam\.mjs"\}: layout 2's is \{"devteam":"docs\/devteam\/scripts\/cli\.mjs"\}$/m],
    ['a bin on layout 1', { pkg: (p) => ({ ...p, devteam: { layout: 1 } }) }, () => [], /^package-check: refusing: package\.json declares a bin$/m],
    ['--apps on layout 1', { pkg: (p) => { const { bin: _b, ...q } = p; return { ...q, devteam: { layout: 1 } }; } }, (fx) => ['--apps', built(fx.d, 'apps')], /^package-check: refusing: --apps is for a layout-2 package/m],
    ['apps missing an app', {}, (fx) => ['--apps', built(fx.d, 'apps', { apps: ['hub'] })], /^package-check: refusing: the apps holds hub, but the tree's apps are dashboard, hub$/m],
    ['no apps for a tree that has them', {}, () => [], /^package-check: refusing: the apps holds no app, but the tree's apps are dashboard, hub$/m],
    ['an app file of an unknown type', {}, (fx) => ['--apps', built(fx.d, 'apps', { keepUnknown: true })], /^package-check: refusing: the apps's \S+ is of an unknown type/m],
    ['layout 2 without cli.mjs', { before: (repo) => fs.rmSync(path.join(repo, 'docs', 'devteam', 'scripts', 'cli.mjs')) }, (fx) => ['--apps', built(fx.d, 'apps')], /^package-check: refusing: the tree has no docs\/devteam\/scripts\/cli\.mjs, the bin layout 2 names$/m],
    ['a tree that tracks docs/devteam/apps/', { before: (repo) => { fs.mkdirSync(path.join(repo, 'docs', 'devteam', 'apps', 'hub'), { recursive: true }); fs.writeFileSync(path.join(repo, 'docs', 'devteam', 'apps', 'hub', 'index.html'), '<p>committed</p>\n'); } }, (fx) => ['--apps', built(fx.d, 'apps')], /^package-check: refusing: the tree already has docs\/devteam\/apps\/$/m],
  ];
  for (const [what, o, args, want] of cases) {
    const fx = treeRepo(what.replace(/\W+/g, '-'), o);
    const r = check(fx, ['--alpha', built(fx.d, 'alpha'), ...args(fx)]);
    assert.equal(r.status, 1, `S6 ${what}: refused (${r.err}${r.out.slice(-200)})`);
    assert.match(r.err, want, `S6 ${what}`);
    assert.ok(!fs.existsSync(path.join(fx.d, 'out', 'package.tgz')), `S6 ${what}: no package.tgz`);
  }
  // a tarball whose apps file differs from the staged one, or holds one never staged (spec-2 F2-1)
  for (const [what, entry, want] of [
    ['an apps file whose packed bytes differ', { name: 'package/docs/devteam/apps/dashboard/index.html', body: 'not the staged bytes' }, /^package-check: refusing: the tarball's docs\/devteam\/apps\/dashboard\/index\.html differs from the apps'$/m],
    ['an apps file packed but never staged', { name: 'package/docs/devteam/apps/hub/never.html', body: 'x' }, /^package-check: refusing: the tarball holds docs\/devteam\/apps\/hub\/never\.html, which the apps didn't stage$/m],
  ]) {
    const fx = treeRepo(what.replace(/\W+/g, '-'));
    const swap = path.join(fx.d, 'swap.tgz');
    fs.writeFileSync(swap, tgz([entry]));
    const r = check(fx, ['--alpha', built(fx.d, 'alpha'), '--apps', built(fx.d, 'apps')], { PATH: `${fakeNpm(fx.d)}${path.delimiter}${env.PATH}`, FAKE_NPM_TGZ: swap });
    assert.equal(r.status, 1, `S6 ${what}: refused (${r.err})`);
    assert.match(r.err, want, `S6 ${what}`);
    assert.ok(!fs.existsSync(path.join(fx.d, 'out', 'package.tgz')), `S6 ${what}: no package.tgz`);
  }
  // a staged apps file that npm leaves out of both the dry run and the tarball, so the two agree (final-1b F2)
  {
    const fx = treeRepo('apps-file-left-out');
    const r = check(fx, ['--alpha', built(fx.d, 'alpha'), '--apps', built(fx.d, 'apps')], { PATH: `${fakeNpm(fx.d)}${path.delimiter}${env.PATH}`, FAKE_NPM_OMIT: 'docs/devteam/apps/dashboard/index.html' });
    assert.equal(r.status, 1, `S6 a staged apps file packed by neither: refused (${r.err})`);
    assert.match(r.err, /^package-check: refusing: the tarball is missing docs\/devteam\/apps\/dashboard\/index\.html$/m, 'S6 a staged apps file packed by neither');
    assert.ok(!fs.existsSync(path.join(fx.d, 'out', 'package.tgz')), 'S6 a staged apps file packed by neither: no package.tgz');
  }
});

// process.exit() can hang for ever after the refusal is printed: it joins V8's workers, and one may be
// waiting for a garbage collection only the main thread can run (nodejs/node#64274). A rare race, so the
// test looks for the call, not the hang.
test('S14 the package check ends without process.exit(), whose join of a V8 worker can hang, and a git or npm step that never ends is refused by name', { skip: checkSkip() }, async () => {
  checkWritten();
  const fx = treeRepo('ends');
  const spy = spyIn(fx.d);
  const by = (args, o = {}) => check(fx, args, o, ['--require', spy]);
  // the spy sees a call
  assert.match(spawnSync(process.execPath, ['--require', spy, '-e', 'process.exit(3)'], { encoding: 'utf8', env }).stderr, /CALLED process\.exit/, 'S14 the spy sees process.exit()');
  for (const [what, r, status, want] of [
    ['a refusal', by([]), 1, /^package-check: refusing: the alpha holds no app/m],
    ['bad usage', by(['--nope', 'x']), 2, /^usage: node test\/release\/package-check\.mjs /m],
    ['an error that is no refusal', by(['--out', path.join(fx.repo, 'README.md', 'x')]), 1, /^package-check: failed: Error: ENOTDIR/m],
  ]) {
    assert.equal(r.status, status, `S14 ${what}: exit ${status} (${r.err})`);
    assert.match(r.err, want, `S14 ${what}: says so`);
    assert.doesNotMatch(r.err, /CALLED process\.exit/, `S14 ${what}: ends without process.exit()`);
  }
  // a step's limit: 60 s, which the variable can only shorten
  const { stepMs } = await import(pathToFileURL(path.join(head.out, CHECK)).href);
  for (const [v, ms] of [[undefined, 60_000], ['', 60_000], ['0', 60_000], ['-5', 60_000], ['1.5', 60_000], ['x', 60_000], ['90000', 60_000], ['3000', 3000]]) assert.equal(stepMs(v), ms, `S14 a step's limit with ${v}`);
  // one git or npm step never ends, the others are the real ones; the four run at once, each its 3 s
  const real = (cmd) => execFileSync('sh', ['-c', `command -v ${cmd}`], { encoding: 'utf8', env }).trim();
  const stuck = [
    ['npm', '--version', () => ['--min-npm', '1.0.0'], /^package-check: refusing: npm --version did not finish in 3 s$/m],
    ['git', 'rev-parse --show-toplevel', () => [], /^package-check: refusing: git rev-parse --show-toplevel did not finish in 3 s$/m],
    ['git', 'rev-parse --verify', () => [], /^package-check: refusing: git rev-parse --verify -q refs\/tags\/v1\.2\.3\^\{commit\} did not finish in 3 s$/m],
    ['git', 'cat-file', () => ['--alpha', built(fx.d, 'alpha')], /^package-check: refusing: git cat-file blob [0-9a-f]{40} did not finish in 3 s$/m],
  ].map(async ([cmd, step, args, want]) => {
    const id = `${cmd}-${step.replace(/\W+/g, '-')}`;
    const bin = path.join(fx.d, `stuck-${id}`);
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, cmd), `#!/bin/sh\ncase "$*" in "${step}"*) exec sleep 20 ;; esac\nexec '${real(cmd)}' "$@"\n`, { mode: 0o755 });
    const r = await new Promise((done) => execFile(process.execPath, [path.join(head.out, CHECK), '--tag', 'v1.2.3', '--out', path.join(fx.d, `out-${id}`), ...args()], { cwd: fx.repo, env: { ...env, HOME: fx.home, PATH: `${bin}${path.delimiter}${env.PATH}`, PACKAGE_CHECK_STEP_MS: '3000' }, timeout: 60_000 }, (e, _out, err) => done({ status: e ? e.code : 0, err })));
    assert.equal(r.status, 1, `S14 a stuck ${cmd} ${step}: refused (${r.err})`);
    assert.match(r.err, want, `S14 a stuck ${cmd} ${step}: named`);
  });
  await Promise.all(stuck);
  // npm's version, the last thing asked, fails: refused before the tarball gets the name the publish step reads
  const last = treeRepo('last-step');
  const bin = path.join(last.d, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'npm'), `#!/bin/sh\n[ "$1" = --version ] && exit 7\nexec '${real('npm')}' "$@"\n`, { mode: 0o755 });
  const v = check(last, ['--alpha', built(last.d, 'alpha'), '--apps', built(last.d, 'apps')], { PATH: `${bin}${path.delimiter}${env.PATH}` });
  assert.equal(v.status, 1, `S14 a last step that fails: refused (${v.err})`);
  assert.match(v.err, /^package-check: refusing: npm --version failed \(exit 7\)/m, 'S14 a last step that fails: named');
  assert.ok(!fs.existsSync(path.join(last.d, 'out', 'package.tgz')), 'S14 a last step that fails: no package.tgz');
});

// ---- box-deploy.yml's step, run as Actions runs it, in a repo tagged v9.1.0 (the minor a patch builds
// on). node stands in for box-pins (verify exits $VERIFY, changed exits 0: nothing the image runs
// changed); gh answers each run list from $RUNS_BOX or $RUNS_REL by --workflow, and run view from $JOBS;
// curl notes a call and answers 200. ----
function deployStep(env, { file = head.read(DEP) } = {}) {
  const d = scratch('deploy');
  const repo = path.join(d, 'repo');
  fs.mkdirSync(repo);
  const g = (...a) => execFileSync('git', a, { cwd: repo, stdio: 'pipe', env });
  g('init', '-q', '-b', 'main');
  g('-c', 'user.email=t@example.invalid', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'v9.1.0');
  g('-c', 'tag.gpgsign=false', 'tag', 'v9.1.0');
  const bin = path.join(d, 'bin');
  fs.mkdirSync(bin);
  const shim = (n, body) => fs.writeFileSync(path.join(bin, n), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
  shim('node', '[ "$2 $3" = "box-pins verify" ] && exit "${VERIFY:-0}"\n[ "$2 $3" = "box-pins changed" ] && exit 0\nexit 9');
  shim('gh', 'echo "$*" >> "$CALLS"\ncase "$1 $2" in\n  "run list") case " $* " in *" --workflow box-deploy.yml "*) printf %s "$RUNS_BOX" ;; *" --workflow release.yml "*) printf %s "$RUNS_REL" ;; *) exit 1 ;; esac ;;\n  "run view") printf %s "$JOBS" ;;\n  *) exit 1 ;;\nesac');
  shim('curl', 'echo "$*" >> "$CURLS"\necho 200');
  const w = yaml(file);
  const stepFile = path.join(d, 'step.sh');
  fs.writeFileSync(stepFile, step(w.jobs.deploy, 'Deploy the box at this release\'s commit').run);
  const sha = g('rev-parse', 'HEAD').toString().trim();
  const e = { ...process.env, ...env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, SHA: sha, PUBLISHED: '2026-06-01T00:00:00Z', HOOK: 'https://hook.invalid/deploy', GH_TOKEN: 'fake', GH_REPO: 'sanctuarycomputer/devteam', CALLS: path.join(d, 'calls'), CURLS: path.join(d, 'curls'), RUNS_BOX: env.RUNS_BOX ?? '[]', RUNS_REL: env.RUNS_REL ?? '[]', JOBS: env.JOBS ?? '{"jobs":[]}' };
  for (const k of Object.keys(e)) if (/^(DEVTEAM_|GITHUB_|TMUX)/.test(k)) delete e[k];
  const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', stepFile], { cwd: repo, env: e, encoding: 'utf8', timeout: 60_000 });
  const read = (n) => (fs.existsSync(path.join(d, n)) ? fs.readFileSync(path.join(d, n), 'utf8') : '');
  return { status: r.status, out: r.stdout + r.stderr, calls: read('calls'), curls: read('curls') };
}

test('S10 box-deploy\'s step: a patch lands when its minor deployed by box-deploy.yml or by release.yml\'s deploy job, never on a release run that only published; a minor that fails its stamp check is told to cut the next minor', { skip: driftSkip('box-deploy-yml.patch') }, () => {
  applied('box-deploy-yml.patch');
  const ok = { event: 'release', conclusion: 'success' };
  const jobs = (...js) => JSON.stringify({ jobs: js });
  const cases = [
    ['a minor box-deploy.yml deployed (before R)', { RUNS_BOX: JSON.stringify([ok]) }, 0, /^v9\.1\.1 is a patch: nothing the box image runs/m],
    ['a minor release.yml\'s deploy job deployed (R on)', { RUNS_REL: JSON.stringify([{ databaseId: 7, event: 'release' }]), JOBS: jobs({ name: 'publish', conclusion: 'success' }, { name: 'deploy / deploy', conclusion: 'success' }) }, 0, /^v9\.1\.1 is a patch/m],
    ['a release run that only published (before R)', { RUNS_REL: JSON.stringify([{ databaseId: 7, event: 'release' }]), JOBS: jobs({ name: 'build', conclusion: 'success' }, { name: 'publish', conclusion: 'success' }) }, 1, /^refusing v9\.1\.1: v9\.1\.0 never deployed, so the box isn't on it; cut v9\.2\.0$/m],
    ['a deploy job that failed', { RUNS_REL: JSON.stringify([{ databaseId: 7, event: 'release' }]), JOBS: jobs({ name: 'deploy / deploy', conclusion: 'failure' }) }, 1, /never deployed/],
    ['a pull_request run\'s deploy job', { RUNS_REL: JSON.stringify([{ databaseId: 7, event: 'pull_request' }]), JOBS: jobs({ name: 'deploy / deploy', conclusion: 'success' }) }, 1, /never deployed/],
  ];
  for (const [what, env, status, want] of cases) {
    const r = deployStep({ TAG: 'v9.1.1', ...env });
    assert.equal(r.status, status, `S10 ${what}: exit ${status} (${r.out})`);
    assert.match(r.out, want, `S10 ${what}`);
    assert.equal(r.curls, '', `S10 ${what}: a patch never calls the hook`);
  }
  const m = deployStep({ TAG: 'v9.2.0', VERIFY: '1' });
  assert.equal(m.status, 1, `S10 a minor whose stamp fails: exit 1 (${m.out})`);
  assert.match(m.out, /^refusing v9\.2\.0: cloud\/Dockerfile isn't stamped and pinned for it, and its package is already published, so it can't be published again; run box-pins bump --release v9\.3\.0 in a release-prep PR, merge it, and cut v9\.3\.0$/m, 'S10 a minor whose stamp fails is told to cut the next minor');
  assert.doesNotMatch(m.out, /publish the release again/, 'S10 never "publish the release again", which npm would refuse');
  assert.equal(m.curls, '', 'S10 a refused minor never calls the hook');
});

test('S11 the ledger entry accepts the area\'s package-check.mjs: its file and ticket, the copy\'s sha256, and HEAD\'s text as its source', { skip: SPLIT_TREE ? SPLIT_TREE_WHY : checkSkip() }, () => {
  checkWritten();
  const entry = JSON.parse(fs.readFileSync(ENTRY, 'utf8'));
  assert.deepEqual(Object.keys(entry).sort(), ['file', 'sha256', 'source_sha256', 'ticket'], 'S11 the entry\'s fields');
  assert.equal(entry.file, CHECK, 'S11 the file');
  assert.equal(entry.ticket, 'kit-969-overlay-release', 'S11 the ticket that makes the change');
  assert.equal(entry.sha256, sha256(head.read(CHECK)), 'S11 sha256 is the tree\'s text');
  assert.equal(entry.source_sha256, sha256(show(CHECK)), 'S11 source_sha256 is HEAD\'s text');
  // parity's own judge, with a history in which this ticket merged and its diff wrote the copy and the
  // entry (spec-2 F2-2): a change to parity's rules that would refuse the entry turns this red
  const diff = [`test/split/overlay/${AREA}/files/${CHECK}`, 'test/split/ledger/tests/release/package-check.mjs.json'];
  const hist = { shallow: false, merged: (id) => id === 'kit-969-overlay-release', diffOf: (id) => (id === 'kit-969-overlay-release' ? diff : []) };
  const read = (rel) => { try { return { entry: JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')) }; } catch { return { none: true }; } };
  const verdict = judgeTest({ file: CHECK, treeText: head.read(CHECK), sourceText: show(CHECK), read, hist });
  assert.deepEqual(verdict, { accepted: true, ticket: 'kit-969-overlay-release' }, `S11 parity's judgeTest accepts the entry: ${verdict.why}`);
});

test('S12 main\'s box-deploy step tells a minor refused for its stamp to fix forward with the next minor, never to move its tag or publish it again', () => {
  const m = deployStep({ TAG: 'v9.2.0', VERIFY: '1' }, { file: show(DEP) });
  assert.equal(m.status, 1, `S12 a minor whose stamp fails: exit 1 (${m.out})`);
  // in a split tree HEAD's step is the shipped one, whose refusal also says the package is already published
  if (SPLIT_TREE) assert.match(m.out, /^refusing v9\.2\.0: cloud\/Dockerfile isn't stamped and pinned for it, and its package is already published, so it can't be published again; run box-pins bump --release v9\.3\.0 in a release-prep PR, merge it, and cut v9\.3\.0$/m, 'S12 fix forward: the next minor');
  else {
    assert.match(m.out, /^refusing v9\.2\.0: cloud\/Dockerfile isn't stamped and pinned for it, and a released tag is never moved, so box-pins bump --release v9\.2\.0 can't land for it; run box-pins bump --release v9\.3\.0 in a release-prep PR, merge it, and cut v9\.3\.0$/m, 'S12 fix forward: the next minor');
    assert.match(m.out, /^refusing v9\.2\.0: .*box-pins bump --release v9\.2\.0/m, 'S12 machine.box.test.mjs\'s match still holds');
  }
  assert.doesNotMatch(m.out, /publish the release again|move the tag/, 'S12 never "publish the release again" or a tag move');
  assert.equal(m.curls, '', 'S12 a refused minor never calls the hook');
  // a leading-zero minor is read in base 10, not octal (task-4 T4-3)
  const z = deployStep({ TAG: 'v9.09.0', VERIFY: '1' }, { file: show(DEP) });
  assert.match(z.out, /^refusing v9\.09\.0: .*run box-pins bump --release v9\.10\.0 in a release-prep PR, merge it, and cut v9\.10\.0$/m, `S12 v9.09.0's next minor is v9.10.0 (${z.out})`);
});

// tag-move advice (DW4): an imperative or gerund of move, re-create, re-point, force (and force-push) before
// "tag", with or without a determiner or "release"; retagging; git's forced tag or push; deleting the tag;
// publishing the release again. A past participle ("a moved tag", "never moved") is description, not advice.
const TAG_ADVICE = [
  /\b(mov(e|es|ing)|re-?creat(e|es|ing)|re-?point(s|ing)?|forc(e|es|ing)([ -]push(es|ing)?)?)\s+((the|its|a|this|that)\s+)?(release\s+)?(v\S+\s+)?tags?\b/i,
  /\bre-?tag(s|ged|ging)?\b/i,
  /\bgit\s+tag\b[^\n]*\s(-\w*[fd]\w*|--force|--delete)\b/,
  /\bgit\s+push\b[^\n]*(\s(--force(-with-lease)?|--delete|-\w*[fd]\w*)\b|\s:refs\/tags\/|\s\+\S)/,
  /\bdelet(e|es|ing)\s+((the|its|a)\s+)?(release\s+)?tags?\b/i,
  /\bpublish (the release|it) again\b/i,
  // a version as the object, pointing a tag, republishing (spec-5 F5-1)
  /\b(mov(e|es|ing)|re-?creat(e|es|ing)|(re-?)?point(s|ing)?)\s+v\d/i,
  /\bpoint(s|ing)?\s+((the|its|a)\s+)?(release\s+)?tags?\s+(at|to)\b/i,
  /\b(re-?publish|re-?release)(es|ed|ing|s)?\s+(the|it|v\d)/i,
  // deleting a versioned tag, gh's tag cleanup, updating or re-pushing a tag, a tag ref DELETE (spec-5 F5-2)
  /\bdelet(e|es|ing)\s+((the|its|a)\s+)?(release\s+)?v\S+\s+tags?\b/i,
  /--cleanup-tag\b/,
  /\b(updat(e|es|ing)|re-?push(es|ing)?)\s+((the|its|a)\s+)?(release\s+)?(v\S+\s+)?tags?\b/i,
  /\bpush(es|ing)?\s+((the|its|a)\s+)?(v\S+\s+)?tags?\s+again\b/i,
  /\bthe release and its tag\b/i,
  /-X\s*DELETE\b[^\n]*refs\/tags\//,
];
test('S13 no text in either workflow or the release script advises moving or re-creating a tag, on main or in the tree', () => {
  // the regexes catch advice and pass the texts this ticket requires (spec-3 F3-1)
  const advice = ['move the tag', 'moving the tag', 'Move tag v1.2.3', 're-create the tag', 'recreating the tag', 'repoint the release tag', 'force the tag', 'force-push the tag', 'retag v1.2.3', 'git tag -f v1.2.3', 'git tag --force v1.2.3', 'git push --force origin v1.2.3', 'git push -f origin v1.2.3', 'delete the tag', 'publish the release again', 'publish it again', 'move the v1.2.3 tag', 'force push the tag', 'git tag -d v1.2.3', 'git tag -a -f v1.2.3', 'git push --delete origin v1.2.3', 'git push origin :refs/tags/v1.2.3', 'git push origin +v1.2.3', 'move v1.2.3 to this commit', 're-create v1.2.3', 'recreate v1.2.3', 're-point v1.2.3', 'point the tag at the new commit', 'republish the release', 'delete the v1.2.3 tag', 'gh release delete v1.2.3 --cleanup-tag', 'update the tag', 're-push the tag', 'push the tag again', 'delete the release and its tag', 'gh api -X DELETE repos/r/git/refs/tags/v1.2.3'];
  for (const a of advice) assert.ok(TAG_ADVICE.some((re) => re.test(a)), `S13 the regexes catch "${a}"`);
  const fine = ['a released tag is never moved', 'a moved tag', 'its package is already published, so it can\'t be published again', 'refusing v9.2.0: cloud/Dockerfile isn\'t stamped and pinned for it, and a released tag is never moved, so box-pins bump --release v9.2.0 can\'t land for it; run box-pins bump --release v9.3.0 in a release-prep PR, merge it, and cut v9.3.0', 'recover: delete x.tgz and x.tgz.sigstore.json from the release and re-run the failed jobs, or delete the release and cut the next version (a minor needs its release-prep PR first, a patch none); a released tag is never moved', 'v1.2.3 now names bbbb, not this run\'s aaaa', 'recover: re-running this run can\'t help, since it keeps its old commit; delete the release and cut the next version (a minor needs its release-prep PR first, a patch none); a released tag is never moved', 'A released tag is never moved: a bad release is fixed with the next one', 'git push origin HEAD --follow-tags', 'git push -u origin x', 'git tag --list', 'gh api repos/r/git/ref/tags/v1.2.3', 'the tag\'s commit check', 'git tag -a v1 -m "x"', 'git push origin HEAD:ticket/x', 'if [[ $TAG =~ ^v([0-9]+)$ ]]; then'];
  for (const f of fine) assert.ok(!TAG_ADVICE.some((re) => re.test(f)), `S13 the regexes pass "${f}"`);
  const files = [['main', DEP, show(DEP)], ['main', REL, show(REL)], ['main', 'test/release/release-assets.mjs', show('test/release/release-assets.mjs')], ['the tree', DEP, head.read(DEP)], ['the tree', REL, head.read(REL)]];
  for (const [where, f, text] of files) {
    assert.ok(text.length > 0, `S13 ${where}'s ${f} exists`);
    for (const re of TAG_ADVICE) assert.doesNotMatch(text, re, `S13 ${where}'s ${f} advises no tag move (${re})`);
  }
});
