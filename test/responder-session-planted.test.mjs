// R12, part: F1 to final-3b F3 (kit-1098 split R12 from test/responder-session.test.mjs; the rest of R12 is in
// test/responder-session-blocks.test.mjs and test/responder-session-nested.test.mjs). The responder's session (kit-103): devteam.mjs responder starts a session that answers the owner's
// thread turns at once, in a window and worktree of its own, with the workers' deny rules and no
// Stop hook; thread reply grows --pending, the owed turns it answers, and the responder's
// "the supervisor has answered this" guard; thread list --waiting --responder is its queue; its
// spend is its own; and responder_command is the owner's alone.
// Run: node --test test/responder-session-planted.test.mjs
// kit-1208: responder-session-planted: F1, F3 and F4; split from test/responder-session-planted.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NO_TMUX, SUP, plantedStart } from './lib/responder-session-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

// The final reviews' attacks (rulings on final-1 and final-1b): the responder is assumed talked into
// writing anything its worktree and shell reach; nothing it plants may run, or be believed, with the
// supervisor's authority at its next start.
test('R12: what the responder plants does not run at its next start: F1, F3 and F4', { skip: NO_TMUX }, async (t) => {
  const { F, g0, common, fresh, honestStart, script } = plantedStart(t);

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
    const keep = cliRead(fs.readFileSync, fs, dotgit);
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
});
