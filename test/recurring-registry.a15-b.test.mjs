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
import { write } from './lib/kit.mjs';
import { PROJ, JOBS, NOTES, ZZ, jobsText, putJson, putJobs, refused } from './fixtures/recurring-registry/shared.mjs';
import { BEHIND, MULTI_BASES, FIVE, plainLand, reaches, history, twoFiles, moveTwo } from './lib/kit-1209-recurring-registry.mjs';

const DRAFT = `${PROJ}/jobs-draft.json`;

history('refused: a criss-cross, two merge bases', (T, how) => {
  T.onMain(() => FIVE());
  const wt = T.choreBranch('cx', (w) => write(path.join(w, NOTES), 'x1\n'));
  T.onMainFile(`${PROJ}/m1.md`, 'm1\n', 'm1');
  const m1 = T.g(['rev-parse', 'origin/main']);
  // main takes the chore's first commit; the chore takes m1, not main's tip; then adds zz
  T.syncMain();
  T.g(['merge', '-q', '--no-ff', '-m', 'main takes x1', 'origin/chore-cx']);
  T.pushMain();
  T.g(['merge', '-q', '--no-ff', '-m', 'the chore takes m1', m1], wt);
  T.commitIn(wt, 'chore-cx', (w) => putJobs(w, (j) => { j.zz = ZZ; }), 'add zz');
  T.g(['fetch', '-q', 'origin']);
  assert.equal(T.g(['merge-base', '--all', 'origin/main', 'origin/chore-cx']).split('\n').length, 2, 'two merge bases');
  reaches(plainLand(T, 'chore-cx', how), 'zz');
  refused(T.dry('cx'), MULTI_BASES(how));
  refused(T.merge('cx'), MULTI_BASES(how));
  assert.equal(Object.hasOwn(T.mainJobs(), 'zz'), false, 'zz did not land');
});

history('refused: the branch adds other/recurring.json while main renames other/ into project/', (T, how) => {
  T.onMainDo((cwd) => twoFiles(cwd, 'other'), 'main: other/');
  T.choreBranch('other', (wt) => write(path.join(wt, 'other/recurring.json'), jobsText({ zz: ZZ })));
  T.onMainDo((cwd) => moveTwo(T, cwd, 'other', PROJ), 'main: other/ into project/');
  reaches(plainLand(T, 'chore-other', how, { renames: true }), 'zz');
  refused(T.dry('other'), BEHIND(how));
  refused(T.merge('other'), BEHIND(how));
  assert.equal(T.has('origin/main', JOBS), false, 'no jobs file landed');
});

history('refused: the branch edits other/recurring.json while main renames other/ into project/', (T, how) => {
  T.onMainDo((cwd) => { twoFiles(cwd, 'other'); write(path.join(cwd, 'other/recurring.json'), jobsText(FIVE())); }, 'main: other/, with a recurring.json');
  T.choreBranch('other-edit', (wt) => putJson(wt, 'other/recurring.json', (j) => { j.zz = ZZ; }));
  T.onMainDo((cwd) => { moveTwo(T, cwd, 'other', PROJ); T.g(['mv', 'other/recurring.json', JOBS], cwd); }, 'main: other/ into project/');
  assert.deepEqual(T.mainJobs(), FIVE(), 'main\'s jobs file is other/recurring.json moved');
  reaches(plainLand(T, 'chore-other-edit', how, { renames: true }), 'zz');
  refused(T.dry('other-edit'), BEHIND(how));
  refused(T.merge('other-edit'), BEHIND(how));
  assert.equal(Object.hasOwn(T.mainJobs(), 'zz'), false, 'zz did not land');
});

history('refused: the branch renames other/ into project/ while main adds other/recurring.json (the mirror)', (T, how) => {
  T.onMainDo((cwd) => twoFiles(cwd, 'other'), 'main: other/');
  T.choreBranch('mirror', (wt) => moveTwo(T, wt, 'other', PROJ));
  T.onMainDo((cwd) => write(path.join(cwd, 'other/recurring.json'), jobsText({ zz: ZZ })), 'main: other/recurring.json');
  reaches(plainLand(T, 'chore-mirror', how, { renames: true }), 'zz');
  refused(T.dry('mirror'), BEHIND(how));
  refused(T.merge('mirror'), BEHIND(how));
  assert.equal(T.has('origin/main', JOBS), false, 'no jobs file landed');
});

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
