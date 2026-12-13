// A flash shows under the header of the surface the owner is looking at (flash@1, kit-738; flash@2, kit-1479): an open
// peek's zone under its head (A1), its messages moving to the page zone when it closes by any route
// (A2), the Threads sidebar's zone under its head while it is the whole window (A3), and the artifact
// viewer's top at the page zone's --flash-h, which a bar never changes (A4). One dashboard per test, in headless Chrome.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PORTS, bareProject, dashboardOnFreePort, serverUp, until } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
const SETTLE = 'document.fonts.ready.then(() => { document.getAnimations().forEach((a) => a.finish()); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))); })';
// a peek every project has: its settings file, by the legacy head the router rewrites to the page's own
const PEEK = '#file?path=docs/devteam/project/settings.md';

async function boot(t) {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-flash-surfaces-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const HUB = PORTS + 2;
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(HUB), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (/^DEVTEAM_/.test(k) && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'].includes(k) && !/^DEVTEAM_TEST_/.test(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'surfaces');
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  await serverUp(`http://127.0.0.1:${HUB}/`);
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  const url = `http://127.0.0.1:${port}/#overview`;
  await p.send('Page.navigate', { url });
  await until(() => p.ev("document.readyState === 'complete' && typeof flash === 'function' && typeof DATA !== 'undefined' && !!DATA").catch(() => false), `${url} ready`);
  const size = (w, h) => p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const soon = (expr, what) => until(() => p.ev(expr).catch(() => false), what);
  return { p, size, soon };
}
// open the settings peek from Overview, and wait for it to be up with its title and its reads in: until the
// file and its History (the peek read) are in, found or not, the peek shows a Loading…, and each read's redraw
// replaces whatever is in its body
async function openPeek(p, soon) {
  await p.ev("(location.hash = '#overview', true)");
  await soon("!document.body.classList.contains('peek-open') && document.getElementById('drawer').hidden", 'no peek');
  await p.ev(`(location.hash = ${JSON.stringify(PEEK)}, true)`);
  await soon("document.body.classList.contains('peek-open') && !document.getElementById('drawer').hidden && !!document.querySelector('#drawer-bar-title .dtitle') && !document.querySelector('#drawer-body .loading')", 'the peek is up with its file read');
  await p.ev(SETTLE);
}
// a zone's bars, and its header's title left, rightmost shown button right, bottom and height
const MEASURE = (zone, head, title) => `(() => {
  const z = document.querySelector(${JSON.stringify(zone)});
  if (!z) return null;
  const h = document.querySelector(${JSON.stringify(head)});
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const btns = [...h.querySelectorAll('button')].filter(shown);
  const hr = h.getBoundingClientRect();
  const bars = [...z.querySelectorAll(':scope > .flash')].map((b) => {
    const ctl = [...b.querySelectorAll(':scope > .fl-acts > button')];
    const r = b.getBoundingClientRect();
    return { key: b.dataset.key || null, l: Math.round(b.querySelector(':scope > svg').getBoundingClientRect().left), r: Math.round(ctl[ctl.length - 1].getBoundingClientRect().right), top: Math.round(r.top), h: Math.round(r.height) };
  });
  return { L: Math.round(document.querySelector(${JSON.stringify(title)}).getBoundingClientRect().left), R: Math.round(Math.max(...btns.map((b) => b.getBoundingClientRect().right))), bottom: Math.round(hr.bottom), hh: Math.round(hr.height), bars };
})()`;
const KEYS = (zone) => `[...document.querySelectorAll(${JSON.stringify(`${zone} .flash[data-key]`)})].map((b) => b.dataset.key)`;

test('flash surface A1: with a peek open, an at: \'peek\' flash shows in #peek-flashes under the drawer head, lined up with it to the pixel at 1440x900 and 390x844; a page flash raised meanwhile waits in the page zone, and --flash-h stays the page zone\'s', { skip: SKIP, timeout: 200000 }, async (t) => {
  const { p, size, soon } = await boot(t);
  for (const [w, h] of [[1440, 900], [390, 844]]) {
      const where = `${w}x${h}`;
      await size(w, h);
      await p.ev("(unflash('*'), true)");
      await openPeek(p, soon);
      await p.ev("(flash({ key: 'pk1', tone: 'error', text: 'Could not forget the lesson.', detail: 'The supervisor refused it.', action: { label: 'Retry', run: () => {} }, at: 'peek' }), true)");
      await p.ev(SETTLE);
      const m = await p.ev(MEASURE('#peek-flashes', '#drawer .drawer-head', '#drawer-bar-title'));
      assert.ok(m, `${where}: the peek has its zone, #peek-flashes`);
      assert.equal(m.bars.length, 1, `${where}: the peek's message is one bar in its zone`);
      const b = m.bars[0];
      assert.equal(b.key, 'pk1', `${where}: it is the peek's message`);
      assert.equal(b.top, m.bottom, `${where}: right under the drawer head`);
      assert.equal(b.h, m.hh, `${where}: the head's height`);
      assert.equal(b.l, m.L, `${where}: its icon on the head title's left edge`);
      assert.equal(b.r, m.R, `${where}: its last control on the head's rightmost button's right edge`);
      assert.deepEqual(await p.ev(KEYS('#flashes')), [], `${where}: not in the page zone`);
      assert.equal(await p.ev("getComputedStyle(document.body).getPropertyValue('--flash-h').trim() || '0px'"), '49px', `${where}: --flash-h is the page zone's (its empty strip, flash@2), not the peek's`);
      // a page flash raised while the peek is open waits in the page zone
      await p.ev("(flash({ key: 'pg1', tone: 'warning', text: 'Showing data from 14:02.' }), true)");
      await p.ev(SETTLE);
      assert.deepEqual(await p.ev(KEYS('#flashes')), ['pg1'], `${where}: the page flash is in the page zone`);
      assert.deepEqual(await p.ev(KEYS('#peek-flashes')), ['pk1'], `${where}: and the peek's zone holds only the peek's`);
      // the drawer scrolled, its zone stays under its head
      await p.ev("(() => { const pad = document.createElement('div'); pad.id = 'pk-tall'; pad.style.height = '3000px'; document.getElementById('drawer-body').append(pad); document.getElementById('drawer').scrollTop = 800; return true; })()");
      await p.ev(SETTLE);
      const s = await p.ev(MEASURE('#peek-flashes', '#drawer .drawer-head', '#drawer-bar-title'));
      assert.ok(await p.ev("document.getElementById('drawer').scrollTop > 0"), `${where}: the drawer scrolled`);
      assert.equal(s.bars[0].top, s.bottom, `${where}: scrolled, the zone stays under the head`);
      await p.ev("(document.getElementById('pk-tall').remove(), true)");
  }
});

test('flash surface A2: closing the peek by ×, Escape, the scrim or a back step moves its undismissed messages to the page zone; a dismissed one stays dismissed', { skip: SKIP, timeout: 200000 }, async (t) => {
  const { p, size, soon } = await boot(t);
  await size(1440, 900);
  const ROUTES = {
    '×': () => p.click('#drawer-close'),
    Escape: async () => { await p.ev('(document.activeElement && document.activeElement.blur && document.activeElement.blur(), true)'); await p.key('Escape'); },
    scrim: async () => { await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 40, y: 450, button: 'left', clickCount: 1 }); await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 40, y: 450, button: 'left', clickCount: 1 }); },
    'back step': () => p.ev('(history.back(), true)'),
  };
  for (const [route, close] of Object.entries(ROUTES)) {
    await p.ev("(unflash('*'), true)");
    await openPeek(p, soon);
    // one dismissed by its ×, then one left up
    await p.ev("(flash({ key: 'pk-gone', tone: 'warning', text: 'Not saved.', at: 'peek' }), true)");
    await p.ev(SETTLE);
    await p.click('#peek-flashes .flash [data-fl="x"]');
    await p.ev("(flash({ key: 'pk-kept', tone: 'error', text: 'Could not post the secrets.', action: { label: 'Retry', run: () => {} }, at: 'peek' }), true)");
    await p.ev(SETTLE);
    assert.deepEqual(await p.ev(KEYS('#peek-flashes')), ['pk-kept'], `${route}: the undismissed one shows in the peek`);
    await close();
    await soon("document.getElementById('drawer').hidden && !document.body.classList.contains('peek-open')", `${route}: the peek closed`);
    await p.ev(SETTLE);
    assert.deepEqual(await p.ev(KEYS('#flashes')), ['pk-kept'], `${route}: its undismissed message moved to the page zone`);
    assert.equal(await p.ev("flash({ key: 'pk-gone', tone: 'warning', text: 'Not saved.', at: 'peek' })"), null, `${route}: the dismissed one stays dismissed`);
    // another peek opened later doesn't take it back
    await openPeek(p, soon);
    assert.deepEqual(await p.ev(KEYS('#flashes')), ['pk-kept'], `${route}: a peek opened again leaves it in the page zone`);
    assert.deepEqual(await p.ev(KEYS('#peek-flashes')), [], `${route}: and its zone empty`);
    await p.click('#drawer-close');
    await soon("document.getElementById('drawer').hidden", `${route}: closed again`);
  }
});

test('flash surface A3: at 390x844 with Threads open, an at: \'threads\' flash shows under the Threads head, lined up with it; above 900 px, and with Threads closed, it shows in the page zone', { skip: SKIP, timeout: 200000 }, async (t) => {
  const { p, size, soon } = await boot(t);
  const threads = async (open) => {
    await p.ev(`(() => { if (document.body.classList.contains('threads-open') !== ${open}) document.getElementById(${JSON.stringify(open ? 'inbox-btn' : 'th-close')}).click(); return true; })()`);
    await soon(`document.body.classList.contains('threads-open') === ${open}`, `Threads ${open ? 'open' : 'closed'}`);
    await p.ev(SETTLE);
  };
  await size(390, 844);
  await threads(true);
  await p.ev("(unflash('*'), flash({ key: 'th1', tone: 'error', text: 'Not sent.', detail: 'The hub refused it.', action: { label: 'Retry', run: () => {} }, at: 'threads' }), true)");
  await p.ev(SETTLE);
  const m = await p.ev(MEASURE('#th-flashes', '#threads .threads-head', '#th-tabs'));
  assert.ok(m, '390x844: the Threads sidebar has its zone, #th-flashes');
  assert.equal(m.bars.length, 1, '390x844: the thread\'s message is one bar in its zone');
  const b = m.bars[0];
  assert.equal(b.top, m.bottom, '390x844: right under the Threads head');
  assert.equal(b.h, m.hh, '390x844: the head\'s height');
  assert.equal(b.l, m.L, '390x844: its icon on the head\'s tabs\' left edge');
  assert.equal(b.r, m.R, '390x844: its last control on the head\'s rightmost button\'s right edge');
  assert.deepEqual(await p.ev(KEYS('#flashes')), [], '390x844: not in the page zone');
  // above 900 px the sidebar is beside the page: the page zone shows it
  await size(1440, 900);
  await p.ev(SETTLE);
  assert.deepEqual(await p.ev(KEYS('#th-flashes')), [], '1440x900: the Threads zone is empty');
  assert.deepEqual(await p.ev(KEYS('#flashes')), ['th1'], '1440x900: the page zone beside the open sidebar shows it');
  // back at 390x844 it returns under the head; with Threads closed it shows in the page zone
  await size(390, 844);
  await p.ev(SETTLE);
  assert.deepEqual(await p.ev(KEYS('#th-flashes')), ['th1'], '390x844 again: under the Threads head');
  await threads(false);
  assert.deepEqual(await p.ev(KEYS('#flashes')), ['th1'], '390x844, Threads closed: in the page zone');
  assert.deepEqual(await p.ev(KEYS('#th-flashes')), [], '390x844, Threads closed: the Threads zone is empty');
});

test('flash surface A4: the viewer sits under the strip and never moves: its top is the page zone\'s bottom with no flash, with a bar (readable and pressable over the scrim) and after it clears, at 1440x900 and at 390x844 (flash@2)', { skip: SKIP, timeout: 200000 }, async (t) => {
  const { p, size } = await boot(t);
  const top = "(() => Math.round(document.getElementById('artifact-view').getBoundingClientRect().top))()";
  const zone = "(() => { const r = document.getElementById('flashes').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) }; })()";
  // what is on top at the bar's middle and at its last control: inside the page zone, or what covers it
  const hit = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); const r = e.getBoundingClientRect(); const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!x && e.contains(x) ? 'zone' : (x ? (x.id || x.className || x.tagName) : 'none'); })()`;
  for (const [w, h] of [[1440, 900], [390, 844]]) {
  await size(w, h);
  // the viewer open as the page opens it (showPreview's state): the scrim shown, overlay-open and av-open on the body
  await p.ev("(unflash('*'), document.getElementById('scrim').hidden = false, document.body.classList.add('overlay-open', 'av-open'), document.getElementById('artifact-view').hidden = false, true)");
  await p.ev(SETTLE);
  // flash@2: the page zone is one bar tall with no flash, so the viewer starts under the strip: the page bar and one bar
  const z0 = await p.ev(zone);
  assert.equal(z0.h, 49, `${w}: no flash: the page zone is the strip (${z0.h}px)`);
  const bar = z0.bottom;
  assert.equal(await p.ev(top), bar, `${w}: no flash: the viewer starts where the page zone ends (${bar})`);
  await p.ev("(flash({ key: 'v1', tone: 'error', text: 'Could not load the page.', action: { label: 'Retry', run: () => {} } }), true)");
  await p.ev(SETTLE);
  const z = await p.ev(zone);
  assert.ok(z.h >= 49, `${w}: the page zone has its bar (${z.h}px)`);
  assert.equal(z.bottom, bar, `${w}: a flash: the page zone keeps its height (${z.h}px)`);
  assert.equal(await p.ev(top), bar, `${w}: a flash: the viewer has not moved (${bar})`);
  assert.equal(await p.ev(hit('#flashes .flash')), 'zone', `${w}: the bar is on top over the scrim, not under it`);
  assert.equal(await p.ev(hit('#flashes .flash [data-fl="x"]')), 'zone', `${w}: and its × can be pressed`);
  await p.ev("(unflash('v1'), true)");
  await p.ev(SETTLE);
  assert.equal(await p.ev(top), bar, `${w}: cleared: the viewer is where it was`);
  await p.ev("(document.getElementById('artifact-view').hidden = true, document.body.classList.remove('overlay-open', 'av-open'), document.getElementById('scrim').hidden = true, true)");
  }
});
