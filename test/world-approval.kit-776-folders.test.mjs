// The owner approves each version of project/self.md and project/exterior.md as with the strategy
// (kit-138): ask pins the draft's text and names its one chore, and check-pr and merge land a change
// to either file only under the owner's answered question of that file's own class.
// This part: kit-776, an added path one of whose folders folds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './lib/kit-1204-world-approval.mjs';

const { P, FILES, said, refused, re, world, checks, indexed, SUP } = await setup();

test('kit-776: an added path one of whose folders folds to an owner file or a folder on its path is refused', () => {
  const W = world('wa-twin-folders');
  const { merge, checkPr, run, old } = W;
  const { check, none } = checks('kit-776');
  try {
    const yes = W.other(null);
    const mergeOf = (branch) => said(run(old, ['merge', ...(branch.startsWith('plan/') ? ['--plan', branch.slice(5)] : branch.startsWith('ticket/') ? [branch.slice(7)] : ['--chore', branch.slice(6)]), '--dry-run'], SUP));
    const G = W.goal('Billing', 1);
    W.feature('billing', G);
    W.ticket('billing-01-a', 'billing');
    for (const id of ['billing-02-b', 'billing-03-c', 'billing-04-d']) W.ticket(id, 'billing');
    // a folder named as an owner file, in a chore: in a folder a folding disk can't tell from the file
    for (const k of ['strategy', 'self', 'exterior']) {
      const { rel } = FILES[k];
      const f = rel.replace(`${k}.md`, `${k.toUpperCase()}.md/x.md`);
      const slug = `fold-in-${k}`;
      const sha = indexed(W, `chore-${slug}`, [[f, 'x\n']]);
      const says = new RegExp(`adds ${re(f)}, in a folder a disk that ignores case can't tell from ${re(rel)}`);
      check(() => refused(merge(slug), says, `kit-776 DW1 ${k.toUpperCase()}.md/x.md, merge`));
      check(() => refused(checkPr(`chore-${slug}`, sha, yes), says, `kit-776 DW1 ${k.toUpperCase()}.md/x.md, check-pr --approved`));
    }
    // twins of the project folder (a symlink, a case twin, a trailing dot) and of each folder above
    // it, in ticket and plan PRs; each line names the folder it can't be told from, and ends there
    const folderTwins = [
      ['ticket/billing-01-a', 'docs/devteam/PROJECT', 'elsewhere', '120000', 'which', P, 'a symlink twin of the project folder, ticket PR'],
      ['plan/billing', 'docs/devteam/PROJECT/x.md', 'x\n', '100644', 'in a folder', P, 'a case-twin project folder, plan PR'],
      ['ticket/billing-04-d', `${P}./notes.md`, 'x\n', '100644', 'in a folder', P, 'a trailing-dot twin of the project folder, ticket PR'],
      ['ticket/billing-02-b', 'docs/DevTeam/x.md', 'x\n', '100644', 'in a folder', 'docs/devteam', 'a case twin of the folder above the project folder, ticket PR'],
      ['ticket/billing-03-c', 'Docs/x.md', 'x\n', '100644', 'in a folder', 'docs', 'a case twin of the top folder, ticket PR'],
    ];
    for (const [branch, f, text, mode, how, at, m] of folderTwins) {
      const sha = indexed(W, branch, [[f, text, mode]]);
      const says = new RegExp(`adds ${re(f)}, ${how} a disk that ignores case can't tell from ${re(at)}[;:]`);
      check(() => refused(mergeOf(branch), says, `kit-776 DW1 ${m}, merge`));
      check(() => refused(checkPr(branch, sha, yes), says, `kit-776 DW1 ${m}, check-pr --approved`));
    }
    // over-refusal: a path near the files but no fold of them, and the project folder's own notes
    for (const [slug, f] of [['near-self', `${P}/selfie/x.md`], ['near-md', `${P}/self.md.d/x.md`], ['note', `${P}/designs/n.md`]]) {
      const sha = indexed(W, `chore-${slug}`, [[f, 'x\n']]);
      check(() => { const r = merge(slug); assert.equal(r.status, 0, `kit-776 DW1 ${f} is no twin, merge\n${r.text}`); });
      check(() => { const r = checkPr(`chore-${slug}`, sha); assert.doesNotMatch(r.text, /disk that ignores case/, `kit-776 DW1 ${f} is no twin, check-pr`); });
    }
    none();
  } finally { W.done(); }
});
