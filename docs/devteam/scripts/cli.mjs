#!/usr/bin/env node
// The CLI's entry (cutover-tree@1; written by test/split/overlay/load-time/files/, kit-892). In order: the Node
// check, the re-exec guard, then the modules (imported only now, so a worktree whose modules can't load still
// reaches main's kit), init() and the dispatch. Only node: built-ins above the imports.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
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
// The dashboard's own pipe to a command it runs (runOwnerAction, lib/dashboard/data.mjs): "run" is written on it as
// the command begins, and it is closed, so nothing the command starts holds it. A spare (kit-2083: `--spare`, only
// ever with this pipe) is also handed its command on it. Taken out of the environment, as the marker above.
const START_FD = /^[3-9]$/.test(process.env.DEVTEAM_START_FD ?? '') ? Number(process.env.DEVTEAM_START_FD) : null;
delete process.env.DEVTEAM_START_FD;
const isSpare = process.argv[2] === '--spare' && START_FD !== null;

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
    // npm's copy of the package (npm i, npx) gets the way a project runs the kit, not git init: node_modules/<name>/ is
    // the last node_modules on this file's real path (pnpm's store too). Never one in a .kit/, the install step's folder
    const at = path.relative(real(top), me).split(path.sep).join('/');
    const fromNpm = /(?:^|\/)node_modules\/(?:@[^/]+\/)?[^/@][^/]*\/docs\/devteam\/scripts\/cli\.mjs$/.test(at) && !/(?:^|\/)docs\/devteam\/\.kit\//.test(at);
    const why = fromNpm
      ? `a package in node_modules is not how a project runs the kit, and would bypass the version it pins. The kit is installed by the project's own ${path.join(top, 'docs', 'devteam', 'scripts', 'devteam.mjs')} (a sync of the kit, or its package install command): run that file instead`
      : "a copy inside another repo can't run against that repo's home; give the copy a repo of its own (git init)";
    process.stderr.write(`devteam: this kit (${self}) is not its checkout's own (${path.join(top, 'docs', 'devteam')}): ${why}\n`);
    process.exit(1);
  }
  if (!inProject) return;
  const mainCli = path.join(kitMain, 'scripts', 'cli.mjs');
  // this process is main's kit: main's cli.mjs by its path, or main's install as above. Never back to the
  // launcher (F11-1).
  if (me === real(mainCli) || installed) return;
  const same = sameScripts(path.dirname(self), path.join(kitMain, 'scripts'));
  if (!fs.existsSync(path.join(kitMain, 'package.json')) && same) return;
  if (isSpare) process.exit(1); // main's kit would run the command, and this pipe doesn't reach it: an ordinary start does
  const mainScript = path.join(kitMain, 'scripts', 'devteam.mjs');
  if (!same) process.stderr.write(`devteam: this checkout's kit (${self}) differs from the main checkout's (${mainScript}), so the command goes to the main checkout's; DEVTEAM_OWN_KIT=1 runs this one\n`);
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
// A folder of the cache for this user alone (the compile cache's, kit-1754, and the one file's, kit-1960): under the
// cache root, each of names made if missing, and each a real folder (lstat: never a link), this user's, 0700.
// → { dir, st } (st: the last folder's lstat), or { refused: why }.
function ownCacheFolder(names) {
  const me = process.getuid?.(), home = process.env.HOME;
  if (me === undefined || !home || !path.isAbsolute(home)) return { refused: 'HOME is not an absolute path, or this system has no user ids' };
  const mine = (st) => st.isDirectory() && st.uid === me;
  const top = fs.realpathSync.native(home);
  const inHome = (p) => { try { const real = fs.realpathSync.native(p); return real.startsWith(top + path.sep) ? real : null; } catch { return null; } };
  const make = (p) => { try { fs.mkdirSync(p, { mode: 0o700 }); } catch (e) { if (e.code !== 'EEXIST') throw e; } };
  const alone = (p) => { const st = fs.statSync(p); return mine(st) && !(st.mode & 0o022); };
  const aloneToHome = (p) => alone(p) && (p === top || aloneToHome(path.dirname(p)));
  const notAlone = (p) => ({ refused: `the cache folder ${p} is not this user's alone` });
  const xdg = process.env.XDG_CACHE_HOME;
  if (!alone(top)) return notAlone(top); // before anything is made: under sudo with HOME kept, it is someone else's
  let dir = xdg && path.isAbsolute(xdg) ? inHome(xdg) : null;
  if (!dir) { make(path.join(top, '.cache')); dir = inHome(path.join(top, '.cache')); }
  if (!dir || !aloneToHome(dir)) return notAlone(dir ?? path.join(top, '.cache'));
  let st;
  for (const name of names) {
    dir = path.join(dir, name);
    make(dir);
    st = fs.lstatSync(dir);
    if (st.isSymbolicLink()) return { refused: `${dir} is a link` };
    if (!mine(st) || (st.mode & 0o777) !== 0o700) return notAlone(dir);
  }
  return { dir, st };
}
function cacheFolder() {
  const { dir, st } = ownCacheFolder(['devteam', 'compile', createHash('sha256').update(fs.realpathSync.native(path.dirname(self))).digest('hex').slice(0, 16)]);
  if (!dir) return null;
  if (!fs.readdirSync(dir, { withFileTypes: true }).every((e) => e.isDirectory())) return null;
  if (Math.abs(Date.now() - st.mtimeMs) > 86400000) fs.utimesSync(dir, new Date(), new Date());
  return dir;
}
function keepCompiled() {
  if (!module.enableCompileCache || module.getCompileCacheDir?.() || process.env.NODE_COMPILE_CACHE || process.env.NODE_DISABLE_COMPILE_CACHE) return;
  try { const dir = cacheFolder(); if (dir) module.enableCompileCache(dir); } catch {}
}

// One file (kit-1960). Loading some eighty modules costs every start: on Node 18 and 20, which have neither the hook
// above nor a compile cache, half again as long as the single file did, and wherever the single file's compiled code is
// kept (the tests' warm runner) a quarter to a third more. So the entry joins the modules into one ES module and imports
// that. The join takes only what it can prove is the same program: each module after the ones it imports (Node's own
// order); a relative import, `import { a, b } from './x.mjs'`, dropped, each name one its module exports at top
// level; the node: imports, one line per name; ENTRY, the only import.meta, read from what this file sets; a dynamic
// import only of a node: name or a pathToFileURL(…) URL; no `export … from`. Anything else is refused. Where Node has process.getBuiltinModule, node:http is the same late stand-in the hook gives.
// The joined file is kept in devteam/one in this user's cache (ownCacheFolder), named by a hash of what it was joined
// from, its first line the hash of the rest and its second that name; one that is a link, not this user's alone, or
// whose hash doesn't match is not run. Written to a temp name and renamed. The 8 used most recently are kept. On any
// refusal, or a joined file that doesn't load, the modules load as before, and a line says why, once for each reason.
// DEVTEAM_ONE_FILE=off loads the modules and says nothing.
const JOIN = 3; // 3: every spelling of import( and import.meta checked, and export … from (kit-1967), so no file joined before is used
const ONE_KEEP = 8;
const DAY_MS = 86400000;
const ENTRY_LINE = "export const ENTRY = fileURLToPath(new URL('../cli.mjs', import.meta.url));";
const ENTRY_KEY = Symbol.for('devteam.entry');
const lateHttp = !!process.getBuiltinModule;
// the dynamic imports the join takes: import('node:…'), and import(pathToFileURL(…)) in its three spellings. Read
// in the text as it is, strings and comments too, so a match there refuses (the safe side). Between `import` and
// its `(` or `.` JS allows any spaces and comments (kit-1967; an escaped `import` or `meta` is a SyntaxError);
// before it, a name's character or one `.` (a property: `a.import(`) means it isn't the keyword, while `...` (a
// spread) still is. `import (?` is a regex group, never a call (lib/box-pins.mjs reads import lines with one).
// GAP reads one way only, so a text that fails it fails at once: a space, a block comment to its first `*/`, or a
// line comment to its line's end (never part of it, which a comment holding `//` would let be read many ways)
const GAP = String.raw`(?:\s|\/\*(?:[^*]|\*(?!\/))*\*\/|\/\/[^\n\r\u2028\u2029]*(?![^\n\r\u2028\u2029]))*`;
const KEYWORD = String.raw`(?<![\w$])(?<!(?:^|[^.])\.)`;
const DYNAMIC = new RegExp(`${KEYWORD}import${GAP}\\((?!\\?)`, 'g');
// import.meta, and any import.<name>( (import.source( is a dynamic import on Node 24); only a call, so prose ending a
// sentence with "import." in a comment (lib/package.mjs) is no match
const IMPORT_DOT = new RegExp(`${KEYWORD}import${GAP}\\.${GAP}(?:meta|[A-Za-z_$][\\w$]*${GAP}\\()`);
// a re-export (`export * from`, `export { … } from`): joined, its module would be looked for in the cache folder
const REEXPORT = new RegExp(`${KEYWORD}export${GAP}(?:\\*|\\{[^}]*\\}${GAP}from)`);
// a dynamic import's whole argument, the text after its `(`: a node: name, or pathToFileURL(…).href (bare, `url.`
// or `(await import('node:url')).`), then its `)`, so `import('node:fs' && './x')` is refused. The call's own
// parentheses are counted past quoted strings; a `/` outside a string (a comment, a regex) or a template's `${` could
// hide a paren from that count, so either refuses (kit-1967 task-1 F1).
function dynamicOk(arg) {
  if (/^\s*(['"])node:[\w/]+\1\s*\)/.test(arg)) return true;
  const m = arg.match(/^\s*(?:url\.|\(await import\('node:url'\)\)\.)?pathToFileURL\(/);
  if (!m) return false;
  let depth = 1, i = m[0].length, q = null;
  for (; i < arg.length && depth > 0; i++) {
    const c = arg[i];
    if (q) { if (c === '\\') i++; else if (q === '`' && c === '$' && arg[i + 1] === '{') return false; else if (c === q) q = null; }
    else if (c === "'" || c === '"' || c === '`') q = c;
    else if (c === '/') return false;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
  }
  return depth === 0 && /^\.href\s*\)/.test(arg.slice(i));
}
// The names a module exports at top level, read from its `export` lines: a function's or class's name; each name a
// declaration on one line binds (`export const A = 1, B = f(2, 3)`, split at the commas outside brackets and quotes);
// each name of a one-line object pattern (`export const { a, b: c, d = 1 } = …`). A declaration that goes on past its
// line gives its first name alone, and anything else (a nested pattern, `export { … }`) none: what an import names
// and this can't find is refused, never guessed, since joined a missing export would read another module's name.
// The lines of text that start with word (at column 0): [line, its offset], by indexOf, which a module's size costs
// little, unlike a split into lines or a multiline regex.
function* linesStarting(text, word) {
  const at = `\n${word}`;
  let i = text.startsWith(word) ? 0 : text.indexOf(at) + 1;
  while (i > 0 || (i === 0 && text.startsWith(word))) {
    let end = text.indexOf('\n', i);
    if (end < 0) end = text.length;
    yield [text.slice(i, end), i];
    const next = text.indexOf(at, end);
    if (next < 0) return;
    i = next + 1;
  }
}
function exportedNames(text) {
  const names = new Set();
  const ID = /^\s*([A-Za-z_$][\w$]*)\s*(=|$)/;
  // the parts of s at depth 0, split at commas; null when a bracket or a quote is still open at its end
  const parts = (s) => {
    const out = [];
    let depth = 0, q = null, from = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
      if (c === "'" || c === '"' || c === '`') q = c;
      else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) depth--;
      else if (c === ',' && depth === 0) { out.push(s.slice(from, i)); from = i + 1; }
    }
    if (q || depth !== 0) return null;
    out.push(s.slice(from));
    return out;
  };
  for (const [line] of linesStarting(text, 'export ')) {
    let m = line.match(/^export (?:async\s+)?(?:function\s*\*?|class)\s*([A-Za-z_$][\w$]*)/);
    if (m) { names.add(m[1]); continue; }
    m = line.match(/^export (?:const|let|var) \{([^{}]*)\}\s*=/);
    if (m) {
      for (const p of m[1].split(',').map((s) => s.trim()).filter(Boolean)) { const n = p.split(':').pop().split('=')[0].trim(); if (/^[A-Za-z_$][\w$]*$/.test(n)) names.add(n); }
      continue;
    }
    m = line.match(/^export (?:const|let|var) (.*)$/);
    if (!m) continue;
    const ps = parts(m[1].replace(/;\s*(\/\/.*)?$/, ''));
    if (!ps) { const f = m[1].match(ID); if (f) names.add(f[1]); continue; }
    for (const p of ps) { const f = p.match(ID); if (f) names.add(f[1]); }
  }
  return names;
}
// the modules from lib/state.mjs and lib/dispatch.mjs, each after what it imports → { key, text() } or { refused }
function joinModules(scripts) {
  const order = [], seen = new Set(), uses = [], bound = new Map();
  const rel = (f) => path.relative(scripts, f);
  const NAME = /^[A-Za-z_$][\w$]*$/;
  const refuse = (why) => { throw Object.assign(new Error(why), { refusal: true }); };
  const resolved = new Map(), resolveOnce = (dir, spec) => { const k = `${dir}\0${spec}`; let r = resolved.get(k); if (!r) resolved.set(k, (r = path.resolve(dir, spec))); return r; };
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    // only lib/: the kit's note (modulesNow) stats lib/**/*.mjs, so a module elsewhere could change unseen
    if (path.relative(path.join(scripts, 'lib'), file).startsWith('..')) refuse(`${file} is outside lib/`);
    let bytes;
    try { bytes = fs.readFileSync(file); } catch (e) { refuse(`${rel(file)} can't be read (${e.code ?? e.message})`); }
    const text = bytes.toString('utf8'), body = [], deps = []; // body: the text between the import lines
    let at = 0;
    for (const [line, index] of linesStarting(text, 'import')) {
      if (!/^import[\s{]/.test(line)) continue;
      body.push(text.slice(at, index));
      at = index + line.length + 1;
      const r = line.match(/^import \{([^}]*)\} from '(\.\.?\/[^']+\.mjs)';\s*$/);
      if (r) {
        const names = r[1].split(',').map((x) => x.trim()).filter(Boolean);
        if (!names.every((x) => NAME.test(x))) refuse(`${rel(file)}: an import the join doesn't take: ${line.slice(0, 120)}`);
        const target = resolveOnce(path.dirname(file), r[2]);
        deps.push(target);
        uses.push({ from: file, target, names });
        continue;
      }
      const m = line.match(/^import (?:([A-Za-z_$][\w$]*)|\{([^}]*)\}) from '(node:[\w/]+)';\s*$/);
      if (!m) refuse(`${rel(file)}: an import the join doesn't take: ${line.slice(0, 120)}`);
      const pairs = m[1] ? [[m[1], 'default']] : m[2].split(',').map((x) => x.trim()).filter(Boolean).map((x) => { const p = x.split(/\s+as\s+/); return p.length === 2 ? [p[1], p[0]] : [p[0], p[0]]; });
      for (const [local, imported] of pairs) {
        if (!NAME.test(local) || !NAME.test(imported)) refuse(`${rel(file)}: an import the join doesn't take: ${line.slice(0, 120)}`);
        const what = `${m[3]} ${imported}`;
        if (bound.has(local) && bound.get(local) !== what) refuse(`${rel(file)}: ${local} is ${what} here and ${bound.get(local)} elsewhere`);
        bound.set(local, what);
      }
    }
    body.push(text.slice(at));
    const kept = body.join('');
    const isState = rel(file) === path.join('lib', 'state.mjs');
    // what is joined: ENTRY's own line, in state.mjs, read from what this file sets; any import.<name> left is refused
    const joinedBody = isState ? kept.split(`\n${ENTRY_LINE}\n`).join(`\n${`export const ENTRY = globalThis[Symbol.for('devteam.entry')];`}\n`) : kept;
    if (IMPORT_DOT.test(joinedBody)) refuse(`${rel(file)} reads import.meta or another import.<name>`);
    if (REEXPORT.test(kept)) refuse(`${rel(file)}: a re-export the join doesn't take: ${kept.slice(kept.search(REEXPORT)).split('\n')[0].slice(0, 60)}`);
    // a dynamic import resolves against the file it is in, so joined a relative one would look in the cache folder,
    // after the import succeeded: only a node: name or an absolute URL (pathToFileURL) is taken, anywhere in the text
    for (const d of kept.matchAll(DYNAMIC)) {
      const arg = kept.slice(d.index + d[0].length, d.index + d[0].length + 400);
      if (!dynamicOk(arg)) refuse(`${rel(file)}: a dynamic import the join doesn't take: import(${arg.split('\n')[0].slice(0, 60)}`);
    }
    for (const d of deps) visit(d);
    order.push({ file, text, bytes, body: joinedBody });
  };
  try {
    visit(path.join(scripts, 'lib', 'state.mjs'));
    visit(path.join(scripts, 'lib', 'dispatch.mjs'));
    const exported = new Map(order.map((o) => [o.file, exportedNames(o.text)]));
    for (const u of uses) for (const name of u.names) if (!exported.get(u.target)?.has(name)) refuse(`${rel(u.from)} imports ${name}, which ${rel(u.target)} does not export`);
  } catch (e) {
    if (e.refusal) return { refused: e.message };
    throw e;
  }
  const h = createHash('sha256').update(`join ${JOIN} lateHttp ${lateHttp}\n`);
  for (const o of order) h.update(`${rel(o.file)}\0`).update(o.bytes).update('\0');
  const key = h.digest('hex');
  const text = () => {
    const head = [...bound].sort(([a], [b]) => (a < b ? -1 : 1)).map(([local, what]) => {
      const [spec, imported] = what.split(' ');
      if (spec === 'node:http' && imported === 'default' && lateHttp) return `const ${local} = new Proxy({}, { get: (_, k) => process.getBuiltinModule('node:http')[k], set: (_, k, v) => { process.getBuiltinModule('node:http')[k] = v; return true; }, has: (_, k) => k in process.getBuiltinModule('node:http') });`;
      return imported === 'default' ? `import ${local} from '${spec}';` : `import { ${imported === local ? local : `${imported} as ${local}`} } from '${spec}';`;
    });
    const rest = Buffer.from([`// key ${key}`, `// the CLI's modules joined into one file (kit-1960, join ${JOIN}): ${order.map((o) => rel(o.file)).join(' ')}`, ...head, ...order.map((o) => o.body)].join('\n') + '\n');
    return Buffer.concat([Buffer.from(`// sha256 ${createHash('sha256').update(rest).digest('hex')}\n`), rest]);
  };
  return { key, text };
}
// What the kit's modules are now, without reading them: a hash of each lib/**/*.mjs's path, size, inode and change
// times (ns), as git's index tells a changed file. Any write moves a file's ctime, which no one can set back, and a
// file renamed into place has another inode. Folders are walked by hand (readdirSync's recursive is Node 18.17+).
// → { sig, newest }: newest is the latest ctime of any module, in ns (the note's racy test): a change to a module, its
// text or its times, sets its ctime to now, and nothing sets it ahead, unlike an mtime (a skewed clock, an archive).
function modulesNow(scripts) {
  let newest = 0n;
  const h = createHash('sha256').update(`join ${JOIN} lateHttp ${lateHttp}\n`), lib = path.join(scripts, 'lib');
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = dir + path.sep + e.name, r = rel + e.name;
      if (e.isDirectory()) walk(p, r + '/');
      else if (e.name.endsWith('.mjs')) { const st = fs.statSync(p, { bigint: true }); if (st.ctimeNs > newest) newest = st.ctimeNs; h.update(`${r}\0${st.size}\0${st.ino}\0${st.mtimeNs}\0${st.ctimeNs}\n`); }
    }
  };
  walk(lib, '');
  return { sig: h.digest('hex'), newest };
}
// the kit's note → null (none), { text, mtimeNs }, or { refused } when it is a link, not a file, or not this user's
// alone (lstat), as the joined file is
function ownNote(p) {
  let st;
  try { st = fs.lstatSync(p, { bigint: true }); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  if (st.isSymbolicLink()) return { refused: `${p} is a link` };
  if (!st.isFile()) return { refused: `${p} is not a file` };
  if (Number(st.uid) !== process.getuid() || (Number(st.mode) & 0o022)) return { refused: `${p} is not this user's alone` };
  return { text: fs.readFileSync(p, 'utf8'), mtimeNs: st.mtimeNs };
}
// the joined file to import → { file, folder, key } or { refused, folder?, key? }. The kit's note (kit-<16 hex of its
// scripts path>) holds what modulesNow gave when its key was last joined; while that holds, the key is the note's and
// no module is read. Otherwise the modules are joined (the key is their content), and the note rewritten.
// Between the two the note holds the kit's code as one hash, the same on every Node, for what is kept by it between
// commands (lib/fold-cache.mjs's codeKey, which makes the same one where no note gave it): made with the note alone.
function oneFile() {
  const scripts = path.dirname(self);
  const f = ownCacheFolder(['devteam', 'one']);
  if (f.refused) return f;
  const folder = f.dir, me = process.getuid();
  const note = path.join(folder, `kit-${createHash('sha256').update(fs.realpathSync.native(scripts)).digest('hex').slice(0, 16)}`);
  const now = modulesNow(scripts), held = ownNote(note);
  if (held?.refused) return { ...held, folder };
  const noted = (held?.text ?? '').match(/^([0-9a-f]{64}) ([0-9a-f]{64}) ([0-9a-f]{64})\n$/);
  // racy (git's rule): a module changed in the tick the note was written, or after, may not show in its stat, so
  // the note holds only when it is newer than every module's change (its ctime)
  const racy = !held || now.newest >= held.mtimeNs;
  const held3 = noted && noted[1] === now.sig && !racy;
  let j = null, code = held3 ? noted[2] : null, key = held3 ? noted[3] : null;
  // as kitCodeBytes (lib/log-sync.mjs) reads lib/: each module's path and bytes, by name; one that can't be read is left out
  const codeNow = () => {
    const h = createHash('sha256');
    const walk = (dir, rel) => {
      let es;
      try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of es.sort((a, b) => (a.name < b.name ? -1 : 1))) {
        if (e.name.startsWith('.') || e.name === 'node_modules') continue;
        if (e.isDirectory()) walk(path.join(dir, e.name), `${rel}${e.name}/`);
        else if (e.isFile() && e.name.endsWith('.mjs')) { let b; try { b = fs.readFileSync(path.join(dir, e.name)); } catch { continue; } h.update(`${rel}${e.name}\0`).update(b).update('\0'); }
      }
    };
    walk(path.join(scripts, 'lib'), '');
    return h.digest('hex');
  };
  // the note is dated by the kernel, as git's index is: by its temp file's mtime, made after the modules' stat and
  // before the join reads them (less a microsecond, so rounding never dates it later). An edit after that read lands
  // in that tick or later, so its ctime is at or after the note's date, and the note is racy, on a coarse clock too.
  const join = () => {
    const t = tempName(folder, path.basename(note));
    let dated = null;
    try { fs.writeFileSync(t, '', { flag: 'wx', mode: 0o600 }); dated = fs.statSync(t, { bigint: true }).mtimeNs; } catch {}
    // the code is read before the join and after it: the same, and it is what the join read. A module replaced between the
    // two (a pull) leaves this start running code it can't name, so what it keeps gets a key no other start makes, and no note
    let changed = false;
    try {
      const was = codeNow();
      j = joinModules(scripts);
      code = codeNow();
      changed = code !== was;
      if (changed) code = createHash('sha256').update(`${was} ${code} `).update(randomBytes(16)).digest('hex');
    } catch (e) { try { fs.unlinkSync(t); } catch {} throw e; }
    if (j.refused) { try { fs.unlinkSync(t); } catch {} return false; }
    key = j.key;
    try {
      if (dated === null || changed) throw new Error('no note');
      const at = Number(dated / 1000n - 1n) / 1e6;
      fs.writeFileSync(t, `${now.sig} ${code} ${key}\n`); fs.utimesSync(t, at, at); fs.renameSync(t, note);
    } catch { try { fs.unlinkSync(t); } catch {} }
    return true;
  };
  if (!key && !join()) return { ...j, folder };
  const file = () => path.join(folder, `${key}.mjs`);
  const use = () => { globalThis[Symbol.for('devteam.code')] = code; return { file: file(), folder, key }; };
  let st = null;
  try { st = fs.lstatSync(file()); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (!st && !j) { // the note's key has no file (trimmed): join, which may give another key
    if (!join()) return { ...j, folder };
    try { st = fs.lstatSync(file()); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  if (st) {
    if (st.isSymbolicLink()) return { refused: `${file()} is a link`, folder, key };
    if (!st.isFile()) return { refused: `${file()} is not a file`, folder, key };
    if (st.uid !== me || (st.mode & 0o022)) return { refused: `${file()} is not this user's alone`, folder, key };
    // bytes, not text: line 1 is ASCII, and the hash is of the bytes after it
    const bytes = fs.readFileSync(file()), nl = bytes.indexOf(10), head = bytes.subarray(0, nl).toString('latin1');
    const keyLine = Buffer.from(`// key ${key}\n`);
    if (head !== `// sha256 ${createHash('sha256').update(bytes.subarray(nl + 1)).digest('hex')}` || !bytes.subarray(nl + 1, nl + 1 + keyLine.length).equals(keyLine)) {
      if (!j && !join()) return { ...j, folder, key };
      write(folder, file(), j);
      return { refused: `${file()} does not match its hash`, folder, key };
    }
    // a use moves the time once it is over an hour old: the trim keeps the ONE_KEEP used last, to the hour, and starts
    // within the hour write nothing here
    if (Date.now() - st.mtimeMs > 3600000) { try { fs.utimesSync(file(), new Date(), new Date()); } catch {} }
    return use();
  }
  write(folder, file(), j);
  return use();
}
// a temp file's path: its pid and random bytes, so one a crash left (a container starts each CLI at one pid) is never
// this start's (kit-1967); the trim takes it after a day
function tempName(folder, name) { return path.join(folder, `.${name}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`); }
// the joined text, by a temp file renamed into place; then the trim: the ONE_KEEP used most recently, temp files a day
// old, notes (said-, fails-, kit-) a month old
function write(folder, file, j) {
  const t = tempName(folder, path.basename(file, '.mjs'));
  fs.writeFileSync(t, j.text(), { flag: 'wx', mode: 0o600 });
  fs.renameSync(t, file);
  try { fs.unlinkSync(path.join(folder, `fails-${path.basename(file).slice(0, 16)}`)); } catch {} // a new file, a new chance
  const now = Date.now(), files = [];
  for (const name of fs.readdirSync(folder)) {
    const p = path.join(folder, name);
    let st; try { st = fs.lstatSync(p); } catch { continue; }
    if (/^[0-9a-f]{64}\.mjs$/.test(name)) { if (p !== file) files.push({ p, t: st.mtimeMs }); }
    else if ((/^\..*\.tmp$/.test(name) && now - st.mtimeMs > DAY_MS) || (/^(said|fails|kit)-[0-9a-f]{16}$/.test(name) && now - st.mtimeMs > 30 * DAY_MS)) { try { fs.unlinkSync(p); } catch {} }
  }
  for (const { p } of files.sort((a, b) => b.t - a.t).slice(ONE_KEEP - 1)) { try { fs.unlinkSync(p); } catch {} }
}
// the line that says why, once for each reason (and joined file): a note in the folder, or in the temp folder when
// the folder itself was refused
function sayOnce(why, { folder, key } = {}, reason = why) {
  const id = createHash('sha256').update(`${reason}\0${key ?? ''}\0${path.dirname(self)}\0${process.env.HOME ?? ''}`).digest('hex').slice(0, 16);
  const note = folder ? path.join(folder, `said-${id}`) : path.join(os.tmpdir(), `devteam-one-said-${process.getuid?.() ?? 'x'}-${id}`);
  try { fs.writeFileSync(note, '', { flag: 'wx', mode: 0o600 }); } catch { return; }
  process.stderr.write(`devteam: started from the modules, not one file: ${why}\n`);
}

const tellStart = (word) => { try { fs.writeSync(START_FD, `${word}\n`); } catch {} try { fs.closeSync(START_FD); } catch {} };
// A spare's command (kit-2083): one line of JSON, { args, env, person, grant }, read here, before init() reads the
// arguments and the environment, so what follows is what a fresh process does. person and grant are the raw
// DEVTEAM_PERSON and DEVTEAM_GRANT or null, always both: one left out is refused, never taken as the owner's. The
// words stay on stdin. A pipe that closes first is a dashboard that has gone.
function refuseSpare(why) {
  process.stderr.write(`devteam: ${why}; nothing was saved\n`);
  tellStart('refused');
  process.exit(1);
}
function handedCommand() {
  try { module.flushCompileCache?.(); } catch {} // a waiting spare may be stopped at any time, with no exit of its own
  const parts = [], buf = Buffer.alloc(65536);
  for (;;) {
    const n = fs.readSync(START_FD, buf, 0, buf.length, null);
    if (n === 0) process.exit(0);
    parts.push(Buffer.from(buf.subarray(0, n)));
    if (buf[n - 1] === 10) break;
  }
  let m = null;
  try { m = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch {}
  const text = (v) => typeof v === 'string';
  if (!m || !Array.isArray(m.args) || !m.args.length || !m.args.every(text) || !m.env || !Object.values(m.env).every(text)) refuseSpare('the spare process was handed no command');
  for (const k of ['person', 'grant']) if (!(m[k] === null || text(m[k])) || Object.hasOwn(m.env, `DEVTEAM_${k.toUpperCase()}`)) refuseSpare(`the spare process was not told the ${k === 'person' ? 'person' : 'computer'} acting`);
  for (const k of Object.keys(process.env)) delete process.env[k];
  Object.assign(process.env, m.env);
  if (m.person !== null) process.env.DEVTEAM_PERSON = m.person;
  if (m.grant !== null) process.env.DEVTEAM_GRANT = m.grant;
  for (const k of ['DEVTEAM_LAUNCHED', 'DEVTEAM_LOAD_RETRY', 'DEVTEAM_START_FD']) delete process.env[k];
  process.argv.splice(2, Infinity, ...m.args);
  return m;
}

keepCompiled();
globalThis[ENTRY_KEY] = self;
let init, dispatch, envPerson, envGrant, saveId;
if (process.env.DEVTEAM_ONE_FILE !== 'off') {
  let one;
  try { one = oneFile(); } catch (e) { one = { refused: `the one-file start failed (${String(e?.message ?? e).split('\n')[0]})` }; }
  if (one.file && one.folder && fs.existsSync(path.join(one.folder, `fails-${one.key.slice(0, 16)}`))) one = { ...one, file: null, refused: `${one.file} did not load`, reason: 'load' };
  if (one.file) {
    try {
      ({ init, dispatch, envPerson, envGrant, saveId } = await import(pathToFileURL(one.file).href));
      if (typeof init !== 'function' || typeof dispatch !== 'function') throw new Error('it has no init or dispatch');
      globalThis[Symbol.for('devteam.start')] = 'one';
    } catch (e) {
      init = dispatch = undefined;
      // only the file's own text failing (a syntax error, or a throw while it loads) marks it. An error with a code is
      // the system's or Node's (a file another start's trim took, one that can't be read, EMFILE, ENOMEM: kit-1967),
      // and may not happen again, so the file is joined or read again next time
      const own = typeof e?.code !== 'string';
      if (own) { try { fs.writeFileSync(path.join(one.folder, `fails-${one.key.slice(0, 16)}`), '', { mode: 0o600 }); } catch {} }
      sayOnce(`${one.file} did not load (${String(e?.message ?? e).split('\n')[0]})`, one, 'load');
    }
  } else sayOnce(one.refused, one, one.reason);
}
if (!init) {
  globalThis[Symbol.for('devteam.start')] = 'modules';
  const quick = quickImports();
  try {
    ({ init } = await import('./lib/state.mjs'));
    ({ dispatch } = await import('./lib/dispatch.mjs'));
    ({ envPerson, envGrant } = await import('./lib/dashboard/data.mjs'));
    ({ saveId } = await import('./lib/engine/guard.mjs'));
  } catch (e) {
    if (loadRetry) { try { fs.writeFileSync(loadRetry, '', { flag: 'wx' }); process.exit(LOAD_FAILED); } catch {} }
    throw e;
  } finally {
    quick?.deregister();
  }
}

if (START_FD !== null) {
  const handed = isSpare ? handedCommand() : null, run = dispatch;
  // After init(): a spare reads who is acting back from the kit, as every line it writes will, and what comes back is
  // what the dashboard said, or nothing runs. Then the dashboard is told that the command begins.
  dispatch = () => {
    if (handed) for (const [k, now] of [['person', envPerson()], ['grant', envGrant()]]) if ((now === null ? null : JSON.stringify(now)) !== handed[k]) refuseSpare(`the spare process read back another ${k === 'person' ? 'person' : 'computer'} than it was handed`);
    saveId(); // takes the save's id out of the environment, before anything this command starts could keep it
    tellStart('run');
    run();
  };
}

await init();
dispatch();
