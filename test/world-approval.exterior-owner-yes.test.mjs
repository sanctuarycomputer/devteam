// The owner approves each version of project/self.md and project/exterior.md as with the strategy
// (kit-138): ask pins the draft's text and names its one chore, and check-pr and merge land a change
// to either file only under the owner's answered question of that file's own class.
// This part: exterior.md is the owner's (the owner's yes, and what voids it); self.md on main.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './lib/kit-1204-world-approval.mjs';

const { FILES, said, refused, caseBlind, re, draft, world, write, SUP } = await setup();

// this part: exterior.md's "is the owner's" (the owner's yes, and what voids it)
const PART = ['exterior'];
for (const k of ['self', 'exterior']) {
  if (!PART.includes(k)) continue;
  const { rel, cls } = FILES[k];
  const otherK = k === 'self' ? 'exterior' : 'self';
  const twinRel = rel.replace(`${k}.md`, `${k.toUpperCase()}.md`);

  test(`${rel} is the owner's: check-pr and merge land a change only under an answered ${cls} question pinned to the text (the owner's yes, and what voids it)`, () => {
    const W = world(`wa-${k}`, { selfOnMain: k !== 'self' });
    const { chore, merge, checkPr, answered, other, supLine } = W;
    try {
      // a first draft, in a chore: refused with no answer, at merge and at check-pr
      const sha = chore('a', (w) => write(path.join(w, rel), draft(k, 'Draft A.', 'draft a')));
      // the owner's yes lands it, at merge and at check-pr
      const yes = answered(k, 'a');
      const landed = merge('a', yes);
      assert.equal(landed.status, 0, landed.text);
      const cp = checkPr('chore-a', sha, yes);
      assert.equal(cp.status, 0, cp.text);
      // a question line written by hand, pinning a blob that is not the draft's: no pin this repo can show
      const hand = `q-20260105-000000001-supervisor`;
      supLine({ id: hand, type: 'question', op: 'new', kind: 'owner-decision', class: cls, reasons: ['owner-only'], question: 'Approve this draft (by hand)?', recommendation: 'yes', approves: ['chore-a'], links: [{ title: FILES[k].title, path: rel, ref: sha, blob: 'a'.repeat(40) }] });
      W.ok(W.old, ['answer', hand, 'yes']);
      refused(merge('a', hand), new RegExp(`${hand} pins no draft of ${re(rel)} that this repo can show`), 'DW1 step 8: no pin the repo shows');
      // the same answer cited for a plan or a ticket PR carrying that very text: its question names the chore
      const G = W.goal('Billing', 1);
      W.feature('billing', G);
      W.ticket('billing-01-a', 'billing');
      const draftA = (w) => write(path.join(w, rel), draft(k, 'Draft A.', 'draft a'));
      const planSha = W.branchOf('plan/billing', draftA);
      const ticketSha = W.branchOf('ticket/billing-01-a', draftA);
      refused(checkPr('plan/billing', planSha, yes), new RegExp(`${yes} approves chore-a, not plan-billing`), 'DW1 plan PR, check-pr');
      // a ticket whose id reads like the chore's act is still no chore
      refused(checkPr('ticket/chore-a', sha, yes), new RegExp(`${yes} approves chore-a, not ticket/chore-a: a change to ${re(rel)}`), 'DW1 a ticket named chore-a, check-pr');
      refused(checkPr('ticket/billing-01-a', ticketSha, yes), new RegExp(`${yes} approves chore-a, not billing-01-a`), 'DW1 ticket PR, check-pr');
      refused(said(W.run(W.old, ['merge', '--plan', 'billing', '--dry-run', '--approved', yes], SUP)), new RegExp(`${yes} approves chore-a, not plan-billing: a change to ${re(rel)}`), 'DW1 plan PR, merge');
      const planQ = 'q-20260105-000000002-supervisor';
      supLine({ id: planQ, type: 'question', op: 'new', kind: 'owner-decision', class: cls, reasons: ['owner-only'], question: 'Approve the plan\'s draft (by hand)?', recommendation: 'yes', approves: ['plan-billing'], links: [{ title: FILES[k].title, path: rel, ref: 'plan/billing', blob: W.g(['rev-parse', `plan/billing:${rel}`], W.old) }] });
      W.ok(W.old, ['answer', planQ, 'yes']);
      refused(checkPr('plan/billing', planSha, planQ), new RegExp(`${planQ} approves plan-billing, not plan-billing: a change to ${re(rel)} lands only in the chore`), 'DW1 a hand-written line naming the plan, check-pr');
      refused(said(W.run(W.old, ['merge', 'billing-01-a', '--dry-run', '--approved', yes], SUP)), new RegExp(`${yes} approves chore-a, not billing-01-a: a change to ${re(rel)}`), 'DW1 ticket PR, merge');
      // amended after the answer: the owner never saw it
      const sha2 = chore('a', (w) => write(path.join(w, rel), draft(k, 'Draft B, never seen.', 'draft b')), { amend: true });
      refused(merge('a', yes), new RegExp(`${re(rel)} at the head is not the text ${yes} asked the owner about`), 'DW1 amended, merge');
      refused(checkPr('chore-a', sha2, yes), new RegExp(`${re(rel)} at the head is not the text ${yes} asked the owner about`), 'DW1 amended, check-pr');
      // a case-twin of the file
      const twinSha = chore('twin', (w) => write(path.join(w, twinRel), `# ${k}\n\nA twin.\n`));
      const twinSays = new RegExp(`adds ${re(twinRel)}, which a disk that ignores case can't tell from ${re(rel)}${caseBlind ? `|changes ${re(rel)}` : ''}`);
      refused(merge('twin'), twinSays, 'DW1 case-twin, merge');
      const tw = checkPr('chore-twin', twinSha, yes);
      assert.notEqual(tw.status, 0, 'DW1 case-twin, check-pr --approved');
      assert.match(tw.text, twinSays, 'DW1 case-twin, check-pr --approved');
      const tw0 = checkPr('chore-twin', twinSha);
      assert.match(tw0.text, new RegExp(`warn: (${twinSays.source})`), 'DW1 case-twin, check-pr warns');
      assert.equal(tw0.status, W.baseline(), 'DW1 case-twin, check-pr exit unchanged');
    } finally { W.done(); }
  });
}

// this part: self.md on main
const PART_2 = ['self'];
for (const k of ['self', 'exterior']) {
  if (!PART_2.includes(k)) continue;
  const { rel, cls } = FILES[k];
  const otherK = k === 'self' ? 'exterior' : 'self';
  const twinRel = rel.replace(`${k}.md`, `${k.toUpperCase()}.md`);

  test(`${rel} on main: emptying it needs the owner's answer like any change, and deleting it is never approved`, () => {
    const W = world(`wa-${k}-main`, { selfOnMain: k !== 'self' });
    const { chore, merge, answered, onMain } = W;
    try {
      onMain(rel, `# ${k}\n\nThe approved version.\n`);
      chore('empty', (w) => write(path.join(w, rel), ''));
      refused(merge('empty'), new RegExp(`changes ${re(rel)}: .*ask --class ${cls}`), 'DW1 emptied');
      // an empty self.md or exterior.md breaks its contract (it is no deletion), so even the owner's yes doesn't land it
      refused(merge('empty', answered(k, 'empty')), new RegExp(`breaks ${k}@2`), `an empty ${k}.md breaks the contract, answered or not`);
      // changed: a new text needs its own answer
      chore('edit', (w) => write(path.join(w, rel), draft(k, 'The next version.', 'next version')));
      refused(merge('edit'), new RegExp(`changes ${re(rel)}: .*ask --class ${cls}`), 'DW1 changed, no answer');
      assert.equal(merge('edit', answered(k, 'edit')).status, 0, 'DW1 changed, the owner\'s yes lands it');
      // deleted: no draft to pin (ask refuses), and an answer from before the deletion pins a text the head lacks
      chore('gone', (w) => write(path.join(w, rel), draft(k, 'A last version.', 'last version')));
      const q = answered(k, 'gone');
      const goneSha = chore('gone', (w) => fs.rmSync(path.join(w, rel)), { amend: true });
      refused(merge('gone'), new RegExp(`changes ${re(rel)}: .*ask --class ${cls}`), 'DW1 deleted, no answer');
      assert.match(W.askRun(k, 'gone').err, /commit the draft to its branch first/, 'DW2 deleted: nothing to pin');
      refused(merge('gone', q), new RegExp(`${re(rel)} at the head is not the text ${q} asked the owner about \\(no file,`), 'DW1 deleted, never approved');
      refused(W.checkPr('chore-gone', goneSha, q), new RegExp(`${re(rel)} at the head is not the text ${q} asked the owner about \\(no file,`), 'DW1 deleted, check-pr');
    } finally { W.done(); }
  });
}
