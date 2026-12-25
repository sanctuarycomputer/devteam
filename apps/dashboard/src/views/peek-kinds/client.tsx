'use client';
// kit-998: peek-kinds' client code. Its top level runs once when its chunk loads in the browser. It registers
// COMPAT's two peek-kinds globals, openGoal and openQuestion, and openFile, a kit-1110 carry-over, not a COMPAT
// global (a test opens a file peek over another head, test/dashboard-tab-bars.test.mjs:259), each the binding
// peek-kinds' own modules use. It defines the page's
// GOAL_PEEK, GOAL_PEEK_SECTIONS and LINEAGE_FLIGHT on window as getters over the modules' consts, whose setters throw as
// assigning to index.html's const does, and MERMAID over files.ts's let through MERMAID_SLOT (spec, Globals and values).
// expose() registers nothing on the server, and the guarded block doesn't run there. PeekKindsClient renders nothing;
// its one effect runs bootFilePeek() once, behind this module's flag, so a remount (development's double effect) adds no
// second listener.
import { useEffect } from 'react';
import { expose } from '../../shared/compat';
import { FILES, FILE_FLIGHT, MERMAID_SLOT, bootFilePeek, openFile, renderMermaid } from './files';
import { GOAL_PEEK, GOAL_PEEK_SECTIONS } from './goal-peek';
import { openGoal } from './goals';
import { LINEAGE_FLIGHT } from './lineage';
import { openQuestion } from './messages';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

expose('openGoal', openGoal);
expose('openFile', openFile);
expose('openQuestion', openQuestion);
// kit-1616: carry-overs test/flash-overlays.test.mjs reads in the page: renderMermaid, FILES and FILE_FLIGHT (APPS.md)
expose('renderMermaid', renderMermaid);

if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'GOAL_PEEK', { get: () => GOAL_PEEK, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
  Object.defineProperty(window, 'GOAL_PEEK_SECTIONS', { get: () => GOAL_PEEK_SECTIONS, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
  Object.defineProperty(window, 'LINEAGE_FLIGHT', { get: () => LINEAGE_FLIGHT, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
  Object.defineProperty(window, 'FILES', { get: () => FILES, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
  Object.defineProperty(window, 'FILE_FLIGHT', { get: () => FILE_FLIGHT, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
  Object.defineProperty(window, 'MERMAID', { get: () => MERMAID_SLOT.get(), set: (v: Loose) => { MERMAID_SLOT.set(v); }, configurable: false });
}

let booted = false; // bootFilePeek() has run

export default function PeekKindsClient(): null {
  useEffect(() => {
    if (booted) return;
    booted = true;
    bootFilePeek();
  }, []);
  return null;
}
