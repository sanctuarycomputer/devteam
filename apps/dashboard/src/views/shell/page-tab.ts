// kit-1759: a page's tab choice (index.html's pageTabGo, dashboard-shell@3 §7), the page's lines as it has them now.
// The page head in force with key set to value (none for the default; leaving Orient drops its Kind and Needs
// orienting, as filtersNow does). On a page head a new entry; under a peek (a link or legacy head) the stamp's page
// is replaced in place, and under a p head the entry too, its p kept, so the peek stays and Back closes it, as thGo
// does for the panel. The address first, then the choice drawn at once from it, so the page's filters read the new
// head and bindTabBar puts the focus on the new tab.
// Two changes from the page's lines: its history.replaceState is replaceEntry (lib/shell-pop.ts: Next's router
// patches history's own, and test/apps-dashboard-pop.test.mjs G2d forbids any other write), and showHead is passed
// the router's second argument as undefined, what the page's one-argument call gave it.
import { headFor, parseHead, withPage, type HeadState } from '../../shared/shell/shell';
import { SHELL_ROUTES } from '../../lib/shell-routes';
import { thHead } from '../threads-panel/panel';
import { goHead, showHead } from '../data';
import { dataState } from '../data/state';
import { replaceEntry } from './pop';

// a head as parseHead gives it: a page head's state, or a link's (its state read only past the link test, as the page does)
type Head = { page: string; state: HeadState; link?: string; legacy?: true };

export function pageTabGo(page: string, key: string, value: string, dflt: string): void {
  const was = thHead();
  const cur = parseHead(was, SHELL_ROUTES) as Head;
  const state: HeadState = cur.page === page ? { ...cur.state } : {};
  if (value === dflt) delete state[key]; else state[key] = value;
  if (page === 'loop' && value !== 'orient') { delete state.kind; delete state.orient; }
  const next = headFor({ page, state });
  if (next === was) return;
  const at = parseHead(location.hash, SHELL_ROUTES) as Head;
  if (at.link !== undefined || at.legacy) { replaceEntry(withPage(history.state, next), '', location.href); dataState.HERE = history.state; }
  else if (at.state.p !== undefined) {
    // under a p head (an open peek) the entry is replaced, p kept and written last, the stamp's page next (§7)
    const n = parseHead(next, SHELL_ROUTES) as Head;
    replaceEntry(withPage(history.state, next), '', headFor({ page: n.page, state: { ...n.state, p: at.state.p } }));
    dataState.HERE = history.state;
  } else goHead(next);
  showHead(parseHead(next, SHELL_ROUTES), undefined);
}
