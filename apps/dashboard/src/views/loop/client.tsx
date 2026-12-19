'use client';
// kit-996: loop's client code. Its top level runs once when its chunk loads in the browser and registers loop's one
// COMPAT global, matchedWords (ooda's binding). expose() registers nothing on the server. LoopClient renders nothing;
// its one effect runs bootLoop() (index.html's two listeners for Correct, on #loop and #drawer) once, behind this
// module's flag, so a remount (development's double effect) adds no second listener. The draw is data's render's.
import { useEffect } from 'react';
import { expose } from '../../shared/compat';
import './wire';
import { matchedWords } from './ooda';
import { LOOP_N, loopBar } from './loop-bar';
import { loopState } from './state';
import { bootLoop } from './tables';

expose('matchedWords', matchedWords);
// kit-1772: carry-overs test/dashboard-tab-bars.test.mjs reads in the page: index.html's loopBar, and its top-level
// `const LOOP_N` (:7514) and `const LOOP_ROWS` (:7516), whose assignments throw
expose('loopBar', loopBar);
if (typeof window !== 'undefined') Object.defineProperty(window, 'LOOP_N', { get: () => LOOP_N, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
if (typeof window !== 'undefined') Object.defineProperty(window, 'LOOP_ROWS', { get: () => loopState.LOOP_ROWS, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });

let booted = false; // bootLoop() has run

export default function LoopClient(): null {
  useEffect(() => {
    if (booted) return;
    booted = true;
    bootLoop();
  }, []);
  return null;
}
