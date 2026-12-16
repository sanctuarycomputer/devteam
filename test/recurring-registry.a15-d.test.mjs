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
// kit-1210: two histories each from a15-b and a15-c, unchanged, so each file stays under 60 s
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { PROJ, JOBS, ZZ, jobsText, putJson, refused } from './fixtures/recurring-registry/shared.mjs';
import { BEHIND, NOT_DIR, FIVE, plainLand, reaches, history } from './lib/kit-1209-recurring-registry.mjs';

const DRAFT = `${PROJ}/jobs-draft.json`;

history('refused: main renames another file into the jobs file while the branch edits it', (T, how) => {
  T.onMainDo((cwd) => write(path.join(cwd, DRAFT), jobsText(FIVE())), 'main: a draft');
  T.choreBranch('draft', (wt) => putJson(wt, DRAFT, (j) => { j.zz = ZZ; }));
  T.onMainDo((cwd) => T.g(['mv', DRAFT, JOBS], cwd), 'main: the draft is the jobs file');
  reaches(plainLand(T, 'chore-draft', how), 'zz');
  refused(T.dry('draft'), BEHIND(how));
  refused(T.merge('draft'), BEHIND(how));
  assert.equal(Object.hasOwn(T.mainJobs(), 'zz'), false, 'zz did not land');
});

history('refused: the branch renames another file into the jobs file while main edits it', (T, how) => {
  T.onMainDo((cwd) => write(path.join(cwd, DRAFT), jobsText(FIVE())), 'main: a draft');
  T.choreBranch('draft', (wt) => T.g(['mv', DRAFT, JOBS], wt));
  T.onMainDo((cwd) => putJson(cwd, DRAFT, (j) => { j.zz = ZZ; }), 'main: the draft edited');
  reaches(plainLand(T, 'chore-draft', how), 'zz');
  refused(T.dry('draft'), BEHIND(how));
  refused(T.merge('draft'), BEHIND(how));
  assert.equal(T.has('origin/main', JOBS), false, 'no jobs file landed');
});

history('refused: the branch makes docs/devteam/project a symlink, with no jobs file at the base', (T, how) => {
  T.choreBranch('link', (wt) => { fs.renameSync(path.join(wt, PROJ), path.join(wt, 'docs/devteam/proj-real')); fs.symlinkSync('proj-real', path.join(wt, PROJ)); });
  T.onMainFile('README.md', 'main moves\n');
  const pl = plainLand(T, 'chore-link', how);
  assert.equal(pl.conflict, false, pl.why);
  assert.equal(pl.parent?.mode, '120000', 'plain git lands a link at the project dir');
  // spec step 1 runs first: the head's project dir is not a directory, so that is the refusal
  refused(T.dry('link'), NOT_DIR);
  refused(T.merge('link'), NOT_DIR);
  assert.match(T.g(['ls-tree', 'origin/main', '--', PROJ]), /^040000 tree /, 'the project dir is still a directory');
});

history('refused: the branch moves project/ away while main adds the jobs file', (T, how) => {
  T.choreBranch('away', (wt) => T.g(['mv', PROJ, 'docs/devteam/moved'], wt));
  T.onMain(() => ({ zz: ZZ }), 'main: a job');
  // with directory renames on, main's file follows the move: its job stops, with no answer
  const pl = plainLand(T, 'chore-away', how, { renames: true });
  assert.equal(pl.conflict, false, pl.why);
  assert.equal(pl.entry, null, 'plain git lands no jobs file');
  assert.ok(pl.has('docs/devteam/moved/recurring.json'), 'main\'s file lands elsewhere');
  refused(T.dry('away'), BEHIND(how));
  refused(T.merge('away'), BEHIND(how));
  assert.deepEqual(T.mainJobs(), { zz: ZZ }, 'main\'s job stays');
});
