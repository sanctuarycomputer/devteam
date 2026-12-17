// The kit's tests in the generated tree (split from split-tests-rewire.test.mjs, kit-1203): tree A: W1a, W2, W4r, W5 and W6.
// Tree A is generated at this checkout's HEAD as split-tests-rewire.test.mjs's header describes it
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
const A = await makeTree('A', ['gateway', 'tests']);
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

test('W1a: in tree A the tests area is applied whole, nothing of it stale, no conflict naming it', { skip: SPLIT_TREE }, () => {
  for (const [n, T] of [['A', A]]) {
    assert.equal(T.status, 0, `tree ${n}: ${T.err}`);
    assert.deepEqual(items(mine(T, 'applied')), expectItems(), `tree ${n}: every item of the tests area is applied`);
    assert.deepEqual(mine(T, 'stale'), [], `tree ${n}: nothing of the tests area is stale`);
    assert.deepEqual((T.j.overlay?.conflicts ?? []).filter((c) => c.areas.includes('tests')), [], `tree ${n}: no conflict names the tests area`);
  }
});

test('W2: in tree A, cliSource() is the single file\'s source byte for byte', { skip: SPLIT_TREE }, async () => {
  const cliSource = await helperOf(A);
  const got = cliSource();
  const a = got.split('\n'), b = source.split('\n');
  const first = a.findIndex((l, i) => l !== b[i]);
  assert.equal(got, source, `the helper's text differs from ${CLI} first at line ${first + 1}: ${JSON.stringify(a[first])} for ${JSON.stringify(b[first])}`);
});

// A copy of tree A whose devteam.mjs is no longer the CLI's text (a stand-in for the shim, kit-892): a
// test passes there only if its reads of the CLI go through the helper.
const STAND_IN = "#!/usr/bin/env node\n// a stand-in for the shim: not the CLI's text\nthrow new Error('stand-in shim');\n";
const shimTree = (() => {
  let d = null;
  return () => {
    if (d) return d;
    d = path.join(tmp, 'tree-A-shim');
    fs.cpSync(A.out, d, { recursive: true });
    fs.writeFileSync(path.join(d, CLI), STAND_IN);
    return d;
  };
})();
test('W4r: in tree A with a stand-in shim, a rewired read of the CLI by any path form gets the single file\'s text; other files are read as they are', { skip: SPLIT_TREE }, () => {
  const probe = `import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import fsp from 'node:fs/promises';
// reads docs/devteam/scripts/devteam.mjs by each path form, a copy, and a descriptor
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const kit = path.join(root, 'docs', 'devteam');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const at = path.join(kit, 'scripts', 'devteam.mjs');
const fd = fs.openSync(at, 'r');
const out = {
  join: fs.readFileSync(path.join(kit, 'scripts', 'devteam.mjs'), 'utf8'),
  url: fs.readFileSync(new URL('../docs/devteam/scripts/devteam.mjs', import.meta.url), 'utf8'),
  fileURLToPath: fs.readFileSync(fileURLToPath(new URL('../docs/devteam/scripts/devteam.mjs', import.meta.url)), 'utf8'),
  relative: fs.readFileSync(path.relative(process.cwd(), at), 'utf8'),
  helper: read('docs', 'devteam', 'scripts', 'devteam.mjs'),
  options: fs.readFileSync(at, { encoding: 'utf8' }),
  imported: readFileSync(at, 'utf8'),
  buffer: fs.readFileSync(at).toString('utf8'),
  isBuffer: Buffer.isBuffer(fs.readFileSync(at)),
  bufferPath: fs.readFileSync(Buffer.from(at), 'utf8'),
  promises: await fs.promises.readFile(at, 'utf8'),
  fsp: await fsp.readFile(at, 'utf8'),
  callback: await new Promise((res, rej) => fs.readFile(at, 'utf8', (e, s) => (e ? rej(e) : res(s)))),
  copy: fs.readFileSync(process.argv[2], 'utf8'),
  descriptor: fs.readFileSync(fd, 'utf8'),
};
process.stdout.write(JSON.stringify(out));
`;
  const d = shimTree(), file = 'test/w4r-probe.mjs';
  const r = rewireCliReads(file, probe);
  fs.writeFileSync(path.join(d, file), r.text);
  const copy = path.join(tmp, 'w4r-copy', 'devteam.mjs');
  fs.mkdirSync(path.dirname(copy), { recursive: true });
  fs.writeFileSync(copy, 'a fixture\'s copy\n');
  const p = run(process.execPath, [file, copy], { cwd: d, env: quiet, timeout: 60e3 });
  assert.equal(p.status, 0, p.stderr);
  const out = JSON.parse(p.stdout);
  for (const k of ['join', 'url', 'fileURLToPath', 'relative', 'helper', 'options', 'imported', 'buffer', 'bufferPath', 'promises', 'fsp', 'callback']) assert.ok(out[k] === source, `${k}: the read gets the single file's text (${JSON.stringify(String(out[k]).slice(0, 60))})`);
  assert.equal(out.isBuffer, true, 'a read with no encoding gets a Buffer');
  assert.equal(out.copy, 'a fixture\'s copy\n', 'a copy elsewhere is read as it is');
  assert.equal(out.descriptor, STAND_IN, 'a read by descriptor is the file\'s own');
});

// The oracle for "every read": in tree A, any reference to readFileSync or readFile (a call or not: an
// alias, a destructuring, a .call) on the file's node:fs import, or bare, in any test file, that is not
// cliRead's or cliReadAsync's first argument. It does not ask the rule what it rewrote, and it reads
// every test file, whether or not its text names the CLI.
function unwrapped(T, added) {
  const { scan } = jsLib;
  const left = [];
  let files = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(path.join(T.out, d), { withFileTypes: true })) {
      const f = `${d}/${e.name}`;
      if (e.isDirectory()) { if (f !== 'test/split') walk(f); continue; }
      if (!f.endsWith('.mjs') || f.startsWith('test/split-') || f === CLI_HELPER || f === 'test/lib/gateway-source.mjs' || f === 'test/lib/kit-code.mjs' || f === 'test/lib/kit-line.mjs' || added.has(f)) continue;
      const text = T.read(f);
      files++;
      const code = scan(text).code;
      const fsNames = [...text.matchAll(/^import (?:\* as )?([\w$]+)\b[^;]*?from '(?:node:)?fs(?:\/promises)?';/gm)].map((m) => m[1]);
      for (const m of code.matchAll(/(?<![\w$])(readFileSync|readFile)\b/g)) {
        const before = code.slice(Math.max(0, m.index - 60), m.index), after = code.slice(m.index + m[0].length, m.index + m[0].length + 3);
        const lineAt = text.slice(0, m.index).split('\n').length;
        if (/^import\b/.test(text.split('\n')[lineAt - 1])) continue;
        const member = /(?<!\.)\.\s*$/.test(before);
        if (member && !fsNames.some((n) => new RegExp(String.raw`(?<![\w$])(?<!(?:^|[^.])\.)${n.replace(/\$/g, '\\$')}\s*\.\s*(promises\s*\.\s*)?$`).test(before))) continue;
        if (!member && /^\s*:/.test(after)) continue;
        if (/cli(?:Read|Reader)(Async|Callback)?\(\s*([\w$]+\s*\.\s*)?(promises\s*\.\s*)?$/.test(before) && /^\s*,/.test(after)) continue;
        left.push(`${f}:${lineAt}: ${text.split('\n')[lineAt - 1].trim().slice(0, 120)}`);
      }
    }
  };
  walk('test');
  return { left, files };
}
test('W5: in tree A every node:fs read in a test file goes through the helper, by an oracle that is not the rule', { skip: SPLIT_TREE }, (t) => {
  const added = new Set(mine(A, 'applied').filter((a) => a.kind === 'file').map((a) => a.name));
  const { left, files } = unwrapped(A, added);
  assert.ok(files >= 400, `the kit's test files (${files})`);
  assert.deepEqual(left, [], 'reads not through the helper left in the tree');
  const sites = mine(A, 'applied').find((a) => a.name === 'test-reads')?.sites ?? [];
  const through = sites.filter((s) => /node:fs reads? through cliRead/.test(s));
  assert.ok(through.length >= 300, `the rule sends the kit's tests' reads through the helper (${through.length} files)`);
  // the forms in use, for the PR body
  const count = (re) => through.reduce((n, s) => n + [...(A.read(s.split(' ')[0]) ?? '').matchAll(re)].length, 0);
  t.diagnostic(`files ${through.length}; cliRead(fs.readFileSync ${count(/cliRead\(fs\.readFileSync,/g)}; cliRead(readFileSync ${count(/cliRead\(readFileSync,/g)}; cliReadAsync(fs.promises.readFile ${count(/cliReadAsync\(fs\.promises\.readFile,/g)}; other cliReadAsync ${count(/cliReadAsync\((?!fs\.promises\.readFile,)/g)}`);
});

// Tests that read the CLI's text and run nothing, run in the stand-in copy: whole files, and one test of
// three more, each read by a form a path-based rule could not place (a helper's parameters, a fixture's
// module, an environment-chosen path), and two that read through a path imported from a fixture and never
// name the CLI. A row whose file, or whose named test, is gone at HEAD is skipped.
const RUNS = [
  // dashboard-loop's test that reads the CLI's text alone: its Chrome tests run the CLI, which a stand-in can't
  ['test/pane-question.parse.test.mjs'], ['test/box-health-claude.test.mjs'], ['test/dashboard-loop.test.mjs', 'explanatory copy is gone'], ['test/dashboard-copy.test.mjs'],
  ['test/box-health-park.test.mjs'], ['test/box-health-room.test.mjs'],
  ['test/project-hosts-contract.test.mjs', 'every first segment the dashboard server answers is reserved'],
  ['test/browser-lock.test.mjs', 'the function is cut from devteam.mjs'],
];
for (const [file, name] of RUNS) {
  const at = path.join(root, file);
  const gone = (!fs.existsSync(at) && `${file} is gone at HEAD`) || (name && !fs.readFileSync(at, 'utf8').includes(name) && `${file} has no test "${name}" at HEAD`);
  test(`W6: in tree A with a stand-in shim, ${file}${name ? ` "${name}"` : ''} passes`, { timeout: 200e3, skip: SPLIT_TREE || gone }, () => {
    const r = run(process.execPath, ['--test', '--test-reporter=tap', '--test-concurrency=1', ...(name ? [`--test-name-pattern=${name}`] : []), file], { cwd: shimTree(), env: quiet, timeout: 180e3 });
    assert.match(r.stdout, /^# fail 0$/m, `${file} in the tree:\n${r.stdout.slice(-3000)}${r.stderr.slice(-1000)}`);
    assert.doesNotMatch(r.stdout, /^# pass 0$/m, 'it ran tests');
    assert.equal(r.status, 0);
  });
}
test('W6: in tree A with a stand-in shim, the world fixture\'s checker cuts schemaErrors from the CLI\'s text', { skip: SPLIT_TREE || !fs.existsSync(path.join(root, 'test/fixtures/world/check.mjs')) && 'gone at HEAD' }, () => {
  const r = run(process.execPath, ['--input-type=module', '-e', "await import('./test/fixtures/world/check.mjs'); process.stdout.write('loaded');"], { cwd: shimTree(), env: quiet, timeout: 60e3 });
  assert.equal(r.stdout, 'loaded', r.stderr.slice(-1500));
});
