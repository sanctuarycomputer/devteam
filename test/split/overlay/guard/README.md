# guard (kit-892)

The re-exec guard and the kit watch see every module. Two parts of this live in other areas' files, because those areas own what they change:

- **The guard** is the tree's entry, `load-time/files/docs/devteam/scripts/cli.mjs` (load-time owns the entry, ruling `m-20261126-175631334-supervisor`). It runs before any module loads, so a worktree whose modules can't load still reaches main's kit.
  - It keeps today's conditions: main has `project/`, `DEVTEAM_OWN_KIT` is unset, and the "checkout's own" check.
  - It runs this copy for main's own `cli.mjs`, by path. It also runs this copy for main's install: this process's own file, by its exact real path and by that path alone (marker or not, since what the install starts again carries none), is `<real main docs/devteam>/.kit/<one folder>/node_modules/<the package main's pin names>/docs/devteam/scripts/cli.mjs`, kit-install@1's tree: no prefix, no `..`, no symlink out of `.kit/` (rulings `d-20261201-085536685-supervisor`, `d-20261201-115640934-supervisor`). That install runs for every command: it is main's kit, so the "not its checkout's own" check doesn't refuse it. The marker itself is never read: it is dropped from the environment.
  - Otherwise it re-runs main's `docs/devteam/scripts/devteam.mjs`, never main's `cli.mjs`, when main pins a package (`docs/devteam/package.json`) or when any `scripts/**/*.mjs` differs from main's or can't be read (fail closed).
  - A load error on main's kit is retried once, a second later. The guard passes `DEVTEAM_LOAD_RETRY`, a file path. Main's `cli.mjs`, on a load error, creates that file and exits 87, a status nothing else in the kit uses. The guard retries only on both, so a load error in a process main's kit started can't re-run a finished command. A launcher between them must pass its child's exit status through.
- **The kit watch** (a running dashboard restarts on a kit change).
  - `overrides/kitPrint.mjs` prints what `kitWatched(self)` names, plus every `*.mjs` under `self`'s scripts folder: the entry, the shim and `lib/**`, with no dot folders and no `node_modules`. So a change to any module restarts the dashboard, as a change to the single file did. A dashboard whose own file is inside main's `.kit/` (main's install, which the launcher runs) also prints main's `docs/devteam/scripts/devteam.mjs`, the file that picks what runs (kit-1124): a pulled revert of R's sync makes it the single file again, which the install's own files never show, so the dashboard restarts and the launcher (or the loop) runs main's single file. On a layout-2 bump that file (the launcher) doesn't change, so a bump restarts through `.kit/current` alone, as before; every other dashboard prints exactly what it did. The restart line names it relative to the install, as `kitPrintDiff` names every file: `../../../../../../../scripts/devteam.mjs`. `kitWatched` stays apps-serve's override (kit-984), and `watchTick`'s two equal polls are unchanged (ruling `m-20261127-122842676-supervisor`).
  - load-time's `restart-check` rule (load-time owns `cmdDashboard`'s rewrite) has the check before a restart load every module in a child process: `node --check` of each top-level `.mjs`, then an import of each `lib/**/*.mjs`. A module that parses but can't load blocks the restart, and the message names it: `kit files changed but the kit does not load: scripts/<file>: <first line>`. A top-level file that doesn't parse keeps today's message, `kit files changed but scripts/<file> does not parse: <first line>`.
- **The `guard` rule** is in `load-time/rules.mjs`. It runs after `entry`. It takes the source's Node check and re-exec guard out of the modules, each with its comment lines, since the entry holds both.

**The pin.** `GUARD_PIN` in `load-time/rules.mjs` is the sha256 of the two statements as the split makes them after `entry`, joined by a newline: the original, recorded below.
- When main changes either one, or its comment, the rule refuses (`the original changed: it is now sha256:<new>, files/cli.mjs was written against sha256:<pin>`) and removes nothing. The split still writes the tree and exits 0, but reports it stale, and every check that needs `stale: []` fails (G11, G16, load-time's T2, the parity jobs), so that tree never ships. It must not run either: it holds both guards, and they re-run each other (mutant M15). `test/split-guard.test.mjs` G16 holds the refusal.

To remake the guard:
1. Print the new original and its hash, by the rule's own reading, never by hand. Run this from the kit checkout:
   `node --input-type=module -e "const c=await import('node:crypto'), fs=await import('node:fs'), r=await import(process.cwd()+'/test/split/overlay/load-time/rules.mjs'); const s=fs.readFileSync('docs/devteam/scripts/devteam.mjs','utf8').split('\n'), a=s.indexOf('// ===== 1. helpers ====='), b=s.findIndex((l)=>l.startsWith('const groupBy = ')), L='docs/devteam/scripts/lib'; const m={[L+'/base.mjs']:'/* imports start */\n/* imports end */\n'+s.slice(a,b+1).join('\n')+'\n',[L+'/state.mjs']:'/* imports start */\n/* imports end */\nexport const s = 1;\n'}; const v={modules:()=>Object.keys(m).map((file)=>({file,source:'x'})),read:(f)=>m[f]??null,write:(f,t)=>{m[f]=t;}}; r.rules.find((x)=>x.name==='entry').apply(v); const [n,g]=r.guardStatements(v).map((f)=>f[0]), t=r.guardText(n)+'\n'+r.guardText(g); console.log(c.createHash('sha256').update(t).digest('hex')); console.log(t)"`
2. Carry any change in it into `load-time/files/docs/devteam/scripts/cli.mjs`'s guard.
3. Put the new hash in `GUARD_PIN` and the new original below.

**`kitPrint`'s pin.** Line 1 of `overrides/kitPrint.mjs` is `// override kitPrint sha256:<hash>`. The hash is of `kitPrint`'s item as the split makes it, recorded below. When main changes it, the override goes stale (`the original changed: it is now sha256:<new>`). To remake it, carry the change into the override, then put the new hash on line 1 and the new original below. Print both by the split's own reading, never by hand:
`node --input-type=module -e "const {findDecl,hash}=await import('./test/split/lib/overlay.mjs'); const fs=await import('node:fs'); const d=findDecl(fs.readFileSync('docs/devteam/scripts/devteam.mjs','utf8'),'kitPrint'); console.log(hash(d.text)); console.log(d.text)"`

`test/split-guard.test.mjs` checks it all: the guard (G1-G8, G3b, G3c, G7b, G12-G16) and the kit watch (G9-G11, G17, G17b).

## The original

The two statements `GUARD_PIN` pins (sha256 `ea248e78e9490f0a4e85d2dd0e3bdc4ddbe7195164f4678c1784353211c94d0a`):

```js
// Projects pin their own Node (asdf, nvm), and the dashboard reruns this file with that Node, so
// say plainly when it is too old instead of failing mid-command. Use nothing newer than Node 18.
if (Number(process.versions.node.split('.')[0]) < 18) {
  process.stderr.write(`devteam: needs Node 18 or newer; this is ${process.version} (check the project's .tool-versions, .nvmrc or .node-version)\n`);
  process.exit(1);
}
// A worktree's branch carries the kit as it was when the branch forked, but every session writes the
// one live log and answers to the rules on main, so in a project the main checkout's copy runs: a
// worker on an old branch otherwise gets old commands (an "unknown command" for one the docs name)
// and folds the log by old rules. Only where the main checkout holds a project (not the kit's own
// repo, whose worktrees are where the kit is changed); DEVTEAM_OWN_KIT=1 runs this copy anyway.
{
  const self = ENTRY;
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
  const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
  if (top && cmd && !['help', '--help'].includes(cmd) && real(path.join(top, 'docs', 'devteam', 'scripts')) !== real(path.dirname(self))) {
    process.stderr.write(`devteam: this kit (${self}) is not its checkout's own (${path.join(top, 'docs', 'devteam')}): a copy inside another repo can't run against that repo's home; give the copy a repo of its own (git init)\n`);
    process.exit(1);
  }
  const kitMain = common && path.join(path.dirname(common), 'docs', 'devteam');
  const mainScript = kitMain && path.join(kitMain, 'scripts', 'devteam.mjs');
  if (mainScript && !process.env.DEVTEAM_OWN_KIT && path.resolve(mainScript) !== path.resolve(self) && fs.existsSync(path.join(kitMain, 'project')) && fs.existsSync(mainScript) && fs.readFileSync(mainScript, 'utf8') !== fs.readFileSync(self, 'utf8')) {
    const r = spawnSync(process.execPath, [mainScript, ...process.argv.slice(2)], { stdio: 'inherit' });
    process.exit(r.status ?? 1);
  }
}
```

`kitPrint`, as the split makes it, which `overrides/kitPrint.mjs`'s line 1 pins:

```js
function kitPrint(self, prev = new Map()) {
  const print = new Map();
  for (const f of kitWatched(self)) {
    let st;
    try { st = fs.statSync(f); } catch { continue; }
    const was = prev.get(f);
    if (was && was.size === st.size && was.mtime === st.mtimeMs) { print.set(f, was); continue; }
    let sha;
    try { sha = sha256(fs.readFileSync(f)); } catch { continue; }
    print.set(f, { size: st.size, mtime: st.mtimeMs, sha });
  }
  return print;
}
```
