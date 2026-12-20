// The release workflow's package check: what it refuses in the tarball, the alpha folder and its usage.
// The split tree's copy (kit-1777): the package is layout 2, so a tree with apps stages them with --apps too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { AB, alphaDir, check, CHECK, env, fixtureRepo, read, tgz } from './lib/kit-1202-release-workflow.mjs';
import { untar } from './release/package-check.mjs';
import { cliRead } from './lib/cli-source.mjs';

const treeList = (fx) => execFileSync('git', ['ls-files', '--', 'LICENSE', 'README.md', 'docs/devteam'], { cwd: fx.repo, encoding: 'utf8' }).split('\n').filter((f) => f && !path.posix.basename(f).startsWith('.'));

const appsList = (a) => { const out = []; const walk = (dir, rel) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(dir, e.name), `${rel}${e.name}/`); else out.push(`docs/devteam/apps/${rel}${e.name}`); } }; walk(a, ''); return out; };

const alphaList = (a) => { const out = []; const walk = (dir, rel) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(dir, e.name), `${rel}${e.name}/`); else out.push(`docs/devteam/alpha/${rel}${e.name}`); } }; walk(a, ''); return out; };

const refusal = (fn) => { try { fn(); } catch (e) { return e.message; } return null; };

// a pax record "<len> <key>=<value>\n", its length counting itself
const paxRecord = (k, v) => { const rec = ` ${k}=${v}\n`; let n = rec.length + 1; while (`${n}${rec}`.length !== n) n = `${n}${rec}`.length; return `${n}${rec}`; };
test('R8 it refuses unless every docs/devteam/ file in the tarball but alpha/ is byte-identical to the tag\'s tree', () => {
  for (const [what, change, says] of [
    ['a changed kit file', (repo) => fs.appendFileSync(path.join(repo, 'docs/devteam/process/worker.md'), 'x'), /the tarball's docs\/devteam\/process\/worker\.md differs from refs\/tags\/v1\.2\.3's tree/],
    ['a kit file the tag lacks', (repo) => fs.writeFileSync(path.join(repo, 'docs/devteam/process/extra.md'), 'x'), /the tarball holds docs\/devteam\/process\/extra\.md, which isn't in refs\/tags\/v1\.2\.3's tree/],
    ['a changed README', (repo) => fs.appendFileSync(path.join(repo, 'README.md'), 'x'), /the tarball's README\.md differs from refs\/tags\/v1\.2\.3's tree/],
  ]) {
    const fx = fixtureRepo(`bytes-${what.replaceAll(' ', '-')}`);
    change(fx.repo);
    const r = check(fx, []);
    assert.equal(r.status, 1, `R8 ${what}: refused (${r.err})`);
    assert.match(r.err, says, `R8 ${what}: names the file`);
    assert.ok(!fs.existsSync(path.join(fx.d, 'out', 'package.tgz')), `R8 ${what}: no tarball at the path the publish step reads`);
  }
});

test('R9 it refuses an alpha folder holding a file of an unknown type, or anything but files and folders', () => {
  const fx = fixtureRepo('alpha-unknown', { apps: ['dashboard', 'hub'] });
  const r = check(fx, ['--alpha', alphaDir(fx.d, { keepUnknown: true })]);
  assert.equal(r.status, 1, `R9 refused (${r.err})`);
  assert.match(r.err, /^package-check: refusing: the alpha's dashboard\/_next\/static\/chunks\/app\.js\.map is of an unknown type/m, 'R9 names the file');
  assert.ok(!fs.existsSync(path.join(fx.d, 'out', 'package.tgz')), 'R9 nothing packed');
  const fx2 = fixtureRepo('alpha-symlink', { apps: ['dashboard', 'hub'] });
  const a2 = alphaDir(fx2.d);
  fs.symlinkSync('/etc/hostname', path.join(a2, 'hub', 'host.txt'));
  const r2 = check(fx2, ['--alpha', a2]);
  assert.equal(r2.status, 1, `R9 a symlink: refused (${r2.err})`);
  assert.match(r2.err, /the alpha's hub\/host\.txt isn't a regular file/, 'R9 a symlink: names it');
});

test('R10 with no apps it packs no alpha folder, and refuses an alpha the tree\'s apps don\'t match', () => {
  const fx = fixtureRepo('no-apps');
  const r = check(fx, ['--alpha', path.join(fx.d, 'no-such-folder')]);
  assert.equal(r.status, 0, `R10 packs (${r.err})`);
  const names = [...untar(cliRead(fs.readFileSync, fs, path.join(fx.d, 'out', 'package.tgz'))).keys()];
  assert.ok(names.length > 10, 'R10 the kit is packed');
  assert.deepEqual(names.filter((f) => f.startsWith('package/docs/devteam/alpha')), [], 'R10 no alpha folder in the tarball');
  assert.ok(!fs.existsSync(path.join(fx.repo, 'docs/devteam/alpha')), 'R10 none staged');
  const fx2 = fixtureRepo('apps-unbuilt', { apps: ['dashboard'] });
  const r2 = check(fx2, []);
  assert.equal(r2.status, 1, `R10 an app the alpha lacks: refused (${r2.err})`);
  assert.match(r2.err, /the alpha holds no app, but the tree's apps are dashboard/, 'R10 names it');
});

test('R11 npm pack --dry-run lists the expected files for test/fixtures/alpha-build, and the tarball is them with the tag\'s version', () => {
  const fx = fixtureRepo('alpha-build', { apps: ['dashboard', 'hub'] });
  const a = alphaDir(fx.d);
  const apps = alphaDir(path.join(fx.d, 'root-build'));
  const r = check(fx, ['--alpha', a, '--apps', apps]);
  assert.equal(r.status, 0, `R11 packs (${r.err})`);
  const want = ['package.json', ...treeList(fx), ...alphaList(a), ...appsList(apps)].sort();
  assert.deepEqual(read(path.join(fx.d, 'out', 'files.txt')).trim().split('\n'), want, 'R11 files.txt is the expected list');
  assert.match(r.out, /^ok: @sanctuarycomputer\/devteam@1\.2\.3, \d+ files, packed by npm \d+\.\d+\.\d+$/m, 'R11 ok line');
  const dry = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: fx.repo, env: env(fx.home), encoding: 'utf8', timeout: 120_000 });
  assert.equal(dry.status, 0, `R11 npm pack --dry-run runs (${dry.stderr})`);
  assert.deepEqual(JSON.parse(dry.stdout)[0].files.map((f) => f.path).sort(), want, 'R11 npm pack --dry-run lists the expected files');
  const files = untar(cliRead(fs.readFileSync, fs, path.join(fx.d, 'out', 'package.tgz')));
  assert.deepEqual([...files.keys()].map((f) => f.slice('package/'.length)).sort(), want, 'R11 the tarball holds them');
  assert.equal(JSON.parse(files.get('package/package.json').toString('utf8')).version, '1.2.3', 'R11 the version from the tag');
  assert.ok(files.get('package/docs/devteam/alpha/hub/threads/one/index.html').equals(cliRead(fs.readFileSync, fs, path.join(AB, 'hub', 'out', 'threads', 'one', 'index.html'))), 'R11 an alpha page, byte for byte');
});

test('R12 it refuses a tag that isn\'t vX.Y.Z, an npm older than --min-npm, and a package.json the tree doesn\'t hold', () => {
  const fx = fixtureRepo('tags');
  for (const tag of ['1.2.3', 'v1.2', 'v1.2.3-rc.1', 'v01.2.3']) {
    const r = spawnSync(process.execPath, [CHECK, '--tag', tag, '--tree', 'HEAD', '--out', path.join(fx.d, `out-${tag}`)], { cwd: fx.repo, env: env(fx.home), encoding: 'utf8' });
    assert.equal(r.status, 1, `R12 ${tag}: refused`);
    assert.match(r.stderr, /isn't a release tag vX\.Y\.Z|has a leading zero/, `R12 ${tag}: says why`);
  }
  const old = spawnSync(process.execPath, [CHECK, '--tag', 'v1.2.3', '--out', path.join(fx.d, 'out-npm'), '--min-npm', '999.0.0'], { cwd: fx.repo, env: env(fx.home), encoding: 'utf8' });
  assert.equal(old.status, 1, `R12 an npm older than --min-npm: refused (${old.stderr})`);
  assert.match(old.stderr, /^package-check: refusing: npm \d+\.\d+\.\d+ is older than 999\.0\.0$/m, 'R12 says so');
  const p = JSON.parse(read(path.join(fx.repo, 'package.json')));
  fs.writeFileSync(path.join(fx.repo, 'package.json'), `${JSON.stringify({ ...p, name: '@someone/else' }, null, 2)}\n`);
  const r = check(fx, []);
  assert.equal(r.status, 1, `R12 a changed package.json: refused (${r.err})`);
  assert.match(r.err, /the packed package\.json isn't the tree's with the tag's version/, 'R12 says so');
});

test('R13 the tarball reader reads files and pax paths, and refuses links, duplicates, bad sizes and non-gzip', () => {
  const ok = untar(tgz([{ name: 'package/a.txt', body: 'a' }, { name: 'PaxHeader', type: 'x', body: paxRecord('path', 'package/long/b.txt') }, { name: 'package/short', body: 'b' }]));
  assert.deepEqual([...ok.keys()], ['package/a.txt', 'package/long/b.txt'], 'R13 a file, and a pax path');
  assert.equal(ok.get('package/long/b.txt').toString(), 'b', 'R13 its bytes');
  assert.deepEqual([...untar(tgz([{ name: 'package/a', body: 'a' }, { zero: true }, { name: 'package/after', body: 'b' }])).keys()], ['package/a'], 'R13 a zero block ends the archive');
  assert.match(refusal(() => untar(tgz([{ name: 'package/l', type: '2' }]))) ?? '', /the tarball holds package\/l, which isn't a regular file \(type 2\)/, 'R13 a link refuses');
  assert.match(refusal(() => untar(tgz([{ name: 'package/a', body: '1' }, { name: 'package/a', body: '2' }]))) ?? '', /the tarball holds package\/a twice/, 'R13 a duplicate refuses');
  assert.match(refusal(() => untar(tgz([{ name: 'package/a', body: 'a', size: 999999 }]))) ?? '', /the tarball is truncated or has a bad size field/, 'R13 a bad size refuses');
  assert.match(refusal(() => untar(Buffer.from('not gzip'))) ?? '', /the tarball isn't gzip/, 'R13 non-gzip refuses');
});

test('R14 package-check refuses bad usage, a bad --out or --alpha, the wrong folder, a missing tree, a staged or committed alpha, a bad app folder, a tree symlink and a package.json that isn\'t JSON', () => {
  const fx = fixtureRepo('guards', { apps: ['dashboard'] });
  const usage = spawnSync(process.execPath, [CHECK, '--out', path.join(fx.d, 'o')], { cwd: fx.repo, env: env(fx.home), encoding: 'utf8' });
  assert.equal(usage.status, 2, 'R14 no --tag: usage, exit 2');
  const full = path.join(fx.d, 'full');
  fs.mkdirSync(full);
  fs.writeFileSync(path.join(full, 'x'), 'x');
  const bad = path.join(fx.d, 'bad-alpha');
  fs.mkdirSync(path.join(bad, 'Bad_Name'), { recursive: true });
  const cases = [
    ['a non-empty --out', [], { out: full }, /--out .* isn't empty/],
    ['--out a file', [], { out: path.join(full, 'x') }, /--out .* isn't a folder/],
    ['--out inside docs/devteam', [], { out: path.join(fx.repo, 'docs', 'devteam', 'o') }, /--out is inside docs\/devteam\//],
    ['not the checkout\'s root', [], { cwd: path.join(fx.repo, 'docs') }, /run it from the checkout's root/],
    ['a missing tree', ['--tree', 'no-such-ref'], {}, /no-such-ref isn't a commit here/],
    ['--alpha a file', ['--alpha', path.join(full, 'x')], {}, /--alpha .* isn't a folder/],
    ['a bad app folder', ['--alpha', bad], {}, /the alpha's Bad_Name isn't an app's folder/],
  ];
  for (const [i, [what, args, opts, says]] of cases.entries()) {
    const r = check(fx, args, { out: path.join(fx.d, `out-${i}`), ...opts });
    assert.equal(r.status, 1, `R14 ${what}: refused (${r.err})`);
    assert.match(r.err, says, `R14 ${what}: says so`);
  }
  const staged = fixtureRepo('alpha-staged', { apps: ['dashboard'] });
  fs.mkdirSync(path.join(staged.repo, 'docs', 'devteam', 'alpha'));
  const r1 = check(staged, ['--alpha', alphaDir(staged.d, { apps: ['dashboard'] })]);
  assert.equal(r1.status, 1, `R14 an alpha already staged: refused (${r1.err})`);
  assert.match(r1.err, /docs\/devteam\/alpha\/ exists before the alpha is staged/, 'R14 an alpha already staged: says so');
  const committed = fixtureRepo('alpha-committed', { extra: { 'docs/devteam/alpha/x/index.html': 'x' } });
  const r2 = check(committed, []);
  assert.equal(r2.status, 1, `R14 an alpha in the tree: refused (${r2.err})`);
  assert.match(r2.err, /the tree already has docs\/devteam\/alpha\//, 'R14 an alpha in the tree: says so');
  const link = fixtureRepo('tree-symlink', { before: (repo) => fs.symlinkSync('worker.md', path.join(repo, 'docs', 'devteam', 'process', 'link.md')) });
  const r3 = check(link, []);
  assert.equal(r3.status, 1, `R14 a symlink in the tree: refused (${r3.err})`);
  assert.match(r3.err, /the tree's docs\/devteam\/process\/link\.md isn't a regular file \(mode 120000\)/, 'R14 a symlink in the tree: says so');
  const notJson = fixtureRepo('tree-not-json', { extra: { 'package.json': '{ not json\n' } });
  const r4 = check(notJson, []);
  assert.equal(r4.status, 1, `R14 a tree package.json that isn't JSON: refused (${r4.err})`);
  assert.match(r4.err, /^package-check: refusing: refs\/tags\/v1\.2\.3's package\.json isn't a JSON object$/m, 'R14 a tree package.json that isn\'t JSON: says so');
  const treeNull = fixtureRepo('tree-null', { extra: { 'package.json': 'null\n' } });
  const r4b = check(treeNull, []);
  assert.equal(r4b.status, 1, `R14 a tree package.json of null: refused (${r4b.err})`);
  assert.match(r4b.err, /^package-check: refusing: refs\/tags\/v1\.2\.3's package\.json isn't a JSON object$/m, 'R14 a tree package.json of null: says so');
  const coNull = fixtureRepo('checkout-null');
  fs.writeFileSync(path.join(coNull.repo, 'package.json'), '[]\n');
  const r5b = check(coNull, []);
  assert.equal(r5b.status, 1, `R14 a checkout package.json that's an array: refused (${r5b.err})`);
  assert.match(r5b.err, /^package-check: refusing: the checkout's package\.json is missing or isn't a JSON object$/m, 'R14 a checkout package.json that\'s an array: says so');
  const gone = fixtureRepo('checkout-no-package');
  fs.rmSync(path.join(gone.repo, 'package.json'));
  const r5 = check(gone, []);
  assert.equal(r5.status, 1, `R14 no package.json in the checkout: refused (${r5.err})`);
  assert.match(r5.err, /^package-check: refusing: the checkout's package\.json is missing or isn't a JSON object$/m, 'R14 no package.json in the checkout: says so');
  const other = fixtureRepo('apps-symlink', { apps: ['dashboard'], before: (repo) => fs.symlinkSync('package.json', path.join(repo, 'apps', 'dashboard', 'link.json')) });
  const r6 = check(other, ['--alpha', alphaDir(other.d, { apps: ['dashboard'] }), '--apps', alphaDir(path.join(other.d, 'root-build'), { apps: ['dashboard'] })]);
  assert.equal(r6.status, 0, `R14 a symlink elsewhere under apps/ doesn't block (${r6.err})`);
});
