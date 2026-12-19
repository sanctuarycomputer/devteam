// thread-parts@1 (kit-1758): a pin's crop on the subject card, filled by kit-1761: index.html's qt-subject region from
// SJ_CROP to the sj-crop element's definition (kit-723). sjCard (subject-card.ts) writes <sj-crop>; bootCrop, run once
// by thread's client, defines the element. Its CSS is subject-card.css's, as index.html has it in qt-subject-css.
// index.html's TL, VIEWER and TAB are threadsPanelState.TL, viewer() and dataState.TAB.
// A part reads its imports inside its functions, never at load (test/lib/load-part.mjs): the element's class extends
// HTMLElement, which Node lacks, so it is made inside bootCrop.
// UNFILLED stays, empty: the seam test reads it.
import { dataState } from '../data/state';
import { viewer } from '../shell/state';
import { tCut, tLensMessage, tLine } from '../threads-core';
import { threadsCoreState } from '../threads-core/state';
import { tlInboxHome, tlRowOf } from '../threads-panel';
import { threadsPanelState } from '../threads-panel/state';
import { artSrc } from '../viewer';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = [];

// The pin's crop (kit-723, E2 "crop later"): a Shift-click thread's card shows the spot itself, scaled, its pin's
// number on it, in place of the icon. Drawn, never stored: a page spot from the live page (its section copied into a
// shadow root, so no id, class rule or query of the page's meets the copy), an artifact spot from that version of the
// artifact in a small frame of its own, its lens finding the anchor. A spot that can't be found keeps the icon.
const SJ_CROP = { k: 0.25, fw: 1280, fh: 800, wait: 8000 };
// The threads whose crop was drawn: a card rebuilt (each turn, each typing dot) keeps the crop's box while it draws
// again, so the card's height doesn't jump
const SJ_KEPT = new Set<Loose>();
let SJ_SEQ = 0;
// The page's own style sheets, once, for the copies (the font sheets are the page's links, copied)
let SJ_SHEETS: Loose = null;
function sjSheets() {
  if (SJ_SHEETS) return SJ_SHEETS;
  SJ_SHEETS = [];
  for (const st of document.querySelectorAll('style')) { try { const c = new CSSStyleSheet(); c.replaceSync(st.textContent!); SJ_SHEETS.push(c); } catch {} }
  // kit-1761: the app's own CSS is in <link> files, not <style>: each loaded sheet the page may read is copied too, so the
  // copy has the page's rules when it is measured (a link cloned into the shadow root loads after, and the pin lands off)
  for (const l of document.querySelectorAll('link[rel="stylesheet"]') as Loose) { try { const r = l.sheet?.cssRules; if (!r) continue; const c = new CSSStyleSheet(); c.replaceSync([...r].map((x: Loose) => x.cssText).join('\n')); SJ_SHEETS.push(c); } catch {} }
  return SJ_SHEETS;
}
// The section a page spot is on, and the row it names (a Settings row, a suggestion), or null when the spot can't be
// found: the old Inbox page, a view with no section, another Loop tab, a section whose heading isn't the pinned one.
function sjSpotOn(s: Loose) {
  if (s?.kind !== 'page' || typeof s.view !== 'string' || tlInboxHome({ subject: s })) return null;
  const row = tlRowOf(s) as Loose;
  if (row) { const sec = row.el?.closest('main.page > section[data-page]'); return sec ? { sec, row: row.el } : null; }
  const [id, tab] = s.view.slice(1).split('/');
  const sec = document.getElementById(id);
  if (!sec?.matches('main.page > section[data-page]')) return null;
  if (sec.id === 'loop' && tab && tab !== dataState.TAB) return null;
  const h = sec.querySelector('h2');
  const heading = tCut(tLine((h?.firstChild?.textContent || h?.textContent || (threadsCoreState.T_SECTIONS as Loose)[sec.id] || '').trim(), 300), 300);
  if (typeof s.quote === 'string' && s.quote && s.quote !== heading) return null;
  return { sec, row: null };
}
// Place a layer in a crop of w by h so the point p (in the crop's coordinates, the layer at scale k from its corner)
// is at its middle, kept inside the box [l, t, r, b] the layer shows; the point's place after, for the pin.
function sjPlace(layer: Loose, p: Loose, [l, t, r, b]: Loose, w: Loose, h: Loose) {
  const fit = (want: Loose, lo: Loose, hi: Loose, size: Loose) => (hi - lo <= size ? size / 2 - (lo + hi) / 2 : Math.min(-lo, Math.max(size - hi, want)));
  const dx = fit(w / 2 - p.x, l, r, w), dy = fit(h / 2 - p.y, t, b, h);
  layer.style.transform = `translate(${dx}px, ${dy}px) scale(${SJ_CROP.k})`;
  return { x: p.x + dx, y: p.y + dy };
}
// What a copy of the page must not do: load a page or media of its own (a Library thumbnail is a live frame), or
// draw a crop in a crop. Each is an empty box of its size; a canvas gets its pixels.
const SJ_INERT = 'iframe, frame, object, embed, video, audio, sj-crop';
function sjQuiet(orig: Loose, copy: Loose) {
  const os = orig.querySelectorAll(SJ_INERT), cs = copy.querySelectorAll(SJ_INERT);
  cs.forEach((c: Loose, i: Loose) => { const r = os[i]?.getBoundingClientRect(), d = document.createElement('div'); d.className = c.className; d.style.cssText = `width: ${r?.width || 0}px; height: ${r?.height || 0}px;`; c.replaceWith(d); });
  const ok = orig.querySelectorAll('canvas'), ck = copy.querySelectorAll('canvas');
  ck.forEach((k: Loose, i: Loose) => { try { if (ok[i]?.width && ok[i]?.height) k.getContext('2d').drawImage(ok[i], 0, 0); } catch {} });
}
// the element (index.html's class SjCrop), made when bootCrop runs
function sjCropClass() {
  return class SjCrop extends HTMLElement {
    stop: Loose;
    halt: Loose;
    connectedCallback() {
      if (this.shadowRoot) return;
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = '<slot></slot>';
      this.dataset.sjCrop = 'wait';
      const id = this.dataset.t, t = threadsPanelState.TL.threads.find((x: Loose) => x.id === id), s = t?.subject;
      // drawn before: the crop's box at once, empty, while it draws again
      if (SJ_KEPT.has(id)) { root.querySelector('slot')!.remove(); this.classList.add('sj-crop'); }
      let live = false;
      const go = () => {
        live = true;
        if (s?.kind === 'page') { if (!this.page(root, s)) this.none(root); }
        else if (s?.kind === 'artifact') this.artifact(root, s);
        else this.none(root);
      };
      // drawn while the card has a box: a card drawn hidden (at 900px and below) waits until it shows, and a card hidden
      // (its thread closed, the card kept for the next) lets its copy or frame go, drawing again if it shows again
      const ro = new ResizeObserver(() => {
        const has = this.getClientRects().length > 0;
        if (has && !live) go();
        else if (!has && live) { live = false; this.halt?.(); this.halt = null; root.querySelector('.layer')?.remove(); root.querySelector('.pin')?.remove(); this.dataset.sjCrop = 'wait'; }
      });
      ro.observe(this);
      this.stop = () => { ro.disconnect(); this.halt?.(); this.halt = null; };
      if (this.getClientRects().length) go();
    }
    disconnectedCallback() { this.stop?.(); }
    // the box the crop fills, at its size (64 by 44, smaller in a short window: the CSS says)
    size() { this.classList.add('sj-crop'); return { w: this.clientWidth, h: this.clientHeight }; }
    // given up: kit-717's icon back
    none(root: Loose) {
      root.querySelector('.layer')?.remove();
      if (!root.querySelector('slot')) root.prepend(document.createElement('slot'));
      this.classList.remove('sj-crop');
      SJ_KEPT.delete(this.dataset.t);
      this.dataset.sjCrop = 'none';
    }
    // the crop shown: the copy, then the pin on it, with the pin's number
    shown(root: Loose, at: Loose) {
      let pin = root.querySelector('.pin');
      if (!pin) { pin = document.createElement('span'); pin.className = 'pin'; root.append(pin); }
      pin.textContent = this.querySelector('.sj-n')?.textContent ?? '';
      pin.style.left = `${Math.round(at.x)}px`;
      pin.style.top = `${Math.round(at.y)}px`;
      root.querySelector('slot')?.remove();
      SJ_KEPT.add(this.dataset.t);
      this.dataset.sjCrop = 'drawn';
    }
    // (contained only while it shows a crop: the icon's number hangs outside the icon's box, kit-717)
    frameCss() { return `:host(.sj-crop) { contain: strict; } .layer { position: absolute; left: 0; top: 0; transform-origin: 0 0; pointer-events: none; } .pin { position: absolute; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%; background: var(--blue); color: #fff; border: 1.5px solid #fff; box-sizing: border-box; font: 600 7px/9px var(--sans); text-align: center; box-shadow: 0 1px 2px rgba(0,0,0,.3); }`; }
    page(root: Loose, s: Loose) {
      const on = sjSpotOn(s);
      if (!on) return false;
      const main = on.sec.parentElement, W = main.getBoundingClientRect().width;
      if (!W) return false;
      const own = new CSSStyleSheet();
      own.replaceSync(this.frameCss() + ' .layer, .layer * { animation: none !important; transition: none !important; } .w { display: block !important; position: static !important; width: auto !important; height: auto !important; min-height: 0 !important; overflow: visible !important; margin: 0 !important; padding: 0 !important; }');
      root.adoptedStyleSheets = [...sjSheets(), own];
      if (!root.querySelector('link')) for (const l of document.querySelectorAll('link[rel="stylesheet"]')) root.append(l.cloneNode());
      // the page's ancestors as plain blocks with their classes, so its rules hold; main at its width
      const bs = getComputedStyle(document.body);
      const layer = document.createElement('div');
      layer.className = 'layer';
      layer.style.cssText = `width: ${W}px; font: ${bs.font}; color: ${bs.color}; background: ${bs.backgroundColor};`;
      let at: Loose = layer;
      for (const a of [document.body, document.querySelector('body > .app'), main.parentElement]) {
        if (!a) continue;
        const d = document.createElement('div');
        d.className = `${a.className} w`;
        at.append(d);
        at = d;
      }
      const m = main.cloneNode(false);
      m.removeAttribute('id');
      m.style.cssText = `width: ${W}px; box-sizing: border-box;`;
      const c = on.sec.cloneNode(true);
      c.classList.add('on');
      c.removeAttribute('hidden');
      sjQuiet(on.sec, c);
      m.append(c);
      at.append(m);
      layer.inert = true;
      layer.setAttribute('aria-hidden', 'true');
      layer.style.transform = `scale(${SJ_CROP.k})`;
      root.querySelector('.layer')?.remove();
      root.prepend(layer);
      // where the spot is in the copy, in the crop's coordinates
      const { w, h } = this.size();
      const box = this.getBoundingClientRect(), sr = c.getBoundingClientRect(), bl = this.clientLeft, bt = this.clientTop;
      if (!sr.height) return false;
      const rel = (x: Loose, y: Loose) => ({ x: x - box.left - bl, y: y - box.top - bt });
      let p;
      if (on.row) {
        const key = on.row.dataset.setting != null ? `[data-setting="${CSS.escape(on.row.dataset.setting)}"]` : `[data-sugg="${CSS.escape(on.row.dataset.sugg)}"]`;
        const r = c.querySelector(key)?.getBoundingClientRect();
        if (!r?.height) return false;
        p = rel(r.right, r.top);
      } else p = rel(sr.left + (s.at?.x ?? 0) * sr.width, sr.top + (s.at?.y ?? 0) * sr.height);
      const L = rel(sr.left, sr.top), R = rel(sr.right, sr.bottom);
      this.shown(root, sjPlace(layer, p, [L.x, L.y, R.x, R.y], w, h));
      return true;
    }
    artifact(root: Loose, s: Loose) {
      const p = String(s.path || 'index.html'), i = p.indexOf('#');
      const file = (i < 0 ? p : p.slice(0, i)) || 'index.html', hash = i < 0 ? '' : p.slice(i);
      // a page in the artifact by its own path: no empty, '.' or '..' step
      if (viewer() || typeof s.slug !== 'string' || file.split('/').some((x) => x === '' || x === '.' || x === '..')) return void this.none(root);
      const src = artSrc(s.slug, s.at) + file.split('/').map(encodeURIComponent).join('/') + hash;
      const own = new CSSStyleSheet();
      own.replaceSync(this.frameCss() + ` iframe { border: 0; width: ${SJ_CROP.fw}px; height: ${SJ_CROP.fh}px; background: #fff; visibility: hidden; } iframe.on { visibility: visible; }`);
      root.adoptedStyleSheets = [own];
      const layer = document.createElement('div');
      layer.className = 'layer';
      layer.style.transform = `scale(${SJ_CROP.k})`;
      const f = document.createElement('iframe');
      f.setAttribute('sandbox', 'allow-scripts');
      f.setAttribute('loading', 'lazy');
      f.style.pointerEvents = 'none';
      f.setAttribute('referrerpolicy', 'no-referrer');
      f.setAttribute('aria-hidden', 'true');
      f.tabIndex = -1;
      layer.inert = true;
      layer.setAttribute('aria-hidden', 'true');
      layer.append(f);
      root.prepend(layer);
      // asked as the stage asks (tsWatch): the anchor keyed by its thread's id, under an id the page minted
      const key = this.dataset.t, rid = `r${++SJ_SEQ}`, minted = new Set([rid]);
      const a = s.anchor && typeof s.anchor.selector === 'string' ? s.anchor : null;
      const post = (m: Loose) => { try { f.contentWindow?.postMessage({ lens: 1, ...m }, '*'); } catch {} };
      let done = false, scrolled = 0;
      const inside = (x: Loose, y: Loose) => x >= 0 && y >= 0 && x <= SJ_CROP.fw && y <= SJ_CROP.fh;
      const place = (x: Loose, y: Loose) => {
        const k = SJ_CROP.k, { w, h } = this.size();
        const at = sjPlace(layer, { x: x * k, y: y * k }, [0, 0, SJ_CROP.fw * k, SJ_CROP.fh * k], w, h);
        f.classList.add('on');
        done = true;
        this.shown(root, at);
      };
      const onMsg = (e: Loose) => {
        const m = tLensMessage(e, f.contentWindow, minted) as Loose;
        if (!m) return;
        if (m.type === 'ready') {
          if (a) post({ type: 'resolve', id: rid, anchors: [{ key, anchor: { selector: a.selector, tag: a.tag, text: a.text, rect: a.rect } }] });
          else if (s.point && inside(s.point.x, s.point.y)) place(s.point.x, s.point.y);
        } else if (m.type === 'rects' && a) {
          const r = m.rects.find((x: Loose) => x.key === key)?.rect;
          if (!r) return;
          const x = r.x + Math.min(Math.max(0, a.point?.x ?? r.w), r.w), y = r.y + Math.min(Math.max(0, a.point?.y ?? 0), r.h);
          if (inside(x, y)) return void place(x, y);
          // outside the frame's view: the page scrolled to bring it to the middle (twice at most); its rects follow
          if (scrolled++ < 2) post({ type: 'scroll-by', x, y, dx: Math.round(x - SJ_CROP.fw / 2), dy: Math.round(y - SJ_CROP.fh / 2) });
        }
      };
      window.addEventListener('message', onMsg);
      f.addEventListener('load', () => post({ type: 'hello' }));
      const late = setTimeout(() => { if (!done) { this.halt?.(); this.halt = null; this.none(root); } }, SJ_CROP.wait);
      this.halt = () => { clearTimeout(late); window.removeEventListener('message', onMsg); };
      f.src = src;
    }
  };
}
export function bootCrop(): void {
  if (typeof customElements === 'object' && !customElements.get('sj-crop')) customElements.define('sj-crop', sjCropClass());
}
