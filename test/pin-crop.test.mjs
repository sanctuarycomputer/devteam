// The pin's crop (kit-723, design question-threads.md "Subject cards", owner exception E2 "Icon now, crop later"): a
// Shift-click thread's subject card shows a crop of the spot the owner pinned (the region round the pin, scaled, the
// pin's number on it, as the owner's mock draws it: artifact question-threads, cropHtml) in place of kit-717's icon.
// The crop is drawn from what the page has, never stored: a page spot from its section on the live page, an artifact
// spot from that version of the artifact in a small frame of its own. A spot that can't be found keeps the icon.
// Headless Chrome against a real dashboard on a project of its own, built with the kit's commands.
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { measure } from './lib/measure.mjs';

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';

// A wait on a condition in the page: an evaluation that throws is "not yet"; timed out, it says what it waited for.
const soonIn = (p, ms = 30000) => async (expr, what) => {
  const end = Date.now() + ms;
  for (;;) {
    let v, err = null;
    try { v = await p.ev(expr); } catch (e) { err = e; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out: ${what}${err ? `; last: ${err.message}` : ''}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

// The artifact: a page taller than the crop's frame, its button at the foot (so the lens must scroll to it), which
// tells the page framing it where the button is in its frame whenever asked or scrolled: what the crop must show.
const ART = `<!doctype html><html><head><meta charset="utf-8"><title>Crop mock</title><style>
body { font: 16px sans-serif; margin: 24px; background: #fafafa; }
.card { border: 1px solid #ccc; border-radius: 8px; padding: 16px; margin: 12px 0; background: #fff; height: 120px; }
#buy { background: #16a34a; color: #fff; border: 0; padding: 10px 18px; border-radius: 6px; font-size: 16px; }
</style></head><body><h1>Checkout</h1>${'<div class="card"><h3>Item</h3><p>Some words about the item.</p></div>'.repeat(8)}<div class="card"><button id="buy">Buy now</button></div>
<script>const say = () => { const r = document.getElementById('buy').getBoundingClientRect(); parent.postMessage({ own: 'buy', x: r.left, y: r.top, w: r.width, h: r.height, scrolled: scrollY }, '*'); };
addEventListener('scroll', say); setInterval(say, 250);</script></body></html>
`;

// The project: goal G (so Goals draws a card), threads on spots: Tp a page spot on Goals, Ta an artifact spot on its
// button, and three spots that can't be found: Tx a page spot whose page heading is not the one pinned (the page
// changed), Tn an artifact spot whose anchor is gone, Tv an artifact spot on a version that is gone.
function fixture(root, env) {
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim().split('\n')[0].trim();
  };
  const own = (args) => dt(args, null);
  const git = (args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: root, stdio: 'pipe' });
  const art = path.join(root, 'docs/devteam/project/artifacts/crop-mock');
  fs.mkdirSync(art, { recursive: true });
  fs.writeFileSync(path.join(art, 'artifact.json'), JSON.stringify({ v: 1, title: 'Crop mock', summary: 'A page to crop', by: 'supervisor', for: [] }));
  fs.writeFileSync(path.join(art, 'index.html'), ART);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'fixture']);
  const o = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goal came from']);
  const G = dt(['goal', 'add', '--priority', '1', '--title', 'Launch checkout', '--outcome', 'Checkout is live', '--measure', 'gaps', '--target', '0', '--unit', 'gaps', '--direction', 'down', '--source', 'prod', '--check', 'echo 3', '--horizon', '2027-03-31', '--non-goals', 'none', '--preconditions', 'a', 'b', '--from', o]).match(/g-\S+/)[0];
  const spot = (title, subject) => own(['thread', 'new', 'Look here', '--title', title, '--subject', JSON.stringify(subject)]);
  const buy = { selector: '#buy', tag: 'button', text: 'Buy now', point: { x: 30, y: 10 }, rect: { x: 40, y: 1300, w: 120, h: 40 } };
  const Tp = spot('Goal spot', { kind: 'page', view: '#goals', at: { x: 0.2, y: 0.05 }, quote: 'Goals' });
  const Ta = spot('Buy spot', { kind: 'artifact', slug: 'crop-mock', at: 'main', path: 'index.html', anchor: buy, point: { x: 70, y: 1310 } });
  const Tx = spot('Changed page', { kind: 'page', view: '#goals', at: { x: 0.6, y: 0.3 }, quote: 'A heading Goals no longer has' });
  // (their recorded places are inside the crop's frame, so a crop drawn at the place recorded would show: C4, C5 fail then)
  const near = { rect: { x: 40, y: 300, w: 120, h: 40 } };
  const Tn = spot('Gone anchor', { kind: 'artifact', slug: 'crop-mock', at: 'main', path: 'index.html', anchor: { ...buy, ...near, selector: '#gone', text: 'Gone' }, point: { x: 70, y: 310 } });
  const Tv = spot('Gone version', { kind: 'artifact', slug: 'crop-mock', at: 'no-such-draft', path: 'index.html', anchor: { ...buy, ...near, selector: 'button#buy' }, point: { x: 70, y: 310 } });
  // an artifact spot at the top of the page: on the stage at 900px and below, its pin (and so its card) shows at once
  const Th = spot('Heading spot', { kind: 'artifact', slug: 'crop-mock', at: 'main', path: 'index.html', anchor: { selector: 'h1', tag: 'h1', text: 'Checkout', point: { x: 20, y: 10 }, rect: { x: 24, y: 21, w: 300, h: 37 } }, point: { x: 44, y: 31 } });
  // a page spot on the Library, whose thumbnails are live frames in the page (C10)
  const Tl = spot('Library spot', { kind: 'page', view: '#library', at: { x: 0.5, y: 0.5 } });
  // the button again, by another selector (one open thread per subject): first opened in C9, so its first draw is fresh
  const Tr = spot('Reopened spot', { kind: 'artifact', slug: 'crop-mock', at: 'main', path: 'index.html', anchor: { ...buy, selector: '.card #buy' }, point: { x: 70, y: 1310 } });
  return { G, Tp, Ta, Tx, Tn, Tv, Th, Tl, Tr };
}

async function open(t) {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-pin-crop-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'pincrop');
  const fx = fixture(root, env);
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  const size = (width, height) => p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await size(1440, 900);
  // what the page sends that isn't a read (a stored crop would be a post), and what the artifact's own script says
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__sent = []; window.__buys = [];
    const f = window.fetch; window.fetch = function (u, o) { const m = String(o?.method ?? 'GET').toUpperCase(); if (m !== 'GET' && m !== 'HEAD') window.__sent.push({ url: String(u), body: String(o?.body ?? '') }); return f.apply(this, arguments); };
    const xo = XMLHttpRequest.prototype.open, xs = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, u) { this.__m = String(m).toUpperCase(); this.__u = String(u); return xo.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function (b) { if (this.__m !== 'GET' && this.__m !== 'HEAD') window.__sent.push({ url: this.__u, body: String(b ?? '') }); return xs.apply(this, arguments); };
    if (navigator.sendBeacon) { const sb = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = (u, b) => { window.__sent.push({ url: String(u), body: String(b ?? '') }); return sb(u, b); }; }
    addEventListener('message', (e) => { if (e.data && e.data.own === 'buy') window.__buys.push({ from: e.source, said: e.data }); });` });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#goals?th=inbox` });
  const soon = soonIn(p);
  await soon(`typeof DATA === "object" && DATA !== null && TL.have > 0 && document.body.classList.contains("threads-open") && !!document.querySelector('#tl-list [data-feed="thread:${fx.Tp}"]')`, 'the page, its threads, the panel and the feed');
  return { p, soon, size, fx, root };
}

const SEEN = '(el) => !!el && el.getClientRects().length > 0 && !el.closest("[hidden]")';
const frames = (p) => p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
async function openThread({ p, soon }, id) {
  // an artifact note is one of its round's notes in the panel's lists (kit-939), with no row of its own: opened by its
  // own link (kit-268's #talk/<id>); every other thread by its row
  if (await p.ev(`TL.threads.find((t) => t.id === ${JSON.stringify(id)})?.subject?.kind === 'artifact'`)) {
    await p.ev(`location.hash = ${JSON.stringify(`#talk/${id}`)}; void 0`);
  } else {
  await soon(`(${SEEN})(document.querySelector('#tl-list [data-feed="thread:${id}"]'))`, `thread ${id}'s row`);
  await p.ev(`(() => { const r = document.querySelector('#tl-list [data-feed="thread:${id}"]'); r.scrollIntoView({ block: 'center' }); r.click(); })(); void 0`);
  }
  await soon(`TL.open === ${JSON.stringify(id)} && !!document.querySelector('#tl-c-ctx .sj-card')`, `thread ${id} open`);
  // at 900px and below an artifact spot's thread opens on its stage, over the panel, and its card waits under it: the
  // panel closed by its ×, as the owner would, the card shows beside the pin
  if (!(await p.ev(`(${SEEN})(document.querySelector('#tl-c-ctx .sj-card'))`)) && (await p.ev('innerWidth <= 900 && document.body.classList.contains("av-open")'))) await p.ev(`document.getElementById('th-close').click(); void 0`);
  await soon(`TL.open === ${JSON.stringify(id)} && (${SEEN})(document.querySelector('#tl-c-ctx .sj-card'))`, `thread ${id}'s card`);
  await frames(p);
}
async function home({ p, soon }) {
  await soon(`(TL.open && tlClose(), location.hash !== '#goals?th=inbox' && (location.hash = '#goals?th=inbox'), !TL.open && location.hash === '#goals?th=inbox' && (${SEEN})(document.getElementById('tl-list')))`, 'the feed, nothing open');
}
// The crop in the open card, once it has settled (drawn, or given up for the icon): what the owner sees of it. The
// pin's middle and the spot's place are in the window's coordinates; spot is where the crop's copy has the pinned
// point (a page spot: the fraction of its section; an artifact spot: the button's box the artifact itself reports,
// the anchor's point in it, through the frame's transform).
const CROP = `(() => {
  const card = document.querySelector('#tl-c-ctx .sj-card'), host = card?.querySelector('.sj-ic');
  if (!host) return null;
  const sr = host.shadowRoot, box = host.getBoundingClientRect(), pin = sr?.querySelector('.pin'), pr = pin?.getBoundingClientRect();
  const icon = host.querySelector('i'), shown = !!icon && icon.getBoundingClientRect().width > 0 && !!icon.assignedSlot;
  const layer = sr?.querySelector('.layer'), m = layer ? new DOMMatrixReadOnly(getComputedStyle(layer).transform) : null;
  const sec = sr?.querySelector('section'), frame = sr?.querySelector('iframe');
  let spot = null;
  if (sec) { const s = sec.getBoundingClientRect(), t = TL.threads.find((x) => x.id === TL.open).subject; spot = { x: s.left + t.at.x * s.width, y: s.top + t.at.y * s.height }; }
  // (the crop's own frame's word only: the stage may show the same artifact)
  const said = frame ? window.__buys.filter((b) => b.from === frame.contentWindow).pop()?.said : null;
  if (said) { const f = frame.getBoundingClientRect(), k = m.a, a = TL.threads.find((x) => x.id === TL.open).subject.anchor; spot = { x: f.left + (said.x + Math.min(a.point.x, said.w)) * k, y: f.top + (said.y + Math.min(a.point.y, said.h)) * k }; }
  return { state: host.dataset.sjCrop ?? null, tag: host.localName, drawn: host.classList.contains('sj-crop'), icon: shown, contain: getComputedStyle(host).contain,
    box: { l: box.left, t: box.top, r: box.right, b: box.bottom, w: box.width, h: box.height },
    pin: pr ? { x: pr.left + pr.width / 2, y: pr.top + pr.height / 2, n: pin.textContent.trim() } : null,
    scale: m ? m.a : null, section: sec ? sec.id : null, copied: sec ? sec.textContent.replace(/\s+/g, ' ') : null, src: frame ? frame.getAttribute('src') : null, sandbox: frame ? frame.getAttribute('sandbox') : null, spot,
    num: card.querySelector('.sj-ic .sj-n')?.textContent.trim() ?? null };
})()`;
const settled = (soon, what) => soon(`(() => { const h = document.querySelector('#tl-c-ctx .sj-card .sj-ic'); return !!h && (h.dataset.sjCrop === 'drawn' || h.dataset.sjCrop === 'none'); })()`, `${what}: the crop settled`);
const pinOf = (p, id) => p.ev(`String(tPins(TL.threads).find((g) => g.ids.includes(${JSON.stringify(id)}))?.n ?? '')`);
// a crop drawn: in place of the icon, the copy scaled down, the pin's number on it, the pin on the spot, inside the box
function drawn(c, n, what) {
  assert.equal(c?.state, 'drawn', `${what}: the crop drawn`);
  assert.equal(c.drawn, true, `${what}: the crop in place of the icon`);
  assert.equal(c.icon, false, `${what}: the icon not shown`);
  assert.ok(c.scale > 0 && c.scale < 1, `${what}: the spot scaled down (scale ${c.scale})`);
  assert.equal(c.pin?.n, n, `${what}: the pin's number on the crop`);
  assert.ok(c.pin.x >= c.box.l && c.pin.x <= c.box.r && c.pin.y >= c.box.t && c.pin.y <= c.box.b, `${what}: the pin inside the crop ${JSON.stringify(c.box)}: ${JSON.stringify(c.pin)}`);
  assert.ok(c.spot && Math.abs(c.pin.x - c.spot.x) <= 2 && Math.abs(c.pin.y - c.spot.y) <= 2, `${what}: the pin on the pinned spot ${JSON.stringify(c.spot)}: ${JSON.stringify(c.pin)}`);
}
// the icon kept (kit-717's): no crop, the icon shown
function iconKept(c, what) {
  assert.equal(c?.state, 'none', `${what}: the crop given up`);
  assert.equal(c.drawn, false, `${what}: no crop`);
  assert.equal(c.icon, true, `${what}: kit-717's icon shown`);
  // (the icon's number hangs outside its box: nothing on the element may clip it)
  assert.ok(!/strict|content|paint/.test(c.contain), `${what}: the icon's number not clipped (contain: ${c.contain})`);
}

test('pin crop: a page spot and an artifact spot show a crop of the spot; a spot that can no longer be found keeps the icon', { skip: SKIP, timeout: 600000 }, async (t) => {
  const P = await open(t);
  const { p, soon, fx } = P;
  await t.test('C1 a page spot: its section copied from the live page, scaled, the pin\'s number on it at the spot', async () => {
    await home(P);
    await openThread(P, fx.Tp);
    await settled(soon, 'the page spot');
    const c = await p.ev(CROP);
    drawn(c, await pinOf(p, fx.Tp), 'the page spot');
    assert.equal(c.section, 'goals', 'a copy of the Goals section');
    assert.match(c.copied, /Launch checkout/, 'with the live page in it: the goal\'s card');
    await home(P);
  });
  await t.test('C2 an artifact spot: that version of the artifact in a frame of its own, scrolled to the anchor, scaled, the pin on it', async () => {
    await home(P);
    await openThread(P, fx.Ta);
    await settled(soon, 'the artifact spot');
    assert.equal((await p.ev(CROP))?.state, 'drawn', 'the artifact spot: the crop drawn');
    await soon(`(() => { const f = document.querySelector('#tl-c-ctx .sj-ic')?.shadowRoot?.querySelector('iframe'); return !!f && window.__buys.some((b) => b.from === f.contentWindow); })()`, 'the crop\'s artifact said where its button is');
    const c = await p.ev(CROP);
    drawn(c, await pinOf(p, fx.Ta), 'the artifact spot');
    assert.match(c.src ?? '', /\/artifact\/main\/crop-mock\/index\.html$/, 'main\'s version of the artifact, its page');
    assert.equal(c.sandbox, 'allow-scripts', 'framed as the stage frames it: its own opaque origin');
    await home(P);
  });
  for (const [k, key, what] of [['C3', 'Tx', 'a page spot whose page changed (its heading not the pinned one)'], ['C4', 'Tn', 'an artifact spot whose anchor is gone'], ['C5', 'Tv', 'an artifact spot whose version is gone']]) {
    await t.test(`${k} ${what}: kit-717's icon`, async () => {
      await home(P);
      await openThread(P, fx[key]);
      await settled(soon, what);
      iconKept(await p.ev(CROP), what);
      await home(P);
    });
  }
  await t.test('C6 a short window (460px high): the crop smaller, the pin still on the spot inside it', async () => {
    await home(P);
    await P.size(1440, 460);
    for (const [id, what] of [[fx.Tp, 'the page spot'], [fx.Ta, 'the artifact spot']]) {
      await openThread(P, id);
      await settled(soon, what);
      if (id === fx.Ta) assert.equal((await p.ev(CROP))?.state, 'drawn', `${what}: the crop drawn`);
      if (id === fx.Ta) await soon(`(() => { const f = document.querySelector('#tl-c-ctx .sj-ic')?.shadowRoot?.querySelector('iframe'); return !!f && window.__buys.some((b) => b.from === f.contentWindow); })()`, `${what}: its artifact said where`);
      const c = await p.ev(CROP);
      drawn(c, await pinOf(p, id), `${what} in a short window`);
      assert.deepEqual([Math.round(c.box.w), Math.round(c.box.h)], [38, 26], `${what}: the short window's crop, as tall as the icon`);
      // the button is in the frame's middle, with page all round it: its pin goes to the crop's middle (a page spot near
      // its section's top edge is kept inside the copy, so only the artifact spot says this)
      if (id === fx.Ta) assert.ok(Math.abs(c.pin.x - (c.box.l + c.box.r) / 2) <= c.box.w / 4 && Math.abs(c.pin.y - (c.box.t + c.box.b) / 2) <= c.box.h / 4, `${what}: the pin near the crop's middle ${JSON.stringify(c.box)}: ${JSON.stringify(c.pin)}`);
      await home(P);
    }
    await P.size(1440, 900);
  });
  await t.test('C7 a card rebuilt (a turn, a typing dot): the crop keeps its box while it draws again, and is drawn again', async () => {
    for (const [id, what] of [[fx.Tp, 'the page spot'], [fx.Ta, 'the artifact spot']]) {
      await home(P);
      await openThread(P, id);
      await settled(soon, what);
      // rebuilt as tlCardBody does on a new signature; read in the same task, before anything can draw
      const now = await p.ev(`(() => { const old = document.querySelector('#tl-c-ctx .sj-ic'); TL.sig = null; tlDraw(); const h = document.querySelector('#tl-c-ctx .sj-ic'), b = h.getBoundingClientRect(); return { fresh: h !== old, w: Math.round(b.width), h: Math.round(b.height) }; })()`);
      assert.equal(now.fresh, true, `${what}: the card was rebuilt`);
      assert.deepEqual([now.w, now.h], [64, 44], `${what}: the crop's box kept through the rebuild`);
      await settled(soon, `${what}, rebuilt`);
      assert.equal((await p.ev(CROP)).state, 'drawn', `${what}: drawn again`);
      await home(P);
    }
  });
  await t.test('C8 the artifact crop\'s frame (ruling d-20261202-101451678 B): no same origin, no focus or press, hidden from assistive tech, one per card and gone with it, loaded lazily', async () => {
    // every crop frame in the page, in the shadow roots of the crop elements
    const FRAMES_NOW = `[...document.querySelectorAll('sj-crop')].flatMap((h) => [...(h.shadowRoot?.querySelectorAll('iframe') ?? [])]).length`;
    await home(P);
    await soon(`${FRAMES_NOW} === 0`, 'no crop frame with no card open');
    await openThread(P, fx.Ta);
    await settled(soon, 'the artifact spot');
    const f = await p.ev(`(() => { const host = document.querySelector('#tl-c-ctx .sj-card .sj-ic'), sr = host.shadowRoot, fr = sr.querySelector('iframe');
      let hid = false; for (let e = fr; e; e = e.parentElement) if (e.getAttribute('aria-hidden') === 'true') hid = true;
      fr.focus();
      const b = host.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, top = document.elementFromPoint(x, y), inner = sr.elementFromPoint(x, y);
      return { sandbox: fr.getAttribute('sandbox'), tab: fr.tabIndex, pe: getComputedStyle(fr).pointerEvents, lazy: fr.getAttribute('loading'), hid,
        focused: sr.activeElement === fr || document.activeElement === fr, onCard: !!top?.closest('.sj-card'), onFrame: inner === fr }; })()`);
    assert.equal(f.sandbox, 'allow-scripts', 'no allow-same-origin, nothing but scripts');
    assert.equal(f.tab, -1, 'out of the tab order');
    assert.equal(f.pe, 'none', 'takes no press');
    assert.equal(f.lazy, 'lazy', 'loads lazily');
    assert.equal(f.hid, true, 'hidden from assistive tech');
    assert.equal(f.focused, false, 'takes no focus');
    assert.equal(f.onCard, true, 'a press on the crop is the card\'s');
    assert.equal(f.onFrame, false, 'never the frame\'s');
    assert.equal(await p.ev(FRAMES_NOW), 1, 'one crop frame for the card');
    await p.ev('TL.sig = null; tlDraw(); void 0');
    await settled(soon, 'the artifact spot, rebuilt');
    assert.equal(await p.ev(FRAMES_NOW), 1, 'still one crop frame after a rebuild');
    await home(P);
    await soon(`${FRAMES_NOW} === 0`, 'none once the card is closed');
  });
  await t.test('C9 reopened: drawn again, one frame', async () => {
    const FRAMES_NOW = `[...document.querySelectorAll('sj-crop')].flatMap((h) => [...(h.shadowRoot?.querySelectorAll('iframe') ?? [])]).length`;
    await home(P);
    await openThread(P, fx.Tr);
    await settled(soon, 'the artifact spot, first open');
    assert.equal((await p.ev(CROP))?.state, 'drawn', 'the artifact spot, first open: the crop drawn');
    await home(P);
    await openThread(P, fx.Tr);
    await soon(`document.querySelector('#tl-c-ctx .sj-card .sj-ic')?.dataset.sjCrop === 'drawn'`, 'C9: the reopened crop drawn');
    assert.equal(await p.ev(FRAMES_NOW), 1, 'C9: one frame after reopening');
    await home(P);
  });
  await t.test('C10 a Library spot: no frame in the copy', async () => {
    await home(P);
    await p.ev("location.hash = '#library?th=inbox'; void 0");
    await soon(`document.querySelectorAll('#library iframe').length >= 1`, 'the Library, a thumbnail frame live in the page');
    await openThread(P, fx.Tl);
    await settled(soon, 'the Library spot');
    const n = await p.ev(`(() => { const host = document.querySelector('#tl-c-ctx .sj-card .sj-ic'), sr = host.shadowRoot;
      return { lib: document.querySelectorAll('#library iframe').length, inCopy: sr.querySelectorAll('iframe, video, audio, object, embed').length,
        crops: [...document.querySelectorAll('sj-crop')].flatMap((h) => [...(h.shadowRoot?.querySelectorAll('iframe') ?? [])]).length, state: host.dataset.sjCrop }; })()`);
    assert.equal(n.state, 'drawn', 'the Library spot: the crop drawn');
    assert.ok(n.lib >= 1, 'C10: the Library still holds its frames as it is copied');
    assert.equal(n.inCopy, 0, 'C10: no frame in the Library copy');
    assert.equal(n.crops, 0, 'C10: no crop frame for a page spot');
    await home(P);
  });
});

test('pin crop end to end: a real Shift-click on a spot, the thread sent, its crop in the panel; nothing stored', { skip: SKIP, timeout: 300000 }, async (t) => {
  const P = await open(t);
  const { p, soon } = P;
  await t.test('E1 Shift-click a spot on Goals, send, see the crop; the thread\'s subject is the kit\'s keys only, and nothing but the thread was posted', async () => {
    await home(P);
    await p.ev(`(TL.open && tlClose(), location.hash = '#goals', true)`);
    await soon(`PAGE_NOW === 'goals' && (${SEEN})(document.getElementById('goals'))`, 'Goals shown');
    // a point in the section on no item (an item would make an item subject, not a spot)
    const at = await p.ev(`(() => { const r = document.getElementById('goals').getBoundingClientRect();
      for (let y = r.top + 8; y < r.bottom; y += 12) for (let x = r.left + 8; x < r.right; x += 24) { const e = document.elementFromPoint(x, y); if (e && e.closest('#goals') && !e.closest('[data-subject], a, button, input, textarea, select') && x < innerWidth - 400) return { x, y }; }
      return null; })()`);
    assert.ok(at, 'a free point on Goals');
    const before = await p.ev('TL.threads.length');
    await p.hold('Shift', true);
    await p.move(at.x, at.y, 8);
    await soon(`!document.getElementById('tl-cursor').hidden`, 'the pin cursor');
    await p.clickAt(at.x, at.y, 8);
    await p.hold('Shift', false);
    await soon(`TL.draft?.subject?.kind === 'page' && document.activeElement?.id === 'tl-c-text'`, 'a page spot\'s draft, ready to write');
    await p.ev('window.__sent.length = 0');
    await p.type('What is this here?');
    await p.key('Enter', 2);
    await soon(`TL.threads.length === ${before + 1} && !!TL.open && TL.threads.find((x) => x.id === TL.open)?.subject?.kind === 'page'`, 'the thread sent and open');
    const id = await p.ev('TL.open');
    await soon(`(${SEEN})(document.querySelector('#tl-c-ctx .sj-card'))`, 'its card');
    await settled(soon, 'the new spot');
    const c = await p.ev(CROP);
    drawn(c, await pinOf(p, id), 'the new spot');
    // never stored: the subject is the kit's page keys, and the one post is the thread's
    assert.deepEqual((await p.ev(`Object.keys(TL.threads.find((x) => x.id === TL.open).subject).sort()`)), ['at', 'kind', 'quote', 'view'], 'the subject holds no crop');
    const sent = await p.ev('window.__sent');
    assert.equal(sent.length, 1, `one post, the thread's: ${JSON.stringify(sent.map((x) => x.url))}`);
    assert.doesNotMatch(sent[0].body, /crop|data:image|base64/i, 'no picture in it');
    await home(P);
  });
});

test('pin crop measure: the measure check at three sizes, light and dark, with a page crop and an artifact crop shown', { skip: SKIP, timeout: 300000 }, async (t) => {
  const P = await open(t);
  const { p, soon, fx } = P;
  const fails = [];
  for (const dark of [false, true]) {
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
    for (const [w, h] of [[1440, 900], [720, 800], [390, 844]]) {
      await P.size(w, h);
      for (const [name, id] of [['page crop', fx.Tp], ['artifact crop', fx.Th]]) {
        const at = `${dark ? 'dark' : 'light'} ${w}x${h} ${name}`;
        await home(P);
        await openThread(P, id);
        await settled(soon, at);
        const c = await p.ev(CROP);
        if (c?.state !== 'drawn') { fails.push(`${at}: M1 the crop shown (${c?.state})`); continue; }
        // the crop's own geometry, since measure can't see the card (kit-717 S15b): inside the card, the title and meta
        // beside it inside the card
        for (const g of await p.ev(`(() => { const card = document.querySelector('#tl-c-ctx .sj-card'), k = card.getBoundingClientRect(), pr = card.parentElement.getBoundingClientRect(), b = card.querySelector('.sj-ic').getBoundingClientRect(), out = [];
          if (k.left < pr.left - 1 || k.right > pr.right + 1) out.push('the card is outside its parent');
          if (b.left < k.left || b.right > k.right || b.top < k.top || b.bottom > k.bottom) out.push('the crop sticks out of the card');
          for (const s of ['.sj-t', '.sj-m']) { const r = card.querySelector(s).getBoundingClientRect(); if (r.left < b.right || r.right > k.right + 0.5) out.push(s + ' is not beside the crop inside the card'); }
          return out; })()`)) fails.push(`${at}: ${g}`);
        for (const f of await measure(p, { view: '#no-such-view', inbox: '#no-such-inbox' })) fails.push(`${at}: ${f}`);
      }
    }
  }
  await home(P);
  assert.deepEqual(fails, [], 'M1 the measure check passes');
});
