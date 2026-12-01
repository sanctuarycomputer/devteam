'use client';
// kit-1011: hub-threads' client code. Its top level runs once when its chunk loads in the browser and registers the
// view's 7 COMPAT globals (tThread, tlDraw, tlOpen, tlRefresh, tlRelay, tlStart, when), each the binding the view's
// own modules use, and tlSend, a carry-over outside COMPAT: hub.html's Enter and Send call the page's tlSend, which
// a page may replace (hub-overview's composer case), so bootThreads() calls it through window. And hub.html's TL as
// a value, a getter only (a carry-over outside COMPAT, as kit-1010's OA; kit-1012 folds both in). Two more
// carry-overs outside COMPAT (kit-1110, hub.html's hub-compound-box region): drawPills, exposed, and ATTACH, the
// box's pills by card key, a getter only over compound-box.ts's Map; hub-text-box's pill and measure cases set and
// clear ATTACH and call drawPills as the page's own (test/hub-text-box.test.mjs:432,668-670). expose() and the
// defines register nothing on the server. HubThreadsClient renders nothing; its one effect runs bootThreads() once
// (hub.html's load-time listeners and presence), behind this module's flag, so a remount adds nothing twice.
import { useEffect } from 'react';
import { expose } from '@shared/compat';
import { tThread, when } from '../../lib/hub-threads-rules';
import { bootThreads } from './boot';
import { tlDraw } from './card';
import { ATTACH, drawPills } from './compound-box';
import { tlStart } from './layer';
import { tlOpen, tlRefresh, tlRelay, tlSend } from './send';
import { hubThreadsState } from './state';

expose('tThread', tThread);
expose('tlDraw', tlDraw);
expose('tlOpen', tlOpen);
expose('tlRefresh', tlRefresh);
expose('tlRelay', tlRelay);
expose('tlStart', tlStart);
expose('when', when);
expose('tlSend', tlSend);
expose('drawPills', drawPills);

// hub.html's top-level TL, read by operator-threads.hub's cases as the page's own
if (typeof window !== 'undefined') Object.defineProperty(window, 'TL', { get: () => hubThreadsState.TL, configurable: false });
// hub.html's top-level ATTACH (hub-compound-box), read by hub-text-box's cases as the page's own
if (typeof window !== 'undefined') Object.defineProperty(window, 'ATTACH', { get: () => ATTACH, configurable: false });

let booted = false; // bootThreads() has run

export default function HubThreadsClient(): null {
  useEffect(() => { if (booted) return; booted = true; bootThreads(); }, []);
  return null;
}
