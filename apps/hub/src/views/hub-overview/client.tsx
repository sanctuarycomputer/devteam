'use client';
// kit-1009: the Overview's client code. Its top level runs once when its chunk loads in the browser and
// registers the Overview's four COMPAT functions on window (expose() registers nothing on the server), and
// hub.html's MEM and openAt as values (carry-overs outside COMPAT that kit-1012 folds in, as kit-1008's items).
// HubOverviewClient renders nothing; its one effect adds the Overview's listeners once (bootOverview).
import { useEffect } from 'react';
import { expose } from '@shared/compat';
import { closeMenu, getOpenAt, overviewCard, setOpenAt } from './cards';
import { BH, boxHealthTick } from './box-health';
import { MEM, memoryTick } from './memory';
import { paintOverview } from './paint';
import { bootOverview } from './boot';
import { hubShellState as hs } from '../hub-shell/state';
import { memoryView } from '../../lib/hub-overview-memory';

expose('closeMenu', closeMenu);
expose('memoryTick', memoryTick);
expose('overviewCard', overviewCard);
expose('paintOverview', paintOverview);
// kit-1767: carry-overs, not COMPAT functions: test/box-health-page.test.mjs calls both in the page
expose('boxHealthTick', boxHealthTick);
expose('memoryView', memoryView);

// hub.html's top-level MEM, read and written by hub-memory-line's cases as the page's own
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'MEM', { get: () => MEM, set: (v) => { Object.assign(MEM, v); }, configurable: false });
  // hub.html's top-level openAt, which hub-tab-bar A18's spy reassigns; the shell's and the cards' calls read it (kit-1012)
  Object.defineProperty(window, 'openAt', { get: getOpenAt, set: setOpenAt, configurable: false });
  // kit-1767: hub.html's consts BH (the strip's state, whose fields the test sets) and OVERVIEW, carry-overs
  // test/box-health-page.test.mjs reads in the page; a const can't be assigned, so neither can these
  const constant = (name: string) => () => { throw new TypeError(`Assignment to constant variable ${name}.`); };
  Object.defineProperty(window, 'BH', { get: () => BH, set: constant('BH'), configurable: false });
  Object.defineProperty(window, 'OVERVIEW', { get: () => hs.OVERVIEW, set: constant('OVERVIEW'), configurable: false });
}

export default function HubOverviewClient(): null {
  useEffect(() => bootOverview(), []);
  return null;
}
