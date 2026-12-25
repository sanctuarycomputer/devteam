// The canvas editor page (kit-661, docs/devteam/dashboard/canvas.html): a canvas drawn from
// GET /api/canvas/doc, in headless Chrome. The kit-651 fake (test/lib/canvas-fake.mjs) serves the
// document, its images and, through its `serve` option, the page itself at /view/canvas/<slug>.
// Every test watches the page's requests on a second DevTools connection of its own (the recorder):
// a same-origin request goes on, any other is failed, and a test may answer one itself.
// This file: loading, the repo chip and the loading states. The drawing tests are in canvas-editor.draw.test.mjs,
// the 50000 element cap, pages and layers in canvas-editor.pages.test.mjs, zoom and pan, width rules, C2, touch
// and the refit in canvas-editor.view.test.mjs
// (kit-1207), the code they share in test/lib/kit-1207-canvas-editor.mjs; each keeps its own serve and PAGE_FILE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canDrive } from './lib/chrome.mjs';
import { fixture, IMG_FILE, IMG, EVERY, canvasHarness } from './lib/kit-1207-canvas-editor.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE_FILE = path.join(here, '..', 'docs', 'devteam', 'apps', 'dashboard', 'view', 'canvas', 'index.html');
const APP = path.join(here, '..', 'docs', 'devteam', 'apps', 'dashboard');
const MINIMAL = fixture('doc-minimal.json');

// The page, read once (on the first request for it): a missing file is a 404, as an unknown path is.
let pageHtml = null;
function serve(req, res) {
  const raw = req.url.split('?')[0];
  if (req.method === 'GET' && raw.startsWith('/view/canvas/')) {
    if (pageHtml === null) { try { pageHtml = cliRead(fs.readFileSync, fs, PAGE_FILE); } catch { pageHtml = null; } }
    if (pageHtml !== null) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': pageHtml.length });
      res.end(pageHtml);
      return;
    }
  }
  // the export's own files (/_next/* and the rest), GET or HEAD, of a known type; never anything outside
  // the build: the decoded path must resolve under it, hold no NUL, and be a regular file (not a link)
  const TYPES = { js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', html: 'text/html; charset=utf-8', json: 'application/json', txt: 'text/plain; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', woff2: 'font/woff2' };
  if (req.method === 'GET' || req.method === 'HEAD') {
    let p = null;
    try { p = decodeURIComponent(raw); } catch { p = null; }
    const type = p === null ? undefined : TYPES[path.extname(p).slice(1)];
    if (p !== null && !p.includes('\0') && type) {
      const file = path.resolve(APP, `.${p}`);
      let body = null;
      try {
        const real = fs.realpathSync(APP);
        if (file.startsWith(APP + path.sep) && fs.lstatSync(file).isFile() && fs.realpathSync(file).startsWith(real + path.sep)) body = cliRead(fs.readFileSync, fs, file);
      } catch { body = null; }
      if (body !== null) {
        res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length });
        res.end(req.method === 'HEAD' ? undefined : body);
        return;
      }
    }
  }
  res.writeHead(404, { 'Content-Length': 0 });
  res.end();
}

const { open, text, shown, state, noExceptions } = canvasHarness(serve);

test('loads the document and lists the pages', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const { p, origin, rec } = await open(t, { canvases: { every: EVERY }, images: { every: { [IMG_FILE]: IMG } } });
  assert.equal(await state(p), 'ready');
  assert.ok(rec.urls.has(`${origin}/api/canvas/doc?slug=every`), `the doc request, among ${[...rec.urls].join(' ')}`);
  assert.deepEqual(await p.ev("[...document.querySelectorAll('#pages a[data-page]')].map((a) => a.textContent)"), ['Checkout', 'Parts']);
  assert.deepEqual(await p.ev("[...document.querySelectorAll('#pages a[data-page]')].map((a) => a.dataset.page)"), EVERY.pages.map((x) => x.id));
  assert.equal(await p.ev("document.querySelector('#pages a[aria-current=\"page\"]')?.textContent"), 'Checkout');
  assert.equal(await text(p, '#title'), 'every');
  assert.equal(await shown(p, '#msg'), false, 'no stage message on a page with nodes');
  noExceptions(rec);
});

test('the repo chip, four ways', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const cases = [
    ['C3.1 public', { name: 'acme/site', public: true }, 'Saved to acme/site · public', true],
    ['C3.2 private', { name: 'acme/site', public: false }, 'Saved to acme/site · private', false],
    ['C3.3 not known', { name: 'acme/site', public: null }, 'Saved to acme/site · may be public', true],
    ['C3.4 no name', { name: null, public: null }, "Saved to this project's repo · may be public", true],
  ];
  for (const [name, repo, chip, amber] of cases) {
    await t.test(name, async (st) => {
      const { p, rec } = await open(st, { canvases: { minimal: MINIMAL }, repo });
      assert.equal(await state(p), 'ready');
      assert.equal(await text(p, '#repoChip'), chip);
      assert.equal(await p.ev("document.getElementById('repoChip').classList.contains('public')"), amber);
      assert.equal(await shown(p, '#repoChip'), true);
      assert.equal(await p.ev("document.getElementById('repoChip').title"), `Every edit is committed and pushed to ${repo.name ?? "this project's repo"}.`);
      noExceptions(rec);
    });
  }
});

test('loading states', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const isDoc = (u) => u.includes('/api/canvas/doc');
  const msg = (p) => p.ev("(() => { const m = document.getElementById('msg'); return m && !m.hidden && getComputedStyle(m).display !== 'none' ? m.textContent : null; })()");
  await t.test('C1.11 a path that is not a canvas address fetches nothing', async (st) => {
    const { p, rec } = await open(st, { canvases: { every: EVERY }, images: { every: { [IMG_FILE]: IMG } }, path: '/view/canvas/Bad_Slug' });
    assert.equal(await state(p), 'error');
    assert.equal(await msg(p), "This isn't a canvas address.");
    assert.deepEqual([...rec.urls].filter(isDoc), []);
    noExceptions(rec);
  });
  await t.test('C1.11 a slug the server does not have', async (st) => {
    const { p, origin, rec } = await open(st, { canvases: { every: EVERY }, images: { every: { [IMG_FILE]: IMG } }, path: '/view/canvas/nope' });
    assert.equal(await state(p), 'error');
    assert.equal(await msg(p), "This canvas isn't open for editing.");
    assert.ok(rec.urls.has(`${origin}/api/canvas/doc?slug=nope`));
    noExceptions(rec);
  });
  await t.test('C1.11 a 500', async (st) => {
    const { p, rec } = await open(st, { canvases: { every: EVERY }, images: { every: { [IMG_FILE]: IMG } }, answer: (u) => (isDoc(u) ? { status: 500, body: '{"why":"boom"}' } : null) });
    assert.equal(await state(p), 'error');
    assert.equal(await msg(p), "This canvas couldn't be loaded. (500)");
    noExceptions(rec);
  });
  await t.test('C1.11 a 200 that is not a doc-response', async (st) => {
    const { p, rec } = await open(st, { canvases: { every: EVERY }, images: { every: { [IMG_FILE]: IMG } }, answer: (u) => (isDoc(u) ? { status: 200, body: {} } : null) });
    assert.equal(await state(p), 'error');
    assert.equal(await msg(p), "This canvas couldn't be loaded. (200)");
    assert.deepEqual(await p.ev("[...document.querySelectorAll('#pages a')].length"), 0);
    noExceptions(rec);
  });
  await t.test('a doc request that fails on the network: no status', async (st) => {
    const { p, origin, rec } = await open(st, { canvases: { every: EVERY }, images: { every: { [IMG_FILE]: IMG } }, answer: (u) => (isDoc(u) ? { fail: true } : null) });
    assert.ok(rec.urls.has(`${origin}/api/canvas/doc?slug=every`));
    assert.equal(await state(p), 'error');
    assert.equal(await msg(p), "This canvas couldn't be loaded.");
    noExceptions(rec);
  });
  await t.test('C1.11 an empty page', async (st) => {
    const { p, rec } = await open(st, { canvases: { minimal: MINIMAL } });
    assert.equal(await state(p), 'ready');
    assert.equal(await msg(p), 'This page is empty.');
    assert.equal(await p.ev("!!document.getElementById('surface')"), true);
    assert.deepEqual(await p.ev("[...document.querySelectorAll('#pages a[data-page]')].map((a) => a.textContent)"), ['Page 1']);
    noExceptions(rec);
  });
});
