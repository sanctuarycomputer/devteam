'use client';
// kit-1005: thread's client code. Its top level runs once when its chunk loads in the browser: it wires the two lib
// modules (./wire) and registers thread's 11 COMPAT globals, each the binding thread's own modules use, and TH, ASK and
// ASK_ARM_MS, which test files read in the page by name (`TH.t`, `ASK.q`, `ASK_ARM_MS`; COMPAT's scan lists functions
// only, so ASK_ARM_MS, read by close-ask:265 and handover-reminder:305, is a carry-over: APPS.md:158, kit-1095): values,
// so getters over threadState, as APPS.md's compatibility surface says; index.html's are consts, so the setter throws
// what an assignment to one throws there (kit-1004's TL). expose() registers nothing on the server, and the
// properties are defined only where a window exists. ThreadClient renders nothing; its one effect runs bootThread()
// once, behind this module's flag, so a remount (development's double effect) adds no second listener (APPS.md,
// apps-src@2). askSet is also registered, a carry-over (artifact-notes-viewer A28 wraps it; kit-1103), and tlProposal and
// tlTyping, kit-1113 carry-overs (index.html's qt-bar and qt-stream regions, kit-714: test/thread-bar.test.mjs:311 and
// :330 call them in the page; APPS.md).
import './wire';
import { useEffect } from 'react';
import { expose } from '../../shared/compat';
import { permalinkHead, permalinkPrefixes } from '../../lib/copy-link';
import { tlSend } from '../../lib/thread-send';
import { askDraw, askSet, tState, tlAct, tlCard, tlCardBody, tlDraw, tlPins, tlSeenAt, tsFrame, tsPost, tsSubject } from './thread';
import { tlProposal, tlTyping } from './bar';
import { bootThread } from './boot';
import { threadState } from './state';
import { bootAnswerChip } from '../thread-parts/answer-chip';
import { bootCrop } from '../thread-parts/crop';
import { bootLinks } from '../thread-parts/links';
import { bootLive } from '../thread-parts/live';
import { bootQuestionTurns } from '../thread-parts/question-turns';
import { bootSessionLine } from '../thread-parts/session-line';
import { bootSubjectCard } from '../thread-parts/subject-card';

expose('askDraw', askDraw);
expose('askSet', askSet);
expose('tlAct', tlAct);
expose('tlCard', tlCard); // kit-1773: test/dashboard-thread-links.test.mjs calls it in the page
expose('tlCardBody', tlCardBody);
expose('tlDraw', tlDraw);
expose('tlPins', tlPins);
expose('tlProposal', tlProposal);
expose('tlSeenAt', tlSeenAt);
expose('tlSend', tlSend);
expose('tsFrame', tsFrame);
expose('tsPost', tsPost);
expose('tsSubject', tsSubject);
expose('tState', tState);
expose('tlTyping', tlTyping);
// kit-1773: test/dashboard-pasted-links.test.mjs calls the two in the page (lib/copy-link.ts; bootLinks() wires them)
expose('permalinkHead', permalinkHead);
expose('permalinkPrefixes', permalinkPrefixes);
if (typeof window !== 'undefined') Object.defineProperty(window, 'TH', { get: () => threadState.TH, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
if (typeof window !== 'undefined') Object.defineProperty(window, 'ASK', { get: () => threadState.ASK, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
if (typeof window !== 'undefined') Object.defineProperty(window, 'ASK_ARM_MS', { get: () => threadState.ASK_ARM_MS, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });

let booted = false; // bootThread() has run

export default function ThreadClient(): null {
  useEffect(() => {
    if (booted) return;
    booted = true;
    bootThread();
    // kit-1758: each thread part's own listeners and load statements (views/thread-parts), nothing until its port fills it
    for (const boot of [bootQuestionTurns, bootSubjectCard, bootCrop, bootAnswerChip, bootLive, bootSessionLine, bootLinks]) boot();
  }, []);
  return null;
}
