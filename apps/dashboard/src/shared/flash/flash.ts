// @ts-nocheck: the block is index.html's JS moved byte for byte, and strict TypeScript can't check its body without
// changing it (a caught value, the stores' loose records, Object.hasOwn under ES2020's lib). Its types below are
// checked wherever they are used: every exported function has typed parameters and returns.
// kit-1450: the flash bar and the toast (flash@1, test/contracts/flash.md, kit-730 31bca721), which the dashboard and
// the hub share. The block below is index.html's devteam-flash-js, moved with its markers: its only changes are
// `export ` before each top-level declaration and the types. No imports and no DOM at import: compiled to
// lib-dist/shared/flash/flash.js, which the tree's test/flash-blocks.test.mjs runs in node:vm.

// ---- the block's types: what its stores hold and its binders bind ----

export type FlashTone = 'error' | 'warning' | 'info' | 'success';
/** A message's button: its label, the label while what run() returns is pending, and what it does. */
export type FlashAction = { label: string; busy?: string | null; run: () => unknown };
/** What flash() takes: a key (a new message with the same key replaces the old) and its words. */
export type FlashOptions = {
  key: string; tone?: FlashTone; text?: string | null; detail?: string | null; more?: string | null;
  action?: FlashAction | null; clears?: 'fix' | 'sticky' | 'auto'; at?: string;
};
/** A message as the store keeps it, with its clock (left, since, paused, timer; remain as list() reports it). flash()
    returns its key, or null when it was refused. */
export type FlashItem = {
  key: string; tone: FlashTone; text: string; detail: string; more: string;
  action: { label: string; busy: string; run: () => unknown } | null; clears: 'fix' | 'sticky' | 'auto'; at: string;
  seq: number; busy: boolean; timer: unknown; left: number; since: number; paused: boolean; remain?: number;
};
export type FlashSummaryWords = { tone: FlashTone; lead: string; parts: string[]; text: string };
export type FlashClock = { now(): number; later(f: () => void, ms: number): unknown; cancel(id: unknown): void };
export type FlashStateApi = {
  flash(o: FlashOptions): string | null; unflash(k: string | null | undefined): void; dismiss(k: string): void;
  dismissAll(keys?: Iterable<string>): void; run(k: string): Promise<void> | null; hover(k: string, on: boolean): void;
  list(): FlashItem[]; on(f: () => void): () => boolean; dismissed(k: string): boolean;
};
export type ToastOptions = { mono?: string | null; undo?: { label?: string; run: () => unknown } | null };
export type ToastItem = { text: string; mono: string; undo: { label: string; run: () => unknown } | null };
export type ToastStateApi = {
  show(text: string, o?: ToastOptions): boolean; leave(): void; undo(): void; hover(on: boolean): void;
  on(f: () => void): () => boolean; current(): ToastItem | null; waiting(): ToastItem[];
};
/** bindFlash's options: the header the zone lines up with (its side padding and height are the bar's), and the zone's at. */
export type BindFlashOptions = { align?: Element | null; at?: string };

/* devteam-flash-js start */
// The flash bar and the toast (flash@1, test/contracts/flash.md), byte-identical in index.html and
// hub.html. Nothing here touches the DOM until bindFlash or bindToasts is called, and nothing reads a
// page global, so the block runs in node:vm; the clock (Date.now, setTimeout) is read only when a store
// or queue is made without one. Every string goes in as text.
export const FLASH_RANK = { error: 0, warning: 1, info: 2, success: 3 };
export const FLASH_CLEARS = { error: 'sticky', warning: 'fix', info: 'sticky', success: 'auto' };
export const FLASH_WORDS = { error: ['error', 'errors'], warning: ['warning', 'warnings'], info: ['note', 'notes'] };
export const FLASH_AUTO_MS = 8000;
export const FLASH_RESUME_MS = 800;
export const TOAST_MS = 4000;
export const TOAST_WAIT = 3;
export const flashEsc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const flashLog = (e: unknown): void => { try { console.error('flash:', e); } catch {} };
export const flashClock = (): FlashClock => ({ now: () => Date.now(), later: (f, ms) => setTimeout(f, ms), cancel: (id) => clearTimeout(id) });
export const FLASH_ICON = {
  error: '<svg class="fl-i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>',
  warning: '<svg class="fl-i" viewBox="0 0 24 24" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/></svg>',
  success: '<svg class="fl-i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>',
  info: '<svg class="fl-i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>',
  chev: '<svg class="fl-i fl-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
};
// Errors first, then warnings, info and success; within a tone the newest (highest seq) first.
export function flashOrder(list: readonly FlashItem[] | null | undefined): FlashItem[] {
  return [...(list || [])].sort((a, b) => (FLASH_RANK[a.tone] ?? 2) - (FLASH_RANK[b.tone] ?? 2) || (b.seq || 0) - (a.seq || 0));
}
// The summary bar's words and tone: "3 messages · 2 errors, 1 warning" in the worst tone. Info is
// named as notes; success counts toward the number and is not named.
export function flashSummary(list: readonly FlashItem[] | null | undefined): FlashSummaryWords {
  const l = flashOrder(list);
  const n = {};
  for (const f of l) n[f.tone] = (n[f.tone] || 0) + 1;
  const parts = ['error', 'warning', 'info'].filter((t) => n[t]).map((t) => `${n[t]} ${FLASH_WORDS[t][n[t] > 1 ? 1 : 0]}`);
  const lead = `${l.length} messages`;
  return { tone: l.length && Object.hasOwn(FLASH_RANK, l[0].tone) ? l[0].tone : 'info', lead, parts, text: parts.length ? `${lead} · ${parts.join(', ')}` : lead };
}
// The messages and their clocks, with no DOM: flash, unflash, dismiss, dismissAll, run, hover, list, on.
export function flashStore(clock: FlashClock = flashClock()): FlashStateApi {
  const shown = new Map();
  const gone = new Set();
  const subs = new Set();
  let seq = 0;
  const tell = () => { for (const f of subs) try { f(); } catch (e) { flashLog(e); } };
  const stop = (e) => { if (e.timer) clock.cancel(e.timer); e.timer = 0; };
  const arm = (e, ms) => { stop(e); e.left = ms; e.since = clock.now(); e.paused = false; e.timer = clock.later(() => { if (shown.get(e.key) === e) { shown.delete(e.key); tell(); } }, ms); };
  const str = (v) => (v == null ? '' : String(v));
  function flash(o) {
    if (!o || typeof o.key !== 'string' || !o.key) return null;
    if (gone.has(o.key)) return null;
    const tone = Object.hasOwn(FLASH_RANK, o.tone) ? o.tone : 'info';
    const clears = ['fix', 'sticky', 'auto'].includes(o.clears) ? o.clears : FLASH_CLEARS[tone];
    const a = o.action && typeof o.action.run === 'function' && o.action.label ? o.action : null;
    const label = a ? String(a.label) : '';
    const action = a ? { label, busy: a.busy != null ? String(a.busy) : label === 'Retry' ? 'Retrying…' : `${label}…`, run: a.run } : null;
    const old = shown.get(o.key);
    if (old) stop(old);
    const e = { key: o.key, tone, text: str(o.text), detail: str(o.detail), more: str(o.more), action, clears, at: typeof o.at === 'string' && o.at ? o.at : 'page', seq: old ? old.seq : ++seq, busy: !!(old && old.busy && action), timer: 0, left: 0, since: 0, paused: false };
    shown.set(o.key, e);
    if (clears === 'auto') arm(e, FLASH_AUTO_MS);
    tell();
    return o.key;
  }
  const match = (k) => (typeof k === 'string' && k.endsWith('*') ? (x) => x.startsWith(k.slice(0, -1)) : (x) => x === k);
  function unflash(k) {
    if (typeof k !== 'string' || !k) return;
    const m = match(k);
    let changed = false;
    for (const [key, e] of [...shown]) if (m(key)) { stop(e); shown.delete(key); changed = true; }
    for (const key of [...gone]) if (m(key)) gone.delete(key);
    if (changed) tell();
  }
  function dismiss(k) {
    const e = shown.get(k);
    if (!e) return;
    stop(e);
    shown.delete(k);
    gone.add(k);
    tell();
  }
  function dismissAll(keys) {
    const ks = keys ? [...keys] : [...shown.keys()];
    for (const k of ks) { const e = shown.get(k); if (e) { stop(e); shown.delete(k); gone.add(k); } }
    if (ks.length) tell();
  }
  // the message's action: while what it returns is pending, the message is busy (its button disabled)
  function run(k) {
    const e = shown.get(k);
    if (!e || !e.action || e.busy) return null;
    let r;
    try { r = e.action.run(); } catch (err) { flashLog(err); return null; }
    if (r && typeof r.then === 'function') {
      e.busy = true;
      tell();
      const done = () => { const c = shown.get(k); if (c && c.busy) { c.busy = false; tell(); } };
      return Promise.resolve(r).then(done, (err) => { flashLog(err); done(); });
    }
    return null;
  }
  // a success's clock stops while the pointer is on its bar, and goes on with at least 0.8 s left
  function hover(k, on) {
    const e = shown.get(k);
    if (!e || e.clears !== 'auto') return;
    if (on && !e.paused) { const left = e.left - (clock.now() - e.since); stop(e); e.left = left; e.paused = true; }
    else if (!on && e.paused) arm(e, Math.max(FLASH_RESUME_MS, e.left));
  }
  const list = () => { const t = clock.now(); for (const e of shown.values()) e.remain = e.clears !== 'auto' ? 0 : e.paused ? e.left : Math.max(0, e.left - (t - e.since)); return flashOrder([...shown.values()]); };
  const on = (f) => { subs.add(f); return () => subs.delete(f); };
  return { flash, unflash, dismiss, dismissAll, run, hover, list, on, dismissed: (k) => gone.has(k) };
}
// One toast at a time, up to TOAST_WAIT waiting (a further one is dropped); the same text and mono as
// the one showing restarts its clock; undo runs and the toast leaves at once.
export function toastQueue(clock: FlashClock = flashClock()): ToastStateApi {
  let cur = null;
  const q = [];
  const subs = new Set();
  let timer = 0, left = 0, since = 0, paused = false;
  const tell = () => { for (const f of subs) try { f(); } catch (e) { flashLog(e); } };
  const stop = () => { if (timer) clock.cancel(timer); timer = 0; };
  const arm = (ms) => { stop(); left = ms; since = clock.now(); paused = false; timer = clock.later(leave, ms); };
  function show(text, o = {}) {
    if (text == null || text === '') return false;
    const u = o && o.undo && typeof o.undo.run === 'function' ? { label: o.undo.label ? String(o.undo.label) : 'Undo', run: o.undo.run } : null;
    const t = { text: String(text), mono: o && o.mono != null ? String(o.mono) : '', undo: u };
    if (cur && cur.text === t.text && cur.mono === t.mono) { cur = t; arm(TOAST_MS); tell(); return true; }
    if (cur) { if (q.length >= TOAST_WAIT) return false; q.push(t); return true; }
    cur = t;
    arm(TOAST_MS);
    tell();
    return true;
  }
  function leave() {
    stop();
    cur = q.shift() || null;
    if (cur) arm(TOAST_MS);
    tell();
  }
  function undo() {
    if (!cur || !cur.undo) return;
    const r = cur.undo.run;
    leave();
    try { r(); } catch (e) { flashLog(e); }
  }
  function hover(on) {
    if (!cur) return;
    if (on && !paused) { left -= clock.now() - since; stop(); paused = true; }
    else if (!on && paused) arm(Math.max(FLASH_RESUME_MS, left));
  }
  const on = (f) => { subs.add(f); return () => subs.delete(f); };
  return { show, leave, undo, hover, on, current: () => cur, waiting: () => q.slice() };
}
// One bar's markup: the tone's icon, the text (bold lead and detail), Details, the action, then ×.
export function flashBarHtml(e: FlashItem, { more = false, fresh = false, sub = false }: { more?: boolean; fresh?: boolean; sub?: boolean } = {}): string {
  // one of the four, whatever a raw entry holds: an unknown tone draws as info
  const tone = Object.hasOwn(FLASH_RANK, e.tone) ? e.tone : 'info';
  const k = flashEsc(e.key);
  const det = e.more ? `<button type="button" class="fl-b" data-fl="more" data-key="${k}" aria-expanded="${more}">Details</button>` : '';
  const act = e.action ? `<button type="button" class="fl-b" data-fl="run" data-key="${k}"${e.busy ? ' disabled' : ''}>${flashEsc(e.busy ? e.action.busy : e.action.label)}</button>` : '';
  const tx = `<b>${flashEsc(e.text)}</b>${e.detail ? ` <span class="fl-d">${flashEsc(e.detail)}</span>` : ''}`;
  return `<div class="flash ${tone}${fresh ? ' new' : ''}${sub ? ' sub' : ''}" role="${tone === 'error' ? 'alert' : 'status'}" data-key="${k}">${FLASH_ICON[tone]}<div class="fl-tx">${tx}</div><div class="fl-acts">${det}${act}<button type="button" class="fl-b fl-x" data-fl="x" data-key="${k}" aria-label="Dismiss">×</button></div>${e.clears === 'auto' ? `<span class="fl-timer" style="animation-duration:${Math.max(0, Math.round(e.left))}ms;animation-delay:${-Math.max(0, Math.round(e.left - (e.remain ?? e.left)))}ms"></span>` : ''}</div>${e.more && more ? `<pre class="fl-more">${flashEsc(e.more)}</pre>` : ''}`;
}
// A zone's markup: nothing, one bar, or the summary bar (with the list under it when open).
export function flashHtml(list: readonly FlashItem[], { open = false, more = [], fresh = [] }: { open?: boolean; more?: readonly string[]; fresh?: readonly string[] } = {}): string {
  const l = flashOrder(list);
  const m = new Set(more), f = new Set(fresh);
  if (!l.length) return '';
  if (l.length === 1) return flashBarHtml(l[0], { more: m.has(l[0].key), fresh: f.has(l[0].key) });
  const s = flashSummary(l);
  const bar = `<div class="flash sum ${s.tone}${open ? ' open' : ''}${l.some((e) => f.has(e.key)) ? ' new' : ''}" role="${s.tone === 'error' ? 'alert' : 'status'}" tabindex="0" aria-expanded="${open}" data-fl="list">${FLASH_ICON[s.tone]}<div class="fl-tx"><b>${flashEsc(s.lead)}</b>${s.parts.length ? ` <span class="fl-d">· ${flashEsc(s.parts.join(', '))}</span>` : ''}${FLASH_ICON.chev}</div><div class="fl-acts"><button type="button" class="fl-b" data-fl="all">Dismiss all</button></div></div>`;
  return bar + (open ? `<div class="fl-list">${l.map((e) => flashBarHtml(e, { more: m.has(e.key), sub: true })).join('')}</div>` : '');
}
export function toastHtml(t: ToastItem | null): string {
  if (!t) return '';
  return `<div class="toast" role="status"><span class="tt">${flashEsc(t.text)}${t.mono ? ` <span class="tt-mono">${flashEsc(t.mono)}</span>` : ''}${t.undo ? ` <span class="tt-dot">·</span> <button type="button" class="tt-undo" data-toast="undo">${flashEsc(t.undo.label)}</button>` : ''}</span></div>`;
}
export let FLASH_STORE: FlashStateApi | null = null;
export let TOAST_QUEUE: ToastStateApi | null = null;
export const flashState = (): FlashStateApi => (FLASH_STORE ??= flashStore());
export const toastState = (): ToastStateApi => (TOAST_QUEUE ??= toastQueue());
// The page's calls. A throw inside is caught and logged; the page goes on.
export function flash(o: FlashOptions): string | null { try { return flashState().flash(o); } catch (e) { flashLog(e); return null; } }
export function unflash(k: string | null | undefined): void { try { flashState().unflash(k); } catch (e) { flashLog(e); } }
export function toast(text: string, o?: ToastOptions): boolean { try { return toastState().show(text, o); } catch (e) { flashLog(e); return false; } }
// A zone: the messages raised with its at (and, for 'page', those whose zone isn't bound), drawn under
// align, the header it lines up with: its side padding and its height are the bar's.
export const FLASH_ZONES = new Map();
export function bindFlash(el: HTMLElement | null, { align = null, at = 'page' }: BindFlashOptions = {}): { draw(): void; fit(): void } | null {
  if (!el) return null;
  const st = flashState();
  const z = { el, align, at, open: false, more: new Set(), seen: new Set(), h: 0 };
  FLASH_ZONES.set(at, z);
  const win = el.ownerDocument.defaultView;
  const mine = () => st.list().filter((e) => e.at === z.at || (z.at === 'page' && !FLASH_ZONES.has(e.at)));
  const fit = () => {
    if (!z.align) return;
    const cs = win.getComputedStyle(z.align);
    el.style.setProperty('--fl-pad-l', cs.paddingLeft);
    el.style.setProperty('--fl-pad-r', cs.paddingRight);
    el.style.setProperty('--flash-bar-h', `${z.align.getBoundingClientRect().height}px`);
  };
  const publish = () => {
    const h = el.getBoundingClientRect().height;
    if (h !== z.h) { z.h = h; (el.closest('.shell') || el.ownerDocument.documentElement).style.setProperty('--flash-h', `${h}px`); }
  };
  const draw = () => {
    const l = mine();
    if (l.length < 2) z.open = false;
    const doc = el.ownerDocument, a = doc.activeElement;
    // a field the owner is typing in, below the zone, keeps its place on the screen
    const field = a && !el.contains(a) && a.matches && a.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"])') ? a : null;
    const y0 = field ? field.getBoundingClientRect().top : 0;
    const below = field && y0 >= el.getBoundingClientRect().bottom - 1;
    const focus = el.contains(a) && a.dataset ? { fl: a.dataset.fl, key: a.dataset.key } : null;
    const fresh = below ? [] : l.filter((e) => !z.seen.has(e.key)).map((e) => e.key);
    z.seen = new Set(l.map((e) => e.key));
    for (const k of [...z.more]) if (!z.seen.has(k)) z.more.delete(k);
    el.innerHTML = flashHtml(l, { open: z.open, more: [...z.more], fresh });
    if (focus) { const b = [...el.querySelectorAll('[data-fl]')].find((x) => x.dataset.fl === focus.fl && (x.dataset.key || null) === (focus.key || null)); if (b) b.focus(); }
    publish();
    if (below) {
      const d = field.getBoundingClientRect().top - y0;
      if (d) win.scrollBy(0, d);
      win.requestAnimationFrame(() => { const d2 = field.getBoundingClientRect().top - y0; if (Math.abs(d2) >= 1) win.scrollBy(0, d2); });
    }
  };
  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-fl]');
    if (!b || !el.contains(b)) return;
    const k = b.dataset.key;
    const act = b.dataset.fl;
    if (act === 'x') st.dismiss(k);
    else if (act === 'all') st.dismissAll(mine().map((e) => e.key));
    else if (act === 'run') st.run(k);
    else if (act === 'more') { if (z.more.has(k)) z.more.delete(k); else z.more.add(k); draw(); }
    else if (act === 'list') { z.open = !z.open; draw(); }
  });
  el.addEventListener('keydown', (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.dataset && ev.target.dataset.fl === 'list') { ev.preventDefault(); z.open = !z.open; draw(); }
  });
  el.addEventListener('mouseover', (ev) => { const b = ev.target.closest('.flash[data-key]'); if (b) st.hover(b.dataset.key, true); });
  el.addEventListener('mouseout', (ev) => { const b = ev.target.closest('.flash[data-key]'); if (b && !b.contains(ev.relatedTarget)) st.hover(b.dataset.key, false); });
  win.addEventListener('resize', () => { fit(); draw(); });
  if (typeof win.ResizeObserver === 'function') {
    new win.ResizeObserver(publish).observe(el);
    if (z.align) new win.ResizeObserver(fit).observe(z.align);
  } else el.addEventListener('animationend', publish);
  fit();
  st.on(draw);
  draw();
  return { draw, fit };
}
export function bindToasts(el: HTMLElement | null): { draw(): void } | null {
  if (!el) return null;
  const q = toastState();
  const win = el.ownerDocument.defaultView;
  let showing = null, out = 0;
  const draw = () => {
    const t = q.current();
    if (t === showing) return;
    const old = el.firstElementChild;
    win.clearTimeout(out);
    const put = () => { showing = t; el.innerHTML = toastHtml(t); };
    // the same toast again is drawn in place; another waits for the last one to slide down
    if (old && showing && t && t.text === showing.text && t.mono === showing.mono) put();
    else if (old) { old.classList.add('out'); out = win.setTimeout(put, 220); }
    else put();
  };
  el.addEventListener('click', (ev) => { if (ev.target.closest('[data-toast="undo"]')) q.undo(); });
  el.addEventListener('mouseover', () => q.hover(true));
  el.addEventListener('mouseleave', () => q.hover(false));
  q.on(draw);
  draw();
  return { draw };
}
/* devteam-flash-js end */
