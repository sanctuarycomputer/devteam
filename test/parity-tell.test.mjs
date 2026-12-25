// The parity tell (kit-1784): a pull request that changes devteam.mjs runs the parity
// jobs, and parity-tell notes which failing tests its report adds to main's last one in its history, by
// file, each with its first error line, or says in one line that it adds none. It never blocks a merge,
// and it can't write or read a secret: the workflow's text is checked here. A pull request that reaches
// parity only through those new paths gets parity jobs that tell and never gate. Reports and step scripts
// run here on fixtures; nothing runs parity.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIST_CAP, REPORT_MAX, added, annotation, main, note, readReport } from './split/parity-tell.mjs';
import { cliRead } from './lib/cli-source.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tool = path.join(root, 'test', 'split', 'parity-tell.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|GITHUB_|GH_)/.test(k)));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'parity-tell-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const write = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const git = (cwd, ...args) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', env }); assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
const commit = (cwd, file, msg) => { write(path.join(cwd, file), `${msg}\n`); git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', msg); return git(cwd, 'rev-parse', 'HEAD'); };

const stress = cliRead(fs.readFileSync, fs, path.join(root, '.github/workflows/test-stress.yml'), 'utf8');
const job = (name) => { const m = new RegExp(`^  ${name}:\\n((?:    .*\\n|\\s*\\n)*)`, 'm').exec(stress); return m ? m[1] : null; };
const tell = job('parity-tell') ?? '';
// a named step's run block, unindented
const runOf = (j, name) => new RegExp(`^      - name: ${name}\\n(?: {8}(?!run:).*\\n)*? {8}run: \\|\\n((?: {10}.*\\n|\\s*\\n)+)`, 'm').exec(j ?? '')?.[1]?.replace(/^ {10}/gm, '') ?? '';
const tellRun = runOf(tell, 'tell');
// a job's steps: each one's text from its "      - " line to the next
const stepsOf = (j) => (j ?? '').split(/^(?=      - )/m).slice(1);
// minutes a job's limit keeps beyond its steps' limits, for the runner's own set-up and post steps
const SLACK = 2;
const key = (step, k) => new RegExp(`^        ${k}: (.*)$`, 'm').exec(step)?.[1] ?? null;
const runStep = (cwd, script, extra) => { write(path.join(cwd, 'step.sh'), script); return spawnSync('bash', ['--noprofile', '--norc', '-e', path.join(cwd, 'step.sh')], { cwd, encoding: 'utf8', env: { ...env, ...extra } }); };

const A = 'test/a.test.mjs', B = 'test/b.test.mjs', C = 'test/c.test.mjs';
const F = (file, name, extra = {}) => ({ file, name, why: 'fails in the tree', ...extra });
const MAIN = { parity: 1, sha: 'm'.repeat(40), split: { ok: true }, missing_parts: [], failing: [F(A, 'a1'), F(A, 'twin'), F(C, 'c1')], not_compared: [] };
// the pull request keeps a1, twin and c1, and adds a2, a second twin, b1 and b as a whole
const PR = { parity: 1, sha: 'p'.repeat(40), split: { ok: true }, missing_parts: [], not_compared: [], failing: [
  F(A, 'a1'), F(A, 'twin'), F(A, 'twin', { error: 'E twin', error_at: `${A}:7` }), F(A, 'a2', { error: 'E2: expected 1', error_at: `${A}:12` }),
  F(B, 'b1', { why: 'runs at the source, absent in the tree' }), F(B, null, { why: 'not in the tree' }), F(C, 'c1') ] };

// ---- done-when 1: a PR that changes devteam.mjs gets the note ----
test('T1: test-stress runs on a pull request that changes devteam.mjs, its paths name no deleted file and no CLI module, and parity-tell runs after its report on every pull request', () => {
  const paths = /^  pull_request:\n    paths: \[(.*)\]\n/m.exec(stress)?.[1]?.split(',').map((s) => s.trim().replace(/^'|'$/g, '')) ?? [];
  assert.ok(paths.includes('docs/devteam/scripts/devteam.mjs'), 'pull_request paths name devteam.mjs');
  for (const p of paths) assert.ok(fs.existsSync(path.join(root, p.replace(/\/\*\*$/, ''))), `pull_request paths name ${p}, which is gone`);
  // since C1 a commit is its own split tree, so parity on a CLI module's change would compare it with itself (kit-1971)
  assert.deepEqual(paths.filter((p) => /^docs\/devteam\/scripts\/(?!devteam\.mjs$)/.test(p)), [], 'pull_request paths name no CLI module');
  for (const p of ['test/split/**', 'apps/**', 'package.json']) assert.ok(paths.includes(p), `pull_request paths keep ${p}`);
  assert.ok(job('parity-tell'), 'job parity-tell');
  assert.match(tell, /^    needs: \[parity-build, parity-report\]$/m, 'it runs after the report');
  assert.match(tell, /^    if: \$\{\{ !cancelled\(\) && github\.event_name == 'pull_request' \}\}$/m, 'on a pull request, after a red report too');
  assert.match(tell, /^      - uses: actions\/download-artifact@v4\n(?: {8}\S.*\n)*? {8}with:\n {10}name: parity-report\n {10}path: \$\{\{ runner\.temp \}\}\/pr$/m, 'it reads this run\'s report');
  assert.match(tell, /^      - uses: actions\/checkout@v5\n(?: {8}\S.*\n)*? {8}with:\n {10}fetch-depth: 0\n/m, 'with the whole history, to pick a report of main in it');
});

test('T2: the note names each added failing test, grouped by file, each with its first error line; main\'s failures and twins main has are not named', () => {
  const add = added(PR, MAIN);
  assert.deepEqual(add.map((f) => [f.file, f.name]), [[A, 'twin'], [A, 'a2'], [B, 'b1'], [B, null]]);
  const n = note({ pr: PR, main: MAIN, mainRun: 'https://example.test/runs/9' });
  assert.equal(n.level, 'warning');
  const md = n.md;
  assert.match(md, /^\*\*Parity:\*\* This pull request adds 4 failing tests in 2 files to main's last report \(main at mmmmmmmm, https:\/\/example\.test\/runs\/9\)\.$/m);
  const ia = md.indexOf('### `test/a.test.mjs` (2)'), ib = md.indexOf('### `test/b.test.mjs` (2)');
  assert.ok(ia > 0 && ib > ia, `a heading per file, in order:\n${md}`);
  const aPart = md.slice(ia, ib), bPart = md.slice(ib);
  assert.match(aPart, /^- a2 \(fails in the tree\); first error "E2: expected 1" at test\/a\.test\.mjs:12$/m);
  assert.match(aPart, /^- twin \(fails in the tree\); first error "E twin" at test\/a\.test\.mjs:7$/m);
  assert.match(bPart, /^- b1 \(runs at the source, absent in the tree\); no first error line in the report$/m);
  assert.match(bPart, /^- the file as a whole \(not in the tree\); no first error line in the report$/m);
  assert.doesNotMatch(md, /a1|c1|test\/c\.test\.mjs/, 'failures main has are not named');
  assert.match(n.text, /E2: expected 1/, 'the annotation carries the list too');
  // the name counts, not just the file: a new failure beside one main has is added
  assert.deepEqual(added({ failing: [F(A, 'a3')] }, { failing: [F(A, 'a1')] }).map((f) => f.name), ['a3'], 'a new name in a file main fails is added');
  // a whole file (name null) and a test named "null" are two tests
  assert.deepEqual(added({ failing: [F(A, null)] }, { failing: [F(A, 'null')] }).map((f) => f.name), [null], 'a whole file is not a test named "null"');
});

test('T10: a failing test whose name holds an id the kit makes is the same test on the next run; any other name must match exactly, and names that become one are counted', () => {
  const P = 'test/dashboard-permalinks.test.mjs', S = 'every old peek head opens its peek and is rewritten to its canonical head > ';
  // the 8 names main's report of 4efe40d0 and the pull request's of 106084f2 gave the same 8 failing tests
  const eight = (goal, q1, q2, thread) => [[`goal/g-${goal}-supervisor`, 'goals'], [`q/q-${q1}-supervisor`, 'overview'], [`q/q-${q2}-supervisor`, 'overview'], [`thread/m-${thread}-supervisor`, 'board']]
    .flatMap(([old, home]) => [F(P, `${S}#${old}, cold: #${home}?p=…, in place`), F(P, `${S}<a href="#${old}"> on Board: #board?…&p=…, one new entry`)]);
  const was = eight('20261216-063647517', '20261216-063648914', '20261216-063649643', '20261216-063649972');
  const now = eight('20261216-165212890', '20261216-165214260', '20261216-165215420', '20261216-165215871');
  const names = (pr, main) => added({ failing: pr }, { failing: main }).map((f) => f.name);
  assert.deepEqual(names(now, was), [], 'the same 8 tests, run again, are not added');
  const none = note({ pr: { ...PR, failing: now }, main: { ...MAIN, failing: was } });
  assert.equal(none.level, 'notice');
  assert.match(none.md, /^\*\*Parity:\*\* This pull request adds no failing test to main's last report \(main at mmmmmmmm\)\.\n$/, 'one line');
  // the two q tests read alike but for their ids: they are counted, so one past main's is added, by its real name
  assert.deepEqual(names(now, was.filter((f) => !f.name.includes('q-20261216-063648914'))), [now[4].name, now[5].name], 'a test past main\'s count is added');
  assert.match(note({ pr: { ...PR, failing: now }, main: { ...MAIN, failing: [] } }).md, /#goal\/g-20261216-165212890-supervisor, cold/, 'the note prints the real name');
  // an exact name is matched first, so of two alike the one main doesn't have is the one named
  const ruled = (id) => F(A, `L4: the rule (${id})`);
  assert.deepEqual(names([ruled('d-20261202-101451678'), ruled('d-20261201-163500836')], [ruled('d-20261201-163500836')]), ['L4: the rule (d-20261202-101451678)'], 'the new one is named');
  // the file counts too: the same name failing in another file is another test, with an id in it or not
  assert.deepEqual(added({ failing: [F(B, 'a1')] }, { failing: [F(A, 'a1')] }).map((f) => f.file), [B], 'a name main fails in another file is added');
  assert.deepEqual(added({ failing: [F(B, 'q-20261216-165212890-supervisor')] }, { failing: [F(A, 'q-20261215-064907445-supervisor')] }).map((f) => f.file), [B], 'and so is one that holds an id');
  assert.deepEqual(names([F(A, 'q-20261216-165212890-owner answers m-20261216-165214260-owner')], [F(A, 'q-20261215-064907445-owner answers m-20261215-064908834-owner')]), [], 'every id in a name');
  // an operator's id ends in six random hex characters
  assert.deepEqual(names([F(A, 'ot-20261216-165212890-0a1b2c opens')], [F(A, 'ot-20261215-064907445-ffee99 opens')]), [], 'an operator thread\'s id');
  assert.deepEqual(names([F(A, 'ou-20261216-165212890-0a1b2c')], [F(A, 'ou-20261215-064907445-ffee99')]), [], 'an operator turn\'s id');
  assert.deepEqual(names([F(A, 'ou-20261216-165212890-0a1b2c opens')], [F(A, 'ot-20261215-064907445-ffee99 opens')]), ['ou-20261216-165212890-0a1b2c opens'], 'an operator thread\'s id and a turn\'s are two kinds');
  // nothing else is normalised: a plain number, a date, a kind, a writer, a ticket, a sha, digits that are no id
  for (const [a, b] of [['keeps 20 rows', 'keeps 21 rows'], ['on 2026-12-15', 'on 2026-12-16'], ['20261215-064907445', '20261216-165212890'], ['g-20261215-064907445-supervisor', 'q-20261216-165212890-supervisor'],
    ['m-20261215-064907445-supervisor', 'm-20261216-165212890-owner'], ['kit-1784 lands', 'kit-1785 lands'], ['at 0a1b2c3d', 'at 4e5f6a7b'], ['x-12345678-123456789', 'x-12345678-123456780'], ['log-20261215-064907445', 'log-20261216-165212890'], ['g-20261215-0649074451', 'g-20261216-1652128901'], ['kit-x-20261215-064907445', 'kit-x-20261216-165212890']]) {
    assert.deepEqual(names([F(A, b)], [F(A, a)]), [b], `${JSON.stringify(a)} and ${JSON.stringify(b)} are two tests`);
  }
});

test('T3: the tell step reads main\'s newest scheduled report in the pull request\'s history that downloads, counts main\'s merges since, and writes the note to the summary and one warning annotation', () => {
  assert.ok(tellRun, 'parity-tell has a tell step');
  const d = path.join(tmp, 't3'), bin = path.join(d, 'bin'), rt = path.join(d, 'rt');
  fs.mkdirSync(d, { recursive: true });
  git(d, 'init', '-q');
  // main: R (the report's commit), then two more on main's line, M1 and M2 (origin/main); the pull request P on M2
  const R = commit(d, 'f.txt', 'r'); commit(d, 'f.txt', 'm1'); const M2 = commit(d, 'f.txt', 'm2');
  git(d, 'update-ref', 'refs/remotes/origin/main', M2);
  git(d, 'checkout', '-qb', 'pr');
  const P = commit(d, 'g.txt', 'p');
  // a commit off the pull request's history (a newer main it hasn't taken)
  git(d, 'checkout', '-q', '--orphan', 'other'); const X = commit(d, 'h.txt', 'x'); git(d, 'checkout', '-q', 'pr');
  write(path.join(rt, 'pr', 'parity.json'), JSON.stringify(PR));
  write(path.join(tmp, 't3-main.json'), JSON.stringify(MAIN));
  const calls = path.join(tmp, 't3-calls.txt');
  // a stand-in gh: 999 is newest but off the history; 111 is in it with no artifact left; 222 has main's report
  write(path.join(bin, 'gh'), `#!/bin/bash
echo "$*" >> ${JSON.stringify(calls)}
if [ "$1 $2" = "run list" ]; then printf '999 ${X}\\nbad ${R}\\n111 ${R}\\n222 ${R}\\n333 ${R}\\n'; exit 0; fi
if [ "$1 $2" = "run download" ]; then
  if [ "$3" = 222 ]; then shift 3; while [ $# -gt 0 ]; do [ "$1" = -D ] && D="$2"; shift; done; mkdir -p "$D"; cp ${JSON.stringify(path.join(tmp, 't3-main.json'))} "$D/parity.json"; exit 0; fi
  echo "no artifact" >&2; exit 1
fi
exit 3
`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  fs.mkdirSync(path.join(d, 'test', 'split'), { recursive: true });
  fs.copyFileSync(tool, path.join(d, 'test', 'split', 'parity-tell.mjs'));
  const sum = path.join(tmp, 't3-summary.md');
  write(sum, '');
  const r = runStep(d, tellRun, { PATH: `${bin}:${path.dirname(process.execPath)}:${env.PATH}`, RUNNER_TEMP: rt, GITHUB_STEP_SUMMARY: sum, GITHUB_SERVER_URL: 'https://github.example', REPO: 'o/r', GH_TOKEN: 'x', SHA: P });
  assert.equal(r.status, 0, r.stderr);
  const log = cliRead(fs.readFileSync, fs, calls, 'utf8');
  assert.match(log, /^run list -R o\/r --workflow test-stress\.yml --branch main --event schedule --status completed --limit 10 --json databaseId,headSha /m);
  assert.doesNotMatch(log, /run download 999/, 'a report off the pull request\'s history is never read');
  assert.match(log, /^run download 111 /m, 'the newest in the history is tried first');
  assert.doesNotMatch(log, /run download 333/, 'it stops at the first report that downloads');
  const md = cliRead(fs.readFileSync, fs, sum, 'utf8');
  assert.match(md, /adds 4 failing tests in 2 files to main's last report \(main at mmmmmmmm, https:\/\/github\.example\/o\/r\/actions\/runs\/222, 2 merges before this pull request's base\)/);
  assert.match(md, /^Main took 2 merges after that report and before this pull request's base: a failure one of them added shows here too\.$/m);
  assert.match(md, /^- a2 \(fails in the tree\); first error "E2: expected 1" at test\/a\.test\.mjs:12$/m);
  const lines = r.stdout.split('\n').filter(Boolean);
  assert.equal(lines.length, 1, `one annotation line: ${r.stdout}`);
  assert.match(lines[0], /^::warning title=Parity::This pull request adds 4 failing tests/);
  // no report in the history at all: nothing compared, and it says to update the branch
  const calls2 = path.join(tmp, 't3-calls2.txt');
  write(path.join(bin, 'gh'), `#!/bin/bash\necho "$*" >> ${JSON.stringify(calls2)}\nif [ "$1 $2" = "run list" ]; then printf '999 ${X}\\n'; exit 0; fi\nexit 1\n`);
  write(sum, '');
  const r2 = runStep(d, tellRun, { PATH: `${bin}:${path.dirname(process.execPath)}:${env.PATH}`, RUNNER_TEMP: rt, GITHUB_STEP_SUMMARY: sum, GITHUB_SERVER_URL: 'https://github.example', REPO: 'o/r', SHA: P });
  assert.equal(r2.status, 0, r2.stderr);
  assert.match(cliRead(fs.readFileSync, fs, sum, 'utf8'), /main's last parity report couldn't be read \(no scheduled run among main's last 10 is in this pull request's history with its parity-report \(update the branch with main\)\)/);
  assert.doesNotMatch(cliRead(fs.readFileSync, fs, calls2, 'utf8'), /run download/);
});

// ---- done-when 2: a PR that adds none says so in one line ----
test('T4: a pull request that adds no failing test says so in one line, as a notice', () => {
  const pr = { ...PR, failing: [F(C, 'c1'), F(A, 'a1')] };
  const n = note({ pr, main: MAIN, mainRun: 'https://example.test/runs/9' });
  assert.equal(n.level, 'notice');
  assert.deepEqual(n.md.split('\n').filter((l) => l.trim()), ['**Parity:** This pull request adds no failing test to main\'s last report (main at mmmmmmmm, https://example.test/runs/9).']);
  assert.equal(annotation(n), '::notice title=Parity::This pull request adds no failing test to main\'s last report (main at mmmmmmmm, https://example.test/runs/9).');
  // fewer parts ran, files not compared, main behind: still one line, naming them
  const part = note({ pr: { ...pr, missing_parts: ['rest 3/12'], not_compared: [{ file: B, sides: ['tree'] }] }, main: MAIN, mainBehind: 3 });
  assert.equal(part.md.split('\n').filter((l) => l.trim()).length, 1);
  assert.match(part.md, /, 3 merges before this pull request's base\) among the parts and files that ran \(missing: rest 3\/12; not compared: `test\/b\.test\.mjs`\)\.$/m);
});

// ---- done-when 3: the tell never blocks a merge; a fork can't write or read a secret through it ----
test('T5: parity-tell\'s check is never red: the job and every step carry continue-on-error and a limit under the job\'s, the step ends exit 0, and the tell exits 0 on anything it can\'t read', () => {
  assert.match(tell, /^    continue-on-error: true$/m, 'the job');
  const jobLimit = Number(/^    timeout-minutes: (\d+)$/m.exec(tell)?.[1]);
  const steps = stepsOf(tell);
  assert.ok(steps.length >= 4, 'its steps');
  let sum = 0;
  for (const s of steps) {
    assert.equal(key(s, 'continue-on-error'), 'true', `continue-on-error on ${s.split('\n')[0]}`);
    const t = Number(key(s, 'timeout-minutes'));
    assert.ok(t > 0, `a limit on ${s.split('\n')[0]}`);
    sum += t;
  }
  // at least 2 minutes left for the runner's own set-up and post steps, which the job's limit counts too
  assert.ok(sum + SLACK <= jobLimit, `the steps' limits (${sum}) stay ${SLACK} under the job's (${jobLimit})`);
  assert.match(tellRun, /\nexit 0\n$/, 'the step ends exit 0');
  assert.match(tellRun, /timeout 60 gh run list /, 'the list is bounded');
  assert.match(tellRun, /timeout 40 gh run download /, 'each download is bounded');
  const d = path.join(tmp, 't5');
  write(path.join(d, 'bad.json'), '{"failing": [1]}');
  write(path.join(d, 'main.json'), JSON.stringify(MAIN));
  for (const [what, args, want] of [
    ['no pull request report', ['--pr', path.join(d, 'none.json'), '--main', path.join(d, 'main.json')], /this pull request's parity report couldn't be read \(not found\)/],
    ['a bad pull request report', ['--pr', path.join(d, 'bad.json'), '--main', path.join(d, 'main.json')], /couldn't be read \(a failing test without a file or name\)/],
    ['no main report', ['--pr', path.join(d, 'main.json'), '--main-why', 'gh run list failed'], /main's last parity report couldn't be read \(gh run list failed\)/],
    ['a wrong call', ['--nope'], /the tell was called wrongly/],
  ]) {
    const sumFile = path.join(d, `${what}.md`);
    const r = spawnSync(process.execPath, [tool, ...args, ...(args[0] === '--nope' ? [] : ['--summary', sumFile])], { encoding: 'utf8', env });
    assert.equal(r.status, 0, `${what}: exits 0 (${r.stderr})`);
    assert.match(r.stdout, /^::notice title=Parity::/, `${what}: a notice, never an error`);
    if (args[0] !== '--nope') assert.match(cliRead(fs.readFileSync, fs, sumFile, 'utf8'), want, what);
  }
  // the step, with gh failing, no git and no report at all, still exits 0 and says why
  const bin = path.join(d, 'bin'), rt = path.join(d, 'rt'), sumFile = path.join(d, 'step.md');
  write(path.join(bin, 'gh'), '#!/bin/bash\nexit 1\n');
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  fs.mkdirSync(rt, { recursive: true });
  fs.mkdirSync(path.join(d, 'test', 'split'), { recursive: true });
  fs.copyFileSync(tool, path.join(d, 'test', 'split', 'parity-tell.mjs'));
  write(sumFile, '');
  const r = runStep(d, tellRun, { PATH: `${bin}:${path.dirname(process.execPath)}:${env.PATH}`, RUNNER_TEMP: rt, GITHUB_STEP_SUMMARY: sumFile, GITHUB_SERVER_URL: 'https://github.example', REPO: 'o/r', SHA: 'f'.repeat(40) });
  assert.equal(r.status, 0, r.stderr);
  assert.match(cliRead(fs.readFileSync, fs, sumFile, 'utf8'), /couldn't be read \(not found\)/);
});

test('T6: a fork can\'t write or read a secret through it: pull_request only, read-only permissions, no secret, no event text in a script, no command that writes', () => {
  const on = /^on:\n((?:  .*\n)+)/m.exec(stress)?.[1] ?? '';
  assert.deepEqual([...on.matchAll(/^  (\S+):/gm)].map((m) => m[1]), ['pull_request', 'push', 'schedule', 'workflow_dispatch'], 'no pull_request_target or workflow_run');
  assert.match(stress, /^permissions:\n  contents: read\n(?!  )/m, 'the workflow reads contents, nothing more');
  const perms = /^    permissions:\n((?:      .*\n)+)/m.exec(tell)?.[1] ?? '';
  assert.deepEqual(perms.trim().split('\n').map((l) => l.trim()).sort(), ['actions: read', 'contents: read'], 'the job reads contents and actions, nothing more');
  assert.deepEqual([...stress.matchAll(/^ *permissions:/gm)].length, 2, 'no other job asks for permissions');
  assert.doesNotMatch(stress, /:\s*write\b|write-all/, 'no write permission anywhere');
  assert.doesNotMatch(stress, /secrets\./, 'no secret anywhere');
  assert.match(tell, /^          GH_TOKEN: \$\{\{ github\.token \}\}$/m, 'the token is the run\'s own');
  assert.doesNotMatch(tellRun, /\$\{\{/, 'no expression inside the tell script: event text reaches it only as environment');
  assert.doesNotMatch(runOf(job('parity-build'), 'scope'), /\$\{\{/, 'nor inside the scope script');
  assert.doesNotMatch(tell, /github-script|gh (pr|issue|release|api)\b|curl|wget|--method|-X (POST|PUT|PATCH|DELETE)/, 'nothing in the job writes to GitHub');
});

test('T7: a test name can\'t break out of its annotation, and a long list is cut, with the count left', () => {
  const pr = { ...PR, failing: [...MAIN.failing, F(B, 'x\n::error::boom\r%')] };
  const line = annotation(note({ pr, main: MAIN }));
  assert.equal(line.split('\n').length, 1, 'one line');
  assert.match(line, /x%0A::error::boom%0D%25/);
  const many = { ...PR, failing: Array.from({ length: LIST_CAP + 5 }, (_, i) => F(B, `n${i}`)) };
  const n = note({ pr: many, main: MAIN });
  assert.equal((n.md.match(/^- n\d+ /gm) ?? []).length, LIST_CAP);
  assert.match(n.md, /… and 5 more \(the run's parity-report artifact has them all\)/);
  assert.ok(n.text.length < 4100, 'the annotation\'s text is cut, before escaping');
});

test('T8: never a false all-clear or false news: a tree not built compares nothing; main\'s missing parts, files it didn\'t compare and merges since its report are said', () => {
  const d = path.join(tmp, 't8');
  fs.mkdirSync(d, { recursive: true });
  // the reader's guards, each its own why
  write(path.join(d, 'notjson.json'), '{');
  fs.mkdirSync(path.join(d, 'dir.json'), { recursive: true });
  fs.closeSync(fs.openSync(path.join(d, 'huge.json'), 'w'));
  fs.truncateSync(path.join(d, 'huge.json'), REPORT_MAX + 1);
  assert.match(readReport(path.join(d, 'notjson.json')).why ?? '', /^not JSON /, 'not JSON');
  assert.equal(readReport(path.join(d, 'dir.json')).why, 'not a file', 'not a file');
  assert.equal(readReport(path.join(d, 'huge.json')).why, `over ${REPORT_MAX} bytes`, 'over the cap, never read');
  fs.rmSync(path.join(d, 'huge.json'));
  const main2 = { ...MAIN, missing_parts: ['chrome 2/7'], not_compared: [{ file: B, sides: ['tree'] }] };
  const md = note({ pr: PR, main: main2, mainBehind: 1 }).md;
  assert.match(md, /^Main's report is missing parts \(chrome 2\/7\): a failure in one of them may not be new\.$/m);
  assert.match(md, /^### `test\/b\.test\.mjs` \(2\): main's run didn't compare this file, so these may not be new$/m);
  assert.match(md, /^### `test\/a\.test\.mjs` \(2\)$/m);
  assert.match(md, /^Main took 1 merge after that report and before this pull request's base: a failure one of them added shows here too\.$/m);
  // the pull request's tree not built: its empty failing list is no all-clear
  const noTree = note({ pr: { ...PR, split: { ok: false, error: 'split refused\nmore' }, failing: [] }, main: MAIN });
  assert.equal(noTree.level, 'notice');
  assert.match(noTree.md, /this pull request's parity report couldn't be read \(its tree wasn't built: split refused\), so nothing was compared/);
  assert.doesNotMatch(noTree.md, /adds no failing test/);
  // main's tree not built: its empty list doesn't make every failure new
  const mainNoTree = note({ pr: PR, main: { ...MAIN, split: { ok: false, error: 'boom' }, failing: [] } });
  assert.match(mainNoTree.md, /main's last parity report couldn't be read \(its tree wasn't built: boom\)/);
  assert.doesNotMatch(mainNoTree.md, /adds \d/);
  assert.equal(main(['--nope'], { out: { write() {} } }), 0);
});

// ---- done-when 4 (ruling d-20261216-062736623): a PR that reaches parity only through devteam.mjs gets parity jobs that tell, never gate ----
const TELLS_B = "steps.scope.outputs.tells_only == 'true'", TELLS_N = "needs.parity-build.outputs.tells_only == 'true'";
// a step's continue-on-error and limit, as GitHub would read them with tells_only true or false
const evalStep = (s, cond, tells) => {
  const coe = key(s, 'continue-on-error'), lim = key(s, 'timeout-minutes');
  const on = coe === 'true' ? true : coe === `\${{ ${cond} }}` ? tells : coe === null ? false : NaN;
  let t = null;
  if (lim !== null) {
    const m = new RegExp(`^\\$\\{\\{ ${cond.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} && (\\d+) \\|\\| (\\d+) \\}\\}$`).exec(lim);
    t = /^\d+$/.test(lim) ? Number(lim) : m ? Number(tells ? m[1] : m[2]) : NaN;
  }
  return { on, t };
};
test('T9: on a pull request touching none of test/split/, apps/, package.json, every parity step after the scope forgives a failure and is bounded under its job; on any other run they gate as before', () => {
  const build = job('parity-build') ?? '';
  assert.match(build, /^    outputs:\n      tells_only: \$\{\{ steps\.scope\.outputs\.tells_only \}\}$/m, 'parity-build gives tells_only');
  for (const [name, j, cond, skip] of [['parity-build', build, TELLS_B, 2], ['parity-test', job('parity-test'), TELLS_N, 0], ['parity-report', job('parity-report'), TELLS_N, 0]]) {
    const limit = Number(/^    timeout-minutes: (\d+)$/m.exec(j ?? '')?.[1]);
    const steps = stepsOf(j);
    assert.ok(steps.length >= 4, `${name}'s steps`);
    // the checkout and the scope come first in parity-build, forgiven and bounded always: a failure there leaves
    // tells_only unset, so the steps after them gate
    for (const s of steps.slice(0, skip)) assert.equal(key(s, 'continue-on-error'), 'true', `${name}: ${s.split('\n')[0].trim()} is forgiven always`);
    let sum = steps.slice(0, skip).reduce((a, s) => a + Number(key(s, 'timeout-minutes')), 0);
    for (const s of steps.slice(skip)) {
      const t = evalStep(s, cond, true), f = evalStep(s, cond, false);
      assert.equal(t.on, true, `${name}: ${s.split('\n')[0].trim()} forgives a failure when it only tells`);
      assert.ok(t.t > 0, `${name}: ${s.split('\n')[0].trim()} has a limit when it only tells`);
      sum += t.t;
      // gating runs: forgiven only where it always was (parity-report's report step), never bounded under the job
      assert.ok(f.on === false || (name === 'parity-report' && /- name: report\n/.test(s)), `${name}: ${s.split('\n')[0].trim()} gates as before`);
      assert.ok(f.t === null || f.t >= limit, `${name}: ${s.split('\n')[0].trim()} keeps the job's limit when it gates`);
    }
    assert.ok(sum + SLACK <= limit, `${name}: its steps' limits when it only tells (${sum}) stay ${SLACK} under the job's (${limit})`);
  }
  // the scope step, run on fixture pull requests
  const scope = runOf(build, 'scope');
  assert.ok(scope, 'parity-build has a scope step');
  const d = path.join(tmp, 't9');
  fs.mkdirSync(d, { recursive: true });
  git(d, 'init', '-q');
  const base = commit(d, 'docs/devteam/scripts/devteam.mjs', 'base');
  const cases = [
    [['docs/devteam/scripts/devteam.mjs'], 'true'],
    [['docs/devteam/dashboard/index.html', 'docs/devteam/scripts/devteam.mjs'], 'true'],
    [['test/split/x.mjs'], 'false'],
    [['apps/dashboard/x.ts'], 'false'],
    [['package.json'], 'false'],
    [['docs/devteam/scripts/devteam.mjs', 'apps/x.ts'], 'false'],
    [['test/splitter.mjs', 'docs/devteam/apps.md'], 'true'],
  ];
  for (const [files, want] of cases) {
    git(d, 'checkout', '-q', '--detach', base);
    for (const f of files) write(path.join(d, f), `${files.join(',')}\n`);
    git(d, 'add', '-A'); git(d, 'commit', '-qm', files.join(','));
    const head = git(d, 'rev-parse', 'HEAD');
    const out = path.join(d, `out-${head}`);
    write(out, '');
    const r = runStep(d, scope, { EVENT: 'pull_request', BASE: base, SHA: head, GITHUB_OUTPUT: out });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(cliRead(fs.readFileSync, fs, out, 'utf8'), `tells_only=${want}\n`, files.join(', '));
  }
  // a move out of apps/ or test/split/ is a change there: it gates
  const scopeOf = (b, h, what) => {
    const out = path.join(d, `out-${what.replace(/\W+/g, '-')}`);
    write(out, '');
    const r = runStep(d, scope, { EVENT: 'pull_request', BASE: b, SHA: h, GITHUB_OUTPUT: out });
    assert.equal(r.status, 0, r.stderr);
    return cliRead(fs.readFileSync, fs, out, 'utf8');
  };
  git(d, 'checkout', '-q', '--detach', base);
  write(path.join(d, 'apps/x/a.ts'), 'export const a = 1;\n'.repeat(20));
  write(path.join(d, 'test/split/b.mjs'), 'export const b = 2;\n'.repeat(20));
  git(d, 'add', '-A'); git(d, 'commit', '-qm', 'with apps and test/split');
  const base2 = git(d, 'rev-parse', 'HEAD');
  for (const [from, to] of [['apps/x/a.ts', 'lib/a.ts'], ['test/split/b.mjs', 'test/b.mjs']]) {
    git(d, 'checkout', '-q', '--detach', base2);
    fs.mkdirSync(path.join(d, path.dirname(to)), { recursive: true });
    git(d, 'mv', from, to);
    write(path.join(d, 'docs/devteam/scripts/devteam.mjs'), 'moved\n');
    git(d, 'add', '-A'); git(d, 'commit', '-qm', `move ${from}`);
    assert.equal(scopeOf(base2, git(d, 'rev-parse', 'HEAD'), `move ${from}`), 'tells_only=false\n', `a move out of ${path.dirname(from)}/ gates`);
  }
  // names git would quote (non-ASCII, a double quote, a backslash, a control character) still match: they gate
  for (const [i, name] of ['apps/na\u00efve.ts', 'apps/a"b.ts', 'apps/a\\b.ts', 'test/split/\tx.mjs'].entries()) {
    git(d, 'checkout', '-q', '--detach', base);
    write(path.join(d, name), 'odd\n');
    write(path.join(d, 'docs/devteam/scripts/devteam.mjs'), `${JSON.stringify(name)}\n`);
    git(d, 'add', '-A'); git(d, 'commit', '-qm', `odd name ${JSON.stringify(name)}`);
    assert.equal(scopeOf(base, git(d, 'rev-parse', 'HEAD'), `odd name ${i}`), 'tells_only=false\n', `${JSON.stringify(name)} gates`);
  }
  // only what the pull request changes counts: main moving on in apps/ after it branched doesn't make it gate
  git(d, 'checkout', '-q', '--detach', base);
  const pr = commit(d, 'docs/devteam/scripts/devteam.mjs', 'the pull request');
  git(d, 'checkout', '-q', '--detach', base);
  const mainNow = commit(d, 'apps/later.ts', 'main, later');
  assert.equal(scopeOf(mainNow, pr, 'main moved on'), 'tells_only=true\n', 'main\'s own later changes are not the pull request\'s');
  for (const [what, extra] of [['a schedule', { EVENT: 'schedule', BASE: '', SHA: base }], ['an unreadable base', { EVENT: 'pull_request', BASE: '0'.repeat(40), SHA: base }]]) {
    const out = path.join(d, `out-${what}`);
    write(out, '');
    const r = runStep(d, scope, { ...extra, GITHUB_OUTPUT: out });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(cliRead(fs.readFileSync, fs, out, 'utf8'), 'tells_only=false\n', `${what} gates`);
  }
});
