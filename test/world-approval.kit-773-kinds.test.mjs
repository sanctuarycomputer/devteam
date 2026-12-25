// The owner approves each version of project/self.md and project/exterior.md as with the strategy
// (kit-138): ask pins the draft's text and names its one chore, and check-pr and merge land a change
// to either file only under the owner's answered question of that file's own class.
// This part: kit-773, each owner file that is a symlink, a submodule or a folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './lib/kit-1204-world-approval.mjs';

const { P, FILES, refused, re, world, checks, write } = await setup();

for (const k of ['strategy', 'self', 'exterior']) {
  const { rel } = FILES[k];

  test(`kit-773: ${rel} that is a symlink, a submodule or a folder is refused, whatever the owner answered`, () => {
    const W = world(`wa-plain-${k}`);
    const { chore, merge, checkPr, answered, old, g } = W;
    const { check, none } = checks();
    try {
      const kinds = [
        ['symlink', 'a symlink', (w) => { write(path.join(w, `${P}/designs/n.md`), `# ${k}\n\nRead through a link.\n`); fs.rmSync(path.join(w, rel), { force: true }); fs.symlinkSync('designs/n.md', path.join(w, rel)); }],
        ['gitlink', 'a submodule', (w) => { const d = path.join(w, rel); fs.rmSync(d, { force: true }); fs.mkdirSync(d, { recursive: true }); g(['init', '-q'], d); g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'sub'], d); }],
        ['folder', 'a folder', (w) => { fs.rmSync(path.join(w, rel), { force: true }); write(path.join(w, rel, 'x.md'), `# ${k}\n\nA folder.\n`); }],
      ];
      for (const [slug, words, change] of kinds) {
        const sha = chore(slug, change);
        const yes = answered(k, slug);
        const says = new RegExp(`${re(rel)} is ${words} at the head, not a plain file`);
        check(() => refused(merge(slug, yes), says, `kit-773 DW1 ${slug} under the owner's yes, merge`));
        check(() => refused(checkPr(`chore-${slug}`, sha, yes), says, `kit-773 DW1 ${slug} under the owner's yes, check-pr`));
        // check-pr with no --approved warns, its exit as for a notes-only chore (kit-138's ruling A)
        if (slug === 'symlink') check(() => { const r = checkPr(`chore-${slug}`, sha); assert.match(r.text, new RegExp(`warn: ${says.source}`), `kit-773 DW1 ${slug}, check-pr with no answer warns`); });
      }
      // already a symlink on main: a PR that changes only what it points at is refused too
      write(path.join(old, `${P}/designs/n.md`), 'On main.\n');
      fs.rmSync(path.join(old, rel), { force: true });
      fs.symlinkSync('designs/n.md', path.join(old, rel));
      g(['add', '-A'], old); g(['commit', '-qm', 'main: a link'], old); g(['push', '-q', 'origin', 'main'], old);
      const tsha = chore('target', (w) => write(path.join(w, `${P}/designs/n.md`), 'Words the owner never saw.\n'));
      check(() => refused(merge('target'), new RegExp(`${re(rel)} is a symlink at the head, not a plain file`), 'kit-773 DW1 a symlink on main, its target changed, merge'));
      check(() => refused(checkPr('chore-target', tsha, W.other(null)), new RegExp(`${re(rel)} is a symlink at the head, not a plain file`), 'kit-773 DW1 a symlink on main, its target changed, check-pr --approved'));
      none();
    } finally { W.done(); }
  });
}
