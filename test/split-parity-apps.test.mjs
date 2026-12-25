// The parity run builds the apps on both sides (kit-1986): a test file that needs a built app dies at a source
// with none, and the report then lists it as absent in the tree. The fixture is a repository with one small app
// and one test of its build that throws at its top when there is none, as the kit's page tests do; the split is
// a stand-in that copies the source. The kit's own runner runs the file on both sides.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './lib/chrome.mjs'; // build() opens a Chrome for its pages: this puts the file in run.mjs's chrome group
import { FILES_PART, build, isClean, judgeStartup, report, summary, testPart } from './split/parity.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'parity-apps-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_)/.test(k)));
const git = (dir, ...a) => { const r = spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8', env }); assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
const NODE24 = Number(process.versions.node.split('.')[0]) === 24 ? false : 'apps build on Node 24 only';

const NEEDS = 'test/needs-app.test.mjs';
// a repository with one app; buildJs is the app's build, run by its npm script
function fixture(name, buildJs) {
  const repo = path.join(tmp, name);
  write(path.join(repo, 'apps/demo/package.json'), JSON.stringify({ name: 'demo', version: '1.0.0', private: true, scripts: { build: 'node build.mjs' } }));
  write(path.join(repo, 'apps/demo/package-lock.json'), JSON.stringify({ name: 'demo', version: '1.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'demo', version: '1.0.0' } } }));
  write(path.join(repo, 'apps/demo/.npmrc'), 'audit=false\nfund=false\nupdate-notifier=false\n');
  write(path.join(repo, 'apps/demo/build.mjs'), buildJs);
  write(path.join(repo, 'docs/devteam/scripts/devteam.mjs'), '');
  write(path.join(repo, NEEDS), `import { test } from 'node:test';
import fs from 'node:fs';
if (!fs.existsSync(new URL('../apps/demo/lib-dist/x.js', import.meta.url))) throw new Error('build apps/demo first');
const { x } = await import('../apps/demo/lib-dist/x.js');
test('the app is built', () => { if (x !== 1) throw new Error('x is ' + x); });
`);
  for (const m of ['run.mjs', 'lib/cli-source.mjs']) write(path.join(repo, 'test', m), fs.readFileSync(path.join(here, m), 'utf8'));
  git(tmp, 'init', '-q', '-b', 'main', repo);
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'fixture');
  // the split's stand-in: the tree is the source, copied
  const split = path.join(tmp, `${name}-split.mjs`);
  write(split, `import fs from 'node:fs';
const a = process.argv.slice(2);
if (a.includes('--verify')) { console.log(JSON.stringify({ clean: true, report: [] })); process.exit(0); }
fs.cpSync(${JSON.stringify(repo)}, a[a.indexOf('--out') + 1], { recursive: true, filter: (f) => !/\\/\\.git(\\/|$)/.test(f) });
console.log(JSON.stringify({ stale: [] }));
`);
  return { repo, split, sha: git(repo, 'rev-parse', 'HEAD'), work: path.join(tmp, `${name}-work`) };
}
// the source's build waits 1.5 s, so a time kept for it that is under that was never measured
const BUILD = `import fs from 'node:fs';
if (process.cwd().includes('/source/')) await new Promise((r) => setTimeout(r, 1500));
fs.mkdirSync('out', { recursive: true }); fs.mkdirSync('lib-dist', { recursive: true });
fs.writeFileSync('out/index.html', '<p>demo</p>');
fs.writeFileSync('out/base-path.txt', JSON.stringify(process.env.DEVTEAM_BASE_PATH ?? null));
fs.writeFileSync('lib-dist/x.js', 'export const x = 1;');
`;

test('S1: a test that needs a built app runs at the source as in the tree, and the report lists nothing for it', { skip: NODE24 }, async () => {
  const f = fixture('both', BUILD);
  const t0 = performance.now();
  const b = await build({ ...f, startupRuns: 1, files: [NEEDS] });
  const whole = (performance.now() - t0) / 1000;
  assert.deepEqual(b.source_apps, b.apps, 'both sides built the same apps');
  assert.equal(b.apps[0].ok, true, b.apps[0].why);
  for (const side of ['source', 'tree']) {
    const at = (p) => path.join(f.work, side, p);
    assert.equal(fs.readFileSync(at('docs/devteam/apps/demo/index.html'), 'utf8'), '<p>demo</p>', side);
    assert.equal(fs.readFileSync(at('docs/devteam/apps/demo/base-path.txt'), 'utf8'), '""', `${side}: an empty base path`);
    assert.ok(b.apps_seconds[side] > 0, `${side} took ${b.apps_seconds[side]} s`);
    assert.equal(git(path.join(f.work, side), 'ls-files', '--', 'docs/devteam/apps', 'apps/demo/lib-dist', 'apps/demo/out'), '', `${side}: no build output in its commit`);
  }
  assert.ok(b.apps_seconds.source >= 1.5, `the source's build waits 1.5 s and took ${b.apps_seconds.source} s`);
  assert.ok(b.apps_seconds.source + b.apps_seconds.tree < whole, `seconds, within the stage's ${whole}: ${JSON.stringify(b.apps_seconds)}`);
  const part = testPart({ work: f.work, part: FILES_PART });
  for (const side of ['source', 'tree']) assert.deepEqual(part[side].tests.map((t) => [t.name, t.status]), [['the app is built', 'pass']], side);
  const r = await report({ sha: f.sha, repo: f.repo, work: f.work, mainRef: 'HEAD' });
  assert.deepEqual(r.failing, []);
  assert.deepEqual(r.not_compared, []);
  assert.deepEqual(r.apps_seconds, b.apps_seconds, 'parity.json has each side\'s seconds');
  assert.match(fs.readFileSync(path.join(f.work, 'parity.md'), 'utf8'), /^- Apps built: 1 of 1 at the source in \d+ s, 1 of 1 in the tree in \d+ s$/m);
});

test('S2: an app that builds in the tree and not at the source is named in the report, which is not clean', { skip: NODE24 }, async () => {
  const f = fixture('one', `if (process.cwd().includes('/source/')) { console.error('no build here'); process.exit(1); }\n${BUILD}`);
  const b = await build({ ...f, startupRuns: 1, files: [NEEDS] });
  assert.equal(b.apps[0].ok, true, b.apps[0].why);
  assert.equal(b.source_apps[0].ok, false);
  const r = await report({ sha: f.sha, repo: f.repo, work: f.work, mainRef: 'HEAD' });
  assert.equal(r.clean, false);
  const md = summary(r);
  assert.match(md, /^- Apps built: 0 of 1 at the source in \d+ s, 1 of 1 in the tree in \d+ s$/m);
  assert.match(md, /## Apps not built at the source \(1\)\n\n- demo: npm run build failed \(1\):/);
});

const base = { sha: 'a'.repeat(40), split: { ok: true }, verify: { clean: true }, stale: [], missing_parts: [], failing: [], differing: [], unported_vm: [], apps: 'no apps yet', pages: 'no apps yet', page_commits: { unacknowledged: [], unported: [] }, startup: judgeStartup({ runs: 1, source_ms: 100, tree_ms: 100 }) };
test('S3: an app not built at the source alone makes the report not clean; a report made before kit-1986 reads as it did', () => {
  const ok = [{ app: 'demo', ok: true }], bad = [{ app: 'demo', ok: false, why: 'x' }];
  assert.equal(isClean({ ...base, apps: ok, source_apps: ok }), true);
  assert.equal(isClean({ ...base, apps: ok, source_apps: bad }), false);
  assert.equal(isClean({ ...base, apps: bad, source_apps: ok }), false);
  assert.equal(isClean(base), true);
  assert.doesNotMatch(summary({ ...base, clean: true }), /Apps/);
  const md = summary({ ...base, apps: bad, source_apps: ok, apps_seconds: { source: 103.4, tree: 52.6 }, clean: false });
  assert.match(md, /^- Apps built: 1 of 1 at the source in 103 s, 0 of 1 in the tree in 53 s$/m);
  assert.match(md, /## Apps not built \(1\)\n\n- demo: x\n/);
  assert.match(summary({ ...base, source_apps: 'no apps yet', apps_seconds: { source: 0, tree: 0 }, clean: true }), /^- Apps built: no apps yet at the source, no apps yet in the tree$/m);
});
