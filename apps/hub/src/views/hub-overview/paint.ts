// kit-1009: the Overview's paint, moved from hub.html (H:1927-1969 at 38e0ef29) statement for statement, with its
// comments. Its changes: `export `, the types, the shell's variables through hubShellState, and its last call,
// hub-threads' tlDraw, through others.ts's _tlDraw until kit-1011 ports the thread layer.
import { hubShellState as hs } from '../hub-shell/state';
import { machineMode, plural, relCmp, relNums } from '../../lib/hub-overview-rules';
import * as A from '../../lib/hub-overview-alerts';
import { hubOverviewState } from './state';
import { STATES, closeMenu, el, menuPop, modeOf, overviewCard, pinOn, stateOf, steerable, switchEl } from './cards';
import { memoryEl } from './memory';
import { _tlDraw } from './others';

// The page's script is untyped JavaScript; a hello, a list entry or an element is any, as data's modules type it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

// the box's alert now (lib/hub-overview-alerts.ts over the shell's items and the Overview's BOXMEM)
const boxAlertNow = () => A.boxAlertNow(hs.items, hubOverviewState.BOXMEM);

export function paintOverview(): void {
  if (!hs.ovTab || hs.selected !== hs.OVERVIEW) return;
  // the redraw closes an open ⋯ menu; the keyboard, if it was in the menu, goes back to its ⋯ below
  const fromMenu = menuPop?.contains(document.activeElement) ? menuPop.dataset.root : null;
  closeMenu();
  const all = [...hs.items.values()];
  const newest = (all.map((it) => relNums(it.x.kit)).filter(Boolean) as number[][]).sort(relCmp).pop() ?? null;
  // what needs the owner first: stalled and gone, then waiting, then the rest by name
  all.sort((a, b) => STATES[stateOf(a)].rank - STATES[stateOf(b)].rank || String(a.x.name).localeCompare(String(b.x.name)));
  const count = (...ss: string[]) => all.filter((it) => ss.includes(stateOf(it))).length;
  // the header: this machine, and the summary
  const head = el('div', 'ov-head');
  head.append(pinOn(el('h2', '', 'This machine'), 'headline'));
  const parts = !all.length ? ['No projects running'] : [plural(all.length, 'project'), ...[[count('building', 'moving', 'unknown'), 'moving'], [count('waiting'), 'waiting on you'], [count('blocked', 'stalled', 'gone'), 'blocked'], [count('parked'), 'parked']].filter(([n]) => n).map(([n, w]) => `${n} ${w}`)] as string[];
  head.append(pinOn(el('span', 'sum', parts.join(' · ')), 'summary'));
  // every fleet at once: the machine's switch, then the way into the hub's Settings
  const can = all.filter(steerable);
  const acts = el('div', 'acts');
  const set = el('a', 'set', 'Settings');
  set.href = '#settings';
  set.dataset.k = 'overview:settings';
  // beside the machine switch, inside it (the block styles it there); alone when there is none
  if (can.length) { const mm = machineMode(can.map(modeOf)); const m = switchEl('machine', { scope: 'machine', mode: mm.mode, counts: mm.counts }); m.querySelector('.fleet-switch').append(set); acts.append(m); } else acts.append(set);
  head.append(acts);
  // a card per project, two to a row
  const grid = el('div', 'g12');
  // one answer in the block that isn't shaped like a hello costs its own card, not the page
  for (const it of all) { try { grid.append(overviewCard(it, newest)); } catch { const c = el('article', 'c6 card ov-card blocked'); c.dataset.root = it.x.root; pinOn(c, 'card', `${it.x.name}: can't be read`); const h = el('div', 'card-head'); h.append(el('b', 'ov-name grow', it.x.name)); c.append(h, el('p', 'ov-none', 'Its dashboard sent something this page can\'t read.')); grid.append(c); } }
  // the page is redrawn whole every 10 s and on each press: whatever had the keyboard keeps it, so
  // Park and then Confirm park are two presses of one key
  const at = hs.ovBody.contains(document.activeElement) ? (document.activeElement as Loose).dataset.k : null;
  // the box's alert, once, under the header: it is every project's, so no card repeats it
  const box = boxAlertNow();
  const boxUl = box ? el('ul', 'ov-att') : null;
  if (boxUl) boxUl.append(el('li', 'red', box));
  // the machine's memory under the head, when the hub has a reading (kit-593)
  const mem = memoryEl();
  hs.ovBody.replaceChildren(head, ...(boxUl ? [boxUl] : []), ...(mem ? [mem] : []), ...(all.length ? [grid] : []));
  if (at) [...hs.ovEl.querySelectorAll('[data-k]')].find((e: Loose) => e.dataset.k === at && !e.disabled)?.focus({ preventScroll: true });
  else if (fromMenu !== null) [...hs.ovBody.querySelectorAll('.menu-btn')].find((b: Loose) => b.dataset.k === `${fromMenu}:menu`)?.focus({ preventScroll: true });
  // every card is new: the pins, the dock's "not on the Overview now" and an open card find their places again
  _tlDraw();
}
