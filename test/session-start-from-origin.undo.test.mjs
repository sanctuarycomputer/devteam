import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write } from './lib/kit.mjs';
import { SUP, closeWindow, git, markReal, ticketJson, tmux } from './lib/kit-1205-session-start-from-origin.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('home: a new ticket\'s worktree starts from origin, not from local refs (part 9 of 11: X28 to X34)', async (t) => {
  const F = fleetFixture('start-from-origin');
  const { old, ok, run } = F;
  const wt = (id) => path.join(old, '.worktrees', id);
  const ticket = (id) => ok(old, ['ticket', 'add', id, '--json', ticketJson(id)], SUP);
  try {
    const real = markReal(old, 'main');
    // a git on PATH that runs sh first (once) on the first call whose words match, then the real git
    const before = (name, words, sh) => {
      const bin = path.join(F.base, name);
      const said = path.join(F.base, `${name}.txt`);
      const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
      write(path.join(bin, 'git'), `#!/bin/sh\ncase " $* " in ${words}) [ -e '${said}' ] || { ${sh(realGit)} && echo done > '${said}'; } ;; esac\nexec '${realGit}' "$@"\n`);
      fs.chmodSync(path.join(bin, 'git'), 0o755);
      return { said, env: { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` } };
    };
    // a ticket whose worktree is gone and whose branch is behind origin's main, where marker.txt says tag
    const behind = (id, tag) => {
      ticket(id);
      closeWindow(F, ok(old, ['worker', id], SUP));
      ok(wt(id), ['phase', 'build'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
      ok(old, ['worker', id, '--remove', '--force'], SUP);
      write(path.join(old, 'marker.txt'), `main for ${tag}\n`);
      git(['commit', '-qam', `main for ${tag}`], old);
      git(['push', '-q', 'origin', 'main'], old);
      return { at: git(['rev-parse', `refs/heads/ticket/${id}`], old), main: git(['rev-parse', 'HEAD'], old) };
    };
    const otherStart = (id, tag) => `PATH='${process.env.PATH}' '${process.execPath}' docs/devteam/scripts/devteam.mjs worker ${id} --resume >'${F.base}/start-${tag}.out' 2>&1 || exit 3`;
    await t.test('X28: a start that moves its branch and fills its files leaves no mark, and resumes later', tmux, () => {
      const { main } = behind('ch-59-w', 'X28');
      closeWindow(F, ok(old, ['worker', 'ch-59-w', '--resume'], SUP));
      assert.equal(git(['rev-parse', 'HEAD'], wt('ch-59-w')), main, 'X28: at origin\'s main');
      assert.ok(!fs.existsSync(path.join(old, '.git/worktrees/ch-59-w/devteam-start-filling')), 'X28: no mark left');
      const r = run(old, ['worker', 'ch-59-w', '--resume'], SUP);
      assert.equal(r.status, 0, `X28: resumed: ${r.err}`);
    });
    await t.test('X29: a lock taken off before the mark is there, another start resuming meanwhile: the branch isn\'t moved under it', tmux, () => {
      const { at } = behind('ch-58-v', 'X29');
      // just before the start marks its worktree, something unlocks it and another start resumes there; then the fill would fail
      const bin = path.join(F.base, 'git-unlocks-before-mark');
      const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
      write(path.join(bin, 'git'), `#!/bin/sh\ncase " $* " in\n*' --absolute-git-dir '*) if [ ! -e '${bin}/said' ]; then echo done > '${bin}/said'; '${realGit}' -C '${old}' worktree unlock '${wt('ch-58-v')}' && (cd '${old}' && ${otherStart('ch-58-v', 'X29')}); fi ;;\n*' read-tree '*) echo 'error: refused by the test' >&2; exit 4 ;;\nesac\nexec '${realGit}' "$@"\n`);
      fs.chmodSync(path.join(bin, 'git'), 0o755);
      const r = run(old, ['worker', 'ch-58-v', '--resume'], { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` });
      assert.ok(fs.existsSync(path.join(bin, 'said')), 'X29: it was unlocked');
      assert.match(cliRead(fs.readFileSync, fs, path.join(F.base, 'start-X29.out'), 'utf8'), /resumed worker ch-58-v/, 'X29: the other start resumed there');
      assert.notEqual(r.status, 0, `X29: the first refused: ${r.out}`);
      assert.equal(git(['diff', '--cached', '--name-only'], wt('ch-58-v')), '', 'X29: no reversions staged under the other start');
      assert.equal(git(['rev-parse', 'HEAD'], wt('ch-58-v')), at, 'X29: the branch where it was');
      assert.ok(!fs.existsSync(path.join(old, '.git/worktrees/ch-58-v/devteam-start-filling')), 'X29: no mark left');
    });
    await t.test('X30: a mark put on the worktree just before the look again is seen there, and the start refused as a retry is', tmux, () => {
      ticket('ch-57-u');
      closeWindow(F, ok(old, ['worker', 'ch-57-u'], SUP));
      const head = git(['rev-parse', 'HEAD'], wt('ch-57-u'));
      const mark = path.join(old, '.git/worktrees/ch-57-u/devteam-start-filling');
      // the first look's list arms it; the look again's record read has the mark written just before it
      const bin = path.join(F.base, 'git-marks-between');
      const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
      write(path.join(bin, 'git'), `#!/bin/sh\ncase " $* " in\n*' worktree list --porcelain '*) [ -e '${bin}/armed' ] || echo armed > '${bin}/armed' ;;\n*' --git-common-dir '*) if [ -e '${bin}/armed' ] && [ ! -e '${bin}/marked' ]; then echo marked > '${bin}/marked'; echo '${git(['rev-parse', `${head}~1`], old)} ${head}' > '${mark}'; fi ;;\nesac\nexec '${realGit}' "$@"\n`);
      fs.chmodSync(path.join(bin, 'git'), 0o755);
      const r = run(old, ['worker', 'ch-57-u', '--resume'], { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` });
      assert.ok(fs.existsSync(path.join(bin, 'marked')), 'X30: it was marked');
      assert.notEqual(r.status, 0, `X30: refused, not resumed: ${r.out}`);
      assert.ok(r.err.includes(`ch-57-u's start isn't finished, so nothing was started: the worktree ${wt('ch-57-u')} is at ${head.slice(0, 8)}`), `X30: named as a retry names it: ${r.err}`);
      assert.ok(r.err.includes(`remove '${mark}', then start it again`), `X30: the mark named: ${r.err}`);
      fs.rmSync(mark);
    });
    await t.test('X31: a branch move that fails while the lock changes keeps the mark, so a retry is refused', tmux, () => {
      const { at, main } = behind('ch-56-t', 'X31');
      // just before the start moves its branch, something else moves it (to origin's main) and replaces its lock
      const b = before('git-moves-first', `*' update-ref --no-deref refs/heads/ticket/ch-56-t '*`, (g) => `{ '${g}' -C '${old}' update-ref refs/heads/ticket/ch-56-t '${main}' && '${g}' -C '${old}' worktree unlock '${wt('ch-56-t')}' && '${g}' -C '${old}' worktree lock --reason person '${wt('ch-56-t')}'; }`);
      const r = run(old, ['worker', 'ch-56-t', '--resume'], b.env);
      assert.ok(fs.existsSync(b.said), 'X31: it was moved first');
      assert.notEqual(r.status, 0, `X31: A refused: ${r.out}`);
      assert.equal(git(['rev-parse', 'HEAD'], wt('ch-56-t')), main, 'X31: HEAD where the other moved the branch');
      assert.notEqual(git(['status', '--porcelain'], wt('ch-56-t')), '', 'X31: its files are the older commit\'s');
      const again = run(old, ['worker', 'ch-56-t', '--resume'], SUP);
      assert.notEqual(again.status, 0, `X31: the retry is refused, not resumed with reversions staged: ${again.out}`);
      assert.ok(again.err.includes(`the worktree ${wt('ch-56-t')} is at ${main.slice(0, 8)}, but a start was moving its branch from ${at.slice(0, 8)} to ${main.slice(0, 8)} and may not have checked out its files`), `X31: named: ${again.err}`);
      const mark = / and remove '([^']+)', then start it again/.exec(again.err)?.[1];
      assert.ok(mark && fs.existsSync(mark), `X31: the mark is named: ${again.err}`);
      git(['reset', '-q', '--hard'], wt('ch-56-t'));
      fs.rmSync(mark);
      const third = run(old, ['worker', 'ch-56-t', '--resume'], SUP);
      assert.equal(third.status, 0, `X31: then it resumes: ${third.err}`);
    });
    await t.test('X33: a branch move that fails with the lock still the start\'s: the worktree and its mark go, and a retry starts whole', tmux, () => {
      const { main } = behind('ch-54-r', 'X33');
      // just before the start moves its branch, something else moves it to origin's main; the lock stays the start's
      const b = before('git-moves-first-X33', `*' update-ref --no-deref refs/heads/ticket/ch-54-r '*`, (g) => `'${g}' -C '${old}' update-ref refs/heads/ticket/ch-54-r '${main}'`);
      const r = run(old, ['worker', 'ch-54-r', '--resume'], b.env);
      assert.ok(fs.existsSync(b.said), 'X33: it was moved first');
      assert.notEqual(r.status, 0, `X33: refused: ${r.out}`);
      assert.match(r.err, /could not move ticket\/ch-54-r to [0-9a-f]{8}: something moved it while it was checked out, so nothing was started; try again/, `X33: says so: ${r.err}`);
      assert.ok(!fs.existsSync(wt('ch-54-r')), 'X33: the worktree is removed');
      assert.ok(!fs.existsSync(path.join(old, '.git/worktrees/ch-54-r')), 'X33: its git folder, and the mark in it, are gone');
      closeWindow(F, ok(old, ['worker', 'ch-54-r', '--resume'], SUP));
      assert.equal(git(['rev-parse', 'HEAD'], wt('ch-54-r')), main, 'X33: the retry starts at origin\'s main');
      assert.equal(git(['status', '--porcelain'], wt('ch-54-r')), '', 'X33: and clean');
    });
    await t.test('X34: a branch move that fails with the branch left where it was and the lock replaced: a retry says the files may not be checked out', tmux, () => {
      const { at, main } = behind('ch-24-x', 'X34');
      // just before the start moves its branch, git's lock on the branch is held (so the move fails and the
      // branch stays at its own commit) and the worktree's lock is replaced (so the undo leaves it, with the mark)
      const held = path.join(old, '.git/refs/heads/ticket/ch-24-x.lock');
      const b = before('git-holds-branch-X34', `*' update-ref --no-deref refs/heads/ticket/ch-24-x '*`, (g) => `{ echo held > '${held}' && '${g}' -C '${old}' worktree unlock '${wt('ch-24-x')}' && '${g}' -C '${old}' worktree lock --reason person '${wt('ch-24-x')}'; }`);
      let r;
      try { r = run(old, ['worker', 'ch-24-x', '--resume'], b.env); } finally { fs.rmSync(held, { force: true }); }
      assert.ok(fs.existsSync(b.said), 'X34: the branch was held');
      assert.notEqual(r.status, 0, `X34: A refused: ${r.out}`);
      assert.ok(r.err.includes(`could not move ticket/ch-24-x to ${main.slice(0, 8)}: something moved it while it was checked out, so nothing was started; something else locked ${wt('ch-24-x')} while it was made, so the undo left it, and ticket/ch-24-x at ${at.slice(0, 8)}`), `X34: A says the move failed and the worktree was left: ${r.err}`);
      assert.equal(git(['rev-parse', 'refs/heads/ticket/ch-24-x'], old), at, 'X34: the branch where it was');
      assert.equal(git(['rev-parse', 'HEAD'], wt('ch-24-x')), at, 'X34: HEAD where it was');
      assert.equal(git(['status', '--porcelain', '--untracked-files=no'], wt('ch-24-x')), '', 'X34: its files are its own commit\'s, so git sees no change');
      const again = run(old, ['worker', 'ch-24-x', '--resume'], SUP);
      assert.notEqual(again.status, 0, `X34: the retry is refused: ${again.out}`);
      assert.ok(again.err.includes(`the worktree ${wt('ch-24-x')} is at ${at.slice(0, 8)}, but a start was moving its branch from ${at.slice(0, 8)} to ${main.slice(0, 8)} and may not have checked out its files`), `X34: named as a move that may not have checked out: ${again.err}`);
      assert.doesNotMatch(again.err, /its files are in place/, 'X34: not that its files are in place');
    });
  } finally { F.done(); }
});

test('home: a new ticket\'s worktree starts from origin, not from local refs (part 10 of 11: X32 to X24)', async (t) => {
  const F = fleetFixture('start-from-origin');
  const { old, ok, run } = F;
  const wt = (id) => path.join(old, '.worktrees', id);
  const ticket = (id) => ok(old, ['ticket', 'add', id, '--json', ticketJson(id)], SUP);
  try {
    const real = markReal(old, 'main');
    // a git on PATH that runs sh first (once) on the first call whose words match, then the real git
    const before = (name, words, sh) => {
      const bin = path.join(F.base, name);
      const said = path.join(F.base, `${name}.txt`);
      const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
      write(path.join(bin, 'git'), `#!/bin/sh\ncase " $* " in ${words}) [ -e '${said}' ] || { ${sh(realGit)} && echo done > '${said}'; } ;; esac\nexec '${realGit}' "$@"\n`);
      fs.chmodSync(path.join(bin, 'git'), 0o755);
      return { said, env: { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` } };
    };
    // a ticket whose worktree is gone and whose branch is behind origin's main, where marker.txt says tag
    const behind = (id, tag) => {
      ticket(id);
      closeWindow(F, ok(old, ['worker', id], SUP));
      ok(wt(id), ['phase', 'build'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
      ok(old, ['worker', id, '--remove', '--force'], SUP);
      write(path.join(old, 'marker.txt'), `main for ${tag}\n`);
      git(['commit', '-qam', `main for ${tag}`], old);
      git(['push', '-q', 'origin', 'main'], old);
      return { at: git(['rev-parse', `refs/heads/ticket/${id}`], old), main: git(['rev-parse', 'HEAD'], old) };
    };
    // a post-checkout hook in home for the length of fn, sh its body
    const withHook = (sh, fn) => {
      const hook = path.join(old, '.git/hooks/post-checkout');
      write(hook, `#!/bin/sh\n${sh}\n`);
      fs.chmodSync(hook, 0o755);
      try { return fn(); } finally { fs.rmSync(hook); }
    };
    // while start A fills id's worktree, sh runs (as another start, a person or a hook would), then A's fill fails
    const underTheFill = (id, tag, sh) => {
      const other = path.join(F.base, `other-${tag}.sh`);
      write(other, `cd '${old}' || exit 2\n${sh}\n`);
      return run(old, ['worker', id, '--resume'], before(`git-under-${tag}`, `*' read-tree '*`, () => `{ sh '${other}' >'${other}.out' 2>&1; echo 'error: refused by the test' >&2; exit 4; }`).env);
    };
    const otherStart = (id, tag) => `PATH='${process.env.PATH}' '${process.execPath}' docs/devteam/scripts/devteam.mjs worker ${id} --resume >'${F.base}/start-${tag}.out' 2>&1 || exit 3`;
    const kept = (id, tag, r) => {
      assert.notEqual(r.status, 0, `${tag}: A refused: ${r.out}`);
      assert.equal(cliRead(fs.readFileSync, fs, path.join(F.base, `other-${tag}.sh.out`), 'utf8'), '', `${tag}: the other ran`);
      assert.ok(fs.existsSync(path.join(wt(id), 'unsaved.txt')), `${tag}: the file stays`);
      assert.match(r.err, /while it was made, so the undo left it, and ticket\/.* at [0-9a-f]{8}: look in it before resuming it/, `${tag}: says so: ${r.err}`);
    };
    await t.test('X32: a start killed after its files landed and before its mark came off is refused in words that say the files are in place', tmux, () => {
      const { at, main } = behind('ch-55-s', 'X32');
      // killed at the read of HEAD's branch after the fill: the files are main's, the mark still there
      const bin = path.join(F.base, 'git-kills-after-fill');
      const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
      write(path.join(bin, 'git'), `#!/bin/sh\ncase " $* " in\n*' read-tree '*) echo filled > '${bin}/filled' ;;\n*' symbolic-ref HEAD '*) if [ -e '${bin}/filled' ] && [ ! -e '${bin}/killed' ]; then echo killed > '${bin}/killed'; kill -9 $PPID; exit 9; fi ;;\nesac\nexec '${realGit}' "$@"\n`);
      fs.chmodSync(path.join(bin, 'git'), 0o755);
      run(old, ['worker', 'ch-55-s', '--resume'], { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` });
      assert.ok(fs.existsSync(path.join(bin, 'killed')), 'X32: it was killed after the fill');
      assert.equal(git(['rev-parse', 'HEAD'], wt('ch-55-s')), main, 'X32: at origin\'s main');
      assert.equal(git(['status', '--porcelain'], wt('ch-55-s')), '', 'X32: its files are in place');
      // while the start's lock stands, its words come first (m-20261125-201006724-supervisor)
      const first = run(old, ['worker', 'ch-55-s', '--resume'], SUP);
      assert.notEqual(first.status, 0, `X32: the retry under the lock is refused: ${first.out}`);
      assert.ok(first.err.includes(`the worktree ${wt('ch-55-s')} is there, at ${main.slice(0, 8)}: if no other start is making it`), `X32: the lock's words first: ${first.err}`);
      assert.doesNotMatch(first.err, /its files are in place/, 'X32: not the mark\'s words while the lock stands');
      // a person takes the start's lock off by hand, and starts it again
      git(['worktree', 'unlock', wt('ch-55-s')], old);
      const again = run(old, ['worker', 'ch-55-s', '--resume'], SUP);
      assert.notEqual(again.status, 0, `X32: the retry is refused: ${again.out}`);
      assert.ok(again.err.includes(`the worktree ${wt('ch-55-s')} is at ${main.slice(0, 8)} and its files are in place, but a start that moved its branch there from ${at.slice(0, 8)} stopped before it took its mark off`), `X32: the words say the files are in place: ${again.err}`);
      assert.doesNotMatch(again.err, /could not check out its files/, 'X32: not that it could not check them out');
    });
    await t.test('X18: a lock a post-checkout hook put on the worktree in place of the start\'s stays', tmux, () => {
      ticket('ch-64-i');
      const r = withHook('git worktree unlock "$(pwd)" && git worktree lock --reason mine "$(pwd)"', () => run(old, ['worker', 'ch-64-i'], SUP));
      assert.equal(r.status, 0, `X18: started: ${r.err}`);
      assert.equal(cliRead(fs.readFileSync, fs, path.join(old, '.git/worktrees/ch-64-i/locked'), 'utf8').trim(), 'mine', 'X18: the hook\'s lock stays');
    });
    await t.test('X19: a post-checkout hook that unlocks the worktree and fails: the words don\'t say to resume it', tmux, () => {
      const { at } = behind('ch-65-j', 'X19');
      const r = withHook('git worktree unlock "$(pwd)"; exit 1', () => run(old, ['worker', 'ch-65-j', '--resume'], SUP));
      assert.notEqual(r.status, 0, `X19: refused: ${r.out}`);
      assert.ok(r.err.includes(`${wt('ch-65-j')} is there, made by another start or left by this one (a post-checkout hook that unlocked it), at ${at.slice(0, 8)}: look at its commit before resuming it`), `X19: ${r.err}`);
    });
    await t.test('X20: a post-checkout hook that locks the worktree itself is named', tmux, () => {
      ticket('ch-66-k');
      const r = withHook('git worktree lock --reason hook "$(pwd)"', () => run(old, ['worker', 'ch-66-k'], SUP));
      assert.notEqual(r.status, 0, `X20: refused: ${r.out}`);
      assert.match(r.err, /a post-checkout hook may not lock the worktree while a start makes it/, `X20: ${r.err}`);
    });
    await t.test('X21: an undo leaves a worktree whose lock a hook replaced, with its files', tmux, () => {
      const { at } = behind('ch-67-l', 'X21');
      const r = withHook('git worktree unlock "$(pwd)" && git worktree lock --reason mine "$(pwd)" && echo keep > unsaved.txt', () => run(old, ['worker', 'ch-67-l', '--resume'], SUP));
      assert.notEqual(r.status, 0, `X21: refused: ${r.out}`);
      assert.ok(fs.existsSync(path.join(wt('ch-67-l'), 'unsaved.txt')), 'X21: the file stays');
      assert.match(r.err, /while it was made, so the undo left it, and ticket\/.* at [0-9a-f]{8}: look in it before resuming it/, `X21: says so: ${r.err}`);
      assert.equal(git(['rev-parse', 'HEAD'], wt('ch-67-l')), at, 'X21: the branch where it was');
      assert.equal(cliRead(fs.readFileSync, fs, path.join(old, '.git/worktrees/ch-67-l/locked'), 'utf8').trim(), 'mine', 'X21: the hook\'s lock stays');
      assert.ok(!fs.existsSync(path.join(old, '.git/worktrees/ch-67-l/devteam-start-filling')), 'X21: no mark left, the branch never moved');
      const again = run(old, ['worker', 'ch-67-l', '--resume'], SUP);
      assert.equal(again.status, 0, `X21: the retry resumes at the old commit: ${again.err}`);
    });
    await t.test('X22: an undo leaves a worktree another start made there after the first was cleared', tmux, () => {
      behind('ch-68-m', 'X22');
      const r = underTheFill('ch-68-m', 'X22', `git worktree unlock '${wt('ch-68-m')}' && git worktree remove --force '${wt('ch-68-m')}' && ${otherStart('ch-68-m', 'X22')}; echo keep > '${wt('ch-68-m')}/unsaved.txt'`);
      kept('ch-68-m', 'X22', r);
    });
    await t.test('X23: an undo leaves a worktree something unlocked while it was filled, and another start is refused there', tmux, () => {
      behind('ch-69-n', 'X23');
      const r = underTheFill('ch-69-n', 'X23', `git worktree unlock '${wt('ch-69-n')}' && echo keep > '${wt('ch-69-n')}/unsaved.txt' && ${otherStart('ch-69-n', 'X23')}`);
      kept('ch-69-n', 'X23', r);
      assert.match(cliRead(fs.readFileSync, fs, path.join(F.base, 'start-X23.out'), 'utf8'), /ch-69-n's start isn't finished, so nothing was started: the worktree .* may not have checked out its files/, 'X23: the other start is refused');
    });
    await t.test('X24: an undo leaves a worktree another start of the same name is making', tmux, () => {
      behind('ch-97-b', 'X24');
      const r = underTheFill('ch-97-b', 'X24', `git worktree unlock '${wt('ch-97-b')}' && git worktree remove --force '${wt('ch-97-b')}' && git worktree add --quiet --lock --reason 'devteam: a start of ch-97-b is making this worktree' '${wt('ch-97-b')}' ticket/ch-97-b && echo keep > '${wt('ch-97-b')}/unsaved.txt'`);
      kept('ch-97-b', 'X24', r);
    });
  } finally { F.done(); }
});
