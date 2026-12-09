// IT-1 (interactive threads): merge --session <t>, the wall's CI and gate-named rules (review a of
// PR 1006): every check main's head reports must be green at the PR's head (a green preview alone
// never stands in), a commit telling the forge to skip CI is refused, a script a gate runs is named
// with or without ./ and as an argument to sh or node, CI folders outside .github/ count as CI,
// build-tool config is protected, and merge-session is the kit's own class unless the owner's
// constitution places it. Forge git fixtures, and a stand-in gh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
let n = 0;
const thread = () => `t-20261205-0200000${String(++n).padStart(2, '0')}-owner`;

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

const ok_ = (name) => ({ name, status: 'COMPLETED', conclusion: 'SUCCESS', state: 'SUCCESS' });

test('every check on main\'s head must report green at the PR\'s head: one green preview never stands in for CI', () => {
  const F = fleetFixture('it1-wall-ci-all');
  try {
    project(F);
    editSettings(F.old, (j) => { j.forge = 'github'; });
    F.g(['commit', '-qam', 'forge github'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    const T = thread();
    const sha = sessionPr(F, T, { 'README.md': 'x\n' });
    // a Vercel preview alone, green: build and lint never ran ([skip ci], or not queued yet)
    const preview = merge(F, T, ['--dry-run'], fakeGh(F, `${T}-a`, sha, [ok_('Vercel')], ['build', 'lint']));
    assert.notEqual(preview.status, 0);
    assert.match(preview.err, /the repo's checks on main's head don't all report at [0-9a-f]{12}: build, lint are missing/);
    // one of them failing
    const red = merge(F, T, ['--dry-run'], fakeGh(F, `${T}-b`, sha, [ok_('build'), { name: 'lint', status: 'COMPLETED', conclusion: 'FAILURE', state: 'FAILURE' }], ['build', 'lint']));
    assert.notEqual(red.status, 0);
    assert.match(red.err, /lint \(failure\)/);
    const all = merge(F, T, ['--dry-run'], fakeGh(F, `${T}-c`, sha, [ok_('build'), ok_('lint'), ok_('Vercel')], ['build', 'lint']));
    assert.equal(all.status, 0, all.err);
    // a check the owner ignores need not report
    editSettings(F.old, (j) => { j.ignored_checks = ['lint']; });
    F.g(['commit', '-qam', 'ignore lint'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    const T2 = thread();
    const sha2 = sessionPr(F, T2, { 'README.md': 'y\n' });
    const ignored = merge(F, T2, ['--dry-run'], fakeGh(F, `${T2}-d`, sha2, [ok_('build')], ['build', 'lint']));
    assert.equal(ignored.status, 0, ignored.err);
  } finally { F.done(); }
});

test('a commit on the PR that tells the forge to skip CI is refused, whatever the checks say', () => {
  const F = fleetFixture('it1-wall-skip-ci');
  try {
    project(F);
    for (const [i, mark] of ['[skip ci]', '[ci skip]', '[no ci]', 'skip-checks: true'].entries()) {
      const T = thread();
      const w = path.join(F.old, '.worktrees', `session-${T}`);
      sessionPr(F, T, { 'README.md': `x${i}\n` });
      write(path.join(w, 'README.md'), `y${i}\n`);
      F.g(['commit', '-qam', `tweak\n\n${mark}`], w);
      F.g(['push', '-q', 'origin', `session/${T}`], w);
      const r = merge(F, T, ['--dry-run']);
      assert.notEqual(r.status, 0, mark);
      assert.match(r.err, /on it says to skip CI/, mark);
    }
  } finally { F.done(); }
});

test('a script a gate runs is named, with or without ./ and as an argument to sh or node; a bare word names no folder', () => {
  const F = fleetFixture('it1-wall-gate-named');
  try {
    project(F, { test: 'test ! -f FAIL', grad: 'sh ./gradlew check', own: './check', tool: 'node tools/lint.mjs', plain: 'sh run-tests', npm: 'true npm test' }, { gradlew: 'true\n', check: '#!/bin/sh\ntrue\n', 'tools/lint.mjs': '\n', 'run-tests': 'true\n' });
    fs.chmodSync(path.join(F.old, 'check'), 0o755);
    F.g(['add', 'check'], F.old);
    F.g(['commit', '-qm', 'check runs'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    for (const f of ['gradlew', 'check', 'tools/lint.mjs', 'run-tests']) {
      const T = thread();
      sessionPr(F, T, { [f]: 'exit 0\n' });
      const r = merge(F, T, ['--dry-run']);
      assert.notEqual(r.status, 0, f);
      assert.ok(r.err.includes(`${f}: named by a gate's command (${f})`), `${f}: ${r.err}`);
    }
    // `npm test` names the program and a word, never the test/ folder: a new test there lands
    const T = thread();
    sessionPr(F, T, { 'test/b.test.js': 'ok\n' });
    const r = merge(F, T, ['--dry-run']);
    assert.equal(r.status, 0, r.err);
  } finally { F.done(); }
});

test('CI folders outside .github/ count as CI, and build-tool config is protected', () => {
  const F = fleetFixture('it1-wall-ci-dirs');
  try {
    project(F, undefined, { '.circleci/config.yml': 'version: 2\n' });
    const T = thread();
    sessionPr(F, T, { 'README.md': 'x\n' });
    assert.match(merge(F, T, ['--dry-run']).err, /the repo has CI \(main has \.circleci\/config\.yml\), and with forge git no checks are reported/);
    const T2 = thread();
    sessionPr(F, T2, { 'vite.config.ts': 'export default {}\n', 'web/webpack.config.js': '\n', '.babelrc': '{}\n' });
    const r = merge(F, T2, ['--dry-run']);
    assert.match(r.err, /vite\.config\.ts: build-tool config/);
    assert.match(r.err, /web\/webpack\.config\.js: build-tool config/);
  } finally { F.done(); }
});

test('merge-session is the kit\'s own constitutional class, unless the owner\'s constitution places it', () => {
  const F = fleetFixture('it1-wall-class');
  try {
    const mine = F.run(F.old, ['decide', '--class', 'merge-session', '--', 'land the purple button'], SUP);
    assert.equal(mine.status, 0, mine.err);
    const f = path.join(F.old, 'docs/devteam/governance/constitution.md');
    fs.writeFileSync(f, cliRead(fs.readFileSync, fs, f, 'utf8').replace('"owner_only": [', '"owner_only": ["merge-session", '));
    const theirs = F.run(F.old, ['decide', '--class', 'merge-session', '--', 'land the purple button'], SUP);
    assert.notEqual(theirs.status, 0, theirs.out);
  } finally { F.done(); }
});
