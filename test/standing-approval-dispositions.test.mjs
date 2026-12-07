// Final reviews E and F of PR #877, spec stage.
// E F1, then final reviews G F1 and H F1: an earlier pass's Critical settled by an author's
// disposition that only started with "fixed" was approved, and a list of words that take a fix back
// still let an overrule in other words through ("fixed: cannot reproduce", "fixed (declined)"). A
// blocking row's Disposition now settles it only when, trimmed, it is exactly "fixed", "fixed at <sha>"
// or "fixed in <sha>" (7 to 40 hex characters), in any case; anything else is the supervisor's.
// E F2 / F F1: the Id cell is no severity word or severity-shaped token (SEV0, HIGH1, P0, P1, CRIT1,
// BLK1); the notes are free prose, not read for severity words (devteam-dev's principles P1 to P6 are
// named there), nor is a "Reviewed:" line there refused; a "Records:" line there still is.
// F F2: a | inside backticks in a table cell still splits the cell; one escaped as \| does not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, outcomes, finding } from './lib/standing-fixture.mjs';

test("an earlier blocking row is settled only by a plain fixed; an id that reads as a severity is refused; the notes are prose", () => {
  const S = setup('standing-dispositions');
  try {
    const at = (wt) => S.F.g(['rev-parse', 'HEAD'], wt);
    const fmt = (gap) => new RegExp(`spec-1\\.md is not in the kit's review format \\(quality\\.md §3\\): line \\d+ ${gap}`);
    // pass 1 is CHANGES with a Critical the author disposed so; pass 2, a fresh reviewer, approves clean
    const earlier = (disp) => ({ verdict: 'CHANGES', body: finding('Critical', disp) });
    const again = (id, wt) => S.record(id, wt, 'spec', at(wt), { pass: 2, reviewer: 'reviewer-b' });
    const notExact = (cell) => new RegExp(`spec-1\\.md F1's disposition is "${cell.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}", not exactly fixed, fixed at <sha> or fixed in <sha>: a blocking finding the author may have overruled is yours to read`);
    const row = (id, cells = {}) => `| ${id} | Minor | spec §2 | spec.md | ${cells.finding ?? 'other: a word'} | |\n`;
    const sevId = (id) => fmt(`has the id ${id}, which reads as a severity`);
    // [ticket, its spec review, what it does after (a second pass), why it is left (null: approved)]
    const cases = [
      // G's and H's overrule probes, each opening with "fixed": the supervisor's
      ...[
        'fixed: cannot reproduce',
        'fixed: deferred to kit-1300',
        'fixed (declined)',
        'fixed: disagree, see notes',
        // E's probes, and evidence after the word: the supervisor's too, now that evidence goes in the notes
        'fixed in part; wont-fix the rest',
        'fixed? no: wrong, it is fine as is',
        'fixed: the migration keeps a backup',
        'fixed (spec rev 2, 3f2a9c1)',
        // a sha too short, or one that is not hex
        'fixed at 3f2a9c',
        'fixed in spec rev 2',
      ].map((cell, n) => [`web-90${n}-left`, earlier(cell), again, notExact(cell)]),
      // the accepted forms, in any case: approved
      ...['fixed', 'FIXED', 'Fixed at 3f2a9c1e0d7b', 'fixed in 3f2a9c1', `fixed at ${'3f2a9c1e0d'.repeat(4)}`]
        .map((cell, n) => [`web-93${n}-fixed`, earlier(cell), again, null]),
      // E F2: an id that reads as a severity, on a Minor row with "Blocking: none"
      ...['SEV0', 'HIGH1', 'P0', 'P1', 'CRIT1', 'BLK1'].map((id, n) => [`web-91${n}-id-${id.toLowerCase()}`, { body: row(id) }, null, sevId(id)]),
      // a plan task's id is an id
      ['web-916-task-id', { body: row('P1-1') }, null, null],
      // F F1: the notes name devteam-dev's principles and use severity words as prose; a Reviewed: line
      ['web-920-principles', { extra: 'Checked P1 (harness-agnostic) to P6 against the spec. The critical path reads well; nothing major is open, and no item is high risk.\n' }, null, null],
      ['web-921-reviewed', { extra: 'Reviewed: spec.md at its head and the ticket, whole.\n' }, null, null],
      // F F3: a Records: line in the notes is one another reader (parseReview) takes
      ['web-922-records', { extra: `- Records: ${'0123456789abcdef'.repeat(2)}01234567\n` }, null, fmt('is a second Reviewer, Date, Records, Blocking or Verdict line')],
      // F F2: a | inside backticks in a cell splits it; escaped as \| it does not
      ['web-923-escaped-pipe', { body: row('F1', { finding: 'other: `a \\|\\| b` reads well' }) }, null, null],
      ['web-924-backtick-pipe', { body: row('F1', { finding: 'other: `a || b` reads well' }) }, null, fmt('is a row of 8 cells under a header of 6')],
    ];
    const sent = new Map();
    for (const [id, how, after] of cases) {
      S.add(id);
      const wt = S.branch(id);
      S.reviewed(id, wt, 'spec', how);
      after?.(id, wt);
      sent.set(id, S.send(id, `${id}: reviewed, please approve`));
    }
    const r = S.sweep();
    assert.deepEqual(outcomes(S, cases.map(([id, , , why]) => [id, why]), sent, r, 'approve-spec'), []);
  } finally { S.F.done(); }
});
