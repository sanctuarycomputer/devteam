import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write } from './lib/kit.mjs';
import { SUP, acts, closeWindow, git, hasRef, markReal, marker, planted, ticketJson, tmux, upstream } from './lib/kit-1205-session-start-from-origin.mjs';

test('home: a new ticket\'s worktree starts from origin, not from local refs (part 3 of 11: B12 to M11)', async (t) => {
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
    await t.test('B12: a symbolic tracking ref is removed, not the branch it names', tmux, () => {
      ticket('ch-20-t');
      git(['branch', 'bystander', real], old);
      git(['symbolic-ref', 'refs/remotes/origin/ticket/ch-20-t', 'refs/heads/bystander'], old);
      const r = run(old, ['worker', 'ch-20-t'], SUP);
      assert.equal(r.status, 0, r.err);
      assert.ok(hasRef(old, 'refs/heads/bystander'), 'B12: the bystander branch is still there');
      assert.ok(!hasRef(old, 'refs/remotes/origin/ticket/ch-20-t'), 'B12: the tracking ref is gone');
    });
    await t.test('B13: a symbolic local branch is refused', tmux, () => {
      ticket('ch-21-u');
      git(['branch', 'bystander-2', real], old);
      git(['symbolic-ref', 'refs/heads/ticket/ch-21-u', 'refs/heads/bystander-2'], old);
      const r = run(old, ['worker', 'ch-21-u'], SUP);
      assert.notEqual(r.status, 0, `B13: refused, not started: ${r.out}`);
      assert.match(r.err, /ticket\/ch-21-u here is a symbolic ref to refs\/heads\/bystander-2, so nothing was started/, 'B13');
      assert.equal(git(['rev-parse', 'refs/heads/bystander-2'], old), real, 'B13: the branch it names is unmoved');
    });
    await t.test('B14: a grafts file doesn\'t make a planted commit part of origin\'s history', tmux, () => {
      ticket('ch-22-v');
      const main = git(['rev-parse', 'HEAD'], old);
      const mine = planted(old, main);
      git(['branch', 'ticket/ch-22-v', mine], old);
      const grafts = path.join(old, '.git/info/grafts');
      write(grafts, `${main} ${mine}\n${mine}\n`);
      try {
        const r = run(old, ['worker', 'ch-22-v'], SUP);
        assert.notEqual(r.status, 0, `B14: refused, not started: ${r.out}`);
        assert.match(r.err, /origin has no ticket\/ch-22-v, so nothing was started/, 'B14');
      } finally { fs.rmSync(grafts); }
    });
    // a git on PATH that runs sh first (once) on the first call whose words match, then the real git
    const before = (name, words, sh) => {
      const bin = path.join(F.base, name);
      const said = path.join(F.base, `${name}.txt`);
      const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
      write(path.join(bin, 'git'), `#!/bin/sh\ncase " $* " in ${words}) [ -e '${said}' ] || { ${sh(realGit)} && echo done > '${said}'; } ;; esac\nexec '${realGit}' "$@"\n`);
      fs.chmodSync(path.join(bin, 'git'), 0o755);
      return { said, env: { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` } };
    };
    await t.test('K1: a tracking ref that is the last one on a ran ticket\'s commits is kept under a named ref', tmux, () => {
      ticket('ch-30-a');
      closeWindow(F, ok(old, ['worker', 'ch-30-a'], SUP));
      git(['commit', '-q', '--allow-empty', '-m', 'pushed work'], wt('ch-30-a'));
      const head = git(['rev-parse', 'HEAD'], wt('ch-30-a'));
      ok(wt('ch-30-a'), ['phase', 'build'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-30-a' });
      ok(old, ['worker', 'ch-30-a', '--remove', '--force'], SUP);
      git(['branch', '-qD', 'ticket/ch-30-a'], old);
      git(['update-ref', 'refs/remotes/origin/ticket/ch-30-a', head], old);
      const r = run(old, ['worker', 'ch-30-a', '--resume'], SUP);
      assert.equal(r.status, 0, r.err);
      const held = git(['for-each-ref', '--format=%(refname)', '--contains', head], old);
      assert.notEqual(held, '', 'K1: a ref still holds the commits');
      assert.match(r.err, new RegExp(`kept at refs/devteam/kept/ticket/ch-30-a/${head}`), 'K1: the words give the full sha');
      assert.ok(acts(old).some((w) => /^made worker ch-30-a /.test(w) && w.includes(head)), 'K1: in the start\'s act');
    });
    await t.test('K7: a symbolic tracking ref is removed and nothing is kept for it', tmux, () => {
      ticket('ch-52-w');
      git(['branch', 'bystander-4', planted(old, git(['rev-parse', 'origin/main'], old), 'other')], old);
      git(['symbolic-ref', 'refs/remotes/origin/ticket/ch-52-w', 'refs/heads/bystander-4'], old);
      ok(old, ['worker', 'ch-52-w'], SUP);
      assert.ok(hasRef(old, 'refs/heads/bystander-4'), 'K7: the branch it names stays');
      assert.equal(git(['for-each-ref', 'refs/devteam/kept/ticket/ch-52-w/'], old), '', 'K7: nothing kept');
    });
    await t.test('K2: a stale tracking ref whose commits the start holds is removed and not kept', tmux, () => {
      const head = ranWithWork('ch-31-b');
      git(['update-ref', 'refs/remotes/origin/ticket/ch-31-b', head], old);
      ok(old, ['worker', 'ch-31-b', '--resume'], SUP);
      assert.ok(!hasRef(old, 'refs/remotes/origin/ticket/ch-31-b'), 'K2: the tracking ref is gone');
      assert.equal(git(['for-each-ref', 'refs/devteam/kept/ticket/ch-31-b/'], old), '', 'K2: nothing kept');
    });
    await t.test('M1: a commit that lands on a ran ticket\'s branch before the checkout stays on it', tmux, () => {
      const head = ranWithWork('ch-32-c');
      const landed = planted(old, head, 'landed');
      const b = before('git-lands-1', "*' worktree add '*", (g) => `'${g}' update-ref refs/heads/ticket/ch-32-c ${landed}`);
      const r = run(old, ['worker', 'ch-32-c', '--resume'], b.env);
      assert.ok(fs.existsSync(b.said), 'M1: the commit landed');
      assert.equal(git(['rev-parse', 'refs/heads/ticket/ch-32-c'], old), landed, 'M1: it stays on the branch');
      assert.notEqual(r.status, 0, `M1: refused, not started: ${r.out}`);
      assert.ok(!fs.existsSync(wt('ch-32-c')), 'M1: no worktree');
    });
    await t.test('M2: a commit that lands on a ran ticket\'s branch behind origin\'s main, after the read, stays on it', tmux, () => {
      ticket('ch-33-d');
      ok(old, ['worker', 'ch-33-d'], SUP);
      ok(old, ['worker', 'ch-33-d', '--remove', '--force'], SUP);
      const at = git(['rev-parse', 'refs/heads/ticket/ch-33-d'], old);
      git(['commit', '-q', '--allow-empty', '-m', 'newer main'], old);
      git(['push', '-q', 'origin', 'main'], old);
      const landed = planted(old, at, 'landed');
      const b = before('git-lands-2', "*' merge-base '*", (g) => `'${g}' update-ref refs/heads/ticket/ch-33-d ${landed}`);
      const r = run(old, ['worker', 'ch-33-d', '--resume'], b.env);
      assert.ok(fs.existsSync(b.said), 'M2: the commit landed');
      assert.equal(git(['rev-parse', 'refs/heads/ticket/ch-33-d'], old), landed, 'M2: it stays on the branch');
      assert.notEqual(r.status, 0, `M2: refused, not started: ${r.out}`);
      assert.ok(!fs.existsSync(wt('ch-33-d')), 'M2: no worktree');
    });
    await t.test('M3: a branch behind origin that another worktree has is refused and not moved', tmux, () => {
      ticket('ch-34-e');
      ok(old, ['worker', 'ch-34-e'], SUP);
      ok(old, ['worker', 'ch-34-e', '--remove', '--force'], SUP);
      const at = git(['rev-parse', 'refs/heads/ticket/ch-34-e'], old);
      git(['commit', '-q', '--allow-empty', '-m', 'newer main again'], old);
      git(['push', '-q', 'origin', 'main'], old);
      const other = path.join(F.base, 'elsewhere');
      git(['worktree', 'add', '-q', other, 'ticket/ch-34-e'], old);
      const r = run(old, ['worker', 'ch-34-e', '--resume'], SUP);
      assert.notEqual(r.status, 0, `M3: refused, not started: ${r.out}`);
      assert.equal(git(['rev-parse', 'refs/heads/ticket/ch-34-e'], old), at, 'M3: the branch is unmoved');
      assert.equal(git(['status', '--porcelain'], other), '', 'M3: the other worktree is clean');
    });
    await t.test('M4: a commit that lands on a ran ticket\'s branch during the checkout stays on it', tmux, () => {
      ticket('ch-43-n');
      ok(old, ['worker', 'ch-43-n'], SUP);
      ok(old, ['worker', 'ch-43-n', '--remove', '--force'], SUP);
      const at = git(['rev-parse', 'refs/heads/ticket/ch-43-n'], old);
      git(['commit', '-q', '--allow-empty', '-m', 'newest main'], old);
      git(['push', '-q', 'origin', 'main'], old);
      const landed = planted(old, at, 'landed');
      const b = before('git-lands-3', "*' worktree add '*", (g) => `{ '${g}' "$@" && '${g}' update-ref refs/heads/ticket/ch-43-n ${landed} && exit 0; }`);
      const r = run(old, ['worker', 'ch-43-n', '--resume'], b.env);
      assert.notEqual(r.status, 0, `M4: refused, not started: ${r.out}`);
      assert.equal(git(['rev-parse', 'refs/heads/ticket/ch-43-n'], old), landed, 'M4: it stays on the branch');
      assert.ok(!fs.existsSync(wt('ch-43-n')), 'M4: no worktree');
    });
    await t.test('M10: a branch behind main starts where main gained a submodule, with submodule.recurse on', tmux, () => {
      ticket('ch-59-d');
      ok(old, ['worker', 'ch-59-d'], SUP);
      ok(old, ['worker', 'ch-59-d', '--remove', '--force'], SUP);
      const sm = path.join(F.base, 'sm');
      git(['init', '-q', '-b', 'main', sm], old);
      git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'sm'], sm);
      git(['-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', sm, 'sm'], old);
      git(['commit', '-qm', 'a submodule'], old);
      git(['push', '-q', 'origin', 'main'], old);
      git(['config', 'submodule.recurse', 'true'], old);
      try {
        const r = run(old, ['worker', 'ch-59-d', '--resume'], SUP);
        assert.equal(r.status, 0, `M10: started: ${r.err}`);
      } finally { git(['config', '--unset', 'submodule.recurse'], old); }
    });
    await t.test('M11: a replace ref on main\'s commit doesn\'t swap the files of a moved branch', tmux, () => {
      ticket('ch-60-e');
      ok(old, ['worker', 'ch-60-e'], SUP);
      ok(old, ['worker', 'ch-60-e', '--remove', '--force'], SUP);
      write(path.join(old, 'marker.txt'), 'main for M11\n');
      git(['commit', '-qam', 'main for M11'], old);
      git(['push', '-q', 'origin', 'main'], old);
      const main = git(['rev-parse', 'HEAD'], old);
      const other = planted(old, git(['rev-parse', 'HEAD~1'], old), 'replaced');
      git(['replace', main, other], old);
      git(['config', 'core.useReplaceRefs', 'true'], old);
      try {
        const r = run(old, ['worker', 'ch-60-e', '--resume'], SUP);
        assert.equal(r.status, 0, `M11: started: ${r.err}`);
        assert.equal(marker(wt('ch-60-e')), 'main for M11\n', 'M11: the real files');
      } finally { git(['config', '--unset', 'core.useReplaceRefs'], old); git(['replace', '-d', main], old); }
    });
  } finally { F.done(); }
});

test('home: a new ticket\'s worktree starts from origin, not from local refs (part 4 of 11: M12 to K8)', async (t) => {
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
    await t.test('M12: an upstream set by hand to another remote is left', tmux, () => {
      ticket('ch-61-f');
      git(['push', '-q', 'origin', `${real}:refs/heads/ticket/ch-61-f`], old);
      git(['config', 'branch.ticket/ch-61-f.remote', '.'], old);
      git(['config', 'branch.ticket/ch-61-f.merge', 'refs/heads/main'], old);
      ok(old, ['worker', 'ch-61-f'], SUP);
      assert.equal(git(['config', '--get', 'branch.ticket/ch-61-f.remote'], old), '.', 'M12: the remote stays');
    });
    await t.test('K9: a symbolic tracking ref that changes before its removal is left, and the launch refused', tmux, () => {
      ticket('ch-62-g');
      const main = git(['rev-parse', 'origin/main'], old);
      const newer = planted(old, main, 'newer');
      const ref = 'refs/remotes/origin/ticket/ch-62-g';
      git(['branch', 'bystander-7', main], old);
      git(['symbolic-ref', ref, 'refs/heads/bystander-7'], old);
      const b = before('git-moves-symbolic', `*' -d ${ref} '*`, (g) => `'${g}' update-ref --no-deref ${ref} ${newer}`);
      const r = run(old, ['worker', 'ch-62-g'], b.env);
      assert.ok(fs.existsSync(b.said), 'K9: it changed');
      assert.notEqual(r.status, 0, `K9: refused, not started: ${r.out}`);
      assert.equal(git(['rev-parse', ref], old), newer, 'K9: the tracking ref stays');
    });
    for (const [tag, id, words, what] of [['M5', 'ch-44-o', `*' update-ref --no-deref refs/heads/ticket/ch-44-o '*`, 'before the move'], ['M6', 'ch-45-p', `*' read-tree '*`, 'after the move']]) {
      await t.test(`${tag}: a commit that lands on a ran ticket\'s branch ${what} stays on it`, tmux, () => {
        ticket(id);
        ok(old, ['worker', id], SUP);
        ok(old, ['worker', id, '--remove', '--force'], SUP);
        const at = git(['rev-parse', `refs/heads/ticket/${id}`], old);
        git(['commit', '-q', '--allow-empty', '-m', `main for ${tag}`], old);
        git(['push', '-q', 'origin', 'main'], old);
        const landed = planted(old, at, 'landed');
        const b = before(`git-lands-${tag}`, words, (g) => `'${g}' update-ref refs/heads/ticket/${id} ${landed}`);
        const r = run(old, ['worker', id, '--resume'], b.env);
        assert.ok(fs.existsSync(b.said), `${tag}: the commit landed`);
        assert.equal(git(['rev-parse', `refs/heads/ticket/${id}`], old), landed, `${tag}: it stays on the branch`);
        assert.notEqual(r.status, 0, `${tag}: refused, not started: ${r.out}`);
        assert.ok(!fs.existsSync(wt(id)), `${tag}: no worktree`);
      });
    }
    await t.test('M7: a branch behind origin in mid-rebase in another worktree is refused and not moved', tmux, () => {
      ticket('ch-46-q');
      ok(old, ['worker', 'ch-46-q'], SUP);
      ok(old, ['worker', 'ch-46-q', '--remove', '--force'], SUP);
      const at = git(['rev-parse', 'refs/heads/ticket/ch-46-q'], old);
      git(['commit', '-q', '--allow-empty', '-m', 'main for M7'], old);
      git(['push', '-q', 'origin', 'main'], old);
      const other = path.join(F.base, 'rebasing');
      git(['worktree', 'add', '-q', other, 'ticket/ch-46-q'], old);
      try { execFileSync('git', ['rebase', '-q', '--exec', 'false', '--root'], { cwd: other, stdio: 'ignore' }); } catch {}
      assert.ok(fs.existsSync(git(['rev-parse', '--path-format=absolute', '--git-path', 'rebase-merge'], other)), 'M7: mid-rebase');
      const r = run(old, ['worker', 'ch-46-q', '--resume'], SUP);
      assert.notEqual(r.status, 0, `M7: refused, not started: ${r.out}`);
      assert.equal(git(['rev-parse', 'refs/heads/ticket/ch-46-q'], old), at, 'M7: the branch is unmoved');
      assert.ok(!fs.existsSync(wt('ch-46-q')), 'M7: no worktree');
    });
    await t.test('M8: a retry after a push tracks the branch, whatever a refused launch wrote', tmux, () => {
      const head = ranWithWork('ch-47-r');
      git(['config', '--remove-section', 'branch.ticket/ch-47-r'], old);
      const other = path.join(F.base, 'elsewhere-2');
      git(['worktree', 'add', '-q', other, 'ticket/ch-47-r'], old);
      assert.notEqual(run(old, ['worker', 'ch-47-r', '--resume'], SUP).status, 0, 'M8: refused');
      git(['worktree', 'remove', '--force', other], old);
      git(['push', '-q', 'origin', `${head}:refs/heads/ticket/ch-47-r`], old);
      git(['config', '--add', 'branch.ticket/ch-47-r.merge', 'refs/heads/main'], old); // several values
      const r = run(old, ['worker', 'ch-47-r', '--resume'], SUP);
      assert.equal(r.status, 0, `M8: the retry starts: ${r.err}`);
      assert.equal(upstream(old, 'ticket/ch-47-r'), 'origin/ticket/ch-47-r', 'M8: tracks its own branch');
    });
    await t.test('M9: when the files can\'t be checked out at the moved branch, the launch is undone and the branch put back', tmux, () => {
      ticket('ch-53-x');
      ok(old, ['worker', 'ch-53-x'], SUP);
      ok(old, ['worker', 'ch-53-x', '--remove', '--force'], SUP);
      const at = git(['rev-parse', 'refs/heads/ticket/ch-53-x'], old);
      write(path.join(old, 'marker.txt'), 'main for M9\n');
      git(['commit', '-qam', 'main for M9'], old);
      git(['push', '-q', 'origin', 'main'], old);
      const r = run(old, ['worker', 'ch-53-x', '--resume'], refusing('git-no-files', `*' read-tree '*`));
      assert.notEqual(r.status, 0, `M9: refused, not started: ${r.out}`);
      assert.ok(!fs.existsSync(wt('ch-53-x')), 'M9: no worktree');
      assert.equal(git(['rev-parse', 'refs/heads/ticket/ch-53-x'], old), at, 'M9: the branch is back');
      ok(old, ['worker', 'ch-53-x', '--resume'], SUP);
      assert.equal(git(['rev-parse', 'HEAD'], wt('ch-53-x')), git(['rev-parse', 'origin/main'], old), 'M9: the retry is at origin\'s main');
      assert.equal(marker(wt('ch-53-x')), 'main for M9\n', 'M9: the retry has origin\'s files');
      assert.equal(git(['status', '--porcelain'], wt('ch-53-x')), '', 'M9: the retry\'s files are its commit\'s');
    });
    // two launches of one ticket: a whole one runs just before the other's call that matches
    for (const [tag, id, words, prep] of [['T1', 'ch-54-y', "*' worktree add '*", (x) => { ticket(x); closeWindow(F, ok(old, ['worker', x], SUP)); ok(wt(x), ['phase', 'build'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: x }); git(['commit', '-q', '--allow-empty', '-m', 'unpushed work'], wt(x)); ok(old, ['worker', x, '--remove', '--force'], SUP); git(['config', '--remove-section', `branch.ticket/${x}`], old); }], ['T2', 'ch-55-z', "*' update-ref --no-deref refs/heads/ticket/ch-55-z '*", ticket]]) {
      await t.test(`${tag}: of two launches of one ticket, the winner keeps its upstream`, tmux, () => {
        prep(id);
        const other = path.join(F.base, `other-${tag}.sh`);
        const b = before(`git-second-${tag}`, words, () => `sh '${other}'`);
        // the inner launch runs with a plain PATH, so its own git isn't the stand-in
        write(other, `cd '${old}' && PATH='${process.env.PATH}' '${process.execPath}' docs/devteam/scripts/devteam.mjs worker ${id} >/dev/null 2>&1\n`);
        const r = run(old, ['worker', id], b.env);
        assert.notEqual(r.status, 0, `${tag}: the other is refused: ${r.out}`);
        assert.ok(fs.existsSync(b.said), `${tag}: the other launch finished`);
        assert.ok(fs.existsSync(wt(id)), `${tag}: it has its worktree`);
        assert.equal(upstream(old, `ticket/${id}`), 'origin/main', `${tag}: its upstream stays`);
      });
    }
    await t.test('K8: a symbolic ref planted at the kept name is not written through', tmux, () => {
      const head = ranWithWork('ch-56-a');
      const lost = planted(old, head, 'lost');
      git(['update-ref', 'refs/remotes/origin/ticket/ch-56-a', lost], old);
      git(['branch', 'bystander-5', head], old);
      git(['symbolic-ref', `refs/devteam/kept/ticket/ch-56-a/${lost}`, 'refs/heads/bystander-5'], old);
      ok(old, ['worker', 'ch-56-a', '--resume'], SUP);
      assert.equal(git(['rev-parse', 'refs/heads/bystander-5'], old), head, 'K8: the branch it names is unmoved');
      assert.equal(git(['rev-parse', `refs/devteam/kept/ticket/ch-56-a/${lost}`], old), lost, 'K8: the commits are kept');
    });
  } finally { F.done(); }
});
