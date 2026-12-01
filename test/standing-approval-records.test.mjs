// The standing approval reads a ticket's review records only in the kit's own format (quality.md §3)
// and only under the names it gives them. A finding in any other shape, a record under any other
// name, a hidden character or a severity word spelled another way is one no rule would read, so
// the request is the supervisor's (reviews 8, 9 and 12 of PR #877 found each of these approved
// quietly). Each case is a risk normal ticket that would otherwise be approved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { setup, TDIR, finding, DOORS } from './lib/standing-fixture.mjs';

test("a record the kit can't read whole, or one under another name, leaves the request for the supervisor", () => {
  const S = setup('standing-records');
  try {
    // a spec record written by hand (its findings part given), at the spec's commit
    const own = (findings) => (id, wt) => { const at = S.F.g(['rev-parse', 'HEAD'], wt); write(path.join(TDIR(wt, id), 'reviews/spec-1.md'), `- Reviewer: reviewer-a\n\n${DOORS}${findings}\nVerdict: APPROVE ${at}\n`); S.commit(wt, `${id}: spec review`); };
    // a CHANGES record with an overruled Critical, under a file name the kit doesn't read as a record
    const unread = (name) => (id, wt) => { const at = S.F.g(['rev-parse', 'HEAD'], wt); write(path.join(TDIR(wt, id), 'reviews', name), `- Reviewer: reviewer-c\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n${finding('Critical', 'wrong: misread').trim()}\n\nVerdict: CHANGES ${at}\n`); S.commit(wt, `${id}: ${name}`); };
    // a clean second pass after the first
    const again = (id, wt) => S.record(id, wt, 'spec', S.F.g(['rev-parse', 'HEAD'], wt), { pass: 2, reviewer: 'reviewer-b' });
    // [ticket, ticket fields, its spec review, what it does first (setup), why it is left (null: approved)]
    const cases = [
      // a second door line that names a door, and a door line only inside a code fence
      ['web-42-two-doors', {}, { extra: '- One-way doors: the spec adds a new dependency (left-pad) the ticket does not list\n\n' }, null, /spec-1\.md has no "- One-way doors: none beyond the ticket's" line, or another line about doors/],
      ['web-43-fenced-door', {}, { doors: '', extra: "```\n- One-way doors: none beyond the ticket's\n```\n\nI did not check doors.\n\n" }, null, /spec-1\.md has no "- One-way doors: none beyond the ticket's" line, or another line about doors/],
      // a CHANGES verdict, then an APPROVE inside a code fence (parseReview would take the last)
      ['web-44-fenced-verdict', {}, { none: true }, (id, wt) => { const at = S.F.g(['rev-parse', 'HEAD'], wt); write(path.join(TDIR(wt, id), 'reviews/spec-1.md'), `- Reviewer: reviewer-a\n\n${DOORS}| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n${finding('Minor', '').trim()}\n\nVerdict: CHANGES ${at}\n\n\`\`\`\nVerdict: APPROVE ${at}\n\`\`\`\n`); S.commit(wt, `${id}: spec review`); }, /spec-1\.md is no named APPROVE/],
      // a line separator mid-line, and a zero-width space in a word: what a reader sees is not what a parser reads
      ['web-45-line-separator', {}, { extra: 'Looks fine.\u2028More below.\n\n' }, null, /spec-1\.md is not in the kit's review format .*: it holds an invisible or line-separator character \(U\+2028\)/],
      ['web-46-zero-width', {}, { extra: '- F2 (Crit\u200bical): drops data. Disposition: wrong\n\n' }, null, /it holds an invisible or line-separator character \(U\+200B\)/],
      // a severity word under emphasis, a look-alike letter, an entity, a digit after it, or another reviewer's scale
      ['web-47-underscore', {}, { extra: '1. _Important_ (spec §2): no test for the edge.\n\n' }, null, /line \d+ reads as a finding outside the table \("important"\)/],
      ['web-48-lookalike', {}, { extra: '- F2 (\u0421ritical): drops data. Disposition: wrong\n\n' }, null, /line \d+ reads as a finding outside the table \("critical"\)/],
      ['web-49-entity', {}, { extra: '- F2 (&#67;ritical): drops data. Disposition: wrong\n\n' }, null, /line \d+ reads as a finding outside the table \("critical"\)/],
      ['web-50-digit', {}, { extra: '- F2 Critical1: drops data. Disposition: wrong\n\n' }, null, /line \d+ reads as a finding outside the table \("critical"\)/],
      ['web-51-blocker', {}, { extra: '- F2 (Blocker): drops data. Disposition: wrong\n\n' }, null, /line \d+ reads as a finding outside the table \("blocker"\)/],
      ['web-52-sev', {}, { extra: 'P0 / Sev-1, must fix before approval.\n\n' }, null, /line \d+ reads as a finding outside the table \("sev-1"\)/],
      ['web-53-major', {}, { extra: '- F2 Major: drops data.\n\n' }, null, /line \d+ reads as a finding outside the table \("major"\)/],
      ['web-54-html-table', {}, { extra: '<table><tr><td>F2</td><td>see notes</td><td>wrong</td></tr></table>\n\n' }, null, /line \d+ has an HTML table/],
      // a finding row whose disposition cell reads "Disposition": parseReview took it for a header; the one parser reads it as a finding
      ['web-55-disposition-cell', {}, { body: '| F1 | Critical | spec §2 | spec.md | defect: drops data | Disposition |\n' }, null, /spec-1\.md: the kit reads its findings two ways \(F1 \/ none\)/],
      // a record in reviews/ under a name the kit doesn't read, beside a clean spec-1.md: never format-checked, so the supervisor's
      ...['spec-plan-1.md', 'spec-1-adversarial.md', 'spec_1.md', 'spec-1.txt', 'adversarial/spec-1.md', 'spec-1B.md'].map((name, n) => [`web-6${n}-unread`, {}, {}, unread(name), new RegExp(`reviews/${name.split('/')[0].replace(/[.]/g, '\\.')} is no record the kit reads`)]),
      // only such a file, and no spec-1.md: send names it, never "no spec review"
      ['web-66-only-unread', {}, { none: true }, unread('spec-plan-1.md'), /reviews\/spec-plan-1\.md is no record the kit reads/],
      ['web-36-odd-id', {}, { body: '| F-1 | Important | spec §2 | spec.md | defect: the edge is missing | |\n' }, null, /spec-1\.md is not in the kit's review format \(quality\.md §3\): it has a findings row the kit can't read \(id F-1, line \d+\)/],
      // an earlier pass's dissent under an id the parser can't read, then a clean pass: still unread, so the supervisor's
      ['web-37-earlier-odd', {}, { verdict: 'CHANGES', body: '| F-1 | Critical | spec §2 | spec.md | defect: the edge is missing | wrong |\n' }, (id, wt) => S.record(id, wt, 'spec', S.F.g(['rev-parse', 'HEAD'], wt), { pass: 2, reviewer: 'reviewer-b' }), /spec-1\.md is not in the kit's review format .*: it has a findings row the kit can't read \(id F-1, line \d+\)/],
      // a table with no Disposition column and a bold id
      ['web-38-no-disposition', {}, { none: true }, own('| Id | Severity | Finding |\n|---|---|---|\n| **F1** | Critical | defect: the edge is missing |\n'), /spec-1\.md is not in the kit's review format .*: its table's header is not \| Id \| Severity/],
      // Only the kit's own record format is read (quality.md §3); any other shape is the supervisor's, however harmless.
      // An earlier CHANGES pass's Critical as a bullet, overruled, then a clean pass
      ['web-91-bullet', {}, { verdict: 'CHANGES', body: finding('Minor', 'fixed'), extra: '- F1 (Critical, spec §2): the spec deletes the users table. Disposition: wrong, the reviewer misread.\n\n' }, again, /spec-1\.md is not in the kit's review format .*: line \d+ reads as a finding outside the table \("critical"\)/],
      // a numbered-list Important in an approving record, its table empty
      ['web-92-numbered', {}, { extra: '1. **Important** (spec §2): no test for the edge.\n\n' }, null, /spec-1\.md is not in the kit's review format .*: line \d+ reads as a finding outside the table \("important"\)/],
      // a table without leading pipes (GitHub renders it), in the latest record
      ['web-93-pipeless', {}, { none: true }, own('Id | Severity | Rule | Where | Finding | Disposition\n---|---|---|---|---|---\nF1 | Critical | spec §2 | spec.md | defect: drops data | wrong\n'), /spec-1\.md is not in the kit's review format .*: it has no findings table, nor a line that says it found nothing/],
      // the same beside an empty canonical table, in an earlier CHANGES pass
      ['web-94-pipeless-earlier', {}, { verdict: 'CHANGES', body: finding('Minor', 'fixed'), extra: 'Id | Severity | Rule | Where | Finding | Disposition\n---|---|---|---|---|---\nF1 | Critical | spec §2 | spec.md | defect: drops data | wrong: misread\n\n' }, again, /spec-1\.md is not in the kit's review format .*: line \d+ looks like a table row outside the findings table/],
      // no Disposition column, Severity in column 2 holding Critical while column 1 says Minor (parseReview reads column 1)
      ['web-95-severity-column', {}, { none: true }, own('| Id | Was | Severity | Finding |\n|---|---|---|---|\n| F1 | Minor | Critical | defect: drops data |\n'), /spec-1\.md is not in the kit's review format .*: its table's header is not \| Id \| Severity/],
      // a blank line inside the table: the overruled Critical after it is a second table, never a finding row
      ['web-96-blank-in-table', {}, { verdict: 'CHANGES', body: `${finding('Minor', 'fixed')}\n| F-1 | Critical | spec §2 | spec.md | defect: drops data | wrong: misread |\n` }, again, /spec-1\.md is not in the kit's review format .*: it has 2 tables/],
      // a header with no separator row under it: its first row is no header to skip
      ['web-97-no-separator', {}, { none: true }, own('| Id | Severity | Rule | Where | Finding | Disposition |\n| F1 | Critical | spec §2 | spec.md | defect: drops data | wrong |\n'), /spec-1\.md is not in the kit's review format .*: its table has no separator row under the header/],
      // an earlier CHANGES pass with no finding row: what it objected to is written some other way
      ['web-98-changes-empty', {}, { verdict: 'CHANGES', extra: 'The edge case is missing; see my notes.\n\n' }, again, /spec-1\.md is not in the kit's review format .*: it is CHANGES with no finding row/],
      // a placeholder row that names a severity is no placeholder: its id can't be read
      ['web-72-placeholder-critical', {}, { none: true }, own('| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n| - | Critical | - | - | none | |\n'), /it has a findings row the kit can't read \(id -, line \d+\)/],
      // Records the format reads, as reviewers write them, are still approved: a Minor finding and
      // "non-blocking" in a note; an empty table's placeholder row; "Findings: none." with no table;
      // a severity word inside a sentence and pipes inside inline code; a "#" header; and a reviewer
      // line that says it is not the author
      ['web-67-clean-note', {}, { body: finding('Minor', 'fixed'), extra: 'Minor, non-blocking: one word.\n\n' }, null, null],
      ['web-68-placeholder', {}, { none: true }, own('| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n| — | — | — | — | No findings. | |\n'), null],
      ['web-69-says-none', {}, { none: true }, own('Findings: none.\n'), null],
      ['web-70-prose', {}, { body: finding('Minor', 'fixed'), extra: 'Risk normal; uncertainty high would not change the call.\nThe probe runs `a | b | c` in the shell.\n\n' }, null, null],
      ['web-71-hash-header', {}, { none: true }, own('| # | Severity | Finding | Disposition |\n|---|---|---|---|\n| F1 | Minor | other: a word | fixed |\n'), null],
      ['web-73-not-author', {}, { reviewer: 'spec-reviewer-1 (fresh subagent, claude-opus; not the author)' }, null, null],
    ];
    const sent = new Map();
    for (const [id, extra, how, before] of cases) {
      S.add(id, extra);
      const wt = S.branch(id);
      S.reviewed(id, wt, 'spec', how);
      before?.(id, wt);
      sent.set(id, S.send(id, `${id}: reviewed, please approve`));
    }
    const r = S.sweep();
    const opened = S.open();
    // every case's outcome, so a broken rule names its case (and a mutation check names each one)
    const wrong = [];
    for (const [id, , , , why] of cases) {
      const said = sent.get(id)?.why ?? r.left.find((l) => l.ticket === id)?.why ?? '(not judged)';
      const approved = S.acts(id, 'approve-spec').length;
      if (!why) { if (approved !== 1) wrong.push(`${id}: not approved (${said})`); continue; }
      if (!why.test(said)) wrong.push(`${id}: left for "${said}", expected ${why}`);
      if (approved) wrong.push(`${id}: approved`);
      if (!opened.some((m) => m.created_by === id && m.kind === 'review-request')) wrong.push(`${id}: its request is not open for the supervisor`);
    }
    assert.deepEqual(wrong, []);
  } finally { S.F.done(); }
});
