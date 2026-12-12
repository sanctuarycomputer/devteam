import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, multiFixture, write } from './lib/kit.mjs';
import { SUP, closeWindow, git, hasRef, markReal, planted, ticketJson, tmux } from './lib/kit-1205-session-start-from-origin.mjs';

test('home: a new ticket\'s worktree starts from origin, not from local refs (part 11 of 11: X13 to K11)', async (t) => {
  const F = fleetFixture('start-from-origin');
  const { old, ok, run } = F;
  const wt = (id) => path.join(old, '.worktrees', id);
  const ticket = (id) => ok(old, ['ticket', 'add', id, '--json', ticketJson(id)], SUP);
  try {
    const real = markReal(old, 'main');
    // a ticket that ran, its worktree gone and one unpushed commit on its branch
    const ranWithWork = (id) => {
      ticket(id);
      ok(old, ['worker', id], SUP);
      git(['commit', '-q', '--allow-empty', '-m', 'unpushed work'], wt(id));
      const head = git(['rev-parse', 'HEAD'], wt(id));
      // it ran: its worker logged a phase past starting (--remove closes its window, kit-1081)
      ok(wt(id), ['phase', 'build'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
      ok(old, ['worker', id, '--remove', '--force'], SUP);
      return head;
    };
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
    await t.test('X13: when git can\'t list its worktrees, a killed start is still found', tmux, () => {
      behind('ch-93-x', 'X13');
      run(old, ['worker', 'ch-93-x', '--resume'], before('git-kills-X13', `*' read-tree '*`, () => '{ kill -9 $PPID; exit 9; }').env);
      const r = run(old, ['worker', 'ch-93-x', '--resume'], refusing('git-no-list', `*' worktree list '*`));
      assert.notEqual(r.status, 0, `X13: refused: ${r.out}`);
      assert.match(r.err, /ch-93-x's start isn't finished, so nothing was started/, `X13: the state named: ${r.err}`);
    });
    await t.test('X14: a file where the worktree goes is refused in words', tmux, () => {
      ticket('ch-94-y');
      write(wt('ch-94-y'), 'x');
      try {
        const r = run(old, ['worker', 'ch-94-y'], SUP);
        assert.match(r.err, /ch-94-y is a file, where the worktree goes/, 'X14');
      } finally { fs.rmSync(wt('ch-94-y')); }
    });
    await t.test('X11: a worktree whose .git git can\'t follow is refused with repair, not a delete', tmux, () => {
      ticket('ch-90-u');
      closeWindow(F, ok(old, ['worker', 'ch-90-u'], SUP));
      write(path.join(wt('ch-90-u'), '.git'), 'gitdir: /nowhere/at/all\n');
      const r = run(old, ['worker', 'ch-90-u', '--resume'], SUP);
      assert.notEqual(r.status, 0, `X11: refused: ${r.out}`);
      assert.match(r.err, /git can't read .* as a worktree .* worktree repair /, 'X11: names repair');
    });
    await t.test('X12: the command the words name leaves a worktree that was finished since', tmux, () => {
      const { main } = behind('ch-91-v', 'X12');
      const other = path.join(F.base, 'other-X12.sh');
      const b = before('git-second-X12', `*' read-tree '*`, () => `sh '${other}'`);
      write(other, `cd '${old}' && PATH='${process.env.PATH}' '${process.execPath}' docs/devteam/scripts/devteam.mjs worker ch-91-v --resume >/dev/null 2>'${other}.err'; true\n`);
      ok(old, ['worker', 'ch-91-v', '--resume'], b.env);
      assert.throws(() => cleared(fs.readFileSync(`${other}.err`, 'utf8'), 'X12'), /is not locked/, 'X12: refused');
      assert.equal(git(['rev-parse', 'HEAD'], wt('ch-91-v')), main, 'X12: still there');
    });
    await t.test('P4: a branch named refs/remotes/origin/<branch> isn\'t read as the tracking ref', tmux, () => {
      ticket('ch-73-d');
      git(['update-ref', 'refs/heads/refs/remotes/origin/ticket/ch-73-d', planted(old, git(['rev-parse', 'origin/main'], old))], old);
      try {
        const r = run(old, ['worker', 'ch-73-d'], SUP);
        assert.equal(r.status, 0, `P4: started: ${r.err}`);
      } finally { git(['update-ref', '-d', 'refs/heads/refs/remotes/origin/ticket/ch-73-d'], old); }
    });
    await t.test('K10: a stale tracking ref\'s commits stay held when the branch that held them is moved back before the checkout', tmux, () => {
      const head = ranWithWork('ch-82-m');
      git(['update-ref', 'refs/remotes/origin/ticket/ch-82-m', head], old);
      const b = before('git-moves-back', "*' worktree add '*", (g) => `'${g}' update-ref refs/heads/ticket/ch-82-m ${head}~1`);
      const r = run(old, ['worker', 'ch-82-m', '--resume'], b.env);
      assert.ok(fs.existsSync(b.said), 'K10: it moved back');
      assert.notEqual(git(['for-each-ref', '--format=%(refname)', '--contains', head], old), '', 'K10: a ref still holds the commits');
      assert.notEqual(r.status, 0, `K10: refused: ${r.out}`);
      assert.match(r.err, new RegExp(`kept at refs/devteam/kept/ticket/ch-82-m/${head}`), 'K10: the full sha');
    });
    await t.test('K11: a kept ref from an earlier launch is never dropped', tmux, () => {
      const head = ranWithWork('ch-83-n');
      git(['update-ref', 'refs/remotes/origin/ticket/ch-83-n', head], old);
      git(['update-ref', `refs/devteam/kept/ticket/ch-83-n/${head}`, head], old);
      ok(old, ['worker', 'ch-83-n', '--resume'], SUP);
      assert.ok(hasRef(old, `refs/devteam/kept/ticket/ch-83-n/${head}`), 'K11: still there');
    });
  } finally { F.done(); }
});

test('a linked repo: the worker\'s base is its origin\'s main whatever the checkout\'s remote config says', async (t) => {
  const F = multiFixture('start-from-origin-link');
  const { old, runIn, okIn, ticket } = F;
  const wt = (id) => path.join(old, '.worktrees', id);
  try {
    const real = markReal(F.console, 'trunk');
    const moved = planted(F.console, real, 'moved');
    await t.test('L1: a blanked remote.origin.fetch and a moved origin/trunk', tmux, () => {
      ticket('console-01-a', { touches: ['src/console-01-a/**'] });
      git(['config', '--unset-all', 'remote.origin.fetch'], F.console);
      git(['update-ref', 'refs/remotes/origin/trunk', moved], F.console);
      const r = runIn(old, ['worker', 'console-01-a'], SUP);
      assert.equal(r.status, 0, r.err);
      assert.equal(git(['rev-parse', 'HEAD'], wt('console-01-a')), real, 'L1: origin\'s trunk');
    });
    await t.test('L3: the link\'s other reads of main (a measure) aren\'t left on a moved origin/trunk either', () => {
      git(['update-ref', 'refs/remotes/origin/trunk', moved], F.console);
      const O = okIn(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from'], SUP).split('\n')[0].trim();
      const G = okIn(old, ['goal', 'add', '--title', 'Real', '--outcome', 'real', '--measure', 'real markers', '--target', '1', '--unit', 'markers', '--direction', 'up', '--source', 'repo', '--link', 'console', '--check', 'grep -c real marker.txt || true', '--non-goals', 'none', '--preconditions', 'a', '--from', O], SUP).trim();
      assert.match(okIn(old, ['goal', 'reading', G, '--run'], SUP), /^recorded 1 for /, 'L3: read on origin\'s trunk');
    });
    await t.test('S2: a symbolic origin/trunk is not written through', tmux, () => {
      ticket('console-03-c', { touches: ['src/console-03-c/**'] });
      git(['branch', 'bystander', moved], F.console);
      git(['symbolic-ref', 'refs/remotes/origin/trunk', 'refs/heads/bystander'], F.console);
      const r = runIn(old, ['worker', 'console-03-c'], SUP);
      assert.equal(r.status, 0, r.err);
      assert.equal(git(['rev-parse', 'refs/heads/bystander'], F.console), moved, 'S2: the branch it names is unmoved');
      assert.equal(git(['rev-parse', 'HEAD'], wt('console-03-c')), real, 'S2: origin\'s trunk');
    });
    await t.test('L5: a stale tracking ref\'s commits are kept in the link, and the upstream is its main', tmux, () => {
      ticket('console-05-e', { touches: ['src/console-05-e/**'] });
      const ref = 'refs/remotes/origin/ticket/console-05-e';
      const lost = planted(F.console, real, 'lost');
      git(['update-ref', ref, lost], F.console);
      const r = runIn(old, ['worker', 'console-05-e'], SUP);
      assert.equal(r.status, 0, r.err);
      assert.ok(hasRef(F.console, `refs/devteam/kept/ticket/console-05-e/${lost}`), 'L5: kept in the link');
      assert.ok(!hasRef(F.console, ref), 'L5: the tracking ref is gone');
      assert.equal(git(['config', '--get', 'branch.ticket/console-05-e.merge'], F.console), 'refs/heads/trunk', 'L5: the upstream');
    });
    await t.test('L4: two urls, the first another repo\'s', tmux, () => {
      ticket('console-04-d', { touches: ['src/console-04-d/**'] });
      const url = git(['config', '--get', 'remote.origin.url'], F.console);
      const other = path.join(F.base, 'other.git');
      git(['clone', '-q', '--bare', F.console, other], F.console);
      git(['update-ref', 'refs/heads/trunk', moved], other);
      git(['config', '--replace-all', 'remote.origin.url', other], F.console);
      git(['config', '--add', 'remote.origin.url', url], F.console);
      try {
        const r = runIn(old, ['worker', 'console-04-d'], SUP);
        assert.notEqual(r.status, 0, `L4: refused, not started: ${r.out}`);
        assert.match(r.err, /could not fetch origin trunk in console: its origin has 2 urls/, 'L4: says why');
        assert.ok(!fs.existsSync(wt('console-04-d')), 'L4: no worktree');
      } finally { git(['config', '--replace-all', 'remote.origin.url', url], F.console); }
    });
    await t.test('L2: an unset remote.origin.url and a moved origin/trunk', tmux, () => {
      ticket('console-02-b', { touches: ['src/console-02-b/**'] });
      const url = git(['config', '--get', 'remote.origin.url'], F.console);
      git(['config', '--unset', 'remote.origin.url'], F.console);
      git(['update-ref', 'refs/remotes/origin/trunk', moved], F.console);
      try {
        const r = runIn(old, ['worker', 'console-02-b'], SUP);
        assert.notEqual(r.status, 0, `L2: refused, not started: ${r.out}`);
        assert.match(r.err, /is a checkout of nothing|in console: it has no origin url/, 'L2: says why');
        assert.ok(!fs.existsSync(wt('console-02-b')), 'L2: no worktree');
      } finally { git(['config', 'remote.origin.url', url], F.console); }
    });
  } finally { F.done(); }
});
