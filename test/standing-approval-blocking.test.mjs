// The final reviews C and D of PR #877 pulled the notes rule two ways: a word list let prose dissent
// through ("blocked … I would reject it" was approved), and the same list refused honest notes, so
// the approval fired on about 4% of real stages. A reviewer's dissent is now structural: a row at
// Important or above with its id on the record's "Blocking:" line, or a CHANGES verdict. The notes
// are free prose the kit doesn't read for findings, and a record with no "Blocking: none" line, or one
// that names what the table doesn't rate blocking, is the supervisor's. A light row names no severity,
// data loss or security hole in any cell. And at the plan stage (C's F1) the spec it builds on is read
// again: still the draft approve-spec approved, its records at the head still clean.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { setup, TDIR, finding, recordText, SPEC } from './lib/standing-fixture.mjs';

// every case's outcome, so a broken rule names its case (and a mutation check names each one)
const outcomes = (S, cases, sent, r, cls) => {
  const opened = S.open();
  const wrong = [];
  for (const [id, why] of cases) {
    const said = sent.get(id)?.why ?? r.left.find((l) => l.ticket === id)?.why ?? '(not judged)';
    const approved = S.acts(id, cls).length;
    if (!why) { if (approved !== 1) wrong.push(`${id}: not approved (${said})`); continue; }
    if (!why.test(said)) wrong.push(`${id}: left for "${said}", expected ${why}`);
    if (approved) wrong.push(`${id}: approved`);
    if (!opened.some((m) => m.created_by === id && m.kind === 'review-request')) wrong.push(`${id}: its request is not open for the supervisor`);
  }
  return wrong;
};

test('what blocks is the table and the Blocking line, never the notes; a light row names no severity in any cell', () => {
  const S = setup('standing-blocking');
  try {
    const fmt = (gap) => new RegExp(`spec-1\\.md is not in the kit's review format \\(quality\\.md §3\\): line \\d+ ${gap}`);
    const row = (cells) => `| F1 | Minor | ${cells.rule ?? 'spec §2'} | ${cells.where ?? 'spec.md'} | ${cells.finding ?? 'other: a word'} | |\n`;
    // C's probe web-305, word for word
    const dissent = 'This is blocked until the migration has a rollback; I would reject it as written.\n';
    // D's honest notes: checks, tasks, done-whens and an earlier pass's finding by id, and words the old list refused
    const honest = "Re-ran C1's red cell and saw it fail. Walked T2 and T3; DW3 is covered. Pass 1's F1-2 is fixed. No security concerns. Looked for defects in the import and found none. Ran under Node 20; compared MD5 sums. Target is ES2022.\n";
    // [ticket, its spec review, why it is left (null: approved)]
    const cases = [
      ['web-330-honest-notes', { body: row({}), extra: honest }, null],
      // C's dissent in prose: with no Blocking line the record is the supervisor's; with "Blocking: none"
      // the reviewer has said nothing blocks, and prose is no channel for a dissent (quality.md §3)
      ['web-331-prose-no-line', { blocking: '', extra: dissent }, fmt('is where the "Blocking: none" \\(or "Blocking: <ids>"\\) line goes')],
      ['web-332-prose-not-read', { extra: dissent }, null],
      // a Blocking line naming what the table doesn't rate blocking, or written with a look-alike letter
      ['web-333-blocking-unrated', { body: row({}), blocking: 'Blocking: F1' }, fmt('says "Blocking: F1", but the table\'s Critical and Important rows are none')],
      ['web-334-blocking-lookalike', { blocking: 'Blocking: nоne' }, fmt('is no "Blocking: none" or "Blocking: <ids>" line')],
      // C's and D's Minor: a severity in the Rule or Where cell of a light row, and the harms only a blocking finding names
      ['web-335-rule-cell', { body: row({ rule: 'Critical: data loss' }) }, fmt('rates F1 Minor, but its Rule says "critical"')],
      ['web-336-where-cell', { body: row({ where: 'CRITICAL' }) }, fmt('rates F1 Minor, but its Where says "critical"')],
      ['web-337-data-loss', { body: row({ finding: 'defect: data loss when the import fails' }) }, fmt('rates F1 Minor, but its Finding says "data loss"')],
      ['web-338-security-hole', { body: row({ finding: 'defect: a security hole in the token check' }) }, fmt('rates F1 Minor, but its Finding says "security hole"')],
      // D's Suggestions: a unit in µs is read, and a Cyrillic look-alike in an id is no id
      ['web-339-micro', { body: row({ finding: 'other: 200 µs slower on the big fixture' }) }, null],
      ['web-340-cyrillic-id', { body: '| С2 | Minor | spec §2 | spec.md | other: a word | |\n' }, fmt("is a findings row the kit can't read \\(id С2\\)")],
    ];
    const sent = new Map();
    for (const [id, how] of cases) {
      S.add(id);
      const wt = S.branch(id);
      S.reviewed(id, wt, 'spec', how);
      sent.set(id, S.send(id, `${id}: reviewed, please approve`));
    }
    const r = S.sweep();
    assert.deepEqual(outcomes(S, cases, sent, r, 'approve-spec'), []);
  } finally { S.F.done(); }
});

test("at the plan stage the spec it builds on is read again: rewritten since its approval, or a new spec record that dissents, is the supervisor's", () => {
  const S = setup('standing-plan-spec');
  try {
    const at = (wt) => S.F.g(['rev-parse', 'HEAD'], wt);
    // C's probes: after the spec's standing approval, the spec rewritten with no review or self-check
    // (web-311), or a new spec-2.md that is CHANGES with an undisposed Critical (web-312)
    const rewrite = (id, wt) => { write(path.join(TDIR(wt, id), 'spec.md'), SPEC(id, '- the import now deletes every existing user row first\n')); S.commit(wt, `${id}: spec rewritten`); };
    const dissent = (id, wt) => { write(path.join(TDIR(wt, id), 'reviews/spec-2.md'), recordText({ title: '# Spec review, pass 2', reviewer: 'reviewer-c', body: finding('Critical', ''), verdict: 'CHANGES', at: at(wt) })); S.commit(wt, `${id}: spec review 2`); };
    const cases = [
      ['web-310-control', null, null],
      ['web-311-spec-rewritten', rewrite, /web-311-spec-rewritten's spec\.md at [0-9a-f]{12} is not the draft a-\S+ approved/],
      ['web-312-spec-dissent', dissent, /the spec it builds on: spec-2\.md is no named APPROVE/],
    ];
    const wts = new Map();
    for (const [id] of cases) {
      S.add(id);
      const wt = S.branch(id);
      wts.set(id, wt);
      S.reviewed(id, wt, 'spec');
      S.ask(id);
    }
    assert.deepEqual(S.sweep().approved.map((a) => a.ticket).sort(), cases.map(([id]) => id).sort(), 'each spec is standing-approved first');
    const sent = new Map();
    for (const [id, after] of cases) {
      const wt = wts.get(id);
      after?.(id, wt);
      S.reviewed(id, wt, 'plan');
      sent.set(id, S.send(id, `${id}: plan reviewed, please approve`));
    }
    const r = S.sweep();
    assert.deepEqual(outcomes(S, cases.map(([id, , why]) => [id, why]), sent, r, 'approve-plan'), []);
  } finally { S.F.done(); }
});
