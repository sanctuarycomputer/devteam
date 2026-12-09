// R12, part: F1 to final-3b F3 (kit-1098 split R12 from test/responder-session.test.mjs; the rest of R12 is in
// test/responder-session-blocks.test.mjs and test/responder-session-nested.test.mjs). The responder's session (kit-103): devteam.mjs responder starts a session that answers the owner's
// thread turns at once, in a window and worktree of its own, with the workers' deny rules and no
// Stop hook; thread reply grows --pending, the owed turns it answers, and the responder's
// "the supervisor has answered this" guard; thread list --waiting --responder is its queue; its
// spend is its own; and responder_command is the owner's alone.
// Run: node --test test/responder-session-planted.links.test.mjs
// kit-1208: responder-session-planted.links: final-4 F5 and final-3b; split from test/responder-session-planted.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NO_TMUX, SUP, plantedStart } from './lib/responder-session-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

// The final reviews' attacks (rulings on final-1 and final-1b): the responder is assumed talked into
// writing anything its worktree and shell reach; nothing it plants may run, or be believed, with the
// supervisor's authority at its next start.
test('R12: what the responder plants does not run at its next start: final-4 F5 and final-3b', { skip: NO_TMUX }, async (t) => {
  const { F, g0, common, stop, fresh, honestStart } = plantedStart(t);

  await t.test("final-4 F5: an ignored symlink is gone before the agent starts, its target untouched, at a start and a --resume; one git doesn't ignore refuses; a tracked one stays", () => {
    fresh();
    const exclude = path.join(common, 'info', 'exclude');
    const had = cliRead(fs.readFileSync, fs, exclude);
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
        assert.equal(cliRead(fs.readFileSync, fs, path.join(target, 'bin'), 'utf8'), 'kept\n', 'its target is untouched');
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
      assert.equal(cliRead(fs.readFileSync, fs, outside, 'utf8'), 'kept\n', 'the outside file is unchanged');
      assert.equal(cliRead(fs.readFileSync, fs, dest, 'utf8'), 'SECRET=seed\n', 'the seed is in place');
      assert.equal(fs.statSync(dest).nlink, 1, 'its own file');
    } finally {
      fs.rmSync(path.join(F.wt, 'r3-seed.env'), { force: true });
      fs.rmSync(source, { force: true });
      F.onMain({ worktree_files: [] });
    }
  });
});
