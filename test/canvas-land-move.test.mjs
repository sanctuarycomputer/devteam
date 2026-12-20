// kit-1240: canvas land after the push (C13: the steps C10f-C10w), each in a scratch project with a bare remote and
// gh stubbed and a git on PATH that acts once the push is made; split from test/canvas-land.test.mjs so each file
// stays well inside CI's watchdog (a-20261207-104219771-supervisor). A canvas is an artifact folder holding
// canvas.json on its own chore branch, chore-canvas-<slug>, in .worktrees/chore-canvas-<slug> (design-canvas,
// "Landing"). No test here is a measured canvas test (contracts/canvas.md §13): their names are C<n>.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture, write } from './lib/kit.mjs';
import { runNode } from './lib/cli.mjs';
import { staticPage } from '../docs/devteam/scripts/canvas.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const ART = 'docs/devteam/project/artifacts';
const BR = 'chore-canvas-demo';

// a project, the supervisor's commands from its main checkout, and gh stubbed: it logs each call,
// answers pr list from a file (empty: no open PR) and pr create with a URL
function project(name, { forge = 'github', from = null } = {}) {
  const F = from ? copyOf(from, name) : fleetFixture(name);
  const { old, g } = F;
  if (!from) {
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "git"', `"forge": "${forge}"`));
    g(['add', '-A'], old);
    g(['commit', '-qm', `forge ${forge}`], old);
    g(['push', '-q', 'origin', 'main'], old);
  }
  const bin = path.join(F.base, 'bin');
  const ghLog = path.join(F.base, 'gh.log');
  const openPr = path.join(F.base, 'open-pr');
  if (!from) write(openPr, '');
  // pr create, as real gh, finds the repository in origin's url as git reads it here (kit-1240 spec-2 F3)
  const originUrl = g(['config', '--get', 'remote.origin.url'], old);
  write(path.join(bin, 'gh'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${ghLog}'\nif [ "$1 $2" = "pr list" ]; then cat '${openPr}'; exit 0; fi\nif [ "$1 $2" = "pr create" ]; then if [ "$(git remote get-url origin)" != '${originUrl}' ]; then echo 'none of the git remotes configured for this repository point to a known GitHub host' >&2; exit 1; fi; echo https://github.com/acme/demo/pull/7; exit 0; fi\nexit 1\n`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  const ENV = { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  const run = (args, cwd = old, role = ENV) => { const r = F.run(cwd, args, role); return { ...r, text: `${r.out}\n${r.err}` }; };
  const wt = path.join(old, '.worktrees', BR);
  const dir = path.join(wt, ART, 'demo');
  const doc = () => JSON.parse(cliRead(fs.readFileSync, fs, path.join(dir, 'canvas.json'), 'utf8'));
  const remoteTip = () => g(['ls-remote', 'origin', `refs/heads/${BR}`], old).split('\t')[0] || null;
  const mainTip = () => { g(['fetch', '-q', 'origin', 'main'], old); return g(['rev-parse', 'origin/main'], old); };
  const head = () => g(['rev-parse', 'HEAD'], wt);
  const ghCalls = () => { try { return cliRead(fs.readFileSync, fs, ghLog, 'utf8'); } catch { return ''; } };
  const landedMark = path.join(old, 'docs/devteam/run/canvas/demo.landed');
  const make = () => { const r = run(['canvas', 'new', 'demo', '--title', 'Demo canvas', '--summary', 'A canvas to test with']); assert.equal(r.status, 0, `canvas new\n${r.text}`); return r; };
  // a session's edit: the page renamed, written, committed and pushed on the branch
  const sessionEdit = (n) => { const d = doc(); d.rev += 1; d.pages[0].name = `Page ${n}`; fs.writeFileSync(path.join(dir, 'canvas.json'), `${JSON.stringify(d, null, 2)}\n`); g(['commit', '-qam', `canvas demo: rev ${d.rev}`], wt); g(['push', '-q', 'origin', BR], wt); };
  // main merges the branch as merge --chore does: a merge commit, or a squash
  const mergeIn = (how) => {
    g(['fetch', '-q', 'origin'], old);
    if (how === 'merge') g(['merge', '-q', '--no-ff', '-m', `Merge ${BR}`, `origin/${BR}`], old);
    else { g(['merge', '-q', '--squash', `origin/${BR}`], old); g(['commit', '-qm', `${BR} (squashed)`], old); }
    g(['push', '-q', 'origin', 'main'], old);
  };
  const tidy = () => g(['worktree', 'remove', '--force', wt], old);
  return { ...F, ENV, run, wt, dir, doc, remoteTip, mainTip, head, ghCalls, openPr, landedMark, make, sessionEdit, mergeIn, tidy, fleet: F };
}

// a copy of project T's folder (kit-1615): the same commits, refs, worktree, run files and gh log, under a folder
// of its own, by its real path (git names a worktree's folders so). Origin's url and the worktree's two links are
// pointed at the copy, written as git writes them (git worktree repair, run from a copy, rewrites the original's
// links instead), and its indexes refreshed; each is asserted, so a copy that isn't a project of its own fails
// before its case runs, and is removed. T's commands run it, with T's env: its Claude and Codex folders and its tmux
// folder (CLAUDE_CONFIG_DIR, CODEX_HOME, TMUX_TMPDIR); done removes it
function copyOf(T, name) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-' + name + '-')));
  const drop = () => { if (!process.env.DEVTEAM_TEST_KEEP) fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); };
  const { home, env, run, ok, g } = T.fleet;
  const F = { base, org: path.join(base, 'origin.git'), old: path.join(base, 'old'), neu: path.join(base, 'new'), home, env, run, ok, g, done: drop };
  try {
    fs.cpSync(T.base, base, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true });
    F.g(['remote', 'set-url', 'origin', F.org], F.old);
    assert.equal(F.g(['config', '--get', 'remote.origin.url'], F.old), F.org, "the copy's origin is its own");
    // the worktree's .git names its admin folder, whose gitdir names it back
    const wtDir = path.join(F.old, '.worktrees', BR);
    const adm = path.join(F.old, '.git', 'worktrees', BR);
    fs.writeFileSync(path.join(wtDir, '.git'), 'gitdir: ' + adm + '\n');
    fs.writeFileSync(path.join(adm, 'gitdir'), path.join(wtDir, '.git') + '\n');
    assert.equal(F.g(['rev-parse', '--absolute-git-dir'], wtDir), adm, "the copy's worktree is its own");
    // the copied files are new inodes: each index is refreshed, as a checkout leaves it, so git's plumbing (land's
    // diff-index) reads no file as changed that isn't
    for (const d of [F.old, wtDir]) {
      spawnSync('git', ['update-index', '-q', '--refresh'], { cwd: d });
      assert.equal(spawnSync('git', ['diff-files', '--quiet'], { cwd: d }).status, 0, 'copy of ' + T.base + ': ' + d + ' clean once refreshed');
    }
  } catch (e) { drop(); throw e; }
  return F;
}

// kit-1240: canvas land. The commit it pushes is built in canvas's scratch repository from the canvas
// folder as it is on disk, on origin's main read by sha, with that main as its one parent: nothing of the
// branch's history reaches origin, and its tree differs from main's under the folder alone.
const renamePage = (P, name) => { const d = P.doc(); d.rev += 1; d.pages[0].name = name; fs.writeFileSync(path.join(P.dir, 'canvas.json'), `${JSON.stringify(d, null, 2)}\n`); return d; };
// origin's branch, read in the bare repository itself (no remote config of the checkout's in the way)
const orgTip = (P) => { try { return P.g(['rev-parse', '--verify', '-q', `refs/heads/${BR}`], P.org); } catch { return null; } };
const orgHas = (P, obj) => { try { P.g(['cat-file', '-e', obj], P.org); return true; } catch { return false; } };
const creates = (P) => (P.ghCalls().match(/^pr create/gm) ?? []).length;
// a refusal: it said so, and nothing moved (origin's branch, the mark, the PRs, the worktree's head)
const refusedLand = (P, label, args, re, env = null) => {
  const tip = orgTip(P);
  const prs = creates(P);
  const head = P.head();
  const markWas = fs.existsSync(P.landedMark) ? cliRead(fs.readFileSync, fs, P.landedMark, 'utf8') : null;
  const r = env ? P.run(['canvas', 'land', 'demo', ...args], P.old, env) : P.run(['canvas', 'land', 'demo', ...args]);
  assert.notEqual(r.status, 0, `${label}: refused\n${r.text}`);
  assert.match(r.text, re, `${label}: it says why\n${r.text}`);
  assert.equal(orgTip(P), tip, `${label}: nothing pushed`);
  assert.equal(fs.existsSync(P.landedMark) ? cliRead(fs.readFileSync, fs, P.landedMark, 'utf8') : null, markWas, `${label}: the landed mark as it was`);
  assert.equal(creates(P), prs, `${label}: no PR`);
  assert.equal(P.head(), head, `${label}: the worktree's head unchanged`);
  return r;
};
// a land that works: the commit on origin's branch, its one parent origin's main
const landsOn = (P, label, args = [], env = null) => {
  const main = P.g(['rev-parse', 'refs/heads/main'], P.org);
  const r = env ? P.run(['canvas', 'land', 'demo', ...args], P.old, env) : P.run(['canvas', 'land', 'demo', ...args]);
  assert.equal(r.status, 0, `${label}: canvas land\n${r.text}`);
  const tip = orgTip(P);
  assert.deepEqual(P.g(['rev-list', '--parents', '-n', '1', tip], P.org).split(' ').slice(1), [main], `${label}: one parent, origin's main`);
  return { r, tip, main };
};
const realGitT = () => process.env.PATH.split(path.delimiter).map((x) => path.join(x, 'git')).find((f) => fs.existsSync(f));
const MIDWAY = [['MERGE_HEAD', 'a merge', false], ['CHERRY_PICK_HEAD', 'a cherry-pick', false], ['REVERT_HEAD', 'a revert', false], ['rebase-merge', 'a rebase', true], ['rebase-apply', 'a rebase or git am', true], ['sequencer', 'a cherry-pick or revert sequence', true], ['index.lock', 'a git holding the index (index.lock)', false]];
const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const plantMidway = (adm, f, dir, sha) => { if (dir) fs.mkdirSync(path.join(adm, f)); else fs.writeFileSync(path.join(adm, f), `${sha}\n`); };
const reopen = (P) => { fs.writeFileSync(P.openPr, ''); const r = P.run(['canvas', 'edit', 'demo', '--reopen']); assert.equal(r.status, 0, `reopen\n${r.text}`); };

test('C13: after the push, the worktree is read again right before the move, which is a compare-and-swap of the branch; any change since land read it is left, landed (C10f-C10w)', (t) => {
  // C10f, C10g: the two checks after the push, reached by a git on PATH that acts once the push is made (final-4 F2):
  // C10f fills a path origin's main has added with an ignored file; C10g edits a tracked file outside the folder and
  // marks it assume-unchanged. Each: landed, the worktree left where it was, the file or the edit kept
  const realGit = process.env.PATH.split(path.delimiter).map((x) => path.join(x, 'git')).find((f) => fs.existsSync(f));
  // the project each case starts from, made once (kit-1615): the canvas, and a session's edit pushed; each case
  // runs on a copy of it
  const T = project('canvas-land-move');
  t.after(() => T.done());
  T.make();
  T.sessionEdit(1);
  const afterPush = (label, setup, act, re, kept, headStays = true, on = 'push', landed = false) => {
    const Q = project(`canvas-land-${label}`, { from: T });
    try {
      setup(Q);
      renamePage(Q, `After the push ${label}`);
      const bin = path.join(Q.base, 'pbin');
      const done = path.join(Q.base, 'p.done');
      const pushed = path.join(Q.base, 'p.pushed');
      const actSh = path.join(Q.base, 'act.sh');
      fs.writeFileSync(actSh, act(Q));
      write(path.join(bin, 'git'), `#!/bin/sh\nsub=""; skip=0\nfor a in "$@"; do\n  if [ $skip = 1 ]; then skip=0; continue; fi\n  case "$a" in -c|-C) skip=1;; -*) ;; *) sub="$a"; break;; esac\ndone\n'${realGit}' "$@"; st=$?\nif [ "$sub" = push ] && [ $st = 0 ]; then : > '${pushed}'; fi\nif [ "$sub" = '${on}' ] && [ $st = 0 ] && [ -e '${pushed}' ] && [ ! -e '${done}' ]; then echo done > '${done}'; sh '${actSh}'; fi\nexit $st\n`);
      fs.chmodSync(path.join(bin, 'git'), 0o755);
      const headWas = Q.head();
      const tipWas = orgTip(Q);
      const r = Q.run(['canvas', 'land', 'demo'], Q.old, { ...Q.ENV, PATH: `${bin}${path.delimiter}${Q.ENV.PATH}` });
      assert.ok(fs.existsSync(done), `${label}: the git on PATH acted after the push, at its ${on}\n${r.text}`);
      if (landed) assert.equal(r.status, 0, `${label}: landed and moved\n${r.text}`);
      else assert.notEqual(r.status, 0, `${label}: it says it stopped\n${r.text}`);
      assert.match(r.text, typeof re === 'function' ? re(Q) : re, `${label}: it says why\n${r.text}`);
      assert.notEqual(orgTip(Q), tipWas, `${label}: landed, pushed`);
      if (landed) assert.equal(Q.head(), orgTip(Q), `${label}: the worktree moved to the landed commit`);
      else if (headStays) assert.equal(Q.head(), headWas, `${label}: the worktree left where it was`);
      kept(Q, headWas);
    } finally { Q.done(); }
  };
  const bare = `env -u GIT_DIR -u GIT_WORK_TREE -u GIT_COMMON_DIR -u GIT_INDEX_FILE '${realGit}'`;
  afterPush('late-main', (Q) => {
    fs.appendFileSync(path.join(Q.old, '.git', 'info', 'exclude'), 'late-notes.txt\n');
    const mainWas = Q.g(['rev-parse', 'refs/heads/main'], Q.org);
    const idx = path.join(Q.base, 'idx-late');
    const env = { ...process.env, GIT_INDEX_FILE: idx };
    const bl = spawnSync('git', ['hash-object', '-w', '--stdin'], { cwd: Q.old, input: 'main\'s late notes\n', encoding: 'utf8' }).stdout.trim();
    spawnSync('git', ['read-tree', mainWas], { cwd: Q.old, env });
    spawnSync('git', ['update-index', '--add', '--cacheinfo', `100644,${bl},late-notes.txt`], { cwd: Q.old, env });
    const tree = spawnSync('git', ['write-tree'], { cwd: Q.old, env, encoding: 'utf8' }).stdout.trim();
    Q.g(['push', '-q', 'origin', `${Q.g(['commit-tree', tree, '-p', mainWas, '-m', 'main adds late-notes.txt'], Q.old)}:refs/heads/main`], Q.old);
  }, (Q) => `printf 'my late notes\\n' > '${path.join(Q.wt, 'late-notes.txt')}'\n`,
  /landed at [0-9a-f]{40}, but \.worktrees\/chore-canvas-demo now holds late-notes\.txt where the landed commit has a file/,
  (Q) => assert.equal(cliRead(fs.readFileSync, fs, path.join(Q.wt, 'late-notes.txt'), 'utf8'), 'my late notes\n', 'C10f the ignored notes kept'));
  let marked = null;
  afterPush('late-mark', (Q) => { marked = Q.g(['ls-files'], Q.wt).split('\n').find((f) => f && !f.startsWith(`${ART}/`)); }, (Q) =>
    `printf 'a late edit\\n' >> '${path.join(Q.wt, marked)}'\n${bare} -C '${Q.wt}' update-index --assume-unchanged -- '${marked}'\n`,
  /landed at [0-9a-f]{40}, but \.worktrees\/chore-canvas-demo now marks .* outside/,
  (Q) => assert.match(cliRead(fs.readFileSync, fs, path.join(Q.wt, marked), 'utf8'), /a late edit\n$/, 'C10g the edit kept'));
  // C10h, C10i: the worktree moved on after the push (final-5b F1): a commit there, outside the folder, and a
  // checkout of another branch. Each: landed, and left as it was made; no commit dropped, no other branch moved
  const g = (Q) => `${bare} -C '${Q.wt}' -c user.name=late -c user.email=late@example.invalid`;
  afterPush('late-commit', () => {}, (Q) =>
    `printf 'committed late\\n' > '${path.join(Q.wt, 'late-outside.txt')}'\n${g(Q)} add -- late-outside.txt\n${g(Q)} commit -q --no-verify -m 'a late commit'\n`,
  /landed at [0-9a-f]{40}, but \.worktrees\/chore-canvas-demo is now on chore-canvas-demo at [0-9a-f]{40}, not chore-canvas-demo at [0-9a-f]{40} as land read it, so it is left where it was/,
  (Q, headWas) => {
    assert.equal(Q.g(['log', '-1', '--format=%s'], Q.wt), 'a late commit', 'C10h the late commit is the head still');
    assert.equal(Q.g(['rev-parse', 'HEAD^'], Q.wt), headWas, 'C10h on the head land read');
    assert.equal(cliRead(fs.readFileSync, fs, path.join(Q.wt, 'late-outside.txt'), 'utf8'), 'committed late\n', 'C10h its file kept');
  }, false);
  afterPush('late-checkout', () => {}, (Q) => `${g(Q)} checkout -q -b other-branch\n`,
  /landed at [0-9a-f]{40}, but \.worktrees\/chore-canvas-demo is now on other-branch at [0-9a-f]{40}, not chore-canvas-demo at/,
  (Q, headWas) => {
    assert.equal(Q.g(['symbolic-ref', 'HEAD'], Q.wt), 'refs/heads/other-branch', 'C10i still on the branch checked out');
    assert.equal(Q.g(['rev-parse', 'refs/heads/other-branch'], Q.wt), headWas, 'C10i the other branch not moved');
    assert.equal(Q.g(['rev-parse', `refs/heads/${BR}`], Q.wt), headWas, 'C10i the canvas branch left where land read it');
  });
  // C10j-C10m: written at the main checkout's fetch after the push, the last step before the worktree is read again
  // (final-6 F1, F2; final-6b F1, F3): a session's save in the folder (with a mark on a folder file, kept), an edit
  // outside it, a staged new file outside it, a url only the worktree's config sets. Each: landed, left as it was
  const late = /landed at [0-9a-f]{40}, but \.worktrees\/chore-canvas-demo /;
  const artRel = `${ART}/demo/artifact.json`;
  afterPush('late-save', (Q) => Q.g(['update-index', '--assume-unchanged', artRel], Q.wt), (Q) => `printf ' ' >> '${path.join(Q.wt, ART, 'demo', 'canvas.json')}'\n`,
  new RegExp(`${late.source}changed after land read it \\(${ART}/demo/ is not as landed: a save since\\?\\), so it is left where it was`),
  (Q) => {
    assert.match(cliRead(fs.readFileSync, fs, path.join(Q.wt, ART, 'demo', 'canvas.json'), 'utf8'), / $/, 'C10j the save kept');
    assert.equal(spawnSync('git', ['ls-files', '-v', '--', artRel], { cwd: Q.wt, encoding: 'utf8' }).stdout.trim(), `h ${artRel}`, 'C10j the folder\'s mark kept');
  }, true, 'fetch');
  let outsideRel = null;
  afterPush('late-edit', (Q) => { outsideRel = Q.g(['ls-files'], Q.wt).split('\n').find((f) => f && !f.startsWith(`${ART}/`)); }, (Q) => `printf 'a late edit\\n' >> '${path.join(Q.wt, outsideRel)}'\n`,
  () => new RegExp(`${late.source}changed after land read it \\(${outsideRel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\), so it is left where it was`),
  (Q) => assert.match(cliRead(fs.readFileSync, fs, path.join(Q.wt, outsideRel), 'utf8'), /a late edit\n$/, 'C10k the edit kept'), true, 'fetch');
  afterPush('late-staged', () => {}, (Q) => `printf 'staged late\\n' > '${path.join(Q.wt, 'staged-late.txt')}'\n${bare} -C '${Q.wt}' add -- staged-late.txt\n`,
  new RegExp(`${late.source}changed after land read it \\(staged-late\\.txt\\), so it is left where it was`),
  (Q) => {
    assert.equal(cliRead(fs.readFileSync, fs, path.join(Q.wt, 'staged-late.txt'), 'utf8'), 'staged late\n', 'C10l the file kept');
    assert.equal(Q.g(['ls-files', '--', 'staged-late.txt'], Q.wt), 'staged-late.txt', 'C10l still staged');
  }, true, 'fetch');
  afterPush('late-config', (Q) => Q.g(['config', 'extensions.worktreeConfig', 'true'], Q.old), (Q) => `${bare} -C '${Q.wt}' config --worktree url.https://late.invalid/.insteadOf https://example.invalid/\n`,
  new RegExp(`${late.source}now sets url\\.https://late\\.invalid/\\.insteadof in its own config, which this checkout's doesn't, so it is left where it was`),
  (Q) => assert.equal(Q.g(['config', '--worktree', '--get', 'url.https://late.invalid/.insteadOf'], Q.wt), 'https://example.invalid/', 'C10m the key kept'), true, 'fetch');
  // C10n, C10o: a commit at the post-push status, then at the post-push diff-tree, after the head was read again:
  // the move is compare-and-swap, so the branch keeps the commit, left as made (final-7 F1)
  for (const [label, at] of [['late-commit-status', 'status'], ['late-commit-difftree', 'diff-tree']]) {
    afterPush(label, () => {}, (Q) =>
      `printf 'committed late\\n' > '${path.join(Q.wt, 'late-outside.txt')}'\n${g(Q)} add -- late-outside.txt\n${g(Q)} commit -q --no-verify -m 'a late commit'\n`,
    /landed at [0-9a-f]{40}, but \.worktrees\/chore-canvas-demo is now on chore-canvas-demo at [0-9a-f]{40}, not chore-canvas-demo at [0-9a-f]{40} as land read it, so it is left where it was/,
    (Q, headWas) => {
      assert.equal(Q.g(['log', '-1', '--format=%s'], Q.wt), 'a late commit', `${label} the late commit is the head still`);
      assert.equal(Q.g(['rev-parse', 'HEAD^'], Q.wt), headWas, `${label} on the head land read`);
      assert.equal(cliRead(fs.readFileSync, fs, path.join(Q.wt, 'late-outside.txt'), 'utf8'), 'committed late\n', `${label} its file kept`);
    }, false, at);
  }
  // C10p: a save in the folder at the post-push diff-tree, after the folder was read again: land lands and moves,
  // writing nothing in the folder, so the save is kept, a change against the landed commit (final-7 F1)
  afterPush('late-save-moved', () => {}, (Q) => `printf ' ' >> '${path.join(Q.wt, ART, 'demo', 'canvas.json')}'\n`,
  /canvas demo: landed at [0-9a-f]{40}; read-only until merged/,
  (Q) => {
    assert.match(cliRead(fs.readFileSync, fs, path.join(Q.wt, ART, 'demo', 'canvas.json'), 'utf8'), / $/, 'C10p the save kept');
    assert.equal(Q.g(['status', '--porcelain', '--untracked-files=all'], Q.wt), `M ${ART}/demo/canvas.json`, 'C10p the save alone differs from the landed commit (the line trimmed)');
  }, false, 'diff-tree', true);
  // C10q: a tracked file outside the folder that origin's main changed, edited at the post-push diff-tree: the move
  // would write over it, so it is left, as git reset --keep would (final-7b F1)
  let mainRel = null;
  afterPush('late-main-edit', (Q) => {
    mainRel = Q.g(['ls-files'], Q.wt).split('\n').find((f) => f && !f.startsWith(`${ART}/`));
    const mainWas = Q.g(['rev-parse', 'refs/heads/main'], Q.org);
    const idx = path.join(Q.base, 'idx-main-edit');
    const env = { ...process.env, GIT_INDEX_FILE: idx };
    const bl = spawnSync('git', ['hash-object', '-w', '--stdin'], { cwd: Q.old, input: 'main changed this\n', encoding: 'utf8' }).stdout.trim();
    spawnSync('git', ['read-tree', mainWas], { cwd: Q.old, env });
    spawnSync('git', ['update-index', '--cacheinfo', `100644,${bl},${mainRel}`], { cwd: Q.old, env });
    const tree = spawnSync('git', ['write-tree'], { cwd: Q.old, env, encoding: 'utf8' }).stdout.trim();
    Q.g(['push', '-q', 'origin', `${Q.g(['commit-tree', tree, '-p', mainWas, '-m', `main changes ${mainRel}`], Q.old)}:refs/heads/main`], Q.old);
  }, (Q) => `printf 'a late edit\\n' >> '${path.join(Q.wt, mainRel)}'\n`,
  () => new RegExp(`${late.source}changed after land read it \\(${mainRel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\), so it is left where it was`),
  (Q) => assert.match(cliRead(fs.readFileSync, fs, path.join(Q.wt, mainRel), 'utf8'), /a late edit\n$/, 'C10q the edit kept'), true, 'diff-tree');
  // C10q2, C10q3: the same edit, staged (git add), to a file origin's main changed and to one it deleted: judged
  // against the head land read, index and disk both, it is left, never written over or removed (final-11b F1)
  const mainMoves = (Q, label, del) => {
    mainRel = Q.g(['ls-files'], Q.wt).split('\n').find((f) => f && !f.startsWith(`${ART}/`));
    const mainWas = Q.g(['rev-parse', 'refs/heads/main'], Q.org);
    const idx = path.join(Q.base, `idx-${label}`);
    const env = { ...process.env, GIT_INDEX_FILE: idx };
    spawnSync('git', ['read-tree', mainWas], { cwd: Q.old, env });
    if (del) spawnSync('git', ['update-index', '--force-remove', '--', mainRel], { cwd: Q.old, env });
    else spawnSync('git', ['update-index', '--cacheinfo', `100644,${spawnSync('git', ['hash-object', '-w', '--stdin'], { cwd: Q.old, input: 'main changed this\n', encoding: 'utf8' }).stdout.trim()},${mainRel}`], { cwd: Q.old, env });
    const tree = spawnSync('git', ['write-tree'], { cwd: Q.old, env, encoding: 'utf8' }).stdout.trim();
    Q.g(['push', '-q', 'origin', `${Q.g(['commit-tree', tree, '-p', mainWas, '-m', `main ${del ? 'deletes' : 'changes'} ${mainRel}`], Q.old)}:refs/heads/main`], Q.old);
  };
  for (const [label, del] of [['late-main-staged', false], ['late-main-deleted-staged', true]]) {
    afterPush(label, (Q) => mainMoves(Q, label, del), (Q) => `printf 'a late edit\\n' >> '${path.join(Q.wt, mainRel)}'\n${bare} -C '${Q.wt}' add -- '${mainRel}'\n`,
    () => new RegExp(`${late.source}changed after land read it \\(${reEsc(mainRel)}\\), so it is left where it was`),
    (Q) => {
      assert.match(cliRead(fs.readFileSync, fs, path.join(Q.wt, mainRel), 'utf8'), /a late edit\n$/, `${label} the edit kept on disk`);
      assert.match(Q.g(['show', `:${mainRel}`], Q.wt), /a late edit$/, `${label} and staged`);
    }, true, 'diff-tree');
  }
  // C10x, C10y: a FIFO named .gitattributes put at the worktree's root after the push, at the main checkout's fetch
  // (before the reads, which the 130 s kill bounds) and at the post-push diff-tree (after them): both caught by the check right before the swap: left, the FIFO as found (final-13b F1)
  for (const [label, at] of [['late-fifo', 'fetch'], ['late-fifo-last', 'diff-tree']]) {
    afterPush(label, () => {}, (Q) => `mkfifo '${path.join(Q.wt, '.gitattributes')}'\n`,
    new RegExp(`${late.source}now holds \\.gitattributes, not a regular file \\(git would wait on it for good\\), so it is left where it was: remove it`),
    (Q) => { assert.ok(fs.lstatSync(path.join(Q.wt, '.gitattributes')).isFIFO(), `${label} the FIFO as found`); fs.rmSync(path.join(Q.wt, '.gitattributes')); }, true, at);
  }
  // C10w: a stale lock on the branch's ref: update-ref fails, the branch where land read it; land says the update
  // failed, as git says it, not that the branch moved (final-11 F3)
  let lockAt = null;
  afterPush('ref-lock', (Q) => { lockAt = path.join(path.resolve(Q.wt, Q.g(['rev-parse', '--git-common-dir'], Q.wt)), 'refs', 'heads', `${BR}.lock`); }, () => `: > '${lockAt}'\n`,
  new RegExp(`${late.source}couldn't be moved: git update-ref failed \\([^)]*${BR}\\.lock[^)]*\\), so it is left where it was: clear what stops it`),
  () => { assert.ok(fs.existsSync(lockAt), 'C10w the lock left as found'); fs.rmSync(lockAt, { force: true }); }, true, 'fetch');
  // C10s: a failure after the swap (an index.lock appears at the update-ref): the branch is at the landed commit,
  // its index and files are not, and land says so, with a way that keeps a save; no bare reset --hard, once
  // (final-8b F2, final-8 M1)
  let adm = null;
  afterPush('after-swap', (Q) => { adm = Q.g(['rev-parse', '--absolute-git-dir'], Q.wt); }, (Q) =>
    `: > '${path.join(adm, 'index.lock')}'\nprintf ' ' >> '${path.join(Q.wt, ART, 'demo', 'canvas.json')}'\n`,
  /^(?![\s\S]*reset --hard)(?=[\s\S]*\.worktrees\/chore-canvas-demo: as said above)[\s\S]*landed at [0-9a-f]{40} and chore-canvas-demo moved to it, but \.worktrees\/chore-canvas-demo's index and files did not follow[\s\S]*read-tree --reset [0-9a-f]{40}, then git -C \.worktrees\/chore-canvas-demo checkout -- \. ':\(exclude\)/,
  (Q) => {
    fs.rmSync(path.join(adm, 'index.lock'), { force: true });
    assert.match(cliRead(fs.readFileSync, fs, path.join(Q.wt, ART, 'demo', 'canvas.json'), 'utf8'), / $/, 'C10s the save kept');
  }, false, 'update-ref');
  // C10t: a merge started after the push (MERGE_HEAD written at the main checkout's fetch): the move would keep it,
  // so it is left, the merge's state kept (final-9b F1)
  let admT = null;
  // every state git keeps, planted at once and each named, so dropping any one from the list shows (final-10 F1)
  afterPush('late-merge', (Q) => { admT = Q.g(['rev-parse', '--absolute-git-dir'], Q.wt); }, (Q) =>
    MIDWAY.map(([f, , dir]) => (dir ? `mkdir '${path.join(admT, f)}'\n` : `${bare} -C '${Q.wt}' rev-parse HEAD > '${path.join(admT, f)}'\n`)).join(''),
  new RegExp(`${late.source}is now midway \\(${MIDWAY.map(([, w]) => reEsc(w)).join(', ')}\\), so it is left where it was`),
  () => { for (const [f] of MIDWAY) assert.ok(fs.existsSync(path.join(admT, f)), `C10t ${f} kept`); }, true, 'fetch');
  // C10v: main deleted a file in a folder that is swapped for a link to a folder outside the worktree once the files
  // are written: land removes nothing through the link (the outside file kept) and names the path (final-10b 5)
  let linkRel = null;
  let outsideDir = null;
  afterPush('link-swap', (Q) => {
    linkRel = Q.g(['ls-files'], Q.wt).split('\n').find((f) => f.includes('/') && !f.startsWith(`${ART}/`) && !`${ART}/`.startsWith(`${path.dirname(f)}/`));
    outsideDir = path.join(Q.base, 'outside');
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.writeFileSync(path.join(outsideDir, path.basename(linkRel)), 'outside the worktree\n');
    const mainWas = Q.g(['rev-parse', 'refs/heads/main'], Q.org);
    const idx = path.join(Q.base, 'idx-link');
    const env = { ...process.env, GIT_INDEX_FILE: idx };
    spawnSync('git', ['read-tree', mainWas], { cwd: Q.old, env });
    spawnSync('git', ['update-index', '--force-remove', '--', linkRel], { cwd: Q.old, env });
    const tree = spawnSync('git', ['write-tree'], { cwd: Q.old, env, encoding: 'utf8' }).stdout.trim();
    Q.g(['push', '-q', 'origin', `${Q.g(['commit-tree', tree, '-p', mainWas, '-m', `main deletes ${linkRel}`], Q.old)}:refs/heads/main`], Q.old);
  }, (Q) => `mv '${path.join(Q.wt, path.dirname(linkRel))}' '${path.join(Q.base, 'moved-away')}'\nln -s '${outsideDir}' '${path.join(Q.wt, path.dirname(linkRel))}'\n`,
  () => new RegExp(`Main deleted ${linkRel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, which land couldn't remove`),
  () => assert.equal(cliRead(fs.readFileSync, fs, path.join(outsideDir, path.basename(linkRel)), 'utf8'), 'outside the worktree\n', 'C10v the file outside the worktree kept'),
  false, 'checkout-index', true);
  // C10u: a commit made during the move, after read-tree: the head is read once more and land says so, with the way
  // to put the index back on it (final-9 M1)
  afterPush('commit-during-move', () => {}, (Q) => `${g(Q)} commit -q --no-verify --allow-empty -m 'a commit during the move'\n`,
  /landed at [0-9a-f]{40} and \.worktrees\/chore-canvas-demo's files moved to it, but its head is now chore-canvas-demo at [0-9a-f]{40}, a commit made during the move, and its index holds the landed tree: git -C \.worktrees\/chore-canvas-demo read-tree --reset HEAD puts the index back/,
  (Q) => {
    assert.equal(Q.g(['log', '-1', '--format=%s'], Q.wt), 'a commit during the move', 'C10u the commit kept');
    assert.equal(Q.g(['rev-parse', 'HEAD^'], Q.wt), orgTip(Q), 'C10u on the landed commit');
  }, false, 'read-tree');
});

// kit-1376: land's worktree git under its deadline, and the caller's environment (kit-1240 final-14 M1-M2, final-14b
// M1-M4). The deadline is DEVTEAM_CANVAS_GIT_MS here (130 s by default), so a planted hang costs seconds: 10 s, far above the ms each git before the planted hang takes, on a loaded runner too (spec-1 F8)
test('C14: a worktree git land kills leaves no lock and no git behind (a killed status, a wrapping git, land itself ended), a folder land can\'t list and a caller\'s object folder are refused before anything is made, and a caller\'s config pair is no difference of the worktree\'s', () => {
  const P = project('canvas-land-c14');
  const pids = path.join(P.base, 'c14.pids');
  const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  // gone, or a zombie no one has reaped yet
  const gone = (pid) => { try { process.kill(pid, 0); } catch { return true; } return /Z/.test(spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout ?? ''); };
  const until = (f, ms) => { const end = Date.now() + ms; while (!f() && Date.now() < end) sleep(100); return f(); };
  const planted = () => (fs.existsSync(pids) ? cliRead(fs.readFileSync, fs, pids, 'utf8') : '').split('\n').filter(Boolean).map(Number);
  try {
    P.make();
    P.sessionEdit(1);
    renamePage(P, 'C14');
    const adm = path.resolve(P.wt, P.g(['rev-parse', '--git-dir'], P.wt));
    const FAST = { ...P.ENV, DEVTEAM_CANVAS_GIT_MS: '10000' };
    // a git on PATH that, for the worktree's status alone (land's own git: GIT_COMMON_DIR set), does what c14.mode says:
    // wrap runs the real git as its child, as a wrapper that doesn't exec would; lock takes the worktree's index.lock
    // and waits; end runs the real git, then ends land itself (its parent) with SIGKILL
    const bin = path.join(P.base, 'c14bin');
    const mode = path.join(P.base, 'c14.mode');
    const realGit = realGitT();
    write(path.join(bin, 'git'), `#!/bin/sh\nsub=""; skip=0\nfor a in "$@"; do\n  if [ $skip = 1 ]; then skip=0; continue; fi\n  case "$a" in -c|-C) skip=1;; -*) ;; *) sub="$a"; break;; esac\ndone\nif [ "$sub" = status ] && [ -n "$GIT_COMMON_DIR" ] && [ -e '${mode}' ]; then\n  case "$(cat '${mode}')" in\n    wrap) '${realGit}' "$@" & echo $! >> '${pids}'; wait $!; exit $? ;;\n    lock) : > '${path.join(adm, 'index.lock')}'; exec sleep 120 ;;\n    end) '${realGit}' "$@" & echo $! >> '${pids}'; kill -9 $PPID; wait $!; exit $? ;;\n  esac\nfi\nexec '${realGit}' "$@"\n`);
    fs.chmodSync(path.join(bin, 'git'), 0o755);
    const WRAP = { ...FAST, PATH: `${bin}${path.delimiter}${P.ENV.PATH}` };
    // a FIFO .gitignore in an untracked folder: the oddAttrs check doesn't look for one, and status waits on it
    const hang = path.join(P.wt, 'c14-hang');
    const plantHang = () => { fs.mkdirSync(hang, { recursive: true }); assert.equal(spawnSync('mkfifo', [path.join(hang, '.gitignore')]).status, 0, 'C14 mkfifo .gitignore'); };

    // DW4: the caller's GIT_OBJECT_DIRECTORY, refused before anything is made (final-14b M3)
    const objs = path.join(P.base, 'c14-objects');
    fs.mkdirSync(objs);
    refusedLand(P, 'C14 a caller\'s GIT_OBJECT_DIRECTORY', [], /canvas land: your environment sets GIT_OBJECT_DIRECTORY .*Nothing landed/, { ...P.ENV, GIT_OBJECT_DIRECTORY: objs });

    // DW2: a FIFO .gitattributes in a folder land can enter but not list, beside a tracked file status reads: refused
    // by name before anything is made, not by the kill (final-14b M1); as root the folder lists, and the FIFO is named
    const shutRel = path.dirname(P.g(['ls-files'], P.wt).split('\n').find((f) => f.includes('/') && !f.startsWith(`${ART}/`) && !`${ART}/`.startsWith(`${path.dirname(f)}/`)));
    const shut = path.join(P.wt, shutRel);
    assert.equal(spawnSync('mkfifo', [path.join(shut, '.gitattributes')]).status, 0, 'C14 mkfifo .gitattributes');
    for (const f of fs.readdirSync(shut)) if (f !== '.gitattributes') fs.utimesSync(path.join(shut, f), new Date(), new Date(Date.now() + 60000));
    fs.chmodSync(shut, 0o300);
    const asRoot = process.getuid?.() === 0;
    try {
      refusedLand(P, 'C14 a folder land can\'t list', [], asRoot ? new RegExp(`holds ${reEsc(shutRel)}/\\.gitattributes, not a regular file`) : new RegExp(`canvas land: \\.worktrees/${BR} holds ${reEsc(shutRel)}/, a folder land can't list: .*Nothing landed`), FAST);
    } finally { fs.chmodSync(shut, 0o755); fs.rmSync(path.join(shut, '.gitattributes'), { force: true }); }

    // DW1: a git land kills that left the worktree's index.lock is named, where git keeps it (final-14 M1)
    const lock = path.join(adm, 'index.lock');
    fs.writeFileSync(mode, 'lock');
    refusedLand(P, 'C14 a killed git\'s lock', [], new RegExp(`git status failed \\(no answer in 10 s, killed \\(git status\\), which left ${reEsc(path.relative(P.old, lock))}: remove it, once no git runs there\\); nothing landed`), WRAP);
    assert.ok(fs.existsSync(lock), 'C14 the lock left as found');
    // a deadline that isn't a positive whole number of ms means the 130 s default: land reads on and refuses the lock
    for (const ms of ['-1', '1.5', 'Infinity']) refusedLand(P, `C14 DEVTEAM_CANVAS_GIT_MS=${ms}`, [], new RegExp(`\\.worktrees/${BR} is midway \\(a git holding the index \\(index\\.lock\\)\\)`), { ...P.ENV, DEVTEAM_CANVAS_GIT_MS: ms });
    fs.rmSync(lock);

    // DW5: a status that waits for good, under a git on PATH that wraps the real one: killed whole, no real git left
    // behind (final-14b M4); DW1: and the next land is not refused as midway (final-14 M1)
    plantHang();
    fs.writeFileSync(mode, 'wrap');
    try {
      refusedLand(P, 'C14 a status that waits for good', [], /git status failed \(no answer in 10 s, killed \(git status\)/, WRAP);
      const wrapped = planted();
      assert.ok(wrapped.length > 0, 'C14 the wrapper ran the real git as its child');
      assert.ok(until(() => wrapped.every(gone), 10000), `C14 no real git left behind (pids ${wrapped.join(', ')})`);
    } finally { fs.rmSync(hang, { recursive: true, force: true }); }
    fs.rmSync(mode);
    landsOn(P, 'C14 the next land, once the FIFO is gone');

    // land ended by a signal while its worktree git waits: the scratch folder's watcher takes that git's group too
    reopen(P);
    renamePage(P, 'C14 again');
    plantHang();
    fs.writeFileSync(pids, '');
    fs.writeFileSync(mode, 'end');
    try {
      const r = runNode(path.join(P.old, 'docs/devteam/scripts/devteam.mjs'), ['canvas', 'land', 'demo'], { cwd: P.old, env: P.env(WRAP), cold: true });
      assert.equal(r.status, null, `C14 land ended by the signal\n${r.stdout}\n${r.stderr}`);
      const ended = planted();
      assert.ok(ended.length > 0, 'C14 the wrapper ran the real git as its child');
      assert.ok(until(() => ended.every(gone), 15000), `C14 no real git left behind once land is gone (pids ${ended.join(', ')})`);
    } finally { fs.rmSync(hang, { recursive: true, force: true }); fs.rmSync(mode, { force: true }); }

    // DW3: a caller's GIT_CONFIG_COUNT pair on a watched key the repository also sets: the two config views alike,
    // so no false refusal blaming the worktree's own config (final-14b M2, final-14 M2)
    P.g(['config', 'protocol.version', '2'], P.old);
    landsOn(P, 'C14 a caller\'s config pair', [], { ...P.ENV, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'protocol.version', GIT_CONFIG_VALUE_0: '1' });

    // and the caller's pairs never reach the worktree's git (land's own pins renumbered from callerCfg; final-14 M2): a
    // caller pair core.excludesFile, which land doesn't pin, naming an untracked file outside the folder, would hide it
    // from the worktree's status; it is still refused as a change outside the folder
    reopen(P);
    renamePage(P, 'C14 a third time');
    const excl = path.join(P.base, 'c14-excludes');
    fs.writeFileSync(excl, 'c14-stray.txt\n');
    fs.writeFileSync(path.join(P.wt, 'c14-stray.txt'), 'outside the folder\n');
    refusedLand(P, 'C14 a caller\'s pair kept from the worktree\'s git', [], /changes outside .*c14-stray\.txt/, { ...P.ENV, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.excludesFile', GIT_CONFIG_VALUE_0: excl });
    fs.rmSync(path.join(P.wt, 'c14-stray.txt'));
  } finally {
    for (const pid of planted()) { try { process.kill(pid, 'SIGKILL'); } catch {} }
    P.done();
  }
});
