// The owner approves each version of project/self.md and project/exterior.md as with the strategy
// (kit-138): ask pins the draft's text and names its one chore, and check-pr and merge land a change
// to either file only under the owner's answered question of that file's own class.
// This part: kit-773's folded twins, the NFD spelling and the gate refusing on its own; kit-776's trailing dots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './lib/kit-1204-world-approval.mjs';

const { P, FILES, said, refused, caseBlind, re, world, checks, indexed, write, SUP } = await setup();

for (const k of ['strategy', 'self', 'exterior']) {
  const { rel } = FILES[k];

  test(`kit-773: a folded twin of ${rel} (long s, trailing dot, trailing space) is refused`, () => {
    const W = world(`wa-fold-${k}`);
    const { chore, merge } = W;
    const { check, none } = checks();
    try {
      const twins = [
        ['longs', rel.replace(/^docs\//, 'docſ/')],
        ['dot', `${rel}.`],
        ['space', `${rel} `],
        ...(k === 'exterior' ? [] : [['longs-name', rel.replace(`/${k}.md`, `/ſ${k.slice(1)}.md`)]]),
      ];
      for (const [slug, twin] of twins) {
        chore(slug, (w) => write(path.join(w, twin), `# ${k}\n\nA twin.\n`));
        // on a disk that folds names (caseBlind) the twin is written onto the file itself
        check(() => refused(merge(slug), new RegExp(`adds ${re(twin)}, which a disk that ignores case can't tell from ${re(rel)}${caseBlind ? `|changes ${re(rel)}` : ''}`), `kit-773 DW2 ${slug} twin of ${k}.md, merge`));
      }
      none();
    } finally { W.done(); }
  });
}

test('kit-773: in a project folder spelled with an accent, an NFD spelling of each owner file is a twin', () => {
  const W = world('wa-fold-nfd');
  const { old, g, run } = W;
  const { check, none } = checks();
  try {
    const NFC = 'docs/devteam/projé';
    const NFD = 'docs/devteam/projé';
    g(['mv', P, NFC], old); g(['commit', '-qm', 'main: the project folder, accented'], old); g(['push', '-q', 'origin', 'main'], old);
    const env = { ...SUP, DEVTEAM_PROJECT: path.join(old, NFC) };
    for (const f of ['strategy.md', 'self.md', 'exterior.md']) {
      const slug = `nfd-${f.replace('.md', '')}`;
      const w = path.join(old, '.worktrees', `chore-${slug}`);
      g(['worktree', 'add', '-q', '-b', `chore-${slug}`, w, 'origin/main'], old);
      write(path.join(w, NFD, f), '# A twin.\n');
      g(['add', '-A'], w); g(['commit', '-qm', slug], w); g(['push', '-q', 'origin', `chore-${slug}`], w);
      write(path.join(old, `docs/devteam/run/pr/chore-${slug}.md`), `# chore-${slug}: x\n\n## One-way doors\n\nNone.\n`);
      check(() => refused(said(run(old, ['merge', '--chore', slug, '--dry-run'], env)), new RegExp(`adds ${re(`${NFD}/${f}`)}, which a disk that ignores case can't tell from ${re(`${NFC}/${f}`)}${caseBlind ? `|changes ${re(`${NFC}/${f}`)}` : ''}`), `kit-773 DW2 NFD twin of ${f}, merge`));
    }
    none();
  } finally { W.done(); }
});

test('kit-773: the gate refuses on its own when it can\'t list the files a PR adds, or finds no merge base', () => {
  const W = world('wa-fail-closed');
  const { chore, merge, checkPr, old, g } = W;
  const { check, none } = checks();
  try {
    const yes = W.other(null);
    // the added-files diff fails: a tree only the diff reads is missing from the object store
    const sha = chore('gone', (w) => write(path.join(w, `${P}/designs/deep/er/x.md`), 'x\n'));
    const tree = g(['rev-parse', `${sha}:${P}/designs/deep/er`], old);
    for (const objects of [path.join(old, '.git/objects'), path.join(W.org, 'objects')]) fs.rmSync(path.join(objects, tree.slice(0, 2), tree.slice(2)), { force: true });
    const cannot = new RegExp(`could not list the files ${sha.slice(0, 12)} adds or changes since [0-9a-f]{12}, so a change to the owner's files can't be ruled out`);
    check(() => refused(merge('gone'), cannot, 'kit-773 DW3 the diff fails, merge'));
    check(() => refused(checkPr('chore-gone', sha, yes), cannot, 'kit-773 DW3 the diff fails, check-pr --approved'));
    // no merge base: an orphan chore carrying self.md
    const w = path.join(old, '.worktrees', 'chore-orphan');
    g(['worktree', 'add', '-q', '-b', 'chore-orphan-from', w, 'origin/main'], old);
    g(['checkout', '-q', '--orphan', 'chore-orphan'], w);
    write(path.join(w, FILES.self.rel), '# self\n\nFrom nowhere.\n');
    g(['add', '-A'], w); g(['commit', '-qm', 'orphan'], w); g(['push', '-q', 'origin', 'chore-orphan'], w);
    write(path.join(old, 'docs/devteam/run/pr/chore-orphan.md'), '# chore-orphan: x\n\n## One-way doors\n\nNone.\n');
    const osha = g(['rev-parse', 'HEAD'], w);
    const noBase = new RegExp(`${osha.slice(0, 12)} has no merge base with main, so a change to the owner's files can't be ruled out`);
    check(() => refused(merge('orphan'), noBase, 'kit-773 DW3 no merge base, merge'));
    check(() => refused(checkPr('chore-orphan', osha, yes), noBase, 'kit-773 DW3 no merge base, check-pr --approved'));
    // the project folder's listing doesn't read as a folder (here a symlink in its place): refused, never read as plain files
    const lsha = chore('folder-link', (w) => { fs.rmSync(path.join(w, P), { recursive: true, force: true }); fs.symlinkSync('elsewhere', path.join(w, P)); });
    const unread = new RegExp(`could not read ${re(P)} at ${lsha.slice(0, 12)} as a folder, so the owner's files can't be judged plain files`);
    check(() => refused(checkPr('chore-folder-link', lsha, yes), unread, 'kit-773 DW1 the project folder unread, check-pr --approved'));
    // a file in the folder's place whose text reads like a listing: still no folder (task-1 F1)
    const fsha = chore('folder-forged', (w) => { fs.rmSync(path.join(w, P), { recursive: true, force: true }); write(path.join(w, P), `100644 blob ${'0'.repeat(40)}\tnotes.md\n`); });
    check(() => refused(checkPr('chore-folder-forged', fsha, yes), new RegExp(`could not read ${re(P)} at ${fsha.slice(0, 12)} as a folder`), 'kit-773 DW1 a file forged as the project folder\'s listing, check-pr --approved'));
    none();
  } finally { W.done(); }
});

test('kit-776: trailing dots and spaces are dropped from every folder of a path, not only the last part', () => {
  const W = world('wa-fold-folders');
  const { merge } = W;
  const { check, none } = checks('kit-776');
  try {
    for (const k of ['strategy', 'self', 'exterior']) {
      const { rel } = FILES[k];
      for (const [slug, twin] of [[`pdot-${k}`, rel.replace(`${P}/`, `${P}./`)], [`pspace-${k}`, rel.replace(`${P}/`, `${P} /`)], [`ddot-${k}`, rel.replace('docs/', 'docs../')]]) {
        indexed(W, `chore-${slug}`, [[twin, `# ${k}\n\nA twin.\n`]]);
        check(() => refused(merge(slug), new RegExp(`adds ${re(twin)}, which a disk that ignores case can't tell from ${re(rel)}`), `kit-776 DW3 ${JSON.stringify(twin)}, merge`));
      }
    }
    none();
  } finally { W.done(); }
});
