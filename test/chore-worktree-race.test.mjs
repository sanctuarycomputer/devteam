// A chore start whose git worktree add meets a sibling's half-made entry (kit-857). git writes
// .git/worktrees/<name>/commondir by creating it and then filling it, and a git worktree add that
// reads the entry in between dies on the empty file. Here a git on PATH empties a sibling's commondir
// just before the first add (the rest of the start runs as ever), and the test fills it again, or not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const realGit = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HALF = /fatal: failed to read \S*worktrees\/chore-b\/commondir/;

function raceFixture(name) {
  const F = fleetFixture(name);
  const { old, g } = F;
  const wt = (s) => path.join(old, '.worktrees', `chore-${s}`);
  const entry = (s) => path.join(old, '.git', 'worktrees', `chore-${s}`);
  const at = (ref) => { try { return g(['rev-parse', '--verify', '--quiet', ref], old); } catch { return null; } };
  const config = () => { try { return g(['config', '--local', '--get-regexp', '^branch\\.'], old); } catch { return ''; } };
  g(['worktree', 'add', '-q', '-b', 'chore-b', wt('b'), 'main'], old);
  fs.writeFileSync(path.join(wt('b'), 'mine.txt'), 'the sibling\'s own work\n');
  const common = path.join(entry('b'), 'commondir');
  const whole = cliRead(fs.readFileSync, fs, common, 'utf8');
  // the sibling as it stands: its entry's files, its .git, its branch, its work
  const sibling = () => ({ files: Object.fromEntries(fs.readdirSync(entry('b')).filter((f) => f !== 'commondir' && fs.statSync(path.join(entry('b'), f)).isFile()).sort().map((f) => [f, cliRead(fs.readFileSync, fs, path.join(entry('b'), f), 'hex')])), git: cliRead(fs.readFileSync, fs, path.join(wt('b'), '.git'), 'utf8'), tip: at('refs/heads/chore-b'), mine: cliRead(fs.readFileSync, fs, path.join(wt('b'), 'mine.txt'), 'utf8') });
  const bin = fs.mkdtempSync(path.join(F.base, 'shims-'));
  const tries = path.join(bin, 'tries');
  const armed = path.join(bin, 'empty-it');
  fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\ncase " $* " in *" worktree add "*) ;; *) exec ${JSON.stringify(realGit)} "$@" ;; esac\nif [ -e ${JSON.stringify(armed)} ]; then rm ${JSON.stringify(armed)}; if [ -e ${JSON.stringify(path.join(bin, 'move-first'))} ]; then rm ${JSON.stringify(path.join(bin, 'move-first'))}; ${JSON.stringify(realGit)} branch -q -f chore-c origin/main || exit 99; fi; : > ${JSON.stringify(common)}; fi\nif [ -e ${JSON.stringify(path.join(bin, 'first.sh'))} ]; then mv ${JSON.stringify(path.join(bin, 'first.sh'))} ${JSON.stringify(path.join(bin, 'ran.sh'))}; . ${JSON.stringify(path.join(bin, 'ran.sh'))}; fi\n${JSON.stringify(realGit)} "$@"\ncode=$?\necho "$code" >> ${JSON.stringify(tries)}\nexit $code\n`, { mode: 0o755 });
  const start = (slug, extra = {}) => {
    const t0 = Date.now();
    const c = spawn(process.execPath, [path.join(old, 'docs/devteam/scripts/devteam.mjs'), 'chore', 'start', slug], { cwd: old, env: { ...F.env(SUP), PATH: `${bin}${path.delimiter}${process.env.PATH}`, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { err += d; });
    return new Promise((resolve) => c.on('close', (status) => resolve({ status, out, err, ms: Date.now() - t0 })));
  };
  // whole lines only: the file is there before its line is
  const codes = () => (fs.existsSync(tries) ? cliRead(fs.readFileSync, fs, tries, 'utf8').split('\n').slice(0, -1) : []);
  // the first add has failed over the empty commondir
  const failedOnce = async () => {
    const end = Date.now() + 60000;
    while (!codes().length) { assert.ok(Date.now() < end, 'no add was tried in 60 s'); await sleep(20); }
    assert.equal(codes()[0], '128', 'the first add met the empty commondir');
  };
  // shell run in the shim before the first add; with an exit it stands in for that add, or for each one
  const first = (sh) => fs.writeFileSync(path.join(bin, 'first.sh'), sh);
  const says = (line) => `echo ${JSON.stringify(line)} >&2; echo 128 >> ${JSON.stringify(tries)}; mv ${JSON.stringify(path.join(bin, 'ran.sh'))} ${JSON.stringify(path.join(bin, 'first.sh'))}; exit 128\n`;
  const arm = () => fs.writeFileSync(armed, '');
  const fill = () => fs.writeFileSync(common, whole);
  return { ...F, wt, entry, at, config, common, sibling, start, bin, codes, failedOnce, first, says, arm, fill };
}

test('a start that meets a sibling\'s half-made entry succeeds once the entry is whole', async () => {
  const F = raceFixture('wt-race-whole');
  try {
    const was = F.sibling();
    F.arm();
    const done = F.start('a');
    await F.failedOnce();
    await sleep(300);
    F.fill();
    const r = await done;
    assert.equal(r.status, 0, `the start outlives the half-made entry: ${r.err}`);
    assert.equal(F.g(['rev-parse', '--abbrev-ref', 'HEAD'], F.wt('a')), 'chore-a');
    assert.equal(F.at('refs/heads/chore-a'), F.at('refs/remotes/origin/main'));
    assert.deepEqual(F.sibling(), was, 'the sibling\'s worktree is as it was');
  } finally { F.done(); }
});

test('a start that meets a half-made entry made during its own add, or one that goes, succeeds', async (t) => {
  const F = raceFixture('wt-race-late');
  const aside = path.join(F.base, 'aside');
  try {
    await t.test('made after the start looked', async () => {
      fs.renameSync(F.entry('b'), aside);
      F.first(`mv ${JSON.stringify(aside)} ${JSON.stringify(F.entry('b'))}\n: > ${JSON.stringify(F.common)}\n`);
      const done = F.start('a');
      await F.failedOnce();
      await sleep(300);
      F.fill();
      const r = await done;
      assert.equal(r.status, 0, `an entry not there before the add is waited for too: ${r.err}`);
    });
    await t.test('gone while waiting', async () => {
      fs.unlinkSync(path.join(F.bin, 'tries'));
      F.arm();
      const done = F.start('d');
      await F.failedOnce();
      await sleep(300);
      fs.renameSync(F.entry('b'), aside);
      const r = await done;
      assert.equal(r.status, 0, `an entry that goes is no bar: ${r.err}`);
    });
    await t.test('gone by the time the start looks', async () => {
      fs.renameSync(aside, F.entry('b'));
      fs.unlinkSync(path.join(F.bin, 'tries'));
      F.first(`: > ${JSON.stringify(F.common)}\n${JSON.stringify(realGit)} "$@"\ncode=$?\nmv ${JSON.stringify(F.entry('b'))} ${JSON.stringify(aside)}\necho "$code" >> ${JSON.stringify(path.join(F.bin, 'tries'))}\nexit $code\n`);
      const r = await F.start('e');
      assert.deepEqual(F.codes(), ['128', '0'], 'tried again');
      assert.equal(r.status, 0, r.err);
    });
  } finally { F.done(); }
});

test('a branch another hand moves meanwhile is left where it was put', async (t) => {
  const F = raceFixture('wt-race-moved');
  const child = (of, m) => F.g(['commit-tree', F.g(['rev-parse', 'main^{tree}'], F.old), '-p', of, '-m', m], F.old);
  try {
    const open = child('main', 'open work');
    const more = child(open, 'more of it');
    await t.test('in the wait', async () => {
      F.g(['branch', 'chore-a', open], F.old);
      F.arm();
      const done = F.start('a');
      await F.failedOnce();
      await sleep(500);
      F.g(['update-ref', 'refs/heads/chore-a', more], F.old);
      F.fill();
      const r = await done;
      assert.equal(F.at('refs/heads/chore-a'), more, 'the retry leaves the moved branch');
      assert.notEqual(r.status, 0);
      assert.match(r.err, HALF, 'git\'s words');
      assert.match(r.err, /chore-a moved meanwhile/);
      assert.ok(!fs.existsSync(F.wt('a')));
    });
    await t.test('during a try', async () => {
      fs.unlinkSync(path.join(F.bin, 'tries'));
      F.fill();
      F.g(['branch', 'chore-c', open], F.old);
      F.first(`${JSON.stringify(realGit)} update-ref refs/heads/chore-c ${more}\n: > ${JSON.stringify(F.common)}\n`);
      const r = await F.start('c');
      assert.notEqual(r.status, 0);
      assert.equal(F.at('refs/heads/chore-c'), more, 'the undo leaves the moved branch');
    });
  } finally { F.done(); }
});

test('an entry left half made fails the start within the limit, named, with nothing left behind', async (t) => {
  const F = raceFixture('wt-race-stuck');
  try {
    const was = F.sibling();
    await t.test('a new branch', async () => {
      // a branch whose name goes on from this one's keeps its own config
      F.g(['config', 'branch.chore-a.b.remote', 'origin'], F.old);
      const config = F.config();
      F.arm();
      const r = await F.start('a');
      assert.notEqual(r.status, 0);
      assert.match(r.err, HALF, 'git\'s words stay');
      assert.match(r.err, /the entry chore-b .*half made after 5 s/, 'the entry and the limit are named');
      assert.ok(r.ms >= 5000 && r.ms < 20000, `gave up after ${r.ms} ms`);
      assert.equal(F.at('refs/heads/chore-a'), null, 'no branch is left');
      assert.equal(F.config(), config, 'no branch config is left');
      assert.ok(!fs.existsSync(F.wt('a')), 'no worktree is left');
      assert.ok(!fs.existsSync(F.entry('a')), 'no entry is left');
      assert.equal(cliRead(fs.readFileSync, fs, F.common, 'utf8'), '', 'the sibling\'s entry is left as it is');
      assert.deepEqual(F.sibling(), was);
    });
    await t.test('a new branch, main moving on during the wait', async () => {
      F.fill();
      fs.unlinkSync(path.join(F.bin, 'tries'));
      F.arm();
      const done = F.start('e');
      await F.failedOnce();
      F.g(['commit', '-q', '--allow-empty', '-m', 'landed meanwhile'], F.old);
      F.g(['push', '-q', 'origin', 'main'], F.old);
      const r = await done;
      assert.match(r.err, /the entry chore-b .*half made after 5 s/);
      assert.equal(F.at('refs/heads/chore-e'), null, 'no branch is left, main having moved');
      assert.doesNotMatch(F.config(), /chore-e\./, 'nor its config');
    });
    await t.test('a branch that was there', async () => {
      F.fill();
      const tip = F.g(['rev-parse', 'main'], F.old);
      F.g(['branch', 'chore-c', tip], F.old);
      F.g(['commit', '-q', '--allow-empty', '-m', 'main moved on'], F.old);
      F.g(['push', '-q', 'origin', 'main'], F.old);
      // a merged branch starts from main: the try moves it there, then meets the empty commondir
      fs.writeFileSync(path.join(F.bin, 'move-first'), '');
      F.arm();
      const r = await F.start('c');
      assert.ok(!fs.existsSync(path.join(F.bin, 'move-first')), 'the try moved the branch');
      assert.notEqual(r.status, 0);
      assert.match(r.err, /the entry chore-b .*half made after 5 s/);
      assert.equal(F.at('refs/heads/chore-c'), tip, 'the branch that was there stays where it was');
      assert.ok(!fs.existsSync(F.wt('c')) && !fs.existsSync(F.entry('c')));
    });
  } finally { F.done(); }
});

test('a worktree another start makes meanwhile is not taken', async () => {
  const F = raceFixture('wt-race-taken');
  try {
    F.arm();
    const done = F.start('a');
    await F.failedOnce();
    await sleep(500); // past the failed try, into the wait
    // another start of the same slug, whose worktree is there by the time the entry is whole
    const tip = F.at('refs/heads/main');
    fs.mkdirSync(F.wt('a'));
    fs.writeFileSync(path.join(F.wt('a'), 'theirs.txt'), 'theirs\n');
    F.fill();
    const r = await done;
    assert.notEqual(r.status, 0);
    assert.deepEqual(fs.readdirSync(F.wt('a')), ['theirs.txt']);
    assert.equal(F.at('refs/heads/chore-a'), tip, 'the branch is left to the one whose worktree is there');
  } finally { F.done(); }
});

test('a failure of any other cause is not retried and keeps git\'s words', async (t) => {
  const F = raceFixture('wt-race-other');
  try {
    await t.test('the branch is checked out elsewhere', async () => {
      const there = path.join(F.old, '.worktrees', 'elsewhere');
      F.g(['worktree', 'add', '-q', '-b', 'chore-a', there, 'main'], F.old);
      const r = await F.start('a');
      assert.equal(r.status, 1);
      assert.deepEqual(F.codes(), ['128'], 'one try');
      assert.match(r.err, /devteam: git -c core\.useReplaceRefs=false worktree add --quiet --no-track -B chore-a \S+ \S+ failed: fatal: [^\n]*elsewhere'?\s*$/, 'git\'s words, and no more');
      assert.ok(F.at('refs/heads/chore-a'));
    });
    await t.test('a hook that met the half-made entry, the worktree made', async () => {
      const hook = path.join(F.old, '.git', 'hooks', 'post-checkout');
      fs.mkdirSync(path.dirname(hook), { recursive: true });
      fs.writeFileSync(hook, '#!/bin/sh\necho "fatal: failed to read .git/worktrees/chore-b/commondir: Success" >&2\necho "the hook refused" >&2\nexit 1\n', { mode: 0o755 });
      fs.unlinkSync(path.join(F.bin, 'tries'));
      try {
        const r = await F.start('f');
        assert.equal(r.status, 1);
        assert.deepEqual(F.codes(), ['1'], 'one try over a failing hook');
        assert.match(r.err, /the hook refused\s*$/);
      } finally { fs.unlinkSync(hook); }
    });
    for (const [what, name, setup] of [['its own entry\'s commondir', 'chore-g', ''], ['an entry that never was', 'nowhere', ''], ['its own entry, numbered and left behind', 'chore-g1', 'own']]) {
      await t.test(`a failure that names ${what}`, async () => {
        fs.rmSync(path.join(F.bin, 'tries'), { force: true });
        const own = path.join(F.old, '.git', 'worktrees', name);
        F.first(`${setup && `mkdir -p ${JSON.stringify(own)}; printf '%s\\n' ${JSON.stringify(path.join(F.wt('g'), '.git'))} > ${JSON.stringify(path.join(own, 'gitdir'))}; : > ${JSON.stringify(path.join(own, 'commondir'))}\n`}${F.says(`fatal: could not write to '.git/worktrees/${name}/commondir': No space left on device`)}`);
        const r = await F.start('g');
        fs.rmSync(path.join(F.bin, 'first.sh'), { force: true });
        if (setup) fs.rmSync(own, { recursive: true });
        assert.equal(r.status, 1);
        assert.deepEqual(F.codes(), ['128'], `one try: ${what}`);
        assert.match(r.err, /No space left on device\s*$/, 'git\'s words, and no more');
      });
    }
    await t.test('a commondir that can\'t be read', { skip: process.getuid() === 0 && 'root reads everything' }, async () => {
      fs.chmodSync(F.common, 0);
      try {
        const r = await F.start('d');
        assert.equal(r.status, 1);
        assert.equal(F.codes().length, 2, 'one try more, this start\'s');
        assert.match(r.err, /chore-b\/commondir: Permission denied\s*$/);
        assert.doesNotMatch(r.err, /half made/);
      } finally { fs.chmodSync(F.common, 0o644); }
    });
  } finally { F.done(); }
});

// kit-1714: git 2.54 and later runs a worktree prune in its auto maintenance (after a fetch, say),
// and prune drops an entry that has neither locked nor gitdir at once: another add's, between its
// mkdir and its locked. That add dies on its own entry's locked file (CI, git 2.56.1:
// "fatal: could not open '.git/worktrees/chore-9-b/locked' for writing: No such file or
// directory"). The shim stands in for such a try: it moves the branch, as -B does before the
// entry is made, and fails with git's line; the entry is gone, as the prune left it.
const PRUNED = (name) => `fatal: could not open '.git/worktrees/${name}/locked' for writing: No such file or directory`;
const prunedTry = (F, branch, name, { every = false } = {}) => `${JSON.stringify(realGit)} branch -q -f ${branch} origin/main || exit 99\n${every ? F.says(PRUNED(name)) : `echo ${JSON.stringify(PRUNED(name))} >&2; echo 128 >> ${JSON.stringify(path.join(F.bin, 'tries'))}; exit 128\n`}`;

test('kit-1714: a start whose own entry was pruned before git locked it is tried again and succeeds, the sibling untouched', async () => {
  const F = raceFixture('wt-race-pruned');
  try {
    const was = F.sibling();
    F.first(prunedTry(F, 'chore-p', 'chore-p'));
    const r = await F.start('p');
    assert.equal(r.status, 0, `the start outlives its pruned entry: ${r.err}`);
    assert.deepEqual(F.codes(), ['128', '0'], 'tried again, once');
    assert.equal(F.g(['rev-parse', '--abbrev-ref', 'HEAD'], F.wt('p')), 'chore-p');
    assert.equal(F.at('refs/heads/chore-p'), F.at('refs/remotes/origin/main'));
    assert.deepEqual(F.sibling(), was, 'the sibling\'s worktree is as it was');
  } finally { F.done(); }
});

test('kit-1714: a start whose own entry, numbered by git, was pruned is tried again and succeeds', async () => {
  // git numbers a taken entry name (chore-m1 for the worktree chore-m); that entry is its own too
  const F = raceFixture('wt-race-pruned-numbered');
  try {
    F.first(prunedTry(F, 'chore-m', 'chore-m1'));
    const r = await F.start('m');
    assert.equal(r.status, 0, `the start outlives its pruned numbered entry: ${r.err}`);
    assert.deepEqual(F.codes(), ['128', '0'], 'tried again, once');
    assert.equal(F.at('refs/heads/chore-m'), F.at('refs/remotes/origin/main'));
  } finally { F.done(); }
});

test('kit-1714: a start whose own entry could not be made, the worktrees folder pruned under it, is tried again and succeeds', async () => {
  // prune removes .git/worktrees once it is empty: an add between making that folder and making its
  // entry dies on its entry's mkdir (git 2.56.1 builtin/worktree.c:501-508)
  const F = raceFixture('wt-race-pruned-dir');
  try {
    const was = F.sibling();
    const line = "fatal: could not create directory of '.git/worktrees/chore-r': No such file or directory";
    F.first(`${JSON.stringify(realGit)} branch -q -f chore-r origin/main || exit 99\necho ${JSON.stringify(line)} >&2; echo 128 >> ${JSON.stringify(path.join(F.bin, 'tries'))}; exit 128\n`);
    const r = await F.start('r');
    assert.equal(r.status, 0, `the start outlives its pruned worktrees folder: ${r.err}`);
    assert.deepEqual(F.codes(), ['128', '0'], 'tried again, once');
    assert.equal(F.at('refs/heads/chore-r'), F.at('refs/remotes/origin/main'));
    assert.deepEqual(F.sibling(), was, 'the sibling\'s worktree is as it was');
  } finally { F.done(); }
});

test('kit-1714: an own entry pruned on every try fails within the limit, named, with nothing left behind', async () => {
  const F = raceFixture('wt-race-pruned-stuck');
  try {
    const was = F.sibling();
    F.first(prunedTry(F, 'chore-p', 'chore-p', { every: true }));
    const r = await F.start('p');
    fs.rmSync(path.join(F.bin, 'first.sh'), { force: true });
    assert.notEqual(r.status, 0);
    assert.match(r.err, /could not open '\.git\/worktrees\/chore-p\/locked' for writing/, 'git\'s words stay');
    assert.match(r.err, /removed before git could lock it, for 5 s/, 'the cause and the limit are named');
    assert.ok(r.ms >= 5000 && r.ms < 20000, `gave up after ${r.ms} ms`);
    assert.ok(F.codes().length >= 2, `tried more than once (${F.codes().length})`);
    assert.equal(F.at('refs/heads/chore-p'), null, 'no branch is left');
    assert.ok(!fs.existsSync(F.wt('p')) && !fs.existsSync(F.entry('p')), 'no worktree or entry is left');
    assert.deepEqual(F.sibling(), was);
  } finally { F.done(); }
});

test('kit-1714: a locked failure of any other cause is tried once', async (t) => {
  const F = raceFixture('wt-race-pruned-other');
  try {
    await t.test('a sibling\'s locked file, the sibling there', async () => {
      fs.writeFileSync(path.join(F.entry('b'), 'locked'), 'held\n');
      F.first(`echo ${JSON.stringify("fatal: failed to read '.git/worktrees/chore-b/locked': Permission denied")} >&2; echo 128 >> ${JSON.stringify(path.join(F.bin, 'tries'))}; exit 128\n`);
      const r = await F.start('q');
      fs.rmSync(path.join(F.entry('b'), 'locked'));
      assert.equal(r.status, 1);
      assert.deepEqual(F.codes(), ['128'], 'one try');
      assert.match(r.err, /chore-b\/locked': Permission denied\s*$/, 'git\'s words, and no more');
    });
    await t.test('its own locked file, its entry still there', async () => {
      fs.rmSync(path.join(F.bin, 'tries'), { force: true });
      const own = F.entry('s');
      F.first(`mkdir -p ${JSON.stringify(own)}\necho ${JSON.stringify("fatal: could not open '.git/worktrees/chore-s/locked' for writing: Permission denied")} >&2; echo 128 >> ${JSON.stringify(path.join(F.bin, 'tries'))}; exit 128\n`);
      const r = await F.start('s');
      fs.rmSync(own, { recursive: true, force: true });
      assert.equal(r.status, 1);
      assert.deepEqual(F.codes(), ['128'], 'one try');
      assert.match(r.err, /Permission denied\s*$/, 'git\'s words, and no more');
    });
    await t.test('another entry\'s locked file, not there', async () => {
      fs.rmSync(path.join(F.bin, 'tries'), { force: true });
      F.first(`echo ${JSON.stringify(PRUNED('chore-z'))} >&2; echo 128 >> ${JSON.stringify(path.join(F.bin, 'tries'))}; exit 128\n`);
      const r = await F.start('t');
      assert.equal(r.status, 1);
      assert.deepEqual(F.codes(), ['128'], 'one try');
      assert.match(r.err, /chore-z\/locked' for writing: No such file or directory\s*$/, 'git\'s words, and no more');
    });
    await t.test('its own entry gone, its worktree there', async () => {
      fs.rmSync(path.join(F.bin, 'tries'), { force: true });
      F.first(`mkdir -p ${JSON.stringify(F.wt('u'))}\necho ${JSON.stringify(PRUNED('chore-u'))} >&2; echo 128 >> ${JSON.stringify(path.join(F.bin, 'tries'))}; exit 128\n`);
      const r = await F.start('u');
      assert.equal(r.status, 1);
      assert.deepEqual(F.codes(), ['128'], 'one try');
      assert.match(r.err, /chore-u\/locked' for writing: No such file or directory\s*$/, 'git\'s words, and no more');
    });
    await t.test('a sibling\'s locked file whose name begins with its own, not there', async () => {
      fs.rmSync(path.join(F.bin, 'tries'), { force: true });
      F.first(`echo ${JSON.stringify(PRUNED('chore-n-b'))} >&2; echo 128 >> ${JSON.stringify(path.join(F.bin, 'tries'))}; exit 128\n`);
      const r = await F.start('n');
      assert.equal(r.status, 1);
      assert.deepEqual(F.codes(), ['128'], 'one try');
      assert.match(r.err, /chore-n-b\/locked' for writing: No such file or directory\s*$/, 'git\'s words, and no more');
    });
    await t.test('its worktree folder named, not its entry', async () => {
      fs.rmSync(path.join(F.bin, 'tries'), { force: true });
      F.first(`echo ${JSON.stringify(`fatal: '${F.wt('v')}' is a missing but already registered worktree;`)} >&2; echo 128 >> ${JSON.stringify(path.join(F.bin, 'tries'))}; exit 128\n`);
      const r = await F.start('v');
      assert.equal(r.status, 1);
      assert.deepEqual(F.codes(), ['128'], 'one try');
      assert.match(r.err, /is a missing but already registered worktree;\s*$/, 'git\'s words, and no more');
    });
  } finally { F.done(); }
});

// kit-1714: two adds at once from origin's main each wrote the new branch's upstream into the shared
// .git/config, and the one that met the other's lock died ("could not lock config file .git/config:
// File exists", CI's 4i). A chore's branch is pushed by name and its upstream never read: the add
// writes none
test('kit-1714: a start whose add meets .git/config locked by another git succeeds, writing no upstream', async () => {
  const F = raceFixture('wt-race-config-lock');
  try {
    const lock = path.join(F.old, '.git', 'config.lock');
    F.first(`: > ${JSON.stringify(lock)}\n${JSON.stringify(realGit)} "$@"\nc=$?\nrm -f ${JSON.stringify(lock)}\necho "$c" >> ${JSON.stringify(path.join(F.bin, 'tries'))}\nexit "$c"\n`);
    const r = await F.start('k');
    assert.equal(r.status, 0, `the start outlives another git's config lock: ${r.err}`);
    assert.deepEqual(F.codes(), ['0'], 'one try');
    assert.equal(F.at('refs/heads/chore-k'), F.at('refs/remotes/origin/main'));
    assert.doesNotMatch(F.config(), /^branch\.chore-k\./m, 'no upstream written');
  } finally { F.done(); }
});

test('kit-1714: a start\'s fetch runs no auto maintenance, whose worktree prune would take another add\'s entry', async () => {
  const F = raceFixture('wt-race-no-maintenance');
  try {
    const trace = path.join(F.base, 'git.trace');
    const r = await F.start('m', { GIT_TRACE: trace });
    assert.equal(r.status, 0, r.err);
    const lines = cliRead(fs.readFileSync, fs, trace, 'utf8').split('\n').filter((l) => /trace: built-in: git /.test(l));
    assert.ok(lines.some((l) => / fetch /.test(l)), 'the start fetched');
    assert.deepEqual(lines.filter((l) => / maintenance /.test(l)), [], 'no maintenance ran after it');
  } finally { F.done(); }
});
