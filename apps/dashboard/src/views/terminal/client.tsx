'use client';
// kit-1006: terminal's client code. Its top level runs once when its chunk loads in the browser and registers
// terminal's COMPAT globals (termPaint, termTab), each the binding terminal's modules use, and TERM, which
// dashboard-terminal-tabs reads in the page though COMPAT's scan missed it: a value, so a getter over term.ts's own
// object (APPS.md, The compatibility surface), defined only where a window exists. TerminalClient renders nothing;
// its one effect runs bootTerminal() once, behind this module's flag, so a remount (development's double effect) adds
// no second listener and asks for no second token. The hub's messages that came before it (its frame's load can come
// first) are kept by ./early, which src/instrumentation-client.ts runs before hydration, and bootTerminal() takes them.
import { useEffect } from 'react';
import { expose } from '../../shared/compat';
import { isTermTab } from '../../lib/terminal-defs';
import { bootTerminal } from './boot';
import { tpasteNote } from './paste';
import { TERM, termPaint, termTab } from './term';

expose('isTermTab', isTermTab); // kit-1773: test/dashboard-thread-links.test.mjs calls it in the page
expose('termPaint', termPaint);
expose('termTab', termTab);
// paste-e2e clears the note through it (kit-1766)
expose('tpasteNote', tpasteNote);
if (typeof window !== 'undefined') Object.defineProperty(window, 'TERM', { get: () => TERM, configurable: false });

let booted = false; // bootTerminal() has run

export default function TerminalClient(): null {
  useEffect(() => {
    if (booted) return;
    booted = true;
    bootTerminal();
  }, []);
  return null;
}
