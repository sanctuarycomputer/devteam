'use client';
// kit-1009: the Overview's client code. Its top level runs once when its chunk loads in the browser and
// registers the Overview's four COMPAT functions on window (expose() registers nothing on the server), and
// hub.html's MEM as a value (a carry-over outside COMPAT that kit-1012 folds in, as kit-1008's items).
// HubOverviewClient renders nothing; its one effect adds the Overview's listeners once (bootOverview).
import { useEffect } from 'react';
import { expose } from '@shared/compat';
import { closeMenu, overviewCard } from './cards';
import { MEM, memoryTick } from './memory';
import { paintOverview } from './paint';
import { bootOverview } from './boot';

expose('closeMenu', closeMenu);
expose('memoryTick', memoryTick);
expose('overviewCard', overviewCard);
expose('paintOverview', paintOverview);

// hub.html's top-level MEM, read and written by hub-memory-line's cases as the page's own
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'MEM', { get: () => MEM, set: (v) => { Object.assign(MEM, v); }, configurable: false });
}

export default function HubOverviewClient(): null {
  useEffect(() => bootOverview(), []);
  return null;
}
