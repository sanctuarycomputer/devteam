// The load-time overlay on the kit's tree (split from split-load-time.test.mjs, kit-1203). T1-T7b generate
// the kit's tree at this checkout's HEAD (its base) once, with the real overlay, and check it: every module
// imported alone does nothing, the report lists every rewritten site, a parse finds no write to an import,
// and the tree's cli.mjs prints what the source's devteam.mjs prints, in the kit's own checkout (T7) and in a
// project (T7b). T8 finds SETTINGS_DEFAULTS kept as `export const` literal data in a module of its own in the
// tree, T12 that every lib module has 50 lines of room under the cap (kit-1842), and T9-T11 run
// kit-978's reader on it through merge in an instance the source's init made: a sync into the tree (T9), one
// tree to tree (T10), and one that moves an owner default, which it refuses (T11). T6, --verify of the same
// tree, is split-load-time.verify.test.mjs. CI runs it.
// In the split tree (package.json devteam.layout 2, kit-1776) the checkout is what ships: there is no source
// run, no split, no --count and no sync into the tree. T7 and T7b hold the tree's cli.mjs to fixed answers (also
// held at the source, so a literal main moved fails there); T3, T4, T5 and T8 keep their checks of the shipped
// modules; T2 (the split's report) and T9 (the sync into the tree) skip, retired by name, T9 covered by T10.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tool = path.join(root, 'test', 'split', 'split.mjs');
const SPLIT_TREE = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))?.devteam?.layout === 2; } catch { return false; } })();
const TOOL_ONLY = "the split tool's own check: it judges what the split writes or reports, and a split tree (package.json devteam.layout 2), like the package, has nothing left to split";
const RULES = path.join(root, 'test', 'split', 'overlay', 'load-time', 'rules.mjs');
const { checks, rules, LIB, NAMED, ENTRY_FILE, ACORN } = await import(pathToFileURL(RULES).href);
const { items } = await import(pathToFileURL(path.join(root, 'test', 'split', 'lib', 'js.mjs')).href);
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_)/.test(k)));
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', env, maxBuffer: 1 << 28, ...o });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'split-load-time-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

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
  // its check is in a module of its own, whose crash (a missing import) would let the cd through
  "bash-ok (the supervisor's cd into a worktree)": one(script, 'bash-ok', { ...OWN, DEVTEAM_ROLE: 'supervisor' }, 'pipe', HOOK('cd /repo/.worktrees/x')),
});
// a checkout of its own, so the locations init() finds come from git as in a real one; its branch named (master),
// so no git's default makes a main ref: validate's warning in T7b's literal depends on there being none (task-4 F1)
const commitAll = () => { for (const a of [['init', '-q', '-b', 'master'], ['add', '-A'], ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x']]) assert.equal(run('git', ['-C', KIT, ...a], { env: plain }).status, 0, `git ${a.join(' ')}`); };
const tar = run('git', ['-C', root, 'archive', sha], { encoding: 'buffer' });
assert.equal(run('tar', ['-x', '-f', '-', '-C', KIT], { input: tar.stdout }).status, 0, 'the source extracts');
commitAll();
const SRC = 'docs/devteam/scripts/devteam.mjs', CLI = 'docs/devteam/scripts/cli.mjs';
let before = null, beforeProject = null, made, J = {};
let after = {}, afterProject = {};
if (SPLIT_TREE) {
  // HEAD's extract is the tree: its cli.mjs, outside a project and in one its own init makes
  made = { status: 0, stdout: '', stderr: '' };
  after = cmds(CLI);
  const own = one(CLI, 'init', { DEVTEAM_HUB_PORT: '4399' }, 'pipe');
  assert.equal(own.status, 0, `the tree's init makes a project: ${own.err}`);
  commitAll();
  afterProject = inProject(CLI);
} else {
  before = cmds(SRC);
  const made0 = one(SRC, 'init', { DEVTEAM_HUB_PORT: '4399' }, 'pipe');
  assert.equal(made0.status, 0, `the source's init makes a project: ${made0.err}`);
  commitAll();
  beforeProject = inProject(SRC);
  const saved = path.join(tmp, 'project');
  for (const f of PROJECT) fs.cpSync(path.join(KIT, f), path.join(saved, f), { recursive: true });
  fs.rmSync(KIT, { recursive: true });
  made = run(process.execPath, [tool, '--at', sha, '--out', KIT, '--json'], { cwd: tmp });
  try { J = JSON.parse(made.stdout); } catch { /* T2 names it */ }
  if (made.status === 0) {
    commitAll();
    after = cmds(CLI);
    for (const f of PROJECT) fs.cpSync(path.join(saved, f), path.join(KIT, f), { recursive: true });
    commitAll();
    afterProject = inProject(CLI);
  }
}
const lib = path.join(KIT, LIB);
const read = (f) => fs.readFileSync(path.join(KIT, f), 'utf8');
const modules = [];
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.mjs')) modules.push(path.relative(KIT, p).split(path.sep).join('/')); } };
if (fs.existsSync(lib)) walk(lib);
const site = (rule) => J.overlay?.applied?.find((a) => a.area === 'load-time' && a.kind === 'rule' && a.name === rule)?.sites ?? [];
// --count at the base: the load-time statements, import.meta.url uses and let sites it finds
// --count prints a section per manifest (each opens `K1 count at <sha> (<source>: …`): this area's is devteam.mjs's
// (none in the tree: --count is the split tool's, and the tree has nothing to count)
const count = SPLIT_TREE ? '' : (run(process.execPath, [tool, '--count', '--at', sha], { cwd: tmp }).stdout.split(/^(?=K1 count at )/m).find((x) => /^K1 count at \S+ \(docs\/devteam\/scripts\/devteam\.mjs:/.test(x)) ?? '');

test('T1: in the tree, importing every lib module alone in a fresh node process prints nothing, writes no file, spawns nothing and never reads process.argv', async () => {
  const harness = path.join(tmp, 'alone.mjs');
  fs.writeFileSync(harness, ALONE);
  const cwd = path.join(tmp, 'alone-cwd'), home = path.join(tmp, 'alone-home');
  fs.mkdirSync(cwd); fs.mkdirSync(home);
  assert.ok(modules.length > 40, `the tree has its modules (${modules.length})`);
  const bad = [], checked = [];
  // each module in a fresh node process, four at a time (kit-1203): its stdout, stderr, exit and the report on fd 3
  // At 60 s (spawnSync's timeout before) the child is killed and its pipes closed, so a process the module
  // started that holds them can't hold T1; a child that can't be spawned is named too (kit-1203 task-3 F1).
  const alone = (m) => new Promise((resolve) => {
    const got = { stdout: '', stderr: '', report: '' };
    let kill = null, done = false;
    const finish = (status, why) => { if (done) return; done = true; clearTimeout(kill); resolve({ ...got, status, why }); };
    const c = spawn(process.execPath, [harness, path.join(KIT, m)], { cwd, env: { PATH: process.env.PATH, HOME: home }, stdio: ['ignore', 'pipe', 'pipe', 'pipe'] });
    c.stdout?.on('data', (d) => { got.stdout += d; });
    c.stderr?.on('data', (d) => { got.stderr += d; });
    c.stdio[3]?.on('data', (d) => { got.report += d; });
    kill = setTimeout(() => { c.kill('SIGKILL'); for (const s of c.stdio) s?.destroy(); finish(null, 'still running at 60 s'); }, 60000);
    c.on('error', (e) => finish(null, `could not run: ${e.message}`));
    c.on('close', (status) => finish(status));
  });
  const queue = [...modules];
  const worker = async () => { for (let m = queue.shift(); m !== undefined; m = queue.shift()) {
    const r = await alone(m);
    const report = r.report.trim();
    let x = null;
    try { x = JSON.parse(report); } catch { /* named below */ }
    const what = [...(x?.seen ?? ['no report']), ...(x?.error ? [`threw: ${x.error}`] : []), ...(r.stdout ? [`stdout: ${r.stdout.slice(0, 120)}`] : []), ...(r.stderr ? [`stderr: ${r.stderr.slice(0, 200)}`] : []), ...(r.status ? [`exit ${r.status}`] : []), ...(r.why ? [r.why] : [])];
    if (what.length) bad.push(`${m}: ${[...new Set(what)].join('; ')}`);
    checked.push(m);
  } };
  await Promise.all([1, 2, 3, 4].map(worker));
  assert.equal(checked.length, modules.length, 'every module was imported alone and checked');
  assert.deepEqual(bad.sort(), []);
  assert.deepEqual([...fs.readdirSync(cwd), ...fs.readdirSync(home)], [], 'nothing written in the cwd or HOME');
});

test("T2: the tree is written with the load-time area applied, nothing stale, and its checks refuse nothing in it", { skip: SPLIT_TREE && TOOL_ONLY }, () => {
  assert.equal(made.status, 0, made.stderr);
  assert.deepEqual(J.stale, []);
  assert.deepEqual((J.overlay?.applied ?? []).filter((a) => a.area === 'load-time').map((a) => `${a.kind} ${a.name}`), ['rule entry', 'rule guard', 'rule init', 'rule dispatch', 'rule setters', 'rule restart-check', 'check load-time', 'check shared-state', 'file docs/devteam/scripts/cli.mjs']);
});

test('T3: the report lists each load-time statement --count finds moved into init() in lib/state.mjs, and the dispatch into dispatch()', () => {
  const state = read(`${LIB}/state.mjs`);
  const init = state.slice(state.indexOf('export async function init() {'));
  assert.ok(init.length > 20, 'state has init()');
  // in the tree, the shipped modules alone (below): no --count, no report
  if (!SPLIT_TREE) {
  // --count quotes each statement's first 80 characters, its template quotes as '
  const norm = (x) => x.replace(/[`'"]/g, "'");
  const stmts = [...count.matchAll(/^- ([\w/-]+): `(.*)`$/gm)].map(([, m, l]) => ({ m, l }));
  assert.ok(stmts.length >= 15, `--count lists the load-time statements (${stmts.length})`);
  const sites = site('init').join('\n');
  // each statement's own item in the source: the declaration above it, or its module's head
  const src = run('git', ['-C', root, 'show', `${sha}:docs/devteam/scripts/devteam.mjs`]).stdout;
  const S = items(src);
  const itemOf = (l) => S.statements.find((s) => norm(S.lines[s.line - 1]).startsWith(norm(l.slice(0, 40))))?.item;
  const dispatch = read(`${LIB}/dispatch.mjs`).split('export function dispatch() {')[1] ?? '';
  const left = [];
  // the Node check and the re-exec guard go to the entry, files/cli.mjs (kit-892's guard rule), not init()
  const toEntry = new Map([[norm("if (Number(process.versions.node.split('.')[0]) < 18) {"), 'the Node check'], ['{', 'the re-exec guard']]);
  for (const { m, l } of stmts) {
    const want = norm(l.slice(0, 40));
    if (m === 'base' && toEntry.has(norm(l))) { if (!site('guard').includes(`${LIB}/base.mjs (head) ${toEntry.get(norm(l))} -> the entry (files/cli.mjs)`)) left.push(`${m}: ${l} (not listed as moved to the entry)`); continue; }
    if (m === 'dispatch') { if (!norm(dispatch).includes(want)) left.push(`${m}: ${l} (not in dispatch())`); continue; }
    // an assignment to another module's let reads through its setter there (T5)
    const set = want.replace(/^([\w$]+) = /, (x, n) => `set${n[0].toUpperCase()}${n.slice(1)}((`);
    if (!norm(init).includes(want) && !norm(init).includes(set)) left.push(`${m}: ${l} (not in init())`);
    const it = itemOf(l);
    const own = [`${LIB}/${m}.mjs (head) its statements -> init()`, ...(it?.kind === 'decl' ? [`${LIB}/${m}.mjs ${it.names[0]} a statement after it -> init()`] : []), ...(it?.kind === 'mark' ? [`${LIB}/${m}.mjs marker ${it.names[0]} its statements -> init()`] : [])];
    if (!it) left.push(`${m}: ${l} (not found in the source)`);
    else if (!own.some((x) => sites.includes(x))) left.push(`${m}: ${l} (no site for its item: ${own.join(' | ')})`);
  }
  assert.deepEqual(left, []);
  }
  // every value the design names: a let of state's, assigned at the start of a line of init(), listed
  assert.equal(NAMED.length, 17);
  for (const n of NAMED) {
    assert.match(state, new RegExp(`^export let (?:[\\w$]+, )*${n}[,;]`, 'm'), `${n} is a let in state`);
    assert.match(init, new RegExp(`^\\(?(?:\\{ )?(?:[\\w$]+, )*${n}\\b[^\\n=]*=(?!=)`, 'm'), `init assigns ${n}`);
    if (!SPLIT_TREE) assert.match(site('init').join('\n'), new RegExp(`${LIB}/state\\.mjs [\\w$]+ from \\S+: export let (?:[\\w$]+, )*${n}[,]? `), `the report lists ${n}`);
  }
  if (!SPLIT_TREE) assert.match(site('dispatch').join('\n'), /dispatch\.mjs marker dispatch start/);
  assert.match(read(`${LIB}/dispatch.mjs`), /^export function dispatch\(\) \{$/m, 'dispatch.mjs has dispatch()');
  assert.match(read('docs/devteam/scripts/cli.mjs'), /\nawait init\(\);\ndispatch\(\);\n$/);
});

test('T4: the report lists every fileURLToPath(import.meta.url), counted at its base, replaced by ENTRY; import.meta.url appears under lib/ only in state and settings', () => {
  // --count and the report at the source only; in the tree, the shipped modules alone (below)
  if (!SPLIT_TREE) {
    const [, uses, cli] = count.match(/^import\.meta\.url: (\d+) uses; meaning the CLI: (\d+)/m) ?? [];
    assert.ok(Number(cli) > 0, '--count finds the CLI uses');
    const listed = site('entry').reduce((n, s) => n + Number(s.match(/ (\d+) uses? /)?.[1] ?? 0), 0);
    assert.equal(listed, Number(uses), `the entry rule lists ${uses} uses (${cli} meaning the CLI)`);
  }
  const where = modules.filter((m) => /import\.meta\.url/.test(read(m))).map((m) => m.slice(LIB.length + 1));
  assert.deepEqual(where.filter((m) => !['state.mjs', 'settings.mjs'].includes(m)), []);
  assert.deepEqual(modules.filter((m) => /fileURLToPath\(import\.meta\.url\)/.test(read(m))), []);
});

test("T5: the report lists a setter at each write to another module's let, counted at its base, and a parse of the tree finds no write to an import left", () => {
  // --count's lets written from another module, each with its sites: the rule lists at least as many writes of it
  // (its list also holds lets written only from another banner section of their own module)
  // --count and the report at the source only; in the tree, the parse of the shipped modules alone (below)
  if (!SPLIT_TREE) {
  const [, lets, at] = count.match(/^Lets: \d+ top-level; assigned from another module: (\d+) at (\d+) sites/m) ?? [];
  const want = [...count.matchAll(/^- ([\w$]+) \(([\w/-]+)\): (\d+) sites, from (.*)$/gm)].filter(([, , o, , from]) => from.split(', ').some((x) => x !== o)).map(([, n, , k]) => [n, Number(k)]);
  assert.equal(want.length, Number(lets), `--count lists its ${lets} lets`);
  const sites = site('setters');
  const listed = new Map();
  for (const s of sites) for (const [, n, k] of (s.match(/-> setter \(([^;]*);/)?.[1] ?? '').matchAll(/([\w$]+)(?: x(\d+))?/g)) listed.set(n, (listed.get(n) ?? 0) + Number(k ?? 1));
  assert.deepEqual(want.filter(([n]) => !listed.get(n)).map(([n]) => n), [], 'each has a write listed');
  const total = want.reduce((x, [n]) => x + listed.get(n), 0);
  assert.ok(total >= Number(at), `the rule lists ${total} writes of them, at least the ${at} --count finds`);
  const setters = sites.filter((s) => / the setter of /.test(s)).map((s) => s.match(/the setter of ([\w$]+)/)[1]);
  assert.deepEqual(want.map(([n]) => n).filter((n) => !setters.includes(n)), [], 'each has its setter');
  }
  // independent of the rule: acorn (node's own copy) parses each module and the entry, resolves every name written
  // to its scope, and names each one that is an import
  const scanner = path.join(tmp, 'written.cjs');
  fs.writeFileSync(scanner, WRITTEN);
  const r = run(process.execPath, ['--expose-internals', scanner, ...[...modules, CLI].map((m) => path.join(KIT, m))]);
  assert.equal(r.status, 0, r.stderr);
  const found = JSON.parse(r.stdout);
  assert.ok(found.parsed === modules.length + 1 && modules.length > 40, `it parsed every module and the entry (${found.parsed})`);
  assert.deepEqual(found.writes.map((w) => w.replace(`${KIT}/`, '')), []);
});

// The answers main's cli.mjs gives (kit-1776, recorded from main d8b54cf6), held in the tree and at the source:
// outside a project and in one init made (its git has no main ref, so validate warns that main's settings can't be
// read). <KIT> is the extract's folder.
const NO_SETTINGS = () => `devteam: no docs/devteam/project/settings.md here (${KIT}): run init to adopt devteam in this repo, or run home's kit with DEVTEAM_HOME=<home>\n`;
const HELP_FIRST = 'devteam <command>   (positionals before flags; flags take the words after them)';
const NO_MAIN = "warning: main's settings can't be read here (no main ref (origin/main, main) resolves here): no production mark holds and salience is at the kit's defaults until they can be";
const VALIDATED = '0 ticket(s), 0 feature(s), 0 error(s), 1 warning(s)';
const WHOAMI = () => ['DEVTEAM_TICKET=', 'DEVTEAM_FEATURE=', 'DEVTEAM_ROLE=supervisor', `DEVTEAM_RUN=${KIT}/docs/devteam/run`, 'DEVTEAM_SUPERVISOR=', `# writer=supervisor home=${KIT} repo=${KIT} main_checkout=${KIT} project=${KIT}/docs/devteam/project tmux_session=`];

// In the split tree there is no source devteam.mjs to compare with: T7 and T7b hold cli.mjs to main's answers alone.
test("T7: in the tree, cli.mjs whoami, help and validate (scratch HOME, hub port 4399, every other DEVTEAM_* unset, the kit's own git checkout) print what the source's devteam.mjs prints", () => {
  // at the source, what the split tree's cli.mjs prints is what the single file's devteam.mjs prints
  if (!SPLIT_TREE) for (const c of CMDS) assert.deepEqual(after[c], before[c], c);
  // and main's answers, as literals: outside a project whoami and validate refuse, naming the folder
  for (const c of ['whoami', 'validate']) assert.deepEqual([after[c]?.status, after[c]?.out, after[c]?.err], [1, '', NO_SETTINGS()], `${c} outside a project`);
  assert.deepEqual([after.help?.status, after.help?.out.split('\n')[0], after.help?.err], [0, HELP_FIRST, ''], 'help');
});

test("T7b: in a project the source's init made, cli.mjs whoami, help, validate and status, whoami as an owner action, and bash-ok on a hook's stdin, print and reply what the source's devteam.mjs does", () => {
  // at the source, the split tree's answers are the single file's
  if (!SPLIT_TREE) for (const c of Object.keys(beforeProject)) assert.deepEqual(afterProject[c], beforeProject[c], c);
  // and main's answers, as literals, from the tree's cli.mjs
  const P = afterProject;
  for (const c of ['whoami', 'validate', 'status']) assert.equal(P[c]?.status, 0, `${c} runs in the project: ${P[c]?.err}`);
  const lines = (P.whoami?.out ?? '').split('\n');
  const want = WHOAMI();
  assert.deepEqual(lines.slice(0, 5), want.slice(0, 5), "whoami's lines");
  assert.ok(lines[5]?.startsWith(want[5]) && /^devteam-[\w-]+$/.test(lines[5].slice(want[5].length)) && lines.length === 7 && lines[6] === '', `whoami's last line: ${lines.slice(5).join('|')}`);
  assert.deepEqual([P.validate?.out, P.validate?.err], [`${NO_MAIN}\n${VALIDATED}\n`, `devteam: ${NO_MAIN}\n`], "validate's summary");
  assert.equal(P['whoami (owner action)']?.out, P.whoami.out, 'whoami as an owner action prints the same');
  assert.equal(P['whoami (owner action)']?.fd3, `${JSON.stringify({ out: P.whoami.out })}\n`, 'the reply pipe carries what whoami printed');
  assert.match(P['bash-ok (an rm of a variable)']?.out ?? '', /"permissionDecision":"deny"/, 'bash-ok denies an rm of a variable');
  assert.deepEqual([P['bash-ok (ls)']?.out, P['bash-ok (ls)']?.status], ['', 0], 'bash-ok passes ls');
  assert.match(P["bash-ok (the supervisor's cd into a worktree)"]?.out ?? '', /"permissionDecision":"deny"/, "bash-ok denies the supervisor's cd into a worktree");
  // the compile cache's own folders and Node's entries in them (kit-1754), and nothing else
  const KEPT = /^\.cache(\/devteam(\/compile(\/[0-9a-f]{16}(\/v\d+\.\d+\.\d+[\w.-]*(\/[0-9a-f]{8})?)?)?)?)?$/;
  // and the joined start's cache (kit-1960): the folder, its joined files and its kits' notes
  const ONE = /^\.cache\/devteam\/one(\/([0-9a-f]{64}\.mjs|kit-[0-9a-f]{16}))?$/;
  const others = () => fs.readdirSync(HOME, { recursive: true }).filter((p) => !KEPT.test(p) && !ONE.test(p));
  assert.deepEqual(others(), [], 'nothing written in HOME but the compile cache');
  fs.writeFileSync(path.join(HOME, 'stray'), '');
  assert.deepEqual(others(), ['stray'], 'another file in HOME is seen');
  fs.rmSync(path.join(HOME, 'stray'));
  fs.mkdirSync(path.join(HOME, '.cache', 'other'), { recursive: true });
  assert.deepEqual(others(), ['.cache/other'], 'and another folder under ~/.cache');
  fs.rmdirSync(path.join(HOME, '.cache', 'other'));
});

// ---- kit-978's reader over the tree (kit-1123): SETTINGS_DEFAULTS stays literal `export const` data ----
// every .mjs of the tree's scripts folder, the launcher and the entry included
const scriptFiles = [];
const walkAll = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = path.join(d, e.name); if (e.isDirectory()) walkAll(p); else if (e.name.endsWith('.mjs')) scriptFiles.push(path.relative(KIT, p).split(path.sep).join('/')); } };
if (fs.existsSync(path.join(KIT, 'docs/devteam/scripts'))) walkAll(path.join(KIT, 'docs/devteam/scripts'));
// a declaration's text, from its `const` to the `};` that closes it at the start of a line
const literalOf = (text) => { const a = text.search(/^(?:export )?const SETTINGS_DEFAULTS = \{$/m); const b = a < 0 ? -1 : text.indexOf('\n};\n', a); return b < 0 ? null : text.slice(text.indexOf('const ', a), b + 3); };

test("T8: in the tree, exactly one scripts/**/*.mjs declares SETTINGS_DEFAULTS, as export const holding the source's literal, and no module makes it a let init assigns", () => {
  const holders = scriptFiles.filter((f) => /^(?:export )?const SETTINGS_DEFAULTS = /m.test(read(f)));
  assert.deepEqual(holders.length, 1, `one module declares it: ${holders.join(', ') || 'none'}`);
  assert.match(read(holders[0]), /^export const SETTINGS_DEFAULTS = \{$/m, 'as export const');
  const asLet = scriptFiles.filter((f) => /^export let (?:[\w$]+, )*SETTINGS_DEFAULTS[,;]|^\s*SETTINGS_DEFAULTS = /m.test(read(f)));
  assert.deepEqual(asLet, [], 'no let of it, and nothing assigns it');
  // the literal's shape: a const whose object closes at the start of a line
  assert.ok(literalOf(read(holders[0])), 'the holder declares it as one literal');
  // the single file's literal, byte for byte, at the source only (in the tree devteam.mjs is the launcher)
  if (!SPLIT_TREE) {
    const src = run('git', ['-C', root, 'show', `${sha}:docs/devteam/scripts/devteam.mjs`]).stdout;
    assert.ok(literalOf(src), "the source declares it");
    assert.equal(literalOf(read(holders[0])), literalOf(src), "the source's literal, byte for byte");
  }
  // in a module of its own (kit-1842) with the literal it reads, importing nothing: evaluated before every reader
  assert.equal(holders[0], `${LIB}/settings-defaults.mjs`);
  assert.match(read(holders[0]), /^\/\* imports start \*\/\n\/\* imports end \*\/\n/, 'it imports nothing');
  if (!SPLIT_TREE) assert.ok(site('init').includes(`${holders[0]} KIT_UPSTREAM from ${LIB}/state.mjs, unchanged: a literal SETTINGS_DEFAULTS reads`), 'the report lists the literal that came with it');
});

// kit-1842: a module near the cap is seen here before a ticket that adds to it fails the split
const ROOM = 50;
test(`T12: every lib module of the tree has at least ${ROOM} lines of room under the manifest's cap`, () => {
  const { cap } = JSON.parse(fs.readFileSync(path.join(root, 'test', 'split', 'manifest.json'), 'utf8'));
  assert.ok(Number.isInteger(cap) && modules.length > 40, `the cap (${cap}) and the modules (${modules.length}) are read`);
  const tight = modules.map((m) => [m, read(m).split('\n').length - 1]).filter(([, n]) => cap - n < ROOM)
    .map(([m, n]) => `${m} is ${n} lines, ${cap - n} under the cap of ${cap}: give it a cut in test/split/manifest.json`);
  assert.deepEqual(tight, []);
});

// An instance on the source (R-1: the single file), its kit synced into the tree, then the tree synced to a tree
// with one script changed (in the split tree the instance starts on the tree, HEAD's own, and there is no sync into it): each sync is a chore PR merged --dry-run with a gate-change answer, as a kit change
// needs, and neither is refused as unreadable or as a change to owner settings (governance-edit).
const INST = path.join(tmp, 'instance');
const IHOME = path.join(tmp, 'instance-home');
const ienv = { PATH: process.env.PATH, HOME: IHOME, DEVTEAM_HUB_PORT: '4399' };
const ig = (args) => { const r = run('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: INST, env: ienv }); assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
const idt = (args, role = { DEVTEAM_ROLE: 'supervisor' }) => { const r = spawnSync(process.execPath, [path.join(INST, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: INST, env: { ...ienv, ...role }, encoding: 'utf8', timeout: 120000 }); return { status: r.status, out: (r.stdout ?? '').trim(), text: `${r.stdout}\n${r.stderr}` }; };
const kitOwn = (rel) => !/^(project|run)([\\/]|$)/.test(rel);
// a chore branch off main with this edit, pushed, and its PR body where merge reads it (forge "git")
const chore = (slug, edit) => {
  ig(['checkout', '-q', '-b', `chore-${slug}`, 'main']);
  edit();
  ig(['add', '-A']);
  ig(['commit', '-qm', slug]);
  ig(['push', '-q', 'origin', `chore-${slug}`]);
  ig(['checkout', '-q', 'main']);
  fs.mkdirSync(path.join(INST, 'docs/devteam/run/pr'), { recursive: true });
  fs.writeFileSync(path.join(INST, `docs/devteam/run/pr/chore-${slug}.md`), `# chore-${slug}: a kit sync\n\n## One-way doors\n\nNone.\n`);
};
let asked = 0;
const gateChange = () => {
  const q = idt(['ask', '--question', `Take the kit? (${++asked})`, '--recommendation', 'yes', '--class', 'gate-change', '--reasons', 'owner-only']);
  assert.equal(q.status, 0, q.text);
  const id = q.out;
  const a = idt(['answer', id, 'yes'], {});
  assert.equal(a.status, 0, a.text);
  return id;
};
// The setup never throws at the top level (a throw there would end the file before ALONE and WRITTEN, below, are
// set): what fails is kept, and T9 and T10 name it. In the split tree "the source" below is HEAD's tree itself.
const syncs = {};
if (made.status === 0) try {
  fs.mkdirSync(INST); fs.mkdirSync(IHOME);
  const src = run('git', ['-C', root, 'archive', sha, 'docs/devteam'], { encoding: 'buffer' });
  assert.equal(run('tar', ['-x', '-f', '-', '-C', INST], { input: src.stdout }).status, 0, 'the source kit extracts');
  ig(['init', '-q', '-b', 'main']);
  const made1 = idt(['init', '--name', 'instance'], {});
  assert.equal(made1.status, 0, `the source's init makes the instance: ${made1.text}`);
  const sf = path.join(INST, 'docs/devteam/project/settings.md');
  // forge "git", and alpha left unset, so its default is what the instance runs (T11 moves it)
  const st = fs.readFileSync(sf, 'utf8');
  const m = st.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const j = JSON.parse(m[1]);
  j.forge = 'git';
  delete j.alpha;
  fs.writeFileSync(sf, st.replace(m[1], () => JSON.stringify(j, null, 2)));
  assert.ok(run('git', ['init', '-q', '--bare', '-b', 'main', path.join(tmp, 'instance-origin.git')], { env: ienv }).status === 0, 'its origin');
  ig(['remote', 'add', 'origin', path.join(tmp, 'instance-origin.git')]);
  ig(['add', '-A']);
  ig(['commit', '-qm', 'the instance on the single file']);
  ig(['push', '-q', 'origin', 'main']);
  // R: every kit file of the source gone, every kit file of the tree in (not in the tree: the instance is on it)
  if (!SPLIT_TREE) {
  chore('sync-tree', () => {
    for (const e of fs.readdirSync(path.join(INST, 'docs/devteam'))) if (kitOwn(e)) fs.rmSync(path.join(INST, 'docs/devteam', e), { recursive: true });
    const from = path.join(KIT, 'docs/devteam');
    for (const e of fs.readdirSync(from)) if (kitOwn(e)) fs.cpSync(path.join(from, e), path.join(INST, 'docs/devteam', e), { recursive: true });
    // and names the release it adopts, as a sync does: one answer covers a kit adoption's files (kit-1534)
    const sf2 = path.join(INST, 'docs/devteam/project/settings.md');
    const st2 = fs.readFileSync(sf2, 'utf8');
    const m2 = st2.match(/```json devteam\s*\n([\s\S]*?)\n```/);
    fs.writeFileSync(sf2, st2.replace(m2[1], () => JSON.stringify({ ...JSON.parse(m2[1]), upstream_base: 'v9.9.9' }, null, 2)));
  });
  syncs.intoTree = idt(['merge', '--chore', 'sync-tree', '--dry-run', '--approved', gateChange()]);
  // as if it landed: main is the tree, and the tree's kit runs (its devteam.mjs, the launcher)
  ig(['merge', '-q', '--ff-only', 'chore-sync-tree']);
  ig(['push', '-q', 'origin', 'main']);
  }
  chore('tree-bump', () => fs.appendFileSync(path.join(INST, 'docs/devteam/scripts/lib/settings.mjs'), '\n// a later release\n'));
  syncs.treeToTree = idt(['merge', '--chore', 'tree-bump', '--dry-run', '--approved', gateChange()]);
  // the positive control: a tree whose kept const moves an owner default the instance leaves unset
  chore('tree-alpha', () => {
    // the one script holding the default, however the tree declares it (so T11 is red on its own assert at a let)
    const fs1 = scriptFiles.filter((x) => read(x).includes('\n  alpha: true,\n'));
    if (fs1.length !== 1) throw new Error(`one script holds alpha: true, not ${fs1.length}`);
    const text = fs.readFileSync(path.join(INST, fs1[0]), 'utf8');
    fs.writeFileSync(path.join(INST, fs1[0]), text.replace('\n  alpha: true,\n', '\n  alpha: false,\n'));
  });
  syncs.movesAlpha = idt(['merge', '--chore', 'tree-alpha', '--dry-run', '--approved', gateChange()]);
} catch (e) { syncs.error = String(e?.message ?? e); }

// a sync merged: exit 0, and nothing in what merge said is about owner settings or a side it can't read
const notGovernance = (k) => {
  const r = syncs[k];
  assert.ok(r, `${k} ran${syncs.error ? ` (the setup failed: ${syncs.error})` : ''}`);
  assert.doesNotMatch(r.text, /does not read at the (base|head) as literal data|changes owner settings|governance-edit/, k);
  assert.equal(r.status, 0, `${k}: ${r.text}`);
};

test("T9: kit-978's reader in the single file (R-1) reads it and the tree as literal data and finds no owner-settings change: the sync into the tree is not refused for governance-edit", { skip: SPLIT_TREE && "a split tree's instance is already on the tree, so there is no sync into it; T10 runs the reader on the shipped SETTINGS_DEFAULTS at both ends of a tree-to-tree sync" }, () => notGovernance('intoTree'));

test("T10: once main is the tree, a tree-to-tree sync is read the same way and not refused for governance-edit", () => notGovernance('treeToTree'));

test("T11: the reader compares the tree's defaults: a tree-to-tree sync that moves an owner default settings.md leaves unset is refused, naming it", () => {
  const r = syncs.movesAlpha;
  assert.ok(r, `movesAlpha ran${syncs.error ? ` (the setup failed: ${syncs.error})` : ''}`);
  assert.match(r.text, /alpha's default changes from true to false, and settings\.md leaves it unset/);
  assert.doesNotMatch(r.text, /does not read at the (base|head) as literal data/);
  assert.notEqual(r.status, 0, r.text);
});

// Every write to an imported binding in the modules named, by a real parse (acorn, inside node: run
// with --expose-internals). Prints { parsed, writes: ['<file>:<line> <name> (<how>)'] }.
const WRITTEN = String.raw`const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const fs = require('node:fs');
const FN = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const kids = (n) => Object.entries(n).filter(([k]) => !['type', 'start', 'end', 'loc'].includes(k)).flatMap(([, v]) => (Array.isArray(v) ? v : [v])).filter((c) => c && typeof c.type === 'string');
const ids = (p, acc = []) => {
  if (!p) return acc;
  if (p.type === 'Identifier') acc.push(p.name);
  else if (p.type === 'ObjectPattern') for (const q of p.properties) ids(q.type === 'RestElement' ? q.argument : q.value, acc);
  else if (p.type === 'ArrayPattern') for (const q of p.elements) ids(q, acc);
  else if (p.type === 'AssignmentPattern') ids(p.left, acc);
  else if (p.type === 'RestElement') ids(p.argument, acc);
  return acc;
};
const vars = (n, acc = []) => { if (n.type === 'VariableDeclaration' && n.kind === 'var') for (const d of n.declarations) ids(d.id, acc); for (const c of kids(n)) if (!FN.has(c.type) && c.type !== 'StaticBlock') vars(c, acc); return acc; };
const lexical = (stmts) => stmts.flatMap((s) => {
  const d = (s.type === 'ExportNamedDeclaration' || s.type === 'ExportDefaultDeclaration') && s.declaration ? s.declaration : s;
  if (s.type === 'ImportDeclaration') return s.specifiers.map((x) => [x.local.name, 'import']);
  if (d.type === 'VariableDeclaration' && d.kind !== 'var') return d.declarations.flatMap((x) => ids(x.id)).map((x) => [x, 'local']);
  if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) return [[d.id.name, 'local']];
  return [];
});
const local = (names) => names.map((x) => [x, 'local']);
const out = [];
let parsed = 0;
for (const file of process.argv.slice(2)) {
  let ast;
  try { ast = acorn.parse(fs.readFileSync(file, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module', locations: true }); } catch (e) { out.push(file + ': does not parse: ' + e.message); continue; }
  parsed++;
  const find = (sc, x) => { for (let s = sc; s; s = s.up) if (s.names.has(x)) return s.names.get(x); return null; };
  const wrote = (x, n, sc, how) => { if (find(sc, x) === 'import') out.push(file + ':' + n.loc.start.line + ' ' + x + ' (' + how + ')'); };
  const walk = (n, sc) => {
    const open = (pairs) => ({ names: new Map(pairs), up: sc });
    if (FN.has(n.type)) {
      const body = n.body.type === 'BlockStatement' ? n.body.body : [];
      const params = open([...(n.type === 'FunctionExpression' && n.id ? [[n.id.name, 'local']] : []), ...local(n.params.flatMap((p) => ids(p))), ['arguments', 'local']]);
      const inner = { names: new Map([...local(vars(n.body)), ...lexical(body)]), up: params };
      for (const p of n.params) walk(p, params);
      if (n.body.type === 'BlockStatement') for (const s of body) walk(s, inner); else walk(n.body, inner);
      return;
    }
    let inner = sc;
    if (n.type === 'Program') inner = open([...local(vars(n)), ...lexical(n.body)]);
    else if (n.type === 'BlockStatement') inner = open(lexical(n.body));
    else if (n.type === 'StaticBlock') inner = open([...local(n.body.flatMap((x) => vars(x))), ...lexical(n.body)]);
    else if (n.type === 'SwitchStatement') inner = open(lexical(n.cases.flatMap((c) => c.consequent)));
    else if (n.type === 'CatchClause') inner = open(local(ids(n.param)));
    else if (n.type === 'ClassExpression' && n.id) inner = open([[n.id.name, 'local']]);
    else if (/^For(In|Of)?Statement$/.test(n.type)) { const d = n.init ?? n.left; if (d && d.type === 'VariableDeclaration' && d.kind !== 'var') inner = open(local(d.declarations.flatMap((x) => ids(x.id)))); }
    if (n.type === 'AssignmentExpression') for (const x of ids(n.left)) wrote(x, n, inner, n.operator);
    if (n.type === 'UpdateExpression' && n.argument.type === 'Identifier') wrote(n.argument.name, n, inner, n.operator);
    if ((n.type === 'ForInStatement' || n.type === 'ForOfStatement') && n.left.type !== 'VariableDeclaration') for (const x of ids(n.left)) wrote(x, n, inner, 'for');
    for (const c of kids(n)) walk(c, inner);
  };
  walk(ast, null);
}
process.stdout.write(JSON.stringify({ parsed, writes: out }));
`;

// Imports one module alone, recording what it does while it loads; reports on fd 3.
const ALONE = `import cp from 'node:child_process';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { pathToFileURL } from 'node:url';
const file = process.argv[2];
const seen = [];
const note = (what) => { if (!seen.includes(what)) seen.push(what); };
const argv = process.argv;
Object.defineProperty(process, 'argv', { configurable: true, get() { note('read process.argv'); return argv; } });
for (const k of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) { const f = cp[k]; cp[k] = function (...a) { note('spawned: child_process.' + k); return f.apply(this, a); }; }
for (const k of ['writeFileSync', 'appendFileSync', 'mkdirSync', 'rmSync', 'unlinkSync', 'renameSync', 'copyFileSync', 'createWriteStream', 'writeFile', 'appendFile', 'mkdir', 'symlinkSync', 'truncateSync', 'mkdtempSync', 'rmdirSync', 'cpSync']) { const f = fs[k]; fs[k] = function (...a) { note('wrote: fs.' + k); return f.apply(this, a); }; }
const open = fs.openSync;
fs.openSync = function (p, flags = 'r', ...a) { if (!/^rs?\\+?$/.test(String(flags)) || String(flags).includes('+')) note('wrote: fs.openSync ' + flags); return open.call(this, p, flags, ...a); };
syncBuiltinESMExports();
for (const s of [process.stdout, process.stderr]) { const w = s.write.bind(s); s.write = (c, ...a) => { note('printed: ' + JSON.stringify(String(c).slice(0, 80))); return w(c, ...a); }; }
let error = null;
try { await import(pathToFileURL(file).href); } catch (e) { error = String(e && e.stack || e).split('\\n').slice(0, 2).join(' | '); }
fs.writeSync(3, JSON.stringify({ seen, error }) + '\\n');
`;
