// T6 of the load-time overlay (split from split-load-time.test.mjs, kit-1203): the kit's tree at this
// checkout's HEAD, made as split-load-time.tree.test.mjs makes it (the same setup, copied), and --verify of
// it is clean. The verify runs once at module level (setup(), at the source only), and T6 asserts its result
// (d-20261204-094838635).
// CI runs it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tool = path.join(root, 'test', 'split', 'split.mjs');
const RULES = path.join(root, 'test', 'split', 'overlay', 'load-time', 'rules.mjs');
const { checks, rules, LIB, NAMED, ENTRY_FILE, ACORN } = await import(pathToFileURL(RULES).href);
const { items } = await import(pathToFileURL(path.join(root, 'test', 'split', 'lib', 'js.mjs')).href);
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_)/.test(k)));
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', env, maxBuffer: 1 << 28, ...o });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'split-load-time-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

// In the split tree (package.json devteam.layout 2, kit-1776) there is nothing to split or verify: no setup
// runs, and T6 skips, retired by name (test/split/ledger/retired/).
const SPLIT_TREE = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))?.devteam?.layout === 2; } catch { return false; } })();
const TOOL_ONLY = "the split tool's own check: it judges what the split writes or reports, and a split tree (package.json devteam.layout 2), like the package, has nothing left to split";
const setup = () => {
// ---- T: the kit's tree at its base ----
const sha = run('git', ['-C', root, 'rev-parse', 'HEAD']).stdout.trim();
// whoami, help and validate as the source's devteam.mjs prints them, then the tree written at the
// same folder (what they print names it) and the same with its cli.mjs
const KIT = path.join(tmp, 'kit');
const HOME = path.join(tmp, 'home');
fs.mkdirSync(KIT); fs.mkdirSync(HOME);
const CMDS = ['whoami', 'help', 'validate'];
const plain = { PATH: process.env.PATH, HOME, DEVTEAM_HUB_PORT: '4399' };
const one = (script, c, extra = {}, stdio = 'pipe', input = undefined) => { const r = spawnSync(process.execPath, [script, c], { cwd: KIT, env: { ...plain, ...extra }, encoding: 'utf8', timeout: 120000, stdio, input }); return { out: r.stdout, err: r.stderr, status: r.status, fd3: r.output?.[3] ?? null }; };
// done-when 4 as written: each command, every DEVTEAM_* but the port unset, in the kit's own checkout
const cmds = (script) => Object.fromEntries(CMDS.map((c) => [c, one(script, c)]));
// and in a project (the source's init, committed): there the guard runs main's devteam.mjs for any other
// script until kit-892 teaches it the tree, so DEVTEAM_OWN_KIT=1 keeps cli.mjs the one that runs; plus
// whoami as an owner action runs it (DEVTEAM_REPLY_FD: what it printed, again on fd 3)
const OWN = { DEVTEAM_OWN_KIT: '1' };
const PROJECT = ['.gitignore', '.gitleaks.toml', 'AGENTS.md', 'docs/devteam/project'];
// bash-ok, the hook's fast path, is load-time work that awaits its stdin: in the tree it runs from the async init()
const HOOK = (command) => JSON.stringify({ tool_name: 'Bash', tool_input: { command } });
const inProject = (script) => ({
  ...Object.fromEntries([...CMDS, 'status'].map((c) => [c, one(script, c, OWN)])),
  'whoami (owner action)': one(script, 'whoami', { ...OWN, DEVTEAM_REPLY_FD: '3' }, ['ignore', 'pipe', 'pipe', 'pipe']),
  'bash-ok (an rm of a variable)': one(script, 'bash-ok', OWN, 'pipe', HOOK('rm -rf $D')),
  'bash-ok (ls)': one(script, 'bash-ok', OWN, 'pipe', HOOK('ls')),
});
// a checkout of its own, so the locations init() finds come from git as in a real one
const commitAll = () => { for (const a of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x']]) assert.equal(run('git', ['-C', KIT, ...a], { env: plain }).status, 0, `git ${a.join(' ')}`); };
const tar = run('git', ['-C', root, 'archive', sha], { encoding: 'buffer' });
assert.equal(run('tar', ['-x', '-f', '-', '-C', KIT], { input: tar.stdout }).status, 0, 'the source extracts');
commitAll();
const SRC = 'docs/devteam/scripts/devteam.mjs', CLI = 'docs/devteam/scripts/cli.mjs';
const before = cmds(SRC);
const made0 = one(SRC, 'init', { DEVTEAM_HUB_PORT: '4399' }, 'pipe');
assert.equal(made0.status, 0, `the source's init makes a project: ${made0.err}`);
commitAll();
const beforeProject = inProject(SRC);
const saved = path.join(tmp, 'project');
for (const f of PROJECT) fs.cpSync(path.join(KIT, f), path.join(saved, f), { recursive: true });
fs.rmSync(KIT, { recursive: true });
const made = run(process.execPath, [tool, '--at', sha, '--out', KIT, '--json'], { cwd: tmp });
let J = {};
try { J = JSON.parse(made.stdout); } catch { /* T2 names it */ }
let after = {}, afterProject = {};
if (made.status === 0) {
  commitAll();
  after = cmds(CLI);
  for (const f of PROJECT) fs.cpSync(path.join(saved, f), path.join(KIT, f), { recursive: true });
  commitAll();
  afterProject = inProject(CLI);
}
const lib = path.join(KIT, LIB);
const read = (f) => fs.readFileSync(path.join(KIT, f), 'utf8');
const modules = [];
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.mjs')) modules.push(path.relative(KIT, p).split(path.sep).join('/')); } };
if (fs.existsSync(lib)) walk(lib);
const site = (rule) => J.overlay?.applied?.find((a) => a.area === 'load-time' && a.kind === 'rule' && a.name === rule)?.sites ?? [];
// T6's --verify of the tree, once, here: T6 asserts its result (kit-1203, d-20261204-094838635)
return run(process.execPath, [tool, '--verify', '--at', sha, '--tree', KIT], { cwd: tmp });
};
const verified = SPLIT_TREE ? null : setup();

test('T6: --verify of the tree is clean: nothing changed but the sites the report lists', { skip: SPLIT_TREE && TOOL_ONLY }, () => {
  const v = verified;
  assert.equal(v.status, 0, v.stdout + v.stderr);
  assert.match(v.stdout, /accepted as changed by the overlay: .*\(head\)/);
});
