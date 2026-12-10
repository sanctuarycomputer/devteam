// kit-1002: library's statements that index.html runs at load, in its order (APPS.md: a view's module starts no work at
// its top level): the Library's ask of the fetch of origin (artRemotePing), the thumbnails' policy listener and their
// viewer observer, and the viewer bar's click and Escape listeners and its observer. bootLibrary() runs them once,
// from LibraryClient's effect. artRemotePing is index.html's const, assigned here once (render.ts reads it): null
// until the boot.
import { load } from '../data';
import { $ } from '../shell/page';
import { shell } from '../shell/state';
import { viewerState } from '../viewer/state';
import { renderLibrary } from './render';
import { THUMBS, thumbOut, thumbsFill } from './thumbs';
import { avMoreDraw, avPick, avPop, avPopsClose, avVersOpen } from './versions';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A4). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;


export let artRemotePing: Loose = null;

export function bootLibrary() {
// The Library's ask of the dashboard's fetch of origin (kit-750): while the page (a viewer tab too) is
// seen and shows the Library or an artifact on its stage, a POST of /api/artifact-remote every 10 s,
// one ask at a time, given up after 5 s. The POST is the demand that keeps origin fetched (a GET only
// reads, org-access A13); a closed or hidden page asks nothing, so nothing is fetched. A moved rev (a fetch moved a ref) loads the data at once (forced, past a
// read already out) rather than at the next poll; a change in stale draws the Library again. now() asks at once under the same guards,
// when the last ask is over 10 s old (renderLibrary, so opening the Library doesn't wait).
artRemotePing = (() => {
  let last: Loose = null, askedAt = 0, inFlight = false;
  const tick = async () => {
    if (document.visibilityState !== 'visible' || !(shell.PAGE_NOW === 'library' || viewerState.TS.kind === 'artifact') || inFlight) return;
    inFlight = true;
    askedAt = Date.now();
    const c = new AbortController(), t = setTimeout(() => c.abort(), 5000);
    let j: Loose = null;
    // a failed or given-up ask is no answer: the next tick asks again
    try {
      const r = await fetch('/api/artifact-remote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', signal: c.signal, cache: 'no-store' });
      j = r.ok ? await r.json() : null;
    } catch {} finally { clearTimeout(t); inFlight = false; }
    if (!j || typeof j !== 'object') return;
    const was = last;
    last = j;
    if (was && was.rev !== j.rev) load({ force: true });
    else if (!!was?.stale !== !!j.stale && shell.PAGE_NOW === 'library' && shell.DATA) renderLibrary((shell.DATA as Loose).library);
  };
  setInterval(tick, 10000);
  document.addEventListener('visibilitychange', () => void tick());
  return { now() { if (Date.now() - askedAt > 10000) void tick(); }, status: () => last };
})();
// a frame this page's frame-src refuses (on a laptop, a preview's own origin) goes at once, before Chrome's
// error page shows in it: the blocked address's origin must be the frame's exactly
document.addEventListener('securitypolicyviolation', (e: Loose) => {
  if (!String(e.violatedDirective).startsWith('frame-src')) return;
  let o: Loose;
  try { o = new URL(e.blockedURI).origin; } catch { return; }
  let out = false;
  for (const b of [...THUMBS.live]) {
    try { if (new URL((b as Loose).dataset.thumbSrc, location.href).origin === o) { thumbOut(b, 'failed'); out = true; } } catch {}
  }
  if (out) thumbsFill();
});
// the viewer opened or closed: its frames out, or back into the boxes in view
new MutationObserver(() => { if (THUMBS.io) thumbsFill(); }).observe(($('artifact-view') as Loose), { attributes: true, attributeFilter: ['hidden'] });
// the pill opens its list, an option shows its version, the tile opens its menu; a click anywhere else closes them
document.addEventListener('click', (e: Loose) => {
  const t = e.target instanceof Element ? e.target : null;
  if (!t) return;
  const o = t.closest('#av-vers [role="option"]');
  if (o) return void avPick(o);
  const list = $('av-vers'), menu = $('av-pub-menu'), more = $('av-more-menu');
  // one pop open at a time
  const only = (keep: Loose) => { for (const el of [list, menu, more]) if (el && el !== keep && !el.hidden) avPop(el, false); };
  if (t.closest('#av-ver')) {
    only(list);
    return void (list!.hidden ? avVersOpen() : avPop(list, false));
  }
  if (menu && t.closest('button#av-pub')) {
    only(menu);
    return void avPop(menu, menu.hidden);
  }
  if (more && t.closest('#av-more')) {
    only(more);
    // drawn afresh on opening, so a Copied from the last time doesn't stay
    if (more.hidden) { (more as Loose)._html = null; avMoreDraw(); }
    return void avPop(more, more.hidden);
  }
  // a link or Copy public link picked closes its menu; a disabled item and its reason leave it open
  if (!t.closest('.av-pop') || t.closest('#av-pub-menu a, #av-more-menu a, #av-more-menu button:not(:disabled):not([data-forget])')) avPopsClose();
});
// Escape with a list open over the shown viewer closes only the list, never the viewer: ahead of every other Escape
// (capture, on window); with the viewer hidden it holds nothing
window.addEventListener('keydown', (e: Loose) => {
  if (e.key !== 'Escape' || $('artifact-view')!.hidden) return;
  const open = ['av-vers', 'av-pub-menu', 'av-more-menu'].map((id: Loose) => $(id)).filter((el: Loose) => el && !el.hidden);
  if (!open.length) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  for (const el of open) avPop(el, false);
}, true);
// the viewer closed (however: X, Back, Escape, a route): its lists close with it
new MutationObserver(() => { if ($('artifact-view')!.hidden) avPopsClose(); }).observe(($('artifact-view') as Loose), { attributes: true, attributeFilter: ['hidden'] });
}
