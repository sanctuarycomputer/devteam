// The owner approves each version of project/self.md and project/exterior.md as with the strategy
// (kit-138): ask pins the draft's text and names its one chore, and check-pr and merge land a change
// to either file only under the owner's answered question of that file's own class.
// This part: exterior.md is the owner's (other answers refused); exterior.md on main.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './lib/kit-1204-world-approval.mjs';

const { FILES, refused, re, draft, world, write } = await setup();

// this part: exterior.md's "is the owner's" (other answers refused) and "on main"
const PART = ['exterior'];
for (const k of ['self', 'exterior']) {
  if (!PART.includes(k)) continue;
  const { rel, cls } = FILES[k];
  const otherK = k === 'self' ? 'exterior' : 'self';
  const twinRel = rel.replace(`${k}.md`, `${k.toUpperCase()}.md`);

  test(`${rel} is the owner's: check-pr and merge land a change only under an answered ${cls} question pinned to the text (other answers refused)`, () => {
    const W = world(`wa-${k}`, { selfOnMain: k !== 'self' });
    const { chore, merge, checkPr, answered, other, supLine } = W;
    try {
      // a first draft, in a chore: refused with no answer, at merge and at check-pr
      const sha = chore('a', (w) => write(path.join(w, rel), draft(k, 'Draft A.', 'draft a')));
      const none = merge('a');
      assert.notEqual(none.status, 0);
      assert.match(none.text, new RegExp(`changes ${re(rel)}: .*the owner's answer is needed: ask --class ${cls}`), 'DW1 no answer, merge');
      const cp0 = checkPr('chore-a', sha);
      assert.match(cp0.text, new RegExp(`warn: changes ${re(rel)}: .*ask --class ${cls}`), 'DW1 no answer, check-pr warns');
      assert.equal(cp0.status, W.baseline(), 'DW1 no answer, check-pr exits as a notes-only chore does');
      // answers of another class approve nothing, naming the file
      refused(merge('a', other('release-scope')), new RegExp(`is a release-scope question; changing ${re(rel)} needs an answered ${cls} question`));
      refused(merge('a', other(null)), new RegExp(`is a classless question; changing ${re(rel)} needs an answered ${cls} question`));
      chore('o', (w) => write(path.join(w, FILES[otherK].rel), `# ${otherK}\n\nIts draft.\n`));
      const wrong = answered(otherK, 'o');
      refused(merge('a', wrong), new RegExp(`is a ${FILES[otherK].cls} question; changing ${re(rel)} needs an answered ${cls} question`), 'DW1 the other file\'s class, merge');
      refused(checkPr('chore-a', sha, wrong), new RegExp(`is a ${FILES[otherK].cls} question; changing ${re(rel)} needs an answered ${cls} question`), 'DW1 the other file\'s class, check-pr');
      // a non-recommendation answer, a supervisor's answer and a defaulted question approve nothing
      const declined = answered(k, 'a', {}, 'no, redraft it');
      refused(merge('a', declined), /not its recommendation/, 'DW2 non-recommendation');
      // check-pr reads the answer only through the gate, so each of these is tried there too
      refused(checkPr('chore-a', sha, declined), /check-pr --approved: .* not its recommendation/, 'DW2 non-recommendation, check-pr');
      const bySup = W.ask(k, 'a');
      supLine({ id: bySup, type: 'question', op: 'set', answer: 'yes' });
      refused(merge('a', bySup), /is not a question the owner answered/, 'DW2 supervisor answer');
      refused(checkPr('chore-a', sha, bySup), /check-pr --approved: .* is not a question the owner answered/, 'DW2 supervisor answer, check-pr');
      const defaulted = W.ask(k, 'a');
      supLine({ id: defaulted, type: 'question', op: 'set', status: 'defaulted' });
      refused(merge('a', defaulted), /is not a question the owner answered/, 'DW2 defaulted');
      refused(checkPr('chore-a', sha, defaulted), /check-pr --approved: .* is not a question the owner answered/, 'DW2 defaulted, check-pr');
    } finally { W.done(); }
  });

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
