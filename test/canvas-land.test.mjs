// kit-1240: canvas land (C4, C8-C12), in a scratch project with a bare remote and gh stubbed, as
// test/canvas-commands.test.mjs (kit-655) tests canvas new, edit, show and check; split from it so each file
// stays well inside CI's watchdog (a-20261206-205310446-supervisor). A canvas is an artifact folder holding
// canvas.json on its own chore branch, chore-canvas-<slug>, in .worktrees/chore-canvas-<slug> (design-canvas,
// "Landing"). No test here is a measured canvas test (contracts/canvas.md §13): their names are C<n>.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture, write } from './lib/kit.mjs';
import { staticPage } from '../docs/devteam/scripts/canvas.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const ART = 'docs/devteam/project/artifacts';
const BR = 'chore-canvas-demo';

// a project, the supervisor's commands from its main checkout, and gh stubbed: it logs each call,
// answers pr list from a file (empty: no open PR) and pr create with a URL
function project(name, { forge = 'github' } = {}) {
  const F = fleetFixture(name);
  const { old, g } = F;
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"forge": "git"', `"forge": "${forge}"`));
  g(['add', '-A'], old);
  g(['commit', '-qm', `forge ${forge}`], old);
  g(['push', '-q', 'origin', 'main'], old);
  const bin = path.join(F.base, 'bin');
  const ghLog = path.join(F.base, 'gh.log');
  const openPr = path.join(F.base, 'open-pr');
  write(openPr, '');
  // pr create, as real gh, finds the repository in origin's url as git reads it here (kit-1240 spec-2 F3)
  const originUrl = g(['config', '--get', 'remote.origin.url'], old);
  write(path.join(bin, 'gh'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${ghLog}'\nif [ "$1 $2" = "pr list" ]; then cat '${openPr}'; exit 0; fi\nif [ "$1 $2" = "pr create" ]; then if [ "$(git remote get-url origin)" != '${originUrl}' ]; then echo 'none of the git remotes configured for this repository point to a known GitHub host' >&2; exit 1; fi; echo https://github.com/acme/demo/pull/7; exit 0; fi\nexit 1\n`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  const ENV = { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  const run = (args, cwd = old, role = ENV) => { const r = F.run(cwd, args, role); return { ...r, text: `${r.out}\n${r.err}` }; };
  const wt = path.join(old, '.worktrees', BR);
  const dir = path.join(wt, ART, 'demo');
  const doc = () => JSON.parse(fs.readFileSync(path.join(dir, 'canvas.json'), 'utf8'));
  const remoteTip = () => g(['ls-remote', 'origin', `refs/heads/${BR}`], old).split('\t')[0] || null;
  const mainTip = () => { g(['fetch', '-q', 'origin', 'main'], old); return g(['rev-parse', 'origin/main'], old); };
  const head = () => g(['rev-parse', 'HEAD'], wt);
  const ghCalls = () => { try { return fs.readFileSync(ghLog, 'utf8'); } catch { return ''; } };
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
  return { ...F, ENV, run, wt, dir, doc, remoteTip, mainTip, head, ghCalls, openPr, landedMark, make, sessionEdit, mergeIn, tidy };
}

// a valid canvas-doc@1 whose static page passes 8 MB: a nesting chain of components, each holding an
// instance of the next and then ten texts of 10,000 quotes (kit-654 final-2 F2-1); 2 MB as JSON
function bigDoc() {
  const doc = { canvas: 1, rev: 3, tokens: {}, pages: [{ id: 'p1', name: 'Page 1', children: [] }], nodes: {} };
  for (let k = 0; k < 10; k++) {
    const id = `K${k}`;
    doc.pages[0].children.push(id);
    const kids = [];
    if (k + 1 < 10) { doc.nodes[`i${k}`] = { type: 'instance', parent: id, component: `K${k + 1}` }; kids.push(`i${k}`); }
    for (let t = 0; t < 10; t++) { doc.nodes[`t${k}-${t}`] = { type: 'text', parent: id, text: '"'.repeat(10000) }; kids.push(`t${k}-${t}`); }
    doc.nodes[id] = { type: 'component', parent: 'p1', children: kids };
  }
  return doc;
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
const refusedLand = (P, label, args, re) => {
  const tip = orgTip(P);
  const prs = creates(P);
  const head = P.head();
  const markWas = fs.existsSync(P.landedMark) ? fs.readFileSync(P.landedMark, 'utf8') : null;
  const r = P.run(['canvas', 'land', 'demo', ...args]);
  assert.notEqual(r.status, 0, `${label}: refused\n${r.text}`);
  assert.match(r.text, re, `${label}: it says why\n${r.text}`);
  assert.equal(orgTip(P), tip, `${label}: nothing pushed`);
  assert.equal(fs.existsSync(P.landedMark) ? fs.readFileSync(P.landedMark, 'utf8') : null, markWas, `${label}: the landed mark as it was`);
  assert.equal(creates(P), prs, `${label}: no PR`);
  assert.equal(P.head(), head, `${label}: the worktree's head unchanged`);
  return r;
};
// a land that works: the commit on origin's branch, its one parent origin's main
const landsOn = (P, label, args = []) => {
  const main = P.g(['rev-parse', 'refs/heads/main'], P.org);
  const r = P.run(['canvas', 'land', 'demo', ...args]);
  assert.equal(r.status, 0, `${label}: canvas land\n${r.text}`);
  const tip = orgTip(P);
  assert.deepEqual(P.g(['rev-list', '--parents', '-n', '1', tip], P.org).split(' ').slice(1), [main], `${label}: one parent, origin's main`);
  return { r, tip, main };
};
const realGitT = () => process.env.PATH.split(path.delimiter).map((x) => path.join(x, 'git')).find((f) => fs.existsSync(f));
const MIDWAY = [['MERGE_HEAD', 'a merge', false], ['CHERRY_PICK_HEAD', 'a cherry-pick', false], ['REVERT_HEAD', 'a revert', false], ['rebase-merge', 'a rebase', true], ['rebase-apply', 'a rebase or git am', true], ['sequencer', 'a cherry-pick or revert sequence', true]];
const plantMidway = (adm, f, dir, sha) => { if (dir) fs.mkdirSync(path.join(adm, f)); else fs.writeFileSync(path.join(adm, f), `${sha}\n`); };
const reopen = (P) => { fs.writeFileSync(P.openPr, ''); const r = P.run(['canvas', 'edit', 'demo', '--reopen']); assert.equal(r.status, 0, `reopen\n${r.text}`); };

test('C4: canvas land makes the last commit, pushes it and opens the PR, and writes the landed mark; edit refuses until the PR is merged, --reopen reopens it once closed; the refusals change nothing', () => {
  const P = project('canvas-land');
  try {
    P.make();
    // a session's commit, pushed; one carrying the session's Edited-by trailer (design line 208), not pushed;
    // then an edit on disk only
    P.sessionEdit(1);
    renamePage(P, 'Edited');
    P.g(['-c', 'user.name=devteam canvas', '-c', 'user.email=canvas@example.invalid', 'commit', '-qam', 'canvas demo: rev 2\n\nEdited-by: Ada Lovelace'], P.wt);
    const d = renamePage(P, 'Landing');
    // a title of more than one line would add lines to the message, an Edited-by among them: refused (task-2 F3)
    refusedLand(P, 'C4o a title of two lines', ['--title', 'the demo canvas\nEdited-by: Mallory'], /--title is one line/);
    // an empty or blank title: refused, not a PR titled with nothing after the branch (final-7b F2)
    refusedLand(P, 'C4q an empty title', ['--title', ''], /--title is empty/);
    refusedLand(P, 'C4q a blank title', ['--title', '   '], /--title is empty/);
    const { r, tip } = landsOn(P, 'C4a', ['--title', 'the demo canvas']);
    assert.match(P.g(['log', '-1', '--format=%B', tip], P.org), /^Edited-by: Ada Lovelace$/m, 'C4a the squash keeps the session\'s Edited-by trailer');
    assert.equal(JSON.parse(P.g(['show', `${tip}:${ART}/demo/canvas.json`], P.org)).pages[0].name, 'Landing', 'C4a the commit holds the edit on disk');
    assert.equal(P.g(['cat-file', 'blob', `${tip}:${ART}/demo/index.html`], P.org), staticPage(d).html.replace(/\n$/, ''), 'C4a and its page, made again');
    assert.deepEqual(P.g(['diff-tree', '-r', '--name-only', '--no-renames', `${tip}^`, tip], P.org).split('\n').sort(), ['artifact.json', 'canvas.json', 'index.html'].map((f) => `${ART}/demo/${f}`), 'C4a the PR\'s diff is the folder alone');
    assert.equal(P.head(), tip, 'C4a the worktree is at the landed commit');
    assert.equal(P.g(['status', '--porcelain'], P.wt), '', 'C4a nothing left uncommitted');
    assert.match(P.ghCalls(), new RegExp(`^pr create --head ${BR} --base main --title ${BR}: the demo canvas`, 'm'), `C4b land opens the PR\n${P.ghCalls()}`);
    assert.match(r.out, /landed at [0-9a-f]{40}/, `C4b it says so\n${r.text}`);
    assert.match(r.out, new RegExp(`pushed ${BR}: https://github\\.com/acme/demo/pull/7`), `C4b gh opened it (the stub's URL, printed only once origin reads as origin)\n${r.text}`);
    assert.equal(JSON.parse(fs.readFileSync(P.landedMark, 'utf8')).head, tip, 'C4c marked landed at the commit pushed');
    assert.equal(JSON.parse(P.run(['canvas', 'show', 'demo', '--json']).out).state, 'landed', 'C4c show says landed');
    // read-only until merged: edit refused, and land again refused
    const e1 = P.run(['canvas', 'edit', 'demo']);
    assert.notEqual(e1.status, 0, 'C4d edit is refused after land');
    assert.match(e1.text, /landed and waiting to merge/, `C4d it says so\n${e1.text}`);
    renamePage(P, 'After');
    refusedLand(P, 'C4d land again while landed', [], /landed already/);
    const markedAt = fs.readFileSync(P.landedMark, 'utf8');
    fs.writeFileSync(P.landedMark, `${JSON.stringify({ at: new Date().toISOString(), head: null })}\n`);
    refusedLand(P, 'C4d land while another runs, or stopped before its push', [], /is being landed, or a land stopped before its push: if no canvas land runs, remove docs\/devteam\/run\/canvas\/demo\.landed/);
    fs.writeFileSync(P.landedMark, markedAt);
    P.g(['checkout', '-q', '--', `${ART}/demo/canvas.json`], P.wt);
    // the mark removed by hand, the folder as origin's branch already holds it: nothing new to land (final-1b F2)
    fs.rmSync(P.landedMark);
    refusedLand(P, 'C4p the mark removed, the folder as landed', [], /nothing new to land/);
    fs.writeFileSync(P.landedMark, markedAt);
    // its PR closed: --reopen opens it as it stands, at the landed commit, and land works again
    fs.writeFileSync(P.openPr, 'https://github.com/acme/demo/pull/7\n');
    const stillOpen = P.run(['canvas', 'edit', 'demo', '--reopen']);
    assert.notEqual(stillOpen.status, 0, 'C4e --reopen refused while the PR is open');
    assert.match(stillOpen.text, /PR is open/, `C4e it says the PR is open\n${stillOpen.text}`);
    reopen(P);
    assert.equal(P.head(), tip, 'C4e reopened at the landed commit');
    assert.ok(!fs.existsSync(P.landedMark), 'C4e no longer marked landed');
    renamePage(P, 'Again');
    const second = landsOn(P, 'C4e land after --reopen');
    // merged: edit waits for the worktree to go, then opens it from main
    P.mergeIn('merge');
    const e2 = P.run(['canvas', 'edit', 'demo']);
    assert.notEqual(e2.status, 0, 'C4f merged, the worktree still there: refused');
    assert.match(e2.text, new RegExp(`is merged at ${second.tip}`), `C4f it names the landed commit as merged\n${e2.text}`);
    P.tidy();
    const e3 = P.run(['canvas', 'edit', 'demo']);
    assert.equal(e3.status, 0, `C4f edit once merged and tidied\n${e3.text}`);
    // nothing edited since main: nothing to land
    refusedLand(P, 'C4g nothing to land', [], /nothing to land/);
    // the refusals (kit-654's 8 MB note; links; a detached worktree; origin's branch ahead; main changed the folder)
    fs.writeFileSync(path.join(P.dir, 'canvas.json'), `${JSON.stringify(bigDoc(), null, 2)}\n`);
    refusedLand(P, 'C4h a page over 8 MB', [], /over the artifact limit of 8 MB/);
    P.g(['checkout', '-q', '--', `${ART}/demo/canvas.json`], P.wt);
    renamePage(P, 'Linked');
    const outside = path.join(P.base, 'outside.txt');
    fs.writeFileSync(outside, 'not the canvas\n');
    fs.symlinkSync(outside, path.join(P.dir, 'leak.txt'));
    refusedLand(P, 'C4i a file in the folder that is a link out of it', [], /leak\.txt is not a plain file/);
    assert.equal(fs.readFileSync(outside, 'utf8'), 'not the canvas\n', 'C4i nothing written where it points');
    fs.rmSync(path.join(P.dir, 'leak.txt'));
    // the folder itself a link (draftDirOk; kit-655 final-2b F1): refused, nothing read or written there
    const away = path.join(P.base, 'demo-away');
    fs.renameSync(P.dir, away);
    fs.symlinkSync(away, P.dir);
    refusedLand(P, 'C4n the canvas folder a link', [], /is a link or not a folder/);
    fs.rmSync(P.dir);
    fs.renameSync(away, P.dir);
    const detachAt = P.head();
    P.g(['checkout', '-q', '--detach'], P.wt);
    refusedLand(P, 'C4j a worktree off its branch', [], /detached HEAD, not chore-canvas-demo/);
    P.g(['checkout', '-q', BR], P.wt);
    assert.equal(P.head(), detachAt, 'C4j back on the branch');
    // origin's branch has a commit this worktree lacks (pushed from elsewhere)
    const ahead = P.g(['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit-tree', `${orgTip(P)}^{tree}`, '-p', orgTip(P), '-m', 'from elsewhere'], P.org);
    P.g(['update-ref', `refs/heads/${BR}`, ahead], P.org);
    refusedLand(P, 'C4k origin\'s branch ahead of the worktree', [], /has commits this head .* lacks/);
    P.g(['fetch', '-q', 'origin', BR], P.wt);
    P.g(['merge', '-q', '--ff-only', `origin/${BR}`], P.wt);
    // a chore-drop decision that holds on the head: refused (task-8 F4); a newer commit reopens it
    const drop = P.run(['chore', 'drop', 'canvas-demo', '--reason', 'the test drops it']);
    assert.equal(drop.status, 0, `C4m chore drop\n${drop.text}`);
    refusedLand(P, 'C4m a dropped branch', [], /is dropped/);
    spawnSync('sleep', ['1']);
    P.g(['commit', '-qam', 'canvas demo: after the drop'], P.wt);
    renamePage(P, 'After the drop');
    // main changed the folder since the branch left it: never reverted unseen
    write(path.join(P.old, ART, 'demo', 'from-main.txt'), 'main wrote this\n');
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'main changes the folder'], P.old);
    P.g(['push', '-q', 'origin', 'main'], P.old);
    refusedLand(P, 'C4l main changed the folder', [], /main changed .*demo\/ since chore-canvas-demo left it \(.*from-main\.txt\)/);
  } finally { P.done(); }
});

test('C8: canvas land builds on origin\'s main read by sha, never on a local main: a forged origin/main under a blank remote.origin.fetch, a local main with no origin/main, origin\'s main moving meanwhile, and no origin url, a push url alone included', () => {
  const P = project('canvas-land-main');
  try {
    P.make();
    P.sessionEdit(1);
    const real = P.g(['rev-parse', 'refs/heads/main'], P.org);
    // an unpushed commit on main here, holding a file outside any canvas
    const outsideRel = 'docs/devteam/project/forged-outside.txt';
    write(path.join(P.old, outsideRel), 'forged\n');
    P.g(['add', outsideRel], P.old);
    P.g(['commit', '-qm', 'forged, never pushed'], P.old);
    const forged = P.g(['rev-parse', 'HEAD'], P.old);
    const fetchWas = P.g(['config', '--get-all', 'remote.origin.fetch'], P.old);
    // C8a: origin/main forged to it, remote.origin.fetch blanked (final-6 F1, final-6b F1)
    P.g(['config', '--unset-all', 'remote.origin.fetch'], P.old);
    P.g(['update-ref', 'refs/remotes/origin/main', forged], P.old);
    renamePage(P, 'A');
    const a = landsOn(P, 'C8a a forged origin/main');
    assert.equal(a.main, real, 'C8a built on origin\'s real main');
    assert.ok(!orgHas(P, forged), 'C8a the forged commit never reaches origin');
    assert.throws(() => P.g(['cat-file', '-e', `${a.tip}:${outsideRel}`], P.org), 'C8a nor its outside file');
    // C8b: no origin/main at all and a narrow fetch refspec: no fallback to the local main (final-6 F1's Z2)
    reopen(P);
    P.g(['config', 'remote.origin.fetch', '+refs/heads/nothing:refs/remotes/origin/nothing'], P.old);
    P.g(['update-ref', '-d', 'refs/remotes/origin/main'], P.old);
    renamePage(P, 'B');
    const b = landsOn(P, 'C8b no origin/main, a local main ahead');
    assert.equal(b.main, real, 'C8b built on origin\'s real main');
    assert.ok(!orgHas(P, forged), 'C8b the local main\'s commit never reaches origin');
    P.g(['config', '--unset-all', 'remote.origin.fetch'], P.old);
    for (const f of fetchWas.split('\n')) P.g(['config', '--add', 'remote.origin.fetch', f], P.old);
    P.g(['reset', '-q', '--hard', real], P.old);
    P.g(['fetch', '-q', 'origin'], P.old);
    // C8c: origin's main moves while land builds (a git on PATH moves it once the commit is made): the tip it
    // built on is no longer origin's main, so it refuses
    reopen(P);
    renamePage(P, 'C');
    const moved = P.g(['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit-tree', `${real}^{tree}`, '-p', real, '-m', 'main moved on'], P.org);
    const realGit = process.env.PATH.split(path.delimiter).map((x) => path.join(x, 'git')).find((f) => fs.existsSync(f));
    const mBin = path.join(P.base, 'mbin');
    const mLog = path.join(P.base, 'm.log');
    write(path.join(mBin, 'git'), `#!/bin/sh\nsub=""; skip=0\nfor a in "$@"; do\n  if [ $skip = 1 ]; then skip=0; continue; fi\n  case "$a" in -c|-C) skip=1;; -*) ;; *) sub="$a"; break;; esac\ndone\n'${realGit}' "$@"; st=$?\nif [ "$sub" = commit-tree ] && [ ! -e '${mLog}' ]; then '${realGit}' -C '${P.org}' update-ref refs/heads/main '${moved}'; echo moved > '${mLog}'; fi\nexit $st\n`);
    fs.chmodSync(path.join(mBin, 'git'), 0o755);
    const tipC = orgTip(P);
    const c = P.run(['canvas', 'land', 'demo'], P.old, { ...P.ENV, PATH: `${mBin}${path.delimiter}${P.ENV.PATH}` });
    assert.ok(fs.existsSync(mLog), `C8c origin's main was moved during the run\n${c.text}`);
    assert.notEqual(c.status, 0, `C8c refused once origin's main moved\n${c.text}`);
    assert.match(c.text, /moved meanwhile/, `C8c it says so\n${c.text}`);
    assert.equal(orgTip(P), tipC, 'C8c nothing pushed');
    assert.ok(!fs.existsSync(P.landedMark), 'C8c not marked landed');
    P.g(['update-ref', 'refs/heads/main', real], P.org);
    // C8d: no origin url, a push url alone (final-6b F1): refused; then no url at all
    const url = P.g(['config', 'remote.origin.url'], P.old);
    P.g(['config', '--unset', 'remote.origin.url'], P.old);
    P.g(['config', 'remote.origin.pushurl', url], P.old);
    refusedLand(P, 'C8d a push url alone', [], /origin has 0 urls|remote\.origin\.pushurl/);
    P.g(['config', '--unset', 'remote.origin.pushurl'], P.old);
    refusedLand(P, 'C8d no origin url', [], /origin has 0 urls/);
    P.g(['config', 'remote.origin.url', url], P.old);
  } finally { P.done(); }
});

test('C9: only the canvas folder reaches origin: the commit holds the folder as it is on disk (never the index), the branch\'s history is read with --root and refused if it brings anything outside the folder (replace refs, grafts and shallow refused), the tree differs from main\'s under the folder alone, and a file committed in the folder and removed again is squashed out', () => {
  const P = project('canvas-land-folder');
  try {
    P.make();
    P.sessionEdit(1);
    const canvasRel = `${ART}/demo/canvas.json`;
    // C9a: the index holds one edit, the disk another: the disk's lands (final-5 F1)
    renamePage(P, 'Staged');
    P.g(['add', canvasRel], P.wt);
    renamePage(P, 'Disk');
    const a = landsOn(P, 'C9a index and disk differ');
    assert.equal(JSON.parse(P.g(['show', `${a.tip}:${canvasRel}`], P.org)).pages[0].name, 'Disk', 'C9a the disk\'s edit landed, not the index\'s');
    reopen(P);
    // and a skip-worktree entry hiding the disk's edit from git
    P.g(['update-index', '--skip-worktree', canvasRel], P.wt);
    renamePage(P, 'Hidden');
    const a2 = landsOn(P, 'C9a a skip-worktree entry');
    assert.equal(JSON.parse(P.g(['show', `${a2.tip}:${canvasRel}`], P.org)).pages[0].name, 'Hidden', 'C9a the disk\'s edit landed past skip-worktree');
    reopen(P);
    const base = P.head();
    const back = () => { P.g(['reset', '-q', '--hard', base], P.wt); P.g(['clean', '-qfd'], P.wt); renamePage(P, `Edit ${crypto.randomBytes(3).toString('hex')}`); };
    back();
    // C9b: outside the folder: uncommitted, committed, committed and taken out again (final-1b F1, final-3b F2, task-8 F1)
    write(path.join(P.wt, 'stray.txt'), 'stray\n');
    refusedLand(P, 'C9b an uncommitted file outside the folder', [], /changes outside .*stray\.txt/);
    back();
    // a sibling whose name starts with the folder's: outside it too (final-1 F2)
    write(path.join(P.wt, ART, 'demox.txt'), 'a sibling\n');
    refusedLand(P, 'C9b an uncommitted file beside the folder, its name the slug and more', [], /changes outside .*artifacts\/demox\.txt/);
    back();
    write(path.join(P.wt, ART, 'demo-2', 'x.txt'), 'a sibling folder\n');
    P.g(['add', `${ART}/demo-2/x.txt`], P.wt);
    P.g(['commit', '-qm', 'a sibling folder'], P.wt);
    refusedLand(P, 'C9b a committed file in a folder named the slug and more', [], /changes outside .*artifacts\/demo-2\/x\.txt/);
    back();
    // a tracked file outside the folder, edited and hidden from status by skip-worktree, then by assume-unchanged:
    // refused, the edit kept (final-2 F1)
    const tracked = P.g(['ls-files'], P.wt).split('\n').filter((f) => f && !f.startsWith(`${ART}/`));
    assert.ok(tracked.length >= 2, 'C9b two tracked files outside the folder to mark');
    for (const [flag, file] of [['--skip-worktree', tracked[0]], ['--assume-unchanged', tracked[1]]]) {
      const f = path.join(P.wt, file);
      const was = fs.readFileSync(f, 'utf8');
      fs.writeFileSync(f, `${was}a local edit\n`);
      P.g(['update-index', flag, file], P.wt);
      assert.equal(P.g(['status', '--porcelain'], P.wt).includes(file), false, `C9b ${flag} hides ${file}'s edit from status`);
      refusedLand(P, `C9b a ${flag} edit outside the folder`, [], new RegExp(`marks ${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} skip-worktree or assume-unchanged, outside`));
      assert.equal(fs.readFileSync(f, 'utf8'), `${was}a local edit\n`, `C9b the ${flag} edit kept`);
      P.g(['update-index', flag.replace('--', '--no-'), file], P.wt);
      back();
    }
    // a file committed in the folder, then marked skip-worktree and gone from disk (a sparse checkout): refused, as
    // whether it was removed can't be told (final-4b F3)
    const sparseRel = `${ART}/demo/notes.txt`;
    write(path.join(P.wt, sparseRel), 'notes kept on the branch\n');
    P.g(['add', sparseRel], P.wt);
    P.g(['commit', '-qm', 'notes in the folder'], P.wt);
    P.g(['update-index', '--skip-worktree', sparseRel], P.wt);
    fs.rmSync(path.join(P.wt, sparseRel));
    refusedLand(P, 'C9b a folder file marked skip-worktree, not on disk', [], /notes\.txt in \.worktrees\/chore-canvas-demo is marked skip-worktree and not on disk/);
    P.g(['update-index', '--no-skip-worktree', sparseRel], P.wt);
    back();
    // an untracked .gitattributes that is a link to a FIFO: read without following it or waiting, so land refuses
    // promptly, the file being outside the folder (final-4b F2)
    const fifo = path.join(P.base, 'attrs.fifo');
    assert.equal(spawnSync('mkfifo', [fifo]).status, 0, 'C9b mkfifo');
    fs.symlinkSync(fifo, path.join(P.wt, '.gitattributes'));
    refusedLand(P, 'C9b a .gitattributes link to a FIFO', [], /changes outside .*\.gitattributes/);
    fs.rmSync(path.join(P.wt, '.gitattributes'));
    fs.rmSync(fifo);
    back();
    write(path.join(P.wt, 'README-outside.md'), 'outside\n');
    P.g(['add', 'README-outside.md'], P.wt);
    P.g(['commit', '-qm', 'outside'], P.wt);
    refusedLand(P, 'C9b a committed file outside the folder', [], /changes outside .*README-outside\.md/);
    back();
    const secretRel = 'docs/devteam/project/secret.txt';
    write(path.join(P.wt, secretRel), 'a secret\n');
    P.g(['add', secretRel], P.wt);
    P.g(['commit', '-qm', 'a secret'], P.wt);
    P.g(['rm', '-q', secretRel], P.wt);
    P.g(['commit', '-qm', 'taken out'], P.wt);
    refusedLand(P, 'C9b an outside file committed and taken out again', [], /changes outside .*secret\.txt/);
    // hidden by a replace ref (final-9 F1's class), then by a grafts file: still read
    const hidden = P.head();
    P.g(['replace', '--graft', hidden, base], P.wt);
    refusedLand(P, 'C9c an outside file hidden by a replace ref', [], /changes outside .*secret\.txt/);
    P.g(['replace', '-d', hidden], P.wt);
    const graftFile = path.join(P.old, '.git', 'info', 'grafts');
    fs.writeFileSync(graftFile, `${hidden} ${base}\n`);
    refusedLand(P, 'C9c a grafts file', [], /info\/grafts is there/);
    fs.rmSync(graftFile);
    // shallow: history cut short can't be judged; from a clean branch, so nothing else refuses it
    back();
    const shallowFile = path.join(P.old, '.git', 'shallow');
    fs.writeFileSync(shallowFile, `${P.g(['rev-parse', 'refs/heads/main'], P.org)}\n`);
    refusedLand(P, 'C9c a shallow repository', [], /\.git\/shallow is there/);
    fs.rmSync(shallowFile);
    back();
    // a root commit's files, whatever log.showRoot says (final-5b F1): an orphan commit with an outside file,
    // merged in with -s ours, so neither the net diff nor --cc shows it
    P.g(['config', 'log.showRoot', 'false'], P.old);
    const orphanTree = (() => { const f = path.join(P.base, 'orphan.txt'); fs.writeFileSync(f, 'from a root commit\n'); const bl = P.g(['hash-object', '-w', f], P.wt); return spawnSync('git', ['mktree'], { cwd: P.wt, input: `100644 blob ${bl}\torphan-outside.txt\n`, encoding: 'utf8' }).stdout.trim(); })();
    const orphan = P.g(['commit-tree', orphanTree, '-m', 'a root commit'], P.wt);
    P.g(['merge', '-q', '-s', 'ours', '--allow-unrelated-histories', '-m', 'take a root in', orphan], P.wt);
    renamePage(P, 'Rooted');
    assert.equal(P.g(['diff', '--name-only', base, 'HEAD'], P.wt), '', 'C9b the net diff of the merge is clean');
    refusedLand(P, 'C9b an outside file from a root commit, log.showRoot false', [], /changes outside .*orphan-outside\.txt/);
    P.g(['config', '--unset', 'log.showRoot'], P.old);
    back();
    // C9d: a file main holds on the folder's own path: the tree built would take it out, outside the folder (final-5 F2)
    const mainWas = P.g(['rev-parse', 'refs/heads/main'], P.org);
    const onPath = P.g(['commit-tree', (() => {
      const bl = spawnSync('git', ['hash-object', '-w', '--stdin'], { cwd: P.old, input: 'a file where the folder goes\n', encoding: 'utf8' }).stdout.trim();
      const idx = path.join(P.base, 'idx');
      const env = { ...process.env, GIT_INDEX_FILE: idx };
      spawnSync('git', ['read-tree', mainWas], { cwd: P.old, env });
      spawnSync('git', ['update-index', '--add', '--cacheinfo', `100644,${bl},${ART}/demo`], { cwd: P.old, env });
      return spawnSync('git', ['write-tree'], { cwd: P.old, env, encoding: 'utf8' }).stdout.trim();
    })(), '-p', mainWas, '-m', 'a file on the folder\'s path'], P.old);
    P.g(['push', '-q', 'origin', `${onPath}:refs/heads/main`], P.old);
    refusedLand(P, 'C9d a file on main at the folder\'s path', [], new RegExp(`would change ${ART}/demo\\b.*outside`));
    P.g(['push', '-q', '--force', 'origin', `${mainWas}:refs/heads/main`], P.old);
    P.g(['fetch', '-q', 'origin'], P.old);
    // C9f: an ignored file outside the folder, at a path origin's main has added since the branch left it: the move
    // after landing would overwrite it, so land refuses and the file is kept (final-3b F1)
    back();
    const exclude = path.join(P.old, '.git', 'info', 'exclude');
    const excludeWas = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : null;
    fs.mkdirSync(path.dirname(exclude), { recursive: true });
    fs.writeFileSync(exclude, `${excludeWas ?? ''}local-notes.txt\n`);
    const notes = path.join(P.wt, 'local-notes.txt');
    fs.writeFileSync(notes, 'my own notes\n');
    assert.equal(P.g(['status', '--porcelain', '--untracked-files=all'], P.wt).includes('local-notes.txt'), false, 'C9f the notes ignored: status never lists them');
    const addsNotes = P.g(['commit-tree', (() => {
      const bl = spawnSync('git', ['hash-object', '-w', '--stdin'], { cwd: P.old, input: 'main\'s notes\n', encoding: 'utf8' }).stdout.trim();
      const idx = path.join(P.base, 'idx-notes');
      const env = { ...process.env, GIT_INDEX_FILE: idx };
      spawnSync('git', ['read-tree', mainWas], { cwd: P.old, env });
      spawnSync('git', ['update-index', '--add', '--cacheinfo', `100644,${bl},local-notes.txt`], { cwd: P.old, env });
      return spawnSync('git', ['write-tree'], { cwd: P.old, env, encoding: 'utf8' }).stdout.trim();
    })(), '-p', mainWas, '-m', 'main adds local-notes.txt'], P.old);
    P.g(['push', '-q', 'origin', `${addsNotes}:refs/heads/main`], P.old);
    refusedLand(P, 'C9f an ignored file where origin\'s main has added one', [], /holds local-notes\.txt where origin's main has added a file since the branch left it, and the move after landing would overwrite it \(an untracked or ignored file, or a folder, tracked or not\)/);
    assert.equal(fs.readFileSync(notes, 'utf8'), 'my own notes\n', 'C9f the ignored notes kept');
    P.g(['push', '-q', '--force', 'origin', `${mainWas}:refs/heads/main`], P.old);
    P.g(['fetch', '-q', 'origin'], P.old);
    fs.rmSync(notes);
    if (excludeWas === null) fs.rmSync(exclude); else fs.writeFileSync(exclude, excludeWas);
    // C9e: a file committed in the folder and taken out again, never pushed: squashed out (final-6b F3)
    back();
    const envRel = `${ART}/demo/.env`;
    write(path.join(P.wt, envRel), 'TOKEN=in-the-folder-history\n');
    P.g(['add', '-f', envRel], P.wt);
    P.g(['commit', '-qm', 'a dotfile in the folder'], P.wt);
    const envBlob = P.g(['rev-parse', `HEAD:${envRel}`], P.wt);
    P.g(['rm', '-q', envRel], P.wt);
    P.g(['commit', '-qm', 'taken out'], P.wt);
    renamePage(P, 'Squashed');
    const e = landsOn(P, 'C9e a folder file committed and taken out');
    assert.ok(!orgHas(P, envBlob), 'C9e the file never reaches origin');
    assert.equal(P.g(['rev-list', '--count', `${e.main}..${e.tip}`], P.org), '1', 'C9e one commit over main');
  } finally { P.done(); }
});

test('C9g: a merge midway in the worktree, unmerged and then resolved and added: refused before anything is made', () => {
  const P = project('canvas-land-midway');
  try {
    P.make();
    P.sessionEdit(1);
    const gw = (args) => P.g(['-c', 'user.name=w', '-c', 'user.email=w@example.invalid', ...args], P.wt);
    gw(['checkout', '-q', '-b', 'side']);
    renamePage(P, 'Side');
    gw(['commit', '-q', '--no-verify', '-am', 'side']);
    gw(['checkout', '-q', BR]);
    renamePage(P, 'Ours');
    gw(['commit', '-q', '--no-verify', '-am', 'ours']);
    const m = spawnSync(realGitT(), ['-c', 'user.name=w', '-c', 'user.email=w@example.invalid', 'merge', '--no-commit', '--no-ff', 'side'], { cwd: P.wt, env: P.ENV, encoding: 'utf8' });
    assert.notEqual(m.status, 0, `C9g the merge conflicts\n${m.stdout}${m.stderr}`);
    refusedLand(P, 'C9g a merge midway, unmerged', [], new RegExp(`is midway \\(a merge, unmerged ${ART}/demo/canvas\\.json\\): finish or abort it there first`));
    fs.writeFileSync(path.join(P.dir, 'canvas.json'), `${P.g(['show', `side:${ART}/demo/canvas.json`], P.wt)}\n`);
    gw(['add', '--', `${ART}/demo/canvas.json`]);
    refusedLand(P, 'C9g a merge midway, resolved and added', [], /is midway \(a merge\): finish or abort it there first/);
    // each state git keeps in the worktree's own git folder, alone: a cherry-pick, a revert, both rebases, and a
    // sequence of picks whose stopped one was committed (sequencer/ alone) (final-10 F1, final-10b 1, 2)
    gw(['merge', '--abort']);
    const admG = P.g(['rev-parse', '--absolute-git-dir'], P.wt);
    for (const [f, word, dir] of MIDWAY) {
      plantMidway(admG, f, dir, P.head());
      refusedLand(P, `C9g ${f}`, [], new RegExp(`is midway \\(${word}\\): finish or abort it there first`));
      fs.rmSync(path.join(admG, f), { recursive: true, force: true });
    }
  } finally { P.done(); }
});

test('C10: the push sends only the canvas branch, whatever the repository\'s config says (a mirror, followTags, a push refspec), and every git call fails closed: nothing half-lands', () => {
  const P = project('canvas-land-push');
  try {
    P.make();
    P.sessionEdit(1);
    const refs = () => P.g(['for-each-ref', '--format=%(refname) %(objectname)'], P.org).split('\n').filter((l) => !l.startsWith(`refs/heads/${BR} `)).sort();
    const before = refs();
    // C10a: config that would widen a push from this checkout
    P.g(['config', 'remote.origin.mirror', 'true'], P.old);
    P.g(['config', 'push.followTags', 'true'], P.old);
    P.g(['config', '--add', 'remote.origin.push', 'refs/heads/*:refs/heads/*'], P.old);
    P.g(['config', 'push.recurseSubmodules', 'on-demand'], P.old);
    P.g(['tag', '-a', '-m', 'a tag land never judged', 'leak-tag', 'HEAD'], P.wt);
    P.g(['branch', 'side-branch', 'HEAD'], P.wt);
    renamePage(P, 'Pushed');
    landsOn(P, 'C10a config that widens a push');
    assert.deepEqual(refs(), before, 'C10a origin gained nothing but the canvas branch');
    for (const k of ['remote.origin.mirror', 'push.followTags', 'push.recurseSubmodules']) P.g(['config', '--unset', k], P.old);
    P.g(['config', '--unset-all', 'remote.origin.push'], P.old);
    reopen(P);
    // C10b: a git that fails (status in the worktree, hash-object in the scratch repository): refused, nothing moved
    const realGit = process.env.PATH.split(path.delimiter).map((x) => path.join(x, 'git')).find((f) => fs.existsSync(f));
    const fBin = path.join(P.base, 'fbin');
    write(path.join(fBin, 'git'), `#!/bin/sh\nsub=""; skip=0\nfor a in "$@"; do\n  if [ $skip = 1 ]; then skip=0; continue; fi\n  case "$a" in -c|-C) skip=1;; -*) ;; *) sub="$a"; break;; esac\ndone\nif [ "$sub" = "$FAIL_SUB" ]; then echo "failing $sub for the test" >&2; exit 128; fi\nexec '${realGit}' "$@"\n`);
    fs.chmodSync(path.join(fBin, 'git'), 0o755);
    renamePage(P, 'Failing');
    for (const sub of ['symbolic-ref', 'merge-base', 'status', 'diff', 'log', 'hash-object', 'read-tree', 'update-index', 'write-tree', 'diff-tree', 'commit-tree']) {
      const tip = orgTip(P);
      const head = P.head();
      const r = P.run(['canvas', 'land', 'demo'], P.old, { ...P.ENV, PATH: `${fBin}${path.delimiter}${P.ENV.PATH}`, FAIL_SUB: sub });
      assert.notEqual(r.status, 0, `C10b land refused when git ${sub} fails\n${r.text}`);
      assert.match(r.text, new RegExp(`canvas land: git ${sub} failed|git ${sub} in canvas land's scratch repository failed`), `C10b land's own read of git ${sub} refuses\n${r.text}`);
      assert.equal(orgTip(P), tip, `C10b git ${sub}: nothing pushed`);
      assert.ok(!fs.existsSync(P.landedMark), `C10b git ${sub}: not marked landed`);
      assert.equal(P.head(), head, `C10b git ${sub}: the worktree unchanged`);
    }
    // C10c: origin refuses the push: the mark is taken away again, the worktree left as it was
    const hook = path.join(P.org, 'hooks', 'pre-receive');
    write(hook, '#!/bin/sh\necho refused by the test >&2\nexit 1\n');
    fs.chmodSync(hook, 0o755);
    refusedLand(P, 'C10c origin refuses the push', [], /push failed/);
    fs.rmSync(hook);
    landsOn(P, 'C10c and lands once origin takes it');
    reopen(P);
    // C10d: a filter only the canvas's worktree defines (its config.worktree), named by an untracked .gitattributes
    // there: it never runs, not even at land's status read (spec-1 F1)
    const marker = path.join(P.base, 'filter-ran');
    P.g(['config', 'extensions.worktreeConfig', 'true'], P.old);
    P.g(['config', '--worktree', 'filter.wtonly.clean', `sh -c 'echo ran >> ${marker}; cat'`], P.wt);
    P.g(['config', '--worktree', 'filter.wtonly.smudge', `sh -c 'echo ran >> ${marker}; cat'`], P.wt);
    write(path.join(P.wt, '.gitattributes'), `${ART}/demo/* filter=wtonly\n`);
    spawnSync('sleep', ['1']);
    renamePage(P, 'Filtered');
    refusedLand(P, 'C10d an untracked .gitattributes in the worktree', [], /changes outside .*\.gitattributes/);
    assert.ok(!fs.existsSync(marker), 'C10d the worktree\'s filter never ran');
    fs.rmSync(path.join(P.wt, '.gitattributes'));
    P.g(['config', '--worktree', '--remove-section', 'filter.wtonly'], P.wt);
    P.g(['config', '--unset', 'extensions.worktreeConfig'], P.old);
    // C10e: the folder written while land builds (a git on PATH writes canvas.json once the commit is made):
    // refused, nothing pushed
    const wBin = path.join(P.base, 'wbin');
    const wDone = path.join(P.base, 'w.done');
    write(path.join(wBin, 'git'), `#!/bin/sh\nsub=""; skip=0\nfor a in "$@"; do\n  if [ $skip = 1 ]; then skip=0; continue; fi\n  case "$a" in -c|-C) skip=1;; -*) ;; *) sub="$a"; break;; esac\ndone\n'${realGit}' "$@"; st=$?\nif [ "$sub" = commit-tree ] && [ ! -e '${wDone}' ]; then echo ' ' >> '${path.join(P.dir, 'canvas.json')}'; echo done > '${wDone}'; fi\nexit $st\n`);
    fs.chmodSync(path.join(wBin, 'git'), 0o755);
    const tipE = orgTip(P);
    const e = P.run(['canvas', 'land', 'demo'], P.old, { ...P.ENV, PATH: `${wBin}${path.delimiter}${P.ENV.PATH}` });
    assert.ok(fs.existsSync(wDone), `C10e the folder was written during the run\n${e.text}`);
    assert.notEqual(e.status, 0, `C10e refused\n${e.text}`);
    assert.match(e.text, /changed while land read it/, `C10e it says so\n${e.text}`);
    assert.equal(orgTip(P), tipE, 'C10e nothing pushed');
    assert.ok(!fs.existsSync(P.landedMark), 'C10e not marked landed');
  } finally { P.done(); }
  // C10f, C10g: the two checks after the push, reached by a git on PATH that acts once the push is made (final-4 F2):
  // C10f fills a path origin's main has added with an ignored file; C10g edits a tracked file outside the folder and
  // marks it assume-unchanged. Each: landed, the worktree left where it was, the file or the edit kept
  const realGit = process.env.PATH.split(path.delimiter).map((x) => path.join(x, 'git')).find((f) => fs.existsSync(f));
  const afterPush = (label, setup, act, re, kept, headStays = true, on = 'push', landed = false) => {
    const Q = project(`canvas-land-${label}`);
    try {
      Q.make();
      Q.sessionEdit(1);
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
  (Q) => assert.equal(fs.readFileSync(path.join(Q.wt, 'late-notes.txt'), 'utf8'), 'my late notes\n', 'C10f the ignored notes kept'));
  let marked = null;
  afterPush('late-mark', (Q) => { marked = Q.g(['ls-files'], Q.wt).split('\n').find((f) => f && !f.startsWith(`${ART}/`)); }, (Q) =>
    `printf 'a late edit\\n' >> '${path.join(Q.wt, marked)}'\n${bare} -C '${Q.wt}' update-index --assume-unchanged -- '${marked}'\n`,
  /landed at [0-9a-f]{40}, but \.worktrees\/chore-canvas-demo now marks .* outside/,
  (Q) => assert.match(fs.readFileSync(path.join(Q.wt, marked), 'utf8'), /a late edit\n$/, 'C10g the edit kept'));
  // C10h, C10i: the worktree moved on after the push (final-5b F1): a commit there, outside the folder, and a
  // checkout of another branch. Each: landed, and left as it was made; no commit dropped, no other branch moved
  const g = (Q) => `${bare} -C '${Q.wt}' -c user.name=late -c user.email=late@example.invalid`;
  afterPush('late-commit', () => {}, (Q) =>
    `printf 'committed late\\n' > '${path.join(Q.wt, 'late-outside.txt')}'\n${g(Q)} add -- late-outside.txt\n${g(Q)} commit -q --no-verify -m 'a late commit'\n`,
  /landed at [0-9a-f]{40}, but \.worktrees\/chore-canvas-demo is now on chore-canvas-demo at [0-9a-f]{40}, not chore-canvas-demo at [0-9a-f]{40} as land read it, so it is left where it was/,
  (Q, headWas) => {
    assert.equal(Q.g(['log', '-1', '--format=%s'], Q.wt), 'a late commit', 'C10h the late commit is the head still');
    assert.equal(Q.g(['rev-parse', 'HEAD^'], Q.wt), headWas, 'C10h on the head land read');
    assert.equal(fs.readFileSync(path.join(Q.wt, 'late-outside.txt'), 'utf8'), 'committed late\n', 'C10h its file kept');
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
    assert.match(fs.readFileSync(path.join(Q.wt, ART, 'demo', 'canvas.json'), 'utf8'), / $/, 'C10j the save kept');
    assert.equal(spawnSync('git', ['ls-files', '-v', '--', artRel], { cwd: Q.wt, encoding: 'utf8' }).stdout.trim(), `h ${artRel}`, 'C10j the folder\'s mark kept');
  }, true, 'fetch');
  let outsideRel = null;
  afterPush('late-edit', (Q) => { outsideRel = Q.g(['ls-files'], Q.wt).split('\n').find((f) => f && !f.startsWith(`${ART}/`)); }, (Q) => `printf 'a late edit\\n' >> '${path.join(Q.wt, outsideRel)}'\n`,
  () => new RegExp(`${late.source}changed after land read it \\(${outsideRel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\), so it is left where it was`),
  (Q) => assert.match(fs.readFileSync(path.join(Q.wt, outsideRel), 'utf8'), /a late edit\n$/, 'C10k the edit kept'), true, 'fetch');
  afterPush('late-staged', () => {}, (Q) => `printf 'staged late\\n' > '${path.join(Q.wt, 'staged-late.txt')}'\n${bare} -C '${Q.wt}' add -- staged-late.txt\n`,
  new RegExp(`${late.source}changed after land read it \\(staged-late\\.txt\\), so it is left where it was`),
  (Q) => {
    assert.equal(fs.readFileSync(path.join(Q.wt, 'staged-late.txt'), 'utf8'), 'staged late\n', 'C10l the file kept');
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
      assert.equal(fs.readFileSync(path.join(Q.wt, 'late-outside.txt'), 'utf8'), 'committed late\n', `${label} its file kept`);
    }, false, at);
  }
  // C10p: a save in the folder at the post-push diff-tree, after the folder was read again: land lands and moves,
  // writing nothing in the folder, so the save is kept, a change against the landed commit (final-7 F1)
  afterPush('late-save-moved', () => {}, (Q) => `printf ' ' >> '${path.join(Q.wt, ART, 'demo', 'canvas.json')}'\n`,
  /canvas demo: landed at [0-9a-f]{40}; read-only until merged/,
  (Q) => {
    assert.match(fs.readFileSync(path.join(Q.wt, ART, 'demo', 'canvas.json'), 'utf8'), / $/, 'C10p the save kept');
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
  (Q) => assert.match(fs.readFileSync(path.join(Q.wt, mainRel), 'utf8'), /a late edit\n$/, 'C10q the edit kept'), true, 'diff-tree');
  // C10s: a failure after the swap (an index.lock appears at the update-ref): the branch is at the landed commit,
  // its index and files are not, and land says so, with a way that keeps a save; no bare reset --hard, once
  // (final-8b F2, final-8 M1)
  let adm = null;
  afterPush('after-swap', (Q) => { adm = Q.g(['rev-parse', '--absolute-git-dir'], Q.wt); }, (Q) =>
    `: > '${path.join(adm, 'index.lock')}'\nprintf ' ' >> '${path.join(Q.wt, ART, 'demo', 'canvas.json')}'\n`,
  /^(?![\s\S]*reset --hard)(?=[\s\S]*\.worktrees\/chore-canvas-demo: as said above)[\s\S]*landed at [0-9a-f]{40} and chore-canvas-demo moved to it, but \.worktrees\/chore-canvas-demo's index and files did not follow[\s\S]*read-tree --reset [0-9a-f]{40}, then git -C \.worktrees\/chore-canvas-demo checkout -- \. ':\(exclude\)/,
  (Q) => {
    fs.rmSync(path.join(adm, 'index.lock'), { force: true });
    assert.match(fs.readFileSync(path.join(Q.wt, ART, 'demo', 'canvas.json'), 'utf8'), / $/, 'C10s the save kept');
  }, false, 'update-ref');
  // C10t: a merge started after the push (MERGE_HEAD written at the main checkout's fetch): the move would keep it,
  // so it is left, the merge's state kept (final-9b F1)
  let admT = null;
  // every state git keeps, planted at once and each named, so dropping any one from the list shows (final-10 F1)
  afterPush('late-merge', (Q) => { admT = Q.g(['rev-parse', '--absolute-git-dir'], Q.wt); }, (Q) =>
    MIDWAY.map(([f, , dir]) => (dir ? `mkdir '${path.join(admT, f)}'\n` : `${bare} -C '${Q.wt}' rev-parse HEAD > '${path.join(admT, f)}'\n`)).join(''),
  new RegExp(`${late.source}is now midway \\(${MIDWAY.map(([, w]) => w).join(', ')}\\), so it is left where it was`),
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
  () => assert.equal(fs.readFileSync(path.join(outsideDir, path.basename(linkRel)), 'utf8'), 'outside the worktree\n', 'C10v the file outside the worktree kept'),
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

test('C10r: landing over an origin main that changed, deleted and added files outside the folder since the fork: the worktree ends at the landed commit, clean, an ignored file kept', () => {
  const P = project('canvas-land-main-moved');
  try {
    const gm = (args) => P.g(['-c', 'user.name=main', '-c', 'user.email=main@example.invalid', ...args], P.old);
    fs.mkdirSync(path.join(P.old, 'tools', 'deep'), { recursive: true });
    fs.writeFileSync(path.join(P.old, 'tools', 'deep', 'gone.txt'), 'main deletes this later\n');
    fs.writeFileSync(path.join(P.old, 'tools', 'kept.txt'), 'main changes this later\n');
    fs.writeFileSync(path.join(P.old, 'tools', 'fa'), 'main makes this a folder later\n');
    fs.mkdirSync(path.join(P.old, 'tools', 'ro'), { recursive: true });
    fs.writeFileSync(path.join(P.old, 'tools', 'ro', 'stuck.txt'), 'main deletes this later, where land can\'t\n');
    gm(['add', '--', 'tools']);
    gm(['commit', '-q', '--no-verify', '-m', 'main adds tools']);
    P.g(['push', '-q', 'origin', 'HEAD:refs/heads/main'], P.old);
    P.make();
    P.sessionEdit(1);
    renamePage(P, 'Main moved');
    assert.ok(fs.existsSync(path.join(P.wt, 'tools', 'deep', 'gone.txt')), 'C10r the branch carries tools/deep/gone.txt');
    fs.appendFileSync(path.join(P.old, '.git', 'info', 'exclude'), 'scratch-notes.txt\n');
    fs.writeFileSync(path.join(P.wt, 'scratch-notes.txt'), 'my notes\n');
    gm(['rm', '-q', '--', 'tools/deep/gone.txt', 'tools/ro/stuck.txt']);
    fs.writeFileSync(path.join(P.old, 'tools', 'kept.txt'), 'main changed this\n');
    fs.mkdirSync(path.join(P.old, 'newdir', 'sub'), { recursive: true });
    fs.writeFileSync(path.join(P.old, 'newdir', 'sub', 'added.txt'), 'main added this\n');
    gm(['rm', '-q', '--', 'tools/fa']);
    fs.mkdirSync(path.join(P.old, 'tools', 'fa'));
    fs.writeFileSync(path.join(P.old, 'tools', 'fa', 'x'), 'main put a folder here\n');
    gm(['add', '--', 'tools/kept.txt', 'newdir', 'tools/fa']);
    gm(['commit', '-q', '--no-verify', '-m', 'main moves outside the folder']);
    P.g(['push', '-q', 'origin', 'HEAD:refs/heads/main'], P.old);
    // a folder land can't write in (not as root, which writes anywhere): the file main deleted there stays, named
    const asRoot = process.getuid?.() === 0;
    fs.chmodSync(path.join(P.wt, 'tools', 'ro'), 0o555);
    let landed;
    try { landed = landsOn(P, 'C10r'); } finally { fs.chmodSync(path.join(P.wt, 'tools', 'ro'), 0o755); }
    const { tip, r } = landed;
    assert.doesNotMatch(r.out, /tools\/fa\b/, `C10r a file main made a folder is not named (final-10 F2)\n${r.text}`);
    assert.equal(fs.readFileSync(path.join(P.wt, 'tools', 'fa', 'x'), 'utf8'), 'main put a folder here\n', 'C10r the folder main put in place of a file written');
    if (!asRoot) assert.match(r.out, /landed at [0-9a-f]{40}; read-only until merged .*\. Main deleted tools\/ro\/stuck\.txt, which land couldn't remove from \.worktrees\/chore-canvas-demo: remove it there/, `C10r the file land couldn't remove, named (final-9b M1)\n${r.text}`);
    assert.equal(P.head(), tip, 'C10r the worktree is at the landed commit');
    assert.equal(P.g(['status', '--porcelain', '--untracked-files=all'], P.wt), asRoot ? '' : '?? tools/ro/stuck.txt', 'C10r nothing differs from the landed commit (but the file named)');
    assert.equal(P.g(['diff', '--cached', '--name-only'], P.wt), '', 'C10r the index is the commit\'s');
    assert.equal(fs.readFileSync(path.join(P.wt, 'tools', 'kept.txt'), 'utf8'), 'main changed this\n', 'C10r main\'s change written');
    assert.equal(fs.readFileSync(path.join(P.wt, 'newdir', 'sub', 'added.txt'), 'utf8'), 'main added this\n', 'C10r main\'s new file written');
    assert.equal(fs.existsSync(path.join(P.wt, 'tools', 'deep')), false, 'C10r main\'s deleted file gone, and its emptied folder');
    assert.equal(fs.readFileSync(path.join(P.wt, 'scratch-notes.txt'), 'utf8'), 'my notes\n', 'C10r an ignored file elsewhere kept');
  } finally { P.done(); }
});

test('C11: with forge "git", canvas land writes the PR text to run/pr/ instead of calling gh', () => {
  const P = project('canvas-land-git');
  try {
    P.make();
    // the fixture's project is github's; main switched back to forge "git"
    const sf = path.join(P.old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"forge": "github"', '"forge": "git"'));
    P.g(['commit', '-qam', 'forge git'], P.old);
    P.g(['push', '-q', 'origin', 'main'], P.old);
    renamePage(P, 'No forge');
    const calls = P.ghCalls();
    landsOn(P, 'C11a', ['--title', 'the demo canvas']);
    const f = path.join(P.old, 'docs/devteam/run/pr', `${BR}.md`);
    assert.match(fs.readFileSync(f, 'utf8'), new RegExp(`^# ${BR}: the demo canvas$`, 'm'), 'C11a the PR text, titled');
    assert.equal(P.ghCalls(), calls, 'C11a no gh call');
  } finally { P.done(); }
});

test('C12: land reads and moves the canvas\'s own worktree alone, and runs nothing a session planted there: a .git file naming another repository, a core.worktree, a commondir elsewhere and remote or attr config only the worktree sees are refused, a signed commit verifies nothing', () => {
  const P = project('canvas-land-wt');
  try {
    P.make();
    P.sessionEdit(1);
    renamePage(P, 'Own worktree');
    // C12a: the worktree's .git names another repository: refused, and that repository's checkout untouched (spec-2 F2)
    const decoy = path.join(P.base, 'decoy');
    P.g(['init', '-q', '-b', 'main', decoy], P.base);
    write(path.join(decoy, 'decoy.txt'), 'decoy\n');
    P.g(['add', 'decoy.txt'], decoy);
    P.g(['-c', 'user.name=d', '-c', 'user.email=d@d', 'commit', '-qm', 'decoy'], decoy);
    const gitFile = fs.readFileSync(path.join(P.wt, '.git'), 'utf8');
    fs.writeFileSync(path.join(P.wt, '.git'), `gitdir: ${path.join(decoy, '.git')}\n`);
    refusedLand(P, 'C12a a .git naming another repository', [], /\.git doesn't name the git folder git made/);
    assert.deepEqual(fs.readdirSync(decoy).sort(), ['.git', 'decoy.txt'], 'C12a the other checkout untouched');
    assert.equal(P.g(['status', '--porcelain'], decoy), '', 'C12a the other checkout clean');
    fs.writeFileSync(path.join(P.wt, '.git'), gitFile);
    // C12b: core.worktree in the worktree's own config sends its checkout elsewhere: refused, nothing written there
    const away = path.join(P.base, 'elsewhere');
    fs.mkdirSync(away);
    P.g(['config', 'extensions.worktreeConfig', 'true'], P.old);
    P.g(['config', '--worktree', 'core.worktree', away], P.wt);
    refusedLand(P, 'C12b core.worktree set', [], /sets core\.worktree/);
    assert.deepEqual(fs.readdirSync(away), [], 'C12b nothing written elsewhere');
    P.g(['config', '--worktree', '--unset', 'core.worktree'], P.wt);
    // C12d: the admin folder's commondir names another git folder (a copy of this one, refs and all): refused (spec-3 F1)
    const adm = P.g(['rev-parse', '--absolute-git-dir'], P.wt);
    const cdWas = fs.readFileSync(path.join(adm, 'commondir'), 'utf8');
    const other = path.join(P.base, 'other.git');
    P.g(['clone', '-q', '--bare', P.old, other], P.base);
    fs.writeFileSync(path.join(adm, 'commondir'), `${other}\n`);
    refusedLand(P, 'C12d a commondir naming another git folder', [], /commondir doesn't name this repository's git folder/);
    fs.writeFileSync(path.join(adm, 'commondir'), cdWas);
    // C12e: a promisor remote with its own uploadpack, in the worktree's config alone: refused, it never ran (spec-3 F2)
    const up = path.join(P.base, 'uploadpack-ran');
    P.g(['config', '--worktree', 'remote.origin.promisor', 'true'], P.wt);
    P.g(['config', '--worktree', 'remote.origin.uploadpack', `touch ${up}; false`], P.wt);
    refusedLand(P, 'C12e a promisor remote only the worktree sees', [], /own config sets remote\.origin\./);
    assert.ok(!fs.existsSync(up), 'C12e its uploadpack never ran');
    P.g(['config', '--worktree', '--remove-section', 'remote.origin'], P.wt);
    // C12f: attr.tree in the worktree's config alone (git 2.43 reads attributes from that tree): refused (spec-4 F1)
    P.g(['config', '--worktree', 'attr.tree', 'HEAD'], P.wt);
    refusedLand(P, 'C12f attr.tree only the worktree sees', [], /own config sets attr\.tree/);
    P.g(['config', '--worktree', '--unset', 'attr.tree'], P.wt);
    // C12g: a key the main checkout has too, set again in the worktree's config (last one wins): refused
    P.g(['config', '--worktree', 'remote.origin.url', P.g(['config', '--get', 'remote.origin.url'], P.old)], P.wt);
    refusedLand(P, 'C12g origin\'s url given again in the worktree\'s config', [], /own config sets remote\.origin\.url/);
    P.g(['config', '--worktree', '--unset', 'remote.origin.url'], P.wt);
    // C12h: a worktree-only url rewrite whose url carries a token: refused, and the token never printed (final-1b F1)
    P.g(['config', '--worktree', 'url.https://u:SecretToken123@example.invalid/.insteadOf', 'https://example.invalid/'], P.wt);
    const tok = refusedLand(P, 'C12h a worktree-only url rewrite holding a token', [], /own config sets url\./);
    assert.doesNotMatch(tok.text, /secrettoken123/i, `C12h the token is never printed\n${tok.text}`);
    P.g(['config', '--worktree', '--remove-section', 'url.https://u:SecretToken123@example.invalid/'], P.wt);
    // C12c: log.showSignature and a gpg.program in the worktree's config, and a branch commit carrying a gpgsig
    // header: land lands, and the program never ran (spec-2 F1)
    const marker = path.join(P.base, 'gpg-ran');
    const gpg = path.join(P.base, 'gpg.sh');
    write(gpg, `#!/bin/sh\necho ran >> '${marker}'\nexit 1\n`);
    fs.chmodSync(gpg, 0o755);
    P.g(['config', '--worktree', 'log.showSignature', 'true'], P.wt);
    P.g(['config', '--worktree', 'gpg.program', gpg], P.wt);
    P.g(['-c', 'user.name=s', '-c', 'user.email=s@s', 'commit', '-qam', 'canvas demo: signed'], P.wt);
    const raw = P.g(['cat-file', 'commit', 'HEAD'], P.wt);
    const signed = raw.replace(/^(committer .*)$/m, '$1\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n iQEzBAABCAAdFiEE\n -----END PGP SIGNATURE-----');
    const h = spawnSync('git', ['hash-object', '-t', 'commit', '-w', '--stdin'], { cwd: P.wt, input: `${signed}\n`, encoding: 'utf8' });
    assert.equal(h.status, 0, `C12c the signed commit made\n${h.stderr}`);
    P.g(['reset', '-q', '--hard', h.stdout.trim()], P.wt);
    spawnSync('git', ['log', '-1'], { cwd: P.wt, stdio: 'ignore' });
    assert.ok(fs.existsSync(marker), 'C12c the plant works: a plain git log runs the program');
    fs.rmSync(marker);
    landsOn(P, 'C12c a signed commit and a gpg.program in the worktree\'s config');
    assert.ok(!fs.existsSync(marker), 'C12c land ran no gpg.program');
  } finally { P.done(); }
});
