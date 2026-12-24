'use client';
// kit-1004: threads-panel's client code. Its top level runs once when its chunk loads in the browser: it wires the two
// lib modules (./wire) and registers threads-panel's 24 COMPAT globals, each the binding threads-panel's own modules
// use, and tlHide the same way (a carry-over COMPAT.md doesn't list: org-access.view:976 calls `tlHide?.()`;
// APPS.md:158, kit-1095), and panelCounts, panelPair, thDraw and panelFilter, carry-overs (kit-1110: test/panel-tabs.test.mjs:206,
// :221, :129 and test/dashboard-inbox-panel.test.mjs:439 call them in the page; APPS.md, the threads-panel list), and
// TH_TITLES, a kit-1110 carry-over value (test/dashboard-threads-sidebar.test.mjs:155 reads it in the page), a getter
// over threadState.TH_TITLES as TL's below, and (kit-1116) panelNow and inboxGo, carry-overs test/inbox-feed.test.mjs
// calls in the page (:243, :328, :343), and FEED, a kit-1116 carry-over value, a getter over feed.ts's FEED as TL's
// (test/compound-box.test.mjs:135, dashboard-answers:56, dashboard-measure:476 and dashboard-inbox-panel read FEED.open
// in the page), and TL, which 41 test files read in the page (`TL.have`, `TL.threads`, …; COMPAT's scan lists functions only):
// a value, so a getter over threadsPanelState.TL, as APPS.md's compatibility surface says; index.html's TL is a const,
// so the setter throws what an assignment to it throws there (kit-1001's ATTACH, kit-997's DRAWER). expose() registers
// nothing on the server, and the property is defined only where a window exists. ThreadsPanelClient renders nothing; its one effect runs
// bootThreadsPanel() once, behind this module's flag, so a remount (development's double effect) adds no second
// listener (APPS.md, apps-src@2).
import './wire';
import { useEffect } from 'react';
import { expose } from '../../shared/compat';
import { tButton, thWidth, tlHome, tlShowing } from '../../lib/threads-panel-rules';
import { inboxGo, inboxPaneHtml, panelCounts, panelFilter, panelNow, panelPair, tCounts, thBack, thDraw, thGo, thInPanelId, thRoute, thRow, tlClose, tlGoTo, tlHide, tlHitAt, tlInPanel, tlInboxHome, tlOpen, tlPinMode, tlRefresh, tlRelay, tlRowOf, tlStart, tlTargetRect, tsPins, tsRect, tsWatch } from './panel';
import { bootThreadsPanel } from './boot';
import { FEED, feedDraw, feedThread } from './feed';
import { threadsPanelState } from './state';
import { threadState } from '../thread/state';

expose('feedDraw', feedDraw);
// kit-1769: test/thread-streaming.page.test.mjs calls it in the page (the feed row's replying line)
expose('feedThread', feedThread);
expose('inboxGo', inboxGo);
expose('inboxPaneHtml', inboxPaneHtml); // kit-1616: a carry-over, test/flash-overlays.test.mjs replaces it in the page (APPS.md)
expose('panelCounts', panelCounts);
expose('panelFilter', panelFilter);
expose('panelNow', panelNow);
expose('panelPair', panelPair);
expose('tButton', tButton);
expose('tCounts', tCounts);
expose('thBack', thBack);
expose('thDraw', thDraw);
expose('thGo', thGo);
expose('thInPanelId', thInPanelId);
expose('thRoute', thRoute);
expose('thRow', thRow);
expose('thWidth', thWidth);
expose('tlClose', tlClose);
expose('tlGoTo', tlGoTo);
expose('tlHide', tlHide);
expose('tlHitAt', tlHitAt);
expose('tlHome', tlHome);
expose('tlInboxHome', tlInboxHome);
expose('tlInPanel', tlInPanel);
expose('tlOpen', tlOpen);
expose('tlPinMode', tlPinMode);
expose('tlRefresh', tlRefresh);
expose('tlRelay', tlRelay);
expose('tlRowOf', tlRowOf);
expose('tlShowing', tlShowing);
expose('tlStart', tlStart);
expose('tlTargetRect', tlTargetRect);
expose('tsPins', tsPins);
expose('tsRect', tsRect);
expose('tsWatch', tsWatch);
if (typeof window !== 'undefined') Object.defineProperty(window, 'TL', { get: () => threadsPanelState.TL, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
if (typeof window !== 'undefined') Object.defineProperty(window, 'FEED', { get: () => FEED, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
if (typeof window !== 'undefined') Object.defineProperty(window, 'TH_TITLES', { get: () => threadState.TH_TITLES, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });

let booted = false; // bootThreadsPanel() has run

export default function ThreadsPanelClient(): null {
  useEffect(() => {
    if (booted) return;
    booted = true;
    bootThreadsPanel();
  }, []);
  return null;
}
