// The kit's own picture of an artifact note's spot (kit-147), the page's side: the spot, the ring and the
// clip, what the page may reach and what its answer is trusted with. The rest is in
// artifact-note-shots.test.mjs. Real Chrome; this file never skips, and fails its first test without one.
// Run: node --test test/artifact-note-shots-page.test.mjs
// kit-1206: split from test/artifact-note-shots-page.test.mjs (whole tests)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import './lib/chrome.mjs';
import { MIDDLE, each, lit, near, png, ringAt, said, seenFile, sha256, shotKit } from './fixtures/artifact-shots/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';


test('C5 the state of the spot, and the view it is on', async () => {
  const k = shotKit();
  const tab = { w: 1400, h: 860, hash: '#tab2' };
  const green = (r, p) => assert.ok(near(p.px(40, 20), [0, 170, 0]), String(p.px(40, 20)));
  await each([
    ['C5b', k.subject({ path: 'changed.html' }), undefined, 'changed', (r) => assert.match(r.out, /text "Start free trial"/)],
    ['C5c', k.subject({ path: 'details.html' }), undefined, 'found', (r, p) => assert.deepEqual([p.w, p.h], [320, 200])],
    ['C5d', k.subject({ path: 'tabs-js.html' }), undefined, 'hidden', (r, p) => assert.ok(ringAt(p, MIDDLE))],
    ['C5e', k.subject({ path: 'gone.html' }), undefined, 'gone', (r, p) => assert.ok(ringAt(p, MIDDLE))],
    ['C5f', k.pointNote(), undefined, 'point', (r, p) => assert.deepEqual([p.w, p.h], [480, 320])],
    ['C5g #tab2', k.subject({ path: 'tabs.html' }), tab, 'found', () => {}],
    ['C5g none', k.subject({ path: 'tabs.html' }), { ...tab, hash: '' }, 'hidden', () => {}],
    ['an element note whose path has a hash', k.subject({ path: 'tabs.html#tab2' }), { ...tab, hash: '' }, 'hidden', () => {}],
    ['C5h no frame', k.pointNote({ path: 'tabs.html#tab2' }), undefined, 'point', green],
    ['C5h a frame with no hash', k.pointNote({ path: 'tabs.html#tab2' }), { ...tab, hash: '' }, 'point', green],
  ], async ([what, s, frame, state, check]) => {
    const r = await k.readyOn(s, { frame });
    assert.equal(r.status, 0, `${what}: ${said(r)}`);
    assert.equal(r.line.shot.anchor, state, what);
    try { check(r, k.light(r)); } catch (e) { e.message = `${what}: ${e.message}`; throw e; }
  });
});

test('C6a a page with dark styles has a dark picture', async () => {
  const k = shotKit();
  const r = await k.readyOn(k.subject({ path: 'dark.html' }));
  assert.equal(r.status, 0, said(r));
  const { shot } = r.line;
  assert.equal(shot.dark, true);
  const dark = cliRead(fs.readFileSync, fs, path.join(k.shots, r.id, `${shot.stamp}-dark.png`));
  assert.equal(shot.sum.dark, sha256(dark));
  assert.ok(near(png(dark).px(20, 20), [0x11, 0x11, 0x11]));
  assert.ok(near(k.light(r).px(20, 20), [255, 255, 255]));
  assert.ok(ringAt(png(dark), MIDDLE));
  assert.match(r.stdout, /-light\.png \(and -dark\.png\)/);
});

test('C15b the page is not trusted with what is printed or recorded', async () => {
  const k = shotKit();
  const r = await k.readyOn(k.subject({ path: 'hostile.html' }));
  assert.equal(r.status, 0, said(r));
  const text = JSON.parse(/text (".*")$/m.exec(r.stdout)[1]);
  assert.ok([...text].length <= 80 && text.includes('[link removed]'), text);
  assert.ok(!r.stdout.includes('\u202e') && !r.stdout.includes('abcdefghijklmnop'));
  const bad = await k.readyOn(k.subject({ path: 'badstate.html' }));
  assert.equal(bad.status, 1);
  assert.match(bad.out, /the page answered the picture with something else/);
  assert.equal(bad.line, undefined);
  assert.deepEqual(k.files(bad.id), []);
});

test('C5y two captures at once', async () => {
  const k = shotKit();
  const ids = [await k.note(k.subject()), await k.note(k.subject())];
  const hooks = [seenFile(), seenFile()];
  const rs = await Promise.all(ids.map((id, i) => k.ready(id, { DEVTEAM_TEST_SHOT_SEEN: hooks[i] })));
  for (const r of rs) assert.equal(r.status, 0, said(r));
  const of = (i, re) => k.seen(hooks[i]).map((l) => re.exec(l)?.[1]).filter(Boolean);
  for (const re of [/ profile=(.*)$/, /^continue (http:\/\/127\.0\.0\.1:\d+)/]) assert.equal(of(0, re).filter((x) => of(1, re).includes(x)).length, 0, String(re));
  for (const r of rs) { assert.deepEqual(k.files(r.id), [`${r.line.shot.stamp}-light.png`]); assert.equal(r.line.shot.sum.light, sha256(lit(k, r))); }
});
