// The final reviews of PR #877 (A and B) found records the standing approval still approved: two
// records of one pass (spec-1.md CHANGES beside spec-01.md APPROVE, so the name order chose the
// latest), a finding in the notes with no severity word (its id, its disposition, a reviewer holding
// back: now a record with no Blocking line, or one that names no blocking row), small capitals and letters no rule reads, a Minor row whose Finding says Critical, and a tag
// ticket/<id> read in place of the branch. Each is a risk normal ticket that would otherwise be
// approved; the request is the supervisor's. Its own file: the records file is near CI's 300 s watchdog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { setup, TDIR, finding, recordText, SPEC } from './lib/standing-fixture.mjs';

test('two records of one pass, a finding in the notes or a Finding cell, an unread letter, or a tag: the supervisor\'s', () => {
  const S = setup('standing-final-reviews');
  try {
    const at = (wt) => S.F.g(['rev-parse', 'HEAD'], wt);
    const own = (findings, { name = 'spec-1.md', text } = {}) => (id, wt) => { write(path.join(TDIR(wt, id), 'reviews', name), text ? text(at(wt)) : recordText({ at: at(wt) }).replace(/\| Id \|[^]*?\n\n/, `${findings}\n`)); S.commit(wt, `${id}: ${name}`); };
    const fmt = (gap) => new RegExp(`spec-1\\.md is not in the kit's review format \\(quality\\.md §3\\): ${gap}`);
    // a second record of pass 1, approving, under a name with a leading zero (spec-01.md)
    const pass01 = own('', { name: 'spec-01.md', text: (sha) => recordText({ reviewer: 'reviewer-b', at: sha }) });
    // a tag ticket/<id> at the reviewed commit, and on the branch a newer draft, self-checked, that no review read
    const tagged = (id, wt) => { S.F.g(['tag', `ticket/${id}`, at(wt)], wt); write(path.join(TDIR(wt, id), 'spec.md'), SPEC(id, '- a new edge, read by no review\n')); S.commit(wt, `${id}: spec again`); S.checked(id, 'spec'); };
    // [ticket, ticket fields, its spec review, what it does first (setup), why it is left (null: approved)]
    const cases = [
      // the final reviews of PR #877: two records of pass 1 (spec-1.md CHANGES, spec-01.md APPROVE),
      // the CHANGES a Minor or a Critical the author marked fixed with no later pass
      ['web-200-pass-01-minor', {}, { verdict: 'CHANGES', body: finding('Minor', 'fixed') }, pass01, /reviews\/spec-01\.md is no record the kit reads/],
      ['web-201-pass-01-critical', {}, { verdict: 'CHANGES', body: finding('Critical', 'fixed') }, pass01, /reviews\/spec-01\.md is no record the kit reads/],
      // a dissent in the notes is never read: what blocks is the table and the Blocking line, so a
      // record with no Blocking line, or one naming a finding the table doesn't rate blocking, is the supervisor's
      ['web-202-note-id', {}, { blocking: '', extra: 'F2 (spec §2): the spec deletes the users table with no backup. Disposition: wrong, the author says it is fine.\n' }, null, fmt('line \\d+ is where the "Blocking: none" \\(or "Blocking: <ids>"\\) line goes')],
      ['web-203-note-let-go', {}, { blocking: 'Blocking: F2', extra: 'Security: the spec logs passwords in plain text; the author says out of scope, so I let it go.\n' }, null, fmt('line \\d+ says "Blocking: F2", but the table\'s Critical and Important rows are none')],
      ['web-204-note-hold', {}, { blocking: 'Blocking: none.', extra: 'Do not approve until the migration has a rollback.\n' }, null, fmt('line \\d+ is no "Blocking: none" or "Blocking: <ids>" line')],
      // small capitals in the notes read as Latin, and are prose there (the notes are not read for
      // findings, final reviews E and F); a letter no rule reads as Latin at all is still refused
      ['web-205-small-caps', {}, { extra: 'ᴄʀɪᴛɪᴄᴀʟ: the spec drops the users table.\n' }, null, null],
      ['web-206-unread-letter', {}, { extra: 'ꞯʀɪᴛɪᴄᴀʟ: the spec drops the users table.\n' }, null, fmt("line \\d+ holds a letter the kit can't read as Latin")],
      // a Minor row whose Finding says Critical
      ['web-207-finding-cell', {}, { body: '| F1 | Minor | spec §2 | spec.md | Critical: drops the users table | wont-fix |\n' }, null, fmt('line \\d+ rates F1 Minor, but its Finding says "critical"')],
      // records and draft are read on the branch, never a tag of its name: the newer draft there is no review's
      ['web-208-tag', {}, {}, tagged, /spec-1\.md's verdict does not hold/],
      // still approved: a note with an accented word, the control
      ['web-209-accents', {}, { extra: 'Read the whole spec and ran the café fixture; it reads well.\n' }, null, null],
      ['web-210-control', {}, {}, null, null],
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
    // the kit's act names the request it answered (for): how its own reply is told from a send-back
    const act = S.acts('web-210-control', 'approve-spec')[0];
    if (act?.for !== sent.get('web-210-control').id) wrong.push(`web-210-control: its act's for is ${act?.for}, not its request ${sent.get('web-210-control').id}`);
    assert.deepEqual(wrong, []);
  } finally { S.F.done(); }
});
