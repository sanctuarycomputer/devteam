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
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { QID, JOBS, check, chore, putJobs, setup, refused, passes } from './fixtures/recurring-registry/shared.mjs';
import { BEHIND, MULTI_BASES } from './lib/kit-1209-recurring-registry.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SPLIT = (key) => new RegExp(`changes the jobs \\(recurring\\.json\\) and also ${key}: one answer lands one change, so split this into two PRs`);

test('A2: a chore adding a job lands only with an answered recurring-edit question showing it, as one merge-chore act', () => {
  const T = setup('add');
  try {
    T.jobsChore('recurring', () => ({ 'ci-main': check() }));
    refused(T.dry('recurring'), /recurring-edit/);
    const q = T.yes({ recurring: { 'ci-main': check() } });
    passes(T.dry('recurring', q));
    passes(T.merge('recurring', ['--approved', q]));
    assert.deepEqual(T.mainJobs(), { 'ci-main': check() });
    const landed = T.acts().filter((a) => a.class === 'merge-chore' && a.approved_by === q);
    assert.equal(landed.length, 1, JSON.stringify(landed));
  } finally { T.done(); }
});

test('A3: editing one field of a live job (every, run, prompt) needs an answer showing the edited job', () => {
  const T = setup('edit');
  try {
    // a job of its own per field, so each question is the only one for its job
    T.onMain(() => ({ 'ci-every': check(), 'ci-run': check(), tidy: chore() }));
    const cases = [
      ['ci-every', 'every', check({ every: '12h' }), check({ every: '24h' })],
      ['ci-run', 'run', check({ run: 'gh run list --limit 2' }), check({ run: 'gh run list --limit 3' })],
      ['tidy', 'prompt', chore({ prompt: 'Delete merged branches, then prune.' }), chore({ prompt: 'Delete every branch.' })],
    ];
    for (const [name, field, edited, otherValue] of cases) {
      const slug = `edit-${name}-${field}`;
      T.jobsChore(slug, (j) => { j[name] = edited; });
      refused(T.dry(slug), /recurring-edit/);
      const q = T.yes({ recurring: { [name]: edited } });
      // the same field edited to another value: the answer showed something else
      T.jobsChore(`${slug}-other`, (j) => { j[name] = otherValue; });
      refused(T.dry(`${slug}-other`, q), new RegExp(`recurring\\.${name}`));
      passes(T.dry(slug, q));
    }
  } finally { T.done(); }
});

test('A4: an answer for one job lands nothing else; a null lands only that removal', () => {
  const T = setup('entries');
  try {
    T.onMain(() => ({ aa: check(), bb: chore() }));
    T.jobsChore('also-adds', (j) => { j.aa = check({ every: '12h' }); j.cc = chore(); });
    refused(T.dry('also-adds'), /recurring-edit/);
    const qa = T.yes({ recurring: { aa: check({ every: '12h' }) } });
    refused(T.dry('also-adds', qa), /recurring\.cc/);
    T.jobsChore('also-edits', (j) => { j.aa = check({ every: '12h' }); j.bb = chore({ every: '2w' }); });
    refused(T.dry('also-edits', qa), /recurring\.bb/);
    T.jobsChore('other-field', (j) => { j.aa = check({ every: '12h', timeout_s: 300 }); });
    refused(T.dry('other-field', qa), /recurring\.aa/);
    T.choreBranch('with-workflow', (wt) => { putJobs(wt, (j) => { j.aa = check({ every: '12h' }); }); fs.appendFileSync(path.join(wt, '.github/workflows/ci.yml'), '# more\n'); });
    refused(T.dry('with-workflow', qa), /outside project\/[^\n]*\.github\/workflows\/ci\.yml/);
    T.jobsChore('exact', (j) => { j.aa = check({ every: '12h' }); });
    passes(T.dry('exact', qa));
    const stop = T.yes({ recurring: { bb: null } });
    T.jobsChore('stop-b', (j) => { delete j.bb; });
    passes(T.dry('stop-b', stop));
    T.jobsChore('stop-b-and-more', (j) => { delete j.bb; j.aa = check({ every: '2h' }); });
    refused(T.dry('stop-b-and-more', stop), /recurring\.aa/);
    // an answer cited on a chore that changes no job lands none of what it showed (task-2 F4)
    T.choreBranch('no-jobs', () => {});
    refused(T.dry('no-jobs', qa), /recurring\.aa[^\n]*leaves it as main has it/);
    // main's jobs moved since the branch: refused until main is merged in, then judged on the head's file
    const stale = T.jobsChore('stale', (j) => { j.dd = check({ every: '8h' }); });
    T.onMain((j) => { j.aa = check({ title: 'A job' }); });
    const qd = T.yes({ recurring: { dd: check({ every: '8h' }) } });
    refused(T.dry('stale', qd), BEHIND());
    T.mergeMainInto(stale, 'chore-stale');
    passes(T.dry('stale', qd));
    // main reorders the jobs' text, the same value, with no answer needed: still a change to the file
    // since the branch parted, so refused until main is merged in
    T.onMain((j) => ({ ...j, ee: check({ every: '12h' }), ff: chore({ every: '1d' }) }));
    const qf = T.yes({ recurring: { ff: null } });
    const late = T.jobsChore('stop-ff', (j) => { delete j.ff; });
    T.onMain((j) => { const { ff, ...rest } = j; return { ff, ...rest }; }, 'main: the jobs reordered');
    refused(T.dry('stop-ff', qf), BEHIND());
    T.mergeMainInto(late, 'chore-stop-ff');
    // the merge keeps main's moved ff, so the branch stops it again on top
    T.commitIn(late, 'chore-stop-ff', (wt) => putJobs(wt, (j) => { delete j.ff; }), 'stop ff again');
    passes(T.dry('stop-ff', qf));
    // criss-cross: two merge bases, so git would merge over a virtual base the kit can't read.
    // Deterministic: B1, whose file is main's, is committed after B2, so merge-base names it.
    const qe = T.yes({ recurring: { ee: null } });
    T.syncMain();
    const before = cliRead(fs.readFileSync, fs, path.join(T.old, JOBS), 'utf8');
    const ago = (secs) => { const d = `${Math.floor(Date.now() / 1000) - secs} +0000`; return { GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d }; };
    T.g(['checkout', '-q', '-b', 'cc-side']);
    putJobs(T.old, (j) => { const { ee, ...rest } = j; return { ee, ...rest }; });
    T.g(['commit', '-qam', 'B2: the jobs text reordered'], T.old, ago(120));
    T.g(['checkout', '-q', 'main']);
    fs.writeFileSync(path.join(T.old, 'README.md'), 'B1\n');
    T.g(['commit', '-qam', 'B1: unrelated'], T.old, ago(60));
    const b1 = T.g(['rev-parse', 'HEAD']);
    const cc = path.join(T.old, '.worktrees/chore-cc');
    T.g(['worktree', 'add', '-q', '-b', 'chore-cc', cc, 'cc-side']);
    T.g(['merge', '-q', '--no-edit', b1], cc);
    T.g(['merge', '-q', '--no-edit', 'cc-side']);
    fs.writeFileSync(path.join(T.old, JOBS), before);
    T.g(['commit', '-qam', 'the jobs text back']);
    T.pushMain();
    putJobs(cc, (j) => { delete j.ee; });
    T.g(['commit', '-qam', 'stop ee'], cc);
    T.g(['push', '-q', 'origin', 'chore-cc'], cc);
    write(path.join(T.old, 'docs/devteam/run/pr/chore-cc.md'), '# chore-cc: jobs\n\n## One-way doors\n\nNone.\n');
    T.g(['fetch', '-q', 'origin']);
    assert.equal(T.g(['merge-base', '--all', 'origin/main', 'origin/chore-cc']).split('\n').length, 2, 'two merge bases');
    const mb = T.g(['merge-base', 'origin/main', 'origin/chore-cc']);
    assert.equal(T.g(['rev-parse', `${mb}:${JOBS}`]), T.g(['rev-parse', `origin/main:${JOBS}`]), 'the named base has main\'s file');
    refused(T.dry('cc', qe), MULTI_BASES());
  } finally { T.done(); }
});

test('A6: one answer, one change: the jobs with another owner setting are refused whatever the answer', () => {
  const T = setup('split');
  try {
    T.choreBranch('with-gates', (wt) => { putJobs(wt, () => ({ 'ci-main': check() })); T.edit((j) => { j.gates = { test: 'true' }; }, wt); });
    T.choreBranch('with-agent', (wt) => { putJobs(wt, () => ({ 'ci-main': check() })); T.edit((j) => { j.agent_command = 'echo other'; }, wt); });
    refused(T.dry('with-gates'), SPLIT('gates'));
    refused(T.dry('with-agent'), SPLIT('agent_command'));
    const rq = T.yes({ recurring: { 'ci-main': check() } });
    const gr = T.run(['ask', '--class', 'governance-edit', '--question', 'Change the agent command?', '--recommendation', 'Yes']);
    const gq = QID.exec(gr.out)[0];
    T.answer(gq);
    for (const [slug, key] of [['with-gates', 'gates'], ['with-agent', 'agent_command']]) for (const q of [null, rq, gq]) refused(T.dry(slug, q), SPLIT(key));
    T.jobsChore('jobs-only', () => ({ 'ci-main': check() }));
    refused(T.dry('jobs-only', gq), /recurring-edit/);
  } finally { T.done(); }
});

test('A7: a chore that only removes a job lands only with an answer whose change is that name: null; deleting the file stops every job', () => {
  const T = setup('remove');
  try {
    T.onMain(() => ({ 'old-job': chore() }));
    T.jobsChore('stop', (j) => { delete j['old-job']; });
    refused(T.dry('stop'), /recurring-edit/);
    // the file deleted is the stop of every job: with no answer it is refused too
    T.jobsChore('drop-file', () => null);
    refused(T.dry('drop-file'), /recurring-edit/);
    const q = T.yes({ recurring: { 'old-job': null } });
    passes(T.dry('drop-file', q));
    passes(T.merge('stop', ['--approved', q]));
    assert.deepEqual(T.mainJobs(), {});
  } finally { T.done(); }
});
