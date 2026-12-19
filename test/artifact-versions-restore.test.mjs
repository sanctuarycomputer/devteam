// An artifact's versions when main has deleted its page (kit-1679): a worktree restoring the page,
// which the Library lists as a draft (kit-949), is listed in the versions too, as the draft, newest
// first, beside main's earlier entry; the viewer opened at that worktree lists it first, picked. Every
// other copy of main's content is still no version (kit-947). Apart from the order file, whose
// fixture helpers this one copies, to keep that file well inside its CI watchdog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { threadsFixture, write } from './lib/kit.mjs';
import { cleanup } from './lib/chrome.mjs';
import { CHROME, libraryOn, libraryMergeInit, cardTitle, frameIs, LIST_OPEN, OPTS } from './lib/dashboard-library-fixture.mjs';

const ARTIFACTS_REL = 'docs/devteam/project/artifacts';
const ISO = (d) => new Date(d).toISOString();
const page = (n) => ({
  'artifact.json': JSON.stringify({ v: 1, title: 'Gone mock', summary: 'A page main deleted', by: 'supervisor', for: [] }),
  'index.html': `<!doctype html><html><body><p>v${n}</p></body></html>`,
});
// git in a folder, its commit dated `when` (author and committer), as a commit made then
const gitAt = (cwd, when, args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8', env: { ...process.env, ...(when ? { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when } : {}) } }).trim();
const putIn = (dir, files) => { for (const [rel, text] of Object.entries(files)) write(path.join(dir, rel), text); };
const touchAll = (dir, when) => { for (const f of fs.readdirSync(dir)) fs.utimesSync(path.join(dir, f), when, when); };
// an artifact landed on main at a date: its tree and commit
function landAt(F, slug, files, when) {
  const dir = path.join(F.old, ARTIFACTS_REL, slug);
  fs.rmSync(dir, { recursive: true, force: true });
  putIn(dir, files);
  gitAt(F.old, when, ['add', '-A', dir]);
  gitAt(F.old, when, ['commit', '-qm', `artifact: ${slug} at ${when}`]);
  gitAt(F.old, null, ['push', '-q', 'origin', 'main']);
  return { tree: gitAt(F.old, null, ['rev-parse', `HEAD:${ARTIFACTS_REL}/${slug}`]), commit: gitAt(F.old, null, ['rev-parse', 'HEAD']), when };
}
// a linked checkout of main's repo under .worktrees/ (git worktree add), as a ticket's is, from `at`
function linkedAt(F, name, at, branch = `wt-${name}`) {
  const root = path.join(F.old, '.worktrees', name);
  gitAt(F.old, null, ['worktree', 'add', '-q', '-b', branch, root, at]);
  return root;
}
// main lands A, then deletes it: A's tree and commit, and the deletion's commit
function landThenDelete(F) {
  const A = landAt(F, 'gone-mock', page('A'), '2026-01-01T00:00:00Z');
  gitAt(F.old, '2026-02-01T00:00:00Z', ['rm', '-rq', `${ARTIFACTS_REL}/gone-mock`]);
  gitAt(F.old, '2026-02-01T00:00:00Z', ['commit', '-qm', 'gone-mock deleted']);
  gitAt(F.old, null, ['push', '-q', 'origin', 'main']);
  return { A, deleted: gitAt(F.old, null, ['rev-parse', 'HEAD']) };
}
const versions = (F, slug) => JSON.parse(F.owner(['artifact', 'versions', slug, '--json'])).versions;
const kindAt = (vs) => vs.map((v) => [v.kind, v.at]);
const libRows = (F, slug) => JSON.parse(F.owner(['dashboard-data'])).library.artifacts.filter((a) => a.slug === slug).map((a) => a.at).sort();

test('a page deleted on main: its versions list a committed restore as the draft, newest first', (t) => {
  const F = threadsFixture('restore-v1');
  cleanup(t)(() => F.done());
  const { A, deleted } = landThenDelete(F);
  const root = linkedAt(F, 'kit-301-restore', deleted);
  gitAt(root, null, ['checkout', A.commit, '--', `${ARTIFACTS_REL}/gone-mock`]);
  gitAt(root, '2026-03-01T00:00:00Z', ['commit', '-qm', 'gone-mock back']);
  const vs = versions(F, 'gone-mock');
  assert.deepEqual(kindAt(vs), [['draft', 'kit-301-restore'], ['earlier', `tree:${A.tree}`]], 'V1: the restoring draft (March), then main\'s earlier A (January)');
  assert.deepEqual([vs[0].time, vs[0].url], [ISO('2026-03-01T00:00:00Z'), '/artifact/wt/kit-301-restore/gone-mock/'], 'V1: dated by its restore, served from its worktree');
});

test('a page deleted on main: its versions list an uncommitted restore as the draft', (t) => {
  const F = threadsFixture('restore-v1b');
  cleanup(t)(() => F.done());
  const { A, deleted } = landThenDelete(F);
  const root = linkedAt(F, 'kit-302-restore-wip', deleted);
  putIn(path.join(root, ARTIFACTS_REL, 'gone-mock'), page('A'));
  assert.deepEqual(kindAt(versions(F, 'gone-mock')), [['draft', 'kit-302-restore-wip'], ['earlier', `tree:${A.tree}`]], 'V1b: the uncommitted restore, then main\'s earlier A');
});

test('a page deleted on main: a worktree behind the deletion is no version', (t) => {
  const F = threadsFixture('restore-v3');
  cleanup(t)(() => F.done());
  const { A } = landThenDelete(F);
  linkedAt(F, 'kit-303-stale', A.commit);
  touchAll(path.join(F.old, '.worktrees', 'kit-303-stale', ARTIFACTS_REL, 'gone-mock'), new Date());
  assert.deepEqual(kindAt(versions(F, 'gone-mock')), [['earlier', `tree:${A.tree}`]], 'V3: only main\'s earlier A; the stale copy is no draft');
});

test('a page main still holds: a canvas being edited, unchanged from main, is no version of its own', (t) => {
  const F = threadsFixture('restore-v4');
  cleanup(t)(() => F.done());
  const C = landAt(F, 'cv-mock', { ...page('C'), 'canvas.json': JSON.stringify({ canvas: 1, rev: 1, tokens: {}, pages: [], nodes: {} }) }, '2026-01-01T00:00:00Z');
  // canvas edit's worktree: .worktrees/chore-canvas-<slug> on a branch of that name, from main
  linkedAt(F, 'chore-canvas-cv-mock', C.commit, 'chore-canvas-cv-mock');
  assert.deepEqual(libRows(F, 'cv-mock'), ['chore-canvas-cv-mock', 'main'], 'the Library lists the canvas being edited, even unchanged (kit-665)');
  assert.deepEqual(kindAt(versions(F, 'cv-mock')), [['landed', `tree:${C.tree}`]], 'V4: one entry, landed; the canvas copy of it is none');
});

// libraryOn's setup: gone-mock landed on main, then deleted; a worktree of main restoring it in a commit of its own
const RESTORE_WT = 'kit-304-restore';
function restoreProject(root) {
  const rel = `${ARTIFACTS_REL}/gone-mock`;
  putIn(path.join(root, rel), page('A'));
  gitAt(root, null, ['add', '-A', rel]);
  gitAt(root, null, ['commit', '-qm', 'gone-mock A']);
  const A = gitAt(root, null, ['rev-parse', 'HEAD']);
  gitAt(root, null, ['rm', '-rq', rel]);
  gitAt(root, null, ['commit', '-qm', 'gone-mock deleted']);
  const wt = path.join(root, '.worktrees', RESTORE_WT);
  gitAt(root, null, ['worktree', 'add', '-q', '-b', `wt-${RESTORE_WT}`, wt, 'HEAD']);
  gitAt(wt, null, ['checkout', A, '--', rel]);
  gitAt(wt, null, ['commit', '-qm', 'gone-mock back']);
  return { tree: gitAt(root, null, ['rev-parse', `${A}:${rel}`]) };
}

test('the viewer opened at a worktree restoring a page deleted on main lists that draft first, picked', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, go, made } = await libraryOn(t, { setup: restoreProject, init: libraryMergeInit() });
  await go('#library');
  await soon(`!!document.querySelector(${JSON.stringify(cardTitle('gone-mock'))})`, 'the card');
  await p.click(cardTitle('gone-mock'));
  await soon(frameIs(`/artifact/wt/${RESTORE_WT}/gone-mock/`), 'the draft in the viewer');
  await p.click('#av-ver');
  await soon(`${LIST_OPEN} && ${OPTS}.length > 0`, 'the versions listed');
  const picked = await p.ev("[...document.querySelectorAll('#av-vers [role=option]')].map((o) => [o.dataset.at, o.getAttribute('aria-selected')])");
  assert.deepEqual(picked, [[RESTORE_WT, 'true'], [`tree:${made.tree}`, 'false']], 'V2: the draft first and picked, then main\'s earlier A');
});
