'use client';
// kit-989: data's client code (spec, The boot). Its top level runs once when its chunk loads in the browser and
// registers data's 10 COMPAT globals: each the binding data's own modules use (window.load is the function the poll
// passes to setInterval). expose() registers nothing on the server. DataClient renders nothing; its one effect runs
// bootData() once, behind this module's flag, so a remount (development's double effect) adds no second listener. Below,
// the page's lets the tests read, each a window getter and setter over dataState; HERE is a kit-1110 carry-over
// (test/dashboard-tab-bars.test.mjs:210; APPS.md, the threads-panel list's kit-1110 line). promptCount is a kit-1116
// carry-over (test/inbox-feed.test.mjs:243 calls it in the page; APPS.md, the kit-1116 line).
import { useEffect } from 'react';
import { expose } from '../../shared/compat';
import { PRESS_HOLD } from '../../lib/data-hold';
import { hubRoute } from '../../lib/hub-route';
import { shell } from '../shell/state';
import { tState } from '../thread';
import { threadsPanelState } from '../threads-panel/state';
import { afterPress, bootData, drawHeld, drawOrHold, inboxCount, inboxTitle, load, promptCount } from './boot';
import { wireHubCounts } from './hub-counts';
import { answerPress, press, redrawNow } from './press';
import { failQueue, failWho, flushFailures, reportFailure } from './failures';
import { render } from './render';
import { hideDrawer, route, showTab } from './router';
import { dataState } from './state';
import { viewerBoot } from './viewer';
import { avHandOver } from '../viewer/notes';

expose('drawHeld', drawHeld);
expose('hideDrawer', hideDrawer);
expose('inboxCount', inboxCount);
expose('load', load);
expose('press', press);
expose('promptCount', promptCount);
expose('redrawNow', redrawNow);
expose('render', render);
expose('route', route);
expose('showTab', showTab);
expose('viewerBoot', viewerBoot);

// kit-1450: a carry-over, not a COMPAT global: test/flash-dashboard-load.test.mjs:238 (:249 in its apps tree copy)
// calls it in the page (APPS.md, the kit-1450 line)
expose('drawOrHold', drawOrHold);
// kit-1768: a carry-over, not a COMPAT global: test/hub-phone-fresh.test.mjs calls it in the page, with INBOX_D (below)
expose('inboxTitle', inboxTitle);
// kit-1706: carry-overs, not COMPAT globals: test/flash-review-threads.test.mjs calls them in the page (APPS.md, the
// kit-1706 line)
expose('reportFailure', reportFailure);
expose('flushFailures', flushFailures);
expose('failQueue', failQueue);
expose('failWho', failWho);

// kit-1768: what hubCountsPost reads of the page (hub-counts.ts imports nothing)
wireHubCounts({ hubRoute, shell, threadsPanelState, tState: (t: any) => tState(t), inboxCount: () => inboxCount() });
// kit-1664: a carry-over, not a COMPAT global: test/flash-not-saved.test.mjs's press-held subtests call it in the page
// (kit-1650; APPS.md, the kit-1664 line)
expose('afterPress', afterPress);
// kit-1782: carry-overs, not COMPAT globals: test/flash-not-saved.test.mjs calls both in the page (APPS.md, the kit-1782
// line); avHandOver is the viewer's notes', registered here beside press, whose answer that test checks
expose('answerPress', answerPress);
expose('avHandOver', avHandOver);
// kit-1664: index.html's top-level `const PRESS_HOLD` (lib/data-hold.ts), read by the same subtests; a const's assignment throws
if (typeof window !== 'undefined') Object.defineProperty(window, 'PRESS_HOLD', { get: () => PRESS_HOLD, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });

let booted = false; // bootData() has run

export default function DataClient(): null {
  useEffect(() => {
    if (booted) return;
    booted = true;
    bootData();
  }, []);
  return null;
}
// index.html's top-level `let ROUTED` (index.html:8053), read by test/dashboard.viewer.test.mjs
if (typeof window !== 'undefined') Object.defineProperty(window, 'ROUTED', { get: () => dataState.ROUTED, set: (v: any) => { dataState.ROUTED = v; }, configurable: false });
// index.html's top-level `let RAW` (index.html:8231), read by test/dashboard-inbox-panel.test.mjs
if (typeof window !== 'undefined') Object.defineProperty(window, 'RAW', { get: () => dataState.RAW, set: (v: any) => { dataState.RAW = v; }, configurable: false });
// index.html's top-level `let HELD` (index.html:12451), read by test/dashboard.presses.test.mjs
if (typeof window !== 'undefined') Object.defineProperty(window, 'HELD', { get: () => dataState.HELD, set: (v: any) => { dataState.HELD = v; }, configurable: false });
// index.html's top-level `const PRESSES` (index.html:8234), read by test/dashboard.viewer.test.mjs; a const's assignment throws
if (typeof window !== 'undefined') Object.defineProperty(window, 'PRESSES', { get: () => dataState.PRESSES, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
// index.html's top-level `let TAB` (index.html:8181), read by test/dashboard-overview-goals.test.mjs
if (typeof window !== 'undefined') Object.defineProperty(window, 'TAB', { get: () => dataState.TAB, set: (v: any) => { dataState.TAB = v; }, configurable: false });
// index.html's top-level `let HERE` (index.html:8163), read by test/dashboard-tab-bars.test.mjs:210 (kit-1110 carry-over)
if (typeof window !== 'undefined') Object.defineProperty(window, 'HERE', { get: () => dataState.HERE, set: (v: any) => { dataState.HERE = v; }, configurable: false });
// index.html's top-level `let INBOX_D`, read by test/hub-phone-fresh.test.mjs (kit-1768 carry-over)
if (typeof window !== 'undefined') Object.defineProperty(window, 'INBOX_D', { get: () => shell.INBOX_D, set: (v: any) => { shell.INBOX_D = v; }, configurable: false });
// kit-1772: index.html's top-level `let HUB_BASE = null, HUB_ORIGIN = null` (:18999), read by test/dashboard-hub-route.test.mjs; lib/hub-route.ts keeps them
if (typeof window !== 'undefined') Object.defineProperty(window, 'HUB_BASE', { get: () => hubRoute.HUB_BASE, set: (v: any) => { hubRoute.HUB_BASE = v; }, configurable: false });
if (typeof window !== 'undefined') Object.defineProperty(window, 'HUB_ORIGIN', { get: () => hubRoute.HUB_ORIGIN, set: (v: any) => { hubRoute.HUB_ORIGIN = v; }, configurable: false });
