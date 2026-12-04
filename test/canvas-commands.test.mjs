// kit-655: canvas new, edit, land, show and check, in a scratch project with a bare remote (gh
// stubbed where a PR is opened). A canvas is an artifact folder holding canvas.json on its own chore
// branch, chore-canvas-<slug>, in .worktrees/chore-canvas-<slug> (design-canvas, "Where a canvas
// lives, who commits it"). No test here is a measured canvas test (contracts/canvas.md §13): their
// names are C<n>, never the measure's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fleetFixture, write } from './lib/kit.mjs';
import { validate, staticPage } from '../docs/devteam/scripts/canvas.mjs';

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
  write(path.join(bin, 'gh'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${ghLog}'\nif [ "$1 $2" = "pr list" ]; then cat '${openPr}'; exit 0; fi\nif [ "$1 $2" = "pr create" ]; then echo https://github.com/acme/demo/pull/7; exit 0; fi\nexit 1\n`);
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

test('C1: canvas new makes chore-canvas-<slug> and its worktree with canvas.json, artifact.json and index.html, commits and pushes; artifact check and canvas check pass on it', () => {
  const P = project('canvas-new');
  try {
    const r = P.make();
    assert.ok(fs.existsSync(P.wt), `C1a .worktrees/${BR} is there\n${r.text}`);
    assert.equal(P.g(['rev-parse', '--abbrev-ref', 'HEAD'], P.wt), BR, `C1a the worktree is on ${BR}`);
    for (const f of ['canvas.json', 'artifact.json', 'index.html']) assert.ok(fs.existsSync(path.join(P.dir, f)), `C1a ${f} in ${ART}/demo`);
    const d = P.doc();
    assert.deepEqual(validate(d), [], 'C1b canvas.json is a valid canvas-doc@1');
    assert.equal(d.rev, 0, 'C1b at rev 0');
    assert.equal(fs.readFileSync(path.join(P.dir, 'index.html'), 'utf8'), staticPage(d).html, 'C1b index.html is the static page of canvas.json');
    const m = JSON.parse(fs.readFileSync(path.join(P.dir, 'artifact.json'), 'utf8'));
    assert.deepEqual([m.title, m.summary, m.by], ['Demo canvas', 'A canvas to test with', 'supervisor'], 'C1b artifact.json carries the title and summary');
    assert.equal(P.g(['status', '--porcelain'], P.wt), '', 'C1c nothing left uncommitted');
    assert.deepEqual(P.g(['show', '--name-only', '--format=', 'HEAD'], P.wt).split('\n').sort(), ['artifact.json', 'canvas.json', 'index.html'].map((f) => `${ART}/demo/${f}`), 'C1c the commit holds the three files');
    assert.equal(P.remoteTip(), P.head(), `C1c ${BR} is pushed at the worktree's head`);
    const ac = P.run(['artifact', 'check', 'demo'], P.wt);
    assert.equal(ac.status, 0, `C1d artifact check passes in the worktree\n${ac.text}`);
    const cc = P.run(['canvas', 'check', 'demo']);
    assert.equal(cc.status, 0, `C1d canvas check passes\n${cc.text}`);
    const again = P.run(['canvas', 'new', 'demo', '--title', 'Demo canvas', '--summary', 'Again']);
    assert.notEqual(again.status, 0, 'C1e a second canvas new is refused');
    assert.match(again.text, /is there already/, `C1e it says the worktree is there\n${again.text}`);
    const worker = P.run(['canvas', 'new', 'other', '--title', 't', '--summary', 's'], P.old, { DEVTEAM_ROLE: 'worker' });
    assert.notEqual(worker.status, 0, 'C1e a worker can\'t make a canvas');
    assert.ok(!fs.existsSync(path.join(P.old, '.worktrees', 'chore-canvas-other')), 'C1e and nothing is made');
  } finally { P.done(); }
});

test('C2: canvas edit refuses while the worktree is there or the branch is unmerged, and resets it from main with -B after a merge commit and after a squash merge', () => {
  const P = project('canvas-edit');
  try {
    P.make();
    const open = P.run(['canvas', 'edit', 'demo']);
    assert.notEqual(open.status, 0, 'C2a edit is refused while the worktree is there');
    assert.match(open.text, /open for editing already/, `C2a it says so\n${open.text}`);
    // landed and merged with a merge commit, then tidied: edit opens it afresh from main
    P.mergeIn('merge');
    P.tidy();
    const e1 = P.run(['canvas', 'edit', 'demo']);
    assert.equal(e1.status, 0, `C2c edit after a merge commit\n${e1.text}`);
    const m1 = P.mainTip();
    assert.equal(P.head(), m1, 'C2c the worktree is at main');
    assert.equal(P.g(['rev-parse', '--abbrev-ref', 'HEAD'], P.wt), BR, `C2c on ${BR}`);
    assert.equal(P.remoteTip(), m1, `C2c ${BR} pushed at main (forced over its merged tip)`);
    // two edits on the branch, then the worktree gone: unmerged, so edit is refused
    P.sessionEdit(2);
    P.sessionEdit(3);
    const tip = P.head();
    P.tidy();
    const unmerged = P.run(['canvas', 'edit', 'demo']);
    assert.notEqual(unmerged.status, 0, 'C2b edit is refused while the branch is unmerged');
    assert.match(unmerged.text, /is not merged/, `C2b it says the branch is not merged\n${unmerged.text}`);
    assert.ok(!fs.existsSync(P.wt), 'C2b and no worktree is made');
    // squashed into main: two commits, so git cherry doesn't see it; merge --chore's act names the tip
    P.mergeIn('squash');
    const still = P.run(['canvas', 'edit', 'demo']);
    assert.notEqual(still.status, 0, 'C2d without merge\'s act, a squash of two commits is not yet known as merged');
    assert.match(still.text, /is not merged/, `C2d refused as unmerged\n${still.text}`);
    const act = P.run(['act', '--class', 'merge-chore', '--refs', BR, '--', `merged ${BR} at ${tip} (squash)`]);
    assert.equal(act.status, 0, `C2d the merge act\n${act.text}`);
    const e2 = P.run(['canvas', 'edit', 'demo']);
    assert.equal(e2.status, 0, `C2d edit after a squash merge\n${e2.text}`);
    const m2 = P.mainTip();
    assert.equal(P.head(), m2, 'C2d the worktree is at main, the squash included');
    assert.equal(P.doc().pages[0].name, 'Page 3', 'C2d with the squashed edit');
    assert.equal(P.remoteTip(), m2, `C2d ${BR} pushed at main`);
  } finally { P.done(); }
});

test('C3: canvas land makes the last commit, pushes and opens the PR itself; edit refuses until merged, and land on a merged branch; --reopen reopens a landed branch whose PR was closed', () => {
  const P = project('canvas-land');
  try {
    P.make();
    // an edit not yet committed, as an open session leaves one
    const d = P.doc();
    d.rev = 1;
    d.pages[0].name = 'Landing';
    fs.writeFileSync(path.join(P.dir, 'canvas.json'), `${JSON.stringify(d, null, 2)}\n`);
    const before = P.head();
    const land = P.run(['canvas', 'land', 'demo', '--title', 'the demo canvas']);
    assert.equal(land.status, 0, `C3a canvas land\n${land.text}`);
    assert.notEqual(P.head(), before, 'C3a a last commit is made');
    assert.equal(P.g(['status', '--porcelain'], P.wt), '', 'C3a nothing left uncommitted');
    assert.equal(JSON.parse(P.g(['show', `HEAD:${ART}/demo/canvas.json`], P.wt)).pages[0].name, 'Landing', 'C3a the last commit holds the edit');
    assert.equal(P.g(['show', `HEAD:${ART}/demo/index.html`], P.wt), staticPage(d).html.replace(/\n$/, ''), 'C3a and its page, written again');
    assert.equal(P.remoteTip(), P.head(), 'C3a pushed');
    assert.match(P.ghCalls(), new RegExp(`^pr create --head ${BR} --base main --title chore-canvas-demo: the demo canvas`, 'm'), `C3b land opens the PR\n${P.ghCalls()}`);
    assert.ok(fs.existsSync(P.landedMark), 'C3b marked landed');
    assert.equal(JSON.parse(fs.readFileSync(P.landedMark, 'utf8')).head, P.head(), 'C3b marked landed at the head');
    const show = JSON.parse(P.run(['canvas', 'show', 'demo', '--json']).out);
    assert.equal(show.state, 'landed', 'C3b show says landed');
    // the text form: the landing's commit, and never "at null" while land hasn't pushed it (final-1 F3)
    const shown = P.run(['canvas', 'show', 'demo']);
    assert.match(shown.out, new RegExp(`^landed \\S+ at ${P.head()}: read-only until merged`, 'm'), `C3b show's text names the landing's commit\n${shown.text}`);
    const mark = fs.readFileSync(P.landedMark, 'utf8');
    fs.writeFileSync(P.landedMark, `${JSON.stringify({ at: JSON.parse(mark).at, head: null })}\n`);
    const pending = P.run(['canvas', 'show', 'demo']);
    assert.match(pending.out, /^landed \S+ \(its commit not pushed yet: land is running, or stopped\)/m, `C3b with no commit yet it says so\n${pending.text}`);
    assert.doesNotMatch(pending.out, /null/, `C3b and never prints null\n${pending.text}`);
    fs.writeFileSync(P.landedMark, mark);
    // edit refuses until merged: with the worktree, then without it
    const e1 = P.run(['canvas', 'edit', 'demo']);
    assert.notEqual(e1.status, 0, 'C3c edit is refused after land');
    assert.match(e1.text, /landed/, `C3c it says it is landed\n${e1.text}`);
    const tip = P.head();
    P.tidy();
    const e2 = P.run(['canvas', 'edit', 'demo']);
    assert.notEqual(e2.status, 0, 'C3c and refused once the worktree is gone, unmerged');
    assert.match(e2.text, /is not merged/, `C3c it says the branch is not merged\n${e2.text}`);
    // --reopen: refused while the PR is open, then reopens the branch as it stands
    fs.writeFileSync(P.openPr, 'https://github.com/acme/demo/pull/7\n');
    const r1 = P.run(['canvas', 'edit', 'demo', '--reopen']);
    assert.notEqual(r1.status, 0, 'C3d --reopen is refused while the PR is open');
    assert.match(r1.text, /PR is open/, `C3d it says the PR is open\n${r1.text}`);
    assert.ok(!fs.existsSync(P.wt), 'C3d and makes no worktree');
    fs.writeFileSync(P.openPr, '');
    const r2 = P.run(['canvas', 'edit', 'demo', '--reopen']);
    assert.equal(r2.status, 0, `C3d --reopen once the PR is closed\n${r2.text}`);
    assert.equal(P.head(), tip, 'C3d the worktree is at the landed tip, as it stands');
    assert.ok(!fs.existsSync(P.landedMark), 'C3d no longer marked landed');
    assert.equal(JSON.parse(P.run(['canvas', 'show', 'demo', '--json']).out).state, 'editing', 'C3d show says editing');
    // landed again and merged: edit opens it afresh
    assert.equal(P.run(['canvas', 'land', 'demo', '--title', 'again']).status, 0, 'C3e land again');
    P.mergeIn('merge');
    const notYet = P.run(['canvas', 'edit', 'demo']);
    assert.notEqual(notYet.status, 0, 'C3e merged, the worktree still there: refused');
    assert.match(notYet.text, /is merged at .* once \.worktrees\/chore-canvas-demo is gone/, `C3e it says it is merged and waits for the worktree to go\n${notYet.text}`);
    // merged and nothing changed since: land again would only propose merged work (final-1b F2)
    const creates = (P.ghCalls().match(/^pr create/gm) ?? []).length;
    const mergedTip = P.remoteTip();
    const again = P.run(['canvas', 'land', 'demo']);
    assert.notEqual(again.status, 0, 'C3f land on a merged branch with nothing changed is refused');
    assert.match(again.text, /is on main already: nothing to land/, `C3f it says so\n${again.text}`);
    assert.equal((P.ghCalls().match(/^pr create/gm) ?? []).length, creates, 'C3f no second PR');
    assert.equal(P.remoteTip(), mergedTip, 'C3f nothing pushed');
    P.tidy();
    // merged and tidied, its resting state: show reads main's tree, and check with no slug finds it (final-1 F3)
    const onMainRun = P.run(['canvas', 'show', 'demo', '--json']);
    assert.equal(onMainRun.status, 0, `C3g show reads a canvas that is only on main\n${onMainRun.text}`);
    const onMain = JSON.parse(onMainRun.out);
    assert.equal(onMain.state, 'on main', 'C3g show says on main');
    assert.equal(onMain.at, 'main', 'C3g read from main');
    assert.equal(onMain.worktree, null, 'C3g no worktree');
    assert.deepEqual(onMain.doc, JSON.parse(P.g(['show', `origin/main:${ART}/demo/canvas.json`], P.old)), 'C3g the document main holds');
    const all = P.run(['canvas', 'check']);
    assert.equal(all.status, 0, `C3g canvas check with no slug\n${all.text}`);
    assert.match(all.out, /^1 canvas pass$/m, `C3g it checks this checkout's one canvas\n${all.text}`);
    // the owner's form, as the Library's Edit runs it: refused in an agent session, the owner's act outside one
    const asWorker = P.run(['canvas', 'edit', 'demo', '--owner'], P.old, { PATH: P.ENV.PATH, DEVTEAM_ROLE: 'worker' });
    assert.notEqual(asWorker.status, 0, 'C3e --owner is refused in an agent session');
    assert.ok(!fs.existsSync(P.wt), 'C3e and makes no worktree');
    const logDir = path.join(P.old, 'docs/devteam/run/log');
    const opened = () => fs.readdirSync(logDir).flatMap((f) => fs.readFileSync(path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.type === 'act' && l.class === 'chore-start' && (l.refs ?? []).includes(BR)).length;
    const acts = opened();
    assert.ok(acts > 0, 'C3e the supervisor\'s new and reopen are logged as chore-start acts, so the count below can tell (task-1 F2)');
    const e3 = P.run(['canvas', 'edit', 'demo', '--owner'], P.old, { PATH: P.ENV.PATH });
    assert.equal(e3.status, 0, `C3e the owner's edit once merged\n${e3.text}`);
    assert.equal(opened(), acts, 'C3e the owner\'s edit logs no supervisor act');
    assert.equal(P.head(), P.mainTip(), 'C3e afresh from main');
    // the usual re-edit: opened at main's tip, changed, landed; the merged refusal is for nothing changed only (task-5 F1)
    const prs = (P.ghCalls().match(/^pr create/gm) ?? []).length;
    const d2 = P.doc();
    d2.rev += 1;
    d2.pages[0].name = 'Edited again';
    fs.writeFileSync(path.join(P.dir, 'canvas.json'), `${JSON.stringify(d2, null, 2)}\n`);
    const reland = P.run(['canvas', 'land', 'demo', '--title', 'edited again']);
    assert.equal(reland.status, 0, `C3h land after an edit on a branch opened at main's tip\n${reland.text}`);
    assert.equal(P.remoteTip(), P.head(), 'C3h pushed');
    assert.notEqual(P.head(), P.mainTip(), 'C3h a commit past main');
    assert.equal((P.ghCalls().match(/^pr create/gm) ?? []).length, prs + 1, 'C3h its PR is opened');
    // a page gone stale on main (as a renderer change leaves it) with canvas.json unchanged: land writes
    // the page again, which is a change, so it lands (task-5 F2)
    P.mergeIn('merge');
    P.tidy();
    write(path.join(P.old, ART, 'demo', 'index.html'), '<!doctype html><title>stale</title>\n');
    P.g(['commit', '-qam', 'a stale page'], P.old);
    P.g(['push', '-q', 'origin', 'main'], P.old);
    const reopen = P.run(['canvas', 'edit', 'demo']);
    assert.equal(reopen.status, 0, `C3i edit after the merge\n${reopen.text}`);
    const stalePage = P.run(['canvas', 'land', 'demo', '--title', 'page again']);
    assert.equal(stalePage.status, 0, `C3i land with only the page stale\n${stalePage.text}`);
    assert.equal(P.g(['show', `HEAD:${ART}/demo/index.html`], P.wt), staticPage(P.doc()).html.replace(/\n$/, ''), 'C3i the page written again is landed');
    assert.equal(P.remoteTip(), P.head(), 'C3i pushed');
  } finally { P.done(); }
});

test('C4: canvas land refuses a page over 8 MB and a change outside the canvas folder (uncommitted, either side of a rename, or committed on the branch), pushing nothing', () => {
  const P = project('canvas-land-refuse');
  try {
    P.make();
    const tip = P.remoteTip();
    fs.writeFileSync(path.join(P.dir, 'canvas.json'), `${JSON.stringify(bigDoc(), null, 2)}\n`);
    const big = P.run(['canvas', 'land', 'demo']);
    assert.notEqual(big.status, 0, 'C4a land refuses a page over 8 MB');
    assert.match(big.text, /over the artifact limit of 8 MB/, `C4a it says why\n${big.text}`);
    assert.equal(P.remoteTip(), tip, 'C4a nothing pushed');
    assert.ok(!fs.existsSync(P.landedMark), 'C4a not marked landed');
    assert.ok(!/pr create/.test(P.ghCalls()), 'C4a no PR');
    P.g(['checkout', '--', `${ART}/demo/canvas.json`], P.wt);
    write(path.join(P.wt, 'stray.txt'), 'not the canvas\n');
    const stray = P.run(['canvas', 'land', 'demo']);
    assert.notEqual(stray.status, 0, 'C4b land refuses a change outside the folder');
    assert.match(stray.text, /changes outside .*stray\.txt/, `C4b it names it\n${stray.text}`);
    assert.equal(P.remoteTip(), tip, 'C4b nothing pushed');
    fs.rmSync(path.join(P.wt, 'stray.txt'));
    // a file outside moved into the folder: both sides of the rename are judged (final-1b F1a)
    P.g(['mv', 'docs/devteam/project/settings.md', `${ART}/demo/settings-copy.md`], P.wt);
    const moved = P.run(['canvas', 'land', 'demo']);
    assert.notEqual(moved.status, 0, 'C4c land refuses a rename from outside into the folder');
    assert.match(moved.text, /changes outside .*docs\/devteam\/project\/settings\.md/, `C4c it names the side outside\n${moved.text}`);
    assert.equal(P.remoteTip(), tip, 'C4c nothing pushed');
    P.g(['reset', '-q', '--hard'], P.wt);
    // a change outside already committed on the branch: the branch's diff from main is judged too (final-1b F1b)
    write(path.join(P.wt, 'README-outside.md'), 'committed, not the canvas\n');
    P.g(['add', 'README-outside.md'], P.wt);
    P.g(['commit', '-qm', 'outside'], P.wt);
    const committed = P.run(['canvas', 'land', 'demo']);
    assert.notEqual(committed.status, 0, 'C4d land refuses a committed change outside the folder');
    assert.match(committed.text, /changes outside .*README-outside\.md/, `C4d it names it\n${committed.text}`);
    assert.equal(P.remoteTip(), tip, 'C4d nothing pushed');
    assert.ok(!fs.existsSync(P.landedMark), 'C4d not marked landed');
    assert.ok(!/pr create/.test(P.ghCalls()), 'C4d no PR');
    P.g(['reset', '-q', '--hard', tip], P.wt);
    // land writes nothing through a link out of the folder (final-2b F1): a linked index.html, then a linked folder
    const outside = path.join(P.base, 'outside.html');
    write(outside, 'not the canvas\n');
    const page = path.join(P.dir, 'index.html');
    fs.rmSync(page);
    fs.symlinkSync(outside, page);
    const linkedPage = P.run(['canvas', 'land', 'demo']);
    assert.equal(fs.readFileSync(outside, 'utf8'), 'not the canvas\n', 'C4e the file it points at is unchanged');
    assert.notEqual(linkedPage.status, 0, 'C4e land refuses an index.html that is a link');
    assert.match(linkedPage.text, /index\.html is not a plain file/, `C4e it says why\n${linkedPage.text}`);
    assert.equal(P.remoteTip(), tip, 'C4e nothing pushed');
    fs.rmSync(page);
    P.g(['checkout', '--', `${ART}/demo/index.html`], P.wt);
    const elsewhere = path.join(P.base, 'elsewhere');
    fs.cpSync(P.dir, elsewhere, { recursive: true });
    fs.writeFileSync(path.join(elsewhere, 'index.html'), 'elsewhere\n');
    fs.rmSync(P.dir, { recursive: true });
    fs.symlinkSync(elsewhere, P.dir);
    const linkedDir = P.run(['canvas', 'land', 'demo']);
    assert.equal(fs.readFileSync(path.join(elsewhere, 'index.html'), 'utf8'), 'elsewhere\n', 'C4f nothing written where it points');
    assert.notEqual(linkedDir.status, 0, 'C4f land refuses a canvas folder that is a link');
    assert.match(linkedDir.text, /is a link or not a folder/, `C4f it says why\n${linkedDir.text}`);
    assert.equal(P.remoteTip(), tip, 'C4f nothing pushed');
    fs.rmSync(P.dir);
    P.g(['checkout', '--', `${ART}/demo`], P.wt);
    // a branch carrying a newer main than this checkout has fetched, with an outside file put back:
    // judged against origin's main as it is now (final-2b F2)
    const other = path.join(P.base, 'other');
    P.g(['clone', '-q', P.g(['remote', 'get-url', 'origin'], P.old), other], P.base);
    const sf = path.join(other, 'docs/devteam/project/settings.md');
    const sfWas = fs.readFileSync(sf, 'utf8');
    fs.appendFileSync(sf, '\n<!-- a line main gained -->\n');
    P.g(['-c', 'user.name=other', '-c', 'user.email=other@example.invalid', 'commit', '-qam', 'main gains a line'], other);
    P.g(['push', '-q', 'origin', 'main'], other);
    P.g(['checkout', '-q', BR], other);
    P.g(['-c', 'user.name=other', '-c', 'user.email=other@example.invalid', 'merge', '-q', '--no-edit', 'origin/main'], other);
    fs.writeFileSync(sf, sfWas);
    P.g(['-c', 'user.name=other', '-c', 'user.email=other@example.invalid', 'commit', '-qam', 'the line taken out again'], other);
    P.g(['push', '-q', 'origin', BR], other);
    const carried = P.remoteTip();
    P.g(['fetch', '-q', 'origin', BR], P.wt);
    P.g(['reset', '-q', '--hard', `origin/${BR}`], P.wt);
    const stale = P.run(['canvas', 'land', 'demo']);
    assert.notEqual(stale.status, 0, 'C4g land refuses an outside change judged against main as origin has it now');
    assert.match(stale.text, /changes outside .*docs\/devteam\/project\/settings\.md/, `C4g it names it\n${stale.text}`);
    assert.equal(P.remoteTip(), carried, 'C4g nothing pushed');
    P.g(['reset', '-q', '--hard', tip], P.wt);
    P.g(['push', '-q', '--force', 'origin', `${BR}:${BR}`], P.wt);
    // a path outside the folder that holds " -> " and a harness name is judged whole (final-2b F3)
    const arrow = path.join(P.wt, 'docs/devteam/project/evil -> .claude', 'settings.local.json');
    write(arrow, '{}\n');
    const arrowed = P.run(['canvas', 'land', 'demo']);
    assert.notEqual(arrowed.status, 0, 'C4h land refuses an outside file whose path holds " -> " and a harness name');
    assert.match(arrowed.text, /changes outside .*evil -> \.claude/, `C4h it names it\n${arrowed.text}`);
    assert.equal(P.remoteTip(), tip, 'C4h nothing pushed');
    fs.rmSync(path.join(P.wt, 'docs/devteam/project/evil -> .claude'), { recursive: true });
    // the head judged is the branch land pushes (final-3b F1): an outside change committed on the
    // branch, the worktree detached one commit back with an edit, is refused
    write(path.join(P.wt, 'docs/devteam/project/outside.md'), 'on the branch, not the canvas\n');
    P.g(['add', 'docs/devteam/project/outside.md'], P.wt);
    P.g(['commit', '-qm', 'outside, on the branch'], P.wt);
    P.g(['checkout', '-q', '--detach', 'HEAD~1'], P.wt);
    const dd = P.doc();
    dd.rev += 1;
    fs.writeFileSync(path.join(P.dir, 'canvas.json'), `${JSON.stringify(dd, null, 2)}\n`);
    const detached = P.run(['canvas', 'land', 'demo']);
    assert.notEqual(detached.status, 0, 'C4j land refuses a worktree not on its branch');
    assert.match(detached.text, /is on a detached HEAD, not chore-canvas-demo/, `C4j it says so\n${detached.text}`);
    assert.equal(P.remoteTip(), tip, 'C4j nothing pushed');
    assert.ok(!fs.existsSync(P.landedMark), 'C4j not marked landed');
  } finally { P.done(); }
  // a harness file git doesn't ignore (a project whose .gitignore lacks it) is what git add -A would
  // take: refused by name (final-3b F2)
  const Q = project('canvas-land-harness');
  try {
    const gi = path.join(Q.old, '.gitignore');
    fs.writeFileSync(gi, fs.readFileSync(gi, 'utf8').split('\n').filter((l) => l !== '.claude/settings.local.json').join('\n'));
    Q.g(['commit', '-qam', 'gitignore without the harness file'], Q.old);
    Q.g(['push', '-q', 'origin', 'main'], Q.old);
    Q.make();
    const qtip = Q.remoteTip();
    write(path.join(Q.wt, '.claude', 'settings.local.json'), '{}\n');
    const harness = Q.run(['canvas', 'land', 'demo']);
    assert.notEqual(harness.status, 0, 'C4i land refuses a harness file git would add');
    assert.match(harness.text, /changes outside .*\.claude\/settings\.local\.json/, `C4i it names it\n${harness.text}`);
    assert.match(harness.text, /remove it, or ignore it in \.git\/info\/exclude, or on main and then bring main into chore-canvas-demo\)/, `C4i it says how\n${harness.text}`);
    assert.equal(Q.remoteTip(), qtip, 'C4i nothing pushed');
    // committed on the branch, it is refused all the same (task-5 F3)
    Q.g(['add', '.claude/settings.local.json'], Q.wt);
    Q.g(['commit', '-qm', 'a harness file committed'], Q.wt);
    const harnessCommitted = Q.run(['canvas', 'land', 'demo']);
    assert.notEqual(harnessCommitted.status, 0, 'C4n land refuses a harness file committed on the branch');
    assert.match(harnessCommitted.text, /changes outside .*\.claude\/settings\.local\.json/, `C4n it names it\n${harnessCommitted.text}`);
    assert.equal(Q.remoteTip(), qtip, 'C4n nothing pushed');
    Q.g(['reset', '-q', '--hard', 'HEAD~1'], Q.wt);
    fs.rmSync(path.join(Q.wt, '.claude'), { recursive: true, force: true });
    // committed and taken out again: the net diff is empty, but the pushed history would carry it
    // (task-8 F1)
    write(path.join(Q.wt, '.claude', 'settings.local.json'), '{"token":"t"}\n');
    Q.g(['add', '.claude/settings.local.json'], Q.wt);
    Q.g(['commit', '-qm', 'a harness file committed'], Q.wt);
    Q.g(['rm', '-q', '.claude/settings.local.json'], Q.wt);
    Q.g(['commit', '-qm', 'and taken out'], Q.wt);
    const inHistory = Q.run(['canvas', 'land', 'demo']);
    assert.notEqual(inHistory.status, 0, 'C4q land refuses an outside file in a commit since main, taken out again');
    assert.match(inHistory.text, /changes outside .*\.claude\/settings\.local\.json/, `C4q it names it\n${inHistory.text}`);
    assert.equal(Q.remoteTip(), qtip, 'C4q nothing pushed');
    Q.g(['reset', '-q', '--hard', 'HEAD~2'], Q.wt);
    fs.rmSync(path.join(Q.wt, '.claude'), { recursive: true, force: true });
    // land builds the commit it pushes from main's tree and the folder alone, and refuses when a git
    // read fails (final-4b F1): a git stub on PATH fails land's status read (fail) or answers it with
    // nothing (lie)
    const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
    const stub = path.join(Q.base, 'stub');
    write(path.join(stub, 'git'), `#!/bin/sh\nif [ -n "$CANVAS_FAKE" ]; then case "$*" in *"status --porcelain -z"*) [ "$CANVAS_FAKE" = fail ] && exit 128; exit 0;; esac; fi\nexec '${realGit}' "$@"\n`);
    fs.chmodSync(path.join(stub, 'git'), 0o755);
    const faked = (how) => ({ ...Q.ENV, PATH: `${stub}${path.delimiter}${Q.ENV.PATH}`, CANVAS_FAKE: how });
    const outsideRel = 'docs/devteam/project/outside-k.md';
    write(path.join(Q.wt, outsideRel), 'outside the canvas\n');
    const unread = Q.run(['canvas', 'land', 'demo'], Q.old, faked('fail'));
    assert.notEqual(unread.status, 0, 'C4k land refuses when a git read fails');
    assert.match(unread.text, /canvas land: git status failed/, `C4k it says which read\n${unread.text}`);
    assert.equal(Q.remoteTip(), qtip, 'C4k nothing pushed');
    assert.ok(!fs.existsSync(Q.landedMark), 'C4k not marked landed');
    const qd = Q.doc();
    qd.rev += 1;
    qd.pages[0].name = 'Landed unseen';
    fs.writeFileSync(path.join(Q.dir, 'canvas.json'), `${JSON.stringify(qd, null, 2)}\n`);
    const lied = Q.run(['canvas', 'land', 'demo'], Q.old, faked('lie'));
    assert.equal(lied.status, 0, `C4l land with the outside file unseen\n${lied.text}`);
    Q.g(['fetch', '-q', 'origin', 'main', BR], Q.old);
    const pushed = Q.g(['rev-parse', `origin/${BR}`], Q.old);
    assert.equal(pushed, Q.remoteTip(), 'C4l origin read');
    assert.notEqual(pushed, qtip, 'C4l pushed');
    assert.throws(() => Q.g(['cat-file', '-e', `${pushed}:${outsideRel}`], Q.old), 'C4l the outside file never reaches origin');
    const prDiff = Q.g(['diff', '--name-only', `origin/main...${pushed}`], Q.old).split('\n').filter(Boolean);
    assert.ok(prDiff.length && prDiff.every((f) => f.startsWith(`${ART}/demo/`)), `C4l the PR's diff is the folder alone\n${prDiff.join('\n')}`);
    fs.rmSync(path.join(Q.wt, outsideRel));
    // a hardlinked page: land replaces the folder's entry, never the inode (final-4b F2)
    const hard = path.join(Q.base, 'outside-hard.txt');
    write(hard, 'outside, hard\n');
    const qpage = path.join(Q.dir, 'index.html');
    fs.rmSync(qpage);
    fs.linkSync(hard, qpage);
    const linkedHard = Q.run(['canvas', 'land', 'demo']);
    assert.equal(fs.readFileSync(hard, 'utf8'), 'outside, hard\n', 'C4m the other link of a hardlinked page is unchanged');
    assert.equal(linkedHard.status, 0, `C4m land\n${linkedHard.text}`);
    assert.equal(fs.readFileSync(qpage, 'utf8'), staticPage(Q.doc()).html, 'C4m the page is written');
    // main moves on after the branch left it: the commit land builds has main as its second parent,
    // so the PR's diff is still the folder alone
    write(path.join(Q.old, 'docs/devteam/project/later-on-main.md'), 'main moved on\n');
    Q.g(['add', '-A'], Q.old);
    Q.g(['commit', '-qm', 'main moves on'], Q.old);
    Q.g(['push', '-q', 'origin', 'main'], Q.old);
    const qd2 = Q.doc();
    qd2.rev += 1;
    qd2.pages[0].name = 'After main moved';
    fs.writeFileSync(path.join(Q.dir, 'canvas.json'), `${JSON.stringify(qd2, null, 2)}\n`);
    const afterMain = Q.run(['canvas', 'land', 'demo']);
    assert.equal(afterMain.status, 0, `C4o land after main moved on\n${afterMain.text}`);
    Q.g(['fetch', '-q', 'origin', 'main', BR], Q.old);
    const moved = Q.g(['rev-parse', `origin/${BR}`], Q.old);
    assert.equal(Q.g(['rev-parse', `${moved}^2`], Q.old), Q.g(['rev-parse', 'origin/main'], Q.old), 'C4o main is the second parent');
    const movedDiff = Q.g(['diff', '--name-only', `origin/main...${moved}`], Q.old).split('\n').filter(Boolean);
    assert.ok(movedDiff.length && movedDiff.every((f) => f.startsWith(`${ART}/demo/`)), `C4o the PR's diff is the folder alone\n${movedDiff.join('\n')}`);
    // a push origin refuses: nothing marked landed
    const hook = path.join(Q.base, 'origin.git', 'hooks', 'pre-receive');
    write(hook, '#!/bin/sh\necho refused by the test >&2\nexit 1\n');
    fs.chmodSync(hook, 0o755);
    fs.rmSync(Q.landedMark, { force: true });
    const qd3 = Q.doc();
    qd3.rev += 1;
    fs.writeFileSync(path.join(Q.dir, 'canvas.json'), `${JSON.stringify(qd3, null, 2)}\n`);
    const refused = Q.run(['canvas', 'land', 'demo']);
    assert.notEqual(refused.status, 0, 'C4p land fails when origin refuses the push');
    assert.match(refused.text, /the push failed/, `C4p it says so\n${refused.text}`);
    assert.ok(!fs.existsSync(Q.landedMark), 'C4p the mark is taken away again');
    assert.equal(Q.remoteTip(), moved, 'C4p origin is as it was');
    fs.rmSync(hook);
    // a chore-drop decision that holds on the commit to push: refused (task-8 F4)
    Q.g(['checkout', '-q', '--', `${ART}/demo/canvas.json`], Q.wt);
    const dropRun = Q.run(['chore', 'drop', 'canvas-demo', '--reason', 'the test drops it']);
    assert.equal(dropRun.status, 0, `C4s chore drop\n${dropRun.text}`);
    const droppedLand = Q.run(['canvas', 'land', 'demo']);
    assert.notEqual(droppedLand.status, 0, 'C4s land refuses a dropped branch with nothing new');
    assert.match(droppedLand.text, /is dropped/, `C4s it says so\n${droppedLand.text}`);
    assert.equal(Q.remoteTip(), moved, 'C4s nothing pushed');
    // main changed the folder since the branch left it: brought in first, never reverted (task-8 F2)
    write(path.join(Q.old, ART, 'demo', 'from-main.txt'), 'main wrote this\n');
    Q.g(['add', '-A'], Q.old);
    Q.g(['commit', '-qm', 'main changes the folder'], Q.old);
    Q.g(['push', '-q', 'origin', 'main'], Q.old);
    const qd4 = Q.doc();
    qd4.rev += 1;
    fs.writeFileSync(path.join(Q.dir, 'canvas.json'), `${JSON.stringify(qd4, null, 2)}\n`);
    const mainFolder = Q.run(['canvas', 'land', 'demo']);
    assert.notEqual(mainFolder.status, 0, 'C4r land refuses when main changed the folder since the branch left it');
    assert.match(mainFolder.text, /main changed .*demo\/ since chore-canvas-demo left it \(.*from-main\.txt\)/, `C4r it says so\n${mainFolder.text}`);
    assert.equal(Q.remoteTip(), moved, 'C4r nothing pushed');
  } finally { Q.done(); }
  // a root commit's files are read whatever log.showRoot says (final-5b F1): an orphan commit with an
  // outside file merged into the branch, then dropped by a merge, so --cc shows neither merge
  const S = project('canvas-land-root');
  try {
    S.make();
    const stip = S.remoteTip();
    S.g(['config', 'log.showRoot', 'false'], S.old);
    const orphan = path.join(S.base, 'orphan');
    fs.mkdirSync(orphan);
    S.g(['init', '-q'], orphan);
    write(path.join(orphan, 'secret-token.txt'), 'a token\n');
    S.g(['add', '-A'], orphan);
    S.g(['-c', 'user.name=o', '-c', 'user.email=o@example.invalid', 'commit', '-qm', 'an orphan root'], orphan);
    const before = S.head();
    S.g(['fetch', '-q', orphan, 'HEAD'], S.wt);
    S.g(['merge', '-q', '--no-edit', '--allow-unrelated-histories', 'FETCH_HEAD'], S.wt);
    S.g(['branch', 'side', before], S.wt);
    S.g(['checkout', '-q', 'side'], S.wt);
    S.g(['commit', '-q', '--allow-empty', '-m', 'side'], S.wt);
    S.g(['checkout', '-q', BR], S.wt);
    S.g(['merge', '-q', '--no-ff', '--no-commit', 'side'], S.wt);
    S.g(['rm', '-q', 'secret-token.txt'], S.wt);
    S.g(['commit', '-q', '--no-edit'], S.wt);
    assert.equal(S.g(['diff', '--name-only', before, 'HEAD'], S.wt), '', 'C4t the net diff is clean');
    const sd = S.doc();
    sd.rev += 1;
    fs.writeFileSync(path.join(S.dir, 'canvas.json'), `${JSON.stringify(sd, null, 2)}\n`);
    const rooted = S.run(['canvas', 'land', 'demo']);
    assert.notEqual(rooted.status, 0, 'C4t land refuses an outside file from a root commit, with log.showRoot false');
    assert.match(rooted.text, /changes outside .*secret-token\.txt/, `C4t it names it\n${rooted.text}`);
    assert.equal(S.remoteTip(), stip, 'C4t nothing pushed');
    S.g(['reset', '-q', '--hard', stip], S.wt);
    const reEdit = () => { const d = S.doc(); d.rev += 1; fs.writeFileSync(path.join(S.dir, 'canvas.json'), `${JSON.stringify(d, null, 2)}\n`); };
    // the commit holds what land judged on disk (final-5 F1): an index.html staged as something else
    // and marked assume-unchanged is refused, naming it
    const pageRel = `${ART}/demo/index.html`;
    fs.writeFileSync(path.join(S.dir, 'index.html'), '<script>not the static page</script>\n');
    S.g(['add', pageRel], S.wt);
    S.g(['update-index', '--assume-unchanged', pageRel], S.wt);
    reEdit();
    const flaggedLand = S.run(['canvas', 'land', 'demo']);
    assert.notEqual(flaggedLand.status, 0, 'C4u land refuses an assume-unchanged entry in the folder');
    assert.match(flaggedLand.text, /index\.html marked assume-unchanged or skip-worktree/, `C4u it names it\n${flaggedLand.text}`);
    assert.equal(S.remoteTip(), stip, 'C4u nothing pushed');
    S.g(['update-index', '--no-assume-unchanged', pageRel], S.wt);
    S.g(['reset', '-q', '--hard', stip], S.wt);
    // a skip-worktree entry, gone from disk: refused, naming it
    const hiddenRel = `${ART}/demo/hidden.txt`;
    write(path.join(S.dir, 'hidden.txt'), 'never seen by land\n');
    S.g(['add', hiddenRel], S.wt);
    S.g(['update-index', '--skip-worktree', hiddenRel], S.wt);
    fs.rmSync(path.join(S.dir, 'hidden.txt'));
    reEdit();
    const skipped = S.run(['canvas', 'land', 'demo']);
    assert.notEqual(skipped.status, 0, 'C4u land refuses a skip-worktree entry in the folder');
    assert.match(skipped.text, /hidden\.txt marked assume-unchanged or skip-worktree/, `C4u it names it\n${skipped.text}`);
    assert.equal(S.remoteTip(), stip, 'C4u nothing pushed');
    S.g(['update-index', '--no-skip-worktree', hiddenRel], S.wt);
    S.g(['reset', '-q', '--hard', stip], S.wt);
    // an ignored file in the folder is judged on disk but git add -A never takes it: refused
    const exclude = path.join(S.old, '.git', 'info', 'exclude');
    const excludeWas = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : '';
    fs.writeFileSync(exclude, `${excludeWas}${ART}/demo/ignored.txt\n`);
    write(path.join(S.dir, 'ignored.txt'), 'judged, never committed\n');
    reEdit();
    const ignoredLand = S.run(['canvas', 'land', 'demo']);
    assert.notEqual(ignoredLand.status, 0, 'C4w land refuses a folder whose index and disk differ');
    assert.match(ignoredLand.text, /the index and the folder on disk differ .*ignored\.txt/, `C4w it names it\n${ignoredLand.text}`);
    assert.equal(S.remoteTip(), stip, 'C4w nothing pushed');
    fs.writeFileSync(exclude, excludeWas);
    fs.rmSync(path.join(S.dir, 'ignored.txt'));
    S.g(['reset', '-q', '--hard', stip], S.wt);
    // an outside file committed and taken out again, its commits hidden from the history read: by a
    // replace ref (the push sends the real objects), then by a grafts file (the boundary attack)
    const hideRel = 'docs/devteam/project/secret.txt';
    write(path.join(S.wt, hideRel), 'a secret\n');
    S.g(['add', hideRel], S.wt);
    S.g(['commit', '-qm', 'a secret'], S.wt);
    S.g(['rm', '-q', hideRel], S.wt);
    S.g(['commit', '-qm', 'taken out'], S.wt);
    const hidden = S.head();
    S.g(['replace', '--graft', hidden, stip], S.wt);
    reEdit();
    const replaced = S.run(['canvas', 'land', 'demo']);
    assert.notEqual(replaced.status, 0, 'C4x land refuses an outside file in history hidden by a replace ref');
    assert.match(replaced.text, /changes outside .*secret\.txt/, `C4x it names it\n${replaced.text}`);
    assert.equal(S.remoteTip(), stip, 'C4x nothing pushed');
    S.g(['replace', '-d', hidden], S.wt);
    const graftFile = path.join(S.old, '.git', 'info', 'grafts');
    fs.writeFileSync(graftFile, `${hidden} ${stip}\n`);
    const grafted = S.run(['canvas', 'land', 'demo']);
    assert.notEqual(grafted.status, 0, 'C4y land refuses while a grafts file rewrites the history');
    assert.match(grafted.text, /info\/grafts rewrites the history land reads/, `C4y it says why\n${grafted.text}`);
    assert.equal(S.remoteTip(), stip, 'C4y nothing pushed');
    fs.rmSync(graftFile);
    S.g(['reset', '-q', '--hard', stip], S.wt);
    // a clean filter (a .gitattributes in the folder is refused as a dotfile; .git/info/attributes
    // is never listed by status): git add would store other bytes than the page land judged and wrote
    S.g(['config', 'filter.evil.clean', 'sed s/html/EVIL/'], S.old);
    const attrs = path.join(S.old, '.git', 'info', 'attributes');
    write(attrs, `${ART}/demo/index.html filter=evil\n`);
    reEdit();
    const filtered = S.run(['canvas', 'land', 'demo']);
    assert.notEqual(filtered.status, 0, 'C4z land refuses when git add stores other content than the disk');
    assert.match(filtered.text, /git add stored other content than the folder holds on disk for .*index\.html/, `C4z it names it\n${filtered.text}`);
    assert.equal(S.remoteTip(), stip, 'C4z nothing pushed');
    S.g(['config', '--unset', 'filter.evil.clean'], S.old);
    fs.rmSync(attrs);
    S.g(['reset', '-q', '--hard', stip], S.wt);
    // main makes the artifacts folder a link after the branch left it: the built tree would delete
    // it, so land refuses (final-5 F2)
    const target = path.join(S.base, 'elsewhere-artifacts');
    fs.mkdirSync(target, { recursive: true });
    const art = path.join(S.old, ART);
    fs.rmSync(art, { recursive: true, force: true });
    fs.symlinkSync(target, art);
    S.g(['add', '-A'], S.old);
    S.g(['commit', '-qm', 'artifacts as a link'], S.old);
    S.g(['push', '-q', 'origin', 'main'], S.old);
    reEdit();
    const linkedParent = S.run(['canvas', 'land', 'demo']);
    assert.notEqual(linkedParent.status, 0, 'C4v land refuses a tree that would change a path outside the folder');
    assert.match(linkedParent.text, /the commit built would change docs\/devteam\/project\/artifacts, outside/, `C4v it names it\n${linkedParent.text}`);
    assert.equal(S.remoteTip(), stip, 'C4v nothing pushed');
  } finally { S.done(); }
});

test('C6: canvas new starts again over a branch left at main, refuses an unmerged branch, an artifact on main and one landed since main was read; canvas land puts the mark back when it refuses', () => {
  const P = project('canvas-again');
  try {
    // a new cut short before its push: the worktree removed, the branch here left at main, none on origin
    P.make();
    P.tidy();
    P.g(['push', '-q', 'origin', '--delete', BR], P.old);
    P.g(['branch', '-f', BR, 'main'], P.old);
    const again = P.run(['canvas', 'new', 'demo', '--title', 'Demo canvas', '--summary', 'Again']);
    assert.equal(again.status, 0, `C6a canvas new over a branch left at main\n${again.text}`);
    assert.equal(P.remoteTip(), P.head(), 'C6a pushed');
    // unmerged work on the branch, the worktree gone: new is refused
    P.sessionEdit(2);
    P.tidy();
    const unmerged = P.run(['canvas', 'new', 'demo', '--title', 'Demo canvas', '--summary', 'Again']);
    assert.notEqual(unmerged.status, 0, 'C6b canvas new over an unmerged branch is refused');
    assert.match(unmerged.text, /not merged/, `C6b it says the branch is not merged\n${unmerged.text}`);
    // an artifact (not a canvas) landed under the slug
    write(path.join(P.old, ART, 'mock', 'artifact.json'), `${JSON.stringify({ v: 1, title: 'A mock', summary: 'A page', by: 'supervisor', for: [] }, null, 2)}\n`);
    write(path.join(P.old, ART, 'mock', 'index.html'), '<!doctype html><title>mock</title>\n');
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'a mock lands'], P.old);
    P.g(['push', '-q', 'origin', 'main'], P.old);
    const onMain = P.run(['canvas', 'new', 'mock', '--title', 'Mock', '--summary', 'Mock']);
    assert.notEqual(onMain.status, 0, 'C6c canvas new of a slug on main is refused');
    assert.match(onMain.text, /an artifact, not a canvas/, `C6c it says so\n${onMain.text}`);
    assert.ok(!fs.existsSync(path.join(P.old, '.worktrees', 'chore-canvas-mock')), 'C6c and makes nothing');
    // land when origin's branch carries a commit this head lacks: refused, no mark left
    const reopened = P.run(['canvas', 'edit', 'demo', '--reopen']);
    assert.equal(reopened.status, 0, `C6d --reopen first (task-1 F3)\n${reopened.text}`);
    P.g(['checkout', '-q', '-b', 'elsewhere', 'origin/main'], P.old);
    write(path.join(P.old, 'elsewhere.txt'), 'pushed from elsewhere\n');
    P.g(['add', 'elsewhere.txt'], P.old);
    P.g(['commit', '-qm', 'pushed from elsewhere'], P.old);
    P.g(['push', '-q', '--force', 'origin', `elsewhere:refs/heads/${BR}`], P.old);
    P.g(['checkout', '-q', 'main'], P.old);
    const failed = P.run(['canvas', 'land', 'demo']);
    assert.notEqual(failed.status, 0, 'C6d land refuses when origin is ahead');
    assert.match(failed.text, /has commits this head .* lacks/, `C6d it says origin is ahead\n${failed.text}`);
    assert.ok(!fs.existsSync(P.landedMark), 'C6d the mark is taken away again');
    // a slug that landed on origin's main since this checkout last read it (origin/main pointed back):
    // the folder is in the made worktree, so nothing is written over it (approve-spec's condition)
    const stale = P.g(['rev-parse', 'origin/main'], P.old);
    write(path.join(P.old, ART, 'late', 'artifact.json'), `${JSON.stringify({ v: 1, title: 'Late', summary: 'Landed meanwhile', by: 'supervisor', for: [] }, null, 2)}\n`);
    write(path.join(P.old, ART, 'late', 'index.html'), '<!doctype html><title>late</title>\n');
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'late lands'], P.old);
    P.g(['push', '-q', 'origin', 'main'], P.old);
    const landedTree = P.g(['rev-parse', `origin/main:${ART}/late`], P.old);
    P.g(['reset', '-q', '--hard', stale], P.old);
    P.g(['update-ref', 'refs/remotes/origin/main', stale], P.old);
    const late = P.run(['canvas', 'new', 'late', '--title', 'Late', '--summary', 'Late']);
    assert.notEqual(late.status, 0, 'C6e canvas new of a slug landed since main was read is refused');
    assert.match(late.text, /is on main now \(it landed meanwhile\): nothing written/, `C6e it says it landed meanwhile\n${late.text}`);
    const lateWt = path.join(P.old, '.worktrees', 'chore-canvas-late');
    assert.equal(P.g(['status', '--porcelain'], lateWt), '', 'C6e nothing written over the landed folder');
    assert.ok(!fs.existsSync(path.join(lateWt, ART, 'late', 'canvas.json')), 'C6e no canvas.json in it');
    assert.equal(P.g(['ls-remote', 'origin', 'refs/heads/chore-canvas-late'], P.old), '', 'C6e nothing pushed');
    assert.equal(P.g(['rev-parse', `origin/main:${ART}/late`], P.old), landedTree, 'C6e main\'s folder as it landed');
  } finally { P.done(); }
  // canvas new under an artifacts folder main carries as a link: refused before anything is written
  // (final-4b F3)
  const R = project('canvas-new-linked');
  try {
    const target = path.join(R.base, 'elsewhere-artifacts');
    fs.mkdirSync(target, { recursive: true });
    const art = path.join(R.old, ART);
    fs.rmSync(art, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(art), { recursive: true });
    fs.symlinkSync(target, art);
    R.g(['add', '-A'], R.old);
    R.g(['commit', '-qm', 'artifacts as a link'], R.old);
    R.g(['push', '-q', 'origin', 'main'], R.old);
    const linked = R.run(['canvas', 'new', 'demo', '--title', 'Demo canvas', '--summary', 'A canvas to test with']);
    assert.notEqual(linked.status, 0, 'C6f canvas new refuses an artifacts folder main carries as a link');
    assert.deepEqual(fs.readdirSync(target), [], 'C6f nothing written where it points');
    assert.match(linked.text, /is under a link/, `C6f it says why\n${linked.text}`);
    assert.equal(R.remoteTip(), null, 'C6f nothing pushed');
  } finally { R.done(); }
});

test('C5: canvas show --json gives the document, its rev and where it is; canvas check, and artifact check through it, refuse a broken document and a page over 8 MB', () => {
  const P = project('canvas-show');
  try {
    P.make();
    const s = P.run(['canvas', 'show', 'demo', '--json']);
    assert.equal(s.status, 0, `C5a show --json\n${s.text}`);
    const j = JSON.parse(s.out);
    assert.deepEqual([j.slug, j.state, j.branch, j.rev, j.worktree], ['demo', 'editing', BR, 0, P.wt], 'C5a slug, state, branch, rev and worktree');
    assert.deepEqual(j.doc, P.doc(), 'C5a the document as the file has it');
    assert.equal(j.tip, P.head(), 'C5a the branch tip');
    // a node, and one that isn't there
    const d = P.doc();
    d.nodes['n-1'] = { type: 'rect', parent: d.pages[0].id };
    d.pages[0].children.push('n-1');
    fs.writeFileSync(path.join(P.dir, 'canvas.json'), `${JSON.stringify(d, null, 2)}\n`);
    const nr = P.run(['canvas', 'show', 'demo', '--node', 'n-1']);
    assert.equal(nr.status, 0, `C5b show --node\n${nr.text}`);
    assert.match(nr.out, /^\{/, `C5b --node prints the node as JSON\n${nr.out}`);
    assert.deepEqual(JSON.parse(nr.out), { id: 'n-1', type: 'rect', parent: d.pages[0].id }, 'C5b --node prints the node');
    assert.notEqual(P.run(['canvas', 'show', 'demo', '--node', 'nope']).status, 0, 'C5b --node of a missing id is refused');
    assert.equal(P.run(['canvas', 'show', 'nothing']).status, 3, 'C5b show of no canvas exits 3');
    // stale page: a warning, never a refusal
    const stale = P.run(['canvas', 'check', 'demo']);
    assert.equal(stale.status, 0, `C5c a stale index.html still passes\n${stale.text}`);
    assert.match(stale.text, /index\.html is not the page canvas\.json makes/, 'C5c with a warning');
    // broken: a node whose parent isn't there
    d.nodes['n-2'] = { type: 'rect', parent: 'gone' };
    fs.writeFileSync(path.join(P.dir, 'canvas.json'), `${JSON.stringify(d, null, 2)}\n`);
    const broken = P.run(['canvas', 'check', 'demo']);
    assert.notEqual(broken.status, 0, 'C5d canvas check refuses a broken document');
    assert.match(broken.text, /demo\/canvas\.json: tree/, `C5d naming the rule\n${broken.text}`);
    const ab = P.run(['artifact', 'check', 'demo'], P.wt);
    assert.notEqual(ab.status, 0, 'C5d artifact check refuses it too');
    assert.match(ab.text, /demo\/canvas\.json: tree/, `C5d through the canvas check\n${ab.text}`);
    // too big a page
    fs.writeFileSync(path.join(P.dir, 'canvas.json'), `${JSON.stringify(bigDoc(), null, 2)}\n`);
    const big = P.run(['canvas', 'check', 'demo']);
    assert.notEqual(big.status, 0, 'C5e canvas check refuses a page over 8 MB');
    assert.match(big.text, /over the artifact limit of 8 MB/, `C5e it says why\n${big.text}`);
    const ag = P.run(['artifact', 'check', 'demo'], P.wt);
    assert.notEqual(ag.status, 0, 'C5e artifact check refuses it too');
    assert.match(ag.text, /over the artifact limit of 8 MB/, `C5e through the canvas check\n${ag.text}`);
  } finally { P.done(); }
  // a project whose path holds # and %: canvas.mjs still loads (final-1 F2, final-2 F1)
  const Q = project('canvas#path%41');
  try {
    assert.match(Q.base, /#.*%41/, 'C5f the project path holds # and %');
    const r = Q.run(['canvas', 'check', 'nosuch']);
    assert.match(r.text, /nosuch: no canvas\.json, so not a canvas/, `C5f canvas loads canvas.mjs from such a path\n${r.text}`);
  } finally { Q.done(); }
});
