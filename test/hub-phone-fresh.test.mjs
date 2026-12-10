// kit-286: on a phone the hub's tab counts match the dashboard. The hub draws again at once when its page is
// shown again (visibilitychange to visible) and on a pageshow that restores it from the back-forward cache, not
// only on its 10 s timer; and a project's dashboard in the hub's frame tells the hub its Inbox number and open
// threads (hub-counts), which its tab shows at once, taken from that frame on its origin only.
// Headless Chrome on the real hub.html. The hub's own 10 s timer is dropped in every check (a script run before
// the page's own), so a tab that changes can only have changed by the path under test. Visibility is the test's:
// document.visibilityState is made the test's to set, and visibilitychange is dispatched, as a phone's browser
// does when the app comes back (headless Chrome never hides a page by itself); a restore's pageshow likewise.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PORTS } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { defer, hello } from './lib/hub-overview-fixture.mjs';
import { fixtureHub, tabOf } from './lib/hub-overview-chrome-fixture.mjs';

const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 };
const HUB_PORT = PORTS + 2;
// a wait of 20 s at most (lib/kit's until waits 120 s): a step that never comes fails well inside CI's per-file limit
async function until(f, what = 'the condition', ms = 20000) {
  const end = Date.now() + ms;
  for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) assert.fail(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 100)); }
}

// Run in the hub's own document before its script (never in a frame): the 10 s draw timer dropped (matched by its
// delay, as the apps port keeps it: apps/dashboard/APPS.md, The poll), visibility the
// test's to set, a restore's pageshow at hand, and the counts a tab showed kept (__seen, once WATCH runs).
const BEFORE = `if (window === window.top) {
  const si = window.setInterval;
  window.setInterval = function (f, ms, ...a) { if (ms === 10000) return 0; return si.call(this, f, ms, ...a); };
  let vis = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => vis === 'hidden' });
  window.__show = (v) => { vis = v ? 'visible' : 'hidden'; document.dispatchEvent(new Event('visibilitychange')); return true; };
  window.__restore = () => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); return true; };
  window.__seen = [];
  window.__drawn = 0;
}`;
// after the load: every draw counted as it ends, whoever calls it (draw is the hub script's global function)
const WRAP_DRAW = `(() => { if (window.__wrapped) return true; const d = window.draw; window.draw = async function (...a) { try { return await d.apply(this, a); } finally { window.__drawn++; } }; window.__wrapped = true; return true; })()`;

// Chrome on a hub URL, at a phone's size, with BEFORE in place
async function hubOpen(t, url) {
  const chrome = await openChrome();
  defer(t, () => chrome.close());
  const p = await chrome.newPage();
  defer(t, () => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: BEFORE });
  await p.send('Page.navigate', { url });
  p.until = (what, expr, ms) => until(() => p.ev(expr).catch(() => false), what, ms);
  return p;
}
// a project's tab, as numbers: its red questions and its threads ('' where it shows none)
const countsOf = (name) => `(() => { const t = ${tabOf(name)}; if (!t) return null; return JSON.stringify({ q: t.querySelector('.n.q')?.textContent ?? '', th: t.querySelector('.n.th')?.textContent ?? '' }); })()`;
const shows = (name, q, th = '') => `${countsOf(name)} === ${JSON.stringify(JSON.stringify({ q: String(q), th: String(th) }))}`;
// every count that project's tab showed from now on, in window.__seen
const WATCH = (name) => `(() => { const look = () => { const v = ${countsOf(name)}; if (v && window.__seen.at(-1) !== v) window.__seen.push(v); }; new MutationObserver(look).observe(document.getElementById('tabs'), { subtree: true, childList: true, characterData: true }); look(); return true; })()`;
const seenQ = `JSON.stringify([...new Set(window.__seen.map((v) => JSON.parse(v).q))])`;
// a message posted to the hub from a frame, as a dashboard posts it
const post = (msg) => `(parent.postMessage(${JSON.stringify(msg)}, '*'), true)`;
const counts = (inbox, threads = { you: 0, waiting: 0, ready: 0 }) => ({ devteam: 'hub-counts', inbox, threads });

test('V1: the hub draws again at once when its page is shown again, not on its 10 s timer', CHROME, async (t) => {
  const F = await fixtureHub(t, { ports: [] });
  F.setList([hello('alpha', 1, { inbox: 1 })]);
  const p = await hubOpen(t, F.url('/'));
  await p.until("alpha's tab at 1", shows('alpha', 1));
  await p.ev('window.__show(false)');
  F.setList([hello('alpha', 1, { inbox: 3 })]);
  await p.ev('window.__show(true)');
  await p.until("V1 alpha's tab at 3 once the page is shown again", shows('alpha', 3));
});

test('V2: the hub draws again at once on a pageshow that restores it from the back-forward cache', CHROME, async (t) => {
  const F = await fixtureHub(t, { ports: [] });
  F.setList([hello('alpha', 1, { inbox: 1 })]);
  const p = await hubOpen(t, F.url('/'));
  await p.until("alpha's tab at 1", shows('alpha', 1));
  F.setList([hello('alpha', 1, { inbox: 4 })]);
  await p.ev('window.__restore()');
  await p.until("V2 alpha's tab at 4 after the restore's pageshow", shows('alpha', 4));
});

