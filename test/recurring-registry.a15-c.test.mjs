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
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { PROJ, JOBS, ZZ, jobsText, putJson, refused } from './fixtures/recurring-registry/shared.mjs';
import { BEHIND, NOT_REGULAR, NOT_DIR, FIVE, plainLand, reaches, history, twoFiles, moveTwo } from './lib/kit-1209-recurring-registry.mjs';

const ASIDE = `${PROJ}/jobs-aside.json`;

history('refused: main copies the jobs file away and back while the branch edits the copy', (T, how) => {
  T.onMain(() => FIVE());
  const before = T.g(['rev-parse', `origin/main:${JOBS}`]);
  // copied away (both paths hold it), then the jobs file removed: the branch parts here
  T.onMainDo((cwd) => fs.copyFileSync(path.join(cwd, JOBS), path.join(cwd, ASIDE)), 'main: the jobs copied aside');
  assert.equal(T.g(['rev-parse', `origin/main:${ASIDE}`]), before, 'a byte copy beside the jobs file');
  T.onMainDo((cwd) => fs.rmSync(path.join(cwd, JOBS)), 'main: the jobs file removed, the copy kept');
  T.choreBranch('aside', (wt) => putJson(wt, ASIDE, (j) => { j.zz = ZZ; }));
  // copied back from the aside file, which main then removes
  T.onMainDo((cwd) => { fs.copyFileSync(path.join(cwd, ASIDE), path.join(cwd, JOBS)); fs.rmSync(path.join(cwd, ASIDE)); }, 'main: the jobs copied back');
  // unlike the renamed draft: this path held the jobs before, and main's file is the same blob again
  assert.equal(T.g(['rev-parse', `origin/main:${JOBS}`]), before, 'main\'s jobs file is the one it had before the copy');
  const mb = T.g(['merge-base', 'origin/main', 'origin/chore-aside']);
  assert.equal(T.has(mb, JOBS), false, 'the base has no jobs file');
  assert.equal(T.g(['rev-parse', `${mb}~1:${JOBS}`]), before, 'the base\'s parent had it');
  reaches(plainLand(T, 'chore-aside', how), 'zz');
  refused(T.dry('aside'), BEHIND(how));
  refused(T.merge('aside'), BEHIND(how));
  assert.equal(Object.hasOwn(T.mainJobs(), 'zz'), false, 'zz did not land');
});

history('refused: main renames old/recurring.json into the jobs file and breaks it; the branch adds a byte copy of the broken file and edits the old path (plan-7 P1)', (T, how) => {
  const OLD = `${PROJ}/old/recurring.json`;
  const broken = jobsText(FIVE()).replace(/\n\}\n$/, '\n');
  T.onMainDo((cwd) => write(path.join(cwd, OLD), jobsText(FIVE())), 'main: old/recurring.json');
  T.choreBranch('copy', (wt) => { write(path.join(wt, JOBS), broken); putJson(wt, OLD, (j) => { j.zz = ZZ; }); });
  T.onMainDo((cwd) => { T.g(['mv', OLD, JOBS], cwd); fs.writeFileSync(path.join(cwd, JOBS), broken); }, 'main: old/recurring.json into the jobs file, broken');
  assert.equal(T.g(['rev-parse', `origin/chore-copy:${JOBS}`]), T.g(['rev-parse', `origin/main:${JOBS}`]), 'the head\'s file is main\'s broken one');
  reaches(plainLand(T, 'chore-copy', how), 'zz');
  refused(T.dry('copy'), BEHIND(how));
  refused(T.merge('copy'), BEHIND(how));
  assert.equal(T.g(['show', `origin/main:${JOBS}`]).includes('"zz"'), false, 'zz did not land');
});

history('refused: é/recurring.json carried into project/ by a directory rename (names read with -z)', (T, how) => {
  T.onMainDo((cwd) => twoFiles(cwd, 'é'), 'main: é/');
  T.choreBranch('accent', (wt) => write(path.join(wt, 'é/recurring.json'), jobsText({ zz: ZZ })));
  T.onMainDo((cwd) => moveTwo(T, cwd, 'é', PROJ), 'main: é/ into project/');
  reaches(plainLand(T, 'chore-accent', how, { renames: true }), 'zz');
  refused(T.dry('accent'), BEHIND(how));
  refused(T.merge('accent'), BEHIND(how));
  assert.equal(T.has('origin/main', JOBS), false, 'no jobs file landed');
});

history('refused: the branch adds docs/devteam/project/recurring.json/x', (T, how) => {
  T.choreBranch('dir', (wt) => write(path.join(wt, JOBS, 'x'), jobsText({ zz: ZZ })));
  T.onMainFile('README.md', 'main moves\n');
  const pl = plainLand(T, 'chore-dir', how);
  assert.equal(pl.conflict, false, pl.why);
  assert.equal(pl.entry?.type, 'tree', 'plain git lands a directory at the jobs file');
  // spec step 1 runs first: the head's jobs file doesn't read (a directory), so that is the refusal
  refused(T.dry('dir'), NOT_REGULAR);
  refused(T.merge('dir'), NOT_REGULAR);
  assert.equal(T.has('origin/main', JOBS), false, 'nothing landed at the jobs file');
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
