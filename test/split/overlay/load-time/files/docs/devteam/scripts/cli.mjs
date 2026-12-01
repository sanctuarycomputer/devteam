#!/usr/bin/env node
// The CLI's entry (cutover-tree@1; written by test/split/overlay/load-time/files/, kit-892). In order: the Node
// check, the re-exec guard, then the modules (imported only now, so a worktree whose modules can't load still
// reaches main's kit), init() and the dispatch. Only node: built-ins above the imports.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Projects pin their own Node (asdf, nvm), and the dashboard reruns this file with that Node, so
// say plainly when it is too old instead of failing mid-command. Use nothing newer than Node 18.
if (Number(process.versions.node.split('.')[0]) < 18) {
  process.stderr.write(`devteam: needs Node 18 or newer; this is ${process.version} (check the project's .tool-versions, .nvmrc or .node-version)\n`);
  process.exit(1);
}

const self = fileURLToPath(import.meta.url);
// The launcher's marker (kit-package@1, F11-1): the cli.mjs it started. Honoured only by that very file, and
// only inside main's docs/devteam/.kit/ (an install). Read once and dropped, so nothing this process starts (a session in a worktree) inherits it.
const launched = process.env.DEVTEAM_LAUNCHED;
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
  if (top && cmd && !['help', '--help'].includes(cmd) && real(path.join(top, 'docs', 'devteam', 'scripts')) !== real(path.dirname(self))) {
    process.stderr.write(`devteam: this kit (${self}) is not its checkout's own (${path.join(top, 'docs', 'devteam')}): a copy inside another repo can't run against that repo's home; give the copy a repo of its own (git init)\n`);
    process.exit(1);
  }
  const kitMain = common && path.join(path.dirname(common), 'docs', 'devteam');
  if (!kitMain || process.env.DEVTEAM_OWN_KIT || !fs.existsSync(path.join(kitMain, 'project'))) return;
  const mainCli = path.join(kitMain, 'scripts', 'cli.mjs');
  // this process is main's kit: main's cli.mjs by its path, or the cli.mjs main's launcher started (the marker
  // names this very file, by real path) from an install: exactly <main's docs/devteam>/.kit/<one folder>/
  // docs/devteam/scripts/cli.mjs, real paths on both sides, so a symlink out of .kit/ is refused. Never back to
  // the launcher (F11-1). A marker naming any other file, main's cli.mjs included, is ignored: fails closed.
  const me = real(self);
  const isInstall = (p) => { const r = path.relative(path.join(real(kitMain), '.kit'), p).split(path.sep); return r.length === 5 && !['', '.', '..'].includes(r[0]) && r.slice(1).join('/') === 'docs/devteam/scripts/cli.mjs'; };
  if (me === real(mainCli) || (launched && real(launched) === me && isInstall(me))) return;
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

let init, dispatch;
try {
  ({ init } = await import('./lib/state.mjs'));
  ({ dispatch } = await import('./lib/dispatch.mjs'));
} catch (e) {
  if (loadRetry) { try { fs.writeFileSync(loadRetry, '', { flag: 'wx' }); process.exit(LOAD_FAILED); } catch {} }
  throw e;
}

await init();
dispatch();
