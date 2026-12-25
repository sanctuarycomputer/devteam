import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { write } from './kit.mjs';
import { editKit, editKitAll, singleScript } from './kit-line.mjs';
import { cliRead } from './cli-source.mjs';

// The helpers test/owner-default-drift.test.mjs and its split files share, moved verbatim from test/owner-default-drift.test.mjs
// (kit-1205).

export const SUP = { DEVTEAM_ROLE: 'supervisor' };

export const SETTINGS = 'docs/devteam/project/settings.md';

export const SCRIPT = 'docs/devteam/scripts/devteam.mjs';

// the kit folder of a checkout, for kit-line's edits
export const kitOf = (dir) => path.join(dir, 'docs/devteam');

export const editSettings = (dir, fn) => {
  const f = path.join(dir, SETTINGS);
  const txt = cliRead(fs.readFileSync, fs, f, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const j = JSON.parse(m[1]);
  fn(j);
  fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
};

export const onMain = (F, fn) => {
  editSettings(F.old, fn);
  F.g(['commit', '-qam', 'settings on main'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
};

// A chore branch off origin/main (or from) with this edit to the working copy, pushed, with its PR body.
export function chore(F, slug, edit, from = 'origin/main') {
  const { old, g } = F;
  const w = path.join(old, '.worktrees', `chore-${slug}`);
  g(['worktree', 'add', '-q', '-b', `chore-${slug}`, w, from], old);
  edit(w);
  g(['add', '-A'], w);
  g(['commit', '-qm', slug], w);
  g(['push', '-q', 'origin', `chore-${slug}`], w);
  g(['worktree', 'remove', '--force', w], old);
  write(path.join(old, `docs/devteam/run/pr/chore-${slug}.md`), `# chore-${slug}: x\n\n## One-way doors\n\nNone.\n`);
}

export const merge = (F, slug, ...extra) => { const r = F.run(F.old, ['merge', '--chore', slug, '--dry-run', ...extra], SUP); return { status: r.status, text: `${r.out}\n${r.err}` }; };

export const ask = (F, cls) => { const q = F.ok(F.old, ['ask', '--question', 'Take the new default?', '--recommendation', 'yes', '--class', cls, '--reasons', 'owner-only'], SUP); F.ok(F.old, ['answer', q, 'yes']); return q; };

// lines of the kit swapped for others (kit-line@1: each in the one script that has it; nothing written unless all are found)
export const kitEdit = (...pairs) => (w) => { editKitAll(kitOf(w), pairs.flatMap((p, i) => (i % 2 ? [] : [[p, pairs[i + 1]]]))); };

// A sync's copy: the kit files the tag changed since the release before it, byte for byte.
export const copyRelease = (up, from, tag, w) => {
  const git = (args) => execFileSync('git', args, { cwd: up, maxBuffer: 64 * 1024 * 1024 });
  for (const f of String(git(['diff', '--name-only', from, tag, '--', 'docs/devteam'])).split('\n').filter(Boolean)) write(path.join(w, f), git(['show', `${tag}:${f}`]));
};

// An upstream whose releases are this kit: v0.2.0 as the instance has it, v0.2.1 moving a default
// the supervisor owns (stale_after_minutes), v0.3.0 also moving the owner's alpha. main is on
// v0.2.0, under upstream_sync "adopt", the setting init writes.
export function upstream(F) {
  const up = path.join(F.base, 'upstream');
  const g = (args) => F.g(args, up);
  fs.mkdirSync(up);
  g(['init', '-q', '-b', 'main']);
  g(['config', 'user.email', 't@t']);
  g(['config', 'user.name', 't']);
  const kit = kitOf(F.old);
  singleScript(kit); // releases from before the launcher, so no sync of them must pin a package; onMain commits it
  fs.cpSync(kit, path.join(up, 'docs/devteam'), { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
  g(['add', '-A']);
  g(['commit', '-qm', 'the release this instance is on']);
  g(['tag', 'v0.2.0']);
  editKit(kitOf(up), '\n  stale_after_minutes: 30,\n', '\n  stale_after_minutes: 31,\n');
  g(['commit', '-qam', 'a supervisor default moves']);
  g(['tag', 'v0.2.1']);
  editKit(kitOf(up), '\n  alpha: true,\n', '\n  alpha: false,\n');
  g(['commit', '-qam', 'an owner default moves']);
  g(['tag', 'v0.3.0']);
  onMain(F, (j) => { j.upstream_repo = up; j.upstream_base = 'v0.2.0'; j.upstream_sync = 'adopt'; delete j.alpha; });
  // a sync PR: the kit files of this tag, verbatim, and upstream_base set to it
  return (tag) => chore(F, `devteam-sync-${tag}`, (w) => {
    copyRelease(up, 'v0.2.0', tag, w);
    editSettings(w, (j) => { j.upstream_base = tag; });
  });
}
