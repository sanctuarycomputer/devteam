// The kit's tests in the generated tree (split from split-tests-rewire.test.mjs, kit-1203): tree B: W11, each of the rules test's rules seen failing.
// Tree B is generated at this checkout's HEAD as split-tests-rewire.test.mjs's header describes it
// (the same setup, copied, with this part's tree alone).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPLIT_TREE = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))?.devteam?.layout === 2; } catch { return false; } })() ? "the split tool's own test: it reads or splits the single-file kit (docs/devteam/scripts/devteam.mjs whole), and a split tree (package.json devteam.layout 2), like the package, has its CLI in modules" : false;
const tool = path.join(root, 'test', 'split', 'split.mjs');
const splitSrc = path.join(root, 'test', 'split');
const AREA = path.join(splitSrc, 'overlay', 'tests');
const CLI = 'docs/devteam/scripts/devteam.mjs';
// W7's patch, made here from HEAD's file and put in tree C's copy of the area only
// dashboard-copy.test.mjs, or (if a ticket removes it) the first test file in test/
const PATCHED = fs.existsSync(path.join(root, 'test/dashboard-copy.test.mjs')) ? 'test/dashboard-copy.test.mjs' : `test/${fs.readdirSync(path.join(root, 'test')).filter((f) => f.endsWith('.test.mjs') && !f.startsWith('split-')).sort()[0]}`;
const PATCH = `${path.posix.basename(PATCHED)}.patch`;
const ADDED = '// a line only a patch adds (W7)';
// NODE_TEST_CONTEXT too: a test run this one starts would otherwise report to this runner, not print
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|NODE_TEST_CONTEXT$|TMUX)/.test(k)));
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', env, maxBuffer: 1 << 28, timeout: 240e3, ...o });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'split-tests-rewire-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const home = fs.mkdtempSync(path.join(tmp, 'home-'));
// a scratch HOME, the hub's port away from the box's, every DEVTEAM_* variable unset
const quiet = { ...env, HOME: home, DEVTEAM_HUB_PORT: '4999' };
const source = fs.readFileSync(path.join(root, CLI), 'utf8');
const sha = run('git', ['-C', root, 'rev-parse', 'HEAD']).stdout.trim();

// A split dir with the manifests, the tool's lib and the overlay areas named, and its tree at HEAD.
function splitDirWith(name, areas) {
  const d = path.join(tmp, `split-${name}`);
  fs.cpSync(splitSrc, d, { recursive: true });
  for (const a of fs.readdirSync(path.join(d, 'overlay'))) if (!areas.includes(a)) fs.rmSync(path.join(d, 'overlay', a), { recursive: true, force: true });
  return d;
}
function makeTree(name, areas, prepare) {
  const sd = splitDirWith(name, areas), out = path.join(tmp, `tree-${name}`);
  if (prepare) prepare(sd);
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [tool, '--at', sha, '--repo', root, '--split-dir', sd, '--out', out, '--json'], { cwd: tmp, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let o = '', e = '';
    c.stdout.on('data', (b) => { o += b; });
    c.stderr.on('data', (b) => { e += b; });
    const kill = setTimeout(() => c.kill('SIGKILL'), 240e3);
    c.on('close', (status) => {
      clearTimeout(kill);
      let j = {};
      try { j = JSON.parse(o); } catch { /* the first test names it */ }
      resolve({ status, err: e, j, out, read: (f) => (fs.existsSync(path.join(out, f)) ? fs.readFileSync(path.join(out, f), 'utf8') : null) });
    });
  });
}
// the area's exports, loaded once; where the area is missing (main before this ticket) each test that
// uses one fails on it, not the whole file
const load = async (f, dir = AREA) => { try { return await import(pathToFileURL(path.join(dir, f)).href); } catch (err) { return { err }; } };
const rules = await load('rules.mjs'), finding = await load('finding.mjs');
// W7's patch: one line added to what the rule makes of HEAD's file (no patch where the rule is missing)
const patchedText = (() => {
  if (typeof rules.rewireReads !== 'function') return null;
  const s = run('git', ['-C', root, 'show', `${sha}:${PATCHED}`]).stdout;
  return s ? rules.rewireReads(PATCHED, s, { gateway: true }).text : null;
})();
const addPatch = (sd) => {
  if (patchedText === null) return;
  const l = patchedText.split('\n');
  const dir = path.join(sd, 'overlay', 'tests', 'patches');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, PATCH), `diff --git a/${PATCHED} b/${PATCHED}\n--- a/${PATCHED}\n+++ b/${PATCHED}\n@@ -1,3 +1,4 @@\n ${l[0]}\n+${ADDED}\n ${l[1]}\n ${l[2]}\n`);
};
const ALL = fs.readdirSync(path.join(splitSrc, 'overlay'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const B = await makeTree('B', ['gateway', 'load-time', 'tests']);
// every top-level await comes before the first test(): on Node 18 a root whose tests have all ended
// at an await runs after() early, which removes the trees
const jsLib = await import(pathToFileURL(path.join(splitSrc, 'lib', 'js.mjs')).href);
const mine = (T, key) => (T.j.overlay?.[key] ?? []).filter((x) => x.area === 'tests');
const items = (list) => list.map((x) => `${x.kind} ${x.name}`);
const need = (m, name) => { assert.equal(typeof m[name], 'function', `the tests area exports ${name}: ${m.err?.message ?? 'not exported'}`); return m[name]; };
const rewireCliReads = (...a) => need(rules, 'rewireCliReads')(...a);
const rewireReads = (...a) => need(rules, 'rewireReads')(...a);
const sameBeyondFinding = (...a) => need(finding, 'sameBeyondFinding')(...a);
const CLI_HELPER = 'test/lib/cli-source.mjs';
const helperOf = async (T) => (await import(pathToFileURL(path.join(T.out, CLI_HELPER)).href)).cliSource;

const expectItems = () => ['rule cli-source', 'rule test-reads', 'file test/cli-modules.test.mjs'];

// ---- the rules test, in tree B, and each of its rules seen failing ----
// A copy of what the rules test reads (the CLI's folder, the split tool's lib, the test itself), with a
// change made to one module.
function rulesCopy(name, change) {
  const d = path.join(tmp, `rules-${name}`);
  for (const p of ['docs/devteam/scripts', 'test/split/lib', 'test/cli-modules.test.mjs']) fs.cpSync(path.join(B.out, p), path.join(d, p), { recursive: true });
  if (change) change(path.join(d, 'docs/devteam/scripts/lib'));
  return d;
}
const rulesRun = (cwd, pattern) => {
  const r = run(process.execPath, ['--test', '--test-reporter=tap', '--test-concurrency=1', ...(pattern ? [`--test-name-pattern=${pattern}`] : []), 'test/cli-modules.test.mjs'], { cwd, env: quiet, timeout: 280e3 });
  return { r, top: new Map([...r.stdout.matchAll(/^(ok|not ok) \d+ - (M\d) /gm)].map((m) => [m[2], m[1]])) };
};
const append = (f, s) => (lib) => fs.appendFileSync(path.join(lib, f), s);
const MUTANTS = [
  ['M1', 'a module that prints while it loads', append('links.mjs', "console.log('loaded');\n")],
  ['M2', 'import.meta.url in a module but state and settings', append('links.mjs', 'export const mutantWhereM2 = import.meta.url;\n')],
  ['M3', 'an import region with a line its module does not need', (lib) => { const f = path.join(lib, 'links.mjs'); const t = fs.readFileSync(f, 'utf8'); fs.writeFileSync(f, t.replace('/* imports end */', "import { notAName } from './base.mjs';\n/* imports end */")); }],
  ['M4', 'a module of 2,001 lines', append('links.mjs', '//\n'.repeat(2001))],
  ['M5', 'a lib module that imports the entry', append('links.mjs', "export const mutantLaterM5 = () => import('../cli.mjs');\n")],
];
for (const [m, what, change] of MUTANTS) {
  test(`W11: the rules test fails ${m} alone on ${what}`, { timeout: 300e3, skip: SPLIT_TREE }, () => {
    // M1 is the slow one (a Node per module): run it alone on its own mutant, the rest without it
    const { r, top } = rulesRun(rulesCopy(m, change), m === 'M1' ? '^M1 ' : '^M[2-5] ');
    const want = (m === 'M1' ? ['M1'] : ['M2', 'M3', 'M4', 'M5']).map((x) => [x, x === m ? 'not ok' : 'ok']);
    assert.deepEqual(want.map(([x]) => [x, top.get(x) ?? 'did not run']), want, r.stdout.slice(-3000));
  });
}
