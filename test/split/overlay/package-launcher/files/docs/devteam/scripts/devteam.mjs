#!/usr/bin/env node
// devteam-launcher: kit-package@1
// The launcher (kit-package@1's shim; written by test/split/overlay/package-launcher/, kit-966). The same bytes in
// the kit and in every instance from R on. It holds none of devteam's code: it picks which kit runs and loads that
// kit's entry in this process (kit-1748), so this command's node flags, arguments, process id, signals, stdin, stdout,
// stderr and exit status are the kit's own. It decides only
// from the main checkout (main's pin docs/devteam/package.json, its lockfile, and its .kit/current), never from the
// checkout it is in, and it never starts a file carrying the marker on line 2 (a launcher). Main's pin and lockfile
// are read as committed, as the install step reads them (committedPin below). In order:
//   1. bash-ok (the hook's fast path), a kit in no repo or in no project (the kit's own repo, a fixture with no
//      project/), DEVTEAM_OWN_KIT set, or a copy that is not its checkout's own: the cli.mjs beside this file.
//   2. main pins layout 2: main's verified install, .kit/<version>-<12 hex of the integrity>/node_modules/<name>/
//      docs/devteam/scripts/cli.mjs, run with DEVTEAM_LAUNCHED naming it (kit-892's guard honours exactly that
//      file). If current isn't that install (missing, older, another version, unverified), it runs main's
//      `cli.mjs package install` first; if that fails, it exits 1, runs nothing, and says why and the fix.
//   3. main pins layout 1, or nothing: main's devteam.mjs when it is not a launcher (today's single file), else
//      main's cli.mjs, run with DEVTEAM_LAUNCHED naming it, so it never runs the launcher again.
// Only node: built-ins; it loads no module of the kit's. Of settings it reads main_branch alone, as the kit does.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MARK = '// devteam-launcher: kit-package@1';
const self = fileURLToPath(import.meta.url);
const here = path.dirname(self);
const args = process.argv.slice(2);
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const say = (s) => process.stderr.write(`devteam: ${s}\n`);
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
// a file's head, at most n bytes (a pin, a record, a script's second line), or null
const head = (p, n) => {
  let fd;
  try { fd = fs.openSync(p, 'r'); const b = Buffer.alloc(n); const k = fs.readSync(fd, b, 0, n, 0); return b.subarray(0, k).toString('utf8'); } catch { return null; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
};
const marked = (p) => (head(p, 4096) ?? '').split('\n')[1] === MARK;
const json = (p) => { const t = head(p, 65536); if (t === null || t.length >= 65536) return null; try { return JSON.parse(t); } catch { return null; } };

// Run target in this process: its arguments, node flags, process id, signals and exit status are this process's. A
// launcher there is refused. launched: set DEVTEAM_LAUNCHED to target, which the guard reads as "main's launcher
// started me". as: the script the command line would name had main's kit been run itself (argv[1]), so what the kit
// starts again by it comes back through main's launcher, whatever becomes of this checkout.
function run(target, launched, as, handOver) {
  if (!isFile(target)) { say(`can't run ${target}: it is not a file`); process.exit(1); }
  if (marked(target)) { say(`refused to run ${target}: it carries the launcher's marker (${MARK}), and a launcher never runs a launcher; main's kit needs its cli.mjs (or its single devteam.mjs) back`); process.exit(1); }
  delete process.env.DEVTEAM_LAUNCHED;
  if (launched) process.env.DEVTEAM_LAUNCHED = target;
  if (as) process.argv[1] = as;
  // never closed: this process's command line names the launcher, not the install it runs, so this open file is what
  // tells packagePrune the install is in use (kit-install@1: a folder a live process holds open is never removed)
  try { fs.openSync(target, 'r'); } catch (e) { say(`can't read ${target}: ${e.message}`); process.exit(1); }
  handOver?.(target);
  return import(pathToFileURL(target).href);
}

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

// committedPin's answer in one git call, where every part of it is plain: settings.md is committed at
// origin/<main_branch>, origin/HEAD holds the same text or none, and it names the branch the working file names,
// origin/<main_branch> is a commit, and its pin's files are files or missing. Anything else (a failed call, no such
// ref, another branch, a setting it can't use) is null, and committedPin reads it step by step and words it.
const plainPin = (kitMain, env) => {
  const SET = 'docs/devteam/project/settings.md';
  const branchIn = (text) => {
    const m = typeof text === 'string' ? text.match(/```json devteam\s*\n([\s\S]*?)\n```/) : null;
    if (!m) return 'main';
    let s;
    try { s = JSON.parse(m[1]); } catch { return null; }
    const b = s && typeof s === 'object' && Object.hasOwn(s, 'main_branch') ? s.main_branch : 'main';
    return branchName(b) ? b : null;
  };
  let text = null;
  try { text = fs.readFileSync(path.join(kitMain, 'project', 'settings.md'), 'utf8'); } catch {}
  const b = branchIn(text);
  if (!b) return null;
  const ref = `origin/${b}`;
  const names = [`refs/remotes/origin/HEAD:${SET}`, `${ref}:${SET}`, `${ref}^{commit}`, `${ref}:docs/devteam/package.json`, `${ref}:docs/devteam/package-lock.json`];
  const r = spawnSync('git', ['cat-file', '--batch'], { cwd: path.dirname(path.dirname(kitMain)), env, input: names.map((n) => `${n}\n`).join(''), stdio: ['pipe', 'pipe', 'ignore'], maxBuffer: 64 << 20, timeout: 30000 });
  if (r.error || r.status !== 0) return null;
  const got = [];
  for (let at = 0; got.length < names.length;) {
    const nl = r.stdout.indexOf(10, at);
    if (nl < 0) return null;
    const line = r.stdout.subarray(at, nl).toString();
    if (line === `${names[got.length]} missing`) { got.push(null); at = nl + 1; continue; }
    const h = /^[0-9a-f]+ (blob|commit) (\d+)$/.exec(line);
    if (!h || (h[1] === 'commit') !== (got.length === 2)) return null;
    const end = nl + 1 + Number(h[2]);
    got.push(r.stdout.subarray(nl + 1, end).toString('utf8'));
    at = end + 1;
  }
  const [head, own, commit, pj, lk] = got;
  if (commit === null || own === null || (head !== null && head !== own) || branchIn(own) !== b) return null;
  return { ref, pj, lk };
};

// a pin file in main's checkout, or committed at any ref main could be read at: its HEAD, origin/HEAD, and
// origin/<n> and <n> for each branch name given, short (as git resolves them for committedPin: a tag first) and as
// branches (either of the pair, any kind of file). Its name, or null when the
// file system says no such file and git says each is missing there. Anything else (a file it can't stat, a git that
// fails or answers otherwise) counts as one there. Names go to git only as lines on stdin, never as arguments.
const pinThere = (kitMain, env, branches) => {
  const files = ['package.json', 'package-lock.json'];
  for (const f of files) { try { fs.lstatSync(path.join(kitMain, f)); return path.join(kitMain, f); } catch (e) { if (e?.code !== 'ENOENT') return path.join(kitMain, f); } }
  const refs = ['HEAD', 'refs/remotes/origin/HEAD', ...[...new Set(branches)].filter(branchName).flatMap((n) => [`origin/${n}`, n, `refs/remotes/origin/${n}`, `refs/heads/${n}`])];
  const names = refs.flatMap((r) => files.map((f) => `${r}:docs/devteam/${f}`));
  const r = spawnSync('git', ['cat-file', '--batch-check'], { cwd: path.dirname(path.dirname(kitMain)), env, input: names.map((x) => `${x}\n`).join(''), encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'], timeout: 30000 });
  if (r.error || r.status !== 0) return `${names[0]} (git couldn't say whether it is: ${r.error ? r.error.code ?? r.error.message : `it exited ${r.status ?? r.signal}`})`;
  const lines = r.stdout.split('\n');
  const found = names.find((x, i) => lines[i] !== `${x} missing`);
  return found ?? null;
};

const sibling = path.join(here, 'cli.mjs');
if (args[0] === 'bash-ok') await run(sibling, false);
else {
  // asked of this file's folder, never of the caller's repo (git sets GIT_DIR for a hook and rebase --exec)
  const scriptGit = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE'].includes(k)));
  let common = null, top = null;
  try { [common, top] = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir', '--show-toplevel'], { cwd: here, env: scriptGit, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n'); } catch {}
  const kitMain = common && path.join(path.dirname(common), 'docs', 'devteam');
  // where today's guard runs this copy, the launcher runs the cli.mjs beside it; a copy inside another checkout
  // goes to its own cli.mjs too, whose guard refuses it (or prints help) as the single file did
  const own = top && real(path.join(top, 'docs', 'devteam', 'scripts')) === real(here);
  if (!kitMain || !own || process.env.DEVTEAM_OWN_KIT || !fs.existsSync(path.join(kitMain, 'project'))) await run(sibling, false);
  else await launch(kitMain, scriptGit);
}

function launch(kitMain, gitEnv) {
  const mainScript = path.join(kitMain, 'scripts', 'devteam.mjs');
  const mainCli = path.join(kitMain, 'scripts', 'cli.mjs');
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
  // run calls it with the file it is about to load: from a worktree whose own kit differs from that file's, say so
  const handOver = (target) => {
    if (real(here) === real(path.join(kitMain, 'scripts')) || !isFile(sibling) || sameScripts(here, path.dirname(target))) return;
    say(`this checkout's kit (${sibling}) differs from the main checkout's (${target}), so the command goes to the main checkout's; DEVTEAM_OWN_KIT=1 runs this one`);
  };
  // main's devteam.mjs once it is the launcher; while it is still the single file (a layout-2 pin fetched, not yet
  // pulled) the kit's restarts keep the launcher this command named, which follows main's pin
  const as = isFile(mainScript) && marked(mainScript) ? mainScript : undefined;
  const c = plainPin(kitMain, gitEnv) ?? committedPin(kitMain, gitEnv);
  // layout 1, or no pin: main's single file, or main's cli.mjs where main's devteam.mjs is a launcher
  const one = () => (isFile(mainScript) && !marked(mainScript) ? run(mainScript, false, mainScript, handOver) : run(mainCli, true, as, handOver));
  const unreadable = pinUnreadable(c, kitMain);
  if (unreadable) {
    // main can't be read (no ref, or a setting it can't use) and no pin is there to read (kit-1749): main's kit runs,
    // as it would with no pin, and says what it says. A pin file that is there, or a git that failed, is refused.
    // every branch main could be: main, and the working file's (committedPin's own refs resolved to nothing, or it
    // read the settings at origin/HEAD or one of these)
    let w;
    try { w = JSON.parse(fs.readFileSync(path.join(kitMain, 'project', 'settings.md'), 'utf8').match(/```json devteam\s*\n([\s\S]*?)\n```/)?.[1] ?? '{}')?.main_branch; } catch {}
    const there = c.bad || c.refs ? pinThere(kitMain, gitEnv, ['main', w]) : '';
    if (there === null) return one();
    say(there ? `${unreadable}. ${there} is there, so no other kit runs in its place` : unreadable);
    process.exit(1);
  }
  const pinFile = `${c.ref}:docs/devteam/package.json`;
  const fix = `merge a valid pair into main (devteam.mjs package pin <tag>), or revert the commit that changed it`;
  const parse = (t) => { if (typeof t !== 'string' || t.length > (4 << 20)) return null; try { return JSON.parse(t); } catch { return null; } };
  if (c.pj === null) return one();
  const pin = parse(c.pj);
  const deps = pin && typeof pin.dependencies === 'object' && pin.dependencies ? Object.entries(pin.dependencies) : [];
  const layout = pin?.devteam?.layout;
  const [name, version] = deps.length === 1 ? deps[0] : [null, null];
  if (!pin || deps.length !== 1 || ![1, 2].includes(layout) || !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name) || typeof version !== 'string' || !/^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(version)) {
    say(`main's pin (${pinFile}) can't be read: it must name one package, its version and devteam.layout 1 or 2; nothing ran. Fix: ${fix}`);
    process.exit(1);
  }
  if (layout === 1) return one();
  // layout 2: main's verified install of exactly this pin
  const lock = parse(c.lk);
  const integrity = lock?.packages?.[`node_modules/${name}`]?.integrity;
  const want = typeof integrity === 'string' && /^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity) ? `${version}-${Buffer.from(integrity.slice(7), 'base64').toString('hex').slice(0, 12)}` : null;
  const kit = path.join(kitMain, '.kit');
  // { target } when .kit/current is main's pin, verified and runnable, else { why }
  const ready = () => {
    if (!want) return { why: `main's lockfile names no sha512 integrity for ${name}` };
    // kit-install@1: .kit is a real folder; current a symlink to one folder's name, or a file of that name and
    // one newline (at most 64 bytes); anything else is no current
    let ks;
    try { ks = fs.lstatSync(kit); } catch {}
    if (!ks?.isDirectory()) return { why: ks ? '.kit is not a real folder' : 'there is no install (.kit is missing)' };
    const cur = path.join(kit, 'current');
    let st, folder;
    try { st = fs.lstatSync(cur); } catch { return { why: 'there is no install (.kit/current is missing)' }; }
    try { folder = st.isSymbolicLink() ? fs.readlinkSync(cur) : st.isFile() && st.size <= 64 ? (head(cur, 64) ?? '').replace(/\n$/, '') : ''; } catch { folder = ''; }
    if (folder !== want) return { why: `.kit/current is ${JSON.stringify(folder.slice(0, 80))}, not main's pin ${want}` };
    const dir = path.join(kit, want);
    let ds;
    try { ds = fs.lstatSync(dir); } catch {}
    if (!ds?.isDirectory()) return { why: `.kit/${want} is not a folder` };
    const rec = json(path.join(dir, 'verified.json'));
    if (!(rec?.v === 1 && rec.name === name && rec.version === version && rec.layout === 2 && rec.integrity === integrity && rec.integrity_ok === true && rec.provenance_ok === true)) return { why: `.kit/${want} is not verified (its verified.json is missing, or doesn't record both checks passing for this pin)` };
    const parts = name.split('/');
    const pkg = json(path.join(dir, 'node_modules', ...parts, 'package.json'));
    if (!(pkg?.name === name && pkg.version === version && pkg.devteam?.layout === 2)) return { why: `.kit/${want}'s package isn't ${name}@${version} of layout 2` };
    // the exact real path kit-892's guard honours: <real .kit>/<want>/node_modules/<name>/docs/devteam/scripts/cli.mjs
    const target = path.join(real(kit), want, 'node_modules', ...parts, 'docs', 'devteam', 'scripts', 'cli.mjs');
    if (!isFile(target)) return { why: `.kit/${want} has no docs/devteam/scripts/cli.mjs` };
    if (real(target) !== target) return { why: `.kit/${want}'s cli.mjs is a link or under one` };
    return { target };
  };
  let r = ready();
  if (r.target) return run(r.target, true, as, handOver);
  const before = r.why;
  say(`main pins ${name}@${version} (layout 2), but ${before}: installing it first (node ${mainCli} package install)`);
  let out = '', status = null;
  if (!isFile(mainCli) || marked(mainCli)) out = `main's ${mainCli} is ${isFile(mainCli) ? 'a launcher' : 'missing'}`;
  else {
    const env = { ...process.env };
    delete env.DEVTEAM_LAUNCHED;
    const x = spawnSync(process.execPath, [mainCli, 'package', 'install'], { cwd: path.dirname(path.dirname(kitMain)), env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20, timeout: 30 * 60000 });
    if (x.stdout) process.stderr.write(x.stdout);
    if (x.stderr) process.stderr.write(x.stderr);
    status = x.status;
    out = x.error ? `it didn't finish (${x.error.code ?? x.error.message})` : status === 0 ? '' : `it exited ${status ?? x.signal}: ${((x.stderr || x.stdout || '').trim().split('\n').filter(Boolean).pop() ?? '').slice(0, 300)}`;
  }
  // checked again after every install step that ran: an exit 2 has switched .kit and failed only the hub
  r = !isFile(mainCli) || marked(mainCli) ? { why: before } : ready();
  if (r.target) return run(r.target, true, as, handOver);
  say(`can't run ${name}@${version}, which main pins (layout 2); nothing ran. ${out ? `The install failed: ${out}` : `After the install, ${r.why}`}. Fix: once its cause is fixed, run the command again (it installs first), or run node ${mainCli} package install yourself; as break-glass, when the CLI can't run at all, revert R's sync on main with git, which bypasses merge, so report it to the owner as an incident at once.`);
  process.exit(1);
}
