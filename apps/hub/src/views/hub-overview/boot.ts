// kit-1009: the Overview's three listeners, moved from hub.html (H:1512, 1513 and 1972-1976 at 38e0ef29) statement
// for statement, in H's order (spec, Boot order). bootOverview() adds them once, from HubOverviewClient's effect:
// <HubOverview /> is the first child of the shell's .hub-views, so they are added before Settings' and Threads'.
// ov-body is looked up here, not read off hubShellState: this effect runs before the shell's bootHub() sets it.
import { hubShellState as hs } from '../hub-shell/state';
import { select } from '../hub-shell';
import { closeMenu, menuPop } from './cards';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

let booted = false;
export function bootOverview(): void {
  if (booted) return;
  booted = true;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menuPop) closeMenu(true); });
  window.addEventListener('pointerdown', (e: Loose) => { if (menuPop && !menuPop.contains(e.target) && !e.target.closest?.('.menu-btn')) closeMenu(); }, true);
  const ovBody: Loose = document.getElementById('ov-body');
  // a click on a card, off its controls, opens that project's dashboard, as its tab does (the thread
  // layer's Shift+click and Pin take their clicks first, in its capture listener)
  ovBody.addEventListener('click', (e: Loose) => {
    const c = e.target.closest('.ov-card');
    if (!c || !ovBody.contains(c) || e.target.closest('a, button, input, select, textarea, label, .fleet-switch, .menu-pop')) return;
    if (hs.items.has(c.dataset.root)) select(c.dataset.root);
  });
}
