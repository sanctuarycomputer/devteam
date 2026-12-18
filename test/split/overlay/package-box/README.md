# package-box (kit-968)

From R, the box image runs the hub and its own commands from the stamped release's verified install (`kit-package-dist` C5, `kit-install@1`). The install is kit-963's `/opt/devteam/alpha`, one install for both (ruling `m-20261129-102344898` Q1). This area holds two patches, each made with `git diff -U3 --full-index` from an edited copy of the tree's file, and nothing else.

- **`patches/dockerfile-package-box.patch`** applies to `cloud/Dockerfile` after `gateway/`'s patch (folder name order, kit-899):
  - The `hub.html` copy goes, because the tree deletes the page (pages-docs).
  - `ENV DEVTEAM_HUB_APP` names the install's hub app, which the tree's gateway reads (apps-gateway, kit-1021).
  - The hub's window, the minute loop's `pane-state` and `limit-state`, the boot's `boot-notice`, and `box-recover`, `box-status`, `box-tell`, `box-alert`, `box-events` and `box-thread` run `/opt/devteam/cli.mjs`.
  - That is a link that a RUN after the alpha step makes. It names the install's `scripts/cli.mjs` (layout 2) or `scripts/devteam.mjs` (layout 1, the whole script). It does so only when `/opt/devteam/alpha/verified.json` is v1, says both checks passed, and names `@sanctuarycomputer/devteam` at the stamp, and the entry is a file inside the install.
  - Anything else names the kit's own entry: `/opt/devteam/kit/scripts/cli.mjs` where it is a file (the tree's; its `devteam.mjs` becomes the launcher with kit-966), else `devteam.mjs`. The build log says why. The RUN never fails the build: a release-prep PR builds a stamp that isn't published yet.
  - `/opt/devteam/kit` and the alpha step (its lines and its comment, kit-1059's) are as on main.
  - The new block sits after the blank line that follows the alpha step and before `VOLUME` (ruling `m-20261129-102915047`). The hunk's 3 context lines above it are the alpha RUN's last two lines (its `|| echo` and its `chown`) and that blank line, never the install command or the comment above it.
- **`patches/box-image-yml.patch`** applies to `.github/workflows/box-image.yml` after `apps-serve/`'s patch:
  - `holder_in` takes the hub as `/opt/devteam/cli.mjs hub`.
  - A new `from_install_in` requires the link's real path to be under `/opt/devteam/alpha/node_modules/` when the image has the install, else to be the kit's entry.
  - The first hub step prints `the hub runs <path>` and requires `DEVTEAM_HUB_APP` in the gateway's environment, read as gw (root has no CAP_SYS_PTRACE).
  - Every other step is as before.

**When a patch goes stale** (main changed the lines around it, or the earlier area's patch changed), `test/split-box.test.mjs` skips the checks that read that file and names the drift, and the parity run reports it. To remake it:
1. Split HEAD with every area but this one.
2. Copy the tree's file into a scratch git repo and commit it.
3. Make the same edits.
4. Run `git diff -U3 --full-index -- <file>` into the patch.

The Dockerfile's last hunk keeps `-U3` (ruling `m-20261129-185115248`): an edit to the alpha RUN's last two lines (kit-1059's) makes this patch fail as stale, loudly, and the editor remakes it. A narrower hunk would apply silently over changed lines, which is worse. The install line and the comment above it stay out of every hunk's context.

**Carry-overs** (tree tests that pin today's paths, `cutover-tree@1`; never edits here):
- `test/machine.box-pins.changed.test.mjs`'s set of `scripts/devteam.mjs` commands.
- `test/machine.box.test.mjs`'s `hub_window` command (80 and 161).
- The same file's minute-loop swap (879).

`test/split-box.test.mjs` checks all of it (B1 to B5).
