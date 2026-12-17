#!/usr/bin/env node
// The CLI's entry (cutover-tree@1; written by test/split/overlay/load-time/files/, kit-892). In order: the Node
// check, the re-exec guard, then the modules (imported only now, so a worktree whose modules can't load still
// reaches main's kit), init() and the dispatch. Only node: built-ins above the imports.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import module from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Projects pin their own Node (asdf, nvm), and the dashboard reruns this file with that Node, so
// say plainly when it is too old instead of failing mid-command. Use nothing newer than Node 18.
if (Number(process.versions.node.split('.')[0]) < 18) {
  process.stderr.write(`devteam: needs Node 18 or newer; this is ${process.version} (check the project's .tool-versions, .nvmrc or .node-version)\n`);
  process.exit(1);
}

const self = fileURLToPath(import.meta.url);
// The launcher's marker (kit-package@1, F11-1): the cli.mjs it started. The guard honours main's install by its
// real path alone (d-20261201-132658439), so the marker only says a launcher ran; dropped here, so nothing this
// process starts (a session in a worktree) inherits it.
delete process.env.DEVTEAM_LAUNCHED;
// Set by a guard that re-ran this kit: on a load error, create this file and exit 87, and that guard runs it
// once more (a pull can catch main's modules half-written). The guard needs both, its child's own exit 87 and
// the file: under a main that doesn't delete the variable (today's single file), a process it starts inherits
// it, and that one's load error alone must not re-run a command that finished.
const loadRetry = process.env.DEVTEAM_LOAD_RETRY;
const LOAD_FAILED = 87; // used by nothing else in the kit (75 is the setup-slot wait's)
delete process.env.DEVTEAM_LOAD_RETRY;

// The *.mjs files under dir, recursively, by relative path (no dot folders, no node_modules).
const scriptFiles = (dir, rel = '') => {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) { if (!e.name.startsWith('.') && e.name !== 'node_modules') out.push(...scriptFiles(dir, r)); }
    else if (e.name.endsWith('.mjs')) out.push(r);
  }
  return out.sort();
};
// Whether two scripts folders hold the same entry, shim and modules, byte for byte. Anything unreadable on
// either side is a difference: the guard fails closed, toward main's kit.
const sameScripts = (a, b) => {
  try {
    const fa = scriptFiles(a), fb = scriptFiles(b);
    if (fa.join('\n') !== fb.join('\n')) return false;
    return fa.every((f) => fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(b, f))));
  } catch { return false; }
};

// A worktree's branch carries the kit as it was when the branch forked, but every session writes the
// one live log and answers to the rules on main, so in a project the main checkout's kit runs: a
// worker on an old branch otherwise gets old commands (an "unknown command" for one the docs name)
// and folds the log by old rules. Only where the main checkout holds a project (not the kit's own
// repo, whose worktrees are where the kit is changed); DEVTEAM_OWN_KIT=1 runs this copy anyway.
// Main's kit is its docs/devteam/scripts/devteam.mjs (today's single file, or the launcher), never its
// cli.mjs and never this copy: it runs when main pins a package (docs/devteam/package.json) or when any
// .mjs under scripts/ differs from main's.
function guard() {
  let common = null;
  let top = null;
  // asked of the script's own folder, never of the caller's repo: git sets GIT_DIR for a hook and for
  // rebase --exec, and with it would take the script's folder for a checkout's top level
  const scriptGit = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE'].includes(k)));
  try { [common, top] = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir', '--show-toplevel'], { cwd: path.dirname(self), env: scriptGit, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n'); } catch {}
  // A kit copied into a folder inside another checkout with no repo of its own (a fixture made
  // without git init) would take that checkout's git, and so its kit, home and live log: a kit in a
  // repo runs only as that checkout's own docs/devteam. (A kit in no repo, as a box image's, is free.)
  const cmd = process.argv[2];
  const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
  const kitMain = common && path.join(path.dirname(common), 'docs', 'devteam');
  const inProject = !!kitMain && !process.env.DEVTEAM_OWN_KIT && fs.existsSync(path.join(kitMain, 'project'));
  // main's install (rulings d-20261201-115640934, d-20261201-132658439): this file's real path is exactly
  // <real main docs/devteam>/.kit/<one folder>/node_modules/<the package main's pin names>/docs/devteam/scripts/
  // cli.mjs (kit-install@1's tree), real paths on both sides, so no prefix, no '..' and no symlink out of .kit/.
  // By that path alone: what the install starts again (node <its cli.mjs> hello, dashboard-data, package install)
  // carries no marker. The name is read from main's committed pin, as the launcher and the install step read it.
  const me = real(self);
  // main's pin as the install step reads it (kit-install@1, mainRef): committed at origin/<main_branch>, else at
  // <main_branch>. main_branch as the kit reads it (devteam.mjs loadSettings): the json devteam block of
  // project/settings.md as committed at the first of origin/HEAD's branch, origin/<b>, <b> (b the working file's)
  // that has it, else the working file; default main; a working value the kit can't use counts only where no commit
  // has settings.md. Returns { ref, pj, lk }, each file's text, or null where git
  // says it is missing there; { unborn } (no pin) when the repo has no commit at all (d-20261201-163500836); or
  // { branch, refs } when neither ref resolves; { bad } when a block or its main_branch can't be read; { ref, failed }
  // when git couldn't read the pin (it failed, timed out, or found something other than a file there): never "no pin".
  const committedPin = (kitMain, env) => {
    const root = path.dirname(path.dirname(kitMain));
    const git = (a, input) => spawnSync('git', a, { cwd: root, env, input, encoding: input === undefined ? 'utf8' : undefined, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'ignore'], maxBuffer: 64 << 20, timeout: 30000 });
    const SET = 'docs/devteam/project/settings.md';
    // main_branch from one settings text, where names it: { branch } (default main), or { bad }
    const branchIn = (text, where) => {
      const m = typeof text === 'string' ? text.match(/```json devteam\s*\n([\s\S]*?)\n```/) : null;
      if (!m) return { branch: 'main' };
      let s;
      try { s = JSON.parse(m[1]); } catch (e) { return { bad: `${where}'s json devteam block is not valid JSON (${e.message})`, json: true }; }
      if (!(s && typeof s === 'object' && Object.hasOwn(s, 'main_branch'))) return { branch: 'main' };
      if (!branchName(s.main_branch)) return { bad: `main_branch in ${where} is ${String(JSON.stringify(s.main_branch)).slice(0, 80)}, not a branch name` };
      return { branch: s.main_branch };
    };
    let text = null;
    try { text = fs.readFileSync(path.join(kitMain, 'project', 'settings.md'), 'utf8'); } catch {}
    const w = branchIn(text, path.join(kitMain, 'project', 'settings.md'));
    // as the kit: a working block that isn't JSON is fatal; a working main_branch it can't use waits for the
    // committed value, which replaces it (the kit looks for it under that name, which no ref has, so at origin/HEAD's
    // branch alone)
    if (w.json) return w;
    let b = w.bad ? { branch: 'main' } : w;
    const head = git(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
    const sref = [head.status === 0 ? head.stdout.trim() : '', ...(w.bad ? [] : [`origin/${b.branch}`, b.branch])].find((r) => r && git(['cat-file', '-e', `${r}:${SET}`]).status === 0);
    // as settingsAt: a committed block that isn't JSON leaves the working file's value
    if (sref) { const c = branchIn(git(['show', `${sref}:${SET}`]).stdout, `${sref}:${SET}`); if (c.bad && !c.json) return c; if (!c.bad) b = c; else if (w.bad) return w; } else if (w.bad) return w;
    const branch = b.branch;
    const refs = [`origin/${branch}`, branch];
    const ref = refs.find((r) => git(['rev-parse', '--verify', '--quiet', `${r}^{commit}`]).status === 0);
    if (!ref) {
      // only git's own answer "no such commit" (exit 1 under --quiet) is no commit; a git that failed or timed out is not
      const h = git(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
      if (h.status === 0) return { branch, refs };
      if (h.status === 1 && !h.error) return { unborn: true, pj: null, lk: null };
      return { ref: 'HEAD', failed: `git rev-parse HEAD ${h.error ? `didn't finish (${h.error.code ?? h.error.message})` : `exited ${h.status ?? h.signal}`}` };
    }
    const files = ['package.json', 'package-lock.json'];
    const r = git(['cat-file', '--batch'], files.map((f) => `${ref}:docs/devteam/${f}\n`).join(''));
    if (r.error || r.status !== 0 || !Buffer.isBuffer(r.stdout)) return { ref, failed: `git cat-file at ${ref} ${r.error ? `didn't finish (${r.error.code ?? r.error.message})` : `exited ${r.status ?? r.signal}`}` };
    const out = r.stdout, got = [];
    for (let at = 0; got.length < files.length;) {
      const nl = out.indexOf(10, at);
      if (nl < 0) return { ref, failed: `git cat-file's answer at ${ref} was cut short` };
      const h = out.subarray(at, nl).toString().split(' ');
      if (h.length === 2 && h[1] === 'missing') { got.push(null); at = nl + 1; continue; }
      if (h[1] !== 'blob') return { ref, failed: `${ref}:docs/devteam/${files[got.length]} is not a file (${h.slice(1).join(' ').slice(0, 40)})` };
      const n = Number(h[2]);
      got.push(out.subarray(nl + 1, nl + 1 + n).toString('utf8'));
      at = nl + 1 + n + 1;
    }
    return { ref, pj: got[0], lk: got[1] };
  };
  // a main_branch is a name git check-ref-format --branch takes (kit-1749), as the kit takes any: not empty, not HEAD,
  // not starting with - (never a git option), no control character, space, ~ ^ : ? * [ or \, no .. or @{ or //, not
  // starting or ending with / or ending with ., and no part starting with . or ending with .lock
  const branchName = (s) => typeof s === 'string' && s !== '' && s !== 'HEAD' && !/^[-/]|[/.]$|[\u0000- \u007f~^:?*[\\]|\.\.|@\{|\/\//.test(s) && s.split('/').every((p) => !p.startsWith('.') && !p.endsWith('.lock'));
  // why main's pin can't be read, and the fix; null when it can. The launcher's and the guard's one text.
  const pinUnreadable = (c, kitMain) => {
    const root = path.dirname(path.dirname(kitMain));
    const sf = path.join(kitMain, 'project', 'settings.md');
    if (c.bad) return `can't read main's pin: ${c.bad}; nothing ran. Fix: correct it in ${sf} on main`;
    if (c.unborn) return null;
    if (!c.ref) return `can't read main's pin: neither ${c.refs.join(' nor ')} resolves in ${root}; nothing ran. Fix: fetch main (git -C ${root} fetch origin ${c.branch}), or name main's branch as main_branch in ${sf}`;
    if (c.failed) return `can't read main's pin: ${c.failed}; nothing ran. Fix: run the command again; if it fails again, see git -C ${root} cat-file -p ${c.ref}:docs/devteam/package.json`;
    return null;
  };
  // main's pin decides only for a file inside main's real .kit/ (an install, or a file refused there), so it is read
  // only then: every other command in a project starts no git for it
  const inMainKit = !!inProject && (() => { const r = path.relative(path.join(real(kitMain), '.kit'), me); return r !== '' && !path.isAbsolute(r) && r.split(path.sep)[0] !== '..'; })();
  const pinRead = inMainKit ? committedPin(kitMain, scriptGit) : null;
  const pinName = (() => {
    if (typeof pinRead?.pj !== 'string') return null;
    try { const d = Object.keys(JSON.parse(pinRead.pj).dependencies ?? {}); return d.length === 1 && /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(d[0]) ? d[0] : null; } catch { return null; }
  })();
  const isInstall = (p) => {
    if (!pinName) return false;
    const want = ['node_modules', ...pinName.split('/'), 'docs', 'devteam', 'scripts', 'cli.mjs'].join('/');
    const r = path.relative(path.join(real(kitMain), '.kit'), p).split(path.sep);
    return r.length === want.split('/').length + 1 && !['', '.', '..'].includes(r[0]) && r.slice(1).join('/') === want;
  };
  const installed = isInstall(me);
  // a file inside main's .kit/ while main's pin can't be read (no ref, a bad main_branch, a failed read): the
  // launcher's refusal and its fix, never the copy rule below, whose fix (git init) would be wrong there
  const unreadable = pinRead && pinUnreadable(pinRead, kitMain);
  const inKit = !!unreadable && inMainKit;
  if (!installed && inKit) {
    process.stderr.write(`devteam: ${unreadable}\n`);
    process.exit(1);
  }
  // an install sits inside main's work tree, but it is main's kit, not a copy, so it skips this check
  if (!installed && top && cmd && !['help', '--help'].includes(cmd) && real(path.join(top, 'docs', 'devteam', 'scripts')) !== real(path.dirname(self))) {
    process.stderr.write(`devteam: this kit (${self}) is not its checkout's own (${path.join(top, 'docs', 'devteam')}): a copy inside another repo can't run against that repo's home; give the copy a repo of its own (git init)\n`);
    process.exit(1);
  }
  if (!inProject) return;
  const mainCli = path.join(kitMain, 'scripts', 'cli.mjs');
  // this process is main's kit: main's cli.mjs by its path, or main's install as above. Never back to the
  // launcher (F11-1).
  if (me === real(mainCli) || installed) return;
  if (!fs.existsSync(path.join(kitMain, 'package.json')) && sameScripts(path.dirname(self), path.join(kitMain, 'scripts'))) return;
  const mainScript = path.join(kitMain, 'scripts', 'devteam.mjs');
  const once = (flag) => {
    const env = { ...process.env };
    if (flag) env.DEVTEAM_LOAD_RETRY = flag;
    const r = spawnSync(process.execPath, [mainScript, ...process.argv.slice(2)], { stdio: 'inherit', env });
    let loadFailed = false;
    if (flag) { try { fs.unlinkSync(flag); loadFailed = r.status === LOAD_FAILED; } catch {} }
    return { r, loadFailed };
  };
  let { r, loadFailed } = once(path.join(os.tmpdir(), `devteam-load-retry-${process.pid}-${Date.now()}`));
  if (loadFailed) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
    ({ r } = once(null));
  }
  process.exit(r.status ?? 1);
}
// bash-ok, the hook's fast path, ran before the guard at the source, so a worktree's copy answers it
if (process.argv[2] !== 'bash-ok') guard();

// Start-up (kit-1754). The modules import each other about 1,500 times, and Node resolves every one on its own, though
// few are distinct: that was most of what a command in modules cost over the single file. While the modules load, this
// answers a relative import of a real .mjs file, which is the file Node finds, and remembers it by the importing
// module's folder and the path it names. A link, a missing file and whatever else is imported go to Node. Node before
// 22.15 has no such hook, and loads the modules as it always did. The hook is gone once they have loaded.
//
// A stopgap, to go at the cutover, when the modules load http late themselves: loading node:http costs every command
// about 60 ms of CPU on Node 22 and 24 (it brings undici), and no module uses it while it loads. So a module under
// lib/ that imports it gets a stand-in whose default export loads the real one when first used.
const lib = new URL('./lib/', import.meta.url).href;
const LATE_HTTP = `data:text/javascript,${encodeURIComponent("const http = () => process.getBuiltinModule('node:http'); export default new Proxy({}, { get: (_, k) => http()[k], set: (_, k, v) => { http()[k] = v; return true; }, has: (_, k) => k in http() });")}`;
// the URL of the module a relative import names, when Node's is sure to be the same: the file is there, is a file
// (a folder by that name is Node's to refuse) and is no link
const moduleUrl = (specifier, from) => {
  try {
    const { href } = new URL(specifier, from);
    return href.endsWith('.mjs') && pathToFileURL(fs.realpathSync.native(fileURLToPath(href))).href === href && fs.statSync(fileURLToPath(href)).isFile() ? href : null;
  } catch { return null; }
};
function quickImports() {
  if (!module.registerHooks || !process.getBuiltinModule) return null;
  const known = new Map();
  try {
    return module.registerHooks({
      resolve(specifier, context, next) {
        const from = context.parentURL;
        if (!from?.startsWith(lib)) return next(specifier, context);
        if (specifier === 'node:http') return { url: LATE_HTTP, format: 'module', shortCircuit: true };
        if (!/^\.\.?\//.test(specifier)) return next(specifier, context);
        const key = `${from.slice(0, from.lastIndexOf('/') + 1)} ${specifier}`;
        if (!known.has(key)) known.set(key, moduleUrl(specifier, from));
        const url = known.get(key);
        return url ? { url, format: 'module', shortCircuit: true } : next(specifier, context);
      },
    });
  } catch { return null; }
}

// Compiled code (kit-1754). Node 22.8 and newer can keep what it compiles on disk, which saves a later start most of
// the compiling. Node runs what it finds there, so it is kept only in a folder that is this user's alone:
// devteam/compile in ~/.cache, or in XDG_CACHE_HOME when that is inside HOME (so a scratch HOME keeps its own), and in
// it a folder for each kit, named by a hash of its scripts folder's path. Every folder the kit made must be a real one,
// owned by this user, with mode 0700, and every folder above them up to HOME this user's, writable by no one else:
// whoever can write in one of those could swap what is below it after the check. The real path is what is checked and
// what Node gets, so no link is followed later.
// Otherwise there is no cache, and the start is only slower. A cache the caller chose or turned off
// (NODE_COMPILE_CACHE, NODE_DISABLE_COMPILE_CACHE) is left so. The kit's folder carries the day it was last used, set
// at most once a day, and the daily prune drops the kits used longest ago past 128 MiB (compileCacheTrim).
function cacheFolder() {
  const me = process.getuid?.(), home = process.env.HOME;
  if (me === undefined || !home || !path.isAbsolute(home)) return null;
  const mine = (st) => st.isDirectory() && st.uid === me;
  const top = fs.realpathSync.native(home);
  const inHome = (p) => { try { const real = fs.realpathSync.native(p); return real.startsWith(top + path.sep) ? real : null; } catch { return null; } };
  const make = (p) => { try { fs.mkdirSync(p, { mode: 0o700 }); } catch (e) { if (e.code !== 'EEXIST') throw e; } };
  const alone = (p) => { const st = fs.statSync(p); return mine(st) && !(st.mode & 0o022); };
  const aloneToHome = (p) => alone(p) && (p === top || aloneToHome(path.dirname(p)));
  const xdg = process.env.XDG_CACHE_HOME;
  if (!alone(top)) return null; // before anything is made: under sudo with HOME kept, it is someone else's
  let dir = xdg && path.isAbsolute(xdg) ? inHome(xdg) : null;
  if (!dir) { make(path.join(top, '.cache')); dir = inHome(path.join(top, '.cache')); }
  if (!dir || !aloneToHome(dir)) return null;
  let st;
  for (const name of ['devteam', 'compile', createHash('sha256').update(fs.realpathSync.native(path.dirname(self))).digest('hex').slice(0, 16)]) {
    dir = path.join(dir, name);
    make(dir);
    st = fs.lstatSync(dir);
    if (!mine(st) || (st.mode & 0o777) !== 0o700) return null;
  }
  if (!fs.readdirSync(dir, { withFileTypes: true }).every((e) => e.isDirectory())) return null;
  if (Math.abs(Date.now() - st.mtimeMs) > 86400000) fs.utimesSync(dir, new Date(), new Date());
  return dir;
}
function keepCompiled() {
  if (!module.enableCompileCache || module.getCompileCacheDir?.() || process.env.NODE_COMPILE_CACHE || process.env.NODE_DISABLE_COMPILE_CACHE) return;
  try { const dir = cacheFolder(); if (dir) module.enableCompileCache(dir); } catch {}
}

keepCompiled();
const quick = quickImports();
let init, dispatch;
try {
  ({ init } = await import('./lib/state.mjs'));
  ({ dispatch } = await import('./lib/dispatch.mjs'));
} catch (e) {
  if (loadRetry) { try { fs.writeFileSync(loadRetry, '', { flag: 'wx' }); process.exit(LOAD_FAILED); } catch {} }
  throw e;
} finally {
  quick?.deregister();
}

await init();
dispatch();
