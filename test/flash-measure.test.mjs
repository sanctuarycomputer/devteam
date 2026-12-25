// The flash bar and the toast in headless Chrome (flash@2, test/contracts/flash.md): on the dashboard
// and the hub, every bar lines up with its header to the pixel (A5); the zone keeps its place, one bar
// tall when empty (flash@2), takes its own row at 900 px and below, keeps a focused field in place, caps its list, and the toast
// is the chip the owner chose (A6). One dashboard, with the hub it starts on DEVTEAM_HUB_PORT.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PORTS, bareProject, dashboardOnFreePort, serverUp, until } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { SIZES } from './lib/measure.mjs';

const THEMES = ['light', 'dark'];
// what each state flashes: one error with Retry; then a warning with Open and an info with no action
const STATES = [['1 flash', 1, false], ['3 flashes', 3, false], ['3 flashes, list open', 3, true]];
const SHOW = (n, open) => `(() => {
  unflash('t*');
  flash({ key: 't1', tone: 'error', text: 'Could not load the dashboard data.', detail: 'Every section below needs it.', action: { label: 'Retry', run: () => {} } });
  if (${n} > 1) { flash({ key: 't2', tone: 'warning', text: 'Showing data from 14:02.', detail: 'Newer data is taking a while.', action: { label: 'Open', run: () => {} } }); flash({ key: 't3', tone: 'info', text: 'The dashboard was updated since this tab opened.' }); }
  if (${open}) document.querySelector('#flashes [data-fl="list"]').click();
  document.getAnimations().forEach((a) => a.finish());
  return true;
})()`;
// every bar's icon left and last control right, against the header's title (or first tab) and its
// rightmost shown button (or its right padding edge)
const MEASURE = (titleSel) => `(() => {
  const z = document.getElementById('flashes');
  const head = document.querySelector(${JSON.stringify(titleSel.head)});
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const title = document.querySelector(${JSON.stringify(titleSel.title)});
  const btns = ${titleSel.btns ? `[...head.querySelectorAll(${JSON.stringify(titleSel.btns)})].filter(shown)` : '[]'};
  const hr = head.getBoundingClientRect(), cs = getComputedStyle(head);
  const L = Math.round(title.getBoundingClientRect().left);
  const R = Math.round(btns.length ? Math.max(...btns.map((b) => b.getBoundingClientRect().right)) : hr.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth));
  const headBtnH = btns.length ? Math.round(btns[btns.length - 1].getBoundingClientRect().height) : null;
  const bars = [...z.querySelectorAll('.flash')].map((b) => {
    const ctl = [...b.querySelectorAll(':scope > .fl-acts > button')];
    const last = ctl[ctl.length - 1];
    return { cls: b.className, l: Math.round(b.querySelector(':scope > svg').getBoundingClientRect().left), r: Math.round(last.getBoundingClientRect().right), h: Math.round(b.getBoundingClientRect().height), bh: ctl.map((c) => Math.round(c.getBoundingClientRect().height)), bw: Math.round(last.getBoundingClientRect().width), x: last.classList.contains('fl-x') };
  });
  return { L, R, headBtnH, headH: Math.round(hr.height), bars };
})()`;
const SETTLE = 'document.fonts.ready.then(() => { document.getAnimations().forEach((a) => a.finish()); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))); })';
// the dashboard routes a hash change only once its first data is in (a click on Inbox before it opens no
// Threads), so it is ready with its zone and its DATA
const DASH_READY = "document.getElementById('flashes') && typeof DATA !== 'undefined' && !!DATA";

async function boot(t) {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-flash-measure-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const HUB = PORTS + 2;
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(HUB), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (/^DEVTEAM_/.test(k) && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'].includes(k) && !/^DEVTEAM_TEST_/.test(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'flash');
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  await serverUp(`http://127.0.0.1:${HUB}/`);
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  // the dashboard without #overview: a load event after the first data scrolls Chrome to the shown section (kit-1464)
  return { p, dashUrl: `http://127.0.0.1:${port}/`, hubUrl: `http://127.0.0.1:${HUB}/#overview` };
}
async function open(p, url, ready) {
  await p.send('Page.navigate', { url });
  await until(() => p.ev(`document.readyState === 'complete' && typeof flash === 'function' && !!(${ready})`).catch(() => false), `${url} ready`);
}
const size = (p, w, h) => p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
const theme = (p, th) => p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: th }] });

test('flash A5: on both pages, every bar lines up with its header to the pixel, with the header\'s 28 px buttons (1 and 3 flashes, list closed and open, three sizes, Threads open and closed, both themes)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { p, dashUrl, hubUrl } = await boot(t);
  const off = [];
  let n = 0;
  const check = (where, m, bars) => {
    assert.equal(m.bars.length, bars, `${where}: ${bars} bar(s) drawn`);
    for (const b of m.bars) {
      n++;
      if (b.l !== m.L) off.push(`${where} ${b.cls}: icon left ${b.l}, title left ${m.L}`);
      if (b.r !== m.R) off.push(`${where} ${b.cls}: last control right ${b.r}, header right ${m.R}`);
      for (const h of b.bh) if (h !== 28) off.push(`${where} ${b.cls}: a button ${h}px tall, not 28`);
      if (m.headBtnH !== null && b.bh.some((h) => h !== m.headBtnH)) off.push(`${where} ${b.cls}: buttons ${b.bh} vs the header's ${m.headBtnH}`);
      if (b.x && b.bw !== 28) off.push(`${where} ${b.cls}: × is ${b.bw}px wide, not 28`);
      if (m.hub && b.h !== m.headH) off.push(`${where} ${b.cls}: bar ${b.h}px tall, the hub header ${m.headH}`);
      if (!m.hub && b.h !== 49) off.push(`${where} ${b.cls}: bar ${b.h}px tall, not --bar-h 49`);
    }
  };
  // the dashboard
  await open(p, dashUrl, DASH_READY);
  for (const th of THEMES) {
    await theme(p, th);
    for (const [w, h] of SIZES) {
      await size(p, w, h);
      for (const threads of [false, true]) {
        await p.ev(`(() => { if (document.body.classList.contains('threads-open') !== ${threads}) document.getElementById(${JSON.stringify(threads ? 'inbox-btn' : 'th-close')}).click(); return true; })()`);
        // the class comes with the route, which runs from the click's queued hashchange: waited for, not read at once
        await until(() => p.ev(`document.body.classList.contains('threads-open') === ${threads}`).catch(() => false), `Threads ${threads ? 'open' : 'closed'}`);
        await p.ev(SETTLE);
        for (const [name, k, isOpen] of STATES) {
          await p.ev(SHOW(k, isOpen));
          await p.ev(SETTLE);
          const m = await p.ev(MEASURE({ head: '.pagebar', title: '.pagebar h1', btns: '#inbox-btn' }));
          check(`dashboard ${th} ${w}x${h} threads ${threads ? 'open' : 'closed'} ${name}`, m, k === 1 ? 1 : isOpen ? 4 : 1);
        }
      }
    }
  }
  // the hub, with the project's tab in its strip: first as it loads, with no resize after (its tabs come
  // after bindFlash), then at each size
  await size(p, 1440, 900);
  await open(p, hubUrl, "document.querySelector('#tabs .tab')");
  await p.ev(SHOW(1, false));
  await p.ev(SETTLE);
  check('hub at load, no resize', { ...(await p.ev(MEASURE({ head: 'body > header', title: '#tabs .tab' }))), hub: true }, 1);
  for (const th of THEMES) {
    await theme(p, th);
    for (const [w, h] of SIZES) {
      await size(p, w, h);
      for (const [name, k, isOpen] of STATES) {
        await p.ev(SHOW(k, isOpen));
        await p.ev(SETTLE);
        const m = { ...(await p.ev(MEASURE({ head: 'body > header', title: '#tabs .tab' }))), hub: true };
        check(`hub ${th} ${w}x${h} ${name}`, m, k === 1 ? 1 : isOpen ? 4 : 1);
      }
    }
  }
  assert.ok(n >= 2 * 3 * 2 * 6 + 2 * 3 * 6, `every state measured (${n} bars)`);
  assert.deepEqual(off, [], 'every bar lines up');
});

test('flash A6: the zone keeps its place and covers nothing, sits between the page bar and the nav strip at 720x800, keeps a focused field in place, caps its list at 30vh; the toast is the chip', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { p, dashUrl, hubUrl } = await boot(t);
  const R = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), h: Math.round(r.height) }; })()`;
  await open(p, dashUrl, DASH_READY);
  // the page writes #overview into its own URL as it first routes; when its deferred scripts are still loading then,
  // Chrome scrolls to that section as parsing ends (kit-1869, the page's to fix). open returns after that: back to the top
  await p.ev('(window.scrollTo(0, 0), true)');
  await theme(p, 'light');
  // pushes down, covering nothing: the page starts where the zone ends, and the zone is what's on top of its own box
  for (const [w, h] of [[1440, 900], [720, 800], [390, 844]]) {
    await size(p, w, h);
    for (const [name, k, isOpen] of STATES) {
      await p.ev(SHOW(k, isOpen));
      await p.ev(SETTLE);
      const bar = await p.ev(R('.pagebar')), z = await p.ev(R('#flashes')), pg = await p.ev(R('main.page'));
      const where = `${w}x${h} ${name}`;
      assert.equal(z.top, bar.bottom, `${where}: the zone starts under the page bar`);
      assert.ok(z.h >= 49, `${where}: the zone has its bars (${z.h}px)`);
      if (w > 900) assert.equal(pg.top, z.bottom, `${where}: the page starts where the zone ends`);
      else {
        const side = await p.ev(R('.side'));
        assert.equal(side.top, z.bottom, `${where}: the nav strip sits right under the zone`);
        assert.ok(pg.top >= side.bottom, `${where}: the page starts under the nav strip`);
      }
      const hit = await p.ev(`(() => { const z = document.getElementById('flashes').getBoundingClientRect(); const e = document.elementFromPoint(z.left + z.width / 2, z.bottom - 3); return !!e && document.getElementById('flashes').contains(e); })()`);
      assert.ok(hit, `${where}: nothing covers the zone`);
    }
  }
  // scrolled down, the zone stays under the page bar, the nav strip (at 900 px and below) stays under the zone,
  // and nothing covers the zone: --flash-h follows the zone once its bar has opened
  await p.ev("(() => { const pad = document.createElement('div'); pad.id = 'fl-tall'; pad.style.height = '4000px'; document.querySelector('main.page').append(pad); return true; })()");
  for (const [w, h] of [[1440, 900], [720, 800]]) {
    await size(p, w, h);
    await p.ev("(unflash('*'), window.scrollTo(0, 0), true)");
    await p.ev(SETTLE);
    // a real open: the bar's slide runs its course, nothing finished by hand
    await p.ev("(flash({ key: 's1', tone: 'error', text: 'Could not load the dashboard data.' }), new Promise((r) => setTimeout(() => r(true), 600)))");
    await p.ev('(window.scrollTo(0, 1500), new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))))');
    const bar = await p.ev(R('.pagebar')), z = await p.ev(R('#flashes'));
    const where = `${w}x${h} scrolled`;
    assert.ok(await p.ev('window.scrollY > 0'), `${where}: the page scrolled`);
    assert.equal(z.top, bar.bottom, `${where}: the zone stays under the page bar`);
    assert.equal(z.h, 49, `${where}: the zone is its bar's height`);
    if (w <= 900) assert.equal((await p.ev(R('.side'))).top, z.bottom, `${where}: the nav strip stays under the zone`);
    const hit = await p.ev(`(() => { const z = document.getElementById('flashes').getBoundingClientRect(); const e = document.elementFromPoint(z.left + 40, z.top + z.height / 2); return !!e && document.getElementById('flashes').contains(e); })()`);
    assert.ok(hit, `${where}: nothing covers the zone`);
  }
  await p.ev("(document.getElementById('fl-tall').remove(), unflash('*'), window.scrollTo(0, 0), true)");
  // the controls, pressed for real: × on a warning, Dismiss all, the summary by keyboard, Details, the action
  await size(p, 1440, 900);
  let ran = 0;
  await p.ev("(window.__ran = 0, flash({ key: 'c1', tone: 'warning', text: 'Showing data from 14:02.', more: 'the stack', action: { label: 'Retry', run: () => { window.__ran++; } } }), true)");
  await p.ev(SETTLE);
  await p.click('#flashes .flash [data-fl="more"]');
  assert.ok(await p.ev("!!document.querySelector('#flashes pre.fl-more')"), 'Details opens the longer text');
  await p.click('#flashes .flash [data-fl="run"]');
  ran = await p.ev('window.__ran');
  assert.equal(ran, 1, 'the action button runs the action');
  await p.click('#flashes .flash [data-fl="x"]');
  assert.equal(await p.ev("document.querySelectorAll('#flashes .flash').length"), 0, '× takes the warning away');
  assert.equal(await p.ev("flash({ key: 'c1', tone: 'warning', text: 'again' })"), null, 'and its key stays dismissed');
  await p.ev("(unflash('*'), ['a', 'b', 'c'].forEach((k) => flash({ key: 'd' + k, tone: 'info', text: k })), true)");
  await p.ev(SETTLE);
  await p.ev("(document.querySelector('#flashes [data-fl=\"list\"]').focus(), true)");
  await p.key('Enter');
  assert.equal(await p.ev("document.querySelector('#flashes [data-fl=\"list\"]').getAttribute('aria-expanded')"), 'true', 'Enter on the summary opens the list');
  assert.equal(await p.ev("document.activeElement.dataset.fl"), 'list', 'and the summary keeps the focus');
  await p.click('#flashes [data-fl="all"]');
  assert.equal(await p.ev("document.querySelectorAll('#flashes .flash').length"), 0, 'Dismiss all takes them all away');
  await p.ev("(unflash('*'), true)");
  // Undo, pressed for real: its run is called and the toast leaves
  await p.ev("(() => { const q = toastState(); while (q.current()) q.leave(); window.__undone = 0; toast('Thread resolved', { undo: { run: () => { window.__undone++; } } }); return new Promise((r) => setTimeout(() => r(true), 400)); })()");
  await p.click('#toasts .tt-undo');
  await p.ev('new Promise((r) => setTimeout(() => r(true), 400))');
  assert.equal(await p.ev('window.__undone'), 1, 'Undo runs');
  assert.equal(await p.ev("document.querySelectorAll('#toasts .toast').length"), 0, 'and the toast leaves');
  // a focused field below the zone keeps its place on the screen, scrolled or at the top
  await size(p, 1440, 900);
  await p.ev(`(() => { unflash('*'); const pad = document.createElement('div'); pad.id = 'fl-pad'; pad.style.height = '3000px'; const f = document.createElement('textarea'); f.id = 'fl-field'; document.querySelector('main.page').prepend(f); document.querySelector('main.page').append(pad); return true; })()`);
  for (const scrolled of [0, 600]) {
    await p.ev(`(() => { unflash('*'); window.scrollTo(0, ${scrolled}); const f = document.getElementById('fl-field'); f.style.marginTop = '${scrolled ? 900 : 120}px'; f.focus(); return true; })()`);
    await p.ev(SETTLE);
    const y0 = (await p.ev(R('#fl-field'))).top;
    await p.ev("(flash({ key: 'f1', tone: 'error', text: 'Not saved:', detail: 'a reason.' }), true)");
    await p.ev(SETTLE);
    const y1 = (await p.ev(R('#fl-field'))).top;
    assert.equal(await p.ev("document.activeElement.id"), 'fl-field', 'the field keeps its focus');
    assert.equal(y1, y0, `the focused field keeps its viewport y (scrolled ${scrolled}): ${y0} → ${y1}`);
  }
  await p.ev("(() => { unflash('*'); document.getElementById('fl-field').remove(); document.getElementById('fl-pad').remove(); window.scrollTo(0, 0); return true; })()");
  // the list: at most four bars and at most 30vh, scrolling past that
  for (const [w, h] of [[1440, 900], [1440, 500], [390, 844]]) {
    await size(p, w, h);
    await p.ev(`(() => { unflash('*'); for (let i = 0; i < 12; i++) flash({ key: 'l' + i, tone: 'warning', text: 'message ' + i }); document.querySelector('#flashes [data-fl="list"]').click(); return true; })()`);
    await p.ev(SETTLE);
    const l = await p.ev(R('#flashes .fl-list'));
    const cap = Math.min(4 * 49, Math.floor(0.3 * h));
    assert.ok(l.h <= cap + 1 && l.h >= cap - 1, `${w}x${h}: the list is ${l.h}px, at most min(4 bars, 30vh) = ${cap}`);
    assert.ok(await p.ev("document.querySelector('#flashes .fl-list').scrollHeight > document.querySelector('#flashes .fl-list').clientHeight"), 'and scrolls past it');
  }
  await p.ev("(unflash('*'), true)");
  // the toast: bottom centre, 30 px, padding 0 14px, fully round, --fg on --bg in both themes, starting 56 px low; Undo underlined in the chip's colour
  await size(p, 1440, 900);
  for (const th of THEMES) {
    await theme(p, th);
    const got = await p.ev(`(() => {
      const q = toastState(); while (q.current()) q.leave();
      toast('Thread resolved', { undo: { run: () => {} } });
      return new Promise((r) => setTimeout(() => {
        const el = document.querySelector('#toasts .toast');
        const kf = el.getAnimations().map((a) => a.effect.getKeyframes()).find((k) => k.length);
        el.getAnimations().forEach((a) => a.finish());
        const cs = getComputedStyle(el), b = el.getBoundingClientRect();
        const probe = document.createElement('i'); probe.style.cssText = 'color: var(--fg); background-color: var(--bg)'; document.body.append(probe);
        const pc = getComputedStyle(probe), fg = pc.color, bg = pc.backgroundColor; probe.remove();
        const u = getComputedStyle(el.querySelector('.tt-undo'));
        r({ cx: Math.round(b.left + b.width / 2), bottom: Math.round(b.bottom), h: Math.round(b.height), pad: cs.padding, radius: parseFloat(cs.borderTopLeftRadius), bgc: cs.backgroundColor, color: cs.color, fg, bg, from: kf && kf[0].transform, uLine: u.textDecorationLine, uColor: u.color, iw: document.documentElement.clientWidth, ih: document.documentElement.clientHeight });
      }, 50));
    })()`);
    assert.ok(Math.abs(got.cx - got.iw / 2) <= 1, `${th}: the toast is centred in the viewport less any scrollbar (${got.cx} of ${got.iw})`);
    assert.equal(got.bottom, got.ih - 24, `${th}: 24 px above the bottom`);
    assert.equal(got.h, 30, `${th}: 30 px tall`);
    assert.equal(got.pad, '0px 14px', `${th}: padding 0 14px`);
    assert.ok(got.radius >= got.h / 2, `${th}: fully round (${got.radius})`);
    assert.equal(got.bgc, got.fg, `${th}: its background is --fg`);
    assert.equal(got.color, got.bg, `${th}: its text is --bg`);
    assert.equal(got.from, 'translateY(56px)', `${th}: it starts 56 px low`);
    assert.match(got.uLine, /underline/, `${th}: Undo is underlined`);
    assert.equal(got.uColor, got.color, `${th}: in the chip's text colour`);
  }
  // the hub: the zone under its header pushes the frames down
  await open(p, hubUrl, "document.getElementById('flashes')");
  for (const [w, h] of SIZES) {
    await size(p, w, h);
    await p.ev(SHOW(3, true));
    await p.ev(SETTLE);
    const hd = await p.ev(R('body > header')), z = await p.ev(R('#flashes')), m = await p.ev(R('main#frames'));
    assert.equal(z.top, hd.bottom, `hub ${w}x${h}: the zone starts under the header`);
    assert.equal(m.top, z.bottom, `hub ${w}x${h}: the frames start where the zone ends`);
  }
});

// flash@2 (kit-1479): a live zone is one bar tall with no message, a strip in its header's background and blur
// with a line under it; a zone that isn't live holds no height; a system theme flip recolours the strip (C5)
test('flash@2: each live zone is one bar, empty, in its header\'s background and blur; a dead zone is 0 tall; a theme flip recolours it', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { p, dashUrl, hubUrl } = await boot(t);
  // a zone's height and line, and its background and blur against its header's
  const STRIP = (zone, head) => `(() => {
    const z = document.querySelector(${JSON.stringify(zone)}), h = document.querySelector(${JSON.stringify(head)});
    const zc = getComputedStyle(z), hc = getComputedStyle(h);
    return { h: Math.round(z.getBoundingClientRect().height), headH: Math.round(h.getBoundingClientRect().height), line: zc.borderBottomWidth, bars: z.querySelectorAll('.flash').length, bg: zc.backgroundColor, headBg: hc.backgroundColor, blur: zc.backdropFilter, headBlur: hc.backdropFilter };
  })()`;
  const strip = async (where, zone, head, h = 49) => {
    const s = await p.ev(STRIP(zone, head));
    assert.equal(s.bars, 0, `${where}: no message`);
    assert.equal(s.h, h, `${where}: the zone is one bar tall with no message (${s.h}px)`);
    assert.equal(s.line, '1px', `${where}: a line under it`);
    assert.equal(s.bg, s.headBg, `${where}: its background is its header's`);
    assert.equal(s.blur, s.headBlur, `${where}: its blur is its header's`);
    return s;
  };
  const threads = async (on) => {
    await p.ev(`(() => { if (document.body.classList.contains('threads-open') !== ${on}) document.getElementById(${JSON.stringify(on ? 'inbox-btn' : 'th-close')}).click(); return true; })()`);
    await until(() => p.ev(`document.body.classList.contains('threads-open') === ${on}`).catch(() => false), `Threads ${on ? 'open' : 'closed'}`);
    await p.ev(SETTLE);
  };
  await open(p, dashUrl, DASH_READY);
  await theme(p, 'light');
  await p.ev("(unflash('*'), true)");
  for (const [w, h] of [[1440, 900], [720, 800]]) {
    await size(p, w, h);
    await p.ev(SETTLE);
    await strip(`page zone ${w}x${h}`, '#flashes', '.pagebar');
    assert.equal(await p.ev("getComputedStyle(document.querySelector('.shell')).getPropertyValue('--flash-h').trim()"), '49px', `${w}x${h}: --flash-h is the strip's height`);
  }
  // the theme flips: the strip takes the page bar's new background
  await size(p, 1440, 900);
  const light = await strip('page zone, light', '#flashes', '.pagebar');
  await theme(p, 'dark');
  await p.ev(SETTLE);
  const dark = await strip('page zone, dark', '#flashes', '.pagebar');
  assert.notEqual(dark.headBg, light.headBg, 'the page bar\'s background changed with the theme');
  await theme(p, 'light');
  await p.ev(SETTLE);
  // the peek's zone, under the drawer head
  await p.ev("(location.hash = '#file?path=docs/devteam/project/settings.md', true)");
  await until(() => p.ev("document.body.classList.contains('peek-open') && !document.getElementById('drawer').hidden").catch(() => false), 'the peek');
  await p.ev(SETTLE);
  await strip('peek zone', '#peek-flashes', '#drawer .drawer-head');
  await p.ev("(location.hash = '#overview', true)");
  await until(() => p.ev("!document.body.classList.contains('peek-open')").catch(() => false), 'the peek closed');
  // Threads' zone: live (one bar) at 720 with Threads open, dead (0 tall) at 1440
  await size(p, 720, 800);
  await threads(true);
  await strip('Threads zone 720x800', '#th-flashes', '#threads .threads-head');
  await size(p, 1440, 900);
  await p.ev(SETTLE);
  assert.equal(await p.ev("Math.round(document.getElementById('th-flashes').getBoundingClientRect().height)"), 0, 'Threads zone at 1440: not live, 0 tall');
  await threads(false);
  // the hub: the zone is its header row's height, in the header's background
  await open(p, hubUrl, "document.getElementById('flashes')");
  await p.ev("(unflash('*'), true)");
  await p.ev(SETTLE);
  const s = await p.ev(STRIP('#flashes', 'body > header'));
  assert.ok(s.headH >= 40, `the hub's header row has its height (${s.headH}px)`);
  await strip('hub zone', '#flashes', 'body > header', s.headH);
});
