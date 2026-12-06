// The owner approves each version of project/self.md and project/exterior.md as with the strategy
// (kit-138): ask pins the draft's text and names its one chore, and check-pr and merge land a change
// to either file only under the owner's answered question of that file's own class.
// This part: kit-776's case twin already on main; kit-779's fold that upper-cases first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './lib/kit-1204-world-approval.mjs';

const { P, FILES, refused, re, world, checks, indexed } = await setup();

test('kit-776: a change to a case twin of an owner file already on main is refused like a change to the file', () => {
  const W = world('wa-twin-on-main');
  const { merge, checkPr } = W;
  const { check, none } = checks('kit-776');
  try {
    const yes = W.other(null);
    const twinOf = (k) => FILES[k].rel.replace(`${k}.md`, `${k.toUpperCase()}.md`);
    // the twins landed before the gate looked for them
    indexed(W, 'main-twins', [...['strategy', 'self', 'exterior'].map((k) => [twinOf(k), `# ${k}\n\nA twin on main.\n`]), [`${P.replace('project', 'PROJECT')}/old.md`, 'old\n']], { onto: 'main' });
    // a file already on main in a folder twin, changed: kit-776 let it through; kit-779 names it
    // like an added one (its own test, below, covers the cases)
    const osha = indexed(W, 'chore-edit-old', [[`${P.replace('project', 'PROJECT')}/old.md`, 'new\n']]);
    check(() => { const r = checkPr('chore-edit-old', osha); assert.match(r.text, /warn: changes docs\/devteam\/PROJECT\/old\.md, in a folder a disk that ignores case can't tell from docs\/devteam\/project[;:]/, `kit-779 DW1 a file on main in a folder twin, changed, check-pr warns\n${r.text}`); });
    for (const k of ['strategy', 'self', 'exterior']) {
      const { rel } = FILES[k];
      const t = twinOf(k);
      // the chore also carries a draft of the file itself, which the owner answers yes to
      const sha = indexed(W, `chore-edit-${k}`, [[t, `# ${k}\n\nWords the owner never saw.\n`], [rel, `# ${k}\n\nThe draft the owner saw.\n`]]);
      const says = new RegExp(`changes ${re(t)}, which a disk that ignores case can't tell from ${re(rel)}`);
      check(() => refused(merge(`edit-${k}`), says, `kit-776 DW2 ${k.toUpperCase()}.md changed, merge`));
      // ruling a-20261122-192515661: refused under the file's own answer too
      const own = W.answered(k, `edit-${k}`);
      check(() => refused(merge(`edit-${k}`, own), says, `kit-776 DW2 ${k.toUpperCase()}.md changed, merge under ${k}.md's own answer`));
      check(() => refused(checkPr(`chore-edit-${k}`, sha, own), says, `kit-776 DW2 ${k.toUpperCase()}.md changed, check-pr under ${k}.md's own answer`));
      check(() => refused(checkPr(`chore-edit-${k}`, sha, yes), says, `kit-776 DW2 ${k.toUpperCase()}.md changed, check-pr --approved`));
      check(() => { const r = checkPr(`chore-edit-${k}`, sha); assert.match(r.text, new RegExp(`warn: ${says.source}`), `kit-776 DW2 ${k.toUpperCase()}.md changed, check-pr warns`); });
      // a twin made a symlink is a change of kind, and named like any change (task-1 F1)
      indexed(W, `chore-link-${k}`, [[t, 'elsewhere', '120000']]);
      check(() => refused(merge(`link-${k}`), says, `kit-776 DW2 ${k.toUpperCase()}.md made a symlink, merge`));
      // removing the twin is the fix, so it lands
      indexed(W, `chore-drop-${k}`, [[t, null]]);
      check(() => { const r = merge(`drop-${k}`); assert.equal(r.status, 0, `kit-776 DW2 ${k.toUpperCase()}.md removed, merge\n${r.text}`); });
    }
    none();
  } finally { W.done(); }
});

// kit-779: a folding disk may merge more than NFKC and lower case do: NTFS upper-cases (ı is I), and
// HFS+ ignores some default-ignorable code points (U+200C); the fold drops them all (a soft hyphen too).
test('kit-779: the fold upper-cases before lower-casing and drops default-ignorable code points', () => {
  const W = world('wa-fold-wider');
  const { merge, checkPr } = W;
  const { check, none } = checks('kit-779');
  try {
    const yes = W.other(null);
    const twins = [
      ['dotless', `${P}/exterıor.md`, 'which', FILES.exterior.rel, 'exterıor.md (dotless i)'],
      ['zwnj', `${P}/self.md‌`, 'which', FILES.self.rel, 'self.md then U+200C'],
      ['zwnj-dot', `${P}/self.md.‌`, 'which', FILES.self.rel, 'self.md, a dot, then U+200C'],
      ['shy', `${P}/strat­egy.md`, 'which', FILES.strategy.rel, 'strategy.md with a soft hyphen'],
      ['zwsp-folder', `docs/devteam/pro​ject/x.md`, 'in a folder', P, 'the project folder with U+200B, a file in it'],
    ];
    for (const [slug, f, how, at, m] of twins) {
      const sha = indexed(W, `chore-${slug}`, [[f, 'x\n']]);
      const says = new RegExp(`adds ${re(f)}, ${how} a disk that ignores case can't tell from ${re(at)}[;:]`);
      check(() => refused(merge(slug), says, `kit-779 DW2 ${m}, merge`));
      check(() => refused(checkPr(`chore-${slug}`, sha, yes), says, `kit-779 DW2 ${m}, check-pr --approved`));
    }
    // over-refusal: a note whose name has a dotless i or an ignorable, near no owner file
    for (const [slug, f] of [['note-dotless', `${P}/designs/ıdea.md`], ['note-shy', `${P}/designs/so­ft.md`]]) {
      const sha = indexed(W, `chore-${slug}`, [[f, 'x\n']]);
      check(() => { const r = merge(slug); assert.equal(r.status, 0, `kit-779 DW2 ${f} is no twin, merge\n${r.text}`); });
      check(() => { const r = checkPr(`chore-${slug}`, sha); assert.doesNotMatch(r.text, /disk that ignores case/, `kit-779 DW2 ${f} is no twin, check-pr`); });
    }
    none();
  } finally { W.done(); }
});
