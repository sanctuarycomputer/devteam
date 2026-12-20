// What a command that decides or writes reads from git is as it was before metrics' batched reads, and a
// ticket's merge made while metrics runs is never raised, while one no act names is, two minutes on (kit-1815).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { gitShim, json, write } from './lib/kit.mjs';
import { readyInHome, recordsFixture, SUP } from './lib/multirepo-home-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const made = [];
after(() => { for (const F of made) F.done(); });
const preload = (js) => ({ NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(js)}` });
const metrics = (F, extra = {}, args = []) => { const r = F.runIn(F.old, ['metrics', '--json', ...args], {}, extra); assert.equal(r.status, 0, r.err); return r; };
// fn with the kit's batched reads off, and the run's read cache on only for the read-only commands, as
// before them: every command then reads git as it did
function asBefore(F, fn) {
  const dir = path.join(F.old, 'docs/devteam/scripts');
  const files = fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => f.endsWith('.mjs'));
  const kept = new Map();
  for (const [re, to] of [
    [/^(export )?const batchedReads = .*;$/m, '$1const batchedReads = () => false;'],
    // the split package sets them through setters
    [/^  if \(.*\) \{ (gitReadCache = new Map\(\); reviewMemo = new Map\(\);|setGitReadCache\(\(new Map\(\)\)\); setReviewMemo\(\(new Map\(\)\)\);) \}$/m, '  if (GIT_READ_ONLY.has(command)) { $1 }'],
  ]) {
    const hits = files.filter((f) => re.test(cliRead(fs.readFileSync, fs, f, 'utf8')));
    assert.equal(hits.length, 1, `the kit has ${re} once`);
    const [file] = hits;
    assert.equal(cliRead(fs.readFileSync, fs, file, 'utf8').split('\n').filter((l) => new RegExp(re.source).test(l)).length, 1, `${re} once`);
    if (!kept.has(file)) kept.set(file, cliRead(fs.readFileSync, fs, file, 'utf8'));
    fs.writeFileSync(file, cliRead(fs.readFileSync, fs, file, 'utf8').replace(re, to));
  }
  try { return fn(); } finally { for (const [f, src] of kept) fs.writeFileSync(f, src); }
}
// one home with a ticket ready to merge, for both tests
let one;
const home = () => { if (!one) { const F = recordsFixture('read-gate'); made.push(F); one = { F, id: 'console-01-a', T: readyInHome(F, 'console-01-a') }; } return one; };

// The ruling on kit-1815: what a command that decides or writes reads from git is as it was.
test('merge, validate, check-ticket, gate, ticket set, act and worker read git as before the batched reads', () => {
  const { F, T, id } = home();
  const { old } = F;
  F.ticket('console-02-b', { touches: ['other/**'] });
  const spy = gitShim(F);
  F.okIn(old, ['worker', 'console-02-b'], SUP);
  const commands = [
    ['merge', id, '--dry-run'], ['validate'], ['check-ticket', id, '--sha', T.code, '--title', `${id}: ${id}`],
    ['gate', 'test', '--', 'true'], ['ticket', 'set', id, '--json', '{"notes":"again"}'], ['act', '--class', 'note', '--refs', id, '--', 'looked'],
    ['worker', 'console-02-b'],
  ];
  const reads = (args) => {
    spy.reset();
    fs.rmSync(path.join(old, 'docs/devteam/run/cache/git-facts.json'), { force: true }); // each run asks afresh
    const r = F.runIn(old, args, SUP, spy.env);
    assert.equal(r.status, 0, `${args[0]}: ${r.err} ${r.out}`);
    // the same question in another run: commits, dates and process ids are this run's own
    return spy.calls().replace(/\(\d+\.[a-z0-9]+\.[0-9a-f]+\)/g, '(<start>)').replace(/\b[0-9a-f]{40}\b/g, '<sha>').replace(/\b\d{6,}\b/g, '<n>').replace(/(devteam-console-)\w{6}\b/g, '$1<tmp>');
  };
  // both launches of the worker find its branch made and its worktree gone
  const reset = (args) => { if (args[0] === 'worker') F.okIn(old, ['worker', 'console-02-b', '--remove', '--force'], SUP); };
  for (const args of commands) {
    reset(args);
    const before = asBefore(F, () => reads(args));
    reset(args);
    const now = reads(args);
    assert.ok(before.length > 0, `${args[0]} reads git`);
    assert.deepEqual(now, before, `${args.join(' ')} reads git as before`);
  }
});

// A git that, at the first call matching `when`, runs `land` and then is git. The clock the kit reads moves 4
// minutes on once the merge is there, as a loaded box's run does, past the 2 minutes a merge has for its act.
function landing(F, when, land, ahead = 0) {
  const dir = path.join(F.base, 'landing'), flag = path.join(dir, 'landed');
  fs.rmSync(dir, { recursive: true, force: true });
  const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  write(path.join(dir, 'land.sh'), land);
  write(path.join(dir, 'git'), `#!/bin/sh\ncase "$*" in ${when}) if mkdir "${flag}" 2>/dev/null; then PATH="\${PATH#*:}" sh "${dir}/land.sh" >"${dir}/out" 2>&1 && touch "${dir}/done"; fi ;; esac\nexec "${real}" "$@"\n`);
  fs.chmodSync(path.join(dir, 'git'), 0o755);
  return { env: { PATH: `${dir}${path.delimiter}${process.env.PATH}`, ...preload(`import fs from 'node:fs'; const now = Date.now; Date.now = () => now() + ${ahead * 60000} + (fs.existsSync(${JSON.stringify(flag)}) ? 240000 : 0);`) }, landed: () => assert.ok(fs.existsSync(path.join(dir, 'done')), `landed during the run: ${fs.existsSync(flag) ? cliRead(fs.readFileSync, fs, path.join(dir, 'out'), 'utf8') : 'git never asked'}`) };
}
test('merged-without-merge: a ticket whose merge and act land while metrics runs is not raised, however old the merge commit', () => {
  const { F, T, id } = home();
  const { old } = F;
  const start = Date.now();
  const at = (min) => new Date(start + min * 60000).toISOString();
  const clock = (min) => preload(`const now = Date.now; Date.now = () => now() + ${min * 60000};`);
  const raised = (extra) => json(metrics(F, extra).out).findings.filter((x) => x.kind === 'merged-without-merge' && !/a push to main/.test(x.detail)).map((x) => x.subject);
  const log = path.join(old, 'docs/devteam/run/log', `supervisor-${at(30).slice(0, 7)}.jsonl`);
  fs.mkdirSync(path.dirname(log), { recursive: true });
  const unacted = fs.existsSync(log) ? cliRead(fs.readFileSync, fs, log, 'utf8') : ''; // the ticket's own lines among them
  const row = JSON.stringify({ v: 1, id: `a-${at(30).slice(0, 10).replace(/-/g, '')}-${at(30).slice(11, 23).replace(/[:.]/g, '')}-supervisor`, type: 'act', op: 'new', at: at(30), by: 'supervisor', class: 'merge-word', what: `merged ticket/${id} at ${T.code}`, refs: [id], reversible: false });
  const land = (min, act) => `set -e\ncd "${F.console}"\ngit checkout -q trunk\ngit reset -q --hard "$1"\nGIT_COMMITTER_DATE="${at(min)}" GIT_AUTHOR_DATE="${at(min)}" git merge -q --no-ff -m "Merge pull request #1 from o/ticket/${id}" ticket/${id}\ngit push -q -f origin trunk\ngit fetch -q origin\n${act ? `printf '%s\\n' '${row}' >> "${log}"\n` : ''}`;
  const trunk = F.g(['rev-parse', 'origin/trunk'], F.console);
  // main is first read for the tickets' merges after the log: the merge and its act land just before that
  {
    const min = 20; // the merge commit dated ten minutes before it is pushed: the ticket loop's own read is after the log's
    const mid = landing(F, '"log "*"--first-parent"*', land(min, true).replace('"$1"', trunk), 30);
    assert.deepEqual(raised(mid.env), [], `merged ${30 - min} minutes before it was pushed`);
    mid.landed();
    assert.deepEqual(raised(clock(60)), [], 'nor on the next run');
  }
  // the same merge with no act: two minutes' wait, then raised
  fs.writeFileSync(log, unacted);
  execFileSync('sh', ['-c', land(30, false).replace('"$1"', trunk)], { stdio: 'ignore' });
  const look = (s) => raised(preload(`Date.now = () => ${Math.floor(Date.parse(at(30)) / 1000) * 1000 + s * 1000};`));
  assert.deepEqual(look(119), [], 'a ticket merged with no act waits two minutes');
  assert.deepEqual(look(121), [id], 'and is raised at the first look after them');
  // a commit dated years back on main's tip ends a dated walk of its line at once: the merge is asked for alone
  const merged = F.g(['rev-parse', 'origin/trunk'], F.console);
  const push = (step) => execFileSync('sh', ['-c', `set -e\ncd "${F.console}"\n${step}\ngit push -q -f origin trunk\ngit fetch -q origin\n`], { stdio: 'ignore' });
  push('GIT_COMMITTER_DATE=2020-01-01T00:00:00Z GIT_AUTHOR_DATE=2020-01-01T00:00:00Z git commit -q --allow-empty -m backdated');
  assert.deepEqual(look(121), [id], 'and with a commit dated years back on top of main');
  push(`git reset -q --hard ${merged}`);
  fs.appendFileSync(log, `${row}\n`); // named, for the test after this one
});
