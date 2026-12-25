// The owner approves each version of project/self.md and project/exterior.md as with the strategy
// (kit-138): ask pins the draft's text and names its one chore, and check-pr and merge land a change
// to either file only under the owner's answered question of that file's own class.
// This part: kit-779's change under a folder twin (cases 4 and 5, and the removals).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './lib/kit-1204-world-approval.mjs';

const { P, said, refused, re, world, checks, indexed, SUP } = await setup();

// kit-779: a folder twin an older kit let onto main is held like an added one. A path the PR changes
// under it (or makes a symlink), or the twin itself repointed, is named at merge and check-pr in
// ticket and plan PRs; removing it is the fix, and lands.
test('kit-779: a change under a folder twin of docs, docs/devteam or the project folder already on main is refused like an added one (cases 4 and 5, and the removals)', () => {
  const W = world('wa-folder-twins-on-main');
  const { checkPr, run, old } = W;
  const { check, none } = checks('kit-779');
  try {
    const yes = W.other(null);
    const mergeOf = (branch) => said(run(old, ['merge', ...(branch.startsWith('plan/') ? ['--plan', branch.slice(5)] : [branch.slice(7)]), '--dry-run'], SUP));
    const G = W.goal('Billing', 1);
    const feats = ['billing', 'payments', 'ledger', 'audit', 'tax'];
    for (const f of feats) W.feature(f, G);
    for (const n of [1, 2, 3, 4, 5, 6, 7]) W.ticket(`billing-0${n}-t`, 'billing');
    // the twins landed before the gate looked at changed paths
    indexed(W, 'main-folder-twins', [
      [`${P.replace('project', 'PROJECT')}/old.md`, 'old\n'],
      ['docs/devteam/Project', 'elsewhere', '120000'],
      ['docs/DevTeam/b.md', 'b\n'],
      ['Docs/a.md', 'a\n'],
      ['docs/notes.md', 'n\n'],
    ], { onto: 'main' });
    const cases = [
      ['docs/devteam/PROJECT/old.md', 'new\n', '100644', 'in a folder', P, 'a file in a case-twin project folder, changed'],
      ['docs/devteam/PROJECT/old.md', '../project/self.md', '120000', 'in a folder', P, 'a file in a case-twin project folder, made a symlink'],
      ['docs/devteam/Project', 'other', '120000', 'which', P, 'a symlink twin of the project folder, repointed'],
      ['docs/DevTeam/b.md', 'b2\n', '100644', 'in a folder', 'docs/devteam', 'a file in a case twin of docs/devteam, changed'],
      ['Docs/a.md', 'a2\n', '100644', 'in a folder', 'docs', 'a file in a case twin of docs, changed'],
    ];
    // this part: cases 4 and 5, and the removals
    const PART = [3, 4];
    cases.forEach(([f, text, mode, how, at, m], i) => {
      if (!PART.includes(i)) return;
      const says = new RegExp(`changes ${re(f)}, ${how} a disk that ignores case can't tell from ${re(at)}[;:]`);
      for (const branch of [`ticket/billing-0${i + 1}-t`, `plan/${feats[i]}`]) {
        const kind = branch.startsWith('plan/') ? 'plan PR' : 'ticket PR';
        const sha = indexed(W, branch, [[f, text, mode]]);
        check(() => refused(mergeOf(branch), says, `kit-779 DW1 ${m}, ${kind}, merge`));
        check(() => refused(checkPr(branch, sha, yes), says, `kit-779 DW1 ${m}, ${kind}, check-pr --approved`));
        check(() => { const r = checkPr(branch, sha); assert.match(r.text, new RegExp(`warn: ${says.source}`), `kit-779 DW1 ${m}, ${kind}, check-pr warns`); });
      }
    });
    // removing the twins is the fix; a changed file in no twin is named by no twin line
    for (const [branch, entries, m] of [
      ['ticket/billing-06-t', [[`${P.replace('project', 'PROJECT')}/old.md`, null], ['docs/devteam/Project', null], ['docs/DevTeam/b.md', null], ['Docs/a.md', null]], 'the folder twins removed'],
      ['ticket/billing-07-t', [['docs/notes.md', 'n2\n']], 'docs/notes.md changed'],
    ]) {
      const sha = indexed(W, branch, entries);
      check(() => { const r = checkPr(branch, sha, yes); assert.doesNotMatch(r.text, /disk that ignores case/, `kit-779 DW1 ${m}, check-pr --approved\n${r.text}`); });
      check(() => { const r = mergeOf(branch); assert.doesNotMatch(r.text, /disk that ignores case/, `kit-779 DW1 ${m}, merge\n${r.text}`); });
    }
    none();
  } finally { W.done(); }
});
