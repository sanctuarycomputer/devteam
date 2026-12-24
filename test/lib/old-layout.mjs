// kit-1859: an old-layout kit, for a fixture that copies the kit and means layout 1. In the split tree the kit's
// devteam.mjs is the launcher (its second line the marker, kit-package@1), so a copy of it is a layout-2 kit: merge's
// pinCheck counts a sync as a launcher sync when its tag or the PR's own devteam.mjs carries the marker. oldLayout
// puts an unmarked devteam.mjs in its place that loads the cli.mjs beside it, as the single file ran (cli.mjs's guard
// lets main's own cli.mjs run). Stripping the marker alone won't do: an unmarked launcher runs main's devteam.mjs,
// which is itself. At the source the kit's devteam.mjs is the single file, unmarked, and nothing changes.
// Never for bareProject's callers at large: most tree tests mean the real launcher.
import fs from 'node:fs';
import path from 'node:path';
import { cliRead } from './cli-source.mjs';

export const MARK = '// devteam-launcher: kit-package@1';
export const OLD_LAYOUT = "#!/usr/bin/env node\n// devteam, an old-layout kit (a test fixture's, kit-1859): the cli.mjs beside this file, as the single file ran\nawait import('./cli.mjs');\n";

// In the repo or folder at root (its docs/devteam/scripts/devteam.mjs): where that file carries the launcher's marker,
// write OLD_LAYOUT in its place and return the launcher's text, or throw, changing nothing, when no cli.mjs is beside
// it; where it carries no marker (the source's single file), change nothing and return null.
export function oldLayout(root) {
  const scripts = path.join(root, 'docs', 'devteam', 'scripts');
  const f = path.join(scripts, 'devteam.mjs');
  const text = cliRead(fs.readFileSync, fs, f, 'utf8');
  if (text.split('\n')[1] !== MARK) return null;
  if (!fs.existsSync(path.join(scripts, 'cli.mjs'))) throw new Error(`oldLayout: ${f} is a launcher with no cli.mjs beside it`);
  fs.writeFileSync(f, OLD_LAYOUT);
  return text;
}
