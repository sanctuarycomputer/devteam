# package-launcher (kit-966)

From R, `docs/devteam/scripts/devteam.mjs` is the launcher (`kit-package@1`'s shim), the same bytes in the kit and in every instance. This area holds one file, `files/docs/devteam/scripts/devteam.mjs`, which the split writes over the tree's single file (kit-899's `files/`), and nothing else (kit-package-dist decision 11).

**Line 2 is the marker**, exactly `// devteam-launcher: kit-package@1` (`kit-install@1`). Merge's launcher-tag rule reads it in a tag's `devteam.mjs`, and the launcher refuses to start any file that carries it.

**What it runs.** It never runs devteam's code itself. It picks a file, starts it with the command's arguments, stdin, stdout and stderr, passes TERM and HUP on, and exits with its status (87 included, the guard's load retry). It decides only from the main checkout: main's `docs/devteam/package.json` (the pin and its `devteam.layout`) and lockfile (the integrity), as committed at `origin/<main_branch>`, else `<main_branch>` (the install step's order; `main_branch` read from `project/settings.md` as the kit reads it), and main's `.kit/current`, never its own checkout's. A repo with no commit yet has no pin.
1. **The cli.mjs beside it**, with no marker, where today's guard runs its own copy: `bash-ok` (the hook's fast path), a kit in no repo (a box image's), a checkout whose main has no `project/` (the kit's own repo and its worktrees, a test fixture), `DEVTEAM_OWN_KIT` set, or a copy that is not its checkout's own (whose guard then refuses it, or prints help, as the single file did).
2. **Main pins layout 2.** It runs main's install of exactly that pin: `.kit/<version>-<first 12 hex of the integrity's sha512>/node_modules/<name>/docs/devteam/scripts/cli.mjs`, by its real path, with `DEVTEAM_LAUNCHED` naming that path. The guard honours exactly that file (load-time's `cli.mjs`, ruling `d-20261201-115640934-supervisor`).
   - `current` must name that folder (a symlink, or a file of one line), the folder's `verified.json` must record this name, version, layout 2 and integrity with both checks `true`, and its package's `package.json` must be that name, version and layout 2.
   - Otherwise (no install, an older or other version, unverified) it runs `node <main>/docs/devteam/scripts/cli.mjs package install` in main's checkout, its output to stderr, then reads `current` again. Still not runnable, or the install failed: it exits 1, runs nothing, and says why, the version, and the fix (retry once the cause is fixed, or, as break-glass, revert R's sync on main with git and report it as an incident).
   - A pin that isn't one package, its version and layout 1 or 2 exits 1 with the fix: merge a valid pair into main (`devteam.mjs package pin <tag>`), or revert the commit that changed it.
   - A pin it can't read at all exits 1 with nothing run and the fix: neither ref resolves (fetch main, or set `main_branch`), a settings block or `main_branch` it can't read as committed, or in the working file where no commit has settings.md (correct it on main), or a git read that fails or finds something other than a file (run it again; a pin git reports missing is no pin). The guard refuses a file in main's `.kit/` with the same text.
3. **Main pins layout 1, or nothing.** Main's `devteam.mjs` when it is not a launcher (today's single file), with no marker; else main's `cli.mjs`, with `DEVTEAM_LAUNCHED` naming it, so it never runs the launcher again.

**C7's duty** (design decision 12). The install call, and every case that runs "the `cli.mjs` beside it" in main's checkout (`bash-ok`, the hook every session runs, among them), use main's copied `cli.mjs`, which every instance has from R's sync until C7. C7 must move them before it deletes the copied CLI.

**Known limits.**
- The launcher has no timeout on the command it runs (a dashboard runs for days) and doesn't refuse nesting: a session a launched dashboard starts runs the launcher again, as it should. A guard that didn't honour the install it starts would bounce; `test/split-launcher.test.mjs` and `test/split-guard.test.mjs` stop any such chain at 8 processes deep.
- An INT from a terminal reaches the whole group already, so the launcher ignores INT and leaves it to the kit.

`test/split-launcher.test.mjs` checks all of it against a generated tree.
