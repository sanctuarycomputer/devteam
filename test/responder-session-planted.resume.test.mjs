// R12, part: F1 to final-3b F3 (kit-1098 split R12 from test/responder-session.test.mjs; the rest of R12 is in
// test/responder-session-blocks.test.mjs and test/responder-session-nested.test.mjs). The responder's session (kit-103): devteam.mjs responder starts a session that answers the owner's
// thread turns at once, in a window and worktree of its own, with the workers' deny rules and no
// Stop hook; thread reply grows --pending, the owed turns it answers, and the responder's
// "the supervisor has answered this" guard; thread list --waiting --responder is its queue; its
// spend is its own; and responder_command is the owner's alone.
// Run: node --test test/responder-session-planted.resume.test.mjs
// kit-1208: responder-session-planted.resume: 1b F1, 1b F3 and final-2; split from test/responder-session-planted.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NO_TMUX, SUP, plantedStart, sleep } from './lib/responder-session-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

// The final reviews' attacks (rulings on final-1 and final-1b): the responder is assumed talked into
// writing anything its worktree and shell reach; nothing it plants may run, or be believed, with the
// supervisor's authority at its next start.
test('R12: what the responder plants does not run at its next start: 1b F1, 1b F3 and final-2', { skip: NO_TMUX }, async (t) => {
  const { F, A, g0, common, stop, fresh, honestStart } = plantedStart(t);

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
    assert.equal(cliRead(fs.readFileSync, fs, path.join(F.wt, 'seeded.env'), 'utf8'), 'A=1\n');
    // a link planted at that path is no seeded file: refused, and what it points at is not written
    const target = path.join(F.base, 'link-target.txt');
    fs.writeFileSync(target, 'kept\n');
    fs.rmSync(path.join(F.wt, 'seeded.env'));
    fs.symlinkSync(target, path.join(F.wt, 'seeded.env'));
    const r = F.run(F.old, ['responder'], SUP);
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /can't check seeded\.env/);
    assert.equal(cliRead(fs.readFileSync, fs, target, 'utf8'), 'kept\n');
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
});
