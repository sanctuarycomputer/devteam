// The viewer notes' pure statement, tNoteState (kit-1086-dashboard-viewer-notes), from the built lib module
// apps/dashboard/lib-dist/lib/viewer-notes.js, the port of index.html's `function tNoteState(t)` (the viewer's notes,
// "notes on an artifact, in its viewer (kit-145)"). It carries artifact-notes-viewer's G4a asserts as they are, adds
// the branches G4a leaves out (resolved, to check, a reply of the owner's on its way), and holds the lib to what
// artifact-notes-viewer's own port slices (ruling m-20261129-140605769-supervisor): `function tNoteState(` in exactly
// one lib-dist/lib/ module, whose text runs alone.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const LIB = new URL('../apps/dashboard/lib-dist/', import.meta.url);
// with no lib-dist/, every test skips locally; under CI the file fails
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, fn) => nodeTest(name, UNBUILT ? { skip: UNBUILT } : {}, fn);
const load = () => import(new URL('lib/viewer-notes.js', LIB).href);

// kit-860: a note whose session's worktree is gone is with the supervisor (with differs from handed.to): open to Hand over again
test('G4a: tNoteState reads a gone session\'s note as open, and any other handed note as with', async () => {
  const { tNoteState } = await load();
  const at = '2026-11-20T10:01:00.000Z';
  assert.equal(tNoteState({ status: 'open', handed: { to: 'plan-gone', at }, with: 'supervisor', waiting: 'supervisor' }), 'open');
  assert.equal(tNoteState({ status: 'open', handed: { to: 'plan-pricing', at }, with: 'plan-pricing', waiting: 'session' }), 'with');
  assert.equal(tNoteState({ status: 'open', handed: { to: 'supervisor', at }, with: 'supervisor', waiting: 'supervisor' }), 'with');
  assert.equal(tNoteState({ status: 'open', handed: null }), 'open');
});

test('tNoteState: a resolved thread is no note; a note to check stays to check until a reply of the owner\'s is on its way', async () => {
  const { tNoteState } = await load();
  const at = '2026-11-20T10:01:00.000Z', check = { at, by: 'plan-pricing' };
  const handed = { handed: { to: 'plan-pricing', at }, with: 'plan-pricing' };
  assert.equal(tNoteState({ status: 'resolved', check, ...handed }), 'resolved', 'resolved, whatever else it says');
  assert.equal(tNoteState({ status: 'open', check, ...handed, turns: [{ by: 'owner', at }] }), 'check', 'marked to check');
  assert.equal(tNoteState({ status: 'open', check, ...handed, turns: [{ by: 'owner', at }, { by: 'plan-pricing', at, pending: true }] }), 'check', 'a pending turn that is not the owner\'s leaves it to check');
  assert.equal(tNoteState({ status: 'open', check, ...handed, turns: [{ by: 'owner', at, pending: true }] }), 'with', 'the owner\'s reply on its way reopens it: with its session again');
  assert.equal(tNoteState({ status: 'open', check, handed: null, turns: [{ by: 'owner', at, pending: true }] }), 'open', '…or open, never handed');
});

test('function tNoteState( is in exactly one lib-dist/lib/ module, viewer-notes.js, and its text runs alone', () => {
  const dir = new URL('lib/', LIB);
  const hits = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && fs.readFileSync(new URL(f, dir), 'utf8').includes('function tNoteState('));
  assert.deepEqual(hits, ['viewer-notes.js'], 'the one module that holds it');
  const src = /function tNoteState\(t\) \{[\s\S]*?\n\}/.exec(fs.readFileSync(new URL(hits[0], dir), 'utf8'))?.[0];
  assert.ok(src, 'its declaration, as artifact-notes-viewer\'s G4a slices it');
  const tNoteState = vm.runInNewContext(`(${src})`);
  assert.equal(tNoteState({ status: 'open', handed: { to: 'plan-pricing', at: 'x' }, with: 'plan-pricing' }), 'with', 'it runs with nothing else in scope');
});
