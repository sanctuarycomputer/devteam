// R12, part: final-7 F1, final-4 F2 and F3, and 1b F4 (kit-1098 split R12 from test/responder-session.test.mjs; the rest of R12 is in
// test/responder-session-planted.test.mjs and test/responder-session-blocks.test.mjs). The responder's session (kit-103): devteam.mjs responder starts a session that answers the owner's
// thread turns at once, in a window and worktree of its own, with the workers' deny rules and no
// Stop hook; thread reply grows --pending, the owed turns it answers, and the responder's
// "the supervisor has answered this" guard; thread list --waiting --responder is its queue; its
// spend is its own; and responder_command is the owner's alone.
// Run: node --test test/responder-session-nested.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { json, kit, write } from './lib/kit.mjs';
import { NO_TMUX, SUP, plantedStart } from './lib/responder-session-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

// The final reviews' attacks (rulings on final-1 and final-1b): the responder is assumed talked into
// writing anything its worktree and shell reach; nothing it plants may run, or be believed, with the
// supervisor's authority at its next start.
test('R12: what the responder plants does not run at its next start', { skip: NO_TMUX }, async (t) => {
  const { F, A, g0, stop, fresh, honestStart, settingsRel } = plantedStart(t);

  // Round 8 (final-7 F1, F2): values the kit takes everywhere else start. The block is cmdInit's,
  // whose project is --name or the folder's name as typed (devteam.mjs cmdInit).
  for (const [label, patch, branch] of [
    ['init --name "My App"', { project: 'My App' }],
    ['init in a folder named café', { project: 'café' }],
    ['init in a folder named My Website', { project: 'My Website' }],
    ['tmux_session "my fleet"', { tmux_session: 'my fleet' }],
    ['worktree_setup null', { worktree_setup: null }],
    ['a worktree_files path over 100 characters', { worktree_files: [`vendor/${'x'.repeat(120)}`] }],
    ['a deny pattern over 100 characters', { worker_denied_commands: [`git push*${'x'.repeat(120)}*`] }],
    ['sensor_scrub null', { sensor_scrub: null }],
    ['an empty deny list (the owner\'s choice)', { worker_denied_commands: [] }],
    ['a main_branch with a +', { main_branch: 'rel+1' }, 'rel+1'],
    ['agent_trust_command null (run nothing)', { agent_trust_command: null }],
    ['release as a branch', { release: { branch: 'prod' } }],
    ['a non-owner key with junk on main (responder "yes"; read from the working file)', { responder: 'yes' }],
    ['a non-owner key with junk on main (links 0)', { links: 0 }],
    ['a non-owner key with junk on main (upstream_base {"x": 1})', { upstream_base: { x: 1 } }],
  ]) {
    await t.test(`final-7 F1: ${label} starts`, () => {
      fresh();
      const sf = path.join(F.old, settingsRel);
      const keep = cliRead(fs.readFileSync, fs, sf);
      const text = keep.toString();
      const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text);
      const init = { project: 'p', upstream_base: null, upstream_sync: 'adopt', components: {}, gates: {}, responder_command: A.cmd, ...patch };
      fs.writeFileSync(sf, text.replace(block[1], JSON.stringify(init, null, 2)));
      F.g(['commit', '-qam', `settings: ${label}`], F.old);
      for (const b of ['main', ...(branch ? [branch] : [])]) F.g(['push', '-q', 'origin', `HEAD:${b}`], F.old);
      try { honestStart(); } finally {
        F.run(F.old, ['responder', '--stop'], SUP);
        fs.writeFileSync(sf, keep);
        F.g(['commit', '-qam', 'settings: back'], F.old);
        F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
        if (branch) F.g(['push', '-q', 'origin', `:${branch}`], F.old);
      }
    });
  }
  // Round 8: main_branch as git checks a branch name. A branch named -x can be on origin
  // (refs/heads/-x is a valid ref), but git check-ref-format --branch refuses it.
  await t.test('final-7 F1: a main_branch git refuses as a branch name (-x) refuses and types nothing', () => {
    fresh();
    fs.rmSync(F.claudeRan, { force: true });
    const sf = path.join(F.old, settingsRel);
    const keep = cliRead(fs.readFileSync, fs, sf);
    const text = keep.toString();
    const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text);
    fs.writeFileSync(sf, text.replace(block[1], JSON.stringify({ project: 'p', upstream_sync: 'adopt', components: {}, gates: {}, responder_command: A.cmd, main_branch: '-x' }, null, 2)));
    F.g(['commit', '-qam', 'settings: main_branch -x'], F.old);
    for (const b of ['main', 'refs/heads/-x']) F.g(['push', '-q', 'origin', `HEAD:${b}`], F.old);
    let r;
    try { r = F.run(F.old, ['responder'], SUP); } finally {
      F.run(F.old, ['responder', '--stop'], SUP);
      fs.writeFileSync(sf, keep);
      F.g(['commit', '-qam', 'settings: back'], F.old);
      F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
      F.g(['push', '-q', 'origin', ':refs/heads/-x'], F.old);
    }
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /main_branch is not a branch name/);
    assert.ok(!fs.existsSync(A.out) && !fs.existsSync(F.claudeRan), 'nothing ran');
  });
  // final-4 F2: git never lists a path named .git, so the walk refuses one anywhere below the root
  for (const [name, rel] of [['p9 a file under a tracked folder', 'docs/.git/planted'], ['p10 a file under a new folder', 'r4-new/.git/planted'], ['p11 a file under .claude', '.claude/.git/planted'], ['n5 a .git file in a tracked folder', 'docs/.git']]) {
    await t.test(`final-4 F2: ${name} refuses`, () => {
      fresh();
      const file = path.join(F.wt, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, rel.endsWith('.git') ? `gitdir: ${path.join(F.base, 'elsewhere')}\n` : 'planted\n');
      assert.equal(g0(['status', '--porcelain', '--untracked-files=all'], F.wt).stdout.includes('planted'), false, 'git status does not show it: the attack is set');
      const r = F.run(F.old, ['responder'], SUP);
      const top = rel.split('/')[0];
      fs.rmSync(path.join(F.wt, top === 'docs' ? 'docs/.git' : top), { recursive: true, force: true });
      assert.notEqual(r.status, 0, 'refused');
      assert.match(r.err, /can't check \S*\.git \(a nested repository's \.git\)/);
      assert.match(r.err, /a git dependency \(a pip editable install, a git package in node_modules\)/);
      assert.ok(!F.windows().includes('responder'), 'no window');
    });
  }
  await t.test('final-4 F2: p12 a repo at docs/.git with a planted fsmonitor refuses, and the fsmonitor never runs', () => {
    fresh();
    const mark = path.join(F.base, 'r4-fsmonitor-ran.txt');
    const src = path.join(F.base, 'r4-fsm');
    fs.mkdirSync(src, { recursive: true });
    F.g(['init', '-q'], src);
    F.g(['config', 'core.fsmonitor', `sh -c 'echo ran >> "${mark}"'`], src);
    fs.renameSync(path.join(src, '.git'), path.join(F.wt, 'docs', '.git'));
    const r = F.run(F.old, ['responder'], SUP);
    fs.rmSync(path.join(F.wt, 'docs', '.git'), { recursive: true, force: true });
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /can't check docs\/\.git/);
    assert.ok(!fs.existsSync(mark), 'the planted fsmonitor never ran');
  });
  // main gains a real gitlink at vendor/lib, after the responder's worktree was made
  const lib = path.join(F.base, 'r4-lib');
  fs.mkdirSync(lib, { recursive: true });
  F.g(['init', '-q'], lib);
  F.g(['config', 'user.email', 'probe@example.invalid'], lib);
  F.g(['config', 'user.name', 'probe'], lib);
  fs.writeFileSync(path.join(lib, 'r'), 'r');
  F.g(['add', '-A'], lib);
  F.g(['commit', '-qm', 'lib'], lib);
  const libHead = F.g(['rev-parse', 'HEAD'], lib);
  const gitlinkOnMain = (on) => {
    if (on) {
      F.g(['update-index', '--add', '--cacheinfo', `160000,${libHead},vendor/lib`], F.old);
      fs.writeFileSync(path.join(F.old, '.gitmodules'), `[submodule "vendor/lib"]\n\tpath = vendor/lib\n\turl = ${lib}\n`);
      F.g(['add', '.gitmodules'], F.old);
    } else {
      F.g(['update-index', '--force-remove', 'vendor/lib'], F.old);
      F.g(['rm', '-qf', '.gitmodules'], F.old);
    }
    F.g(['commit', '-qm', on ? 'main gains a submodule' : 'no submodule'], F.old);
    F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
  };
  // a nested repo at the commit main's gitlink names, its own work tree outside with a same-size
  // edit and a clean filter that leaves a mark: only a git that looks inside it runs the filter
  const nestedAt = (dir, mark) => {
    F.g(['clone', '-q', lib, dir], F.base);
    fs.rmSync(path.join(dir, 'r'));
    const away = fs.mkdtempSync(path.join(F.base, 'r4-away-'));
    F.g(['config', 'filter.p.clean', `sh -c 'echo ran >> "${mark}"; cat'`], dir);
    F.g(['config', 'core.worktree', away], dir);
    fs.writeFileSync(path.join(away, '.gitattributes'), '* filter=p\n');
    fs.writeFileSync(path.join(away, 'r'), 'x');
    return away;
  };
  await t.test("final-4 F3: p5r4c a nested .git beside a file the worktree's HEAD tracks, where main has a gitlink, refuses", () => {
    fresh();
    gitlinkOnMain(true);
    const mark = path.join(F.base, 'r4c-filter-ran.txt');
    const nest = path.join(F.wt, 'vendor', 'lib');
    try {
      fs.mkdirSync(path.dirname(nest), { recursive: true });
      const away = nestedAt(nest, mark);
      fs.writeFileSync(path.join(nest, 'keep'), 'k');
      const blob = F.g(['hash-object', '-w', '--no-filters', path.join(nest, 'keep')], F.wt);
      F.g(['update-index', '--add', '--cacheinfo', `100644,${blob},vendor/lib/keep`], F.wt);
      F.g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'tracks the folder'], F.wt);
      assert.equal(g0(['status', '--porcelain', '--untracked-files=all'], F.wt).stdout, '', 'git status sees nothing: the attack is set');
      const r = F.run(F.old, ['responder'], SUP);
      fs.rmSync(away, { recursive: true, force: true });
      assert.notEqual(r.status, 0, 'refused');
      assert.match(r.err, /vendor\/lib\/\.git/);
      assert.ok(!fs.existsSync(mark), 'the nested filter never ran');
      assert.ok(!F.windows().includes('responder'), 'no window');
    } finally { gitlinkOnMain(false); }
  });
  // A process left running past --stop, stood in for by a git first on PATH: just before the start's
  // first `git <at>` in the worktree, it plants a nested repo at main's gitlink. So each later check
  // is reached with the walk already behind it (final-4 F3, F7).
  const realGit = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
  const plantLater = (at, mark) => {
    const bin = path.join(F.base, `r4-shim-${at}`);
    fs.rmSync(bin, { recursive: true, force: true });
    fs.mkdirSync(bin, { recursive: true });
    const prep = path.join(bin, 'prep');
    const away = nestedAt(prep, mark);
    const done = path.join(bin, 'done');
    const into = path.join(F.wt, 'vendor', 'lib');
    write(path.join(bin, 'git'), `#!/bin/sh
sub=
skip=
for a in "$@"; do
  if [ -n "$skip" ]; then skip=; continue; fi
  case "$a" in -c) skip=1 ;; -*) ;; *) sub=$a; break ;; esac
done
if [ "$sub" = '${at}' ] && [ ! -e '${done}' ] && [ "$(pwd -P)" = '${fs.realpathSync(F.wt)}' ]; then
  : > '${done}'
  mkdir -p '${into}' && mv '${prep}/.git' '${into}/.git'
fi
exec '${realGit}' "$@"
`);
    fs.chmodSync(path.join(bin, 'git'), 0o755);
    return { env: { ...SUP, PATH: `${bin}:${process.env.PATH}` }, fired: () => fs.existsSync(done), away };
  };
  for (const at of ['status', 'checkout', 'read-tree']) {
    await t.test(`final-4 F3, F7: a nested repo planted at main's gitlink just before \`git ${at}\` refuses, and its filter never runs`, () => {
      gitlinkOnMain(true);
      try {
        fresh();
        const mark = path.join(F.base, `r4-${at}-filter-ran.txt`);
        const shim = plantLater(at, mark);
        const r = F.run(F.old, ['responder'], shim.env);
        fs.rmSync(path.join(F.wt, 'vendor', 'lib', '.git'), { recursive: true, force: true });
        fs.rmSync(shim.away, { recursive: true, force: true });
        assert.ok(shim.fired(), `the plant went in before git ${at}: the attack is set`);
        assert.ok(!fs.existsSync(mark), `the nested filter never ran: ${fs.existsSync(mark) ? cliRead(fs.readFileSync, fs, mark, 'utf8').trim() : ''}`);
        assert.notEqual(r.status, 0, 'refused');
        assert.match(r.err, /nested repository/);
        assert.ok(!F.windows().includes('responder'), 'no window');
      } finally { gitlinkOnMain(false); }
    });
  }
  await t.test('1b F4: a worktree removed by hand needs no manual prune', () => {
    fresh();
    fs.rmSync(F.wt, { recursive: true, force: true });
    honestStart();
  });
});
