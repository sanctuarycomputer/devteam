import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write } from './lib/kit.mjs';
import { SUP, closeWindow, git, markReal, ticketJson, tmux } from './lib/kit-1205-session-start-from-origin.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('home: a new ticket\'s worktree starts from origin, not from local refs (part 7 of 11: X1 to X8)', async (t) => {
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
    // a git on PATH that refuses every call whose words match, doing nothing
    const refusing = (name, words) => before(name, words, () => `{ echo 'error: refused by the test' >&2; exit 4; }`).env;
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
    // the command the words name, run as they give it
    const cleared = (err, tag) => {
      const cmd = / \((git -C .* worktree unlock .*)\), then start it again/.exec(err)?.[1];
      assert.ok(cmd, `${tag}: a command is named: ${err}`);
      execFileSync('sh', ['-c', cmd], { stdio: 'pipe' });
    };
    // what a retry over a worktree left behind must do: refuse, naming it; once it is gone, start whole
    const refusedThenWhole = (id, tag, main, commit) => {
      const r = run(old, ['worker', id, '--resume'], SUP);
      assert.notEqual(r.status, 0, `${tag}: the retry is refused: ${r.out}`);
      assert.match(r.err, new RegExp(`${id}'s start isn't finished, so nothing was started: the worktree ${wt(id)} is there, at ${commit.slice(0, 8)}`), `${tag}: the state named`);
      cleared(r.err, tag);
      ok(old, ['worker', id, '--resume'], SUP);
      assert.equal(git(['rev-parse', 'HEAD'], wt(id)), main, `${tag}: then at origin's main`);
      assert.equal(git(['status', '--porcelain'], wt(id)), '', `${tag}: then clean`);
    };
    await t.test('X1: a failing post-checkout hook on a branch behind origin: the worktree and its commit named, and no retry starts there', tmux, () => {
      const { at, main } = behind('ch-74-e', 'X1');
      const hook = path.join(old, '.git/hooks/post-checkout');
      write(hook, '#!/bin/sh\nexit 1\n');
      fs.chmodSync(hook, 0o755);
      let r;
      try { r = run(old, ['worker', 'ch-74-e', '--resume'], SUP); } finally { fs.rmSync(hook); }
      assert.notEqual(r.status, 0, `X1: refused: ${r.out}`);
      assert.ok(r.err.includes(`nothing was started, but the worktree ${wt('ch-74-e')} is there, at ${at.slice(0, 8)}`), `X1: named: ${r.err}`);
      assert.match(r.err, /a post-checkout hook may have failed: mend it first/, 'X1: the hook');
      refusedThenWhole('ch-74-e', 'X1', main, at);
    });
    await t.test('X2: an undo that can\'t remove the worktree names it, and leaves the branch on its files', tmux, () => {
      const { main } = behind('ch-75-f', 'X2');
      const r = run(old, ['worker', 'ch-75-f', '--resume'], before('git-no-undo', `*' read-tree '*|*' worktree remove '*`, (g) => `{ case " $* " in *' read-tree '*) '${g}' "$@" ;; esac; echo 'error: refused by the test' >&2; exit 4; }`).env);
      assert.notEqual(r.status, 0, `X2: refused: ${r.out}`);
      assert.equal(git(['status', '--porcelain'], wt('ch-75-f')), '', 'X2: no reversions staged');
      assert.ok(r.err.includes(`the undo couldn't remove it all, and ticket/ch-75-f stays at ${main.slice(0, 8)}: the worktree ${wt('ch-75-f')} is there, at ${main.slice(0, 8)}`), `X2: named: ${r.err}`);
      refusedThenWhole('ch-75-f', 'X2', main, main);
    });
    await t.test('X3: an empty folder an undo left: no retry starts there', tmux, () => {
      const { main } = behind('ch-76-g', 'X3');
      const r = run(old, ['worker', 'ch-76-g', '--resume'], before('git-half-undo', `*' read-tree '*|*' worktree remove '*`, (g) => `{ case " $* " in *' worktree remove '*) '${g}' "$@"; mkdir -p '${wt('ch-76-g')}' ;; esac; echo 'error: refused by the test' >&2; exit 4; }`).env);
      assert.notEqual(r.status, 0, `X3: refused: ${r.out}`);
      const again = run(old, ['worker', 'ch-76-g', '--resume'], SUP);
      assert.notEqual(again.status, 0, `X3: the retry is refused: ${again.out}`);
      assert.ok(again.err.includes(`${wt('ch-76-g')} is no worktree git knows`), `X3: named: ${again.err}`);
      assert.ok(r.err.includes(`and ticket/ch-76-g stays at ${main.slice(0, 8)}: ${wt('ch-76-g')} is no worktree`), `X3: the first words: ${r.err}`);
    });
    for (const [tag, id, words, moved] of [['X4', 'ch-77-h', `*' update-ref --no-deref refs/heads/ticket/ch-77-h '*`, false], ['X5', 'ch-78-i', `*' read-tree '*`, true]]) {
      await t.test(`${tag}: a launch killed ${moved ? 'between the move and the fill' : 'between the add and the move'} is found by the retry`, tmux, () => {
        const { at, main } = behind(id, tag);
        run(old, ['worker', id, '--resume'], before(`git-kills-${tag}`, words, () => '{ kill -9 $PPID; exit 9; }').env);
        assert.ok(fs.existsSync(wt(id)), `${tag}: its worktree is there`);
        refusedThenWhole(id, tag, main, moved ? main : at);
      });
    }
    await t.test('X6: a second launch while the first is filling its worktree is refused, and the first starts', tmux, () => {
      const { main } = behind('ch-79-j', 'X6');
      const other = path.join(F.base, 'other-X6.sh');
      const b = before('git-second-X6', `*' read-tree '*`, () => `sh '${other}'`);
      write(other, `cd '${old}' && PATH='${process.env.PATH}' '${process.execPath}' docs/devteam/scripts/devteam.mjs worker ch-79-j --resume >'${other}.out' 2>&1\necho "exit $?" >>'${other}.out'\n`);
      const r = run(old, ['worker', 'ch-79-j', '--resume'], b.env);
      const said = cliRead(fs.readFileSync, fs, `${other}.out`, 'utf8');
      assert.match(said, /ch-79-j's start isn't finished, so nothing was started/, `X6: ${said}`);
      assert.equal(r.status, 0, `X6: the first starts: ${r.err}`);
      assert.equal(git(['rev-parse', 'HEAD'], wt('ch-79-j')), main, 'X6: at origin\'s main');
    });
    await t.test('X7: a started worktree is unlocked; one locked with another reason still resumes', tmux, () => {
      ticket('ch-80-k');
      closeWindow(F, ok(old, ['worker', 'ch-80-k'], SUP));
      assert.ok(!fs.existsSync(path.join(old, '.git/worktrees/ch-80-k/locked')), 'X7: unlocked');
      git(['worktree', 'lock', '--reason', 'mine', wt('ch-80-k')], old);
      const r = run(old, ['worker', 'ch-80-k', '--resume'], SUP);
      assert.equal(r.status, 0, `X7: resumed: ${r.err}`);
    });
    await t.test('X8: a worktree that can\'t be unlocked is undone', tmux, () => {
      ticket('ch-81-l');
      const r = run(old, ['worker', 'ch-81-l'], refusing('git-no-unlock', `*' worktree unlock '*`));
      assert.notEqual(r.status, 0, `X8: refused: ${r.out}`);
      assert.ok(!fs.existsSync(wt('ch-81-l')), 'X8: no worktree');
    });
  } finally { F.done(); }
});

test('home: a new ticket\'s worktree starts from origin, not from local refs (part 8 of 11: X9 to X27)', async (t) => {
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
    // the command the words name, run as they give it
    const cleared = (err, tag) => {
      const cmd = / \((git -C .* worktree unlock .*)\), then start it again/.exec(err)?.[1];
      assert.ok(cmd, `${tag}: a command is named: ${err}`);
      execFileSync('sh', ['-c', cmd], { stdio: 'pipe' });
    };
    await t.test('X9: an add that fails on a worktree another start has finished never says to remove it', tmux, () => {
      behind('ch-88-s', 'X9');
      const other = path.join(F.base, 'other-X9.sh');
      const b = before('git-second-X9', `*' worktree add '*`, () => `sh '${other}'`);
      write(other, `cd '${old}' && PATH='${process.env.PATH}' '${process.execPath}' docs/devteam/scripts/devteam.mjs worker ch-88-s --resume >/dev/null 2>&1\n`);
      const r = run(old, ['worker', 'ch-88-s', '--resume'], b.env);
      assert.notEqual(r.status, 0, `X9: refused: ${r.out}`);
      assert.doesNotMatch(r.err, /worktree (remove|unlock|prune)/, 'X9: nothing to remove');
      assert.ok(r.err.includes(`${wt('ch-88-s')} is there, made by another start`), `X9: named: ${r.err}`);
    });
    await t.test('X10: a killed start whose folder is gone is refused with a command that clears it', tmux, () => {
      const { main } = behind('ch-89-t', 'X10');
      run(old, ['worker', 'ch-89-t', '--resume'], before('git-kills-X10', `*' read-tree '*`, () => '{ kill -9 $PPID; exit 9; }').env);
      fs.rmSync(wt('ch-89-t'), { recursive: true });
      const r = run(old, ['worker', 'ch-89-t', '--resume'], SUP);
      assert.notEqual(r.status, 0, `X10: refused: ${r.out}`);
      assert.ok(r.err.includes(`git still holds a worktree for ${wt('ch-89-t')}, whose folder is gone`), `X10: named: ${r.err}`);
      cleared(r.err, 'X10');
      ok(old, ['worker', 'ch-89-t', '--resume'], SUP);
      assert.equal(git(['rev-parse', 'HEAD'], wt('ch-89-t')), main, 'X10: then at origin\'s main');
    });
    await t.test('X15: a worktree another start adds just after the look is not resumed', tmux, () => {
      behind('ch-95-z', 'X15');
      const b = before('git-adds-after-look', `*' worktree list --porcelain '*`, (g) => `{ '${g}' "$@"; '${g}' -C '${old}' worktree add --quiet --lock --reason 'devteam: a start of ch-95-z is making this worktree' '${wt('ch-95-z')}' ticket/ch-95-z >/dev/null 2>&1; echo done > "$0.added"; exit 0; }`);
      const r = run(old, ['worker', 'ch-95-z', '--resume'], b.env);
      assert.ok(fs.existsSync(path.join(F.base, 'git-adds-after-look/git.added')), 'X15: it was added');
      assert.notEqual(r.status, 0, `X15: refused: ${r.out}`);
      assert.match(r.err, /is there, at [0-9a-f]{8}: if no other start is making it/, 'X15: named');
    });
    await t.test('X16: a start whose worktree something unlocked meanwhile leaves it', tmux, () => {
      ticket('ch-96-a');
      const b = before('git-unlocks', `*' symbolic-ref HEAD '*`, (g) => `'${g}' -C '${old}' worktree unlock '${wt('ch-96-a')}'`);
      const r = run(old, ['worker', 'ch-96-a'], b.env);
      assert.ok(fs.existsSync(b.said), 'X16: it was unlocked');
      assert.notEqual(r.status, 0, `X16: refused: ${r.out}`);
      assert.ok(fs.existsSync(wt('ch-96-a')), 'X16: the worktree stays');
      assert.match(r.err, /something else unlocked .*ch-96-a while it was made, so the undo left it/, `X16: says so: ${r.err}`);
    });
    // while start A fills id's worktree, sh runs (as another start, a person or a hook would), then A's fill fails
    const underTheFill = (id, tag, sh) => {
      const other = path.join(F.base, `other-${tag}.sh`);
      write(other, `cd '${old}' || exit 2\n${sh}\n`);
      return run(old, ['worker', id, '--resume'], before(`git-under-${tag}`, `*' read-tree '*`, () => `{ sh '${other}' >'${other}.out' 2>&1; echo 'error: refused by the test' >&2; exit 4; }`).env);
    };
    await t.test('X17: a worktree another start adds into a folder that was there, after the look, is not resumed', tmux, () => {
      behind('ch-63-h', 'X17');
      fs.mkdirSync(wt('ch-63-h'), { recursive: true });
      const b = before('git-adds-into-folder', `*' worktree list --porcelain '*`, (g) => `{ '${g}' "$@"; '${g}' -C '${old}' worktree add --quiet --lock --reason 'devteam: a start of ch-63-h is making this worktree' '${wt('ch-63-h')}' ticket/ch-63-h >/dev/null 2>&1; echo done > "$0.added"; exit 0; }`);
      const r = run(old, ['worker', 'ch-63-h', '--resume'], b.env);
      assert.ok(fs.existsSync(path.join(F.base, 'git-adds-into-folder/git.added')), 'X17: it was added');
      assert.notEqual(r.status, 0, `X17: refused: ${r.out}`);
      assert.match(r.err, /ch-63-h's start isn't finished, so nothing was started/, `X17: named: ${r.err}`);
    });
    await t.test('X25: a folder whose worktree git is making (its record locked by a start, no gitdir yet) is not resumed', tmux, () => {
      behind('ch-62-z', 'X25');
      fs.mkdirSync(wt('ch-62-z'), { recursive: true });
      const rec = path.join(old, '.git/worktrees/ch-62-z');
      write(path.join(rec, 'locked'), 'devteam: a start of ch-62-z is making this worktree (other)');
      let r;
      try { r = run(old, ['worker', 'ch-62-z', '--resume'], SUP); } finally { fs.rmSync(rec, { recursive: true }); }
      assert.notEqual(r.status, 0, `X25: refused: ${r.out}`);
      assert.ok(r.err.includes(`git is making a worktree for ${wt('ch-62-z')} (its record ${rec} has no gitdir yet)`), `X25: named: ${r.err}`);
    });
    await t.test('X26: the look again reads git\'s records before its list, so an add landing between them is seen', tmux, () => {
      behind('ch-61-y', 'X26');
      fs.mkdirSync(wt('ch-61-y'), { recursive: true });
      // the first look's list arms it; the next record read (the look again's) has the add land just before it
      const bin = path.join(F.base, 'git-adds-between');
      const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
      write(path.join(bin, 'git'), `#!/bin/sh\ncase " $* " in\n*' worktree list --porcelain '*) [ -e '${bin}/armed' ] || echo armed > '${bin}/armed' ;;\n*' --git-common-dir '*) if [ -e '${bin}/armed' ] && [ ! -e '${bin}/added' ]; then echo added > '${bin}/added'; '${realGit}' -C '${old}' worktree add --quiet --lock --reason 'devteam: a start of ch-61-y is making this worktree (other)' '${wt('ch-61-y')}' ticket/ch-61-y >/dev/null 2>&1; fi ;;\nesac\nexec '${realGit}' "$@"\n`);
      fs.chmodSync(path.join(bin, 'git'), 0o755);
      const r = run(old, ['worker', 'ch-61-y', '--resume'], { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` });
      assert.ok(fs.existsSync(path.join(bin, 'added')), 'X26: it was added');
      assert.notEqual(r.status, 0, `X26: refused, not resumed: ${r.out}`);
      assert.match(r.err, /ch-61-y's start isn't finished, so nothing was started: the worktree .* is there, at [0-9a-f]{8}: if no other start is making it/, `X26: named: ${r.err}`);
    });
    await t.test('X27: a retry over a worktree whose branch was moved and whose files weren\'t (its lock replaced during the fill, which failed) is refused', tmux, () => {
      const { at, main } = behind('ch-60-x', 'X27');
      const r = underTheFill('ch-60-x', 'X27', `git worktree unlock '${wt('ch-60-x')}' && git worktree lock --reason person '${wt('ch-60-x')}'`);
      assert.notEqual(r.status, 0, `X27: A refused: ${r.out}`);
      assert.equal(git(['rev-parse', 'HEAD'], wt('ch-60-x')), main, 'X27: HEAD at the moved branch');
      assert.notEqual(git(['status', '--porcelain'], wt('ch-60-x')), '', 'X27: its files are the older commit\'s');
      const again = run(old, ['worker', 'ch-60-x', '--resume'], SUP);
      assert.notEqual(again.status, 0, `X27: the retry is refused, not resumed with reversions staged: ${again.out}`);
      assert.ok(again.err.includes(`the worktree ${wt('ch-60-x')} is at ${main.slice(0, 8)}, but a start was moving its branch from ${at.slice(0, 8)} to ${main.slice(0, 8)} and may not have checked out its files`), `X27: named: ${again.err}`);

      const mark = / and remove '([^']+)', then start it again/.exec(again.err)?.[1];
      assert.ok(mark && fs.existsSync(mark), `X27: the mark is named: ${again.err}`);
      git(['reset', '-q', '--hard'], wt('ch-60-x'));
      fs.rmSync(mark);
      const third = run(old, ['worker', 'ch-60-x', '--resume'], SUP);
      assert.equal(third.status, 0, `X27: then it resumes: ${third.err}`);
    });
  } finally { F.done(); }
});
