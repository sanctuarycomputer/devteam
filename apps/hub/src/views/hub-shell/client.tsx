'use client';
// kit-1008: the hub shell's client code (spec, Server and client). Its top level runs once when its chunk
// loads in the browser and registers the shell's 15 COMPAT functions and its values on window (expose()
// registers nothing on the server). HubShellClient renders nothing; its one effect boots the glue once the
// markup is in the DOM (bootHub() runs once, behind its own flag).
import { useEffect } from 'react';
import { expose } from '@shared/compat';
import { dbTable, fleetSwitch, goalSteps, heartbeat, props, statusPill, tabBar } from '@shared/shell/shell';
import { hubShellState } from './state';
import { getTerm, keyOf, select, setTerm } from './panes';
import { fleetAsk } from './fleet';
import { GONE_MS, bootHub, draw, findBox, paintOvTab, paintTab, pushControl, viewOnly } from './boot';
import { flash, flashState, toast, toastState, unflash } from '@shared/flash/flash';

expose('dbTable', dbTable);
expose('fleetSwitch', fleetSwitch);
expose('goalSteps', goalSteps);
expose('heartbeat', heartbeat);
expose('props', props);
expose('statusPill', statusPill);
expose('tabBar', tabBar);
expose('draw', draw);
expose('findBox', findBox);
expose('fleetAsk', fleetAsk);
expose('keyOf', keyOf);
expose('paintOvTab', paintOvTab);
expose('paintTab', paintTab);
expose('select', select);
expose('viewOnly', viewOnly);
// kit-1450: flash@1's five names the tests call in the page (shared/flash/flash.ts; APPS.md, the kit-1450 line):
// flashState by test/flash-hub.test.mjs:93, test/hub-project-hosts.test.mjs:168, test/hub-text-box.test.mjs:35 and the
// apps tree copies of test/hub-overview.switch.test.mjs (:20) and test/hub-overview.test.mjs (:747); unflash by
// test/hub-text-box.test.mjs:434 and test/flash-measure.test.mjs:18; flash (:19), toast and toastState (:204) by flash-measure
expose('flash', flash);
expose('flashState', flashState);
expose('toast', toast);
expose('toastState', toastState);
expose('unflash', unflash);
// kit-1450: a carry-over, not a COMPAT function: test/flash-hub.test.mjs:296 calls it in the page
expose('pushControl', pushControl);

// hub.html's top-level box and term, read and written by the ported tests as the page's own (COMPAT values);
// items, urlOf and selected too, carry-overs outside COMPAT that kit-1012 folds in (rulings 9, m-20261128-113317215)
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'box', { get: () => hubShellState.box, set: (v) => { hubShellState.box = v; }, configurable: false });
  Object.defineProperty(window, 'items', { get: () => hubShellState.items, set: (v) => { hubShellState.items = v; }, configurable: false });
  Object.defineProperty(window, 'selected', { get: () => hubShellState.selected, set: (v) => { hubShellState.selected = v; }, configurable: false });
  Object.defineProperty(window, 'urlOf', { get: () => hubShellState.urlOf, set: (v) => { hubShellState.urlOf = v; }, configurable: false });
  Object.defineProperty(window, 'term', { get: getTerm, set: setTerm, configurable: false });
  // kit-1450: hub.html's consts SETTINGS (test/flash-hub.test.mjs:130) and GONE_MS (:193), carry-overs read in the page;
  // a const can't be assigned, so neither can these
  const constant = (name: string) => () => { throw new TypeError(`Assignment to constant variable ${name}.`); };
  Object.defineProperty(window, 'SETTINGS', { get: () => hubShellState.SETTINGS, set: constant('SETTINGS'), configurable: false });
  Object.defineProperty(window, 'GONE_MS', { get: () => GONE_MS, set: constant('GONE_MS'), configurable: false });
}

export default function HubShellClient(): null {
  useEffect(() => bootHub(), []);
  return null;
}
