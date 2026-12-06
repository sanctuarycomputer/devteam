// kit-655: canvas new, edit, show and check; kit-1240: canvas land (C4, C8-C12), in a scratch project with a
// bare remote (gh stubbed where a PR is looked up). A canvas is an artifact folder holding
// canvas.json on its own chore branch, chore-canvas-<slug>, in .worktrees/chore-canvas-<slug>
// (design-canvas, "Where a canvas lives, who commits it"). No test here is a measured canvas test
// (contracts/canvas.md §13): their names are C<n>, never the measure's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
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

// a commit-graph (generation v1, as git writes it) whose entry for main's first parent is given tip as a
// second parent, generations raised to match: git reads every ancestor's parents from the graph, and only the
// commits named from their objects (final-10b F1's forgery)
function forgeGraph(P, tip, m) {
  const mp = P.g(['rev-parse', `${m}^1`], P.old);
  P.g(['-c', 'commitGraph.generationVersion=1', 'commit-graph', 'write', '--reachable'], P.old);
  const f = path.join(P.old, '.git', 'objects', 'info', 'commit-graph');
  const b = fs.readFileSync(f);
  assert.equal(b.toString('latin1', 0, 4), 'CGPH', 'a commit-graph');
  const chunks = {};
  for (let i = 0; i <= b[6]; i++) { const o = 8 + i * 12; chunks[b.toString('latin1', o, o + 4)] = Number(b.readBigUInt64BE(o + 4)); }
  assert.ok(!chunks.GDA2, 'generation v1, no GDA2 chunk');
  const N = b.readUInt32BE(chunks.OIDF + 255 * 4);
  const idx = (h) => { for (let i = 0; i < N; i++) if (b.toString('hex', chunks.OIDL + i * 20, chunks.OIDL + i * 20 + 20) === h) return i; throw new Error(`not in the graph: ${h}`); };
  const at = (i) => chunks.CDAT + i * 36;
  const gen = (i) => b.readUInt32BE(at(i) + 28) >>> 2;
  const setGen = (i, g) => { const v = b.readUInt32BE(at(i) + 28); b.writeUInt32BE(((g << 2) | (v & 3)) >>> 0, at(i) + 28); };
  const ip = idx(mp); const it = idx(tip); const im = idx(m);
  if (b.readUInt32BE(at(ip) + 24) === 0x70000000) b.writeUInt32BE(it, at(ip) + 24); else b.writeUInt32BE(it, at(ip) + 20);
  if (gen(ip) <= gen(it)) setGen(ip, gen(it) + 1);
  if (gen(im) <= gen(ip)) setGen(im, gen(ip) + 1);
  crypto.createHash('sha1').update(b.subarray(0, b.length - 20)).digest().copy(b, b.length - 20);
  fs.chmodSync(f, 0o644);
  fs.writeFileSync(f, b);
  return f;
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

test('C3: a canvas marked landed (run/canvas/<slug>.landed, written here by hand, as kit-1240\'s land writes it): show says so, edit refuses until merged, --reopen reopens a branch whose PR was closed; merged and tidied, show reads main and check finds it; the owner\'s edit', () => {
  const P = project('canvas-landed');
  try {
    P.make();
    P.sessionEdit(1);
    const mark = (head) => { fs.mkdirSync(path.dirname(P.landedMark), { recursive: true }); fs.writeFileSync(P.landedMark, `${JSON.stringify({ at: new Date().toISOString(), head })}\n`); };
    mark(P.head());
    const show = JSON.parse(P.run(['canvas', 'show', 'demo', '--json']).out);
    assert.equal(show.state, 'landed', 'C3b show says landed');
    // the text form: the landing's commit, and never "at null" while land hasn't pushed it (final-1 F3)
    const shown = P.run(['canvas', 'show', 'demo']);
    assert.match(shown.out, new RegExp(`^landed \\S+ at ${P.head()}: read-only until merged`, 'm'), `C3b show's text names the landing's commit\n${shown.text}`);
    mark(null);
    const pending = P.run(['canvas', 'show', 'demo']);
    assert.match(pending.out, /^landed \S+ \(its commit not pushed yet: land is running, or stopped\)/m, `C3b with no commit yet it says so\n${pending.text}`);
    assert.doesNotMatch(pending.out, /null/, `C3b and never prints null\n${pending.text}`);
    mark(P.head());
    // edit refuses until merged: with the worktree, then without it
    const e1 = P.run(['canvas', 'edit', 'demo']);
    assert.notEqual(e1.status, 0, 'C3c edit is refused while marked landed');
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
    // marked landed again and merged: edit waits for the worktree to go
    P.sessionEdit(2);
    mark(P.head());
    const beforeMerge = P.mainTip();
    P.mergeIn('merge');
    const notYet = P.run(['canvas', 'edit', 'demo']);
    assert.notEqual(notYet.status, 0, 'C3e merged, the worktree still there: refused');
    assert.match(notYet.text, /is merged at .* once \.worktrees\/chore-canvas-demo is gone/, `C3e it says it is merged and waits for the worktree to go\n${notYet.text}`);
    P.tidy();
    // --reopen of a merged branch: refused, so its old tip is never opened over main (final-7b F3), even
    // while this checkout's origin/main is from before the merge (it had not fetched): main is read from
    // origin first (final-9b F2)
    P.g(['update-ref', 'refs/remotes/origin/main', beforeMerge], P.old);
    const r3 = P.run(['canvas', 'edit', 'demo', '--reopen']);
    assert.notEqual(r3.status, 0, 'C3f --reopen of a merged branch is refused');
    assert.match(r3.text, /is merged at .*: canvas edit demo \(without --reopen\) opens it again from main/, `C3f it says it is merged and edit opens it from main\n${r3.text}`);
    assert.ok(!fs.existsSync(P.wt), 'C3f and makes no worktree');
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
    // the mark written before the merge is stale now: plain edit clears it (final-7b F2)
    assert.ok(!fs.existsSync(P.landedMark), 'C3e plain edit clears the stale landed mark');
    assert.equal(JSON.parse(P.run(['canvas', 'show', 'demo', '--json']).out).state, 'editing', 'C3e show says editing');
  } finally { P.done(); }
});

test('C6: canvas new starts again over a branch left at main, refuses an unmerged branch, an artifact on main, one landed while this checkout\'s origin/main points back, and a file or gitlink at the slug\'s path', () => {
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
    // a slug that landed on origin's main since this checkout last read it (origin/main pointed back):
    // main is read from origin by sha before anything is judged (final-8 F1), so the on-main guard refuses
    // it and nothing is made (approve-spec's condition; the folder guard stays for a race)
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
    assert.match(late.text, /late is on main already: an artifact, not a canvas/, `C6e it says it is on main, read from origin\n${late.text}`);
    assert.ok(!fs.existsSync(path.join(P.old, '.worktrees', 'chore-canvas-late')), 'C6e and makes no worktree');
    assert.equal(P.g(['ls-remote', 'origin', 'refs/heads/chore-canvas-late'], P.old), '', 'C6e nothing pushed');
    assert.equal(P.g(['rev-parse', `origin/main:${ART}/late`], P.old), landedTree, 'C6e main\'s folder as it landed');
    // a file, and a gitlink, at a slug's path on main: not an artifact's folder, and new says so before it
    // makes anything (final-9 F2, final-9b F3)
    P.g(['reset', '-q', '--hard', P.mainTip()], P.old);
    write(path.join(P.old, ART, 'plain'), 'a file, not a folder\n');
    P.g(['add', '-A'], P.old);
    P.g(['update-index', '--add', '--cacheinfo', `160000,${P.mainTip()},${ART}/sub`], P.old);
    P.g(['commit', '-qm', 'a file and a gitlink under artifacts'], P.old);
    P.g(['push', '-q', 'origin', 'main'], P.old);
    for (const [slug, kind] of [['plain', 'a file'], ['sub', 'a gitlink']]) {
      const r = P.run(['canvas', 'new', slug, '--title', 'X', '--summary', 'X']);
      assert.notEqual(r.status, 0, `C6g canvas new of a slug main holds as ${kind} is refused`);
      assert.match(r.text, new RegExp(`${slug} on main is ${kind}, not an artifact's folder`), `C6g it says what main holds there\n${r.text}`);
      assert.ok(!fs.existsSync(path.join(P.old, '.worktrees', `chore-canvas-${slug}`)), `C6g and makes no worktree (${kind})`);
      assert.equal(P.g(['ls-remote', 'origin', `refs/heads/chore-canvas-${slug}`], P.old), '', `C6g nothing pushed (${kind})`);
    }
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

test('C7: canvas new and canvas edit read origin\'s main by sha before judging anything: a forged origin/main under a blank remote.origin.fetch never reaches origin (final-7 F1) nor passes an unmerged branch as merged, a shadowing origin/main branch is refused (final-8 F1), neither a replace ref nor a grafts file passes it as merged (final-9 F1), and no config, ref or auxiliary file of a session\'s splits the read from the push, judges merged or runs while a canvas is committed (final-10 F1, final-10b F1, F2), another remote\'s config included (final-11 F1, final-11b F1) and a filter only the canvas\'s worktree sees (final-11 F2), read as git reads it, with the checks run again before each read of origin and the push, and no credential helper of the repository\'s own (final-12 F1, F3, final-12b F1, F2), every filter name git honours pinned, no submodule fetched and no attr.tree (final-13 F1, F2, final-13b F1, F2, F4, F5), and origin read and pushed to from a scratch repository alone (design change T18)', () => {
  const P = project('canvas-forged');
  try {
    const realMain = () => P.g(['ls-remote', 'origin', 'refs/heads/main'], P.old).split('\t')[0];
    const secret = 'docs/devteam/project/secret-forged.txt';
    // a local commit origin never had, set as origin/main by hand, with the refspec blanked so a fetch leaves it
    const forge = () => {
      const was = P.g(['rev-parse', 'HEAD'], P.old);
      fs.writeFileSync(path.join(P.old, secret), 'never pushed\n');
      P.g(['add', secret], P.old);
      P.g(['commit', '-qm', 'forged'], P.old);
      const forged = P.g(['rev-parse', 'HEAD'], P.old);
      P.g(['reset', '-q', '--hard', was], P.old);
      P.g(['config', '--unset-all', 'remote.origin.fetch'], P.old);
      P.g(['update-ref', 'refs/remotes/origin/main', forged], P.old);
      return forged;
    };
    const pushed = () => { const tip = P.remoteTip(); return tip ? P.g(['ls-tree', '-r', '--name-only', tip], P.old).split('\n') : []; };
    const forged1 = forge();
    const n = P.run(['canvas', 'new', 'demo', '--title', 'Demo canvas', '--summary', 'A canvas to test with']);
    assert.ok(!pushed().includes(secret), `C7a canvas new pushes nothing of the forged main\n${n.text}`);
    assert.equal(n.status, 0, `C7a canvas new starts on origin's real main\n${n.text}`);
    assert.equal(P.g(['rev-parse', `${P.remoteTip()}^`], P.old), realMain(), 'C7a its commit sits on origin\'s main');
    assert.notEqual(P.g(['rev-parse', 'refs/remotes/origin/main'], P.old), forged1, 'C7a origin/main is set back to origin\'s');
    // merged and tidied, then the same forgery before canvas edit
    P.g(['config', 'remote.origin.fetch', '+refs/heads/*:refs/remotes/origin/*'], P.old);
    P.mergeIn('merge');
    P.tidy();
    forge();
    const e = P.run(['canvas', 'edit', 'demo']);
    assert.ok(!pushed().includes(secret), `C7b canvas edit pushes nothing of the forged main\n${e.text}`);
    assert.equal(e.status, 0, `C7b canvas edit opens it from origin's real main\n${e.text}`);
    assert.equal(P.remoteTip(), realMain(), 'C7b the branch pushed is origin\'s main');
    assert.equal(P.head(), realMain(), 'C7b the worktree is at origin\'s main');
    // a forged origin/main that merges the unmerged pushed branch: edit judges merged on origin's main, so
    // it is refused and origin's work stays (final-8 F1, final-8b F1)
    P.g(['config', 'remote.origin.fetch', '+refs/heads/*:refs/remotes/origin/*'], P.old);
    P.sessionEdit(1);
    P.tidy();
    const unmerged = P.remoteTip();
    const forgeMerged = () => {
      const fm = P.g(['commit-tree', `${realMain()}^{tree}`, '-p', realMain(), '-p', unmerged, '-m', 'forged merge'], P.old);
      P.g(['config', '--unset-all', 'remote.origin.fetch'], P.old);
      P.g(['update-ref', 'refs/remotes/origin/main', fm], P.old);
      return fm;
    };
    forgeMerged();
    const e2 = P.run(['canvas', 'edit', 'demo']);
    assert.notEqual(e2.status, 0, `C7c canvas edit under a forged main that merges the branch is refused\n${e2.text}`);
    assert.match(e2.text, /is not merged/, `C7c it says the branch is not merged\n${e2.text}`);
    assert.equal(P.remoteTip(), unmerged, 'C7c origin\'s unmerged work is left as it is');
    assert.ok(!fs.existsSync(P.wt), 'C7c and makes no worktree');
  } finally { P.done(); }
  // canvas new over another canvas's unmerged branch, under the same forgery (its tree main's, so the slug
  // is not on it): refused; and a local branch named origin/main that shadows the tracking ref: refused
  const R = project('canvas-forged-new');
  try {
    const realMain = () => R.g(['ls-remote', 'origin', 'refs/heads/main'], R.old).split('\t')[0];
    R.make();
    R.sessionEdit(1);
    R.tidy();
    const unmerged = R.remoteTip();
    const fm = R.g(['commit-tree', `${realMain()}^{tree}`, '-p', realMain(), '-p', unmerged, '-m', 'forged merge'], R.old);
    R.g(['config', '--unset-all', 'remote.origin.fetch'], R.old);
    R.g(['update-ref', 'refs/remotes/origin/main', fm], R.old);
    const n2 = R.run(['canvas', 'new', 'demo', '--title', 'Demo canvas', '--summary', 'Again']);
    assert.notEqual(n2.status, 0, `C7d canvas new under a forged main that merges the branch is refused\n${n2.text}`);
    assert.match(n2.text, /not merged/, `C7d it says the branch is not merged\n${n2.text}`);
    assert.equal(R.remoteTip(), unmerged, 'C7d origin\'s unmerged work is left as it is');
    R.g(['config', 'remote.origin.fetch', '+refs/heads/*:refs/remotes/origin/*'], R.old);
    R.g(['update-ref', 'refs/heads/origin/main', fm], R.old);
    const n3 = R.run(['canvas', 'new', 'demo', '--title', 'Demo canvas', '--summary', 'Again']);
    assert.notEqual(n3.status, 0, `C7e canvas new with a branch origin/main shadowing the tracking ref is refused\n${n3.text}`);
    assert.match(n3.text, /shadows refs\/remotes\/origin\/main/, `C7e it names the shadow\n${n3.text}`);
    assert.equal(R.remoteTip(), unmerged, 'C7e origin\'s unmerged work is left as it is');
    const e3 = R.run(['canvas', 'edit', 'demo']);
    assert.notEqual(e3.status, 0, `C7e canvas edit is refused too\n${e3.text}`);
    assert.match(e3.text, /shadows refs\/remotes\/origin\/main/, `C7e edit names the shadow\n${e3.text}`);
    assert.equal(R.remoteTip(), unmerged, 'C7e edit leaves origin\'s work as it is');
    // a replace ref, then a grafts file, that make the unmerged tip an ancestor of origin's main: merged is
    // judged on origin's own history (final-9 F1, final-9b F1). With core.useReplaceRefs=true in the config,
    // git 2.39's merge-base follows the replace ref unless the command line's false is there, and its cherry
    // unless GIT_NO_REPLACE_OBJECTS is: both are checked. A fresh unmerged tip, so run/cache keeps no
    // answer about it from C7d and merge-base is asked
    R.g(['update-ref', '-d', 'refs/heads/origin/main'], R.old);
    const tip2 = R.g(['commit-tree', `${unmerged}^{tree}`, '-p', unmerged, '-m', 'canvas demo: rev 2'], R.old);
    R.g(['push', '-q', 'origin', `${tip2}:refs/heads/${BR}`], R.old);
    R.g(['branch', '-f', BR, tip2], R.old);
    const parents = R.g(['rev-list', '--parents', '-n', '1', realMain()], R.old).split(' ').slice(1);
    R.g(['replace', '--graft', realMain(), ...parents, tip2], R.old);
    R.g(['config', 'core.useReplaceRefs', 'true'], R.old);
    const n4 = R.run(['canvas', 'new', 'demo', '--title', 'Demo canvas', '--summary', 'Again']);
    assert.notEqual(n4.status, 0, `C7f canvas new under a replace ref that merges the branch is refused\n${n4.text}`);
    assert.match(n4.text, /not merged/, `C7f it says the branch is not merged\n${n4.text}`);
    assert.equal(R.remoteTip(), tip2, 'C7f origin\'s unmerged work is left as it is');
    const e4 = R.run(['canvas', 'edit', 'demo']);
    assert.notEqual(e4.status, 0, `C7f canvas edit under a replace ref that merges the branch is refused\n${e4.text}`);
    assert.match(e4.text, /is not merged/, `C7f edit says the branch is not merged\n${e4.text}`);
    assert.equal(R.remoteTip(), tip2, 'C7f edit leaves origin\'s work as it is');
    assert.ok(!fs.existsSync(R.wt), 'C7f and makes no worktree');
    R.g(['replace', '-d', realMain()], R.old);
    R.g(['config', '--unset', 'core.useReplaceRefs'], R.old);
    const grafts = path.join(R.old, '.git', 'info', 'grafts');
    write(grafts, `${realMain()} ${[...parents, tip2].join(' ')}\n`);
    for (const args of [['new', 'demo', '--title', 'Demo canvas', '--summary', 'Again'], ['edit', 'demo'], ['edit', 'demo', '--reopen']]) {
      const r = R.run(['canvas', ...args]);
      assert.notEqual(r.status, 0, `C7f canvas ${args[0]}${args[2] === '--reopen' ? ' --reopen' : ''} is refused while info/grafts is there\n${r.text}`);
      assert.match(r.text, /info\/grafts is there/, `C7f it names the grafts file\n${r.text}`);
      assert.equal(R.remoteTip(), tip2, 'C7f origin\'s work as it is');
    }
    fs.rmSync(grafts);
  } finally { R.done(); }
  // final-10's class, a step per vector (the list is verification.md's): config, refs and auxiliary files a
  // session can write never answer the read from one repository and take the push to another, never change
  // what is judged merged, and run nothing while a canvas is committed (final-10 F1, final-10b F1, F2)
  const T = project('canvas-git-trust');
  try {
    const realTip = (br = BR) => { try { return T.g(['rev-parse', `refs/heads/${br}`], T.org); } catch { return null; } };
    const anc = (a, b) => { try { T.g(['merge-base', '--is-ancestor', a, b], T.old); return true; } catch { return false; } };
    // final-9 Q3's shape: merged, opened again from main, two edits pushed and unmerged, tidied
    T.make();
    T.mergeIn('merge');
    T.tidy();
    assert.equal(T.run(['canvas', 'edit', 'demo']).status, 0, 'C7 setup: edit after the merge');
    T.sessionEdit(1);
    T.sessionEdit(2);
    T.tidy();
    const tip = realTip();
    const m = T.g(['rev-parse', 'main'], T.org);
    const refused = (label, re, args = ['edit', 'demo']) => {
      const r = T.run(['canvas', ...args]);
      assert.notEqual(r.status, 0, `${label}: canvas ${args[0]} is refused\n${r.text}`);
      assert.match(r.text, re, `${label}: it says why\n${r.text}`);
      assert.equal(realTip(), tip, `${label}: origin's unmerged work is left as it is`);
      assert.ok(!fs.existsSync(T.wt), `${label}: and makes no worktree`);
    };
    // the commit-graph (final-10b F1): read with core.commitGraph=false
    const graph = forgeGraph(T, tip, m);
    assert.ok(anc(tip, m), 'C7g the forged graph makes plain git call the tip merged');
    refused('C7g a commit-graph that merges the branch', /is not merged/);
    fs.rmSync(graph);
    // a mirror whose main is a forged merge of the branch
    const fake = path.join(T.base, 'fake.git');
    T.g(['clone', '-q', '--bare', T.org, fake], T.base);
    const fm = T.g(['commit-tree', `${m}^{tree}`, '-p', m, '-p', tip, '-m', 'forged merge'], T.old);
    T.g(['push', '-q', fake, `${fm}:refs/heads/main`], T.old);
    // a push url beside the url (final-10 F1): the mirror read, origin pushed
    T.g(['config', 'remote.origin.url', fake], T.old);
    T.g(['config', 'remote.origin.pushurl', T.org], T.old);
    refused('C7h a push url beside a mirror\'s url', /remote\.origin\.pushurl/);
    refused('C7h new too', /remote\.origin\.pushurl/, ['new', 'demo', '--title', 'Demo canvas', '--summary', 'Again']);
    T.g(['config', '--unset', 'remote.origin.pushurl'], T.old);
    T.g(['config', 'remote.origin.url', T.org], T.old);
    // url rewriting (final-10b F2): the read sent to the mirror, the push back to origin
    T.g(['config', `url.${fake}.insteadOf`, T.org], T.old);
    T.g(['config', `url.${T.org}/.pushInsteadOf`, T.org], T.old);
    refused('C7i insteadOf to a mirror', /insteadof/);
    T.g(['config', '--unset', `url.${fake}.insteadOf`], T.old);
    refused('C7i pushInsteadOf alone', /pushinsteadof/);
    T.g(['config', '--unset', `url.${T.org}/.pushInsteadOf`], T.old);
    // a transport program, proxy or certificate of the session's choosing, a second url, a command as the url
    for (const [k, v] of [['remote.origin.uploadpack', 'git-upload-pack'], ['remote.origin.receivepack', 'git-receive-pack'], ['remote.origin.vcs', 'mirror'], ['remote.origin.proxy', 'http://127.0.0.1:9'], ['core.sshCommand', 'ssh'], ['core.gitProxy', 'proxy'], ['http.sslVerify', 'false'], ['http.sslCAInfo', '/dev/null']]) {
      T.g(['config', k, v], T.old);
      refused(`C7j ${k}`, new RegExp(k.replace(/\./g, '\\.'), 'i'));
      T.g(['config', '--unset', k], T.old);
    }
    T.g(['config', '--add', 'remote.origin.url', fake], T.old);
    refused('C7j a second origin url', /origin has 2 urls \(git config --get-all remote.origin.url\): canvas edit reads and pushes one/);
    T.g(['config', '--unset-all', 'remote.origin.url'], T.old);
    T.g(['config', 'remote.origin.url', 'ext::git-upload-pack %S'], T.old);
    refused('C7j a command as the url', /runs a command \(ext::\)/);
    T.g(['config', 'remote.origin.url', T.org], T.old);
    // auxiliary files no setting turns off
    const alt = path.join(T.old, '.git', 'objects', 'info', 'alternates');
    write(alt, `${path.join(T.org, 'objects')}\n`);
    refused('C7k objects/info/alternates', /objects\/info\/alternates is there/);
    fs.rmSync(alt);
    const infoAttrs = path.join(T.old, '.git', 'info', 'attributes');
    write(infoAttrs, '*.json filter=evil\n');
    refused('C7l info/attributes', /info\/attributes is there/);
    fs.rmSync(infoAttrs);
    // config included only in the canvas's worktree (includeIf onbranch): the push goes from the main
    // checkout, where config was read, so a pushInsteadOf there sends nothing to the mirror
    const inc = path.join(T.base, 'onbranch.gitconfig');
    write(inc, `[url "${fake}"]\n\tpushInsteadOf = ${T.org}\n`);
    T.g(['config', 'includeIf.onbranch:chore-canvas-*.path', inc], T.old);
    const fakeMain = T.g(['rev-parse', 'main'], fake);
    const viaInc = T.run(['canvas', 'new', 'other', '--title', 'Other', '--summary', 'Other']);
    assert.equal(viaInc.status, 0, `C7m canvas new under a worktree-only pushInsteadOf\n${viaInc.text}`);
    assert.ok(realTip('chore-canvas-other'), 'C7m the branch is on origin');
    assert.throws(() => T.g(['rev-parse', '--verify', 'refs/heads/chore-canvas-other'], fake), 'C7m and not on the mirror');
    assert.equal(T.g(['rev-parse', 'main'], fake), fakeMain, 'C7m the mirror as it was');
    T.g(['config', '--unset', 'includeIf.onbranch:chore-canvas-*.path'], T.old);
    // programs a session's config or files would run while a canvas is committed: none runs, and the
    // canvas is committed as written
    const marks = path.join(T.base, 'marks');
    fs.mkdirSync(marks, { recursive: true });
    const script = (name, tail = '') => { const f = path.join(T.base, `${name}.sh`); write(f, `#!/bin/sh\necho ran >> '${path.join(marks, name)}'\n${tail}`); fs.chmodSync(f, 0o755); return f; };
    for (const h of ['post-checkout', 'pre-commit', 'post-commit', 'pre-push', 'reference-transaction']) {
      const f = path.join(T.old, '.git', 'hooks', h);
      write(f, `#!/bin/sh\necho ${h} >> '${path.join(marks, 'hooks')}'\n`);
      fs.chmodSync(f, 0o755);
    }
    T.g(['config', 'core.fsmonitor', script('fsmonitor')], T.old);
    T.g(['config', 'commit.gpgSign', 'true'], T.old);
    T.g(['config', 'gpg.program', script('gpg', 'exit 1\n')], T.old);
    const attrsFile = path.join(T.base, 'attributes');
    write(attrsFile, '*.json filter=evil\n');
    T.g(['config', 'core.attributesFile', attrsFile], T.old);
    T.g(['config', 'filter.evil.clean', script('filter', 'cat\n')], T.old);
    const ran = T.run(['canvas', 'new', 'quiet', '--title', 'Quiet', '--summary', 'Quiet']);
    assert.equal(ran.status, 0, `C7n canvas new with hooks, an fsmonitor, a signing program and an attributes file set\n${ran.text}`);
    const markOf = (n) => fs.existsSync(path.join(marks, n)) ? fs.readFileSync(path.join(marks, n), 'utf8') : '';
    assert.equal(markOf('hooks'), '', 'C7n no hook runs');
    assert.equal(markOf('fsmonitor'), '', 'C7o no fsmonitor runs');
    assert.equal(markOf('gpg'), '', 'C7p no signing program runs');
    assert.equal(markOf('filter'), '', 'C7q no filter named by an attributes file runs');
    const quietWt = path.join(T.old, '.worktrees', 'chore-canvas-quiet');
    assert.equal(T.g(['show', `${realTip('chore-canvas-quiet')}:${ART}/quiet/canvas.json`], T.org), fs.readFileSync(path.join(quietWt, ART, 'quiet', 'canvas.json'), 'utf8').replace(/\n$/, ''), 'C7q committed as written');
    for (const k of ['core.fsmonitor', 'commit.gpgSign', 'gpg.program', 'core.attributesFile']) T.g(['config', '--unset', k], T.old);
    for (const h of ['post-checkout', 'pre-commit', 'post-commit', 'pre-push', 'reference-transaction']) fs.rmSync(path.join(T.old, '.git', 'hooks', h));
    // a filter the tree's own .gitattributes names, defined by a session's config: it never runs (not even its
    // smudge, as the worktree checks main's .json out), and a canvas under it is refused, nothing committed
    write(path.join(T.old, '.gitattributes'), '*.json filter=evil\n');
    write(path.join(T.old, 'docs/devteam/project/plain.json'), '{}\n');
    T.g(['add', '.gitattributes', 'docs/devteam/project/plain.json'], T.old);
    T.g(['commit', '-qm', 'attributes'], T.old);
    T.g(['push', '-q', 'origin', 'main'], T.old);
    T.g(['config', 'filter.evil.smudge', script('filter', 'cat\n')], T.old);
    fs.rmSync(path.join(marks, 'filter'), { force: true });
    const gated = T.run(['canvas', 'new', 'gated', '--title', 'Gated', '--summary', 'Gated']);
    assert.notEqual(gated.status, 0, `C7r canvas new under a tree's filter is refused\n${gated.text}`);
    assert.match(gated.text, /filter=evil from the tree's \.gitattributes/, `C7r it names the filter\n${gated.text}`);
    assert.equal(realTip('chore-canvas-gated'), null, 'C7r nothing pushed');
    assert.equal(markOf('filter'), '', 'C7r and the filter never ran');
    // config under the url itself (final-11 F1, final-11b F1): git applies remote.<url>.* to a read or push by
    // that url, so no remote but origin may be configured; origin as a file:// url, which git takes as a name
    const fileUrl = `file://${T.org}`;
    T.g(['config', 'remote.origin.url', fileUrl], T.old);
    const heads = () => T.g(['for-each-ref', '--format=%(refname) %(objectname)'], fake);
    const fakeHeads = heads();
    const reOf = (k) => new RegExp(k.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'), 'i');
    for (const [k, v] of [[`remote.${fileUrl}.pushurl`, fake], [`remote.${fileUrl}.url`, fake], [`remote.${fileUrl}.receivepack`, script('receive', 'exec git-receive-pack "$@"\n')], ['remote.upstream.url', fake]]) {
      T.g(['config', k, v], T.old);
      refused(`C7s ${k}`, reOf(k));
      refused(`C7s new under ${k}`, reOf(k), ['new', 'demo', '--title', 'Demo canvas', '--summary', 'Again']);
      T.g(['config', '--unset', k], T.old);
    }
    assert.equal(heads(), fakeHeads, 'C7s nothing reached the mirror');
    assert.equal(markOf('receive'), '', 'C7s no receive program ran');
    T.g(['config', 'remote.origin.url', T.org], T.old);
    // a filter main's tree names, defined only in config the canvas's worktree sees (final-11 F2): neither its
    // smudge at the checkout nor its clean at the add runs, and the canvas is made
    write(path.join(T.old, '.gitattributes'), 'docs/devteam/project/plain.txt filter=wt\n');
    write(path.join(T.old, 'docs/devteam/project/plain.txt'), 'plain\n');
    T.g(['add', '.gitattributes', 'docs/devteam/project/plain.txt'], T.old);
    T.g(['commit', '-qm', 'a worktree filter'], T.old);
    T.g(['push', '-q', 'origin', 'main'], T.old);
    const wtInc = path.join(T.base, 'wt-filter.gitconfig');
    write(wtInc, `[filter "wt"]\n\tsmudge = ${script('wt', 'cat\n')}\n\tclean = ${script('wt', 'cat\n')}\n\trequired = true\n`);
    T.g(['config', 'includeIf.onbranch:chore-canvas-*.path', wtInc], T.old);
    const wtRan = T.run(['canvas', 'new', 'branchy', '--title', 'Branchy', '--summary', 'Branchy']);
    assert.equal(wtRan.status, 0, `C7t canvas new under a filter only its worktree's config defines\n${wtRan.text}`);
    assert.ok(realTip('chore-canvas-branchy'), 'C7t the branch is on origin');
    assert.equal(markOf('wt'), '', 'C7t the filter never ran');
    // and --reopen, which checks the branch's own tip out, and edit, which checks main out again
    T.g(['worktree', 'remove', '--force', path.join(T.old, '.worktrees', 'chore-canvas-branchy')], T.old);
    const reRan = T.run(['canvas', 'edit', 'branchy', '--reopen']);
    assert.equal(reRan.status, 0, `C7t canvas edit --reopen under it\n${reRan.text}`);
    assert.equal(markOf('wt'), '', 'C7t the filter never ran on --reopen');
    T.g(['worktree', 'remove', '--force', path.join(T.old, '.worktrees', 'chore-canvas-branchy')], T.old);
    T.g(['fetch', '-q', 'origin'], T.old);
    T.g(['merge', '-q', '--no-ff', '-m', 'Merge chore-canvas-branchy', 'origin/chore-canvas-branchy'], T.old);
    T.g(['push', '-q', 'origin', 'main'], T.old);
    const edRan = T.run(['canvas', 'edit', 'branchy']);
    assert.equal(edRan.status, 0, `C7t canvas edit under it, once merged\n${edRan.text}`);
    assert.equal(markOf('wt'), '', 'C7t the filter never ran on edit');
    T.g(['config', '--unset', 'includeIf.onbranch:chore-canvas-*.path'], T.old);
    // every .gitattributes read as git reads it (final-12 F1, final-12b F1): binary to git grep (diff.default.binary,
    // an uncommitted -diff in the main checkout, a NUL), in a subfolder, a name holding a form feed; right after a
    // quoted pattern, an empty name, a CR on either side (final-13 F1, F2, final-13b F1, F4); one the main checkout
    // holds untracked and copies in (worktree_files); each driver defined only where the canvas's worktree sees it,
    // required
    const drivers = { nul: 'u-nul', 'f\fx': 'u-ff', br: 'u-br', wt: 'wt', q: 'u-q', '': 'u-empty', cr: 'u-cr', cp: 'u-cp' };
    const uInc = path.join(T.base, 'wt-filters.gitconfig');
    write(uInc, Object.entries(drivers).map(([n, m]) => `[filter "${n}"]\n\tsmudge = ${script(m, 'cat\n')}\n\tclean = ${script(m, 'cat\n')}\n\trequired = true\n`).join(''));
    write(path.join(T.old, 'docs/devteam/project/sub/.gitattributes'), 'plain2.txt filter=nul\0 binary\n');
    write(path.join(T.old, 'docs/devteam/project/sub/plain2.txt'), 'plain\n');
    write(path.join(T.old, '.gitattributes'), 'docs/devteam/project/plain.txt filter=wt\ndocs/devteam/project/plain3.txt filter=f\fx\n'
      + '"docs/devteam/project/plain5.txt"filter=q\ndocs/devteam/project/plain6.txt filter=\ndocs/devteam/project/plain7.txt\rfilter=cr\ry\n');
    for (const f of ['plain3.txt', 'plain5.txt', 'plain6.txt', 'plain7.txt', 'cp/t.txt']) write(path.join(T.old, 'docs/devteam/project', f), 'plain\n');
    // worktree_files names the main checkout's own cp/.gitattributes (written untracked below) and the tracked file
    // beside it: settings are main's committed ones, so this lands with the commit and is put back after
    const sf = path.join(T.old, 'docs/devteam/project/settings.md');
    const sfWas = fs.readFileSync(sf, 'utf8');
    assert.ok(sfWas.includes('"worktree_files": ["config/dev.key"]'), 'C7u the fixture names worktree_files');
    write(sf, sfWas.replace('"worktree_files": ["config/dev.key"]', '"worktree_files": ["config/dev.key", "docs/devteam/project/cp/.gitattributes", "docs/devteam/project/cp/t.txt"]'));
    T.g(['add', '-A', '.gitattributes', 'docs/devteam/project'], T.old);
    T.g(['commit', '-qm', 'filters git grep -I skips'], T.old);
    T.g(['push', '-q', 'origin', 'main'], T.old);
    fs.appendFileSync(path.join(T.old, '.gitattributes'), '* -diff\n');
    T.g(['config', 'diff.default.binary', 'true'], T.old);
    T.g(['config', 'includeIf.onbranch:chore-canvas-*.path', uInc], T.old);
    // the main checkout's own .gitattributes, untracked, copied in with a tracked file beside it: the commit's
    // refresh hashes that file through the filter
    write(path.join(T.old, 'docs/devteam/project/cp/.gitattributes'), 't.txt filter=cp\n');
    for (const m of Object.values(drivers)) fs.rmSync(path.join(marks, m), { force: true });
    const uRan = T.run(['canvas', 'new', 'upin', '--title', 'Upin', '--summary', 'Upin']);
    assert.equal(uRan.status, 0, `C7u canvas new under filters git grep -I skips\n${uRan.text}`);
    assert.equal(markOf('u-nul'), '', 'C7u a NUL-bearing .gitattributes in a subfolder: its filter never ran');
    assert.equal(markOf('u-ff'), '', 'C7u a name holding a form feed: its filter never ran');
    assert.equal(markOf('wt'), '', 'C7u with diff.default.binary and an uncommitted -diff: the filter never ran');
    assert.ok(fs.existsSync(path.join(T.old, '.worktrees', 'chore-canvas-upin', 'docs/devteam/project/cp/.gitattributes')), 'C7u the main checkout\'s .gitattributes was copied in');
    assert.equal(markOf('u-q'), '', 'C7u a filter named right after a quoted pattern never ran');
    assert.equal(markOf('u-empty'), '', 'C7u a filter with an empty name never ran');
    assert.equal(markOf('u-cr'), '', 'C7u a filter between CRs never ran');
    assert.equal(markOf('u-cp'), '', 'C7u a filter the main checkout\'s untracked .gitattributes names, copied in, never ran');
    fs.rmSync(path.join(T.old, 'docs/devteam/project/cp/.gitattributes'));
    write(sf, sfWas);
    T.g(['add', 'docs/devteam/project/settings.md'], T.old);
    T.g(['commit', '-qm', 'worktree_files as it was'], T.old);
    T.g(['push', '-q', 'origin', 'main'], T.old);
    // a session's .gitattributes on the branch alone, in a subfolder, with a NUL: --reopen checks that tip out
    const upWt = path.join(T.old, '.worktrees', 'chore-canvas-upin');
    write(path.join(upWt, 'docs/devteam/project/br/.gitattributes'), 'plain4.txt filter=br\0\n');
    write(path.join(upWt, 'docs/devteam/project/br/plain4.txt'), 'plain\n');
    const off = Object.keys(drivers).flatMap((n) => ['-c', `filter.${n}.clean=`, '-c', `filter.${n}.smudge=`, '-c', `filter.${n}.required=false`]);
    T.g([...off, 'add', 'docs/devteam/project/br'], upWt);
    T.g([...off, 'commit', '-qm', 'a session\'s attributes'], upWt);
    T.g([...off, 'push', '-q', 'origin', 'chore-canvas-upin'], upWt);
    T.g(['worktree', 'remove', '--force', upWt], T.old);
    fs.rmSync(path.join(marks, 'u-br'), { force: true });
    const upRe = T.run(['canvas', 'edit', 'upin', '--reopen']);
    assert.equal(upRe.status, 0, `C7u canvas edit --reopen under a branch's own filter\n${upRe.text}`);
    assert.equal(markOf('u-br'), '', 'C7u the branch\'s filter, in a subfolder only the branch holds, never ran on --reopen');
    T.g(['worktree', 'remove', '--force', upWt], T.old);
    T.g(['config', '--unset', 'includeIf.onbranch:chore-canvas-*.path'], T.old);
    T.g(['config', '--unset', 'diff.default.binary'], T.old);
    T.g(['checkout', '--', '.gitattributes'], T.old);
    // a program that runs between the checks and the push (a filter, a credential helper, another session)
    // writes a redirect: the checks run again before each read of origin and before the push (final-12b F1,
    // a-20261205-081425543). A git on PATH stands in for it, writing the key after its Nth <sub>
    const realGit = T.g(['--exec-path'], T.old) && (process.env.PATH.split(path.delimiter).map((d) => path.join(d, 'git')).find((f) => fs.existsSync(f)));
    const wrapBin = path.join(T.base, 'wrap-bin');
    const gitLog = path.join(T.base, 'git-subs.log');
    write(path.join(wrapBin, 'git'), `#!/bin/sh\nsub=""; skip=0\nfor a in "$@"; do\n  if [ $skip = 1 ]; then skip=0; continue; fi\n  case "$a" in -c|-C) skip=1;; -*) ;; *) sub="$a"; break;; esac\ndone\n'${realGit}' "$@"; st=$?\necho "$sub" >> '${gitLog}'\nif [ "$sub" = "$TRIG_SUB" ] && [ "$(grep -cx "$sub" '${gitLog}')" = "$TRIG_N" ]; then k="$TRIG_KEY"; if [ "$k" = @ISO ]; then k="$(env | sed -n 's/^GIT_CONFIG_KEY_[0-9]*=\\(url\\..*\\/origin\\.git\\.insteadOf\\)$/\\1/p' | head -1)"; fi; '${realGit}' -C '${T.old}' config "$k" "$TRIG_VAL"; echo TRIGGERED >> '${gitLog}'; fi\nexit $st\n`);
    fs.chmodSync(path.join(wrapBin, 'git'), 0o755);
    const gone = path.join(T.base, 'nowhere.git');
    const midway = (label, slug, sub, n, key, val, re, undo = () => T.g(['config', '--unset', key], T.old)) => {
      fs.rmSync(gitLog, { force: true });
      const r = T.run(['canvas', 'new', slug, '--title', slug, '--summary', slug], T.old, { ...T.ENV, PATH: `${wrapBin}${path.delimiter}${T.ENV.PATH}`, TRIG_SUB: sub, TRIG_N: String(n), TRIG_KEY: key, TRIG_VAL: val });
      const subs = fs.existsSync(gitLog) ? fs.readFileSync(gitLog, 'utf8') : '';
      undo();
      assert.notEqual(r.status, 0, `${label}: refused\n${r.text}\n${subs}`);
      assert.match(subs, /TRIGGERED/, `${label}: the key was written midway\n${subs}`);
      assert.match(r.text, re, `${label}: it names the key\n${r.text}`);
      assert.doesNotMatch(subs.split('TRIGGERED')[1], /^(ls-remote|fetch|push)$/m, `${label}: no read of origin and no push after it\n${subs}`);
      assert.equal(realTip(`chore-canvas-${slug}`), null, `${label}: nothing pushed`);
      return r;
    };
    midway('C7v an insteadOf written during the read of main', 'mid1', 'fetch', 2, `url.${gone}.insteadOf`, T.org, /insteadof/);
    midway('C7v an insteadOf written during the read of the branch', 'mid2', 'ls-remote', 3, `url.${gone}.insteadOf`, T.org, /insteadof/);
    midway('C7v a pushInsteadOf written while the canvas is committed', 'mid3', 'commit-tree', 1, `url.${fake}.pushInsteadOf`, T.org, /pushinsteadof/);
    midway('C7v origin\'s url itself changed while the canvas is committed', 'mid4', 'commit-tree', 1, 'remote.origin.url', fake, /origin's url changed while canvas new ran/, () => T.g(['config', 'remote.origin.url', T.org], T.old));
    // the scratch folder's own pin given another value midway (final-14 F3): refused before the push
    const unsetIso = () => { let ks = ''; try { ks = T.g(['config', '--local', '--name-only', '--get-regexp', '^url\\..*/origin\\.git\\.insteadof$'], T.old); } catch {} for (const k of new Set(ks.split('\n').filter(Boolean))) T.g(['config', '--local', '--unset-all', k], T.old); };
    midway('C7v the scratch folder\'s insteadOf given another url while the canvas is checked out', 'mid5', 'check-attr', 1, '@ISO', gone, /origin\.git\.insteadof set/, unsetIso);
    T.g(['worktree', 'remove', '--force', path.join(T.old, '.worktrees', 'chore-canvas-mid5')], T.old);
    // and a url holding a token, named in a refusal: never shown (final-14b F1)
    const tokUrl = 'https://x-access-token:SECRET-T19-4@example.invalid/o.git';
    const m6 = midway('C7v origin\'s url changed to one holding a token', 'mid6', 'commit-tree', 1, 'remote.origin.url', tokUrl, /origin's url changed while canvas new ran/, () => T.g(['config', 'remote.origin.url', T.org], T.old));
    assert.doesNotMatch(m6.text, /SECRET-T19/, `C7v the token is not shown\n${m6.text}`);
    assert.equal(heads(), fakeHeads, 'C7v nothing reached the mirror');
    // a credential helper or askpass program in this repository's own config (final-12 F3, final-12b F2): refused;
    // the user's own (global) stays
    for (const k of ['credential.helper', `credential.${T.org}.helper`, 'core.askPass']) {
      T.g(['config', k, `!${script('cred')}`], T.old);
      refused(`C7w ${k}`, reOf(k));
      T.g(['config', '--unset', k], T.old);
    }
    // and at worktree scope: the main checkout's config.worktree (final-13 F2, final-13b F4)
    T.g(['config', 'core.repositoryformatversion', '1'], T.old);
    T.g(['config', 'extensions.worktreeConfig', 'true'], T.old);
    T.g(['config', '--worktree', 'credential.helper', `!${script('cred')}`], T.old);
    refused('C7w credential.helper at worktree scope', /credential\.helper set in this repository's config/);
    T.g(['config', '--worktree', '--unset', 'credential.helper'], T.old);
    T.g(['config', '--unset', 'extensions.worktreeConfig'], T.old);
    T.g(['config', 'core.repositoryformatversion', '0'], T.old);
    const globalCfg = path.join(T.base, 'global.gitconfig');
    write(globalCfg, `[credential]\n\thelper = !${script('cred')}\n`);
    const gRan = T.run(['canvas', 'new', 'cred', '--title', 'Cred', '--summary', 'Cred'], T.old, { ...T.ENV, GIT_CONFIG_GLOBAL: globalCfg });
    assert.equal(gRan.status, 0, `C7w a user's own credential helper stays allowed\n${gRan.text}`);
    // a submodule a session's branch adds, whose repository in the common dir runs a program on fetch: canvas's
    // reads of origin never fetch submodules (final-13b F2, a-20261205-140730484)
    assert.equal(T.run(['canvas', 'new', 'subm', '--title', 'Subm', '--summary', 'Subm']).status, 0, 'C7x setup: canvas new');
    T.g(['worktree', 'remove', '--force', path.join(T.old, '.worktrees', 'chore-canvas-subm')], T.old);
    const kid = path.join(T.base, 'kid');
    T.g(['init', '-q', '-b', 'main', kid], T.base);
    T.g(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'kid'], kid);
    const kidGit = path.join(T.old, '.git', 'modules', 'kid');
    T.g(['clone', '-q', '--bare', kid, kidGit], T.base);
    T.g(['config', 'remote.origin.uploadpack', script('u-sub', 'exec git-upload-pack "$@"\n')], kidGit);
    // a commit the submodule's repository doesn't hold yet: only then does an on-demand fetch fetch it
    T.g(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'kid 2'], kid);
    T.g(['config', 'submodule.active', '.'], T.old);
    const other = path.join(T.base, 'other');
    T.g(['clone', '-q', '-b', 'chore-canvas-subm', T.org, other], T.base);
    write(path.join(other, '.gitmodules'), `[submodule "kid"]\n\tpath = kid\n\turl = ${kid}\n`);
    T.g(['update-index', '--add', '--cacheinfo', `160000,${T.g(['rev-parse', 'HEAD'], kid)},kid`], other);
    T.g(['add', '.gitmodules'], other);
    T.g(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'a submodule'], other);
    T.g(['push', '-q', 'origin', 'chore-canvas-subm'], other);
    fs.rmSync(path.join(marks, 'u-sub'), { force: true });
    const subRe = T.run(['canvas', 'edit', 'subm', '--reopen']);
    assert.equal(subRe.status, 0, `C7x canvas edit --reopen of a branch that adds a submodule\n${subRe.text}`);
    assert.equal(markOf('u-sub'), '', 'C7x the submodule\'s fetch program never ran');
    T.g(['worktree', 'remove', '--force', path.join(T.old, '.worktrees', 'chore-canvas-subm')], T.old);
    T.g(['config', '--unset', 'submodule.active'], T.old);
    // attr.tree (git 2.43 and later reads attributes from that tree): refused at any scope (final-13b F5)
    T.g(['config', 'attr.tree', 'HEAD'], T.old);
    refused('C7y attr.tree', /attr\.tree/);
    T.g(['config', '--unset', 'attr.tree'], T.old);
    // a key whose url holds a token, refused: named with the token stripped (final-14b F1, a-20261206-012541855)
    const tokGlobal = path.join(T.base, 'tok-global.gitconfig');
    write(tokGlobal, '[url "https://x-access-token:SECRET-T19-1@example.invalid/"]\n\tinsteadOf = https://example.invalid/\n');
    const tokCases = [
      ['a global insteadOf', /url\.https:\/\/example\.invalid\/\.insteadof set/, { GIT_CONFIG_GLOBAL: tokGlobal }, () => {}],
      ['a remote named by it', /remote\.https:\/\/example\.invalid\/o\.git\.pushurl set/, {}, (on) => T.g(['config', ...(on ? [] : ['--unset']), 'remote.https://u:SECRET-T19-2@example.invalid/o.git.pushurl', ...(on ? ['x'] : [])], T.old)],
      ['a credential helper for it', /credential\.https:\/\/example\.invalid\.helper set/, {}, (on) => T.g(['config', ...(on ? [] : ['--unset']), 'credential.https://u:SECRET-T19-3@example.invalid.helper', ...(on ? ['store'] : [])], T.old)],
    ];
    for (const [label, re, env, set] of tokCases) {
      set(true);
      const r = T.run(['canvas', 'edit', 'demo'], T.old, { ...T.ENV, ...env });
      set(false);
      assert.notEqual(r.status, 0, `C7v a token in ${label}: refused\n${r.text}`);
      assert.match(r.text, re, `C7v a token in ${label}: the key named\n${r.text}`);
      assert.doesNotMatch(r.text, /SECRET-T19/, `C7v a token in ${label}: not shown\n${r.text}`);
    }
    // design change T18 (a-20261205-155805929, a-20261205-160803647): origin is read and pushed to from a scratch
    // repository of the run's own, and this checkout reads only that folder. A git on PATH logs each call: its
    // subcommand, where it ran, the url origin names there, its system and global config and any pinned config
    const zBin = path.join(T.base, 'z-bin');
    const zLog = path.join(T.base, 'z-git.log');
    write(path.join(zBin, 'git'), `#!/bin/sh\nsub=""; skip=0\nfor a in "$@"; do\n  if [ $skip = 1 ]; then skip=0; continue; fi\n  case "$a" in -c|-C) skip=1;; -*) ;; *) sub="$a"; break;; esac\ndone\nu=""\ncase "$sub" in fetch|ls-remote|push) u="$('${realGit}' ls-remote --get-url origin 2>/dev/null)";; esac\nprintf '%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n' "$sub" "$PWD" "$u" "\${GIT_CONFIG_NOSYSTEM:-}" "\${GIT_CONFIG_GLOBAL:-}" "\${GIT_CONFIG_COUNT:-}" "\${GIT_TERMINAL_PROMPT:-}" "$*" >> '${zLog}'\nif [ "$sub" = fetch ] && [ -n "\${ZPACKET:-}" ] && [ "\${PWD##*/}" = origin.git ]; then GIT_TRACE_PACKET="$ZPACKET"; export GIT_TRACE_PACKET; fi\nexec '${realGit}' "$@"\n`);
    fs.chmodSync(path.join(zBin, 'git'), 0o755);
    // the user's global config: a helper, one for a url, and a proxy, which isn't carried
    const zGlobal = path.join(T.base, 'z-global.gitconfig');
    const zInc = path.join(T.base, 'z-include.gitconfig');
    write(zInc, `[credential "https://inc.invalid"]\n\thelper = store\n`);
    write(zGlobal, `[credential]\n\thelper = !${script('z-cred')}\n[credential "https://example.invalid"]\n\thelper = store\n[http]\n\tproxy = http://127.0.0.1:9\n[http "https://u:SECRET-T19-5@example.invalid/"]\n\tsslCert = /nonexistent\n[include]\n\tpath = ${zInc}\n`);
    // and hooks planted in this checkout, which a commit or push here would run
    for (const h of ['pre-commit', 'post-commit', 'pre-push', 'reference-transaction']) { write(path.join(T.old, '.git', 'hooks', h), `#!/bin/sh\necho ran >> '${path.join(marks, 'z-hook')}'\n`); fs.chmodSync(path.join(T.old, '.git', 'hooks', h), 0o755); }
    const zRun = (args, more = {}) => { fs.rmSync(zLog, { force: true }); const r = T.run(['canvas', ...args], T.old, { ...T.ENV, PATH: `${zBin}${path.delimiter}${T.ENV.PATH}`, GIT_CONFIG_GLOBAL: zGlobal, ...more }); const calls = (fs.existsSync(zLog) ? fs.readFileSync(zLog, 'utf8') : '').split('\n').filter(Boolean).map((l) => { const [sub, cwd, u, nosys, glob, count, prompt, all] = l.split('\t'); return { sub, cwd, u, nosys, glob, count, prompt, all }; }); return { ...r, calls }; };
    // the scratch folder is mkdtemp's, straight in the temp folder (the fixture's own folders may share the name)
    const scratchOf = (c) => (c.cwd.startsWith(T.base) ? null : /^(.*\/devteam-canvas-[A-Za-z0-9]{6})(\/|$)/.exec(c.cwd)?.[1] ?? null);
    const isOrigin = (u) => [T.org, `file://${T.org}`].includes(u);
    const zChecks = (label, r) => {
      const reads = r.calls.filter((c) => ['fetch', 'ls-remote', 'push'].includes(c.sub));
      for (const c of reads.filter((x) => isOrigin(x.u))) {
        assert.ok(scratchOf(c), `${label}: origin is read or pushed to only from the scratch repository, not ${c.cwd}: ${c.all}`);
        assert.equal(c.nosys, '1', `${label}: with no system config: ${c.all}`);
        assert.equal(c.glob, path.join(scratchOf(c), 'global.gitconfig'), `${label}: with the scratch repository's global config: ${c.all}`);
        assert.equal(c.prompt, '0', `${label}: and no terminal prompt (final-14b F3): ${c.all}`);
      }
      for (const c of r.calls.filter((x) => scratchOf(x))) assert.equal(c.count, '', `${label}: no pinned config of this process's reaches the scratch repository: ${c.all}`);
      for (const c of reads.filter((x) => !scratchOf(x))) assert.ok(!c.u.startsWith(T.base) && /\/devteam-canvas-[A-Za-z0-9]{6}\/origin\.git$/.test(c.u), `${label}: this checkout's origin is the scratch repository (${c.u}): ${c.all}`);
      const dirs = [...new Set(r.calls.map(scratchOf).filter(Boolean))];
      assert.equal(dirs.length, 1, `${label}: one scratch repository\n${dirs.join('\n')}`);
      assert.ok(!fs.existsSync(dirs[0]), `${label}: and it is gone after the run`);
      return reads;
    };
    fs.rmSync(path.join(marks, 'z-hook'), { force: true });
    const zed = zRun(['new', 'zed', '--title', 'Zed', '--summary', 'Zed']);
    assert.equal(zed.status, 0, `C7z canvas new from the scratch repository\n${zed.text}`);
    const zReads = zChecks('C7z new', zed);
    assert.ok(zReads.some((c) => c.sub === 'push' && isOrigin(c.u)), 'C7z the push is the scratch repository\'s');
    assert.ok(!zed.calls.some((c) => c.sub === 'commit'), `C7z no commit in this checkout or its worktree: the scratch repository makes it\n${zed.calls.map((c) => c.all).join('\n')}`);
    assert.ok(zed.calls.some((c) => c.sub === 'commit-tree' && scratchOf(c)), 'C7z commit-tree in the scratch repository');
    const zWt = path.join(T.old, '.worktrees', 'chore-canvas-zed');
    for (const f of ['canvas.json', 'artifact.json', 'index.html']) assert.equal(T.g(['show', `${realTip('chore-canvas-zed')}:${ART}/zed/${f}`], T.org), fs.readFileSync(path.join(zWt, ART, 'zed', f), 'utf8').replace(/\n$/, ''), `C7z origin holds ${f} as written`);
    assert.equal(T.g(['log', '-1', '--format=%an <%ae>', realTip('chore-canvas-zed')], T.org), `${T.g(['config', 'user.name'], T.old)} <${T.g(['config', 'user.email'], T.old)}>`, 'C7z committed as this checkout\'s user');
    // the user's helper entries copied into the scratch global config, and nothing else of it
    const copied = zed.calls.filter((c) => c.sub === 'config' && / --file \S*global\.gitconfig --add /.test(` ${c.all}`)).map((c) => c.all.split(' ')[4]);
    assert.deepEqual(copied, ['credential.helper', 'credential.https://example.invalid.helper', 'credential.https://inc.invalid.helper'], `C7z the user's credential helper entries alone are copied, one by include.path too (final-14b F3)\n${zed.calls.filter((c) => c.sub === 'config').map((c) => c.all).join('\n')}`);
    assert.equal(markOf('z-hook'), '', 'C7z no hook of this checkout runs');
    T.g(['worktree', 'remove', '--force', zWt], T.old);
    // edit from main and --reopen: the same
    T.g(['fetch', '-q', 'origin'], T.old);
    T.g(['merge', '-q', '--no-ff', '-m', 'Merge chore-canvas-zed', 'origin/chore-canvas-zed'], T.old);
    T.g(['push', '-q', 'origin', 'main'], T.old);
    const zEd = zRun(['edit', 'zed']);
    assert.equal(zEd.status, 0, `C7z canvas edit from the scratch repository\n${zEd.text}`);
    assert.ok(zChecks('C7z edit', zEd).some((c) => c.sub === 'push' && isOrigin(c.u)), 'C7z edit pushes from the scratch repository');
    // a session's unmerged edit on the branch (the test's own git, no hooks), its PR closed: --reopen opens it
    T.g(['-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--allow-empty', '-m', 'canvas zed: an edit'], zWt);
    T.g(['-c', 'core.hooksPath=/dev/null', 'push', '-q', 'origin', 'chore-canvas-zed'], zWt);
    T.g(['worktree', 'remove', '--force', zWt], T.old);
    const zRe = zRun(['edit', 'zed', '--reopen']);
    assert.equal(zRe.status, 0, `C7z canvas edit --reopen\n${zRe.text}`);
    zChecks('C7z --reopen', zRe);
    T.g(['worktree', 'remove', '--force', zWt], T.old);
    // origin a path relative to this checkout: the scratch repository reads the same repository
    T.g(['config', 'remote.origin.url', path.relative(T.old, T.org)], T.old);
    const zRel = zRun(['new', 'zrel', '--title', 'Zrel', '--summary', 'Zrel']);
    T.g(['config', 'remote.origin.url', T.org], T.old);
    assert.equal(zRel.status, 0, `C7z canvas new with a relative origin\n${zRel.text}`);
    assert.ok(realTip('chore-canvas-zrel'), 'C7z pushed to that origin');
    T.g(['worktree', 'remove', '--force', path.join(T.old, '.worktrees', 'chore-canvas-zrel')], T.old);
    // a read that fails: git's words, the limit the global proxy meets named beside them, the folder gone
    const away = `${T.org}.away`;
    fs.renameSync(T.org, away);
    let zNo;
    try { zNo = zRun(['new', 'zno', '--title', 'Zno', '--summary', 'Zno'], { GIT_SSH_COMMAND: 'ssh' }); } finally { fs.renameSync(away, T.org); }
    assert.notEqual(zNo.status, 0, `C7z a failed read is refused\n${zNo.text}`);
    assert.match(zNo.text, /could not read origin from canvas new's scratch repository/, `C7z it says so\n${zNo.text}`);
    assert.match(zNo.text, /http\.proxy, http\.https:\/\/example\.invalid\/\.sslcert, which canvas's scratch repository doesn't carry/, `C7z it names the global settings not carried\n${zNo.text}`);
    assert.doesNotMatch(zNo.text, /SECRET-T19/, `C7z a key's token is not shown (final-14b F1)\n${zNo.text}`);
    assert.match(zNo.text, /your environment sets GIT_SSH_COMMAND, which canvas's scratch repository clears/, `C7z it names the caller's GIT_SSH_COMMAND (final-14 F3)\n${zNo.text}`);
    assert.ok([...new Set(zNo.calls.map(scratchOf).filter(Boolean))].every((d) => !fs.existsSync(d)), 'C7z the scratch repository is gone after a refusal too');
    assert.ok(!fs.existsSync(path.join(T.old, '.worktrees', 'chore-canvas-zno')), 'C7z and no worktree is made');
    for (const h of ['pre-commit', 'post-commit', 'pre-push', 'reference-transaction']) fs.rmSync(path.join(T.old, '.git', 'hooks', h));
    // T19 (a-20261206-012541855). No maintenance after a fetch here (final-14 F1): this repository's gc.auto and
    // loose objects would start maintenance run --auto, gc --auto, repack and prune (and from git 2.42 prune runs
    // gc.recentObjectsHook, a session's command); GIT_TRACE logs every git this checkout runs
    T.g(['config', 'gc.auto', '1'], T.old);
    T.g(['config', 'gc.autoPackLimit', '1'], T.old);
    const looseDir = path.join(T.old, '.git', 'objects', '17');
    fs.mkdirSync(looseDir, { recursive: true });
    const loose = [0, 1, 2].map((i) => path.join(looseDir, crypto.createHash('sha1').update(`t19-${i}`).digest('hex').slice(2)));
    for (const f of loose) write(f, 'not an object');
    const gTrace = path.join(T.base, 'g-trace.log');
    fs.rmSync(gTrace, { force: true });
    const gRun = T.run(['canvas', 'new', 'zgc', '--title', 'Zgc', '--summary', 'Zgc'], T.old, { ...T.ENV, GIT_TRACE: gTrace });
    for (const f of loose) fs.rmSync(f, { force: true });
    T.g(['config', '--unset', 'gc.auto'], T.old);
    T.g(['config', '--unset', 'gc.autoPackLimit'], T.old);
    assert.equal(gRun.status, 0, `C7z canvas new with gc.auto set\n${gRun.text}`);
    const gLines = fs.readFileSync(gTrace, 'utf8').split('\n').filter((l) => /\bgit (maintenance|gc|prune|repack)\b/.test(l));
    assert.deepEqual(gLines, [], 'C7z no maintenance, gc, repack or prune runs here');
    T.g(['worktree', 'remove', '--force', path.join(T.old, '.worktrees', 'chore-canvas-zgc')], T.old);
    // the seed in a ref of the scratch repository (final-14b F2): the fetch from origin offers it, so only what's
    // new comes. Origin's main moves on past this checkout's origin/main, then a canvas is made: the fetch sends haves
    const was = T.g(['rev-parse', 'refs/remotes/origin/main'], T.old);
    T.g(['-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--allow-empty', '-m', 'main moves on'], T.old);
    T.g(['-c', 'core.hooksPath=/dev/null', 'push', '-q', 'origin', 'main'], T.old);
    T.g(['update-ref', 'refs/remotes/origin/main', was], T.old);
    const zPacket = path.join(T.base, 'z-packet.log');
    fs.rmSync(zPacket, { force: true });
    fs.rmSync(zLog, { force: true });
    const zHave = T.run(['canvas', 'new', 'zhave', '--title', 'Zhave', '--summary', 'Zhave'], T.old, { ...T.ENV, PATH: `${zBin}${path.delimiter}${T.ENV.PATH}`, GIT_CONFIG_GLOBAL: zGlobal, ZPACKET: zPacket });
    assert.equal(zHave.status, 0, `C7z canvas new after origin's main moved on\n${zHave.text}`);
    const haves = (fs.existsSync(zPacket) ? fs.readFileSync(zPacket, 'utf8') : '').split('\n').filter((l) => /> have [0-9a-f]{40}/.test(l));
    assert.ok(haves.length > 0, `C7z the fetch from origin offers what the seed brought\n${fs.existsSync(zPacket) ? fs.readFileSync(zPacket, 'utf8').split('\n').filter((l) => /fetch/.test(l)).slice(0, 40).join('\n') : 'no packet trace'}`);
    T.g(['worktree', 'remove', '--force', path.join(T.old, '.worktrees', 'chore-canvas-zhave')], T.old);
    // a signal ends canvas mid-read (final-14 F2): the scratch folder still goes. A git on PATH holds the scratch
    // repository's first ls-remote; the run is sent SIGTERM there
    const sBin = path.join(T.base, 's-bin');
    const sMark = path.join(T.base, 's-mark');
    const sPid = path.join(T.base, 's-pid');
    write(path.join(sBin, 'git'), `#!/bin/sh\nsub=""; skip=0\nfor a in "$@"; do\n  if [ $skip = 1 ]; then skip=0; continue; fi\n  case "$a" in -c|-C) skip=1;; -*) ;; *) sub="$a"; break;; esac\ndone\nif [ "$sub" = ls-remote ] && [ "\${PWD##*/}" = origin.git ] && [ ! -s '${sMark}' ]; then echo $$ > '${sPid}'; echo "$PWD" > '${sMark}'; exec sleep 60; fi\nexec '${realGit}' "$@"\n`);
    fs.chmodSync(path.join(sBin, 'git'), 0o755);
    const sScript = path.join(T.base, 's-run.sh');
    write(sScript, `#!/bin/bash\n"$NODE" "$CLI" canvas new zsig --title Zsig --summary Zsig > '${path.join(T.base, 's-out')}' 2>&1 &\np=$!\nfor i in $(seq 1 600); do [ -s '${sMark}' ] && break; sleep 0.1; done\nkill -TERM $p; wait $p; echo "node $?"\nd=$(cat '${sMark}'); d=\${d%/origin.git}\nfor i in $(seq 1 100); do [ -e "$d" ] || break; sleep 0.1; done\nif [ -e "$d" ]; then echo "LEFT $d"; else echo "GONE $d"; fi\nkill "$(cat '${sPid}')" 2>/dev/null\nexit 0\n`);
    const sOut = spawnSync('bash', [sScript], { cwd: T.old, encoding: 'utf8', timeout: 120000, env: { ...process.env, ...T.ENV, PATH: `${sBin}${path.delimiter}${T.ENV.PATH}`, NODE: process.execPath, CLI: path.join(T.old, 'docs/devteam/scripts/devteam.mjs') } });
    const sText = `${sOut.stdout}${sOut.stderr}`;
    assert.match(sText, /^node 143$/m, `C7z the run ended by SIGTERM mid-read\n${sText}`);
    const sLeft = /^LEFT (.*)$/m.exec(sText)?.[1];
    if (sLeft) fs.rmSync(sLeft, { recursive: true, force: true });
    assert.match(sText, /^GONE \/.*\/devteam-canvas-[A-Za-z0-9]{6}$/m, `C7z the scratch folder is gone after a signal too\n${sText}`);
    assert.equal(realTip('chore-canvas-zsig'), null, 'C7z nothing pushed');
  } finally { T.done(); }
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
