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
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { write, json, kit, REAL_GIT } from './lib/kit.mjs';
import { SUP, QID, PROJ, JOBS, NOTES, ZZ, check, chore, jobsText, putJobs, setup, refused, passes } from './fixtures/recurring-registry/shared.mjs';
import { BEHIND, NOT_JSON, FIVE, history } from './lib/kit-1209-recurring-registry.mjs';
import { cliRead } from './lib/cli-source.mjs';

const REBASE_MERGES = /recurring\.json: merge_method is rebase and this branch has merge commits since main; rebase it onto main instead/;

test('A12: recurring apply writes exactly the answered change into the chore worktree\'s file, and nothing else', () => {
  const T = setup('apply');
  try {
    // main's jobs out of sort order: an edit keeps its place, an addition goes last
    T.onMain(() => ({ bb: chore(), aa: check() }));
    const wt = path.join(T.old, '.worktrees/chore-recurring');
    const wtJobs = path.join(wt, JOBS);
    const wtSettings = path.join(wt, `${PROJ}/settings.md`);
    const apply = (q) => T.run(['recurring', 'apply', q]);
    const change = { recurring: { aa: check({ every: '12h' }), ab: chore({ every: '2w' }) } };
    const open = T.asked(change);
    T.ok(['chore', 'start', 'recurring']);
    const settingsBefore = cliRead(fs.readFileSync, fs, wtSettings);
    refused(apply(open), /answered/);
    T.answer(open);
    const applied = apply(open);
    passes(applied);
    assert.ok(applied.out.includes('devteam.mjs chore pr recurring --title "…"'), applied.text);
    assert.ok(applied.out.includes(`devteam.mjs merge --chore recurring --approved ${open}`), applied.text);
    assert.equal(cliRead(fs.readFileSync, fs, wtJobs, 'utf8'), jobsText({ bb: chore(), aa: check({ every: '12h' }), ab: chore({ every: '2w' }) }), 'main\'s jobs with exactly the change, in the documented form');
    assert.deepEqual(cliRead(fs.readFileSync, fs, wtSettings), settingsBefore, 'settings.md is byte for byte as it was');
    // the worktree's jobs now differ from main's: a second answer can't be applied on top
    const second = T.yes({ recurring: { dd: chore() } });
    refused(apply(second), /the chore worktree's recurring\.json already differs from main's/);
    // landed: the PR merges, and the answer applies no more
    T.ok(['chore', 'pr', 'recurring', '--title', 'jobs']);
    write(path.join(T.old, 'docs/devteam/run/pr/chore-recurring.md'), '# chore-recurring: jobs\n\n## One-way doors\n\nNone.\n');
    passes(T.merge('recurring', ['--approved', open]));
    T.g(['worktree', 'remove', '--force', wt]);
    T.g(['branch', '-D', 'chore-recurring']);
    T.ok(['chore', 'start', 'recurring']);
    refused(apply(open), /already landed/);
    // once landed, the question no longer blocks its jobs: aa is asked about again
    T.asked({ recurring: { aa: check({ every: '24h' }) } });
    // declined, and another class
    // an entry of its own, so ff's chore() below isn't the declined job under a new name (kit-165; ruling a-20261122-232344893)
    const no = T.asked({ recurring: { ee: chore({ every: '2w' }) } });
    T.answer(no, 'No');
    refused(apply(no), new RegExp(`${no} can't approve a job change: answered "No", not Yes`));
    const gr = T.run(['ask', '--class', 'governance-edit', '--question', 'Something else?', '--recommendation', 'Yes']);
    const gq = QID.exec(gr.out)[0];
    T.answer(gq);
    refused(apply(gq), /recurring-edit/);
    // no file on main: apply creates it
    T.g(['worktree', 'remove', '--force', wt]);
    T.g(['branch', '-D', 'chore-recurring']);
    T.onMain(() => null, 'main: no jobs file');
    T.ok(['chore', 'start', 'recurring']);
    assert.equal(fs.existsSync(wtJobs), false, 'no jobs file in the chore worktree');
    const bare = cliRead(fs.readFileSync, fs, wtSettings);
    const add = T.yes({ recurring: { ff: chore() } });
    passes(apply(add));
    assert.equal(cliRead(fs.readFileSync, fs, wtJobs, 'utf8'), jobsText({ ff: chore() }));
    assert.deepEqual(cliRead(fs.readFileSync, fs, wtSettings), bare, 'settings.md is byte for byte as it was');
  } finally { T.done(); }
});

test("A13: recurring list --json and show read main's jobs, with who registered each and the qid", () => {
  const T = setup('list');
  try {
    T.onMain(() => ({ 'by-hand': chore() }));
    T.jobsChore('recurring', (j) => { j['ci-main'] = check(); });
    const q = T.yes({ recurring: { 'ci-main': check() } });
    passes(T.merge('recurring', ['--approved', q]));
    T.syncMain();
    putJobs(T.old, (j) => { j['not-landed'] = check(); });
    const list = json(T.ok(['recurring', 'list', '--json'], {}));
    const names = list.entries.map((e) => e.name);
    assert.deepEqual(names, ['by-hand', 'ci-main']);
    const ci = list.entries.find((e) => e.name === 'ci-main');
    assert.equal(ci.registered.qid, q);
    assert.equal(ci.registered.by, 'supervisor');
    assert.deepEqual(ci.entry, check());
    assert.equal(list.entries.find((e) => e.name === 'by-hand').registered, null);
    const show = T.ok(['recurring', 'show', 'ci-main'], {});
    assert.ok(show.includes(q) && show.includes('gh run list --limit 1'), show);
    refused(T.run(['recurring', 'show', 'not-landed'], {}), /no job not-landed on main; recurring list/);
  } finally { T.done(); }
});

test("A13: list and show give the runs a day, the cap, the registering act and the pending rows; a hand edit on main unregisters; a broken main file exits 1; outside the repo, no jobs (task-4 T4-2)", () => {
  const T = setup('list-more');
  try {
    T.jobsChore('recurring', (j) => { j['ci-main'] = check(); });
    const q = T.yes({ recurring: { 'ci-main': check() } });
    passes(T.merge('recurring', ['--approved', q]));
    const act = T.acts().find((a) => a.class === 'merge-chore' && a.approved_by === q);
    let list = json(T.ok(['recurring', 'list', '--json'], {}));
    assert.deepEqual(list.entries.map((e) => [e.name, e.runs_a_day]), [['ci-main', 4]], 'every 6h: 4 runs a day');
    assert.deepEqual(list.entries[0].registered, { qid: q, at: act.created_at, by: 'supervisor', act: act.id });
    assert.equal(list.runs_a_day, 4);
    assert.equal(list.cap, 100);
    assert.deepEqual(list.pending, []);
    // the pending rows: open, registering (a Yes not landed) and stopping (a Yes to a null), one per name
    const open = T.asked({ recurring: { tidy: chore() } });
    const reg = T.yes({ recurring: { 'ab-job': check({ every: '12h' }) } });
    const stop = T.yes({ recurring: { 'ci-main': null } });
    list = json(T.ok(['recurring', 'list', '--json'], {}));
    assert.deepEqual(list.pending, [
      { qid: open, name: 'tidy', change: chore(), status: 'open' },
      { qid: reg, name: 'ab-job', change: check({ every: '12h' }), status: 'registering' },
      { qid: stop, name: 'ci-main', change: null, status: 'stopping' },
    ]);
    const shown = json(T.ok(['recurring', 'show', 'ci-main', '--json'], {}));
    assert.equal(shown.runs_a_day, 4);
    assert.deepEqual(shown.pending, [{ qid: stop, name: 'ci-main', change: null, status: 'stopping' }]);
    assert.ok(T.ok(['recurring', 'show', 'ci-main'], {}).includes(`pending: ${stop} stopping: ci-main stop`));
    // main's entry edited by hand: no answer showed it, so it is not registered
    T.onMain((j) => { j['ci-main'] = check({ every: '12h' }); }, 'main: ci-main edited by hand');
    list = json(T.ok(['recurring', 'list', '--json'], {}));
    assert.equal(list.entries[0].registered, null);
    assert.equal(list.runs_a_day, 2);
    // a file on main that doesn't read: list and show print the read problem and exit 1
    T.onMainDo((cwd) => write(path.join(cwd, JOBS), '{ "ci-main": '), 'main: a broken jobs file');
    for (const args of [['list'], ['list', '--json'], ['show', 'ci-main']]) {
      const r = T.run(['recurring', ...args], {});
      assert.equal(r.status, 1, r.text);
      assert.match(r.text, NOT_JSON);
      assert.match(r.text, /recurring\.json at [0-9a-f]{12}: not a JSON object/);
    }
    // a project dir outside the repo: git holds no jobs file for it
    const outside = path.join(T.base, 'outside-proj');
    fs.cpSync(path.join(T.old, PROJ), outside, { recursive: true });
    const env = { DEVTEAM_PROJECT: outside };
    const ol = T.run(['recurring', 'list'], env);
    passes(ol);
    assert.equal(ol.out.trim(), 'the project dir is outside this repo, so it has no jobs');
    assert.deepEqual(json(T.ok(['recurring', 'list', '--json'], env)), { entries: [], runs_a_day: 0, cap: 100, pending: [] });
    refused(T.run(['recurring', 'show', 'ci-main'], env), /^devteam: the project dir is outside this repo, so it has no jobs$/m);
  } finally { T.done(); }
});

test('A14: supervisor.md documents registering, changing and stopping a job in recurring.json, and that none writes to production', () => {
  const doc = cliRead(fs.readFileSync, fs, path.join(kit, 'process/supervisor.md'), 'utf8');
  const at = (re) => doc.search(re);
  const s = at(/^## Recurring jobs$/m);
  assert.ok(s > at(/^## 3\. /m) && s < at(/^## 4\. /m), 'a level-2 section between §3 and §4');
  const end = doc.indexOf('\n## ', s + 1);
  const section = doc.slice(s, end);
  for (const w of ['recurring.json', 'only looks', 'recurring-edit', 'thread ask', '--from-turn', 'answer <qid> "Yes" --from-turn', 'recurring apply', 'chore start recurring', 'merge --chore recurring --approved', 'null', 'recurring propose', '--stop', 'production']) assert.ok(section.includes(w), `the section says ${w}`);
  // the move from settings lands before the upgrade or in the sync PR, and apply can't fix a broken main (final-10b F6)
  assert.match(section, /\*\*Moving jobs from settings\.\*\*[^\n]*before the upgrade[^\n]*sync PR[^\n]*asked again/);
  assert.match(section, /`recurring apply` can't fix a broken main[^\n]*up-to-date chore/);
  assert.match(section, /rebase it onto main/);
  const mon = doc.slice(at(/^### Monitoring$/m), at(/^## Recurring jobs$/m));
  assert.match(mon, /Recurring jobs/);
  const five = doc.slice(at(/^## 5\. /m), at(/^## 6\. /m));
  assert.match(five, /recurring-edit/);
  // §6's chat passage names the one question chat can't answer (final-12b F4)
  const six = doc.slice(at(/^## 6\. /m), at(/^## 7\. /m));
  const chat = six.slice(six.indexOf('**When the owner tells you in your own session.**'));
  assert.match(chat.split('\n')[0], /except a recurring-edit question, which can't be answered from chat \(see Recurring jobs\)/);
  // and §6's Threads bullet on answering from a turn names it too (final-13b F4)
  const threads = six.split('\n').find((l) => l.startsWith('- **An instruction in a thread is acted on as from chat**')) ?? '';
  assert.ok(threads.includes('--from-turn <u-id> --said "<their clause>"` (not a recurring-edit question: ask it fresh and take their Yes after it; see Recurring jobs)'), 'the Threads bullet excepts a recurring-edit question');
  // and Recurring jobs says which turn binds and which words are a Yes (final-13b F1, F3)
  assert.match(section, /the owner's next turn after the one that shows the question \(the `thread ask`, or a reply with `--refs question:<qid>`, naming no other question\), with no line of the thread between them, of any type: a reply that asks something else, even in plain words, the owner's own No, a resolve proposal \(`thread ready`\), a resolve or a reopen comes between/);
  assert.match(section, /a Yes inside quotes, or with a quotation mark of any kind right before or after it, is no Yes/);
  // and that a turn answer is refused once the owner wrote anything after it, so each answer is
  // recorded before the next question is shown (final-16b F5, d-20261121-072341505)
  assert.match(section, /refused once the owner has written anything after it in the thread \(a turn, whatever it answers, a resolve with an outcome, a reopen, or an answer to another question shown in the thread\)/);
  assert.match(section, /record each recurring-edit answer before you show the next question/);
  const q = cliRead(fs.readFileSync, fs, path.join(kit, 'governance/quality.md'), 'utf8');
  const four = q.slice(q.search(/^## 4\. /m), q.search(/^## 5\. /m));
  assert.match(four, /recurring-edit/);
  // the landing onto the checked main, and the one window GitHub leaves (final-10 F3)
  assert.match(four, /lands onto the main its checks judged:\n\n- \*\*Forge git:\*\* a lease push\.\n- \*\*GitHub:\*\* a re-fetch just before `gh pr merge`, which leaves the call itself as the one window\.\n- \*\*Records in home\*\* land on GitHub's current main, with no re-fetch, and their branch never touches the jobs file\./);
  assert.match(four, /onto the main its checks judged, with no git hooks, and pushes with a lease on that main/);
  assert.doesNotMatch(four, /onto origin's main with/);
});

history('refused under rebase: a merge commit since main (no plain-git proof: a rebase drops the merge)', (T, how) => {
  T.onMain(() => FIVE());
  const wt = T.choreBranch('mc', (w) => write(path.join(w, NOTES), 'n\n'));
  T.onMainFile('README.md', 'main moves\n');
  T.mergeMainInto(wt, 'chore-mc');
  refused(T.dry('mc'), REBASE_MERGES);
  refused(T.merge('mc'), REBASE_MERGES);
}, ['rebase']);

history('refused under rebase: a behind branch whose commits add the jobs file and then delete it (no plain-git proof)', (T, how) => {
  const wt = T.jobsChore('flip', (j) => { j.zz = ZZ; });
  T.commitIn(wt, 'chore-flip', (w) => fs.rmSync(path.join(w, JOBS)), 'and delete it');
  T.onMainFile('README.md', 'main moves\n');
  assert.equal(T.has('origin/chore-flip', JOBS), false, 'the head has no jobs file');
  refused(T.dry('flip'), BEHIND(how));
  refused(T.merge('flip'), BEHIND(how));
}, ['rebase']);

// the user's git config can't hide a name from the scan (T3-3): diff.relative with merge run from
// docs/, and diff.ignoreSubmodules=all, while a commit puts a gitlink at the project dir and the next
// puts the directory back
history('refused under rebase: with diff.relative and diff.ignoreSubmodules=all, a behind branch whose commits make docs/devteam/project a gitlink and then a directory again', (T, how) => {
  T.g(['config', 'diff.relative', 'true']);
  T.g(['config', 'diff.ignoreSubmodules', 'all']);
  const wt = T.choreBranch('subflip', (w) => {
    T.g(['rm', '-r', '-q', '--cached', PROJ], w);
    T.g(['update-index', '--add', '--cacheinfo', `160000,${T.g(['rev-parse', 'HEAD'], w)},${PROJ}`], w);
  }, { add: false });
  assert.match(T.g(['ls-tree', 'origin/chore-subflip', '--', PROJ]), /^160000 commit /, 'a gitlink at the project dir');
  T.g(['rm', '-q', '--cached', PROJ], wt);
  T.commitIn(wt, 'chore-subflip', () => {}, 'and back');
  T.onMainFile('README.md', 'main moves\n');
  assert.match(T.g(['ls-tree', 'origin/chore-subflip', '--', PROJ]), /^040000 tree /, 'the head\'s project dir is a directory');
  // the kit run from docs/, where diff.relative would print names relative to it
  const sub = spawnSync(process.execPath, [path.join(T.old, 'docs/devteam/scripts/devteam.mjs'), 'merge', '--chore', 'subflip', '--dry-run'], { cwd: path.join(T.old, 'docs'), env: { ...process.env, ...SUP }, encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] });
  refused({ status: sub.status, text: `${sub.stdout}\n${sub.stderr}` }, BEHIND(how));
  refused(T.dry('subflip'), BEHIND(how));
}, ['rebase']);

// the two above whose head refuses on its own (step 1), here with the head clean again: only the
// commit scan sees the path under the jobs file, or the project dir turned into a link
history('refused under rebase: a behind branch whose commits add docs/devteam/project/recurring.json/x and then delete it (no plain-git proof)', (T, how) => {
  const wt = T.choreBranch('dirflip', (w) => write(path.join(w, JOBS, 'x'), jobsText({ zz: ZZ })));
  T.commitIn(wt, 'chore-dirflip', (w) => fs.rmSync(path.join(w, JOBS), { recursive: true }), 'and delete it');
  T.onMainFile('README.md', 'main moves\n');
  assert.equal(T.has('origin/chore-dirflip', JOBS), false, 'the head has nothing at the jobs file');
  refused(T.dry('dirflip'), BEHIND(how));
  refused(T.merge('dirflip'), BEHIND(how));
}, ['rebase']);

history('refused under rebase: a behind branch whose commits make docs/devteam/project a symlink and then a directory again (no plain-git proof)', (T, how) => {
  const real = 'docs/devteam/proj-real';
  const wt = T.choreBranch('linkflip', (w) => { fs.renameSync(path.join(w, PROJ), path.join(w, real)); fs.symlinkSync('proj-real', path.join(w, PROJ)); });
  T.commitIn(wt, 'chore-linkflip', (w) => { fs.unlinkSync(path.join(w, PROJ)); fs.renameSync(path.join(w, real), path.join(w, PROJ)); }, 'and back');
  T.onMainFile('README.md', 'main moves\n');
  assert.match(T.g(['ls-tree', 'origin/chore-linkflip', '--', PROJ]), /^040000 tree /, 'the head\'s project dir is a directory');
  refused(T.dry('linkflip'), BEHIND(how));
  refused(T.merge('linkflip'), BEHIND(how));
}, ['rebase']);

test('A16: settings.md holds no jobs: no default, no words, and validate reads the jobs file of the project dir in use', () => {
  const T = setup('settings');
  try {
    // loadSettings' defaults, as settings prints them
    assert.equal(Object.hasOwn(json(T.ok(['settings'], {})), 'recurring'), false, 'settings has no recurring');
    const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts/devteam.mjs'), 'utf8');
    const block = (start) => { const i = src.indexOf(start); assert.ok(i >= 0, start); return src.slice(i, src.indexOf('\n}', i)); };
    assert.doesNotMatch(block('const SETTINGS_DEFAULTS = {'), /\n {2}recurring:/, 'SETTINGS_DEFAULTS has no recurring');
    assert.doesNotMatch(block('const SETTINGS_WORDS = Object.freeze({'), /\n {2}recurring:/, 'the settings words don\'t list it');
    assert.doesNotMatch(src, /loadSettings\(\)\.recurring|settings\.recurring\b/, 'nothing reads the jobs from settings');
    // kit-161's validate cases, from the file
    putJobs(T.old, () => ({ 'ci-main': check({ every: '6h', fail: { exit: 'nonzero' }, timeout_s: 1800 }), 'tidy-branches': chore({ every: '1w', on: 'mon', at: '09:00' }) }));
    const good = T.run(['validate']);
    passes(good);
    assert.doesNotMatch(good.text, /recurring\.json/);
    putJobs(T.old, (j) => { j['half-hourly'] = check({ every: '30m' }); });
    const bad = T.run(['validate']);
    refused(bad, /^error: recurring\.json half-hourly\.every: /m);
    assert.doesNotMatch(bad.text, /recurring\.json ci-main/, 'the valid entry beside it is not named');
    // the project dir moved (DEVTEAM_PROJECT): validate reads that dir's recurring.json, not the default's
    fs.rmSync(path.join(T.old, JOBS));
    fs.cpSync(path.join(T.old, PROJ), path.join(T.old, 'docs/proj'), { recursive: true });
    write(path.join(T.old, 'docs/proj/recurring.json'), jobsText({ pp: check({ every: '30m' }) }));
    putJobs(T.old, () => ({ dd: check({ every: '30m' }) }));
    const moved = T.run(['validate'], { ...SUP, DEVTEAM_PROJECT: path.join(T.old, 'docs/proj') });
    refused(moved, /^error: recurring\.json pp\.every: /m);
    assert.doesNotMatch(moved.text, /recurring\.json dd\./, 'the default dir\'s file is not read');
    // check-pr reads the moved dir's jobs file through git (read(ref) follows projectRel): a chore
    // adding a bad job to docs/proj/recurring.json is refused at landing there, and passes as a
    // plain file under the default dir
    fs.rmSync(path.join(T.old, JOBS));
    fs.rmSync(path.join(T.old, 'docs/proj/recurring.json'));
    T.onMainDo(() => {}, 'main: docs/proj, a copy of the project dir');
    T.choreBranch('proj-jobs', (wt) => write(path.join(wt, 'docs/proj/recurring.json'), jobsText({ pp: check({ every: '30m' }) })));
    const head = T.headOf('chore-proj-jobs');
    const cpr = (env) => T.run(['check-pr', '--head-ref', 'chore-proj-jobs', '--sha', head, '--title', 'chore-proj-jobs: jobs'], { ...SUP, ...env });
    refused(cpr({ DEVTEAM_PROJECT: path.join(T.old, 'docs/proj') }), /^(fail: )?at landing: recurring\.json pp\.every: /m);
    assert.doesNotMatch(cpr({}).text, /recurring\.json pp\./, 'the default dir reads no job from docs/proj');
    // a project dir outside the repo: git holds no jobs file for it, so validate refuses one there
    const outside = path.join(T.base, 'outside-proj');
    fs.cpSync(path.join(T.old, PROJ), outside, { recursive: true });
    write(path.join(outside, 'recurring.json'), jobsText({ oo: check() }));
    refused(T.run(['validate'], { ...SUP, DEVTEAM_PROJECT: outside }), /the project dir is outside this repo: its recurring\.json is never read/);
  } finally { T.done(); }
});

test('A16: git failing is never read as no jobs, and a jobs file this checkout can\'t read is a problem, not a throw (task-2 T2-1, T2-3)', () => {
  const T = setup('read-fails');
  try {
    T.onMain(() => ({ aa: check() }));
    // a git whose tree reads (cat-file -p) fail: ask refuses, and check-pr's landing fails closed
    const dir = path.join(T.base, 'git-catfile-fails');
    write(path.join(dir, 'git'), `#!/bin/sh\ncase " $* " in *" cat-file -p "*) echo "fatal: the test's git fails" >&2; exit 128 ;; esac\nexec "${REAL_GIT}" "$@"\n`);
    fs.chmodSync(path.join(dir, 'git'), 0o755);
    const env = { PATH: `${dir}${path.delimiter}${process.env.PATH}` };
    const a = T.run(['ask', '--class', 'recurring-edit', '--question', 'Should I add this job?', '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { bb: chore() } })], { ...SUP, ...env });
    refused(a, /recurring\.json: couldn't read main's jobs \(recurring\.json at [0-9a-f]{12}: git cat-file failed, so the kit can't read the jobs\); try again/);
    T.choreBranch('notes', (wt) => write(path.join(wt, NOTES), 'n\n'));
    const c = T.run(['check-pr', '--head-ref', 'chore-notes', '--sha', T.headOf('chore-notes'), '--title', 'chore-notes: jobs'], { ...SUP, ...env });
    refused(c, /recurring\.json at [0-9a-f]{12}: git cat-file failed, so the kit can't read the jobs/);
    passes(T.checkPr('chore-notes'));
    // only main's reads fail (cat-file -p of main's trees), the head's read: landing refuses on main's
    // own failure, never reading it as a broken file or no jobs (T3-4)
    const mainSha = T.headOf('main');
    const only = path.join(T.base, 'git-main-fails');
    write(path.join(only, 'git'), `#!/bin/sh\ncase " $* " in *" cat-file -p ${mainSha}:"*) echo "fatal: the test's git fails on main" >&2; exit 128 ;; esac\nexec "${REAL_GIT}" "$@"\n`);
    fs.chmodSync(path.join(only, 'git'), 0o755);
    const onlyEnv = { PATH: `${only}${path.delimiter}${process.env.PATH}` };
    const m = T.run(['check-pr', '--head-ref', 'chore-notes', '--sha', T.headOf('chore-notes'), '--title', 'chore-notes: jobs'], { ...SUP, ...onlyEnv });
    refused(m, new RegExp(`recurring\\.json at ${mainSha.slice(0, 12)}: git cat-file failed, so the kit can't read the jobs`));
    assert.doesNotMatch(m.text, /main's recurring\.json doesn't read/, 'a git failure on main is not a broken file');
    refused(T.merge('notes', ['--dry-run'], onlyEnv), new RegExp(`recurring\\.json at ${mainSha.slice(0, 12)}: git cat-file failed`));
  } finally { T.done(); }
});

test('A16: a git call that prints more than the kit reads (ENOBUFS) is told apart from a timeout (final-11b F2)', () => {
  const T = setup('enobufs');
  try {
    T.onMain(() => ({ aa: check() }));
    const dir = path.join(T.base, 'git-prints-much');
    write(path.join(dir, 'git'), `#!/bin/sh\ncase " $* " in *" cat-file -s "*) yes 1234567 | head -c 70000000; exit 0 ;; esac\nexec "${REAL_GIT}" "$@"\n`);
    fs.chmodSync(path.join(dir, 'git'), 0o755);
    const l = T.run(['recurring', 'list'], { ...SUP, PATH: `${dir}${path.delimiter}${process.env.PATH}` });
    refused(l, /recurring\.json at [0-9a-f]{12}: git cat-file printed more than the 64 MiB the kit reads, so the kit can't read the jobs/);
    assert.doesNotMatch(l.text, /timed out/);
  } finally { T.done(); }
});

test('A16: a jobs file this checkout can\'t read (EACCES) is a validate problem, not a throw (task-2 T2-3)', (t) => {
  // root reads a mode-000 file, so there is no EACCES to see
  if (process.getuid?.() === 0) { t.skip('running as root: a mode-000 file still reads'); return; }
  const T = setup('eacces');
  try {
    T.onMain(() => ({ aa: check() }));
    T.syncMain();
    fs.chmodSync(path.join(T.old, JOBS), 0o000);
    try { refused(T.run(['validate']), /recurring\.json in this checkout: can't read it \(EACCES\)/); } finally { fs.chmodSync(path.join(T.old, JOBS), 0o644); }
  } finally { T.done(); }
});

test('A16: a jobs file in this checkout over the kit\'s size bound is a validate problem, checked on its size before it is read (final-12b F5)', () => {
  const T = setup('bigwork');
  try {
    const SMALL = { ...SUP, DEVTEAM_RECURRING_MAX_BYTES: '4096' };
    write(path.join(T.old, JOBS), `{"aa":"${'x'.repeat(8000)}"}\n`);
    refused(T.run(['validate'], SMALL), /recurring\.json in this checkout: 8010 bytes, over the kit's bound of 4096; no jobs file needs that/);
    // at the bound it reads (and is refused only for its shape): exactly 4096 bytes; one byte more is over (final-13b F6)
    const body = (n) => { const head = '{"aa":"'; const tail = '"}\n'; return `${head}${'x'.repeat(n - head.length - tail.length)}${tail}`; };
    write(path.join(T.old, JOBS), body(4096));
    assert.equal(fs.statSync(path.join(T.old, JOBS)).size, 4096);
    assert.doesNotMatch(T.run(['validate'], SMALL).text, /over the kit's bound/);
    write(path.join(T.old, JOBS), body(4097));
    refused(T.run(['validate'], SMALL), /recurring\.json in this checkout: 4097 bytes, over the kit's bound of 4096/);
  } finally { T.done(); }
});
