// canvas-editor's family (kit-1207): the code test/canvas-editor.test.mjs, test/canvas-editor.draw.test.mjs and
// test/canvas-editor.view.test.mjs share, moved from the first unchanged: the fixtures, the request recorder,
// open and the page helpers (through canvasHarness(serve): each file keeps its own serve and PAGE_FILE, which
// the apps tree patches there), and the drawing and layer helpers .draw and .view both use. Nothing runs at import
// but the fixtures' reads, as in the original.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { startCanvasFake } from './canvas-fake.mjs';
import { cleanup, openChrome } from './chrome.mjs';
import { until } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(here, '..', 'fixtures', 'canvas');
const fixture = (name) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(FIX, name), 'utf8'));
const IMG_FILE = '429be16d0a91e377.png';
const IMG = cliRead(fs.readFileSync, fs, path.join(FIX, 'images', IMG_FILE));
const EVERY = fixture('doc-every-type.json');

// The file's own serve (each file serves its own PAGE_FILE), which open gives each fake: set by canvasHarness,
// called at the top of each file, before any test runs.
let serve = null;
function canvasHarness(fileServe) {
  serve = fileServe;
  return { open, text, shown, state, within, frames, noExceptions };
}

const DOM_GONE = /navigated or closed|Cannot find context|context was destroyed|Execution context|Inspected target navigated/i;

// The request recorder: a second DevTools connection to the page's target (the helper's own drops
// events). Fetch for every URL: recorded, then answered by `answer`, continued when same-origin, failed
// otherwise; dialogs recorded and dismissed; exceptions recorded. `answer` may return { fail: true }
// to fail the request (a network error); a test may set `rec.hold` to a URL test, and the requests it
// matches wait in `rec.held` (their URLs in `rec.heldUrl`) until `rec.release()`.
async function recorder(ws, origin, answer) {
  let seq = 0;
  const waiting = new Map();
  const rec = { urls: new Set(), dialogs: [], exceptions: [], send: null, hold: null, held: [], heldUrl: new Map(), release: null };
  const raw = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error(`recorder ${method}: no answer in 30 s`)); }, 30000);
    timer.unref();
    waiting.set(id, { method, resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
    ws.send(JSON.stringify({ id, method, params }));
  });
  rec.send = raw;
  // a request answered after its page has gone fails; nothing waits on those answers
  const quiet = (method, params) => { raw(method, params).catch(() => {}); };
  rec.release = () => { for (const requestId of rec.held.splice(0)) quiet('Fetch.continueRequest', { requestId }); };
  ws.onmessage = (m) => {
    const o = JSON.parse(m.data);
    if (o.id !== undefined) {
      const w = waiting.get(o.id);
      if (!w) return;
      waiting.delete(o.id);
      if (o.error) w.reject(new Error(`recorder ${w.method}: ${o.error.message}`)); else w.resolve(o.result);
      return;
    }
    if (o.method === 'Fetch.requestPaused') {
      const { requestId, request } = o.params;
      const url = request.url;
      rec.urls.add(url);
      const a = answer ? answer(url) : null;
      if (a && a.fail) quiet('Fetch.failRequest', { requestId, errorReason: 'Failed' });
      else if (a) {
        const body = Buffer.from(typeof a.body === 'string' ? a.body : JSON.stringify(a.body ?? null)).toString('base64');
        quiet('Fetch.fulfillRequest', { requestId, responseCode: a.status, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body });
      } else if ((url === origin || url.startsWith(`${origin}/`)) && rec.hold && rec.hold(url)) {
        rec.held.push(requestId);
        rec.heldUrl.set(requestId, url);
      }
      else if (url === origin || url.startsWith(`${origin}/`)) quiet('Fetch.continueRequest', { requestId });
      else quiet('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
    } else if (o.method === 'Page.javascriptDialogOpening') {
      rec.dialogs.push(o.params);
      quiet('Page.handleJavaScriptDialog', { accept: false });
    } else if (o.method === 'Runtime.exceptionThrown') {
      rec.exceptions.push(o.params.exceptionDetails);
    }
  };
  ws.onclose = () => { for (const [id, w] of waiting) { waiting.delete(id); w.reject(new Error(`recorder ${w.method}: connection closed`)); } };
  await raw('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await raw('Page.enable');
  await raw('Runtime.enable');
  return rec;
}

// A fake with these canvases, Chrome, a page at `size`, the recorder on it, then the page loaded at
// `path` (default: the first canvas's address) and waited on until it is ready or showing an error.
async function open(t, { canvases = {}, images = {}, repo, size = [1440, 900], path: at, answer, beforeLoad } = {}) {
  const later = cleanup(t);
  const fake = await startCanvasFake({ canvases, images, ...(repo ? { repo } : {}), serve });
  later(() => fake.close());
  const origin = fake.url;
  const chrome = await openChrome();
  later(() => chrome.close());
  const dir = chrome.proc.spawnargs.find((a) => a.startsWith('--user-data-dir=')).slice('--user-data-dir='.length);
  const portFile = path.join(dir, 'DevToolsActivePort');
  await until(() => fs.existsSync(portFile) && /^\d+\n/.test(cliRead(fs.readFileSync, fs, portFile, 'utf8')), 'DevToolsActivePort');
  const port = cliRead(fs.readFileSync, fs, portFile, 'utf8').split('\n')[0];
  const list = async () => (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const before = new Set((await list()).map((x) => x.id));
  const p = await chrome.newPage();
  later(() => p.close());
  const target = (await list()).find((x) => x.type === 'page' && !before.has(x.id));
  assert.ok(target, 'the new page target in /json/list');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('could not reach the page for the recorder')); });
  later(() => ws.close());
  const rec = await recorder(ws, origin, answer);
  await p.send('Emulation.setScrollbarsHidden', { hidden: true });
  const resize = (w, h) => p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await resize(size[0], size[1]);
  if (beforeLoad) await beforeLoad(rec);
  const evNav = (expr) => p.ev(expr).catch((e) => { if (DOM_GONE.test(e.message)) return false; throw e; });
  const load = async (where) => {
    const url = `${origin}${where}`;
    await p.send('Page.navigate', { url: 'about:blank' });
    await until(() => evNav("location.href === 'about:blank'"), 'about:blank');
    await p.send('Page.navigate', { url });
    await until(() => evNav(`location.href === ${JSON.stringify(url)} && ['ready', 'error'].includes(document.body && document.body.dataset.state)`), `${where} ready or showing an error`);
  };
  await load(at ?? `/view/canvas/${Object.keys(canvases)[0]}`);
  return { p, fake, origin, rec, load, size: resize };
}

const text = (p, sel) => p.ev(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? null`);
const shown = (p, sel) => p.ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; })()`);
const state = (p) => p.ev('document.body.dataset.state');
// `until` with a shorter bound, and what was last seen (`why()`) in its failure.
async function within(f, what, why = async () => '', ms = 20000) {
  const end = Date.now() + ms;
  for (;;) {
    if (await f()) return;
    if (Date.now() > end) assert.fail(`timed out waiting for ${what} (${await why()})`);
    await sleep(100);
  }
}
// Two animation frames: what the page does on an event (a refit, a load handler) has run.
const frames = (p) => p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
// Nothing the page ran threw (Runtime.exceptionThrown on the recorder's connection): every test ends on it.
const noExceptions = (rec, what = 'the page') => assert.deepEqual(rec.exceptions.map((e) => e.exception?.description ?? e.text), [], `${what}: no exception`);

// ---- shared by the drawing tests (.draw) and the view tests (.view) ----

const EVERY_IMAGES = (slug) => ({ [slug]: { [IMG_FILE]: IMG } });
const isDocUrl = (u) => u.includes('/api/canvas/doc');
const docAnswer = (doc) => (u) => (isDocUrl(u) ? { status: 200, body: { session: null, rev: doc.rev, doc, repo: { name: null, public: null } } } : null);
const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
const css = (p, sel, prop) => p.ev(`(() => { const e = ${q(sel)}; return e ? getComputedStyle(e).getPropertyValue(${JSON.stringify(prop)}) : null; })()`);
const count = (p, sel) => p.ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
// A drawn element's box in the page's own (unscaled) px, from the page surface's top-left corner: the
// on-screen rectangle divided by the scale of #surface's transform.
const RECT = `(sel) => {
  const s = document.getElementById('surface');
  const tr = getComputedStyle(s).transform;
  const z = tr === 'none' ? 1 : new DOMMatrixReadOnly(tr).a;
  const o = s.getBoundingClientRect();
  const e = document.querySelector(sel);
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { l: (r.left - o.left) / z, t: (r.top - o.top) / z, r: (r.right - o.left) / z, b: (r.bottom - o.top) / z, w: r.width / z, h: r.height / z };
}`;
const rect = (p, sel) => p.ev(`(${RECT})(${JSON.stringify(sel)})`);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);
const CHECKOUT_IDS = ['card', 'title', 'rule', 'dot', 'icon', 'photo', 'actions', 'buy', 'loose', 'badge', 'tiles'];
const rows = (p) => p.ev("[...document.querySelectorAll('#layers .layer[data-node]')].map((r) => ({ id: r.dataset.node, pad: parseFloat(getComputedStyle(r).paddingLeft), level: Number(r.getAttribute('aria-level')), sel: r.getAttribute('aria-selected'), name: r.querySelector('.nm')?.textContent ?? null, mark: r.querySelector('.ic')?.textContent ?? '' }))");
const field = (p, f) => text(p, `#props [data-field="${f}"]`);
const selectedRows = async (p) => (await rows(p)).filter((r) => r.sel === 'true').map((r) => r.id);
const outlined = (p) => p.ev("[...document.querySelectorAll('#surface .sel')].map((e) => e.dataset.id ?? null)");
// A drawn element's rectangle on screen.
const screenRect = (p, sel) => p.ev(`(() => { const r = ${q(sel)}.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; })()`);
const overlap = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

export { fixture, IMG_FILE, IMG, EVERY, recorder, canvasHarness, EVERY_IMAGES, docAnswer, q, css, count, rect, near, CHECKOUT_IDS, rows, field, selectedRows, outlined, screenRect, overlap };
