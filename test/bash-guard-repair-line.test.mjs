// The Bash guard's repair line (bashOkHook's refusal, its last line): in a main checkout whose last merge broke
// the guard, the owner pastes it in a terminal and the next command goes through. The guard runs from the scripts
// folder: the single devteam.mjs in a checkout of the kit as one file; in a package install, the launcher
// devteam.mjs, the cli.mjs beside it and every module under lib/ (kit-966, kit-1748). So the line puts back that
// folder, less canvas.mjs (the guard never loads it), as it was before the last merge that changed it (kit-1835).
// Each case is a scratch repo of one layout whose last merge broke one of those files; the hook is the entry the
// kit writes into every session's policy, lifted from the source, run under sh as Claude Code runs it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliSource } from './lib/cli-source.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// the CLI's source as one text, from the modules the tree holds (test/lib/cli-source.mjs)
const SRC = cliSource();
const lifted = (re) => { const m = SRC.match(re); assert.ok(m, `${re} is in the source`); return m[0].replace(/^export /, ''); };
const SHQ = lifted(/^(?:export )?const shq = .*$/m);
const HOOK = lifted(/^(?:export )?const bashOkHook = [\s\S]*?;\n(?=[^\s}])/m);
const entry = (mainRoot) => new Function('path', 'mainRoot', 'process', `${SHQ}\n${HOOK}\nreturn bashOkHook();`)(path, mainRoot, { execPath: process.execPath });
// the package's launcher and its cli.mjs, as the split writes them into every install
const LAUNCHER = fs.readFileSync(path.join(ROOT, 'test/split/overlay/package-launcher/files/docs/devteam/scripts/devteam.mjs'), 'utf8');
const CLI = fs.readFileSync(path.join(ROOT, 'test/split/overlay/load-time/files/docs/devteam/scripts/cli.mjs'), 'utf8');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bash-guard-repair-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// HOME is the test's: cli.mjs keeps compiled code under it
const env = { ...process.env, HOME: tmp, NODE_OPTIONS: '' };
for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') || k.startsWith('GIT_')) delete env[k];
// the hook on one command, from a folder outside the repo, as a session's
const hook = (root) => spawnSync('/bin/sh', ['-c', entry(root)[0].hooks[0].command], { cwd: tmp, input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'ls' } }), encoding: 'utf8', env, timeout: 60000 });
const git = (root, ...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: root, encoding: 'utf8', env }); assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`); return r.stdout; };

const S = 'docs/devteam/scripts';
const BROKEN = 'const x = ;\n';
// a guard that has checked: exit with the code the hook names
const WORKS = "process.exit(process.argv[2] === 'bash-ok' ? Number(process.argv[3]) : 1);\n";
// the two layouts: the files of a working kit
const CHECKOUT = { [`${S}/devteam.mjs`]: WORKS, [`${S}/canvas.mjs`]: 'export const canvas = 1;\n' };
const PACKAGE = {
  [`${S}/devteam.mjs`]: LAUNCHER,
  [`${S}/cli.mjs`]: CLI,
  [`${S}/canvas.mjs`]: 'export const canvas = 1;\n',
  // state.mjs runs the guard, after the modules it imports
  [`${S}/lib/state.mjs`]: `import { part } from './sub/part.mjs';\nexport const init = async () => {};\nif (process.argv[2] === 'bash-ok' && part) ${WORKS}`,
  [`${S}/lib/sub/part.mjs`]: 'export const part = 1;\n',
  [`${S}/lib/dispatch.mjs`]: 'export const dispatch = () => {};\n',
};

const write = (root, files) => { for (const [f, text] of Object.entries(files)) { const p = path.join(root, f); if (text === null) fs.rmSync(p, { force: true }); else { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); } } };
// a main checkout (a folder with an apostrophe in its name) with the kit at `kit`, then a branch merged with
// --no-ff whose first commit changes `breaks` (null deletes a file) and whose second changes `then`, then a commit
// to a file outside the kit. It pushes main to an origin of its own, for a fix to land from
let n = 0;
const mainWhoseMerge = (kit, breaks, { before = [], then = { 'README.md': 'a project, still\n' } } = {}) => {
  const root = path.join(tmp, `main's ${++n}`);
  fs.mkdirSync(root, { recursive: true });
  git(root, 'init', '-q', '-b', 'main');
  write(root, { ...kit, 'README.md': 'a project\n' });
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'the kit');
  for (const files of before) { write(root, files); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'an earlier change'); }
  git(root, 'checkout', '-qb', 'ticket');
  write(root, breaks); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'breaks it');
  write(root, then); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'and more');
  git(root, 'checkout', '-q', 'main');
  git(root, 'merge', '-q', '--no-ff', '-m', 'the merge', 'ticket');
  write(root, { 'notes.md': 'x\n' }); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'another file since');
  git(tmp, 'init', '-q', '--bare', '-b', 'main', `${root}.git`);
  git(root, 'remote', 'add', 'origin', `${root}.git`);
  git(root, 'push', '-q', '-u', 'origin', 'main');
  return root;
};
// a fix landed on main's origin from another clone: `files` written over the merged kit
const landFix = (root, files) => {
  const other = `${root} other`;
  git(tmp, 'clone', '-q', `${root}.git`, other);
  write(other, files);
  git(other, 'add', '-A'); git(other, 'commit', '-qm', 'the fix'); git(other, 'push', '-q');
};
// supervisor.md's bullet "When the Bash guard fails": a command it names, by the words before it
const RULE = fs.readFileSync(path.join(ROOT, 'docs/devteam/process/supervisor.md'), 'utf8').match(/^- \*\*When the Bash guard fails\.\*\*[\s\S]*?\n(?=- )/m)?.[0] ?? '';
const ruleSays = (re) => { const m = RULE.match(re); assert.ok(m, `the rule has ${re}`); return m[1]; };
// the refusal's last line, run as the owner pastes it
const repair = (root) => {
  const r = hook(root);
  assert.equal(r.status, 2, `the broken guard blocks (exit ${r.status}): ${r.stderr}`);
  const line = r.stderr.trimEnd().split('\n').at(-1);
  const ran = spawnSync('/bin/sh', ['-c', line], { cwd: tmp, encoding: 'utf8', env });
  assert.equal(ran.status, 0, `${line}: ${ran.stderr}`);
  return line;
};
const passes = (root, what) => { const r = hook(root); assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', ''], `${what}: the next command goes through`); };
const changed = (root) => git(root, 'status', '--porcelain', '--untracked-files=all').split('\n').filter(Boolean).map((l) => l.slice(3)).sort();

test('a checkout: the merge broke devteam.mjs, and the line puts back that file alone', () => {
  const root = mainWhoseMerge(CHECKOUT, { [`${S}/devteam.mjs`]: BROKEN, [`${S}/canvas.mjs`]: 'export const canvas = 2;\n' });
  repair(root);
  passes(root, 'checkout');
  assert.deepEqual(changed(root), [`${S}/devteam.mjs`], 'canvas.mjs, changed in the same merge, is left as merged');
});

test('a checkout: a later merge that changed canvas.mjs alone does not hide the one that broke devteam.mjs', () => {
  const root = mainWhoseMerge(CHECKOUT, { [`${S}/devteam.mjs`]: BROKEN });
  write(root, { [`${S}/canvas.mjs`]: 'export const canvas = 3;\n' });
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'canvas only');
  repair(root);
  passes(root, 'checkout, canvas changed since');
  assert.deepEqual(changed(root), [`${S}/devteam.mjs`]);
});

for (const [what, breaks] of [
  ['cli.mjs', { [`${S}/cli.mjs`]: BROKEN }],
  ['lib/state.mjs, which runs the guard', { [`${S}/lib/state.mjs`]: BROKEN }],
  ['a module the guard imports, in a folder under lib/', { [`${S}/lib/sub/part.mjs`]: 'export const = ;\n' }],
  ['the launcher', { [`${S}/devteam.mjs`]: BROKEN }],
  ['a module deleted', { [`${S}/lib/sub/part.mjs`]: null }],
  ['a module added and imported broken', { [`${S}/lib/new.mjs`]: BROKEN, [`${S}/lib/state.mjs`]: `import './new.mjs';\n${PACKAGE[`${S}/lib/state.mjs`]}` }],
]) {
  test(`a package install: the merge broke ${what}, and the line puts it back`, () => {
    const root = mainWhoseMerge(PACKAGE, breaks);
    repair(root);
    passes(root, what);
    assert.deepEqual(changed(root), Object.keys(breaks).sort(), 'only what the merge changed');
  });
}

test('the sync that brought the package broke it: the line puts back the single devteam.mjs and drops what the sync added', () => {
  const root = mainWhoseMerge(CHECKOUT, { ...PACKAGE, [`${S}/cli.mjs`]: BROKEN });
  repair(root);
  passes(root, 'back to the single file');
  assert.equal(fs.readFileSync(path.join(root, S, 'devteam.mjs'), 'utf8'), WORKS);
  assert.equal(fs.existsSync(path.join(root, S, 'cli.mjs')), false);
  assert.equal(fs.existsSync(path.join(root, S, 'lib')), false);
});

test('a branch that changed the folder in two commits: the line goes back past both, to before the merge', () => {
  const root = mainWhoseMerge(PACKAGE, { [`${S}/cli.mjs`]: BROKEN }, { before: [{ [`${S}/cli.mjs`]: `${CLI}// the version before the merge\n` }], then: { [`${S}/lib/dispatch.mjs`]: 'export const dispatch = () => 2;\n' } });
  repair(root);
  passes(root, 'two commits on the branch');
  assert.equal(fs.readFileSync(path.join(root, S, 'cli.mjs'), 'utf8'), `${CLI}// the version before the merge\n`, 'the version just before the merge, not an older one');
  assert.deepEqual(changed(root), [`${S}/cli.mjs`, `${S}/lib/dispatch.mjs`]);
});

for (const [what, breaks, fix, left] of [
  ['cli.mjs broken', { [`${S}/cli.mjs`]: BROKEN }, { [`${S}/cli.mjs`]: `${CLI}// fixed\n` }, []],
  // the fix imports it no more: the copy the line put back stays, untracked, and nothing loads it
  ['a module deleted', { [`${S}/lib/sub/part.mjs`]: null }, { [`${S}/lib/state.mjs`]: `export const init = async () => {};\nif (process.argv[2] === 'bash-ok') ${WORKS}` }, [`${S}/lib/sub/part.mjs`]],
]) {
  test(`a package install, ${what}: supervisor.md's landing command takes the fix after the line, and the guard still works`, () => {
    const root = mainWhoseMerge(PACKAGE, breaks);
    repair(root);
    landFix(root, fix);
    const land = ruleSays(/`(git fetch && git checkout [^`]*)`/);
    const ran = spawnSync('/bin/sh', ['-c', land], { cwd: root, encoding: 'utf8', env });
    assert.equal(ran.status, 0, `${land}: ${ran.stderr}`);
    passes(root, `${what}, landed`);
    for (const [f, text] of Object.entries(fix)) assert.equal(fs.readFileSync(path.join(root, f), 'utf8'), text, `${f} is the fix`);
    assert.deepEqual(changed(root), left, 'nothing else left over');
  });
}

test("a package install, a local commit on main: the landing command stops, and supervisor.md's local-commit command lands the fix", () => {
  const root = mainWhoseMerge(PACKAGE, { [`${S}/cli.mjs`]: BROKEN });
  write(root, { 'local.md': 'x\n' }); git(root, 'add', 'local.md'); git(root, 'commit', '-qm', 'a local commit');
  repair(root);
  const fix = { [`${S}/cli.mjs`]: `${CLI}// fixed\n` };
  landFix(root, fix);
  const land = spawnSync('/bin/sh', ['-c', ruleSays(/`(git fetch && git checkout [^`]*)`/)], { cwd: root, encoding: 'utf8', env });
  assert.notEqual(land.status, 0, 'the fast-forward stops on the local commit');
  passes(root, 'between the two commands');
  const merge = ruleSays(/local commit[^`]*`([^`]*)`/);
  const ran = spawnSync('/bin/sh', ['-c', merge], { cwd: root, encoding: 'utf8', env: { ...env, GIT_EDITOR: 'true', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  assert.equal(ran.status, 0, `${merge}: ${ran.stderr}`);
  passes(root, 'local commit, landed');
  assert.equal(fs.readFileSync(path.join(root, S, 'cli.mjs'), 'utf8'), fix[`${S}/cli.mjs`], 'cli.mjs is the fix');
  assert.deepEqual(changed(root), [], 'nothing left over');
  assert.equal(git(root, 'rev-list', '--count', 'HEAD..@{u}').trim(), '0', 'main has the fix');
});

test("a damaged copy of a module the last merge did not change: supervisor.md's step 4 mends it, and the line does too", () => {
  const root = mainWhoseMerge(PACKAGE, { [`${S}/cli.mjs`]: `${CLI}// a comment\n` });
  const damage = () => write(root, { [`${S}/lib/sub/part.mjs`]: 'export const = ;\n' });
  damage();
  assert.equal(hook(root).status, 2, 'the damaged copy blocks');
  const step4 = ruleSays(/`(git checkout HEAD -- [^`]+)` mends it/);
  const ran = spawnSync('/bin/sh', ['-c', step4], { cwd: root, encoding: 'utf8', env });
  assert.equal(ran.status, 0, `${step4}: ${ran.stderr}`);
  passes(root, 'step 4');
  assert.deepEqual(changed(root), [], 'step 4 leaves the folder as committed');
  damage();
  repair(root);
  passes(root, 'damaged copy');
});

test('the line: one line, git restore and never git checkout, nothing an interactive shell expands, and short', () => {
  const root = mainWhoseMerge(PACKAGE, { [`${S}/cli.mjs`]: BROKEN });
  // the refusal as the broken guard prints it, before the line mends it
  const refused = hook(root).stderr;
  const line = repair(root);
  assert.ok(!line.includes('\n'));
  assert.match(line, /^cd '.*' && git restore --source="\$\(git log --first-parent -2 /);
  assert.doesNotMatch(line, /git checkout/);
  // a paste into an interactive bash or zsh expands ! from history, even inside double quotes
  assert.doesNotMatch(line, /!/);
  // Claude Code cuts a long stderr, by an amount it doesn't document; the line is the refusal's last. Both are held
  // to today's length plus what naming the folder costs: line 149 + 48, refusal 1117 + 75 (past the quoted path)
  const quoted = `'${root.replace(/'/g, "'\\''")}'`;
  assert.ok(line.length - `cd ${quoted}`.length <= 197, `the line: ${line.length - `cd ${quoted}`.length} characters past cd and the path`);
  const refusal = refused.slice(refused.indexOf('devteam: the Bash guard failed'));
  assert.ok(refusal.endsWith(`${line}\n`), 'the refusal ends with the line');
  assert.ok(refusal.length - quoted.length <= 1192, `the refusal: ${refusal.length - quoted.length} characters past the path`);
});
