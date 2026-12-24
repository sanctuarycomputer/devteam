/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { PUSH_BURST } from './base.mjs';
import { PUSH_SEEN_MAX } from './base.mjs';
import { PUSH_URL_MAX } from './base.mjs';
import { b64u } from './base.mjs';
import { doc } from './pages.mjs';
import { env } from './base.mjs';
import { here } from './base.mjs';
import { listedByRoot } from './base.mjs';
import { sha256 } from './base.mjs';
import { wellFormed } from './base.mjs';
/* imports end */
// --- the preview lens: the gateway's own page on a preview's name, framing the app -------------
// The kit's viewer frames it at /.devteam/lens. On the app's own origin, it reads the app's page for
// the viewer over postMessage (spec §7). The kit's laptop relay serves the same bytes, so its
// source is in devteam.mjs too, and a test holds the two equal. It is a String.raw, so its regular
// expressions read as written, and so it may hold no backtick and no dollar sign before a brace.
export const PREVIEW_LENS = String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>Preview</title><style>html{touch-action:manipulation}html,body{margin:0;height:100%;overflow:hidden;background:#fff}iframe{display:block;border:0;width:100%;height:100%}</style></head>
<body><!-- The sandbox is advisory: the same-origin app can lift it. frame-src 'self' is what keeps the app's frame on its own origin. -->
<iframe id="app" title="The app" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-pointer-lock allow-downloads"></iframe><script>
(() => {
  'use strict';
  // devteam's preview lens. It is on the app's own origin, so it can read the app's page. It frames
  // the app, and answers the viewer that frames it, over postMessage, about what is where. It takes
  // only the viewer's questions (hello, hit, resolve, scroll-by, scroll-to, go), tells it only about
  // the app (ready, route, hit-reply, rects, key, errors), and holds nothing of the owner's.
  const CAPS = { selector: 200, tag: 40, role: 40, text: 80, name: 80, html: 1024, route: 300, error: 200, errors: 3 };
  const WATCH_MAX = 200;
  const KEY_MAX = 120;
  const frame = document.getElementById('app');
  const enc = new TextEncoder();
  const size = (s) => enc.encode(s).length;
  // at most n bytes of UTF-8, never half a character
  const cap = (s, n) => {
    const str = String(s == null ? '' : s);
    if (size(str) <= n) return str;
    let out = '';
    let b = 0;
    for (const c of str) { const k = size(c); if (b + k > n) break; out += c; b += k; }
    return out;
  };
  const capDots = (s, n) => (size(s) <= n ? s : cap(s, n - 3) + '\u2026');
  const oneLine = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const num = (v) => typeof v === 'number' && isFinite(v);
  const idOk = (id) => (typeof id === 'string' && id.length > 0 && id.length <= 64) || (Number.isInteger(id) && id >= 0);

  // --- the viewer: the page that frames this one, and only it ----------------------------------
  // This page's frame-ancestors says who that may be. Here: a message must come from that frame
  // (never the app, which shares this origin), and from the origin first heard.
  let viewer = null;
  const tell = (m) => { if (viewer) parent.postMessage(Object.assign({ lens: 1 }, m), viewer); };

  // --- the app ----------------------------------------------------------------------------------
  const appWindow = () => { try { const w = frame.contentWindow; return w && w.document && w.location.href !== 'about:blank' ? w : null; } catch (e) { return null; } };
  const routeOf = (w) => { try { return w.location.origin === location.origin ? cap(w.location.pathname + w.location.search + w.location.hash, CAPS.route) : null; } catch (e) { return null; } };
  // a path on this origin, and never the lens's own
  const safeRoute = (r) => {
    if (typeof r !== 'string' || r[0] !== '/' || r[1] === '/' || r.indexOf('\\') >= 0 || size(r) > 2048) return null;
    try { const u = new URL(r, location.origin); return u.origin === location.origin && u.pathname.indexOf('/.devteam/') !== 0 ? u.pathname + u.search + u.hash : null; } catch (e) { return null; }
  };

  // --- what is where ------------------------------------------------------------------------------
  // an id or a class a person wrote, not one a build made (digit runs, hashes, React's :r1:)
  const plain = (s) => /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(s) && !/[0-9]{3,}/.test(s) && !s.split(/[-_]/).some((p) => p.length >= 5 && /[0-9]/.test(p) && /[A-Za-z]/.test(p));
  const only = (doc, sel) => { try { return doc.querySelectorAll(sel).length === 1; } catch (e) { return false; } };
  const quoted = (v) => '"' + String(v).replace(/["\\]/g, '\\$&') + '"';
  const selectorOf = (el, doc) => {
    const tag = el.localName;
    if (el.id && plain(el.id) && only(doc, '#' + CSS.escape(el.id))) return '#' + CSS.escape(el.id);
    for (const [n, ok] of [['data-testid', true], ['name', /^(input|select|textarea|button|form)$/.test(tag)], ['aria-label', true]]) {
      const v = el.getAttribute(n);
      const sel = v ? tag + '[' + n + '=' + quoted(v) + ']' : '';
      if (ok && v && size(sel) <= CAPS.selector && only(doc, sel)) return sel;
    }
    const steps = [];
    for (let e = el; e && e.nodeType === 1 && e !== doc.documentElement && steps.length < 6; e = e.parentElement) {
      if (e !== el && e.id && plain(e.id) && only(doc, '#' + CSS.escape(e.id))) { steps.unshift('#' + CSS.escape(e.id)); break; }
      let n = 1;
      for (let s = e.previousElementSibling; s; s = s.previousElementSibling) if (s.localName === e.localName) n += 1;
      steps.unshift(e.localName + Array.prototype.filter.call(e.classList, plain).slice(0, 2).map((c) => '.' + CSS.escape(c)).join('') + ':nth-of-type(' + n + ')');
    }
    while (steps.length > 1 && size(steps.join(' > ')) > CAPS.selector) steps.shift();
    return cap(steps.join(' > '), CAPS.selector);
  };
  const ROLES = { button: 'button', select: 'combobox', textarea: 'textbox', img: 'img', nav: 'navigation', main: 'main', header: 'banner', footer: 'contentinfo', form: 'form', table: 'table', ul: 'list', ol: 'list', li: 'listitem', dialog: 'dialog', aside: 'complementary', section: 'region', option: 'option', summary: 'button' };
  const INPUTS = { checkbox: 'checkbox', radio: 'radio', button: 'button', submit: 'button', reset: 'button', image: 'button', range: 'slider', search: 'searchbox' };
  const roleOf = (el) => {
    const r = el.getAttribute('role');
    if (r) return r;
    const t = el.localName;
    if (t === 'a') return el.hasAttribute('href') ? 'link' : '';
    if (t === 'input') return INPUTS[(el.getAttribute('type') || 'text').toLowerCase()] || 'textbox';
    if (/^h[1-6]$/.test(t)) return 'heading';
    return ROLES[t] || '';
  };
  const nameOf = (el, doc) => {
    const label = el.getAttribute('aria-label');
    if (label) return label;
    const by = el.getAttribute('aria-labelledby');
    const named = by ? by.split(/\s+/).map((id) => { const x = doc.getElementById(id); return x ? x.textContent : ''; }).join(' ') : '';
    if (oneLine(named)) return named;
    if (el.labels && el.labels.length) return el.labels[0].textContent;
    for (const n of ['alt', 'title', 'placeholder']) { const v = el.getAttribute(n); if (v) return v; }
    return el.textContent;
  };
  // the element with its own children, each child's contents collapsed to an ellipsis
  const htmlOf = (el) => {
    const top = el.cloneNode(false);
    let k = 0;
    for (const c of el.childNodes) {
      if (++k > 50) { top.appendChild(el.ownerDocument.createTextNode('\u2026')); break; }
      if (c.nodeType === 3) top.appendChild(c.cloneNode(false));
      else if (c.nodeType === 1) { const d = c.cloneNode(false); if (c.firstChild) d.textContent = '\u2026'; top.appendChild(d); }
    }
    return capDots(top.outerHTML, CAPS.html);
  };
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
  const textOf = (el) => cap(oneLine(el.textContent), CAPS.text);
  const anchorOf = (el, doc, x, y) => {
    const rect = rectOf(el);
    return { selector: selectorOf(el, doc), tag: cap(el.localName, CAPS.tag), role: cap(roleOf(el), CAPS.role), text: textOf(el), name: cap(oneLine(nameOf(el, doc)), CAPS.name), html: htmlOf(el), rect, point: { x: Math.round(x - rect.x), y: Math.round(y - rect.y) } };
  };
  // Where an anchor is now: by its selector (changed: with other text now), else an element of its
  // tag with its text, the nearest to where it was.
  const find = (doc, a) => {
    let el = null;
    try { el = doc.querySelector(a.selector); } catch (e) { el = null; }
    if (el) { const t = textOf(el); return { el, changed: typeof a.text === 'string' && t !== a.text, text: t }; }
    if (typeof a.text !== 'string' || !a.text || typeof a.tag !== 'string' || !/^[a-z][a-z0-9-]*$/.test(a.tag)) return null;
    const was = a.rect && num(a.rect.x) && num(a.rect.y) ? a.rect : { x: 0, y: 0 };
    const all = doc.getElementsByTagName(a.tag);
    let best = null;
    let far = Infinity;
    for (let i = 0; i < all.length && i < 5000; i++) {
      if (textOf(all[i]) !== a.text) continue;
      const r = all[i].getBoundingClientRect();
      const d = Math.hypot(r.left - was.x, r.top - was.y);
      if (d < far) { far = d; best = all[i]; }
    }
    return best ? { el: best, changed: false, text: a.text } : null;
  };

  // --- what the viewer watches: sent when it moves --------------------------------------------
  let watched = [];
  let sent = '';
  const sendRects = (id) => {
    const w = appWindow();
    const rects = watched.map((x) => { const f = w ? find(w.document, x.anchor) : null; return f ? { key: x.key, rect: rectOf(f.el), changed: f.changed, text: f.text } : { key: x.key, rect: null }; });
    const now = JSON.stringify(rects);
    if (id === undefined && now === sent) return;
    sent = now;
    tell(id === undefined ? { type: 'rects', rects } : { type: 'rects', id, rects });
  };
  let framePending = false;
  const soon = () => { if (framePending || !watched.length) return; framePending = true; requestAnimationFrame(() => { framePending = false; sendRects(); }); };
  let settle = 0;
  const later = () => { if (!watched.length) return; clearTimeout(settle); settle = setTimeout(() => sendRects(), 100); };

  // --- what the app does: its route, its keys, its errors ----------------------------------------
  let route = null;
  const checkRoute = () => { const w = appWindow(); const r = w ? routeOf(w) : null; if (r === route) return; route = r; tell({ type: 'route', route: r }); soon(); };
  let errors = [];
  const describe = (x) => { try { return x && typeof x === 'object' && 'message' in x ? String(x.message) : String(x); } catch (e) { return 'an error'; } };
  const noteError = (text) => { const one = cap(oneLine(text), CAPS.error); if (!one) return; errors = errors.concat(one).slice(-CAPS.errors); tell({ type: 'errors', errors }); };
  let shiftDown = false;
  const onKey = (e) => {
    if (e.key !== 'Shift' && e.key !== 'Escape') return;
    shiftDown = e.type === 'keydown' ? e.key === 'Shift' || e.shiftKey : e.key !== 'Shift' && e.shiftKey;
    tell({ type: 'key', key: e.key, shift: shiftDown, ...(e.type === 'keyup' ? { up: true } : {}) });
  };
  const onBlur = () => { if (shiftDown) { shiftDown = false; tell({ type: 'key', key: 'Shift', shift: false }); } };
  const readyOf = (w) => (w ? { type: 'ready', route: routeOf(w), title: cap(oneLine(w.document.title), CAPS.text), viewport: { w: w.innerWidth, h: w.innerHeight } } : { type: 'ready', route: null, title: '', viewport: null });
  // Each page the app loads is a new window: listen on it, in the capture phase so the app can't stop
  // a key reaching here, and note the errors it logs from then on.
  let attached = null;
  const attach = () => {
    const w = appWindow();
    if (!w || w.document === attached) return;
    attached = w.document;
    errors = [];
    try {
      w.addEventListener('keydown', onKey, true);
      w.addEventListener('keyup', onKey, true);
      w.addEventListener('blur', onBlur);
      w.addEventListener('error', (e) => { if (e && e.message) noteError(e.message); }, true);
      w.addEventListener('unhandledrejection', (e) => noteError('Unhandled rejection: ' + describe(e.reason)));
      const own = w.console && w.console.error;
      if (typeof own === 'function') w.console.error = function () { noteError(Array.prototype.map.call(arguments, describe).join(' ')); return own.apply(this, arguments); };
      w.addEventListener('scroll', soon, true);
      w.addEventListener('resize', soon);
      w.addEventListener('popstate', checkRoute);
      w.addEventListener('hashchange', checkRoute);
      new w.MutationObserver(later).observe(w.document, { subtree: true, childList: true, attributes: true, characterData: true });
    } catch (e) { /* a page that can't be watched is still framed */ }
    route = routeOf(w);
    tell(readyOf(w));
    sendRects();
  };

  // --- the viewer's questions ----------------------------------------------------------------------
  let last = { x: 0, y: 0 };
  const ORDERS = {
    hello: () => { tell(readyOf(appWindow())); if (errors.length) tell({ type: 'errors', errors }); },
    hit: (m) => {
      if (!idOk(m.id) || !num(m.x) || !num(m.y)) return;
      const w = appWindow();
      const doc = w && w.document;
      let el = doc ? doc.elementFromPoint(m.x, m.y) : null;
      // the page itself is no thing to point at: the viewer pins the point instead
      if (el && (el === doc.documentElement || el === doc.body)) el = null;
      last = { x: m.x, y: m.y };
      const anchor = el ? anchorOf(el, doc, m.x, m.y) : null;
      tell({ type: 'hit-reply', id: m.id, anchor, rect: anchor ? anchor.rect : null, route: w ? routeOf(w) : null });
    },
    resolve: (m) => {
      if (!idOk(m.id) || !Array.isArray(m.anchors)) return;
      watched = m.anchors.slice(0, WATCH_MAX).filter((x) => x && typeof x.key === 'string' && size(x.key) <= KEY_MAX && x.anchor && typeof x.anchor === 'object' && typeof x.anchor.selector === 'string' && size(x.anchor.selector) <= CAPS.selector).map((x) => ({ key: x.key, anchor: x.anchor }));
      sendRects(m.id);
    },
    'scroll-by': (m) => {
      const w = appWindow();
      if (!w) return;
      const step = (v) => (num(v) ? Math.max(-10000, Math.min(10000, v)) : 0);
      const at = num(m.x) && num(m.y) ? { x: m.x, y: m.y } : last;
      // the box under the pointer that scrolls, else the page
      for (let el = w.document.elementFromPoint(at.x, at.y); el && el !== w.document.body && el !== w.document.documentElement; el = el.parentElement) {
        const s = w.getComputedStyle(el);
        if (/(auto|scroll|overlay)/.test(s.overflowY + ' ' + s.overflowX) && (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)) { el.scrollBy(step(m.dx), step(m.dy)); return; }
      }
      w.scrollBy(step(m.dx), step(m.dy));
    },
    'scroll-to': (m) => {
      const w = appWindow();
      const a = m.anchor;
      if (!w || !a || typeof a !== 'object' || typeof a.selector !== 'string' || size(a.selector) > CAPS.selector) return;
      const f = find(w.document, a);
      if (f) f.el.scrollIntoView({ block: 'center', inline: 'nearest' });
    },
    go: (m) => { const r = safeRoute(m.route); if (r) frame.src = r; },
  };
  addEventListener('message', (e) => {
    if (!e.isTrusted) return;
    if (e.source !== parent || parent === window) return;
    if (e.origin === location.origin || e.origin === 'null') return;
    const ancestors = location.ancestorOrigins;
    if (ancestors && ancestors.length && ancestors[0] !== e.origin) return;
    if (viewer && e.origin !== viewer) return;
    const m = e.data;
    if (!m || typeof m !== 'object' || m.lens !== 1 || typeof m.type !== 'string' || !Object.prototype.hasOwnProperty.call(ORDERS, m.type)) return;
    viewer = e.origin;
    try { ORDERS[m.type](m); } catch (err) { /* one bad question costs only itself */ }
  });
  addEventListener('keydown', onKey, true);
  addEventListener('keyup', onKey, true);
  // the poll can find a page mid-parse (no title yet): its load says ready again, whatever attach did
  frame.addEventListener('load', () => { attach(); const w = appWindow(); if (w) tell(readyOf(w)); checkRoute(); });
  // an SPA's pushState can't be seen without touching its code: the route is polled
  setInterval(() => { attach(); checkRoute(); }, 250);
  setInterval(() => { if (watched.length) sendRects(); }, 1000);
  frame.src = safeRoute(new URLSearchParams(location.search).get('route')) || '/';
})();
</script></body></html>
`;
// The lens's policy: its one script and its one style by hash, its own origin to frame, and who may hold it.
export const lensPart = (tag) => new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(PREVIEW_LENS)[1];
export const lensHash = (tag) => `'sha256-${crypto.createHash('sha256').update(lensPart(tag)).digest('base64')}'`;
export const previewLensCsp = (ancestors) => `default-src 'none'; script-src ${lensHash('script')}; style-src ${lensHash('style')}; frame-src 'self'; frame-ancestors ${ancestors}; base-uri 'none'; form-action 'none'`;
// What the hub page marks with "!" (a supervisor at a usage limit, the operator's box-alert), pushed
// when it turns up or changes, so it needs no page open. The list is checked as the Inbox counts are,
// and capped; one alert on every repo's tab is one push.
export const ALERT_MAX = 200;
export const BOX_KEY = '\u0000box';
// an earlier box text still folded on a lagging older kit's alert (each dashboard refreshes on its
// own timer, so an older kit can drop the box's copy a poll after this kit drops box_alert)
export const BOX_WAS = '\u0000box-was';
// the box's text folded at the end (every kit folds it, for older readers): matched whole or as a
// " · " suffix against the untouched text, never split, so one holding " · " still comes off
export const lessBox = (a, b) => (!a || !b ? a : a === b ? '' : a.endsWith(` · ${b}`) ? a.slice(0, -(b.length + 3)).trim() : a);
export function alertNews(seen, instances, ports, resting = new Set()) {
  const list = listedByRoot(instances, ports);
  const next = {};
  const fresh = new Map();
  // the box's own alert (box_alert, the same on every hello) is one push named for the box; a
  // project's alert is its own, less the box's, which every kit folds in at its end for older readers
  const boxRaw = list.map((x) => (typeof x.box_alert === 'string' ? x.box_alert.trim() : '')).find(Boolean) || '';
  const boxText = boxRaw ? wellFormed(boxRaw.slice(0, ALERT_MAX)) : '';
  // a gateway from before box_alert stored each project's whole alert, the box's folded in: that
  // copy was pushed already, so it counts as the box's seen and comes off each project's
  if (boxText && !Object.hasOwn(seen, BOX_KEY) && Object.entries(seen).some(([k, v]) => k !== BOX_WAS && typeof v === 'string' && lessBox(v, boxText) !== v)) {
    seen = Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, typeof v === 'string' ? lessBox(v, boxText) : v]));
    seen[BOX_KEY] = boxText;
  }
  if (boxText) {
    next[BOX_KEY] = boxText;
    if (seen[BOX_KEY] !== boxText && !resting.has(`alert:${boxText}`)) fresh.set(boxText, ['the box']);
  }
  // the box texts this gateway knew before this poll, other than the current one
  const was = [seen[BOX_KEY], seen[BOX_WAS]].filter((t) => typeof t === 'string' && t && t !== boxText);
  for (const x of list) {
    const a = typeof x.alert === 'string' ? x.alert.trim() : '';
    const b = typeof x.box_alert === 'string' && x.box_alert.trim() ? x.box_alert.trim() : boxRaw;
    let own = lessBox(a, b);
    // an older kit still folding a box text that has since cleared or changed: it comes off too, and
    // is remembered while any project still carries it
    for (const t of was) {
      const less = lessBox(own, t);
      if (less !== own) { next[BOX_WAS] = t; own = less; }
    }
    if (!own) continue;
    const text = wellFormed(own.slice(0, ALERT_MAX));
    if (!text) continue;
    next[x.root] = text;
    if (seen[x.root] !== text && !resting.has(`alert:${text}`)) (fresh.get(text) ?? fresh.set(text, []).get(text)).push(wellFormed(String(x.name ?? x.root).slice(0, 80)));
  }
  let messages = [...fresh.entries()].map(([text, names]) => ({ title: names.length === 1 && names[0] === 'the box' ? 'Box alert' : `Alert (${names.join(', ').slice(0, 80)})`, body: text, tag: wellFormed(`devteam-alert-${crypto.createHash('sha1').update(text).digest('hex').slice(0, 12)}`), url: '/' }));
  const keys = [...fresh.keys()].map((t) => `alert:${t}`);
  if (messages.length > PUSH_BURST) messages = [{ title: `${messages.length} alerts on this box`, body: [...fresh.keys()].join(' · ').slice(0, ALERT_MAX), tag: 'devteam-alerts', url: '/' }];
  return { seen: next, messages, keys };
}

// What the hub page would notify about, from two reads of the list: an Inbox that went up (an
// instance not seen before counts from nothing). Whatever holds the hub's port wrote this list, so
// it is checked as the page checks it, and kept short.
export function inboxNews(seen, instances, ports, resting = new Set()) {
  const list = listedByRoot(instances, ports);
  const named = new Map();
  for (const x of list) named.set(x.name, (named.get(x.name) ?? 0) + 1);
  const next = { ...seen };
  let messages = [];
  const roots = [];
  const names = [];
  for (const x of list) {
    try {
      // a root that just notified is left as it was, rises and falls alike, until it has rested
      if (!Number.isInteger(x.inbox) || x.inbox < 0 || resting.has(x.root)) continue;
      const before = Object.hasOwn(seen, x.root) ? seen[x.root] : 0;
      next[x.root] = x.inbox;
      if (x.inbox <= before) continue;
      const name = wellFormed(String(x.name ?? x.root).slice(0, 80));
      // the hub page's address for this tab (its keyOf): two of one name are told apart by their root
      const key = named.get(x.name) > 1 ? `${String(x.name)}-${crypto.createHash('sha1').update(x.root).digest('hex').slice(0, 6)}` : String(x.name);
      const url = `/#${encodeURIComponent(wellFormed(key))}`;
      messages.push({ title: `${name}: ${x.inbox - before} new in the Inbox`, body: wellFormed(x.root.slice(0, 200)), tag: wellFormed(`devteam-${x.root}`.slice(0, 256)), url: url.length > PUSH_URL_MAX ? '/' : url });
      roots.push(x.root);
      names.push(name);
    } catch {}
  }
  if (messages.length > PUSH_BURST) messages = [{ title: `${messages.length} instances have new Inbox items`, body: wellFormed(names.join(', ').slice(0, 200)), tag: 'devteam-inbox', url: '/' }];
  // only what's no longer listed is forgotten, oldest first: a live root forgotten would be all news again
  const live = new Set(list.map((x) => x.root));
  let over = Object.keys(next).length - PUSH_SEEN_MAX;
  for (const k of Object.keys(next)) {
    if (over <= 0) break;
    if (!live.has(k)) { delete next[k]; over -= 1; }
  }
  return { seen: next, messages, roots };
}

// --- installing the hub: its manifest, icons and service worker ----------------------------------
export const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
// A white "d" on black: drawn here so the image needs no file of its own.
export function iconPng(size) {
  const lit = (x, y) => { const d = Math.hypot(x - 0.46, y - 0.6); return (d <= 0.22 && d >= 0.12) || (x >= 0.58 && x <= 0.68 && y >= 0.2 && y <= 0.8); };
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let on = 0;
    for (const i of [1, 3, 5]) for (const j of [1, 3, 5]) if (lit((x + i / 6) / size, (y + j / 6) / size)) on++;
    raw.fill(Math.round((on / 9) * 255), y * (size * 3 + 1) + 1 + x * 3, y * (size * 3 + 1) + 4 + x * 3);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
export const ICON_SIZES = [180, 192, 512];
export const MANIFEST = JSON.stringify({ name: 'devteam', short_name: 'devteam', start_url: '/', scope: '/', display: 'standalone', background_color: '#000000', theme_color: '#000000', icons: ICON_SIZES.map((n) => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })) });
// It shows every push (iOS ends a subscription that pushes without showing) and opens the tab the
// notification names. It has no fetch handler, so it never stands between a page and the box.
export const SERVICE_WORKER = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.title || 'devteam: new in the Inbox', { body: d.body, tag: d.tag, data: { url: d.url || '/' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.location.origin);
  e.waitUntil((async () => {
    const hub = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find((c) => ['/', '/index.html'].includes(new URL(c.url).pathname));
    if (!hub) return self.clients.openWindow(url.href);
    try { await hub.focus(); } catch {}
    hub.postMessage({ hash: url.hash });
  })());
});
`;
export const iconCache = new Map();
export const INSTALL = Object.assign(Object.create(null), {
  '/manifest.webmanifest': { type: 'application/manifest+json', body: () => MANIFEST },
  '/sw.js': { type: 'text/javascript; charset=utf-8', body: () => SERVICE_WORKER },
  ...Object.fromEntries(ICON_SIZES.map((n) => [`/icon-${n}.png`, { type: 'image/png', body: () => { if (!iconCache.has(n)) iconCache.set(n, iconPng(n)); return iconCache.get(n); } }])),
});

// --- public artifacts: what the owner published, served to anyone from the gateway's own copy ---
// The kit's rules for serving an artifact, kept here because the gateway runs apart from any
// checkout: its type map, its CDN list, its path rule and its policy. A test compares each with the
// kit's, so a change there fails until it is made here too (and the box deploys with it).
export const PUBLIC_TYPES = Object.assign(Object.create(null), { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', glb: 'model/gltf-binary', gltf: 'model/gltf+json', bin: 'application/octet-stream', wasm: 'application/wasm', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', csv: 'text/plain; charset=utf-8' });
export const PUBLIC_CDNS = ['https://cdnjs.cloudflare.com', 'https://cdn.jsdelivr.net', 'https://unpkg.com'];
export const publicPathOk = (p) => /^[A-Za-z0-9._/-]+$/.test(p) && p.split('/').every((s) => s && !s.startsWith('.'));
// The kit's artifact policy, its own folder as self, framed by nothing. The sandbox (no
// allow-same-origin) makes the page an opaque origin, so it can't read or write the box's cookies.
// frame-src 'none' is load-bearing too: a published page is served on its project's own host, whose
// dashboard pages accept 'self' as a frame ancestor, and frame-ancestors matches by URL, not origin,
// so a published page that could frame would satisfy it, sandbox or not. A test pins both.
export const publicCsp = (self) => {
  const cdns = PUBLIC_CDNS.join(' ');
  return [
    "default-src 'none'", `script-src 'unsafe-inline' 'unsafe-eval' ${self} ${cdns}`, `style-src 'unsafe-inline' ${self} ${cdns} https://fonts.googleapis.com`, `font-src ${self} ${cdns} https://fonts.gstatic.com data:`,
    `img-src ${self} data: blob:`, `media-src ${self} data: blob:`, `connect-src ${self} ${cdns}`, `worker-src ${self} blob:`, "frame-src 'none'", "form-action 'none'", "base-uri 'none'",
    "frame-ancestors 'none'", 'sandbox allow-scripts allow-forms allow-modals allow-pointer-lock',
  ].join('; ');
};
// The frame-ancestors directive of each policy in a header (several arrive joined by ", "), with
// what precedes it and the list it names.
export const FRAME_ANCESTORS = /(^|[;,])(\s*)frame-ancestors(?=[\s;,]|$)([^;,]*)/gi;
// Who may frame the page, replaced in every policy that says. A policy that doesn't say gets nothing.
export const replaceFrameAncestors = (csp, sources) => csp.replace(FRAME_ANCESTORS, (all, sep, sp, list) => `${sep}${sp}frame-ancestors ${sources}${/\s$/.test(list) ? ' ' : ''}`);
export const LINK_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
// a project's name, as the kit requires it for publishing: part of every public URL
export const PROJECT = /^[a-z0-9][a-z0-9._-]{0,62}$/;
export const TREE = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
export const FILE_MAX = 8 * 1024 * 1024;
export const ARTIFACT_MAX = 25 * 1024 * 1024;
export const MANIFEST_KEYS = ['public', 'project', 'slug', 'title', 'summary', 'root', 'tree', 'files', 'recorded'];
export const hex256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
// at most n of fn at a time, the answers in the items' order
// A private artifact's artifact.json (the kit's "private": true): the box never publishes it, read from
// the bytes it fetched, whatever the instance's manifest said. Anything but false counts as private.
export const privateBytes = (buf) => { try { const j = JSON.parse(buf.toString('utf8')); return !!j && typeof j === 'object' && Object.hasOwn(j, 'private') && j.private !== false; } catch { return false; } };
export async function mapPool(items, n, fn) { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } })); return out; }
// The kit's canonical JSON: the owner confirms a manifest by its sha256, so both sides hash one text.
export const canonicalJson = (v) => (Array.isArray(v) ? `[${v.map(canonicalJson).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(v[k])}`).join(',')}}` : JSON.stringify(v));
// Whatever holds an instance's port wrote this, so it is checked as untrusted data, and only then
// shown (escaped) or followed: every path the kit would serve, every size within the kit's limits.
export function manifestProblem(m, slug) {
  if (!m || typeof m !== 'object' || Array.isArray(m) || m.public !== 1) return 'not a manifest';
  const extra = Object.keys(m).find((k) => !MANIFEST_KEYS.includes(k));
  if (extra) return `unknown key "${extra.slice(0, 40)}"`;
  if (typeof m.project !== 'string' || !PROJECT.test(m.project)) return 'the project name is not one a public link can carry';
  if (typeof m.root !== 'string' || !m.root.startsWith('/') || m.root.length > 1024 || /[\u0000-\u001f\u007f]/.test(m.root)) return 'root is not an absolute path';
  if (m.slug !== slug) return `the manifest is for ${String(m.slug).slice(0, 80)}, not ${slug}`;
  if (typeof m.tree !== 'string' || !TREE.test(m.tree)) return 'tree is not a git tree id';
  // what the instance's log says was last published: shown as that, and never relied on
  if (m.recorded !== undefined && (!m.recorded || typeof m.recorded !== 'object' || Array.isArray(m.recorded) || typeof m.recorded.tree !== 'string' || !TREE.test(m.recorded.tree) || typeof m.recorded.at !== 'string' || m.recorded.at.length > 40)) return 'recorded is not a tree and a date';
  if (typeof m.title !== 'string' || m.title.length > 120 || typeof m.summary !== 'string' || m.summary.length > 500) return 'title or summary is not the kit\'s one line of text';
  const files = m.files && typeof m.files === 'object' && !Array.isArray(m.files) ? Object.entries(m.files) : [];
  if (!files.length || files.length > 2000) return 'a manifest lists 1 to 2000 files';
  let total = 0;
  for (const [rel, f] of files) {
    if (!publicPathOk(rel)) return `${rel.slice(0, 120)}: not a path the kit serves`;
    if (!f || typeof f !== 'object' || typeof f.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(f.sha256) || !Number.isInteger(f.size) || f.size < 0 || f.size > FILE_MAX || !['100644', '100755'].includes(f.mode)) return `${rel}: a bad entry (sha256, a size up to 8 MB, mode 100644 or 100755)`;
    total += f.size;
  }
  if (total > ARTIFACT_MAX) return 'over 25 MB in all';
  if (!Object.hasOwn(m.files, 'index.html')) return 'no index.html';
  return null;
}
// git's own object ids, from the bytes: the record then names a tree git can check against main.
export const gitBlobId = (buf, algo = 'sha1') => crypto.createHash(algo).update(`blob ${buf.length}\0`).update(buf).digest('hex');
export function gitTreeId(files, algo = 'sha1') {
  const root = new Map();
  for (const [rel, f] of Object.entries(files)) {
    const parts = rel.split('/');
    let node = root;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!node.has(parts[i])) node.set(parts[i], new Map());
      node = node.get(parts[i]);
      if (!(node instanceof Map)) throw new Error(`${parts.slice(0, i + 1).join('/')} is both a file and a folder`);
    }
    if (node.get(parts.at(-1)) instanceof Map) throw new Error(`${rel} is both a file and a folder`);
    node.set(parts.at(-1), f);
  }
  // git sorts a tree's entries by name, a folder's name as if it ended in "/"
  const write = (node) => {
    const entries = [...node].map(([name, v]) => (v instanceof Map ? { name, key: `${name}/`, mode: '40000', oid: write(v) } : { name, key: name, mode: v.mode, oid: v.oid }));
    entries.sort((a, b) => Buffer.compare(Buffer.from(a.key), Buffer.from(b.key)));
    const body = Buffer.concat(entries.flatMap((e) => [Buffer.from(`${e.mode} ${e.name}\0`), Buffer.from(e.oid, 'hex')]));
    return crypto.createHash(algo).update(`tree ${body.length}\0`).update(body).digest('hex');
  };
  return write(root);
}
// The published bytes, content-addressed under the gateway's own directory (no agent can write
// there), and the one queue every change to them and to state.json's public map runs through.
export function publicStore(dir) {
  const blobs = path.join(dir, 'public', 'blobs');
  const blobPath = (sha) => path.join(blobs, sha);
  let queue = Promise.resolve();
  const referenced = (pub) => {
    const m = new Map();
    for (const p of Object.values(pub ?? {})) for (const a of Object.values(p?.artifacts ?? {})) for (const f of Object.values(a?.files ?? {})) m.set(f.sha256, f.size);
    return m;
  };
  return {
    blobs,
    blobPath,
    serial: (fn) => { const run = queue.then(() => fn()); queue = run.catch(() => {}); return run; },
    referenced,
    write: (sha, buf) => {
      if (fs.existsSync(blobPath(sha))) return false;
      fs.mkdirSync(blobs, { recursive: true, mode: 0o700 });
      const tmpFile = `${blobPath(sha)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
      fs.writeFileSync(tmpFile, buf, { mode: 0o600 });
      fs.renameSync(tmpFile, blobPath(sha));
      return true;
    },
    // only ever inside the queue, so no temp file is still being written
    sweep: (pub) => {
      const keep = referenced(pub);
      let names = [];
      try { names = fs.readdirSync(blobs); } catch { return; }
      for (const n of names) if (!keep.has(n)) fs.rmSync(path.join(blobs, n), { force: true });
    },
  };
}

// --- files dropped on the terminal ---------------------------------------------------------------
export const UPLOAD_MAX = 512 * 1024 * 1024; // a file, and so a request: each file is a request of its own
export const UPLOAD_TOTAL = 4 * 1024 * 1024 * 1024;
export const UPLOAD_FREE = 1024 * 1024 * 1024; // left on the disk for the agents, whatever is dropped
export const UPLOAD_KEEP_MS = 7 * 24 * 3600 * 1000;
export const UPLOAD_STALL_MS = 60 * 1000;
export const UPLOAD_SWEEP_MS = 3600 * 1000;
export const UPLOAD_NAME = 200;
export const UPLOAD_PART = '.part';
export const UPLOAD_FOLDER = /^\d{4}-\d{2}-\d{2}-[0-9a-f]{24}$/;
// Node's limit on a whole request is five minutes, too short for a big file on a slow line, and it
// is one setting for the server. So the server's is the upload's, and every other body keeps those
// five minutes by a timer of its own (BODY_MS). A stalled upload goes sooner (UPLOAD_STALL_MS).
export const REQUEST_MS = 3600 * 1000;
export const BODY_MS = 5 * 60 * 1000;
// What the kit's own upload routes (devteam.mjs) share with this gateway; a test holds the two copies equal.
export const UPLOAD_RULES = { max: UPLOAD_MAX, total: UPLOAD_TOTAL, free: UPLOAD_FREE, keepMs: UPLOAD_KEEP_MS, stallMs: UPLOAD_STALL_MS, name: UPLOAD_NAME, part: UPLOAD_PART, folder: UPLOAD_FOLDER };
// The name a dropped file is stored under: its own, reduced to letters, digits, '.', '-' and '_',
// so its path needs no quoting wherever it's pasted, and a program that recognises an image by its
// path (Claude Code, which attaches it) sees a plain one. It can't leave its folder, or be hidden.
export function safeUploadName(raw) {
  const base = String(raw ?? '').split(/[/\\]/).pop().normalize('NFD').replace(/[\p{M}\p{Cc}\p{Cf}]/gu, '');
  const plain = base.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^\.+|[.-]+$/g, '');
  const dot = plain.lastIndexOf('.');
  const ext = dot >= 0 && plain.length - dot <= 17 ? plain.slice(dot).toLowerCase().replace(/[^.a-z0-9]/g, '') : '';
  // the extension first: a name that's all replaced characters still comes out an image
  const stem = (ext ? plain.slice(0, dot) : plain).replace(/^[._-]+/, '').slice(0, UPLOAD_NAME).replace(/[.-]+$/, '');
  const name = `${stem || 'file'}${ext.length > 1 ? ext : ''}`;
  // again until it settles, so a stored name is always the rule's own (x.Z._ gives x.Z, which gives x.z);
  // each further pass only shortens or lower-cases it
  return name === raw ? name : safeUploadName(name);
}
// These run in the terminal's page too (TERM_DROP has their source), and are tested here.
// A stored path never needs the quotes; they're for whatever else this is ever handed.
export function shellQuote(s) {
  return /^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
}
export function dropPaste(paths) {
  return paths.map(shellQuote).join(' ');
}
// What follows the paste: a space, so what the owner types next doesn't run into a path. Not after
// images alone: Claude Code turns those into attachments, and it has no path left to separate.
export function isDropImage(p) {
  return /\.(png|jpe?g|gif|webp)$/i.test(p);
}
export function dropSpace(paths) {
  return paths.some((p) => !isDropImage(p));
}
// How a stored file is served back: these four as images, every other file (HTML and SVG among
// them) as bytes to save, never to render. A .jpeg is saved too: the list is the design's.
export const UPLOAD_IMAGES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
export function uploadType(name) {
  const ext = path.extname(name);
  return Object.hasOwn(UPLOAD_IMAGES, ext) ? { type: UPLOAD_IMAGES[ext], attachment: false } : { type: 'application/octet-stream', attachment: true };
}
// What the owner is told after a drop, or ("Pasted") a paste. The paths stay on screen: a paste can still go astray.
export function dropNote(paths, verb = 'Sent') {
  const images = paths.filter(isDropImage).length;
  const how = images === paths.length ? 'images arrive as attachments' : images ? 'images arrive as attachments, PDFs and other files as a path' : 'PDFs and other files arrive as a path';
  return `${verb} to the focused pane. In Claude Code, ${how}.\n${paths.join('\n')}`;
}

// --- the alpha hub (alpha@1 step 4, kit-962) ----------------------------------------------------
// <box>/next/ serves the alpha hub from the image's own install of the kit's package: the folder
// `package install --into` makes (kit-install@1), DEVTEAM_ALPHA_DIR, /opt/devteam/alpha on the box,
// holding verified.json, the pin pair and node_modules/<name>/, whose docs/devteam/alpha/hub/ is the
// hub's static export (alpha-build@1). It serves only while DEVTEAM_ALPHA is not 0 and the folder's
// record says both checks passed and agrees with its pair; anything else serves the why-page.
export const ALPHA_BASE = '/next';
export const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
export const SEMVER = /^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/;
// A regular file (never a symlink) of at most max bytes, parsed; a throw for anything else.
export const smallJson = (f, max) => {
  const st = fs.lstatSync(f);
  if (!st.isFile() || st.size > max) throw new Error(`${f}: not a regular file of at most ${max} bytes`);
  return JSON.parse(fs.readFileSync(f, 'utf8'));
};
// What an alpha folder holds: { ok: true, version, pages } with pages the hub export's real path or
// null, or { ok: false, why } with why 'no-install' (no folder, or one holding neither verified.json
// nor node_modules) or 'unverified'. Verified means: verified.json is a regular file of at most 4 KiB
// with every field of kit-install@1's record and its type, both _ok true; its name, version, layout
// and integrity agree with package.json, package-lock.json and node_modules/<name>/package.json; the
// package's folder is inside the alpha folder (symlinks followed); and, when the image names its
// release (boxImage's release, vX.Y.Z), the version is that release. The pages are the package's
// docs/devteam/alpha/hub/, when that is a folder inside it.
export function alphaInstall(dir, stamp) {
  const no = (why) => ({ ok: false, why });
  let top;
  try { if (!fs.lstatSync(dir).isDirectory()) return no('no-install'); top = fs.realpathSync(dir); } catch { return no('no-install'); }
  if (!fs.existsSync(path.join(top, 'verified.json')) && !fs.existsSync(path.join(top, 'node_modules'))) return no('no-install');
  let rec;
  try { rec = smallJson(path.join(top, 'verified.json'), 4096); } catch { return no('unverified'); }
  const text = (x) => typeof x === 'string' && x.length > 0 && x.length <= 512;
  const P = rec?.provenance;
  const fields = rec && typeof rec === 'object' && !Array.isArray(rec) && rec.v === 1
    && typeof rec.name === 'string' && rec.name.length <= 214 && NPM_NAME.test(rec.name)
    && typeof rec.version === 'string' && SEMVER.test(rec.version)
    && (rec.layout === 1 || rec.layout === 2)
    && typeof rec.integrity === 'string' && /^sha512-[A-Za-z0-9+/]{86}==$/.test(rec.integrity)
    && rec.integrity_ok === true && rec.provenance_ok === true
    && P && typeof P === 'object' && !Array.isArray(P) && ['repo', 'workflow', 'ref', 'commit'].every((k) => text(P[k]))
    && text(rec.at);
  if (!fields) return no('unverified');
  const s = String(stamp ?? '').trim();
  if (s && s !== `v${rec.version}`) return no('unverified');
  const own = (o, k) => (o && typeof o === 'object' && Object.hasOwn(o, k) ? o[k] : undefined);
  let pkg, lock, inner, pkgDir;
  try {
    pkg = smallJson(path.join(top, 'package.json'), 64 * 1024);
    lock = smallJson(path.join(top, 'package-lock.json'), 64 * 1024);
    pkgDir = fs.realpathSync(path.join(top, 'node_modules', ...rec.name.split('/')));
    if (!pkgDir.startsWith(top + path.sep)) return no('unverified');
    inner = smallJson(path.join(pkgDir, 'package.json'), 1024 * 1024);
  } catch { return no('unverified'); }
  const entry = own(own(lock, 'packages'), `node_modules/${rec.name}`);
  const agrees = own(own(pkg, 'dependencies'), rec.name) === rec.version && own(own(pkg, 'devteam'), 'layout') === rec.layout
    && own(entry, 'version') === rec.version && own(entry, 'integrity') === rec.integrity
    && own(inner, 'name') === rec.name && own(inner, 'version') === rec.version;
  if (!agrees) return no('unverified');
  let pages = null;
  try {
    const hub = fs.realpathSync(path.join(pkgDir, 'docs', 'devteam', 'alpha', 'hub'));
    if (hub.startsWith(pkgDir + path.sep) && fs.statSync(hub).isDirectory()) pages = hub;
  } catch { /* no pages yet */ }
  return { ok: true, version: rec.version, pages };
}
// The gateway's alpha, from its environment: { on, verified, release, why, folder }. on unless
// DEVTEAM_ALPHA is 0; why null only when /next/ serves files (folder), else 'off', 'no-install',
// 'unverified' or 'no-pages', in that order. GET /alpha.json gives all but folder. stamp is the
// image's release as boxImage gives it (BOX_IMAGE.release): null (none, or one boxImage drops) checks
// no release.
export function alphaState(e, stamp) {
  const on = String(e.DEVTEAM_ALPHA ?? '').trim() !== '0';
  const got = alphaInstall(e.DEVTEAM_ALPHA_DIR || '/opt/devteam/alpha', stamp);
  const why = !on ? 'off' : !got.ok ? got.why : got.pages ? null : 'no-pages';
  return { on, verified: got.ok, release: got.ok ? got.version : null, why, folder: why ? null : got.pages };
}
// The page /next/ serves when it serves no files: a string here, never a file of the install, no
// script, and a link back to the hub.
export const ALPHA_WHY = {
  off: 'The alpha is turned off on this box.',
  'no-install': 'This box\'s image has no install of the alpha: its release wasn\'t published yet, or the registry couldn\'t be reached when the image was built.',
  unverified: 'This box\'s install of the alpha didn\'t pass its checks (integrity and provenance), so none of it is served.',
  'no-pages': 'The alpha has no pages yet in this release.',
};
export const ALPHA_WHY_CSP = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
export function alphaWhyPage(why, release) {
  const words = (ALPHA_WHY[why] ?? ALPHA_WHY.unverified).replace('this release', release ? `release ${release}` : 'this release');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>The alpha</title><style>body{font:16px/1.5 system-ui,sans-serif;margin:2rem auto;padding:0 1rem;max-width:36rem}</style></head><body><h1>The alpha isn't here</h1><p>${words}</p><p><a href="/">Back to the hub</a></p></body></html>`;
}
// A page's policy under /next/: the hub page's own (hubCsp) with script-src 'self' and the page's
// hashes, no 'unsafe-inline', and style-src with 'self' added; and font-src 'self' after img-src, since
// default-src 'none' would block the export's own fonts (ruling a-20261127-062049575-supervisor);
// every other directive as it is.
export function alphaCsp(policy, hashes) {
  return policy.split('; ').flatMap((d) => (d.startsWith('script-src ') ? [`script-src 'self'${hashes.map((h) => ` '${h}'`).join('')}`] : d.startsWith('style-src ') ? [d.replace(/^style-src /, "style-src 'self' ")] : d.startsWith('img-src ') ? [d, "font-src 'self'"] : [d])).join('; ');
}
// The gateway's copy of the kit's serveAppFiles (page-seam@1; devteam.mjs), held to the same table
// (test/fixtures/alpha-serving.json): a static export served from folder at base. A caller's mistake
// throws before any request is read: a base that is not '' or '/<name>[/<name>…]', or a folder that is
// not a non-empty string. false for a method
// but GET and HEAD, or a path (the query cut off, and ignored from here on) neither base nor under
// base/; inside it, it always answers. A 404 (text/plain, 'not found') for a request over 2048 bytes;
// a segment that does not decode (each is decoded once), an empty segment but the last, '.', '..', or
// a decoded '/', '\' or NUL; a real path (symlinks followed) missing or outside the folder's real
// path; a file asked for with a trailing slash; a folder's index.html whose real path is missing or
// outside; anything not a regular file; a type not in the known list. A 301 for base itself (to
// base/) and for a folder without its slash (to the path with one, no query). A folder is its
// index.html. A 200 carries the type, content-length, no-store and nosniff, and no body to a HEAD.
// An .html file carries policyFor(<route>), <route> its folder as csp-hashes.json keys a route ('/',
// '/threads/one/'); a policy that is not a non-empty string, or a throw, is a 500. head goes on every
// answer.
export function alphaServe(folder, base, req, res, policyFor, head = {}) {
  if (typeof base !== 'string' || (base !== '' && !/^\/[^/?#]+(?:\/[^/?#]+)*$/.test(base))) throw new Error(`alphaServe: base ${JSON.stringify(base)} is not '' or /<name>`);
  if (typeof folder !== 'string' || !folder) throw new Error('alphaServe: no folder');
  const KNOWN = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', webp: 'image/webp', woff2: 'font/woff2' };
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const raw = String(req.url);
  const p = raw.split('?')[0];
  if (p !== base && !p.startsWith(`${base}/`)) return false;
  const answer = (code, headers, body) => { res.writeHead(code, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...head, ...headers }); res.end(req.method === 'HEAD' ? undefined : body); return true; };
  const none = () => answer(404, { 'content-type': 'text/plain; charset=utf-8' }, 'not found\n');
  if (Buffer.byteLength(raw) > 2048) return none();
  if (p === base) return answer(301, { location: `${base}/` });
  const segs = p.slice(base.length + 1).split('/');
  const parts = [];
  for (const [i, s] of segs.entries()) {
    let d;
    try { d = decodeURIComponent(s); } catch { return none(); }
    if (d === '') { if (i === segs.length - 1) continue; return none(); }
    if (d === '.' || d === '..' || /[/\\\0]/.test(d)) return none();
    parts.push(d);
  }
  let top, real, st;
  try { top = fs.realpathSync(folder); real = fs.realpathSync(path.join(top, ...parts)); st = fs.statSync(real); } catch { return none(); }
  const inside = (f) => f === top || f.startsWith(top + path.sep);
  if (!inside(real)) return none();
  if (!st.isDirectory() && parts.length && p.endsWith('/')) return none();
  if (st.isDirectory()) {
    if (!p.endsWith('/')) return answer(301, { location: `${p}/` });
    try { real = fs.realpathSync(path.join(real, 'index.html')); st = fs.statSync(real); } catch { return none(); }
    if (!inside(real)) return none();
  }
  if (!st.isFile()) return none();
  const ext = path.extname(real).slice(1).toLowerCase();
  const type = Object.hasOwn(KNOWN, ext) ? KNOWN[ext] : null;
  if (!type) return none();
  let body;
  try { body = fs.readFileSync(real); } catch { return none(); }
  const headers = { 'content-type': type, 'content-length': body.length };
  if (ext === 'html') {
    const rel = path.relative(top, path.dirname(real)).split(path.sep).join('/');
    const route = rel ? `/${rel}/` : '/';
    let policy;
    try { policy = policyFor(route); } catch { policy = null; }
    if (typeof policy !== 'string' || !policy) return answer(500, { 'content-type': 'text/plain; charset=utf-8' }, 'no policy for this page\n');
    headers['content-security-policy'] = policy;
  }
  return answer(200, headers, body);
}
// A page's hashes under the export's csp-hashes.json ({ v: 1, pages: { <route>: ['sha256-…'] } }), a
// regular file of at most 1 MiB: [] for a route it doesn't list; a throw (so a 500) for a manifest
// that isn't one, or a hash anywhere in it that isn't a sha256 source.
export function alphaHashes(folder, route) {
  const m = smallJson(path.join(folder, 'csp-hashes.json'), 1024 * 1024);
  if (m?.v !== 1 || !m.pages || typeof m.pages !== 'object' || Array.isArray(m.pages)) throw new Error('csp-hashes.json: not { v: 1, pages }');
  // every route's list is checked, not only this one's: a manifest with one bad source is no manifest
  for (const [r, list] of Object.entries(m.pages)) {
    if (!Array.isArray(list) || list.length > 256 || !list.every((h) => typeof h === 'string' && /^sha256-[A-Za-z0-9+/]{43}=$/.test(h))) throw new Error(`csp-hashes.json: ${r} is not a list of sha256 sources`);
  }
  return Object.hasOwn(m.pages, route) ? m.pages[route] : [];
}

// apps@1 Serving in the gateway (kit-1021): the hub is the built hub app's folder, the first of
// DEVTEAM_HUB_APP, opts.hubApp and docs/devteam/apps/hub/ in the kit beside the gateway that is a
// non-empty string, resolved once. Nothing is read here: a folder with no build is the hub route's notice,
// never a throw at the gateway's start. What it gives is the `hub` the other two take.
export function gatewayHubPage(opts = {}) {
  const pick = [env.DEVTEAM_HUB_APP, opts.hubApp, path.join(here, '..', 'docs', 'devteam', 'apps', 'hub')].find((d) => typeof d === 'string' && d !== '');
  return { dir: path.resolve(pick) };
}
// apps@1 Serving in the gateway (kit-1021): the hub route answers with the build's index.html, read on
// each request, under alphaCsp(policy.csp, <the / route's hashes>): hubCsp with script-src 'self' and
// those hashes, style-src 'self' 'unsafe-inline', font-src 'self' (the /next/ route's policy). No
// folder or no index.html (ENOENT): 503, the built-in notice under the same policy with no hashes. An
// index.html whose real path is outside the folder's, isn't a regular file or can't be read, or a
// csp-hashes.json alphaHashes refuses: 500, never a page without its hashes. The headers are main's, in
// main's order, with content-length.
export function serveGatewayHub(req, res, hub, policy) {
  const send = (code, type, body, csp) => {
    const h = { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...policy.hsts };
    if (csp) h['content-security-policy'] = csp;
    res.writeHead(code, { ...h, 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'content-length': body.length });
    res.end(body);
  };
  const bad = () => send(500, 'text/plain; charset=utf-8', Buffer.from('this page could not be read\n'));
  let html;
  try {
    // the static rules' own test (alphaServe): the file's real path inside the folder's, a regular file
    const top = fs.realpathSync(hub.dir);
    const real = fs.realpathSync(path.join(top, 'index.html'));
    if (!real.startsWith(top + path.sep) || !fs.statSync(real).isFile()) return bad();
    html = fs.readFileSync(real);
  } catch (e) {
    if (e?.code !== 'ENOENT') return bad();
    return send(503, 'text/html; charset=utf-8', Buffer.from("<!doctype html><meta charset=\"utf-8\"><title>devteam</title><p>This kit's pages aren't installed. They return at its next sync.</p>"), alphaCsp(policy.csp, []));
  }
  let hashes;
  try { hashes = alphaHashes(hub.dir, '/'); } catch { return bad(); }
  return send(200, 'text/html; charset=utf-8', html, alphaCsp(policy.csp, hashes));
}
// apps@1 Serving in the gateway (kit-1021): the rest of the built hub, for a signed-in GET on the box's
// name that no route took, by the gateway's copy of the static rules (alphaServe, at the root). A first
// segment that is one of the gateway's own (decoded once, any case) is never served from the build, so
// a static file can't answer for a route family that passes some of its paths on (/public/…,
// /operator/…, /push/…). An html file carries alphaCsp(policy.csp, <its route's hashes>); every answer
// carries x-frame-options DENY, no referrer and policy.hsts. alphaServe's own 404 is never sent: false,
// and the gateway's 404 goes out as at main, so a path the build has no file for answers as before.
export function serveGatewayAsset(req, res, hub, policy) {
  const RESERVED = ['.devteam', 'alpha.json', 'api', 'auth', 'box-health.json', 'box.json', 'build', 'c', 'dev', 'instances.json', 'manifest.webmanifest', 'memory.json', 'next', 'operator', 'public', 'push', 'sw.js', 'token', 'upload', 'w'];
  let first;
  try { first = decodeURIComponent(String(req.url).split('?')[0].split('/')[1] ?? '').toLowerCase(); } catch { return false; }
  if (RESERVED.includes(first)) return false;
  let got = null;
  const held = { writeHead(code, headers) { got = { code, headers }; return held; }, end(body) { if (got) got.body = body; } };
  alphaServe(hub.dir, '', req, held, (route) => alphaCsp(policy.csp, alphaHashes(hub.dir, route)), { 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', ...policy.hsts });
  if (!got || got.code === 404) return false;
  res.writeHead(got.code, got.headers);
  res.end(got.body);
  return true;
}
/* client-metadata start */
// hub-grant@1 §6 (test/contracts/hub-grant.md), the client-metadata fetch (kit-72), the gateway's
// first way out of the box. createClientMetadata(opts) is the `clientMetadata` that hub-grant's
// authorize calls when no test answer is given: async (url) => the client's metadata document, or
// null for any failure, which hub-grant shows as its one fixed reason. Only a request with a live
// session reaches it (§4, check 0). Its rules, in order: the URL (clientMetadataUrlProblem), the
// cache, one fetch of a URL at a time and 4 in all, one lookup whose every address must be public
// (clientMetadataAddressAllowed), a connection to the first of those addresses with TLS checked for
// the URL's host, a 200 within 5 s of at most 5120 bytes, and the document (clientMetadataDocProblem).
// The system's lookup is c-ares (resolve4, resolve6), off libuv's threadpool, cancelled at the end;
// a fetch's slot is held until its lookup has ended. Test hooks, read from createGateway's opts:
// clientMetadataResolve (async (host) => [{ address, family }], in place of the system's lookup), clientMetadataDial ((address, port) => { host, port }
// that the socket really opens to, given the checked address) and clientMetadataCa (a PEM trusted
// besides the system's roots); its clock is grantNow, as the grant server's is.
export const CLIENT_METADATA = { ms: 5000, tryMs: 2000, bytes: 5120, redirectUris: 10, nameBytes: 200, goodMs: 3600e3, badMs: 60e3, atOnce: 4, kept: 500 };
export const cmV4 = (ip) => ip.split('.').reduce((a, o) => a * 256 + Number(o), 0);
export const CM_V4_REFUSED = [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]];
export const cmInV4 = (n, [base, bits]) => Math.floor(n / 2 ** (32 - bits)) === Math.floor(cmV4(base) / 2 ** (32 - bits));
// an IPv6 address (a dotted IPv4 tail allowed) as a 128-bit BigInt
export function cmV6(ip) {
  let s = ip;
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (tail) { const n = cmV4(tail[1]); s = s.slice(0, -tail[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`; }
  const [head, rest] = s.split('::');
  const a = head ? head.split(':') : [];
  const b = rest !== undefined && rest !== '' ? rest.split(':') : [];
  const parts = rest === undefined ? a : [...a, ...Array(8 - a.length - b.length).fill('0'), ...b];
  return parts.reduce((x, h) => (x << 16n) + BigInt(parseInt(h, 16)), 0n);
}
export const CM_V6_REFUSED = [['::', 128], ['::1', 128], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['100::', 64], ['2001::', 23], ['2001:db8::', 32], ['3fff::', 20], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]];
export const cmInV6 = (n, [base, bits]) => (n >> BigInt(128 - bits)) === (cmV6(base) >> BigInt(128 - bits));
// §6: may an address the client's host resolved to be fetched? public unicast only
export function clientMetadataAddressAllowed(ip) {
  const kind = net.isIP(String(ip ?? ''));
  if (kind === 4) return ip !== '255.255.255.255' && !CM_V4_REFUSED.some((r) => cmInV4(cmV4(ip), r));
  if (kind === 6) {
    const n = cmV6(String(ip).toLowerCase().replace(/%.*$/, ''));
    return cmInV6(n, ['2000::', 3]) && !CM_V6_REFUSED.some((r) => cmInV6(n, r));
  }
  return false;
}
// §6: why a client_id can't be fetched, or null: https, printable ASCII, no backslash, query,
// fragment or user info, the host as URL parsing reads it, and a path other than / that §7's
// raw-path rule passes (no dot segment, %2e, encoded slash or backslash, or doubled slash)
export function clientMetadataUrlProblem(url) {
  if (typeof url !== 'string' || !url.startsWith('https://')) return 'not an https URL';
  if (/[^\x21-\x7e]/.test(url)) return 'a space, control or non-ASCII character';
  if (/\\|%5c/i.test(url)) return 'a backslash';
  if (url.includes('#')) return 'a fragment';
  if (url.includes('?')) return 'a query';
  const authority = /^https:\/\/([^/]*)/.exec(url)[1];
  if (authority.includes('@')) return 'user info';
  let u;
  try { u = new URL(url); } catch { return 'not a URL'; }
  const a = authority.toLowerCase();
  if (u.protocol !== 'https:' || !u.hostname || (a !== u.host && a !== `${u.host}:443`)) return 'a host written in another form';
  const raw = url.slice(8 + authority.length);
  if (raw === '' || raw === '/') return 'no path';
  if (/(^|\/)\.\.?(\/|$)/.test(raw) || /%2e/i.test(raw)) return 'a dot segment';
  if (/%2f/i.test(raw)) return 'an encoded slash';
  if (raw.includes('//')) return 'a doubled slash';
  return null;
}
// §6: why a fetched document (parsed) is refused, or null
export function clientMetadataDocProblem(url, doc) {
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) return 'not a JSON object';
  if (doc.client_id !== url) return 'client_id differs from the URL';
  const r = doc.redirect_uris;
  if (!Array.isArray(r) || r.length < 1 || r.length > CLIENT_METADATA.redirectUris) return 'redirect_uris is not 1 to 10 URIs';
  if (!r.every((x) => typeof x === 'string' && (grantHttps(x) || grantListedLoopback(x)))) return 'a redirect URI is neither https nor loopback';
  if (doc.client_name !== undefined && (typeof doc.client_name !== 'string' || Buffer.byteLength(doc.client_name) > CLIENT_METADATA.nameBytes)) return 'client_name is not a string of at most 200 bytes';
  return null;
}
export function createClientMetadata(opts = {}) {
  const now = () => (opts.grantNow ?? Date.now)();
  const dial = opts.clientMetadataDial ?? ((address, port) => ({ host: address, port }));
  // The system's lookup, without the hook: c-ares (resolve4 and resolve6 at once, 2 s a try, two
  // tries), off libuv's threadpool, so a nameserver that never answers holds no thread the gateway's
  // files need. onCancel(f) hands the fetch its cancel and says whether the fetch has already
  // ended, in which case no query starts; else the fetch's end cancels both.
  const systemLookup = async (host, onCancel) => {
    const { default: dns } = await import('node:dns');
    const r = new dns.promises.Resolver({ timeout: CLIENT_METADATA.tryMs, tries: 2 });
    if (onCancel(() => r.cancel())) return [];
    const got = await Promise.allSettled([r.resolve4(host), r.resolve6(host)]);
    return got.flatMap((x, i) => (x.status === 'fulfilled' ? x.value.map((address) => ({ address, family: i ? 6 : 4 })) : []));
  };
  // by URL: { doc, until }, a document for an hour and a failure (null) for 60 s, the oldest dropped past 500
  const cache = new Map();
  const inFlight = new Map();
  let active = 0;
  // one fetch: { doc, settled }. doc is null on any failure, never what came back; settled is when
  // its lookup has ended (answered, failed or cancelled), which may be after doc.
  const fetchOnce = (url) => {
    let settle;
    const settled = new Promise((r) => { settle = r; });
    const doc = new Promise((resolve) => {
      const u = new URL(url);
      const host = u.hostname.replace(/^\[|\]$/g, '');
      const port = Number(u.port || 443);
      let done = false;
      let req = null;
      let cancel = null;
      // 5 s for the whole fetch, the lookup included, from here
      const timer = setTimeout(() => finish(null), CLIENT_METADATA.ms);
      function finish(v) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        cancel?.();
        req?.destroy();
        resolve(v);
      }
      (async () => {
        // the host resolved once (an address in the URL is its own answer); every address public
        const literal = net.isIP(host);
        let found;
        if (literal) {
          settle();
          found = [{ address: host, family: literal }];
        } else {
          const asked = opts.clientMetadataResolve ? opts.clientMetadataResolve(host) : systemLookup(host, (c) => { cancel = c; return done; });
          Promise.resolve(asked).then(settle, settle);
          found = await asked;
        }
        if (done) return;
        if (!Array.isArray(found) || !found.length || !found.every((x) => clientMetadataAddressAllowed(x?.address))) return finish(null);
        const [{ default: https }, { default: tls }] = await Promise.all([import('node:https'), import('node:tls')]);
        if (done) return;
        // the connection goes to the address checked; TLS is the URL's host's, never the address's.
        // agent: false, a fresh agent: no proxy setting of the global agent applies, no socket is shared.
        const to = dial(found[0].address, port);
        req = https.request({
          host: to.host, port: to.port, method: 'GET', path: u.pathname, agent: false,
          servername: literal ? undefined : host,
          checkServerIdentity: (_, cert) => tls.checkServerIdentity(host, cert),
          ...(opts.clientMetadataCa ? { ca: [...tls.rootCertificates, opts.clientMetadataCa] } : {}),
          headers: { host: u.host, accept: 'application/json' },
        }, (res) => {
          // a 200 only: a 3xx is never followed
          if (res.statusCode !== 200) return finish(null);
          const parts = [];
          let n = 0;
          res.on('data', (c) => {
            n += c.length;
            if (n > CLIENT_METADATA.bytes) return finish(null);
            parts.push(c);
          });
          res.on('end', () => {
            let d = null;
            try { d = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { return finish(null); }
            finish(clientMetadataDocProblem(url, d) ? null : d);
          });
          res.on('error', () => finish(null));
        });
        req.on('error', () => finish(null));
        req.end();
      })().catch(() => { settle(); finish(null); });
    });
    return { doc, settled };
  };
  return async function clientMetadata(url) {
    if (clientMetadataUrlProblem(url)) return null;
    const hit = cache.get(url);
    if (hit && hit.until > now()) return hit.doc;
    if (inFlight.has(url)) return inFlight.get(url);
    if (active >= CLIENT_METADATA.atOnce) return null;
    active++;
    const { doc, settled } = fetchOnce(url);
    const p = doc.then((d) => {
      cache.delete(url);
      cache.set(url, { doc: d, until: now() + (d ? CLIENT_METADATA.goodMs : CLIENT_METADATA.badMs) });
      while (cache.size > CLIENT_METADATA.kept) cache.delete(cache.keys().next().value);
      return d;
    }).finally(() => { inFlight.delete(url); });
    inFlight.set(url, p);
    // the slot is given back once the lookup has ended too, so at most 4 lookups (8 c-ares queries) are ever out
    Promise.all([p, settled]).finally(() => { active--; });
    return p;
  };
}
/* client-metadata end */

/* hub-grant start */
// hub-grant@1 (test/contracts/hub-grant.md), the gateway's authorization server (kit-71): its
// metadata (§3), authorize with the consent page and a fresh passkey (§4), the label (§5), tokens
// and refresh (§9), the person at each use (§10), revoke and the list, and the grants record in
// state.json's top-level `grants` (§14). The client-metadata fetch (§6) is the region above; the
// bearer routes, the mark and /mcp (§7, §8, §11, §13) are not here: createHubGrant's `lookup` and
// `isGrantToken` are what the bearer routes call. Its rules follow the contract's fake
// (test/lib/hub-grant-fake.mjs). Test hooks, read from createGateway's opts: grantNow (this
// server's clock) and clientMetadata (async (url) => the client's metadata document or null, in
// place of the fetch).
export const GRANT_SCOPES = ['hub:read', 'threads:write', 'mcp', 'bridge', 'owner:act'];
// §7's first table: the audience each scope belongs to; owner:act to either
export const GRANT_AUDIENCE = { 'hub:read': 'root', 'threads:write': 'root', mcp: 'mcp', bridge: 'root', 'owner:act': 'either' };
export const GRANT = {
  labelBytes: 40, codeMs: 60e3, accessMs: 3600e3, refreshIdleMs: 30 * 86400e3, refreshMaxMs: 90 * 86400e3, consentMs: 10 * 60e3,
  assertionMs: 2 * 60e3, liveGrants: 20, spentKept: 100, stateChars: 512, lastUsedMs: 60e3, queryBytes: 8 * 1024, formBytes: 16 * 1024,
  jsonBytes: 4096, inMemory: 100, endedKeptMs: 90 * 86400e3,
};
export const GRANT_NO_DETAILS = "couldn't read this app's details";
export const GRANT_TOO_MANY = 'revoke one on your People page';
export const GRANT_AUTHORIZE_PARAMS = new Set(['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource', 'label']);
export const GRANT_TOKEN_PARAMS = new Set(['grant_type', 'code', 'redirect_uri', 'client_id', 'code_verifier', 'resource', 'refresh_token', 'scope']);
export const GRANT_PATHS = new Set(['/.well-known/oauth-authorization-server', '/auth/grant/authorize', '/auth/grant/consent/options', '/auth/grant/consent', '/auth/grant/token', '/auth/grant/revoke', '/auth/grant/list']);
export const grantHash = (s) => b64u(sha256(String(s)));
export const grantToken = () => b64u(crypto.randomBytes(32));
export const grantIsObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
export const grantEsc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// §5: why a label (decoded) is bad, or null
export function grantLabelProblem(label) {
  if (typeof label !== 'string') return 'no label';
  if (label === '') return 'the label is empty';
  if (/\p{Cs}/u.test(label)) return 'the label is not valid UTF-8';
  if (Buffer.byteLength(label) > GRANT.labelBytes) return `the label is over ${GRANT.labelBytes} bytes`;
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(label)) return 'the label holds a control, format or separator character';
  if (/[[\];%]/.test(label)) return 'the label holds [, ], ; or %';
  if (/^\p{Zs}|\p{Zs}$/u.test(label)) return 'the label starts or ends with a space';
  return null;
}
// §5: a metadata-document client's label from its client_name: forbidden characters removed, cut
// on a character boundary to 40 bytes, spaces trimmed; else "an app"
export function grantLabelFromClientName(name) {
  if (typeof name !== 'string') return 'an app';
  let out = '';
  for (const ch of name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}[\];%]/gu, '')) {
    if (Buffer.byteLength(out + ch) > GRANT.labelBytes) break;
    out += ch;
  }
  out = out.replace(/^\p{Zs}+|\p{Zs}+$/gu, '');
  return out === '' ? 'an app' : out;
}
// A query or form as [name, value] pairs in order ('+' a space); a part that won't decode is null.
export const grantDecode = (raw) => { try { return decodeURIComponent(raw.replace(/\+/g, ' ')); } catch { return null; } };
export function grantPairs(s) {
  if (!s) return [];
  return s.split('&').filter((x) => x !== '').map((part) => {
    const i = part.indexOf('=');
    return [grantDecode(i < 0 ? part : part.slice(0, i)), i < 0 ? '' : grantDecode(part.slice(i + 1))];
  });
}
export const grantGroup = (pairs) => {
  const m = new Map();
  for (const [k, v] of pairs) m.set(k, [...(m.get(k) ?? []), v]);
  return m;
};
// §10: may a person hold a scope now?
export function grantMayHold(person, scope) {
  if (!person) return false;
  if (scope === 'hub:read' || scope === 'mcp') return true;
  if (scope === 'threads:write') return person.level !== 'view';
  return person.role === 'owner';
}
// §4: the kit's own client's redirects: http, 127.0.0.1 or localhost, a port 1 to 65535 written out,
// then a path or a query; no fragment, no user info
export const GRANT_LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost):([1-9][0-9]{0,4})([/?][^#]*)?$/;
export const grantKitRedirect = (uri) => { const m = GRANT_LOOPBACK.exec(uri); return Boolean(m && Number(m[2]) <= 65535); };
export const grantHttps = (uri) => {
  if (typeof uri !== 'string' || uri.includes('#') || !/^https:\/\//.test(uri)) return false;
  try { const u = new URL(uri); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; }
};
// §6: a listed loopback redirect (127.0.0.1, localhost or [::1], a port or none, then a path),
// matched with the port left out (RFC 8252 §7.3)
export const GRANT_LISTED_LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::([1-9][0-9]{0,4}))?(\/[^#]*)$/;
export const grantListedLoopback = (uri) => {
  const m = typeof uri === 'string' ? GRANT_LISTED_LOOPBACK.exec(uri) : null;
  return m && (m[2] === undefined || Number(m[2]) <= 65535) ? { host: m[1], rest: m[3] } : null;
};
// client: 'devteam', or a metadata document ({ redirect_uris })
export function grantRedirectAllowed(client, uri) {
  if (typeof uri !== 'string' || uri.includes('#')) return false;
  if (client === 'devteam') return grantKitRedirect(uri);
  if (!grantIsObj(client) || !Array.isArray(client.redirect_uris)) return false;
  if (client.redirect_uris.includes(uri) && (grantHttps(uri) || grantListedLoopback(uri))) return true;
  const asked = grantListedLoopback(uri);
  return Boolean(asked && client.redirect_uris.some((l) => { const x = grantListedLoopback(l); return x && x.host === asked.host && x.rest === asked.rest; }));
}
// a client_id that names a metadata document: https, printable ASCII, no space or control (§6)
export const grantClientUrl = (id) => typeof id === 'string' && /^https:\/\/[\x21-\x7e]+$/.test(id) && !/\\|%5c/i.test(id);
// Each gateway's codes and consent records, in memory, by the opts object it was made with, so the
// save below (which runs before the server exists, at start) can drop them too.
export const GRANT_MEMORY = new WeakMap();
// Every save in createGateway goes through this. In that very write: a grant not yet ended whose stamp
// is not the state's ends `passkeys changed` (the claim, the owner's passkey add and remove, the
// start-up reset: §14), else one whose person has no row ends `person removed` (a removal: §10); and
// the codes and consent records of either kind are dropped, so re-adding no one revives them.
export function hubGrantSave(opts, s) {
  const mem = GRANT_MEMORY.get(opts);
  const people = Array.isArray(s?.people) ? new Set(s.people.map((p) => p.id)) : null;
  const why = (x) => (x.stamp !== s.peopleStamp ? 'passkeys changed' : people && !people.has(x.person) ? 'person removed' : null);
  if (mem) for (const m of [mem.codes, mem.consents]) for (const [k, x] of m) if (why(x)) m.delete(k);
  if (!Array.isArray(s?.grants) || !s.grants.some((g) => !g.ended && why(g))) return s;
  const at = (opts?.grantNow ?? Date.now)();
  return { ...s, grants: s.grants.map((g) => (!g.ended && why(g) ? { ...g, ended: { at, reason: why(g) } } : g)) };
}
// An owner transfer re-stamps (transferTo), but it is this gateway's own write by the signed-in
// owner, not a reset: the live grants of the old stamp move to the new one in the same write
// (kit-71 spec D1), and each person's standing is read at its next use (§10).
// Only a grant whose person still has a row is carried; its scopes are never copied or widened, and
// each use reads them against the person's standing then (ruling d-20261203-185414579-supervisor).
export function hubGrantCarry(fromStamp, s) {
  if (!Array.isArray(s?.grants)) return s;
  const people = new Set((s.people ?? []).map((p) => p.id));
  return { ...s, grants: s.grants.map((g) => (!g.ended && g.stamp === fromStamp && people.has(g.person) ? { ...g, stamp: s.peopleStamp } : g)) };
}

export function createHubGrant(opts, deps) {
  const { PUB, store, sessionOf, asserted, holderOf, loginAt, doc, send, json, redirect, page, log } = deps;
  const now = () => (opts.grantNow ?? Date.now)();
  const clientMetadata = opts.clientMetadata ?? createClientMetadata(opts);
  const ROOT = `${PUB}/`;
  const MCP = `${PUB}/mcp`;
  const audienceKey = (r) => (r === ROOT ? 'root' : r === MCP ? 'mcp' : null);
  // consent records by id, codes by hash: memory only, each at most 100, the oldest dropped; a
  // person's consent records at most 10, their oldest dropped, so no page that sends a person's
  // browser to authorize again and again can push out anyone else's
  const consents = new Map();
  const codes = new Map();
  GRANT_MEMORY.set(opts, { consents, codes });
  const keep = (m, k, v) => {
    if (m === consents) { const mine = [...m.values()].filter((x) => x.person === v.person); for (const x of mine.slice(0, Math.max(0, mine.length - 9))) m.delete(x.id); }
    m.set(k, v);
    while (m.size > GRANT.inMemory) m.delete(m.keys().next().value);
  };

  const personOf = (s, id) => (s.people ?? []).find((p) => p.id === id) ?? null;
  const end = (g, reason) => (g.ended ? g : { ...g, ended: { at: now(), reason } });
  // why a grant is dead now, or null: ended, another stamp, its person gone, its refresh expired
  const deadWhy = (s, g) => {
    if (g.ended) return g.ended.reason;
    if (g.stamp !== s.peopleStamp) return 'passkeys changed';
    if (!personOf(s, g.person)) return 'person removed';
    if (g.refresh_expires <= now()) return 'expired';
    return null;
  };
  const liveCount = (s, pid) => (s.grants ?? []).filter((g) => g.person === pid && !deadWhy(s, g)).length;
  // the scopes a token opens now: its own (as issued or narrowed), of its audience, that its person may hold now
  const scopesNow = (s, g, resource, own) => {
    const k = audienceKey(resource);
    const p = personOf(s, g.person);
    return GRANT_SCOPES.filter((x) => g.scopes.includes(x) && (!own || own.includes(x)) && (GRANT_AUDIENCE[x] === k || GRANT_AUDIENCE[x] === 'either') && grantMayHold(p, x));
  };
  // one write of the grants: dead ones ended with their reason (stamp-dead ones are hubGrantSave's),
  // expired access entries dropped, ended grants past 90 days dropped
  const saveGrants = (s, grants) => {
    const t = now();
    const tidy = grants.filter((g) => !g.ended || g.ended.at + GRANT.endedKeptMs > t).map((g) => {
      const why = !g.ended && g.stamp === s.peopleStamp ? deadWhy(s, g) : null;
      const x = why ? end(g, why) : g;
      return x.access.some((a) => a.expires <= t) ? { ...x, access: x.access.filter((a) => a.expires > t) } : x;
    });
    store.save({ ...s, grants: tidy });
  };
  const withGrant = (s, g) => (s.grants ?? []).map((x) => (x.id === g.id ? g : x));

  const words = (res, status, title, text) => send(res, status, 'text/html; charset=utf-8', doc(grantEsc(title), `<h1>${grantEsc(title)}</h1><p>${grantEsc(text)}</p>`), { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'", 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
  const errorPage = (res, text) => words(res, 400, 'Can\'t sign in', text);
  const oauthError = (res, error, description, status = 400) => json(res, status, { error, error_description: description });
  // a body, or null once over max bytes (read to its end, so 413 can be answered)
  const readBody = (req, max) => new Promise((resolve) => {
    const parts = [];
    let n = 0;
    req.on('data', (c) => { n += c.length; if (n <= max) parts.push(c); });
    req.on('end', () => resolve(n > max ? null : Buffer.concat(parts).toString('utf8')));
    req.on('error', () => resolve(null));
  });
  const readJsonBody = async (req) => { const t = await readBody(req, GRANT.jsonBytes); if (t === null) return null; try { const v = JSON.parse(t); return grantIsObj(v) ? v : null; } catch { return null; } };
  // §3: Origin absent or the box's own
  const originOk = (req, required) => (req.headers.origin === undefined ? !required : req.headers.origin === PUB);

  async function clientOf(id) {
    if (id === 'devteam') return { id: 'devteam', name: 'devteam', doc: 'devteam', kit: true };
    if (!grantClientUrl(id) || !clientMetadata) return null;
    let d = null;
    try { d = await clientMetadata(id); } catch { d = null; }
    if (!grantIsObj(d) || d.client_id !== id || !Array.isArray(d.redirect_uris)) return null;
    return { id, name: typeof d.client_name === 'string' ? d.client_name : null, doc: d, kit: false };
  }

  // --- authorize (§4) -------------------------------------------------------------------------
  async function authorize(req, res, rawQuery) {
    const s = store.load();
    const who = s.passkeys.length ? sessionOf(req) : null;
    // 0. no live session: sign in, and back only to this path on the box; nothing else read first
    if (!who) return redirect(res, s.passkeys.length ? loginAt(`${PUB}/auth/grant/authorize${rawQuery === null ? '' : `?${rawQuery}`}`) : loginAt());
    const query = rawQuery ?? '';
    if (Buffer.byteLength(query) > GRANT.queryBytes) return errorPage(res, 'This sign-in request is too long.');
    const person = who.person;
    if (person.id === null) return errorPage(res, 'Restart the box first, then sign in again.');
    const q = grantGroup(grantPairs(query));
    const one = (k) => (q.get(k)?.length === 1 ? q.get(k)[0] : undefined);
    // 1. to 4. never redirected
    const clientId = one('client_id');
    if (typeof clientId !== 'string') return errorPage(res, 'This sign-in names no app, or more than one.');
    const client = await clientOf(clientId);
    if (!client) return errorPage(res, `This app can't sign in: ${GRANT_NO_DETAILS}.`);
    const redirectUri = one('redirect_uri');
    if (typeof redirectUri !== 'string' || !grantRedirectAllowed(client.doc, redirectUri)) return errorPage(res, 'This app may not send you back to that address.');
    let label;
    if (q.has('label')) {
      if (q.get('label').length !== 1) return errorPage(res, 'The computer\'s label is given more than once.');
      label = one('label');
      const bad = label === null ? 'the label is not valid UTF-8' : grantLabelProblem(label);
      if (bad) return errorPage(res, `The computer's label can't be used: ${bad}.`);
    } else if (client.kit) return errorPage(res, 'devteam login sends the computer\'s label; this sign-in has none.');
    else label = grantLabelFromClientName(client.name);
    const s2 = store.load();
    if (liveCount(s2, person.id) >= GRANT.liveGrants) return errorPage(res, `You have ${GRANT.liveGrants} computers and apps signed in: ${GRANT_TOO_MANY}.`);
    // from here every error goes back to the redirect, with iss
    const state = one('state');
    const goodState = typeof state === 'string' && state.length >= 1 && state.length <= GRANT.stateChars ? state : undefined;
    const back = (params) => {
      const u = new URL(redirectUri);
      for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.append(k, v);
      return u.toString();
    };
    const fail = (error, description) => redirect(res, back({ error, error_description: description, state: goodState, iss: PUB }));
    for (const [k, v] of q) if (k === null || v.includes(null)) return fail('invalid_request', 'a parameter is not valid UTF-8');
    for (const [k, v] of q) if (k !== 'resource' && GRANT_AUTHORIZE_PARAMS.has(k) && v.length > 1) return fail('invalid_request', `${k} is given more than once`);
    if (one('response_type') !== 'code') return fail('unsupported_response_type', 'only response_type=code');
    if (one('code_challenge_method') !== 'S256') return fail('invalid_request', 'code_challenge_method must be S256');
    if (!/^[A-Za-z0-9_-]{43}$/.test(one('code_challenge') ?? '')) return fail('invalid_request', 'code_challenge must be a base64url SHA-256');
    if (state !== undefined && !goodState) return fail('invalid_request', 'state must be 1 to 512 characters');
    const resources = q.get('resource') ?? [];
    if (!resources.length) return fail('invalid_request', 'at least one resource is required');
    if (new Set(resources).size !== resources.length || !resources.every(audienceKey)) return fail('invalid_target', 'an unknown or repeated resource');
    if (!client.kit && resources.some((r) => audienceKey(r) !== 'mcp')) return fail('invalid_target', 'an app signs in for the MCP server alone');
    const keys = resources.map(audienceKey);
    let scopes;
    const asked = one('scope');
    if (asked === undefined) scopes = [...(keys.includes('root') ? ['hub:read'] : []), ...(keys.includes('mcp') ? ['mcp'] : [])];
    else {
      scopes = asked.split(' ');
      if (scopes.some((x) => !GRANT_SCOPES.includes(x)) || new Set(scopes).size !== scopes.length) return fail('invalid_scope', 'an unknown or repeated scope');
      if (scopes.some((x) => GRANT_AUDIENCE[x] !== 'either' && !keys.includes(GRANT_AUDIENCE[x]))) return fail('invalid_scope', 'a scope whose audience was not asked for');
      if (!client.kit && scopes.some((x) => x !== 'mcp')) return fail('invalid_scope', 'an app may ask only for mcp');
    }
    if (scopes.some((x) => (x === 'bridge' || x === 'owner:act') && !grantMayHold(person, x))) return fail('access_denied', 'only the owner may allow bridge or owner:act');
    // threads:write for a View person is left out, never refused
    const granted = scopes.filter((x) => grantMayHold(person, x));
    if (!granted.length) return fail('access_denied', 'nothing you asked for is yours to allow');
    const id = grantToken();
    keep(consents, id, {
      id, session: who.session.hash, person: person.id, stamp: s2.peopleStamp, client: { id: client.id, name: client.name, kit: client.kit },
      redirect: redirectUri, resources, scopes: granted, left: scopes.filter((x) => !granted.includes(x)), label, challenge: one('code_challenge'),
      state: goodState, expires: now() + GRANT.consentMs, challengeAt: null, assertionChallenge: null,
      loopbackOnly: client.kit || client.doc.redirect_uris.every((u) => grantListedLoopback(u)),
    });
    return page(res, consentPage(consents.get(id), person));
  }

  // --- the consent page (§4, "The consent"); the words follow the hub-login mock's scene B ------
  const CAN = {
    'hub:read': 'Read everything you can read on this hub',
    'threads:write': 'Post to threads as you, with files, marked with this computer',
    mcp: 'Connect MCP clients as you, at your level',
    bridge: 'Hold the bridge\'s connection to your browser. Only you can allow this, and only because the app asked by name.',
    'owner:act': 'Answer your questions and press owner buttons, as you. Only you can allow this, and only because the app asked by name.',
  };
  function consentPage(rec, person) {
    const host = (u) => { try { return new URL(u).host; } catch { return u; } };
    const app = rec.client.kit
      ? `<p>App: <b>devteam</b>, devteam's own app, built in to this hub.</p>`
      : `<p>App: <b>${grantEsc(rec.client.name ?? 'an app')}</b>, from <b>${grantEsc(new URL(rec.client.id).hostname)}</b>, which is all that vouches for the name.</p>`;
    const warn = rec.loopbackOnly ? `<p class="warn">Only a program on this computer will get the key. Any program on ${grantEsc(rec.label)} can call itself "${grantEsc(rec.client.kit ? 'devteam' : rec.client.name ?? 'an app')}". Allow it only if you started it yourself, just now.</p>` : '';
    const left = rec.left.includes('threads:write') ? '<p>Posting to threads isn\'t included: you can read this hub, not post.</p>' : '';
    const body = `<h1>Let ${grantEsc(rec.client.kit ? 'devteam' : rec.client.name ?? 'an app')} sign in to your hub as you?</h1>
<p>Signed in here as <b>${grantEsc(person.name ?? 'Owner')}</b>${person.role === 'owner' ? ', the owner' : ''}.</p>${warn}${app}
<p>Sends you back to: <b>${grantEsc(host(rec.redirect))}</b></p>
<p>Computer: <b>${grantEsc(rec.label)}</b> (the name it gave)</p>
<p>It will be able to:</p><ul>${rec.scopes.map((x) => `<li>${grantEsc(CAN[x])}</li>`).join('')}</ul>${left}
<p><button id="allow">Allow with passkey</button> <button id="deny">Deny</button></p><p id="err"></p>
<p>You can take it back any time, on the People page under Your computers and apps.</p>`;
    return `${doc('Allow sign-in', body)}<script>
  const consent = ${JSON.stringify(rec.id)};
  const go = async (decision) => {
  let assertion;
  if (decision === 'allow') {
    const o = await post('/auth/grant/consent/options', { consent });
    o.challenge = b(o.challenge); o.allowCredentials = o.allowCredentials.map((c) => ({ ...c, id: b(c.id) }));
    const c = await navigator.credentials.get({ publicKey: o });
    assertion = { rawId: s(c.rawId), clientDataJSON: s(c.response.clientDataJSON), authenticatorData: s(c.response.authenticatorData), signature: s(c.response.signature), userHandle: c.response.userHandle ? s(c.response.userHandle) : null };
  }
  const r = await post('/auth/grant/consent', { consent, decision, assertion });
  location.assign(r.redirect);
  };
  document.getElementById('allow').onclick = run(() => go('allow'));
  document.getElementById('deny').onclick = run(() => go('deny'));
</script></body></html>`;
  }

  // the person's own passkeys, as asserted() looks them up: the owner's top-level ones, else their row's
  const ownPasskey = (s, personId, key) => {
    const h = holderOf(s, 'passkey', key);
    if (!h || h.person.id !== personId) return null;
    return { userId: h.method.data.userId, jwk: h.method.data.jwk, alg: h.method.data.alg, signCount: h.method.data.signCount, top: h.top, methodId: h.method.id };
  };
  const ownKeys = (s, personId) => [...(personOf(s, personId)?.role === 'owner' ? s.passkeys.map((p) => p.id) : []), ...((personOf(s, personId)?.methods ?? []).filter((m) => m.type === 'passkey').map((m) => m.key))];

  // the consent record this session may use now, or the words why not
  const consentFor = (s, who, id) => {
    const rec = typeof id === 'string' ? consents.get(id) : null;
    if (!rec || rec.expires <= now()) return { why: 'This sign-in request has expired or was already used. Start it again from the app.' };
    if (rec.session !== who.session.hash || rec.person !== who.person.id) return { why: 'This sign-in request belongs to another session.' };
    if (rec.stamp !== s.peopleStamp) return { why: 'The passkeys on this hub changed since this sign-in started. Start it again from the app.' };
    return { rec };
  };
  async function consentRoute(req, res, step) {
    if (req.method !== 'POST') return send(res, 405, 'text/plain', 'POST only');
    if (!originOk(req, true)) return send(res, 403, 'text/plain; charset=utf-8', 'only from this box\'s own pages');
    const s = store.load();
    const who = s.passkeys.length ? sessionOf(req) : null;
    if (!who) return json(res, 401, { error: 'sign in with your passkey' });
    const body = await readJsonBody(req);
    if (!body) return json(res, 400, { error: 'This request can\'t be read.' });
    const s2 = store.load();
    const got = consentFor(s2, who, body.consent);
    if (step === 'options') {
      if (!got.rec) return json(res, 400, { error: got.why });
      got.rec.assertionChallenge = grantToken();
      got.rec.challengeAt = now();
      return json(res, 200, { challenge: got.rec.assertionChallenge, rpId: new URL(PUB).hostname, userVerification: 'required', timeout: GRANT.assertionMs, allowCredentials: ownKeys(s2, who.person.id).map((id) => ({ type: 'public-key', id })) });
    }
    // the record ends here, whatever happens
    if (got.rec) consents.delete(got.rec.id);
    if (!got.rec) return json(res, 400, { error: got.why });
    const rec = got.rec;
    if (body.decision === 'deny') return json(res, 200, { redirect: backTo(rec, { error: 'access_denied', error_description: 'the person said no', state: rec.state, iss: PUB }) });
    if (body.decision !== 'allow') return json(res, 400, { error: 'Allow or Deny.' });
    if (!rec.assertionChallenge || now() - rec.challengeAt > GRANT.assertionMs) return json(res, 400, { error: 'Allowing needs your passkey, just now. Press Allow again.' });
    let used;
    try {
      used = asserted(body.assertion, rec.assertionChallenge, (key) => ownPasskey(s2, rec.person, key));
    } catch (e) {
      return json(res, 400, { error: `Your passkey wasn't accepted: ${e.message}.` });
    }
    // the counter back, as a sign-in writes it
    const pk = ownPasskey(s2, rec.person, used.key);
    const iso = new Date().toISOString();
    const next = pk.top
      ? { ...s2, passkeys: s2.passkeys.map((x) => (x.id === used.key ? { ...x, signCount: used.data.signCount, usedAt: iso } : x)) }
      : { ...s2, people: s2.people.map((p) => (p.id !== rec.person ? p : { ...p, methods: p.methods.map((m) => (m.id === pk.methodId ? { ...m, data: { ...m.data, signCount: used.data.signCount }, last_used: iso } : m)) })) };
    store.save(next);
    const code = grantToken();
    keep(codes, grantHash(code), { ...rec, expires: now() + GRANT.codeMs, used: false, grant: null });
    return json(res, 200, { redirect: backTo(rec, { code, state: rec.state, iss: PUB }) });
  }
  const backTo = (rec, params) => {
    const u = new URL(rec.redirect);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.append(k, v);
    return u.toString();
  };

  // --- token (§9) -------------------------------------------------------------------------------
  function issue(res, s, g, resource, narrow) {
    const t = now();
    const a = grantToken();
    const r = grantToken();
    const own = narrow ?? g.scopes;
    const next = {
      ...g,
      access: [...g.access.filter((x) => x.expires > t), { hash: grantHash(a), resource, scopes: own, expires: t + GRANT.accessMs }],
      refresh_hash: grantHash(r),
      refresh_expires: Math.min(t + GRANT.refreshIdleMs, g.created_at + GRANT.refreshMaxMs),
      last_used: g.last_used !== null && t - g.last_used < GRANT.lastUsedMs ? g.last_used : t,
    };
    const exists = (s.grants ?? []).some((x) => x.id === g.id);
    saveGrants(s, exists ? withGrant(s, next) : [...(s.grants ?? []), next]);
    const p = personOf(s, g.person);
    return json(res, 200, { access_token: a, token_type: 'Bearer', expires_in: GRANT.accessMs / 1000, refresh_token: r, scope: scopesNow(s, next, resource, own).join(' '), person: { id: p.id, name: p.name } });
  }
  async function tokenRoute(req, res) {
    if (req.method !== 'POST') return send(res, 405, 'text/plain', 'POST only');
    if (!originOk(req, false)) return send(res, 403, 'text/plain; charset=utf-8', 'not from another site\'s page');
    const body = await readBody(req, GRANT.formBytes);
    if (body === null) return oauthError(res, 'invalid_request', 'the request is over 16 KB', 413);
    const f = grantGroup(grantPairs(body));
    for (const [k, v] of f) if (k === null || v.includes(null) || (GRANT_TOKEN_PARAMS.has(k) && v.length > 1)) return oauthError(res, 'invalid_request', 'a parameter is repeated or not valid UTF-8');
    const one = (k) => f.get(k)?.[0];
    const s = store.load();
    const pick = (resources) => {
      const r = one('resource');
      if (r === undefined) return resources.length === 1 ? { r: resources[0] } : { error: ['invalid_request', 'name the resource: this sign-in has two'] };
      return resources.includes(r) ? { r } : { error: ['invalid_target', 'not a resource of this sign-in'] };
    };
    if (one('grant_type') === 'authorization_code') {
      const c = codes.get(grantHash(one('code') ?? ''));
      if (!c) return oauthError(res, 'invalid_grant', 'that code is unknown');
      // spent by the first request that names it, whatever its answer
      const used = c.used;
      c.used = true;
      if (used) {
        const made = c.grant && (s.grants ?? []).find((x) => x.id === c.grant);
        if (made && !made.ended) saveGrants(s, withGrant(s, end(made, 'code reused')));
        return oauthError(res, 'invalid_grant', 'that code was used before');
      }
      if (c.expires <= now()) return oauthError(res, 'invalid_grant', 'that code has expired');
      if (c.stamp !== s.peopleStamp) return oauthError(res, 'invalid_grant', 'the passkeys changed since this code was made: sign in again');
      if (!personOf(s, c.person)) return oauthError(res, 'invalid_grant', 'this person is no longer on the hub');
      const verifier = one('code_verifier');
      if (verifier === undefined || !/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return oauthError(res, 'invalid_request', 'code_verifier is missing or malformed');
      if (one('client_id') !== c.client.id || one('redirect_uri') !== c.redirect) return oauthError(res, 'invalid_grant', 'the client or redirect differs from the authorize request');
      if (b64u(sha256(verifier)) !== c.challenge) return oauthError(res, 'invalid_grant', 'the verifier does not match');
      if (liveCount(s, c.person) >= GRANT.liveGrants) return oauthError(res, 'invalid_grant', `${GRANT_TOO_MANY}: this person has ${GRANT.liveGrants} computers and apps signed in`);
      const r = pick(c.resources);
      if (r.error) return oauthError(res, ...r.error);
      const g = { id: `g-${b64u(crypto.randomBytes(12))}`, person: c.person, client_id: c.client.id, client_name: c.client.name, label: c.label, scopes: c.scopes, resources: c.resources, stamp: s.peopleStamp, refresh_hash: null, refresh_expires: 0, refresh_spent: [], access: [], created_at: now(), last_used: null, ended: null };
      c.grant = g.id;
      return issue(res, s, g, r.r, null);
    }
    if (one('grant_type') === 'refresh_token') {
      const h = grantHash(one('refresh_token') ?? '');
      const g = (s.grants ?? []).find((x) => x.refresh_hash === h);
      if (!g) {
        const reused = (s.grants ?? []).find((x) => x.refresh_spent.includes(h));
        if (reused && !reused.ended) saveGrants(s, withGrant(s, end(reused, 'refresh reused')));
        return oauthError(res, 'invalid_grant', reused ? 'that refresh token was used before: the sign-in has ended' : 'that refresh token is unknown');
      }
      const why = deadWhy(s, g);
      if (why) {
        if (!g.ended && g.stamp === s.peopleStamp) saveGrants(s, withGrant(s, end(g, why)));
        return oauthError(res, 'invalid_grant', 'this sign-in has ended or expired');
      }
      if (one('client_id') !== g.client_id) return oauthError(res, 'invalid_grant', 'another app\'s refresh token');
      const r = pick(g.resources);
      if (r.error) return oauthError(res, ...r.error);
      let narrow = null;
      if (one('scope') !== undefined) {
        narrow = one('scope').split(' ');
        if (narrow.some((x) => !g.scopes.includes(x))) return oauthError(res, 'invalid_scope', 'a refresh never widens the sign-in');
        if (!scopesNow(s, g, r.r, narrow).length) return oauthError(res, 'invalid_scope', 'nothing in that scope is for the resource named');
      }
      return issue(res, s, { ...g, refresh_spent: [...g.refresh_spent, g.refresh_hash].slice(-GRANT.spentKept) }, r.r, narrow);
    }
    return oauthError(res, 'unsupported_grant_type', 'authorization_code or refresh_token');
  }

  // --- revoke and the list (§9, §14) --------------------------------------------------------------
  async function revokeRoute(req, res) {
    if (req.method !== 'POST') return send(res, 405, 'text/plain', 'POST only');
    const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/json' && type !== 'application/x-www-form-urlencoded') return send(res, 415, 'text/plain', 'a form (RFC 7009) or JSON (the hub)');
    if (type === 'application/json') {
      if (!originOk(req, true)) return send(res, 403, 'text/plain; charset=utf-8', 'only from this box\'s own pages');
      const s0 = store.load();
      const who = s0.passkeys.length ? sessionOf(req) : null;
      if (!who) return json(res, 401, { error: 'sign in with your passkey' });
      const body = await readBody(req, GRANT.formBytes);
      if (body === null) return oauthError(res, 'invalid_request', 'the request is over 16 KB', 413);
      let id;
      try { id = JSON.parse(body)?.id; } catch {}
      const s = store.load();
      const viewer = s.passkeys.length ? sessionOf(req) : null;
      if (!viewer) return json(res, 401, { error: 'sign in with your passkey' });
      const g = typeof id === 'string' ? (s.grants ?? []).find((x) => x.id === id && (viewer.person.role === 'owner' || x.person === viewer.person.id)) : null;
      if (!g) return json(res, 404, { error: 'no such sign-in' });
      if (!g.ended) saveGrants(s, withGrant(s, end(g, 'revoked')));
      return json(res, 200, { ok: true });
    }
    if (!originOk(req, false)) return send(res, 403, 'text/plain; charset=utf-8', 'not from another site\'s page');
    const body = await readBody(req, GRANT.formBytes);
    if (body === null) return oauthError(res, 'invalid_request', 'the request is over 16 KB', 413);
    const f = grantGroup(grantPairs(body));
    const tok = f.get('token')?.[0];
    if (typeof tok !== 'string') return oauthError(res, 'invalid_request', 'token is required');
    const s = store.load();
    const h = grantHash(tok);
    const g = (s.grants ?? []).find((x) => x.refresh_hash === h || x.refresh_spent.includes(h) || x.access.some((a) => a.hash === h));
    if (g && !g.ended) saveGrants(s, withGrant(s, end(g, 'revoked')));
    return send(res, 200, 'text/plain', '');
  }
  function listRoute(req, res) {
    if (req.method !== 'GET') return send(res, 405, 'text/plain', 'GET only');
    const s = store.load();
    const who = s.passkeys.length ? sessionOf(req) : null;
    if (!who) return json(res, 401, { error: 'sign in with your passkey' });
    const rows = (s.grants ?? []).filter((g) => who.person.role === 'owner' || g.person === who.person.id).map((g) => {
      const why = deadWhy(s, g);
      const p = personOf(s, g.person);
      return { id: g.id, person: { id: g.person, name: p?.name ?? null }, client_id: g.client_id, client_name: g.client_name, label: g.label, scopes: g.scopes, resources: g.resources, created_at: g.created_at, last_used: g.last_used, ended: g.ended ?? (why ? { at: now(), reason: why } : null) };
    }).reverse();
    return json(res, 200, { grants: rows });
  }

  // --- the lookup, for the bearer routes (kit-73) -------------------------------------------------
  // null when the token opens nothing: malformed, unknown, expired, or its grant not live (ended
  // here, with its reason, when its person is gone or its refresh has expired). Otherwise who it is
  // and what it may do now. last_used is written when a minute or more old.
  function lookup(tokenValue) {
    if (typeof tokenValue !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(tokenValue)) return null;
    const s = store.load();
    const h = grantHash(tokenValue);
    const g = (s.grants ?? []).find((x) => x.access.some((a) => a.hash === h));
    if (!g) return null;
    const a = g.access.find((x) => x.hash === h);
    const t = now();
    if (a.expires <= t) return null;
    const why = deadWhy(s, g);
    if (why) {
      if (!g.ended && g.stamp === s.peopleStamp) saveGrants(s, withGrant(s, end(g, why)));
      return null;
    }
    if (g.last_used === null || t - g.last_used >= GRANT.lastUsedMs) saveGrants(s, withGrant(s, { ...g, last_used: t }));
    const p = personOf(s, g.person);
    const scopes = scopesNow(s, g, a.resource, a.scopes);
    return { grant: { id: g.id, label: g.label, client_id: g.client_id }, person: { id: p.id, name: p.name, role: p.role, level: p.level }, resource: a.resource, scopes, ownerAct: scopes.includes('owner:act') };
  }
  // whether a token is one of this gateway's, live or ended (§8: never forwarded to a preview)
  function isGrantToken(tokenValue) {
    if (typeof tokenValue !== 'string') return false;
    const h = grantHash(tokenValue);
    return (store.load().grants ?? []).some((g) => g.refresh_hash === h || g.refresh_spent.includes(h) || g.access.some((a) => a.hash === h));
  }

  const metadata = () => ({
    issuer: PUB, authorization_endpoint: `${PUB}/auth/grant/authorize`, token_endpoint: `${PUB}/auth/grant/token`, revocation_endpoint: `${PUB}/auth/grant/revoke`,
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'], revocation_endpoint_auth_methods_supported: ['none'], scopes_supported: [...GRANT_SCOPES],
    authorization_response_iss_parameter_supported: true, client_id_metadata_document_supported: true,
  });
  const rawPathOf = (req) => req.url.split('?')[0];
  const owns = (req) => { const p = rawPathOf(req); return GRANT_PATHS.has(p) || p.startsWith('/auth/grant/'); };
  async function handle(req, res) {
    const p = rawPathOf(req);
    const i = req.url.indexOf('?');
    const rawQuery = i < 0 ? null : req.url.slice(i + 1);
    try {
      if (p === '/.well-known/oauth-authorization-server') return req.method === 'GET' ? json(res, 200, metadata()) : send(res, 405, 'text/plain', 'GET only');
      if (p === '/auth/grant/authorize') return req.method === 'GET' ? await authorize(req, res, rawQuery) : send(res, 405, 'text/plain', 'GET only');
      if (p === '/auth/grant/consent/options') return await consentRoute(req, res, 'options');
      if (p === '/auth/grant/consent') return await consentRoute(req, res, 'decide');
      if (p === '/auth/grant/token') return await tokenRoute(req, res);
      if (p === '/auth/grant/revoke') return await revokeRoute(req, res);
      if (p === '/auth/grant/list') return listRoute(req, res);
      return send(res, 404, 'text/plain', 'not found');
    } catch (e) {
      if (!e?.unreadable) log(`hub-grant: ${e?.message ?? e}`);
      if (!res.headersSent) return send(res, e?.unreadable ? 503 : 500, 'text/plain; charset=utf-8', 'sign-in can\'t be answered just now');
      res.destroy();
    }
  }
  return { owns, handle, lookup, isGrantToken };
}
/* hub-grant end */

// a reading's or a sample's at as the hub writes it: UTC to the second, milliseconds or none, a real time
export const hubAtOk = (at) => { const t = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(at) ? Date.parse(at) : NaN; return Number.isFinite(t) && new Date(t).toISOString().slice(0, 19) === at.slice(0, 19); };
export const memoryParams = (search) => {
  const keys = [...search.keys()];
  const other = keys.find((k) => k !== 'since' && k !== 'after');
  if (other !== undefined) return { error: 'only since and after are parameters of /memory.json' };
  if (new Set(keys).size !== keys.length) return { error: 'give since and after once each' };
  const since = search.get('since'), after = search.get('after');
  const q = [];
  if (since !== null) {
    const m = /^(\d{1,3})([hd])$/.exec(since);
    const hours = m ? Number(m[1]) * (m[2] === 'd' ? 24 : 1) : 0;
    if (!m || hours < 1 || hours > 8 * 24) return { error: 'since should be hours or days, 1 to 3 digits then h or d, up to 8 days (24h, 8d)' };
    q.push(`since=${since}`);
  }
  if (after !== null) {
    if (!hubAtOk(after)) return { error: 'after should be a reading\'s at, YYYY-MM-DDTHH:MM:SSZ in UTC (milliseconds may follow the seconds)' };
    q.push(`after=${encodeURIComponent(after)}`);
  }
  return { path: `/memory.json${q.length ? `?${q.join('&')}` : ''}` };
};

