# load-time (kit-891)

In the tree, the CLI's modules do no work while they load (`cutover-tree@1`, then `cli-modules@1`). `cli.mjs` runs the Node check and the re-exec guard (kit-892), then imports `lib/state.mjs` and `lib/dispatch.mjs` (and through them every module), then runs `await init();` and `dispatch();`. `rules.mjs` has six rules, applied in this order, each one seeing what the ones before it wrote:

1. **`entry`:** every `fileURLToPath(import.meta.url)` in code under `lib/` becomes `ENTRY`, the path of `cli.mjs`, which `lib/state.mjs` exports. A comment or a string is left alone. Each item gets one site: `N uses of fileURLToPath(import.meta.url) -> ENTRY`, or `(head) N use -> ENTRY`.
2. **`guard`** (kit-892): the source's Node check and re-exec guard, each with the comment lines above it, leave the modules: the entry (`files/docs/devteam/scripts/cli.mjs`) holds them, rewritten to see every module. It runs after `entry`. It is pinned (`GUARD_PIN`), so a guard changed on main refuses and goes stale here. `../guard/README.md` gives the original and the re-pin steps.
3. **`init`:** load-time work moves into `export async function init()` in `lib/state.mjs`, in source order. What moves:
   - every top-level statement outside the dispatch;
   - the values the design names (`NAMED`: argv and its flags, `REPLY_FD`, and the locations `here` through `runDir`);
   - anything that spawns, writes, prints, exits or reads `process.argv` while it loads;
   - to a fixed point, anything that reads a moved name or reaches into another module while it loads.

   A moved declaration keeps its name: `export let X;` in state, assigned only by `init()`. The argv block (`argv` through `flagNum`) moves whole. `init()` is async because the `bash-ok` hook's fast path awaits its stdin. It runs synchronously up to its first `await`, and only that path reaches one.

   **What it keeps** (kit-1123): the names in `KEPT`, today `SETTINGS_DEFAULTS` alone. kit-978's reader (`ownerSettingsChanged`) reads that declaration as text and never runs it: `const` or `export const` literal data, in exactly one `scripts/**/*.mjs`. One that reads a const of another module would move. Unless it has a module of its own (below), it goes to `lib/state.mjs` instead, as written, as `export const`, at the place its `export let` would have taken (the source's order, which `--verify` checks), with no line in `init()`. The fixed point still counts the name as one only init assigns, so whatever reads it while loading moves into `init()` as before. The rule is refused as a whole when a kept declaration:
   - is no `const` of one name (a destructuring is not one);
   - would read, from state, a name only init assigns, or any binding of another module, a function declaration's name included;
   - would read a state name declared after its place: a later const, or `ENTRY` or `init`, which the rule appends after everything else;
   - does work only init may do while it loads (printing, exiting, spawning, writing a file, reading `process.argv`), as the load-time check finds it.

   A kept name that doesn't move (it reads nothing of another module) stays where the split put it.

   **Its own module** (kit-1842): the manifest gives `SETTINGS_DEFAULTS` `lib/settings-defaults.mjs`. When all it reads of other modules is literal consts of state's (one line: a string with no escape, a number, `true`, `false` or `null`, and perhaps a comment after it; today `KIT_UPSTREAM`), those move in above it, unchanged, and the report lists each. It then reads nothing of another module, so it stays, and `lib/state.mjs` keeps its lines for `init()`. The module imports nothing, so it is evaluated before every module that reads it, whatever the import cycle. When it reads anything else, nothing moves in and it goes to state as above.
4. **`dispatch`:** the `dispatch start` region's statements become `export function dispatch()`. The entry gets its two imports, then `await init();` and `dispatch();`.
5. **`setters`:** each top-level `let` that another module writes gets `export function setX(v) { return (X = v); }` beside it, and every such write becomes a call to it. `X = e` becomes `setX((e))`, `X op= e` becomes `setX(X op (e))`, `X ??= e` becomes `X ?? setX((e))`, and a destructuring statement goes through temporaries.
   - Writes are found by a parse: node's own acorn (`--expose-internals`), in one child process, with every name resolved to its scope.
   - Some writes are refused at their site and left as written:
     - `++`/`--`;
     - a destructuring used as a value;
     - a for-in/of target;
     - a local `setX` in scope;
     - a pattern whose default or computed key reads a name it writes;
     - a let whose setter's name is already taken, by a top-level name or a global such as `setTimeout`;
     - a write through a renamed import of the let from its owner (`import { X as Q } from './a.mjs'`, then `Q = 1`). A renamed import from any other module is no write to that let.
   - If acorn can't be loaded, the rule is refused as a whole and says so (`node's acorn (--expose-internals) failed: …`). Any other failure of the child is named `the writes child failed: …`.
6. **`restart-check`** (kit-892): in `lib/dashboard/server.mjs`'s `cmdDashboard`, the kit watch's check before a restart, `execFile(process.execPath, ['--check', self], …)`, becomes a child that runs `node --check` on each top-level `.mjs` and then imports every `lib/**/*.mjs`. A module that parses but can't load then blocks the restart. The message becomes `kit files changed but the kit does not load: scripts/<file>: <first line>`, with the file taken from the error's stack. A top-level `.mjs` that doesn't parse keeps today's wording, `kit files changed but scripts/<file> does not parse: <first line>` (the child writes all after `kit files changed but `), so `test/dashboard.kit-watch.test.mjs` holds in the tree. The rule refuses if either text is not in `cmdDashboard` exactly once. `../guard/README.md` gives the kit watch.

Then two checks run, after every area's rules. Whatever they refuse is reported stale, and the tree is still written.
- **`load-time`:** refuses any initializer or statement under `lib/` that, while its module loads, does one of these, directly or through a function of its own module it calls:
  - calls an imported function;
  - reads an imported `const`, `let` or `class`;
  - spawns, writes, prints, exits or reads `process.argv`.

  Referencing an imported function declaration (the COMMANDS tables) is allowed.
- **`shared-state`:** refuses every write left to another module's `let`, in any form, in every `lib/` module and in `cli.mjs`. A write through a renamed import names both the local and the let it is.

**kit-892** (ruling `m-20261126-175631334-supervisor`): the entry, `files/docs/devteam/scripts/cli.mjs`, is the Node check, the re-exec guard, then the modules' `import()`s, `await init();` and `dispatch();`. Its static imports are node built-ins only, so a module that can't load still reaches the guard. `init()` no longer holds the guard. Main's own `cli.mjs` runs its own code, so T7b's `DEVTEAM_OWN_KIT=1` is no longer needed in a main checkout. It is kept, because it does no harm.

**kit-1754:** before it imports the modules, the entry does two things that make a start faster and change nothing a command does. Both are off, without a word, on a Node that lacks them (before 22.15 and 22.8) or when setting them up fails.
- **`keepCompiled`** turns on Node's compile cache, in `devteam/compile/<kit>` under `~/.cache` (or `XDG_CACHE_HOME` when that is inside HOME). Node runs what it finds there, so every folder the kit made must be this user's with mode 0700, and every folder above, up to HOME, must be writable by no one else. The daily prune keeps it to 128 MiB (`compileCacheTrim`).
- **`quickImports`** answers the modules' relative imports of each other, about 1,500, with the URL Node would give, and gives a module that imports `node:http` a stand-in that loads it at the first use. The stand-in is a stopgap: it goes at the cutover, when the modules load http late themselves.

`test/split-start-up.test.mjs` holds both.

**kit-1960:** on every Node, the entry starts from one file: the modules joined, their imports of each other dropped and their node: imports gathered at the top, so Node loads one module instead of about 80. The joined file is kept in `devteam/one` under the same cache folder as `keepCompiled`'s, named by its key, a sha256 of what it was joined from (each module's path and bytes, and whether Node has `process.getBuiltinModule`, so a Node with it and one without each get their own file); its first line is the sha256 of the rest of the file and its second the key; beside it, each kit has a note, `kit-<16 hex>`, that tells a later start which file is its own from the modules' paths, sizes, inodes and change times, without reading them. The note is dated by the kernel, by the mtime of its temp file, made before the join reads the modules; a module changed at or after that date makes the note racy, and the modules are read and joined again, as git treats its index. Every hit checks the file's hash and key, and a use moves its time when that time is over an hour old, so starts within the hour that find the note and file as they were write nothing to the joined file or its notes: the 8 used last are kept, to the hour, and day-old temp files and month-old notes go.

Whatever the join can't prove safe falls back to `quickImports` and the modules as before (`keepCompiled` runs first on every start, joined or not), and says why once, in one line on stderr (`devteam: started from the modules, not one file: …`): a folder, file or note that is not this user's alone, or is a link, or not a file; a file whose hash or key doesn't match; an import or export form the join doesn't know, a dynamic import of anything but a `node:` name or a `pathToFileURL(…)` URL (joined, a relative one would resolve against the cache folder), a name a module imports that another doesn't export, a module outside `lib/`, or one it can't read. A joined file that fails to load, when the fault is its own text, gets a note so the next start doesn't try it again; a rewrite clears it. `DEVTEAM_ONE_FILE=off` skips the join, without a word, and makes no `one/` folder.

`test/split-start-up.old-node.test.mjs` holds the joined start. `test/split-start-up.test.mjs`'s `start()` sets `DEVTEAM_ONE_FILE=off`, so its S and K tests test the modules and the hook as before; only K6's four concurrent starts, spawned on their own, start from the joined file; K6 checks that they exit 0 with nothing on stderr, and that the next start's compile cache is under HOME's folder.

## What the checks can't see

`load-time` reads blanked code without a parser. `shared-state` and `setters` parse. The kit has none of the shapes below. Running the tree is what would catch them: T1 imports every module alone, and T7/T7b run commands.
- **A call through a reference:** a function passed to something not on the iteration list, a getter, or a tagged template of a const. If such a call throws or does builtin work, T1 fails. If it only reads an init-assigned `let`, it gets `undefined` and can pass silently, unless T7/T7b's commands run it.
- **State changed outside a binding:** `delete process.env.X`, the `stdout.write` patch, `Object.assign`, or a property write on a module's own `const`. Neither the check nor the fixed point tracks these. A load-time read that came after such a statement at the source now runs before it.
- **`locals()`:** it reads each item by regex. It can take a module's name for a local, and a load-time read of that name then goes unchecked. It can also take a local for the module's name, and then it refuses, loudly.
- **A write no parse sees:** `eval`, `new Function` or `with`. T5's scanner follows the same design as the child, so a scope mistake both share would pass both.
- **Setters change the order of writes** (spec-4 F1). A destructuring's targets are set after the whole pattern has run, so a pattern can change meaning with nothing refused:
  - a default that calls a function that reads a target: `[X, Y = rd()] = [1]`, with `rd = () => X`;
  - a getter on the source object that reads a target: `({ X, Y } = { X: 5, get Y() { return X; } })`;
  - a pattern that throws partway: at the source the targets before the throw are written, and rewritten none are.
- **Name inference:** `X = () => …` gives the function the name `X`. Once rewritten as `setX((() => …))`, its `.name` is `''`.
