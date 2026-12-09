// IT-1 (interactive threads): merge --session <t>, the wall. A thread's session's PR (branch
// session/<t>) has no spec, plan or review, so the merge holds it to: every gate at the exact head,
// a protected set no --approved lets through (a test per group, a deleted test, CODEOWNERS, a path a
// gate names), the forge's checks reported where the repo has CI (a workflow on main, or checks the
// forge reports from outside .github/), and only between ticket merges (a reviewed ticket up to date,
// a records PR, an update done just now, and the 30-minute bound). Forge git fixtures, and one with a
// stand-in gh. Run with TMUX unset: no fixture here starts a tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fleetFixture, json, review, write } from './lib/kit.mjs';
import { readyInHome, recordsFixture } from './lib/multirepo-home-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const VERIF = '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n';
let n = 0;
const thread = () => `t-20261205-0100000${String(++n).padStart(2, '0')}-owner`;

const editSettings = (dir, fn) => {
  const f = path.join(dir, 'docs/devteam/project/settings.md');
  const txt = cliRead(fs.readFileSync, fs, f, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const j = JSON.parse(m[1]);
  fn(j);
  fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
};
// main with gates, a test, a gate's script and a README, pushed
function project(F, gates = { test: 'test ! -f FAIL', named: 'sh checks/run.sh' }, files = {}) {
  editSettings(F.old, (j) => { j.gates = gates; });
  for (const [f, t] of Object.entries({ 'checks/run.sh': 'true\n', 'test/a.test.js': 'ok\n', 'web/src/app.test.js': 'ok\n', 'README.md': 'readme\n', ...files })) write(path.join(F.old, f), t);
  F.g(['add', '-A'], F.old);
  F.g(['commit', '-qm', 'gates'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
}
// A session's PR: session/<t> off origin/main in its worktree, with these files (null deletes one),
// pushed, and its PR text for forge git. Its head.
function sessionPr(F, T, files) {
  const w = path.join(F.old, '.worktrees', `session-${T}`);
  F.g(['fetch', '-q', 'origin'], F.old);
  F.g(['worktree', 'add', '-q', '-b', `session/${T}`, w, 'origin/main'], F.old);
  for (const [f, t] of Object.entries(files)) { if (t === null) fs.rmSync(path.join(w, f)); else write(path.join(w, f), t); }
  F.g(['add', '-A'], w);
  F.g(['commit', '-qm', 'session work'], w);
  F.g(['push', '-q', 'origin', `session/${T}`], w);
  write(path.join(F.old, `docs/devteam/run/pr/session/${T}.md`), '# Make the buy button purple\n\nThe owner asked for it in their thread.\n');
  return F.g(['rev-parse', 'HEAD'], w);
}
// merge's refusals are its fail: lines on stdout, die()'s on stderr: both, as said
const merge = (F, T, extra = [], env = SUP) => { const r = F.run(F.old, ['merge', '--session', T, ...extra], env); return { ...r, err: `${r.err}\n${r.out}` }; };

test('merge --session lands a clean PR as a merge-session act, with no records and every gate run', () => {
  const F = fleetFixture('it1-wall-clean');
  try {
    project(F);
    const T = thread();
    const sha = sessionPr(F, T, { 'README.md': 'a purple button\n', 'web/src/app.test.js': 'changed, which a session may do\n', 'docs/devteam/project/artifacts/.keep': '' });
    // the artifacts folder is the one place under the kit a session lands; .keep is no artifact, so drop it
    F.g(['rm', '-q', 'docs/devteam/project/artifacts/.keep'], path.join(F.old, '.worktrees', `session-${T}`));
    F.g(['commit', '-qm', 'no keep'], path.join(F.old, '.worktrees', `session-${T}`));
    F.g(['push', '-q', 'origin', `session/${T}`], path.join(F.old, '.worktrees', `session-${T}`));
    const head = F.g(['rev-parse', 'HEAD'], path.join(F.old, '.worktrees', `session-${T}`));
    assert.notEqual(head, sha);
    const r = merge(F, T);
    assert.equal(r.status, 0, r.err || r.out);
    assert.match(r.out, new RegExp(`merged session/${T} at ${head.slice(0, 12)}`));
    const acts = json(F.ok(F.old, ['log', '--type', 'act', '--json'])).filter((a) => a.class === 'merge-session');
    assert.equal(acts.length, 1);
    assert.deepEqual(acts[0].refs, [`session-${T}`]);
    const gates = json(F.ok(F.old, ['log', '--type', 'gate', '--json'])).filter((g) => g.sha === head).map((g) => g.gate).sort();
    assert.deepEqual(gates, ['named', 'test'], 'every gate ran at the exact head');
  } finally { F.done(); }
});

test('the protected set: a path in every group, a deleted test, CODEOWNERS and a gate\'s script are refused, with no --approved way past', () => {
  const F = fleetFixture('it1-wall-protected');
  try {
    project(F);
    const T = thread();
    const files = {
      'docs/devteam/process/thread.md': 'kit\n',
      'docs/devteam/project/strategy.md': 'project records\n',
      '.github/workflows/ci.yml': 'ci\n',
      '.gitleaks.toml': 'x\n',
      '.husky/pre-commit': 'x\n',
      'scripts/env.sh': 'x\n',
      'web/AGENTS.md': 'x\n',
      'web/.claude/settings.json': '{}\n',
      'web/package.json': '{}\n',
      'yarn.lock': 'x\n',
      'web/jest.config.js': 'x\n',
      'web/src/foo.setup.ts': 'x\n',
      'Makefile': 'x\n',
      'test/flaky.json': '{}\n',
      'docs/CODEOWNERS': '* @someone\n',
      'web/tsconfig.json': '{}\n',
      'Dockerfile': 'FROM x\n',
      'config/app.enc.yaml': 'x\n',
      'web/.env.local': 'x\n',
      'deploy/secrets/key.txt': 'x\n',
      'checks/run.sh': 'echo changed\n',
      'test/a.test.js': null,
    };
    sessionPr(F, T, files);
    const r = merge(F, T, ['--dry-run']);
    assert.notEqual(r.status, 0, r.out);
    for (const f of Object.keys(files)) assert.ok(r.err.includes(`  ${f}: `), `${f} is named as refused: ${r.err}`);
    assert.match(r.err, /test\/a\.test\.js: deletes a test file/);
    assert.match(r.err, /checks\/run\.sh: named by a gate's command \(checks\/run\.sh\)/);
    assert.match(r.err, /docs\/CODEOWNERS: forge, bot or CI config/);
    const a = merge(F, T, ['--approved', 'q-20261205-000000000-supervisor']);
    assert.notEqual(a.status, 0);
    assert.match(a.err, /merge --session takes no --approved/);
    assert.match(merge(F, T, ['--no-gates']).err, /takes no --no-gates/);
    // IT-3's seam: --turn (a session merging its own PR) is refused by name, not ignored
    const s = merge(F, T, ['--turn', 'u-20261205-000000000-owner'], { DEVTEAM_ROLE: 'session', DEVTEAM_THREAD: T });
    assert.notEqual(s.status, 0);
    assert.match(s.err, /IT-3 of devteam-dev#840, not in this kit yet/);
  } finally { F.done(); }
});

test('a failing gate refuses it, and with no gates it can\'t land at all', () => {
  const F = fleetFixture('it1-wall-gates');
  try {
    project(F);
    const T = thread();
    sessionPr(F, T, { FAIL: 'x\n' });
    const r = merge(F, T, ['--dry-run']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /gate test failed at/);
    editSettings(F.old, (j) => { j.gates = {}; });
    F.g(['commit', '-qam', 'no gates'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    const T2 = thread();
    sessionPr(F, T2, { 'README.md': 'x\n' });
    const r2 = merge(F, T2, ['--dry-run']);
    assert.notEqual(r2.status, 0);
    assert.match(r2.err, /a session's PR lands only on its gates/);
  } finally { F.done(); }
});

test('where the repo has CI (a workflow on main), forge git reports no checks, so it is refused', () => {
  const F = fleetFixture('it1-wall-ci-git');
  try {
    project(F, undefined, { '.github/workflows/ci.yml': 'on: push\n' });
    const T = thread();
    sessionPr(F, T, { 'README.md': 'x\n' });
    const r = merge(F, T, ['--dry-run']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /the repo has CI \(main has \.github\/workflows\/ci\.yml\), and with forge git no checks are reported/);
  } finally { F.done(); }
});

// A gh first on PATH: pr view answers one open PR at this head with these checks; pr list, no open PRs;
// the check-runs on main's head, these names (a count: that many, named check-1…), and no statuses.
function fakeGh(F, T, sha, rollup, mainChecks) {
  const names = Array.isArray(mainChecks) ? mainChecks : Array.from({ length: mainChecks }, (_, i) => `check-${i + 1}`);
  const runs = JSON.stringify({ total_count: names.length, check_runs: names.map((name) => ({ name })) });
  const bin = path.join(F.base, `bin-${T}`);
  const prFile = path.join(F.base, `pr-${T}.json`);
  write(prFile, JSON.stringify({ number: 9, headRefOid: sha, title: 'Make the buy button purple', body: 'b', isDraft: false, mergeStateStatus: 'CLEAN', state: 'OPEN', url: 'https://example.test/pr/9', statusCheckRollup: rollup }));
  write(path.join(bin, 'gh'), `#!/bin/sh
case "$1 $2" in
  "pr view") exec cat "${prFile}" ;;
  "pr list") echo '[]'; exit 0 ;;
  "pr merge") exit 0 ;;
esac
case "$2" in
  */check-runs*) echo '${runs}'; exit 0 ;;
  */status*) echo '{"total_count":0,"statuses":[]}'; exit 0 ;;
esac
exit 1
`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  return { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
}

test('a repo whose checks come from outside .github/ has CI: a head with none reported is refused, one with them green passes', () => {
  const F = fleetFixture('it1-wall-ci-outside');
  try {
    project(F);
    editSettings(F.old, (j) => { j.forge = 'github'; });
    F.g(['commit', '-qam', 'forge github'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    const T = thread();
    const sha = sessionPr(F, T, { 'README.md': 'x\n' });
    const none = merge(F, T, ['--dry-run'], fakeGh(F, `${T}-a`, sha, [], 1));
    assert.notEqual(none.status, 0);
    assert.match(none.err, /the repo has CI \(the forge reports 1 check on main's head\), and no checks are reported at/);
    const green = merge(F, T, ['--dry-run'], fakeGh(F, `${T}-b`, sha, [{ name: 'check-1', status: 'COMPLETED', conclusion: 'SUCCESS', state: 'SUCCESS' }], 1));
    assert.equal(green.status, 0, green.err);
    // and with no checks on main and no CI files, the gates are the whole check
    const noCi = merge(F, T, ['--dry-run'], fakeGh(F, `${T}-c`, sha, [], 0));
    assert.equal(noCi.status, 0, noCi.err);
  } finally { F.done(); }
});

// A home ticket ready to merge: its records and work, a final review at the head, pushed from its
// worktree; committed `agoMin` minutes ago (the committer date) when given.
function readyTicket(F, id, agoMin = 0) {
  F.ok(F.old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'web', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['web/**'], done_when: ['its suite passes'], notes: 'n' })], SUP);
  const w = path.join(F.old, '.worktrees', id);
  F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/main'], F.old);
  const env = { ...process.env, GIT_COMMITTER_DATE: new Date(Date.now() - agoMin * 60000).toISOString() };
  const g = (args) => execFileSync('git', args, { cwd: w, env, encoding: 'utf8' }).trim();
  const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
  write(path.join(tdir, 'spec.md'), '# spec\n');
  write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
  write(path.join(tdir, 'verification.md'), VERIF);
  write(path.join(w, 'web/x.js'), `${id}\n`);
  g(['add', '-A']); g(['commit', '-qm', `${id}: work`]);
  write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', g(['rev-parse', 'HEAD'])));
  g(['add', '-A']); g(['commit', '-qm', 'review']); g(['push', '-q', 'origin', `ticket/${id}`]);
  return g(['rev-parse', 'HEAD']);
}

test('only between ticket merges: a reviewed ticket up to date holds it, for 30 minutes at most', () => {
  const F = fleetFixture('it1-wall-queue');
  try {
    project(F);
    const T = thread();
    sessionPr(F, T, { 'README.md': 'x\n' });
    // brought up to date just now (cut from main, reviewed): it holds the session's PR back
    readyTicket(F, 'web-01-fresh');
    const r = merge(F, T, ['--dry-run']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /web-01-fresh is about to merge: ticket\/web-01-fresh is up to date with main and reviewed at its head/);
    // brought up to date 40 minutes ago: past the bound, it holds nothing
    const F2 = fleetFixture('it1-wall-queue-old');
    try {
      project(F2);
      const T2 = thread();
      sessionPr(F2, T2, { 'README.md': 'x\n' });
      readyTicket(F2, 'web-02-old', 40);
      const r2 = merge(F2, T2, ['--dry-run']);
      assert.equal(r2.status, 0, r2.err);
    } finally { F2.done(); }
  } finally { F.done(); }
});

test('only between ticket merges: a ticket brought up to date by merging main just now, and asking to merge, holds it', () => {
  const F = fleetFixture('it1-wall-queue-update');
  try {
    project(F);
    const id = 'web-03-upd';
    readyTicket(F, id, 90);
    // main moves; the ticket is brought up to date by a merge of main, just now
    write(path.join(F.old, 'README.md'), 'main moved\n');
    F.g(['commit', '-qam', 'main moves'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    const w = path.join(F.old, '.worktrees', id);
    F.g(['fetch', '-q', 'origin'], w);
    F.g(['merge', '-q', '--no-edit', 'origin/main'], w);
    F.g(['push', '-q', 'origin', `ticket/${id}`], w);
    const T = thread();
    sessionPr(F, T, { 'web/y.js': 'x\n' });
    // the worker asks to merge
    F.ok(F.old, ['send', 'supervisor', 'ready to merge', '--kind', 'merge-request'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
    const r = merge(F, T, ['--dry-run']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, new RegExp(`${id} is about to merge: ticket/${id} is up to date with main and (reviewed at its head|asked to merge)`));
  } finally { F.done(); }
});

test('only between ticket merges: a link ticket\'s records PR in home, up to date and reviewed, holds it', () => {
  const F = recordsFixture('it1-wall-records');
  try {
    editSettings(F.old, (j) => { j.gates = { test: 'true' }; });
    F.g(['commit', '-qam', 'gates'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    const id = 'console-04-rec';
    readyInHome(F, id);
    const T = thread();
    sessionPr(F, T, { 'README.md': 'x\n' });
    const r = merge(F, T, ['--dry-run']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, new RegExp(`${id} is about to merge: ticket/${id} is up to date with main and reviewed at its head`));
  } finally { F.done(); }
});
