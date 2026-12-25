// What the Threads panel's test files share (kit-226 split test/dashboard-threads-sidebar.test.mjs): the dashboard and Chrome on a threads fixture, and the page reads.
import assert from 'node:assert/strict';
import { dashboardOnFreePort } from './kit.mjs';
import { cleanup, endIfGone, firstLoad, openChrome } from './chrome.mjs';

// A wait on a condition in the page (this file's own copy of dashboard.test.mjs's soonIn): an
// evaluation that throws is "not yet", unless the page's connection closed, which ends the wait; timed
// out, it says where the tab is and the last error.
export const soonIn = (p, ms = 30000, server = null) => async (expr, what) => {
  const end = Date.now() + ms;
  for (;;) {
    let v, err = null;
    try { v = await p.ev(expr); } catch (e) { endIfGone(e, what); err = e; }
    if (v) return v;
    if (Date.now() > end) {
      const at = await p.ev('[location.href, document.title, document.readyState]').catch((e) => e.message);
      assert.fail(`timed out: ${what}; the tab is at ${JSON.stringify(at)}${err ? `; last: ${err.message}` : ''}${server ? `; the server said, last: ${JSON.stringify(String(server()).slice(-600))}` : ''}`);
    }
    await new Promise((r) => setTimeout(r, 50));
  }
};
// The page polls every 10 s; here every 300 ms. A test can hold back every /api/threads answer, read
// now, until it lets each go (__threadsQueue, as dashboard.test.mjs's POLL_FAST has it). Each read of
// the threads that has come back sets __threadsRead to when it did.
export const POLL_FAST = `(() => {
  const si = window.setInterval;
  window.setInterval = (f, ms, ...a) => si(f, ms === 10000 ? 300 : ms, ...a);
  const rf = window.fetch;
  window.fetch = async (u, o) => {
    if (String(u).startsWith('/api/threads') && window.__threadsQueue) { const r = await rf(u, { ...o, signal: undefined }); await new Promise((go) => window.__threadsQueue.push(go)); window.__threadsRead = Date.now(); return r; }
    if (String(u).startsWith('/api/threads')) { const r = await rf(u, o); window.__threadsRead = Date.now(); return r; }
    return rf(u, o);
  };
})()`;
// Resolves after two frames: whatever an event handler set has been drawn.
// True once an element's box reads the same twice running (soon's polls are 50 ms apart): after a resize the
// page can still be settling, and a click at a box read a moment before lands beside it.
export const STEADY = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const r = e.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const was = (window.__steady ||= {})[${JSON.stringify(sel)}]; window.__steady[${JSON.stringify(sel)}] = k; return was === k; })()`;
export const FRAMES = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))';
export const goalArgs = (title, priority, from) => ['goal', 'add', '--title', title, '--outcome', 'admins pay alone', '--measure', 'self-serve share', '--target', '80', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'enterprise invoicing', '--preconditions', 'cards work', 'prices defined', '--priority', String(priority), '--from', from];
export const idOf = (out) => out.split('\n')[0].trim();

// A fixture's dashboard and a Chrome tab on it at 1440x900.
export async function open(t, F, hash) {
  const later = cleanup(t);
  later(() => F.done());
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  later(() => dash.stop());
  const { chrome, p, size, soon } = await firstLoad(t, async () => {
    const chrome = await openChrome();
    later(() => chrome.close());
    const p = await chrome.newPage();
    later(() => p.close());
    await p.send('Page.enable');
    await p.send('Runtime.enable');
    const size = (width, height) => p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await size(1440, 900);
    // knobs for widening races, each doing nothing unless set:
    // DEVTEAM_TEST_CPU_THROTTLE=n runs the page n times slower, as on a loaded runner
    if (process.env.DEVTEAM_TEST_CPU_THROTTLE) await p.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.DEVTEAM_TEST_CPU_THROTTLE) });
    // DEVTEAM_TEST_SLIDE_MS=ms makes every slide (--dur) that long
    if (process.env.DEVTEAM_TEST_SLIDE_MS) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `document.addEventListener('DOMContentLoaded', () => document.documentElement.style.setProperty('--dur', '${Number(process.env.DEVTEAM_TEST_SLIDE_MS)}ms'))` });
    // DEVTEAM_TEST_CLICK_GAP_MS=ms waits that long between a click's aim and its press, so anything that moves meanwhile is missed
    if (process.env.DEVTEAM_TEST_CLICK_GAP_MS) {
      const gap = Number(process.env.DEVTEAM_TEST_CLICK_GAP_MS);
      p.click = async (sel) => { const at = await p.at(sel); await new Promise((r) => setTimeout(r, gap)); await p.clickAt(at.x, at.y); };
    }
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: POLL_FAST });
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/${hash}` });
    const soon = soonIn(p, 30000, () => dash.out());
    // and loaded (kit-784): until the load event, Chrome makes a script's hash change with no user gesture (every
    // p.ev here) replace the entry rather than add one, so a Back or a close after it would land off the page
    await soon('document.readyState === "complete" && typeof DATA === "object" && DATA !== null && TL.have > 0', 'the page and its threads read');
    return { chrome, p, size, soon };
  });
  // a reload: the old document marked, then a new one (without the mark) with its data and threads read
  const reload = async () => {
    await p.ev('window.__old = true; void 0');
    await p.send('Page.reload');
    // and loaded, as the visit (kit-784)
    await soon('!window.__old && document.readyState === "complete" && typeof DATA === "object" && DATA !== null && TL.have > 0', 'the page reloaded and read');
  };
  return { p, soon, size, reload, chrome, port, dash };
}

// kit-89 T3: the panel's state in history, under a peek, over a reload and remembered (spec §2.5, §2.9).
export const IS_OPEN = "document.body.classList.contains('threads-open')";
export const AT_REST = `(${IS_OPEN} && getComputedStyle(document.getElementById('threads')).transform === 'none')`;
export const ROW = (id) => `document.querySelector('#tl-list [data-tl-open="${id}"]')`;
export const CARD = "document.getElementById('tl-card')";
export const IN_PANEL = (id) => `(!!document.querySelector('#th-card-slot > #tl-card.in-panel') && !${CARD}.hidden && ${CARD}.dataset.key === '${id}')`;
export const FLOATING = (id) => `(${CARD}.parentElement?.id === 'tl' && !${CARD}.hidden && !${CARD}.classList.contains('in-panel') && ${CARD}.dataset.key === '${id}')`;
export const STORE = "localStorage.getItem('devteam.threads.open')";
