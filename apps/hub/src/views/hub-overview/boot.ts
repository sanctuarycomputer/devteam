// kit-1009: the Overview's listeners: three moved from hub.html (H:1512, 1513 and 1972-1976 at 38e0ef29) statement
// for statement, in H's order (spec, Boot order). bootOverview() adds them once, from HubOverviewClient's effect:
// <HubOverview /> is the first child of the shell's .hub-views, so they are added before Settings' and Threads'.
// ov-body is looked up here, not read off hubShellState: this effect runs before the shell's bootHub() sets it.
import { hubShellState as hs } from '../hub-shell/state';
import { select } from '../hub-shell';
import { closeMenu, menuPop } from './cards';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

// kit-1459: a button acts when Space is let go on the node it went down on, and a redraw between the two swaps the node,
// so the press was lost. It is remembered by what the redraw keeps: the button's data-k, or its place in the ⋯ menu.
let pressed: { el: HTMLElement; k: string; asks: string | null } | null = null;
function pressOf(el: Loose): typeof pressed {
  if (!(el instanceof HTMLButtonElement)) return null;
  const k = menuPop?.contains(el) ? `menu:${menuPop.dataset.root}:${el.textContent}` : hs.ovBody?.contains(el) ? el.dataset.k : null;
  return k ? { el, k, asks: el.dataset.confirm === '1' ? el.textContent : null } : null;
}
function pressDown(e: KeyboardEvent): void {
  // a held key repeats, on the new button after a redraw: the press is still the one that began
  if (e.key === ' ' && e.repeat) return;
  pressed = e.key === ' ' && !e.defaultPrevented ? pressOf(e.target) : null;
}
function pressUp(e: KeyboardEvent): void {
  if (e.key !== ' ') return;
  const was = pressed;
  pressed = null;
  // the same node still there: the browser's own click
  if (!was || was.el.isConnected || e.defaultPrevented) return;
  // the click is ours or nobody's: after a repeat, the browser would click whatever has the keyboard now
  e.preventDefault();
  const now = pressOf(document.activeElement);
  // the same button, and a confirm only when it asks what it asked as the press began
  if (now && now.k === was.k && (now.asks === null || now.asks === was.asks)) now.el.click();
}

let booted = false;
export function bootOverview(): void {
  if (booted) return;
  booted = true;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menuPop) closeMenu(true); });
  window.addEventListener('pointerdown', (e: Loose) => { if (menuPop && !menuPop.contains(e.target) && !e.target.closest?.('.menu-btn')) closeMenu(); }, true);
  document.addEventListener('keydown', pressDown);
  document.addEventListener('keyup', pressUp);
  window.addEventListener('blur', () => { pressed = null; });
  const ovBody: Loose = document.getElementById('ov-body');
  // a click on a card, off its controls, opens that project's dashboard, as its tab does (the thread
  // layer's Shift+click and Pin take their clicks first, in its capture listener)
  ovBody.addEventListener('click', (e: Loose) => {
    const c = e.target.closest('.ov-card');
    if (!c || !ovBody.contains(c) || e.target.closest('a, button, input, select, textarea, label, .fleet-switch, .menu-pop')) return;
    if (hs.items.has(c.dataset.root)) select(c.dataset.root);
  });
}
