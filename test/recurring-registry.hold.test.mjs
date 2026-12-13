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
import { multiFixture, write, json } from './lib/kit.mjs';
import { SUP, QID, JOBS, check, chore, putJobs, setup, refused, passes } from './fixtures/recurring-registry/shared.mjs';

const HEADER = 'This answer approves exactly these job changes, and no other:';
const OWNERS = /changes the jobs \(recurring\.json\): they are the owner's, so they land only in the supervisor's chore PR/;

// the hourly four (96) and five daily ones: 101 runs a day
const OVER = () => ({ ...Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`hourly-${i + 1}`, check({ every: '1h' })])), extra: chore({ every: '1d' }), more: chore({ every: '1d' }), most: chore({ every: '1d' }), last: chore({ every: '1d' }), final: chore({ every: '1d' }) });


test('A8: the registry chore waits while Upkeep is drained or parked; --force goes ahead, logged', () => {
  for (const mode of ['drain', 'park']) {
    const T = setup(`hold-${mode}`);
    try {
      // only a fleet move holds Upkeep (it is never paused, the owner's 2026-11-30 ruling)
      T.ok(['fleet', mode, '--move', '--owner', '--reason', 'a test'], {});
      refused(T.run(['chore', 'start', 'recurring']), /Upkeep/);
      passes(T.run(['chore', 'start', 'recurring', '--force']));
      const forced = T.acts().filter((a) => a.class === 'goal-hold' && (a.refs ?? []).includes('chore-recurring'));
      assert.equal(forced.length, 1, JSON.stringify(T.acts()));
      assert.equal(forced[0].what, `started chore-recurring while Upkeep is ${mode === 'drain' ? 'drained' : 'parked'}, with --force`);
      assert.deepEqual(forced[0].refs, ['upkeep', 'chore-recurring']);
      T.g(['worktree', 'remove', '--force', path.join(T.old, '.worktrees/chore-recurring')]);
      T.g(['branch', '-D', 'chore-recurring']);
      T.jobsChore('recurring', () => ({ 'ci-main': check() }));
      const q = T.yes({ recurring: { 'ci-main': check() } });
      refused(T.merge('recurring', ['--approved', q]), /Upkeep|goal is/);
      passes(T.merge('recurring', ['--approved', q, '--force']));
      const act = T.acts().find((a) => a.class === 'merge-chore' && a.approved_by === q);
      assert.match(act.what, /with --force/);
      // a chore of another slug that changes the jobs is held too
      T.jobsChore('jobs-other', (j) => { j.tidy = chore(); });
      const q2 = T.yes({ recurring: { tidy: chore() } });
      refused(T.dry('jobs-other', q2), /Upkeep|goal is/);
      // a record-keeping slug that changes the jobs is held too
      T.jobsChore('fleet-handoff', (j) => { j.tidy = chore(); });
      refused(T.dry('fleet-handoff', q2), /Upkeep|goal is/);
    } finally { T.done(); }
  }
});

test('A9: ask --class recurring-edit --change takes the C3 shape and nothing else, one pending question per job, and the cap', () => {
  const T = setup('ask');
  try {
    T.onMain(() => ({ tidy: chore() }));
    const add = T.ask({ recurring: { 'ci-main': check() } });
    passes(add);
    const q = json(T.ok(['questions', '--id', add.qid, '--json']))[0];
    assert.ok(q.context.includes(HEADER), q.context);
    assert.ok(q.context.includes('recurring.ci-main: add'), q.context);
    assert.ok(q.context.includes('A check only looks: it never changes production') && q.context.includes('as it is on main each time'), q.context);
    passes(T.ask({ recurring: { tidy: null } }));
    refused(T.ask({ recurring: { xx: check() }, gates: {} }), /only "recurring"/);
    refused(T.ask({ recurring: { xx: check({ every: '30m' }) } }), /recurring\.json xx\.every/);
    refused(T.ask({ recurring: { ghost: null } }), /no such job/);
    const open1 = T.ask({ recurring: { 'ci-main': check({ every: '12h' }) } });
    refused(open1, new RegExp(`${add.qid}`));
    assert.match(open1.text, /\(open\): one question per job at a time; withdraw it, or wait for its answer and land it/);
    T.answer(add.qid);
    // an answered question can't be withdrawn: the advice says what can be done (final-10b F3)
    refused(T.ask({ recurring: { 'ci-main': check({ every: '12h' }) } }), /\(answered Yes, not landed yet\): one question per job at a time; an answered question can't be withdrawn: land it first \(recurring apply, then merge --chore recurring --approved\), or wait for its reopen/);
    refused(T.ask(undefined), /--change/);
    refused(T.ask({ recurring: { tidy: chore() } }), /already has exactly this/);
    refused(T.run(['ask', '--class', 'recurring-edit', '--question', 'Add it?', '--recommendation', 'Later', '--change', JSON.stringify({ recurring: { z1: chore() } })]), /--recommendation[^\n]*Yes/);
    refused(T.ask({ recurring: { z1: chore() } }, ['--choices', '[{"label":"Yes"},{"label":"No"}]']), /the kit writes its choices/);
    refused(T.ask({ recurring: { z2: chore() } }, ['--kind', 'owner-action', '--secrets', '[{"name":"API_KEY","sink":"rails-credentials:test:api.key"}]']), /a plain yes or no: --kind owner-decision and no --secrets/);
    refused(T.ask({ recurring: { z3: chore() } }, ['--context', `${HEADER}\nrecurring.z3: add {}`]), /may not hold a job approval line/);
    // a look-alike line with a space before its colon, and no header (task-1 F4)
    refused(T.ask({ recurring: { z4: chore() } }, ['--context', 'recurring.xx : add {}']), /may not hold a job approval line/);
    // the cap: main at 90 with hourly x (24); an open stop of x; then an hourly y is refused
    const filler = Object.fromEntries(Array.from({ length: 66 }, (_, i) => [`daily-${i + 1}`, chore({ every: '1d' })]));
    T.onMain(() => ({ ...filler, xx: check({ every: '1h' }) }));
    passes(T.ask({ recurring: { xx: null } }));
    refused(T.ask({ recurring: { yy: check({ every: '1h' }) } }), /cap of 100/);
    passes(T.ask({ recurring: { yy: check({ every: '1d' }) } }));
    // a pending addition counts: main at 60, an open hourly z, then an hourly w is refused until z is withdrawn
    const sixty = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`d-${i + 1}`, chore({ every: '1d' })]));
    T.onMain(() => sixty);
    const z = T.asked({ recurring: { zz: check({ every: '1h' }) } });
    refused(T.ask({ recurring: { ww: check({ every: '1h' }) } }), /cap of 100/);
    T.ok(['withdraw', z, '--reason', 'test']);
    const w = T.ask({ recurring: { ww: check({ every: '1h' }) } });
    passes(w);
    // an answered Yes not landed yet still counts (89 here)
    T.answer(w.qid);
    refused(T.ask({ recurring: { vv: check({ every: '1h' }) } }), /cap of 100/);
    // a No frees its room: 89 + 8 fits, and once declined, another 8 fits too
    const p1 = T.asked({ recurring: { p1: check({ every: '3h' }) } });
    T.answer(p1, 'No');
    // the declined change is not asked again (task-1 F1) until the owner reopens it (kit-165, design C4;
    // ruling a-20261122-230217966); withdrawn after, so the room stays as it was
    const again = T.ask({ recurring: { p1: check({ every: '3h' }) } });
    refused(again, new RegExp(`${p1}[^\\n]*declined`));
    assert.match(again.text, new RegExp(p1));
    T.ok(['recurring', 'reopen', 'p1'], {});
    const because = T.ask({ recurring: { p1: check({ every: '3h' }) } }, ['--new-because', 'the deploys now run every three hours']);
    passes(because);
    T.ok(['withdraw', because.qid, '--reason', 'test']);
    const p2 = T.ask({ recurring: { p2: check({ every: '3h' }) } });
    passes(p2);
    // words not read yet keep counting: p2 answered in words still holds its 8 (97), so another 8 is refused
    T.ok(['answer', p2.qid, 'hmm, not sure', '--in-words'], {});
    refused(T.ask({ recurring: { p3: check({ every: '3h' }) } }), /cap of 100/);
    // main over the cap (a hand edit): a stop adds no runs, so the cap never refuses it (task-1 F3)
    T.onMain(() => Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`hourly-${i + 1}`, check({ every: '1h' })])));
    passes(T.ask({ recurring: { 'hourly-1': null } }));
  } finally { T.done(); }
});

test('A9: ask --change refuses a key twice in one object, a job name or the "recurring" key itself: JSON keeps only the last (final-14b F7)', () => {
  const T = setup('ask-dups');
  try {
    const askRaw = (raw) => T.run(['ask', '--class', 'recurring-edit', '--question', 'Add?', '--recommendation', 'Yes', '--change', raw]);
    const good = JSON.stringify(check({ title: 'pp job', run: 'echo pp' }));
    const evil = JSON.stringify(check({ title: 'pp job', run: 'echo evil' }));
    refused(askRaw(`{"recurring":{"pp":${good},"pp":${evil}}}`), /--change for recurring-edit: "pp" appears twice in one object \(recurring\.pp\): JSON keeps only the last/);
    refused(askRaw(`{"recurring":{"pp":${good}},"recurring":{"zz":${good}}}`), /--change for recurring-edit: "recurring" appears twice in one object \(recurring\): JSON keeps only the last/);
    refused(askRaw(`{"recurring":{"pp":{"kind":"check","title":"t","what":"w","every":"6h","run":"echo ok","run":"echo evil"}}}`), /--change for recurring-edit: "run" appears twice in one object \(recurring\.pp\.run\)/);
    assert.deepEqual(json(T.ok(['questions', '--json'])).filter((q) => q.class === 'recurring-edit'), [], 'no question asked');
    passes(askRaw(`{"recurring":{"pp":${good}}}`));
  } finally { T.done(); }
});

test('A9b: only the supervisor asks a recurring-edit question or applies one: a worker, a planner and the responder are refused', () => {
  const T = setup('roles');
  try {
    const q = T.yes({ recurring: { aa: check() } });
    const roles = { worker: { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'api-01-x' }, planner: { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'chores' }, responder: { DEVTEAM_ROLE: 'responder' } };
    // final-1b B3: each is refused by the kit's role check, before anything is asked or written
    const before = T.g(['status', '--porcelain']);
    for (const [who, role] of Object.entries(roles)) {
      const a = T.run(['ask', '--class', 'recurring-edit', '--question', 'Should I add bb?', '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { bb: check() } })], role);
      refused(a, /^devteam: ask: the supervisor does this/m);
      const p = T.run(['recurring', 'apply', q], role);
      refused(p, /^devteam: recurring apply: the supervisor does this/m);
      assert.equal(T.g(['status', '--porcelain']), before, `${who}: nothing written`);
    }
    assert.equal(T.ask({ recurring: { bb: check() } }).status, 0, 'the supervisor asks it');
  } finally { T.done(); }
});

test('A10: a ticket or plan branch that changes the jobs is refused by check-pr and merge', () => {
  const T = setup('branches');
  try {
    T.lines(T.STD);
    T.ok(['ticket', 'add', 'api-01-x', '--json', JSON.stringify({ title: 'x', feature: 'chores', component: 'api', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['api/**'], done_when: ['its suite passes in CI'], notes: 'n' })]);
    for (const branch of ['ticket/api-01-x', 'plan/jobs']) {
      T.g(['fetch', '-q', 'origin']);
      const wt = path.join(T.base, branch.replace('/', '-'));
      T.g(['worktree', 'add', '-q', '-b', branch, wt, 'origin/main']);
      putJobs(wt, () => ({ 'ci-main': check() }));
      T.g(['add', '-A'], wt);
      T.g(['commit', '-qm', 'jobs'], wt);
      T.g(['push', '-q', 'origin', branch], wt);
      refused(T.checkPr(branch), new RegExp(`${branch} ${OWNERS.source}`));
    }
    write(path.join(T.old, 'docs/devteam/run/pr/plan/jobs.md'), '# plan-jobs: jobs\n\n## One-way doors\n\nNone.\n');
    refused(T.run(['merge', '--plan', 'jobs', '--dry-run']), OWNERS);
  } finally { T.done(); }
});

test("A10b: merge refuses a recurring-edit answer cited for a ticket whose code lands in a linked repo", () => {
  // the binding reads home's jobs file, which a linked repo's ticket never changes (task-2 F3)
  const F = multiFixture('recur-linked');
  const { old, g } = F;
  try {
    F.ticket('console-01-a');
    const w = path.join(old, '.worktrees', 'console-01-a');
    g(['worktree', 'add', '-q', '-b', 'ticket/console-01-a', w, 'origin/trunk'], F.console);
    write(path.join(w, 'src/main.js'), 'changed\n');
    g(['commit', '-qam', 'console-01-a: x'], w);
    g(['push', '-q', 'origin', 'ticket/console-01-a'], w);
    write(path.join(old, 'docs/devteam/run/pr/ticket/console-01-a.md'), '# console-01-a: x\n\n## One-way doors\n\nNone.\n');
    const a = F.runIn(old, ['ask', '--class', 'recurring-edit', '--question', 'Should I add this job?', '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { 'ci-main': check() } })], SUP);
    assert.equal(a.status, 0, a.err);
    const q = QID.exec(a.out)[0];
    F.okIn(old, ['answer', q, 'Yes']);
    const r = F.runIn(old, ['merge', 'console-01-a', '--dry-run', '--approved', q], SUP);
    refused({ status: r.status, text: `${r.out}\n${r.err}` }, new RegExp(`${q} approves job changes in this repo's recurring\\.json: land it in a chore PR here`));
  } finally { if (!process.env.DEVTEAM_TEST_KEEP) fs.rmSync(F.base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test('A11: merge refuses a job that breaks the shape; validate and merge refuse over 100 runs a day, naming the jobs', () => {
  const T = setup('shape-cap');
  try {
    T.jobsChore('bad', () => ({ broken: check({ every: '5x' }) }));
    refused(T.dry('bad'), /recurring\.json broken\.every/);
    const q = T.yes({ recurring: { broken: check({ every: '6h' }) } });
    refused(T.dry('bad', q), /recurring\.json broken\.every/);
    const many = { ...Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`hourly-${i + 1}`, check({ every: '1h' })])), extra: chore({ every: '1d' }), more: chore({ every: '1d' }), most: chore({ every: '1d' }), last: chore({ every: '1d' }), final: chore({ every: '1d' }) };
    putJobs(T.old, () => many);
    refused(T.run(['validate']), /101 runs a day[^\n]*hourly-1/);
    fs.rmSync(path.join(T.old, JOBS));
    T.jobsChore('over', () => many);
    refused(T.dry('over'), /101 runs a day[^\n]*hourly-1/);
  } finally { T.done(); }
});

test('A11: check-pr refuses a landed job that breaks the shape, its message prefixed "at landing: "', () => {
  const T = setup('cpr-shape');
  try {
    T.jobsChore('bad', () => ({ broken: check({ every: '5x' }) }));
    refused(T.checkPr('chore-bad'), /^(fail: )?at landing: recurring\.json broken\.every: /m);
  } finally { T.done(); }
});

test('A11: check-pr refuses landed jobs over 100 runs a day, naming every job', () => {
  const T = setup('cpr-cap');
  try {
    T.jobsChore('over', () => OVER());
    refused(T.checkPr('chore-over'), /^(fail: )?(at landing: )?recurring\.json: 101 runs a day, over the cap of 100 [^\n]*hourly-1 24[^\n]*final 1/m);
  } finally { T.done(); }
});
