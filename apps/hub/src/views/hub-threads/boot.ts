// kit-1011 (ruling m-20261129-230908207): hub-threads, the load-time code: H's 15 top-level listener statements, in H's order (H 2731-2763, 3010, 3125-3146, 3150-3152), then H's boot lines 3575-3576: ported
// statement for statement from hub.html at 91c788ae by checks/gen.mjs (the ticket's records), in H's order and words.
// client.tsx's effect runs bootThreads() once, before the shell's bootHub() (spec S14).
import { $ } from '../hub-shell/panes';
import { bootCompoundBox, sendKey } from './compound-box';
import { tlDock, tlDraw, tlPins } from './card';
import { tlActive, tlBytes, tlCan, tlDraftSet, tlHide, tlHitAt, tlOwn, tlPinMode, tlPlaceCard, tlShow, tlShowing, tlStart, typingIn } from './layer';
import { presConnect, presVisibility } from './presence';
import { tlAct, tlClose, tlOpen, tlRefresh, tlStartOperator } from './send';
import { hubThreadsState } from './state';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- nodes with attached fields, and the server's JSON
type Loose = any;
// hub.html's TL: the view's state object (state.ts), which nothing reassigns
const TL = hubThreadsState.TL;

export function bootThreads() {
  window.addEventListener('keydown', (e: Loose) => {
    if (e.key !== 'Escape') return;
    if (tlShowing() || TL.pin) { e.stopImmediatePropagation(); tlHide(); if (TL.pin) tlPinMode(false); }
    else if (tlOwn(document.activeElement) && !$('tl-card').hidden) { e.stopImmediatePropagation(); tlClose(); }
  }, true);
  window.addEventListener('keyup', (e: Loose) => { if (e.key === 'Shift' && !TL.pin) tlHide(); }, true);
  window.addEventListener('blur', () => { if (!TL.pin) tlHide(); });
  // Shift shows the pin only once the pointer moves, and never over a field being typed in.
  window.addEventListener('pointermove', (e: Loose) => {
    if (!tlCan() || !(e.shiftKey || TL.pin) || (e.pointerType === 'touch' && !TL.pin)) { if (tlShowing() && !TL.pin) tlHide(); return; }
    const over = document.elementFromPoint(e.clientX, e.clientY);
    if (tlOwn(over) || typingIn(over)) { tlHide(); return; }
    tlShow(e.clientX, e.clientY);
  }, true);
  // A click while the pin shows starts a thread and is the layer's alone: neither the browser's own
  // Shift+click nor the Overview's buttons see it. A mouse starts on its click; a finger or a pen on
  // lifting, and the click the browser makes of that lift is swallowed.
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'auxclick', 'dblclick', 'contextmenu']) window.addEventListener(type, (e: Loose) => {
    if (tlOwn(e.target)) return;
    if (type === 'pointerdown') { TL.via = e.pointerType; if (tlCan() && TL.pin && e.pointerType !== 'mouse') tlShow(e.clientX, e.clientY); }
    const swallow = Date.now() < TL.swallowUntil && type !== 'pointerdown' && type !== 'pointerup';
    if (!tlShowing() && !swallow) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!tlShowing()) return;
    const lift = type === 'pointerup' && e.pointerType !== 'mouse';
    if (!lift && !(type === 'click' && TL.via === 'mouse')) return;
    const at = tlHitAt(e.clientX, e.clientY);
    const hit = TL.hit ?? (at && { ...at, x: e.clientX, y: e.clientY });
    if (lift) TL.swallowUntil = Date.now() + 700;
    tlHide();
    if (hit) tlStart(hit);
  }, true);
  document.addEventListener('visibilitychange', presVisibility);
  // H's hub-compound-box region's listeners (kit-721, 090b7127), where the region sits in H: before the card's input
  bootCompoundBox();
  document.addEventListener('input', (e: Loose) => { if (e.target.id !== 'tl-c-text') return; tlDraftSet($('tl-card').dataset.key, e.target.value); tlBytes(); });
  // Ctrl+Enter (Cmd+Enter on a Mac) sends; held down, only the first press does. Enter and Shift+Enter are new lines;
  // another Ctrl or Cmd with Enter adds nothing.
  document.addEventListener('keydown', (e: Loose) => {
    if (e.target.id !== 'tl-c-text' || e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    if (sendKey(e)) { e.preventDefault(); if (!e.repeat) (window as Loose).tlSend(); } else if (e.ctrlKey || e.metaKey) e.preventDefault();
  });
  document.addEventListener('click', (e: Loose) => {
    if (!tlOwn(e.target)) return;
    const t = TL.open ? TL.threads.find((x: Loose) => x.id === TL.open) : null;
    if (t && e.target.closest('[data-tl-end]')) return void tlAct('thread-close', t.id);
    if (t && e.target.closest('[data-tl-reopen]')) return void tlAct('thread-reopen', t.id);
    const pin = e.target.closest('[data-tl-pin]');
    if (pin) return void tlOpen(pin.dataset.tlPin, false);
    const row = e.target.closest('[data-tl-open]');
    if (row) { $('tl-panel').hidden = true; $('tl-pill').setAttribute('aria-expanded', 'false'); return void tlOpen(row.dataset.tlOpen); }
    if (e.target.closest('#tl-pill')) { const panel = $('tl-panel'); panel.hidden = !panel.hidden; $('tl-pill').setAttribute('aria-expanded', String(!panel.hidden)); return void tlDock(); }
    if (e.target.closest('#tl-new')) { $('tl-panel').hidden = true; $('tl-pill').setAttribute('aria-expanded', 'false'); TL.open = null; TL.draft = { subject: null, title: '' }; tlDraw(); return void $('tl-c-text')?.focus(); }
    if (e.target.closest('#tl-pinbtn')) { const on = !TL.pin; if (on) { $('tl-panel').hidden = true; $('tl-pill').setAttribute('aria-expanded', 'false'); } return void tlPinMode(on); }
    const start = e.target.closest('[data-tl-start]');
    if (start) return void tlStartOperator(start);
    if (e.target.closest('[data-tl-close]')) return void tlClose();
    if (e.target.closest('[data-tl-send]')) return void (window as Loose).tlSend();
  });
  addEventListener('resize', () => tlDraw());
  // the Overview's scroll box: bootHub() sets hubShellState.ovEl after this effect runs (spec S15)
  const ovEl = $('overview');
  ovEl.addEventListener('scroll', () => tlPlaceCard(), { passive: true });
  document.addEventListener('visibilitychange', () => { if (tlActive()) tlRefresh(); });
  {
    let press = 0; // which press: a release timer run late, after the next press began, ends only its own press's hold
    window.addEventListener('pointerdown', (e: Loose) => { press++; TL.pressed = tlOwn(e.target) ? e.target : null; }, true);
    for (const up of ['pointerup', 'pointercancel']) window.addEventListener(up, () => { const mine = press; setTimeout(() => { if (!TL.pressed || press !== mine) return; TL.pressed = null; tlDock(); tlPins(); tlPlaceCard(); }, 0); }, true);
  }
  document.addEventListener('focusout', (e: Loose) => { if (tlOwn(e.target)) setTimeout(() => { tlDock(); tlPins(); }, 0); }, true);
  // H's boot lines 3575-3576 (5c741466)
  presConnect();
  presVisibility();
}
