// The job registry's landings (kit-162, the A15 "landing" tests; split from
// test/recurring-registry.test.mjs in final-14 F2, so each file runs well inside its watchdog): what
// the checks judged is what lands, under a main that moves, is rewound, or has a hook; a git call that
// hangs is killed at its timeout; a push killed at the timeout that origin then takes is recognised as
// the kit's own landing, and a look-alike never is; and records in home land by their own merge,
// lease and push. Each test is a fixture repo with a bare origin, run through the kit's commands.
// Run with TMUX unset: no fixture here starts or stops a tmux server.
// kit-1209: split from test/recurring-registry.landing.test.mjs (whole tests)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write, json, gitShim, review, REAL_GIT } from './lib/kit.mjs';
import { SUP, QID, JOBS, NOTES, check, jobsText, setup, refused, passes } from './fixtures/recurring-registry/shared.mjs';
import { LAND_TIMEOUT, POST_SLEEP, evilCommit, recordsHome } from './lib/kit-1209-recurring-registry.landing.mjs';
import { cliRead } from './lib/cli-source.mjs';


test('A15 landing: forge git, main moves between the checks and the landing: refused, and main is left as the mover left it (final-4 F3)', () => {
  const T = setup('a15-moved');
  try {
    // a commit on top of main, on origin as another branch: the chore's gate pushes it to main, after
    // the checks and before the landing
    T.syncMain();
    write(path.join(T.old, NOTES), 'moved\n'); T.g(['add', NOTES]); T.g(['commit', '-qm', 'main moves']);
    const adv = T.g(['rev-parse', 'HEAD']);
    T.g(['push', '-q', 'origin', `${adv}:refs/heads/advance`]);
    T.g(['reset', '-q', '--hard', 'HEAD~1']);
    const wt = T.choreBranch('mover', (w) => T.edit((j) => { j.gates = { ...(j.gates ?? {}), mover: `git push -q origin ${adv}:refs/heads/main` }; }, w));
    const head = T.g(['rev-parse', 'HEAD'], wt);
    refused(T.merge('mover'), /main moved since the checks \([0-9a-f]{12} to [0-9a-f]{12}\); run merge again/);
    T.g(['fetch', '-q', 'origin']);
    assert.equal(T.g(['rev-parse', 'origin/main']), adv, 'main is as the mover left it');
    assert.throws(() => T.g(['merge-base', '--is-ancestor', head, 'origin/main']), 'the chore did not land');
  } finally { T.done(); }
});

test('A15 landing: forge github, main moves after the checks: refused before gh pr merge, main left as it is; unmoved, gh pr merge runs (final-4 F3)', () => {
  const T = setup('a15-moved-gh');
  try {
    // home's code lands through GitHub: settings forge "github", and a gh first on PATH that answers
    // the calls merge makes (pr view: one open, clean PR at the head; pr merge: logged only)
    T.onSettings((j) => { j.forge = 'github'; });
    const bin = path.join(T.base, 'bin-gh');
    const log = path.join(T.base, 'gh.log');
    const prFile = path.join(T.base, 'pr.json');
    write(path.join(bin, 'gh'), `#!/bin/sh\necho "$@" >> "${log}"\n[ "$1 $2" = "pr view" ] && exec cat "${prFile}"\n[ "$1 $2" = "pr merge" ] && exit 0\nexit 1\n`);
    fs.chmodSync(path.join(bin, 'gh'), 0o755);
    const env = { PATH: `${bin}${path.delimiter}${process.env.PATH}` };
    const calls = () => (fs.existsSync(log) ? cliRead(fs.readFileSync, fs, log, 'utf8').split('\n').filter(Boolean) : []);
    const prMerges = () => calls().filter((c) => c.startsWith('pr merge '));
    const ghMerge = (slug, wt) => {
      const sha = T.g(['rev-parse', 'HEAD'], wt);
      write(prFile, JSON.stringify({ number: 7, headRefOid: sha, title: `chore-${slug}: jobs`, body: '## One-way doors\n\nNone.\n', isDraft: false, mergeStateStatus: 'CLEAN', url: 'https://example.test/pr/7', statusCheckRollup: [] }));
      fs.rmSync(log, { force: true });
      return { sha, r: T.merge(slug, [], env) };
    };
    T.syncMain();
    write(path.join(T.old, NOTES), 'moved\n'); T.g(['add', NOTES]); T.g(['commit', '-qm', 'main moves']);
    const adv = T.g(['rev-parse', 'HEAD']);
    T.g(['push', '-q', 'origin', `${adv}:refs/heads/advance`]);
    T.g(['reset', '-q', '--hard', 'HEAD~1']);
    const gate = (name, cmd) => (w) => T.edit((j) => { j.gates = { ...(j.gates ?? {}), [name]: cmd }; }, w);
    const moved = ghMerge('mover', T.choreBranch('mover', gate('mover', `git push -q origin ${adv}:refs/heads/main`)));
    refused(moved.r, /main moved since the checks \([0-9a-f]{12} to [0-9a-f]{12}\); run merge again/);
    assert.ok(calls().some((c) => c.startsWith('pr view ')), 'the stand-in answered the PR');
    assert.deepEqual(prMerges(), [], 'gh pr merge was never called');
    T.g(['fetch', '-q', 'origin']);
    assert.equal(T.g(['rev-parse', 'origin/main']), adv, 'main is as the mover left it');
    assert.throws(() => T.g(['merge-base', '--is-ancestor', moved.sha, 'origin/main']), 'the chore did not land');
    // control: the same kind of chore, a gate that leaves main alone: gh pr merge runs, at the head
    const still = ghMerge('still', T.choreBranch('still', gate('still', 'true')));
    passes(still.r);
    assert.deepEqual(prMerges(), [`pr merge 7 --merge --match-head-commit ${still.sha}`]);
    T.g(['fetch', '-q', 'origin']);
    assert.equal(T.g(['rev-parse', 'origin/main']), adv, 'the stand-in lands nothing');
    // the re-fetch before gh pr merge fails (a git that fails every fetch once the chore's gate has
    // run): refused, never read as main unmoved, and gh pr merge never runs (T3-1)
    const marker = path.join(T.base, 'fetches-fail');
    const shim = path.join(T.base, 'git-fetch-fails');
    write(path.join(shim, 'git'), `#!/bin/sh\nif [ -f "${marker}" ]; then case " $* " in *" fetch "*) echo "fatal: the test's fetch fails" >&2; exit 128 ;; esac; fi\nexec "${REAL_GIT}" "$@"\n`);
    fs.chmodSync(path.join(shim, 'git'), 0o755);
    const nf = T.choreBranch('nofetch', gate('nofetch', `touch "${marker}"`));
    const nsha = T.g(['rev-parse', 'HEAD'], nf);
    write(prFile, JSON.stringify({ number: 7, headRefOid: nsha, title: 'chore-nofetch: jobs', body: '## One-way doors\n\nNone.\n', isDraft: false, mergeStateStatus: 'CLEAN', url: 'https://example.test/pr/7', statusCheckRollup: [] }));
    fs.rmSync(log, { force: true });
    const nr = T.merge('nofetch', [], { PATH: `${shim}${path.delimiter}${bin}${path.delimiter}${process.env.PATH}` });
    refused(nr, /couldn't fetch main to check it hasn't moved since the checks; run merge again/);
    assert.ok(fs.existsSync(marker), 'the gate ran');
    assert.deepEqual(prMerges(), [], 'gh pr merge was never called');
  } finally { T.done(); }
});

test('A15 landing: forge git, a hook the branch tracks (home has core.hooksPath .githooks) never runs in the landing merge: the judged merge lands, and no job (final-10 F1)', () => {
  const T = setup('a15-hook');
  try {
    // final-10's H1: home runs its hooks from a tracked dir (husky, a .githooks convention), and a
    // chore adds a post-merge hook there that writes a job and moves HEAD, after git merge
    const ran = path.join(T.base, 'hook-ran');
    T.g(['config', 'core.hooksPath', '.githooks']);
    T.choreBranch('hook', (wt) => {
      const h = path.join(wt, '.githooks/post-merge');
      write(h, `#!/bin/sh\n# runs inside the kit's landing merge, after the judged tree is merged\ntouch "${ran}"\nG=git\n${evilCommit('-p HEAD')}`);
      fs.chmodSync(h, 0o755);
    });
    const sha = T.headOf('chore-hook');
    const checked = T.g(['rev-parse', 'origin/main']);
    assert.equal(T.has('origin/chore-hook', JOBS), false, 'the judged head has no jobs file');
    // the hook file is outside project/: a chore lands it only with an owner's answer
    const gr = T.run(['ask', '--class', 'governance-edit', '--question', 'Should I add a post-merge git hook?', '--recommendation', 'Yes']);
    passes(gr);
    const gq = QID.exec(gr.out)[0];
    T.answer(gq);
    const spy = gitShim(T);
    const r = T.merge('hook', ['--approved', gq], spy.env);
    assert.equal(fs.existsSync(ran), false, 'the branch\'s hook never ran');
    passes(r);
    // what lands is the merge the checks judged: checked main and the head, and no job
    T.g(['fetch', '-q', 'origin']);
    assert.equal(T.has('origin/main', JOBS), false, 'no job landed on main');
    assert.equal(T.g(['rev-list', '--parents', '-n', '1', 'origin/main']).split(' ').slice(1).join(' '), `${checked} ${sha}`);
    assert.equal(T.g(['rev-parse', 'origin/main^{tree}']), T.g(['rev-parse', `${sha}^{tree}`]), 'the head\'s tree lands');
    assert.match(spy.calls(), /(^| )-c core\.hooksPath=\/dev\/null -c merge\.directoryRenames=conflict -c commit\.cleanup=verbatim -c merge\.log=false merge --no-ff/m);
    assert.match(spy.calls(), /(^| )push --quiet --no-verify --force-with-lease=main:/m);
  } finally { T.done(); }
});

test('A15 landing: forge git, HEAD moved after the landing merge (as a hook that ran anyway would) is refused before the push: the merge must be the head onto the checked main, its jobs the judged ones (final-10 F1)', () => {
  const T = setup('a15-head');
  try {
    T.onMain(() => ({ aa: check({ title: 'A job' }) }));
    // a git that, after the kit's landing merge, moves HEAD as the mode file says: "jobs", to a
    // commit with the same two parents and a job no answer showed; "extra", to one more commit on
    // the merge, with the jobs left as they are
    const mode = path.join(T.base, 'head-mode');
    const dir = path.join(T.base, 'git-moves-head');
    write(path.join(dir, 'git'), `#!/bin/sh\nG="${REAL_GIT}"\ncase " $* " in\n  *" merge --no-ff --quiet "*)\n    "$G" "$@" || exit $?\n    case "$(cat "${mode}")" in\n      jobs)\n${evilCommit('-p HEAD^1 -p HEAD^2')}      ;;\n      extra)\n        echo x > hook-extra.txt\n        "$G" update-index --add hook-extra.txt\n        t=$("$G" write-tree)\n        c=$("$G" commit-tree -p HEAD -m 'moved HEAD' "$t")\n        "$G" update-ref HEAD "$c"\n      ;;\n    esac\n    exit 0 ;;\nesac\nexec "$G" "$@"\n`);
    fs.chmodSync(path.join(dir, 'git'), 0o755);
    const env = { PATH: `${dir}${path.delimiter}${process.env.PATH}` };
    for (const [how, re] of [
      ['jobs', /the landing merge at [0-9a-f]{12} lands other jobs \(recurring\.json\) than the checks judged; nothing pushed/],
      ['extra', /the landing merge at [0-9a-f]{12} is not the merge of [0-9a-f]{12} onto main at [0-9a-f]{12} the checks judged; nothing pushed/],
    ]) {
      T.choreBranch(how, (w) => write(path.join(w, NOTES), `${how}\n`));
      const before = T.g(['rev-parse', 'origin/main']);
      write(mode, `${how}\n`);
      refused(T.merge(how, [], env), re);
      T.g(['fetch', '-q', 'origin']);
      assert.equal(T.g(['rev-parse', 'origin/main']), before, `${how}: nothing pushed`);
      assert.deepEqual(T.mainJobs(), { aa: check({ title: 'A job' }) }, `${how}: no job landed`);
    }
  } finally { T.done(); }
});

test('A15 landing: forge git, main rewound between the checks and the landing: the lease refuses, and main is left as the rewinder left it (final-10 F2)', () => {
  const T = setup('a15-rewound');
  try {
    // two commits on main, and the chore's gate force-pushes main back to the first, after the checks
    // and before the landing: the landing merge still fast-forwards from there, so only the lease refuses it
    T.onMainFile('README.md', 'one\n');
    T.onMainFile('README.md', 'two\n');
    const back = T.g(['rev-parse', 'origin/main~1']);
    const wt = T.choreBranch('rewinder', (w) => T.edit((j) => { j.gates = { ...(j.gates ?? {}), rewinder: `git push -q -f origin ${back}:refs/heads/main` }; }, w));
    const head = T.g(['rev-parse', 'HEAD'], wt);
    refused(T.merge('rewinder'), /main moved since the checks \([0-9a-f]{12} to [0-9a-f]{12}\); run merge again/);
    T.g(['fetch', '-q', 'origin']);
    assert.equal(T.g(['rev-parse', 'origin/main']), back, 'main is as the rewinder left it');
    assert.throws(() => T.g(['merge-base', '--is-ancestor', head, 'origin/main']), 'the chore did not land');
  } finally { T.done(); }
});

test('A15 landing: forge git, a landing push that hangs is killed at its timeout and refused, never waited on (final-10 F4)', { timeout: 300000 }, () => {
  const T = setup('a15-hang');
  try {
    // a git whose push to main never returns (a hung remote): exec, so the kill reaches the sleep
    // itself; the kit's git timeout cut to 3 s (DEVTEAM_GIT_TIMEOUT_MS), so the file stays short (final-14 F2)
    const dir = path.join(T.base, 'git-push-hangs');
    write(path.join(dir, 'git'), `#!/bin/sh\ncase " $* " in *" push --quiet --no-verify --force-with-lease="*) exec sleep 200 ;; esac\nexec "${REAL_GIT}" "$@"\n`);
    fs.chmodSync(path.join(dir, 'git'), 0o755);
    T.choreBranch('hang', (w) => write(path.join(w, NOTES), 'hang\n'));
    const before = T.g(['rev-parse', 'origin/main']);
    const t0 = Date.now();
    // a push killed at the timeout may still land, so merge says so and asks for a rerun (final-13 F1)
    const r = T.merge('hang', [], { PATH: `${dir}${path.delimiter}${process.env.PATH}`, DEVTEAM_GIT_TIMEOUT_MS: LAND_TIMEOUT });
    refused(r, /the code may have landed \(the push to main timed out before origin answered[^\n]*run merge --chore hang again/);
    assert.doesNotMatch(r.text, /nothing landed|verify from the start/);
    assert.ok(Date.now() - t0 < 100000, `refused at the timeout, before the hung push returned (${Date.now() - t0} ms)`);
    T.g(['fetch', '-q', 'origin']);
    assert.equal(T.g(['rev-parse', 'origin/main']), before, 'nothing landed');
  } finally { T.done(); }
});

test('A15 landing: forge git, a push origin takes but answers after the timeout is landed: merge finds its own checked merge on origin\'s main, logs the act, and the answer counts as landed (final-11 F3)', { timeout: 300000 }, () => {
  const T = setup('a15-slow-receive');
  try {
    const q = T.yes({ recurring: { aa: check() } });
    T.jobsChore('slow', () => ({ aa: check() }));
    // origin's post-receive outlasts the kit's git timeout (cut to 3 s): the ref is updated, and
    // the push is killed before it answers
    const hook = path.join(T.org, 'hooks', 'post-receive');
    write(hook, `#!/bin/sh\nexec sleep ${POST_SLEEP} >/dev/null 2>&1\n`);
    fs.chmodSync(hook, 0o755);
    const before = T.acts().length;
    const r = T.merge('slow', ['--approved', q], { DEVTEAM_GIT_TIMEOUT_MS: LAND_TIMEOUT });
    fs.rmSync(hook, { force: true });
    passes(r);
    assert.match(r.text, /the push to main timed out, but origin's main is the landing merge the kit built and checked \([0-9a-f]{12}\): landed/);
    const added = T.acts().slice(before);
    assert.equal(added.length, 1, JSON.stringify(added));
    assert.equal(added[0].class, 'merge-chore');
    assert.equal(added[0].approved_by, q);
    assert.deepEqual(T.mainJobs(), { aa: check() });
    const s = json(T.ok(['recurring', 'show', 'aa', '--json']));
    assert.equal(s.registered?.qid, q, 'registered through the answer');
  } finally { T.done(); }
});

test('A15 landing: forge git, a landing merge that hangs is killed at its timeout and refused, with nothing pushed (final-11 F4)', { timeout: 300000 }, () => {
  const T = setup('a15-merge-hangs');
  try {
    // a git whose landing merge never returns: exec, so the kill reaches the sleep itself
    const dir = path.join(T.base, 'git-merge-hangs');
    write(path.join(dir, 'git'), `#!/bin/sh\ncase " $* " in *" merge --no-ff --quiet "*) exec sleep 200 ;; esac\nexec "${REAL_GIT}" "$@"\n`);
    fs.chmodSync(path.join(dir, 'git'), 0o755);
    T.choreBranch('mhang', (w) => write(path.join(w, NOTES), 'mhang\n'));
    const before = T.g(['rev-parse', 'origin/main']);
    const acts = T.acts().length;
    const t0 = Date.now();
    // it says it timed out, never that the head doesn't merge (final-11 F6)
    const r = T.merge('mhang', [], { PATH: `${dir}${path.delimiter}${process.env.PATH}`, DEVTEAM_GIT_TIMEOUT_MS: LAND_TIMEOUT });
    refused(r, /the landing merge of [0-9a-f]{12} onto main timed out; nothing pushed/);
    assert.doesNotMatch(r.text, /does not merge/);
    assert.ok(Date.now() - t0 < 100000, `refused at the timeout, before the hung merge returned (${Date.now() - t0} ms)`);
    T.g(['fetch', '-q', 'origin']);
    assert.equal(T.g(['rev-parse', 'origin/main']), before, 'nothing pushed');
    assert.equal(T.acts().length, acts, 'nothing logged');
  } finally { T.done(); }
});

test('A15 landing: records in home, a criss-cross records branch that would land a stopped job again is refused, and home\'s main is left as it is (final-11 F1)', () => {
  const F = recordsHome('recur-records-cc');
  const { old, g, gd } = F;
  const id = 'console-01-a';
  try {
    const codeSha = F.code(id);
    // home's main: O holds a job, then Y1 stops it (the owner's answered stop; by hand here)
    g(['fetch', '-q', 'origin'], old);
    const m = path.join(old, '.worktrees', 'cc-main');
    g(['worktree', 'add', '-q', '-b', 'cc-main', m, 'origin/main'], old);
    write(path.join(m, JOBS), jobsText({ old: check() }));
    g(['add', '-A'], m); g(['commit', '-qm', 'O: a job'], m);
    const O = g(['rev-parse', 'HEAD'], m);
    write(path.join(m, JOBS), jobsText({}));
    g(['commit', '-qam', 'Y1: the job stopped'], m);
    const Y1 = g(['rev-parse', 'HEAD'], m);
    // X1, off O, touches only the ticket's own folder, with a later committer date (so git's single
    // merge base is X1); main merges it
    const x = path.join(old, '.worktrees', 'cc-side');
    g(['worktree', 'add', '-q', '-b', 'cc-side', x, O], old);
    write(path.join(x, `docs/devteam/project/tickets/${id}/earlier.md`), 'earlier\n');
    g(['add', '-A'], x); gd(['commit', '-qm', 'X1: an earlier landing of the records'], x, '2030-01-05T00:00:00');
    const X1 = g(['rev-parse', 'HEAD'], x);
    g(['merge', '-q', '--no-ff', '--no-edit', X1], m);
    g(['push', '-q', 'origin', 'HEAD:main'], m);
    // the records branch: an evil merge of X1 and Y1 that keeps X1's jobs file, then the records
    const rw = path.join(old, '.worktrees', `records-${id}`);
    g(['worktree', 'add', '-q', '-b', `ticket/${id}`, rw, X1], old);
    try { g(['merge', '-q', '--no-ff', '--no-commit', Y1], rw); } catch {}
    g(['checkout', X1, '--', JOBS], rw);
    g(['commit', '-qm', 'records (evil merge)'], rw);
    const head = F.records(id, rw, codeSha);
    const before = F.mainNow();
    assert.deepEqual(F.jobsAt(before), {}, 'main has the job stopped');
    assert.equal(g(['merge-base', '--all', before, head], old).split('\n').length, 2, 'a criss-cross: two merge bases');
    // what plain git lands: the stopped job, back
    g(['checkout', '-q', '-b', 'cc-plain', before], m);
    g(['merge', '-q', '--no-ff', '--no-edit', head], m);
    assert.ok(Object.hasOwn(F.jobsAt('cc-plain'), 'old'), 'plain git lands the stopped job again');
    const MULTI = new RegExp(`home's ticket/${id} has 2 merge bases with home's main`);
    refused(F.text(F.runIn(old, ['check-pr', '--head-ref', `ticket/${id}`, '--sha', head])), MULTI);
    refused(F.text(F.runIn(old, ['merge', id], SUP)), MULTI);
    assert.equal(F.mainNow(), before, "home's main is as it was");
    assert.deepEqual(F.jobsAt('origin/main'), {}, 'no job landed');
  } finally { F.done(); }
});

test('A15 landing: records in home behind a main that changed the jobs are refused until main is merged in; then they land, with main\'s jobs (final-11 F1)', () => {
  const F = recordsHome('recur-records-behind');
  const { old, g } = F;
  const id = 'console-01-a';
  try {
    const codeSha = F.code(id);
    g(['fetch', '-q', 'origin'], old);
    const rw = path.join(old, '.worktrees', `records-${id}`);
    g(['worktree', 'add', '-q', '-b', `ticket/${id}`, rw, 'origin/main'], old);
    // main gains a job after the records branch parts from it
    const m = path.join(old, '.worktrees', 'jobs-main');
    g(['worktree', 'add', '-q', '-b', 'jobs-main', m, 'origin/main'], old);
    write(path.join(m, JOBS), jobsText({ aa: check() }));
    g(['add', '-A'], m); g(['commit', '-qm', 'main: a job'], m); g(['push', '-q', 'origin', 'HEAD:main'], m);
    F.records(id, rw, codeSha);
    const before = F.mainNow();
    refused(F.text(F.runIn(old, ['merge', id, '--dry-run'], SUP)), new RegExp(`home's ticket/${id}: recurring\\.json: this branch doesn't contain main's tip, and it or main changed a recurring\\.json since they parted; merge main into the branch first`));
    assert.equal(F.mainNow(), before);
    // main merged in: the records land, and the jobs are main's
    g(['fetch', '-q', 'origin'], rw);
    g(['merge', '-q', '--no-ff', '--no-edit', 'origin/main'], rw);
    const T = path.join(rw, 'docs/devteam/project/tickets', id, 'reviews/final-2.md');
    write(T, `- Records: ${g(['rev-parse', 'HEAD'], rw)}\n${review('reviewer-c', codeSha)}`);
    g(['add', '-A'], rw); g(['commit', '-qm', `${id}: final review again`], rw); g(['push', '-q', 'origin', `ticket/${id}`], rw);
    const ok = F.runIn(old, ['merge', id], SUP);
    assert.equal(ok.status, 0, `${ok.out}\n${ok.err}`);
    assert.match(ok.out, /landed the records of console-01-a/);
    g(['cat-file', '-e', `origin/main:docs/devteam/project/tickets/${id}/spec.md`], old);
    assert.deepEqual(F.jobsAt('origin/main'), { aa: check() }, "main's jobs, as they were");
  } finally { F.done(); }
});
