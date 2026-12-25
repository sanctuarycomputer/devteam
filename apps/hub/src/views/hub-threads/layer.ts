// kit-1011 (ruling m-20261129-230908207): hub-threads, the pin layer: what a point is on, the pin cursor and pin mode, where a card opens, the drafts (H 2584-2797, but the lib's lines and the boot's listeners): ported
// statement for statement from hub.html at 91c788ae by checks/gen.mjs (the ticket's records), in H's order and words.
// Nothing runs at the module's top level but its declarations.
import { OP_PARTS, T_TITLE_MAX, T_TURN_MAX, tBytes, tCut, tlDraftKey, tLine, tPlace, tRoom } from '../../lib/hub-threads-rules';
import { $ } from '../hub-shell/panes';
import { tlDraw } from './card';
import { hubShellState as hs } from '../hub-shell/state';
import { hubThreadsState } from './state';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- nodes with attached fields, and the server's JSON
type Loose = any;
// hub.html's TL: the view's state object (state.ts), which nothing reassigns
const TL = hubThreadsState.TL;

export const lsGet = (k: Loose) => { try { return JSON.parse(localStorage.getItem(k) as string); } catch { return null; } };
export const lsSet = (k: Loose, v: Loose) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
export const lsDel = (k: Loose) => { try { localStorage.removeItem(k); } catch {} };
export const tlOwn = (e: Loose) => !!e?.closest?.('#tl, #tl-pins');
export const tlActive = () => hs.selected === hs.OVERVIEW && document.visibilityState === 'visible';
export const tlShowing = () => !$('tl-cursor').hidden;
export const typingIn = (e: Loose) => !!e && (e.tagName === 'TEXTAREA' || e.tagName === 'INPUT' || e.isContentEditable);
// What a point is on: the part of the Overview under it that paintOverview named (data-pin), with
// its project when it is in a card. Blank space names nothing, and gets no pin.
export function tlHitAt(x: Loose, y: Loose) {
  const at = document.elementsFromPoint(x, y).find((e: Loose) => !tlOwn(e));
  const part: Loose = at && hs.ovBody.contains(at) ? at.closest('[data-pin]') : null;
  if (!part || !OP_PARTS.includes(part.dataset.pin)) return null;
  const selector = part.dataset.pin;
  const label = tCut(tLine(part.dataset.says ?? part.textContent, 200), 300);
  const card: Loose = part.closest('.ov-card');
  if (!card) return ['headline', 'summary'].includes(selector) ? { el: part, title: label || 'The Overview', subject: { selector, label, root: null, name: null } } : null;
  const root = card.dataset.root;
  const it = root ? hs.items.get(root) : null;
  // a root the kit would refuse (not a path, not one line, too long) is no subject
  if (!it || !root.startsWith('/') && !/^[A-Za-z]:[\\/]/.test(root) || tLine(root, 600) !== root || tBytes(root) > 500) return null;
  const name = tCut(tLine(it.x.name, 120), 120) || 'project';
  return { el: part, title: tLine(['card', 'name'].includes(selector) || !label ? name : `${name}: ${label}`, T_TITLE_MAX), subject: { selector, label, root, name } };
}
// Where a subject is drawn now: its project's card by root, then its part; an attention line by
// its words, and when the line has gone, the list it was in, then the card. null: not on the page.
export function tlTarget(s: Loose) {
  if (!s) return null;
  if (!s.root) return hs.ovBody.querySelector(`[data-pin="${s.selector}"]`);
  const card = [...hs.ovBody.querySelectorAll('.ov-card')].find((c: Loose) => c.dataset.root === s.root);
  if (!card) return null;
  if (s.selector === 'card') return card;
  if (s.selector === 'attention') return [...card.querySelectorAll('[data-pin="attention"]')].find((e: Loose) => e.dataset.says === s.label) ?? card.querySelector('.ov-att') ?? card;
  return card.querySelector(`[data-pin="${s.selector}"]`) ?? card;
}
// The pin cursor at a point, what is under it outlined, and a chip with its name.
export function tlShow(x: Loose, y: Loose) {
  const hit = tlHitAt(x, y);
  TL.hit = hit ? { ...hit, x, y } : null;
  if (!hit) { tlHide(); return; }
  document.documentElement.classList.add('tl-aiming');
  const cur = $('tl-cursor');
  cur.hidden = false;
  cur.style.transform = `translate(${Math.round(x - 14)}px, ${Math.round(y - 35)}px)`;
  const r = hit.el.getBoundingClientRect();
  const hl = $('tl-hl'), chip = $('tl-chip');
  Object.assign(hl.style, { left: `${r.left - 3}px`, top: `${r.top - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px` });
  hl.hidden = false;
  chip.textContent = hit.title;
  Object.assign(chip.style, { left: `${Math.round(Math.max(8, Math.min(x + 18, innerWidth - 270)))}px`, top: `${Math.round(Math.max(8, y - 36))}px` });
  chip.hidden = false;
}
export function tlHide() {
  TL.hit = null;
  document.documentElement.classList.remove('tl-aiming');
  for (const id of ['tl-cursor', 'tl-hl', 'tl-chip']) $(id).hidden = true;
}
// Pin mode: pointing without Shift, for a finger or a long look around, until Esc or Pin again.
export function tlPinMode(on: Loose) {
  TL.pin = on;
  $('tl-pinbtn').setAttribute('aria-pressed', String(on));
  document.documentElement.classList.toggle('tl-pinning', on);
  if (!on) tlHide();
}
// Another tab chosen: the layer is the Overview's alone.
export function tlLeave() { if (TL.pin) tlPinMode(false); tlHide(); }
export const tlCan = () => hs.selected === hs.OVERVIEW && TL.avail === true;
// A card for a thread about to start; nothing is written until the owner sends the first words.
export function tlStart(hit: Loose) {
  TL.open = null;
  TL.draft = { subject: hit.subject, title: hit.title };
  tlDraftPrune();
  tlDraw();
  $('tl-c-text')?.focus();
}
// Beside what it is about, wherever that is drawn now; in the dock when it isn't on the page (or the
// thread has no subject); a bottom sheet on a narrow screen.
export function tlPlaceCard() {
  const card = $('tl-card');
  if (card.hidden || (TL.pressed && card.contains(TL.pressed))) return;
  const t = TL.open ? TL.threads.find((x: Loose) => x.id === TL.open) : null;
  const target = tlTarget(t ? t.subject : TL.draft?.subject);
  const r = target?.getBoundingClientRect();
  // what it is about, scrolled out of the Overview's box: the card waits in the dock
  const box = hs.ovEl.getBoundingClientRect();
  const seen = r && r.bottom > box.top && r.top < box.bottom;
  const p = seen ? tPlace(r, card.offsetWidth || 360, card.offsetHeight || 420, innerWidth, innerHeight) : { sheet: innerWidth < 640, dock: true };
  card.classList.toggle('sheet', !!p.sheet);
  card.classList.toggle('in-dock', !p.sheet && !!p.dock);
  card.style.left = p.sheet || p.dock ? '' : `${p.left}px`;
  card.style.top = p.sheet || p.dock ? '' : `${p.top}px`;
}
export const tlDraftGet = (key: Loose) => { const d = lsGet(tlDraftKey(key)); return typeof d?.text === 'string' ? d.text : ''; };
export const tlDraftSet = (key: Loose, text: Loose) => (text ? lsSet(tlDraftKey(key), { text, at: Date.now() }) : lsDel(tlDraftKey(key)));
export function tlDraftPrune() {
  try { for (const k of Object.keys(localStorage)) if ([tlDraftKey('new:'), tlDraftKey('pending-')].some((x: Loose) => k.startsWith(x)) && !(Date.now() - (lsGet(k)?.at ?? 0) < 7 * 86400000)) lsDel(k); } catch {}
}
export function tlBytes() { const n = tRoom($('tl-c-text').value.trim()); const b = $('tl-c-bytes'); b.textContent = n > T_TURN_MAX * 0.8 ? `${n} / ${T_TURN_MAX} bytes` : ''; b.classList.toggle('err', n > T_TURN_MAX); }
