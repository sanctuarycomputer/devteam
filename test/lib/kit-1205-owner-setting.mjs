import fs from 'node:fs';
import path from 'node:path';
import { kit } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

// The helpers test/owner-setting.test.mjs and its split files share, moved verbatim from test/owner-setting.test.mjs
// (kit-1205).

export const SUP = { DEVTEAM_ROLE: 'supervisor' };

// Every log line here, in every file of run/log.
export const logLines = (F) => { const dir = path.join(F.old, 'docs/devteam/run/log'); return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))) : []; };

export const DASH = { DEVTEAM_CHANNEL: 'dashboard' };

export const ownerKeys = () => [...cliRead(fs.readFileSync, fs, path.join(kit, 'scripts/devteam.mjs'), 'utf8').match(/const OWNER_SETTINGS = \{([\s\S]*?)\};/)[1].matchAll(/([a-z_]+):/g)].map((m) => m[1]);

export const choreWt = (F) => path.join(F.old, '.worktrees/chore-settings');

// the PR file merge --chore reads, as link-edits.test.mjs writes it
export const prFile = (F, title) => { fs.mkdirSync(path.join(F.old, 'docs/devteam/run/pr'), { recursive: true }); fs.writeFileSync(path.join(F.old, 'docs/devteam/run/pr/chore-settings.md'), `# chore-settings: ${title}\n\n## One-way doors\n\nNone.\n`); };

// after a settings chore merged: the next one starts afresh from main (plan Task 0's fixture note)
export const clearChore = (F) => { F.g(['worktree', 'remove', '--force', choreWt(F)], F.old); F.g(['branch', '-D', 'chore-settings'], F.old); };
