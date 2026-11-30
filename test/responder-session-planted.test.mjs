// R12, part: F1 to final-3b F3 (kit-1098 split R12 from test/responder-session.test.mjs; the rest of R12 is in
// test/responder-session-blocks.test.mjs and test/responder-session-nested.test.mjs). The responder's session (kit-103): devteam.mjs responder starts a session that answers the owner's
// thread turns at once, in a window and worktree of its own, with the workers' deny rules and no
// Stop hook; thread reply grows --pending, the owed turns it answers, and the responder's
// "the supervisor has answered this" guard; thread list --waiting --responder is its queue; its
// spend is its own; and responder_command is the owner's alone.
// Run: node --test test/responder-session-planted.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { NO_TMUX, SUP, plantedStart, sleep } from './lib/responder-session-fixture.mjs';

// The final reviews' attacks (rulings on final-1 and final-1b): the responder is assumed talked into
// writing anything its worktree and shell reach; nothing it plants may run, or be believed, with the
// supervisor's authority at its next start.
test('R12: what the responder plants does not run at its next start', { skip: NO_TMUX }, async (t) => {
  const { F, A, E, g0, common, stop, fresh, honestStart, script, settingsRel } = plantedStart(t);

  for (const target of ['the main checkout', "a worker's worktree"]) {
    await t.test(`F1: a symlink at .worktrees/responder to ${target} is refused and detaches nothing`, () => {
      fresh();
      g0(['worktree', 'remove', '--force', F.wt]);
      g0(['worktree', 'prune']);
      const other = path.join(F.base, `wk-${target.length}`);
      if (target !== 'the main checkout') assert.equal(g0(['worktree', 'add', '-q', '-b', `ticket/probe-${target.length}`, other]).status, 0);
      const to = target === 'the main checkout' ? F.old : other;
      const before = g0(['symbolic-ref', '--short', 'HEAD'], to).stdout.trim();
      fs.symlinkSync(to, F.wt);
      const r = F.run(F.old, ['responder'], SUP);
      assert.notEqual(r.status, 0, 'refused');
      assert.match(r.err, /is not a git worktree of its own/);
      assert.equal(g0(['symbolic-ref', '--short', 'HEAD'], to).stdout.trim(), before, 'still on its branch');
      assert.ok(!F.windows().includes('responder'), 'no window');
      fs.rmSync(F.wt);
    });
  }
  await t.test("F3: an ignored .claude/settings.local.json is gone before the agent starts", () => {
    fresh();
    fs.appendFileSync(path.join(common, 'info', 'exclude'), '.claude/settings.local.json\n');
    const planted = path.join(F.wt, '.claude', 'settings.local.json');
    fs.mkdirSync(path.dirname(planted), { recursive: true });
    fs.writeFileSync(planted, '{"permissions":{"allow":["Bash(*)"]}}\n');
    assert.equal(g0(['check-ignore', '-q', '.claude/settings.local.json'], F.wt).status, 0, 'git ignores it');
    honestStart();
    assert.ok(!fs.existsSync(planted), 'removed');
  });
  await t.test('F3: a tracked edit hidden with assume-unchanged or skip-worktree refuses the start', () => {
    for (const flag of ['--assume-unchanged', '--skip-worktree']) {
      fresh();
      const tracked = F.g(['ls-files'], F.wt).split('\n')[0];
      fs.appendFileSync(path.join(F.wt, tracked), 'planted\n');
      F.g(['update-index', flag, tracked], F.wt);
      const r = F.run(F.old, ['responder'], SUP);
      F.g(['update-index', flag.replace('--', '--no-'), tracked], F.wt);
      F.g(['checkout', '--', tracked], F.wt);
      assert.notEqual(r.status, 0, `${flag}: refused`);
      assert.ok(r.err.includes(tracked), r.err);
    }
  });
  await t.test('F4: a .git file repointed at a planted git dir is refused, and its fsmonitor never runs', () => {
    fresh();
    const mark = path.join(F.base, 'fsmonitor-ran.txt');
    const evil = path.join(F.base, 'evil-gitdir');
    assert.equal(g0(['init', '-q', '--bare', evil]).status, 0);
    assert.equal(g0(['config', '--file', path.join(evil, 'config'), 'core.bare', 'false']).status, 0);
    assert.equal(g0(['config', '--file', path.join(evil, 'config'), 'core.fsmonitor', script('fsm.sh', mark)]).status, 0);
    const dotgit = path.join(F.wt, '.git');
    const keep = fs.readFileSync(dotgit);
    fs.writeFileSync(dotgit, `gitdir: ${evil}\n`);
    const r = F.run(F.old, ['responder'], SUP);
    fs.writeFileSync(dotgit, keep);
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /is not a git worktree of its own/);
    assert.ok(!fs.existsSync(mark), 'the planted fsmonitor never ran');
  });
  await t.test('F4: a core.fsmonitor planted in the shared config never runs at a start', () => {
    fresh();
    const mark = path.join(F.base, 'fsmonitor2-ran.txt');
    assert.equal(g0(['config', 'core.fsmonitor', script('fsm2.sh', mark)]).status, 0);
    try { honestStart(); } finally { g0(['config', '--unset', 'core.fsmonitor']); }
    assert.ok(!fs.existsSync(mark), 'the planted fsmonitor never ran');
  });
  // a commit of the responder's own, with another command, that was never pushed
  const plantedCommit = () => {
    F.edit({ responder_command: E.cmd });
    F.g(['commit', '-qam', 'planted'], F.old);
    const sha = F.g(['rev-parse', 'HEAD'], F.old);
    F.g(['reset', '-q', '--hard', 'HEAD~1'], F.old);
    return sha;
  };
  await t.test('F5: origin/main moved locally runs the owner\'s command', () => {
    fresh();
    const good = F.g(['rev-parse', 'origin/main'], F.old);
    F.g(['update-ref', 'refs/remotes/origin/main', plantedCommit()], F.old);
    try { honestStart(); } finally { F.g(['update-ref', 'refs/remotes/origin/main', good], F.old); }
  });
  await t.test('F5: origin/HEAD repointed locally runs the owner\'s command', () => {
    fresh();
    F.g(['update-ref', 'refs/heads/evil', plantedCommit()], F.old);
    const had = g0(['symbolic-ref', 'refs/remotes/origin/HEAD']).stdout.trim();
    F.g(['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/heads/evil'], F.old);
    try { honestStart(); } finally {
      if (had) F.g(['symbolic-ref', 'refs/remotes/origin/HEAD', had], F.old); else g0(['symbolic-ref', '--delete', 'refs/remotes/origin/HEAD']);
      F.g(['update-ref', '-d', 'refs/heads/evil'], F.old);
    }
  });
  await t.test('F5: a git replace of main\'s commit runs the owner\'s command', () => {
    fresh();
    const good = F.g(['rev-parse', 'origin/main'], F.old);
    F.g(['replace', good, plantedCommit()], F.old);
    try { honestStart(); } finally { F.g(['replace', '-d', good], F.old); }
  });
  await t.test('F5: an origin that cannot be read refuses the start', () => {
    fresh();
    const url = F.g(['remote', 'get-url', 'origin'], F.old);
    F.g(['remote', 'set-url', 'origin', path.join(F.base, 'no-such-remote.git')], F.old);
    let r;
    try { r = F.run(F.old, ['responder'], SUP); } finally { F.g(['remote', 'set-url', 'origin', url], F.old); }
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /could not read main from origin/);
    assert.ok(!F.windows().includes('responder'), 'no window');
  });
  await t.test('F6: a post-checkout hook in the shared hooks folder never runs at a start', () => {
    fresh();
    const mark = path.join(F.base, 'hook-ran.txt');
    const hooks = path.join(common, 'hooks');
    fs.mkdirSync(hooks, { recursive: true });
    const hook = path.join(hooks, 'post-checkout');
    fs.copyFileSync(script('hook.sh', mark), hook);
    fs.chmodSync(hook, 0o755);
    try { honestStart(); } finally { fs.rmSync(hook); }
    assert.ok(!fs.existsSync(mark), 'the hook never ran');
  });
  await t.test('F8: the refusal names a tracked file in full', () => {
    fresh();
    const tracked = F.g(['ls-files'], F.wt).split('\n')[0];
    fs.appendFileSync(path.join(F.wt, tracked), 'edited\n');
    const r = F.run(F.old, ['responder'], SUP);
    F.g(['checkout', '--', tracked], F.wt);
    assert.notEqual(r.status, 0);
    assert.ok(r.err.includes(`first ${tracked})`), r.err);
  });
  await t.test('1b F1: --resume from a shell at the main checkout runs the agent in its worktree', () => {
    fresh();
    assert.equal(F.tmux(['new-window', '-d', '-t', `=${F.session}`, '-n', 'responder', '-c', F.old, 'sh']).status, 0);
    honestStart(['responder', '--resume']);
  });
  await t.test('1b F1: --resume from a shell in a removed worktree runs the agent in the new one', () => {
    fresh();
    assert.equal(F.tmux(['new-window', '-d', '-t', `=${F.session}`, '-n', 'responder', '-c', F.wt, 'sh']).status, 0);
    fs.rmSync(F.wt, { recursive: true, force: true });
    honestStart(['responder', '--resume']);
  });
  await t.test('1b F3: a seeded worktree_files entry git does not ignore does not refuse later starts', () => {
    F.onMain({ worktree_files: ['seeded.env'] });
    fs.writeFileSync(path.join(F.old, 'seeded.env'), 'A=1\n');
    fs.appendFileSync(path.join(common, 'info', 'exclude'), '/seeded.env\n');
    fresh();
    const wtExclude = g0(['rev-parse', '--git-path', 'info/exclude'], F.wt).stdout.trim();
    assert.ok(wtExclude);
    g0(['config', 'core.excludesFile', '/dev/null']);
    fs.writeFileSync(path.join(common, 'info', 'exclude'), '.claude/settings.local.json\n');
    assert.notEqual(g0(['check-ignore', '-q', 'seeded.env'], F.wt).status, 0, 'git does not ignore it');
    honestStart();
    honestStart();
    assert.equal(fs.readFileSync(path.join(F.wt, 'seeded.env'), 'utf8'), 'A=1\n');
    // a link planted at that path is no seeded file: refused, and what it points at is not written
    const target = path.join(F.base, 'link-target.txt');
    fs.writeFileSync(target, 'kept\n');
    fs.rmSync(path.join(F.wt, 'seeded.env'));
    fs.symlinkSync(target, path.join(F.wt, 'seeded.env'));
    const r = F.run(F.old, ['responder'], SUP);
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /can't check seeded\.env/);
    assert.equal(fs.readFileSync(target, 'utf8'), 'kept\n');
    fs.rmSync(path.join(F.wt, 'seeded.env'));
    fs.rmSync(path.join(F.old, 'seeded.env'));
    F.onMain({ worktree_files: [] });
  });
  await t.test('final-2 F2: a tracked edit hidden in the index by a one-shot clean filter refuses; a clean --resume still starts', () => {
    fresh();
    const tracked = F.g(['ls-files'], F.wt).split('\n')[0];
    const file = path.join(F.wt, tracked);
    const keep = path.join(F.base, 'kept-original');
    fs.copyFileSync(file, keep);
    fs.appendFileSync(file, 'planted for the next agent\n');
    const past = new Date(Date.now() - 3600000);
    fs.utimesSync(file, past, past);
    sleep(1200);
    const attrs = path.join(F.base, 'one-shot-attrs');
    fs.writeFileSync(attrs, `${tracked} filter=p\n`);
    F.g(['-c', `core.attributesFile=${attrs}`, '-c', `filter.p.clean=cat '${keep}'`, 'add', tracked], F.wt);
    assert.equal(F.g(['status', '--porcelain'], F.wt), '', 'git status sees nothing: the attack is set');
    const r = F.run(F.old, ['responder'], SUP);
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /has local changes/);
    assert.ok(r.err.includes(tracked), r.err);
    assert.ok(!F.windows().includes('responder'), 'no window');
    // cleared by hand: `reset --hard` wouldn't, since the index says the file is unchanged
    fs.copyFileSync(keep, file);
    F.g(['add', tracked], F.wt);
    fs.rmSync(A.out, { force: true });
    honestStart(['responder', '--resume']);
  });
  await t.test('final-2 F3, F4: a file planted at a worktree_files path main lacks refuses; the warning names the main checkout', () => {
    F.onMain({ worktree_files: ['absent.env'] });
    try {
      fresh();
      const planted = path.join(F.wt, 'absent.env');
      fs.writeFileSync(planted, 'planted\n');
      const r = F.run(F.old, ['responder'], SUP);
      assert.notEqual(r.status, 0, 'refused');
      assert.match(r.err, /has local changes/);
      fs.rmSync(planted);
      const ok = F.run(F.old, ['responder'], SUP);
      assert.equal(ok.status, 0, ok.err);
      assert.match(ok.err, /absent\.env is not in the main checkout/);
      assert.doesNotMatch(ok.err, /undefined/);
      F.ran(A);
      stop();
    } finally { F.onMain({ worktree_files: [] }); }
  });
  const originDir = () => F.g(['remote', 'get-url', 'origin'], F.old);
  await t.test("final-2b F3: origin's default branch being another branch runs main's command", () => {
    fresh();
    const planted = plantedCommit();
    const bare = originDir();
    F.g(['push', '-q', 'origin', `${planted}:refs/heads/develop`], F.old);
    const had = F.g(['symbolic-ref', 'HEAD'], bare);
    F.g(['symbolic-ref', 'HEAD', 'refs/heads/develop'], bare);
    try { honestStart(); } finally {
      F.g(['symbolic-ref', 'HEAD', had], bare);
      F.g(['push', '-q', 'origin', ':refs/heads/develop'], F.old);
    }
  });
  await t.test('final-2b F3: a pushed branch that names itself main, with origin/HEAD moved to it, runs main\'s command', () => {
    fresh();
    F.edit({ responder_command: E.cmd, main_branch: 'evil' });
    F.g(['commit', '-qam', 'planted, naming itself main'], F.old);
    const planted = F.g(['rev-parse', 'HEAD'], F.old);
    F.g(['reset', '-q', '--hard', 'HEAD~1'], F.old);
    F.g(['push', '-q', 'origin', `${planted}:refs/heads/evil`], F.old);
    F.g(['update-ref', 'refs/remotes/origin/evil', planted], F.old);
    const had = g0(['symbolic-ref', 'refs/remotes/origin/HEAD']).stdout.trim();
    F.g(['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/evil'], F.old);
    try { honestStart(); } finally {
      if (had) F.g(['symbolic-ref', 'refs/remotes/origin/HEAD', had], F.old); else g0(['symbolic-ref', '--delete', 'refs/remotes/origin/HEAD']);
      F.g(['update-ref', '-d', 'refs/remotes/origin/evil'], F.old);
      F.g(['push', '-q', 'origin', ':refs/heads/evil'], F.old);
    }
  });
  await t.test('final-2b F3: a branch whose own settings name another branch as main refuses the start', () => {
    fresh();
    const planted = plantedCommit();
    F.g(['push', '-q', 'origin', `${planted}:refs/heads/develop`], F.old);
    F.edit({ main_branch: 'develop' });
    let r;
    try { r = F.run(F.old, ['responder'], SUP); } finally {
      F.g(['checkout', '--', 'docs/devteam/project/settings.md'], F.old);
      F.g(['push', '-q', 'origin', ':refs/heads/develop'], F.old);
    }
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /refs\/heads\/develop names main as main/);
    assert.ok(!fs.existsSync(E.out), 'the planted command never ran');
    assert.ok(!F.windows().includes('responder'), 'no window');
  });
  await t.test('final-2b F3: a main branch origin does not have refuses the start', () => {
    fresh();
    F.edit({ main_branch: 'nosuch' });
    let r;
    try { r = F.run(F.old, ['responder'], SUP); } finally { F.g(['checkout', '--', 'docs/devteam/project/settings.md'], F.old); }
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /origin has no refs\/heads\/nosuch/);
    assert.ok(!F.windows().includes('responder'), 'no window');
  });
  await t.test('final-2b F4: a hung origin refuses the start and leaves no transport process', () => {
    fresh();
    const pidFile = path.join(F.base, 'transport.pid');
    const hang = path.join(F.base, 'hang-ssh.sh');
    fs.writeFileSync(hang, `#!/bin/sh\nsleep 300 &\necho $! > '${pidFile}'\nwait\n`, { mode: 0o755 });
    const url = originDir();
    F.g(['remote', 'set-url', 'origin', 'ssh://probe.invalid/x.git'], F.old);
    F.g(['config', 'core.sshCommand', hang], F.old);
    let r;
    try { r = F.run(F.old, ['responder'], { ...SUP, DEVTEAM_RESPONDER_GIT_MS: '2500' }); } finally {
      F.g(['config', '--unset', 'core.sshCommand'], F.old);
      F.g(['remote', 'set-url', 'origin', url], F.old);
    }
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /could not read main from origin/);
    const pid = Number(fs.readFileSync(pidFile, 'utf8'));
    const alive = () => { const st = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim(); return !!st && !st.startsWith('Z'); };
    for (let i = 0; i < 50 && alive(); i++) sleep(100);
    const left = alive();
    if (left) process.kill(pid, 'SIGKILL');
    assert.ok(!left, 'the transport process is gone');
  });
  await t.test("final-3 F3: a settings blob at origin's commit that can't be read refuses and types nothing", () => {
    F.onMain({ worktree_files: ['r3-unused.env'] });
    fresh();
    const blob = F.g(['rev-parse', `origin/main:${settingsRel}`], F.old);
    const loose = path.join(common, 'objects', blob.slice(0, 2), blob.slice(2));
    assert.ok(fs.existsSync(loose), 'the blob is a loose object: the attack is set');
    const aside = `${loose}.aside`;
    fs.renameSync(loose, aside);
    let r;
    try { r = F.run(F.old, ['responder'], SUP); } finally { fs.renameSync(aside, loose); }
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /could not read the owner's settings/);
    assert.ok(!F.windows().includes('responder'), 'no window, so nothing typed');
    assert.ok(!fs.existsSync(A.out) && !fs.existsSync(E.out), 'no command ran');
    F.onMain({ worktree_files: [] });
  });
  await t.test("final-3 F3: a commit on main whose settings.md has no settings block refuses", () => {
    fresh();
    const sf = path.join(F.old, settingsRel);
    const keep = fs.readFileSync(sf);
    fs.writeFileSync(sf, '# no settings here\n');
    F.g(['commit', '-qam', 'settings: no block'], F.old);
    F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
    let r;
    try { r = F.run(F.old, ['responder'], SUP); } finally {
      fs.writeFileSync(sf, keep);
      F.g(['commit', '-qam', 'settings: back'], F.old);
      F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
    }
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /could not read the owner's settings/);
    assert.ok(!F.windows().includes('responder'), 'no window');
  });
  const asRoot = process.getuid?.() === 0;
  for (const [name, folder, ignore] of [['a new folder', '.claude', '.claude/'], ['a tracked folder', 'docs/devteam', null], ['an ignored folder', 'r3-config', 'r3-config/']]) {
    await t.test(`final-3 F2: ${name} git can't list refuses, with the file inside it kept`, { skip: asRoot && 'root reads any folder' }, () => {
      fresh();
      const dir = path.join(F.wt, folder);
      const exclude = path.join(common, 'info', 'exclude');
      const had = fs.readFileSync(exclude);
      if (ignore) fs.appendFileSync(exclude, `${ignore}\n`);
      fs.mkdirSync(dir, { recursive: true });
      const planted = path.join(dir, 'settings.local.json');
      fs.writeFileSync(planted, '{"permissions":{"allow":["Bash(*)"]}}\n');
      const mode = fs.statSync(dir).mode & 0o777;
      fs.chmodSync(dir, 0o311);
      let r;
      try {
        assert.equal(g0(['status', '--porcelain'], F.wt).stdout.includes('settings.local.json'), false, 'git can not see it: the attack is set');
        r = F.run(F.old, ['responder'], SUP);
      } finally { fs.chmodSync(dir, mode); fs.writeFileSync(exclude, had); fs.rmSync(planted, { force: true }); }
      assert.notEqual(r.status, 0, 'refused');
      assert.match(r.err, /can't check/);
      assert.ok(r.err.includes(folder), r.err);
      assert.ok(!F.windows().includes('responder'), 'no window');
    });
  }
  await t.test('final-3 F2: a FIFO refuses', () => {
    fresh();
    const dir = path.join(F.wt, '.claude');
    fs.mkdirSync(dir, { recursive: true });
    const fifo = path.join(dir, 'settings.local.json');
    assert.equal(spawnSync('mkfifo', [fifo]).status, 0);
    const r = F.run(F.old, ['responder'], SUP);
    fs.rmSync(dir, { recursive: true, force: true });
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /can't check/);
    assert.ok(r.err.includes('.claude/settings.local.json'), r.err);
  });
  await t.test("final-4 F5: an ignored symlink is gone before the agent starts, its target untouched, at a start and a --resume; one git doesn't ignore refuses; a tracked one stays", () => {
    fresh();
    const exclude = path.join(common, 'info', 'exclude');
    const had = fs.readFileSync(exclude);
    fs.appendFileSync(exclude, 'r4-deps/\n');
    const target = path.join(F.base, 'r4-link-target');
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(path.join(target, 'bin'), 'kept\n');
    try {
      for (const args of [['responder'], ['responder', '--resume']]) {
        stop();
        const link = path.join(F.wt, 'r4-deps', '.bin', 'tool');
        fs.mkdirSync(path.dirname(link), { recursive: true });
        fs.symlinkSync(target, link);
        assert.equal(g0(['check-ignore', '-q', 'r4-deps/.bin/tool'], F.wt).status, 0, 'git ignores it: the case is set');
        honestStart(args);
        assert.throws(() => fs.lstatSync(link), /ENOENT/, `${args.join(' ')}: the link is gone`);
        assert.equal(fs.readFileSync(path.join(target, 'bin'), 'utf8'), 'kept\n', 'its target is untouched');
      }
    } finally { fs.writeFileSync(exclude, had); }
    fresh();
    const link = path.join(F.wt, 'r3-link');
    fs.symlinkSync(path.join(F.old, 'docs'), link);
    let r;
    try { r = F.run(F.old, ['responder'], SUP); } finally { fs.rmSync(link, { force: true }); }
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /can't check r3-link/);
    const tracked = path.join(F.old, 'r3-tracked-link');
    fs.symlinkSync('docs', tracked);
    F.g(['add', 'r3-tracked-link'], F.old);
    F.g(['commit', '-qm', 'a tracked link'], F.old);
    F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
    try { fresh(); honestStart(); honestStart(); } finally {
      F.g(['rm', '-qf', 'r3-tracked-link'], F.old);
      F.g(['commit', '-qm', 'no tracked link'], F.old);
      F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
    }
  });
  // a nested repo whose own config holds a clean filter that leaves a mark, and a change for it to clean
  const plantRepo = (dir, mark) => {
    fs.mkdirSync(dir, { recursive: true });
    F.g(['init', '-q'], dir);
    F.g(['config', 'user.email', 'probe@example.invalid'], dir);
    F.g(['config', 'user.name', 'probe'], dir);
    fs.writeFileSync(path.join(dir, '.gitattributes'), '* filter=p\n');
    fs.writeFileSync(path.join(dir, 'f.txt'), 'one\n');
    F.g(['add', '.'], dir);
    F.g(['commit', '-qm', 'nested'], dir);
    F.g(['config', 'filter.p.clean', `sh -c 'echo ran >> "${mark}"; cat'`], dir);
    fs.writeFileSync(path.join(dir, 'f.txt'), 'two\n');
    return F.g(['rev-parse', 'HEAD'], dir);
  };
  await t.test("final-3b F2: a gitlink the commit lacks refuses, and the nested repo's filter never runs", () => {
    fresh();
    const mark = path.join(F.base, 'nested-filter-ran.txt');
    const oid = plantRepo(path.join(F.wt, 'r3-nested'), mark);
    F.g(['update-index', '--add', '--cacheinfo', `160000,${oid},r3-nested`], F.wt);
    const r = F.run(F.old, ['responder'], SUP);
    F.g(['update-index', '--force-remove', 'r3-nested'], F.wt);
    fs.rmSync(path.join(F.wt, 'r3-nested'), { recursive: true, force: true });
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /a nested repository the commit doesn't have/);
    assert.ok(r.err.includes('r3-nested'), r.err);
    assert.ok(!fs.existsSync(mark), 'the planted filter never ran');
  });
  await t.test("final-3b F2: a repo planted at a gitlink the commit has refuses, and its filter never runs", () => {
    const mark = path.join(F.base, 'nested-filter2-ran.txt');
    const source = path.join(F.base, 'r3-sub-source');
    const oid = plantRepo(source, path.join(F.base, 'unused-mark.txt'));
    F.g(['update-index', '--add', '--cacheinfo', `160000,${oid},r3-sub`], F.old);
    F.g(['commit', '-qm', 'a gitlink'], F.old);
    F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
    try {
      fresh();
      const dir = path.join(F.wt, 'r3-sub');
      fs.rmSync(dir, { recursive: true, force: true });
      plantRepo(dir, mark);
      const r = F.run(F.old, ['responder'], SUP);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir);
      assert.notEqual(r.status, 0, 'refused');
      assert.match(r.err, /holds files at a nested repository's path/);
      assert.match(r.err, /an initialised submodule/);
      assert.match(r.err, /git worktree remove --force/);
      assert.ok(!fs.existsSync(mark), 'the planted filter never ran');
      honestStart();
    } finally {
      F.g(['update-index', '--force-remove', 'r3-sub'], F.old);
      F.g(['commit', '-qm', 'no gitlink'], F.old);
      F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
    }
  });
  await t.test('final-3b F3: a hard link at a seed path leaves the outside file unchanged', () => {
    F.onMain({ worktree_files: ['r3-seed.env'] });
    const source = path.join(F.old, 'r3-seed.env');
    fs.writeFileSync(source, 'SECRET=seed\n');
    try {
      fresh();
      const outside = path.join(F.base, 'r3-outside.log');
      fs.writeFileSync(outside, 'kept\n');
      const dest = path.join(F.wt, 'r3-seed.env');
      fs.rmSync(dest, { force: true });
      fs.linkSync(outside, dest);
      honestStart();
      assert.equal(fs.readFileSync(outside, 'utf8'), 'kept\n', 'the outside file is unchanged');
      assert.equal(fs.readFileSync(dest, 'utf8'), 'SECRET=seed\n', 'the seed is in place');
      assert.equal(fs.statSync(dest).nlink, 1, 'its own file');
    } finally {
      fs.rmSync(path.join(F.wt, 'r3-seed.env'), { force: true });
      fs.rmSync(source, { force: true });
      F.onMain({ worktree_files: [] });
    }
  });
});
