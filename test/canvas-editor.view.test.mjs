// The canvas editor page (kit-661, docs/devteam/dashboard/canvas.html): a canvas drawn from
// GET /api/canvas/doc, in headless Chrome. The kit-651 fake (test/lib/canvas-fake.mjs) serves the
// document, its images and, through its `serve` option, the page itself at /view/canvas/<slug>.
// Every test watches the page's requests on a second DevTools connection of its own (the recorder):
// a same-origin request goes on, any other is failed, and a test may answer one itself.
// This file: zoom and pan (C1.9), width rules (C4), nothing a document holds runs or loads (C2), touch at 390
// and the refit, split from canvas-editor.test.mjs (kit-1207), the code the files share in
// test/lib/kit-1207-canvas-editor.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { resolve } from './lib/canvas-fake.mjs';
import { canDrive } from './lib/chrome.mjs';
import { until } from './lib/kit.mjs';
import { fixture, IMG_FILE, IMG, EVERY, canvasHarness, EVERY_IMAGES, docAnswer, q, css, count, rect, near, CHECKOUT_IDS, field, selectedRows, outlined, screenRect, overlap } from './lib/kit-1207-canvas-editor.mjs';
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

// ---- zoom and pan (C1.9, and the review focus's zoom at its bounds) ----

// The zoom #surface's transform holds, and the page's content bounds on screen: the union of the
// top-level drawn nodes' rectangles plus 200 page px around, which scale with the zoom.
const zoomOf = (p) => p.ev("(() => { const t = getComputedStyle(document.getElementById('surface')).transform; return t === 'none' ? 1 : new DOMMatrixReadOnly(t).a; })()");
const contentBounds = (p) => p.ev(`(() => {
  const s = document.getElementById('surface');
  const t = getComputedStyle(s).transform;
  const z = t === 'none' ? 1 : new DOMMatrixReadOnly(t).a;
  const rs = [...s.children].filter((e) => e.dataset.id && e.getClientRects().length).map((e) => e.getBoundingClientRect());
  return { l: Math.min(...rs.map((r) => r.left)) - 200 * z, t: Math.min(...rs.map((r) => r.top)) - 200 * z, r: Math.max(...rs.map((r) => r.right)) + 200 * z, b: Math.max(...rs.map((r) => r.bottom)) + 200 * z };
})()`);
const mouse = (p, type, x, y, extra = {}) => p.send('Input.dispatchMouseEvent', { type, x, y, ...extra });
// A key by its key, code and virtual key code (the helper's key() names '+' 'Key+'), typed text and all.
const press = async (p, key, code, vk, modifiers = 0) => {
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, modifiers, text: key });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers });
};
const plusKey = (p) => press(p, '+', 'Equal', 187, 8);
const minusKey = (p) => press(p, '-', 'Minus', 189);
const zeroKey = (p) => press(p, '0', 'Digit0', 48);
const shiftOne = async (p) => {
  await p.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: '!', code: 'Digit1', windowsVirtualKeyCode: 49, modifiers: 8 });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: '!', code: 'Digit1', windowsVirtualKeyCode: 49, modifiers: 8 });
};
const centre = (r) => ({ x: (r.l + r.r) / 2, y: (r.t + r.b) / 2 });
// A press at `from`, two moves to `from` + (dx, dy) with the button held, and a release there.
async function drag(p, from, dx, dy, button, buttons) {
  await mouse(p, 'mouseMoved', from.x, from.y);
  await mouse(p, 'mousePressed', from.x, from.y, { button, buttons, clickCount: 1 });
  await mouse(p, 'mouseMoved', from.x + dx / 2, from.y + dy / 2, { button, buttons });
  await mouse(p, 'mouseMoved', from.x + dx, from.y + dy, { button, buttons });
  await mouse(p, 'mouseReleased', from.x + dx, from.y + dy, { button, buttons: 0, clickCount: 1 });
}

test('zoom and pan', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const { p, rec } = await open(t, { canvases: { every: EVERY }, images: EVERY_IMAGES('every') });
  assert.equal(await state(p), 'ready');
  const stage = await screenRect(p, '#stage');
  const pct = () => text(p, '#zoomPct');
  const card = () => screenRect(p, '#surface [data-id="card"]');
  const buttonAt = async (sel) => centre(await screenRect(p, sel));
  const clickButton = async (sel) => { const at = await buttonAt(sel); await p.clickAt(at.x, at.y); };
  const inside = (b, what) => {
    for (const [k, cmp] of [['l', (v) => v >= stage.l - 1], ['t', (v) => v >= stage.t - 1], ['r', (v) => v <= stage.r + 1], ['b', (v) => v <= stage.b + 1]]) {
      assert.ok(cmp(b[k]), `${what}: content bounds ${k} ${b[k]} inside the stage ${JSON.stringify(stage)}`);
    }
  };
  const centred = (b, what) => {
    near((b.l + b.r) / 2, (stage.l + stage.r) / 2, 1, `${what}: the content bounds centred across`);
    near((b.t + b.b) / 2, (stage.t + stage.b) / 2, 1, `${what}: the content bounds centred down`);
  };
  // the page point at the stage's centre stays put through `act` (a zoom about the stage centre)
  const keepsCentre = async (act, what) => {
    const sc = { x: (stage.l + stage.r) / 2, y: (stage.t + stage.b) / 2 };
    const a = await card();
    const fx = (sc.x - a.l) / a.w;
    const fy = (sc.y - a.t) / a.h;
    await act();
    const b = await card();
    near(b.l + b.w * fx, sc.x, 1, `${what}: the stage centre's point stays, x`);
    near(b.t + b.h * fy, sc.y, 1, `${what}: the stage centre's point stays, y`);
  };
  // fitted when first shown
  inside(await contentBounds(p), 'at load');
  const zLoad = await zoomOf(p);
  assert.ok(zLoad > 0 && zLoad <= 1, `at most 100%: ${zLoad}`);

  // Fit: the content bounds inside the stage, filling it on one axis, at most 100%
  await clickButton('#zoomFit');
  const zFit = await zoomOf(p);
  const fitted = await contentBounds(p);
  inside(fitted, 'after Fit');
  centred(fitted, 'after Fit');
  assert.ok(zFit === 1 || Math.abs((fitted.r - fitted.l) - stage.w) <= 1 || Math.abs((fitted.b - fitted.t) - stage.h) <= 1, `Fit fills the stage on one axis: ${JSON.stringify(fitted)}`);
  assert.equal(await pct(), `${Math.round(zFit * 100)}%`);

  // + (the button): 1.25 times the zoom, and the card 1.25 times as wide on screen
  const w0 = (await card()).w;
  await keepsCentre(() => clickButton('#zoomIn'), 'the + button');
  near(await zoomOf(p), zFit * 1.25, 1e-4, '+ zooms by 1.25');
  near((await card()).w, w0 * 1.25, 1, "the card's on-screen width after +");
  assert.equal(await pct(), `${Math.round(zFit * 125)}%`);
  // the + key does the same again
  await keepsCentre(() => plusKey(p), 'the + key');
  near(await zoomOf(p), zFit * 1.25 * 1.25, 1e-4, 'the + key zooms by 1.25');
  near((await card()).w, w0 * 1.25 * 1.25, 1, "the card's on-screen width after the + key");
  // - divides by 1.25
  await keepsCentre(() => minusKey(p), 'the - key');
  near(await zoomOf(p), zFit * 1.25, 1e-4, 'the - key divides by 1.25');
  near((await card()).w, w0 * 1.25, 1, "the card's on-screen width after -");
  // 0 returns to 100%
  await zeroKey(p);
  assert.equal(await zoomOf(p), 1);
  assert.equal(await pct(), '100%');
  near((await card()).w, 360, 1, "the card's own width at 100%");
  // Shift+1 fits again
  await shiftOne(p);
  near(await zoomOf(p), zFit, 1e-4, 'Shift+1 fits');
  assert.equal(await pct(), `${Math.round(zFit * 100)}%`);
  inside(await contentBounds(p), 'after Shift+1');

  // the wheel pans: deltaY 100 moves the card up 100 px
  let c0 = await card();
  const over = { x: stage.l + 40, y: stage.b - 40 };
  await mouse(p, 'mouseWheel', over.x, over.y, { deltaX: 0, deltaY: 100 });
  let c1 = await card();
  near(c1.t, c0.t - 100, 1, 'the wheel moves the card up');
  near(c1.l, c0.l, 1, 'the wheel keeps the card across');
  assert.equal(await zoomOf(p), zFit, 'the wheel alone does not zoom');

  // a middle-button drag of (40, 30), from on the card, moves it by (40, 30); it neither selects the
  // card nor clears the selection
  await p.click('#layers .layer[data-node="title"]');
  assert.deepEqual(await selectedRows(p), ['title']);
  c0 = await card();
  await drag(p, centre(c0), 40, 30, 'middle', 4);
  c1 = await card();
  near(c1.l, c0.l + 40, 1, 'middle drag x');
  near(c1.t, c0.t + 30, 1, 'middle drag y');
  assert.deepEqual(await selectedRows(p), ['title'], 'a middle drag keeps the selection as it was');

  // a drag with Space held (the pointer over the stage) does the same; the left button's click that
  // ends it neither selects nor clears
  await p.click('#layers .layer[data-node="title"]');
  assert.deepEqual(await selectedRows(p), ['title']);
  c0 = await card();
  await mouse(p, 'mouseMoved', centre(c0).x, centre(c0).y);
  await p.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
  await drag(p, centre(c0), 40, 30, 'left', 1);
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
  c1 = await card();
  near(c1.l, c0.l + 40, 1, 'Space drag x');
  near(c1.t, c0.t + 30, 1, 'Space drag y');
  assert.deepEqual(await selectedRows(p), ['title'], 'a Space drag keeps the selection as it was');
  assert.equal(await zoomOf(p), zFit, 'panning does not zoom');

  // a click on empty stage after a pan still clears a selection, and a plain click still selects
  await p.click('#layers .layer[data-node="title"]');
  assert.deepEqual(await selectedRows(p), ['title']);
  assert.equal(await p.ev(`document.elementFromPoint(${stage.r - 60}, ${stage.b - 60})?.id`), 'stage', 'the point is empty stage');
  await p.clickAt(stage.r - 60, stage.b - 60);
  assert.deepEqual(await selectedRows(p), [], 'a click on empty stage clears');

  // Ctrl+wheel zooms around the pointer: the point under it stays put
  c0 = await card();
  const pt = { x: c0.l + c0.w * 0.3, y: c0.t + c0.h * 0.6 };
  const fx = (pt.x - c0.l) / c0.w;
  const fy = (pt.y - c0.t) / c0.h;
  await mouse(p, 'mouseMoved', pt.x, pt.y);
  await mouse(p, 'mouseWheel', pt.x, pt.y, { deltaX: 0, deltaY: -120, modifiers: 2 });
  const zW = await zoomOf(p);
  assert.ok(zW > zFit * 1.2, `Ctrl+wheel zooms in: ${zFit} to ${zW}`);
  c1 = await card();
  near(c1.l + c1.w * fx, pt.x, 1, 'the point under the pointer, x');
  near(c1.t + c1.h * fy, pt.y, 1, 'the point under the pointer, y');
  assert.equal(await pct(), `${Math.round(zW * 100)}%`);

  // the bounds: + at 800% and - at 10% stay put
  for (let k = 0; k < 20; k++) await plusKey(p);
  assert.equal(await zoomOf(p), 8);
  assert.equal(await pct(), '800%');
  c0 = await card();
  await plusKey(p);
  await clickButton('#zoomIn');
  assert.equal(await zoomOf(p), 8, '+ at 800%');
  assert.equal(await pct(), '800%');
  c1 = await card();
  near(c1.l, c0.l, 0.01, '+ at 800% keeps the card, x');
  near(c1.t, c0.t, 0.01, '+ at 800% keeps the card, y');
  for (let k = 0; k < 30; k++) await minusKey(p);
  assert.equal(await zoomOf(p), 0.1);
  assert.equal(await pct(), '10%');
  c0 = await card();
  await minusKey(p);
  await clickButton('#zoomOut');
  assert.equal(await zoomOf(p), 0.1, '- at 10%');
  assert.equal(await pct(), '10%');
  c1 = await card();
  near(c1.l, c0.l, 0.01, '- at 10% keeps the card, x');
  near(c1.t, c0.t, 0.01, '- at 10% keeps the card, y');

  // Space on a focused button presses it (once), the pointer over the stage or not
  await mouse(p, 'mouseMoved', stage.r - 60, stage.b - 60);
  await p.ev("document.getElementById('zoomIn').focus()");
  assert.equal(await p.ev('document.activeElement.id'), 'zoomIn');
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
  await until(async () => Math.abs(await zoomOf(p) - 0.125) < 1e-4, 'Space on the + button zooms in');
  near(await zoomOf(p), 0.1 * 1.25, 1e-4, 'Space on the + button: once');
  await p.ev('document.activeElement.blur()');

  // keys with Ctrl held are not the page's
  const zNow = await zoomOf(p);
  await press(p, '+', 'Equal', 187, 2 | 8);
  await press(p, '-', 'Minus', 189, 2);
  await press(p, '0', 'Digit0', 48, 2);
  assert.equal(await zoomOf(p), zNow, 'Ctrl with + - 0: the zoom unchanged');

  // a page switch refits: Parts fitted, then Checkout fitted as at Fit
  await p.click('#pages a[data-page="p-parts"]');
  await until(() => p.ev("document.body.dataset.state === 'ready' && !!document.querySelector('#surface [data-id=\"button\"]')"), 'Parts');
  inside(await contentBounds(p), 'Parts when shown');
  centred(await contentBounds(p), 'Parts when shown');
  assert.ok(await zoomOf(p) <= 1);
  await p.click('#pages a[data-page="p-main"]');
  await until(() => p.ev("document.body.dataset.state === 'ready' && !!document.querySelector('#surface [data-id=\"card\"]')"), 'Checkout');
  near(await zoomOf(p), zFit, 1e-4, 'Checkout refitted when shown again');
  centred(await contentBounds(p), 'Checkout when shown again');

  // keys while the page select has focus are the select's (it is shown under 760 px)
  await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  await until(() => p.ev("innerWidth === 390 && getComputedStyle(document.getElementById('pageSel')).display !== 'none'"), 'the page select at 390');
  await p.ev("document.getElementById('pageSel').focus()");
  assert.equal(await p.ev('document.activeElement.id'), 'pageSel');
  await p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))'); // the resize's refit done
  const zSel = await zoomOf(p);
  await plusKey(p);
  await minusKey(p);
  await zeroKey(p);
  await shiftOne(p);
  assert.equal(await zoomOf(p), zSel, 'keys in the page select: the zoom unchanged');
  assert.equal(await p.ev("document.getElementById('pageSel').value"), 'p-main');
  noExceptions(rec);
});

test('Space with the pointer off the stage does not pan', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const { p, rec } = await open(t, { canvases: { every: EVERY }, images: EVERY_IMAGES('every') });
  assert.equal(await state(p), 'ready');
  const stage = await screenRect(p, '#stage');
  const card = () => screenRect(p, '#surface [data-id="card"]');
  // whether the last Space keydown was taken by the page (window's listener runs after the page's)
  await p.ev("addEventListener('keydown', (e) => { if (e.code === 'Space') window.spaceTaken = e.defaultPrevented; })");
  // the pointer over the Layers panel, focus on the body: Space is not the page's
  const panelAt = centre(await screenRect(p, '#layers .layer[data-node="tiles"]'));
  await mouse(p, 'mouseMoved', panelAt.x, panelAt.y);
  assert.equal(await p.ev(`document.elementFromPoint(${panelAt.x}, ${panelAt.y})?.closest('#stage') ?? null`), null, 'the pointer is off the stage');
  assert.equal(await p.ev('document.activeElement === document.body'), true, 'focus on the body');
  await p.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
  assert.equal(await p.ev('window.spaceTaken'), false, 'the Space keydown is not default-prevented');
  assert.equal(await p.ev("document.getElementById('stage').classList.contains('space')"), false, 'the stage is not in its Space state');
  // with Space still held, a left drag on the panel, then one on empty stage: neither moves the design
  const c0 = await card();
  await drag(p, panelAt, 40, 30, 'left', 1);
  const empty = { x: stage.r - 120, y: stage.b - 120 };
  assert.equal(await p.ev(`document.elementFromPoint(${empty.x}, ${empty.y})?.id`), 'stage', 'the point is empty stage');
  await drag(p, empty, 40, 30, 'left', 1);
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
  const c1 = await card();
  near(c1.l, c0.l, 0.5, 'the card stays, x');
  near(c1.t, c0.t, 0.5, 'the card stays, y');
  noExceptions(rec);
});

// ---- width rules (C4, and the review focus's long hostile title at 390 px) ----

// Every visible element outside the drawn design (#surface) that directly holds a non-blank text node
// and may wrap its text: a name for it and its width on screen.
const RUNNING_TEXT = `(() => {
  const surface = document.getElementById('surface');
  const out = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (surface.contains(el) || el.closest('script, style')) continue;
    if (![...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim() !== '')) continue;
    if (el.getClientRects().length === 0) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility !== 'visible') continue;
    const wraps = cs.textWrapMode ? cs.textWrapMode !== 'nowrap' : !['nowrap', 'pre'].includes(cs.whiteSpace);
    if (!wraps) continue;
    const name = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + [...el.classList].map((c) => '.' + c).join('');
    out.push({ name, w: el.getBoundingClientRect().width });
  }
  return out;
})()`;
// A probe given width: var(--measure), measured (a custom property read back is its unresolved text).
const MEASURE_PROBE = `(() => {
  const d = document.createElement('div');
  d.style.width = 'var(--measure)';
  d.style.position = 'absolute';
  document.body.append(d);
  const w = d.getBoundingClientRect().width;
  d.remove();
  return w;
})()`;

test('running text within six columns at 1440', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const { p, rec, load } = await open(t, { canvases: { every: EVERY }, images: EVERY_IMAGES('every') });
  near(await p.ev(MEASURE_PROBE), 560, 0.01, 'a probe width: var(--measure)');
  const check = async (what, mustHold) => {
    const found = await p.ev(RUNNING_TEXT);
    for (const { name, w } of found) assert.ok(w <= 560.5, `${what}: ${name} is ${w} px wide, over the measure`);
    for (const m of mustHold) assert.ok(found.some((f) => f.name.startsWith(m)), `${what}: the walk reaches ${m} (found ${found.map((f) => f.name).join(', ')})`);
    // the fixture's texts are short, so the running-text elements also carry the cap itself
    for (const sel of mustHold) {
      const mw = await p.ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.getClientRects().length).map((e) => getComputedStyle(e).maxWidth)`);
      assert.ok(mw.length > 0 && mw.every((v) => /^(min\()?560px\b/.test(v)), `${what}: ${sel} capped at the measure (${mw.join(', ')})`);
    }
  };
  assert.equal(await state(p), 'ready');
  await check('every, nothing selected', ['p.note']);
  await p.click('#layers .layer[data-node="title"]');
  assert.equal(await field(p, 'name'), 'Title');
  await check('every, title selected', ['span.v']);
  await load('/view/canvas/nope');
  assert.equal(await state(p), 'error');
  assert.equal(await shown(p, '#msg'), true);
  await check('a slug the server does not have', ['p#msg']);
  near(await p.ev(MEASURE_PROBE), 560, 0.01, 'a probe width: var(--measure), on the error page');
  noExceptions(rec);
});

// The bar at the current width: its height, and every shown item of it (the title and the repo chip
// among them) inside it on one line, not wrapping, and nothing scrolled sideways.
async function barChecks(p, barH, what) {
  const width = await p.ev('innerWidth');
  assert.ok(await p.ev('document.documentElement.scrollWidth') <= width, `${what}: no sideways scroll (${await p.ev('document.documentElement.scrollWidth')} > ${width})`);
  const bar = await screenRect(p, '.bar');
  near(bar.h, barH, 0.01, `${what}: the bar's height, as at 1440`);
  near(bar.l, 0, 0.01, `${what}: the bar's left`);
  near(bar.w, width, 0.5, `${what}: the bar's width`);
  for (const sel of ['#title', '#repoChip']) {
    assert.equal(await shown(p, sel), true, `${what}: ${sel} shown`);
    const r = await screenRect(p, sel);
    assert.ok(r.w >= 8, `${what}: ${sel} keeps some width (${r.w})`);
    assert.ok(r.l >= bar.l - 0.5 && r.r <= bar.r + 0.5 && r.t >= bar.t - 0.5 && r.b <= bar.b + 0.5, `${what}: ${sel} ${JSON.stringify(r)} inside the bar ${JSON.stringify(bar)}`);
    assert.equal(await css(p, sel, 'text-wrap-mode'), 'nowrap', `${what}: ${sel} never wraps`);
  }
  // the title keeps a floor: its whole text, or 5em of it when longer (a long repo name gives way first)
  const tw = await p.ev("(() => { const h = document.getElementById('title'); return { w: h.getBoundingClientRect().width, full: h.scrollWidth, em5: 5 * parseFloat(getComputedStyle(h).fontSize) }; })()");
  assert.ok(tw.w >= Math.min(tw.full, tw.em5) - 1, `${what}: #title keeps min(its text, 5em) of width (${JSON.stringify(tw)})`);
  // the title's ellipsis: text-overflow draws one only on a block container (h1 is one)
  assert.equal(await css(p, '#title', 'text-overflow'), 'ellipsis', `${what}: #title ends in an ellipsis when cut`);
  assert.ok(['block', 'inline-block', 'flow-root'].includes(await css(p, '#title', 'display')), `${what}: #title a block container`);
  // the chip: its repo name may be cut with an ellipsis, its visibility (the chip's whole point) never is
  const chip = await p.ev(`(() => {
    const c = document.getElementById('repoChip');
    const nm = c.querySelector('.repo-name');
    const vis = c.querySelector('.repo-vis');
    if (!nm || !vis) return null;
    const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width }; };
    const ns = getComputedStyle(nm);
    return { text: c.textContent, name: nm.textContent, vis: vis.textContent, chip: box(c), v: box(vis), vsw: vis.scrollWidth, vcw: vis.clientWidth,
      nDisplay: ns.display, nOverflow: ns.textOverflow, nClip: ns.overflowX, nWrap: ns.textWrapMode, nsw: nm.scrollWidth, ncw: nm.clientWidth };
  })()`);
  assert.ok(chip, `${what}: the chip holds a .repo-name and a .repo-vis span`);
  assert.match(chip.vis, /^· (public|private|may be public)$/, `${what}: the visibility span`);
  assert.match(chip.name, /^Saved to ./, `${what}: the name span`);
  assert.equal(chip.text, `${chip.name} ${chip.vis}`, `${what}: the chip's whole text`);
  assert.ok(chip.vcw > 0 && chip.vsw <= chip.vcw + 0.5, `${what}: the visibility fully shown (scrollWidth ${chip.vsw}, clientWidth ${chip.vcw})`);
  assert.ok(chip.v.l >= bar.l - 0.5 && chip.v.r <= bar.r + 0.5 && chip.v.t >= bar.t - 0.5 && chip.v.b <= bar.b + 0.5, `${what}: the visibility ${JSON.stringify(chip.v)} inside the bar ${JSON.stringify(bar)}`);
  assert.ok(chip.v.l >= -0.5 && chip.v.r <= width + 0.5, `${what}: the visibility ${JSON.stringify(chip.v)} inside the viewport`);
  assert.ok(chip.v.l >= chip.chip.l - 0.5 && chip.v.r <= chip.chip.r + 0.5, `${what}: the visibility ${JSON.stringify(chip.v)} inside the chip ${JSON.stringify(chip.chip)}, not clipped by it`);
  assert.ok(['block', 'inline-block', 'flow-root'].includes(chip.nDisplay), `${what}: the name span a block container (${chip.nDisplay}), so its ellipsis draws`);
  assert.equal(chip.nOverflow, 'ellipsis', `${what}: the name span ends in an ellipsis when cut`);
  assert.equal(chip.nClip, 'hidden', `${what}: the name span clips`);
  assert.equal(chip.nWrap, 'nowrap', `${what}: the name span never wraps`);
  const items = await p.ev("[...document.querySelector('.bar').children].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return { name: e.className || e.id, l: r.left, r: r.right, t: r.top, b: r.bottom, h: r.height }; })");
  for (const it of items) {
    assert.ok(it.l >= bar.l - 0.5 && it.r <= bar.r + 0.5, `${what}: bar item ${it.name} ${JSON.stringify(it)} inside the bar across`);
    assert.ok(it.t >= bar.t - 0.5 && it.b <= bar.b + 0.5, `${what}: bar item ${it.name} ${JSON.stringify(it)} inside the bar down`);
  }
  const mids = items.map((it) => (it.t + it.b) / 2);
  assert.ok(Math.max(...mids) - Math.min(...mids) <= 1, `${what}: the bar's items on one line (${mids.join(', ')})`);
}

test('watch and comment at 390', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const { p, rec, load, size } = await open(t, { canvases: { every: EVERY }, images: EVERY_IMAGES('every') });
  const barH = (await screenRect(p, '.bar')).h;
  assert.ok(barH > 0);
  // at 1440 the page select and the note are not shown
  assert.equal(await css(p, '#pageSel', 'display'), 'none', 'no page select at 1440');
  assert.equal(await css(p, '#narrowNote', 'display'), 'none', 'no narrow note at 1440');

  await size(390, 844);
  await load('/view/canvas/every');
  assert.equal(await state(p), 'ready');
  assert.equal(await p.ev('innerWidth'), 390);
  // the panels hidden, the stage the window's full width under the bar
  assert.equal(await css(p, '.panel.left', 'display'), 'none', 'the left panel');
  assert.equal(await css(p, '.panel.right', 'display'), 'none', 'the right panel');
  const stage = await screenRect(p, '#stage');
  near(stage.l, 0, 0.5, "the stage's left");
  near(stage.w, 390, 0.5, "the stage's width");
  await barChecks(p, barH, 'every at 390');
  near(stage.t, (await screenRect(p, '.bar')).b, 1, 'the stage under the bar');
  // the note, and the page select, on the stage and clear of the zoom controls
  assert.equal(await shown(p, '#narrowNote'), true, 'the narrow note shown');
  assert.equal(await text(p, '#narrowNote'), 'Watching: editing needs a wider screen.');
  assert.match(await css(p, '#narrowNote', 'max-width'), /^(min\()?560px\b/, 'the narrow note capped at the measure');
  assert.equal(await shown(p, '#pageSel'), true, 'the page select shown');
  const zoomBox = await screenRect(p, '.zoom');
  for (const sel of ['#narrowNote', '#pageSel']) {
    const r = await screenRect(p, sel);
    assert.ok(r.l >= stage.l && r.r <= stage.r && r.t >= stage.t && r.b <= stage.b, `${sel} ${JSON.stringify(r)} on the stage ${JSON.stringify(stage)}`);
    assert.ok(!overlap(r, zoomBox), `${sel} ${JSON.stringify(r)} clear of the zoom controls ${JSON.stringify(zoomBox)}`);
  }
  // fitted to the 390 px stage: the whole content-bounds box inside it, at a zoom below 100%
  const z = await zoomOf(p);
  assert.ok(z < 1, `a zoom below 100% (${z})`);
  const b = await contentBounds(p);
  assert.ok((b.r - b.l) / z > 390, `left as drawn, Checkout's bounds overflow the stage (${(b.r - b.l) / z} px)`);
  assert.ok(b.l >= stage.l - 1 && b.r <= stage.r + 1 && b.t >= stage.t - 1 && b.b <= stage.b + 1, `content bounds ${JSON.stringify(b)} inside the stage ${JSON.stringify(stage)}`);
  assert.equal(await text(p, '#zoomPct'), `${Math.round(z * 100)}%`);
  // the page select lists both pages; choosing Parts draws button
  assert.deepEqual(await p.ev("[...document.querySelectorAll('#pageSel option')].map((o) => o.textContent)"), ['Checkout', 'Parts']);
  await p.ev("(() => { const s = document.getElementById('pageSel'); s.value = 'p-parts'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await until(() => p.ev("document.body.dataset.state === 'ready' && !!document.querySelector('#surface [data-id=\"button\"]')"), 'Parts by the page select at 390');
  assert.equal(await count(p, '#surface [data-id="card"]'), 0);
  assert.equal(await shown(p, '#surface [data-id="button"]'), true, 'button drawn and on screen');
  // + changes the zoom percentage
  const before = await text(p, '#zoomPct');
  const zb = await zoomOf(p);
  const zi = centre(await screenRect(p, '#zoomIn'));
  await p.clickAt(zi.x, zi.y);
  near(await zoomOf(p), zb * 1.25, 1e-4, '+ at 390');
  assert.notEqual(await text(p, '#zoomPct'), before, '+ changes the percentage');
  assert.ok(await p.ev('document.documentElement.scrollWidth') <= 390, 'still no sideways scroll');
  noExceptions(rec);
});

const HOSTILE = fixture('hostile.json');
const LONG_SLUG = `hostile-${'a-very-long-canvas-name-'.repeat(8)}end`;

test('a hostile document and a long title in the bar at 390', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const { p, rec, load, size } = await open(t, { canvases: { hostile: HOSTILE, [LONG_SLUG]: HOSTILE }, images: { hostile: { [IMG_FILE]: IMG }, [LONG_SLUG]: { [IMG_FILE]: IMG } } });
  assert.equal(await state(p), 'ready');
  const barH = (await screenRect(p, '.bar')).h;
  await size(390, 844);
  for (const slug of ['hostile', LONG_SLUG]) {
    for (const page of ['h1', 'h2']) {
      await load(`/view/canvas/${slug}#page=${page}`);
      assert.equal(await state(p), 'ready', `${slug} ${page}`);
      assert.equal(await text(p, '#title'), slug);
      await barChecks(p, barH, `${slug.slice(0, 20)}… ${page} at 390`);
      const stage = await screenRect(p, '#stage');
      const sel = await screenRect(p, '#pageSel');
      assert.ok(sel.l >= stage.l && sel.r <= stage.r, `the page select ${JSON.stringify(sel)} within the stage across`);
      assert.ok(!overlap(sel, await screenRect(p, '.zoom')), 'the page select clear of the zoom controls');
    }
  }
  noExceptions(rec);
});

test('a long repo name at 390: the title stays, the name gives way', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const repo = { name: 'sanctuarycomputer/a-forty-character-repo-name-xx', public: true };
  const { p, rec, load, size } = await open(t, { canvases: { every: EVERY, [LONG_SLUG]: HOSTILE }, images: { every: { [IMG_FILE]: IMG }, [LONG_SLUG]: { [IMG_FILE]: IMG } }, repo });
  assert.equal(await state(p), 'ready');
  const barH = (await screenRect(p, '.bar')).h;
  await size(390, 844);
  for (const slug of ['every', LONG_SLUG]) {
    await load(`/view/canvas/${slug}`);
    assert.equal(await state(p), 'ready', slug);
    assert.equal(await text(p, '#repoChip'), `Saved to ${repo.name} · public`);
    await barChecks(p, barH, `${slug.slice(0, 20)} with a long repo name at 390`);
    const nm = await p.ev("(() => { const n = document.querySelector('#repoChip .repo-name'); return { sw: n.scrollWidth, cw: n.clientWidth }; })()");
    assert.ok(nm.sw > nm.cw, `${slug.slice(0, 20)}: the repo name is cut (scrollWidth ${nm.sw}, clientWidth ${nm.cw})`);
  }
  noExceptions(rec);
});

// ---- nothing a document holds runs or loads (C2) ----

// Before the page loads: alert, confirm, prompt and print replaced by recorders (window.dialogTraps).
const DIALOG_TRAPS = `(() => {
  const calls = [];
  Object.defineProperty(window, 'dialogTraps', { value: calls });
  for (const name of ['alert', 'confirm', 'prompt', 'print']) {
    const trap = function () { calls.push([name, ...[...arguments].map(String)]); return name === 'confirm' ? false : name === 'prompt' ? null : undefined; };
    Object.defineProperty(window, name, { value: trap, writable: false, configurable: false });
  }
})();`;
const addTraps = (rec) => rec.send('Page.addScriptToEvaluateOnNewDocument', { source: DIALOG_TRAPS });
// The DOM's census for C2.2: the elements a document's markup would add, and every on* attribute.
const CENSUS = `(() => ({
  traps: Array.isArray(window.dialogTraps) && ['alert', 'confirm', 'prompt', 'print'].every((k) => String(window[k]).includes('calls.push')),
  calls: window.dialogTraps ?? null,
  script: document.querySelectorAll('script').length,
  style: document.querySelectorAll('style').length,
  foreign: [...document.querySelectorAll('iframe, object, embed, link, b')].map((e) => e.localName),
  meta: [...document.querySelectorAll('meta')].map((m) => (m.hasAttribute('charset') ? 'charset' : m.name)),
  on: [...document.querySelectorAll('*')].flatMap((e) => [...e.attributes].filter((a) => /^on/i.test(a.name)).map((a) => e.localName + ' ' + a.name)),
}))()`;
// kit-1020: the built canvas page's own files and markup, read from the page itself (never a chunk list):
// the export's /_next/ scripts and stylesheets are the page's own requests, and its element counts its markup.
const ownOfPage = () => {
  const html = cliRead(fs.readFileSync, fs, PAGE_FILE, 'utf8');
  const tags = (re) => [...html.matchAll(re)].map((m) => m[0]);
  const attr = (t, a) => (new RegExp(`\\s${a}="([^"]*)"`, 'i').exec(t) ?? [])[1];
  const scripts = tags(/<script\b[^>]*>/gi);
  const links = tags(/<link\b[^>]*>/gi);
  const files = [...scripts.map((t) => attr(t, 'src')), ...links.map((t) => attr(t, 'href'))].filter((u) => typeof u === 'string' && u.startsWith('/_next/'));
  const meta = tags(/<meta\b[^>]*>/gi).map((t) => (/\scharset=/i.test(t) ? 'charset' : attr(t, 'name')));
  return { files: [...new Set(files)], script: scripts.length, style: tags(/<style\b[^>]*>/gi).length, link: links.length, meta };
};
const HOSTILE_IMG = `/api/canvas/image/hostile/${IMG_FILE}`;
// C2.1: the distinct URLs seen are a subset of the page, its doc, its image and /favicon.ico, and hold the first three.
function onlyOwnRequests(rec, origin, what) {
  const allowed = [`${origin}/view/canvas/hostile`, `${origin}/api/canvas/doc?slug=hostile`, `${origin}${HOSTILE_IMG}`, `${origin}/favicon.ico`, ...ownOfPage().files.map((f) => `${origin}${f}`)];
  const seen = [...rec.urls];
  assert.deepEqual(seen.filter((u) => !allowed.includes(u)), [], `${what}: C2.1 no request but the page's own (saw ${seen.join(' ')})`);
  for (const u of allowed.slice(0, 3)) assert.ok(rec.urls.has(u), `${what}: C2.1 the request for ${u}`);
}
// C2.2: no dialog opened, no trap called, and the DOM holds only the page's own markup.
async function ranNothing(p, rec, what, taken = null) {
  assert.deepEqual(rec.dialogs, [], `${what}: C2.2 no dialog opened`);
  const c = taken ?? await p.ev(CENSUS);
  assert.equal(c.traps, true, `${what}: C2.2 the dialog traps are in place`);
  assert.deepEqual(c.calls, [], `${what}: C2.2 no dialog function called`);
  const own = ownOfPage();
  assert.equal(c.script, own.script, `${what}: C2.2 the built page's ${own.script} script elements`);
  assert.equal(c.style, own.style, `${what}: C2.2 the built page's ${own.style} style elements`);
  assert.deepEqual(c.foreign, Array(own.link).fill('link'), `${what}: C2.2 no iframe, object, embed or b, and only the built page's ${own.link} links`);
  assert.deepEqual(c.meta, own.meta, `${what}: C2.2 only the built page's own meta`);
  assert.deepEqual(c.on, [], `${what}: C2.2 no on* attribute anywhere`);
}

test('the hostile document runs nothing', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const H = HOSTILE;
  const { p, origin, rec } = await open(t, { canvases: { hostile: H }, images: { hostile: { [IMG_FILE]: IMG } }, path: '/view/canvas/hostile#page=h1', beforeLoad: addTraps });
  assert.equal(await state(p), 'ready');
  const rowNames = () => p.ev("[...document.querySelectorAll('#layers .layer[data-node]')].map((r) => [r.dataset.node, r.querySelector('.nm').textContent])");
  // the walk: every node of h1 selected by its Layers row, then h2 and he
  const props = [];
  const layers = [];
  layers.push(...await rowNames());
  for (const id of ['hf', 'ht', 'hr', 'hv', 'him', 'hc', 'hct', 'hi']) {
    await p.click(`#layers .layer[data-node="${id}"]`);
    assert.deepEqual(await selectedRows(p), [id], `${id} selected`);
    props.push([id, await field(p, 'name'), id === 'hi' ? await field(p, 'component') : null]);
  }
  const drawnText = await text(p, '#surface [data-id="ht"]');
  // the census while h1 (its drawn nodes, Layers and Properties) is shown, as well as at the end on h2
  await sleep(500);
  const censusH1 = await p.ev(CENSUS);
  await p.click('#pages a[data-page="h2"]');
  await until(() => p.ev("document.body.dataset.state === 'ready' && !!document.querySelector('#surface [data-id=\"he\"]')"), 'h2 drawn');
  layers.push(...await rowNames());
  await p.click('#layers .layer[data-node="he"]');
  assert.deepEqual(await selectedRows(p), ['he'], 'he selected');
  props.push(['he', await field(p, 'name'), null]);
  await sleep(500);

  await t.test('C2.1 nothing loads from elsewhere, at 1440', () => onlyOwnRequests(rec, origin, 'at 1440'));
  await t.test('C2.2 no script from the document ran, at 1440', async () => {
    await ranNothing(p, rec, 'at 1440, h1 shown', censusH1);
    await ranNothing(p, rec, 'at 1440, at the end');
  });
  await t.test('C2.3 the hostile strings are shown as text, exactly', async () => {
    assert.equal(drawnText, H.nodes.ht.text, "the drawn ht's textContent");
    assert.deepEqual(await p.ev("[...document.querySelectorAll('#pages a[data-page]')].map((a) => a.textContent)"), H.pages.map((x) => x.name), 'the Pages list');
    assert.deepEqual(await p.ev("[...document.querySelectorAll('#pageSel option')].map((o) => o.textContent)"), H.pages.map((x) => x.name), 'the page select');
    assert.deepEqual(layers.map(([id]) => id), ['hf', 'ht', 'hr', 'hv', 'him', 'hc', 'hct', 'hi', 'he'], 'every node has its row');
    for (const [id, name] of layers) assert.equal(name, H.nodes[id].name, `${id}'s Layers row`);
    assert.equal(props.length, 9);
    for (const [id, name, comp] of props) {
      assert.equal(name, H.nodes[id].name, `${id}'s Properties name`);
      if (id === 'hi') assert.equal(comp, H.nodes.hc.name, "hi's Properties component: hc's name");
    }
  });
  noExceptions(rec);

  await t.test('at 390, pages switched by the page select', async (st) => {
    const o = await open(st, { canvases: { hostile: H }, images: { hostile: { [IMG_FILE]: IMG } }, size: [390, 844], beforeLoad: addTraps });
    assert.equal(await state(o.p), 'ready');
    assert.equal(await css(o.p, '.panel.left', 'display'), 'none', 'the panels hidden');
    assert.equal(await css(o.p, '.panel.right', 'display'), 'none', 'the panels hidden');
    const choose = async (id, node) => {
      await o.p.ev(`(() => { const s = document.getElementById('pageSel'); s.value = ${JSON.stringify(id)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await until(() => o.p.ev(`document.body.dataset.state === 'ready' && !!document.querySelector('#surface [data-id="${node}"]')`), `${id} by the page select`);
    };
    await choose('h2', 'he');
    await choose('h1', 'hf');
    await sleep(500);
    await st.test('C2.1 at 390', () => onlyOwnRequests(o.rec, o.origin, 'at 390'));
    await st.test('C2.2 at 390', () => ranNothing(o.p, o.rec, 'at 390'));
    await st.test('C2.3 the page select at 390', async () => {
      assert.deepEqual(await o.p.ev("[...document.querySelectorAll('#pageSel option')].map((x) => x.textContent)"), H.pages.map((x) => x.name), 'C2.3 the page select at 390');
    });
    noExceptions(o.rec);
  });
});

// The page's source: the canvas route's modules (apps/dashboard/src/views/canvas/), every .ts, .tsx and
// .css file under it, sorted by path, joined (kit-1013: the page is the app's route, not canvas.html).
const CANVAS_SRC = path.join(here, '..', 'apps', 'dashboard', 'src', 'views', 'canvas');
const canvasFiles = (exts) => fs.readdirSync(CANVAS_SRC, { recursive: true }).map(String).filter((f) => exts.some((x) => f.endsWith(x))).sort().map((f) => path.join(CANVAS_SRC, f));
const canvasSource = () => canvasFiles(['.ts', '.tsx', '.css']).map((f) => cliRead(fs.readFileSync, fs, f, 'utf8')).join('\n');
// The script as the page's text read: every .ts module, its types stripped, runs of spaces and tabs made
// one space and a space before ), comma, ; or ] dropped (line breaks kept, as in the page).
const typedSource = () => canvasFiles(['.ts']).map((f) => module.stripTypeScriptTypes(cliRead(fs.readFileSync, fs, f, 'utf8'), { mode: 'strip' })).join('\n').replace(/[^\S\n]+/g, ' ').replace(/ ([),;\]])/g, '$1');
// kit-1958: a case that reads the app's .ts through node:module's stripTypeScriptTypes skips on Node 18 and 20,
// which lack it, as test/apps-data-later.test.mjs does; on 22 and later a missing one fails the case
const NO_STRIP = Number(process.versions.node.split('.')[0]) < 22 ? 'Node 18 and 20 have no node:module stripTypeScriptTypes to read the app\'s .ts with' : false;

test("the page's source holds no markup sinks", { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const src = canvasSource();
  assert.ok(src.trim(), 'the canvas modules hold source');
  assert.doesNotMatch(src, /<script\b/, 'no script element in the modules');
  const js = src;
  for (const token of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'createContextualFragment', 'DOMParser', 'setHTMLUnsafe', 'parseHTMLUnsafe', 'srcdoc', 'cssText', "setAttribute('style'", 'setAttribute("style"', 'eval(', 'new Function', 'import(']) {
    assert.equal(js.includes(token), false, `the script holds no ${token}`);
  }
  assert.doesNotMatch(js, /\bset(Timeout|Interval)\s*\(\s*['"`]/, 'no setTimeout or setInterval given a string');
  // and no will-change anywhere in the page (the supervisor's note from dev-650)
  assert.equal(src.includes('will-change') || src.includes('willChange'), false, 'no will-change');
});

// kit-312: the page's own free-text check takes exactly what canvas-doc@1's name and text classes take,
// and every place that sends free text (the Name and Text fields, an upload's name) uses it.
test("the page's free text: no control character but tab, line feed and carriage return", { skip: NO_STRIP }, () => {
  const js = typedSource();
  const m = js.match(/const CONTROL_RE = \/(.+)\/;/);
  assert.ok(m, 'the page defines CONTROL_RE');
  const re = new RegExp(m[1]);
  const refused = (c) => c <= 0x08 || c === 0x0b || c === 0x0c || (c >= 0x0e && c <= 0x1f) || (c >= 0x7f && c <= 0x9f);
  for (const c of [...Array(0xa1).keys(), 0x2028, 0x2029]) {
    assert.equal(re.test(`a${String.fromCodePoint(c)}b`), refused(c), `U+${c.toString(16).padStart(4, '0')}`);
  }
  assert.match(js, /const freeText = \(v\) => wellFormed\(v\) && !CONTROL_RE\.test\(v\);/, 'freeText is wellFormed and no control character');
  assert.match(js, /length <= 10000 && freeText\(e\.value\)\) setProp\(id, 'text'/, 'the Text field sends only free text');
  assert.match(js, /length <= 200 && freeText\(v\)\) setProp\(id, 'name'/, 'the Name field sends only free text');
  assert.match(js, /cut\.trim\(\) && freeText\(cut\) \? cut : 'image'/, "an upload's name falls back to image unless free text");
  assert.equal((js.match(/&& wellFormed\(/g) ?? []).length, 0, 'no free-text check left on wellFormed alone');
});

test('values outside their classes', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  // out of class, so the recorder serves it; the fake holds the valid document (and its image) under the slug
  const bad = structuredClone(EVERY);
  const N = bad.nodes;
  N.card.fill = 'rgb(255, 0, 0)';
  N.rule.fill = 'url(https://evil.example/b)';
  N.card.layout.gap = '2em';
  N.card.layout.mode = 'block';
  N.tiles.layout.columns = ['repeat(3, 10px)'];
  N.title.font = { family: 'fantasy', size: '20px', weight: 400, lineHeight: 1.4 };
  N.title.color = 'red';
  N.icon.path = 'M0 0" onload="alert(5)';
  N.photo.src = 'https://evil.example/f.png';
  N.dot.size.w = '50%';
  N.ghost = { type: 'instance', parent: 'actions', name: 'Ghost', component: 'nope' };
  N.actions.children.push('ghost');
  const { p, origin, rec } = await open(t, { canvases: { every: EVERY }, images: EVERY_IMAGES('every'), answer: docAnswer(bad), beforeLoad: addTraps });
  assert.equal(await state(p), 'ready');
  await sleep(500);

  await t.test('C2.5 nothing requested off the origin', () => {
    const seen = [...rec.urls];
    assert.deepEqual(seen.filter((u) => u !== origin && !u.startsWith(`${origin}/`)), [], `no request off the origin (saw ${seen.join(' ')})`);
    assert.deepEqual(seen.filter((u) => u.includes('evil.example')), [], 'no request for evil.example');
  });
  await t.test('C2.5 card: no fill, no gap, neither flex nor grid', async () => {
    assert.equal(await css(p, '[data-id="card"]', 'background-color'), 'rgba(0, 0, 0, 0)');
    assert.ok(['normal', '0px'].includes(await css(p, '[data-id="card"]', 'row-gap')), 'no gap');
    assert.ok(!['flex', 'grid'].includes(await css(p, '[data-id="card"]', 'display')), 'mode: the default, none');
    assert.equal(await css(p, '[data-id="title"]', 'position'), 'absolute', "under a none frame its children are absolute");
  });
  await t.test('C2.5 rule: no background image', async () => {
    assert.equal(await css(p, '[data-id="rule"]', 'background-image'), 'none');
    assert.equal(await css(p, '[data-id="rule"]', 'background-color'), 'rgba(0, 0, 0, 0)');
  });
  await t.test('C2.5 tiles: one column track', async () => {
    const cols = await css(p, '[data-id="tiles"]', 'grid-template-columns');
    assert.equal(cols.trim().split(/\s+/).length, 1, `a single track: ${cols}`);
  });
  await t.test('C2.5 title: the default font and colour', async () => {
    assert.equal(await css(p, '[data-id="title"]', 'font-family'), await p.ev('getComputedStyle(document.body).fontFamily'), "the page's sans stack");
    assert.equal(await css(p, '[data-id="title"]', 'font-size'), '16px');
    assert.equal(await css(p, '[data-id="title"]', 'font-weight'), '400');
    near(parseFloat(await css(p, '[data-id="title"]', 'line-height')), 1.4 * 16, 0.05, 'line height 1.4');
    assert.equal(await css(p, '[data-id="title"]', 'color'), 'rgb(0, 0, 0)');
  });
  await t.test('C2.5 icon: an svg with no path', async () => {
    assert.equal(await p.ev(`${q('[data-id="icon"]')}.localName`), 'svg');
    assert.equal(await count(p, '[data-id="icon"] path'), 0);
  });
  await t.test('C2.5 photo: an empty box of its size, no img, no src', async () => {
    assert.equal(await p.ev(`${q('[data-id="photo"]')}.localName`), 'div');
    assert.equal(await count(p, '[data-id="photo"] img, img[data-id="photo"]'), 0);
    assert.equal(await p.ev(`(() => { const e = ${q('[data-id="photo"]')}; return e.hasAttribute('src') || e.querySelectorAll('[src]').length > 0; })()`), false, 'no src anywhere in it');
    assert.equal(await count(p, '#surface img'), 0, 'no img drawn at all');
    near((await rect(p, '[data-id="photo"]')).h, 120, 0.01, "the photo's height");
    near((await rect(p, '[data-id="photo"]')).w, 360, 0.5, "the photo's width (fill under the card)");
  });
  await t.test('C2.5 dot: 0 px wide', async () => {
    near((await rect(p, '[data-id="dot"]')).w, 0, 0.01, "dot's width: hug of an empty ellipse");
    near((await rect(p, '[data-id="dot"]')).h, 8, 0.01, "dot's height as stored");
  });
  await t.test('C2.5 ghost: a dashed placeholder', async () => {
    assert.equal(await count(p, '#surface [data-id="ghost"].placeholder'), 1);
    assert.equal(await css(p, '[data-id="ghost"]', 'border-top-style'), 'dashed');
    assert.equal(await text(p, '[data-id="ghost"]'), 'Ghost');
  });
  await t.test('C2.5 every other node drawn as in C1, and nothing ran', async () => {
    for (const id of CHECKOUT_IDS) assert.equal(await count(p, `#surface [data-id="${id}"]`), 1, `${id} drawn once`);
    assert.equal(await count(p, '#surface .placeholder'), 1, 'ghost the only placeholder');
    assert.equal(await css(p, '[data-id="actions"]', 'display'), 'flex');
    assert.equal(await css(p, '[data-id="tiles"]', 'display'), 'grid');
    assert.equal(await text(p, '[data-of="buy"][data-src="button-label"]'), resolve(EVERY, 'buy')['button-label'].text);
    assert.equal(await css(p, '[data-id="badge"]', 'left'), '12px');
    assert.equal(await css(p, '[data-id="badge"]', 'top'), '-8px');
    near((await rect(p, '[data-id="rule"]')).h, 1, 0.01, 'rule height');
    near((await rect(p, '[data-id="loose"]')).l, 400, 0.5, 'loose at x 400');
    assert.deepEqual(rec.dialogs, [], 'no dialog');
    assert.deepEqual(await p.ev('window.dialogTraps'), [], 'no dialog function called');
  });
  noExceptions(rec);
});

// ---- touch at 390, and the refit on a resize ----

test('touch at 390: one finger pans, two pinch, a tap selects', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const { p, rec } = await open(t, { canvases: { every: EVERY }, images: EVERY_IMAGES('every'), size: [390, 844] });
  assert.equal(await state(p), 'ready');
  await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  assert.equal(await css(p, '#stage', 'touch-action'), 'none', 'the browser neither scrolls nor zooms the stage itself');
  const stage = await screenRect(p, '#stage');
  const card = () => screenRect(p, '#surface [data-id="card"]');
  const touch = (type, pts) => p.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const tap = async (at) => { await touch('touchStart', [[at.x, at.y]]); await touch('touchEnd', []); };

  // a tap on the drawn dot selects it
  const dotAt = centre(await screenRect(p, '#surface [data-id="dot"]'));
  assert.equal(await p.ev(`document.elementFromPoint(${dotAt.x}, ${dotAt.y})?.closest('[data-id]')?.dataset.id`), 'dot', 'the dot is under the tap');
  await tap(dotAt);
  await until(async () => (await selectedRows(p)).includes('dot'), 'a tap selects the dot');
  assert.deepEqual(await selectedRows(p), ['dot']);
  assert.deepEqual(await outlined(p), ['dot']);

  // a one-finger drag of (40, 30), from on the card, moves it by (40, 30) and neither selects nor clears
  let c0 = await card();
  const from = centre(c0);
  await touch('touchStart', [[from.x, from.y]]);
  await touch('touchMove', [[from.x + 20, from.y + 15]]);
  await touch('touchMove', [[from.x + 40, from.y + 30]]);
  await touch('touchEnd', []);
  await frames(p);
  let c1 = await card();
  near(c1.l, c0.l + 40, 1, 'a one-finger drag, x');
  near(c1.t, c0.t + 30, 1, 'a one-finger drag, y');
  assert.deepEqual(await selectedRows(p), ['dot'], 'a drag keeps the selection as it was');

  // a two-finger pinch spreading the fingers to twice as far apart doubles the zoom about its centre
  const z0 = await zoomOf(p);
  c0 = await card();
  const pc = { x: c0.l + c0.w * 0.4, y: c0.t + c0.h * 0.5 };
  const fx = (pc.x - c0.l) / c0.w;
  const fy = (pc.y - c0.t) / c0.h;
  const fingers = (d) => [[pc.x - d, pc.y - d / 2], [pc.x + d, pc.y + d / 2]];
  await touch('touchStart', [fingers(30)[0]]);
  await touch('touchStart', fingers(30));
  for (const d of [36, 45, 52, 60]) await touch('touchMove', fingers(d));
  await touch('touchEnd', [fingers(60)[0]]);
  await touch('touchEnd', []);
  await frames(p);
  const z1 = await zoomOf(p);
  assert.ok(Math.abs(z1 / z0 - 2) <= 0.1, `a pinch to twice the spread doubles the zoom: ${z0} to ${z1}`);
  c1 = await card();
  near(c1.l + c1.w * fx, pc.x, 2, 'the pinch centre stays, x');
  near(c1.t + c1.h * fy, pc.y, 2, 'the pinch centre stays, y');
  assert.equal(await text(p, '#zoomPct'), `${Math.round(z1 * 100)}%`);
  assert.deepEqual(await selectedRows(p), ['dot'], 'a pinch keeps the selection as it was');

  // a tap on empty stage clears, as a click does
  const empty = { x: stage.r - 30, y: stage.b - 30 };
  assert.equal(await p.ev(`document.elementFromPoint(${empty.x}, ${empty.y})?.id`), 'stage', 'the point is empty stage');
  await tap(empty);
  await until(async () => (await selectedRows(p)).length === 0, 'a tap on empty stage clears');
  assert.deepEqual(await outlined(p), []);
  assert.ok(await p.ev('document.documentElement.scrollWidth') <= 390, 'no sideways scroll');

  // a finger that wiggles 3 px on the dot (within the 6 px slop) is a tap: it selects, the view stays
  c0 = await card();
  const dot2 = centre(await screenRect(p, '#surface [data-id="dot"]'));
  await touch('touchStart', [[dot2.x, dot2.y]]);
  await touch('touchMove', [[dot2.x + 3, dot2.y]]);
  await touch('touchEnd', []);
  await within(async () => (await selectedRows(p)).includes('dot'), 'a 3 px wiggle selects the dot', async () => `selected ${JSON.stringify(await selectedRows(p))}, the card moved by ${(await card()).l - c0.l} px`, 5000);
  await frames(p);
  c1 = await card();
  near(c1.l, c0.l, 0.01, 'a 3 px wiggle keeps the view, x');
  near(c1.t, c0.t, 0.01, 'a 3 px wiggle keeps the view, y');

  // a 10 px drag starting on the title (past the page's slop, under the browser's own) pans by 10 px
  // and neither selects the title nor clears the dot
  c0 = await card();
  const tAt = centre(await screenRect(p, '#surface [data-id="title"]'));
  assert.equal(await p.ev(`document.elementFromPoint(${tAt.x}, ${tAt.y})?.closest('[data-id]')?.dataset.id`), 'title', 'the drag starts on the title');
  await touch('touchStart', [[tAt.x, tAt.y]]);
  await touch('touchMove', [[tAt.x + 5, tAt.y]]);
  await touch('touchMove', [[tAt.x + 10, tAt.y]]);
  await touch('touchEnd', []);
  await frames(p);
  await sleep(300); // a click Chrome may send after the touch has arrived
  c1 = await card();
  near(c1.l, c0.l + 10, 1, 'a 10 px drag moves the view, x');
  near(c1.t, c0.t, 1, 'a 10 px drag moves the view, y');
  assert.deepEqual(await selectedRows(p), ['dot'], 'a 10 px drag neither selects nor clears');
  noExceptions(rec);
});

test('a resize refits, unless the view was moved', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const { p, rec, size } = await open(t, { canvases: { every: EVERY }, images: EVERY_IMAGES('every') });
  assert.equal(await state(p), 'ready');
  const view = () => p.ev("(() => { const t = getComputedStyle(document.getElementById('surface')).transform; const m = t === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(t); return { z: m.a, x: m.e, y: m.f }; })()");
  // 1440 to 390: the loaded page refits to the narrow stage
  await size(390, 844);
  await until(() => p.ev('innerWidth === 390'), 'the window at 390');
  await frames(p);
  const stage = await screenRect(p, '#stage');
  near(stage.w, 390, 0.5, "the stage's width at 390");
  const b = await contentBounds(p);
  assert.ok(b.l >= stage.l - 1 && b.r <= stage.r + 1 && b.t >= stage.t - 1 && b.b <= stage.b + 1, `content bounds ${JSON.stringify(b)} inside the stage ${JSON.stringify(stage)} after the resize`);
  assert.equal(await text(p, '#zoomPct'), `${Math.round((await zoomOf(p)) * 100)}%`);
  // zoomed with +, then back to 1440: the view as it was
  const zi = centre(await screenRect(p, '#zoomIn'));
  await p.clickAt(zi.x, zi.y);
  const v0 = await view();
  await size(1440, 900);
  await until(() => p.ev('innerWidth === 1440'), 'the window at 1440');
  await frames(p);
  const v1 = await view();
  assert.deepEqual(v1, v0, 'a moved view is not refitted on a resize');
  noExceptions(rec);
});
