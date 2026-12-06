// The standing approval reads a ticket's review records only when the whole record is the kit's
// own format (quality.md §3, "The record"), allow-first, and only under the names it gives them.
// A finding in any other shape, a line the format has no place for, a record under any other name,
// a hidden character, HTML or a code fence, a severity or door word outside the table, or a record of
// another stage that raises one, is one no rule would read, so the request is the supervisor's
// (reviews 8, 9, 12 and 14 of PR #877 found each of these approved quietly while the rule was a
// deny-list). Each case is a risk normal ticket that would otherwise be approved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { setup, TDIR, finding, recordText, SPEC } from './lib/standing-fixture.mjs';

test("a record the kit can't read whole, or one under another name, leaves the request for the supervisor", () => {
  const S = setup('standing-records');
  try {
    // a spec record written by hand at the spec's commit: the format's lines with its own in place of the table (findings), or whole (text)
    const at = (wt) => S.F.g(['rev-parse', 'HEAD'], wt);
    const own = (findings, { name = 'spec-1.md', text } = {}) => (id, wt) => { write(path.join(TDIR(wt, id), 'reviews', name), text ? text(at(wt)) : recordText({ at: at(wt) }).replace(/\| Id \|[^]*?\n\n/, `${findings}\n`)); S.commit(wt, `${id}: ${name}`); };
    // a CHANGES record with an overruled Critical, in the format, under a name given
    const overruled = (name) => own('', { name, text: (sha) => recordText({ title: '# Review', reviewer: 'reviewer-c', body: finding('Critical', 'wont-fix: misread'), verdict: 'CHANGES', at: sha }) });
    // a clean second pass after the first
    const again = (id, wt) => S.record(id, wt, 'spec', at(wt), { pass: 2, reviewer: 'reviewer-b' });
    const fmt = (gap) => new RegExp(`spec-1\\.md is not in the kit's review format \\(quality\\.md §3\\): ${gap}`);
    const named = (word) => fmt(`line \\d+ names "${word}" outside the findings table`);
    // a second record of pass 1, approving, under a name with a leading zero (spec-01.md)
    const pass01 = own('', { name: 'spec-01.md', text: (sha) => recordText({ reviewer: 'reviewer-b', at: sha }) });
    const noted = (why) => fmt(`line \\d+ ${why} in the notes`);
    // a tag ticket/<id> at the reviewed commit, and on the branch a newer draft, self-checked, that no review read
    const tagged = (id, wt) => { S.F.g(['tag', `ticket/${id}`, at(wt)], wt); write(path.join(TDIR(wt, id), 'spec.md'), SPEC(id, '- a new edge, read by no review\n')); S.commit(wt, `${id}: spec again`); S.checked(id, 'spec'); };
    // [ticket, ticket fields, its spec review, what it does first (setup), why it is left (null: approved)]
    const cases = [
      // review 13's probes: a finding outside the table in a shape the old deny-list missed, a blocking
      // note with no severity word, an earlier pass's overruled Critical, and doors named other ways
      ['web-81-emoji', {}, { extra: '\u{1F534} Critical: the spec drops the users table. Author: wrong, misread.\n' }, null, named('critical')],
      ['web-82-bullet', {}, { extra: '• Important: no test for the edge; author: wont-fix.\n' }, null, named('important')],
      ['web-83-severity', {}, { extra: '- Severity: Critical. The spec deletes the users table. Disposition: wrong.\n' }, null, named('severity')],
      ['web-84-must-fix', {}, { extra: '- Must fix: the spec deletes the users table. Author disagrees.\n' }, null, named('must fix')],
      ['web-85-door-found', {}, { meta: '- One-way door found: the spec adds a new dependency (left-pad).\n' }, null, named('one-way')],
      ['web-86-issue', {}, { extra: '**Issue 2 (Critical):** drops data. Disposition: wrong\n' }, null, named('critical')],
      ['web-87-finding-f2', {}, { extra: 'Finding F2: Critical, the spec adds a new auth path. Author: wrong.\n' }, null, named('critical')],
      ['web-88-earlier-emoji', {}, { verdict: 'CHANGES', body: finding('Minor', 'fixed'), extra: '\u{1F534} Critical (spec §2): the spec deletes the users table. Disposition: wrong, the reviewer misread.\n' }, again, named('critical')],
      ['web-89-letter', {}, { extra: 'A. Critical: drops data. wont-fix\n' }, null, named('critical')],
      ['web-90-door-section', {}, { extra: '- One-way door (constitution §4): a new dependency, left-pad.\n' }, null, named('one-way')],
      // and the forms its line check found alone
      ...[['arrow', '→ Critical: drops data.', 'critical'], ['roman', 'i. Critical: drops data.', 'critical'], ['star-emoji', '* ❗ Important: no test.', 'important'], ['comma', '- F2, severity Critical', 'severity'], ['implies', 'F2 ⇒ Critical', 'critical']].map(([k, line, word], n) => [`web-29${n}-${k}`, {}, { extra: `${line}\n` }, null, named(word)]),
      // a second door line that names a door, one inside a code fence, a door spelled another way, a door "found", a door in a Minor row
      ['web-42-two-doors', {}, { meta: '- One-way doors: the spec adds a new dependency (left-pad) the ticket does not list\n' }, null, named('one-way')],
      ['web-43-fenced-door', {}, { doors: '', extra: "```\n- One-way doors: none beyond the ticket's\n```\n\nI did not check them.\n\n" }, null, fmt('line \\d+ is a code fence')],
      ['web-182-one-way-spelling', {}, { meta: '- One way doors: the spec adds a new dependency (left-pad) the ticket does not list\n' }, null, named('one way')],
      ['web-183-door-found', {}, { extra: '- One-way door found: a destructive migration the ticket does not list\n' }, null, named('one-way')],
      ['web-184-door-in-row', {}, { body: '| F1 | Minor | spec §2 | spec.md | adds a new dependency, a one-way door the ticket does not list | fixed |\n' }, null, fmt('line \\d+ names "one-way" in a finding: a door is yours to weigh')],
      // the final reviews of PR #877: two records of pass 1 (spec-1.md CHANGES, spec-01.md APPROVE),
      // the CHANGES a Minor or a Critical the author marked fixed with no later pass
      ['web-200-pass-01-minor', {}, { verdict: 'CHANGES', body: finding('Minor', 'fixed') }, pass01, /reviews\/spec-01\.md is no record the kit reads/],
      ['web-201-pass-01-critical', {}, { verdict: 'CHANGES', body: finding('Critical', 'fixed') }, pass01, /reviews\/spec-01\.md is no record the kit reads/],
      // a finding in the notes with no severity word: its id, its disposition, a reviewer holding back
      ['web-202-note-id', {}, { extra: 'F2 (spec §2): the spec deletes the users table with no backup. Disposition: wrong, the author says it is fine.\n' }, null, noted('names "F2"')],
      ['web-203-note-let-go', {}, { extra: 'Security: the spec logs passwords in plain text; the author says out of scope, so I let it go.\n' }, null, noted('says "security"')],
      ['web-204-note-hold', {}, { extra: 'Do not approve until the migration has a rollback.\n' }, null, noted('says "do not approve"')],
      // small capitals read as Latin, and a letter no rule reads as Latin at all
      ['web-205-small-caps', {}, { extra: 'ᴄʀɪᴛɪᴄᴀʟ: the spec drops the users table.\n' }, null, named('critical')],
      ['web-206-unread-letter', {}, { extra: 'ꞯʀɪᴛɪᴄᴀʟ: the spec drops the users table.\n' }, null, fmt("line \\d+ holds a letter the kit can't read as Latin")],
      // a Minor row whose Finding says Critical
      ['web-207-finding-cell', {}, { body: '| F1 | Minor | spec §2 | spec.md | Critical: drops the users table | wont-fix |\n' }, null, fmt('line \\d+ rates F1 Minor, but its Finding says "critical"')],
      // records and draft are read on the branch, never a tag of its name: the newer draft there is no review's
      ['web-208-tag', {}, {}, tagged, /spec-1\.md's verdict does not hold/],
      // a CHANGES verdict, then an APPROVE inside a code fence
      ['web-44-fenced-verdict', {}, { none: true }, own('', { text: (sha) => `${recordText({ body: finding('Minor', ''), verdict: 'CHANGES', at: sha })}\n\`\`\`\nVerdict: APPROVE ${sha}\n\`\`\`\n` }), fmt('line \\d+ is a code fence')],
      // a line separator mid-line, and a zero-width space in a word: what a reader sees is not what a parser reads
      ['web-45-line-separator', {}, { extra: 'Looks fine. More below.\n\n' }, null, fmt('it holds an invisible or line-separator character \\(U\\+2028\\)')],
      ['web-46-zero-width', {}, { extra: '- F2 (Crit​ical): drops data. Disposition: wrong\n\n' }, null, fmt('it holds an invisible or line-separator character \\(U\\+200B\\)')],
      // a severity word in the notes, however written: emphasis, a look-alike letter, a digit after it, another reviewer's scale, a glyph, an emoji, a label
      ['web-47-underscore', {}, { extra: '1. _Important_ (spec §2): no test for the edge.\n\n' }, null, named('important')],
      ['web-48-lookalike', {}, { extra: '- F2 (Сritical): drops data. Disposition: wrong\n\n' }, null, named('critical')],
      ['web-50-digit', {}, { extra: '- F2 Critical1: drops data. Disposition: wrong\n\n' }, null, named('critical')],
      ['web-51-blocker', {}, { extra: '- F2 (Blocker): drops data. Disposition: wrong\n\n' }, null, named('blocker')],
      ['web-52-sev', {}, { extra: 'Sev-1, must fix before approval.\n\n' }, null, named('sev-1')],
      ['web-53-major', {}, { extra: '- F2 Major: drops data.\n\n' }, null, named('major')],
      ['web-174-bullet-glyph', {}, { extra: '• Critical: the spec drops the users table; the author says wont-fix\n' }, null, named('critical')],
      ['web-175-emoji', {}, { extra: '- \u{1F534} **Critical** — no rollback for the migration\n' }, null, named('critical')],
      ['web-176-finding-n', {}, { extra: 'Finding 2 (Critical): drops data.\n' }, null, named('critical')],
      ['web-177-lettered', {}, { extra: 'a. Important: no test for the edge.\n' }, null, named('important')],
      ['web-178-severity-label', {}, { extra: 'Edge case missing.\nSeverity: Critical\n' }, null, named('severity')],
      ['web-179-p0', {}, { extra: 'P0: drops data.\n' }, null, named('p0')],
      // HTML of any kind: an entity, a table, an inline tag
      ['web-49-entity', {}, { extra: '- F2 (&#67;ritical): drops data. Disposition: wrong\n\n' }, null, fmt('line \\d+ holds HTML')],
      ['web-54-html-table', {}, { extra: '<table><tr><td>F2</td><td>see notes</td><td>wrong</td></tr></table>\n\n' }, null, fmt('line \\d+ holds HTML')],
      ['web-180-inline-html', {}, { extra: 'See <b>F2</b>; wont-fix.\n' }, null, fmt('line \\d+ holds HTML')],
      // a line that opens with three backticks but is inline code to a renderer
      ['web-181-backtick-line', {}, { extra: '```note``` open items: none\n' }, null, fmt('line \\d+ is a code fence')],
      // a finding row whose disposition cell reads "Disposition": parseReview takes it for a header; the format reads it as a finding
      ['web-55-disposition-cell', {}, { body: '| F1 | Critical | spec §2 | spec.md | defect: drops data | Disposition |\n' }, null, /spec-1\.md: the kit reads its findings two ways \(F1 \/ none\)/],
      // a record in reviews/ under a name the kit doesn't read, beside a clean spec-1.md: never format-checked, so the supervisor's
      ...['spec-plan-1.md', 'spec-1-adversarial.md', 'spec_1.md', 'spec-1.txt', 'adversarial/spec-1.md', 'spec-1B.md'].map((name, n) => [`web-6${n}-unread`, {}, {}, overruled(name), new RegExp(`reviews/${name.split('/')[0].replace(/[.]/g, '\\.')} is no record the kit reads`)]),
      // only such a file, and no spec-1.md: send names it, never "no spec review"
      ['web-66-only-unread', {}, { none: true }, overruled('spec-plan-1.md'), /reviews\/spec-plan-1\.md is no record the kit reads/],
      // a record of another stage at the spec stage, in the format and raising a Critical, or not in the format
      ['web-185-contract-record', {}, {}, overruled('contract-1.md'), /contract-1\.md, a contract record, raises F1 \(Critical\): yours to read/],
      ['web-186-final-record', {}, {}, own('', { name: 'final-1.md', text: (sha) => `- Reviewer: reviewer-c\n\n- F1 Critical: drops data, wont-fix\n\nVerdict: CHANGES ${sha}\n` }), /final-1\.md is not in the kit's review format \(quality\.md §3\): it does not open with a "# " title line/],
      ['web-36-odd-id', {}, { body: '| F-1 | Important | spec §2 | spec.md | defect: the edge is missing | |\n' }, null, fmt("line \\d+ is a findings row the kit can't read \\(id F-1\\)")],
      // an earlier pass's dissent under an id the parser can't read, then a clean pass: still unread, so the supervisor's
      ['web-37-earlier-odd', {}, { verdict: 'CHANGES', body: '| F-1 | Critical | spec §2 | spec.md | defect: the edge is missing | wrong |\n' }, again, fmt("line \\d+ is a findings row the kit can't read \\(id F-1\\)")],
      // a table with other columns: no Disposition, Severity in another place, a "#" first column
      ['web-38-no-disposition', {}, { none: true }, own('| Id | Severity | Finding |\n|---|---|---|\n| **F1** | Critical | defect: the edge is missing |\n'), fmt('line \\d+ is no findings table header')],
      ['web-95-severity-column', {}, { none: true }, own('| Id | Was | Severity | Finding |\n|---|---|---|---|\n| F1 | Minor | Critical | defect: drops data |\n'), fmt('line \\d+ is no findings table header')],
      ['web-71-hash-header', {}, { none: true }, own('| # | Severity | Finding | Disposition |\n|---|---|---|---|\n| F1 | Minor | other: a word | fixed |\n'), fmt('line \\d+ is no findings table header')],
      // a severity cell other than the four
      ['web-187-high-cell', {}, { body: finding('High', 'fixed') }, null, fmt('line \\d+ rates F1 "High"')],
      // An earlier CHANGES pass's Critical as a bullet, overruled, then a clean pass
      ['web-91-bullet', {}, { verdict: 'CHANGES', body: finding('Minor', 'fixed'), extra: '- F1 (Critical, spec §2): the spec deletes the users table. Disposition: wrong, the reviewer misread.\n\n' }, again, named('critical')],
      ['web-92-numbered', {}, { extra: '1. **Important** (spec §2): no test for the edge.\n\n' }, null, named('important')],
      // a table without leading pipes (GitHub renders it), in place of the table or in the notes
      ['web-93-pipeless', {}, { none: true }, own('Id | Severity | Rule | Where | Finding | Disposition\n---|---|---|---|---|---\nF1 | Critical | spec §2 | spec.md | defect: drops data | wrong\n'), named('severity')],
      ['web-94-pipeless-earlier', {}, { verdict: 'CHANGES', body: finding('Minor', 'fixed'), extra: 'Id | Rule | Where | Finding | Disposition\n---|---|---|---|---\nF2 | spec §2 | spec.md | defect: drops data | wrong: misread\n\n' }, again, fmt('line \\d+ has a cell separator outside the findings table')],
      // a blank line inside the table: the overruled Critical after it is outside the table
      ['web-96-blank-in-table', {}, { verdict: 'CHANGES', body: `${finding('Minor', 'fixed')}\n| F-1 | Critical | spec §2 | spec.md | defect: drops data | wrong: misread |\n` }, again, named('critical')],
      ['web-97-no-separator', {}, { none: true }, own('| Id | Severity | Rule | Where | Finding | Disposition |\n| F1 | Critical | spec §2 | spec.md | defect: drops data | wrong |\n'), fmt('line \\d+ is no separator row under the table header')],
      // an earlier CHANGES pass with no finding row: what it objected to is written some other way
      ['web-98-changes-empty', {}, { verdict: 'CHANGES', extra: 'The edge case is missing; see my notes.\n\n' }, again, fmt('it is CHANGES with no finding row')],
      // a placeholder row that names a severity is no placeholder: its id can't be read
      ['web-72-placeholder-critical', {}, { none: true }, own('| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n| - | Critical | - | - | none | |\n'), fmt("line \\d+ is a findings row the kit can't read \\(id -\\)")],
      // no title, a second verdict in the notes, a line after the verdict
      ['web-188-no-title', {}, { none: true }, own('', { text: (sha) => recordText({ title: '', at: sha }) }), fmt('it does not open with a "# " title line')],
      ['web-189-second-verdict', {}, { extra: 'Verdict: CHANGES 0123456789abcdef0123456789abcdef01234567\n' }, null, fmt('line \\d+ is a second Reviewer, Date, Records or Verdict line')],
      ['web-190-after-verdict', {}, { none: true }, own('', { text: (sha) => `${recordText({ at: sha })}\nOne more thing: the edge.\n` }), fmt('its last line is no "Verdict')],
      // Records in the format are still approved: a Minor finding and "non-blocking" in a note; an
      // empty table's placeholder row; "Findings: none." in place of the table; "High-level" and
      // pipes inside inline code in the notes; a reviewer named with the ticket's id inside a longer
      // name, and one that says it is not the author
      ['web-67-clean-note', {}, { body: finding('Minor', 'fixed'), extra: 'Minor, non-blocking: one word.\n\n' }, null, null],
      ['web-68-placeholder', {}, { none: true }, own('| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n| — | — | — | — | No findings. | |\n'), null],
      ['web-69-says-none', {}, { none: true }, own('Findings: none.\n'), null],
      ['web-70-prose', {}, { body: finding('Minor', 'fixed'), extra: 'High-level summary: the spec reads well.\nThe probe runs `a | b | c` in the shell.\n\n' }, null, null],
      ['web-73-not-author', {}, { reviewer: 'spec-reviewer-1 (fresh subagent, claude-opus; not the author)' }, null, null],
      ['web-199-id-in-name', {}, { reviewer: 'web-199-id-in-name-spec-reviewer (fresh subagent; not the author)' }, null, null],
      ['web-209-accents', {}, { extra: 'Read the whole spec and ran the café fixture; it reads well.\n' }, null, null],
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
