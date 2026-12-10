// The kit's tests in the generated tree (kit-893, cutover-tree@1 Tests in the tree, What a test change
// may do): the overlay's tests area (test/split/overlay/tests/) writes test/lib/cli-source.mjs, rewires
// every node:fs read in every test file through cliRead (and, beside the gateway's area, each
// read of the gateway's text through gatewaySource) by one rule, writes the rules test
// test/cli-modules.test.mjs, and its finding.mjs is the test-change check the parity run calls. Its tests
// run on four trees generated at this checkout's HEAD from the manifests and the areas named:
//   A: gateway and tests (the split alone for the CLI: its modules are the source's declarations)
//   B: gateway, load-time and tests (the CLI as the tree runs it: cli.mjs, init(), the setters)
//   C: as A, with a patch this file makes for one test, as a test the rule can't match would have
//   D: every area of the overlay, as split-load-time and split-release build it (W1 alone)
// Each tree's tests are a part of their own, which generates that tree alone (kit-1203): split-tests-rewire.a
// (tree A), .b, .b10 and .b11 (tree B), .c (tree C) and .all (tree D). Here: the rewrite, case by case, and the
// test-change check, on no tree.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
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
// every top-level await comes before the first test(): on Node 18 a root whose tests have all ended
// at an await runs after() early, which removes the scratch folder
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

// ---- the rewrite, case by case: each way a test calls node:fs to read a file ----
// Only the callee changes: the read's arguments stay as written, and cliRead looks at the path when the
// test runs, so the path's form (a join, a URL, a helper's parameter, a copy's) is not the rule's concern.
const head = "import fs from 'node:fs';\nimport path from 'node:path';\nimport { readFileSync } from 'node:fs';\nimport fsp, { readFile } from 'node:fs/promises';\n// reads docs/devteam/scripts/devteam.mjs\n";
const IMPORT = /^import fsp, \{ readFile \} from 'node:fs\/promises';\nimport \{ cli\w+(?:, cli\w+)* \} from '\.\/lib\/cli-source\.mjs';$/m;
const FORMS = [
  ['fs.readFileSync', "const s = fs.readFileSync(p, 'utf8');", /^const s = cliRead\(fs\.readFileSync, fs, p, 'utf8'\);$/m],
  ['an imported readFileSync', 'const s = readFileSync(p);', /^const s = cliRead\(readFileSync, undefined, p\);$/m],
  ['fs.promises.readFile', "const s = await fs.promises.readFile(p, 'utf8');", /^const s = await cliReadAsync\(fs\.promises\.readFile, fs\.promises, p, 'utf8'\);$/m],
  ['a fs/promises module\'s readFile', 'const s = await fsp.readFile(p);', /^const s = await cliReadAsync\(fsp\.readFile, fsp, p\);$/m],
  ['an imported readFile', 'const s = await readFile(p);', /^const s = await cliReadAsync\(readFile, undefined, p\);$/m],
  ['a spread of a read', "const s = [...fs.readFileSync(p, 'utf8')];", /^const s = \[\.\.\.cliRead\(fs\.readFileSync, fs, p, 'utf8'\)\];$/m],
  ['a helper that reads any path', "const read = (...q) => fs.readFileSync(path.join(root, ...q), 'utf8');", /^const read = \(\.\.\.q\) => cliRead\(fs\.readFileSync, fs, path\.join\(root, \.\.\.q\), 'utf8'\);$/m],
  ['a callback fs.readFile', "fs.readFile(p, 'utf8', (e, s) => {});", /^cliReadCallback\(fs\.readFile, fs, p, 'utf8', \(e, s\) => \{\}\);$/m],
  ['a read handed on as a value', 'const io = { readFile: fs.promises.readFile, rs: fs.readFileSync, same: fs.readFileSync === x };', /^const io = \{ readFile: cliReaderAsync\(fs\.promises\.readFile, fs\.promises\), rs: cliReader\(fs\.readFileSync, fs\), same: fs\.readFileSync === x \};$/m],
  ['a read across lines', "const s = fs\n  .readFileSync(\n    p,\n    'utf8');", /^const s = cliRead\(fs\.readFileSync, fs, \n {4}p,\n {4}'utf8'\);$/m],
];
FORMS.forEach(([what, body, want], i) => {
  test(`W4: the rule sends a read by ${what} through cliRead, once, and the file still parses`, () => {
    const file = 'test/some.test.mjs';
    const r = rewireCliReads(file, `${head}\n${body}\n`);
    assert.deepEqual(r.refused, []);
    assert.match(r.text, want);
    assert.match(r.text, IMPORT, 'the helper\'s import follows the last import');
    assert.equal(rewireCliReads(file, r.text).text, r.text, 'a second pass changes nothing');
    const f = path.join(tmp, `w4-${i}.mjs`);
    fs.writeFileSync(f, r.text);
    assert.equal(run(process.execPath, ['--check', f]).status, 0, 'the rewired file parses');
  });
});
test('W4l: what is not a node:fs read is left as written, and a file with no node:fs import is unchanged', () => {
  const plain = "import { readFileSync } from './lib/kit.mjs';\n// docs/devteam/scripts/devteam.mjs\nconst s = readFileSync(p, 'utf8');\n";
  assert.equal(rewireCliReads('test/other.test.mjs', plain).text, plain, 'a file with no node:fs import');
  const notReads = `${head}const a = o.readFileSync(p);\nconst b = x.fs.readFileSync(p);\nconst c = { readFileSync: (f) => f };\nconst d = 'fs.readFileSync(p)';\n// fs.readFileSync(p)\nconst e = \`\${fs.existsSync(p)} fs.readFileSync(p)\`;\n`;
  assert.equal(rewireCliReads('test/some.test.mjs', notReads).text, notReads, 'a stand-in\'s, another object\'s, a key, a string, a comment, a template');
});

// ---- the test-change check ----
test('W8: sameBeyondFinding accepts a test that differs only in how it finds its source, and flags one whose assertion differs', () => {
  const file = 'test/some.test.mjs';
  const src = `${head.replace("import { kit, kit as KIT } from './lib/kit.mjs';\n", '')}import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { kit } from './lib/kit.mjs';\nconst src = fs.readFileSync(path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');\ntest('t', () => { assert.ok(src.includes('cmdMerge')); });\n`;
  const tree = rewireReads(file, src, { gateway: true }).text;
  assert.notEqual(tree, src, 'the fixture is rewired');
  assert.equal(sameBeyondFinding(src, tree, file), true, 'only how it finds its source');
  assert.equal(sameBeyondFinding(src, tree.replace("includes('cmdMerge')", "includes('cmdDone')"), file), false, 'an assertion changed');
  assert.equal(sameBeyondFinding(src, tree.replace("test('t', () =>", "test('t', { timeout: 1 }, () =>"), file), false, 'a timing changed');
  assert.equal(sameBeyondFinding(src, src.replace("includes('cmdMerge')", "includes('cmdDone')"), file), false, 'an assertion changed with no finding change');
  assert.equal(sameBeyondFinding(src, tree, 'docs/devteam/scripts/devteam.mjs'), false, 'not a test');
});
