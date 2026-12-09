// The kit's own picture of an artifact note's spot (kit-147): what thread ready takes and records, who
// may withdraw a mark, the page's frame, the /api/shot/ route, and which copy of the artifact is pictured.
// Each test is named by its check in the ticket's spec. Real Chrome, over the kit's DevTools pipe: this
// file never skips, and fails its first test when the machine has none.
// Run: node --test test/artifact-note-shots.test.mjs
// kit-1206: split from test/artifact-note-shots.test.mjs (whole tests)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import './lib/chrome.mjs';
import { until, write } from './lib/kit.mjs';
import { addressed, cut, pageNote, said, seenFile, shotKit, worktree } from './fixtures/artifact-shots/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';


test('C4a C4e main first, never a stale checkout', async () => {
  const k = shotKit();
  const old = worktree(k, 'kit-1-old', 'pricing', 'Old');
  const chore = worktree(k, 'chore-artifact-pricing', 'pricing', 'Chore');
  try {
    for (const [what, s] of [['C4a', pageNote(k)], ['C4e', pageNote(k, { at: 'chore-artifact-pricing' })]]) {
      const r = await k.readyOn(s);
      assert.equal(r.status, 0, said(r));
      assert.match(r.out, /text "Main"/, what);
      const { src, sha, dirty } = r.line.shot;
      assert.deepEqual({ src, sha, dirty }, { src: 'main', sha: k.F.g(['rev-parse', 'origin/main'], k.F.old), dirty: false }, what);
      assert.deepEqual((await k.show(r.id)).source, { at: 'main', slug: 'pricing' }, what);
    }
  } finally { old.remove(); chore.remove(); }
});

test('C4b C4d a draft alone: pictured from it, then main once it is gone', async () => {
  const k = shotKit();
  const wt = worktree(k, 'chore-artifact-drafty', 'drafty', 'Chore');
  const s = () => pageNote(k, { slug: 'drafty', at: 'chore-artifact-drafty' });
  write(path.join(wt.root, 'other.txt'), 'a change outside the artifact\n');
  const r = await k.readyOn(s());
  assert.equal(r.status, 0, said(r));
  assert.match(r.out, /text "Chore"/);
  const { src, sha, dirty } = r.line.shot;
  assert.deepEqual({ src, sha, dirty }, { src: 'chore-artifact-drafty', sha: wt.head(), dirty: false });
  assert.deepEqual((await k.show(r.id)).source, { at: 'chore-artifact-drafty', slug: 'drafty' });
  fs.writeFileSync(path.join(wt.dir, 'index.html'), '<!doctype html><button id="buy">Chore edited</button>\n');
  const d = await k.readyOn(s());
  assert.match(d.out, /text "Chore edited"/);
  assert.equal(d.line.shot.dirty, true);
  // an edit and a commit while the picture is taken
  const during = async (what) => {
    fs.writeFileSync(path.join(wt.dir, 'index.html'), '<!doctype html><button id="buy">Chore</button>\n');
    k.F.g(['add', '-A'], wt.root);
    k.F.g(['commit', '-q', '--allow-empty', '-m', 'clean'], wt.root);
    const hook = seenFile();
    const going = k.readyOn(s(), { DEVTEAM_TEST_SHOT_SEEN: hook });
    await until(() => k.seen(hook).some((l) => l.startsWith('launch ')), 'Chrome to launch');
    fs.writeFileSync(path.join(wt.dir, 'index.html'), '<!doctype html><button id="buy">After</button>\n');
    if (what === 'commit') k.F.g(['commit', '-qam', 'after'], wt.root);
    return going;
  };
  const edited = await during('edit');
  assert.equal(edited.line?.shot.dirty, true, said(edited));
  const moved = await during('commit');
  assert.equal(moved.status, 1, said(moved));
  assert.match(moved.out, /moved to another commit/);
  assert.deepEqual(k.files(moved.id), []);
  fs.cpSync(wt.dir, path.join(k.arts, 'drafty'), { recursive: true });
  k.F.g(['add', '-A'], k.F.old);
  k.F.g(['commit', '-qm', 'drafty lands'], k.F.old);
  k.F.g(['push', '-q', 'origin', 'main'], k.F.old);
  assert.equal((await k.show(r.id)).source.at, 'chore-artifact-drafty', 'landed, the worktree kept');
  wt.remove();
  assert.deepEqual((await k.show(r.id)).source, { at: 'main', slug: 'drafty' });
});

test('C4c C4f an addressed mark\'s draft is what Show me opens, and what a ready over it pictures', async () => {
  const k = shotKit();
  const chore = worktree(k, 'chore-artifact-pricing', 'pricing', 'Chore');
  const id = await addressed(k, pageNote(k), 'supervisor', { draft: 'chore-artifact-pricing' });
  assert.equal((await k.show(id)).check, 'addressed');
  assert.deepEqual((await k.show(id)).source, { at: 'chore-artifact-pricing', slug: 'pricing' });
  const r = await k.ready(id);
  assert.equal(r.status, 0, said(r));
  assert.equal(r.line.shot.src, 'chore-artifact-pricing');
  assert.match(r.out, /text "Chore"/);
  chore.remove();
  assert.deepEqual((await k.show(id)).source, { at: 'main', slug: 'pricing' });
  const plain = await k.show(await k.note(pageNote(k)));
  assert.equal(plain.source, null, 'nothing to check, no source');
});

test('C4 the order, and the copy\'s own commit and changes', () => {
  const has = (...at) => (x) => at.includes(x);
  const { shotOrder, noteSource, markShot } = cut(['LINK_ID', 'shotOrder', 'noteSource', 'readySource', 'markShot'], { shotHolds: () => has('kit-9-x', 'main'), noteShot: (view, src) => src });
  const v = (o = {}) => ({ subject: { slug: 'p', at: 'kit-9-x' }, addressed: { draft: 'kit-8-y' }, ...o });
  assert.deepEqual(['kit-8-y', 'kit-9-x', 'chore-artifact-p', 'main'].map((_, i, all) => shotOrder(v(), has(...all.slice(i)))?.at), ['kit-8-y', 'kit-9-x', 'chore-artifact-p', 'main']);
  assert.equal(shotOrder(v(), has()), null);
  for (const at of ['kit-9-x', 'main']) assert.equal(noteSource(v({ addressed: null, check: 'addressed', subject: { slug: 'p', at } }), has(at)).at, at);
  for (const slug of [['racy'], undefined, 7, '../x']) assert.equal(noteSource({ subject: { slug, at: 'kit-9-x' }, check: 'ready', shot: null }, has('kit-9-x')), null);
  assert.equal(noteSource({ subject: { slug: 'p', at: 'main' }, check: 'ready' }, () => { throw new Error('a path'); }), null, 'a throw is no source');
  // what kit-144 marks with
  assert.equal(markShot(v({ addressed: null }), { kind: 'addressed', by: 'supervisor', draft: 'kit-9-x' }), 'kit-9-x');
  assert.equal(markShot(v({ subject: { slug: 'p', at: 'main' } }), { kind: 'addressed', by: 'supervisor' }), 'main');
  const git = (top, status) => cut(['shotSha', 'shotDirty'], { ARTIFACTS_REL: 'a', mainSha: () => 'm', draftWorktree: () => '/wt', git: (a) => (a.includes('--show-toplevel') ? top : a.includes('status') ? (git.asked = a, status) : 'sha') });
  assert.equal(git('/wt', '').shotSha('x'), 'sha');
  assert.throws(() => git('/main', '').shotSha('x'), /has no commit/);
  assert.deepEqual(['', ' M a', null].map((st) => git('/wt', st).shotDirty('x', 'p')), [false, true, true]);
  assert.ok(git.asked.includes('--no-optional-locks') && git.asked.includes('--untracked-files=normal'));
});

test('what a proposal answers: the owner\'s newest word, the hand-over, the mark, a resolve or a reopen', () => {
  const { shotAnswers } = cut(['shotAnswers']);
  const v = { turns: [{ id: 'u-1', by: 'owner' }], handed: null, addressed: null };
  const t = { updates: [{ ready: null }] };
  const was = shotAnswers(v, t);
  assert.equal(shotAnswers({ ...v, turns: [...v.turns, { id: 'u-2', by: 'supervisor' }] }, { updates: [...t.updates, { ready: { outcome: 'x' } }] }), was, "the supervisor's own turn or proposal");
  for (const [what, a, b] of [['an owner turn', { ...v, turns: [...v.turns, { id: 'u-2', by: 'owner' }] }, t], ['a hand-over', { ...v, handed: { to: 'x', at: '1' } }, t], ['a mark', { ...v, addressed: { by: 'x', at: '1' } }, t], ['resolved and reopened', v, { updates: [...t.updates, { status: 'resolved' }, { status: 'open' }] }]]) assert.notEqual(shotAnswers(a, b), was, what);
});

test('a hand-written note of the wrong shape stops no command', async () => {
  const k = shotKit();
  const wt = worktree(k, 'kit-2-racy', 'racy', 'Racy');
  // in a log of its own, gone after
  const before = new Map(fs.readdirSync(k.F.logDir).map((f) => [f, cliRead(fs.readFileSync, fs, path.join(k.F.logDir, f))]));
  try {
    const id = await k.note(pageNote(k, { slug: ['racy'], at: 'kit-2-racy' }));
    k.F.hand('supervisor', { type: 'thread', op: 'set', id, ready: { at: new Date().toISOString(), outcome: 'The button now says Annual' } }, 0);
    const r = await k.run(['thread', 'list'], k.SUP);
    assert.equal(r.status, 0, said(r));
  } finally {
    for (const f of fs.readdirSync(k.F.logDir)) { if (before.has(f)) fs.writeFileSync(path.join(k.F.logDir, f), before.get(f)); else fs.unlinkSync(path.join(k.F.logDir, f)); }
    wt.remove();
  }
});
