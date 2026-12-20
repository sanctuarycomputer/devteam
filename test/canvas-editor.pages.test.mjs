// The canvas editor page (kit-661, docs/devteam/dashboard/canvas.html): a canvas drawn from
// GET /api/canvas/doc, in headless Chrome. The kit-651 fake (test/lib/canvas-fake.mjs) serves the
// document, its images and, through its `serve` option, the page itself at /view/canvas/<slug>.
// Every test watches the page's requests on a second DevTools connection of its own (the recorder):
// a same-origin request goes on, any other is failed, and a test may answer one itself.
// This file: the 50000 element cap (C1.14), pages, layers, selection and properties (C1.8, C1.10), split from
// canvas-editor.test.mjs by way of canvas-editor.draw.test.mjs (kit-1207), the code the files share in
// test/lib/kit-1207-canvas-editor.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canDrive } from './lib/chrome.mjs';
import { until } from './lib/kit.mjs';
import { IMG_FILE, IMG, EVERY, canvasHarness, EVERY_IMAGES, css, count, rows, field, selectedRows, outlined, screenRect, overlap } from './lib/kit-1207-canvas-editor.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE_FILE = path.join(here, '..', 'docs', 'devteam', 'apps', 'dashboard', 'view', 'canvas', 'index.html');
const APP = path.join(here, '..', 'docs', 'devteam', 'apps', 'dashboard');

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

const { open, text, shown, state, within, frames, noExceptions } = canvasHarness(serve);

// 20 components, each holding 3 instances of the next (the last a rect), and one instance of the
// first on the page: 3^19 elements if nothing stopped it.
function fanDoc() {
  const nodes = {};
  const comps = [];
  for (let k = 0; k < 20; k++) {
    comps.push(`c${k}`);
    const kids = k < 19 ? [0, 1, 2].map((j) => `i${k + 1}-${j}`) : ['leaf'];
    nodes[`c${k}`] = { type: 'component', parent: 'p-comps', name: `C${k}`, x: 0, y: k * 100, layout: { mode: 'row', gap: 1 }, children: kids };
    if (k < 19) for (const id of kids) nodes[id] = { type: 'instance', parent: `c${k}`, name: `I${k + 1}`, component: `c${k + 1}` };
  }
  nodes.leaf = { type: 'rect', parent: 'c19', name: 'Leaf', size: { w: 1, h: 1 }, fill: '#ff0000' };
  nodes.i0 = { type: 'instance', parent: 'p-main', name: 'I0', component: 'c0' };
  return { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p-main', name: 'Main', children: ['i0'] }, { id: 'p-comps', name: 'Components', children: comps }], nodes };
}
const CAP_NOTE = "Some components weren't drawn: this page holds too many.";
const capNote = (p) => p.ev(`(() => { const e = [...document.querySelectorAll('#stage *')].find((x) => !x.closest('#surface') && x.textContent === ${JSON.stringify(CAP_NOTE)}); if (!e) return null; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { shown: r.width > 0 && r.height > 0 && cs.visibility === 'visible', maxWidth: cs.maxWidth, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width }; })()`);

// The plan's 120000 ms: the cap bounds the draw at about 50000 elements, and the whole test (the
// 390 px resize and the subtest included) took about 3 s on the box (kit-661 Task 6 run). A page
// without the cap never reaches ready and fails on that timeout.
test('C1.14 a page draws at most 50000 elements and says so', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const { p, rec, size } = await open(t, { canvases: { fan: fanDoc() } });
  assert.equal(await state(p), 'ready');
  const n = await count(p, '#surface *');
  assert.ok(n <= 50000, `at most 50000 elements drawn: ${n}`);
  assert.ok(n > 1000, `the page draws up to the cap: ${n}`);
  assert.ok(await count(p, '#surface .placeholder') >= 1, 'at least one placeholder');
  assert.equal(await count(p, '#surface [data-id="i0"]'), 1);
  const check = async (what) => {
    const note = await capNote(p);
    assert.ok(note && note.shown, `${what}: the note shown`);
    assert.ok(/^(min\()?560px\b/.test(note.maxWidth), `${what}: the note capped at the measure (${note.maxWidth})`);
    const stage = await screenRect(p, '#stage');
    assert.ok(note.l >= stage.l && note.r <= stage.r && note.t >= stage.t && note.b <= stage.b, `${what}: the note ${JSON.stringify(note)} on the stage ${JSON.stringify(stage)}`);
    for (const sel of ['.zoom', '#pageSel', '#narrowNote']) {
      if (!(await shown(p, sel))) continue;
      assert.ok(!overlap(note, await screenRect(p, sel)), `${what}: the note clear of ${sel}`);
    }
  };
  await check('at 1440');
  await size(390, 844);
  await until(() => p.ev('innerWidth === 390'), 'the window at 390');
  assert.equal(await shown(p, '#narrowNote'), true);
  await check('at 390');
  noExceptions(rec);

  await t.test('no note on a page under the cap', async (st) => {
    const o = await open(st, { canvases: { every: EVERY }, images: EVERY_IMAGES('every') });
    assert.equal(await state(o.p), 'ready');
    const note = await capNote(o.p);
    assert.ok(note === null || !note.shown, 'the note is not shown on doc-every-type.json');
    assert.equal(await count(o.p, '#surface .placeholder'), 0);
    noExceptions(o.rec);
  });
});

// ---- pages, layers, selection and properties (C1.8, C1.10, and the review focus's fast switch) ----

const noSelection = async (p, what) => {
  assert.deepEqual(await selectedRows(p), [], `${what}: no row selected`);
  assert.deepEqual(await outlined(p), [], `${what}: nothing outlined`);
  assert.equal(await text(p, '#props .note'), 'Select a layer to see what it is.', `${what}: the empty note`);
  assert.equal(await count(p, '#props [data-field]'), 0, `${what}: no fields`);
};

test('layers and selection', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const { p, rec } = await open(t, { canvases: { every: EVERY }, images: EVERY_IMAGES('every') });
  assert.equal(await state(p), 'ready');
  await noSelection(p, 'at load');

  // the Checkout tree, nested by children order; an instance's inner nodes aren't listed
  const r = await rows(p);
  const want = [['card', 0], ['title', 1], ['rule', 1], ['dot', 1], ['icon', 1], ['photo', 1], ['actions', 1], ['buy', 2], ['loose', 0], ['badge', 1], ['tiles', 0]];
  assert.deepEqual(r.map((x) => [x.id, x.level - 1]), want, 'rows in order, by depth');
  const pad = new Map(r.map((x) => [x.level, x.pad]));
  for (const x of r) assert.equal(x.pad, pad.get(x.level), `${x.id}: the padding of its depth`);
  assert.ok(pad.get(1) < pad.get(2) && pad.get(2) < pad.get(3), `indent grows with depth: ${[...pad].join(' ')}`);
  for (const x of r) {
    assert.equal(x.name, EVERY.nodes[x.id].name, `${x.id}'s row shows its name`);
    assert.ok(x.mark.trim().length > 0, `${x.id}'s row has a type mark`);
  }
  assert.equal(await count(p, '[data-node="button-bg"], [data-node="button-label"]'), 0, "buy's inner nodes have no rows");
  assert.equal(await count(p, '#layers [data-id]'), 0, 'rows carry data-node, never data-id');

  // a row selects its node: the row, the outline, the panel
  await p.click('#layers .layer[data-node="title"]');
  assert.deepEqual(await selectedRows(p), ['title']);
  assert.deepEqual(await outlined(p), ['title'], 'the drawn title is outlined');
  assert.equal(await css(p, '#surface [data-id="title"]', 'outline-style'), 'solid');
  assert.equal(await field(p, 'name'), 'Title');
  assert.equal(await field(p, 'type'), 'text');
  assert.equal(await count(p, '#props [data-field="component"]'), 0, 'no component field on a text');

  await p.click('#layers .layer[data-node="buy"]');
  assert.deepEqual(await selectedRows(p), ['buy']);
  assert.deepEqual(await outlined(p), ['buy']);
  assert.equal(await field(p, 'name'), 'Buy');
  assert.equal(await field(p, 'type'), 'instance');
  assert.equal(await field(p, 'component'), 'Button');
  assert.equal(await field(p, 'variant'), 'primary');

  // a drawn node selects itself; inside an instance, the instance
  await p.click('#surface [data-id="dot"]');
  assert.deepEqual(await selectedRows(p), ['dot']);
  assert.deepEqual(await outlined(p), ['dot']);
  assert.equal(await field(p, 'name'), 'Dot');
  assert.equal(await field(p, 'type'), 'ellipse');
  await p.click('#surface [data-of="buy"][data-src="button-label"]');
  assert.deepEqual(await selectedRows(p), ['buy']);
  assert.deepEqual(await outlined(p), ['buy']);

  // a click on empty stage clears it
  const empty = await p.ev("(() => { const r = document.getElementById('stage').getBoundingClientRect(); return { x: r.right - 60, y: r.bottom - 60 }; })()");
  assert.equal(await p.ev(`document.elementFromPoint(${empty.x}, ${empty.y})?.id`), 'stage', 'the point is empty stage');
  await p.clickAt(empty.x, empty.y);
  await noSelection(p, 'after a click on empty stage');

  // Escape after a new selection clears it too
  await p.click('#layers .layer[data-node="loose"]');
  assert.deepEqual(await selectedRows(p), ['loose']);
  assert.equal(await field(p, 'type'), 'frame');
  await p.key('Escape');
  await noSelection(p, 'after Escape');
  noExceptions(rec);

  await t.test('a node with no name shows its type in its row', async (st) => {
    const doc = structuredClone(EVERY);
    doc.nodes.dot.name = '';
    const o = await open(st, { canvases: { unnamed: doc }, images: EVERY_IMAGES('unnamed') });
    assert.equal(await state(o.p), 'ready');
    assert.equal(await text(o.p, '#layers .layer[data-node="dot"] .nm'), 'ellipse');
    assert.equal(await text(o.p, '#layers .layer[data-node="rule"] .nm'), 'Rule', 'a named node keeps its name');
    noExceptions(o.rec);
  });
});

test('pages', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const { p, rec, load } = await open(t, { canvases: { every: EVERY }, images: EVERY_IMAGES('every'), path: '/view/canvas/every#page=p-parts' });
  const current = () => p.ev("[...document.querySelectorAll('#pages a[aria-current=\"page\"]')].map((a) => a.textContent)");
  const onParts = async (what) => {
    assert.equal(await state(p), 'ready', what);
    assert.deepEqual(await current(), ['Parts'], `${what}: Parts is current`);
    assert.equal(await count(p, '#surface [data-id="button"]'), 1, `${what}: button drawn`);
    assert.equal(await count(p, '#surface [data-id="card"]'), 0, `${what}: Checkout not drawn`);
    assert.equal(await p.ev("document.getElementById('pageSel').value"), 'p-parts', `${what}: the page select follows`);
    assert.deepEqual(await p.ev("[...document.querySelectorAll('#layers .layer[data-node]')].map((r) => r.dataset.node)"), ['button', 'button-bg', 'button-label'], `${what}: Parts' layers`);
  };
  await onParts('loaded on #page=p-parts');

  // C1.10 a reload stays on the page in the address
  await p.ev('window.beforeReload = true');
  await p.send('Page.reload', {});
  await until(() => p.ev("!window.beforeReload && document.body && document.body.dataset.state === 'ready'").catch(() => false), 'reloaded and ready');
  assert.equal(await p.ev('location.hash'), '#page=p-parts');
  await onParts('after a reload');

  // an unknown page id shows the first page
  await load('/view/canvas/every#page=nope');
  assert.equal(await state(p), 'ready');
  assert.deepEqual(await current(), ['Checkout']);
  assert.equal(await count(p, '#surface [data-id="card"]'), 1);
  assert.equal(await p.ev("document.getElementById('pageSel').value"), 'p-main');

  // the page select: one option per page, by name in order; a change shows that page and sets the hash
  assert.deepEqual(await p.ev("[...document.querySelectorAll('#pageSel option')].map((o) => [o.value, o.textContent])"), EVERY.pages.map((x) => [x.id, x.name]));
  await p.ev("(() => { const s = document.getElementById('pageSel'); s.value = 'p-parts'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await until(() => p.ev("location.hash === '#page=p-parts' && document.body.dataset.state === 'ready' && !!document.querySelector('#surface [data-id=\"button\"]')"), 'Parts by the page select');
  await onParts('after the page select');

  // a selection doesn't outlive its page
  await p.ev("location.hash = '#page=p-main'");
  await until(() => p.ev("document.body.dataset.state === 'ready' && !!document.querySelector('#surface [data-id=\"card\"]')"), 'Checkout again');
  await p.click('#layers .layer[data-node="title"]');
  assert.equal(await field(p, 'name'), 'Title');
  await p.click('#pages a[data-page="p-parts"]');
  await until(() => p.ev("document.body.dataset.state === 'ready' && !!document.querySelector('#surface [data-id=\"button\"]')"), 'Parts by the Pages list');
  assert.equal(await p.ev('location.hash'), '#page=p-parts');
  await noSelection(p, 'after a page switch');

  // the review focus: switching twice fast while Checkout's image is still loading
  // (the recorder holds every image request until the switches are done, so the image is certainly
  // still loading while the page moves on)
  await rec.send('Network.enable');
  await rec.send('Network.setCacheDisabled', { cacheDisabled: true });
  rec.hold = (u) => u.includes('/api/canvas/image/');
  await p.ev(`(async () => {
    const go = (id) => new Promise((r) => { addEventListener('hashchange', r, { once: true }); location.hash = '#page=' + id; });
    await go('p-main');
    await go('p-parts');
    await go('p-main');
    await go('p-parts');
    await go('p-main');
  })()`);
  await until(() => rec.held.length > 0, 'an image request held');
  assert.equal(await state(p), 'loading', 'still loading while the image is held');
  assert.deepEqual(await current(), ['Checkout']);
  assert.equal(await p.ev("document.querySelector('#surface img').complete"), false, 'the image not loaded yet');
  rec.hold = null;
  rec.release();
  await until(() => p.ev("document.body.dataset.state === 'ready'"), 'ready after the fast switches');
  assert.deepEqual(await current(), ['Checkout']);
  assert.equal(await count(p, '#surface [data-id="card"]'), 1);
  assert.equal(await count(p, '#surface [data-id="button"]'), 0);
  assert.equal(await count(p, '#surface img'), 1);
  assert.equal(await p.ev("(() => { const i = document.querySelector('#surface img'); return i.complete && i.naturalWidth > 0; })()"), true, 'the image loaded');
  assert.equal(await p.ev("document.getElementById('pageSel').value"), 'p-main');
  noExceptions(rec);

  await t.test("a fast switch: an older drawing's image loading first doesn't mark the page ready", async (st) => {
    // Parts holds an image of its own file, so its request is told apart from Checkout's (the browser
    // shares one request among drawings of the same URL, cache disabled or not)
    const IMG_B = '0b0b0b0b0b0b0b0b.png';
    const doc = structuredClone(EVERY);
    doc.nodes.pimg = { type: 'image', parent: 'p-parts', name: 'Parts photo', x: 0, y: 300, size: { w: 40, h: 40 }, src: `images/${IMG_B}` };
    doc.pages[1].children.push('pimg');
    const o = await open(st, { canvases: { fast: doc }, images: { fast: { [IMG_FILE]: IMG, [IMG_B]: IMG } } });
    assert.equal(await state(o.p), 'ready');
    const urlA = `${o.origin}/api/canvas/image/fast/${IMG_FILE}`;
    const urlB = `${o.origin}/api/canvas/image/fast/${IMG_B}`;
    await o.rec.send('Network.enable');
    await o.rec.send('Network.setCacheDisabled', { cacheDisabled: true });
    o.rec.hold = (u) => u.includes('/api/canvas/image/');
    const heldFor = (u) => o.rec.held.filter((id) => o.rec.heldUrl.get(id) === u);
    const doneFor = (u) => o.p.ev(`performance.getEntriesByType('resource').filter((e) => e.name === ${JSON.stringify(u)}).length`);
    const doneB0 = await doneFor(urlB);
    await o.p.ev(`(async () => {
      const go = (id) => new Promise((r) => { addEventListener('hashchange', r, { once: true }); location.hash = '#page=' + id; });
      await go('p-parts');
      await go('p-main');
      await go('p-parts');
      await go('p-main');
    })()`);
    await within(() => heldFor(urlA).length > 0 && heldFor(urlB).length > 0, "both pages' image requests held", async () => [...o.rec.heldUrl.values()].join(' '));
    assert.equal(await state(o.p), 'loading');
    assert.deepEqual(await o.p.ev("[...document.querySelectorAll('#pages a[aria-current=\"page\"]')].map((a) => a.textContent)"), ['Checkout']);
    o.rec.hold = null;
    // the detached Parts drawings' image first: it loads, and the page stays loading
    const idsB = heldFor(urlB);
    o.rec.held = o.rec.held.filter((id) => !idsB.includes(id));
    for (const requestId of idsB) await o.rec.send('Fetch.continueRequest', { requestId });
    await within(async () => (await doneFor(urlB)) > doneB0, "Parts' image loaded", async () => `state ${await state(o.p)}`);
    await frames(o.p);
    assert.equal(await state(o.p), 'loading', "still loading once only the detached drawing's image has loaded");
    assert.equal(await o.p.ev("document.querySelector('#surface img').complete"), false, "Checkout's image not loaded yet");
    // then the live page's image: ready
    o.rec.release();
    await within(() => o.p.ev("document.body.dataset.state === 'ready'"), 'ready once the live image loaded', async () => `state ${await state(o.p)}`);
    assert.equal(await count(o.p, '#surface [data-id="card"]'), 1);
    assert.equal(await count(o.p, '#surface [data-id="pimg"]'), 0);
    assert.equal(await o.p.ev("(() => { const i = document.querySelector('#surface img'); return i.complete && i.naturalWidth > 0; })()"), true, 'the live image loaded');
    noExceptions(o.rec);
  });
});
