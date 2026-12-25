// The canvas editor page (kit-661, docs/devteam/dashboard/canvas.html): a canvas drawn from
// GET /api/canvas/doc, in headless Chrome. The kit-651 fake (test/lib/canvas-fake.mjs) serves the
// document, its images and, through its `serve` option, the page itself at /view/canvas/<slug>.
// Every test watches the page's requests on a second DevTools connection of its own (the recorder):
// a same-origin request goes on, any other is failed, and a test may answer one itself.
// This file: drawing (C1.2 to C1.7, C1.12, C1.13), split from canvas-editor.test.mjs (kit-1207); the 50000
// element cap (C1.14), pages, layers, selection and properties are in canvas-editor.pages.test.mjs, the code
// the files share in test/lib/kit-1207-canvas-editor.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolve } from './lib/canvas-fake.mjs';
import { canDrive } from './lib/chrome.mjs';
import { until } from './lib/kit.mjs';
import { IMG_FILE, EVERY, canvasHarness, EVERY_IMAGES, docAnswer, q, css, count, rect, near, CHECKOUT_IDS } from './lib/kit-1207-canvas-editor.mjs';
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

// ---- drawing (C1.2 to C1.7, C1.12, and the review focus's odd trees and missing $ref) ----

// A fixture colour (a hex or a colour token's $ref) as getComputedStyle gives it: rgb(r, g, b).
function rgbOf(doc, v) {
  let hex = v;
  if (v && typeof v === 'object' && typeof v.$ref === 'string') hex = v.$ref.split('.').reduce((o, k) => o?.[k], doc.tokens)?.$value?.hex;
  assert.match(String(hex), /^#([0-9a-f]{3}|[0-9a-f]{6})$/i, `a colour in the fixture: ${JSON.stringify(v)}`);
  const h = hex.length === 4 ? hex.slice(1).split('').map((c) => c + c).join('') : hex.slice(1);
  return `rgb(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)})`;
}
// An instance of `button` drawn as the fake's resolve(doc, instanceId) has it, every level the
// resolution order sets: button-bg's shown or not, fill and width rule (fill: it grows in the row);
// button-label's text and colour.
async function drawnAsResolved(p, doc, instanceId) {
  const r = resolve(doc, instanceId);
  const bg = `[data-of="${instanceId}"][data-src="button-bg"]`;
  const label = `[data-of="${instanceId}"][data-src="button-label"]`;
  assert.equal(await count(p, bg), 1, `${instanceId}: one button-bg`);
  assert.equal(await count(p, label), 1, `${instanceId}: one button-label`);
  assert.equal((await css(p, bg, 'display')) !== 'none', r['button-bg'].visible !== false, `${instanceId}: button-bg shown as resolved`);
  assert.equal(await css(p, bg, 'background-color'), rgbOf(doc, r['button-bg'].fill), `${instanceId}: button-bg's fill as resolved`);
  assert.equal(await css(p, bg, 'flex-grow'), r['button-bg']['size.w'] === 'fill' ? '1' : '0', `${instanceId}: button-bg's width rule as resolved (${r['button-bg']['size.w']})`);
  assert.equal(await text(p, label), r['button-label'].text, `${instanceId}: button-label's text as resolved`);
  assert.equal(await css(p, label, 'color'), rgbOf(doc, r['button-label'].color), `${instanceId}: button-label's colour as resolved`);
  return r;
}

test('every node type', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const { p, origin, rec } = await open(t, { canvases: { every: EVERY }, images: EVERY_IMAGES('every') });
  assert.equal(await state(p), 'ready');
  for (const id of CHECKOUT_IDS) assert.equal(await count(p, `#surface [data-id="${id}"]`), 1, `${id} drawn once`);
  assert.equal(await count(p, '[data-id]'), CHECKOUT_IDS.length, 'only drawn nodes carry data-id');

  // C1.2 frames, real layout
  assert.equal(await css(p, '[data-id="card"]', 'display'), 'flex');
  assert.equal(await css(p, '[data-id="card"]', 'flex-direction'), 'column');
  assert.equal(await css(p, '[data-id="card"]', 'row-gap'), '16px');
  for (const side of ['top', 'right', 'bottom', 'left']) assert.equal(await css(p, '[data-id="card"]', `padding-${side}`), '16px', `card padding-${side}`);
  assert.equal(await css(p, '[data-id="card"]', 'justify-content'), 'space-between');
  assert.equal(await css(p, '[data-id="card"]', 'align-items'), 'stretch');
  const title = await rect(p, '[data-id="title"]');
  const rule = await rect(p, '[data-id="rule"]');
  near(rule.t, title.b + 16, 0.5, "rule's top is title's bottom + 16");
  assert.equal(await css(p, '[data-id="actions"]', 'display'), 'flex');
  assert.equal(await css(p, '[data-id="tiles"]', 'display'), 'grid');
  const cols = (await css(p, '[data-id="tiles"]', 'grid-template-columns')).split(' ');
  assert.equal(cols.length, 2, `two column tracks: ${cols.join(' ')}`);
  assert.equal(cols[0], cols[1], 'equal column tracks');
  assert.ok((await css(p, '[data-id="tiles"]', 'grid-template-rows')).startsWith('80px'), 'rows start 80px');
  assert.ok(!['flex', 'grid'].includes(await css(p, '[data-id="loose"]', 'display')), 'loose is neither flex nor grid');
  assert.equal(await css(p, '[data-id="badge"]', 'position'), 'absolute');
  assert.equal(await css(p, '[data-id="badge"]', 'left'), '12px');
  assert.equal(await css(p, '[data-id="badge"]', 'top'), '-8px');
  const loose = await rect(p, '[data-id="loose"]');
  const badge = await rect(p, '[data-id="badge"]');
  near(badge.l - loose.l, 12, 0.5, 'badge left within loose');
  near(badge.t - loose.t, -8, 0.5, 'badge top within loose');
  near(loose.l, 400, 0.5, 'loose at x 400 on the page');

  // C1.3 text
  assert.equal(await text(p, '[data-id="title"]'), 'Order summary');
  assert.equal(await css(p, '[data-id="title"]', 'font-size'), '16px');
  assert.equal(await css(p, '[data-id="title"]', 'color'), 'rgb(17, 17, 17)');

  // C1.4 rect and ellipse
  assert.equal(await css(p, '[data-id="rule"]', 'background-color'), 'rgb(229, 231, 235)');
  near(rule.h, 1, 0.01, 'rule height');
  assert.equal(await css(p, '[data-id="dot"]', 'border-radius'), '50%');
  const dot = await rect(p, '[data-id="dot"]');
  near(dot.w, 8, 0.01, 'dot width');
  near(dot.h, 8, 0.01, 'dot height');

  // C1.5 vector
  assert.equal(await p.ev(`${q('[data-id="icon"]')}.localName`), 'svg');
  assert.equal(await count(p, '[data-id="icon"] path'), 1);
  assert.equal(await p.ev(`${q('[data-id="icon"] path')}.getAttribute('d')`), 'M2 8 L6 12 L14 4');
  assert.equal(await css(p, '[data-id="icon"] path', 'fill'), 'none');
  assert.equal(await css(p, '[data-id="icon"] path', 'stroke-width'), '2px');

  // C1.6 image
  assert.equal(await p.ev(`${q('[data-id="photo"]')}.localName`), 'img');
  assert.equal(await p.ev(`${q('[data-id="photo"]')}.src`), `${origin}/api/canvas/image/every/${IMG_FILE}`);
  assert.equal(await p.ev(`(() => { const i = ${q('[data-id="photo"]')}; return i.complete && i.naturalWidth > 0; })()`), true, 'the image loaded');
  assert.equal(await css(p, '[data-id="photo"]', 'object-fit'), 'cover');
  near((await rect(p, '[data-id="photo"]')).h, 120, 0.01, 'photo height');
  assert.equal(await p.ev(`${q('[data-id="photo"]')}.alt`), 'Photo');

  // C1.7 instance: the five-level conflict, as the fake resolves it
  const label = '[data-of="buy"][data-src="button-label"]';
  assert.equal(await count(p, label), 1);
  assert.equal(await text(p, label), resolve(EVERY, 'buy')['button-label'].text);
  assert.notEqual(await css(p, '[data-of="buy"][data-src="button-bg"]', 'display'), 'none', "buy's background is displayed");
  assert.equal(await count(p, '#surface [data-id="button-label"], #surface [data-id="button-bg"]'), 0, "an instance's inner nodes carry no data-id");
  assert.equal(await count(p, '.clabel'), 0, 'no component on Checkout');
  // below the prop level: buy's override sets button-bg's fill (color.brand) and width (fill) over the
  // variant, and the variant sets button-label's colour over the base
  const buy = await drawnAsResolved(p, EVERY, 'buy');
  assert.deepEqual(buy['button-bg'].fill, { $ref: 'color.brand' }, "buy's fill is its override's");
  assert.equal(await css(p, '[data-of="buy"][data-src="button-bg"]', 'background-color'), 'rgb(59, 91, 219)', "buy's background: color.brand");
  assert.equal(await css(p, '[data-of="buy"][data-src="button-bg"]', 'flex-grow'), '1', "buy's background fills its row (override size.w)");
  assert.equal(await css(p, '[data-of="buy"][data-src="button-label"]', 'color'), 'rgb(255, 255, 255)', "buy's label: white, not the base #111");

  // C1.7 component, on Parts (clicked in the Pages list)
  await p.click('#pages a[data-page="p-parts"]');
  await until(() => p.ev(`document.body.dataset.state === 'ready' && !!${q('#surface [data-id="button"]')}`), 'Parts drawn');
  assert.equal(await p.ev('location.hash'), '#page=p-parts');
  assert.equal(await css(p, '[data-id="button"]', 'display'), 'flex');
  assert.equal(await css(p, '[data-id="button"]', 'flex-direction'), 'row');
  assert.equal(await text(p, '[data-id="button-label"]'), 'Base label');
  const bg = await rect(p, '[data-id="button-bg"]');
  const lab = await rect(p, '[data-id="button-label"]');
  near(lab.l, bg.r + 16, 0.5, "button-label's left is button-bg's right + 16");
  near(lab.t, bg.t, 0.5, 'button-bg and button-label share a top');
  assert.equal(await count(p, '#surface .clabel'), 1, "the component's label");
  const btn = await rect(p, '[data-id="button"]');
  const clabel = await rect(p, '#surface .clabel');
  assert.ok(clabel.b <= btn.t + 0.5, `the label sits above the component: ${clabel.b} vs ${btn.t}`);
  near(clabel.l, btn.l, 0.5, "the label starts at the component's left");
  assert.equal(await count(p, '[data-id="card"]'), 0, 'Checkout is gone');
  noExceptions(rec);

  await t.test('C1.7 a bool prop beats every earlier level', async (st) => {
    const off = structuredClone(EVERY);
    off.nodes.buy.props.enabled = false;
    const o = await open(st, { canvases: { 'every-off': off }, images: EVERY_IMAGES('every-off') });
    assert.equal(await state(o.p), 'ready');
    assert.equal(await css(o.p, '[data-of="buy"][data-src="button-bg"]', 'display'), 'none');
    assert.notEqual(await css(o.p, '[data-of="buy"][data-src="button-label"]', 'display'), 'none');
    noExceptions(o.rec);
  });

  // Three more instances of button beside buy, each stopping at one level: `plain` has no variant,
  // override or prop (the prop default shows), `varied` only the variant (it beats the default), `over`
  // the variant and an override whose fill and label differ from the variant's (the override beats it).
  await t.test("C1.7 each level of an instance's resolution shows where it is the last present", async (st) => {
    const doc = structuredClone(EVERY);
    const like = (id, extra) => {
      const n = structuredClone(EVERY.nodes.buy);
      delete n.variant; delete n.props; delete n.overrides;
      doc.nodes[id] = { ...n, name: id, ...extra };
      doc.nodes.actions.children.push(id);
    };
    like('plain', {});
    like('varied', { variant: 'primary' });
    like('over', { variant: 'primary', overrides: { 'button-bg': { fill: '#12b886' }, 'button-label': { text: 'Over label', color: '#e03131' } } });
    const o = await open(st, { canvases: { 'every-levels': doc }, images: EVERY_IMAGES('every-levels') });
    assert.equal(await state(o.p), 'ready');
    for (const id of ['buy', 'plain', 'varied', 'over']) await drawnAsResolved(o.p, doc, id);
    const bg = (id) => `[data-of="${id}"][data-src="button-bg"]`;
    const label = (id) => `[data-of="${id}"][data-src="button-label"]`;
    assert.equal(await text(o.p, label('plain')), 'Default label', 'no props: the prop default, not the base');
    assert.equal(await css(o.p, bg('plain'), 'background-color'), 'rgb(229, 231, 235)', 'no variant: the base fill');
    assert.equal(await css(o.p, bg('plain'), 'flex-grow'), '0', 'no override: no fill width');
    assert.equal(await text(o.p, label('varied')), 'Variant label', 'no override: the variant beats the prop default');
    assert.equal(await css(o.p, bg('varied'), 'background-color'), 'rgb(59, 91, 219)', "no override: the variant's #3b5bdb");
    assert.equal(await css(o.p, label('varied'), 'color'), 'rgb(255, 255, 255)', "the variant's label colour");
    assert.equal(await text(o.p, label('over')), 'Over label', 'the override beats the variant');
    assert.equal(await css(o.p, bg('over'), 'background-color'), 'rgb(18, 184, 134)', 'the override fill beats the variant fill');
    assert.equal(await css(o.p, label('over'), 'color'), 'rgb(224, 49, 49)', 'the override colour beats the variant colour');
    noExceptions(o.rec);
  });
});

// 22 components, each holding an instance of the next, and an instance of the first on the page.
function chainDoc() {
  const nodes = {};
  const comps = [];
  for (let k = 0; k < 22; k++) {
    comps.push(`c${k}`);
    nodes[`c${k}`] = { type: 'component', parent: 'p-comps', name: `C${k}`, x: 0, y: k * 100, layout: { mode: 'row', padding: [2, 2, 2, 2] }, children: [k < 21 ? `i${k + 1}` : 'leaf'] };
    if (k < 21) nodes[`i${k + 1}`] = { type: 'instance', parent: `c${k}`, name: `I${k + 1}`, component: `c${k + 1}` };
  }
  nodes.leaf = { type: 'rect', parent: 'c21', name: 'Leaf', size: { w: 4, h: 4 }, fill: '#ff0000' };
  nodes.i0 = { type: 'instance', parent: 'p-main', name: 'I0', component: 'c0' };
  return { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p-main', name: 'Main', children: ['i0'] }, { id: 'p-comps', name: 'Components', children: comps }], nodes };
}

test('nested instances', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const { p, rec } = await open(t, { canvases: { chain: chainDoc() } });
  assert.equal(await state(p), 'ready');
  assert.equal(await count(p, '#surface [data-id="i0"]'), 1, 'the page instance, level 1');
  assert.equal(await count(p, '#surface [data-id="i0"].placeholder'), 0);
  let parent = '[data-id="i0"]';
  for (let k = 1; k <= 19; k++) {
    const sel = `${parent} [data-src="i${k}"]`;
    assert.equal(await count(p, sel), 1, `level ${k + 1} drawn inside level ${k}`);
    assert.equal(await count(p, `[data-src="i${k}"].placeholder`), 0, `level ${k + 1} is no placeholder`);
    parent = `[data-src="i${k}"]`;
  }
  assert.equal(await count(p, `${parent} [data-src="i20"].placeholder`), 1, 'level 21 is a placeholder');
  assert.equal(await text(p, '[data-src="i20"]'), 'I20', "the placeholder shows the instance's name");
  assert.equal(await count(p, '[data-src="i20"] [data-src]'), 0, 'nothing drawn inside the placeholder');
  assert.equal(await count(p, '[data-src="i21"], [data-src="leaf"]'), 0);
  assert.equal(await count(p, '.placeholder'), 1);
  noExceptions(rec);
});

test('odd trees', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  // invalid, so the recorder serves it; the fake holds the valid document (and its image) under the slug
  const odd = structuredClone(EVERY);
  odd.pages[0].children = ['card', 'loose', 'card', 'nope', 'tiles', 'loose'];
  odd.nodes.card.children = ['title', 'title', 'nope', 'rule', 'dot', 'icon', 'photo', 'actions'];
  odd.nodes.actions.children = ['buy', 'card', 'buy'];
  const { p, rec } = await open(t, { canvases: { every: EVERY }, images: EVERY_IMAGES('every'), answer: docAnswer(odd) });
  assert.equal(await state(p), 'ready');
  for (const id of CHECKOUT_IDS) assert.equal(await count(p, `[data-id="${id}"]`), 1, `${id} drawn once`);
  assert.equal(await count(p, '[data-id="nope"]'), 0);
  assert.equal(await count(p, '.placeholder'), 0);
  const title = await rect(p, '[data-id="title"]');
  const rule = await rect(p, '[data-id="rule"]');
  near(rule.t, title.b + 16, 0.5, 'the repeat and the missing child take no room');
  noExceptions(rec);
});

test('a $ref to a missing token', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  const odd = structuredClone(EVERY);
  odd.nodes.card.fill = { $ref: 'color.nope' };
  odd.nodes.card.layout.gap = { $ref: 'space' };
  odd.nodes.title.color = { $ref: 'nope.ink' };
  odd.nodes.rule.fill = { $ref: 'space.m' };
  const { p, rec } = await open(t, { canvases: { every: EVERY }, images: EVERY_IMAGES('every'), answer: docAnswer(odd) });
  assert.equal(await state(p), 'ready');
  assert.equal(await css(p, '[data-id="card"]', 'background-color'), 'rgba(0, 0, 0, 0)', 'fill: its default, none');
  assert.ok(['normal', '0px'].includes(await css(p, '[data-id="card"]', 'row-gap')), 'gap: its default, 0');
  assert.equal(await css(p, '[data-id="title"]', 'color'), 'rgb(0, 0, 0)', 'colour: its default');
  assert.equal(await css(p, '[data-id="rule"]', 'background-color'), 'rgba(0, 0, 0, 0)', 'a ref to a token of another type');
  assert.equal(await css(p, '[data-id="card"]', 'display'), 'flex', 'the rest of the node drawn');
  noExceptions(rec);
});

test('C1.13 an instance takes its own position, opacity and visibility', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  // button placed and faded on its own page; bare stores no x, y, opacity or size (its label prop gives
  // it button's own base text, so the two are drawn the same size)
  const doc = structuredClone(EVERY);
  Object.assign(doc.nodes.button, { x: 300, y: 200, opacity: 0.5 });
  doc.nodes.bare = { type: 'instance', parent: 'p-main', name: 'Bare', component: 'button', props: { label: 'Base label' } };
  doc.pages[0].children.unshift('bare');
  const { p, rec } = await open(t, { canvases: { own: doc }, images: EVERY_IMAGES('own') });
  assert.equal(await state(p), 'ready');
  const bare = await rect(p, '#surface [data-id="bare"]');
  near(bare.l, 0, 0.5, "bare's left: the default x, not the component's");
  near(bare.t, 0, 0.5, "bare's top: the default y, not the component's");
  assert.equal(await css(p, '[data-id="bare"]', 'opacity'), '1', "bare's opacity: the default, not the component's");
  assert.notEqual(await css(p, '[data-id="bare"]', 'display'), 'none');
  assert.equal(await text(p, '[data-of="bare"][data-src="button-label"]'), 'Base label');
  await p.click('#pages a[data-page="p-parts"]');
  await until(() => p.ev(`document.body.dataset.state === 'ready' && !!${q('#surface [data-id="button"]')}`), 'Parts drawn');
  const button = await rect(p, '#surface [data-id="button"]');
  near(bare.w, button.w, 0.5, 'bare is as wide as button is drawn');
  near(bare.h, button.h, 0.5, 'bare is as tall as button is drawn');
  near(button.l, 300, 0.5, 'button itself at its own x');
  assert.equal(await css(p, '[data-id="button"]', 'opacity'), '0.5', 'button itself at its own opacity');
  noExceptions(rec);

  await t.test("C1.13 an instance's size is its own when stored, else the component's; visible its own", async (st) => {
    // button stores a fixed width and visible: false; bare stores neither, narrow stores its own width
    const doc2 = structuredClone(EVERY);
    Object.assign(doc2.nodes.button, { size: { w: 240, h: 'hug' }, visible: false });
    doc2.nodes.bare = { type: 'instance', parent: 'p-main', name: 'Bare', component: 'button' };
    doc2.nodes.narrow = { type: 'instance', parent: 'p-main', name: 'Narrow', component: 'button', x: 0, y: 700, size: { w: 100, h: 'hug' } };
    doc2.pages[0].children.unshift('bare', 'narrow');
    const o = await open(st, { canvases: { sized: doc2 }, images: EVERY_IMAGES('sized') });
    assert.equal(await state(o.p), 'ready');
    assert.notEqual(await css(o.p, '#surface [data-id="bare"]', 'display'), 'none', 'bare shown: its own visible (the default), not the component\'s false');
    assert.notEqual(await css(o.p, '#surface [data-id="narrow"]', 'display'), 'none', 'narrow shown');
    near((await rect(o.p, '#surface [data-id="bare"]')).w, 240, 0.5, "bare, storing no size, is the component's 240 wide");
    near((await rect(o.p, '#surface [data-id="narrow"]')).w, 100, 0.5, 'narrow, storing size.w 100, is 100 wide');
    noExceptions(o.rec);
  });
});

test('font numbers out of range clamp to their range', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  // out of class, so the recorder serves it: numbers clamp as lengths do, a non-number takes its default
  const odd = structuredClone(EVERY);
  const add = (id, x, f) => {
    odd.nodes[id] = { type: 'text', parent: 'p-main', name: id, x, y: 600, text: 'Aa', font: { family: 'sans', weight: 400, ...f } };
    odd.pages[0].children.push(id);
  };
  add('big', 0, { size: 2000, lineHeight: 20 });
  add('small', 100, { size: 0.25, lineHeight: 0.1 });
  add('words', 200, { size: '20px', lineHeight: '2' });
  const { p, rec } = await open(t, { canvases: { every: EVERY }, images: EVERY_IMAGES('every'), answer: docAnswer(odd) });
  assert.equal(await state(p), 'ready');
  const px = async (id, prop) => parseFloat(await css(p, `[data-id="${id}"]`, prop));
  near(await px('big', 'font-size'), 1000, 0.01, 'size 2000 clamps to 1000');
  near(await px('big', 'line-height'), 10 * 1000, 0.5, 'lineHeight 20 clamps to 10');
  near(await px('small', 'font-size'), 1, 0.01, 'size 0.25 clamps to 1');
  near(await px('small', 'line-height'), 0.5, 0.05, 'lineHeight 0.1 clamps to 0.5');
  near(await px('words', 'font-size'), 16, 0.01, 'a size that is no number: the default');
  near(await px('words', 'line-height'), 1.4 * 16, 0.05, 'a lineHeight that is no number: the default');
  noExceptions(rec);
});

test("a component's label", { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 120000 }, async (t) => {
  // no label for a component that isn't shown: button inside a hidden frame
  const doc = structuredClone(EVERY);
  doc.nodes.wrap = { type: 'frame', parent: 'p-parts', name: 'Wrap', visible: false, layout: { mode: 'none' }, children: ['button'] };
  doc.nodes.button.parent = 'wrap';
  doc.pages[1].children = ['wrap'];
  const { p, rec } = await open(t, { canvases: { hid: doc }, images: EVERY_IMAGES('hid'), path: '/view/canvas/hid#page=p-parts' });
  assert.equal(await state(p), 'ready');
  assert.equal(await count(p, '#surface [data-id="button"]'), 1, 'button drawn (hidden)');
  assert.equal(await count(p, '#surface .clabel'), 0, 'no label for a component in a hidden frame');
  // where anchor positioning isn't supported the labels are hidden, not stacked at the surface's corner
  assert.equal(await p.ev(`[...document.styleSheets].flatMap((s) => [...s.cssRules]).some((r) => r instanceof CSSSupportsRule && /not\\s*\\(\\s*anchor-name:\\s*--[\\w-]+\\s*\\)/.test(r.conditionText) && [...r.cssRules].some((x) => x.selectorText === '.clabel' && x.style.display === 'none'))`), true, '@supports not (anchor-name) hides .clabel');
  noExceptions(rec);
});
