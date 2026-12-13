// The job registry (kit-162; design recurring-checks-and-chores-under-upkeep, C3 and "Registering",
// as the owner's "Separate file now" changed it): the jobs live in a file of their own,
// docs/devteam/project/recurring.json, and a change to it lands only as an answered recurring-edit
// question showed it, entry by entry. What lands is known only when the branch contains main's tip,
// or when no recurring.json changed on either side since a single merge base; every other PR is told
// to merge main in. Also: ask --class recurring-edit --change, the 100-runs-a-day cap, ticket and plan
// branches, Upkeep's holds, recurring list, show and apply, supervisor.md, and settings.md holding no
// jobs. Each test is a fixture repo with a bare origin and forge "git", run through the kit's commands;
// the histories of A15 are also landed with plain git, to show what the refusal keeps out. The A15
// landing tests are in test/recurring-registry.landing.test.mjs, the A5 answer tests in
// test/recurring-registry.answer.test.mjs, and what they share is in
// test/fixtures/recurring-registry/shared.mjs (final-14 F2).
// Run with TMUX unset: no fixture here starts or stops a tmux server.
// kit-1209: split from test/recurring-registry.test.mjs (whole tests)
import assert from 'node:assert/strict';
import path from 'node:path';
import { write, gitShim } from './lib/kit.mjs';
import { QID, NOTES, ZZ, check, refused, passes } from './fixtures/recurring-registry/shared.mjs';
import { BEHIND, FIVE, plainLand, reaches, history } from './lib/kit-1209-recurring-registry.mjs';

const behind = (T, branch) => assert.throws(() => T.g(['merge-base', '--is-ancestor', 'origin/main', `origin/${branch}`]), `${branch} doesn't contain main's tip`);

history('cleared: an up-to-date answered chore lands exactly its answered change, merged with directory renames off', (T, how) => {
  T.onMain(() => ({ aa: check({ title: 'A job' }) }));
  T.jobsChore('up', (j) => { j.zz = ZZ; });
  refused(T.dry('up'), /recurring-edit/);
  const q = T.yes({ recurring: { zz: ZZ } });
  const spy = gitShim(T);
  passes(T.merge('up', ['--approved', q], spy.env));
  assert.deepEqual(T.mainJobs(), { aa: check({ title: 'A job' }), zz: ZZ });
  // forge git lands with directory-rename moves off, whatever the user's git config says (plan-7 P2)
  assert.match(spy.calls(), /(^| )-c merge\.directoryRenames=conflict -c commit\.cleanup=verbatim -c merge\.log=false merge --no-ff/m);
});

history('cleared: a behind PR touching only docs/other.md and project/notes.md lands, main having moved by another file', (T, how) => {
  T.onMain(() => FIVE());
  T.choreBranch('other', (wt) => { write(path.join(wt, 'docs/other.md'), 'o\n'); write(path.join(wt, NOTES), 'n\n'); });
  T.onMainFile('README.md', 'main moves\n');
  behind(T, 'chore-other');
  // docs/other.md is outside project/: a chore lands it only with an owner's answer, here a governance-edit one
  const gr = T.run(['ask', '--class', 'governance-edit', '--question', 'Should I add docs/other.md?', '--recommendation', 'Yes']);
  passes(gr);
  const gq = QID.exec(gr.out)[0];
  T.answer(gq);
  passes(T.checkPr('chore-other'));
  passes(T.dry('other', gq));
  passes(T.merge('other', ['--approved', gq]));
  assert.deepEqual(T.mainJobs(), FIVE(), 'main\'s jobs land');
  assert.equal(T.g(['show', 'origin/main:docs/other.md']), 'o');
});

history('refused: a behind chore adding a job', (T, how) => {
  T.onMain(() => FIVE());
  T.jobsChore('add', (j) => { j.zz = ZZ; });
  T.onMainFile('README.md', 'main moves\n');
  behind(T, 'chore-add');
  reaches(plainLand(T, 'chore-add', how), 'zz');
  refused(T.dry('add'), BEHIND(how));
  const q = T.yes({ recurring: { zz: ZZ } });
  refused(T.dry('add', q), BEHIND(how));
  refused(T.merge('add', ['--approved', q]), BEHIND(how));
  assert.equal(Object.hasOwn(T.mainJobs(), 'zz'), false, 'zz did not land');
});

history('refused: a behind PR touching nothing, after main landed a job (no plain-git proof: plain git lands main\'s jobs)', (T, how) => {
  T.onMain(() => FIVE());
  T.choreBranch('notes', (wt) => write(path.join(wt, NOTES), 'n\n'));
  T.onMain((j) => { j.ff = check({ title: 'F job', run: 'echo ff' }); }, 'main: a job lands');
  refused(T.dry('notes'), BEHIND(how));
  refused(T.merge('notes'), BEHIND(how));
  assert.equal(T.has('origin/main', NOTES), false, 'the PR did not land');
});
