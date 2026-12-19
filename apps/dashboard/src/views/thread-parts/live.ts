// @ts-nocheck: index.html's JS moved as is (as shared/presence/index.ts is), and strict TypeScript can't check its
// body without changing it.
// thread-parts@1 (kit-1758): the mark on what someone else just changed, filled by kit-1765 (index.html's presenceLive
// region, kit-638), and with it the viewer's artifact cursors (index.html's presenceArtCursors, kit-637), which the
// page runs as its script loads, before its boot starts presence.
//   liveIs(key)      key: u:<turn id> or t:<thread id>; true while that turn or thread arrived live, within LIVE.ms
//   liveSettle()     marks what a read set off by changed brought
//   liveFlashSoon()  each arrival drawn gets its fade, once, after the draw
//   bootLive()       the region's load statements, run once by thread's client: liveStart(), and the artifact cursors
// A port reads its imports inside its functions, never at load: the seam tests load a part with its imports faked
// (test/lib/load-part.mjs), and a fake read at load fails its case.
// Each line is the page's but for these: `export ` before a function the seam names; TL is the threads panel's state's
// (threadsPanelState.TL), TS the viewer's (viewerState.TS); presenceArtCursors is set by startArtCursors(), which
// bootLive runs once, in place of the page's IIFE at load.
// `Loose` is `any`: index.html's values have no declared types.
import { $ } from '../shell/page';
import { presence } from '../../shared/presence';
import { tBox } from '../../lib/threads-core-rules';
import { thAgo } from '../../lib/threads-panel-rules';
import { tlPins, tsFrame, tsOn, tsPost } from '../thread';
import { threadsPanelState } from '../threads-panel/state';
import { viewerState } from '../viewer/state';

type Loose = any;

export const UNFILLED: readonly string[] = [];

/* presenceLive start */
// What someone else adds, shown as it comes (kit-638, the design's "Live changes"). presStart's hook reads the threads
// at once on presence's changed, and /api/data at most once every 3 s; this marks what such a read brought. On changed
// (or a welcome after a drop) the threads as they are now are kept as the before; a read landing after it that brings
// a turn (by its u) or a thread (its pin) the before lacked brings an arrival: someone else's, never your own, shown
// for LIVE.ms (a minute) with the class tl-arrived and "just now", its highlight a fade by element.animate (the class
// is the hook; no stylesheet rule), and when the minute is up both go without waiting for a redraw (liveExpire). The
// before is settled on every draw of the threads (tlPins runs on each), so only a read that a changed set off marks.
// While the socket is live the card's 2 s poll and the viewer's 5 s poll skip (tlCard, viewerBoot), since changed
// replaces them; on a drop they run again and nothing more is marked.
// fresh: what was written longer ago than this (a reply that waited while the tab was hidden, read on the welcome
// after) came by this read, but not just now, so it isn't marked
const LIVE = { before: null, upto: 0, arrived: new Map(), flashed: new Set(), ms: 60000, fresh: 120000, timer: null };
// a turn is yours when it is the owner's and names the person this page is (a laptop's, with no person: the owner)
const liveOwn = (u) => !!u && u.by === 'owner' && (u.person?.id ?? 'owner') === (presence.you()?.id ?? 'owner');
function liveStart() {
  // once every handler for the message has run, so the read presChanged began is the one waited for, in either
  // order; and only once the threads were read at all, so a page's first read is never all arrivals
  const armed = () => queueMicrotask(() => {
    if (!threadsPanelState.TL.have) return;
    LIVE.before ??= new Set(threadsPanelState.TL.raw.flatMap((t) => [`t:${t.id}`, ...(t.turns ?? []).filter((u) => u.id).map((u) => `u:${u.id}`)]));
    LIVE.upto = threadsPanelState.TL.seq;
  });
  presence.onChanged(armed);
  presence.onLive(({ again }) => { if (again) armed(); });
  presence.onDrop(() => { LIVE.before = null; });
}
// what the server's threads bring that the before lacked, marked; the before let go once the read begun for the
// last changed has landed
export function liveSettle() {
  if (!LIVE.before) return;
  const now = Date.now();
  const saw = (k, own, at) => {
    if (LIVE.before.has(k)) return;
    LIVE.before.add(k);
    if (own || !(now - Date.parse(at) < LIVE.fresh)) return;
    LIVE.arrived.set(k, now);
    // one timer, for the oldest mark's end: liveExpire takes back every mark whose minute is up and sets the next
    if (LIVE.timer === null) LIVE.timer = setTimeout(liveExpire, LIVE.ms + 50);
  };
  for (const t of threadsPanelState.TL.raw) {
    saw(`t:${t.id}`, liveOwn(t.turns?.[0]), t.created_at);
    for (const u of t.turns ?? []) if (u.id) saw(`u:${u.id}`, liveOwn(u), u.at);
  }
  if (threadsPanelState.TL.have >= LIVE.upto) LIVE.before = null;
}
// whether a turn (u:<id>) or thread (t:<id>) arrived live within LIVE.ms
export function liveIs(k) {
  liveSettle();
  const at = LIVE.arrived.get(k);
  if (at === undefined) return false;
  if (Date.now() - at < LIVE.ms) return true;
  LIVE.arrived.delete(k);
  if (!LIVE.arrived.size) LIVE.flashed.clear();
  return false;
}
// each arrival drawn gets its fade once (by its u, or its pin's thread), after the draw that put it in
function liveFlash() {
  for (const el of document.querySelectorAll('.tl-arrived')) {
    const k = el.dataset.u ? `u:${el.dataset.u}` : el.dataset.tlPin ? `p:${el.dataset.tlPin}` : null;
    if (!k || LIVE.flashed.has(k) || typeof el.animate !== 'function') continue;
    LIVE.flashed.add(k);
    el.animate([{ boxShadow: '0 0 0 4px var(--blue)' }, { boxShadow: '0 0 0 4px transparent' }], { duration: 2400, easing: 'ease-out' });
  }
}
export const liveFlashSoon = () => setTimeout(liveFlash, 0);
// a minute up: each drawn turn whose mark is over loses the class, and its "just now" becomes an age the card keeps
// current (data-age, as tlTurns draws one); the pins are drawn again; a timer for any mark still on
function liveExpire() {
  LIVE.timer = null;
  // every mark whose minute is up goes, drawn or not, so the map empties and the timer stops
  const now = Date.now();
  for (const [k, at] of LIVE.arrived) if (now - at >= LIVE.ms) LIVE.arrived.delete(k);
  if (!LIVE.arrived.size) LIVE.flashed.clear();
  for (const el of document.querySelectorAll('.tl-turn.tl-arrived[data-u]')) {
    if (liveIs(`u:${el.dataset.u}`)) continue;
    el.classList.remove('tl-arrived');
    const a = el.querySelector(':scope > .meta [data-live-age]');
    if (a) { a.dataset.age = a.dataset.liveAge; delete a.dataset.liveAge; a.textContent = thAgo(a.dataset.age) || 'now'; }
  }
  tlPins();
  // tlPins above may have armed one: one timer only, for the oldest mark left, or none
  clearTimeout(LIVE.timer);
  LIVE.timer = LIVE.arrived.size ? setTimeout(liveExpire, Math.max(50, Math.min(...LIVE.arrived.values()) + LIVE.ms + 50 - Date.now())) : null;
}
/* presenceLive end */
// index.html's top-level `const LIVE`, read and set by test/presence-live.test.mjs (A28d: LIVE.ms), on the page as TL is
if (typeof window !== 'undefined') Object.defineProperty(window, 'LIVE', { get: () => LIVE, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });

// index.html's presenceArtCursors, set once by startArtCursors()
export let presenceArtCursors: Loose = null;
function startArtCursors() {
  if (presenceArtCursors !== null) return;
  presenceArtCursors =
/* presenceArtCursors start */
// ---- others' cursors inside an artifact open in the viewer (kit-637; presence@1 §6, §10) ----
// The stage's lens says where the pointer is in the artifact (pointer); this page says it to the others as a move,
// at most 15 a second, the last word always said, with the stage's artifact as its art (<slug>@<version>, spelled as
// the head and a viewer tab spell it, so one version is one spot). The frame may run out of process, so a real mouse
// leaving it can give the lens no event: the viewer's own mouseleave on the frame is a leave too. At phone width or with
// a coarse pointer (the block's own rule, where it draws no cursor) a pointer is said as a leave. Others on this spot
// are drawn in the stage's own layer over the frame, each placed by the lens (place, placed): their selectors go to
// the frame and are never looked up in this document. Only the stage's frame is heard, and only on an artifact.
(() => {
  const P = { off: typeof matchMedia === 'function' ? matchMedia('(max-width: 700px), (pointer: coarse)') : null, at: -Infinity, timer: null, next: undefined, last: null, moves: new Map(), asked: new Map(), sent: '[]', rects: new Map(), layer: null };
  const GAP = 67;
  const bytes = (v) => { let n = 0; for (const c of v) { const u = c.codePointAt(0); n += u < 0x80 ? 1 : u < 0x800 ? 2 : u < 0x10000 ? 3 : 4; } return n; };
  const fraction = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;
  const anchor = (k) => typeof k === 'string' && k !== '' && bytes(k) <= 200;
  // the stage's artifact as presence spells it (presHere's spelling); none for a version no head carries, or no artifact shown
  function art() {
    if (viewerState.TS.kind !== 'artifact' || !viewerState.TS.slug || !tsOn()) return null;
    const at = String(viewerState.TS.at ?? '');
    const ver = at === 'main' ? 'main' : at.startsWith('tree:') ? `tree/${at.slice(5)}` : /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(at) ? `wt/${at}` : null;
    return ver ? `${viewerState.TS.slug}@${ver}` : null;
  }
  // my pointer: null (it left) or { k, x, y }; one gate for both: at once outside a gap, else the newest kept and said
  // once at the gap's end, so nothing queues and the last word arrives
  function pointer(a) {
    P.next = a && P.off && P.off.matches ? null : a;
    if (P.timer !== null) return;
    const wait = P.at + GAP - Date.now();
    if (wait <= 0) return void say();
    P.timer = setTimeout(() => { P.timer = null; say(); }, wait);
  }
  function say() {
    const a = P.next, where = art();
    P.next = undefined;
    // a leave after a leave says nothing more
    if (a === undefined || !where || (a === null && P.last === null)) return;
    P.at = Date.now();
    P.last = a;
    presence.send(a, { art: where });
  }
  // the people beside me: each shown connection on my spot, never my own person's
  function beside() {
    const key = (at) => JSON.stringify(['page', 'tab', 'peek', 'art'].map((k) => at[k] ?? null));
    const mine = key(presence.spot()), you = presence.you(), on = new Set();
    for (const p of presence.people() || []) {
      if (!p || typeof p !== 'object' || (you && p.id === you.id) || !Array.isArray(p.conns)) continue;
      for (const c of p.conns) if (c && typeof c.conn === 'string' && c.visible === true && c.at && typeof c.at === 'object' && key(c.at) === mine) on.add(c.conn);
    }
    return on;
  }
  // the lens asked where the anchors of the people beside me are, the first 8; asked again only when the list
  // changes, an empty list once to stop it. Never on a preview's lens
  function ask() {
    const on = beside();
    for (const conn of [...P.moves.keys()]) if (!on.has(conn)) P.moves.delete(conn);
    if (viewerState.TS.kind !== 'artifact') { P.sent = '[]'; P.asked.clear(); P.rects.clear(); return; }
    const anchors = (art() ? [...P.moves] : []).slice(0, 8).map(([id, k]) => ({ id, k }));
    const s = JSON.stringify(anchors);
    if (s === P.sent) return;
    P.sent = s;
    P.asked = new Map(anchors.map((x) => [x.id, x.k]));
    const ks = new Set(P.asked.values());
    for (const k of [...P.rects.keys()]) if (!ks.has(k)) P.rects.delete(k);
    tsPost({ type: 'place', anchors });
  }
  // where the lens says each asked anchor is, in the frame's viewport; only for an id asked, under the k it was asked for
  function placed(rects) {
    if (!Array.isArray(rects)) return;
    for (const r of rects.slice(0, 8)) {
      if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !P.asked.has(r.id)) continue;
      const k = P.asked.get(r.id), box = r.rect === null ? null : tBox(r.rect, ['x', 'y', 'w', 'h']);
      if (box) P.rects.set(k, box);
      else if (r.rect === null) P.rects.delete(k);
    }
    draw();
  }
  // the stage's layer: over the frame, under the overlay Shift raises (z-index 2), never taking the pointer
  function layer() {
    if (P.layer && P.layer.isConnected) return P.layer;
    const l = document.createElement('div');
    l.className = 'av-cursors';
    l.setAttribute('aria-hidden', 'true');
    l.style.cssText = 'position: absolute; inset: 0; z-index: 1; overflow: hidden; pointer-events: none';
    $('av-stage').appendChild(l);
    P.layer = l;
    return l;
  }
  // an anchor's box in the layer: the lens's rect, moved by where the frame sits in the layer; nothing off an artifact
  function place(k) {
    const r = art() ? P.rects.get(k) : null;
    if (!r) return null;
    const f = tsFrame().getBoundingClientRect(), l = layer().getBoundingClientRect();
    return { x: f.left - l.left + r.x, y: f.top - l.top + r.y, w: r.w, h: r.h };
  }
  const draw = () => presence.drawCursors(layer(), place);
  window.addEventListener('message', (e) => {
    if (viewerState.TS.kind !== 'artifact' || e.source !== tsFrame()?.contentWindow) return;
    const m = e.data;
    if (!m || typeof m !== 'object' || m.lens !== 1) return;
    if (m.type === 'pointer') {
      if (m.k === null) pointer(null);
      else if (anchor(m.k) && fraction(m.x) && fraction(m.y)) pointer({ k: m.k, x: m.x, y: m.y });
    } else if (m.type === 'placed') placed(m.rects);
    // a page newly loaded in the frame: its lens has no place yet, and my last pointer named the page before
    else if (m.type === 'ready') { P.sent = '[]'; P.rects.clear(); ask(); if (P.last) pointer(null); }
  });
  $('av-stage').addEventListener('mouseleave', (e) => { if (e.target === tsFrame() && viewerState.TS.kind === 'artifact') pointer(null); }, true);
  presence.onMove((m) => {
    if (typeof m.conn !== 'string') return;
    if (m.a && typeof m.a === 'object' && anchor(m.a.k) && fraction(m.a.x) && fraction(m.a.y)) P.moves.set(m.conn, m.a.k);
    else P.moves.delete(m.conn);
    ask();
  });
  presence.onPeople(ask);
  presence.onDrop(() => { P.moves.clear(); ask(); });
  draw();
  return { art, pointer, place };
})();
/* presenceArtCursors end */
}

// the page's load statements for both regions: the cursors' IIFE as its script loads, liveStart() before presStart()
export function bootLive() {
  startArtCursors();
  liveStart();
}
