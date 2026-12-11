// Owner is a design or graph review's severity (quality.md §3). In a spec, task or final review it
// would block nothing, so check-ticket refuses the row, never reads it as anything (EA note).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture } from './lib/kit.mjs';

const F = fleetFixture('review-owner-row');
after(() => F.done());
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const record = (rows) => `# Final review, pass 1\n\n- Reviewer: reviewer-b\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n${rows.join('\n')}\n\nVerdict: APPROVE ${'a'.repeat(40)}\n`;

test('an Owner row in a final review is refused by check-ticket, saying what to write instead', () => {
  F.run(F.old, ['ticket', 'add', 'kit-01-owner', '--json', JSON.stringify({ title: 'kit-01-owner', feature: 'chores', component: 'kit', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['a.js'], done_when: ['an Owner row is refused'], notes: 'n' })], SUP);
  F.g(['checkout', '-qb', 'ticket/kit-01-owner'], F.old);
  const rel = 'docs/devteam/project/tickets/kit-01-owner/reviews/final-1.md';
  fs.mkdirSync(path.dirname(path.join(F.old, rel)), { recursive: true });
  const check = (rows) => {
    fs.writeFileSync(path.join(F.old, rel), record(rows));
    F.g(['add', rel], F.old);
    F.g(['commit', '-qm', 'a final review'], F.old);
    const r = F.run(F.old, ['check-ticket', 'kit-01-owner'], SUP);
    return `${r.out}\n${r.err}`;
  };
  const said = check(['| F1 | Owner | constitution §4 | a.js:1 | a one-way door | |', '| F2 | **owner** | constitution §4 | a.js:2 | another | fixed |']);
  assert.match(said, /final-1\.md F1 has the severity Owner, which only a design or graph review uses \(quality\.md §3\): in a final review write Critical or Important, and raise the owner's matter as a question \(ask\)/, said);
  assert.match(said, /final-1\.md F2 has the severity Owner/, 'marked, any case');
  assert.doesNotMatch(check(['| F1 | Important | spec | a.js:1 | a gap | fixed |']), /has the severity Owner/, 'no Owner row, no refusal');
});
