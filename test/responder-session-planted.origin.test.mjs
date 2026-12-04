// R12, part: F1 to final-3b F3 (kit-1098 split R12 from test/responder-session.test.mjs; the rest of R12 is in
// test/responder-session-blocks.test.mjs and test/responder-session-nested.test.mjs). The responder's session (kit-103): devteam.mjs responder starts a session that answers the owner's
// thread turns at once, in a window and worktree of its own, with the workers' deny rules and no
// Stop hook; thread reply grows --pending, the owed turns it answers, and the responder's
// "the supervisor has answered this" guard; thread list --waiting --responder is its queue; its
// spend is its own; and responder_command is the owner's alone.
// Run: node --test test/responder-session-planted.origin.test.mjs
// kit-1208: responder-session-planted.origin: F5, F6 and F8; split from test/responder-session-planted.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NO_TMUX, SUP, plantedStart } from './lib/responder-session-fixture.mjs';

// The final reviews' attacks (rulings on final-1 and final-1b): the responder is assumed talked into
// writing anything its worktree and shell reach; nothing it plants may run, or be believed, with the
// supervisor's authority at its next start.
test('R12: what the responder plants does not run at its next start: F5, F6 and F8', { skip: NO_TMUX }, async (t) => {
  const { F, E, g0, common, fresh, honestStart, script } = plantedStart(t);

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
});
