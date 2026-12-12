// The helpers test/owner-default-new-key.test.mjs and its .sync split share.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chore, editSettings, onMain, SCRIPT, swap } from './kit-1205-owner-default-drift.mjs';

export const CONSTITUTION = 'docs/devteam/governance/constitution.md';

// the release's script edit: add fresh_knob, the owner's, with default value
export const addKnob = (value) => (s) => swap(swap(s, '\n  alpha: true,\n', `\n  alpha: true,\n  fresh_knob: ${JSON.stringify(value)},\n`), '\nconst OWNER_SETTINGS = {\n', '\nconst OWNER_SETTINGS = {\n  fresh_knob: \'governance-edit\',\n');
// the release's script edit: rename the owner's alpha to name (default def, true as alpha's, the same class)
export const renameAlpha = (name, def = true) => (s) => swap(swap(s, '\n  alpha: true,\n', `\n  ${JSON.stringify(name)}: ${JSON.stringify(def)},\n`), " alpha: 'governance-edit',", ` ${JSON.stringify(name)}: 'governance-edit',`);
// the release's script edit: add a new owner key name, null by default (a second key, beside fresh_knob)
export const addOwnerKey = (name) => (s) => swap(swap(s, '\n  alpha: true,\n', `\n  alpha: true,\n  ${name}: null,\n`), '\nconst OWNER_SETTINGS = {\n', `\nconst OWNER_SETTINGS = {\n  ${name}: 'governance-edit',\n`);

// An upstream whose v0.2.0 is this instance's kit and whose v0.3.0 is the script edit (by default
// adding fresh_knob with default `value`); main on v0.2.0 under "adopt". Returns sync(edit, slug): a
// chore (chore-devteam-sync-v0.3.0 unless slug) that copies the tag's script verbatim, bumps
// upstream_base, then runs edit (settings, other files).
export function release(F, value = null, scriptEdit = addKnob(value)) {
  const up = path.join(F.base, 'upstream');
  const g = (args) => F.g(args, up);
  fs.mkdirSync(up);
  g(['init', '-q', '-b', 'main']);
  g(['config', 'user.email', 't@t']);
  g(['config', 'user.name', 't']);
  const kit = path.join(F.old, 'docs/devteam');
  fs.cpSync(kit, path.join(up, 'docs/devteam'), { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
  g(['add', '-A']);
  g(['commit', '-qm', 'the release this instance is on']);
  g(['tag', 'v0.2.0']);
  const script = path.join(up, SCRIPT);
  fs.writeFileSync(script, scriptEdit(fs.readFileSync(script, 'utf8')));
  g(['commit', '-qam', 'a new owner setting']);
  g(['tag', 'v0.3.0']);
  onMain(F, (j) => { j.upstream_repo = up; j.upstream_base = 'v0.2.0'; j.upstream_sync = 'adopt'; });
  return (edit = () => {}, slug = 'devteam-sync-v0.3.0') => chore(F, slug, (w) => {
    fs.writeFileSync(path.join(w, SCRIPT), execFileSync('git', ['show', `v0.3.0:${SCRIPT}`], { cwd: up, maxBuffer: 64 * 1024 * 1024 }));
    editSettings(w, (j) => { j.upstream_base = 'v0.3.0'; });
    edit(w);
  });
}
