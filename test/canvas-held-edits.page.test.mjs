// kit-1848: the canvas page (/view/canvas/<slug>) while the doc route says a canvas's newest edits are held elsewhere
// (canvas@1 §8: 503 `held` or `kept`): why, in plain words, and the canvas by itself once the route serves it. In
// headless Chrome on the canvas fake, which never answers either, so the test answers the doc request itself. Last, a
// real dashboard: its viewer opens such a canvas at that page. The routes are in test/canvas-held-edits.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { board } from './lib/canvas-saving-fixture.mjs';
import { serve } from './lib/canvas-cursors-fixture.mjs';
import { canvasHarness, fixture } from './lib/kit-1207-canvas-editor.mjs';

const { open, state, noExceptions, within } = canvasHarness(serve);
const MINIMAL = fixture('doc-minimal.json');
const isDoc = (u) => u.includes('/api/canvas/doc');
const msg = (p) => p.ev("(() => { const m = document.getElementById('msg'); return m && !m.hidden && getComputedStyle(m).display !== 'none' ? m.textContent : null; })()");
const WORDS = {
  held: "Another dashboard has this canvas open, so its newest edits can't be shown here yet. It will show here once they can.",
  kept: "This canvas has newer edits that can't be read yet, so an older copy isn't shown. It will show here once they can.",
};

for (const why of ['held', 'kept']) {
  test(`canvas held edits: the page says why it can't show the canvas (${why}), and shows it once it can`, { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
    // the answers to the page's asks, in turn: refused, then the dashboard restarting, seen through the gateway (its
    // 502, or a 504) and without it (no answer), then the fake's own
    const turns = [{ status: 503, body: { why } }, { status: why === 'held' ? 502 : 504, body: 'Nothing answers on instance 4321.' }, { fail: true }];
    let asks = 0;
    const { p, rec } = await open(t, { canvases: { minimal: MINIMAL }, answer: (u) => { if (!isDoc(u)) return null; asks += 1; return turns[asks - 1] ?? null; } });
    assert.equal(await state(p), 'error');
    assert.equal(await msg(p), WORDS[why], 'says why');
    assert.equal(await p.ev("[...document.querySelectorAll('#pages a')].length"), 0, 'and shows no canvas');
    await within(async () => asks >= 3, 'the third ask', async () => `${asks} asks`, 40000);
    assert.equal(await msg(p), WORDS[why], 'still says why while the dashboard is away');
    await within(async () => (await state(p)) === 'ready', 'the canvas shown', async () => `${asks} asks, ${await state(p)}, ${await msg(p)}`, 40000);
    assert.equal(asks, 4, 'at the first ask that is answered');
    assert.equal(await msg(p), 'This page is empty.', 'the words are gone');
    assert.deepEqual(await p.ev("[...document.querySelectorAll('#pages a[data-page]')].map((a) => a.textContent)"), ['Page 1']);
    noExceptions(rec);
  });
}

test('canvas held edits: any other answer is what it was, and ends a wait', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 200000 }, async (t) => {
  const held = { status: 503, body: { why: 'held' } };
  for (const [what, turns, words] of [
    ['a 503 with another why', [{ status: 503, body: { why: 'no-session' } }], "This canvas couldn't be loaded. (503)"],
    ['a 503 that is not JSON', [{ status: 503, body: 'busy' }], "This canvas couldn't be loaded. (503)"],
    ['a 502 at first', [{ status: 502, body: 'Nothing answers on instance 4321.' }], "This canvas couldn't be loaded. (502)"],
    ['no answer at first', [{ fail: true }], "This canvas couldn't be loaded."],
    ['a wait, then a 404', [held, { status: 404, body: '' }], "This canvas isn't open for editing."],
    ['a wait, then a bare 503', [held, { status: 503, body: '' }], "This canvas couldn't be loaded. (503)"],
  ]) {
    let asks = 0;
    const { p, rec } = await open(t, { canvases: { minimal: MINIMAL }, answer: (u) => { if (!isDoc(u)) return null; asks += 1; return turns[asks - 1] ?? null; } });
    await within(async () => (await msg(p)) === words, `${what}: its words`, async () => `${asks} asks, ${await msg(p)}`);
    assert.equal(await state(p), 'error', what);
    await new Promise((r) => { setTimeout(r, 6500); }); // past the 5 s after which a held canvas is asked for again
    assert.deepEqual([asks, await msg(p)], [turns.length, words], `${what}: not asked again`);
    noExceptions(rec);
  }
});

test('canvas held edits: the viewer opens a canvas whose newest edits are held elsewhere at its own page, which says why', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 200000 }, async (t) => {
  const B = await board('canvas-held-edits-page');
  await B.make('viewed');
  const kept = `${B.run('viewed')}.held`;
  const lock = `${B.run('viewed')}.lock`;
  const chrome = await openChrome();
  t.after(() => chrome.close());
  const p = await chrome.newPage();
  fs.mkdirSync(path.dirname(kept), { recursive: true });
  for (const [why, file, held] of [['kept', kept, '{'], ['held', lock, JSON.stringify({ pid: process.pid, id: 'f00df00df00df00d' })]]) {
    fs.writeFileSync(file, held);
    await p.send('Page.navigate', { url: `${B.url}/view/artifact/viewed?at=chore-canvas-viewed` });
    const seen = async () => p.ev("location.pathname.startsWith('/view/canvas/') && document.body.dataset.state === 'error' ? `${location.pathname}${location.search} ${document.getElementById('msg').textContent}` : ''").catch(() => '');
    await within(async () => (await seen()) !== '', `${why}: the canvas page, saying something`, async () => p.ev('location.href').catch((e) => e.message), 60000);
    assert.equal(await seen(), `/view/canvas/viewed ${WORDS[why]}`, `${why}: its own page, not main's copy`);
    fs.rmSync(file);
    await within(async () => (await p.ev('document.body.dataset.state').catch(() => '')) === 'ready', `${why}: the canvas shown once it can be`, async () => '', 60000);
  }
  // a bare 503, a worktree off its branch: main's page, as before
  B.g(['checkout', '-q', '--detach'], B.wt('viewed'));
  await p.send('Page.navigate', { url: 'about:blank' });
  await p.send('Page.navigate', { url: `${B.url}/view/artifact/viewed?at=chore-canvas-viewed` });
  await within(async () => (await p.ev("location.pathname + location.search").catch(() => '')) === '/view/canvas/viewed?at=main', "a bare 503: main's page", async () => p.ev('location.href').catch((e) => e.message), 60000);
});
