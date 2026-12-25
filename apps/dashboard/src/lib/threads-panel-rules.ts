// kit-1004: threads-panel's rules (index.html's threads-panel lines): the declarations that read no page state and
// call nothing outside this module, so they import nothing (APPS.md: src/lib/ touches no DOM at import; a DOM read
// runs inside a function). tlHome reads threads-core's T_HOME through threadsCoreState, wired by
// views/threads-panel/wire.ts (kit-1003's pattern); kit-1003's ported test slices tlHome from here (ruling
// m-20261128-085239616-supervisor).
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

// the bindings wireThreadsPanelRules sets: each starts as nothing, so a call before the wiring fails as a stub's does
let threadsCoreState: Loose = {};
const WIRED = new Set(['threadsCoreState']);
// each own key of w that names a binding sets it (even to undefined); any other key throws
export function wireThreadsPanelRules(w: { [k: string]: Loose }) {
  for (const k of Object.keys(w)) if (!WIRED.has(k)) throw new Error(`threads-panel: ${k} is not a wire key`);
  if (Object.hasOwn(w, 'threadsCoreState')) threadsCoreState = w.threadsCoreState;
}

export const tlEl = (id: Loose) => document.getElementById(id);
// The layer's own: #tl and the Threads panel (a press there held, its focus leaving redraws it, its clicks
// let through the Shift-point capture, no pin over it, its fields hold no page redraw), except the panel's
// Inbox tab (#th-inbox), which is pointed at as a page is (kit-100 spec §2.6).
export const inInbox = (el: Loose) => !!el?.closest?.('#th-inbox');
export const tlOwn = (el: Loose) => !!el?.closest?.('#tl, #threads') && !inInbox(el);
// A field of the layer's (#tl, the panel outside its Inbox tab): one holds no page redraw and render() keeps no
// draft from it; a field in #th-inbox, which render() rebuilds, is the page's (kit-100 spec §2.7). The same split
// as a press's (tlOwn), so the two can't drift.
export const layerField = tlOwn;
// a text field in the Inbox tab: Escape there is the field's, and closes nothing (kit-100 spec §2.7)
// and a terminal tab's screen (kit-614): its keys, Escape among them, are the terminal's
export const inboxTyping = (el: Loose) => (inInbox(el) && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && el.type === 'text'))) || !!el?.closest?.('.term-screen');
export const tlShowing = () => !tlEl('tl-cursor')!.hidden;
// A thread's card open floating (beside its pin, or a draft), not the panel's in-panel thread: an Escape
// over the viewer closes it before the viewer (kit-141 spec §Approach 7).
export const tlFloating = () => !tlEl('tl-card')!.hidden && !tlEl('tl-card')!.classList.contains('in-panel');
// The pin cursor at a point.
export function tlCursor(x: Loose, y: Loose) {
  document.documentElement.classList.add('tl-aiming');
  const cur = tlEl('tl-cursor');
  cur!.hidden = false;
  cur!.style.transform = `translate(${Math.round(x - 14)}px, ${Math.round(y - 35)}px)`;
}
// What is under it outlined (r: its box on the screen; spot: a point, not a thing), with a chip
// naming it: as text, since on the stage the name is the framed page's.
export function tlMark(r: Loose, spot: Loose, title: Loose, x: Loose, y: Loose) {
  const hl = tlEl('tl-hl'), chip = tlEl('tl-chip');
  Object.assign(hl!.style, { left: `${r.left - 3}px`, top: `${r.top - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px` });
  hl!.classList.toggle('spot', spot);
  hl!.hidden = false;
  chip!.textContent = title;
  Object.assign(chip!.style, { left: `${Math.round(Math.max(8, Math.min(x + 18, innerWidth - 270)))}px`, top: `${Math.round(Math.max(8, y - 36))}px` });
  chip!.hidden = false;
}
// The one element a subject's pin and card follow: the one in its home section (an observation is
// also in the Sensors feed, a question in a Decide row), else wherever main draws it. A question's home
// is its open card in the panel's Inbox tab (kit-100 spec §2.6), never the Answered list's copy.
export function tlHome(s: Loose) {
  if (s?.kind !== 'item') return null;
  const sel = `[data-subject="${CSS.escape(s.ref)}"]`;
  const k = s.ref.split(':')[0];
  const home = Object.hasOwn(threadsCoreState.T_HOME, k) ? threadsCoreState.T_HOME[k] : 'overview';
  return document.querySelector(home === 'inbox' ? `#th-inbox #questions ${sel}` : `main #${home} ${sel}`) ?? document.querySelector(`main ${sel}`);
}
// A Settings row's element, as Settings draws it (null when it isn't drawn).
export const settingRow = (key: Loose) => (key ? document.querySelector(`#settings [data-setting="${CSS.escape(key)}"]`) : null);
export const tlVisible = (el: Loose) => !!el && el.getClientRects().length > 0;
// The Inbox button's thread count: one class for the most pressing state, its number and its words.
export function tButton(c: Loose) {
  if (c.ready) { const w = `${c.ready} ready to accept${c.you ? `, ${c.you} your move` : ''}`; return { cls: 'ok', n: c.ready + c.you, title: w, label: w }; }
  if (c.you) { const w = `${c.you} your move`; return { cls: 'you', n: c.you, title: w, label: w }; }
  if (c.wait) { const w = `${c.wait} waiting on the supervisor`; return { cls: 'wait', n: c.wait, title: w, label: w }; }
  return { cls: null, n: 0, title: '', label: '' };
}
export const TH_MARK = { ready: ['ok', 'Ready to accept'], you: ['you', 'Your move'], wait: ['wait', 'Waiting on the supervisor'], with: ['with', 'With a session'], news: ['news', 'News'] };
// The time since a thread's last activity, short.
export function thAgo(iso: Loose) {
  const m = Math.floor((Date.now() - Date.parse(iso)) / 60000);
  if (!(m >= 0)) return '';
  return m < 1 ? 'now' : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
}
export const THREADS_KEY = 'devteam.threads.open';
export const TH_ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
export const thSeen = (el: Loose) => { if (!el) return false; const c = getComputedStyle(el); return c.display !== 'none' && c.visibility !== 'hidden' && el.getClientRects().length > 0; };
// --threads-w in pixels (380 above 900px)
export const thWidth = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--threads-w')) || 380;
