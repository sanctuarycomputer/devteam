// kit-1002: the Library's thumbnails (index.html's library-thumbs block): a sandboxed, inert frame per box in view, at
// most THUMB_MAX at once. Its two statements that run at load are in boot.ts.
import { $ } from '../shell/page';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A4). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;


// The Library's thumbnails (kit-92): a box with a frame source (data-thumb-src) gets a sandboxed, inert frame
// while it is in view, at most THUMB_MAX at once in all (an open peek's box first, then the grid's, top first);
// one whose load hasn't fired THUMB_WAIT ms after it went in, or that this page's policy refuses, is taken out
// and the box keeps its icon until its card is drawn anew. data-thumb: icon | live | failed. Frames are only put
// in and taken out here; a poll keeps the nodes. A frame is laid out at 1280 px wide (a desktop page) and scaled to
// its box, the scale kept as the box resizes.
export const THUMB_MAX = 12, THUMB_WAIT = 5000;
export const THUMB_W = 1280;
// io: one IntersectionObserver; ro: one ResizeObserver; watched: the boxes it observes; seen: those in view; live: those holding a frame
export const THUMBS = { io: null, ro: null, watched: new Set(), seen: new Set(), live: new Set() };
// Watches every .lib-thumb under root once (a box seen before is left alone), then fills the free slots.
export function thumbsWatch(root: Loose) {
  THUMBS.io ??= (new IntersectionObserver((es: Loose) => {
    for (const e of es) if (e.isIntersecting) THUMBS.seen.add(e.target); else THUMBS.seen.delete(e.target);
    thumbsFill();
  }) as Loose);
  // a box no longer in the page (its card patched away), in view or not, framed or not: unobserved, so the
  // observer doesn't keep the detached card alive; its frame's slot is freed
  for (const b of THUMBS.watched) {
    if ((b as Loose).isConnected) continue;
    (THUMBS.io! as Loose).unobserve(b);
    THUMBS.watched.delete(b);
    THUMBS.seen.delete(b);
    if (THUMBS.live.has(b)) thumbOut(b, 'icon');
  }
  for (const b of root.querySelectorAll('.lib-thumb')) {
    if (b._thumbs) continue;
    b._thumbs = true;
    b.dataset.thumb ||= 'icon';
    // a link's site icon that fails goes, the link icon in its place
    for (const img of b.querySelectorAll(':scope > img')) {
      const gone = () => { const i = document.createElement('i'); i.className = 'icon-link'; i.setAttribute('aria-hidden', 'true'); img.replaceWith(i); };
      if (img.complete && !img.naturalWidth && img.getAttribute('src')) gone(); else img.addEventListener('error', gone, { once: true });
    }
    if (b.dataset.thumbSrc) { (THUMBS.io! as Loose).observe(b); THUMBS.watched.add(b); }
  }
  thumbsFill();
}
// Frames out of boxes gone or out of view, then into the boxes in view, in page order, up to the cap. The large
// viewer open over the page covers every box (the observer can't tell): no frame then, so none runs unseen, and no
// copy of the page on the stage talks to this window beside the stage's own frame (a thumbnail's page says what the
// stage's says, from a frame of another size).
export function thumbsFill() {
  const covered = !$('artifact-view')!.hidden;
  for (const b of THUMBS.seen) if (!(b as Loose).isConnected) { THUMBS.seen.delete(b); (THUMBS.io! as Loose).unobserve(b); }
  for (const b of THUMBS.live) if (covered || !(b as Loose).isConnected || !THUMBS.seen.has(b)) thumbOut(b, 'icon');
  if (covered) return;
  const want = [...THUMBS.seen].filter((b: Loose) => !THUMBS.live.has(b) && b.dataset.thumb !== 'failed' && b.dataset.thumbSrc)
    .sort((a: Loose, c: Loose) => (a.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  // an open peek's box takes a slot first: with none free, the grid's frame farthest from the viewport's centre
  // goes (its box stays seen, and takes a slot again once the peek's is freed)
  const inPeek = (b: Loose) => !!b.closest('#drawer');
  const far = (b: Loose) => { const r = b.getBoundingClientRect(); return Math.hypot((r.left + r.right - innerWidth) / 2, (r.top + r.bottom - innerHeight) / 2); };
  for (const b of want.filter(inPeek)) {
    if (THUMBS.live.size >= THUMB_MAX) {
      const out = [...THUMBS.live].filter((x: Loose) => !inPeek(x)).sort((x: Loose, y: Loose) => far(y) - far(x))[0];
      if (!out) break;
      thumbOut(out, 'icon');
    }
    thumbIn(b);
  }
  for (const b of want) {
    if (THUMBS.live.size >= THUMB_MAX) break;
    if (!inPeek(b)) thumbIn(b);
  }
}
// A box's frame is 1280 px wide and as tall as the box is at that scale: --thumb-k scales it down to the box.
export function thumbScale(b: Loose) {
  const k = b.clientWidth / THUMB_W;
  b.style.setProperty('--thumb-k', String(k));
  b.style.setProperty('--thumb-h', k > 0 ? `${b.clientHeight / k}px` : '720px');
}
export function thumbIn(b: Loose) {
  const f = document.createElement('iframe');
  // scripts only: no same origin, so a frame of this dashboard's own origin can't reach the page
  f.setAttribute('sandbox', 'allow-scripts');
  f.setAttribute('loading', 'lazy');
  f.setAttribute('tabindex', '-1');
  f.setAttribute('aria-hidden', 'true');
  f.src = b.dataset.thumbSrc;
  let loaded = false;
  f.addEventListener('load', () => { loaded = true; }, { once: true });
  b._thumbFrame = f;
  // when it went in (the page's clock), stamped before the wait starts
  b.dataset.thumbAt = String(performance.now());
  b._thumbTimer = setTimeout(() => { if (!loaded && b._thumbFrame === f) { thumbOut(b, 'failed'); thumbsFill(); } }, THUMB_WAIT);
  thumbScale(b);
  THUMBS.ro ??= (new ResizeObserver((es: Loose) => { for (const e of es) thumbScale(e.target); }) as Loose);
  (THUMBS.ro! as Loose).observe(b);
  b.append(f);
  b.dataset.thumb = 'live';
  THUMBS.live.add(b);
}
// A box's frame out; failed: not tried again (the box is no longer watched)
export function thumbOut(b: Loose, state: Loose) {
  clearTimeout(b._thumbTimer);
  b._thumbFrame?.remove();
  b._thumbFrame = null;
  (THUMBS.ro as Loose)?.unobserve(b);
  THUMBS.live.delete(b);
  b.dataset.thumb = state;
  if (state === 'failed') { THUMBS.seen.delete(b); THUMBS.watched.delete(b); (THUMBS.io as Loose)?.unobserve(b); }
}
