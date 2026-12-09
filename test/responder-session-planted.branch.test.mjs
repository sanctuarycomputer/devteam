// R12, part: F1 to final-3b F3 (kit-1098 split R12 from test/responder-session.test.mjs; the rest of R12 is in
// test/responder-session-blocks.test.mjs and test/responder-session-nested.test.mjs). The responder's session (kit-103): devteam.mjs responder starts a session that answers the owner's
// thread turns at once, in a window and worktree of its own, with the workers' deny rules and no
// Stop hook; thread reply grows --pending, the owed turns it answers, and the responder's
// "the supervisor has answered this" guard; thread list --waiting --responder is its queue; its
// spend is its own; and responder_command is the owner's alone.
// Run: node --test test/responder-session-planted.branch.test.mjs
// kit-1208: responder-session-planted.branch: final-2b; split from test/responder-session-planted.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { NO_TMUX, SUP, plantedStart, sleep } from './lib/responder-session-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

// The final reviews' attacks (rulings on final-1 and final-1b): the responder is assumed talked into
// writing anything its worktree and shell reach; nothing it plants may run, or be believed, with the
// supervisor's authority at its next start.
test('R12: what the responder plants does not run at its next start: final-2b', { skip: NO_TMUX }, async (t) => {
  const { F, E, g0, fresh, honestStart } = plantedStart(t);

  // a commit of the responder's own, with another command, that was never pushed
  const plantedCommit = () => {
    F.edit({ responder_command: E.cmd });
    F.g(['commit', '-qam', 'planted'], F.old);
    const sha = F.g(['rev-parse', 'HEAD'], F.old);
    F.g(['reset', '-q', '--hard', 'HEAD~1'], F.old);
    return sha;
  };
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
    const pid = Number(cliRead(fs.readFileSync, fs, pidFile, 'utf8'));
    const alive = () => { const st = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim(); return !!st && !st.startsWith('Z'); };
    for (let i = 0; i < 50 && alive(); i++) sleep(100);
    const left = alive();
    if (left) process.kill(pid, 'SIGKILL');
    assert.ok(!left, 'the transport process is gone');
  });
});
