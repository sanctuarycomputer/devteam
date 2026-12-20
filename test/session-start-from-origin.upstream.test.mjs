import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write } from './lib/kit.mjs';
import { SUP, acts, git, hasRef, markReal, planted, ticketJson, tmux, upstream } from './lib/kit-1205-session-start-from-origin.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('home: a new ticket\'s worktree starts from origin, not from local refs (part 5 of 11: S3 to U2)', async (t) => {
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
    await t.test('S3: a configured refspec doesn\'t make the start\'s fetch write another branch', tmux, () => {
      ticket('ch-57-b');
      const main = git(['rev-parse', 'origin/main'], old);
      git(['push', '-q', 'origin', `${planted(old, main, 'pushed')}:refs/heads/ticket/ch-57-b`], old);
      git(['branch', 'bystander-6', main], old);
      git(['config', '--add', 'remote.origin.fetch', '+refs/heads/ticket/ch-57-b:refs/heads/bystander-6'], old);
      try {
        ok(old, ['worker', 'ch-57-b'], SUP);
        assert.equal(git(['rev-parse', 'refs/heads/bystander-6'], old), main, 'S3: the other branch is unmoved');
      } finally { git(['config', '--unset', 'remote.origin.fetch', 'bystander-6'], old); }
    });
    await t.test('K3: when the commits can\'t be kept, the tracking ref stays', tmux, () => {
      const head = ranWithWork('ch-48-s');
      const lost = planted(old, head, 'lost');
      git(['update-ref', 'refs/remotes/origin/ticket/ch-48-s', lost], old);
      git(['update-ref', 'refs/devteam/kept/ticket/ch-48-s', head], old);
      const r = run(old, ['worker', 'ch-48-s', '--resume'], SUP);
      assert.notEqual(r.status, 0, `K3: refused, not started: ${r.out}`);
      assert.ok(hasRef(old, 'refs/remotes/origin/ticket/ch-48-s'), 'K3: the tracking ref stays');
      assert.equal(git(['rev-parse', 'refs/remotes/origin/ticket/ch-48-s'], old), lost, 'K3: unmoved');
      assert.ok(!fs.existsSync(wt('ch-48-s')), 'K3: no worktree');
    });
    await t.test('K4: the act names what this start kept first, and only names that are a full sha', tmux, () => {
      const head = ranWithWork('ch-49-t');
      const kept = (n) => git(['update-ref', `refs/devteam/kept/ticket/ch-49-t/${n}`, head], old);
      for (const c of '0123') kept(c.repeat(40));
      for (let i = 0; i < 3; i += 1) kept(`0/${String(i).repeat(200)}`);
      const lost = planted(old, head, 'lost');
      git(['update-ref', 'refs/remotes/origin/ticket/ch-49-t', lost], old);
      ok(old, ['worker', 'ch-49-t', '--resume'], SUP);
      const act = acts(old).filter((w) => /^made worker ch-49-t /.test(w)).pop();
      assert.ok(act?.includes(`kept at refs/devteam/kept/ticket/ch-49-t/${lost},`), `K4: this start's first: ${act}`);
      assert.match(act, / and 2 more$/, 'K4: the rest counted');
      assert.equal(act.split('refs/devteam/kept/').length - 1, 3, 'K4: three named');
    });
    await t.test('K5: a tracking ref on an annotated tag doesn\'t stop the launch', tmux, () => {
      ticket('ch-50-u');
      git(['tag', '-a', '-m', 'x', 'annotated', planted(old, git(['rev-parse', 'origin/main'], old))], old);
      git(['update-ref', 'refs/remotes/origin/ticket/ch-50-u', git(['rev-parse', 'annotated'], old)], old);
      const r = run(old, ['worker', 'ch-50-u'], SUP);
      assert.equal(r.status, 0, `K5: started: ${r.err}`);
      assert.ok(!hasRef(old, 'refs/remotes/origin/ticket/ch-50-u'), 'K5: the tracking ref is gone');
    });
    await t.test('K6: a tracking ref moved before its removal is left, and the launch refused', tmux, () => {
      const head = ranWithWork('ch-51-v');
      const lost = planted(old, head, 'lost');
      const newer = planted(old, lost, 'newer');
      git(['update-ref', 'refs/remotes/origin/ticket/ch-51-v', lost], old);
      const b = before('git-moves-tracking', "*' -d refs/remotes/origin/ticket/ch-51-v '*", (g) => `'${g}' update-ref refs/remotes/origin/ticket/ch-51-v ${newer}`);
      const r = run(old, ['worker', 'ch-51-v', '--resume'], b.env);
      assert.ok(fs.existsSync(b.said), 'K6: it moved');
      assert.notEqual(r.status, 0, `K6: refused, not started: ${r.out}`);
      assert.equal(git(['rev-parse', 'refs/remotes/origin/ticket/ch-51-v'], old), newer, 'K6: the tracking ref stays');
    });
    // what a retry after a failed write must do: start fresh, upstream set, the kept commits in its act
    const retried = (id, head, tag) => {
      assert.ok(!fs.existsSync(wt(id)), `${tag}: no worktree`);
      const r = run(old, ['worker', id, '--resume'], SUP);
      assert.equal(r.status, 0, `${tag}: the retry starts: ${r.err}`);
      assert.match(r.out, new RegExp(`made worker ${id} `), `${tag}: no resume typed where no session exists`);
      assert.equal(upstream(old, `ticket/${id}`), 'origin/main', `${tag}: the upstream is set`);
      assert.equal(git(['rev-parse', 'HEAD'], wt(id)), head, `${tag}: on its own commit`);
      assert.ok(acts(old).some((w) => new RegExp(`^made worker ${id} .*1 commit origin doesn't hold yet`).test(w)), `${tag}: the kept commits in its act`);
      return r;
    };
    for (const [id, key] of [['ch-35-f', 'remote'], ['ch-36-g', 'merge']]) {
      await t.test(`U1-${key}: an upstream that can't be written leaves no worktree, and a retry completes the launch`, tmux, () => {
        const head = ranWithWork(id);
        git(['config', '--remove-section', `branch.ticket/${id}`], old);
        const r = run(old, ['worker', id, '--resume'], refusing(`git-no-${key}`, `*' config '*'branch.ticket/${id}.${key} '[or]*`));
        assert.notEqual(r.status, 0, `U1-${key}: refused: ${r.out}`);
        retried(id, head, `U1-${key}`);
      });
    }
    await t.test('U2: a stale tracking ref that can\'t be removed leaves no worktree, and a retry completes the launch', tmux, () => {
      const head = ranWithWork('ch-37-h');
      git(['config', '--remove-section', 'branch.ticket/ch-37-h'], old);
      const lost = planted(old, git(['rev-parse', 'origin/main'], old), 'lost');
      git(['update-ref', 'refs/remotes/origin/ticket/ch-37-h', lost], old);
      const r = run(old, ['worker', 'ch-37-h', '--resume'], refusing('git-no-delete', `*' update-ref '*' -d refs/remotes/origin/ticket/ch-37-h '*`));
      assert.notEqual(r.status, 0, `U2: refused: ${r.out}`);
      retried('ch-37-h', head, 'U2');
      assert.ok(acts(old).some((w) => /^made worker ch-37-h /.test(w) && w.includes(`refs/devteam/kept/ticket/ch-37-h/${lost}`)), 'U2: the ref\'s commits in the act');
    });
    const kept = (id, tag, r) => {
      assert.notEqual(r.status, 0, `${tag}: A refused: ${r.out}`);
      assert.equal(cliRead(fs.readFileSync, fs, path.join(F.base, `other-${tag}.sh.out`), 'utf8'), '', `${tag}: the other ran`);
      assert.ok(fs.existsSync(path.join(wt(id), 'unsaved.txt')), `${tag}: the file stays`);
      assert.match(r.err, /while it was made, so the undo left it, and ticket\/.* at [0-9a-f]{8}: look in it before resuming it/, `${tag}: says so: ${r.err}`);
    };
  } finally { F.done(); }
});

test('home: a new ticket\'s worktree starts from origin, not from local refs (part 6 of 11: U3 to R6)', async (t) => {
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
    // what a retry after a failed write must do: start fresh, upstream set, the kept commits in its act
    const retried = (id, head, tag) => {
      assert.ok(!fs.existsSync(wt(id)), `${tag}: no worktree`);
      const r = run(old, ['worker', id, '--resume'], SUP);
      assert.equal(r.status, 0, `${tag}: the retry starts: ${r.err}`);
      assert.match(r.out, new RegExp(`made worker ${id} `), `${tag}: no resume typed where no session exists`);
      assert.equal(upstream(old, `ticket/${id}`), 'origin/main', `${tag}: the upstream is set`);
      assert.equal(git(['rev-parse', 'HEAD'], wt(id)), head, `${tag}: on its own commit`);
      assert.ok(acts(old).some((w) => new RegExp(`^made worker ${id} .*1 commit origin doesn't hold yet`).test(w)), `${tag}: the kept commits in its act`);
      return r;
    };
    await t.test('U3: a retry names what a launch stopped after the removal kept', tmux, () => {
      const head = ranWithWork('ch-38-i');
      git(['config', '--remove-section', 'branch.ticket/ch-38-i'], old);
      const lost = planted(old, git(['rev-parse', 'origin/main'], old), 'lost');
      git(['update-ref', 'refs/remotes/origin/ticket/ch-38-i', lost], old);
      const r = run(old, ['worker', 'ch-38-i', '--resume'], refusing('git-no-remote-2', `*' config '*'branch.ticket/ch-38-i.remote '[or]*`));
      assert.notEqual(r.status, 0, `U3: refused: ${r.out}`);
      assert.ok(!hasRef(old, 'refs/remotes/origin/ticket/ch-38-i'), 'U3: the tracking ref was removed');
      retried('ch-38-i', head, 'U3');
      assert.ok(acts(old).some((w) => /^made worker ch-38-i /.test(w) && w.includes(`refs/devteam/kept/ticket/ch-38-i/${lost}`)), 'U3: the kept ref in the act');
    });
    await t.test('U4: a branch.<b>.remote with several values doesn\'t stop the launch', tmux, () => {
      ticket('ch-39-j');
      for (const v of ['x', 'y']) git(['config', '--add', 'branch.ticket/ch-39-j.remote', v], old);
      const r = run(old, ['worker', 'ch-39-j'], SUP);
      assert.equal(r.status, 0, `U4: started: ${r.err}`);
      assert.equal(upstream(old, 'ticket/ch-39-j'), 'origin/main', 'U4: the upstream is set');
    });
    await t.test('O2: a home whose origin has two urls is refused', tmux, () => {
      ticket('ch-40-k');
      const url = git(['config', '--get', 'remote.origin.url'], old);
      git(['config', '--add', 'remote.origin.url', url], old);
      try {
        const r = run(old, ['worker', 'ch-40-k'], SUP);
        assert.notEqual(r.status, 0, `O2: refused, not started: ${r.out}`);
        assert.match(r.err, /could not fetch origin main in home: its origin has 2 urls/, 'O2');
        assert.ok(!fs.existsSync(wt('ch-40-k')), 'O2: no worktree');
      } finally { git(['config', '--replace-all', 'remote.origin.url', url], old); }
    });
    await t.test('S1: a symbolic tracking ref of the ticket\'s branch is not written through', tmux, () => {
      ticket('ch-41-l');
      const main = git(['rev-parse', 'origin/main'], old);
      const pushed = planted(old, main, 'pushed');
      git(['push', '-q', 'origin', `${pushed}:refs/heads/ticket/ch-41-l`], old);
      git(['branch', 'bystander-3', main], old);
      git(['symbolic-ref', 'refs/remotes/origin/ticket/ch-41-l', 'refs/heads/bystander-3'], old);
      const r = run(old, ['worker', 'ch-41-l'], SUP);
      assert.equal(r.status, 0, r.err);
      assert.equal(git(['rev-parse', 'refs/heads/bystander-3'], old), main, 'S1: the branch it names is unmoved');
      assert.equal(git(['rev-parse', 'HEAD'], wt('ch-41-l')), pushed, 'S1: from origin\'s branch');
      assert.equal(git(['rev-parse', 'refs/remotes/origin/ticket/ch-41-l'], old), pushed, 'S1: the tracking ref is origin\'s');
    });
    await t.test('S4: a tracking ref git can\'t set is refused', tmux, () => {
      ticket('ch-58-c');
      git(['push', '-q', 'origin', `${real}:refs/heads/ticket/ch-58-c`], old);
      const r = run(old, ['worker', 'ch-58-c'], refusing('git-no-tracking', `*' update-ref --no-deref refs/remotes/origin/ticket/ch-58-c '*`));
      assert.notEqual(r.status, 0, `S4: refused, not started: ${r.out}`);
      assert.match(r.err, /could not fetch origin main in home: .*refused by the test/, 'S4: in git\'s words');
      assert.ok(!fs.existsSync(wt('ch-58-c')), 'S4: no worktree');
    });
    await t.test('A1: a commit origin named that the fetch doesn\'t bring is refused', tmux, () => {
      ticket('ch-42-m');
      const main = git(['rev-parse', 'origin/main'], old);
      const url = git(['config', '--get', 'remote.origin.url'], old);
      const named = path.join(F.base, 'elsewhere-clone');
      git(['clone', '-q', url, named], old);
      git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'only on origin'], named);
      const gone = git(['rev-parse', 'HEAD'], named);
      git(['push', '-q', 'origin', `${gone}:refs/heads/ticket/ch-42-m`], named);
      // origin's branch is moved back between ls-remote and the fetch
      const b = before('git-origin-moves', `*' fetch '*'ticket/ch-42-m'*`, (g) => `'${g}' --git-dir='${url}' update-ref refs/heads/ticket/ch-42-m ${main}`);
      const r = run(old, ['worker', 'ch-42-m'], b.env);
      assert.ok(fs.existsSync(b.said), 'A1: origin moved');
      assert.notEqual(r.status, 0, `A1: refused, not started: ${r.out}`);
      assert.match(r.err, new RegExp(`${gone.slice(0, 8)} did not arrive`), 'A1');
      assert.ok(!fs.existsSync(wt('ch-42-m')), 'A1: no worktree');
    });
    await t.test('P2: a push while the start reads origin, its branch then deleted there, isn\'t set back: the commit is kept', tmux, () => {
      ticket('ch-71-b');
      const url = git(['config', '--get', 'remote.origin.url'], old);
      const first = planted(old, git(['rev-parse', 'origin/main'], old), 'first');
      git(['push', '-q', 'origin', `${first}:refs/heads/ticket/ch-71-b`], old);
      const newer = planted(old, first, 'newer');
      const b = before('git-pushes-2', `*" cat-file -e ${first}"*`, (g) => `'${g}' push -q origin ${newer}:refs/heads/ticket/ch-71-b && '${g}' --git-dir='${url}' update-ref -d refs/heads/ticket/ch-71-b`);
      const r = run(old, ['worker', 'ch-71-b'], b.env);
      assert.ok(fs.existsSync(b.said), 'P2: it was pushed');
      assert.notEqual(git(['for-each-ref', '--format=%(refname)', '--contains', newer], old), '', 'P2: a ref still holds the commit');
      assert.equal(r.status, 0, `P2: started: ${r.err}`);
    });
    await t.test('P5: a push of main while the start reads origin isn\'t set back', tmux, () => {
      ticket('ch-70-a');
      const main = git(['rev-parse', 'origin/main'], old);
      git(['push', '-q', 'origin', `${main}:refs/heads/ticket/ch-70-a`], old);
      const newer = git(['commit-tree', `${main}^{tree}`, '-p', main, '-m', 'main for P5'], old);
      const b = before('git-pushes-main', `*' fetch '*'ticket/ch-70-a'*`, (g) => `'${g}' push -q origin ${newer}:refs/heads/main`);
      const r = run(old, ['worker', 'ch-70-a'], b.env);
      assert.ok(fs.existsSync(b.said), 'P5: it was pushed');
      git(['merge', '-q', '--ff-only', newer], old);
      assert.equal(r.status, 0, `P5: started: ${r.err}`);
      assert.equal(git(['rev-parse', 'refs/remotes/origin/main'], old), newer, 'P5: the tracking ref stays at the push');
    });
    await t.test('P3: a tracking ref that keeps moving refuses the start', tmux, () => {
      ticket('ch-72-c');
      const main = git(['rev-parse', 'origin/main'], old);
      git(['push', '-q', 'origin', `${main}:refs/heads/ticket/ch-72-c`], old);
      const b = before('git-keeps-moving', `*' ls-remote '*'ticket/ch-72-c'*`, (g) => `'${g}' update-ref refs/remotes/origin/ticket/ch-72-c "$('${g}' commit-tree ${main}^{tree} -p ${main} -m "$$")"; false`);
      const r = run(old, ['worker', 'ch-72-c'], b.env);
      assert.notEqual(r.status, 0, `P3: refused, not started: ${r.out}`);
      assert.match(r.err, /origin\/ticket\/ch-72-c here kept moving while it was read/, 'P3');
    });
    await t.test('R1: the launch\'s settings read doesn\'t write home\'s main through a symbolic tracking ref', tmux, () => {
      ticket('ch-84-o');
      git(['commit', '-q', '--allow-empty', '-m', 'main for R1'], old);
      git(['push', '-q', 'origin', 'main'], old);
      git(['branch', 'bystander-8', real], old);
      git(['symbolic-ref', 'refs/remotes/origin/main', 'refs/heads/bystander-8'], old);
      const r = run(old, ['worker', 'ch-84-o'], SUP);
      assert.equal(git(['rev-parse', 'refs/heads/bystander-8'], old), real, 'R1: the branch it names is unmoved');
      assert.equal(r.status, 0, `R1: started: ${r.err}`);
      assert.equal(git(['rev-parse', 'refs/remotes/origin/main'], old), git(['rev-parse', 'HEAD'], old), 'R1: the tracking ref is origin\'s');
    });
    await t.test('R2: home\'s main that keeps moving here while it is read refuses the start', tmux, () => {
      ticket('ch-85-p');
      const main = git(['rev-parse', 'origin/main'], old);
      const b = before('git-main-moves', `*' ls-remote --symref '*`, (g) => `'${g}' update-ref refs/remotes/origin/main "$('${g}' commit-tree ${main}^{tree} -p ${main} -m "$$")"; false`);
      const r = run(old, ['worker', 'ch-85-p'], b.env);
      assert.notEqual(r.status, 0, `R2: refused, not started: ${r.out}`);
      assert.match(r.err, /could not read main from origin \(origin\/main here kept moving while it was read\)/, 'R2');
      git(['update-ref', 'refs/remotes/origin/main', main], old);
    });
    await t.test('R3: a settings read whose main moved once reads origin again and starts', tmux, () => {
      ticket('ch-86-q');
      const main = git(['rev-parse', 'origin/main'], old);
      const b = before('git-main-moves-once', `*' ls-remote --symref '*`, (g) => `'${g}' update-ref refs/remotes/origin/main "$('${g}' commit-tree ${main}^{tree} -p ${main} -m once)"`);
      const r = run(old, ['worker', 'ch-86-q'], b.env);
      assert.ok(fs.existsSync(b.said), 'R3: it moved');
      assert.equal(r.status, 0, `R3: started: ${r.err}`);
      assert.equal(git(['rev-parse', 'HEAD'], wt('ch-86-q')), main, 'R3: from origin\'s main');
    });
    await t.test('R5: a lock left on home\'s origin/main doesn\'t stop a settings read that finds it right', tmux, () => {
      ticket('ch-92-w');
      const lock = path.join(old, '.git/refs/remotes/origin/main.lock');
      write(lock, '');
      let r;
      try { r = run(old, ['worker', 'ch-92-w'], SUP); } finally { fs.rmSync(lock); }
      assert.doesNotMatch(r.err, /could not read main from origin/, 'R5');
    });
    await t.test('R4: a commit origin named for home\'s main that the settings read\'s fetch doesn\'t bring is refused', tmux, () => {
      ticket('ch-87-r');
      const main = git(['rev-parse', 'origin/main'], old);
      const url = git(['config', '--get', 'remote.origin.url'], old);
      const named = path.join(F.base, 'elsewhere-main');
      git(['clone', '-q', url, named], old);
      git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'only on origin'], named);
      const gone = git(['rev-parse', 'HEAD'], named);
      git(['push', '-q', 'origin', 'HEAD:main'], named);
      const b = before('git-origin-main-moves', `*' fetch '*'refs/heads/main'*`, (g) => `'${g}' --git-dir='${url}' update-ref refs/heads/main ${main}`);
      const r = run(old, ['worker', 'ch-87-r'], b.env);
      assert.ok(fs.existsSync(b.said), 'R4: origin moved');
      assert.notEqual(r.status, 0, `R4: refused, not started: ${r.out}`);
      assert.match(r.err, new RegExp(`${gone.slice(0, 8)} did not arrive`), 'R4');
      assert.equal(git(['rev-parse', 'refs/remotes/origin/main'], old), main, 'R4: the tracking ref is as it was');
    });
    await t.test('R6: a lock on home\'s origin/main that git would wait on refuses inside the deadline', tmux, () => {
      ticket('ch-98-c');
      const main = git(['rev-parse', 'origin/main'], old);
      git(['update-ref', 'refs/remotes/origin/main', git(['commit-tree', `${main}^{tree}`, '-p', main, '-m', 'R6'], old)], old);
      git(['config', 'core.filesRefLockTimeout', '-1'], old);
      const lock = path.join(old, '.git/refs/remotes/origin/main.lock');
      write(lock, '');
      const t0 = Date.now();
      let r;
      try { r = run(old, ['worker', 'ch-98-c'], { ...SUP, DEVTEAM_LAUNCH_ORIGIN_MS: '5000' }); } finally {
        fs.rmSync(lock);
        git(['config', '--unset', 'core.filesRefLockTimeout'], old);
        git(['update-ref', 'refs/remotes/origin/main', main], old);
      }
      const took = Date.now() - t0;
      assert.ok(took < 30000, `R6: refused inside the deadline, not after ${took} ms`);
      assert.match(r.err, /could not read main from origin \(it did not answer in time\)/, 'R6');
    });
  } finally { F.done(); }
});
