// page-parts@1 (kit-1759, filled by kit-1772): Self Improvement's tab counts and their bar (index.html's loopBar).
//   LOOP_N     each tab's row count, '' for none, as the page keeps it
//   loopBar()  draws the bar into #loop-tabs; nothing without that element
import { tabBar } from '../../shared/shell/shell';
import { dataState } from '../data/state';
// `Loose` is `any`: the bar's element carries its last HTML (__html), as index.html's.
type Loose = any;

export const UNFILLED: readonly string[] = [];

// Self Improvement's tab counts (loopBar draws them on the bar): each tab's row count, '' for none
export const LOOP_N: { observe: number | ''; orient: number | ''; decide: number | ''; act: number | '' } = { observe: '', orient: '', decide: '', act: '' };
export const LOOP_LABELS: { [tab: string]: string } = { observe: 'Observe', orient: 'Orient', decide: 'Decide', act: 'Act' };
// The bar (tabBar, its panel #loop-pane) with the counts, written only when its HTML changed; a tab that had the
// focus has it again after a rewrite (a count change while it is focused)
export function loopBar(): void {
  const box: Loose = document.getElementById('loop-tabs');
  if (!box) return;
  const html = tabBar({ tabs: dataState.LOOP_TABS.map((id: string) => ({ id, label: LOOP_LABELS[id], count: LOOP_N[id as keyof typeof LOOP_N] })), selected: dataState.TAB, panel: 'loop-pane' });
  if (box.__html === html) return;
  const had = box.contains(document.activeElement) ? (document.activeElement as Loose).closest('[data-tab]')?.dataset.tab : null;
  box.__html = html;
  box.innerHTML = html;
  if (had) box.querySelector(`[data-tab="${had}"]`)?.focus();
}
