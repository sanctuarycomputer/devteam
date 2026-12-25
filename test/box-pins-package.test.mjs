// box-pins changed on the package's layout (kit-1746): the CLI split into its launcher, entry and lib/
// modules (cutover-tree@1, cli-modules@1) keeps the parts IMAGE_RUNS lists in modules, and moves the
// load-time work into init(). The classifier finds each listed part in whichever CLI file holds it,
// names it under devteam.mjs on either layout (image-changes@1 as it is), refuses a list it can't
// place (a part in no file, or in two), reads what runs at load as the script's rest (the launcher, the
// entry, init's module, any module's lines outside its declarations), and still calls a change to what
// the image doesn't run, or to a module's imports, a patch. No box command runs: the checkout's
// kit reads a repo of its own holding this commit's single file and the split tool's tree of it. In
// the split tree itself (kit-1838), where HEAD is already split, the tree is HEAD's own files and the
// single file is the one the tree's tests read back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cliRead } from './lib/cli-source.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = 'docs/devteam/scripts/devteam.mjs';
const KIT = path.join(REPO, SCRIPT);
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-box-pins-package-')));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const home = path.join(tmp, 'home');
fs.mkdirSync(home);
const repo = path.join(tmp, 'kit');
fs.mkdirSync(repo);
// the children see no DEVTEAM_* (no fleet's log, hub or ticket), no TMUX, and a HOME of their own
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DEVTEAM_|TMUX|GIT_)/.test(k)));
Object.assign(env, { HOME: home, DEVTEAM_HUB_PORT: '4399', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' });
const g = (args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', env, maxBuffer: 256 * 1024 * 1024 }).trim();
const changed = (since, to) => spawnSync(process.execPath, [KIT, 'box-pins', 'changed', '--since', since, '--to', to], { cwd: repo, encoding: 'utf8', env, timeout: 240000 });
const minor = (parts) => `${parts.map((p) => `image: ${SCRIPT}#${p}\n`).join('')}kind: minor (${parts.length} changes the image runs)\n`;

// files: { path: text | null (delete) } over the commit `from`; returns the new commit
function commit(name, from, files) {
  g(['checkout', '-q', '--detach', from]);
  for (const [f, t] of Object.entries(files)) {
    const p = path.join(repo, f);
    if (t === null) fs.rmSync(p);
    else { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); }
  }
  g(['add', '-A']);
  g(['commit', '-q', '--allow-empty', '-m', name]);
  return g(['rev-parse', 'HEAD']);
}
const lines = (t) => t.split('\n');
// a comment line put directly above line i (1-based): a declaration's comment, inside a region
const above = (text, i, note = '// kit-1746 probe') => { const l = lines(text); l.splice(i - 1, 0, note); return l.join('\n'); };

const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', env, maxBuffer: 256 * 1024 * 1024, ...o });
const head = run('git', ['-C', REPO, 'rev-parse', 'HEAD']).stdout.trim();
const splitDir = path.join(REPO, 'test/split');
const paths = run('git', ['-C', REPO, 'ls-tree', '-r', '-z', '--name-only', head]).stdout.split('\0').filter(Boolean);
const shown = new Map();
const show = (f) => { if (!shown.has(f)) { const r = run('git', ['-C', REPO, 'show', `${head}:${f}`]); shown.set(f, r.status === 0 ? r.stdout : null); } return shown.get(f); };
const manifests = fs.readdirSync(splitDir).filter((f) => /^manifest.*\.json$/.test(f)).sort()
  .map((name) => ({ name, M: JSON.parse(cliRead(fs.readFileSync, fs, path.join(splitDir, name), 'utf8')) }));
// HEAD is the package's layout already (the split tool's tree, as parity runs this file in it) when
// split.mjs would call it split: package.json's devteam.layout is 2 and every manifest's modules and
// entry are tracked. Then the tree is HEAD's own CLI files, and the single file is what the tree's
// tests read back for devteam.mjs (test/lib/cli-source.mjs); otherwise both come from HEAD as below
const isSplit = (() => {
  let pkg = null;
  try { pkg = JSON.parse(show('package.json')); } catch { return false; }
  const tracked = new Set(paths);
  return pkg?.devteam?.layout === 2 && manifests.every(({ M }) => [...M.modules.map((m) => `${M.dir}/${m.name}.mjs`), ...(M.entry ? [M.entry] : [])].every((f) => tracked.has(f)));
})();
const scripts = path.dirname(SCRIPT);
const mine = (f) => f.startsWith(`${scripts}/`) && f.endsWith('.mjs');
const tree = {};
let source;
if (isSplit) {
  // the parts the package ships: the launcher, the entry and lib/, together the whole kit, at HEAD
  for (const f of paths.filter(mine)) tree[f] = show(f);
  const shipped = Object.values(tree).reduce((n, t) => n + (t?.length ?? 0), 0);
  assert.ok(shipped > 1e6, `the package's CLI files at ${head}: ${shipped} characters`);
  source = cliRead(fs.readFileSync, fs, KIT, 'utf8');
  assert.ok(source.length > 1e6, `the single file read back from the tree at ${head}`);
} else {
  // the old layout: the single file at this checkout's HEAD, the commit the tree is split from
  source = show(SCRIPT) ?? '';
  assert.ok(source.length > 1e6, `the single file at ${head}`);
  await splitHere();
}
// the package's layout: the split tool's tree of HEAD, made in memory as split.mjs --out makes it
// (cutover-tree@1: every manifest's build, then the overlay, load-time's init among it), its CLI's
// files kept. The two areas that only rewrite test files (tests, apps-tests) are left out: they
// write nothing under scripts/ and are most of the split's time (CI's 300 s watchdog, kit-1746)
async function splitHere() {
  const { build } = await import(pathToFileURL(path.join(splitDir, 'lib/split.mjs')));
  const { loadOverlay, applyOverlay } = await import(pathToFileURL(path.join(splitDir, 'lib/overlay.mjs')));
  const builds = manifests.map(({ name, M }) => {
    const src = show(M.source);
    assert.ok(src, `${name}: ${M.source} at ${head}`);
    return { name, M, src, b: build(src, M, { sha: head }) };
  });
  const OV = await loadOverlay(splitDir);
  assert.deepEqual(OV.problems, [], 'the overlay loads');
  // the two areas left out: their rules and overrides run here on the plain split, with every tracked file
  // outside test/, and what they change, their files/ and their patches' targets are all under test/. A
  // rule that writes the CLI only for some test file, or only once another area has run, isn't seen
  const LEFT_OUT = ['tests', 'apps-tests'];
  const leftOut = OV.folders.filter((f) => LEFT_OUT.includes(f.name));
  assert.deepEqual(leftOut.map((f) => f.name).sort(), [...LEFT_OUT].sort(), 'the overlay has both areas');
  const alone = await applyOverlay({ folders: leftOut, builds, show, paths: paths.filter((f) => !f.startsWith('test/')), sha: head });
  assert.deepEqual([...alone.report.stale, ...alone.report.conflicts], [], 'every left-out rule and override applied');
  const plain = new Map(builds.flatMap(({ b }) => [...b.modules, ...(b.entry ? [b.entry] : [])].map((m) => [m.file, m.text])));
  const theirs = [
    ...[...alone.text].filter(([f, text]) => plain.get(f) !== text).map(([f]) => f),
    ...alone.files.map((x) => x.path),
    ...leftOut.flatMap((f) => f.patches).flatMap((x) => [...cliRead(fs.readFileSync, fs, x.abs, 'utf8').matchAll(/^(?:---|\+\+\+) [ab]\/(.+)$/gm)].map((m) => m[1])),
  ];
  assert.ok(theirs.includes('test/lib/cli-source.mjs'), 'the left-out rules ran');
  assert.deepEqual(theirs.filter((f) => !f.startsWith('test/')), [], 'the areas left out change only files under test/');
  const ov = await applyOverlay({ folders: OV.folders.filter((f) => !LEFT_OUT.includes(f.name)), ignored: OV.ignored, builds, show, paths, sha: head });
  // as split.mjs writes them: the commit's files, the generated ones (as overlaid), the files rules
  // wrote, then the overlay's files/
  for (const f of paths.filter(mine)) tree[f] = show(f);
  for (const { b } of builds) for (const m of [...b.modules, ...(b.entry ? [b.entry] : [])]) if (mine(m.file)) tree[m.file] = ov.text.get(m.file) ?? m.text;
  for (const [f, text] of ov.text) if (mine(f)) tree[f] = text;
  for (const x of ov.files) if (mine(x.path)) tree[x.path] = cliRead(fs.readFileSync, fs, x.abs, 'utf8');
}
assert.ok(tree[`${scripts}/cli.mjs`] && Object.keys(tree).some((f) => f.startsWith(`${scripts}/lib/`)), 'the tree has the entry and modules');

g(['init', '-q', '-b', 'main']);
g(['remote', 'add', 'origin', 'git@github.com:sanctuarycomputer/devteam.git']);
g(['commit', '-q', '--allow-empty', '-m', 'root']);
const OLD = commit('old layout', 'HEAD', { [SCRIPT]: source, 'docs/devteam/process/worker.md': '# Worker\n' });
const TREE = commit('split tree', OLD, tree);
// the kit's parts reader and IMAGE_RUNS, read from this checkout's source as the box-pins tests read them
const regionOf = (name) => source.slice(source.indexOf(`/* ${name} start */`), source.indexOf(`/* ${name} end */`));
const { fileParts } = new Function(`${regionOf('parts')}; return { fileParts };`)();
const IMAGE_RUNS = (() => {
  const at = source.indexOf('\nconst IMAGE_RUNS = {');
  assert.ok(at !== -1, 'IMAGE_RUNS is declared');
  return new Function(`return ${source.slice(at + '\nconst IMAGE_RUNS = '.length, source.indexOf('\n};\n', at) + 2)}`)();
})();
// where each listed part is in a layout's files: name -> [file]
const placesIn = (files) => {
  const at = new Map(IMAGE_RUNS.parts.map((n) => [n, []]));
  for (const [f, t] of Object.entries(files)) {
    if (!f.endsWith('.mjs')) continue;
    const P = fileParts(t, f);
    for (const n of IMAGE_RUNS.parts) if (P.places.has(n)) at.get(n).push(f);
  }
  return at;
};
// the one file whose parts include name, any name (the list's or not)
const holderOf = (files, name) => { const w = Object.keys(files).filter((f) => f.endsWith('.mjs') && fileParts(files[f], f).places.has(name)); assert.equal(w.length, 1, `${name} in one file: ${w}`); return w[0]; };
const holder = (files, name) => { const w = placesIn(files).get(name); assert.equal(w.length, 1, `${name} in one file: ${w}`); return w[0]; };
// a probe in every listed part of a layout's files: above each declaration's line, below each region's start
function probeAll(files) {
  const out = { ...files };
  for (const [f, t] of Object.entries(files)) {
    if (!f.endsWith('.mjs')) continue;
    const P = fileParts(t, f);
    const at = new Set();
    for (const n of IMAGE_RUNS.parts) for (const pl of P.places.get(n) ?? []) {
      const region = P.regions.some((r) => r.name === n && r.from === pl.from);
      if (region) at.add(pl.from + 1);
      else { let i = pl.from; while (i < pl.to && /^(?:\/\/|\/\*| ?\*)/.test(P.lines[i - 1])) i++; at.add(i); }
    }
    if (!at.size) continue;
    let text = t;
    for (const i of [...at].sort((a, b) => b - a)) text = above(text, i);
    out[f] = text;
  }
  return out;
}
// the one-line change to startHub, the same on each layout: a line inside its body
const inStartHub = (files) => {
  const f = holder(files, 'startHub');
  const t = files[f];
  const m = /^(?:export )?function startHub\(.*\{\n/m.exec(t);
  assert.ok(m, `startHub's first line in ${f}`);
  return { [f]: `${t.slice(0, m.index + m[0].length)}  // kit-1746 probe\n${t.slice(m.index + m[0].length)}` };
};
const oldFiles = { [SCRIPT]: source };

test('DW1: the same one-line change to startHub is a minor on the old layout and on a split tree', () => {
  const r1 = changed(OLD, commit('old startHub', OLD, inStartHub(oldFiles)));
  assert.equal(r1.status, 3, `old layout: ${r1.stderr}${r1.stdout}`);
  assert.equal(r1.stdout, minor(['startHub']), 'old layout');
  const r2 = changed(TREE, commit('tree startHub', TREE, inStartHub(tree)));
  assert.equal(r2.status, 3, `split tree: ${r2.stderr}${r2.stdout}`);
  assert.equal(r2.stdout, r1.stdout, 'split tree: the same lines as the old layout');
});

test('DW2: every part IMAGE_RUNS lists is found in a split tree', () => {
  const where = placesIn(tree);
  const once = [...where].filter(([, w]) => w.length !== 1);
  assert.deepEqual(once, [], 'the split puts each listed part in exactly one file');
  const listed = [...new Set(IMAGE_RUNS.parts)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const [layout, from, files] of [['old layout', OLD, oldFiles], ['split tree', TREE, tree]]) {
    const r = changed(from, commit(`${layout} every part`, from, probeAll(files)));
    assert.equal(r.status, 3, `${layout}: ${r.stderr}${r.stdout.slice(0, 500)}`);
    assert.equal(r.stdout, minor(listed), `${layout}: a change to each listed part names each`);
  }
});

// a listed part's declaration, its lines as fileParts places it, in the file that holds it
const declOf = (name) => { const f = holder(tree, name); const [pl] = fileParts(tree[f], f).places.get(name); return { f, pl }; };
const refused = (r, name, what) => {
  assert.equal(r.status, 2, `${what}: ${r.stderr}${r.stdout}`);
  assert.equal(r.stdout, '', `${what}: nothing on stdout`);
  assert.match(r.stderr, new RegExp(`\\b${name}\\b`), `${what}: names the part`);
};

test('DW2: a listed part missing from a split tree is an error naming it', () => {
  // hubLogger's declaration taken out of its module
  const { f, pl } = declOf('hubLogger');
  const cut = lines(tree[f]).filter((_, i) => i + 1 < pl.from || i + 1 > pl.to).join('\n');
  const missing = commit('tree missing', TREE, { [f]: cut });
  refused(changed(TREE, missing), 'hubLogger', 'missing');
  // missing at --since alone, it is a part the range adds
  const added = changed(missing, TREE);
  assert.equal(added.status, 3, `added: ${added.stderr}${added.stdout}`);
  assert.equal(added.stdout, minor(['hubLogger']));
});

test('DW2: a listed part in two files of a split tree is an error naming it', () => {
  // probeHello's declaration copied, as it is, to the end of another module
  const { f, pl } = declOf('probeHello');
  const copy = lines(tree[f]).slice(pl.from - 1, pl.to).join('\n');
  const other = holderOf(tree, 'cmdMetrics');
  assert.notEqual(other, f);
  const twice = commit('tree twice', TREE, { [other]: `${tree[other]}${copy}\n` });
  refused(changed(TREE, twice), 'probeHello', 'twice');
  refused(changed(twice, TREE), 'probeHello', 'twice at --since');
});

const STATE = `${scripts}/lib/state.mjs`; // the module that holds init and ENTRY

test('DW3: a change to a package file the image doesn\'t run is still a patch', () => {
  const f = holder(tree, 'probeHello');
  const metrics = holderOf(tree, 'cmdMetrics');
  const t = tree[metrics];
  const m = /^export function cmdMetrics\(\) \{\n/m.exec(t);
  assert.ok(m, `cmdMetrics in ${metrics}`);
  assert.ok(!IMAGE_RUNS.parts.includes('cmdMetrics'), 'cmdMetrics is no part the image runs');
  const edits = {
    [metrics]: `${t.slice(0, m.index + m[0].length)}  // kit-1746 probe\n${t.slice(m.index + m[0].length)}`,
    // a module's generated imports region, in the module that holds a listed part
    [f]: tree[f].replace('/* imports start */\n', () => "/* imports start */\nimport { styleText } from 'node:util';\n"),
    // and in the module that holds init, whose other lines all count
    [STATE]: tree[STATE].replace('/* imports start */\n', () => "/* imports start */\nimport { styleText } from 'node:util';\n"),
    'docs/devteam/process/worker.md': '# Worker\n\nkit-1746 probe\n',
  };
  assert.equal(new Set([metrics, f, STATE]).size, 3, 'three modules');
  for (const x of [f, STATE]) assert.notEqual(edits[x], tree[x], `the imports region of ${x} is there to change`);
  const r = changed(TREE, commit('tree unlisted', TREE, edits));
  assert.equal(r.status, 0, `${r.stderr}${r.stdout}`);
  assert.equal(r.stdout, 'kind: patch\n');
});

// the entry and the launcher run whole on every image command: a change to either is the script's rest
const restCase = (name, f, anchor) => () => {
  const t = tree[f];
  assert.equal(t.split(anchor).length, 2, `${name}: anchor ${anchor} once`);
  const r = changed(TREE, commit(`tree ${name}`, TREE, { [f]: t.replace(anchor, () => `${anchor} // kit-1746 probe`) }));
  assert.equal(r.status, 3, `${name}: ${r.stderr}${r.stdout}`);
  assert.equal(r.stdout, minor(['(rest)']), name);
};
test('a change to the split tree\'s entry (cli.mjs) is the script\'s rest, a minor', restCase('entry', 'docs/devteam/scripts/cli.mjs', 'if (Number(process.versions.node.split(\'.\')[0]) < 18) {'));
test('a change to the split tree\'s launcher (devteam.mjs) is the script\'s rest, a minor', restCase('launcher', SCRIPT, 'function launch(kitMain, gitEnv) {'));

test('a change to the load-time work a split tree moves into init (SUPERVISOR_UP_FILE\'s value) is a minor', () => {
  const state = `${scripts}/lib/state.mjs`;
  const P = fileParts(tree[state], state);
  const [pl] = P.places.get('init') ?? [];
  assert.ok(pl, 'init in lib/state.mjs');
  const body = lines(tree[state]).slice(pl.from - 1, pl.to);
  const at = body.findIndex((l) => /^\s*SUPERVISOR_UP_FILE = /.test(l));
  assert.ok(at !== -1, 'init assigns SUPERVISOR_UP_FILE');
  const edited = lines(tree[state]);
  edited[pl.from - 1 + at] = edited[pl.from - 1 + at].replace("'supervisor-up.json'", "'supervisor-up-1746.json'");
  assert.notEqual(edited.join('\n'), tree[state], 'the path is there to change');
  const r = changed(TREE, commit('tree init', TREE, { [state]: edited.join('\n') }));
  assert.equal(r.status, 3, `${r.stderr}${r.stdout}`);
  assert.equal(r.stdout, minor(['(rest)']));
});

test('a change to the entry\'s path the split writes into lib/state.mjs (ENTRY) is a minor', () => {
  const state = `${scripts}/lib/state.mjs`;
  const anchor = "export const ENTRY = fileURLToPath(new URL('../cli.mjs', import.meta.url));";
  assert.equal(tree[state].split(anchor).length, 2, 'ENTRY declared once');
  const r = changed(TREE, commit('tree ENTRY', TREE, { [state]: tree[state].replace(anchor, () => `${anchor} // kit-1746 probe`) }));
  assert.equal(r.status, 3, `${r.stderr}${r.stdout}`);
  assert.equal(r.stdout, minor(['(rest)']));
});

test('a load-time statement in a module, outside every declaration, is a minor', () => {
  const f = holder(tree, 'probeHello');
  const mark = '/* imports end */\n';
  assert.equal(tree[f].split(mark).length, 2, `${f}: one imports region`);
  const line = "process.env.KIT_1746 = '1';\n";
  for (const [name, text] of [
    ['statement', `${mark}${line}`],
    ['statement in a region', `${mark}/* k1746 start */\n${line}/* k1746 end */\n`],
    // an imports region counts once it holds more than imports: one added by hand, or the split's own
    ['statement in a second imports region', `${mark}/* imports start */\n${line}${mark}`],
    ['statement in the imports region', `${line}${mark}`],
    ['dynamic import written like a plain one', `import ('node:util').then(() => { process.env.KIT_1746 = '1' }) // from 'x';\n${mark}`],
  ]) {
    const r = changed(TREE, commit(`tree ${name}`, TREE, { [f]: tree[f].replace(mark, () => text) }));
    assert.equal(r.status, 3, `${name}: ${r.stderr}${r.stdout}`);
    assert.equal(r.stdout, minor(['(rest)']), name);
  }
});

// lines that run at load and end as an import does, each in a module's own imports region: the region is
// plain only while every line holds what an import may hold and nothing else (kit-1829)
for (const [name, line] of [
  ['an assignment through import.meta', "import .meta.k1746 = process.env.KIT_1746 = String.raw`1` // from 'x';"],
  ['the same, ending in a specifier an import may hold', "import .meta.k1829 = process.env.KIT_1829 = String.raw`1` // from 'node:os';"],
  ['a statement after a lone CR', "import fs1829 from 'node:fs'\rglobalThis.K1829 = '1' // from 'node:os';"],
  ['a statement after a U+2028', "import fs1829 from 'node:fs'\u2028globalThis.K1829 = '1' // from 'node:os';"],
  ['a module written in the specifier', "import k1829 from 'data:text/javascript,globalThis.K1829=1;export default 1';"],
  ['a package, whose own code it runs', "import k1829 from 'ws';"],
  ['a file that is no module of the kit', "import k1829 from './k1829.js';"],
  ['a statement under a declaration, which owns it', "let k1829;\nprocess.env.K1829 = '1';"],
]) {
  test(`an imports line that runs at load is a minor: ${name}`, () => {
    const f = holder(tree, 'probeHello');
    const mark = '/* imports end */\n';
    assert.equal(tree[f].split(mark).length, 2, `${f}: one imports region`);
    const r = changed(TREE, commit(`tree ${name}`, TREE, { [f]: tree[f].replace(mark, () => `${line}\n${mark}`) }));
    assert.equal(r.status, 3, `${name}: ${r.stderr}${r.stdout}`);
    assert.equal(r.stdout, minor(['(rest)']), name);
  });
}

test('an imports line that runs at load is a minor when it is taken out: both sides are read', () => {
  const f = holder(tree, 'probeHello');
  const mark = '/* imports end */\n';
  const from = commit('tree bad import', TREE, { [f]: tree[f].replace(mark, () => `import k1829 from 'data:text/javascript,globalThis.K1829=1;export default 1';\n${mark}`) });
  const r = changed(from, commit('tree bad import out', from, { [f]: tree[f] }));
  assert.equal(r.status, 3, `taken out: ${r.stderr}${r.stdout}`);
  assert.equal(r.stdout, minor(['(rest)']), 'taken out');
});

test('an imports line that runs at load is a minor when only its owner changes: out of a function, its text the same', () => {
  // indented marks inside a function: the lines between them are the function's until it is taken away
  const f = holder(tree, 'probeHello');
  const mark = '/* imports end */\n';
  const body = "  /* imports start */\nprocess.env.K1829 = '1';\n  /* imports end */\n";
  const from = commit('tree in a function', TREE, { [f]: tree[f].replace(mark, () => `${mark}function k1829() {\n${body}}\n`) });
  const r = changed(from, commit('tree out of it', from, { [f]: tree[f].replace(mark, () => `${mark}${body}`) }));
  assert.equal(r.status, 3, `out of a function: ${r.stderr}${r.stdout}`);
  assert.equal(r.stdout, minor(['(rest)']), 'out of a function');
});

test('every import line the split writes is plain: a change to every module\'s imports region is a patch', () => {
  // each form parseImport writes (test/split/lib/split.mjs), added to each module's region
  const start = '/* imports start */\n';
  const forms = "import k1829 from 'node:fs/promises';\nimport * as k1829b from '../k-1829/a.mjs';\nimport { k1829c } from './k1829.mjs';\nimport { k1829d as k1829e } from 'node:util';\n";
  const held = Object.keys(tree).filter((f) => f.startsWith(`${scripts}/lib/`) && tree[f].startsWith(start));
  assert.ok(held.length > 50, `the modules open with an imports region: ${held.length}`);
  const r = changed(TREE, commit('tree every imports region', TREE, Object.fromEntries(held.map((f) => [f, tree[f].replace(start, () => `${start}${forms}`)]))));
  assert.equal(r.status, 0, `${r.stderr}${r.stdout}`);
  assert.equal(r.stdout, 'kind: patch\n');
});

test('a change to init is a minor after a template line in it that reads as a declaration', () => {
  // a template in init may hold a line at column 0 that fileParts takes for a declaration: it ends
  // init's place there, and the rest of init is that name's
  const open = /^shotScript = .*`\(async \(\) => \{\n/m;
  const value = "\nSUPERVISOR_UP_FILE = runPath('supervisor-up.json');\n";
  const t = tree[STATE].replace(open, (m) => `${m}const k1746 = 1;\n`);
  const P = fileParts(t, STATE);
  const at = lines(t.slice(0, t.indexOf(value) + 1)).length;
  assert.equal(t.split(value).length, 2, 'SUPERVISOR_UP_FILE set once');
  assert.ok(P.places.get('k1746').some((x) => x.from <= at && at <= x.to), 'the template line takes the rest of init');
  const from = commit('tree template', TREE, { [STATE]: t });
  const r = changed(from, commit('tree template value', from, { [STATE]: t.replace(value, () => value.replace('up.json', 'up-1746.json')) }));
  assert.equal(r.status, 3, `template: ${r.stderr}${r.stdout}`);
  assert.equal(r.stdout, minor(['(rest)']));
});

test('a change to a declaration in the split tree\'s entry (guard) is the script\'s rest, a minor', restCase('entry guard', 'docs/devteam/scripts/cli.mjs', 'function guard() {'));

test('a block moved whole in the split tree\'s entry or launcher is a minor: each runs in its order', () => {
  // the last declaration, which holds the calls at the file's end, put above an earlier one: every
  // declaration's text is as it was
  for (const [f, last, above] of [['docs/devteam/scripts/cli.mjs', 'init', 'guard'], [SCRIPT, 'launch', 'sibling']]) {
    const P = fileParts(tree[f], f);
    const [end] = P.places.get(last), [at] = P.places.get(above);
    assert.ok(end.to === P.n && at.to < end.from, `${f}: ${last} is last, after ${above}`);
    const l = P.lines;
    const moved = `${[...l.slice(0, at.from - 1), ...l.slice(end.from - 1), '', ...l.slice(at.from - 1, end.from - 1)].join('\n')}\n`;
    const r = changed(TREE, commit(`tree moved ${last}`, TREE, { [f]: moved }));
    assert.equal(r.status, 3, `moved ${last}: ${r.stderr}${r.stdout}`);
    assert.equal(r.stdout, minor(['(rest)']), last);
  }
});
