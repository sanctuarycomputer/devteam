'use client';
// kit-988: the shell's client code (spec, Server and client). Its top level runs once when its chunk loads in the
// browser and registers the shell's 14 COMPAT globals and parseHead, a kit-1110 carry-over, not a COMPAT global
// (test/dashboard-tab-bars.test.mjs:307 calls it in the page); $ below has its own line. expose() registers nothing
// on the server. ShellClient renders nothing; its one effect boots the glue once the markup is in the DOM.
import { useEffect } from 'react';
import { expose } from '../../shared/compat';
import { bindDbTable, dbTable, fleetSwitch, goalSteps, heartbeat, parseHead, props, shellPages, statusPill, tabBar, threadsTabs } from '../../shared/shell/shell';
import { empty, esc, fmtDate } from '../../lib/shell-page';
import { bootShell, viewOnly, viewToast } from './page';
import { pageTabGo } from './page-tab';
import { shell, viewer } from './state';
import { VIEW_WRITES } from '../../lib/shell-view-only';
import { hubRoute } from '../../lib/hub-route';
import { SHELL_ROUTES } from '../../lib/shell-routes';

expose('bindDbTable', bindDbTable);
expose('dbTable', dbTable);
expose('empty', empty);
expose('esc', esc);
expose('fleetSwitch', fleetSwitch);
expose('fmtDate', fmtDate);
expose('goalSteps', goalSteps);
expose('heartbeat', heartbeat);
expose('pageTabGo', pageTabGo); // kit-1772: test/dashboard-permalinks.test.mjs calls it in the page
expose('parseHead', parseHead);
expose('props', props);
expose('shellPages', shellPages);
expose('statusPill', statusPill);
expose('tabBar', tabBar);
expose('viewOnly', viewOnly);
expose('viewToast', viewToast);

// kit-1450: flash@1's five names are registered by bootShell(), once its zone is bound (page.ts; final-1 F1)

export default function ShellClient(): null {
  useEffect(() => bootShell(), []);
  return null;
}
// index.html's `$` (docs/devteam/dashboard/index.html, the `$ = (id) => document.getElementById(id)` helper), read by every dashboard test's page.evaluate
expose('$', (id: string) => document.getElementById(id));
// index.html's top-level `let DATA` (index.html:2034), read by test/autonomy-suggestions.test.mjs
if (typeof window !== 'undefined') Object.defineProperty(window, 'DATA', { get: () => shell.DATA, set: (v: any) => { shell.DATA = v; }, configurable: false });
// index.html's top-level `let PUBLIC` (index.html:2047), read by test/dashboard-library.test.mjs
if (typeof window !== 'undefined') Object.defineProperty(window, 'PUBLIC', { get: () => shell.PUBLIC, set: (v: any) => { shell.PUBLIC = v; }, configurable: false });
// index.html's top-level `let PAGE_NOW` (index.html:1971), read by test/dashboard-library.test.mjs
if (typeof window !== 'undefined') Object.defineProperty(window, 'PAGE_NOW', { get: () => shell.PAGE_NOW, set: (v: any) => { shell.PAGE_NOW = v; }, configurable: false });
// index.html's top-level `const VIEW_WRITES` (:9605), read by test/artifact-notes-press.test.mjs; a const's assignment throws
if (typeof window !== 'undefined') Object.defineProperty(window, 'VIEW_WRITES', { get: () => VIEW_WRITES, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
// index.html's top-level `const threadsTabs` (:1784), read by test/dashboard-threads-sidebar.test.mjs; a const's assignment throws
if (typeof window !== 'undefined') Object.defineProperty(window, 'threadsTabs', { get: () => threadsTabs, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
// kit-1675: carry-overs test/flash-dashboard-load.test.mjs's R1-R8 read in the page: index.html's top-level `const drafts`
// (:3812) and `const VIEWER` (:3827), whose assignments throw, and `let PAGE_VERSION` (:3851), a getter and setter over shell's
if (typeof window !== 'undefined') Object.defineProperty(window, 'drafts', { get: () => shell.drafts, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
if (typeof window !== 'undefined') Object.defineProperty(window, 'VIEWER', { get: () => viewer(), set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
if (typeof window !== 'undefined') Object.defineProperty(window, 'PAGE_VERSION', { get: () => shell.PAGE_VERSION, set: (v: any) => { shell.PAGE_VERSION = v; }, configurable: false });
// index.html's top-level `const SHELL_ROUTES` (:1929), read by test/dashboard-shell.test.mjs; a const's assignment throws
if (typeof window !== 'undefined') Object.defineProperty(window, 'SHELL_ROUTES', { get: () => SHELL_ROUTES, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
// kit-1772: index.html's top-level `let HUB_BASE = null, HUB_ORIGIN = null` (:18999), read by test/dashboard-hub-route.test.mjs; lib/hub-route.ts keeps them
if (typeof window !== 'undefined') Object.defineProperty(window, 'HUB_BASE', { get: () => hubRoute.HUB_BASE, set: (v: any) => { hubRoute.HUB_BASE = v; }, configurable: false });
if (typeof window !== 'undefined') Object.defineProperty(window, 'HUB_ORIGIN', { get: () => hubRoute.HUB_ORIGIN, set: (v: any) => { hubRoute.HUB_ORIGIN = v; }, configurable: false });
