// The kit's own picture of an artifact note's spot (kit-147), the page's side: the spot, the ring and the
// clip, what the page may reach and what its answer is trusted with. The rest is in
// artifact-note-shots.test.mjs. Real Chrome; this file never skips, and fails its first test without one.
// Run: node --test test/artifact-note-shots-page.test.mjs
// kit-1206: split from test/artifact-note-shots-page.test.mjs (C3 (first 12), C3 (last 12))
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import './lib/chrome.mjs';
import { MIDDLE, NINE, each, near, ringAt, said, shotKit } from './fixtures/artifact-shots/kit.mjs';


test('C3 the width the owner had, and the clip (part 1 of 2: C3 (first 12))', async () => {
  const k = shotKit();
  await each([
    ['C3a', { path: 'width.html' }, NINE, (r) => { assert.match(r.out, /text "Narrow"/); assert.equal(r.line.shot.w, 900); }],
    ['C3b', { path: 'width.html' }, undefined, (r) => { assert.match(r.out, /text "Wide"/); assert.equal(r.line.shot.w, 1400); }],
    ['C3c', { path: 'liar.html' }, NINE, (r) => assert.equal(r.line.shot.w, 777)],
    ['C3d 400x300', { path: 'mid.html' }, undefined, (r, p) => assert.deepEqual([p.w, p.h], [464, 364])],
    ['C3d tall', { path: 'tall.html' }, NINE, (r, p) => assert.equal(p.h, 700)],
    ['C3d wide', { path: 'wide.html' }, NINE, (r, p) => assert.equal(p.w, 900)],
    ['C3e', { path: 'below.html' }, undefined, (r, p) => assert.ok(ringAt(p, MIDDLE))],
    ['C3f', { path: 'liar3000.html' }, NINE, (r, p) => { assert.ok(p.w <= 900); assert.equal(r.line.shot.w, 3000); }],
    ['C3g', { path: 'corner.html', anchor: { selector: '#logo', tag: 'div', text: 'Logo', rect: { x: 12, y: 12, w: 40, h: 20 } } }, NINE, (r, p) => { assert.deepEqual([p.w, p.h], [320, 200]); assert.ok(ringAt(p, { x: 12, y: 12, w: 40, h: 20 })); }],
    ['a modal dialog', { path: 'dialog.html' }, undefined, (r, p) => assert.ok(ringAt(p, MIDDLE))],
    ['a transform on html', { path: 'transform.html' }, undefined, (r, p) => assert.ok(ringAt(p, MIDDLE))],
    ['a zoom on html', { path: 'zoom.html' }, undefined, (r, p) => assert.ok(ringAt(p, MIDDLE))],
    ['a smooth scroll', { path: 'smooth.html' }, undefined, (r, p) => assert.ok(ringAt(p, MIDDLE))],
    ...[0, 20, 60].map((ms) => [`a page that moves ${ms} ms after its load`, { path: 'stub.html' }, { w: 1400, h: 860, hash: `#${ms}` }, (r, p) => { assert.equal(r.line.shot.anchor, 'found'); assert.equal(r.line.shot.dark, false); assert.ok(ringAt(p, MIDDLE)); }]),
    ['a page that moves between its light and its dark picture', { path: 'moves-dark.html' }, { w: 1400, h: 860 }, (r, p) => { assert.equal(r.line.shot.anchor, 'found'); assert.equal(r.line.shot.dark, false); assert.ok(ringAt(p, MIDDLE)); }],
    ...[['a page that changes its hash all the time', 'hashes.html'], ['a page that writes its document anew between its two pictures', 'reopens.html']].map(([what, file]) => [what, { path: file }, { w: 1400, h: 860 }, (r, p) => { assert.equal(r.line.shot.anchor, 'found'); assert.equal(r.line.shot.dark, false); assert.ok(ringAt(p, MIDDLE)); }]),
    ['a page with a default button and no dark styles', { path: 'plain.html' }, undefined, (r) => assert.equal(r.line.shot.dark, false)],
    ['C3h', { point: { x: 40, y: 20 }, path: 'scrolled.html', anchor: undefined }, undefined, (r, p) => { assert.ok(near(p.px(40, 20), [255, 0, 0]), String(p.px(40, 20))); assert.ok(near(p.px(40, 80), [0, 0, 255])); }],
    ['C3x a query string in path', { path: 'found.html?x=1' }, undefined, (r) => assert.equal(r.line.shot.anchor, 'found')],
    ['C5x a page whose script throws', { path: 'throws.html' }, undefined, (r) => assert.equal(r.line.shot.anchor, 'found')],
    ['C8d a page that alerts', { path: 'alert.html' }, undefined, (r) => assert.equal(r.line.shot.anchor, 'found')],
  ].slice(0, 12), async ([what, o, frame, check]) => {
    const r = await k.readyOn(k.subject(o), { frame });
    assert.equal(r.status, 0, `${what}: ${said(r)}`);
    try { check(r, k.light(r)); } catch (e) { e.message = `${what}: ${e.message}`; throw e; }
  });
});

test('C3 the width the owner had, and the clip (part 2 of 2: C3 (last 12))', async () => {
  const k = shotKit();
  await each([
    ['C3a', { path: 'width.html' }, NINE, (r) => { assert.match(r.out, /text "Narrow"/); assert.equal(r.line.shot.w, 900); }],
    ['C3b', { path: 'width.html' }, undefined, (r) => { assert.match(r.out, /text "Wide"/); assert.equal(r.line.shot.w, 1400); }],
    ['C3c', { path: 'liar.html' }, NINE, (r) => assert.equal(r.line.shot.w, 777)],
    ['C3d 400x300', { path: 'mid.html' }, undefined, (r, p) => assert.deepEqual([p.w, p.h], [464, 364])],
    ['C3d tall', { path: 'tall.html' }, NINE, (r, p) => assert.equal(p.h, 700)],
    ['C3d wide', { path: 'wide.html' }, NINE, (r, p) => assert.equal(p.w, 900)],
    ['C3e', { path: 'below.html' }, undefined, (r, p) => assert.ok(ringAt(p, MIDDLE))],
    ['C3f', { path: 'liar3000.html' }, NINE, (r, p) => { assert.ok(p.w <= 900); assert.equal(r.line.shot.w, 3000); }],
    ['C3g', { path: 'corner.html', anchor: { selector: '#logo', tag: 'div', text: 'Logo', rect: { x: 12, y: 12, w: 40, h: 20 } } }, NINE, (r, p) => { assert.deepEqual([p.w, p.h], [320, 200]); assert.ok(ringAt(p, { x: 12, y: 12, w: 40, h: 20 })); }],
    ['a modal dialog', { path: 'dialog.html' }, undefined, (r, p) => assert.ok(ringAt(p, MIDDLE))],
    ['a transform on html', { path: 'transform.html' }, undefined, (r, p) => assert.ok(ringAt(p, MIDDLE))],
    ['a zoom on html', { path: 'zoom.html' }, undefined, (r, p) => assert.ok(ringAt(p, MIDDLE))],
    ['a smooth scroll', { path: 'smooth.html' }, undefined, (r, p) => assert.ok(ringAt(p, MIDDLE))],
    ...[0, 20, 60].map((ms) => [`a page that moves ${ms} ms after its load`, { path: 'stub.html' }, { w: 1400, h: 860, hash: `#${ms}` }, (r, p) => { assert.equal(r.line.shot.anchor, 'found'); assert.equal(r.line.shot.dark, false); assert.ok(ringAt(p, MIDDLE)); }]),
    ['a page that moves between its light and its dark picture', { path: 'moves-dark.html' }, { w: 1400, h: 860 }, (r, p) => { assert.equal(r.line.shot.anchor, 'found'); assert.equal(r.line.shot.dark, false); assert.ok(ringAt(p, MIDDLE)); }],
    ...[['a page that changes its hash all the time', 'hashes.html'], ['a page that writes its document anew between its two pictures', 'reopens.html']].map(([what, file]) => [what, { path: file }, { w: 1400, h: 860 }, (r, p) => { assert.equal(r.line.shot.anchor, 'found'); assert.equal(r.line.shot.dark, false); assert.ok(ringAt(p, MIDDLE)); }]),
    ['a page with a default button and no dark styles', { path: 'plain.html' }, undefined, (r) => assert.equal(r.line.shot.dark, false)],
    ['C3h', { point: { x: 40, y: 20 }, path: 'scrolled.html', anchor: undefined }, undefined, (r, p) => { assert.ok(near(p.px(40, 20), [255, 0, 0]), String(p.px(40, 20))); assert.ok(near(p.px(40, 80), [0, 0, 255])); }],
    ['C3x a query string in path', { path: 'found.html?x=1' }, undefined, (r) => assert.equal(r.line.shot.anchor, 'found')],
    ['C5x a page whose script throws', { path: 'throws.html' }, undefined, (r) => assert.equal(r.line.shot.anchor, 'found')],
    ['C8d a page that alerts', { path: 'alert.html' }, undefined, (r) => assert.equal(r.line.shot.anchor, 'found')],
  ].slice(12), async ([what, o, frame, check]) => {
    const r = await k.readyOn(k.subject(o), { frame });
    assert.equal(r.status, 0, `${what}: ${said(r)}`);
    try { check(r, k.light(r)); } catch (e) { e.message = `${what}: ${e.message}`; throw e; }
  });
});
